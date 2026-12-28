// Hız: arayüz dosyaları bellekten ve sıkıştırılmış gönderilir, tarayıcı değişmeyen dosyayı yeniden indirmez; sık sorgular dizinlenir.
// server.js'e dokunmaz: sunucu kurulurken isteği önce burası karşılar, tanımadığı her şeyi olduğu gibi uygulamaya bırakır.
// Bu dosya silinip servis yeniden başlatılınca uygulama eski davranışına döner.
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), crypto = require('node:crypto');
const D = require('../db');

// ---- dizinler: pano sütunu, sütun sayısı ve müşteri listesi (bütün kayıtlar okunup sıralanmasın) ----
const SIRA = "COALESCE(last_event_at, json_extract(veri,'$.pipeline_stage_updated_at'), created_at)"; // api.js'teki son_temas ifadesiyle aynı olmalı
for (const s of [
  `leads_pano_sira ON leads(journey_stage, is_active, (${SIRA} IS NULL), ${SIRA} DESC)`,
  'leads_pano_say ON leads(journey_stage, is_active, last_event_at)',
  'leads_liste_sira ON leads(is_active, (last_event_at IS NULL), last_event_at DESC)',
]) try { D.db.exec('CREATE INDEX IF NOT EXISTS ' + s); } catch (e) { console.error('hız: dizin kurulamadı:', e.message); }
try { D.db.exec('PRAGMA cache_size=-32000; PRAGMA optimize=0x10002'); } catch { /* yalnız hız */ }

// ---- arayüz dosyaları ----
const PUB = path.join(__dirname, '..', 'public'), BASE = String(process.env.BASE_PATH || '').replace(/\/+$/, '');
const TUR = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const YAZI = new Set(['.js', '.css', '.svg']), bellek = new Map();
const kisa = b => crypto.createHash('sha1').update(b).digest('hex').slice(0, 12);
function dosya(ad) {
  const tam = path.normalize(path.join(PUB, ad)); if (!tam.startsWith(PUB + path.sep)) return null;
  let s; try { s = fs.statSync(tam); } catch { return null; } if (!s.isFile()) return null;
  const e = bellek.get(tam); if (e && e.t === s.mtimeMs && e.n === s.size) return e;
  let govde = fs.readFileSync(tam); const uz = path.extname(tam);
  // Temanın Google'dan istediği yazı tipleri artık kullanılmıyor; sayfa onları beklemesin
  if (ad === 'css/tema.css') govde = Buffer.from(govde.toString('utf8').replace(/@import\s+url\(['"]?https:\/\/fonts\.googleapis[^;]*?(?:'\)|"\)|\));/g, ''));
  const y = { t: s.mtimeMs, n: s.size, govde, etag: `"${kisa(govde)}"`, tur: TUR[uz], gz: null };
  if (YAZI.has(uz)) y.gz = zlib.gzipSync(govde, { level: 9 });
  bellek.set(tam, y); return y;
}
// Sürüm: js ve css klasörlerinin parmak izi. Dosyalardan biri değişince adres de değişir, tarayıcı yenisini alır.
let surum = '', surumT = 0;
function surumAl() {
  if (Date.now() - surumT < 1000) return surum; const p = [];
  const gez = k => { let l; try { l = fs.readdirSync(path.join(PUB, k), { withFileTypes: true }); } catch { return; } for (const x of l) { const y = k + '/' + x.name; if (x.isDirectory()) gez(y); else { const s = fs.statSync(path.join(PUB, y)); p.push(y, s.size, s.mtimeMs); } } };
  gez('js'); gez('css'); gez('fonts'); surum = kisa(p.join('|')); surumT = Date.now(); return surum;
}
// Sayfanın baştan ihtiyaç duyacağı betikler; tarayıcı onları zincirleme değil bir kerede ister
function betikler(giris) {
  const g = new Set(), sirada = [...giris];
  while (sirada.length) {
    const ad = sirada.pop(); if (g.has(ad)) continue; const d = dosya(ad); if (!d) continue; g.add(ad);
    for (const m of d.govde.toString('utf8').matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) sirada.push(path.posix.join(path.posix.dirname(ad), m[1] || m[2]));
  }
  return [...g];
}
let sayfa = { v: '' };
function sayfaAl() {
  const v = surumAl(), tam = path.join(PUB, 'index.html'), t = fs.statSync(tam).mtimeMs; if (sayfa.v === v && sayfa.t === t) return sayfa;
  let h = fs.readFileSync(tam, 'utf8').replaceAll('%BASE%', BASE); const giris = [...h.matchAll(/<script[^>]*\bsrc="(js\/[^"?]+)"/g)].map(m => m[1]);
  h = h.replace(/\b(src|href)="((?:js|css)\/[^"?]+)"/g, (_, a, ad) => `${a}="s/${v}/${ad}"`);
  const bas = [];
  // Kabuk stili sonradan değil baştan yüklenir: sayfa bir an dağınık görünmez
  if (dosya('css/kabuk.css') && !h.includes('kabuk.css')) h = h.replace(/(<link[^>]*css\/marka\.css")/, `<link rel="stylesheet" href="s/${v}/css/kabuk.css" data-stil="kabuk">\n$1`);
  if (dosya('fonts/inter.woff2')) bas.push(`<link rel="preload" as="font" type="font/woff2" crossorigin href="s/${v}/fonts/inter.woff2">`);
  for (const ad of betikler([...giris, 'js/sayfalar/satis-panosu.js'])) bas.push(`<link rel="modulepreload" href="s/${v}/${ad}">`);
  h = h.replace('</title>', '</title>\n' + bas.join('\n')); const govde = Buffer.from(h);
  return sayfa = { v, t, govde, etag: `"${kisa(govde)}"`, tur: 'text/html; charset=utf-8', gz: zlib.gzipSync(govde) };
}
function yolla(req, res, d, onbellek) {
  const h = { 'Content-Type': d.tur, 'Cache-Control': onbellek, ETag: d.etag, Vary: 'Accept-Encoding', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' };
  if (req.headers['if-none-match'] && req.headers['if-none-match'].replace(/W\//g, '').split(/\s*,\s*/).includes(d.etag)) { res.writeHead(304, h); return res.end(); }
  const gz = d.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || ''); if (gz) h['Content-Encoding'] = 'gzip';
  const b = gz ? d.gz : d.govde; h['Content-Length'] = b.length; res.writeHead(200, h); res.end(req.method === 'HEAD' ? undefined : b);
}
function arayuz(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  let y; try { y = decodeURIComponent(req.url.split('?')[0]); } catch { return false; }
  if (y.includes('\0') || (BASE && !y.startsWith(BASE + '/'))) return false; y = y.slice(BASE.length + 1);
  if (y.startsWith('api/')) return false;
  // Paylaşılan proje sunumu: /sunum/<32 haneli anahtar>. Giriş istemez; yalnız yöneticinin paylaşıma açtığı dosya gelir.
  const sn = y.match(/^sunum\/([0-9a-f]{32})$/);
  if (sn) { let f = null; try { f = require('./65-proje').acikDosya(sn[1]); } catch { /* satış paketi kurulu değil */ } let b; try { b = f && fs.readFileSync(f.yol); } catch { b = null; }
    if (!b) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end('Bu bağlantı artık geçerli değil.'); return true; }
    res.writeHead(200, { 'Content-Type': f.mime, 'Content-Length': b.length, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.ad)}`, 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' }); res.end(req.method === 'HEAD' ? undefined : b); return true; }
  const m = y.match(/^s\/([0-9a-f]{12})\/(.+)$/), ad = m ? m[2] : y;
  if (TUR[path.extname(ad)]) { const d = dosya(ad); if (!d) return false; yolla(req, res, d, m && m[1] === surumAl() ? 'public, max-age=31536000, immutable' : /^(img|fonts)\//.test(ad) ? 'public, max-age=604800' : 'no-cache'); return true; }
  if (path.extname(ad) || m) return false; // santral.html gibi öbür dosyalar uygulamanın kendisinden
  yolla(req, res, sayfaAl(), 'no-cache'); return true;
}
// Sunucu yanıtları (müşteri listeleri) sıkıştırılarak gider
function sikistir(req, res) {
  if (!/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return;
  const bas = res.writeHead, son = res.end;
  res.writeHead = function (kod, h, ...x) {
    res.writeHead = bas; if (kod !== 200 || !h || typeof h !== 'object' || Array.isArray(h) || !String(h['Content-Type'] || '').startsWith('application/json') || h['Content-Length'] || h['Content-Encoding']) return bas.call(res, kod, h, ...x);
    const yaz = res.write, ac = () => { res.end = son; res.write = yaz; };
    res.write = (...a) => { ac(); bas.call(res, kod, h); return res.write(...a); };
    res.end = (v, ...a) => {
      ac(); if (typeof v !== 'string' || v.length < 1400) { bas.call(res, kod, h); return res.end(v, ...a); }
      zlib.gzip(v, { level: 5 }, (e, b) => { if (res.destroyed) return; if (e) { bas.call(res, kod, h); return res.end(v); } bas.call(res, kod, { ...h, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': b.length }); res.end(b); });
      return res;
    };
    return res;
  };
}
const kur = http.createServer, SUNUCU = path.join(__dirname, '..', 'server.js');
http.createServer = function (...a) {
  const i = a.findIndex(x => typeof x === 'function'); if (i < 0) return kur.apply(http, a);
  // Bu çağrı server.js'in kendi sunucusu mu? (Eklentilerin sunucuları da server.js'ten yüklenir; onların satırı yığında daha üstte olur)
  const cagiran = String(new Error().stack).split('\n')[2] || ''; if (!cagiran.includes(SUNUCU + ':')) return kur.apply(http, a);
  const f = a[i]; a[i] = (req, res) => { try { if (arayuz(req, res)) return; } catch (e) { console.error('hız:', e); if (res.headersSent) return res.end(); } sikistir(req, res); return f(req, res); };
  return kur.apply(http, a);
};
module.exports = [];
