// WhatsApp yönetim bölümleri: Bağlantılar (hatlar), Personel (kim hangi hattı görür), Performans. Yalnız yönetici açar.
import { html, ham, api, durum } from '../cekirdek.js';
import { modal } from '../bilesen.js';
import { durumOku } from '../whatsapp-bildirim.js';
import { asistanCiz } from './whatsapp-asistan.js';
import { I, telYaz, bildir, sureYaz, gecen } from '../whatsapp-ortak.js';

const DURUM = { acik: 'Bağlı', baglaniyor: 'Kod bekliyor', kapali: 'Bağlı değil' };
const S = { q: '', gorunum: 'kart', kq: '', gun: 7, hat: '' }; try { S.gorunum = localStorage.getItem('soa-wa-hat-gorunum') || 'kart'; } catch { /* saklanamıyor */ }
const yonetici = u => ['OWNER', 'ADMIN'].includes(u.role), ekip = () => durum.kullanicilar.filter(u => u.is_active !== false), kisiAdi = u => [u.first_name, u.last_name].filter(Boolean).join(' ');
const kucuk = t => String(t || '').toLocaleLowerCase('tr'), sayi = n => Number(n || 0).toLocaleString('tr-TR');
const tarih = t => t ? new Date(t).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: 'numeric' }) : '–';
const rozet = d => html`<span class="wa-hap ${d}">${DURUM[d]}</span>`;
const gorenler = h => h.herkes ? ['Bütün ekip'] : [...h.kisiler.map(id => durum.kullanicilar.find(u => u.id === id)).filter(Boolean).map(kisiAdi), ...(h.kisiler.length ? [] : ['Yalnız yöneticiler'])];
let B = null; // açık bölüm

export function bolumCiz(bolum, kok, ek) {
  B = { bolum, kok, ...ek, hatlar: null, no: 0 }; kok.innerHTML = '<p class="wa-bos">Yükleniyor</p>'; if (bolum === 'asistan') return asistanCiz(kok);
  kok.addEventListener('click', tikla); kok.addEventListener('input', e => { if (e.target.matches('[data-hq]')) { S.q = e.target.value; hatListe(); } if (e.target.matches('[data-kq]')) { S.kq = e.target.value; kisiListe(); } });
  kok.addEventListener('change', e => { if (e.target.matches('[data-ph]')) { S.hat = e.target.value; perfYukle(); } }); return yukle();
}
let zaman = 0;
/** Yeni mesaj ya da hat değişikliği gelince sayılar yenilenir (en çok 4 saniyede bir). */
export function bolumTazele(hemen = false) { if (!B?.kok.isConnected || ['performans', 'asistan'].includes(B.bolum)) return; clearTimeout(zaman); zaman = setTimeout(() => B?.kok.isConnected && yukle(true), hemen ? 0 : 4000); }
async function yukle(sessiz) {
  if (B.bolum === 'performans') return perfYukle(); const b = B, no = ++b.no;
  try { const r = await api('/whatsapp/hatlar'); if (B !== b || no !== b.no || !b.kok.isConnected) return; b.hatlar = r.items; } catch (e) { if (B === b && !b.hatlar) b.kok.innerHTML = String(html`<p class="wa-bos">${e.message}</p>`); return; }
  if (b.bolum === 'hatlar') { if (sessiz && b.kok.querySelector('.wa-hizgara')) { b.kok.querySelector('.wa-hat-oz').outerHTML = String(hatOzet()); hatListe(); } else hatSayfa(); } else if (sessiz && b.kok.querySelector('.wa-personel')) kisiListe(); else kisiSayfa();
}
async function tikla(e) {
  const g = e.target.closest('[data-gorunum]'); if (g) { S.gorunum = g.dataset.gorunum; try { localStorage.setItem('soa-wa-hat-gorunum', S.gorunum); } catch { /* saklanamıyor */ } B.kok.querySelectorAll('[data-gorunum]').forEach(x => x.setAttribute('aria-pressed', x === g)); return hatListe(); }
  const gn = e.target.closest('[data-gun]'); if (gn) { S.gun = +gn.dataset.gun; B.kok.querySelectorAll('[data-gun]').forEach(x => x.setAttribute('aria-pressed', x === gn)); return perfYukle(); }
  const d = e.target.closest('[data-y]'); if (!d) return; const h = B.hatlar?.find(x => x.id === d.closest('[data-hat]')?.dataset.hat), bitti = async () => { await durumOku().catch(() => {}); bolumTazele(true); };
  if (d.dataset.y === 'ekle') return hatAyar(null, bitti); if (d.dataset.y === 'qr') return qrAc(h, bitti); if (d.dataset.y === 'ayar') return hatAyar(h, bitti); if (d.dataset.y === 'sohbet') return B.sohbetAc(h.id); if (d.dataset.y === 'kisi') return kisiAyar(d.dataset.id, bitti);
}

// ---------- Bağlantılar ----------
function hatOzet() { const l = B.hatlar, n = l.filter(h => h.durum === 'acik').length; return html`<div class="wa-hat-oz"><p><b>${n}</b> / ${l.length}<small>numara bağlı</small></p><div class="wa-cubuklar" aria-hidden="true">${l.map(h => html`<i class="${h.durum}" title="${h.ad}: ${DURUM[h.durum]}"></i>`)}</div><button type="button" class="dugme birincil" data-y="ekle">Numara ekle</button></div>`; }
function hatSayfa() {
  B.kok.innerHTML = String(html`${hatOzet()}<div class="wa-arac"><div class="wa-ara">${I.ara}<input type="search" data-hq placeholder="Ad veya numara ara" aria-label="Hatlarda ara" value="${S.q}"></div><div class="wa-ikili" role="group" aria-label="Görünüm">${[['kart', 'Kart'], ['liste', 'Liste']].map(([k, a]) => html`<button type="button" data-gorunum="${k}" aria-pressed="${S.gorunum === k}">${a}</button>`)}</div></div><div class="wa-hizgara"></div>`); hatListe();
}
const dugmeler = h => html`${h.durum === 'acik' ? html`<button type="button" class="dugme ikincil" data-y="sohbet">Sohbetleri aç</button>` : html`<button type="button" class="dugme birincil" data-y="qr">${h.numara ? 'Yeniden bağla' : 'QR okut'}</button>`}<button type="button" class="dugme ikincil" data-y="ayar">Ayarlar</button>`;
function hatListe() {
  const k = B.kok.querySelector('.wa-hizgara'); if (!k) return; const q = kucuk(S.q.trim()), r = q.replace(/\D/g, ''), l = B.hatlar.filter(h => !q || kucuk(h.ad + ' ' + h.profil).includes(q) || (r.length > 2 && h.numara.includes(r.replace(/^0/, ''))));
  const bek = h => h.bekleyen ? html`${sayi(h.sohbet)}, <strong>${sayi(h.bekleyen)} yanıt bekliyor</strong>` : sayi(h.sohbet);
  k.className = 'wa-hizgara ' + (S.gorunum === 'liste' ? '' : 'kartli');
  k.innerHTML = String(!l.length ? html`<p class="wa-bos">Aramaya uyan hat yok.</p>` : S.gorunum === 'liste' ? html`<div class="wa-tablo"><table><thead><tr><th>Hat</th><th>Durum</th><th>Bugün gelen</th><th>Bugün giden</th><th>Sohbet</th><th>Son mesaj</th><th></th></tr></thead><tbody>${l.map(h => html`<tr data-hat="${h.id}"><td><b>${h.ad}</b><small>${telYaz(h.numara) || 'Henüz bağlanmadı'}</small></td><td>${rozet(h.durum)}</td><td>${sayi(h.gelen)}</td><td>${sayi(h.giden)}</td><td>${bek(h)}</td><td>${gecen(h.son)}</td><td class="wa-dgler">${dugmeler(h)}</td></tr>`)}</tbody></table></div>`
    : l.map(h => { const g = gorenler(h); return html`<article class="wa-hkart ${h.durum}" data-hat="${h.id}"><header><h3>${h.ad}</h3>${rozet(h.durum)}</header><div class="wa-hprofil"><span class="wa-av" aria-hidden="true">${(h.profil || h.ad).slice(0, 2).toLocaleUpperCase('tr')}</span><span><b>${h.profil || (h.numara ? h.ad : 'Profil bekleniyor')}</b><small>${telYaz(h.numara) || 'QR kod henüz okutulmadı'}</small></span></div>
      <dl>${h.baglandi ? html`<div><dt>Bağlandı</dt><dd>${tarih(h.baglandi)}</dd></div>` : ''}<div><dt>Son mesaj</dt><dd>${gecen(h.son)}</dd></div><div><dt>Bugün</dt><dd>${sayi(h.gelen)} gelen, ${sayi(h.giden)} giden</dd></div><div><dt>Sohbet</dt><dd>${bek(h)}</dd></div></dl><p class="wa-gorenler" title="${g.join(', ')}">${g.slice(0, 3).map(a => html`<span>${a}</span>`)}${g.length > 3 ? html`<span>+${g.length - 3}</span>` : ''}</p><footer>${dugmeler(h)}</footer></article>`; }).join(''));
}
const kisiSecim = h => html`<fieldset class="wa-kimler"><legend>Bu hattı kimler görsün?</legend><label><input type="radio" name="herkes" value="1" ${!h || h.herkes ? 'checked' : ''}>Bütün ekip</label><label><input type="radio" name="herkes" value="0" ${h && !h.herkes ? 'checked' : ''}>Yalnız seçtiğim kişiler ve yöneticiler</label><div class="wa-kisiler" ${!h || h.herkes ? 'hidden' : ''}>${ekip().filter(u => !yonetici(u)).map(u => html`<label><input type="checkbox" name="kisi" value="${u.id}" ${h?.kisiler.includes(u.id) ? 'checked' : ''}>${kisiAdi(u)}</label>`)}</div></fieldset>`;
/** Hat ekleme (h yoksa) ve hat ayarları penceresi */
export function hatAyar(h, bitti) {
  const m = modal(h ? h.ad + ' ayarları' : 'Numara ekle', html`<form class="wa-form" id="wa-hat-form"><label>Hat adı<input class="alan" name="ad" maxlength="40" required placeholder="Ör. Satış" value="${h?.ad || ''}"></label>${kisiSecim(h)}<p class="wa-hata" role="alert"></p>${h ? html`<div class="wa-tehlike">${h.durum === 'acik' ? html`<button type="button" class="dugme ikincil" data-x="cikis">Bağlantıyı kes</button>` : ''}<button type="button" class="dugme ikincil" data-x="sil">Hattı kaldır</button></div>` : ''}</form>`, { genislik: 520, altCubuk: html`<button type="button" class="dugme ikincil" data-kapat>Vazgeç</button><button class="dugme birincil" form="wa-hat-form">${h ? 'Kaydet' : 'Devam et, QR kodu göster'}</button>` });
  const f = m.kok.querySelector('form'), d = m.kok.querySelector('[form=wa-hat-form]'), hata = x => { f.querySelector('.wa-hata').textContent = x.message; }; if (!h) f.ad.focus();
  f.addEventListener('change', e => { if (e.target.name === 'herkes') f.querySelector('.wa-kisiler').hidden = f.herkes.value === '1'; });
  f.addEventListener('submit', async e => {
    e.preventDefault(); d.disabled = true; f.querySelector('.wa-hata').textContent = ''; const g = { ad: f.ad.value, herkes: f.herkes.value === '1', kisiler: [...f.querySelectorAll('[name=kisi]:checked')].map(i => i.value) };
    try { const r = await api('/whatsapp/hatlar' + (h ? '/' + h.id : ''), { method: h ? 'PATCH' : 'POST', body: g }); m.kapat(); if (h) bildir('Kaydedildi.'); else qrAc(r, bitti); bitti(); } catch (x) { hata(x); d.disabled = false; }
  });
  f.addEventListener('click', async e => {
    const b = e.target.closest('[data-x]'); if (!b) return; const sil = b.dataset.x === 'sil';
    if (!confirm(sil ? `${h.ad} hattı kaldırılsın mı? Bu hattın sohbetleri ekranda görünmez olur.` : `${h.ad} hattının bağlantısı kesilsin mi? Yeniden bağlayana kadar bu hattan mesaj alınıp gönderilemez.`)) return; b.disabled = true;
    try { await api('/whatsapp/hatlar/' + h.id + (sil ? '' : '/cikis'), sil ? { method: 'DELETE' } : { method: 'POST', body: {} }); m.kapat(); bitti(); } catch (x) { hata(x); b.disabled = false; }
  });
}
export async function qrAc(h, bitti) {
  const m = modal(h.ad + ' hattını bağla', html`<div class="wa-qr"><div class="wa-qr-kutu"><p>Kod hazırlanıyor</p></div><ol><li>Telefonda WhatsApp’ı açın.</li><li><b>Ayarlar</b>, sonra <b>Bağlı cihazlar</b> bölümüne girin.</li><li><b>Cihaz bağla</b> deyip bu kodu okutun.</li></ol><p class="wa-not">Kod kendiliğinden yenilenir. Telefondaki WhatsApp kullanılmaya devam eder.</p></div>`, { genislik: 620 }), k = m.kok.querySelector('.wa-qr-kutu'); let son = null;
  while (m.kok.isConnected) {
    try { const r = await api('/whatsapp/hatlar/' + h.id + '/qr'); if (!m.kok.isConnected) return; if (r.durum === 'acik') { m.kapat(); bildir(h.ad + ' hattı bağlandı.'); return bitti(); } if (r.qr && r.qr !== son) { son = r.qr; k.innerHTML = String(html`<img src="${r.qr}" alt="WhatsApp bağlama kodu">`); } }
    catch (e) { son = null; k.textContent = e.message; }
    await new Promise(r => setTimeout(r, 2500));
  }
}

// ---------- Personel ----------
function kisiSayfa() { B.kok.innerHTML = String(html`<div class="wa-arac"><div class="wa-ara">${I.ara}<input type="search" data-kq placeholder="Personel ara" aria-label="Personel ara" value="${S.kq}"></div><span class="wa-say">${ekip().length} kişi</span></div><div class="wa-tablo wa-personel"></div>`); kisiListe(); }
const kisiHatlari = u => B.hatlar.filter(h => h.herkes || h.kisiler.includes(u.id));
function kisiListe() {
  const q = kucuk(S.kq.trim()), l = ekip().filter(u => !q || kucuk(kisiAdi(u)).includes(q));
  B.kok.querySelector('.wa-personel').innerHTML = String(html`<table><thead><tr><th>Personel</th><th>Gördüğü hatlar</th><th></th></tr></thead><tbody>${l.map(u => { const y = yonetici(u), hl = y ? [] : kisiHatlari(u); return html`<tr><td><b>${kisiAdi(u)}</b><small>${y ? 'Yönetici' : u.title || u.email || ''}</small></td><td><p class="wa-gorenler">${y || (hl.length && hl.length === B.hatlar.length) ? html`<span class="hepsi">Bütün hatlar</span>` : hl.length ? hl.map(h => html`<span>${h.ad}</span>`) : html`<em>Hiçbiri</em>`}</p></td><td class="wa-dgler">${y ? '' : html`<button type="button" class="dugme ikincil" data-y="kisi" data-id="${u.id}">Hatları seç</button>`}</td></tr>`; })}</tbody></table>${l.length ? '' : html`<p class="wa-bos">Aramaya uyan kişi yok.</p>`}`);
}
function kisiAyar(id, bitti) {
  const u = durum.kullanicilar.find(x => x.id === id), var_ = new Set(kisiHatlari(u).map(h => h.id));
  const m = modal(kisiAdi(u), html`<form class="wa-form" id="wa-kisi-form"><fieldset class="wa-kimler"><legend>Hangi hatların sohbetlerini görsün?</legend><div class="wa-kisiler">${B.hatlar.map(h => html`<label><input type="checkbox" value="${h.id}" ${var_.has(h.id) ? 'checked' : ''}>${h.ad}</label>`)}</div></fieldset><p class="wa-hata" role="alert"></p></form>`, { genislik: 460, altCubuk: html`<button type="button" class="dugme ikincil" data-kapat>Vazgeç</button><button class="dugme birincil" form="wa-kisi-form">Kaydet</button>` });
  m.kok.querySelector('form').addEventListener('submit', async e => { e.preventDefault(); const d = m.kok.querySelector('.birincil'), f = e.target; d.disabled = true; try { await api('/whatsapp/personel/' + id, { method: 'PATCH', body: { hatlar: [...f.querySelectorAll('input:checked')].map(i => i.value) } }); m.kapat(); bildir('Kaydedildi.'); bitti(); } catch (x) { f.querySelector('.wa-hata').textContent = x.message; d.disabled = false; } });
}

// ---------- Performans ----------
const GUN = [[1, 'Bugün'], [7, '7 gün'], [30, '30 gün'], [90, '90 gün']];
async function perfYukle() {
  const b = B, no = ++b.no; if (!b.kok.querySelector('.wa-perf')) {
    const { hatlar } = await api('/whatsapp/durum').catch(() => ({ hatlar: [] })); if (B !== b) return; if (!hatlar.some(h => h.id === S.hat)) S.hat = ''; b.adlar = new Map(hatlar.map(h => [h.id, h.ad]));
    b.kok.innerHTML = String(html`<div class="wa-arac"><div class="wa-ikili" role="group" aria-label="Süre">${GUN.map(([g, a]) => html`<button type="button" data-gun="${g}" aria-pressed="${S.gun === g}">${a}</button>`)}</div><select class="wa-hat-sec" data-ph aria-label="Hat"><option value="">Bütün hatlar</option>${hatlar.map(h => html`<option value="${h.id}" ${S.hat === h.id ? 'selected' : ''}>${h.ad}</option>`)}</select></div><div class="wa-perf"></div>`);
  }
  const k = b.kok.querySelector('.wa-perf'); k.classList.add('bekliyor');
  try { const r = await api('/whatsapp/performans', { sorgu: { gun: S.gun, hat: S.hat } }); if (B !== b || no !== b.no) return; perfCiz(k, r); } catch (e) { if (B === b && no === b.no) k.innerHTML = String(html`<p class="wa-bos">${e.message}</p>`); } k.classList.remove('bekliyor');
}
const gunKisa = g => g.slice(8) + '.' + g.slice(5, 7), ustSinir = n => { if (n <= 4) return 4; const p = 10 ** Math.floor(Math.log10(n)); return [1, 2, 4, 5, 8, 10].map(x => x * p).find(x => x >= n); };
const izgara = (ust, G, Y) => [0, .5, 1].map(o => html`<line x1="38" x2="${G}" y1="${8 + Y - Y * o}" y2="${8 + Y - Y * o}" class="cz"></line><text x="32" y="${12 + Y - Y * o}" text-anchor="end">${sayi(ust * o)}</text>`);
const yavas = (v, h) => v != null && v > h ? 'gec' : '';
function perfCiz(k, r) {
  const t = r.toplam, G = 640, Y = 180, gl = r.gunluk, u = ustSinir(Math.max(...gl.flatMap(g => [g.gelen, g.giden]))), x = i => gl.length < 2 ? (38 + G) / 2 : 44 + i * (G - 56) / (gl.length - 1), yy = v => 8 + Y - v / u * Y, cizgi = a => gl.map((g, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + yy(g[a]).toFixed(1)).join(''), adim = Math.ceil(gl.length / 7);
  const su = ustSinir(Math.max(...r.saat)), sg = (G - 44) / 24, kutu = (d, a, c = '') => html`<div class="${c}"><b>${d}</b><small>${a}</small></div>`;
  const cubuk = (v, i) => { const h = v / su * Y, w = sg - 4, X = 44 + i * sg + 2, r2 = Math.min(4, h); return v ? `<path class="s1d" d="M${X} ${8 + Y}V${8 + Y - h + r2}Q${X} ${8 + Y - h} ${X + r2} ${8 + Y - h}H${X + w - r2}Q${X + w} ${8 + Y - h} ${X + w} ${8 + Y - h + r2}V${8 + Y}Z"/>` : ''; };
  k.innerHTML = String(html`<div class="wa-sayilar">${kutu(sayi(t.gelen), 'gelen mesaj')}${kutu(sayi(t.giden), 'giden mesaj')}${kutu(sayi(t.yeni), 'yeni kişi')}${kutu(sureYaz(t.medyan), 'tipik ilk yanıt süresi', yavas(t.medyan, r.hedef))}${kutu(sureYaz(t.ortalama), 'ortalama ilk yanıt süresi', yavas(t.ortalama, r.hedef))}${kutu(sayi(t.bekleyen), t.geciken ? `yanıt bekliyor, ${sayi(t.geciken)} tanesi 15 dakikayı geçti` : 'yanıt bekliyor', t.geciken ? 'gec' : '')}</div>
    <div class="wa-grafikler">${gl.length > 1 ? html`<figure data-g="gun"><figcaption>Günlük mesaj sayısı<span class="wa-lejant"><i class="s1"></i>Gelen<i class="s2"></i>Giden</span></figcaption><div class="wa-cizim"><svg viewBox="0 0 ${G} 214" role="img" aria-label="Günlük gelen ve giden mesaj sayısı" tabindex="0">${izgara(u, G, Y)}${gl.map((g, i) => (gl.length - 1 - i) % adim ? '' : html`<text x="${x(i)}" y="208" text-anchor="middle">${gunKisa(g.gun)}</text>`)}<line class="imlec" y1="8" y2="${8 + Y}" hidden></line>${ham(`<path class="s1c" d="${cizgi('gelen')}"/><path class="s2c" d="${cizgi('giden')}"/>`)}</svg><div class="wa-ipucu" hidden></div></div><details><summary>Tablo olarak göster</summary><table><thead><tr><th>Gün</th><th>Gelen</th><th>Giden</th></tr></thead><tbody>${gl.map(g => html`<tr><td>${gunKisa(g.gun)}</td><td>${sayi(g.gelen)}</td><td>${sayi(g.giden)}</td></tr>`)}</tbody></table></details></figure>` : ''}
    <figure data-g="saat"><figcaption>Müşteriler hangi saatte yazıyor?</figcaption><div class="wa-cizim"><svg viewBox="0 0 ${G} 214" role="img" aria-label="Gelen mesajların saatlere dağılımı" tabindex="0">${izgara(su, G, Y)}${ham(r.saat.map(cubuk).join(''))}${r.saat.map((_, i) => i % 3 ? '' : html`<text x="${44 + i * sg + sg / 2}" y="208" text-anchor="middle">${String(i).padStart(2, '0')}</text>`)}</svg><div class="wa-ipucu" hidden></div></div><details><summary>Tablo olarak göster</summary><table><thead><tr><th>Saat</th><th>Gelen</th></tr></thead><tbody>${r.saat.map((v, i) => html`<tr><td>${String(i).padStart(2, '0')}:00</td><td>${sayi(v)}</td></tr>`)}</tbody></table></details></figure></div>
    <h3>Hatlara göre</h3><div class="wa-tablo"><table><thead><tr><th>Hat</th><th>Gelen</th><th>Giden</th><th>Yeni kişi</th><th>Tipik yanıt</th><th>Ortalama yanıt</th><th>Bekleyen</th></tr></thead><tbody>${r.hatlar.map(h => html`<tr><td><b>${B.adlar.get(h.id) || ''}</b></td><td>${sayi(h.gelen)}</td><td>${sayi(h.giden)}</td><td>${sayi(h.yeni)}</td><td class="${yavas(h.medyan, r.hedef)}">${sureYaz(h.medyan)}</td><td class="${yavas(h.ortalama, r.hedef)}">${sureYaz(h.ortalama)}</td><td class="${h.bekleyen ? 'gec' : ''}">${sayi(h.bekleyen)}</td></tr>`)}</tbody></table></div>
    <h3>Personele göre</h3>${r.kisiler.length ? html`<div class="wa-tablo"><table><thead><tr><th>Personel</th><th>Gönderdiği mesaj</th><th>Yazıştığı kişi</th><th>İlk yanıt verdiği</th><th>Tipik yanıt</th><th>Ortalama yanıt</th></tr></thead><tbody>${r.kisiler.map(p => html`<tr><td><b>${p.ad}</b></td><td>${sayi(p.giden)}</td><td>${sayi(p.sohbet)}</td><td>${sayi(p.yanit)}</td><td class="${yavas(p.medyan, r.hedef)}">${sureYaz(p.medyan)}</td><td class="${yavas(p.ortalama, r.hedef)}">${sureYaz(p.ortalama)}</td></tr>`)}</tbody></table></div>` : ''}<p class="wa-not">Personel tablosu yalnız CRM’den yazılan mesajları sayar; telefondan yazılanların kimden geldiği bilinmez.</p>`);
  ipucu(k.querySelector('[data-g=gun]'), gl.length, x, i => [gunKisa(gl[i].gun), [['s1', gl[i].gelen, 'gelen'], ['s2', gl[i].giden, 'giden']]]); ipucu(k.querySelector('[data-g=saat]'), 24, i => 44 + i * sg + sg / 2, i => [`${String(i).padStart(2, '0')}:00–${String((i + 1) % 24).padStart(2, '0')}:00`, [['s1', r.saat[i], 'gelen']]]);
}
// Fare ya da ok tuşlarıyla en yakın günün/saatin değerleri
function ipucu(f, n, x, oku) {
  if (!f) return; const s = f.querySelector('svg'), p = f.querySelector('.wa-ipucu'), im = f.querySelector('.imlec'); let i = n - 1;
  const goster = () => { const [ad, l] = oku(i), o = s.clientWidth / 640; p.innerHTML = String(html`<small>${ad}</small>${l.map(([c, v, a]) => html`<span><i class="${c}"></i><b>${sayi(v)}</b> ${a}</span>`)}`); p.hidden = false; p.style.left = Math.max(0, Math.min(s.clientWidth - p.offsetWidth, x(i) * o - p.offsetWidth / 2)) + 'px'; if (im) { im.removeAttribute('hidden'); im.setAttribute('x1', x(i)); im.setAttribute('x2', x(i)); } else f.querySelectorAll('.s1d').forEach(e => e.classList.toggle('uzak', Math.abs(e.getBBox().x + e.getBBox().width / 2 - x(i)) > 3)); };
  const gizle = () => { p.hidden = true; im?.setAttribute('hidden', ''); f.querySelectorAll('.uzak').forEach(e => e.classList.remove('uzak')); };
  s.addEventListener('pointermove', e => { const r = s.getBoundingClientRect(), X = (e.clientX - r.left) / r.width * 640; let en = 1e9; for (let j = 0; j < n; j++) { const d = Math.abs(x(j) - X); if (d < en) { en = d; i = j; } } goster(); }); s.addEventListener('pointerleave', gizle); s.addEventListener('focus', () => s.matches(':focus-visible') && goster()); s.addEventListener('blur', gizle);
  s.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); i = Math.max(0, Math.min(n - 1, i + d)); goster(); } });
}
