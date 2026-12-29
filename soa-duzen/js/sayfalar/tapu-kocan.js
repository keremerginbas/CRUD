// Tapu / koçan (/tapu-kocan): bütün satışların tapu ve koçan görselleri; eksikler süzülür, görseller buradan yüklenir.
import { html, api, durum } from '../cekirdek.js';
import { satisHtml, bagla, projeAd } from '../teklif-akis.js';
import { stilBekle } from '../pano-ortak.js';

let S = null; const BOY = 24, k = s => String(s || '').toLocaleLowerCase('tr');
const SUZ = [['eksik', 'Yüklenmemiş', s => !s.tapu.length], ['var', 'Yüklenen', s => s.tapu.length], ['tumu', 'Tümü', () => true]];
function liste() {
  const l = S.items.filter(s => (!S.proje || s.proje === S.proje) && (!S.ara || k(`${s.musteri} ${s.daire} ${projeAd(s.proje)}`).includes(k(S.ara)))), g = l.filter(SUZ.find(x => x[0] === S.suz)[2]);
  return html`<div class="dz-sek" role="tablist">${SUZ.map(([a, ad, f]) => html`<button type="button" role="tab" aria-selected="${a === S.suz}" data-suz="${a}">${ad} (${l.filter(f).length})</button>`)}</div>
    ${g.length ? html`<div class="dz-tapular">${g.slice(0, S.n).map(s => html`<div><a class="dz-tapu-kim" href="/leads/${s.lead_id}?sekme=teklifler">${s.musteri}</a>${satisHtml(s, S.yonetici, { yalnizTapu: true })}</div>`)}</div>${g.length > S.n ? html`<button type="button" class="dugme" data-fazla>Daha fazla göster (${g.length - S.n})</button>` : ''}` : html`<div class="dz-bos"><b>${S.ara || S.proje ? 'Aramaya uyan satış yok.' : S.suz === 'eksik' ? 'Tapusu ya da koçanı eksik satış yok.' : 'Bu bölümde satış yok.'}</b></div>`}`;
}
export default {
  baslik: 'Tapu / koçan',
  async ciz() {
    await stilBekle('musteri-karti', 'soa-duzen'); const r = await api('/tapu-kocan'); S = { ...r, suz: 'eksik', ara: '', proje: '', n: BOY };
    return html`<div class="dz-tapu"><header><h1>Tapu / koçan</h1><p>Satışların tapu ve koçan görselleri. Fotoğrafı sürükleyin ya da tıklayıp seçin; telefondan doğrudan çekebilirsiniz. Yüklenen görsel müşteri kartında ve envanterdeki dairede de görünür.</p></header>
      <div class="dz-ust"><input type="search" class="alan" placeholder="Müşteri ya da daire ara" aria-label="Ara"><select class="alan" aria-label="Proje"><option value="">Tüm projeler</option>${durum.projeler.map(p => html`<option value="${p.id}">${p.name}</option>`)}</select></div><div data-tk>${liste()}</div></div>`;
  },
  sonra(kok) {
    const e = kok.querySelector('.dz-tapu'), ciz = () => { if (e.isConnected) e.querySelector('[data-tk]').innerHTML = String(liste()); };
    // Yükleyince satış "Yüklenmemiş" listesinden hemen kaybolmaz: aynı daireye görsel eklemeye devam edilebilir
    const yerinde = s => { S.items = S.items.map(x => (x.id === s.id ? s : x)); const y = e.querySelector(`[data-satis="${CSS.escape(s.id)}"]`); if (y) y.outerHTML = String(satisHtml(s, S.yonetici, { yalnizTapu: true })); };
    bagla(e, { satislar: () => S.items, satisDegisti: yerinde, tazele: async () => { S.items = (await api('/tapu-kocan')).items; ciz(); } });
    e.addEventListener('input', x => { if (x.target.type === 'search') { S.ara = x.target.value; S.n = BOY; ciz(); } }); e.addEventListener('change', x => { if (x.target.matches('.dz-ust select')) { S.proje = x.target.value; S.n = BOY; ciz(); } });
    e.addEventListener('click', x => { const s = x.target.closest('[data-suz]'); if (s) { S.suz = s.dataset.suz; S.n = BOY; ciz(); } if (x.target.closest('[data-fazla]')) { S.n += BOY; ciz(); } });
  },
};
