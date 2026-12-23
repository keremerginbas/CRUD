// WhatsApp: sol menüdeki bağlantı, okunmamış sayısı ve yeni mesaj bildirimi. Bütün sayfalarda çalışır.
// Menü her sayfada yeniden çizildiği için bağlantıyı kendisi yerleştirir; uygulamanın menü dosyasına dokunmaz.
import { api, durum, git, yolAl, rota, BASE } from './cekirdek.js';

const SIMGE = '<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.500 20.500l1.300-4.200A8.500 8.500 0 1 1 8 19.300z"/><path d="M9 8.800c0 3.400 2.800 6.200 6.200 6.200l1-1.700-2.300-1.100-.9.800a5 5 0 0 1-2-2l.8-.9-1.100-2.300z"/></svg>';
export const W = { durum: null, surum: '', okunmamis: 0, kim: null };
rota('/whatsapp', () => import('./sayfalar/whatsapp.js'));
// Müşteri kartı ve satış panosundaki WhatsApp bağlantıları bu ekrana gelir
document.addEventListener('click', e => { const a = e.target.closest?.('a[href*="sekme=konusma"]'), m = a && window.soaWhatsapp && /^\/leads\/([^/?]+)\?/.exec(a.getAttribute('href')); if (m) a.setAttribute('href', '/whatsapp?musteri=' + m[1]); }, true);
let sonId = null, dongu = 0, baslik = '';

// Oturum açan kişi değişince eski kişinin bilgisi silinir
function kimBak() {
  const u = durum.kullanici?.id || null;
  if (u !== W.kim) { W.kim = u; W.durum = null; W.okunmamis = 0; sonId = null; dongu++; window.soaWhatsapp = false; if (u) baslat(dongu); }
}
function yerlestir() {
  kimBak();
  const nav = document.querySelector('.menu-gezinme'); if (!nav) return;
  let a = nav.querySelector('[data-wa-menu]'); const d = W.durum;
  if (!d?.kurulu || !(d.yonetici || d.hatlar.length)) return a?.remove();
  if (!a) {
    a = document.createElement('a'); a.className = 'menu-oge'; a.href = '/whatsapp'; a.dataset.waMenu = ''; a.dataset.ipucu = 'WhatsApp'; a.innerHTML = SIMGE + '<span>WhatsApp</span><em class="wa-rozet" hidden></em>';
    const m = nav.querySelector('a[href^="/leads"]'); m ? m.after(a) : nav.append(a);
  }
  const acik = yolAl().startsWith('/whatsapp'); if (a.classList.contains('aktif') !== acik) a.classList.toggle('aktif', acik);
  if (acik) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  const r = a.lastElementChild, t = W.okunmamis > 99 ? '99+' : String(W.okunmamis); if (r.textContent !== t) { r.textContent = t; r.setAttribute('aria-label', t + ' okunmamış sohbet'); } if (r.hidden !== !W.okunmamis) r.hidden = !W.okunmamis;
}
export async function durumOku() { const d = await api('/whatsapp/durum', { sessiz: true }); kimBak(); W.durum = d; W.okunmamis = d.okunmamis; window.soaWhatsapp = d.kurulu && (d.yonetici || d.hatlar.length > 0); yerlestir(); return d; }

const uyu = ms => new Promise(r => setTimeout(r, ms));
async function baslat(no) {
  let bekle = 3000;
  while (no === dongu) {
    try {
      if (!W.durum) { const d = await durumOku(); if (no !== dongu) return; W.surum = d.surum; if (!d.kurulu) return; }
      // Arka plandaki sekme sunucuyu bekletmez, aralıklı sorar
      const g = document.hidden, r = await api('/whatsapp/bekle', { sorgu: { surum: g ? '' : W.surum }, sessiz: true }); if (no !== dongu) return;
      const yeni = r.surum !== W.surum; W.surum = r.surum; W.okunmamis = r.okunmamis; bekle = 3000; yerlestir();
      if (r.son && sonId !== null && r.son.id !== sonId) haber(r.son); sonId = r.son?.id || sonId || '';
      if (yeni) dispatchEvent(new CustomEvent('soa-wa'));
      if (g) await gorunene(10e3);
    } catch (e) { if (e.code === 401 || e.code === 404 || e.code === 403) return; await uyu(bekle); bekle = Math.min(60e3, bekle * 2); }
  }
}
const gorunene = ms => new Promise(r => { const t = setTimeout(son, ms); function son() { clearTimeout(t); document.removeEventListener('visibilitychange', son); r(); } document.addEventListener('visibilitychange', son); });

function haber(s) {
  const acikSohbet = yolAl() === '/whatsapp' && new URLSearchParams(location.search).get('sohbet') === s.sohbet;
  if (document.hidden) {
    if (!baslik) baslik = document.title; document.title = '(' + W.okunmamis + ') ' + s.ad + ' yazdı';
    if ('Notification' in window && Notification.permission === 'granted') try { const n = new Notification(s.ad, { body: s.metin, tag: 'soa-wa-' + s.sohbet, icon: BASE + '/img/marka/simge.png' }); n.onclick = () => { window.focus(); git('/whatsapp?sohbet=' + encodeURIComponent(s.sohbet)); n.close(); }; } catch { /* bildirim desteklenmiyor */ }
    return;
  }
  if (acikSohbet || yolAl().startsWith('/whatsapp')) return;
  document.querySelector('.wa-haber')?.remove(); const b = document.createElement('button'); b.type = 'button'; b.className = 'wa-haber'; b.setAttribute('role', 'status'); b.innerHTML = SIMGE + '<span><b></b><small></small></span>';
  b.querySelector('b').textContent = s.ad; b.querySelector('small').textContent = s.metin; b.onclick = () => { b.remove(); git('/whatsapp?sohbet=' + encodeURIComponent(s.sohbet)); }; document.body.append(b); setTimeout(() => b.remove(), 7000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && baslik) { document.title = baslik; baslik = ''; } });
const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + '/css/whatsapp.css'; l.dataset.stil = 'whatsapp'; document.head.append(l);
let bek = 0; new MutationObserver(() => { if (!bek) bek = requestAnimationFrame(() => { bek = 0; yerlestir(); }); }).observe(document.body, { childList: true, subtree: true });
yerlestir();
