/* Hélicoptère animé du bandeau pendant le chargement des données.
 *
 * L'hélicoptère de la photo a été retiré des bannières (assets/banniere*.jpg) et remplacé par un sprite
 * (assets/helico.webp, helico-nuit.webp) posé exactement au même endroit, avec un rotor dessiné en SVG.
 * - au début d'un chargement : le rotor tourne ; l'hélicoptère arrive de la droite (au plus une fois
 *   toutes les 30 s, pour ne pas lasser) ;
 * - à la fin : le rotor ralentit puis s'arrête (pales figées, comme sur la photo d'origine).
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
    const left = img.offsetLeft + (iw - dw) * px + X0 * s;
    const top = img.offsetTop + (ih - dh) * py + Y0 * s;
    heli.style.left = left.toFixed(1) + 'px';
    heli.style.top = top.toFixed(1) + 'px';
    heli.style.width = (W0 * s).toFixed(1) + 'px';
    heli.style.setProperty('--heli-fly', Math.max(land.clientWidth - left + 30, 120).toFixed(0) + 'px');
    heli.classList.add('placed');
  }
  place();
  img.addEventListener('load', place);
  window.addEventListener('resize', place);
  if (window.ResizeObserver) new ResizeObserver(place).observe(land);

  let last = 0, offT = null, since = 0;
  function start() {
    clearTimeout(offT);
    const now = Date.now();
    since = now;
    if (!reduce || !reduce.matches) {
      if (now - last > 30000) {
        last = now;
        heli.classList.remove('arrive');
        void heli.offsetWidth;            // relance l'animation d'arrivée
        heli.classList.add('arrive');
      }
      heli.classList.add('on');
    }
  }
  function end() {
    // laisse au moins le temps de l'arrivée avant d'arrêter le rotor
    const wait = Math.max(0, 1900 - (Date.now() - since));
    clearTimeout(offT);
    offT = setTimeout(() => heli.classList.remove('on'), wait);
  }
  window.SMPM_HELI = { start, end };
})();
