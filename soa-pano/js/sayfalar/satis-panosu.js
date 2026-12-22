// Satış panosu (/satis-motoru): günün işleri, aşama sütunları, bekleyenler ve hareketler.
// Yeni sunucu ucu yoktur; uygulamanın kendi uçlarını kullanır (yetkiler aynen geçerlidir):
// /leads, /leads/:id/stage, /ai/engine/board, /ai/impact/engine-funnel, /appointments
import { html, api, durum, git, sayi, telefon, adSoyad, basHarf, BASE } from '../cekirdek.js';
import { ikon } from '../ikon.js';

// Sütunlar: ad, altında o sütundaki müşteriyle ne yapılacağı, kart bırakılınca verilecek süreç aşaması,
// ve kaç gün sessizlikten sonra kartın uyarı rengine döneceği.
const SUTUN = [
  { k: 'NEW_LEAD', ad: 'Yeni', is: 'Hemen arayın', hedef: 'NEW', gec: 1 },
  { k: 'UNREACHED', ad: 'Ulaşılamadı', is: 'Farklı saatte tekrar deneyin', hedef: 'DROPPED_UNREACHABLE', gec: 3 },
  { k: 'CONTACTED', ad: 'Görüşüldü', is: 'Randevu verin', hedef: 'CONTACTED', gec: 3 },
  { k: 'APPOINTMENT_SET', ad: 'Randevu', is: 'Randevuyu teyit edin', hedef: 'APPOINTMENT_BOOKED', gec: 5 },
  { k: 'CAME_TO_OFFICE', ad: 'Ofise geldi', is: 'Teklif verin', hedef: 'APPOINTMENT_DONE', gec: 3 },
  { k: 'OFFER_MADE', ad: 'Teklif', is: 'Teklifi takip edin', hedef: 'OFFER_MADE', gec: 3 },
  { k: 'SALE_COMPLETED', ad: 'Satış', is: 'Tebrikler, evrakı tamamlayın', hedef: null, gec: Infinity },
];
const DONEM = [['14', 'Son 14 gün'], ['30', 'Son 30 gün'], ['90', 'Son 90 gün'], ['0', 'Tüm zamanlar']];
const ADET = 20, GUN = 86400e3;
const oku = () => { try { return JSON.parse(localStorage.getItem('soa_pano') || '{}'); } catch { return {}; } };
const yazAyar = () => { try { localStorage.setItem('soa_pano', JSON.stringify({ kisi: S.kisi, proje: S.proje, donem: S.donem })); } catch { /* gizli pencere */ } };

let S, V;
function sifirla() {
  const a = oku();
  S = { gorunum: 'pano', kisi: a.kisi || '', proje: a.proje || '', donem: a.donem || '14', q: '', ihtiyac: '' };
  V = { sutun: {}, yan: false, board: null, huni: null, randevu: null, sira: 0 };
}

// ---- metinler ----
const KAYNAK_ADI = /^(facebook|instagram|whatsapp|web( ?sitesi)?|google|tiktok|form|no name|isimsiz)?[\s\-–—.]*$/i;
// Formdan adsız gelen kayıtlar "Facebook -" gibi görünür; onların yerine telefon numarası yazılır.
function kimlik(ad, gsm) {
  const temiz = String(ad || '').replace(/[\s\-–—]+$/, '').trim();
  if (temiz && !KAYNAK_ADI.test(temiz)) return { ad: temiz, alt: telefon(gsm) };
  return { ad: gsm ? telefon(gsm) : 'Adı yok', alt: temiz && !/no name|isimsiz/i.test(temiz) ? `${temiz} kaydı, adı yok` : 'Adı henüz girilmemiş' };
}
const gun = t => t ? Math.floor((Date.now() - new Date(t).getTime()) / GUN) : null;
function sure(t) {
  if (!t) return '';
  const dk = Math.max(0, Math.floor((Date.now() - new Date(t).getTime()) / 60e3));
  return dk < 60 ? `${Math.max(1, dk)} dakika` : dk < 1440 ? `${Math.floor(dk / 60)} saat` : `${Math.floor(dk / 1440)} gün`;
}
const projeAdi = id => durum.projeler.find(p => p.id === id)?.name || '';
const sorumluAl = l => l.sales_assigned_user || l.current_assignee_user || l.call_center_assigned_user || null;
const selam = () => { const s = Number(new Date().toLocaleString('en-US', { timeZone: 'Europe/Istanbul', hour: 'numeric', hour12: false })) % 24; return s < 6 ? 'İyi geceler' : s < 12 ? 'Günaydın' : s < 18 ? 'İyi günler' : 'İyi akşamlar'; };

// ---- veri ----
function sorgu(s, offset) {
  const o = { journey_stage: s.k, is_active: 'true', limit: ADET, offset, sort_by: 'son_temas', sort_dir: 'desc' };
  if (S.kisi === 'ben') o.assignee = durum.kullanici.id; else if (S.kisi === 'yok') o.sales_user = 'null'; else if (S.kisi) o.sales_user = S.kisi;
  if (S.proje) o.project_id = S.proje;
  if (S.q) o.q = S.q;
  else if (S.donem !== '0') o[s.k === 'NEW_LEAD' ? 'created_at__gte' : 'last_event_at__gte'] = new Date(Date.now() - Number(S.donem) * GUN).toISOString();
  return o;
}
async function sutunYukle(s, ekle = false) {
  const benim = V.sira, d = V.sutun[s.k] || {};
  try {
    const r = await api('/leads', { sorgu: sorgu(s, ekle ? (d.liste || []).length : 0) });
    if (benim !== V.sira) return;
    V.sutun[s.k] = { liste: ekle ? [...d.liste, ...r.items] : r.items, toplam: r.total };
  } catch (e) { if (benim === V.sira) V.sutun[s.k] = { ...d, liste: d.liste || [], toplam: d.toplam ?? null, hata: e.message }; }
}
async function hepsiYukle() { V.sira++; V.sutun = {}; await Promise.all(SUTUN.map(s => sutunYukle(s))); }
async function yanYukle() {
  const bas = new Date(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10) + 'T00:00:00+03:00').getTime();
  const [b, h, r] = await Promise.all([
    api('/ai/engine/board', { sorgu: { days: 14 } }).catch(() => null),
    api('/ai/impact/engine-funnel').catch(() => null),
    api('/appointments', { sorgu: { scheduled_at__gte: new Date(bas).toISOString(), scheduled_at__lt: new Date(bas + GUN).toISOString(), status__in: 'PLANNED,ATTENDED', limit: 1 } }).catch(() => null),
  ]);
  V.yan = true; V.board = b; V.huni = h; V.randevu = r ? r.total : null;
}
const bekleyenler = () => (V.board?.team || []).flatMap(g => (g.leads || []).map(l => ({ ...l, kisi: g.name || '', user_id: g.user_id || '' })));
const ihtiyacTuru = n => /yanıtsız|mesaj/i.test(n) ? 'mesaj' : /aranmad/i.test(n) ? 'ara' : 'diger';
const bekleyenSay = tur => bekleyenler().filter(l => (l.needs || []).some(n => ihtiyacTuru(n) === tur)).length;
// Uygulama kişi başına yalnız ilk kayıtları gönderdiyse sayı alt sınırdır ("16+").
const eksikListe = () => (V.board?.team || []).some(g => (g.count || 0) > (g.leads || []).length);

// ---- üst bölüm ----
function ozet() {
  const yeni = V.sutun.NEW_LEAD?.toplam, arti = eksikListe() ? '+' : '';
  const kutu = (sayiMetni, ad, alt, ozellik, vurgu) => html`<button type="button" class="pn-kutu ${vurgu ? 'vurgu' : ''}" ${ozellik}><b>${sayiMetni}</b><span>${ad}<small>${alt}</small></span>${ikon('ok')}</button>`;
  const bilinmiyor = V.yan ? 'Bilgi alınamadı' : 'Yükleniyor';
  const m = bekleyenSay('mesaj'), a = bekleyenSay('ara'), var_ = Boolean(V.board);
  return html`<div class="pn-kutular">
    ${kutu(yeni == null ? '–' : sayi(yeni), 'Yeni müşteri', yeni ? 'Önce bunları arayın' : 'Bekleyen yok', html`data-pn="sutuna" data-k="NEW_LEAD"`, yeni > 0)}
    ${kutu(var_ ? sayi(m) + (m ? arti : '') : '–', 'Yanıtsız mesaj', !var_ ? bilinmiyor : m ? 'Müşteri cevap bekliyor' : 'Hepsi yanıtlandı', html`data-pn="bekleyen" data-tur="mesaj"`, m > 0)}
    ${kutu(var_ ? sayi(a) + (a ? arti : '') : '–', 'Aranacak müşteri', !var_ ? bilinmiyor : a ? 'Henüz kimse aramadı' : 'Bekleyen yok', html`data-pn="bekleyen" data-tur="ara"`, a > 0)}
    ${kutu(V.randevu == null ? '–' : sayi(V.randevu), 'Bugünkü randevu', V.randevu == null ? bilinmiyor : V.randevu ? 'Takvimde görün' : 'Bugün randevu yok', html`data-pn="takvim"`, false)}</div>`;
}
function ust() {
  const kapali = (V.board?.channels || []).filter(k => k.state !== 'ok');
  return html`<header class="pn-ust">
    <img class="pn-foto" src="${BASE}/img/dalis/3-2048.png" alt="" onerror="this.remove()">
    <div class="pn-baslik"><div><p>${selam()} ${durum.kullanici?.first_name || ''}</p><h1>Satış motoru</h1></div>
      ${kapali.length ? html`<div class="pn-kanal">${kapali.map(k => html`<span>${k.name}: ${k.label}</span>`)}</div>` : ''}</div>
    <div id="pn-ozet">${ozet()}</div></header>`;
}
function arac() {
  const kisiler = durum.kullanicilar.filter(u => u.is_active !== false && u.id !== durum.kullanici.id).sort((a, b) => adSoyad(a).localeCompare(adSoyad(b), 'tr'));
  const sek = (k, ad) => html`<button type="button" role="tab" aria-selected="${S.gorunum === k}" data-pn="gorunum" data-k="${k}">${ad}</button>`;
  const n = (V.board?.team || []).reduce((t, g) => t + (g.count || 0), 0);
  return html`<div class="pn-arac"><div class="pn-sekme" role="tablist" aria-label="Görünüm">${sek('pano', 'Pano')}${sek('bekleyen', html`Bekleyenler${n ? html` <i>${n}</i>` : ''}`)}${sek('hareket', 'Son hareketler')}</div>
    ${S.gorunum === 'pano' ? html`<form class="pn-ara" data-pn-form="ara" role="search">${ikon('ara')}<input name="q" value="${S.q}" placeholder="İsim ya da telefon" aria-label="Müşteri ara" autocomplete="off"></form>
    <label class="pn-sec"><span>Kimin müşterileri</span><select data-pn-sec="kisi"><option value="">Herkes</option><option value="ben" ${S.kisi === 'ben' ? 'selected' : ''}>Benimkiler</option><option value="yok" ${S.kisi === 'yok' ? 'selected' : ''}>Sahipsiz</option>
      ${kisiler.map(u => html`<option value="${u.id}" ${S.kisi === u.id ? 'selected' : ''}>${adSoyad(u)}</option>`)}</select></label>
    ${durum.projeler.length > 1 ? html`<label class="pn-sec"><span>Proje</span><select data-pn-sec="proje"><option value="">Tüm projeler</option>${durum.projeler.map(p => html`<option value="${p.id}" ${S.proje === p.id ? 'selected' : ''}>${p.name}</option>`)}</select></label>` : ''}
    <label class="pn-sec"><span>Dönem</span><select data-pn-sec="donem" ${S.q ? 'disabled' : ''}>${DONEM.map(([k, ad]) => html`<option value="${k}" ${S.donem === k ? 'selected' : ''}>${ad}</option>`)}</select></label>` : ''}
    <a class="pn-kit" href="/materyaller">Satış kiti</a></div>`;
}

// ---- pano ----
function kart(l, s) {
  const gsm = l.contact?.gsm_normalized, k = kimlik(adSoyad(l.contact), gsm), u = sorumluAl(l);
  const t = s.k === 'NEW_LEAD' ? l.created_at : l.last_event_at || l.pipeline_stage_updated_at || l.created_at, g = gun(t), gec = g != null && g >= s.gec;
  const bilgi = [projeAdi(l.project_id), k.alt].filter(Boolean);
  return html`<article class="pn-kart ${gec ? 'gec' : ''}" draggable="true" data-id="${l.id}" data-asama="${l.pipeline_stage || ''}" data-sutun="${s.k}">
    <a class="pn-ad" href="/leads/${l.id}" draggable="false">${k.ad}</a>
    ${bilgi.map(b => html`<p class="pn-bilgi">${b}</p>`)}
    <p class="pn-sure">${s.k === 'NEW_LEAD' ? (gec ? `${g} gündür aranmayı bekliyor` : `${sure(t)} önce geldi`) : gec ? `${g} gündür hareket yok` : `Son hareket ${sure(t)} önce`}</p>
    <div class="pn-alt">
      ${gsm && s.k !== 'SALE_COMPLETED' ? html`<button type="button" class="pn-ara-d" data-pn="ara" data-tel="${String(gsm).replace(/\D/g, '')}">${ikon('telefon')} Ara</button>` : ''}
      <a class="pn-kucuk" href="/leads/${l.id}?sekme=konusma" title="Mesaj yaz" aria-label="${k.ad} için mesaj yaz" draggable="false">${ikon('mesaj')}</a>
      ${s.hedef ? html`<button type="button" class="pn-kucuk" data-pn="tasi" title="Aşamasını değiştir" aria-label="${k.ad} aşamasını değiştir" aria-haspopup="menu">${ikon('ok')}</button>` : ''}
      <span class="pn-kisi ${u ? '' : 'yok'}" title="${u ? 'Sorumlu: ' + adSoyad(u) : 'Sorumlusu yok'}">${u ? basHarf(u) : '?'}</span></div></article>`;
}
function sutunIc(s) {
  const d = V.sutun[s.k];
  const govde = !d ? html`<div class="pn-iskelet"></div><div class="pn-iskelet"></div><div class="pn-iskelet"></div>`
    : d.hata && !d.liste.length ? html`<p class="pn-bos">Yüklenemedi: ${d.hata}</p>`
    : d.liste.length ? html`${d.liste.map(l => kart(l, s))}${d.toplam > d.liste.length ? html`<button type="button" class="pn-daha" data-pn="daha" data-k="${s.k}">${sayi(d.toplam - d.liste.length)} müşteri daha, devamını göster</button>` : ''}`
    : html`<p class="pn-bos">${S.q ? 'Aramaya uyan müşteri yok' : 'Bu aşamada müşteri yok'}</p>`;
  return html`<header><h2>${s.ad}</h2><b>${d && d.toplam != null ? sayi(d.toplam) : ''}</b><p>${s.is}</p></header><div class="pn-govde" tabindex="0" aria-label="${s.ad} müşterileri">${govde}</div>`;
}
const pano = () => html`<div class="pn-pano">${SUTUN.map(s => html`<section class="pn-sutun" data-sutun="${s.k}">${sutunIc(s)}</section>`)}</div>${huni()}`;
function huni() {
  const f = V.huni; if (!f || f.leads == null) return '';
  const y = v => v == null ? '–' : '%' + Math.round(Number(v));
  const o = (deger, ad) => html`<div><dt>${ad}</dt><dd>${deger}</dd></div>`;
  return html`<section class="pn-huni" aria-label="Son 30 günün özeti"><h2>Son 30 gün</h2><dl>${o(sayi(f.leads), 'yeni müşteri')}${o(y(f.touched_within_5min_pct), '5 dakikada arandı')}${o(y(f.reached_pct), 'ulaşıldı')}${o(sayi(f.visit_booked), 'randevu')}${o(sayi(f.visit_attended), 'ofise geldi')}${o(sayi(f.won), 'satış')}</dl></section>`;
}

// ---- bekleyenler ----
function bekleyenGorunum() {
  if (!V.board) return html`<p class="pn-bos genis">Bekleyenler listesi yüklenemedi. Sayfayı yenileyin.</p>`;
  const kararlar = V.board.decisions || [], uyar = l => !S.ihtiyac || (l.needs || []).some(n => ihtiyacTuru(n) === S.ihtiyac);
  const cip = (k, ad) => html`<button type="button" class="${S.ihtiyac === k ? 'secili' : ''}" aria-pressed="${S.ihtiyac === k}" data-pn="ihtiyac" data-tur="${k}">${ad}</button>`;
  const gruplar = (V.board.team || []).map(g => ({ ...g, goster: (g.leads || []).filter(uyar) })).filter(g => g.goster.length);
  return html`<div class="pn-cipler">${cip('', 'Hepsi')}${cip('mesaj', 'Yanıtsız mesaj')}${cip('ara', 'Aranacak')}${cip('diger', 'Diğer')}</div>
    ${kararlar.length && !S.ihtiyac ? html`<section class="pn-grup karar"><header><h2>Sizin kararınızı bekliyor</h2></header>${kararlar.map(k => html`<a class="pn-satir" href="${k.link_path || (k.lead_id ? '/leads/' + k.lead_id : '/onaylar')}"><b>${k.title}</b><span>${k.body}</span><em>${sure(k.at)}</em></a>`)}</section>` : ''}
    <div class="pn-gruplar">${gruplar.map(g => html`<section class="pn-grup"><header><span class="pn-kisi ${g.name ? '' : 'yok'}">${g.name ? g.name.split(/\s+/).map(x => x[0]).slice(0, 2).join('') : '?'}</span><div><h2>${g.name || 'Sahibi olmayanlar'}</h2><p>${g.count} müşteri bekliyor</p></div>
      ${g.user_id ? html`<button type="button" class="pn-link" data-pn="kisinin" data-id="${g.user_id}">Panosunu aç</button>` : html`<a class="pn-link" href="/leads?sahip=yok">Birine atayın</a>`}</header>
      ${g.goster.map(l => { const k = kimlik(l.name); return html`<a class="pn-satir" href="/leads/${l.lead_id}"><b>${k.ad === 'Adı yok' ? (k.alt.includes(' kaydı,') ? k.alt.split(' ')[0] + ' müşterisi' : 'Adı girilmemiş') : k.ad}</b><span>${(l.needs || []).join(', ')}</span><em>${sure(l.since)}</em></a>`; })}
      ${g.count > (g.leads || []).length ? html`<p class="pn-not">${g.count - g.leads.length} müşteri daha var</p>` : ''}</section>`)}
    ${!gruplar.length ? html`<p class="pn-bos genis">Bu başlıkta bekleyen müşteri yok.</p>` : ''}</div>`;
}
const hareketGorunum = () => { const f = V.board?.feed || []; return f.length ? html`<section class="pn-grup tek">${f.map(x => { const k = kimlik(x.name); return html`<a class="pn-satir" href="/leads/${x.lead_id}"><b>${k.ad === 'Adı yok' ? 'Adı girilmemiş' : k.ad}</b><span>${x.summary}</span><em>${sure(x.at)} önce</em></a>`; })}</section>` : html`<p class="pn-bos genis">Henüz hareket yok.</p>`; };
const govde = () => S.gorunum === 'pano' ? pano() : S.gorunum === 'bekleyen' ? bekleyenGorunum() : hareketGorunum();

// ---- bildirim ve arama ----
function bildir(metin, { kotu = false, geri = null } = {}) {
  document.querySelector('.pn-bildirim')?.remove();
  const d = document.createElement('div'); d.className = 'pn-bildirim' + (kotu ? ' kotu' : ''); d.setAttribute('role', 'status'); d.textContent = metin;
  if (geri) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Geri al'; b.addEventListener('click', () => { d.remove(); geri(); }); d.append(b); }
  document.body.append(d); setTimeout(() => d.remove(), geri ? 8000 : 5000);
}
async function ara(b) {
  const id = b.closest('.pn-kart').dataset.id;
  let t = null; try { t = await import('../santral-telefon.js'); } catch { /* Santral eklentisi yok */ }
  if (t && t.telefonHazir()) return t.telefonlaAra('+' + b.dataset.tel, id);
  if (!t) { location.href = 'tel:+' + b.dataset.tel; return; }
  b.disabled = true;
  try { const r = await api('/santral/ara', { method: 'POST', body: { lead_id: id } }); bildir(r.mesaj || 'Dahiliniz çalıyor; açınca müşteri aranır.'); }
  catch (e) { bildir(e.message, { kotu: true }); }
  finally { setTimeout(() => { b.disabled = false; }, 4000); }
}

// Stil inmeden çizilirse sayfa bir an dağınık görünür; bu yüzden (en çok 2 sn) beklenir.
function stilYukle() {
  if (document.querySelector('link[data-stil="satis-panosu"]')) return null;
  return new Promise(tamam => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + '/css/satis-panosu.css'; l.dataset.stil = 'satis-panosu'; l.onload = l.onerror = tamam; setTimeout(tamam, 2000); document.head.append(l); });
}

export default {
  baslik: 'Satış motoru',
  async ciz() { await stilYukle(); sifirla(); return html`<div class="pn"><div id="pn-ust">${ust()}</div><div id="pn-arac">${arac()}</div><div id="pn-govde">${govde()}</div></div>`; },
  sonra(kok) {
    const $ = s => kok.querySelector(s), yaz = (s, h) => { const e = $(s); if (e) e.innerHTML = String(h); };
    const cizGovde = () => yaz('#pn-govde', govde());
    const cizSutun = k => { const e = $(`.pn-sutun[data-sutun="${k}"]`); if (!e) return; const y = e.querySelector('.pn-govde')?.scrollTop || 0; e.innerHTML = String(sutunIc(SUTUN.find(s => s.k === k))); e.querySelector('.pn-govde').scrollTop = y; };
    const yenile = async () => { V.sira++; const benim = V.sira; V.sutun = {}; cizGovde(); await Promise.all(SUTUN.map(async s => { await sutunYukle(s); if (benim === V.sira) cizSutun(s.k); })); if (benim === V.sira) yaz('#pn-ozet', ozet()); };
    const gorunum = g => { S.gorunum = g; yaz('#pn-arac', arac()); cizGovde(); };
    yenile(); yanYukle().then(() => { yaz('#pn-ust', ust()); yaz('#pn-arac', arac()); if (S.gorunum !== 'pano') cizGovde(); else { $('.pn-huni')?.remove(); $('.pn-pano')?.insertAdjacentHTML('afterend', String(huni())); } });

    const tasi = async (id, eskiAsama, eskiSutun, s) => {
      if (!s.hedef) return bildir('Satış, müşteri kartından tamamlanır.', { kotu: true });
      if (s.k === eskiSutun) return;
      const liste = V.sutun[eskiSutun]?.liste || [], l = liste.find(x => String(x.id) === id), ad = l ? kimlik(adSoyad(l.contact), l.contact?.gsm_normalized).ad : 'Müşteri';
      const tazele = () => Promise.all([eskiSutun, s.k].map(async k => { await sutunYukle(SUTUN.find(x => x.k === k)); cizSutun(k); })).then(() => yaz('#pn-ozet', ozet()));
      try {
        await api(`/leads/${id}/stage`, { method: 'POST', body: { pipeline_stage: s.hedef } }); await tazele();
        bildir(`${ad} artık “${s.ad}” aşamasında.`, { geri: eskiAsama ? async () => { try { await api(`/leads/${id}/stage`, { method: 'POST', body: { pipeline_stage: eskiAsama } }); await tazele(); bildir('Geri alındı.'); } catch (e) { bildir(e.message, { kotu: true }); } } : null });
      } catch (e) { bildir(e.message, { kotu: true }); }
    };
    const menu = b => {
      document.querySelector('.pn-menu')?.remove();
      const k = b.closest('.pn-kart'), r = b.getBoundingClientRect(), m = document.createElement('div');
      m.className = 'pn-menu'; m.setAttribute('role', 'menu');
      m.innerHTML = String(html`<p>Hangi aşamaya geçti?</p>${SUTUN.filter(s => s.hedef && s.k !== k.dataset.sutun).map(s => html`<button type="button" role="menuitem" data-k="${s.k}">${s.ad}</button>`)}`);
      document.body.append(m);
      m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
      m.style.top = (r.bottom + 6 + m.offsetHeight > innerHeight ? r.top - m.offsetHeight - 6 : r.bottom + 6) + 'px';
      const kapat = () => { m.remove(); document.removeEventListener('pointerdown', dis, true); document.removeEventListener('keydown', esc); removeEventListener('scroll', kapat, true); };
      const dis = e => { if (!m.contains(e.target)) kapat(); }, esc = e => { if (e.key === 'Escape') { kapat(); b.focus(); } };
      m.addEventListener('click', e => { const x = e.target.closest('[data-k]'); if (!x) return; kapat(); tasi(k.dataset.id, k.dataset.asama, k.dataset.sutun, SUTUN.find(s => s.k === x.dataset.k)); });
      setTimeout(() => { document.addEventListener('pointerdown', dis, true); document.addEventListener('keydown', esc); addEventListener('scroll', kapat, true); m.querySelector('button').focus(); }, 0);
    };

    kok.addEventListener('click', async e => {
      const b = e.target.closest('[data-pn]');
      if (!b) { const k = e.target.closest('.pn-kart'); if (k && !e.target.closest('a,button') && !String(getSelection())) git('/leads/' + k.dataset.id); return; }
      switch (b.dataset.pn) {
        case 'gorunum': S.ihtiyac = ''; return gorunum(b.dataset.k);
        case 'bekleyen': S.ihtiyac = b.dataset.tur; return gorunum('bekleyen');
        case 'ihtiyac': S.ihtiyac = b.dataset.tur; return cizGovde();
        case 'takvim': return git('/calendar');
        case 'sutuna': { if (S.gorunum !== 'pano') gorunum('pano'); const x = $(`.pn-sutun[data-sutun="${b.dataset.k}"]`); x.scrollIntoView({ block: 'nearest', inline: 'start' }); x.querySelector('.pn-govde').focus({ preventScroll: true }); x.classList.add('isaret'); return setTimeout(() => x.classList.remove('isaret'), 1600); }
        case 'kisinin': S.kisi = b.dataset.id === durum.kullanici.id ? 'ben' : b.dataset.id; yazAyar(); gorunum('pano'); return yenile();
        case 'daha': b.disabled = true; b.textContent = 'Yükleniyor…'; await sutunYukle(SUTUN.find(s => s.k === b.dataset.k), true); return cizSutun(b.dataset.k);
        case 'ara': return ara(b);
        case 'tasi': return menu(b);
      }
    });
    kok.addEventListener('change', e => { const s = e.target.closest('[data-pn-sec]'); if (!s) return; S[s.dataset.pnSec] = s.value; yazAyar(); yenile(); });
    let bekle = 0;
    kok.addEventListener('input', e => { if (!e.target.closest('.pn-ara')) return; clearTimeout(bekle); const v = e.target.value.trim(); bekle = setTimeout(() => { if (v === S.q || v.length === 1) return; S.q = v; const d = $('[data-pn-sec="donem"]'); if (d) d.disabled = Boolean(v); yenile(); }, 350); });
    kok.addEventListener('submit', e => { if (e.target.closest('[data-pn-form]')) e.preventDefault(); });

    // Sürükle-bırak (fare). Dokunmatikte ve klavyede kartın ok düğmesi aynı işi yapar.
    let tasinan = null;
    kok.addEventListener('dragstart', e => { const k = e.target.closest?.('.pn-kart'); if (!k) return; tasinan = { ...k.dataset }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k.dataset.id); requestAnimationFrame(() => k.classList.add('tasiniyor')); });
    kok.addEventListener('dragend', () => { tasinan = null; kok.querySelectorAll('.tasiniyor,.uzerinde').forEach(x => x.classList.remove('tasiniyor', 'uzerinde')); });
    kok.addEventListener('dragover', e => { const s = e.target.closest('.pn-sutun'); if (!s || !tasinan) return; e.preventDefault(); if (!s.classList.contains('uzerinde')) { kok.querySelectorAll('.uzerinde').forEach(x => x.classList.remove('uzerinde')); s.classList.add('uzerinde'); } });
    kok.addEventListener('drop', e => { const s = e.target.closest('.pn-sutun'); if (!s || !tasinan) return; e.preventDefault(); const t = tasinan; tasi(t.id, t.asama, t.sutun, SUTUN.find(x => x.k === s.dataset.sutun)); });
  },
};
