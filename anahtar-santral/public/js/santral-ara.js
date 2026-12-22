// Müşteri kartına "Ara" düğmesi ekler: tıklayınca kişinin kendi dahilisi çalar, açınca müşteri aranır.
// Kart sayfasının dosyasına dokunmaz; kart ekrana gelince düğmeyi kendisi yerleştirir. Santral bağlı
// değilse ya da müşterinin telefonu yoksa düğme hiç görünmez.
import { api } from './cekirdek.js';
import { bildir, telefonHazir, telefonlaAra } from './santral-telefon.js';

const TELEFON = '<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';

// Santralin durumu (bağlı mı, bu kişinin dahilisi var mı): birkaç dakikada bir tazelenir.
let durum = null, durumZamani = 0, soruluyor = null;
async function santral() {
  if (durum && Date.now() - durumZamani < 3 * 60e3) return durum;
  soruluyor = soruluyor || api('/santral', { sessiz: true }).then(d => { durum = d; durumZamani = Date.now(); return d; }).catch(() => null).finally(() => { soruluyor = null; });
  return soruluyor;
}

const leadId = () => (location.pathname.match(/\/leads\/([^/]+)\/?$/) || [])[1];

async function yerlestir() {
  const aksiyon = document.querySelector('.kk-hero-aksiyon');
  if (!aksiyon || aksiyon.querySelector('[data-santral-ara]')) return;
  const id = leadId();
  if (!id || id === 'new' || !document.querySelector('.kk-hero-tel a[href^="tel:"]')) return;
  const d = await santral();
  if (!d || !d.hazir) return;
  // beklerken kart değişmiş ya da düğme eklenmiş olabilir
  const guncel = document.querySelector('.kk-hero-aksiyon');
  if (!guncel || guncel.querySelector('[data-santral-ara]') || leadId() !== id) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'kk-hero-ikincil sn-ara'; b.dataset.santralAra = id;
  const ipucu = () => telefonHazir() ? 'Bu sekmeden, kulaklıkla aranır' : d.benim ? `Dahiliniz (${d.benim.ext}) çalar, açınca müşteri aranır` : 'Size tanımlı bir dahili yok';
  b.title = ipucu(); b.addEventListener('pointerenter', () => { b.title = ipucu(); });
  b.innerHTML = TELEFON + ' <span>Ara</span>';
  const birincil = guncel.querySelector('.kk-hero-birincil');
  if (birincil) birincil.after(b); else guncel.prepend(b);
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-santral-ara]'); if (!b || b.disabled) return;
  e.preventDefault(); e.stopPropagation();
  // Tarayıcı telefonu hazırsa arama bu sekmeden yapılır; değilse santral dahiliyi (masa telefonu, yönlendirme) çaldırır.
  if (telefonHazir()) {
    const tel = (document.querySelector('.kk-hero-tel a[href^="tel:"]')?.getAttribute('href') || '').replace(/^tel:/, '');
    if (tel) { telefonlaAra(tel, b.dataset.santralAra); return; }
  }
  const yazi = b.querySelector('span'), eski = yazi.textContent;
  b.disabled = true; yazi.textContent = 'Aranıyor…';
  try {
    const r = await api('/santral/ara', { method: 'POST', body: { lead_id: b.dataset.santralAra } });
    bildir(r.mesaj || 'Dahiliniz çalıyor; açınca müşteri aranır.', 'iyi');
  } catch (err) {
    bildir(err.message || 'Arama başlatılamadı.', 'kotu');
  } finally {
    // art arda tıklamayla ikinci arama başlamasın
    setTimeout(() => { b.disabled = false; yazi.textContent = eski; }, 4000);
  }
}, true);

// Kart her çizildiğinde (sekme değişimi, yenileme) düğme yeniden yerleştirilir.
let bekleyen = 0;
new MutationObserver(() => { if (!bekleyen) bekleyen = requestAnimationFrame(() => { bekleyen = 0; yerlestir(); }); })
  .observe(document.body, { childList: true, subtree: true });
yerlestir();
