/* Bandeau de Noël : les 24 et 25 décembre, le traîneau du père Noël remplace l'hélicoptère
 * et trois rennes encordés remplacent la cordée de sauveteurs.
 *
 * - Les photos passent sur des versions sans hélicoptère ni cordée (assets/banniere-noel*.jpg).
 * - Le traîneau et les rennes (assets/noel-*.webp, images générées puis détourées) sont posés sur la photo
 *   (même calcul que cordee.js) ;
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

  // ---------- scène (repère : photo d'origine, 2000 × 649 px) : images détourées, ombres et corde ----------
  // [fichier, gauche, haut, largeur, hauteur, décalage du pas]
  const RENNES = [
    ['noel-renne-3', 440, 376, 105, 125, '-.7s'],
    ['noel-renne-2', 275, 329, 155, 203, '-.35s'],
    ['noel-renne-1', 32, 304, 245, 302, '0s'],
  ];
  const pc = (v, t) => (v / t * 100).toFixed(3) + '%';
  const image = (cls, [f, x, y, w, h, ph]) => `<img class="${cls}" src="assets/${f}.webp" alt="" decoding="async" style="left:${pc(x, 2000)};top:${pc(y, 649)};width:${pc(w, 2000)};height:${pc(h, 649)}${ph ? ';--ph:' + ph : ''}">`;
  const SCENE = `
  <svg class="ombres" viewBox="0 0 2000 649" preserveAspectRatio="none">
    <g><ellipse cx="150" cy="603" rx="128" ry="9"/><ellipse cx="346" cy="529" rx="74" ry="6"/><ellipse cx="490" cy="499" rx="50" ry="4"/></g>
    <g class="longues"><path d="M40 602C120 590 220 592 262 602C330 616 300 634 220 630C140 628 60 618 40 602Z"/><path d="M280 529C330 520 400 522 424 530C464 540 440 552 392 549C340 547 296 540 280 529Z"/></g>
  </svg>
  ${RENNES.map(r => image('renne', r)).join('')}
  <svg class="cordes" viewBox="0 0 2000 649" preserveAspectRatio="none">
    <path d="M-6 566C60 552 130 512 172 432"/><path d="M209 491C246 556 318 522 372 445"/><path d="M373 445C404 494 456 480 497 428"/>
  </svg>
  <i class="nez"></i>
  <div class="vol"><i class="halo"></i><img src="assets/noel-traineau.webp" alt="" decoding="async"></div>`;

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

  function repli() {
    if (!calque) return;
    echec = true;
    appliquer();
    nuit.srcset = 'assets/banniere-nuit-1000.jpg'; img.srcset = 'assets/banniere-1000.jpg';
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
      calque.innerHTML = SCENE;
      calque.querySelectorAll('img').forEach(i => i.addEventListener('error', repli));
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
  img.addEventListener('error', repli);
  window.addEventListener('resize', placer);
  if (window.ResizeObserver) new ResizeObserver(placer).observe(land);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') appliquer(); });
})();
