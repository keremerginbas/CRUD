// SOA CRM giriş ekranı: SOA projeleri ve logonun ışınlarıyla değişen sahne.
// WebGL, video ve kütüphane kullanmaz. Giriş formunun alan adlarına ve oturum açma koduna dokunmaz:
// form ekrana gelince sahneyi kurar, form gidince her şeyi bırakır.
import { BASE } from './cekirdek.js';

/* Projeler: görsel eklemek veya çıkarmak için bu listeyi değiştirin. "en" dosyası bulunan genişliklerdir. */
const PROJELER = [
  { ad: 'Air Life', yer: 'Lefkoşa, Kıbrıs', dosya: 'airlife', en: [1280, 1920] },
  { ad: 'Parion Biga', yer: 'Biga, Çanakkale', dosya: 'parion', en: [1280, 1920, 2560] },
  { ad: 'Milas Suites', yer: 'Milas, Muğla', dosya: 'milas', en: [1280, 1920] },
];
const SURE = 9000;      // bir projenin ekranda kalma süresi, ms
const KAPANMA = 1200;   // ışınların ekranı kaplaması, ms

const yol = (p, ek) => `${BASE}/img/giris/${p.dosya}-${ek}.png`; // içerik webp; sunucu yalnız .png uzantısını doğru türle verip önbelleğe aldırıyor
const azHareket = matchMedia('(prefers-reduced-motion: reduce)');

const ISKELET = `<div class="gs-foto" aria-hidden="true"></div><div class="gs-golge"></div>
<svg class="gs-isin" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
<path style="--i:0" fill="#4a4a4a" d="M100 0H-20V24Z"/><path style="--i:1" fill="#1c443b" d="M100 0-20 26V70Z"/>
<path style="--i:2" fill="#8f1735" d="M100 0-20 72V130H-8Z"/><path style="--i:3" fill="#09476d" d="M100 0-5 130H58Z"/>
<path style="--i:4" fill="#4a4a4a" d="M100 0 60 130H101Z"/></svg>
<div class="gs-marka"><img src="${BASE}/img/marka/logo-acik.png" alt="SOA Holding"></div>
<p class="gs-ad"><b></b><span></span></p>
<div class="gs-serit"><button type="button" class="gs-sonraki"><img alt="" width="68" height="60"><span><small>Sıradaki</small><b></b></span></button>
<button type="button" class="gs-dur" aria-label="Hareketi durdur"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path class="dur" d="M8 6v12M16 6v12"/><path class="oynat" d="M8 5.5v13l10-6.5z"/></svg></button></div>`;

function kur(giris) {
  const form = giris.querySelector('#giris-form'), sifre = form.querySelector('[name=password]'), gonder = form.querySelector('[type=submit]');
  const ac = new AbortController();
  const t = document.createElement('template'); t.innerHTML = ISKELET;
  giris.prepend(t.content); giris.classList.add('soa');
  const $ = s => giris.querySelector(s), bekle = ms => new Promise(r => setTimeout(r, ms));
  const foto = $('.gs-foto'), isin = $('.gs-isin'), ad = $('.gs-ad');

  /* form: karşılama ve şifreyi göster */
  const saat = new Date().getHours();
  form.querySelector('h1').textContent = saat >= 5 && saat < 11 ? 'Günaydın' : saat >= 11 && saat < 18 ? 'İyi günler' : 'İyi akşamlar';
  form.querySelector('.soluk').textContent = 'SOA CRM’e giriş yapın';
  form.querySelector('[name=email]').setAttribute('aria-label', 'Giriş adı veya e-posta');
  sifre.setAttribute('aria-label', 'Şifre');
  form.querySelector('.hata').setAttribute('role', 'alert');
  const kap = document.createElement('span'), goster = document.createElement('button');
  kap.className = 'gs-sifre'; goster.type = 'button'; goster.className = 'gs-goster'; goster.textContent = 'Göster';
  sifre.before(kap); kap.append(sifre, goster);
  const sifreAcik = v => { sifre.type = v ? 'text' : 'password'; goster.textContent = v ? 'Gizle' : 'Göster'; };
  goster.addEventListener('click', () => { sifreAcik(sifre.type === 'password'); sifre.focus(); });
  form.addEventListener('submit', () => sifreAcik(false));

  /* sahne */
  let simdi = -1, mesgul = false, durdu = false, giriliyor = false, sayac = 0;
  const hazir = new Map();
  function yukle(i) {                       // görsel inip çözülmeden ekrana gelmez
    if (hazir.has(i)) return hazir.get(i);
    const p = PROJELER[i], g = new Image();
    g.alt = ''; g.decoding = 'async'; g.sizes = 'max(100vw, 178vh)';
    g.srcset = p.en.map(e => `${yol(p, e)} ${e}w`).join(', ');
    const s = g.decode().then(() => g).catch(() => { hazir.delete(i); return null; });
    hazir.set(i, s); return s;
  }
  const sonraki = () => (simdi + 1) % PROJELER.length;
  function yaz(i) {
    ad.firstElementChild.textContent = PROJELER[i].ad; ad.lastElementChild.textContent = PROJELER[i].yer;
    const n = PROJELER[(i + 1) % PROJELER.length];
    $('.gs-sonraki b').textContent = n.ad; $('.gs-sonraki img').src = yol(n, 'kucuk');
  }
  function goruntule(i, g) {
    foto.querySelectorAll('.acik').forEach(e => { e.classList.remove('acik'); setTimeout(() => { if (!e.classList.contains('acik')) e.remove(); }, 300); });
    foto.append(g); void g.offsetWidth; g.classList.add('acik');
    simdi = i; yaz(i);
  }
  async function kapat() { isin.classList.add('acik'); void isin.getBoundingClientRect(); isin.classList.add('kapali'); await bekle(KAPANMA); }
  async function ac_() { isin.classList.remove('kapali'); await bekle(KAPANMA); if (!isin.classList.contains('kapali')) isin.classList.remove('acik'); }
  async function gec() {
    if (mesgul || giriliyor) return;
    mesgul = true; clearTimeout(sayac);
    const i = sonraki(), g = await yukle(i);
    if (g && !giriliyor && !ac.signal.aborted) {
      if (azHareket.matches) goruntule(i, g);
      else {
        ad.classList.add('degisiyor'); await kapat();
        goruntule(i, g); await bekle(260); ad.classList.remove('degisiyor');
        if (!giriliyor) await ac_();
      }
      yukle(sonraki());
    }
    mesgul = false; planla();
  }
  /* Kendiliğinden geçiş: kullanıcı yazarken, sekme arkadayken veya durdurulmuşken beklenir */
  function planla() {
    clearTimeout(sayac);
    if (durdu || azHareket.matches || ac.signal.aborted) return;
    sayac = setTimeout(() => (document.hidden || form.contains(document.activeElement) || giriliyor ? planla() : gec()), SURE);
  }
  $('.gs-sonraki').addEventListener('click', gec);
  $('.gs-dur').addEventListener('click', e => {
    durdu = !durdu; giris.classList.toggle('durdu', durdu);
    e.currentTarget.setAttribute('aria-label', durdu ? 'Hareketi başlat' : 'Hareketi durdur'); planla();
  });

  /* Giriş denenirken (düğme kapalıyken) ışınlar ekranı kaplar, hata dönerse açılır */
  const izle = new MutationObserver(() => {
    if (gonder.disabled === giriliyor) return;
    giriliyor = gonder.disabled; gonder.textContent = giriliyor ? 'Giriş yapılıyor' : 'Giriş yap';
    if (azHareket.matches) return;
    if (giriliyor) { ad.classList.add('degisiyor'); kapat(); } else { ad.classList.remove('degisiyor'); ac_(); }
  });
  izle.observe(gonder, { attributes: true, attributeFilter: ['disabled'] });

  yaz(0);
  (async () => {
    for (let i = 0; i < PROJELER.length && !ac.signal.aborted; i++) {
      const g = await yukle(i);
      if (g && !ac.signal.aborted) { g.classList.add('ilk'); goruntule(i, g); break; }
    }
    if (ac.signal.aborted) return;
    setTimeout(() => { if (!ac.signal.aborted) yukle(sonraki()); }, 2500);
    planla();
  })();
  return () => { ac.abort(); clearTimeout(sayac); izle.disconnect(); };
}

let acik = null;
function bak() {
  const giris = document.getElementById('giris-form')?.closest('.giris') || null;
  if (acik && acik.giris !== giris) { acik.birak(); acik = null; }
  if (!giris || acik) return;
  acik = { giris, birak() {} };
  const basla = () => { if (acik?.giris === giris && giris.isConnected && !giris.classList.contains('soa')) acik.birak = kur(giris); };
  let l = document.querySelector('link[data-stil="giris-arka"]');
  if (l) return basla();
  l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + '/css/giris-arka.css'; l.dataset.stil = 'giris-arka';
  l.onload = basla; document.head.append(l);
}
let bekleyen = 0;
new MutationObserver(() => { if (!bekleyen) bekleyen = requestAnimationFrame(() => { bekleyen = 0; bak(); }); }).observe(document.body, { childList: true, subtree: true });
bak();
