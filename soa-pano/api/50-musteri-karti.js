// Müşteri kartının ek bilgileri: tutar, kapanış tarihi, kişi/firma, ülke, kalıcı açıklama, özel alanlar, ödeme planı.
// Uygulamanın kendi tablolarına yazmaz; ayrı tabloda, müşteri kaydının kimliğiyle durur. Müşteriyi görme ve düzenleme
// yetkisi uygulamanın kendi uçlarından (GET /leads/:id, /auth/me) sorulur; burada ikinci bir yetki kuralı yoktur.
'use strict';
const D = require('../db');

D.db.exec('CREATE TABLE IF NOT EXISTS musteri_karti_ek (lead_id TEXT PRIMARY KEY, veri TEXT NOT NULL, guncellendi TEXT, guncelleyen TEXT)');
const YONETICI = ['OWNER', 'ADMIN'];
const PARA = ['TRY', 'GBP', 'USD', 'EUR'];
const TUR = ['metin', 'sayi', 'tarih', 'liste'];
const AYAR = 'musteri-karti/ozel-alanlar';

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
      if (!Number.isInteger(p.taksit) || (p.taksit === 0 && p.pesinat !== p.bedel)) throw new Gecersiz('Taksit sayısı girin ya da peşinatı satış bedeline eşitleyin.');
      if (!p.baslangic) throw new Gecersiz('Başlangıç tarihi girin.');
      if (!PARA.includes(p.para)) throw new Gecersiz('Para birimi geçerli değil.');
      y.plan = p;
    }
  }
  return y;
}

module.exports = [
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
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String))].slice(0, 200), o = {};
    if (!ids.length) return ok({});
    const l = D.hepsi(`SELECT lead_id, veri FROM musteri_karti_ek WHERE lead_id IN (${ids.map(() => '?').join(',')})`, ...ids);
    for (const r of l) { const v = JSON.parse(r.veri); if ((v.tutar || (v.firma && v.tur === 'firma')) && await gorebilir(r.lead_id, u)) o[r.lead_id] = { tutar: v.tutar, para: v.para || 'TRY', firma: v.tur === 'firma' ? v.firma.unvan : '' }; }
    return ok(o);
  }],
  // Bir sütunun tutar toplamı, para birimine göre. Süzgeç uygulamanın kendi /leads ucuna verilir; kullanıcı yalnız görebildiği müşterilerin toplamını alır.
  ['GET', '/musteri-karti/toplam', async ({ u, q, ok }) => {
    const ek = new Map(), o = {};
    for (const r of D.hepsi('SELECT lead_id, veri FROM musteri_karti_ek')) { const v = JSON.parse(r.veri); if (v.tutar > 0) ek.set(r.lead_id, v); }
    if (!ek.size) return ok(o);
    const s = new URLSearchParams(q); s.set('limit', '500');
    for (let i = 0; i < 40; i++) {
      s.set('offset', String(i * 500));
      const r = await require('../api').handle('GET', '/leads', s, {}, u), l = (r.data && r.data.items) || [];
      for (const x of l) { const v = ek.get(String(x.id)); if (v) { o[v.para || 'TRY'] = (o[v.para || 'TRY'] || 0) + v.tutar; ek.delete(String(x.id)); } }
      if (l.length < 500 || !ek.size) break;
    }
    return ok(o);
  }],
  ['GET', '/musteri-karti/:id', async ({ p, u, ok, hata }) => await gorebilir(p.id, u) ? ok(ekAl(p.id)) : hata(404, 'Müşteri bulunamadı.')],
  ['PUT', '/musteri-karti/:id', async ({ p, u, b, ok, hata }) => {
    if (!await gorebilir(p.id, u)) return hata(404, 'Müşteri bulunamadı.');
    if (!await duzenleyebilir(u)) return hata(403, 'Müşteri düzenleme yetkiniz yok.');
    let y; const eski = ekAl(p.id);
    try { y = dogrula(b || {}, eski); } catch (e) { if (e instanceof Gecersiz) return hata(422, e.message); throw e; }
    const simdi = D.iso();
    D.calistir('INSERT INTO musteri_karti_ek (lead_id, veri, guncellendi, guncelleyen) VALUES (?,?,?,?) ON CONFLICT(lead_id) DO UPDATE SET veri=excluded.veri, guncellendi=excluded.guncellendi, guncelleyen=excluded.guncelleyen', p.id, JSON.stringify(y), simdi, u.id);
    const fark = {}; for (const k of Object.keys(y)) if (JSON.stringify(eski[k]) !== JSON.stringify(y[k])) fark[k] = [eski[k] ?? null, y[k]];
    if (Object.keys(fark).length) D.koy('audit_logs', { id: D.uuid(), user_id: u.id, action: 'update', entity_type: 'lead', entity_id: p.id, changes: fark, created_at: simdi });
    return ok(y);
  }],
];
