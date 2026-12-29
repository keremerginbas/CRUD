// Açılır daire listesi: envanterdeki bütün daireler gelir, birden fazlası işaretlenebilir. Müşteri kartındaki teklif, daire ekleme ve sunum pencerelerinde kullanılır.
import { html, api, durum, para, stil } from './cekirdek.js';
import { ikon } from './ikon.js';
import { DAIRE_DURUM, daireDurumKod, etiketBul, projeAd } from './sayfalar/satis-ortak.js';

const satildi = f => /^SOLD/.test(f.status || '');
const sira = (a, b) => String(a || '').localeCompare(String(b || ''), 'tr', { numeric: true });
export const daireAdi = f => f.name || (f.identity_no ? f.identity_no + (f.unit_no && !f.identity_no.includes(f.unit_no) ? ' / ' + f.unit_no : '') : [f.block, f.unit_no].filter(Boolean).join(' ')) || 'Daire';
const tamAd = (f, proje) => [f.project_id !== proje && projeAd(f.project_id), daireAdi(f), f.unit_type].filter(Boolean).join(' ');
async function hepsi(project_id) {
  const l = []; for (;;) { const r = await api('/flats', { sorgu: { project_id: project_id || undefined, limit: 500, offset: l.length } }); l.push(...(r.items || [])); if (!r.items?.length || l.length >= (r.total ?? 0)) break; }
  return l.sort((a, b) => sira(projeAd(a.project_id), projeAd(b.project_id)) || sira(a.block, b.block) || sira(daireAdi(a), daireAdi(b)));
}
let no = 0;
// a: { proje, ilgi: [flat_id], ekli: true ise ilgidekiler seçilemez, degisti(secilenler) }
export function daireSecici(yer, a = {}) {
  stil('soa-duzen'); const kimlik = 'dz-daire-' + ++no, ilgi = new Set(a.ilgi || []), sec = new Map(); let proje = a.proje || '', liste = null, hata = '', istek = 0;
  yer.classList.add('dz-daire');
  yer.innerHTML = String(html`<button type="button" class="alan dz-daire-ac" aria-expanded="false" aria-controls="${kimlik}"><span>Daire seçin</span>${ikon('asagi')}</button>
    <div class="dz-daire-panel" id="${kimlik}" hidden><div class="dz-daire-ust"><input class="alan" type="search" placeholder="Blok, no ya da tip arayın" aria-label="Dairelerde ara" autocomplete="off"><select class="alan" aria-label="Proje"><option value="">Tüm projeler</option>${durum.projeler.map(p => html`<option value="${p.id}" ${p.id === proje ? 'selected' : ''}>${p.name}</option>`)}</select></div>
      <div class="dz-daire-liste"></div><div class="dz-daire-alt"><span role="status"></span><button type="button" class="dugme mini" data-tamam>Tamam</button></div></div><div class="dz-daire-secilen"></div>`);
  const $ = s => yer.querySelector(s), ac = $('.dz-daire-ac'), panel = $('.dz-daire-panel'), ara = $('input[type=search]'), ps = $('select');
  const satir = f => { const ekli = a.ekli && ilgi.has(f.id), kapali = ekli || satildi(f), d = etiketBul(DAIRE_DURUM, daireDurumKod(f)); return html`<label class="${kapali ? 'kapali' : ''}"><input type="checkbox" value="${f.id}" ${sec.has(f.id) ? 'checked' : ''} ${kapali ? 'disabled' : ''}><span><b>${daireAdi(f)}</b><small>${[f.unit_type, f.floor_label, f.sqm_gross ? f.sqm_gross + ' m²' : '', f.list_price ? para(f.list_price, f.list_price_currency) : 'fiyat yok'].filter(Boolean).join(', ')}</small></span><em class="${f.status && f.status !== 'AVAILABLE' ? 'dolu' : ''}">${ekli ? 'Zaten ekli' : ilgi.has(f.id) ? 'İlgilendiği' : d}</em></label>`; };
  const listeCiz = () => {
    const q = ara.value.trim().toLocaleLowerCase('tr').split(/\s+/).filter(Boolean), y = $('.dz-daire-liste');
    if (hata) { y.innerHTML = String(html`<p>${hata}</p>`); return; } if (!liste) { y.innerHTML = '<p>Daireler yükleniyor</p>'; return; }
    const l = liste.filter(f => { const m = [projeAd(f.project_id), f.block, daireAdi(f), f.unit_no, f.unit_type, f.floor_label].join(' ').toLocaleLowerCase('tr'); return q.every(k => m.includes(k)); });
    const gr = new Map(); for (const f of l) { const k = [!proje && projeAd(f.project_id), f.block || 'Blok yazılmamış'].filter(Boolean).join(', '); gr.has(k) ? gr.get(k).push(f) : gr.set(k, [f]); }
    y.innerHTML = String(l.length ? html`${[...gr].map(([k, d]) => html`<fieldset><legend>${k} (${d.length})</legend>${d.map(satir)}</fieldset>`)}` : html`<p>${liste.length ? 'Aramaya uyan daire yok.' : 'Bu projede kayıtlı daire yok.'}</p>`);
    $('[role=status]').textContent = `${l.length} daire`;
  };
  const secCiz = () => {
    ac.querySelector('span').textContent = sec.size ? `${sec.size} daire seçildi` : 'Daire seçin';
    $('.dz-daire-secilen').innerHTML = String(html`${[...sec.values()].map(f => html`<span>${daireAdi(f)}<button type="button" data-cikar="${f.id}" aria-label="${daireAdi(f)} seçimini kaldır">×</button></span>`)}`);
  };
  const degisti = () => { secCiz(); a.degisti?.([...sec.values()]); yer.dispatchEvent(new Event('change', { bubbles: true })); };
  const yukle = async () => { const n = ++istek; liste = null; hata = ''; listeCiz(); try { const l = await hepsi(proje); if (n === istek) liste = l; } catch (e) { if (n === istek) hata = 'Daireler okunamadı: ' + e.message; } if (n === istek) listeCiz(); };
  const goster = x => { panel.hidden = !x; ac.setAttribute('aria-expanded', x); if (x) { if (!liste) yukle(); ara.focus({ preventScroll: true }); panel.scrollIntoView({ block: 'nearest' }); } };
  ac.addEventListener('click', () => goster(panel.hidden)); $('[data-tamam]').addEventListener('click', () => { goster(false); ac.focus(); });
  ara.addEventListener('input', e => { e.stopPropagation(); listeCiz(); }); ara.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); goster(false); ac.focus(); } });
  ps.addEventListener('change', e => { e.stopPropagation(); proje = ps.value; yukle(); });
  $('.dz-daire-liste').addEventListener('change', e => { e.stopPropagation(); const f = liste.find(x => String(x.id) === e.target.value); if (!f) return; e.target.checked ? sec.set(f.id, f) : sec.delete(f.id); degisti(); });
  yer.addEventListener('click', e => { const b = e.target.closest('[data-cikar]'); if (!b) return; for (const k of sec.keys()) if (String(k) === b.dataset.cikar) sec.delete(k); listeCiz(); degisti(); });
  return { secilen: () => [...sec.values()], cikar: id => { sec.delete(id); ilgi.add(id); listeCiz(); secCiz(); } };
}
const ilgiler = V => (V.ilgiler || []).map(i => i.flat_id).filter(Boolean);
const yaziyaBagla = (V, giris, ek) => { let son = ''; return l => { const y = l.map(f => tamAd(f, V.lead.project_id)).join(', '); if (l.length || giris.value === son) giris.value = y; son = y; ek?.(l); }; };

// Yeni teklif: seçilen dairelerin adı teklife yazılır, liste fiyatları toplanır
export function teklifDaire(m, V) {
  const f = m.form, bilgi = m.kok.querySelector('[data-dz-toplam]'); let yazilan = '';
  m.dzTeklif = daireSecici(m.kok.querySelector('[data-dz-daire]'), { proje: V.lead.project_id, ilgi: ilgiler(V), degisti: yaziyaBagla(V, f.unit_label, l => {
    const birim = [...new Set(l.map(x => x.list_price_currency || 'TRY'))], eksik = l.filter(x => !(Number(x.list_price) > 0)), olur = l.length && !eksik.length && birim.length === 1 && [...f.currency.options].some(o => o.value === birim[0]);
    if (olur) { yazilan = f.list_price.value = String(l.reduce((t, x) => t + Number(x.list_price), 0)); f.currency.value = birim[0]; } else if (f.list_price.value === yazilan) yazilan = f.list_price.value = '';
    bilgi.textContent = !l.length ? '' : olur ? `${l.length > 1 ? l.length + ' dairenin liste fiyatı toplamı' : 'Liste fiyatı'}: ${para(Number(yazilan), birim[0])}` : eksik.length ? `Fiyatı girilmemiş daire var (${eksik.map(daireAdi).join(', ')}). Liste fiyatını elle yazın.` : 'Seçilen dairelerin para birimleri farklı. Liste fiyatını elle yazın.';
    f.dispatchEvent(new Event('input', { bubbles: true }));
  }) });
}
export const sunumDaire = (m, V) => daireSecici(m.kok.querySelector('[data-dz-daire]'), { proje: V.lead.project_id, ilgi: ilgiler(V), degisti: yaziyaBagla(V, m.kok.querySelector('[name=liked_unit]')) });
export const ilgiDaire = (m, V) => (m.dzDaire = daireSecici(m.kok.querySelector('[data-dz-daire]'), { proje: V.lead.project_id, ilgi: ilgiler(V), ekli: true }));
// Daire ekle: seçilen her daire ayrı kayıt olur. Biri yazılamazsa pencere açık kalır, yazılanlar seçimden düşer.
export async function ilgiKaydet(m, V, v, yaz, bildir) {
  const l = m.dzDaire.secilen(), govde = { project_id: v.project_id, flat_id: '', label: v.label, unit_type: v.unit_type, note: v.note }; let n = 0, kaldi = 0;
  for (const f of l) { const r = await yaz(`/leads/${V.lead.id}/interests`, { ...govde, project_id: f.project_id, flat_id: f.id, label: daireAdi(f), unit_type: '' }); if (r) { n++; m.dzDaire.cikar(f.id); } else kaldi++; }
  if (v.label.trim() && !kaldi) { if (await yaz(`/leads/${V.lead.id}/interests`, govde)) n++; else kaldi++; }
  if (n) { bildir(n === 1 ? 'Daire eklendi' : `${n} daire eklendi`); V.tazele(); }
  return !kaldi;
}
