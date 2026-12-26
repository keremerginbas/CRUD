// Finans: cari hesap ekstresi (satış bazında), nakit akışı (aylık beklenen ve tahsil edilen), ödeme yöntemine göre tahsilat ve kısmi ödeme.
// Ekstre ve raporlar yalnız okur. Kısmi ödeme, açık bir taksiti "ödenen" ve "kalan" olarak ikiye böler; ödenen kısım dekontla normal onaya gider.
'use strict';
const D = require('../db');
const { Hata, uc, yonetici, cagir, satisBedeli } = require('./63-sozlesme').ortak;
const SAAT = 3600e3, gun = t => new Date(new Date(t).getTime() + 3 * SAAT).toISOString().slice(0, 10), yuvarla = v => Math.round(v * 100) / 100;
const topla = (m, c, v) => { m[c || 'TRY'] = yuvarla((m[c || 'TRY'] || 0) + (Number(v) || 0)); return m; };
const YONTEM = { BANK_TRANSFER: 'Havale / EFT', CASH: 'Nakit', CREDIT_CARD: 'Kredi kartı', CHECK: 'Çek', PROMISSORY_NOTE: 'Senet', OTHER: 'Diğer' };
async function satisAl(id, u) { const r = await cagir('GET', '/sales/' + encodeURIComponent(id), {}, u); if ((r.code || 200) !== 200 || !r.data?.id) throw new Hata(r.code === 403 ? 403 : 404, 'Satış bulunamadı.'); return r.data; }
const odemeler = id => D.hepsi("SELECT veri FROM payments WHERE sale_id=? AND status NOT IN ('VOID','FAILED','REFUNDED')", String(id)).map(r => JSON.parse(r.veri)).sort((a, b) => String(a.due_at || '').localeCompare(String(b.due_at || '')));
function ekstre(s) {
  const bugun = gun(Date.now()), T = { plan: {}, tahsil: {}, kalan: {}, gecikmis: {}, onayda: {} };
  const satir = odemeler(s.id).map((o, i) => {
    const vade = o.due_at ? gun(o.due_at) : '', odendi = o.status === 'CONFIRMED', onayda = o.status === 'PENDING_APPROVAL', gecikti = !odendi && !onayda && vade && vade < bugun, c = o.currency || 'TRY';
    topla(T.plan, c, o.amount); if (odendi) topla(T.tahsil, c, o.amount); else { topla(T.kalan, c, o.amount); if (onayda) topla(T.onayda, c, o.amount); if (gecikti) topla(T.gecikmis, c, o.amount); }
    return { id: o.id, sira: i + 1, vade, tutar: Number(o.amount) || 0, para: c, durum: odendi ? 'odendi' : onayda ? 'onayda' : gecikti ? 'gecikti' : 'bekliyor', gecikme: gecikti ? Math.round((Date.parse(bugun) - Date.parse(vade)) / 864e5) : 0, odeme: o.paid_at ? gun(o.paid_at) : '', yontem: YONTEM[o.method] || '', aciklama: String(o.notes || '').slice(0, 200) };
  });
  const l = D.al('leads', s.lead_id || '-');
  return { satis: { id: s.id, musteri: [s.customer_first_name || l?.contact?.first_name, s.customer_last_name || l?.contact?.last_name].filter(Boolean).join(' '), tel: l?.contact?.gsm_normalized || '', proje: D.al('projects', s.project_id || '-')?.name || '', daire: s.flat_identity_no || '', bedel: satisBedeli(s), para: s.sale_price_currency || 'TRY', tarih: s.created_at ? gun(s.created_at) : '' }, satirlar: satir, toplam: T, tarih: bugun };
}
function nakit() {
  const y = new Date(Date.now() + 3 * SAAT), ayAd = i => new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth() + i, 1)).toISOString().slice(0, 7), bugun = gun(Date.now()), bu = bugun.slice(0, 7);
  const aylar = new Map(); for (let i = -6; i <= 12; i++) aylar.set(ayAd(i), { ay: ayAd(i), beklenen: {}, tahsil: {}, gecikmis: {} });
  const uygun = new Map(), satis = id => { if (!uygun.has(id)) { const s = D.al('sales', id); uygun.set(id, s && (!s.approval_status || s.approval_status === 'APPROVED') && s.payment_status !== 'REFUNDED' ? s : null); } return uygun.get(id); };
  const yontem = {}, proje = {}, eski = { gecikmis: {} }, ileri = { beklenen: {} };
  for (const r of D.hepsi("SELECT veri FROM payments WHERE sale_id IS NOT NULL AND status IN ('PENDING','OVERDUE','CONFIRMED','PENDING_APPROVAL')")) {
    const o = JSON.parse(r.veri), s = satis(o.sale_id); if (!s) continue; const c = o.currency || 'TRY';
    if (o.status === 'CONFIRMED') { const a = o.paid_at ? gun(o.paid_at).slice(0, 7) : ''; if (aylar.has(a)) { topla(aylar.get(a).tahsil, c, o.amount); const k = YONTEM[o.method] || 'Belirtilmemiş'; yontem[k] = yontem[k] || { ad: k, n: 0, tutar: {} }; yontem[k].n++; topla(yontem[k].tutar, c, o.amount); } continue; }
    if (!o.due_at) continue; const v = gun(o.due_at), a = v.slice(0, 7), pk = s.project_id || ''; proje[pk] = proje[pk] || { ad: D.al('projects', pk)?.name || 'Projesiz', kalan: {}, gecikmis: {} }; topla(proje[pk].kalan, c, o.amount);
    if (v < bugun) { topla(proje[pk].gecikmis, c, o.amount); aylar.has(a) ? topla(aylar.get(a).gecikmis, c, o.amount) : topla(eski.gecikmis, c, o.amount); } else aylar.has(a) ? topla(aylar.get(a).beklenen, c, o.amount) : topla(ileri.beklenen, c, o.amount);
  }
  return { buAy: bu, aylar: [...aylar.values()], oncesiGecikmis: eski.gecikmis, sonrasiBeklenen: ileri.beklenen, yontem: Object.values(yontem).sort((a, b) => b.n - a.n), proje: Object.values(proje).sort((a, b) => a.ad.localeCompare(b.ad, 'tr')) };
}
module.exports = [
  ['GET', '/cari/:sale', uc(async ({ p, u, ok }) => ok(ekstre(await satisAl(p.sale, u))))],
  ['GET', '/nakit-akisi', uc(({ u, ok }) => { let sy = false; try { sy = require('./69-takip').arac.satisYon().some(x => x.id === u.id); } catch { /* yok */ } if (!yonetici(u) && !sy) throw new Hata(403, 'Bu raporu yalnız yönetici ve satış yöneticisi görebilir.'); return ok(nakit()); })],
  // Kısmi ödeme: açık taksit ikiye bölünür. Ödenen kısım yeni bir ödeme satırı olur (dekont yüklenip onaya gönderilir); kalan, aynı vadeyle eski satırda durur.
  ['POST', '/odeme-bol/:id', uc(async ({ p, b, u, ok }) => {
    const o = D.al('payments', p.id); if (!o || !o.sale_id) throw new Hata(404, 'Ödeme bulunamadı.'); const s = await satisAl(o.sale_id, u); if (!['PENDING', 'OVERDUE'].includes(o.status)) throw new Hata(422, 'Yalnız bekleyen ya da gecikmiş bir ödeme bölünebilir.');
    const tam = Number(o.amount) || 0, odenen = yuvarla(Number(String(b.odenen ?? '').replace(/\./g, '').replace(',', '.'))); if (!Number.isFinite(odenen) || odenen <= 0) throw new Hata(422, 'Ödenen tutarı yazın.'); if (odenen >= tam) throw new Hata(422, 'Kısmi ödeme, taksit tutarından küçük olmalı. Tamamı ödendiyse ödemeyi normal şekilde onaya gönderin.');
    const kalan = yuvarla(tam - odenen), not = String(o.notes || 'Ödeme').slice(0, 150), r = await cagir('POST', '/payments', { sale_id: s.id, amount: odenen, currency: o.currency || 'TRY', due_at: o.due_at, notes: `${not} (kısmi ödeme)` }, u);
    if ((r.code || 200) >= 300 || !r.data?.id) throw new Hata(502, 'Kısmi ödeme satırı oluşturulamadı: ' + (r.data?.error?.message || r.code));
    D.koy('payments', { ...D.al('payments', o.id), amount: kalan, notes: `${not} (kalan; ${odenen.toLocaleString('tr-TR')} ${o.currency || 'TRY'} kısmi ödendi)`, updated_at: D.iso() });
    return ok({ odenen: { id: r.data.id, tutar: odenen }, kalan: { id: o.id, tutar: kalan }, ekstre: ekstre(s) });
  })],
];
module.exports.ekstre = ekstre; module.exports.nakit = nakit;
