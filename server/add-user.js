'use strict';
// İlk yöneticiyi (veya unutulan yönetici için yenisini) ekler.
const path = require('node:path');
const readline = require('node:readline/promises');
const { openDb } = require('./db');
const { saveUser } = require('./auth');
(async () => {
  const db = openDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'sms.db'));
  if (process.argv[2] === '--check') process.exit(db.prepare('SELECT 1 FROM users').get() ? 0 : 3);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (q) => { process.stdout.write(q); return (await lines.next()).value || ''; };
  const it = { name: await ask('Ad soyad: '), username: await ask('Kullanıcı adı: '), password: await ask('Şifre (en az 10 karakter): '), role: 'admin' };
  rl.close();
  saveUser(db, it);
  console.log('Yönetici eklendi.');
})().catch((e) => { console.error(e.message); process.exit(1); });
