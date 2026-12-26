// Cari hesap ekstresi: satışın ödeme planı, tahsil edilen ve kalan. Yazdırılır, Excel'e aktarılır; açık taksitte kısmi ödeme girilir.
import { html, api, tarih } from './cekirdek.js';
import { modal } from './bilesen.js';
import { bildir } from './satis-dosya.js';
import { para } from './satis-ozet.js';

const DURUM = { odendi: ['Ödendi', 'yesil'], onayda: ['Onay bekliyor', 'sari'], gecikti: ['Gecikti', 'kirmizi'], bekliyor: ['Bekliyor', ''] };
const tutar = m => Object.entries(m || {}).map(([c, v]) => para(v, c)).join(' + ') || para(0, 'TRY');
const govde = E => html`<div class="sts ce"><p class="sts-soluk">${E.satis.musteri}${E.satis.tel ? ', ' + E.satis.tel : ''}. ${[E.satis.proje, E.satis.daire].filter(Boolean).join(' ')}. Satış bedeli ${para(E.satis.bedel, E.satis.para)}. Ekstre tarihi ${tarih(E.tarih)}.</p>
  <dl class="sts-oz-g">${[['Plan toplamı', E.toplam.plan], ['Tahsil edilen', E.toplam.tahsil], ['Kalan', E.toplam.kalan], ['Gecikmiş', E.toplam.gecikmis], ['Onay bekleyen', E.toplam.onayda]].map(([ad, m]) => html`<div class="sts-oz-k"><dt>${ad}</dt><dd>${tutar(m)}</dd></div>`)}</dl>
  ${E.satirlar.length ? html`<div class="sts-kart sts-tablo"><table><thead><tr><th>Sıra</th><th>Vade</th><th>Açıklama</th><th>Tutar</th><th>Durum</th><th>Ödeme tarihi</th><th>Yöntem</th><th class="ce-gizle"></th></tr></thead><tbody>${E.satirlar.map(r => html`<tr><td>${r.sira}</td><td>${r.vade ? tarih(r.vade) : ''}</td><td>${r.aciklama}</td><td><b>${para(r.tutar, r.para)}</b></td><td><span class="sts-rz ${DURUM[r.durum][1]}">${DURUM[r.durum][0]}${r.gecikme ? `, ${r.gecikme} gün` : ''}</span></td><td>${r.odeme ? tarih(r.odeme) : ''}</td><td>${r.yontem}</td><td class="sts-sag ce-gizle">${['bekliyor', 'gecikti'].includes(r.durum) ? html`<button type="button" class="dugme ikincil kucuk" data-ce="bol" data-id="${r.id}" data-tutar="${r.tutar}" data-para="${r.para}">Kısmi ödeme</button>` : ''}</td></tr>`)}</tbody></table></div>` : html`<p class="sts-soluk">Bu satış için ödeme planı girilmemiş.</p>`}</div>`;
function csv(E) {
  const h = v => `"${String(v ?? '').replace(/"/g, '""')}"`, s = [['Cari hesap ekstresi', E.satis.musteri, E.satis.proje, E.satis.daire, E.tarih], [], ['Sıra', 'Vade', 'Açıklama', 'Tutar', 'Para birimi', 'Durum', 'Gecikme (gün)', 'Ödeme tarihi', 'Yöntem'], ...E.satirlar.map(r => [r.sira, r.vade, r.aciklama, String(r.tutar).replace('.', ','), r.para, DURUM[r.durum][0], r.gecikme || '', r.odeme, r.yontem])].map(r => r.map(h).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + s], { type: 'text/csv;charset=utf-8' })); a.download = `cari-ekstre-${E.satis.musteri.replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'musteri'}-${E.tarih}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
function yazdir(E, kok) {
  const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-same-origin allow-modals'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  const k = kok.querySelector('.ce').cloneNode(true); k.querySelectorAll('.ce-gizle').forEach(x => x.remove());
  f.srcdoc = `<!doctype html><meta charset="utf-8"><title>Cari hesap ekstresi</title><style>@page{size:A4;margin:16mm}body{font:10.5pt/1.45 Arial,sans-serif;color:#000}h1{font-size:14pt}dl{display:flex;flex-wrap:wrap;gap:8px 22px;margin:10px 0}dl div{border:1px solid #999;padding:5px 10px}dt{font-size:9pt;color:#444}dd{margin:0;font-weight:700}table{width:100%;border-collapse:collapse;margin-top:8px}td,th{border:1px solid #999;padding:4px 6px;text-align:left;font-size:9.5pt}</style><h1>Cari hesap ekstresi</h1>${k.innerHTML}`;
  f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60e3); }; document.body.append(f);
}
export async function cariEkstre(saleId, bitti) {
  let E; try { E = await api('/cari/' + saleId); } catch (e) { return bildir(e.message, true); }
  const m = modal('Cari hesap ekstresi', govde(E), { genislik: 980, altCubuk: html`<button class="dugme" data-kapat>Kapat</button><button class="dugme" data-ce="csv">Excel’e aktar</button><button class="dugme birincil" data-ce="yazdir">Yazdır / PDF</button>` });
  m.kok.addEventListener('click', async e => {
    const b = e.target.closest('[data-ce]'); if (!b) return; if (b.dataset.ce === 'csv') return csv(E); if (b.dataset.ce === 'yazdir') return yazdir(E, m.kok);
    const v = prompt(`Bu taksitin tutarı ${para(b.dataset.tutar, b.dataset.para)}. Müşterinin ödediği kısmı yazın:`); if (!v) return;
    try { const r = await api('/odeme-bol/' + b.dataset.id, { method: 'POST', body: { odenen: v } }); E = r.ekstre; m.kok.querySelector('.ce').outerHTML = String(govde(E)); bildir(`Taksit bölündü: ${para(r.odenen.tutar, b.dataset.para)} ödendi, ${para(r.kalan.tutar, b.dataset.para)} kaldı. Ödenen kısım için dekont yükleyip onaya gönderin.`); bitti?.(); } catch (x) { bildir(x.message, true); }
  });
}
