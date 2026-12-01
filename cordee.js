/* Cordée de trois sauveteurs qui marche dans la neige du bandeau pendant le chargement des données.
 *
 * Les trois personnages ont été retirés des bannières (assets/banniere*.jpg) et reposés exactement à leur
 * place sous forme de calques (assets/cordee.webp, cordee-nuit.webp : corps, jambe avant, jambe arrière).
 * Ce script colle la zone sur la photo (object-fit: cover + object-position) ; la marche est en CSS,
 * active quand le bandeau porte la classe busy. Piloté par la barre de progression (app.js) via window.SMPM_CORDEE.
 */
(function () {
  'use strict';
  const land = document.querySelector('.landscape');
  const cordee = document.getElementById('cordee');
  const img = land && land.querySelector('picture img');
  if (!land || !cordee || !img) return;

  // photo d'origine : 2000 × 649 px ; zone de la cordée : 400 × 315 px à (90, 290)
  const NAT_W = 2000, NAT_H = 649;
  function place() {
    const iw = img.clientWidth, ih = img.clientHeight;
    if (!iw || !ih) return;
    const s = Math.max(iw / NAT_W, ih / NAT_H);
    const dw = NAT_W * s, dh = NAT_H * s;
    const pos = (getComputedStyle(img).objectPosition || '50% 50%').split(' ');
    const frac = (v, free) => v.endsWith('%') ? parseFloat(v) / 100 : (free ? parseFloat(v) / free : 0.5);
    const bx = img.offsetLeft + (iw - dw) * frac(pos[0], iw - dw);
    const by = img.offsetTop + (ih - dh) * frac(pos[1] || '50%', ih - dh);
    cordee.style.left = (bx + 90 * s).toFixed(1) + 'px';
    cordee.style.top = (by + 290 * s).toFixed(1) + 'px';
    cordee.style.width = (400 * s).toFixed(1) + 'px';
    cordee.classList.add('placed');
  }
  place();
  img.addEventListener('load', place);
  window.addEventListener('resize', place);
  if (window.ResizeObserver) new ResizeObserver(place).observe(land);

  // marche pendant le chargement, au moins deux pas même si la réponse est immédiate
  let since = 0, offT = null;
  function start() { clearTimeout(offT); since = Date.now(); land.classList.add('busy'); }
  function end() {
    clearTimeout(offT);
    offT = setTimeout(() => land.classList.remove('busy'), Math.max(0, 1150 - (Date.now() - since)));
  }
  window.SMPM_CORDEE = { start, end };
})();
