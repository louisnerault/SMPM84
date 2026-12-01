/* Hélicoptère animé du bandeau pendant le chargement des données.
 *
 * L'hélicoptère de la photo a été retiré des bannières (assets/banniere*.jpg) et remplacé par un sprite
 * (assets/helico.webp, helico-nuit.webp) posé exactement au même endroit, avec un rotor dessiné en SVG.
 * Au début d'un chargement : le rotor tourne et, au plus une fois toutes les 30 s (pour ne pas lasser),
 *   1. l'hélicoptère entre par la gauche, traverse le bandeau en piqué, vire sur la droite (demi-tour)
 *      et revient se stabiliser à sa place avec un léger cabré ;
 *   2. un sauveteur héliporté descend au treuil, se balance au bout du câble pendant le chargement ;
 *   3. le chargement fini, il est remonté, puis le rotor s'arrête (pales figées comme sur la photo).
 * Pendant tout le chargement, la cordée de trois sauveteurs marche dans la neige (classe busy sur le bandeau).
 * Piloté par la barre de progression (app.js : SMPM_PROGRESS) via window.SMPM_HELI.
 */
(function () {
  'use strict';
  const land = document.querySelector('.landscape');
  const heli = document.getElementById('heli');
  const img = land && land.querySelector('picture img');
  if (!land || !heli || !img) return;

  // dimensions de la photo d'origine et position du sprite dans cette photo (px, image de 2000 px)
  const NAT_W = 2000, NAT_H = 649, X0 = 1240, Y0 = 40, W0 = 480;
  const cordee = document.getElementById('cordee');
  const winch = heli.querySelector('.winch'), cable = heli.querySelector('.winch-cable'), man = heli.querySelector('.winch-man');
  let manW = 0, manH = 0, drop = 0, geo = null;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  // suit l'affichage de la photo (object-fit: cover + object-position) pour rester collé à elle
  function place() {
    const iw = img.clientWidth, ih = img.clientHeight;
    if (!iw || !ih) return;
    const s = Math.max(iw / NAT_W, ih / NAT_H);
    const dw = NAT_W * s, dh = NAT_H * s;
    const pos = (getComputedStyle(img).objectPosition || '50% 50%').split(' ');
    const frac = (v, free) => v.endsWith('%') ? parseFloat(v) / 100 : (free ? parseFloat(v) / free : 0.5);
    const px = frac(pos[0], iw - dw), py = frac(pos[1] || '50%', ih - dh);
    const bx = img.offsetLeft + (iw - dw) * px, by = img.offsetTop + (ih - dh) * py;   // coin de la photo affichée
    const left = bx + X0 * s;
    const top = by + Y0 * s;
    if (cordee) {                             // cordée : zone 400 × 315 px à (90, 290) dans la photo de 2000 px
      cordee.style.left = (bx + 90 * s).toFixed(1) + 'px';
      cordee.style.top = (by + 290 * s).toFixed(1) + 'px';
      cordee.style.width = (400 * s).toFixed(1) + 'px';
      cordee.classList.add('placed');
    }
    heli.style.left = left.toFixed(1) + 'px';
    heli.style.top = top.toFixed(1) + 'px';
    heli.style.width = (W0 * s).toFixed(1) + 'px';
    // point du treuil sur le sprite (px de l'image de 2000 px) et longueur de descente jusqu'au bas du bandeau
    const w = W0 * s;
    winch.style.left = (262 * s).toFixed(1) + 'px';
    winch.style.top = (58 * s).toFixed(1) + 'px';
    manW = Math.max(9, w * 0.07); manH = manW * 56 / 30;
    man.style.width = manW.toFixed(1) + 'px'; man.style.height = manH.toFixed(1) + 'px'; man.style.marginLeft = (-manW / 2).toFixed(1) + 'px';
    drop = Math.max(20, land.clientHeight - (top + 58 * s) - manH - 6);
    cable.style.height = drop.toFixed(1) + 'px';
    geo = { left, top, w, landW: land.clientWidth, landH: land.clientHeight };
    heli.classList.add('placed');
  }
  place();
  img.addEventListener('load', place);
  window.addEventListener('resize', place);
  if (window.ResizeObserver) new ResizeObserver(place).observe(land);

  const wait = ms => new Promise(r => setTimeout(r, ms));
  const anim = (el, kf, o) => el.animate ? el.animate(kf, o).finished.catch(() => {}) : Promise.resolve();

  // 1. arrivée en virage : trajectoire calculée sur la taille réelle du bandeau (décalages depuis la place finale)
  function arrive() {
    place();
    if (!geo) return Promise.resolve();
    const { left, w, landW, landH } = geo;
    const t = (x, y, r, sx, sc) => ({ transform: `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) rotate(${r}deg) scale(${(sx * sc).toFixed(3)}, ${sc})` });
    const k = (o, x, y, r, sx, sc, e) => Object.assign(t(x, y, r, sx, sc), { offset: o, easing: e || 'ease-in-out' });
    const right = landW - left - w;           // place disponible à droite de la position finale
    return anim(heli, [
      k(0,    -left - w * 1.2,          landH * .32,  9, -1, .8, 'linear'),   // hors champ à gauche, nez à droite, en piqué
      k(.38,  right * .55,              landH * .2,   8, -1, .85),            // traverse le bandeau
      k(.55,  right + w * .15,          landH * .02,  2, -.7, .8),            // ralentit et commence le virage en montée
      k(.64,  right + w * .1,           -landH * .08, 0,  0, .75),            // de profil vers le fond (lacet)
      k(.73,  right * .8,               -landH * .06, -3, .7, .8),            // a fait demi-tour, nez à gauche
      k(.88,  -w * .04,                 landH * .015, 5,  1, .98),            // approche, cabré pour freiner
      k(1,    0,                        0,            0,  1, 1),
    ], { duration: 4600, fill: 'none' });
  }

  // 2. / 3. treuil : descente ou remontée du sauveteur
  function hoist(down) {
    winch.classList.add('out');
    const d = 2600;
    const a = anim(cable, [{ transform: 'scaleY(' + (down ? 0 : 1) + ')' }, { transform: 'scaleY(' + (down ? 1 : 0) + ')' }], { duration: d, easing: 'ease-in-out', fill: 'forwards' });
    const b = anim(man, [
      { transform: 'translateY(' + (down ? 0 : drop) + 'px)', opacity: down ? 0 : 1 },
      { opacity: 1, offset: down ? .12 : .88 },
      { transform: 'translateY(' + (down ? drop : 0) + 'px)', opacity: down ? 1 : 0 },
    ], { duration: d, easing: 'ease-in-out', fill: 'forwards' });
    return Promise.all([a, b]).then(() => { if (!down) winch.classList.remove('out'); });
  }

  async function scenario() {
    await arrive();
    await wait(400);
    await hoist(true);
    await wait(1200);                         // reste au moins un instant en bas
    while (loading) await wait(250);
    await hoist(false);
  }

  let last = 0, offT = null, loading = false, seq = null;
  function stopRotor() { clearTimeout(offT); offT = setTimeout(() => { heli.classList.remove('on'); land.classList.remove('busy'); }, 300); }
  function start() {
    loading = true;
    clearTimeout(offT);
    if (reduce && reduce.matches) return;
    heli.classList.add('on');
    land.classList.add('busy');                // la cordée marche
    const now = Date.now();
    if (!seq && now - last > 30000 && heli.animate) {
      last = now;
      seq = scenario().catch(() => {}).finally(() => { seq = null; if (!loading) stopRotor(); });
    }
  }
  function end() {
    loading = false;
    if (!seq) stopRotor();                    // sinon : le scénario se termine (remontée) puis arrête le rotor
  }
  window.SMPM_HELI = { start, end };
})();
