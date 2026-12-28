// Yönetici raporu: seçilen tarih aralığında müşteri ve satış performansı, finansal durum ve stok.
// Yalnız okur. Yöneticiler ve satış yöneticisi görür. Günlük özet de aynı hesabı kullanır.
'use strict';
const D = require('../db');
const { Hata, yonetici, cagir, satisBedeli } = require('./63-sozlesme').ortak;
const SAAT = 3600e3, GUN = 864e5;
const gun = t => new Date(new Date(t).getTime() + 3 * SAAT).toISOString().slice(0, 10), bas = g => Date.parse(g + 'T00:00:00Z') - 3 * SAAT;
const isim = u => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : ''), say = (q, ...p) => D.bir(q, ...p).n, yuvarla = v => Math.round(v * 100) / 100;
const topla = (m, c, v) => { m[c || 'TRY'] = yuvarla((m[c || 'TRY'] || 0) + (Number(v) || 0)); return m; };
function rapor(g1, g2, kaynakAd = new Map()) {
  const b = new Date(bas(g1)).toISOString(), s = new Date(bas(g2) + GUN).toISOString(), bugun = gun(Date.now()), kisi = new Map(D.hepsi('SELECT veri FROM users').map(r => { const u = JSON.parse(r.veri); return [u.id, u]; })), proje = new Map(D.hepsi('SELECT veri FROM projects').map(r => { const p = JSON.parse(r.veri); return [p.id, p.name]; }));
  // ---- müşteri ve satış ----
  const yeniL = D.hepsi('SELECT id, sales_user, project_id, source_id, created_at FROM leads WHERE created_at>=? AND created_at<?', b, s), grup = (l, f, ad) => Object.entries(l.reduce((m, x) => { const k = f(x) || ''; m[k] = (m[k] || 0) + 1; return m; }, {})).map(([k, n]) => ({ ad: ad(k) || 'Belirtilmemiş', n })).sort((x, y) => y.n - x.n);
  const aranan = say("SELECT COUNT(DISTINCT lead_id) n FROM events WHERE event_type LIKE 'CALL%' AND created_at>=? AND created_at<?", b, s), ulasilamayan = say("SELECT COUNT(DISTINCT lead_id) n FROM events WHERE event_type='CALL_NOT_REACHED' AND created_at>=? AND created_at<?", b, s);
  let aranmayan = 0, sureTop = 0, sureSay = 0; const ilk = D.db.prepare("SELECT MIN(created_at) t FROM events WHERE lead_id=? AND event_type LIKE 'CALL%'");
  for (const l of yeniL.slice(0, 5000)) { const t = ilk.get(l.id)?.t; if (!t) { aranmayan++; continue; } const f = (Date.parse(t) - Date.parse(l.created_at)) / 60e3; if (f >= 0 && f < 7 * 24 * 60) { sureTop += f; sureSay++; } }
  const rnd = D.hepsi("SELECT status, json_extract(veri,'$.created_at') c, scheduled_at FROM appointments WHERE (json_extract(veri,'$.created_at')>=? AND json_extract(veri,'$.created_at')<?) OR (scheduled_at>=? AND scheduled_at<?)", b, s, b, s), ic = t => t >= b && t < s;
  const satislar = D.hepsi('SELECT veri FROM sales WHERE created_at>=? AND created_at<?', b, s).map(r => JSON.parse(r.veri)), onayli = satislar.filter(x => (!x.approval_status || x.approval_status === 'APPROVED') && x.stage !== 'OPTIONED' && x.payment_status !== 'REFUNDED');
  const ciro = onayli.reduce((m, x) => topla(m, x.sale_price_currency, satisBedeli(x)), {}), dS = {}; for (const x of onayli) { const k = x.salesperson_user_id || ''; dS[k] = dS[k] || { ad: isim(kisi.get(k)) || 'Atanmamış', n: 0, ciro: {} }; dS[k].n++; topla(dS[k].ciro, x.sale_price_currency, satisBedeli(x)); }
  const musteri = { yeni: yeniL.length, kaynak: grup(yeniL, x => x.source_id, k => kaynakAd.get(k) || k), proje: grup(yeniL, x => x.project_id, k => proje.get(k)), dagitim: grup(yeniL, x => x.sales_user, k => isim(kisi.get(k)) || (k ? '' : 'Dağıtılmadı')), aranan, aranmayan, ulasilamayan, ilkAramaDk: sureSay ? Math.round(sureTop / sureSay) : null,
    randevuAcilan: rnd.filter(r => r.c && ic(r.c)).length, randevuGerceklesen: rnd.filter(r => r.status === 'ATTENDED' && ic(r.scheduled_at)).length, gelmeyen: rnd.filter(r => r.status === 'NO_SHOW' && ic(r.scheduled_at)).length,
    rezervasyon: satislar.filter(x => x.stage === 'OPTIONED').length, satis: onayli.length, ciro, danismanSatis: Object.values(dS).sort((x, y) => y.n - x.n), donusum: yeniL.length ? yuvarla(onayli.length / yeniL.length * 100) : null };
  // ---- finans ----
  const od = D.hepsi("SELECT veri FROM payments WHERE sale_id IS NOT NULL AND status IN ('PENDING','OVERDUE','CONFIRMED','PENDING_APPROVAL')").map(r => JSON.parse(r.veri)), gecerli = new Map(), satisUygun = id => { if (!gecerli.has(id)) { const x = D.al('sales', id); gecerli.set(id, !!x && (!x.approval_status || x.approval_status === 'APPROVED') && x.payment_status !== 'REFUNDED'); } return gecerli.get(id); };
  const f = { tahsilat: {}, ayTahsilat: {}, bugunBeklenen: {}, gecikmis: {}, yarin: {}, yedi: {}, otuz: {} }, ay = bugun.slice(0, 7), ileri = n => gun(Date.now() + n * GUN);
  for (const o of od) { if (!satisUygun(o.sale_id)) continue; const c = o.currency, v = o.amount;
    if (o.status === 'CONFIRMED') { const t = o.paid_at ? gun(o.paid_at) : ''; if (t >= g1 && t <= g2) topla(f.tahsilat, c, v); if (t.slice(0, 7) === ay) topla(f.ayTahsilat, c, v); continue; }
    if (o.status === 'PENDING_APPROVAL' || !o.due_at) continue; const vd = gun(o.due_at);
    if (vd < bugun) topla(f.gecikmis, c, v); else { if (vd === bugun) topla(f.bugunBeklenen, c, v); if (vd === ileri(1)) topla(f.yarin, c, v); if (vd <= ileri(7)) topla(f.yedi, c, v); if (vd <= ileri(30)) topla(f.otuz, c, v); } }
  f.onaySatis = say("SELECT COUNT(*) n FROM sales WHERE approval='PENDING'"); f.onayOdeme = say("SELECT COUNT(*) n FROM payments WHERE status='PENDING_APPROVAL'"); f.iptal = satislar.filter(x => x.payment_status === 'REFUNDED' || x.approval_status === 'REJECTED').length;
  // ---- stok ----
  const pj = {}; let liste = {};
  for (const r of D.hepsi("SELECT project_id p, status s, COUNT(*) n, SUM(COALESCE(json_extract(veri,'$.list_price'),0)) d, json_extract(veri,'$.list_price_currency') c FROM units GROUP BY project_id, status, c")) {
    const x = pj[r.p || ''] = pj[r.p || ''] || { ad: proje.get(r.p) || 'Projesiz', toplam: 0, satilan: 0, rezerve: 0, acik: 0 }; x.toplam += r.n; if (/SOLD/i.test(r.s || '')) x.satilan += r.n; else if (/RESERV|OPTION|HOLD/i.test(r.s || '')) x.rezerve += r.n; else if (/^(AVAILABLE|FOR_SALE|OPEN)$/i.test(r.s || '')) { x.acik += r.n; if (r.d) topla(liste, r.c, r.d); } }
  const pl = Object.values(pj).map(x => ({ ...x, yuzde: x.toplam ? yuvarla(x.satilan / x.toplam * 100) : 0 })).sort((x, y) => y.toplam - x.toplam), t = k => pl.reduce((a, x) => a + x[k], 0);
  return { bas: g1, son: g2, musteri, finans: f, stok: { toplam: t('toplam'), satilan: t('satilan'), rezerve: t('rezerve'), acik: t('acik'), projeler: pl, listeDegeri: liste } };
}
const ASAMA = { NEW_LEAD: 'Yeni', CONTACTED: 'Görüşüldü', UNREACHED: 'Ulaşılamadı', APPOINTMENT_SET: 'Randevu', CAME_TO_OFFICE: 'Ofise geldi', OFFER_MADE: 'Teklif', SALE_COMPLETED: 'Satış', LOST: 'Olumsuz' };
/** Tek kişinin ayrıntılı raporu: müşteri, arama, randevu, satış, tahsilat ve görevler */
function kisiRapor(g1, g2, id) {
  const b = new Date(bas(g1)).toISOString(), s = new Date(bas(g2) + GUN).toISOString(), simdi = new Date().toISOString(), k = D.al('users', id); if (!k) return null;
  const yeniL = D.hepsi('SELECT id, created_at FROM leads WHERE sales_user=? AND created_at>=? AND created_at<?', id, b, s), asama = D.hepsi("SELECT COALESCE(journey_stage,'NEW_LEAD') a, COUNT(*) n FROM leads WHERE sales_user=? AND COALESCE(is_active,1)<>0 GROUP BY 1", id).map(r => ({ ad: ASAMA[r.a] || r.a, n: r.n })).sort((x, y) => y.n - x.n);
  const ar = t => say('SELECT COUNT(*) n FROM events WHERE actor=? AND event_type' + t + ' AND created_at>=? AND created_at<?', id, b, s), arama = ar(" LIKE 'CALL%'"), ulasilan = ar("='CALL_REACHED'"), ulasilamayan = ar("='CALL_NOT_REACHED'"), aranan = say("SELECT COUNT(DISTINCT lead_id) n FROM events WHERE actor=? AND event_type LIKE 'CALL%' AND created_at>=? AND created_at<?", id, b, s);
  let aranmayan = 0, sureTop = 0, sureSay = 0; const ilk = D.db.prepare("SELECT MIN(created_at) t FROM events WHERE lead_id=? AND event_type LIKE 'CALL%'"); for (const l of yeniL.slice(0, 3000)) { const t = ilk.get(l.id)?.t; if (!t) { aranmayan++; continue; } const f = (Date.parse(t) - Date.parse(l.created_at)) / 60e3; if (f >= 0 && f < 7 * 24 * 60) { sureTop += f; sureSay++; } }
  const rnd = D.hepsi("SELECT status, json_extract(veri,'$.created_at') c, scheduled_at FROM appointments WHERE user_id=? AND ((json_extract(veri,'$.created_at')>=? AND json_extract(veri,'$.created_at')<?) OR (scheduled_at>=? AND scheduled_at<?))", id, b, s, b, s), ic = t => t >= b && t < s;
  const satislar = D.hepsi("SELECT veri FROM sales WHERE (user_id=? OR (COALESCE(user_id,'')='' AND json_extract(veri,'$.created_by_id')=?)) AND created_at>=? AND created_at<?", id, id, b, s).map(r => JSON.parse(r.veri)), onayli = satislar.filter(x => (!x.approval_status || x.approval_status === 'APPROVED') && x.stage !== 'OPTIONED' && x.payment_status !== 'REFUNDED');
  const tahsil = {}, gecikmis = {}, bugun = gun(Date.now()); for (const r of D.hepsi("SELECT p.veri FROM payments p JOIN sales s ON s.id=p.sale_id WHERE (s.user_id=? OR (COALESCE(s.user_id,'')='' AND json_extract(s.veri,'$.created_by_id')=?)) AND p.status IN ('PENDING','OVERDUE','CONFIRMED')", id, id)) { const o = JSON.parse(r.veri); if (o.status === 'CONFIRMED') { const t = o.paid_at ? gun(o.paid_at) : ''; if (t >= g1 && t <= g2) topla(tahsil, o.currency, o.amount); } else if (o.due_at && gun(o.due_at) < bugun) topla(gecikmis, o.currency, o.amount); }
  return { kisi: { id, ad: isim(k), rol: k.role }, bas: g1, son: g2,
    musteri: { toplam: say('SELECT COUNT(*) n FROM leads WHERE sales_user=? AND COALESCE(is_active,1)<>0', id), yeni: yeniL.length, aranmayan, ilkAramaDk: sureSay ? Math.round(sureTop / sureSay) : null, asama },
    arama: { toplam: arama, aranan, ulasilan, ulasilamayan, oran: arama ? yuvarla(ulasilan / arama * 100) : null },
    randevu: { acilan: rnd.filter(r => r.c && ic(r.c)).length, gerceklesen: rnd.filter(r => r.status === 'ATTENDED' && ic(r.scheduled_at)).length, gelmeyen: rnd.filter(r => r.status === 'NO_SHOW' && ic(r.scheduled_at)).length, bekleyen: say("SELECT COUNT(*) n FROM appointments WHERE user_id=? AND status='PLANNED' AND scheduled_at>=?", id, simdi) },
    satis: { rezervasyon: satislar.filter(x => x.stage === 'OPTIONED').length, adet: onayli.length, ciro: onayli.reduce((m, x) => topla(m, x.sale_price_currency, satisBedeli(x)), {}), onayBekleyen: satislar.filter(x => x.approval_status === 'PENDING').length, donusum: yeniL.length ? yuvarla(onayli.length / yeniL.length * 100) : null, tahsilat: tahsil, gecikmis },
    gorev: { acik: say("SELECT COUNT(*) n FROM todos WHERE user_id=? AND status='OPEN'", id), geciken: say("SELECT COUNT(*) n FROM todos WHERE user_id=? AND status='OPEN' AND due_at<?", id, simdi), tamamlanan: say("SELECT COUNT(*) n FROM todos WHERE user_id=? AND status='DONE' AND json_extract(veri,'$.completed_at')>=? AND json_extract(veri,'$.completed_at')<?", id, b, s) } };
}
const T = /^\d{4}-\d{2}-\d{2}$/;
module.exports = [
  ['GET', '/yonetim-raporu', async ({ q, u, ok, hata }) => { try {
    let sy = false; try { sy = require('./69-takip').arac.satisYon().some(x => x.id === u.id); } catch { /* yok */ } if (!yonetici(u) && !sy) throw new Hata(403, 'Bu raporu yalnız yönetici ve satış yöneticisi görebilir.');
    const bugun = gun(Date.now()), g1 = q.get('bas') || bugun, g2 = q.get('son') || g1; if (!T.test(g1) || !T.test(g2) || g2 < g1 || !Number.isFinite(bas(g1)) || !Number.isFinite(bas(g2))) throw new Hata(422, 'Tarih aralığını doğru seçin.'); if (bas(g2) - bas(g1) > 400 * GUN) throw new Hata(422, 'En çok 400 günlük aralık seçilebilir.');
    const kisi = q.get('kisi'); if (kisi) { const r = kisiRapor(g1, g2, kisi); if (!r) throw new Hata(404, 'Kişi bulunamadı.'); return ok({ kisiRaporu: r }); }
    const k = await cagir('GET', '/settings/lead-sources', {}, u).then(r => (Array.isArray(r.data) ? r.data : r.data?.items) || [], () => []);
    return ok(rapor(g1, g2, new Map(k.map(x => [x.id, x.name]))));
  } catch (e) { if (e instanceof Hata) return hata(e.kod || e.code || 422, e.message); throw e; } }],
];
module.exports.rapor = rapor; module.exports.kisiRapor = kisiRapor;
