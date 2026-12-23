// Görünüm tercihleri: her kullanıcı kendi rengini, fonunu, yazısını ve yoğunluğunu seçer. Seçim anında uygulanır; sunucuda
// kullanıcıya bağlı saklanır (başka bilgisayarda da gelir), tarayıcıda da durur ki sayfa açılırken eski görünüm yanıp sönmesin.
// Kullanıcının kendi görseli yalnız o tarayıcıda kalır.
import { api, html, durum } from './cekirdek.js';
import { ikon } from './ikon.js';
import { temaDegistir } from './kabuk-ortak.js';

const VARSAYILAN = { renk: 'soa', fon: 'duz', yazi: 'inter', boy: 'normal', yogunluk: 'sikisik' };
const RENK = [['soa', 'SOA', '#075582', '#24252a'], ['okyanus', 'Okyanus', '#0a6b78', '#12303a'], ['orman', 'Orman', '#2a6a4b', '#1c3329'], ['mor', 'Mor', '#5b4a9c', '#2a2540'], ['bordo', 'Bordo', '#8f2540', '#33202a'], ['grafit', 'Grafit', '#47505e', '#2a2e35']];
const FON = [['duz', 'Düz'], ['ag', 'Yumuşak ağ'], ['aurora', 'Aurora'], ['izgara', 'İnce ızgara'], ['gunbatimi', 'Gün batımı'], ['deniz', 'Derin deniz'], ['nebula', 'Nebula'], ['sis', 'Orman sisi'], ['bahar', 'Bahar'], ['kum', 'Kum'], ['celik', 'Çelik']];
const YAZI = [['inter', 'Inter'], ['arimo-g', 'Arimo'], ['roboto', 'Roboto'], ['open', 'Open Sans']], BOY = [['kucuk', 'Küçük'], ['normal', 'Normal'], ['buyuk', 'Büyük']], YOGUNLUK = [['sikisik', 'Sıkışık'], ['rahat', 'Rahat']];
const ORAN = { kucuk: .93, normal: 1, buyuk: 1.12 }, kok = document.documentElement, DEPO = 'soa_gorunum', GORSEL = 'soa_fon_gorsel:';
const oku = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
// Eski varsayılan yazı tipi (arimo) yenisine taşınır; Arimo isteyen onu panelden seçer
const duzelt = v => ({ ...VARSAYILAN, ...v, ...(v?.yazi === 'arimo' ? { yazi: 'inter' } : {}) });
let t = duzelt(oku(DEPO).t), kim = oku(DEPO).kim || null, gorsel = '', zaman = 0;

// ---- yazı boyutu: uygulamanın stillerindeki piksel boyutlar bir çarpana bağlanır (yalnız yazı büyür, düzen değişmez) ----
const olcekli = new WeakSet(); let olcekAcik = false;
function olcekle(kurallar) {
  for (const r of kurallar) {
    if (r.styleSheet) { stil(r.styleSheet); continue; }
    if (r.cssRules?.length) olcekle(r.cssRules);
    const m = /^([\d.]+)px$/.exec(r.style?.fontSize || ''); if (m) r.style.setProperty('font-size', `calc(${m[1]}px * var(--yazi-oran, 1))`, r.style.getPropertyPriority('font-size'));
  }
}
function stil(s) { if (!s || olcekli.has(s)) return; let k; try { k = s.cssRules; } catch { return; } olcekli.add(s); olcekle(k); }
document.addEventListener('load', e => { if (olcekAcik && e.target.tagName === 'LINK') stil(e.target.sheet); }, true);

// Seçmeli yazı tipleri yalnız seçilince indirilir
const AILE = { 'arimo-g': 'Arimo', roboto: 'Roboto', open: 'Open+Sans' };
function yaziYukle(k) {
  if (!AILE[k] || document.querySelector(`link[data-yazi="${k}"]`)) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.yazi = k;
  l.href = `https://fonts.googleapis.com/css2?family=${AILE[k]}:wght@400;500;600;700&display=swap`; document.head.append(l);
}
function uygula() {
  const ver = (ad, v, yok) => v === yok ? delete kok.dataset[ad] : kok.dataset[ad] = v;
  ver('renk', t.renk, 'soa'); ver('fon', t.fon === 'gorsel' && !gorsel ? 'duz' : t.fon, 'duz'); ver('yazi', t.yazi, 'inter'); yaziYukle(t.yazi); ver('yogunluk', t.yogunluk, 'sikisik');
  gorsel ? kok.style.setProperty('--fon-gorsel', `url("${gorsel}")`) : kok.style.removeProperty('--fon-gorsel');
  if (t.boy !== 'normal' && !olcekAcik) { olcekAcik = true; [...document.styleSheets].forEach(stil); }
  kok.style.setProperty('--yazi-oran', ORAN[t.boy]); dispatchEvent(new Event('resize'));
}
const sakla = () => { try { localStorage.setItem(DEPO, JSON.stringify({ kim, t })); } catch { /* depolama kapalı */ } };
const gorselOku = () => { try { gorsel = localStorage.getItem(GORSEL + kim) || ''; } catch { gorsel = ''; } if (!gorsel.startsWith('data:image/')) gorsel = ''; };
function degistir(yeni) {
  t = { ...t, ...yeni }; uygula(); sakla(); clearTimeout(zaman); const v = t;
  zaman = setTimeout(() => api('/gorunum-tercihi', { method: 'PUT', body: v }).catch(() => uyar('Seçiminiz bu tarayıcıda kaldı, sunucuya kaydedilemedi.')), 500);
}

// ---- panel ----
let perde = null, donus = null;
const uyar = m => { const e = perde?.querySelector('.gr-uyari'); if (e) e.textContent = m; };
const dugmeler = (ad, l) => html`<div class="gr-sec" role="group">${l.map(([k, y]) => html`<button type="button" data-s="${ad}" data-k="${k}">${y}</button>`)}</div>`;
function isaretle() {
  if (!perde) return; perde.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.s === 'tema' ? durum.tema : t[b.dataset.s]) === b.dataset.k));
  perde.querySelector('[data-g=sil]').hidden = perde.querySelector('[data-k=gorsel]').hidden = !gorsel; perde.querySelector('[data-k=gorsel] i').style.backgroundImage = gorsel ? `url("${gorsel}")` : '';
}
function kapat() { perde?.remove(); perde = null; document.removeEventListener('keydown', tus, true); (donus?.isConnected ? donus : document.querySelector('[data-gorunum]'))?.focus(); }
function tus(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return kapat(); } if (e.key !== 'Tab') return;
  const l = [...perde.querySelectorAll('button')].filter(b => !b.hidden), i = l.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === l.length - 1) { e.preventDefault(); l.at(e.shiftKey ? -1 : 0).focus(); }
}
async function gorselSec(dosya) {
  if (!dosya) return; uyar('');
  if (!/^image\/(png|jpeg|webp)$/.test(dosya.type)) return uyar('Görsel PNG, JPG veya WEBP olmalı.'); if (dosya.size > 15e6) return uyar('Görsel en fazla 15 MB olabilir.');
  try {
    const b = await createImageBitmap(dosya), o = Math.min(1, 1920 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * o); c.height = Math.round(b.height * o); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    let v = c.toDataURL('image/jpeg', .82); if (v.length > 1.4e6) v = c.toDataURL('image/jpeg', .6);
    try { localStorage.setItem(GORSEL + kim, v); } catch { return uyar('Görsel kaydedilemedi, tarayıcının depolama alanı dolu. Daha küçük bir görsel deneyin.'); }
    gorsel = v; degistir({ fon: 'gorsel' }); isaretle();
  } catch { uyar('Bu görsel açılamadı. Başka bir dosya deneyin.'); }
}
function ac(dugme) {
  donus = dugme; perde = document.createElement('div'); perde.className = 'gr-perde';
  perde.innerHTML = String(html`<section class="gr" role="dialog" aria-modal="true" aria-labelledby="gr-bas"><header><div><h2 id="gr-bas">Görünümü kişiselleştir</h2><p>Seçimleriniz yalnız sizin ekranınızı değiştirir.</p></div><button type="button" class="gr-x" data-g="kapat" aria-label="Kapat">${ikon('kapat')}</button></header>
    <div class="gr-ic"><h3>Tema</h3>${dugmeler('tema', [['light', 'Açık'], ['dark', 'Koyu']])}
      <h3>Vurgu rengi</h3><div class="gr-renk" role="group">${RENK.map(([k, y, a, b]) => html`<button type="button" data-s="renk" data-k="${k}"><i style="--a:${a};--b:${b}"></i>${y}</button>`)}</div>
      <h3>Çalışma alanı fonu</h3><div class="gr-fon" role="group">${[...FON, ['gorsel', 'Görselim']].map(([k, y]) => html`<button type="button" data-s="fon" data-k="${k}"><i></i>${y}</button>`)}</div>
      <div class="gr-gorsel"><button type="button" class="gr-dug" data-g="ekle">Bilgisayardan görsel ekle</button><button type="button" class="gr-dug" data-g="sil">Görseli kaldır</button><input type="file" accept="image/png,image/jpeg,image/webp" hidden></div><p>Görseliniz yalnız bu tarayıcıda saklanır.</p><p class="gr-uyari" role="alert"></p>
      <h3>Yazı tipi</h3>${dugmeler('yazi', YAZI)}<h3>Yazı boyutu</h3>${dugmeler('boy', BOY)}<h3>Yoğunluk</h3>${dugmeler('yogunluk', YOGUNLUK)}</div>
    <footer><button type="button" class="gr-dug" data-g="sifirla">Varsayılana dön</button><button type="button" class="gr-dug gr-ana" data-g="kapat">Tamam</button></footer></section>`);
  document.body.append(perde); const dosya = perde.querySelector('input');
  // Küçük resimler, fonun kendisinden okunur
  const eski = kok.dataset.fon; perde.querySelectorAll('.gr-fon [data-k]').forEach(b => { if (b.dataset.k === 'duz' || b.dataset.k === 'gorsel') return; kok.dataset.fon = b.dataset.k; const s = getComputedStyle(kok).getPropertyValue('--fon'), i = b.querySelector('i'); i.style.backgroundImage = s; if (b.dataset.k === 'izgara') i.style.backgroundSize = '9px 9px'; }); eski ? kok.dataset.fon = eski : delete kok.dataset.fon;
  isaretle(); perde.querySelector('.gr-x').focus(); document.addEventListener('keydown', tus, true); dosya.onchange = () => { gorselSec(dosya.files[0]); dosya.value = ''; };
  perde.addEventListener('click', e => {
    if (e.target === perde) return kapat(); const b = e.target.closest('button'); if (!b) return; const { s, k, g } = b.dataset;
    if (s === 'tema') { if (durum.tema !== k) temaDegistir(); } else if (s) degistir({ [s]: k });
    if (g === 'kapat') return kapat(); if (g === 'ekle') return dosya.click(); if (g === 'sifirla') degistir({ ...VARSAYILAN });
    if (g === 'sil') { try { localStorage.removeItem(GORSEL + kim); } catch { /* depolama kapalı */ } gorsel = ''; if (t.fon === 'gorsel') degistir({ fon: 'duz' }); }
    isaretle();
  });
}

// ---- üst çubuktaki düğme; kullanıcı değişince onun tercihleri yüklenir ----
let sorulan = null;
async function kullaniciBak() {
  const id = durum.kullanici?.id ?? null; if (id === sorulan) return; sorulan = id; if (id === null) { if (perde) kapat(); return; }
  if (kim !== id) { clearTimeout(zaman); kim = id; t = { ...VARSAYILAN }; } gorselOku(); uygula();
  const once = t; try { const s = await api('/gorunum-tercihi'); if (sorulan === id && t === once) { t = duzelt(s); uygula(); sakla(); } } catch { /* tarayıcıdaki tercih kalır */ }
}
function yerlestir() {
  kullaniciBak(); const b = document.querySelector('.ust-sag [data-kabuk="tema"]'); if (!b || document.querySelector('[data-gorunum]')) return;
  const d = document.createElement('button'); d.type = 'button'; d.className = 'ikon-dugme'; d.dataset.gorunum = ''; d.title = 'Görünümü kişiselleştir'; d.setAttribute('aria-label', d.title); d.setAttribute('aria-haspopup', 'dialog');
  d.innerHTML = '<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22a10 10 0 1 1 10-10c0 2.8-2 4-4.500 4H15a2 2 0 0 0-1.500 3.300c.8 1 .2 2.700-1.500 2.700Z"/><path d="M7.500 12.500h.01M9.500 7.800h.01M14.500 7.300h.01M17.300 11h.01" stroke-width="2.600"/></svg>';
  d.onclick = () => ac(d); b.before(d);
}
if (kim) gorselOku(); uygula();
let bekleyen = 0; new MutationObserver(() => { if (!bekleyen) bekleyen = requestAnimationFrame(() => { bekleyen = 0; yerlestir(); }); }).observe(document.body, { childList: true, subtree: true });
yerlestir();
