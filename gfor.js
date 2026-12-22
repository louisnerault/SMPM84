// GFOR : heures réalisées dans le cadre du GFOR (menu « Heures chefs de section › GFOR »).
// Saisie par les chefs de section, CTD et administrateurs : compteur sans quota, dans « Mon livret » de l'agent
// (affiché seulement si son total est supérieur à 0). Hors quotas, absent de la Vue RH.
// Back-end : backend/Gfor.gs (gfor_list, gfor_submit, gfor_delete).
(() => {
  'use strict';

  const KEY_CACHE = 'smpm_gfor_cache';
  const $ = (sel, root = document) => root.querySelector(sel);
  const app = () => window.SMPM_APP;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
  const fmtH = h => nf.format(h) + ' h';
  const fmtDate = iso => { const [y, m, d] = String(iso).split('-'); return `${d}/${m}/${y}`; };
  const todayIso = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

  let annee = new Date().getFullYear();
  let data = null;
  let dates = [];                      // dates choisies (aaaa-mm-jj)
  const coches = new Set();            // clés des agents cochés
  let envoi = null;                    // { cle, id } : même identifiant si la même saisie est renvoyée après une coupure

  function state(t) { $('#gfor-state').textContent = t || ''; }
  function msg(err, ok) { const f = $('#gfor-form'); $('.error', f).textContent = err || ''; $('.ok', f).textContent = ok || ''; }
  function catch401(e) { if ((app().AUTH_ERRORS || []).includes(e.message)) { app().logout(); return true; } return false; }

  function render() {
    const annees = (data && data.annees) || [annee];
    if (!annees.includes(annee)) annees.unshift(annee);
    $('#gfor-annee').innerHTML = annees.map(a => `<option value="${a}"${a === annee ? ' selected' : ''}>${a}</option>`).join('');
    if (!data) { $('#gfor-list').innerHTML = ''; return; }
    renderAgents();
    const total = data.lignes.reduce((s, l) => s + l.heures, 0);
    $('#gfor-total').textContent = data.lignes.length
      ? `Total ${annee} : ${fmtH(total)} · ${data.lignes.length} saisie${data.lignes.length > 1 ? 's' : ''}`
      : '';
    $('#gfor-list').innerHTML = data.lignes.map(l => `<li class="csh-line">
        <div class="csh-line-head"><strong>${esc(l.nom)} ${esc(l.prenom)}</strong> · ${fmtDate(l.date)} · ${fmtH(l.heures)}
          <span class="csh-tools"><button type="button" class="link gfor-del" data-cle="${esc(l.cle)}">Supprimer</button></span></div>
        <div class="csh-detail">${esc(l.detail)}</div>
        <div class="muted small">Saisi par ${esc(l.saisi)}</div></li>`).join('')
      || '<li class="muted small">Aucune saisie GFOR pour cette année.</li>';
  }

  // ---------- choix des dates et des agents ----------
  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const pl = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const agents = () => (data && data.agents) || [];
  const choisis = () => agents().filter(a => coches.has(a.cle));

  function renderAgents() {
    const q = norm($('#gfor-filtre').value.trim());
    const L = agents().filter(a => !q || norm(a.label).includes(q));
    $('#gfor-agents').innerHTML = L.map(a => `<label><input type="checkbox" value="${esc(a.cle)}"${coches.has(a.cle) ? ' checked' : ''}> ${esc(a.label)}</label>`).join('')
      || '<p class="muted small">Aucun agent.</p>';
    renderChoix();
  }

  function renderChoix() {
    const C = choisis();
    $('#gfor-dates').innerHTML = dates.map(d => `<li>${fmtDate(d)} <button type="button" data-date="${d}" aria-label="Retirer le ${fmtDate(d)}">×</button></li>`).join('');
    $('#gfor-choisis').innerHTML = C.map(a => `<li>${esc(a.label)} <button type="button" data-cle="${esc(a.cle)}" aria-label="Retirer ${esc(a.label)}">×</button></li>`).join('');
    $('#gfor-nb').textContent = C.length ? `${pl(C.length, 'agent')} coché${C.length > 1 ? 's' : ''}` : 'Aucun agent coché';
    $('#gfor-vider').hidden = !C.length;
    const n = C.length * datesVoulues().length;
    $('#gfor-send').textContent = n > 1 ? `Enregistrer ${n} saisies` : 'Enregistrer';
    cacherConflits();
  }

  // Une date restée dans le champ sans « Ajouter » compte aussi
  function datesVoulues() {
    const v = $('#gfor-date').value;
    return v && !dates.includes(v) ? dates.concat(v).sort() : dates;
  }
  function ajouterDate() {
    const v = $('#gfor-date').value;
    if (!v) return msg('Choisissez une date à ajouter.');
    if (v > todayIso()) return msg('La date ne peut pas être dans le futur.');
    msg('');
    dates = datesVoulues();
    $('#gfor-date').value = '';
    renderChoix();
  }
  function cacherConflits() { const c = $('#gfor-conflits'); c.hidden = true; c.innerHTML = ''; }

  // Des agents ont déjà des heures GFOR à ces dates : rien n'est encore enregistré, l'utilisateur choisit
  function montrerConflits(r) {
    const c = $('#gfor-conflits');
    c.innerHTML = `<p><strong>${r.conflits.length > 1 ? `${r.conflits.length} saisies existent` : 'Une saisie existe'} déjà à ces dates.</strong> Rien n’est encore enregistré.</p>
      <ul>${r.conflits.map(x => `<li>${esc(x.label)} · ${fmtDate(x.date)} · ${fmtH(x.heures)} · ${esc(x.detail)}</li>`).join('')}</ul>
      <div class="csh-actions">${r.autres ? `<button type="button" class="primary" data-mode="ignorer">Enregistrer seulement ${r.autres > 1 ? `les ${r.autres} autres` : 'l’autre'}</button>` : ''}
      <button type="button" class="secondary" data-mode="ajouter">Ajouter quand même (heures en plus)</button>
      <button type="button" class="link" data-mode="">Annuler</button></div>`;
    c.hidden = false;
    c.scrollIntoView({ block: 'nearest' });
  }

  async function load() {
    const cache = JSON.parse(localStorage.getItem(KEY_CACHE) || '{}');
    if (cache[annee]) { data = cache[annee]; render(); }
    if (!app() || !app().token()) return;
    state('Chargement…');
    try {
      const r = await app().api('gfor_list', { token: app().token(), annee });
      data = r; annee = r.annee;
      cache[annee] = r; localStorage.setItem(KEY_CACHE, JSON.stringify(cache));
      state('');
      render();
    } catch (e) {
      if (catch401(e)) return;
      state(e instanceof app().NetworkError ? 'Hors réseau : dernières données gardées sur l\'appareil.' : (e.message || 'Chargement impossible'));
    }
  }

  async function submit(ev, doublons = '') {
    if (ev) ev.preventDefault();
    const f = $('#gfor-form');
    const D = datesVoulues(), C = choisis();
    const decl = {
      heures: Number(String(f.elements.heures.value).replace(',', '.')),
      detail: f.elements.detail.value.trim(),
    };
    msg('', '');
    if (!D.length) return msg('Indiquez au moins une date.');
    if (D.some(d => d > todayIso())) return msg('La date ne peut pas être dans le futur.');
    if (!C.length) return msg('Cochez au moins un agent.');
    if (!(decl.heures > 0 && decl.heures <= 24)) return msg('Nombre d\'heures invalide (0,5 à 24).');
    if (decl.detail.length < 3) return msg('Décrivez la formation en quelques mots.');
    const n = D.length * C.length;
    if (data.multi) Object.assign(decl, { agents: C.map(a => a.cle), dates: D, doublons });
    else if (n === 1) Object.assign(decl, { agent: C[0].cle, date: D[0] });   // serveur pas encore à jour
    else return msg('La saisie groupée attend la mise à jour du serveur : pour l\'instant, un agent et une date à la fois.');
    if (n > 1 && !doublons && !confirm(`Enregistrer ${fmtH(decl.heures)} GFOR pour ${pl(C.length, 'agent')} sur ${pl(D.length, 'date')}, soit ${n} saisies ?`)) return;
    const boutons = [$('#gfor-send'), ...document.querySelectorAll('#gfor-conflits button')];
    boutons.forEach(b => { b.disabled = true; });
    try {
      const cle = JSON.stringify(decl);
      if (!envoi || envoi.cle !== cle) envoi = { cle, id: 'gfor-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) };
      const r = await app().api('gfor_submit', { token: app().token(), decl, submission_id: envoi.id });
      if (r.conflits) return montrerConflits(r);
      envoi = null;
      const fait = r.enregistres == null ? n : r.enregistres;
      f.elements.heures.value = 7;
      f.elements.detail.value = '';
      $('#gfor-date').value = ''; $('#gfor-filtre').value = '';
      dates = []; coches.clear();
      renderAgents();
      msg('', (fait > 1 ? `${fait} saisies enregistrées.` : 'Heures enregistrées.') + (r.ignores ? ` ${r.ignores} déjà présente${r.ignores > 1 ? 's' : ''}, non ajoutée${r.ignores > 1 ? 's' : ''}.` : ''));
      annee = Number(D[D.length - 1].slice(0, 4));
      load();
    } catch (e) {
      if (catch401(e)) return;
      msg(e instanceof app().NetworkError ? 'Pas de réponse du serveur : vérifiez le réseau, puis réessayez (pas de risque de doublon).' : (e.message || 'Enregistrement impossible'));
    } finally { boutons.forEach(b => { b.disabled = false; }); }
  }

  async function supprimer(cle) {
    if (!confirm('Supprimer cette saisie GFOR ?')) return;
    try {
      await app().api('gfor_delete', { token: app().token(), cle });
      if (app().flash) app().flash('Saisie supprimée');
      load();
    } catch (e) {
      if (catch401(e)) return;
      alert(e instanceof app().NetworkError ? 'Suppression impossible sans réseau.' : (e.message || 'Suppression impossible'));
    }
  }

  function open() {
    $('#gfor-date').max = todayIso();
    renderAgents();
    load();
  }

  function init() {
    const tab = $('#tab-cs-gfor');
    if (!tab || tab.dataset.ready) return;
    tab.dataset.ready = '1';
    $('#gfor-form').addEventListener('submit', e => submit(e));
    $('#gfor-date-add').addEventListener('click', ajouterDate);
    $('#gfor-date').addEventListener('change', renderChoix);
    $('#gfor-filtre').addEventListener('input', renderAgents);
    $('#gfor-filtre').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    $('#gfor-agents').addEventListener('change', e => {
      if (e.target.checked) coches.add(e.target.value); else coches.delete(e.target.value);
      renderChoix();
    });
    $('#gfor-vider').addEventListener('click', () => { coches.clear(); renderAgents(); });
    $('#gfor-dates').addEventListener('click', e => { const b = e.target.closest('[data-date]'); if (b) { dates = dates.filter(d => d !== b.dataset.date); renderChoix(); } });
    $('#gfor-choisis').addEventListener('click', e => { const b = e.target.closest('[data-cle]'); if (b) { coches.delete(b.dataset.cle); renderAgents(); } });
    $('#gfor-conflits').addEventListener('click', e => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      if (b.dataset.mode) submit(null, b.dataset.mode); else cacherConflits();
    });
    $('#gfor-annee').addEventListener('change', e => { annee = Number(e.target.value); load(); });
    $('#gfor-list').addEventListener('click', e => {
      const del = e.target.closest('.gfor-del');
      if (del) supprimer(del.dataset.cle);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.SMPM_GFOR = { open };
})();
