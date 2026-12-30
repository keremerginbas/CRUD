// Müşteri kartının görünümü: solda okunur bilgi bölümleri (düzenle deyince forma döner), sağda yapılacaklar ve gün gün ayrılmış akış.
// Kaydetme, aşama ve randevu kuralları musteri-karti.js içindedir; burada yalnız çizim, ses kaydı ve yorum düzeltme vardır.
import { html, api, durum, basHarf } from './cekirdek.js';
import { ikon } from './ikon.js';
import { bildir, gunAnahtar } from './pano-ortak.js';

const TR = { timeZone: 'Europe/Istanbul' }, yaz = (t, o) => new Date(t).toLocaleString('tr-TR', { ...TR, ...o });
const saat = t => yaz(t, { hour: '2-digit', minute: '2-digit' }), dk = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const gunAdi = t => { const g = gunAnahtar(t), n = Date.now(); return g === gunAnahtar(n) ? 'Bugün' : g === gunAnahtar(n - 864e5) ? 'Dün' : g === gunAnahtar(n + 864e5) ? 'Yarın' : yaz(t, { day: 'numeric', month: 'long', weekday: 'long', year: g.slice(0, 4) === gunAnahtar(n).slice(0, 4) ? undefined : 'numeric' }); };
const avatar = ad => ad ? html`<span class="dz-av" title="${ad}" aria-hidden="true">${basHarf({ first_name: ad.split(' ')[0], last_name: ad.split(' ').slice(1).join(' ') })}</span>` : '';

// ---------- yapılacaklar ----------
export function isCiz(V) {
  const l = [...V.isler.map(t => ({ t: t.due_at, ad: t.title, id: t.id })), ...V.randevular.filter(a => a.status === 'PLANNED').map(a => ({ t: a.scheduled_at, ad: a.appointment_type === 'ONLINE' ? 'Online randevu' : 'Ofis randevusu', not: a.notes, rnd: a.id }))].sort((a, b) => String(a.t || '9').localeCompare(String(b.t || '9')));
  return html`<h3 class="dz-gun is">Yapılacaklar</h3>${l.length ? html`<ul class="dz-ak">${l.map(x => { const gec = x.t && new Date(x.t) < Date.now(); return html`<li class="is ${gec ? 'gec' : ''}"><i class="dz-nk">${ikon(x.rnd ? 'takvim' : 'saat')}</i><div class="dz-kt">
      ${x.t ? html`<span class="dz-yaprak" aria-hidden="true"><small>${yaz(x.t, { month: 'short' })}</small><b>${yaz(x.t, { day: 'numeric' })}</b><small>${yaz(x.t, { weekday: 'short' })}</small></span>` : ''}
      <div class="dz-ic"><b>${x.ad}</b><time datetime="${x.t || ''}">${x.t ? `${gec ? 'Gecikti: ' : ''}${gunAdi(x.t)}, ${saat(x.t)}` : 'Tarihsiz'}</time>${x.not ? html`<p>${x.not}</p>` : ''}
      <div class="dz-dgl">${x.rnd ? html`<button type="button" class="mk2-ana" data-mk="geldi" data-id="${x.rnd}">Geldi</button><button type="button" class="mk2-dugme" data-mk="gelmedi" data-id="${x.rnd}">Gelmedi</button><button type="button" class="mk2-dugme" data-mk="ertele" data-id="${x.rnd}">Ertele</button>` : html`<button type="button" class="mk2-ana" data-mk="bitir" data-id="${x.id}" aria-label="Tamamlandı: ${x.ad}">Tamamlandı</button>`}</div></div></div></li>`; })}</ul>`
    : html`<ul class="dz-ak"><li class="is"><i class="dz-nk">${ikon('bilgi')}</i><button type="button" class="dz-kt dz-ekle" data-mk="yaz" data-k="etkinlik">${ikon('arti')}<span><b>Sıradaki adımı ekleyin</b><small>Müşteri unutulmasın diye bir arama, görev ya da randevu planlayın.</small></span></button></li></ul>`}`;
}

// ---------- akış ----------
let ARAMA = { id: null, l: [] }; // açık müşterinin santral görüşmeleri
const aramalar = V => ARAMA.id === V.lead.id ? ARAMA.l : [];
// Aynı görüşme hem olaylarda hem santral kaydında durur: başlangıcı ya da bitişi 10 dakikadan yakın olan ikisi tek kart olur
function birlestir(V, l) {
  const bos = new Set(aramalar(V)), cikan = [];
  for (const x of l) {
    if (x.tur !== 'arama') { cikan.push(x); continue; }
    let en = null, f = 10 * 60e3; for (const a of bos) { const b = new Date(a.basladi).getTime(), t = new Date(x.t).getTime(), d = Math.min(Math.abs(t - b), Math.abs(t - b - (a.sure || 0) * 1000)); if (d <= f) { f = d; en = a; } }
    if (en) bos.delete(en); cikan.push({ ...x, arama: en });
  }
  for (const a of bos) cikan.push({ t: a.basladi, tur: 'arama', ic: 'telefon', arama: a });
  // Yapay zekânın aynı görüşme için yazdığı yorum, özet zaten arama kartındaysa ikinci kez gösterilmez
  const ozetler = aramalar(V).map(a => a.analiz?.ozet).filter(Boolean);
  return cikan.filter(x => !(x.tur === 'yorum' && /^Görüşme özeti \(yapay zekâ/.test(x.metin || '') && ozetler.some(o => x.metin.includes(o)))).sort((a, b) => new Date(b.t) - new Date(a.t));
}
// Aynı günün art arda gelen mesajları tek kartta toplanır
function topla(l) {
  const c = []; for (const x of l) { const s = c.at(-1); if (x.tur === 'mesaj' && s?.tur === 'mesaj' && gunAnahtar(s.t) === gunAnahtar(x.t)) (s.dizi ||= [{ ...s }]).push(x); else c.push({ ...x }); }
  return c;
}
const uzunMu = m => m.length > 360 || m.split('\n').length > 6;
const metinHtml = m => m ? html`<div class="dz-mt ${uzunMu(m) ? 'kisa' : ''}">${m}</div>${uzunMu(m) ? html`<button type="button" class="mk2-link" data-ak="genis" aria-expanded="false">Tamamını göster</button>` : ''}` : '';
function aramaHtml(x) {
  const a = x.arama, z = a?.analiz;
  return html`${a?.kayit ? html`<div class="dz-ses" data-ses="${a.id}"><button type="button" data-ak="dinle" data-id="${a.id}"><svg class="ikon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg><span>Görüşmeyi dinle</span></button><em>${dk(a.sure || 0)}</em></div>` : ''}
    ${z ? html`<div class="dz-mt">${z.ozet}</div>${z.sonraki ? html`<p class="dz-sonraki"><b>Sonraki adım:</b> ${z.sonraki}</p>` : ''}<p class="mk2-soluk">Yapay zekâ özeti, görüşme puanı ${z.puan}/100</p>` : ''}
    ${a?.yazi ? html`<button type="button" class="mk2-link" data-ak="yazi" data-id="${a.id}">Görüşmenin yazısını göster</button>` : ''}`;
}
function kartHtml(V, x, ilkArama) {
  const a = x.arama, y = x.tur === 'yorum', cevapsiz = x.tur === 'arama' && (a ? !a.cevaplandi : x.olay === 'CALL_NOT_REACHED'), kim = y ? x.bas : x.kim;
  const yon = a?.yon || x.yon, bas = y ? (/^Görüşme özeti/.test(x.metin || '') ? 'Görüşme özeti' : 'Yorum') : x.dizi ? 'WhatsApp yazışması' : x.tur === 'arama' && yon ? `${yon === 'inbound' ? 'Gelen' : 'Giden'} arama${cevapsiz ? ', cevaplanmadı' : ''}` : x.bas || 'Arama';
  const alt = x.tur === 'arama' ? [a && a.cevaplandi && !a.kayit && a.sure ? dk(a.sure) + ' görüşüldü' : '', a?.dahili ? 'Dahili ' + a.dahili : ''].filter(Boolean).join(', ') || (a ? '' : x.metin) : '';
  const n = y && x.id && (x.kisi === durum.kullanici.id || ['OWNER', 'ADMIN'].includes(durum.kullanici.role));
  return html`<li class="${x.tur} ${cevapsiz ? 'yok' : ''}"><i class="dz-nk">${ikon(y ? 'sohbet' : x.ic)}</i><article class="dz-kt"><header><b>${bas}</b><time datetime="${x.t}">${saat(x.t)}</time>${kim ? html`<span>${kim}</span>` : ''}${avatar(kim)}</header>
    ${x.tur === 'arama' ? html`${alt ? html`<p class="mk2-soluk">${alt}</p>` : ''}${aramaHtml(x)}` : x.dizi ? html`<ul class="dz-yz">${x.dizi.slice(0, 3).reverse().map(m => html`<li class="${m.bas === 'Müşteri yazdı' ? 'gelen' : ''}">${m.metin || 'Görsel, ses ya da belge'}</li>`)}</ul>${x.dizi.length > 3 ? html`<button type="button" class="mk2-link" data-mk="sekme" data-k="konusma">${x.dizi.length} mesajın hepsini aç</button>` : ''}` : metinHtml(x.metin)}
    ${n || ilkArama && V.lead.contact?.gsm_normalized ? html`<div class="dz-dgl">${n ? html`<button type="button" class="mk2-dugme" data-ak="duzelt" data-id="${x.id}">Düzenle</button>` : html`<button type="button" class="mk2-dugme" data-mk="ara">Yeniden ara</button>`}</div>` : ''}</article></li>`;
}
export function akisCiz(V, ham) {
  V.dzHam = ham; const hepsi = birlestir(V, ham), var_ = new Set(hepsi.map(x => x.tur)), l = topla(hepsi.filter(x => !V.suz || x.tur === V.suz)), n = V.adet || 30, ilk = l.find(x => x.tur === 'arama'), gunler = [];
  for (const x of l.slice(0, n)) { const g = gunAnahtar(x.t); if (gunler.at(-1)?.g !== g) gunler.push({ g, t: x.t, l: [] }); gunler.at(-1).l.push(x); }
  return html`${var_.size > 1 ? html`<div class="mk2-suz" role="group" aria-label="Akışı süz">${[['', 'Hepsi'], ['yorum', 'Yorumlar'], ['arama', 'Aramalar'], ['mesaj', 'Mesajlar'], ['sistem', 'Kayıt hareketleri']].filter(([k]) => !k || var_.has(k)).map(([k, ad]) => html`<button type="button" data-mk="suz" data-k="${k}" aria-pressed="${(V.suz || '') === k}">${ad}</button>`)}</div>` : ''}
    ${gunler.length ? gunler.map(g => html`<h3 class="dz-gun ${gunAdi(g.t) === 'Bugün' ? 'bugun' : ''}">${gunAdi(g.t)}</h3><ol class="dz-ak">${g.l.map(x => kartHtml(V, x, x === ilk))}</ol>`) : html`<p class="mk2-bos">Henüz kayıt yok. İlk yorumu yukarıdan yazın.</p>`}
    ${l.length > n ? html`<button type="button" class="mk2-dugme dz-daha" data-mk="daha">${l.length - n} kayıt daha göster</button>` : ''}`;
}
async function aramaGetir(kutu, V) {
  if (!window.soaSatis?.aramalar) return; const id = V.lead.id, r = await api('/arama-analiz/musteri/' + encodeURIComponent(id), { sessiz: true }).catch(() => null); if (!r || kutu.dzK?.V !== V) return;
  if (JSON.stringify(aramalar(V)) === JSON.stringify(r.items || [])) return;
  ARAMA = { id, l: r.items || [] }; const e = kutu.querySelector('.mk2-gecmis-alan'); if (e && V.dzHam && !e.querySelector('.dz-duzelt')) e.innerHTML = String(akisCiz(V, V.dzHam));
}

// ---------- ses kaydı: akış yeniden çizilse de çalmaya devam eder ----------
const SES = new Map(), HIZ = [1, 1.25, 1.5, 2];
function sesKoy(kutu) { for (const y of kutu.querySelectorAll('[data-ses]')) { const s = SES.get(y.dataset.ses); if (s && s.parentNode !== y) y.replaceChildren(s); } }
async function dinle(b, kutu) {
  const id = b.dataset.id, yazi = b.querySelector('span'); b.disabled = true; yazi.textContent = 'Kayıt yükleniyor';
  try {
    const k = await api('/arama-analiz/kayit/' + encodeURIComponent(id)), u = URL.createObjectURL(new Blob([Uint8Array.from(atob(k.veri), c => c.charCodeAt(0))], { type: k.tur }));
    for (const [i, x] of SES) { x.querySelector('audio').pause(); if (SES.size > 3) { URL.revokeObjectURL(x.querySelector('audio').src); SES.delete(i); } }
    const s = document.createElement('span'); s.className = 'dz-cal'; const a = document.createElement('audio'); a.controls = true; a.src = u; const h = document.createElement('button'); h.type = 'button'; h.className = 'mk2-dugme'; h.textContent = '1x'; h.setAttribute('aria-label', 'Dinleme hızı');
    h.addEventListener('click', () => { const y = HIZ[(HIZ.indexOf(a.playbackRate) + 1) % HIZ.length]; a.playbackRate = y; h.textContent = String(y).replace('.', ',') + 'x'; });
    s.append(a, h); SES.set(id, s); sesKoy(kutu); a.play().catch(() => {});
  } catch (x) { bildir(x.message, { kotu: true }); b.disabled = false; yazi.textContent = 'Görüşmeyi dinle'; }
}

// ---------- sol: okunur bilgiler ----------
const deger = g => {
  if (g.tagName === 'SELECT') return g.value ? g.selectedOptions[0]?.textContent.trim() : '';
  if (!g.value) return ''; if (g.type === 'date') return yaz(g.value + 'T12:00:00Z', { day: 'numeric', month: 'long', year: 'numeric' });
  if (g.type === 'datetime-local') return yaz(g.value + ':00+03:00', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }); return g.value.trim();
};
function okunur(fs, V) {
  const s = []; for (const e of fs.querySelectorAll('.mk2-alan')) {
    const g = e.querySelector('input, select, textarea'), ad = e.querySelector(':scope > span')?.childNodes[0]?.textContent.trim(); if (!g || ['asama', 'last_name', 'para'].includes(g.name)) continue;
    let v = deger(g); const f = g.form;
    if (g.name === 'first_name') { v = [v, f.last_name.value.trim()].filter(Boolean).join(' '); s.push([g.name, 'Adı soyadı', v]); continue; }
    if (g.name === 'tutar' && v) v = `${v} ${f.para.selectedOptions[0].textContent.replace(/^\S+\s/, '')}`;
    s.push([g.name, ad, v]);
  }
  const c = V.lead.contact || {}, ey = { gsm: v => v && html`<button type="button" class="dz-kucuk" data-mk="ara" title="Ara" aria-label="Ara">${ikon('telefon')}</button><a class="dz-kucuk" href="/leads/${V.lead.id}?sekme=konusma" title="WhatsApp yazışması" aria-label="WhatsApp yazışması">${ikon('mesaj')}</a>` };
  return html`<dl class="dz-ok">${s.map(([n, ad, v]) => html`<div data-dz-alan="${n}"><dt>${ad}</dt><dd class="${v ? '' : 'dz-deger-yok'}">${n === 'sorumlu' && v ? avatar(v) : ''}<span>${v || 'Boş'}</span>${ey[n]?.(v && c.gsm_normalized) || ''}</dd></div>`)}</dl>`;
}
const ac = (fs, ad) => { if (!fs) return; fs.classList.add('acik'); const g = fs.querySelector(`[name="${ad || ''}"]`) || fs.querySelector('input:not([type=radio]), select, textarea'); g?.focus({ preventScroll: true }); fs.scrollIntoView({ block: 'nearest' }); };
function formKur(kutu, V) {
  const f = kutu.querySelector('.mk2-form:not(.dz-okunur)'); if (!f || V.yeni) return; f.classList.add('dz-okunur'); const duz = kutu.querySelector('.mk2-kaydet');
  for (const fs of f.querySelectorAll('fieldset')) {
    const l = fs.querySelector('legend'); if (!l) continue; if (duz && fs.querySelector('.mk2-alan')) l.insertAdjacentHTML('beforeend', String(html`<button type="button" class="mk2-link" data-ak="duzenle" aria-label="${l.textContent.trim()} bölümünü düzenle">Düzenle</button>`));
    l.insertAdjacentHTML('afterend', String(okunur(fs, V)));
  }
  if (duz && !duz.querySelector('[data-ak]')) duz.insertAdjacentHTML('beforeend', '<button type="button" class="mk2-dugme" data-ak="vazgec">Vazgeç</button>');
}

export function kartKur(kutu, V, a) {
  const yeni = !kutu.dzK; kutu.dzK = { V, a }; const hazirla = () => { formKur(kutu, kutu.dzK.V); sesKoy(kutu); }; hazirla(); if (!V.yeni && kutu.querySelector('.mk2-gecmis-alan')) aramaGetir(kutu, V);
  if (!yeni) return;
  // Kart parça parça yeniden çizilir: yeni gelen form okunur hâle getirilir; kaydederken eksik çıkan alanın bölümü kendiliğinden açılır
  new MutationObserver(l => { hazirla(); const e = l.find(m => m.type === 'attributes' && m.target.hasAttribute('aria-invalid'))?.target, fs = e?.closest('.dz-okunur fieldset'); if (fs && !fs.classList.contains('acik')) ac(fs, e.name); }).observe(kutu, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-invalid'] });
  kutu.addEventListener('click', async e => {
    const s = e.target.closest('[data-dz-alan]'), b = e.target.closest('[data-ak]'), V = kutu.dzK.V;
    if (s && !e.target.closest('button, a') && kutu.querySelector('.mk2-kaydet') && !String(getSelection())) return ac(s.closest('fieldset'), s.dataset.dzAlan);
    if (!b) return; const id = b.dataset.id, kt = b.closest('.dz-kt');
    switch (b.dataset.ak) {
      case 'duzenle': return ac(b.closest('fieldset'));
      case 'vazgec': return kutu.dzK.a.vazgec();
      case 'genis': { const m = b.previousElementSibling, k = m.classList.toggle('kisa'); b.textContent = k ? 'Tamamını göster' : 'Kısalt'; return b.setAttribute('aria-expanded', !k); }
      case 'dinle': return dinle(b, kutu);
      case 'yazi': b.insertAdjacentHTML('afterend', String(html`<div class="dz-mt dz-yazi">${aramalar(V).find(x => x.id === id)?.yazi}</div>`)); return b.remove();
      case 'duzelt': { const n = V.notlar.find(x => x.id === id); if (!n) return; kt.querySelectorAll(':scope > :not(header)').forEach(x => { x.hidden = true; }); kt.insertAdjacentHTML('beforeend', String(html`<div class="dz-duzelt"><textarea rows="4" aria-label="Yorumu düzenle">${n.body}</textarea><div class="dz-dgl"><button type="button" class="mk2-ana" data-ak="duzelt-kaydet" data-id="${id}">Kaydet</button><button type="button" class="mk2-dugme" data-ak="duzelt-vazgec">Vazgeç</button></div></div>`)); return kt.querySelector('textarea').focus(); }
      case 'duzelt-vazgec': kt.querySelector('.dz-duzelt').remove(); kt.querySelectorAll(':scope > [hidden]').forEach(x => { x.hidden = false; }); return;
      case 'duzelt-kaydet': { const n = V.notlar.find(x => x.id === id), body = kt.querySelector('textarea').value.trim(); if (!body) return bildir('Yorum boş olamaz.', { kotu: true }); b.disabled = true;
        try { await api(`/leads/${V.lead.id}/notes/${id}`, { method: 'PATCH', body: { body, note_type: n.note_type || 'manual', visibility: n.visibility || 'shared' } }); bildir('Yorum güncellendi.'); await kutu.dzK.a.degisti(); } catch (x) { bildir(x.message, { kotu: true }); b.disabled = false; } }
    }
  });
}
