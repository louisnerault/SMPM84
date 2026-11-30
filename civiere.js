// Aide à la décision › Civière : analyse de risque « victime réelle dans la civière ».
// Aide facultative : 10 critères, chacun classé vert / orange / rouge / interdit (rouge et noir).
// Résultat global = le niveau le plus grave des critères renseignés. Saisie gardée sur l'appareil (hors ligne).
// Accès : chefs d'unité et au-dessus (app.js, canIntervene).
(() => {
  'use strict';

  const KEY = 'smpm_civiere_analyse';
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getJSON = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } };

  // Niveaux : 1 vert, 2 orange, 3 rouge, 4 interdit (rouge et noir)
  const NIV = {
    1: { cl: 'v', titre: 'Vert', msg: 'Aucun critère défavorable.' },
    2: { cl: 'o', titre: 'Orange', msg: 'Vigilance : au moins un critère est dégradé.' },
    3: { cl: 'r', titre: 'Rouge', msg: 'Risque élevé : au moins un critère est rouge.' },
    4: { cl: 'n', titre: 'Interdit', msg: 'Mise en civière interdite : au moins un critère est interdit.' },
  };
  // [id, libellé, [[libellé du choix, niveau], …]]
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

  let d = null;   // { rep: { critère: index du choix } }

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* mémoire pleine : la saisie reste à l'écran */ } };

  function calcul() {
    let max = 0, n = 0;
    const pires = [];
    CRITERES.forEach(([id, lib, choix]) => {
      const i = d.rep[id];
      if (i == null || !choix[i]) return;
      n++;
      const niv = choix[i][1];
      if (niv > max) max = niv;
    });
    CRITERES.forEach(([id, lib, choix]) => {
      const i = d.rep[id];
      if (i != null && choix[i] && max > 1 && choix[i][1] === max) pires.push(`${lib} : ${choix[i][0].toLowerCase()}`);
    });
    return { max, n, pires };
  }

  function squelette() {
    $('#tab-aide-civiere').innerHTML = `
      <h1>Civière</h1>
      <p class="muted small">Analyse de risque « victime réelle dans la civière ». Aide à la décision facultative : la décision reste celle du chef d’unité.</p>
      <div id="civ-res" class="civ-res" aria-live="polite"></div>
      <div id="civ-liste"></div>
      <button type="button" id="civ-reset" class="soiec-btn">Nouvelle analyse</button>`;
    $('#civ-liste').addEventListener('click', e => {
      const b = e.target.closest('button[data-c]');
      if (!b) return;
      const id = b.dataset.c, i = Number(b.dataset.i);
      if (d.rep[id] === i) delete d.rep[id]; else d.rep[id] = i;   // un second toucher efface
      save(); rendre();
    });
    $('#civ-reset').addEventListener('click', () => {
      if (Object.keys(d.rep).length && !confirm('Effacer l’analyse en cours ?')) return;
      d = { rep: {} }; save(); rendre();
    });
  }

  function rendre() {
    $('#civ-liste').innerHTML = CRITERES.map(([id, lib, choix]) => `
      <fieldset class="civ-crit"><legend>${esc(lib)}</legend><div class="civ-choix">${
        choix.map(([t, niv], i) => `<button type="button" data-c="${id}" data-i="${i}" class="civ-${NIV[niv].cl}" aria-pressed="${d.rep[id] === i}">${esc(t)}</button>`).join('')
      }</div></fieldset>`).join('');
    const { max, n, pires } = calcul();
    const box = $('#civ-res');
    if (!n) { box.className = 'civ-res'; box.innerHTML = '<p class="muted small">Touchez la réponse de chaque critère : le résultat global s’affiche ici (le niveau le plus grave).</p>'; return; }
    const v = NIV[max];
    box.className = 'civ-res civ-' + v.cl;
    box.innerHTML = `<strong class="civ-titre">${esc(v.titre)}</strong><span class="civ-msg">${esc(v.msg)}</span>`
      + (pires.length ? `<ul>${pires.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : '')
      + `<span class="civ-prog">${n} critère${n > 1 ? 's' : ''} sur ${CRITERES.length} renseigné${n > 1 ? 's' : ''}${n < CRITERES.length ? ' — résultat provisoire' : ''}</span>`;
  }

  function open() {
    if (!$('#civ-liste')) squelette();
    if (!d) { d = getJSON(KEY, null); if (!d || typeof d.rep !== 'object') d = { rep: {} }; }
    rendre();
  }

  window.SMPM_CIVIERE = { open };
})();
