// Gardes postées NEIGE › Conditions & webcams (sous-rubrique neige-conditions, affichée par neige.js).
// Aucune donnée du back-end : tout vient de sources publiques, appelées directement depuis l'appareil.
//   - Webcams : direct vidéo dans la page (lecteur du diffuseur, lancé au toucher) et liens. Pas d'image fixe :
//     un site peut servir une vieille image quand sa caméra est coupée, sans que l'application puisse le savoir.
//   - Conditions : modèle météo Open-Meteo (api.open-meteo.com, gratuit, sans clé) en deux points,
//     station du Mont Serein (1 400 m) et sommet (1 909 m) : température, vent, iso 0 °C,
//     enneigement estimé, neige fraîche des 72 dernières heures et prévue sur 48 h.
//   - Nivologie : indicateurs calculés à partir de ces données (surcharge, transport par le vent, redoux,
//     pluie sur neige, regel). Météo-France ne publie pas de BERA pour le Ventoux : ces indicateurs sont
//     une aide, pas un bulletin, et ne remplacent pas l'observation sur le terrain.
// Dernières conditions gardées sur l'appareil (localStorage) pour un affichage hors ligne.
(() => {
  'use strict';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'smpm84-neige-cond';
  const DELAI = 120000;              // délai d'abandon du chargement (120 s)
  const RAFRAICHIR = 5 * 60000;      // conditions : toutes les 5 min

  const POINTS = [
    { id: 'serein', nom: 'Mont Serein', alt: 1400, lat: 44.1886, lon: 5.2581 },
    { id: 'sommet', nom: 'Sommet du Ventoux', alt: 1909, lat: 44.1741, lon: 5.2788 },
  ];
  const WEBCAMS = [
    // direct : lecteur vidéo du diffuseur, chargé seulement au toucher (consommation de données, gestes de zoom)
    { nom: 'Mont Serein — front de neige', lieu: 'Chalet d’accueil de la station, vue sud-est', direct: 'https://www.vision-environnement.com/live/player/V3/montserein.php',
      lien: 'https://www.vision-environnement.com/live/player/V3/montserein.php', source: 'Vision-Environnement' },
    { nom: 'Mont Serein — dernières 24 h', lieu: 'Images des dernières 24 h en accéléré',
      lien: 'https://www.windy.com/webcams/1565047585', source: 'Windy' },
  ];
  const LIENS = [
    { nom: 'Bulletin neige de la station (relevés des pistes)', lien: 'https://www.skiinfo.fr/alpes-du-sud/ventoux-mont-serein/bulletin-neige' },
    { nom: 'Prévisions Météo-France recalées à la station (iso 0 °C, neige)', lien: 'https://www.alti-mag.com/stations/mont-serein-cap-ventoux-experiences/meteo' },
    { nom: 'Risque d’avalanche Météo-France — Alpes du Sud', lien: 'https://meteofrance.com/meteo-montagne/alpes-du-sud/risques-avalanche' },
  ];
  const VARS = 'temperature_2m,precipitation,rain,snowfall,snow_depth,wind_speed_10m,wind_gusts_10m,wind_direction_10m,freezing_level_height,weather_code';
  const URL_API = 'https://api.open-meteo.com/v1/forecast?latitude=' + POINTS.map(p => p.lat).join(',') +
    '&longitude=' + POINTS.map(p => p.lon).join(',') + '&elevation=' + POINTS.map(p => p.alt).join(',') +
    '&hourly=' + VARS + '&past_days=3&forecast_days=3&timezone=Europe%2FParis';

  const TEMPS = { 0: 'Ciel clair', 1: 'Peu nuageux', 2: 'Partiellement nuageux', 3: 'Couvert', 45: 'Brouillard', 48: 'Brouillard givrant',
    51: 'Bruine faible', 53: 'Bruine', 55: 'Bruine forte', 56: 'Bruine verglaçante', 57: 'Bruine verglaçante forte',
    61: 'Pluie faible', 63: 'Pluie', 65: 'Pluie forte', 66: 'Pluie verglaçante', 67: 'Pluie verglaçante forte',
    71: 'Neige faible', 73: 'Neige', 75: 'Neige forte', 77: 'Grains de neige', 80: 'Averses faibles', 81: 'Averses', 82: 'Averses fortes',
    85: 'Averses de neige', 86: 'Fortes averses de neige', 95: 'Orage', 96: 'Orage avec grêle', 99: 'Orage avec forte grêle' };
  const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const dir = deg => (deg == null ? '' : DIRS[Math.round(((deg % 360) + 360) % 360 / 45) % 8]);
  const opp = d => DIRS[(DIRS.indexOf(d) + 4) % 8];
  const n0 = v => (v == null || isNaN(v) ? '–' : String(Math.round(v)));
  const n1 = v => (v == null || isNaN(v) ? '–' : (Math.round(v * 10) / 10).toLocaleString('fr-FR'));
  const sum = a => a.reduce((s, v) => s + (Number(v) || 0), 0);
  const max = a => a.reduce((m, v) => (v != null && v > m ? v : m), -Infinity);
  const min = a => a.reduce((m, v) => (v != null && v < m ? v : m), Infinity);
  const heure = d => d.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  let box = null;
  let etat = { charge: false, pct: 0, erreur: '', donnees: null, quand: 0, horsLigne: false };
  let ctrl = null;
  let timer = null;
  let veille = null;                 // surveille la sortie de la page pendant le direct

  function memo() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }

  // ---------- chargement (pourcentage réel d'après les octets reçus) ----------
  async function charger() {
    if (etat.charge) return;
    const m = memo();
    etat = Object.assign(etat, { charge: true, pct: 0, erreur: '', horsLigne: false });
    if (!etat.donnees && m && m.json) { etat.donnees = m.json; etat.quand = m.t; }
    peindre();
    ctrl = new AbortController();
    const stop = setTimeout(() => ctrl.abort(), DELAI);
    try {
      const res = await fetch(URL_API, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('Service météo indisponible (' + res.status + ')');
      const total = Number(res.headers.get('Content-Length')) || (m && m.taille) || 60000;
      let texte;
      if (res.body && res.body.getReader) {
        const lect = res.body.getReader(), dec = new TextDecoder(), parts = [];
        let recu = 0;
        for (;;) {
          const { done, value } = await lect.read();
          if (done) break;
          recu += value.length; parts.push(dec.decode(value, { stream: true }));
          etat.pct = Math.min(99, Math.round(recu / total * 100)); barre();
        }
        parts.push(dec.decode()); texte = parts.join('');
      } else texte = await res.text();
      let json = JSON.parse(texte);
      if (!Array.isArray(json)) json = [json];
      etat.donnees = json; etat.quand = Date.now(); etat.pct = 100;
      try { localStorage.setItem(KEY, JSON.stringify({ t: etat.quand, json, taille: texte.length })); } catch (e) {}
    } catch (e) {
      const horsLigne = !navigator.onLine || e instanceof TypeError;
      etat.horsLigne = horsLigne;
      etat.erreur = e.name === 'AbortError' ? 'Le service météo n’a pas répondu en 2 minutes.'
        : horsLigne ? 'Pas de réseau : conditions non mises à jour.' : (e.message || 'Chargement impossible');
    } finally {
      clearTimeout(stop); etat.charge = false; ctrl = null;
      peindre();
    }
  }

  // ---------- calculs ----------
  function analyser(pt) {
    const h = pt.hourly, now = Date.now();
    const t = h.time.map(s => new Date(s).getTime());
    let i = t.findIndex(x => x > now) - 1;
    if (i < 0) i = t.length - 1;
    const tr = (a, b) => ({ de: Math.max(0, a), a: Math.min(t.length, b) });
    const sl = (k, r) => h[k].slice(r.de, r.a);
    const p24 = tr(i - 23, i + 1), p72 = tr(i - 71, i + 1), f24 = tr(i + 1, i + 25), f48 = tr(i + 1, i + 49);
    return {
      i,
      temp: h.temperature_2m[i], code: h.weather_code[i],
      vent: h.wind_speed_10m[i], rafale: h.wind_gusts_10m[i], dir: dir(h.wind_direction_10m[i]),
      iso0: h.freezing_level_height[i],
      hauteur: h.snow_depth[i] == null ? null : h.snow_depth[i] * 100,
      neige24: sum(sl('snowfall', p24)), neige72: sum(sl('snowfall', p72)),
      pluie24: sum(sl('rain', p24)),
      rafMax72: max(sl('wind_gusts_10m', p72)),
      dirDom72: (() => {   // direction du vent pendant les heures de neige ou de rafales (transport)
        const c = {};
        for (let k = p72.de; k < p72.a; k++) if ((h.snowfall[k] || 0) > 0 || (h.wind_gusts_10m[k] || 0) >= 40) { const d = dir(h.wind_direction_10m[k]); if (d) c[d] = (c[d] || 0) + (h.wind_gusts_10m[k] || 0); }
        const best = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
        return best || dir(h.wind_direction_10m[i]);
      })(),
      tMax24: max(sl('temperature_2m', p24)), tMin24: min(sl('temperature_2m', p24)),
      prevNeige24: sum(sl('snowfall', f24)), prevNeige48: sum(sl('snowfall', f48)),
      prevRafMax: max(sl('wind_gusts_10m', f48)), prevIso0Max: max(sl('freezing_level_height', f48)),
      jours: jours(h, t, now),
    };
  }
  function jours(h, t, now) {
    const res = {};
    const auj = new Date(now); auj.setHours(0, 0, 0, 0);
    h.time.forEach((s, k) => {
      if (t[k] < auj.getTime()) return;
      const j = s.slice(0, 10);
      const r = res[j] || (res[j] = { j, tmin: Infinity, tmax: -Infinity, neige: 0, raf: 0, iso: [] });
      const v = h.temperature_2m[k];
      if (v != null) { r.tmin = Math.min(r.tmin, v); r.tmax = Math.max(r.tmax, v); }
      r.neige += Number(h.snowfall[k]) || 0;
      r.raf = Math.max(r.raf, Number(h.wind_gusts_10m[k]) || 0);
      if (h.freezing_level_height[k] != null) r.iso.push(h.freezing_level_height[k]);
    });
    return Object.values(res).slice(0, 3);
  }
  // Indicateurs nivologiques : niveau 'fort' (rouge), 'moyen' (orange), 'info' (bleu)
  function indicateurs(a) {
    const s = a.sommet, b = a.serein, l = [];
    const neige72 = Math.max(s.neige72, b.neige72), enneige = Math.max(s.hauteur || 0, b.hauteur || 0) > 2 || neige72 >= 2;
    if (neige72 >= 30) l.push(['fort', 'Forte surcharge récente', `${n0(neige72)} cm de neige fraîche en 72 h : manteau récent peu stabilisé, départs spontanés possibles dans les pentes raides.`]);
    else if (neige72 >= 15) l.push(['moyen', 'Surcharge récente', `${n0(neige72)} cm de neige fraîche en 72 h : prudence dans les pentes raides tant que la neige ne s’est pas tassée.`]);
    if (neige72 >= 5 && s.rafMax72 >= 40) {
      const d = s.dirDom72;
      l.push([s.rafMax72 >= 60 ? 'fort' : 'moyen', 'Transport de neige par le vent', `Rafales jusqu’à ${n0(s.rafMax72)} km/h au sommet avec de la neige fraîche${d ? `, vent de secteur ${d}` : ''} : plaques à vent probables${d ? ` en versant ${opp(d)} et ` : ' '}sous les crêtes, ruptures de pente et combes.`]);
    }
    if (enneige && (s.tMax24 > 1 || (s.iso0 || 0) > 1909)) l.push(['moyen', 'Redoux', `Iso 0 °C vers ${n0(s.iso0)} m, jusqu’à ${n1(s.tMax24)} °C au sommet : humidification du manteau, coulées et avalanches de neige humide possibles l’après-midi.`]);
    if (enneige && b.pluie24 >= 1) l.push(['moyen', 'Pluie sur neige', `${n1(b.pluie24)} mm de pluie en 24 h au Mont Serein : manteau alourdi et fragilisé, puis croûte de regel.`]);
    if (enneige && s.tMin24 < -2 && s.tMax24 > 0) l.push(['info', 'Regel nocturne', `De ${n1(s.tMin24)} à ${n1(s.tMax24)} °C au sommet : neige dure voire glacée le matin (crampons), ramollissement en journée.`]);
    if (s.prevNeige48 >= 10) l.push([s.prevNeige48 >= 30 ? 'fort' : 'moyen', 'Chutes de neige à venir', `${n0(s.prevNeige48)} cm prévus au sommet dans les 48 h${s.prevRafMax >= 50 ? `, rafales jusqu’à ${n0(s.prevRafMax)} km/h` : ''}.`]);
    if (!enneige) l.push(['info', 'Peu ou pas de neige', 'Le modèle n’estime pas d’enneigement notable : vérifier sur les webcams et le bulletin de la station.']);
    else if (!l.length) l.push(['info', 'Pas de signal particulier', 'Aucun facteur aggravant détecté dans les données des dernières 72 h et des 48 prochaines heures.']);
    return l;
  }

  // ---------- affichage ----------
  const boutonDirect = w => `<button type="button" class="ngc-img ngc-lire" data-ngc-direct="${WEBCAMS.indexOf(w)}"><span class="ngc-lire-rond" aria-hidden="true">▶</span><span>Voir le direct</span></button>`;
  function vueWebcams() {
    return `<div class="ng-card ngc-bloc">
      <h2 class="section-title">Webcams</h2>
      <div class="ngc-cams">${WEBCAMS.map(w => `<div class="ngc-cam">
        ${w.direct ? boutonDirect(w) : ''}
        <a class="ngc-cam-txt" href="${esc(w.lien)}" target="_blank" rel="noopener"><strong>${esc(w.nom)}</strong><span>${esc(w.lieu)}</span><span class="muted small">${esc(w.source)} — ouvrir ›</span></a>
      </div>`).join('')}</div>
      <p class="muted small">Le direct est une vidéo : réseau nécessaire. Il s’arrête quand vous quittez la page.</p>
    </div>`;
  }
  function lancerDirect(btn) {
    const w = WEBCAMS[btn.dataset.ngcDirect];
    const z = document.createElement('div');
    z.className = 'ngc-img ngc-lecteur';
    z.innerHTML = `<iframe src="${esc(w.direct)}" title="${esc(w.nom)} — direct" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    z.dataset.cam = btn.dataset.ngcDirect;
    btn.replaceWith(z);
    clearInterval(veille);
    veille = setInterval(() => { if (!actif()) arreterDirect(); }, 2000);
  }
  // Rubrique quittée ou application en arrière-plan : on coupe la vidéo
  function arreterDirect() {
    clearInterval(veille); veille = null;
    if (box) box.querySelectorAll('.ngc-lecteur').forEach(z => { z.outerHTML = boutonDirect(WEBCAMS[z.dataset.cam]); });
  }
  function tuile(nom, pt, a) {
    return `<div class="ngc-pt">
      <div class="ngc-pt-tete"><strong>${esc(nom)}</strong><span>${pt.alt} m</span></div>
      <div class="ngc-temp">${n1(a.temp)} °C</div>
      <div class="muted small">${esc(TEMPS[a.code] || '')}</div>
      <dl class="ngc-dl">
        <dt>Vent</dt><dd>${n0(a.vent)} km/h ${esc(a.dir)} · rafales ${n0(a.rafale)}</dd>
        <dt>Iso 0 °C</dt><dd>${a.iso0 == null ? '–' : n0(a.iso0) + ' m'}</dd>
        <dt>Enneigement</dt><dd>${a.hauteur == null ? '–' : n0(a.hauteur) + ' cm'} <span class="muted small">(estimé)</span></dd>
        <dt>Neige fraîche</dt><dd>${n0(a.neige24)} cm / 24 h · ${n0(a.neige72)} cm / 72 h</dd>
        <dt>Prévu</dt><dd>${n0(a.prevNeige24)} cm / 24 h · ${n0(a.prevNeige48)} cm / 48 h</dd>
      </dl>
    </div>`;
  }
  function vueConditions() {
    const d = etat.donnees;
    let h = `<div class="ng-card ngc-bloc">
      <div class="ngc-titre"><h2 class="section-title">Conditions d’enneigement</h2>
      <button type="button" class="ngc-maj" data-ngc="maj" ${etat.charge ? 'disabled' : ''} aria-label="Actualiser">↻ Actualiser</button></div>`;
    if (etat.charge) h += `<div class="ngc-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${etat.pct}"><span style="width:${etat.pct}%"></span><em>${etat.pct} %</em></div>`;
    if (etat.erreur) h += `<p class="error" role="alert">${esc(etat.erreur)} <button type="button" class="primary" data-ngc="maj">Réessayer</button></p>`;
    if (!d || !d[0] || !d[0].hourly) return h + (etat.charge || etat.erreur ? '' : '<p class="muted">Aucune donnée.</p>') + '</div>';
    let a;
    try { a = { serein: analyser(d[0]), sommet: analyser(d[1] || d[0]) }; }
    catch (e) { return h + '<p class="error">Données météo illisibles.</p></div>'; }
    h += `<p class="muted small">${etat.erreur ? 'Dernières données : ' : 'Mis à jour : '}${esc(heure(new Date(etat.quand)))} — modèle Open-Meteo.</p>
      <div class="ngc-pts">${tuile(POINTS[0].nom, POINTS[0], a.serein)}${tuile(POINTS[1].nom, POINTS[1], a.sommet)}</div>
      <h3 class="ngc-h3">Prochains jours au sommet</h3>
      <table class="ngc-jours"><thead><tr><th></th><th>Temp.</th><th>Neige</th><th>Rafales</th><th>Iso 0 °C</th></tr></thead><tbody>
      ${a.sommet.jours.map(j => {
        const lib = new Date(j.j + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
        const iso = j.iso.length ? `${n0(min(j.iso))}–${n0(max(j.iso))} m` : '–';
        return `<tr><th>${esc(lib)}</th><td>${n0(j.tmin)} / ${n0(j.tmax)} °C</td><td>${n0(j.neige)} cm</td><td>${n0(j.raf)} km/h</td><td>${iso}</td></tr>`;
      }).join('')}</tbody></table></div>
      <div class="ng-card ngc-bloc">
      <h2 class="section-title">Nivologie</h2>
      <ul class="ngc-indic">${indicateurs(a).map(([niv, t, x]) => `<li class="ngc-${niv}"><strong>${esc(t)}</strong><span>${esc(x)}</span></li>`).join('')}</ul>
      <p class="ngc-avert">Météo-France ne publie pas de bulletin d’estimation du risque d’avalanche (BERA) pour le Mont Ventoux. Ces indicateurs sont calculés automatiquement à partir d’un modèle météo : ils aident à préparer la garde mais ne remplacent ni l’observation du manteau neigeux sur le terrain, ni l’avis du chef de poste.</p>`;
    return h + '</div>';
  }
  function vueLiens() {
    return `<div class="ng-card ngc-bloc"><h2 class="section-title">Pour aller plus loin</h2>
      <ul class="ngc-liens">${LIENS.map(l => `<li><a href="${esc(l.lien)}" target="_blank" rel="noopener">${esc(l.nom)} ›</a></li>`).join('')}</ul></div>`;
  }
  function barre() {
    const p = box && box.querySelector('.ngc-prog');
    if (!p) return;
    p.setAttribute('aria-valuenow', etat.pct);
    p.querySelector('span').style.width = etat.pct + '%';
    p.querySelector('em').textContent = etat.pct + ' %';
  }
  function peindre() {
    const z = box && box.querySelector('#ngc-cond');
    if (z) z.innerHTML = vueConditions();
  }

  function actif() { return box && box.isConnected && box.querySelector('#ngc') && !document.hidden && box.offsetParent !== null; }
  function boucle() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!box || !box.isConnected || !box.querySelector('#ngc')) { clearInterval(timer); timer = null; return; }
      if (!actif()) return;
      if (Date.now() - etat.quand > RAFRAICHIR) charger();
    }, 60000);
  }

  // Appelé par neige.js à chaque rendu de la sous-rubrique : ne redessine que si nécessaire
  function render(el) {
    if (!el) return;
    if (el.querySelector('#ngc')) return;
    box = el;
    box.innerHTML = `<div id="ngc">${vueWebcams()}<div id="ngc-cond"></div>${vueLiens()}</div>`;
    if (!box.dataset.ngc) {
      box.dataset.ngc = '1';
      box.addEventListener('click', ev => {
        const d = ev.target.closest('[data-ngc-direct]');
        if (d) lancerDirect(d);
        else if (ev.target.closest('[data-ngc="maj"]')) charger();
      });
    }
    peindre();
    if (!etat.donnees || Date.now() - etat.quand > RAFRAICHIR) charger();
    boucle();
  }

  window.SMPM_NEIGE_COND = { render };
})();
