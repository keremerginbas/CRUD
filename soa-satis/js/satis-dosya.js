// Müşteri kartındaki Sözleşme sekmesi: ödeme planı, yönetici onayı, imzalı sözleşme ve dekontlar. Onay düğmelerini "Sözleşme ve ödemeler" sayfası da kullanır.
import { html, api, durum, tarih, stil } from './cekirdek.js';
import { modal } from './bilesen.js';

const PB = { TRY: '₺', GBP: '£', USD: '$', EUR: '€' };
export const paraYaz = (k, p) => (PB[p] || '') + (k / 100).toLocaleString('tr-TR', { minimumFractionDigits: k % 100 ? 2 : 0, maximumFractionDigits: 2 });
const oku = v => { const s = String(v ?? '').replace(/[^\d,]/g, '').split(','); return s[0] ? Number(s[0] + (s[1] ? '.' + s[1].slice(0, 2) : '')) : 0; };
const yaz = k => k ? (k / 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) : '';
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const an = t => t ? new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
export const DURUM = { taslak: ['Taslak', ''], onayda: ['Onay bekliyor', 'sari'], onayli: ['Onaylandı', 'yesil'], red: ['Reddedildi', 'kirmizi'], bekliyor: ['Onay bekliyor', 'sari'], iptal: ['İptal', ''], odendi: ['Ödendi', 'yesil'], gecikti: ['Gecikti', 'kirmizi'], kismi: ['Kısmen ödendi', 'sari'] };
const VADE = { ...DURUM, bekliyor: ['Bekliyor', ''] };
export const rozet = (d, s = DURUM) => html`<span class="sts-rz ${s[d]?.[1] || ''}">${s[d]?.[0] || d}</span>`;
export function bildir(m, kotu) { document.querySelector('.sts-bildir')?.remove(); const e = document.createElement('div'); e.className = 'sts-bildir' + (kotu ? ' kotu' : ''); e.setAttribute('role', kotu ? 'alert' : 'status'); e.textContent = m; document.body.append(e); setTimeout(() => e.remove(), 4500); }

const dosyaOku = f => new Promise((ok, no) => { if (!f) return no(new Error('Dosya seçin.')); if (f.size > 10 * 1048576) return no(new Error('Dosya en çok 10 MB olabilir.')); const r = new FileReader(); r.onload = () => ok({ ad: f.name, veri: String(r.result) }); r.onerror = () => no(new Error('Dosya okunamadı.')); r.readAsDataURL(f); });
export async function dosyaAc(id) {
  const w = window.open('', '_blank');
  try { const f = await api('/satis-dosya/dosya/' + id), b = Uint8Array.from(atob(f.veri), c => c.charCodeAt(0)), u = URL.createObjectURL(new Blob([b], { type: f.tur })); if (w && !/word/.test(f.tur)) w.location = u; else { w?.close(); const a = document.createElement('a'); a.href = u; a.download = f.ad; a.click(); } setTimeout(() => URL.revokeObjectURL(u), 60e3); }
  catch (e) { w?.close(); bildir(e.message, true); }
}
/** Onay ya da ret penceresi. yap({ onay, neden }) hata verirse pencerede yazılır. */
export function kararSor(baslik, aciklama, onay, yap) {
  const m = modal(baslik, html`${onay ? '' : html`<label class="sts-alan"><span>Reddetme nedeni</span><textarea class="alan" rows="3" maxlength="500" placeholder="Ekibin düzeltebilmesi için yazın"></textarea></label>`}<p class="sts-hata" role="alert"></p>`, { aciklama, altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme ${onay ? 'birincil' : 'sts-kirmizi'}" data-tamam>${onay ? 'Onayla' : 'Reddet'}</button>` }), t = m.kok.querySelector('textarea'), b = m.kok.querySelector('[data-tamam]'); (t || b).focus();
  b.addEventListener('click', async () => { b.disabled = true; try { const r = await yap({ onay, neden: t?.value.trim() || '' }); m.kapat(); bildir(r?.uyari || (onay ? 'Onaylandı.' : 'Reddedildi.'), !!r?.uyari); } catch (e) { m.kok.querySelector('.sts-hata').textContent = e.message; b.disabled = false; } });
}
export const sozlesmeKarar = (s, onay, sonra) => kararSor(onay ? 'Sözleşmeyi onayla' : 'Sözleşmeyi reddet', `${s.musteri}, ${s.projeAd} ${s.daire}, toplam ${paraYaz(s.toplam ?? s.plan.toplam, s.para)}.${onay ? ' Onaylayınca müşteri Satış aşamasına geçer.' : ''}`, onay, async k => { const r = await api(`/satis-dosya/${s.id}/karar`, { method: 'POST', body: { ...k, guncel: s.guncel } }); sonra(r); return r; });
export const dekontKarar = (d, para, onay, sonra) => kararSor(onay ? 'Ödemeyi onayla' : 'Dekontu reddet', `${paraYaz(d.tutar, para)}, ödeme tarihi ${tarih(d.tarih)}.${onay ? ' Onaylayınca müşterinin borcundan düşülür.' : ''}`, onay, async k => { const r = await api(`/satis-dekont/${d.id}/karar`, { method: 'POST', body: k }); sonra(r); return r; });

// Onaylı planın müşteriye verilecek çıktısı (tarayıcının yazdır penceresinden PDF kaydedilir)
function yazdir(s) {
  const p = s.plan, f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; document.body.append(f);
  f.contentDocument.write(String(html`<!doctype html><html lang="tr"><title>Ödeme planı - ${s.musteri}</title><style>@page{margin:18mm}body{font:12px/1.5 Inter,"Segoe UI",Arial,sans-serif;color:#1f2733}h1{font-size:20px;margin:0 0 14px}dl{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 18px;margin:0 0 18px}dt{color:#5b6473;font-size:11px}dd{margin:0;font-weight:600}table{width:100%;border-collapse:collapse}th,td{padding:5px 6px;border-bottom:1px solid #d9dde3;text-align:left}th:last-child,td:last-child{text-align:right}thead{display:table-header-group}tr{break-inside:avoid}tfoot td{font-weight:700;border:0}</style>
    <h1>Ödeme planı</h1><dl>${[['Müşteri', s.musteri], ['Proje', s.projeAd], ['Daire', s.daire], ['Satış bedeli', paraYaz(p.bedel, s.para)], ['Peşinat', paraYaz(p.pesinat, s.para)], ['Taksit sayısı', p.taksit], ['Aylık vade farkı', '%' + p.oran.toLocaleString('tr-TR')], ['Vade farkı tutarı', paraYaz(p.vadeFarki, s.para)], ['Toplam ödenecek', paraYaz(p.toplam, s.para)]].map(([a, b]) => html`<div><dt>${a}</dt><dd>${b}</dd></div>`)}</dl>
    <table><thead><tr><th>Ödeme</th><th>Vade</th><th>Tutar</th></tr></thead><tbody>${p.satirlar.map(t => html`<tr><td>${t.ad}</td><td>${tarih(t.tarih)}</td><td>${paraYaz(t.tutar, s.para)}</td></tr>`)}</tbody><tfoot><tr><td></td><td>Toplam</td><td>${paraYaz(p.toplam, s.para)}</td></tr></tfoot></table></html>`)); f.contentDocument.close();
  f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60e3);
}

const alan = (ad, ic, tam) => html`<label class="sts-alan ${tam ? 'tam' : ''}"><span>${ad}</span>${ic}</label>`;
function formHtml(s, V) {
  const p = s?.plan, k = V.plan || {}, kr = v => v ? Number(v).toLocaleString('tr-TR') : '', proje = s?.proje || V.lead.project_id;
  return html`<form class="sts-form" data-sts-form="satis" data-id="${s?.id || ''}" novalidate><h3>${s ? 'Sözleşmeyi düzenle' : 'Yeni sözleşme'}</h3><div class="sts-izg">
    ${alan('Proje', html`<select class="alan" name="proje"><option value="">Proje seçin</option>${durum.projeler.filter(x => x.is_active !== false || x.id === proje).map(x => html`<option value="${x.id}" ${x.id === proje ? 'selected' : ''}>${x.name}</option>`)}</select>`)}${alan('Daire', html`<input class="alan" name="daire" maxlength="80" list="sts-daireler" value="${s?.daire || V.daire || ''}" placeholder="Ör. A Blok 12"><datalist id="sts-daireler"></datalist>`)}
    ${alan('Satış bedeli', html`<input class="alan" name="bedel" inputmode="decimal" value="${p ? yaz(p.bedel) : kr(k.bedel)}">`)}${alan('Para birimi', html`<select class="alan" name="para">${[['TRY', '₺ TL'], ['GBP', '£ Sterlin'], ['USD', '$ Dolar'], ['EUR', '€ Euro']].map(([a, b]) => html`<option value="${a}" ${a === (s?.para || k.para || 'TRY') ? 'selected' : ''}>${b}</option>`)}</select>`)}
    ${alan('Peşinat', html`<input class="alan" name="pesinat" inputmode="decimal" value="${p ? yaz(p.pesinat) : kr(k.pesinat)}">`)}${alan('Taksit sayısı', html`<input class="alan" name="taksit" type="number" min="0" max="240" value="${p?.taksit ?? k.taksit ?? ''}">`)}
    ${alan('Aylık vade farkı (%)', html`<input class="alan" name="oran" inputmode="decimal" value="${String(p?.oran ?? k.oran ?? '').replace('.', ',')}" placeholder="0">`)}${alan('Satış tarihi', html`<input class="alan" name="baslangic" type="date" value="${p?.baslangic || k.baslangic || bugun()}">`)}
    ${alan('Yöneticiye not', html`<textarea class="alan" name="not" rows="2" maxlength="2000">${s?.not || ''}</textarea>`, true)}</div>
    <p class="sts-soluk">Taksitleri ve vade farkını sistem hesaplar.</p><p class="sts-hata" role="alert"></p><footer><button class="dugme birincil">${s ? 'Değişiklikleri kaydet' : 'Taslağı oluştur'}</button><button type="button" class="dugme ikincil" data-sts="vazgec">Vazgeç</button></footer></form>`;
}
const dekontFormu = s => html`<form class="sts-form ic" data-sts-form="dekont" data-id="${s.id}" novalidate><div class="sts-izg">${alan(`Ödenen tutar (${PB[s.para]})`, html`<input class="alan" name="tutar" inputmode="decimal" value="${s.sonraki ? yaz(s.sonraki.tutar - s.sonraki.odenen) : ''}">`)}${alan('Ödeme tarihi', html`<input class="alan" name="tarih" type="date" max="${bugun()}" value="${bugun()}">`)}
  ${alan('Dekont (PDF, JPG ya da PNG)', html`<input class="alan" name="dosya" type="file" accept="application/pdf,image/jpeg,image/png">`, true)}${alan('Açıklama', html`<input class="alan" name="aciklama" maxlength="300">`, true)}</div><p class="sts-hata" role="alert"></p><footer><button class="dugme birincil">Onaya gönder</button><button type="button" class="dugme ikincil" data-sts="vazgec">Vazgeç</button></footer></form>`;
function satisHtml(s, V) {
  const y = V.yonetici, p = s.plan, duz = ['taslak', 'red'].includes(s.durum), b = (ad, ek, sinif = 'ikincil') => html`<button type="button" class="dugme ${sinif}" data-sts="${ad}" data-id="${s.id}">${ek}</button>`, dosya = (f, ad) => f ? html`<button type="button" class="sts-dosya" data-sts="ac" data-id="${f.id}"><b>${ad}</b><small>${f.ad}</small></button>` : '';
  const yukle = (tur, ad) => html`<label class="dugme ikincil sts-yukle">${ad}<input type="file" data-sts-yukle="${tur}" data-id="${s.id}" accept=".pdf,.docx,.jpg,.jpeg,.png"></label>`, oran = Math.min(100, Math.round(s.odenen / p.toplam * 100));
  return html`<article class="sts-satis"><header><div><h3>${s.projeAd}, ${s.daire}</h3><p>${s.hazirlayan.ad} hazırladı, ${an(s.olustu)}</p></div>${rozet(s.durum)}</header>
    ${s.durum === 'red' ? html`<p class="sts-uyari kirmizi"><b>${s.karar.ad} reddetti:</b> ${s.karar.neden}</p>` : s.durum === 'onayda' ? html`<p class="sts-uyari">${s.gonderen.ad} onaya gönderdi, ${an(s.gonderen.an)}. ${y ? 'Kararınız bekleniyor.' : 'Yönetici kararı bekleniyor.'}</p>` : s.durum === 'onayli' ? html`<p class="sts-uyari yesil">${s.karar.ad} onayladı, ${an(s.karar.an)}.${s.imzali ? '' : ' Müşteri imzaladıktan sonra imzalı sözleşmeyi yükleyin.'}</p>` : ''}
    <dl class="sts-ozet"><div><dt>Satış bedeli</dt><dd>${paraYaz(p.bedel, s.para)}</dd></div><div><dt>Peşinat</dt><dd>${paraYaz(p.pesinat, s.para)}</dd></div><div><dt>Taksit</dt><dd>${p.taksit ? `${p.taksit} ay` : 'Peşin'}</dd></div><div><dt>Vade farkı</dt><dd>${paraYaz(p.vadeFarki, s.para)}</dd></div><div><dt>Toplam</dt><dd>${paraYaz(p.toplam, s.para)}</dd></div><div><dt>Kalan</dt><dd>${paraYaz(s.kalan, s.para)}</dd></div></dl>${s.not ? html`<p class="sts-not">${s.not}</p>` : ''}
    <div class="sts-dosyalar">${dosya(s.sozlesme, 'Sözleşme')}${dosya(s.imzali, 'İmzalı sözleşme')}</div>
    <div class="sts-dg">${s.durum === 'onayda' && y ? html`${b('onayla', 'Onayla', 'birincil')}${b('reddet', 'Reddet')}` : ''}${duz ? html`${b('gonder', 'Yönetici onayına gönder', 'birincil')}${b('duzenle', 'Düzenle')}${yukle('sozlesme', s.sozlesme ? 'Sözleşme dosyasını değiştir' : 'Sözleşme dosyası ekle')}` : ''}${s.durum === 'onayli' ? html`${b('yazdir', 'Ödeme planını yazdır', 'birincil')}${yukle('imzali', s.imzali ? 'İmzalı sözleşmeyi değiştir' : 'İmzalı sözleşmeyi yükle')}` : ''}${s.durum === 'onayda' || (s.durum === 'onayli' && y) ? b('geri', s.durum === 'onayda' ? 'Onaydan geri çek' : 'Onayı geri al') : ''}${!s.odenen && (y || s.durum === 'taslak') ? b('iptal', 'İptal et') : ''}</div>
    <section><div class="sts-bas"><h4>Dekontlar</h4>${s.kalan ? b('dekont', 'Dekont ekle') : ''}</div>${V.dekont === s.id ? dekontFormu(s) : ''}
      ${s.dekontlar.length ? html`<ul class="sts-liste">${s.dekontlar.map(d => html`<li><div><b>${paraYaz(d.tutar, s.para)}</b><small>${tarih(d.tarih)}, ${d.yukleyen.ad}${d.aciklama ? '. ' + d.aciklama : ''}${d.durum === 'red' && d.karar ? html`<br>Ret nedeni: ${d.karar.neden}` : ''}</small></div>${rozet(d.durum)}<span class="sts-dg">${d.dosya ? html`<button type="button" class="dugme ikincil kucuk" data-sts="ac" data-id="${d.dosya.id}">Dekontu aç</button>` : ''}${y && d.durum === 'bekliyor' ? html`<button type="button" class="dugme birincil kucuk" data-sts="d-onayla" data-id="${d.id}">Onayla</button><button type="button" class="dugme ikincil kucuk" data-sts="d-reddet" data-id="${d.id}">Reddet</button>` : ''}${y && d.durum === 'onayli' ? html`<button type="button" class="dugme ikincil kucuk" data-sts="d-geri" data-id="${d.id}">Onayı geri al</button>` : ''}${['bekliyor', 'red'].includes(d.durum) && (y || d.yukleyen.id === durum.kullanici.id) ? html`<button type="button" class="dugme ikincil kucuk" data-sts="d-sil" data-id="${d.id}">Sil</button>` : ''}</span></li>`)}</ul>` : V.dekont === s.id ? '' : html`<p class="sts-soluk">Henüz dekont yok. Yönetici onaylayana kadar dekont ödeme sayılmaz.</p>`}</section>
    <section><div class="sts-bas"><h4>Ödeme planı</h4><span class="sts-soluk">${paraYaz(s.odenen, s.para)} ödendi (%${oran})</span></div><div class="sts-cubuk" role="img" aria-label="Yüzde ${oran} ödendi"><i style="width:${oran}%"></i></div>
      <div class="sts-tablo"><table><thead><tr><th>Ödeme</th><th>Vade</th><th>Tutar</th><th>Durum</th></tr></thead><tbody>${p.satirlar.map(t => html`<tr><td>${t.ad}</td><td>${tarih(t.tarih)}</td><td>${paraYaz(t.tutar, s.para)}</td><td>${rozet(t.durum, VADE)}</td></tr>`)}</tbody></table></div></section></article>`;
}

/** Müşterinin satış dosyalarını kutuya kurar. ayar: { lead, plan, daire, degisti } */
export async function musteri(kutu, ayar) {
  const V = { ...ayar, yonetici: false, items: null, form: null, dekont: null, uyg: null }, y = encodeURIComponent, y_ = encodeURIComponent; kutu.classList.add('sts'); kutu.innerHTML = '<p class="sts-soluk">Yükleniyor</p>';
  const ciz = () => { kutu.innerHTML = String(html`${uygHtml()}${V.form === 'yeni' ? formHtml(null, V) : V.uyg && !V.items.length ? '' : V.items.length ? html`<div class="sts-bas"><h3>Sözleşme dosyaları</h3><button type="button" class="dugme ikincil" data-sts="yeni">Yeni sözleşme</button></div>` : html`<div class="sts-bosluk"><b>Bu müşterinin sözleşmesi yok</b><p>Daireyi, bedeli ve taksit sayısını yazın. Sistem ödeme planını çıkarır, yönetici onaylayınca satış tamamlanır.</p><button type="button" class="dugme birincil" data-sts="yeni">Sözleşme hazırla</button></div>`}${V.items.map(s => V.form === s.id ? formHtml(s, V) : satisHtml(s, V))}`); if (V.form) daireler(); };
  // Uygulamanın kendi satış kayıtları (daire bağlama): asıl yol budur; satış modülü yoksa bölüm hiç çıkmaz
  const uygHtml = () => !V.uyg ? '' : html`<div class="sts-bas"><h3>Satış kayıtları</h3><button type="button" class="dugme birincil" data-stu="bagla">Daire bağla</button></div>${V.uyg.length ? html`<div class="sts-kart sts-tablo sts-uyg"><table><thead><tr><th>Daire</th><th>Satış tutarı</th><th>Kapora</th><th>Durum</th><th></th></tr></thead><tbody>${V.uyg.map(s => html`<tr><td><b>${V.oz.daireAd(s)}</b><br><small>${V.oz.projeAd(s)}</small></td><td>${V.oz.para(s.sale_price, s.sale_price_currency)}</td><td>${V.oz.para(s.deposit_amount, s.deposit_currency)}</td><td>${rozet(V.oz.onayDurumu(s))}</td><td class="sts-sag">${ayar.plan && !['red', 'iptal'].includes(V.oz.onayDurumu(s)) ? html`<button type="button" class="dugme ikincil kucuk" data-stu="plan" data-id="${s.id}">Planı aktar</button>` : ''}<button type="button" class="dugme ikincil kucuk" data-stu="ozet" data-id="${s.id}">Özet</button><a class="dugme ikincil kucuk" href="/sales/${s.id}">Ödemeler</a></td></tr>`)}</tbody></table></div>` : html`<div class="sts-bosluk"><b>Bu müşteriye bağlı daire yok</b><p>“Daire bağla” ile daireyi seçin, tutarı ve ödeme planını yazın. Satış yönetici onayına düşer; onaylanınca müşteri Satış aşamasına geçebilir.</p></div>`}`;
  // Kartın Ödeme planı sekmesinde kaydedilen plan (ara ödemeleriyle) satışın ödemelerine bir kez yazılır
  const planAktar = async sale => {
    const { planHesapla } = await import('./odeme-plani.js'), g = ayar.plan, r = planHesapla({ ...g, ara: g.ara || [] }); if (r.hata) return bildir('Karttaki ödeme planı eksik: ' + r.hata, true);
    const s = V.uyg.find(x => x.id === sale), n = r.satirlar.length; if (!confirm(`Karttaki ödeme planı bu satışa aktarılacak: ${n} ödeme, toplam ${V.oz.para(r.toplam, g.para)}. Ödenmiş peşinat yeniden yazılmaz. Onaylıyor musunuz?`)) return;
    const y = await api('/satis-plan/' + y_(sale), { method: 'POST', body: { para: g.para, vadeFarki: r.vadeFarki, satirlar: r.satirlar.map(x => ({ ad: x.pesinat ? 'Peşinat' : x.ara && x.taksit ? `${x.ad} + ara ödeme` : x.ad, tarih: x.tarih, tutar: x.tutar, pesinat: !!x.pesinat })) } });
    bildir(`${y.eklenen} ödeme satışa eklendi${y.pesinatAtlandi ? ', ödenmiş peşinat yeniden yazılmadı' : ''}. Kalan borç ${V.oz.para(y.kalan, g.para)}.`); void s;
  };
  const uygAl = async () => { try { const [r, oz] = await Promise.all([api('/sales', { sorgu: { lead_id: ayar.lead.id, limit: 50 }, sessiz: true }), import('./satis-ozet.js')]); V.oz = oz; V.uyg = (r.items || []).filter(s => s.lead_id === ayar.lead.id); } catch { V.uyg = null; } };
  kutu.addEventListener('click', async e => { const b = e.target.closest('[data-stu]'); if (!b) return; b.disabled = true;
    try { if (b.dataset.stu === 'plan') { await planAktar(b.dataset.id); return; } if (b.dataset.stu === 'ozet') await V.oz.satisOzet(b.dataset.id, async () => { await uygAl(); if (kutu.isConnected) ciz(); ayar.degisti?.(); }); else { stil('satis'); await (await import('./sayfalar/satis-ortak.js')).yeniSatis({ lead: ayar.lead }); } } catch (x) { bildir(x.message || 'Satış penceresi açılamadı.', true); } finally { b.disabled = false; } });
  const al = async () => { const [r] = await Promise.all([api('/satis-dosya/musteri/' + y(ayar.lead.id)), uygAl()]); if (!kutu.isConnected) return; V.items = r.items; V.yonetici = r.yonetici; ciz(); };
  const koy = s => { const i = V.items.findIndex(x => x.id === s.id); i < 0 ? V.items.unshift(s) : V.items[i] = s; V.form = V.dekont = null; ciz(); dispatchEvent(new CustomEvent('soa-satis')); };
  // Envanterde kayıtlı daireler öneri olarak çıkar
  const daireler = async () => { const p = kutu.querySelector('[name=proje]')?.value, l = kutu.querySelector('#sts-daireler'); if (!p || !l) return; try { const r = await api('/flats', { sorgu: { project_id: p, limit: 500 } }); l.innerHTML = String(html`${(r.items || []).map(f => html`<option value="${[f.block, f.unit_no || f.identity_no].filter(Boolean).join(' ')}">`)}`); } catch { /* öneri yok */ } };
  try { await al(); } catch (e) { kutu.innerHTML = String(html`<p class="sts-hata">${e.message}</p>`); return; }
  const yap = async (b, fn, m) => { b.disabled = true; try { const r = await fn(); if (r?.id) koy(r); else await al(); if (m) bildir(m); return r; } catch (e) { bildir(e.message, true); if (b.isConnected) b.disabled = false; } };
  kutu.addEventListener('click', async e => {
    const b = e.target.closest('[data-sts]'); if (!b) return; e.stopPropagation(); const id = b.dataset.id, s = V.items.find(x => x.id === id), dk = V.items.flatMap(x => x.dekontlar.map(d => ({ d, x }))).find(x => x.d.id === id), post = (yol, body) => () => api(`/satis-dosya/${id}/${yol}`, { method: 'POST', body: body || {} });
    switch (b.dataset.sts) {
      case 'yeni': V.form = 'yeni'; V.dekont = null; ciz(); return kutu.querySelector('[name=daire]').focus();
      case 'duzenle': V.form = id; return ciz();
      case 'vazgec': V.form = V.dekont = null; return ciz();
      case 'dekont': V.dekont = id; ciz(); return kutu.querySelector('[name=tutar]').focus();
      case 'ac': return dosyaAc(id);
      case 'yazdir': return yazdir(s);
      case 'gonder': if (await yap(b, post('gonder'), 'Yönetici onayına gönderildi.')) ayar.degisti?.(); return;
      case 'geri': if (s.durum !== 'onayli' || confirm('Sözleşme onayı geri alınsın mı? Sözleşme yeniden düzenlenebilir olur, müşteri Satış aşamasında kalır.')) await yap(b, post('geri'), 'Sözleşme yeniden düzenlenebilir.'); return;
      case 'iptal': if (confirm('Bu satış dosyası iptal edilsin mi?')) { await yap(b, () => api('/satis-dosya/' + id, { method: 'DELETE' }), 'Satış dosyası iptal edildi.'); dispatchEvent(new CustomEvent('soa-satis')); } return;
      case 'onayla': case 'reddet': return sozlesmeKarar(s, b.dataset.sts === 'onayla', r => { koy(r); ayar.degisti?.(); });
      case 'd-onayla': case 'd-reddet': return dekontKarar(dk.d, dk.x.para, b.dataset.sts === 'd-onayla', koy);
      case 'd-geri': return yap(b, () => api(`/satis-dekont/${id}/karar`, { method: 'POST', body: { geri: true } }), 'Dekont yeniden onay bekliyor.');
      case 'd-sil': if (confirm('Dekont silinsin mi?')) await yap(b, () => api('/satis-dekont/' + id, { method: 'DELETE' }), 'Dekont silindi.');
    }
  });
  kutu.addEventListener('change', async e => {
    if (e.target.name === 'proje') return daireler(); if (['bedel', 'pesinat', 'tutar'].includes(e.target.name)) { const n = oku(e.target.value); e.target.value = n ? n.toLocaleString('tr-TR') : ''; }
    const t = e.target.dataset.stsYukle; if (!t || !e.target.files[0]) return; const g = e.target; try { bildir('Yükleniyor…'); koy(await api(`/satis-dosya/${g.dataset.id}/dosya`, { method: 'POST', body: { tur: t, dosya: await dosyaOku(g.files[0]) } })); bildir('Dosya yüklendi.'); } catch (x) { g.value = ''; bildir(x.message, true); }
  });
  kutu.addEventListener('submit', async e => {
    e.preventDefault(); e.stopPropagation(); const f = e.target, b = f.querySelector('button.birincil'), h = f.querySelector('.sts-hata'), v = k => f[k].value; h.textContent = ''; b.disabled = true;
    try {
      if (f.dataset.stsForm === 'dekont') { koy(await api(`/satis-dosya/${f.dataset.id}/dekont`, { method: 'POST', body: { tutar: oku(v('tutar')), tarih: v('tarih'), aciklama: v('aciklama'), dosya: await dosyaOku(f.dosya.files[0]) } })); bildir('Dekont yönetici onayına gönderildi.'); }
      else { const id = f.dataset.id; koy(await api('/satis-dosya' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: { lead_id: ayar.lead.id, proje: v('proje'), daire: v('daire'), para: v('para'), not: v('not'), plan: { bedel: oku(v('bedel')), pesinat: oku(v('pesinat')), taksit: Number(v('taksit') || 0), oran: Number(v('oran').replace(',', '.') || 0), baslangic: v('baslangic') } } })); bildir(id ? 'Değişiklikler kaydedildi.' : 'Taslak hazır. Kontrol edip onaya gönderin.'); }
    } catch (x) { h.textContent = x.message; b.disabled = false; }
  });
}
