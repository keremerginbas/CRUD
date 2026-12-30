// Sol menü ekrana sığmayınca sayfayı uzatmaz, kendi içinde kayar. Uygulama menüyü her sayfada yeniden çizdiği için kaydırma yeri burada saklanır.
import { stil } from './cekirdek.js';
import './menu-grup.js';
stil('soa-duzen');
let yer = null, nav = null, bitis = 0;
const gorunur = n => { const a = n.querySelector('.menu-oge.aktif'); if (!a) return; const r = a.getBoundingClientRect(), k = n.getBoundingClientRect(); if (r.bottom > k.bottom) n.scrollTop += r.bottom - k.bottom + 12; else if (r.top < k.top) n.scrollTop -= k.top - r.top + 12; };
// Ek menü maddeleri sonradan yerleştiği için ilk anlarda birkaç kez uygulanır
const uygula = () => { if (!nav?.isConnected || performance.now() > bitis) return; if (yer != null) nav.scrollTop = yer; else gorunur(nav); };
const bak = () => { const n = document.querySelector('.menu-gezinme'); if (n && n !== nav) { nav = n; bitis = performance.now() + 1200; const dur = () => { bitis = 0; }; for (const o of ['wheel', 'touchstart', 'pointerdown', 'keydown']) n.addEventListener(o, dur, { passive: true, once: true }); n.addEventListener('scroll', () => { if (performance.now() > bitis) yer = n.scrollTop; }, { passive: true }); } uygula(); };
new MutationObserver(bak).observe(document.getElementById('app') || document.body, { childList: true, subtree: true }); bak();
// Daraltılmış menünün ipuçları kayan alanın dışında çizilir; yerleri fareye göre verilir
const ipucu = e => { const a = e.target.closest?.('.kabuk.dar .menu-gezinme [data-ipucu]'); if (a) { const r = a.getBoundingClientRect(); a.style.setProperty('--dz-x', r.right + 10 + 'px'); a.style.setProperty('--dz-y', r.top + r.height / 2 + 'px'); } };
document.addEventListener('mouseover', ipucu); document.addEventListener('focusin', ipucu);
