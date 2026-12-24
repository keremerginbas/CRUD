// Günlük yedek: veritabanının tutarlı bir kopyasını ve ayar dosyalarını alır, kopyayı açıp sağlamlığını denetler, 14 günden eskileri siler.
// Sunucuda her gece çalışır (kurulum cron'a ekler). Elle: node --no-warnings araclar/soa-yedek.js
'use strict';
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const DB = process.env.SOA_DB || '/opt/anahtar-crm/data/soa.db', VERI = path.dirname(DB), YER = process.env.SOA_YEDEK || path.join(path.dirname(VERI), 'yedek'), SAKLA = 14;
const damga = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 16).replace(/[:T]/g, '-'), ham = path.join(YER, `soa-${damga}.db`), sonuc = path.join(YER, 'son-yedek.json');
// Sonuç veri klasörüne de yazılır: CRM yedeğin alınıp alınmadığını buradan okur ve sorun varsa yöneticiye bildirir
const yaz = o => { const j = JSON.stringify({ zaman: new Date().toISOString(), ...o }); fs.writeFileSync(sonuc, j, { mode: 0o600 }); try { fs.writeFileSync(path.join(VERI, 'son-yedek.json'), j, { mode: 0o644 }); } catch { /* veri klasörüne yazılamadı */ } };
try {
  if (!fs.existsSync(DB)) throw new Error('Veritabanı bulunamadı: ' + DB);
  fs.mkdirSync(YER, { recursive: true, mode: 0o700 }); fs.rmSync(ham, { force: true });
  const d = new DatabaseSync(DB); d.exec('PRAGMA busy_timeout=15000'); d.prepare('VACUUM INTO ?').run(ham); d.close();
  // geri yüklenebilir mi: kopya açılır, bütünlüğü ve temel tabloları sayılır
  const k = new DatabaseSync(ham, { readOnly: true }), saglam = k.prepare('PRAGMA integrity_check').get().integrity_check, say = t => { try { return k.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n; } catch { return null; } }, adet = { leads: say('leads'), sales: say('sales'), payments: say('payments'), users: say('users') }; k.close();
  if (saglam !== 'ok' || !adet.users) throw new Error('Yedek denetimi geçemedi: ' + saglam);
  fs.writeFileSync(ham + '.gz', zlib.gzipSync(fs.readFileSync(ham), { level: 6 }), { mode: 0o600 }); fs.rmSync(ham);
  // ayar dosyaları (anahtarlar dahil) ayrı klasöre; yalnız root okur
  const ay = path.join(YER, `ayar-${damga}`); fs.mkdirSync(ay, { mode: 0o700 }); for (const f of fs.readdirSync(VERI)) if (/\.(json|key|anahtar)$/.test(f)) fs.copyFileSync(path.join(VERI, f), path.join(ay, f));
  const eski = Date.now() - SAKLA * 864e5; for (const f of fs.readdirSync(YER)) { const p = path.join(YER, f); if (/^(soa-|ayar-)/.test(f) && fs.statSync(p).mtimeMs < eski) fs.rmSync(p, { recursive: true, force: true }); }
  yaz({ tamam: true, dosya: path.basename(ham) + '.gz', boyutMB: Math.round(fs.statSync(ham + '.gz').size / 1048576 * 10) / 10, adet }); console.log('Yedek alındı:', ham + '.gz', JSON.stringify(adet));
} catch (e) { try { fs.rmSync(ham, { force: true }); yaz({ tamam: false, hata: String(e.message).slice(0, 300) }); } catch { /* yazılamadı */ } console.error('YEDEK ALINAMADI:', e.message); process.exit(1); }
