// Düzen paketi: uygulamanın kendi uçlarından önce çalışır (dosya adı sırası). Tanımadığı işi undefined döndürerek uygulamaya bırakır.
// 1) "Yeni" aşamasına ve ona bağlı eklenmiş aşamalara (ör. Reklamdan Gelen) geri taşıma
// 2) Satışçılar eski satılmışları listelerde görmez
// 3) Kişi özeti: müşterinin nereden geldiği
// 4) Mükerrer kayıtlar: bulma ve birleştirme (birleştirmeyi uygulamanın kendi ucu yapar)
'use strict';
const D = require('../db');
const handle = (m, yol, q, b, u) => require('../api').handle(m, yol, q || new URLSearchParams(), b || {}, u);
const dene = fn => { try { return fn(); } catch { return null; } };
const dizi = v => (Array.isArray(v) ? v : Array.isArray(v && v.items) ? v.items : []);
const IC = Symbol('soa-duzen'); // kendi iç çağrımızı tanıyıp ikinci kez karşılamamak için
const yonetici = u => ['OWNER', 'ADMIN'].includes(u && u.role);
D.db.exec('CREATE TABLE IF NOT EXISTS dz_birlesme (id TEXT PRIMARY KEY, ana TEXT NOT NULL, diger TEXT NOT NULL, kim TEXT NOT NULL, zaman TEXT NOT NULL, ana_veri TEXT NOT NULL, diger_veri TEXT NOT NULL)');

// ---------- 1) Yeni aşamasına taşıma ----------
async function gorur(id, u) { const r = await handle('GET', '/leads/' + encodeURIComponent(id), null, null, u); return (r.code || 200) === 200; }
async function duzenler(u) {
  if (u.role === 'OWNER') return true;
  const r = await handle('GET', '/auth/me', null, null, u), p = r.data && r.data.user && r.data.user.permissions;
  return !Array.isArray(p) || !p.length || p.includes('lead.update');
}
const olay = (l, u, event_type, ek) => D.koy('events', { id: D.uuid(), lead_id: l.id, contact_id: l.contact_id, project_id: l.project_id, campaign_id: l.campaign_id, actor_user_id: u.id, actor: { id: u.id, first_name: u.first_name, last_name: u.last_name }, event_type, source: 'USER', payload: {}, created_at: D.iso(), ...ek });
function yeniYap(l, u) {
  const t = D.iso(), eski = l.pipeline_stage;
  if (eski === 'NEW' && l.journey_stage === 'NEW_LEAD') return l;
  Object.assign(l, { pipeline_stage: 'NEW', pipeline_stage_updated_at: t, journey_stage: 'NEW_LEAD', journey_stage_updated_at: t, lifecycle_stage: 'NEW', lifecycle_stage_updated_at: t, last_event_at: t, updated_at: t });
  D.koy('leads', l);
  olay(l, u, 'pipeline_stage_changed', { payload: { from: eski, to: 'NEW' } });
  D.koy('audit_logs', { id: D.uuid(), user_id: u.id, action: 'update', entity_type: 'lead', entity_id: l.id, changes: { pipeline_stage: [eski, 'NEW'] }, created_at: t });
  return l;
}
// Satışı tamamlanmış müşteri burada geri alınmaz: o karar uygulamanın kendi kuralında kalır
async function yeniyeAlinir(id, u, hata) {
  const l = dene(() => D.al('leads', id)); if (!l || l.journey_stage === 'SALE_COMPLETED') return {};
  if (!await gorur(id, u)) return { yanit: hata(404, 'Müşteri bulunamadı.') };
  if (!await duzenler(u)) return { yanit: hata(403, 'Müşteri düzenleme yetkiniz yok.') };
  return { l };
}

// ---------- 2) eski satılmışlar ----------
const SATISCI = ['SALES_CONSULTANT', 'EXTERNAL_SALES', 'CALL_CENTER'], GUN = 30; // satıştan sonra satışçının listesinde kalacağı gün
const eskiTarih = t => !t || new Date(t).getTime() < Date.now() - GUN * 864e5;
const eskiMusteri = l => l.journey_stage === 'SALE_COMPLETED' && (l.data_lane === 'LEGACY' || eskiTarih(l.journey_stage_updated_at || l.pipeline_stage_updated_at || l.updated_at));
const eskiSatis = s => ['SOLD', 'COLLECTED', 'COMPLETED'].includes(s.stage) && eskiTarih(s.sold_at || s.contract_at || s.deposit_at || s.created_at);
const satilmisDaire = f => /^SOLD/.test(String(f.status || ''));
// Bütün sayfaları okuyup eskileri çıkarır; sayfa ve toplam kalanlara göre verilir
async function suz(yol, q, u, eski, ENCOK = 20000) {
  const limit = Math.min(500, Math.max(1, Number(q.get('limit')) || 50)), offset = Math.max(0, Number(q.get('offset')) || 0), kalan = [];
  let ilk = null;
  for (let i = 0; i < ENCOK; i += 500) {
    const s = new URLSearchParams(q); s.set('limit', '500'); s.set('offset', String(i)); s[IC] = true;
    const r = await handle('GET', yol, s, null, u); if ((r.code || 200) !== 200 || !Array.isArray(r.data && r.data.items)) return r;
    ilk ||= r.data; kalan.push(...r.data.items.filter(x => !eski(x)));
    if (!r.data.items.length || i + r.data.items.length >= (r.data.total ?? 0)) break;
  }
  return { code: 200, data: { ...ilk, items: kalan.slice(offset, offset + limit), total: kalan.length, limit, offset } };
}

// ---------- 3) nereden geldi ----------
const KANAL = { WHATSAPP: 'WhatsApp', PHONE: 'Telefon', CALL: 'Telefon', WEB: 'Web sitesi', WEBSITE: 'Web sitesi', WEB_FORM: 'Web sitesi formu', FORM: 'Form', FACEBOOK: 'Facebook', INSTAGRAM: 'Instagram', MANUAL: 'Elle kaydedildi', IMPORT: 'Listeden aktarıldı', WALK_IN: 'Ofise geldi', REFERRAL: 'Tavsiye' };
async function nereden(l, u) {
  const r = await handle('GET', '/settings/lead-sources', null, null, u).catch(() => null), k = dizi(r && r.data).find(x => x.id === l.lead_source_id);
  const o = { kaynak: (k && (k.label || k.name)) || '', kampanya: l.campaign_name || '', kanal: KANAL[String(l.contact_channel || '').toUpperCase()] || '', form: '', reklam: '', cevaplar: [] };
  if (!o.kampanya && l.campaign_id) o.kampanya = (dene(() => D.al('campaigns', l.campaign_id)) || {}).name || '';
  const f = dene(() => D.bir('SELECT form, veri FROM fb_kisi WHERE lead_id=? ORDER BY geldi LIMIT 1', l.id));
  if (f) {
    const v = dene(() => JSON.parse(f.veri)) || {}, form = dene(() => JSON.parse(D.bir('SELECT veri FROM fb_form WHERE id=?', f.form).veri)) || {};
    o.form = form.ad || ''; o.reklam = v.ad_name || ''; o.kampanya ||= v.campaign_name || ''; o.kaynak ||= /ig/i.test(v.platform || '') ? 'Instagram reklamı' : 'Facebook reklamı';
    o.cevaplar = (v.field_data || []).filter(x => !/name|phone|email|city|telefon|^ad|isim/i.test(x.name)).slice(0, 6).map(x => [String(x.name).replace(/_/g, ' ').slice(0, 80), (x.values || []).join(', ').slice(0, 200)]).filter(x => x[1]);
  }
  const t = l.referred_by_contact_id && dene(() => D.al('contacts', l.referred_by_contact_id)); if (t) o.tavsiye = [t.first_name, t.last_name].filter(Boolean).join(' ');
  return o;
}

// ---------- 4) mükerrer kayıtlar ----------
const telAnahtar = g => { const d = String(g || '').replace(/\D/g, ''); if (d.length < 10 || /(\d)\1{6,}$/.test(d)) return ''; return /^90\d{10}$/.test(d) ? d.slice(2) : d; };
const sade = s => String(s || '').toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşü ]/g, '').trim();
const ilkAd = c => { const a = sade(c && c.first_name).split(' ')[0]; return ['adsız', 'isimsiz', 'müşteri', 'bilinmiyor'].includes(a) ? '' : a; };
const SIRA = ['LOST', 'UNREACHED', 'NEW_LEAD', 'CONTACTED', 'APPOINTMENT_SET', 'CAME_TO_OFFICE', 'OFFER_MADE', 'SALE_COMPLETED'];
let onbellek = null;
// Kayıtlar olay döngüsünü uzun tutmasın diye önce yalnız numaralar (dizinden), sonra yalnız tekrarlananlar okunur
async function tara() {
  if (onbellek && Date.now() - onbellek.an < 60e3) return onbellek;
  const say = new Map(); for (const r of D.hepsi('SELECT gsm FROM leads WHERE gsm IS NOT NULL')) { const k = telAnahtar(r.gsm); if (!k) continue; const e = say.get(k); if (e) { e.n++; e.g.add(r.gsm); } else say.set(k, { n: 1, g: new Set([r.gsm]) }); }
  await new Promise(setImmediate);
  const gsm = []; for (const e of say.values()) if (e.n > 1) gsm.push(...e.g);
  const tel = new Map();
  for (let i = 0; i < gsm.length; i += 400) {
    const p = gsm.slice(i, i + 400);
    for (const r of D.hepsi(`SELECT veri FROM leads WHERE gsm IN (${p.map(() => '?').join(',')})`, ...p)) {
      const l = JSON.parse(r.veri); if (l.is_active === false || l.merged_into_lead_id) continue; const c = l.contact || {}, k = telAnahtar(c.gsm_normalized); if (!k) continue;
      const s = l.sales_assigned_user || l.current_assignee_user; if (!tel.has(k)) tel.set(k, []);
      tel.get(k).push({ id: l.id, ad: [c.first_name, c.last_name].filter(Boolean).join(' ') || 'İsimsiz', ilk: ilkAd(c), tel: c.gsm_normalized, proje: l.project_id || '', asama: l.journey_stage, sorumlu: s ? [s.first_name, s.last_name].filter(Boolean).join(' ') : '', geldi: l.created_at, son: l.last_event_at || l.updated_at || l.created_at });
    }
    await new Promise(setImmediate);
  }
  const satisli = new Set(D.hepsi('SELECT DISTINCT lead_id FROM sales').map(r => r.lead_id)), kesin = [], kontrol = []; let fazla = 0;
  for (const [k, l] of tel) {
    if (l.length < 2) continue;
    for (const x of l) x.satis = satisli.has(x.id);
    // Kalacak kayıt: satışı olan, sonra aşaması ileri olan, sonra sorumlusu olan, sonra en son hareket gören
    l.sort((a, b) => b.satis - a.satis || SIRA.indexOf(b.asama) - SIRA.indexOf(a.asama) || !!b.sorumlu - !!a.sorumlu || (a.son < b.son ? 1 : -1));
    const adlar = new Set(l.map(x => x.ilk).filter(Boolean)), projeler = new Set(l.map(x => x.proje).filter(Boolean)), neden = [];
    if (adlar.size > 1) neden.push('Adlar farklı'); if (projeler.size > 1) neden.push('Projeler farklı'); if (l.filter(x => x.satis).length > 1) neden.push('Birden çok kayıtta satış var'); if (l.length > 6) neden.push('Aynı numarada çok kayıt var');
    if (neden.length) kontrol.push({ anahtar: k, neden, kayitlar: l }); else { kesin.push({ anahtar: k, neden, kayitlar: l }); fazla += l.length - 1; }
  }
  const s = (a, b) => (a.kayitlar[0].son < b.kayitlar[0].son ? 1 : -1); kesin.sort(s); kontrol.sort(s);
  return onbellek = { an: Date.now(), kesin, kontrol, fazla };
}
// Uygulamanın birleştirmesi yalnız kendi tablolarını taşır; eklerin müşteriye bağlı satırları da kalan kayda geçer
function ekleriTasi(ana, diger) {
  const ek = id => { const r = dene(() => D.bir('SELECT veri FROM musteri_karti_ek WHERE lead_id=?', id)); return r ? JSON.parse(r.veri) : null; }, a = ek(ana), b = ek(diger);
  if (a && b) { const y = { ...b, ...Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '' && v != null)), ozel: { ...(b.ozel || {}), ...Object.fromEntries(Object.entries(a.ozel || {}).filter(([, v]) => v !== '' && v != null)) } }; D.calistir('UPDATE musteri_karti_ek SET veri=? WHERE lead_id=?', JSON.stringify(y), ana); }
  const ATLA = new Set([...Object.keys(D.T || {}), 'musteri_karti_statu', 'ot_son', 'tk_pasif']); // aşama ve izleme bilgisi kalan kaydınkidir
  for (const { name } of D.hepsi("SELECT name FROM sqlite_master WHERE type='table'")) {
    if (ATLA.has(name) || !/^\w+$/.test(name) || !D.hepsi(`PRAGMA table_xinfo(${name})`).some(c => c.name === 'lead_id' && c.hidden === 0)) continue;
    try { D.calistir(`UPDATE OR IGNORE ${name} SET lead_id=? WHERE lead_id=?`, ana, diger); } catch (e) { console.warn('birleştirme:', name, e.message); }
  }
}
async function birlestir(ana, diger, u) {
  const a = dene(() => D.al('leads', ana)), d = dene(() => D.al('leads', diger)), b = { other_lead_id: diger }; b[IC] = true;
  const r = await handle('POST', `/leads/${encodeURIComponent(ana)}/merge`, null, b, u);
  if ((r.code || 200) >= 300 || !a || !d) return r;
  const son = dene(() => D.al('leads', diger)); if (son && son.is_active !== false && !son.merged_into_lead_id) return { code: 502, data: { error: { code: '502', message: 'Uygulama kaydı birleştirmedi.' } } };
  D.calistir('INSERT INTO dz_birlesme (id, ana, diger, kim, zaman, ana_veri, diger_veri) VALUES (?,?,?,?,?,?,?)', D.uuid(), ana, diger, u.id, D.iso(), JSON.stringify(a), JSON.stringify(d));
  ekleriTasi(ana, diger); return r;
}

module.exports = [
  ['POST', '/leads/:id/stage', async ({ p, b, u, ok, hata }) => {
    if (!b || b.pipeline_stage !== 'NEW') return undefined;
    const r = await yeniyeAlinir(p.id, u, hata); return r.yanit || (r.l ? ok(yeniYap(r.l, u)) : undefined);
  }],
  ['POST', '/musteri-karti/:id/statu', async ({ p, b, u, ok, hata }) => {
    const l = dizi((await handle('GET', '/musteri-karti/statuler', null, null, u)).data), s = l.find(x => x.id === (b && b.statu)); if (!s || s.temel !== 'NEW_LEAD') return undefined;
    const r = await yeniyeAlinir(p.id, u, hata); if (r.yanit || !r.l) return r.yanit;
    const once = (dene(() => D.bir('SELECT statu FROM musteri_karti_statu WHERE lead_id=?', p.id)) || {}).statu, eski = r.l.journey_stage === 'NEW_LEAD' ? l.find(x => x.id === once && x.temel === 'NEW_LEAD') || l.find(x => x.id === 'NEW_LEAD') : null;
    yeniYap(r.l, u);
    if (s.id === s.temel) D.calistir('DELETE FROM musteri_karti_statu WHERE lead_id=?', p.id); else D.calistir('INSERT INTO musteri_karti_statu (lead_id, statu) VALUES (?,?) ON CONFLICT(lead_id) DO UPDATE SET statu=excluded.statu', p.id, s.id);
    if (!eski || eski.id !== s.id) olay(r.l, u, 'STATU_DEGISTI', { summary: eski ? `${eski.ad} → ${s.ad}` : s.ad });
    return ok({ statu: s.id });
  }],

  ['GET', '/leads', async ({ q, u }) => {
    if (q[IC] || !SATISCI.includes(u && u.role)) return undefined;
    const j = q.get('journey_stage'); if (j && j !== 'SALE_COMPLETED') return undefined;
    if (j) return suz('/leads', q, u, eskiMusteri);
    // Karışık listede yalnız gelen sayfadaki eskiler çıkarılır; bütün müşteriler baştan okunmaz
    const s = new URLSearchParams(q); s[IC] = true; const r = await handle('GET', '/leads', s, null, u); if (!Array.isArray(r.data && r.data.items)) return r;
    const items = r.data.items.filter(x => !eskiMusteri(x)); return { ...r, data: { ...r.data, items, total: Math.max(0, (r.data.total || 0) - (r.data.items.length - items.length)) } };
  }],
  ['GET', '/sales', ({ q, u }) => (q[IC] || !SATISCI.includes(u && u.role) || q.get('lead_id') || q.get('flat_id') ? undefined : suz('/sales', q, u, eskiSatis))],
  ['GET', '/flats', ({ q, u }) => (q[IC] || !SATISCI.includes(u && u.role) ? undefined : suz('/flats', q, u, satilmisDaire))],

  ['GET', '/musteri-ozet/:id', async ({ p, u, hata, ok }) => {
    const r = await handle('GET', '/leads/' + encodeURIComponent(p.id), null, null, u); if ((r.code || 200) !== 200) return hata(404, 'Müşteri bulunamadı.');
    return ok(await nereden(r.data, u));
  }],

  ['GET', '/mukerrer', async ({ q, u, ok, hata }) => {
    if (!yonetici(u)) return hata(403, 'Mükerrer kayıtları yalnız yönetici görür.'); if (q.get('yenile')) onbellek = null;
    const t = await tara(), l = q.get('tur') === 'kontrol' ? t.kontrol : t.kesin, limit = Math.min(100, Math.max(1, Number(q.get('limit')) || 20)), offset = Math.max(0, Number(q.get('offset')) || 0);
    return ok({ items: l.slice(offset, offset + limit).map(g => ({ ...g, kayitlar: g.kayitlar.map(({ ilk, ...x }) => x) })), total: l.length, kesin: t.kesin.length, kontrol: t.kontrol.length, fazla: t.fazla, limit, offset });
  }],
  ['POST', '/mukerrer/birlestir', async ({ b, u, ok, hata }) => {
    if (!yonetici(u)) return hata(403, 'Kayıtları yalnız yönetici birleştirebilir.');
    const ana = D.al('leads', String(b.ana || '-')), ids = [...new Set((Array.isArray(b.digerleri) ? b.digerleri : []).map(String))].filter(i => i !== String(b.ana)); if (!ana || !ids.length) return hata(422, 'Birleştirilecek kayıtları seçin.');
    if (ana.is_active === false) return hata(409, 'Kalacak kayıt artık açık değil. Listeyi yenileyin.');
    const k = telAnahtar(ana.contact && ana.contact.gsm_normalized), hatalar = []; let birlesen = 0;
    for (const id of ids) {
      const d = D.al('leads', id); if (!d || d.is_active === false) { hatalar.push('Kayıt zaten birleştirilmiş.'); continue; }
      if (!k || telAnahtar(d.contact && d.contact.gsm_normalized) !== k) { hatalar.push('Telefon numaraları artık aynı değil.'); continue; }
      const r = await birlestir(ana.id, id, u); if ((r.code || 200) < 300) birlesen++; else hatalar.push((r.data && r.data.error && r.data.error.message) || 'Birleştirilemedi.');
    }
    // Liste baştan taranmasın: yalnız bu grup çıkarılır
    if (onbellek && !hatalar.length) for (const t of ['kesin', 'kontrol']) onbellek[t] = onbellek[t].flatMap(g => { if (g.anahtar !== k) return [g]; const kalan = g.kayitlar.filter(x => !ids.includes(x.id)); if (t === 'kesin') onbellek.fazla -= g.kayitlar.length - kalan.length; return kalan.length > 1 ? [{ ...g, kayitlar: kalan }] : []; }); else onbellek = null;
    return ok({ birlesen, hatalar });
  }],
  // Kartın kendi "Kayıtları birleştir" penceresi de aynı yoldan geçer; ekler unutulmaz
  ['POST', '/leads/:id/merge', ({ p, b, u }) => { if (!b || b[IC] || !b.other_lead_id) return undefined; onbellek = null; return birlestir(p.id, String(b.other_lead_id), u); }],
];
