// Eski görevler (/eski-gorevler): uzun süredir gecikmiş görevleri topluca kapatır, istenirse geri açar. Yalnız yönetici.
import { html, api, durum, tarih, sayi } from '../cekirdek.js';
import { bildir, stilBekle } from '../pano-ortak.js';
import { modal } from '../bilesen.js';

let S = null;
const yukle = async () => { S.r = await api('/eski-gorev', { sorgu: { gun: S.gun, kisi: S.kisi, sicak: S.sicak ? 1 : 0, offset: S.sayfa * 50 } }); if (S.sayfa && !S.r.items.length) { S.sayfa = 0; return yukle(); } };
const kosulYaz = (k, r) => `${k.gun} günden eski${k.kisi ? ', ' + (r.kisiler.find(x => x.id === k.kisi)?.ad || 'tek sorumlu') : ''}${k.sicak ? ', “Sıcak” yazanlar hariç' : ''}`;
const govde = () => { const r = S.r; return html`<div class="dz-ozetler"><div><b>${sayi(r.toplam)}</b><span>görev kapanacak</span></div><div><b>${sayi(r.musteri)}</b><span>müşteriye ait</span></div><div><b>${sayi(r.geciken - r.toplam)}</b><span>gecikmiş görev açık kalacak</span></div></div>
  <form class="dz-eg-suz"><label>Ne kadar gecikmiş<select name="gun">${r.gunler.map(g => html`<option value="${g.gun}" ${g.gun === r.gun ? 'selected' : ''}>${g.gun} günden eski (${sayi(g.n)})</option>`)}</select></label>
    <label>Sorumlu kişi<select name="kisi"><option value="">Herkes</option>${r.kisiler.map(k => html`<option value="${k.id}" ${k.id === S.kisi ? 'selected' : ''}>${k.ad} (${sayi(k.n)})</option>`)}</select></label>
    <label class="dz-eg-kutu"><input type="checkbox" name="sicak" ${S.sicak ? 'checked' : ''}> Başlığında “Sıcak” geçenler açık kalsın${r.sicakta ? ` (${sayi(r.sicakta)})` : ''}</label></form>
  <div class="dz-toplu"><button type="button" class="dugme hero" data-eg="kapat" ${r.toplam ? '' : 'disabled'}>${r.toplam ? `${sayi(r.toplam)} görevi kapat` : 'Kapatılacak görev yok'}</button><span>Müşteriler, notlar ve geçmiş silinmez. Kapattıktan sonra geri açabilirsiniz.</span></div>
  ${r.items.length ? html`<div class="dz-eg-tablo"><table><thead><tr><th>Müşteri</th><th>Görev</th><th>Tarihi</th><th>Sorumlu</th></tr></thead><tbody>${r.items.map(x => html`<tr><td><a href="/leads/${x.lead}">${x.musteri}</a></td><td>${x.baslik}</td><td>${tarih(x.t)}</td><td>${x.kim}</td></tr>`)}</tbody></table></div>` : html`<div class="dz-bos"><b>Bu seçime uyan görev yok.</b></div>`}
  ${r.toplam > 50 ? html`<div class="dz-sayfa"><button type="button" class="dugme" data-eg="sayfa" data-y="-1" ${S.sayfa ? '' : 'disabled'}>Önceki</button><span>${S.sayfa + 1} / ${Math.ceil(r.toplam / 50)}</span><button type="button" class="dugme" data-eg="sayfa" data-y="1" ${(S.sayfa + 1) * 50 < r.toplam ? '' : 'disabled'}>Sonraki</button></div>` : ''}
  ${r.randevu ? html`<p class="dz-acik">Tarihi geçmiş ${sayi(r.randevu)} randevu burada kapanmaz, çünkü müşterinin gelip gelmediğinin işaretlenmesi gerekir. Satış motorundaki Etkinlikler sekmesinden “Geldi” ya da “Gelmedi”ye basın.</p>` : ''}
  ${r.gecmis.length ? html`<section class="dz-eg-gecmis"><h2>Son kapatmalar</h2><ul>${r.gecmis.map(g => html`<li><span><b>${sayi(g.adet)} görev</b> ${kosulYaz(g.kosul, r)}</span><span>${tarih(g.zaman)}, ${g.kim}</span>${g.geri ? html`<em>Geri açıldı</em>` : html`<button type="button" class="dugme" data-eg="geri" data-id="${g.id}" data-n="${g.adet}">Geri aç</button>`}</li>`)}</ul></section>` : ''}`; };

function onay(baslik, metin, dugme, yap) {
  const m = modal(baslik, html`<p>${metin}</p><p role="alert" class="dz-eg-hata"></p>`, { genislik: 460, altCubuk: html`<button type="button" class="dugme" data-hayir>Vazgeç</button><button type="button" class="dugme hero" data-evet>${dugme}</button>` });
  m.kok.querySelector('[data-hayir]').addEventListener('click', () => m.kapat());
  m.kok.querySelector('[data-evet]').addEventListener('click', async e => { e.target.disabled = true; try { await yap(); m.kapat(); } catch (x) { m.kok.querySelector('[role=alert]').textContent = x.message; } });
}
export default {
  baslik: 'Eski görevler',
  async ciz() {
    await stilBekle('soa-duzen'); if (!['OWNER', 'ADMIN'].includes(durum.kullanici.role)) return html`<div class="dz-mu"><h1>Eski görevler</h1><p>Bu sayfayı yalnız yönetici görebilir.</p></div>`;
    S = { gun: 30, kisi: '', sicak: true, sayfa: 0, r: null }; await yukle();
    return html`<div class="dz-mu"><header><h1>Eski görevler</h1><p>Uzun süredir gecikmiş görevleri topluca kapatın; panoda yalnız gerçekten yapılacak işler kalsın.</p></header><div data-eg-govde>${govde()}</div></div>`;
  },
  sonra(kok) {
    const yer = kok.querySelector('[data-eg-govde]'); if (!yer) return;
    const ciz = async () => { try { await yukle(); if (yer.isConnected) yer.innerHTML = String(govde()); } catch (x) { bildir(x.message, { kotu: true }); } };
    yer.addEventListener('change', async e => { const f = e.target.closest('form'); if (!f) return; const ad = e.target.name; S.gun = Number(f.gun.value); S.kisi = f.kisi.value; S.sicak = f.sicak.checked; S.sayfa = 0; await ciz(); yer.querySelector(`[name=${ad}]`)?.focus(); });
    yer.addEventListener('submit', e => e.preventDefault());
    yer.addEventListener('click', async e => {
      const b = e.target.closest('[data-eg]'); if (!b) return; const r = S.r;
      if (b.dataset.eg === 'sayfa') { S.sayfa += Number(b.dataset.y); await ciz(); return scrollTo(0, 0); }
      if (b.dataset.eg === 'kapat') return onay(`${sayi(r.toplam)} görev kapatılsın mı?`, `${sayi(r.musteri)} müşterinin görevleri kapanacak: ${kosulYaz({ gun: S.gun, kisi: S.kisi, sicak: S.sicak }, r)}. Başka açık işi olmayan müşterilerin kartında “Sıradaki adım yok” yazar.`, `${sayi(r.toplam)} görevi kapat`, async () => {
        try { const y = await api('/eski-gorev/kapat', { method: 'POST', body: { gun: S.gun, kisi: S.kisi, sicak: S.sicak, beklenen: r.toplam } }); bildir(`${sayi(y.adet)} görev kapatıldı.`); } finally { await ciz(); } });
      onay('Görevler yeniden açılsın mı?', `Bu kapatmadaki ${sayi(Number(b.dataset.n))} görev eski tarihleriyle geri gelir.`, 'Geri aç', async () => { const y = await api('/eski-gorev/geri', { method: 'POST', body: { id: b.dataset.id } }); bildir(`${sayi(y.adet)} görev yeniden açıldı.`); S.sayfa = 0; await ciz(); });
    });
  },
};
