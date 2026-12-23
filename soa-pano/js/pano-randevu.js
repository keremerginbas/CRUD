// Randevu pencereleri: tarih ve saat sorma, sonucu (geldi, gelmedi, iptal) kaydetme. Satış panosu ile müşteri kartı birlikte kullanır.
import { api, html, durum } from './cekirdek.js';
import { modal } from './bilesen.js';
import { yerel, yerelIso, bildir, asamaVer } from './pano-ortak.js';

// Pencereyi açar; kaydedilince kaydet()'in sonucunu, vazgeçilince null verir. Kayıt başarısızsa yazılanlar pencerede kalır.
function sor(baslik, ic, { aciklama = '', dugme, kaydet }) {
  return new Promise(bitti => {
    const m = modal(baslik, html`<form class="mk2-rnd" novalidate>${ic}<p class="mk2-hata" role="alert"></p></form>`, { aciklama, genislik: 460, altCubuk: html`<button type="button" class="dugme" data-kapat>Vazgeç</button><button type="button" class="dugme birincil" data-tamam>${dugme}</button>` });
    m.kok.querySelector('.modal').classList.add('mk2-modal');
    const f = m.kok.querySelector('form'), b = m.kok.querySelector('[data-tamam]'), h = f.querySelector('.mk2-hata'); let is = null;
    const goz = new MutationObserver(() => { if (!m.kok.isConnected) { goz.disconnect(); Promise.resolve(is).then(bitti, () => bitti(null)); // kayıt sürerken kapatılırsa sonucu beklenir
      } }); goz.observe(document.body, { childList: true });
    const hata = (metin, ad) => { h.textContent = metin; if (ad) { f[ad].setAttribute('aria-invalid', 'true'); f[ad].focus(); } };
    f.addEventListener('input', e => { e.target.removeAttribute('aria-invalid'); h.textContent = ''; });
    f.addEventListener('submit', async e => { e.preventDefault(); e.stopPropagation(); if (b.disabled) return; b.disabled = true; hata(''); try { is = kaydet(Object.fromEntries(new FormData(f)), hata).then(r => r || null); if (await is) m.kapat(); } catch (x) { is = null; hata(x.message); } b.disabled = false; });
    b.addEventListener('click', () => f.requestSubmit()); f.querySelector('input:not([type=radio]), select')?.focus();
  });
}
const alan = (ad, ic, z = true) => html`<label class="mk2-alan"><span>${ad}${z ? html` <b title="Zorunlu">*</b>` : ''}</span>${ic}</label>`;
const govde = (v, a, kisi) => ({ scheduled_at: yerelIso(`${v.gun}T${v.saat}`), appointment_type: v.tur, meeting_link: a?.meeting_link || null, location_name: a?.location_name || '', assigned_user_id: a?.assigned_user_id || kisi || durum.kullanici.id, address_text: a?.address_text || '', notes: v.not.trim() });

/** Randevu tarihini ve saatini sorar, randevuyu açar ya da (mevcut verilmişse) değiştirir. Tarih ve saat zorunludur. */
export function randevuSor(leadId, { ad = '', mevcut = null, kisi = null, baslik = 'Randevu tarihi ve saati', dugme = 'Kaydet' } = {}) {
  const [g, s] = mevcut && new Date(mevcut.scheduled_at) > Date.now() ? yerel(mevcut.scheduled_at).split('T') : ['', ''];
  return sor(baslik, html`<div class="mk2-rnd-iki">${alan('Tarih', html`<input type="date" name="gun" min="${yerel(Date.now()).slice(0, 10)}" value="${g}">`)}${alan('Saat', html`<input type="time" name="saat" step="300" value="${s}">`)}</div>
    ${alan('Görüşme yeri', html`<select name="tur"><option value="OFFICE">Ofis</option><option value="ONLINE" ${mevcut?.appointment_type === 'ONLINE' ? 'selected' : ''}>Online</option></select>`)}${alan('Not', html`<input name="not" maxlength="500" value="${mevcut?.notes || ''}">`, false)}`, {
    aciklama: ad, dugme, kaydet: async (v, hata) => {
      if (!v.gun) return hata('Randevu tarihini seçin.', 'gun'); if (!v.saat) return hata('Randevu saatini seçin.', 'saat');
      const b = govde(v, mevcut, kisi); if (new Date(b.scheduled_at) <= Date.now()) return hata('Bu tarih ve saat geçti. İleri bir saat seçin.', 'saat');
      if (mevcut && new Date(mevcut.scheduled_at).getTime() === new Date(b.scheduled_at).getTime() && mevcut.appointment_type === b.appointment_type && (mevcut.notes || '') === b.notes) return mevcut;
      return await api(`/leads/${leadId}/appointments` + (mevcut ? '/' + mevcut.id : ''), { method: mevcut ? 'PATCH' : 'POST', body: b }) || b;
    } });
}
/** Müşteriyi randevu aşamasına taşır: önce tarih ve saat alınır. Vazgeçilirse hiçbir şey değişmez ve false döner. */
export async function randevuylaTasi(leadId, a, { ad = '', kisi = null } = {}) {
  const l = await api('/appointments', { sorgu: { lead_id: leadId, status: 'PLANNED', limit: 50, sort_by: 'scheduled_at', sort_dir: 'asc' } }).then(r => Array.isArray(r) ? r : r?.items || [], () => []);
  const mevcut = l.find(x => x.status === 'PLANNED' && new Date(x.scheduled_at) > Date.now()) || null;
  if (!await randevuSor(leadId, { ad, mevcut, kisi, baslik: `“${a.ad}” için tarih ve saat`, dugme: 'Kaydet ve taşı' })) return false;
  // Randevu kaydı aşamayı kendiliğinden ilerletmiş olabilir: güncel aşamadan devam edilir
  try { await asamaVer(leadId, a, (await api('/leads/' + leadId)).journey_stage); } catch (e) { throw new Error('Randevu kaydedildi ama aşama değişmedi: ' + e.message); }
  return true;
}
export const randevuGerekir = (a, simdikiTemel) => a?.temel === 'APPOINTMENT_SET' && simdikiTemel !== 'APPOINTMENT_SET';

const NEDEN = { NO_SHOW: ['no_show_reasons', [['forgot', 'Unuttu'], ['busy', 'İşi çıktı'], ['unreachable', 'Ulaşılamadı'], ['other', 'Diğer']]], CANCELLED: ['cancel_reasons', [['wants_other_time', 'Başka zaman istiyor'], ['not_interested', 'İlgilenmiyor'], ['other', 'Diğer']]] };
const durumYaz = (leadId, id, body) => api(`/leads/${leadId}/appointments/${id}/status`, { method: 'POST', body });
/** Randevunun sonucunu kaydeder. Geldi hemen yazılır; gelmedi ve iptalde neden zorunludur. */
export async function randevuSonuc(leadId, id, geldi) {
  if (geldi) { await durumYaz(leadId, id, { status: 'ATTENDED' }); bildir('Randevuya geldi olarak kaydedildi.'); return true; }
  let o = {}; try { o = await api('/appointments/flow-options') || {}; } catch { /* hazır nedenler kullanılır */ }
  const n = Object.fromEntries(Object.entries(NEDEN).map(([k, [ad, l]]) => [k, Array.isArray(o[ad]) && o[ad].length ? o[ad].map(x => [x.code, x.label]) : l]));
  const r = await sor('Randevu gerçekleşmedi', html`${alan('Ne oldu?', html`<select name="durum"><option value="NO_SHOW">Gelmedi</option><option value="CANCELLED">İptal edildi</option></select>`)}
    ${Object.entries(n).map(([k, l]) => html`<div data-neden="${k}" ${k === 'NO_SHOW' ? '' : 'hidden'}>${alan('Neden', html`<select name="${k}"><option value="">Seçin</option>${l.map(([v, ad]) => html`<option value="${v}">${ad}</option>`)}</select>`)}</div>`)}${alan('Not', html`<input name="not" maxlength="500">`, false)}`, {
    dugme: 'Kaydet', kaydet: async (v, hata) => { const kod = v[v.durum]; if (!kod) return hata('Nedenini seçin.', v.durum); await durumYaz(leadId, id, { status: v.durum, reason: kod, reason_label: n[v.durum].find(x => x[0] === kod)?.[1] || null, note: v.not.trim(), follow_up_at: null }); return true; } });
  if (r) bildir('Randevu sonucu kaydedildi.'); return Boolean(r);
}
document.addEventListener('change', e => { const f = e.target.closest?.('.mk2-rnd'); if (f && e.target.name === 'durum') f.querySelectorAll('[data-neden]').forEach(x => { x.hidden = x.dataset.neden !== e.target.value; }); });
