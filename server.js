// Suivi Évangélisation — serveur HTTP + base SQLite (aucune dépendance externe)
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
// En production derrière un proxy HTTPS (Caddy), HOST=127.0.0.1 : l'application n'est joignable qu'en interne
const HOST = process.env.HOST || undefined;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'evangelisation.db');
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_DAYS = 30;

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(path.dirname(DB_PATH), 'photos');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);

// ---------------------------------------------------------------- Schéma
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS utilisateurs (
  id INTEGER PRIMARY KEY,
  nom TEXT NOT NULL,
  identifiant TEXT NOT NULL UNIQUE COLLATE NOCASE,
  mdp_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'gestionnaire',   -- 'admin' | 'gestionnaire'
  actif INTEGER NOT NULL DEFAULT 1,
  cree_le TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  utilisateur_id INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  expire_le INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS parametres (
  cle TEXT PRIMARY KEY,
  valeur TEXT
);

CREATE TABLE IF NOT EXISTS activites (
  id INTEGER PRIMARY KEY,
  titre TEXT NOT NULL,
  description TEXT,
  lieu TEXT,
  date_activite TEXT,          -- AAAA-MM-JJ
  heure TEXT,                  -- HH:MM
  message_rappel TEXT,
  publiee INTEGER NOT NULL DEFAULT 1,
  cree_par INTEGER REFERENCES utilisateurs(id) ON DELETE SET NULL,
  cree_le TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS ames (
  id INTEGER PRIMARY KEY,
  nom TEXT NOT NULL,
  telephone TEXT,
  telephone_norm TEXT,
  sexe TEXT,
  tranche_age TEXT,
  quartier TEXT,
  adresse TEXT,
  situation TEXT,
  eglise TEXT,
  besoin_priere TEXT,
  notes TEXT,
  accepte_contact INTEGER NOT NULL DEFAULT 1,
  statut_suivi TEXT NOT NULL DEFAULT 'nouveau',
  cree_le TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  maj_le TEXT
);
CREATE INDEX IF NOT EXISTS idx_ames_tel ON ames(telephone_norm);

CREATE TABLE IF NOT EXISTS inscriptions (
  id INTEGER PRIMARY KEY,
  ame_id INTEGER NOT NULL REFERENCES ames(id) ON DELETE CASCADE,
  activite_id INTEGER NOT NULL REFERENCES activites(id) ON DELETE CASCADE,
  evangeliste TEXT,
  cree_le TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE (ame_id, activite_id)
);
CREATE INDEX IF NOT EXISTS idx_insc_act ON inscriptions(activite_id);

CREATE TABLE IF NOT EXISTS suivis (
  id INTEGER PRIMARY KEY,
  ame_id INTEGER NOT NULL REFERENCES ames(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'note',  -- note | appel | whatsapp | visite | statut
  note TEXT,
  utilisateur_id INTEGER REFERENCES utilisateurs(id) ON DELETE SET NULL,
  cree_le TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_suivis_ame ON suivis(ame_id);

CREATE TABLE IF NOT EXISTS rappels (
  activite_id INTEGER NOT NULL REFERENCES activites(id) ON DELETE CASCADE,
  ame_id INTEGER NOT NULL REFERENCES ames(id) ON DELETE CASCADE,
  canal TEXT NOT NULL,
  utilisateur_id INTEGER,
  envoye_le TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (activite_id, ame_id)
);
`);
db.prepare('DELETE FROM sessions WHERE expire_le < ?').run(Date.now());

// Migrations légères (bases créées avec une version précédente)
const hasColumn = (table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
if (!hasColumn('activites', 'photo')) db.exec('ALTER TABLE activites ADD COLUMN photo TEXT');
if (!hasColumn('activites', 'code_acces')) db.exec('ALTER TABLE activites ADD COLUMN code_acces TEXT');
// Deux types d'activité : 'evangelisation' (avec décision) et 'sensibilisation' (coordonnées seulement)
if (!hasColumn('activites', 'type')) db.exec("ALTER TABLE activites ADD COLUMN type TEXT NOT NULL DEFAULT 'evangelisation'");
if (!hasColumn('ames', 'prenom')) db.exec('ALTER TABLE ames ADD COLUMN prenom TEXT');
if (!hasColumn('ames', 'recu_jesus')) db.exec('ALTER TABLE ames ADD COLUMN recu_jesus INTEGER');         // 1 oui, 0 non
if (!hasColumn('ames', 'renouvellement')) db.exec('ALTER TABLE ames ADD COLUMN renouvellement INTEGER'); // 1 oui, 0 non
if (!hasColumn('utilisateurs', 'telephone_norm')) db.exec('ALTER TABLE utilisateurs ADD COLUMN telephone_norm TEXT');
if (!hasColumn('utilisateurs', 'invitation_token')) db.exec('ALTER TABLE utilisateurs ADD COLUMN invitation_token TEXT');
if (!hasColumn('utilisateurs', 'invitation_expire')) db.exec('ALTER TABLE utilisateurs ADD COLUMN invitation_expire INTEGER');
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_tel ON utilisateurs(telephone_norm) WHERE telephone_norm IS NOT NULL;
         CREATE UNIQUE INDEX IF NOT EXISTS idx_users_inv ON utilisateurs(invitation_token) WHERE invitation_token IS NOT NULL;`);
if (!hasColumn('ames', 'responsable_id')) db.exec('ALTER TABLE ames ADD COLUMN responsable_id INTEGER REFERENCES utilisateurs(id) ON DELETE SET NULL');
if (!hasColumn('sessions', 'nom_affiche')) db.exec('ALTER TABLE sessions ADD COLUMN nom_affiche TEXT');
if (!hasColumn('suivis', 'auteur_nom')) db.exec('ALTER TABLE suivis ADD COLUMN auteur_nom TEXT');
db.exec('CREATE INDEX IF NOT EXISTS idx_ames_resp ON ames(responsable_id)');

// ---------------------------------------------------------------- Listes de référence
const SITUATIONS = ['A accepté Jésus', 'Réengagement', 'Déjà chrétien(ne)', 'Intéressé(e)', 'Pas intéressé(e)'];
const STATUTS = ['nouveau', 'contacté', 'rendez-vous', 'venu à l\'église', 'intégré', 'baptisé', 'injoignable'];
const SEXES = ['Homme', 'Femme'];
const AGES = ['Moins de 13 ans', '13-17 ans', '18-25 ans', '26-35 ans', '36-50 ans', 'Plus de 50 ans'];

// ---------------------------------------------------------------- Outils
const param = (cle, defaut = '') => db.prepare('SELECT valeur FROM parametres WHERE cle = ?').get(cle)?.valeur ?? defaut;
const setParam = (cle, valeur) =>
  db.prepare('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(cle, String(valeur ?? ''));

function hashPassword(mdp) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(mdp, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(mdp, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(mdp, salt, 64);
  const ref = Buffer.from(hash, 'hex');
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}

/** Normalise un numéro en format international sans « + » (ex. 243812345678). */
function normalizePhone(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  let d = s.replace(/\D/g, '');
  if (!d) return '';
  const cc = param('indicatif', '').replace(/\D/g, '');
  if (s.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (cc && d.startsWith(cc) && d.length > cc.length + 7) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return cc ? cc + d : d;
}
function prettyPhone(norm) {
  if (!norm) return '';
  const cc = param('indicatif', '').replace(/\D/g, '');
  const rest = cc && norm.startsWith(cc) ? norm.slice(cc.length) : norm;
  const head = cc && norm.startsWith(cc) ? `+${cc} ` : '+';
  return head + rest.replace(/(\d{3})(?=\d)/g, '$1 ');
}

const clean = (v, max = 500) => (v == null ? null : String(v).trim().slice(0, max) || null);
const oneOf = (v, list) => (list.includes(v) ? v : null);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body) || typeof body === 'string';
  res.writeHead(status, {
    'Content-Type': isBuf ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(isBuf ? body : JSON.stringify(body));
}

async function readJson(req, maxBytes = 200_000) {
  if (!String(req.headers['content-type'] || '').includes('application/json'))
    throw new HttpError(415, 'Format JSON attendu');
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > maxBytes) throw new HttpError(413, 'Requête trop volumineuse');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw new HttpError(400, 'JSON invalide'); }
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function currentUser(req) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, coalesce(s.nom_affiche, u.nom) AS nom, u.identifiant, u.role, s.expire_le, s.token
    FROM sessions s JOIN utilisateurs u ON u.id = s.utilisateur_id
    WHERE s.token = ? AND u.actif = 1`).get(token);
  if (!row || row.expire_le < Date.now()) return null;
  row.isAdmin = row.role === 'admin';
  return row;
}

function addSuivi(ameId, type, note, user) {
  db.prepare('INSERT INTO suivis (ame_id, type, note, utilisateur_id, auteur_nom) VALUES (?,?,?,?,?)')
    .run(ameId, type, note, user?.id ?? null, user?.nom ?? null);
}

function requireAme(user, id) {
  const a = db.prepare('SELECT id, responsable_id FROM ames WHERE id = ?').get(Number(id));
  if (!a) throw new HttpError(404, 'Introuvable');
  return a;
}
function requireUser(req) {
  const u = currentUser(req);
  if (!u) throw new HttpError(401, 'Veuillez vous connecter');
  return u;
}
function requireAdmin(req) {
  const u = requireUser(req);
  if (u.role !== 'admin') throw new HttpError(403, 'Réservé aux administrateurs');
  return u;
}
function sessionCookie(req, token, maxAgeSec) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted ? '; Secure' : '';
  return `sid=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

// Limiteur simple (formulaire public, connexion)
const hits = new Map();
function rateLimit(req, key, max, windowMs) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const k = `${key}:${ip}`;
  const now = Date.now();
  const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) throw new HttpError(429, 'Trop de tentatives, réessayez dans quelques minutes');
  arr.push(now);
  hits.set(k, arr);
}

// ---------------------------------------------------------------- Âmes : enregistrement + recherche
/** Oui / non → 1 / 0 ; non renseigné → null */
function ouiNon(v) {
  if (v === true || v === 1 || v === '1' || v === 'oui' || v === 'Oui') return 1;
  if (v === false || v === 0 || v === '0' || v === 'non' || v === 'Non') return 0;
  return null;
}

/** Fiche d'une âme : nom, prénom, téléphone, adresse (+ décision pour l'évangélisation). */
function amePayload(b) {
  return {
    nom: clean(b.nom, 80),
    prenom: clean(b.prenom, 80),
    telephone: clean(b.telephone, 40),
    adresse: clean(b.adresse, 250),
    recu_jesus: ouiNon(b.recu_jesus),
    renouvellement: ouiNon(b.renouvellement),
  };
}

/** Crée l'âme, ou complète la fiche existante si le numéro est déjà connu. */
function saveAme(b, activiteId, evangeliste, responsableId = null) {
  const p = amePayload(b);
  if (!p.nom) throw new HttpError(400, 'Le nom est obligatoire');
  if (!p.prenom) throw new HttpError(400, 'Le prénom est obligatoire');
  const norm = normalizePhone(p.telephone);
  if (p.telephone && norm.length < 8) throw new HttpError(400, 'Numéro de téléphone invalide');

  db.exec('BEGIN');
  try {
    const existing = norm ? db.prepare('SELECT * FROM ames WHERE telephone_norm = ?').get(norm) : null;
    let id;
    let doublon = false;
    if (existing) {
      // Même numéro : on complète la fiche (une réponse oui/non récente remplace l'ancienne)
      doublon = true;
      id = existing.id;
      db.prepare(`UPDATE ames SET prenom = coalesce(prenom, ?), adresse = coalesce(?, adresse),
          recu_jesus = coalesce(?, recu_jesus), renouvellement = coalesce(?, renouvellement),
          maj_le = datetime('now','localtime') WHERE id = ?`)
        .run(p.prenom, p.adresse, p.recu_jesus, p.renouvellement, id);
      if (responsableId) db.prepare('UPDATE ames SET responsable_id = ? WHERE id = ? AND responsable_id IS NULL').run(responsableId, id);
    } else {
      id = Number(db.prepare(`INSERT INTO ames (nom, prenom, telephone, telephone_norm, adresse, recu_jesus, renouvellement, responsable_id)
        VALUES (?,?,?,?,?,?,?,?)`).run(p.nom, p.prenom, p.telephone, norm || null, p.adresse, p.recu_jesus, p.renouvellement, responsableId).lastInsertRowid);
    }
    if (activiteId) {
      db.prepare('INSERT OR IGNORE INTO inscriptions (ame_id, activite_id, evangeliste) VALUES (?,?,?)')
        .run(id, activiteId, clean(evangeliste, 120));
    }
    db.exec('COMMIT');
    return { id, doublon };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** Pour l'affichage : `nom` = « Prénom Nom », `nom_famille` = nom seul. */
function withNames(row) {
  if (!row) return row;
  row.nom_famille = row.nom;
  row.nom = [row.prenom, row.nom].filter(Boolean).join(' ');
  return row;
}

/** Construit le WHERE à partir des filtres de recherche. */
function ameFilters(q, user) {
  const where = [];
  const args = [];
  if (q.responsable === 'moi' && user) { where.push('a.responsable_id = ?'); args.push(user.id); }
  else if (q.responsable === 'aucun') where.push('a.responsable_id IS NULL');
  else if (q.responsable) { where.push('a.responsable_id = ?'); args.push(Number(q.responsable)); }
  if (q.q) {
    const like = `%${q.q.trim()}%`;
    const digits = q.q.replace(/\D/g, '');
    // « 12 » ou « N° 12 » retrouve la fiche n° 12
    const numOnly = /^\s*(n°|no|#)?\s*(\d{1,6})\s*$/i.exec(q.q);
    where.push(`(a.nom LIKE ? OR a.prenom LIKE ? OR (coalesce(a.prenom,'') || ' ' || a.nom) LIKE ? OR a.adresse LIKE ?${digits.length >= 3 ? ' OR a.telephone_norm LIKE ?' : ''}${numOnly ? ' OR a.id = ?' : ''})`);
    args.push(like, like, like, like);
    if (digits.length >= 3) args.push(`%${digits.replace(/^0/, '')}%`);
    if (numOnly) args.push(Number(numOnly[2]));
  }
  if (q.activite) { where.push('EXISTS (SELECT 1 FROM inscriptions i WHERE i.ame_id = a.id AND i.activite_id = ?)'); args.push(Number(q.activite)); }
  if (q.type === 'evangelisation' || q.type === 'sensibilisation') {
    where.push('EXISTS (SELECT 1 FROM inscriptions i JOIN activites t ON t.id = i.activite_id WHERE i.ame_id = a.id AND t.type = ?)');
    args.push(q.type);
  }
  if (q.recu === '1' || q.recu === '0') { where.push('a.recu_jesus = ?'); args.push(Number(q.recu)); }
  if (q.renouv === '1' || q.renouv === '0') { where.push('a.renouvellement = ?'); args.push(Number(q.renouv)); }
  if (q.statut) { where.push('a.statut_suivi = ?'); args.push(q.statut); }
  if (q.du) { where.push('date(a.cree_le) >= date(?)'); args.push(q.du); }
  if (q.au) { where.push('date(a.cree_le) <= date(?)'); args.push(q.au); }
  if (q.tel === '1') where.push("a.telephone_norm IS NOT NULL AND a.telephone_norm <> ''");
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', args };
}

const AME_SELECT = `
  SELECT a.*,
    (SELECT group_concat(act.titre, ' | ') FROM inscriptions i JOIN activites act ON act.id = i.activite_id WHERE i.ame_id = a.id) AS activites,
    (SELECT group_concat(DISTINCT i.evangeliste) FROM inscriptions i WHERE i.ame_id = a.id) AS evangelistes,
    (SELECT max(s.cree_le) FROM suivis s WHERE s.ame_id = a.id) AS dernier_suivi,
    (SELECT u.nom FROM utilisateurs u WHERE u.id = a.responsable_id) AS responsable,
    (SELECT u.telephone_norm FROM utilisateurs u WHERE u.id = a.responsable_id) AS responsable_tel
  FROM ames a`;

const SORTS = {
  recent: 'a.cree_le DESC, a.id DESC',
  ancien: 'a.cree_le ASC, a.id ASC',
  nom: 'a.nom COLLATE NOCASE ASC, a.prenom COLLATE NOCASE ASC',
  sans_suivi: "(SELECT max(s.cree_le) FROM suivis s WHERE s.ame_id = a.id AND s.type <> 'statut') IS NOT NULL, a.id ASC",
  numero: 'a.id ASC',
};

// ---------------------------------------------------------------- Exports
function formatDateFr(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=@\t\r]/.test(s) || /^[+-]\D/.test(s)) s = `'${s}`; // anti-injection de formules
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCsv(rows) {
  const on = (v) => (v === 1 ? 'Oui' : v === 0 ? 'Non' : '');
  const cols = [
    ['N°', (r) => r.id], ['Nom', (r) => r.nom], ['Prénom', (r) => r.prenom],
    ['Téléphone', (r) => prettyPhone(r.telephone_norm) || r.telephone], ['Adresse', (r) => r.adresse],
    ['A reçu Jésus', (r) => on(r.recu_jesus)], ['Renouvellement d\'engagement', (r) => on(r.renouvellement)],
    ['Activités', (r) => r.activites], ['Confiée à', (r) => r.responsable],
    ['Statut de suivi', (r) => r.statut_suivi], ['Enregistrée le', (r) => r.cree_le], ['Dernier suivi', (r) => r.dernier_suivi],
  ];
  const lines = [cols.map((c) => csvCell(c[0])).join(';')];
  for (const r of rows) lines.push(cols.map((c) => csvCell(c[1](r))).join(';'));
  return '﻿' + lines.join('\r\n');
}
function vcfEscape(s) { return String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n'); }
function toVcf(rows) {
  const prefixe = param('prefixe_contact', '');
  return rows.filter((r) => r.telephone_norm).map((r) => [
    'BEGIN:VCARD', 'VERSION:3.0',
    `FN:${vcfEscape((prefixe ? prefixe + ' ' : '') + [r.prenom, r.nom].filter(Boolean).join(' '))}`,
    `N:${vcfEscape(r.nom)};${vcfEscape((prefixe ? prefixe + ' ' : '') + (r.prenom || ''))};;;`,
    `TEL;TYPE=CELL:+${r.telephone_norm}`,
    r.activites ? `NOTE:${vcfEscape(r.activites)}` : null,
    'END:VCARD',
  ].filter(Boolean).join('\r\n')).join('\r\n') + '\r\n';
}
function fileName(base, ext) { return `${base}-${new Date().toISOString().slice(0, 10)}.${ext}`; }

// ---------------------------------------------------------------- Routes
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

// ---- Public
route('GET', '/api/config', () => ({
  organisation: param('organisation', 'Évangélisation'),
  needsSetup: db.prepare('SELECT count(*) AS n FROM utilisateurs').get().n === 0,
  listes: { SITUATIONS, STATUTS, SEXES, AGES },
}));

route('GET', '/api/public/activites', () =>
  db.prepare(`SELECT id, titre, description, lieu, date_activite, heure, photo, type,
                (coalesce(code_acces, '') <> '') AS protegee
              FROM activites WHERE publiee = 1 ORDER BY (date_activite IS NULL), date_activite DESC, id DESC`).all());

// Code d'accès d'une activité : insensible aux majuscules et aux espaces (« cojep 2026 » = « COJEP2026 »)
const normCode = (c) => String(c || '').replace(/\s+/g, '').toUpperCase();
function checkCode(act, code) {
  if (act.code_acces && normCode(code) !== normCode(act.code_acces)) throw new HttpError(403, 'Code d\'accès incorrect');
}

route('POST', '/api/public/activites/:id/acces', async ({ req, params }) => {
  rateLimit(req, 'code', 20, 10 * 60_000);
  const b = await readJson(req);
  const act = db.prepare('SELECT id, code_acces FROM activites WHERE id = ? AND publiee = 1').get(Number(params.id));
  if (!act) throw new HttpError(404, 'Activité introuvable ou fermée');
  checkCode(act, b.code);
  return { ok: true };
});

route('POST', '/api/public/ames', async ({ req }) => {
  rateLimit(req, 'public', 60, 10 * 60_000);
  const b = await readJson(req);
  const act = db.prepare('SELECT id, code_acces FROM activites WHERE id = ? AND publiee = 1').get(Number(b.activite_id));
  if (!act) throw new HttpError(400, 'Activité introuvable ou fermée');
  checkCode(act, b.code);
  const r = saveAme(b, act.id, b.evangeliste);
  return { ok: true, doublon: r.doublon };
});

// ---- Installation & authentification
// Connexion = prénom inscrit dans l'équipe + mot de passe commun.
const nomKey = (nom) => String(nom || '').trim().replace(/\s+/g, ' ').toLowerCase();

route('POST', '/api/setup', async ({ req }) => {
  if (db.prepare('SELECT count(*) AS n FROM utilisateurs').get().n > 0) throw new HttpError(403, 'Déjà configuré');
  const b = await readJson(req);
  const nom = clean(b.nom, 60);
  if (!nom) throw new HttpError(400, 'Indiquez votre prénom');
  if (String(b.mdp || '').length < 8) throw new HttpError(400, 'Mot de passe commun requis (8 caractères min.)');
  db.prepare("INSERT INTO utilisateurs (nom, identifiant, mdp_hash, role) VALUES (?, ?, '', 'admin')").run(nom, nomKey(nom));
  setParam('mdp_commun', hashPassword(b.mdp));
  setParam('organisation', clean(b.organisation, 120) || 'Évangélisation');
  setParam('indicatif', String(b.indicatif || '').replace(/\D/g, ''));
  return { ok: true };
});

route('POST', '/api/login', async ({ req, res }) => {
  rateLimit(req, 'login', 10, 10 * 60_000);
  const b = await readJson(req);
  const u = db.prepare('SELECT * FROM utilisateurs WHERE identifiant = ? AND actif = 1').get(nomKey(b.nom));
  const okPwd = verifyPassword(String(b.mdp || ''), param('mdp_commun'));
  if (!u || !okPwd) throw new HttpError(401, 'Prénom inconnu ou mot de passe incorrect');
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, utilisateur_id, expire_le) VALUES (?,?,?)').run(token, u.id, Date.now() + SESSION_DAYS * 864e5);
  res.setHeader('Set-Cookie', sessionCookie(req, token, SESSION_DAYS * 86400));
  return { ok: true };
});

route('POST', '/api/logout', ({ req, res }) => {
  const token = parseCookies(req).sid;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
  return { ok: true };
});

route('GET', '/api/me', ({ req }) => {
  const u = requireUser(req);
  return { id: u.id, nom: u.nom, role: u.role, indicatif: param('indicatif'), organisation: param('organisation') };
});

// Changer le mot de passe commun (responsables) : tout le monde est déconnecté sauf soi
route('PUT', '/api/mdp-commun', async ({ req }) => {
  const u = requireAdmin(req);
  const b = await readJson(req);
  if (!verifyPassword(String(b.ancien || ''), param('mdp_commun'))) throw new HttpError(400, 'Mot de passe actuel incorrect');
  if (String(b.nouveau || '').length < 8) throw new HttpError(400, '8 caractères minimum');
  setParam('mdp_commun', hashPassword(b.nouveau));
  db.prepare('DELETE FROM sessions WHERE token <> ?').run(u.token);
  return { ok: true };
});

// ---- Tableau de bord
route('GET', '/api/stats', ({ req }) => {
  const u = requireUser(req);
  const one = (where, ...a) => db.prepare(`SELECT count(*) AS n FROM ames a WHERE ${where}`).get(...a).n;
  const jamaisContacte = "NOT EXISTS (SELECT 1 FROM suivis s WHERE s.ame_id = a.id AND s.type <> 'statut')";
  return {
    total: one('1=1'),
    semaine: one("date(a.cree_le) >= date('now','localtime','-6 days')"),
    decisions: one('a.recu_jesus = 1'),
    renouvellements: one('a.renouvellement = 1'),
    nonAttribuees: one('a.responsable_id IS NULL'),
    mesAmes: one('a.responsable_id = ?', u.id),
    mesAContacter: one(`a.responsable_id = ? AND ${jamaisContacte}`, u.id),
    parStatut: db.prepare('SELECT statut_suivi AS label, count(*) AS n FROM ames GROUP BY statut_suivi ORDER BY n DESC').all(),
    parSituation: [
      { label: 'A reçu Jésus', n: one('a.recu_jesus = 1') },
      { label: 'Renouvellement d\'engagement', n: one('a.renouvellement = 1') },
      { label: 'Ni l\'un ni l\'autre (évangélisation)', n: one('coalesce(a.recu_jesus, 0) = 0 AND coalesce(a.renouvellement, 0) = 0 AND (a.recu_jesus IS NOT NULL OR a.renouvellement IS NOT NULL)') },
      { label: 'Sensibilisation (sans question)', n: one('a.recu_jesus IS NULL AND a.renouvellement IS NULL') },
    ],
    parActivite: db.prepare(`SELECT act.id, act.titre AS label, count(i.id) AS n FROM activites act
      LEFT JOIN inscriptions i ON i.activite_id = act.id GROUP BY act.id ORDER BY act.id DESC LIMIT 8`).all(),
    parEvangeliste: db.prepare(`SELECT evangeliste AS label, count(*) AS n FROM inscriptions WHERE evangeliste IS NOT NULL
      GROUP BY evangeliste ORDER BY n DESC LIMIT 8`).all(),
    parResponsable: db.prepare(`SELECT u.nom AS label, count(a.id) AS n,
        sum(CASE WHEN ${jamaisContacte} THEN 0 ELSE 1 END) AS suivies
      FROM ames a JOIN utilisateurs u ON u.id = a.responsable_id GROUP BY u.id ORDER BY u.nom COLLATE NOCASE`).all(),
    parJour: db.prepare(`SELECT date(cree_le) AS jour, count(*) AS n FROM ames WHERE date(cree_le) >= date('now','localtime','-29 days')
      GROUP BY jour ORDER BY jour`).all(),
  };
});

// ---- Activités
route('GET', '/api/activites', ({ req }) => {
  requireUser(req);
  return db.prepare(`SELECT act.*, (SELECT count(*) FROM inscriptions i WHERE i.activite_id = act.id) AS nb_ames,
    (SELECT count(*) FROM rappels r WHERE r.activite_id = act.id) AS nb_rappels
    FROM activites act ORDER BY (date_activite IS NULL), date_activite DESC, id DESC`).all();
});

function activitePayload(b) {
  const titre = clean(b.titre, 150);
  if (!titre) throw new HttpError(400, 'Le titre est obligatoire');
  const date = clean(b.date_activite, 10);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Date invalide');
  return [titre, clean(b.description, 2000), clean(b.lieu, 200), date, clean(b.heure, 5), clean(b.message_rappel, 2000),
    b.publiee === false || b.publiee === 0 ? 0 : 1, clean(b.code_acces, 40),
    b.type === 'sensibilisation' ? 'sensibilisation' : 'evangelisation'];
}
route('POST', '/api/activites', async ({ req }) => {
  const u = requireAdmin(req);
  const p = activitePayload(await readJson(req));
  const id = db.prepare(`INSERT INTO activites (titre, description, lieu, date_activite, heure, message_rappel, publiee, code_acces, type, cree_par)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(...p, u.id).lastInsertRowid;
  return { id: Number(id) };
});
route('PUT', '/api/activites/:id', async ({ req, params }) => {
  requireAdmin(req);
  const p = activitePayload(await readJson(req));
  db.prepare(`UPDATE activites SET titre=?, description=?, lieu=?, date_activite=?, heure=?, message_rappel=?, publiee=?, code_acces=?, type=? WHERE id=?`).run(...p, Number(params.id));
  return { ok: true };
});
// Page d'une activité : chiffres de l'activité (visibles par toute l'équipe)
route('GET', '/api/activites/:id/resume', ({ req, params }) => {
  const u = requireUser(req);
  const id = Number(params.id);
  const activite = db.prepare('SELECT * FROM activites WHERE id = ?').get(id);
  if (!activite) throw new HttpError(404, 'Activité introuvable');
  const n = (where, ...args) => db.prepare(`SELECT count(*) AS n FROM ames a
    JOIN inscriptions i ON i.ame_id = a.id AND i.activite_id = ? WHERE ${where}`).get(id, ...args).n;
  return {
    activite,
    total: n('1=1'),
    recu: n('a.recu_jesus = 1'),
    renouv: n('a.renouvellement = 1'),
    non_reparties: n('a.responsable_id IS NULL'),
    a_moi: n('a.responsable_id = ?', u.id),
  };
});

route('DELETE', '/api/activites/:id', ({ req, params }) => {
  requireAdmin(req);
  const id = Number(params.id);
  removePhoto(db.prepare('SELECT photo FROM activites WHERE id = ?').get(id)?.photo);
  db.prepare('DELETE FROM activites WHERE id = ?').run(id);
  return { ok: true };
});

// ---- Photo / affiche de l'activité
const IMAGE_TYPES = [
  { ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
];
function removePhoto(name) {
  if (!name || !/^[\w-]+\.(jpg|png|webp)$/.test(name)) return;
  fs.rm(path.join(UPLOAD_DIR, name), { force: true }, () => {});
}
route('POST', '/api/activites/:id/photo', async ({ req, params }) => {
  requireAdmin(req);
  const id = Number(params.id);
  const act = db.prepare('SELECT photo FROM activites WHERE id = ?').get(id);
  if (!act) throw new HttpError(404, 'Activité introuvable');
  const b = await readJson(req, 8_000_000);
  const m = /^data:image\/[\w+.-]+;base64,(.+)$/s.exec(String(b.image || ''));
  if (!m) throw new HttpError(400, 'Image invalide');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > 5_000_000) throw new HttpError(413, 'Image trop lourde (5 Mo maximum)');
  const type = IMAGE_TYPES.find((t) => t.test(buf));
  if (!type) throw new HttpError(400, 'Format accepté : JPEG, PNG ou WebP');
  const name = `act${id}-${crypto.randomBytes(6).toString('hex')}.${type.ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  db.prepare('UPDATE activites SET photo = ? WHERE id = ?').run(name, id);
  removePhoto(act.photo);
  return { photo: name };
});
route('DELETE', '/api/activites/:id/photo', ({ req, params }) => {
  requireAdmin(req);
  const id = Number(params.id);
  removePhoto(db.prepare('SELECT photo FROM activites WHERE id = ?').get(id)?.photo);
  db.prepare('UPDATE activites SET photo = NULL WHERE id = ?').run(id);
  return { ok: true };
});

// ---- Âmes
route('GET', '/api/ames', ({ req, query }) => {
  const u = requireUser(req);
  const { sql, args } = ameFilters(query, u);
  const limit = Math.min(Number(query.limit) || 50, 500);
  const offset = Math.max(Number(query.offset) || 0, 0);
  const order = SORTS[query.tri] || SORTS.recent;
  const total = db.prepare(`SELECT count(*) AS n FROM ames a ${sql}`).get(...args).n;
  const rows = db.prepare(`${AME_SELECT} ${sql} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, limit, offset).map(withNames);
  return { total, rows };
});

route('GET', '/api/ames/meta', ({ req }) => {
  requireUser(req);
  return {
    quartiers: db.prepare("SELECT DISTINCT quartier AS v FROM ames WHERE quartier IS NOT NULL AND quartier <> '' ORDER BY quartier COLLATE NOCASE").all().map((r) => r.v),
    evangelistes: db.prepare("SELECT DISTINCT evangeliste AS v FROM inscriptions WHERE evangeliste IS NOT NULL AND evangeliste <> '' ORDER BY evangeliste COLLATE NOCASE").all().map((r) => r.v),
  };
});

route('GET', '/api/ames/:id', ({ req, params }) => {
  const u = requireUser(req);
  const id = requireAme(u, params.id).id;
  const ame = withNames(db.prepare(`${AME_SELECT} WHERE a.id = ?`).get(id));
  ame.inscriptions = db.prepare(`SELECT i.*, act.titre, act.date_activite FROM inscriptions i JOIN activites act ON act.id = i.activite_id
    WHERE i.ame_id = ? ORDER BY i.cree_le DESC`).all(id);
  ame.suivis = db.prepare(`SELECT s.*, coalesce(s.auteur_nom, u.nom) AS auteur FROM suivis s LEFT JOIN utilisateurs u ON u.id = s.utilisateur_id
    WHERE s.ame_id = ? ORDER BY s.cree_le DESC, s.id DESC`).all(id);
  return ame;
});

route('POST', '/api/ames', async ({ req }) => {
  const u = requireUser(req);
  const b = await readJson(req);
  const actId = b.activite_id ? Number(b.activite_id) : null;
  if (actId && !db.prepare('SELECT 1 FROM activites WHERE id = ?').get(actId)) throw new HttpError(400, 'Activité introuvable');
  return saveAme(b, actId, b.evangeliste || u.nom);
});

// Répartition (responsables) : plages de N° → évangéliste. Ex. [{de:1, a:12, responsable_id:3}, {de:13, a:13, responsable_id:5}]
route('POST', '/api/ames/repartir', async ({ req }) => {
  const u = requireAdmin(req);
  const b = await readJson(req);
  const plages = Array.isArray(b.plages) ? b.plages.slice(0, 100) : [];
  const actId = b.activite_id ? Number(b.activite_id) : null;
  if (b.ame_id) plages.push({ de: b.ame_id, a: b.ame_id, responsable_id: b.responsable_id });
  if (!plages.length) throw new HttpError(400, 'Aucune plage indiquée');
  const upd = db.prepare('UPDATE ames SET responsable_id = ? WHERE id = ? AND responsable_id IS NOT ?');
  const resultats = [];
  db.exec('BEGIN');
  try {
    for (const p of plages) {
      const de = Number(p.de), a = Number(p.a || p.de);
      if (!Number.isInteger(de) || !Number.isInteger(a) || de < 1 || a < de) throw new HttpError(400, `Plage invalide : ${p.de} à ${p.a}`);
      const respId = p.responsable_id ? Number(p.responsable_id) : null;
      const resp = respId ? db.prepare('SELECT id, nom FROM utilisateurs WHERE id = ? AND actif = 1').get(respId) : null;
      if (respId && !resp) throw new HttpError(400, 'Évangéliste introuvable');
      // Répartition depuis une activité : seules les âmes de cette activité sont concernées
      const ids = (actId
        ? db.prepare('SELECT a.id FROM ames a JOIN inscriptions i ON i.ame_id = a.id AND i.activite_id = ? WHERE a.id BETWEEN ? AND ? ORDER BY a.id').all(actId, de, a)
        : db.prepare('SELECT id FROM ames WHERE id BETWEEN ? AND ? ORDER BY id').all(de, a)).map((r) => r.id);
      let n = 0;
      for (const id of ids) {
        if (upd.run(respId, id, respId).changes) {
          n++;
          addSuivi(id, 'statut', resp ? `Confiée à ${resp.nom}` : 'Retirée de la répartition', u);
        }
      }
      resultats.push({ de, a, nom: resp?.nom || null, trouvees: ids.length, modifiees: n });
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { ok: true, resultats };
});

route('PUT', '/api/ames/:id', async ({ req, params }) => {
  const u = requireUser(req);
  const id = requireAme(u, params.id).id;
  const b = await readJson(req);
  const old = db.prepare('SELECT * FROM ames WHERE id = ?').get(id);
  const p = amePayload(b);
  if (!p.nom) throw new HttpError(400, 'Le nom est obligatoire');
  if (!p.prenom) throw new HttpError(400, 'Le prénom est obligatoire');
  const norm = normalizePhone(p.telephone);
  if (p.telephone && norm.length < 8) throw new HttpError(400, 'Numéro de téléphone invalide');
  const statut = oneOf(b.statut_suivi, STATUTS) || old.statut_suivi;
  db.prepare(`UPDATE ames SET nom=?, prenom=?, telephone=?, telephone_norm=?, adresse=?, recu_jesus=?, renouvellement=?,
    statut_suivi=?, maj_le=datetime('now','localtime') WHERE id=?`).run(
    p.nom, p.prenom, p.telephone, norm || null, p.adresse, p.recu_jesus, p.renouvellement, statut, id);
  if (statut !== old.statut_suivi) addSuivi(id, 'statut', `${old.statut_suivi} → ${statut}`, u);
  return { ok: true };
});

route('DELETE', '/api/ames/:id', ({ req, params }) => {
  requireAdmin(req);
  db.prepare('DELETE FROM ames WHERE id = ?').run(Number(params.id));
  return { ok: true };
});

route('POST', '/api/ames/:id/suivis', async ({ req, params }) => {
  const u = requireUser(req);
  const id = requireAme(u, params.id).id;
  const b = await readJson(req);
  const type = oneOf(b.type, ['note', 'appel', 'whatsapp', 'visite']) || 'note';
  const note = clean(b.note, 2000);
  const statut = oneOf(b.statut_suivi, STATUTS);
  if (note || !statut) addSuivi(id, type, note, u);
  if (statut) {
    const old = db.prepare('SELECT statut_suivi FROM ames WHERE id = ?').get(id).statut_suivi;
    if (old !== statut) {
      db.prepare('UPDATE ames SET statut_suivi = ? WHERE id = ?').run(statut, id);
      addSuivi(id, 'statut', `${old} → ${statut}`, u);
    }
  } else if (type !== 'note') {
    db.prepare("UPDATE ames SET statut_suivi = 'contacté' WHERE id = ? AND statut_suivi = 'nouveau'").run(id);
  }
  return { ok: true };
});

// ---- Exports (liens directs, cookie de session)
route('GET', '/api/export/csv', ({ req, res, query }) => {
  const u = requireUser(req);
  const { sql, args } = ameFilters(query, u);
  const rows = db.prepare(`${AME_SELECT} ${sql} ORDER BY a.cree_le DESC`).all(...args);
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${fileName('ames', 'csv')}"`,
    'Cache-Control': 'no-store',
  });
  res.end(toCsv(rows));
});
route('GET', '/api/export/vcf', ({ req, res, query }) => {
  const u = requireUser(req);
  const { sql, args } = ameFilters(query, u);
  const rows = db.prepare(`${AME_SELECT} ${sql} ORDER BY a.nom COLLATE NOCASE`).all(...args);
  res.writeHead(200, {
    'Content-Type': 'text/vcard; charset=utf-8',
    'Content-Disposition': `attachment; filename="${fileName('contacts', 'vcf')}"`,
    'Cache-Control': 'no-store',
  });
  res.end(toVcf(rows));
});
route('GET', '/api/export/sauvegarde', ({ req, res }) => {
  requireAdmin(req);
  const tmp = path.join(path.dirname(DB_PATH), `sauvegarde-${Date.now()}.db`);
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  const buf = fs.readFileSync(tmp);
  fs.unlinkSync(tmp);
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${fileName('sauvegarde-evangelisation', 'db')}"`,
  });
  res.end(buf);
});

// ---- Rappels (WhatsApp / appel)
route('GET', '/api/rappels/:activite', ({ req, params, query }) => {
  const u = requireUser(req);
  const actId = Number(params.activite);
  const act = db.prepare('SELECT * FROM activites WHERE id = ?').get(actId);
  if (!act) throw new HttpError(404, 'Activité introuvable');
  // cible : 'inscrits' (âmes de cette activité) ou filtres de recherche classiques
  // cible : 'mes' (mes âmes de cette activité), 'toutes' (toute l'activité) ou 'filtre' (liste filtrée de l'onglet Âmes)
  const f = query.cible === 'filtre' ? ameFilters(query, u)
    : ameFilters({ activite: String(actId), responsable: query.cible === 'mes' ? 'moi' : '' }, u);
  const extra = "a.telephone_norm IS NOT NULL AND a.telephone_norm <> '' AND a.accepte_contact = 1";
  const where = f.sql ? `${f.sql} AND ${extra}` : `WHERE ${extra}`;
  const rows = db.prepare(`SELECT a.id, a.nom, a.prenom, a.telephone_norm, a.statut_suivi, a.adresse,
      r.canal AS rappel_canal, r.envoye_le AS rappel_le
    FROM ames a LEFT JOIN rappels r ON r.ame_id = a.id AND r.activite_id = ?
    ${where} ORDER BY (r.envoye_le IS NOT NULL), a.id`).all(actId, ...f.args).map(withNames);
  return { activite: { ...act, date_fr: formatDateFr(act.date_activite) }, rows };
});

route('POST', '/api/rappels/:activite', async ({ req, params }) => {
  const u = requireUser(req);
  const b = await readJson(req);
  const actId = Number(params.activite), ameId = Number(b.ame_id);
  const canal = oneOf(b.canal, ['whatsapp', 'appel']) || 'whatsapp';
  requireAme(u, ameId);
  if (b.annuler) {
    db.prepare('DELETE FROM rappels WHERE activite_id = ? AND ame_id = ?').run(actId, ameId);
    return { ok: true };
  }
  const act = db.prepare('SELECT titre FROM activites WHERE id = ?').get(actId);
  if (!act || !db.prepare('SELECT 1 FROM ames WHERE id = ?').get(ameId)) throw new HttpError(404, 'Introuvable');
  db.prepare(`INSERT INTO rappels (activite_id, ame_id, canal, utilisateur_id) VALUES (?,?,?,?)
    ON CONFLICT(activite_id, ame_id) DO UPDATE SET canal = excluded.canal, envoye_le = datetime('now','localtime')`).run(actId, ameId, canal, u.id);
  addSuivi(ameId, canal, `Rappel « ${act.titre} »`, u);
  db.prepare("UPDATE ames SET statut_suivi = 'contacté' WHERE id = ? AND statut_suivi = 'nouveau'").run(ameId);
  return { ok: true };
});

// ---- Équipe (évangélistes) & paramètres
// Tout membre de l'équipe peut se connecter et tout voir ; les responsables (role 'admin')
// rédigent les messages, gèrent les activités, l'équipe et la répartition.
route('GET', '/api/utilisateurs', ({ req }) => {
  requireUser(req);
  return db.prepare(`SELECT u.id, u.nom, u.role, u.actif,
      (SELECT count(*) FROM ames a WHERE a.responsable_id = u.id) AS nb_ames
    FROM utilisateurs u ORDER BY u.actif DESC, u.nom COLLATE NOCASE`).all();
});

route('POST', '/api/utilisateurs', async ({ req }) => {
  requireAdmin(req);
  const b = await readJson(req);
  const noms = [...new Set(String(b.noms || '').split(/\r?\n/).map((n) => clean(n, 60)).filter(Boolean))].slice(0, 300);
  if (!noms.length) throw new HttpError(400, 'Indiquez au moins un prénom');
  const role = b.responsable ? 'admin' : 'gestionnaire';
  const deja = [];
  let n = 0;
  db.exec('BEGIN');
  try {
    for (const nom of noms) {
      const exist = db.prepare('SELECT id, actif FROM utilisateurs WHERE identifiant = ?').get(nomKey(nom));
      if (exist) {
        if (!exist.actif) { db.prepare('UPDATE utilisateurs SET actif = 1 WHERE id = ?').run(exist.id); n++; }
        else deja.push(nom);
        continue;
      }
      db.prepare("INSERT INTO utilisateurs (nom, identifiant, mdp_hash, role) VALUES (?, ?, '', ?)").run(nom, nomKey(nom), role);
      n++;
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return { ok: true, n, deja };
});

route('PUT', '/api/utilisateurs/:id', async ({ req, params }) => {
  const me = requireAdmin(req);
  const id = Number(params.id);
  const b = await readJson(req);
  if (id === me.id && (b.actif === 0 || b.role === 'gestionnaire')) throw new HttpError(400, 'Vous ne pouvez pas vous retirer vos propres droits');
  if (b.nom !== undefined) {
    const nom = clean(b.nom, 60);
    if (!nom) throw new HttpError(400, 'Prénom vide');
    if (db.prepare('SELECT 1 FROM utilisateurs WHERE identifiant = ? AND id <> ?').get(nomKey(nom), id)) throw new HttpError(400, 'Ce prénom existe déjà dans l\'équipe');
    db.prepare('UPDATE utilisateurs SET nom = ?, identifiant = ? WHERE id = ?').run(nom, nomKey(nom), id);
  }
  if (b.actif !== undefined) {
    db.prepare('UPDATE utilisateurs SET actif = ? WHERE id = ?').run(b.actif ? 1 : 0, id);
    if (!b.actif) db.prepare('DELETE FROM sessions WHERE utilisateur_id = ?').run(id);
  }
  if (b.role) db.prepare('UPDATE utilisateurs SET role = ? WHERE id = ?').run(b.role === 'admin' ? 'admin' : 'gestionnaire', id);
  return { ok: true };
});

route('GET', '/api/parametres', ({ req }) => {
  requireUser(req);
  return { organisation: param('organisation'), indicatif: param('indicatif'), prefixe_contact: param('prefixe_contact'), message_defaut: param('message_defaut') };
});
route('PUT', '/api/parametres', async ({ req }) => {
  requireAdmin(req);
  const b = await readJson(req);
  if (b.organisation !== undefined) setParam('organisation', clean(b.organisation, 120) || 'Évangélisation');
  if (b.indicatif !== undefined) setParam('indicatif', String(b.indicatif).replace(/\D/g, ''));
  if (b.prefixe_contact !== undefined) setParam('prefixe_contact', clean(b.prefixe_contact, 30) || '');
  if (b.message_defaut !== undefined) setParam('message_defaut', clean(b.message_defaut, 2000) || '');
  return { ok: true };
});

// ---------------------------------------------------------------- Fichiers statiques
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp', '.jpg': 'image/jpeg',
};
function serveStatic(req, res, pathname) {
  const photo = /^\/photos\/([\w-]+\.(jpg|png|webp))$/.exec(pathname);
  if (photo) {
    const file = path.join(UPLOAD_DIR, photo[1]);
    if (!fs.existsSync(file)) return send(res, 404, 'Photo introuvable');
    res.writeHead(200, {
      'Content-Type': { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[photo[2]],
      'Cache-Control': 'public, max-age=31536000, immutable', // nom de fichier unique à chaque envoi
      'X-Content-Type-Options': 'nosniff',
    });
    return fs.createReadStream(file).pipe(res);
  }
  if (pathname === '/' ) pathname = '/index.html';
  if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin.html';
  const file = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    return send(res, 404, 'Page introuvable');
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(file).pipe(res);
}

// ---------------------------------------------------------------- Serveur
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  const pathname = decodeURIComponent(url.pathname);
  try {
    if (!pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Méthode non autorisée');
      return serveStatic(req, res, pathname);
    }
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = pathname.match(r.re);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
      const query = Object.fromEntries(url.searchParams);
      const out = await r.handler({ req, res, params, query });
      if (!res.headersSent) send(res, 200, out ?? { ok: true });
      return;
    }
    send(res, 404, { error: 'Route inconnue' });
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e instanceof HttpError ? e.message : 'Erreur serveur' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  Suivi Évangélisation démarré`);
  console.log(`     Version publique   : http://localhost:${PORT}/`);
  console.log(`     Espace gestionnaire: http://localhost:${PORT}/admin`);
  console.log(`     Base de données    : ${DB_PATH}\n`);
});
