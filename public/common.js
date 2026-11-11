// Outils partagés entre la version publique et l'espace gestionnaire
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = null;
  try { data = await res.json(); } catch { /* réponse vide */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Erreur ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

let toastTimer;
function toast(msg, isError = false) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { return null; }
}

function dateFr(iso, opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return '';
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR', opts);
}
function dateTimeFr(s) {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function chips(container, name, values, selected, allowNone = true) {
  container.innerHTML = values.map((v, i) => {
    const id = `${name}-${i}`;
    return `<input type="radio" name="${name}" id="${id}" value="${esc(v)}" ${v === selected ? 'checked' : ''}><label for="${id}">${esc(v)}</label>`;
  }).join('');
  if (!allowNone) return;
  // Permet de désélectionner en touchant à nouveau
  $$('input', container).forEach((inp) => {
    inp.addEventListener('click', () => {
      if (inp.dataset.was === '1') { inp.checked = false; inp.dataset.was = ''; }
      else { $$('input', container).forEach((o) => { o.dataset.was = ''; }); inp.dataset.was = '1'; }
    });
    if (inp.checked) inp.dataset.was = '1';
  });
}
function chipValue(container) { return $('input:checked', container)?.value || null; }

function options(select, values, selected, emptyLabel = '—') {
  select.innerHTML = `<option value="">${esc(emptyLabel)}</option>` +
    values.map((v) => {
      const [val, label] = Array.isArray(v) ? v : [v, v];
      return `<option value="${esc(val)}" ${String(val) === String(selected ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
    }).join('');
}

/** Réduit une photo (max 1280 px, JPEG) pour un envoi rapide même en 3G. */
function resizeImage(file, max = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
}
const photoUrl = (name) => (name ? `/photos/${encodeURIComponent(name)}` : '');

/**
 * Encadré de consigne. `contenu` : une phrase (texte) ou une liste d'étapes (tableau).
 * Les textes sont échappés ; utiliser **gras** pour mettre un mot en valeur.
 */
// Consignes désactivées (interface volontairement épurée) : la fonction ne produit plus rien.
function consigne() { return ''; }
// eslint-disable-next-line no-unused-vars
function consigneDetaillee(contenu, titre = 'À faire ici', cle) {
  const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const body = Array.isArray(contenu)
    ? `<ol>${contenu.map((c) => `<li>${fmt(c)}</li>`).join('')}</ol>`
    : `<p>${fmt(contenu)}</p>`;
  const id = cle || (location.pathname + location.hash.split('/')[1] + titre);
  const ferme = store('consigne:' + id) === '0';
  return `<details class="consigne" data-cle="${esc(id)}" ${ferme ? '' : 'open'}><summary>${esc(titre)}</summary>${body}</details>`;
}

// Les consignes repliées restent repliées sur ce téléphone
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d.matches?.('details.consigne[data-cle]')) store('consigne:' + d.dataset.cle, d.open ? '1' : '0');
}, true);

// ------------------------------------------------------------ Mode d'affichage : bascule soleil / lune
// Tant que l'utilisateur n'a rien touché, on suit le réglage du téléphone ; dès qu'il touche l'icône,
// son choix (clair ou sombre) est mémorisé sur cet appareil.
const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.2A8.5 8.5 0 019.8 3.5a8.5 8.5 0 1010.7 10.7z"/></svg>';
const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches;

function storedTheme() {
  const t = store('theme');
  return t === 'light' || t === 'dark' ? t : null;
}
/** Mode réellement affiché : choix mémorisé, sinon celui du téléphone */
function effectiveTheme() { return storedTheme() || (systemDark() ? 'dark' : 'light'); }

function applyTheme(t) {
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t; else delete root.dataset.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim() || meta.content;
}

function updateThemeButton(btn) {
  const dark = effectiveTheme() === 'dark';
  btn.innerHTML = dark ? ICON_MOON : ICON_SUN;            // l'icône montre l'état actuel
  btn.setAttribute('aria-label', dark ? 'Passer en mode clair' : 'Passer en mode sombre');
  btn.title = btn.getAttribute('aria-label');
}

function initThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  updateThemeButton(btn);
  btn.addEventListener('click', () => {
    const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    store('theme', next);
    document.documentElement.classList.add('theme-anim');   // fondu doux, uniquement pendant la bascule
    applyTheme(next);
    btn.classList.remove('flip'); void btn.offsetWidth; btn.classList.add('flip');
    updateThemeButton(btn);
    setTimeout(() => document.documentElement.classList.remove('theme-anim'), 400);
  });
  // Si l'utilisateur n'a pas encore choisi, suivre les changements du téléphone (ex. passage auto le soir)
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (!storedTheme()) { applyTheme(null); updateThemeButton(btn); }
  });
}

applyTheme(storedTheme());
document.addEventListener('DOMContentLoaded', initThemeToggle);

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}
