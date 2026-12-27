// İletişim reddi: müşteri satış amaçlı aranmak ve mesaj almak istemediğinde işaretlenir.
// İşaretli müşteriye otomasyonlar satış mesajı göndermez, arama görevi açmaz, dağıtım ve havuz onu yeniden vermez.
// Ödeme ve randevu gibi hizmet bildirimleri bu işaretten etkilenmez. İşaret, biri kaldırana kadar geçerlidir.
'use strict';
const D = require('../db');
const { Hata, uc, cagir, metin } = require('./63-sozlesme').ortak;
D.db.exec('CREATE TABLE IF NOT EXISTS ot_ret (lead_id TEXT PRIMARY KEY, kim TEXT NOT NULL, kimAd TEXT NOT NULL DEFAULT \'\', neden TEXT NOT NULL DEFAULT \'\', zaman INTEGER NOT NULL)');
// Kanal bazlı tercih: müşteri yalnız belirli bir kanaldan pazarlama iletişimi istemeyebilir (arama, SMS, WhatsApp, e-posta)
D.db.exec('CREATE TABLE IF NOT EXISTS ot_kanal (lead_id TEXT NOT NULL, kanal TEXT NOT NULL, kim TEXT NOT NULL DEFAULT \'\', zaman INTEGER NOT NULL, PRIMARY KEY (lead_id, kanal))');
const KANAL = { arama: 'Arama', sms: 'SMS', whatsapp: 'WhatsApp', eposta: 'E-posta' };
const kapali = lead => D.hepsi('SELECT kanal FROM ot_kanal WHERE lead_id=?', String(lead)).map(r => r.kanal);
const kanalKapali = (lead, kanal) => !!(lead && D.bir('SELECT 1 FROM ot_kanal WHERE lead_id=? AND kanal=?', String(lead), kanal));
const retMi = lead => !!(lead && D.bir('SELECT 1 FROM ot_ret WHERE lead_id=?', String(lead)));
const yaz = lead => { const r = D.bir('SELECT * FROM ot_ret WHERE lead_id=?', String(lead)); return { ret: !!r, neden: r?.neden || '', kim: r?.kimAd || '', zaman: r?.zaman || null, kapali: kapali(lead), kanallar: KANAL }; };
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
  ['PUT', '/iletisim-tercih/:lead', uc(async ({ p, b, u, ok }) => {
    await gorur(p.lead, u); const ad = [u.first_name, u.last_name].filter(Boolean).join(' '), yeni = [...new Set((Array.isArray(b.kapali) ? b.kapali : []).map(String))].filter(k => KANAL[k]), eski = kapali(p.lead);
    D.islem(() => { D.calistir('DELETE FROM ot_kanal WHERE lead_id=?', String(p.lead)); for (const k of yeni) D.calistir('INSERT INTO ot_kanal (lead_id, kanal, kim, zaman) VALUES (?,?,?,?)', String(p.lead), k, ad, Date.now()); });
    if (yeni.includes('sms')) try { D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='Müşteri SMS ile pazarlama iletişimi istemiyor.' WHERE lead_id=? AND durum='bekliyor' AND tur IN ('karsilama','danisman','gelmedi','otomasyon')", String(p.lead)); } catch { /* SMS bölümü kurulu değil */ }
    if ([...yeni].sort().join() !== [...eski].sort().join()) try { await cagir('POST', `/leads/${encodeURIComponent(p.lead)}/notes`, { body: yeni.length ? `İletişim tercihi güncellendi. Pazarlama amaçlı kapalı kanallar: ${yeni.map(k => KANAL[k]).join(', ')}.` : 'İletişim tercihi güncellendi: tüm kanallar açık.', note_type: 'manual', visibility: 'shared' }, u); } catch { /* not düşmese de tercih geçerli */ }
    return ok(yaz(p.lead));
  })],
];
module.exports.ret = { kanalKapali, retMi, SATIS_SMS: ['karsilama', 'danisman', 'gelmedi', 'otomasyon', 'elle'] };
