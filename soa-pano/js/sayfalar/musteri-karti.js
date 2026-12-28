// Müşteri kartı: solda bilgiler, sağda yorum/etkinlik/e-posta ve geçmiş. Satış ekranında yandan açılır (kartAc),
// /leads/:id adresinde tam sayfa durur. Dosya, yazışma ve yapay zekâ ayrıntıları eski kartta (kisi-karti.js) kalır:
// adreste ?sekme=, ?panel= ya da ?duzenle= varsa bu modül işi olduğu gibi ona devreder.
import { html, api, durum, git, adSoyad, basHarf, tarih, stil, izin } from '../cekirdek.js';
import { ikon } from '../ikon.js';
import { ASAMALAR, asama, asamaBul, asamaVer, statuYukle, rakam, gercekTel, telOku, kimlik, projeAdi, paraYaz, paraOku, PARALAR, yerel, yerelIso, bildir, musteriAra, stilBekle } from '../pano-ortak.js';
import { randevuSor, randevuylaTasi, randevuGerekir, randevuSonuc } from '../pano-randevu.js';
import { planHesapla } from '../odeme-plani.js';

const dizi = v => Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : [];
const sessiz = (p, y) => p.catch(() => y);
const bugun = () => yerel(Date.now()).slice(0, 10);
const kisiler = secili => durum.kullanicilar.filter(u => u.is_active !== false || u.id === secili).sort((a, b) => adSoyad(a).localeCompare(adSoyad(b), 'tr'));
const kisiAd = (id, nesne) => adSoyad(durum.kullanicilar.find(u => u.id === id) || nesne);
const zaman = t => t ? new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const sec = (l, s) => l.map(([v, ad]) => html`<option value="${v}" ${String(s ?? '') === String(v) ? 'selected' : ''}>${ad}</option>`);

// ---------- veri ----------
async function yukle(id) {
  const lead = await api('/leads/' + id), g = (yol, sorgu, y = []) => sessiz(api(yol, sorgu ? { sorgu } : {}), y);
  const [ek, ozel, notlar, olaylar, ilgiler, teklifler, randevular, isler, satislar, odemeler, konusmalar] = await Promise.all([
    api('/musteri-karti/' + id), g('/musteri-karti/alanlar'), g(`/leads/${id}/notes`), g(`/leads/${id}/events`), g(`/leads/${id}/interests`), g(`/leads/${id}/offers`),
    g('/appointments', { lead_id: id, limit: 50, sort_by: 'scheduled_at', sort_dir: 'desc' }), Promise.all([g('/todos', { lead_id: id, status: 'OPEN', limit: 50, sort_by: 'due_at', sort_dir: 'asc' }), g('/todos', { lead_id: id, limit: 100, sort_by: 'due_at', sort_dir: 'desc' })]),
    g('/sales', { lead_id: id, limit: 50 }), g('/payments', { lead_id: id, limit: 500, sort_by: 'due_at', sort_dir: 'asc' }), lead.contact_id ? g('/conversations', { contact_id: lead.contact_id, limit: 3, sort_by: 'last_message_at' }) : []]);
  const mesajlar = (await Promise.all(dizi(konusmalar).map(k => g(`/conversations/${k.id}/messages`, { limit: 100 })))).flatMap(dizi);
  const planli = dizi(randevular).filter(a => a.status === 'PLANNED').sort((a, b) => a.scheduled_at < b.scheduled_at ? -1 : 1);
  return { lead, ek: ek || {}, ozel: dizi(ozel), notlar: dizi(notlar), olaylar: dizi(olaylar), ilgiler: dizi(ilgiler), teklifler: dizi(teklifler), randevular: dizi(randevular), isler: dizi(isler[0]), biten: dizi(isler[1]).filter(t => /^(DONE|COMPLETED)$/.test(t.status)), satislar: dizi(satislar), odemeler: dizi(odemeler), mesajlar,
    randevu: planli.find(a => new Date(a.scheduled_at) >= Date.now()) || planli[planli.length - 1] || null };
}
const bosVeri = (ozel, on) => ({ yeni: true, lead: { contact: {}, journey_stage: 'NEW_LEAD', sales_assigned_user_id: durum.kullanici.id, project_id: durum.projeler.length === 1 ? durum.projeler[0].id : null, ...on }, ek: {}, ozel, notlar: [], olaylar: [], ilgiler: [], teklifler: [], randevular: [], isler: [], biten: [], satislar: [], odemeler: [], mesajlar: [], randevu: null });

// Yeni kayıtta kabul edilen ülke kodları (uygulamanın "Yeni" formundaki liste)
const ULKE_KODU = ['90', '44', '49', '31', '33', '32', '43', '41', '46', '357', '7', '380', '994', '98', '964', '966', '971', '1'];
const kayitliMi = async gsm => dizi(await sessiz(api('/leads', { sorgu: { q: rakam(gsm), limit: 5 } }), [])).find(l => rakam(l.contact?.gsm_normalized) === rakam(gsm));

const simdiki = V => asamaBul(V.lead.journey_stage, V.ek.statu);

// ---------- sol: bilgiler ----------
const alan = (ad, ic, { z = false, yardim = '', tam = true } = {}) => html`<label class="mk2-alan ${tam ? '' : 'yarim'}"><span>${ad}${z ? html` <b title="Zorunlu">*</b>` : ''}</span>${ic}${yardim ? html`<small>${yardim}</small>` : ''}</label>`;
function form(V) {
  const l = V.lead, c = l.contact || {}, e = V.ek, f = e.firma || {}, firma = e.tur === 'firma', sahteTel = !V.yeni && c.gsm_normalized && !gercekTel(c.gsm_normalized), k = kimlik(c);
  const secenekler = ASAMALAR.filter(a => a.hedef || a.k === simdiki(V)?.k).map(a => [a.k, a.ad]);
  const ozelGirdi = a => { const v = (e.ozel || {})[a.id] ?? '', n = 'ozel_' + a.id;
    return a.tur === 'liste' ? html`<select name="${n}"><option value="">Seçin</option>${sec([...new Set([...a.secenekler, ...(v ? [v] : [])])].map(x => [x, x]), v)}</select>` : html`<input name="${n}" value="${v}" type="${a.tur === 'tarih' ? 'date' : a.tur === 'sayi' ? 'number' : 'text'}" ${a.tur === 'sayi' ? 'step=any min=0' : ''}>`; };
  return html`<form class="mk2-form" novalidate autocomplete="off">
    <fieldset><legend>Müşteri</legend>
      ${alan('Satış hunisi', html`<select name="asama">${sec(secenekler, V.yeni && l.asama || simdiki(V)?.k)}</select>`)}
      <div class="mk2-ikili" role="radiogroup" aria-label="Müşteri türü"><label><input type="radio" name="tur" value="kisi" ${firma ? '' : 'checked'}><span>Kişi</span></label><label><input type="radio" name="tur" value="firma" ${firma ? 'checked' : ''}><span>Firma</span></label></div>
      ${alan('Ad', html`<input name="first_name" value="${k.adsiz ? '' : c.first_name || ''}" ${k.adsiz && !V.yeni ? 'placeholder="Adını öğrenince yazın"' : ''}>`, { z: true, tam: false })}
      ${alan('Soyad', html`<input name="last_name" value="${k.adsiz ? '' : c.last_name || ''}">`, { tam: false })}
      ${alan('Telefon', html`<input name="gsm" type="tel" inputmode="tel" placeholder="0532 123 45 67 ya da +44…" value="${sahteTel ? '' : c.gsm_normalized || ''}">`, { z: true, yardim: sahteTel ? 'Bu kayıt telefonsuz geldi. Kaydetmek için telefonunu yazın.' : '' })}
      ${alan('E-posta', html`<input name="email" type="email" value="${c.email || ''}">`)}</fieldset>
    <fieldset class="mk2-firma" ${firma ? '' : 'hidden'}><legend>Şirket bilgileri</legend>
      ${alan('Firma unvanı', html`<input name="f_unvan" value="${f.unvan || ''}">`, { z: true })}
      ${alan('Vergi numarası', html`<input name="f_vergi_no" inputmode="numeric" value="${f.vergi_no || ''}">`, { tam: false })}${alan('Vergi dairesi', html`<input name="f_vergi_dairesi" value="${f.vergi_dairesi || ''}">`, { tam: false })}
      ${alan('Kişinin görevi', html`<input name="f_gorev" value="${f.gorev || ''}">`)}${alan('Firma adresi', html`<textarea name="f_adres" rows="2">${f.adres || ''}</textarea>`)}</fieldset>
    <fieldset><legend>Satış</legend>
      ${alan('Tutar', html`<input name="tutar" inputmode="decimal" value="${e.tutar != null ? Number(e.tutar).toLocaleString('tr-TR') : ''}" placeholder="0">`, { tam: false })}${alan('Para birimi', html`<select name="para">${sec(PARALAR, e.para || 'TRY')}</select>`, { tam: false })}
      ${alan('Proje', html`<select name="project_id"><option value="">Proje seçin</option>${sec(durum.projeler.filter(p => p.is_active !== false || p.id === l.project_id).map(p => [p.id, p.name]), l.project_id)}</select>`, { z: V.yeni })}
      ${alan('Sorumlu kişi', html`<select name="sorumlu"><option value="">Atanmamış</option>${sec(kisiler(l.sales_assigned_user_id).map(u => [u.id, adSoyad(u)]), l.sales_assigned_user_id)}</select>`)}
      ${alan('Kapanış tarihi', html`<input type="date" name="kapanis" value="${e.kapanis || ''}">`)}
      ${alan('Randevu tarihi ve saati', html`<input type="datetime-local" name="randevu" value="${yerel(V.randevu?.scheduled_at)}">`, { yardim: V.randevu ? 'Geldi, gelmedi ve iptal sağdaki Yapılacaklar’dan işaretlenir.' : 'Aşama Randevu olacaksa zorunludur.' })}</fieldset>
    <fieldset><legend>Adres</legend>
      ${alan('Şehir', html`<input name="city" value="${c.city || ''}">`, { tam: false })}${alan('Ülke', html`<input name="ulke" list="mk2-ulkeler" value="${e.ulke || ''}"><datalist id="mk2-ulkeler">${['Türkiye', 'KKTC', 'Almanya', 'İngiltere', 'Hollanda', 'Fransa', 'Rusya', 'Azerbaycan', 'İran', 'Irak'].map(u => html`<option value="${u}">`)}</datalist>`, { tam: false })}</fieldset>
    <fieldset><legend>Kalıcı açıklama</legend>${alan('Herkesin görmesi gereken bilgi', html`<textarea name="aciklama" rows="4">${e.aciklama || ''}</textarea>`)}</fieldset>
    <fieldset class="mk2-ozel"><legend>Özel alanlar</legend>${V.ozel.map(a => alan(a.ad, ozelGirdi(a)))}
      ${!V.ozel.length ? html`<p class="mk2-soluk">Henüz özel alan tanımlanmadı.</p>` : ''}${['OWNER', 'ADMIN'].includes(durum.kullanici.role) ? html`<button type="button" class="mk2-link" data-mk="ozel">Özel alanları düzenle</button>` : ''}</fieldset></form>`;
}

// ---------- sağ: geçmiş ----------
const OLAY = { LEAD_CREATED: 'Müşteri kaydı oluştu', LEAD_RECEIVED: 'Müşteri geldi', pipeline_stage_changed: 'Aşaması değişti', PIPELINE_STAGE_CHANGED: 'Aşaması değişti', LIFECYCLE_CHANGED: 'Aşaması değişti', STATU_DEGISTI: 'Aşaması değişti', SALESPERSON_ASSIGNED: 'Danışman atandı', ASSIGNED: 'Danışman atandı',
  APPOINTMENT_CREATED: 'Randevu oluşturuldu', APPOINTMENT_RESCHEDULED: 'Randevu ertelendi', APPOINTMENT_CANCELLED: 'Randevu iptal edildi', APPOINTMENT_ATTENDED: 'Randevuya geldi', APPOINTMENT_NO_SHOW: 'Randevuya gelmedi',
  CALL_REACHED: 'Arama: görüşüldü', CALL_NOT_REACHED: 'Arama: cevapsız', CALL_ATTEMPTED: 'Arama yapıldı', SALE_WON: 'Satış tamamlandı', SMS_SENT: 'SMS gönderildi', SMS_QUEUED: 'SMS sırada', SMS_FAILED: 'SMS gönderilemedi', DOCUMENT_UPLOADED: 'Belge yüklendi' };
const pipe = () => Object.fromEntries([...ASAMALAR.filter(a => a.hedef && a.k === a.temel).map(a => [a.hedef, a.ad]), ['APPOINTMENT_CONFIRMED', 'Randevu teyitli'], ['IN_SALES', 'Satış sürecinde'], ['WON', 'Satış'], ['OPERATIONS', 'Operasyon']]);
function gecmis(V) {
  const PIPE = pipe();
  const o = [];
  for (const n of V.notlar) o.push({ t: n.created_at, tur: 'yorum', ic: 'kalem', bas: kisiAd(n.created_by_id, n.created_by) || 'Yorum', metin: n.body });
  for (const e of V.olaylar) {
    if (/^NOTE_/.test(e.event_type)) continue;
    const p = e.payload || {}, ad = OLAY[e.event_type] || e.summary || 'Kayıt güncellendi', kim = e.actor_name || adSoyad(e.actor);
    const metin = /stage_changed/i.test(e.event_type) && p.to ? `${PIPE[p.from] || 'Önceki aşama'} → ${PIPE[p.to] || p.to}` : p.scheduled_at ? zaman(p.scheduled_at) : e.summary && e.summary !== ad ? e.summary : p.body || p.notes || '';
    o.push({ t: e.occurred_at || e.created_at, tur: /^CALL/.test(e.event_type) ? 'arama' : 'sistem', ic: /^CALL/.test(e.event_type) ? 'telefon' : /^APPOINT/.test(e.event_type) ? 'takvim' : 'bilgi', bas: ad, kim, metin });
  }
  // Uygulama tamamlanan işi olaylara yazıyorsa ikinci kez gösterilmez
  if (!V.olaylar.some(e => /TODO.*(DONE|COMPLET)/i.test(e.event_type))) for (const t of V.biten) o.push({ t: t.completed_at || t.updated_at || (t.due_at && new Date(t.due_at) < Date.now() ? t.due_at : t.created_at), tur: 'sistem', ic: 'onay', bas: 'Tamamlandı', metin: t.title });
  for (const m of V.mesajlar) o.push({ t: m.created_at, tur: 'mesaj', ic: 'mesaj', bas: String(m.direction).toLowerCase() === 'inbound' ? 'Müşteri yazdı' : 'Mesaj gönderildi', metin: m.body || (m.message_type && m.message_type !== 'text' ? 'Görsel, ses ya da belge' : '') });
  return o.filter(x => x.t).sort((a, b) => new Date(b.t) - new Date(a.t));
}
function gecmisHtml(V) {
  const hepsi = gecmis(V), l = hepsi.filter(x => !V.suz || x.tur === V.suz), n = V.adet || 30, var_ = new Set(hepsi.map(x => x.tur));
  return html`<div class="mk2-bas"><h3>Geçmiş</h3><div class="mk2-suz">${[['', 'Hepsi'], ['yorum', 'Yorum'], ['arama', 'Arama'], ['mesaj', 'Mesaj'], ['sistem', 'Sistem']].filter(([k]) => !k || var_.has(k)).map(([k, ad]) => html`<button type="button" data-mk="suz" data-k="${k}" aria-pressed="${(V.suz || '') === k}">${ad}</button>`)}</div></div>
    ${l.length ? html`<ol class="mk2-gecmis">${l.slice(0, n).map(x => html`<li class="${x.tur}">${ikon(x.ic)}<div><p><b>${x.bas}</b>${x.kim ? html` <span>${x.kim}</span>` : ''}<time>${zaman(x.t)}</time></p>${x.metin ? html`<div class="mk2-metin">${x.metin}</div>` : ''}</div></li>`)}</ol>${l.length > n ? html`<button type="button" class="mk2-link" data-mk="daha">${l.length - n} kayıt daha göster</button>` : ''}` : html`<p class="mk2-bos">Henüz kayıt yok. İlk yorumu yukarıdan yazın.</p>`}`;
}
function yapilacak(V) {
  const l = [...V.isler.map(t => ({ t: t.due_at, ad: t.title, id: t.id })), ...V.randevular.filter(a => a.status === 'PLANNED').map(a => ({ t: a.scheduled_at, ad: a.appointment_type === 'ONLINE' ? 'Online randevu' : 'Ofis randevusu', not: a.notes, rnd: a.id }))].sort((a, b) => String(a.t || '9').localeCompare(String(b.t || '9')));
  return html`<div class="mk2-bas"><h3>Yapılacaklar</h3></div>${l.length ? html`<ul class="mk2-isler">${l.map(x => html`<li>${ikon(x.rnd ? 'takvim' : 'saat')}<div><b>${x.ad}</b><time class="${x.t && new Date(x.t) < Date.now() ? 'gec' : ''}">${x.t ? zaman(x.t) : 'Tarihsiz'}</time>${x.not ? html`<small>${x.not}</small>` : ''}</div>
    <span class="mk2-is-dg">${x.rnd ? html`<button type="button" class="tamam" data-mk="geldi" data-id="${x.rnd}">${ikon('onay')} Geldi</button><button type="button" data-mk="gelmedi" data-id="${x.rnd}">Gelmedi</button><button type="button" data-mk="ertele" data-id="${x.rnd}">Ertele</button>` : html`<button type="button" class="tamam" data-mk="bitir" data-id="${x.id}" aria-label="Tamamlandı: ${x.ad}">${ikon('onay')} Tamamlandı</button>`}</span></li>`)}</ul>` : html`<p class="mk2-bos">Planlı bir iş yok. Etkinlik sekmesinden ekleyin.</p>`}`;
}
const YAZ = { yorum: 'Yorum', etkinlik: 'Etkinlik', eposta: 'E-posta' };
function yazici(V) {
  const m = V.yaz || 'yorum', c = V.lead.contact || {};
  return html`<form class="mk2-yaz" data-mk-form="${m}"><div class="mk2-sek" role="tablist">${Object.entries(YAZ).map(([k, ad]) => html`<button type="button" role="tab" aria-selected="${m === k}" data-mk="yaz" data-k="${k}">${ad}</button>`)}</div>
    ${m === 'yorum' ? html`<textarea name="metin" rows="3" placeholder="Görüşmede ne konuşuldu?" aria-label="Yorum" required></textarea><footer><span>Yalnız ekibiniz görür</span><button class="mk2-ana">Kaydet</button></footer>`
    : m === 'etkinlik' ? html`<div class="mk2-uclu"><select name="tur" aria-label="Etkinlik türü">${sec([['Ara', 'Arama'], ['Toplantı', 'Toplantı'], ['Görev', 'Görev'], ['randevu', 'Ofis randevusu']], 'Ara')}</select><input type="datetime-local" name="tarih" aria-label="Tarih ve saat" required value="${yerel(Date.now() + 86400e3).slice(0, 11)}11:00"></div><input name="metin" placeholder="Ne yapılacak? (zorunlu)" aria-label="Açıklama" required maxlength="200"><footer><span>Yapılacaklara eklenir</span><button class="mk2-ana">Kaydet</button></footer>`
    : c.email ? html`<input name="konu" placeholder="Konu" aria-label="Konu" required><textarea name="metin" rows="4" placeholder="Mesajınız" aria-label="Mesaj" required></textarea><footer><span>Alıcı: ${c.email}. E-posta programınızda açılır, karta da yazılır.</span><button class="mk2-ana">Hazırla</button></footer>`
    : html`<p class="mk2-bos">Bu müşterinin e-posta adresi yok. Soldaki E-posta alanına yazıp kaydedin.</p>`}</form>`;
}

// ---------- sağ: daireler ve ödeme planı ----------
const SATIS_AD = { SOLD: 'Satıldı', COLLECTED: 'Tahsil edildi', RESERVED: 'Rezerve' };
function daireler(V) {
  return html`<div class="mk2-bas"><h3>İlgilendiği daireler</h3><button type="button" class="mk2-dugme" data-mk="daire">${ikon('arti')} Daire ekle</button></div>
    ${V.ilgiler.length || V.satislar.length ? html`<ul class="mk2-liste">${V.satislar.map(s => html`<li><div><b>${s.flat_identity_no || [s.flat_block, s.flat_unit_no].filter(Boolean).join('-') || 'Daire'}</b><span>${[projeAdi(s.project_id), s.unit_type || s.flat_unit_type].filter(Boolean).join(', ')}</span></div><em>${SATIS_AD[s.stage] || 'Satış sürecinde'}</em><a class="mk2-link" href="/sales/${s.id}">Satışı aç</a></li>`)}
      ${V.ilgiler.map(i => html`<li><div><b>${i.label || i.flat?.name || 'Daire'}</b><span>${[projeAdi(i.project_id), i.unit_type, i.note].filter(Boolean).join(', ')}</span></div>${i.flat_id ? html`<a class="mk2-link" href="/inventory/${i.flat_id}">Envanterde aç</a>` : ''}<button type="button" class="mk2-link" data-mk="daire-sil" data-id="${i.id}">Kaldır</button></li>`)}</ul>`
    : html`<p class="mk2-bos">Henüz daire eklenmedi.</p>`}`;
}
function planGirdi(V) { const p = V.ek.plan || {}; return { bedel: p.bedel ?? V.ek.tutar ?? '', pesinat: p.pesinat ?? '', taksit: p.taksit ?? '', oran: p.oran ?? '', baslangic: p.baslangic || bugun(), para: p.para || V.ek.para || 'TRY', ilkTaksit: p.ilkTaksit || '', sinir: p.sinir ?? '', ara: p.ara || [] }; }
const araSatir = (a = {}) => html`<div class="mk2-ara"><input type="date" name="araTarih" value="${a.tarih || ''}" aria-label="Ara ödeme tarihi"><input name="araTutar" inputmode="decimal" value="${a.tutar ? Number(a.tutar).toLocaleString('tr-TR') : ''}" placeholder="Tutar" aria-label="Ara ödeme tutarı"><button type="button" class="mk2-link" data-mk="ara-sil">Kaldır</button></div>`;
function planSonuc(g) {
  const r = planHesapla(g); if (r.hata) return html`<p class="mk2-bos">${r.hata}</p>`; const k = r.kapasite, t = r.satirlar.filter(s => !s.pesinat), y = v => (v ? paraYaz(v, g.para) : '');
  return html`<dl class="mk2-ozet"><div><dt>Aylık taksit</dt><dd>${paraYaz(r.taksitTutari, g.para)}</dd></div><div><dt>${r.araToplam ? 'Ara ödemeler' : 'Vade farkı'}</dt><dd>${paraYaz(r.araToplam || r.vadeFarki, g.para)}</dd></div><div><dt>Toplam ödenecek</dt><dd>${paraYaz(r.toplam, g.para)}</dd></div></dl>
    ${r.araToplam && r.vadeFarki ? html`<p class="mk2-soluk">Vade farkı ${paraYaz(r.vadeFarki, g.para)} (peşinat sonrası tutar × aylık oran × ay sayısı) toplamın içindedir.</p>` : ''}
    ${k ? k.uygun ? html`<p class="mk2-kapasite iyi">Plan, aylık ${paraYaz(g.sinir, g.para)} sınırına uyuyor. En yüksek ay ${paraYaz(k.enYuksek, g.para)}.</p>` : html`<div class="mk2-kapasite"><p><b>Bu plan müşterinin aylık ${paraYaz(g.sinir, g.para)} sınırını aşıyor.</b> En yüksek ay ${paraYaz(k.enYuksek, g.para)}; vade boyunca toplam ${paraYaz(k.acik, g.para)} açık kalıyor. Vade kendiliğinden uzatılmadı.</p>${k.alternatifler.length ? html`<p>Sınıra uyan seçenekler (ara ödemesiz):</p><ul>${k.alternatifler.map(a => html`<li><span>${a.ad}: ${a.pesinat ? paraYaz(a.pesinat, g.para) + ' peşinat, ' : ''}${a.taksit} × ${paraYaz(a.taksitTutari, g.para)}</span><button type="button" class="mk2-link" data-mk="plan-alt" data-pesinat="${a.pesinat}" data-taksit="${a.taksit}">Bu seçeneği dene</button></li>`)}</ul><p class="mk2-soluk">Seçeneği kullanmadan önce dairenin vade ve fiyat koşullarına uyduğunu kontrol edin.</p>` : html`<p>240 aya kadar bu sınıra uyan bir seçenek yok.</p>`}</div>` : ''}
    <div class="mk2-tablo"><table><thead><tr><th>Tarih</th><th>Taksit</th><th>Ara ödeme</th><th>Ödenecek</th><th>Kalan borç</th></tr></thead><tbody>${r.satirlar.map(s => html`<tr class="${k && !s.pesinat && s.tutar > g.sinir ? 'asim' : ''}"><td>${tarih(s.tarih)}${s.pesinat ? ' (peşinat)' : ''}</td><td>${y(s.taksit)}</td><td>${y(s.ara)}</td><td><b>${paraYaz(s.tutar, g.para)}</b></td><td>${paraYaz(s.kalan, g.para)}</td></tr>`)}</tbody>
      <tfoot><tr><td>Toplam</td><td>${paraYaz(t.reduce((a, s) => a + s.taksit, 0), g.para)}</td><td>${y(r.araToplam)}</td><td><b>${paraYaz(r.toplam, g.para)}</b></td><td></td></tr></tfoot></table></div>`;
}
function plan(V) {
  const g = planGirdi(V), p = v => v === '' || v == null ? '' : Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 4 });
  const DURUM = { CONFIRMED: 'Ödendi', PENDING: 'Bekliyor', OVERDUE: 'Vadesi geçti', PENDING_APPROVAL: 'Onay bekliyor' };
  const od = V.odemeler.filter(o => DURUM[o.status]), odenen = od.filter(o => o.status === 'CONFIRMED').length;
  const TD = { SENT: 'Gönderildi', PENDING_APPROVAL: 'Onay bekliyor', ACCEPTED: 'Kabul edildi', REJECTED: 'Reddedildi', WITHDRAWN: 'Geri çekildi' };
  return html`${od.length ? html`<div class="mk2-bas"><h3>Satışın ödemeleri</h3><span class="mk2-soluk">${odenen} / ${od.length} ödendi</span></div><div class="mk2-tablo"><table><thead><tr><th>Vade</th><th>Durum</th><th>Tutar</th></tr></thead><tbody>${od.map(o => html`<tr><td>${tarih(o.due_at)}</td><td class="${o.status === 'OVERDUE' ? 'gec' : ''}">${DURUM[o.status]}</td><td>${paraYaz(o.amount, o.currency)}</td></tr>`)}</tbody></table></div>${V.satislar[0] ? html`<a class="mk2-link" href="/sales/${V.satislar[0].id}">Ödemeleri satış sayfasında yönetin</a>` : ''}` : ''}
    <div class="mk2-bas"><h3>Ödeme planı hesapla</h3></div>
    <form class="mk2-plan" data-mk-form="plan"><div class="mk2-izg">${alan('Satış bedeli', html`<input name="bedel" inputmode="decimal" value="${p(g.bedel)}">`)}${alan('Para birimi', html`<select name="para">${sec(PARALAR, g.para)}</select>`)}${alan('Peşinat', html`<input name="pesinat" inputmode="decimal" value="${p(g.pesinat)}">`)}
      ${alan('Taksit sayısı', html`<input name="taksit" type="number" min="0" max="240" value="${g.taksit}">`)}${alan('Aylık vade farkı (%)', html`<input name="oran" inputmode="decimal" value="${p(g.oran)}" placeholder="0">`)}${alan('Satış tarihi', html`<input name="baslangic" type="date" value="${g.baslangic}">`, { yardim: 'Peşinat bu tarihte' })}
      ${alan('İlk taksit tarihi', html`<input name="ilkTaksit" type="date" value="${g.ilkTaksit}">`, { yardim: 'Boşsa satıştan bir ay sonra' })}${alan('Müşterinin aylık ödeme üst sınırı', html`<input name="sinir" inputmode="decimal" value="${p(g.sinir)}" placeholder="İsteğe bağlı">`, { yardim: 'Plan bu tutarı aşarsa uyarır' })}</div>
      <fieldset class="mk2-aralar"><legend>Ara ödemeler</legend><div data-aralar>${g.ara.map(araSatir)}</div><button type="button" class="mk2-link" data-mk="ara-ekle">Ara ödeme ekle</button></fieldset>
      <div data-plan>${planSonuc({ ...g, bedel: Number(g.bedel), pesinat: Number(g.pesinat), taksit: Number(g.taksit), oran: Number(g.oran) })}</div>
      <footer><button class="mk2-ana">Planı kaydet</button><button type="button" class="mk2-dugme" data-mk="plan-yazdir">Yazdır / PDF</button><button type="button" class="mk2-dugme" data-mk="teklif">Teklif olarak ekle</button></footer></form>
    ${V.teklifler.length ? html`<div class="mk2-bas"><h3>Teklifler</h3><a class="mk2-link" href="/leads/${V.lead.id}?sekme=teklifler">Teklifleri yönetin</a></div><ul class="mk2-liste">${V.teklifler.map(t => html`<li><div><b>${paraYaz(t.offer_price, t.currency)}</b><span>${[t.unit_label, t.down_payment ? 'peşinat ' + paraYaz(t.down_payment, t.currency) : '', t.installment_count ? t.installment_count + ' taksit' : ''].filter(Boolean).join(', ')}</span></div><em>${TD[t.status] || t.status || ''}</em></li>`)}</ul>` : ''}`;
}
function planOku(f) { const s = v => paraOku(v) ?? 0; return { bedel: s(f.bedel.value), pesinat: s(f.pesinat.value), taksit: Number(f.taksit.value || 0), oran: Number(String(f.oran.value || 0).replace(',', '.')), baslangic: f.baslangic.value, para: f.para.value, ilkTaksit: f.ilkTaksit.value, sinir: s(f.sinir.value), ara: [...f.querySelectorAll('.mk2-ara')].map(e => ({ tarih: e.querySelector('[name=araTarih]').value, tutar: s(e.querySelector('[name=araTutar]').value) })).filter(a => a.tarih || a.tutar) }; }
/** Müşteriye gösterilecek ödeme takvimi: ayrı pencerede, yazdırmaya hazır */
function planYazdir(g, V) {
  const r = planHesapla(g); if (r.hata) return bildir(r.hata, { kotu: true }); const t = r.satirlar.filter(s => !s.pesinat), y = v => (v ? paraYaz(v, g.para) : '—'), ad = kimlik(V.lead.contact || {}).ad, proje = projeAdi(V.lead.project_id), daire = V.ilgiler[0]?.label || V.satislar[0]?.flat_identity_no || '';
  const kok = a => new URL(a, document.baseURI).href, taksitTop = t.reduce((a, s) => a + s.taksit, 0), hazirlayan = [durum.kullanici?.first_name, durum.kullanici?.last_name].filter(Boolean).join(' ');
  // Kurumsal belge: SOA renkleri (yeşil, kırmızı, lacivert, antrasit) ve Inter yazı tipi. Renkler yazdırmada da korunur.
  const sayfa = html`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Ödeme planı, ${ad}</title><style>
    @font-face{font-family:Inter;src:url("${kok('fonts/inter-tr.woff2')}") format("woff2"),url("${kok('fonts/inter.woff2')}") format("woff2");font-weight:100 900;font-display:swap}
    @page{size:A4;margin:14mm 14mm 16mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font:13.5px/1.5 Inter,"Segoe UI","Helvetica Neue",Arial,sans-serif;color:#1d232b;margin:0 auto;padding:28px 32px;max-width:860px;font-variant-numeric:tabular-nums}
    header{display:flex;justify-content:space-between;align-items:flex-end;gap:24px}header img{height:58px;width:auto}header .b{text-align:right}header .b b{display:block;font-size:21px;letter-spacing:.02em;font-weight:700;color:#1d232b}header .b span{color:#66707c;font-size:12.5px}
    .serit{display:flex;height:5px;margin:14px 0 22px;border-radius:3px;overflow:hidden}.serit i{flex:1}.serit i:nth-child(1){background:#1f4f43}.serit i:nth-child(2){background:#a11d33}.serit i:nth-child(3){background:#1c4f80}.serit i:nth-child(4){background:#4a4d52}
    .kim{display:flex;justify-content:space-between;gap:24px;margin-bottom:18px}.kim h1{font-size:24px;margin:0;font-weight:700;letter-spacing:-.01em}.kim p{margin:2px 0 0;color:#66707c}.kim .s{text-align:right;font-size:12.5px;color:#66707c}
    .k{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:0 0 20px}.k div{border-radius:8px;padding:12px 14px;color:#fff}.k small{display:block;font-size:11.5px;opacity:.85;letter-spacing:.03em}.k b{font-size:18px;font-weight:700}
    .k div:nth-child(1){background:#1f4f43}.k div:nth-child(2){background:#1c4f80}.k div:nth-child(3){background:#4a4d52}.k div:nth-child(4){background:#a11d33}
    table{width:100%;border-collapse:collapse}thead th{background:#1d232b;color:#fff;font-weight:600;font-size:12px;letter-spacing:.03em;padding:9px 12px;text-align:right}thead th:first-child{text-align:left;border-radius:6px 0 0 0}thead th:last-child{border-radius:0 6px 0 0}
    td{padding:8px 12px;text-align:right;border-bottom:1px solid #e3e7ec}td:first-child{text-align:left;color:#3a424d}tbody tr:nth-child(even) td{background:#f5f7f9}tbody tr.ara td{background:#fbf1f2}tbody tr.ara td:nth-child(3){color:#a11d33;font-weight:700}td.o{font-weight:600}
    tfoot td{background:#eef1f4;font-weight:700;border-bottom:0;border-top:2px solid #1d232b}tr{break-inside:avoid}
    .ozet{margin:18px 0 0;padding:12px 16px;border-left:4px solid #1f4f43;background:#f1f6f4;border-radius:0 6px 6px 0}.ozet b{color:#1f4f43}
    footer{margin-top:26px;padding-top:12px;border-top:1px solid #d5dae0;display:flex;justify-content:space-between;gap:20px;font-size:11.5px;color:#66707c}footer b{color:#1d232b}
    .not{font-size:11.5px;color:#66707c;margin:14px 0 0}.yazdir{margin:22px 0 0;padding:10px 22px;border:0;border-radius:6px;background:#1c4f80;color:#fff;font:600 14px Inter,Arial,sans-serif;cursor:pointer}@media print{.yazdir{display:none}body{padding:0}}
  </style></head><body>
    <header><img src="${kok('img/marka/logo-koyu.png')}" alt="SOA Holding" onerror="this.outerHTML='<b style=&quot;font-size:26px;letter-spacing:.08em&quot;>SOA HOLDİNG</b>'"><div class="b"><b>Ödeme Planı</b><span>${tarih(bugun())}</span></div></header>
    <div class="serit"><i></i><i></i><i></i><i></i></div>
    <div class="kim"><div><h1>${ad}</h1><p>${[proje, daire].filter(Boolean).join(' · ')}</p></div><div class="s">Hazırlayan<br><b style="color:#1d232b">${hazirlayan}</b></div></div>
    <div class="k"><div><small>Satış bedeli</small><b>${paraYaz(g.bedel, g.para)}</b></div><div><small>Peşinat</small><b>${y(g.pesinat)}</b></div><div><small>Peşinat sonrası</small><b>${paraYaz(r.pesinatSonrasi, g.para)}</b></div><div><small>Vade</small><b>${g.taksit ? g.taksit + ' ay' : 'Peşin'}</b></div></div>
    <table><thead><tr><th>Tarih</th><th>Taksit</th><th>Ara ödeme</th><th>Ödenecek</th><th>Kalan borç</th></tr></thead><tbody>${t.map(s => html`<tr class="${s.ara ? 'ara' : ''}"><td>${tarih(s.tarih)}</td><td>${y(s.taksit)}</td><td>${y(s.ara)}</td><td class="o">${paraYaz(s.tutar, g.para)}</td><td>${paraYaz(s.kalan, g.para)}</td></tr>`)}</tbody><tfoot><tr><td>Toplam</td><td>${paraYaz(taksitTop, g.para)}</td><td>${y(r.araToplam)}</td><td>${paraYaz(r.toplam - g.pesinat, g.para)}</td><td></td></tr></tfoot></table>
    <p class="ozet">${g.pesinat ? `Peşinat tarihi ${tarih(g.baslangic)}. ` : ''}${[g.pesinat ? paraYaz(g.pesinat, g.para) + ' peşinat' : '', paraYaz(taksitTop, g.para) + ' taksit', r.araToplam ? paraYaz(r.araToplam, g.para) + ' ara ödeme' : ''].filter(Boolean).join(' + ')} = <b>${paraYaz(r.toplam, g.para)}</b>${r.vadeFarki ? `. Toplamın ${paraYaz(r.vadeFarki, g.para)} tutarı vade farkıdır` : '. Vade farkı yoktur'}.</p>
    <p class="not">Bu belge bir hesaplamadır; yönetici onayından geçmiş satış teklifi ya da sözleşme değildir.</p>
    <footer><span><b>SOA Holding</b> · 444 5 973</span><span>info@soaholding.com.tr</span><span>${tarih(bugun())}</span></footer>
    <button class="yazdir" onclick="print()">Yazdır / PDF olarak kaydet</button></body></html>`;
  const w = window.open('', '_blank'); if (!w) return bildir('Tarayıcı yeni pencereyi engelledi. Açılır pencerelere izin verin.', { kotu: true }); w.document.write(String(sayfa)); w.document.close();
}

// ---------- kart ----------
const SEKME = [['akis', 'Akış'], ['daire', 'Daireler'], ['plan', 'Ödeme planı'], ['sozlesme', 'Sözleşme'], ['arama', 'Aramalar']];
// Sözleşme bölümü (soa-satis) kuruluysa görünür
const sekmeler = () => SEKME.filter(([s]) => (s !== 'sozlesme' || window.soaSatis) && (s !== 'arama' || window.soaSatis?.aramalar));
const sagIc = V => V.sekme === 'daire' ? daireler(V) : V.sekme === 'plan' ? plan(V) : V.sekme === 'sozlesme' && window.soaSatis ? html`<div data-sozlesme></div>` : V.sekme === 'arama' && window.soaSatis?.aramalar ? html`<div data-aramalar></div>` : html`${yazici(V)}<section>${yapilacak(V)}</section><section class="mk2-gecmis-alan">${gecmisHtml(V)}</section>`;
function kartHtml(V, sayfa) {
  const l = V.lead, k = kimlik(l.contact), g = gercekTel(l.contact?.gsm_normalized), duz = V.yeni ? izin('lead.create') : izin('lead.update');
  return html`<header class="mk2-ust"><div class="mk2-ad"><div><h2 id="mk2-baslik">${V.yeni ? 'Yeni müşteri' : k.ad}</h2>${V.yeni ? '' : html`<p>${[k.alt, projeAdi(l.project_id), V.ek.tur === 'firma' ? V.ek.firma?.unvan : '', V.ek.tutar ? paraYaz(V.ek.tutar, V.ek.para) : ''].filter(Boolean).join('  ·  ')}</p>`}</div>
      ${V.yeni ? '' : html`<div class="mk2-eylem">${g ? html`<button type="button" class="mk2-ana" data-mk="ara">${ikon('telefon')} Ara</button>` : ''}<a class="mk2-dugme" href="/leads/${l.id}?sekme=konusma">${ikon('mesaj')} WhatsApp</a><a class="mk2-dugme" href="/leads/${l.id}?sekme=dosyalar">${ikon('dosya')} Dosyalar</a></div>`}
      ${sayfa ? html`<a class="mk2-dugme" href="/satis-motoru">Panoya dön</a>` : html`<button type="button" class="mk2-kapat" data-mk="kapat" aria-label="Kartı kapat">${ikon('kapat')}</button>`}</div>
    ${V.yeni ? '' : html`<div class="mk2-serit" role="group" aria-label="Aşama">${ASAMALAR.map(a => html`<button type="button" data-mk="asama" data-k="${a.k}" title="${a.aciklama}" ${a.k === simdiki(V)?.k ? 'aria-current="step"' : ''} style="--r:${a.renk}" ${duz ? '' : 'disabled'}>${a.ad}</button>`)}</div>`}</header>
  <div class="mk2-govde ${V.yeni ? 'tek' : ''}"><div class="mk2-sol"><div class="mk2-kay">${form(V)}</div>${duz ? html`<footer class="mk2-kaydet"><p class="mk2-hata" role="alert"></p><button type="button" class="mk2-ana" data-mk="kaydet">${V.yeni ? 'Müşteriyi oluştur' : 'Değişiklikleri kaydet'}</button></footer>` : ''}</div>
    ${V.yeni ? '' : html`<div class="mk2-sag"><div class="mk2-sekmeler" role="tablist">${sekmeler().map(([s, ad]) => html`<button type="button" role="tab" aria-selected="${V.sekme === s}" data-mk="sekme" data-k="${s}">${ad}${s === 'daire' && V.ilgiler.length ? ` (${V.ilgiler.length})` : ''}</button>`)}</div><div class="mk2-ic">${sagIc(V)}</div></div>`}</div>`;
}

// Kartı verilen kutuya kurar. ayar: { id | yeni, sayfa, kapat, degisti }
async function kur(kutu, ayar) {
  let V, kirli = false;
  await statuYukle();
  const yukleCiz = async () => {
    const eski = V, kay = kutu.querySelector('.mk2-kay')?.scrollTop || 0;
    V = { ...(ayar.id ? await yukle(ayar.id) : bosVeri(dizi(await sessiz(api('/musteri-karti/alanlar'), [])), ayar.yeni)), sekme: eski?.sekme || (ayar.sayfa && location.hash === '#sozlesme' ? 'sozlesme' : 'akis'), yaz: eski?.yaz, suz: eski?.suz, adet: eski?.adet };
    if (!kutu.isConnected && eski) return;
    kirli = false; kutu.innerHTML = String(kartHtml(V, ayar.sayfa)); const y = kutu.querySelector('.mk2-kay'); if (y && !eski?.yeni) y.scrollTop = kay; sozlesmeKur(); retCiz();
  };
  // İletişim reddi (satış eki kuruluysa): işaretli müşteriye otomatik satış mesajı ve arama görevi gitmez
  const retCiz = async () => {
    if (!window.soaSatis || !ayar.id) return; const r = await sessiz(api('/iletisim-ret/' + ayar.id, { sessiz: true }), null), e = $('.mk2-eylem'); if (!r || !e) return; V.ret = r; e.querySelector('[data-mk=ret]')?.remove(); $('.mk2-ret')?.remove();
    e.querySelector('[data-mk=tercih]')?.remove(); $('.mk2-tercih')?.remove();
    e.insertAdjacentHTML('beforeend', String(html`<button type="button" class="mk2-dugme" data-mk="ret">${r.ret ? 'İletişim reddini kaldır' : 'İletişim istemiyor'}</button>${r.kanallar ? html`<button type="button" class="mk2-dugme" data-mk="tercih">İletişim tercihleri</button>` : ''}`));
    if (!r.ret && r.kapali?.length) $('.mk2-ust').insertAdjacentHTML('beforeend', String(html`<p class="mk2-ret mk2-tercih" role="status"><b>Pazarlama için kapalı kanallar: ${r.kapali.map(k => r.kanallar[k]).join(', ')}.</b> Bu kanallardan otomatik satış iletişimi yapılmaz; ödeme ve randevu bildirimleri sürer.</p>`));
    if (r.ret) $('.mk2-ust').insertAdjacentHTML('beforeend', String(html`<p class="mk2-ret" role="status"><b>Bu müşteri satış amaçlı aranmak ve mesaj almak istemiyor.</b> Otomatik satış mesajı ve arama görevi gönderilmez; ödeme ve randevu bildirimleri sürer.${r.neden ? ' Neden: ' + r.neden + '.' : ''} ${[r.kim, r.zaman ? tarih(r.zaman) : ''].filter(Boolean).join(', ')}</p>`));
  };
  const $ = s => kutu.querySelector(s), id = () => V.lead.id;
  const sag = () => { const e = $('.mk2-ic'); if (e) e.innerHTML = String(sagIc(V)); sozlesmeKur(); };
  const sozlesmeKur = () => { const r = $('[data-aramalar]'); if (r) window.soaSatis.aramalar(r, { lead: V.lead }); const e = $('[data-sozlesme]'); if (e) window.soaSatis.musteri(e, { lead: V.lead, plan: V.ek.plan, daire: V.ilgiler[0]?.label || '', degisti: () => { ayar.degisti?.(); if (!kirli) yukleCiz(); } }); };
  // Sağ taraf yenilenirken soldaki kaydedilmemiş yazılar korunur
  const sagTazele = async () => { const y = await yukle(ayar.id); Object.assign(V, y); sag(); $('.mk2-sekmeler [data-k="daire"]').textContent = 'Daireler' + (V.ilgiler.length ? ` (${V.ilgiler.length})` : ''); ayar.degisti?.(); };
  const hata = (m, girdi) => { const h = $('.mk2-hata'); if (h) h.textContent = m; if (girdi) { girdi.setAttribute('aria-invalid', 'true'); girdi.focus(); girdi.scrollIntoView({ block: 'center' }); } };

  const kaydet = async b => {
    const f = $('.mk2-form'), v = Object.fromEntries(new FormData(f)), l = V.lead, c = l.contact || {}, firma = v.tur === 'firma'; hata('');
    f.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
    if (!v.first_name.trim()) return hata('Müşterinin adını yazın.', f.first_name);
    // Kayıttaki geçerli numara değişmediyse dokunulmaz (yurt dışı numaraları olduğu gibi kalır)
    const gsm = rakam(v.gsm) === rakam(c.gsm_normalized) && gercekTel(v.gsm) ? c.gsm_normalized : telOku(v.gsm);
    if (!gsm) return hata(v.gsm.trim() ? 'Telefon numarası eksik ya da hatalı.' : 'Müşterinin telefonunu yazın.', f.gsm);
    if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return hata('E-posta adresi hatalı.', f.email);
    if (firma && !v.f_unvan.trim()) return hata('Firma unvanını yazın.', f.f_unvan);
    if (V.yeni && !v.project_id) return hata('Proje seçin.', f.project_id);
    if (v.tutar.trim() && paraOku(v.tutar) == null) return hata('Tutarı rakamla yazın.', f.tutar);
    if (randevuGerekir(asama(v.asama), V.yeni ? 'NEW_LEAD' : l.journey_stage) && !(v.randevu && new Date(yerelIso(v.randevu)) > Date.now())) return hata(v.randevu ? 'Randevu tarihi geçmiş. İleri bir tarih ve saat seçin.' : `“${asama(v.asama).ad}” aşaması için randevu tarihini ve saatini seçin.`, f.randevu);
    const ek = { tutar: paraOku(v.tutar), para: v.para, kapanis: v.kapanis, ulke: v.ulke, aciklama: v.aciklama, tur: v.tur, ozel: Object.fromEntries(V.ozel.map(a => [a.id, v['ozel_' + a.id]])),
      firma: { unvan: v.f_unvan, vergi_no: v.f_vergi_no.replace(/\s/g, ''), vergi_dairesi: v.f_vergi_dairesi, gorev: v.f_gorev, adres: v.f_adres } };
    if (firma && ek.firma.vergi_no && !/^\d{10,11}$/.test(ek.firma.vergi_no)) return hata('Vergi numarası 10 ya da 11 haneli olmalı.', f.f_vergi_no);
    if (!firma) delete ek.firma;
    b.disabled = true; let yeniId = ayar.id, adim = 'Müşteri bilgileri';
    try {
      const kisi = { first_name: v.first_name.trim(), last_name: v.last_name.trim(), email: v.email.trim(), city: v.city.trim() };
      if (V.yeni) {
        const d = rakam(gsm), kod = ULKE_KODU.find(k => d.startsWith(k));
        if (!kod) throw new Error('Bu ülke kodu desteklenmiyor. Numarayı başında + ve ülke koduyla yazın.');
        const r = await api('/leads', { method: 'POST', body: { ...kisi, gsm: d.slice(kod.length), country_code: kod, contact_id: null, project_id: v.project_id, sales_assigned_user_id: v.sorumlu || null, campaign_id: null, lead_source_id: null, referred_by_contact_id: null, birth_year: null, has_investment_experience: null } });
        yeniId = r.id; ayar.id = r.id;
      } else {
        for (const k of ['occupation', 'birth_year', 'marital_status', 'has_investment_experience']) kisi[k] = c[k] ?? null;
        if (rakam(gsm) !== rakam(c.gsm_normalized)) kisi.gsm_normalized = gsm;
        await api('/leads/' + yeniId, { method: 'PATCH', body: { contact: kisi, project_id: v.project_id || null, campaign_id: l.campaign_id || null, lead_source_id: l.lead_source_id || null, sales_assigned_user_id: v.sorumlu || null, call_center_assigned_user_id: l.call_center_assigned_user_id || null } });
      }
      adim = 'Tutar, firma ve özel alanlar'; await api('/musteri-karti/' + yeniId, { method: 'PUT', body: ek });
      if (v.asama !== (V.yeni ? 'NEW_LEAD' : simdiki(V)?.k)) { adim = 'Aşama'; await asamaVer(yeniId, asama(v.asama), V.yeni ? 'NEW_LEAD' : l.journey_stage); }
      if (v.randevu && v.randevu !== yerel(V.randevu?.scheduled_at)) {
        adim = 'Randevu'; const a = V.randevu;
        await api(`/leads/${yeniId}/appointments` + (a ? '/' + a.id : ''), { method: a ? 'PATCH' : 'POST', body: { scheduled_at: yerelIso(v.randevu), appointment_type: a?.appointment_type || 'OFFICE', meeting_link: a?.meeting_link || null, location_name: a?.location_name || '', assigned_user_id: a?.assigned_user_id || v.sorumlu || null, address_text: a?.address_text || '', notes: a?.notes || '' } });
      }
      const yeniydi = V.yeni; bildir(yeniydi ? 'Müşteri oluşturuldu.' : 'Değişiklikler kaydedildi.'); ayar.yeni = null; ayar.kayitli?.(yeniId); await yukleCiz(); ayar.degisti?.();
    } catch (e) {
      // Müşteri oluştuysa kart artık o müşterinindir; yeniden kaydetmek ikinci kayıt açmaz
      if (V.yeni && ayar.id) { V.yeni = false; V.lead = { ...V.lead, ...(await sessiz(api('/leads/' + ayar.id), { id: ayar.id })) }; ayar.kayitli?.(ayar.id); }
      hata(`${adim} kaydedilemedi: ${e.message}`);
      if (V.yeni) { const l = await kayitliMi(gsm); if (l) $('.mk2-hata').insertAdjacentHTML('beforeend', String(html` <button type="button" class="mk2-link" data-mk="mevcut" data-id="${l.id}">Kayıtlı kartı aç: ${kimlik(l.contact).ad}</button>`)); } else ayar.degisti?.();
    } finally { b.disabled = false; }
  };
  const asamaYap = async k => {
    const a = asama(k), l = V.lead; if (k === simdiki(V)?.k) return;
    if (!a.hedef) return bildir(window.soaSatis ? 'Satış aşamasına, satış yönetici tarafından onaylanınca geçilir. Sözleşme sekmesinden daireyi bağlayın.' : 'Satış, Satış sayfasından tamamlanır.', { kotu: true });
    if (kirli) return bildir('Önce soldaki değişiklikleri kaydedin.', { kotu: true });
    try { if (randevuGerekir(a, l.journey_stage)) { if (!await randevuylaTasi(id(), a, { ad: kimlik(l.contact || {}).ad, kisi: l.sales_assigned_user_id })) return; } else await asamaVer(id(), a, l.journey_stage); bildir(`Aşama “${a.ad}” oldu.`); await yukleCiz(); ayar.degisti?.(); } catch (e) { bildir(e.message, { kotu: true }); if (randevuGerekir(a, l.journey_stage)) await sagTazele(); }
  };
  const gonder = async (f, tur) => {
    const v = Object.fromEntries(new FormData(f)), b = f.querySelector('.mk2-ana'), not = body => api(`/leads/${id()}/notes`, { method: 'POST', body: { body, note_type: 'manual', visibility: 'shared' } });
    if (tur === 'plan') { const g = planOku(f), r = planHesapla(g); if (r.hata) return bildir(r.hata, { kotu: true }); b.disabled = true; try { V.ek = await api('/musteri-karti/' + id(), { method: 'PUT', body: { plan: g } }); bildir('Ödeme planı kaydedildi.'); } catch (e) { bildir(e.message, { kotu: true }); } b.disabled = false; return; }
    if (!v.metin.trim()) return tur === 'etkinlik' ? bildir('Ne yapılacağını yazın.', { kotu: true }) : undefined;
    if (v.tur === 'randevu' && new Date(yerelIso(v.tarih)) <= Date.now()) return bildir('Bu tarih ve saat geçti. İleri bir saat seçin.', { kotu: true });
    b.disabled = true;
    try {
      if (tur === 'yorum') await not(v.metin.trim());
      else if (tur === 'eposta') { await not(`E-posta hazırlandı: ${v.konu.trim()}\n\n${v.metin.trim()}`); location.href = `mailto:${encodeURIComponent(V.lead.contact.email)}?subject=${encodeURIComponent(v.konu.trim())}&body=${encodeURIComponent(v.metin.trim())}`; }
      else if (v.tur === 'randevu') await api(`/leads/${id()}/appointments`, { method: 'POST', body: { scheduled_at: yerelIso(v.tarih), appointment_type: 'OFFICE', meeting_link: null, location_name: '', assigned_user_id: V.lead.sales_assigned_user_id || durum.kullanici.id, address_text: '', notes: v.metin.trim() } });
      else { const r = await api('/todos', { method: 'POST', body: { title: v.tur + (v.metin.trim() ? ': ' + v.metin.trim() : ''), due_at: yerelIso(v.tarih), lead_id: id() } }); if (r && 'lead_id' in r && r.lead_id !== id()) bildir('Etkinlik Yapılacaklar sayfasına eklendi ama bu karta bağlanamadı.', { kotu: true }); }
      await sagTazele(); if (tur !== 'etkinlik' || v.tur !== 'randevu') return;
      if (!kirli) await yukleCiz();
    } catch (e) { b.disabled = false; bildir(e.message, { kotu: true }); }
  };
  const teklif = async b => {
    const g = planOku(b.form), r = planHesapla(g); if (r.hata) return bildir(r.hata, { kotu: true });
    b.disabled = true;
    try { const t = await api(`/leads/${id()}/offers`, { method: 'POST', body: { unit_label: V.ilgiler[0]?.label || '', list_price: '', offer_price: String(g.bedel), currency: g.para, valid_until: yerel(Date.now() + 7 * 86400e3).slice(0, 10), down_payment: String(g.pesinat || ''), installment_count: String(g.taksit || ''),
      payment_plan_note: g.taksit ? `${g.taksit} taksit, aylık ${paraYaz(r.taksitTutari, g.para)}${r.araToplam ? `, ara ödemeler ${g.ara.map(a => `${tarih(a.tarih)} ${paraYaz(a.tutar, g.para)}`).join(' ve ')}` : ''}, toplam ${paraYaz(r.toplam, g.para)}` : 'Peşin', note: '', project_id: V.lead.project_id } }); bildir(t?.status === 'PENDING_APPROVAL' ? 'Teklif onaya gönderildi.' : 'Teklif eklendi, 7 gün geçerli.'); await sagTazele(); }
    catch (e) { bildir(e.message, { kotu: true }); b.disabled = false; }
  };
  const daireEkle = async () => {
    stil('kisi-karti'); const MD = await import('./kisi-karti-modallar.js');
    MD.daireModal({ lead: V.lead, ilgiler: V.ilgiler, ben: durum.kullanici, tazele: sagTazele });
  };

  kutu.addEventListener('click', async e => {
    const b = e.target.closest('[data-mk]'); if (!b) return;
    switch (b.dataset.mk) {
      case 'kapat': return ayar.kapat();
      case 'kaydet': return kaydet(b);
      case 'mevcut': ayar.id = b.dataset.id; ayar.yeni = null; ayar.kayitli?.(ayar.id); return yukleCiz();
      case 'ara': return musteriAra(b, id(), V.lead.contact?.gsm_normalized);
      case 'asama': return asamaYap(b.dataset.k);
      case 'sekme': V.sekme = b.dataset.k; kutu.querySelectorAll('.mk2-sekmeler button').forEach(x => x.setAttribute('aria-selected', x === b)); return sag();
      case 'yaz': V.yaz = b.dataset.k; $('.mk2-yaz').outerHTML = String(yazici(V)); return $('.mk2-yaz [name]')?.focus();
      case 'suz': V.suz = b.dataset.k; V.adet = 0; $('.mk2-gecmis-alan').innerHTML = String(gecmisHtml(V)); return;
      case 'daha': V.adet = (V.adet || 30) + 50; $('.mk2-gecmis-alan').innerHTML = String(gecmisHtml(V)); return;
      case 'bitir': b.disabled = true; try { await api(`/todos/${b.dataset.id}/complete`, { method: 'POST' }); bildir('Tamamlandı.'); await sagTazele(); } catch (x) { b.disabled = false; bildir(x.message, { kotu: true }); } return;
      case 'geldi': case 'gelmedi': case 'ertele': {
        const a = V.randevular.find(x => x.id === b.dataset.id); b.disabled = true;
        try { if (b.dataset.mk === 'ertele' ? await randevuSor(id(), { mevcut: a, ad: kimlik(V.lead.contact || {}).ad, baslik: 'Randevuyu ertele' }) : await randevuSonuc(id(), a.id, b.dataset.mk === 'geldi')) { if (kirli) await sagTazele(); else { await yukleCiz(); ayar.degisti?.(); } } } catch (x) { bildir(x.message, { kotu: true }); } b.disabled = false; return;
      }
      case 'daire': return daireEkle();
      case 'daire-sil': b.disabled = true; try { await api(`/leads/${id()}/interests/${b.dataset.id}`, { method: 'DELETE' }); await sagTazele(); } catch (x) { b.disabled = false; bildir(x.message, { kotu: true }); } return;
      case 'teklif': return teklif(b);
      case 'tercih': { const r = V.ret, m = document.createElement('dialog'); m.className = 'mk2-pencere'; m.innerHTML = String(html`<form method="dialog"><h3>İletişim tercihleri</h3><p>Müşterinin pazarlama amaçlı ulaşılmak istemediği kanalları işaretleyin. Ödeme ve randevu bildirimleri bundan etkilenmez.</p>${Object.entries(r.kanallar).map(([k, ad]) => html`<label><input type="checkbox" name="k" value="${k}" ${r.kapali.includes(k) ? 'checked' : ''}> ${ad} ile ulaşılmasın</label>`)}<div class="mk2-pencere-alt"><button value="vazgec" class="mk2-dugme">Vazgeç</button><button value="kaydet" class="mk2-dugme birincil">Kaydet</button></div></form>`); document.body.append(m);
        m.addEventListener('close', async () => { const k = m.returnValue === 'kaydet' ? [...m.querySelectorAll('[name=k]:checked')].map(x => x.value) : null; m.remove(); if (!k) return; try { await api('/iletisim-tercih/' + id(), { method: 'PUT', body: { kapali: k } }); bildir('İletişim tercihleri kaydedildi.'); await retCiz(); await sagTazele(); } catch (x) { bildir(x.message, { kotu: true }); } }); m.showModal(); return; }
      case 'ret': { let neden = ''; if (V.ret?.ret) { if (!confirm('İletişim reddi kaldırılsın mı? Müşteri yeniden otomatik mesaj ve arama görevi alabilir.')) return; } else { neden = prompt('Müşteri “satış iletişimi istemiyor” olarak işaretlenecek: otomatik satış mesajı ve arama görevi gitmeyecek. İsterseniz nedenini yazın.', ''); if (neden === null) return; }
        b.disabled = true; try { await api('/iletisim-ret/' + id(), { method: 'PUT', body: { ret: !V.ret?.ret, neden } }); bildir(V.ret?.ret ? 'İletişim reddi kaldırıldı.' : 'İşaretlendi. Bu müşteriye otomatik satış mesajı gitmeyecek.'); await retCiz(); await sagTazele(); } catch (x) { bildir(x.message, { kotu: true }); b.disabled = false; } return; }
      case 'plan-yazdir': return planYazdir(planOku(b.form), V);
      case 'ara-ekle': { const k = b.form.querySelector('[data-aralar]'); if (k.children.length >= 24) return bildir('En çok 24 ara ödeme yazılabilir.', { kotu: true }); k.insertAdjacentHTML('beforeend', String(araSatir())); k.lastElementChild.querySelector('input').focus(); return; }
      case 'ara-sil': { const f = b.form; b.closest('.mk2-ara').remove(); f.querySelector('[data-plan]').innerHTML = String(planSonuc(planOku(f))); return; }
      case 'plan-alt': { const f = b.form; f.pesinat.value = Number(b.dataset.pesinat).toLocaleString('tr-TR'); f.taksit.value = b.dataset.taksit; f.querySelector('[data-aralar]').innerHTML = ''; f.querySelector('[data-plan]').innerHTML = String(planSonuc(planOku(f))); return bildir('Seçenek forma yazıldı. Kaydetmeden önce dairenin vade koşullarını kontrol edin.'); }
      case 'ozel': if (kirli) return bildir('Önce karttaki değişiklikleri kaydedin.', { kotu: true }); return ozelAlanlar(V.ozel, yukleCiz);
    }
  });
  kutu.addEventListener('input', e => {
    if (e.target.closest('.mk2-form')) { kirli = true; e.target.removeAttribute('aria-invalid'); if (e.target.name === 'tur') $('.mk2-firma').hidden = e.target.value !== 'firma'; }
    const p = e.target.closest('.mk2-plan'); if (p) p.querySelector('[data-plan]').innerHTML = String(planSonuc(planOku(p)));
  });
  // Tutarlar yazıldıktan sonra binlik ayraçla gösterilir
  kutu.addEventListener('change', e => { if (['tutar', 'bedel', 'pesinat', 'sinir', 'araTutar'].includes(e.target.name)) { const n = paraOku(e.target.value); if (n != null) e.target.value = n.toLocaleString('tr-TR'); } });
  kutu.addEventListener('submit', e => { e.preventDefault(); if (e.target.classList.contains('mk2-form')) return $('[data-mk="kaydet"]')?.click(); const t = e.target.dataset.mkForm; if (t) gonder(e.target, t); });
  kutu.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.closest('.mk2-yaz')) { e.preventDefault(); e.target.form.requestSubmit(); } });
  await yukleCiz();
  return { kirliMi: () => kirli };
}

// ---------- özel alan tanımları ----------
async function ozelAlanlar(liste, bitti) {
  const { modal } = await import('../bilesen.js');
  const satir = a => html`<div class="mk2-oz" data-id="${a.id || ''}"><input name="ad" value="${a.ad || ''}" placeholder="Alan adı" aria-label="Alan adı" maxlength="60"><select name="tur" aria-label="Alan türü">${sec([['metin', 'Yazı'], ['sayi', 'Sayı'], ['tarih', 'Tarih'], ['liste', 'Seçenekli liste']], a.tur || 'metin')}</select><button type="button" class="mk2-link" data-oz="sil">Sil</button><input name="secenekler" value="${(a.secenekler || []).join(', ')}" placeholder="Seçenekleri virgülle ayırın" aria-label="Seçenekler" ${a.tur === 'liste' ? '' : 'hidden'}></div>`;
  const m = modal('Özel alanlar', html`<div class="mk2-ozl">${(liste.length ? liste : [{}]).map(satir)}</div><button type="button" class="mk2-link" data-oz="ekle">Alan ekle</button><p class="mk2-hata" role="alert"></p>`, { aciklama: 'Buradaki alanlar bütün müşteri kartlarında görünür.', genislik: 560, altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme birincil" data-oz="kaydet">Kaydet</button>` });
  m.kok.querySelector('.modal').classList.add('mk2-modal');
  m.kok.addEventListener('change', e => { if (e.target.name === 'tur') e.target.closest('.mk2-oz').querySelector('[name=secenekler]').hidden = e.target.value !== 'liste'; });
  m.kok.addEventListener('click', async e => {
    const b = e.target.closest('[data-oz]'); if (!b) return;
    if (b.dataset.oz === 'ekle') { const l = m.kok.querySelector('.mk2-ozl'); l.insertAdjacentHTML('beforeend', String(satir({}))); return l.lastElementChild.querySelector('input').focus(); }
    if (b.dataset.oz === 'sil') return b.closest('.mk2-oz').remove();
    const items = [...m.kok.querySelectorAll('.mk2-oz')].map(s => ({ id: s.dataset.id, ad: s.querySelector('[name=ad]').value, tur: s.querySelector('[name=tur]').value, secenekler: s.querySelector('[name=secenekler]').value.split(',') })).filter(a => a.id || a.ad.trim());
    b.disabled = true;
    try { await api('/musteri-karti/alanlar', { method: 'PUT', body: { items } }); m.kapat(); bildir('Özel alanlar kaydedildi.'); bitti(); } catch (x) { m.kok.querySelector('.mk2-hata').textContent = x.message; b.disabled = false; }
  });
}

// ---------- yandan açılan kart ----------
let acik = null;
export async function kartAc({ id = null, yeni = null, degisti = null, kapandi = null }) {
  acik?.zorla(); await stilBekle('musteri-karti');
  const odak = document.activeElement, p = document.createElement('div');
  p.className = 'mk2-perde'; p.innerHTML = `<div class="mk2 mk2-yan" role="dialog" aria-modal="true" aria-labelledby="mk2-baslik" tabindex="-1"><p class="mk2-bos">Yükleniyor</p></div>`;
  document.body.append(p); document.documentElement.classList.add('mk2-acik');
  const kutu = p.firstElementChild; let k = null; kutu.focus();
  const adres = i => { const u = new URL(location.href); if (i) u.searchParams.set('kart', i); else u.searchParams.delete('kart'); history.replaceState({}, '', u); };
  const zorla = () => { p.remove(); document.documentElement.classList.remove('mk2-acik'); document.removeEventListener('keydown', tus); removeEventListener('popstate', zorla); acik = null; };
  const kapat = () => { if (k?.kirliMi() && !confirm('Kaydetmediğiniz değişiklikler silinecek. Kart kapansın mı?')) return; zorla(); adres(null); kapandi?.(); odak?.isConnected && odak.focus(); };
  // Üstte pencere ya da menü açıkken Esc onu kapatır, kartı değil
  const tus = e => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.perde, .acilir')) kapat(); };
  acik = { zorla }; document.addEventListener('keydown', tus); addEventListener('popstate', zorla);
  p.addEventListener('mousedown', e => { if (e.target === p) kapat(); });
  // Karttan başka sayfaya geçilirse perde kalkar
  p.addEventListener('click', e => { const a = e.target.closest('a[href^="/"]'); if (!a) return; e.preventDefault(); e.stopPropagation(); if (k?.kirliMi() && !confirm('Kaydetmediğiniz değişiklikler silinecek. Devam edilsin mi?')) return; const h = a.getAttribute('href'); zorla(); adres(null); git(h); });
  if (id) adres(id);
  try { k = await kur(kutu, { id, yeni, kapat, degisti, kayitli: i => adres(i) }); }
  catch (e) { kutu.innerHTML = String(html`<p class="mk2-bos">${e.code === 404 ? 'Bu müşteri bulunamadı ya da görme yetkiniz yok.' : 'Kart açılamadı: ' + e.message}</p><button type="button" class="mk2-dugme">Kapat</button>`); kutu.querySelector('button').addEventListener('click', kapat); }
}

// ---------- tam sayfa (/leads/:id) ----------
const eskiMi = q => ['sekme', 'panel', 'duzenle'].some(k => q.has(k));
let eski = null;
export default {
  baslik: ctx => eski ? (typeof eski.baslik === 'function' ? eski.baslik(ctx) : eski.baslik) : 'Müşteri kartı',
  async ciz(ctx) {
    if (eskiMi(ctx.q)) { eski = (await import('./kisi-karti.js')).default; const g = await eski.ciz(ctx); return html`<p class="mk2-geri"><a href="/leads/${ctx.p.id}">Müşteri kartına dön</a></p>${g}`; }
    eski = null; await stilBekle('musteri-karti'); return html`<div class="mk2 mk2-sayfa"><p class="mk2-bos">Yükleniyor</p></div>`;
  },
  sonra(kok, ctx) {
    if (eski) return eski.sonra?.(kok, ctx);
    const kutu = kok.querySelector('.mk2');
    kur(kutu, { id: ctx.p.id, sayfa: true }).catch(e => { kutu.innerHTML = String(html`<p class="mk2-bos">${e.code === 404 ? 'Bu müşteri bulunamadı ya da görme yetkiniz yok.' : 'Kart açılamadı: ' + e.message}</p>`); });
  },
};
