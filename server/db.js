'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { fold } = require('./text');
const { DatabaseSync } = require('node:sqlite');

function openDb(file, { seed = process.env.PROVIDER !== 'erccell' } = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.function('fold', { deterministic: true }, (s) => fold(s ?? ''));
  db.exec(`
  PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    pass TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS contacts(id INTEGER PRIMARY KEY, phone TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '',
    extra TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL);
  CREATE TABLE IF NOT EXISTS members(list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE, PRIMARY KEY(list_id, contact_id));
  CREATE TABLE IF NOT EXISTS blocked(phone TEXT PRIMARY KEY, reason TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS templates(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, body TEXT NOT NULL, type TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sends(id INTEGER PRIMARY KEY, client_key TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, type TEXT NOT NULL, body TEXT NOT NULL,
    label TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, send_id INTEGER REFERENCES sends(id), dir TEXT NOT NULL, phone TEXT NOT NULL,
    body TEXT NOT NULL, status TEXT NOT NULL, error TEXT, jobid TEXT, netgsm_id TEXT UNIQUE, created INTEGER NOT NULL,
    delivered TEXT, read INTEGER NOT NULL DEFAULT 1);
  CREATE INDEX IF NOT EXISTS m_phone ON messages(phone, created);
  CREATE INDEX IF NOT EXISTS m_status ON messages(status);
  CREATE INDEX IF NOT EXISTS m_send ON messages(send_id);
  CREATE INDEX IF NOT EXISTS m_job ON messages(jobid);`);
  if (!db.prepare('SELECT 1 FROM settings WHERE key=?').get('seeded')) {
    if (seed) db.prepare('INSERT INTO templates(name,body,type) VALUES(?,?,?)').run('Biga kampanyası',
      "Yilin son kampanyasi! Canakkale Biga'da 850.000 TL'ye 1+1 daire getirili arsa. soaarsa.com.tr/biga-kampanya/?k=a", 'campaign');
    db.prepare("INSERT INTO settings VALUES('seeded','1')").run();
  }
  return db;
}

function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
module.exports = { openDb, tx };
