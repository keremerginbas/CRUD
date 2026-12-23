// WhatsApp ekranı: solda sohbetler, ortada yazışma, sağda kişi bilgisi. Yönetici ayrıca hatları, personeli ve performansı görür (whatsapp-yonetim.js).
import { html, ham, api, durum, git, izin } from '../cekirdek.js';
import { modal } from '../bilesen.js';
import { W, durumOku } from '../whatsapp-bildirim.js';
import { I, gunu, saati, gunYaz, telYaz, adi, harf, boyut, bildir, avatar, fotoBagla } from '../whatsapp-ortak.js';
import { bolumCiz, bolumTazele, hatAyar } from './whatsapp-yonetim.js';
import { YOLCULUK, etiket } from '../etiketler.js';

const SUZ = [['', 'Hepsi'], ['okunmamis', 'Okunmamış'], ['bekleyen', 'Yanıt bekleyen'], ['benim', 'Müşterilerim'], ['kayitsiz', 'Kayıtsız']];
const S = { suz: '', hat: '', q: '', adet: 40 };
const BOLUM = [['', 'Sohbetler'], ['hatlar', 'Bağlantılar'], ['personel', 'Personel'], ['performans', 'Performans'], ['asistan', 'AI Asistan']];
const TEPKI = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const EMOJI = '😀 😃 😄 😁 😅 😂 🙂 😉 😊 😍 😘 😎 🤗 🤔 😐 🙄 😏 😮 😴 😢 😭 😡 🥳 😇 👍 👎 👌 🙏 👏 🙌 🤝 💪 ✌️ 👋 👉 👇 ☝️ ❤️ 💙 💚 💛 🖤 💯 ✨ ⭐ 🔥 🎉 🎁 🌹 🌸 ☀️ 🌙 ☕ 🍀 🏠 🏡 🏢 🏗️ 🔑 📍 🗺️ 🚗 📞 📱 💬 📧 📅 ⏰ ✅ ❌ ❗ ❓ ⚠️ 📄 📎 📷 🎥 🎤 💰 💳 🏦 📈 📝 ✍️ 👀 🚀'.split(' ');
const taslak = new Map(), dosyalar = new Map(); // yazılmış ama gönderilmemiş metinler; inen dosyalar
let V = null; // ekran açıkken durumu

const hatAdi = id => W.durum?.hatlar.find(h => h.id === id)?.ad || '';
const acikHatlar = () => (W.durum?.hatlar || []).filter(h => h.durum !== 'kapali');
// WhatsApp yazım işaretleri: *kalın*, _eğik_, ~üstü çizili~, ```düz```
const bicim = t => t.split(/(```[^`]+```|(?<![\p{L}\p{N}])(?:\*[^*\s](?:[^*\n]*[^*\s])?\*|_[^_\s](?:[^_\n]*[^_\s])?_|~[^~\s](?:[^~\n]*[^~\s])?~)(?![\p{L}\p{N}]))/u).map((p, i) => !(i % 2) ? p : p.startsWith('```') ? html`<code>${p.slice(3, -3)}</code>` : p[0] === '*' ? html`<b>${p.slice(1, -1)}</b>` : p[0] === '_' ? html`<i>${p.slice(1, -1)}</i>` : html`<s>${p.slice(1, -1)}</s>`);
const metinYaz = t => String(t || '').split(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]}'"])/g).map((p, i) => i % 2 ? html`<a href="${p}" target="_blank" rel="noreferrer noopener">${p}</a>` : bicim(p));
const yalnizEmoji = t => t && t.length <= 24 && /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s)+$/u.test(t);

// ---------- çizim ----------
const tik = m => m.durum === 'hata' ? html`<i class="wa-t hata" title="Gönderilemedi">${I.uyari}</i>` : m.durum === 'okundu' ? html`<i class="wa-t okundu" title="Okundu">${I.cift}</i>` : m.durum === 'iletildi' ? html`<i class="wa-t" title="İletildi">${I.cift}</i>` : m.durum === 'bekliyor' ? html`<i class="wa-t" title="Gönderiliyor">${I.saat}</i>` : html`<i class="wa-t" title="Gönderildi">${I.tik}</i>`;
const satir = s => html`<button type="button" class="wa-satir ${s.okunmamis ? 'yeni' : ''}" data-sohbet="${s.id}" ${s.id === V.id ? ham('aria-current="true"') : ''}>${avatar(s)}<span class="wa-orta"><span class="wa-r1"><b>${adi(s)}</b><time>${gunYaz(s.son.zaman, true)}</time></span><span class="wa-r2"><small>${s.son.yon === 'giden' ? tik({ durum: s.son.durum }) : ''}<span>${s.son.metin}</span></small>${s.okunmamis ? html`<em aria-label="${s.okunmamis} okunmamış mesaj">${s.okunmamis > 99 ? '99+' : s.okunmamis}</em>` : ''}</span>${s.devir || W.durum.hatlar.length > 1 ? html`<span class="wa-r3">${s.devir ? html`<strong>Temsilci bekliyor</strong>` : ''}${W.durum.hatlar.length > 1 ? hatAdi(s.hat) : ''}</span>` : ''}</span></button>`;
function cizListe() {
  const k = V.kok.querySelector('.wa-liste'); if (!k) return; const y = k.scrollTop;
  k.innerHTML = String(V.listeHata ? html`<p class="wa-bos">${V.listeHata}</p>` : !V.liste ? html`<p class="wa-bos">Yükleniyor</p>` : V.liste.items.length ? html`${V.liste.items.map(satir)}${V.liste.toplam > V.liste.items.length && S.adet < 100 ? html`<button type="button" class="wa-daha" data-wa="liste-daha">Daha fazla göster</button>` : V.liste.toplam > V.liste.items.length ? html`<p class="wa-not">İlk 100 sohbet görünüyor. Diğerleri için arama yapın.</p>` : ''}` : html`<p class="wa-bos">${S.q || S.suz || S.hat ? 'Aramaya uyan sohbet yok.' : 'Henüz yazışma yok. Yeni sohbetle ilk mesajı siz yazabilirsiniz.'}</p>`);
  k.scrollTop = y; fotoBagla(k);
}
const medyaHtml = m => {
  const d = m.medya, u = dosyalar.get(V.hat + '/' + m.id), n = html`data-dosya="${m.id}"`;
  if (['resim', 'cikartma'].includes(m.tur)) return u ? html`<button type="button" class="wa-resim ${m.tur}" data-wa="buyut" data-id="${m.id}"><img src="${u.url}" alt="${d.ad || 'Fotoğraf'}"></button>` : html`<button type="button" class="wa-resim bekliyor" data-wa="indir" data-id="${m.id}" ${n} data-oto="1">Fotoğraf yükleniyor</button>`;
  if (m.tur === 'ses') return u ? html`<div class="wa-ses"><button type="button" data-wa="cal" aria-label="Sesi oynat">${I.oynat}</button><input type="range" min="0" max="1000" value="0" aria-label="Ses konumu"><time>0:00</time><audio preload="metadata" src="${u.url}"></audio></div>` : html`<button type="button" class="wa-dosya" data-wa="indir" data-id="${m.id}" ${n} data-oto="1">Ses kaydı yükleniyor</button>`;
  if (m.tur === 'video') return u ? html`<video controls src="${u.url}"></video>` : html`<button type="button" class="wa-dosya" data-wa="indir" data-id="${m.id}">🎬 Videoyu oynat <small>${boyut(d.boyut)}</small></button>`;
  return html`<button type="button" class="wa-dosya" data-wa="kaydet" data-id="${m.id}">${I.belge}<span>${d.ad || 'Belge'}<small>${boyut(d.boyut)}</small></span></button>`;
};
// Aynı kişinin art arda mesajları bir öbek olur; kuyruk ve ad yalnız öbeğin ilkinde
const balon = (m, ilk) => html`<div class="wa-m ${m.yon} ${ilk ? 'ilk' : ''}" data-mid="${m.id}"><div class="wa-balon ${m.medya && !m.silindi ? 'medyali ' + m.tur : ''} ${!m.medya && !m.alinti && yalnizEmoji(m.metin) ? 'iri' : ''}">${ilk && m.gonderen ? html`<span class="wa-yazan">${m.gonderen}${m.ai ? html`<i>AI</i>` : ''}</span>` : ''}${m.alinti ? html`<button type="button" class="wa-alinti" data-wa="git" data-id="${m.alinti.id}">${m.alinti.metin || 'Mesaj'}</button>` : ''}${m.silindi ? html`<i class="wa-silindi">Bu mesaj silindi</i>` : html`${m.medya ? medyaHtml(m) : ''}${m.metin ? html`<p>${metinYaz(m.metin)}</p>` : ''}`}
  <footer>${m.duzenlendi ? 'düzenlendi ' : ''}${m.yon === 'giden' && !m.gonderen ? html`<i class="wa-t" title="Telefondan gönderildi">${I.hat}</i>` : ''}<time>${saati(m.zaman)}</time>${m.yon === 'giden' && !m.silindi ? tik(m) : ''}</footer>${m.tepki && (m.tepki.o || m.tepki.ben) ? html`<span class="wa-tepki">${[...new Set([m.tepki.o, m.tepki.ben].filter(Boolean))].join('')}</span>` : ''}${m.silindi ? '' : html`<button type="button" class="wa-ac" data-wa="menu" data-id="${m.id}" title="Mesaj seçenekleri" aria-label="Mesaj seçenekleri" aria-haspopup="menu">${I.asagi}</button>`}</div></div>`;
function cizMesajlar(dibe = false) {
  const k = V.kok.querySelector('.wa-akis'); if (!k || !V.veri) return; const altta = k.scrollHeight - k.scrollTop - k.clientHeight < 80, alttan = k.scrollHeight - k.scrollTop; let g = '', yn = '';
  const imza = JSON.stringify([V.ayrac, V.veri.mesajlar, V.veri.daha, [...dosyalar.keys()].length, V.giden]); if (imza === V.imza && !dibe) return; V.imza = imza;
  // Oynayan ses ve video yarıda kesilmesin
  if ([...k.querySelectorAll('audio, video')].some(e => !e.paused && !e.ended)) { V.imza = ''; if (!V.ertele) V.ertele = setTimeout(() => { V && (V.ertele = 0, cizMesajlar()); }, 1500); return; }
  k.innerHTML = String(html`${V.veri.daha ? html`<button type="button" class="wa-daha" data-wa="eski">Önceki mesajlar</button>` : ''}${V.veri.mesajlar.map(m => { const y = gunu(m.zaman), yeni = m.id === V.ayrac?.id, a = y !== g ? html`<div class="wa-gun"><span>${gunYaz(m.zaman)}</span></div>` : '', ilk = !!a || yeni || yn !== m.yon + (m.gonderen || ''); g = y; yn = m.yon + (m.gonderen || ''); return html`${a}${yeni ? html`<div class="wa-gun wa-yeniler"><span>${V.ayrac.n} okunmamış mesaj</span></div>` : ''}${balon(m, ilk)}`; })}${V.giden.map(x => html`<div class="wa-m giden ilk"><div class="wa-balon soluk"><p>${x}</p><footer>Gönderiliyor <i class="wa-t">${I.saat}</i></footer></div></div>`)}${!V.veri.mesajlar.length && !V.giden.length ? html`<p class="wa-bos">Bu kişiyle henüz yazışma yok. İlk mesajı siz yazın.</p>` : ''}`);
  const ay = dibe && k.querySelector('.wa-yeniler'); k.scrollTop = ay && !V.kaydi ? ay.offsetTop - 60 : dibe || altta ? k.scrollHeight : k.scrollHeight - alttan; if (dibe) V.kaydi = true; asagiDugme(); gozle();
}
// En alttayken yazma alanı büyür ya da fotoğraf inerse son mesaj görünür kalır
const olcer = new ResizeObserver(() => dipteTut()); function dipteTut() { const k = V?.kok.querySelector('.wa-akis'); if (k && V.dipte) k.scrollTop = k.scrollHeight; }
function asagiDugme() { const k = V.kok.querySelector('.wa-akis'), d = V.kok.querySelector('.wa-dibe'); if (k) V.dipte = k.scrollHeight - k.scrollTop - k.clientHeight < 40; if (k && d) d.hidden = k.scrollHeight - k.scrollTop - k.clientHeight < 240; }
function ustHtml() {
  const s = V.veri?.sohbet || V.yeni, m = s.musteri;
  return html`<button type="button" class="wa-ib wa-geri" data-wa="geri" aria-label="Sohbetlere dön">${I.geri}</button><button type="button" class="wa-kimlik" data-wa="bilgi" title="Kişi bilgisi">${avatar(s)}<span class="wa-kim"><h2>${adi(s)}</h2><p>${[s.ad ? telYaz(s.tel) : '', m ? m.sorumlu : s.tel ? 'Kayıtlı müşteri değil' : 'WhatsApp bu kişinin numarasını paylaşmıyor', (W.durum.hatlar.length > 1 && hatAdi(V.hat)) || ''].filter(Boolean).join(', ')}</p></span></button>
    ${m ? html`<button type="button" class="wa-dg" data-wa="kart">Müşteri kartı</button>` : s.tel && izin('lead.create') ? html`<button type="button" class="wa-dg" data-wa="kart">Müşteri olarak ekle</button>` : ''}${s.tel ? html`<button type="button" class="wa-ib" data-wa="ara" title="Ara" aria-label="Telefonla ara">${I.tel}</button>` : ''}<button type="button" class="wa-ib" data-wa="mesaj-ara" title="Mesajlarda ara" aria-label="Bu sohbette ara">${I.ara}</button>`;
}
// Sağ bölüm: kişi bilgisi ya da yazışma içinde arama
function cizPanel(tur = V.panel) {
  V.panel = tur; const k = V.kok.querySelector('.wa-panel'), s = V.veri?.sohbet || V.yeni, w = V.kok.querySelector('.wa'); if (!k) return; w.classList.toggle('panelli', !!(tur && s)); if (!tur || !s) { k.innerHTML = ''; return; }
  const bas = ad => html`<header><button type="button" class="wa-ib" data-wa="panel-kapat" aria-label="Kapat">${I.x}</button><h2>${ad}</h2></header>`;
  if (tur === 'ara') { k.innerHTML = String(html`${bas('Mesajlarda ara')}<div class="wa-ara">${I.ara}<input type="search" data-icara placeholder="Bu sohbette ara" aria-label="Bu sohbette ara"></div><div class="wa-bulunan"></div>`); return k.querySelector('input').focus(); }
  const m = s.musteri, foto = (V.veri?.mesajlar || []).filter(x => x.tur === 'resim' && !x.silindi && dosyalar.has(V.hat + '/' + x.id)).slice(-9).reverse(), belge = (V.veri?.mesajlar || []).filter(x => x.tur === 'belge' && !x.silindi).slice(-5).reverse(), proje = m?.proje && durum.projeler?.find(p => p.id === m.proje)?.name;
  k.innerHTML = String(html`${bas('Kişi bilgisi')}<div class="wa-bilgiler"><div class="wa-buyuk-kisi">${avatar(s, 'buyuk')}<h3>${adi(s)}</h3>${s.ad && s.tel ? html`<p>${telYaz(s.tel)}</p>` : ''}</div>
    ${m ? html`<dl><div><dt>Aşama</dt><dd>${etiket(YOLCULUK, m.asama)}</dd></div><div><dt>Sorumlu</dt><dd>${m.sorumlu || 'Atanmamış'}</dd></div>${proje ? html`<div><dt>Proje</dt><dd>${proje}</dd></div>` : ''}<div><dt>Hat</dt><dd>${hatAdi(V.hat)}</dd></div></dl>` : html`<dl><div><dt>Hat</dt><dd>${hatAdi(V.hat)}</dd></div></dl>`}
    <div class="wa-ai-hal"></div>${foto.length ? html`<section><h4>Fotoğraflar</h4><div class="wa-izgara">${foto.map(x => html`<button type="button" data-wa="buyut" data-id="${x.id}" aria-label="Fotoğrafı büyüt"><img src="${dosyalar.get(V.hat + '/' + x.id).url}" alt=""></button>`)}</div></section>` : ''}${belge.length ? html`<section><h4>Belgeler</h4>${belge.map(x => html`<button type="button" class="wa-dosya" data-wa="kaydet" data-id="${x.id}">${I.belge}<span>${x.medya?.ad || 'Belge'}<small>${boyut(x.medya?.boyut)}</small></span></button>`)}</section>` : ''}</div>`); fotoBagla(k); if (V.id) halYukle();
}
const HAL = { acik: ['Bu sohbette cevap veriyor', 'Sustur'], insan: ['Ekip yazdığı için 24 saat susuyor', 'Yeniden çalıştır'], devir: ['Temsilciye devretti, sizden cevap bekleniyor', 'Yeniden çalıştır'], kapali: ['Bu sohbette susturuldu', 'Yeniden çalıştır'] };
async function halYukle(acik = null) {
  const id = V.id, k = V.kok.querySelector('.wa-ai-hal'); try { const r = await api('/whatsapp/asistan/sohbet/' + encodeURIComponent(id), acik === null ? { sessiz: true } : { method: 'POST', body: { acik } }); if (!k?.isConnected || V.id !== id) return; k.innerHTML = String(r.hal ? html`<section><h4>AI asistan</h4><p>${HAL[r.hal][0]}</p><button type="button" class="wa-dg" data-wa="ai-hal" data-acik="${r.hal === 'acik' ? '' : 1}">${HAL[r.hal][1]}</button></section>` : ''); } catch (e) { if (acik !== null) bildir(e.message, true); }
}
function cizSohbet() {
  const k = V.kok.querySelector('.wa-sohbet'), s = V.veri?.sohbet || V.yeni; V.imza = ''; V.kok.querySelector('.wa').classList.toggle('acik', !!(V.id || V.yeni));
  if (!s) { k.innerHTML = String(html`<div class="wa-orta-bos">${V.id ? 'Yükleniyor' : html`<span class="wa-bos-simge">${I.sohbet}</span><h2>Bir sohbet seçin</h2><p>Müşterilerinizle yazışmalarınız burada açılır. Telefonunuzdaki WhatsApp da aynı anda çalışmaya devam eder.</p><button type="button" class="dugme" data-wa="yeni">Yeni sohbet</button>`}</div>`); cizPanel(''); return; }
  const kapali = W.durum.hatlar.find(h => h.id === V.hat)?.durum === 'kapali';
  k.innerHTML = String(html`<header class="wa-ust">${ustHtml()}</header><div class="wa-akis" tabindex="0" aria-label="Mesajlar"></div><button type="button" class="wa-dibe" data-wa="dibe" hidden aria-label="Son mesaja git">${I.asagi}</button>
    <form class="wa-yaz">${kapali ? html`<p class="wa-kapali" role="status">Bu hattın WhatsApp bağlantısı kopmuş. ${W.durum.yonetici ? html`<button type="button" data-wa="hatlar">Yeniden bağla</button>` : 'Yöneticinizden yeniden bağlamasını isteyin.'}</p>` : ''}<div class="wa-ekler"></div><div class="wa-kutu" hidden></div><div class="wa-yaz-ic"><input type="file" hidden multiple><button type="button" class="wa-ib" data-wa="emoji" title="Emoji" aria-label="Emoji ekle">${I.gulen}</button><button type="button" class="wa-ib" data-wa="ek" title="Dosya ekle" aria-label="Dosya ekle">${I.ek}</button><button type="button" class="wa-ib" data-wa="hazir" title="Hazır cevaplar" aria-label="Hazır cevaplar">${I.hizli}</button><textarea rows="1" maxlength="4096" placeholder="Bir mesaj yazın" aria-label="Mesaj"></textarea><button type="button" class="wa-gonder wa-mik" data-wa="kaydet-ses" title="Ses kaydet" aria-label="Ses kaydet">${I.mik}</button><button type="submit" class="wa-gonder" title="Gönder" aria-label="Gönder">${I.gonder}</button></div></form>`);
  const t = k.querySelector('textarea'); t.value = taslak.get(anahtar()) || ''; V.ekler = []; V.alinti = null; boy(t); fotoBagla(k);
  if (!V.veri) V.veri = { sohbet: null, mesajlar: [], daha: false }; cizMesajlar(true); olcer.disconnect(); olcer.observe(k.querySelector('.wa-akis')); if (matchMedia('(min-width: 900px)').matches) t.focus({ preventScroll: true });
}
const anahtar = () => V.id || (V.yeni ? 'yeni' + V.yeni.tel : '');
const boy = t => { t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight) + 'px'; t.form.classList.toggle('dolu', !!(t.value.trim() || V.ekler.length)); };
function cizEkler() {
  const k = V.kok.querySelector('.wa-ekler'); if (!k) return;
  k.innerHTML = String(html`${V.alinti ? html`<span class="wa-ekli">${I.yanit}<b>${V.alinti.metin || 'Mesaj'}</b><button type="button" data-wa="alinti-sil" aria-label="Yanıtı kaldır">${I.x}</button></span>` : ''}${V.ekler.map((f, i) => html`<span class="wa-ekli">${I.belge}<b>${f.name}</b><small>${boyut(f.size)}</small><button type="button" data-wa="ek-sil" data-i="${i}" aria-label="Dosyayı çıkar">${I.x}</button></span>`)}`); boy(V.kok.querySelector('.wa-yaz textarea'));
}

// ---------- veri ----------
async function listeYukle() {
  const b = V, no = ++b.no; try { const r = await api('/whatsapp/sohbetler', { sorgu: { q: S.q, hat: S.hat, suz: S.suz, limit: S.adet } }); if (V !== b || b.no !== no) return; b.liste = r; b.listeHata = ''; } catch (e) { if (V !== b || b.no !== no) return; b.listeHata = b.liste ? '' : e.message; } cizListe();
}
async function sohbetYukle(ilk = false) {
  const b = V, id = b.id; if (!id) return;
  try {
    const r = await api('/whatsapp/sohbetler/' + encodeURIComponent(id), { sorgu: { adet: b.adet } }); if (V !== b || b.id !== id) return;
    const eski = b.veri; b.veri = r; b.hat = r.sohbet.hat; if (ilk || !eski) { const n = r.sohbet.okunmamis, gl = n ? r.mesajlar.filter(m => m.yon === 'gelen') : []; b.ayrac = gl.length ? { id: gl[Math.max(0, gl.length - n)].id, n } : null; b.kaydi = false; cizSohbet(); if (b.panel) cizPanel('bilgi'); } else { const u = b.kok.querySelector('.wa-ust'), h = String(ustHtml()); if (u && b.ustSon !== h) { u.innerHTML = h; b.ustSon = h; fotoBagla(u); } cizMesajlar(); }
    if (r.sohbet.okunmamis && !document.hidden) await api('/whatsapp/sohbetler/' + encodeURIComponent(id) + '/okundu', { method: 'POST', body: {} }).catch(() => {});
  } catch (e) { if (V !== b || b.id !== id) return; if (!b.veri) b.kok.querySelector('.wa-sohbet').innerHTML = String(html`<div class="wa-orta-bos"><p>${e.message}</p><button type="button" class="dugme" data-wa="geri">Sohbetlere dön</button></div>`); }
}
function sec(id, yeni = null) {
  sesIptal(); menuKapat(); if (V.bolum) bolumAc('', false);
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
  t.value = ''; taslak.delete(a); b.ekler = []; b.alinti = null; b.ayrac = null; kutuKapat(); cizEkler();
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
      if (simdi) { b.giden = b.giden.filter(z => !yazi.slice(i).includes(z)); simdi.value = [m, simdi.value].filter(Boolean).join('\n'); b.ekler = [...kalan.map(k => k.f).filter(Boolean), ...b.ekler]; b.alinti = alinti; cizEkler(); cizMesajlar(true); } if (m) taslak.set(a, m); break;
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
// ---------- mesaj menüsü, emoji, hazır cevap ----------
let menu = null; function menuKapat() { menu?.remove(); menu = null; }
function menuAc(d, m) {
  menuKapat(); const e = menu = document.createElement('div'), b = V, kapali = W.durum.hatlar.find(h => h.id === b.hat)?.durum === 'kapali', sil = m.yon === 'giden' && Date.now() - m.zaman < 2 * 864e5 && (W.durum.yonetici || m.gonderen === [durum.kullanici.first_name, durum.kullanici.last_name].filter(Boolean).join(' '));
  e.className = 'wa-menu'; e.setAttribute('role', 'menu'); e.innerHTML = String(html`${kapali ? '' : html`<div class="wa-tepkiler">${TEPKI.map(t => html`<button type="button" role="menuitem" data-t="${t}" aria-label="${t} tepkisi" aria-pressed="${m.tepki?.ben === t}">${t}</button>`)}</div>`}<button type="button" role="menuitem" data-m="yanitla">${I.yanit}Yanıtla</button>${m.metin ? html`<button type="button" role="menuitem" data-m="kopya">${I.kopya}Kopyala</button>` : ''}${m.medya ? html`<button type="button" role="menuitem" data-m="indir">${I.indir}İndir</button>` : ''}${sil && !kapali ? html`<button type="button" role="menuitem" class="kotu" data-m="sil">${I.cop}Herkesten sil</button>` : ''}`);
  b.kok.querySelector('.wa').append(e); const r = d.getBoundingClientRect(), g = e.getBoundingClientRect(); e.style.left = Math.max(8, Math.min(innerWidth - g.width - 8, r.right - g.width)) + 'px'; e.style.top = (r.bottom + g.height + 8 > innerHeight ? Math.max(8, r.top - g.height - 4) : r.bottom + 4) + 'px'; e.querySelector('button').focus({ preventScroll: true });
  e.onkeydown = x => { const l = [...e.querySelectorAll('button')], i = l.indexOf(document.activeElement); if (x.key === 'Escape') { x.stopPropagation(); menuKapat(); d.isConnected && d.focus(); } if (/^Arrow/.test(x.key)) { x.preventDefault(); l[(i + (/Down|Right/.test(x.key) ? 1 : l.length - 1)) % l.length].focus(); } };
  e.onclick = async x => {
    const t = x.target.closest('[data-t]'), k = x.target.closest('[data-m]')?.dataset.m; if (!t && !k) return; x.stopPropagation(); menuKapat();
    if (k === 'yanitla') { b.alinti = { id: m.id, metin: (m.metin || m.medya?.ad || 'Mesaj').slice(0, 120) }; cizEkler(); return b.kok.querySelector('.wa-yaz textarea').focus(); }
    try {
      if (t) { const yeni = m.tepki?.ben === t.dataset.t ? '' : t.dataset.t; await api('/whatsapp/tepki', { method: 'POST', body: { hat: b.hat, id: m.id, tepki: yeni } }); return tazele(); }
      if (k === 'kopya') { await navigator.clipboard.writeText(m.metin); return bildir('Kopyalandı.'); }
      if (k === 'indir') { const u = await dosyaAl(m.id), a = document.createElement('a'); a.href = u.url; a.download = u.ad || 'dosya'; return a.click(); }
      if (k === 'sil' && confirm('Bu mesaj müşterinin telefonundan da silinsin mi?')) { await api('/whatsapp/sil', { method: 'POST', body: { hat: b.hat, id: m.id } }); tazele(); }
    } catch (h) { bildir(h.message, true); }
  };
}
document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) menuKapat(); if (V?.kok.isConnected && !e.target.closest?.('.wa-kutu, [data-wa=emoji], [data-wa=hazir]')) kutuKapat(); }, true);
const kutuAl = () => V?.kok.querySelector('.wa-kutu'); function kutuKapat() { const k = kutuAl(); if (k && !k.hidden) { k.hidden = true; k.dataset.tur = ''; k.innerHTML = ''; } }
function kutuAc(tur, icerik) { const k = kutuAl(); if (!k) return null; if (k.dataset.tur === tur) { kutuKapat(); return null; } k.dataset.tur = tur; k.hidden = false; k.innerHTML = String(icerik); return k; }
function ekleYazi(y) { const t = V.kok.querySelector('.wa-yaz textarea'); t.setRangeText(y, t.selectionStart, t.selectionEnd, 'end'); taslak.set(anahtar(), t.value); boy(t); t.focus(); }
let hazirlar = null;
async function hazirAc() {
  const k = kutuAc('hazir', html`<p class="wa-bos">Yükleniyor</p>`); if (!k) return; try { hazirlar = (await api('/whatsapp/hazir')).items; } catch (e) { k.innerHTML = String(html`<p class="wa-bos">${e.message}</p>`); return; } if (k.dataset.tur !== 'hazir') return;
  k.innerHTML = String(html`<div class="wa-hazirlar">${hazirlar.map(h => html`<button type="button" data-hazir="${h.id}"><b>${h.ad}</b><small>${h.metin}</small></button>`)}${hazirlar.length ? '' : html`<p class="wa-bos">${W.durum.yonetici ? 'Sık yazdığınız mesajları kaydedin, ekip tek tıkla kullansın.' : 'Henüz hazır cevap yok. Yöneticiniz ekleyebilir.'}</p>`}</div>${W.durum.yonetici ? html`<button type="button" class="wa-dg" data-wa="hazir-duzenle">Hazır cevapları düzenle</button>` : ''}`);
}
function hazirDuzenle() {
  const m = modal('Hazır cevaplar', html`<div class="wa-hazir-duz"></div>`, { genislik: 560, aciklama: 'Metinde {ad} yazan yere müşterinin adı konur.' }), k = m.kok.querySelector('.wa-hazir-duz'); let sec_ = null;
  const ciz = () => { k.innerHTML = String(html`${hazirlar.map(h => html`<div class="wa-hz"><span><b>${h.ad}</b><small>${h.metin}</small></span><button type="button" class="dugme ikincil" data-d="${h.id}">Düzenle</button><button type="button" class="dugme ikincil" data-s="${h.id}">Sil</button></div>`)}<form class="wa-form"><label>Başlık<input class="alan" name="ad" maxlength="60" required value="${sec_?.ad || ''}" placeholder="Ör. Fiyat listesi"></label><label>Mesaj<textarea class="alan" name="metin" rows="4" maxlength="4096" required placeholder="Merhaba {ad}, güncel fiyat listemizi iletiyorum.">${sec_?.metin || ''}</textarea></label><p class="wa-hata" role="alert"></p><button class="dugme birincil">${sec_ ? 'Değişikliği kaydet' : 'Hazır cevap ekle'}</button></form>`); };
  const yenile = async () => { hazirlar = (await api('/whatsapp/hazir')).items; sec_ = null; ciz(); };
  k.addEventListener('submit', async e => { e.preventDefault(); e.stopPropagation(); const f = e.target; try { await api('/whatsapp/hazir', { method: 'POST', body: { id: sec_?.id, ad: f.ad.value, metin: f.metin.value } }); await yenile(); } catch (x) { f.querySelector('.wa-hata').textContent = x.message; } });
  k.addEventListener('click', async e => { const d = e.target.closest('[data-d]'), s = e.target.closest('[data-s]'); if (d) { sec_ = hazirlar.find(h => h.id === d.dataset.d); ciz(); k.querySelector('[name=ad]').focus(); } if (s && confirm('Bu hazır cevap silinsin mi?')) try { await api('/whatsapp/hazir/' + s.dataset.s, { method: 'DELETE' }); await yenile(); } catch (x) { bildir(x.message, true); } }); ciz();
}

// ---------- ses kaydı ----------
let kayit = null; const sureSay = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function sesIptal() { if (!kayit) return; const k = kayit; kayit = null; clearInterval(k.sayac); k.iptal = true; try { k.r.stop(); } catch { /* başlamadı */ } k.akis.getTracks().forEach(t => t.stop()); k.cubuk.remove(); k.form.classList.remove('kayitta'); }
async function sesKaydet() {
  if (kayit) return; if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return bildir('Bu tarayıcı ses kaydını desteklemiyor.', true); const b = V, kim = V.id; let akis;
  try { akis = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return bildir('Mikrofona izin verilmedi. Adres çubuğundaki kilit simgesinden mikrofonu açın.', true); }
  const form = b.kok.querySelector('.wa-yaz'); if (V !== b || b.id !== kim || !form) return akis.getTracks().forEach(t => t.stop());
  const tur = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(akis, tur ? { mimeType: tur } : {}), parca = [], bas = Date.now(), cubuk = document.createElement('div');
  cubuk.className = 'wa-kayit'; cubuk.innerHTML = String(html`<button type="button" class="wa-ib" data-k="iptal" title="Vazgeç" aria-label="Kaydı sil">${I.cop}</button><i></i><time>0:00</time><span>Ses kaydediliyor</span><button type="button" class="wa-gonder" data-k="yolla" aria-label="Ses kaydını gönder">${I.gonder}</button>`); form.append(cubuk); form.classList.add('kayitta');
  const k = kayit = { r, akis, cubuk, form, sayac: setInterval(() => { const s = (Date.now() - bas) / 1000; cubuk.querySelector('time').textContent = sureSay(s); if (!cubuk.isConnected) sesIptal(); else if (s >= 300) r.state === 'recording' && r.stop(); }, 250) };
  r.ondataavailable = e => e.data.size && parca.push(e.data);
  r.onstop = () => { if (k.iptal) return; kayit = null; clearInterval(k.sayac); akis.getTracks().forEach(t => t.stop()); cubuk.remove(); form.classList.remove('kayitta'); const mime = (r.mimeType || 'audio/webm').split(';')[0]; if (V !== b || b.id !== kim || Date.now() - bas < 600) return; b.ekler = [new File(parca, 'ses-kaydi.' + mime.split('/')[1], { type: mime })]; yolla(); };
  cubuk.onclick = e => { const t = e.target.closest('[data-k]')?.dataset.k; if (t === 'iptal') sesIptal(); if (t === 'yolla' && r.state === 'recording') r.stop(); }; r.start(); cubuk.querySelector('[data-k=yolla]').focus();
}
function sesCiz(a) { const k = a.closest('.wa-ses'); if (!k) return; const d = Number.isFinite(a.duration) ? a.duration : 0, i = k.querySelector('input'); if (!k.dataset.cek) i.value = d ? a.currentTime / d * 1000 : 0; i.style.setProperty('--d', i.value / 10 + '%'); k.querySelector('time').textContent = sureSay(a.currentTime || d); const b = k.querySelector('button'), c = !a.paused && !a.ended; if (b.dataset.c !== String(c)) { b.dataset.c = c; b.innerHTML = String(c ? I.dur : I.oynat); b.setAttribute('aria-label', c ? 'Sesi durdur' : 'Sesi oynat'); } }

async function kartAc() {
  const s = V.veri?.sohbet || V.yeni, b = V, kapandi = () => { if (V === b) tazele(); }; let m = null; try { m = await import('./musteri-karti.js'); } catch { /* satış ekranı kurulu değil */ }
  if (!m?.kartAc) return git(s.musteri ? '/leads/' + s.musteri.id : '/leads/new');
  const [ad, ...soy] = (s.ad || '').split(/\s+/); m.kartAc(s.musteri ? { id: s.musteri.id, kapandi } : { yeni: { contact: { first_name: soy.length ? [ad, ...soy.slice(0, -1)].join(' ') : ad, last_name: soy.at(-1) || '', gsm_normalized: '+' + s.tel } }, degisti: kapandi, kapandi });
}

function parlat(id) { const h = [...V.kok.querySelectorAll('[data-mid]')].find(x => x.dataset.mid === id); if (!h) return false; h.scrollIntoView({ block: 'center' }); h.classList.add('parla'); setTimeout(() => h.classList.remove('parla'), 1500); return true; }
async function atla(id, sira) { if (parlat(id)) return; const b = V; b.adet = Math.min(1000, sira + 30); await sohbetYukle(); if (V === b && !parlat(id)) bildir('Bu mesaj çok eski, burada açılamıyor. Telefondan bakın.'); }
let icNo = 0; async function icAra(q) {
  const b = V, id = b.id, no = ++icNo, k = b.kok.querySelector('.wa-bulunan'); if (q.trim().length < 2) { k.innerHTML = ''; return; }
  try { const r = await api('/whatsapp/sohbetler/' + encodeURIComponent(id) + '/ara', { sorgu: { q } }); if (V !== b || no !== icNo || !k.isConnected) return; k.innerHTML = String(r.items.length ? r.items.map(m => html`<button type="button" data-atla="${m.id}" data-sira="${m.sira}"><time>${gunYaz(m.zaman, true)}</time><span>${m.yon === 'giden' ? 'Siz: ' : ''}${m.metin}</span></button>`).join('') : html`<p class="wa-bos">Bu sohbette bulunamadı.</p>`); } catch (e) { bildir(e.message, true); }
}

// ---------- sayfa ----------
const gecerliBolum = b => W.durum?.yonetici && W.durum.hatlar.length && BOLUM.some(x => x[0] === b) ? b : '';
const sekmeler = b => W.durum.yonetici ? html`<nav class="wa-sekme" aria-label="WhatsApp bölümleri">${BOLUM.map(([k, a]) => html`<button type="button" data-bolum="${k}" ${b === k ? ham('aria-current="page"') : ''}>${a}</button>`)}</nav>` : '';
function kabuk(bolum = V?.bolum || '') {
  const d = W.durum;
  if (!d?.kurulu) return html`<div class="wa-orta-bos"><p>WhatsApp bu sunucuda henüz kurulmadı.</p></div>`;
  if (!d.hatlar.length) return html`<div class="wa-orta-bos"><span class="wa-bos-simge">${I.sohbet}</span><h2>WhatsApp hattınızı bağlayın</h2><p>${d.yonetici ? 'Telefonunuzdaki WhatsApp’ı bir kod okutarak bağlayın. Telefonunuzdaki uygulama kullanılmaya devam eder.' : 'Size açık bir WhatsApp hattı yok. Yöneticinize haber verin.'}</p>${d.yonetici ? html`<button type="button" class="dugme birincil" data-wa="hat-ekle">Hat bağla</button>` : ''}</div>`;
  if (bolum) return html`${sekmeler(bolum)}<div class="wa-yonetim"></div>`;
  return html`${sekmeler(bolum)}<div class="wa-govde"><aside class="wa-sol"><header><h1>Sohbetler</h1><button type="button" class="wa-ib" data-wa="yeni" title="Yeni sohbet" aria-label="Yeni sohbet">${I.arti}</button></header>${d.motor ? '' : html`<p class="wa-kapali" role="status">WhatsApp motoruna ulaşılamıyor. Mesajlar gecikebilir.</p>`}<div class="wa-ara">${I.ara}<input type="search" data-listeara placeholder="Ad, numara ya da mesaj ara" aria-label="Sohbetlerde ara" value="${S.q}"></div>
    <div class="wa-suz">${SUZ.map(([k, a]) => html`<button type="button" data-suz="${k}" aria-pressed="${S.suz === k}">${a}</button>`)}</div>${d.hatlar.length > 1 ? html`<select class="wa-hat-sec" aria-label="Hat"><option value="">Bütün hatlar</option>${d.hatlar.map(h => html`<option value="${h.id}" ${S.hat === h.id ? 'selected' : ''}>${h.ad}</option>`)}</select>` : ''}<div class="wa-liste"></div></aside><section class="wa-sohbet" aria-label="Yazışma"></section><aside class="wa-panel" aria-label="Kişi bilgisi"></aside></div>`;
}
function bolumAc(b, adres = true) {
  sesIptal(); V.bolum = gecerliBolum(b); const w = V.kok.querySelector('.wa'); w.classList.remove('acik', 'panelli'); w.innerHTML = String(kabuk());
  if (adres) { const u = new URL(location.href); u.search = V.bolum ? '?bolum=' + V.bolum : ''; history.replaceState({}, '', u); }
  if (V.bolum) { V.id = ''; V.yeni = null; V.veri = null; return bolumCiz(V.bolum, w.querySelector('.wa-yonetim'), { sohbetAc: hat => { S.hat = hat; S.suz = ''; S.q = ''; bolumAc(''); } }); } if (w.querySelector('.wa-liste')) { cizListe(); if (adres) cizSohbet(); listeYukle(); }
}
const hatImza = () => JSON.stringify([W.durum?.kurulu, W.durum?.motor, W.durum?.hatlar.map(h => [h.id, h.ad, h.durum])]);
async function tazele() {
  const b = V; if (!b?.kok.isConnected) return; await durumOku().catch(() => {}); if (V !== b || !b.kok.isConnected) return;
  if (b.bolum && W.durum.hatlar.length) return bolumTazele();
  // Hatların durumu değiştiyse çerçeve yenilenir; yazılmakta olan mesaj korunur
  if (hatImza() !== b.hatlar) { b.hatlar = hatImza(); const ekler = b.ekler, alinti = b.alinti; b.bolum = ''; b.kok.querySelector('.wa').innerHTML = String(kabuk()); if (b.kok.querySelector('.wa-sohbet')) { cizSohbet(); b.ekler = ekler || []; b.alinti = alinti; cizEkler(); if (b.panel) cizPanel(); } }
  if (b.kok.querySelector('.wa-liste')) { listeYukle(); sohbetYukle(); }
}
addEventListener('soa-wa', () => tazele()); document.addEventListener('visibilitychange', () => { if (!document.hidden) tazele(); });

export default {
  baslik: 'WhatsApp',
  async ciz() { await durumOku(); V = null; return html`<div class="wa">${kabuk(gecerliBolum(new URLSearchParams(location.search).get('bolum') || ''))}</div>`; },
  async sonra(kok, ctx) {
    const b = V = { kok, id: '', yeni: null, liste: null, veri: null, giden: [], ekler: [], alinti: null, adet: 50, no: 0, imza: '', panel: '', bolum: gecerliBolum(ctx.q.get('bolum') || ''), hatlar: hatImza() };
    let z = 0; const kutu = kok.querySelector('.wa');
    kutu.addEventListener('click', async e => {
      const s = e.target.closest('[data-sohbet]'); if (s) return sec(s.dataset.sohbet);
      const f = e.target.closest('[data-suz]'); if (f) { S.suz = f.dataset.suz; S.adet = 40; kutu.querySelectorAll('[data-suz]').forEach(x => x.setAttribute('aria-pressed', x === f)); return listeYukle(); }
      const bl = e.target.closest('[data-bolum]'); if (bl) return bolumAc(bl.dataset.bolum);
      const em = e.target.closest('[data-em]'); if (em) return ekleYazi(em.dataset.em); const hz = e.target.closest('[data-hazir]'); if (hz) { const x = V.veri?.sohbet || V.yeni; kutuKapat(); return ekleYazi(hazirlar.find(h => h.id === hz.dataset.hazir).metin.replace(/\{ad\}/gi, (x.ad || '').split(/\s+/)[0] || '').replace(/ +([,.!?])/g, '$1')); }
      const at = e.target.closest('[data-atla]'); if (at) return atla(at.dataset.atla, +at.dataset.sira);
      const d = e.target.closest('[data-wa]'); if (!d) return; const m = d.dataset.id && V.veri?.mesajlar.find(x => x.id === d.dataset.id);
      switch (d.dataset.wa) {
        case 'yeni': return yeniSohbet(); case 'hatlar': return bolumAc('hatlar'); case 'hat-ekle': return hatAyar(null, () => tazele(true)); case 'geri': return sec(''); case 'kart': return kartAc();
        case 'liste-daha': S.adet = 100; return listeYukle(); case 'eski': V.adet += 100; return sohbetYukle();
        case 'ek': return kutu.querySelector('.wa-yaz input[type=file]').click(); case 'ek-sil': V.ekler.splice(+d.dataset.i, 1); return cizEkler(); case 'alinti-sil': V.alinti = null; return cizEkler();
        case 'menu': return menuAc(d, m); case 'bilgi': return cizPanel(V.panel === 'bilgi' ? '' : 'bilgi'); case 'mesaj-ara': return V.id && cizPanel(V.panel === 'ara' ? '' : 'ara'); case 'panel-kapat': return cizPanel(''); case 'ai-hal': return halYukle(!!d.dataset.acik);
        case 'emoji': kutuAc('emoji', html`<div class="wa-emoji">${EMOJI.map(x => html`<button type="button" data-em="${x}">${x}</button>`)}</div>`); return; case 'hazir': return hazirAc(); case 'hazir-duzenle': kutuKapat(); return hazirDuzenle(); case 'kaydet-ses': return sesKaydet();
        case 'dibe': { const k = kutu.querySelector('.wa-akis'); return k.scrollTo({ top: k.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
        case 'cal': { const a = d.parentElement.querySelector('audio'); if (!a.paused) return a.pause(); kutu.querySelectorAll('audio').forEach(x => x !== a && x.pause()); return a.play().catch(() => bildir('Ses oynatılamadı.', true)); }
        case 'git': if (!parlat(d.dataset.id)) bildir('Alıntılanan mesaj daha eski. “Önceki mesajlar” ile açın.'); return;
        case 'indir': return indir(d, true);
        case 'buyut': { const u = dosyalar.get(V.hat + '/' + d.dataset.id); if (!u) return; const p = document.createElement('div'); p.className = 'wa-buyuk'; p.tabIndex = -1; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Fotoğraf'); p.innerHTML = String(html`<img src="${u.url}" alt="${u.ad}"><a class="dugme" href="${u.url}" download="${u.ad}" target="_blank">İndir</a>`); const kapat = () => { p.remove(); d.isConnected && d.focus(); }; p.onclick = x => { if (!x.target.closest('a')) kapat(); }; p.onkeydown = x => { if (x.key === 'Escape') kapat(); }; document.body.append(p); return p.focus(); }
        case 'kaydet': { d.disabled = true; try { const u = await dosyaAl(d.dataset.id), a = document.createElement('a'); a.href = u.url; a.target = '_blank'; if (u.mime !== 'application/pdf') a.download = u.ad || 'belge'; a.click(); } catch (x) { bildir(x.message, true); } d.disabled = false; return; }
        case 'ara': { const s = V.veri?.sohbet || V.yeni; try { const t = await import('../santral-telefon.js'); if (!t.telefonHazir()) return bildir('Telefon bağlı değil. Üstteki telefon simgesinden bağlanın.', true); t.telefonlaAra('+' + s.tel, s.musteri?.id); } catch { bildir('Santral kurulu değil.', true); } }
      }
    });
    kutu.addEventListener('input', e => { if (e.target.matches('.wa-yaz textarea')) { boy(e.target); e.target.value ? taslak.set(anahtar(), e.target.value) : taslak.delete(anahtar()); } if (e.target.matches('[data-icara]')) { clearTimeout(z); z = setTimeout(() => icAra(e.target.value), 250); } if (e.target.matches('.wa-ses input')) { const a = e.target.parentElement.querySelector('audio'); if (Number.isFinite(a.duration)) a.currentTime = a.duration * e.target.value / 1000; } if (e.target.matches('[data-listeara]')) { clearTimeout(z); z = setTimeout(() => { S.q = e.target.value.trim(); S.adet = 40; listeYukle(); }, 250); } });
    const ekle = l => { for (const f of l) { if (f.size > 16 * 1048576) bildir(`${f.name} 16 MB’den büyük, gönderilemez.`, true); else if (V.ekler.length < 10) V.ekler.push(f); } cizEkler(); };
    kutu.addEventListener('change', e => { if (e.target.matches('.wa-hat-sec')) { S.hat = e.target.value; listeYukle(); } if (e.target.type === 'file') { ekle(e.target.files); e.target.value = ''; } });
    kutu.addEventListener('paste', e => { const l = [...(e.clipboardData?.files || [])]; if (l.length && e.target.matches('.wa-yaz textarea')) { e.preventDefault(); ekle(l); } });
    kutu.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files') && kutu.querySelector('.wa-yaz')) e.preventDefault(); });
    kutu.addEventListener('drop', e => { if (e.dataTransfer?.files.length && kutu.querySelector('.wa-yaz')) { e.preventDefault(); ekle(e.dataTransfer.files); } });
    // Kaydırma ve ses olayları yukarı çıkmaz: yakalama aşamasında dinlenir
    kutu.addEventListener('scroll', e => { if (e.target.classList?.contains('wa-akis')) { asagiDugme(); menuKapat(); } }, { capture: true, passive: true });
    kutu.addEventListener('load', e => { if (e.target.tagName === 'IMG') dipteTut(); }, true);
    for (const o of ['timeupdate', 'play', 'pause', 'ended', 'durationchange']) kutu.addEventListener(o, e => { if (e.target.tagName !== 'AUDIO') return; const a = e.target; if (o === 'durationchange') { if (a.duration === Infinity) { a.dataset.ara = 1; a.currentTime = 1e7; return; } if (a.dataset.ara) { delete a.dataset.ara; a.currentTime = 0; } } if (!a.dataset.ara) sesCiz(a); }, true);
    kutu.addEventListener('submit', e => { if (!e.target.matches('.wa-yaz')) return; e.preventDefault(); yolla(); });
    kutu.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('.wa-yaz textarea')) { e.preventDefault(); yolla(); } });
    kutu.addEventListener('pointerdown', () => { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); }, { once: true });
    if (b.bolum) return bolumAc(b.bolum);
    if (!kok.querySelector('.wa-liste')) return;
    cizListe(); cizSohbet(); listeYukle(); const q = ctx.q;
    if (q.get('sohbet')) return sec(q.get('sohbet'));
    if (q.get('musteri') || q.get('tel')) try {
      const r = await api('/whatsapp/bul', { sorgu: { musteri: q.get('musteri'), tel: q.get('tel') } }); if (V !== b) return; if (r.sohbet) return sec(r.sohbet.id);
      const h = acikHatlar(); if (h.length === 1) { const k = await api('/whatsapp/kontrol', { method: 'POST', body: { hat: h[0].id, tel: r.tel } }); if (V !== b) return; if (!k.var) return bildir('Bu numara WhatsApp kullanmıyor.', true); return sec('', { hat: h[0].id, tel: r.tel, ad: r.ad, musteri: q.get('musteri') ? { id: q.get('musteri'), sorumlu: '' } : null }); } yeniSohbet('+' + r.tel);
    } catch (e) { if (V === b) bildir(e.message, true); }
  },
};
