// Santral sayfasını uygulamanın menüsünden bağımsız, tek başına açar: <adres>/santral.html
// Uygulamanın kendi dosyaları (menü, yönlendirme) yeniden yüklense de bu sayfa çalışmaya devam eder.
import { html, api, durum, BASE } from './cekirdek.js';
import sayfa from './sayfalar/santral.js';

(async () => {
  const kok = document.getElementById('icerik');
  try { durum.kullanici = (await api('/auth/me', { sessiz: true })).user; }
  catch { location.href = BASE + '/giris'; return; }
  try { durum.kullanicilar = (await api('/users', { sorgu: { limit: 500 } })).items; } catch { /* liste boş kalır */ }
  try { kok.innerHTML = String(await sayfa.ciz({})); sayfa.sonra(kok, {}); }
  catch (e) { kok.innerHTML = String(html`<div class="bos">Sayfa açılamadı: ${e.message}</div>`); }
})();
