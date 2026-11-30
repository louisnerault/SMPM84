// Aide à la décision › SOIEC : fiche GOC / schéma tactique du chef d'unité (support CNF SMPM 2024).
// Ordre initial (Situation, Objectif, Idée de manœuvre, Exécution en 6 missions, Commandement, Sécurité),
// analyse des risques vert / orange / rouge (niveau proposé, choisi par le chef d'unité, réévaluations datées),
// matériel à cocher et schéma tactique (palette de symboles reliés par des traits).
// Brouillon gardé sur l'appareil (hors ligne) ; « Enregistrer la fiche » crée un PDF dans Drive (Soiec.gs : soiec_save).
// Fiche autonome : rattachée à aucune intervention ni FMPA. Accès : chefs d'unité et au-dessus (app.js, canIntervene).
(() => {
  'use strict';

  const KEY_DRAFT = 'smpm_soiec_brouillon';
  const KEY_OUTBOX = 'smpm_soiec_attente';
  const KEY_DONE = 'smpm_soiec_envoyees';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const app = () => window.SMPM_APP;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const todayIso = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const fmtDate = iso => { const [y, m, d] = String(iso || '').split('-'); return d ? `${d}/${m}/${y}` : ''; };
  const getJSON = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } };
  const setJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  // ---------------------------------------------------------------- analyse des risques
  // Couleurs : v = vert, o = orange, r = rouge (null : case vide sur le support papier)
  const COUL = ['v', 'o', 'r'];
  const RANG = { v: 1, o: 2, r: 3 };
  const NIVEAU = { 1: 'faible', 2: 'moyen', 3: 'fort' };
  const NIV_LABEL = { faible: 'Faible', moyen: 'Moyen', fort: 'Fort' };
  const NIV_COUL = { faible: 'v', moyen: 'o', fort: 'r' };
  const ENV = [
    ['meteo', 'Condition météo', ['Clémente', 'Dégradée', 'Très dégradée']],
    ['visi', 'Visibilité', ['Bonne', 'Moyenne', 'Mauvaise']],
    ['horaire', "Horaire d'intervention", ['Jour', null, 'Nuit']],
    ['facteurs', 'Facteurs à risques', ['Aucun', null, 'Présence de risque']],
    ['hauteur', 'Hauteur / profondeur', ['Inférieure à 2 étages', 'Du 2e au 6e étage', 'Supérieure à 6 étages']],
    ['chem', 'Cheminement, aisance', ['Facile', 'Complexe sans EPI', 'Difficile avec EPI']],
    ['radio', 'Échange radio / téléphone', ['Aisé', 'Difficile', 'Impossible']],
    ['struct', 'Structure', ['Fiable', 'Fragilisée', 'Menaçante']],
  ];
  const HUM = [
    ['compo', "Composition de l'unité", ['Constituée', 'Non constituée', 'Incomplète']],
    ['forme', 'MED / ISP / maître-chien / SP', ['Formé', null, 'Non formé']],
    ['maitrise', "Maîtrise du milieu par l'unité", ['Compétente', 'Partielle', 'Novice']],
    ['condition', "Condition mentale et physique de l'unité", ['Préparée', 'Partielle', 'Mauvaise']],
    ['contexte', "Contexte de l'intervention", ['Pas urgent', null, 'Urgent']],
    ['popu', 'Présence de la population', ['Faible', 'Moyenne', 'Forte']],
  ];
  // Techniques : couleur fixée par le support ; deux choix pour les moyens aériens
  const TECH = [
    ['paroi', 'Secours en paroi', [['', 'o']]],
    ['ravin', 'Secours en ravin', [['', 'v']]],
    ['prm', 'PRM point fixe / PRM sur tyrolienne', [['', 'r']]],
    ['transl', 'Translation sur tyrolienne', [['', 'o']]],
    ['balancier', 'Balancier contre-poids', [['', 'r']]],
    ['facade', 'Technique d’évacuation en façade', [['', 'o']]],
    ['aerien', 'Moyen aérien', [['SP', 'o'], ['Autres', 'r']]],
    ['helico', 'Moyen aérien – hélicoptère', [['Dragon', 'o'], ['Autres', 'r']]],
    ['brancard', 'Brancardage', [['', 'v']]],
  ];

  // ---------------------------------------------------------------- symboles du schéma
  // Dessins simplifiés (repère centré, ~40 × 40), tracés en encre foncée sur fond papier.
  const box = t => `<rect x="-19" y="-11" width="38" height="22" rx="3"/><text class="g-t" y="4.5">${t}</text>`;
  const civ = '<path d="M-15 12H15L10 4H-10Z"/>';
  const SYM = [
    ['ancrage', 'Ancrage', '<path d="M-10 4L0-13L10 4Z"/><circle cy="10" r="4"/>'],
    ['mc', 'Main courante', '<path d="M-19 2q4.75-9 9.5 0t9.5 0t9.5 0t9.5 0"/>'],
    ['treuil', 'Treuil', '<circle r="13"/><text class="g-t" y="5">T</text>'],
    ['depart', 'Départ', '<path d="M-13-13L11 11"/><path d="M11 0V11H0"/>'],
    ['tyro', 'Tyrolienne', '<path d="M-20-7L20 7"/><circle cy="5" r="5"/><path d="M0 10V18"/>'],
    ['slp', 'SLP', box('SLP')],
    ['oppo', 'Opposition', box('OPPO')],
    ['fc', 'Frein de charge', box('FC')],
    ['tc', 'Tension de corde', box('TC')],
    ['poulie', 'Poulie simple', '<circle r="9"/><circle r="2" class="g-f"/>'],
    ['poulie2', 'Poulie double', '<circle cx="-9" r="8"/><circle cx="9" r="8"/>'],
    ['poulie-larg', 'Poulie largable', '<circle r="9"/><path d="M-13-13L13 13"/>'],
    ['prm', 'PRM', box('PRM')],
    ['palan1', 'Palan simple', box('P1')],
    ['palan2', 'Palan double', box('P2')],
    ['stef', 'STEF', box('STEF')],
    ['descendeur', 'Retenue / descendeur', box('D')],
    ['civ1', 'Civière 1 corde', civ + '<path d="M-11 4L0-13L11 4"/>'],
    ['civ-mouf', 'Civière mouflée', civ + '<path d="M-11 4L0-6L11 4"/><rect x="-5" y="-16" width="10" height="10"/>'],
    ['civ-1pt', 'Civière 1 point', civ + '<path d="M0 4V-16"/>'],
    ['civ-vert', 'Civière verticale', '<rect x="-6" y="-17" width="12" height="34" rx="2"/>'],
    ['civ-tyro', 'Civière tyro + entretoise', civ + '<path d="M-20-12H20M-8-12V4M8-12V4"/>'],
    ['qrat', 'Queue de rat', '<path d="M-17 0H5"/><path d="M5 0l7-6v12z" class="g-f"/>'],
    ['protege', 'Protège-corde', '<path d="M-15-9Q0 13 15-9" style="stroke-width:5"/>'],
    ['rabout', 'Raboutage 2 cordes', '<path d="M-19 0H19"/><circle cx="-5" r="4"/><circle cx="5" r="4"/>'],
    ['fin', 'Fin de corde', '<path d="M-19 0H6"/><circle cx="11" r="5" class="g-f"/>'],
    ['relais', 'Point / angle', '<circle r="4" class="g-f"/>'],
    ['victime', 'Victime', '<circle r="13"/><text class="g-t" y="5">V</text>'],
    ['cu', "Chef d'unité", box('CU')],
    ['agent', 'Équipier', '<circle cy="-8" r="6"/><path d="M-12 14Q-12 1 0 1T12 14Z"/>'],
    ['helico', 'Hélicoptère', '<ellipse cx="-2" cy="3" rx="11" ry="7"/><path d="M-19-8H17M-1-8V-4M9 3H19M17-1V7"/>'],
    ['vehicule', 'Véhicule', '<rect x="-17" y="-8" width="34" height="14" rx="3"/><circle cx="-9" cy="9" r="3.5" class="g-f"/><circle cx="9" cy="9" r="3.5" class="g-f"/>'],
    ['texte', 'Texte', '<text class="g-t" y="5">Aa</text>'],
  ];
  const SYMS = Object.fromEntries(SYM.map(s => [s[0], s]));
  const TRAITS = [['corde', 'Corde'], ['tendue', 'Corde tendue'], ['pointille', 'Pointillés']];
  const W = 600, H = 420;          // repère du schéma (grille de 30)

  // ---------------------------------------------------------------- brouillon
  function nouvelle() {
    const me = (app() && app().me && app().me()) || {};
    return {
      date: todayIso(), heure: nowHM(), lieu: '', cu: [me.prenom, me.nom].filter(Boolean).join(' '), cos: '',
      S: '', O: '', I: '', E: Array.from({ length: 6 }, () => ({ qui: '', mission: '' })),
      C: '', montante: '', descendante: '', securite: '',
      env: {}, hum: {}, tech: {}, niveau: '', reevals: [],
      materiel: [], schema: { nodes: [], links: [], n: 0 },
    };
  }
  let d = null;
  let onglet = 'ordre';
  let saveT = null;
  function save() { clearTimeout(saveT); saveT = setTimeout(() => setJSON(KEY_DRAFT, d), 250); }
  function saveNow() { clearTimeout(saveT); setJSON(KEY_DRAFT, d); }

  // ---------------------------------------------------------------- squelette
  function letter(l, titre, k, ph) {
    return `<div class="soiec-bloc"><div class="soiec-l">${l}</div><div class="soiec-c">
      <label>${titre}<textarea data-k="${k}" rows="3" placeholder="${esc(ph)}"></textarea></label></div></div>`;
  }
  function squelette() {
    const host = $('#tab-aide-soiec');
    host.innerHTML = `<h1>SOIEC</h1>
      <p class="muted small">Fiche GOC et schéma tactique du chef d'unité. La saisie est gardée sur votre appareil, même hors ligne ; « Enregistrer la fiche » l'archive en PDF.</p>
      <div class="soiec-tabs" role="tablist">
        <button type="button" role="tab" data-t="ordre">Ordre</button>
        <button type="button" role="tab" data-t="risques">Risques</button>
        <button type="button" role="tab" data-t="materiel">Matériel</button>
        <button type="button" role="tab" data-t="schema">Schéma</button>
      </div>

      <section class="soiec-p" data-p="ordre">
        <div class="soiec-row">
          <label>Date<input type="date" data-k="date"></label>
          <label>Heure<input type="time" data-k="heure"></label>
        </div>
        <label>Lieu<input type="text" data-k="lieu" maxlength="120" placeholder="Commune, site, secteur…"></label>
        <label>Chef d'unité<input type="text" data-k="cu" maxlength="80"></label>
        <div class="soiec-cos"><span>Validation COS</span>
          <div class="seg" id="soiec-cos"><button type="button" data-v="oui">Oui</button><button type="button" data-v="non">Non</button></div></div>
        ${letter('S', 'Situation', 'S', 'Ce que je vois : lieu, victime(s), accès, météo, moyens présents…')}
        ${letter('O', 'Objectif', 'O', 'Ce que je veux obtenir')}
        ${letter('I', 'Idée de manœuvre', 'I', 'Comment je compte m’y prendre')}
        <div class="soiec-bloc"><div class="soiec-l">E</div><div class="soiec-c">
          <label>Exécution</label>
          <div class="soiec-e">${[0, 1, 2, 3, 4, 5].map(i => `<div class="soiec-m"><span class="soiec-n">${i + 1}</span>
            <input type="text" data-e="${i}" data-f="qui" maxlength="80" placeholder="Équipe / binôme">
            <textarea data-e="${i}" data-f="mission" rows="2" placeholder="Mission"></textarea></div>`).join('')}</div>
        </div></div>
        <div class="soiec-bloc"><div class="soiec-l">C</div><div class="soiec-c">
          <label>Commandement<textarea data-k="C" rows="3" placeholder="Organigramme, qui commande quoi"></textarea></label>
          <div class="soiec-row">
            <label>↑ Liaison montante<input type="text" data-k="montante" maxlength="80" placeholder="Canal, moyen"></label>
            <label>↓ Liaison descendante<input type="text" data-k="descendante" maxlength="80" placeholder="Canal, moyen"></label>
          </div>
        </div></div>
        <div class="soiec-bloc soiec-secu"><div class="soiec-l">!</div><div class="soiec-c">
          <label>Sécurité<textarea data-k="securite" rows="3" placeholder="Points de vigilance, consignes de sécurité"></textarea></label>
        </div></div>
      </section>

      <section class="soiec-p" data-p="risques" hidden>
        <p class="soiec-note">⚠️ Ce sont les critères de base : à tout moment le risque peut évoluer selon la situation. Analyse permanente du chef et de l'unité.</p>
        <div id="soiec-risk"></div>
      </section>

      <section class="soiec-p" data-p="materiel" hidden>
        <form id="soiec-mat-form" class="soiec-mat-add">
          <input type="text" id="soiec-mat-in" maxlength="80" placeholder="Ajouter du matériel (ex. lot civière, kit 100 m)">
          <button type="submit" class="soiec-btn">Ajouter</button>
        </form>
        <ul id="soiec-mat" class="soiec-mat"></ul>
      </section>

      <section class="soiec-p" data-p="schema" hidden>
        <div class="soiec-tools">
          <div class="seg" id="soiec-mode"><button type="button" data-v="move">Déplacer</button><button type="button" data-v="link">Relier</button></div>
          <div class="seg" id="soiec-trait">${TRAITS.map(t => `<button type="button" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>
          <button type="button" class="soiec-btn" id="soiec-undo">Annuler</button>
          <button type="button" class="soiec-btn danger" id="soiec-clear">Tout effacer</button>
        </div>
        <p class="muted small" id="soiec-hint"></p>
        <p class="soiec-rot">Tournez le téléphone à l’horizontale pour un schéma plus grand.</p>
        <div class="soiec-canvas-wrap">
          <button type="button" class="soiec-fs-btn" id="soiec-fs" aria-label="Plein écran"></button>
          <svg id="soiec-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Schéma tactique">
            <defs><pattern id="soiec-grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#c9d3df" stroke-width="1"/></pattern></defs>
            <rect width="${W}" height="${H}" fill="#ffffff"/><rect width="${W}" height="${H}" fill="url(#soiec-grid)"/>
            <g id="soiec-links"></g><g id="soiec-nodes"></g>
          </svg>
        </div>
        <div id="soiec-sel" class="soiec-sel" hidden></div>
        <div class="soiec-palette" id="soiec-pal">${SYM.map(s => `<button type="button" data-s="${s[0]}" title="${esc(s[1])}">
          <svg viewBox="-22 -20 44 40" aria-hidden="true"><g class="glyph">${s[2]}</g></svg><span>${esc(s[1])}</span></button>`).join('')}</div>
      </section>

      <div class="soiec-actions">
        <button type="button" class="primary" id="soiec-send">Enregistrer la fiche (PDF)</button>
        <p class="error" id="soiec-err"></p><p class="ok" id="soiec-ok"></p>
        <div id="soiec-dl"></div>
        <button type="button" class="link" id="soiec-new">Nouvelle fiche (efface la saisie en cours)</button>
      </div>
      <h2 class="section-title">Fiches enregistrées sur cet appareil</h2>
      <ul id="soiec-done" class="soiec-done"></ul>`;
    bind(host);
  }

  // ---------------------------------------------------------------- remplissage
  function remplir() {
    $$('[data-k]').forEach(el => { el.value = d[el.dataset.k] || ''; });
    $$('[data-e]').forEach(el => { el.value = (d.E[+el.dataset.e] || {})[el.dataset.f] || ''; });
    majCos();
    renderRisk();
    renderMat();
    renderSchema();
    renderDone();
  }
  function majCos() { $$('#soiec-cos button').forEach(b => b.setAttribute('aria-pressed', String(d.cos === b.dataset.v))); }
  function setOnglet(t) {
    if (t !== 'schema' && pleinEcran) basculerPleinEcran(false);
    onglet = t;
    $$('.soiec-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === t)));
    $$('.soiec-p').forEach(p => { p.hidden = p.dataset.p !== t; });
    if (t === 'schema') majOutils();
  }

  // ---------------------------------------------------------------- risques
  function familles() {
    const max = arr => arr.reduce((m, c) => Math.max(m, RANG[c] || 0), 0);
    const env = max(ENV.map(c => d.env[c[0]]));
    const hum = max(HUM.map(c => d.hum[c[0]]));
    const tech = max(TECH.filter(t => d.tech[t[0]] != null).map(t => (t[2][d.tech[t[0]]] || [])[1]));
    return { env, tech, hum, propose: NIVEAU[Math.max(env, tech, hum)] || '' };
  }
  function critRows(liste, fam) {
    return liste.map(c => `<div class="soiec-crit"><div class="soiec-crit-l">${esc(c[1])}</div><div class="soiec-crit-v">${
      c[2].map((lib, i) => lib == null ? '<span class="soiec-vide"></span>'
        : `<button type="button" class="c-${COUL[i]}" data-fam="${fam}" data-c="${c[0]}" data-v="${COUL[i]}" aria-pressed="${d[fam][c[0]] === COUL[i]}">${esc(lib)}</button>`).join('')
    }</div></div>`).join('');
  }
  function puce(rang) { const c = COUL[rang - 1]; return c ? `<span class="soiec-puce c-${c}"></span>` : '<span class="soiec-puce"></span>'; }
  function renderRisk() {
    const f = familles();
    const niv = d.niveau;
    $('#soiec-risk').innerHTML = `
      <h3 class="soiec-h">${puce(f.env)} Environnement</h3>${critRows(ENV, 'env')}
      <h3 class="soiec-h">${puce(f.tech)} Techniques mises en œuvre</h3>
      ${TECH.map(t => `<div class="soiec-crit"><div class="soiec-crit-l">${esc(t[1])}</div><div class="soiec-crit-v">${
        t[2].map((o, i) => `<button type="button" class="c-${o[1]}" data-tech="${t[0]}" data-i="${i}" aria-pressed="${d.tech[t[0]] === i}">${esc(o[0] || 'Oui')}</button>`).join('')
      }</div></div>`).join('')}
      <h3 class="soiec-h">${puce(f.hum)} Facteur humain</h3>${critRows(HUM, 'hum')}
      <div class="soiec-niveau">
        <h3 class="soiec-h">Niveau de risque</h3>
        <p class="muted small">${f.propose ? `Proposé d'après la couleur la plus défavorable : <strong>${NIV_LABEL[f.propose]}</strong>. ` : ''}Le choix revient au chef d'unité, en fonction de son analyse.</p>
        <div class="soiec-niv">${['faible', 'moyen', 'fort'].map(n => `<button type="button" class="c-${NIV_COUL[n]}${n === f.propose ? ' propose' : ''}" data-niv="${n}" aria-pressed="${niv === n}">${NIV_LABEL[n]}</button>`).join('')}</div>
        <button type="button" class="soiec-btn" id="soiec-reeval"${niv ? '' : ' disabled'}>Noter cette évaluation (${nowHM()})</button>
        <ul class="soiec-reevals">${d.reevals.map((r, i) => `<li><span class="soiec-puce c-${NIV_COUL[r.niveau]}"></span> ${esc(r.heure)} — ${NIV_LABEL[r.niveau]}
          <button type="button" class="link" data-del-reeval="${i}">Retirer</button></li>`).join('')}</ul>
      </div>`;
  }

  // ---------------------------------------------------------------- matériel
  function renderMat() {
    $('#soiec-mat').innerHTML = d.materiel.map((m, i) => `<li><label class="soiec-chk"><input type="checkbox" data-mat="${i}"${m.ok ? ' checked' : ''}> ${esc(m.nom)}</label>
      <button type="button" class="link" data-del-mat="${i}">Retirer</button></li>`).join('')
      || '<li class="muted small">Aucun matériel noté.</li>';
  }

  // ---------------------------------------------------------------- schéma
  let mode = 'move';
  let trait = 'corde';
  let sel = null;          // { t: 'n' | 'l', id }
  let source = null;       // nœud de départ en mode « Relier »
  let drag = null;
  const undo = [];
  const snap = () => { undo.push(JSON.stringify(d.schema)); if (undo.length > 40) undo.shift(); };
  const node = id => d.schema.nodes.find(n => n.id === id);

  function majOutils() {
    $$('#soiec-mode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === mode)));
    $$('#soiec-trait button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === trait)));
    $('#soiec-trait').hidden = mode !== 'link';
    $('#soiec-undo').disabled = !undo.length;
    $('#soiec-hint').textContent = mode === 'link'
      ? (source ? 'Touchez le second symbole pour tirer le trait.' : 'Touchez un premier symbole, puis un second : un trait les relie.')
      : 'Touchez un symbole de la palette pour l’ajouter. Appui long sur un symbole pour le déplacer ; toucher un symbole ou un trait pour le modifier.';
  }
  // rayon d'un symbole : les traits s'arrêtent à son bord au lieu de le traverser
  const rayon = n => (n.s === 'relais' ? 4 : n.s === 'texte' ? 14 : 19) * (n.k || 1);
  function bout(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    const ra = Math.min(rayon(a), L / 2 - 1), rb = Math.min(rayon(b), L / 2 - 1);
    return [a.x + dx * ra / L, a.y + dy * ra / L, b.x - dx * rb / L, b.y - dy * rb / L].map(v => Math.round(v * 10) / 10);
  }
  function renderLinks() {
    $('#soiec-links').innerHTML = d.schema.links.map(l => {
      const a = node(l.a), b = node(l.b);
      if (!a || !b) return '';
      const [x1, y1, x2, y2] = bout(a, b);
      const on = sel && sel.t === 'l' && sel.id === l.id;
      return `<g data-l="${l.id}"><line class="hit" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>
        <line class="lk lk-${l.s}${on ? ' on' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/></g>`;
    }).join('');
  }
  function renderSchema(gardePanneau) {
    renderLinks();
    $('#soiec-nodes').innerHTML = d.schema.nodes.map(n => {
      const sy = SYMS[n.s] || SYMS.relais;
      const k = n.k || 1;
      const on = (sel && sel.t === 'n' && sel.id === n.id) || source === n.id;
      const lab = n.s === 'texte' ? '' : n.lab;
      return `<g data-n="${n.id}" transform="translate(${n.x} ${n.y})">
        <circle class="halo${on ? ' on' : ''}" r="${Math.max(14, Math.round(23 * k))}"/>
        ${n.s === 'texte' ? `<text class="g-lab big" y="6" style="font-size:${Math.round(16 * k)}px">${esc(n.lab || 'Texte')}</text>`
          : `<g class="glyph" transform="rotate(${n.r || 0}) scale(${k})">${sy[2]}</g>`}
        ${lab ? `<text class="g-lab" y="${Math.round(20 * k + 12)}">${esc(lab)}</text>` : ''}</g>`;
    }).join('');
    if (!gardePanneau) renderSel();
    majOutils();
  }
  function renderSel() {
    const box = $('#soiec-sel');
    if (!sel) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    if (sel.t === 'n') {
      const n = node(sel.id);
      if (!n) { sel = null; return renderSel(); }
      box.innerHTML = `<strong>${esc(SYMS[n.s][1])}</strong>
        <input type="text" id="soiec-lab" maxlength="40" placeholder="${n.s === 'texte' ? 'Texte à afficher' : 'Légende (facultatif)'}" value="${esc(n.lab || '')}">
        <div class="soiec-sel-b">
          <button type="button" class="soiec-btn" data-act="rot">Pivoter</button>
          <button type="button" class="soiec-btn" data-act="moins">−</button>
          <button type="button" class="soiec-btn" data-act="plus">+</button>
          <button type="button" class="soiec-btn danger" data-act="del">Supprimer</button>
        </div>`;
    } else {
      const l = d.schema.links.find(x => x.id === sel.id);
      if (!l) { sel = null; return renderSel(); }
      box.innerHTML = `<strong>Trait</strong><div class="soiec-sel-b">
        ${TRAITS.map(t => `<button type="button" class="soiec-btn" data-act="s-${t[0]}" aria-pressed="${l.s === t[0]}">${t[1]}</button>`).join('')}
        <button type="button" class="soiec-btn danger" data-act="del">Supprimer</button></div>`;
    }
  }
  function svgPt(ev) {
    const svg = $('#soiec-svg');
    const p = svg.createSVGPoint();
    p.x = ev.clientX; p.y = ev.clientY;
    const r = p.matrixTransform(svg.getScreenCTM().inverse());
    return { x: Math.max(10, Math.min(W - 10, r.x)), y: Math.max(10, Math.min(H - 10, r.y)) };
  }
  function ajouterSymbole(s) {
    snap();
    const k = d.schema.n++;
    const n = { id: 'n' + Date.now().toString(36) + k, s, x: 60 + (k % 8) * 65, y: 60 + (Math.floor(k / 8) % 5) * 75, r: 0, k: 1, lab: '' };
    d.schema.nodes.push(n);
    sel = mode === 'move' ? { t: 'n', id: n.id } : null;
    save(); renderSchema();
    if (s === 'texte') setTimeout(() => { const i = $('#soiec-lab'); if (i) i.focus(); }, 50);
  }
  function relier(a, b) {
    if (a === b) return;
    if (d.schema.links.some(l => (l.a === a && l.b === b) || (l.a === b && l.b === a))) return;
    snap();
    d.schema.links.push({ id: 'l' + Date.now().toString(36) + d.schema.links.length, a, b, s: trait });
    save();
  }
  // Toucher du schéma : un toucher simple sélectionne (ou relie, en mode Relier) ; un appui long (~0,4 s)
  // sur un symbole le « prend » pour le déplacer. Un glissement sans appui long fait défiler la page.
  const APPUI_MS = 400;
  let geste = null;        // { pid, x, y, cible, t, bouge }
  function cibleDe(target) {
    const gN = target.closest('[data-n]');
    if (gN) return { t: 'n', id: gN.dataset.n };
    const gL = target.closest('[data-l]');
    if (gL) return { t: 'l', id: gL.dataset.l };
    return null;
  }
  function prendre(pid, id, ev) {
    const n = node(id);
    if (!n) return;
    const p = svgPt(ev);
    drag = { id, dx: n.x - p.x, dy: n.y - p.y, moved: false, pid };
    sel = { t: 'n', id };
    try { $('#soiec-svg').setPointerCapture(pid); } catch (e) {}
    try { navigator.vibrate && navigator.vibrate(25); } catch (e) {}
    renderSchema();
    const g = $(`#soiec-nodes [data-n="${id}"]`);
    if (g) g.classList.add('pris');
  }
  function onDown(ev) {
    if (ev.button) return;
    const cible = cibleDe(ev.target);
    geste = { pid: ev.pointerId, x: ev.clientX, y: ev.clientY, cible, t: null, bouge: false };
    if (cible && cible.t === 'n' && mode === 'move') {
      if (ev.pointerType === 'mouse') { ev.preventDefault(); prendre(ev.pointerId, cible.id, ev); return; }   // souris : glisser directement
      const pt = { clientX: ev.clientX, clientY: ev.clientY };
      geste.t = setTimeout(() => { if (geste && !geste.bouge) { geste.t = null; prendre(geste.pid, cible.id, pt); } }, APPUI_MS);
    }
  }
  function onMove(ev) {
    if (drag && ev.pointerId === drag.pid) {
      ev.preventDefault();
      const n = node(drag.id);
      if (!n) return;
      if (!drag.moved) { snap(); drag.moved = true; }
      const p = svgPt(ev);
      n.x = Math.max(10, Math.min(W - 10, Math.round(p.x + drag.dx)));
      n.y = Math.max(10, Math.min(H - 10, Math.round(p.y + drag.dy)));
      // déplacement direct (sans tout redessiner) : nœud puis traits
      const g = $(`#soiec-nodes [data-n="${n.id}"]`);
      if (g) g.setAttribute('transform', `translate(${n.x} ${n.y})`);
      renderLinks();
      return;
    }
    if (geste && ev.pointerId === geste.pid && !geste.bouge && Math.hypot(ev.clientX - geste.x, ev.clientY - geste.y) > 8) {
      geste.bouge = true;                       // glissement : défilement de la page, pas un toucher
      clearTimeout(geste.t); geste.t = null;
    }
  }
  function onUp(ev) {
    if (drag && ev.pointerId === drag.pid) {
      if (drag.moved) save();
      drag = null; geste = null;
      renderSchema();
      return;
    }
    if (!geste || ev.pointerId !== geste.pid) return;
    clearTimeout(geste.t);
    const g = geste; geste = null;
    if (g.bouge || ev.type === 'pointercancel') return;
    toucher(g.cible);
  }
  function toucher(cible) {
    if (cible && cible.t === 'n') {
      if (mode === 'link') {
        if (!source) source = cible.id;
        else { relier(source, cible.id); source = null; }
      } else sel = (sel && sel.t === 'n' && sel.id === cible.id) ? null : { t: 'n', id: cible.id };
    } else if (cible && cible.t === 'l' && mode === 'move') {
      sel = { t: 'l', id: cible.id };
    } else { sel = null; source = null; }
    renderSchema();
  }

  // ---------------------------------------------------------------- plein écran / paysage
  let pleinEcran = false;
  async function basculerPleinEcran(on) {
    pleinEcran = on;
    const sec = $('.soiec-p[data-p="schema"]');
    sec.classList.toggle('soiec-fs', on);
    document.body.classList.toggle('soiec-fs-on', on);
    $('#soiec-fs').innerHTML = on ? FS_OFF : FS_ON;
    $('#soiec-fs').setAttribute('aria-label', on ? 'Quitter le plein écran' : 'Plein écran');
    try {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape').catch(() => {});
      } else if (!on && document.fullscreenElement && document.exitFullscreen) {
        if (screen.orientation && screen.orientation.unlock) { try { screen.orientation.unlock(); } catch (e) {} }
        await document.exitFullscreen();
      }
    } catch (e) { /* iPhone : pas d'API plein écran, l'affichage occupe quand même tout l'écran */ }
    renderSchema();
  }
  const FS_ON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span>Plein écran</span>';
  const FS_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg><span>Quitter</span>';
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && pleinEcran) basculerPleinEcran(false); });

  function selAction(act) {
    if (!sel) return;
    snap();
    if (sel.t === 'n') {
      const n = node(sel.id);
      if (act === 'rot') n.r = ((n.r || 0) + 45) % 360;
      if (act === 'plus') n.k = Math.min(2.5, Math.round(((n.k || 1) + 0.25) * 100) / 100);
      if (act === 'moins') n.k = Math.max(0.5, Math.round(((n.k || 1) - 0.25) * 100) / 100);
      if (act === 'del') {
        d.schema.nodes = d.schema.nodes.filter(x => x.id !== n.id);
        d.schema.links = d.schema.links.filter(l => l.a !== n.id && l.b !== n.id);
        sel = null;
      }
    } else {
      const l = d.schema.links.find(x => x.id === sel.id);
      if (act.startsWith('s-')) { l.s = act.slice(2); trait = l.s; }
      if (act === 'del') { d.schema.links = d.schema.links.filter(x => x.id !== l.id); sel = null; }
    }
    save(); renderSchema();
  }

  // Image PNG du schéma (pour le PDF) : SVG autonome rendu dans un canevas
  function schemaPng() {
    return new Promise(resolve => {
      if (!d.schema.nodes.length) return resolve('');
      const svg = $('#soiec-svg').cloneNode(true);
      svg.querySelectorAll('.halo, .hit').forEach(e => e.remove());
      svg.querySelectorAll('.on').forEach(e => e.classList.remove('on'));
      svg.setAttribute('width', 1500); svg.setAttribute('height', 1050);
      const st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      st.textContent = SVG_CSS;
      svg.insertBefore(st, svg.firstChild);
      const xml = new XMLSerializer().serializeToString(svg);
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 1500; c.height = 1050;
          c.getContext('2d').drawImage(img, 0, 0, 1500, 1050);
          resolve(c.toDataURL('image/png').split(',')[1] || '');
        } catch (e) { resolve(''); }
      };
      img.onerror = () => resolve('');
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    });
  }
  // Styles du dessin, repris dans l'image exportée (le CSS de la page n'y est pas)
  const SVG_CSS = `.glyph{fill:none;stroke:#132238;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
    .glyph .g-f{fill:#132238}.glyph .g-t{fill:#132238;stroke:none;font:700 11px Arial,sans-serif;text-anchor:middle}
    .g-lab{fill:#132238;font:600 11px Arial,sans-serif;text-anchor:middle}.g-lab.big{font-weight:700}
    .lk{stroke:#132238;stroke-width:2.2;stroke-linecap:round}.lk-tendue{stroke-width:4.5}.lk-pointille{stroke-dasharray:7 6}`;

  // ---------------------------------------------------------------- envoi
  function fiche(png) {
    const f = familles();
    const ligne = (liste, fam) => liste.filter(c => d[fam][c[0]]).map(c => ({ critere: c[1], valeur: c[2][COUL.indexOf(d[fam][c[0]])], c: d[fam][c[0]] }));
    return {
      date: d.date, heure: d.heure, lieu: d.lieu.trim(), cu: d.cu.trim(), cos: d.cos,
      S: d.S, O: d.O, I: d.I, E: d.E.map(e => ({ qui: e.qui, mission: e.mission })),
      C: d.C, montante: d.montante, descendante: d.descendante, securite: d.securite,
      risques: {
        familles: [
          { nom: 'Environnement', niveau: COUL[f.env - 1] || '', lignes: ligne(ENV, 'env') },
          { nom: 'Techniques', niveau: COUL[f.tech - 1] || '', lignes: TECH.filter(t => d.tech[t[0]] != null).map(t => { const o = t[2][d.tech[t[0]]]; return { critere: t[1], valeur: o[0] || 'Oui', c: o[1] }; }) },
          { nom: 'Facteur humain', niveau: COUL[f.hum - 1] || '', lignes: ligne(HUM, 'hum') },
        ],
        propose: f.propose, niveau: d.niveau,
      },
      reevals: d.reevals.map(r => ({ heure: r.heure, niveau: r.niveau })),
      materiel: d.materiel.map(m => ({ nom: m.nom, ok: !!m.ok })),
      schema_png: png,
    };
  }
  function msg(err, ok) { $('#soiec-err').textContent = err || ''; $('#soiec-ok').textContent = ok || ''; }
  function catch401(e) { if ((app().AUTH_ERRORS || []).includes(e.message)) { app().logout(); return true; } return false; }

  async function envoyer() {
    msg('', ''); $('#soiec-dl').innerHTML = '';
    if (!d.lieu.trim()) { setOnglet('ordre'); $('[data-k="lieu"]').focus(); return msg('Indiquez le lieu.'); }
    if (!(d.S.trim() || d.O.trim() || d.I.trim())) { setOnglet('ordre'); return msg('La fiche est vide : remplissez au moins la situation, l’objectif ou l’idée de manœuvre.'); }
    const btn = $('#soiec-send');
    btn.disabled = true;
    const item = {
      sid: 'soiec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      titre: `${fmtDate(d.date)} ${d.heure} · ${d.lieu.trim()}`,
      fiche: fiche(await schemaPng()),
    };
    try {
      const r = await app().api('soiec_save', { token: app().token(), fiche: item.fiche, submission_id: item.sid });
      fait(item, r);
      msg('', 'Fiche enregistrée en PDF.');
      if (r.pdf) proposerPdf(r);
    } catch (e) {
      if (catch401(e)) return;
      if (e instanceof app().NetworkError) {
        const box = getJSON(KEY_OUTBOX, []);
        box.push(item);
        if (!setJSON(KEY_OUTBOX, box)) { msg('Mémoire de l’appareil pleine : impossible de garder la fiche en attente.'); btn.disabled = false; return; }
        msg('', `${app().netLabel()} : la fiche est gardée sur l'appareil et sera enregistrée dès le retour du réseau.`);
      } else msg(e.message || 'Enregistrement impossible');
    } finally { btn.disabled = false; renderDone(); }
  }
  function fait(item, r) {
    const done = getJSON(KEY_DONE, []);
    done.unshift({ titre: item.titre, nom: r.nom || '', at: new Date().toISOString() });
    setJSON(KEY_DONE, done.slice(0, 30));
  }
  function proposerPdf(r) {
    try {
      const bin = atob(r.pdf);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([u8], { type: 'application/pdf' }));
      $('#soiec-dl').innerHTML = `<a class="soiec-btn" href="${url}" download="${esc(r.nom || 'SOIEC.pdf')}">Télécharger le PDF</a>`;
    } catch (e) { /* le PDF reste archivé côté serveur */ }
  }
  let flushing = false;
  async function flush() {
    const box = getJSON(KEY_OUTBOX, []);
    if (flushing || !box.length || !navigator.onLine || !app() || !app().token()) return;
    flushing = true;
    try {
      while (box.length) {
        const item = box[0];
        try {
          const r = await app().api('soiec_save', { token: app().token(), fiche: item.fiche, submission_id: item.sid });
          fait(item, r);
          box.shift(); setJSON(KEY_OUTBOX, box);
        } catch (e) {
          if (catch401(e)) return;
          if (!(e instanceof app().NetworkError)) { box.shift(); setJSON(KEY_OUTBOX, box); msg(`« ${item.titre} » refusée : ${e.message}`); }
          else break;
        }
      }
    } finally { flushing = false; if ($('#soiec-done')) renderDone(); }
  }
  function renderDone() {
    const att = getJSON(KEY_OUTBOX, []);
    const done = getJSON(KEY_DONE, []);
    $('#soiec-done').innerHTML = att.map(a => `<li class="att">⏳ ${esc(a.titre)} <span class="muted small">— en attente de réseau</span></li>`).join('')
      + done.map(x => `<li>✅ ${esc(x.titre)} <span class="muted small">— ${esc(x.nom)}</span></li>`).join('')
      || '<li class="muted small">Aucune fiche enregistrée pour l’instant.</li>';
  }

  // ---------------------------------------------------------------- événements
  function bind(host) {
    host.addEventListener('input', ev => {
      const el = ev.target;
      if (el.dataset.k) { d[el.dataset.k] = el.value; save(); }
      else if (el.dataset.e != null && el.dataset.f) { d.E[+el.dataset.e][el.dataset.f] = el.value; save(); }
      else if (el.id === 'soiec-lab' && sel && sel.t === 'n') {
        const n = node(sel.id); if (!n) return;
        n.lab = el.value; save();
        renderSchema(true);    // garde le panneau (et le champ en cours de saisie)
      }
    });
    host.addEventListener('change', ev => {
      const el = ev.target;
      if (el.dataset.mat != null) { d.materiel[+el.dataset.mat].ok = el.checked; save(); }
    });
    host.addEventListener('click', ev => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.t) return setOnglet(b.dataset.t);
      if (b.closest('#soiec-cos')) { d.cos = d.cos === b.dataset.v ? '' : b.dataset.v; save(); return majCos(); }
      if (b.dataset.fam) { const f = d[b.dataset.fam]; f[b.dataset.c] = f[b.dataset.c] === b.dataset.v ? undefined : b.dataset.v; if (!f[b.dataset.c]) delete f[b.dataset.c]; save(); return renderRisk(); }
      if (b.dataset.tech) { const i = +b.dataset.i; if (d.tech[b.dataset.tech] === i) delete d.tech[b.dataset.tech]; else d.tech[b.dataset.tech] = i; save(); return renderRisk(); }
      if (b.dataset.niv) { d.niveau = d.niveau === b.dataset.niv ? '' : b.dataset.niv; save(); return renderRisk(); }
      if (b.id === 'soiec-reeval') { if (d.niveau) { d.reevals.push({ heure: nowHM(), niveau: d.niveau }); save(); renderRisk(); } return; }
      if (b.dataset.delReeval != null) { d.reevals.splice(+b.dataset.delReeval, 1); save(); return renderRisk(); }
      if (b.dataset.delMat != null) { d.materiel.splice(+b.dataset.delMat, 1); save(); return renderMat(); }
      if (b.id === 'soiec-fs') return basculerPleinEcran(!pleinEcran);
      if (b.closest('#soiec-mode')) { mode = b.dataset.v; source = null; if (mode === 'link') sel = null; return renderSchema(); }
      if (b.closest('#soiec-trait')) { trait = b.dataset.v; return majOutils(); }
      if (b.dataset.s) return ajouterSymbole(b.dataset.s);
      if (b.dataset.act) return selAction(b.dataset.act);
      if (b.id === 'soiec-undo') { if (undo.length) { d.schema = JSON.parse(undo.pop()); sel = null; source = null; save(); renderSchema(); } return; }
      if (b.id === 'soiec-clear') { if (d.schema.nodes.length && confirm('Effacer tout le schéma ?')) { snap(); d.schema = { nodes: [], links: [], n: 0 }; sel = null; save(); renderSchema(); } return; }
      if (b.id === 'soiec-send') return envoyer();
      if (b.id === 'soiec-new') {
        if (!confirm('Commencer une nouvelle fiche ? La saisie en cours sera effacée.')) return;
        d = nouvelle(); undo.length = 0; sel = null; source = null; saveNow(); msg('', ''); $('#soiec-dl').innerHTML = '';
        remplir(); setOnglet('ordre'); window.scrollTo(0, 0);
      }
    });
    $('#soiec-mat-form').addEventListener('submit', ev => {
      ev.preventDefault();
      const i = $('#soiec-mat-in');
      const v = i.value.trim();
      if (!v) return;
      d.materiel.push({ nom: v, ok: false }); i.value = ''; save(); renderMat();
    });
    const svg = $('#soiec-svg');
    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', onUp);
    svg.addEventListener('contextmenu', e => e.preventDefault());
    // pendant un déplacement, le glissement du doigt ne fait pas défiler la page
    svg.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
    $('#soiec-fs').innerHTML = FS_ON;
    window.addEventListener('pagehide', saveNow);
  }
  // ---------------------------------------------------------------- ouverture
  function open() {
    if (!$('#soiec-svg')) squelette();
    if (!d) {
      d = getJSON(KEY_DRAFT, null);
      if (!d || !d.schema) { d = nouvelle(); saveNow(); }
      if (!d.cu) { const n = nouvelle().cu; if (n) { d.cu = n; save(); } }
    }
    remplir();
    setOnglet(onglet);
    flush();
  }

  window.addEventListener('online', () => setTimeout(flush, 3000));
  window.SMPM_SOIEC = { open, flush, close: () => { if (pleinEcran) basculerPleinEcran(false); } };
})();
