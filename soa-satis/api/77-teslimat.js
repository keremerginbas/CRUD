// Tapu ve teslimat: satışa bağlı tapu randevusu, teslimat randevusu ve teslim kaydı. Müşteriye SMS 25, 26 ve 27 buradan gider
// (şablonlar Hazır otomasyonlar'da açıksa). Randevu değişir ya da iptal edilirse bekleyen eski mesaj gönderilmez.
'use strict';
const D = require('../db');
const { Hata, uc, cagir, metin } = require('./63-sozlesme').ortak;
D.db.exec(`CREATE TABLE IF NOT EXISTS tt_randevu (id TEXT PRIMARY KEY, sale_id TEXT NOT NULL, lead_id TEXT, tur TEXT NOT NULL, zaman TEXT NOT NULL, durum TEXT NOT NULL DEFAULT 'planli', aciklama TEXT NOT NULL DEFAULT '', kim TEXT NOT NULL DEFAULT '', olustu INTEGER NOT NULL, bitti INTEGER);
  CREATE INDEX IF NOT EXISTS tt_randevu_satis ON tt_randevu (sale_id, zaman);`);
const TUR = { tapu: 'Tapu randevusu', teslimat: 'Teslimat randevusu' }, SMS = { tapu: 'tapu', teslimat: 'teslimat' };
const K = () => require('./67-sms')._kit, isim = u => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : '');
async function satisAl(id, u) { const r = await cagir('GET', '/sales/' + encodeURIComponent(id), {}, u); if ((r.code || 200) !== 200 || !r.data?.id) throw new Hata(r.code === 403 ? 403 : 404, 'Satış bulunamadı.'); return r.data; }
const liste = sale => D.hepsi('SELECT * FROM tt_randevu WHERE sale_id=? ORDER BY zaman DESC', String(sale)).map(r => ({ id: r.id, tur: r.tur, turAd: TUR[r.tur], zaman: r.zaman, durum: r.durum, aciklama: r.aciklama, kim: r.kim, bitti: r.bitti }));
/** Şablon açıksa mesajı sıraya koyar (gönderim saatleri ve iletişim reddi SMS bölümünde denetlenir) */
function smsSirala(tur, anahtar, s, zaman) { try { const k = K(), S = k.sablonlar()[tur]; if (!S?.acik || !k.hazir()) return false; k.sirala(anahtar, tur, k.doldur(S.metin, { s, r: zaman ? { scheduled_at: zaman, lead_id: s.lead_id } : undefined })); return true; } catch { return false; } }
const smsIptal = id => { try { D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='Randevu değişti ya da iptal edildi.' WHERE anahtar LIKE ? AND durum='bekliyor'", `tt:${id}:%`); } catch { /* SMS bölümü yok */ } };
// Tarih ve saat Türkiye saatiyle gelir (2027-01-15, 14:30)
const zamanOku = (g, s) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(g || '') || !/^\d{2}:\d{2}$/.test(s || '')) throw new Hata(422, 'Randevu tarihini ve saatini seçin.'); const t = Date.parse(`${g}T${s}:00+03:00`); if (Number.isNaN(t)) throw new Hata(422, 'Randevu tarihi geçersiz.'); return new Date(t).toISOString(); };
module.exports = [
  ['GET', '/teslimat/:sale', uc(async ({ p, u, ok }) => { const s = await satisAl(p.sale, u); return ok({ items: liste(s.id), turler: TUR }); })],
  ['POST', '/teslimat', uc(async ({ b, u, ok }) => {
    if (!TUR[b.tur]) throw new Hata(422, 'Randevu türünü seçin.'); const s = await satisAl(String(b.sale_id || ''), u); if (s.approval_status && s.approval_status !== 'APPROVED') throw new Hata(422, 'Satış onaylanmadan tapu ya da teslimat randevusu verilemez.');
    const zaman = zamanOku(b.tarih, b.saat); if (Date.parse(zaman) < Date.now() - 60e3) throw new Hata(422, 'Randevu geçmiş bir zamana verilemez.');
    if (D.bir("SELECT 1 FROM tt_randevu WHERE sale_id=? AND tur=? AND durum='planli'", s.id, b.tur)) throw new Hata(422, `Bu satış için planlı bir ${TUR[b.tur].toLocaleLowerCase('tr')} zaten var. Onu değiştirin ya da iptal edin.`);
    const id = D.uuid(); D.calistir('INSERT INTO tt_randevu (id, sale_id, lead_id, tur, zaman, aciklama, kim, olustu) VALUES (?,?,?,?,?,?,?,?)', id, s.id, s.lead_id || null, b.tur, zaman, metin(b.aciklama, 300), isim(u), Date.now());
    const sms = smsSirala(SMS[b.tur], `tt:${id}:${zaman}`, s, zaman); return ok({ items: liste(s.id), sms });
  })],
  ['PATCH', '/teslimat/:id', uc(async ({ p, b, u, ok }) => {
    const r = D.bir('SELECT * FROM tt_randevu WHERE id=?', p.id); if (!r) throw new Hata(404, 'Randevu bulunamadı.'); const s = await satisAl(r.sale_id, u); if (r.durum !== 'planli') throw new Hata(422, 'Yalnız planlı bir randevu değiştirilebilir.');
    let sms = false;
    if (b.durum === 'iptal') { D.calistir("UPDATE tt_randevu SET durum='iptal', bitti=? WHERE id=?", Date.now(), r.id); smsIptal(r.id); }
    else if (b.durum === 'tamam') { D.calistir("UPDATE tt_randevu SET durum='tamam', bitti=? WHERE id=?", Date.now(), r.id); smsIptal(r.id); if (r.tur === 'teslimat') sms = smsSirala('teslimSonrasi', `tt:${r.id}:teslim`, s, null); } // teslim tamamlandı: SMS 27
    else { const zaman = zamanOku(b.tarih, b.saat); if (Date.parse(zaman) < Date.now() - 60e3) throw new Hata(422, 'Randevu geçmiş bir zamana verilemez.'); if (zaman !== r.zaman) { D.calistir('UPDATE tt_randevu SET zaman=?, aciklama=? WHERE id=?', zaman, metin(b.aciklama ?? r.aciklama, 300), r.id); smsIptal(r.id); sms = smsSirala(SMS[r.tur], `tt:${r.id}:${zaman}`, s, zaman); } }
    return ok({ items: liste(s.id), sms });
  })],
];
