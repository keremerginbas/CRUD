// Proje sayfası: projenin tanıtım bilgileri, fotoğrafları ve sunum/plan dosyaları. Proje listesi uygulamanın kendisinden gelir, ona yazılmaz.
// Bilgiler pj_ tablolarında, dosyalar veri klasöründeki proje-dosya altında durur.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const D = require('../db');
const { Hata, uc, yonet, yonetici, cagir, metin, KLASOR } = require('./63-sozlesme').ortak;

D.db.exec(`CREATE TABLE IF NOT EXISTS pj_bilgi (proje TEXT PRIMARY KEY, veri TEXT NOT NULL, guncel TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS pj_dosya (id TEXT PRIMARY KEY, proje TEXT NOT NULL, tur TEXT NOT NULL, ad TEXT NOT NULL, baslik TEXT NOT NULL DEFAULT '', metin TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL, boy INTEGER NOT NULL, ic INTEGER NOT NULL DEFAULT 0, sira INTEGER NOT NULL, olustu TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS pj_dosya_proje ON pj_dosya(proje, sira);`);
const YER = path.join(KLASOR, 'proje-dosya'), EN = 40 * 1048576, DURUM = ['Satışta', 'Yakında', 'Tamamlandı', 'Satışa kapalı'];
const ALAN = [['durum', 'Durum', 40], ['konum', 'Konum', 200], ['teslim', 'Teslim', 120], ['tapu', 'Tapu', 120], ['tipler', 'Daire tipleri', 500], ['fiyat', 'Fiyat ve ödeme', 1000], ['ozellik', 'Özellikler', 2000], ['mesafe', 'Mesafeler', 1000], ['aciklama', 'Tanıtım', 4000], ['slogan', 'Slogan', 200], ['tel', 'Telefon', 30], ['wa', 'WhatsApp', 20], ['harita', 'Konum bağlantısı', 300]];
const bos = { durum: '', konum: '', teslim: '', tapu: '', tipler: '', fiyat: '', ozellik: '', mesafe: '', aciklama: '', slogan: '', tel: '', wa: '', harita: '' };
const bilgi = id => { const r = D.bir('SELECT veri FROM pj_bilgi WHERE proje=?', String(id)); return { ...bos, ...(r ? JSON.parse(r.veri) : {}) }; };
const projeAl = id => { const p = D.al('projects', id); if (!p) throw new Hata(404, 'Proje bulunamadı.'); return p; };
const dosyaAl = id => { const f = D.bir('SELECT * FROM pj_dosya WHERE id=?', String(id)); if (!f) throw new Hata(404, 'Dosya bulunamadı.'); return f; };
const yaz = f => ({ id: f.id, tur: f.tur, ad: f.ad, baslik: f.baslik, metin: f.metin, mime: f.mime, boy: f.boy, ic: !!f.ic });
const dosyalar = id => D.hepsi('SELECT * FROM pj_dosya WHERE proje=? ORDER BY sira', String(id)).map(yaz);
// Daire sayıları uygulamanın envanterinden; tanınmayan durumlar yalnız toplama girer
function daireler(id) { const o = { toplam: 0, musait: 0, opsiyon: 0, satildi: 0 }; for (const r of D.hepsi('SELECT status s, COUNT(*) n FROM units WHERE project_id=? GROUP BY status', String(id))) { o.toplam += r.n; const k = /^(AVAILABLE|FOR_SALE|OPEN)$/i.test(r.s) ? 'musait' : /RESERV|OPTION|HOLD/i.test(r.s) ? 'opsiyon' : /SOLD/i.test(r.s) ? 'satildi' : ''; if (k) o[k] += r.n; } return o; }
const ozet = p => { const b = bilgi(p.id), d = dosyalar(p.id), f = d.filter(x => x.tur === 'foto'); return { id: p.id, ad: p.name, aktif: p.is_active !== false, durum: b.durum, konum: b.konum, kapak: f[0]?.id || null, foto: f.length, dosya: d.length - f.length, daire: daireler(p.id) }; };
const tam = p => ({ ...ozet(p), bilgi: bilgi(p.id), dosyalar: dosyalar(p.id) });

const IMZA = [['application/pdf', [0x25, 0x50, 0x44, 0x46], 'pdf'], ['image/jpeg', [0xff, 0xd8, 0xff], 'jpg'], ['image/png', [0x89, 0x50, 0x4e, 0x47], 'png']];
// Büyük sunumlar parça parça gelir; yarım kalanlar bir saat sonra silinir
const yarim = new Map(), at = k => { const y = yarim.get(k); if (y) { clearTimeout(y.z); yarim.delete(k); fs.rmSync(y.yol, { force: true }); } };
fs.rmSync(path.join(YER, 'yarim'), { recursive: true, force: true });
function parca(b, u, proje) {
  const no = Number(b.no), son = Number(b.son); if (!Number.isInteger(no) || !Number.isInteger(son) || no < 0 || no > son || son > 200) throw new Hata(422, 'Dosya parçası anlaşılamadı.');
  const v = Buffer.from(String(b.veri || ''), 'base64'); if (!v.length) throw new Hata(422, 'Dosya boş.');
  if (no === 0) { if ([...yarim.values()].filter(y => y.kim === u.id).length >= 3) throw new Hata(429, 'Önce süren yüklemelerin bitmesini bekleyin.'); const k = D.uuid(), yol = path.join(YER, 'yarim', k); fs.mkdirSync(path.dirname(yol), { recursive: true, mode: 0o700 }); fs.writeFileSync(yol, '', { mode: 0o600 }); b.kimlik = k; yarim.set(k, { yol, kim: u.id, proje, sira: 0, boy: 0, z: setTimeout(() => at(k), 3600e3).unref() }); }
  const y = yarim.get(b.kimlik); if (!y || y.kim !== u.id || y.proje !== proje || y.sira !== no) throw new Hata(409, 'Yükleme yarıda kaldı. Dosyayı yeniden seçin.');
  y.boy += v.length; if (y.boy > EN) { at(b.kimlik); throw new Hata(422, 'Dosya en çok 40 MB olabilir.'); } fs.appendFileSync(y.yol, v); y.sira++; return no === son ? y : null;
}

/** Yapay zekâ asistanlarının okuduğu metin: yalnız doldurulmuş alanlar */
function tanitim() { return D.hepsi('SELECT veri FROM projects').map(r => JSON.parse(r.veri)).filter(p => p.is_active !== false).map(p => { const b = bilgi(p.id), l = ALAN.filter(([k]) => b[k] && k !== 'wa').map(([k, ad]) => `${ad}: ${b[k]}`); return l.length ? `${p.name}\n${l.join('\n')}` : ''; }).filter(Boolean).join('\n\n'); }

module.exports = [
  ['GET', '/proje-sayfa', ({ u, ok }) => ok({ yonetici: yonetici(u), items: D.hepsi('SELECT veri FROM projects').map(r => JSON.parse(r.veri)).map(ozet).sort((a, b) => b.aktif - a.aktif || a.ad.localeCompare(b.ad, 'tr')) })],
  ['GET', '/proje-sayfa/dosya/:id', uc(async ({ p, ok }) => { const f = dosyaAl(p.id); let b; try { b = await fs.promises.readFile(path.join(YER, f.id)); } catch { throw new Hata(404, 'Dosya sunucuda bulunamadı.'); } return ok({ ad: f.ad, tur: f.mime, veri: b.toString('base64') }); })],
  ['PUT', '/proje-sayfa/dosya/:id', yonet(({ p, b, ok }) => {
    const f = dosyaAl(p.id); if (typeof b.ic === 'boolean') D.calistir('UPDATE pj_dosya SET ic=? WHERE id=?', Number(b.ic), f.id);
    // Yanlışlıkla belge olarak yüklenen görsel fotoğraflara taşınır
    if (b.tur === 'foto') { if (!f.mime.startsWith('image/')) throw new Hata(422, 'Yalnız JPG ve PNG dosyaları fotoğraflara taşınabilir.'); D.calistir("UPDATE pj_dosya SET tur='foto', ic=0 WHERE id=?", f.id); return ok(tam(projeAl(f.proje))); }
    if (b.baslik != null || b.metin != null) D.calistir('UPDATE pj_dosya SET baslik=?, metin=? WHERE id=?', metin(b.baslik ?? f.baslik, 80), metin(b.metin ?? f.metin, 300), f.id);
    if (b.yon === -1 || b.yon === 1) { const l = dosyalar(f.proje).filter(x => x.tur === f.tur).map(x => x.id), i = l.indexOf(f.id), j = i + b.yon; if (l[j]) { [l[i], l[j]] = [l[j], l[i]]; D.islem(() => l.forEach((id, n) => D.calistir('UPDATE pj_dosya SET sira=? WHERE id=?', n + 1, id))); } }
    if (b.kapak) D.calistir('UPDATE pj_dosya SET sira=(SELECT MIN(sira)-1 FROM pj_dosya WHERE proje=?) WHERE id=?', f.proje, f.id); return ok(tam(projeAl(f.proje)));
  })],
  ['DELETE', '/proje-sayfa/dosya/:id', yonet(({ p, ok }) => { const f = dosyaAl(p.id); D.calistir('DELETE FROM pj_dosya WHERE id=?', f.id); fs.rmSync(path.join(YER, f.id), { force: true }); return ok(tam(projeAl(f.proje))); })],
  // Sunumu müşteriye WhatsApp'tan gönderir; hattı ve müşteriyi görme yetkisi ilgili bölümlerden sorulur
  ['POST', '/proje-sayfa/dosya/:id/whatsapp', uc(async ({ p, b, u, ok }) => {
    const f = dosyaAl(p.id); if (f.ic) throw new Hata(422, 'Bu dosya yalnız ekip için. Müşteriye gönderilemez.'); let W; try { W = require('./60-whatsapp').wa; } catch { /* kurulu değil */ } if (!W) throw new Hata(503, 'WhatsApp bölümü kurulu değil.');
    const r = await cagir('GET', '/leads/' + encodeURIComponent(b.lead_id), {}, u), tel = (r.code || 200) === 200 && r.data?.contact?.gsm_normalized; if (!tel) throw new Hata(422, 'Telefonu kayıtlı bir müşteri seçin.');
    const v = await fs.promises.readFile(path.join(YER, f.id)).catch(() => { throw new Hata(404, 'Dosya sunucuda bulunamadı.'); }), resim = f.mime !== 'application/pdf', not = metin(b.metin, 1024);
    try { await W.gonder({ hat: String(b.hat || ''), tel }, u, { tur: resim ? 'resim' : 'belge', metin: not, medya: { mime: f.mime, ad: f.ad, boy: f.boy }, yol: 'sendMedia', govde: { mediatype: resim ? 'image' : 'document', mimetype: f.mime, caption: not, media: v.toString('base64'), fileName: f.ad } }); } catch (e) { if (e.kod) throw new Hata(e.kod, e.message); throw e; }
    return ok({ ok: true });
  })],
  ['GET', '/proje-sayfa/:id', uc(({ p, u, ok }) => ok({ yonetici: yonetici(u), durumlar: DURUM, ...tam(projeAl(p.id)) }))],
  ['PUT', '/proje-sayfa/:id', yonet(({ p, b, ok }) => {
    const pr = projeAl(p.id), v = Object.fromEntries(ALAN.map(([k, , en]) => [k, metin(b[k], en)])); if (v.durum && !DURUM.includes(v.durum)) throw new Hata(422, 'Durum geçerli değil.');
    v.wa = v.wa.replace(/\D/g, '').replace(/^0(?=5\d{9}$)/, '90').replace(/^(?=5\d{9}$)/, '90'); D.calistir('INSERT INTO pj_bilgi (proje, veri, guncel) VALUES (?,?,?) ON CONFLICT(proje) DO UPDATE SET veri=excluded.veri, guncel=excluded.guncel', String(pr.id), JSON.stringify(v), D.iso()); return ok(tam(pr));
  })],
  ['POST', '/proje-sayfa/:id/yukle', yonet(({ p, b, u, ok }) => {
    const pr = projeAl(p.id), foto = b.tur === 'foto'; if (dosyalar(pr.id).length >= 80) throw new Hata(422, 'Bir projeye en çok 80 dosya eklenebilir.'); const y = parca(b, u, String(pr.id)); if (!y) return ok({ kimlik: b.kimlik });
    const bas = Buffer.alloc(8), fd = fs.openSync(y.yol, 'r'); fs.readSync(fd, bas, 0, 8, 0); fs.closeSync(fd); const t = IMZA.find(([, i]) => i.every((x, n) => bas[n] === x));
    if (!t || (foto && t[2] === 'pdf')) { at(b.kimlik); throw new Hata(422, foto ? 'JPG ya da PNG fotoğraf yükleyin.' : 'PDF, JPG ya da PNG dosyası yükleyin.'); }
    const id = D.uuid(), ad = (metin(b.ad, 120).replace(/[\\/\u0000-\u001f"<>|:*?]/g, ' ').replace(/\.[^.]*$/, '').trim() || 'dosya') + '.' + t[2]; fs.renameSync(y.yol, path.join(YER, id)); at(b.kimlik);
    D.calistir('INSERT INTO pj_dosya (id, proje, tur, ad, mime, boy, ic, sira, olustu) VALUES (?,?,?,?,?,?,?,(SELECT COALESCE(MAX(sira),0)+1 FROM pj_dosya WHERE proje=?),?)', id, String(pr.id), foto ? 'foto' : 'belge', ad, t[0], y.boy, Number(!foto && b.ic === true), String(pr.id), D.iso()); return ok(tam(pr));
  })],
];
module.exports.tanitim = tanitim;
module.exports.bilgi = bilgi;
