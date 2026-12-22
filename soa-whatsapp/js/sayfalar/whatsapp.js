// WhatsApp ekranı: solda sohbetler, sağda yazışma. Hatları yönetici bağlar.
import { html, ham, api, durum, git, izin } from '../cekirdek.js';
import { modal } from '../bilesen.js';
import { W, durumOku } from '../whatsapp-bildirim.js';

const svg = p => ham(`<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`);
const I = {
  ara: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.500-3.500"/>'), arti: svg('<path d="M12 5v14M5 12h14"/>'), geri: svg('<path d="m15 18-6-6 6-6"/>'), x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  tel: svg('<path d="M22 16.920v3a2 2 0 0 1-2.180 2 19.800 19.800 0 0 1-8.630-3.070 19.500 19.500 0 0 1-6-6 19.800 19.800 0 0 1-3.070-8.670A2 2 0 0 1 4.110 2h3a2 2 0 0 1 2 1.720c.130.960.360 1.900.700 2.810a2 2 0 0 1-.450 2.110L8.090 9.910a16 16 0 0 0 6 6l1.270-1.270a2 2 0 0 1 2.110-.450c.910.340 1.850.570 2.810.700A2 2 0 0 1 22 16.920z"/>'),
  ek: svg('<path d="m21 12-8.500 8.500a5.500 5.500 0 0 1-7.800-7.800L13.500 4a3.700 3.700 0 0 1 5.200 5.200l-8.700 8.700a1.800 1.800 0 0 1-2.600-2.600L15.500 7"/>'), gonder: svg('<path d="m21.500 2.500-7 19-3.500-8.500L2.500 9.500z"/><path d="M21.500 2.500 11 13"/>'),
  tik: svg('<path d="m5 12 5 5L20 7"/>'), cift: svg('<path d="m1.500 12 5 5L16.500 7"/><path d="m11.500 16 1 1 10-10"/>'), saat: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), uyari: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.500v5M12 16h.01"/>'),
  belge: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'), yanit: svg('<path d="m9 14-5-5 5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v5"/>'), hat: svg('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>'),
};
const SUZ = [['', 'Hepsi'], ['okunmamis', 'Okunmamış'], ['bekleyen', 'Yanıt bekleyen'], ['benim', 'Müşterilerim'], ['kayitsiz', 'Kayıtsız']];
const S = { suz: '', hat: '', q: '', adet: 40 };
const taslak = new Map(), dosyalar = new Map(); // yazılmış ama gönderilmemiş metinler; inen dosyalar
let V = null; // ekran açıkken durumu

const TZ = 'Europe/Istanbul', gunu = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: TZ }), saati = t => new Date(t).toLocaleTimeString('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
function gunYaz(t, kisa) {
  const g = gunu(t); if (g === gunu(Date.now())) return kisa ? saati(t) : 'Bugün'; if (g === gunu(Date.now() - 864e5)) return 'Dün';
  return new Date(t).toLocaleDateString('tr-TR', { timeZone: TZ, day: 'numeric', month: kisa ? 'short' : 'long', ...(g.slice(0, 4) !== gunu(Date.now()).slice(0, 4) ? { year: 'numeric' } : {}) });
}
const telYaz = t => { const m = /^90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(t || ''); return m ? `+90 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : t ? '+' + t : ''; };
const adi = s => s.ad || telYaz(s.tel) || 'Numarası gizli kişi';
const harf = s => s.ad ? s.ad.split(/\s+/).filter(Boolean).slice(0, 2).map(x => [...x][0]).join('').toLocaleUpperCase('tr-TR') : '#';
const boyut = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : n ? Math.max(1, Math.round(n / 1024)) + ' KB' : '';
const metinYaz = t => String(t || '').split(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]}'"])/g).map((p, i) => i % 2 ? html`<a href="${p}" target="_blank" rel="noreferrer noopener">${p}</a>` : p);
function bildir(m, kotu = false) { document.querySelector('.wa-bilgi')?.remove(); const e = document.createElement('div'); e.className = 'wa-bilgi' + (kotu ? ' kotu' : ''); e.setAttribute('role', 'status'); e.textContent = m; document.body.append(e); setTimeout(() => e.remove(), kotu ? 8000 : 4000); }
const hatAdi = id => W.durum?.hatlar.find(h => h.id === id)?.ad || '';
const acikHatlar = () => (W.durum?.hatlar || []).filter(h => h.durum !== 'kapali');

// ---------- çizim ----------
const tik = m => m.durum === 'hata' ? html`<i class="wa-t hata" title="Gönderilemedi">${I.uyari}</i>` : m.durum === 'okundu' ? html`<i class="wa-t okundu" title="Okundu">${I.cift}</i>` : m.durum === 'iletildi' ? html`<i class="wa-t" title="İletildi">${I.cift}</i>` : m.durum === 'bekliyor' ? html`<i class="wa-t" title="Gönderiliyor">${I.saat}</i>` : html`<i class="wa-t" title="Gönderildi">${I.tik}</i>`;
const satir = s => html`<button type="button" class="wa-satir ${s.okunmamis ? 'yeni' : ''}" data-sohbet="${s.id}" ${s.id === V.id ? ham('aria-current="true"') : ''}><span class="wa-av ${s.musteri ? '' : 'yok'}" aria-hidden="true">${harf(s)}</span><span class="wa-orta"><b>${adi(s)}</b><small>${s.son.yon === 'giden' ? 'Siz: ' : ''}${s.son.metin}</small></span>
  <span class="wa-yan"><time>${gunYaz(s.son.zaman, true)}</time>${s.okunmamis ? html`<em aria-label="${s.okunmamis} okunmamış mesaj">${s.okunmamis > 99 ? '99+' : s.okunmamis}</em>` : W.durum.hatlar.length > 1 ? html`<small>${hatAdi(s.hat)}</small>` : ''}</span></button>`;
function cizListe() {
  const k = V.kok.querySelector('.wa-liste'); if (!k) return; const y = k.scrollTop;
  k.innerHTML = String(V.listeHata ? html`<p class="wa-bos">${V.listeHata}</p>` : !V.liste ? html`<p class="wa-bos">Yükleniyor</p>` : V.liste.items.length ? html`${V.liste.items.map(satir)}${V.liste.toplam > V.liste.items.length && S.adet < 100 ? html`<button type="button" class="wa-daha" data-wa="liste-daha">Daha fazla göster</button>` : V.liste.toplam > V.liste.items.length ? html`<p class="wa-not">İlk 100 sohbet görünüyor. Diğerleri için arama yapın.</p>` : ''}` : html`<p class="wa-bos">${S.q || S.suz || S.hat ? 'Aramaya uyan sohbet yok.' : 'Henüz yazışma yok. Yeni sohbetle ilk mesajı siz yazabilirsiniz.'}</p>`);
  k.scrollTop = y;
}
const medyaHtml = m => {
  const d = m.medya, u = dosyalar.get(V.hat + '/' + m.id), n = html`data-dosya="${m.id}"`;
  if (['resim', 'cikartma'].includes(m.tur)) return u ? html`<button type="button" class="wa-resim ${m.tur}" data-wa="buyut" data-id="${m.id}"><img src="${u.url}" alt="${d.ad || 'Fotoğraf'}"></button>` : html`<button type="button" class="wa-resim bekliyor" data-wa="indir" data-id="${m.id}" ${n} data-oto="1">Fotoğraf yükleniyor</button>`;
  if (m.tur === 'ses') return u ? html`<audio controls src="${u.url}"></audio>` : html`<button type="button" class="wa-dosya" data-wa="indir" data-id="${m.id}" ${n} data-oto="1">Ses kaydı yükleniyor</button>`;
  if (m.tur === 'video') return u ? html`<video controls src="${u.url}"></video>` : html`<button type="button" class="wa-dosya" data-wa="indir" data-id="${m.id}">🎬 Videoyu oynat <small>${boyut(d.boyut)}</small></button>`;
  return html`<button type="button" class="wa-dosya" data-wa="kaydet" data-id="${m.id}">${I.belge}<span>${d.ad || 'Belge'}<small>${boyut(d.boyut)}</small></span></button>`;
};
const balon = m => html`<div class="wa-m ${m.yon}" data-mid="${m.id}"><div class="wa-balon">${m.alinti ? html`<button type="button" class="wa-alinti" data-wa="git" data-id="${m.alinti.id}">${m.alinti.metin || 'Mesaj'}</button>` : ''}${m.silindi ? html`<i class="wa-silindi">Bu mesaj silindi</i>` : html`${m.medya ? medyaHtml(m) : ''}${m.metin ? html`<p>${metinYaz(m.metin)}</p>` : ''}`}
  <footer>${m.gonderen ? html`<span>${m.gonderen}</span>` : ''}${m.duzenlendi ? 'düzenlendi' : ''}<time>${saati(m.zaman)}</time>${m.yon === 'giden' ? tik(m) : ''}</footer>${m.tepki && (m.tepki.o || m.tepki.ben) ? html`<span class="wa-tepki">${[m.tepki.o, m.tepki.ben].filter(Boolean).join(' ')}</span>` : ''}</div>${m.silindi ? '' : html`<button type="button" class="wa-yanitla" data-wa="yanitla" data-id="${m.id}" title="Yanıtla" aria-label="Bu mesajı yanıtla">${I.yanit}</button>`}</div>`;
function cizMesajlar(dibe = false) {
  const k = V.kok.querySelector('.wa-akis'); if (!k || !V.veri) return; const altta = k.scrollHeight - k.scrollTop - k.clientHeight < 80, alttan = k.scrollHeight - k.scrollTop; let g = '';
  const imza = JSON.stringify([V.veri.mesajlar, V.veri.daha, [...dosyalar.keys()].length, V.giden]); if (imza === V.imza && !dibe) return; V.imza = imza;
  // Oynayan ses ve video yarıda kesilmesin
  if ([...k.querySelectorAll('audio, video')].some(e => !e.paused && !e.ended)) { V.imza = ''; if (!V.ertele) V.ertele = setTimeout(() => { V && (V.ertele = 0, cizMesajlar()); }, 1500); return; }
  k.innerHTML = String(html`${V.veri.daha ? html`<button type="button" class="wa-daha" data-wa="eski">Önceki mesajlar</button>` : ''}${V.veri.mesajlar.map(m => { const y = gunu(m.zaman); const a = y !== g ? html`<div class="wa-gun"><span>${gunYaz(m.zaman)}</span></div>` : ''; g = y; return html`${a}${balon(m)}`; })}${V.giden.map(x => html`<div class="wa-m giden"><div class="wa-balon soluk"><p>${x}</p><footer>Gönderiliyor ${I.saat}</footer></div></div>`)}${!V.veri.mesajlar.length && !V.giden.length ? html`<p class="wa-bos">Bu kişiyle henüz yazışma yok. İlk mesajı siz yazın.</p>` : ''}`);
  k.scrollTop = dibe || altta ? k.scrollHeight : k.scrollHeight - alttan; gozle();
}
function ustHtml() {
  const s = V.veri?.sohbet || V.yeni, m = s.musteri;
  return html`<button type="button" class="wa-dg wa-geri" data-wa="geri" aria-label="Sohbetlere dön">${I.geri}</button><span class="wa-av ${m ? '' : 'yok'}" aria-hidden="true">${harf(s)}</span><div class="wa-kim"><h2>${adi(s)}</h2><p>${[s.ad ? telYaz(s.tel) : '', m ? m.sorumlu : s.tel ? 'Kayıtlı müşteri değil' : 'WhatsApp bu kişinin numarasını paylaşmıyor', (W.durum.hatlar.length > 1 && hatAdi(V.hat)) || ''].filter(Boolean).join(' · ')}</p></div>
    ${s.tel ? html`<button type="button" class="wa-dg" data-wa="ara" title="Ara">${I.tel}<span>Ara</span></button>` : ''}${m ? html`<button type="button" class="wa-dg" data-wa="kart"><span>Müşteri kartı</span></button>` : s.tel && izin('lead.create') ? html`<button type="button" class="wa-dg" data-wa="kart"><span>Müşteri olarak ekle</span></button>` : ''}`;
}
function cizSohbet() {
  const k = V.kok.querySelector('.wa-sohbet'), s = V.veri?.sohbet || V.yeni; V.imza = ''; V.kok.querySelector('.wa').classList.toggle('acik', !!(V.id || V.yeni));
  if (!s) { k.innerHTML = String(html`<div class="wa-orta-bos">${V.id ? 'Yükleniyor' : html`<p>Yazışmayı görmek için soldan bir sohbet seçin.</p><button type="button" class="dugme" data-wa="yeni">Yeni sohbet</button>`}</div>`); return; }
  const kapali = W.durum.hatlar.find(h => h.id === V.hat)?.durum === 'kapali';
  k.innerHTML = String(html`<header class="wa-ust">${ustHtml()}</header><div class="wa-akis" tabindex="0" aria-label="Mesajlar"></div>
    <form class="wa-yaz">${kapali ? html`<p class="wa-kapali" role="status">Bu hattın WhatsApp bağlantısı kopmuş. ${W.durum.yonetici ? html`<button type="button" data-wa="hatlar">Yeniden bağla</button>` : 'Yöneticinizden yeniden bağlamasını isteyin.'}</p>` : ''}<div class="wa-ekler"></div><div class="wa-yaz-ic"><input type="file" hidden multiple><button type="button" class="wa-dg" data-wa="ek" title="Dosya ekle" aria-label="Dosya ekle">${I.ek}</button><textarea rows="1" maxlength="4096" placeholder="Mesaj yazın" aria-label="Mesaj"></textarea><button type="submit" class="wa-gonder" title="Gönder" aria-label="Gönder">${I.gonder}</button></div></form>`);
  const t = k.querySelector('textarea'); t.value = taslak.get(anahtar()) || ''; boy(t); V.ekler = []; V.alinti = null;
  if (!V.veri) V.veri = { sohbet: null, mesajlar: [], daha: false }; cizMesajlar(true); if (matchMedia('(min-width: 900px)').matches) t.focus({ preventScroll: true });
}
const anahtar = () => V.id || (V.yeni ? 'yeni' + V.yeni.tel : '');
const boy = t => { t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight + 2) + 'px'; };
function cizEkler() {
  const k = V.kok.querySelector('.wa-ekler'); if (!k) return;
  k.innerHTML = String(html`${V.alinti ? html`<span class="wa-ekli">${I.yanit}<b>${V.alinti.metin || 'Mesaj'}</b><button type="button" data-wa="alinti-sil" aria-label="Yanıtı kaldır">${I.x}</button></span>` : ''}${V.ekler.map((f, i) => html`<span class="wa-ekli">${I.belge}<b>${f.name}</b><small>${boyut(f.size)}</small><button type="button" data-wa="ek-sil" data-i="${i}" aria-label="Dosyayı çıkar">${I.x}</button></span>`)}`);
}

// ---------- veri ----------
async function listeYukle() {
  const b = V, no = ++b.no; try { const r = await api('/whatsapp/sohbetler', { sorgu: { q: S.q, hat: S.hat, suz: S.suz, limit: S.adet } }); if (V !== b || b.no !== no) return; b.liste = r; b.listeHata = ''; } catch (e) { if (V !== b || b.no !== no) return; b.listeHata = b.liste ? '' : e.message; } cizListe();
}
async function sohbetYukle(ilk = false) {
  const b = V, id = b.id; if (!id) return;
  try {
    const r = await api('/whatsapp/sohbetler/' + encodeURIComponent(id), { sorgu: { adet: b.adet } }); if (V !== b || b.id !== id) return;
    const eski = b.veri; b.veri = r; b.hat = r.sohbet.hat; if (ilk || !eski) cizSohbet(); else { const u = b.kok.querySelector('.wa-ust'), h = String(ustHtml()); if (u && b.ustSon !== h) { u.innerHTML = h; b.ustSon = h; } cizMesajlar(); }
    if (r.sohbet.okunmamis && !document.hidden) await api('/whatsapp/sohbetler/' + encodeURIComponent(id) + '/okundu', { method: 'POST', body: {} }).catch(() => {});
  } catch (e) { if (V !== b || b.id !== id) return; if (!b.veri) b.kok.querySelector('.wa-sohbet').innerHTML = String(html`<div class="wa-orta-bos"><p>${e.message}</p><button type="button" class="dugme" data-wa="geri">Sohbetlere dön</button></div>`); }
}
function sec(id, yeni = null) {
  V.id = id; V.yeni = yeni; V.veri = null; V.giden = []; V.adet = 50; V.hat = yeni?.hat || ''; V.ustSon = '';
  const u = new URL(location.href); u.search = id ? '?sohbet=' + encodeURIComponent(id) : ''; history.replaceState({}, '', u); cizListe(); cizSohbet(); if (id) return sohbetYukle(true);
}
async function dosyaAl(id) {
  const a = V.hat + '/' + id; if (dosyalar.has(a)) return dosyalar.get(a);
  const r = await api(`/whatsapp/dosya/${encodeURIComponent(V.hat)}/${encodeURIComponent(id)}`), ikili = Uint8Array.from(atob(r.veri), c => c.charCodeAt(0));
  // Tarayıcıda yalnız zararsız türler açılır; gerisi indirilir
  const mime = /^(image\/(png|jpeg|gif|webp)|audio\/[\w.+-]+|video\/(mp4|webm|3gpp|quicktime)|application\/pdf)$/.test(r.mime) ? r.mime : 'application/octet-stream', d = { url: URL.createObjectURL(new Blob([ikili], { type: mime })), ad: r.ad, mime };
  dosyalar.set(a, d); if (dosyalar.size > 150) { const [k, v] = dosyalar.entries().next().value; URL.revokeObjectURL(v.url); dosyalar.delete(k); } return d;
}
// Fotoğraf ve sesler ekrana gelince kendiliğinden iner
let gozcu = null;
function gozle() {
  gozcu?.disconnect(); gozcu = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { gozcu.unobserve(e.target); indir(e.target); } }, { root: V.kok.querySelector('.wa-akis'), rootMargin: '300px' });
  V.kok.querySelectorAll('.wa-akis [data-oto]').forEach(e => gozcu.observe(e));
}
const inmeyen = new Map();
async function indir(el, zorla = false) {
  const id = el.dataset.id, a = V.hat + '/' + id, b = V; if (!zorla && inmeyen.has(a)) { el.textContent = inmeyen.get(a); return; }
  el.disabled = true; try { await dosyaAl(id); inmeyen.delete(a); if (V === b) { V.imza = ''; cizMesajlar(); } } catch (e) { inmeyen.set(a, e.message); el.textContent = e.message; el.disabled = false; el.removeAttribute('data-oto'); }
}

// ---------- gönderme ----------
const oku = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('Dosya okunamadı.')); r.readAsDataURL(f); });
async function yolla() {
  const b = V, t = b.kok.querySelector('.wa-yaz textarea'), metin = t.value.trim(), ekler = b.ekler, alinti = b.alinti; if (!metin && !ekler.length) return;
  const nereye = b.id ? { sohbet: b.id } : { hat: b.yeni.hat, tel: b.yeni.tel }, kim = b.id, a = anahtar(), isler = ekler.length ? ekler.map((f, i) => ({ f, metin: i ? '' : metin })) : [{ metin }];
  t.value = ''; boy(t); taslak.delete(a); b.ekler = []; b.alinti = null; cizEkler();
  // Sesli dosyaya açıklama eklenemez: metin ayrı gider
  if (isler[0].f && /^audio\//.test(isler[0].f.type) && metin) { isler[0].metin = ''; isler.push({ metin }); }
  const yazi = isler.map(x => x.metin || x.f?.name); b.giden.push(...yazi); cizMesajlar(true); let ac = null;
  for (let i = 0; i < isler.length; i++) {
    const x = isler[i];
    try {
      const g = { ...nereye, metin: x.metin, ...(alinti && !i ? { alinti: alinti.id } : {}) }, r = await api(x.f ? '/whatsapp/dosya' : '/whatsapp/gonder', { method: 'POST', body: x.f ? { ...g, ad: x.f.name, mime: x.f.type, veri: await oku(x.f) } : g }); ac = r.sohbet;
      if (V === b && b.id === kim) { b.giden.splice(b.giden.indexOf(yazi[i]), 1); if (b.id && b.veri && !b.veri.mesajlar.some(m => m.id === r.mesaj.id)) b.veri.mesajlar.push(r.mesaj); cizMesajlar(true); }
    } catch (e) {
      // Gitmeyen metin ve dosyalar kaybolmaz: yazma alanına geri konur
      const kalan = isler.slice(i), m = kalan.map(k => k.metin).filter(Boolean).join('\n'), simdi = V === b && b.id === kim ? b.kok.querySelector('.wa-yaz textarea') : null; bildir(e.message, true);
      if (simdi) { b.giden = b.giden.filter(z => !yazi.slice(i).includes(z)); simdi.value = [m, simdi.value].filter(Boolean).join('\n'); boy(simdi); b.ekler = [...kalan.map(k => k.f).filter(Boolean), ...b.ekler]; b.alinti = alinti; cizEkler(); cizMesajlar(true); } if (m) taslak.set(a, m); break;
    }
  }
  if (ac && V === b && !b.id && b.yeni) sec(ac); listeYukle();
}

// ---------- pencereler ----------
function yeniSohbet(tel = '') {
  const l = acikHatlar(); if (!l.length) return bildir(W.durum.yonetici ? 'Önce bir WhatsApp hattı bağlayın.' : 'Bağlı WhatsApp hattı yok. Yöneticinize haber verin.', true);
  const m = modal('Yeni sohbet', html`<form class="wa-form" id="wa-yeni"><label>Telefon numarası<input class="alan" name="tel" type="tel" inputmode="tel" placeholder="0532 123 45 67" value="${tel}" required></label>${l.length > 1 ? html`<label>Gönderen hat<select class="alan" name="hat">${l.map(h => html`<option value="${h.id}">${h.ad}${h.numara ? ' · ' + telYaz(h.numara) : ''}</option>`)}</select></label>` : html`<input type="hidden" name="hat" value="${l[0].id}">`}<p class="wa-hata" role="alert"></p></form>`, { genislik: 420, altCubuk: html`<button type="button" class="dugme ikincil" data-kapat>Vazgeç</button><button class="dugme birincil" form="wa-yeni">Sohbeti aç</button>` });
  const f = m.kok.querySelector('form'), d = m.kok.querySelector('.dugme.birincil'); f.tel.focus();
  f.addEventListener('submit', async e => {
    e.preventDefault(); e.stopPropagation(); d.disabled = true; f.querySelector('.wa-hata').textContent = '';
    try {
      const g = { hat: f.hat.value, tel: f.tel.value }, b = await api('/whatsapp/bul', { sorgu: { tel: g.tel } }); if (b.sohbet) { m.kapat(); return sec(b.sohbet.id); }
      const k = await api('/whatsapp/kontrol', { method: 'POST', body: g }); if (!k.var) throw new Error('Bu numara WhatsApp kullanmıyor.'); m.kapat(); sec('', { hat: g.hat, tel: b.tel, ad: b.ad || k.ad, musteri: null });
    } catch (x) { f.querySelector('.wa-hata').textContent = x.message; d.disabled = false; }
  });
}
const DURUM = { acik: 'Bağlı', baglaniyor: 'Bağlanmayı bekliyor', kapali: 'Bağlı değil' };
function hatlarAc() {
  const m = modal('WhatsApp hatları', html`<div class="wa-hatlar"></div>`, { genislik: 560, aciklama: 'Her hat, telefondaki WhatsApp’a bağlı cihaz olarak eklenir.' }), k = m.kok.querySelector('.wa-hatlar'); let bag = null, sorgu = 0;
  const kisiler = durum.kullanicilar.filter(u => u.is_active !== false && !['OWNER', 'ADMIN'].includes(u.role));
  const ciz = () => {
    const l = W.durum.hatlar;
    k.innerHTML = String(bag ? html`<div class="wa-qr"><div class="wa-qr-kutu">${bag.qr ? html`<img src="${bag.qr}" alt="WhatsApp bağlama kodu">` : html`<p>${bag.hata || 'Kod hazırlanıyor'}</p>`}</div><ol><li>Telefonda WhatsApp’ı açın.</li><li><b>Ayarlar → Bağlı cihazlar</b> bölümüne girin.</li><li><b>Cihaz bağla</b> deyip bu kodu okutun.</li></ol><button type="button" class="dugme ikincil" data-h="don">Hatlara dön</button></div>`
      : html`${l.map(h => html`<div class="wa-hat" data-id="${h.id}"><div class="wa-hat-ust"><i class="${h.durum}"></i><span><b>${h.ad}</b><small>${DURUM[h.durum]}${h.numara ? ' · ' + telYaz(h.numara) : ''}</small></span>${h.durum === 'acik' ? html`<button type="button" class="dugme ikincil" data-h="cikis">Bağlantıyı kes</button>` : html`<button type="button" class="dugme birincil" data-h="qr">Bağla</button>`}<button type="button" class="dugme ikincil" data-h="sil">Kaldır</button></div>
        <details><summary>Kimler görür: ${h.kisiler.length ? h.kisiler.length + ' kişi ve yöneticiler' : 'herkes'}</summary><div class="wa-kisiler">${kisiler.map(u => html`<label><input type="checkbox" value="${u.id}" ${h.kisiler.includes(u.id) ? 'checked' : ''}>${u.first_name} ${u.last_name}</label>`)}</div><p class="wa-not">Kimse seçilmezse hattı herkes görür.</p><button type="button" class="dugme ikincil" data-h="kisi">Kaydet</button></details></div>`)}<form class="wa-hat-ekle"><input class="alan" name="ad" maxlength="40" placeholder="Hat adı, ör. Satış" aria-label="Yeni hattın adı" required><button class="dugme birincil">Hat ekle</button></form><p class="wa-hata" role="alert"></p>`);
  };
  const hata = e => { const p = k.querySelector('.wa-hata'); if (p) p.textContent = e.message; };
  async function qrBak(id, no) {
    while (m.kok.isConnected && no === sorgu) {
      try { const r = await api('/whatsapp/hatlar/' + id + '/qr'); if (no !== sorgu) return; if (r.durum === 'acik') { bag = null; sorgu++; await durumOku(); ciz(); bildir('WhatsApp bağlandı.'); tazele(); return; } if (bag.qr !== r.qr || bag.hata) { bag = { qr: r.qr }; ciz(); } }
      catch (e) { if (no !== sorgu) return; bag = { hata: e.message }; ciz(); }
      await new Promise(r => setTimeout(r, 2500));
    }
  }
  const qrAc = id => { bag = {}; ciz(); qrBak(id, ++sorgu); };
  k.addEventListener('submit', async e => { e.preventDefault(); const d = e.target.querySelector('button'); d.disabled = true; try { const h = await api('/whatsapp/hatlar', { method: 'POST', body: { ad: e.target.ad.value } }); await durumOku(); qrAc(h.id); } catch (x) { hata(x); d.disabled = false; } });
  k.addEventListener('click', async e => {
    const d = e.target.closest('[data-h]'); if (!d) return; const id = d.closest('.wa-hat')?.dataset.id, h = W.durum.hatlar.find(x => x.id === id), yol = '/whatsapp/hatlar/' + id;
    if (d.dataset.h === 'don') { bag = null; sorgu++; await durumOku().catch(() => {}); return ciz(); } if (d.dataset.h === 'qr') return qrAc(id);
    if (d.dataset.h === 'cikis' && !confirm(`${h.ad} hattının bağlantısı kesilsin mi? Yeniden bağlayana kadar bu hattan mesaj alınıp gönderilemez.`)) return;
    if (d.dataset.h === 'sil' && !confirm(`${h.ad} hattı kaldırılsın mı? Bu hattın sohbetleri ekranda görünmez olur.`)) return;
    d.disabled = true;
    try { if (d.dataset.h === 'cikis') await api(yol + '/cikis', { method: 'POST', body: {} }); if (d.dataset.h === 'sil') await api(yol, { method: 'DELETE' }); if (d.dataset.h === 'kisi') { await api(yol, { method: 'PATCH', body: { kisiler: [...d.closest('details').querySelectorAll('input:checked')].map(i => i.value) } }); bildir('Kaydedildi.'); } await durumOku(); ciz(); tazele(); } catch (x) { hata(x); d.disabled = false; }
  });
  ciz();
}
async function kartAc() {
  const s = V.veri?.sohbet || V.yeni, b = V, kapandi = () => { if (V === b) tazele(); }; let m = null; try { m = await import('./musteri-karti.js'); } catch { /* satış ekranı kurulu değil */ }
  if (!m?.kartAc) return git(s.musteri ? '/leads/' + s.musteri.id : '/leads/new');
  const [ad, ...soy] = (s.ad || '').split(/\s+/); m.kartAc(s.musteri ? { id: s.musteri.id, kapandi } : { yeni: { contact: { first_name: soy.length ? [ad, ...soy.slice(0, -1)].join(' ') : ad, last_name: soy.at(-1) || '', gsm_normalized: '+' + s.tel } }, degisti: kapandi, kapandi });
}

// ---------- sayfa ----------
function kabuk() {
  const d = W.durum;
  if (!d?.kurulu) return html`<div class="wa-orta-bos"><p>WhatsApp bu sunucuda henüz kurulmadı.</p></div>`;
  if (!d.hatlar.length) return html`<div class="wa-orta-bos"><h2>WhatsApp hattınızı bağlayın</h2><p>${d.yonetici ? 'Telefonunuzdaki WhatsApp’ı bir kod okutarak bağlayın. Telefonunuzdaki uygulama kullanılmaya devam eder.' : 'Size açık bir WhatsApp hattı yok. Yöneticinize haber verin.'}</p>${d.yonetici ? html`<button type="button" class="dugme birincil" data-wa="hatlar">Hat bağla</button>` : ''}</div>`;
  return html`<aside class="wa-sol"><header><h1>WhatsApp</h1>${d.yonetici ? html`<button type="button" class="wa-dg" data-wa="hatlar">${I.hat}<span>Hatlar</span></button>` : ''}<button type="button" class="wa-dg ana" data-wa="yeni">${I.arti}<span>Yeni</span></button></header>${d.motor ? '' : html`<p class="wa-kapali" role="status">WhatsApp motoruna ulaşılamıyor. Mesajlar gecikebilir.</p>`}<div class="wa-ara">${I.ara}<input type="search" placeholder="Ad, numara ya da mesaj" aria-label="Sohbetlerde ara" value="${S.q}"></div>
    <div class="wa-suz">${SUZ.map(([k, a]) => html`<button type="button" data-suz="${k}" aria-pressed="${S.suz === k}">${a}</button>`)}</div>${d.hatlar.length > 1 ? html`<select class="wa-hat-sec" aria-label="Hat"><option value="">Bütün hatlar</option>${d.hatlar.map(h => html`<option value="${h.id}" ${S.hat === h.id ? 'selected' : ''}>${h.ad}</option>`)}</select>` : ''}<div class="wa-liste"></div></aside><section class="wa-sohbet" aria-label="Yazışma"></section>`;
}
const hatImza = () => JSON.stringify([W.durum?.kurulu, W.durum?.motor, W.durum?.hatlar.map(h => [h.id, h.ad, h.durum])]);
async function tazele() {
  const b = V; if (!b?.kok.isConnected) return; await durumOku().catch(() => {}); if (V !== b || !b.kok.isConnected) return;
  // Hatların durumu değiştiyse çerçeve yenilenir; yazılmakta olan mesaj korunur
  if (hatImza() !== b.hatlar) { b.hatlar = hatImza(); const ekler = b.ekler, alinti = b.alinti; b.kok.querySelector('.wa').innerHTML = String(kabuk()); if (b.kok.querySelector('.wa-sohbet')) { cizSohbet(); b.ekler = ekler || []; b.alinti = alinti; cizEkler(); } }
  if (b.kok.querySelector('.wa-liste')) { listeYukle(); sohbetYukle(); }
}
addEventListener('soa-wa', () => tazele()); document.addEventListener('visibilitychange', () => { if (!document.hidden) tazele(); });

export default {
  baslik: 'WhatsApp',
  async ciz() { await durumOku(); return html`<div class="wa">${kabuk()}</div>`; },
  async sonra(kok, ctx) {
    const b = V = { kok, id: '', yeni: null, liste: null, veri: null, giden: [], ekler: [], alinti: null, adet: 50, no: 0, imza: '', hatlar: hatImza() };
    let z = 0; const kutu = kok.querySelector('.wa');
    kutu.addEventListener('click', async e => {
      const s = e.target.closest('[data-sohbet]'); if (s) return sec(s.dataset.sohbet);
      const f = e.target.closest('[data-suz]'); if (f) { S.suz = f.dataset.suz; S.adet = 40; kutu.querySelectorAll('[data-suz]').forEach(x => x.setAttribute('aria-pressed', x === f)); return listeYukle(); }
      const d = e.target.closest('[data-wa]'); if (!d) return; const m = d.dataset.id && V.veri?.mesajlar.find(x => x.id === d.dataset.id);
      switch (d.dataset.wa) {
        case 'yeni': return yeniSohbet(); case 'hatlar': return hatlarAc(); case 'geri': return sec(''); case 'kart': return kartAc();
        case 'liste-daha': S.adet = 100; return listeYukle(); case 'eski': V.adet += 100; return sohbetYukle();
        case 'ek': return kutu.querySelector('.wa-yaz input[type=file]').click(); case 'ek-sil': V.ekler.splice(+d.dataset.i, 1); return cizEkler(); case 'alinti-sil': V.alinti = null; return cizEkler();
        case 'yanitla': V.alinti = { id: m.id, metin: (m.metin || m.medya?.ad || 'Mesaj').slice(0, 120) }; cizEkler(); return kutu.querySelector('.wa-yaz textarea').focus();
        case 'git': { const h = [...kutu.querySelectorAll('[data-mid]')].find(x => x.dataset.mid === d.dataset.id); if (!h) return bildir('Alıntılanan mesaj daha eski. “Önceki mesajlar” ile açın.'); h.scrollIntoView({ block: 'center' }); h.classList.add('parla'); return setTimeout(() => h.classList.remove('parla'), 1500); }
        case 'indir': return indir(d, true);
        case 'buyut': { const u = dosyalar.get(V.hat + '/' + d.dataset.id); if (!u) return; const p = document.createElement('div'); p.className = 'wa-buyuk'; p.tabIndex = -1; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Fotoğraf'); p.innerHTML = String(html`<img src="${u.url}" alt="${u.ad}"><a class="dugme" href="${u.url}" download="${u.ad}" target="_blank">İndir</a>`); const kapat = () => { p.remove(); d.isConnected && d.focus(); }; p.onclick = x => { if (!x.target.closest('a')) kapat(); }; p.onkeydown = x => { if (x.key === 'Escape') kapat(); }; document.body.append(p); return p.focus(); }
        case 'kaydet': { d.disabled = true; try { const u = await dosyaAl(d.dataset.id), a = document.createElement('a'); a.href = u.url; a.target = '_blank'; if (u.mime !== 'application/pdf') a.download = u.ad || 'belge'; a.click(); } catch (x) { bildir(x.message, true); } d.disabled = false; return; }
        case 'ara': { const s = V.veri?.sohbet || V.yeni; try { const t = await import('../santral-telefon.js'); if (!t.telefonHazir()) return bildir('Telefon bağlı değil. Üstteki telefon simgesinden bağlanın.', true); t.telefonlaAra('+' + s.tel, s.musteri?.id); } catch { bildir('Santral kurulu değil.', true); } }
      }
    });
    kutu.addEventListener('input', e => { if (e.target.matches('.wa-yaz textarea')) { boy(e.target); e.target.value ? taslak.set(anahtar(), e.target.value) : taslak.delete(anahtar()); } if (e.target.matches('.wa-ara input')) { clearTimeout(z); z = setTimeout(() => { S.q = e.target.value.trim(); S.adet = 40; listeYukle(); }, 250); } });
    const ekle = l => { for (const f of l) { if (f.size > 16 * 1048576) bildir(`${f.name} 16 MB’den büyük, gönderilemez.`, true); else if (V.ekler.length < 10) V.ekler.push(f); } cizEkler(); };
    kutu.addEventListener('change', e => { if (e.target.matches('.wa-hat-sec')) { S.hat = e.target.value; listeYukle(); } if (e.target.type === 'file') { ekle(e.target.files); e.target.value = ''; } });
    kutu.addEventListener('paste', e => { const l = [...(e.clipboardData?.files || [])]; if (l.length && e.target.matches('.wa-yaz textarea')) { e.preventDefault(); ekle(l); } });
    kutu.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files') && kutu.querySelector('.wa-yaz')) e.preventDefault(); });
    kutu.addEventListener('drop', e => { if (e.dataTransfer?.files.length && kutu.querySelector('.wa-yaz')) { e.preventDefault(); ekle(e.dataTransfer.files); } });
    kutu.addEventListener('submit', e => { if (!e.target.matches('.wa-yaz')) return; e.preventDefault(); yolla(); });
    kutu.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('.wa-yaz textarea')) { e.preventDefault(); yolla(); } });
    kutu.addEventListener('pointerdown', () => { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); }, { once: true });
    if (!kok.querySelector('.wa-liste')) return;
    cizListe(); cizSohbet(); listeYukle(); const q = ctx.q;
    if (q.get('sohbet')) return sec(q.get('sohbet'));
    if (q.get('musteri') || q.get('tel')) try {
      const r = await api('/whatsapp/bul', { sorgu: { musteri: q.get('musteri'), tel: q.get('tel') } }); if (V !== b) return; if (r.sohbet) return sec(r.sohbet.id);
      const h = acikHatlar(); if (h.length === 1) { const k = await api('/whatsapp/kontrol', { method: 'POST', body: { hat: h[0].id, tel: r.tel } }); if (V !== b) return; if (!k.var) return bildir('Bu numara WhatsApp kullanmıyor.', true); return sec('', { hat: h[0].id, tel: r.tel, ad: r.ad, musteri: q.get('musteri') ? { id: q.get('musteri'), sorumlu: '' } : null }); } yeniSohbet('+' + r.tel);
    } catch (e) { if (V === b) bildir(e.message, true); }
  },
};
