(() => {
  'use strict';

  const API_URL = window.SMPM_CONFIG.API_URL;
  const KEY_TOKEN = 'smpm_token';
  const KEY_CACHE = 'smpm_cache';
  const KEY_EMAIL = 'smpm_last_email';
  const KEY_LIVRET = 'smpm_livret';
  const KEY_MODE = 'smpm_mode';
  const KEY_THEME = 'smpm_theme';   // préférence de l'appareil : conservée à la déconnexion
  const AUTH_ERRORS = ['Session invalide', 'Session expirée', 'Accès révoqué', 'Compte inactif'];
  // Refus du serveur pendant une maintenance (Maintenance.gs, MAINT.ERREUR) : écran « Maintenance en cours »
  const MAINT_ERR = 'Application en maintenance';
  // Fonction affichée sous le nom. Une personne qui cumule plusieurs casquettes
  // se voit attribuer la plus haute : c'est le rôle renvoyé par session.role.
  const ROLES = {
    equipier: 'Équipier',
    chef_unite: "Chef d'unité",
    chef_section: 'Chef de section',
    ctd: 'Conseiller technique départemental',
  };
  const SECTIONS = { NORD: 'Nord', SUD: 'Sud', CENTRE: 'Centre', NEIGE: 'Neige', ISS: 'ISS', SSSM: 'SSSM' };

  // Liste complète des grades proposés dans « Mon profil » (ordre hiérarchique).
  // « Exp » est gardé tel que dans la liste du personnel (sans intitulé).
  const GRADES_ALL = [
    ['Sap', 'Sapeur'], ['Cpl', 'Caporal'], ['Cch', 'Caporal-chef'],
    ['Sgt', 'Sergent'], ['Sch', 'Sergent-chef'],
    ['Adj', 'Adjudant'], ['Adc', 'Adjudant-chef'],
    ['Ltn', 'Lieutenant'], ['Cne', 'Capitaine'], ['Cdt', 'Commandant'],
    ['Lcl', 'Lieutenant-colonel'], ['Col', 'Colonel'],
    // Service de santé (SSSM)
    ['ISL', 'Infirmier'], ['ILT', 'Infirmier principal'], ['ICN', 'Infirmier chef'],
    ['MCN', 'Médecin capitaine'], ['MCDT', 'Médecin commandant'],
    ['MLCL', 'Médecin lieutenant-colonel'], ['MCOL', 'Médecin colonel'],
    ['Exp', ''],
  ];
  // Fusionne la liste complète, celle du serveur et le grade actuel (aucun grade n'est perdu).
  function gradeChoices(serverGrades, current) {
    const known = new Map(GRADES_ALL);
    const codes = GRADES_ALL.map(g => g[0]);
    [...(serverGrades || []), current].forEach(g => { if (g && !codes.includes(g)) codes.push(g); });
    return codes.map(c => ({ code: c, label: known.get(c) ? `${c} — ${known.get(c)}` : c }));
  }
  // Administrateur : le serveur envoie « admin » (Fmpa.gs, Poi.gs, Push.gs) ou « is_admin » : on accepte les deux
  const isAdm = session => !!session && (session.is_admin === true || session.admin === true);
  // Déclaration de FMPA : chef d'unité ou supérieur, et administrateurs
  const FMPA_ROLES = ['chef_unite', 'chef_section', 'ctd', 'admin'];
  // Maintenance : le CTD et les administrateurs ne sont jamais bloqués (Maintenance.gs fait de même)
  const maintPasse = session => isAdm(session) || (!!session && session.role === 'ctd');
  const canDeclare = session => !!session && (isAdm(session) || FMPA_ROLES.includes(session.role));
  // Toutes les FMPA : administrateurs, conseillers techniques (modification) et chefs de section
  // (consultation, modification de leur secteur)
  const canAllFmpa = session => !!session && (isAdm(session) || ['ctd', 'admin', 'chef_section'].includes(session.role));
  const canEditAllFmpa = session => !!session && (isAdm(session) || ['ctd', 'admin'].includes(session.role));
  // Intervention : chefs d'unité, chefs de section, conseillers techniques et administrateurs
  // Toutes les interventions : conseillers techniques et administrateurs
  const canAllInterv = session => !!session && (isAdm(session) || ['ctd', 'admin'].includes(session.role));
  const canIntervene = session => !!session && (isAdm(session) || ['chef_unite', 'chef_section', 'ctd', 'admin'].includes(session.role));
  // Points d'intérêt (à garder cohérent avec backend/Poi.gs) : consultation par tous, selon le cloisonnement
  // des secteurs ; création : chef d'unité et au-delà ; modification et suppression : chef de section, CTD, administrateur
  const canPoiCreate = session => !!session && (isAdm(session) || ['chef_unite', 'chef_section', 'ctd', 'admin'].includes(session.role));
  const canPoiEdit = session => !!session && (isAdm(session) || ['chef_section', 'ctd', 'admin'].includes(session.role));
  // Gestion des listes des points d'intérêt (types et icônes, secteurs et couleurs) : CTD et administrateurs (Poi.gs : POI.ADMIN)
  const canPoiAdmin = session => !!session && (isAdm(session) || ['chef_section', 'ctd', 'admin'].includes(session.role));
  // Partage de position (Traccar Client) : tous les membres partagent ; voient toutes les positions les chefs de section,
  // CT et administrateurs (les autres seulement pendant leur propre partage) — à garder cohérent avec Partage.gs : POS.VOIR
  const canVoirPos = session => !!session && (isAdm(session) || ['chef_section', 'ctd', 'admin'].includes(session.role));
  // Contrôleur EPI : casquette cumulable avec n'importe quel rôle (case « Contrôleur EPI » de la Liste du personnel,
  // renvoyée par l'action « fonction » de Roles.gs : fonction.ctrl_epi) — responsable matériel de son secteur
  const isCtrlEpi = session => !!session && (session.ctrl_epi === true
    || !!(state.data && state.data.session === session && state.data.fonction && state.data.fonction.ctrl_epi));
  // Inventaire du matériel (à garder cohérent avec Inventaire.gs : INV.GERER) : inventaires et utilisations de cordes
  // par tous ; contenu théorique des contenants et fiches des cordes : chef de section, contrôleur EPI, CTD, administrateur
  const canInvGerer = session => !!session && (isAdm(session) || isCtrlEpi(session) || ['chef_section', 'ctd', 'admin'].includes(session.role));
  // Encadrer (déclarer) une FMPA : qualification IMP 3 (fonction renvoyée par le serveur), ou administrateur
  const canEncadrer = data => {
    if (!data || !data.session) return false;
    if (isAdm(data.session)) return true;
    if (data.fonction && typeof data.fonction.imp3 === 'boolean') return data.fonction.imp3;
    return (data.qualifications || []).some(q => String(q.code).replace(/\s/g, '') === 'IMP3' && q.acquis);
  };
  // Gardes postées NEIGE (neige.js, Neige.gs ; section Chefs d'unité du menu) : qualifiés NEIGE, administrateurs, CTD, chefs de section NEIGE
  // — à garder cohérent avec Neige.gs : neigeApi_
  const canNeige = data => {
    if (!data || !data.session) return false;
    const s = data.session;
    if (isAdm(s) || s.role === 'ctd') return true;
    const sec = (data.fonction && data.fonction.sections) || [];
    if (sec.some(x => String(x).toUpperCase() === 'NEIGE')) return true;
    return (data.qualifications || []).some(q => q.code === 'NEIGE' && q.acquis);
  };
  // Toutes les gardes postées NEIGE : CDS neige, CTD, administrateurs (Neige.gs : neigeToutes_)
  const canNeigeSup = data => {
    if (!data || !data.session) return false;
    if (isAdm(data.session) || data.session.role === 'ctd') return true;
    return ((data.fonction && data.fonction.sections) || []).some(x => String(x).toUpperCase() === 'NEIGE');
  };
  const FMPA_LISTS = ['fmpa-mes', 'fmpa-toutes'];
  // Planning des FMPA (fmpa-orga.js, Orga.gs) : un espace par rôle — à garder cohérent avec ORGA.GERER
  const ORGA_PAGES = ['orga-ct', 'orga-cu', 'orga-insc'];
  // Rubriques réservées aux chefs de section (et CTD, administrateurs) — à garder cohérent avec backend/Heures.gs
  const CS_PAGES = ['cs-heures', 'cs-gfor', 'cs-eval', 'cs-tableau', 'cs-specialistes'];
  // Heures chefs de section : « Mes heures » (chefs de section, CTD, admin), « Toutes les heures » (CTD, admin)
  const canAllCsHeures = session => !!session && (isAdm(session) || ['ctd', 'admin'].includes(session.role));
  // GFOR (Gfor.gs) : saisie réservée aux chefs de section et au-dessus
  const canCsGfor = session => !!session && (isAdm(session) || ['chef_section', 'ctd', 'admin'].includes(session.role));
  function allowedPage(name, session) {
    if (name === 'fmpa') return canDeclare(session) && canEncadrer(state.data);
    if (name === 'fmpa-fiche' || name === 'fmpa-mes' || name === 'fmpa-valid') return canDeclare(session);
    if (name === 'fmpa-toutes') return canAllFmpa(session);
    if (name === 'neige-toutes') return canNeigeSup(state.data);
    if (name.startsWith('neige-')) return canNeige(state.data);
    if (name === 'orga-ct') return canEditAllFmpa(session);
    if (name === 'orga-cu') return canEncadrer(state.data);
    if (name === 'interv-toutes') return canAllInterv(session);
    if (name.startsWith('interv-')) return canIntervene(session);
    if (name.startsWith('aide-')) return canIntervene(session);     // Aide à la décision : chefs d'unité et au-dessus
    if (name === 'cs-heures-toutes') return canAllCsHeures(session);
    if (name === 'cs-gfor') return canCsGfor(session);
    if (name === 'admin-rh') return canEditAllFmpa(session);
    if (name === 'admin-gst') return canEditAllFmpa(session);   // Administration › GST : CTD et administrateurs (Gst.gs)
    if (name === 'admin-bugs') return isAdm(session);          // Administration › Signalements : administrateurs (Bugs.gs)
    if (name === 'admin-maintenance') return canEditAllFmpa(session);   // Administration › Maintenance : CTD et administrateurs (Maintenance.gs)
    if (name === 'admin-audience') return canEditAllFmpa(session);   // Administration › Audience : CTD et administrateurs (Audience.gs)
    if (name === 'admin-archivage') return canEditAllFmpa(session);  // Administration › Archivage : CTD et administrateurs (Archivage.gs)
    if (CS_PAGES.includes(name)) return canAllFmpa(session);
    return true;
  }

  // Fonction affichée : jamais « administrateur » (droit d'administration invisible) ; « · Contrôleur EPI » ajouté si besoin
  function roleLabel(session, me, qualifications, fonction) {
    const base = baseLabel(session, me, qualifications, fonction);
    return (isCtrlEpi(session) || (fonction && fonction.ctrl_epi)) ? [base, 'Contrôleur EPI'].filter(Boolean).join(' · ') : base;
  }
  function baseLabel(session, me, qualifications, fonction) {
    if (fonction && fonction.libelle) return fonction.libelle;
    const base = ROLES[session.role] || '';
    if (session.role === 'equipier') {
      const sssm = (qualifications || []).some(q => q.code === 'SSSM' && q.acquis);
      return sssm ? `${base} SSSM` : base;
    }
    if (session.role !== 'chef_section') return base;
    const key = String(session.section || me.secteur || '').toUpperCase();
    const section = SECTIONS[key] || (key ? key.charAt(0) + key.slice(1).toLowerCase() : '');
    return section ? `${base} ${section}` : base;
  }

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // ---------- stockage local (protégé : peut être indisponible) ----------
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
    getJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  };

  // ---------- API ----------
  class NetworkError extends Error {}

  // Délai maximal d'une requête : sur un réseau très lent, on bascule sur les données
  // de l'appareil au lieu d'attendre indéfiniment. Les envois (déclarations, décisions)
  // ont un délai plus long : ils portent un identifiant qui évite les doublons au renvoi.
  // 40 s : le serveur Apps Script met souvent 20 s à répondre lorsque plusieurs requêtes arrivent ensemble
  // 120 s : certaines listes (toutes les FMPA, tableaux de bord…) sont longues à préparer par le serveur
  const API_TIMEOUT = 120000;
  const API_TIMEOUT_LONG = 120000;
  const LONG_ACTIONS = /(_submit|_update|_create|_decide|^itv_list$|^itv_get$|^itv_form$|^update_me$|^login$|^verify_code$|^request_code$|^livret_pdf$|^dash_eval_pdf$|^dash_evals$|^bug_report$|^dash_data$)/;

  // ---------- barre de progression des requêtes ----------
  // Apps Script ne renvoie pas d'avancement : la barre progresse vite puis ralentit
  // vers 90 %, et se termine à 100 % quand toutes les requêtes en cours sont revenues.
  const progress = (() => {
    const el = document.getElementById('progress');
    const fill = el && el.querySelector('.progress-fill');
    let active = 0, value = 0, tick = null, hideT = null;
    function set(v) { value = v; if (fill) fill.style.transform = 'scaleX(' + v + ')'; }
    function start() {
      if (!el) return;
      active++;
      if (active > 1) return;
      clearTimeout(hideT);
      el.classList.remove('done'); el.classList.add('on'); el.setAttribute('aria-hidden', 'false');
      set(0.08);
      if (window.SMPM_CORDEE) window.SMPM_CORDEE.start();
      clearInterval(tick);
      tick = setInterval(() => set(value + (0.9 - value) * 0.08), 200);
    }
    function end() {
      if (!el || active === 0) return;
      active--;
      if (active > 0) return;
      clearInterval(tick);
      set(1); el.classList.add('done');
      if (window.SMPM_CORDEE) window.SMPM_CORDEE.end();
      hideT = setTimeout(() => { el.classList.remove('on', 'done'); el.setAttribute('aria-hidden', 'true'); set(0); }, 400);
    }
    return { start, end };
  })();
  window.SMPM_PROGRESS = progress;

  // Liens rapides des formulaires (rubriques qui passent au vert) : flottants en haut
  // de l'écran dès qu'on fait défiler le formulaire, pour rester accessibles sur téléphone.
  (() => {
    let raf = 0;
    function place() {
      raf = 0;
      const mb = document.getElementById('mode-bar');
      const top = mb && !mb.hidden ? Math.max(0, mb.getBoundingClientRect().bottom) : 0;
      document.querySelectorAll('.secnav').forEach(nav => {
        let ph = nav.previousElementSibling;
        if (!ph || !ph.classList.contains('secnav-ph')) {
          ph = document.createElement('div');
          ph.className = 'secnav-ph';
          nav.before(ph);
        }
        const form = nav.parentElement;
        if (!nav.offsetParent && !nav.classList.contains('floating')) return;
        if (!form || form.offsetParent === null) { nav.classList.remove('floating'); ph.style.height = ''; return; }
        const phTop = ph.getBoundingClientRect().top;
        const formBottom = form.getBoundingClientRect().bottom;
        const h = nav.offsetHeight;
        const float = phTop < top && formBottom > top + h + 40;
        if (float) {
          if (!nav.classList.contains('floating')) { ph.style.height = h + 'px'; nav.classList.add('floating'); }
          nav.style.top = top + 'px';
        } else if (nav.classList.contains('floating')) {
          nav.classList.remove('floating'); nav.style.top = ''; ph.style.height = '';
        }
      });
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(place); };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    if (typeof MutationObserver === 'function') new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  })();

  // Barre animée sous chaque message « Chargement… » / « Mise à jour… » affiché dans
  // une rubrique (listes, livret, formulaires, carte) : repérée automatiquement.
  (() => {
    const RE = /^\s*(Chargement|Mise à jour)[^\n]*…\s*$/;
    const check = el => {
      if (!el || el.nodeType !== 1 || el.children.length || el.closest('#view-loading')) return;
      const on = RE.test(el.textContent || '');
      el.classList.toggle('is-loading', on);
      if (!on) { el.classList.remove('is-pct', 'is-failed'); delete el.dataset.pct; }
      else if (window.SMPM_MAJ_PCT) window.SMPM_MAJ_PCT();
    };
    const scan = root => {
      check(root);
      if (root.querySelectorAll) root.querySelectorAll('p, span, div').forEach(check);
    };
    if (typeof MutationObserver !== 'function') return;
    new MutationObserver(list => list.forEach(m => {
      const t = m.target.nodeType === 3 ? m.target.parentElement : m.target;
      check(t);
      m.addedNodes.forEach(n => { if (n.nodeType === 1) scan(n); });
    })).observe(document.body, { childList: true, characterData: true, subtree: true });
    scan(document.body);
  })();

  // opts.timeout : délai en ms (0 = aucun) ; opts.onProgress(pct) : progression 0-100 (estimée pendant
  // le travail du serveur d'après la durée du dernier appel identique, réelle pendant le téléchargement si connue).
  // Échec réseau pendant qu'un message « Chargement… » est affiché : bouton « Réessayer » sous le message ;
  // l'appel est relancé à l'identique, la rubrique reçoit alors la réponse comme si de rien n'était.
  async function api(action, payload = {}, opts = {}) {
    progress.start();
    try {
      let auto = 0;
      for (;;) {
        try { return await apiCall(action, payload, opts); }
        catch (e) {
          if (e && e.message === MAINT_ERR) setTimeout(entrerMaintenance, 0);
          if (!(e instanceof NetworkError) || opts.noRetry || ECRITURES.test(action)) throw e;
          // Raté passager (requête coupée quand l'appli passe en arrière-plan, page d'erreur Google,
          // serveur saturé un instant) : jusqu'à 3 nouveaux essais automatiques avant de proposer « Réessayer ».
          // Pas après un délai de 2 minutes dépassé : l'utilisateur a déjà assez attendu.
          if (auto < 3 && e.message !== 'Réseau trop lent') {
            await attendreReessai([1500, 4000, 8000][auto++]);
            continue;
          }
          if (!navigator.onLine) throw e;
          const host = chargementVisible();
          if (!host || !(await proposerReessai(host, e))) throw e;
        }
      }
    } finally { progress.end(); }
  }

  // attente avant un nouvel essai automatique : prolongée tant que l'appli est en arrière-plan ou hors ligne
  function attendreReessai(ms) {
    return new Promise(resolve => {
      const t0 = Date.now();
      const tic = () => {
        if (Date.now() - t0 >= ms && document.visibilityState !== 'hidden' && navigator.onLine) return resolve();
        if (Date.now() - t0 > 60000) return resolve();   // au-delà d'une minute : on tente quand même
        setTimeout(tic, 500);
      };
      setTimeout(tic, Math.min(ms, 500));
    });
  }

  // envois (déclarations, modifications…) : jamais retenus par le bouton Réessayer, ils ont leur propre file d'attente
  const ECRITURES = /(_submit|_update|_create|_decide|_delete|_save|_send|^update_me$|^login$|^verify_code$|^request_code$|^bug_report$)/;

  // ---------- pourcentage des chargements ----------
  const charges = new Map();                // appel en cours -> pourcentage
  let chargeN = 0;
  function majPct() {
    const vals = [...charges.values()];
    const p = vals.length ? vals[vals.length - 1] : null;  // le plus récent
    document.querySelectorAll('.is-loading').forEach(el => {
      if (p === null) { el.classList.remove('is-pct'); delete el.dataset.pct; return; }
      el.classList.add('is-pct');
      el.style.setProperty('--pct', p.toFixed(1) + '%');
      el.dataset.pct = Math.round(p) + ' %';
    });
  }
  window.SMPM_MAJ_PCT = majPct;
  function chargementVisible() {
    return [...document.querySelectorAll('.is-loading')].find(el => el.offsetParent !== null && !el.classList.contains('is-failed')) || null;
  }
  function proposerReessai(host, err) {
    return new Promise(resolve => {
      host.classList.add('is-failed');
      const box = document.createElement('div');
      box.className = 'load-retry';
      box.setAttribute('role', 'alert');
      const msg = document.createElement('span');
      msg.textContent = (err.message === 'Réseau trop lent' ? 'Le serveur n’a pas répondu en 2 minutes.' : 'Chargement des données impossible.');
      if (err.message && err.message !== 'Réseau trop lent') {
        const cause = document.createElement('small');
        cause.className = 'load-retry-cause';
        cause.textContent = 'Cause : ' + err.message + (navigator.onLine ? '' : ' (téléphone hors ligne)');
        msg.append(document.createElement('br'), cause);
      }
      const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary'; ok.textContent = 'Réessayer';
      const non = document.createElement('button'); non.type = 'button'; non.className = 'link'; non.textContent = 'Annuler';
      box.append(msg, ok, non);
      host.after(box);
      const fin = v => { box.remove(); host.classList.remove('is-failed'); resolve(v); };
      ok.addEventListener('click', () => fin(true));
      non.addEventListener('click', () => fin(false));
    });
  }

  // Réponse non JSON (page d'erreur HTML d'Apps Script, réponse vide…) : extrait lisible pour la cause affichée
  function extraitErreur(t) {
    t = String(t || '');
    if (!t.trim()) return ' (réponse vide)';
    const corps = /<body[^>]*>([\s\S]*)<\/body>/i.exec(t);
    const brut = (corps ? corps[1] : t)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
    return brut ? ' : « ' + (brut.length > 220 ? brut.slice(0, 220) + '…' : brut) + ' »' : '';
  }

  const KEY_DUREE = 'smpm_api_duree_';
  async function apiCall(action, payload, opts = {}) {
    let res;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const delai = opts.timeout !== undefined ? opts.timeout : (LONG_ACTIONS.test(action) ? API_TIMEOUT_LONG : API_TIMEOUT);
    const timer = ctrl && delai ? setTimeout(() => ctrl.abort(), delai) : null;
    const id = ++chargeN;
    const onP = p => { charges.set(id, p); majPct(); if (typeof opts.onProgress === 'function') opts.onProgress(p); };
    const cle = KEY_DUREE + action + (payload.scope ? '_' + payload.scope : '');
    const t0 = Date.now();
    let estim = null, reel = false, sonde = null, sondeOk = true;
    // Avancement réel (Progress.gs) : identifiant aléatoire envoyé avec la requête, interrogé si elle tarde
    const pid = !ECRITURES.test(action) && action !== 'progress' && typeof crypto !== 'undefined' && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('') : '';
    const sonder = async () => {
      sonde = null;
      if (!pid || !sondeOk || !estim) return;
      if (chargementVisible()) {
        try {
          const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'progress', progress_id: pid }) });
          const d = await r.json();
          if (!d.ok) sondeOk = false;                         // action pas encore installée sur le serveur : estimation
          else if (d.p && typeof d.p.f === 'number' && estim) { reel = true; onP(Math.max(charges.get(id) || 0, Math.min(99, d.p.f * 100))); }
        } catch (e) { /* sonde perdue : on réessaie au tour suivant */ }
      }
      if (estim && sondeOk) sonde = setTimeout(sonder, 1200);
    };
    {
      const prevue = Math.max(3000, Number(store.get(cle)) || 15000);
      onP(0);
      // 80 % à la durée prévue, puis la barre continue d'avancer de plus en plus lentement vers 99 %
      // (jamais figée) si le serveur est plus lent que prévu ; 100 % à l'arrivée des données
      estim = setInterval(() => { if (reel) return; const x = (Date.now() - t0) / prevue; onP(99 * (1 - Math.exp(-1.6 * x))); }, 250);
      if (pid) sonde = setTimeout(sonder, 1500);
    }
    const stopEstim = () => { if (estim) { clearInterval(estim); estim = null; } if (sonde) { clearTimeout(sonde); sonde = null; } };
    const finCharge = () => { charges.delete(id); majPct(); };
    try {
      // text/plain : évite la requête préliminaire CORS, non gérée par Apps Script
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(pid ? { action, ...payload, progress_id: pid } : { action, ...payload }),
        signal: ctrl ? ctrl.signal : undefined,
      });
    } catch (e) {
      clearTimeout(timer); stopEstim(); finCharge();
      throw new NetworkError(e && e.name === 'AbortError' ? 'Réseau trop lent' : 'Réseau indisponible');
    }
    if (!res.ok) {
      clearTimeout(timer); stopEstim(); finCharge();
      throw new NetworkError('Serveur indisponible (HTTP ' + res.status + ')');
    }
    let data, texte = '';
    try {
      if (res.body && res.body.getReader) {
        // Téléchargement : de l'estimation à 100 %, d'après la taille annoncée quand le serveur la donne
        const total = Number(res.headers.get('Content-Length')) || 0;
        const reader = res.body.getReader(), morceaux = [];
        let recu = 0;
        stopEstim();
        const p0 = charges.get(id) || 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          morceaux.push(value); recu += value.length;
          if (total) onP(p0 + (100 - p0) * Math.min(1, recu / total));
        }
        const buf = new Uint8Array(recu); let o = 0;
        morceaux.forEach(m => { buf.set(m, o); o += m.length; });
        texte = new TextDecoder('utf-8').decode(buf);
      } else {
        texte = await res.text();
      }
      data = JSON.parse(texte);
      if (!data || typeof data !== 'object') throw new SyntaxError('JSON');
    } catch (e) {
      throw e && e.name === 'AbortError' ? new NetworkError('Réseau trop lent') : new NetworkError('Réponse inattendue du serveur' + extraitErreur(texte));
    } finally { clearTimeout(timer); stopEstim(); finCharge(); }
    store.set(cle, String(Date.now() - t0));
    if (!data.ok) throw new Error(data.error || 'Erreur');
    return data;
  }

  // ---------- bandeau : nom et fonction de l'utilisateur ----------
  function setIdentity(title, sub) {
    $('#top-title').textContent = title;
    $('#top-sub').textContent = sub;
  }

  // ---------- navigation ----------
  const views = ['loading', 'login', 'activate', 'verify', 'maintenance', 'app'];
  function show(name) {
    views.forEach(v => { $('#view-' + v).hidden = v !== name; });
    $('#btn-logout').hidden = name !== 'app';
    $('#btn-menu').hidden = name !== 'app';
    $('#btn-sync').hidden = name !== 'app';
    // Le nom ne mène à « Mon profil » qu'une fois connecté
    $('#btn-identity').disabled = name !== 'app';
    $('#btn-identity').title = name === 'app' ? 'Mon profil' : '';
    $('#mode-bar').hidden = name !== 'app';
    if (name !== 'app') {
      closeMenu();
      if (window.SMPM_NOTIFS) window.SMPM_NOTIFS.reset();
      setIdentity('SMPM 84', 'Secours en milieu périlleux et montagne');
    }
    $$('.error, .ok').forEach(p => { p.textContent = ''; });
    if (name === 'login') resetLogin();
  }

  // ---------- état de la connexion (remplace le formulaire) ----------
  // phase : 'idle' (formulaire), 'busy' (en cours), 'ok' (réussie), 'fail' (échec)
  function setLoginPhase(phase, detail) {
    const idle = phase === 'idle';
    $('#form-login').hidden = !idle;
    $$('.login-links').forEach(p => { p.hidden = !idle; });
    const box = $('#login-status');
    box.hidden = idle;
    box.dataset.phase = phase;
    const texts = { busy: 'Connexion en cours…', ok: 'Connexion réussie', fail: 'Échec de connexion' };
    const icons = { busy: '', ok: '✓', fail: '✕' };
    $('#login-title').textContent = texts[phase] || '';
    $('#login-icon').textContent = icons[phase] || '';
    $('#login-icon').classList.toggle('spin', phase === 'busy');
    $('#login-detail').textContent = detail || '';
    const retry = $('#login-retry');
    retry.hidden = phase !== 'fail';
    if (phase === 'fail') retry.focus();
  }
  function resetLogin() { setLoginPhase('idle'); }

  // ---------- menu burger ----------
  function openMenu() {
    $('#drawer').classList.add('open');
    $('#scrim').hidden = false;
    $('#btn-menu').setAttribute('aria-expanded', 'true');
    const cur = $('#drawer .drawer-nav button[aria-current="page"]') || $('#drawer .drawer-nav button:not([hidden])');
    if (cur) cur.focus();
  }
  function closeMenu() {
    const drawer = $('#drawer');
    if (!drawer) return;
    drawer.classList.remove('open');
    $('#scrim').hidden = true;
    $('#btn-menu').setAttribute('aria-expanded', 'false');
  }
  // Message affiché en tête de la page d'arrivée ; il disparaît au changement de page suivant
  let pendingFlash = null;
  function flash(opts) { pendingFlash = opts; }
  function showFlash(opts) {
    const box = $('#flash');
    if (!opts) { box.hidden = true; box.replaceChildren(); return; }
    box.className = 'flash flash-' + (opts.kind || 'info');
    const txt = document.createElement('span');
    txt.textContent = opts.text + (opts.link ? ' ' : '');
    if (opts.link) {
      const a = document.createElement('button');
      a.type = 'button';
      a.className = 'link';
      a.textContent = opts.link.label;
      a.addEventListener('click', () => gotoPage(opts.link.page));
      txt.append(a, document.createTextNode('.'));
    }
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'flash-close';
    x.setAttribute('aria-label', 'Fermer le message');
    x.textContent = '×';
    x.addEventListener('click', () => showFlash(null));
    box.replaceChildren(txt, x);
    box.hidden = false;
  }

  function gotoPage(name) {
    // notification d'alerte d'inventaire : rubrique Inventaire ouverte sur l'onglet Alertes
    if (name === 'inventaire-alertes') { if (window.SMPM_INV) window.SMPM_INV.ongletAlertes(); name = 'inventaire'; }
    // notification du planning des FMPA : « fmpa-orga:<id> » ouvre la fiche de la FMPA (espace choisi par fmpa-orga.js)
    let orgaId = null;
    if (name.startsWith('fmpa-orga:')) { orgaId = name.slice(10); name = 'orga-insc'; }
    if (name === 'fmpa-orga') name = 'orga-insc';
    if (name === 'neige') name = 'neige-ouverture';   // notification d'ouverture de garde
    if (!allowedPage(name, state.data && state.data.session)) name = 'livret';
    showFlash(pendingFlash);
    pendingFlash = null;
    if (state.page !== name) state.prevPage = state.page;
    state.page = name;
    $$('.drawer-nav button[data-page]').forEach(b => {
      if (b.dataset.page === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    $('#tab-livret').hidden = name !== 'livret';
    $('#tab-livret-remplir').hidden = name !== 'livret-remplir';
    $('#tab-livret-themes').hidden = name !== 'livret-themes';
    $('#tab-profil').hidden = name !== 'infos';
    $('#tab-fiches').hidden = name !== 'fiches';
    $('#tab-notices').hidden = name !== 'notices';
    $('#tab-gto').hidden = name !== 'gto';
    CS_PAGES.forEach(p => { $('#tab-' + p).hidden = name !== p; });
    if (name === 'cs-heures-toutes') $('#tab-cs-heures').hidden = false;
    $('#tab-admin-rh').hidden = name !== 'admin-rh';
    $('#tab-admin-gst').hidden = name !== 'admin-gst';
    $('#tab-admin-maintenance').hidden = name !== 'admin-maintenance';
    $('#tab-admin-audience').hidden = name !== 'admin-audience';
    $('#tab-admin-archivage').hidden = name !== 'admin-archivage';
    $('#tab-admin-bugs').hidden = name !== 'admin-bugs';
    $('#tab-bug').hidden = name !== 'bug';
    $('#tab-accueil').hidden = name !== 'accueil';
    $('#tab-annuaire').hidden = name !== 'annuaire';
    $('#tab-poi').hidden = name !== 'poi';
    $('#tab-inventaire').hidden = name !== 'inventaire';
    $('#tab-neige').hidden = !name.startsWith('neige-');
    $('#tab-fmpa-orga').hidden = !ORGA_PAGES.includes(name);
    $('#tab-fmpa').hidden = !(name === 'fmpa' || name === 'fmpa-fiche');
    $('#tab-fmpa-list').hidden = !FMPA_LISTS.includes(name);
    $('#tab-fmpa-valid').hidden = name !== 'fmpa-valid';
    $('#tab-interv-new').hidden = !(name === 'interv-new' || name === 'interv-fiche');
    $('#tab-interv-mes').hidden = !(name === 'interv-mes' || name === 'interv-toutes');
    $('#tab-aide-soiec').hidden = name !== 'aide-soiec';
    $('#tab-aide-civiere').hidden = name !== 'aide-civiere';
    updateHomeBtn();
    if (window.SMPM_NOTIFS) window.SMPM_NOTIFS.close();
    if (name.startsWith('fmpa')) setFmpaGroup(true);
    if (ORGA_PAGES.includes(name)) setOrgaGroup(true);
    if (name.startsWith('interv-')) setIntervGroup(true);
    if (name.startsWith('aide-')) setAideGroup(true);
    if (name.startsWith('livret')) setLivretGroup(true);
    if (name === 'fiches' || name === 'notices' || name === 'gto') setDocGroup(true);
    window.scrollTo(0, 0);
    if (name === 'bug' && window.SMPM_BUGS) window.SMPM_BUGS.open(state.prevPage);
    if ((name === 'fiches' || name === 'notices' || name === 'gto') && window.SMPM_FICHES) window.SMPM_FICHES.open();
    if (name === 'annuaire' && window.SMPM_ANNUAIRE) window.SMPM_ANNUAIRE.open();
    if (name === 'poi' && window.SMPM_POI) window.SMPM_POI.open();
    if (name === 'inventaire' && window.SMPM_INV) window.SMPM_INV.open();
    if (name === 'aide-soiec' && window.SMPM_SOIEC) window.SMPM_SOIEC.open();
    else if (window.SMPM_SOIEC && window.SMPM_SOIEC.close) window.SMPM_SOIEC.close();   // quitte le plein écran du schéma
    if (name === 'aide-civiere' && window.SMPM_CIVIERE) window.SMPM_CIVIERE.open();
    if (name.startsWith('neige-')) { setNeigeGroup(true); if (window.SMPM_NEIGE) window.SMPM_NEIGE.open(name); }
    if (ORGA_PAGES.includes(name) && window.SMPM_ORGA) window.SMPM_ORGA.open(name.slice(5), orgaId);
    if (name === 'livret' && window.SMPM_CSH) window.SMPM_CSH.home(state.year);
    if (name.startsWith('cs-heures')) setCshGroup(true);
    if (name.startsWith('cs-heures') && window.SMPM_CSH) window.SMPM_CSH.open(name);
    if (name === 'cs-gfor') { setCshGroup(true); if (window.SMPM_GFOR) window.SMPM_GFOR.open(); }
    if (name === 'cs-specialistes' && window.SMPM_PERSONNEL) window.SMPM_PERSONNEL.open();
    if (name === 'admin-rh' && window.SMPM_RH_ADMIN) window.SMPM_RH_ADMIN.open();
    if (name === 'admin-gst' && window.SMPM_GST_ADMIN) window.SMPM_GST_ADMIN.open();
    if (name === 'admin-maintenance' && window.SMPM_MAINT) window.SMPM_MAINT.open();
    if (name === 'admin-audience' && window.SMPM_AUDIENCE) window.SMPM_AUDIENCE.open();
    if (name === 'admin-archivage' && window.SMPM_ARCHIVAGE) window.SMPM_ARCHIVAGE.open();
    if (window.SMPM_AUDIENCE) window.SMPM_AUDIENCE.noter(name);     // mesure d'audience (audience.js) : rubrique ouverte
    if (name === 'admin-bugs' && window.SMPM_BUGS_ADMIN) window.SMPM_BUGS_ADMIN.open();
    if (name === 'admin-rh') setAdminGroup(true);
    if (name === 'admin-gst') setGstGroup(true);
    document.body.classList.toggle('page-dash', name === 'cs-tableau');
    if (window.SMPM_DASH) { if (name === 'cs-tableau') window.SMPM_DASH.open(); else window.SMPM_DASH.close(); }
    if (name === 'livret-remplir' && window.SMPM_THEMES) window.SMPM_THEMES.open();
    if (name === 'livret-themes' && window.SMPM_THEMES_VUS) window.SMPM_THEMES_VUS.open();
    if (name === 'fmpa' && window.SMPM_FMPA) window.SMPM_FMPA.open();
    if (name === 'interv-new' && window.SMPM_ITV) window.SMPM_ITV.open();
    if (name === 'cs-eval' && window.SMPM_EVAL) window.SMPM_EVAL.open();
    if (name === 'interv-mes' && window.SMPM_ITV) window.SMPM_ITV.renderPending();
    if ((name === 'interv-mes' || name === 'interv-toutes') && window.SMPM_ITV_LIST) window.SMPM_ITV_LIST.open(name);
    if (FMPA_LISTS.includes(name) && window.SMPM_FMPA_LIST) window.SMPM_FMPA_LIST.open(name);
    if (name === 'fmpa-valid' && window.SMPM_FMPA_VALID) window.SMPM_FMPA_VALID.open();
    closeMenu();
  }

  // Un seul sous-menu déroulé à la fois dans le menu latéral
  function closeOtherGroups(id) {
    $$('.drawer-nav .nav-group').forEach(g => {
      if (g.id === id) return;
      const b = g.querySelector('.nav-group-btn');
      const sub = g.querySelector('.nav-sub');
      if (b) b.setAttribute('aria-expanded', 'false');
      if (sub) sub.hidden = true;
    });
  }

  // Sous-menu FMPA (repliable)
  function setFmpaGroup(open) {
    $('#nav-fmpa .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-fmpa-sub').hidden = !open;
    if (open) closeOtherGroups('nav-fmpa');
  }

  // Sous-menu Planning des FMPA (repliable) : CT · Organiser, CU · Encadrer, IMP 2 / IMP 1 · S'inscrire
  function setOrgaGroup(open) {
    $('#nav-orga .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-orga-sub').hidden = !open;
    if (open) closeOtherGroups('nav-orga');
  }

  // Sous-menu Intervention (repliable)
  function setIntervGroup(open) {
    $('#nav-interv .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-interv-sub').hidden = !open;
    if (open) closeOtherGroups('nav-interv');
  }

  // Sous-menu Aide à la décision (repliable) : SOIEC, Civière
  function setAideGroup(open) {
    $('#nav-aide .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-aide-sub').hidden = !open;
    if (open) closeOtherGroups('nav-aide');
  }

  // Sous-menu Mon livret (repliable, ouvert par défaut)
  function setNeigeGroup(open) {
    $('#nav-neige .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-neige-sub').hidden = !open;
    if (open) closeOtherGroups('nav-neige');
  }
  function setLivretGroup(open) {
    $('#nav-livret .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-livret-sub').hidden = !open;
    if (open) closeOtherGroups('nav-livret');
  }

  // Sous-menu Heures chefs de section (repliable) : Mes heures, Toutes les heures
  function setCshGroup(open) {
    $('#nav-csh .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-csh-sub').hidden = !open;
    if (open) closeOtherGroups('nav-csh');
  }

  // Sous-menu Administration (repliable) : RH — CTD et administrateurs
  function setAdminGroup(open) {
    $('#nav-admin .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-admin-sub').hidden = !open;
    if (open) closeOtherGroups('nav-admin');
  }
  // Sous-menu Administration › GST (repliable) — CTD et administrateurs
  function setGstGroup(open) {
    $('#nav-gst .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-gst-sub').hidden = !open;
    if (open) closeOtherGroups('nav-gst');
  }

  // Sous-menu Documentation (repliable) : FTE, Notices et GTO/GDO/GNR
  function setDocGroup(open) {
    $('#nav-doc .nav-group-btn').setAttribute('aria-expanded', String(open));
    $('#nav-doc-sub').hidden = !open;
    if (open) closeOtherGroups('nav-doc');
  }

  // Bandeau « hors ligne » : tant qu'il est affiché, on retente la connexion en arrière-plan.
  // Sans cela, un échec ponctuel d'appel réseau (le téléphone étant pourtant en ligne) laissait le bandeau
  // jusqu'à un événement « online » qui ne vient pas si la connexion n'a jamais été coupée.
  // « Hors ligne » seulement si le téléphone n'a réellement pas de réseau.
  // Un serveur lent ou occupé (Apps Script) n'est pas une absence de réseau : les données de
  // l'appareil restent affichées, sans bandeau, et une nouvelle tentative est faite chaque minute.
  let retryTimer = null;
  let serverBusy = false;
  function updateRetryTimer() {
    const need = !$('#offline-banner').hidden || serverBusy;
    if (need && !retryTimer) retryTimer = setInterval(retryOnline, 60000);
    if (!need && retryTimer) { clearInterval(retryTimer); retryTimer = null; }
  }
  function setOffline(flag) {
    $('#offline-banner').hidden = !flag;
    if (flag) serverBusy = false;
    updateRetryTimer();
  }
  function setServerBusy(flag) {
    serverBusy = flag;
    updateRetryTimer();
  }
  // Test du réseau indépendant du serveur : petit fichier du site, jamais servi par le cache (voir sw.js)
  async function hasNetwork() {
    if (!navigator.onLine) return false;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    try {
      await fetch('ping.txt?t=' + Date.now(), { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      return true;
    } catch (e) {
      return false;
    } finally { clearTimeout(timer); }
  }
  // Après un échec d'appel au serveur : bandeau si pas de réseau, sinon simple nouvel essai plus tard
  async function onServerUnreachable() {
    if (await hasNetwork()) { setOffline(false); setServerBusy(true); return 'busy'; }
    setOffline(true);
    return 'offline';
  }
  async function retryOnline() {
    const token = store.get(KEY_TOKEN);
    const cached = store.getJSON(KEY_CACHE);
    if (!token || !cached || !cached.data || !navigator.onLine) return;
    if ($('#offline-banner').hidden && !serverBusy) return;
    // Un seul appel léger pour tester le serveur ; le profil n'est rechargé qu'ensuite
    try { await api('session', { token }); }
    catch (e) {
      if (AUTH_ERRORS.includes(e.message)) return logout();
      if (e instanceof NetworkError) await onServerUnreachable();
      return;
    }
    await refreshProfile(token, cached);
    if ($('#offline-banner').hidden && !serverBusy) {   // serveur joignable : livret et saisies en attente
      loadLivret();
      if (window.SMPM_FMPA) window.SMPM_FMPA.flush();
      if (window.SMPM_ITV) window.SMPM_ITV.flush();
      if (window.SMPM_EVAL) window.SMPM_EVAL.flush();
      if (window.SMPM_THEMES) window.SMPM_THEMES.flush();
      if (window.SMPM_POI) { window.SMPM_POI.flush(); window.SMPM_POI.prefetch(); }
      if (window.SMPM_INV) window.SMPM_INV.flush();
    }
  }

  function setBusy(form, busy) {
    $$('button[type="submit"]', form).forEach(b => { b.disabled = busy; });
  }

  function showError(form, msg) { $('.error', form).textContent = msg; }

  // ---------- mode intervention ----------
  // Bascule toujours visible ; en intervention, les couleurs passent au rouge
  // et l'accueil propose annuaire des spécialistes, points d'intérêt, fiches techniques.
  const isIntervention = () => document.body.classList.contains('mode-intervention');
  function applyMode(on) {
    document.body.classList.toggle('mode-intervention', on);
    store.set(KEY_MODE, on ? 'intervention' : 'normal');
    $('#btn-intervention').setAttribute('aria-pressed', String(on));
    $('#btn-intervention').title = on ? 'Quitter le mode intervention' : 'Activer le mode intervention';
    $('#drawer [data-page="accueil"]').hidden = !on;
    updateHomeBtn();
    updateMetaTheme();
  }

  // Bouton « Accueil », toujours visible (barre du mode intervention) :
  // accueil principal (livret) ou accueil intervention si le mode est activé
  function updateHomeBtn() {
    const b = $('#btn-home');
    if (!b) return;
    const on = isIntervention();
    b.title = on ? "Retour à l'accueil intervention" : "Retour à l'accueil";
    b.setAttribute('aria-label', b.title);
    if (state.page === (on ? 'accueil' : 'livret')) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }

  // ---------- thème clair / sombre ----------
  // auto : suit le téléphone (prefers-color-scheme) ; light / dark : forcé via data-theme sur <html>.
  // Le bandeau passe sur la scène de nuit en sombre (source <picture> #banner-night).
  const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const themeChoice = () => { const t = store.get(KEY_THEME); return t === 'light' || t === 'dark' ? t : 'auto'; };
  const isDark = () => { const t = themeChoice(); return t === 'dark' || (t === 'auto' && !!(darkMQ && darkMQ.matches)); };
  function updateMetaTheme() {
    const meta = $('#meta-theme');
    if (!meta) return;
    const dark = isDark();
    meta.setAttribute('content', isIntervention() ? (dark ? '#3d0812' : '#b3132b') : (dark ? '#060914' : '#1d4f91'));
  }
  function applyTheme(choice) {
    if (choice === 'light' || choice === 'dark') {
      store.set(KEY_THEME, choice);
      document.documentElement.setAttribute('data-theme', choice);
    } else {
      store.del(KEY_THEME);
      document.documentElement.removeAttribute('data-theme');
    }
    const mediaNuit = choice === 'dark' ? 'all' : choice === 'light' ? 'not all' : '(prefers-color-scheme: dark)';
    ['#banner-night'].forEach(sel => { const n = $(sel); if (n) n.media = mediaNuit; });
    $$('#theme-seg [data-theme-choice]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === themeChoice())));
    updateMetaTheme();
    updateSky();
  }

  // Soleil / lune dans le ciel du bandeau, sous le menu : interrupteur clair ↔ sombre.
  function updateSky() {
    const b = $('#btn-sky');
    if (!b) return;
    const dark = isDark();
    const label = dark ? 'Passer en thème clair' : 'Passer en thème sombre';
    b.setAttribute('aria-pressed', String(dark));
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  // fondu jour ↔ nuit : copie de l'image affichée, effacée une fois la nouvelle image chargée
  function skyCrossfade(change) {
    const img = $('.landscape picture img');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!img || !img.currentSrc || reduce) { change(); return; }
    const cs = getComputedStyle(img);
    const old = img.currentSrc;
    const ghost = document.createElement('img');
    ghost.className = 'sky-fade';
    ghost.alt = '';
    ghost.src = old;
    Object.assign(ghost.style, {
      left: img.offsetLeft + 'px', top: img.offsetTop + 'px', width: img.clientWidth + 'px', height: img.clientHeight + 'px',
      objectFit: cs.objectFit, objectPosition: cs.objectPosition, filter: cs.filter,
      webkitMaskImage: cs.webkitMaskImage || '', maskImage: cs.maskImage || '',
    });
    img.closest('.landscape').insertBefore(ghost, $('#btn-sky'));  // sous le soleil / la lune
    let done = false;
    const fade = () => {
      if (done) return;
      done = true;
      requestAnimationFrame(() => { ghost.style.opacity = '0'; });
      setTimeout(() => ghost.remove(), 900);
    };
    change();
    if (img.currentSrc === old || img.complete) setTimeout(fade, 30);
    img.addEventListener('load', fade, { once: true });
    setTimeout(fade, 3000);
  }
  applyTheme(themeChoice());
  $$('#theme-seg [data-theme-choice]').forEach(b => b.addEventListener('click', () => applyTheme(b.dataset.themeChoice)));
  if ($('#btn-sky')) {
    $('#btn-sky').addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      skyCrossfade(() => applyTheme(next));
    });
  }
  if (darkMQ) {
    const onScheme = () => { updateMetaTheme(); updateSky(); };
    if (darkMQ.addEventListener) darkMQ.addEventListener('change', onScheme);
    else if (darkMQ.addListener) darkMQ.addListener(onScheme);
  }
  function toggleMode() {
    const on = !isIntervention();
    applyMode(on);
    gotoPage(on ? 'accueil' : 'livret');
  }

  // ---------- session ----------
  // explicit : déconnexion volontaire (bouton), tout est effacé de l'appareil ;
  // sinon (session expirée) les déclarations de FMPA non envoyées sont conservées
  function logout(explicit) {
    maintBloque = false;
    clearInterval(maintTimer);
    if (window.SMPM_PUSH) window.SMPM_PUSH.reset(store.get(KEY_TOKEN));   // avant la suppression du jeton
    if (window.SMPM_NOTIFS) window.SMPM_NOTIFS.reset();
    if (window.SMPM_AUDIENCE) window.SMPM_AUDIENCE.vider();               // file d'audience non envoyée : jamais transmise à l'utilisateur suivant
    store.del(KEY_TOKEN);
    store.del(KEY_CACHE);          // important sur un appareil partagé
    store.del(KEY_LIVRET);
    store.del(KEY_MODE);
    if (window.SMPM_FMPA) window.SMPM_FMPA.reset(explicit === true);
    if (window.SMPM_ITV) window.SMPM_ITV.reset(explicit === true);
    if (window.SMPM_EVAL) window.SMPM_EVAL.reset(explicit === true);
    if (window.SMPM_ITV_LIST) window.SMPM_ITV_LIST.reset();
    if (window.SMPM_ANNUAIRE) window.SMPM_ANNUAIRE.reset();
    if (window.SMPM_PERSONNEL) window.SMPM_PERSONNEL.reset();
    if (window.SMPM_RH_ADMIN) window.SMPM_RH_ADMIN.reset();
    if (window.SMPM_GST_ADMIN) window.SMPM_GST_ADMIN.reset();
    if (window.SMPM_DASH) window.SMPM_DASH.reset();
    if (window.SMPM_POI) window.SMPM_POI.reset(explicit === true);
    if (window.SMPM_INV) window.SMPM_INV.reset(explicit === true);
    if (window.SMPM_FMPA_LIST) window.SMPM_FMPA_LIST.reset();
    if (window.SMPM_FMPA_VALID) window.SMPM_FMPA_VALID.reset();
    if (window.SMPM_ORGA) window.SMPM_ORGA.reset();
    if (window.SMPM_NEIGE) window.SMPM_NEIGE.reset();
    if (window.SMPM_THEMES) window.SMPM_THEMES.reset(explicit === true);
    applyMode(false);
    state.data = null;
    state.livret = null;
    state.year = null;
    show('login');
  }

  const state = { data: null, options: null, pendingEmail: '', mode: 'activate', livret: null, year: null };

  // Fenêtre « Nouveautés » : le démarrage reste en pause tant qu'elle est ouverte (nouveautes.js)
  function nouveautes(data) {
    if (!window.SMPM_NOUVEAUTES || !data || !data.session) return Promise.resolve();
    return window.SMPM_NOUVEAUTES.verifier(data.session, (data.me && data.me.email) || data.session.email || '');
  }

  async function init() {
    const token = store.get(KEY_TOKEN);
    if (!token) { prefillEmail(); return show('login'); }

    const cached = store.getJSON(KEY_CACHE);
    if (!navigator.onLine) {
      if (cached) { await nouveautes(cached.data); return enterApp(cached.data, cached.options, true); }
      return show('login');
    }
    // Démarrage immédiat sur les données de l'appareil : le profil est rafraîchi en arrière-plan
    if (cached && cached.data) {
      await nouveautes(cached.data);
      enterApp(cached.data, cached.options, false);
      return refreshProfile(token, cached);
    }
    try {
      const [data, options] = await fetchProfile(token, null);
      store.set(KEY_CACHE, JSON.stringify({ data, options }));
      await nouveautes(data);
      enterApp(data, options, false);
    } catch (e) {
      if (e instanceof NetworkError) { prefillEmail(); return show('login'); }
      if (AUTH_ERRORS.includes(e.message)) { logout(); return; }
      if (e.message === MAINT_ERR) return entrerMaintenance();
      prefillEmail();
      show('login');
    }
  }

  // Profil et listes de choix demandés en parallèle (et non plus l'un après l'autre)
  // Profil, listes de choix et fonction en un seul appel (« boot ») : 1 exécution Apps Script par ouverture
  // au lieu de 3. Tant que le serveur ne connaît pas « boot », on revient aux trois appels séparés.
  let bootUnknown = false;
  function applyFonction(data, fonction) {
    if (fonction && fonction.ok) data.fonction = { libelle: fonction.libelle || '', sections: fonction.sections || [], imp3: !!fonction.imp3,
      ctrl_epi: !!fonction.ctrl_epi, ctrl_epi_secteur: fonction.ctrl_epi_secteur || '' };
    else if (state.data && state.data.fonction) data.fonction = state.data.fonction;
  }
  async function fetchProfile(token, oldOptions) {
    if (!bootUnknown) {
      try {
        const r = await api('boot', { token });
        const data = r.me;
        applyFonction(data, r.fonction);
        data.maintenance = r.maintenance || null;     // état de la maintenance (bandeau des administrateurs)
        return [data, (r.options && r.options.ok) ? r.options : oldOptions];
      } catch (e) {
        if (e.message !== 'Action inconnue') throw e;
        bootUnknown = true;
      }
    }
    const pOptions = api('options', { token }).catch(() => oldOptions);
    // Fonction SMPM (onglet « CT et CdS ») : libellé, sections, IMP3 — facultatif si le serveur ne la connaît pas encore
    const pFonction = api('fonction', { token }).catch(() => null);
    const data = await api('me', { token });
    applyFonction(data, await pFonction);
    return [data, await pOptions];
  }

  // Rafraîchissement silencieux après un démarrage sur le cache
  async function refreshProfile(token, cached) {
    document.body.classList.add('profile-syncing');
    try {
      const [data, options] = await fetchProfile(token, cached.options || null);
      if (store.get(KEY_TOKEN) !== token) return;           // déconnecté entre-temps
      store.set(KEY_CACHE, JSON.stringify({ data, options }));
      state.data = data;
      state.options = options;
      setOffline(false);
      setServerBusy(false);
      const form = $('#form-profil');
      // ne pas écraser une saisie en cours dans « Mon profil »
      if (!(form && form.contains(document.activeElement))) renderApp();
      if (window.SMPM_CARTE) window.SMPM_CARTE.setAllowed(true);
      if (window.SMPM_PUSH) window.SMPM_PUSH.setSession(data.session);
      if (state.page && !allowedPage(state.page, data.session)) gotoPage(isIntervention() ? 'accueil' : 'livret');
    } catch (e) {
      if (AUTH_ERRORS.includes(e.message)) { logout(); return; }
      if (e instanceof NetworkError) await onServerUnreachable();
    } finally {
      document.body.classList.remove('profile-syncing');
    }
  }

  function prefillEmail() {
    const last = store.get(KEY_EMAIL);
    if (last) $$('input[name="email"]').forEach(i => { if (!i.value) i.value = last; });
  }

  // ---------- application ----------
  // Page à ouvrir au démarrage, transmise par une notification (?page=…)
  let startPage = new URLSearchParams(location.search).get('page');
  let startNotif = new URLSearchParams(location.search).get('notif');   // notification touchée : lue

  // Page demandée par une notification : « notifs » = clochette ouverte sur l'accueil
  function ouvrirDepuisNotif(p, notif) {
    if (notif && window.SMPM_NOTIFS && window.SMPM_NOTIFS.lue) window.SMPM_NOTIFS.lue(notif, 'clic');
    if (p === 'notifs') {
      if (!state.page) gotoPage(isIntervention() ? 'accueil' : 'livret');
      if (window.SMPM_NOTIFS && window.SMPM_NOTIFS.open) window.SMPM_NOTIFS.open();
      return;
    }
    if (window.SMPM_NOTIFS) window.SMPM_NOTIFS.close();
    gotoPage(p);
  }

  // ---------- maintenance ----------
  // Ouverte depuis Administration › Maintenance (Maintenance.gs : le serveur refuse alors toute action aux
  // non-administrateurs) ; secours sans serveur : config.js › MAINTENANCE.
  // Les saisies hors ligne restent sur l'appareil : elles partiront à la réouverture.
  const maintConfig = () => !!(window.SMPM_CONFIG && window.SMPM_CONFIG.MAINTENANCE);
  const maintServeur = () => !!(state.data && state.data.maintenance && state.data.maintenance.actif);
  function majBandeauMaint() {
    const on = maintConfig() || maintServeur();
    $('#maintenance-banner').hidden = !on;
    const dot = document.querySelector('#nav-maint .maint-dot');
    if (dot) dot.hidden = !on;
  }
  let maintTimer = null;
  let maintBloque = false;     // écran affiché : on n'en sort que par un rechargement (maintenance terminée)
  function dateHeure(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d)) return '';
    return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  function afficherMaint(m) {
    const msg = (m && m.message) || (maintConfig() && window.SMPM_CONFIG.MAINTENANCE_MESSAGE) || 'L’application est en cours de maintenance.';
    $('#maintenance-msg').textContent = msg;
    const d = m && dateHeure(m.depuis);
    $('#maintenance-depuis').textContent = d ? 'Depuis le ' + d + '.' : '';
  }
  // Interroge le serveur (sans jeton, action toujours permise) : recharge l'application si la maintenance est finie
  async function verifierMaint(manuel) {
    if (maintConfig()) return false;
    const etat = $('#maintenance-etat');
    if (manuel) etat.textContent = 'Vérification…';
    try {
      const r = await apiCall('maintenance_get', {}, { timeout: 30000 });
      const m = r.maintenance || {};
      if (!m.actif) {
        etat.textContent = 'L’application est de nouveau disponible…';
        location.reload();
        return true;
      }
      afficherMaint(m);
      if (manuel) etat.textContent = 'La maintenance est toujours en cours. Merci de votre patience.';
    } catch (e) {
      if (manuel) etat.textContent = 'Vérification impossible pour le moment' + (navigator.onLine ? '.' : ' (téléphone hors ligne).');
    }
    return false;
  }
  function entrerMaintenance(m) {
    if (state.data && maintPasse(state.data.session) && !maintConfig()) return;   // l'administrateur n'est jamais bloqué
    afficherMaint(m || null);
    maintBloque = true;
    if (!$('#view-maintenance').hidden) return;
    if (window.SMPM_NOTIFS) window.SMPM_NOTIFS.close();
    closeMenu();
    show('maintenance');
    $('#maintenance-etat').textContent = '';
    clearInterval(maintTimer);
    maintTimer = setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) verifierMaint(false); }, 60000);
    verifierMaint(false);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !$('#view-maintenance').hidden) verifierMaint(false);
  });
  function enterApp(data, options, offline) {
    if ((maintConfig() || maintBloque) && !maintPasse(data && data.session)) { state.data = data; return entrerMaintenance(); }
    if (data && data.maintenance && data.maintenance.actif && !maintPasse(data.session)) { state.data = data; return entrerMaintenance(data.maintenance); }
    clearInterval(maintTimer);
    const wasInApp = !$('#view-app').hidden;
    state.data = data;
    state.options = options;
    setOffline(offline);
    renderApp();
    if (window.SMPM_CARTE) window.SMPM_CARTE.setAllowed(true);
    if (window.SMPM_PUSH) window.SMPM_PUSH.setSession(data.session);
    show('app');
    if (window.SMPM_AUDIENCE) window.SMPM_AUDIENCE.ouverture();      // mesure d'audience : application ouverte
    if (window.SMPM_NOTIFS) window.SMPM_NOTIFS.setSession(data.session, offline);
    applyMode(store.get(KEY_MODE) === 'intervention');
    // Au retour du réseau, on rafraîchit sans quitter la page en cours (ex. déclaration de FMPA en cours de saisie)
    if (startPage) {
      // ouverture depuis une notification (ex. ?page=fmpa-valid) : page demandée, une seule fois
      const p = startPage;
      const n = startNotif;
      startPage = null;
      startNotif = null;
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
      ouvrirDepuisNotif(p, n);
    } else if (!(state.keepPage && wasInApp && state.page)) gotoPage(isIntervention() ? 'accueil' : 'livret');
    state.keepPage = false;
    // Livret : affichage immédiat depuis l'appareil, puis rafraîchissement si en ligne
    const cachedLivret = store.getJSON(KEY_LIVRET);
    if (cachedLivret) state.livret = cachedLivret;
    renderLivret(offline ? 'offline' : (cachedLivret ? 'refreshing' : 'loading'));
    if (!offline) loadLivret();
    // déclarations de FMPA saisies hors ligne : envoi dès que possible
    if (window.SMPM_FMPA) { window.SMPM_FMPA.renderPending(); if (!offline) window.SMPM_FMPA.flush(); }
    // interventions saisies hors ligne : idem
    if (window.SMPM_ITV && canIntervene(data.session)) {
      window.SMPM_ITV.renderPending();
      // formulaire gardé sur l'appareil dès l'ouverture : saisie possible ensuite sans réseau
      if (!offline) { window.SMPM_ITV.flush(); window.SMPM_ITV.prefetch(); }
    }
    // évaluations GNR saisies hors ligne (chefs de section, CTD, administrateurs) : idem
    if (window.SMPM_EVAL && canAllFmpa(data.session)) {
      window.SMPM_EVAL.renderPending();
      if (!offline) { window.SMPM_EVAL.flush(); window.SMPM_EVAL.prefetch(); }
    }
    // thèmes saisis hors ligne (Remplir mon livret) : envoi dès que possible
    if (!offline && window.SMPM_THEMES) window.SMPM_THEMES.flush();
    // points d'intérêt : liste gardée sur l'appareil pour une consultation hors ligne
    if (!offline && window.SMPM_POI) { window.SMPM_POI.flush(); window.SMPM_POI.prefetch(); }
    // inventaire : saisies hors ligne envoyées, données gardées sur l'appareil (inventaire au garage sans réseau)
    if (window.SMPM_INV) { window.SMPM_INV.renderPending(); if (!offline) { window.SMPM_INV.flush(); window.SMPM_INV.prefetch(); } }
    // demandes de validation des thèmes en attente : compteur du menu
    // (compteur affiché tout de suite depuis l'appareil, puis rafraîchi : menu, bouton ☰ et icône de l'application)
    if (canDeclare(data.session) && window.SMPM_FMPA_VALID) window.SMPM_FMPA_VALID.refresh();
    // planning des FMPA : compteur du menu (encadrement) et « Mes prochaines FMPA » de l'accueil (tous les membres)
    if (window.SMPM_ORGA) { window.SMPM_ORGA.accueil(); if (!offline) window.SMPM_ORGA.refresh(); }
    // gardes postées NEIGE : pastille du menu (étapes de la garde ouverte encore à renseigner)
    if (!offline && canNeige(data) && window.SMPM_NEIGE) window.SMPM_NEIGE.refresh();
  }

  // ---------- livret individuel : compteurs d'heures et formations ----------
  const SMPM_SECTEURS = ['CENTRE', 'NORD', 'SUD'];
  const CATS = [
    { key: 'SMPM', label: 'SMPM', sub: 'Nord · Sud · Centre' },
    { key: 'NEIGE', label: 'Neige', sub: 'Milieu enneigé' },
    { key: 'ISS', label: 'ISS', sub: 'Site souterrain' },
    { key: 'SSH', label: 'SSH', sub: 'Secours héliporté' },
    { key: 'CAN', label: 'Canyon', sub: 'Milieu aquatique' },
  ];
  const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
  const fmtH = n => nf.format(n) + ' h';
  const catOf = secteur => (SMPM_SECTEURS.includes(secteur) ? 'SMPM' : secteur);

  async function loadLivret() {
    const token = store.get(KEY_TOKEN);
    if (!token) return;
    try {
      const res = await api('livret', { token });
      state.livret = res.livret;
      store.set(KEY_LIVRET, JSON.stringify(res.livret));
      renderLivret('ok');
      setServerBusy(false);
    } catch (err) {
      if (AUTH_ERRORS.includes(err.message)) return logout();
      if (err instanceof NetworkError) {
        const why = await onServerUnreachable();
        if (why === 'busy') return renderLivret(state.livret ? 'busy' : 'error', 'Serveur occupé, nouvel essai automatique.');
        return renderLivret(state.livret ? 'offline' : 'error', 'Réseau indisponible.');
      }
      if (err.message === 'Action inconnue') return renderLivret('error', "Le livret n'est pas encore activé sur le serveur.");
      renderLivret('error', err.message);
    }
  }

  function livretYears(formations, validations) {
    const set = new Set([new Date().getFullYear()]);
    formations.forEach(f => set.add(Number(f.date.slice(0, 4))));
    Object.keys((validations && validations.annees) || {}).forEach(y => set.add(Number(y)));
    return Array.from(set).sort((a, b) => b - a);
  }

  function renderLivret(status, message) {
    const L = state.livret;
    const stateEl = $('#livret-state');
    const majTxt = L && L.maj ? new Date(L.maj).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    stateEl.classList.toggle('error', status === 'error');
    stateEl.textContent =
      status === 'loading' ? 'Chargement du livret…' :
      status === 'refreshing' ? 'Mise à jour…' :
      status === 'offline' ? (L ? `Hors ligne : données du ${majTxt}.` : 'Hors ligne : livret indisponible sur cet appareil.') :
      status === 'busy' ? `Serveur occupé : données du ${majTxt}. Nouvel essai automatique.` :
      status === 'error' ? (message || 'Livret indisponible.') + (L ? ` Données du ${majTxt}.` : '') : '';

    const formations = (L && L.formations) || [];
    const sel = $('#livret-year');
    const years = livretYears(formations, L && L.validations);
    if (!state.year || !years.includes(state.year)) state.year = years[0];
    sel.replaceChildren(...years.map(y => new Option(String(y), String(y))));
    sel.value = String(state.year);
    sel.disabled = !L;
    renderLivretYear();
    // Thèmes vus : même livret, rafraîchi en même temps (si la page est affichée)
    if (window.SMPM_THEMES_VUS) window.SMPM_THEMES_VUS.render();
  }

  // Partie qui dépend de l'année choisie dans la liste déroulante
  function renderLivretYear() {
    const L = state.livret;
    const year = state.year;
    const list = ((L && L.formations) || []).filter(f => f.date.startsWith(String(year)));
    renderCounters(L, list, year);
    // Origine des heures : base FMPA (normal) ou ancien onglet du livret (agent introuvable dans la base)
    const src = $('#livret-source');
    if (src) {
      src.hidden = !L || !L.source;
      src.textContent = L && L.source === 'livret'
        ? 'Heures reprises de l’ancien livret : votre nom n’a été trouvé dans aucune FMPA de la base. Signalez-le à un administrateur.'
        : 'Heures calculées à partir des FMPA enregistrées (base FMPA).';
    }
    if (window.SMPM_CSH) window.SMPM_CSH.home(year);
    renderValidations(L, year);
    renderFormations(L, list, year);
  }

  // Validation annuelle : gris = non effectuée, vert = validée, rouge = non validée
  const fmtDate = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };

  function renderValidations(L, year) {
    const sec = $('#livret-valid');
    const V = L && L.validations;
    const criteres = (V && V.criteres) || [];
    sec.hidden = !criteres.length;
    if (!criteres.length) return;
    $('#livret-valid-title').textContent = `Validation annuelle ${year}`;
    const res = (V.annees && V.annees[String(year)]) || [];
    const pdfs = (L.evaluations && L.evaluations[String(year)]) || [];

    $('#livret-valid-list').replaceChildren(...criteres.map((c, i) => {
      const r = res[i];
      const st = r ? r.statut : (c.requis ? 'todo' : 'na');
      const li = document.createElement('li');
      li.className = 'valid valid-' + st;

      const ico = document.createElement('span');
      ico.className = 'valid-ico';
      ico.setAttribute('aria-hidden', 'true');
      ico.textContent = st === 'valide' ? '✓' : st === 'non_valide' ? '✕' : '';

      const txt = document.createElement('div');
      const lab = document.createElement('p');
      lab.className = 'valid-label';
      lab.textContent = c.label;
      const sub = document.createElement('p');
      sub.className = 'valid-sub';
      const qui = r && r.evaluateur ? r.evaluateur : '';
      const quand = r && r.date ? fmtDate(r.date) : '';
      const detail = [qui, quand].filter(Boolean).join(' · ');
      sub.textContent =
        st === 'valide' ? `Validé${detail ? ' — ' + detail : ''}` :
        st === 'non_valide' ? `Non validé${detail ? ' — ' + detail : ''}` :
        st === 'na' ? 'Non requis à votre niveau' : 'Non effectué';
      txt.append(lab, sub);
      if (c.eval && pdfs.includes(c.eval)) {  // affiché dès que le PDF existe
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'valid-pdf';
        btn.textContent = "📄 Consulter l'évaluation (PDF)";
        btn.addEventListener('click', () => openEvaluationPdf(year, c.eval, btn));
        txt.append(btn);
      }

      li.append(ico, txt);
      return li;
    }));
  }

  // PDF d'évaluation annuelle : téléchargé via le serveur (l'agent n'a pas forcément accès au Drive)
  async function openEvaluationPdf(year, type, btn) {
    const token = store.get(KEY_TOKEN);
    if (!token) return;
    const win = window.open('', '_blank');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Ouverture…';
    try {
      const res = await api('livret_pdf', { token, annee: String(year), type });
      const bin = atob(res.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      if (win) win.location.href = url;
      else { const a = document.createElement('a'); a.href = url; a.download = res.nom || `evaluation-${year}-${type}.pdf`; a.click(); }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (win) win.close();
      if (AUTH_ERRORS.includes(err.message)) return logout();
      alert(err instanceof NetworkError ? 'Réseau indisponible : évaluation non consultable hors ligne.' : err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  // Camembert (anneau SVG) : rempli selon le % du quota ; rouge et battant à 100 % et plus
  function pieChart(pct, full) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('class', 'pie' + (full ? ' pie-full' : ''));
    svg.setAttribute('aria-hidden', 'true');
    const R = 50, C = 2 * Math.PI * R;
    const bg = document.createElementNS(NS, 'circle');
    bg.setAttribute('class', 'pie-bg');
    const fg = document.createElementNS(NS, 'circle');
    fg.setAttribute('class', 'pie-fg');
    [bg, fg].forEach(c => { c.setAttribute('cx', '60'); c.setAttribute('cy', '60'); c.setAttribute('r', String(R)); });
    fg.setAttribute('stroke-dasharray', `0 ${C}`);
    fg.dataset.to = String(C * Math.min(pct, 100) / 100);
    fg.dataset.c = String(C);
    fg.setAttribute('transform', 'rotate(-90 60 60)');
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', '60'); t.setAttribute('y', '60');
    t.setAttribute('class', 'pie-pct');
    t.textContent = '0 %';
    t.dataset.to = String(pct);
    svg.append(bg, fg, t);
    return svg;
  }

  // Position RH d'une FMPA : repos, temps de travail (TT) ou non renseignée
  function positionRH(p) {
    const s = String(p || '').toLowerCase();
    if (/repos/.test(s)) return 'repos';
    if (/travail|\btt\b/.test(s)) return 'tt';
    return 'autre';
  }

  /** Barre Repos / TT sous un compteur, avec légende (heures et %). */
  function repartitionRH(r, total) {
    r = r || { repos: 0, tt: 0, autre: 0 };
    const pct = h => Math.round(h / total * 100);
    const parts = [['repos', 'Repos'], ['tt', 'TT'], ['autre', 'Non renseigné']].filter(([k]) => r[k] > 0);
    const wrap = document.createElement('div');
    wrap.className = 'rh';
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', 'Répartition : ' + parts.map(([k, l]) => `${l} ${fmtH(r[k])} (${pct(r[k])} %)`).join(', '));
    const bar = document.createElement('div');
    bar.className = 'rh-bar';
    parts.forEach(([k]) => {
      const s = document.createElement('span');
      s.className = 'rh-' + k;
      s.style.width = (r[k] / total * 100) + '%';
      bar.append(s);
    });
    const leg = document.createElement('p');
    leg.className = 'rh-legend';
    parts.forEach(([k, l]) => {
      const i = document.createElement('span');
      const dot = document.createElement('i');
      dot.className = 'rh-' + k;
      i.append(dot, document.createTextNode(`${l} ${fmtH(r[k])} · ${pct(r[k])} %`));
      leg.append(i);
    });
    wrap.append(bar, leg);
    return wrap;
  }

  // Heures réalisées dans le cadre du GFOR (Gfor.gs) : compteur sans quota, seulement si le total de l'année est > 0
  function gforCounter(gfor, year) {
    const done = ((gfor && gfor.lignes) || [])
      .filter(l => Number(String(l.date).slice(0, 4)) === Number(year))
      .reduce((s, l) => s + (Number(l.heures) || 0), 0);
    if (!(done > 0)) return null;
    const card = document.createElement('article');
    card.className = 'counter no-quota gfor-counter';
    card.innerHTML = '<div class="counter-head"><strong>Heures réalisées dans le cadre du GFOR</strong><span>Formation</span></div>' +
      '<p class="counter-value"><span class="big" data-to="' + done + '">0</span><span class="unit"> h</span></p>' +
      '<p class="counter-note">Hors enveloppe SMPM / FMPA</p>';
    return card;
  }

  function renderCounters(L, list, year) {
    const box = $('#livret-counters');
    if (!L) { box.replaceChildren(); return; }
    const quotas = L.quotas || {};
    const hours = {};
    const rh = {};                       // heures par catégorie et position RH : { SMPM: { repos, tt, autre } }
    list.forEach(f => {
      const c = catOf(f.secteur), h = Number(f.heures) || 0;
      hours[c] = (hours[c] || 0) + h;
      const r = rh[c] || (rh[c] = { repos: 0, tt: 0, autre: 0 });
      r[positionRH(f.position)] += h;
    });

    const cards = CATS.filter(c => {
      if (c.key === 'SMPM') return true;
      const q = quotas[c.key];
      return (q && (!q.depuis || q.depuis <= year)) || hours[c.key] > 0;
    }).map(c => {
      const done = hours[c.key] || 0;
      const q = quotas[c.key] && (!quotas[c.key].depuis || quotas[c.key].depuis <= year) ? Number(quotas[c.key].quota) || 0 : 0;
      // Paliers : bleu < 80 %, orange à partir de 80 %, rouge une fois le quota atteint
      const level = !q ? '' : done >= q ? ' full' : done >= q * 0.8 ? ' warn' : '';

      const card = document.createElement('article');
      card.className = 'counter' + level + (q ? '' : ' no-quota');
      const head = document.createElement('div');
      head.className = 'counter-head';
      const name = document.createElement('strong');
      name.textContent = c.label;
      const sub = document.createElement('span');
      sub.textContent = c.sub;
      head.append(name, sub);

      const val = document.createElement('p');
      val.className = 'counter-value';
      const big = document.createElement('span');
      big.className = 'big';
      big.textContent = '0';
      big.dataset.to = String(done);
      const unit = document.createElement('span');
      unit.className = 'unit';
      unit.textContent = q ? ` / ${nf.format(q)} h` : ' h';
      val.append(big, unit);
      card.append(head, val);

      if (q) {
        const realPct = Math.round(done / q * 100);
        const fig = document.createElement('div');
        fig.className = 'pie-wrap';
        fig.setAttribute('role', 'img');
        fig.setAttribute('aria-label', `${c.label} : ${fmtH(done)} sur ${fmtH(q)}, ${realPct} %`);
        fig.append(pieChart(realPct, done >= q));
        card.append(fig);
        const note = document.createElement('p');
        if (done >= q) {
          note.className = 'counter-alert';
          note.setAttribute('role', 'note');
          note.textContent = 'STOP FMPA cette année';
        } else {
          note.className = 'counter-note';
          note.textContent = `Reste ${fmtH(q - done)}`;
        }
        card.append(note);
      } else {
        const note = document.createElement('p');
        note.className = 'counter-note';
        note.textContent = 'Hors quota';
        card.append(note);
      }
      if (done > 0) card.append(repartitionRH(rh[c.key], done));
      return card;
    });
    const gfor = gforCounter(L.gfor, year);
    box.replaceChildren(...cards, ...(gfor ? [gfor] : []));
    animateCounters(box);
  }

  // Remplissage progressif des compteurs (heures, camembert, %) jusqu'à la valeur réelle
  function animateCounters(box) {
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nums = Array.from(box.querySelectorAll('.counter-value .big[data-to], .pie-pct[data-to]'));
    const arcs = Array.from(box.querySelectorAll('.pie-fg[data-to]'));
    const pies = Array.from(box.querySelectorAll('.pie-full'));
    pies.forEach(p => p.classList.remove('pie-full'));   // le battement démarre une fois rempli
    const fin = () => {
      nums.forEach(el => { el.textContent = el.classList.contains('pie-pct') ? el.dataset.to + ' %' : nf.format(Number(el.dataset.to)); });
      arcs.forEach(el => el.setAttribute('stroke-dasharray', `${el.dataset.to} ${el.dataset.c}`));
      pies.forEach(p => p.classList.add('pie-full'));
    };
    if (reduce || !window.requestAnimationFrame) return fin();
    const DUR = 1200, t0 = performance.now();
    const ease = x => 1 - Math.pow(1 - x, 3);
    const step = now => {
      if (!box.isConnected) return;
      const k = Math.min(1, (now - t0) / DUR), e = ease(k);
      if (k >= 1) return fin();
      nums.forEach(el => {
        const v = Number(el.dataset.to) * e;
        el.textContent = el.classList.contains('pie-pct') ? Math.round(v) + ' %' : nf.format(Math.round(v * 10) / 10);
      });
      arcs.forEach(el => el.setAttribute('stroke-dasharray', `${Number(el.dataset.to) * e} ${el.dataset.c}`));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderFormations(L, list, year) {
    $('#livret-list-title').textContent = `Formations effectuées en ${year}`;
    const ol = $('#livret-list');
    const empty = $('#livret-empty');
    empty.hidden = !L || list.length > 0;
    empty.textContent = `Aucune formation enregistrée en ${year}.`;
    // Total de la liste et répartition par compteur : le compteur SMPM ne compte que Nord, Centre et Sud,
    // les FMPA Neige, ISS, SSH, Canyon vont dans leur propre compteur (comme le livret papier).
    const sum = $('#livret-list-sum');
    const parCat = {};
    let total = 0;
    list.forEach(f => {
      const h = Number(f.heures) || 0;
      total += h;
      const c = catOf(f.secteur || '');
      parCat[c] = (parCat[c] || 0) + h;
    });
    const cats = Object.keys(parCat).filter(c => parCat[c] > 0);
    sum.hidden = !list.length;
    if (list.length) {
      const nom = c => (CATS.find(x => x.key === c) || { label: c || 'Sans secteur' }).label;
      const ordre = c => { const i = CATS.findIndex(x => x.key === c); return i < 0 ? 99 : i; };
      const det = cats.sort((a, b) => ordre(a) - ordre(b)).map(c => `${nom(c)} ${fmtH(parCat[c])}`).join(' + ');
      sum.textContent = `${list.length} formation${list.length > 1 ? 's' : ''} · ${fmtH(total)} au total` +
        (cats.length > 1 ? ` (${det}) : chaque FMPA est comptée dans le compteur de son secteur, Nord, Centre et Sud dans SMPM.` : '');
    }
    ol.replaceChildren(...list.map(f => {
      const li = document.createElement('li');
      const [y, m, d] = f.date.split('-').map(Number);

      const date = document.createElement('time');
      date.className = 'fmpa-date';
      date.dateTime = f.date;
      const dd = document.createElement('strong');
      dd.textContent = String(d);
      const mm = document.createElement('span');
      mm.textContent = MOIS[m - 1] || '';
      date.append(dd, mm);

      const body = document.createElement('div');
      body.className = 'fmpa-body';
      const lieu = document.createElement('p');
      lieu.className = 'fmpa-lieu';
      lieu.textContent = f.lieu || 'Lieu non renseigné';
      const meta = document.createElement('p');
      meta.className = 'fmpa-meta';
      const tag = document.createElement('span');
      const cat = catOf(f.secteur);
      tag.className = 'tag tag-' + cat.toLowerCase();
      tag.textContent = cat === 'SMPM' && f.secteur ? `SMPM ${f.secteur.charAt(0) + f.secteur.slice(1).toLowerCase()}` : (f.secteur || '—');
      meta.append(tag);
      // Position RH : étiquette Repos / TT
      const pos = positionRH(f.position);
      if (pos !== 'autre') {
        const t = document.createElement('span');
        t.className = 'tag tag-rh tag-rh-' + pos;
        t.textContent = pos === 'repos' ? 'Repos' : 'TT';
        t.title = pos === 'repos' ? 'Sur repos' : 'Sur temps de travail';
        meta.append(document.createTextNode(' '), t);
      }
      const extra = [pos === 'autre' ? f.position : '', f.cu ? `CU ${f.cu}` : ''].filter(Boolean).join(' · ');
      if (extra) meta.append(document.createTextNode(' ' + extra));
      body.append(lieu, meta);

      if (f.themes && f.themes.length) {
        const det = document.createElement('details');
        const sum = document.createElement('summary');
        sum.textContent = `Thèmes abordés (${f.themes.length})`;
        const ul = document.createElement('ul');
        ul.className = 'chips';
        ul.append(...f.themes.map(t => { const c = document.createElement('li'); c.textContent = t; return c; }));
        det.append(sum, ul);
        body.append(det);
      }

      const fig = document.createElement('div');
      fig.className = 'fmpa-fig';
      const h = document.createElement('strong');
      h.textContent = fmtH(Number(f.heures) || 0);
      fig.append(h);
      if (f.corde) {
        const c = document.createElement('span');
        c.textContent = nf.format(f.corde) + ' m';
        fig.append(c);
      }

      li.append(date, body, fig);
      return li;
    }));
  }

  function renderApp() {
    const { me, session, qualifications, fonction } = state.data;
    setIdentity(`${me.prenom} ${me.nom}`, roleLabel(session, me, qualifications, fonction));
    $('#info-secteur').textContent = me.secteur || '—';
    $('#nav-sec-cu').hidden = !(canDeclare(session) || canIntervene(session));
    $('#nav-sec-cs').hidden = !canAllFmpa(session);
    $('#nav-fmpa').hidden = !canDeclare(session);
    $$('[data-page="fmpa"]').forEach(b => { b.hidden = !canEncadrer(state.data); });
    $('#nav-fmpa-all').hidden = !canAllFmpa(session);
    $('#nav-neige').hidden = !canNeige(state.data);
    $('#nav-orga-ct').hidden = !canEditAllFmpa(session);
    $('#nav-orga-cu').hidden = !canEncadrer(state.data);
    $('#nav-interv').hidden = !canIntervene(session);
    $('#nav-interv-all').hidden = !canAllInterv(session);
    $('#nav-aide').hidden = !canIntervene(session);
    $('#nav-csh-all').hidden = !canAllCsHeures(session);
    $('#nav-csh-gfor').hidden = !canCsGfor(session);
    $('#nav-sec-admin').hidden = !canEditAllFmpa(session);
    $('#nav-maint').hidden = !canEditAllFmpa(session);
    $('#nav-audience').hidden = !canEditAllFmpa(session);
    $('#nav-archivage').hidden = !canEditAllFmpa(session);
    $('#nav-bugs').hidden = !isAdm(session);
    majBandeauMaint();
    $('#home-interv-new').hidden = !canIntervene(session);

    const form = $('#form-profil');
    const sel = form.elements.grade;
    const choices = gradeChoices(state.options && state.options.grades, me.grade);
    sel.replaceChildren(...choices.map(c => new Option(c.label, c.code)));
    sel.value = me.grade;

    const dl = $('#list-affectations');
    dl.replaceChildren(...((state.options && state.options.affectations) || []).map(a => new Option(a, a)));

    form.elements.affectation.value = me.affectation || '';
    form.elements.email.value = me.email || '';
    form.elements.telephone.value = me.telephone || '';
    form.elements.consent_sms.checked = !!me.consent_sms;
    lockForm(form, !navigator.onLine || $('#offline-banner').hidden === false);

    renderQualifs(qualifications);
  }

  function lockForm(form, locked) {
    $$('input, select', form).forEach(el => { el.disabled = locked; });
    $('#btn-save').disabled = locked;
  }

  function renderQualifs(list) {
    const ul = $('#list-qualifs');
    ul.replaceChildren(...list.map(q => {
      const li = document.createElement('li');
      li.className = q.acquis ? 'yes' : 'no';
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = q.code.replace(' ', '');
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = q.label;
      const year = document.createElement('span');
      year.className = 'year';
      year.textContent = q.acquis ? (q.annee ? 'obtenu en ' + q.annee : 'acquis') : 'non acquis';
      li.append(badge, label, year);
      return li;
    }));
  }

  // ---------- événements ----------
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-goto]');
    if (!go) return;
    const target = go.dataset.goto;
    if (target === 'reset') { setMode('reset'); show('activate'); }
    else if (target === 'activate') { setMode('activate'); show('activate'); }
    else if (target === 'resend') { show('activate'); }       // garde le mode en cours
    else show(target);
    prefillEmail();
  });

  // Activation et mot de passe oublié partagent le même parcours (code SMS puis nouveau mot de passe)
  function setMode(mode) {
    state.mode = mode;
    const reset = mode === 'reset';
    $('#activate-title').textContent = reset ? 'Mot de passe oublié' : 'Activer mon compte';
    $('#activate-intro').textContent = reset
      ? "Saisissez l'adresse e-mail de votre compte. Un code vous sera envoyé par SMS pour choisir un nouveau mot de passe."
      : "Saisissez l'adresse e-mail enregistrée dans la liste du personnel. Un code vous sera envoyé par SMS.";
    $('#verify-title').textContent = reset ? 'Nouveau mot de passe' : 'Code reçu par SMS';
    $('#verify-pwd-label').textContent = reset ? 'Choisissez un nouveau mot de passe' : 'Choisissez un mot de passe';
    $('#verify-submit').textContent = reset ? 'Changer le mot de passe' : 'Activer';
  }

  $('#livret-csh-go').addEventListener('click', () => gotoPage('cs-heures'));
  $('#livret-year').addEventListener('change', e => {
    state.year = Number(e.target.value);
    renderLivretYear();
  });

  $('#btn-logout').addEventListener('click', () => {
    const n = (window.SMPM_FMPA ? window.SMPM_FMPA.pending() : 0) + (window.SMPM_ITV ? window.SMPM_ITV.pending() : 0) + (window.SMPM_EVAL ? window.SMPM_EVAL.pending() : 0) + (window.SMPM_POI ? window.SMPM_POI.pending() : 0)
      + (window.SMPM_INV ? window.SMPM_INV.pending() : 0);
    if (n && !confirm(`${n} saisie${n > 1 ? 's' : ''} (FMPA, intervention, évaluation, point d’intérêt ou inventaire) ${n > 1 ? 'ne sont' : 'n’est'} pas encore envoyée${n > 1 ? 's' : ''}. ` +
      'Se déconnecter les supprimera de cet appareil. Continuer ?')) return;
    logout(true);
  });
  $('#btn-menu').addEventListener('click', openMenu);
  $('#maintenance-retry').addEventListener('click', () => verifierMaint(true));
  $('#maintenance-banner .link').addEventListener('click', () => gotoPage('admin-maintenance'));
  $('#maintenance-logout').addEventListener('click', () => logout(true));
  $('#btn-identity').addEventListener('click', () => gotoPage('infos'));
  $('#btn-intervention').addEventListener('click', toggleMode);
  $('#btn-home').addEventListener('click', () => gotoPage(isIntervention() ? 'accueil' : 'livret'));
  $('#btn-sync').addEventListener('click', syncAll);
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go && !go.disabled) gotoPage(go.dataset.go);
  });
  $('#btn-close').addEventListener('click', closeMenu);
  $('#scrim').addEventListener('click', closeMenu);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  $$('.drawer-nav button[data-page]').forEach(btn => btn.addEventListener('click', () => gotoPage(btn.dataset.page)));
  $('#nav-fmpa .nav-group-btn').addEventListener('click', e => {
    setFmpaGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  $('#nav-orga .nav-group-btn').addEventListener('click', e => {
    setOrgaGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  $('#nav-interv .nav-group-btn').addEventListener('click', e => {
    setIntervGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  $('#nav-aide .nav-group-btn').addEventListener('click', e => {
    setAideGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  $('#nav-neige .nav-group-btn').addEventListener('click', e => {
    setNeigeGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  $('#nav-livret .nav-group-btn').addEventListener('click', e => {
    setLivretGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  $('#nav-csh .nav-group-btn').addEventListener('click', e => {
    setCshGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  $('#nav-doc .nav-group-btn').addEventListener('click', e => {
    setDocGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  $('#nav-admin .nav-group-btn').addEventListener('click', e => {
    setAdminGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  // Vue RH (CTD, administrateurs) : l'espace RH dans la même fenêtre (même stockage, y compris application installée)
  $('#nav-vue-rh').addEventListener('click', () => { location.href = 'rh.html?vue=admin'; });
  $('#nav-gst .nav-group-btn').addEventListener('click', e => {
    setGstGroup(e.currentTarget.getAttribute('aria-expanded') !== 'true');
  });
  // Vue GST (CTD, administrateurs) : l'espace GST dans la même fenêtre, avec le jeton de l'application
  $('#nav-vue-gst').addEventListener('click', () => { location.href = 'gst.html?vue=admin'; });

  $('#form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const email = f.elements.email.value.trim();
    const password = f.elements.password.value;
    setLoginPhase('busy');
    let res;
    try {
      res = await api('login', { email, password });
    } catch (err) {
      f.elements.password.value = '';
      setLoginPhase('fail', err instanceof NetworkError ? 'Connexion impossible. Vérifiez votre réseau.' : err.message);
      return;
    }
    store.set(KEY_EMAIL, email);
    store.set(KEY_TOKEN, res.token);
    f.reset();
    setLoginPhase('ok');
    await new Promise(r => setTimeout(r, 700));      // laisse lire « Connexion réussie »
    await init();
  });

  $('#login-retry').addEventListener('click', () => {
    setLoginPhase('idle');
    const f = $('#form-login');
    if (!f.elements.email.value) prefillEmail();
    f.elements.password.focus();
  });

  $('#form-request').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    setBusy(f, true);
    try {
      const email = f.elements.email.value.trim();
      await api('request_code', { email });
      state.pendingEmail = email;
      $('#verify-hint').textContent =
        "Si cette adresse figure dans la liste avec un numéro de téléphone, un code vient d'être envoyé par SMS. Il est valable 10 minutes.";
      show('verify');
    } catch (err) {
      showError(f, err instanceof NetworkError ? 'Connexion impossible. Vérifiez votre réseau.' : err.message);
    } finally { setBusy(f, false); }
  });

  $('#form-verify').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    if (f.elements.password.value !== f.elements.password2.value) {
      return showError(f, 'Les deux mots de passe ne correspondent pas.');
    }
    setBusy(f, true);
    try {
      const res = await api('verify_code', {
        email: state.pendingEmail,
        code: f.elements.code.value.trim(),
        password: f.elements.password.value,
      });
      store.set(KEY_EMAIL, state.pendingEmail);
      store.set(KEY_TOKEN, res.token);
      f.reset();
      await init();
    } catch (err) {
      showError(f, err instanceof NetworkError ? 'Connexion impossible. Vérifiez votre réseau.' : err.message);
    } finally { setBusy(f, false); }
  });

  $('#form-profil').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const me = state.data.me;
    const changes = {};
    ['grade', 'affectation', 'email', 'telephone'].forEach(k => {
      const v = f.elements[k].value.trim();
      if (v !== String(me[k] || '')) changes[k] = v;
    });
    const optin = f.elements.consent_sms.checked;
    if (optin !== !!me.consent_sms) changes.consent_sms = optin;
    if (!Object.keys(changes).length) { $('.ok', f).textContent = 'Aucune modification.'; return; }

    setBusy(f, true);
    $('.error', f).textContent = '';
    $('.ok', f).textContent = '';
    try {
      const data = await api('update_me', { token: store.get(KEY_TOKEN), changes });
      if (state.data && state.data.fonction && !data.fonction) data.fonction = state.data.fonction;
      state.data = data;
      store.set(KEY_CACHE, JSON.stringify({ data, options: state.options }));
      renderApp();
      $('.ok', f).textContent = 'Modifications enregistrées.';
    } catch (err) {
      if (AUTH_ERRORS.includes(err.message)) return logout();
      showError(f, err instanceof NetworkError ? 'Hors ligne : modification impossible.' : err.message);
    } finally { setBusy(f, false); }
  });

  window.addEventListener('online', () => { if (store.get(KEY_TOKEN)) { state.keepPage = true; init(); } });
  window.addEventListener('offline', () => { if (!$('#view-app').hidden) { setOffline(true); lockForm($('#form-profil'), true); } });

  // Accès partagé pour les rubriques chargées à part (fmpa.js)
  window.SMPM_APP = {
    api, token: () => store.get(KEY_TOKEN), NetworkError, AUTH_ERRORS, logout,
    // Libellé d'un échec réseau : « Hors ligne » seulement sans réseau, sinon le serveur est en cause
    netLabel: () => (!navigator.onLine || !$('#offline-banner').hidden) ? 'Hors ligne' : 'Serveur occupé',
    livret: () => state.livret,
    me: () => (state.data && state.data.me) || null,
    goto: name => gotoPage(name),
    home: () => (isIntervention() ? 'accueil' : 'livret'),
    flash,
    section: () => {
      if (!state.data) return '';
      const f = state.data.fonction;
      return String((f && f.sections && f.sections[0]) || state.data.session.section || state.data.me.secteur || '');
    },
    canEditAll: () => !!state.data && canEditAllFmpa(state.data.session),
    pieChart: (pct, full) => pieChart(pct, full),
    animateCounters: box => animateCounters(box),
    csAccess: () => !!state.data && canAllFmpa(state.data.session),
    // Données d'intervention (liste, tableau de bord) : CT et administrateurs seulement
    allInterv: () => !!state.data && canAllInterv(state.data.session),
    // Gestion du personnel (personnel.js) : grades proposés et centres d'affectation connus
    gradeChoices: current => gradeChoices(state.options && state.options.grades, current),
    affectations: () => (state.options && state.options.affectations) || [],
    invGerer: () => !!state.data && canInvGerer(state.data.session),
    // Administration › Maintenance (maintenance.js) : état reçu à l'ouverture, mis à jour après chaque bascule
    maintenance: () => (state.data && state.data.maintenance) || null,
    setMaintenance: m => {
      if (!state.data) return;
      state.data.maintenance = m || null;
      const c = store.getJSON(KEY_CACHE);
      if (c && c.data) { c.data.maintenance = state.data.maintenance; store.set(KEY_CACHE, JSON.stringify(c)); }
      majBandeauMaint();
    },
    voirPosDroit: () => !!state.data && canVoirPos(state.data.session),
    poiDroits: () => ({ creer: !!state.data && canPoiCreate(state.data.session), modifier: !!state.data && canPoiEdit(state.data.session), gerer: !!state.data && canPoiAdmin(state.data.session) }),
  };

  // ---------- synchronisation manuelle (icône du bandeau) ----------
  // Envoie les FMPA en attente, recharge le livret, les points d'intérêt et met à jour les fiches techniques.
  let syncBusy = false;
  function setSyncBusy(on) {
    syncBusy = on;
    document.body.classList.toggle('fiches-syncing', on);
    $('#btn-sync').disabled = on || !navigator.onLine;
  }
  async function syncAll() {
    if (syncBusy || !navigator.onLine || !store.get(KEY_TOKEN)) return;
    setSyncBusy(true);
    try {
      await retryOnline();
      if (window.SMPM_FMPA) await window.SMPM_FMPA.flush();
      if (window.SMPM_ITV) await window.SMPM_ITV.flush();
      if (window.SMPM_EVAL) await window.SMPM_EVAL.flush();
      if (window.SMPM_THEMES) await window.SMPM_THEMES.flush();
      if (window.SMPM_POI) await window.SMPM_POI.flush();
      if (window.SMPM_INV) await window.SMPM_INV.flush();
      if (window.SMPM_SOIEC) await window.SMPM_SOIEC.flush();
      await loadLivret();
      if (window.SMPM_POI) await window.SMPM_POI.refresh();
      if (window.SMPM_INV && state.page === 'inventaire') await window.SMPM_INV.refresh();
      if (window.SMPM_FICHES) await window.SMPM_FICHES.sync();
    } finally {
      setSyncBusy(false);
      if (window.SMPM_FICHES) window.SMPM_FICHES.render();
    }
  }
  window.addEventListener('online', () => setSyncBusy(syncBusy));
  window.addEventListener('offline', () => setSyncBusy(syncBusy));

  // ---------- démarrage ----------
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
    // Toucher une notification alors que l'application est ouverte : le service worker demande la page
    navigator.serviceWorker.addEventListener('message', e => {
      if (!(e.data && e.data.type === 'goto' && e.data.page)) return;
      // application encore en chargement (ou écran de connexion) : page ouverte dès l'entrée
      if (state.data && !$('#view-app').hidden) ouvrirDepuisNotif(e.data.page, e.data.notif);
      else { startPage = e.data.page; startNotif = e.data.notif || null; }
    });
    // version affichée = celle du service worker qui sert réellement la page
    const showVersion = () => {
      const sw = navigator.serviceWorker.controller, el = document.getElementById('app-version');
      if (!sw || !el) return;
      const ch = new MessageChannel();
      ch.port1.onmessage = e => { if (e.data) { versionLocale = +e.data || 0; el.textContent = 'v' + e.data; el.hidden = false; marquerAncienne(ancienne); } };
      sw.postMessage('version', [ch.port2]);
    };
    // Ancienne version : toute l'application passe en noir et blanc (classe sur <html>),
    // le numéro de version devient un bouton « mettre à jour ».
    let versionLocale = 0, ancienne = false;
    const marquerAncienne = on => {
      ancienne = !!on;
      document.documentElement.classList.toggle('version-ancienne', ancienne);
      const el = document.getElementById('app-version');
      if (!el) return;
      if (versionLocale) el.textContent = 'v' + versionLocale + (ancienne ? ' · mettre à jour' : '');
      if (ancienne) { el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Ancienne version : toucher pour mettre à jour'); }
      else { el.removeAttribute('role'); el.removeAttribute('aria-label'); }
    };
    showVersion();
    // Nouvelle version installée pendant l'utilisation : la page affichée est encore l'ancienne.
    // Rechargement automatique (même page) si aucune saisie n'est en cours, sinon proposé par un message.
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    const typing = () => {
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'search') return true;
      const poiForm = document.getElementById('poi-form');
      if (window.SMPM_NOUVEAUTES && window.SMPM_NOUVEAUTES.ouverte()) return true;
      return (poiForm && !poiForm.hidden) || state.page === 'bug' || state.page === 'infos' || !!(window.SMPM_INV && window.SMPM_INV.busy());
    };
    const reloadNow = () => {
      if (reloading) return;
      reloading = true;
      const p = state.data && state.page && state.page !== 'livret' ? '?page=' + encodeURIComponent(state.page) : '';
      location.replace(location.pathname + p);
    };
    let pageAncienne = false;                          // page servie par un service worker remplacé depuis
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return showVersion();        // première installation : rien à recharger
      if (!typing()) return reloadNow();
      pageAncienne = true;                             // saisie en cours : on ne recharge pas, la page reste l'ancienne
      marquerAncienne(true);
    });
    // Vérification de version : le navigateur ne revérifie sw.js qu'à l'ouverture (ou toutes les 24 h) ;
    // une application laissée ouverte en arrière-plan peut donc rester longtemps sur une ancienne version.
    let dernierControle = 0;
    const verifierVersion = async () => {
      if (!navigator.onLine || Date.now() - dernierControle < 60000) return;
      dernierControle = Date.now();
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      if (reg) reg.update().catch(() => {});          // nouvelle version → installation → rechargement (controllerchange)
      try {
        const txt = await (await fetch('./sw.js', { cache: 'no-store' })).text();
        const m = txt.match(/smpm84-shell-v(\d+)/), enLigne = m ? +m[1] : 0;
        if (versionLocale && enLigne) marquerAncienne(pageAncienne || enLigne > versionLocale);
      } catch (e) { /* réseau indisponible : pas de verdict */ }
    };
    const mettreAJour = async () => {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      if (reg) await reg.update().catch(() => {});
      reloadNow();
    };
    document.getElementById('app-version')?.addEventListener('click', () => { if (ancienne) mettreAJour(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (ancienne && !typing()) return mettreAJour(); // retour dans l'application : mise à jour si rien n'est en cours
      verifierVersion();
    });
    window.addEventListener('online', verifierVersion);
    setInterval(() => { if (document.visibilityState === 'visible') verifierVersion(); }, 30 * 60000);
    setTimeout(verifierVersion, 5000);
  }
  init();
})();

/* Bouton « afficher / masquer » sur chaque champ mot de passe */
(function () {
  const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.1 10.1 0 0 1 12 19C5 19 1 12 1 12a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A9.1 9.1 0 0 1 12 4c7 0 11 7 11 7a18.6 18.6 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  function setState(input, btn, visible) {
    input.type = visible ? 'text' : 'password';
    btn.innerHTML = visible ? EYE_OFF : EYE;
    btn.setAttribute('aria-label', visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
    btn.setAttribute('aria-pressed', visible ? 'true' : 'false');
  }
  document.querySelectorAll('input[type="password"]').forEach(input => {
    const wrap = document.createElement('span');
    wrap.className = 'pwd-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pwd-toggle';
    wrap.appendChild(btn);
    setState(input, btn, false);
    btn.addEventListener('click', () => {
      setState(input, btn, input.type === 'password');
      input.focus();
    });
    // Remasquer après envoi ou réinitialisation du formulaire
    if (input.form) {
      input.form.addEventListener('submit', () => setState(input, btn, false));
      input.form.addEventListener('reset', () => setState(input, btn, false));
    }
  });
})();
