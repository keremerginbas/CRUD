// Müşteri kartındaki ödeme planını (taksitler ve ara ödemeler) satış kaydına ödeme olarak bir kez aktarır.
// Ödemeler uygulamanın kendi ucuyla açılır. Satışın açık ödemesi varsa aktarım yapılmaz; borç çoğalmaz.
'use strict';
const D = require('../db');
const { Hata, uc, cagir, metin } = require('./63-sozlesme').ortak;
const suren = new Set(), kurus = v => Math.round(Number(v) * 100);
module.exports = [
  ['POST', '/satis-plan/:sale', uc(async ({ p, b, u, ok }) => {
    const r = await cagir('GET', '/sales/' + encodeURIComponent(p.sale), {}, u); if ((r.code || 200) !== 200) throw new Hata(r.code || 404, r.data?.error?.message || 'Satış bulunamadı.'); const s = r.data;
    if (s.approval_status === 'REJECTED' || s.payment_status === 'REFUNDED') throw new Hata(422, 'Reddedilmiş ya da iade edilmiş satışa plan aktarılamaz.');
    const l = Array.isArray(b.satirlar) ? b.satirlar : []; if (!l.length || l.length > 300) throw new Hata(422, 'Aktarılacak ödeme planı boş ya da çok uzun.');
    const satir = l.map(x => ({ ad: metin(x && x.ad, 80) || 'Ödeme', tarih: String((x && x.tarih) || ''), tutar: kurus(x && x.tutar), pesinat: !!(x && x.pesinat) }));
    if (satir.some(x => !/^\d{4}-\d{2}-\d{2}$/.test(x.tarih) || !(x.tutar > 0))) throw new Hata(422, 'Plandaki her ödemenin tarihi ve tutarı olmalı.');
    const toplam = satir.reduce((t, x) => t + x.tutar, 0), fark = kurus(b.vadeFarki || 0), bedel = kurus(s.sale_price || 0);
    if (bedel && Math.abs(toplam - fark - bedel) > 100) throw new Hata(422, `Planın toplamı satış tutarıyla uyuşmuyor. Satış tutarı ${(bedel / 100).toLocaleString('tr-TR')}, plan ${((toplam - fark) / 100).toLocaleString('tr-TR')}. Önce birini düzeltin.`);
    if (suren.has(s.id)) throw new Hata(409, 'Bu satış için aktarım sürüyor.'); suren.add(s.id);
    try {
      const var_ = D.hepsi('SELECT veri FROM payments WHERE sale_id=?', s.id).map(x => JSON.parse(x.veri)).filter(o => !['VOID', 'FAILED', 'REFUNDED'].includes(o.status)), acik = var_.filter(o => o.status !== 'CONFIRMED'), odenen = var_.filter(o => o.status === 'CONFIRMED').reduce((t, o) => t + kurus(o.amount), 0);
      if (acik.length) throw new Hata(409, 'Bu satışın ödeme takvimi zaten var. Yeniden aktarmak için önce satış sayfasından mevcut planı silin.');
      let ekle = satir; // ödenmiş peşinat yeniden borçlandırılmaz
      if (odenen) { const pes = satir.filter(x => x.pesinat).reduce((t, x) => t + x.tutar, 0); if (Math.abs(pes - odenen) > 100) throw new Hata(409, `Satışta ${(odenen / 100).toLocaleString('tr-TR')} ödenmiş görünüyor; plandaki peşinatla uyuşmuyor. Planı düzeltin.`); ekle = satir.filter(x => !x.pesinat); }
      let n = 0;
      for (const x of ekle) { const e = await cagir('POST', '/payments', { sale_id: s.id, amount: x.tutar / 100, currency: b.para || s.sale_price_currency || 'TRY', due_at: x.tarih, notes: x.ad, paid: false }, u); if ((e.code || 200) >= 300) throw new Hata(502, `${n} ödeme eklendi, kalanı eklenemedi: ${e.data?.error?.message || e.code}. Satış sayfasından kontrol edin.`); n++; }
      return ok({ eklenen: n, pesinatAtlandi: ekle.length !== satir.length, kalan: ekle.reduce((t, x) => t + x.tutar, 0) / 100 });
    } finally { suren.delete(s.id); }
  })],
];
