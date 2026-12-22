// SOA CRM giriş ekranı: iç içe geçen fotoğraflarda yavaşça ilerleyen arka plan.
// Her fotoğrafın tam ortası (yarı boyda) bir sonraki fotoğraftır; bu yüzden geçişte kesinti görünmez.
// Giriş formuna ve uygulamanın dosyalarına dokunmaz: form ekrana gelince arka planı yerleştirir, gidince kaldırır.
import { BASE } from './cekirdek.js';

const SAYI = 9;              // img/giris/1..9
const TUR = 150;             // bir uçtan diğerine saniye (sonra aynı yoldan geri döner)
const BASLANGIC = 0.16;      // hareketin içinden başla ki ilk anda duruyor görünmesin
const adres = (i, boy) => `${BASE}/img/giris/${i + 1}-${boy}.png`;
const oku = () => { try { return localStorage.getItem('soa_giris_dur') === '1'; } catch { return false; } };
const yaz = v => { try { localStorage.setItem('soa_giris_dur', v ? '1' : '0'); } catch { /* gizli pencere */ } };

let acik = null;

function kur(giris) {
  const sabit = matchMedia('(max-width: 820px), (prefers-reduced-motion: reduce)').matches;
  const arka = document.createElement('div');
  arka.className = 'gk-arka'; arka.setAttribute('aria-hidden', 'true');
  const o = { giris, arka, bitti: false };
  acik = o;
  const boy = !sabit && innerWidth * Math.min(devicePixelRatio || 1, 2) > 1100 ? 2048 : 1024;
  const goster = () => { if (o.bitti) return false; giris.classList.add('gk'); giris.prepend(arka); requestAnimationFrame(() => arka.classList.add('hazir')); return true; };

  if (sabit) { // telefon ve "hareketi azalt" tercihi: tek sabit fotoğraf
    const im = new Image(); im.className = 'gk-sabit'; im.alt = ''; im.src = adres(3, boy);
    im.decode().then(() => { arka.append(im); goster(); }).catch(() => {});
    return;
  }

  const kat = Array.from({ length: SAYI }, () => null); // { el, hazir }
  const iste = i => {
    if (i < 0 || i >= SAYI || kat[i]) return kat[i] ? kat[i].soz : Promise.resolve();
    const el = new Image(); el.alt = ''; el.draggable = false; el.src = adres(i, boy);
    const k = kat[i] = { el, hazir: false };
    k.soz = el.decode().then(() => { if (!o.bitti) { k.hazir = true; el.style.zIndex = i; el.style.visibility = 'hidden'; arka.append(el); } });
    k.soz.catch(() => { setTimeout(() => { if (kat[i] === k) kat[i] = null; }, 5000); });
    return k.soz;
  };

  let faz = BASLANGIC, once = 0, duruyor = oku();
  const konum = f => (SAYI - 1.001) * (1 - Math.cos(Math.PI * f)) / 2;
  const ciz = () => {
    const T = konum(faz), k = Math.floor(T);
    for (let i = 0; i < SAYI; i++) {
      const x = kat[i]; if (!x || !x.hazir) continue;
      const gorunur = i >= k && i <= k + 2;
      x.el.style.visibility = gorunur ? 'visible' : 'hidden';
      if (!gorunur) continue;
      x.el.classList.toggle('kenar', i !== k); // üstteki fotoğrafların kenarı yumuşar, en alttaki tam kaplar
      x.el.style.transform = `translate(-50%, -50%) scale(${2 ** (T - i)})`;
    }
  };
  const kare = t => {
    if (o.bitti) return;
    requestAnimationFrame(kare);
    const dt = Math.min((t - once) / 1000, 0.1); once = t;
    if (duruyor) return;
    const yeni = (faz + dt / TUR) % 2, k = Math.floor(konum(yeni));
    for (let i = k - 1; i <= k + 2; i++) iste(i);
    // Sıradaki fotoğraf inmediyse bekle; yarım görüntü gösterme.
    if (![k, Math.min(k + 1, SAYI - 1)].every(i => kat[i] && kat[i].hazir)) return;
    faz = yeni; ciz();
  };
  const ilk = Math.floor(konum(faz));
  Promise.all([iste(ilk), iste(ilk + 1)]).then(() => {
    if (!goster()) return;
    ciz();
    const d = document.createElement('button');
    d.type = 'button'; d.className = 'gk-dur';
    const yazi = () => { d.textContent = duruyor ? 'Hareketi başlat' : 'Hareketi durdur'; };
    d.addEventListener('click', () => { duruyor = !duruyor; yaz(duruyor); yazi(); });
    yazi(); giris.append(d);
    once = performance.now(); requestAnimationFrame(kare);
  }).catch(() => {}); // fotoğraflar yoksa giriş ekranı eski sade haliyle kalır
}

function bak() {
  const giris = document.getElementById('giris-form')?.closest('.giris');
  if (acik && acik.giris !== giris) { acik.bitti = true; acik.arka.remove(); acik = null; }
  if (giris && !acik) {
    if (!document.querySelector('link[data-stil="giris-arka"]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + '/css/giris-arka.css'; l.dataset.stil = 'giris-arka'; document.head.append(l);
    }
    kur(giris);
  }
}
let bekleyen = 0;
new MutationObserver(() => { if (!bekleyen) bekleyen = requestAnimationFrame(() => { bekleyen = 0; bak(); }); }).observe(document.body, { childList: true, subtree: true });
bak();
