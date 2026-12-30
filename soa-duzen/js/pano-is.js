// Satış motoru: kartlarda sıradaki iş ve üstteki Geciken / Bugün / Sıradaki adımı yok süzgeçleri.
import { html, api, sayi, durum } from './cekirdek.js';
import { ikon } from './ikon.js';
import { gunAnahtar } from './pano-ortak.js';

const IS = new Map(), CIP = [['geciken', 'Geciken iş'], ['bugun', 'Bugün yapılacak'], ['yok', 'Sıradaki adımı yok']];
let sayilar = {}, no = 0, okundu = false;
/** Bu süzgeçlerde dönem seçimi uygulanmaz: uzun süredir dokunulmamış müşterinin geciken işi de görünmelidir */
export const donemsiz = is => is === 'geciken' || is === 'bugun';
export async function isYukle(ids) {
  if (!ids.length) return;
  try { const r = await api('/pano-is', { method: 'POST', body: { ids }, sessiz: true }); for (const id of ids) r[id] ? IS.set(String(id), r[id]) : IS.delete(String(id)); okundu = true; } catch { /* iş satırı gösterilmez, pano çalışır */ }
}
const saat = t => new Date(t).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
function ne(t) {
  if (!t) return ['', 'Tarihsiz']; const g = gunAnahtar(t), n = Date.now(), gun = new Date(t).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short' });
  if (new Date(t) < n) return ['gec', g === gunAnahtar(n) ? `Gecikti, ${saat(t)}` : `Gecikti, ${gun}`]; return g === gunAnahtar(n) ? ['bugun', `Bugün ${saat(t)}`] : ['', g === gunAnahtar(n + 864e5) ? `Yarın ${saat(t)}` : `${gun} ${saat(t)}`];
}
export function isSatiri(id, a) {
  const x = IS.get(String(id)); if (!x) return okundu && !['SALE_COMPLETED', 'LOST'].includes(a.temel) ? html`<p class="dz-is yok">Sıradaki adım yok</p>` : '';
  const [s, y] = ne(x.t); return html`<p class="dz-is ${s}" title="${x.ad}">${ikon(x.tur === 'randevu' ? 'takvim' : 'saat')}<span>${x.ad}</span><b>${y}</b>${x.sayi > 1 ? html`<em title="${x.sayi} açık iş">+${x.sayi - 1} iş</em>` : ''}</p>`;
}
const sayiHtml = k => sayilar[k] == null ? '' : sayi(sayilar[k]);
export const cipler = secili => html`<div class="dz-cip" role="group" aria-label="Sıradaki işe göre süz">${CIP.map(([k, ad]) => html`<button type="button" class="${k}" data-pn="is" data-k="${k}" aria-pressed="${secili === k}">${ad}<b data-cip="${k}">${sayiHtml(k)}</b></button>`)}${secili === 'geciken' && ['OWNER', 'ADMIN'].includes(durum.kullanici?.role) ? html`<a class="dz-eski" href="/eski-gorevler">Eskileri topluca kapat</a>` : ''}</div>`;
export async function cipSay(kutu, sorgu) {
  const benim = ++no; await Promise.all(['geciken', 'bugun'].map(async k => { try { const r = await api('/leads', { sorgu: { ...sorgu(k), limit: 1, offset: 0 }, sessiz: true }); if (benim === no) sayilar[k] = r.total; } catch { /* sayı gösterilmez */ } }));
  if (benim === no) kutu?.querySelectorAll('[data-cip]').forEach(e => { e.textContent = String(sayiHtml(e.dataset.cip)); });
}
