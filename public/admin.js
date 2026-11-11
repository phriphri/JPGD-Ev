// Espace gestionnaire
const ICON = {
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.7 11.8 11.8 0 004.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
};

const DEFAULT_MSG = 'Bonjour {prenom},\n\nL\'équipe d\'évangélisation de {organisation} vous rappelle « {activite} », le {date} à {heure} ({lieu}).\n\nNous serons heureux de vous accueillir. Que Dieu vous bénisse.';

let me = null;
let config = null;
let settings = {};
let activitesCache = null;
let membresCache = null;
const filt = { q: '', activite: '', responsable: '', type: '', recu: '', renouv: '', statut: '', du: '', au: '', tel: '', tri: 'recent' };
const isAdmin = () => me?.role === 'admin';

/** Résumé de la décision : « A reçu Jésus », « Renouvellement »… (vide pour la sensibilisation) */
function decisionLabel(a) {
  const parts = [];
  if (a.recu_jesus === 1) parts.push('A reçu Jésus');
  if (a.renouvellement === 1) parts.push('Renouvellement');
  if (!parts.length && (a.recu_jesus === 0 || a.renouvellement === 0)) parts.push('Pas de décision');
  return parts.join(' + ');
}

/** Équipe (évangélistes), y compris les personnes retirées. */
async function getMembres(force = false) {
  if (!membresCache || force) membresCache = await api('/api/utilisateurs');
  return membresCache;
}

// ------------------------------------------------------------------ Outils
const main = $('#main');
function setTitle(t, { back = false, actions = '', sub = '' } = {}) {
  $('#title').textContent = t;
  $('#subtitle').textContent = sub;
  $('#back').classList.toggle('hidden', !back);
  $('#top-actions').innerHTML = actions;
}
function setTab(tab) {
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
}
/** 243812345678 → « +243 812 345 678 » */
function plusPhone(norm) {
  if (!norm) return '';
  const cc = String(settings.indicatif || me?.indicatif || '');
  if (cc && norm.startsWith(cc)) return `+${cc} ` + norm.slice(cc.length).replace(/(\d{3})(?=\d)/g, '$1 ');
  return '+' + norm;
}
const telLink = (norm) => `tel:+${norm}`;
const waLink = (norm, text = '') => `https://wa.me/${norm}${text ? '?text=' + encodeURIComponent(text) : ''}`;

function renderMsg(tpl, act, ame) {
  const nom = (ame?.nom || '').trim();
  const vals = {
    nom,
    prenom: ame?.prenom || nom.split(/\s+/)[0] || '',
    activite: act?.titre || '',
    date: act?.date_activite ? dateFr(act.date_activite, { weekday: 'long', day: 'numeric', month: 'long' }) : '',
    heure: act?.heure ? act.heure.replace(':', 'h') : '',
    lieu: act?.lieu || '',
    organisation: settings.organisation || me?.organisation || '',
  };
  return String(tpl || settings.message_defaut || DEFAULT_MSG)
    .replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m))
    .replace(/[ \t]{2,}/g, ' ');
}

function qs(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== '' && v != null) p.set(k, v);
  return p.toString();
}

async function getActivites(force = false) {
  if (!activitesCache || force) activitesCache = await api('/api/activites');
  return activitesCache;
}

const dlg = $('#dlg');
function openDlg(title, html) {
  $('#dlg-title').textContent = title;
  $('#dlg-body').innerHTML = html;
  if (!dlg.open) dlg.showModal();
  return $('#dlg-body');
}
function closeDlg() { if (dlg.open) dlg.close(); }
$('#dlg-close').addEventListener('click', closeDlg);
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDlg(); });
$('#back').addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = '#/ames'));

async function copy(text, okMsg = 'Copié') {
  try { await navigator.clipboard.writeText(text); toast(okMsg); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(okMsg); } catch { toast('Copie impossible', true); }
    ta.remove();
  }
}

/** Libellés lisibles des statuts de suivi */
const STATUT_LABEL = {
  nouveau: 'Nouveau (pas encore contacté)',
  'contacté': 'Contacté(e)',
  'rendez-vous': 'Rendez-vous pris',
  "venu à l'église": "Venu(e) à l'église",
  'intégré': 'Intégré(e) dans l\'église',
  'baptisé': 'Baptisé(e)',
  injoignable: 'Injoignable (ne répond pas)',
};
const STATUT_COURT = { nouveau: 'Nouveau', 'contacté': 'Contacté', 'rendez-vous': 'Rendez-vous', "venu à l'église": "Venu à l'église", 'intégré': 'Intégré', 'baptisé': 'Baptisé', injoignable: 'Injoignable' };

function statutBadge(s) {
  const cls = { nouveau: 'accent', 'injoignable': 'danger', 'intégré': 'ok', 'baptisé': 'ok', "venu à l'église": 'ok' }[s] || 'primary';
  return `<span class="badge ${cls}">${esc(STATUT_COURT[s] || s)}</span>`;
}

// ------------------------------------------------------------------ Connexion / installation
function renderLogin() {
  $('#nav').classList.add('hidden');
  main.classList.remove('with-nav');
  setTitle('Espace évangélistes', { sub: 'Connectez-vous pour suivre les âmes.' });
  main.innerHTML = `
    <div class="card">
      <h2>Connexion</h2>
      <p class="muted small">Connectez-vous avec votre prénom (tel qu'inscrit dans l'équipe) et le mot de passe commun.</p>
      <form id="login">
        <div class="field"><label for="nom">Votre prénom</label><input id="nom" autocomplete="username" autocapitalize="words" required value="${esc(store('prenom') || '')}"></div>
        <div class="field"><label for="mdp">Mot de passe commun</label><input id="mdp" type="password" autocomplete="current-password" required></div>
        <button class="btn block">Se connecter</button>
      </form>
      <p class="small muted" style="margin:12px 0 0">Votre prénom n'est pas reconnu ? Demandez à un responsable de vous ajouter à l'équipe.</p>
    </div>
    <p style="text-align:center"><a href="/">← Version publique (enregistrer une personne)</a></p>`;
  if (store('prenom')) $('#mdp').focus();
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nom = $('#nom').value.trim();
    try {
      await api('/api/login', { method: 'POST', body: { nom, mdp: $('#mdp').value } });
      store('prenom', nom);
      await boot();
    } catch (err) { toast(err.message, true); }
  });
}

function renderSetup() {
  $('#nav').classList.add('hidden');
  setTitle('Bienvenue', { sub: 'Configurons l\'application en une minute.' });
  main.innerHTML = `
    <div class="card">
      <h2>Première configuration</h2>
      <p class="muted small">Vous serez le premier responsable. Vous ajouterez ensuite les prénoms des évangélistes : ils se connecteront avec leur prénom et le mot de passe commun.</p>
      <form id="setup">
        <div class="field"><label for="s-org">Nom de l'église / du ministère</label><input id="s-org" required placeholder="Ex. : Église …"></div>
        <div class="field"><label for="s-cc">Indicatif téléphonique du pays <span class="hint">(sans +)</span></label>
          <input id="s-cc" inputmode="numeric" required placeholder="Ex. : 243, 225, 33…">
          <div class="hint">Sert à convertir « 0812… » en numéro international pour WhatsApp.</div></div>
        <div class="field"><label for="s-nom">Votre prénom</label><input id="s-nom" required autocapitalize="words"></div>
        <div class="field"><label for="s-mdp">Mot de passe commun de l'équipe <span class="hint">(8 caractères min.)</span></label><input id="s-mdp" type="password" minlength="8" required autocomplete="new-password"></div>
        <div class="field"><label for="s-mdp2">Confirmez le mot de passe</label><input id="s-mdp2" type="password" minlength="8" required autocomplete="new-password"></div>
        <button class="btn block">Créer et commencer</button>
      </form>
    </div>`;
  $('#setup').addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('#s-mdp').value !== $('#s-mdp2').value) return toast('Les deux mots de passe ne correspondent pas', true);
    const nom = $('#s-nom').value.trim();
    try {
      await api('/api/setup', { method: 'POST', body: { organisation: $('#s-org').value, indicatif: $('#s-cc').value, nom, mdp: $('#s-mdp').value } });
      await api('/api/login', { method: 'POST', body: { nom, mdp: $('#s-mdp').value } });
      store('prenom', nom);
      config.needsSetup = false;
      location.hash = '#/plus';
      await boot();
    } catch (err) { toast(err.message, true); }
  });
}

// ------------------------------------------------------------------ Tableau de bord
function setFilter(values) {
  Object.keys(filt).forEach((k) => { filt[k] = ''; });
  filt.tri = 'recent';
  Object.assign(filt, values);
}

/** Ligne d'activité (accueil et onglet Activités) */
function activiteRow(a) {
  const meta = [
    a.type === 'sensibilisation' ? 'Sensibilisation' : 'Évangélisation',
    a.date_activite ? dateFr(a.date_activite, { day: 'numeric', month: 'short' }) : '',
    a.publiee ? '' : 'fermée',
  ].filter(Boolean).join(' · ');
  return `<a class="list-item" href="#/activite/${a.id}" style="text-decoration:none;color:inherit">
      <div class="grow" style="min-width:0">
        <div class="ellipsis" style="font-weight:700">${esc(a.titre)}</div>
        <div class="small muted ellipsis">${esc(meta)}</div>
      </div>
      <span class="small muted" style="flex:none">${a.nb_ames}</span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--muted);flex:none"><path d="M9 6l6 6-6 6"/></svg>
    </a>`;
}

async function viewTableau() {
  setTitle(`Bonjour ${me.nom}`);
  setTab('tableau');
  const [s, acts] = await Promise.all([api('/api/stats'), getActivites(true)]);
  main.innerHTML = `
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <a class="stat card-link" href="#/ames" data-go="toutes"><div class="v">${s.total}</div><div class="l">Âmes</div></a>
      <a class="stat card-link" href="#/activites"><div class="v">${acts.length}</div><div class="l">Activités</div></a>
      <a class="stat card-link" href="#/ames" data-go="mes"><div class="v" style="color:var(--primary)">${s.mesAmes}</div><div class="l">À moi</div></a>
    </div>
    <h3 style="margin:6px 0 8px">Activités</h3>
    ${acts.length ? `<div class="list">${acts.map(activiteRow).join('')}</div>` : '<div class="empty">Aucune activité.</div>'}`;
  const GO = { toutes: {}, mes: { responsable: 'moi', tri: 'numero' } };
  $$('[data-go]').forEach((a) => a.addEventListener('click', () => setFilter(GO[a.dataset.go])));
}

// ------------------------------------------------------------------ Âmes : liste, recherche, répartition, export
let ameOffset = 0;
const numero = (id) => `N° ${id}`;

async function viewAmes() {
  const admin = isAdmin();
  setTitle('Âmes', { sub: 'Toutes les personnes enregistrées, avec leur suivi.' });
  setTab('ames');
  const [acts, membres] = await Promise.all([getActivites(), getMembres(true)]);
  const nbFiltres = Object.entries(filt).filter(([k, v]) => v && !['q', 'tri', 'responsable'].includes(k)).length;
  main.innerHTML = `
    ${consigne([
      '**Mes âmes** : les personnes qui vous sont confiées. **Non réparties** : celles qui n\'ont encore personne.',
      'Touchez un **nom** pour ouvrir sa fiche et noter le suivi.',
      'Bouton **téléphone** = appeler directement. Bouton **WhatsApp** = écrire.',
    ])}
    <div class="chips field" id="vue"></div>
    <div class="search-bar field">${ICON.search}<input id="q" type="search" placeholder="Rechercher : nom, N°, téléphone" value="${esc(filt.q)}"></div>
    <details class="filters card" ${nbFiltres ? 'open' : ''} style="padding:10px 16px">
      <summary>Filtres et tri ${nbFiltres ? `<span class="badge primary">${nbFiltres}</span>` : ''}</summary>
      <div style="margin-top:10px">
        <div class="field"><label>Confiée à</label><select data-f="responsable"></select></div>
        <div class="field"><label>Activité</label><select data-f="activite"></select></div>
        <div class="grid-2">
          <div class="field"><label>Type d'activité</label><select data-f="type"></select></div>
          <div class="field"><label>Statut de suivi</label><select data-f="statut"></select></div>
          <div class="field"><label>A reçu Jésus</label><select data-f="recu"></select></div>
          <div class="field"><label>Renouvellement</label><select data-f="renouv"></select></div>
          <div class="field"><label>Enregistrée du</label><input type="date" data-f="du" value="${esc(filt.du)}"></div>
          <div class="field"><label>au</label><input type="date" data-f="au" value="${esc(filt.au)}"></div>
        </div>
        <label class="check"><input type="checkbox" data-f="tel" ${filt.tel ? 'checked' : ''}> Avec numéro de téléphone uniquement</label>
        <div class="field" style="margin-top:12px"><label>Trier par</label><select data-f="tri"></select></div>
        <button class="btn sm secondary" id="reset">Effacer les filtres</button>
      </div>
    </details>
    <div class="row wrap-row" style="margin:6px 0 12px">
      <strong class="grow" id="count">…</strong>
      ${admin ? '<button class="btn sm" id="repartir" title="Confier des âmes aux évangélistes par numéros">Répartir</button>' : ''}
      <button class="btn sm secondary" id="copy-nums" title="Copier tous les numéros de cette liste">${ICON.copy}Copier</button>
      <button class="btn sm secondary" id="export" title="Télécharger cette liste (Excel ou contacts)">${ICON.download}Exporter</button>
    </div>
    <div id="list" class="list"></div>
    <button class="btn block secondary hidden" id="more">Afficher plus</button>
    <button class="fab" id="add" aria-label="Ajouter une âme">${ICON.plus}</button>`;

  // Vues rapides
  const VUES = [['', 'Toutes'], ['moi', 'Mes âmes'], ['aucun', 'Non réparties']];
  const cur = VUES.find(([v]) => v === filt.responsable) ? filt.responsable : null;
  chips($('#vue'), 'vue', VUES.map(([, l]) => l), cur !== null ? VUES.find(([v]) => v === cur)[1] : null, false);
  $$('#vue input').forEach((i) => i.addEventListener('change', () => {
    filt.responsable = VUES.find(([, l]) => l === i.value)[0];
    if (filt.responsable && filt.tri === 'recent') filt.tri = 'numero';
    viewAmes();
  }));

  const sel = (f) => $(`[data-f="${f}"]`);
  options(sel('responsable'), [['moi', 'Moi'], ['aucun', 'Personne (non réparties)'], ...membres.map((m) => [m.id, `${m.nom} (${m.nb_ames})${m.actif ? '' : ' · retiré'}`])], filt.responsable, 'Tout le monde');
  options(sel('activite'), acts.map((a) => [a.id, a.titre + (a.date_activite ? ` (${dateFr(a.date_activite, { day: 'numeric', month: 'short' })})` : '')]), filt.activite, 'Toutes');
  options(sel('type'), [['evangelisation', 'Évangélisation'], ['sensibilisation', 'Sensibilisation']], filt.type, 'Tous');
  options(sel('statut'), config.listes.STATUTS.map((s) => [s, STATUT_LABEL[s] || s]), filt.statut, 'Tous');
  options(sel('recu'), [['1', 'Oui'], ['0', 'Non']], filt.recu, 'Peu importe');
  options(sel('renouv'), [['1', 'Oui'], ['0', 'Non']], filt.renouv, 'Peu importe');
  sel('tri').innerHTML = [['recent', 'Plus récentes'], ['numero', 'N° croissant'], ['nom', 'Nom (A→Z)'], ['sans_suivi', 'Jamais contactées d\'abord']]
    .map(([v, l]) => `<option value="${v}" ${filt.tri === v ? 'selected' : ''}>${l}</option>`).join('');

  $$('[data-f]').forEach((el) => el.addEventListener('change', () => {
    filt[el.dataset.f] = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value;
    if (el.dataset.f === 'responsable') return viewAmes();
    loadList(true);
  }));
  let t;
  $('#q').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { filt.q = e.target.value; loadList(true); }, 250); });
  $('#reset').addEventListener('click', () => { setFilter({}); viewAmes(); });
  $('#more').addEventListener('click', () => loadList(false));
  $('#add').addEventListener('click', () => ameForm(null));
  $('#repartir')?.addEventListener('click', () => repartirDialog());
  $('#export').addEventListener('click', exportDialog);
  $('#copy-nums').addEventListener('click', async () => {
    const { rows } = await api('/api/ames?' + qs({ ...filt, tel: '1', limit: 500 }));
    if (!rows.length) return toast('Aucun numéro dans cette liste', true);
    copy(rows.map((r) => '+' + r.telephone_norm).join('\n'), `${rows.length} numéro(s) copié(s)`);
  });
  await loadList(true);
}

async function loadList(reset) {
  if (reset) ameOffset = 0;
  const { total, rows } = await api('/api/ames?' + qs({ ...filt, limit: 50, offset: ameOffset }));
  $('#count').textContent = `${total} âme${total > 1 ? 's' : ''}`;
  const html = rows.map((a) => `
    <div class="list-item">
      <a href="#/ame/${a.id}" class="row grow" style="text-decoration:none;color:inherit;min-width:0">
        <div class="avatar" style="font-size:.8rem">${a.id}</div>
        <div class="grow" style="min-width:0">
          <div class="ellipsis" style="font-weight:600">${esc(a.nom)}</div>
          <div class="small muted ellipsis">${[
            esc(STATUT_COURT[a.statut_suivi] || a.statut_suivi),
            a.responsable ? (a.responsable_id === me.id ? '<span style="color:var(--primary);font-weight:600">moi</span>' : esc(a.responsable)) : '<span style="color:var(--danger)">non répartie</span>',
            esc(decisionLabel(a)),
          ].filter(Boolean).join(' · ')}</div>
        </div>
      </a>
      ${a.telephone_norm ? `
        <a class="icon-btn call" href="${telLink(a.telephone_norm)}" aria-label="Appeler">${ICON.phone}</a>
        <a class="icon-btn wa" href="${waLink(a.telephone_norm)}" target="_blank" rel="noopener" aria-label="WhatsApp">${ICON.wa}</a>` : ''}
    </div>`).join('');
  if (reset) $('#list').innerHTML = html || '<div class="empty">Aucune âme ne correspond à cette recherche.</div>';
  else $('#list').insertAdjacentHTML('beforeend', html);
  ameOffset += rows.length;
  $('#more').classList.toggle('hidden', ameOffset >= total);
}

/** Transforme [1,2,3,5,7,8] en [[1,3],[5,5],[7,8]] */
function toRanges(ids) {
  const out = [];
  for (const id of ids) {
    const last = out[out.length - 1];
    if (last && id === last[1] + 1) last[1] = id; else out.push([id, id]);
  }
  return out;
}
const rangeLabel = ([a, b]) => (a === b ? `N° ${a}` : `N° ${a} à ${b}`);

/** Répartition par plages de numéros : « N° 1 à 12 → Jean », « N° 13 → Grâce »… */
async function repartirDialog(act = null) {
  const [membres, libres] = await Promise.all([
    getMembres(true),
    api('/api/ames?' + qs({ responsable: 'aucun', tri: 'numero', limit: 500, activite: act?.id || '' })),
  ]);
  const actifs = membres.filter((m) => m.actif);
  const libresIds = libres.rows.map((r) => r.id);
  const ranges = toRanges(libresIds);
  const opts = (sel) => `<option value="">— choisir —</option>` + actifs.map((m) => `<option value="${m.id}" ${String(sel) === String(m.id) ? 'selected' : ''}>${esc(m.nom)}</option>`).join('');
  const rowHtml = (de = '', a = '', resp = '') => `
    <div class="row plage" style="gap:6px;margin-bottom:8px">
      <input type="number" min="1" inputmode="numeric" class="p-de" value="${de}" placeholder="De" style="width:74px;padding:10px 8px">
      <input type="number" min="1" inputmode="numeric" class="p-a" value="${a}" placeholder="À" style="width:74px;padding:10px 8px">
      <select class="p-resp grow" style="min-width:0;padding:10px 8px">${opts(resp)}</select>
      <button type="button" class="icon-btn p-del" aria-label="Retirer la ligne">✕</button>
    </div>`;

  const body = openDlg(act ? `Répartir · ${act.titre}` : 'Répartir les âmes', `
    <div class="card" style="background:var(--surface-2)">
      <div class="small"><strong>Non réparties : ${libres.total}</strong></div>
      <div class="small muted" style="margin-top:4px">${ranges.length ? ranges.slice(0, 30).map(rangeLabel).join(', ') + (ranges.length > 30 ? '…' : '') : 'Toutes les âmes sont réparties ✓'}</div>
    </div>
    ${consigne([
      'Sur chaque ligne : le **premier N°**, le **dernier N°**, puis la **personne** qui contactera ces âmes. Exemple : 1 → 12 → Jean.',
      'Pour une seule âme, mettez le même numéro dans les deux cases (ex. 13 → 13 → Grâce).',
      '**Ajouter une ligne** pour une autre personne, ou **Partager équitablement** pour répartir automatiquement.',
      'Touchez **Valider la répartition**, puis envoyez le récapitulatif dans le groupe.',
    ], 'Comment répartir')}
    <div class="row small muted" style="gap:6px;margin:0 0 4px;padding:0 2px">
      <span style="width:74px">Du N°</span><span style="width:74px">Au N°</span><span class="grow">Contactées par</span>
    </div>
    <div id="plages">${rowHtml(ranges[0]?.[0] ?? '', ranges[0]?.[1] ?? '')}</div>
    <div class="btn-row" style="margin-bottom:12px">
      <button type="button" class="btn sm secondary" id="p-add">${ICON.plus}Ajouter une ligne</button>
      ${libresIds.length && actifs.length ? '<button type="button" class="btn sm secondary" id="p-auto">Partager équitablement…</button>' : ''}
    </div>
    <div id="p-auto-box" class="card hidden">
      <div class="small" style="margin-bottom:8px"><strong>Partager les ${libresIds.length} âme(s) non réparties entre :</strong></div>
      <div style="max-height:220px;overflow:auto">${actifs.map((m) => `<label class="check" style="margin-bottom:6px"><input type="checkbox" value="${m.id}"> ${esc(m.nom)} <span class="muted small">(${m.nb_ames})</span></label>`).join('')}</div>
      <button type="button" class="btn sm" id="p-auto-go" style="margin-top:8px">Préparer les lignes</button>
    </div>
    <button class="btn block" id="p-ok">Valider la répartition</button>`);

  const bindRows = () => $$('.p-del', body).forEach((b) => { b.onclick = () => { b.closest('.plage').remove(); }; });
  bindRows();
  $('#p-add', body).addEventListener('click', () => {
    const last = $$('.plage', body).pop();
    const next = last ? Number($('.p-a', last).value || $('.p-de', last).value) + 1 : '';
    $('#plages', body).insertAdjacentHTML('beforeend', rowHtml(next || '', ''));
    bindRows();
  });
  $('#p-auto', body)?.addEventListener('click', () => $('#p-auto-box', body).classList.toggle('hidden'));
  $('#p-auto-go', body)?.addEventListener('click', () => {
    const chosen = $$('#p-auto-box input:checked', body).map((i) => i.value);
    if (!chosen.length) return toast('Cochez au moins une personne', true);
    // Découpe la liste des N° libres en parts égales et contiguës
    const per = Math.ceil(libresIds.length / chosen.length);
    const rows = [];
    chosen.forEach((id, k) => {
      const part = libresIds.slice(k * per, (k + 1) * per);
      for (const [a, b] of toRanges(part)) rows.push(rowHtml(a, b, id));
    });
    $('#plages', body).innerHTML = rows.join('');
    $('#p-auto-box', body).classList.add('hidden');
    bindRows();
  });

  $('#p-ok', body).addEventListener('click', async () => {
    const plages = $$('.plage', body).map((r) => ({
      de: Number($('.p-de', r).value), a: Number($('.p-a', r).value || $('.p-de', r).value), responsable_id: Number($('.p-resp', r).value) || null,
    })).filter((p) => p.de);
    if (!plages.length) return toast('Indiquez au moins une plage', true);
    if (plages.some((p) => !p.responsable_id)) return toast('Choisissez une personne pour chaque ligne', true);
    if (plages.some((p) => p.a < p.de)) return toast('Dans chaque ligne, « À » doit être supérieur ou égal à « De »', true);
    try {
      const { resultats } = await api('/api/ames/repartir', { method: 'POST', body: { plages, activite_id: act?.id || null } });
      membresCache = null;
      showRepartitionResult(resultats);
    } catch (err) { toast(err.message, true); }
  });
}

function showRepartitionResult(resultats) {
  const lien = `${location.origin}/admin`;
  const recap = `Répartition des âmes à contacter\n\n` +
    resultats.map((r) => `${rangeLabel([r.de, r.a])} → ${r.nom}`).join('\n') +
    `\n\nConnectez-vous pour voir vos âmes (onglet Âmes → « Mes âmes ») :\n${lien}`;
  openDlg('Répartition enregistrée ✓', `
    ${resultats.map((r) => `<div class="list-item">
      <div class="grow"><strong>${rangeLabel([r.de, r.a])}</strong> → ${esc(r.nom)}
        <div class="small muted">${r.trouvees} âme(s) dans cette plage${r.trouvees !== r.modifiees ? ` · ${r.trouvees - r.modifiees} lui étai(en)t déjà confiée(s)` : ''}</div></div>
    </div>`).join('')}
    <div class="preview-msg" style="margin:12px 0">${esc(recap)}</div>
    <div class="btn-row">
      <a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(recap)}" target="_blank" rel="noopener">${ICON.wa}Envoyer au groupe</a>
      <button class="btn secondary" id="r-copy">${ICON.copy}Copier</button>
    </div>
    <button class="btn ghost block" id="r-close" style="margin-top:8px">Fermer</button>`);
  $('#r-copy').addEventListener('click', () => copy(recap, 'Récapitulatif copié'));
  $('#r-close').addEventListener('click', () => { closeDlg(); router(); });
}

/** Confier une seule âme (depuis sa fiche). */
async function assignDialog(ame) {
  const actifs = (await getMembres(true)).filter((m) => m.actif);
  const body = openDlg(`Confier ${numero(ame.id)} · ${ame.nom}`, `
    <div class="field search-bar">${ICON.search}<input id="m-q" type="search" placeholder="Chercher…"></div>
    ${actifs.map((m) => `<button type="button" class="list-item" data-m="${m.id}" data-name="${esc(m.nom.toLowerCase())}" style="width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer">
      <div class="avatar">${esc(initials(m.nom))}</div>
      <div class="grow"><strong>${esc(m.nom)}</strong><div class="small muted">${m.nb_ames} âme(s)</div></div>
    </button>`).join('')}
    ${ame.responsable_id ? '<button type="button" class="btn ghost block" data-m="">Retirer de la répartition</button>' : ''}`);
  $('#m-q', body).addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    $$('[data-name]', body).forEach((el) => { el.hidden = q && !el.dataset.name.includes(q); });
  });
  $$('[data-m]', body).forEach((b) => b.addEventListener('click', async () => {
    try {
      await api('/api/ames/repartir', { method: 'POST', body: { ame_id: ame.id, responsable_id: Number(b.dataset.m) || null } });
      membresCache = null; closeDlg(); toast('Répartition mise à jour'); router();
    } catch (err) { toast(err.message, true); }
  }));
}

function exportDialog() {
  const q = qs(filt);
  openDlg('Exporter la liste', `
    <p class="small muted">L'export reprend la recherche et les filtres actuellement appliqués.</p>
    <div class="stack">
      <a class="btn block" href="/api/export/csv?${q}">${ICON.download}Tableau Excel (CSV)</a>
      <a class="btn block wa" href="/api/export/vcf?${q}">${ICON.download}Contacts téléphone (vCard)</a>
    </div>
    <div class="card" style="margin-top:16px;background:var(--surface-2)">
      <h3>Envoyer à tous sur WhatsApp</h3>
      <ol class="small" style="padding-left:18px;margin:0">
        <li>Téléchargez les <strong>contacts (vCard)</strong> et ouvrez le fichier : le téléphone propose de les importer.</li>
        <li>Dans WhatsApp : <em>Nouvelle diffusion</em> → sélectionnez les contacts importés.</li>
        <li>Ou utilisez l'onglet <strong>Rappels</strong> pour envoyer le message personnalisé un par un.</li>
      </ol>
    </div>`);
}

// ------------------------------------------------------------------ Fiche d'une âme
async function viewAme(id) {
  setTab('ames');
  const a = await api('/api/ames/' + id);
  setTitle(a.nom, { back: true, actions: `<button class="icon-btn" id="edit" aria-label="Modifier">${ICON.edit}</button>` });
  const on = (v) => (v === 1 ? 'Oui' : v === 0 ? 'Non' : null);
  const acts = await getActivites();
  const lastAct = acts.find((x) => x.id === a.inscriptions[0]?.activite_id);
  const kv = [
    ['N°', String(a.id)],
    ['Téléphone', a.telephone_norm ? plusPhone(a.telephone_norm) : a.telephone],
    ['Adresse', a.adresse],
    ['A reçu Jésus', on(a.recu_jesus)],
    ['Renouvellement', on(a.renouvellement)],
    ['Activité', a.inscriptions.map((i) => i.titre).join(', ')],
    ['Enregistrée le', dateTimeFr(a.cree_le)],
  ].filter(([, v]) => v);

  main.innerHTML = `
    ${a.telephone_norm ? `<div class="btn-row" style="margin-bottom:16px">
      <a class="btn" href="${telLink(a.telephone_norm)}" data-log="appel">${ICON.phone}Appeler</a>
      <a class="btn wa" href="${waLink(a.telephone_norm, lastAct ? renderMsg(lastAct.message_rappel, lastAct, a) : '')}" target="_blank" rel="noopener" data-log="whatsapp">${ICON.wa}WhatsApp</a>
    </div>` : ''}

    <div class="list">
      ${kv.map(([k, v]) => `<div class="list-item"><span class="muted" style="width:120px;flex:none">${esc(k)}</span><span class="grow" style="font-weight:500">${esc(v)}</span></div>`).join('')}
      <div class="list-item">
        <span class="muted" style="width:120px;flex:none">Contactée par</span>
        <span class="grow" style="font-weight:500">${a.responsable ? (a.responsable_id === me.id ? 'Moi' : esc(a.responsable)) : '<span style="color:var(--danger)">Personne</span>'}</span>
        ${isAdmin() ? `<button class="btn sm secondary" id="assign-one">${a.responsable ? 'Changer' : 'Confier'}</button>` : ''}
      </div>
      <div class="list-item">
        <span class="muted" style="width:120px;flex:none">Statut</span>
        <select id="statut" aria-label="Statut du suivi" style="min-height:40px;padding:8px 10px">${config.listes.STATUTS.map((s) => `<option value="${esc(s)}" ${s === a.statut_suivi ? 'selected' : ''}>${esc(STATUT_COURT[s] || s)}</option>`).join('')}</select>
      </div>
    </div>

    <h3 style="margin:22px 0 10px">Suivi</h3>
    <form id="suivi-form">
      <div class="chips field" id="suivi-type"></div>
      <div class="field"><textarea id="suivi-note" placeholder="Ce qui a été dit, prochaine étape…" style="min-height:80px"></textarea></div>
      <button class="btn block secondary">Ajouter</button>
    </form>
    ${a.suivis.length ? `<div class="timeline" style="margin-top:18px">
      ${a.suivis.map((s) => `<div class="t">
        <div class="small muted">${dateTimeFr(s.cree_le)} · ${esc({ note: 'Note', appel: 'Appel', whatsapp: 'WhatsApp', visite: 'Visite', statut: 'Statut' }[s.type] || s.type)}${s.auteur ? ' · ' + esc(s.auteur) : ''}</div>
        <div style="white-space:pre-wrap">${esc(s.note || '')}</div></div>`).join('')}
    </div>` : ''}
    ${me.role === 'admin' ? '<button class="btn ghost block" id="del" style="color:var(--danger);margin-top:24px">Supprimer la fiche</button>' : ''}`;

  chips($('#suivi-type'), 'stype', ['note', 'appel', 'whatsapp', 'visite'], 'note');
  $$('#suivi-type label').forEach((l) => { l.textContent = { note: 'Note', appel: 'Appel', whatsapp: 'WhatsApp', visite: 'Visite' }[l.textContent]; });
  $('#edit').addEventListener('click', () => ameForm(a));
  $('#assign-one')?.addEventListener('click', () => assignDialog(a));
  $('#statut').addEventListener('change', async (e) => {
    await api(`/api/ames/${id}/suivis`, { method: 'POST', body: { type: 'note', note: '', statut_suivi: e.target.value } });
    toast('Statut mis à jour'); viewAme(id);
  });
  $('#suivi-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = $('#suivi-note').value.trim();
    const type = chipValue($('#suivi-type')) || 'note';
    if (!note && type === 'note') return toast('Écrivez une note', true);
    await api(`/api/ames/${id}/suivis`, { method: 'POST', body: { type, note } });
    toast('Suivi ajouté'); viewAme(id);
  });
  $$('[data-log]').forEach((b) => b.addEventListener('click', () => {
    api(`/api/ames/${id}/suivis`, { method: 'POST', body: { type: b.dataset.log, note: b.dataset.log === 'appel' ? 'Appel lancé' : 'Message WhatsApp ouvert' } }).catch(() => {});
  }));
  $('#del')?.addEventListener('click', async () => {
    if (!confirm(`Supprimer définitivement la fiche de ${a.nom} ?`)) return;
    await api('/api/ames/' + id, { method: 'DELETE' });
    toast('Fiche supprimée'); location.hash = '#/ames';
  });
}

async function ameForm(a) {
  const acts = await getActivites();
  const on = (v) => (v === 1 ? 'Oui' : v === 0 ? 'Non' : null);
  const body = openDlg(a ? `Modifier la fiche ${numero(a.id)}` : 'Ajouter une âme', `
    <form id="af">
      ${a ? '' : consigne('Pour une personne que vous avez rencontrée vous-même. Les jeunes, eux, passent par la version publique.')}
      ${a ? '' : `<div class="field"><label>Rencontrée lors de</label><select id="af-act"></select></div>`}
      <div class="grid-2">
        <div class="field"><label>Nom</label><input id="af-nom" required value="${esc(a?.nom_famille)}"></div>
        <div class="field"><label>Prénom</label><input id="af-prenom" required value="${esc(a?.prenom)}"></div>
      </div>
      <div class="field"><label>Numéro de téléphone <span class="hint">(WhatsApp de préférence)</span></label><input id="af-tel" type="tel" inputmode="tel" value="${esc(a?.telephone)}" placeholder="Ex. : 0812345678"></div>
      <div class="field"><label>Adresse</label><input id="af-adresse" value="${esc(a?.adresse)}"></div>
      <div id="af-decision">
        <div class="field"><label>A reçu Jésus ?</label><div class="chips" id="af-recu"></div></div>
        <div class="field"><label>Renouvellement d'engagement ?</label><div class="chips" id="af-renouv"></div></div>
      </div>
      ${a ? `<div class="field"><label>Où en est le suivi ?</label><select id="af-statut"></select></div>` : ''}
      <button class="btn block">${a ? 'Enregistrer les modifications' : 'Ajouter cette âme'}</button>
    </form>`);
  chips($('#af-recu', body), 'afrecu', ['Oui', 'Non'], on(a?.recu_jesus));
  chips($('#af-renouv', body), 'afrenouv', ['Oui', 'Non'], on(a?.renouvellement));
  if (a) $('#af-statut', body).innerHTML = config.listes.STATUTS.map((s) => `<option value="${esc(s)}" ${s === a.statut_suivi ? 'selected' : ''}>${esc(STATUT_LABEL[s] || s)}</option>`).join('');
  else {
    options($('#af-act', body), acts.map((x) => [x.id, x.titre]), filt.activite || acts[0]?.id, 'Aucune activité en particulier');
    // Questions de décision seulement pour une activité d'évangélisation
    const majDecision = () => {
      const act = acts.find((x) => String(x.id) === $('#af-act', body).value);
      $('#af-decision', body).classList.toggle('hidden', act?.type === 'sensibilisation');
    };
    $('#af-act', body).addEventListener('change', majDecision);
    majDecision();
  }
  const ouiNon = (v) => (v === 'Oui' ? true : v === 'Non' ? false : null);
  $('#af', body).addEventListener('submit', async (e) => {
    e.preventDefault();
    const decisionVisible = !$('#af-decision', body).classList.contains('hidden');
    const payload = {
      nom: $('#af-nom').value, prenom: $('#af-prenom').value, telephone: $('#af-tel').value, adresse: $('#af-adresse').value,
      recu_jesus: decisionVisible ? ouiNon(chipValue($('#af-recu'))) : null,
      renouvellement: decisionVisible ? ouiNon(chipValue($('#af-renouv'))) : null,
    };
    try {
      if (a) {
        await api('/api/ames/' + a.id, { method: 'PUT', body: { ...payload, statut_suivi: $('#af-statut').value } });
        closeDlg(); toast('Fiche mise à jour'); viewAme(a.id);
      } else {
        const r = await api('/api/ames', { method: 'POST', body: { ...payload, activite_id: $('#af-act').value || null } });
        closeDlg();
        toast(r.doublon ? 'Numéro déjà connu : fiche complétée' : 'Âme ajoutée');
        location.hash = '#/ame/' + r.id;
      }
    } catch (err) { toast(err.message, true); }
  });
}

// ------------------------------------------------------------------ Activités
/** Message pour inviter tout le monde à enregistrer les personnes rencontrées. */
function shareActivite(a, url) {
  const sensib = a.type === 'sensibilisation';
  const champs = sensib ? 'nom, prénom, téléphone, adresse' : 'nom, prénom, téléphone, adresse, et s\'il a reçu Jésus ou renouvelé son engagement';
  return [
    `*${a.titre}*`,
    '',
    `Utilise ce lien pour enregistrer chaque personne que tu ${sensib ? 'sensibilises' : 'évangélises'} :`,
    `${url}#a${a.id}`,
    '',
    a.code_acces ? `Code d'accès : *${a.code_acces}* (demandé une seule fois)` : null,
    `Pour chaque personne : ${champs}.`,
    'Pas besoin de compte, le lien suffit.',
    '',
    'Que Dieu te bénisse !',
  ].filter((l) => l !== null).join('\n');
}

async function viewActivites() {
  setTitle('Activités');
  setTab('activites');
  const acts = await getActivites(true);
  main.innerHTML = `
    ${acts.length ? `<div class="list">${acts.map(activiteRow).join('')}</div>` : '<div class="empty">Aucune activité.</div>'}
    ${isAdmin() ? `<button class="fab" id="add" aria-label="Nouvelle activité">${ICON.plus}</button>` : ''}`;
  $('#add')?.addEventListener('click', () => activiteForm(null));
}

/** Vue choisie (Toutes / À moi / Non réparties) par activité, le temps de la session */
const vueActivite = {};

async function viewActivite(id) {
  setTab('activites');
  const r = await api(`/api/activites/${id}/resume`);
  const act = r.activite;
  const admin = isAdmin();
  const evang = act.type !== 'sensibilisation';
  setTitle(act.titre, { back: true, actions: admin ? `<button class="icon-btn" id="edit-act" aria-label="Modifier l'activité">${ICON.edit}</button>` : '' });

  const meta = [evang ? 'Évangélisation' : 'Sensibilisation',
    act.date_activite ? dateFr(act.date_activite, { weekday: 'short', day: 'numeric', month: 'short' }) : '', act.heure, act.lieu,
    act.code_acces ? `code ${act.code_acces}` : ''].filter(Boolean).join(' · ');
  const vue = vueActivite[id] ?? '';

  main.innerHTML = `
    <p class="small muted" style="margin:-4px 0 14px">${esc(meta)}</p>
    ${evang ? `
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="v">${r.total}</div><div class="l">Personnes</div></div>
      <div class="stat"><div class="v" style="color:var(--ok)">${r.recu}</div><div class="l">Ont reçu Jésus</div></div>
      <div class="stat"><div class="v" style="color:var(--accent)">${r.renouv}</div><div class="l">Renouvellements</div></div>
    </div>` : ''}
    <div class="btn-row" style="margin-bottom:14px">
      <a class="btn sm wa" href="#/rappels/${id}">${ICON.wa}Rappel</a>
      ${admin && r.total ? '<button class="btn sm" id="rep">Répartir</button>' : ''}
      ${act.publiee ? `<a class="btn sm secondary" href="https://wa.me/?text=${encodeURIComponent(shareActivite(act, location.origin + '/'))}" target="_blank" rel="noopener">${ICON.share}Partager</a>` : ''}
    </div>
    <div class="chips field" id="vue"></div>
    <div id="alist" class="list"></div>`;

  const VUES = [['', `Toutes (${r.total})`], ['moi', `À moi (${r.a_moi})`], ['aucun', `Non réparties (${r.non_reparties})`]];
  chips($('#vue'), 'vue', VUES.map(([, l]) => l), VUES.find(([v]) => v === vue)[1], false);
  $$('#vue input').forEach((i) => i.addEventListener('change', () => {
    vueActivite[id] = VUES.find(([, l]) => l === i.value)[0];
    viewActivite(id);
  }));
  $('#edit-act')?.addEventListener('click', () => activiteForm(act));
  $('#rep')?.addEventListener('click', () => repartirDialog(act));

  const { rows } = await api('/api/ames?' + qs({ activite: id, responsable: vue, tri: 'numero', limit: 500 }));
  $('#alist').innerHTML = rows.map((a) => `
    <div class="list-item">
      <a href="#/ame/${a.id}" class="row grow" style="text-decoration:none;color:inherit;min-width:0">
        <div class="avatar">${a.id}</div>
        <div class="grow" style="min-width:0">
          <div class="ellipsis" style="font-weight:600">${esc(a.nom)}</div>
          <div class="small muted ellipsis">${[
            a.responsable ? (a.responsable_id === me.id ? '<span style="color:var(--primary);font-weight:600">moi</span>' : esc(a.responsable)) : 'non répartie',
            evang ? esc(decisionLabel(a)) : esc(a.adresse || ''),
          ].filter(Boolean).join(' · ')}</div>
        </div>
      </a>
      ${a.telephone_norm ? `
        <a class="icon-btn call" href="${telLink(a.telephone_norm)}" aria-label="Appeler">${ICON.phone}</a>
        <a class="icon-btn wa" href="${waLink(a.telephone_norm, renderMsg(act.message_rappel, act, a))}" target="_blank" rel="noopener" aria-label="WhatsApp">${ICON.wa}</a>` : ''}
    </div>`).join('') || `<div class="empty">${vue === 'moi' ? 'Aucune personne ne vous est confiée ici.' : vue === 'aucun' ? 'Tout le monde est réparti.' : 'Personne pour le moment.'}</div>`;
}

function activiteForm(a) {
  const body = openDlg(a ? 'Modifier l\'activité' : 'Nouvelle activité', `
    <form id="actf">
      ${consigne('Remplissez au moins le **titre**. Le **code d\'accès** protège l\'enregistrement ; le **message** sera envoyé aux âmes lors des rappels.')}
      <div class="field">
        <label>Photo ou affiche <span class="hint">(facultatif)</span></label>
        <input type="file" id="ac-file" accept="image/*" class="hidden">
        <div id="ac-photo"></div>
        <div class="hint">Affichée aux jeunes et partageable dans les groupes WhatsApp.</div>
      </div>
      <div class="field"><label>Titre de l'activité <span class="hint">(obligatoire)</span></label><input id="ac-titre" required value="${esc(a?.titre)}" placeholder="Ex. : COJEP, Évangélisation au marché…"></div>
      <div class="grid-2">
        <div class="field"><label>Date</label><input id="ac-date" type="date" value="${esc(a?.date_activite)}"></div>
        <div class="field"><label>Heure</label><input id="ac-heure" type="time" value="${esc(a?.heure)}"></div>
      </div>
      <div class="field"><label>Lieu</label><input id="ac-lieu" value="${esc(a?.lieu)}" placeholder="Ex. : Salle principale de l'église"></div>
      <div class="field">
        <label>Type d'activité</label>
        <div class="chips" id="ac-type"></div>
        <div class="hint" id="ac-type-hint"></div>
      </div>
      <div class="field"><label>Code d'accès <span class="hint">(facultatif)</span></label>
        <input id="ac-code" value="${esc(a?.code_acces)}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ex. : COJEP2026" style="text-transform:uppercase;letter-spacing:1px">
        <div class="hint">Les jeunes devront le saisir avant d'enregistrer une personne. Laissez vide pour un accès libre.</div></div>
      <div class="field"><label>Description <span class="hint">(visible par les jeunes)</span></label><textarea id="ac-desc" placeholder="Consignes pour la sortie, point de rendez-vous…">${esc(a?.description)}</textarea></div>
      <div class="field">
        <label>Message de rappel WhatsApp</label>
        <textarea id="ac-msg" rows="6">${esc(a?.message_rappel || settings.message_defaut || DEFAULT_MSG)}</textarea>
        <div class="hint">Les mots entre accolades sont remplacés automatiquement : {prenom} = prénom de la personne, {activite} = titre, {date}, {heure}, {lieu}, {organisation}.</div>
      </div>
      <div class="field"><label>Aperçu du message reçu</label><div class="preview-msg" id="ac-preview"></div></div>
      <label class="check field"><input type="checkbox" id="ac-pub" ${!a || a.publiee ? 'checked' : ''}> Activité ouverte : visible dans la version publique</label>
      <button class="btn block">${a ? 'Enregistrer les modifications' : 'Créer l\'activité'}</button>
      ${a && me.role === 'admin' ? '<button type="button" class="btn ghost block" id="ac-del" style="color:var(--danger);margin-top:8px">Supprimer l\'activité</button>' : ''}
    </form>`);
  const TYPE_HINTS = {
    'Évangélisation': 'Fiche : nom, prénom, téléphone, adresse + « A reçu Jésus ? » et « Renouvellement d\'engagement ? ».',
    Sensibilisation: 'Fiche simple : nom, prénom, téléphone et adresse uniquement.',
  };
  chips($('#ac-type', body), 'actype', ['Évangélisation', 'Sensibilisation'], a?.type === 'sensibilisation' ? 'Sensibilisation' : 'Évangélisation', false);
  const majTypeHint = () => { $('#ac-type-hint', body).textContent = TYPE_HINTS[chipValue($('#ac-type', body))] || ''; };
  $('#ac-type input', body).forEach((i) => i.addEventListener('change', majTypeHint));
  majTypeHint();
  const preview = () => {
    $('#ac-preview', body).textContent = renderMsg($('#ac-msg').value, {
      titre: $('#ac-titre').value || 'Titre', date_activite: $('#ac-date').value, heure: $('#ac-heure').value, lieu: $('#ac-lieu').value,
    }, { nom: 'Marie' });
  };
  $$('input, textarea', body).forEach((el) => el.addEventListener('input', preview));
  preview();

  // Photo : null = inchangée, '' = à supprimer, 'data:…' = nouvelle image
  let newPhoto = null;
  const drawPhoto = () => {
    const src = newPhoto || (newPhoto === '' ? '' : photoUrl(a?.photo));
    $('#ac-photo', body).innerHTML = src
      ? `<div class="photo-preview"><img src="${esc(src)}" alt=""></div>
         <div class="btn-row" style="margin-top:8px">
           <button type="button" class="btn sm secondary" data-pick>${ICON.image}Changer</button>
           <button type="button" class="btn sm ghost" data-rm style="color:var(--danger)">Retirer</button>
         </div>`
      : `<div class="photo-pick" data-pick role="button" tabindex="0">${ICON.image}Ajouter une photo ou une affiche</div>`;
    $('[data-pick]', body).addEventListener('click', () => $('#ac-file', body).click());
    $('[data-rm]', body)?.addEventListener('click', () => { newPhoto = ''; drawPhoto(); });
  };
  drawPhoto();
  $('#ac-file', body).addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { newPhoto = await resizeImage(file); drawPhoto(); }
    catch (err) { toast(err.message, true); }
  });

  $('#actf', body).addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      titre: $('#ac-titre').value, date_activite: $('#ac-date').value, heure: $('#ac-heure').value, lieu: $('#ac-lieu').value,
      description: $('#ac-desc').value, message_rappel: $('#ac-msg').value, publiee: $('#ac-pub').checked,
      code_acces: $('#ac-code').value.trim().toUpperCase(),
      type: chipValue($('#ac-type')) === 'Sensibilisation' ? 'sensibilisation' : 'evangelisation',
    };
    const btn = $('button:not([type])', body);
    btn.disabled = true;
    try {
      const r = await api(a ? '/api/activites/' + a.id : '/api/activites', { method: a ? 'PUT' : 'POST', body: payload });
      const id = a ? a.id : r.id;
      if (newPhoto) {
        btn.textContent = 'Envoi de la photo…';
        await api(`/api/activites/${id}/photo`, { method: 'POST', body: { image: newPhoto } });
      } else if (newPhoto === '' && a?.photo) {
        await api(`/api/activites/${id}/photo`, { method: 'DELETE' });
      }
      closeDlg(); toast(a ? 'Activité mise à jour' : 'Activité créée'); router();
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false;
      btn.textContent = a ? 'Enregistrer' : 'Créer l\'activité';
    }
  });
  $('#ac-del', body)?.addEventListener('click', async () => {
    if (!confirm('Supprimer cette activité ? Les âmes sont conservées, seul le lien avec l\'activité disparaît.')) return;
    await api('/api/activites/' + a.id, { method: 'DELETE' });
    closeDlg(); toast('Activité supprimée'); location.hash = '#/activites';
  });
}

// ------------------------------------------------------------------ Rappels
async function viewRappels(actId) {
  setTab('activites');
  const acts = await getActivites(true);
  if (!actId) {
    setTitle('Rappels', { sub: 'Envoyez le message de rappel aux âmes.' });
    main.innerHTML = consigne('Touchez l\'**activité** pour laquelle vous voulez envoyer le message de rappel. Le chiffre à droite indique combien de rappels ont déjà été envoyés sur le nombre d\'âmes.') +
      (acts.map((a) => `<a class="card card-link" href="#/rappels/${a.id}">
        <div class="row"><div class="grow"><h3 style="margin:0">${esc(a.titre)}</h3>
        <div class="small muted">${esc([a.date_activite ? dateFr(a.date_activite) : '', a.heure].filter(Boolean).join(' · '))}</div></div>
        <span class="badge primary" title="Rappels envoyés / âmes">${a.nb_rappels} / ${a.nb_ames} envoyés</span></div></a>`).join('') || '<div class="empty">Aucune activité pour le moment.</div>');
    return;
  }
  let cible = '';
  try { cible = sessionStorage.getItem('rappel-cible') || ''; } catch { /* stockage indisponible */ }
  if (!['mes', 'toutes', 'filtre'].includes(cible)) cible = 'mes';
  const data = await api(`/api/rappels/${actId}?` + (cible === 'filtre' ? qs({ ...filt, cible: 'filtre' }) : qs({ cible })));
  const act = data.activite;
  setTitle(act.titre, { back: true, sub: 'Rappel aux âmes' });
  const rows = data.rows;
  const sent = rows.filter((r) => r.rappel_le).length;

  const msgGroupe = renderMsg(act.message_rappel, act, { nom: '' }).replace(/^(Bonjour|Salut|Bonsoir)\s+(?=[^\w\s]|\n|$)/i, '$1 à tous ');
  main.innerHTML = `
    ${consigne([
      'Choisissez **à qui envoyer** (par défaut : vos âmes).',
      'Touchez **Envoyer au suivant** : WhatsApp s\'ouvre avec le message déjà écrit.',
      'Dans WhatsApp, appuyez sur **Envoyer**, puis revenez ici et recommencez pour la personne suivante.',
      'Vous pouvez aussi utiliser les boutons **téléphone** ou **WhatsApp** de chaque ligne.',
    ], 'Envoyer les rappels')}
    ${act.photo ? `<div class="card">
      <img class="cover full" src="${photoUrl(act.photo)}" alt="Affiche de l'activité">
      <button class="btn wa block" id="share-poster">${ICON.share}Partager l'affiche avec le message</button>
      <p class="small muted" style="margin:6px 0 0">Pour un groupe WhatsApp ou votre statut. L'affiche ne peut pas être jointe aux envois personne par personne ci-dessous.</p>
    </div>` : ''}
    <div class="card">
      <label for="cible">Envoyer à</label>
      <select id="cible">
        <option value="mes" ${cible === 'mes' ? 'selected' : ''}>Mes âmes (celles qu'on m'a confiées)</option>
        <option value="toutes" ${cible === 'toutes' ? 'selected' : ''}>Toutes les âmes de cette activité</option>
        <option value="filtre" ${cible === 'filtre' ? 'selected' : ''}>La liste filtrée de l'onglet « Âmes »</option>
      </select>
      <div class="row" style="margin-top:12px"><strong class="grow">${sent} / ${rows.length} rappel(s) envoyé(s)</strong></div>
      <div class="progress"><div style="width:${rows.length ? (sent / rows.length) * 100 : 0}%"></div></div>
      <details style="margin-top:8px"><summary class="small" style="cursor:pointer;color:var(--primary)">Voir le message qui sera envoyé</summary>
        <div class="preview-msg" style="margin-top:8px">${esc(renderMsg(act.message_rappel, act, { nom: 'Prénom' }))}</div>
        ${isAdmin() ? `<button class="btn sm ghost" id="edit-msg">${ICON.edit}Modifier le message</button>` : ''}
      </details>
      ${rows.length > sent ? `<button class="btn wa block" id="next" style="margin-top:12px">${ICON.wa}Envoyer au suivant (${rows.find((x) => !x.rappel_le)?.nom ? esc(rows.find((x) => !x.rappel_le).nom.split(' ')[0]) : ''})</button>` : rows.length ? '<p class="badge ok" style="margin-top:12px">Rappel envoyé à tout le monde</p>' : ''}
    </div>
    <div class="row" style="margin:4px 0 10px">
      <span class="grow small muted">Liste des personnes ayant un numéro et acceptant d'être recontactées. Celles déjà contactées sont grisées.</span>
      <button class="btn sm secondary" id="copy-nums" title="Copier tous les numéros de cette liste">${ICON.copy}Copier</button>
    </div>
    <div id="rlist" class="list">${rows.map((r) => `
      <div class="list-item ${r.rappel_le ? 'done' : ''}" data-id="${r.id}">
        <a href="#/ame/${r.id}" class="grow" style="text-decoration:none;color:inherit;min-width:0">
          <div class="ellipsis" style="font-weight:600">${r.rappel_le ? '✓ ' : ''}<span class="muted">N° ${r.id} ·</span> ${esc(r.nom)}</div>
          <div class="small muted ellipsis">${esc(plusPhone(r.telephone_norm))}${r.rappel_le ? ` · ${r.rappel_canal === 'appel' ? 'appelé(e)' : 'message envoyé'} le ${esc(dateTimeFr(r.rappel_le))}` : ''}</div>
        </a>
        <a class="icon-btn call" href="${telLink(r.telephone_norm)}" data-send="appel" aria-label="Appeler">${ICON.phone}</a>
        <a class="icon-btn wa" href="${waLink(r.telephone_norm, renderMsg(act.message_rappel, act, r))}" target="_blank" rel="noopener" data-send="whatsapp" aria-label="WhatsApp">${ICON.wa}</a>
        ${r.rappel_le ? `<button class="icon-btn" data-undo aria-label="Marquer comme non envoyé" title="Je ne l'ai finalement pas envoyé : remettre dans la liste">↺</button>` : ''}
      </div>`).join('') || `<div class="empty">${cible === 'mes'
        ? 'Aucune âme de cette activité ne vous est confiée.<br>Choisissez « Toutes les âmes de cette activité » ci-dessus si besoin.'
        : 'Aucun destinataire avec un numéro de téléphone.'}</div>`}</div>`;

  const mark = (ameId, canal) => api(`/api/rappels/${actId}`, { method: 'POST', body: { ame_id: ameId, canal } });
  $('#cible').addEventListener('change', (e) => {
    try { sessionStorage.setItem('rappel-cible', e.target.value); } catch { /* stockage indisponible */ }
    viewRappels(actId);
  });
  $('#edit-msg')?.addEventListener('click', () => activiteForm(acts.find((a) => a.id === Number(actId))));
  $$('[data-send]').forEach((b) => b.addEventListener('click', () => {
    const item = b.closest('[data-id]');
    mark(Number(item.dataset.id), b.dataset.send).then(() => setTimeout(() => viewRappels(actId), 800)).catch((e) => toast(e.message, true));
  }));
  $$('[data-undo]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/rappels/${actId}`, { method: 'POST', body: { ame_id: Number(b.closest('[data-id]').dataset.id), annuler: true } });
    viewRappels(actId);
  }));
  $('#next')?.addEventListener('click', () => {
    const r = rows.find((x) => !x.rappel_le);
    if (!r) return;
    window.open(waLink(r.telephone_norm, renderMsg(act.message_rappel, act, r)), '_blank', 'noopener');
    mark(r.id, 'whatsapp').then(() => viewRappels(actId));
  });
  $('#share-poster')?.addEventListener('click', async () => {
    try {
      const blob = await (await fetch(photoUrl(act.photo))).blob();
      const file = new File([blob], `affiche.${blob.type.split('/')[1] || 'jpg'}`, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: msgGroupe, title: act.titre });
      } else {
        // Ordinateur : on télécharge l'affiche et on copie le message
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        copy(msgGroupe, 'Affiche téléchargée, message copié');
      }
    } catch (e) {
      if (e.name !== 'AbortError') toast('Partage impossible : ' + e.message, true);
    }
  });
  $('#copy-nums').addEventListener('click', () => {
    if (!rows.length) return toast('Aucun numéro', true);
    copy(rows.map((r) => '+' + r.telephone_norm).join('\n'), `${rows.length} numéro(s) copié(s)`);
  });
}

// ------------------------------------------------------------------ Plus : équipe, paramètres, compte
async function viewPlus() {
  const admin = isAdmin();
  setTitle('Réglages', { sub: admin ? 'Équipe, mot de passe et paramètres.' : 'Votre compte.' });
  setTab('plus');
  const users = admin ? await getMembres(true) : [];
  const actifs = users.filter((u) => u.actif), retires = users.filter((u) => !u.actif);
  const loginMsg = [
    `*Équipe d'évangélisation ${settings.organisation || ''}*`.replace(' *', '*'),
    '',
    'Utilise ce lien pour suivre les âmes qui te sont confiées (appeler, envoyer le rappel WhatsApp, noter le suivi) :',
    `${location.origin}/admin`,
    '',
    'Pour te connecter :',
    `• Prénom : ${'ton prénom, écrit comme dans la liste de l\'équipe'}`,
    '• Mot de passe : le mot de passe commun (donné en privé par un responsable)',
    '',
    'Ensuite : ouvre l\'activité, touche « À moi » pour voir tes âmes.',
  ].join('\n');
  const userRow = (u) => `<div class="list-item" data-name="${esc(u.nom.toLowerCase())}">
      <div class="avatar">${esc(initials(u.nom))}</div>
      <div class="grow" style="min-width:0"><div class="ellipsis" style="font-weight:600">${esc(u.nom)}${u.id === me.id ? ' (vous)' : ''}</div>
        <div class="small muted">${u.role === 'admin' ? '<span class="badge primary">Responsable</span> ' : ''}${u.nb_ames} âme(s) confiée(s)</div></div>
      ${u.id !== me.id ? `<button class="btn sm secondary" data-user="${u.id}">Gérer</button>` : ''}
    </div>`;

  main.innerHTML = `
    <div class="card row">
      <div class="avatar">${esc(initials(me.nom))}</div>
      <div class="grow"><strong>${esc(me.nom)}</strong><div class="small muted">${admin ? 'Responsable' : 'Évangéliste'}</div></div>
    </div>

    ${admin ? `
    <div class="section-title"><h2>Équipe d'évangélisation (${actifs.length})</h2><button class="btn sm" id="add-user">${ICON.plus}Ajouter</button></div>
    ${consigne([
      'Touchez **Ajouter** et saisissez les prénoms des évangélistes (un par ligne).',
      'Chacun se connecte avec **son prénom, écrit comme dans cette liste**, et le **mot de passe commun**.',
      'Envoyez-leur le lien avec le bouton ci-dessous. Communiquez le mot de passe à part (de vive voix de préférence).',
      '**Gérer** permet de renommer, de nommer responsable ou de retirer quelqu\'un.',
    ], 'Gérer l\'équipe')}
    <div class="card" style="background:var(--primary-soft);border-color:transparent">
      <div class="btn-row">
        <a class="btn sm wa" href="https://wa.me/?text=${encodeURIComponent(loginMsg)}" target="_blank" rel="noopener">${ICON.wa}Envoyer le lien à l'équipe</a>
        <button class="btn sm secondary" id="copy-login">${ICON.copy}Copier le message</button>
      </div>
    </div>
    <div class="search-bar field" ${actifs.length < 8 ? 'hidden' : ''}>${ICON.search}<input id="team-q" type="search" placeholder="Chercher un prénom…"></div>
    <div id="team" class="list">${actifs.map(userRow).join('') || '<div class="empty">Ajoutez les prénoms des évangélistes.</div>'}</div>
    ${retires.length ? `<details style="margin-top:8px"><summary class="small muted" style="cursor:pointer">Retirés de l'équipe (${retires.length})</summary>
      <div class="list" style="margin-top:8px">${retires.map(userRow).join('')}</div></details>` : ''}

    <div class="section-title"><h2>Mot de passe commun</h2></div>
    <form class="card" id="pwf">
      <p class="small muted" style="margin-top:0">À changer si quelqu'un quitte l'équipe. <strong>Tout le monde sera déconnecté</strong> (sauf vous) : communiquez ensuite le nouveau mot de passe à l'équipe.</p>
      <div class="field"><label>Mot de passe actuel</label><input id="pw-old" type="password" autocomplete="current-password" required></div>
      <div class="field"><label>Nouveau mot de passe commun <span class="hint">(8 caractères minimum)</span></label><input id="pw-new" type="password" minlength="8" autocomplete="new-password" required></div>
      <button class="btn block secondary">Changer le mot de passe commun</button>
    </form>

    <div class="section-title"><h2>Paramètres</h2></div>
    <form class="card" id="pf">
      <div class="field"><label>Nom affiché en haut de l'application</label><input id="p-org" value="${esc(settings.organisation)}">
        <div class="hint">Ex. : JPGD. Apparaît aussi dans les messages WhatsApp.</div></div>
      <div class="field"><label>Indicatif téléphonique du pays <span class="hint">(sans le +)</span></label><input id="p-cc" inputmode="numeric" value="${esc(settings.indicatif)}">
        <div class="hint">Sert à transformer « 0812… » en numéro WhatsApp international.</div></div>
      <div class="field"><label>Mot ajouté devant les contacts exportés <span class="hint">(facultatif)</span></label><input id="p-pref" value="${esc(settings.prefixe_contact)}" placeholder="Ex. : JPGD">
        <div class="hint">Pour retrouver facilement les âmes dans le répertoire du téléphone après l'export.</div></div>
      <div class="field"><label>Message de rappel par défaut</label><textarea id="p-msg" rows="6">${esc(settings.message_defaut || DEFAULT_MSG)}</textarea>
        <div class="hint">Utilisé quand une activité n'a pas son propre message. {prenom} = prénom de la personne, {activite}, {date}, {heure}, {lieu}, {organisation}.</div></div>
      <button class="btn block">Enregistrer les paramètres</button>
    </form>

    <div class="section-title"><h2>Sauvegarde</h2></div>
    <div class="card">
      <p class="small muted">Téléchargez une copie de toutes les données (âmes, suivis, activités) <strong>au moins une fois par mois</strong> et gardez-la en lieu sûr.</p>
      <a class="btn block secondary" href="/api/export/sauvegarde">${ICON.download}Télécharger la sauvegarde</a>
    </div>` : ''}

    ${admin ? '' : consigne('Pour toute question (âmes à vous confier, mot de passe, activité), adressez-vous à un responsable de l\'équipe.', 'Besoin d\'aide ?')}
    <div class="stack" style="margin-top:20px">
      <a class="btn block secondary" href="/" target="_blank">Ouvrir la version publique (enregistrer une personne)</a>
      <button class="btn block danger" id="logout">Se déconnecter</button>
    </div>`;

  $('#logout').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }); location.hash = ''; location.reload(); });
  if (!admin) return;

  $('#copy-login').addEventListener('click', () => copy(loginMsg, 'Message copié'));
  $('#team-q')?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    $$('#team [data-name]').forEach((el) => { el.hidden = q && !el.dataset.name.includes(q); });
  });
  $('#pwf').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/mdp-commun', { method: 'PUT', body: { ancien: $('#pw-old').value, nouveau: $('#pw-new').value } }); toast('Mot de passe commun changé'); e.target.reset(); }
    catch (err) { toast(err.message, true); }
  });
  $('#pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/parametres', { method: 'PUT', body: {
        organisation: $('#p-org').value, indicatif: $('#p-cc').value, prefixe_contact: $('#p-pref').value, message_defaut: $('#p-msg').value } });
      settings = await api('/api/parametres');
      toast('Paramètres enregistrés');
    } catch (err) { toast(err.message, true); }
  });

  $('#add-user').addEventListener('click', () => {
    const body = openDlg('Ajouter à l\'équipe', `
      <form id="uf">
        <div class="field">
          <label>Prénoms <span class="hint">(un par ligne)</span></label>
          <textarea id="u-noms" rows="8" required placeholder="Jean&#10;Grâce&#10;Frère Paul&#10;…"></textarea>
          <div class="hint">Si deux personnes ont le même prénom, ajoutez l'initiale du nom (ex. « Jean M. » et « Jean K. »).</div>
        </div>
        <label class="check field"><input type="checkbox" id="u-resp"> Ce sont des responsables (rédigent les messages, répartissent les âmes, gèrent l'équipe)</label>
        <button class="btn block">Ajouter</button>
      </form>`);
    $('#uf', body).addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await api('/api/utilisateurs', { method: 'POST', body: { noms: $('#u-noms').value, responsable: $('#u-resp').checked } });
        closeDlg();
        toast(`${r.n} personne(s) ajoutée(s)${r.deja.length ? ` · déjà présent(s) : ${r.deja.join(', ')}` : ''}`);
        viewPlus();
      } catch (err) { toast(err.message, true); }
    });
  });

  $$('[data-user]').forEach((b) => b.addEventListener('click', () => {
    const u = users.find((x) => x.id === Number(b.dataset.user));
    const body = openDlg(u.nom, `
      <form id="u-rename" class="field row">
        <input id="u-nom" class="grow" value="${esc(u.nom)}" aria-label="Prénom"><button class="btn sm secondary">Renommer</button>
      </form>
      <div class="stack">
        ${u.nb_ames ? `<a class="btn block" href="#/ames" id="u-ames">Voir ses ${u.nb_ames} âme(s)</a>` : ''}
        <button class="btn block secondary" id="u-role">${u.role === 'admin' ? 'Retirer le rôle de responsable' : 'Nommer responsable'}</button>
        <button class="btn block ${u.actif ? 'ghost' : 'secondary'}" id="u-toggle" ${u.actif ? 'style="color:var(--danger)"' : ''}>${u.actif ? 'Retirer de l\'équipe' : 'Remettre dans l\'équipe'}</button>
      </div>`);
    const upd = async (payload, msg) => {
      try { await api('/api/utilisateurs/' + u.id, { method: 'PUT', body: payload }); closeDlg(); toast(msg); viewPlus(); }
      catch (err) { toast(err.message, true); }
    };
    $('#u-rename', body).addEventListener('submit', (e) => { e.preventDefault(); upd({ nom: $('#u-nom', body).value }, 'Prénom modifié'); });
    $('#u-role', body).addEventListener('click', () => upd({ role: u.role === 'admin' ? 'gestionnaire' : 'admin' }, 'Rôle modifié'));
    $('#u-toggle', body).addEventListener('click', () => {
      if (u.actif && !confirm(`Retirer ${u.nom} de l'équipe ? Il/elle ne pourra plus se connecter.${u.nb_ames ? ` Pensez à redistribuer ses ${u.nb_ames} âme(s).` : ''}`)) return;
      upd({ actif: u.actif ? 0 : 1 }, u.actif ? 'Retiré(e) de l\'équipe' : 'Remis(e) dans l\'équipe');
    });
    $('#u-ames', body)?.addEventListener('click', () => setFilter({ responsable: String(u.id), tri: 'numero' }));
  }));
}

// ------------------------------------------------------------------ Routeur
async function router() {
  if (!me) return;
  closeDlg();
  const h = location.hash.replace(/^#\/?/, '');
  const [view, id] = h.split('/');
  window.scrollTo(0, 0);
  try {
    if (view === 'ames') await viewAmes();
    else if (view === 'ame' && id) await viewAme(id);
    else if (view === 'activites') await viewActivites();
    else if (view === 'activite' && id) await viewActivite(id);
    else if (view === 'rappels') await viewRappels(id);
    else if (view === 'plus') await viewPlus();
    else await viewTableau();
  } catch (e) {
    if (e.status === 401) { me = null; renderLogin(); return; }
    main.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}
window.addEventListener('hashchange', router);

async function boot() {
  config = await api('/api/config');
  if (config.needsSetup) return renderSetup();
  try { me = await api('/api/me'); }
  catch { me = null; return renderLogin(); }
  settings = await api('/api/parametres');
  document.title = `Gestion · ${settings.organisation || 'Évangélisation'}`;
  $('#nav').classList.remove('hidden');
  main.classList.add('with-nav');
  router();
}
boot();
