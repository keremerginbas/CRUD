// Teklif akışı: kartta verilen teklif Sözleşmeler sayfasına düşer; "Sözleşmeye geç" ile seçilen her daire için uygulamanın kendi satış kaydı açılır
// (yönetici onayı, envanter durumu ve ödemeler oradan yürür). Sözleşme ve tapu/koçan dosyaları satışa bağlanır.
// Teklif, satış ve belgeler uygulamanın uçlarıyla yazılır; burada yalnız aralarındaki bağ tutulur.
'use strict';
const D = require('../db');
const IC = Symbol('teklif-akis');
const cagir = (m, yol, u, b, q) => { const g = b || {}; g[IC] = true; return require('../api').handle(m, yol, new URLSearchParams(q || {}), g, u); };
const tamamMi = r => (r.code || 200) < 300, mesaj = (r, yedek) => (r.data && r.data.error && r.data.error.message) || yedek;
const dizi = v => (Array.isArray(v) ? v : Array.isArray(v && v.items) ? v.items : []);
const dene = fn => { try { return fn(); } catch { return null; } };
const isim = x => (x ? [x.first_name, x.last_name].filter(Boolean).join(' ').trim() : '');
const yonetici = u => ['OWNER', 'ADMIN'].includes(u && u.role);
class Hata extends Error { constructor(kod, m) { super(m); this.kod = kod; } }
const uc = fn => async c => { try { return await fn(c); } catch (e) { if (!(e instanceof Hata)) throw e; return c.hata(e.kod, e.message); } };
D.db.exec(`CREATE TABLE IF NOT EXISTS dz_teklif (id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, daireler TEXT NOT NULL DEFAULT '[]', satislar TEXT NOT NULL DEFAULT '{}', zaman TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS dz_teklif_lead ON dz_teklif(lead_id);
  CREATE TABLE IF NOT EXISTS dz_belge (id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, sale_id TEXT NOT NULL, tur TEXT NOT NULL, ad TEXT NOT NULL, dosya_tur TEXT NOT NULL, onizleme TEXT NOT NULL DEFAULT '', kim TEXT NOT NULL, zaman TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS dz_belge_satis ON dz_belge(sale_id);`);

async function leadAl(id, u) { const r = await cagir('GET', '/leads/' + encodeURIComponent(id), u); if (!tamamMi(r) || !r.data) throw new Hata(404, 'Müşteri bulunamadı.'); return r.data; }
async function satisAl(id, u) { const r = await cagir('GET', '/sales/' + encodeURIComponent(id), u); if (!tamamMi(r) || !r.data || !r.data.id) throw new Hata(404, 'Satış bulunamadı.'); return r.data; }
const bag = id => { const r = D.bir('SELECT * FROM dz_teklif WHERE id=?', String(id)); return r ? { ...r, daireler: JSON.parse(r.daireler), satislar: JSON.parse(r.satislar) } : null; };
const bagYaz = b => D.calistir('INSERT INTO dz_teklif (id, lead_id, daireler, satislar, zaman) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET daireler=excluded.daireler, satislar=excluded.satislar', b.id, b.lead_id, JSON.stringify(b.daireler), JSON.stringify(b.satislar), b.zaman || D.iso());
const daireAdi = f => (!f ? '' : f.identity_no ? f.identity_no + (f.unit_no && !String(f.identity_no).includes(f.unit_no) ? ' / ' + f.unit_no : '') : [f.block, f.unit_no].filter(Boolean).join(' ') || f.name || 'Daire');
const olu = s => !s || s.approval_status === 'REJECTED' || s.payment_status === 'REFUNDED' || s.stage === 'CANCELLED';
const onay = s => (s.payment_status === 'REFUNDED' || s.stage === 'CANCELLED' ? 'iptal' : s.approval_status === 'PENDING' ? 'onayda' : s.approval_status === 'REJECTED' ? 'red' : 'onayli');
const belgeler = sale => D.hepsi('SELECT * FROM dz_belge WHERE sale_id=? ORDER BY zaman', String(sale)).filter(b => { const d = dene(() => D.al('documents', b.id)); return !d || d.is_active !== false; }).map(b => ({ id: b.id, tur: b.tur, ad: b.ad, dosyaTur: b.dosya_tur, onizleme: b.onizleme, kim: b.kim, zaman: b.zaman }));
const uretilen = sale => dene(() => D.hepsi('SELECT id, no, surum, zaman FROM sz_belge WHERE sale_id=? ORDER BY surum DESC', String(sale))) || [];
function satisYaz(s) {
  const f = s.flat_id ? dene(() => D.al('units', s.flat_id)) : null, l = dene(() => D.al('leads', s.lead_id)), b = belgeler(s.id);
  return { id: s.id, lead_id: s.lead_id, flat_id: s.flat_id || null, daire: daireAdi(f) || s.flat_identity_no || s.pending_flat_assignment_label || 'Daire atanmadı', proje: s.project_id || (f && f.project_id) || null, musteri: isim(l && l.contact) || [s.customer_first_name, s.customer_last_name].filter(Boolean).join(' ') || 'Adsız müşteri',
    tutar: Number(s.sale_price) || 0, para: s.sale_price_currency || 'TRY', onay: onay(s), not: s.decision_note || '', asama: s.stage || '', olustu: s.created_at, uretilen: uretilen(s.id), sozlesme: b.filter(x => x.tur === 'sozlesme'), tapu: b.filter(x => x.tur === 'tapu') };
}
const adimBul = (t, l) => { const c = l.filter(s => !['iptal', 'red'].includes(s.onay)); if (!c.length) return ['REJECTED', 'WITHDRAWN'].includes(t.durum) ? 'kapandi' : 'teklif'; return c.some(s => s.onay === 'onayda') ? 'onay' : c.some(s => !s.sozlesme.length && !s.uretilen.length) ? 'sozlesme' : c.some(s => !s.tapu.length) ? 'tapu' : 'tamam'; };
function teklifYaz(o, l) {
  const b = bag(o.id) || { daireler: [], satislar: {} }, satislar = Object.values(b.satislar).map(id => dene(() => D.al('sales', id))).filter(Boolean).map(satisYaz);
  const t = { id: o.id, lead_id: l.id, musteri: isim(l.contact) || 'Adsız müşteri', proje: o.project_id || l.project_id || null, daire: o.unit_label || '', tutar: Number(o.offer_price) || 0, liste: Number(o.list_price) || 0, para: o.currency || 'TRY', pesinat: Number(o.down_payment) || 0, taksit: Number(o.installment_count) || 0, durum: o.status || 'SENT', gecerli: o.valid_until || null, olustu: o.created_at, kim: isim(o.created_by) || isim(dene(() => D.al('users', o.created_by_id || '-'))),
    daireler: b.daireler.map(id => dene(() => D.al('units', id))).filter(Boolean).map(f => ({ id: f.id, ad: daireAdi(f), proje: f.project_id, liste: Number(f.list_price) || 0, para: f.list_price_currency || 'TRY' })), satislar };
  return { ...t, adim: adimBul(t, satislar) };
}
const teklifleri = async (l, u) => { const r = await cagir('GET', `/leads/${encodeURIComponent(l.id)}/offers`, u); return tamamMi(r) ? dizi(r.data) : []; };
async function teklifAl(lead, id, u) { const o = (await teklifleri(lead, u)).find(x => String(x.id) === String(id)); if (!o) throw new Hata(404, 'Teklif bulunamadı.'); return o; }
/** Müşterinin teklifleri ve hiçbir teklife bağlı olmayan satışları */
async function musteri(id, u) {
  const l = await leadAl(id, u), t = (await teklifleri(l, u)).map(o => teklifYaz(o, l)).sort((a, b) => (a.olustu < b.olustu ? 1 : -1)), bagli = new Set(t.flatMap(x => x.satislar.map(s => s.id))), r = await cagir('GET', '/sales', u, null, { lead_id: l.id, limit: '100' });
  return { yonetici: yonetici(u), items: t, satislar: tamamMi(r) ? dizi(r.data).filter(s => s.lead_id === l.id && !bagli.has(s.id)).map(satisYaz) : [] };
}
const ENCOK = 500;
/** Teklifi olan müşteriler: bizim bağ kayıtlarımız, uygulamanın teklif olayları ve teklif aşamasındakiler */
function teklifliler() {
  const l = new Map(), ekle = (rows) => { for (const r of rows || []) if (r.lead_id && (l.get(r.lead_id) || '') < (r.z || '')) l.set(r.lead_id, r.z || ''); };
  ekle(dene(() => D.hepsi('SELECT lead_id, MAX(zaman) z FROM dz_teklif GROUP BY lead_id'))); ekle(dene(() => D.hepsi("SELECT lead_id, MAX(created_at) z FROM events WHERE event_type LIKE '%OFFER%' GROUP BY lead_id"))); ekle(dene(() => D.hepsi("SELECT id lead_id, json_extract(veri,'$.updated_at') z FROM leads WHERE pipeline_stage='OFFER_MADE'")));
  ekle(dene(() => D.hepsi("SELECT lead_id, '' z FROM lead_ek WHERE tur LIKE '%offer%'"))); ekle(dene(() => D.hepsi('SELECT lead_id, MAX(created_at) z FROM offers GROUP BY lead_id'))); // kaydın tutulduğu yer sürüme göre değişebilir
  return [...l].sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(0, ENCOK).map(x => x[0]);
}
const suren = new Set();
async function sozlesmeyeGec(id, b, u) {
  const lead = await leadAl(String(b.lead_id || ''), u), o = await teklifAl(lead, id, u);
  if (o.status === 'PENDING_APPROVAL') throw new Hata(422, 'Teklifin indirimi yönetici onayı bekliyor. Onaylanınca sözleşmeye geçebilirsiniz.');
  if (['REJECTED', 'WITHDRAWN'].includes(o.status)) throw new Hata(422, 'Reddedilmiş ya da geri çekilmiş teklifle sözleşmeye geçilemez.');
  const satir = (Array.isArray(b.satirlar) ? b.satirlar : []).slice(0, 50).map(x => ({ flat: D.al('units', String((x && x.flat_id) || '-')), tutar: Math.round(Number(x && x.tutar) * 100) / 100, plan: x && x.plan }));
  if (!satir.length) throw new Hata(422, 'En az bir daire seçin.'); if (satir.some(x => !x.flat)) throw new Hata(422, 'Seçilen dairelerden biri envanterde bulunamadı.'); if (new Set(satir.map(x => x.flat.id)).size !== satir.length) throw new Hata(422, 'Aynı daire iki kez seçilmiş.'); if (satir.some(x => !(x.tutar > 0))) throw new Hata(422, 'Her dairenin satış tutarını yazın.');
  const bitis = String(b.opsiyon || ''); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(bitis)) throw new Hata(422, 'Opsiyon bitişini seçin.');
  if (suren.has(o.id)) throw new Hata(409, 'Bu teklif için işlem sürüyor.'); suren.add(o.id);
  try {
    const g = bag(o.id) || { id: o.id, lead_id: lead.id, daireler: [], satislar: {}, zaman: o.created_at }, hatalar = [], uyarilar = []; let acilan = 0;
    const var_ = dizi((await cagir('GET', '/sales', u, null, { lead_id: lead.id, limit: '100' })).data).filter(s => s.lead_id === lead.id && !olu(s));
    for (const x of satir) {
      const f = x.flat, ad = daireAdi(f), eski = g.satislar[f.id] && dene(() => D.al('sales', g.satislar[f.id])); if (eski && !olu(eski)) continue;
      const baska = D.hepsi("SELECT veri FROM sales WHERE json_extract(veri,'$.flat_id')=?", f.id).map(r => JSON.parse(r.veri)).find(s => s.lead_id !== lead.id && !olu(s) && s.is_active !== false); if (baska || /^SOLD/.test(f.status || '')) { hatalar.push(`${ad}: daire başka bir müşteriye bağlı ya da satılmış.`); continue; }
      const hazir = var_.find(s => s.flat_id === f.id); let s = hazir; // daire bu müşteriye daha önce bağlanmışsa ikinci satış açılmaz
      if (!s) {
        const r = await cagir('POST', '/sales', u, { lead_id: lead.id, flat_id: f.id, kind: f.kind === 'LAND' ? 'LAND' : 'FLAT', stage: 'OPTIONED', hold_expires_at: bitis, salesperson_user_id: lead.sales_assigned_user_id || u.id, facade_type: null, payment_status: null, title_deed: 'PENDING', sale_price: x.tutar, sale_price_currency: o.currency || 'TRY', deposit_amount: null, deposit_currency: o.currency || 'TRY', note: 'Tekliften açıldı' });
        if (!tamamMi(r) || !(r.data && r.data.id)) { hatalar.push(`${ad}: ${mesaj(r, 'satış kaydı açılamadı.')}`); continue; } s = r.data; acilan++;
      } else uyarilar.push(`${ad} bu müşteriye zaten bağlıydı; var olan satış kaydı kullanıldı.`);
      g.satislar[f.id] = s.id; if (!g.daireler.includes(f.id)) g.daireler.push(f.id); bagYaz(g);
      if (!hazir && x.plan && Array.isArray(x.plan.satirlar) && x.plan.satirlar.length) { const r = await cagir('POST', '/satis-plan/' + encodeURIComponent(s.id), u, { para: o.currency || 'TRY', vadeFarki: Number(x.plan.vadeFarki) || 0, satirlar: x.plan.satirlar }); if (!tamamMi(r)) uyarilar.push(`${ad}: ödeme takvimi yazılamadı. ${mesaj(r, '')}`); }
    }
    if (Object.keys(g.satislar).length && o.status === 'SENT') { const r = await cagir('POST', `/leads/${encodeURIComponent(lead.id)}/offers/${encodeURIComponent(o.id)}/status`, u, { status: 'ACCEPTED' }); if (!tamamMi(r)) uyarilar.push('Teklif “kabul edildi” olarak işaretlenemedi.'); }
    if (!acilan && hatalar.length) throw new Hata(422, hatalar.join(' ')); return { acilan, hatalar, uyarilar, ...(await musteri(lead.id, u)) };
  } finally { suren.delete(o.id); }
}
// Onaylı satışın sözleşmesi yüklenince satış ve daire "Sözleşme yapıldı" olur (kapora ya da opsiyon aşamasındaysa)
async function asamaIlerlet(id, u) {
  const s = await satisAl(id, u); if (onay(s) !== 'onayli' || !['OPTIONED', 'DEPOSIT_TAKEN'].includes(s.stage) || !D.bir("SELECT 1 FROM dz_belge WHERE sale_id=? AND tur='sozlesme'", s.id)) return '';
  const sa = v => (v == null || v === '' ? null : Number(v)), yer = t => (t ? new Date(new Date(t).getTime() + 3 * 3600e3).toISOString() : ''), gun = t => yer(t).slice(0, 10) || null;
  const r = await cagir('PATCH', '/sales/' + encodeURIComponent(s.id), u, { salesperson_user_id: s.salesperson_user_id || null, facade_type: s.facade_type || null, hold_expires_at: yer(s.hold_expires_at).slice(0, 16) || null, stage: 'CONTRACT_SIGNED', payment_status: s.payment_status || null, title_deed: s.title_deed_status === 'DONE' ? 'DONE:' + (s.title_deed_type || '') : s.title_deed_status || 'PENDING',
    sale_price: sa(s.sale_price), sale_price_currency: s.sale_price_currency || 'TRY', deposit_amount: sa(s.deposit_amount), deposit_currency: s.deposit_currency || 'TRY', notes: s.notes || null, optioned_at: gun(s.optioned_at), deposit_at: gun(s.deposit_at), contract_at: gun(s.contract_at) || gun(D.iso()), sold_at: gun(s.sold_at) });
  return tamamMi(r) ? '' : `Dosya yüklendi, fakat satış “Sözleşme yapıldı” aşamasına alınamadı: ${mesaj(r, 'yetkiniz olmayabilir.')}`;
}
const TUR = { sozlesme: { ad: 'Sözleşme', izin: ['pdf', 'jpg', 'png', 'webp', 'docx'] }, tapu: { ad: 'Tapu / koçan', izin: ['pdf', 'jpg', 'png', 'webp'] } };
const icerik = b => (b.subarray(0, 4).toString('latin1') === '%PDF' ? 'pdf' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.subarray(1, 4).toString('latin1') === 'PNG' ? 'png' : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : b[0] === 0x50 && b[1] === 0x4b ? 'docx' : '');
const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

module.exports = [
  // Teklif uygulamanın kendi ucunda kaydedilir; seçilen daireler ayrıca saklanır
  ['POST', '/leads/:id/offers', async ({ p, b, u }) => {
    if (!b || b[IC] || !Array.isArray(b.daireler)) return undefined; const { daireler, ...kalan } = b, r = await cagir('POST', `/leads/${encodeURIComponent(p.id)}/offers`, u, kalan);
    if (tamamMi(r) && r.data && r.data.id) dene(() => bagYaz({ id: String(r.data.id), lead_id: p.id, daireler: [...new Set(daireler.map(String))].slice(0, 50).filter(x => D.al('units', x)), satislar: {} })); return r;
  }],
  ['GET', '/teklif-akis/musteri/:lead', uc(async ({ p, u, ok }) => ok(await musteri(p.lead, u)))],
  ['GET', '/teklif-akis', uc(async ({ u, ok }) => {
    const items = []; for (const id of teklifliler()) { const r = await cagir('GET', '/leads/' + encodeURIComponent(id), u); if (!tamamMi(r) || !r.data || r.data.is_active === false) continue; for (const o of await teklifleri(r.data, u)) items.push(teklifYaz(o, r.data)); }
    return ok({ yonetici: yonetici(u), items: items.sort((a, b) => (a.olustu < b.olustu ? 1 : -1)) });
  })],
  ['POST', '/teklif-akis/:id/sozlesme', uc(async ({ p, b, u, ok }) => ok(await sozlesmeyeGec(p.id, b, u)))],
  ['POST', '/satis-belge/:sale', uc(async ({ p, b, u, ok }) => {
    const t = TUR[b.tur]; if (!t) throw new Hata(422, 'Belge türü geçerli değil.'); const s = await satisAl(p.sale, u); if (olu(s)) throw new Hata(422, 'Reddedilmiş ya da iptal edilmiş satışa belge eklenemez.');
    const ham = Buffer.from(String(b.data_url || '').replace(/^data:[^,]*,/, ''), 'base64'); if (!ham.length) throw new Hata(422, 'Dosya seçin.'); if (ham.length > 15 * 1048576) throw new Hata(422, 'Dosya en çok 15 MB olabilir.');
    const k = icerik(ham); if (!t.izin.includes(k)) throw new Hata(422, b.tur === 'tapu' ? 'Fotoğraf (JPG, PNG) ya da PDF yükleyin.' : 'PDF, Word ya da fotoğraf (JPG, PNG) yükleyin.');
    const ad = (String(b.file_name || '').replace(/[\\/\u0000-\u001f"<>|:*?]/g, ' ').replace(/\.[^.]*$/, '').trim().slice(0, 100) || t.ad.replace('/', '-')) + '.' + k, g = { payment_id: null, file_name: ad, file_type: MIME[k], data_url: `data:${MIME[k]};base64,${ham.toString('base64')}` };
    let r = await cagir('POST', `/sales/${encodeURIComponent(s.id)}/documents`, u, { ...g, doc_type: b.tur }); if (r.code >= 400 && r.code < 500 && r.code !== 403) r = await cagir('POST', `/leads/${encodeURIComponent(s.lead_id)}/documents`, u, { file_name: g.file_name, file_type: g.file_type, data_url: g.data_url, folder_id: null }); // uygulama bu belge türünü tanımazsa müşterinin dosyalarına konur
    if (!tamamMi(r) || !(r.data && r.data.id)) throw new Hata(r.code === 403 ? 403 : 502, mesaj(r, 'Dosya kaydedilemedi.'));
    const on = String(b.onizleme || ''); D.calistir('INSERT INTO dz_belge (id, lead_id, sale_id, tur, ad, dosya_tur, onizleme, kim, zaman) VALUES (?,?,?,?,?,?,?,?,?)', String(r.data.id), s.lead_id, s.id, b.tur, ad, MIME[k], /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(on) && on.length < 120000 ? on : '', isim(u), D.iso());
    const uyari = b.tur === 'sozlesme' ? await asamaIlerlet(s.id, u).catch(e => e.message) : ''; return ok({ satis: satisYaz(await satisAl(s.id, u)), uyari });
  })],
  ['DELETE', '/satis-belge/:id', uc(async ({ p, u, ok }) => {
    const b = D.bir('SELECT * FROM dz_belge WHERE id=?', p.id); if (!b) throw new Hata(404, 'Belge bulunamadı.'); const s = await satisAl(b.sale_id, u); if (!yonetici(u) && b.kim !== isim(u)) throw new Hata(403, 'Bu belgeyi yalnız yükleyen ya da yönetici silebilir.');
    const r = await cagir('DELETE', `/leads/${encodeURIComponent(s.lead_id)}/documents/${encodeURIComponent(b.id)}`, u); if (!tamamMi(r) && r.code !== 404) throw new Hata(r.code || 502, mesaj(r, 'Belge silinemedi.')); D.calistir('DELETE FROM dz_belge WHERE id=?', b.id); return ok({ satis: satisYaz(s) });
  })],
  // Tapu / koçan ekranı: onaylı ve onay bekleyen bütün satışlar (satışçı yalnız kendi görebildiklerini alır)
  ['GET', '/tapu-kocan', uc(async ({ u, ok }) => {
    const l = []; for (let i = 0; i < 20000; i += 500) { const r = await cagir('GET', '/sales', u, null, { limit: '500', offset: String(i), sort_by: 'created_at', sort_dir: 'desc' }); if (!tamamMi(r)) throw new Hata(r.code, mesaj(r, 'Satışlar okunamadı.')); const x = dizi(r.data); l.push(...x); if (!x.length || l.length >= (r.data.total ?? 0)) break; }
    return ok({ yonetici: yonetici(u), items: l.filter(s => !olu(s)).map(satisYaz) });
  })],
  ['GET', '/daire-belge/:flat', uc(async ({ p, u, ok }) => { const r = await cagir('GET', '/sales', u, null, { flat_id: p.flat, limit: '20' }); return ok({ yonetici: yonetici(u), items: tamamMi(r) ? dizi(r.data).filter(s => s.flat_id === p.flat && !olu(s)).map(satisYaz) : [] }); })],
  // Sözleşme onaydan önce yüklendiyse, onay verilince aşama ilerler
  ['POST', '/sales/:id/approve', async ({ p, b, u }) => { if (!b || b[IC]) return undefined; const r = await cagir('POST', `/sales/${encodeURIComponent(p.id)}/approve`, u, { ...b }); if (tamamMi(r)) await asamaIlerlet(p.id, u).catch(() => ''); return r; }],
  // Sözleşme hazırlama ekranında peşinat, kapora yazılmamışsa ödeme takvimindeki peşinattan gelir
  ['GET', '/sozlesme-uret/:sale', async ({ p, b, u }) => {
    if (b && b[IC]) return undefined; const r = await cagir('GET', '/sozlesme-uret/' + encodeURIComponent(p.sale), u); const a = tamamMi(r) && r.data && r.data.alanlar; if (!a || a.PESINAT) return r;
    const o = (dene(() => D.hepsi('SELECT veri FROM payments WHERE sale_id=?', String(p.sale))) || []).map(x => JSON.parse(x.veri)).filter(x => /^Peşinat$/i.test(x.notes || '') && !['VOID', 'FAILED', 'REFUNDED'].includes(x.status))[0]; if (o) a.PESINAT = `${Number(o.amount).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${!o.currency || o.currency === 'TRY' ? 'TL' : o.currency}`; return r;
  }],
];
