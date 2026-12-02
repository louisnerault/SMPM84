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
    ['mat', 'Mât de déport', '<path d="M-3-9L-13 14M-3-9L7 14M-16 14H-10M4 14H10M-3-9H9"/><circle cx="15" cy="-9" r="6.5" class="g-f"/>'],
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
  // Couleurs des symboles, traits et dessins à main levée
  const NOIR = '#132238';
  const COULEURS = [[NOIR, 'Noir'], ['#d62b2b', 'Rouge'], ['#1d6fb8', 'Bleu'], ['#2e9d4f', 'Vert'], ['#e67e00', 'Orange'], ['#8e44ad', 'Violet']];
  const coulOk = c => (COULEURS.some(x => x[0] === c) ? c : NOIR);
  const pastilles = (actuelle, attr) => `<div class="soiec-coul" role="group" aria-label="Couleur">${COULEURS.map(c =>
    `<button type="button" ${attr}="${c[0]}" style="--sw:${c[0]}" title="${c[1]}" aria-label="${c[1]}" aria-pressed="${actuelle === c[0]}"></button>`).join('')}</div>`;
  const W = 600, H = 420;          // repère du schéma (grille de 30)

  // ---------------------------------------------------------------- brouillon
  function nouvelle() {
    const me = (app() && app().me && app().me()) || {};
    return {
      date: todayIso(), heure: nowHM(), lieu: '', cu: [me.prenom, me.nom].filter(Boolean).join(' '), cos: '',
      S: '', O: '', I: '', E: Array.from({ length: 6 }, () => ({ qui: '', mission: '' })),
      C: '', montante: '', descendante: '', securite: '',
      env: {}, hum: {}, tech: {}, niveau: '', reevals: [],
      materiel: [], schema: { nodes: [], links: [], traits: [], n: 0 },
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
          <div class="soiec-ico" id="soiec-mode">
            <button type="button" class="soiec-ib soiec-ib-txt" data-v="link" title="Relier deux symboles" aria-label="Relier"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg><span>Relier</span></button>
            <button type="button" class="soiec-ib" data-v="draw" title="Dessiner à main levée" aria-label="Dessiner"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/></svg></button>
            <button type="button" class="soiec-ib" data-v="erase" title="Gommer" aria-label="Gommer"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 20h11"/><path d="M4.6 15.4l9.2-9.2a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19.2H8.4z"/><path d="M9.5 10.5l4 4"/></svg></button>
          </div>
          <div class="soiec-ico">
            <button type="button" class="soiec-ib" id="soiec-undo" title="Retour arrière" aria-label="Retour arrière"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg></button>
            <button type="button" class="soiec-ib" id="soiec-redo" title="Rétablir" aria-label="Rétablir"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg></button>
          </div>
          <div class="soiec-ico" id="soiec-fondbtns">
            <button type="button" class="soiec-ib" id="soiec-photo" title="Prendre une photo de fond avec l’appareil photo" aria-label="Prendre une photo de fond"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
            <button type="button" class="soiec-ib" id="soiec-photo-gal" title="Choisir une photo de fond dans la galerie" aria-label="Choisir une photo dans la galerie"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg></button>
            <button type="button" class="soiec-ib" id="soiec-photo-del" title="Retirer la photo de fond" aria-label="Retirer la photo de fond" hidden><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><path d="M4 4l16 16"/></svg></button>
            <input type="file" id="soiec-photo-in" accept="image/*" capture="environment" hidden>
            <input type="file" id="soiec-photo-in2" accept="image/*" hidden>
          </div>
          <div id="soiec-coul-outil"></div>
          <div class="seg" id="soiec-trait">${TRAITS.map(t => `<button type="button" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>
          <button type="button" class="soiec-btn danger" id="soiec-clear">Tout effacer</button>
        </div>
        <p class="muted small" id="soiec-hint"></p>
        <p class="soiec-rot">Tournez le téléphone à l’horizontale pour un schéma plus grand.</p>
        <div class="soiec-canvas-wrap">
          <button type="button" class="soiec-fs-btn" id="soiec-fs" aria-label="Plein écran" title="Plein écran"></button>
          <button type="button" class="soiec-zoom-btn" id="soiec-zoom0" hidden title="Revenir au schéma entier" aria-label="Revenir au schéma entier"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8 11h6"/></svg><span>100 %</span></button>
          <svg id="soiec-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Schéma tactique">
            <defs><pattern id="soiec-grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#c9d3df" stroke-width="1"/></pattern></defs>
            <rect width="${W}" height="${H}" fill="#ffffff"/><rect id="soiec-gridr" width="${W}" height="${H}" fill="url(#soiec-grid)"/><g id="soiec-fond"></g>
            <g id="soiec-traits"></g><g id="soiec-links"></g><g id="soiec-nodes"></g><g id="soiec-ui"></g>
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
    equiperDictee(host);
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
    arreterDictee();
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
  let mode = 'select';     // select (par défaut : toucher sélectionne), link, draw, erase
  let trait = 'corde';
  let couleur = NOIR;      // couleur des prochains symboles, traits et dessins
  let sel = null;          // { t: 'n' | 'l' | 'tr', id }
  let trace = null;        // dessin à main levée en cours
  let gomme = null;        // gommage en cours
  let source = null;       // nœud de départ en mode « Relier »
  let drag = null;
  const undo = [], redo = [];
  const sansFond = (k, v) => (k === 'fond' ? undefined : v);
  const snap = () => { undo.push(JSON.stringify(d.schema, sansFond)); if (undo.length > 40) undo.shift(); redo.length = 0; };
  function annulerRetablir(sens) {
    const de = sens < 0 ? undo : redo, vers = sens < 0 ? redo : undo;
    if (!de.length) return;
    vers.push(JSON.stringify(d.schema, sansFond));
    const fond = d.schema.fond;
    d.schema = JSON.parse(de.pop());
    if (fond) d.schema.fond = fond;
    sel = null; source = null; save(); renderSchema();
  }
  const node = id => d.schema.nodes.find(n => n.id === id);
  const traits = () => (d.schema.traits = d.schema.traits || []);

  function majOutils() {
    $$('#soiec-mode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === mode)));
    $$('#soiec-trait button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === trait)));
    $('#soiec-trait').hidden = !(mode === 'link' || mode === 'draw');
    $('#soiec-coul-outil').innerHTML = mode === 'erase' ? '' : pastilles(couleur, 'data-coul');
    $('#soiec-svg').classList.toggle('soiec-outil', mode === 'draw' || mode === 'erase');
    $('#soiec-undo').disabled = !undo.length;
    $('#soiec-redo').disabled = !redo.length;
    $('#soiec-hint').textContent = mode === 'link'
      ? (source ? 'Touchez le second symbole pour tirer le trait.' : 'Touchez un premier symbole, puis un second : un trait les relie.')
      : mode === 'draw' ? 'Dessinez au doigt sur le schéma (choisissez la couleur et le type de trait).'
      : mode === 'erase' ? 'Passez le doigt sur un dessin, un trait ou un symbole pour l’effacer (Annuler pour revenir en arrière).'
      : 'Touchez un symbole de la palette pour l’ajouter. Appui long sur un symbole (l’anneau se complète) pour le déplacer ; toucher un symbole, un trait ou un dessin pour le modifier.';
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
      return `<g data-l="${l.id}" style="color:${coulOk(l.c)}"><line class="hit" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>
        ${on ? `<line class="lk-sel" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>` : ''}
        <line class="lk-w lk-w-${l.s}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>
        <line class="lk lk-${l.s}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/></g>`;
    }).join('');
  }
  // dessins à main levée : points [x0, y0, x1, y1…] en coordonnées du schéma
  const cheminDe = p => (p.length < 4 ? `M${p[0]} ${p[1]}l0.01 0` : 'M' + p[0] + ' ' + p[1] + 'L' + p.slice(2).join(' '));
  function renderTraits() {
    $('#soiec-traits').innerHTML = traits().map(t => {
      const on = sel && sel.t === 'tr' && sel.id === t.id;
      const dd = cheminDe(t.p);
      return `<g data-tr="${t.id}" style="color:${coulOk(t.c)}"><path class="hit" d="${dd}"/>
        ${on ? `<path class="lk-sel" d="${dd}"/>` : ''}<path class="lk-w lk-w-${t.s}" d="${dd}"/><path class="lk lk-${t.s} main" d="${dd}"/></g>`;
    }).join('');
  }
  // Photo de fond (JPEG réduit, gardée avec la fiche) : remplace le quadrillage
  function renderFond() {
    const f = d.schema.fond;
    $('#soiec-fond').innerHTML = f ? `<image href="${f}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid meet"/>` : '';
    $('#soiec-gridr').style.display = f ? 'none' : '';
    const del = $('#soiec-photo-del'); if (del) del.hidden = !f;
  }
  function photoFond(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1400 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      d.schema.fond = c.toDataURL('image/jpeg', 0.72);
      save(); renderFond();
    };
    img.onerror = () => { URL.revokeObjectURL(url); msg('Photo illisible : essayez une autre image.'); };
    img.src = url;
  }
  function renderSchema(gardePanneau) {
    renderFond();
    renderTraits();
    renderLinks();
    $('#soiec-nodes').innerHTML = d.schema.nodes.map(n => {
      const sy = SYMS[n.s] || SYMS.relais;
      const k = n.k || 1;
      const on = (sel && sel.t === 'n' && sel.id === n.id) || source === n.id;
      const lab = n.s === 'texte' ? '' : n.lab;
      return `<g data-n="${n.id}" transform="translate(${n.x} ${n.y})" style="color:${coulOk(n.c)}">
        <circle class="halo${on ? ' on' : ''}" r="${Math.max(14, Math.round(23 * k))}"/>
        ${n.s === 'texte' ? `<text class="g-lab big" y="6" style="font-size:${Math.round(16 * k)}px">${esc(n.lab || 'Texte')}</text>`
          : `<g class="glyph" transform="rotate(${n.r || 0}) scale(${k})">${sy[2]}</g>`}
        ${lab ? `<text class="g-lab" y="${Math.round(20 * k + 12)}">${esc(lab)}</text>` : ''}</g>`;
    }).join('');
    if (!gardePanneau) renderSel();
    majOutils();
  }
  // Encadré de réglages de l'élément sélectionné : replié par défaut en une icône (coin du schéma), déplié d'un toucher
  let panneauReplie = true;
  const ICO_REGL = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>';
  const ICO_REPLI = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  function renderSel() {
    const box = $('#soiec-sel');
    if (!sel) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.classList.toggle('replie', panneauReplie);
    const tog = `<button type="button" class="soiec-sel-tog" data-tog="1" aria-expanded="${!panneauReplie}" aria-label="${panneauReplie ? 'Afficher les réglages de l’élément' : 'Replier les réglages'}" title="${panneauReplie ? 'Réglages de l’élément' : 'Replier'}">${panneauReplie ? ICO_REGL : ICO_REPLI}</button>`;
    if (panneauReplie) { box.innerHTML = tog; return; }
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
        </div>${pastilles(coulOk(n.c), 'data-recoul')}${tog}`;
    } else {
      const l = sel.t === 'l' ? d.schema.links.find(x => x.id === sel.id) : traits().find(x => x.id === sel.id);
      if (!l) { sel = null; return renderSel(); }
      box.innerHTML = `<strong>${sel.t === 'l' ? 'Trait' : 'Dessin'}</strong><div class="soiec-sel-b">
        ${TRAITS.map(t => `<button type="button" class="soiec-btn" data-act="s-${t[0]}" aria-pressed="${l.s === t[0]}">${t[1]}</button>`).join('')}
        <button type="button" class="soiec-btn danger" data-act="del">Supprimer</button></div>${pastilles(coulOk(l.c), 'data-recoul')}${tog}`;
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
    const n = { id: 'n' + Date.now().toString(36) + k, s, x: 110 + (k % 7) * 65, y: 80 + (Math.floor(k / 7) % 5) * 70, r: 0, k: 1, lab: '', c: couleur };
    d.schema.nodes.push(n);
    sel = mode === 'select' ? { t: 'n', id: n.id } : null;
    save(); renderSchema();
    if (s === 'texte') { panneauReplie = false; renderSel(); }
    if (s === 'texte') setTimeout(() => { const i = $('#soiec-lab'); if (i) i.focus(); }, 50);
  }
  function relier(a, b) {
    if (a === b) return;
    if (d.schema.links.some(l => (l.a === a && l.b === b) || (l.a === b && l.b === a))) return;
    snap();
    d.schema.links.push({ id: 'l' + Date.now().toString(36) + d.schema.links.length, a, b, s: trait, c: couleur });
    save();
  }
  // Toucher du schéma : un toucher simple sélectionne (ou relie, en mode Relier) ; un appui long (~0,4 s)
  // sur un symbole le « prend » pour le déplacer. Un glissement sans appui long fait défiler la page.
  const APPUI_MS = 800;      // appui long pour déverrouiller un symbole (anneau qui se complète)
  let geste = null;        // { pid, x, y, cible, t, bouge }
  function cibleDe(target) {
    const gN = target.closest('[data-n]');
    if (gN) return { t: 'n', id: gN.dataset.n };
    const gL = target.closest('[data-l]');
    if (gL) return { t: 'l', id: gL.dataset.l };
    const gT = target.closest('[data-tr]');
    if (gT) return { t: 'tr', id: gT.dataset.tr };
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
  function svgBrut(ev) {
    const svg = $('#soiec-svg');
    const p = svg.createSVGPoint();
    p.x = ev.clientX; p.y = ev.clientY;
    const r = p.matrixTransform(svg.getScreenCTM().inverse());
    return [Math.round(Math.max(0, Math.min(W, r.x)) * 10) / 10, Math.round(Math.max(0, Math.min(H, r.y)) * 10) / 10];
  }
  // gomme : efface le dessin, le trait ou le symbole sous le doigt
  function gommer(ev) {
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const c = el && $('#soiec-svg').contains(el) ? cibleDe(el) : null;
    if (!c) return;
    if (!gomme.fait) snap();
    if (c.t === 'tr') d.schema.traits = traits().filter(t => t.id !== c.id);
    if (c.t === 'l') d.schema.links = d.schema.links.filter(l => l.id !== c.id);
    if (c.t === 'n') {
      d.schema.nodes = d.schema.nodes.filter(n => n.id !== c.id);
      d.schema.links = d.schema.links.filter(l => l.a !== c.id && l.b !== c.id);
    }
    gomme.fait = true;
    renderSchema();
  }
  // anneau de progression autour d'un symbole pendant l'appui long
  // L'anneau a la taille d'un doigt à l'écran (~44 px de rayon), quelle que soit la taille du symbole ou le zoom
  const ANNEAU_PX = 44;
  function anneau(id) {
    const ui = $('#soiec-ui');
    ui.innerHTML = '';
    if (!id) return;
    const n = node(id);
    if (!n) return;
    const k = $('#soiec-svg').getScreenCTM().a || 1;       // pixels écran par unité du schéma
    ui.innerHTML = `<g transform="translate(${n.x} ${n.y})"><circle class="anneau-fond" r="${(ANNEAU_PX / k).toFixed(1)}" style="stroke-width:${(7 / k).toFixed(2)}"/>
      <circle class="anneau" r="${(ANNEAU_PX / k).toFixed(1)}" pathLength="100" transform="rotate(-90)" style="stroke-width:${(5 / k).toFixed(2)};animation-duration:${APPUI_MS}ms"/></g>`;
  }
  function debutTrace(pid, ev) {
    sel = null; renderSel();
    trace = { pid, p: svgBrut(ev), el: null };
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('style', 'color:' + couleur);
    g.innerHTML = `<path class="lk lk-${trait} main" d="${cheminDe(trace.p)}"/>`;
    $('#soiec-traits').appendChild(g);
    trace.el = g.firstChild;
  }
  function debutGomme(pid, ev) { sel = null; renderSel(); gomme = { pid, fait: false }; gommer(ev); }
  // ---------- zoom (deux doigts, molette en plein écran ou Ctrl + molette) et déplacement de la vue
  let vue = { x: 0, y: 0, w: W, h: H };
  const doigts = new Map();     // pointeurs tactiles posés sur le schéma
  const ignores = new Set();    // doigt restant après un pincement : ignoré jusqu'à ce qu'il se lève
  let pince = null;
  function appliquerVue(v) {
    let w = Math.max(W / 5, Math.min(W, v.w));
    const h = w * H / W;
    let x = v.x, y = v.y;
    if (w >= W - 0.5) { w = W; x = 0; y = 0; }
    else { x = Math.max(-w * 0.25, Math.min(W - w * 0.75, x)); y = Math.max(-h * 0.25, Math.min(H - h * 0.75, y)); }
    vue = { x, y, w, h: w * H / W };
    $('#soiec-svg').setAttribute('viewBox', `${vue.x.toFixed(1)} ${vue.y.toFixed(1)} ${vue.w.toFixed(1)} ${vue.h.toFixed(1)}`);
    const z = $('#soiec-zoom0');
    z.hidden = vue.w >= W;
  }
  // place la vue de largeur w pour que le point u du schéma soit sous le point écran c
  function placerVue(w, u, c) {
    w = Math.max(W / 5, Math.min(W, w));
    const h = w * H / W, r = $('#soiec-svg').getBoundingClientRect();
    const k = Math.min(r.width / w, r.height / h);
    appliquerVue({ w, x: u.x - (c.x - r.left - (r.width - w * k) / 2) / k, y: u.y - (c.y - r.top - (r.height - h * k) / 2) / k });
  }
  function versSchema(cx, cy) {
    const svg = $('#soiec-svg'), p = svg.createSVGPoint();
    p.x = cx; p.y = cy;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  }
  function debutPince() {
    // un second doigt annule le geste en cours du premier
    if (geste) { clearTimeout(geste.t); geste = null; }
    anneau(null);
    if (trace) { if (trace.el && trace.el.parentNode) trace.el.parentNode.remove(); trace = null; }
    if (gomme) { if (gomme.fait) save(); gomme = null; }
    if (drag) { if (drag.moved) save(); drag = null; renderSchema(); }
    const [a, b] = [...doigts.values()];
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    pince = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, w0: vue.w, u: versSchema(c.x, c.y) };
  }
  function suitePince() {
    const [a, b] = [...doigts.values()];
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const d1 = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    placerVue(pince.w0 * pince.d0 / d1, pince.u, c);
  }
  function onDown(ev) {
    if (ev.button) return;
    if (ev.pointerType !== 'mouse') {
      doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (doigts.size === 2) { ev.preventDefault(); debutPince(); return; }
      if (doigts.size > 2 || pince) return;
    }
    const cible = cibleDe(ev.target);
    const outil = mode === 'draw' || mode === 'erase';
    if (outil) { ev.preventDefault(); try { $('#soiec-svg').setPointerCapture(ev.pointerId); } catch (e) {} }
    // sur un symbole, dans tous les modes : appui long = déplacement
    if (cible && cible.t === 'n') {
      if (ev.pointerType === 'mouse' && mode === 'select') { ev.preventDefault(); prendre(ev.pointerId, cible.id, ev); return; }   // souris : glisser directement
      const pt = { clientX: ev.clientX, clientY: ev.clientY };
      geste = { pid: ev.pointerId, x: ev.clientX, y: ev.clientY, pt, cible, t: null, bouge: false };
      anneau(cible.id);
      geste.t = setTimeout(() => {
        if (!geste || geste.bouge) return;
        geste.t = null; anneau(null);
        prendre(geste.pid, cible.id, pt);
      }, APPUI_MS);
      return;
    }
    if (mode === 'draw') return debutTrace(ev.pointerId, ev);
    if (mode === 'erase') return debutGomme(ev.pointerId, ev);
    geste = { pid: ev.pointerId, x: ev.clientX, y: ev.clientY, cible, t: null, bouge: false };
  }
  function onMove(ev) {
    if (doigts.has(ev.pointerId)) doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pince) { if (doigts.size >= 2) { ev.preventDefault(); suitePince(); } return; }
    if (ignores.has(ev.pointerId)) return;
    if (trace && ev.pointerId === trace.pid) {
      ev.preventDefault();
      const [x, y] = svgBrut(ev);
      const n = trace.p.length;
      if (Math.hypot(x - trace.p[n - 2], y - trace.p[n - 1]) < 2.5) return;   // points trop proches : ignorés
      trace.p.push(x, y);
      trace.el.setAttribute('d', cheminDe(trace.p));
      return;
    }
    if (gomme && ev.pointerId === gomme.pid) { ev.preventDefault(); gommer(ev); return; }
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
      geste.bouge = true;                       // glissement : pas un appui long
      clearTimeout(geste.t); geste.t = null; anneau(null);
      // parti d'un symbole en mode Dessiner / Gommer : le glissement dessine ou gomme
      if (mode === 'draw') { debutTrace(geste.pid, geste.pt); geste = null; onMove(ev); }
      else if (mode === 'erase') { debutGomme(geste.pid, geste.pt); geste = null; onMove(ev); }
    }
  }
  function onUp(ev) {
    doigts.delete(ev.pointerId);
    if (pince) {
      if (doigts.size < 2) { pince = null; doigts.forEach((v, id) => ignores.add(id)); }
      return;
    }
    if (ignores.delete(ev.pointerId)) return;
    if (trace && ev.pointerId === trace.pid) {
      snap();
      traits().push({ id: 't' + Date.now().toString(36) + traits().length, s: trait, c: couleur, p: trace.p.slice(0, 4000) });
      trace = null; save(); renderSchema();
      return;
    }
    if (gomme && ev.pointerId === gomme.pid) {
      if (gomme.fait) save();
      gomme = null; majOutils();
      return;
    }
    if (drag && ev.pointerId === drag.pid) {
      if (drag.moved) save();
      drag = null; geste = null;
      renderSchema();
      return;
    }
    if (!geste || ev.pointerId !== geste.pid) return;
    clearTimeout(geste.t); anneau(null);
    const g = geste; geste = null;
    if (g.bouge || ev.type === 'pointercancel') return;
    if (mode === 'erase' && g.cible) { gomme = { pid: g.pid, fait: false }; gommer(g.pt); gomme = null; save(); return; }   // toucher bref en mode Gommer : efface le symbole
    if (mode === 'draw') return;
    toucher(g.cible);
  }
  function toucher(cible) {
    if (cible && cible.t === 'n') {
      if (mode === 'link') {
        if (!source) source = cible.id;
        else { relier(source, cible.id); source = null; }
      } else sel = (sel && sel.t === 'n' && sel.id === cible.id) ? null : { t: 'n', id: cible.id };
    } else if (cible && (cible.t === 'l' || cible.t === 'tr') && mode === 'select') {
      sel = { t: cible.t, id: cible.id };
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
    $('#soiec-fs').title = on ? 'Quitter le plein écran' : 'Plein écran';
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
  const FS_ON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  const FS_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && pleinEcran) basculerPleinEcran(false); });

  // Nouvelle couleur de l'élément sélectionné (symbole, trait ou dessin), sans le supprimer
  function recolorer(c) {
    couleur = coulOk(c);
    if (!sel) return renderSchema();
    const el = sel.t === 'n' ? node(sel.id) : (sel.t === 'l' ? d.schema.links : traits()).find(x => x.id === sel.id);
    if (!el) return renderSchema();
    snap(); el.c = couleur; save(); renderSchema();
  }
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
      const liste = sel.t === 'l' ? d.schema.links : traits();
      const l = liste.find(x => x.id === sel.id);
      if (!l) { sel = null; return renderSchema(); }
      if (act.startsWith('s-')) { l.s = act.slice(2); trait = l.s; }
      if (act === 'del') {
        if (sel.t === 'l') d.schema.links = d.schema.links.filter(x => x.id !== l.id);
        else d.schema.traits = traits().filter(x => x.id !== l.id);
        sel = null;
      }
    }
    save(); renderSchema();
  }

  // Image PNG du schéma (pour le PDF) : SVG autonome rendu dans un canevas
  function schemaPng() {
    return new Promise(resolve => {
      if (!d.schema.nodes.length && !traits().length && !d.schema.fond) return resolve('');
      const svg = $('#soiec-svg').cloneNode(true);
      svg.querySelectorAll('.halo, .hit, .lk-sel, #soiec-ui').forEach(e => e.remove());
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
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
          // avec une photo de fond : JPEG (bien plus léger qu'un PNG)
          resolve((d.schema.fond ? c.toDataURL('image/jpeg', 0.85) : c.toDataURL('image/png')).split(',')[1] || '');
        } catch (e) { resolve(''); }
      };
      img.onerror = () => resolve('');
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    });
  }
  // Image PNG (base64) d'un petit SVG autonome : pictogrammes de la légende du PDF
  function svgEnPng(inner, vb, w, h) {
    return new Promise(resolve => {
      const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${h}"><style>${SVG_CSS}</style>${inner}</svg>`;
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/png').split(',')[1] || '');
        } catch (e) { resolve(''); }
      };
      img.onerror = () => resolve('');
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    });
  }
  // Légende du schéma pour le PDF : un pictogramme par symbole utilisé (avec ses légendes) et par type de trait
  async function legendeSchema() {
    const sch = d.schema, out = [];
    const parSym = new Map();
    sch.nodes.forEach(n => {
      if (n.s === 'texte' || !SYMS[n.s]) return;
      const e = parSym.get(n.s) || { n: 0, lab: new Set() };
      e.n++;
      if ((n.lab || '').trim()) e.lab.add(n.lab.trim());
      parSym.set(n.s, e);
    });
    for (const sy of SYM) {
      const e = parSym.get(sy[0]);
      if (!e) continue;
      const png = await svgEnPng(`<g class="glyph" style="color:${NOIR}">${sy[2]}</g>`, '-24 -22 48 44', 96, 88);
      const detail = [e.n > 1 ? e.n + ' sur le schéma' : '', [...e.lab].join(', ')].filter(Boolean).join(' · ');
      out.push({ nom: sy[1], detail, png });
    }
    for (const t of TRAITS) {
      const nl = sch.links.filter(l => l.s === t[0]).length, nt = traits().filter(x => x.s === t[0]).length;
      if (!nl && !nt) continue;
      const png = await svgEnPng(`<g style="color:${NOIR}"><line class="lk lk-${t[0]}" x1="-21" y1="0" x2="21" y2="0"/></g>`, '-24 -22 48 44', 96, 88);
      const detail = [nl ? nl + (nl > 1 ? ' liaisons' : ' liaison') : '', nt ? nt + (nt > 1 ? ' tracés à main levée' : ' tracé à main levée') : ''].filter(Boolean).join(' · ');
      out.push({ nom: t[1], detail, png });
    }
    return out.slice(0, 60);
  }
  // Écusson de la spécialité pour l'en-tête du PDF (gardé hors ligne par le service worker)
  async function ecussonB64() {
    try {
      const r = await fetch('assets/ecusson-132.png');
      const b = await r.blob();
      return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = () => res(''); fr.readAsDataURL(b); });
    } catch (e) { return ''; }
  }
  // Styles du dessin, repris dans l'image exportée (le CSS de la page n'y est pas)
  const SVG_CSS = `.glyph{fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
    .glyph .g-f{fill:currentColor}.glyph .g-t{fill:currentColor;stroke:none;font:700 11px Arial,sans-serif;text-anchor:middle}
    .g-lab{fill:currentColor;font:600 11px Arial,sans-serif;text-anchor:middle}.g-lab.big{font-weight:700}
    .lk{fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}.lk-tendue{stroke-width:4.5}.lk-pointille{stroke-dasharray:7 6}
    .lk-w{fill:none;stroke:#fff;stroke-width:5.6;stroke-linecap:round;stroke-linejoin:round}.lk-w-tendue{stroke-width:8}`;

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
      fiche: await (async () => {
        const [png, legende, ecusson] = await Promise.all([schemaPng(), legendeSchema(), ecussonB64()]);
        return Object.assign(fiche(png), { legende, ecusson });
      })(),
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
    done.unshift({ titre: item.titre, nom: r.nom || '', id: r.id || '', at: new Date().toISOString() });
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
      if (el.id === 'soiec-photo-in' || el.id === 'soiec-photo-in2') { const f = el.files && el.files[0]; el.value = ''; if (f) photoFond(f); return; }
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
      if (b.id === 'soiec-zoom0') return appliquerVue({ x: 0, y: 0, w: W });
      if (b.closest('#soiec-mode')) { mode = mode === b.dataset.v ? 'select' : b.dataset.v; source = null; if (mode !== 'select') sel = null; return renderSchema(); }
      if (b.dataset.coul) { couleur = coulOk(b.dataset.coul); return majOutils(); }
      if (b.dataset.recoul) return recolorer(b.dataset.recoul);
      if (b.closest('#soiec-trait')) { trait = b.dataset.v; return majOutils(); }
      if (b.dataset.s) return ajouterSymbole(b.dataset.s);
      if (b.dataset.tog) { panneauReplie = !panneauReplie; return renderSel(); }
      if (b.dataset.act) return selAction(b.dataset.act);
      if (b.id === 'soiec-photo') return $('#soiec-photo-in').click();
      if (b.id === 'soiec-photo-gal') return $('#soiec-photo-in2').click();
      if (b.id === 'soiec-photo-del') { if (confirm('Retirer la photo de fond ?')) { delete d.schema.fond; save(); renderFond(); } return; }
      if (b.id === 'soiec-undo') return annulerRetablir(-1);
      if (b.id === 'soiec-redo') return annulerRetablir(1);
      if (b.id === 'soiec-clear') { if ((d.schema.nodes.length || traits().length) && confirm('Effacer tout le schéma ?')) { snap(); d.schema = { nodes: [], links: [], traits: [], n: 0, fond: d.schema.fond }; sel = null; save(); renderSchema(); } return; }
      if (b.id === 'soiec-send') return envoyer();
      if (b.id === 'soiec-new') {
        if (!confirm('Commencer une nouvelle fiche ? La saisie en cours sera effacée.')) return;
        d = nouvelle(); undo.length = 0; redo.length = 0; sel = null; source = null; saveNow(); msg('', ''); $('#soiec-dl').innerHTML = '';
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
    svg.addEventListener('touchmove', e => { if (drag || trace || gomme || pince || e.touches.length > 1 || mode === 'draw' || mode === 'erase') e.preventDefault(); }, { passive: false });
    svg.addEventListener('touchstart', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    svg.addEventListener('wheel', e => {
      if (!(pleinEcran || e.ctrlKey)) return;          // hors plein écran, la molette fait défiler la page (Ctrl + molette zoome)
      e.preventDefault();
      placerVue(vue.w * Math.exp(e.deltaY * 0.0015), versSchema(e.clientX, e.clientY), { x: e.clientX, y: e.clientY });
    }, { passive: false });
    $('#soiec-fs').innerHTML = FS_ON;
    window.addEventListener('pagehide', saveNow);
  }

  // ---------------------------------------------------------------- dictée vocale
  // Bouton micro dans chaque champ texte : reconnaissance vocale du navigateur (Chrome, Safari), en français.
  // Le texte dicté s'ajoute à la fin du champ ; masqué si le navigateur ne la propose pas.
  const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  const MIC = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  let dictee = null;     // { rec, el, btn }
  function equiperDictee(host) {
    if (!Reco) return;
    $$('textarea, input[type="text"]', host).forEach(el => {
      if (el.closest('.soiec-dic')) return;
      const w = document.createElement('span');
      w.className = 'soiec-dic' + (el.tagName === 'TEXTAREA' ? ' soiec-dic-zone' : '');
      el.parentNode.insertBefore(w, el);
      w.appendChild(el);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'soiec-mic'; b.innerHTML = MIC;
      b.title = 'Dicter'; b.setAttribute('aria-label', 'Dicter le texte');
      b.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); basculerDictee(el, b); });
      w.appendChild(b);
    });
  }
  function messageDictee(el, t) {
    const w = el.closest('.soiec-dic');
    let m = w.nextElementSibling && w.nextElementSibling.classList.contains('soiec-dic-msg') ? w.nextElementSibling : null;
    if (!t) { if (m) m.remove(); return; }
    if (!m) { m = document.createElement('span'); m.className = 'soiec-dic-msg'; w.after(m); }
    m.textContent = t;
    clearTimeout(m._t); m._t = setTimeout(() => m.remove(), 5000);
  }
  function arreterDictee() {
    if (!dictee) return;
    const x = dictee; dictee = null;
    x.btn.classList.remove('on'); x.btn.setAttribute('aria-label', 'Dicter le texte');
    try { x.rec.stop(); } catch (e) {}
  }
  function basculerDictee(el, btn) {
    if (dictee && dictee.el === el) return arreterDictee();
    arreterDictee();
    let rec;
    try { rec = new Reco(); } catch (e) { return messageDictee(el, 'Dictée vocale indisponible sur cet appareil.'); }
    rec.lang = 'fr-FR'; rec.interimResults = true; rec.continuous = true;
    const base = el.value && !/\s$/.test(el.value) ? el.value + ' ' : el.value;
    rec.onresult = e => {
      let fin = '', enCours = '';
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += t; else enCours += t;
      }
      let txt = (fin + enCours).replace(/\s+/g, ' ').trimStart();
      if (!base.trim() || /[.!?…]\s*$/.test(base)) txt = txt.charAt(0).toUpperCase() + txt.slice(1);   // majuscule en début de champ ou de phrase
      el.value = (base + txt).slice(0, el.maxLength > 0 ? el.maxLength : 100000);
      el.dispatchEvent(new Event('input', { bubbles: true }));    // brouillon enregistré comme une frappe
    };
    rec.onerror = e => {
      const t = { 'not-allowed': 'Autorisez l’accès au micro pour dicter.', 'service-not-allowed': 'Autorisez l’accès au micro pour dicter.',
        network: 'La dictée vocale demande le réseau.', 'audio-capture': 'Aucun micro disponible.' }[e.error];
      if (t) messageDictee(el, t);
    };
    rec.onend = () => { if (dictee && dictee.rec === rec) arreterDictee(); };
    try { rec.start(); } catch (e) { return messageDictee(el, 'Dictée vocale impossible pour l’instant.'); }
    dictee = { rec, el, btn };
    btn.classList.add('on'); btn.setAttribute('aria-label', 'Arrêter la dictée');
    messageDictee(el, 'Parlez… touchez à nouveau le micro pour arrêter.');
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
  window.SMPM_SOIEC = { open, flush, close: () => { arreterDictee(); if (pleinEcran) basculerPleinEcran(false); } };
})();
