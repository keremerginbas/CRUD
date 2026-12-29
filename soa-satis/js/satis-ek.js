// Sözleşme ve ödemeler bağlantısı (sol menü), sohbet penceresindeki CRM asistanı ve Kampanyalar sayfasındaki Facebook şeridi.
// Uygulamanın dosyalarına dokunmaz; sayfa her çizildiğinde kendi parçalarını yerleştirir.
import { html, ham, api, durum, yolAl, rota, BASE } from './cekirdek.js';
import { musteri } from './satis-dosya.js';
let topluSecim = null; import('./satis-toplu.js').then(m => { topluSecim = m.topluSecim; topluSecim(); }).catch(e => console.warn('Toplu seçim yüklenemedi:', e.message));

rota('/sozlesmeler', () => import('./sayfalar/satis-dosyalari.js')); rota('/facebook-formlari', () => import('./sayfalar/facebook.js')); rota('/projeler', () => import('./sayfalar/proje-sayfalari.js')); rota('/projeler/:id', () => import('./sayfalar/proje-sayfalari.js')); rota('/otomasyonlar', () => import('./sayfalar/otomasyon.js')); rota('/dagitim', () => import('./sayfalar/dagitim.js')); rota('/is-ortaklari', () => import('./sayfalar/is-ortaklari.js')); rota('/bildirimler', () => import('./sayfalar/bildirimler.js')); rota('/yonetim-raporu', () => import('./sayfalar/yonetim-raporu.js'));
rota('/asistan', () => Promise.resolve({ default: { baslik: 'Asistan', ciz: () => html`<div class="sts sts-sayfa"><header class="sts-sayfa-bas"><div><h1>Asistan</h1><p>CRM’inize sorun: müşteriler, randevular, aramalar, satışlar ve ödemeler. Yalnız sizin görebildiğiniz kayıtlara bakar.</p></div></header><div class="sta-sayfa"></div></div>`, sonra: kok => asistanAc(kok.querySelector('.sta-sayfa')) } }));
window.soaSatis = { musteri, aramalar: (e, a) => import('./arama-ozet.js').then(m => m.aramalar(e, a)) };
const svg = d => `<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IMZA = svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m9 15 2 2 4-4"/>'), PARLA = svg('<path d="M12 3l1.900 5.100L19 10l-5.100 1.900L12 17l-1.900-5.100L5 10l5.100-1.900z"/><path d="M19 16v4M17 18h4"/>');
const MENU = [['/bildirimler', 'Bildirimler', svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>')], ['/projeler', 'Projeler', svg('<path d="M3 21h18M5 21V5l8-2v18M13 9h6v12M8.5 8h1M8.5 12h1M8.5 16h1M16 13h.01M16 17h.01"/>')], ['/sozlesmeler', 'Sözleşmeler', IMZA], ['/is-ortaklari', 'İş ortakları', svg('<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.900-3.900a3 3 0 0 0-4.200 0l-.900.900a1 1 0 1 1-3-3l2.800-2.800a5.800 5.800 0 0 1 7.100-.900l.500.300a2 2 0 0 0 1.400.250L21 4"/><path d="m21 3 1 11h-2M3 3 2 14l6.500 6.500a1 1 0 1 0 3-3M3 4h8"/>')], ['/otomasyonlar', 'Otomasyonlar', svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'), true], ['/dagitim', 'Dağıtım', svg('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'), true], ['/yonetim-raporu', 'Yönetici raporu', svg('<path d="M3 3v18h18"/><path d="M7 15l4-5 4 3 5-7"/>'), true], ['/asistan', 'Asistan', PARLA],
  ['/users', 'Çalışanlar ve izinler', svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>'), true], ['/audit-logs', 'İşlem günlüğü', svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>'), true]];
let O = null, kim = null, soran = 0;
async function ozet() { const no = ++soran; try { const r = await api('/satis-dosya/ozet', { sessiz: true }); if (no === soran) { O = r; yerlestir(); } } catch { /* sonraki turda */ } }
setInterval(() => { if (!document.hidden && durum.kullanici) ozet(); }, 60e3); addEventListener('soa-satis', ozet);

// ---------- asistan ----------
let A = { m: [], bekliyor: false };
const ORNEK = ['Bugün kaç müşteri geldi?', 'Bu hafta hangi randevular var?', 'Danışmanlara göre müşteri sayısı', 'Kimler 7 gündür aranmadı?'];
// Cevaptaki kalın yazı, liste ve müşteri bağlantısı; geri kalan her şey düz yazıdır
function satirIci(t) { const o = []; let son = 0; for (const m of t.matchAll(/\*\*([^*]+)\*\*|\[([^\]]+)\]\(musteri:([\w-]+)\)/g)) { o.push(t.slice(son, m.index), m[1] ? html`<b>${satirIci(m[1])}</b>` : html`<a href="/leads/${m[3]}">${m[2]}</a>`); son = m.index + m[0].length; } o.push(t.slice(son)); return o; }
function bicim(t) { const o = []; let l = null; for (const s of String(t).split('\n')) { const m = /^\s*(?:[-•*]|\d+[.)])\s+(.*)/.exec(s); if (m) { (l ||= []).push(html`<li>${satirIci(m[1])}</li>`); continue; } if (l) { o.push(html`<ul>${l}</ul>`); l = null; } if (s.trim()) o.push(html`<p>${satirIci(s)}</p>`); } if (l) o.push(html`<ul>${l}</ul>`); return o; }
function asistanCiz(e) {
  const a = e.querySelector('.sta-akis'); a.innerHTML = String(html`${A.m.length ? A.m.map(m => html`<div class="sta-m ${m.ben ? 'ben' : ''} ${m.hata ? 'hata' : ''}">${m.ben || m.hata ? html`<p>${m.metin}</p>` : bicim(m.metin)}</div>`) : html`<div class="sta-ilk"><p>CRM’deki müşteriler, randevular, aramalar, sözleşmeler ve ödemeler hakkında sorun.</p>${ORNEK.map(o => html`<button type="button" data-ca-ornek>${o}</button>`)}</div>`}${A.bekliyor ? html`<div class="sta-m"><p class="sta-bek">Kayıtlara bakıyorum…</p></div>` : ''}`); a.scrollTop = a.scrollHeight; e.querySelector('.sta-yaz button').disabled = A.bekliyor;
}
async function sorun(e, metin) {
  if (!metin || A.bekliyor) return; const S = A; S.m = S.m.filter(x => !x.hata); S.m.push({ ben: true, metin }); S.bekliyor = true; hepsiniCiz();
  try { const r = await api('/crm-asistan', { method: 'POST', body: { mesajlar: S.m.map(({ ben, metin }) => ({ ben, metin })) } }); S.m.push({ metin: r.cevap }); } catch (x) { S.m.pop(); S.m.push({ hata: true, metin: x.message }); const t = e.querySelector('textarea'); if (t && !t.value) t.value = metin; }
  S.bekliyor = false; if (S === A) hepsiniCiz();
}
const hepsiniCiz = () => document.querySelectorAll('.sta').forEach(asistanCiz);
function asistanAc(sh) {
  if (sh.querySelector('.sta')) return; const e = document.createElement('div'); e.className = 'sta';
  e.innerHTML = String(html`<header>${sh.classList.contains('sta-sayfa') ? '' : html`<button type="button" class="sta-geri">Listeye dön</button>`}<b>CRM Asistanı</b><button type="button" class="sta-yeni">Yeni soru</button></header><div class="sta-akis" role="log" aria-live="polite"></div><form class="sta-yaz"><textarea rows="1" maxlength="4000" placeholder="CRM hakkında sorun" aria-label="Asistana soru"></textarea><button class="dugme birincil">Sor</button></form>`);
  const f = e.querySelector('form'), t = f.querySelector('textarea'); e.addEventListener('click', x => { if (x.target.closest('.sta-geri')) e.remove(); if (x.target.closest('.sta-yeni')) { A = { m: [], bekliyor: false }; hepsiniCiz(); t.focus(); } const o = x.target.closest('[data-ca-ornek]'); if (o) sorun(e, o.textContent); });
  f.addEventListener('submit', x => { x.preventDefault(); const m = t.value.trim(); if (A.bekliyor || !m) return; t.value = ''; sorun(e, m); }); t.addEventListener('keydown', x => { if (x.key === 'Enter' && !x.shiftKey && !x.isComposing) { x.preventDefault(); f.requestSubmit(); } });
  sh.append(e); asistanCiz(e); t.focus();
}

// ---------- yerleştirme ----------
function yerlestir() {
  const u = durum.kullanici?.id || null; if (u !== kim) { kim = u; O = null; A = { m: [], bekliyor: false }; document.querySelectorAll('.sta').forEach(e => e.remove()); if (u) ozet(); } if (!u) return;
  const nav = document.querySelector('.menu-gezinme');
  if (nav) {
    const y = yolAl(), n = O ? O.bekleyen.sozlesme + O.bekleyen.dekont + (O.bekleyen.talep || 0) : 0; let once = nav.querySelector('a[href*="/inventory"], a[href*="/sales"]') || nav.querySelector('[data-wa-menu]') || nav.querySelector('a[href*="/leads"]');
    for (const [yol, ad, ikon, yalniz] of MENU) {
      let a = nav.querySelector(`[data-sts-menu="${yol}"]`); if (yalniz && !(O?.yonetici || (['/dagitim', '/yonetim-raporu'].includes(yol) && O?.dagitim))) { a?.remove(); continue; }
      if (!a) { a = document.createElement('a'); a.className = 'menu-oge'; a.href = yol; a.dataset.stsMenu = yol; a.dataset.ipucu = ad; a.innerHTML = String(html`${ham(ikon)}<span>${ad}</span><em class="sts-rozeti" hidden></em>`); once ? once.after(a) : nav.append(a); } once = a;
      const acik = y === yol || y.startsWith(yol + '/'), r = a.lastElementChild, k = yol === '/sozlesmeler' ? n : 0; if (a.classList.contains('aktif') !== acik) a.classList.toggle('aktif', acik); if (r.textContent !== String(k)) { r.textContent = k; r.setAttribute('aria-label', k + ' onay bekliyor'); } if (r.hidden !== !k) r.hidden = !k;
    }
    // Dış bağlantı: SMS paneli ayrı bir sitedir, kendi girişi vardır; yeni sekmede açılır
    if (!nav.querySelector('[data-sts-dis]')) { const a = document.createElement('a'); a.className = 'menu-oge'; a.href = 'https://sms.xresoftware.com.tr/'; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.dataset.stsDis = 'sms'; a.dataset.ipucu = 'SMS paneli'; a.innerHTML = String(html`${ham(svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>'))}<span>SMS paneli</span>`); once ? once.after(a) : nav.append(a); }
  }
  topluSecim?.();
  // Ödeme pencerelerinde dekont herkes için zorunludur (sunucu da reddeder)
  for (const g of document.querySelectorAll('.modal input[type=file][name=dekont]:not([data-sts-z])')) { g.dataset.stsZ = '1'; const s = g.closest('label')?.querySelector('span'); if (s) s.textContent = 'Dekont (zorunlu)'; }
  for (const l of document.querySelectorAll('.sh-dock .sh-govde, .sh-sayfa .sh-liste')) if (!l.querySelector('.sta-satir') && !l.querySelector('.sh-konusma') && l.childElementCount) { const b = document.createElement('button'); b.type = 'button'; b.className = 'sh-satir sta-satir'; b.innerHTML = String(html`<span class="sh-ikon">${ham(PARLA)}</span><span class="sh-satir-metin"><span class="sh-satir-ust"><b>CRM Asistanı</b></span><small>Müşteriler, randevular, ödemeler hakkında sorun</small></span>`); b.onclick = () => asistanAc(b.closest('.sh')); l.prepend(b); }
  if (O?.yonetici && yolAl() === '/campaigns') { const k = document.getElementById('icerik'); if (k && k.childElementCount && !k.querySelector('.yukleniyor') && !k.querySelector('.stf-serit')) { const s = document.createElement('a'); s.className = 'stf-serit'; s.href = '/facebook-formlari'; s.innerHTML = '<b>Facebook formları</b><span>Reklam formunu dolduranlar kendiliğinden müşteri olsun</span><em>Aç</em>'; k.prepend(s); } }
}
for (const ad of ['satis-ek', 'proje-gezi']) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `${BASE}/css/${ad}.css`; l.dataset.stil = ad; document.head.append(l); }
let bek = 0; new MutationObserver(() => { if (!bek) bek = requestAnimationFrame(() => { bek = 0; yerlestir(); }); }).observe(document.body, { childList: true, subtree: true }); yerlestir();

// Yeni sekmede açma: uygulamadaki bağlantılar "/users" gibi yazılı olduğundan sağ tık > "yeni sekmede aç", orta tık ve Ctrl+tık
// CRM'in dışındaki adrese gidiyordu. O an bağlantıya CRM'in yolu eklenir; sonraki dokunuşta eski hâline döner, normal tık etkilenmez.
if (BASE) {
  let duzeltilen = null; const geri = () => { if (duzeltilen) { duzeltilen[0].setAttribute('href', duzeltilen[1]); duzeltilen = null; } };
  const duzelt = e => { const a = e.target.closest?.('a[href]'), h = a?.getAttribute('href'); if (!a || !h || !h.startsWith('/') || h.startsWith('//') || h === BASE || h.startsWith(BASE + '/')) return; duzeltilen = [a, h]; a.setAttribute('href', BASE + h); };
  addEventListener('pointerdown', e => { geri(); if (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey) duzelt(e); }, true);
  addEventListener('contextmenu', e => { geri(); duzelt(e); }, true);
  addEventListener('keydown', geri, true);
}

import('./anlik-bildirim.js').catch(e => console.warn('Anlık bildirim yüklenemedi:', e.message));
