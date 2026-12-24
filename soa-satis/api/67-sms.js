// SMS (Netgsm): hesap bağlantısı, satış onayı / ödeme / vade hatırlatma mesajları ve gönderim kaydı.
// Uygulamanın tablolarını yalnız okur. Hesap bilgisi veri klasöründeki sms.json dosyasında durur ve dışarı verilmez.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const D = require('../db');
const { Hata, uc, yonet, metin, KLASOR } = require('./63-sozlesme').ortak;

D.db.exec(`CREATE TABLE IF NOT EXISTS sms_is (id INTEGER PRIMARY KEY AUTOINCREMENT, anahtar TEXT UNIQUE, tur TEXT NOT NULL, lead_id TEXT NOT NULL DEFAULT '', tel TEXT NOT NULL, metin TEXT NOT NULL, durum TEXT NOT NULL, mesaj TEXT NOT NULL DEFAULT '', zaman INTEGER NOT NULL, olustu INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sms_son (k TEXT PRIMARY KEY, d TEXT);`);
const DOSYA = path.join(KLASOR, 'sms.json'), ADRES = process.env.SMS_ADRES || 'https://api.netgsm.com.tr', ARA = Number(process.env.SMS_ARA) || 60e3, TOPLU = 30, EN = 480;
const SABLON = {
  satis: { ad: 'Satış onaylandığında', acik: false, metin: 'Sayın {ad}, {proje} {daire} için satış işleminiz onaylanmıştır. {firma}' },
  odeme: { ad: 'Ödeme onaylandığında', acik: false, metin: 'Sayın {ad}, {tutar} tutarındaki ödemeniz alınmıştır. Teşekkür ederiz. {firma}' },
  hatirlat: { ad: 'Taksit vadesi yaklaşınca', acik: false, gun: 3, metin: 'Sayın {ad}, {tutar} tutarındaki ödemenizin vadesi {tarih}. {firma}' },
};
const HATA = { 20: 'Mesaj metni çok uzun ya da hatalı.', 30: 'Netgsm kullanıcı adı ya da şifresi yanlış, veya bu kullanıcının API izni yok.', 40: 'Mesaj başlığı Netgsm hesabınızda tanımlı değil.', 50: 'Netgsm hesabınız İYS kontrollü gönderime kapalı.', 51: 'Netgsm hesabınızda İYS marka bilgisi yok.', 70: 'Netgsm isteği kabul etmedi (eksik ya da hatalı bilgi).', 80: 'Netgsm gönderim sınırı aşıldı.', 85: 'Aynı numaraya bir dakikada çok fazla mesaj gönderildi.' };

let bellek = null;
const ayar = () => { if (!bellek) { try { bellek = JSON.parse(fs.readFileSync(DOSYA, 'utf8')); } catch { bellek = {}; } } return bellek; };
const yaz = a => { fs.mkdirSync(KLASOR, { recursive: true }); fs.writeFileSync(DOSYA, JSON.stringify(a), { mode: 0o600 }); bellek = a; };
const sablonlar = () => Object.fromEntries(Object.entries(SABLON).map(([k, v]) => [k, { ...v, ...(ayar().sablon?.[k] || {}), ad: v.ad }]));
const hazir = () => !!(ayar().kullanici && ayar().sifre && ayar().baslik);
/** Yalnız Türkiye cep numarası: 905XXXXXXXXX */
const telYap = t => { const d = String(t || '').replace(/\D/g, '').replace(/^00/, '').replace(/^0(?=5\d{9}$)/, '90').replace(/^(?=5\d{9}$)/, '90'); return /^905\d{9}$/.test(d) ? d : ''; };

async function netgsm(yol, govde, a = ayar()) {
  let r, t; try { r = await fetch(ADRES + yol, { method: govde ? 'POST' : 'GET', headers: { authorization: 'Basic ' + Buffer.from(`${a.kullanici}:${a.sifre}`, 'utf8').toString('base64'), ...(govde ? { 'content-type': 'application/json' } : {}) }, body: govde ? JSON.stringify(govde) : undefined, signal: AbortSignal.timeout(15e3) }); t = await r.text(); }
  catch { throw new Hata(502, 'Netgsm’e ulaşılamadı. Biraz sonra yeniden deneyin.'); }
  let j = null; try { j = JSON.parse(t); } catch { /* düz yazı dönebilir */ }
  return { kod: String(j?.code ?? t.trim().split(/\s+/)[0] ?? ''), j, http: r.status };
}
/** Tek mesaj gönderir; kayda da yazar. Hata durumunda Hata fırlatır. */
async function gonder(tel, yazi, { lead = '', tur = 'elle' } = {}) {
  if (!hazir()) throw new Hata(503, 'SMS hesabı bağlı değil.'); const no = telYap(tel), m = metin(yazi, EN), an = Date.now();
  if (!m) throw new Hata(422, 'Mesaj boş.'); if (!no) throw new Hata(422, 'Müşterinin Türkiye cep telefonu kayıtlı değil; SMS gönderilemez.');
  const kayit = (durum, mesaj) => D.calistir('INSERT INTO sms_is (tur, lead_id, tel, metin, durum, mesaj, zaman, olustu) VALUES (?,?,?,?,?,?,?,?)', tur, String(lead || ''), no, m, durum, mesaj, an, an);
  let r; try { r = await netgsm('/sms/rest/v2/send', { msgheader: ayar().baslik, encoding: 'TR', messages: [{ msg: m, no }] }); } catch (e) { kayit('hata', e.message); throw e; }
  if (r.kod !== '00') { const h = HATA[r.kod] || `Netgsm mesajı kabul etmedi (kod ${r.kod || r.http}).`; kayit('hata', h); throw new Hata(502, h); }
  kayit('gitti', ''); return true;
}

// ---- kendiliğinden giden mesajlar ----
const para = (v, c) => `${Number(v || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${{ TRY: 'TL', GBP: 'GBP', USD: 'USD', EUR: 'EUR' }[c || 'TRY'] || c}`;
const gun = t => new Date(new Date(t).getTime() + 3 * 3600e3).toISOString().slice(0, 10), trGun = g => g.split('-').reverse().join('.');
const SIMDI = "SELECT 's:' || id k, COALESCE(approval,'') d FROM sales UNION ALL SELECT 'p:' || id, COALESCE(status,'') FROM payments";
const taban = () => D.islem(() => { D.calistir('DELETE FROM sms_son'); D.db.exec('INSERT INTO sms_son (k, d) ' + SIMDI); });
function doldur(sablon, s, o) {
  const l = s && D.al('leads', s.lead_id), c = l?.contact || {}, ad = [s?.customer_first_name || c.first_name, s?.customer_last_name || c.last_name].filter(Boolean).join(' ').trim();
  const d = { ad, proje: D.al('projects', s?.project_id || '-')?.name || '', daire: s?.flat_identity_no || s?.flat_unit_no || '', tutar: o ? para(o.amount, o.currency) : para(s?.sale_price, s?.sale_price_currency), tarih: o?.due_at ? trGun(gun(o.due_at)) : '', firma: ayar().firma || '' };
  return { lead: l, tel: c.gsm_normalized, yazi: sablon.replace(/\{(\w+)\}/g, (x, k) => (k in d ? d[k] : x)).replace(/[ \t]+([,.!?])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim() };
}
const sirala = (anahtar, tur, x) => { const no = telYap(x.tel), an = Date.now(); D.calistir('INSERT OR IGNORE INTO sms_is (anahtar, tur, lead_id, tel, metin, durum, mesaj, zaman, olustu) VALUES (?,?,?,?,?,?,?,?,?)', anahtar, tur, String(x.lead?.id || ''), no, x.yazi, no ? 'bekliyor' : 'atlandi', no ? '' : 'Müşterinin Türkiye cep telefonu yok.', an, an); };
function tara() {
  if (!hazir()) return; const S = sablonlar();
  const d = D.hepsi(`SELECT x.k, x.d FROM (${SIMDI}) x LEFT JOIN sms_son o ON o.k=x.k WHERE o.d IS NOT x.d`);
  if (d.length) D.islem(() => {
    for (const x of d) D.calistir('INSERT INTO sms_son (k, d) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET d=excluded.d', x.k, x.d);
    for (const [tur, on, deger] of [['satis', 's:', 'APPROVED'], ['odeme', 'p:', 'CONFIRMED']]) {
      const u = d.filter(x => x.k.startsWith(on) && x.d === deger); if (!S[tur].acik || !u.length) continue;
      if (u.length > TOPLU) { D.calistir("INSERT INTO sms_is (tur, tel, metin, durum, mesaj, zaman, olustu) VALUES (?,'','','atlandi',?,?,?)", tur, `${u.length} kayıt aynı anda değişti (toplu işlem). Mesaj gönderilmedi.`, Date.now(), Date.now()); continue; }
      for (const x of u) { const id = x.k.slice(2), o = tur === 'odeme' ? D.al('payments', id) : null, s = D.al('sales', o ? o.sale_id : id); if (!s || (o && s.approval_status && s.approval_status !== 'APPROVED')) continue; sirala(`${tur}:${id}`, tur, doldur(S[tur].metin, s, o)); }
    }
  });
  // Vade hatırlatması: saat 10.00'dan sonra, vadesine tam "gun" gün kalan bekleyen ödemeler
  const h = S.hatirlat, y = new Date(Date.now() + 3 * 3600e3);
  if (h.acik && y.getUTCHours() >= 10) {
    const hedef = new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate() + h.gun)).toISOString().slice(0, 10);
    for (const r of D.hepsi("SELECT veri FROM payments WHERE status='PENDING' AND due_at >= ? AND due_at < ?", new Date(Date.parse(hedef) - 2 * 864e5).toISOString().slice(0, 10), new Date(Date.parse(hedef) + 2 * 864e5).toISOString().slice(0, 10))) {
      const o = JSON.parse(r.veri); if (gun(o.due_at) !== hedef || D.bir('SELECT 1 FROM sms_is WHERE anahtar=?', `hatirlat:${o.id}:${hedef}`)) continue;
      const s = o.sale_id && D.al('sales', o.sale_id); if (!s || (s.approval_status && s.approval_status !== 'APPROVED') || s.payment_status === 'REFUNDED') continue; sirala(`hatirlat:${o.id}:${hedef}`, 'hatirlat', doldur(h.metin, s, o));
    }
  }
}
async function yolla() {
  const s = new Date(Date.now() + 3 * 3600e3).getUTCHours(); if (!process.env.SMS_GECE && (s < 9 || s >= 20)) return; // gece mesaj gitmez, sabahı bekler
  for (const i of D.hepsi("SELECT * FROM sms_is WHERE durum='bekliyor' ORDER BY id LIMIT 20")) {
    D.calistir("UPDATE sms_is SET durum='calisiyor' WHERE id=?", i.id); // yarıda kesilirse iki kez gitmez
    let r; try { r = await netgsm('/sms/rest/v2/send', { msgheader: ayar().baslik, encoding: 'TR', messages: [{ msg: i.metin, no: i.tel }] }); } catch (e) { D.calistir("UPDATE sms_is SET durum='hata', mesaj=?, zaman=? WHERE id=?", e.message, Date.now(), i.id); continue; }
    r.kod === '00' ? D.calistir("UPDATE sms_is SET durum='gitti', zaman=? WHERE id=?", Date.now(), i.id) : D.calistir("UPDATE sms_is SET durum='hata', mesaj=?, zaman=? WHERE id=?", HATA[r.kod] || `Netgsm mesajı kabul etmedi (kod ${r.kod || r.http}).`, Date.now(), i.id);
    if (r.kod === '30') break;
  }
}
let suren = false;
async function tur() { if (suren) return; suren = true; try { tara(); await yolla(); } catch (e) { console.warn('SMS:', e.message); } finally { suren = false; } }
setInterval(tur, ARA).unref();
setInterval(() => D.calistir('DELETE FROM sms_is WHERE olustu<?', Date.now() - 180 * 864e5), 864e5).unref();

const maske = t => (t ? t.slice(0, 5) + '•••' + t.slice(-2) : '');
const yanit = () => { const a = ayar(); return { bagli: hazir(), kullanici: a.kullanici || '', baslik: a.baslik || '', firma: a.firma || '', sablon: sablonlar(), en: EN,
  gecmis: D.hepsi('SELECT * FROM sms_is ORDER BY id DESC LIMIT 60').map(i => { const l = i.lead_id && D.al('leads', i.lead_id); return { id: i.id, tur: i.tur, tel: maske(i.tel), metin: i.metin, durum: i.durum === 'calisiyor' ? 'bekliyor' : i.durum, mesaj: i.mesaj, zaman: i.zaman, lead_id: i.lead_id, musteri: l ? [l.contact?.first_name, l.contact?.last_name].filter(Boolean).join(' ') : '' }; }) }; };

module.exports = [
  ['GET', '/sms', yonet(({ ok }) => ok(yanit()))],
  ['PUT', '/sms/hesap', yonet(async ({ b, ok }) => {
    const e = ayar(), a = { ...e, kullanici: metin(b.kullanici, 40), sifre: String(b.sifre || '') || e.sifre || '', baslik: metin(b.baslik, 35), firma: metin(b.firma, 40) };
    if (!a.kullanici || !a.sifre) throw new Hata(422, 'Netgsm kullanıcı adını ve şifresini yazın.'); if (!a.baslik) throw new Hata(422, 'Mesaj başlığını yazın (Netgsm’de onaylı gönderici adınız).');
    const r = await netgsm('/sms/rest/v2/msgheader', null, a); if (r.kod === '30' || r.http === 401) throw new Hata(422, HATA[30]);
    const l = (Array.isArray(r.j?.msgheaders) ? r.j.msgheaders : Array.isArray(r.j?.msgheader) ? r.j.msgheader : []).map(String);
    if (l.length && !l.includes(a.baslik)) throw new Hata(422, `Bu başlık Netgsm hesabınızda yok. Tanımlı başlıklar: ${l.join(', ')}`);
    const ilk = !hazir(); yaz(a); if (ilk) taban(); return ok(yanit());
  })],
  ['DELETE', '/sms/hesap', yonet(({ ok }) => { const { kullanici, sifre, ...a } = ayar(); yaz(a); D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='SMS hesabı kaldırıldı.' WHERE durum='bekliyor'"); return ok(yanit()); })],
  ['PUT', '/sms/sablon/:tur', yonet(({ p, b, ok }) => {
    if (!SABLON[p.tur]) throw new Hata(404, 'Mesaj türü bulunamadı.'); const e = sablonlar()[p.tur], y = { acik: typeof b.acik === 'boolean' ? b.acik : e.acik, metin: b.metin == null ? e.metin : metin(b.metin, EN) };
    if (!y.metin) throw new Hata(422, 'Mesaj metnini yazın.'); if (y.acik && !hazir()) throw new Hata(422, 'Önce Netgsm hesabını bağlayın.'); if (p.tur === 'hatirlat') y.gun = Math.min(30, Math.max(0, Math.round(Number(b.gun ?? e.gun)) || 0));
    yaz({ ...ayar(), sablon: { ...(ayar().sablon || {}), [p.tur]: y } }); return ok(yanit());
  })],
  ['POST', '/sms/dene', yonet(async ({ b, ok }) => { await gonder(b.tel, `${ayar().firma || 'CRM'} deneme mesajı. SMS bağlantınız çalışıyor.`, { tur: 'deneme' }); return ok(yanit()); })],
];
module.exports.sms = { hazir, gonder, telYap };
module.exports._test = { tur, tara, taban };
