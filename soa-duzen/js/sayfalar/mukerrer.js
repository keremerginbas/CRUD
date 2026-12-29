// Mükerrer kayıtlar (/mukerrer): aynı telefonla açılmış müşteri kayıtlarını bulur ve tek kayıtta birleştirir. Yalnız yönetici.
import { html, api, durum, tarih, telefon, sayi } from '../cekirdek.js';
import { ASAMALAR, statuYukle, bildir, projeAdi, stilBekle } from '../pano-ortak.js';
import { modal } from '../bilesen.js';

const BOY = 20; let S = null;
const asamaAd = k => ASAMALAR.find(a => a.k === k)?.ad || '';
const yukle = async yenile => { S.r = await api('/mukerrer', { sorgu: { tur: S.tur, limit: BOY, offset: S.sayfa * BOY, ...(yenile ? { yenile: 1 } : {}) } }); if (S.sayfa && !S.r.items.length) { S.sayfa = 0; return yukle(); } };
const grup = g => html`<li class="dz-grup" data-anahtar="${g.anahtar}"><header><b>${telefon(g.kayitlar[0].tel) || g.kayitlar[0].tel}</b><span>${g.kayitlar.length} kayıt</span>${g.neden.map(n => html`<em>${n}</em>`)}</header>
  <table><thead><tr><th>Kalacak kayıt</th><th>Ad</th><th>Proje</th><th>Aşama</th><th>Sorumlu</th><th>Geldiği gün</th><th>Son hareket</th><th>Birleştir</th></tr></thead><tbody>${g.kayitlar.map((x, i) => html`<tr>
    <td><input type="radio" name="ana-${g.anahtar}" value="${x.id}" ${i ? '' : 'checked'} aria-label="${x.ad} kalsın"></td><td><a href="/leads/${x.id}">${x.ad}</a></td><td>${projeAdi(x.proje) || 'Seçilmedi'}</td><td>${asamaAd(x.asama)}${x.satis ? html` <em>Satışı var</em>` : ''}</td><td>${x.sorumlu || 'Atanmamış'}</td><td>${tarih(x.geldi)}</td><td>${tarih(x.son)}</td>
    <td><input type="checkbox" value="${x.id}" ${g.neden.length ? '' : 'checked'} aria-label="${x.ad} birleştirilsin"></td></tr>`)}</tbody></table>
  <footer><button type="button" class="dugme" data-mu="tek">Bu kayıtları birleştir</button><p role="alert"></p></footer></li>`;
const govde = () => { const r = S.r; return html`<div class="dz-ozetler"><div><b>${sayi(r.kesin)}</b><span>kişinin birden çok kaydı var</span></div><div><b>${sayi(r.fazla)}</b><span>fazla kayıt birleşince kalkacak</span></div><div><b>${sayi(r.kontrol)}</b><span>numara için sizin bakmanız gerekiyor</span></div></div>
  <div class="dz-sek" role="tablist">${[['kesin', 'Aynı kişi', r.kesin], ['kontrol', 'Kontrol edin', r.kontrol]].map(([k, ad, n]) => html`<button type="button" role="tab" aria-selected="${S.tur === k}" data-mu="tur" data-k="${k}">${ad} (${sayi(n)})</button>`)}</div>
  <p class="dz-acik">${S.tur === 'kesin' ? 'Telefonu ve adı aynı, projesi de aynı ya da boş olan kayıtlar.' : 'Telefonu aynı ama adı ya da projesi farklı olan kayıtlar. Aile üyeleri ya da iki ayrı projeyle ilgilenen kişi olabilir; hangilerinin birleşeceğini siz işaretleyin.'}</p>
  ${S.tur === 'kesin' && r.kesin ? html`<div class="dz-toplu"><button type="button" class="dugme hero" data-mu="hepsi">Hepsini birleştir (${sayi(r.kesin)} kişi)</button><span>Önce listeye göz atın. Birleştirme geri alınamaz.</span></div>` : ''}
  ${r.items.length ? html`<ul class="dz-gruplar">${r.items.map(grup)}</ul>` : html`<div class="dz-bos"><b>${S.tur === 'kesin' ? 'Birleştirilecek mükerrer kayıt kalmadı.' : 'Bakmanız gereken kayıt yok.'}</b></div>`}
  ${r.total > BOY ? html`<div class="dz-sayfa"><button type="button" class="dugme" data-mu="sayfa" data-y="-1" ${S.sayfa ? '' : 'disabled'}>Önceki</button><span>${S.sayfa + 1} / ${Math.ceil(r.total / BOY)}</span><button type="button" class="dugme" data-mu="sayfa" data-y="1" ${(S.sayfa + 1) * BOY < r.total ? '' : 'disabled'}>Sonraki</button></div>` : ''}`; };
const birlestir = (ana, digerleri) => api('/mukerrer/birlestir', { method: 'POST', body: { ana, digerleri } });

function hepsi(bitti) {
  let dur = false, calisiyor = false;
  const m = modal('Aynı kişilerin kayıtlarını birleştir', html`<p>${sayi(S.r.kesin)} kişinin ${sayi(S.r.fazla)} fazla kaydı, her kişi için önerilen kayıtta toplanacak. Notlar, randevular, belgeler ve ödemeler kalan kayda taşınır.</p><p><b>Bu işlem geri alınamaz.</b> İşlem sürerken bu pencereyi kapatmayın.</p><label class="dz-onay"><input type="checkbox" data-onay> Listeyi kontrol ettim, birleştirilsin</label><progress hidden max="${S.r.kesin}" value="0"></progress><p data-durum role="status"></p>`,
    { genislik: 520, altCubuk: html`<button type="button" class="dugme" data-dur>Vazgeç</button><button type="button" class="dugme hero" data-basla disabled>Birleştirmeyi başlat</button>` });
  const $ = s => m.kok.querySelector(s); $('[data-onay]').addEventListener('change', e => { $('[data-basla]').disabled = !e.target.checked || calisiyor; });
  $('[data-dur]').addEventListener('click', () => { if (calisiyor) { dur = true; $('[data-dur]').disabled = true; } else { m.kapat(); if (dur !== null) bitti(); } });
  $('[data-basla]').addEventListener('click', async () => {
    calisiyor = true; $('[data-basla]').remove(); $('[data-onay]').disabled = true; $('[data-dur]').textContent = 'Durdur'; const p = $('progress'); p.hidden = false; let kisi = 0, kayit = 0, atla = 0; const h = new Map();
    try {
      while (!dur && m.kok.isConnected) {
        const r = await api('/mukerrer', { sorgu: { tur: 'kesin', limit: BOY, offset: atla } }); if (!r.items.length) break;
        for (const g of r.items) {
          if (dur || !m.kok.isConnected) break; const [ana, ...diger] = g.kayitlar;
          try { const y = await birlestir(ana.id, diger.map(x => x.id)); kayit += y.birlesen; if (y.hatalar.length) { atla++; for (const x of y.hatalar) h.set(x, (h.get(x) || 0) + 1); } else kisi++; } catch (x) { atla++; h.set(x.message, (h.get(x.message) || 0) + 1); if (kisi === 0 && atla >= 5) throw x; }
          p.value = kisi + atla; $('[data-durum]').textContent = `${sayi(kisi)} kişi tamamlandı, ${sayi(kayit)} kayıt birleşti.`;
        }
      }
    } catch (x) { h.set(x.message, (h.get(x.message) || 0) + 1); }
    calisiyor = false; if (!m.kok.isConnected) return bitti(); p.hidden = true;
    $('[data-durum]').innerHTML = String(html`<b>${dur ? 'Durduruldu.' : 'Tamamlandı.'}</b> ${sayi(kisi)} kişinin ${sayi(kayit)} fazla kaydı birleştirildi.${atla ? html` ${sayi(atla)} kişi birleştirilemedi: ${[...h].map(([x, n]) => `${x} (${n})`).join(' ')}` : ''}`); $('[data-dur]').disabled = false; $('[data-dur]').textContent = 'Kapat';
  });
}
export default {
  baslik: 'Mükerrer kayıtlar',
  async ciz() {
    await stilBekle('soa-duzen'); if (!['OWNER', 'ADMIN'].includes(durum.kullanici.role)) return html`<div class="dz-mu"><h1>Mükerrer kayıtlar</h1><p>Bu sayfayı yalnız yönetici görebilir.</p></div>`;
    S = { tur: 'kesin', sayfa: 0, r: null }; await Promise.all([yukle(true), statuYukle()]);
    return html`<div class="dz-mu"><header><h1>Mükerrer kayıtlar</h1><p>Aynı telefonla birden çok kez açılmış müşteriler. Birleştirince bütün geçmiş tek kartta toplanır.</p></header><div data-mu-govde>${govde()}</div></div>`;
  },
  sonra(kok) {
    const yer = kok.querySelector('[data-mu-govde]'); if (!yer) return;
    const ciz = async yenile => { try { await yukle(yenile); if (yer.isConnected) yer.innerHTML = String(govde()); } catch (x) { bildir(x.message, { kotu: true }); } };
    yer.addEventListener('click', async e => {
      const b = e.target.closest('[data-mu]'); if (!b) return;
      if (b.dataset.mu === 'tur') { S.tur = b.dataset.k; S.sayfa = 0; return ciz(); }
      if (b.dataset.mu === 'sayfa') { S.sayfa += Number(b.dataset.y); await ciz(); return scrollTo(0, 0); }
      if (b.dataset.mu === 'hepsi') return hepsi(() => ciz(true));
      const g = b.closest('.dz-grup'), h = g.querySelector('footer p'), ana = g.querySelector('input[type=radio]:checked').value, d = [...g.querySelectorAll('input[type=checkbox]:checked')].map(x => x.value).filter(x => x !== ana);
      if (!d.length) { h.textContent = 'Kalacak kayıttan başka en az bir kaydı işaretleyin.'; return; }
      if (!confirm(`${d.length} kayıt seçtiğiniz kayıtta birleşecek. Bu işlem geri alınamaz. Devam edilsin mi?`)) return;
      b.disabled = true; h.textContent = ''; try { const r = await birlestir(ana, d); if (r.birlesen) bildir(`${r.birlesen} kayıt birleştirildi.`); if (r.hatalar.length) { h.textContent = r.hatalar.join(' '); b.disabled = false; if (r.birlesen) await ciz(); } else await ciz(); } catch (x) { h.textContent = x.message; b.disabled = false; }
    });
  },
};
