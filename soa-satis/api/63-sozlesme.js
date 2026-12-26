// Satış dosyası: ödeme planı, sözleşme (yönetici onaylı) ve dekontlar (yönetici onaylı).
// Uygulamanın kendi satış tablolarına yazmaz; kayıtları sd_ tablolarında, yüklenen dosyalar veri klasöründeki satis-dosya altında durur.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const D = require('../db');

D.db.exec(`CREATE TABLE IF NOT EXISTS sd_satis (id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, durum TEXT NOT NULL, veri TEXT NOT NULL, olustu TEXT NOT NULL, guncel TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS sd_satis_lead ON sd_satis(lead_id); CREATE INDEX IF NOT EXISTS sd_satis_durum ON sd_satis(durum);
  CREATE TABLE IF NOT EXISTS sd_dekont (id TEXT PRIMARY KEY, satis TEXT NOT NULL, tutar INTEGER NOT NULL, tarih TEXT NOT NULL, durum TEXT NOT NULL, veri TEXT NOT NULL, olustu TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS sd_dekont_satis ON sd_dekont(satis); CREATE INDEX IF NOT EXISTS sd_dekont_durum ON sd_dekont(durum);
  CREATE TABLE IF NOT EXISTS sd_dosya (id TEXT PRIMARY KEY, satis TEXT NOT NULL, ad TEXT NOT NULL, tur TEXT NOT NULL, boy INTEGER NOT NULL, iz TEXT NOT NULL, yukleyen TEXT, olustu TEXT NOT NULL);`);
const KLASOR = path.join(path.dirname(D.DB_PATH), 'satis-dosya');
const PARA = ['TRY', 'GBP', 'USD', 'EUR'], YONETICI = ['OWNER', 'ADMIN'], yonetici = u => YONETICI.includes(u.role);

class Hata extends Error { constructor(kod, m) { super(m); this.kod = kod; } }
const uc = fn => async c => { try { return await fn(c); } catch (e) { if (!(e instanceof Hata)) throw e; return c.hata(e.kod, e.message); } };
const yonet = fn => uc(c => { if (!yonetici(c.u)) throw new Hata(403, 'Bu işlemi yalnız yönetici yapabilir.'); return fn(c); });
const adi = u => [u?.first_name, u?.last_name].filter(Boolean).join(' ').trim(), kisi = u => ({ id: u.id, ad: adi(u) });
const metin = (v, en) => String(v ?? '').trim().slice(0, en);
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const gunMu = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
// Müşteriyi görme yetkisi uygulamanın kendi ucundan sorulur
const cagir = (y, yol, b, u) => require('../api').handle(y, yol, new URLSearchParams(), b, u);
async function leadAl(id, u) { const r = await cagir('GET', '/leads/' + encodeURIComponent(id), {}, u); if ((r.code || 200) !== 200) throw new Hata(404, 'Müşteri bulunamadı.'); return r.data; }

// ---------- ödeme planı (müşteri kartındaki hesapla aynı: düz vade farkı, yuvarlama farkı son taksitte) ----------
function ayEkle(iso, ay) { const [y, a, g] = iso.split('-').map(Number), t = y * 12 + a - 1 + ay, yy = Math.floor(t / 12), aa = t % 12, son = new Date(Date.UTC(yy, aa + 1, 0)).getUTCDate(); return `${yy}-${String(aa + 1).padStart(2, '0')}-${String(Math.min(g, son)).padStart(2, '0')}`; }
function planYap(p) {
  const n = k => { const v = Number(p?.[k] || 0); if (!Number.isFinite(v) || v < 0) throw new Hata(422, 'Ödeme planındaki sayılardan biri geçerli değil.'); return v; };
  const bedel = Math.round(n('bedel') * 100), pesinat = Math.round(n('pesinat') * 100), taksit = n('taksit'), oran = n('oran'), baslangic = String(p?.baslangic || '');
  if (!bedel || bedel > 1e13) throw new Hata(422, 'Satış bedelini yazın.'); if (pesinat > bedel) throw new Hata(422, 'Peşinat satış bedelinden büyük olamaz.');
  if (!Number.isInteger(taksit) || taksit > 240) throw new Hata(422, 'Taksit sayısı 0 ile 240 arasında olmalı.'); if (oran > 20) throw new Hata(422, 'Aylık vade farkı en çok %20 olabilir.');
  if (!gunMu(baslangic)) throw new Hata(422, 'Satış tarihini seçin.'); const kalan = bedel - pesinat; if (kalan && !taksit) throw new Hata(422, 'Taksit sayısını yazın ya da peşinatı satış bedeline eşitleyin.');
  const fark = Math.round(kalan * oran / 100 * taksit), borc = kalan + fark, duz = taksit ? Math.floor(borc / taksit) : 0, satirlar = pesinat ? [{ ad: 'Peşinat', tarih: baslangic, tutar: pesinat }] : [];
  if (borc) for (let i = 1; i <= taksit; i++) satirlar.push({ ad: `${i}. taksit`, tarih: ayEkle(baslangic, i), tutar: duz + (i === taksit ? borc - duz * taksit : 0) });
  return { bedel, pesinat, taksit, oran, baslangic, vadeFarki: fark, toplam: pesinat + borc, satirlar };
}
/** Onaylı dekontlar en eski vadeden başlayarak düşülür */
function takvim(satirlar, odenen) {
  let k = odenen; const b = bugun();
  return satirlar.map(s => { const o = Math.min(k, s.tutar); k -= o; return { ...s, odenen: o, durum: o >= s.tutar ? 'odendi' : s.tarih < b ? 'gecikti' : o ? 'kismi' : 'bekliyor' }; });
}

// ---------- kayıtlar ----------
const satisAl = id => { const r = D.bir('SELECT * FROM sd_satis WHERE id=?', String(id)); if (!r) throw new Hata(404, 'Satış dosyası bulunamadı.'); return { ...r, veri: JSON.parse(r.veri) }; };
const satisKoy = s => D.calistir('INSERT INTO sd_satis (id, lead_id, durum, veri, olustu, guncel) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET durum=excluded.durum, veri=excluded.veri, guncel=excluded.guncel', s.id, s.lead_id, s.durum, JSON.stringify(s.veri), s.olustu, D.iso());
const onayliTutar = id => D.bir("SELECT COALESCE(SUM(tutar),0) t FROM sd_dekont WHERE satis=? AND durum='onayli'", id).t;
const dosyaYaz = f => f && { id: f.id, ad: f.ad, tur: f.tur, boy: f.boy, olustu: f.olustu };
const dosyaOku = id => id ? dosyaYaz(D.bir('SELECT * FROM sd_dosya WHERE id=?', id)) : null;
const dekontYaz = d => { const v = JSON.parse(d.veri); return { id: d.id, satis: d.satis, tutar: d.tutar, tarih: d.tarih, durum: d.durum, olustu: d.olustu, ...v, dosya: dosyaOku(v.dosya) }; };
function ozetle(s) {
  const odenen = onayliTutar(s.id), v = s.veri, t = takvim(v.plan.satirlar, odenen);
  return { id: s.id, lead_id: s.lead_id, durum: s.durum, olustu: s.olustu, guncel: s.guncel, ...v, sozlesme: dosyaOku(v.sozlesme), imzali: dosyaOku(v.imzali), odenen, kalan: Math.max(0, v.plan.toplam - odenen), geciken: t.filter(x => x.durum === 'gecikti').reduce((a, x) => a + x.tutar - x.odenen, 0), sonraki: t.find(x => x.durum !== 'odendi') || null, plan: { ...v.plan, satirlar: t } };
}
const tam = s => ({ ...ozetle(s), dekontlar: D.hepsi('SELECT * FROM sd_dekont WHERE satis=? ORDER BY olustu DESC', s.id).map(dekontYaz) });
const satisaGecebilir = lead => !!D.bir("SELECT 1 FROM sd_satis WHERE lead_id=? AND durum='onayli'", String(lead)) || !!D.bir("SELECT 1 FROM sales WHERE lead_id=? AND approval='APPROVED'", String(lead));
/** Kaydı okur, kullanıcının müşteriyi gördüğünü doğrular; beklerken değişmiş olabileceği için sonra yeniden okur */
async function benim(id, u) { const s = satisAl(id), lead = await leadAl(s.lead_id, u); return { s: satisAl(id), lead }; }
function olay(lead, u, summary) {
  D.koy('events', { id: D.uuid(), lead_id: lead.id, contact_id: lead.contact_id, project_id: lead.project_id, campaign_id: lead.campaign_id, actor_user_id: u.id, actor: { id: u.id, first_name: u.first_name, last_name: u.last_name }, event_type: 'SATIS_DOSYASI', source: 'USER', summary, payload: {}, created_at: D.iso() });
}
const paraYaz = (k, p) => ({ TRY: '₺', GBP: '£', USD: '$', EUR: '€' }[p] || '') + (k / 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

// Dosyanın türü adına ya da tarayıcının dediğine göre değil, içeriğine göre belirlenir
const IMZA = [['application/pdf', [0x25, 0x50, 0x44, 0x46], 'pdf'], ['image/jpeg', [0xff, 0xd8, 0xff], 'jpg'], ['image/png', [0x89, 0x50, 0x4e, 0x47], 'png'], ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', [0x50, 0x4b, 3, 4], 'docx']];
function dosyaKoy(satis, f, u, word) {
  const b = Buffer.from(String(f?.veri || '').replace(/^data:[^,]*,/, ''), 'base64'); if (!b.length) throw new Hata(422, 'Dosya seçin.'); if (b.length > 10 * 1048576) throw new Hata(422, 'Dosya en çok 10 MB olabilir.');
  const t = IMZA.find(([, i]) => i.every((x, n) => b[n] === x)); if (!t || (t[2] === 'docx' && !word)) throw new Hata(422, word ? 'PDF, Word, JPG ya da PNG dosyası yükleyin.' : 'PDF, JPG ya da PNG dosyası yükleyin.');
  const k = { id: D.uuid(), satis, ad: (metin(f.ad, 120).replace(/[\\/\u0000-\u001f"<>|:*?]/g, ' ').replace(/\.[^.]*$/, '').trim() || 'belge') + '.' + t[2], tur: t[0], boy: b.length, iz: crypto.createHash('sha256').update(b).digest('hex'), yukleyen: u.id, olustu: D.iso() };
  fs.mkdirSync(KLASOR, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(KLASOR, k.id), b, { mode: 0o600 });
  D.calistir('INSERT INTO sd_dosya (id, satis, ad, tur, boy, iz, yukleyen, olustu) VALUES (?,?,?,?,?,?,?,?)', k.id, k.satis, k.ad, k.tur, k.boy, k.iz, k.yukleyen, k.olustu); return k;
}
const dosyaSil = id => { if (!id) return; D.calistir('DELETE FROM sd_dosya WHERE id=?', id); fs.rmSync(path.join(KLASOR, id), { force: true }); };

function formOku(b, lead) {
  const proje = b.proje ? D.al('projects', b.proje) : null; if (!proje) throw new Hata(422, 'Projeyi seçin.');
  const daire = metin(b.daire, 80); if (!daire) throw new Hata(422, 'Daireyi yazın (ör. A Blok 12).');
  if (!PARA.includes(b.para)) throw new Hata(422, 'Para birimi geçerli değil.');
  return { musteri: adi(lead.contact) || 'Adsız müşteri', proje: proje.id, projeAd: proje.name, daire, para: b.para, not: metin(b.not, 2000), plan: planYap(b.plan) };
}
// Huniye "Sözleşme" sütunu bir kez eklenir; yönetici adını, rengini değiştirebilir ya da silebilir
const HUNI = 'musteri-karti/statuler', SUTUN = 's-sozlesme';
function sutunKur() {
  if (D.kvAl('satis-dosya/sutun')) return; let K; try { K = require('./50-musteri-karti'); } catch { return; }
  const l = D.kvAl(HUNI) || K.sistemAsamalari; if (!l) return; const i = l.findLastIndex(x => x.temel === 'OFFER_MADE'); if (i < 0) return;
  if (!l.some(x => /^s[öo]zle[sş]me/i.test(x.ad))) D.kvKoy(HUNI, [...l.slice(0, i + 1), { id: SUTUN, ad: 'Sözleşme', renk: '#8a6414', aciklama: 'Sözleşmesi hazırlanan ve yönetici onayı bekleyen müşteriler', temel: 'OFFER_MADE' }, ...l.slice(i + 1)]);
  D.kvKoy('satis-dosya/sutun', { an: D.iso() });
}
sutunKur();
async function sutunaKoy(lead, u) {
  const l = D.kvAl(HUNI) || [], s = l.find(x => x.id === SUTUN) || l.find(x => /^s[öo]zle[sş]me/i.test(x.ad)); if (!s || lead.journey_stage === 'SALE_COMPLETED') return;
  if (lead.journey_stage !== s.temel && s.temel === 'OFFER_MADE') await cagir('POST', `/leads/${lead.id}/stage`, { pipeline_stage: 'OFFER_MADE' }, u);
  await cagir('POST', `/musteri-karti/${lead.id}/statu`, { statu: s.id }, u);
}

// Uygulamanın kendi satış kayıtlarında onay bekleyenler de sayılır (tablolar yoksa sıfır)
const say = q => { try { return D.bir(q).n; } catch { return 0; } };
const bekleyen = () => ({ sozlesme: say("SELECT COUNT(*) n FROM sd_satis WHERE durum='onayda'") + say("SELECT COUNT(*) n FROM sales WHERE approval='PENDING'"), dekont: say("SELECT COUNT(*) n FROM sd_dekont WHERE durum='bekliyor'") + say("SELECT COUNT(*) n FROM payments WHERE status='PENDING_APPROVAL'") });
module.exports = [
  ['GET', '/satis-dosya/ozet', ({ u, ok }) => ok({ yonetici: yonetici(u), dagitim: yonetici(u) || (() => { try { return require('./69-takip').arac.satisYon().some(x => x.id === u.id); } catch { return false; } })(), bekleyen: yonetici(u) ? { ...bekleyen(), talep: (() => { try { return require('./75-onay-talep').bekleyenSayi(); } catch { return 0; } })() } : { sozlesme: 0, dekont: 0, talep: 0 } })],
  // Yönetici hepsini, ekip kendi hazırladıklarını görür
  ['GET', '/satis-dosya/liste', ({ u, ok }) => {
    const l = D.hepsi("SELECT * FROM sd_satis WHERE durum<>'iptal' ORDER BY guncel DESC LIMIT 2000").map(r => ({ ...r, veri: JSON.parse(r.veri) })).filter(s => yonetici(u) || s.veri.hazirlayan.id === u.id), var_ = new Map(l.map(s => [s.id, s]));
    const items = l.map(s => { const { plan, ...o } = ozetle(s); return { ...o, bedel: plan.bedel, toplam: plan.toplam, taksit: plan.taksit }; });
    const dekontlar = D.hepsi("SELECT * FROM sd_dekont WHERE durum='bekliyor' ORDER BY olustu").filter(d => var_.has(d.satis)).map(d => { const s = var_.get(d.satis).veri; return { ...dekontYaz(d), lead_id: var_.get(d.satis).lead_id, musteri: s.musteri, daire: s.daire, projeAd: s.projeAd, para: s.para }; });
    return ok({ yonetici: yonetici(u), items, dekontlar });
  }],
  ['GET', '/satis-dosya/dosya/:id', uc(async ({ p, u, ok }) => {
    const f = D.bir('SELECT * FROM sd_dosya WHERE id=?', p.id); if (!f) throw new Hata(404, 'Dosya bulunamadı.'); await benim(f.satis, u);
    let b; try { b = await fs.promises.readFile(path.join(KLASOR, f.id)); } catch { throw new Hata(404, 'Dosya sunucuda bulunamadı.'); } return ok({ ad: f.ad, tur: f.tur, veri: b.toString('base64') });
  })],
  ['GET', '/satis-dosya/musteri/:lead', uc(async ({ p, u, ok }) => { await leadAl(p.lead, u); return ok({ yonetici: yonetici(u), items: D.hepsi("SELECT * FROM sd_satis WHERE lead_id=? AND durum<>'iptal' ORDER BY olustu DESC", p.lead).map(r => tam({ ...r, veri: JSON.parse(r.veri) })) }); })],
  ['POST', '/satis-dosya', uc(async ({ b, u, ok }) => {
    const lead = await leadAl(b.lead_id, u), s = { id: D.uuid(), lead_id: String(lead.id), durum: 'taslak', olustu: D.iso(), veri: { ...formOku(b, lead), hazirlayan: kisi(u) } };
    satisKoy(s); olay(lead, u, `Sözleşme taslağı hazırlandı: ${s.veri.daire}, ${paraYaz(s.veri.plan.toplam, s.veri.para)}`); return ok(tam(satisAl(s.id)));
  })],
  ['PUT', '/satis-dosya/:id', uc(async ({ p, b, u, ok }) => {
    const { s, lead } = await benim(p.id, u); if (!['taslak', 'red'].includes(s.durum)) throw new Hata(409, s.durum === 'onayda' ? 'Sözleşme onayda. Değiştirmek için önce onaydan geri çekin.' : 'Onaylanmış sözleşme değiştirilemez.');
    const y = formOku(b, lead), o = onayliTutar(s.id); if (o && y.para !== s.veri.para) throw new Hata(422, 'Onaylı dekont varken para birimi değiştirilemez.'); if (o > y.plan.toplam) throw new Hata(422, 'Yeni toplam, onaylanmış ödemelerden küçük olamaz.');
    Object.assign(s.veri, y); satisKoy(s); return ok(tam(satisAl(s.id)));
  })],
  ['POST', '/satis-dosya/:id/dosya', uc(async ({ p, b, u, ok }) => {
    const { s, lead } = await benim(p.id, u), imzali = b.tur === 'imzali';
    if (imzali ? s.durum !== 'onayli' : !['taslak', 'red'].includes(s.durum)) throw new Hata(409, imzali ? 'İmzalı sözleşme, yönetici onayından sonra yüklenir.' : 'Onaydaki ya da onaylanmış sözleşmenin dosyası değiştirilemez.');
    const k = imzali ? 'imzali' : 'sozlesme', eski = s.veri[k]; s.veri[k] = dosyaKoy(s.id, b.dosya, u, true).id; satisKoy(s); dosyaSil(eski); olay(lead, u, imzali ? 'İmzalı sözleşme yüklendi' : 'Sözleşme dosyası yüklendi'); return ok(tam(satisAl(s.id)));
  })],
  ['POST', '/satis-dosya/:id/gonder', uc(async ({ p, u, ok }) => {
    const { s, lead } = await benim(p.id, u); if (!['taslak', 'red'].includes(s.durum)) throw new Hata(409, 'Bu sözleşme zaten onaya gönderilmiş.');
    s.durum = 'onayda'; s.veri.gonderen = { ...kisi(u), an: D.iso() }; s.veri.karar = null; satisKoy(s); olay(lead, u, `Sözleşme yönetici onayına gönderildi: ${s.veri.daire}, ${paraYaz(s.veri.plan.toplam, s.veri.para)}`);
    await sutunaKoy(lead, u); return ok(tam(satisAl(s.id)));
  })],
  ['POST', '/satis-dosya/:id/geri', uc(async ({ p, u, ok }) => {
    const { s, lead } = await benim(p.id, u); if (s.durum === 'onayli' && !yonetici(u)) throw new Hata(403, 'Onaylanmış sözleşmeyi yalnız yönetici geri açabilir.'); if (!['onayda', 'onayli'].includes(s.durum)) throw new Hata(409, 'Bu sözleşme zaten düzenlenebilir.');
    const o = s.durum === 'onayli'; s.durum = 'taslak'; s.veri.karar = null; satisKoy(s); olay(lead, u, o ? 'Sözleşme onayı geri alındı' : 'Sözleşme onaydan geri çekildi'); return ok(tam(satisAl(s.id)));
  })],
  ['POST', '/satis-dosya/:id/karar', yonet(async ({ p, b, u, ok }) => {
    const { s, lead } = await benim(p.id, u); if (s.durum !== 'onayda') throw new Hata(409, 'Bu sözleşme onay beklemiyor. Sayfayı yenileyin.');
    // Yönetici hangi sürümü gördüyse onu onaylar
    if (b.guncel !== s.guncel) throw new Hata(409, 'Sözleşme siz bakarken değişti. Sayfayı yenileyip yeniden bakın.');
    const neden = metin(b.neden, 500), evet = b.onay === true; if (!evet && !neden) throw new Hata(422, 'Reddetme nedenini yazın.');
    s.durum = evet ? 'onayli' : 'red'; s.veri.karar = { ...kisi(u), an: D.iso(), onay: evet, neden }; satisKoy(s); olay(lead, u, evet ? 'Sözleşme onaylandı' : 'Sözleşme reddedildi: ' + neden);
    let uyari = ''; if (evet && lead.journey_stage !== 'SALE_COMPLETED') { const r = await cagir('POST', `/leads/${lead.id}/stage`, { pipeline_stage: 'WON' }, u); if ((r.code || 200) !== 200) uyari = 'Sözleşme onaylandı ama müşteri Satış aşamasına taşınamadı: ' + (r.data?.error?.message || 'bilinmeyen sorun'); }
    return ok({ ...tam(satisAl(s.id)), uyari });
  })],
  ['DELETE', '/satis-dosya/:id', uc(async ({ p, u, ok }) => {
    const { s, lead } = await benim(p.id, u); if (!yonetici(u) && s.durum !== 'taslak') throw new Hata(403, 'Bu dosyayı yalnız yönetici iptal edebilir.'); if (onayliTutar(s.id)) throw new Hata(409, 'Onaylanmış ödemesi olan satış dosyası iptal edilemez. Önce dekontların onayını geri alın.');
    s.durum = 'iptal'; satisKoy(s); D.calistir("UPDATE sd_dekont SET durum='iptal' WHERE satis=? AND durum='bekliyor'", s.id); olay(lead, u, 'Satış dosyası iptal edildi: ' + s.veri.daire); return ok({ ok: true });
  })],
  ['POST', '/satis-dosya/:id/dekont', uc(async ({ p, b, u, ok }) => {
    const { s, lead } = await benim(p.id, u); if (s.durum === 'iptal') throw new Hata(409, 'Bu satış dosyası iptal edilmiş.');
    const tutar = Math.round(Number(b.tutar) * 100), tarih = String(b.tarih || ''); if (!(tutar > 0)) throw new Hata(422, 'Ödenen tutarı yazın.'); if (!gunMu(tarih) || tarih > bugun()) throw new Hata(422, 'Ödeme tarihini seçin. İleri bir tarih olamaz.');
    const sira = D.bir("SELECT COALESCE(SUM(tutar),0) t FROM sd_dekont WHERE satis=? AND durum IN ('onayli','bekliyor')", s.id).t; if (sira + tutar > s.veri.plan.toplam) throw new Hata(422, `Tutar kalan borçtan fazla. Onaylı ve bekleyen dekontlar düşülünce kalan: ${paraYaz(Math.max(0, s.veri.plan.toplam - sira), s.veri.para)}.`);
    const f = dosyaKoy(s.id, b.dosya, u), ayni = D.bir("SELECT f.satis FROM sd_dosya f JOIN sd_dekont d ON json_extract(d.veri,'$.dosya')=f.id WHERE f.iz=? AND f.id<>? AND d.durum IN ('bekliyor','onayli')", f.iz, f.id);
    if (ayni) { dosyaSil(f.id); throw new Hata(409, ayni.satis === s.id ? 'Bu dekont bu satışa zaten yüklenmiş.' : 'Bu dekont başka bir satış dosyasına yüklenmiş.'); }
    D.calistir('INSERT INTO sd_dekont (id, satis, tutar, tarih, durum, veri, olustu) VALUES (?,?,?,?,?,?,?)', D.uuid(), s.id, tutar, tarih, 'bekliyor', JSON.stringify({ dosya: f.id, aciklama: metin(b.aciklama, 300), yukleyen: kisi(u) }), D.iso());
    olay(lead, u, `Dekont yüklendi, onay bekliyor: ${paraYaz(tutar, s.veri.para)}`); return ok(tam(satisAl(s.id)));
  })],
  ['POST', '/satis-dekont/:id/karar', yonet(async ({ p, b, u, ok }) => {
    const al = () => D.bir('SELECT * FROM sd_dekont WHERE id=?', p.id), ilk = al(); if (!ilk) throw new Hata(404, 'Dekont bulunamadı.'); const { s, lead } = await benim(ilk.satis, u), d = al(), v = JSON.parse(d.veri), neden = metin(b.neden, 500);
    const geri = b.geri === true, evet = b.onay === true; if (geri ? d.durum !== 'onayli' : d.durum !== 'bekliyor') throw new Hata(409, 'Bu dekontun durumu değişmiş. Sayfayı yenileyin.'); if (s.durum === 'iptal') throw new Hata(409, 'Bu satış dosyası iptal edilmiş.'); if (!geri && !evet && !neden) throw new Hata(422, 'Reddetme nedenini yazın.');
    if (evet && onayliTutar(s.id) + d.tutar > s.veri.plan.toplam) throw new Hata(422, 'Bu dekontla ödenen tutar toplam borcu aşıyor.');
    v.karar = geri ? null : { ...kisi(u), an: D.iso(), neden }; D.calistir('UPDATE sd_dekont SET durum=?, veri=? WHERE id=?', geri ? 'bekliyor' : evet ? 'onayli' : 'red', JSON.stringify(v), d.id);
    const t = paraYaz(d.tutar, s.veri.para); olay(lead, u, geri ? `Dekont onayı geri alındı: ${t}` : evet ? `Ödeme onaylandı: ${t}` : `Dekont reddedildi (${t}): ${neden}`); return ok(tam(satisAl(s.id)));
  })],
  ['DELETE', '/satis-dekont/:id', uc(async ({ p, u, ok }) => {
    const ilk = D.bir('SELECT * FROM sd_dekont WHERE id=?', p.id); if (!ilk) throw new Hata(404, 'Dekont bulunamadı.'); const { s } = await benim(ilk.satis, u), d = D.bir('SELECT * FROM sd_dekont WHERE id=?', p.id), v = JSON.parse(d.veri);
    if (!['bekliyor', 'red'].includes(d.durum)) throw new Hata(409, 'Onaylanmış dekont silinemez.'); if (!yonetici(u) && v.yukleyen.id !== u.id) throw new Hata(403, 'Yalnız kendi yüklediğiniz dekontu silebilirsiniz.');
    D.calistir('DELETE FROM sd_dekont WHERE id=?', d.id); dosyaSil(v.dosya); return ok(tam(satisAl(s.id)));
  })],
];
module.exports.satisaGecebilir = satisaGecebilir;
// Satış bedeli: satış kaydında tutar yazılmamışsa (uygulama tutarı yalnız ödeme planına yazabiliyor) geçerli ödemelerin toplamı alınır
const satisBedeli = s => Number(s?.sale_price) || Math.round(D.hepsi("SELECT veri FROM payments WHERE sale_id=? AND status NOT IN ('VOID','FAILED','REFUNDED')", String(s?.id || '')).reduce((a, r) => a + (Number(JSON.parse(r.veri).amount) || 0), 0) * 100) / 100;
module.exports.ortak = { satisBedeli, Hata, uc, yonet, yonetici, cagir, adi, metin, KLASOR: path.dirname(D.DB_PATH) };
