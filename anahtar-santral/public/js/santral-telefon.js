// SOA CRM tarayıcı telefonu: üst çubukta telefon düğmesi ve paneli, ekranın ortasında arama penceresi.
// Herkes kendi dahilisiyle, bu sekmeden kulaklıkla arar ve gelen aramaları burada karşılar.
// Uygulamanın dosyalarına dokunmaz: üst çubuk çizildikçe düğmeyi kendisi yerleştirir.
import { api, stil, git, izin } from './cekirdek.js';
import { webphone, formatCallDuration } from './santral-telefon-motoru.js';

const svg = d => `<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  tel: svg('<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>'),
  kapat: svg('<path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><path d="M22 2 2 22"/>'),
  mik: svg('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>'),
  mikKapali: svg('<path d="m2 2 20 20"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M12 19v3"/>'),
  beklet: svg('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>'),
  tus: svg('<circle cx="6" cy="6" r="1"/><circle cx="12" cy="6" r="1"/><circle cx="18" cy="6" r="1"/><circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/><circle cx="6" cy="18" r="1"/><circle cx="12" cy="18" r="1"/><circle cx="18" cy="18" r="1"/>'),
  x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const telYaz = g => { const d = String(g || '').replace(/\D/g, ''); const m = d.match(/^90(\d{3})(\d{3})(\d{2})(\d{2})$/); return m ? `+90 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : (d.length > 6 ? '+' + d : d); };
const TUSLAR = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const DURUM = { off: 'Kapalı', connecting: 'Bağlanıyor…', ready: 'Aramaya hazır', error: 'Bağlanamadı', 'other-tab': 'Başka sekmede açık' };

let ayar = null;          // /santral/telefon yanıtı
let panelAcik = false, panelForm = false, tuslarAcik = false;
let musteri = { tel: '', lead: null };   // aramadaki numaranın müşterisi
let bitti = null;         // { kayit, not } — biten görüşme özeti
let not = '';
let kok = null;

export function bildir(metin, ton = '') {
  stil('santral');
  document.querySelector('.sn-bildirim')?.remove();
  const el = document.createElement('div');
  el.className = 'sn-bildirim ' + ton; el.setAttribute('role', 'status'); el.textContent = metin;
  document.body.append(el);
  setTimeout(() => el.remove(), ton === 'kotu' ? 9000 : 6000);
}

/** Tarayıcı telefonu bu sekmeden (ya da telefonun açık olduğu diğer sekmeden) arayabilir mi? */
export function telefonHazir() { const s = webphone.getState().status; return s === 'ready' || s === 'other-tab'; }
export function telefonlaAra(numara, leadId) { return webphone.dial(numara, leadId); }

// ---- müşteri kartı ----
// Kart, bulunulan sayfadan çıkmadan yandan açılır. Satış ekranı kurulu değilse müşterinin kendi sayfasına gidilir.
const kartAcik = () => document.documentElement.classList.contains('mk2-acik');
async function kartGoster({ lead = null, tel = '', sor = true }) {
  if (lead && kartAcik() && new URLSearchParams(location.search).get('kart') === lead.id) return;
  if (kartAcik() && (!sor || !confirm('Açık olan kart kapatılacak; kaydetmediğiniz değişiklikler silinir. Devam edilsin mi?'))) return;
  let m = null; try { m = await import('./sayfalar/musteri-karti.js'); } catch { /* satış ekranı kurulu değil */ }
  if (m?.kartAc) return m.kartAc(lead ? { id: lead.id } : { yeni: { contact: { gsm_normalized: '+' + tel } }, degisti: () => musteriBul(tel) });
  if (lead) git('/leads/' + encodeURIComponent(lead.id)); else bildir('Yeni müşteriyi Müşteriler sayfasından ekleyin.', '');
}
function musteriBul(tel) {
  return api('/santral/numara/' + encodeURIComponent(tel), { sessiz: true }).then(r => {
    if (musteri.tel !== tel) return;
    musteri.lead = r.lead; const c = webphone.getState().call; if (r.lead && c && !c.leadId) webphone.setLead(r.lead.id);
    ciz(); cevaplaninca(); uyar();
  }).catch(() => {});
}
// Gelen arama cevaplanınca kayıtlı müşterinin kartı kendiliğinden açılır. Başka bir kart açıksa ona dokunulmaz.
let acilan = '';
function cevaplaninca() {
  const c = webphone.getState().call;
  if (!c || c.direction !== 'inbound' || c.phase !== 'active' || !musteri.lead || musteri.tel !== c.phone || acilan === c.id) return;
  acilan = c.id; kartGoster({ lead: musteri.lead, sor: false });
}
// CRM arka plandaki bir sekmedeyken gelen arama bilgisayarın bildirimi olarak da görünür
let uyari = null, uyarilan = '', baslik = '';
function uyar() {
  const c = webphone.getState().call, caliyor = c && c.phase === 'incoming';
  if (!caliyor) { uyari?.close(); uyari = null; uyarilan = ''; if (baslik) { if (document.title.startsWith('☎')) document.title = baslik; baslik = ''; } return; }
  const ad = musteri.tel === c.phone && musteri.lead?.ad || telYaz(c.phone || c.label);
  if (!document.hidden || uyarilan === ad) return;
  uyarilan = ad; if (!baslik) baslik = document.title; document.title = '☎ ' + ad + ' arıyor';
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try { uyari?.close(); uyari = new Notification('Gelen arama', { body: ad, tag: 'soa-arama', requireInteraction: true }); uyari.onclick = () => { window.focus(); uyari?.close(); }; } catch { /* bildirim desteklenmiyor */ }
}
const bildirimIzni = () => { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); };

// ---- başlatma ----
async function yukle() {
  try { ayar = await api('/santral/telefon', { sessiz: true }); } catch { ayar = null; return; }
  if (ayar && ayar.enabled) await webphone.start(ayar);
  ciz();
}
webphone.onNotice = (m, kind) => bildir(m, kind === 'error' ? 'kotu' : '');
webphone.onEnded = async c => {
  // görüşme sırasında yazılan not korunur ve kayda hemen eklenir
  bitti = { kayit: c, not };
  ciz();
  try { await api('/santral/arama-kaydi', { method: 'POST', body: { ...c, not: not.trim() } }); } catch { /* kart açılınca kayıt yine görünmeyebilir; bildirim gereksiz */ }
};
webphone.subscribe(() => {
  const c = webphone.getState().call;
  if (c && c.phone && c.phone !== musteri.tel) {
    musteri = { tel: c.phone, lead: null };
    musteriBul(c.phone);
  }
  if (c && bitti) { bitti = null; not = ''; }
  ciz(); cevaplaninca(); uyar();
});

// ---- üst çubuk düğmesi ----
function dugmeYerlestir() {
  const sag = document.querySelector('.ust .ust-sag');
  // Çıkış yapıldıysa telefon da kapanır: sonraki kullanıcı öncekinin dahilisiyle arayamaz.
  if (!sag && ayar && document.getElementById('giris-form')) {
    ayar = null; panelAcik = panelForm = false; bitti = null; not = ''; musteri = { tel: '', lead: null };
    webphone.stop(); anahtar = ''; ciz(); return;
  }
  if (!sag || sag.querySelector('[data-soa-telefon-dugme]')) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'ikon-dugme sn-tel-dugme'; b.dataset.soaTelefonDugme = '1';
  b.setAttribute('aria-haspopup', 'dialog');
  sag.prepend(b);
  if (!ayar) yukle();
  ciz();
}

function noktaSinif() {
  const st = webphone.getState();
  if (st.call) return 'mesgul';
  if (!ayar || !ayar.enabled) return 'kapali';
  return { ready: 'hazir', connecting: 'bekliyor', 'other-tab': 'bekliyor', error: 'hata' }[st.status] || 'kapali';
}

// ---- panel ----
function panelHtml() {
  const st = webphone.getState();
  if (!ayar) return `<p class="sn-tp-bilgi">Telefon bilgisi alınamadı. Sayfayı yenileyin.</p>`;
  if (ayar.reason === 'not-configured') return `<p class="sn-tp-bilgi">Santral henüz bağlanmadı. Yöneticiniz Santral sayfasında Netgsm hesabını bağlamalı.</p>`;
  if (ayar.reason === 'no-extension') return `<p class="sn-tp-bilgi">Size tanımlı bir dahili yok. Yöneticinizden Santral sayfasında size bir dahili atamasını isteyin.</p>`;
  if (!ayar.enabled || panelForm) return `<form class="sn-tp-form" data-tp="kaydet">
      <p class="sn-tp-bilgi">Dahili <b>${esc(ayar.extension)}</b> ile bu sekmeden kulaklıkla arayıp gelen aramaları karşılarsınız. Bir kez girmeniz yeterli.</p>
      <label><span>Dahili şifresi</span><input class="alan" name="sifre" type="password" autocomplete="off" required></label>
      <details><summary>SIP kullanıcı adı</summary><label><input class="alan" name="kullanici" value="${esc(ayar.authUser || '')}" autocapitalize="off" spellcheck="false"></label>
        <small>Netsantral'de genellikle dahili-santral numarası biçimindedir.</small></details>
      <small>Şifre Netsantral → Ayarlar → Dahili Listesi → dahiliniz → Dahili Şifresi alanındadır. Aynı ekranda Gelişmiş Ayarlar'da <b>Bağlantı Tipi: WSS</b> seçili olmalı.</small>
      <div class="sn-tp-eylem"><button class="dugme birincil" type="submit">Kaydet ve bağlan</button>${ayar.enabled ? '<button class="dugme" type="button" data-tp="form-iptal">Vazgeç</button>' : ''}</div></form>`;
  const meşgul = Boolean(st.call);
  return `<div class="sn-tp-durum ${noktaSinif()}"><i></i><b>${esc(DURUM[st.status] || st.status)}</b><small>Dahili ${esc(ayar.extension)}</small></div>
    ${st.status === 'error' && st.error ? `<p class="sn-tp-bilgi kotu">${esc(st.error)}</p>` : ''}
    ${st.status === 'other-tab' ? `<p class="sn-tp-bilgi">Telefon başka bir SOA CRM sekmesinde açık. Buradan aradığınızda görüşme o sekmede yapılır.</p>` : ''}
    <form class="sn-tp-cevir" data-tp="cevir"><input class="alan mono" name="numara" inputmode="tel" placeholder="Numara ya da dahili" autocomplete="off" ${meşgul ? 'disabled' : ''}>
      <div class="sn-tp-tuslar">${TUSLAR.map(t => `<button type="button" data-tp-tus="${t}" ${meşgul ? 'disabled' : ''}>${t}</button>`).join('')}</div>
      <button class="dugme birincil sn-tp-ara" type="submit" ${meşgul || !['ready', 'other-tab'].includes(st.status) ? 'disabled' : ''}>${I.tel} Ara</button></form>
    <div class="sn-tp-alt"><button type="button" data-tp="form">Dahili şifresini değiştir</button><button type="button" data-tp="tani">Tanılama kaydını indir</button>${st.status === 'error' ? '<button type="button" data-tp="yeniden">Yeniden bağlan</button>' : ''}</div>`;
}

// ---- arama penceresi ----
const FAZ = { incoming: 'Gelen arama', dialing: 'Aranıyor…', ringing: 'Çalıyor…', active: 'Görüşme sürüyor' };
function sure(c) { const bas = c.answeredAt || c.startedAt; return formatCallDuration((Date.now() - bas) / 1000); }
function pencereHtml() {
  const c = webphone.getState().call;
  if (!c && !bitti) return '';
  const lead = musteri.lead;
  const ad = lead && lead.ad ? lead.ad : telYaz(c ? c.phone || c.label : bitti.kayit.phone);
  const altSatir = lead && lead.ad ? telYaz(c ? c.phone : bitti.kayit.phone) : (c && c.direction === 'inbound' ? 'Kayıtlı müşteri değil' : '');
  const numara = c ? c.phone : bitti.kayit.phone, yeniOlur = !lead && String(numara || '').length >= 10 && izin('lead.create');
  const kart = yeniOlur ? '<button type="button" class="sn-ap-kart" data-tp="yeni-musteri">Müşteri olarak ekle</button>' : lead ? '<button type="button" class="sn-ap-kart" data-tp="kart">Müşteri kartı</button>' : '';
  if (!c) {
    const k = bitti.kayit;
    return `<section class="sn-ap" role="dialog" aria-label="Görüşme bitti"><header><span class="sn-ap-ikon bitti">${I.tel}</span><div><b>${esc(ad)}</b><small>${esc(altSatir)}</small></div>
      <button class="ikon-dugme" data-tp="ozet-kapat" aria-label="Kapat">${I.x}</button></header>
      <p class="sn-ap-durum">${k.answered ? `Görüşme bitti · ${formatCallDuration(k.durationSeconds)}` : (k.direction === 'inbound' ? 'Cevapsız arama' : 'Cevap alınamadı')}</p>
      <textarea class="alan" data-tp="not" rows="3" maxlength="2000" placeholder="Görüşme notu (müşteri kartına yazılır)">${esc(not)}</textarea>
      <footer>${kart}<button class="dugme birincil" data-tp="not-kaydet" ${lead ? '' : 'title="Numara kayıtlı bir müşteriye ait değil; not yalnız arama kaydına yazılır"'}>Notu kaydet</button></footer></section>`;
  }
  const gelen = c.phase === 'incoming';
  return `<section class="sn-ap ${gelen ? 'gelen' : ''} ${c.phase}" role="dialog" aria-label="${FAZ[c.phase]}"><header><span class="sn-ap-ikon">${I.tel}</span><div><b>${esc(ad)}</b><small>${esc(altSatir)}</small></div></header>
    <p class="sn-ap-durum" aria-live="polite">${FAZ[c.phase]}${c.held ? ' · beklemede' : ''}${c.muted ? ' · mikrofon kapalı' : ''}<span class="sn-ap-sure" data-tp-sure>${c.phase === 'active' ? sure(c) : ''}</span></p>
    ${gelen ? `<div class="sn-ap-gelen"><button class="dugme sn-reddet" data-tp="kapat">${I.kapat} Reddet</button><button class="dugme sn-cevapla" data-tp="cevapla">${I.tel} Cevapla</button></div>` : `
    <div class="sn-ap-kontrol">
      <button class="sn-ap-k ${c.muted ? 'secili' : ''}" data-tp="sessiz" ${c.phase !== 'active' ? 'disabled' : ''} aria-pressed="${c.muted}">${c.muted ? I.mikKapali : I.mik}<span>${c.muted ? 'Mikrofonu aç' : 'Sessiz'}</span></button>
      <button class="sn-ap-k ${c.held ? 'secili' : ''}" data-tp="beklet" ${c.phase !== 'active' ? 'disabled' : ''} aria-pressed="${c.held}">${I.beklet}<span>${c.held ? 'Devam et' : 'Beklet'}</span></button>
      <button class="sn-ap-k ${tuslarAcik ? 'secili' : ''}" data-tp="tuslar" ${c.phase !== 'active' ? 'disabled' : ''}>${I.tus}<span>Tuşlar</span></button>
      <button class="sn-ap-k kirmizi" data-tp="kapat">${I.kapat}<span>Kapat</span></button></div>
    ${tuslarAcik && c.phase === 'active' ? `<div class="sn-tp-tuslar sn-ap-tuslar">${TUSLAR.map(t => `<button type="button" data-tp-dtmf="${t}">${t}</button>`).join('')}</div>` : ''}
    <textarea class="alan" data-tp="not" rows="2" maxlength="2000" placeholder="Görüşme notu">${esc(not)}</textarea>
    <footer>${kart}</footer>`}</section>`;
}

let anahtar = '';
function ciz() {
  stil('santral');
  if (!kok) { kok = document.createElement('div'); kok.id = 'soa-telefon'; document.body.append(kok); }
  const b = document.querySelector('[data-soa-telefon-dugme]');
  if (b) {
    const c = webphone.getState().call;
    b.innerHTML = I.tel + `<i class="sn-tel-nokta ${noktaSinif()}"></i>`;
    b.title = b.ariaLabel = c ? 'Telefon · görüşme sürüyor' : `Telefon · ${ayar && ayar.enabled ? DURUM[webphone.getState().status] : 'kurulmadı'}`;
    b.setAttribute('aria-expanded', String(panelAcik));
    b.classList.toggle('secili', panelAcik);
  }
  const c = webphone.getState().call;
  const yeni = JSON.stringify([panelAcik && !c, panelForm, webphone.getState().status, webphone.getState().error, ayar && ayar.reason, c && [c.id, c.phase, c.muted, c.held], tuslarAcik, bitti && bitti.kayit.sessionId, musteri.lead && musteri.lead.id]);
  if (yeni === anahtar) return;
  anahtar = yeni;
  const odak = document.activeElement && kok.contains(document.activeElement) ? document.activeElement.dataset.tp || document.activeElement.name : null;
  kok.innerHTML = (panelAcik && !c ? `<section class="sn-tp" role="dialog" aria-label="Telefon"><header><b>Telefon</b><button class="ikon-dugme" data-tp="panel-kapat" aria-label="Kapat">${I.x}</button></header>${panelHtml()}</section>` : '') + pencereHtml();
  if (odak) kok.querySelector(`[data-tp="${odak}"], [name="${odak}"]`)?.focus();
}
setInterval(() => { const s = kok && kok.querySelector('[data-tp-sure]'), c = webphone.getState().call; if (s && c && c.phase === 'active') s.textContent = sure(c); }, 1000);

// ---- olaylar ----
document.addEventListener('click', async e => {
  if (e.target.closest('[data-soa-telefon-dugme]')) { bildirimIzni(); panelAcik = !panelAcik; panelForm = false; if (panelAcik && !ayar) await yukle(); ciz(); if (panelAcik) kok.querySelector('input')?.focus(); return; }
  if (!kok || !kok.contains(e.target)) return;
  const t = e.target.closest('[data-tp], [data-tp-tus], [data-tp-dtmf]'); if (!t) return;
  if (t.dataset.tpTus) { const i = kok.querySelector('.sn-tp-cevir [name=numara]'); i.value += t.dataset.tpTus; i.focus(); return; }
  if (t.dataset.tpDtmf) { webphone.sendDtmf(t.dataset.tpDtmf); return; }
  if (t.dataset.tp === 'tani') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([webphone.diagnostics()], { type: 'text/plain;charset=utf-8' })); a.download = `telefon-tanilama-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); return; }
  switch (t.dataset.tp) {
    case 'panel-kapat': panelAcik = false; return ciz();
    case 'form': panelForm = true; anahtar = ''; return ciz();
    case 'form-iptal': panelForm = false; anahtar = ''; return ciz();
    case 'yeniden': return yukle();
    case 'cevapla': return webphone.answer();
    case 'kapat': return webphone.hangup();
    case 'sessiz': webphone.toggleMute(); return;
    case 'beklet': return webphone.toggleHold();
    case 'tuslar': tuslarAcik = !tuslarAcik; return ciz();
    case 'ozet-kapat': bitti = null; not = ''; anahtar = ''; return ciz();
    case 'kart': return kartGoster({ lead: musteri.lead });
    case 'yeni-musteri': return kartGoster({ tel: musteri.tel });
    case 'not-kaydet': {
      const k = bitti.kayit;
      try { await api('/santral/arama-kaydi', { method: 'POST', body: { ...k, not } }); bildir(musteri.lead ? 'Not müşteri kartına yazıldı.' : 'Not arama kaydına yazıldı.', 'iyi'); bitti = null; not = ''; anahtar = ''; ciz(); }
      catch (err) { bildir(err.message || 'Not kaydedilemedi.', 'kotu'); }
    }
  }
});
document.addEventListener('input', e => { if (kok && kok.contains(e.target) && e.target.dataset.tp === 'not') not = e.target.value; });
document.addEventListener('submit', async e => {
  if (!kok || !kok.contains(e.target)) return;
  e.preventDefault();
  const f = new FormData(e.target);
  if (e.target.dataset.tp === 'cevir') {
    const n = String(f.get('numara') || '').trim(); if (!n) return;
    if (await webphone.dial(n)) { panelAcik = false; ciz(); }
  }
  if (e.target.dataset.tp === 'kaydet') {
    try {
      await api('/santral/telefon', { method: 'PUT', body: { sifre: f.get('sifre'), kullanici: f.get('kullanici') || '' } });
      panelForm = false; anahtar = ''; await yukle(); bildir('Dahili şifresi kaydedildi; telefon bağlanıyor.', 'iyi');
    } catch (err) { bildir(err.message || 'Kaydedilemedi.', 'kotu'); }
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && panelAcik) { panelAcik = false; ciz(); } });

// Üst çubuk her sayfa değişiminde yeniden çizilir; düğme tekrar yerleştirilir.
let bekleyen = 0;
new MutationObserver(() => { if (!bekleyen) bekleyen = requestAnimationFrame(() => { bekleyen = 0; dugmeYerlestir(); }); })
  .observe(document.body, { childList: true, subtree: true });
dugmeYerlestir();
