// Points d'intérêt (POI) : base partagée de points GPS (backend/Poi.gs : poi_list, poi_save, poi_delete, poi_photo).
// - Consultation : tous les membres, selon le cloisonnement des secteurs fait par le serveur
//   (ex. #SPELEO seul : personnels ISS ; #SPELEO + #NORD : tout le monde).
// - Création : chef d'unité et au-delà ; modification et suppression : chef de section, CTD, administrateur.
//   (droits renvoyés par le serveur, à défaut ceux d'app.js : canPoiCreate / canPoiEdit)
// - Points liés (liens libres et réciproques, ex. sommet ↔ parking ↔ accès) : réglés par ceux qui créent/modifient.
// - Points éphémères (PRM, victime…) : créés par tous, visibles de tous, effacés au bout de 24 h (réglage serveur).
// - Liste et carte gardées sur l'appareil (hors ligne) ; photos mises en cache une fois consultées.
(() => {
  'use strict';

  const KEY = 'smpm_poi';
  const KEY_FILTRES = 'smpm_poi_filtres';
  const KEY_OUTBOX = 'smpm_poi_outbox';      // points créés hors ligne, envoyés au retour du réseau
  const PHOTO_CACHE = 'smpm84-poi';          // gardé par sw.js lors des mises à jour
  const VAUCLUSE = [44.0, 5.15];
  const STALE = 30000;                       // liste rechargée à l'ouverture si plus vieille que 30 s

  const $ = sel => document.querySelector(sel);
  const store = {
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
    getJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  };
  const app = () => window.SMPM_APP;
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  const F0 = () => ({ q: '', secteurs: [], caracs: [], groupe: '', regrouper: true, tri: 'distance', vue: 'carte' });
  // tri par défaut : les plus proches (filtres enregistrés avant ce changement : tri remis à « distance » une fois)
  const filtresGardes = () => {
    const g = store.getJSON(KEY_FILTRES) || {};
    if (!g.triV2) { g.tri = 'distance'; g.triV2 = true; }
    return g;
  };
  const S = {
    data: null, loadedAt: 0, loading: false, pos: null,
    f: Object.assign(F0(), filtresGardes(), { vue: 'carte' }),   // la carte s'affiche à chaque ouverture
    posT: 0,
    edit: null,                              // point en cours de modification (null = création)
    ajouts: [],                              // fichiers ajoutés dans le formulaire : { nom, mime, data: 'data:…', taille }
    suppr: [],                               // indices des fichiers existants à retirer
  };

  function el(tag, attrs, ...children) {
    const n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(k => {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    children.flat().forEach(c => { if (c !== null && c !== undefined && c !== false) n.append(c); });
    return n;
  }

  // ---------- coordonnées ----------
  // « 44.123456, 5.123456 » -> [lat, lng] ; accepte la virgule décimale et le point-virgule
  function parseLatLng(v) {
    const m = /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*[;,\s]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*$/.exec(String(v || ''));
    if (!m) return null;
    const lat = Number(m[1].replace(',', '.')), lng = Number(m[2].replace(',', '.'));
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? [lat, lng] : null;
  }
  const fmtLL = (lat, lng) => `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
  function distanceKm(a, b) {
    const R = 6371, rad = x => x * Math.PI / 180;
    const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

  // ---------- noms similaires (avertissement à la création) ----------
  const MOTS_VIDES = new Set(['le', 'la', 'les', 'l', 'd', 'de', 'du', 'des', 'un', 'une', 'au', 'aux', 'a', 'et', 'en', 'sur', 'sous', 'par', 'pour', 'st', 'saint', 'sainte', 'ste']);
  const motsNom = n => fold(n).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !MOTS_VIDES.has(w));
  function leven(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // mots identiques, ou à une faute de frappe près (2 pour les mots longs)
  const motProche = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && leven(a, b) <= (Math.min(a.length, b.length) >= 8 ? 2 : 1));
  function similarite(n1, n2) {
    const a = motsNom(n1), b = motsNom(n2);
    if (!a.length || !b.length) return 0;
    const ja = a.join(' '), jb = b.join(' ');
    if (ja === jb) return 1;
    // un nom contenu dans l'autre (au moins deux mots, pour ne pas signaler tous les « Parking » pendant la frappe)
    if (Math.min(a.length, b.length) >= 2 && (ja.includes(jb) || jb.includes(ja))) return 0.9;
    const communs = a.filter(w => b.some(v => motProche(w, v))).length;
    const score = communs / (a.length + b.length - communs);
    return communs >= 1 && score >= 0.6 ? score : 0;
  }
  // points existants (et en attente d'envoi) dont le nom ressemble à « nom », du plus ressemblant au plus éloigné
  function nomsSimilaires(nom, sauf) {
    if (motsNom(nom).join('').length < 3) return [];
    const tous = ((S.data && S.data.points) || []).concat(outbox().map(e => Object.assign({ attente: true }, e.poi)));
    return tous.filter(p => p.id !== sauf || !sauf)
      .map(p => ({ p, s: similarite(nom, p.nom) }))
      .filter(x => x.s >= 0.6)
      .sort((x, y) => y.s - x.s)
      .slice(0, 3)
      .map(x => x.p);
  }
  const fmtKm = km => km < 1 ? `${Math.round(km * 1000)} m` : `${nf1.format(km)} km`;
  const fmtDate = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR'); };

  function locate() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('La géolocalisation n’est pas disponible sur cet appareil.'));
      navigator.geolocation.getCurrentPosition(
        p => resolve({ ll: [p.coords.latitude, p.coords.longitude], acc: p.coords.accuracy }),
        err => reject(new Error(err.code === 1
          ? 'Accès à la position refusé : autorisez la localisation pour cette application.'
          : 'Position introuvable pour l’instant. Réessayez à découvert.')),
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
    });
  }

  // ---------- droits ----------
  function droits() {
    const d = S.data && S.data.droits;
    const local = app().poiDroits ? app().poiDroits() : { creer: false, modifier: false, gerer: false };
    return d ? { creer: !!d.creer && local.creer, modifier: !!d.modifier && local.modifier, gerer: !!d.gerer && !!local.gerer } : local;
  }
  // Tout membre peut ajouter un point : création directe (chef d'unité et au-delà) ou proposition à valider
  const peutAjouter = () => !!(app().token && app().token());
  const propose = () => !droits().creer;
  // Point éphémère : son auteur peut le modifier ou le supprimer
  const peutModifier = p => droits().modifier || (!!p.ephemere && !!S.data && !!S.data.moi && p.cree_par === S.data.moi);
  // ---------- points éphémères (mode intervention) ----------
  const EPH_COUL = '#d62828';
  const EPH_ICO = { 'PRM': 'piste4x4', 'Victime': 'regroupement', 'PC': 'refuge', 'DZ / hélisurface': 'dz', 'Point de regroupement': 'rdv',
    'Danger': 'danger', 'Engin / véhicule': 'caserne', 'Autre': 'drapeau' };
  const ephTypes = () => (S.data && S.data.ephemere && S.data.ephemere.types) || Object.keys(EPH_ICO);
  const ephHeures = () => (S.data && S.data.ephemere && S.data.ephemere.heures) || 24;
  const expire = p => !!p.ephemere && !!p.expire_le && new Date(p.expire_le) <= new Date();
  const fmtHeure = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }); };
  const pointDe = id => ((S.data && S.data.points) || []).find(x => x.id === id && !expire(x));
  const tousGroupes = () => [...new Set(((S.data && S.data.points) || []).filter(p => !expire(p)).flatMap(p => p.groupes || []))]
    .sort((a, b) => a.localeCompare(b, 'fr'));
  const liensDe = p => (p.liens || []).map(pointDe).filter(Boolean);
  // ---------- icônes des types, couleurs des secteurs, épingles ----------
  // Icônes (traits 24×24) proposées pour les types de points ; la clé est enregistrée dans le classeur.
  const POI_ICONES = {
    parking: ['Parking', '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M10 17V7h3.2a3 3 0 0 1 0 6H10"/>'],
    lieudit: ['Lieu-dit', '<path d="M12 3v18"/><path d="M5 6h11l3 2.5-3 2.5H5z"/><path d="M19 13H9l-3 2.5L9 18h10z"/>'],
    acces: ['Accès / sentier', '<path d="M5 21c2-4 6-5 6-9s-3-5-2-9"/><path d="M15 21c-1-3 3-5 3-9s-2-4-1-7"/>'],
    rdv: ['Rendez-vous', '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M2.5 20c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5"/><path d="M14 14.6c3.2-.6 7 .8 7 5.4"/>'],
    helico: ['Hélicoptère', '<circle cx="12" cy="12" r="9"/><path d="M8.5 7.5v9M15.5 7.5v9M8.5 12h7"/>'],
    cadenas: ['Cadenas / barrière', '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/>'],
    eau: ["Point d'eau", '<path d="M12 3s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z"/>'],
    grotte: ['Grotte / cavité', '<path d="M2 20h20"/><path d="M4 20c0-8 3.6-13 8-13s8 5 8 13"/><path d="M9 20c0-3.5 1.3-6 3-6s3 2.5 3 6"/>'],
    sommet: ['Sommet', '<path d="M2 20l7-12 4 6 2.5-3.5L22 20z"/>'],
    refuge: ['Refuge / bâtiment', '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>'],
    cascade: ['Cascade / canyon', '<path d="M4 4h16"/><path d="M7 4v9M12 4v12M17 4v9"/><path d="M3 19c2 0 2-1.5 4.5-1.5S10 19 12 19s2.5-1.5 4.5-1.5S19 19 21 19"/>'],
    danger: ['Danger', '<path d="M12 3l10 18H2z"/><path d="M12 10v5"/><path d="M12 18h.01"/>'],
    antenne: ['Réseau / antenne', '<path d="M12 10v11"/><circle cx="12" cy="8" r="1.6"/><path d="M8.5 4.5a5 5 0 0 0 0 7M15.5 4.5a5 5 0 0 1 0 7M5.5 2a9 9 0 0 0 0 12M18.5 2a9 9 0 0 1 0 12"/>'],
    cle: ['Clé', '<circle cx="8" cy="8" r="4.5"/><path d="M11.2 11.2L20 20M16 16l2.5-2.5M18.5 18.5L21 16"/>'],
    foret: ['Forêt / arbre', '<path d="M12 3l6 9h-3l4 6H5l4-6H6z"/><path d="M12 18v3"/>'],
    pont: ['Pont / passerelle', '<path d="M2 15h20"/><path d="M3 15c3-6 15-6 18 0"/><path d="M8 15v5M16 15v5"/>'],
    drapeau: ['Repère', '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>'],
    etoile: ['Autre', '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'],
    // --- catalogue élargi (les clés doivent exister aussi dans POI.ICONES de Poi.gs) ---
    canyon: ['Canyon', '<path d="M3 3v18M21 3v18"/><path d="M3 8c3 0 3 3 6 3M21 6c-3 0-3 4-6 4"/><path d="M8 21c0-3 2-4 4-4s4 1 4 4"/><path d="M11 12v3M13 11v4"/>'],
    escalade: ['Escalade / falaise', '<path d="M4 21L9 3h6l5 18z"/><circle cx="12.5" cy="8" r="1.4"/><path d="M12.5 9.5L11 13l2.5 2M11 13l-2 1M13.5 11l2-1.5"/>'],
    viaferrata: ['Via ferrata', '<path d="M5 3v18"/><path d="M5 6h6M5 11h6M5 16h6"/><path d="M11 4v14"/><path d="M14 4c4 3 4 13 0 16"/>'],
    parapente: ['Parapente', '<path d="M3 8c4-5 14-5 18 0"/><path d="M5 7.5l7 9 7-9"/><path d="M12 16.5v2"/><circle cx="12" cy="20" r="1.3"/>'],
    rando: ['Randonnée', '<circle cx="12" cy="4.5" r="1.8"/><path d="M12 7l-1.5 6 3 2.5V21M10.5 13L8 21M12 9l3 2"/><path d="M17 8v13"/>'],
    vtt: ['VTT', '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l2 7h-6M14 6h2"/>'],
    ski: ['Ski', '<circle cx="15" cy="4.5" r="1.7"/><path d="M3 18l18 3M13 8l-3 4 3 3-2 4M13 8l3 3h3"/>'],
    raquettes: ['Raquettes', '<ellipse cx="8" cy="10" rx="3.5" ry="6"/><ellipse cx="16" cy="14" rx="3.5" ry="6"/><path d="M8 6v8M16 10v8"/>'],
    lac: ['Lac', '<path d="M3 13c0-4 4-7 9-7s9 3 9 7-4 6-9 6-9-2-9-6z"/><path d="M7 12c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1"/>'],
    riviere: ['Rivière', '<path d="M3 6c3 0 3 2 6 2s3-2 6-2 3 2 6 2"/><path d="M3 12c3 0 3 2 6 2s3-2 6-2 3 2 6 2"/><path d="M3 18c3 0 3 2 6 2s3-2 6-2 3 2 6 2"/>'],
    gue: ['Gué', '<path d="M3 15c3 0 3 2 6 2s3-2 6-2 3 2 6 2"/><circle cx="7" cy="11" r="1.5"/><circle cx="12" cy="10" r="1.5"/><circle cx="17" cy="11" r="1.5"/>'],
    source: ['Source', '<path d="M12 4s4 4.5 4 7.5a4 4 0 0 1-8 0C8 8.5 12 4 12 4z"/><path d="M4 20h16"/><path d="M7 17c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1"/>'],
    eboulis: ['Éboulis / chutes de pierres', '<path d="M3 20L14 4"/><circle cx="15" cy="12" r="2"/><circle cx="19" cy="17" r="1.6"/><circle cx="11" cy="17" r="1.4"/><path d="M3 20h18"/>'],
    col: ['Col', '<path d="M2 19l6-10 4 5 4-5 6 10z"/><path d="M12 14v-3"/><path d="M12 11h3l-1 1.5 1 1.5h-3"/>'],
    gorge: ['Gorge', '<path d="M3 3c2 6 2 12 0 18M21 3c-2 6-2 12 0 18"/><path d="M9 3c1 6 1 12 0 18M15 3c-1 6-1 12 0 18"/>'],
    citerne: ['Citerne DFCI', '<rect x="3" y="8" width="18" height="10" rx="5"/><path d="M8 18v3M16 18v3"/><path d="M12 5v3"/><path d="M8 13h8"/>'],
    dz: ['DZ / hélisurface', '<path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/><path d="M9 9v6M15 9v6M9 12h6"/>'],
    pma: ['PMA / poste médical', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 8v8M8 12h8"/>'],
    regroupement: ['Point de regroupement victimes', '<path d="M12 3l9 16H3z"/><path d="M12 10v4M10 12h4"/>'],
    caserne: ['Caserne / CIS', '<path d="M3 21V9l9-5 9 5v12"/><path d="M8 21v-6h8v6"/><path d="M12 7v3"/>'],
    hopital: ['Hôpital', '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 7v6M9 10h6"/><path d="M9 21v-4h6v4"/>'],
    portail: ['Portail', '<path d="M3 21V5M21 21V5"/><path d="M3 8h18M3 13h18M8 8v5M13 8v5M18 8v5"/>'],
    piste4x4: ['Piste 4×4', '<rect x="3" y="9" width="18" height="7" rx="2"/><path d="M6 9l2-4h8l2 4"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="16.5" cy="17.5" r="2"/>'],
    retournement: ['Aire de retournement', '<path d="M7 20V9a5 5 0 0 1 10 0v4"/><path d="M14 10l3 3 3-3"/>'],
    hydrant: ['Poteau incendie', '<path d="M8 21h8M9 21V9h6v12"/><path d="M8 9a4 4 0 0 1 8 0"/><path d="M6 13h3M15 13h3"/>'],
    chapelle: ['Chapelle', '<path d="M12 2v4M10 4h4"/><path d="M5 21V11l7-5 7 5v10"/><path d="M10 21v-4a2 2 0 0 1 4 0v4"/>'],
    ruine: ['Ruine', '<path d="M3 21h18"/><path d="M5 21V10l3-2v3l3-3v13"/><path d="M15 21v-7l4-2v9"/>'],
    relais: ['Relais radio', '<path d="M12 9l-5 12M12 9l5 12M9 16h6"/><circle cx="12" cy="7" r="1.5"/><path d="M8 4a6 6 0 0 0 0 6M16 4a6 6 0 0 1 0 6"/>'],
    zoneblanche: ['Zone blanche (pas de réseau)', '<path d="M4 20h2v-3H4zM9 20h2v-6H9zM14 20h2v-9h-2zM19 20h2V8h-2z"/><path d="M3 3l18 18"/>'],
    camera: ['Point de vue', '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'],
  };
  const icoSvg = (key, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(POI_ICONES[key] || POI_ICONES.etoile)[1]}</svg>`;
  const caracIcone = c => ((S.data && S.data.listes && S.data.listes.icones) || {})[c] || EPH_ICO[c] || 'etoile';
  const secteurCouleur = code => { const d = secteurDef(code); return (d && d.couleur) || '#5d6b7a'; };
  // Secteurs d'un point dans l'ordre de la liste (géographiques d'abord, tels que rangés par l'administrateur)
  function secteursOrdonnes(codes) {
    const ordre = ((S.data && S.data.listes && S.data.listes.secteurs) || []).map(s => s.code);
    return codes.slice().sort((a, b) => (ordre.indexOf(a) < 0 ? 99 : ordre.indexOf(a)) - (ordre.indexOf(b) < 0 ? 99 : ordre.indexOf(b)));
  }
  // Épingle : une bande verticale par secteur (1 secteur = couleur pleine, 2 = moitié/moitié, 3 = tiers…),
  // pastille blanche au centre avec l'icône du premier type du point.
  let pinSeq = 0;
  function pinSvg(couleurs, icone, size = 34) {
    const id = 'pc' + (++pinSeq);
    const cols = couleurs.length ? couleurs.slice(0, 4) : ['#5d6b7a'];
    const w = 32 / cols.length;
    const bands = cols.map((c, i) => `<rect x="${i * w}" y="0" width="${w + 0.2}" height="44" fill="${c}"/>`).join('');
    const shape = 'M16 1C8 1 2 7 2 15c0 10.5 14 27 14 27s14-16.5 14-27C30 7 24 1 16 1z';
    const ico = (POI_ICONES[icone] || POI_ICONES.etoile)[1];
    return `<svg viewBox="0 0 32 44" width="${size * 32 / 44}" height="${size}" aria-hidden="true">
      <defs><clipPath id="${id}"><path d="${shape}"/></clipPath></defs>
      <g clip-path="url(#${id})">${bands}</g>
      <path d="${shape}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="1.5"/>
      <circle cx="16" cy="15" r="9.5" fill="#fff"/>
      <g transform="translate(9.4 8.4) scale(.55)" fill="none" stroke="#1d2733" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${ico}</g>
    </svg>`;
  }
  function pinPoint(p) {
    if (p.ephemere) return pinSvg([EPH_COUL], EPH_ICO[p.caracs[0]] || 'drapeau');
    return pinSvg(secteursOrdonnes(p.secteurs).map(secteurCouleur), p.caracs.length ? caracIcone(p.caracs[0]) : 'drapeau');
  }

  const secteurDef = code => ((S.data && S.data.listes && S.data.listes.secteurs) || []).find(s => s.code === code);
  const secteurLib = code => { const d = secteurDef(code); return d ? d.libelle : code; };

  // ---------- chargement ----------
  // Liste gardée sur l'appareil dès l'ouverture de l'application (comme le formulaire d'intervention) :
  // consultable hors ligne même si la rubrique n'a jamais été ouverte.
  function prefetch() {
    if (!S.data) S.data = store.getJSON(KEY);
    if (!navigator.onLine || Date.now() - S.loadedAt < STALE) return Promise.resolve();
    return load(true);
  }

  function open() {
    if (!S.data) S.data = store.getJSON(KEY);
    renderNavPref();
    renderPending();
    flush();
    showForm(false);
    buildFilters();
    if (S.data) render();
    if (!S.loading && Date.now() - S.loadedAt > STALE) load();
    if (S.f.tri === 'distance') majPosition();
  }

  // Tri « les plus proches » : position relevée à l'ouverture (rafraîchie au bout de 2 min) ; en attendant, tri par nom
  let posEnCours = false;
  async function majPosition() {
    if (posEnCours || (S.pos && Date.now() - S.posT < 120000)) return;
    posEnCours = true;
    if (!S.pos) setState('Recherche de votre position pour trier les points les plus proches…');
    try {
      S.pos = (await locate()).ll; S.posT = Date.now();
      if (!S.loading) setState('');
      render();
    } catch (err) {
      if (!S.pos) { setState(err.message + ' Points triés par nom.', true); S.f.tri = 'nom'; $('#poi-tri').value = 'nom'; render(); }
    } finally { posEnCours = false; }
  }

  // silent : chargement en arrière-plan (démarrage, synchronisation) — aucun message si la rubrique est fermée
  async function load(silent) {
    if (S.loading) return;
    const quiet = silent === true && $('#tab-poi').hidden;
    S.loading = true;
    if (!quiet) setState(S.data ? 'Mise à jour…' : 'Chargement des points d’intérêt…');
    try {
      const res = await app().api('poi_list', { token: app().token() });
      S.data = { points: res.points || [], listes: res.listes || { caracs: [], secteurs: [] }, droits: res.droits || null,
        moi: res.moi || '', ephemere: res.ephemere || null, maj: res.maj || new Date().toISOString() };
      S.loadedAt = Date.now();
      save();
      if (!quiet || !$('#tab-poi').hidden) setState('');
      buildFilters();
      render();
    } catch (err) {
      if (app().AUTH_ERRORS.includes(err.message)) return app().logout();
      if (quiet && $('#tab-poi').hidden) return;          // nouvel essai à la prochaine synchronisation
      const d = S.data;
      const maj = d && d.maj ? new Date(d.maj).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '';
      setState(err instanceof app().NetworkError
        ? (d ? `${app().netLabel()} : points du ${maj}.` : app().netLabel() + ' : points indisponibles sur cet appareil. Ouvrez la rubrique une fois avec du réseau pour la garder hors ligne.')
        : err.message === 'Action inconnue' ? 'Les points d’intérêt ne sont pas encore activés sur le serveur (Poi.gs).' : err.message, !d);
    } finally { S.loading = false; }
  }
  function save() { store.set(KEY, JSON.stringify(S.data)); }

  function setState(msg, isError) {
    const p = $('#poi-state');
    p.textContent = msg || '';
    p.classList.toggle('error', !!isError);
  }

  // ---------- filtres ----------
  function buildFilters() {
    const L = (S.data && S.data.listes) || { caracs: [], secteurs: [] };
    const points = (S.data && S.data.points) || [];
    // secteurs proposés : ceux présents dans les points visibles, dans l'ordre de la liste
    const presents = L.secteurs.filter(s => points.some(p => p.secteurs.includes(s.code))).map(s => s.code);
    S.f.secteurs = S.f.secteurs.filter(c => presents.includes(c));
    const paintSecteursN = () => {
      const n = S.f.secteurs.length;
      $('#poi-secteurs-n').textContent = n ? `(${n})` : '(tous)';
    };
    $('#poi-secteurs').replaceChildren(...presents.map(c => {
      const cb = el('input', { type: 'checkbox', value: c });
      cb.checked = S.f.secteurs.includes(c);
      cb.addEventListener('change', () => {
        S.f.secteurs = cb.checked ? [...S.f.secteurs, c] : S.f.secteurs.filter(x => x !== c);
        paintSecteursN();
        changed();
      });
      return el('label', { class: 'poi-check', title: secteurLib(c) }, cb,
        el('span', { html: `<i class="poi-dot" style="background:${secteurCouleur(c)}"></i>#${c}` }));
    }));
    $('#poi-secteurs-box').hidden = !presents.length;
    paintSecteursN();
    // Types : cases à cocher (plusieurs = l'un ou l'autre) ; seuls les types présents dans les points sont proposés
    if (!Array.isArray(S.f.caracs)) S.f.caracs = S.f.carac ? [S.f.carac] : [];
    delete S.f.carac;
    const typesPresents = L.caracs.filter(c => points.some(p => p.caracs.includes(c)));
    S.f.caracs = S.f.caracs.filter(c => typesPresents.includes(c));
    $('#poi-caracs').replaceChildren(...typesPresents.map(c => {
      const cb = el('input', { type: 'checkbox', value: c });
      cb.checked = S.f.caracs.includes(c);
      cb.addEventListener('change', () => {
        S.f.caracs = cb.checked ? [...S.f.caracs, c] : S.f.caracs.filter(x => x !== c);
        paintTypesN();
        changed();
      });
      const n = points.filter(p => p.caracs.includes(c)).length;
      return el('label', { class: 'poi-check' }, cb, el('span', { html: icoSvg(caracIcone(c), 16) }), el('span', { text: c }), el('small', { class: 'muted', text: String(n) }));
    }));
    $('#poi-types-box').hidden = !typesPresents.length;
    paintTypesN();
    // Groupes : ceux présents dans les points visibles
    const groupes = tousGroupes();
    if (S.f.groupe && !groupes.includes(S.f.groupe)) S.f.groupe = '';
    $('#poi-groupe').replaceChildren(el('option', { value: '', text: 'Tous les groupes' }),
      ...groupes.map(g => el('option', { value: g, text: `${g} (${points.filter(p => (p.groupes || []).includes(g) && !expire(p)).length})` })));
    $('#poi-groupe').value = S.f.groupe;
    $('#poi-groupe').hidden = !groupes.length;
    $('#poi-regrouper-l').hidden = !groupes.length;
    $('#poi-regrouper').checked = S.f.regrouper !== false;
    $('#poi-tri').value = S.f.tri;
    $('#poi-search').value = S.f.q;
    document.querySelectorAll('.poi-view [data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === S.f.vue)));
    $('#poi-add').hidden = !peutAjouter();
    $('#poi-add').textContent = propose() ? '＋ Proposer un point' : '＋ Nouveau point';
    $('#poi-add-eph').hidden = !app().token || !app().token();
    $('#poi-gerer').hidden = !droits().gerer;
  }

  function paintTypesN() {
    const n = S.f.caracs.length;
    $('#poi-types-n').textContent = n ? `(${n} coché${n > 1 ? 's' : ''})` : '(tous)';
  }

  function changed() {
    store.set(KEY_FILTRES, JSON.stringify(Object.assign({}, S.f, { q: '', triV2: true })));
    render();
  }

  function match(p) {
    const f = S.f;
    if (expire(p)) return false;
    // points éphémères : toujours affichés quels que soient les filtres de secteurs et de types (seule la recherche s'applique)
    if (!p.ephemere && f.secteurs.length && !f.secteurs.some(c => p.secteurs.includes(c))) return false;
    if (!p.ephemere && f.caracs.length && !f.caracs.some(c => p.caracs.includes(c))) return false;
    if (f.groupe && !(p.groupes || []).includes(f.groupe)) return false;
    const words = fold(f.q).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = fold([p.nom, (p.groupes || []).join(' '), p.commentaire, p.caracs.join(' '), p.secteurs.join(' '), p.secteurs.map(secteurLib).join(' '), p.cree_par].join(' '));
    return words.every(w => hay.includes(w));
  }

  function filtered() {
    const all = ((S.data && S.data.points) || []).filter(p => !expire(p));
    const byNom = (a, b) => a.nom.localeCompare(b.nom, 'fr');
    const tri = {
      nom: byNom,
      recent: (a, b) => String(b.cree_le).localeCompare(String(a.cree_le)) || byNom(a, b),
      distance: (a, b) => (S.pos ? distanceKm(S.pos, [a.lat, a.lng]) - distanceKm(S.pos, [b.lat, b.lng]) : byNom(a, b)),
    }[S.f.tri] || byNom;
    return all.filter(match).sort((a, b) => (b.peut_valider ? 1 : 0) - (a.peut_valider ? 1 : 0) || tri(a, b));
  }

  // ---------- liste ----------
  function render() {
    const all = ((S.data && S.data.points) || []).filter(p => !expire(p));
    const aValider = all.filter(p => p.peut_valider).length;
    if (aValider && !$('#poi-state').textContent) setState(`${aValider} proposition${aValider > 1 ? 's' : ''} de point à valider (en tête de liste).`);
    const list = filtered();
    const f = S.f;
    $('#poi-reset').hidden = !(f.q || f.secteurs.length || f.caracs.length || f.groupe);
    $('#poi-count').textContent = all.length ? `${list.length} / ${all.length}` : '';
    const empty = $('#poi-empty');
    empty.hidden = list.length > 0 || !S.data;
    empty.textContent = all.length ? 'Aucun point ne correspond à ces critères.'
      : (droits().creer ? 'Aucun point pour le moment. Ajoutez le premier avec « ＋ Nouveau point ».' : 'Aucun point pour le moment.');
    const carte = f.vue === 'carte';
    $('#poi-list').hidden = carte;
    $('#poi-map').hidden = !carte;
    if (!carte) { $('#poi-map-note').textContent = ''; $('#poi-legend').hidden = true; }
    $('#poi-list').replaceChildren(...(carte ? [] : listeGroupee(list)));
    if (carte) renderMap(list);
  }

  // Liste regroupée : les points d'un groupe sont rangés sous un titre repliable (un point de plusieurs groupes
  // apparaît dans chacun) ; les points sans groupe restent à leur place. Ordre : celui du tri, au premier point du groupe.
  function listeGroupee(list) {
    if (S.f.regrouper === false || S.f.groupe || !list.some(p => (p.groupes || []).length)) return list.map(card);
    const out = [], faits = new Set();
    const nGroupes = new Set(list.flatMap(p => p.groupes || [])).size;
    list.forEach(p => {
      const gs = p.groupes || [];
      if (!gs.length || p.peut_valider) { out.push(card(p)); return; }
      gs.forEach(g => {
        if (faits.has(g)) return;
        faits.add(g);
        const membres = list.filter(x => (x.groupes || []).includes(g));
        const d = el('details', { class: 'poi-grp' },
          el('summary', {}, el('strong', { text: g }), el('span', { class: 'muted small', text: ` · ${membres.length} point${membres.length > 1 ? 's' : ''}` }),
            el('button', { type: 'button', class: 'link small poi-grp-carte', text: 'Carte', onclick: e => { e.preventDefault(); S.f.groupe = g; S.f.vue = 'carte'; buildFilters(); changed(); setView('carte'); } })),
          el('ul', { class: 'ann-list' }, ...membres.map(card)));
        d.open = nGroupes === 1;   // un seul groupe trouvé : ouvert d'emblée
        out.push(el('li', { class: 'poi-grp-li' }, d));
      });
    });
    return out;
  }

  const ICONS = {
    route: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg>',
    map: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
    photo: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    trace: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="5" r="2.2"/><path d="M8.2 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.8"/></svg>',
  };

  // ---------- itinéraire : choix de l'application de navigation ----------
  // Une application web ne peut pas savoir quelles applications sont installées : on propose celles qui existent
  // pour le système du téléphone. Plans : iPhone/iPad seulement. Roole et les autres GPS : Android, par le lien « geo: »
  // qui ouvre le sélecteur du téléphone (Roole n'a pas de lien direct public).
  // Iphigénie et Avenza Maps n'ont pas de lien « naviguer vers » : on leur transmet le point comme repère.
  // Iphigénie : lien d'import « gpxs:// » vers le back-end (doGet ?gpx=1 → fichier GPX), sans fichier sur le téléphone.
  // Avenza : partage d'un fichier (GPX, ou CSV sur Android où Chrome refuse de partager un .gpx).
  // En dernier recours (hors ligne pour Iphigénie, partage impossible) : partage ou téléchargement du GPX.
  // Applications choisies par l'utilisateur (Mon profil › Applications de navigation), gardées sur l'appareil.
  // KEY_NAV : ancien choix unique (« Mémoriser mon choix »), repris une fois comme premier choix.
  const KEY_NAV = 'smpm_poi_nav';
  const KEY_NAVS = 'smpm_poi_navs';
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(navigator.userAgent);
  const NAV_APPS = [
    { id: 'plans', nom: 'Plans (Apple)', ok: isIOS, url: (la, lo) => `https://maps.apple.com/?daddr=${la},${lo}&dirflg=d` },
    { id: 'waze', nom: 'Waze', ok: true, url: (la, lo) => `https://waze.com/ul?ll=${la},${lo}&navigate=yes` },
    { id: 'gmaps', nom: 'Google Maps', ok: true, url: (la, lo) => `https://www.google.com/maps/dir/?api=1&destination=${la},${lo}&travelmode=driving` },
    { id: 'geo', nom: 'Roole ou autre GPS du téléphone', ok: isAndroid, url: (la, lo, nom) => `geo:${la},${lo}?q=${la},${lo}(${encodeURIComponent(nom || 'Point')})` },
    { id: 'iphigenie', nom: 'Iphigénie (repère)', ok: true, gpx: true, lien: true },
    { id: 'avenza', nom: 'Avenza Maps (repère)', ok: true, gpx: true, csv: true },
    { id: 'globexplorus', nom: 'GlobeXplorus (repère)', ok: true, gpx: true },
  ];
  const navApps = () => NAV_APPS.filter(a => a.ok);
  // Liste des applications choisies (dans l'ordre de NAV_APPS) ; null si aucun choix n'a encore été fait
  function navChoix() {
    let ids = store.getJSON(KEY_NAVS);
    if (!Array.isArray(ids)) {
      const old = store.getJSON(KEY_NAV);
      if (!old) return null;
      ids = [old];
      store.set(KEY_NAVS, JSON.stringify(ids)); store.del(KEY_NAV);
    }
    const sel = navApps().filter(a => ids.includes(a.id));
    return sel.length ? sel : null;
  }
  function setNavChoix(ids) {
    store.set(KEY_NAVS, JSON.stringify(ids));
    renderNavPref(); renderNavProfil();
  }
  const routeUrl = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const xmlEsc = t => String(t == null ? '' : t).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  const safeName = nom => (nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'point');
  function csvFile(p) {
    const q = t => '"' + String(t == null ? '' : t).replace(/"/g, '""').replace(/[\r\n]+/g, ' ') + '"';
    const nom = (p.nom || 'Point').trim() || 'Point';
    const txt = 'name,description,latitude,longitude\r\n'
      + [q(nom), q(p.commentaire || ''), p.lat.toFixed(6), p.lng.toFixed(6)].join(',') + '\r\n';
    return new File([txt], safeName(nom) + '.csv', { type: 'text/csv' });
  }
  // Lien d'import Iphigénie : https:// remplacé par gpxs://, le fichier est fabriqué par le back-end
  function iphigenieUrl(p) {
    const api = (window.SMPM_CONFIG && window.SMPM_CONFIG.API_URL) || '';
    if (!/^https:\/\//.test(api)) return '';
    const qs = new URLSearchParams({ gpx: '1', lat: p.lat.toFixed(6), lon: p.lng.toFixed(6), nom: (p.nom || 'Point').slice(0, 80) });
    if (p.commentaire) qs.set('desc', p.commentaire.slice(0, 300));
    qs.set('fichier', safeName(p.nom || 'Point') + '.gpx');
    return api.replace(/^https:\/\//, 'gpxs://') + '?' + qs.toString();
  }
  function gpxFile(p) {
    const nom = (p.nom || 'Point').trim() || 'Point';
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<gpx version="1.1" creator="SMPM 84" xmlns="http://www.topografix.com/GPX/1/1">\n'
      + `  <wpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">\n`
      + `    <name>${xmlEsc(nom)}</name>\n`
      + (p.commentaire ? `    <desc>${xmlEsc(p.commentaire)}</desc>\n` : '')
      + '  </wpt>\n</gpx>\n';
    const fname = safeName(nom) + '.gpx';
    return new File([xml], fname, { type: 'application/gpx+xml' });
  }
  function navMsg(t) {
    const m = $('#poi-nav-msg');
    if (!m) return;
    m.textContent = t;
    clearTimeout(navMsg.t);
    navMsg.t = setTimeout(() => { m.textContent = ''; }, 15000);
  }
  // Partage du fichier (à appeler directement dans le clic : le partage exige un geste de l'utilisateur)
  function sendGpx(a, p) {
    const app = a.nom.replace(/ \(.*$/, '');
    if (a.lien && navigator.onLine) {
      const u = iphigenieUrl(p);
      if (u) {
        location.href = u;
        navMsg(`Ouverture de ${app} : le repère « ${p.nom} » arrive dans le groupe [import]. Si rien ne se passe, vérifiez que ${app} est installée.`);
        return;
      }
    }
    const canFiles = f => { try { return !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch (e) { return false; } };
    let f = gpxFile(p);
    if (!canFiles(f) && a.csv) { const c = csvFile(p); if (canFiles(c)) f = c; }
    const download = () => {
      f = gpxFile(p);
      const u = URL.createObjectURL(f);
      const link = el('a', { href: u, download: f.name });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
      navMsg(`Fichier « ${f.name} » téléchargé : ouvrez-le depuis la notification ou le dossier Téléchargements et choisissez ${app}.`);
    };
    if (!canFiles(f)) return download();
    navigator.share({ files: [f], title: p.nom })
      .then(() => navMsg(`Point envoyé. Dans ${app}, il apparaît parmi les repères importés.`))
      .catch(e => { if (!e || e.name !== 'AbortError') download(); });
  }
  function launchNav(a, p) {
    if (a.gpx) return sendGpx(a, p);
    const u = a.url(p.lat.toFixed(6), p.lng.toFixed(6), p.nom);
    if (u.startsWith('geo:')) location.href = u; else window.open(u, '_blank', 'noopener');
  }
  const closeNav = () => { const d = $('#poi-nav'); d.close ? d.close() : d.removeAttribute('open'); };
  const openNav = () => { const d = $('#poi-nav'); if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); };
  const navNote = () => (isIOS ? 'Roole n’est pas proposé sur iPhone : il ne peut pas être ouvert depuis une application web. '
    : isAndroid ? '« Roole ou autre GPS » ouvre le choix des applications de navigation installées sur le téléphone. ' : '')
    + 'Iphigénie, Avenza Maps et GlobeXplorus reçoivent le point comme repère : lancez ensuite la navigation vers ce repère depuis l’application.';
  function openRoute(p) {
    const sel = navChoix();
    if (!sel) return setupNav(p);
    if (sel.length === 1) return launchNav(sel[0], p);
    chooseNav(p, sel);
  }
  // Itinéraire calculé et dessiné dans l'application (itineraire.js) : tracé, étapes, profil altimétrique, suivi GPS
  function tracerVers(p) {
    const I = window.SMPM_ITIN;
    if (!I) return openRoute(p);
    fermerScan();
    if (M.map) M.map.closePopup();
    if (S.f.vue !== 'carte') setView('carte');
    I.vers({ nom: p.nom, lat: p.lat, lng: p.lng });
    $('#poi-map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // Choix de l'application parmi celles retenues par l'utilisateur
  function chooseNav(p, sel) {
    $('#poi-nav-title').textContent = `Itinéraire vers « ${p.nom} »`;
    $('#poi-nav-lead').textContent = 'Ouvrir avec :';
    $('#poi-nav-note').textContent = '';
    $('#poi-nav-list').replaceChildren(
      ...sel.map(a => el('button', { type: 'button', class: 'poi-nav-app', text: a.nom, onclick: () => { closeNav(); launchNav(a, p); } })),
      el('button', { type: 'button', class: 'link', text: 'Modifier mes applications', onclick: () => setupNav(p) }));
    $('#poi-nav-ok').hidden = true;
    openNav();
  }
  // Sélection (plusieurs possibles) des applications installées ; p présent : on enchaîne sur l'itinéraire
  function setupNav(p) {
    const cur = (navChoix() || []).map(a => a.id);
    $('#poi-nav-title').textContent = 'Mes applications de navigation';
    $('#poi-nav-lead').textContent = 'Cochez les applications installées sur ce téléphone : elles vous seront proposées à chaque itinéraire.';
    $('#poi-nav-note').textContent = navNote();
    $('#poi-nav-list').replaceChildren(...navApps().map(a => el('label', { class: 'ann-check poi-nav-check' },
      el('input', { type: 'checkbox', value: a.id, checked: cur.includes(a.id) }), ' ' + a.nom)));
    const ok = $('#poi-nav-ok');
    ok.hidden = false;
    ok.onclick = () => {
      const ids = [...$('#poi-nav-list').querySelectorAll('input:checked')].map(i => i.value);
      if (!ids.length) { $('#poi-nav-note').textContent = 'Cochez au moins une application.'; return; }
      setNavChoix(ids);
      closeNav();
      if (!p) return;
      const sel = navChoix();
      if (sel.length === 1) launchNav(sel[0], p); else chooseNav(p, sel);
    };
    openNav();
  }
  function renderNavPref() {
    const box = $('#poi-nav-pref');
    if (!box) return;
    const sel = navChoix();
    box.replaceChildren('Itinéraire : ', el('strong', { text: sel ? sel.map(a => a.nom.replace(/ \(.*$/, '')).join(', ') : 'applications à choisir' }), ' · ',
      el('button', { type: 'button', class: 'link', text: sel ? 'modifier' : 'choisir', onclick: () => setupNav(null) }));
  }
  // Encart « Applications de navigation » de Mon profil : enregistrement à chaque case cochée
  function renderNavProfil() {
    const box = $('#nav-apps-prof');
    if (!box) return;
    const cur = (navChoix() || []).map(a => a.id);
    box.replaceChildren(...navApps().map(a => el('label', { class: 'ann-check poi-nav-check' },
      el('input', { type: 'checkbox', value: a.id, checked: cur.includes(a.id), onchange: () => {
        store.set(KEY_NAVS, JSON.stringify([...box.querySelectorAll('input:checked')].map(i => i.value)));
        renderNavPref();
        $('#nav-apps-status').textContent = navChoix() ? 'Enregistré sur cet appareil.' : 'Aucune application : le choix vous sera demandé au prochain itinéraire.';
      } }), ' ' + a.nom)));
    $('#nav-apps-note').textContent = navNote();
  }
  renderNavProfil();

  // enFiche : carte affichée dans la fenêtre « fiche » (les actions qui mènent ailleurs la ferment d'abord)
  function card(p, enFiche) {
    const ff = fn => enFiche ? (...a) => { fermerFiche(); fn(...a); } : fn;
    const dist = S.pos ? distanceKm(S.pos, [p.lat, p.lng]) : null;
    const photoBox = el('div', { class: 'poi-photo-box' });
    const nf = fichiersDe(p).length;
    const btnPhoto = nf
      ? el('button', { type: 'button', class: 'ann-btn poi-btn-files', 'aria-label': `Photos et fichiers de ${p.nom} (${nf})`, title: `Photos et fichiers (${nf})`, html: ICONS.photo + (nf > 1 ? `<b class="poi-nb">${nf}</b>` : ''),
        onclick: e => togglePhoto(p, photoBox, e.currentTarget) })
      : el('span', { class: 'ann-btn is-off', 'aria-disabled': 'true', title: 'Pas de photo ni de fichier', 'aria-label': 'Pas de photo ni de fichier', html: ICONS.photo });
    const gps = fmtLL(p.lat, p.lng);
    const auteur = [p.cree_par ? `Ajouté par ${p.cree_par}` : 'Ajouté', p.cree_le ? `le ${fmtDate(p.cree_le)}` : ''].filter(Boolean).join(' ');
    const modif = p.modifie_le ? ` · modifié${p.modifie_par ? ' par ' + p.modifie_par : ''} le ${fmtDate(p.modifie_le)}` : '';
    const li = el('li', { class: 'ann-card poi-card', 'data-id': enFiche ? null : p.id },
      el('div', { class: 'ann-head' },
        el('p', { class: 'ann-name poi-name' }, el('span', { class: 'poi-pin-mini', html: pinPoint(p) }), el('strong', { text: p.nom })),
        dist !== null ? el('span', { class: 'ann-fct', text: fmtKm(dist) }) : null),
      el('ul', { class: 'chips poi-tags' }, ...secteursOrdonnes(p.secteurs).map(c => el('li', { class: 'poi-tag', style: `background:${secteurCouleur(c)}`, text: '#' + c, title: secteurLib(c) + (secteurDef(c) && secteurDef(c).reserve ? ` (réservé ${secteurDef(c).reserve})` : '') }))),
      p.propose ? el('div', { class: 'poi-prop' },
        el('p', { class: 'poi-prop-badge', text: p.peut_valider ? 'Proposition à valider' : 'Proposition en attente de validation' }),
        p.peut_valider ? el('div', { class: 'poi-prop-btns' },
          el('button', { type: 'button', class: 'pill poi-add', text: 'Valider', onclick: ff(e => valider(p, true, e.currentTarget)) }),
          el('button', { type: 'button', class: 'pill', text: 'Refuser', onclick: ff(e => valider(p, false, e.currentTarget)) })) : null) : null,
      p.ephemere ? el('p', { class: 'poi-eph-badge', text: `Point éphémère · disparaît ${fmtHeure(p.expire_le)}` }) : null,
      p.caracs.length ? el('ul', { class: 'chips ann-chips poi-types' }, ...p.caracs.map(c => el('li', { html: icoSvg(caracIcone(c), 14) }, c))) : null,
      (p.groupes || []).length ? el('div', { class: 'poi-liens' }, el('span', { class: 'muted small', text: 'Groupes : ' }),
        ...p.groupes.map(g => el('button', { type: 'button', class: 'poi-lien poi-grp-chip', text: g, title: 'Afficher ce groupe',
          onclick: ff(() => { S.f.groupe = g; buildFilters(); changed(); }) }))) : null,
      liensDe(p).length ? el('div', { class: 'poi-liens' }, el('span', { class: 'muted small', text: 'Points liés : ' }),
        ...liensDe(p).map(q => el('button', { type: 'button', class: 'poi-lien', html: `<span class="poi-pin-mini">${pinPoint(q)}</span>`, title: 'Voir la fiche', onclick: () => enFiche ? ouvrirFiche(q) : voirLie(q) }, q.nom))) : null,
      p.commentaire ? el('p', { class: 'poi-comment', text: p.commentaire }) : null,
      el('p', { class: 'ann-num poi-gps', text: gps }),
      photoBox,
      el('div', { class: 'ann-actions' },
        el('button', { type: 'button', class: 'ann-btn', title: 'Itinéraire (application GPS)', 'aria-label': `Itinéraire vers ${p.nom} dans une application GPS`, html: ICONS.route, onclick: ff(() => openRoute(p)) }),
        el('button', { type: 'button', class: 'ann-btn', title: 'Itinéraire sur la carte (tracé et profil)', 'aria-label': `Tracer l’itinéraire vers ${p.nom} sur la carte, avec le profil altimétrique`, html: ICONS.trace, onclick: ff(() => tracerVers(p)) }),
        el('button', { type: 'button', class: 'ann-btn', title: 'Voir sur la carte', 'aria-label': `Voir ${p.nom} sur la carte`, html: ICONS.map, onclick: ff(() => showOnMap(p)) }),
        el('button', { type: 'button', class: 'ann-btn', title: 'Copier les coordonnées', 'aria-label': `Copier les coordonnées de ${p.nom}`, html: ICONS.copy, onclick: e => copyGps(gps, e.currentTarget) }),
        btnPhoto),
      el('p', { class: 'poi-foot' },
        el('span', { class: 'muted small', text: auteur + modif }),
        peutModifier(p) ? el('button', { type: 'button', class: 'link', text: 'Modifier', onclick: ff(() => openForm(p)) }) : null));
    if (enFiche) { if (nf) togglePhoto(p, photoBox, btnPhoto); return li; }
    // En liste : toucher la carte (hors boutons, liens, photos) ouvre la fiche
    li.classList.add('poi-card-ouvrable');
    li.addEventListener('click', e => {
      if (e.target.closest('button, a, input, label, select, textarea, summary, img, .poi-photo-box')) return;
      if (String(window.getSelection ? window.getSelection() : '').trim()) return;
      ouvrirFiche(p);
    });
    return li;
  }
  // ---------- fiche d'un point (fenêtre) ----------
  function ouvrirFiche(p) {
    const d = $('#poi-fiche');
    $('#poi-fiche-corps').replaceChildren(card(p, true));
    if (!d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    d.scrollTop = 0;
  }
  function fermerFiche() {
    const d = $('#poi-fiche');
    if (!d.open) return;
    d.close ? d.close() : d.removeAttribute('open');
    $('#poi-fiche-corps').replaceChildren();
  }
  // Proposition d'un équipier : validation ou refus (administrateurs, CTD, chefs de section concernés)
  async function valider(p, ok, btn) {
    let motif = '';
    if (!ok) { motif = window.prompt(`Refuser la proposition « ${p.nom} » ? Motif (facultatif, transmis à l’auteur) :`, ''); if (motif === null) return; }
    else if (!confirm(`Valider « ${p.nom} » ? Il sera visible de tous les membres de ses secteurs.`)) return;
    btn.disabled = true;
    try {
      const res = await app().api('poi_valider', { token: app().token(), id: p.id, ok, motif });
      S.data.points = S.data.points.filter(x => x.id !== p.id).concat(ok && res.point ? [res.point] : []);
      save(); buildFilters(); render();
      setState(ok ? `Point « ${p.nom} » validé. L’auteur est prévenu.` : `Proposition « ${p.nom} » refusée. L’auteur est prévenu.`);
    } catch (e) {
      if (app().AUTH_ERRORS.includes(e.message)) return app().logout();
      setState(e instanceof app().NetworkError ? app().netLabel() + ' : validation impossible pour l’instant.' : e.message, true);
      btn.disabled = false;
    }
  }
  // Point lié : fiche affichée même si les filtres la masquaient
  function voirLie(q) {
    if (!filtered().some(x => x.id === q.id)) {
      S.f = Object.assign(F0(), { tri: S.f.tri, vue: S.f.vue });
      $('#poi-search').value = '';
      buildFilters(); changed();
    }
    if (S.f.vue === 'carte') showOnMap(q); else showInList(q);
  }

  async function copyGps(txt, btn) {
    try { await navigator.clipboard.writeText(txt); }
    catch (e) {
      const ta = el('textarea', { class: 'sr-copy' }); ta.value = txt; document.body.append(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) {} ta.remove();
    }
    const t = btn.title; btn.title = 'Copié'; btn.classList.add('is-done');
    setState(`Coordonnées copiées : ${txt}`);
    setTimeout(() => { btn.title = t; btn.classList.remove('is-done'); }, 1500);
  }

  // ---------- photos et fichiers (cache de l'appareil, puis serveur) ----------
  // fichiers d'un point ; ancienne liste gardée sur l'appareil : simple indicateur « photo »
  const fichiersDe = p => (p && p.fichiers) || (p && p.photo ? [{ n: 'photo.jpg', m: 'image/jpeg', t: 0 }] : []);
  const estImage = f => /^image\//.test(f.m || '');
  const fmtTaille = t => !t ? '' : t < 1024 * 1024 ? `${Math.max(1, Math.round(t / 1024))} Ko` : `${(t / 1048576).toFixed(1).replace('.', ',')} Mo`;
  // c=2 : écarte les copies faussées (même photo pour tous les numéros) gardées avant la correction du routeur
  const photoReq = (p, i) => new Request(`poi-photo/${encodeURIComponent(p.id)}/${i}?v=${encodeURIComponent(p.modifie_le || p.cree_le || '')}&c=3`);
  const cacheDuPoint = (r, id) => r.url.includes(`/poi-photo/${encodeURIComponent(id)}/`) || r.url.includes(`/poi-photo/${encodeURIComponent(id)}?`);
  let filePhotos = Promise.resolve();
  async function fichierBlob(p, i) {
    let cache = null;
    try { cache = await caches.open(PHOTO_CACHE); } catch (e) { cache = null; }
    if (cache) {
      const hit = await cache.match(photoReq(p, i));
      if (hit) return hit.blob();
    }
    // une demande à la fois : deux appels simultanés pouvaient recevoir la même réponse (même photo pour tous les numéros)
    const tour = filePhotos.then(() => app().api('poi_photo', { token: app().token(), id: p.id, n: i }));
    filePhotos = tour.catch(() => {});
    const res = await tour;
    const attendu = fichiersDe(p)[i];
    if (attendu && res.nom && attendu.n && res.nom !== attendu.n) throw new Error('Fichier reçu incorrect, réessayez');
    const bin = atob(res.data);
    const bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    const blob = new Blob([bytes], { type: res.mime || 'application/octet-stream' });
    if (cache) {
      try {
        // anciennes versions des fichiers de ce point retirées
        const v = photoReq(p, i).url.split('?')[1];
        (await cache.keys()).filter(r => cacheDuPoint(r, p.id) && !r.url.endsWith('?' + v)).forEach(r => cache.delete(r));
        await cache.put(photoReq(p, i), new Response(blob, { headers: { 'Content-Type': blob.type } }));
      } catch (e) {}
    }
    return blob;
  }
  const photoUrl = (p, i) => fichierBlob(p, i || 0).then(b => URL.createObjectURL(b));

  function erreurFichier(err) {
    if (app().AUTH_ERRORS.includes(err.message)) { app().logout(); return ''; }
    return err instanceof app().NetworkError ? app().netLabel() + ' : non disponible (jamais consulté sur cet appareil).' : err.message;
  }

  // Ouvre un document (PDF, GPX…) : nouvel onglet ; à défaut, téléchargement
  async function ouvrirFichier(p, i, btn) {
    const f = fichiersDe(p)[i];
    const lib = btn.textContent;
    btn.disabled = true; btn.textContent = 'Chargement…';
    try {
      const blob = await fichierBlob(p, i);
      const url = URL.createObjectURL(blob);
      const ouvrable = /^(application\/pdf|text\/plain|image\/)/.test(blob.type);
      if (!ouvrable || !window.open(url, '_blank')) {
        const a = el('a', { href: url, download: f.n }); document.body.append(a); a.click(); a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) { const m = erreurFichier(err); if (m) setState(m, true); }
    finally { btn.disabled = false; btn.textContent = lib; }
  }

  async function togglePhoto(p, box, btn) {
    if (box.firstChild) { box.replaceChildren(); btn.setAttribute('aria-expanded', 'false'); return; }
    btn.setAttribute('aria-expanded', 'true');
    const fichiers = fichiersDe(p);
    const imgs = el('div', { class: 'poi-gal' });
    const docs = el('ul', { class: 'poi-docs' });
    fichiers.forEach((f, i) => {
      if (estImage(f)) {
        const fig = el('figure', { class: 'poi-gal-item' }, el('span', { class: 'muted small', text: 'Chargement…' }));
        imgs.append(fig);
        photoUrl(p, i).then(url => {
          const img = el('img', { class: 'poi-photo', src: url, alt: `Photo ${i + 1} : ${p.nom}`, loading: 'lazy' });
          img.addEventListener('click', () => window.open(url, '_blank'));
          fig.replaceChildren(img);
        }).catch(err => { const m = erreurFichier(err); fig.replaceChildren(el('span', { class: 'muted small error', text: m || '' })); });
      } else {
        docs.append(el('li', {},
          el('button', { type: 'button', class: 'link poi-doc', text: f.n, onclick: e => ouvrirFichier(p, i, e.currentTarget) }),
          f.t ? el('span', { class: 'muted small', text: ' · ' + fmtTaille(f.t) }) : null));
      }
    });
    box.replaceChildren(...[imgs.firstChild ? imgs : null, docs.firstChild ? docs : null].filter(Boolean));
  }

  // ---------- carte ----------
  let leafletP = null, rotateP = null;
  function loadLeaflet() {
    return chargerLeaflet().then(chargerRotation);
  }
  function chargerLeaflet() {
    if (window.L) return Promise.resolve();
    if (leafletP) return leafletP;
    const base = './vendor/leaflet/';   // Leaflet embarqué (fonctionne hors ligne)
    leafletP = new Promise((resolve, reject) => {
      if (!document.querySelector('link[href$="leaflet.css"]')) {
        document.head.append(el('link', { rel: 'stylesheet', href: base + 'leaflet.css' }));
      }
      const js = el('script', { src: base + 'leaflet.js' });
      js.onload = () => (window.L ? resolve() : reject(new Error('Leaflet')));
      js.onerror = () => { leafletP = null; js.remove(); reject(new Error('Leaflet')); };
      document.head.append(js);
    });
    return leafletP;
  }
  // Extension leaflet-rotate (orientation de la carte) — facultative : sans elle, carte classique nord en haut.
  function chargerRotation() {
    if (window.L.Map.CompassBearing) return Promise.resolve();
    if (rotateP) return rotateP;
    rotateP = new Promise(resolve => {
      const js = el('script', { src: './vendor/leaflet-rotate/leaflet-rotate.js' });
      js.onload = () => resolve();
      js.onerror = () => { rotateP = null; js.remove(); resolve(); };
      document.head.append(js);
    });
    return rotateP;
  }

  // Bouton d'orientation, trois états (un appui passe au suivant) :
  //   nord   : nord verrouillé en haut (par défaut) — le pincement ne fait que zoomer, sans rotation parasite ;
  //   libre  : rotation à deux doigts (ou Maj + molette sur ordinateur) ;
  //   boussole : carte orientée selon la boussole du téléphone.
  function controleOrientation(L, map) {
    let mode = 'nord';
    const Ctl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const box = L.DomUtil.create('div', 'leaflet-bar poi-orient');
        const a = L.DomUtil.create('a', '', box);
        a.href = '#'; a.setAttribute('role', 'button');
        a.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 2l4 10h-8z" fill="#c62828"/><path d="M12 22l-4-10h8z" fill="#9e9e9e"/><text x="12" y="10.2" font-size="5" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="bold">N</text></svg>'
          + '<span class="poi-orient-cad" aria-hidden="true"><svg viewBox="0 0 12 12" width="11" height="11"><rect x="2" y="5.2" width="8" height="5.8" rx="1.2" fill="#37474f"/><path d="M4 5.2V3.8a2 2 0 0 1 4 0v1.4" fill="none" stroke="#37474f" stroke-width="1.4"/></svg></span>';
        const fleche = a.firstChild;
        const maj = () => {
          const b = map.getBearing ? map.getBearing() : 0;
          fleche.style.transform = `rotate(${-b}deg)`;
          box.classList.toggle('actif', mode === 'boussole');
          box.classList.toggle('libre', mode === 'libre');
          box.classList.toggle('verrou', mode === 'nord');
          a.title = mode === 'nord' ? 'Nord verrouillé en haut — toucher pour pouvoir tourner la carte à deux doigts'
            : mode === 'libre' ? 'Rotation libre à deux doigts — toucher pour orienter selon la boussole'
            : 'Carte orientée selon la boussole — toucher pour verrouiller le nord en haut';
          a.setAttribute('aria-label', a.title);
        };
        const passer = m => {
          mode = m;
          if (m === 'libre') { map.touchRotate.enable(); map.shiftKeyRotate.enable(); }
          else { map.touchRotate.disable(); map.shiftKeyRotate.disable(); }
          if (m !== 'boussole') map.compassBearing.disable();
          if (m === 'nord') map.setBearing(0);
          maj();
        };
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.on(a, 'click', async e => {
          L.DomEvent.preventDefault(e);
          if (mode === 'nord') { passer('libre'); return; }
          if (mode === 'boussole') { passer('nord'); return; }
          // libre → boussole (si disponible, sinon retour au nord verrouillé)
          const DOE = window.DeviceOrientationEvent;
          if (!DOE) { alerte('Boussole indisponible sur cet appareil. Nord verrouillé en haut.'); passer('nord'); return; }
          if (typeof DOE.requestPermission === 'function') {   // iPhone : autorisation explicite
            try { if (await DOE.requestPermission() !== 'granted') { alerte('Accès à la boussole refusé. Nord verrouillé en haut.'); passer('nord'); return; } }
            catch (_) { alerte('Accès à la boussole refusé. Nord verrouillé en haut.'); passer('nord'); return; }
          }
          map.touchRotate.disable(); map.shiftKeyRotate.disable();
          map.compassBearing.enable();
          if (!map.compassBearing.enabled()) { alerte('Boussole indisponible sur cet appareil. Nord verrouillé en haut.'); passer('nord'); return; }
          mode = 'boussole';
          maj();
        });
        map.on('rotate', maj);
        passer('nord');
        return box;
      },
    });
    const alerte = msg => L.popup({ closeButton: true }).setLatLng(map.getCenter()).setContent(msg).openOn(map);
    new Ctl().addTo(map);
  }

  function makeMap(L, box, center, zoom, orientable) {
    const rot = !!(orientable && L.Map.CompassBearing);
    const opts = { center, zoom, zoomControl: true };
    // Nord verrouillé au départ : rotation désactivée tant que l'utilisateur ne la débloque pas (bouton d'orientation)
    if (rot) Object.assign(opts, { rotate: true, touchRotate: false, shiftKeyRotate: false, rotateControl: false, bearing: 0 });
    const map = L.map(box, opts);
    window.SMPM_FONDS.ajouter(L, map);
    L.control.scale({ imperial: false }).addTo(map);
    if (rot) {
      controleOrientation(L, map);
      // leaflet-rotate ne reprojette pas les tracés (cercles, zones) pendant une rotation : pendant un pincement
      // avec rotation ils glissaient par rapport au fond de carte. On les redessine à chaque rotation (une fois par image).
      let raf = 0;
      map.on('rotate', () => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (map._animatingZoom) return;
          map.eachLayer(l => { if (l instanceof L.Renderer && l._map && typeof l._reset === 'function') l._reset(); });
        });
      });
    }
    return map;
  }

  const M = { map: null, group: null, me: null, focus: null, traces: null, liste: [], scan: null, scanRes: [], scanFocus: null };

  // ---------- coordonnées scannées (photo ou texte collé, coord-scan.js) ----------
  const scanPoint = (r, i) => ({ id: 'scan-' + i, nom: `Coordonnées scannées ${i + 1}`, lat: r.lat, lng: r.lng, commentaire: r.texte, caracs: [], secteurs: [] });
  function dessinerScan() {
    if (!M.map) return;
    const L = window.L;
    if (!M.scan) M.scan = L.featureGroup().addTo(M.map);
    M.scan.clearLayers();
    M.scanRes.forEach((r, i) => {
      const icon = L.divIcon({ className: 'poi-scan-pin', html: `<span>${i + 1}</span>`, iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] });
      const m = L.marker([r.lat, r.lng], { icon, title: `Coordonnées scannées ${i + 1}`, zIndexOffset: 1000 });
      m.scanIdx = i;
      m.bindPopup(() => scanActions(r, i, true));
      m.addTo(M.scan);
    });
  }
  function scanActions(r, i, carte) {
    const p = scanPoint(r, i);
    const gps = fmtLL(r.lat, r.lng);
    return el('div', { class: 'poi-pop' },
      el('strong', { text: `${i + 1}. ${gps}` }),
      el('div', { class: 'small muted', text: `Lu : « ${r.texte} » (${r.format})` }),
      el('div', { class: 'small poi-scan-acts' },
        carte ? null : el('button', { type: 'button', class: 'link', text: 'Voir sur la carte', onclick: () => voirScan(i) }),
        el('button', { type: 'button', class: 'link', text: 'Itinéraire sur la carte', onclick: () => tracerVers(p) }),
        el('button', { type: 'button', class: 'link', text: 'Appli GPS', onclick: () => openRoute(p) }),
        el('button', { type: 'button', class: 'link', text: 'Copier', onclick: e => copyGps(gps, e.currentTarget) }),
        peutAjouter() ? el('button', { type: 'button', class: 'link', text: propose() ? 'Proposer un point ici' : 'Nouveau point ici', onclick: () => {
          fermerScan(); if (M.map) M.map.closePopup(); if (plein()) pleinEcran(false);
          openForm(null);
          $('#poi-f-gps').value = gps;
          $('#poi-f-gps').dispatchEvent(new Event('input'));
        } }) : null,
        carte ? el('button', { type: 'button', class: 'link danger', text: 'Effacer les repères', onclick: () => { M.scanRes = []; dessinerScan(); } }) : null));
  }
  function voirScan(i) {
    fermerScan();
    M.scanFocus = i;
    if (S.f.vue === 'carte' && M.map) { dessinerScan(); render(); } else setView('carte');
    $('#poi-map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function ouvrirScan() {
    $('#poi-scan-etat').textContent = '';
    $('#poi-scan-res').replaceChildren();
    const d = $('#poi-scan');
    d.showModal ? d.showModal() : d.setAttribute('open', '');
  }
  function fermerScan() { const d = $('#poi-scan'); d.close ? d.close() : d.removeAttribute('open'); }
  function afficherScan(res, source) {
    const etat = $('#poi-scan-etat');
    M.scanRes = res;
    if (M.map) dessinerScan();
    if (!res.length) {
      etat.textContent = source === 'photo'
        ? 'Aucune coordonnée reconnue dans la photo. Recadrez au plus près du texte, bien à plat et éclairé, ou corrigez le texte lu ci-dessous puis « Chercher ».'
        : 'Aucune coordonnée reconnue. Formats attendus : 44°10,25\' N 5°16,70\' E ou 44°10\'15" N 5°16\'42" E.';
      $('#poi-scan-res').replaceChildren();
      return;
    }
    etat.textContent = `${res.length} coordonnée${res.length > 1 ? 's' : ''} trouvée${res.length > 1 ? 's' : ''}. Vérifiez-les avant de vous en servir.`;
    $('#poi-scan-res').replaceChildren(...res.map((r, i) => el('li', {}, scanActions(r, i, false))));
    if (res.length > 1) $('#poi-scan-res').append(el('li', {}, el('button', { type: 'button', class: 'pill', text: 'Tout voir sur la carte', onclick: () => {
      fermerScan(); M.scanFocus = null; setView('carte');
      setTimeout(() => { if (M.map && M.scan && M.scan.getLayers().length) M.map.fitBounds(M.scan.getBounds(), { padding: [40, 40], maxZoom: 15 }); }, 400);
    } })));
  }
  async function scanPhoto(fichier) {
    const etat = $('#poi-scan-etat');
    const txt = $('#poi-scan-texte');
    $('#poi-scan-res').replaceChildren();
    etat.textContent = 'Préparation de la lecture…';
    try {
      const texte = await window.SMPM_COORD.lireImage(fichier, m => {
        if (m.status === 'recognizing text') etat.textContent = `Lecture du texte… ${Math.round(m.progress * 100)} %`;
        else if (/load|initializ/.test(m.status)) etat.textContent = 'Chargement du module de lecture (la première fois, quelques Mo)…';
      });
      txt.value = texte.trim();
      afficherScan(window.SMPM_COORD.analyser(texte), 'photo');
    } catch (e) {
      etat.textContent = (e && e.message) || 'La lecture a échoué.';
    }
  }

  // ---------- traces GPX (fichiers .gpx joints aux points) ----------
  // Dessinées sur la carte quand la barre d'échelle indique l'échelle réglée (écran de gestion) ou moins ;
  // fichiers téléchargés à la demande pour les points à l'écran, puis gardés sur l'appareil (hors ligne).
  const estGpx = f => /\.gpx$/i.test(f.n || '') || /gpx/i.test(f.m || '');
  const gpxEch = () => { const v = S.data && S.data.listes && S.data.listes.gpxEchelle; return v === undefined || v === null ? 2000 : Number(v); };
  const TRACES = new Map();                      // clé id/n/version → [[lat, lng], …][] (segments)
  function lireGpx(txt) {
    const doc = new DOMParser().parseFromString(txt, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Fichier GPX illisible');
    const segs = [];
    const prendre = (parents, tag) => Array.from(doc.getElementsByTagName(parents)).forEach(seg => {
      const pts = Array.from(seg.getElementsByTagName(tag)).map(p => [Number(p.getAttribute('lat')), Number(p.getAttribute('lon'))]).filter(ll => isFinite(ll[0]) && isFinite(ll[1]));
      if (pts.length > 1) segs.push(pts);
    });
    prendre('trkseg', 'trkpt');
    prendre('rte', 'rtept');
    const nomEl = doc.querySelector('trk > name, rte > name, metadata > name');
    const wpt = doc.getElementsByTagName('wpt')[0];
    return { segs, nom: nomEl ? nomEl.textContent.trim() : '', wpt: wpt ? [Number(wpt.getAttribute('lat')), Number(wpt.getAttribute('lon'))] : null };
  }
  async function traceDe(p, i) {
    const k = `${p.id}/${i}/${p.modifie_le || p.cree_le || ''}`;
    if (TRACES.has(k)) return TRACES.get(k);
    const blob = await fichierBlob(p, i);
    const segs = lireGpx(await blob.text()).segs;
    TRACES.set(k, segs);
    return segs;
  }
  let tracesGen = 0;
  async function majTraces() {
    if (!M.map || !M.traces) return;
    const g = ++tracesGen;
    const ech = gpxEch();
    const avec = M.liste.filter(p => fichiersDe(p).some(estGpx));
    if (!avec.length) { M.traces.clearLayers(); return; }
    if (ech > 0 && metresParBarre() > ech) { M.traces.clearLayers(); M.tracesNote = `Traces GPX masquées à cette échelle : zoomez (≤ ${fmtM(ech)}) pour les voir.`; noteCarte(); return; }
    M.tracesNote = '';
    const vue = M.map.getBounds().pad(0.5);
    const dessin = [];
    let manquantes = 0;
    for (const p of avec) {
      const proche = vue.contains([p.lat, p.lng]);
      for (const [i, f] of fichiersDe(p).entries()) {
        if (!estGpx(f)) continue;
        const k = `${p.id}/${i}/${p.modifie_le || p.cree_le || ''}`;
        if (!proche && !TRACES.has(k)) continue;
        try {
          const segs = await traceDe(p, i);
          if (g !== tracesGen) return;
          if (segs.length) dessin.push({ p, segs });
        } catch (e) { manquantes++; }
      }
    }
    if (g !== tracesGen) return;
    const L = window.L;
    M.traces.clearLayers();
    dessin.forEach(({ p, segs }) => {
      const coul = secteurCouleur(secteursOrdonnes(p.secteurs)[0]);
      L.polyline(segs, { color: '#fff', weight: 7, opacity: 0.8, interactive: false }).addTo(M.traces);
      L.polyline(segs, { color: coul, weight: 4, opacity: 0.95 })
        .bindPopup(el('div', { class: 'poi-pop' }, el('strong', { text: p.nom }), el('div', { class: 'small', text: 'Trace GPX' }),
          el('div', { class: 'poi-pop-btns' }, el('button', { type: 'button', class: 'pill poi-pop-ok', text: 'Consulter', onclick: () => ouvrirFiche(p) }))))
        .addTo(M.traces);
    });
    if (manquantes) M.tracesNote = `${manquantes} trace${manquantes > 1 ? 's' : ''} GPX non disponible${manquantes > 1 ? 's' : ''} (${navigator.onLine ? 'erreur de chargement' : 'jamais ouverte sur cet appareil'}).`;
    noteCarte();
  }
  function noteCarte() {
    const note = $('#poi-map-note');
    if (!note || note.dataset.fixe) return;
    note.textContent = [M.secNote, M.tracesNote].filter(Boolean).join(' ');
  }
  // Points secondaires : leurs types sont tous « secondaires » (écran de gestion) ; ils n'apparaissent sur la carte
  // qu'à partir de l'échelle réglée, même pendant une recherche ou un filtre (ils restent dans la liste).
  const listesSec = () => (S.data && S.data.listes && S.data.listes.secondaires) || {};
  // Échelle d'un type secondaire en mètres : valeur de la barre d'échelle (≈ 100 px à l'écran) à partir de
  // laquelle il apparaît. Un point apparaît dès qu'un de ses types est visible (le moins restrictif l'emporte).
  const ECHELLES = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
  const echType = c => { const v = listesSec()[c]; return v === true ? 1000 : Number(v) || 0; };
  const echPoint = p => (p.caracs.length && p.caracs.every(c => echType(c) > 0)) ? Math.max(...p.caracs.map(echType)) : 0;
  const estSecondaire = p => echPoint(p) > 0;
  const metresParBarre = () => {
    const c = M.map.getCenter(), z = M.map.getZoom();
    return 156543.03 * Math.cos(c.lat * Math.PI / 180) / Math.pow(2, z) * 100;
  };
  const fmtM = m => m >= 1000 ? `${(m / 1000).toLocaleString('fr-FR')} km` : `${m} m`;
  function majSecondaires() {
    if (!M.map || !M.group) return;
    const ech = metresParBarre();
    let caches = 0;
    M.group.eachLayer(l => {
      if (!l.poiSec) return;
      const voir = ech <= l.poiEch;
      const el2 = l.getElement && l.getElement();
      if (el2) el2.style.display = voir ? '' : 'none';
      if (!voir) caches++;
    });
    M.secNote = caches ? `${caches} point${caches > 1 ? 's' : ''} secondaire${caches > 1 ? 's' : ''} masqué${caches > 1 ? 's' : ''} à cette échelle : zoomez pour ${caches > 1 ? 'les' : 'le'} voir.` : '';
    noteCarte();
  }
  async function renderMap(list) {
    const note = $('#poi-map-note');
    try { await loadLeaflet(); }
    catch (e) {
      note.textContent = navigator.onLine ? 'La carte n’a pas pu être chargée.' : 'Hors ligne : la carte n’est pas disponible.';
      return;
    }
    const L = window.L;
    if (!M.map) {
      M.map = makeMap(L, $('#poi-map'), VAUCLUSE, 9, true);
      M.traces = L.featureGroup().addTo(M.map);
      M.liens = L.featureGroup().addTo(M.map);
      M.group = L.featureGroup().addTo(M.map);
      let tt;
      M.map.on('zoomend moveend', () => { majSecondaires(); clearTimeout(tt); tt = setTimeout(majTraces, 250); });
      // Clic droit (ou appui long) sur la carte : itinéraire jusqu'à cet endroit ou depuis cet endroit (itineraire.js) ;
      // en plein écran, également nouveau point à cet endroit (selon les droits)
      M.map.on('contextmenu', e => {
        const I = window.SMPM_ITIN;
        const creer = plein() && peutAjouter();
        const eph = !!app().token();
        const ll = [e.latlng.lat, e.latlng.lng];
        const ici = { nom: fmtLL(ll[0], ll[1]), lat: ll[0], lng: ll[1] };
        L.popup({ closeButton: true }).setLatLng(e.latlng).setContent(el('div', { class: 'poi-pop' },
          el('div', { class: 'small', text: fmtLL(ll[0], ll[1]) }),
          I ? el('button', { type: 'button', class: 'pill', text: 'Itinéraire jusqu’ici', onclick: () => I.vers(ici) }) : null,
          I ? el('button', { type: 'button', class: 'pill', text: 'Partir d’ici', onclick: () => I.partirDe(ici) }) : null,
          eph ? el('button', { type: 'button', class: 'pill poi-eph-btn', text: '＋ Point éphémère ici', onclick: () => {
            M.map.closePopup();
            pleinEcran(false);
            openForm(null, true);
            $('#poi-f-gps').value = fmtLL(ll[0], ll[1]);
            $('#poi-f-gps').dispatchEvent(new Event('input'));
          } }) : null,
          creer ? el('button', { type: 'button', class: 'pill poi-add', text: propose() ? '＋ Proposer un point ici' : '＋ Nouveau point ici', onclick: () => {
            M.map.closePopup();
            pleinEcran(false);
            openForm(null);
            $('#poi-f-gps').value = fmtLL(ll[0], ll[1]);
            $('#poi-f-gps').dispatchEvent(new Event('input'));
          } }) : null)).openOn(M.map);
      });
      M.group.on('layeradd', majSecondaires);
      // Plein écran (ordinateur surtout) : la carte occupe toute la fenêtre, Échap pour sortir
      const Fs = L.Control.extend({
        options: { position: 'topleft' },
        onAdd: () => {
          const b = el('button', { type: 'button', class: 'poi-locate poi-fs-btn', title: 'Plein écran', 'aria-label': 'Carte en plein écran', html: FS_ICO });
          L.DomEvent.disableClickPropagation(b);
          b.addEventListener('click', () => pleinEcran(!document.body.classList.contains('poi-plein')));
          return b;
        },
      });
      M.map.addControl(new Fs());
      const Aide = L.Control.extend({
        options: { position: 'bottomright' },
        onAdd: () => {
          const d = el('div', { id: 'poi-fs-aide', class: 'poi-fs-aide', hidden: true });
          const dr = droits();
          d.textContent = [`Clic droit (ou appui long) : itinéraire${dr.creer ? ', nouveau point' : ''}`, dr.modifier ? 'Faire glisser une épingle : la déplacer' : ''].filter(Boolean).join(' · ');
          return d;
        },
      });
      M.map.addControl(new Aide());
      const Me = L.Control.extend({
        options: { position: 'topleft' },
        onAdd: () => {
          const b = el('button', { type: 'button', class: 'poi-locate', title: 'Ma position', 'aria-label': 'Afficher ma position', text: '◎' });
          L.DomEvent.disableClickPropagation(b);
          b.addEventListener('click', showMe);
          return b;
        },
      });
      M.map.addControl(new Me());
      // Itinéraire sur la carte (itineraire.js) : bouton, panneau, tracé
      // Partage de position des agents (partage-pos.js) : bouton, pastilles des agents
      if (window.SMPM_PARTAGE) window.SMPM_PARTAGE.attacher(L, M.map);
      if (window.SMPM_ITIN) window.SMPM_ITIN.attacher(L, M.map, { locate, plein: pleinEcran, estPlein: plein, points: () => (S.data && S.data.points) || [] });
    }
    M.group.clearLayers();
    M.liens.clearLayers();
    M.liste = list;
    // liens entre points affichés : un cercle transparent de la couleur du secteur englobe chaque ensemble de points liés
    // (un lien enregistré d'un seul côté compte aussi ; les liens de proche en proche forment un seul ensemble)
    const vus = new Map(list.map(p => [p.id, p])), chef = new Map(list.map(p => [p.id, p.id]));
    const racine = id => { while (chef.get(id) !== id) id = chef.get(id); return id; };
    list.forEach(p => (p.liens || []).forEach(id => { if (vus.has(id)) chef.set(racine(id), racine(p.id)); }));
    const ensembles = new Map();
    list.forEach(p => { const r = racine(p.id); if (!ensembles.has(r)) ensembles.set(r, []); ensembles.get(r).push(p); });
    ensembles.forEach(pts => {
      if (pts.length < 2) return;
      const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng);
      const centre = L.latLng((Math.min(...lats) + Math.max(...lats)) / 2, (Math.min(...lngs) + Math.max(...lngs)) / 2);
      const r = Math.max(...pts.map(p => centre.distanceTo([p.lat, p.lng])));
      const sect = pts.map(p => secteursOrdonnes(p.secteurs || [])[0]).find(Boolean);
      const coul = sect ? secteurCouleur(sect) : '#5d6b7a';
      L.circle(centre, { radius: r * 1.15 + 40, color: coul, weight: 2, opacity: .7, fillColor: coul, fillOpacity: .15, interactive: false }).addTo(M.liens);
    });
    list.forEach(p => {
      const pop = el('div', { class: 'poi-pop' },
        el('strong', { text: p.nom }),
        el('div', { class: 'small', text: (p.ephemere ? 'Éphémère' : p.secteurs.map(c => '#' + c).join(' ')) + (p.caracs.length ? ' · ' + p.caracs.join(', ') : '') }),
        liensDe(p).length ? el('div', { class: 'small' }, 'Liés : ', ...liensDe(p).flatMap((q, i) => [i ? ', ' : '', el('button', { type: 'button', class: 'link', text: q.nom, onclick: () => showOnMap(q) })])) : null,
        p.commentaire ? el('div', { class: 'small poi-comment', text: p.commentaire }) : null,
        el('div', { class: 'poi-pop-btns' },
          el('button', { type: 'button', class: 'pill poi-pop-ok', text: 'Consulter', onclick: () => ouvrirFiche(p) }),
          el('button', { type: 'button', class: 'pill', text: 'Itinéraire sur la carte', onclick: () => tracerVers(p) }),
          el('button', { type: 'button', class: 'pill', text: 'Appli GPS', onclick: () => openRoute(p) })));
      const icon = L.divIcon({ className: 'poi-pin', html: pinPoint(p), iconSize: [25, 34], iconAnchor: [12.5, 34], popupAnchor: [0, -30] });
      const m = L.marker([p.lat, p.lng], { title: p.nom, icon, draggable: peutModifier(p) && plein() }).bindPopup(pop);
      m.on('dragend', () => deplacer(p, m));
      if (p.propose) m.setOpacity(.55);
      m.on('click', () => { if (window.SMPM_PARTAGE) window.SMPM_PARTAGE.zoom200(M.map, [p.lat, p.lng]); });
      m.poiId = p.id;
      m.poiSec = estSecondaire(p);   // l’échelle prime, quels que soient la recherche et les filtres
      m.poiEch = echPoint(p);
      m.addTo(M.group);
    });
    majSecondaires();
    majTraces();
    dessinerScan();
    setTimeout(() => {
      M.map.invalidateSize();
      const focus = M.focus && list.find(p => p.id === M.focus);
      if (M.scanFocus !== null && M.scanRes[M.scanFocus]) {
        const r = M.scanRes[M.scanFocus];
        M.map.setView([r.lat, r.lng], 15);
        M.scan.eachLayer(l => { if (l.scanIdx === M.scanFocus) l.openPopup(); });
        M.scanFocus = null;
        M.focus = null;
      } else if (focus) {
        // point secondaire : zoom suffisant pour qu'il soit visible à son échelle
        let z = 15;
        const e = echPoint(focus);
        if (e) { const k = 156543.03 * Math.cos(focus.lat * Math.PI / 180) * 100; while (z < 19 && k / Math.pow(2, z) > e) z++; }
        M.map.setView([focus.lat, focus.lng], z);
        M.group.eachLayer(l => { if (l.poiId === focus.id) l.openPopup(); });
        M.focus = null;
      } else if (list.length && !(window.SMPM_ITIN && window.SMPM_ITIN.actif())) {
        M.map.fitBounds(M.group.getBounds(), { padding: [30, 30], maxZoom: 14 });   // un itinéraire affiché garde son cadrage
      }
    }, 50);
    if (!list.length) note.textContent = 'Aucun point à afficher.';
    renderLegend(list);
  }

  // Légende sous la carte : couleur de chaque secteur présent, icône de chaque type présent
  function renderLegend(list) {
    const box = $('#poi-legend');
    if (!box) return;
    const sect = secteursOrdonnes([...new Set(list.flatMap(p => p.secteurs))]);
    const types = [...new Set(list.map(p => p.caracs[0]).filter(Boolean))];
    box.replaceChildren(
      ...sect.map(c => el('span', { class: 'poi-leg', html: `<i class="poi-dot" style="background:${secteurCouleur(c)}"></i>#${c}` })),
      ...types.map(t => el('span', { class: 'poi-leg', html: icoSvg(caracIcone(t), 14) }, t)),
      ...(list.some(p => p.secteurs.length > 1) ? [el('span', { class: 'poi-leg muted', text: 'Épingle à plusieurs bandes = plusieurs secteurs' })] : []));
    box.hidden = !list.length;
  }

  const FS_ICO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  const FS_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  // La carte est déplacée sous <body> pendant le plein écran (un parent transformé empêcherait position:fixed)
  let fsPlace = null;
  const plein = () => document.body.classList.contains('poi-plein');
  // Rend les épingles déplaçables (ou non) selon le plein écran et les droits
  function majDrag() {
    if (!M.group) return;
    const ok = plein() && droits().modifier;
    M.group.eachLayer(l => { if (l.dragging) ok ? l.dragging.enable() : l.dragging.disable(); });
  }
  // Épingle déplacée : confirmation, puis enregistrement de la nouvelle position (réseau nécessaire)
  async function deplacer(p, m) {
    const ll = m.getLatLng();
    const d = distanceKm([p.lat, p.lng], [ll.lat, ll.lng]);
    if (!confirm(`Déplacer « ${p.nom} » de ${fmtKm(d)} ?\n\nNouvelle position : ${fmtLL(ll.lat, ll.lng)}`)) { m.setLatLng([p.lat, p.lng]); return; }
    const note = $('#poi-map-note');
    try {
      const poi = { id: p.id, nom: p.nom, lat: ll.lat, lng: ll.lng, secteurs: p.secteurs, caracs: p.caracs, commentaire: p.commentaire };
      const res = await app().api('poi_save', { token: app().token(), poi });
      S.data.points = S.data.points.filter(x => x.id !== res.point.id).concat(res.point);
      save();
      Object.assign(p, res.point);
      setState(`Point « ${p.nom} » déplacé.`);
    } catch (e) {
      m.setLatLng([p.lat, p.lng]);
      if (app().AUTH_ERRORS.includes(e.message)) return app().logout();
      alert(e instanceof app().NetworkError ? app().netLabel() + ' : déplacement impossible pour l’instant (réseau nécessaire).' : e.message);
    }
  }

  function pleinEcran(on) {
    const box = $('#poi-map');
    if (on && !fsPlace) { fsPlace = document.createComment('poi-map'); box.before(fsPlace); document.body.append(box); }
    if (!on && fsPlace) { fsPlace.replaceWith(box); fsPlace = null; }
    document.body.classList.toggle('poi-plein', on);
    const b = document.querySelector('.poi-fs-btn');
    if (b) { b.innerHTML = on ? FS_OFF : FS_ICO; b.title = on ? 'Quitter le plein écran (Échap)' : 'Plein écran'; }
    // vrai plein écran du navigateur si possible (ordinateur, Android) ; sinon la carte remplit la fenêtre
    try {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } catch (e) {}
    setTimeout(() => M.map && M.map.invalidateSize(), 120);
    majDrag();
    const n = $('#poi-fs-aide');
    if (n) n.hidden = !on;
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('poi-plein')) pleinEcran(false); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('poi-plein')) pleinEcran(false); });

  async function showMe() {
    const note = $('#poi-map-note');
    note.textContent = 'Recherche de votre position…';
    try {
      const r = await locate();
      S.pos = r.ll; S.posT = Date.now();
      const L = window.L;
      if (M.me) M.me.remove();
      M.me = L.layerGroup([
        L.circle(r.ll, { radius: r.acc, weight: 1, fillOpacity: 0.12 }),
        L.circleMarker(r.ll, { radius: 7, weight: 3, color: '#fff', fillColor: '#1d72d8', fillOpacity: 1 }),
      ]).addTo(M.map);
      M.map.setView(r.ll, Math.max(M.map.getZoom(), 13));
      note.textContent = `Votre position (précision ± ${Math.round(r.acc)} m).`;
    } catch (e) { note.textContent = e.message; }
  }

  function setView(v) {
    S.f.vue = v;
    document.querySelectorAll('.poi-view [data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    changed();
  }
  function showOnMap(p) {
    M.focus = p.id;
    setView('carte');
    $('#poi-map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function showInList(p) {
    setView('liste');
    const li = document.querySelector(`.poi-card[data-id="${CSS.escape(p.id)}"]`);
    if (li) { const d = li.closest('details'); if (d) d.open = true; }
    if (li) { li.scrollIntoView({ behavior: 'smooth', block: 'center' }); li.classList.add('flash-card'); setTimeout(() => li.classList.remove('flash-card'), 1600); }
  }

  // ---------- formulaire (création / modification) ----------
  const FM = { map: null, marker: null };
  function showForm(on) {
    $('#poi-main').hidden = on;
    $('#poi-form').hidden = !on;
    $('#poi-admin').hidden = true;
    window.scrollTo(0, 0);
  }

  function openForm(p, eph) {
    const d = droits();
    eph = p ? !!p.ephemere : !!eph;
    if (p ? !peutModifier(p) : (!eph && !peutAjouter())) return;
    S.eph = eph;
    if (!S.data || !S.data.listes) { setState('Liste des secteurs indisponible : ouvrez la rubrique avec du réseau.', true); return; }
    S.edit = p || null;
    S.ajouts = []; S.suppr = [];
    S.similaires = []; S.avertiPour = null;
    $('#poi-f-nom-avert').hidden = true;
    const f = $('#poi-form');
    f.reset();
    $('#poi-form-title').textContent = eph ? (p ? 'Modifier le point éphémère' : 'Nouveau point éphémère') : (p ? 'Modifier le point' : (propose() ? 'Proposer un point d’intérêt' : 'Nouveau point d’intérêt'));
    $('#poi-fs-liens').hidden = eph || (!p && propose());
    ['#poi-fs-secteurs', '#poi-fs-caracs', '#poi-fs-liens'].forEach(s => { $(s).hidden = eph; });
    $('#poi-fs-eph').hidden = !eph;
    $('#poi-f-nom-lbl').hidden = eph;   // point éphémère : pas de nom à saisir, le type sert de nom
    $('#poi-f-eph-note').textContent = `Visible de tout le personnel SMPM, effacé automatiquement ${ephHeures()} h après sa création.`;
    const curE = p ? p.caracs : [];
    $('#poi-f-eph').replaceChildren(...ephTypes().map(c => el('button', {
      type: 'button', class: 'ann-qf poi-qf', 'data-v': c, 'aria-pressed': String(curE.includes(c)), html: icoSvg(EPH_ICO[c] || 'drapeau', 16),
      onclick: e => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        document.querySelectorAll('#poi-f-eph [aria-pressed]').forEach(b => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', String(on));
      },
    }, c)));
    S.liens = p ? liensDe(p).map(q => q.id) : [];
    renderLiens();
    S.groupes = p ? (p.groupes || []).slice() : (S.f.groupe ? [S.f.groupe] : []);
    $('#poi-fs-groupes').hidden = eph;
    renderGroupesF();
    f.elements.nom.value = p ? p.nom : '';
    $('#poi-f-gps').value = p ? fmtLL(p.lat, p.lng) : '';
    f.elements.commentaire.value = p ? p.commentaire : '';
    $('#poi-f-error').textContent = '';
    $('#poi-f-gps-note').textContent = '';
    $('#poi-f-photo-note').textContent = '';
    $('#poi-f-delete').hidden = !p;
    $('#poi-f-save').disabled = false;

    // secteurs : seuls ceux accessibles sont modifiables ; les autres (déjà présents) restent affichés
    const L = S.data.listes;
    const cur = p ? p.secteurs : [];
    $('#poi-f-secteurs').replaceChildren(...L.secteurs.filter(s => s.accessible || cur.includes(s.code)).map(s => el('button', {
      type: 'button', class: 'ann-qf', 'data-code': s.code, 'aria-pressed': String(cur.includes(s.code)),
      disabled: !s.accessible, html: `<i class="poi-dot" style="background:${s.couleur || '#5d6b7a'}"></i>#${s.code}`, title: s.libelle + (s.reserve ? ` (réservé ${s.reserve})` : ''),
      onclick: e => e.currentTarget.setAttribute('aria-pressed', String(e.currentTarget.getAttribute('aria-pressed') !== 'true')),
    })));
    const res = L.secteurs.filter(s => s.accessible && s.reserve);
    $('#poi-f-secteurs-note').textContent = res.length
      ? `Un point portant uniquement ${res.map(s => '#' + s.code).join(' ou ')} n’est visible que des personnels concernés (${res.map(s => s.reserve).filter((v, i, t) => t.indexOf(v) === i).join(', ')}). Ajoutez un secteur géographique pour le partager à tous.`
      : '';
    const curC = p ? p.caracs : [];
    $('#poi-f-caracs').replaceChildren(...L.caracs.map(c => el('button', {
      type: 'button', class: 'ann-qf poi-qf', 'data-v': c, 'aria-pressed': String(curC.includes(c)), html: icoSvg(caracIcone(c), 16),
      onclick: e => e.currentTarget.setAttribute('aria-pressed', String(e.currentTarget.getAttribute('aria-pressed') !== 'true')),
    }, c)));

    renderFichiers();

    closePick();
    showForm(true);
    if (!eph) f.elements.nom.focus();
  }

  // ---------- points liés (formulaire) ----------
  function renderLiens() {
    const box = $('#poi-f-liens');
    box.replaceChildren(...S.liens.map(pointDe).filter(Boolean).map(q => el('li', { class: 'poi-lien' },
      el('span', { class: 'poi-pin-mini', html: pinPoint(q) }), el('span', { text: q.nom }),
      el('button', { type: 'button', class: 'link', 'aria-label': `Retirer le lien avec ${q.nom}`, text: '✕',
        onclick: () => { S.liens = S.liens.filter(x => x !== q.id); renderLiens(); } }))));
    box.hidden = !S.liens.length;
    const moi = S.edit && S.edit.id;
    const ll = parseLatLng($('#poi-f-gps').value);
    $('#poi-f-lien-list').replaceChildren(...((S.data && S.data.points) || [])
      .filter(q => !q.ephemere && q.id !== moi && !S.liens.includes(q.id))
      .sort((a, b) => (ll ? distanceKm(ll, [a.lat, a.lng]) - distanceKm(ll, [b.lat, b.lng]) : a.nom.localeCompare(b.nom, 'fr')))
      .map(q => el('option', { value: q.nom })));
  }
  function renderGroupesF() {
    const box = $('#poi-f-groupes');
    box.replaceChildren(...S.groupes.map(g => el('li', { class: 'poi-lien' }, el('span', { text: g }),
      el('button', { type: 'button', class: 'link', 'aria-label': `Retirer du groupe ${g}`, text: '✕',
        onclick: () => { S.groupes = S.groupes.filter(x => x !== g); renderGroupesF(); } }))));
    box.hidden = !S.groupes.length;
    $('#poi-f-groupe-list').replaceChildren(...tousGroupes().filter(g => !S.groupes.includes(g)).map(g => el('option', { value: g })));
  }
  function ajouterGroupe() {
    const inp = $('#poi-f-groupe');
    let v = inp.value.replace(/[|,]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!v) return;
    const exist = tousGroupes().find(g => fold(g) === fold(v));   // même groupe malgré majuscules ou accents
    if (exist) v = exist;
    if (!S.groupes.some(g => fold(g) === fold(v)) && S.groupes.length < 10) S.groupes.push(v);
    inp.value = '';
    renderGroupesF();
  }
  function ajouterLien() {
    const inp = $('#poi-f-lien');
    const v = fold(inp.value.trim());
    if (!v) return;
    const q = ((S.data && S.data.points) || []).find(x => !x.ephemere && fold(x.nom) === v && !(S.edit && x.id === S.edit.id));
    if (!q) { $('#poi-f-lien-note').textContent = 'Choisissez un point existant dans la liste.'; return; }
    if (!S.liens.includes(q.id)) S.liens.push(q.id);
    inp.value = '';
    $('#poi-f-lien-note').textContent = 'Le lien est réciproque.';
    renderLiens();
  }

  function closeForm() {
    closePick();
    S.edit = null;
    S.ajouts = []; S.suppr = [];
    showForm(false);
    render();
  }

  function setGps(ll, from) {
    if (from !== 'input') $('#poi-f-gps').value = ll ? fmtLL(ll[0], ll[1]) : '';
    if (FM.map && ll) {
      const L = window.L;
      if (!FM.marker) {
        FM.marker = L.marker(ll, { draggable: true }).addTo(FM.map);
        FM.marker.on('dragend', () => { const q = FM.marker.getLatLng(); setGps([q.lat, q.lng], 'map'); });
      } else FM.marker.setLatLng(ll);
      if (from !== 'map') FM.map.setView(ll, Math.max(FM.map.getZoom(), 15));
    }
  }

  async function openPick() {
    const box = $('#poi-f-map'), btn = $('#poi-f-pick'), note = $('#poi-f-gps-note');
    box.hidden = false;
    btn.textContent = 'Masquer la carte';
    btn.setAttribute('aria-expanded', 'true');
    const ll = parseLatLng($('#poi-f-gps').value);
    if (FM.map) { FM.map.invalidateSize(); if (ll) setGps(ll, 'open'); return; }
    note.textContent = 'Chargement de la carte…';
    try { await loadLeaflet(); }
    catch (e) {
      note.textContent = navigator.onLine ? 'La carte n’a pas pu être chargée. Utilisez « Ma position » ou saisissez les coordonnées.'
        : 'Hors ligne : la carte n’est pas disponible. Utilisez « Ma position » ou saisissez les coordonnées.';
      return;
    }
    const L = window.L;
    FM.map = makeMap(L, box, ll || VAUCLUSE, ll ? 15 : 9);
    FM.map.on('click', e => setGps([e.latlng.lat, e.latlng.lng], 'map'));
    if (ll) setGps(ll, 'open');
    note.textContent = 'Touchez la carte pour placer le point, faites glisser le repère pour l’ajuster.';
    setTimeout(() => FM.map.invalidateSize(), 50);
  }
  function closePick() {
    $('#poi-f-map').hidden = true;
    $('#poi-f-pick').textContent = 'Pointer sur la carte';
    $('#poi-f-pick').setAttribute('aria-expanded', 'false');
  }

  // Liste des fichiers du formulaire : existants (retirables) et ajoutés
  const FICHIERS_MAX = 10, DOC_MAX = 5 * 1024 * 1024;
  function renderFichiers() {
    const ul = $('#poi-f-files');
    const exist = S.edit ? fichiersDe(S.edit) : [];
    const items = [];
    exist.forEach((f, i) => {
      const out = S.suppr.includes(i);
      const vign = el('span', { class: 'poi-fv' + (estImage(f) ? '' : ' is-doc'), text: estImage(f) ? '' : (f.n.split('.').pop() || '').slice(0, 4).toUpperCase() });
      if (estImage(f) && S.edit) photoUrl(S.edit, i).then(u => { vign.style.backgroundImage = `url("${u}")`; }).catch(() => { vign.textContent = 'IMG'; vign.classList.add('is-doc'); });
      items.push(el('li', { class: out ? 'is-out' : '' }, vign,
        el('span', { class: 'poi-fn' }, f.n, el('small', { class: 'muted', text: out ? ' · sera retiré' : (f.t ? ' · ' + fmtTaille(f.t) : '') })),
        el('button', { type: 'button', class: 'link', text: out ? 'Garder' : 'Retirer', onclick: () => {
          S.suppr = out ? S.suppr.filter(x => x !== i) : S.suppr.concat(i); renderFichiers();
        } })));
    });
    S.ajouts.forEach((f, k) => {
      const img = /^image\//.test(f.mime);
      const vign = el('span', { class: 'poi-fv' + (img ? '' : ' is-doc'), text: img ? '' : (f.nom.split('.').pop() || '').slice(0, 4).toUpperCase() });
      if (img) vign.style.backgroundImage = `url("${f.data}")`;
      items.push(el('li', { class: 'is-new' }, vign,
        el('span', { class: 'poi-fn' }, f.nom, el('small', { class: 'muted', text: ' · nouveau · ' + fmtTaille(f.taille) })),
        el('button', { type: 'button', class: 'link', text: 'Retirer', onclick: () => { S.ajouts.splice(k, 1); renderFichiers(); } })));
    });
    ul.replaceChildren(...items);
    ul.hidden = !items.length;
  }
  // Trace GPX ajoutée : vérifiée, et sert à remplir le nom et les coordonnées (départ) s'ils sont vides
  function gpxDansFormulaire(txt) {
    const g = lireGpx(txt);
    const f = $('#poi-form');
    const dep = (g.segs[0] && g.segs[0][0]) || g.wpt;
    if (!g.segs.length && !g.wpt) throw new Error('aucune trace');
    if (!f.elements.nom.value.trim() && g.nom) { f.elements.nom.value = g.nom.slice(0, 80); majAvertNom(); }
    if (!parseLatLng($('#poi-f-gps').value) && dep) {
      $('#poi-f-gps').value = fmtLL(dep[0], dep[1]);
      $('#poi-f-gps').dispatchEvent(new Event('input'));
      $('#poi-f-gps-note').textContent = 'Coordonnées remplies avec le départ de la trace GPX : ajustez-les si besoin.';
    }
  }
  const nbFichiers = () => (S.edit ? fichiersDe(S.edit).length - S.suppr.length : 0) + S.ajouts.length;
  const lireDataUrl = file => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Fichier illisible'));
    r.readAsDataURL(file);
  });

  // Photo réduite sur l'appareil avant envoi (1280 px max, JPEG) : envoi rapide même en 4G faible
  function compressPhoto(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const MAX = 1280;
        const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.75));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
      img.src = url;
    });
  }

  let avertT = null;
  function majAvertNom() {
    const box = $('#poi-f-nom-avert');
    const f = $('#poi-form');
    const nom = f.elements.nom.value.trim();
    const ancien = S.edit ? S.edit.nom : '';
    const sim = nom && nom !== ancien ? nomsSimilaires(nom, S.edit && S.edit.id) : [];
    S.similaires = sim;
    if (!sim.length) { box.hidden = true; box.replaceChildren(); return; }
    const ll = parseLatLng($('#poi-f-gps').value);
    box.replaceChildren(
      el('strong', { text: sim.length > 1 ? 'Des points au nom proche existent déjà :' : 'Un point au nom proche existe déjà :' }),
      el('ul', {}, ...sim.map(p => el('li', {},
        `« ${p.nom} »`,
        el('span', { class: 'muted', text: [
          (p.secteurs || []).join(' '),
          ll && isFinite(p.lat) ? `à ${fmtKm(distanceKm(ll, [p.lat, p.lng]))}` : '',
          p.attente ? 'en attente d’envoi' : ''].filter(Boolean).map(x => ' · ' + x).join('') })))),
      el('span', { class: 'small', text: 'Vérifiez qu’il ne s’agit pas du même endroit avant d’enregistrer.' }));
    box.hidden = false;
  }

  async function submit(e) {
    e.preventDefault();
    const f = $('#poi-form');
    const err = $('#poi-f-error');
    err.textContent = '';
    const typesEph0 = Array.from(document.querySelectorAll('#poi-f-eph [aria-pressed="true"]')).map(b => b.dataset.v);
    if (S.eph && !typesEph0.length) { err.textContent = 'Choisissez le type de point (PRM, victime…).'; return; }
    if (S.eph) f.elements.nom.value = typesEph0[0];   // point éphémère : le type sert de nom
    const nom = f.elements.nom.value.trim();
    const ll = parseLatLng($('#poi-f-gps').value);
    const secteurs = Array.from(document.querySelectorAll('#poi-f-secteurs [aria-pressed="true"]')).map(b => b.dataset.code);
    const caracs = Array.from(document.querySelectorAll('#poi-f-caracs [aria-pressed="true"]')).map(b => b.dataset.v);
    if (nom.length < 2) { err.textContent = 'Donnez un nom au point.'; f.elements.nom.focus(); return; }
    if (!ll) { err.textContent = 'Coordonnées GPS obligatoires : « Ma position », « Pointer sur la carte » ou saisie (ex. 44.174130, 5.278690).'; $('#poi-f-gps').focus(); return; }
    const typesEph = Array.from(document.querySelectorAll('#poi-f-eph [aria-pressed="true"]')).map(b => b.dataset.v);
    if (S.eph && !typesEph.length) { err.textContent = 'Choisissez le type de point (PRM, victime…).'; return; }
    if (!S.eph && !secteurs.length) { err.textContent = 'Choisissez au moins un secteur.'; return; }
    majAvertNom();
    if (!S.eph && S.similaires && S.similaires.length && S.avertiPour !== nom) {
      const ok = window.confirm(`Un point au nom proche existe déjà :\n${S.similaires.map(p => '« ' + p.nom + ' »').join('\n')}\n\nEnregistrer quand même « ${nom} » ?`);
      if (!ok) { f.elements.nom.focus(); return; }
      S.avertiPour = nom;
    }

    const poi = S.eph
      ? { nom, lat: ll[0], lng: ll[1], secteurs: [], caracs: typesEph, ephemere: true, commentaire: f.elements.commentaire.value.trim() }
      : { nom, lat: ll[0], lng: ll[1], secteurs, caracs, liens: S.liens.slice(), groupes: (S.groupes || []).slice(), commentaire: f.elements.commentaire.value.trim() };
    if (S.edit) poi.id = S.edit.id;
    if (S.ajouts.length) poi.ajouts = S.ajouts.map(x => ({ nom: x.nom, data: x.data }));
    if (S.edit && S.suppr.length) poi.suppr = S.suppr.slice();

    const btn = $('#poi-f-save');
    const sid = S.edit ? undefined : (S.sid = S.sid || ('poi-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)));
    if (!S.edit) poi.saisi_le = new Date().toISOString();
    // Création sans réseau : mise en attente sur l'appareil, envoi automatique au retour du réseau
    if (!S.edit && !navigator.onLine) return queue(sid, poi);
    btn.disabled = true;
    btn.textContent = 'Enregistrement…';
    try {
      const res = await app().api('poi_save', { token: app().token(), poi, submission_id: sid });
      S.sid = null;
      const pts = S.data.points.filter(x => x.id !== res.point.id);
      pts.push(res.point);
      S.data.points = pts;
      save();
      const n = res.notifies || 0;
      if ((poi.liens && poi.liens.length) || (S.edit && (S.edit.liens || []).length)) setTimeout(() => load(true), 300);   // liens réciproques mis à jour sur les autres points
      const msg = S.edit ? `Point « ${res.point.nom} » modifié.`
        : res.point.propose ? `Point « ${res.point.nom} » proposé : il sera visible de tous une fois validé par un chef de section ou un administrateur.`
        : `Point « ${res.point.nom} » créé.` + (n ? ` Notification envoyée (${n} appareil${n > 1 ? 's' : ''}).` : '');
      closeForm();
      buildFilters();
      render();
      setState(msg);
    } catch (e2) {
      if (app().AUTH_ERRORS.includes(e2.message)) return app().logout();
      if (!S.edit && e2 instanceof app().NetworkError) { queue(sid, poi); return; }
      err.textContent = e2 instanceof app().NetworkError
        ? app().netLabel() + ' : modification impossible pour l’instant. Réessayez avec du réseau.'
        : e2.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Enregistrer';
    }
  }

  // ---------- gestion des listes (CTD, administrateurs) ----------
  const RESERVES = [['', 'Visible de tous'], ['ISS', 'Réservé ISS'], ['NEIGE', 'Réservé Neige'], ['CAN', 'Réservé Canyon'], ['SSH', 'Réservé SSH'], ['SSSM', 'Réservé SSSM'], ['IMP3', 'Réservé IMP 3']];
  const A = { types: [], secteurs: [] };

  function openAdmin() {
    if (!droits().gerer || !S.data || !S.data.listes) return;
    const L = S.data.listes;
    const usage = code => ((S.data && S.data.points) || []).filter(p => p.secteurs.includes(code)).length;
    A.types = L.caracs.map(c => ({ libelle: c, ancien: c, icone: caracIcone(c), secondaire: echType(c) }));
    A.secteurs = L.secteurs.map(s => ({ code: s.code, libelle: s.libelle, reserve: s.reserve || '', couleur: s.couleur || '#5d6b7a', existant: true, usage: usage(s.code) }));
    A.gpx = L.gpxEchelle === undefined || L.gpxEchelle === null ? 2000 : Number(L.gpxEchelle);
    const sg = $('#poi-adm-gpx');
    sg.replaceChildren(el('option', { value: '0', text: 'Toujours affichées' }),
      ...ECHELLES.concat(ECHELLES.includes(A.gpx) || !A.gpx ? [] : [A.gpx]).sort((a, b) => a - b).map(m => el('option', { value: String(m), text: `Barre d’échelle ≤ ${fmtM(m)}` })));
    sg.value = String(A.gpx);
    $('#poi-adm-error').textContent = '';
    $('#poi-main').hidden = true;
    $('#poi-form').hidden = true;
    $('#poi-admin').hidden = false;
    renderAdmin();
    window.scrollTo(0, 0);
  }
  function closeAdmin() { $('#poi-admin').hidden = true; $('#poi-main').hidden = false; render(); }

  function moveBtns(arr, i) {
    return el('span', { class: 'poi-adm-move' },
      el('button', { type: 'button', class: 'poi-adm-ico', title: 'Monter', 'aria-label': 'Monter', text: '↑', disabled: i === 0,
        onclick: () => { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; renderAdmin(); } }),
      el('button', { type: 'button', class: 'poi-adm-ico', title: 'Descendre', 'aria-label': 'Descendre', text: '↓', disabled: i === arr.length - 1,
        onclick: () => { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; renderAdmin(); } }));
  }

  function renderAdmin() {
    $('#poi-adm-types').replaceChildren(...A.types.map((t, i) => {
      const grid = el('div', { class: 'poi-ico-grid', hidden: !t.choix }, ...Object.keys(POI_ICONES).map(k => el('button', {
        type: 'button', class: 'poi-ico-pick', 'aria-pressed': String(k === t.icone), title: POI_ICONES[k][0], 'aria-label': POI_ICONES[k][0], html: icoSvg(k, 22),
        onclick: () => { t.icone = k; t.choix = false; renderAdmin(); },
      })));
      return el('li', { class: 'poi-adm-row' },
        el('button', { type: 'button', class: 'poi-adm-icobtn', title: 'Changer l’icône', 'aria-label': `Icône de ${t.libelle || 'ce type'} : ${POI_ICONES[t.icone][0]}`, 'aria-expanded': String(!!t.choix), html: icoSvg(t.icone, 22),
          onclick: () => { A.types.forEach(x => { if (x !== t) x.choix = false; }); t.choix = !t.choix; renderAdmin(); } }),
        el('input', { type: 'text', value: t.libelle, maxlength: '40', placeholder: 'Nom du type', 'aria-label': 'Nom du type',
          oninput: e => { t.libelle = e.target.value; } }),
        (() => {
          const sel = el('select', { class: 'poi-adm-prio', 'aria-label': `Affichage de ${t.libelle || 'ce type'} sur la carte` },
            el('option', { value: 'p', text: 'Primaire' }), el('option', { value: 's', text: 'Secondaire' }));
          sel.value = t.secondaire ? 's' : 'p';
          const ech = el('select', { class: 'poi-adm-ech', 'aria-label': 'Visible à partir de l’échelle', title: 'Visible quand la barre d’échelle de la carte indique cette distance ou moins' },
            ...ECHELLES.map(m => el('option', { value: String(m), text: `≤ ${fmtM(m)}` })));
          if (t.secondaire && !ECHELLES.includes(t.secondaire)) ech.prepend(el('option', { value: String(t.secondaire), text: `≤ ${fmtM(t.secondaire)}` }));
          ech.value = String(t.secondaire || 1000);
          ech.hidden = !t.secondaire;
          sel.addEventListener('change', () => { t.secondaire = sel.value === 's' ? Number(ech.value) || 1000 : 0; ech.hidden = !t.secondaire; });
          ech.addEventListener('change', () => { t.secondaire = Number(ech.value); });
          return el('span', { class: 'poi-adm-prio-box' }, sel, ech);
        })(),
        moveBtns(A.types, i),
        el('button', { type: 'button', class: 'poi-adm-ico danger', title: 'Supprimer', 'aria-label': `Supprimer ${t.libelle}`, text: '✕',
          onclick: () => {
            const n = t.ancien ? ((S.data && S.data.points) || []).filter(p => p.caracs.includes(t.ancien)).length : 0;
            if (n && !confirm(`« ${t.ancien} » est utilisé par ${n} point${n > 1 ? 's' : ''} : il en sera retiré. Supprimer ce type ?`)) return;
            A.types.splice(i, 1); renderAdmin();
          } }),
        grid);
    }));
    $('#poi-adm-secteurs').replaceChildren(...A.secteurs.map((s, i) => el('li', { class: 'poi-adm-row poi-adm-sect' },
      el('input', { type: 'color', value: s.couleur, class: 'poi-adm-color', title: 'Couleur de l’épingle', 'aria-label': `Couleur de #${s.code || 'nouveau secteur'}`,
        oninput: e => { s.couleur = e.target.value; renderApercu(); } }),
      s.existant
        ? el('strong', { class: 'poi-adm-code', text: '#' + s.code, title: 'Le code d’un secteur existant ne change pas' })
        : el('input', { type: 'text', value: s.code, maxlength: '15', placeholder: 'CODE', class: 'poi-adm-codein', 'aria-label': 'Code du secteur (ex. MONTAGNE)',
          oninput: e => { s.code = e.target.value.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, ''); e.target.value = s.code; renderApercu(); } }),
      el('input', { type: 'text', value: s.libelle, maxlength: '30', placeholder: 'Libellé', 'aria-label': 'Libellé du secteur', oninput: e => { s.libelle = e.target.value; } }),
      (() => {
        const sel = el('select', { 'aria-label': 'Accès', onchange: e => { s.reserve = e.target.value; } }, ...RESERVES.map(([v, l]) => el('option', { value: v, text: l })));
        sel.value = RESERVES.some(r => r[0] === s.reserve) ? s.reserve : '';
        return sel;
      })(),
      moveBtns(A.secteurs, i),
      el('button', { type: 'button', class: 'poi-adm-ico danger', disabled: s.usage > 0,
        title: s.usage ? `Utilisé par ${s.usage} point${s.usage > 1 ? 's' : ''} : suppression impossible` : 'Supprimer',
        'aria-label': `Supprimer #${s.code}`, text: '✕', onclick: () => { A.secteurs.splice(i, 1); renderAdmin(); } }),
      s.usage ? el('small', { class: 'muted poi-adm-usage', text: `${s.usage} point${s.usage > 1 ? 's' : ''}` }) : null)));
    renderApercu();
  }

  function renderApercu() {
    const sect = A.secteurs.filter(s => s.code);
    const ico = (A.types[0] && A.types[0].icone) || 'etoile';
    const items = sect.map(s => el('figure', { class: 'poi-apercu' }, el('span', { html: pinSvg([s.couleur], ico, 40) }), el('figcaption', { text: '#' + s.code })));
    if (sect.length > 1) items.push(el('figure', { class: 'poi-apercu' }, el('span', { html: pinSvg([sect[0].couleur, sect[sect.length - 1].couleur], ico, 40) }),
      el('figcaption', { text: `#${sect[0].code} + #${sect[sect.length - 1].code}` })));
    if (sect.length > 2) items.push(el('figure', { class: 'poi-apercu' }, el('span', { html: pinSvg(sect.slice(0, 3).map(s => s.couleur), ico, 40) }),
      el('figcaption', { text: '3 secteurs' })));
    $('#poi-adm-apercu').replaceChildren(...items);
  }

  async function saveAdmin() {
    const err = $('#poi-adm-error');
    err.textContent = '';
    const types = A.types.map(t => ({ libelle: t.libelle.trim(), icone: t.icone, secondaire: Number(t.secondaire) || 0, ancien: t.ancien || '' })).filter(t => t.libelle);
    const secteurs = A.secteurs.map(s => ({ code: s.code, libelle: s.libelle.trim(), reserve: s.reserve, couleur: s.couleur })).filter(s => s.code);
    if (!types.length) { err.textContent = 'Gardez au moins un type de point.'; return; }
    if (!secteurs.length) { err.textContent = 'Gardez au moins un secteur.'; return; }
    const dbl = secteurs.map(s => s.code).find((c, i, t) => t.indexOf(c) !== i);
    if (dbl) { err.textContent = `Le code #${dbl} est utilisé deux fois.`; return; }
    if (!navigator.onLine) { err.textContent = 'Hors ligne : la gestion des listes demande le réseau.'; return; }
    const btn = $('#poi-adm-save');
    btn.disabled = true;
    btn.textContent = 'Enregistrement…';
    try {
      const res = await app().api('poi_listes_save', { token: app().token(), listes: { caracs: types, secteurs, gpxEchelle: Number($('#poi-adm-gpx').value) || 0 } });
      S.data = { points: res.points || [], listes: res.listes, droits: res.droits || null, maj: res.maj || new Date().toISOString() };
      S.loadedAt = Date.now();
      save();
      closeAdmin();
      buildFilters();
      render();
      TRACES.clear();
      setState('Réglages enregistrés' + (res.modifies ? ` (${res.modifies} point${res.modifies > 1 ? 's' : ''} mis à jour).` : '.'));
    } catch (e) {
      if (app().AUTH_ERRORS.includes(e.message)) return app().logout();
      err.textContent = e instanceof app().NetworkError ? app().netLabel() + ' : enregistrement impossible pour l’instant.'
        : e.message === 'Action inconnue' ? 'Le serveur ne connaît pas encore cette action : mettez à jour Poi.gs (poi_listes_save).' : e.message;
    } finally { btn.disabled = false; btn.textContent = 'Enregistrer'; }
  }

  $('#poi-gerer').addEventListener('click', openAdmin);
  $('#poi-scan-btn').addEventListener('click', ouvrirScan);
  $('#poi-scan-close').addEventListener('click', fermerScan);
  ['#poi-scan-photo', '#poi-scan-image'].forEach(id => $(id).addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) scanPhoto(f);
  }));
  $('#poi-fiche-close').addEventListener('click', fermerFiche);
  $('#poi-fiche').addEventListener('click', e => { if (e.target === e.currentTarget) fermerFiche(); });   // toucher le fond
  $('#poi-fiche').addEventListener('close', () => $('#poi-fiche-corps').replaceChildren());
  $('#poi-scan-go').addEventListener('click', () => afficherScan(window.SMPM_COORD.analyser($('#poi-scan-texte').value), 'texte'));
  $('#poi-nav-cancel').addEventListener('click', () => { const d = $('#poi-nav'); d.close ? d.close() : d.removeAttribute('open'); });
  $('#poi-adm-cancel').addEventListener('click', closeAdmin);
  $('#poi-adm-save').addEventListener('click', saveAdmin);
  $('#poi-adm-type-add').addEventListener('click', () => { A.types.forEach(x => { x.choix = false; }); A.types.push({ libelle: '', ancien: '', icone: 'etoile', choix: true }); renderAdmin(); const ins = document.querySelectorAll('#poi-adm-types input'); if (ins.length) ins[ins.length - 1].focus(); });
  $('#poi-adm-sect-add').addEventListener('click', () => {
    const libres = ['#d4337a', '#5d6b7a', '#b8a000', '#0f766e', '#1f6fd1', '#2a9d3c', '#e07b00', '#7c3aed'];
    const couleur = libres.find(c => !A.secteurs.some(s => s.couleur === c)) || '#5d6b7a';
    A.secteurs.push({ code: '', libelle: '', reserve: '', couleur, existant: false, usage: 0 });
    renderAdmin();
    const ins = document.querySelectorAll('#poi-adm-secteurs .poi-adm-codein'); if (ins.length) ins[ins.length - 1].focus();
  });

  // ---------- points créés hors ligne (file d'attente sur l'appareil) ----------
  const outbox = () => store.getJSON(KEY_OUTBOX) || [];
  function setOutbox(list) {
    try { localStorage.setItem(KEY_OUTBOX, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  let flushing = false, lastSent = null;

  function queue(sid, poi) {
    const list = outbox().filter(x => x.sid !== sid);
    const entry = { sid, poi, ts: Date.now(), erreur: '' };
    let note = '';
    if (!setOutbox(list.concat(entry))) {
      // mémoire de l'appareil pleine (photo) : le point est gardé sans sa photo
      delete entry.poi.ajouts;
      if (!setOutbox(list.concat(entry))) { $('#poi-f-error').textContent = 'Mémoire de l’appareil pleine : point non enregistré.'; return; }
      note = ' Les photos et fichiers n’ont pas pu être gardés (mémoire de l’appareil pleine) : ajoutez-les ensuite.';
    }
    S.sid = null;
    closeForm();
    renderPending();
    setState(`Point « ${poi.nom} » enregistré sur l’appareil : il sera envoyé automatiquement au retour du réseau.` + note);
  }

  async function flush() {
    if (flushing || !navigator.onLine || !app() || !app().token()) return;
    const list = outbox().filter(x => !x.erreur);
    if (!list.length) return;
    flushing = true;
    renderPending();
    let sent = 0;
    try {
      for (const e of list) {
        try {
          const res = await app().api('poi_save', { token: app().token(), poi: e.poi, submission_id: e.sid });
          setOutbox(outbox().filter(x => x.sid !== e.sid));
          if (!S.data) S.data = store.getJSON(KEY);
          if (S.data) { S.data.points = S.data.points.filter(x => x.id !== res.point.id).concat(res.point); save(); }
          sent++;
        } catch (err) {
          if (app().AUTH_ERRORS.includes(err.message)) { app().logout(); return; }
          if (err instanceof app().NetworkError) break;          // nouvel essai plus tard
          setOutbox(outbox().map(x => (x.sid === e.sid ? Object.assign(x, { erreur: err.message }) : x)));
        }
      }
    } finally {
      flushing = false;
      if (sent) lastSent = { n: sent, at: Date.now() };
      renderPending();
      if (sent && S.data) { buildFilters(); render(); }
    }
  }

  function renderPending() {
    const list = outbox();
    const dot = $('#poi-nav-dot');
    if (dot) dot.hidden = !list.length;
    if (window.SMPM_PENDING_DOT) window.SMPM_PENDING_DOT('poi', list.length);
    const box = $('#poi-outbox');
    if (!list.length) {
      const recent = lastSent && Date.now() - lastSent.at < 5 * 60e3;
      box.replaceChildren(...(recent ? [el('div', { class: 'outbox outbox-ok', role: 'status' },
        el('span', { text: `✓ ${lastSent.n} point${lastSent.n > 1 ? 's' : ''} en attente ${lastSent.n > 1 ? 'ont été envoyés' : 'a été envoyé'}.` }),
        el('button', { type: 'button', class: 'link', 'aria-label': 'Masquer', text: '×', onclick: () => { lastSent = null; renderPending(); } }))] : []));
      return;
    }
    const offline = !navigator.onLine;
    const waiting = list.filter(e => !e.erreur);
    box.replaceChildren(el('div', { class: 'outbox', role: 'status' },
      el('div', { class: 'outbox-head' },
        el('strong', { text: `${list.length} point${list.length > 1 ? 's' : ''} en attente d’envoi` }),
        waiting.length ? el('button', { type: 'button', class: 'pill', disabled: offline || flushing,
          text: flushing ? 'Envoi…' : offline ? 'En attente du réseau' : 'Envoyer maintenant', onclick: () => flush() }) : null),
      el('ul', { class: 'outbox-list' }, ...list.map(e => {
        const when = new Date(e.ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        const li = el('li', { class: e.erreur ? 'is-error' : '' },
          el('span', { text: `${e.poi.nom} · ${(e.poi.secteurs || []).map(c => '#' + c).join(' ')}` }),
          el('small', { text: e.erreur ? `Refusé : ${e.erreur}` : `${fmtLL(e.poi.lat, e.poi.lng)} · saisi le ${when}${e.poi.ajouts && e.poi.ajouts.length ? ` · ${e.poi.ajouts.length} fichier${e.poi.ajouts.length > 1 ? 's' : ''}` : ''}` }));
        if (e.erreur) li.append(el('div', { class: 'outbox-actions' },
          el('button', { type: 'button', class: 'link', text: 'Réessayer', onclick: () => { setOutbox(outbox().map(x => (x.sid === e.sid ? Object.assign(x, { erreur: '' }) : x))); flush(); } }),
          el('button', { type: 'button', class: 'link', text: 'Reprendre', onclick: () => resume(e) }),
          el('button', { type: 'button', class: 'link danger', text: 'Supprimer', onclick: () => { if (confirm(`Supprimer définitivement le point « ${e.poi.nom} » non envoyé ?`)) { setOutbox(outbox().filter(x => x.sid !== e.sid)); renderPending(); } } })));
        return li;
      })),
      offline ? el('p', { class: 'small', text: 'Envoi automatique dès le retour du réseau.' }) : null));
  }

  // Point refusé par le serveur : remis dans le formulaire pour le corriger
  function resume(e) {
    if (!peutAjouter()) return;
    setOutbox(outbox().filter(x => x.sid !== e.sid));
    renderPending();
    openForm(null);
    const f = $('#poi-form'), p = e.poi;
    f.elements.nom.value = p.nom || '';
    $('#poi-f-gps').value = fmtLL(p.lat, p.lng);
    f.elements.commentaire.value = p.commentaire || '';
    document.querySelectorAll('#poi-f-secteurs [data-code]').forEach(b => b.setAttribute('aria-pressed', String((p.secteurs || []).includes(b.dataset.code))));
    document.querySelectorAll('#poi-f-caracs [data-v]').forEach(b => b.setAttribute('aria-pressed', String((p.caracs || []).includes(b.dataset.v))));
    if (p.photo) p.ajouts = [{ nom: 'photo.jpg', data: p.photo }];   // point mis en attente par une version précédente
    S.ajouts = (p.ajouts || []).map(x => ({ nom: x.nom, data: x.data, mime: (/^data:([^;]+)/.exec(x.data) || [])[1] || '', taille: Math.round(x.data.length * 0.75) }));
    renderFichiers();
    S.sid = e.sid;
    $('#poi-f-error').textContent = e.erreur ? `Refusé par le serveur : ${e.erreur}` : '';
  }

  async function remove() {
    const p = S.edit;
    if (!p || !confirm(`Supprimer définitivement le point « ${p.nom} » ? Il disparaîtra pour tous les membres.`)) return;
    if ((p.liens || []).length) setTimeout(() => load(true), 300);
    const btn = $('#poi-f-delete');
    btn.disabled = true;
    try {
      await app().api('poi_delete', { token: app().token(), id: p.id });
      S.data.points = S.data.points.filter(x => x.id !== p.id);
      save();
      try { const c = await caches.open(PHOTO_CACHE); (await c.keys()).filter(r => cacheDuPoint(r, p.id)).forEach(r => c.delete(r)); } catch (e) {}
      closeForm();
      buildFilters();
      render();
      setState(`Point « ${p.nom} » supprimé.`);
    } catch (e) {
      if (app().AUTH_ERRORS.includes(e.message)) return app().logout();
      $('#poi-f-error').textContent = e instanceof app().NetworkError ? app().netLabel() + ' : suppression impossible pour l’instant.' : e.message;
    } finally { btn.disabled = false; }
  }

  // explicit : déconnexion volontaire (tout est effacé) ; sinon les points en attente d'envoi sont gardés
  function reset(explicit) {
    if (explicit === true) store.del(KEY_OUTBOX);
    lastSent = null;
    store.del(KEY);
    store.del(KEY_FILTRES);
    try { caches.delete(PHOTO_CACHE); } catch (e) {}
    Object.assign(S, { data: null, loadedAt: 0, loading: false, pos: null, f: F0(), edit: null, ajouts: [], suppr: [], sid: null });
    $('#poi-list').replaceChildren();
    if (M.group) M.group.clearLayers();
    showForm(false);
    setState('');
    renderPending();
  }

  // ---------- événements ----------
  let t;
  $('#poi-search').addEventListener('input', e => { S.f.q = e.target.value; clearTimeout(t); t = setTimeout(render, 120); });
  $('#poi-tri').addEventListener('change', async e => {
    const v = e.target.value;
    if (v === 'distance') {
      setState('Recherche de votre position…');
      try { S.pos = (await locate()).ll; S.posT = Date.now(); setState(''); }
      catch (err) { setState(err.message, true); e.target.value = S.f.tri; return; }
    }
    S.f.tri = v;
    changed();
  });
  document.querySelectorAll('.poi-view [data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
  $('#poi-reset').addEventListener('click', () => { S.f = Object.assign(F0(), { tri: S.f.tri, vue: S.f.vue }); buildFilters(); changed(); });
  $('#poi-add').addEventListener('click', () => openForm(null));
  $('#poi-add-eph').addEventListener('click', () => openForm(null, true));
  $('#poi-f-lien-add').addEventListener('click', ajouterLien);
  $('#poi-f-groupe-add').addEventListener('click', ajouterGroupe);
  $('#poi-f-groupe').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ajouterGroupe(); } });
  $('#poi-groupe').addEventListener('change', e => { S.f.groupe = e.target.value; changed(); });
  $('#poi-regrouper').addEventListener('change', e => { S.f.regrouper = e.target.checked; changed(); });
  $('#poi-f-lien').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ajouterLien(); } });
  $('#poi-f-lien').addEventListener('change', ajouterLien);

  $('#poi-form').addEventListener('submit', submit);
  $('#poi-form').elements.nom.addEventListener('input', () => { clearTimeout(avertT); avertT = setTimeout(majAvertNom, 250); });
  $('#poi-f-gps').addEventListener('change', () => { if (!$('#poi-f-nom-avert').hidden) majAvertNom(); });
  $('#poi-f-cancel').addEventListener('click', closeForm);
  $('#poi-f-delete').addEventListener('click', remove);
  $('#poi-f-pick').addEventListener('click', () => ($('#poi-f-map').hidden ? openPick() : closePick()));
  $('#poi-f-loc').addEventListener('click', async () => {
    const b = $('#poi-f-loc'), note = $('#poi-f-gps-note');
    b.disabled = true;
    note.textContent = 'Recherche de votre position…';
    try {
      const r = await locate();
      setGps(r.ll, 'loc');
      note.textContent = `Position relevée (précision ± ${Math.round(r.acc)} m). Vérifiez-la sur la carte si besoin.`;
    } catch (e) { note.textContent = e.message; }
    finally { b.disabled = false; }
  });
  $('#poi-f-gps').addEventListener('input', e => {
    const ll = parseLatLng(e.target.value);
    setGps(ll, 'input');
    $('#poi-f-gps-note').textContent = e.target.value.trim() && !ll ? 'Format attendu : latitude, longitude en degrés décimaux (ex. 44.174130, 5.278690).' : '';
  });
  const ajouterFichiers = async e => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    const note = $('#poi-f-photo-note');
    const refus = [];
    for (const file of files) {
      if (nbFichiers() >= FICHIERS_MAX) { refus.push(`${file.name} (${FICHIERS_MAX} fichiers au plus)`); continue; }
      note.textContent = `Préparation de « ${file.name} »…`;
      try {
        if (/^image\//.test(file.type) && !/svg|gif/.test(file.type)) {
          const data = await compressPhoto(file);
          const nom = (file.name || 'photo').replace(/\.[^.]*$/, '') + '.jpg';
          S.ajouts.push({ nom, mime: 'image/jpeg', data, taille: Math.round(data.length * 0.75) });
        } else {
          if (file.size > DOC_MAX) { refus.push(`${file.name} (5 Mo au plus)`); continue; }
          if (/\.gpx$/i.test(file.name || '')) gpxDansFormulaire(await file.text());
          const data = await lireDataUrl(file);
          S.ajouts.push({ nom: file.name || 'fichier', mime: file.type || 'application/gpx+xml', data, taille: file.size });
        }
      } catch (err) { refus.push(`${file.name} (illisible)`); }
      renderFichiers();
    }
    note.textContent = refus.length ? `Non ajouté : ${refus.join(', ')}.` : '';
  };
  $('#poi-f-photo').addEventListener('change', ajouterFichiers);
  $('#poi-f-gpx').addEventListener('change', ajouterFichiers);

  window.addEventListener('online', () => { renderPending(); flush(); });
  // Le retour du réseau n'est pas toujours signalé par le téléphone, et une application remise au premier plan
  // n'est pas rechargée : nouvel essai à chaque retour au premier plan et toutes les 30 s tant qu'un point attend.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { renderPending(); flush(); } });
  window.addEventListener('pageshow', () => flush());
  setInterval(() => { if (outbox().some(x => !x.erreur)) { renderPending(); flush(); } }, 30000);
  window.addEventListener('offline', renderPending);
  renderPending();

  window.SMPM_POI = { open, prefetch, flush, pending: () => outbox().length, reset, refresh: () => { S.loadedAt = 0; return load(true); } };
})();
