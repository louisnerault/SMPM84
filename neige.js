// Gardes postées NEIGE (menu « Chefs d'unité › Gardes postées NEIGE », action neige : back-end Neige.gs, dépôt privé).
// Cinq sous-rubriques, une par étape de la garde du Mont Serein :
//   neige-ouverture   : le chef de poste (chef d'unité qualifié NEIGE) ouvre la garde (date, heure, présents) ;
//                       l'administrateur, le CTD et le CDS neige sont prévenus. Gardes récentes en dessous.
//   neige-inventaire  : inventaire du lot neige, ou « non réalisé » avec justification ;
//   neige-manoeuvre   : durée et techniques (comptées en FMPA neige pour chaque présent), ou justification ;
//   neige-interv      : interventions pendant la garde (si oui : formulaire de saisie d'intervention) ;
//   neige-fermeture   : vérifie que les trois rubriques sont renseignées, puis ferme la garde.
//   neige-conditions  : webcams du Mont Ventoux, conditions d'enneigement et indicateurs de nivologie
//                       (neige-conditions.js, sources publiques, sans back-end) ;
//   neige-toutes      : toutes les gardes de l'unité (CDS neige, CTD, administrateurs), filtres année / état.
// Les étapes 2 à 5 n'apparaissent dans le menu que si le chef de poste a une garde ouverte.
// Rappel push à 18h30 au chef de poste si la garde est incomplète ; encadrement prévenu le lendemain à 9h.
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const app = () => window.SMPM_APP;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
  const fmtH = h => nf.format(h) + ' h';
  const dLong = iso => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  const dCourt = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || ''); };
  const hm = h => { const m = /(\d{1,2}):(\d{2})(?!.*\d{1,2}:\d{2})/.exec(String(h || '')); return m ? m[1].padStart(2, '0') + 'h' + m[2] : ''; };
  const todayIso = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const nowHm = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const sid = () => 'neige-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

  // Flocon (six branches) : icône de la rubrique, aussi dans le menu (index.html)
  const FLOCON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v20M3.34 7l17.32 10M3.34 17L20.66 7"/><path d="M9.5 3.6L12 5.6l2.5-2M9.5 20.4l2.5-2 2.5 2M4.1 9.6l3.1-.5-1.1-3M19.9 14.4l-3.1.5 1.1 3M4.1 14.4l3.1.5-1.1 3M19.9 9.6l-3.1-.5 1.1-3"/></svg>';
  // Maison surmontée d'un flocon : intervention faite pendant une garde postée (aussi dans intervention-list.js)
  const MAISON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12L12 3.8l9.5 8.2"/><path d="M5 10.4V21h14V10.4"/><g stroke-width="1.4"><path d="M12 12v7M8.97 13.75l6.06 3.5M15.03 13.75l-6.06 3.5"/></g></svg>';
  const ETAPES = [
    { id: 'ouverture', page: 'neige-ouverture', nom: 'Ouverture' },
    { id: 'inventaire', page: 'neige-inventaire', nom: 'Inventaire' },
    { id: 'manoeuvre', page: 'neige-manoeuvre', nom: 'Manœuvre' },
    { id: 'interv', page: 'neige-interv', nom: 'Interventions' },
    { id: 'fermeture', page: 'neige-fermeture', nom: 'Fermeture' },
  ];
  const DUREES = [0.5, 1, 1.5, 2, 3, 4];

  let data = null;
  let toutes = null;                // gardes de toute l'unité (sous-rubrique Toutes les gardes)
  let fTout = { annee: String(new Date().getFullYear()), etat: 'tous' };
  let etape = 'ouverture';
  let busy = false;
  let msg = '';
  let subId = sid();
  let filtre = '';
  const choix = new Set();          // présents cochés (ouverture)
  let editMan = -1;                 // manœuvre en cours de modification (index) ; -1 = ajout
  const brouillon = {};             // statut choisi (fait / non réalisé) par étape, avant enregistrement

  const root = () => $('#neige-body');
  function catch401(e) { if ((app().AUTH_ERRORS || []).includes(e.message)) { app().logout(); return true; } return false; }

  async function call(op, extra) {
    busy = true; msg = ''; render();
    try {
      return await app().api('neige', Object.assign({ token: app().token(), op }, extra || {}));
    } catch (e) {
      if (catch401(e)) return null;
      msg = e instanceof app().NetworkError ? 'Pas de réseau : réessayez dans un instant.' : (e.message || 'Échec de l’enregistrement');
      return null;
    } finally { busy = false; }
  }

  async function load() {
    if (!app() || !app().token()) return;
    const st = $('#neige-state');
    if (st) st.textContent = data ? '' : 'Chargement…';
    try {
      data = await app().api('neige', { token: app().token(), op: 'data' });
      if (etape === 'toutes' && data.superviseur) toutes = (await app().api('neige', { token: app().token(), op: 'toutes' })).postes;
      if (st) st.textContent = '';
      badge();
    } catch (e) {
      if (catch401(e)) return;
      if (st) st.textContent = e instanceof app().NetworkError ? 'Pas de réseau : données non chargées.' : (e.message || 'Chargement impossible');
    }
    render();
  }

  // ---------- état d'une garde ----------
  const maGarde = () => data && data.postes.find(p => p.moiChef && p.statut !== 'clos');
  const gardesOuvertes = () => (data ? data.postes.filter(p => p.statut !== 'clos') : []);
  function etatEtape(p, id) {
    if (!p) return 'todo';
    if (id === 'ouverture') return 'ok';
    if (id === 'inventaire') return p.inv === 'fait' ? 'ok' : p.inv ? 'nr' : 'todo';
    if (id === 'manoeuvre') return p.man === 'fait' ? 'ok' : p.man ? 'nr' : 'todo';
    if (id === 'interv') return p.itv ? 'ok' : 'todo';
    return p.statut === 'clos' ? 'ok' : 'todo';
  }

  // Pastille du menu : étapes restant à renseigner sur la garde ouverte du chef de poste (inventaire, manœuvre,
  // interventions, fermeture)
  function badge() {
    const p = maGarde();
    const k = p ? ETAPES.filter(e => e.id !== 'ouverture' && etatEtape(p, e.id) === 'todo').length : 0;
    document.querySelectorAll('[data-neige-count]').forEach(b => { b.textContent = k ? String(k) : ''; b.hidden = !k; });
    // Inventaire, Manœuvre, Interventions, Fermeture : seulement quand le chef de poste a une garde ouverte
    document.querySelectorAll('[data-neige-etape]').forEach(b => { b.hidden = !p; });
    // pastille sur chaque étape encore à renseigner
    document.querySelectorAll('[data-neige-todo]').forEach(b => { b.hidden = !p || etatEtape(p, b.dataset.neigeTodo) !== 'todo'; });
    const sup = !!(data && data.superviseur);
    document.querySelectorAll('[data-neige-sup]').forEach(b => { b.hidden = !sup; });
    memoriser(p);
    rappelFermeture();
  }

  // Garde ouverte gardée sur l'appareil : sert au préremplissage des interventions (aussi hors ligne, mode intervention)
  const KEY_GARDE = 'smpm_neige_garde';
  let memoId = '';
  function memoriser(p) {
    // garde ouverte : formulaire d'intervention chargé à l'avance pour une saisie rapide pendant la garde
    if (p && p.id !== memoId && window.SMPM_ITV && window.SMPM_ITV.prefetch) { try { window.SMPM_ITV.prefetch(); } catch (e) {} }
    memoId = p ? p.id : '';
    try {
      if (p) localStorage.setItem(KEY_GARDE, JSON.stringify({ id: p.id, date: p.date, chef: p.chef, chefCle: (p.presents || []).filter(x => x.label === p.chef).map(x => x.cle)[0] || '', presents: (p.presents || []).map(x => ({ cle: x.cle, label: x.label })) }));
      else if (data) localStorage.removeItem(KEY_GARDE);
    } catch (e) { /* stockage indisponible */ }
  }
  function gardeMemo() { try { return JSON.parse(localStorage.getItem(KEY_GARDE) || 'null'); } catch (e) { return null; } }

  /** Préremplissage d'une nouvelle intervention pendant une garde (fmpa.js, SMPM_ITV) : null sans garde ouverte. */
  function prefillItv() {
    const g = gardeMemo();
    if (!g) return null;
    // personnes en clé « NOM|PRÉNOM » : la grille de présence du formulaire ne contient que les NOMS
    const cleDe = x => (typeof x === 'string' ? x : x.cle || x.label);
    // tous les présents en TT, chef de poste compris (il est aussi chef d'unité de l'intervention)
    return { date: g.date, cu: g.chefCle || g.chef, presents: (g.presents || []).map(cleDe), choix: /milieu\s+enneig/i };
  }

  // Rappel flottant en haut de l'écran à partir de 18h tant que la garde du chef de poste n'est pas fermée
  let rappelTimer = null;
  function rappelFermeture() {
    let b = document.getElementById('neige-rappel');
    const p = maGarde();
    const h = new Date().getHours();
    const voir = !!p && (h >= 18 || p.date < todayIso());
    if (!voir) { if (b) b.hidden = true; }
    else {
      if (!b) {
        b = document.createElement('div');
        b.id = 'neige-rappel';
        b.className = 'ng-rappel';
        b.setAttribute('role', 'alert');
        b.innerHTML = `<span class="ng-rappel-ico">${FLOCON}</span><span><strong>Garde postée NEIGE non fermée</strong><span>Pensez à fermer votre garde.</span></span><button type="button">Fermer la garde</button>`;
        b.querySelector('button').addEventListener('click', () => app().goto('neige-fermeture'));
        document.body.appendChild(b);
      }
      b.hidden = false;
    }
    clearTimeout(rappelTimer);
    if (p) rappelTimer = setTimeout(rappelFermeture, 60e3);
  }

  // ---------- éléments communs ----------
  function stepper(p) {
    return `<ol class="ng-steps">${ETAPES.map((e, i) => {
      const s = etatEtape(p, e.id);
      const sym = s === 'ok' ? '✓' : s === 'nr' ? '!' : String(i + 1);
      return `<li class="ng-step ng-${s}${e.id === etape ? ' ng-cur' : ''}"><button type="button" data-go="${e.page}" aria-current="${e.id === etape ? 'step' : 'false'}"><span class="ng-dot">${sym}</span><span class="ng-lib">${e.nom}</span></button></li>`;
    }).join('')}</ol>`;
  }

  function entete(p) {
    if (!p) {
      return `<div class="ng-hero ng-hero-off"><span class="ng-ico">${FLOCON}</span><div><strong>Aucune garde ouverte</strong><span>${data && data.peutOuvrir ? 'Ouvrez la garde pour commencer.' : 'Le chef de poste ouvre la garde depuis la rubrique Ouverture.'}</span></div></div>`;
    }
    const chips = (p.presents || []).map(x => `<li${x.label === p.chef ? ' class="ng-chef"' : ''}>${esc(x.label)}${x.label === p.chef ? ' · chef de poste' : ''}</li>`).join('');
    return `<div class="ng-hero${p.statut === 'clos' ? ' ng-hero-clos' : ''}"><span class="ng-ico">${FLOCON}</span><div>
      <strong>${esc(dLong(p.date))}</strong>
      <span>Mont Serein · ouverte à ${esc(hm(p.heure))}${p.fermeture ? ' · fermée à ' + esc(hm(p.fermeture)) : ''}</span>
      <ul class="chips ng-chips">${chips}</ul></div>
      <span class="ng-badge ${p.statut === 'clos' ? 'ng-badge-clos' : ''}">${p.statut === 'clos' ? 'Fermée' : 'En cours'}</span></div>`;
  }

  const seg = (k, val) => `<div class="seg ng-seg" role="group">
      <button type="button" data-seg="${k}" data-v="fait" aria-pressed="${val !== 'non_realise'}">Réalisé${k === 'manoeuvre' ? 'e' : ''}</button>
      <button type="button" data-seg="${k}" data-v="non_realise" aria-pressed="${val === 'non_realise'}">Non réalisé${k === 'manoeuvre' ? 'e' : ''}</button></div>`;

  const lectureSeule = p => `<p class="orga-note">${p ? `Garde de ${esc(p.chef)} : seul le chef de poste peut la renseigner.` : 'Aucune garde ouverte à votre nom.'}</p>
    ${!p && data.peutOuvrir ? '<button type="button" class="primary" data-go="neige-ouverture">Ouvrir une garde</button>' : ''}`;

  // ---------- étapes ----------
  function vueOuverture() {
    const p = maGarde();
    let h = '';
    if (p) {
      h += `<p class="orga-note">Garde ouverte. L’administrateur, le CTD et le CDS neige ont été prévenus.</p>
        <button type="button" class="primary" data-go="neige-inventaire">Continuer : inventaire du lot neige</button>`;
    } else if (data.peutOuvrir) {
      const f = filtre.toLowerCase();
      const agents = (data.agents || []).filter(a => a.cle !== data.moi.cle);
      const vus = agents.filter(a => !f || a.label.toLowerCase().includes(f));
      h += `<form class="ng-card" data-form="ouvrir">
        <h2 class="section-title">Ouvrir la garde</h2>
        <div class="ng-2col">
          <label>Date<input type="date" name="date" value="${todayIso()}" required></label>
          <label>Heure d’ouverture<input type="time" name="heure" value="${nowHm()}" required></label>
        </div>
        <label>Spécialistes présents <span class="grid-badge">${choix.size + 1}</span></label>
        <p class="muted small">Vous êtes inscrit comme chef de poste. Ajoutez le ou les autres spécialistes NEIGE.</p>
        <input type="search" class="grid-search" id="neige-filtre" placeholder="Rechercher un spécialiste NEIGE" value="${esc(filtre)}">
        <ul class="grid-list ng-agents">
          <li class="grid-row checked"><span class="who"><strong>${esc(data.moi.label)}</strong><span>Chef de poste</span></span></li>
          ${vus.map(a => `<li class="grid-row${choix.has(a.cle) ? ' checked' : ''}" data-agent="${esc(a.cle)}" role="checkbox" aria-checked="${choix.has(a.cle)}" tabindex="0"><span class="who"><strong>${esc(a.label)}</strong><span>Qualifié NEIGE</span></span><span class="ng-check">${choix.has(a.cle) ? '✓' : ''}</span></li>`).join('') || '<li class="muted small">Aucun spécialiste trouvé.</li>'}
        </ul>
        <button type="submit" class="primary"${busy ? ' disabled' : ''}>Ouvrir la garde</button>
        <p class="muted small">L’administrateur, le CTD et le CDS neige reçoivent une notification.</p>
      </form>`;
    } else {
      h += '<p class="orga-note">L’ouverture d’une garde est réservée aux chefs d’unité qualifiés NEIGE.</p>';
    }
    const autres = data.postes.filter(x => !(x.moiChef && x.statut !== 'clos'));
    if (autres.length) {
      h += `<h2 class="section-title">${data.superviseur ? 'Gardes en cours et récentes' : 'Gardes récentes'}</h2><ul class="ng-hist">${autres.map(x => {
        const n = (x.manques || []).filter(m => m !== 'fermeture du poste').length;
        return `<li class="ng-hist-item"><div class="ng-hist-l"><strong>${esc(dCourt(x.date))} · ${esc(hm(x.heure))}</strong><span>${esc(x.chef)} · ${(x.presents || []).length} présents</span></div>
          <div class="ng-hist-r">${x.man === 'fait' ? `<span class="chip chip-edit">${fmtH(x.manH)}</span>` : ''}
          <span class="chip ${x.statut === 'clos' ? 'chip-ro' : n ? 'orga-chip-complet' : 'orga-chip-cu'}">${x.statut === 'clos' ? 'Fermée' : n ? `${n} à compléter` : 'À fermer'}</span></div></li>`;
      }).join('')}</ul>`;
    }
    return h;
  }

  function vueInventaire(p) {
    const st = brouillon.inventaire || p.inv || 'fait';
    return `<form class="ng-card" data-form="inventaire" data-id="${esc(p.id)}">
      <h2 class="section-title">Inventaire du lot neige</h2>
      ${seg('inventaire', st)}
      ${st === 'fait'
        ? `<p class="muted small">La composition du lot neige sera ajoutée prochainement. Notez les manques ou anomalies constatés.</p>
           <label>Observations<textarea name="observations" rows="4" maxlength="2000" placeholder="RAS, ou matériel manquant / abîmé…">${esc(p.invObs)}</textarea></label>`
        : `<label>Justification <span class="req">*</span><textarea name="justification" rows="3" maxlength="1000" placeholder="Ex. : interventions successives toute la journée" required>${esc(p.invJust)}</textarea></label>`}
      <button type="submit" class="primary"${busy ? ' disabled' : ''}>Enregistrer et continuer</button>
    </form>`;
  }

  // « 1 h · DVA » ou « 2 manœuvres · 1,5 h : DVA ; sondage »
  function libMans(p) {
    const m = p.mans || [];
    return m.length > 1 ? `${m.length} manœuvres · ${fmtH(p.manH)} (${m.map(x => fmtH(x.h) + ' ' + x.txt).join(' ; ')})` : `${fmtH(p.manH)} · ${p.manTxt}`;
  }

  function vueManoeuvre(p) {
    const mans = p.mans || [];
    const ed = editMan >= 0 && editMan < mans.length ? editMan : -1;
    const st = mans.length ? 'fait' : (brouillon.manoeuvre || p.man || 'fait');
    const d = ed >= 0 ? mans[ed].h : '';
    const total = mans.reduce((t, x) => t + x.h, 0);
    const liste = mans.length ? `<div class="ng-card">
      <h2 class="section-title">Manœuvres de la garde <span class="grid-badge">${mans.length}</span></h2>
      <ul class="ng-hist">${mans.map((m, i) => `<li class="ng-man${i === ed ? ' ng-man-ed' : ''}">
        <div class="ng-hist-l"><strong>Manœuvre ${i + 1} · ${esc(fmtH(m.h))}</strong><span>${esc(m.txt)}</span></div>
        <span class="ng-man-act"><button type="button" class="pill" data-man-edit="${i}"${busy ? ' disabled' : ''}>Modifier</button>
        <button type="button" class="pill" data-man-del="${i}"${busy ? ' disabled' : ''}>Retirer</button></span></li>`).join('')}</ul>
      <p class="orga-note small">Total ${esc(fmtH(total))}, compté dans les heures FMPA neige de chaque spécialiste présent (une séance par manœuvre).</p>
      <button type="button" class="primary" data-go="${suivante('manoeuvre')}">Continuer</button>
    </div>` : '';
    return liste + `<form class="ng-card" data-form="manoeuvre" data-id="${esc(p.id)}">
      <h2 class="section-title">${ed >= 0 ? `Modifier la manœuvre ${ed + 1}` : mans.length ? 'Ajouter une autre manœuvre' : 'Manœuvre'}</h2>
      ${mans.length ? '' : seg('manoeuvre', st)}
      ${st === 'fait'
        ? `<label>Durée</label>
           <div class="fmpa-scale">${DUREES.map(x => `<button type="button" class="pill" data-duree="${x}" aria-pressed="${Number(d) === x}">${nf.format(x)} h</button>`).join('')}</div>
           <input type="number" name="duree" min="0.25" max="12" step="0.25" inputmode="decimal" value="${d}" placeholder="Autre durée (heures)">
           <label>Techniques mises en pratique <span class="req">*</span><textarea name="contenu" rows="4" maxlength="500" placeholder="Ex. : recherche DVA, sondage, évacuation en barquette…">${ed >= 0 ? esc(mans[ed].txt) : ''}</textarea></label>
           ${mans.length ? '' : '<p class="orga-note small">Cette durée est comptée dans les heures FMPA neige de chaque spécialiste présent. Vous pourrez ajouter d’autres manœuvres ensuite.</p>'}`
        : `<label>Justification <span class="req">*</span><textarea name="justification" rows="3" maxlength="1000" placeholder="Ex. : activité opérationnelle soutenue" required>${esc(p.manJust)}</textarea></label>`}
      <button type="submit" class="primary"${busy ? ' disabled' : ''}>${st !== 'fait' ? 'Enregistrer et continuer' : ed >= 0 ? 'Enregistrer la modification' : mans.length ? 'Ajouter cette manœuvre' : 'Enregistrer la manœuvre'}</button>
      ${ed >= 0 ? '<button type="button" class="pill" data-man-edit="-1">Annuler</button>' : ''}
    </form>`;
  }

  function vueInterv(p) {
    const itvs = p.itvs || [];
    if (itvs.length) {
      return `<div class="ng-card">
        <h2 class="section-title">Interventions de la garde <span class="grid-badge">${itvs.length}</span></h2>
        <ul class="ng-hist">${itvs.map(x => `<li><button type="button" class="ng-hist-item ng-itv-item" data-itv="${esc(x.id)}">
          <span class="ng-itv-ico">${MAISON}</span>
          <div class="ng-hist-l"><strong>${esc(x.commune || 'Commune non renseignée')}</strong><span>${x.debut ? 'Début ' + esc(hm(x.debut)) : esc(dCourt(x.date))}</span></div>
          <span class="chip chip-edit">Ouvrir</span></button></li>`).join('')}</ul>
        <button type="button" class="primary" data-go="interv-new">＋ Ajouter une intervention</button>
        <p class="muted small">Toute intervention saisie pendant la garde (menu Interventions ou mode intervention) y est rattachée automatiquement.</p>
      </div>`;
    }
    const v = brouillon.interv || p.itv || '';
    return `<form class="ng-card" data-form="interv" data-id="${esc(p.id)}">
      <h2 class="section-title">Interventions pendant la garde</h2>
      <div class="seg ng-seg" role="group">
        <button type="button" data-seg="interv" data-v="aucune" aria-pressed="${v === 'aucune'}">Aucune</button>
        <button type="button" data-seg="interv" data-v="oui" aria-pressed="${v === 'oui'}">Oui, intervention(s)</button></div>
      ${v === 'oui' ? '<p class="muted small">Le formulaire d’intervention s’ouvre prérempli : chef de poste en chef d’unité, équipiers de la garde cochés, ITV milieu enneigé.</p>' : ''}
      <button type="submit" class="primary"${busy || !v ? ' disabled' : ''}>${v === 'oui' ? 'Saisir l’intervention' : 'Enregistrer et continuer'}</button>
    </form>`;
  }

  function vueFermeture(p) {
    const lignes = [
      ['inventaire', 'Inventaire du lot neige', p.inv === 'fait' ? 'Réalisé' : p.inv ? 'Non réalisé (justifié)' : ''],
      ['manoeuvre', 'Manœuvre', p.man === 'fait' ? libMans(p) : p.man ? 'Non réalisée (justifiée)' : ''],
      ['interv', 'Interventions', (p.itvs || []).length ? `${p.itvs.length} intervention${p.itvs.length > 1 ? 's' : ''} saisie${p.itvs.length > 1 ? 's' : ''}` : p.itv === 'oui' ? 'Déclarées (formulaire non saisi)' : p.itv === 'aucune' ? 'Aucune' : ''],
    ];
    const manque = lignes.filter(l => !l[2]);
    return `<div class="ng-card">
      <h2 class="section-title">Vérification avant fermeture</h2>
      <ul class="ng-check-list">${lignes.map(([id, nom, val]) => {
        const e = ETAPES.find(x => x.id === id);
        return `<li class="${val ? 'ng-li-ok' : 'ng-li-ko'}"><span class="ng-dot">${val ? '✓' : '✕'}</span><div><strong>${nom}</strong><span>${val ? esc(val) : 'À renseigner'}</span></div>
          ${val ? '' : `<button type="button" class="pill" data-go="${e.page}">Compléter</button>`}</li>`;
      }).join('')}</ul>
      ${manque.length
        ? `<p class="neige-manque">Garde incomplète : ${manque.map(l => l[1].toLowerCase()).join(', ')}.</p>`
        : '<p class="ok">Toutes les rubriques sont renseignées.</p>'}
      ${busy ? '<p class="ng-encours" role="status"><span class="ng-spin" aria-hidden="true"></span>Fermeture de la garde en cours… vérification et enregistrement, merci de patienter.</p>' : ''}
      <button type="button" class="primary" data-act="fermer" data-id="${esc(p.id)}"${busy || manque.length ? ' disabled' : ''}>${busy ? 'Fermeture en cours…' : 'Fermer la garde'}</button>
    </div>`;
  }

  function render() {
    const box = root();
    if (!box) return;
    if (etape === 'conditions') { if (window.SMPM_NEIGE_COND) window.SMPM_NEIGE_COND.render(box); return; }
    if (!data) { box.innerHTML = ''; return; }
    const mien = maGarde();
    const p = mien;   // bandeau et étapes : uniquement la garde du chef de poste (les autres sont dans la liste / Toutes les gardes)
    const focus = document.activeElement && document.activeElement.id === 'neige-filtre';
    if (etape === 'toutes') {
      box.innerHTML = (msg ? `<p class="error" role="alert">${esc(msg)}</p>` : '') + vueToutes();
      return;
    }
    let corps;
    if (etape === 'ouverture') corps = vueOuverture();
    else if (!mien) corps = lectureSeule(null);
    else corps = etape === 'inventaire' ? vueInventaire(mien) : etape === 'manoeuvre' ? vueManoeuvre(mien) : etape === 'interv' ? vueInterv(mien) : vueFermeture(mien);
    box.innerHTML = entete(p) + stepper(p) + (msg ? `<p class="error" role="alert">${esc(msg)}</p>` : '') + corps;
    if (focus) { const i = $('#neige-filtre'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }

  // ---------- Toutes les gardes (CDS neige, CTD, administrateurs) ----------
  function ligneDet(k, v) { return `<dt>${k}</dt><dd>${v}</dd>`; }
  function vueToutes() {
    if (!data.superviseur) return '<p class="orga-note">Réservé au CDS neige, au CTD et aux administrateurs.</p>';
    if (!toutes) return '<p class="muted small">Chargement des gardes…</p>';
    const annees = [...new Set(toutes.map(p => p.date.slice(0, 4)))].sort().reverse();
    if (!annees.includes(fTout.annee)) annees.unshift(fTout.annee);
    const incompl = p => p.statut !== 'clos' || (p.manques || []).length > 0;
    const anL = toutes.filter(p => fTout.annee === 'all' || p.date.startsWith(fTout.annee));
    const L = anL.filter(p => fTout.etat === 'tous' || (fTout.etat === 'todo' ? incompl(p) : p.statut === 'clos'));
    const heures = anL.reduce((s, p) => s + (p.man === 'fait' ? p.manH : 0), 0);
    const nbTodo = anL.filter(incompl).length;
    const pills = [['tous', 'Toutes'], ['todo', `À compléter${nbTodo ? ' (' + nbTodo + ')' : ''}`], ['clos', 'Fermées']]
      .map(([v, l]) => `<button type="button" class="pill" data-ftout="${v}" aria-pressed="${fTout.etat === v}">${l}</button>`).join('');
    const opt = ['all', ...annees].map(a => `<option value="${a}"${a === fTout.annee ? ' selected' : ''}>${a === 'all' ? 'Toutes les années' : a}</option>`).join('');
    const etat = p => p.statut === 'clos' ? '<span class="chip chip-ro">Fermée</span>' : `<span class="chip orga-chip-complet">En cours · ${(p.manques || []).length} à compléter</span>`;
    const val = (ok, txt) => ok ? esc(txt) : '<span class="muted">Non renseigné</span>';
    return `<div class="ng-kpis">
        <div><strong>${anL.length}</strong><span>garde${anL.length > 1 ? 's' : ''}</span></div>
        <div><strong>${fmtH(heures)}</strong><span>de manœuvre</span></div>
        <div class="${nbTodo ? 'ng-kpi-alerte' : ''}"><strong>${nbTodo}</strong><span>à compléter</span></div></div>
      <div class="ng-filtres"><select id="neige-annee" aria-label="Année">${opt}</select><div class="grid-filters">${pills}</div></div>
      <ul class="ng-hist ng-toutes">${L.map(p => `<li><details class="ng-det">
        <summary class="ng-hist-item" data-long="${esc(p.id)}" title="Appui long : supprimer la garde"><div class="ng-hist-l"><strong>${esc(dLong(p.date))}</strong><span>${esc(hm(p.heure))}${p.fermeture ? ' – ' + esc(hm(p.fermeture)) : ''} · ${esc(p.chef)}</span></div>
          <div class="ng-hist-r">${p.man === 'fait' ? `<span class="chip chip-edit">${fmtH(p.manH)}</span>` : ''}${etat(p)}</div></summary>
        <dl class="orga-infos">
          ${ligneDet('Présents', esc((p.presents || []).map(x => x.label).join(', ')))}
          ${ligneDet('Inventaire', p.inv === 'fait' ? 'Réalisé' + (p.invObs ? ' · ' + esc(p.invObs) : '') : p.inv ? 'Non réalisé · ' + esc(p.invJust) : val(false))}
          ${ligneDet('Manœuvre', p.man === 'fait' ? esc(libMans(p)) : p.man ? 'Non réalisée · ' + esc(p.manJust) : val(false))}
          ${ligneDet('Interventions', (p.itvs || []).length ? p.itvs.map(x => esc((x.debut ? hm(x.debut) + ' · ' : '') + (x.commune || 'commune non renseignée'))).join('<br>') : p.itv === 'oui' ? 'Oui' : p.itv === 'aucune' ? 'Aucune' : val(false))}
        </dl>
        <div class="ng-det-act"><button type="button" class="pill ng-suppr" data-suppr="${esc(p.id)}" data-lib="${esc(dCourt(p.date) + ' (' + p.chef + ')')}"${busy ? ' disabled' : ''}>Supprimer cette garde</button></div>
        </details></li>`).join('') || '<li class="muted small">Aucune garde pour ce filtre.</li>'}</ul>`;
  }

  // Lecture seule (CTD, CDS neige, administrateur) : état de la garde en cours
  function resumeLecture(p) {
    const l = [['Inventaire', p.inv === 'fait' ? 'Réalisé' : p.inv ? 'Non réalisé : ' + p.invJust : ''],
      ['Manœuvre', p.man === 'fait' ? libMans(p) : p.man ? 'Non réalisée : ' + p.manJust : ''],
      ['Interventions', p.itv === 'oui' ? 'Oui' : p.itv === 'aucune' ? 'Aucune' : '']];
    return `<dl class="orga-infos ng-card">${l.map(([k, v]) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="muted">À renseigner</span>'}</dd>`).join('')}</dl>`;
  }

  // Formulaire d'intervention : personnels de la garde cochés et date de la garde (fmpa.js : SMPM_ITV.prefill)
  function versIntervention() {
    const pf = prefillItv();
    if (pf && window.SMPM_ITV && window.SMPM_ITV.prefill) window.SMPM_ITV.prefill(pf);
    app().goto('interv-new');
  }

  // Suppression d'une garde (Toutes les gardes) : bouton du détail ou appui long sur la garde
  async function supprimer(id) {
    if (busy || !toutes) return;
    const p = toutes.find(x => x.id === id);
    if (!p) return;
    const n = (p.itvs || []).length;
    const effets = [
      p.man === 'fait' ? `${(p.mans || []).length > 1 ? 'ses ' + p.mans.length + ' manœuvres' : 'sa manœuvre'} (${fmtH(p.manH)}) ${(p.mans || []).length > 1 ? 'seront retirées' : 'sera retirée'} des heures FMPA neige des présents` : '',
      n ? `${n} intervention${n > 1 ? 's' : ''} rattachée${n > 1 ? 's' : ''} sera${n > 1 ? 'ont' : ''} supprimée${n > 1 ? 's' : ''} (${p.itvs.map(x => (x.debut ? hm(x.debut) + ' ' : '') + (x.commune || '')).join(', ')})` : '',
    ].filter(Boolean);
    if (!confirm(`Supprimer la garde du ${dCourt(p.date)} (${p.chef}) ?${effets.length ? '\n\nAvec elle, ' + effets.join(' ; ') + '.' : ''}\n\nCette suppression est définitive.`)) return;
    const r = await call('supprimer', { id });
    if (!r) { render(); return; }
    toutes = null;
    if (window.SMPM_ITV_LIST) window.SMPM_ITV_LIST.invalidate();
    await load();
    app().flash({ kind: 'ok', text: `Garde supprimée${r.interventions ? ` avec ${r.interventions} intervention${r.interventions > 1 ? 's' : ''}` : ''}.` });
    app().goto('neige-toutes');
  }

  // Appui long (600 ms) : sans ouvrir le détail
  let appui = null, appuiFait = false;
  function longDebut(ev) {
    const s = ev.target.closest('[data-long]');
    if (!s || etape !== 'toutes') return;
    appuiFait = false;
    const x0 = ev.clientX, y0 = ev.clientY;
    appui = { s, x0, y0, t: setTimeout(() => {
      appuiFait = true;
      try { navigator.vibrate && navigator.vibrate(30); } catch (e) {}
      s.classList.remove('ng-appui');
      supprimer(s.dataset.long);
    }, 600) };
    s.classList.add('ng-appui');
  }
  function longFin(ev) {
    if (!appui) return;
    if (ev && ev.type === 'pointermove' && Math.hypot(ev.clientX - appui.x0, ev.clientY - appui.y0) < 10) return;
    clearTimeout(appui.t);
    appui.s.classList.remove('ng-appui');
    appui = null;
  }

  // ---------- actions ----------
  const suivante = id => { const i = ETAPES.findIndex(e => e.id === id); return ETAPES[Math.min(i + 1, ETAPES.length - 1)].page; };

  async function submit(ev) {
    const f = ev.target.closest('form[data-form]');
    if (!f) return;
    ev.preventDefault();
    if (busy) return;
    const k = f.dataset.form, id = f.dataset.id;
    const v = n => (f.elements[n] ? f.elements[n].value : '');
    let r = null, apres = null;
    if (k === 'ouvrir') {
      r = await call('ouvrir', { date: v('date'), heure: v('heure'), presents: [...choix], submission_id: subId });
      if (r) { subId = sid(); filtre = ''; choix.clear(); apres = 'neige-inventaire'; }
    } else if (k === 'inventaire') {
      r = await call('inventaire', { id, statut: brouillon.inventaire || 'fait', observations: v('observations'), justification: v('justification') });
      apres = suivante('inventaire');
    } else if (k === 'manoeuvre') {
      const dejaFait = ((maGarde() || {}).mans || []).length > 0;
      const fait = dejaFait || (brouillon.manoeuvre || 'fait') === 'fait';
      r = await call('manoeuvre', { id, statut: fait ? 'fait' : 'non_realise', index: editMan >= 0 ? editMan : '', duree: v('duree'), contenu: v('contenu'), justification: v('justification') });
      if (r && fait) { editMan = -1; await load(); app().flash({ kind: 'ok', text: 'Manœuvre enregistrée.' }); render(); return; }
      apres = suivante('manoeuvre');
    } else if (k === 'interv') {
      const val = brouillon.interv || (maGarde() || {}).itv;
      r = await call('interventions', { id, interventions: val });
      apres = val === 'oui' ? 'interv' : suivante('interv');
    }
    if (!r) { render(); return; }
    Object.keys(brouillon).forEach(x => delete brouillon[x]);
    await load();
    if (apres === 'interv') versIntervention(); else if (apres) app().goto(apres);
  }

  async function onClick(ev) {
    if (appuiFait && ev.target.closest('[data-long]')) { ev.preventDefault(); appuiFait = false; return; }
    const me = ev.target.closest('[data-man-edit]');
    if (me) { editMan = Number(me.dataset.manEdit); render(); return; }
    const md = ev.target.closest('[data-man-del]');
    if (md && !busy) {
      if (!confirm('Retirer cette manœuvre ? Ses heures seront retirées des heures FMPA neige des présents.')) return;
      const g = maGarde();
      if (g && await call('manoeuvre', { id: g.id, retirer: Number(md.dataset.manDel) })) { editMan = -1; await load(); } 
      render(); return;
    }
    const sp = ev.target.closest('[data-suppr]');
    if (sp) { supprimer(sp.dataset.suppr); return; }
    const ft = ev.target.closest('[data-ftout]');
    if (ft) { fTout.etat = ft.dataset.ftout; render(); return; }
    const go = ev.target.closest('[data-go]');
    if (go) { msg = ''; if (go.dataset.go === 'interv-new') versIntervention(); else app().goto(go.dataset.go); return; }
    const s = ev.target.closest('[data-seg]');
    if (s) { brouillon[s.dataset.seg] = s.dataset.v; msg = ''; render(); return; }
    const d = ev.target.closest('[data-duree]');
    if (d) {
      const f = d.closest('form');
      f.elements.duree.value = d.dataset.duree;
      f.querySelectorAll('[data-duree]').forEach(b => b.setAttribute('aria-pressed', String(b === d)));
      return;
    }
    const a = ev.target.closest('[data-agent]');
    if (a) { const c = a.dataset.agent; if (choix.has(c)) choix.delete(c); else choix.add(c); render(); return; }
    const fe = ev.target.closest('[data-act="fermer"]');
    if (fe && !busy) {
      if (!confirm('Fermer la garde ? Elle ne pourra plus être modifiée.')) return;
      const r = await call('fermer', { id: fe.dataset.id });
      if (r) { await load(); app().flash({ kind: 'ok', text: 'Garde fermée. Merci !' }); app().goto('accueil'); } else render();
    }
  }

  function onKey(ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[data-agent]')) { ev.preventDefault(); ev.target.click(); }
  }
  function onInput(ev) {
    if (ev.target.id === 'neige-filtre') { filtre = ev.target.value; render(); }
    if (ev.target.id === 'neige-annee') { fTout.annee = ev.target.value; render(); }
    if (ev.target.name === 'duree') ev.target.form.querySelectorAll('[data-duree]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.duree) === Number(ev.target.value))));
  }

  function open(page) {
    etape = String(page || 'neige-ouverture').replace(/^neige-/, '') || 'ouverture';
    if (etape !== 'toutes' && etape !== 'conditions' && !ETAPES.some(e => e.id === etape)) etape = 'ouverture';
    msg = ''; editMan = -1;
    Object.keys(brouillon).forEach(x => delete brouillon[x]);
    if (etape === 'conditions') { const st = $('#neige-state'); if (st) st.textContent = ''; render(); return; }
    render();
    load();
  }
  function refresh() { return load(); }
  function reset() { data = null; toutes = null; try { localStorage.removeItem(KEY_GARDE); } catch (e) {} badge(); }

  function init() {
    const box = root();
    if (!box || box.dataset.init) return;
    box.dataset.init = '1';
    box.addEventListener('submit', submit);
    box.addEventListener('click', onClick);
    box.addEventListener('keydown', onKey);
    box.addEventListener('input', onInput);
    box.addEventListener('pointerdown', longDebut);
    ['pointerup', 'pointercancel', 'pointerleave', 'pointermove'].forEach(t => box.addEventListener(t, longFin));
    box.addEventListener('contextmenu', ev => { if (ev.target.closest('[data-long]')) ev.preventDefault(); });
  }
  document.addEventListener('DOMContentLoaded', init);
  if (document.readyState !== 'loading') init();

  window.SMPM_NEIGE = { open, refresh, reset, prefillItv, gardeOuverte: () => !!gardeMemo(), MAISON };
})();
