// Aşama düzenleyici: ad, açıklama ve renk. Sütun başlığındaki kalemle (düzenle) ya da + ile (yeni) açılır.
import { api, html } from './cekirdek.js';
import { ikon } from './ikon.js';
import { asama, statuYukle, yaziRengi, bildir } from './pano-ortak.js';

const PALET = `ffe4e6 ffedd5 fef3c7 fef9c3 ecfccb dcfce7 d1fae5 ccfbf1 cffafe dbeafe e0e7ff ede9fe fce7f3 f1f5f9
fecdd3 fed7aa fde68a fef08a d9f99d bbf7d0 a7f3d0 99f6e4 a5f3fc bfdbfe c7d2fe ddd6fe fbcfe8 e2e8f0
fda4af fdba74 fcd34d fde047 bef264 86efac 6ee7b7 5eead4 67e8f9 93c5fd a5b4fc c4b5fd f9a8d4 cbd5e1
fb7185 fb923c fbbf24 facc15 a3e635 4ade80 34d399 2dd4bf 22d3ee 60a5fa 818cf8 a78bfa f472b6 94a3b8
e11d48 ea580c d97706 a16207 65a30d 16a34a 059669 0d9488 0891b2 2563eb 4f46e5 7c3aed db2777 475569
a31337 9a3412 92400e 854d0e 3f6212 166534 15584e 115e59 075582 1e40af 3730a3 5b21b6 9d174d 24252a`.split(/\s+/).map(x => '#' + x);

let kapatOnceki = null;
// dugme: baloncuğun bağlanacağı öğe. k: düzenlenecek aşama ya da sonra: yeni aşamanın ekleneceği aşama.
export function statuDuzenle(dugme, { k = null, sonra = null, bitti }) {
  kapatOnceki?.();
  const a = k ? asama(k) : { ad: '', renk: '#5b8def', aciklama: '' }, temel = asama((k ? a : asama(sonra)).temel), ozel = !k || a.k !== a.temel, b = document.createElement('form');
  let renk = a.renk; b.className = 'pn-ste'; b.noValidate = true; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', k ? 'Aşamayı düzenle' : 'Yeni aşama');
  b.innerHTML = String(html`<h3>${k ? 'Aşama' : 'Yeni aşama'}</h3>
    <div class="pn-ste-ad"><input name="ad" value="${a.ad}" maxlength="40" placeholder="Aşamanın adı" aria-label="Aşamanın adı" autocomplete="off"></div>
    <div class="pn-ste-pal" role="group" aria-label="Renk">${PALET.map(r => html`<button type="button" data-renk="${r}" style="background:${r}" aria-label="${r}"></button>`)}</div>
    <label class="pn-ste-hex"><input name="hex" maxlength="7" aria-label="Renk kodu" spellcheck="false" autocomplete="off"><input type="color" name="sec" aria-label="Renk seçici"></label>
    <button type="button" class="pn-ste-ekle" data-ac ${a.aciklama ? 'hidden' : ''}>${ikon('arti')} Açıklama ekle</button>
    <textarea name="aciklama" rows="3" maxlength="500" placeholder="Bu aşamada ne yapılır?" aria-label="Açıklama" ${a.aciklama ? '' : 'hidden'}>${a.aciklama || ''}</textarea>
    ${ozel ? html`<p>Raporlarda “${temel.ad}” aşamasında sayılır.</p>` : ''}<p class="pn-ste-hata" role="alert"></p>
    <footer><button class="pn-ste-ana">Kaydet</button><button type="button" data-kapat>İptal et</button>${k && ozel ? html`<button type="button" class="pn-ste-sil" data-sil title="Aşamayı sil" aria-label="Aşamayı sil">${ikon('cop')}</button>` : ''}</footer>`);
  document.body.append(b);
  const $ = s => b.querySelector(s), f = b.elements;
  const renkVer = (r, hexYaz = true) => { renk = r.toLowerCase(); const s = $('.pn-ste-ad'); s.style.setProperty('--r', renk); s.style.setProperty('--y', yaziRengi(renk)); f.sec.value = renk; if (hexYaz) f.hex.value = renk.toUpperCase(); b.querySelectorAll('[data-renk]').forEach(x => x.setAttribute('aria-pressed', x.dataset.renk === renk)); };
  renkVer(renk);
  const yer = () => { const r = dugme.getBoundingClientRect(), w = b.offsetWidth, x = r.left + r.width / 2, l = Math.max(8, Math.min(x - w / 2, innerWidth - w - 8)); b.style.left = l + 'px'; b.style.top = Math.max(8, Math.min(r.bottom + 12, innerHeight - b.offsetHeight - 8)) + 'px'; b.style.setProperty('--uc', Math.max(18, Math.min(x - l, w - 18)) + 'px'); };
  yer(); f.ad.focus(); f.ad.select();
  const kapat = () => { b.remove(); document.removeEventListener('pointerdown', dis, true); document.removeEventListener('keydown', esc, true); removeEventListener('resize', yer); kapatOnceki = null; };
  const dis = e => { if (!b.contains(e.target)) kapat(); }, esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); kapat(); if (dugme.isConnected) dugme.focus(); } };
  kapatOnceki = kapat; document.addEventListener('pointerdown', dis, true); document.addEventListener('keydown', esc, true); addEventListener('resize', yer);
  const yap = async (is, mesaj) => {
    b.querySelectorAll('footer button').forEach(x => { x.disabled = true; });
    try { await is(); await statuYukle(); kapat(); bildir(mesaj); bitti(); } catch (e) { $('.pn-ste-hata').textContent = e.message; b.querySelectorAll('footer button').forEach(x => { x.disabled = false; }); }
  };
  b.addEventListener('input', e => { $('.pn-ste-hata').textContent = ''; if (e.target === f.sec) renkVer(f.sec.value); if (e.target === f.hex) { const h = '#' + f.hex.value.replace(/[^0-9a-f]/gi, ''); if (/^#[0-9a-f]{6}$/i.test(h)) renkVer(h, false); } });
  b.addEventListener('click', e => {
    const x = e.target.closest('button'); if (!x) return;
    if (x.dataset.renk) return renkVer(x.dataset.renk); if ('kapat' in x.dataset) return kapat();
    if ('ac' in x.dataset) { x.hidden = true; f.aciklama.hidden = false; f.aciklama.focus(); return yer(); }
    // Silme iki adımdır: ikinci basış siler
    if ('sil' in x.dataset) { if (!x.dataset.emin) { x.dataset.emin = 1; x.textContent = 'Silmeyi onayla'; $('.pn-ste-hata').textContent = `İçindeki müşteriler silinmez, “${temel.ad}” sütununa geçer.`; return yer(); } yap(() => api('/musteri-karti/statuler/' + k, { method: 'DELETE' }), 'Aşama silindi.'); }
  });
  b.addEventListener('submit', e => {
    e.preventDefault(); const ad = f.ad.value.trim(); if (!ad) { $('.pn-ste-hata').textContent = 'Aşamanın adını yazın.'; return f.ad.focus(); }
    const h = f.hex.value.trim(); if (!/^#?[0-9a-f]{6}$/i.test(h)) { $('.pn-ste-hata').textContent = 'Renk kodu #00ADF2 gibi olmalı.'; return f.hex.focus(); }
    const body = { ad, renk, aciklama: f.aciklama.value.trim() };
    yap(() => k ? api('/musteri-karti/statuler/' + k, { method: 'PATCH', body }) : api('/musteri-karti/statuler', { method: 'POST', body: { ...body, sonra } }), k ? 'Aşama kaydedildi.' : `“${ad}” aşaması eklendi.`);
  });
}
