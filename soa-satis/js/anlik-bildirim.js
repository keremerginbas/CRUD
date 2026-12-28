// Anlık bildirim penceresi: yeni müşteri, yaklaşan randevu, onay ve diğer bildirimler geldiği an ekranın sağ üstünde açılır.
// Sekme arkadaysa (izin verildiyse) masaüstü bildirimi çıkar. Bütün sayfalarda çalışır.
import { html, api, durum, git, BASE } from './cekirdek.js';

const ARALIK = 8000, EN_COK = 4, gorulen = new Set(); let kim = null, son = '', mesgul = false;
const kutu = () => { let k = document.querySelector('.an-kutu'); if (!k) { k = document.createElement('div'); k.className = 'an-kutu'; k.setAttribute('role', 'status'); k.setAttribute('aria-live', 'polite'); document.body.append(k); } return k; };
const okundu = id => api(`/notifications/${id}/read`, { method: 'POST', sessiz: true }).catch(() => {});
const ac = n => { okundu(n.id); if (n.yol) git(n.yol); };
function goster(n) {
  const k = kutu(), d = document.createElement('div'), kalici = /^Randevunuz /.test(n.baslik); d.className = 'an-pencere' + (kalici ? ' onemli' : '');
  d.innerHTML = String(html`<div class="an-ust"><b>${n.baslik}</b><button type="button" class="an-kapat" aria-label="Kapat">×</button></div><p>${n.govde}</p>${n.yol ? html`<button type="button" class="an-ac">Aç</button>` : ''}`);
  const kapat = () => d.remove(); d.querySelector('.an-kapat').onclick = kapat; const b = d.querySelector('.an-ac'); if (b) b.onclick = () => { kapat(); ac(n); };
  k.prepend(d); while (k.childElementCount > EN_COK) k.lastElementChild.remove();
  // Randevu hatırlatması kapatılana kadar (en çok 10 dk) kalır; diğerleri 15 sn sonra kaybolur, fare üzerindeyken bekler
  let t = setTimeout(kapat, kalici ? 600e3 : 15e3); d.onmouseenter = () => clearTimeout(t); d.onmouseleave = () => { t = setTimeout(kapat, kalici ? 600e3 : 6e3); };
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') try { const m = new Notification(n.baslik, { body: n.govde, tag: 'soa-' + n.id, icon: BASE + '/img/marka/simge.png', requireInteraction: kalici }); m.onclick = () => { window.focus(); m.close(); kapat(); ac(n); }; } catch { /* desteklenmiyor */ }
}
async function yokla() {
  const u = durum.kullanici?.id || null; if (u !== kim) { kim = u; son = ''; gorulen.clear(); document.querySelector('.an-kutu')?.remove(); } if (!u || mesgul) return;
  mesgul = true;
  try {
    const r = await api('/anlik', { sorgu: { son }, sessiz: true }); if (kim !== durum.kullanici?.id) return; const yeni = r.items.filter(n => !gorulen.has(n.id)); son = r.simdi; yeni.forEach(n => { gorulen.add(n.id); goster(n); });
    if (yeni.length) import('./kabuk-zil.js').then(z => z.zilYokla?.()).catch(() => {}); // zil sayısı ve sesi de hemen güncellenir
  } catch { /* ağ hatası: sonraki yoklamada */ } finally { mesgul = false; }
}
setInterval(yokla, ARALIK); setTimeout(yokla, 1500); document.addEventListener('visibilitychange', () => { if (!document.hidden) yokla(); });

// ---------- zil paneli ----------
// Satırlar konusuna göre simge alır; "Tümünü gör" ayrıntılı Bildirimler sayfasına gider. Panel uygulamanındır, yalnız görünümü tamamlanır.
const YOL = { randevu: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>', musteri: '<circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>', odeme: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>', onay: '<path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/>', rapor: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', diger: '<path d="M3 12h4l3-8 4 16 3-8h4"/>' };
const konu = b => /randevu/i.test(b) ? 'randevu' : /özet|rapor|karne/i.test(b) ? 'rapor' : /onay|talep|rezervasyon/i.test(b) ? 'onay' : /ödeme|gecik|vade|dekont/i.test(b) ? 'odeme' : /müşteri|aran|dağıt/i.test(b) ? 'musteri' : 'diger';
function zilSusle() {
  for (const i of document.querySelectorAll('.zp .zp-satir .bd-ikon:not([data-konu])')) { const k = konu(i.closest('.zp-satir').querySelector('b')?.textContent || ''); i.dataset.konu = k; i.innerHTML = `<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${YOL[k]}</svg>`; }
  const a = document.querySelector('.zp .zp-alt a[href="/notifications"]'); if (a) { a.setAttribute('href', '/bildirimler'); a.textContent = 'Tüm bildirimleri görüntüle'; }
}
let sira = 0; new MutationObserver(() => { if (!sira && document.querySelector('.zp')) sira = requestAnimationFrame(() => { sira = 0; zilSusle(); }); }).observe(document.body, { childList: true, subtree: true });
