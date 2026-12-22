// Tableaux de bord (menu « Chefs de section › Tableau de bord ») : vision d'ensemble de l'unité à un instant T.
// Thèmes : Interventions, FMPA, Livrets, Neige, Spéléo, Inventaires, Effectifs. Filtre par année ou par période, et par secteur.
// Le serveur (Dashboard.gs, action dash_data) renvoie des données compactes ; toutes les statistiques sont calculées
// ici : changer de filtre ne redemande rien au serveur. Données gardées en mémoire seulement (jamais sur l'appareil).
// Conçu pour l'ordinateur ; sur smartphone en portrait, le mode paysage est proposé.
// Espace GST (gst.html, gst.js) : même code, configuré par window.SMPM_DASH_CFG = { themes, action, prefKey } —
// thèmes Inventaires, Matériel et Cordes seulement, données lues par l'action gst_dash (Gst.gs).
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const app = () => window.SMPM_APP;
  const CFG = window.SMPM_DASH_CFG || null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
  const n0 = v => nf0.format(v || 0);
  const n1 = v => nf1.format(v || 0);
  const pct = v => (v == null || !isFinite(v) ? '—' : nf0.format(v) + ' %');
  const fmtH = h => n1(h) + ' h';
  const fmtDuree = m => { if (m == null || !isFinite(m)) return '—'; const h = Math.floor(m / 60), mn = Math.round(m % 60); return h ? `${h} h ${String(mn).padStart(2, '0')}` : `${mn} min`; };
  const fmtDate = iso => { if (!iso) return '—'; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
  const sum = (arr, f = x => x) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
  const median = arr => { if (!arr.length) return null; const a = arr.slice().sort((x, y) => x - y); const k = a.length >> 1; return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; };
  const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const TRANCHES = ['0 h–4 h', '4 h–8 h', '8 h–12 h', '12 h–16 h', '16 h–20 h', '20 h–24 h'];
  const SECTEURS = [['', 'Toute l’unité'], ['NORD', 'Nord'], ['CENTRE', 'Centre'], ['SUD', 'Sud']];
  const NOM_SECTEUR = { NORD: 'Nord', SUD: 'Sud', CENTRE: 'Centre', NEIGE: 'Neige', ISS: 'ISS', SSH: 'SSH', CAN: 'Canyon', SSSM: 'SSSM' };
  const SMPM_SECT = ['CENTRE', 'NORD', 'SUD'];
  const CONTEXTES = { simple: 'Inventaire simple', fmpa_debut: 'FMPA – début', fmpa_fin: 'FMPA – fin de journée', intervention: 'Après intervention' };
  const ico = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const THEMES = [
    { id: 'itv', nom: 'Interventions', sets: ['itv', 'personnel'], ico: ico('<path d="M6 18v-5a6 6 0 0 1 12 0v5"/><path d="M4 18h16v3H4z"/><path d="M12 2.5v2M3.5 6l1.5 1.4M20.5 6L19 7.4"/>') },
    { id: 'fmpa', nom: 'FMPA', sets: ['fmpa', 'personnel'], ico: ico('<rect x="5" y="3.5" width="14" height="17.5" rx="2"/><path d="M9 3.5h6v3H9z"/><path d="M8.5 12.5l2.2 2.2 4.8-4.8"/>') },
    { id: 'livrets', nom: 'Livrets', sets: ['livrets', 'personnel'], ico: ico('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M9 8h7M9 11.5h5"/>') },
    { id: 'neige', nom: 'Neige', sets: ['personnel', 'fmpa', 'itv', 'livrets', 'inv', 'neige'], ico: ico('<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5"/>') },
    { id: 'speleo', nom: 'Spéléo', sets: ['personnel', 'fmpa', 'itv', 'livrets', 'inv'], ico: ico('<path d="M3 20h18"/><path d="M5 20c0-6 3-11 7-11s7 5 7 11"/><path d="M12 9V4M9.5 5.5L12 4l2.5 1.5"/>') },
    { id: 'inv', nom: 'Inventaires', sets: ['inv'], ico: ico('<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>') },
    { id: 'eff', nom: 'Effectifs', sets: ['personnel'], instant: true, // CT et administrateurs (voir themesVisibles)
      ico: ico('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c2.9.3 5 2.5 5 5.8"/>') },
    // Espace GST seulement (jeu « gst » de Gst.gs)
    { id: 'accueil', nom: 'L’essentiel', sets: ['inv', 'gst'], gst: true, instant: true,
      desc: 'Ce qu’il faut retenir aujourd’hui',
      intro: 'La situation du jour en trois chiffres, puis le détail de ce qui manque et des cordes à examiner. Chaque bouton « Voir… » ouvre l’écran détaillé.',
      ico: ico('<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>') },
    { id: 'mat', nom: 'Matériel', sets: ['inv', 'gst'], gst: true,
      desc: 'Ce qui manque et ce qui a servi',
      intro: 'Chaque inventaire compare le matériel présent dans un contenant (sac, caisse, lot) à ce qui est prévu. Cet écran montre ce qui manque aujourd’hui, le matériel utilisé en intervention (OPS) ou en formation (FMPA), et les écarts de la période choisie.',
      ico: ico('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>') },
    { id: 'ctrl', nom: 'Inventaires', sets: ['inv', 'gst'], gst: true,
      desc: 'Tous les contenants, par secteur et véhicule',
      intro: 'Tous les contenants (sacs, caisses, lots repérés par leur QR code), classés par secteur puis par véhicule, avec leur dernier inventaire et l’agent qui l’a fait. Touchez un contenant pour voir le détail de son dernier inventaire et l’historique des 2 précédents. Plus bas : le suivi agent par agent — il atteste que le matériel est suivi, ce n’est pas un outil de surveillance des personnes.',
      ico: ico('<path d="M9 11l2 2 4-4"/><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 17h8"/>') },
    { id: 'cordes', nom: 'Cordes', sets: ['inv', 'gst'], gst: true,
      desc: 'L’état de chaque corde',
      intro: 'Toutes les cordes en service, avec leur fiche technique, leur âge depuis la fabrication et le nombre de fois où elles ont servi en intervention (OPS) ou en formation (FMPA). Les cordes signalées ou de plus de 10 ans sont à examiner.',
      ico: ico('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.6"/><path d="M20.5 12c0 4.5-2 8-5 9.5"/>') },
  ];
  // Données d'intervention : CT et administrateurs seulement (le serveur refuse aussi le jeu « itv » aux autres)
  const voitItv = () => !!(app() && app().allInterv && app().allInterv());
  // Effectifs : CT et administrateurs seulement
  if (CFG) {
    const inv = THEMES.find(t => t.id === 'inv');
    inv.nom = 'Statistiques';
    inv.desc = 'Les chiffres des inventaires';
    inv.intro = 'Les contenants des véhicules sont vérifiés régulièrement (inventaire simple, avant et après une formation, après une intervention). Un inventaire est « conforme » quand tout le matériel prévu est présent. Un écart déclenche une alerte, suivie par l’encadrement jusqu’à sa clôture.';
  }
  const themesVisibles = () => (CFG ? CFG.themes.map(id => THEMES.find(t => t.id === id)).filter(Boolean)
    : THEMES.filter(t => !t.gst && (!['itv', 'eff'].includes(t.id) || voitItv())));
  const jeux = t => t.sets.filter(s => s !== 'itv' || voitItv());
  const KEY_PREF = (CFG && CFG.prefKey) || 'smpm_dash_pref';        // thème et mode préférés (aucune donnée personnelle)
  const FRAIS_MS = 10 * 60000;              // données rechargées au-delà de 10 min

  const auj = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const pref = (() => { try { return JSON.parse(localStorage.getItem(KEY_PREF) || '{}') || {}; } catch (e) { return {}; } })();
  const st = {
    theme: THEMES.some(t => t.id === pref.theme) ? pref.theme : '',
    mode: pref.mode === 'periode' ? 'periode' : 'annee',
    annee: new Date().getFullYear(),
    du: `${new Date().getFullYear()}-01-01`, au: auj(),
    secteur: '',
  };
  const cache = {};                         // jeu -> { d, t }
  let moi = null, construit = false, demande = 0, carte = null, verrouPaysage = false, portraitIgnore = false;

  function sauverPref() { try { localStorage.setItem(KEY_PREF, JSON.stringify({ theme: st.theme, mode: st.mode })); } catch (e) {} }

  // ---------- période ----------
  // Date « aaaa-mm-jj » locale d'une valeur ISO (les horodatages UTC sont ramenés au jour de Paris)
  const jour = v => (!v ? '' : String(v).length <= 10 ? String(v) : (() => { const d = new Date(v); if (isNaN(d)) return String(v).slice(0, 10); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); })());
  const dans = (d, r) => { const j = jour(d); return !!j && j >= r.du && j <= r.au; };
  const moinsUnAn = d => { const [y, m, j] = d.split('-'); return `${Number(y) - 1}-${m}-${m === '02' && j === '29' ? '28' : j}`; };
  function periode() {
    if (st.mode === 'annee') return { du: `${st.annee}-01-01`, au: `${st.annee}-12-31`, lib: String(st.annee), annee: st.annee };
    let du = st.du || `${st.annee}-01-01`, au = st.au || auj();
    if (du > au) [du, au] = [au, du];
    return { du, au, lib: `du ${fmtDate(du)} au ${fmtDate(au)}`, annee: Number(au.slice(0, 4)) };
  }
  // Période de comparaison : la même un an plus tôt, arrêtée à la même date si la période n'est pas terminée
  function precedente(r) {
    const fin = r.au > auj() ? auj() : r.au;
    return { du: moinsUnAn(r.du), au: moinsUnAn(fin < r.du ? r.du : fin) };
  }
  const libN1 = () => (st.mode === 'annee' ? 'même période\u00a0N\u20111' : 'période\u00a0N\u20111');
  // Graduations de temps : mois (jusqu'à 36), sinon années
  function axeTemps(r) {
    const [y0, m0] = r.du.split('-').map(Number), [y1, m1] = r.au.split('-').map(Number);
    const nb = (y1 - y0) * 12 + (m1 - m0) + 1;
    if (nb > 36) {
      const keys = []; for (let y = y0; y <= y1; y++) keys.push(String(y));
      return { keys, lab: k => k, de: d => jour(d).slice(0, 4), prec: k => String(Number(k) - 1) };
    }
    const keys = [];
    for (let i = 0; i < nb; i++) { const y = y0 + Math.floor((m0 - 1 + i) / 12), m = (m0 - 1 + i) % 12 + 1; keys.push(`${y}-${String(m).padStart(2, '0')}`); }
    const multiAn = y0 !== y1;
    return {
      keys, de: d => jour(d).slice(0, 7),
      lab: k => MOIS[Number(k.slice(5)) - 1] + (multiAn ? ' ' + k.slice(2, 4) : ''),
      prec: k => `${Number(k.slice(0, 4)) - 1}${k.slice(4)}`,
    };
  }
  const joursPeriode = r => Math.round((new Date(r.au) - new Date(r.du)) / 864e5) + 1;

  // ---------- composants ----------
  function delta(cur, prev, upBon = true) {
    if (prev == null || cur == null) return '';
    if (!prev && !cur) return `<span class="k-d neutre" title="${esc(libN1())} : 0">= ${esc(libN1())}</span>`;
    if (!prev) return `<span class="k-d neutre">${esc(libN1())} : 0</span>`;
    const p = Math.round((cur - prev) / prev * 100);
    const sens = p > 0 ? 'up' : p < 0 ? 'down' : 'eq';
    const cls = upBon === null || sens === 'eq' ? 'neutre' : (sens === 'up') === upBon ? 'bon' : 'mauvais';
    const fl = sens === 'up' ? '▲' : sens === 'down' ? '▼' : '=';
    return `<span class="k-d ${cls}" title="${esc(libN1())} : ${esc(n1(prev))}">${fl} ${p > 0 ? '+' : ''}${p} % vs ${esc(libN1())}</span>`;
  }
  const kpi = (label, valeur, sous = '', d = '', cls = '') =>
    `<div class="dash-kpi ${cls}"><span class="k-l">${esc(label)}</span><strong class="k-v">${valeur}</strong>${sous ? `<span class="k-s">${sous}</span>` : ''}${d}</div>`;
  const kpis = list => `<div class="dash-kpis">${list.filter(Boolean).join('')}</div>`;
  const carteHtml = (titre, corps, o = {}) =>
    `<section class="dash-card${o.large ? ' wide' : ''}${o.plein ? ' full' : ''}"><h2>${esc(titre)}</h2>${o.sous ? `<p class="dash-sub">${o.sous}</p>` : ''}${corps}</section>`;
  const vide = (t = 'Aucune donnée sur la période.') => `<p class="dash-vide">${esc(t)}</p>`;
  const titreGroupe = t => `<h2 class="dash-group">${esc(t)}</h2>`;
  const grille = cartes => `<div class="dash-grid">${cartes.filter(Boolean).join('')}</div>`;

  // Barres horizontales : items [{ l, v, tip?, s? (sous-libellé) }], triées ; au-delà de top, le reste se déroule (« Tout afficher »)
  function barres(items, o = {}) {
    const fmt = o.fmt || n0;
    let list = items.filter(x => x.v > 0 || o.zero);
    if (!list.length) return vide(o.vide);
    if (o.tri !== false) list.sort((a, b) => b.v - a.v);
    const top = o.top || 10;
    const max = o.max || Math.max(...list.map(x => x.v), 0) || 1;
    const ligne = x => `<div class="hb" data-tip="${esc(x.tip || `${x.l} : ${fmt(x.v)}`)}">
      <span class="hb-l">${esc(x.l)}${x.s ? `<small>${esc(x.s)}</small>` : ''}</span>
      <span class="hb-t"><span class="hb-b" style="width:${x.v > 0 ? Math.max(1.5, Math.min(100, x.v / max * 100)) : 0}%;${x.c ? `background:${x.c}` : ''}"></span></span>
      <span class="hb-v">${esc(fmt(x.v))}</span></div>`;
    const reste = list.slice(top);
    return `<div class="hb-list">${list.slice(0, top).map(ligne).join('')}</div>${reste.length ? `<details class="hb-plus"><summary>Tout afficher (${list.length})</summary><div class="hb-list">${reste.map(ligne).join('')}</div></details>` : ''}`;
  }

  const graduation = max => {
    if (max <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(max)));
    return [1, 2, 2.5, 5, 10].map(k => k * p).find(v => v >= max) || max;
  };
  // Colonnes (empilables) : series [{ nom, c, vals }], ref (comparaison N-1, même unité, même axe) : { nom, vals }
  function colonnes(labels, series, o = {}) {
    const fmt = o.fmt || n0;
    const tot = labels.map((_, i) => sum(series, s => s.vals[i]));
    const refs = o.ref ? o.ref.vals : [];
    const max = graduation(Math.max(...tot, ...refs, 0));
    if (!tot.some(Boolean) && !refs.some(Boolean)) return vide(o.vide);
    const iMax = tot.indexOf(Math.max(...tot));
    const cols = labels.map((l, i) => {
      const tip = [l, ...series.map(s => `${series.length > 1 ? s.nom + ' : ' : ''}${fmt(s.vals[i])}`), o.ref ? `${o.ref.nom} : ${fmt(refs[i])}` : ''].filter(Boolean).join('\n');
      const segs = series.map(s => s.vals[i] > 0 ? `<span class="vc-seg" style="flex:${s.vals[i]};background:${s.c}"></span>` : '').join('');
      return `<div class="vc-col" data-tip="${esc(tip)}"><div class="vc-stack" style="height:${tot[i] / max * 100}%">${i === iMax && tot[i] ? `<span class="vc-cap">${esc(fmt(tot[i]))}</span>` : ''}${segs}</div>${o.ref ? `<span class="vc-ref" style="bottom:${refs[i] / max * 100}%"></span>` : ''}</div>`;
    }).join('');
    const leg = [...(series.length > 1 ? series.map(s => `<span><i style="background:${s.c}"></i>${esc(s.nom)}</span>`) : []),
      o.ref ? `<span><i class="ref"></i>${esc(o.ref.nom)}</span>` : ''].filter(Boolean).join('');
    const pas = labels.length > 18 ? Math.ceil(labels.length / 12) : 1;
    return `<div class="vc">
      <div class="vc-plot"><div class="vc-grid"><span data-v="${esc(fmt(max))}"></span><span data-v="${esc(fmt(max / 2))}"></span><span data-v="0"></span></div>
      <div class="vc-cols" style="--n:${labels.length}">${cols}</div></div>
      <div class="vc-x" style="--n:${labels.length}">${labels.map((l, i) => `<span>${i % pas ? '' : esc(l)}</span>`).join('')}</div>
      ${leg ? `<div class="dash-leg">${leg}</div>` : ''}</div>`;
  }

  // Barre segmentée (un tout et ses parts) : parts [{ l, v, c }]
  function segments(parts, o = {}) {
    const tot = sum(parts, p => p.v);
    if (!tot) return vide(o.vide);
    const fmt = o.fmt || n0;
    return `<div class="dseg"><div class="dseg-bar">${parts.filter(p => p.v > 0).map(p => `<span style="flex:${p.v};background:${p.c}" data-tip="${esc(`${p.l} : ${fmt(p.v)} (${pct(p.v / tot * 100)})`)}"></span>`).join('')}</div>
      <div class="dash-leg dseg-leg">${parts.map(p => `<span><i style="background:${p.c}"></i>${esc(p.l)} <b>${esc(fmt(p.v))}</b> <em>${pct(p.v / tot * 100)}</em></span>`).join('')}</div></div>`;
  }

  // Carte de chaleur jour × tranche horaire
  function chaleur(m) {
    const max = Math.max(...m.flat(), 0);
    if (!max) return vide('Aucune heure de déclenchement renseignée sur la période.');
    return `<div class="heat"><span></span>${TRANCHES.map(t => `<span class="heat-h">${esc(t)}</span>`).join('')}
      ${m.map((ligne, j) => `<span class="heat-j">${JOURS[j]}</span>${ligne.map((v, t) => `<span class="heat-c${v / max > 0.55 ? ' fonce' : ''}" style="--a:${v ? 0.12 + 0.88 * v / max : 0}" data-tip="${esc(`${JOURS[j]}, ${TRANCHES[t]} : ${v}`)}">${v || ''}</span>`).join('')}`).join('')}</div>`;
  }

  // Tableau dans une section dépliable : cols [{ t, f, cls }]
  // Tableau repliable. o.outils : { filtres: [{ t, tous, f(ligne) -> clé, opts: [[clé, libellé]] }], tri: [n° colonne, 1 | -1] }
  // ajoute la recherche, les filtres et le tri par les en-têtes (valeur de tri d'une colonne : c.v(ligne), null en dernier).
  function tableau(titre, cols, rows, o = {}) {
    if (!rows.length) return o.cacheVide ? '' : `<details class="dash-det"><summary>${esc(titre)} (0)</summary>${vide()}</details>`;
    const max = o.max || Infinity;
    const T = o.outils;
    const th = (c, i) => (T && c.v ? `<th class="${c.cls || ''}"><button type="button" class="dash-tri" data-col="${i}" title="Trier par ${esc(c.t)}">${esc(c.t)}<i aria-hidden="true"></i></button></th>` : `<th class="${c.cls || ''}">${esc(c.t)}</th>`);
    const td = (c, r) => { const v = T && c.v ? c.v(r) : null; return `<td class="${c.cls || ''}"${v == null ? '' : ` data-v="${esc(v)}"`}>${c.f(r)}</td>`; };
    const trF = r => (T ? T.filtres.map((x, i) => ` data-f${i}="${esc(x.f(r))}"`).join('') : '');
    const barre = T ? `<div class="dash-outils"><input type="search" data-q placeholder="Rechercher un nom…" aria-label="Rechercher un nom" autocomplete="off">
      ${T.filtres.map((x, i) => { const pris = new Set(rows.map(r => String(x.f(r)))); return `<select data-filtre="${i}" aria-label="${esc(x.t)}"><option value="">${esc(x.tous)}</option>${x.opts.filter(p => pris.has(p[0])).map(p => `<option value="${esc(p[0])}">${esc(p[1])}</option>`).join('')}</select>`; }).join('')}
      <button type="button" class="link" data-raz hidden>Effacer les filtres</button></div>` : '';
    return `<details class="dash-det"${T ? ` data-outils="${esc(titre)}" data-tri="${T.tri.join(',')}"` : ''}${o.ouvert ? ' open' : ''}><summary>${esc(titre)} (<span class="dash-nb">${rows.length}</span>)</summary>${barre}<div class="dash-tbl-wrap"><table class="dash-tbl"><thead><tr>${cols.map(th).join('')}</tr></thead>
      <tbody>${rows.slice(0, max).map(r => `<tr${o.cls ? ` class="${o.cls(r) || ''}"` : ''}${trF(r)}>${cols.map(c => td(c, r)).join('')}</tr>`).join('')}</tbody></table></div>
      ${T ? '<p class="dash-aucun muted small" hidden>Aucune ligne ne correspond aux filtres.</p>' : ''}${rows.length > max ? `<p class="muted small">${rows.length - max} ligne(s) non affichée(s).</p>` : ''}</details>`;
  }

  // Tri et filtres choisis, par tableau : conservés quand l'année ou le secteur change
  const outils = {};
  const sansAccent = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const etatOutils = det => outils[det.dataset.outils] || (outils[det.dataset.outils] = { tri: det.dataset.tri.split(',').map(Number), q: '', f: {}, ouvert: false });
  function appliquerOutils(det) {
    const E = etatOutils(det), [col, sens] = E.tri;
    const tb = det.querySelector('tbody'), L = Array.from(tb.rows);
    const val = tr => { const c = tr.cells[col]; return c && c.dataset.v !== undefined ? c.dataset.v : null; };
    const num = det.querySelectorAll('thead th')[col]?.classList.contains('num');
    L.sort((x, y) => {
      const a = val(x), b = val(y);
      if (a === null || b === null) return (a === null) - (b === null);
      return sens * (num ? a - b : a.localeCompare(b, 'fr'));
    });
    const q = sansAccent(E.q.trim());
    const actifs = Object.keys(E.f).filter(k => E.f[k]);
    let n = 0;
    L.forEach(tr => {
      const ok = (!q || sansAccent(tr.cells[0].textContent).includes(q)) && actifs.every(k => tr.dataset['f' + k] === E.f[k]);
      tr.hidden = !ok;
      if (ok) n++;
    });
    tb.append(...L);
    det.querySelectorAll('thead th').forEach((h, i) => { if (i === col) h.setAttribute('aria-sort', sens > 0 ? 'ascending' : 'descending'); else h.removeAttribute('aria-sort'); });
    const filtre = !!q || actifs.length > 0;
    det.querySelector('.dash-nb').textContent = filtre ? `${n} sur ${L.length}` : L.length;
    det.querySelector('[data-raz]').hidden = !filtre;
    det.querySelector('.dash-aucun').hidden = n > 0;
  }
  // Après chaque affichage : remet la recherche, les filtres, le tri et l'ouverture dans l'état choisi
  function restaurerOutils() {
    document.querySelectorAll('#dash-body [data-outils]').forEach(det => {
      const E = etatOutils(det);
      if (E.ouvert) det.open = true;
      det.addEventListener('toggle', () => { E.ouvert = det.open; });
      if (det.querySelectorAll('thead th').length <= E.tri[0]) E.tri = det.dataset.tri.split(',').map(Number);
      det.querySelector('[data-q]').value = E.q;
      det.querySelectorAll('[data-filtre]').forEach(s => { s.value = E.f[s.dataset.filtre] || ''; if (s.selectedIndex < 0) s.value = ''; E.f[s.dataset.filtre] = s.value; });
      appliquerOutils(det);
    });
  }
  function clicOutils(e) {
    const det = e.target.closest('[data-outils]');
    if (!det) return false;
    const E = etatOutils(det), h = e.target.closest('.dash-tri');
    if (h) {
      const c = Number(h.dataset.col);
      // Premier appui : chiffres du plus grand au plus petit, textes de A à Z ; appui suivant : ordre inverse
      E.tri = [c, E.tri[0] === c ? -E.tri[1] : h.closest('th').classList.contains('num') ? -1 : 1];
    } else if (e.target.closest('[data-raz]')) {
      E.q = ''; E.f = {};
      det.querySelectorAll('[data-q], [data-filtre]').forEach(x => { x.value = ''; });
    } else return false;
    appliquerOutils(det);
    return true;
  }
  function saisieOutils(e) {
    const det = e.target.closest('[data-outils]');
    if (!det) return;
    if (e.target.matches('[data-q]')) etatOutils(det).q = e.target.value;
    else if (e.target.matches('[data-filtre]')) etatOutils(det).f[e.target.dataset.filtre] = e.target.value;
    else return;
    appliquerOutils(det);
  }

  const compter = (list, f) => { const m = {}; list.forEach(x => { const v = f(x); (Array.isArray(v) ? v : [v]).forEach(k => { if (k !== '' && k != null) m[k] = (m[k] || 0) + 1; }); }); return m; };
  const versItems = (m, lab = k => k) => Object.keys(m).map(k => ({ l: lab(k), v: m[k] }));
  const parTemps = (axe, list, f = () => 1) => { const m = {}; list.forEach(x => { const k = axe.de(x.d); m[k] = (m[k] || 0) + f(x); }); return axe.keys.map(k => m[k] || 0); };
  const parTempsPrec = (axe, list, f = () => 1) => { const m = {}; list.forEach(x => { const k = axe.de(x.d); m[k] = (m[k] || 0) + f(x); }); return axe.keys.map(k => m[axe.prec(k)] || 0); };
  const S1 = 'var(--s1)', S2 = 'var(--s2)', S3 = 'var(--s3)', S4 = 'var(--s4)', BON = 'var(--good)', MAUV = 'var(--bad)', ALERTE = 'var(--warn)', NEUTRE = 'var(--neutral)';

  // Personnel : nom (clé NOM) -> agent
  const persMap = P => { const m = {}; ((P && P.agents) || []).forEach(a => { m[a.n] = a; }); return m; };
  const nomAff = (pm, n) => { const a = pm[n]; return a ? `${a.p} ${a.n}`.trim() : String(n || '—'); };
  const actifsSecteur = (P, s) => ((P && P.agents) || []).filter(a => !s || a.s === s);

  // Questions à choix du formulaire : une carte par question
  function cartesQuestions(q, L, idx0 = 0) {
    const out = [];
    (q || []).forEach((qu, i) => {
      if (qu.k === 'note') return;
      const m = compter(L, x => x.c[i + idx0]);
      if (!Object.keys(m).length) return;
      out.push(carteHtml(qu.t, barres(versItems(m), { top: 8 }), { sous: qu.k === 'multi' ? 'Plusieurs réponses possibles' : '' }));
    });
    return out;
  }
  function kpisNotes(q, L) {
    return (q || []).map((qu, i) => {
      if (qu.k !== 'note') return '';
      const v = L.map(x => x.c[i]).filter(x => typeof x === 'number');
      if (!v.length) return '';
      return kpi(qu.t, `${n1(sum(v) / v.length)}<small> / ${qu.max || 5}</small>`, `${v.length} réponse${v.length > 1 ? 's' : ''}`);
    }).filter(Boolean);
  }
  const erreurJeu = (nom, x) => (!x ? `<p class="dash-err">${esc(nom)} : données non reçues.</p>` : x.erreur ? `<p class="dash-err">${esc(nom)} : ${esc(x.erreur)}</p>` : '');

  // ====================== Interventions ======================
  function vueItv(D, r, rp) {
    const X = D.itv, P = D.personnel;
    const e = erreurJeu('Interventions', X); if (e) return e;
    const pm = persMap(P);
    const okS = x => !st.secteur || (pm[x.cu] || {}).s === st.secteur;
    const L = X.recs.filter(x => dans(x.d, r) && okS(x)), Lp = X.recs.filter(x => dans(x.d, rp) && okS(x));
    const axe = axeTemps(r);
    const dureeOk = x => x.m != null && x.m > 0 && x.m < 72 * 60;
    const durees = L.filter(dureeOk).map(x => x.m);
    const heures = sum(durees) / 60, heuresP = sum(Lp.filter(dureeOk), x => x.m) / 60;
    const engag = sum(L, x => x.ag.length);
    const distincts = new Set(L.flatMap(x => x.ag));
    const vict = L.filter(x => x.v != null);
    const ch = X.champs || {};
    const html = [kpis([
      kpi('Interventions', n0(L.length), r.lib, delta(L.length, Lp.length, null)),
      ch.duree ? kpi('Heures d’engagement', fmtH(heures), `${durees.length} intervention${durees.length > 1 ? 's' : ''} avec heure de fin`, delta(heures, heuresP, null)) : '',
      ch.duree ? kpi('Durée médiane', fmtDuree(median(durees)), durees.length ? `de ${fmtDuree(Math.min(...durees))} à ${fmtDuree(Math.max(...durees))}` : '') : '',
      ch.engages ? kpi('Spécialistes engagés', n0(distincts.size), `${n0(engag)} engagements · ${L.length ? n1(engag / L.length) : 0} par intervention`) : '',
      ch.victimes ? kpi('Victimes', n0(sum(vict, x => x.v)), `${vict.length} intervention${vict.length > 1 ? 's' : ''} renseignée${vict.length > 1 ? 's' : ''}`) : '',
      kpi('Neige · Spéléo', `${n0(L.filter(x => x.sp === 'NEIGE').length)} · ${n0(L.filter(x => x.sp === 'ISS').length)}`, 'd’après les réponses au compte rendu'),
    ])];
    const heat = Array.from({ length: 7 }, () => Array(6).fill(0));
    L.forEach(x => { if (!x.hd) return; const j = (new Date(x.d + 'T12:00').getDay() + 6) % 7; heat[j][Math.min(5, Math.floor(Number(x.hd.slice(0, 2)) / 4))]++; });
    const tranchesD = [['< 1 h', 0, 60], ['1 h – 2 h', 60, 120], ['2 h – 4 h', 120, 240], ['4 h – 8 h', 240, 480], ['> 8 h', 480, 1e9]];
    // Taux d'engagement : spécialistes actifs du secteur engagés au moins une fois sur la période
    const tauxSect = SMPM_SECT.filter(s => !st.secteur || s === st.secteur).map(s => {
      const act = actifsSecteur(P, s), eng = act.filter(a => distincts.has(a.n)).length;
      return { l: NOM_SECTEUR[s], v: act.length ? eng / act.length * 100 : 0, tip: `${NOM_SECTEUR[s]} : ${eng} engagé(s) sur ${act.length} actif(s)` };
    });
    html.push(grille([
      carteHtml('Interventions par mois', colonnes(axe.keys.map(axe.lab), [{ nom: 'Interventions', c: S1, vals: parTemps(axe, L) }], { ref: { nom: 'N-1', vals: parTempsPrec(axe, X.recs.filter(okS)) } }), { large: true, sous: 'Le trait gris marque l’année précédente.' }),
      carteHtml('Jour et heure de déclenchement', chaleur(heat), { sous: 'Nombre d’interventions par jour de la semaine et tranche de 4 h' }),
      ch.duree ? carteHtml('Durée des interventions', barres(tranchesD.map(([l, a, b]) => ({ l, v: durees.filter(m => m >= a && m < b).length })), { tri: false, autres: false, zero: true }), { sous: 'De l’heure de début à l’heure de fin' }) : '',
      carteHtml('Communes', barres(versItems(compter(L, x => x.co)), { top: 10 })),
      carteHtml('Départements', barres(versItems(compter(L, x => x.dp)), { top: 6 })),
      ch.engages ? carteHtml('Spécialistes les plus engagés', barres(versItems(compter(L, x => x.ag), n => nomAff(pm, n)), { top: 10, autres: false })) : '',
      carteHtml('Chefs d’unité', barres(versItems(compter(L, x => x.cu), n => nomAff(pm, n)), { top: 10, autres: false })),
      ch.engages ? carteHtml('Taux d’engagement par secteur', barres(tauxSect, { fmt: pct, max: 100, tri: false, zero: true }), { sous: 'Part des spécialistes actifs engagés au moins une fois' }) : '',
      ...cartesQuestions(X.q, L),
      ch.gps ? carteHtml('Carte des interventions', `<div class="dash-map" data-map="itv"></div><p class="dash-sub">${L.filter(x => x.g).length} intervention(s) localisée(s) sur ${L.length}.</p>`, { large: true }) : '',
      ...kpisNotes(X.q, L).length ? [carteHtml('Notes moyennes', kpis(kpisNotes(X.q, L)))] : [],
    ]));
    html.push(tableau('Liste des interventions', [
      { t: 'Date', f: x => fmtDate(x.d) }, { t: 'Heure', f: x => esc(x.hd || '—') }, { t: 'Commune', f: x => esc(x.co || '—') },
      { t: 'Chef d’unité', f: x => esc(nomAff(pm, x.cu)) }, { t: 'Durée', f: x => fmtDuree(x.m), cls: 'num' }, { t: 'Engagés', f: x => n0(x.ag.length), cls: 'num' },
    ], L.slice().sort((a, b) => (a.d < b.d ? 1 : -1))));
    carteDonnees = L.filter(x => x.g).map(x => ({ g: x.g, t: `${fmtDate(x.d)} — ${x.co || ''}`, s: x.sp }));
    return html.join('');
  }

  // ====================== FMPA ======================
  function vueFmpa(D, r, rp) {
    const X = D.fmpa, P = D.personnel;
    const e = erreurJeu('FMPA', X); if (e) return e;
    const pm = persMap(P);
    const okS = x => !st.secteur || x.s === st.secteur;
    const L = X.recs.filter(x => dans(x.d, r) && okS(x)), Lp = X.recs.filter(x => dans(x.d, rp) && okS(x));
    const axe = axeTemps(r);
    const hp = x => (x.h || 0) * x.pr.length;
    const heuresP = sum(L, hp), heuresPp = sum(Lp, hp);
    const pres = L.flatMap(x => x.pr);
    const repos = pres.filter(p => p[1] === 'R').length, tt = pres.length - repos;
    const actifs = actifsSecteur(P, st.secteur);
    const parAgent = {};
    pres.forEach(p => { parAgent[p[0]] = (parAgent[p[0]] || 0) + 1; });
    const formes = actifs.filter(a => parAgent[a.n]).length;
    const sansFmpa = actifs.filter(a => !parAgent[a.n]);
    const binsN = [['0', 0, 0], ['1', 1, 1], ['2 à 3', 2, 3], ['4 à 6', 4, 6], ['7 à 10', 7, 10], ['plus de 10', 11, 1e9]];
    const html = [kpis([
      kpi('FMPA', n0(L.length), r.lib, delta(L.length, Lp.length)),
      kpi('Heures de FMPA', fmtH(sum(L, x => x.h)), `durée cumulée des manœuvres`, delta(sum(L, x => x.h), sum(Lp, x => x.h))),
      kpi('Heures de formation dispensées', fmtH(heuresP), 'durée × spécialistes présents', delta(heuresP, heuresPp)),
      kpi('Présents par FMPA', L.length ? n1(pres.length / L.length) : '—', `${n0(pres.length)} présences au total`),
      kpi('Spécialistes formés', `${n0(formes)}<small> / ${n0(actifs.length)}</small>`, `${pct(actifs.length ? formes / actifs.length * 100 : null)} des actifs ont fait au moins une FMPA`),
      ...kpisNotes(X.q, L),
    ])];
    html.push(grille([
      carteHtml('FMPA par mois', colonnes(axe.keys.map(axe.lab), [{ nom: 'FMPA', c: S1, vals: parTemps(axe, L) }], { ref: { nom: 'N-1', vals: parTempsPrec(axe, X.recs.filter(okS)) } }), { large: true, sous: 'Le trait gris marque l’année précédente.' }),
      carteHtml('Heures de formation dispensées par mois', colonnes(axe.keys.map(axe.lab), [{ nom: 'Heures', c: S1, vals: parTemps(axe, L, hp) }], { fmt: n0, ref: { nom: 'N-1', vals: parTempsPrec(axe, X.recs.filter(okS), hp) } }), { large: true, sous: 'Durée de la FMPA × nombre de présents' }),
      carteHtml('Repos ou temps de travail', segments([{ l: 'Repos', v: repos, c: S1 }, { l: 'Temps de travail', v: tt, c: S2 }]), { sous: 'Statut des présences sur la période' }),
      carteHtml('FMPA par secteur', barres(versItems(compter(L, x => x.s), k => NOM_SECTEUR[k] || k || '—').map(it => ({ ...it, tip: `${it.l} : ${it.v} FMPA` })), { top: 8 })),
      carteHtml('Assiduité des spécialistes', barres(binsN.map(([l, a, b]) => ({ l: `${l} FMPA`, v: actifs.filter(x => (parAgent[x.n] || 0) >= a && (parAgent[x.n] || 0) <= b).length })), { tri: false, autres: false, zero: true }), { sous: `Spécialistes actifs${st.secteur ? ' du secteur' : ''} selon leur nombre de FMPA` }),
      carteHtml('Lieux', barres(versItems(compter(L, x => x.l)), { top: 10 })),
      carteHtml('Chefs d’unité encadrants', barres(versItems(compter(L, x => x.cu), n => nomAff(pm, n)), { top: 10, autres: false })),
      carteHtml('Spécialistes les plus présents', barres(versItems(parAgent, n => nomAff(pm, n)), { top: 10, autres: false })),
      ...cartesQuestions(X.q, L),
    ]));
    html.push(tableau(`Spécialistes actifs sans FMPA sur la période`, [
      { t: 'Spécialiste', f: a => esc(`${a.n} ${a.p}`) }, { t: 'Secteur', f: a => esc(NOM_SECTEUR[a.s] || a.s || '—') },
    ], sansFmpa.sort((a, b) => a.n.localeCompare(b.n))));
    html.push(tableau('Liste des FMPA', [
      { t: 'Date', f: x => fmtDate(x.d) }, { t: 'Secteur', f: x => esc(NOM_SECTEUR[x.s] || x.s || '—') }, { t: 'Lieu', f: x => esc(x.l || '—') },
      { t: 'IMP3', f: x => esc(nomAff(pm, x.cu)) }, { t: 'Durée', f: x => fmtH(x.h), cls: 'num' }, { t: 'Présents', f: x => n0(x.pr.length), cls: 'num' },
    ], L.slice().sort((a, b) => (a.d < b.d ? 1 : -1))));
    return html.join('');
  }

  // ====================== Livrets ======================
  // Heures d'un agent sur la période pour des secteurs donnés (résumé mensuel du livret)
  const heuresLivret = (a, r, secteurs) => {
    const m0 = r.du.slice(0, 7), m1 = r.au.slice(0, 7);
    let h = 0;
    Object.keys(a.h || {}).forEach(k => { const [m, s] = k.split('|'); if (m >= m0 && m <= m1 && secteurs.includes(s)) h += a.h[k]; });
    return h;
  };
  const facteurQuota = r => (st.mode === 'annee' ? 1 : joursPeriode(r) / 365);
  function etatLivrets(LV) {
    if (!LV.installe) return '<p class="dash-err">Résumé des livrets pas encore calculé : l’administrateur doit exécuter installerTableauxDeBord() dans Apps Script.</p>';
    const parts = [`Livrets lus : ${LV.lus} sur ${LV.attendus}`];
    if (LV.maj) parts.push(`mis à jour le ${new Date(LV.maj).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`);
    return `<p class="dash-sub">${esc(parts.join(' · '))}${LV.lus < LV.attendus ? ' — les autres sont lus chaque heure, en arrière-plan.' : ''}</p>`;
  }
  const binsPct = [['< 25 %', 0, 25], ['25 à 50 %', 25, 50], ['50 à 75 %', 50, 75], ['75 à 100 %', 75, 100], ['≥ 100 %', 100, 1e9]];
  const couleursPct = ['var(--q1)', 'var(--q2)', 'var(--q3)', 'var(--q4)', 'var(--q5)'];

  // Corde parcourue et ressentis (a.r : [[date, mètres, { question: note }]]), sur une période ou depuis le début
  function bilanRessenti(agents, r) {
    const b = { sorties: 0, metres: 0, notes: {} };
    agents.forEach(a => (a.r || []).forEach(([d, m, n]) => {
      if (r && (d < r.du || d > r.au)) return;
      if (m) { b.sorties++; b.metres += m; }
      Object.keys(n || {}).forEach(q => { const x = b.notes[q] || (b.notes[q] = { s: 0, n: 0, max: 5 }); x.s += n[q]; x.n++; x.max = Math.max(x.max, n[q]); });
    }));
    return b;
  }
  const estAisance = q => /aisance/i.test(q);
  const libNote = q => (/appr[eé]ciation/i.test(q) ? 'Appréciation des FMPA' : q.replace(/[\s:?*]+$/, ''));
  const noteMoy = x => `${n1(x.s / x.n)} <small>/ ${x.max}</small>`;
  const kpisRessenti = (b, sous) => [
    kpi('Parcours sur corde', n0(b.sorties), sous),
    kpi('Corde parcourue', `${n0(b.metres)} <small>m</small>`, b.sorties ? `${n0(b.metres / b.sorties)} m par parcours` : sous),
    ...Object.keys(b.notes).sort().map(q => kpi(libNote(q), noteMoy(b.notes[q]), `moyenne de ${n0(b.notes[q].n)} réponse${b.notes[q].n > 1 ? 's' : ''}`)),
  ];
  const aisanceMoy = b => {
    const l = Object.keys(b.notes).filter(estAisance).map(q => b.notes[q]);
    return l.length ? sum(l, x => x.s) / sum(l, x => x.n) : null;
  };

  // Détail des longueurs de corde d'un agent, saisie par saisie, pour repérer une erreur
  function detailCorde(a) {
    const L = (a.r || []).filter(x => x[1]).sort((x, y) => (x[0] < y[0] ? 1 : -1));
    if (!L.length) return '';
    const nb = {};
    L.forEach(x => { nb[x[0]] = (nb[x[0]] || 0) + 1; });
    return `<details class="dash-agent-corde"><summary>Détail de la corde parcourue (${n0(L.length)} ligne${L.length > 1 ? 's' : ''})</summary>
      <div class="dash-tbl-wrap"><table class="dash-tbl"><thead><tr><th>Date</th><th>Origine</th><th class="num">Mètres</th></tr></thead>
      <tbody>${L.map(x => `<tr><td>${esc(fmtDate(x[0]))}${nb[x[0]] > 1 ? ' <span class="pastille moyen">même date</span>' : ''}</td><td>${x[3] === 'H' ? 'Heures FMPA' : 'Saisie des thèmes'}</td><td class="num">${n0(x[1])} m</td></tr>`).join('')}
      <tr class="dash-agent-somme"><td colspan="2">Total depuis le début</td><td class="num">${n0(sum(L, x => x[1]))} m</td></tr></tbody></table></div></details>`;
  }

  // Aisance moyenne (1 à 5) : cinq barres remplies et colorées selon la note
  function jaugeAisance(v) {
    const niv = v >= 4 ? 'bon' : v >= 3 ? 'moyen' : 'faible';
    const barres = [0, 1, 2, 3, 4].map(i => `<i style="--p:${Math.round(Math.max(0, Math.min(1, v - i)) * 100)}%"></i>`).join('');
    return `<span class="dash-ai ${niv}" role="img" aria-label="Aisance ${n1(v)} sur 5" title="Aisance ${n1(v)} sur 5"><span class="dash-ai-b">${barres}</span><small>${n1(v)}</small></span>`;
  }

  // Liste des spécialistes d'un état de validation (validé, non validé, non effectué), noms cliquables
  function listeVal(titre, cls, L, LV) {
    const tri = L.slice().sort((a, b) => `${a.n} ${a.p}`.localeCompare(`${b.n} ${b.p}`, 'fr'));
    return `<div class="val-liste"><h4><span class="pastille ${cls}">${esc(titre)} · ${n0(L.length)}</span></h4>${tri.length ? `<ul>${tri.map(a => `<li><button type="button" class="dash-agent" data-agent="${LV.agents.indexOf(a)}" title="Détail du spécialiste">${esc(`${a.n} ${a.p}`)}</button> <small class="muted">${esc(NOM_SECTEUR[a.s] || a.s || '')}</small></li>`).join('')}</ul>` : '<p class="muted small">Personne.</p>'}</div>`;
  }

  // Validations annuelles d'un agent pour l'année : état de chaque critère
  function validationsAgent(a, LV, y) {
    const crit = LV.criteres || [];
    if (!crit.length) return '';
    const v = (a.v || {})[y] || [];
    const etats = crit.map((c, k) => (a.requis && a.requis[k] === false ? ['Non requis', 'neutre'] : v[k] === 'v' ? ['Validé', 'bon'] : v[k] === 'n' ? ['Non validé', 'faible'] : ['Non effectué', 'moyen']));
    const req = crit.filter((_, k) => !(a.requis && a.requis[k] === false)).length;
    const ok = etats.filter(e => e[0] === 'Validé').length;
    return `<div class="dash-agent-val"><h3>Validations annuelles ${esc(y)} <span class="pastille ${req && ok === req ? 'bon' : 'faible'}">${n0(ok)} / ${n0(req)} requis validé${ok > 1 ? 's' : ''}</span></h3>
      <ul>${crit.map((c, k) => `<li><span class="dash-val-lib">${esc(c)}</span><span class="dash-val-d"><span class="dash-eval-slot" data-t="${esc(typeEval(c, k))}"></span><span class="pastille ${etats[k][1]}">${etats[k][0]}</span></span></li>`).join('')}</ul>
      <p class="dash-eval-info muted small"></p></div>`;
  }

  // Type d'évaluation PDF d'un critère (comme typeEval_ de Livret.gs) : CORDE, AGRES, SITE, MANOEUVRE
  const EVAL_TYPES = ['CORDE', 'AGRES', 'SITE', 'MANOEUVRE'];
  function typeEval(label, i) {
    const t = String(label || '').replace(/[Œœ]/g, 'OE').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    const k = EVAL_TYPES.filter(x => t.indexOf(x) >= 0);
    if (k.length) return k[k.length - 1] === 'CORDE' && k.length > 1 ? k.find(x => x !== 'CORDE') : k[0];
    return EVAL_TYPES[i] || '';
  }

  // Heures GFOR (hors quotas) d'un agent sur une période : a.g = [[date, heures, détail]]
  const gforDe = (a, r) => (a.g || []).filter(x => x[0] >= r.du && x[0] <= r.au);
  const gforH = (a, r) => sum(gforDe(a, r), x => Number(x[1]) || 0);

  function vueLivrets(D, r, rp) {
    const LV = D.livrets;
    const e = erreurJeu('Livrets', LV); if (e) return e;
    const f = facteurQuota(r);
    // Agents indisponibles (thème Effectifs : maladie, arrêt, suspension, abandon) : hors statistiques des livrets
    const A = LV.agents.filter(a => (!st.secteur || a.s === st.secteur) && !a.ind);
    const nbIndispo = LV.agents.filter(a => (!st.secteur || a.s === st.secteur) && a.ind).length;
    const lignes = A.map(a => {
      const h = heuresLivret(a, r, SMPM_SECT), hp = heuresLivret(a, rp, SMPM_SECT);
      const q = ((a.quotas || {}).SMPM || {}).quota * f || 0;
      const b = bilanRessenti([a], r);
      return { a, h, hp, q, p: q ? h / q * 100 : null, b, ai: aisanceMoy(b), g: gforH(a, r) };
    });
    const avecG = lignes.filter(x => x.g > 0);
    const avecQ = lignes.filter(x => x.q);
    const atteint = avecQ.filter(x => x.p >= 100).length;
    const y = String(r.annee);
    const crit = LV.criteres || [];
    // Validations annuelles : pour chaque critère requis, validé / non validé / non effectué
    const val = crit.map((c, k) => {
      const conc = A.filter(a => a.requis[k] !== false);
      const de = s => conc.filter(a => (((a.v || {})[y] || [])[k] || '') === s);
      const lv = de('v'), ln = de('n'), lx = de('');
      return { c, v: lv.length, n: ln.length, x: lx.length, lv, ln, lx };
    });
    const complets = A.filter(a => crit.length && crit.every((_, k) => a.requis[k] === false || ((a.v || {})[y] || [])[k] === 'v')).length;
    const spe = ['NEIGE', 'ISS', 'SSH', 'CAN'].map(S => {
      const conc = A.filter(a => a.quotas && a.quotas[S] && (!a.quotas[S].depuis || a.quotas[S].depuis <= r.annee));
      const ok = conc.filter(a => heuresLivret(a, r, [S]) >= (a.quotas[S].quota || 0) * f).length;
      return { S, n: conc.length, ok };
    }).filter(x => x.n);
    const axe = axeTemps(r);
    const parMois = axe.keys.map(k => sum(A, a => sum(Object.keys(a.h || {}).filter(x => { const [m, s] = x.split('|'); return SMPM_SECT.includes(s) && (axe.keys[0].length === 4 ? m.slice(0, 4) : m) === k; }), x => a.h[x])));
    const parMoisP = axe.keys.map(k => { const kp = axe.prec(k); return sum(A, a => sum(Object.keys(a.h || {}).filter(x => { const [m, s] = x.split('|'); return SMPM_SECT.includes(s) && (kp.length === 4 ? m.slice(0, 4) : m) === kp; }), x => a.h[x])); });
    const parSecteur = SMPM_SECT.filter(s => !st.secteur || s === st.secteur).map(s => {
      const l = avecQ.filter(x => x.a.s === s);
      return { l: NOM_SECTEUR[s], v: l.length ? l.filter(x => x.p >= 100).length / l.length * 100 : 0, tip: `${NOM_SECTEUR[s]} : ${l.filter(x => x.p >= 100).length} sur ${l.length} ont atteint le quota` };
    });
    // Moyennes d'heures par catégorie, chacune face à son quota. Un spécialiste SSSM a un quota à part (SSSM seul,
    // ou niveau + SSSM : Livret.gs, quotasPersonne_) : il est compté en SSSM et non en IMP2 / IMP3.
    const qualif = {};
    (((D.personnel || {}).agents) || []).forEach(p => { if (p.id) qualif[p.id] = p.q || {}; });
    const niveau = a => {
      const q = qualif[a.id] || { IMP2: a.requis[1], IMP3: a.requis[3] };
      return q.SSSM ? 'SSSM' : q.IMP3 ? 'IMP3' : q.IMP2 ? 'IMP2' : '';
    };
    const kpiMoyenne = (titre, L, cle, secteurs) => {
      if (!L.length) return '';
      const hs = L.map(a => heuresLivret(a, r, secteurs)), h = sum(hs);
      const qs = L.map(a => (Number(((a.quotas || {})[cle] || {}).quota) || 0) * f), q = sum(qs);
      const varie = qs.some(x => Math.abs(x - qs[0]) > 0.01);
      return kpi(titre, `${fmtH(h / L.length)}${q ? `<small> / ${fmtH(q / L.length)}${varie ? ' en moyenne' : ''}</small>` : ''}`,
        `${q ? `${pct(h / q * 100)} du quota · ` : ''}médiane ${fmtH(median(hs))} · ${n0(L.length)} spécialiste${L.length > 1 ? 's' : ''}`,
        delta(h, sum(L, a => heuresLivret(a, rp, secteurs))));
    };
    const qualifies = S => A.filter(a => a.quotas && a.quotas[S] && (!a.quotas[S].depuis || a.quotas[S].depuis <= r.annee));
    const moyennes = [
      ...['IMP2', 'IMP3', 'SSSM'].map(k => kpiMoyenne(`Heures SMPM par spécialiste ${k}`, A.filter(a => niveau(a) === k), 'SMPM', SMPM_SECT)),
      kpiMoyenne('Heures ISS par spécialiste', qualifies('ISS'), 'ISS', ['ISS']),
      kpiMoyenne('Heures Neige par spécialiste', qualifies('NEIGE'), 'NEIGE', ['NEIGE']),
    ].filter(Boolean);
    const html = [etatLivrets(LV), nbIndispo ? `<p class="dash-sub">${n0(nbIndispo)} spécialiste${nbIndispo > 1 ? 's' : ''} indisponible${nbIndispo > 1 ? 's' : ''} (maladie, arrêt de travail, suspension d’engagement ou abandon de la spécialité) ${nbIndispo > 1 ? 'sont exclus' : 'est exclu'} de ces statistiques.</p>` : '', kpis([
      kpi('Livrets suivis', n0(A.length), st.secteur ? `secteur ${NOM_SECTEUR[st.secteur]}` : 'personnel actif'),
      kpi('Quota SMPM atteint', pct(avecQ.length ? atteint / avecQ.length * 100 : null), `${n0(atteint)} spécialiste${atteint > 1 ? 's' : ''} sur ${n0(avecQ.length)}${f < 1 ? ' · quota proratisé à la période' : ''}`),
      kpi('Avancement médian du quota', pct(median(avecQ.map(x => x.p))), 'heures SMPM / quota personnel'),
      avecG.length ? kpi('Heures GFOR', fmtH(sum(avecG, x => x.g)), `${n0(avecG.length)} spécialiste${avecG.length > 1 ? 's' : ''} · hors quotas`) : '',
      crit.length ? kpi(`Validation annuelle ${y} complète`, pct(A.length ? complets / A.length * 100 : null), `${n0(complets)} sur ${n0(A.length)} : tous les critères requis validés`) : '',
    ])];
    if (moyennes.length) html.push(titreGroupe(`Heures moyennes par spécialiste · ${r.lib}`), kpis(moyennes));
    if (A.some(a => a.r)) {
      const b = bilanRessenti(A, r);
      html.push(titreGroupe(`Corde et ressenti en FMPA · ${r.lib}`), kpis(kpisRessenti(b, A.length ? `${n1(b.sorties / A.length)} par spécialiste` : '')));
    }
    html.push(grille([
      carteHtml('Avancement du quota SMPM', barres(binsPct.map(([l, a, b], i) => ({ l, v: avecQ.filter(x => x.p >= a && x.p < b).length, c: couleursPct[i] })), { tri: false, autres: false, zero: true }), { sous: 'Nombre de spécialistes par tranche (heures CENTRE + NORD + SUD / quota)' }),
      carteHtml('Quota atteint par secteur', barres(parSecteur, { fmt: pct, max: 100, tri: false, zero: true })),
      carteHtml('Heures SMPM inscrites par mois', colonnes(axe.keys.map(axe.lab), [{ nom: 'Heures', c: S1, vals: parMois }], { ref: { nom: 'N-1', vals: parMoisP } }), { large: true, sous: 'Somme des heures des livrets (secteurs CENTRE, NORD, SUD)' }),
      spe.length ? carteHtml('Quotas de spécialité atteints', barres(spe.map(x => ({ l: NOM_SECTEUR[x.S] || x.S, v: x.n ? x.ok / x.n * 100 : 0, s: `${x.ok} sur ${x.n} qualifiés`, tip: `${NOM_SECTEUR[x.S] || x.S} : ${x.ok} sur ${x.n} qualifiés` })), { fmt: pct, max: 100, tri: false, zero: true })) : '',
      crit.length ? carteHtml(`Validations annuelles ${y}`, val.map(x => `<details class="val-crit"><summary><p>${esc(x.c)} <span class="val-voir">Voir la liste</span></p>${segments([{ l: 'Validé', v: x.v, c: BON }, { l: 'Non validé', v: x.n, c: MAUV }, { l: 'Non effectué', v: x.x, c: NEUTRE }])}</summary>
        <div class="val-listes">${listeVal('Non validé', 'faible', x.ln, LV)}${listeVal('Non effectué', 'neutre', x.lx, LV)}${listeVal('Validé', 'bon', x.lv, LV)}</div></details>`).join(''), { large: true, sous: 'Parmi les spécialistes pour qui le critère est requis (selon leur niveau) · cliquer sur un critère pour voir qui a validé ou non' }) : '',
    ]));
    const cols = [
      { t: 'Spécialiste', v: x => `${x.a.n} ${x.a.p}`, f: x => `<button type="button" class="dash-agent" data-agent="${LV.agents.indexOf(x.a)}" title="Détail des heures">${esc(`${x.a.n} ${x.a.p}`)}</button>` }, { t: 'Secteur', v: x => NOM_SECTEUR[x.a.s] || x.a.s || null, f: x => esc(NOM_SECTEUR[x.a.s] || x.a.s || '—') },
      { t: 'Heures SMPM', v: x => x.h, f: x => fmtH(x.h), cls: 'num' }, { t: 'Quota', v: x => x.q || null, f: x => (x.q ? fmtH(x.q) : '—'), cls: 'num' },
      { t: 'Avancement', v: x => x.p, f: x => `<span class="pastille ${x.p >= 100 ? 'bon' : x.p >= 50 ? 'moyen' : 'faible'}">${pct(x.p)}</span>`, cls: 'num' },
      { t: 'Parcours corde', v: x => (x.a.r ? x.b.sorties * 1e6 + x.b.metres : null), f: x => (x.a.r ? `${n0(x.b.sorties)} · ${n0(x.b.metres)} m` : '—'), cls: 'num' },
      { t: 'Aisance', v: x => x.ai, f: x => (x.ai == null ? '—' : jaugeAisance(x.ai)), cls: 'num' },
    ].concat(avecG.length ? [{ t: 'GFOR', v: x => (x.g > 0 ? x.g : null), f: x => (x.g > 0 ? fmtH(x.g) : '—'), cls: 'num' }] : []);
    const outilsLivrets = { tri: [4, 1], filtres: [
      { t: 'Secteur', tous: 'Tous les secteurs', f: x => x.a.s || '', opts: SMPM_SECT.map(s => [s, NOM_SECTEUR[s]]) },
      { t: 'Niveau', tous: 'Tous les niveaux', f: x => niveau(x.a) || 'AUTRE', opts: [['IMP2', 'IMP2'], ['IMP3', 'IMP3'], ['SSSM', 'SSSM'], ['AUTRE', 'Autres (IMP1)']] },
      { t: 'Avancement', tous: 'Tout avancement', f: x => (x.p == null ? '' : x.p >= 100 ? '100' : x.p >= 50 ? '50' : '0'), opts: [['100', 'Quota atteint'], ['50', 'De 50 à 99 %'], ['0', 'Sous 50 %']] },
    ] };
    html.push(tableau('Spécialistes sous 50 % du quota', cols, avecQ.filter(x => x.p < 50).sort((a, b) => a.p - b.p), { ouvert: false, outils: outilsLivrets }));
    html.push(tableau('Tous les livrets', cols, lignes.slice().sort((a, b) => (a.p ?? 999) - (b.p ?? 999)), { outils: outilsLivrets }));
    return html.join('');
  }

  // Détail des heures d'un agent (thème Livrets) : ses FMPA de la période, comptées par compteur
  const COMPTEURS = [['SMPM', 'SMPM (Nord · Centre · Sud)'], ['NEIGE', 'Neige'], ['ISS', 'ISS'], ['SSH', 'SSH'], ['CAN', 'Canyon']];
  const compteurDe = s => (SMPM_SECT.includes(s) ? 'SMPM' : s || '?');
  function ouvrirAgent(i) {
    const LV = (cache.livrets || {}).d;
    const a = LV && LV.agents && LV.agents[i];
    if (!a) return;
    const r = periode(), f = facteurQuota(r);
    let d = $('#dash-agent-dlg');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'dash-agent-dlg';
      d.className = 'ann-dialog dash-agent-dlg';
      d.setAttribute('aria-label', 'Détail des heures');
      d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-fermer]')) d.close(); });
      $('#tab-cs-tableau').append(d);
    }
    const tete = `<div class="dash-agent-tete"><div><h2>${esc(`${a.p} ${a.n}`)}</h2><p class="muted small">${esc(NOM_SECTEUR[a.s] || a.s || '—')} · ${esc(r.lib)}</p></div>
      <button type="button" class="dash-agent-x" data-fermer aria-label="Fermer">×</button></div>`;
    let corps;
    if (!LV.fm || !a.f) {
      // Serveur pas encore à jour, ou agent absent de la base FMPA : heures par mois et secteur seulement
      const lignes = Object.keys(a.h || {}).filter(k => { const m = k.split('|')[0]; return m >= r.du.slice(0, 7) && m <= r.au.slice(0, 7); }).sort()
        .map(k => { const [m, s] = k.split('|'); return { m, s, h: a.h[k] }; });
      corps = `<p class="dash-err">${LV.fm ? 'Cet agent n’apparaît dans aucune FMPA de la base : heures reprises de son livret, par mois.' : 'Détail par FMPA indisponible : Dashboard.gs doit être mis à jour sur le serveur. Heures par mois :'}</p>` +
        (lignes.length ? `<table class="dash-tbl"><thead><tr><th>Mois</th><th>Secteur</th><th class="num">Heures</th></tr></thead><tbody>${lignes.map(x => `<tr><td>${esc(x.m)}</td><td>${esc(NOM_SECTEUR[x.s] || x.s)}</td><td class="num">${fmtH(x.h)}</td></tr>`).join('')}</tbody></table>` : vide('Aucune heure sur la période.'));
    } else {
      const L = a.f.map(([n, pos]) => { const x = LV.fm[n] || []; return { d: x[0], h: Number(x[1]) || 0, s: x[2], l: x[3], cu: x[4], pos }; })
        .filter(x => x.d && x.d >= r.du && x.d <= r.au).sort((x, y) => (x.d < y.d ? 1 : -1));
      const parC = {};
      L.forEach(x => { const c = compteurDe(x.s); parC[c] = (parC[c] || 0) + x.h; });
      const total = sum(L, x => x.h);
      const cles = COMPTEURS.map(c => c[0]).filter(c => parC[c] || (a.quotas && a.quotas[c] && (!a.quotas[c].depuis || a.quotas[c].depuis <= r.annee)))
        .concat(Object.keys(parC).filter(c => !COMPTEURS.some(k => k[0] === c)));
      const cartes = cles.map(c => {
        const q = a.quotas && a.quotas[c] && (!a.quotas[c].depuis || a.quotas[c].depuis <= r.annee) ? (Number(a.quotas[c].quota) || 0) * f : 0;
        const h = parC[c] || 0, p = q ? h / q * 100 : null;
        const nom = (COMPTEURS.find(k => k[0] === c) || [c, NOM_SECTEUR[c] || c])[1];
        return `<div class="dash-agent-c"><span>${esc(nom)}</span><strong>${fmtH(h)}${q ? ` <small>/ ${fmtH(q)}</small>` : ''}</strong>${p != null ? `<span class="pastille ${p >= 100 ? 'bon' : p >= 50 ? 'moyen' : 'faible'}">${pct(p)}</span>` : '<small class="muted">hors quota</small>'}</div>`;
      }).join('');
      const repos = sum(L.filter(x => x.pos === 'R'), x => x.h);
      corps = `<p class="dash-agent-total"><strong>${L.length} FMPA · ${fmtH(total)}</strong> sur la période${L.length ? ` · repos ${fmtH(repos)}, temps de travail ${fmtH(total - repos)}` : ''}</p>
        <div class="dash-agent-cs">${cartes}</div>
        <p class="muted small">Chaque FMPA compte dans le compteur de son secteur : Nord, Centre et Sud dans SMPM, les autres dans leur spécialité.${f < 1 ? ' Quotas proratisés à la période.' : ''}</p>` +
        (L.length ? `<div class="dash-tbl-wrap"><table class="dash-tbl"><thead><tr><th>Date</th><th>Compteur</th><th>Lieu</th><th>IMP3</th><th>Position</th><th class="num">Heures</th></tr></thead>
          <tbody>${L.map(x => `<tr><td>${esc(fmtDate(x.d))}</td><td>${esc(compteurDe(x.s) === 'SMPM' ? `SMPM ${NOM_SECTEUR[x.s] || x.s}` : (NOM_SECTEUR[x.s] || x.s || '—'))}</td><td>${esc(x.l || '—')}</td><td>${esc(x.cu || '—')}</td><td>${x.pos === 'R' ? 'Repos' : 'TT'}</td><td class="num">${fmtH(x.h)}</td></tr>`).join('')}
          <tr class="dash-agent-somme"><td colspan="5">Total</td><td class="num">${fmtH(total)}</td></tr></tbody></table></div>` : vide('Aucune FMPA sur la période.'));
    }
    const bloc = (titre, p) => {
      const b = bilanRessenti([a], p);
      return `<h3>${esc(titre)}</h3>${b.sorties || Object.keys(b.notes).length ? kpis(kpisRessenti(b, '')) : vide('Aucune saisie.')}`;
    };
    const ressenti = a.r ? `<div class="dash-agent-r">${bloc('Corde et ressenti depuis le début', null)}${bloc(`Corde et ressenti · ${r.lib}`, r)}
      ${detailCorde(a)}<p class="muted small">D’après les saisies validées dans le livret.</p></div>` : '<p class="muted small">Corde et ressenti : livret pas encore relu par le serveur.</p>';
    const G = gforDe(a, r).sort((x, z) => (x[0] < z[0] ? 1 : -1));
    const gfor = G.length ? `<div class="dash-agent-gfor"><h3>Heures GFOR · ${esc(r.lib)} <span class="pastille gfor">${fmtH(sum(G, x => Number(x[1]) || 0))} · hors enveloppe SMPM / FMPA</span></h3>
      <p class="small">Heures de formation hors volume horaire des recyclages : elles ne comptent ni dans les FMPA ni dans les quotas ci-dessus.</p>
      <div class="dash-tbl-wrap"><table class="dash-tbl"><thead><tr><th>Date</th><th>Détail</th><th class="num">Heures</th></tr></thead>
      <tbody>${G.map(x => `<tr><td>${esc(fmtDate(x[0]))}</td><td>${esc(x[2] || '—')}</td><td class="num">${fmtH(Number(x[1]) || 0)}</td></tr>`).join('')}</tbody></table></div></div>` : '';
    d.innerHTML = tete + validationsAgent(a, LV, String(r.annee)) + ressenti + corps + gfor;   // GFOR en dernier : à ne pas confondre avec les FMPA
    chargerEvals(a, d, String(r.annee));
    if (!d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
  }

  // ---------- Évaluations GNR (PDF du dossier de l'agent, lus par le serveur) ----------
  // Un bouton PDF dans la ligne de chaque critère des validations annuelles (année choisie).
  const evalsCache = {};
  async function chargerEvals(a, d, y) {
    const info = d.querySelector('.dash-eval-info');
    if (!info) return;
    const rendu = ev => {
      const types = (ev || {})[y] || [];
      let n = 0;
      d.querySelectorAll('.dash-eval-slot').forEach(sl => {
        if (types.indexOf(sl.dataset.t) < 0) { sl.innerHTML = ''; return; }
        n++;
        sl.innerHTML = `<button type="button" class="valid-pdf dash-eval-pdf" title="Consulter l’évaluation ${esc(y)} (PDF)">📄 PDF</button>`;
        const b = sl.firstChild;
        b.addEventListener('click', () => ouvrirEvalPdf(a.id, y, sl.dataset.t, b));
      });
      info.textContent = n ? '' : `Aucune évaluation PDF ${y} dans le dossier de ce spécialiste.`;
    };
    if (!a.id) { info.textContent = 'Évaluations PDF indisponibles : Dashboard.gs doit être mis à jour sur le serveur.'; return; }
    if (evalsCache[a.id]) return rendu(evalsCache[a.id]);
    info.textContent = 'Recherche des évaluations PDF…';
    try {
      const res = await app().api('dash_evals', { token: app().token(), id: a.id });
      evalsCache[a.id] = res.evals || {};
      if (info.isConnected) rendu(evalsCache[a.id]);
    } catch (err) {
      if (app().AUTH_ERRORS.includes(err.message)) return app().logout();
      if (info.isConnected) info.textContent = err instanceof app().NetworkError ? 'Réseau indisponible : évaluations PDF non consultables hors ligne.' : err.message;
    }
  }

  async function ouvrirEvalPdf(id, y, type, btn) {
    const win = window.open('', '_blank');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Ouverture…';
    try {
      const res = await app().api('dash_eval_pdf', { token: app().token(), id, annee: y, type });
      const bin = atob(res.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      if (win) win.location.href = url;
      else { const l = document.createElement('a'); l.href = url; l.download = res.nom || `evaluation-${y}-${type}.pdf`; l.click(); }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (win) win.close();
      if (app().AUTH_ERRORS.includes(err.message)) return app().logout();
      alert(err instanceof app().NetworkError ? 'Réseau indisponible : évaluation non consultable hors ligne.' : err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  // ====================== Neige / Spéléo ======================
  function vueSpecialite(D, r, rp, S) {
    const nom = S === 'NEIGE' ? 'Neige' : 'Spéléo (ISS)';
    const P = D.personnel, F = D.fmpa, I = voitItv() ? D.itv : null, LV = D.livrets, V = D.inv;
    const e = erreurJeu('Personnel', P); if (e) return e;
    const pm = persMap(P);
    const Q = P.agents.filter(a => a.q[S]);
    const ancien = a => (S === 'NEIGE' ? a.dn : a.di);
    const anneeRef = r.annee;
    const binsA = [['moins de 2 ans', 0, 1], ['2 à 5 ans', 2, 5], ['6 à 10 ans', 6, 10], ['plus de 10 ans', 11, 999]];
    const axe = axeTemps(r);
    const html = [];
    const cartes = [];
    const kp = [
      kpi(`Spécialistes ${nom}`, n0(Q.length), `${pct(P.agents.length ? Q.length / P.agents.length * 100 : null)} du personnel actif`),
      kpi('Dont chefs d’unité (IMP3)', n0(Q.filter(a => a.q.IMP3).length), `IMP2 : ${n0(Q.filter(a => a.q.IMP2 && !a.q.IMP3).length)}`),
    ];
    cartes.push(carteHtml('Spécialistes qualifiés par secteur', barres(versItems(compter(Q, a => a.s), k => NOM_SECTEUR[k] || k || '—'), { top: 8 })));
    cartes.push(carteHtml('Ancienneté de la qualification', barres([...binsA.map(([l, a, b]) => ({ l, v: Q.filter(x => ancien(x) && anneeRef - ancien(x) >= a && anneeRef - ancien(x) <= b).length })), { l: 'année inconnue', v: Q.filter(x => !ancien(x)).length }], { tri: false, autres: false, zero: true }), { sous: `Au ${r.annee}, d’après l’année de qualification de la liste du personnel` }));

    if (F && !F.erreur) {
      const ok = x => x.s === S;
      const L = F.recs.filter(x => ok(x) && dans(x.d, r)), Lp = F.recs.filter(x => ok(x) && dans(x.d, rp));
      const hp = x => (x.h || 0) * x.pr.length;
      const parAgent = {}; L.forEach(x => x.pr.forEach(p => { parAgent[p[0]] = (parAgent[p[0]] || 0) + 1; }));
      const formes = Q.filter(a => parAgent[a.n]).length;
      kp.push(kpi(`FMPA ${nom}`, n0(L.length), `${fmtH(sum(L, x => x.h))} de manœuvre`, delta(L.length, Lp.length)));
      kp.push(kpi('Heures de formation dispensées', fmtH(sum(L, hp)), 'durée × présents', delta(sum(L, hp), sum(Lp, hp))));
      kp.push(kpi('Qualifiés présents en FMPA', `${n0(formes)}<small> / ${n0(Q.length)}</small>`, 'au moins une FMPA de la spécialité'));
      cartes.push(carteHtml(`FMPA ${nom} par mois`, colonnes(axe.keys.map(axe.lab), [{ nom: 'FMPA', c: S1, vals: parTemps(axe, L) }], { ref: { nom: 'N-1', vals: parTempsPrec(axe, F.recs.filter(ok)) } }), { large: true, sous: `FMPA déclarées dans le secteur ${S}` }));
      cartes.push(carteHtml('Lieux de FMPA', barres(versItems(compter(L, x => x.l)), { top: 8 })));
      cartes.push(carteHtml('Spécialistes les plus présents', barres(versItems(parAgent, n => nomAff(pm, n)), { top: 10, autres: false })));
    } else cartes.push(carteHtml('FMPA', erreurJeu('FMPA', F)));

    if (LV && !LV.erreur && LV.installe) {
      const f = facteurQuota(r);
      const conc = LV.agents.filter(a => !a.ind && a.quotas && a.quotas[S] && (!a.quotas[S].depuis || a.quotas[S].depuis <= r.annee));
      const lignes = conc.map(a => { const h = heuresLivret(a, r, [S]); const q = (a.quotas[S].quota || 0) * f; return { a, h, q, p: q ? h / q * 100 : null }; });
      const ok = lignes.filter(x => x.p >= 100).length;
      kp.push(kpi(`Quota ${nom} atteint`, pct(lignes.length ? ok / lignes.length * 100 : null), `${n0(ok)} sur ${n0(lignes.length)}${f < 1 ? ' · quota proratisé' : ''}`));
      cartes.push(carteHtml(`Avancement du quota ${nom}`, barres(binsPct.map(([l, a, b], i) => ({ l, v: lignes.filter(x => x.p != null && x.p >= a && x.p < b).length, c: couleursPct[i] })), { tri: false, autres: false, zero: true }), { sous: 'Heures du livret dans le secteur de la spécialité / quota' }));
      html.push(tableau(`Qualifiés sous 50 % du quota ${nom}`, [
        { t: 'Spécialiste', f: x => esc(`${x.a.n} ${x.a.p}`) }, { t: 'Secteur', f: x => esc(NOM_SECTEUR[x.a.s] || x.a.s || '—') },
        { t: 'Heures', f: x => fmtH(x.h), cls: 'num' }, { t: 'Quota', f: x => fmtH(x.q), cls: 'num' }, { t: 'Avancement', f: x => pct(x.p), cls: 'num' },
      ], lignes.filter(x => x.p != null && x.p < 50).sort((a, b) => a.p - b.p)));
    }

    if (I && !I.erreur) {
      const ok = x => x.sp === S;
      const L = I.recs.filter(x => ok(x) && dans(x.d, r)), Lp = I.recs.filter(x => ok(x) && dans(x.d, rp));
      kp.push(kpi(`Interventions ${nom}`, n0(L.length), 'd’après les réponses au compte rendu', delta(L.length, Lp.length, null)));
      cartes.push(carteHtml(`Interventions ${nom} par mois`, colonnes(axe.keys.map(axe.lab), [{ nom: 'Interventions', c: S1, vals: parTemps(axe, L) }], { ref: { nom: 'N-1', vals: parTempsPrec(axe, I.recs.filter(ok)) } }), { large: true }));
      if (L.length) cartes.push(carteHtml('Communes', barres(versItems(compter(L, x => x.co)), { top: 8 })));
    }

    if (V && !V.erreur) {
      const C = V.cordes.filter(c => c.f === S && c.st !== 'inactive');
      if (C.length) {
        kp.push(kpi(`Cordes ${nom}`, n0(C.length), `${n0(C.filter(c => c.st === 'a_surveiller' || c.an).length)} à surveiller ou signalée(s)`));
        cartes.push(carteHtml(`État des cordes ${nom}`, segments([
          { l: 'En service', v: C.filter(c => c.st === 'en_service' && !c.an).length, c: BON },
          { l: 'À surveiller ou signalée', v: C.filter(c => c.st === 'a_surveiller' || c.an).length, c: ALERTE },
        ])));
      }
    }
    if (S === 'NEIGE' && D.neige && !D.neige.erreur) {
      const L = D.neige.recs.filter(x => dans(x.d, r)), Lp = D.neige.recs.filter(x => dans(x.d, rp));
      const faites = L.filter(x => x.man === 'fait');
      const incomplets = L.filter(x => !x.inv || !x.man || !x.itv || !x.clos);
      kp.push(kpi('Postes neige', n0(L.length), `${n0(L.filter(x => x.clos).length)} fermé(s)`, delta(L.length, Lp.length)));
      kp.push(kpi('Manœuvres en poste', n0(faites.length), `${fmtH(sum(faites, x => x.mh))} · ${n0(L.filter(x => x.man === 'non_realise').length)} non réalisée(s)`));
      kp.push(kpi('Inventaires de poste', n0(L.filter(x => x.inv === 'fait').length), `${n0(L.filter(x => x.inv === 'non_realise').length)} non réalisé(s)`));
      cartes.push(carteHtml('Postes neige par mois', colonnes(axe.keys.map(axe.lab), [{ nom: 'Postes', c: S1, vals: parTemps(axe, L) }], { ref: { nom: 'N-1', vals: parTempsPrec(axe, D.neige.recs) } }), { large: true, sous: 'Gardes postées du Mont Serein' }));
      cartes.push(carteHtml('Chefs de poste', barres(versItems(compter(L, x => x.c)), { top: 8, autres: false })));
      html.push(tableau('Postes neige de la période', [
        { t: 'Date', f: x => esc(fmtDate(x.d) + ' ' + (x.h || '')) }, { t: 'Chef de poste', f: x => esc(x.c) }, { t: 'Présents', f: x => esc((x.pr || []).join(', ')) },
        { t: 'Inventaire', f: x => (x.inv === 'fait' ? 'Fait' : x.inv ? 'Non réalisé' : '—') },
        { t: 'Manœuvre', f: x => (x.man === 'fait' ? fmtH(x.mh) : x.man ? 'Non réalisée' : '—') },
        { t: 'Interventions', f: x => (x.itv === 'oui' ? 'Oui' : x.itv ? 'Aucune' : '—') },
        { t: 'État', f: x => (x.clos ? 'Fermé' : 'Ouvert') },
      ], L.slice().sort((a, b) => (a.d < b.d ? 1 : -1))));
      if (incomplets.length) kp.push(kpi('Postes à compléter', n0(incomplets.length), 'rubrique manquante ou poste non fermé'));
    }

    html.unshift(kpis(kp), grille(cartes));
    return html.join('');
  }

  // ====================== Effectifs ======================
  // Photographie du personnel actif (liste du personnel), sans notion de période : par secteur et par fonction.
  // Chaque spécialiste est compté une seule fois, à sa fonction la plus élevée (IMP3, sinon IMP2, sinon autre).
  const FONCTIONS = [
    { id: 'IMP3', nom: 'IMP3 – chefs d’unité', court: 'IMP3', c: S1 },
    { id: 'IMP2', nom: 'IMP2 – équipiers', court: 'IMP2', c: S2 },
    { id: 'AUTRE', nom: 'Ni IMP2 ni IMP3', court: 'Autres', c: NEUTRE },
  ];
  const fonctionDe = a => (a.q && a.q.IMP3 ? 'IMP3' : a.q && a.q.IMP2 ? 'IMP2' : 'AUTRE');
  // Indisponibilité (Dashboard.gs, action dash_indispo) : l'agent reste dans les effectifs mais sort des statistiques des livrets
  const INDISPO = [['', 'Disponible'], ['maladie', 'Maladie'], ['arret', 'Arrêt de travail'], ['suspension', 'Suspension d’engagement'], ['abandon', 'Abandon de la spécialité']];
  const libIndispo = v => (INDISPO.find(x => x[0] === v) || INDISPO[0])[1];
  const clsIndispo = a => (a.ind ? `indispo-${a.ind}` : '');   // code couleur : maladie orange, arrêt rouge, suspension violet, abandon gris
  const nomIndispo = a => `${esc(`${a.n} ${a.p || ''}`.trim())}${a.ind ? ` <span class="pastille-indispo ${a.ind}">${esc(libIndispo(a.ind))}</span>` : ''}`;
  const choixIndispo = (a, P) => `<select class="dash-indispo${a.ind ? ' on ' + a.ind : ''}" data-indispo="${P.agents.indexOf(a)}" aria-label="Statut de ${esc(`${a.n} ${a.p || ''}`.trim())}">${INDISPO.map(([v, l]) => `<option value="${v}"${(a.ind || '') === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${a.ind ? ` <label class="dash-indispo-depuis">depuis le <input type="date" class="dash-indispo-date" data-indispo="${P.agents.indexOf(a)}" value="${esc(a.idd || '')}" max="${auj()}" aria-label="Date de début du statut de ${esc(`${a.n} ${a.p || ''}`.trim())}"></label>` : ''}`;
  // Changement de statut (menu) ou de date de début (champ date) d'un agent
  async function changerIndispo(el) {
    const P = (cache.personnel || {}).d;
    const a = P && P.agents && P.agents[Number(el.dataset.indispo)];
    if (!a) return;
    const date = el.classList.contains('dash-indispo-date');
    if (date && (!el.value || el.value > auj())) { el.value = a.idd || ''; $('#dash-state').textContent = 'Date de début invalide (pas de date future).'; return; }
    const statut = date ? (a.ind || '') : el.value, avant = date ? (a.idd || '') : (a.ind || '');
    // Champ date : même statut, seule la date de début change ; menu : nouveau statut, daté du jour
    const depuis = date ? el.value : '';
    el.disabled = true;
    $('#dash-state').textContent = 'Enregistrement…';
    try {
      const res = await app().api('dash_indispo', { token: app().token(), id: a.id || '', nom: a.n, statut, depuis });
      a.ind = res.ind || ''; a.idd = res.idd || '';
      const LV = (cache.livrets || {}).d;
      if (LV && LV.agents) LV.agents.forEach(x => { if ((a.id && x.id === a.id) || (!a.id && x.n === a.n && x.p === a.p)) x.ind = a.ind; });
      const qui = `${a.n} ${a.p || ''}`.trim();
      $('#dash-state').textContent = date ? `${qui} : ${libIndispo(a.ind).toLowerCase()} depuis le ${fmtDate(a.idd)}.`
        : a.ind ? `${qui} : ${libIndispo(a.ind).toLowerCase()} — retiré des statistiques des livrets.` : `${qui} : de nouveau disponible.`;
      rendre();
    } catch (e) {
      if ((app().AUTH_ERRORS || []).includes(e.message)) { app().logout(); return; }
      el.value = avant; el.disabled = false;
      $('#dash-state').textContent = e instanceof app().NetworkError ? app().netLabel() + ' : statut non enregistré.' : e.message;
    }
  }
  function vueEffectifs(D) {
    const P = D.personnel;
    const e = erreurJeu('Personnel', P); if (e) return e;
    const A = actifsSecteur(P, st.secteur);
    const parF = f => A.filter(a => fonctionDe(a) === f).length;
    const autres = [...new Set(A.map(a => a.s).filter(s => s && !SMPM_SECT.includes(s)))].sort();
    const secteurs = [...SMPM_SECT.filter(s => !st.secteur || s === st.secteur), ...autres];
    if (A.some(a => !a.s)) secteurs.push('');
    const nomS = s => (s ? NOM_SECTEUR[s] || s : 'Sans secteur');
    const lignes = secteurs.map(s => {
      const L = A.filter(a => (a.s || '') === s);
      const o = { s, nom: nomS(s), tot: L.length, L };
      FONCTIONS.forEach(f => { o[f.id] = L.filter(a => fonctionDe(a) === f.id).length; });
      return o;
    });
    const tous = A.length;
    const indispo = A.filter(a => a.ind);
    const part = v => (tous ? ` · ${pct(v / tous * 100)}` : '');
    const kp = [
      kpi('Personnel actif', n0(tous), st.secteur ? `secteur ${esc(NOM_SECTEUR[st.secteur])}` : 'toute l’unité'),
      ...FONCTIONS.map(f => kpi(f.nom, n0(parF(f.id)), (f.id === 'IMP2' ? 'titulaires de l’IMP2 sans l’IMP3' : f.id === 'IMP3' ? 'titulaires de l’IMP3' : 'IMP1 ou en formation') + part(parF(f.id)))),
      kpi('Agents indisponibles', n0(indispo.length), INDISPO.slice(1).map(([v, l]) => ({ l, n: indispo.filter(a => a.ind === v).length })).filter(x => x.n).map(x => `${n0(x.n)} ${esc(x.l.toLowerCase())}`).concat(['exclus des statistiques des livrets']).join(' · '), '', indispo.length ? 'k-alerte' : ''),
    ];
    const ratio = l => (l.IMP3 ? n1(l.IMP2 / l.IMP3) : '—');
    const cartes = [
      carteHtml('Effectifs par secteur et par fonction', colonnes(lignes.map(l => l.nom), FONCTIONS.map(f => ({ nom: f.court, c: f.c, vals: lignes.map(l => l[f.id]) }))), { large: true, sous: 'Personnel actif, chacun compté à sa fonction la plus élevée' }),
      carteHtml('Répartition par fonction', segments(FONCTIONS.map(f => ({ l: f.court, v: parF(f.id), c: f.c })))),
      carteHtml('Chefs d’unité (IMP3) par secteur', barres(lignes.map(l => ({ l: l.nom, v: l.IMP3, s: `${n0(l.tot)} actifs` })), { tri: false, zero: true, autres: false })),
    ];
    const tot = { nom: 'Total', tot: tous }; FONCTIONS.forEach(f => { tot[f.id] = parF(f.id); });
    const tbl = `<section class="dash-card full"><h2>Tableau des effectifs</h2><div class="dash-tbl-wrap"><table class="dash-tbl"><thead><tr><th>Secteur</th><th class="num">Actifs</th>${FONCTIONS.map(f => `<th class="num">${esc(f.court)}</th>`).join('')}<th class="num">IMP2 par IMP3</th></tr></thead>
      <tbody>${lignes.map(l => `<tr><td>${esc(l.nom)}</td><td class="num">${n0(l.tot)}</td>${FONCTIONS.map(f => `<td class="num">${n0(l[f.id])}</td>`).join('')}<td class="num">${ratio(l)}</td></tr>`).join('')}
      ${lignes.length > 1 ? `<tr class="dash-tot"><td><strong>Total</strong></td><td class="num"><strong>${n0(tot.tot)}</strong></td>${FONCTIONS.map(f => `<td class="num"><strong>${n0(tot[f.id])}</strong></td>`).join('')}<td class="num"><strong>${ratio(tot)}</strong></td></tr>` : ''}</tbody></table></div></section>`;
    const ordreF = { IMP3: 0, IMP2: 1, AUTRE: 2 };
    const libF = id => FONCTIONS.find(f => f.id === id).court;
    const listes = lignes.filter(l => l.tot).map(l => tableau(`Personnel actif – ${l.nom}`, [
      { t: 'Spécialiste', f: nomIndispo }, { t: 'Fonction', f: a => esc(libF(fonctionDe(a))) },
      { t: 'Statut', f: a => choixIndispo(a, P) },
    ], l.L.slice().sort((a, b) => ordreF[fonctionDe(a)] - ordreF[fonctionDe(b)] || String(a.n).localeCompare(String(b.n), 'fr')), { cacheVide: true, cls: clsIndispo }));
    const tblIndispo = tableau('Agents indisponibles', [
      { t: 'Spécialiste', f: nomIndispo }, { t: 'Secteur', f: a => esc(nomS(a.s)) }, { t: 'Statut', f: a => choixIndispo(a, P) },
    ], indispo.slice().sort((a, b) => String(a.n).localeCompare(String(b.n), 'fr')), { cacheVide: true, ouvert: true, cls: clsIndispo });
    return kpis(kp) + grille(cartes) + grille([tbl]) + tblIndispo
      + (listes.length ? titreGroupe('Liste par secteur') + '<p class="dash-sub">Colonne « Statut » : placer un agent en maladie, en arrêt de travail, en suspension d’engagement ou en abandon de la spécialité le retire des statistiques des livrets individuels (il reste compté dans les effectifs).</p>' + listes.join('') : '');
  }

  // ====================== Inventaires ======================
  function vueInv(D, r, rp) {
    const V = D.inv;
    const e = erreurJeu('Inventaires', V); if (e) return e;
    const vm = {}; V.veh.forEach(v => { vm[v.c] = v; });
    const okV = code => !st.secteur || (vm[code] || {}).s === st.secteur;
    const okS = s => !st.secteur || s === st.secteur;
    const L = V.inv.filter(x => dans(x.d, r) && okV(x.v)), Lp = V.inv.filter(x => dans(x.d, rp) && okV(x.v));
    const conf = L.filter(x => !x.e).length, confP = Lp.filter(x => !x.e).length;
    const ouvertes = V.al.filter(a => a.st !== 'close' && okS(a.s || (vm[a.v] || {}).s));
    const alP = V.al.filter(a => dans(a.d, r) && okS(a.s || (vm[a.v] || {}).s));
    const closes = alP.filter(a => a.st === 'close' && a.cl);
    const delais = closes.map(a => (new Date(a.cl) - new Date(a.d)) / 864e5).filter(x => x >= 0);
    const C = V.cordes.filter(c => c.st !== 'inactive' && okS(c.s));
    const axe = axeTemps(r);
    const conts = V.cont.filter(c => okV(c.v));
    const dernier = {};
    V.inv.forEach(i => { const j = jour(i.d); if (j <= r.au && (!dernier[i.c] || j > dernier[i.c])) dernier[i.c] = j; });
    const refJour = r.au > auj() ? auj() : r.au;
    const age = c => (dernier[c.id] ? Math.round((new Date(refJour) - new Date(dernier[c.id])) / 864e5) : null);
    const fr = { a: 0, b: 0, c: 0, d: 0 };
    conts.forEach(c => { const g = age(c); if (g == null) fr.d++; else if (g <= 30) fr.a++; else if (g <= 90) fr.b++; else fr.c++; });
    const SU = V.su.filter(s => dans(s.d, r));
    const html = [kpis([
      kpi('Inventaires réalisés', n0(L.length), r.lib, delta(L.length, Lp.length)),
      kpi('Taux de conformité', pct(L.length ? conf / L.length * 100 : null), `${n0(L.length - conf)} non conforme${L.length - conf > 1 ? 's' : ''}`, delta(L.length ? conf / L.length * 100 : null, Lp.length ? confP / Lp.length * 100 : null)),
      kpi('Alertes ouvertes', n0(ouvertes.length), 'à ce jour', '', ouvertes.length ? 'k-alerte' : ''),
      kpi('Alertes sur la période', n0(alP.length), `${n0(closes.length)} close${closes.length > 1 ? 's' : ''}`),
      kpi('Délai moyen de clôture', delais.length ? `${n1(sum(delais) / delais.length)} j` : '—', 'alertes de la période closes'),
      kpi('Contenants à jour', pct(conts.length ? fr.a / conts.length * 100 : null), `inventoriés depuis moins de 30 jours (${n0(fr.a)} sur ${n0(conts.length)})`),
      C.length ? kpi('Cordes en service', n0(C.length), `${n0(C.filter(c => c.st === 'a_surveiller' || c.an).length)} à surveiller ou signalée(s)`) : '',
    ])];
    const parVeh = V.veh.filter(v => okV(v.c)).map(v => { const l = L.filter(x => x.v === v.c); return { l: v.l, v: l.length, tip: `${v.l} : ${l.length} inventaire(s), ${l.filter(x => x.e).length} non conforme(s)${l.length ? `, conformité ${pct(l.filter(x => !x.e).length / l.length * 100)}` : ""}` }; });
    const typesSuivi = ['OPS', 'FMPA', 'INVENTAIRE'];
    const topCordes = C.map(c => ({ l: `${c.f} n° ${c.n}`, v: (c.cpt.OPS || 0) + (c.cpt.FMPA || 0), s: NOM_SECTEUR[c.s] || '', tip: `${c.f} n° ${c.n} : ${c.cpt.OPS || 0} OPS, ${c.cpt.FMPA || 0} FMPA` }));
    html.push(grille([
      carteHtml('Inventaires par mois', colonnes(axe.keys.map(axe.lab), [{ nom: 'Conformes', c: BON, vals: parTemps(axe, L.filter(x => !x.e)) }, { nom: 'Non conformes', c: MAUV, vals: parTemps(axe, L.filter(x => x.e)) }], { ref: { nom: 'Total N-1', vals: parTempsPrec(axe, V.inv.filter(x => okV(x.v))) } }), { large: true }),
      carteHtml('Fraîcheur des inventaires', segments([{ l: '≤ 30 j', v: fr.a, c: BON }, { l: '31 à 90 j', v: fr.b, c: ALERTE }, { l: '> 90 j', v: fr.c, c: MAUV }, { l: 'Jamais', v: fr.d, c: NEUTRE }]), { sous: `Dernier inventaire de chaque contenant au ${fmtDate(refJour)}` }),
      carteHtml('Inventaires par véhicule', barres(parVeh, { tri: false, zero: true })),
      carteHtml('Occasion de l’inventaire', barres(versItems(compter(L, x => x.x), k => CONTEXTES[k] || k), { top: 6 })),
      carteHtml('Alertes de la période par type', barres(versItems(compter(alP, a => a.t), k => (k ? k.charAt(0).toUpperCase() + k.slice(1) : '—')), { top: 6 })),
      C.length ? carteHtml('État des cordes', segments([
        { l: 'En service', v: C.filter(c => c.st === 'en_service' && !c.an).length, c: BON },
        { l: 'À surveiller ou signalée', v: C.filter(c => c.st === 'a_surveiller' || c.an).length, c: ALERTE },
      ])) : '',
      C.length ? carteHtml('Cordes par famille', barres(versItems(compter(C, c => c.f)), { top: 6 })) : '',
      carteHtml('Utilisations de cordes par mois', colonnes(axe.keys.map(axe.lab), typesSuivi.map((t, i) => ({ nom: t === 'INVENTAIRE' ? 'Contrôle d’inventaire' : t === 'OPS' ? 'Intervention (OPS)' : 'Formation (FMPA)', c: [S1, S2, S3][i], vals: parTemps(axe, SU.filter(s => s.t === t), s => s.n) }))), { large: true, sous: 'Nombre de cordes déclarées utilisées, mois par mois' }),
      C.length ? carteHtml('Cordes les plus utilisées', barres(topCordes, { top: 10, autres: false }), { sous: 'Nombre d’utilisations en intervention et en formation depuis la mise en service' }) : '',
    ]));
    html.push(tableau('Alertes ouvertes', [
      { t: 'Date', f: a => fmtDate(jour(a.d)) }, { t: 'Objet', f: a => esc(a.l || a.t) }, { t: 'Véhicule', f: a => esc((vm[a.v] || {}).l || a.v || '—') }, { t: 'Statut', f: a => esc(a.st || '—') },
    ], ouvertes.slice().sort((a, b) => (a.d < b.d ? -1 : 1))));
    html.push(tableau('Dernier inventaire par contenant — touchez un contenant pour voir son inventaire type et ses derniers contrôles', [
      { t: 'Véhicule', f: c => esc((vm[c.v] || {}).l || c.v) }, { t: 'Contenant', f: c => `<button type="button" class="link" data-cont="${esc(c.id)}" title="Inventaire type et derniers contrôles">${esc(c.n)}</button>` },
      { t: 'Dernier inventaire', f: c => fmtDate(dernier[c.id]) },
      { t: 'Ancienneté', f: c => { const g = age(c); return g == null ? '<span class="pastille faible">jamais</span>' : `<span class="pastille ${g <= 30 ? 'bon' : g <= 90 ? 'moyen' : 'faible'}">${g} j</span>`; }, cls: 'num' },
    ], conts.slice().sort((a, b) => (age(b) ?? 1e6) - (age(a) ?? 1e6))));
    return html.join('');
  }

  // ====================== Espace GST : Matériel et Cordes ======================
  // Tableaux téléchargeables (CSV pour tableur) : nom -> { fichier, lignes }
  const csvJeux = {};
  function csvBouton(nom, fichier, lignes) {
    csvJeux[nom] = { fichier, lignes };
    return `<p class="dash-csv-l"><button type="button" class="link" data-csv="${esc(nom)}">Télécharger (CSV, tableur)</button></p>`;
  }
  function telechargerCsv(nom) {
    const j = csvJeux[nom];
    if (!j) return;
    const c = v => { const s = String(v == null ? '' : v); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const blob = new Blob(['﻿' + j.lignes.map(l => l.map(c).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = j.fichier;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const ctxInv = V => {
    const vm = {}, cm = {};
    V.veh.forEach(v => { vm[v.c] = v; });
    V.cont.forEach(c => { cm[c.id] = c; });
    const okV = code => !st.secteur || (vm[code] || {}).s === st.secteur;
    return { vm, cm, okV, okC: id => !!cm[id] && okV(cm[id].v), veh: id => (vm[(cm[id] || {}).v] || {}).l || (cm[id] || {}).v || '—', cont: id => (cm[id] || {}).n || id };
  };

  function vueMat(D, r, rp) {
    const V = D.inv, G = D.gst;
    const e = erreurJeu('Inventaires', V) || erreurJeu('Matériel', G); if (e) return e;
    const X = ctxInv(V);
    const L = G.lig.filter(x => !x.o && dans(x.d, r) && X.okC(x.c)), Lp = G.lig.filter(x => !x.o && dans(x.d, rp) && X.okC(x.c));
    const U = L.filter(x => x.u), Up = Lp.filter(x => x.u);
    const E = L.filter(x => x.r !== x.t), Ep = Lp.filter(x => x.r !== x.t);
    const M = G.manq.filter(x => X.okC(x.c));
    const Mm = M.filter(x => x.r < x.t), Ms = M.filter(x => x.r > x.t);
    const axe = axeTemps(r);
    const nbC = new Set(Mm.map(x => x.c)).size;
    const html = [kpis([
      kpi('Articles manquants aujourd’hui', n0(Mm.length), `${n0(sum(Mm, x => x.t - x.r))} pièce(s) à retrouver ou remplacer, dans ${n0(nbC)} contenant(s), d’après le dernier inventaire`, '', Mm.length ? 'k-alerte' : ''),
      Ms.length ? kpi('Articles en trop aujourd’hui', n0(Ms.length), 'plus de pièces que prévu dans le contenant') : '',
      kpi('Matériel utilisé', n0(U.length), `${n0(U.filter(x => x.u === 'OPS').length)} fois en intervention (OPS) · ${n0(U.filter(x => x.u === 'FMPA').length)} fois en formation (FMPA), ${r.lib}`, delta(U.length, Up.length, null)),
      kpi('Écarts constatés', n0(E.length), `articles absents ou en trop lors d’un inventaire, ${r.lib}`, delta(E.length, Ep.length, false)),
      kpi('Remarques sur le matériel', n0(L.filter(x => x.rq).length), `commentaires laissés pendant les inventaires, ${r.lib}`),
    ])];
    const manqParVeh = versItems(compter(Mm, x => X.veh(x.c)));
    html.push(grille([
      carteHtml('Utilisation du matériel par mois', colonnes(axe.keys.map(axe.lab), [
        { nom: 'Intervention (OPS)', c: S1, vals: parTemps(axe, U.filter(x => x.u === 'OPS')) },
        { nom: 'Formation (FMPA)', c: S2, vals: parTemps(axe, U.filter(x => x.u === 'FMPA')) },
      ]), { large: true, sous: 'Nombre d’articles déclarés « utilisés » lors des inventaires, mois par mois' }),
      carteHtml('Matériel le plus utilisé', barres(versItems(compter(U, x => x.a)), { top: 10 }), { sous: 'Nombre de fois où l’article a servi sur la période' }),
      carteHtml('Articles le plus souvent manquants ou en trop', barres(versItems(compter(E, x => x.a)), { top: 10 }), { sous: 'Nombre d’inventaires de la période où la quantité n’était pas la bonne' }),
      carteHtml('Articles manquants aujourd’hui, par véhicule', barres(manqParVeh, { vide: 'Aucun article manquant au dernier inventaire.' })),
    ]));
    const triM = M.slice().sort((a, b) => X.veh(a.c).localeCompare(X.veh(b.c), 'fr') || X.cont(a.c).localeCompare(X.cont(b.c), 'fr', { numeric: true }) || a.a.localeCompare(b.a, 'fr'));
    html.push(tableau('Liste du matériel manquant ou en trop aujourd’hui', [
      { t: 'Véhicule', f: x => esc(X.veh(x.c)) }, { t: 'Contenant', f: x => esc(X.cont(x.c)) }, { t: 'Article', f: x => esc(x.a) },
      { t: 'Présent / prévu', f: x => `${n0(x.r)} / ${n0(x.t)}`, cls: 'num' },
      { t: 'Écart', f: x => `<span class="pastille ${x.r < x.t ? 'faible' : 'moyen'}">${x.r < x.t ? `manque ${n0(x.t - x.r)}` : `${n0(x.r - x.t)} en trop`}</span>` },
      { t: 'Constaté le', f: x => fmtDate(jour(x.d)) }, { t: 'Remarque', f: x => esc(x.rq || '') },
    ], triM, { ouvert: true }) + (triM.length ? csvBouton('manquants', `Materiel_manquant_SMPM84_${auj()}.csv`,
      [['Véhicule', 'Contenant', 'Article', 'Présent', 'Prévu', 'Écart (négatif = manque)', 'Constaté le', 'Remarque']]
        .concat(triM.map(x => [X.veh(x.c), X.cont(x.c), x.a, x.r, x.t, x.r - x.t, fmtDate(jour(x.d)), x.rq || '']))) : ''));
    const triL = L.slice().sort((a, b) => (a.d < b.d ? 1 : -1));
    html.push(tableau('Historique de la période : matériel utilisé, écarts et remarques', [
      { t: 'Date', f: x => fmtDate(jour(x.d)) }, { t: 'Véhicule', f: x => esc(X.veh(x.c)) }, { t: 'Contenant', f: x => esc(X.cont(x.c)) },
      { t: 'Article', f: x => esc(x.a) }, { t: 'Utilisé en', f: x => esc(x.u === 'OPS' ? 'Intervention (OPS)' : x.u === 'FMPA' ? 'Formation (FMPA)' : x.u || '') },
      { t: 'Présent / prévu', f: x => (x.r !== x.t ? `<span class="pastille faible">${n0(x.r)} / ${n0(x.t)}</span>` : `${n0(x.r)} / ${n0(x.t)}`), cls: 'num' },
      { t: 'Remarque', f: x => esc(x.rq || '') },
    ], triL, { max: 400 }) + (triL.length ? csvBouton('lignes', `Utilisation_materiel_SMPM84_${r.du}_${r.au}.csv`,
      [['Date', 'Véhicule', 'Contenant', 'Article', 'Utilisé en', 'Présent', 'Prévu', 'Remarque']]
        .concat(triL.map(x => [fmtDate(jour(x.d)), X.veh(x.c), X.cont(x.c), x.a, x.u || '', x.r, x.t, x.rq || '']))) : ''));
    return html.join('');
  }

  // Fiche d'un contenant (clic sur un contenant) : dernier inventaire réalisé en détail à gauche, 2 inventaires précédents à droite.
  // Action gst_contenant (Gst.gs) : espace GST, chefs de section, CTD et administrateurs.
  async function ouvrirContenant(id) {
    let d = $('#dash-cont-dlg');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'dash-cont-dlg';
      d.className = 'ann-dialog dash-cont-dlg';
      d.setAttribute('aria-label', 'Fiche du contenant');
      d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-fermer]')) d.close(); });
      $('#tab-cs-tableau').append(d);
    }
    const x = '<button type="button" class="dash-agent-x" data-fermer aria-label="Fermer">×</button>';
    d.innerHTML = `<div class="dash-agent-tete"><div><h2>Chargement de la fiche…</h2></div>${x}</div><p class="muted">Lecture du dernier inventaire et de l’historique.</p>`;
    if (!d.open) d.showModal();
    let r;
    try { r = await app().api('gst_contenant', { token: app().token(), id }); } catch (err) {
      d.innerHTML = `<div class="dash-agent-tete"><div><h2>Fiche indisponible</h2></div>${x}</div><p class="dash-err">${esc(err.message === 'Action inconnue' || /inconnue/i.test(err.message) ? 'Le serveur doit être mis à jour (Gst.gs).' : err.message)}</p>`;
      return;
    }
    const c = r.contenant, H = (r.historique || []).slice(0, 3), A = r.articles || [];
    const res = h => (h.e ? `<span class="pastille faible">${n0(h.e)} écart${h.e > 1 ? 's' : ''}</span>` : '<span class="pastille bon">conforme</span>');
    const usage = u => (u === 'OPS' ? 'utilisé en intervention (OPS)' : u === 'FMPA' ? 'utilisé en formation (FMPA)' : u ? 'utilisé (' + u + ')' : '');
    const qui = h => `<p>Réalisé par <strong>${esc(h.p || '—')}</strong>${h.cu ? ` · chef d’unité : ${esc(h.cu)}` : ''} · ${esc(CONTEXTES[h.x] || h.x)}${h.o ? ' · importé de l’ancien formulaire' : ''}</p>`;
    const [dern, ...prec] = H;
    let gauche;
    if (dern) {
      const L = dern.l || [];
      gauche = `<h3>Dernier inventaire réalisé</h3>
        <p class="dash-hist-t"><strong>${fmtDate(jour(dern.d))}</strong> ${res(dern)}</p>${qui(dern)}
        ${L.length ? `<table class="dash-tbl dash-inv-det"><thead><tr><th>Article</th><th class="num">Présent / prévu</th><th>État</th></tr></thead><tbody>${L.map(l => `<tr class="${l.r < l.t ? 'ko' : l.r > l.t ? 'plus' : ''}">
          <td>${esc(l.a)}${l.rq ? `<small>« ${esc(l.rq)} »</small>` : ''}</td><td class="num">${n0(l.r)} / ${n0(l.t)}</td>
          <td>${l.r < l.t ? `<span class="pastille faible">manque ${n0(l.t - l.r)}</span>` : l.r > l.t ? `<span class="pastille moyen">${n0(l.r - l.t)} en trop</span>` : '<span class="pastille bon">OK</span>'}${l.u ? ` <small>${esc(usage(l.u))}</small>` : ''}</td></tr>`).join('')}</tbody></table>`
          : '<p class="dash-vide">Détail des articles non enregistré pour cet inventaire.</p>'}
        ${dern.rq ? `<p class="small"><em>Remarque générale : « ${esc(dern.rq)} »</em></p>` : ''}`;
    } else {
      gauche = `<h3>Jamais inventorié</h3><p class="muted small">Contenu prévu du contenant (inventaire type) :</p>${A.length ? `<ol class="dash-carnet">${A.map(a => `<li><span>${esc(a.a)}${a.d ? `<small>${esc(a.d)}</small>` : ''}</span><strong>× ${n0(a.t)}</strong></li>`).join('')}</ol>` : '<p class="dash-vide">Aucun article enregistré.</p>'}`;
    }
    const droite = `<h3>Historique : 2 inventaires précédents</h3>${prec.length ? `<ul class="dash-hist">${prec.map(h => `<li>
        <p class="dash-hist-t"><strong>${fmtDate(jour(h.d))}</strong> ${res(h)}</p>${qui(h)}
        ${h.l && h.l.length ? `<ul class="dash-hist-l">${h.l.map(l => `<li>${esc(l.a)} : ${l.r < l.t ? `<span class="pastille faible">manque ${n0(l.t - l.r)}</span>` : l.r > l.t ? `<span class="pastille moyen">${n0(l.r - l.t)} en trop</span>` : ''} ${esc(usage(l.u))}${l.rq ? ` <em>« ${esc(l.rq)} »</em>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">Tout le matériel prévu était présent.</p>'}
        ${h.rq ? `<p class="small"><em>Remarque : « ${esc(h.rq)} »</em></p>` : ''}</li>`).join('')}</ul>` : `<p class="dash-vide">${dern ? 'Aucun inventaire précédent.' : '—'}</p>`}`;
    d.innerHTML = `<div class="dash-agent-tete"><div><h2>${esc(c.vehicule)} › ${esc(c.nom)}</h2>
        <p class="muted small">${c.secteur ? esc(NOM_SECTEUR[c.secteur] || c.secteur) + ' · ' : ''}${dern ? `dernier inventaire le ${fmtDate(jour(dern.d))} par ${esc(dern.p || '—')}` : 'jamais inventorié'}</p></div>${x}</div>
      <div class="dash-cont-corps"><section class="dash-cont-g">${gauche}</section><section class="dash-cont-d">${droite}</section></div>`;
  }

  // Espace GST › Contrôles : qui a vérifié quoi, et quand (suivi agent par agent, pas un pistage)
  function vueCtrl(D, r, rp) {
    const V = D.inv, G = D.gst;
    const e = erreurJeu('Inventaires', V) || erreurJeu('Contrôles', G); if (e) return e;
    if (!G.ctl) return '<p class="dash-err">Le serveur doit être mis à jour (Gst.gs) pour afficher les contrôles par agent.</p>';
    const X = ctxInv(V);
    const T = G.ctl.filter(x => X.okC(x.c));
    const L = T.filter(x => dans(x.d, r)), Lp = T.filter(x => dans(x.d, rp));
    const conts = V.cont.filter(c => X.okV(c.v));
    const dernier = {};
    T.forEach(x => { if (!dernier[x.c] || x.d > dernier[x.c].d) dernier[x.c] = x; });
    const ageJ = id => (dernier[id] ? Math.round((new Date(auj()) - new Date(jour(dernier[id].d))) / 864e5) : null);
    const nbP = {}; L.forEach(x => { nbP[x.c] = (nbP[x.c] || 0) + 1; });
    const agents = new Set(L.map(x => x.p).filter(Boolean)), agentsP = new Set(Lp.map(x => x.p).filter(Boolean));
    // Une case par contenant, regroupées par véhicule
    const html = ['<p class="dash-legende"><span class="dash-case-l bon"></span> inventorié il y a 30 jours ou moins <span class="dash-case-l moyen"></span> 31 à 90 jours <span class="dash-case-l faible"></span> plus de 90 jours ou jamais — touchez un contenant pour voir le détail de son dernier inventaire et les 2 précédents.</p>'];
    const ORDRE_S = ['NORD', 'CENTRE', 'SUD'];
    const rangS = s => (ORDRE_S.indexOf(s) >= 0 ? ORDRE_S.indexOf(s) : 9);
    const parS = {};
    conts.forEach(c => { const v = X.vm[c.v] || {}; const sct = v.s || ''; ((parS[sct] = parS[sct] || {})[X.veh(c.id)] = parS[sct][X.veh(c.id)] || []).push(c); });
    html.push(Object.keys(parS).sort((a, b) => rangS(a) - rangS(b) || a.localeCompare(b, 'fr')).map(sct => `<section class="dash-secteur"><h2 class="dash-group">${esc(sct ? 'Secteur ' + (NOM_SECTEUR[sct] || sct) : 'Sans secteur')}</h2>${
      Object.keys(parS[sct]).sort((a, b) => a.localeCompare(b, 'fr')).map(v => `<section class="dash-cases-v"><h3>${esc(v)} <span class="muted small">· ${n0(parS[sct][v].length)} contenant${parS[sct][v].length > 1 ? 's' : ''}</span></h3><div class="dash-cases">${
      parS[sct][v].sort((a, b) => a.n.localeCompare(b.n, 'fr', { numeric: true })).map(c => {
        const z = dernier[c.id], g = ageJ(c.id);
        const etat = g == null ? 'faible' : g <= 30 ? 'bon' : g <= 90 ? 'moyen' : 'faible';
        return `<button type="button" class="dash-case ${etat}" data-cont="${esc(c.id)}">
          <strong>${esc(c.n)}</strong>
          ${z ? `<span>Dernier inventaire : ${fmtDate(jour(z.d))} <em class="pastille ${etat}">${g} j</em></span><span class="dash-case-p">par ${esc(z.p || '—')}</span>
          <span>${z.e ? `<em class="pastille faible">${n0(z.e)} écart${z.e > 1 ? 's' : ''}</em>` : '<em class="pastille bon">conforme</em>'}</span>`
            : '<span class="pastille faible">jamais contrôlé</span>'}</button>`;
      }).join('')}</div></section>`).join('')}</section>`).join(''));
    html.push('<h2 class="dash-group">Suivi des inventaires sur la période</h2>');
    html.push(kpis([
      kpi('Contrôles réalisés', n0(L.length), `inventaires de contenants, ${r.lib}`, delta(L.length, Lp.length)),
      kpi('Agents qui ont contrôlé', n0(agents.size), r.lib, delta(agents.size, agentsP.size)),
      kpi('Contenants contrôlés', `${n0(new Set(L.map(x => x.c)).size)} / ${n0(conts.length)}`, `au moins une fois, ${r.lib}`),
      kpi('Jamais contrôlés', n0(conts.filter(c => !dernier[c.id]).length), 'contenants sans aucun inventaire', '', conts.some(c => !dernier[c.id]) ? 'k-alerte' : ''),
    ]));
    // Suivi par agent
    const parA = {};
    L.forEach(x => { if (!x.p) return; const a = parA[x.p] = parA[x.p] || { p: x.p, n: 0, c: new Set(), e: 0, d: '' }; a.n++; a.c.add(x.c); if (x.e) a.e++; if (x.d > a.d) a.d = x.d; });
    const LA = Object.values(parA).sort((a, b) => b.n - a.n || a.p.localeCompare(b.p, 'fr'));
    html.push(grille([
      carteHtml('Inventaires par agent', barres(LA.map(a => ({ l: a.p, v: a.n })), { top: 15, vide: 'Aucun contrôle sur la période.' }), { large: true, sous: 'Nombre d’inventaires réalisés par chaque agent sur la période' }),
      carteHtml('Occasion des contrôles', barres(versItems(compter(L, x => x.x), k => CONTEXTES[k] || k), { top: 6 })),
    ]));
    html.push(tableau('Suivi par agent', [
      { t: 'Agent', f: a => esc(a.p) }, { t: 'Contrôles', f: a => n0(a.n), cls: 'num' }, { t: 'Contenants différents', f: a => n0(a.c.size), cls: 'num' },
      { t: 'Avec écart', f: a => n0(a.e), cls: 'num' }, { t: 'Dernier contrôle', f: a => fmtDate(jour(a.d)) },
    ], LA, { ouvert: true }));
    const triL = L.slice().sort((a, b) => (a.d < b.d ? 1 : -1));
    html.push(tableau('Tous les contrôles de la période', [
      { t: 'Date', f: x => fmtDate(jour(x.d)) }, { t: 'Véhicule', f: x => esc(X.veh(x.c)) },
      { t: 'Contenant', f: x => `<button type="button" class="link" data-cont="${esc(x.c)}">${esc(X.cont(x.c))}</button>` },
      { t: 'Contrôlé par', f: x => esc(x.p || '—') }, { t: 'Occasion', f: x => esc(CONTEXTES[x.x] || x.x) },
      { t: 'Résultat', f: x => (x.e ? `<span class="pastille faible">${n0(x.e)} écart${x.e > 1 ? 's' : ''}</span>` : '<span class="pastille bon">conforme</span>') },
    ], triL, { max: 400 }) + (triL.length ? csvBouton('controles', `Controles_SMPM84_${r.du}_${r.au}.csv`,
      [['Date', 'Véhicule', 'Contenant', 'Contrôlé par', 'Occasion', 'Écarts']]
        .concat(triL.map(x => [fmtDate(jour(x.d)), X.veh(x.c), X.cont(x.c), x.p || '', CONTEXTES[x.x] || x.x, x.e || 0]))) : ''));
    return html.join('');
  }

  // Espace GST › L'essentiel : ce qu'il faut retenir aujourd'hui, en phrases simples, avec accès direct au détail
  function vueAccueil(D) {
    const V = D.inv, G = D.gst;
    const e = erreurJeu('Inventaires', V) || erreurJeu('Matériel', G); if (e) return e;
    const X = ctxInv(V);
    const pl = (n, s, p) => `${n0(n)} ${n > 1 ? (p || s + 's') : s}`;
    // Matériel manquant au dernier inventaire de chaque contenant
    const Mm = G.manq.filter(x => X.okC(x.c) && x.r < x.t);
    const vehM = [...new Set(Mm.map(x => X.veh(x.c)))];
    // Cordes demandant une attention
    const C = G.cordes.filter(c => !st.secteur || c.s === st.secteur);
    C.forEach(c => { c.age = ageCorde(c.fab); });
    const attn = C.filter(c => c.st === 'a_surveiller' || c.an || (c.age != null && c.age > 10));
    // Contenants non vérifiés depuis plus de 30 jours
    const dernier = {};
    V.inv.forEach(i => { const j = jour(i.d); if (!dernier[i.c] || j > dernier[i.c]) dernier[i.c] = j; });
    const conts = V.cont.filter(c => X.okV(c.v));
    const ageJ = c => (dernier[c.id] ? Math.round((new Date(auj()) - new Date(dernier[c.id])) / 864e5) : null);
    const vieux = conts.filter(c => { const a = ageJ(c); return a == null || a > 30; });
    const ouvertes = V.al.filter(a => a.st !== 'close' && X.okV(a.v));

    const constat = (etat, titre, nombre, phrase, goto, bouton) => `<section class="gst-constat ${etat}">
      <p class="gst-c-t">${esc(titre)}</p><p class="gst-c-n">${nombre}</p><p class="gst-c-p">${phrase}</p>
      <button type="button" class="gst-c-b" data-goto="${goto}">${esc(bouton)} →</button></section>`;
    const html = ['<div class="gst-constats">',
      constat(Mm.length ? 'alerte' : 'ok', 'Matériel manquant', n0(Mm.length),
        Mm.length ? `${pl(Mm.length, 'article manque', 'articles manquent')} aujourd’hui dans ${pl(vehM.length, 'véhicule')}, d’après le dernier inventaire de chaque contenant.`
          : 'Rien ne manque au dernier inventaire de chaque contenant.', 'mat', 'Voir le matériel'),
      constat(attn.length ? 'alerte' : 'ok', 'Cordes à examiner', n0(attn.length),
        attn.length ? `${pl(attn.length, 'corde demande', 'cordes demandent')} une attention : signalée(s) à surveiller ou âgée(s) de plus de 10 ans.`
          : `Les ${n0(C.length)} cordes en service sont en bon état apparent et ont moins de 10 ans.`, 'cordes', 'Voir les cordes'),
      constat(vieux.length || ouvertes.length ? 'moyen' : 'ok', 'Inventaires en retard', n0(vieux.length),
        `${vieux.length ? `${pl(vieux.length, 'contenant n’a pas été vérifié', 'contenants n’ont pas été vérifiés')} depuis plus de 30 jours (sur ${n0(conts.length)})` : `Les ${n0(conts.length)} contenants ont été vérifiés ces 30 derniers jours`}.`
          + (ouvertes.length ? ` ${pl(ouvertes.length, 'alerte d’inventaire est', 'alertes d’inventaire sont')} en cours de traitement.` : ''), 'ctrl', 'Voir les inventaires'),
      '</div>'];

    // Matériel manquant, véhicule par véhicule
    html.push('<h2 class="dash-group">Matériel à retrouver ou à remplacer, véhicule par véhicule</h2>');
    if (!Mm.length) html.push('<p class="dash-vide">Aucun article manquant au dernier inventaire.</p>');
    else {
      const parV = {};
      Mm.forEach(x => { (parV[X.veh(x.c)] = parV[X.veh(x.c)] || []).push(x); });
      html.push('<div class="gst-listes">' + Object.keys(parV).sort((a, b) => a.localeCompare(b, 'fr')).map(v => {
        const L = parV[v].sort((a, b) => X.cont(a.c).localeCompare(X.cont(b.c), 'fr', { numeric: true }) || a.a.localeCompare(b.a, 'fr'));
        return `<section class="gst-liste"><h3>${esc(v)} <span>${pl(L.length, 'article')}</span></h3><ul>${L.map(x => `<li>
          <strong>Il manque ${n0(x.t - x.r)} × ${esc(x.a)}</strong>
          <span>dans « ${esc(X.cont(x.c))} » · ${n0(x.r)} présent${x.r > 1 ? 's' : ''} sur ${n0(x.t)} prévu${x.t > 1 ? 's' : ''} · constaté le ${fmtDate(jour(x.d))}</span>
          ${x.rq ? `<em>Remarque : « ${esc(x.rq)} »</em>` : ''}</li>`).join('')}</ul></section>`;
      }).join('') + '</div>');
    }

    // Cordes à examiner
    html.push('<h2 class="dash-group">Cordes à examiner</h2>');
    if (!attn.length) html.push('<p class="dash-vide">Aucune corde à examiner.</p>');
    else {
      const tri = attn.slice().sort((a, b) => ((b.st === 'a_surveiller' || b.an ? 1 : 0) - (a.st === 'a_surveiller' || a.an ? 1 : 0)) || (b.age || 0) - (a.age || 0));
      html.push('<div class="gst-cordes">' + tri.map(c => {
        const raisons = [];
        if (c.st === 'a_surveiller' || c.an) raisons.push(`<span class="pastille moyen">${esc(c.an && c.an !== 'À surveiller' ? 'Signalée : ' + c.an : 'Mise sous surveillance')}</span>`);
        if (c.age != null && c.age > 10) raisons.push(`<span class="pastille faible">${n0(Math.floor(c.age))} ans depuis la fabrication</span>`);
        const fiche = [c.lg && c.lg + ' m', c.dm && c.dm + ' mm', c.fa, c.mo].filter(Boolean).join(' · ');
        return `<div class="gst-corde"><p><strong>Corde ${esc(c.f)} n° ${n0(c.n)}</strong> <span class="muted">${esc(NOM_SECTEUR[c.s] || c.s || '')}</span></p>
          <p>${raisons.join(' ')}</p><p class="muted small">${esc(fiche || 'Fiche technique non renseignée')} · ${n0((c.cpt.OPS || 0) + (c.cpt.FMPA || 0))} utilisation(s) depuis la mise en service${c.der ? ' · dernière le ' + fmtDate(jour(c.der)) : ''}</p></div>`;
      }).join('') + '</div>');
    }
    return html.join('');
  }

  // Âge d'une corde en années depuis la fabrication (date ISO, jj/mm/aaaa, mm/aaaa ou aaaa) ; null si inconnue
  function ageCorde(v) {
    const s = String(v || '').trim();
    if (!s) return null;
    let d = null, m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    else if ((m = /^(\d{1,2})\/(\d{4})$/.exec(s))) d = new Date(Number(m[2]), Number(m[1]) - 1, 1);
    else if ((m = /(19|20)\d{2}/.exec(s))) d = new Date(Number(m[0]), 6, 1);
    if (!d || isNaN(d)) return null;
    const a = (Date.now() - d) / (365.25 * 864e5);
    return a >= 0 && a < 80 ? a : null;
  }
  const dateCorde = v => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? fmtDate(jour(v)) : String(v || '') || '—');
  const STATUT_CORDE = c => (c.an ? (c.st === 'a_surveiller' ? 'À surveiller' : 'Signalée') : c.st === 'a_surveiller' ? 'À surveiller' : 'En service');

  function vueCordes(D, r, rp) {
    const V = D.inv, G = D.gst;
    const e = erreurJeu('Inventaires', V) || erreurJeu('Cordes', G); if (e) return e;
    const okS = s => !st.secteur || s === st.secteur;
    const C = G.cordes.filter(c => okS(c.s));
    C.forEach(c => { c.age = ageCorde(c.fab); });
    const surv = C.filter(c => c.st === 'a_surveiller' || c.an);
    const dates = C.filter(c => c.age != null);
    const vieilles = dates.filter(c => c.age > 10);
    const an = Date.now() - 365 * 864e5;
    const dormantes = C.filter(c => !c.der || new Date(c.der) < an);
    const SU = V.su.filter(s => !s.o && dans(s.d, r)), SUp = V.su.filter(s => !s.o && dans(s.d, rp));
    const nU = sum(SU.filter(s => s.t !== 'INVENTAIRE'), s => s.n), nUp = sum(SUp.filter(s => s.t !== 'INVENTAIRE'), s => s.n);
    const axe = axeTemps(r);
    const html = [kpis([
      kpi('Cordes en service', n0(C.length), st.secteur ? 'du secteur' : 'toutes familles'),
      kpi('À surveiller ou signalées', n0(surv.length), 'usure ou anomalie signalée par les équipes, à ce jour', '', surv.length ? 'k-alerte' : ''),
      kpi('Âge moyen', dates.length ? `${n1(sum(dates, c => c.age) / dates.length)} ans` : '—', `depuis la fabrication (${n0(dates.length)} corde${dates.length > 1 ? 's' : ''} datée${dates.length > 1 ? 's' : ''})`),
      kpi('Plus de 10 ans', n0(vieilles.length), 'depuis la date de fabrication : à examiner pour une éventuelle réforme', '', vieilles.length ? 'k-alerte' : ''),
      kpi('Utilisations de cordes', n0(nU), `en intervention (OPS) et en formation (FMPA), ${r.lib}`, delta(nU, nUp, null)),
      kpi('Inutilisées depuis 1 an', n0(dormantes.length), 'ni intervention, ni formation, ni contrôle depuis 12 mois'),
    ])];
    const ages = [
      { l: '≤ 3 ans', v: dates.filter(c => c.age <= 3).length, c: BON },
      { l: '3 à 6 ans', v: dates.filter(c => c.age > 3 && c.age <= 6).length, c: S1 },
      { l: '6 à 10 ans', v: dates.filter(c => c.age > 6 && c.age <= 10).length, c: ALERTE },
      { l: '> 10 ans', v: vieilles.length, c: MAUV },
      { l: 'Non datée', v: C.length - dates.length, c: NEUTRE },
    ];
    const typesSuivi = ['OPS', 'FMPA', 'INVENTAIRE'];
    const top = C.map(c => ({ l: `${c.f} n° ${c.n}`, v: (c.cpt.OPS || 0) + (c.cpt.FMPA || 0), s: NOM_SECTEUR[c.s] || '', tip: `${c.f} n° ${c.n} : ${c.cpt.OPS || 0} OPS, ${c.cpt.FMPA || 0} FMPA` }));
    html.push(grille([
      carteHtml('Âge des cordes', segments(ages), { sous: 'Depuis la date de fabrication' }),
      carteHtml('État des cordes', segments([
        { l: 'En service', v: C.length - surv.length, c: BON },
        { l: 'À surveiller ou signalée', v: surv.length, c: ALERTE },
      ])),
      carteHtml('Cordes par famille et secteur', barres(versItems(compter(C, c => c.f + (c.s && c.s !== c.f ? ' – ' + (NOM_SECTEUR[c.s] || c.s) : ''))), { top: 8 })),
      carteHtml('Cordes par longueur', barres(versItems(compter(C, c => (c.lg ? `${c.lg} m` : 'Non renseignée'))), { top: 8 })),
      carteHtml('Utilisations de cordes par mois', colonnes(axe.keys.map(axe.lab), typesSuivi.map((t, i) => ({ nom: t === 'INVENTAIRE' ? 'Contrôle d’inventaire' : t === 'OPS' ? 'Intervention (OPS)' : 'Formation (FMPA)', c: [S1, S2, S3][i], vals: parTemps(axe, SU.filter(s => s.t === t), s => s.n) }))), { large: true, sous: 'Nombre de cordes déclarées utilisées, mois par mois' }),
      carteHtml('Cordes les plus utilisées', barres(top, { top: 10, autres: false }), { sous: 'Nombre d’utilisations en intervention et en formation depuis la mise en service' }),
    ]));
    const tri = C.slice().sort((a, b) => (a.f === b.f ? a.n - b.n : a.f < b.f ? -1 : 1));
    const ctl = c => `${c.cpt.TACTILE || 0} / ${c.cpt.VISUEL || 0} / ${c.cpt.NETTOYAGE || 0}`;
    html.push(tableau('Parc des cordes', [
      { t: 'Famille', f: c => esc(c.f) }, { t: 'N°', f: c => n0(c.n), cls: 'num' }, { t: 'Secteur', f: c => esc(NOM_SECTEUR[c.s] || c.s || '—') },
      { t: 'Statut', f: c => `<span class="pastille ${c.an || c.st === 'a_surveiller' ? 'moyen' : 'bon'}"${c.an ? ` title="${esc(c.an)}"` : ''}>${esc(STATUT_CORDE(c))}</span>` },
      { t: 'Longueur', f: c => esc(c.lg ? c.lg + ' m' : '—') }, { t: 'Diamètre', f: c => esc(c.dm ? c.dm + ' mm' : '—') }, { t: 'Type', f: c => esc(c.ty || '—') },
      { t: 'Fabricant / modèle', f: c => esc([c.fa, c.mo].filter(Boolean).join(' · ') || '—') }, { t: 'N° de série', f: c => esc(c.se || '—') },
      { t: 'Fabrication', f: c => esc(dateCorde(c.fab)) }, { t: 'Mise en service', f: c => esc(dateCorde(c.ms)) },
      { t: 'Âge', f: c => (c.age == null ? '—' : `<span class="pastille ${c.age > 10 ? 'faible' : c.age > 6 ? 'moyen' : 'bon'}">${n1(c.age)} an${c.age >= 2 ? 's' : ''}</span>`), cls: 'num' },
      { t: 'Interventions (OPS)', f: c => n0(c.cpt.OPS), cls: 'num' }, { t: 'Formations (FMPA)', f: c => n0(c.cpt.FMPA), cls: 'num' },
      { t: 'Contrôles tactile / visuel / nettoyage', f: c => ctl(c), cls: 'num' },
      { t: 'Dernière utilisation', f: c => fmtDate(jour(c.der)) }, { t: 'Anomalie signalée', f: c => esc(c.an && c.an !== 'À surveiller' ? c.an : '') },
    ], tri, { ouvert: true }) + (tri.length ? csvBouton('cordes', `Parc_cordes_SMPM84_${auj()}.csv`,
      [['Famille', 'Numéro', 'Secteur', 'Statut', 'Longueur (m)', 'Diamètre (mm)', 'Type', 'Fabricant', 'Modèle', 'N° de série', 'N° TEXIS / TECHSYS',
        'Fabrication', 'Mise en service', 'Âge (ans)', 'Caserne', 'Interventions (OPS)', 'Formations (FMPA)', 'Contrôles d’inventaire', 'Contrôle tactile', 'Contrôle visuel', 'Nettoyage', 'Dernière utilisation', 'Anomalie signalée']]
        .concat(tri.map(c => [c.f, c.n, NOM_SECTEUR[c.s] || c.s || '', STATUT_CORDE(c), c.lg, c.dm, c.ty, c.fa, c.mo, c.se, c.tx, dateCorde(c.fab), dateCorde(c.ms),
          c.age == null ? '' : String(Math.round(c.age * 10) / 10).replace('.', ','), c.ca, c.cpt.OPS || 0, c.cpt.FMPA || 0, c.cpt.INVENTAIRE || 0,
          c.cpt.TACTILE || 0, c.cpt.VISUEL || 0, c.cpt.NETTOYAGE || 0, c.der ? fmtDate(jour(c.der)) : '', c.an || '']))) : ''));
    return html.join('');
  }

  // ====================== carte Leaflet ======================
  let carteDonnees = [];
  let leafletP = null;
  function leaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletP) return leafletP;
    leafletP = new Promise((resolve, reject) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = './vendor/leaflet/leaflet.css'; document.head.append(css);
      const js = document.createElement('script'); js.src = './vendor/leaflet/leaflet.js';
      js.onload = () => resolve(window.L);
      js.onerror = () => { leafletP = null; js.remove(); reject(new Error('Leaflet')); };
      document.head.append(js);
    });
    return leafletP;
  }
  function detruireCarte() { if (carte) { try { carte.remove(); } catch (e) {} carte = null; } }
  async function monterCarte() {
    const box = $('#dash-body [data-map]');
    if (!box) return;
    const pts = carteDonnees;
    try {
      const L = await leaflet();
      if (!box.isConnected) return;
      carte = L.map(box, { scrollWheelZoom: false });
      if (window.SMPM_FONDS) window.SMPM_FONDS.ajouter(L, carte);
      const css = getComputedStyle($('#tab-cs-tableau'));
      const coul = s => css.getPropertyValue(s === 'NEIGE' ? '--s3' : s === 'ISS' ? '--s2' : '--s1').trim() || '#2a78d6';
      const grp = pts.map(p => L.circleMarker(p.g, { radius: 6, weight: 2, color: '#fff', fillColor: coul(p.s), fillOpacity: 0.9 }).bindTooltip(esc(p.t)));
      grp.forEach(m => m.addTo(carte));
      if (grp.length) carte.fitBounds(L.featureGroup(grp).getBounds().pad(0.15), { maxZoom: 12 });
      else carte.setView([44.05, 5.15], 9);
      box.insertAdjacentHTML('afterend', `<div class="dash-leg"><span><i style="background:${coul('')}"></i>Intervention</span><span><i style="background:${coul('NEIGE')}"></i>Neige</span><span><i style="background:${coul('ISS')}"></i>Spéléo</span></div>`);
    } catch (e) { box.innerHTML = vide('Carte indisponible.'); }
  }

  // ====================== infobulle ======================
  function initTip() {
    const tip = document.createElement('div');
    tip.className = 'dash-tip'; tip.hidden = true; tip.setAttribute('role', 'tooltip');
    document.body.append(tip);
    const root = $('#tab-cs-tableau');
    let actif = null;
    const place = (el, x, y) => {
      tip.textContent = el.dataset.tip; tip.hidden = false;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, x - w / 2)) + 'px';
      tip.style.top = (y - h - 12 < 6 ? y + 18 : y - h - 12) + 'px';
    };
    root.addEventListener('pointermove', e => {
      const el = e.target.closest('[data-tip]');
      if (!el || !root.contains(el)) { if (actif) { actif.classList.remove('tip-on'); actif = null; } tip.hidden = true; return; }
      if (actif !== el) { if (actif) actif.classList.remove('tip-on'); actif = el; el.classList.add('tip-on'); }
      place(el, e.clientX, e.clientY);
    });
    root.addEventListener('pointerleave', () => { tip.hidden = true; if (actif) { actif.classList.remove('tip-on'); actif = null; } });
    window.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
  }

  // ====================== mode paysage (smartphone) ======================
  const mqPortrait = window.matchMedia('(orientation: portrait) and (max-width: 820px)');
  function majPaysage() {
    const box = $('#dash-paysage');
    if (!box) return;
    const ouvert = !$('#tab-cs-tableau').hidden;
    // Espace GST : « Inventaires » et « L'essentiel » se lisent très bien en portrait, le mode paysage n'est proposé que pour les écrans détaillés
    box.hidden = !(ouvert && mqPortrait.matches && !portraitIgnore && !(CFG && ['accueil', 'ctrl'].includes(st.theme)));
    const btn = $('#dash-rotation');
    if (btn) btn.hidden = !(document.documentElement.requestFullscreen && screen.orientation && screen.orientation.lock);
  }
  async function passerPaysage() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock('landscape');
      verrouPaysage = true;
    } catch (e) {
      $('#dash-paysage-txt').textContent = 'Tournez votre téléphone pour passer en mode paysage.';
      $('#dash-rotation').hidden = true;
    }
    majPaysage();
  }
  function quitterPaysage() {
    if (!verrouPaysage) return;
    verrouPaysage = false;
    try { screen.orientation.unlock(); } catch (e) {}
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }

  // ====================== construction et filtres ======================
  function construire() {
    if (construit) return;
    construit = true;
    const th = $('#dash-themes');
    th.addEventListener('click', e => {
      const b = e.target.closest('[data-theme]');
      if (!b || b.dataset.theme === st.theme) return;
      st.theme = b.dataset.theme; sauverPref(); charger();
    });
    $('#dash-mode').addEventListener('click', e => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      st.mode = b.dataset.mode; sauverPref(); rendre();
    });
    $('#dash-annee').addEventListener('change', e => { st.annee = Number(e.target.value); rendre(); });
    $('#dash-du').addEventListener('change', e => { st.du = e.target.value; rendre(); });
    $('#dash-au').addEventListener('change', e => { st.au = e.target.value; rendre(); });
    $('#dash-secteur').innerHTML = SECTEURS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
    $('#dash-secteur').addEventListener('change', e => { st.secteur = e.target.value; rendre(); });
    $('#dash-body').addEventListener('input', saisieOutils);
    $('#dash-body').addEventListener('click', e => {
      if (clicOutils(e)) return;
      const x = e.target.closest('[data-csv]');
      if (x) { telechargerCsv(x.dataset.csv); return; }
      const k = e.target.closest('[data-cont]');
      if (k) { ouvrirContenant(k.dataset.cont); return; }
      const g = e.target.closest('[data-goto]');
      if (g) { st.theme = g.dataset.goto; sauverPref(); charger(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      const b = e.target.closest('.dash-agent');
      if (b) ouvrirAgent(Number(b.dataset.agent));
    });
    $('#dash-body').addEventListener('change', e => {
      const sel = e.target.closest('select.dash-indispo, input.dash-indispo-date');
      if (sel) changerIndispo(sel);
    });
    $('#dash-refresh').addEventListener('click', () => charger(true));
    $('#dash-rotation').addEventListener('click', passerPaysage);
    $('#dash-portrait').addEventListener('click', () => { portraitIgnore = true; majPaysage(); });
    if (mqPortrait.addEventListener) mqPortrait.addEventListener('change', majPaysage); else if (mqPortrait.addListener) mqPortrait.addListener(majPaysage);
    $('#dash-du').value = st.du; $('#dash-au').value = st.au;
    initTip();
  }

  function annees() {
    const ys = new Set([new Date().getFullYear()]);
    const add = d => { const y = Number(jour(d).slice(0, 4)); if (y > 2000 && y < 2100) ys.add(y); };
    const D = donnees();
    if (voitItv() && D.itv && D.itv.recs) D.itv.recs.forEach(x => add(x.d));
    if (D.fmpa && D.fmpa.recs) D.fmpa.recs.forEach(x => add(x.d));
    if (D.inv && D.inv.inv) D.inv.inv.forEach(x => add(x.d));
    if (D.neige && D.neige.recs) D.neige.recs.forEach(x => add(x.d));
    if (D.livrets && D.livrets.agents) D.livrets.agents.forEach(a => Object.keys(a.h || {}).forEach(k => add(k.slice(0, 4) + '-01-01')));
    return [...ys].sort((a, b) => b - a);
  }
  const theme = () => { const v = themesVisibles(); return v.find(t => t.id === st.theme) || v[0]; };
  function donnees() { const D = {}; Object.keys(cache).forEach(k => { D[k] = cache[k].d; }); return D; }

  function majFiltres() {
    const vis = themesVisibles(), th = $('#dash-themes');
    if (th.dataset.ids !== vis.map(t => t.id).join()) {
      th.innerHTML = vis.map(t => `<button type="button" role="tab" data-theme="${t.id}">${t.ico}<span>${esc(t.nom)}${CFG && t.desc ? `<small>${esc(t.desc)}</small>` : ''}</span></button>`).join('');
      th.dataset.ids = vis.map(t => t.id).join();
    }
    st.theme = theme().id;
    $$('#dash-themes [data-theme]').forEach(b => { const on = b.dataset.theme === st.theme; b.setAttribute('aria-selected', String(on)); b.classList.toggle('on', on); });
    $$('#dash-mode [data-mode]').forEach(b => { const on = b.dataset.mode === st.mode; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); });
    const ys = annees();
    if (!ys.includes(st.annee)) st.annee = ys[0];
    const sel = $('#dash-annee');
    sel.innerHTML = ys.map(y => `<option value="${y}">${y}</option>`).join('');
    sel.value = String(st.annee);
    const instant = !!theme().instant;   // Effectifs : photographie du jour, sans période
    $('#dash-mode').hidden = instant;
    $('#dash-f-annee').hidden = instant || st.mode !== 'annee';
    $('#dash-f-du').hidden = $('#dash-f-au').hidden = instant || st.mode !== 'periode';
    const avecSecteur = !['neige', 'speleo'].includes(st.theme);
    $('#dash-f-secteur').hidden = !avecSecteur;
    $('#dash-secteur').value = st.secteur;
  }
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function rendre() {
    if (!construit) return;
    majFiltres();
    detruireCarte();
    carteDonnees = [];
    const D = donnees();
    const t = theme();
    const manquants = jeux(t).filter(s => !D[s]);
    const body = $('#dash-body');
    if (manquants.length) { body.innerHTML = ''; return; }
    const r = periode(), rp = precedente(r);
    let html;
    try {
      if (t.id === 'itv') html = vueItv(D, r, rp);
      else if (t.id === 'fmpa') html = vueFmpa(D, r, rp);
      else if (t.id === 'livrets') html = vueLivrets(D, r, rp);
      else if (t.id === 'neige') html = vueSpecialite(D, r, rp, 'NEIGE');
      else if (t.id === 'speleo') html = vueSpecialite(D, r, rp, 'ISS');
      else if (t.id === 'eff') html = vueEffectifs(D);
      else if (t.id === 'accueil') html = vueAccueil(D);
      else if (t.id === 'mat') html = vueMat(D, r, rp);
      else if (t.id === 'ctrl') html = vueCtrl(D, r, rp);
      else if (t.id === 'cordes') html = vueCordes(D, r, rp);
      else html = vueInv(D, r, rp);
    } catch (e) {
      console.error(e);
      html = `<p class="dash-err">Erreur d’affichage : ${esc(e.message)}</p>`;
    }
    body.innerHTML = `<p class="dash-titre">${t.ico}<strong>${esc(t.nom)}</strong><span>${esc(t.instant ? 'au ' + fmtDate(auj()) : r.lib)}${st.secteur && !['neige', 'speleo'].includes(t.id) ? ' · secteur ' + esc(NOM_SECTEUR[st.secteur]) : ''}</span></p>${CFG && t.intro ? `<p class="dash-intro">${esc(t.intro)}</p>` : ''}${html}`;
    restaurerOutils();
    monterCarte();
    if (CFG) majPaysage();
    const plus = Math.min(...jeux(t).map(s => (cache[s] ? cache[s].t : Date.now())));
    $('#dash-maj').textContent = 'Données du ' + new Date(plus).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  }

  async function charger(force) {
    construire();
    const t = theme();
    const manquants = jeux(t).filter(s => force || !cache[s] || Date.now() - cache[s].t > FRAIS_MS);
    rendre();
    if (!manquants.length) { $('#dash-state').textContent = ''; return; }
    const id = ++demande;
    const tousAbsents = jeux(t).every(s => !cache[s]);
    $('#dash-state').textContent = 'Chargement des données…';
    if (tousAbsents) $('#dash-body').innerHTML = '<div class="dash-attente is-loading center"></div>';
    $('#dash-refresh').disabled = true;
    try {
      const res = await app().api((CFG && CFG.action) || 'dash_data', { token: app().token(), sets: manquants });
      if (id !== demande && !manquants.every(s => res[s])) return;
      moi = res.moi || moi;
      manquants.forEach(s => { if (res[s]) cache[s] = { d: res[s], t: Date.now() }; });
      $('#dash-state').textContent = '';
    } catch (e) {
      if ((app().AUTH_ERRORS || []).includes(e.message)) { app().logout(); return; }
      const reseau = e instanceof app().NetworkError;
      $('#dash-state').textContent = (reseau ? app().netLabel() + ' : ' : '') + (reseau ? 'tableaux de bord indisponibles pour le moment.' : e.message);
      if (tousAbsents) $('#dash-body').innerHTML = '';
    } finally {
      $('#dash-refresh').disabled = false;
    }
    if (id === demande) rendre();
  }

  window.SMPM_DASH = {
    open() { charger(false); majPaysage(); },
    close() { detruireCarte(); quitterPaysage(); portraitIgnore = false; majPaysage(); },
    reset() { Object.keys(cache).forEach(k => delete cache[k]); moi = null; },
  };
})();
