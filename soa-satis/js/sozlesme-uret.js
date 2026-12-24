// Sözleşme hazırlama: satıştan otomatik doldurulur, eksik alanlar (T.C. kimlik no, adres, ada/parsel) pencerede tamamlanır.
// Her "Hazırla" yeni bir sürüm üretir; Word olarak iner ya da yazdırılır (PDF). Şablonları yönetici yapıştırır.
import { html, api } from './cekirdek.js';
import { modal } from './bilesen.js';
import { bildir } from './satis-dosya.js';

const an = z => new Date(z).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
async function indir(id, bicim) {
  const b = await api('/sozlesme-belge/' + id);
  if (bicim === 'word') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + b.html], { type: 'application/msword' })); a.download = `Sozlesme-${b.no}-s${b.surum}.doc`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); return; }
  // yazdırma: gizli çerçevede açılır; betik çalışmaz
  const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-same-origin allow-modals'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; f.srcdoc = b.html; f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60e3); }; document.body.append(f);
}
const belgeHtml = l => (l.length ? html`<div class="sts-kart sts-tablo"><table><thead><tr><th>Sözleşme no</th><th>Sürüm</th><th>Şablon</th><th>Hazırlayan</th><th>Zaman</th><th></th></tr></thead><tbody>${l.map(b => html`<tr><td><b>${b.no}</b></td><td>${b.surum}</td><td>${b.sablon_ad}</td><td>${b.kim}</td><td>${an(b.zaman)}</td><td class="sts-sag"><span class="sts-dg"><button type="button" class="dugme ikincil kucuk" data-szb="word" data-id="${b.id}">Word</button><button type="button" class="dugme ikincil kucuk" data-szb="yazdir" data-id="${b.id}">Yazdır / PDF</button></span></td></tr>`)}</tbody></table></div>` : html`<p class="sts-soluk">Bu satış için henüz sözleşme hazırlanmadı.</p>`);

export async function sozlesmeHazirla(saleId) {
  let V; try { V = await api('/sozlesme-uret/' + saleId); } catch (e) { return bildir(e.message, true); }
  const govde = () => html`<div class="sts szu">
    ${!V.onayli ? html`<p class="sts-uyari kirmizi">Satış onaylanmadan sözleşme hazırlanamaz.</p>` : !V.sablonlar.length ? html`<p class="sts-uyari">Bu proje için sözleşme şablonu yok. Yönetici, Sözleşmeler sayfasındaki “Sözleşme şablonları” düğmesinden ekler.</p>` : html`<form data-szu><label class="sts-alan"><span>Sözleşme şablonu</span><select class="alan" name="sablon">${V.sablonlar.map(s => html`<option value="${s.id}">${s.ad}${s.projeAd ? ' (' + s.projeAd + ')' : ''}</option>`)}</select></label>
      <p class="sts-soluk">Satıştan gelen bilgiler dolduruldu. Eksikleri tamamlayın; boş bıraktığınız alan sözleşmede noktalı çizgi olarak çıkar. Ödeme planı satışın ödemelerinden alınır.</p>
      <div class="sts-izg">${V.elle.map(a => html`<label class="sts-alan"><span>${a.ad}</span><input class="alan" name="${a.k}" value="${V.alanlar[a.k] ?? ''}" maxlength="300"></label>`)}</div><p class="sts-hata" role="alert"></p></form>`}
    <h3>Hazırlanan sözleşmeler</h3><div data-szl>${belgeHtml(V.belgeler)}</div></div>`;
  const m = modal('Sözleşme hazırla', govde(), { genislik: 860, altCubuk: html`<button class="dugme" data-kapat>Kapat</button>${V.onayli && V.sablonlar.length ? html`<button class="dugme birincil" data-tamam>${V.belgeler.length ? 'Yeni sürüm hazırla' : 'Sözleşmeyi hazırla'}</button>` : ''}` });
  m.kok.addEventListener('click', async e => { const b = e.target.closest('[data-szb]'); if (!b) return; try { await indir(b.dataset.id, b.dataset.szb); } catch (x) { bildir(x.message, true); } });
  const t = m.kok.querySelector('[data-tamam]');
  t?.addEventListener('click', async () => {
    const f = m.kok.querySelector('[data-szu]'), d = Object.fromEntries(new FormData(f)), sablon = d.sablon; delete d.sablon; t.disabled = true;
    try { const r = await api('/sozlesme-uret/' + saleId, { method: 'POST', body: { sablon, alanlar: d } }); V.belgeler = r.belgeler; m.kok.querySelector('[data-szl]').innerHTML = String(belgeHtml(V.belgeler)); t.textContent = 'Yeni sürüm hazırla'; bildir(`Sözleşme hazırlandı: ${r.no}, sürüm ${r.surum}.`); f.querySelector('.sts-hata').textContent = ''; } catch (x) { f.querySelector('.sts-hata').textContent = x.message; } finally { t.disabled = false; }
  });
}

/** Yönetici: şablon listesi ve düzenleme */
export async function sablonlar() {
  let V; try { V = await api('/sozlesme-sablon'); } catch (e) { return bildir(e.message, true); }
  const listeHtml = () => html`<div class="sts szu"><p class="sts-soluk">Sözleşme metnini yapıştırın; müşteriye göre değişen yerlere aşağıdaki alan adlarını süslü parantezle yazın. Projeye bağlarsanız yalnız o projenin satışlarında, bağlamazsanız hepsinde çıkar.</p>
    ${V.items.length ? html`<div class="sts-kart sts-tablo"><table><thead><tr><th>Şablon</th><th>Proje</th><th>Son düzenleyen</th><th></th></tr></thead><tbody>${V.items.map(s => html`<tr><td><b>${s.ad}</b></td><td>${s.projeAd || 'Tüm projeler'}</td><td>${s.kim}, ${an(s.guncel)}</td><td class="sts-sag"><span class="sts-dg"><button type="button" class="dugme ikincil kucuk" data-szs="duzenle" data-id="${s.id}">Düzenle</button><button type="button" class="dugme ikincil kucuk" data-szs="sil" data-id="${s.id}">Sil</button></span></td></tr>`)}</tbody></table></div>` : html`<div class="sts-kart sts-bosluk"><b>Henüz şablon yok</b><p>“Yeni şablon” ile sözleşme metninizi ekleyin.</p></div>`}</div>`;
  const m = modal('Sözleşme şablonları', listeHtml(), { genislik: 820, altCubuk: html`<button class="dugme" data-kapat>Kapat</button><button class="dugme birincil" data-szs="yeni">Yeni şablon</button>` }), yenile = () => { m.kok.querySelector('.szu').outerHTML = String(listeHtml()); };
  async function duzenle(id) {
    const s = id ? await api('/sozlesme-sablon/' + id) : { ad: '', proje: '', metin: '' };
    const d = modal(id ? 'Şablonu düzenle' : 'Yeni şablon', html`<form class="sts szu"><div class="sts-izg"><label class="sts-alan"><span>Şablon adı</span><input class="alan" name="ad" value="${s.ad}" maxlength="80" placeholder="Ör. Konut ön satış sözleşmesi"></label><label class="sts-alan"><span>Proje</span><select class="alan" name="proje"><option value="">Tüm projeler</option>${V.projeler.map(p => html`<option value="${p.id}" ${p.id === s.proje ? 'selected' : ''}>${p.name}</option>`)}</select></label></div>
      <label class="sts-alan"><span>Sözleşme metni</span><textarea class="alan szu-metin" name="metin" rows="16" spellcheck="false">${s.metin}</textarea></label>
      <details class="szu-alanlar"><summary>Kullanabileceğiniz alanlar ve biçim</summary><ul>${V.alanlar.map(a => html`<li><code>{${a.k}}</code> ${a.ad}</li>`)}</ul><p class="sts-soluk">İlk satır başlık olur. “MADDE 1 …” ya da büyük harfli numaralı satırlar kalın yazılır. Tablo için satırı <code>| İl | İlçe | Ada |</code> biçiminde yazın. Yeni sayfa için tek başına <code>---</code> yazın.</p></details><p class="sts-hata" role="alert"></p></form>`, { genislik: 900, altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme birincil" data-tamam>Kaydet</button>` });
    const t = d.kok.querySelector('[data-tamam]'); t.addEventListener('click', async () => { t.disabled = true; try { const r = await api('/sozlesme-sablon/' + (id || 'yeni'), { method: 'PUT', body: Object.fromEntries(new FormData(d.kok.querySelector('form'))) }); V.items = r.items; d.kapat(); yenile(); bildir(r.bilinmeyen.length ? `Kaydedildi. Tanınmayan alan: ${r.bilinmeyen.map(x => '{' + x + '}').join(', ')}; bunlar olduğu gibi kalır.` : 'Şablon kaydedildi.', !!r.bilinmeyen.length); } catch (x) { d.kok.querySelector('.sts-hata').textContent = x.message; t.disabled = false; } });
  }
  m.kok.addEventListener('click', async e => {
    const b = e.target.closest('[data-szs]'); if (!b) return;
    try { if (b.dataset.szs === 'sil') { if (!confirm('Şablon silinsin mi? Daha önce hazırlanmış sözleşmeler etkilenmez.')) return; V.items = (await api('/sozlesme-sablon/' + b.dataset.id, { method: 'DELETE' })).items; yenile(); } else await duzenle(b.dataset.id); } catch (x) { bildir(x.message, true); }
  });
}
