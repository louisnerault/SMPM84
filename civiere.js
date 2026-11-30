// Aide à la décision › Civière : analyse de risque « victime réelle dans la civière ».
// Saisie neutre (aucune couleur ni résultat pendant la saisie) ; le bouton « Calculer » affiche le résultat
// global (niveau le plus grave) et le détail. Chaque calcul est archivé automatiquement en PDF dans le Drive
// (Civiere.gs : civiere_save), en file d'attente hors ligne ; niveau « Interdit » : le serveur alerte le CTD
// en urgence (SMS + push). Accès : chefs d'unité et au-dessus (app.js, canIntervene).
(() => {
  'use strict';

  const KEY = 'smpm_civiere_analyse';
  const KEY_OUTBOX = 'smpm_civiere_attente';
  const $ = (sel, root = document) => root.querySelector(sel);
  const app = () => window.SMPM_APP;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getJSON = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } };
  const setJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const pad = n => String(n).padStart(2, '0');

  // Niveaux : 1 vert, 2 orange, 3 rouge, 4 interdit (rouge et noir) — mêmes valeurs dans Civiere.gs
  const NIV = {
    1: { cl: 'v', titre: 'Vert', msg: 'Aucun critère défavorable.' },
    2: { cl: 'o', titre: 'Orange', msg: 'Vigilance : au moins un critère est dégradé.' },
    3: { cl: 'r', titre: 'Rouge', msg: 'Risque élevé : au moins un critère est rouge.' },
    4: { cl: 'n', titre: 'Interdit', msg: 'Mise en civière interdite : au moins un critère est interdit.' },
  };
  const CRITERES = [
    ['pente', 'Pente', [['Non', 1], ['Oui', 2]]],
    ['instable', 'Terrain instable', [['Non', 1], ['Oui', 3]]],
    ['obstacles', 'Obstacles', [['Non', 1], ['Oui', 4]]],
    ['adherence', 'Adhérence', [['Sec', 1], ['Pluie', 2], ['Boue', 3], ['Verglas', 3]]],
    ['hauteur', 'Hauteur', [['Moins de 5 m', 1], ['5 à 10 m', 2], ['10 à 30 m', 3], ['Plus de 30 m', 3]]],
    ['chute', 'Chute d’objets (pierres, branches)', [['Non', 1], ['Oui', 4]]],
    ['meteo', 'Météo', [['Beau', 1], ['Pluie', 2], ['Vent', 2], ['Brouillard', 3]]],
    ['effectif', 'Effectif', [['5 ou plus', 1], ['Moins de 5', 4]]],
    ['redondant', 'Atelier redondant', [['Oui', 1], ['Non', 4]]],
    ['harnais', 'Victime en harnais et sécurisée', [['Oui', 1], ['Non', 4]]],
  ];

  // d = { rep: { critère: index }, lieu, calcul: { cle, niveau, at, sid, etat } | null }
  let d = null;
  const save = () => setJSON(KEY, d);
  const cle = () => CRITERES.map(([id]) => (d.rep[id] == null ? '-' : d.rep[id])).join('') + '|' + (d.lieu || '').trim();

  function calcul() {
    let max = 0;
    const lignes = [], manquants = [];
    CRITERES.forEach(([id, lib, choix]) => {
      const c = choix[d.rep[id]];
      if (!c) { manquants.push(lib); return; }
      lignes.push({ lib, rep: c[0], niv: c[1] });
      if (c[1] > max) max = c[1];
    });
    const pires = max > 1 ? lignes.filter(l => l.niv === max).map(l => `${l.lib} : ${l.rep.toLowerCase()}`) : [];
    return { max, lignes, manquants, pires };
  }

  function squelette() {
    $('#tab-aide-civiere').innerHTML = `
      <h1>Civière</h1>
      <p class="muted small">Analyse de risque « victime réelle dans la civière ». Aide à la décision : la décision reste celle du chef d’unité.</p>
      <label class="civ-lieu">Lieu <span class="muted small">(facultatif)</span><input id="civ-lieu" type="text" maxlength="200" autocomplete="off" placeholder="Ex. combe de Fontaube"></label>
      <div id="civ-liste"></div>
      <p id="civ-err" class="error" aria-live="polite"></p>
      <button type="button" id="civ-calc" class="primary civ-calc">Calculer</button>
      <div id="civ-res" aria-live="polite"></div>
      <button type="button" id="civ-reset" class="soiec-btn">Nouvelle analyse</button>`;
    $('#civ-liste').addEventListener('click', e => {
      const b = e.target.closest('button[data-c]');
      if (!b) return;
      const id = b.dataset.c, i = Number(b.dataset.i);
      if (d.rep[id] === i) delete d.rep[id]; else d.rep[id] = i;   // un second toucher efface
      if (d.calcul && d.calcul.cle !== cle()) d.calcul = null;      // réponses modifiées : il faut recalculer
      save(); rendre();
    });
    $('#civ-lieu').addEventListener('input', e => {
      d.lieu = e.target.value;
      if (d.calcul && d.calcul.cle !== cle()) { d.calcul = null; rendreRes(); }
      save();
    });
    $('#civ-calc').addEventListener('click', calculer);
    $('#civ-reset').addEventListener('click', () => {
      if (Object.keys(d.rep).length && !confirm('Effacer l’analyse en cours ?')) return;
      d = { rep: {}, lieu: '', calcul: null }; save(); rendre();
    });
  }

  function rendre() {
    $('#civ-lieu').value = d.lieu || '';
    $('#civ-liste').innerHTML = CRITERES.map(([id, lib, choix]) => `
      <fieldset class="civ-crit"><legend>${esc(lib)}</legend><div class="civ-choix">${
        choix.map(([t], i) => `<button type="button" data-c="${id}" data-i="${i}" aria-pressed="${d.rep[id] === i}">${esc(t)}</button>`).join('')
      }</div></fieldset>`).join('');
    $('#civ-err').textContent = '';
    rendreRes();
  }

  function rendreRes() {
    const box = $('#civ-res');
    if (!d.calcul) { box.className = ''; box.innerHTML = ''; return; }
    const { max, lignes, pires } = calcul();
    const v = NIV[max];
    const etat = {
      ok: d.calcul.alerte ? '🚨 Conseiller technique alerté en urgence · analyse archivée en PDF' : 'Analyse archivée en PDF',
      attente: max === 4
        ? '⚠️ Hors réseau : l’alerte au conseiller technique partira dès le retour du réseau. Appelez-le si vous le pouvez.'
        : 'Hors réseau : l’analyse sera archivée dès le retour du réseau.',
      envoi: 'Archivage en cours…',
      erreur: 'Archivage refusé par le serveur' + (d.calcul.err ? ' : ' + d.calcul.err : ''),
    }[d.calcul.etat] || '';
    box.className = 'civ-res civ-' + v.cl;
    box.innerHTML = `<strong class="civ-titre">${esc(v.titre)}</strong><span class="civ-msg">${esc(v.msg)}</span>`
      + (pires.length ? `<p class="civ-det"><b>Critère${pires.length > 1 ? 's' : ''} déterminant${pires.length > 1 ? 's' : ''} :</b> ${esc(pires.join(' ; '))}</p>` : '')
      + `<table class="civ-tab"><tbody>${lignes.map(l => `<tr><td>${esc(l.lib)}</td><td><b>${esc(l.rep)}</b></td><td><span class="civ-pas civ-${NIV[l.niv].cl}">${esc(NIV[l.niv].titre)}</span></td></tr>`).join('')}</tbody></table>`
      + `<span class="civ-etat">Calculé à ${esc(d.calcul.at)} · ${esc(etat)}</span>`;
  }

  function calculer() {
    const { max, manquants } = calcul();
    if (manquants.length) { $('#civ-err').textContent = 'Renseignez tous les critères : ' + manquants.join(', ') + '.'; return; }
    $('#civ-err').textContent = '';
    const k = cle();
    if (d.calcul && d.calcul.cle === k) { rendreRes(); $('#civ-res').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }   // déjà calculé et archivé
    const now = new Date();
    const date = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    const heure = pad(now.getHours()) + ':' + pad(now.getMinutes());
    const sid = 'civ-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    d.calcul = { cle: k, niveau: max, at: heure, sid, etat: 'envoi' };
    save(); rendreRes();
    $('#civ-res').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const box = getJSON(KEY_OUTBOX, []);
    box.push({ sid, analyse: { rep: Object.assign({}, d.rep), lieu: (d.lieu || '').trim(), date, heure } });
    setJSON(KEY_OUTBOX, box);
    flush();
  }

  // Archivage automatique (et alerte du CTD côté serveur) ; file d'attente gardée sur l'appareil hors ligne
  // Logos de l'en-tête du PDF (gardés hors ligne par le service worker), lus une fois par session
  let logos = null;
  const b64 = async url => {
    try {
      const b = await (await fetch(url)).blob();
      return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = () => res(''); fr.readAsDataURL(b); });
    } catch (e) { return ''; }
  };
  const lireLogos = async () => logos || (logos = { ecusson: await b64('assets/ecusson-132.png'), sdis: await b64('assets/sdis84-210.png') });

  let flushing = false;
  async function flush() {
    if (flushing || !app() || !app().token()) return;
    const box = getJSON(KEY_OUTBOX, []);
    if (!box.length) return;
    flushing = true;
    try {
      while (box.length) {
        const item = box[0];
        try {
          const analyse = Object.assign({}, item.analyse, await lireLogos());
          const r = await app().api('civiere_save', { token: app().token(), analyse, submission_id: item.sid });
          box.shift(); setJSON(KEY_OUTBOX, box);
          marquer(item.sid, { etat: 'ok', alerte: !!r.alerte });
        } catch (e) {
          if ((app().AUTH_ERRORS || []).includes(e.message)) { marquer(item.sid, { etat: 'attente' }); return; }
          if (e instanceof app().NetworkError) { marquer(item.sid, { etat: 'attente' }); break; }
          box.shift(); setJSON(KEY_OUTBOX, box);
          marquer(item.sid, { etat: 'erreur', err: e.message || '' });
        }
      }
    } finally { flushing = false; }
  }
  function marquer(sid, patch) {
    if (!d) d = getJSON(KEY, null);
    if (d && d.calcul && d.calcul.sid === sid) { Object.assign(d.calcul, patch); save(); if ($('#civ-res')) rendreRes(); }
  }

  function open() {
    if (!$('#civ-liste')) squelette();
    if (!d) { d = getJSON(KEY, null); if (!d || typeof d.rep !== 'object') d = { rep: {}, lieu: '', calcul: null }; }
    rendre();
    flush();
  }

  window.addEventListener('online', () => setTimeout(flush, 3000));
  window.SMPM_CIVIERE = { open, flush };
})();
