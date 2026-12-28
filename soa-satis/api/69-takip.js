// Hazır otomasyonların zamana bağlı olanları: lead dağıtımı, ilk arama/sıcak/soğuk uyarıları, satış sonrası hatırlatmalar, raporlar.
// Ayarları ve açık/kapalı durumu 67-sms.js tutar (Otomasyonlar > Hazır otomasyonlar). Her iş sms_is tablosuna anahtarıyla yazılır; aynı iş iki kez yapılmaz.
// Müşteri ataması ve görev, uygulamanın kendi uçlarıyla yapılır; bildirim uygulamanın bildirim tablosuna eklenir.
'use strict';
const D = require('../db');
const { cagir } = require('./63-sozlesme').ortak;
const K = () => require('./67-sms')._kit;
const ARA = Number(process.env.TK_ARA) || 60e3, SAAT = 3600e3, GUN = 864e5;
const ad = c => [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || 'Adsız';
const etkin = id => { const u = id && D.al('users', id); return u && u.is_active !== false ? u : null; };
const yoneticiler = () => D.hepsi("SELECT veri FROM users WHERE role IN ('OWNER','ADMIN') AND COALESCE(is_active,1)<>0").map(r => JSON.parse(r.veri));
const sahipler = () => D.hepsi("SELECT veri FROM users WHERE role='OWNER' AND COALESCE(is_active,1)<>0").map(r => JSON.parse(r.veri));
/** Satış yöneticisi (Hazır otomasyonlar sayfasında seçilir); seçilmediyse yöneticiler */
const satisYon = () => { const l = (K().ayar().satisYoneticisi || []).map(etkin).filter(Boolean); return l.length ? l : yoneticiler(); };
// İzinler: izinli danışmana müşteri verilmez. Tablo Dağıtım sayfasından yönetilir.
D.db.exec("CREATE TABLE IF NOT EXISTS tk_izin (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, tur TEXT NOT NULL, bas TEXT NOT NULL, son TEXT NOT NULL, aciklama TEXT NOT NULL DEFAULT '', ekleyen TEXT NOT NULL DEFAULT '', olustu INTEGER NOT NULL)");
try { D.db.exec("ALTER TABLE tk_izin ADD COLUMN devir TEXT NOT NULL DEFAULT ''"); D.db.exec("ALTER TABLE tk_izin ADD COLUMN devredilen TEXT NOT NULL DEFAULT ''"); } catch { /* sütunlar var */ }
// Pasif havuz: ulaşılamayan takibi biten müşteriler. Otomasyonlar bunlara dokunmaz; Dağıtım sayfasından yeniden verilebilir.
D.db.exec('CREATE TABLE IF NOT EXISTS tk_pasif (lead_id TEXT PRIMARY KEY, neden TEXT NOT NULL, eski TEXT NOT NULL DEFAULT \'\', zaman INTEGER NOT NULL)');
const izinli = (id, an = Date.now()) => { const g = gunStr(an); return !!D.bir('SELECT 1 FROM tk_izin WHERE user_id=? AND bas<=? AND son>=?', String(id), g, g); };
const musait = l => l.map(etkin).filter(u => u && !izinli(u.id));
// Çalışma takvimi (mesai, tatil, vardiya, proje grubu); modül yoksa her zaman açık sayılır
const M = () => { try { return require('./65-mesai').mesai; } catch { return { acik: () => true, gunBas: an => an, kisiAcik: () => true, vardiyada: () => true, gunAcik: () => true, grup: () => null }; } };
// Günlük işler mesai başlamadan ve kapalı günlerde (tatil, çalışılmayan gün) yapılmaz
const mesaiOncesi = an => !process.env.TK_MESAISIZ && (!M().gunAcik(an) || an < M().gunBas(an));
const calisan = (l, an) => musait(l).filter(u => (process.env.TK_MESAISIZ ? M().vardiyada(u.id, an) : M().kisiAcik(u.id, an))); // izinli değil ve şu an vardiyasında
const yapildi = k => !!D.bir('SELECT 1 FROM sms_is WHERE anahtar=?', k);
const kayit = (anahtar, tur, lead, yazi, mesaj, durum = 'gitti') => D.calistir("INSERT OR IGNORE INTO sms_is (anahtar, tur, lead_id, tel, metin, durum, mesaj, zaman, olustu) VALUES (?,?,?,'',?,?,?,?,?)", anahtar, tur, String(lead || ''), String(yazi).slice(0, 480), durum, mesaj, Date.now(), Date.now());
const gunStr = (t, n = 0) => new Date(K().yerel(t).getTime() + n * GUN).toISOString().slice(0, 10);
/** Günün başı/sonu (İstanbul) UTC zaman damgası olarak */
const aralik = g => { const b = Date.parse(g + 'T00:00:00Z') - 3 * SAAT; return [new Date(b).toISOString(), new Date(b + GUN).toISOString()]; };

/** Kişilere uygulama içi bildirim; aynı anahtar bir kez */
function bildir(anahtar, tur, kisiler, baslik, govde, yol, lead) {
  if (yapildi(anahtar)) return false; const l = [...new Map(kisiler.filter(Boolean).map(u => [u.id, u])).values()]; if (!l.length) return false;
  for (const u of l) D.koy('notifications', { id: D.uuid(), created_at: D.iso(), user_id: u.id, kind: 'AUTOMATION', title: baslik, body: govde, link_path: yol || null, is_read: false });
  kayit(anahtar, tur, lead, `${baslik}: ${govde}`, `Bildirim: ${l.map(K().isim).join(', ')}`); return true;
}
const gorev = (anahtar, tur, lead, satisci, yazi) => K().gorevAc(anahtar, tur, { lead, satisci, yazi });
async function ata(lead, kim) {
  const c = lead.contact || {}, r = await cagir('PATCH', '/leads/' + lead.id, { contact: { first_name: c.first_name, last_name: c.last_name }, project_id: lead.project_id || null, campaign_id: lead.campaign_id || null, lead_source_id: lead.lead_source_id || null, sales_assigned_user_id: kim.id, call_center_assigned_user_id: lead.call_center_assigned_user_id || null }, K().patron());
  return (r.code || 200) < 300;
}
const RETSIZ = ' AND id NOT IN (SELECT lead_id FROM ot_ret) AND id NOT IN (SELECT lead_id FROM tk_pasif)'; // iletişim istemeyenler ve pasif havuzdakiler dağıtılmaz, aranmaz
try { require('./65-ret'); } catch { /* tablo 65-ret.js ile gelir */ }
const HAVUZ = "SELECT veri FROM leads WHERE COALESCE(is_active,1)<>0" + RETSIZ + " AND COALESCE(sales_user,'')='' AND COALESCE(journey_stage,'NEW_LEAD') NOT IN ('LOST','SALE_COMPLETED','UNREACHED') ORDER BY (COALESCE(journey_stage,'NEW_LEAD')='NEW_LEAD') DESC, created_at DESC LIMIT ?";
const HAVUZ_YENI = HAVUZ.replace("NOT IN ('LOST','SALE_COMPLETED','UNREACHED')", "='NEW_LEAD'"); // gün içi doldurma yalnız hiç aranmamışları verir
const yerine = (m, lead) => K().doldur(m, { lead }).yazi;

const sonIslem = lead => { const r = D.bir('SELECT veri FROM events WHERE lead_id=? ORDER BY created_at DESC LIMIT 1', String(lead)); if (!r) return 'kayıt yok'; const e = JSON.parse(r.veri); return `${String(e.summary || e.event_type || '').slice(0, 80)} (${K().gun(e.created_at).split('-').reverse().join('.')})`; };
const durumYaz = (k, d) => { const e = D.bir('SELECT d FROM sms_son WHERE k=?', k)?.d; if (e !== d) D.calistir('INSERT OR REPLACE INTO sms_son (k, d) VALUES (?,?)', k, d); return e; };

const IS = {
  // ---- lead dağıtımı ----
  async dagitAninda(a, an) {
    if (!process.env.TK_MESAISIZ && !M().acik(an)) return; // mesai dışında gelen müşteri sabah dağıtılır
    const genel = calisan(a.kisiler, an), g = gunStr(an), bugun = id => D.bir("SELECT COUNT(*) n FROM sms_is WHERE tur='dagitAninda' AND anahtar LIKE ? AND durum='gitti'", `dagitAninda:${g}:${id}:%`).n;
    let sira = D.bir("SELECT COUNT(*) n FROM sms_is WHERE tur='dagitAninda'").n;
    for (const r of D.hepsi("SELECT veri FROM leads WHERE COALESCE(is_active,1)<>0" + RETSIZ + " AND COALESCE(sales_user,'')='' AND COALESCE(journey_stage,'NEW_LEAD')='NEW_LEAD' AND created_at>=? ORDER BY created_at LIMIT 100", new Date(an - GUN).toISOString())) {
      const l = JSON.parse(r.veri), ozel = M().grup(l.project_id), kisiler = ozel ? calisan(ozel, an) : genel, uygun = kisiler.filter(u => bugun(u.id) < a.sayi); if (!uygun.length) continue; if (D.bir('SELECT 1 FROM sms_is WHERE lead_id=? AND tur=?', l.id, 'dagitAninda')) continue;
      const u = uygun[sira++ % uygun.length]; if (await ata(l, u)) kayit(`dagitAninda:${g}:${u.id}:${l.id}`, 'dagitAninda', l.id, `${ad(l.contact)}: ${K().isim(u)} adlı danışmana verildi`, 'Otomatik dağıtım.');
    }
  },
  async dagitGunluk(a, an, y) {
    const g = gunStr(an), anahtar = `dagitGunluk:${g}`; if (mesaiOncesi(an) || yapildi(anahtar)) return; const kisiler = musait(a.kisiler); if (!kisiler.length) return;
    kayit(anahtar, 'dagitGunluk', '', 'Günlük dağıtım', 'Başladı', 'calisiyor'); const havuz = D.hepsi(HAVUZ, Math.min(300, kisiler.length * a.sayi)).map(r => JSON.parse(r.veri)), say = new Map(kisiler.map(u => [u.id, 0])); let n = 0;
    for (let i = 0; i < havuz.length; i++) { const u = kisiler[i % kisiler.length]; if (await ata(havuz[i], u)) { say.set(u.id, say.get(u.id) + 1); n++; } }
    D.calistir("UPDATE sms_is SET durum='gitti', metin=?, mesaj=? WHERE anahtar=?", `${n} müşteri dağıtıldı`, n ? kisiler.map(u => `${K().isim(u)} ${say.get(u.id)}`).join(', ') : 'Havuzda sorumlusu olmayan müşteri yok.', anahtar);
  },
  async dagitDoldur(a, an, y) {
    if (!process.env.TK_MESAISIZ && !M().acik(an)) return; const g = gunStr(an);
    for (const u of musait(a.kisiler)) {
      if (D.bir("SELECT COUNT(*) n FROM leads WHERE sales_user=? AND COALESCE(is_active,1)<>0 AND journey_stage='NEW_LEAD'", u.id).n > a.sayi) continue;
      const tur = D.bir("SELECT COUNT(*) n FROM sms_is WHERE tur='dagitDoldur' AND anahtar LIKE ?", `dagitDoldur:${u.id}:${g}:%`).n; if (tur >= 5) continue;
      const havuz = D.hepsi(HAVUZ_YENI, a.sayi2).map(r => JSON.parse(r.veri)); if (!havuz.length) return; let n = 0; for (const l of havuz) if (await ata(l, u)) n++;
      kayit(`dagitDoldur:${u.id}:${g}:${tur + 1}`, 'dagitDoldur', '', `${K().isim(u)} listesine ${n} müşteri eklendi`, 'Liste azalmıştı.');
    }
  },
  async havuzGeri(a, an, y, S) {
    if (mesaiOncesi(an)) return; const kisiler = musait(a.kisiler), g = gunStr(an); if (!kisiler.length) return;
    let kalan = 50 - D.bir("SELECT COUNT(*) n FROM sms_is WHERE tur='havuzGeri' AND olustu>=?", Date.parse(aralik(g)[0])).n, sira = D.bir("SELECT COUNT(*) n FROM sms_is WHERE tur='havuzGeri'").n;
    for (const r of D.hepsi("SELECT veri FROM leads WHERE journey_stage='UNREACHED' AND COALESCE(is_active,1)<>0" + RETSIZ + ' ORDER BY updated_at LIMIT 2000')) {
      if (kalan <= 0) break; const l = JSON.parse(r.veri), t = Date.parse(l.pipeline_stage_updated_at || l.last_event_at || l.updated_at || l.created_at), anahtar = `havuzGeri:${l.id}:${l.pipeline_stage_updated_at || ''}`;
      if (!(an - t >= a.sayi * GUN) || yapildi(anahtar)) continue; const aday = kisiler.filter(u => u.id !== l.sales_assigned_user_id), u = (aday.length ? aday : kisiler)[sira++ % (aday.length || kisiler.length)];
      if (!(await ata(l, u))) { kayit(anahtar, 'havuzGeri', l.id, ad(l.contact), 'Atanamadı.', 'hata'); continue; }
      kayit(anahtar, 'havuzGeri', l.id, `${ad(l.contact)}: ${K().isim(u)} adlı danışmana verildi`, 'Ulaşılamayanlar havuzundan.'); await gorev(`havuzGeriG:${l.id}:${l.pipeline_stage_updated_at || ''}`, 'havuzGeri', { ...l, sales_assigned_user_id: u.id }, u.id, yerine(S.havuzGeri.metin, l)); kalan--;
    }
  },
  // ---- arama ve takip ----
  // Süreler ayarlanır. Danışmana uyarı, satış yöneticisine bildirim, sonra otomatik yeniden dağıtım. Arama kaydedilince durur.
  async ilkArama(a, an, y) {
    if (!process.env.TK_MESAISIZ && !M().acik(an)) return; const dokuz = process.env.TK_MESAISIZ ? 0 : M().gunBas(an), SY = satisYon(), havuz = calisan(a.kisiler || [], an); let sira = D.bir("SELECT COUNT(*) n FROM sms_is WHERE tur='ilkArama' AND anahtar LIKE '%:devir'").n;
    for (const r of D.hepsi("SELECT veri FROM leads WHERE journey_stage='NEW_LEAD' AND COALESCE(is_active,1)<>0" + RETSIZ + ' AND created_at>=? AND created_at<=?', new Date(an - GUN).toISOString(), new Date(an - 2 * 60e3).toISOString())) {
      const l = JSON.parse(r.veri); if (l.last_event_at && Date.parse(l.last_event_at) > Date.parse(l.created_at) + 60e3) continue; // arama ya da başka bir işlem kaydedilmiş
      const dk = (an - Math.max(Date.parse(l.created_at), dokuz)) / 60e3, kim = etkin(l.sales_assigned_user_id) || etkin(l.current_assignee_user_id), m = ad(l.contact), yol = '/leads/' + l.id, k = n => `ilkArama:${l.id}:${n}`; // mesai dışında gelen için süre 09.00'da başlar
      if (!kim) { if (dk >= 2) bildir(k('atama'), 'ilkArama', SY, 'Yeni müşteri atanmadı', `${m} sorumlusuz bekliyor.`, '/dagitim', l.id); continue; }
      if (dk >= a.sayi3) {
        if (yapildi(k('devir'))) continue; const aday = havuz.filter(u => u.id !== kim.id);
        if (!aday.length) { bildir(k('devir'), 'ilkArama', [...SY, ...sahipler()], `Müşteri ${a.sayi3} dakikadır aranmadı`, `${m}, danışman ${K().isim(kim)}. Aktarılacak başka danışman yok; Dağıtım sayfasından elle verebilirsiniz.`, '/dagitim', l.id); continue; }
        const yeni = aday[sira++ % aday.length]; if (!(await ata(l, yeni))) continue;
        kayit(k('devir'), 'ilkArama', l.id, `${m}: ${K().isim(kim)} aramadı, ${K().isim(yeni)} adlı danışmana aktarıldı`, `Otomatik yeniden dağıtım (${a.sayi3} dakika).`);
        bildir(k('devirB'), 'ilkArama', [...SY, ...sahipler(), yeni], 'Müşteri başka danışmana aktarıldı', `${m}: ${K().isim(kim)} ${a.sayi3} dakikada aramadı, müşteri ${K().isim(yeni)} adlı danışmana verildi.`, yol, l.id);
      } else if (dk >= a.sayi2) bildir(k('yonetici'), 'ilkArama', SY, `Müşteri ${a.sayi2} dakikadır aranmadı`, `${m}, danışman ${K().isim(kim)}.`, yol, l.id);
      else if (dk >= a.sayi) bildir(k('danisman'), 'ilkArama', [kim], `Yeni müşteriniz ${a.sayi} dakikadır bekliyor`, `${m} hâlâ aranmadı.`, yol, l.id);
    }
  },
  async sicak(a, an) { // son işlem günü tam "sayi" gün önceye denk gelenler: her sessizlik döneminde bir kez
    const [b, s] = aralik(gunStr(an, -a.sayi));
    for (const r of D.hepsi("SELECT veri FROM leads WHERE journey_stage IN ('APPOINTMENT_SET','CAME_TO_OFFICE','OFFER_MADE') AND COALESCE(is_active,1)<>0" + RETSIZ + " AND COALESCE(last_event_at, created_at)>=? AND COALESCE(last_event_at, created_at)<? LIMIT 200", b, s)) { const l = JSON.parse(r.veri); await gorev(`sicak:${l.id}:${l.last_event_at || l.created_at}`, 'sicak', l, l.sales_assigned_user_id || l.current_assignee_user_id, yerine(a.metin, l)); }
  },
  soguk(a, an) {
    const [b, s] = aralik(gunStr(an, -a.sayi));
    for (const r of D.hepsi("SELECT veri FROM leads WHERE journey_stage IN ('NEW_LEAD','CONTACTED') AND COALESCE(is_active,1)<>0" + RETSIZ + " AND COALESCE(last_event_at, created_at)>=? AND COALESCE(last_event_at, created_at)<? LIMIT 200", b, s)) {
      const l = JSON.parse(r.veri), u = etkin(l.sales_assigned_user_id) || etkin(l.current_assignee_user_id); bildir(`soguk:${l.id}:${l.last_event_at || l.created_at}`, 'soguk', u ? [u] : yoneticiler(), 'Soğuyan müşteri', `${yerine(a.metin, l)} (${a.sayi} gün)`, '/leads/' + l.id, l.id);
    }
  },
  // ---- randevu ----
  async randevuTeyit(a, an) {
    const teyitli = r => r.confirmation_status === 'confirmed';
    for (const row of D.hepsi("SELECT veri FROM appointments WHERE status='PLANNED' AND scheduled_at>? AND scheduled_at<=?", new Date(an).toISOString(), new Date(an + 24 * SAAT).toISOString())) {
      const r = JSON.parse(row.veri), l = D.al('leads', r.lead_id); if (!l || teyitli(r)) continue; const x = K().doldur(a.metin, { lead: l, r });
      await K().gorevAc(`randevuTeyit:${r.id}:${r.scheduled_at}`, 'randevuTeyit', { lead: l, satisci: r.assigned_user_id || l.sales_assigned_user_id, yazi: x.yazi });
      if (Date.parse(r.scheduled_at) - an <= 12 * SAAT) bildir(`randevuTeyit12:${r.id}:${r.scheduled_at}`, 'randevuTeyit', yoneticiler(), 'Randevu hâlâ teyit edilmedi', `${ad(l.contact)}: ${K().doldur('{tarih} saat {saat}', { lead: l, r }).yazi}, danışman ${K().isim(etkin(r.assigned_user_id) || etkin(l.sales_assigned_user_id)) || 'yok'}.`, '/leads/' + l.id, l.id);
    }
    // teyit geldiyse, randevu ertelendiyse ya da iptal edildiyse açık teyit görevi kapanır
    for (const i of D.hepsi("SELECT anahtar FROM sms_is WHERE tur='randevuTeyit' AND ref IS NOT NULL AND olustu>?", an - 3 * GUN)) { const [, rid, ...z] = i.anahtar.split(':'), r = D.al('appointments', rid); if (!r || r.status !== 'PLANNED' || r.scheduled_at !== z.join(':')) await K().gorevKapat(i.anahtar, 'randevu değişti'); else if (teyitli(r)) await K().gorevKapat(i.anahtar, 'teyit alındı'); }
  },
  katilim(a, an) {
    for (const row of D.hepsi("SELECT veri FROM appointments WHERE status='PLANNED' AND scheduled_at>=? AND scheduled_at<=?", new Date(an - 3 * SAAT).toISOString(), new Date(an - 15 * 60e3).toISOString())) {
      const r = JSON.parse(row.veri), l = D.al('leads', r.lead_id); if (!l) continue; const dk = (an - Date.parse(r.scheduled_at)) / 60e3, kim = etkin(r.assigned_user_id) || etkin(l.sales_assigned_user_id), ne = `${ad(l.contact)}: ${K().doldur('saat {saat}', { lead: l, r }).yazi} randevusu için “Geldi” ya da “Gelmedi” girilmedi.`;
      if (kim) bildir(`katilim:${r.id}:${r.scheduled_at}:15`, 'katilim', [kim], 'Müşteri randevuya geldi mi?', ne, '/leads/' + l.id, l.id);
      if (dk >= 30) bildir(`katilim:${r.id}:${r.scheduled_at}:30`, 'katilim', yoneticiler(), 'Randevu sonucu girilmedi', `${ne} Danışman ${K().isim(kim) || 'yok'}.`, '/leads/' + l.id, l.id);
    }
  },
  async gelmediGorev(a, an) {
    for (const row of D.hepsi("SELECT veri FROM appointments WHERE status='NO_SHOW' AND scheduled_at>=?", new Date(an - GUN).toISOString())) {
      const r = JSON.parse(row.veri), k = 'gz:' + r.id, ilk = D.bir('SELECT d FROM sms_son WHERE k=?', k); if (!ilk) { D.calistir('INSERT OR REPLACE INTO sms_son (k, d) VALUES (?,?)', k, String(an)); continue; } // "gelmedi" işaretinin görüldüğü an
      const anahtar = `gelmediGorev:${r.id}`; if (an - Number(ilk.d) < 2 * SAAT || yapildi(anahtar)) continue; const l = D.al('leads', r.lead_id); if (!l) continue;
      if (D.bir("SELECT 1 FROM appointments WHERE lead_id=? AND status='PLANNED' AND scheduled_at>?", r.lead_id, new Date(an).toISOString())) { kayit(anahtar, 'gelmediGorev', l.id, ad(l.contact), 'Yeni randevu alınmış; görev açılmadı.', 'atlandi'); continue; }
      await gorev(anahtar, 'gelmediGorev', l, r.assigned_user_id || l.sales_assigned_user_id, yerine(a.metin, l));
    }
  },
  // ---- satış sonrası ----
  // ---- geciken ödeme: finans sorumlusuna "müşteriyi arayın" görevi ve bildirimi ----
  async gecikmeFinans(a, an, y) {
    if (!process.env.TK_MESAISIZ && y.getUTCHours() < 10) return; const kisiler = musait(a.kisiler); if (!kisiler.length) return; const hedef = gunStr(an, -a.sayi);
    for (const r of D.hepsi("SELECT veri FROM payments WHERE status IN ('PENDING','OVERDUE') AND sale_id IS NOT NULL AND due_at>=? AND due_at<?", gunStr(Date.parse(hedef), -2), gunStr(Date.parse(hedef), 2))) {
      const o = JSON.parse(r.veri); if (K().gun(o.due_at) !== hedef) continue; const s = D.al('sales', o.sale_id); if (!s || (s.approval_status && s.approval_status !== 'APPROVED') || s.payment_status === 'REFUNDED') continue;
      const lead = D.al('leads', s.lead_id || '-'), m = ad({ first_name: s.customer_first_name || lead?.contact?.first_name, last_name: s.customer_last_name || lead?.contact?.last_name }), tutar = `${Number(o.amount).toLocaleString('tr-TR')} ${o.currency || 'TRY'}`, vade = hedef.split('-').reverse().join('.'), tel = lead?.contact?.gsm_normalized || '';
      const kim = kisiler[(D.bir("SELECT COUNT(*) n FROM sms_is WHERE tur='gecikmeFinans' AND anahtar LIKE 'gecikmeFinansG:%'").n) % kisiler.length]; // birden çok kişi seçildiyse sırayla
      if (lead) await gorev(`gecikmeFinansG:${o.id}`, 'gecikmeFinans', lead, kim.id, `Geciken ödeme: ${m}${s.flat_identity_no ? ', ' + s.flat_identity_no : ''}. ${vade} vadeli ${tutar} ödenmedi (${a.sayi} gün). Müşteriyi arayın.`);
      bildir(`gecikmeFinans:${o.id}`, 'gecikmeFinans', [kim], 'Geciken ödeme: müşteriyi arayın', `${m}${tel ? ' (' + tel + ')' : ''}, ${s.flat_identity_no || ''}: ${tutar}, vade ${vade}, ${a.sayi} gün gecikti. Son işlem: ${sonIslem(s.lead_id)}`, '/sales/' + s.id, s.lead_id);
    }
  },
  gecikmeKademe(a, an, y) {
    if (!process.env.TK_MESAISIZ && y.getUTCHours() < 10) return; const bugun = gunStr(an);
    for (const [n, baslik, yol, kime] of [[7, 'Ödeme 7 gündür gecikmiş', null, satisYon()], [15, 'Ödeme 15 gündür gecikmiş', null, [...satisYon(), ...sahipler()]], [a.sayi, `Ödeme ${a.sayi} gündür gecikmiş: hukuka devredin`, '/hukuk', sahipler()]]) {
      const hedef = gunStr(an, -n);
      for (const r of D.hepsi("SELECT veri FROM payments WHERE status IN ('PENDING','OVERDUE') AND sale_id IS NOT NULL AND due_at>=? AND due_at<?", gunStr(Date.parse(hedef), -2), gunStr(Date.parse(hedef), 2))) {
        const o = JSON.parse(r.veri); if (K().gun(o.due_at) !== hedef) continue; const s = D.al('sales', o.sale_id); if (!s || (s.approval_status && s.approval_status !== 'APPROVED') || s.payment_status === 'REFUNDED') continue;
        bildir(`gecikmeKademe:${o.id}:${n}`, 'gecikmeKademe', kime, baslik, `${ad({ first_name: s.customer_first_name, last_name: s.customer_last_name })}, ${s.flat_identity_no || ''}: ${Number(o.amount).toLocaleString('tr-TR')} ${o.currency || 'TRY'}, vade ${hedef.split('-').reverse().join('.')}. Son işlem: ${sonIslem(s.lead_id)}`, yol || '/sales/' + s.id, s.lead_id);
      }
    } void bugun;
  },
  async anket(a, an) {
    for (const n of [30, 90]) { const hedef = gunStr(an, -n);
      for (const r of D.hepsi("SELECT veri FROM sales WHERE approval='APPROVED' AND stage IN ('SOLD','COLLECTED','CONTRACT_SIGNED')")) {
        const s = JSON.parse(r.veri), t = s.sold_at || s.contract_at || s.decided_at || s.created_at; if (!t || K().gun(t) !== hedef || s.payment_status === 'REFUNDED') continue; const l = D.al('leads', s.lead_id); if (!l) continue;
        await gorev(`anket:${s.id}:${n}`, 'anket', l, s.salesperson_user_id || l.sales_assigned_user_id, `${yerine(a.metin, l)} (${n}. gün)`);
      } }
  },
  hukuk(a, an) {
    const bugun = gunStr(an);
    for (const r of D.hepsi("SELECT veri FROM legal_deadlines WHERE status='OPEN'")) {
      const h = JSON.parse(r.veri); if (!h.due_at) continue; const son = K().gun(h.due_at), once = gunStr(Date.parse(son + 'T12:00:00Z') - 3 * SAAT, -(Number(h.remind_days_before) || 3)), kim = [...yoneticiler(), etkin(h.created_by_id), etkin(h.assigned_user_id)];
      if (bugun === once) bildir(`hukuk:${h.id}:once:${son}`, 'hukuk', kim, 'Hukuki süre yaklaşıyor', `${h.title || 'Süre'}: son gün ${son.split('-').reverse().join('.')}`, '/hukuk', h.lead_id);
      if (bugun === son) bildir(`hukuk:${h.id}:son:${son}`, 'hukuk', kim, 'Hukuki sürenin son günü', `${h.title || 'Süre'}: bugün doluyor`, '/hukuk', h.lead_id);
    }
  },
  sikayet(a, an) {
    for (const r of D.hepsi("SELECT veri FROM complaints WHERE status NOT IN ('CLOSED','RESOLVED','CANCELLED') AND created_at<? AND created_at>?", new Date(an - a.sayi * SAAT).toISOString(), new Date(an - 30 * GUN).toISOString())) {
      const x = JSON.parse(r.veri); if (x.first_response_at) continue; bildir(`sikayet:${x.id}`, 'sikayet', yoneticiler(), 'Şikâyete yanıt verilmedi', `${x.customer_name || 'Müşteri'}: ${x.subject || 'Şikâyet'} (${a.sayi} saati geçti)`, '/sikayetler', x.lead_id);
    }
  },
  // ---- izin: açık görevlerin geçici devri (izin başlarken devredilir, bitince hâlâ açık olanlar geri döner) ----
  izinDevir(a, an) {
    const g = gunStr(an);
    for (const i of D.hepsi("SELECT * FROM tk_izin WHERE devir<>'' AND bas<=? AND son>=? AND devredilen=''", g, g)) {
      const kim = etkin(i.devir); if (!kim) continue; const l = [];
      for (const r of D.hepsi("SELECT id FROM todos WHERE user_id=? AND status='OPEN' LIMIT 500", i.user_id)) { const t = D.al('todos', r.id); if (!t) continue; D.koy('todos', { ...t, assigned_user_id: kim.id }); l.push(t.id); }
      D.calistir('UPDATE tk_izin SET devredilen=? WHERE id=?', JSON.stringify(l), i.id);
      if (l.length) bildir(`izinDevir:${i.id}`, 'izinDevir', [kim], 'Size görev devredildi', `${K().isim(D.al('users', i.user_id))} izinde (${i.bas.split('-').reverse().join('.')} – ${i.son.split('-').reverse().join('.')}); ${l.length} açık görevi size geçti.`, '/work', '');
    }
    for (const i of D.hepsi("SELECT * FROM tk_izin WHERE devir<>'' AND son<? AND devredilen NOT IN ('', 'geri')", g)) {
      let n = 0; try { for (const id of JSON.parse(i.devredilen)) { const t = D.al('todos', id); if (t && t.status === 'OPEN' && t.assigned_user_id === i.devir) { D.koy('todos', { ...t, assigned_user_id: i.user_id }); n++; } } } catch { /* kayıt bozuk */ }
      D.calistir("UPDATE tk_izin SET devredilen='geri' WHERE id=?", i.id); const sahip = etkin(i.user_id);
      if (n && sahip) bildir(`izinGeri:${i.id}`, 'izinDevir', [sahip], 'Görevleriniz geri döndü', `İzniniz bitti; devredilen görevlerden hâlâ açık olan ${n} tanesi yeniden sizde.`, '/work', '');
    }
  },
  // ---- onaylı satışta tutar, kapora ya da daire değişirse satış yeniden onaya düşer ----
  yenidenOnay() { try { require('./75-onay-talep').yenidenOnay(); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } },
  // ---- pasif havuz: ulaşılamayan aşamasında "sayi" gündür işlem görmeyen müşteri pasife alınır ----
  pasifHavuz(a, an, y) {
    if (y.getUTCHours() < 9) return; let n = 0;
    for (const r of D.hepsi("SELECT veri FROM leads WHERE journey_stage='UNREACHED' AND COALESCE(is_active,1)<>0 AND id NOT IN (SELECT lead_id FROM tk_pasif)" + RETSIZ + ' ORDER BY updated_at LIMIT 3000')) {
      const l = JSON.parse(r.veri), t = Date.parse(l.last_event_at || l.pipeline_stage_updated_at || l.updated_at || l.created_at); if (!(an - t >= a.sayi * GUN)) continue; if (n >= 200) break;
      D.calistir('INSERT OR IGNORE INTO tk_pasif (lead_id, neden, eski, zaman) VALUES (?,?,?,?)', l.id, `Ulaşılamadı; ${a.sayi} gündür işlem yok`, l.sales_assigned_user_id || '', an);
      try { D.calistir("UPDATE ot_is SET durum='iptal', mesaj='Müşteri pasif havuza alındı' WHERE lead_id=? AND durum='bekliyor'", l.id); } catch { /* kural motoru yok */ } n++;
    }
    if (n) bildir(`pasifHavuz:${gunStr(an)}:${an}`, 'pasifHavuz', satisYon(), 'Pasif havuza alınan müşteriler', `${n} ulaşılamayan müşteri ${a.sayi} gündür işlem görmediği için pasif havuza alındı. Dağıtım sayfasından yeniden verebilirsiniz.`, '/dagitim', '');
  },
  // ---- yöneticiye: onay bekleyenler ve yeni rezervasyon (yalnız son yarım saatte oluşanlar; eski kayıtlar için bildirim yağmaz) ----
  async onayBildirim(a, an) {
    const smsler = [], yeni = new Date(an - 30 * 60e3).toISOString(), tl = (v, c) => `${Number(v || 0).toLocaleString('tr-TR')} ${c || 'TRY'}`;
    for (const r of D.hepsi('SELECT veri FROM sales WHERE created_at>=?', yeni)) {
      const s = JSON.parse(r.veri), kim = `${ad({ first_name: s.customer_first_name, last_name: s.customer_last_name })}, ${s.flat_identity_no || 'daire atanmadı'}`;
      if (s.approval_status === 'PENDING' && bildir(`onayB:s:${s.id}`, 'onayBildirim', sahipler(), 'Yeni satış onayı bekliyor', `${kim}. Satış: ${tl(s.sale_price, s.sale_price_currency)}${s.deposit_amount ? ', kapora: ' + tl(s.deposit_amount, s.deposit_currency) : ''}. Sözleşmeler sayfasından inceleyin.`, '/sozlesmeler', s.lead_id) && a.tel && K().hazir()) smsler.push(`Yeni satış onayı bekliyor. Proje: ${D.al('projects', s.project_id || '-')?.name || ''} Daire: ${s.flat_identity_no || ''} Satış: ${tl(s.sale_price, s.sale_price_currency)}${s.deposit_amount ? ' Kapora: ' + tl(s.deposit_amount, s.deposit_currency) : ''}. CRM üzerinden inceleyebilirsiniz.`);
      if (s.stage === 'OPTIONED') bildir(`onayB:r:${s.id}`, 'onayBildirim', [...satisYon(), ...sahipler()], 'Yeni rezervasyon', `${kim}${s.hold_expires_at ? ', bitiş ' + K().gun(s.hold_expires_at).split('-').reverse().join('.') : ''}.`, '/sales/' + s.id, s.lead_id);
    }
    for (const r of D.hepsi("SELECT veri FROM payments WHERE status='PENDING_APPROVAL'")) {
      const o = JSON.parse(r.veri); if (!(o.confirm_requested_at >= yeni)) continue; const s = D.al('sales', o.sale_id || '-');
      if (bildir(`onayB:p:${o.id}:${o.confirm_requested_at}`, 'onayBildirim', sahipler(), 'Yeni ödeme onayı bekliyor', `${s ? ad({ first_name: s.customer_first_name, last_name: s.customer_last_name }) + ', ' + (s.flat_identity_no || '') + ': ' : ''}${tl(o.amount, o.currency)}. Dekont yüklendi; Sözleşmeler sayfasından inceleyin.`, '/sozlesmeler', o.lead_id) && a.tel && K().hazir()) smsler.push(`Yeni ödeme onayı bekliyor. Proje: ${D.al('projects', s?.project_id || '-')?.name || ''} Daire: ${s?.flat_identity_no || ''} Tutar: ${tl(o.amount, o.currency)}. Dekont CRM’e yüklenmiştir.`);
    }
    for (const m of smsler.slice(0, 10)) try { await K().gonder(a.tel, m, { tur: 'onayBildirim' }); } catch { /* kayda yazıldı */ }
  },
  // ---- kanallar ----
  kanal(a, an) {
    const son = D.hepsi("SELECT durum, mesaj FROM sms_is WHERE tel<>'' AND durum IN ('gitti','hata') AND zaman>? ORDER BY id DESC LIMIT 3", an - SAAT), bozuk = son.length === 3 && son.every(x => x.durum === 'hata'), once = durumYaz('kanal:sms', bozuk ? 'bozuk' : son.length && son[0].durum === 'gitti' ? 'iyi' : (D.bir("SELECT d FROM sms_son WHERE k='kanal:sms'")?.d || 'iyi'));
    if (bozuk && once !== 'bozuk') bildir(`kanal:sms:${an}`, 'kanal', yoneticiler(), 'SMS gönderilemiyor', `Son 3 SMS gönderilemedi. Son hata: ${son[0].mesaj}`, '/otomasyonlar');
    if (!bozuk && once === 'bozuk' && son[0]?.durum === 'gitti') bildir(`kanal:sms:${an}`, 'kanal', yoneticiler(), 'SMS yeniden çalışıyor', 'Gönderim düzeldi. Gönderilemeyen mesajlar Otomasyonlar sayfasındaki listede görünür.', '/otomasyonlar');
    // günlük yedek: alınamadıysa ya da 36 saattir yenilenmediyse günde bir kez uyarı
    try { const y = JSON.parse(require('node:fs').readFileSync(require('node:path').join(require('node:path').dirname(D.DB_PATH), 'son-yedek.json'), 'utf8')), eski = an - Date.parse(y.zaman) > 36 * SAAT; if (!y.tamam || eski) bildir(`kanal:yedek:${gunStr(an)}`, 'kanal', yoneticiler(), 'Günlük yedek alınamadı', y.tamam ? 'Son yedek 36 saatten eski.' : `Hata: ${y.hata || 'bilinmiyor'}`, '/otomasyonlar'); } catch { /* yedekleme henüz kurulmamış */ }
    let hatlar = []; try { hatlar = D.hepsi("SELECT id, ad, numara, durum FROM wa_hat WHERE COALESCE(numara,'')<>''"); } catch { /* WhatsApp bölümü yok */ }
    for (const h of hatlar) { const d = h.durum === 'acik' ? 'iyi' : 'bozuk', e = durumYaz('kanal:wa:' + h.id, d); if (d === 'bozuk' && e === 'iyi') bildir(`kanal:wa:${h.id}:${an}`, 'kanal', yoneticiler(), 'WhatsApp hattı koptu', `${h.ad || h.numara} hattı bağlı değil. WhatsApp bölümünden yeniden bağlayın.`, '/whatsapp'); if (d === 'iyi' && e === 'bozuk') bildir(`kanal:wa:${h.id}:${an}`, 'kanal', yoneticiler(), 'WhatsApp hattı yeniden bağlı', `${h.ad || h.numara} hattı çalışıyor.`, '/whatsapp'); }
  },
  // ---- raporlar ----
  async gunlukRapor(a, an, y) {
    const g = gunStr(an), anahtar = `gunlukRapor:${g}`; if (y.getUTCHours() + y.getUTCMinutes() / 60 < a.sayi || yapildi(anahtar)) return; const [b, s] = aralik(g), say = (q, ...p) => D.bir(q, ...p).n;
    const kisiler = D.hepsi("SELECT veri FROM users WHERE COALESCE(is_active,1)<>0").map(r => JSON.parse(r.veri)), satir = [];
    for (const u of kisiler) {
      const arama = say("SELECT COUNT(*) n FROM events WHERE actor=? AND event_type LIKE 'CALL%' AND created_at>=? AND created_at<?", u.id, b, s), yeni = say('SELECT COUNT(*) n FROM leads WHERE sales_user=? AND created_at>=? AND created_at<?', u.id, b, s), rnd = say("SELECT COUNT(*) n FROM appointments WHERE user_id=? AND json_extract(veri,'$.created_at')>=? AND json_extract(veri,'$.created_at')<?", u.id, b, s), satis = say('SELECT COUNT(*) n FROM sales WHERE user_id=? AND created_at>=? AND created_at<?', u.id, b, s);
      if (arama + yeni + rnd + satis) satir.push(`${K().isim(u)}: ${arama} arama, ${yeni} yeni müşteri, ${rnd} randevu, ${satis} satış`);
    }
    const top = { yeni: say('SELECT COUNT(*) n FROM leads WHERE created_at>=? AND created_at<?', b, s), arama: say("SELECT COUNT(*) n FROM events WHERE event_type LIKE 'CALL%' AND created_at>=? AND created_at<?", b, s), rnd: say("SELECT COUNT(*) n FROM appointments WHERE json_extract(veri,'$.created_at')>=? AND json_extract(veri,'$.created_at')<?", b, s), satis: say('SELECT COUNT(*) n FROM sales WHERE created_at>=? AND created_at<?', b, s), odeme: say("SELECT COUNT(*) n FROM payments WHERE status='CONFIRMED' AND paid_at>=? AND paid_at<?", g, gunStr(an, 1)) };
    let R = null; try { R = require('./73-rapor').rapor(g, g); } catch { /* rapor modülü yok */ } const pr = m => Object.entries(m || {}).map(([c, v]) => `${Number(v).toLocaleString('tr-TR')} ${c === 'TRY' ? 'TL' : c}`).join(' + ') || '0 TL';
    const ozet = R ? `${g.split('-').reverse().join('.')} Günlük Özet | Yeni müşteri: ${R.musteri.yeni} | Randevu: ${R.musteri.randevuAcilan} | Ziyaret: ${R.musteri.randevuGerceklesen} | Satış: ${R.musteri.satis} | Ciro: ${pr(R.musteri.ciro)} | Tahsilat: ${pr(R.finans.tahsilat)} | Gecikmiş alacak: ${pr(R.finans.gecikmis)}` : `${g.split('-').reverse().join('.')}: ${top.yeni} yeni müşteri, ${top.arama} arama, ${top.rnd} randevu, ${top.satis} satış, ${top.odeme} ödeme onayı`;
    if (R) satir.unshift(`Aranan ${R.musteri.aranan}, aranmayan ${R.musteri.aranmayan}, ulaşılamayan ${R.musteri.ulasilamayan}. Onay bekleyen ${R.finans.onaySatis} satış, ${R.finans.onayOdeme} ödeme. Ayrıntı: Yönetici raporu sayfası.`);
    bildir(anahtar, 'gunlukRapor', [...satisYon(), ...sahipler()], 'Günlük performans özeti', [ozet, ...satir].join('\n'), '/yonetim-raporu');
    if (a.tel && K().hazir()) try { await K().gonder(a.tel, R ? ozet : `Günlük özet ${ozet}`, { tur: 'gunlukRapor' }); } catch { /* kayda yazıldı */ }
    // E-posta bağlıysa aynı özet e-posta ile de gider; gönderilemezse yöneticiye bildirilir
    try { const E = require('./78-eposta').eposta; if (E.hazir()) await E.gonder(`Günlük yönetici raporu, ${g.split('-').reverse().join('.')}`, [ozet.replace(/ \| /g, '\n'), ...satir]); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') bildir(`gunlukRapor:eposta:${g}`, 'gunlukRapor', sahipler(), 'Günlük rapor e-postası gönderilemedi', String(e.message).slice(0, 250), '/otomasyonlar'); }
  },
  karne(a, an, y) {
    if (y.getUTCDate() !== 1 || y.getUTCHours() < 9) return; const ay = gunStr(an).slice(0, 7), once = new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth() - 1, 1)), b = new Date(once.getTime() - 3 * SAAT).toISOString(), s = aralik(ay + '-01')[0], adAy = once.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' }), say = (q, ...p) => D.bir(q, ...p).n, hepsi = [];
    for (const r of D.hepsi("SELECT veri FROM users WHERE COALESCE(is_active,1)<>0 AND role NOT IN ('OWNER','ADMIN')")) {
      const u = JSON.parse(r.veri), rnd = say("SELECT COUNT(*) n FROM appointments WHERE user_id=? AND json_extract(veri,'$.created_at')>=? AND json_extract(veri,'$.created_at')<?", u.id, b, s), satis = say("SELECT COUNT(*) n FROM sales WHERE user_id=? AND approval='APPROVED' AND created_at>=? AND created_at<?", u.id, b, s), arama = say("SELECT COUNT(*) n FROM events WHERE actor=? AND event_type LIKE 'CALL%' AND created_at>=? AND created_at<?", u.id, b, s), satir = `${arama} arama, ${rnd} randevu, ${satis} satış`;
      hepsi.push(`${K().isim(u)}: ${satir}`); bildir(`karne:${ay}:${u.id}`, 'karne', [u], `${adAy} karneniz`, satir, '/karne');
    }
    bildir(`karne:${ay}:yonetim`, 'karne', yoneticiler(), `${adAy} danışman karnesi`, hepsi.join('\n') || 'Kayıt yok.', '/karne');
  },
};
let suren = false;
// TK_KAYDIR yalnız denemede saati ileri alır
async function tur() {
  if (suren) return; suren = true;
  try { const S = K().sablonlar(), an = Date.now() + (Number(process.env.TK_KAYDIR) || 0), y = K().yerel(an); for (const [k, fn] of Object.entries(IS)) if (S[k]?.acik) try { await fn(S[k], an, y, S); } catch (e) { console.warn(`Otomasyon ${k}:`, e.message); } }
  finally { suren = false; }
}
setInterval(tur, ARA).unref();
module.exports = []; module.exports._test = { tur }; module.exports.arac = { ata, etkin, kayit, RETSIZ, satisYon, izinli, gunStr, bildir };
