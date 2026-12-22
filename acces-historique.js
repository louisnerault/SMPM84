// Historique des connexions d'un responsable RH ou d'un personnel GST (bouton « Historique » des cartes de
// rh-admin.js et gst-admin.js ; CTD et administrateurs, droits contrôlés par le serveur).
// Actions serveur (dépôt privé, Connexions.gs) : rh_admin_historique, gst_admin_historique. Rien n'est gardé sur l'appareil.
(() => {
  'use strict';

  const app = () => window.SMPM_APP;
  let dlg = null, demande = 0;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const maj = s => s.charAt(0).toUpperCase() + s.slice(1);

  function dialogue() {
    if (dlg) return dlg;
    dlg = el('dialog', 'ann-dialog acch-dialog');
    dlg.setAttribute('aria-labelledby', 'acch-titre');
    const titre = el('h2'); titre.id = 'acch-titre';
    const etat = el('p', 'muted small'); etat.id = 'acch-etat'; etat.setAttribute('role', 'status');
    const corps = el('div'); corps.id = 'acch-corps';
    const btns = el('div', 'ann-dialog-btns');
    const fermer = el('button', '', 'Fermer'); fermer.type = 'button';
    fermer.addEventListener('click', () => dlg.close());
    btns.append(fermer);
    dlg.append(titre, etat, corps, btns);
    dlg.addEventListener('close', () => { demande++; });
    document.body.append(dlg);
    return dlg;
  }

  function afficher(visites) {
    const etat = dlg.querySelector('#acch-etat'), corps = dlg.querySelector('#acch-corps');
    if (!visites.length) { etat.textContent = 'Aucune connexion enregistrée sur les 12 derniers mois.'; return; }
    const recentes = visites.filter(d => Date.now() - d < 30 * 86400000).length;
    etat.textContent = `${pluriel(visites.length, 'connexion')} sur 12 mois, dont ${recentes} sur les 30 derniers jours.`;
    let mois = '', liste = null, compte = null, n = 0;
    visites.forEach(d => {
      const m = maj(d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
      if (m !== mois) {
        mois = m; n = 0;
        const h = el('h3', 'acch-mois', m);
        compte = el('span'); h.append(compte);
        liste = el('ul', 'acch-liste');
        corps.append(h, liste);
      }
      compte.textContent = pluriel(++n, 'connexion');
      const li = el('li');
      li.append(el('span', '', maj(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))),
        el('span', '', d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })));
      liste.append(li);
    });
    corps.append(el('p', 'muted small', 'Une ligne par heure d’utilisation au plus. Historique tenu depuis décembre 2026 : avant, seule la dernière connexion était connue.'));
  }

  async function open(action, c) {
    const d = dialogue(), moi = ++demande;
    const etat = d.querySelector('#acch-etat');
    d.querySelector('#acch-titre').textContent = `Connexions de ${c.prenom} ${c.nom}`.replace(/\s+/g, ' ').trim();
    d.querySelector('#acch-corps').replaceChildren();
    etat.classList.remove('error');
    etat.textContent = 'Chargement de l’historique…';
    d.showModal();
    try {
      const r = await app().api(action, { token: app().token(), id: c.id });
      if (moi !== demande) return;
      afficher((r.visites || []).map(x => new Date(x)).filter(x => !isNaN(x)));
    } catch (err) {
      if (app().AUTH_ERRORS.includes(err.message)) { d.close(); app().logout(); return; }
      if (moi !== demande) return;
      etat.classList.add('error');
      etat.textContent = err instanceof app().NetworkError ? `${app().netLabel()} : l’historique demande le réseau.` : err.message;
    }
  }

  window.SMPM_ACCES_HIST = { open };
})();
