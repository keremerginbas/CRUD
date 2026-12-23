// Satış ekranı ile müşteri kartının ortak parçaları.
import { api, durum, telefon, adSoyad, BASE } from './cekirdek.js';

// Aşamalar: ad, altındaki yapılacak iş, kart taşınınca verilecek süreç aşaması, kaç gün sonra "gecikti" sayılacağı, şerit rengi.
export const ASAMALAR = [
  { k: 'NEW_LEAD', ad: 'Yeni', hedef: 'NEW', gec: 1, renk: '#075582' },
  { k: 'UNREACHED', ad: 'Ulaşılamadı', hedef: 'DROPPED_UNREACHABLE', gec: 3, renk: '#6b7380' },
  { k: 'CONTACTED', ad: 'Görüşüldü', hedef: 'CONTACTED', gec: 3, renk: '#2f7ba6' },
  { k: 'APPOINTMENT_SET', ad: 'Randevu', hedef: 'APPOINTMENT_BOOKED', gec: 5, renk: '#666bab' },
  { k: 'CAME_TO_OFFICE', ad: 'Ofise geldi', hedef: 'APPOINTMENT_DONE', gec: 3, renk: '#a5671a' },
  { k: 'OFFER_MADE', ad: 'Teklif', hedef: 'OFFER_MADE', gec: 3, renk: '#3a8573' },
  { k: 'SALE_COMPLETED', ad: 'Satış', hedef: null, gec: Infinity, renk: '#15584e' },
  { k: 'LOST', ad: 'Olumsuz', hedef: 'LOST', gec: Infinity, renk: '#a31337' },
];
for (const a of ASAMALAR) { a.temel = a.k; a.aciklama = ''; }
const SISTEM = ASAMALAR.map(a => ({ ...a }));
export const asama = k => ASAMALAR.find(a => a.k === k);
// Yöneticinin verdiği ad, renk, açıklama ve eklediği aşamalar. Eklenen aşama bir sistem aşamasına (temel) bağlıdır; raporlar onu temelde sayar.
export async function statuYukle() {
  let l = []; try { l = (await api('/musteri-karti/statuler')).items || []; } catch { return; }
  const y = l.map(x => ({ ...SISTEM.find(a => a.k === x.temel), k: x.id, ad: x.ad, renk: x.renk, aciklama: x.aciklama || '', temel: x.temel })).filter(a => a.gec);
  if (y.length) ASAMALAR.splice(0, ASAMALAR.length, ...y);
}
export const ozelAsamaVar = () => ASAMALAR.some(a => a.k !== a.temel);
// Müşterinin bulunduğu aşama: eklenen aşamaya konmuşsa ve hâlâ onun temelindeyse o, değilse sistem aşaması
export const asamaBul = (journey, statu) => { const a = statu && asama(statu); return a && a.temel === journey ? a : asama(journey); };
// Müşteriyi aşamaya taşır. journey: şu anki sistem aşaması; hedef: gerekirse verilecek süreç aşaması (geri alırken eskisi)
export async function asamaVer(id, a, journey, hedef = a.hedef) {
  if (a.temel !== journey) await api(`/leads/${id}/stage`, { method: 'POST', body: { pipeline_stage: hedef } });
  if (ozelAsamaVar()) await api(`/musteri-karti/${id}/statu`, { method: 'POST', body: { statu: a.k } });
}
// Renkli zeminde okunan yazı rengi
export function yaziRengi(hex) { const [r, g, b] = [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b > .3 ? '#24252a' : '#fff'; }

export const rakam = v => String(v ?? '').replace(/\D/g, '');
// Facebook'tan telefonsuz gelen kayıtlarda telefon alanında 15-17 haneli Facebook numarası durur; o, telefon değildir.
export function gercekTel(g) {
  const d = rakam(g);
  if (/^90/.test(d)) return /^90[2-5]\d{9}$/.test(d) ? d : '';
  return d.length >= 8 && d.length <= 14 ? d : '';
}
// Formda yazılanı kayıt biçimine çevirir: 0532…, 532…, 90532… ve +44… kabul edilir. Geçersizse boş döner.
export function telOku(v) {
  const s = String(v ?? '').trim(); let d = rakam(s);
  if (s.startsWith('+') || s.startsWith('00')) d = d.replace(/^00/, '');
  else if (/^0[2-5]\d{9}$/.test(d)) d = '9' + d;
  else if (/^[2-5]\d{9}$/.test(d)) d = '90' + d;
  return gercekTel(d) ? '+' + d : '';
}
const KAYNAK_ADI = /^(facebook|instagram|whatsapp|web( ?sitesi)?|google|tiktok|form|no name|isimsiz)?[\s\-–—.]*$/i;
export const adBos = ad => KAYNAK_ADI.test(String(ad || '').trim());
// Ekranda gösterilecek ad ve altındaki iletişim satırı
export function kimlik(c, adHazir) {
  const ham = String(adHazir ?? adSoyad(c) ?? '').replace(/[\s\-–—]+$/, '').trim(), g = gercekTel(c?.gsm_normalized), tel = g ? telefon(g) : '';
  if (!adBos(ham)) return { ad: ham, alt: tel || c?.email || (c ? 'Telefon yok' : ''), adsiz: false };
  const kaynak = ham && !/no name|isimsiz/i.test(ham) ? ham : '';
  return { ad: kaynak ? `Adsız (${kaynak})` : 'Adsız müşteri', alt: tel || c?.email || (c ? 'Telefon yok' : ''), adsiz: true };
}
export const projeAdi = id => durum.projeler.find(p => p.id === id)?.name || '';
const PB = { TRY: '₺', GBP: '£', USD: '$', EUR: '€' };
export const paraYaz = (v, b = 'TRY') => v == null || v === '' ? '' : (PB[b] || '') + Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
export const paraOku = v => { const s = String(v ?? '').replace(/[^\d,]/g, '').split(','); return s[0] ? Number(s[0] + (s[1] ? '.' + s[1].slice(0, 2) : '')) : null; };
export const PARALAR = [['TRY', '₺ TL'], ['GBP', '£ Sterlin'], ['USD', '$ Dolar'], ['EUR', '€ Euro']];

// Türkiye saatiyle gün ve saat
const TZ = 3 * 3600e3;
export const gunAnahtar = t => new Date(new Date(t).getTime() + TZ).toISOString().slice(0, 10);
export const yerel = t => t ? new Date(new Date(t).getTime() + TZ).toISOString().slice(0, 16) : '';
export const yerelIso = v => v ? new Date(v + ':00+03:00').toISOString() : null;
export function sure(t) {
  const dk = Math.max(0, Math.floor((Date.now() - new Date(t).getTime()) / 60e3));
  return !t ? '' : dk < 60 ? `${Math.max(1, dk)} dk` : dk < 1440 ? `${Math.floor(dk / 60)} sa` : `${Math.floor(dk / 1440)} gün`;
}

export function bildir(metin, { kotu = false, geri = null } = {}) {
  document.querySelector('.pn-bildirim')?.remove();
  const d = document.createElement('div'); d.className = 'pn-bildirim' + (kotu ? ' kotu' : ''); d.setAttribute('role', 'status'); d.textContent = metin;
  if (geri) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Geri al'; b.addEventListener('click', () => { d.remove(); geri(); }); d.append(b); }
  document.body.append(d); setTimeout(() => d.remove(), geri || kotu ? 8000 : 4000);
}
export async function musteriAra(dugme, leadId, gsm) {
  const no = gercekTel(gsm); if (!no) return bildir('Bu müşterinin geçerli bir telefonu yok. Önce telefonunu yazın.', { kotu: true });
  let t = null; try { t = await import('./santral-telefon.js'); } catch { /* Santral eklentisi yok */ }
  if (t && t.telefonHazir()) return t.telefonlaAra('+' + no, leadId);
  if (!t) { location.href = 'tel:+' + no; return; }
  dugme.disabled = true;
  try { const r = await api('/santral/ara', { method: 'POST', body: { lead_id: leadId } }); bildir(r.mesaj || 'Dahiliniz çalıyor; açınca müşteri aranır.'); }
  catch (e) { bildir(e.message, { kotu: true }); }
  finally { setTimeout(() => { dugme.disabled = false; }, 4000); }
}
// Stil inmeden çizilirse sayfa bir an dağınık görünür; bu yüzden (en çok 2 sn) beklenir.
export function stilBekle(...adlar) {
  return Promise.all(adlar.map(ad => document.querySelector(`link[data-stil="${ad}"]`) ? null : new Promise(tamam => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(`../css/${ad}.css`, import.meta.url).href; l.dataset.stil = ad; l.onload = l.onerror = tamam; setTimeout(tamam, 2000); document.head.append(l);
  })));
}
