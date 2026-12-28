// Müşteri kartının ek bilgileri: tutar, kapanış tarihi, kişi/firma, ülke, kalıcı açıklama, özel alanlar, ödeme planı.
// Uygulamanın kendi tablolarına yazmaz; ayrı tabloda, müşteri kaydının kimliğiyle durur. Müşteriyi görme ve düzenleme
// yetkisi uygulamanın kendi uçlarından (GET /leads/:id, /auth/me) sorulur; burada ikinci bir yetki kuralı yoktur.
'use strict';
const D = require('../db');

D.db.exec('CREATE TABLE IF NOT EXISTS musteri_karti_ek (lead_id TEXT PRIMARY KEY, veri TEXT NOT NULL, guncellendi TEXT, guncelleyen TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS musteri_karti_statu (lead_id TEXT PRIMARY KEY, statu TEXT NOT NULL)');
const YONETICI = ['OWNER', 'ADMIN'];
const PARA = ['TRY', 'GBP', 'USD', 'EUR'];
const TUR = ['metin', 'sayi', 'tarih', 'liste'];
const AYAR = 'musteri-karti/ozel-alanlar';

// Satış hunisinin sütunları. Sistem aşamaları uygulamanın journey_stage değerleridir: adı ve rengi değişir, silinemez.
// Eklenen aşama bir sistem aşamasına (temel) bağlıdır; müşterinin uygulamadaki aşaması temeldir, hangi sütunda durduğu musteri_karti_statu'dadır.
const STATU = 'musteri-karti/statuler';
const SISTEM = [['NEW_LEAD', 'Yeni', '#075582'], ['UNREACHED', 'Ulaşılamadı', '#6b7380'], ['CONTACTED', 'Görüşüldü', '#2f7ba6'], ['APPOINTMENT_SET', 'Randevu', '#666bab'], ['CAME_TO_OFFICE', 'Ofise geldi', '#a5671a'], ['OFFER_MADE', 'Teklif', '#3a8573'], ['SALE_COMPLETED', 'Satış', '#15584e'], ['LOST', 'Olumsuz', '#a31337']]
  .map(([id, ad, renk]) => ({ id, ad, renk, aciklama: '', temel: id }));
const statuler = () => D.kvAl(STATU) || SISTEM;
const statuAl = id => { const r = D.bir('SELECT statu FROM musteri_karti_statu WHERE lead_id=?', String(id)); return r ? r.statu : ''; };

class Gecersiz extends Error {}
const metin = (v, ad, en) => { const s = String(v ?? '').trim(); if (s.length > en) throw new Gecersiz(`${ad} en çok ${en} karakter olabilir.`); return s; };
const tarih = (v, ad) => {
  const s = String(v ?? '').trim(); if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) !== s) throw new Gecersiz(`${ad} geçerli bir tarih değil.`);
  return s;
};
const sayi = (v, ad, en, bos = null) => { if (v === '' || v == null) return bos; const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > en) throw new Gecersiz(`${ad} geçerli değil.`); return n; };

const alanlar = () => D.kvAl(AYAR) || [];
const ekAl = id => { const r = D.bir('SELECT veri FROM musteri_karti_ek WHERE lead_id=?', String(id)); return r ? JSON.parse(r.veri) : {}; };

// Uygulamanın kendi ucuna sorar (yükleme sırasında döngü olmasın diye burada çağrılır)
const sor = (yol, u) => require('../api').handle('GET', yol, new URLSearchParams(), {}, u);
async function gorebilir(id, u) { const r = await sor('/leads/' + encodeURIComponent(id), u); return (r.code || 200) === 200; }
async function duzenleyebilir(u) {
  if (u.role === 'OWNER') return true;
  const r = await sor('/auth/me', u), p = r.data && r.data.user && r.data.user.permissions;
  return !Array.isArray(p) || p.length === 0 || p.includes('lead.update');
}

function statuOku(b, l, kendi) {
  const ad = metin(b.ad, 'Aşama adı', 40), renk = String(b.renk || '').toLowerCase(); if (!ad) throw new Gecersiz('Aşamanın adını yazın.');
  if (!/^#[0-9a-f]{6}$/.test(renk)) throw new Gecersiz('Renk kodu #00ADF2 gibi olmalı.');
  const k = ad.toLocaleLowerCase('tr-TR'); if (l.some(x => x.id !== kendi && x.ad.toLocaleLowerCase('tr-TR') === k)) throw new Gecersiz(`“${ad}” adında bir aşama zaten var.`);
  return { ad, renk, aciklama: metin(b.aciklama, 'Açıklama', 500) };
}
// Süzgece uyan müşteriler, bir sütuna göre. Süzgeç uygulamanın kendi /leads ucuna verilir; kullanıcı yalnız görebildiklerini alır.
const leadler = (u, s) => require('../api').handle('GET', '/leads', s, {}, u).then(r => r.data || { items: [], total: 0 });
function suzgec(q) {
  const l = statuler(), st = l.find(x => x.id === q.get('statu')), s = new URLSearchParams(q); s.delete('statu'); if (st) s.set('journey_stage', st.temel);
  // Aynı aşamaya bağlı eklenmiş aşamalar ve onlara konmuş müşteriler; bunların dışındakiler sistem aşamasının sütunundadır
  const ekli = st ? l.filter(x => x.temel === st.temel && x.id !== x.temel).map(x => x.id) : [];
  const yer = new Map(ekli.length ? D.hepsi(`SELECT lead_id, statu FROM musteri_karti_statu WHERE statu IN (${ekli.map(() => '?').join(',')})`, ...ekli).map(r => [r.lead_id, r.statu]) : []);
  return { st, s, yer, uyar: x => !st || (yer.get(String(x.id)) || st.temel) === st.id };
}
async function* sutunLeadleri(u, q, boy = 500) {
  const { s, uyar } = suzgec(q); s.set('limit', String(boy));
  for (let i = 0; i < 400; i++) {
    s.set('offset', String(i * boy));
    const p = (await leadler(u, s)).items; for (const x of p) if (uyar(x)) yield x;
    if (p.length < boy) return;
  }
}
// Belli müşterilerden süzgece uyanlar, tek sorguyla. /leads bu kullanıcıya her şeyi göstermiyorsa (sayılar tutmuyorsa) null döner; sütun /leads üzerinden okunur.
const AZ = 5000;
async function secilenler(u, q, ids) {
  const { s, uyar } = suzgec(q), { liste } = require('../api'), o = []; s.set('limit', '1'); s.set('offset', '0');
  if ((await leadler(u, s)).total !== liste('leads', s, 'leads').total) return null;
  s.set('limit', '500');
  for (let i = 0; i < ids.length; i += 500) { const p = ids.slice(i, i + 500); o.push(...liste('leads', s, 'leads', [`id IN (${p.map(() => '?').join(',')})`], p).items.filter(uyar)); }
  return o;
}
const sonTemas = x => x.last_event_at || x.pipeline_stage_updated_at || x.created_at || '';

function dogrula(b, eski) {
  const y = { ...eski };
  if ('tutar' in b) y.tutar = sayi(b.tutar, 'Tutar', 1e12);
  if ('para' in b) { if (!PARA.includes(b.para)) throw new Gecersiz('Para birimi geçerli değil.'); y.para = b.para; }
  if ('kapanis' in b) y.kapanis = tarih(b.kapanis, 'Kapanış tarihi');
  if ('ulke' in b) y.ulke = metin(b.ulke, 'Ülke', 80);
  if ('aciklama' in b) y.aciklama = metin(b.aciklama, 'Kalıcı açıklama', 5000);
  if ('tur' in b) y.tur = b.tur === 'firma' ? 'firma' : 'kisi';
  if ('firma' in b) {
    const f = b.firma || {};
    y.firma = { unvan: metin(f.unvan, 'Firma unvanı', 200), vergi_no: metin(f.vergi_no, 'Vergi numarası', 20), vergi_dairesi: metin(f.vergi_dairesi, 'Vergi dairesi', 100), gorev: metin(f.gorev, 'Görev', 100), adres: metin(f.adres, 'Firma adresi', 500) };
    if (y.firma.vergi_no && !/^\d{10,11}$/.test(y.firma.vergi_no)) throw new Gecersiz('Vergi numarası 10 ya da 11 haneli olmalı.');
  }
  if (y.tur === 'firma' && !(y.firma && y.firma.unvan)) throw new Gecersiz('Firma seçiliyse firma unvanı zorunludur.');
  if ('ozel' in b) {
    const o = { ...(eski.ozel || {}) };
    for (const a of alanlar()) {
      if (!(a.id in (b.ozel || {}))) continue;
      const v = b.ozel[a.id];
      o[a.id] = a.tur === 'sayi' ? sayi(v, a.ad, 1e15) : a.tur === 'tarih' ? tarih(v, a.ad) : metin(v, a.ad, 1000);
      if (a.tur === 'liste' && o[a.id] && !a.secenekler.includes(o[a.id]) && o[a.id] !== (eski.ozel || {})[a.id]) throw new Gecersiz(`${a.ad} için listeden seçim yapın.`);
    }
    y.ozel = o;
  }
  if ('plan' in b) {
    if (!b.plan) y.plan = null;
    else {
      const p = { bedel: sayi(b.plan.bedel, 'Satış bedeli', 1e12, 0), pesinat: sayi(b.plan.pesinat, 'Peşinat', 1e12, 0), taksit: sayi(b.plan.taksit, 'Taksit sayısı', 240, 0), oran: sayi(b.plan.oran, 'Vade farkı', 20, 0), baslangic: tarih(b.plan.baslangic, 'Başlangıç tarihi'), para: b.plan.para };
      if (!(p.bedel > 0)) throw new Gecersiz('Satış bedeli sıfırdan büyük olmalı.');
      if (p.pesinat > p.bedel) throw new Gecersiz('Peşinat satış bedelinden büyük olamaz.');
      if (!Number.isInteger(p.taksit)) throw new Gecersiz('Taksit sayısı tam sayı olmalı.');
      if (!p.baslangic) throw new Gecersiz('Başlangıç tarihi girin.');
      if (!PARA.includes(p.para)) throw new Gecersiz('Para birimi geçerli değil.');
      // İsteğe bağlı: ilk taksit tarihi, aylık ödeme üst sınırı ve tarihli ara ödemeler
      if (b.plan.ilkTaksit) { p.ilkTaksit = tarih(b.plan.ilkTaksit, 'İlk taksit tarihi'); if (p.ilkTaksit < p.baslangic) throw new Gecersiz('İlk taksit tarihi satış tarihinden önce olamaz.'); }
      if (b.plan.sinir) p.sinir = sayi(b.plan.sinir, 'Aylık ödeme üst sınırı', 1e12, 0);
      if (Array.isArray(b.plan.ara) && b.plan.ara.length) { if (b.plan.ara.length > 24) throw new Gecersiz('En çok 24 ara ödeme yazılabilir.'); p.ara = b.plan.ara.map(a => ({ tarih: tarih(a && a.tarih, 'Ara ödeme tarihi'), tutar: sayi(a && a.tutar, 'Ara ödeme tutarı', 1e12, 0) })); if (p.ara.some(a => !a.tarih || !(a.tutar > 0) || a.tarih < p.baslangic)) throw new Gecersiz('Her ara ödemenin tarihini ve tutarını yazın; tarih satış tarihinden önce olamaz.'); if (p.ara.reduce((t, a) => t + a.tutar, 0) > p.bedel - p.pesinat + (p.bedel - p.pesinat) * p.oran / 100 * p.taksit) throw new Gecersiz('Ara ödemelerin toplamı peşinat sonrası tutarı aşıyor.'); }
      y.plan = p;
    }
  }
  return y;
}

async function sutunOku(u, q) {
  const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 20)), offset = Math.max(0, Number(q.get('offset')) || 0), { st, s, yer } = suzgec(q);
  s.set('limit', String(limit)); s.set('offset', String(offset));
  if (!yer.size) return (st && st.id !== st.temel ? { items: [], total: 0, limit, offset } : await leadler(u, s));
  const items = []; let n = 0;
  // Eklenmiş aşamalara konmuş müşteriler ayrıca okunur: onların sütunu budur, sistem aşamasının sütunu ise kalanlardır
  const tum = new URLSearchParams(q); tum.delete('statu');
  const konmus = yer.size <= AZ && q.get('sort_by') === 'son_temas' && q.get('sort_dir') !== 'asc' ? await secilenler(u, (tum.set('journey_stage', st.temel), tum), [...yer.keys()]) : null;
  if (konmus && st.id !== st.temel) {
    const l = konmus.filter(x => yer.get(String(x.id)) === st.id).sort((a, b) => sonTemas(a) < sonTemas(b) ? 1 : -1);
    return ({ items: l.slice(offset, offset + limit), total: l.length, limit, offset });
  }
  if (konmus) {
    for await (const x of sutunLeadleri(u, q, 100)) { if (n++ >= offset) items.push(x); if (items.length >= limit) break; }
    return ({ items, total: (await leadler(u, s)).total - konmus.length, limit, offset });
  }
  for await (const x of sutunLeadleri(u, q)) { if (n >= offset && items.length < limit) items.push(x); n++; }
  return ({ items, total: n, limit, offset });
}
const tutarlilar = () => { const m = new Map(); for (const r of D.hepsi('SELECT lead_id, veri FROM musteri_karti_ek')) { const v = JSON.parse(r.veri); if (v.tutar > 0) m.set(r.lead_id, v); } return m; };
async function toplamOku(u, q, tutarli = tutarlilar()) {
  const ek = new Map(tutarli), o = {}, az = ek.size && ek.size <= AZ ? await secilenler(u, q, [...ek.keys()]) : null;
  for await (const x of !ek.size ? [] : az || sutunLeadleri(u, q)) { const v = ek.get(String(x.id)); if (v) { o[v.para || 'TRY'] = (o[v.para || 'TRY'] || 0) + v.tutar; ek.delete(String(x.id)); if (!ek.size) break; } }
  return o;
}
// gorur: müşteriler zaten kullanıcının gördüğü listeden geldiyse yeniden sorulmaz
async function topluOku(u, ids, gorur = false) {
  const o = {}; if (!ids.length) return o;
  const yer = ids.map(() => '?').join(','), st = new Map(D.hepsi(`SELECT lead_id, statu FROM musteri_karti_statu WHERE lead_id IN (${yer})`, ...ids).map(r => [r.lead_id, r.statu]));
  const ek = new Map(D.hepsi(`SELECT lead_id, veri FROM musteri_karti_ek WHERE lead_id IN (${yer})`, ...ids).map(r => [r.lead_id, JSON.parse(r.veri)]));
  for (const id of ids) { const v = ek.get(id) || {}, f = v.tur === 'firma' && v.firma ? v.firma.unvan : ''; if ((v.tutar || f || st.has(id)) && (gorur || await gorebilir(id, u))) o[id] = { tutar: v.tutar, para: v.para || 'TRY', firma: f, statu: st.get(id) || '' }; }
  return o;
}

const yonet = fn => async x => {
  if (!YONETICI.includes(x.u.role)) return x.hata(403, 'Aşamaları yalnız yönetici değiştirebilir.');
  try { return await fn(x); } catch (e) { if (e instanceof Gecersiz) return x.hata(422, e.message); throw e; }
};

// Listede ada göre sıralama: uygulamanın genel listesi yalnız tablo sütunlarına göre sıralar; ad için sanal bir sütun eklenir
try { D.db.exec("ALTER TABLE leads ADD COLUMN ad_sirala TEXT GENERATED ALWAYS AS (lower(trim(coalesce(json_extract(veri,'$.contact.first_name'),'') || ' ' || coalesce(json_extract(veri,'$.contact.last_name'),'')))) VIRTUAL"); } catch { /* sütun var */ }
try { if (D.T?.leads?.cols && !D.T.leads.cols.ad_sirala) D.T.leads.cols.ad_sirala = '$.ad_sirala'; } catch { /* sıralama eski hâliyle kalır */ }
module.exports = [
  ['GET', '/musteri-karti/statuler', ({ ok }) => ok({ items: statuler() })],
  ['POST', '/musteri-karti/statuler', yonet(({ b, ok }) => {
    const l = statuler(), i = l.findIndex(x => x.id === b.sonra); if (i < 0) throw new Gecersiz('Yanına eklenecek aşama bulunamadı.');
    if (l[i].temel === 'SALE_COMPLETED') throw new Gecersiz('Satış aşamasının yanına aşama eklenemez.');
    if (l.length >= 40) throw new Gecersiz('En çok 40 aşama olabilir.');
    const y = { id: 's-' + D.uuid(), ...statuOku(b, l), temel: l[i].temel }; D.kvKoy(STATU, [...l.slice(0, i + 1), y, ...l.slice(i + 1)]); return ok(y);
  })],
  ['PATCH', '/musteri-karti/statuler/:sid', yonet(({ p, b, ok, hata }) => {
    const l = statuler(); if (!l.some(x => x.id === p.sid)) return hata(404, 'Aşama bulunamadı.');
    const y = statuOku(b, l, p.sid); D.kvKoy(STATU, l.map(x => x.id === p.sid ? { ...x, ...y } : x)); return ok({ ok: true });
  })],
  ['DELETE', '/musteri-karti/statuler/:sid', yonet(({ p, ok, hata }) => {
    const l = statuler(), s = l.find(x => x.id === p.sid); if (!s) return hata(404, 'Aşama bulunamadı.'); if (s.id === s.temel) throw new Gecersiz('Sistem aşaması silinemez.');
    D.calistir('DELETE FROM musteri_karti_statu WHERE statu=?', s.id); D.kvKoy(STATU, l.filter(x => x !== s)); return ok({ ok: true });
  })],
  // Bir sütunun müşterileri (/leads ile aynı biçimde)
  ['GET', '/musteri-karti/sutun', async ({ u, q, ok }) => ok(await sutunOku(u, q))],
  ['POST', '/musteri-karti/:id/statu', async ({ p, u, b, ok, hata }) => {
    const l = statuler(), s = l.find(x => x.id === b.statu); if (!s) return hata(422, 'Aşama bulunamadı. Sayfayı yenileyin.');
    const r = await sor('/leads/' + encodeURIComponent(p.id), u), lead = (r.code || 200) === 200 ? r.data : null; if (!lead) return hata(404, 'Müşteri bulunamadı.');
    if (!await duzenleyebilir(u)) return hata(403, 'Müşteri düzenleme yetkiniz yok.');
    if (lead.journey_stage !== s.temel) return hata(409, 'Müşterinin aşaması bu sırada değişmiş. Sayfayı yenileyin.');
    const eski = l.find(x => x.id === statuAl(p.id) && x.temel === s.temel) || l.find(x => x.id === s.temel);
    if (s.id === s.temel) D.calistir('DELETE FROM musteri_karti_statu WHERE lead_id=?', p.id);
    else D.calistir('INSERT INTO musteri_karti_statu (lead_id, statu) VALUES (?,?) ON CONFLICT(lead_id) DO UPDATE SET statu=excluded.statu', p.id, s.id);
    if (eski.id !== s.id) D.koy('events', { id: D.uuid(), lead_id: p.id, contact_id: lead.contact_id, project_id: lead.project_id, campaign_id: lead.campaign_id, actor_user_id: u.id, actor: { id: u.id, first_name: u.first_name, last_name: u.last_name },
      event_type: 'STATU_DEGISTI', source: 'USER', summary: `${eski.ad} → ${s.ad}`, payload: {}, created_at: D.iso() });
    return ok({ statu: s.id });
  }],
  ['GET', '/musteri-karti/alanlar', ({ ok }) => ok({ items: alanlar() })],
  ['PUT', '/musteri-karti/alanlar', ({ u, b, ok, hata }) => {
    if (!YONETICI.includes(u.role)) return hata(403, 'Özel alanları yalnız yönetici değiştirebilir.');
    try {
      const l = Array.isArray(b.items) ? b.items : []; if (l.length > 40) throw new Gecersiz('En çok 40 özel alan tanımlanabilir.');
      const adlar = new Set(), yeni = l.map(a => {
        const ad = metin(a.ad, 'Alan adı', 60); if (!ad) throw new Gecersiz('Alan adı boş olamaz.');
        const k = ad.toLocaleLowerCase('tr-TR'); if (adlar.has(k)) throw new Gecersiz(`“${ad}” adında iki alan olamaz.`); adlar.add(k);
        const tur = TUR.includes(a.tur) ? a.tur : 'metin';
        const secenekler = tur === 'liste' ? [...new Set((a.secenekler || []).map(s => metin(s, 'Seçenek', 100)).filter(Boolean))].slice(0, 100) : [];
        if (tur === 'liste' && !secenekler.length) throw new Gecersiz(`“${ad}” için en az bir seçenek yazın.`);
        return { id: /^[a-z0-9-]{1,40}$/.test(a.id || '') ? a.id : D.uuid(), ad, tur, secenekler };
      });
      D.kvKoy(AYAR, yeni); return ok({ items: yeni });
    } catch (e) { if (e instanceof Gecersiz) return hata(422, e.message); throw e; }
  }],
  // Pano kartlarında gösterilecek tutarlar
  ['POST', '/musteri-karti/toplu', async ({ u, b, ok }) => {
    return ok(await topluOku(u, [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String))].slice(0, 200)));
  }],
  // Bir sütunun tutar toplamı, para birimine göre
  ['GET', '/musteri-karti/toplam', async ({ u, q, ok }) => ok(await toplamOku(u, q))],
  // Panonun istenen bütün sütunları tek istekte: müşteriler, sayılar, tutar toplamları ve kart ekleri
  ['POST', '/musteri-karti/pano', async ({ u, b, ok }) => {
    const l = (Array.isArray(b.sutunlar) ? b.sutunlar : []).slice(0, 45), o = {}, tutarli = tutarlilar();
    for (const s of l) {
      const q = new URLSearchParams(Object.entries(s.sorgu || {}).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, String(v)]));
      try { const r = await sutunOku(u, q), t = new URLSearchParams(q); t.delete('limit'); t.delete('offset'); o[s.k] = { ...r, ek: await topluOku(u, r.items.map(x => String(x.id)), true), tutar: await toplamOku(u, t, tutarli) }; }
      catch (e) { console.error(e); o[s.k] = { hata: 'Sütun okunamadı' }; }
      await new Promise(setImmediate); // başka kullanıcıların istekleri araya girebilsin
    }
    return ok(o);
  }],
  ['GET', '/musteri-karti/:id', async ({ p, u, ok, hata }) => await gorebilir(p.id, u) ? ok({ ...ekAl(p.id), statu: statuAl(p.id) }) : hata(404, 'Müşteri bulunamadı.')],
  ['PUT', '/musteri-karti/:id', async ({ p, u, b, ok, hata }) => {
    if (!await gorebilir(p.id, u)) return hata(404, 'Müşteri bulunamadı.');
    if (!await duzenleyebilir(u)) return hata(403, 'Müşteri düzenleme yetkiniz yok.');
    let y; const eski = ekAl(p.id);
    try { y = dogrula(b || {}, eski); } catch (e) { if (e instanceof Gecersiz) return hata(422, e.message); throw e; }
    const simdi = D.iso();
    D.calistir('INSERT INTO musteri_karti_ek (lead_id, veri, guncellendi, guncelleyen) VALUES (?,?,?,?) ON CONFLICT(lead_id) DO UPDATE SET veri=excluded.veri, guncellendi=excluded.guncellendi, guncelleyen=excluded.guncelleyen', p.id, JSON.stringify(y), simdi, u.id);
    const fark = {}; for (const k of Object.keys(y)) if (JSON.stringify(eski[k]) !== JSON.stringify(y[k])) fark[k] = [eski[k] ?? null, y[k]];
    if (Object.keys(fark).length) D.koy('audit_logs', { id: D.uuid(), user_id: u.id, action: 'update', entity_type: 'lead', entity_id: p.id, changes: fark, created_at: simdi });
    return ok({ ...y, statu: statuAl(p.id) });
  }],
];
module.exports.sistemAsamalari = SISTEM;
