// WhatsApp ekranlarının ortak parçaları: simgeler, tarih ve numara yazımı, bildirim, profil fotoğrafı
import { html, ham, api } from './cekirdek.js';

const svg = p => ham(`<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`);
export const I = {
  ara: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.500-3.500"/>'), arti: svg('<path d="M12 5v14M5 12h14"/>'), geri: svg('<path d="m15 18-6-6 6-6"/>'), x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  tel: svg('<path d="M22 16.920v3a2 2 0 0 1-2.180 2 19.800 19.800 0 0 1-8.630-3.070 19.500 19.500 0 0 1-6-6 19.800 19.800 0 0 1-3.070-8.670A2 2 0 0 1 4.110 2h3a2 2 0 0 1 2 1.720c.130.960.360 1.900.700 2.810a2 2 0 0 1-.450 2.110L8.090 9.910a16 16 0 0 0 6 6l1.270-1.270a2 2 0 0 1 2.110-.450c.910.340 1.850.570 2.810.700A2 2 0 0 1 22 16.920z"/>'),
  ek: svg('<path d="m21 12-8.500 8.500a5.500 5.500 0 0 1-7.800-7.800L13.500 4a3.700 3.700 0 0 1 5.200 5.200l-8.700 8.700a1.800 1.800 0 0 1-2.600-2.600L15.500 7"/>'), gonder: svg('<path d="m21.500 2.500-7 19-3.500-8.500L2.500 9.500z"/><path d="M21.500 2.500 11 13"/>'),
  tik: svg('<path d="m5 12 5 5L20 7"/>'), cift: svg('<path d="m1.500 12 5 5L16.500 7"/><path d="m11.500 16 1 1 10-10"/>'), saat: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), uyari: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.500v5M12 16h.01"/>'),
  belge: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'), yanit: svg('<path d="m9 14-5-5 5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v5"/>'), hat: svg('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>'),
  gulen: svg('<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500a4.500 4.500 0 0 0 7 0M9 9.500h.01M15 9.500h.01"/>'), mik: svg('<rect x="9" y="2.500" width="6" height="11.500" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3.500"/>'), hizli: svg('<path d="M13 2.500 5 13.500h6l-1 8 8-11h-6z"/>'), cop: svg('<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13"/>'),
  asagi: svg('<path d="m6 9 6 6 6-6"/>'), kopya: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>'), indir: svg('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'), kart: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'), ayar: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100"/>'),
  oynat: ham('<svg class="ikon dolu" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.500v15l12.500-7.500z"/></svg>'), dur: ham('<svg class="ikon dolu" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 5h4v14h-4zM13.500 5h4v14h-4z"/></svg>'), sohbet: svg('<path d="M4 20.500 5.300 16A8.500 8.500 0 1 1 8.500 19.300z"/>'),
};
export const TZ = 'Europe/Istanbul', gunu = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: TZ }), saati = t => new Date(t).toLocaleTimeString('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
export function gunYaz(t, kisa) {
  const g = gunu(t), fark = Math.round((Date.parse(gunu(Date.now())) - Date.parse(g)) / 864e5); if (!fark) return kisa ? saati(t) : 'Bugün'; if (fark === 1) return 'Dün'; if (fark > 1 && fark < 7) return new Date(t).toLocaleDateString('tr-TR', { timeZone: TZ, weekday: 'long' });
  return new Date(t).toLocaleDateString('tr-TR', { timeZone: TZ, ...(kisa ? { day: '2-digit', month: '2-digit', year: 'numeric' } : { day: 'numeric', month: 'long', year: 'numeric' }) });
}
export const telYaz = t => { const m = /^90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(t || ''); return m ? `+90 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : t ? '+' + t : ''; };
export const adi = s => s.ad || telYaz(s.tel) || 'Numarası gizli kişi';
export const harf = s => s.ad ? s.ad.split(/\s+/).filter(Boolean).slice(0, 2).map(x => [...x][0]).join('').toLocaleUpperCase('tr-TR') : '#';
export const boyut = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : n ? Math.max(1, Math.round(n / 1024)) + ' KB' : '';
export function bildir(m, kotu = false) { document.querySelector('.wa-bilgi')?.remove(); const e = document.createElement('div'); e.className = 'wa-bilgi' + (kotu ? ' kotu' : ''); e.setAttribute('role', 'status'); e.textContent = m; document.body.append(e); setTimeout(() => e.remove(), kotu ? 8000 : 4000); }

// ---------- profil fotoğrafı: satır ekrana gelince istenir, inene kadar baş harfler görünür ----------
const fotolar = new Map(), kuyruk = []; let calisan = 0;
export const avatar = (s, ek = '') => { const f = fotolar.get(s.id); return html`<span class="wa-av ${ek}" data-foto="${s.id || ''}" aria-hidden="true">${f ? html`<img src="${f}" alt="">` : harf(s)}</span>`; };
const gor = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { gor.unobserve(e.target); iste(e.target.dataset.foto); } });
export function fotoBagla(kok) { kok.querySelectorAll('[data-foto]').forEach(e => { if (e.dataset.foto && !fotolar.has(e.dataset.foto)) gor.observe(e); }); }
function iste(id) { if (fotolar.has(id) || kuyruk.includes(id)) return; kuyruk.push(id); calis(); }
async function calis() {
  if (calisan >= 2 || !kuyruk.length) return; const id = kuyruk.pop(); calisan++; fotolar.set(id, '');
  try { const r = await api('/whatsapp/sohbetler/' + encodeURIComponent(id) + '/foto', { sessiz: true }); if (r.veri) { const u = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.veri), c => c.charCodeAt(0))], { type: 'image/jpeg' })); fotolar.set(id, u); document.querySelectorAll('[data-foto]').forEach(e => { if (e.dataset.foto === id) e.innerHTML = String(html`<img src="${u}" alt="">`); }); } } catch { /* fotoğraf yoksa baş harfler kalır */ }
  calisan--; calis();
}
export const sureYaz = ms => ms == null ? '–' : ms < 60e3 ? Math.max(1, Math.round(ms / 1000)) + ' sn' : ms < 3600e3 ? Math.round(ms / 60e3) + ' dk' : ms < 48 * 3600e3 ? (ms / 3600e3).toFixed(1).replace('.', ',') + ' sa' : Math.round(ms / 864e5) + ' gün';
export const gecen = t => { const d = Date.now() - t; return !t ? '–' : d < 60e3 ? 'şimdi' : d < 3600e3 ? Math.round(d / 60e3) + ' dk önce' : d < 864e5 ? Math.round(d / 3600e3) + ' sa önce' : Math.round(d / 864e5) + ' gün önce'; };
