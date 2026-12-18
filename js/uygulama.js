/* Dosya Takip Sistemi — arayüz akışı. */
(function () {
  'use strict';
  var C = window.SinavCekirdek, Api = window.SinavApi;
  var $ = function (s) { return document.querySelector(s); };
  var durum = { kullanici: null, satirlar: [], ekSutunlar: [] };

  function el(etiket, ozel, cocuklar) {
    var d = document.createElement(etiket);
    ozel = ozel || {};
    Object.keys(ozel).forEach(function (k) {
      if (k === 'metin') d.textContent = ozel[k];
      else if (k === 'sinif') d.className = ozel[k];
      else if (k.slice(0, 2) === 'on') d.addEventListener(k.slice(2), ozel[k]);
      else if (k === 'deger') d.value = ozel[k];
      else d.setAttribute(k, ozel[k]);
    });
    (cocuklar || []).forEach(function (c) { if (c) d.appendChild(c); });
    return d;
  }

  function yukleniyor(ac) { $('#yukleniyor').hidden = !ac; }

  async function korumali(isf, uyariId) {
    try { yukleniyor(true); return await isf(); }
    catch (e) {
      if (uyariId) { var u = $(uyariId); u.textContent = e.message; u.hidden = false; }
      else bildir(e.message, true);
      throw e;
    } finally { yukleniyor(false); }
  }

  function bildir(mesaj, hataMi) {
    var b = $('#sinav-bildirim');
    b.textContent = mesaj;
    b.className = 'bildirim' + (hataMi ? ' hata' : '');
    b.hidden = false;
    clearTimeout(bildir._z);
    bildir._z = setTimeout(function () { b.hidden = true; }, 6000);
  }

  /* ---- Görünüm değiştirme ---- */
  function gorunumGoster(ad) {
    ['giris', 'panel', 'sinavlar', 'kullanicilar'].forEach(function (g) {
      var e = document.getElementById('gorunum-' + g);
      if (e) e.hidden = g !== ad;
    });
    $('#kabuk').hidden = ad === 'giris';
    $('#gorunum-giris').hidden = ad !== 'giris';
    document.querySelectorAll('.menu-dugme').forEach(function (b) {
      b.classList.toggle('etkin', b.dataset.git === ad);
    });
  }

  function git(ad) {
    if (ad === 'kullanicilar' && (!durum.kullanici || durum.kullanici.rol !== 'yonetici')) ad = 'panel';
    gorunumGoster(ad);
    if (ad === 'panel') panelCiz();
    if (ad === 'sinavlar') tabloCiz();
    if (ad === 'kullanicilar') kullanicilariCiz();
  }

  /* ---- Oturum ---- */
  async function basla() {
    var d = await korumali(function () { return Api.durum(); });
    durum.kullanici = d.kullanici;
    if (!d.kullanici) {
      $('#form-giris').hidden = d.kurulumGerekli;
      $('#form-kurulum').hidden = !d.kurulumGerekli;
      gorunumGoster('giris');
      return;
    }
    await oturumAcildi();
  }

  async function oturumAcildi() {
    $('#hesap-ad').textContent = durum.kullanici.ad;
    document.querySelectorAll('.yonetici-alani').forEach(function (e) {
      e.hidden = durum.kullanici.rol !== 'yonetici';
    });
    var v = await korumali(function () { return Api.sinavlar(); });
    durum.satirlar = v.satirlar;
    durum.ekSutunlar = v.ekSutunlar;
    git('panel');
  }

  /* ---- Panel ---- */
  function panelCiz() {
    var o = C.ozet(durum.satirlar, C.bugun());
    var kutular = $('#ozet-kutular');
    kutular.textContent = '';
    [
      { s: o.toplam, e: 'Toplam Sınav', v: '' },
      { s: o.yediGun, e: 'Önümüzdeki 7 Gün', v: ' vurgu-sari' },
      { s: o.gecmis, e: 'Geçmiş Sınav', v: ' vurgu-kirmizi' },
    ].forEach(function (k) {
      kutular.appendChild(el('div', { sinif: 'kutu' + k.v }, [
        el('div', { sinif: 'kutu-sayi', metin: String(k.s) }),
        el('div', { sinif: 'kutu-etiket', metin: k.e }),
      ]));
    });

    var yl = $('#yaklasan-liste');
    yl.textContent = '';
    if (!o.yaklasan.length) yl.appendChild(el('p', { sinif: 'liste-bos', metin: 'Yaklaşan sınav yok.' }));
    o.yaklasan.forEach(function (s) {
      yl.appendChild(el('div', { sinif: 'satir-oge' }, [
        el('span', { sinif: 'satir-ad', metin: s.okul || '(okul belirtilmemiş)' }),
        el('span', { sinif: 'satir-tarih', metin: C.tarihGoster(s.tarih) }),
      ]));
    });

    var dl = $('#durum-liste');
    dl.textContent = '';
    if (!o.bbSayilari.length) dl.appendChild(el('p', { sinif: 'liste-bos', metin: 'Henüz kayıt yok.' }));
    o.bbSayilari.forEach(function (g) {
      dl.appendChild(el('div', { sinif: 'satir-oge' }, [
        rozet(g.ad),
        el('span', { sinif: 'satir-tarih', metin: g.sayi + ' sınav' }),
      ]));
    });
  }

  function rozet(ad) {
    return el('span', { sinif: 'rozet r' + C.durumRengi(ad), metin: ad || C.BELIRTILMEMIS });
  }

  /* ---- Sınav tablosu ---- */
  function sutunlar() { return ['okul', 'tarih', 'bb'].concat(durum.ekSutunlar); }
  function sutunBaslik(a) { return a === 'okul' ? 'Okul İsmi' : a === 'tarih' ? 'Sınav Tarihi' : a === 'bb' ? 'BB Durumu' : a; }

  function satirDeger(s, a) {
    if (a === 'okul') return s.okul;
    if (a === 'tarih') return C.tarihGoster(s.tarih);
    if (a === 'bb') return s.bb;
    return (s.ekstra && s.ekstra[a]) || '';
  }

  function tabloCiz() {
    var bas = $('#tablo-baslik');
    bas.textContent = '';
    sutunlar().forEach(function (a) { bas.appendChild(el('th', { metin: sutunBaslik(a) })); });
    bas.appendChild(el('th', {}));

    var arama = C.normalize($('#arama').value);
    var gorunen = durum.satirlar.filter(function (s) {
      if (!arama) return true;
      return C.normalize(sutunlar().map(function (a) { return satirDeger(s, a); }).join(' ')).indexOf(arama) !== -1;
    });

    var govde = $('#tablo-govde');
    govde.textContent = '';
    gorunen.forEach(function (s) { govde.appendChild(satirCiz(s)); });

    var bos = !durum.satirlar.length;
    $('#bos-durum').hidden = !bos;
    $('#tablo').hidden = bos;
  }

  function satirCiz(s) {
    var tr = el('tr', {});
    sutunlar().forEach(function (a) {
      var girdi = el('input', {
        sinif: 'hucre', deger: satirDeger(s, a),
        'aria-label': sutunBaslik(a),
        onchange: function () { hucreDegisti(s, a, girdi); },
      });
      tr.appendChild(el('td', {}, [girdi]));
    });
    tr.appendChild(el('td', { sinif: 'islem' }, [
      el('button', { sinif: 'sil-dugme', metin: 'Sil', onclick: function () { satirSil(s); } }),
    ]));
    return tr;
  }

  async function hucreDegisti(s, alan, girdi) {
    if (alan === 'okul') s.okul = girdi.value.trim();
    else if (alan === 'tarih') { s.tarih = C.tarihCevir(girdi.value); girdi.value = C.tarihGoster(s.tarih); }
    else if (alan === 'bb') s.bb = girdi.value.trim();
    else { s.ekstra = s.ekstra || {}; s.ekstra[alan] = girdi.value.trim(); }
    try {
      var v = await korumali(function () { return Api.sinavKaydet([disSatir(s)], durum.ekSutunlar); });
      birlestirYanit(v);
    } catch (e) { /* bildir zaten gösterdi */ }
  }

  function disSatir(s) {
    return { id: s.id, okul: s.okul || '', tarih: s.tarih || '', bb: s.bb || '', ekstra: s.ekstra || {} };
  }

  // Sunucudan dönen kayıtlı satırları yerel listeye işler.
  function birlestirYanit(v) {
    if (v.ekSutunlar) durum.ekSutunlar = v.ekSutunlar;
    (v.satirlar || []).forEach(function (yeni) {
      var mevcut = durum.satirlar.filter(function (x) { return x.id === yeni.id; })[0];
      if (mevcut) { mevcut.okul = yeni.okul; mevcut.tarih = yeni.tarih; mevcut.bb = yeni.bb; mevcut.ekstra = yeni.ekstra; }
      else durum.satirlar.push(yeni);
    });
  }

  async function satirEkle() {
    var v = await korumali(function () { return Api.sinavKaydet([{ okul: '', tarih: '', bb: '', ekstra: {} }], durum.ekSutunlar); });
    birlestirYanit(v);
    tabloCiz();
    var sonGirdi = $('#tablo-govde').querySelector('tr:last-child input');
    if (sonGirdi) sonGirdi.focus();
  }

  async function satirSil(s) {
    if (!confirm('Bu sınav kaydı silinecek. Emin misiniz?')) return;
    await korumali(function () { return Api.sinavSil(s.id); });
    durum.satirlar = durum.satirlar.filter(function (x) { return x.id !== s.id; });
    tabloCiz();
  }

  async function tumunuSil() {
    if (!confirm('Tüm sınav kayıtları silinecek. Bu işlem geri alınamaz. Emin misiniz?')) return;
    await korumali(function () { return Api.sinavTemizle(); });
    durum.satirlar = []; durum.ekSutunlar = [];
    tabloCiz();
    bildir('Tüm kayıtlar silindi.');
  }

  /* ---- Excel ---- */
  function dosyaSec(olay) {
    var dosya = olay.target.files[0];
    olay.target.value = '';
    if (!dosya) return;
    var okuyucu = new FileReader();
    okuyucu.onload = function (e) { korumali(function () { return exceliIsle(e.target.result); }).catch(function () {}); };
    okuyucu.onerror = function () { bildir('Dosya okunamadı.', true); };
    okuyucu.readAsArrayBuffer(dosya);
  }

  async function exceliIsle(arabellek) {
    var kitap;
    try {
      kitap = XLSX.read(new Uint8Array(arabellek), { type: 'array', cellDates: true });
    } catch (e) { throw new Error('Bu dosya bir Excel/CSV dosyası gibi görünmüyor.'); }
    var sayfa = kitap.Sheets[kitap.SheetNames[0]];
    if (!sayfa) throw new Error('Dosyada okunacak sayfa bulunamadı.');
    var matris = XLSX.utils.sheet_to_json(sayfa, { header: 1, raw: true, defval: '' });
    var cozum = C.tabloyuCoz(matris);
    if (!cozum.satirlar.length) throw new Error('Dosyada veri satırı bulunamadı. Başlık satırını ve okul sütununu kontrol edin.');

    // Mevcut kayıtlarla okul+tarih üzerinden eşleştir: eşleşen güncellenir, kalanı eklenir.
    var dizin = {};
    durum.satirlar.forEach(function (s) {
      var an = C.normalize(s.okul); if (an) dizin[an + '|' + s.tarih] = s;
    });
    var gonderilecek = [], eklenen = 0, guncellenen = 0, gorulen = {};
    cozum.satirlar.forEach(function (y) {
      var an = C.normalize(y.okul);
      var anahtar = an ? an + '|' + y.tarih : '';
      if (anahtar && gorulen[anahtar]) return; // aynı dosyadaki tekrarları atla
      if (anahtar) gorulen[anahtar] = true;
      var eski = anahtar && dizin[anahtar];
      if (eski) {
        var ekstra = {}; Object.keys(eski.ekstra || {}).forEach(function (k) { ekstra[k] = eski.ekstra[k]; });
        Object.keys(y.ekstra).forEach(function (k) { if (y.ekstra[k]) ekstra[k] = y.ekstra[k]; });
        gonderilecek.push({ id: eski.id, okul: eski.okul, tarih: eski.tarih, bb: y.bb || eski.bb, ekstra: ekstra });
        guncellenen++;
      } else {
        gonderilecek.push({ okul: y.okul, tarih: y.tarih, bb: y.bb, ekstra: y.ekstra });
        eklenen++;
      }
    });

    var tumSutunlar = durum.ekSutunlar.slice();
    cozum.ekSutunlar.forEach(function (a) { if (tumSutunlar.indexOf(a) === -1) tumSutunlar.push(a); });

    var v = await Api.sinavKaydet(gonderilecek, tumSutunlar);
    birlestirYanit(v);
    // Güncellenen kayıtların en güncel hali için listeyi tazele.
    var tam = await Api.sinavlar();
    durum.satirlar = tam.satirlar; durum.ekSutunlar = tam.ekSutunlar;
    tabloCiz();
    var parcalar = [];
    if (eklenen) parcalar.push(eklenen + ' sınav eklendi');
    if (guncellenen) parcalar.push(guncellenen + ' sınav güncellendi');
    bildir(parcalar.join(', ') + '.');
  }

  function exceleIndir() {
    var basliklar = sutunlar().map(sutunBaslik);
    var veri = [basliklar].concat(durum.satirlar.map(function (s) {
      return sutunlar().map(function (a) { return satirDeger(s, a); });
    }));
    var sayfa = XLSX.utils.aoa_to_sheet(veri);
    var kitap = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(kitap, sayfa, 'Sınavlar');
    XLSX.writeFile(kitap, 'sinavlar.xlsx');
  }

  /* ---- Kullanıcılar ---- */
  async function kullanicilariCiz() {
    var v = await korumali(function () { return Api.kullanicilar(); });
    var govde = $('#kullanici-govde');
    govde.textContent = '';
    v.kullanicilar.forEach(function (k) {
      var benMi = durum.kullanici && k.id === durum.kullanici.id;
      var islem = el('td', {});
      islem.appendChild(el('button', { sinif: 'kucuk-dugme', metin: 'Şifre sıfırla', onclick: function () { sifreSifirla(k); } }));
      if (!benMi) islem.appendChild(el('button', { sinif: 'kucuk-dugme', metin: 'Sil', onclick: function () { kullaniciSil(k); } }));
      govde.appendChild(el('tr', {}, [
        el('td', { metin: k.ad }),
        el('td', { metin: k.kullaniciAdi }),
        el('td', { metin: k.rol === 'yonetici' ? 'Yönetici' : 'Kullanıcı' }),
        islem,
      ]));
    });
  }

  async function sifreSifirla(k) {
    var yeni = prompt('"' + k.ad + '" için yeni şifre (en az 8 karakter):');
    if (yeni === null) return;
    try { await korumali(function () { return Api.kullaniciSifre(k.id, yeni); }); bildir(k.ad + ' için şifre güncellendi.'); }
    catch (e) {}
  }

  async function kullaniciSil(k) {
    if (!confirm('"' + k.ad + '" kullanıcısı silinecek. Emin misiniz?')) return;
    await korumali(function () { return Api.kullaniciSil(k.id); });
    kullanicilariCiz();
  }

  /* ---- Olaylar ---- */
  function formVeri(form) {
    var o = {}; new FormData(form).forEach(function (v, k) { o[k] = v; }); return o;
  }

  function olaylariBagla() {
    $('#form-kurulum').addEventListener('submit', function (e) {
      e.preventDefault();
      korumali(function () { return Api.kurulum(formVeri(e.target)); }, '#kurulum-uyari')
        .then(function (d) { durum.kullanici = d.kullanici; oturumAcildi(); }).catch(function () {});
    });
    $('#form-giris').addEventListener('submit', function (e) {
      e.preventDefault();
      korumali(function () { return Api.giris(formVeri(e.target)); }, '#giris-uyari')
        .then(function (d) { durum.kullanici = d.kullanici; e.target.reset(); oturumAcildi(); }).catch(function () {});
    });
    $('#dugme-cikis').addEventListener('click', function () {
      korumali(function () { return Api.cikis(); }).then(function () { durum.kullanici = null; basla(); });
    });
    document.querySelectorAll('.menu-dugme').forEach(function (b) {
      b.addEventListener('click', function () { git(b.dataset.git); });
    });
    $('#dosya-girisi').addEventListener('change', dosyaSec);
    $('#dugme-satir-ekle').addEventListener('click', function () { satirEkle().catch(function () {}); });
    $('#dugme-indir').addEventListener('click', exceleIndir);
    $('#dugme-temizle').addEventListener('click', function () { tumunuSil().catch(function () {}); });
    $('#arama').addEventListener('input', tabloCiz);
    $('#form-kullanici-ekle').addEventListener('submit', function (e) {
      e.preventDefault();
      korumali(function () { return Api.kullaniciEkle(formVeri(e.target)); }, '#kullanici-uyari')
        .then(function () { e.target.reset(); $('#kullanici-uyari').hidden = true; kullanicilariCiz(); bildir('Kullanıcı eklendi.'); })
        .catch(function () {});
    });
  }

  olaylariBagla();
  basla().catch(function () {});
})();
