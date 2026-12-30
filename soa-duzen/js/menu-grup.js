// Sol menüyü ana başlıklar altında toplar. Maddeleri uygulama ve ekleri koyar (yetkiler onlarındır); burada yalnız sıralanır, başlıklar açılıp kapanır.
import { BASE } from './cekirdek.js';
const GRUP = [
  ['gunluk', 'Günlük', ['/', '/calendar', '/bildirimler', '/asistan']],
  ['satis', 'Satış', ['/satis-motoru', '/leads', '/whatsapp', '/is-ortaklari']],
  ['proje', 'Proje ve sözleşme', ['/projeler', '/inventory', '/sales', '/finans', '/alacaklar', '/odeme-plani', '/sozlesmeler', '/tapu-kocan']],
  ['rapor', 'Pazarlama ve rapor', ['/campaigns', 'sms', '/reports', '/yonetim-raporu']],
  ['yonetim', 'Yönetim', ['/dagitim', '/otomasyonlar', '/mukerrer', '/eski-gorevler', '/users', '/audit-logs']],
  ['diger', 'Diğer', []], // sonradan eklenen, burada tanınmayan maddeler kaybolmaz
];
const YER = new Map(GRUP.flatMap(([k, , l], g) => l.map((y, i) => [y, [k, g * 100 + i]])));
const DIGER = ['diger', 990], ANAHTAR = 'soa_menu_grup';
let acik; try { acik = JSON.parse(localStorage.getItem(ANAHTAR)); } catch { /* gizli pencere */ }
acik = new Set(Array.isArray(acik) ? acik : ['gunluk', 'satis', 'proje', 'diger']);
const yaz = () => { try { localStorage.setItem(ANAHTAR, JSON.stringify([...acik])); } catch { /* gizli pencere */ } };
const yeri = a => { if (a.dataset.stsDis) return YER.get(a.dataset.stsDis) || DIGER; let y = (a.getAttribute('href') || '').split(/[?#]/)[0]; if (BASE && y.startsWith(BASE + '/')) y = y.slice(BASE.length); return YER.get(y) || YER.get('/' + y.split('/')[1]) || DIGER; };
const sinif = (e, ad, v) => { if (e.classList.contains(ad) !== v) e.classList.toggle(ad, v); };
let sonAktif = '';
function duzenle() {
  const nav = document.querySelector('.menu-gezinme'); if (!nav) return;
  const grup = new Map(GRUP.map(([k]) => [k, []]));
  [...nav.querySelectorAll('.menu-oge')].map((a, i) => ({ a, i, y: yeri(a) })).sort((x, z) => x.y[1] - z.y[1] || x.i - z.i).forEach(x => grup.get(x.y[0]).push(x.a));
  const aktif = GRUP.find(([k]) => grup.get(k).some(a => a.classList.contains('aktif')))?.[0] || '';
  if (aktif !== sonAktif) { sonAktif = aktif; if (aktif) acik.add(aktif); } // gidilen sayfanın başlığı açılır
  const sira = [];
  for (const [k, ad] of GRUP) {
    const l = grup.get(k); let b = nav.querySelector(`[data-dz-mbas="${k}"]`); if (!l.length) { b?.remove(); continue; }
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'dz-mbas'; b.dataset.dzMbas = k; b.innerHTML = '<span></span><em hidden></em><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'; b.firstChild.textContent = ad; }
    const ac = acik.has(k), em = b.querySelector('em'), n = ac ? 0 : l.reduce((t, a) => { const r = a.querySelector('em'); return t + (r && !r.hidden ? parseInt(r.textContent) || 0 : 0); }, 0);
    if (b.getAttribute('aria-expanded') !== String(ac)) b.setAttribute('aria-expanded', ac);
    if (em.textContent !== String(n)) { em.textContent = n; em.setAttribute('aria-label', n + ' bekleyen'); } if (em.hidden !== !n) em.hidden = !n;
    sinif(b, 'icinde', !ac && k === aktif); for (const a of l) sinif(a, 'dz-kapali', !ac); sira.push(b, ...l);
  }
  // Odak kaybolmasın diye yalnız yeri değişen madde taşınır
  sira.forEach((e, i) => { if (nav.children[i] !== e) nav.insertBefore(e, nav.children[i] || null); });
}
document.addEventListener('click', e => { const b = e.target.closest?.('[data-dz-mbas]'); if (!b) return; const k = b.dataset.dzMbas; acik.has(k) ? acik.delete(k) : acik.add(k); yaz(); duzenle(); });
new MutationObserver(l => { if (l.some(m => m.type === 'childList' || m.target.closest?.('.menu-gezinme'))) duzenle(); }).observe(document.getElementById('app') || document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
duzenle();
