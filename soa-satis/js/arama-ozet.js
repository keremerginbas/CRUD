// Müşteri kartındaki Aramalar sekmesi: santralden gelen görüşmeler, ses kaydı ve yapay zekâ özeti.
import { html, api } from './cekirdek.js';
import { bildir } from './satis-dosya.js';
const an = t => new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), dk = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export async function aramalar(kutu, { lead }) {
  kutu.classList.add('sts'); kutu.innerHTML = '<p class="sts-soluk">Yükleniyor</p>'; let l;
  try { l = (await api('/arama-analiz/musteri/' + encodeURIComponent(lead.id))).items; } catch (e) { kutu.innerHTML = String(html`<p class="sts-uyari kirmizi">${e.message}</p>`); return; }
  if (!kutu.isConnected) return;
  kutu.innerHTML = String(l.length ? html`<div class="sts-bas"><h3>Görüşmeler</h3><span class="sts-soluk">${l.filter(x => x.cevaplandi).length} görüşme, ${l.filter(x => x.analiz).length} özet</span></div>${l.map(x => html`<article class="sts-satis sta-arama"><header><div><b>${x.yon === 'inbound' ? 'Gelen arama' : 'Giden arama'}</b><p>${an(x.basladi)}${x.dahili ? ', dahili ' + x.dahili : ''}</p></div><span class="sts-rz ${x.cevaplandi ? 'yesil' : ''}">${x.cevaplandi ? dk(x.sure) : 'Cevaplanmadı'}</span></header>
      ${x.analiz ? html`<dl class="sta-ozet"><div><dt>Özet</dt><dd>${x.analiz.ozet}</dd></div><div><dt>Müşterinin ilgisi</dt><dd>${x.analiz.ilgi}</dd></div><div><dt>Çekinceler</dt><dd>${x.analiz.itirazlar}</dd></div><div><dt>Sonraki adım</dt><dd>${x.analiz.sonraki}</dd></div><div><dt>Görüşme puanı</dt><dd><b>${x.analiz.puan}/100</b> ${x.analiz.neden}</dd></div></dl><p class="sts-soluk">Özeti yapay zekâ hazırladı; önemli ayrıntılar için kaydı dinleyin.</p>` : x.hata ? html`<p class="sts-soluk">Özet çıkarılamadı: ${x.hata}</p>` : ''}
      <div class="sts-dg">${x.kayit ? html`<button type="button" class="dugme ikincil kucuk" data-dinle="${x.id}">Kaydı dinle</button>` : ''}${x.yazi ? html`<button type="button" class="dugme ikincil kucuk" data-yazi="${x.id}">Görüşme metni</button>` : ''}</div><div data-alan="${x.id}"></div></article>`)}`
    : html`<div class="sts-bosluk"><b>Bu müşteriyle kayıtlı görüşme yok</b><p>CRM’den ya da santralden yapılan aramalar burada listelenir. Ses kaydı ve özet için Otomasyonlar sayfasında “Aramalar” bölümünü açın.</p></div>`);
  kutu.onclick = async e => {
    const d = e.target.closest('[data-dinle]'), y = e.target.closest('[data-yazi]'); if (!d && !y) return; const id = (d || y).dataset.dinle || (d || y).dataset.yazi, alan = kutu.querySelector(`[data-alan="${CSS.escape(id)}"]`);
    if (y) { alan.insertAdjacentHTML('beforeend', String(html`<p class="sta-yazi">${l.find(x => x.id === id).yazi}</p>`)); y.remove(); return; }
    d.disabled = true; try { const k = await api('/arama-analiz/kayit/' + encodeURIComponent(id)), b = Uint8Array.from(atob(k.veri), c => c.charCodeAt(0)), s = document.createElement('audio'); s.controls = true; s.src = URL.createObjectURL(new Blob([b], { type: k.tur })); s.className = 'sta-ses'; alan.prepend(s); s.play().catch(() => {}); d.remove(); } catch (x) { bildir(x.message, true); d.disabled = false; }
  };
}
