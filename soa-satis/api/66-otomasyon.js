// Otomasyonlar: müşteri bir aşamaya gelince görev açar, WhatsApp mesajı yazar ya da sorumlu atar.
// Uygulamanın aşama ucuna dokunmaz: yarım dakikada bir müşterilerin aşamasını son görülenle karşılaştırır.
'use strict';
const D = require('../db');
const { Hata, yonet, cagir, metin } = require('./63-sozlesme').ortak;

D.db.exec(`CREATE TABLE IF NOT EXISTS ot_kural (id TEXT PRIMARY KEY, veri TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ot_son (lead_id TEXT PRIMARY KEY, asama TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS ot_is (id INTEGER PRIMARY KEY, kural TEXT NOT NULL, lead_id TEXT NOT NULL, asama TEXT NOT NULL, zaman INTEGER NOT NULL, durum TEXT NOT NULL, mesaj TEXT DEFAULT '', olustu INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS ot_is_bekleyen ON ot_is(durum, zaman); CREATE INDEX IF NOT EXISTS ot_is_kural ON ot_is(kural, lead_id);
  CREATE TABLE IF NOT EXISTS musteri_karti_statu (lead_id TEXT PRIMARY KEY, statu TEXT NOT NULL);`);
D.calistir("UPDATE ot_is SET durum='hata', mesaj='Sunucu yeniden başlarken yarıda kaldı.' WHERE durum='calisiyor'");
const ARA = Number(process.env.OT_ARA) || 30e3, TOPLU = 30, TUR = { gorev: 'Görev aç', whatsapp: 'WhatsApp mesajı gönder', sms: 'SMS gönder', sorumlu: 'Sorumlu ata' }, GECIKME = [0, 10, 60, 120, 180, 1440, 2880, 4320, 7200, 8640, 10080, 18720, 20160, 41760];
// Hazır kural paketleri: Dorsera'daki takip adımlarının karşılığı. Kurulduktan sonra Kurallar sekmesinde tek tek düzenlenir.
const PAKET = {
  // Yönetimin planı: ilk aramada SMS; 2 saat sonra, ertesi gün, 3. gün, 7. gün ve 15. gün arama; sonra pasif müşteri havuzu.
  ulasilamayan: { asama: 'UNREACHED', ad: 'Ulaşılamayan müşteri takibi', kurallar: [['sms', 0, 'Sayın {ad}, {proje} projemizle ilgili bilgi talebiniz üzerine sizi aradık ancak ulaşamadık. Size uygun bir zamanda {telefon} numarasından bizimle iletişime geçebilirsiniz. {firma}'], ['gorev', 120, 'Ulaşılamadı: 2. arama'], ['gorev', 1440, 'Ulaşılamadı: 3. arama (farklı saatte arayın)'], ['gorev', 2880, 'Ulaşılamadı: 4. arama (3. gün)'], ['gorev', 8640, 'Ulaşılamadı: 5. arama (7. gün)'], ['gorev', 20160, 'Ulaşılamadı: son takip araması (15. gün). Ulaşılamazsa müşteriyi pasife alın']] },
  // Tek plan: danışman 1. gün inceleme, 3. gün itiraz, 5. gün alternatif; 7. gün yönetici sonucu kontrol eder (yoneticiye: görev yöneticiye açılır)
  teklif: { asama: 'OFFER_MADE', ad: 'Teklif takibi', kurallar: [['gorev', 1440, 'Teklif 1. gün: müşteri inceledi mi, arayın'], ['gorev', 4320, 'Teklif 3. gün: itirazları konuşun'], ['sms', 4320, 'Sayın {ad}, size ilettiğimiz teklifle ilgili sorularınız için bize ulaşabilirsiniz. {danışman}'], ['gorev', 7200, 'Teklif 5. gün: alternatif önerin'], ['gorev', 10080, 'Teklif 7. gün: sonucu kontrol edin', 'yonetici']] },
};
const asamalar = () => { let s = []; try { s = require('./50-musteri-karti').sistemAsamalari || []; } catch { /* pano kurulu değil */ } return (D.kvAl('musteri-karti/statuler') || s).map(a => ({ id: a.id, ad: a.ad, renk: a.renk, temel: a.temel })); };
const kurallar = () => D.hepsi('SELECT * FROM ot_kural').map(r => ({ id: r.id, ...JSON.parse(r.veri) })).sort((a, b) => a.olustu - b.olustu);
const koy = ({ id, ...v }) => D.calistir('INSERT INTO ot_kural (id, veri) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET veri=excluded.veri', id, JSON.stringify(v));
const sms = () => { try { return require('./67-sms').sms || null; } catch { return null; } };
// Firma adı ve telefonu SMS ayarından, proje telefonu proje sayfasından
const genel = pid => { let a = {}, p = {}; try { a = require('./67-sms')._kit.ayar(); } catch { /* yok */ } try { p = pid ? require('./65-proje').bilgi(pid) : {}; } catch { /* yok */ } return { firma: a.firma || '', tel: p.tel || a.tel || '' }; };
const retli = id => { try { return require('./65-ret').ret.retMi(id); } catch { return false; } };
// Kural sıraya girdikten sonra müşteri WhatsApp'tan yazdıysa otomatik mesaj gereksizdir
const yazdiMi = (lead, sonra) => { const t = String(lead.contact?.gsm_normalized || '').replace(/\D/g, '').slice(-10); if (t.length < 10) return false; try { return !!D.bir("SELECT 1 FROM wa_mesaj m JOIN wa_sohbet s ON s.id=m.sohbet AND s.hat=m.hat WHERE s.tel LIKE ? AND m.yon='gelen' AND m.zaman>?", '%' + t, sonra); } catch { return false; } };
const wa = () => { try { return require('./60-whatsapp').wa || null; } catch { return null; } };
const patron = () => { const r = D.bir("SELECT veri FROM users WHERE role IN ('OWNER','ADMIN') AND COALESCE(is_active,1)<>0 ORDER BY role='OWNER' DESC LIMIT 1"); if (!r) throw new Hata(500, 'Yönetici hesabı bulunamadı.'); return JSON.parse(r.veri); };
const etkin = id => { const x = id && D.al('users', id); return x && x.is_active !== false ? x : null; };
const isim = u => u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : '';

// Özel sütun, müşterinin asıl aşaması o sütunun bağlı olduğu aşamaysa geçerlidir (panodaki kuralın aynısı)
const temelleri = () => JSON.stringify(Object.fromEntries(asamalar().map(a => [a.id, a.temel])));
const SIMDI = "SELECT l.id, CASE WHEN s.statu IS NOT NULL AND json_extract(?1, '$.\"' || s.statu || '\"') = l.journey_stage THEN s.statu ELSE COALESCE(l.journey_stage,'') END asama FROM leads l LEFT JOIN musteri_karti_statu s ON s.lead_id=l.id";
const taban = () => D.islem(() => { D.calistir('DELETE FROM ot_son'); D.db.prepare('INSERT INTO ot_son (lead_id, asama) SELECT id, asama FROM (' + SIMDI + ')').run(temelleri()); });
function tara() {
  const l = kurallar().filter(k => k.acik); if (!l.length) return;
  const d = D.db.prepare('SELECT x.id, x.asama FROM (' + SIMDI + ') x LEFT JOIN ot_son o ON o.lead_id=x.id WHERE o.asama IS NOT x.asama').all(temelleri()); if (!d.length) return; const an = Date.now();
  D.islem(() => {
    for (const x of d) D.calistir('INSERT INTO ot_son (lead_id, asama) VALUES (?,?) ON CONFLICT(lead_id) DO UPDATE SET asama=excluded.asama', String(x.id), x.asama);
    for (const k of l) {
      const u = d.filter(x => x.asama === k.asama), toplu = u.length > TOPLU; // liste içe aktarılınca yüzlerce kişiye mesaj gitmesin
      if (toplu) D.calistir("INSERT INTO ot_is (kural, lead_id, asama, zaman, durum, mesaj, olustu) VALUES (?,'',?,?,'atlandi',?,?)", k.id, k.asama, an, `${u.length} müşteri aynı anda bu aşamaya geldi (toplu işlem). Kural çalıştırılmadı.`, an);
      else for (const x of u) D.calistir("INSERT INTO ot_is (kural, lead_id, asama, zaman, durum, olustu) VALUES (?,?,?,?,'bekliyor',?)", k.id, String(x.id), x.asama, an + k.gecikme * 60e3, an);
    }
  });
}
// Temas sınırları: müşteri başına günde en çok 1 otomatik satış mesajı ve 2 otomatik arama görevi (arası en az 3 saat).
// Görevler 09.00 ile 18.00 dışına düşerse sonraki sabaha kayar; aynı saate kayan ikinci görev birleştirilir.
const SAAT = 3600e3, gunBasi = t => { const y = new Date(t + 3 * SAAT); return Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate()) - 3 * SAAT; }, MS = () => { try { return require('./65-mesai').mesai; } catch { return null; } },
  // Bir sonraki mesai başlangıcı: gun=0 bugünün açılışı (geçtiyse ya da tatilse sıradaki), gun=1 yarından itibaren ilk açılış
  sabah = (t, gun = 0) => { const m = MS(); if (!m) return gunBasi(t) + gun * 24 * SAAT + 9 * SAAT; for (let i = 0, x = gunBasi(t) + gun * 24 * SAAT; i < 60; i++, x += 24 * SAAT) if (m.gunAcik(x)) return m.gunBas(x); return gunBasi(t) + 24 * SAAT + 9 * SAAT; },
  mBas = () => MS()?.ayar().bas ?? 9, mSon = () => MS()?.ayar().son ?? 18, sa = t => { const y = new Date(t + 3 * SAAT); return y.getUTCHours() + y.getUTCMinutes() / 60; }, kapaliGun = t => { const m = MS(); return !!m && !m.gunAcik(t); };
const turu = i => kurallar().find(x => x.id === i.kural)?.tur, mesajMi = t => t === 'sms' || t === 'whatsapp';
/** Dönen: 0 (şimdi çalışsın), yeni zaman ya da 'birles' */
function sinir(i, k, an) {
  const bugun = D.hepsi("SELECT * FROM ot_is WHERE lead_id=? AND durum='tamam' AND zaman>=? AND id<>?", i.lead_id, gunBasi(an), i.id);
  if (mesajMi(k.tur)) { let sms = 0; try { sms = D.bir("SELECT COUNT(*) n FROM sms_is WHERE lead_id=? AND durum='gitti' AND tur IN ('karsilama','danisman','gelmedi') AND zaman>=?", i.lead_id, gunBasi(an)).n; } catch { /* SMS bölümü yok */ } return sms + bugun.filter(x => mesajMi(turu(x))).length >= 1 ? sabah(an, 1) : 0; }
  if (k.tur !== 'gorev') return 0;
  const s = sa(an), g = bugun.filter(x => turu(x) === 'gorev'), son = Math.max(0, ...g.map(x => x.zaman)); let t = 0;
  if (!process.env.OT_GECE && kapaliGun(an)) t = sabah(an, 1); else if (!process.env.OT_GECE && s < mBas()) t = sabah(an); else if (!process.env.OT_GECE && s >= mSon()) t = sabah(an, 1); else if (g.length >= 2) t = sabah(an, 1); else if (son && an - son < 3 * SAAT) { t = son + 3 * SAAT; if (!process.env.OT_GECE && sa(t) >= mSon()) t = sabah(an, 1); }
  if (t && D.hepsi("SELECT * FROM ot_is WHERE lead_id=? AND durum='bekliyor' AND id<>? AND zaman=?", i.lead_id, i.id, t).some(x => turu(x) === 'gorev')) return 'birles';
  return t;
}
/** WhatsApp mesajı gece gitmez: 09.00 ile 20.00 dışında sabahı bekler (İstanbul saati) */
function gece(t) { const y = new Date(t + 3 * 3600e3), s = y.getUTCHours(); if (s >= 9 && s < 20) return 0; const g = Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate() + (s >= 20 ? 1 : 0), 9); return g - 3 * 3600e3; }
async function yap(i, k, lead) {
  const u = patron(), sorumlu = etkin(lead.sales_assigned_user_id) || etkin(lead.current_assignee_user_id);
  if (k.tur === 'gorev') {
    const kim = etkin(k.kisi) || sorumlu || u, r = await cagir('POST', '/todos', { title: k.metin, due_at: new Date(Date.now() + k.sure * 3600e3).toISOString(), lead_id: lead.id, assigned_user_id: kim.id }, u);
    if ((r.code || 200) >= 300) throw new Hata(502, 'Görev açılamadı: ' + (r.data?.error?.message || r.code)); return `Görev açıldı: ${isim(kim)}`;
  }
  if (k.tur === 'sorumlu') {
    if (k.yalnizBos && sorumlu) return ['atlandi', 'Müşterinin zaten sorumlusu var.']; const l = k.kisiler.map(etkin).filter(Boolean); if (!l.length) throw new Hata(422, 'Kuraldaki kişiler artık etkin değil.');
    const kim = l[(k.sira || 0) % l.length], c = lead.contact || {}, r = await cagir('PATCH', '/leads/' + lead.id, { contact: { first_name: c.first_name, last_name: c.last_name }, project_id: lead.project_id || null, campaign_id: lead.campaign_id || null, lead_source_id: lead.lead_source_id || null, sales_assigned_user_id: kim.id, call_center_assigned_user_id: lead.call_center_assigned_user_id || null }, u);
    if ((r.code || 200) >= 300) throw new Hata(502, 'Sorumlu atanamadı: ' + (r.data?.error?.message || r.code)); const g = kurallar().find(x => x.id === k.id); if (g) koy({ ...g, sira: ((k.sira || 0) + 1) % 1e6 }); return `Sorumlu atandı: ${isim(kim)}`;
  }
  const W = wa(), S = sms(), tel = lead.contact?.gsm_normalized; if (k.tur === 'sms' ? !S?.hazir() : !W) throw new Hata(503, k.tur === 'sms' ? 'SMS hesabı bağlı değil.' : 'WhatsApp bölümü kurulu değil.'); if (!tel) return ['atlandi', 'Müşterinin telefonu yok.'];
  if (k.tur === 'sms' && !S.telYap(tel)) return ['atlandi', 'Müşterinin Türkiye cep telefonu yok.'];
  if (D.bir("SELECT 1 FROM ot_is WHERE kural=? AND lead_id=? AND durum='tamam'", k.id, i.lead_id)) return ['atlandi', 'Bu mesaj müşteriye daha önce gönderilmişti.'];
  const m = k.metin.replace(/\{ad\}/gi, lead.contact.first_name || '').replace(/\{(danışman|danisman)\}/gi, isim(sorumlu)).replace(/\{proje\}/gi, D.al('projects', lead.project_id || '-')?.name || '').replace(/\{firma\}/gi, genel().firma).replace(/\{telefon\}/gi, genel(lead.project_id).tel).replace(/[ \t]+([,.!?])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
  if (k.tur === 'sms') { await S.gonder(tel, m, { lead: lead.id, tur: 'otomasyon' }); return 'SMS gönderildi.'; }
  await W.gonder({ hat: k.hat, tel }, { id: null, first_name: 'Otomasyon', last_name: '', role: 'OWNER' }, { tur: 'metin', metin: m, yol: 'sendText', govde: { text: m }, ai: true }); return 'WhatsApp mesajı gönderildi.';
}
async function calistir() {
  for (const i of D.hepsi("SELECT * FROM ot_is WHERE durum='bekliyor' AND zaman<=? ORDER BY zaman LIMIT 40", Date.now())) {
    const bitir = (durum, mesaj) => D.calistir('UPDATE ot_is SET durum=?, mesaj=?, zaman=? WHERE id=?', durum, metin(mesaj, 300), Date.now(), i.id), k = kurallar().find(x => x.id === i.kural), lead = D.al('leads', i.lead_id);
    if (!k || !k.acik) { bitir('atlandi', 'Kural kapatıldı.'); continue; } if (!lead) { bitir('atlandi', 'Müşteri silinmiş.'); continue; }
    if (D.bir('SELECT asama FROM ot_son WHERE lead_id=?', i.lead_id)?.asama !== i.asama) { bitir('atlandi', 'Müşteri bu aşamadan çıktı.'); continue; }
    if (k.tur !== 'sorumlu' && retli(i.lead_id)) { bitir('atlandi', 'Müşteri satış iletişimi istemiyor.'); continue; } // sorumlu ataması müşteriyle iletişim değildir
    { const kn = { sms: 'sms', whatsapp: 'whatsapp', gorev: 'arama' }[k.tur]; let kp = false; try { kp = !!kn && require('./65-ret').ret.kanalKapali(i.lead_id, kn); } catch { /* yok */ } if (kp) { bitir('atlandi', `Müşteri bu kanaldan (${{ sms: 'SMS', whatsapp: 'WhatsApp', arama: 'arama' }[kn]}) pazarlama iletişimi istemiyor.`); continue; } }
    if (['sms', 'whatsapp'].includes(k.tur) && yazdiMi(lead, i.olustu)) { bitir('atlandi', 'Müşteri bu arada WhatsApp’tan yazdı; mesaj gönderilmedi.'); continue; }
    const g = ['whatsapp', 'sms'].includes(k.tur) && !process.env.OT_GECE ? gece(Date.now()) : 0; if (g) { D.calistir('UPDATE ot_is SET zaman=? WHERE id=?', g, i.id); continue; }
    const e = sinir(i, k, Date.now()); if (e === 'birles') { bitir('atlandi', 'Aynı saate düşen görevle birleştirildi.'); continue; } if (e) { D.calistir('UPDATE ot_is SET zaman=? WHERE id=?', e, i.id); continue; }
    D.calistir("UPDATE ot_is SET durum='calisiyor' WHERE id=?", i.id); // yarıda kesilirse iki kez yapılmaz
    try { const r = await yap(i, k, lead); Array.isArray(r) ? bitir(...r) : bitir('tamam', r); } catch (e) { if (!e.kod) console.warn('Otomasyon:', e); bitir('hata', e.kod ? e.message : 'Beklenmeyen bir sorun oldu.'); }
  }
}
let suren = false;
async function tur() { if (suren) return; suren = true; try { tara(); await calistir(); } catch (e) { console.warn('Otomasyon:', e.message); } finally { suren = false; } }
setInterval(tur, ARA).unref();
setInterval(() => D.calistir("DELETE FROM ot_is WHERE olustu<? AND durum IN ('atlandi','hata')", Date.now() - 90 * 864e5), 864e5).unref();

function oku(b) {
  const a = asamalar().find(x => x.id === b.asama), k = { asama: b.asama, tur: b.tur, gecikme: GECIKME.includes(Number(b.gecikme)) ? Number(b.gecikme) : 0, metin: metin(b.metin, b.tur === 'whatsapp' ? 2000 : b.tur === 'sms' ? 480 : 200) }; if (!a) throw new Hata(422, 'Aşamayı seçin.'); if (!TUR[b.tur]) throw new Hata(422, 'Yapılacak işi seçin.');
  if (k.tur === 'gorev') { if (!k.metin) throw new Hata(422, 'Görevde ne yapılacağını yazın.'); k.kisi = etkin(b.kisi) ? String(b.kisi) : ''; k.sure = Math.min(720, Math.max(1, Math.round(Number(b.sure)) || 24)); }
  if (k.tur === 'whatsapp') { if (!k.metin) throw new Hata(422, 'Gönderilecek mesajı yazın.'); if (!wa()?.hatAl(String(b.hat || ''))) throw new Hata(422, 'Mesajın gideceği WhatsApp hattını seçin.'); k.hat = String(b.hat); }
  if (k.tur === 'sms') { if (!k.metin) throw new Hata(422, 'Gönderilecek mesajı yazın.'); if (!sms()?.hazir()) throw new Hata(422, 'Önce SMS hesabını bağlayın (Otomasyonlar, SMS sekmesi).'); }
  if (k.tur === 'sorumlu') { k.metin = ''; k.kisiler = (Array.isArray(b.kisiler) ? b.kisiler : []).map(String).filter(etkin); if (!k.kisiler.length) throw new Hata(422, 'En az bir kişi seçin.'); k.yalnizBos = b.yalnizBos !== false; }
  return k;
}
// İlk kural açıldığında o anki aşamalar başlangıç sayılır; kural yalnız bundan sonraki geçişlerde çalışır
const degis = fn => { const once = kurallar().some(k => k.acik); if (once) tara(); fn(); if (!once && kurallar().some(k => k.acik)) taban(); };
const yanit = () => ({ asamalar: asamalar(), turler: TUR, sms: !!sms()?.hazir(), hatlar: wa() ? wa().hatlar().map(h => ({ id: h.id, ad: h.ad || h.numara })) : [], kurallar: kurallar().map(({ sira, ...k }) => ({ ...k, sayi: D.bir("SELECT COUNT(*) n FROM ot_is WHERE kural=? AND durum='tamam'", k.id).n })),
  gecmis: D.hepsi('SELECT * FROM ot_is ORDER BY id DESC LIMIT 100').map(i => { const l = i.lead_id && D.al('leads', i.lead_id); return { ...i, musteri: l ? isim(l.contact) || 'Adsız' : '' }; }) });
module.exports = [
  ['GET', '/otomasyon', yonet(({ ok }) => ok(yanit()))],
  ['POST', '/otomasyon', yonet(({ b, ok }) => { const k = oku(b); if (kurallar().length >= 100) throw new Hata(422, 'En çok 100 kural eklenebilir.'); degis(() => koy({ id: D.uuid(), ...k, acik: true, sira: 0, olustu: Date.now() })); return ok(yanit()); })],
  ['PUT', '/otomasyon/:id', yonet(({ p, b, ok }) => { const e = kurallar().find(k => k.id === p.id); if (!e) throw new Hata(404, 'Kural bulunamadı.'); const y = Object.keys(b).length === 1 && typeof b.acik === 'boolean' ? { ...e, acik: b.acik } : { ...oku(b), id: e.id, acik: e.acik, sira: e.sira, olustu: e.olustu }; degis(() => koy(y)); return ok(yanit()); })],
  ['POST', '/otomasyon/paket/:ad', yonet(({ p, ok }) => {
    const P = PAKET[p.ad], var_ = kurallar(); if (!P) throw new Hata(404, 'Paket bulunamadı.'); if (!asamalar().some(a => a.id === P.asama)) throw new Hata(422, 'Bu paketin aşaması panoda yok.'); let n = 0, atla = 0;
    degis(() => { for (const [tur, gecikme, m, kime] of P.kurallar) { if (var_.some(k => k.asama === P.asama && k.tur === tur && k.gecikme === gecikme)) continue; if (tur === 'sms' && !sms()?.hazir()) { atla++; continue; } koy({ id: D.uuid(), asama: P.asama, tur, gecikme, metin: m, ...(tur === 'gorev' ? { kisi: kime === 'yonetici' ? patron().id : '', sure: 24 } : {}), acik: true, sira: 0, olustu: Date.now() + n }); n++; } });
    return ok({ ...yanit(), paket: { eklenen: n, smsAtlandi: atla } });
  })],
  ['DELETE', '/otomasyon/:id', yonet(({ p, ok }) => { D.calistir('DELETE FROM ot_kural WHERE id=?', p.id); return ok(yanit()); })],
];
module.exports._test = { tur, gece, tara };
