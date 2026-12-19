// Espace GST (gst.html) : personnels du Groupement des Services Techniques, extérieurs à la spécialité.
// Sur le modèle de l'espace RH (rh.js) : pas de menu, pensé pour l'ordinateur, aucun lien depuis l'écran de connexion
// des spécialistes (l'adresse est envoyée dans l'e-mail d'invitation). Connexion par e-mail et mot de passe ;
// activation et mot de passe oublié par code reçu PAR E-MAIL.
// Consultation seule : écrans du tableau de bord (dashboard.js) limités aux thèmes Inventaires, Matériel et Cordes,
// données lues par l'action gst_dash (Gst.gs, dépôt privé). Jeton propre (clé smpm_gst_token, préfixe « gst_ ») ;
// les données ne sont pas gardées sur l'appareil.
// Vue GST du CTD et des administrateurs : gst.html?vue=admin, avec le jeton de l'application.
(() => {
  'use strict';

  const API_URL = window.SMPM_CONFIG.API_URL;
  const KEY_TOKEN = 'smpm_gst_token';
  const KEY_EMAIL = 'smpm_gst_email';
  const KEY_APP_TOKEN = 'smpm_token';
  const AUTH_ERRORS = ['Session invalide', 'Session expirée', 'Accès révoqué'];
  const VUE_ADMIN = new URLSearchParams(location.search).get('vue') === 'admin';
  const $ = s => document.querySelector(s);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const S = { email: '', ouvert: false };

  class NetworkError extends Error {}

  async function api(action, payload) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 120000) : null;
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action }, payload || {})), signal: ctrl ? ctrl.signal : undefined,
      });
    } catch (e) {
      throw new NetworkError(e && e.name === 'AbortError' ? 'Réseau trop lent, réessayez' : 'Réseau indisponible');
    } finally { if (timer) clearTimeout(timer); }
    if (!res.ok) throw new Error('Serveur indisponible (HTTP ' + res.status + ')');
    let data;
    try { data = await res.json(); } catch (e) { throw new Error('Réponse inattendue du serveur'); }
    if (!data || !data.ok) throw new Error((data && data.error) || 'Erreur');
    return data;
  }

  // Configuration du tableau de bord (lue par dashboard.js, chargé après ce fichier)
  window.SMPM_DASH_CFG = { themes: ['ctrl', 'accueil', 'mat', 'cordes', 'inv'], action: 'gst_dash', prefKey: 'smpm_gst_dash_pref2' };
  // Interface attendue par dashboard.js (à la place de celle de app.js)
  window.SMPM_APP = {
    api: async (action, payload) => {
      try {
        const r = await api(action, payload);
        if (r.moi) identite(r.moi);
        return r;
      } catch (e) {
        if (VUE_ADMIN && AUTH_ERRORS.includes(e.message)) throw new Error('Session de l’application terminée : reconnectez-vous à l’application SMPM 84.');
        throw e;
      }
    },
    token: () => store.get(VUE_ADMIN ? KEY_APP_TOKEN : KEY_TOKEN),
    NetworkError, AUTH_ERRORS,
    logout: () => { deconnecter(); $('#gst-form-login .error').textContent = 'Session terminée : reconnectez-vous.'; },
    netLabel: () => (navigator.onLine ? 'Serveur occupé' : 'Hors ligne'),
    allInterv: () => false,
  };

  const VIEWS = ['loading', 'login', 'activate', 'verify'];
  function show(v) {
    VIEWS.forEach(x => { $('#gst-view-' + x).hidden = x !== v; });
    $('#tab-cs-tableau').hidden = v !== 'app';
    document.body.classList.toggle('rh-connecte', v === 'app');
    $('#gst-logout').hidden = v !== 'app' || VUE_ADMIN;
    $('#gst-retour').hidden = !VUE_ADMIN;
    document.querySelectorAll('.error').forEach(p => { p.textContent = ''; });
    if (v !== 'app') { $('#gst-title').textContent = 'SMPM 84'; $('#gst-sub').textContent = 'Espace GST'; }
    const last = store.get(KEY_EMAIL);
    if (last) document.querySelectorAll('input[name="email"]').forEach(i => { if (!i.value) i.value = last; });
  }
  function busy(form, on) { form.querySelectorAll('button, input').forEach(x => { x.disabled = on; }); }

  function identite(p) {
    if (!p) return;
    if (p.role === 'gst') {             // réponse de gst_dash
      $('#gst-title').textContent = p.qui || 'Espace GST';
      $('#gst-sub').textContent = p.vue_admin ? 'Vue GST · CTD et administrateurs' : 'Espace GST · SMPM 84';
      return;
    }
    $('#gst-title').textContent = `${p.prenom || ''} ${p.nom || ''}`.trim() || 'Espace GST';
    $('#gst-sub').textContent = 'Espace GST · SMPM 84';
  }
  function ouvrir() {
    show('app');
    // Aide « Comment lire cet espace ? » ouverte à la première visite sur l'appareil
    const aide = $('#gst-aide');
    if (aide && !store.get('smpm_gst_aide_vue')) { aide.open = true; store.set('smpm_gst_aide_vue', '1'); }
    S.ouvert = true;
    if (window.SMPM_DASH) window.SMPM_DASH.open();
  }
  function entrer(token, g) {
    store.set(KEY_TOKEN, token);
    if (window.SMPM_DASH) window.SMPM_DASH.reset();
    identite(g);
    ouvrir();
  }
  function deconnecter() {
    store.del(KEY_TOKEN);
    if (window.SMPM_DASH) { window.SMPM_DASH.reset(); window.SMPM_DASH.close(); }
    const b = $('#dash-body'); if (b) b.innerHTML = '';
    S.ouvert = false;
    show('login');
  }

  // ---------- connexion ----------
  $('#gst-form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.error');
    const email = f.elements.email.value.trim();
    err.textContent = '';
    busy(f, true);
    try {
      const r = await api('gst_login', { email, password: f.elements.password.value });
      store.set(KEY_EMAIL, email);
      f.elements.password.value = '';
      entrer(r.token, r.gst);
    } catch (x) { err.textContent = x.message; } finally { busy(f, false); }
  });
  async function envoyerCode(email) {
    S.email = email;
    await api('gst_request_code', { email });
    store.set(KEY_EMAIL, email);
    $('#gst-verify-intro').textContent = `Un code à 6 chiffres vient d’être envoyé à ${email} (valable 10 minutes). `
      + 'Consultez votre messagerie, y compris les courriers indésirables (spams). Saisissez le code ci-dessous, puis choisissez votre mot de passe.';
    show('verify');
    $('#gst-form-verify').elements.code.focus();
  }
  $('#gst-form-request').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.error');
    busy(f, true);
    try { await envoyerCode(f.elements.email.value.trim()); } catch (x) { err.textContent = x.message; } finally { busy(f, false); }
  });
  $('#gst-form-verify').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.error');
    busy(f, true);
    try {
      const r = await api('gst_verify_code', { email: S.email || store.get(KEY_EMAIL), code: f.elements.code.value.trim(), password: f.elements.password.value });
      f.reset();
      entrer(r.token, r.gst);
    } catch (x) { err.textContent = x.message; } finally { busy(f, false); }
  });
  document.querySelectorAll('[data-gst-goto]').forEach(b => b.addEventListener('click', () => show(b.dataset.gstGoto)));
  $('#gst-logout').addEventListener('click', deconnecter);

  // ---------- démarrage (après le chargement de dashboard.js) ----------
  window.addEventListener('DOMContentLoaded', async () => {
    // Lien « Activer mon accès » de l'invitation (gst.html?activer=<e-mail>) : adresse pré-remplie, code envoyé tout de suite
    const activer = new URLSearchParams(location.search).get('activer');
    if (activer && !VUE_ADMIN) {
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
      const email = activer.trim();
      store.del(KEY_TOKEN);
      $('#gst-form-request').elements.email.value = email;
      show('activate');
      const f = $('#gst-form-request'), err = f.querySelector('.error');
      busy(f, true);
      err.textContent = 'Envoi du code…';
      try { await envoyerCode(email); } catch (x) { err.textContent = x.message; } finally { busy(f, false); }
      return;
    }
    if (VUE_ADMIN) {
      $('#gst-title').textContent = 'Vue GST';
      $('#gst-sub').textContent = 'CTD et administrateurs';
      if (!store.get(KEY_APP_TOKEN)) {
        show('login');
        $('#gst-form-login .error').textContent = 'Connectez-vous d’abord à l’application SMPM 84 (CTD ou administrateur).';
        return;
      }
      return ouvrir();
    }
    const token = store.get(KEY_TOKEN);
    if (!token) return show('login');
    show('loading');
    try {
      const r = await api('gst_moi', { token });
      identite(r.gst);
      ouvrir();
    } catch (x) {
      if (AUTH_ERRORS.includes(x.message)) return deconnecter();
      ouvrir();                                           // serveur lent : le tableau de bord réessaiera
    }
  });
})();
