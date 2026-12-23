'use strict';
// Çalışan veritabanının tutarlı kopyasını alır, 14 günden eskileri siler.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'sms.db');
const dir = path.join(path.dirname(file), 'yedek');
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const out = path.join(dir, `sms-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const list = () => fs.readdirSync(dir).filter((f) => /^sms-.*\.db$/.test(f)).sort();
// Önce eskiler silinir (en yenisi hep kalır); disk doluyken de yer açılsın.
for (const f of list().slice(0, -1)) if (Date.now() - fs.statSync(path.join(dir, f)).mtimeMs > 14 * 864e5) fs.unlinkSync(path.join(dir, f));
const tmp = `${out}.tmp`, db = new DatabaseSync(file);
try {
  db.exec('PRAGMA busy_timeout=10000');
  db.prepare('VACUUM INTO ?').run(tmp);
  fs.renameSync(tmp, out);
  console.log('Yedek alındı:', out);
} catch (e) { fs.rmSync(tmp, { force: true }); throw e; } finally { db.close(); }
