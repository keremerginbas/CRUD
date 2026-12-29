// Teklif akışı: teklif, sözleşme, yönetici onayı ve tapu/koçan tek yerden yürür. Kartın Teklifler sekmesi, Sözleşmeler sayfası,
// Tapu / koçan sayfası ve envanterdeki daire sayfası aynı parçaları kullanır. Kuralları ve yetkiyi sunucu denetler.
import { html, api, durum, para, tarih, stil } from './cekirdek.js';
import { ikon } from './ikon.js';
import { modal } from './bilesen.js';
import { bildir } from './pano-ortak.js';
import { planHesapla } from './odeme-plani.js';
import { daireSecici, daireAdi } from './daire-secici.js';

stil('soa-duzen');
export const projeAd = id => durum.projeler.find(p => p.id === id)?.name || '';
const ASAMA = { OPTIONED: 'Opsiyonlandı', DEPOSIT_TAKEN: 'Kapora alındı', CONTRACT_SIGNED: 'Sözleşme yapıldı', SOLD: 'Satıldı', COLLECTED: 'Tahsilat tamamlandı' };
const ONAY = { onayda: ['Yönetici onayı bekliyor', 'sari'], onayli: ['Onaylandı', 'yesil'], red: ['Reddedildi', 'kirmizi'], iptal: ['İptal edildi', ''] };
export const ADIM = { teklif: 'Teklif verildi', onay: 'Onay bekliyor', sozlesme: 'Sözleşme bekliyor', tapu: 'Tapu / koçan bekliyor', tamam: 'Tamamlandı', kapandi: 'Kapandı' };
const SIRA = [['teklif', 'Teklif'], ['onay', 'Onay'], ['sozlesme', 'Sözleşme'], ['tapu', 'Tapu / koçan']];
const yerel = t => new Date(t + 3 * 3600e3).toISOString();
export const gecti = t => t.durum === 'SENT' && t.gecerli && new Date(t.gecerli) < new Date();
const haberVer = () => dispatchEvent(new CustomEvent('soa-satis'));

// ---------- dosyalar ----------
const okuUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('dosya okunamadı')); r.readAsDataURL(f); });
async function kucult(f) { // listelerde hızlı açılsın diye küçük önizleme; asıl dosya değişmeden yüklenir
  if (!/^image\//.test(f.type)) return ''; try { const b = await createImageBitmap(f), o = Math.min(1, 420 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * o)); c.height = Math.max(1, Math.round(b.height * o)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close(); return c.toDataURL('image/jpeg', .72); } catch { return ''; }
}
export async function belgeYukle(sale, tur, dosyalar, yaz) {
  const hatalar = []; let satis = null, uyari = '', n = 0;
  for (const [i, f] of dosyalar.entries()) {
    yaz?.(`Yükleniyor: ${f.name} (${i + 1}/${dosyalar.length})`); if (f.size > 15 * 1048576) { hatalar.push(`${f.name}: 15 MB sınırını aşıyor.`); continue; } if (!f.size) { hatalar.push(`${f.name}: dosya boş.`); continue; }
    try { const r = await api('/satis-belge/' + encodeURIComponent(sale), { method: 'POST', body: { tur, file_name: f.name, data_url: await okuUrl(f), onizleme: await kucult(f) } }); satis = r.satis; uyari = r.uyari || uyari; n++; } catch (e) { hatalar.push(`${f.name}: ${e.message}`); }
  }
  if (n) { bildir(uyari || (n === 1 ? 'Dosya yüklendi.' : `${n} dosya yüklendi.`), { kotu: !!uyari }); haberVer(); } return { satis, hatalar };
}
async function veriAl(id) { const d = await api(`/documents/${encodeURIComponent(id)}/file`), m = String(d.data_url || '').match(/^data:([^;,]*)(;base64)?,(.*)$/s); if (!m) throw new Error('Dosya okunamadı.'); const h = m[2] ? atob(m[3]) : decodeURIComponent(m[3]); return URL.createObjectURL(new Blob([Uint8Array.from(h, c => c.charCodeAt(0))], { type: m[1] || 'application/octet-stream' })); }
/** Fotoğraflar büyük görüntüyle açılır (ok tuşlarıyla gezilir), PDF yeni sekmede, Word inerek */
export async function belgeAc(b, hepsi = [b]) {
  if (!/^image\//.test(b.dosyaTur)) { const w = /pdf/.test(b.dosyaTur) ? open('', '_blank') : null; try { const u = await veriAl(b.id); if (w) w.location = u; else { const a = document.createElement('a'); a.href = u; a.download = b.ad; a.click(); } setTimeout(() => URL.revokeObjectURL(u), 60e3); } catch (e) { w?.close(); bildir(e.message, { kotu: true }); } return; }
  const l = hepsi.filter(x => /^image\//.test(x.dosyaTur)); let i = l.findIndex(x => x.id === b.id), no = 0; const adres = new Map(), d = document.createElement('dialog'); d.className = 'dz-buyuk';
  d.innerHTML = String(html`<header><b></b><span></span><button type="button" class="dugme" data-indir>İndir</button><button type="button" class="dugme" data-kapa>Kapat</button></header><div class="dz-buyuk-ic"><button type="button" data-y="-1" aria-label="Önceki">‹</button><img alt=""><p role="status"></p><button type="button" data-y="1" aria-label="Sonraki">›</button></div>`);
  const $ = s => d.querySelector(s), goster = async () => { const x = l[i], n = ++no; $('header b').textContent = x.ad; $('header span').textContent = `${x.kim}, ${tarih(x.zaman)}${l.length > 1 ? `, ${i + 1}/${l.length}` : ''}`; d.querySelectorAll('[data-y]').forEach(y => { y.hidden = l.length < 2; }); const g = $('img'); g.src = x.onizleme || ''; g.alt = x.ad; $('p').textContent = 'Yükleniyor'; try { if (!adres.has(x.id)) adres.set(x.id, await veriAl(x.id)); if (n === no) { g.src = adres.get(x.id); $('p').textContent = ''; } } catch (e) { if (n === no) $('p').textContent = e.message; } };
  const git = y => { i = (i + y + l.length) % l.length; goster(); };
  d.addEventListener('click', e => { const y = e.target.closest('[data-y]'); if (y) git(Number(y.dataset.y)); else if (e.target.closest('[data-kapa]') || e.target === d) d.close(); else if (e.target.closest('[data-indir]') && adres.has(l[i].id)) { const a = document.createElement('a'); a.href = adres.get(l[i].id); a.download = l[i].ad; a.click(); } });
  d.addEventListener('keydown', e => { e.stopPropagation(); if (l.length > 1 && e.key === 'ArrowLeft') git(-1); if (l.length > 1 && e.key === 'ArrowRight') git(1); }); d.addEventListener('close', () => { adres.forEach(u => URL.revokeObjectURL(u)); d.remove(); }); document.body.append(d); d.showModal(); goster();
}
export const kucukler = (l, silinir) => (l.length ? html`<ul class="dz-foto">${l.map(b => html`<li><button type="button" data-ta="ac" data-belge="${b.id}" title="${b.ad}">${b.onizleme ? html`<img src="${b.onizleme}" alt="${b.ad}" loading="lazy">` : html`<span>${ikon('dosya')}${/pdf/.test(b.dosyaTur) ? 'PDF' : /word/.test(b.dosyaTur) ? 'Word' : 'Fotoğraf'}</span>`}</button><small title="${b.ad}">${b.ad}</small>${silinir ? html`<button type="button" class="dz-foto-sil" data-ta="sil" data-belge="${b.id}" aria-label="${b.ad} belgesini sil">×</button>` : ''}</li>`)}</ul>` : '');
const yukleKutu = (s, tur, ad, acik) => html`<label class="dz-birak kucuk" tabindex="0" data-birak="${tur}" data-sale="${s.id}"><input type="file" multiple hidden accept="${tur === 'tapu' ? 'image/*,application/pdf' : 'image/*,application/pdf,.docx'}">${ikon('yukle')}<span><b>${ad}</b><small>${acik}</small></span></label>`;

// ---------- bir satış: onay, sözleşme, tapu ----------
export function satisHtml(s, y, { yalnizTapu = false, daireLink = true } = {}) {
  const c = !['red', 'iptal'].includes(s.onay), hazir = s.uretilen[0];
  return html`<article class="dz-satis" data-satis="${s.id}"><header><div><b>${s.daire}</b><small>${[projeAd(s.proje), para(s.tutar, s.para), c && ASAMA[s.asama]].filter(Boolean).join(', ')}</small></div><span class="dz-rz ${ONAY[s.onay][1]}">${ONAY[s.onay][0]}</span></header>
    ${s.onay === 'red' ? html`<p class="dz-uyari">${s.not || 'Neden yazılmamış.'}</p>` : ''}
    ${c && !yalnizTapu ? html`<section><h4>Sözleşme</h4><div class="dz-dg">${s.onay === 'onayda' ? y ? html`<button type="button" class="dugme hero" data-ta="incele">İncele ve onayla</button>` : html`<p class="dz-soluk">Yönetici onaylayınca sözleşme şablondan hazırlanabilir. Dışarıda hazırlanan sözleşmeyi şimdiden yükleyebilirsiniz.</p>` : html`<button type="button" class="dugme ${hazir ? '' : 'hero'}" data-ta="hazirla">${hazir ? `Hazırlanan sözleşme (${hazir.no})` : 'Sözleşmeyi hazırla'}</button>`}</div>
      ${kucukler(s.sozlesme, true)}${yukleKutu(s, 'sozlesme', s.sozlesme.length ? 'Sözleşmeye dosya ekleyin' : 'Dışarıda hazırlanan ya da imzalı sözleşmeyi yükleyin', 'PDF, Word ya da fotoğraf')}</section>` : ''}
    ${c ? html`<section><h4>Tapu / koçan</h4>${kucukler(s.tapu, true)}${yukleKutu(s, 'tapu', s.tapu.length ? 'Yeni görsel ekleyin' : 'Tapu ya da koçan görsellerini yükleyin', 'Fotoğraf ya da PDF, birden fazla seçilebilir')}</section>` : ''}<p class="dz-hata" role="alert" data-hata></p>
    <footer>${daireLink && s.flat_id ? html`<a class="dz-link" href="/inventory/${s.flat_id}">Envanterde aç</a>` : ''}<a class="dz-link" href="/sales/${s.id}">${s.onay === 'red' ? 'Satışı düzelt' : 'Satış ve ödemeler'}</a><button type="button" class="dz-link" data-ta="incele">Satış özeti</button></footer></article>`;
}
const adimlar = t => { const i = t.adim === 'tamam' ? 4 : t.adim === 'kapandi' ? -1 : SIRA.findIndex(x => x[0] === t.adim); return i < 0 ? '' : html`<ol class="dz-adim" aria-label="Aşama: ${ADIM[t.adim]}">${SIRA.map(([k, ad], n) => html`<li class="${n < i || (k === 'teklif' && i === 0) ? 'oldu' : n === i ? 'simdi' : ''}" ${n === i ? 'aria-current="step"' : ''}>${ad}</li>`)}</ol>`; };
export function teklifHtml(t, y) {
  const kapali = ['REJECTED', 'WITHDRAWN'].includes(t.durum), bagli = new Set(t.satislar.filter(s => !['red', 'iptal'].includes(s.onay)).map(s => s.flat_id)), eksik = t.daireler.filter(d => !bagli.has(d.id));
  return html`<div class="dz-akis" data-teklif="${t.id}">${adimlar(t)}
    ${t.durum === 'PENDING_APPROVAL' ? html`<p class="dz-soluk">Teklifin indirimi yönetici onayı bekliyor. Onaylanınca sözleşmeye geçilir.</p>` : kapali ? '' : !bagli.size || eksik.length ? html`<div class="dz-dg"><button type="button" class="dugme hero" data-ta="gec">${bagli.size ? `Kalan ${eksik.length} daire için sözleşmeye geç` : 'Sözleşmeye geç'}</button>${bagli.size ? '' : html`<p class="dz-soluk">Daireler müşteriye bağlanır, envantere işlenir ve satış yönetici onayına düşer.</p>`}</div>` : ''}
    ${t.satislar.map(s => satisHtml(s, y))}</div>`;
}

// ---------- sözleşmeye geçiş ----------
/** Teklif tutarını dairelere liste fiyatı oranında böler; yuvarlama farkı son dairede */
export function paylastir(toplam, daireler) { const f = daireler.map(d => Number(d.liste) || 0), ayni = new Set(daireler.map(d => d.para)).size < 2, t = ayni && f.every(x => x > 0) ? f.reduce((a, b) => a + b, 0) : 0; let k = toplam; return daireler.map((d, i) => { const p = i === daireler.length - 1 ? k : Math.round(toplam * (t ? f[i] / t : 1 / daireler.length)); k -= p; return Math.round(p * 100) / 100; }); }
const sayi = v => { const s = String(v ?? '').replace(/[^\d,]/g, '').split(','); return s[0] ? Number(s[0] + (s[1] ? '.' + s[1].slice(0, 2) : '')) : 0; }, yaz = n => (n ? Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '');
async function gecisSor(t, bitti) {
  const bagli = new Set(t.satislar.filter(s => !['red', 'iptal'].includes(s.onay)).map(s => s.flat_id)), kalanTutar = t.tutar - t.satislar.filter(s => bagli.has(s.flat_id)).reduce((a, s) => a + s.tutar, 0);
  const secimli = !t.daireler.some(d => !bagli.has(d.id)); let l = t.daireler.filter(d => !bagli.has(d.id)), kart = null;
  if (!bagli.size) kart = (await api('/musteri-karti/' + encodeURIComponent(t.lead_id), { sessiz: true }).catch(() => null))?.plan; if (kart && Math.abs(Number(kart.bedel) - t.tutar) > 1) kart = null; // kartta kaydedilen plan bu teklifin planıysa ara ödemeleriyle kullanılır
  const bugun = yerel(Date.now()).slice(0, 10), m = modal('Sözleşmeye geç', html`<form class="dz-gecis" novalidate>${secimli ? html`<div><p class="dz-soluk">Bu teklifte envanterden seçilmiş daire yok${t.daire ? `. Teklifte yazan: ${t.daire}` : ''}.</p><div data-sec></div></div>` : ''}<div data-satir></div>
      <label class="mk2-alan"><span>Daireler müşteriye ayrılsın, son gün</span><input type="datetime-local" name="opsiyon" value="${yerel(Date.now() + 7 * 864e5).slice(0, 16)}"></label>
      ${t.taksit || t.pesinat ? html`<label class="dz-onay"><input type="checkbox" name="plan" checked><span>Ödeme takvimini de oluştur: ${[t.pesinat && para(t.pesinat, t.para) + ' peşinat', t.taksit && t.taksit + ' taksit', kart?.ara?.length && kart.ara.length + ' ara ödeme'].filter(Boolean).join(', ')}</span></label>` : ''}
      <p class="dz-hata" role="alert"></p></form>`, { genislik: 560, aciklama: `${t.musteri}, teklif ${para(t.tutar, t.para)}`, altCubuk: html`<button type="button" class="dugme" data-kapat>Vazgeç</button><button type="button" class="dugme hero" data-tamam>Sözleşmeye geç</button>` });
  const $ = s => m.kok.querySelector(s), h = $('.dz-hata'), tamam = $('[data-tamam]');
  const toplam = () => { const g = [...m.kok.querySelectorAll('[data-flat]')].reduce((a, x) => a + sayi(x.value), 0), e = $('[data-toplam]'); if (e) e.textContent = `Toplam ${para(g, t.para)}${Math.abs(g - kalanTutar) > 1 ? `, teklifte ${para(kalanTutar, t.para)}` : ''}`; };
  const satirlar = () => { const p = paylastir(kalanTutar > 0 ? kalanTutar : 0, l); $('[data-satir]').innerHTML = String(l.length ? html`<table class="dz-satir"><thead><tr><th>Daire</th><th>Satış tutarı</th></tr></thead><tbody>${l.map((d, i) => html`<tr><td><b>${d.ad}</b><small>${[projeAd(d.proje), d.liste ? 'liste ' + para(d.liste, d.para) : ''].filter(Boolean).join(', ')}</small></td><td><input inputmode="decimal" data-flat="${d.id}" aria-label="${d.ad} satış tutarı" value="${yaz(p[i])}"></td></tr>`)}</tbody></table><p class="dz-soluk" data-toplam></p>` : ''); toplam(); };
  if (secimli) daireSecici($('[data-sec]'), { proje: t.proje, degisti: x => { l = x.map(f => ({ id: f.id, ad: daireAdi(f), proje: f.project_id, liste: Number(f.list_price) || 0, para: f.list_price_currency || 'TRY' })); satirlar(); } }); satirlar();
  m.kok.addEventListener('input', e => { if (e.target.dataset.flat) toplam(); }); m.kok.addEventListener('change', e => { if (e.target.dataset.flat) e.target.value = yaz(sayi(e.target.value)); });
  const gonder = async () => {
    if (tamam.disabled) return; h.textContent = ''; const g = [...m.kok.querySelectorAll('[data-flat]')].map(x => ({ flat_id: x.dataset.flat, tutar: sayi(x.value) })); if (!g.length) { h.textContent = 'Önce daireyi seçin.'; return; }
    if ($('[name=plan]')?.checked) { const top = g.reduce((a, x) => a + x.tutar, 0); for (const x of g) { const tek = kart && g.length === 1 && Math.abs(kart.bedel - x.tutar) < 1, r = planHesapla(tek ? { ...kart, ara: kart.ara || [], sinir: 0 } : { bedel: x.tutar, pesinat: Math.round(t.pesinat * x.tutar / top), taksit: t.taksit, oran: 0, baslangic: bugun, ara: [] }); if (r.hata) { h.textContent = `Ödeme takvimi çıkarılamadı: ${r.hata} Takvimi sonra satış sayfasından da ekleyebilirsiniz; kutunun işaretini kaldırın.`; return; } x.plan = { vadeFarki: r.vadeFarki, satirlar: r.satirlar.map(s => ({ ad: s.pesinat ? 'Peşinat' : s.ara && s.taksit ? `${s.ad} + ara ödeme` : s.ad, tarih: s.tarih, tutar: s.tutar, pesinat: !!s.pesinat })) }; } }
    tamam.disabled = true; tamam.textContent = 'İşleniyor';
    try { const r = await api(`/teklif-akis/${encodeURIComponent(t.id)}/sozlesme`, { method: 'POST', body: { lead_id: t.lead_id, opsiyon: $('[name=opsiyon]').value, satirlar: g } }), not = [...r.hatalar, ...r.uyarilar]; m.kapat(); const s = r.items.find(x => x.id === t.id); bildir(not.length ? not.join(' ') : s?.adim === 'onay' ? 'Satış açıldı ve yönetici onayına düştü.' : 'Satış açıldı. Şimdi sözleşmeyi hazırlayabilirsiniz.', { kotu: !!not.length }); haberVer(); bitti(); } catch (e) { h.textContent = e.message; tamam.disabled = false; tamam.textContent = 'Sözleşmeye geç'; }
  };
  tamam.addEventListener('click', gonder); m.kok.querySelector('form').addEventListener('submit', e => { e.preventDefault(); gonder(); });
}

// ---------- olaylar ----------
/** kutu içindeki düğmeleri çalıştırır. a: { teklif(id), satis(id), tazele(), satisDegisti(satis) } */
export function bagla(kutu, a) {
  const satisId = e => e.closest('[data-satis]')?.dataset.satis, belgeBul = id => { for (const s of a.satislar()) for (const k of ['sozlesme', 'tapu']) { const b = s[k].find(x => x.id === id); if (b) return [b, s[k]]; } return []; };
  const degisti = s => (a.satisDegisti ? a.satisDegisti(s) : a.tazele());
  const yukle = async (k, d) => { if (!d.length || k.classList.contains('dz-mesgul')) return; k.classList.add('dz-mesgul'); const yz = k.querySelector('b'), eski = yz.textContent, sale = k.dataset.sale, r = await belgeYukle(sale, k.dataset.birak, d, x => { yz.textContent = x; }); k.classList.remove('dz-mesgul'); yz.textContent = eski; const i = k.querySelector('input'); if (i) i.value = ''; if (r.satis) await degisti(r.satis); if (r.hatalar.length) { const h = kutu.querySelector(`[data-satis="${CSS.escape(sale)}"] [data-hata]`); h ? h.textContent = r.hatalar.join(' ') : bildir(r.hatalar.join(' '), { kotu: true }); } };
  kutu.addEventListener('change', e => { const k = e.target.closest('[data-birak]'); if (k && e.target.type === 'file') { e.stopPropagation(); yukle(k, [...e.target.files]); } });
  kutu.addEventListener('keydown', e => { if (e.target.matches?.('[data-birak]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.querySelector('input').click(); } });
  kutu.addEventListener('dragover', e => { const k = e.target.closest('[data-birak]'); if (k && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); k.classList.add('ustunde'); } }); kutu.addEventListener('dragleave', e => e.target.closest('[data-birak]')?.classList.remove('ustunde'));
  kutu.addEventListener('drop', e => { const k = e.target.closest('[data-birak]'); if (k && e.dataTransfer?.files?.length) { e.preventDefault(); k.classList.remove('ustunde'); yukle(k, [...e.dataTransfer.files]); } });
  kutu.addEventListener('click', async e => {
    const b = e.target.closest('[data-ta]'); if (!b) return; e.stopPropagation(); const id = satisId(b);
    try { switch (b.dataset.ta) {
      case 'ac': { const [x, l] = belgeBul(b.dataset.belge); return x && await belgeAc(x, l); }
      case 'sil': { const [x] = belgeBul(b.dataset.belge); if (!x || !confirm(`“${x.ad}” silinsin mi?`)) return; const r = await api('/satis-belge/' + encodeURIComponent(x.id), { method: 'DELETE', body: {} }); bildir('Belge silindi.'); await degisti(r.satis); return haberVer(); }
      case 'gec': { const t = a.teklif(b.closest('[data-teklif]').dataset.teklif); b.disabled = true; try { return await gecisSor(t, a.bastan || a.tazele); } finally { b.disabled = false; } }
      case 'incele': b.disabled = true; try { return await (await import('./satis-ozet.js')).satisOzet(id, a.tazele); } finally { b.disabled = false; }
      case 'hazirla': { b.disabled = true; try { await (await import('./sozlesme-uret.js')).sozlesmeHazirla(id); } finally { b.disabled = false; } const z = setInterval(() => { if (document.querySelector('.szu')) return; clearInterval(z); if (kutu.isConnected) a.tazele(); }, 400); return; } // pencere kapanınca hazırlanan sürüm görünsün
    } } catch (x) { bildir(x.message, { kotu: true }); }
  });
}

// ---------- kartın Teklifler sekmesi ----------
/** alan: eski kartın teklif listesini taşıyan kutu; her teklifin altındaki [data-dz-akis] doldurulur. onceki: teklife bağlı olmayan satışlar */
export function kartKur(alan, onceki, lead, degisti, bastan) {
  let D = null, son = 0; const ciz = () => {
    if (!D) return; alan.querySelectorAll('[data-dz-akis]').forEach(e => { const t = D.items.find(x => String(x.id) === e.dataset.dzAkis), y = t ? String(teklifHtml(t, D.yonetici)) : ''; if (e.dzHtml !== y) { e.dzHtml = y; e.innerHTML = y; } });
    onceki.innerHTML = String(D.satislar.length ? html`<h3>Teklifsiz açılmış satışlar</h3>${D.satislar.map(s => satisHtml(s, D.yonetici))}` : '');
  };
  const al = async () => { const n = ++son; try { const r = await api('/teklif-akis/musteri/' + encodeURIComponent(lead.id)); if (n === son) { D = r; ciz(); } } catch (e) { if (n === son && alan.isConnected) onceki.innerHTML = String(html`<p class="dz-hata">Sözleşme bilgileri okunamadı: ${e.message}</p>`); } };
  const a = { satislar: () => [...D.items.flatMap(t => t.satislar), ...D.satislar], teklif: id => D.items.find(t => String(t.id) === id), tazele: async () => { await al(); degisti?.(); }, bastan }; bagla(alan, a); bagla(onceki, a);
  // Eski kart listeyi yeniden çizince (yeni teklif, durum değişikliği) bölümler yeniden doldurulur
  let bek = 0; new MutationObserver(() => { if ([...alan.querySelectorAll('[data-dz-akis]')].some(e => e.dzHtml === undefined)) { ciz(); clearTimeout(bek); bek = setTimeout(al, 60); } }).observe(alan, { childList: true, subtree: true }); al();
}

// ---------- Sözleşmeler sayfasındaki teklifler ----------
const SUZ = [['acik', 'Sözleşme bekleyen teklifler'], ['onay', 'Onayda'], ['sozlesme', 'Sözleşmesi hazırlanacak'], ['tapu', 'Tapu / koçan bekleyen'], ['tamam', 'Tamamlanan'], ['tumu', 'Tümü']];
const uyar = (k, t) => k === 'tumu' || (k === 'acik' ? t.adim === 'teklif' : t.adim === k);
export function sayfaKur(yer, sayfaTazele) {
  let D = null, suz = 'acik', ara = '', acik = '', n = 30, istek = 0; const k = s => String(s || '').toLocaleLowerCase('tr');
  const ciz = () => {
    const l = D.items.filter(t => !ara || k([t.musteri, t.daire, projeAd(t.proje), t.kim, ...t.satislar.map(s => s.daire)].join(' ')).includes(k(ara))), g = l.filter(t => uyar(suz, t));
    yer.querySelector('[data-tl]').innerHTML = String(html`<div class="dz-sek" role="tablist">${SUZ.map(([s, ad]) => html`<button type="button" role="tab" aria-selected="${s === suz}" data-suz="${s}">${ad} (${l.filter(t => uyar(s, t)).length})</button>`)}</div>
      ${g.length ? html`<ul class="dz-teklifler">${g.slice(0, n).map(t => html`<li class="${acik === t.id ? 'acik' : ''}"><div class="dz-teklif-bas"><button type="button" data-ac="${t.id}" aria-expanded="${acik === t.id}"><span><b>${t.musteri}</b><small>${[projeAd(t.proje), t.daire || t.satislar.map(s => s.daire).join(', ') || 'Daire yazılmamış'].filter(Boolean).join(', ')}</small></span><span><b>${para(t.tutar, t.para)}</b><small>${[t.kim, tarih(t.olustu)].filter(Boolean).join(', ')}</small></span><em class="dz-rz ${{ onay: 'sari', sozlesme: 'sari', tamam: 'yesil' }[t.adim] || ''}">${t.durum === 'PENDING_APPROVAL' ? 'İndirim onayı bekliyor' : gecti(t) && t.adim === 'teklif' ? 'Süresi doldu' : ADIM[t.adim]}</em></button><a class="dz-link" href="/leads/${t.lead_id}?sekme=teklifler">Kartı aç</a></div>${acik === t.id ? teklifHtml(t, D.yonetici) : ''}</li>`)}</ul>${g.length > n ? html`<button type="button" class="dugme" data-fazla>Daha fazla göster (${g.length - n})</button>` : ''}` : html`<p class="dz-soluk dz-yok">${ara ? 'Aramaya uyan teklif yok.' : suz === 'acik' ? 'Sözleşme bekleyen teklif yok. Müşteri kartından verilen her teklif buraya düşer.' : 'Bu bölümde teklif yok.'}</p>`}`);
  };
  const al = async () => { const i = ++istek; try { const r = await api('/teklif-akis'); if (i === istek && yer.isConnected) { D = r; ciz(); } } catch (e) { if (yer.isConnected) yer.querySelector('[data-tl]').innerHTML = String(html`<p class="dz-hata">Teklifler okunamadı: ${e.message}</p>`); } };
  yer.className = 'dz-sayfa-teklif'; yer.innerHTML = String(html`<div class="dz-ust"><h2>Teklifler</h2><input type="search" class="alan" placeholder="Müşteri, daire, danışman ara" aria-label="Tekliflerde ara"></div><div data-tl><p class="dz-soluk">Yükleniyor</p></div>`);
  bagla(yer, { satislar: () => D.items.flatMap(t => t.satislar), teklif: id => D.items.find(t => String(t.id) === id), tazele: async () => { await al(); sayfaTazele?.(); } });
  yer.addEventListener('input', e => { if (e.target.type === 'search') { ara = e.target.value; if (D) ciz(); } });
  yer.addEventListener('click', e => { const s = e.target.closest('[data-suz]'), c = e.target.closest('[data-ac]'); if (s) { suz = s.dataset.suz; n = 30; acik = ''; ciz(); } else if (c) { acik = acik === c.dataset.ac ? '' : c.dataset.ac; ciz(); yer.querySelector(`[data-ac="${CSS.escape(c.dataset.ac)}"]`)?.focus(); } else if (e.target.closest('[data-fazla]')) { n += 60; ciz(); } });
  al();
}

// ---------- envanterdeki daire sayfası ----------
export async function envanter(kok, f) {
  const once = kok.querySelector('.st-iki-sutun'); if (!once || kok.querySelector('.dz-envanter')) return; const e = document.createElement('section'); e.className = 'kart st-bolum dz-envanter'; let D = { items: [] };
  const al = async () => { try { D = await api('/daire-belge/' + encodeURIComponent(f.id)); } catch { return; } e.innerHTML = String(html`<header class="st-bolum-bas"><h2>SÖZLEŞME VE TAPU / KOÇAN</h2></header>${D.items.length ? D.items.map(s => html`<p class="dz-soluk">Müşteri: <a class="dz-link" href="/leads/${s.lead_id}?sekme=teklifler">${s.musteri}</a></p>${satisHtml(s, D.yonetici, { daireLink: false })}`) : html`<p class="soluk st-bos-metin">Bu daire için satış yok. Müşteri kartındaki teklif sözleşmeye geçince burada görünür.</p>`}`); if (!e.isConnected && once.isConnected) once.after(e); };
  bagla(e, { satislar: () => D.items, tazele: al }); await al();
}
