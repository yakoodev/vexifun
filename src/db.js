const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const DATABASE_FILE = process.env.DATABASE_FILE || 'database.sqlite';
fs.mkdirSync(DATA_DIR, { recursive: true });

const dbPath = path.join(DATA_DIR, DATABASE_FILE);
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function now() {
  return new Date().toISOString();
}

function ensureColumn(table, column, ddl) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name);
  if (!columns.includes(column)) {
    db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`).run();
  }
}

function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS referral_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      badge TEXT NOT NULL DEFAULT '',
      button_text TEXT NOT NULL DEFAULT 'Открыть',
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 100,
      clicks INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS referral_buttons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referral_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 100,
      clicks INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(referral_id) REFERENCES referral_links(id) ON DELETE CASCADE,
      UNIQUE(referral_id, code)
    );

    CREATE TABLE IF NOT EXISTS wildcard_pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subdomain TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      meta_description TEXT NOT NULL DEFAULT '',
      content_html TEXT NOT NULL DEFAULT '',
      content_json TEXT NOT NULL DEFAULT '{}',
      custom_css TEXT NOT NULL DEFAULT '',
      custom_js TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS click_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referral_id INTEGER,
      code TEXT NOT NULL,
      host TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      referer TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY(referral_id) REFERENCES referral_links(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS page_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route TEXT NOT NULL,
      host TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      referer TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS nginx_sites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      domain TEXT NOT NULL UNIQUE,
      upstream_port INTEGER NOT NULL DEFAULT 3000,
      ssl_mode TEXT NOT NULL DEFAULT 'http',
      enabled INTEGER NOT NULL DEFAULT 1,
      status_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS server_task_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      ok INTEGER NOT NULL DEFAULT 0,
      output TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  ensureColumn('click_logs', 'button_id', 'INTEGER');
  ensureColumn('click_logs', 'button_code', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('wildcard_pages', 'show_links', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('wildcard_pages', 'auto_open_enabled', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('wildcard_pages', 'auto_open_referral_code', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('wildcard_pages', 'auto_open_button_code', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('wildcard_pages', 'auto_open_delay_ms', 'INTEGER NOT NULL DEFAULT 450');
  ensureColumn('wildcard_pages', 'auto_open_new_tab', 'INTEGER NOT NULL DEFAULT 0');
}


function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch (_err) {
    return row.value;
  }
}

function setSetting(key, value) {
  const serialized = typeof value === 'string' ? JSON.stringify(value) : JSON.stringify(value);
  db.prepare(`
    INSERT INTO site_settings(key, value, updated_at) VALUES(?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, serialized, now());
}

function ensureAdmin(username, password) {
  const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
  if (existing) return existing.id;
  const passwordHash = bcrypt.hashSync(password, 12);
  const info = db.prepare(`
    INSERT INTO admins(username, password_hash, created_at, updated_at) VALUES(?, ?, ?, ?)
  `).run(username, passwordHash, now(), now());
  return info.lastInsertRowid;
}

function verifyAdmin(username, password) {
  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin) return null;
  if (!bcrypt.compareSync(password, admin.password_hash)) return null;
  return { id: admin.id, username: admin.username };
}

function changeAdminPassword(adminId, password) {
  const passwordHash = bcrypt.hashSync(password, 12);
  db.prepare('UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, now(), adminId);
}

function statCount(table) {
  return db.prepare(`SELECT COUNT(*) as count FROM ${table}`).get().count;
}

module.exports = {
  db,
  dbPath,
  now,
  migrate,
  getSetting,
  setSetting,
  ensureAdmin,
  verifyAdmin,
  changeAdminPassword,
  statCount
};
