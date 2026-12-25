// Santral: Netgsm hesabını bağla, dahilileri ekip üyelerine ata, deneme araması yap.
// Üç bölüm gerçek bir sıradır (hesap → dahililer → deneme); soldaki hat şeridi hangisinin tamamlandığını gösterir.
import { html, ham, api, durum, adSoyad, tarihSaat, stil } from '../cekirdek.js';
import { ikon } from '../ikon.js';
import { modal } from '../bilesen.js';

// Rol adları burada da durur: sayfa kabuk dosyalarına bağlı kalmadan tek başına da açılabilsin.
const ROL = { OWNER: 'Şirket Sahibi', ADMIN: 'Yönetici', SALES_CONSULTANT: 'Satış Danışmanı', CALL_CENTER: 'Çağrı Merkezi', FINANCE: 'Finans', OPERATIONS: 'Operasyon', LEGAL: 'Hukuk' };
const rolAdi = r => ROL[r] || r || '';

const TIK = ham('<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>');
let V = null;             // sunucudan gelen durum
let bildirim = {};        // bölüm -> { ton, metin }
let deneme = null;        // { bekliyor } | { ok, tur, mesaj }
let acikGelismis = false;

const aktifKullanicilar = () => durum.kullanicilar.filter(u => u.is_active !== false).sort((a, b) => adSoyad(a).localeCompare(adSoyad(b), 'tr'));
const dahilisiz = () => { const dolu = new Set((V.dahililer || []).map(d => d.user_id).filter(Boolean)); return aktifKullanicilar().filter(u => !dolu.has(u.id)); };
const atanmis = () => (V.dahililer || []).filter(d => d.user_id).length;

function adimDurumu() {
  const hesap = V.hazir, dah = (V.dahililer || []).length > 0, den = Boolean(V.son_deneme && V.son_deneme.ok);
  return { hesap, dah, den };
}
const mesaj = b => bildirim[b] ? html`<p class="sn-mesaj ${bildirim[b].ton}" role="status">${bildirim[b].metin}</p>` : '';

// ---- sol şerit: hattın durumu ----
function serit() {
  const a = adimDurumu();
  const satir = (no, hedef, ad, alt, tamam, sirada) => html`
    <a class="sn-dugum ${tamam ? 'tamam' : sirada ? 'sirada' : ''}" href="#${hedef}" data-kaydir="${hedef}">
      <span class="sn-nokta" aria-hidden="true">${tamam ? TIK : no}</span>
      <span><b>${ad}</b><small>${alt}</small></span></a>`;
  return html`<nav class="sn-serit" aria-label="Kurulum adımları">
    ${satir(1, 'sn-hesap', 'Netgsm hesabı', a.hesap ? `Bağlı, santral ${V.ayar.pbxnum}` : 'Henüz bağlanmadı', a.hesap, !a.hesap)}
    ${satir(2, 'sn-dahili', 'Dahililer', a.dah ? `${V.dahililer.length} dahili, ${atanmis()} kişiye atandı` : 'Henüz dahili eklenmedi', a.dah, a.hesap && !a.dah)}
    ${satir(3, 'sn-deneme', 'Deneme araması', a.den ? `Son deneme başarılı, ${tarihSaat(V.son_deneme.at)}` : V.son_deneme ? 'Son deneme başarısız' : 'Henüz denenmedi', a.den, a.hesap && a.dah && !a.den)}
  </nav>`;
}

// ---- 1. hesap ----
function hesapBolumu() {
  const y = V.ayar;
  return html`<section class="kart sn-bolum" id="sn-hesap">
    <header class="sn-bas"><h2>Netgsm hesabı</h2><p class="soluk">Netsantral hesabınızın API bilgilerini yazın. Bu bilgilerle CRM, santraliniz üzerinden arama başlatır.</p></header>
    <div class="sn-iki">
      <form id="sn-hesap-form" class="sn-form" autocomplete="off">
        <label class="sn-alan"><span>Santral numarası</span>
          <input class="alan" name="pbxnum" inputmode="numeric" value="${y.pbxnum}" placeholder="8501234567" required>
          <small>Netsantral'e bağlı 0850'li ya da sabit numaranız, başında 0 olmadan.</small></label>
        <label class="sn-alan"><span>API kullanıcı adı</span>
          <input class="alan" name="usercode" value="${y.usercode}" placeholder="8501234567" autocapitalize="off" spellcheck="false" required>
          <small>Netgsm'de API için açtığınız alt kullanıcının adı.</small></label>
        <label class="sn-alan"><span>API şifresi</span>
          <input class="alan" name="sifre" type="password" autocomplete="new-password" placeholder="${y.sifre_var ? 'Kayıtlı. Değiştirmek için yenisini yazın' : 'API kullanıcısının şifresi'}" ${y.sifre_var ? '' : 'required'}>
          <small>${y.sifre_var ? 'Şifre kayıtlı ve gizli tutuluyor; buradan tekrar okunamaz.' : 'Kaydedildikten sonra gizlenir, tekrar okunamaz.'}</small></label>
        <details class="sn-gelismis" ${acikGelismis ? 'open' : ''}><summary>Diğer ayarlar</summary>
          <label class="sn-alan"><span>Dış hat numarası</span>
            <input class="alan" name="trunk" inputmode="numeric" value="${y.trunk}" placeholder="Boşsa santral numarası kullanılır">
            <small>Müşterinin ekranında görünecek numara santral numarasından farklıysa yazın.</small></label>
          <div class="sn-yan">
            <label class="sn-alan"><span>Çalma süresi (saniye)</span><input class="alan" name="ring_timeout" type="number" min="5" max="120" value="${y.ring_timeout}"></label>
            <label class="sn-alan"><span>Önce kim çalsın</span><select class="alan" name="sira">
              <option value="if" ${y.sira === 'if' ? 'selected' : ''}>Önce dahili, sonra müşteri</option>
              <option value="of" ${y.sira === 'of' ? 'selected' : ''}>Önce müşteri, sonra dahili</option></select></label>
          </div>
          <label class="sn-alan"><span>Tarayıcı telefonu adresi</span>
            <input class="alan" name="wss" value="${y.wss}" placeholder="wss://sip8.netsantral.com:8089/ws" autocapitalize="off" spellcheck="false">
            <small>Netsantral'de dahili ayarlarındaki “Wss Bağlantı Adresi”. Genellikle değiştirmeniz gerekmez.</small></label></details>
        <div class="sn-eylem"><button class="dugme birincil" type="submit">${V.hazir ? 'Değişiklikleri kaydet' : 'Hesabı bağla'}</button>
          ${y.updated_at ? html`<span class="soluk kucuk-yazi">Son kayıt ${tarihSaat(y.updated_at)}${y.updated_by ? ', ' + y.updated_by : ''}</span>` : ''}</div>
        ${mesaj('hesap')}
      </form>
      <aside class="sn-yardim" aria-label="Bu bilgiler Netgsm'de nerede">
        <h3>Bu bilgiler Netgsm'de nerede?</h3>
        <ol>
          <li><b>API kullanıcısı açın.</b> Netgsm panelinde alt kullanıcılar bölümünden yeni bir kullanıcı ekleyin ve API yetkisi verin. Ana hesap şifrenizi buraya yazmayın.</li>
          <li><b>Şifreyi alın.</b> Kullanıcının yanındaki anahtar simgesine basın; şifre hesap sahibinin telefonuna SMS ile gelir.</li>
          <li><b>Bu sunucuya izin verin.</b> “API IP Erişim Yönetimi” bölümüne aşağıdaki adresi ekleyin. Eklenmezse Netgsm girişi reddeder.</li>
        </ol>
        ${V.sunucu_ip ? html`<div class="sn-ip"><span><small>Sunucu IP adresi</small><b class="mono">${V.sunucu_ip}</b></span>
          <button class="dugme kucuk" type="button" data-act="ip-kopyala" data-ip="${V.sunucu_ip}">Kopyala</button></div>` : ''}
      </aside>
    </div>
  </section>`;
}

// ---- 2. dahililer ----
const kullaniciSecenek = (secili, bosMetin) => html`<option value="">${bosMetin}</option>${aktifKullanicilar().map(u => html`<option value="${u.id}" ${u.id === secili ? 'selected' : ''}>${adSoyad(u)}${u.role ? ' (' + rolAdi(u.role) + ')' : ''}</option>`)}`;
function dahiliBolumu() {
  const kilit = !V.hazir, l = V.dahililer || [], bos = dahilisiz();
  return html`<section class="kart sn-bolum ${kilit ? 'kilitli' : ''}" id="sn-dahili">
    <header class="sn-bas"><h2>Dahililer</h2><p class="soluk">Netsantral'deki her dahiliyi onu kullanan kişiyle eşleştirin. Kişi “Ara”ya bastığında önce kendi dahilisi çalar.</p></header>
    ${kilit ? html`<p class="sn-kilit">Dahili eklemek için önce Netgsm hesabını bağlayın.</p>` : html`
    <div class="tablo-kart"><table class="tablo sn-tablo">
      <thead><tr><th style="width:120px">Dahili</th><th>Kim kullanıyor</th><th style="width:110px" title="Netsantral > Ayarlar > Giden Çağrı sayfasında, bu kişinin arayacağı numaranın karşısındaki ön ek">Giden ön ek</th><th>Not</th><th style="width:1%"></th></tr></thead>
      <tbody>
        ${l.map(d => html`<tr data-id="${d.id}">
          <td><b class="mono sn-ext">${d.ext}</b></td>
          <td><select class="alan" data-act="dahili-kisi" aria-label="Dahili ${d.ext} kimde">${kullaniciSecenek(d.user_id, 'Kimseye atanmadı')}</select>
            ${d.user_id ? html`<small class="sn-tarayici ${d.tarayici ? 'hazir' : ''}">${d.tarayici ? 'Tarayıcı telefonu kurulu' : 'Tarayıcı telefonu kurulmadı: kişi sağ üstteki telefon simgesinden dahili şifresini girmeli'}</small>` : ''}</td>
          <td><input class="alan mono" data-act="dahili-onek" value="${d.on_ek || ''}" inputmode="numeric" maxlength="4" placeholder="yok" aria-label="Dahili ${d.ext} giden ön eki"></td>
          <td><input class="alan" data-act="dahili-not" value="${d.not || ''}" maxlength="80" placeholder="ör. Satış ofisi, 2. masa" aria-label="Dahili ${d.ext} notu"></td>
          <td><button class="ikon-dugme" type="button" data-act="dahili-sil" title="Dahili ${d.ext} kaydını sil" aria-label="Dahili ${d.ext} kaydını sil">${ikon('cop')}</button></td></tr>`)}
        ${!l.length ? html`<tr><td colspan="5" class="sn-bos-satir">Henüz dahili yok. İlkini aşağıdan ekleyin; numaralar Netsantral panelinizdeki dahili listesiyle aynı olmalı.</td></tr>` : ''}
      </tbody>
      <tfoot><tr class="sn-ekle">
        <td><input class="alan mono" id="sn-yeni-ext" inputmode="numeric" maxlength="6" placeholder="125" aria-label="Yeni dahili numarası"></td>
        <td><select class="alan" id="sn-yeni-kisi" aria-label="Yeni dahili kimde">${kullaniciSecenek('', 'Kim kullanacak? (sonra da seçilebilir)')}</select></td>
        <td><input class="alan mono" id="sn-yeni-onek" inputmode="numeric" maxlength="4" placeholder="yok" aria-label="Yeni dahili giden ön eki"></td>
        <td><input class="alan" id="sn-yeni-not" maxlength="80" placeholder="Not (isteğe bağlı)" aria-label="Yeni dahili notu"></td>
        <td><button class="dugme birincil" type="button" data-act="dahili-ekle">${ikon('arti')}Ekle</button></td></tr></tfoot>
    </table></div>
    ${mesaj('dahili')}
    ${l.length && bos.length ? html`<p class="sn-eksik"><b>${bos.length} kişinin dahilisi yok:</b> ${bos.slice(0, 8).map(adSoyad).join(', ')}${bos.length > 8 ? ` ve ${bos.length - 8} kişi daha` : ''}. Bu kişiler CRM'den arama başlatamaz.</p>` : ''}`}
  </section>`;
}

// ---- 3. deneme ----
function denemeBolumu() {
  const l = V.dahililer || [], kilit = !V.hazir || !l.length;
  const ipucu = { giris: V.sunucu_ip ? `Netgsm panelinde “API IP Erişim Yönetimi” listesinde ${V.sunucu_ip} adresi olduğundan emin olun, sonra kullanıcı adı ve şifreyi kontrol edin.` : '' };
  return html`<section class="kart sn-bolum ${kilit ? 'kilitli' : ''}" id="sn-deneme">
    <header class="sn-bas"><h2>Deneme araması</h2><p class="soluk">Bağlantının çalıştığını görmek için gerçek bir arama yapın: seçtiğiniz dahili çalar, açılınca yazdığınız numara aranır.</p></header>
    ${kilit ? html`<p class="sn-kilit">${!V.hazir ? 'Deneme için önce Netgsm hesabını bağlayın.' : 'Deneme için önce en az bir dahili ekleyin.'}</p>` : html`
    <form id="sn-deneme-form" class="sn-deneme">
      <label class="sn-alan"><span>Çalacak dahili</span><select class="alan" name="ext">${l.map(d => html`<option value="${d.ext}" ${V.benim && V.benim.ext === d.ext ? 'selected' : ''}>${d.ext}${d.kullanici ? ', ' + adSoyad(d.kullanici) : ''}</option>`)}</select></label>
      <label class="sn-alan"><span>Aranacak numara</span><input class="alan" name="numara" inputmode="tel" placeholder="0532 123 45 67" required></label>
      <button class="dugme birincil" type="submit" ${deneme && deneme.bekliyor ? 'disabled' : ''}>${ikon('telefon')}${deneme && deneme.bekliyor ? 'Aranıyor…' : 'Dahiliyi çaldır'}</button>
    </form>
    ${deneme && deneme.bekliyor ? html`<p class="sn-sonuc bekle" role="status"><span class="sn-nabiz" aria-hidden="true"></span>Dahili çalıyor. Açın; ardından yazdığınız numara aranacak. Sonuç gelene kadar 45 saniye sürebilir.</p>` : ''}
    ${deneme && !deneme.bekliyor ? html`<div class="sn-sonuc ${deneme.ok ? 'iyi' : 'kotu'}" role="status"><b>${deneme.ok ? (deneme.cevapsiz ? 'Santral bağlantısı çalışıyor.' : 'Arama gerçekleşti. Santral bağlantısı çalışıyor.') : 'Arama yapılamadı'}</b>
      ${deneme.ok && deneme.cevapsiz ? html`<p>${deneme.mesaj} Dahili açıldığında yazdığınız numara aranır; tam görüşmeyi denemek için tekrar çaldırıp telefonu açın.</p>` : ''}
      ${deneme.ok ? '' : html`<p>${deneme.mesaj}</p>${ipucu[deneme.tur] ? html`<p class="soluk">${ipucu[deneme.tur]}</p>` : ''}`}</div>` : ''}`}
  </section>`;
}

function sayfa() {
  if (!V.yonetici) {
    return html`<div class="sayfa-baslik"><h1>Santral</h1></div>
      <section class="kart sn-bolum sn-kisisel">
        ${V.benim ? html`<p class="sn-buyuk"><span class="soluk">Dahiliniz</span><b class="mono">${V.benim.ext}</b></p>
          <p class="soluk">${V.hazir ? 'Sağ üstteki telefon simgesinden dahili şifrenizi bir kez girin; sonra bu sekmeden kulaklıkla arar, gelen aramaları burada karşılarsınız.' : 'Santral henüz bağlanmadı. Yöneticiniz bağlayınca aramalar bu dahiliden yapılacak.'}</p>`
        : html`<p class="sn-buyuk"><b>Size tanımlı bir dahili yok</b></p><p class="soluk">CRM'den arama yapabilmek için yöneticinizden Santral sayfasında size bir dahili atamasını isteyin.</p>`}
      </section>`;
  }
  const a = adimDurumu(), hazir = a.hesap && a.dah;
  return html`<div class="sayfa-baslik"><h1>Santral</h1><span class="alt">Netgsm Netsantral</span>
      <div class="sag"><span class="hap ${hazir ? '' : 'uyari'}"><span class="nokta"></span>${hazir ? `Bağlı, ${atanmis()} kişi arama yapabilir` : a.hesap ? 'Hesap bağlı, dahili bekleniyor' : 'Bağlı değil'}</span></div></div>
    <div class="sn-duzen">${serit()}<div class="sn-icerik">${hesapBolumu()}${dahiliBolumu()}${denemeBolumu()}</div></div>`;
}

async function yukle() { V = await api('/santral'); }
function tazele(kok) { kok.innerHTML = String(sayfa()); }
const soyle = (kok, bolum, ton, metin) => { bildirim = { [bolum]: { ton, metin } }; tazele(kok); };

export default {
  baslik: 'Santral',
  async ciz() { stil('santral'); bildirim = {}; deneme = null; await yukle(); return sayfa(); },
  sonra(kok) {
    kok.addEventListener('toggle', e => { if (e.target.matches('.sn-gelismis')) acikGelismis = e.target.open; }, true);
    kok.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      if (e.target.id === 'sn-hesap-form') {
        try {
          const r = await api('/santral/ayar', { method: 'PUT', body: Object.fromEntries(f) });
          Object.assign(V, r);
          soyle(kok, 'hesap', 'iyi', (V.dahililer || []).length ? 'Kaydedildi.' : 'Hesap bağlandı. Şimdi dahilileri ekleyin.');
        } catch (err) { soyle(kok, 'hesap', 'kotu', err.message); }
      }
      if (e.target.id === 'sn-deneme-form') {
        const govde = Object.fromEntries(f);
        deneme = { bekliyor: true }; tazele(kok);
        const form = kok.querySelector('#sn-deneme-form'); if (form) { form.ext.value = govde.ext; form.numara.value = govde.numara; }
        try { deneme = await api('/santral/deneme', { method: 'POST', body: govde }); }
        catch (err) { deneme = { ok: false, tur: 'diger', mesaj: err.message }; }
        try { await yukle(); } catch { /* son deneme bilgisi sonraki açılışta gelir */ }
        tazele(kok);
        const f2 = kok.querySelector('#sn-deneme-form'); if (f2) { f2.ext.value = govde.ext; f2.numara.value = govde.numara; }
      }
    });
    kok.addEventListener('click', async e => {
      const kay = e.target.closest('[data-kaydir]');
      if (kay) { e.preventDefault(); e.stopPropagation(); kok.querySelector('#' + kay.dataset.kaydir)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'ip-kopyala') { try { await navigator.clipboard.writeText(b.dataset.ip); b.textContent = 'Kopyalandı'; } catch { b.textContent = 'Kopyalanamadı'; } }
      if (a === 'dahili-ekle') {
        const ext = kok.querySelector('#sn-yeni-ext').value.trim();
        try {
          const r = await api('/santral/dahililer', { method: 'POST', body: { ext, user_id: kok.querySelector('#sn-yeni-kisi').value || null, not: kok.querySelector('#sn-yeni-not').value, on_ek: kok.querySelector('#sn-yeni-onek').value } });
          V.dahililer = r.dahililer; soyle(kok, 'dahili', 'iyi', `Dahili ${ext} eklendi.`); kok.querySelector('#sn-yeni-ext')?.focus();
        } catch (err) { soyle(kok, 'dahili', 'kotu', err.message); }
      }
      if (a === 'dahili-sil') {
        const tr = b.closest('tr'), d = V.dahililer.find(x => x.id === tr.dataset.id);
        const m = modal(`Dahili ${d.ext} listeden silinsin mi?`, html`<p>${d.kullanici ? html`${adSoyad(d.kullanici)} artık CRM'den arama başlatamaz. ` : ''}Netgsm'deki dahili silinmez; yalnız CRM'deki eşleştirme kalkar.</p>`,
          { altCubuk: html`<button class="dugme" data-kapat>Vazgeç</button><button class="dugme birincil" data-onay>Dahiliyi sil</button>` });
        m.kok.querySelector('[data-onay]').addEventListener('click', async () => {
          m.kapat();
          try { const r = await api('/santral/dahililer/' + d.id, { method: 'DELETE' }); V.dahililer = r.dahililer; soyle(kok, 'dahili', 'iyi', `Dahili ${d.ext} silindi.`); }
          catch (err) { soyle(kok, 'dahili', 'kotu', err.message); }
        });
      }
    });
    kok.addEventListener('change', async e => {
      const el = e.target.closest('[data-act="dahili-kisi"], [data-act="dahili-not"], [data-act="dahili-onek"]'); if (!el) return;
      const tr = el.closest('tr'), d = V.dahililer.find(x => x.id === tr.dataset.id);
      const govde = el.dataset.act === 'dahili-kisi' ? { user_id: el.value || null } : el.dataset.act === 'dahili-onek' ? { on_ek: el.value } : { not: el.value };
      try {
        const r = await api('/santral/dahililer/' + d.id, { method: 'PATCH', body: govde }); V.dahililer = r.dahililer;
        const kisi = el.dataset.act === 'dahili-kisi' ? aktifKullanicilar().find(u => u.id === el.value) : null;
        soyle(kok, 'dahili', 'iyi', el.dataset.act === 'dahili-onek' ? `Dahili ${d.ext} giden ön eki kaydedildi. Kişi CRM sayfasını yenileyince geçerli olur.` : el.dataset.act === 'dahili-not' ? `Dahili ${d.ext} notu kaydedildi.` : kisi ? `Dahili ${d.ext} artık ${adSoyad(kisi)} üzerinde.` : `Dahili ${d.ext} boşa alındı.`);
      } catch (err) { soyle(kok, 'dahili', 'kotu', err.message); }
    });
  },
};
