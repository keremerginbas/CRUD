// Onay talepleri: özel indirim, satış iptali, ödeme planı değişikliği. Talep satış özetinden açılır; kararı şirket sahibi Sözleşmeler sayfasında verir.
import { html, api } from './cekirdek.js';
import { modal } from './bilesen.js';
import { bildir } from './satis-dosya.js';
import { para } from './satis-ozet.js';

const an = z => new Date(z).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const DURUM = { bekliyor: ['Onay bekliyor', 'sari'], onay: ['Onaylandı', 'yesil'], ret: ['Reddedildi', 'kirmizi'] };

/** Satış için talep açma penceresi */
export function talepAc(satis, bitti) {
  const m = modal('Onay talebi', html`<form class="sts szu"><label class="sts-alan"><span>Talep türü</span><select class="alan" name="tur"><option value="indirim">Özel indirim</option><option value="plan">Ödeme planı değişikliği</option><option value="iptal">Satış iptali</option></select></label>
    <label class="sts-alan" data-deger><span>İndirimli satış tutarı (${satis.sale_price_currency || 'TRY'}). Şu an: ${para(satis.sale_price, satis.sale_price_currency)}</span><input class="alan" name="deger" inputmode="decimal" placeholder="Ör. 800.000"></label>
    <label class="sts-alan"><span>Neden</span><textarea class="alan" name="aciklama" rows="4" maxlength="1000" placeholder="Şirket sahibi bu açıklamayı okuyup karar verir"></textarea></label><p class="sts-soluk">Talep onaylanınca size bildirim gelir; değişikliği ondan sonra satış sayfasından yaparsınız.</p><p class="sts-hata" role="alert"></p></form>`, { genislik: 560, altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme birincil" data-tamam>Talebi gönder</button>` });
  const f = m.kok.querySelector('form'), t = m.kok.querySelector('[data-tamam]'), tur = f.querySelector('[name=tur]'); tur.addEventListener('change', () => { f.querySelector('[data-deger]').hidden = tur.value !== 'indirim'; });
  t.addEventListener('click', async () => { t.disabled = true; try { await api('/onay-talep', { method: 'POST', body: { sale_id: satis.id, ...Object.fromEntries(new FormData(f)) } }); m.kapat(); bildir('Talep şirket sahibinin onayına gönderildi.'); bitti?.(); } catch (x) { f.querySelector('.sts-hata').textContent = x.message; t.disabled = false; } });
}

/** Sözleşmeler sayfasındaki talep tablosu */
export const talepTablo = (l, karar) => html`<div class="sts-kart sts-tablo"><table><thead><tr><th>Talep</th><th>Müşteri / daire</th><th>Ayrıntı</th><th>İsteyen</th><th>Tarih</th><th>Durum</th><th></th></tr></thead><tbody>${l.map(t => html`<tr><td><b>${t.turAd}</b></td><td><a href="/sales/${t.sale_id}">${t.musteri}</a><br><small>${t.proje}</small></td><td>${t.tur === 'indirim' ? html`<b>${para(t.eski, t.para)} → ${para(t.deger, t.para)}</b><br>` : ''}${t.aciklama}${t.kararNot ? html`<br><small>Karar notu: ${t.kararNot}</small>` : ''}</td><td>${t.isteyen}</td><td>${an(t.olustu)}</td><td><span class="sts-rz ${DURUM[t.durum][1]}">${DURUM[t.durum][0]}</span>${t.kararVeren ? html`<br><small>${t.kararVeren}</small>` : ''}</td><td class="sts-sag">${karar && t.durum === 'bekliyor' ? html`<span class="sts-dg"><button type="button" class="dugme ikincil kucuk" data-talep="ret" data-id="${t.id}">Reddet</button><button type="button" class="dugme birincil kucuk" data-talep="onay" data-id="${t.id}">Onayla</button></span>` : ''}</td></tr>`)}</tbody></table></div>`;

/** Karar: ret için not sorulur */
export async function talepKarar(id, onay) {
  let not = ''; if (!onay) { not = prompt('Ret nedeni (talebi açana iletilir):') || ''; if (not.trim().length < 3) { bildir('Reddetmek için neden yazın.', true); return false; } }
  await api(`/onay-talep/${id}/karar`, { method: 'POST', body: { onay, not } }); bildir(onay ? 'Talep onaylandı.' : 'Talep reddedildi.'); return true;
}
