// Administration › Archivage (CTD et administrateurs).
//
// Pour une année choisie, télécharge une archive ZIP de tous les documents de l'année, rangés par catégorie
// (FMPA, interventions, validation des thèmes, validation annuelle, livrets, neige, heures chefs de section).
// Le serveur (Archivage.gs, dépôt privé) inventorie chaque catégorie (archive_plan) puis renvoie les fichiers
// par lots (archive_lot) ; le ZIP est assemblé ici, sans compression (PDF et .xlsx sont déjà compressés).
// Pourcentage : d'après le volume des fichiers (taille réelle des PDF, estimation pour les fichiers générés).
(() => {
  'use strict';

  const $ = sel => document.querySelector(sel);
  const app = () => window.SMPM_APP;
  const CATS = [
    ['fmpa', 'FMPA', 'Base des FMPA de l’année et comptes rendus PDF'],
    ['itv', 'Interventions', 'Comptes rendus d’intervention, PDF et fiches SOIEC'],
    ['themes', 'Validation des thèmes', 'Demandes des équipiers (en attente et traitées)'],
    ['valid', 'Validation annuelle', 'Évaluations GNR : réponses et PDF de chaque agent'],
    ['livrets', 'Livrets individuels', 'Livret de chaque agent (.xlsx, état au jour de l’archivage)'],
    ['neige', 'Neige', 'Postes neige de l’année'],
    ['csh', 'Heures chefs de section', 'Journées des chefs de section et heures GFOR'],
  ];
  const ITEMS_PAR_LOT = 12;
  const S = { busy: false, stop: false, url: null, reprise: null };

  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = txt;
    return e;
  }
  const octetsTxt = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko';
  const setState = (t, err) => { const p = $('#arc-state'); p.textContent = t || ''; p.classList.toggle('error', !!err); };
  function setPct(p, lib) {
    const box = $('#arc-prog');
    box.hidden = p === null;
    if (p === null) return;
    const v = Math.max(0, Math.min(100, p));
    $('#arc-bar').style.width = v.toFixed(1) + '%';
    $('#arc-pct').textContent = Math.floor(v) + ' %';
    $('#arc-lib').textContent = lib || '';
  }

  // ---------------------------------------------------------------- ZIP (méthode « stockée », sans compression)
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(fichiers) {
    const enc = new TextEncoder();
    const d = new Date();
    const heure = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const jour = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [], central = [];
    let off = 0;
    fichiers.forEach(f => {
      const nom = enc.encode(f.p), data = f.b, crc = crc32(data);
      if (off + data.length > 0xFFFFFFF0) throw new Error('Archive trop volumineuse (plus de 4 Go)');
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);   // noms en UTF-8
      h.setUint16(8, 0, true); h.setUint16(10, heure, true); h.setUint16(12, jour, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, nom.length, true); h.setUint16(28, 0, true);
      parts.push(h.buffer, nom, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true); c.setUint16(12, heure, true); c.setUint16(14, jour, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, nom.length, true); c.setUint32(42, off, true);
      central.push(c.buffer, nom);
      off += 30 + nom.length + data.length;
    });
    if (fichiers.length > 65535) throw new Error('Trop de fichiers dans l’archive');
    const taille = central.reduce((s, x) => s + (x.byteLength !== undefined ? x.byteLength : x.length), 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, fichiers.length, true); e.setUint16(10, fichiers.length, true);
    e.setUint32(12, taille, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
  }
  function base64(s) {
    const bin = atob(s), b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  }

  // ---------------------------------------------------------------- écran
  function remplirAnnees() {
    const sel = $('#arc-annee');
    if (sel.options.length) return;
    const y = new Date().getFullYear();
    for (let a = y; a >= 2018; a--) sel.append(new Option(String(a), String(a)));
    sel.value = String(new Date().getMonth() < 3 ? y - 1 : y);     // en début d'année : l'année écoulée
  }
  function remplirCats() {
    const box = $('#arc-cats');
    if (box.childElementCount) return;
    CATS.forEach(([k, titre, aide]) => {
      const l = el('label', 'arc-cat');
      const c = el('input'); c.type = 'checkbox'; c.value = k; c.checked = true;
      const t = el('span'); t.append(el('strong', '', titre), el('small', 'muted', aide));
      l.append(c, t);
      box.append(l);
    });
  }
  function verrouiller(enCours) {
    $('#arc-go').hidden = enCours;
    $('#arc-stop').hidden = !enCours;
    $('#arc-annee').disabled = enCours;
    $('#arc-cats').querySelectorAll('input').forEach(c => { c.disabled = enCours; });
  }
  function resultat(blob, nom, nb, erreurs, infos) {
    const box = $('#arc-res');
    box.replaceChildren();
    if (S.url) URL.revokeObjectURL(S.url);
    S.url = URL.createObjectURL(blob);
    const a = el('a', 'primary arc-dl', 'Télécharger l’archive (' + octetsTxt(blob.size) + ')');
    a.href = S.url; a.download = nom;
    box.append(el('p', '', nb + ' fichier' + (nb > 1 ? 's' : '') + ' dans l’archive'), el('p', 'muted small arc-nom', nom), a);
    const fichier = typeof File === 'function' ? new File([blob], nom, { type: 'application/zip' }) : null;
    if (fichier && navigator.canShare && navigator.canShare({ files: [fichier] })) {
      const b = el('button', 'link', 'Partager ou enregistrer dans Fichiers');
      b.type = 'button';
      b.addEventListener('click', () => navigator.share({ files: [fichier], title: nom }).catch(() => {}));
      box.append(b);
    }
    if (infos.length) {
      const d = el('details', 'arc-infos'); d.append(el('summary', '', 'Détail de l’inventaire'));
      const ul = el('ul', 'small'); infos.forEach(t => ul.append(el('li', '', t))); d.append(ul);
      box.append(d);
    }
    if (erreurs.length) {
      const d = el('details', 'arc-infos'); d.open = true;
      d.append(el('summary', 'error', erreurs.length + ' document' + (erreurs.length > 1 ? 's' : '') + ' non archivé' + (erreurs.length > 1 ? 's' : '') + ' (liste aussi dans LISEZMOI.txt)'));
      const ul = el('ul', 'small'); erreurs.slice(0, 50).forEach(x => ul.append(el('li', '', x.p + ' : ' + x.e))); d.append(ul);
      box.append(d);
    }
    box.hidden = false;
    a.click();
  }

  // Appel serveur ; après les nouveaux essais automatiques de api(), bouton « Réessayer » propre à l'archivage
  async function appel(action, payload, lib) {
    for (;;) {
      try { return await app().api(action, payload, { timeout: 360000 }); }
      catch (e) {
        if (S.stop) throw e;
        const reessayer = await new Promise(resolve => {
          const box = $('#arc-retry');
          box.replaceChildren(el('span', 'error', (lib ? lib + ' : ' : '') + (e.message || 'échec')));
          const ok = el('button', 'primary', 'Réessayer'); ok.type = 'button';
          const non = el('button', 'link', 'Abandonner'); non.type = 'button';
          box.append(ok, non); box.hidden = false;
          ok.addEventListener('click', () => { box.hidden = true; resolve(true); });
          non.addEventListener('click', () => { box.hidden = true; resolve(false); });
        });
        if (!reessayer) throw e;
      }
    }
  }

  async function lancer() {
    if (S.busy) return;
    const annee = $('#arc-annee').value;
    const cats = [...$('#arc-cats').querySelectorAll('input:checked')].map(c => c.value);
    if (!cats.length) { setState('Cochez au moins une catégorie.', true); return; }
    S.busy = true; S.stop = false;
    verrouiller(true);
    $('#arc-res').hidden = true;
    setState('');
    const racine = 'SMPM84 Archives ' + annee + '/';
    const fichiers = [], erreurs = [], infos = [], vus = new Set();
    const ranger = (p, b) => {                                    // chemins uniques dans le ZIP
      let q = racine + p, i = 2;
      while (vus.has(q.toLowerCase())) { const n = i++; q = racine + p.replace(/(\.[^./]+)?$/, m => ' (' + n + ')' + m); }
      vus.add(q.toLowerCase());
      fichiers.push({ p: q, b });
    };
    try {
      // 1. Inventaire (10 % de la barre)
      const items = [];
      for (let i = 0; i < cats.length; i++) {
        if (S.stop) throw new Error('Archivage annulé');
        const titre = CATS.find(c => c[0] === cats[i])[1];
        setPct(10 * i / cats.length, 'Inventaire : ' + titre + ' (' + (i + 1) + '/' + cats.length + ')');
        const r = await appel('archive_plan', { token: app().token(), annee, cat: cats[i] }, 'Inventaire ' + titre);
        items.push(...r.items);
        (r.infos || []).forEach(t => infos.push(titre + ' — ' + t));
      }
      // 2. Téléchargement par lots (10 → 97 %)
      const total = items.reduce((s, x) => s + (x.t || 1), 0) || 1;
      let fait = 0, recus = 0, fileAttente = items.slice();
      while (fileAttente.length) {
        if (S.stop) throw new Error('Archivage annulé');
        const lot = fileAttente.slice(0, ITEMS_PAR_LOT);
        setPct(10 + 87 * fait / total, 'Documents : ' + recus + ' reçu' + (recus > 1 ? 's' : '') + ' sur ' + items.length + ' éléments inventoriés');
        const r = await appel('archive_lot', { token: app().token(), annee, items: lot }, 'Téléchargement');
        (r.fichiers || []).forEach(f => ranger(f.p, base64(f.d)));
        (r.erreurs || []).forEach(x => erreurs.push(x));
        const reste = Array.isArray(r.reste) ? r.reste : [];
        const traites = lot.length - reste.length;
        if (!traites && reste.length) throw new Error('Le serveur ne renvoie aucun document');
        lot.forEach(x => { if (!reste.some(y => y.r === x.r && y.k === x.k && y.p === x.p)) { fait += x.t || 1; recus++; } });
        fileAttente = reste.concat(fileAttente.slice(lot.length));
      }
      // 3. Assemblage
      setPct(98, 'Assemblage de l’archive…');
      const enc = new TextEncoder();
      const lisez = [
        'Archives SMPM 84 — année ' + annee,
        'Générée le ' + new Date().toLocaleString('fr-FR') + ' depuis l’application SMPM 84 (Administration › Archivage).',
        '',
        'Catégories : ' + cats.map(k => CATS.find(c => c[0] === k)[1]).join(', ') + '.',
        'Fichiers : ' + fichiers.length + '. Les tableaux (.csv, séparateur « ; ») s’ouvrent directement dans Excel ou LibreOffice.',
        'Les livrets individuels sont l’état du livret au jour de l’archivage (toutes années confondues).',
        '',
        ...(infos.length ? ['Inventaire :', ...infos.map(t => '  - ' + t), ''] : []),
        ...(erreurs.length ? ['Documents non archivés (' + erreurs.length + ') :', ...erreurs.map(x => '  - ' + x.p + ' : ' + x.e)] : ['Aucun document en erreur.']),
      ].join('\r\n');
      fichiers.unshift({ p: racine + 'LISEZMOI.txt', b: enc.encode('﻿' + lisez + '\r\n') });
      await new Promise(r => setTimeout(r, 30));                   // laisse l'écran afficher l'étape
      const blob = zip(fichiers);
      setPct(100, 'Archive prête');
      resultat(blob, 'SMPM84_Archives_' + annee + '.zip', fichiers.length - 1, erreurs, infos);
      setState('');
    } catch (e) {
      setPct(null);
      setState(e.message === 'Archivage annulé' ? 'Archivage annulé.' : 'Archivage impossible : ' + (e.message || 'erreur'), e.message !== 'Archivage annulé');
    } finally {
      S.busy = false;
      verrouiller(false);
      $('#arc-retry').hidden = true;
      setTimeout(() => { if (!S.busy) setPct(null); }, 1500);
    }
  }

  function open() {
    remplirAnnees();
    remplirCats();
    if (!S.busy) setState('');
  }

  $('#arc-go').addEventListener('click', lancer);
  $('#arc-stop').addEventListener('click', () => { S.stop = true; setState('Annulation après le lot en cours…'); });
  window.addEventListener('beforeunload', e => { if (S.busy) { e.preventDefault(); e.returnValue = ''; } });

  window.SMPM_ARCHIVAGE = { open };
})();
