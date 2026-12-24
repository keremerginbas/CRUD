// Yönetici raporu: müşteri ve satış performansı, finansal durum, stok. Tarih aralığı seçilir; Excel'e aktarılır ya da yazdırılır.
import { html, api, tarih } from '../cekirdek.js';
import { bildir } from '../satis-dosya.js';
import { para } from '../satis-ozet.js';

let R = null, V = { on: 'bugun', bas: '', son: '' };
const gun = (n = 0) => new Date(Date.now() + 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const ARALIK = { bugun: ['Bugün', () => [gun(), gun()]], dun: ['Dün', () => [gun(-1), gun(-1)]], hafta: ['Son 7 gün', () => [gun(-6), gun()]], ay: ['Bu ay', () => [gun().slice(0, 8) + '01', gun()]], ozel: ['Özel aralık', () => [V.bas || gun(), V.son || gun()]] };
const tutar = m => Object.entries(m || {}).map(([c, v]) => para(v, c)).join(' + ') || para(0, 'TRY');
const kutu = (ad, deger, alt) => html`<div class="sts-oz-k"><dt>${ad}</dt><dd>${deger}</dd>${alt ? html`<small>${alt}</small>` : ''}</div>`;
const liste = (bas, l, sut = ['', 'Adet']) => (l.length ? html`<div class="sts-kart sts-tablo"><table><thead><tr><th>${bas}</th>${sut.slice(1).map(s => html`<th>${s}</th>`)}</tr></thead><tbody>${l.map(x => html`<tr><td>${x.ad}</td><td>${x.n}</td>${x.ciro ? html`<td>${tutar(x.ciro)}</td>` : ''}</tr>`)}</tbody></table></div>` : html`<p class="sts-soluk">Kayıt yok.</p>`);
function icerik() {
  const m = R.musteri, f = R.finans, s = R.stok, tek = R.bas === R.son;
  return html`<p class="sts-soluk">${tek ? tarih(R.bas) : `${tarih(R.bas)} – ${tarih(R.son)}`}. Tahsilat ve müşteri sayıları seçilen aralığa, beklenen tahsilat ve stok bugüne göredir.</p>
    <h2 class="sts-h2">Müşteri ve satış performansı</h2><dl class="sts-oz-g yr">${kutu('Yeni müşteri', m.yeni)}${kutu('Aranan müşteri', m.aranan)}${kutu('Aranmayan yeni müşteri', m.aranmayan)}${kutu('Ulaşılamayan', m.ulasilamayan)}${kutu('Ortalama ilk arama', m.ilkAramaDk == null ? '—' : m.ilkAramaDk + ' dk')}${kutu('Oluşturulan randevu', m.randevuAcilan)}${kutu('Gerçekleşen randevu', m.randevuGerceklesen)}${kutu('Gelmeyen', m.gelmeyen)}${kutu('Rezervasyon', m.rezervasyon)}${kutu('Satış', m.satis)}${kutu('Satış cirosu', tutar(m.ciro))}${kutu('Müşteriden satışa dönüşüm', m.donusum == null ? '—' : '%' + m.donusum.toLocaleString('tr-TR'))}</dl>
    <div class="yr-iki"><section><h3>Kaynağa göre yeni müşteri</h3>${liste('Kaynak', m.kaynak)}</section><section><h3>Projeye göre yeni müşteri</h3>${liste('Proje', m.proje)}</section><section><h3>Danışmana göre dağıtım</h3>${liste('Danışman', m.dagitim)}</section><section><h3>Danışmana göre satış</h3>${liste('Danışman', m.danismanSatis, ['', 'Satış', 'Ciro'])}</section></div>
    <h2 class="sts-h2">Finansal durum</h2><dl class="sts-oz-g yr">${kutu(tek ? 'Günlük tahsilat' : 'Aralıktaki tahsilat', tutar(f.tahsilat))}${kutu('Bu ay toplam tahsilat', tutar(f.ayTahsilat))}${kutu('Bugün tahsil edilmesi gereken', tutar(f.bugunBeklenen))}${kutu('Toplam gecikmiş alacak', tutar(f.gecikmis))}${kutu('Yarın beklenen', tutar(f.yarin))}${kutu('Önümüzdeki 7 gün', tutar(f.yedi))}${kutu('Önümüzdeki 30 gün', tutar(f.otuz))}${kutu('Onay bekleyen satış', f.onaySatis)}${kutu('Onay bekleyen ödeme', f.onayOdeme)}${kutu('İptal ve ret', f.iptal)}</dl>
    <h2 class="sts-h2">Stok durumu</h2><dl class="sts-oz-g yr">${kutu('Toplam bağımsız bölüm', s.toplam)}${kutu('Satılan', s.satilan)}${kutu('Rezervasyonlu', s.rezerve)}${kutu('Satışa açık', s.acik)}${kutu('Kalan stokun liste değeri', tutar(s.listeDegeri))}</dl>
    ${s.projeler.length ? html`<div class="sts-kart sts-tablo"><table><thead><tr><th>Proje</th><th>Toplam</th><th>Satılan</th><th>Rezervasyonlu</th><th>Satışa açık</th><th>Satış yüzdesi</th></tr></thead><tbody>${s.projeler.map(p => html`<tr><td>${p.ad}</td><td>${p.toplam}</td><td>${p.satilan}</td><td>${p.rezerve}</td><td>${p.acik}</td><td>%${p.yuzde.toLocaleString('tr-TR')}</td></tr>`)}</tbody></table></div>` : ''}`;
}
const al = async () => { const [b, s] = ARALIK[V.on][1](); R = await api('/yonetim-raporu', { sorgu: { bas: b, son: s } }); };
function csv() {
  const m = R.musteri, f = R.finans, s = R.stok, h = v => `"${String(v ?? '').replace(/"/g, '""')}"`, t = x => Object.entries(x || {}).map(([c, v]) => `${String(v).replace('.', ',')} ${c}`).join(' + ') || '0';
  const sat = [['SOA CRM yönetici raporu', `${R.bas} / ${R.son}`], [], ['MÜŞTERİ VE SATIŞ'], ['Yeni müşteri', m.yeni], ['Aranan', m.aranan], ['Aranmayan', m.aranmayan], ['Ulaşılamayan', m.ulasilamayan], ['Ortalama ilk arama (dk)', m.ilkAramaDk ?? ''], ['Oluşturulan randevu', m.randevuAcilan], ['Gerçekleşen randevu', m.randevuGerceklesen], ['Gelmeyen', m.gelmeyen], ['Rezervasyon', m.rezervasyon], ['Satış', m.satis], ['Ciro', t(m.ciro)], ['Dönüşüm (%)', m.donusum ?? ''], [],
    ['KAYNAK', 'Adet'], ...m.kaynak.map(x => [x.ad, x.n]), [], ['PROJE', 'Adet'], ...m.proje.map(x => [x.ad, x.n]), [], ['DANIŞMAN', 'Dağıtılan'], ...m.dagitim.map(x => [x.ad, x.n]), [], ['DANIŞMAN', 'Satış', 'Ciro'], ...m.danismanSatis.map(x => [x.ad, x.n, t(x.ciro)]), [],
    ['FİNANS'], ['Tahsilat', t(f.tahsilat)], ['Bu ay tahsilat', t(f.ayTahsilat)], ['Bugün tahsil edilmesi gereken', t(f.bugunBeklenen)], ['Toplam gecikmiş alacak', t(f.gecikmis)], ['Yarın beklenen', t(f.yarin)], ['7 gün', t(f.yedi)], ['30 gün', t(f.otuz)], ['Onay bekleyen satış', f.onaySatis], ['Onay bekleyen ödeme', f.onayOdeme], ['İptal ve ret', f.iptal], [],
    ['STOK', 'Toplam', 'Satılan', 'Rezervasyonlu', 'Satışa açık', 'Satış %'], ...s.projeler.map(p => [p.ad, p.toplam, p.satilan, p.rezerve, p.acik, String(p.yuzde).replace('.', ',')]), ['Kalan stok liste değeri', t(s.listeDegeri)]].map(r => r.map(h).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + sat], { type: 'text/csv;charset=utf-8' })); a.download = `yonetici-raporu-${R.bas}_${R.son}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
export default {
  baslik: 'Yönetici raporu',
  async ciz() { V = { on: 'bugun', bas: gun(), son: gun() }; await al(); return html`<div class="sts sts-sayfa yr-sayfa"><header class="sts-sayfa-bas"><div><h1>Yönetici raporu</h1><p>Müşteri, satış, tahsilat ve stok tek sayfada.</p></div><div class="sts-dg yr-gizle"><button type="button" class="dugme ikincil" data-yr="csv">Excel’e aktar</button><button type="button" class="dugme ikincil" data-yr="yazdir">Yazdır / PDF</button></div></header><div class="sts-arac yr-gizle"><nav class="sts-sekmeler" aria-label="Tarih aralığı">${Object.entries(ARALIK).map(([k, [ad]]) => html`<button type="button" data-yr-on="${k}" aria-pressed="${k === V.on}">${ad}</button>`)}</nav><span class="sts-dg yr-ozel" hidden><input class="alan" type="date" name="bas" value="${V.bas}" aria-label="Başlangıç"><input class="alan" type="date" name="son" value="${V.son}" aria-label="Bitiş"><button type="button" class="dugme ikincil" data-yr="getir">Getir</button></span></div><div data-ic>${icerik()}</div></div>`; },
  sonra(kok) {
    const ic = kok.querySelector('[data-ic]'), ozel = kok.querySelector('.yr-ozel'), yenile = async () => { try { await al(); ic.innerHTML = String(icerik()); } catch (e) { bildir(e.message, true); } };
    kok.addEventListener('click', async e => {
      const o = e.target.closest('[data-yr-on]'), b = e.target.closest('[data-yr]');
      if (o) { V.on = o.dataset.yrOn; kok.querySelectorAll('[data-yr-on]').forEach(x => x.setAttribute('aria-pressed', String(x === o))); ozel.hidden = V.on !== 'ozel'; if (V.on !== 'ozel') await yenile(); return; }
      if (!b) return; if (b.dataset.yr === 'csv') return csv(); if (b.dataset.yr === 'yazdir') return print(); if (b.dataset.yr === 'getir') { V.bas = ozel.querySelector('[name=bas]').value; V.son = ozel.querySelector('[name=son]').value; await yenile(); }
    });
  },
};
