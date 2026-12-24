// Dağıtım masası: yönetici sorumlusu olmayan müşterileri danışmanlara verir. Sistem eşit dağıtım önerir; kararı kişi verir.
import { html, api, tarih, telefon } from '../cekirdek.js';
import { bildir } from '../satis-dosya.js';

let V = null; const sec = new Map(); // lead -> danışman (henüz uygulanmamış seçimler)
const ASAMA = { NEW_LEAD: 'Yeni gelen', CONTACTED: 'Görüşüldü', UNREACHED: 'Ulaşılamadı', APPOINTMENT_SET: 'Randevu', CAME_TO_OFFICE: 'Ofise geldi', OFFER_MADE: 'Teklif' };
const an = t => new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ekip = () => V.danismanlar.filter(d => !['OWNER', 'ADMIN'].includes(d.rol));
const kisiSec = (id, ek = '') => html`<select class="alan" data-kisi="${id}" aria-label="Danışman"><option value="">Seçilmedi</option>${V.danismanlar.map(d => html`<option value="${d.id}" ${sec.get(id) === d.id ? 'selected' : ''}>${d.ad}${d.id === ek ? ' (önceki danışman)' : ''}</option>`)}</select>`;
const tablo = (l, sutun, satir) => html`<div class="sts-kart sts-tablo"><table><thead><tr><th><input type="checkbox" data-hepsi aria-label="Hepsini seç"></th>${sutun.map(s => html`<th>${s}</th>`)}</tr></thead><tbody>${l.map(x => html`<tr><td><input type="checkbox" data-isaret="${x.id}" aria-label="${x.ad} seç"></td>${satir(x)}</tr>`)}</tbody></table></div>`;
const kim = x => html`<td><a href="/leads/${x.id}">${x.ad}</a></td><td>${telefon(x.tel)}</td><td>${x.proje}</td>`;
function icerik() {
  const n = sec.size;
  return html`<div class="std-ekip">${ekip().map(d => html`<div class="sts-kart"><b>${d.ad}</b><span>${d.yeni} aranmamış müşteri</span><span>${d.gorev} açık görev</span></div>`)}</div>
    <div class="sts-kart std-arac"><span>İşaretlediklerinizi</span><select class="alan" data-toplu aria-label="Danışman"><option value="">danışman seçin</option>${V.danismanlar.map(d => html`<option value="${d.id}">${d.ad}</option>`)}</select><button type="button" class="dugme ikincil" data-d="ver">adlı danışmana yaz</button><button type="button" class="dugme ikincil" data-d="esit">Ekibe eşit dağıt (öneri)</button><span class="std-bosluk"></span><button type="button" class="dugme ikincil" data-d="temizle" ${n ? '' : 'disabled'}>Seçimleri temizle</button><button type="button" class="dugme birincil" data-d="uygula" ${n ? '' : 'disabled'}>${n ? `${n} müşteriyi dağıt` : 'Dağıt'}</button></div>
    <p class="sts-soluk">Önce müşterileri işaretleyip danışman yazın ya da “Ekibe eşit dağıt” ile öneri alın; satırlardaki seçimi değiştirebilirsiniz. “Dağıt”a basana kadar hiçbir atama yapılmaz.</p>
    <h2 class="sts-h2">Dağıtım bekleyenler <em>${V.bekleyen.length}</em></h2>${V.bekleyen.length ? tablo(V.bekleyen, ['Müşteri', 'Telefon', 'Proje', 'Aşama', 'Geldi', 'Danışman'], x => html`${kim(x)}<td>${ASAMA[x.asama] || x.asama}</td><td>${an(x.geldi)}</td><td>${kisiSec(x.id)}</td>`) : html`<div class="sts-kart sts-bosluk"><b>Dağıtım bekleyen müşteri yok</b><p>Sorumlusu olmayan her yeni müşteri burada görünür.</p></div>`}
    ${V.inceleme.length ? html`<h2 class="sts-h2">İncelenecek: aynı telefon daha önce kayıtlı <em>${V.inceleme.length}</em></h2>${tablo(V.inceleme, ['Müşteri', 'Telefon', 'Proje', 'Önceki kayıt', 'Önceki danışman', 'Danışman'], x => html`${kim(x)}<td><a href="/leads/${x.eski.id}">${x.eski.ad}</a></td><td>${x.eski.danismanAd || 'Yok'}</td><td>${kisiSec(x.id, x.eski.danisman)}</td>`)}` : ''}
    ${V.aranmayan.length ? html`<h2 class="sts-h2">Atandı ama 30 dakikadır aranmadı <em>${V.aranmayan.length}</em></h2>${tablo(V.aranmayan, ['Müşteri', 'Telefon', 'Proje', 'Danışmanı', 'Bekleme', 'Başka danışmana ver'], x => html`${kim(x)}<td>${x.danismanAd}</td><td><span class="sts-rz ${x.dakika >= 60 ? 'kirmizi' : 'sari'}">${x.dakika >= 120 ? Math.round(x.dakika / 60) + ' saat' : x.dakika + ' dk'}</span></td><td>${kisiSec(x.id)}</td>`)}` : ''}
    ${V.son.length ? html`<h2 class="sts-h2">Son dağıtımlar</h2><ul class="std-son">${V.son.map(s => html`<li><span>${an(s.zaman)}</span><b>${s.metin}</b><span>${s.mesaj}</span></li>`)}</ul>` : ''}`;
}
export default {
  baslik: 'Dağıtım',
  async ciz() { V = await api('/dagitim'); sec.clear(); return html`<div class="sts sts-sayfa"><header class="sts-sayfa-bas"><div><h1>Dağıtım</h1><p>Sorumlusu olmayan müşterileri danışmanlara siz verirsiniz. Tarih: ${tarih(new Date())}</p></div><a class="dugme ikincil" href="/otomasyonlar">Otomasyonlar</a></header><div data-ic>${icerik()}</div></div>`; },
  sonra(kok) {
    const ic = kok.querySelector('[data-ic]'), isaretli = () => [...ic.querySelectorAll('[data-isaret]:checked')].map(c => c.dataset.isaret), ciz = () => { const i = new Set(isaretli()); ic.innerHTML = String(icerik()); ic.querySelectorAll('[data-isaret]').forEach(c => { c.checked = i.has(c.dataset.isaret); }); };
    ic.addEventListener('change', e => { const t = e.target; if (t.dataset.kisi) { t.value ? sec.set(t.dataset.kisi, t.value) : sec.delete(t.dataset.kisi); ciz(); } if ('hepsi' in t.dataset) t.closest('table').querySelectorAll('[data-isaret]').forEach(c => { c.checked = t.checked; }); });
    ic.addEventListener('click', async e => {
      const b = e.target.closest('[data-d]'); if (!b) return; const l = isaretli();
      if (b.dataset.d === 'temizle') { sec.clear(); return ciz(); }
      if (b.dataset.d === 'ver') { const k = ic.querySelector('[data-toplu]').value; if (!l.length || !k) return bildir('Önce müşterileri işaretleyin ve danışmanı seçin.', true); l.forEach(id => sec.set(id, k)); return ciz(); }
      if (b.dataset.d === 'esit') { const d = ekip(); if (!l.length) return bildir('Önce dağıtılacak müşterileri işaretleyin.', true); if (!d.length) return bildir('Ekipte danışman yok.', true); const sira = [...d].sort((a, c) => a.yeni - c.yeni); l.forEach((id, i) => sec.set(id, sira[i % sira.length].id)); ciz(); return bildir('Öneri satırlara yazıldı. Kontrol edip “Dağıt”a basın.'); }
      if (b.dataset.d === 'uygula') { if (!confirm(`${sec.size} müşteri seçtiğiniz danışmanlara atanacak. Onaylıyor musunuz?`)) return; b.disabled = true; try { const r = await api('/dagitim', { method: 'POST', body: { atamalar: [...sec].map(([lead, kisi]) => ({ lead, kisi })) } }); V = r; sec.clear(); ciz(); bildir(`${r.atanan} müşteri dağıtıldı.${r.hata ? ` ${r.hata} kayıt atanamadı.` : ''}`, !!r.hata); } catch (x) { bildir(x.message, true); b.disabled = false; } }
    });
  },
};
