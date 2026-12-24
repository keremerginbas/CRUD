// Projeler: fotoğraf, bilgi, daire sayıları, sunumlar ve "Projeyi gez". /projeler liste, /projeler/:id proje sayfası.
import { html, api, adSoyad, telefon, BASE } from '../cekirdek.js';
import { modal } from '../bilesen.js';
import { bildir } from '../satis-dosya.js';
import { gez } from '../proje-gezi.js';

// Görseller oturumla korunur; bir kez okunur, sonra tarayıcı belleğinden gösterilir
const G = new Map(), blob = f => new Blob([Uint8Array.from(atob(f.veri), c => c.charCodeAt(0))], { type: f.tur });
const gorsel = id => { let p = G.get(id); if (!p) { p = api('/proje-sayfa/dosya/' + id).then(f => URL.createObjectURL(blob(f))); p.catch(() => G.delete(id)); G.set(id, p); if (G.size > 120) { const [k, v] = G.entries().next().value; G.delete(k); v.then(URL.revokeObjectURL, () => {}); } } return p; };
const doldur = kok => kok.querySelectorAll('img[data-foto]').forEach(async i => { const id = i.dataset.foto; i.removeAttribute('data-foto'); try { i.src = await gorsel(id); } catch { i.closest('.stp-kapak, button')?.classList.add('yok'); } });
const boy = b => b >= 1048576 ? (b / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' MB' : Math.ceil(b / 1024) + ' KB';
const sayilar = d => d.toplam ? html`<dl class="stp-say">${[['Müsait', d.musait], ['Opsiyonlu', d.opsiyon], ['Satıldı', d.satildi], ['Toplam', d.toplam]].map(([a, n]) => html`<div><dt>${a}</dt><dd>${n}</dd></div>`)}</dl>` : '';
const drz = d => d ? html`<span class="sts-rz ${{ 'Satışta': 'yesil', 'Yakında': 'sari' }[d] || ''}">${d}</span>` : '';
const ALAN = [['konum', 'Konum'], ['teslim', 'Teslim'], ['tapu', 'Tapu'], ['tipler', 'Daire tipleri'], ['fiyat', 'Fiyat ve ödeme'], ['ozellik', 'Özellikler'], ['mesafe', 'Mesafeler']];

// Fotoğraflar yüklenmeden önce 2000 piksele küçültülür (telefon fotoğrafları çok büyük olabiliyor)
async function kucult(f) {
  let b; try { b = await createImageBitmap(f); } catch { throw new Error(`${f.name} açılamadı. JPG ya da PNG yükleyin.`); }
  const o = Math.min(1, 2000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * o); c.height = Math.round(b.height * o); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, no) => c.toBlob(s => s ? ok(s) : no(new Error('Fotoğraf hazırlanamadı.')), 'image/jpeg', .86));
}
const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('Dosya okunamadı.')); r.readAsDataURL(b); });
const PARCA = 600 * 1024;
async function yukle(proje, dosya, ad, tur, ilerle) {
  if (dosya.size > 40 * 1048576) throw new Error(`${ad} 40 MB’den büyük.`); const son = Math.ceil(dosya.size / PARCA) - 1; let r, kimlik;
  for (let no = 0; no <= son; no++) { r = await api(`/proje-sayfa/${proje}/yukle`, { method: 'POST', body: { tur, ad, no, son, kimlik, veri: await b64(dosya.slice(no * PARCA, (no + 1) * PARCA)) } }); kimlik = r.kimlik; ilerle((no + 1) / (son + 1)); } return r;
}

const geziVeri = (p, src) => { const b = p.bilgi; return { ad: p.ad, konum: b.konum, giris: b.slogan || b.konum, tel: b.tel, wa: b.wa, bilgiler: [['Daire tipleri', b.tipler], ['Teslim', b.teslim], ['Tapu', b.tapu], ['Mesafeler', b.mesafe]].filter(x => x[1]), sahneler: src.map(({ f, u }) => ({ src: u, baslik: f.baslik, metin: f.metin })) }; };
const fotolar = p => p.dosyalar.filter(f => f.tur === 'foto');
async function geziAc(p) { const l = await Promise.all(fotolar(p).map(async f => ({ f, u: await gorsel(f.id) }))); gez(document.body, geziVeri(p, l), { kapat() {} }); }
/** Müşteriye gönderilebilen tek dosyalık gezinti sayfası: görseller ve kod içine gömülür */
async function geziIndir(p) {
  const [js, css, ...l] = await Promise.all([...['js/proje-gezi.js', 'css/proje-gezi.css'].map(y => fetch(`${BASE}/${y}`).then(r => { if (!r.ok) throw new Error('Gezinti hazırlanamadı.'); return r.text(); })), ...fotolar(p).map(async f => { const d = await api('/proje-sayfa/dosya/' + f.id); return { f, u: `data:${d.tur};base64,${d.veri}` }; })]);
  const guvenli = s => s.replace(/<(?=[!/])/g, '\\u003c'), sayfa = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${html`${p.ad}`}</title><link rel="icon" href="data:,"><style>body{margin:0;background:#141a22}${css}</style></head><body><script type="module">\n${js.replace('export function gez', 'function gez')}\ngez(document.body, ${guvenli(JSON.stringify(geziVeri(p, l)))});\n</` + 'script></body></html>';
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([sayfa], { type: 'text/html' })); a.download = p.ad.toLocaleLowerCase('tr-TR').replace(/[ığüşöç]/g, c => 'igusoc'['ığüşöç'.indexOf(c)]).replace(/[^a-z0-9]+/g, '-') + '-gezinti.html'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}

function sayfaHtml(p, y, sec) {
  const f = fotolar(p), d = p.dosyalar.filter(x => x.tur !== 'foto'), b = p.bilgi, s = f.find(x => x.id === sec) || f[0], alt = ALAN.filter(([k]) => b[k]);
  return html`<header class="sts-sayfa-bas"><div><p><a href="/projeler">Projeler</a></p><h1>${p.ad}</h1>${b.slogan ? html`<p>${b.slogan}</p>` : ''}</div><div class="sts-dg">${f.length ? html`<button type="button" class="dugme birincil" data-pj="gez">Projeyi gez</button><button type="button" class="dugme" data-pj="indir">Gezinti dosyasını indir</button>` : ''}${y ? html`<button type="button" class="dugme" data-pj="duzenle">Bilgileri düzenle</button>` : ''}</div></header>
    <div class="stp-ust"><div class="stp-galeri">${s ? html`<div class="stp-buyuk"><img data-foto="${s.id}" alt="${s.baslik || p.ad}">${s.baslik ? html`<span>${s.baslik}</span>` : ''}</div><div class="stp-serit">${f.map(x => html`<button type="button" data-pj="sec" data-id="${x.id}" aria-label="${x.baslik || x.ad}" aria-pressed="${x === s}"><img data-foto="${x.id}" alt=""></button>`)}</div>` : html`<div class="sts-kart sts-bosluk"><b>Henüz fotoğraf yok</b><p>Fotoğraf eklediğinizde proje sayfası ve gezinti kendiliğinden oluşur.</p></div>`}
      ${y ? html`<div class="sts-dg stp-foto-dg"><label class="dugme ikincil sts-yukle">Fotoğraf ekle<input type="file" data-pj-yukle="foto" accept="image/*" multiple></label>${s ? html`<button type="button" class="dugme ikincil" data-pj="yazi" data-id="${s.id}">Başlık yaz</button><button type="button" class="dugme ikincil" data-pj="sol" data-id="${s.id}" ${s === f[0] ? 'disabled' : ''}>Öne al</button><button type="button" class="dugme ikincil" data-pj="sag" data-id="${s.id}" ${s === f.at(-1) ? 'disabled' : ''}>Geriye al</button><button type="button" class="dugme ikincil" data-pj="sil" data-id="${s.id}">Fotoğrafı sil</button>` : ''}</div>` : ''}</div>
      <aside class="sts-kart stp-bilgi">${drz(p.durum)}${sayilar(p.daire)}${alt.length ? html`<dl>${alt.map(([k, ad]) => html`<div><dt>${ad}</dt><dd>${b[k]}</dd></div>`)}</dl>` : html`<p class="sts-soluk">${y ? 'Proje bilgileri boş. “Bilgileri düzenle” ile doldurun; WhatsApp asistanı müşterilere buradaki bilgilerle cevap verir.' : 'Proje bilgileri henüz girilmedi.'}</p>`}</aside></div>
    ${b.aciklama ? html`<div class="sts-kart stp-metin">${b.aciklama}</div>` : ''}
    <div class="sts-bas"><h2 class="sts-h2">Sunumlar ve dosyalar</h2>${y ? html`<label class="dugme ikincil sts-yukle">Dosya ekle<input type="file" data-pj-yukle="belge" accept="application/pdf,image/jpeg,image/png" multiple></label>` : ''}</div>
    ${d.length ? html`<div class="sts-kart sts-tablo"><table><thead><tr><th>Dosya</th><th>Boyut</th><th>Kim görür</th><th></th></tr></thead><tbody>${d.map(x => html`<tr><td><b>${x.ad}</b></td><td>${boy(x.boy)}</td><td>${y ? html`<select class="alan" data-pj-ic="${x.id}" aria-label="Kim görür"><option value="">Müşteriye gönderilebilir</option><option value="1" ${x.ic ? 'selected' : ''}>Yalnız ekip</option></select>` : x.ic ? 'Yalnız ekip' : 'Müşteriye gönderilebilir'}</td><td class="sts-sag"><button type="button" class="dugme ikincil kucuk" data-pj="ac" data-id="${x.id}">Aç</button>${y && x.mime.startsWith('image/') ? html`<button type="button" class="dugme birincil kucuk" data-pj="foto" data-id="${x.id}">Fotoğraflara taşı</button>` : ''}${x.ic ? '' : html`<button type="button" class="dugme birincil kucuk" data-pj="wa" data-id="${x.id}" title="WhatsApp’tan müşteriye gönder">Gönder</button>`}${y ? html`<button type="button" class="dugme ikincil kucuk" data-pj="sil" data-id="${x.id}">Sil</button>` : ''}</td></tr>`)}</tbody></table></div>` : html`<div class="sts-kart sts-bosluk"><b>Dosya yok</b><p>Sunum ve kat planı PDF’lerini buraya ekleyin; ekip tek tıkla müşteriye gönderir.</p></div>`}<p class="stp-durum" role="status"></p>`;
}
function duzenle(p, durumlar, kaydet) {
  const b = p.bilgi, a = (k, ad, ek = '', uzun = 0) => html`<label class="sts-alan ${uzun ? 'tam' : ''}"><span>${ad}</span>${uzun ? html`<textarea class="alan" name="${k}" rows="${uzun}" placeholder="${ek}">${b[k]}</textarea>` : html`<input class="alan" name="${k}" value="${b[k]}" placeholder="${ek}">`}</label>`;
  const m = modal(p.ad, html`<form class="sts"><div class="sts-izg"><label class="sts-alan"><span>Durum</span><select class="alan" name="durum"><option value="">Seçilmedi</option>${durumlar.map(d => html`<option ${d === b.durum ? 'selected' : ''}>${d}</option>`)}</select></label>${a('konum', 'Konum', 'Ör. Milas, Muğla')}${a('teslim', 'Teslim', 'Ör. Nisan 2027')}${a('tapu', 'Tapu', 'Ör. Kat irtifakı, 2027 başı')}${a('slogan', 'Kısa tanıtım cümlesi')}${a('tel', 'Telefon')}${a('wa', 'WhatsApp numarası', 'Gezinti sayfasındaki düğme için')}${a('harita', 'Satış ofisi konum bağlantısı', 'SMS’lerdeki konum için harita bağlantısı')}${a('tipler', 'Daire tipleri', 'Ör. 1+1, 2+1, 3+1')}${a('fiyat', 'Fiyat ve ödeme', 'Müşteriye söylenebilecek fiyat bilgisi', 2)}${a('mesafe', 'Mesafeler', 'Her satıra bir tane', 3)}${a('ozellik', 'Özellikler', '', 3)}${a('aciklama', 'Tanıtım', '', 5)}</div><p class="sts-soluk">WhatsApp asistanı müşterilere bu bilgilerle cevap verir. Yalnız müşterinin bilebileceği şeyleri yazın.</p><p class="sts-hata" role="alert"></p></form>`, { genislik: 760, altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme birincil" data-tamam>Kaydet</button>` });
  const f = m.kok.querySelector('form'), t = m.kok.querySelector('[data-tamam]'), yap = async e => { e.preventDefault(); t.disabled = true; try { await kaydet(Object.fromEntries(new FormData(f))); m.kapat(); } catch (x) { f.querySelector('.sts-hata').textContent = x.message; t.disabled = false; } }; t.addEventListener('click', yap); f.addEventListener('submit', yap);
}
function yaziYaz(f, kaydet) {
  const m = modal('Fotoğrafın başlığı', html`<div class="sts sts-pencere"><label class="sts-alan"><span>Başlık</span><input class="alan" maxlength="80" value="${f.baslik}" placeholder="Ör. Salon"></label><label class="sts-alan"><span>Açıklama</span><textarea class="alan" rows="3" maxlength="300">${f.metin}</textarea></label></div>`, { aciklama: 'Gezintide fotoğrafın üzerinde görünür.', altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme birincil" data-tamam>Kaydet</button>` }), g = m.kok.querySelector('input'); g.focus();
  m.kok.querySelector('[data-tamam]').addEventListener('click', async () => { await kaydet({ baslik: g.value, metin: m.kok.querySelector('textarea').value }); m.kapat(); });
}
async function waGonder(f) {
  let d; try { d = await api('/whatsapp/durum'); } catch { return bildir('WhatsApp bölümü kurulu değil.', true); } const hat = (d.hatlar || []).filter(h => h.durum === 'acik'); if (!hat.length) return bildir('Bağlı bir WhatsApp hattınız yok.', true); let kim = null, z = 0, no = 0;
  const m = modal('WhatsApp’tan gönder', html`<div class="sts sts-pencere"><label class="sts-alan"><span>Müşteri</span><input class="alan" type="search" placeholder="Ad ya da telefon yazın"></label><div class="stp-bul"></div>${hat.length > 1 ? html`<label class="sts-alan"><span>Hat</span><select class="alan">${hat.map(h => html`<option value="${h.id}">${h.ad || h.numara}</option>`)}</select></label>` : ''}<label class="sts-alan"><span>Mesaj (isteğe bağlı)</span><textarea class="alan" rows="2" maxlength="1000"></textarea></label><p class="sts-hata" role="alert"></p></div>`, { aciklama: f.ad, altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme birincil" data-tamam disabled>Gönder</button>` });
  const q = s => m.kok.querySelector(s), ara = q('[type=search]'), bul = q('.stp-bul'), t = q('[data-tamam]'), h = q('.sts-hata'); ara.focus();
  ara.addEventListener('input', () => { kim = null; t.disabled = true; clearTimeout(z); z = setTimeout(async () => { const n = ++no, s = ara.value.trim(); if (s.length < 2) { bul.innerHTML = ''; return; } try { const r = await api('/leads', { sorgu: { q: s, search: s, limit: 6 } }); if (n === no) bul.innerHTML = String((r.items || []).length ? html`${r.items.slice(0, 6).map(l => html`<button type="button" data-l="${l.id}"><b>${adSoyad(l.contact) || 'Adsız'}</b> <span>${telefon(l.contact?.gsm_normalized)}</span></button>`)}` : html`<p class="sts-soluk">Müşteri bulunamadı.</p>`); } catch (x) { h.textContent = x.message; } }, 300); });
  bul.addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (!b) return; kim = b.dataset.l; ara.value = b.querySelector('b').textContent; bul.innerHTML = ''; t.disabled = false; });
  t.addEventListener('click', async () => { t.disabled = true; t.textContent = 'Gönderiliyor…'; h.textContent = ''; try { await api(`/proje-sayfa/dosya/${f.id}/whatsapp`, { method: 'POST', body: { lead_id: kim, hat: q('select')?.value || hat[0].id, metin: q('textarea').value } }); m.kapat(); bildir('Gönderildi.'); } catch (x) { h.textContent = x.message; t.disabled = false; t.textContent = 'Gönder'; } });
}

export default {
  baslik: 'Projeler',
  async ciz({ p }) {
    if (p?.id) { this.v = await api('/proje-sayfa/' + p.id); return html`<div class="sts sts-sayfa" data-pj-kok>${sayfaHtml(this.v, this.v.yonetici)}</div>`; } this.v = null; const r = await api('/proje-sayfa');
    return html`<div class="sts sts-sayfa"><header class="sts-sayfa-bas"><div><h1>Projeler</h1><p>Fotoğraflar, bilgiler, sunumlar ve müşteriye gösterilecek gezinti.</p></div>${r.yonetici ? html`<div class="sts-dg"><a class="dugme" href="/settings?section=projects">Proje ekle</a></div>` : ''}</header>${r.items.length ? html`<div class="stp-liste">${r.items.map(x => html`<a class="sts-kart" href="/projeler/${x.id}"><div class="stp-kapak ${x.kapak ? '' : 'yok'}">${x.kapak ? html`<img data-foto="${x.kapak}" alt="">` : html`<span>${x.ad}</span>`}</div><div class="stp-alt"><b>${x.ad}</b>${drz(x.durum || (x.aktif ? '' : 'Satışa kapalı'))}<p>${x.konum || 'Konum yazılmadı'}</p>${x.daire.toplam ? html`<p>${x.daire.musait} müsait, ${x.daire.satildi} satıldı, toplam ${x.daire.toplam} daire</p>` : ''}</div></a>`)}</div>` : html`<div class="sts-kart sts-bosluk"><b>Proje yok</b><p>Projeler, Ayarlar’daki Projeler bölümünden eklenir.</p></div>`}</div>`;
  },
  sonra(kok) {
    doldur(kok); const k = kok.querySelector('[data-pj-kok]'); if (!k) return; let v = this.v, sec = null; const { yonetici: y, durumlar } = v;
    const ciz = r => { if (r) v = { ...v, ...r }; if (k.isConnected) { k.innerHTML = String(sayfaHtml(v, y, sec)); doldur(k); } }, bul = id => v.dosyalar.find(f => f.id === id), put = (id, body) => api('/proje-sayfa/dosya/' + id, { method: 'PUT', body });
    k.addEventListener('click', async e => {
      const b = e.target.closest('[data-pj]'); if (!b) return; const id = b.dataset.id, f = id && bul(id);
      try { switch (b.dataset.pj) {
        case 'gez': b.disabled = true; try { await geziAc(v); } finally { b.disabled = false; } return;
        case 'indir': b.disabled = true; try { await geziIndir(v); bildir('Gezinti dosyası indirildi. WhatsApp ya da e-postayla gönderebilirsiniz.'); } finally { b.disabled = false; } return;
        case 'duzenle': return duzenle(v, durumlar, async o => { ciz(await api('/proje-sayfa/' + v.id, { method: 'PUT', body: o })); bildir('Kaydedildi.'); });
        case 'sec': sec = id; return ciz();
        case 'yazi': return yaziYaz(f, async o => ciz(await put(id, o)));
        case 'sol': case 'sag': sec = id; return ciz(await put(id, { yon: b.dataset.pj === 'sol' ? -1 : 1 }));
        case 'foto': b.disabled = true; ciz(await put(id, { tur: 'foto' })); return bildir('Fotoğraflara taşındı.');
        case 'sil': if (confirm(`${f.baslik || f.ad} silinsin mi?`)) ciz(await api('/proje-sayfa/dosya/' + id, { method: 'DELETE' })); return;
        case 'ac': { const w = window.open('', '_blank'), u = await gorsel(id).catch(x => { w?.close(); throw x; }); if (w) w.location = u; return; }
        case 'wa': return waGonder(f);
      } } catch (x) { bildir(x.message, true); }
    });
    k.addEventListener('change', async e => {
      const g = e.target; if (g.dataset.pjIc) { try { ciz(await put(g.dataset.pjIc, { ic: !!g.value })); } catch (x) { bildir(x.message, true); } return; } if (!g.dataset.pjYukle) return; const tur = g.dataset.pjYukle, l = [...g.files], uyar = e => { e.preventDefault(); }; if (!l.length) return; g.disabled = true; addEventListener('beforeunload', uyar); let r = null, hata = '', n = 0;
      for (const f of l) try { const d = tur === 'foto' ? await kucult(f) : f; r = await yukle(v.id, d, f.name, tur, o => { const s = k.querySelector('.stp-durum'); if (s) s.textContent = `${l.length > 1 ? `${l.indexOf(f) + 1}/${l.length} ` : ''}${f.name}: %${Math.round(o * 100)}`; }); n++; } catch (x) { hata = x.message; }
      removeEventListener('beforeunload', uyar); ciz(r); hata ? bildir(hata, true) : bildir(n > 1 ? `${n} dosya yüklendi.` : 'Yüklendi.');
    });
  },
};
