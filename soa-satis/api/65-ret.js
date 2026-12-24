// İletişim reddi: müşteri satış amaçlı aranmak ve mesaj almak istemediğinde işaretlenir.
// İşaretli müşteriye otomasyonlar satış mesajı göndermez, arama görevi açmaz, dağıtım ve havuz onu yeniden vermez.
// Ödeme ve randevu gibi hizmet bildirimleri bu işaretten etkilenmez. İşaret, biri kaldırana kadar geçerlidir.
'use strict';
const D = require('../db');
const { Hata, uc, cagir, metin } = require('./63-sozlesme').ortak;
D.db.exec('CREATE TABLE IF NOT EXISTS ot_ret (lead_id TEXT PRIMARY KEY, kim TEXT NOT NULL, kimAd TEXT NOT NULL DEFAULT \'\', neden TEXT NOT NULL DEFAULT \'\', zaman INTEGER NOT NULL)');
const retMi = lead => !!(lead && D.bir('SELECT 1 FROM ot_ret WHERE lead_id=?', String(lead)));
const yaz = lead => { const r = D.bir('SELECT * FROM ot_ret WHERE lead_id=?', String(lead)); return { ret: !!r, neden: r?.neden || '', kim: r?.kimAd || '', zaman: r?.zaman || null }; };
const gorur = async (lead, u) => { const r = await cagir('GET', '/leads/' + encodeURIComponent(lead), {}, u); if ((r.code || 200) !== 200) throw new Hata(r.code || 404, r.data?.error?.message || 'Müşteri bulunamadı.'); return r.data; };
module.exports = [
  ['GET', '/iletisim-ret/:lead', uc(async ({ p, u, ok }) => { await gorur(p.lead, u); return ok(yaz(p.lead)); })],
  ['PUT', '/iletisim-ret/:lead', uc(async ({ p, b, u, ok }) => {
    await gorur(p.lead, u); const ad = [u.first_name, u.last_name].filter(Boolean).join(' ');
    if (b.ret) { D.calistir('INSERT INTO ot_ret (lead_id, kim, kimAd, neden, zaman) VALUES (?,?,?,?,?) ON CONFLICT(lead_id) DO UPDATE SET kim=excluded.kim, kimAd=excluded.kimAd, neden=excluded.neden, zaman=excluded.zaman', String(p.lead), String(u.id), ad, metin(b.neden, 300), Date.now());
      // sırada bekleyen satış mesajları ve kural işleri iptal edilir
      try { D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='Müşteri satış iletişimi istemiyor.' WHERE lead_id=? AND durum='bekliyor' AND tur IN ('karsilama','danisman','gelmedi','otomasyon')", String(p.lead)); } catch { /* SMS bölümü kurulu değil */ }
      try { D.calistir("UPDATE ot_is SET durum='atlandi', mesaj='Müşteri satış iletişimi istemiyor.' WHERE lead_id=? AND durum='bekliyor'", String(p.lead)); } catch { /* kurallar kurulu değil */ }
    } else D.calistir('DELETE FROM ot_ret WHERE lead_id=?', String(p.lead));
    try { await cagir('POST', `/leads/${encodeURIComponent(p.lead)}/notes`, { body: b.ret ? `Müşteri satış iletişimi istemiyor olarak işaretlendi${b.neden ? ': ' + metin(b.neden, 300) : '.'}` : 'İletişim reddi işareti kaldırıldı.', note_type: 'manual', visibility: 'shared' }, u); } catch { /* not düşmese de işaret geçerli */ }
    return ok(yaz(p.lead));
  })],
];
module.exports.ret = { retMi, SATIS_SMS: ['karsilama', 'danisman', 'gelmedi', 'otomasyon', 'elle'] };
