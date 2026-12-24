/* Bandeau de Noël : les 24 et 25 décembre, le traîneau du père Noël remplace l'hélicoptère
 * et trois rennes encordés remplacent la cordée de sauveteurs.
 *
 * - Les photos passent sur des versions sans hélicoptère ni cordée (assets/banniere-noel*.jpg).
 * - Le traîneau et les rennes sont dessinés ici en SVG, posés sur la photo (même calcul que cordee.js) ;
 *   les rennes marchent pendant le chargement (classe busy posée par cordee.js).
 * - La date est celle de l'appareil, revue à chaque retour dans l'application : rien à désactiver ensuite.
 * - Aperçu hors période : ajouter ?noel=1 à l'adresse.
 * Chargé juste après <picture>, pour que la bonne image soit affichée dès le départ.
 */
(function () {
  'use strict';
  const land = document.querySelector('.landscape');
  const img = land && land.querySelector('picture img');
  const nuit = document.getElementById('banner-night');
  if (!land || !img || !nuit) return;

  const apercu = /[?&]noel=1\b/.test(location.search);
  const cEstNoel = () => { const d = new Date(); return apercu || (d.getMonth() === 11 && (d.getDate() === 24 || d.getDate() === 25)); };
  const srcset = base => [700, 1000, 1400].map(w => `assets/${base}-${w}.jpg ${w}w`).join(', ');
  const normal = { src: img.getAttribute('src'), jour: img.srcset, nuit: nuit.srcset };

  // ---------- dessins (repère : photo d'origine, 2000 × 649 px) ----------
  // Renne tourné vers la droite, sabots à y = 290, dans une case d'environ 290 × 300
  const patte = (cls, d, sabot, c) => `<g class="rn-p ${cls}"><path d="${d}" fill="${c}"/><path d="${sabot}" fill="#241a17"/></g>`;
  const AV = 'M172 168C174 190 180 208 182 226C182 246 182 262 181 278L194 278C196 260 198 244 198 226C202 206 208 190 208 166Z';
  const AR = 'M64 142C58 168 66 186 76 200C72 214 64 224 66 236C70 250 74 264 75 278L88 278C87 262 84 248 84 236C92 222 104 210 108 192C114 174 112 156 108 142Z';
  const SAV = 'M180 276L195 276L201 291L179 291Z', SAR = 'M74 276L89 276L95 291L73 291Z';
  const bois = 'M0 0C-8 -16 -26 -26 -28 -48C-29 -62 -22 -74 -12 -82M-27 -42C-38 -46 -46 -56 -47 -68M-26 -58C-18 -60 -8 -58 0 -64M-3 -6C6 -16 18 -18 28 -30M12 -18C16 -24 16 -30 14 -38';
  const ramure = (x, y, c, o) => `<g transform="translate(${x} ${y})" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${bois}" stroke="${o}" stroke-width="10"/><path d="${bois}" stroke="${c}" stroke-width="6"/></g>`;
  const renne = (x, y, s, ph, nez) => `
  <g transform="translate(${x} ${y}) scale(${s}) translate(-150 -290)" style="--ph:${ph}s">
    <path class="rn-ombre" d="M40 286C70 278 200 278 232 286C250 292 190 302 130 301C70 301 24 296 40 286Z"/>
    <g class="rn">
      <g transform="translate(-20 -5)">${patte('rn-b rn-av', AV, SAV, '#54331f')}</g>
      <g transform="translate(20 -5)">${patte('rn-a rn-ar', AR, SAR, '#54331f')}</g>
      ${ramure(236, 66, '#b8935f', '#4a3222')}
      <path d="M60 138C48 130 44 118 52 112C62 112 72 122 74 134Z" fill="#f3e9d8"/>
      ${patte('rn-b rn-ar', AR, SAR, '#7d4f2e')}
      ${patte('rn-a rn-av', AV, SAV, '#7d4f2e')}
      <path d="M56 156C56 126 84 118 116 122C146 126 170 122 188 104C200 92 206 78 216 68C224 58 240 56 250 64C262 74 272 80 284 86C294 91 294 104 285 108C274 112 262 110 252 112C244 124 242 142 232 160C224 180 206 194 186 196C152 200 128 188 102 190C74 192 56 180 56 156Z" fill="#8f5c36"/>
      <path d="M57 164C62 182 78 192 102 190C128 188 152 200 186 196C206 194 224 180 232 160C214 176 190 180 160 176C124 170 84 180 57 164Z" fill="#69402499"/>
      <path d="M70 134C88 122 112 128 140 130C162 131 180 124 192 110C186 130 166 140 140 139C112 138 90 132 70 134Z" fill="#b07c4d"/>
      <path d="M212 84C206 104 194 116 186 134C184 156 190 176 200 190C214 184 226 174 232 160C242 142 244 124 252 112C238 112 222 102 212 84Z" fill="#efe3cf"/>
      <path d="M200 190C214 184 226 174 232 160C238 149 241 138 245 127C232 146 214 160 193 164C194 174 196 183 200 190Z" fill="#cdbb9f"/>
      <path d="M262 80C270 80 278 83 284 86C294 91 294 104 285 108C276 111 266 110 258 111C262 102 264 90 262 80Z" fill="#d9c3a0"/>
      <path d="M216 72C204 66 194 68 188 76C196 86 208 88 218 82Z" fill="#6b4226"/>
      <ellipse cx="243" cy="78" rx="4.4" ry="5" fill="#1b1210"/><circle cx="244.6" cy="76.2" r="1.5" fill="#fff"/>
      ${ramure(224, 64, '#e2c592', '#5b3f29')}
      <path d="M180 112C182 140 188 168 204 193M118 122C114 146 116 170 122 191" fill="none" stroke="#7e0d1c" stroke-width="11"/>
      <path d="M180 112C182 140 188 168 204 193M118 122C114 146 116 170 122 191M184 140C162 146 138 148 116 146" fill="none" stroke="#d61f33" stroke-width="7"/>
      <g fill="#ffcf40" stroke="#8a5a00" stroke-width="1.5"><circle cx="184" cy="140" r="6"/><circle cx="190" cy="162" r="6"/><circle cx="200" cy="184" r="6"/><circle cx="116" cy="146" r="5"/></g>
      ${nez ? '<circle class="lueur" cx="288" cy="95" r="70" fill="url(#noel-nez)"/><circle cx="288" cy="95" r="9.5" fill="#ff2436"/><circle cx="285" cy="91.5" r="2.8" fill="#ffd9dc"/>' : '<ellipse cx="288" cy="94" rx="7" ry="6" fill="#2a1a16"/>'}
    </g>
  </g>`;

  // Traîneau tourné vers la gauche (comme l'hélicoptère), case de 440 × 230
  const traineau = `
  <g class="tr-place" transform="translate(1268 28) rotate(4 220 110)"><g class="tr">
    <g class="tr-etoiles" fill="#ffe08a">${[[392, 92, 7], [424, 60, 5], [420, 128, 6], [456, 98, 4], [470, 142, 5], [388, 168, 5], [440, 176, 4], [496, 112, 3.5], [366, 30, 4]].map(([x, y, r], i) =>
      `<path style="--i:${i}" d="M${x} ${y - r * 1.7}L${x + r * .45} ${y - r * .45}L${x + r * 1.7} ${y}L${x + r * .45} ${y + r * .45}L${x} ${y + r * 1.7}L${x - r * .45} ${y + r * .45}L${x - r * 1.7} ${y}L${x - r * .45} ${y - r * .45}Z"/>`).join('')}</g>
    <!-- hotte et cadeaux -->
    <g><path d="M226 24L262 14L272 50L236 60Z" fill="#1e8a55"/><path d="M240 20L248 18L258 54L250 56Z" fill="#ffd24a"/>
      <path d="M296 34L326 42L318 74L288 66Z" fill="#2f6fd0"/><path d="M308 37L315 39L307 71L300 69Z" fill="#fff"/></g>
    <path d="M222 120C210 84 228 52 258 48C262 42 278 42 282 48C316 54 332 88 322 124Z" fill="#9a6236"/>
    <path d="M282 48C316 54 332 88 322 124L290 124C304 98 300 68 282 48Z" fill="#744522"/>
    <path d="M254 50C264 56 276 56 286 50" fill="none" stroke="#ffd24a" stroke-width="6" stroke-linecap="round"/>
    <!-- père Noël -->
    <path d="M138 134C130 96 142 68 172 64C206 62 222 92 220 134Z" fill="#d8202f"/>
    <path d="M190 68C212 76 222 102 220 134L196 134C204 110 202 86 190 68Z" fill="#a01322"/>
    <g class="tr-bras"><path d="M150 92C132 84 118 68 110 46L128 38C136 54 148 64 166 72Z" fill="#d8202f"/><path d="M107 49L130 37L126 27L102 39Z" fill="#fff"/><path d="M103 37C94 28 96 14 106 10C112 8 116 12 117 17C122 14 128 18 126 26Z" fill="#23573b"/></g>
    <path d="M134 50C130 78 140 102 164 104C188 102 198 78 194 48Z" fill="#fff"/>
    <path d="M164 104C188 102 198 78 194 48L184 50C186 76 178 94 164 104Z" fill="#d5deea"/>
    <path d="M136 38C134 56 142 66 158 66C176 66 184 54 184 36Z" fill="#f4bd96"/>
    <circle cx="147" cy="58" r="5" fill="#ee8f7a"/><circle cx="141" cy="54" r="6" fill="#f0a081"/>
    <path d="M136 66C142 59 150 60 154 64C160 59 172 60 178 67C168 73 160 72 154 69C148 73 142 71 136 66Z" fill="#fff"/>
    <circle cx="146" cy="48" r="2.8" fill="#2a1a16"/><circle cx="162" cy="48" r="2.8" fill="#2a1a16"/>
    <path d="M134 34C138 10 160 -4 184 4C206 10 218 24 232 22C222 36 204 34 190 34Z" fill="#d8202f"/>
    <path d="M184 4C206 10 218 24 232 22C222 36 204 34 190 34C196 24 194 12 184 4Z" fill="#a01322"/>
    <path d="M130 42C126 32 132 28 140 29C156 25 172 25 188 28C197 28 199 40 191 43C172 39 152 39 138 44C134 45 131 44 130 42Z" fill="#fff"/>
    <circle cx="235" cy="23" r="10" fill="#fff"/>
    <!-- patins -->
    <path d="M104 160L96 202M172 166L170 204M250 166L256 204" stroke="#a8741a" stroke-width="8"/>
    <path d="M56 142C46 122 18 130 16 156C14 186 34 204 64 204L306 204C326 204 338 194 338 180" fill="none" stroke="#8a5a10" stroke-width="13" stroke-linecap="round"/>
    <path d="M56 142C46 122 18 130 16 156C14 186 34 202 64 202L306 202C326 202 338 192 338 180" fill="none" stroke="#f6c445" stroke-width="8" stroke-linecap="round"/>
    <!-- caisse -->
    <path d="M62 100C76 96 78 74 60 70C40 66 28 86 34 108C42 146 72 172 118 172L262 172C304 172 326 130 328 86C340 84 346 66 332 60C312 52 292 70 282 92C272 112 250 120 216 120L128 122C100 122 78 114 62 100Z" fill="#c4142a"/>
    <path d="M40 122C54 152 80 172 118 172L262 172C304 172 326 130 328 86C318 120 296 148 256 150L124 150C88 150 60 140 40 122Z" fill="#8e0c1d"/>
    <path d="M62 100C76 96 78 74 60 70C40 66 28 86 34 108M62 100C78 114 100 122 128 122L216 120C250 120 272 112 282 92C292 70 312 52 332 60C346 66 340 84 328 86" fill="none" stroke="#ffd24a" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M112 146C124 132 140 134 142 144C143 152 132 154 132 146M186 146C198 132 214 134 216 144C217 152 206 154 206 146M256 140C268 126 282 126 284 136" fill="none" stroke="#ffd24a" stroke-width="4.5" stroke-linecap="round"/>
    <!-- lanterne -->
    <circle class="lueur" cx="34" cy="116" r="80" fill="url(#noel-lanterne)"/>
    <path d="M26 104H42V126H26Z" fill="#fff0b0" stroke="#5b3b08" stroke-width="3.5"/>
  </g></g>`;

  const SVG = `<svg viewBox="0 0 2000 649" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
  <defs>
    <radialGradient id="noel-nez"><stop offset="0" stop-color="#ff3040" stop-opacity=".85"/><stop offset=".35" stop-color="#ff3040" stop-opacity=".3"/><stop offset="1" stop-color="#ff3040" stop-opacity="0"/></radialGradient>
    <radialGradient id="noel-lanterne"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".9"/><stop offset=".35" stop-color="#ffd870" stop-opacity=".3"/><stop offset="1" stop-color="#ffd870" stop-opacity="0"/></radialGradient>
  </defs>
  ${traineau}
  <g>
    ${renne(488, 492, .42, -.8, true)}
    <path class="corde" d="M364 432C392 474 420 474 446 440"/>
    ${renne(352, 526, .6, -.42, false)}
    <path class="corde" d="M196 470C236 540 270 530 302 466"/>
    ${renne(160, 606, .95, 0, false)}
    <path class="corde gros" d="M-6 580C30 566 80 540 126 492"/>
  </g></svg>`;

  // ---------- pose sur la photo ----------
  let calque = null, echec = false;
  function placer() {
    const iw = img.clientWidth, ih = img.clientHeight;
    if (!calque || !iw || !ih) return;
    const s = Math.max(iw / 2000, ih / 649), dw = 2000 * s, dh = 649 * s;
    const pos = (getComputedStyle(img).objectPosition || '50% 50%').split(' ');
    const frac = v => String(v).endsWith('%') ? parseFloat(v) / 100 : 0.5;
    calque.style.left = (img.offsetLeft + (iw - dw) * frac(pos[0])).toFixed(1) + 'px';
    calque.style.top = (img.offsetTop + (ih - dh) * frac(pos[1] || '50%')).toFixed(1) + 'px';
    calque.style.width = dw.toFixed(1) + 'px';
    calque.style.height = dh.toFixed(1) + 'px';
  }

  function appliquer() {
    const actif = cEstNoel() && !echec;
    if (actif === !!calque) return;
    if (actif) {
      nuit.srcset = srcset('banniere-noel-nuit');
      img.srcset = srcset('banniere-noel');
      img.src = 'assets/banniere-noel-1000.jpg';
      calque = document.createElement('div');
      calque.className = 'noel-scene';
      calque.setAttribute('aria-hidden', 'true');
      calque.innerHTML = SVG;
      land.appendChild(calque);
    } else {
      calque.remove(); calque = null;
      nuit.srcset = normal.nuit; img.srcset = normal.jour; img.src = normal.src;
    }
    land.classList.toggle('noel', actif);
    placer();
  }
  appliquer();
  img.addEventListener('load', placer);
  // hors ligne avec image de Noël jamais chargée : retour au bandeau habituel, présent dans le cache
  img.addEventListener('error', () => {
    if (!calque) return;
    echec = true;
    appliquer();
    nuit.srcset = 'assets/banniere-nuit-1000.jpg'; img.srcset = 'assets/banniere-1000.jpg';
  });
  window.addEventListener('resize', placer);
  if (window.ResizeObserver) new ResizeObserver(placer).observe(land);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') appliquer(); });
})();
