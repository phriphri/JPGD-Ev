// Version publique : choix de l'activité puis enregistrement des personnes évangélisées
let config = null;
let activites = [];
let current = null;
let sessionCount = 0;

const views = ['v-list', 'v-code', 'v-form', 'v-done'];
const LOCK_ICON = '<svg class="i-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="1.5"/><path d="M8 11V7a4 4 0 018 0v4"/></svg> ';
// Codes déjà validés sur ce téléphone, par activité
const getCode = (id) => store('code-' + id) || '';
const setCode = (id, code) => store('code-' + id, code);
function show(id) {
  views.forEach((v) => $('#' + v).classList.toggle('hidden', v !== id));
  $('#back').classList.toggle('hidden', id === 'v-list');
  $('#title').textContent = id === 'v-list' ? 'Activités' : id === 'v-done' ? '' : current?.titre || '';
  window.scrollTo(0, 0);
}

function actMeta(a) {
  return [a.date_activite ? dateFr(a.date_activite, { day: 'numeric', month: 'short' }) : '', a.lieu]
    .filter(Boolean).map(esc).join(' · ');
}

async function loadActivities() {
  const box = $('#activities');
  try {
    activites = await api('/api/public/activites');
  } catch (e) {
    box.innerHTML = `<div class="empty">Impossible de charger les activités.<br>${esc(e.message)}</div>`;
    return;
  }
  if (!activites.length) {
    box.innerHTML = '<div class="empty">Aucune activité n\'est ouverte pour le moment.<br>Revenez plus tard ou renseignez-vous auprès des responsables.</div>';
    return;
  }
  box.innerHTML = `<div class="list">${activites.map((a) => `
    <a class="list-item" data-id="${a.id}" href="#a${a.id}" style="text-decoration:none;color:inherit">
      <div class="grow" style="min-width:0">
        <div class="ellipsis" style="font-weight:700">${a.protegee && !getCode(a.id) ? LOCK_ICON : ''}${esc(a.titre)}</div>
        <div class="small muted ellipsis">${[a.type === 'sensibilisation' ? 'Sensibilisation' : 'Évangélisation', actMeta(a)].filter(Boolean).join(' · ')}</div>
      </div>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--muted);flex:none"><path d="M9 6l6 6-6 6"/></svg>
    </a>`).join('')}</div>`;
}

let keepForm = false;
function askCode() {
  $('#c-act-title').textContent = current.titre;
  const img = $('#c-act-photo');
  img.classList.toggle('hidden', !current.photo);
  if (current.photo) img.src = photoUrl(current.photo);
  $('#code').value = '';
  show('v-code');
  $('#code').focus();
}

$('#code-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('#code').value.trim();
  if (!code) return toast('Veuillez saisir le code d\'accès', true);
  const btn = $('#code-btn');
  btn.disabled = true;
  try {
    await api(`/api/public/activites/${current.id}/acces`, { method: 'POST', body: { code } });
    setCode(current.id, code);
    loadActivities();
    if (keepForm) { keepForm = false; show('v-form'); toast('Code accepté. Touchez à nouveau « Enregistrer cette personne ».'); }
    else openActivity(current.id);
  } catch (err) {
    toast(err.message, true);
    $('#code').select();
  } finally {
    btn.disabled = false;
  }
});

function openActivity(id) {
  current = activites.find((a) => String(a.id) === String(id));
  keepForm = false;
  if (!current) { show('v-list'); return; }
  if (current.protegee && !getCode(current.id)) return askCode();
  $('#f-act-title').textContent = current.titre;
  $('#f-act-meta').innerHTML = actMeta(current);
  const img = $('#f-act-photo');
  img.classList.toggle('hidden', !current.photo);
  if (current.photo) img.src = photoUrl(current.photo); else img.removeAttribute('src');
  resetForm();
  show('v-form');
}

const estEvangelisation = () => (current?.type || 'evangelisation') !== 'sensibilisation';

function resetForm() {
  $('#form').reset();
  // Le bloc « décision » n'existe que pour l'évangélisation
  const evang = estEvangelisation();
  $('#bloc-decision').classList.toggle('hidden', !evang);
  if (evang) {
    chips($('#c-recu'), 'recu', ['Oui', 'Non']);
    chips($('#c-renouv'), 'renouv', ['Oui', 'Non']);
  }
  $('#consigne-fiche').innerHTML = evang
    ? 'Remplissez <strong>une fiche par personne</strong> rencontrée, puis indiquez si elle <strong>a reçu Jésus</strong> et/ou fait un <strong>renouvellement d\'engagement</strong>.'
    : 'Remplissez <strong>une fiche par personne</strong> sensibilisée : nom, prénom, téléphone et adresse.';
}

const ouiNon = (v) => (v === 'Oui' ? true : v === 'Non' ? false : null);

$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nom = $('#nom').value.trim();
  const prenom = $('#prenom').value.trim();
  if (!nom) { toast('Indiquez le nom de la personne', true); $('#nom').focus(); return; }
  if (!prenom) { toast('Indiquez le prénom de la personne', true); $('#prenom').focus(); return; }
  const body = {
    activite_id: current.id,
    code: getCode(current.id),
    nom,
    prenom,
    telephone: $('#telephone').value.trim(),
    adresse: $('#adresse').value.trim(),
  };
  if (estEvangelisation()) {
    body.recu_jesus = ouiNon(chipValue($('#c-recu')));
    body.renouvellement = ouiNon(chipValue($('#c-renouv')));
  }
  const complet = `${prenom} ${nom}`;
  const btn = $('#submit');
  btn.disabled = true;
  btn.textContent = 'Enregistrement…';
  try {
    const r = await api('/api/public/ames', { method: 'POST', body });
    sessionCount++;
    $('#done-count').textContent = sessionCount;
    $('#done-msg').textContent = r.doublon
      ? `${complet} était déjà enregistré(e) avec ce numéro : sa fiche existante a été complétée.`
      : `${complet} a bien été enregistré(e) pour « ${current.titre} ». L'équipe se chargera de la recontacter.`;
    show('v-done');
  } catch (err) {
    toast(err.message, true);
    // Le code a été changé par les responsables : on le redemande (la saisie du formulaire reste en place)
    if (err.status === 403) { setCode(current.id, ''); current.protegee = 1; askCode(); keepForm = true; }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enregistrer';
  }
});

$('#again').addEventListener('click', () => { resetForm(); show('v-form'); $('#nom').focus(); });
$('#to-list').addEventListener('click', () => { location.hash = ''; });
$('#back').addEventListener('click', () => { location.hash = ''; });

function route() {
  const m = location.hash.match(/^#a(\d+)$/);
  if (m) openActivity(m[1]); else show('v-list');
}
window.addEventListener('hashchange', route);

(async function init() {
  try {
    config = await api('/api/config');
  } catch {
    config = { organisation: 'Évangélisation', listes: { SEXES: ['Homme', 'Femme'], SITUATIONS: [], AGES: [] } };
  }
  document.title = config.organisation;
  if (config.needsSetup) {
    $('#activities').innerHTML = `<div class="card"><h2>Bienvenue</h2><p>L'application n'est pas encore configurée.</p>
      <a class="btn block" href="/admin">Créer le compte administrateur</a></div>`;
    show('v-list');
    return;
  }
  await loadActivities();
  route();
})();
