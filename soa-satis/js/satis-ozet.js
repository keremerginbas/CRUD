// Uygulamanın kendi satış kayıtları için yönetici özeti ve onay pencereleri. Veriyi ve kararı uygulamanın kendi uçlarından alır/verir;
// yetkiyi sunucu denetler, burada yalnız düğmeler gizlenir.
import { html, api, izin, tarih, kullaniciAdi, durum } from './cekirdek.js';
import { modal } from './bilesen.js';
import { bildir } from './satis-dosya.js';

const PB = { TRY: '₺', GBP: '£', USD: '$', EUR: '€' }, liste = r => (Array.isArray(r) ? r : r?.items || []), sayi = v => Number(v) || 0;
export const para = (v, p) => (v == null || v === '' ? '' : (sayi(v) < 0 ? '−' : '') + (PB[p || 'TRY'] || '') + Math.abs(sayi(v)).toLocaleString('tr-TR', { maximumFractionDigits: 2 }));
export const ASAMA = { OPTIONED: 'Opsiyonlandı', DEPOSIT_TAKEN: 'Kapora alındı', CONTRACT_SIGNED: 'Sözleşme yapıldı', SOLD: 'Satıldı', COLLECTED: 'Tahsilat tamamlandı' };
const ODEME = { CONFIRMED: ['Ödendi', 'yesil'], PENDING: ['Bekliyor', ''], OVERDUE: ['Vadesi geçti', 'kirmizi'], PENDING_APPROVAL: ['Onay bekliyor', 'sari'], VOID: ['İptal', ''], FAILED: ['Başarısız', 'kirmizi'], REFUNDED: ['İade', ''] };
const YONTEM = { BANK_TRANSFER: 'Havale / EFT', CASH: 'Nakit', CREDIT_CARD: 'Kredi kartı', CHECK: 'Çek', PROMISSORY_NOTE: 'Senet', OTHER: 'Diğer' };
export const onayDurumu = s => (s.payment_status === 'REFUNDED' ? 'iptal' : s.approval_status === 'PENDING' ? 'onayda' : s.approval_status === 'REJECTED' ? 'red' : 'onayli');
export const musteriAd = s => [s.customer_first_name, s.customer_last_name].filter(Boolean).join(' ') || 'Adsız';
export const daireAd = s => (s.flat_identity_no ? s.flat_identity_no + (s.flat_unit_no ? ' / ' + s.flat_unit_no : '') : s.pending_flat_assignment_label || 'Daire atanmadı');
export const projeAd = s => durum.projeler.find(p => p.id === s.project_id)?.name || '';
export const satisci = s => [s.salesperson_first_name, s.salesperson_last_name].filter(Boolean).join(' ') || kullaniciAdi(s.salesperson_user_id) || '';
export async function belgeAc(id) {
  try { const d = await api(`/documents/${id}/file`), m = String(d.data_url || '').match(/^data:([^;,]*)(;base64)?,(.*)$/s); if (!m) throw new Error('Dosya okunamadı.');
    const b = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), a = Uint8Array.from(b, c => c.charCodeAt(0)), tur = m[1] || d.file_type || 'application/octet-stream', u = URL.createObjectURL(new Blob([a], { type: tur }));
    const l = document.createElement('a'); l.href = u; l.target = '_blank'; l.rel = 'noopener'; if (!/^(image|application\/pdf)/.test(tur)) l.download = d.file_name || 'dekont'; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60e3);
  } catch (e) { bildir(e.message || 'Dekont açılamadı.', true); }
}
const kutu = (ad, deger, alt, ton) => html`<div class="sts-oz-k ${ton || ''}"><dt>${ad}</dt><dd>${deger || '—'}</dd>${alt ? html`<small>${alt}</small>` : ''}</div>`;
const karar = (m, id, uc, bitti, ret, onEk = '') => async () => {
  const n = m.kok.querySelector('[name=karar]'), h = m.kok.querySelector('.sts-hata'), not = n ? n.value.trim() : ''; if (!h) return; h.textContent = ''; // pencere kapandıysa (çift tık) yapılacak iş yok
  if (ret && !not) { h.textContent = 'Reddederken nedenini yazın; hazırlayan kişi bunu görür.'; n.focus(); return; }
  const l = [...m.kok.querySelectorAll('[data-karar]')]; l.forEach(b => { b.disabled = true; });
  try { await api(uc, { method: 'POST', body: ret ? { note: onEk + not } : { note: not, ...(id || {}) } }); m.kapat(); bildir(onEk ? 'Düzeltme için hazırlayana geri gönderildi.' : ret ? 'Reddedildi.' : 'Onaylandı.'); dispatchEvent(new CustomEvent('soa-satis')); bitti && bitti(); } catch (e) { h.textContent = e.message; l.forEach(b => { b.disabled = false; }); }
};

/** Yönetici değerlendirmesi: fiyat karşılaştırması, ödeme planı ve karar */
export async function satisOzet(id, bitti) {
  let s, plan, od, f;
  try { [s, plan, od] = await Promise.all([api('/sales/' + id), api('/payment-plans', { sorgu: { sale_id: id } }).then(liste, () => []), api('/payments', { sorgu: { sale_id: id, limit: 500, sort_by: 'due_at', sort_dir: 'asc' } }).then(liste, () => [])]); f = s.flat_id ? await api('/flats/' + s.flat_id).catch(() => null) : null; } catch (e) { return bildir(e.message, true); }
  const belgeler = await api('/documents', { sorgu: { sale_id: id, limit: 100 } }).then(liste, () => []);
  const p = plan[0] || null, c = s.sale_price_currency || 'TRY', gecerli = od.filter(o => !['VOID', 'FAILED', 'REFUNDED'].includes(o.status)), ayni = f && (f.list_price_currency || 'TRY') === c;
  const listeF = ayni ? sayi(f.list_price) : 0, ozel = ayni ? sayi(f.campaign_sale_price) : 0, odemeTop = gecerli.reduce((a, o) => a + sayi(o.amount), 0), planTop = p ? sayi(p.total_amount) : odemeTop, yazili = sayi(s.sale_price), satis = yazili || planTop; // satış kaydında tutar yoksa plan toplamı satış tutarı sayılır
  const pes = p ? sayi(p.down_payment_amount) : sayi(s.deposit_amount), n = p ? sayi(p.installment_count) : 0, odenen = od.filter(o => o.status === 'CONFIRMED').reduce((a, o) => a + sayi(o.amount), 0), fark = listeF && satis ? satis - listeF : null, isk = fark < 0 ? -fark / listeF * 100 : 0, son = gecerli.at(-1)?.due_at;
  const vadeF = satis && planTop > satis + 1 ? planTop - satis : 0, kosul = s.project_id && satis ? await api(`/proje-sayfa/${s.project_id}/finans-kontrol`, { method: 'POST', body: { bedel: satis, liste: listeF, pesinat: pes, taksit: n, taksitTutari: n ? (planTop - pes) / n : 0 }, sessiz: true }).catch(() => null) : null;
  const d = onayDurumu(s), yetki = d === 'onayda' && izin('sale.approve'), yuzde = x => x.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  const uyari = [!s.flat_id && 'Daire henüz atanmadı (kura bekliyor).', !satis && 'Satış tutarı yazılmamış.', isk >= 0.05 && `Satış tutarı liste fiyatının %${yuzde(isk)} altında.`, ozel && satis && satis < ozel && `Satış tutarı dairenin özel fiyatının (${para(ozel, c)}) da altında.`,
    f && !ayni && 'Dairenin liste fiyatı başka para biriminde; karşılaştırma yapılamadı.', !p && !gecerli.length && 'Ödeme planı girilmemiş.', satis && planTop && Math.abs(planTop - satis) > 1 && `Ödeme planının toplamı (${para(planTop, c)}) satış tutarından (${para(satis, c)}) farklı.`,
    s.stage === 'OPTIONED' && s.hold_expires_at && new Date(s.hold_expires_at) < new Date() && 'Opsiyon süresi dolmuş.'].filter(Boolean);
  const kim = [['Müşteri', html`<a href="/leads/${s.lead_id}">${musteriAd(s)}</a>`], ['Proje', projeAd(s)], ['Daire', [daireAd(s), s.flat_block, s.flat_floor_label, s.flat_unit_type || s.unit_type, f?.sqm_gross && f.sqm_gross + ' m²'].filter(Boolean).join(', ')], ['Satışçı', satisci(s) || 'Atanmamış'], ['Kaydı açan', kullaniciAdi(s.created_by_id)], ['Aşama', ASAMA[s.stage] || s.stage], ['Opsiyon bitişi', s.hold_expires_at ? tarih(s.hold_expires_at) : ''], ['Kayıt tarihi', tarih(s.created_at)]].filter(x => x[1]);
  const m = modal('Satış özeti', html`<div class="sts sts-oz">
    ${d === 'onayda' ? html`<p class="sts-uyari">Bu satış yönetici onayı bekliyor. Onaylanana kadar tahsilata ve raporlara girmez.</p>` : d === 'red' ? html`<p class="sts-uyari kirmizi">${/^Düzeltme isteniyor/.test(s.decision_note || '') ? s.decision_note : 'Reddedildi' + (s.decision_note ? ': ' + s.decision_note : '.')}</p>` : d === 'onayli' ? html`<p class="sts-uyari yesil">Onaylı satış${s.decided_by_id ? ', onaylayan ' + kullaniciAdi(s.decided_by_id) : ''}.</p>` : ''}
    <section><h3>Yönetici değerlendirmesi</h3><dl class="sts-oz-g">${kutu('Liste fiyatı', listeF ? para(listeF, c) : f ? para(f.list_price, f.list_price_currency) : '', ozel ? `Özel fiyat ${para(ozel, c)}` : f ? 'Daire kaydından' : 'Daire seçilmedi')}${kutu('Satış tutarı', satis ? para(satis, c) : '', satis && !yazili ? 'Ödeme planı toplamından' : '')}
      ${kutu('Fark (satış − liste)', fark == null ? '' : para(fark, c), fark == null ? '' : fark < 0 ? `%${yuzde(isk)} iskonto` : fark > 0 ? 'Liste fiyatının üstünde' : 'Liste fiyatıyla aynı', fark < 0 ? 'kotu' : fark != null ? 'iyi' : '')}${kutu('Kapora', s.deposit_amount ? para(s.deposit_amount, s.deposit_currency || c) : '', s.deposit_at ? tarih(s.deposit_at) : '')}</dl>
      <dl class="sts-oz-g kucuk">${kutu('Ödeme planı toplamı', planTop ? para(planTop, c) : '')}${kutu('Peşinat', pes ? para(pes, c) : '')}${kutu('Taksit', n ? `${n} × ${para(Math.round((planTop - pes) / n * 100) / 100, c)}` : gecerli.length ? `${gecerli.length} ödeme` : '')}${vadeF ? kutu('Vade farkı', para(vadeF, c), 'Plan toplamı − satış tutarı') : ''}${kutu('Son vade', son ? tarih(son) : '')}${odenen ? kutu('Tahsil edilen', para(odenen, c)) : ''}</dl>
      ${kosul?.ihlaller?.length ? html`<div class="sts-uyari kirmizi"><b>Proje koşullarının dışında, özel onay gerektirir:</b><ul>${kosul.ihlaller.map(x => html`<li>${x}</li>`)}</ul></div>` : ''}
      ${uyari.length ? html`<ul class="sts-oz-uyari">${uyari.map(u => html`<li>${u}</li>`)}</ul>` : html`<p class="sts-soluk">Dikkat gerektiren bir fark görünmüyor.</p>`}</section>
    <section><h3>Satış bilgileri</h3><dl class="sts-oz-b">${kim.map(([a, b]) => html`<div><dt>${a}</dt><dd>${b}</dd></div>`)}</dl>${s.notes ? html`<p class="sts-not sts-soluk">${s.notes}</p>` : ''}</section>
    ${gecerli.length ? html`<section><h3>Ödeme planı</h3><div class="sts-kart sts-tablo sts-oz-plan"><table><thead><tr><th>No</th><th>Vade</th><th>Açıklama</th><th>Tutar</th><th>Durum</th></tr></thead><tbody>${gecerli.map((o, i) => html`<tr><td>${i + 1}</td><td>${o.due_at ? tarih(o.due_at) : ''}</td><td>${o.notes || ''}</td><td><b>${para(o.amount, o.currency || c)}</b></td><td><span class="sts-rz ${ODEME[o.status]?.[1] || ''}">${ODEME[o.status]?.[0] || o.status}</span></td></tr>`)}</tbody></table></div></section>` : ''}
    ${belgeler.length ? html`<section><h3>Ekli belgeler</h3><div class="sts-dg">${belgeler.map(b => html`<button type="button" class="dugme ikincil kucuk" data-belge="${b.id}">${b.file_name || 'Belge'}</button>`)}</div></section>` : ''}
    ${yetki ? html`<label class="sts-alan"><span>Karar notu (reddederken ve düzeltme isterken zorunlu)</span><textarea class="alan" name="karar" rows="2" maxlength="1000"></textarea></label>` : ''}<p class="sts-hata" role="alert"></p></div>`,
  { genislik: 880, aciklama: `${musteriAd(s)}, ${[projeAd(s), daireAd(s)].filter(Boolean).join(' ')}`, altCubuk: html`<a class="dugme" href="/sales/${s.id}" data-git>Satış sayfasını aç</a><button class="dugme" data-cari>Cari ekstre</button>${d === 'onayli' ? html`<button class="dugme" data-teslimat>Tapu ve teslimat</button><button class="dugme" data-talep-ac>Onay talebi</button><button class="dugme" data-sozlesme>Sözleşme hazırla</button>` : ''}${yetki ? html`<button class="dugme" data-karar="ret">Reddet</button><button class="dugme" data-karar="duzelt">Düzeltmeye gönder</button><button class="dugme birincil" data-karar="onay">Onayla</button>` : html`<button class="dugme" data-kapat>Kapat</button>`}` });
  m.kok.querySelector('[data-git]').addEventListener('click', () => m.kapat()); m.kok.querySelector('[data-cari]')?.addEventListener('click', async () => { m.kapat(); (await import('./cari-ekstre.js')).cariEkstre(s.id, bitti); }); m.kok.querySelector('[data-teslimat]')?.addEventListener('click', async () => { m.kapat(); (await import('./teslimat.js')).teslimat(s.id); }); m.kok.querySelector('[data-talep-ac]')?.addEventListener('click', async () => { m.kapat(); (await import('./onay-talep.js')).talepAc(s, bitti); }); m.kok.querySelector('[data-sozlesme]')?.addEventListener('click', async () => { m.kapat(); (await import('./sozlesme-uret.js')).sozlesmeHazirla(s.id); }); m.kok.addEventListener('click', e => { const b = e.target.closest('[data-belge]'); if (b) belgeAc(b.dataset.belge); });
  // Düzeltmeye gönder: uygulamada ayrı bir durum olmadığı için ret olarak kaydedilir; not “Düzeltme isteniyor” diye başlar, hazırlayan düzeltip yeniden onaya gönderir
  m.kok.querySelector('[data-karar=duzelt]')?.addEventListener('click', karar(m, null, `/sales/${s.id}/reject`, bitti, true, 'Düzeltme isteniyor: '));
  m.kok.querySelector('[data-karar=onay]')?.addEventListener('click', karar(m, null, `/sales/${s.id}/approve`, bitti, false)); m.kok.querySelector('[data-karar=ret]')?.addEventListener('click', karar(m, null, `/sales/${s.id}/reject`, bitti, true));
}

/** Ekibin dekontla onaya gönderdiği ödeme: yönetici dekontu açar, onaylar ya da reddeder */
export async function odemeIncele(o, s, bitti) {
  const [bel, tal] = await Promise.all([api('/documents', { sorgu: { sale_id: o.sale_id, limit: 500 } }).then(liste, () => []), api('/approval-requests', { sorgu: { sale_id: o.sale_id, status: 'PENDING', limit: 100 } }).then(liste, () => [])]);
  const t = tal.find(x => x.payment_id === o.id), dek = bel.filter(b => b.payment_id === o.id || (t?.payload?.dekont_document_ids || []).includes(b.id)), yetki = izin('payment.confirm');
  const m = modal('Ödeme onayı', html`<div class="sts sts-oz"><dl class="sts-oz-g">${kutu('Tutar', para(o.amount, o.currency))}${kutu('Vade', o.due_at ? tarih(o.due_at) : '')}${kutu('Ödeme tarihi', o.paid_at ? tarih(o.paid_at) : '')}${kutu('Yöntem', YONTEM[o.method] || '')}</dl>
    <dl class="sts-oz-b">${[['Onaya gönderen', kullaniciAdi(o.confirm_requested_by_id)], ['Referans', o.reference], ['Açıklama', t?.reason || o.notes]].filter(x => x[1]).map(([a, b]) => html`<div><dt>${a}</dt><dd>${b}</dd></div>`)}</dl>
    <section><h3>Dekont</h3>${dek.length ? html`<div class="sts-dg">${dek.map(b => html`<button type="button" class="dugme birincil" data-dekont="${b.id}">Dekontu aç${dek.length > 1 ? ': ' + b.file_name : ''}</button>`)}</div>` : html`<p class="sts-uyari kirmizi">Bu ödemeye dekont eklenmemiş. Dekont olmadan onaylanamaz.</p>`}</section>
    ${yetki ? html`<div class="sts-izg"><label class="sts-alan"><span>Makbuz no (isteğe bağlı)</span><input class="alan" name="makbuz" value="${o.makbuz_no || ''}"></label><label class="sts-alan"><span>Karar notu (reddederken zorunlu)</span><input class="alan" name="karar" maxlength="500"></label></div>` : ''}<p class="sts-hata" role="alert"></p></div>`,
  { genislik: 640, aciklama: s ? `${musteriAd(s)}, ${daireAd(s)}` : '', altCubuk: yetki ? html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme" data-karar="ret">Reddet</button><button class="dugme birincil" data-karar="onay" ${dek.length ? '' : 'disabled'}>Onayla</button>` : html`<button class="dugme" data-kapat>Kapat</button>` });
  m.kok.addEventListener('click', e => { const b = e.target.closest('[data-dekont]'); if (b) belgeAc(b.dataset.dekont); });
  m.kok.querySelector('[data-karar=onay]')?.addEventListener('click', () => karar(m, { makbuz_no: m.kok.querySelector('[name=makbuz]').value.trim(), paid_at: o.paid_at }, `/payments/${o.id}/confirm`, bitti, false)());
  m.kok.querySelector('[data-karar=ret]')?.addEventListener('click', karar(m, null, `/payments/${o.id}/reject`, bitti, true));
}
