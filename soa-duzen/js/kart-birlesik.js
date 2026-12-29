// Birleşik müşteri kartının ekleri: kişi özeti, dosya bölümü ve eski karttan taşınan sekmeler (Konuşma, Teklifler, Ödemeler, Dosyalar, Yolculuk, Müşteri detayı).
// Eski kartın kendi kodu kartın içine kurulur; ikinci bir kart ya da ikinci bir kural yoktur.
import { html, api, durum, adSoyad, tarih, yolAl, izin } from './cekirdek.js';
import { ikon } from './ikon.js';
import { bildir, projeAdi } from './pano-ortak.js';

const dizi = v => Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : [];
const eskiKart = () => import('./sayfalar/kisi-karti.js');
if (!document.querySelector('link[data-stil="soa-duzen"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../css/soa-duzen.css', import.meta.url).href; l.dataset.stil = 'soa-duzen'; document.head.append(l); }

export const SEKME = [['akis', 'Akış'], ['konusma', 'Konuşma'], ['daire', 'Daireler'], ['teklifler', 'Teklifler'], ['plan', 'Ödeme planı'], ['odemeler', 'Ödemeler'], ['dosyalar', 'Dosyalar'], ['arama', 'Aramalar'], ['detay', 'Müşteri detayı'], ['yolculuk', 'Yolculuk']];
const GOMULU = new Set(['konusma', 'teklifler', 'odemeler', 'dosyalar', 'detay', 'yolculuk']);
export const gomuluMu = s => GOMULU.has(s);
// Eski kartın sekme adları ve adresteki ?sekme= değerleri
export const sekmeCevir = s => ({ daireler: 'daire', notlar: 'akis', sozlesme: 'teklifler' })[s] || (SEKME.some(x => x[0] === s) ? s : null);

// ---------- kişi özeti ----------
const once = t => { const g = Math.floor((Date.now() - new Date(t)) / 864e5); return g < 1 ? 'bugün' : g === 1 ? 'dün' : g < 60 ? `${g} gün önce` : g < 730 ? `${Math.floor(g / 30.4)} ay önce` : `${Math.floor(g / 365)} yıl önce`; };
const gun = t => t ? `${tarih(t)}, ${once(t)}` : '';
const GORUSME = [[/^CALL_REACHED$/, 'Telefonla görüşüldü'], [/^APPOINTMENT_(ATTENDED|COMPLETED)$/, 'Randevuya geldi'], [/^WHATSAPP(_MESSAGE_RECEIVED)?$/, 'WhatsApp']];
function sonGorusme(V) {
  const l = V.olaylar.map(e => ({ t: e.occurred_at || e.created_at, ad: GORUSME.find(g => g[0].test(e.event_type))?.[1] })).filter(x => x.ad && x.t);
  for (const m of V.mesajlar) if (String(m.direction).toLowerCase() === 'inbound') l.push({ t: m.created_at, ad: 'Müşteri yazdı' });
  return l.sort((a, b) => new Date(b.t) - new Date(a.t))[0];
}
async function ihtiyac(id) {
  const [q, m] = await Promise.all([api(`/leads/${id}/qualification`, { sessiz: true }).catch(() => null), import('./sayfalar/kisi-karti-ortak.js')]), v = q?.values || {};
  return m.nitelikAlanlari(q).map(f => [f.label, f.type === 'AMOUNT_RANGE' ? m.butceMetni(v[f.key]) : f.options?.find(o => o.value === v[f.key])?.label || v[f.key]]).filter(x => x[1]);
}
function ozetHtml(V, n, iht) {
  const l = V.lead, g = sonGorusme(V), ar = V.olaylar.filter(e => /^CALL_(REACHED|NOT_REACHED|ATTEMPTED)$/.test(e.event_type)).length;
  const ana = n.form ? `${n.form} formu` : n.kaynak || (n.tavsiye ? 'Tavsiye' : n.kampanya || n.kanal), alt = [n.form && n.kaynak, n.tavsiye && 'Tavsiye eden: ' + n.tavsiye, ana !== n.kampanya && n.kampanya && 'Kampanya: ' + n.kampanya, n.reklam && 'Reklam: ' + n.reklam, ana !== n.kanal && n.kanal].filter(Boolean);
  const sorumlu = adSoyad(durum.kullanicilar.find(u => u.id === l.sales_assigned_user_id) || l.sales_assigned_user);
  const s = [['İlk geliş', gun(l.created_at)], ['İlgilendiği proje', projeAdi(l.project_id) || 'Seçilmedi'], ['Sorumlu', sorumlu || 'Atanmamış'], ['Son görüşme', g ? `${g.ad}, ${once(g.t)}` : 'Henüz görüşülmedi'], ['Arama', ar ? `${ar} kez arandı` : 'Hiç aranmadı'],
    ...(V.ilgiler.length ? [['İlgilendiği daire', V.ilgiler.slice(0, 3).map(i => i.label || i.flat?.name || 'Daire').join(', ')]] : []), ...(l.contact?.city ? [['Şehir', l.contact.city]] : []), ...(l.contact?.occupation ? [['Meslek', l.contact.occupation]] : []), ...iht, ...n.cevaplar];
  return html`<section class="dz-ozet" aria-label="Kişi özeti"><div class="dz-nereden ${ana ? '' : 'bos'}"><span>Nereden geldi</span><b>${ana || 'Kaynağı yazılmamış'}</b>${alt.length ? html`<small>${alt.join(', ')}</small>` : ''}${!ana && izin('lead.update') ? html`<button type="button" class="mk2-link" data-dz="duzenle">Kaynağı yazın</button>` : ''}</div>
    <dl>${s.map(([a, d]) => html`<div><dt>${a}</dt><dd>${d}</dd></div>`)}</dl></section>`;
}
async function ozetKur(e, V) {
  const id = V.lead.id;
  if (V.dzOzet?.id === id) e.innerHTML = String(ozetHtml(V, V.dzOzet.n, V.dzOzet.iht));
  const bos = { kaynak: '', kampanya: V.lead.campaign_name || '', kanal: '', form: '', reklam: '', cevaplar: [] };
  const [n, iht] = await Promise.all([api('/musteri-ozet/' + id, { sessiz: true }).catch(() => bos), ihtiyac(id).catch(() => [])]);
  V.dzOzet = { id, n, iht }; if (e.isConnected) e.innerHTML = String(ozetHtml(V, n, iht));
}

// ---------- Teklifler sekmesindeki dosyalar ----------
const MB = 1048576, ENCOK = 15;
const boy = d => { const b = Number(d.file_size || d.size_bytes || d.size); return b ? b < MB ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / MB).toFixed(1).replace('.', ',') + ' MB' : ''; };
async function dosyaKur(e, V) {
  const id = V.lead.id; let l = null, hata = '';
  const ciz = () => { e.innerHTML = String(html`<div class="mk2-bas"><h3>PDF ve dosyalar</h3></div>
    ${html`<label class="dz-birak" tabindex="0"><input type="file" multiple hidden>${ikon('yukle')}<span><b>PDF ya da dosya ekleyin</b><small>Tıklayıp seçin ya da buraya sürükleyin. Dosya başına en çok ${ENCOK} MB.</small></span></label>`}
    ${hata ? html`<p class="mk2-hata" role="alert">${hata}</p>` : ''}
    ${l === null ? html`<p class="mk2-bos">Yükleniyor</p>` : l.length ? html`<ul class="mk2-liste">${l.map(d => html`<li><div><b>${d.file_name || 'Dosya'}</b><span>${[tarih(d.created_at), boy(d), adSoyad(durum.kullanicilar.find(u => u.id === d.uploaded_by_id) || d.uploaded_by)].filter(Boolean).join(', ')}</span></div><button type="button" class="mk2-link" data-dz-ac="${d.id}">Aç</button><button type="button" class="mk2-link" data-dz-sil="${d.id}">Sil</button></li>`)}</ul>` : html`<p class="mk2-bos">Bu müşteriye henüz dosya eklenmedi.</p>`}`); };
  const al = async () => { try { l = dizi(await api('/documents', { sorgu: { lead_id: id, limit: 500 } })).filter(d => d.is_active !== false).sort((a, b) => a.created_at < b.created_at ? 1 : -1); } catch (x) { l ||= []; hata = 'Dosyalar okunamadı: ' + x.message; } if (e.isConnected) ciz(); };
  const yukle = async dosyalar => {
    const h = []; hata = ''; e.classList.add('dz-yukleniyor');
    for (const [i, f] of dosyalar.entries()) {
      const s = e.querySelector('.dz-birak b'); if (s) s.textContent = `Yükleniyor: ${f.name} (${i + 1}/${dosyalar.length})`;
      if (f.size > ENCOK * MB) { h.push(`${f.name}: ${ENCOK} MB sınırını aşıyor.`); continue; } if (!f.size) { h.push(`${f.name}: dosya boş.`); continue; }
      try { const data_url = await new Promise((ok, red) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => red(new Error('dosya okunamadı')); r.readAsDataURL(f); }); await api(`/leads/${id}/documents`, { method: 'POST', body: { file_name: f.name, file_type: f.type, data_url, folder_id: null } }); } catch (x) { h.push(`${f.name}: ${x.message}`); }
    }
    e.classList.remove('dz-yukleniyor'); hata = h.join(' '); const n = dosyalar.length - h.length; if (n) bildir(n === 1 ? 'Dosya eklendi.' : `${n} dosya eklendi.`); await al();
  };
  e.addEventListener('change', x => { x.stopPropagation(); if (x.target.type === 'file' && x.target.files.length) yukle([...x.target.files]); });
  e.addEventListener('keydown', x => { if ((x.key === 'Enter' || x.key === ' ') && x.target.classList.contains('dz-birak')) { x.preventDefault(); x.target.querySelector('input').click(); } });
  e.addEventListener('dragover', x => { if (x.dataTransfer?.types?.includes('Files')) { x.preventDefault(); e.querySelector('.dz-birak')?.classList.add('ustunde'); } });
  e.addEventListener('dragleave', x => { if (!e.contains(x.relatedTarget)) e.querySelector('.dz-birak')?.classList.remove('ustunde'); });
  e.addEventListener('drop', x => { if (x.dataTransfer?.files?.length) { x.preventDefault(); yukle([...x.dataTransfer.files]); } });
  e.addEventListener('click', async x => {
    const a = x.target.closest('[data-dz-ac]'), s = x.target.closest('[data-dz-sil]');
    if (a) { try { await (await import('./sayfalar/satis-ortak.js')).belgeAc(a.dataset.dzAc); } catch (y) { bildir(y.message, { kotu: true }); } }
    if (s && confirm(`“${l.find(d => String(d.id) === s.dataset.dzSil)?.file_name || 'Dosya'}” silinsin mi?`)) { try { await api(`/leads/${id}/documents/${s.dataset.dzSil}`, { method: 'DELETE', body: {} }); bildir('Dosya silindi.'); } catch (y) { bildir(y.message, { kotu: true }); } await al(); }
  });
  ciz(); await al();
}

// Teklifler sekmesi: her teklifin altında sözleşme ve tapu/koçan adımları; en altta PDF ve dosyalar, varsa eski yöntemle hazırlanmış sözleşme dosyaları
function teklifEk(g, V, a) {
  const o = document.createElement('div'), d = document.createElement('div'), e = document.createElement('div'); o.className = 'dz-onceki'; d.className = 'dz-ekler'; g.after(o, d, e);
  import('./teklif-akis.js').then(m => m.kartKur(g, o, V.lead, a.degisti, () => { a.sekme('teklifler'); a.degisti(); })).catch(x => { o.textContent = 'Sözleşme adımları açılamadı: ' + x.message; }); dosyaKur(d, V);
  if (window.soaSatis) api('/satis-dosya/musteri/' + V.lead.id, { sessiz: true }).then(r => { if (!r?.items?.length || !e.isConnected) return; e.className = 'dz-eski-dosya'; window.soaSatis.musteri(e, { lead: V.lead, plan: null, degisti: () => a.degisti() }); }).catch(() => {});
}

// ---------- kart her çizildiğinde ----------
// a: { sekme(ad), degisti(), kapat() }
export function ekKur(kutu, V, a) {
  if (V.yeni) return; const o = kutu.querySelector('[data-dz-ozet]'), d = kutu.querySelector('[data-dz-dosya]'), g = kutu.querySelector('[data-dz-gomulu]');
  if (o && !o.dataset.kuruldu) { o.dataset.kuruldu = '1'; ozetKur(o, V); }
  if (d && !d.dataset.kuruldu) { d.dataset.kuruldu = '1'; dosyaKur(d, V); }
  if (g && !g.dataset.kuruldu) { g.dataset.kuruldu = '1'; if (V.sekme === 'teklifler') teklifEk(g, V, a); eskiKart().then(m => m.gomulu(g, V.lead.id, V.sekme, a)).catch(x => { if (g.isConnected) g.innerHTML = String(html`<p class="mk2-bos">Bölüm açılamadı: ${x.message}</p>`); }); }
}
export async function ekEylem(ad, dugme, id, a) {
  dugme.disabled = true;
  try {
    await (await eskiKart()).eylem(ad, dugme, id, a);
    // Silme gibi işlemler başka sayfaya götürürse yandan açılan kart arkada kalmasın
    if (a.kapat) { const y = yolAl(), z = setInterval(() => { if (!dugme.isConnected && !document.querySelector('.mk2-yan')) clearInterval(z); else if (yolAl() !== y) { clearInterval(z); a.kapat(); } }, 250); setTimeout(() => clearInterval(z), 10 * 60e3); }
  } catch (x) { bildir(x.message, { kotu: true }); } finally { dugme.disabled = false; }
}
export async function panelAc(id, neden, a) { try { await (await eskiKart()).panel(id, neden, a); } catch (x) { bildir(x.message, { kotu: true }); } }
