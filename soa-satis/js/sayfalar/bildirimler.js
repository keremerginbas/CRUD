// Bildirimler: zil simgesindeki bildirimlerin tam ekran listesi. Raporlar, onaylar ve uyarılar ayrı sekmelerde; günlük özet burada tam metniyle okunur.
import { html, api, durum } from '../cekirdek.js';
import { bildir } from '../satis-dosya.js';

let L = [], sekme = 'tumu', ara = '';
const TUR = [['tumu', 'Tümü', () => true], ['okunmamis', 'Okunmamış', b => !b.is_read], ['rapor', 'Raporlar', b => /özet|rapor|karne/i.test(b.title)], ['onay', 'Onaylar', b => /onay|talep|rezervasyon/i.test(b.title)], ['odeme', 'Ödemeler', b => /ödeme|gecik|vade|dekont/i.test(b.title)], ['musteri', 'Müşteri ve arama', b => /müşteri|aran|dağıt|randevu|görev|izin/i.test(b.title)]];
const an = t => new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), k = v => String(v || '').toLocaleLowerCase('tr');
// Yalnız giriş yapan kişinin bildirimleri (sunucu süzmüyorsa burada süzülür)
const al = async () => { const ben = durum.kullanici?.id, r = await api('/notifications', { sorgu: { limit: 300, sort_by: 'created_at', sort_dir: 'desc', user_id: ben } }); L = (Array.isArray(r) ? r : r?.items || []).filter(b => !b.user_id || b.user_id === ben).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))); };
function icerik() {
  const f = TUR.find(t => t[0] === sekme)[2], l = L.filter(f).filter(b => !ara || k(b.title + ' ' + b.body).includes(k(ara)));
  return html`<div class="sts-arac"><nav class="sts-sekmeler" aria-label="Bildirim türü">${TUR.map(([s, ad, fn]) => html`<button type="button" data-bl-s="${s}" aria-pressed="${sekme === s}">${ad} <em>${L.filter(fn).length}</em></button>`)}</nav><input class="alan" type="search" placeholder="Bildirimlerde ara" value="${ara}" aria-label="Bildirimlerde ara"></div>
    ${l.length ? html`<ul class="bl-liste">${l.map(b => html`<li class="sts-kart ${b.is_read ? '' : 'yeni'}"><div class="bl-ust"><b>${b.title}</b><time>${an(b.created_at)}</time></div><p>${b.body}</p>${b.link_path ? html`<a class="dugme ikincil kucuk" href="${b.link_path}">Aç</a>` : ''}</li>`)}</ul>` : html`<div class="sts-kart sts-bosluk"><b>${ara ? 'Aramanıza uyan bildirim yok' : 'Bu bölümde bildirim yok'}</b><p>Günlük özet, onay bekleyen işler, geciken ödemeler ve aranmayan müşteri uyarıları burada toplanır.</p></div>`}`;
}
export default {
  baslik: 'Bildirimler',
  async ciz() { sekme = 'tumu'; ara = ''; await al(); return html`<div class="sts sts-sayfa"><header class="sts-sayfa-bas"><div><h1>Bildirimler</h1><p>Raporlar, onaylar ve uyarılar tek ekranda. Son 300 bildirim gösterilir.</p></div><span class="sts-dg">${'Notification' in window && Notification.permission === 'default' ? html`<button type="button" class="dugme birincil" data-bl="izin">Masaüstü bildirimlerini aç</button>` : ''}<button type="button" class="dugme ikincil" data-bl="yenile">Yenile</button><button type="button" class="dugme ikincil" data-bl="okundu">Hepsini okundu say</button></span></header><div data-ic>${icerik()}</div></div>`; },
  sonra(kok) {
    const ic = kok.querySelector('[data-ic]'), ciz = () => { ic.innerHTML = String(icerik()); };
    ic.addEventListener('input', e => { if (e.target.type !== 'search') return; ara = e.target.value; const p = e.target.selectionStart; ciz(); const g = ic.querySelector('[type=search]'); g.focus(); g.setSelectionRange(p, p); });
    kok.addEventListener('click', async e => {
      const s = e.target.closest('[data-bl-s]'), b = e.target.closest('[data-bl]'); if (s) { sekme = s.dataset.blS; return ciz(); } if (!b) return;
      if (b.dataset.bl === 'izin') { const i = await Notification.requestPermission(); if (i !== 'default') b.remove(); bildir(i === 'granted' ? 'Masaüstü bildirimleri açıldı. CRM arka plandayken de haber gelir.' : 'İzin verilmedi. Adres çubuğundaki kilit simgesinden açabilirsiniz.', i !== 'granted'); return; }
      try { if (b.dataset.bl === 'okundu') { await api('/notifications/read-all', { method: 'POST' }); bildir('Bildirimler okundu sayıldı.'); } await al(); ciz(); } catch (x) { bildir(x.message, true); }
    });
  },
};
