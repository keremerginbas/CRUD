// Ödeme planı oluştur (/odeme-plani): müşteri seçmeden de hesaplanır ve yazdırılır; müşteri seçilirse kartına kaydedilir.
// Hesap ve form müşteri kartındakinin aynısıdır.
import { html, api, durum, git, adSoyad, telefon } from '../cekirdek.js';
import { bildir, kimlik, paraOku, projeAdi, stilBekle } from '../pano-ortak.js';
import { planHesapla } from '../odeme-plani.js';
import { plan, planOku, planSonuc, planYazdir, araSatir } from './musteri-karti.js';

let S = null;
const bosV = () => ({ lead: { contact: {}, project_id: null }, ek: {}, odemeler: [], teklifler: [], ilgiler: [], satislar: [] });
const kisiHtml = () => S.V.lead.id ? html`<div class="dz-secili"><div><b>${kimlik(S.V.lead.contact).ad}</b><span>${[telefon(S.V.lead.contact?.gsm_normalized), projeAdi(S.V.lead.project_id)].filter(Boolean).join(', ')}</span></div><a class="mk2-link" href="/leads/${S.V.lead.id}">Kartı aç</a><button type="button" class="mk2-link" data-op="birak">Değiştir</button></div>`
  : html`<label class="mk2-alan"><span>CRM'deki müşteri</span><input type="search" data-op-ara placeholder="Ad ya da telefon yazın" autocomplete="off"></label><div class="dz-sonuc" data-op-sonuc></div>
    <label class="mk2-alan"><span>Müşteri kayıtlı değilse belgede yazacak ad</span><input data-op-ad maxlength="120" value="${S.ad}"></label>
    <div class="dz-iki"><label class="mk2-alan"><span>Proje</span><select data-op-proje><option value="">Seçilmedi</option>${durum.projeler.map(p => html`<option value="${p.id}" ${p.id === S.V.lead.project_id ? 'selected' : ''}>${p.name}</option>`)}</select></label><label class="mk2-alan"><span>Daire</span><input data-op-daire maxlength="80" value="${S.daire}"></label></div>`;
export default {
  baslik: 'Ödeme planı oluştur',
  async ciz(ctx) {
    await stilBekle('musteri-karti', 'soa-duzen'); S = { V: bosV(), ad: '', daire: '' };
    const id = ctx.q.get('musteri'); if (id) await sec(id).catch(e => bildir(e.message, { kotu: true }));
    return html`<div class="mk2 dz-plan"><header><h1>Ödeme planı oluştur</h1><p>Tutarı ve taksiti yazın, tablo anında hesaplanır. Müşteri seçerseniz planı kartına kaydedebilirsiniz.</p></header>
      <section class="dz-kutu"><h2>Kimin için</h2><div data-op-kisi>${kisiHtml()}</div></section><section data-op-plan>${plan(S.V)}</section></div>`;
  },
  sonra(kok) {
    const k = kok.querySelector('.dz-plan'), $ = s => k.querySelector(s); let no = 0, bek = 0;
    const kaydetGor = () => { const f = $('.mk2-plan'); f.querySelector('.mk2-ana').hidden = !S.V.lead.id; f.querySelector('[data-mk="teklif"]')?.remove(); };
    const kisi = () => { $('[data-op-kisi]').innerHTML = String(kisiHtml()); };
    const planCiz = () => { $('[data-op-plan]').innerHTML = String(plan(S.V)); kaydetGor(); };
    const tazele = f => { f.querySelector('[data-plan]').innerHTML = String(planSonuc(planOku(f))); };
    const belge = () => S.V.lead.id ? S.V : { ...S.V, lead: { contact: { first_name: S.ad || 'Müşteri' }, project_id: S.V.lead.project_id }, ilgiler: S.daire ? [{ label: S.daire }] : [] };
    kaydetGor();
    k.addEventListener('input', e => {
      if (e.target.matches('[data-op-ad]')) S.ad = e.target.value.trim(); if (e.target.matches('[data-op-daire]')) S.daire = e.target.value.trim();
      const f = e.target.closest('.mk2-plan'); if (f) tazele(f);
      if (e.target.matches('[data-op-ara]')) { clearTimeout(bek); const q = e.target.value.trim(), benim = ++no, yer = $('[data-op-sonuc]'); if (q.length < 2) { yer.innerHTML = ''; return; }
        bek = setTimeout(async () => { try { const r = await api('/leads', { sorgu: { q, limit: 8 } }); if (benim !== no) return; yer.innerHTML = String(r.items.length ? html`${r.items.map(l => html`<button type="button" data-op="sec" data-id="${l.id}"><b>${adSoyad(l.contact) || 'İsimsiz'}</b><span>${[telefon(l.contact?.gsm_normalized), projeAdi(l.project_id)].filter(Boolean).join(', ')}</span></button>`)}` : html`<p class="mk2-bos">Bu ada ya da numaraya uyan müşteri yok.</p>`); } catch (x) { if (benim === no) yer.innerHTML = String(html`<p class="mk2-hata">${x.message}</p>`); } }, 250); }
    });
    k.addEventListener('change', e => { if (e.target.matches('[data-op-proje]')) S.V.lead.project_id = e.target.value || null; if (['bedel', 'pesinat', 'sinir', 'araTutar'].includes(e.target.name)) { const n = paraOku(e.target.value); if (n != null) e.target.value = n.toLocaleString('tr-TR'); } });
    k.addEventListener('click', async e => {
      const b = e.target.closest('[data-op], [data-mk]'); if (!b) return; const f = b.form;
      if (b.dataset.op === 'sec') { const g = planOku($('.mk2-plan')); try { await sec(b.dataset.id); if (g.bedel > 0) S.V.ek = { ...S.V.ek, plan: g }; kisi(); planCiz(); } catch (x) { bildir(x.message, { kotu: true }); } return; } // yazılan plan müşteri seçilince silinmez
      if (b.dataset.op === 'birak') { const g = planOku($('.mk2-plan')); S.V = bosV(); if (g.bedel > 0) S.V.ek = { plan: g }; kisi(); planCiz(); return $('[data-op-ara]').focus(); }
      switch (b.dataset.mk) {
        case 'plan-yazdir': return planYazdir(planOku(f), belge());
        case 'ara-ekle': { const a = f.querySelector('[data-aralar]'); if (a.children.length >= 24) return bildir('En çok 24 ara ödeme yazılabilir.', { kotu: true }); a.insertAdjacentHTML('beforeend', String(araSatir())); return a.lastElementChild.querySelector('input').focus(); }
        case 'ara-sil': b.closest('.mk2-ara').remove(); return tazele(f);
        case 'plan-alt': f.pesinat.value = Number(b.dataset.pesinat).toLocaleString('tr-TR'); f.taksit.value = b.dataset.taksit; f.querySelector('[data-aralar]').innerHTML = ''; return tazele(f);
        case 'sekme': return git(`/leads/${S.V.lead.id}?sekme=${b.dataset.k}`);
      }
    });
    k.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target.closest('.mk2-plan'); if (!f || !S.V.lead.id) return; const g = planOku(f), r = planHesapla(g); if (r.hata) return bildir(r.hata, { kotu: true });
      const b = f.querySelector('.mk2-ana'); b.disabled = true; try { S.V.ek = await api('/musteri-karti/' + S.V.lead.id, { method: 'PUT', body: { plan: g } }); bildir('Ödeme planı müşterinin kartına kaydedildi.'); } catch (x) { bildir(x.message, { kotu: true }); } b.disabled = false;
    });
  },
};
async function sec(id) { const [lead, ek, il] = await Promise.all([api('/leads/' + id), api('/musteri-karti/' + id), api(`/leads/${id}/interests`).catch(() => [])]); S.V = { ...bosV(), lead, ek: ek || {}, ilgiler: Array.isArray(il) ? il : il?.items || [] }; }
