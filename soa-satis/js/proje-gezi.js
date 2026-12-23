// Projeyi gez: kaydırdıkça fotoğrafların içinden geçen tam ekran gezinti. CRM içinde açılır; aynı kod müşteriye gönderilen tek dosyalık sayfada da çalışır.
// Bu yüzden başka modül kullanmaz. veri: { ad, konum, giris, sahneler: [{ src, baslik, metin }], bilgiler: [[ad, değer]], tel, wa }
export function gez(kok, veri, { kapat } = {}) {
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), S = veri.sahneler, N = S.length, sakin = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Zaman birimi sahnedir: 0 = ilk fotoğraf, N-1 = son fotoğraf, N = kapanış
  const d = document.createElement('div'); d.className = 'gzt'; d.tabIndex = -1; d.setAttribute('role', kapat ? 'dialog' : 'main'); d.setAttribute('aria-label', veri.ad + ' gezintisi');
  d.innerHTML = `<div class="gzt-sahne">${S.map((s, i) => `<img class="gzt-foto" src="${e(s.src)}" alt="${e(s.baslik || veri.ad)}" ${i > 1 ? 'loading="lazy"' : ''}>`).join('')}<div class="gzt-golge"></div>
    <header class="gzt-ust"><b>${e(veri.ad)}</b>${kapat ? '<button type="button" class="gzt-kapat">Kapat</button>' : ''}</header>
    <div class="gzt-yazi gzt-giris"><h1>${e(veri.ad)}</h1>${veri.giris ? `<p>${e(veri.giris)}</p>` : ''}</div>
    ${S.map((s, i) => i && (s.baslik || s.metin) ? `<div class="gzt-yazi" data-i="${i}"><h2>${e(s.baslik)}</h2>${s.metin ? `<p>${e(s.metin)}</p>` : ''}</div>` : '').join('')}
    <div class="gzt-yazi gzt-son" data-i="${N}"><h2>${e(veri.ad)}</h2>${veri.konum ? `<p>${e(veri.konum)}</p>` : ''}<dl>${(veri.bilgiler || []).map(([a, b]) => `<div><dt>${e(a)}</dt><dd>${e(b)}</dd></div>`).join('')}</dl><div class="gzt-dg">${veri.wa ? `<a class="gzt-ana" href="https://wa.me/${e(veri.wa)}" target="_blank" rel="noopener">WhatsApp’tan yazın</a>` : ''}${veri.tel ? `<a href="tel:${e(String(veri.tel).replace(/\s/g, ''))}">${e(veri.tel)}</a>` : ''}<button type="button" class="gzt-bas">Başa dön</button></div></div>
    <nav class="gzt-ray" aria-label="Bölümler">${S.map((s, i) => `<button type="button" data-g="${i}"><span>${e(i ? s.baslik || i + 1 : 'Giriş')}</span><i></i></button>`).join('')}<button type="button" data-g="${N}"><span>Bilgiler</span><i></i></button></nav>
    <div class="gzt-ipucu">Gezmek için kaydırın</div></div><div class="gzt-yol" style="height:${(N + 1) * 130}vh"></div>`;
  kok.append(d);
  const q = s => d.querySelector(s), foto = [...d.querySelectorAll('.gzt-foto')], yazi = [...d.querySelectorAll('.gzt-yazi')], ray = [...d.querySelectorAll('[data-g]')], ust = [q('.gzt-golge'), q('.gzt-ipucu')], kis = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), yum = x => x < .5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2, uz = () => d.scrollHeight - d.clientHeight, hedef = () => kis(d.scrollTop / (uz() * .98 || 1)) * N;
  let t = hedef(), rf = 0, bitti = false;
  function ciz() {
    // Her sahne ortasında durur (hafif yaklaşma), sonraki sahneye son %40'ta içine girilerek geçilir
    const GEC = .6, i = Math.min(N - 1, Math.floor(t)), g = i < N - 1 ? yum(kis((t - i - GEC) / (1 - GEC))) : 0, son = kis((t - (N - 1) - .35) / .4);
    foto.forEach((f, k) => {
      let o = 0, z = 1; if (k === i) { o = 1; z = 1 + .06 * kis((t - i) / GEC) + .75 * g; } else if (k === i + 1) { o = kis((g - .35) / .5); z = 1.16 - .16 * g; }
      f.style.opacity = o; f.style.visibility = o ? 'visible' : 'hidden'; f.style.transform = sakin ? 'none' : `scale(${z.toFixed(4)})`; f.style.zIndex = k; f.style.filter = k === i && g > .02 && !sakin ? `blur(${(g * 6).toFixed(1)}px)` : '';
    });
    ust[0].style.setProperty('--son', son); ust[1].style.opacity = 1 - kis(t / .15);
    for (const y of yazi) { const k = Number(y.dataset.i || 0), a = k === N ? t >= N - .3 : k === 0 ? t < .55 : k === N - 1 ? t >= k - .12 && t < k + .4 : t >= k - .12 && t < k + .6; if (y.classList.contains('ac') !== a) { y.classList.toggle('ac', a); y.inert = !a; } }
    const s = Math.min(N, Math.round(t + (t > N - 1 ? .2 : 0))); ray.forEach((r, k) => { const a = k === s; if (r.classList.contains('ac') !== a) { r.classList.toggle('ac', a); a ? r.setAttribute('aria-current', 'step') : r.removeAttribute('aria-current'); } });
  }
  const adim = () => { rf = 0; if (bitti) return; const h = hedef(), f = h - t; t = sakin || Math.abs(f) < .0008 ? h : t + f * .1; ciz(); if (t !== h) rf = requestAnimationFrame(adim); }, uyan = () => { if (!rf) rf = requestAnimationFrame(adim); };
  yazi.forEach(y => { y.inert = true; }); d.addEventListener('scroll', uyan, { passive: true }); addEventListener('resize', uyan);
  const son = () => { bitti = true; cancelAnimationFrame(rf); removeEventListener('resize', uyan); removeEventListener('keydown', tus, true); d.remove(); kapat?.(); }, tus = x => { if (x.key === 'Escape' && kapat) { x.preventDefault(); x.stopPropagation(); son(); } }; addEventListener('keydown', tus, true);
  d.addEventListener('click', x => { const g = x.target.closest('[data-g]'); if (x.target.closest('.gzt-kapat')) return son(); if (g || x.target.closest('.gzt-bas')) { const k = g ? Number(g.dataset.g) : 0; d.scrollTo({ top: (k === N ? N : k + (k ? .12 : 0)) / N * uz() * .98, behavior: sakin ? 'auto' : 'smooth' }); } });
  ciz(); (foto[0]?.decode?.() || Promise.resolve()).catch(() => {}).then(() => { d.classList.add('hazir'); ciz(); }); d.focus({ preventScroll: true }); return son;
}
