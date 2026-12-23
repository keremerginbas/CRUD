// Panoda kart taşıma (fare ve kalem): kart hafif eğilerek imleci izler, hedef sütunda yeri açılır, altta "Olumsuz" bırakma
// çubuğu çıkar. Dokunmatikte ve klavyede kartın ok düğmesi aynı işi yapar.
import { ASAMALAR, yaziRengi } from './pano-ortak.js';
import { html } from './cekirdek.js';

const sakin = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const oynat = (e, kareler, sure) => e.animate(kareler, { duration: sakin() ? 0 : sure, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'forwards' }).finished.catch(() => {});

// birak(veri, aşama): kart bırakıldığında çağrılır. bitti(): taşıma sona erdi (bırakıldı ya da vazgeçildi).
export function surukle(kok, { birak, bitti }) {
  let t = null; const secme = e => e.preventDefault();
  const basla = e => {
    const r = t.kart.getBoundingClientRect(), g = t.kart.cloneNode(true);
    t.tutus = { x: t.x - r.left, y: t.y - r.top }; t.boy = r.height; t.pano = kok.querySelector('.pn-pano');
    // Kopya .pn içinde durur ki kart stilleri geçerli kalsın
    g.classList.add('pn-ucan'); g.setAttribute('aria-hidden', 'true'); g.style.width = r.width + 'px'; g.style.height = r.height + 'px'; g.style.setProperty('--r', getComputedStyle(t.kart).getPropertyValue('--r'));
    kok.querySelector('.pn').append(g); t.g = g; t.basladi = true; t.kart.classList.add('tasiniyor'); document.documentElement.classList.add('pn-tasiyor'); addEventListener('selectstart', secme, true);
    try { t.kart.setPointerCapture(t.id); } catch { /* imleç biçimi değişmez, taşıma çalışır */ }
    const c = document.createElement('div'); c.className = 'pn-birak';
    c.innerHTML = String(html`${ASAMALAR.filter(a => a.temel === 'LOST' && a.k !== t.kart.dataset.sutun).map(a => html`<div data-birak="${a.k}" style="--r:${a.renk};--y:${yaziRengi(a.renk)}">${a.ad}</div>`)}`);
    if (c.children.length) { document.body.append(c); t.cubuk = c; }
    getSelection()?.removeAllRanges(); git(e); t.kare = requestAnimationFrame(kaydir);
  };
  const yerKaldir = () => { const y = t.yer; if (!y) return; t.yer = null; y.style.height = '0px'; y.style.marginBottom = '-6px'; y.style.borderWidth = '0'; setTimeout(() => y.remove(), 180); };
  const sec = hedef => {
    if (hedef === t.hedef) return; t.hedef = hedef; yerKaldir();
    kok.querySelectorAll('.pn-sutun.uzerinde').forEach(x => x.classList.remove('uzerinde')); t.cubuk?.querySelectorAll('.uzerinde').forEach(x => x.classList.remove('uzerinde'));
    if (!hedef) return; hedef.classList.add('uzerinde');
    if (!hedef.dataset.sutun || hedef.dataset.sutun === t.kart.dataset.sutun) return;
    const a = ASAMALAR.find(x => x.k === hedef.dataset.sutun), gv = hedef.querySelector('.pn-govde'), y = document.createElement('div');
    y.className = 'pn-yer' + (a?.hedef ? '' : ' yasak'); if (!a?.hedef) y.textContent = window.soaSatis ? 'Satış, sözleşme onaylanınca tamamlanır' : 'Satış, Satış sayfasından tamamlanır'; y.style.height = '0px';
    gv.prepend(y); gv.scrollTop = 0; t.yer = y; requestAnimationFrame(() => { y.style.height = (a?.hedef ? t.boy : 56) + 'px'; });
  };
  const git = e => {
    t.x = e.clientX; t.y = e.clientY; t.g.style.transform = `translate(${t.x - t.tutus.x}px, ${t.y - t.tutus.y}px) rotate(4deg)`;
    const alt = document.elementFromPoint(t.x, t.y); sec(alt?.closest('[data-birak]') || alt?.closest('.pn-sutun') || null);
  };
  // İmleç panonun kenarına yaklaştıkça pano o yöne kayar
  const kaydir = () => {
    if (!t?.basladi) return; const r = t.pano.getBoundingClientRect(), sag = t.x - (r.right - 90), sol = r.left + 90 - t.x, h = sag > 0 ? sag : sol > 0 ? -sol : 0;
    if (h && t.y > r.top) { t.pano.scrollLeft += Math.sign(h) * Math.min(18, Math.abs(h) / 5); git({ clientX: t.x, clientY: t.y }); }
    t.kare = requestAnimationFrame(kaydir);
  };
  const son = async iptal => {
    const s = t; if (!s) return;
    removeEventListener('pointermove', tasin); removeEventListener('pointerup', kalk); removeEventListener('pointercancel', vazgec); removeEventListener('keydown', tus, true);
    if (!s.basladi) { t = null; return; }
    try { s.kart.releasePointerCapture(s.id); } catch { /* zaten bırakıldı */ } // yoksa Esc'ten sonra parmak kalkınca kart açılır
    cancelAnimationFrame(s.kare); s.basladi = false; document.documentElement.classList.remove('pn-tasiyor'); removeEventListener('selectstart', secme, true); s.cubuk?.classList.add('kapan'); setTimeout(() => s.cubuk?.remove(), 200);
    // Sürükleme bitince tarayıcının gönderdiği tıklama kartı açmasın
    const yut = e => { e.stopPropagation(); e.preventDefault(); }; addEventListener('click', yut, { capture: true, once: true }); setTimeout(() => removeEventListener('click', yut, true), 50);
    const h = iptal ? null : s.hedef, k = h?.dataset.sutun || h?.dataset.birak, a = ASAMALAR.find(x => x.k === k), olur = a && k !== s.kart.dataset.sutun;
    const varis = olur && a.hedef ? (h.dataset.birak ? null : s.yer) : s.kart, veri = { ...s.kart.dataset }, su = s.g.style.transform;
    if (varis?.isConnected) { const r = varis.getBoundingClientRect(); await oynat(s.g, [{ transform: su }, { transform: `translate(${r.left}px, ${r.top}px) rotate(0deg)` }], 170); }
    else await oynat(s.g, [{ transform: su, opacity: 1 }, { transform: su + ' scale(.6)', opacity: 0 }], 170);
    s.g.remove(); s.yer?.remove(); s.kart.classList.remove('tasiniyor'); kok.querySelectorAll('.pn-sutun.uzerinde').forEach(x => x.classList.remove('uzerinde')); t = null;
    if (olur) birak(veri, a); bitti();
  };
  const tasin = e => { if (e.pointerId !== t?.id) return; if (!t.basladi) { if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 6) return; basla(e); } else git(e); };
  const kalk = e => { if (e.pointerId === t?.id) son(false); }, vazgec = e => { if (e.pointerId === t?.id) son(true); };
  const tus = e => { if (e.key === 'Escape' && t?.basladi) { e.preventDefault(); e.stopPropagation(); son(true); } };
  kok.addEventListener('pointerdown', e => {
    const k = e.target.closest('.pn-kart'); if (!k || t || e.button !== 0 || e.pointerType === 'touch' || e.target.closest('.pn-is')) return;
    t = { kart: k, id: e.pointerId, x: e.clientX, y: e.clientY };
    addEventListener('pointermove', tasin); addEventListener('pointerup', kalk); addEventListener('pointercancel', vazgec); addEventListener('keydown', tus, true);
  });
  return { suruyor: () => Boolean(t?.g) };
}
