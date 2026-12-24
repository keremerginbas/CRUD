// Vadesi geçmiş alacaklar: onaylı satışlarda vadesi geçtiği halde ödenmemiş taksitler, satış dosyası başına toplanır.
// Yalnız okur. Yönetici hepsini, ekip kendi satışlarını görür.
'use strict';
const D = require('../db');
const { uc, yonetici } = require('./63-sozlesme').ortak;
const gun = t => new Date(new Date(t).getTime() + 3 * 3600e3).toISOString().slice(0, 10);
function gecikenler(u) {
  const bugun = gun(Date.now()), m = new Map();
  for (const r of D.hepsi("SELECT veri FROM payments WHERE status IN ('PENDING','OVERDUE') AND sale_id IS NOT NULL AND due_at < ? ORDER BY due_at", new Date(Date.now() + 864e5).toISOString())) {
    const o = JSON.parse(r.veri); if (!o.due_at || gun(o.due_at) >= bugun) continue; let x = m.get(o.sale_id);
    if (x === undefined) { const s = D.al('sales', o.sale_id), gorur = s && (yonetici(u) || s.salesperson_user_id === u.id || s.created_by_id === u.id); x = !gorur || (s.approval_status && s.approval_status !== 'APPROVED') || s.payment_status === 'REFUNDED' ? null : { s, adet: 0, tutar: 0, ilk: o.due_at, para: o.currency || s.sale_price_currency || 'TRY' }; m.set(o.sale_id, x); }
    if (x) { x.adet++; x.tutar += Number(o.amount) || 0; }
  }
  return [...m.values()].filter(Boolean).map(({ s, ...x }) => { const l = D.al('leads', s.lead_id), k = D.al('users', s.salesperson_user_id || '-'); return { ...x, tutar: Math.round(x.tutar * 100) / 100, sale_id: s.id, lead_id: s.lead_id, musteri: [s.customer_first_name || l?.contact?.first_name, s.customer_last_name || l?.contact?.last_name].filter(Boolean).join(' ') || 'Adsız', tel: l?.contact?.gsm_normalized || '', proje: D.al('projects', s.project_id || '-')?.name || '', daire: s.flat_identity_no || s.pending_flat_assignment_label || '', satisci: [s.salesperson_first_name || k?.first_name, s.salesperson_last_name || k?.last_name].filter(Boolean).join(' '), gun: Math.round((Date.parse(bugun) - Date.parse(gun(x.ilk))) / 864e5) }; }).sort((a, b) => b.gun - a.gun);
}
const KADEME = [[1, 3], [4, 7], [8, 15], [16, 30], [31, 60], [61, 90], [91, Infinity]];
/** Alacak yaşlandırma: her ödeme kendi gecikme gününe göre kademeye girer */
function yaslandirma(u) {
  const bugun = gun(Date.now()), k = KADEME.map(([a, b]) => ({ ad: b === Infinity ? '90 gün üzeri' : `${a}–${b} gün`, musteri: new Set(), odeme: 0, tutar: {} }));
  for (const r of D.hepsi("SELECT veri FROM payments WHERE status IN ('PENDING','OVERDUE') AND sale_id IS NOT NULL AND due_at < ?", new Date(Date.now() + 864e5).toISOString())) {
    const o = JSON.parse(r.veri); if (!o.due_at || gun(o.due_at) >= bugun) continue; const s = D.al('sales', o.sale_id); if (!s || !(yonetici(u) || s.salesperson_user_id === u.id || s.created_by_id === u.id) || (s.approval_status && s.approval_status !== 'APPROVED') || s.payment_status === 'REFUNDED') continue;
    const g = Math.round((Date.parse(bugun) - Date.parse(gun(o.due_at))) / 864e5), i = KADEME.findIndex(([a, b]) => g >= a && g <= b); if (i < 0) continue; const c = o.currency || 'TRY'; k[i].musteri.add(s.lead_id); k[i].odeme++; k[i].tutar[c] = Math.round(((k[i].tutar[c] || 0) + (Number(o.amount) || 0)) * 100) / 100;
  }
  return k.map(x => ({ ad: x.ad, musteri: x.musteri.size, odeme: x.odeme, tutar: x.tutar }));
}
module.exports = [['GET', '/satis-geciken', uc(({ u, ok }) => ok({ items: gecikenler(u), kademeler: yaslandirma(u) }))]];
module.exports.gecikenler = gecikenler;
