// Satış motoru (/satis-motoru): Kanban, Liste, Etkinlikler ve Takvim görünümleri. Müşteri kartı yandan açılır.
// Uygulamanın kendi uçlarını kullanır (yetkiler aynen geçerlidir): /leads, /leads/:id/stage, /todos, /appointments, /ai/engine/board.
import { html, ham, api, durum, git, sayi, adSoyad, basHarf } from '../cekirdek.js';
import { ikon } from '../ikon.js';
import { ASAMALAR, asama, asamaBul, asamaVer, ozelAsamaVar, statuYukle, yaziRengi, gercekTel, kimlik, projeAdi, paraYaz, gunAnahtar, sure, bildir, musteriAra, stilBekle } from '../pano-ortak.js';
import { randevuylaTasi, randevuGerekir, randevuSonuc } from '../pano-randevu.js';
import { kartAc } from './musteri-karti.js';
import { surukle } from '../pano-surukle.js';
import { statuDuzenle } from '../pano-statu.js';

const GORUNUM = [['kanban', 'Kanban'], ['liste', 'Liste'], ['etkinlik', 'Etkinlikler'], ['takvim', 'Takvim']];
const DONEM = [['14', 'Son 14 gün'], ['30', 'Son 30 gün'], ['90', 'Son 90 gün'], ['0', 'Tüm zamanlar']];
const ADET = 20, SAYFA = 50, GUN = 86400e3;
const oku = () => { try { return JSON.parse(localStorage.getItem('soa_pano') || '{}'); } catch { return {}; } };
const yazAyar = () => { try { localStorage.setItem('soa_pano', JSON.stringify({ kisi: S.kisi, proje: S.proje, donem: S.donem, gorunum: S.gorunum })); } catch { /* gizli pencere */ } };
const POSTA = ham('<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>');
const saatYaz = t => new Date(t).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
const gunYaz = t => new Date(t).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', weekday: 'short' });

let S, V;
const suzgecAnahtari = () => JSON.stringify([durum.kullanici.id, S.kisi, S.proje, S.donem, S.q, S.f, S.sira, ASAMALAR.map(a => a.k)]);
// Ayrıntılı süzgeç ve sıralama (oturum boyunca geçerli; sayfa yenilenince sıfırlanır)
const BOS_F = () => ({ kaynak: '', kampanya: '', sehir: '', olusBas: '', olusSon: '', degBas: '', degSon: '' }), fSayi = () => Object.values(S.f).filter(Boolean).length;
const gunBas = g => new Date(g + 'T00:00:00+03:00').toISOString(), gunSon = g => new Date(new Date(g + 'T00:00:00+03:00').getTime() + GUN).toISOString();
// Liste başlıkları: [başlık, sıralama alanı]
const SUTUN = [['Müşteri', 'ad_sirala'], ['Sorumlu', ''], ['Telefon', ''], ['Kaynak', ''], ['Aşama', 'journey_stage'], ['Proje', 'project_id'], ['Tutar', ''], ['Oluşturulma Tarihi', 'created_at'], ['Değiştirilme', 'son_temas']];
function sifirla(q) {
  const a = oku(), ay = gunAnahtar(Date.now()).slice(0, 7);
  S = { gorunum: GORUNUM.some(g => g[0] === a.gorunum) ? a.gorunum : 'kanban', kisi: a.kisi || '', proje: durum.projeler.some(p => p.id === a.proje) ? a.proje : '', donem: a.donem || '14', q: '', asama: '', sayfa: 1, ay, kart: q.get('kart'), f: S?.f || BOS_F(), sira: S?.sira || { alan: 'son_temas', yon: 'desc' }, filtreAcik: false };
  // Panoya kısa süre sonra dönülürse son görülen kartlar hemen çizilir, tazesi arkadan gelir
  const d = V?.donmus?.anahtar === suzgecAnahtari() && Date.now() - V.donmus.t < 10 * 60e3 ? V.donmus : null;
  V = { sutun: d?.sutun || {}, ek: d?.ek || {}, toplam: d?.toplam || {}, kaynak: V?.kaynak || null, liste: null, etkinlik: null, takvim: null, sira: (V?.sira || 0) + 1, hazir: Boolean(d) };
}

// ---- veri ----
function suzgec(k) {
  const o = { sort_by: S.sira.alan, sort_dir: S.sira.yon }, F = S.f, tarihli = F.olusBas || F.olusSon || F.degBas || F.degSon;
  if (F.kaynak) o.source_id = F.kaynak; if (F.kampanya) o.campaign_id = F.kampanya; if (F.sehir) o.city = F.sehir; if (F.olusBas) o.created_at__gte = gunBas(F.olusBas); if (F.olusSon) o.created_at__lt = gunSon(F.olusSon); if (F.degBas) o.last_event_at__gte = gunBas(F.degBas); if (F.degSon) o.last_event_at__lt = gunSon(F.degSon);
  const t = asama(k)?.temel; if (t) { o.journey_stage = t; if (ozelAsamaVar()) o.statu = k; } if (t !== 'LOST') o.is_active = 'true';
  if (S.kisi === 'ben') o.assignee = durum.kullanici.id; else if (S.kisi === 'yok') o.sales_user = 'null'; else if (S.kisi) o.sales_user = S.kisi;
  if (S.proje) o.project_id = S.proje;
  if (S.q) o.q = S.q;
  else if (S.donem !== '0' && !tarihli) o[t === 'NEW_LEAD' ? 'created_at__gte' : 'last_event_at__gte'] = new Date(Date.now() - Number(S.donem) * GUN).toISOString();
  return o;
}
async function ekler(l) {
  if (!l.length) return;
  try { Object.assign(V.ek, await api('/musteri-karti/toplu', { method: 'POST', body: { ids: l.map(x => x.id) } })); } catch { /* tutarlar gösterilemez, pano çalışır */ }
}
// Kaynak adları: tanımlı kaynaklar, reklam kampanyaları ve kanal. Bir kez okunur.
const KANAL = { whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', web: 'Web sitesi', phone: 'Telefon', call: 'Arama', referral: 'Referans', store_visit: 'Ofis ziyareti', social: 'Sosyal medya', ads: 'Reklam' };
async function kaynakYukle() {
  if (V.kaynak) return;
  const al = (yol, q) => api(yol, { sorgu: q }).then(r => Array.isArray(r) ? r : r?.items || [], () => []), [a, b] = await Promise.all([al('/settings/lead-sources'), al('/campaigns', { limit: 500 })]);
  V.kaynak = Object.fromEntries([...a, ...b].filter(x => x?.id).map(x => [x.id, x.name || x.label || '']));
  const sirali = l => l.filter(x => x?.id && x.is_active !== false).map(x => [x.id, x.name || x.label || '']).sort((x, y) => x[1].localeCompare(y[1], 'tr')); V.kaynakL = sirali(a); V.kampanyaL = sirali(b);
}
const kampanya = l => l.campaign_name || l.campaign?.name || V.kaynak?.[l.campaign_id] || '';
const kaynak = l => l.lead_source?.name || V.kaynak?.[l.lead_source_id] || kampanya(l) || KANAL[String(l.lead_source_id || l.contact_channel || '').toLowerCase()] || '';
// Sütunun bütün müşterilerinin tutar toplamı (yalnız ekrandakilerin değil)
async function toplamYukle(k) { const benim = V.sira; try { const t = await api('/musteri-karti/toplam', { sorgu: suzgec(k) }); if (benim === V.sira) V.toplam[k] = t; } catch { /* toplam gösterilmez */ } }
// Eklenmiş aşama varsa sütun, müşterinin hangi aşamaya konduğunu bilen uçtan okunur
const leadUcu = k => k && ozelAsamaVar() ? '/musteri-karti/sutun' : '/leads';
async function sutunYukle(k, ekle = false) {
  const benim = V.sira, d = V.sutun[k] || {}, var_ = d.liste || [];
  // Taşıma ya da kart kaydından sonra, "devamını göster" ile açılmış kartlar kapanmasın diye aynı sayıda istenir
  const limit = ekle ? ADET : Math.min(200, Math.max(ADET, Math.ceil(var_.length / ADET) * ADET));
  try {
    const r = await api(leadUcu(k), { sorgu: { ...suzgec(k), limit, offset: ekle ? var_.length : 0 } }); await ekler(r.items);
    if (benim !== V.sira) return;
    V.sutun[k] = { liste: ekle ? [...var_, ...r.items.filter(x => !var_.some(y => y.id === x.id))] : r.items, toplam: r.total };
  } catch (e) { if (benim === V.sira) V.sutun[k] = { liste: var_, toplam: d.toplam ?? null, hata: e.message }; }
}
// Bütün sütunlar tek istekte. Uç yanıt vermezse sütunlar tek tek okunur.
async function panoYukle() {
  const benim = V.sira, sutunlar = ASAMALAR.map(a => ({ k: a.k, sorgu: Object.fromEntries(Object.entries({ ...suzgec(a.k), limit: Math.min(200, Math.max(ADET, Math.ceil((V.sutun[a.k]?.liste.length || 0) / ADET) * ADET)), offset: 0 }).filter(([, v]) => v !== undefined)) }));
  let r; try { r = await api('/musteri-karti/pano', { method: 'POST', body: { sutunlar } }); } catch { return false; }
  if (benim !== V.sira) return true;
  for (const { k } of sutunlar) { const d = r[k], e = V.sutun[k]; if (!d || d.hata) V.sutun[k] = { liste: e?.liste || [], toplam: e?.toplam ?? null, hata: d?.hata || 'Sütun okunamadı' }; else { Object.assign(V.ek, d.ek); V.sutun[k] = { liste: d.items, toplam: d.total }; V.toplam[k] = d.tutar; } }
  V.donmus = { anahtar: suzgecAnahtari(), t: Date.now(), sutun: V.sutun, ek: V.ek, toplam: V.toplam }; return true;
}
async function listeYukle() {
  const benim = V.sira;
  try { const r = await api(leadUcu(S.asama), { sorgu: { ...suzgec(S.asama), limit: SAYFA, offset: (S.sayfa - 1) * SAYFA } }); await ekler(r.items); if (benim === V.sira) V.liste = r; }
  catch (e) { if (benim === V.sira) V.liste = { items: [], total: 0, hata: e.message }; }
}
async function etkinlikYukle() {
  const benim = V.sira, u = S.kisi === 'ben' ? durum.kullanici.id : S.kisi && S.kisi !== 'yok' ? S.kisi : undefined;
  const [t, r, b] = await Promise.all([
    api('/todos', { sorgu: { status: 'OPEN', user_id: u, limit: 200, sort_by: 'due_at', sort_dir: 'asc' } }).catch(() => null),
    api('/appointments', { sorgu: { status: 'PLANNED', user_id: u, scheduled_at__gte: new Date(Date.now() - 30 * GUN).toISOString(), limit: 200, sort_by: 'scheduled_at', sort_dir: 'asc' } }).catch(() => null),
    api('/ai/engine/board', { sorgu: { days: 14 } }).catch(() => null)]);
  if (benim === V.sira) V.etkinlik = { isler: t?.items || [], randevular: r?.items || [], ekip: (b?.team || []).filter(g => !u || g.user_id === u), hata: !t && !r };
}
async function takvimYukle() {
  const benim = V.sira, u = S.kisi === 'ben' ? durum.kullanici.id : S.kisi && S.kisi !== 'yok' ? S.kisi : undefined, bas = new Date(S.ay + '-01T00:00:00+03:00'), [y, a] = S.ay.split('-').map(Number);
  const son = new Date(`${a === 12 ? y + 1 : y}-${String(a === 12 ? 1 : a + 1).padStart(2, '0')}-01T00:00:00+03:00`);
  try { const r = await api('/appointments', { sorgu: { user_id: u, scheduled_at__gte: bas.toISOString(), scheduled_at__lt: son.toISOString(), limit: 500, sort_by: 'scheduled_at', sort_dir: 'asc' } }); if (benim === V.sira) V.takvim = r; }
  catch (e) { if (benim === V.sira) V.takvim = { items: [], total: 0, hata: e.message }; }
}

// ---- çerçeve ----
const ust = () => html`<h1>Satış motoru</h1><button type="button" class="pn-yeni" data-pn="yeni" data-izin="lead.create">${ikon('arti')} Müşteri oluştur</button>`;
const sekmeler = () => html`<div class="pn-gor" role="tablist" aria-label="Görünüm">${GORUNUM.map(([k, ad]) => html`<button type="button" role="tab" aria-selected="${S.gorunum === k}" data-pn="gorunum" data-k="${k}">${ad}</button>`)}</div><a class="pn-kit" href="/materyaller">Satış kiti</a>`;
function arac() {
  const kl = durum.kullanicilar.filter(u => u.is_active !== false && u.id !== durum.kullanici.id).sort((a, b) => adSoyad(a).localeCompare(adSoyad(b), 'tr')), lead = ['kanban', 'liste'].includes(S.gorunum);
  const o = (v, ad, s) => html`<option value="${v}" ${s === v ? 'selected' : ''}>${ad}</option>`;
  return html`${lead ? html`<label class="pn-ara">${ikon('ara')}<input value="${S.q}" placeholder="Müşteri veya telefon ara" aria-label="Müşteri veya telefon ara" autocomplete="off"></label>` : ''}
    <select data-pn-sec="kisi" aria-label="Sorumlu">${o('', 'Tüm sorumlular', S.kisi)}${o('ben', 'Benimkiler', S.kisi)}${lead ? o('yok', 'Sahipsiz', S.kisi) : ''}${kl.map(u => o(u.id, adSoyad(u), S.kisi))}</select>
    ${lead ? html`${durum.projeler.length > 1 ? html`<select data-pn-sec="proje" aria-label="Proje">${o('', 'Tüm projeler', S.proje)}${durum.projeler.map(p => o(p.id, p.name, S.proje))}</select>` : ''}
      ${S.gorunum === 'liste' ? html`<select data-pn-sec="asama" aria-label="Aşama">${o('', 'Tüm aşamalar', S.asama)}${ASAMALAR.map(a => o(a.k, a.ad, S.asama))}</select>` : ''}
      <select data-pn-sec="donem" aria-label="Dönem" ${S.q || S.f.olusBas || S.f.olusSon || S.f.degBas || S.f.degSon ? 'disabled' : ''}>${DONEM.map(([k, ad]) => o(k, ad, S.donem))}</select>
      <span class="pn-filtre"><button type="button" class="pn-filtre-dugme ${fSayi() ? 'dolu' : ''}" data-pn="filtre" aria-expanded="${S.filtreAcik}">${ikon('ara')} Filtre${fSayi() ? html` <em>${fSayi()}</em>` : ''}</button>
      ${S.filtreAcik ? html`<form class="pn-filtre-panel" data-pn-filtre><b>Ayrıntılı filtre</b>
        <label><span>Kaynak</span><select name="kaynak">${o('', 'Hepsi', S.f.kaynak)}${(V.kaynakL || []).map(([id, ad]) => o(id, ad, S.f.kaynak))}</select></label>
        <label><span>Kampanya</span><select name="kampanya">${o('', 'Hepsi', S.f.kampanya)}${(V.kampanyaL || []).map(([id, ad]) => o(id, ad, S.f.kampanya))}</select></label>
        <label><span>Şehir</span><input name="sehir" value="${S.f.sehir}" placeholder="Ör. Ankara" autocomplete="off"></label>
        <fieldset><legend>Oluşturulma tarihi</legend><input type="date" name="olusBas" value="${S.f.olusBas}" aria-label="Oluşturulma başlangıç"><input type="date" name="olusSon" value="${S.f.olusSon}" aria-label="Oluşturulma bitiş"></fieldset>
        <fieldset><legend>Son işlem tarihi</legend><input type="date" name="degBas" value="${S.f.degBas}" aria-label="Son işlem başlangıç"><input type="date" name="degSon" value="${S.f.degSon}" aria-label="Son işlem bitiş"></fieldset>
        <p>Tarih seçtiğinizde üstteki dönem seçimi devre dışı kalır. Sorumlu, proje ve aşama üstteki kutulardan seçilir.</p>
        <div class="pn-filtre-alt"><button type="button" data-pn="filtre-sifirla">Sıfırla</button><button class="pn-yeni">Uygula</button></div></form>` : ''}</span>` : ''}`;
}

// ---- kanban ----
const gecti = (l, a) => { const t = a.temel === 'NEW_LEAD' ? l.created_at : l.last_event_at || l.pipeline_stage_updated_at || l.created_at; return { t, gec: t && Date.now() - new Date(t) >= a.gec * GUN }; };
const sorumlu = l => l.sales_assigned_user || l.current_assignee_user || l.call_center_assigned_user || null;
function onceki(t) {
  if (!t) return ''; const dk = Math.floor((Date.now() - new Date(t)) / 60e3), g = gunAnahtar(t), d = gunAnahtar(Date.now() - GUN);
  return dk < 1 ? 'Az önce' : dk < 60 ? `${dk} dk önce` : g === gunAnahtar(Date.now()) ? `${Math.floor(dk / 60)} saat önce` : g === d ? 'Dün' : g.split('-').reverse().join('.');
}
const kisiAvatar = u => html`<span class="pn-kisi"><i aria-hidden="true">${basHarf(u)}</i>${adSoyad(u)}</span>`;
// Adı bilinmeyen müşteride başlık telefonudur
const baslik = (k, g) => k.adsiz && g ? k.alt : k.ad;
function kart(l, a) {
  const c = l.contact || {}, k = kimlik(c), g = gercekTel(c.gsm_normalized), u = sorumlu(l), { t, gec } = gecti(l, a), e = V.ek[l.id], ad = baslik(k, g), kay = kaynak(l) || (k.adsiz ? k.ad.match(/\((.+)\)/)?.[1] : ''), pr = projeAdi(l.project_id);
  const alan = (b, v, x) => v ? html`<dt>${b}</dt><dd title="${x || v}">${v}</dd>` : '';
  return html`<article class="pn-kart" data-id="${l.id}" data-asama="${l.pipeline_stage || ''}" data-sutun="${a.k}">
    <header><button type="button" class="pn-ad" data-pn="ac">${ad}</button><time class="${gec ? 'gec' : ''}" title="${gec ? 'Uzun süredir işlem yok' : 'Son işlem'}">${onceki(t)}</time></header>${e?.tutar ? html`<strong class="pn-tutar">${paraYaz(e.tutar, e.para)}</strong>` : ''}
    <dl>${alan('Firma', e?.firma)}${alan('Proje', pr)}${alan('Kaynak', kay)}</dl>
    <footer>${u ? html`<span class="pn-sor" title="Sorumlu: ${adSoyad(u)}"><i aria-hidden="true">${basHarf(u)}</i><b>${adSoyad(u)}</b></span>` : html`<span class="pn-sor yok">Sorumlusu yok</span>`}
    <span class="pn-is">${g ? html`<button type="button" data-pn="ara" title="Ara: ${k.alt}" aria-label="${ad}: ara">${ikon('telefon')}</button><a href="/leads/${l.id}?sekme=konusma" title="WhatsApp ve SMS" aria-label="${ad}: mesaj yaz" draggable="false">${ikon('mesaj')}</a>` : ''}${c.email ? html`<a href="mailto:${c.email}" title="${c.email}" aria-label="${ad}: e-posta yaz" draggable="false">${POSTA}</a>` : ''}${a.hedef ? html`<button type="button" class="pn-tasi" data-pn="tasi" title="Aşamasını değiştir" aria-label="${ad}: aşamasını değiştir" aria-haspopup="menu">${ikon('ok')}</button>` : ''}</span></footer></article>`;
}
const yonetici = () => ['OWNER', 'ADMIN'].includes(durum.kullanici.role);
function sutunIc(a) {
  const d = V.sutun[a.k], t = Object.entries(V.toplam[a.k] || {}), ekle = a.hedef && a.temel !== 'LOST', yon = yonetici();
  return html`<header title="${a.aciklama}">${yon ? html`<button type="button" class="pn-had" data-pn="statu" data-k="${a.k}" title="${a.aciklama || 'Aşamayı düzenle'}"><h2>${a.ad}</h2></button>` : html`<h2>${a.ad}</h2>`}<b>${d && d.toplam != null ? sayi(d.toplam) : ''}</b>${yon ? html`<button type="button" class="pn-kalem" data-pn="statu" data-k="${a.k}" title="Aşamayı düzenle" aria-label="${a.ad} aşamasını düzenle">${ikon('kalem')}</button>` : ''}</header>
    ${yon && a.temel !== 'SALE_COMPLETED' ? html`<button type="button" class="pn-arti" data-pn="statu-ekle" data-k="${a.k}" title="Yanına aşama ekle" aria-label="${a.ad} aşamasının yanına aşama ekle">${ikon('arti')}</button>` : ''}
    <div class="pn-top"><span>${t.length ? t.map(([p, v]) => paraYaz(Math.round(v), p)).join(' + ') : '₺0'}</span>${ekle ? html`<button type="button" data-pn="yeni" data-k="${a.k}" data-izin="lead.create" title="Bu aşamaya müşteri ekle" aria-label="${a.ad} aşamasına müşteri ekle">${ikon('arti')}${a.k === 'NEW_LEAD' ? ' Hızlı müşteri' : ''}</button>` : ''}</div>
    <div class="pn-govde" tabindex="0" aria-label="${a.ad} müşterileri">${!d ? html`<p class="pn-bos">Yükleniyor</p>` : d.hata && !d.liste.length ? html`<p class="pn-bos">Yüklenemedi: ${d.hata}</p>`
      : d.liste.length ? html`${d.liste.map(l => kart(l, a))}${d.toplam > d.liste.length ? html`<button type="button" class="pn-daha" data-pn="daha" data-k="${a.k}">${sayi(d.toplam - d.liste.length)} müşteri daha</button>` : ''}` : S.q ? html`<p class="pn-bos">Aramaya uyan yok</p>` : ''}</div>`;
}
const kanban = () => html`<div class="pn-dis"><button type="button" class="pn-kay sol" data-pn="kay" data-y="-1" aria-label="Sola kaydır" hidden>${ikon('sol')}</button><div class="pn-pano">${ASAMALAR.map(a => html`<section class="pn-sutun" data-sutun="${a.k}" style="--r:${a.renk};--y:${yaziRengi(a.renk)}">${sutunIc(a)}</section>`)}</div><button type="button" class="pn-kay sag" data-pn="kay" data-y="1" aria-label="Sağa kaydır" hidden>${ikon('sag')}</button></div>`;

// ---- liste ----
function asamaCubugu(a) {
  if (!a) return ''; const i = ASAMALAR.indexOf(a), dolu = a.temel === 'LOST' ? ASAMALAR.length : i + 1;
  return html`<span class="pn-cubuk" style="--r:${a.renk}" aria-hidden="true">${ASAMALAR.map((_, n) => html`<i class="${n < dolu ? 'dolu' : ''}"></i>`)}</span><small>${a.ad}</small>`;
}
function liste() {
  const r = V.liste; if (!r) return html`<p class="pn-bos genis">Yükleniyor</p>`; if (r.hata) return html`<p class="pn-bos genis">Yüklenemedi: ${r.hata}</p>`;
  if (!r.items.length) return html`<p class="pn-bos genis">Bu süzgeçlere uyan müşteri yok.</p>`;
  const son = Math.min(S.sayfa * SAYFA, r.total);
  return html`<div class="pn-tablo"><table><thead><tr>${SUTUN.map(([ad, alan]) => html`<th class="${ad === 'Tutar' ? 'sag' : ''}" ${alan && S.sira.alan === alan ? html`aria-sort="${S.sira.yon === 'asc' ? 'ascending' : 'descending'}"` : ''}>${alan ? html`<button type="button" class="pn-sirala" data-pn="sirala" data-alan="${alan}" title="Sıralamak için tıklayın; tekrar tıklayınca yön değişir">${ad}<i>${S.sira.alan === alan ? (S.sira.yon === 'asc' ? '▲' : '▼') : '↕'}</i></button>` : ad}</th>`)}</tr></thead><tbody>${r.items.map(l => {
    const c = l.contact || {}, k = kimlik(c), e = V.ek[l.id], a = asamaBul(l.journey_stage, e?.statu), g = gercekTel(c.gsm_normalized), u = sorumlu(l), kay = kaynak(l);
    return html`<tr data-id="${l.id}"><td class="genis"><button type="button" class="pn-ad" data-pn="ac">${k.ad}</button><small>${e?.firma || c.email || ''}</small></td><td>${u ? kisiAvatar(u) : html`<span class="soluk">Atanmamış</span>`}</td><td>${g ? k.alt : html`<span class="soluk">Yok</span>`}</td><td class="genis">${kay}</td><td>${asamaCubugu(a)}</td><td>${projeAdi(l.project_id)}</td><td class="sag">${e?.tutar ? paraYaz(e.tutar, e.para) : ''}</td><td>${onceki(l.created_at)}</td><td>${onceki(l.last_event_at || l.created_at)}</td></tr>`; })}</tbody></table></div>
    <div class="pn-sayfa"><span>${sayi((S.sayfa - 1) * SAYFA + 1)}-${sayi(son)} / ${sayi(r.total)} müşteri</span><button type="button" data-pn="sayfa" data-y="-1" ${S.sayfa <= 1 ? 'disabled' : ''}>Önceki</button><button type="button" data-pn="sayfa" data-y="1" ${son >= r.total ? 'disabled' : ''}>Sonraki</button></div>`;
}

// ---- etkinlikler ----
function etkinlik() {
  const e = V.etkinlik; if (!e) return html`<p class="pn-bos genis">Yükleniyor</p>`; if (e.hata) return html`<p class="pn-bos genis">Etkinlikler yüklenemedi. Sayfayı yenileyin.</p>`;
  const bg = gunAnahtar(Date.now()), l = [...e.isler.map(t => ({ t: t.due_at, ad: t.title, lead: t.lead_id, is: t.id })), ...e.randevular.map(r => ({ t: r.scheduled_at, ad: `Randevu: ${kimlik(r.contact || null, adSoyad(r.contact)).ad}`, lead: r.lead_id, kisi: r.assigned_user_id, rnd: r.id }))].sort((a, b) => String(a.t || '9').localeCompare(String(b.t || '9')));
  const g = [['Geciken', l.filter(x => x.t && gunAnahtar(x.t) < bg)], ['Bugün', l.filter(x => x.t && gunAnahtar(x.t) === bg)], ['Sonraki günler', l.filter(x => !x.t || gunAnahtar(x.t) > bg)]];
  const kisi = id => adSoyad(durum.kullanicilar.find(u => u.id === id));
  return html`<div class="pn-etk"><div>${g.map(([ad, x]) => html`<section class="pn-kutu"><h2>${ad} <span>${x.length}</span></h2>${x.length ? x.map(i => html`<div class="pn-satir" ${i.lead ? html`data-id="${i.lead}"` : ''}>${ikon(i.is ? 'saat' : 'takvim')}${i.lead ? html`<button type="button" class="pn-ad" data-pn="ac">${i.ad}</button>` : html`<b>${i.ad}</b>`}<span>${i.kisi ? kisi(i.kisi) : ''}</span><time>${i.t ? `${gunYaz(i.t)} ${saatYaz(i.t)}` : 'Tarihsiz'}</time><span class="mk2-is-dg">${i.is ? html`<button type="button" class="tamam" data-pn="bitir" data-is="${i.is}" aria-label="Tamamlandı: ${i.ad}">${ikon('onay')} Tamamlandı</button>` : html`<button type="button" class="tamam" data-pn="geldi" data-rnd="${i.rnd}">${ikon('onay')} Geldi</button><button type="button" data-pn="gelmedi" data-rnd="${i.rnd}">Gelmedi</button>`}</span></div>`) : html`<p class="pn-bos">${ad === 'Geciken' ? 'Geciken iş yok' : 'Planlı iş yok'}</p>`}</section>`)}</div>
    <div><section class="pn-kutu"><h2>İlgilenilmeyi bekleyenler</h2>${e.ekip.length ? e.ekip.map(k => html`<h3>${k.name || 'Sahipsiz'} <span>${k.count}</span></h3>${(k.leads || []).map(x => html`<div class="pn-satir" data-id="${x.lead_id}"><button type="button" class="pn-ad" data-pn="ac">${kimlik(null, x.name).ad}</button><span>${(x.needs || []).join(', ')}</span><time>${sure(x.since)}</time></div>`)}${k.count > (k.leads || []).length ? html`<p class="pn-bos">${k.count - (k.leads || []).length} müşteri daha</p>` : ''}`) : html`<p class="pn-bos">Bekleyen yok</p>`}</section></div></div>`;
}

// ---- takvim ----
function takvim() {
  const [y, a] = S.ay.split('-').map(Number), ilk = (new Date(Date.UTC(y, a - 1, 1)).getUTCDay() + 6) % 7, gs = new Date(Date.UTC(y, a, 0)).getUTCDate(), bg = gunAnahtar(Date.now()), l = V.takvim?.items || [], g = {};
  for (const r of l) if (r.status !== 'CANCELLED') (g[gunAnahtar(r.scheduled_at)] ||= []).push(r);
  const DR = { ATTENDED: 'geldi', NO_SHOW: 'gelmedi' };
  return html`<div class="pn-ay"><button type="button" data-pn="ay" data-y="-1" aria-label="Önceki ay">${ikon('sol')}</button><h2>${new Date(Date.UTC(y, a - 1, 15)).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}</h2><button type="button" data-pn="ay" data-y="1" aria-label="Sonraki ay">${ikon('sag')}</button><span>${!V.takvim ? 'Yükleniyor' : V.takvim.hata ? 'Yüklenemedi: ' + V.takvim.hata : `${Object.values(g).flat().length} randevu`}</span><a class="pn-kit" href="/calendar">Tüm takvim</a></div>
    <div class="pn-tak" role="list">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(d => html`<b aria-hidden="true">${d}</b>`)}${Array.from({ length: ilk }, () => html`<i></i>`)}${Array.from({ length: gs }, (_, i) => { const k = `${S.ay}-${String(i + 1).padStart(2, '0')}`, x = g[k] || [];
      return html`<div class="${k === bg ? 'bugun' : ''} ${x.length ? '' : 'bos'}" role="listitem"><em>${i + 1}</em>${x.slice(0, S.gun === k ? 99 : 4).map(r => html`<div data-id="${r.lead_id}"><button type="button" class="pn-rnd ${DR[r.status] || ''}" data-pn="ac" title="${DR[r.status] === 'geldi' ? 'Geldi' : DR[r.status] ? 'Gelmedi' : 'Planlandı'}"><time>${saatYaz(r.scheduled_at)}</time> ${kimlik(r.contact || null, adSoyad(r.contact)).ad}</button></div>`)}${x.length > 4 && S.gun !== k ? html`<button type="button" class="pn-daha" data-pn="gun" data-k="${k}">${x.length - 4} randevu daha</button>` : ''}</div>`; })}</div>`;
}
const govde = () => ({ kanban, liste, etkinlik, takvim })[S.gorunum]();

export default {
  baslik: 'Satış motoru',
  async ciz(ctx) { await Promise.all([stilBekle('satis-panosu', 'musteri-karti'), statuYukle()]); sifirla(ctx.q); return html`<div class="pn" data-g="${S.gorunum}"><header class="pn-ust">${ust()}<div id="pn-arac" class="pn-arac">${arac()}</div></header><div id="pn-gor" class="pn-sekme">${sekmeler()}</div><div id="pn-govde">${govde()}</div></div>`; },
  sonra(kok) {
    kok.classList.add('pano-sayfa');
    const $ = s => kok.querySelector(s), yaz = (s, h) => { const e = $(s); if (e) e.innerHTML = String(h); }, cizGovde = () => { yaz('#pn-govde', govde()); boyla(); };
    let sur = null; const bekleyen = new Set();
    // Kart sürüklenirken sütun yeniden çizilmez; bırakılınca çizilir
    const cizSutun = k => { if (sur?.suruyor()) return bekleyen.add(k); if (!asama(k)) return; const e = $(`.pn-sutun[data-sutun="${k}"]`); if (!e) return; const h = String(sutunIc(asama(k))); if (e.cizili === h) return; const y = e.querySelector('.pn-govde')?.scrollTop || 0; e.innerHTML = h; e.cizili = h; e.querySelector('.pn-govde').scrollTop = y; };
    // Sayfa değil sütunlar kaydırılsın diye pano ve liste, pencerenin kalan boyuna oturur
    const oklar = () => { const p = $('.pn-pano'); if (!p) return; $('.pn-kay.sol').hidden = p.scrollLeft < 8; $('.pn-kay.sag').hidden = p.scrollLeft + p.clientWidth > p.scrollWidth - 8; };
    function boyla() { const g = $('#pn-govde'); if (!g) return removeEventListener('resize', boyla); $('.pn').style.setProperty('--yuk', Math.max(380, innerHeight - g.getBoundingClientRect().top - scrollY - 22) + 'px'); oklar(); }
    addEventListener('resize', boyla); kok.addEventListener('scroll', e => { if (e.target.classList?.contains('pn-pano')) oklar(); }, true);
    // bosalt: süzgeç değişti, eski kayıtlar gösterilmesin. Yoksa ekrandakiler yerinde kalır ve sessizce tazelenir.
    const yenile = async (bosalt = true) => {
      const benim = ++V.sira, g = S.gorunum; const kay = kaynakYukle();
      if (bosalt) { V.sutun = {}; V.toplam = {}; V.liste = V.etkinlik = V.takvim = null; cizGovde(); }
      if (g === 'kanban') { const [tek] = await Promise.all([panoYukle(), kay]); if (tek) { if (benim === V.sira) ASAMALAR.forEach(a => cizSutun(a.k)); return; } }
      if (g === 'kanban') await Promise.all(ASAMALAR.map(async a => { await Promise.all([sutunYukle(a.k), toplamYukle(a.k), kay]); if (benim === V.sira) cizSutun(a.k); }));
      else { await kay; await ({ liste: listeYukle, etkinlik: etkinlikYukle, takvim: takvimYukle })[g](); if (benim === V.sira) cizGovde(); }
    };
    const kartiAc = id => kartAc({ id, degisti: () => yenile(false) });
    yenile(!V.hazir); if (S.kart) kartiAc(S.kart);

    const tasi = async (id, eskiAsama, eskiSutun, a) => {
      if (a.k === eskiSutun) return; if (!a.hedef) return bildir(window.soaSatis ? 'Satış aşamasına, satış yönetici tarafından onaylanınca geçilir. Müşteri kartındaki Sözleşme sekmesinden daireyi bağlayın.' : 'Satış, Satış sayfasından tamamlanır.', { kotu: true });
      const e = V.sutun[eskiSutun], h = V.sutun[a.k], es = asama(eskiSutun), i = (e?.liste || []).findIndex(x => String(x.id) === id), l = e?.liste[i], ad = l ? kimlik(l.contact || {}).ad : 'Müşteri';
      const tazele = () => Promise.all([eskiSutun, a.k].map(async k => { await Promise.all([sutunYukle(k), toplamYukle(k)]); cizSutun(k); }));
      const sorulur = randevuGerekir(a, es.temel);
      if (sorulur) { try { if (!await randevuylaTasi(id, a, { ad, kisi: l?.sales_assigned_user_id })) return; bildir(`${ad}: ${a.ad}`); } catch (x) { bildir(x.message, { kotu: true }); } return tazele(); }
      // Kart hemen yeni sütununda görünür; sunucu kabul etmezse yerine döner
      if (l && h?.liste) { e.liste.splice(i, 1); if (e.toplam) e.toplam--; h.liste.unshift({ ...l, pipeline_stage: a.temel === es.temel ? l.pipeline_stage : a.hedef, last_event_at: new Date().toISOString() }); h.toplam = (h.toplam || 0) + 1; cizSutun(eskiSutun); cizSutun(a.k); const y = $(`.pn-sutun[data-sutun="${a.k}"] .pn-kart[data-id="${id}"]`); y?.classList.add('geldi'); }
      try {
        await asamaVer(id, a, es.temel);
        bildir(`${ad}: ${a.ad}`, { geri: eskiAsama && es.hedef ? async () => { try { await asamaVer(id, es, a.temel, eskiAsama); } catch (x) { bildir(x.message, { kotu: true }); } await tazele(); } : null });
      } catch (x) { bildir(x.message, { kotu: true }); }
      await tazele();
    };
    const menu = b => {
      document.querySelector('.pn-menu')?.remove();
      const k = b.closest('.pn-kart'), r = b.getBoundingClientRect(), m = document.createElement('div'); m.className = 'pn-menu'; m.setAttribute('role', 'menu');
      m.innerHTML = String(html`${ASAMALAR.filter(a => a.hedef && a.k !== k.dataset.sutun).map(a => html`<button type="button" role="menuitem" data-k="${a.k}" style="--r:${a.renk}">${a.ad}</button>`)}`); document.body.append(m);
      m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = Math.max(8, r.bottom + 6 + m.offsetHeight > innerHeight ? r.top - m.offsetHeight - 6 : r.bottom + 6) + 'px';
      const kapat = () => { m.remove(); document.removeEventListener('pointerdown', dis, true); document.removeEventListener('keydown', esc); removeEventListener('scroll', kapat, true); };
      const dis = e => { if (!m.contains(e.target)) kapat(); }, esc = e => { if (e.key === 'Escape') { kapat(); b.focus(); } };
      m.addEventListener('click', e => { const x = e.target.closest('[data-k]'); if (!x) return; kapat(); tasi(k.dataset.id, k.dataset.asama, k.dataset.sutun, asama(x.dataset.k)); });
      setTimeout(() => { document.addEventListener('pointerdown', dis, true); document.addEventListener('keydown', esc); addEventListener('scroll', kapat, true); m.querySelector('button').focus({ preventScroll: true }); }, 0);
    };

    kok.addEventListener('click', async e => {
      const b = e.target.closest('[data-pn]');
      if (!b) { const k = e.target.closest('.pn-kart, .pn-tablo tr[data-id]'); if (k && !e.target.closest('a') && !String(getSelection())) kartiAc(k.dataset.id); return; }
      const id = b.closest('[data-id]')?.dataset.id;
      switch (b.dataset.pn) {
        case 'gorunum': S.gorunum = b.dataset.k; S.sayfa = 1; if (S.kisi === 'yok' && !['kanban', 'liste'].includes(S.gorunum)) S.kisi = ''; yazAyar(); $('.pn').dataset.g = S.gorunum; yaz('#pn-gor', sekmeler()); yaz('#pn-arac', arac()); return yenile();
        case 'ac': return kartiAc(id);
        case 'yeni': return kartAc({ yeni: { asama: b.dataset.k || 'NEW_LEAD', ...(S.proje ? { project_id: S.proje } : {}) }, degisti: () => yenile(false) });
        case 'statu': return statuDuzenle(b.closest('header'), { k: b.dataset.k, bitti: () => yenile() });
        case 'statu-ekle': return statuDuzenle(b, { sonra: b.dataset.k, bitti: () => yenile() });
        case 'kay': { const p = $('.pn-pano'); return p.scrollBy({ left: Number(b.dataset.y) * p.clientWidth * .7, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
        case 'daha': b.disabled = true; b.textContent = 'Yükleniyor'; await sutunYukle(b.dataset.k, true); return cizSutun(b.dataset.k);
        case 'gun': S.gun = b.dataset.k; return cizGovde();
        case 'sayfa': S.sayfa += Number(b.dataset.y); await yenile(); return;
        case 'sirala': { const al = b.dataset.alan; S.sira = S.sira.alan === al ? { alan: al, yon: S.sira.yon === 'asc' ? 'desc' : 'asc' } : { alan: al, yon: ['created_at', 'son_temas'].includes(al) ? 'desc' : 'asc' }; S.sayfa = 1; await yenile(); return; }
        case 'filtre': S.filtreAcik = !S.filtreAcik; if (S.filtreAcik) await kaynakYukle(); yaz('#pn-arac', arac()); return;
        case 'filtre-sifirla': S.f = BOS_F(); S.filtreAcik = false; S.sayfa = 1; yaz('#pn-arac', arac()); await yenile(); return;
        case 'ay': { const [y, a] = S.ay.split('-').map(Number), d = new Date(Date.UTC(y, a - 1 + Number(b.dataset.y), 1)); S.ay = d.toISOString().slice(0, 7); return yenile(); }
        case 'bitir': b.disabled = true; try { await api(`/todos/${b.dataset.is}/complete`, { method: 'POST' }); bildir('Tamamlandı.'); yenile(false); } catch (x) { b.disabled = false; bildir(x.message, { kotu: true }); } return;
        case 'geldi': case 'gelmedi': b.disabled = true; try { if (await randevuSonuc(id, b.dataset.rnd, b.dataset.pn === 'geldi')) yenile(false); } catch (x) { bildir(x.message, { kotu: true }); } b.disabled = false; return;
        case 'ara': { const l = (V.sutun[b.closest('.pn-kart').dataset.sutun]?.liste || []).find(x => String(x.id) === id); return musteriAra(b, id, l?.contact?.gsm_normalized); }
        case 'tasi': return menu(b);
      }
    });
    kok.addEventListener('submit', e => { const f = e.target.closest('[data-pn-filtre]'); if (!f) return; e.preventDefault(); const v = Object.fromEntries(new FormData(f)); S.f = { ...BOS_F(), ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x).trim()])) }; if (S.f.olusBas && S.f.olusSon && S.f.olusSon < S.f.olusBas) [S.f.olusBas, S.f.olusSon] = [S.f.olusSon, S.f.olusBas]; if (S.f.degBas && S.f.degSon && S.f.degSon < S.f.degBas) [S.f.degBas, S.f.degSon] = [S.f.degSon, S.f.degBas]; S.filtreAcik = false; S.sayfa = 1; yaz('#pn-arac', arac()); yenile(); });
    kok.addEventListener('change', e => { const s = e.target.closest('[data-pn-sec]'); if (!s) return; S[s.dataset.pnSec] = s.value; S.sayfa = 1; yazAyar(); yenile(); });
    let bekle = 0;
    kok.addEventListener('input', e => { if (!e.target.closest('.pn-ara')) return; clearTimeout(bekle); const v = e.target.value.trim(); bekle = setTimeout(() => { if (v === S.q || v.length === 1) return; S.q = v; S.sayfa = 1; const d = $('[data-pn-sec="donem"]'); if (d) d.disabled = Boolean(v); yenile(); }, 350); });

    sur = surukle(kok, { birak: (t, a) => tasi(t.id, t.asama, t.sutun, a), bitti: () => { const l = [...bekleyen]; bekleyen.clear(); l.forEach(cizSutun); } });
  },
};
