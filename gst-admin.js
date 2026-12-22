// Personnels GST — gestion des comptes (menu « Administration › GST », CTD et administrateurs).
// Les personnels du Groupement des Services Techniques sont extérieurs à la spécialité : ils se connectent sur gst.html
// et consultent, en lecture seule, les inventaires, l'utilisation du matériel et des cordes, et le parc des cordes.
// Aucun lien depuis l'écran de connexion des spécialistes : l'adresse de gst.html est envoyée dans l'invitation.
// Actions serveur (dépôt privé, Gst.gs) : gst_admin_list, gst_admin_save, gst_admin_revoke, gst_admin_renvoyer.
// Données gardées en mémoire seulement : la rubrique demande le réseau.
(() => {
  'use strict';

  const $ = sel => document.querySelector(sel);
  const app = () => window.SMPM_APP;
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const S = { data: null, loading: false, busy: false, edit: null };
  const lienGst = () => new URL('gst.html', location.href).href;

  function el(tag, attrs, ...children) {
    const n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(k => {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    children.flat().forEach(c => { if (c !== null && c !== undefined && c !== false) n.append(c); });
    return n;
  }
  function setState(t, err) { const p = $('#gsta-state'); p.textContent = t || ''; p.classList.toggle('error', !!err); }
  function vu(iso) {
    if (!iso) return 'Jamais connecté';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return 'Dernière connexion : ' + d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  function erreur(err, ou) {
    if (app().AUTH_ERRORS.includes(err.message)) { app().logout(); return ''; }
    return err instanceof app().NetworkError ? `${app().netLabel()} : ${ou}` : err.message;
  }

  function open() {
    const lien = $('#gsta-lien');
    if (lien) { lien.href = lienGst(); lien.textContent = lienGst(); }
    if (S.data) render();
    if (!S.loading) load();
  }

  async function load() {
    S.loading = true;
    setState(S.data ? 'Mise à jour…' : 'Chargement des accès GST…');
    try {
      const res = await app().api('gst_admin_list', { token: app().token() });
      S.data = { comptes: res.comptes || [] };
      setState('');
      render();
    } catch (err) {
      const m = erreur(err, 'la gestion des accès GST demande le réseau.');
      if (m) setState(m, true);
    } finally { S.loading = false; }
  }

  function statut(c) {
    if (c.revoked) return el('span', { class: 'chip chip-ro', text: 'Révoqué' });
    if (!c.active) return el('span', { class: 'chip rha-attente', text: 'Activation en attente' });
    return el('span', { class: 'chip chip-edit', text: 'Actif' });
  }

  function render() {
    const q = fold($('#gsta-search').value);
    const list = S.data.comptes.filter(c => !q || fold([c.nom, c.prenom, c.email, c.fonction].join(' ')).includes(q));
    $('#gsta-count').textContent = `${list.length} personnel${list.length > 1 ? 's' : ''} GST`;
    $('#gsta-empty').hidden = list.length > 0;
    $('#gsta-empty').textContent = S.data.comptes.length ? 'Aucun personnel ne correspond à la recherche.' : 'Aucun personnel GST pour l’instant.';
    $('#gsta-list').replaceChildren(...list.map(c => el('li', { class: 'ann-card' + (c.revoked ? ' pers-inactif' : '') },
      el('div', { class: 'ann-head' },
        el('h3', { class: 'ann-name' }, `${c.nom} ${c.prenom}`.trim()),
        statut(c)),
      el('p', { class: 'ann-meta', text: [c.fonction, c.email].filter(Boolean).join(' · ') }),
      el('p', { class: 'ann-meta', text: [vu(c.derniere_connexion), c.cree_par ? 'Créé par ' + c.cree_par : ''].filter(Boolean).join(' · ') }),
      el('div', { class: 'pers-actions rha-actions' },
        c.revoked ? null : el('button', { type: 'button', class: 'link', text: 'Renvoyer le mail', onclick: () => renvoyer(c) }),
        el('button', { type: 'button', class: 'link', text: c.revoked ? 'Rétablir' : 'Révoquer', onclick: () => revoke(c) }),
        el('button', { type: 'button', class: 'link', text: 'Historique', onclick: () => window.SMPM_ACCES_HIST.open('gst_admin_historique', c) }),
        el('button', { type: 'button', class: 'link', text: 'Modifier', onclick: () => edit(c) })))));
  }

  // ---------- fenêtre de création / modification ----------
  function dialog() {
    let d = $('#gsta-dialog');
    if (d) return d;
    d = el('dialog', { id: 'gsta-dialog', class: 'ann-dialog pers-dialog', 'aria-labelledby': 'gsta-dialog-title' },
      el('form', { id: 'gsta-form', method: 'dialog', onsubmit: save },
        el('h2', { id: 'gsta-dialog-title' }),
        el('label', null, 'Nom', el('input', { type: 'text', name: 'nom', maxlength: 60, required: true, autocomplete: 'off' })),
        el('label', null, 'Prénom', el('input', { type: 'text', name: 'prenom', maxlength: 60, autocomplete: 'off' })),
        el('label', null, 'Adresse e-mail', el('input', { type: 'email', name: 'email', required: true, autocomplete: 'off' })),
        el('label', null, 'Fonction au GST (facultatif)', el('input', { type: 'text', name: 'fonction', maxlength: 80, autocomplete: 'off', placeholder: 'ex. responsable EPI, magasinier…' })),
        el('p', { class: 'muted small', id: 'gsta-note' }),
        el('p', { class: 'error small', id: 'gsta-error', role: 'alert' }),
        el('div', { class: 'ann-dialog-btns' },
          el('button', { type: 'button', text: 'Annuler', onclick: () => d.close() }),
          el('button', { type: 'submit', class: 'primary', id: 'gsta-save', text: 'Enregistrer' }))));
    $('#tab-admin-gst').append(d);
    return d;
  }

  function edit(c) {
    S.edit = c || null;
    const d = dialog(), f = $('#gsta-form');
    $('#gsta-dialog-title').textContent = c ? `Modifier le personnel GST ${c.prenom} ${c.nom}`.trim() : 'Nouveau personnel GST';
    f.elements.nom.value = c ? c.nom : '';
    f.elements.prenom.value = c ? c.prenom : '';
    f.elements.email.value = c ? c.email : '';
    f.elements.fonction.value = c ? c.fonction || '' : '';
    $('#gsta-note').textContent = c
      ? 'Changer l’adresse e-mail oblige la personne à réactiver son accès (une nouvelle invitation lui est envoyée).'
      : 'Une invitation est envoyée par e-mail avec l’adresse de l’espace GST : la personne y active son accès avec un code reçu par e-mail.';
    $('#gsta-error').textContent = '';
    $('#gsta-save').disabled = false;
    d.showModal();
  }

  async function save(e) {
    e.preventDefault();
    if (S.busy) return;
    const f = $('#gsta-form');
    const gst = {
      nom: f.elements.nom.value.trim(), prenom: f.elements.prenom.value.trim(),
      email: f.elements.email.value.trim(), fonction: f.elements.fonction.value.trim(),
    };
    if (S.edit) gst.id = S.edit.id;
    S.busy = true;
    $('#gsta-save').disabled = true;
    $('#gsta-error').textContent = '';
    try {
      const res = await app().api('gst_admin_save', { token: app().token(), gst, lien: lienGst() });
      S.data = { comptes: res.comptes || [] };
      $('#gsta-dialog').close();
      setState(res.message || 'Enregistré');
      render();
    } catch (err) {
      $('#gsta-error').textContent = erreur(err, 'réessayez avec du réseau.');
      $('#gsta-save').disabled = false;
    } finally { S.busy = false; }
  }

  async function revoke(c) {
    if (S.busy) return;
    const v = !c.revoked;
    if (v && !confirm(`Révoquer l’accès de ${c.prenom} ${c.nom} ? La personne est déconnectée immédiatement de tous ses appareils.`.trim())) return;
    S.busy = true;
    setState(v ? 'Révocation…' : 'Rétablissement…');
    try {
      const res = await app().api('gst_admin_revoke', { token: app().token(), id: c.id, revoked: v });
      S.data = { comptes: res.comptes || [] };
      setState(res.message || '');
      render();
    } catch (err) {
      const m = erreur(err, 'réessayez avec du réseau.');
      if (m) setState(m, true);
    } finally { S.busy = false; }
  }

  async function renvoyer(c) {
    if (S.busy) return;
    if (!confirm(`Renvoyer le mail de connexion à ${c.email} ?`)) return;
    S.busy = true;
    setState('Envoi du mail…');
    try {
      const res = await app().api('gst_admin_renvoyer', { token: app().token(), id: c.id, lien: lienGst() });
      S.data = { comptes: res.comptes || [] };
      setState(res.message || 'Mail renvoyé');
      render();
    } catch (err) {
      const m = erreur(err, 'réessayez avec du réseau.');
      if (m) setState(m, true);
    } finally { S.busy = false; }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const s = $('#gsta-search'), n = $('#gsta-new');
    if (s) s.addEventListener('input', () => { if (S.data) render(); });
    if (n) n.addEventListener('click', () => { if (S.data) edit(null); });
  });

  window.SMPM_GST_ADMIN = {
    open,
    reset() { S.data = null; S.edit = null; const l = $('#gsta-list'); if (l) l.replaceChildren(); },
  };
})();
