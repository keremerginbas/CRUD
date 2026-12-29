// Satış Kayıtları (/sales) listesinde toplu seçim: satır kutuları, tümünü seç ve seçilenlere işlem çubuğu.
// Her kayıt uygulamanın kendi satış uçlarıyla tek tek işlenir; yetki, onay kuralları ve otomasyonlar tekli işlemdekiyle aynıdır.
import { html, api, izin, git, yolAl, adSoyad, BASE } from './cekirdek.js';
import { modal } from './bilesen.js';
import { ASAMA, ODEME_BILGI, etiketBul, tapuKod, tapuEtiket, cepheEtiket, envanterAd, musteriAd, satisciAd, projeAd, bildir, onayIste, satiscilar, csvIndir, yerelZaman, yerelTarih, tarihT } from './sayfalar/satis-ortak.js';

const secili = new Map(); // satış kimliği -> müşteri adı
let anahtar = '', calisiyor = false, ilerleme = '', tumSayi = 0;

/** Seçim yalnız aynı süzgeçte yaşar: sayfa ve sıralama değişince korunur, sekme/proje/arama/filtre değişince sıfırlanır */
function suzgec() { const q = new URLSearchParams(location.search); for (const k of ['sayfa', 'sirala', 'yon']) q.delete(k); q.sort(); return q.toString(); }
// Sayfanın kendi sorgusunun karşılığı (satis-satislar.js apiSorgu)
function sorguYap() {
  const q = new URLSearchParams(location.search), o = { approval_status: ['PENDING', 'REJECTED'].includes(q.get('onay')) ? q.get('onay') : 'APPROVED', kind: q.get('tur') === 'arsa' ? 'LAND' : 'FLAT', sort_by: q.get('sirala') || 'created_at', sort_dir: q.get('yon') || 'desc' };
  for (const [k, a] of [['proje', 'project_id'], ['q', 'q'], ['asama', 'stage__in'], ['odeme', 'payment_status__in'], ['tapu', 'tapu__in'], ['satisci', 'salesperson_user_id']]) if (q.get(k)) o[a] = q.get(k);
  return o;
}
async function hepsiniAl() {
  const o = sorguYap(), l = new Map(); let off = 0;
  while (true) { const r = await api('/sales', { sorgu: { ...o, offset: off, limit: 500 } }); for (const x of r.items) l.set(x.id, x); off += r.items.length; if (!r.items.length || off >= r.total) return [...l.values()]; }
}
const onayBekleyen = () => new URLSearchParams(location.search).get('onay') === 'PENDING';
const tabloBul = () => document.querySelector('#icerik .st-tablo');
const kutular = () => [...(tabloBul()?.querySelectorAll('tbody [data-tp-kutu]') || [])];

function cubukCiz() {
  const t = tabloBul(); if (!t) return; let c = document.querySelector('.tp-cubuk');
  const l = kutular(), n = secili.size, sayfada = l.filter(k => secili.has(k.dataset.tpKutu)).length;
  for (const k of l) { k.checked = secili.has(k.dataset.tpKutu); k.disabled = calisiyor; k.closest('tr').classList.toggle('tp-secili', k.checked); }
  const h = t.querySelector('[data-tp-hepsi]'); if (h) { h.checked = !!l.length && sayfada === l.length; h.indeterminate = sayfada > 0 && sayfada < l.length; h.disabled = calisiyor; }
  if (!n) { c?.remove(); return; }
  if (!c) { c = document.createElement('div'); c.className = 'tp-cubuk'; c.setAttribute('role', 'region'); c.setAttribute('aria-label', 'Seçilen satışlar'); c.addEventListener('click', tik); t.before(c); }
  const yonet = izin('sale.manage'), onayla = onayBekleyen() && izin('sale.approve');
  c.innerHTML = String(calisiyor ? html`<b role="status">${ilerleme}</b><span class="soluk">Bitene kadar sayfayı kapatmayın.</span>` : html`<b role="status">${n} satış seçildi</b>
    ${sayfada === l.length && tumSayi > n ? html`<button type="button" class="tp-bag" data-tp="hepsi">Listedeki ${tumSayi} kaydın tümünü seç</button>` : ''}<button type="button" class="tp-bag" data-tp="temizle">Seçimi temizle</button>
    <span class="tp-islem">${onayla ? html`<button type="button" class="dugme hero" data-tp="onayla">Onayla</button><button type="button" class="dugme" data-tp="reddet">Reddet</button>` : ''}
    ${yonet ? html`<button type="button" class="dugme" data-tp="satisci">Sorumlu kişiyi değiştir</button><button type="button" class="dugme" data-tp="asama">Aşama değiştir</button>` : ''}<button type="button" class="dugme" data-tp="excel">Seçilenleri Excel'e aktar</button></span>`);
}

/** Tekli "Satış Kaydını Düzenle" penceresinin gönderdiği gövde; yalnız istenen alan değişir, kalan değerler kaydın kendisinden gelir */
function govde(s, d) {
  const sayiVer = v => (v == null || v === '' ? null : Number(v)), o = { salesperson_user_id: s.salesperson_user_id || null, facade_type: s.facade_type || null, hold_expires_at: yerelZaman(s.hold_expires_at) || null, stage: s.stage,
    payment_status: s.payment_status || null, title_deed: tapuKod(s) || 'PENDING', sale_price: sayiVer(s.sale_price), sale_price_currency: s.sale_price_currency || 'TRY', deposit_amount: sayiVer(s.deposit_amount), deposit_currency: s.deposit_currency || 'TRY', notes: s.notes || null };
  for (const k of ['optioned_at', 'deposit_at', 'contract_at', 'sold_at']) o[k] = yerelTarih(s[k]) || null;
  return { ...o, ...d };
}
async function guncelle(id, d) {
  const s = await api('/sales/' + id); if (s.stage === 'CANCELLED') throw new Error('İptal edilmiş satış değiştirilemez.');
  if (Object.entries(d).every(([k, v]) => (s[k] || null) === v)) return; // zaten istenen değerde
  await api('/sales/' + id, { method: 'PATCH', body: govde(s, d) });
}
async function calistir(ad, is, basaSar) {
  if (calisiyor) return; calisiyor = true;
  const l = [...secili], hatalar = []; let tamam = 0;
  for (const [i, [id, kim]] of l.entries()) {
    ilerleme = `${i + 1} / ${l.length} işleniyor`; cubukCiz();
    try { await is(id); tamam++; secili.delete(id); }
    catch (e) { hatalar.push([kim, e.message || 'Hata']); if (e.code === 401) { hatalar.push(['Kalanlar', 'Oturum kapandı, işlem durduruldu.']); break; } }
  }
  calisiyor = false;
  if (tamam) bildir(`${tamam} satış ${ad}`);
  if (hatalar.length) modal('Bazı satışlar işlenemedi', html`<ul class="tp-hatalar">${hatalar.map(([k, m]) => html`<li><b>${k}</b><span>${m}</span></li>`)}</ul>`, { aciklama: `${tamam} satış ${ad}, ${l.length - tamam} satış değişmedi. Değişmeyenler seçili kaldı.`, altCubuk: html`<button class="dugme hero" data-kapat>Tamam</button>` });
  if (yolAl() !== '/sales') return;
  const q = new URLSearchParams(location.search); if (basaSar) q.delete('sayfa'); git('/sales' + (q.size ? '?' + q : ''), { degistir: true });
}
function secimIste(baslik, etiket, secenekler, aciklama) {
  return new Promise(coz => {
    let son = null; const m = modal(baslik, html`<label class="st-alan"><span>${etiket}</span><select class="alan" name="deger"><option value="">Seçin</option>${secenekler.map(([k, a]) => html`<option value="${k}">${a}</option>`)}</select></label><div class="st-form-hata"></div>`, { aciklama, altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme hero" data-tamam>Uygula</button>` });
    m.kok.querySelector('[data-tamam]').addEventListener('click', () => { const v = m.kok.querySelector('[name=deger]').value; if (!v) { m.kok.querySelector('.st-form-hata').textContent = etiket + ' seçin.'; return; } son = v; m.kapat(); });
    new MutationObserver((_, o) => { if (!m.kok.isConnected) { o.disconnect(); coz(son); } }).observe(document.body, { childList: true });
  });
}
async function excel() {
  const l = (await hepsiniAl()).filter(x => secili.has(x.id));
  csvIndir('secili-satislar.csv', ['Müşteri', 'Proje', 'Envanter', 'Blok', 'Kat', 'Etap', 'Satışçı', 'Aşama', 'Ödeme Bilgisi', 'Tapu', 'Daire Tipi', 'Cephe', 'Satış Tutarı', 'Para Birimi', 'Kapora', 'Tarih'],
    l.map(x => [musteriAd(x), projeAd(x.project_id), envanterAd(x), x.flat_block, x.flat_floor_label, x.flat_etap, satisciAd(x), etiketBul(ASAMA, x.stage), x.payment_status ? etiketBul(ODEME_BILGI, x.payment_status) : '', tapuEtiket(x), x.flat_unit_type || x.unit_type, cepheEtiket(x), x.sale_price, x.sale_price_currency, x.deposit_amount, tarihT(x.sold_at || x.contract_at || x.deposit_at || x.optioned_at || x.created_at)]));
  bildir(`${l.length} satış aktarıldı`);
}
async function tik(e) {
  const b = e.target.closest('[data-tp]'); if (!b || calisiyor) return; const n = secili.size, bas = anahtar;
  try {
    switch (b.dataset.tp) {
      case 'temizle': secili.clear(); return cubukCiz();
      case 'hepsi': { b.disabled = true; const l = await hepsiniAl(); if (bas !== anahtar) return; for (const x of l) secili.set(x.id, musteriAd(x)); return cubukCiz(); }
      case 'excel': b.disabled = true; await excel(); return cubukCiz();
      case 'onayla': { const r = await onayIste(`${n} satışı onayla`, 'Onaylanan satışlar tahsilat, alacak ve finans akışlarına dahil olur; daireler satış aşamasına göre işaretlenir.', { dugme: `${n} satışı onayla`, notEtiket: 'Onay notu (opsiyonel)' }); if (r && bas === anahtar) await calistir('onaylandı', id => api(`/sales/${id}/approve`, { method: 'POST', body: r }), true); return; }
      case 'reddet': { const r = await onayIste(`${n} satışı reddet`, 'Reddedilen satışların ödemeleri iptal edilir ve daireleri serbest kalır. Gerekçe hepsine yazılır.', { dugme: `${n} satışı reddet`, tehlike: true, notEtiket: 'Ret gerekçesi', notZorunlu: true }); if (r && bas === anahtar) await calistir('reddedildi', id => api(`/sales/${id}/reject`, { method: 'POST', body: r }), true); return; }
      case 'satisci': { const v = await secimIste('Sorumlu kişiyi değiştir', 'Yeni sorumlu kişi', (await satiscilar()).map(u => [u.id, adSoyad(u)]), `Seçilen ${n} satışın sorumlu kişisi değişecek.`); if (v && bas === anahtar) await calistir('güncellendi', id => guncelle(id, { salesperson_user_id: v })); return; }
      // Opsiyon, her satış için ayrı bitiş tarihi ister; tek tek düzenlenir
      case 'asama': { const v = await secimIste('Aşama değiştir', 'Aşama', ASAMA.filter(([k]) => k !== 'OPTIONED'), `Seçilen ${n} satışın aşaması değişecek; dairelerin durumu da buna göre işaretlenir.`); if (v && bas === anahtar) await calistir('güncellendi', id => guncelle(id, { stage: v })); }
    }
  } catch (x) { bildir(x.message || 'Hata'); cubukCiz(); }
}

/** Sayfa her çizildiğinde kutuları yerleştirir */
function topluSecim() {
  if (yolAl() !== '/sales') { if (!calisiyor && secili.size) secili.clear(); return; }
  const t = tabloBul(), tr = t?.querySelector('thead tr'); if (!tr || t.dataset.tpHazir) return; t.dataset.tpHazir = '1';
  const y = suzgec(); if (y !== anahtar) { anahtar = y; if (!calisiyor) secili.clear(); }
  const satirlar = [...t.querySelectorAll('tbody tr[data-satis]')]; if (!satirlar.length) return;
  tumSayi = Number((t.querySelector('.ml-alt span')?.textContent.split('/')[1] || '').replace(/\D/g, '')) || satirlar.length;
  const kutu = (etiket, oz) => String(html`<label class="tp-kutu"><input type="checkbox" aria-label="${etiket}"></label>`).replace('<input', `<input ${oz}`);
  const th = document.createElement('th'); th.className = 'tp-hucre'; th.innerHTML = kutu('Bu sayfadakilerin tümünü seç', 'data-tp-hepsi'); tr.prepend(th);
  let sonuncu = -1;
  satirlar.forEach((s, i) => {
    const td = document.createElement('td'), ad = s.querySelector('td a')?.textContent.trim() || 'Satış'; td.className = 'tp-hucre'; td.innerHTML = kutu(ad + ' satışını seç', 'data-tp-kutu'); s.prepend(td);
    const k = td.querySelector('input'); k.dataset.tpKutu = s.dataset.satis;
    td.addEventListener('click', e => { // satıra tıklama satış sayfasını açar; kutu hücresi açmaz
      e.stopPropagation(); if (e.target !== k) return;
      const [a, b] = e.shiftKey && sonuncu >= 0 ? [Math.min(sonuncu, i), Math.max(sonuncu, i)] : [i, i];
      for (let j = a; j <= b; j++) { const r = satirlar[j], id = r.dataset.satis; k.checked ? secili.set(id, r.querySelector('td a')?.textContent.trim() || 'Satış') : secili.delete(id); }
      sonuncu = i; cubukCiz();
    });
  });
  th.querySelector('input').addEventListener('change', e => { for (const s of satirlar) e.target.checked ? secili.set(s.dataset.satis, s.querySelector('td a')?.textContent.trim() || 'Satış') : secili.delete(s.dataset.satis); cubukCiz(); });
  cubukCiz();
}
const stil = document.createElement('link'); stil.rel = 'stylesheet'; stil.href = `${BASE}/css/satis-toplu.css`; stil.dataset.stil = 'satis-toplu'; document.head.append(stil);
let bek = 0; new MutationObserver(() => { if (!bek) bek = requestAnimationFrame(() => { bek = 0; topluSecim(); }); }).observe(document.body, { childList: true, subtree: true }); topluSecim();
