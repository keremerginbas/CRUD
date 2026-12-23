// CRM asistanının sorgu işçisi: ayrı bir süreçte çalışır, sunucuyu bekletmez; uzun süren sorgu öldürülür.
// Veritabanını salt okunur açar, yalnız izin verilen bilgileri (ve yalnız kullanıcının görebildiklerini) bellekteki geçici bir veritabanına kopyalar.
// Yapay zekânın yazdığı SQL yalnız bu kopyada çalışır: şifre, oturum ve anahtarlara ulaşamaz, gerçek kayıtları değiştiremez.
'use strict';
const { DatabaseSync } = require('node:sqlite');
process.on('disconnect', () => process.exit()); process.once('message', W => {
const K = new DatabaseSync(W.db, { readOnly: true }), B = new DatabaseSync(':memory:');
const kucuk = v => v == null ? null : String(v).toLocaleLowerCase('tr-TR'); B.function('kucuk', kucuk);
const yerel = v => { if (v == null || v === '') return null; const t = typeof v === 'number' ? v : Date.parse(v); return isNaN(t) ? String(v) : new Date(t + 3 * 3600e3).toISOString().slice(0, 19).replace('T', ' '); };
const ad = k => k ? [k.first_name, k.last_name].filter(Boolean).join(' ').trim() || null : null;
const varMi = t => !!K.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const oku = (t, sql = '', ...a) => varMi(t) ? K.prepare(`SELECT * FROM ${t} ${sql}`).all(...a) : [];
const veri = r => { try { return JSON.parse(r.veri); } catch { return {}; } };
const gorunen = W.leadler && new Set(W.leadler), gor = id => !gorunen || (id != null && gorunen.has(String(id)));
const TABLO = {};
function tablo(isim, sutunlar, satirlar) {
  B.exec(`CREATE TABLE ${isim} (${sutunlar.map(s => `"${s}"`).join(', ')})`); const p = B.prepare(`INSERT INTO ${isim} VALUES (${sutunlar.map(() => '?').join(',')})`);
  let n = 0; for (const r of satirlar) { p.run(...r.map(v => v === undefined ? null : typeof v === 'boolean' ? Number(v) : v !== null && typeof v === 'object' ? JSON.stringify(v) : v)); n++; }
  const ornek = {}; for (const s of sutunlar) if (!/(^|_)id$|telefon|eposta|metin|not$|aciklama|ozet|^ad$|musteri$/.test(s)) { const l = B.prepare(`SELECT DISTINCT "${s}" v FROM ${isim} WHERE "${s}" IS NOT NULL LIMIT 26`).all().map(x => x.v); if (l.length && l.length <= 25 && l.every(x => typeof x === 'string' && x.length < 60 && !/^\d{4}-\d\d-\d\d/.test(x))) ornek[s] = l; }
  TABLO[isim] = { n, sutunlar, ornek };
}
const kisiler = new Map(oku('users').map(r => { const u = veri(r); return [String(u.id), u]; })), kisi = id => id ? ad(kisiler.get(String(id))) : null;
const projeler = new Map(oku('projects').map(r => { const p = veri(r); return [String(p.id), p.name]; }));
const ek = new Map(oku('musteri_karti_ek').map(r => [r.lead_id, veri(r)])), statu = new Map(oku('musteri_karti_statu').map(r => [r.lead_id, r.statu]));
const asamaAd = (j, id) => { const s = W.asamalar.find(a => a.id === statu.get(String(id))); return (s && s.temel === j ? s : W.asamalar.find(a => a.id === j))?.ad || j || null; };
const musteri = new Map(), telden = new Map();
tablo('musteriler', ['id', 'ad', 'telefon', 'eposta', 'sehir', 'proje', 'asama', 'danisman', 'cagri_merkezi_sorumlusu', 'kaynak', 'kayit_tarihi', 'son_islem_tarihi', 'asama_degisme_tarihi', 'aktif', 'tutar', 'para_birimi', 'beklenen_kapanis', 'firma', 'ulke', 'aciklama', 'ozel_alanlar'], (function* () {
  for (const r of oku('leads')) {
    const l = veri(r); if (!gor(l.id)) continue; const e = ek.get(String(l.id)) || {}, c = l.contact || {}, tel = String(c.gsm_normalized || '').replace(/\D/g, ''); musteri.set(String(l.id), ad(c) || 'Adsız'); if (tel) telden.set(tel, String(l.id));
    const oz = Object.fromEntries(Object.entries(e.ozel || {}).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [W.alanlar[k] || k, v]));
    yield [l.id, ad(c) || 'Adsız', tel ? '+' + tel : null, c.email, c.city, projeler.get(String(l.project_id)), asamaAd(l.journey_stage, l.id), kisi(l.sales_assigned_user_id || l.current_assignee_user_id), kisi(l.call_center_assigned_user_id), W.kaynaklar[l.lead_source_id], yerel(l.created_at), yerel(l.last_event_at || l.updated_at), yerel(l.journey_stage_updated_at), l.is_active !== false, e.tutar, e.tutar ? e.para || 'TRY' : null, e.kapanis || null, e.tur === 'firma' ? e.firma?.unvan : null, e.ulke || null, e.aciklama || null, Object.keys(oz).length ? oz : null];
  }
})());
const M = id => [id ?? null, id == null ? null : musteri.get(String(id)) || null];
function* bagli(t, fn, sql) { for (const r of oku(t, sql)) { const v = veri(r); if (v.lead_id == null ? !W.yonetici && ![v.assigned_user_id, v.user_id].includes(W.kim) : !gor(v.lead_id)) continue; yield fn(v, r); } }
const RND = { PLANNED: 'Planlandı', ATTENDED: 'Geldi', NO_SHOW: 'Gelmedi', CANCELLED: 'İptal' }, IS = { OPEN: 'Açık', OVERDUE: 'Gecikti', DONE: 'Tamamlandı', COMPLETED: 'Tamamlandı', CANCELLED: 'İptal' };
tablo('randevular', ['musteri_id', 'musteri', 'tarih', 'durum', 'yer', 'danisman', 'not', 'olusturma_tarihi'], bagli('appointments', a => [...M(a.lead_id), yerel(a.scheduled_at), RND[a.status] || a.status, a.appointment_type === 'ONLINE' ? 'Online' : 'Ofis', kisi(a.assigned_user_id), a.notes, yerel(a.created_at)]));
const gorev = v => [...M(v.lead_id), v.title || v.task_type || null, yerel(v.due_at), IS[v.status] || v.status, kisi(v.assigned_user_id), yerel(v.created_at), yerel(v.completed_at)];
tablo('gorevler', ['musteri_id', 'musteri', 'baslik', 'son_tarih', 'durum', 'sorumlu', 'olusturma_tarihi', 'tamamlanma_tarihi'], (function* () { yield* bagli('todos', gorev); yield* bagli('tasks', gorev); })());
tablo('notlar', ['musteri_id', 'musteri', 'tarih', 'yazan', 'metin'], bagli('notes', n => [...M(n.lead_id), yerel(n.created_at), kisi(n.created_by_id), n.body]));
const asama2 = Object.fromEntries(W.asamalar.map(a => [a.id, a.ad])), SUREC = { NEW: 'NEW_LEAD', DROPPED_UNREACHABLE: 'UNREACHED', CONTACTED: 'CONTACTED', APPOINTMENT_BOOKED: 'APPOINTMENT_SET', APPOINTMENT_CONFIRMED: 'APPOINTMENT_SET', APPOINTMENT_DONE: 'CAME_TO_OFFICE', IN_SALES: 'OFFER_MADE', OFFER_MADE: 'OFFER_MADE', WON: 'SALE_COMPLETED', OPERATIONS: 'SALE_COMPLETED', LOST: 'LOST' }, sur = v => asama2[SUREC[v]] || v;
tablo('gecmis', ['musteri_id', 'musteri', 'tarih', 'yapan', 'olay', 'ozet'], bagli('events', e => { const p = e.payload || {}; return [...M(e.lead_id), yerel(e.occurred_at || e.created_at), ad(e.actor) || kisi(e.actor_user_id), /stage_changed/i.test(e.event_type) ? 'Aşama değişti' : e.event_type, /stage_changed/i.test(e.event_type) && p.to ? `${sur(p.from)} → ${sur(p.to)}` : e.summary]; }, 'ORDER BY created_at DESC LIMIT 100000'));
tablo('aramalar', ['musteri_id', 'musteri', 'telefon', 'arayan_ekip_uyesi', 'yon', 'cevaplandi', 'sure_saniye', 'tarih', 'not'], (function* () { for (const r of oku('santral_aramalar')) { if (r.lead_id ? !gor(r.lead_id) : !W.yonetici && r.user_id !== W.kim) continue; const v = veri(r); yield [...M(r.lead_id), r.telefon, kisi(r.user_id), r.yon === 'inbound' ? 'Gelen' : 'Giden', r.cevaplandi, r.sure, yerel(r.basladi), v.not || null]; } })());
const hatlar = new Map(oku('wa_hat').filter(h => W.hatlar.includes(h.id)).map(h => [h.id, h.ad])), sohbet = new Map(oku('wa_sohbet').filter(s => hatlar.has(s.hat)).map(s => [s.id, s]));
tablo('whatsapp_mesajlari', ['musteri_id', 'kisi', 'telefon', 'hat', 'yon', 'yazan', 'tarih', 'metin'], (function* () { for (const m of oku('wa_mesaj', 'ORDER BY zaman DESC LIMIT 50000')) { const s = sohbet.get(m.sohbet); if (!s) continue; const v = veri(m), id = s.gizli ? null : telden.get(s.tel); if (v.silindi) continue; yield [id ?? null, id ? musteri.get(id) : s.ad || null, s.gizli ? null : '+' + s.tel, hatlar.get(s.hat), m.yon === 'gelen' ? 'Müşteriden' : 'Bizden', m.yon === 'giden' ? (v.ai ? 'AI asistan' : m.gonderen || null) : null, yerel(m.zaman), m.metin || `[${m.tur}]`]; } })());
// ---- satış dosyaları ----
const SD = { taslak: 'Taslak', onayda: 'Yönetici onayında', onayli: 'Onaylandı', red: 'Reddedildi', iptal: 'İptal' }, DD = { bekliyor: 'Onay bekliyor', onayli: 'Onaylandı', red: 'Reddedildi', iptal: 'İptal' };
const satislar = oku('sd_satis').filter(s => gor(s.lead_id)).map(s => ({ ...s, v: veri(s) })), sd = new Map(satislar.map(s => [s.id, s])), odenen = new Map(); for (const d of oku('sd_dekont')) if (d.durum === 'onayli') odenen.set(d.satis, (odenen.get(d.satis) || 0) + d.tutar);
tablo('satis_dosyalari', ['musteri_id', 'musteri', 'proje', 'daire', 'sozlesme_durumu', 'para_birimi', 'satis_bedeli', 'pesinat', 'taksit_sayisi', 'aylik_vade_farki_yuzde', 'toplam_borc', 'odenen', 'kalan', 'hazirlayan', 'onaylayan', 'onay_tarihi', 'olusturma_tarihi'], satislar.map(s => { const p = s.v.plan, o = odenen.get(s.id) || 0; return [...M(s.lead_id), s.v.projeAd, s.v.daire, SD[s.durum], s.v.para, p.bedel / 100, p.pesinat / 100, p.taksit, p.oran, p.toplam / 100, o / 100, (p.toplam - o) / 100, s.v.hazirlayan?.ad, s.durum === 'onayli' ? s.v.karar?.ad : null, s.durum === 'onayli' ? yerel(s.v.karar?.an) : null, yerel(s.olustu)]; }));
const bugun = yerel(Date.now()).slice(0, 10);
tablo('odeme_takvimi', ['musteri_id', 'musteri', 'daire', 'odeme', 'vade', 'tutar', 'odenen', 'para_birimi', 'durum'], (function* () { for (const s of satislar) { if (s.durum === 'iptal') continue; let k = odenen.get(s.id) || 0; for (const t of s.v.plan.satirlar) { const o = Math.min(k, t.tutar); k -= o; yield [...M(s.lead_id), s.v.daire, t.ad, t.tarih, t.tutar / 100, o / 100, s.v.para, o >= t.tutar ? 'Ödendi' : t.tarih < bugun ? 'Gecikti' : o ? 'Kısmen ödendi' : 'Bekliyor']; } } })());
tablo('dekontlar', ['musteri_id', 'musteri', 'daire', 'tutar', 'para_birimi', 'odeme_tarihi', 'durum', 'yukleyen', 'yuklenme_tarihi'], oku('sd_dekont').filter(d => sd.has(d.satis)).map(d => { const s = sd.get(d.satis); return [...M(s.lead_id), s.v.daire, d.tutar / 100, s.v.para, d.tarih, DD[d.durum], veri(d).yukleyen?.ad, yerel(d.olustu)]; }));
tablo('ekip', ['ad', 'rol', 'aktif'], [...kisiler.values()].map(u => [ad(u), { OWNER: 'Şirket sahibi', ADMIN: 'Yönetici', SALES_CONSULTANT: 'Satış danışmanı', CALL_CENTER: 'Çağrı merkezi' }[u.role] || u.role, u.is_active !== false]));
const pj = new Map(oku('pj_bilgi').map(r => [r.proje, veri(r)])), PJ = ['durum', 'konum', 'teslim', 'tapu', 'tipler', 'fiyat', 'ozellik', 'mesafe', 'aciklama'];
tablo('projeler', ['ad', 'aktif', ...PJ], oku('projects').map(r => { const p = veri(r), b = pj.get(String(p.id)) || {}; return [p.name, p.is_active !== false, ...PJ.map(k => b[k] || null)]; }));
if (varMi('fb_kisi') && W.yonetici) { const f = new Map(oku('fb_form').map(r => [r.id, veri(r).ad])); tablo('facebook_formlari', ['form', 'kisi', 'musteri_id', 'durum', 'tarih'], oku('fb_kisi').map(k => [f.get(k.form) || k.form, k.ad, k.lead_id, { yeni: 'Yeni müşteri', kayitli: 'Zaten kayıtlıydı', sorun: 'Kaydedilemedi' }[k.durum], yerel(k.geldi)])); }
// ---- uygulamanın öbür tabloları: içindeki basit alanlar olduğu gibi (yalnız yönetici ya da müşterisi görünen kayıtlar) ----
for (const [t, isim] of [['units', 'daireler'], ['sales', 'eski_satislar'], ['payments', 'eski_odemeler'], ['deals', 'anlasmalar'], ['campaigns', 'kampanyalar'], ['complaints', 'sikayetler'], ['legal_deadlines', 'hukuk_sureleri']]) {
  const l = oku(t, 'LIMIT 50000').map(veri).filter(v => ['units', 'campaigns'].includes(t) || (v.lead_id == null ? W.yonetici : gor(v.lead_id))); if (!l.length) continue; const s = [...new Set(l.slice(0, 300).flatMap(v => Object.keys(v).filter(k => v[k] !== null && typeof v[k] !== 'object' && !/token|secret|password|sifre|data_url/i.test(k))))].slice(0, 45);
  const deger = (v, k) => /_user_id$|^user_id$/.test(k) ? kisi(v[k]) || v[k] : k === 'project_id' ? projeler.get(String(v[k])) || v[k] : /_at$/.test(k) ? yerel(v[k]) : v[k]; tablo(isim, s, l.map(v => s.map(k => deger(v, k))));
}
K.close();
process.send({ tablolar: TABLO });
process.on('message', ({ no, sql }) => {
  try {
    const s = String(sql).trim().replace(/;\s*$/, ''); if (!/^(select|with)\b/i.test(s)) throw new Error('Yalnız SELECT sorgusu çalışır.');
    const satirlar = []; let boy = 0, fazla = false; for (const r of B.prepare(s).iterate()) { const j = JSON.stringify(r); if (satirlar.length >= 200 || boy + j.length > 24000) { fazla = true; break; } boy += j.length; satirlar.push(r); }
    process.send({ no, sonuc: { satir_sayisi: satirlar.length, ...(fazla ? { uyari: 'Sonuç kesildi, daha fazla satır var. Sayı gerekiyorsa COUNT ya da SUM kullan.' } : {}), satirlar } });
  } catch (e) { process.send({ no, sonuc: { hata: String(e.message).slice(0, 400) } }); }
});
});
