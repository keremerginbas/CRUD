/* Dosya Takip Sistemi — arayüz akışı (esnek sütun modeli). */
(function () {
  'use strict';
  var C = window.SinavCekirdek, Api = window.SinavApi;
  var $ = function (s) { return document.querySelector(s); };
  var durum = { kullanici: null, satirlar: [], sutunlar: [], roller: { etiket: '', tarih: '', durum: '' } };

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

  /* ---- Görünümler ---- */
  function gorunumGoster(ad) {
    ['panel', 'sinavlar', 'kullanicilar'].forEach(function (g) {
      document.getElementById('gorunum-' + g).hidden = g !== ad;
    });
    $('#kabuk').hidden = ad === 'giris';
    $('#gorunum-giris').hidden = ad !== 'giris';
    document.querySelectorAll('.menu-dugme').forEach(function (b) {
      b.classList.toggle('etkin', b.dataset.git === ad);
    });
  }

  function panelArka(goster) {
    var arka = document.getElementById('panel-arka');
    var vid = document.getElementById('panel-video');
    if (!arka) return;
    arka.hidden = !goster;
    if (!vid) return;
    if (goster) { var o = vid.play(); if (o && o.catch) o.catch(function () {}); }
    else { try { vid.pause(); } catch (e) {} }
  }

  function git(ad) {
    if (ad === 'kullanicilar' && (!durum.kullanici || durum.kullanici.rol !== 'yonetici')) ad = 'panel';
    gorunumGoster(ad);
    panelArka(ad === 'panel');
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
      panelArka(false);
      return;
    }
    await oturumAcildi();
  }

  function basHarfler(ad) {
    var p = String(ad || '').trim().split(/\s+/).filter(Boolean);
    if (!p.length) return '?';
    return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toLocaleUpperCase('tr');
  }

  async function oturumAcildi() {
    $('#hesap-ad').textContent = durum.kullanici.ad;
    $('#hesap-rozet').textContent = basHarfler(durum.kullanici.ad);
    document.querySelectorAll('.yonetici-alani').forEach(function (e) {
      e.hidden = durum.kullanici.rol !== 'yonetici';
    });
    await sinavlariGetir();
    git('panel');
  }

  async function sinavlariGetir() {
    var v = await korumali(function () { return Api.sinavlar(); });
    durum.satirlar = v.satirlar || [];
    durum.sutunlar = v.sutunlar || [];
    durum.roller = v.roller || { etiket: '', tarih: '', durum: '' };
  }

  /* ---- Panel ---- */
  function hd(s, sutun) { return (s.hucreler && s.hucreler[sutun]) || ''; }

  function panelCiz() {
    var o = C.ozet(durum.satirlar, durum.roller, C.bugun());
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
    if (!durum.roller.tarih) yl.appendChild(el('p', { sinif: 'liste-bos', metin: 'Tarih sütunu seçilmedi. Sınavlar sayfasından seçin.' }));
    else if (!o.yaklasan.length) yl.appendChild(el('p', { sinif: 'liste-bos', metin: 'Yaklaşan sınav yok.' }));
    o.yaklasan.forEach(function (s) {
      var ad = durum.roller.etiket ? hd(s, durum.roller.etiket) : '';
      yl.appendChild(el('div', { sinif: 'satir-oge' }, [
        el('span', { sinif: 'satir-ad', metin: ad || '(etiketsiz)' }),
        el('span', { sinif: 'satir-tarih', metin: C.tarihGoster(C.tarihCevir(hd(s, durum.roller.tarih))) }),
      ]));
    });

    var dl = $('#durum-liste');
    dl.textContent = '';
    if (!durum.roller.durum) dl.appendChild(el('p', { sinif: 'liste-bos', metin: 'Durum sütunu seçilmedi. Sınavlar sayfasından seçin.' }));
    else if (!o.bbSayilari.length) dl.appendChild(el('p', { sinif: 'liste-bos', metin: 'Henüz kayıt yok.' }));
    o.bbSayilari.forEach(function (g) {
      dl.appendChild(el('div', { sinif: 'satir-oge' }, [
        el('span', { sinif: 'rozet r' + C.durumRengi(g.ad), metin: g.ad }),
        el('span', { sinif: 'satir-tarih', metin: g.sayi + ' sınav' }),
      ]));
    });
  }

  /* ---- Rol çubuğu ---- */
  function rollerCubuguCiz() {
    $('#roller-cubugu').hidden = !durum.sutunlar.length;
    [['#rol-etiket', 'etiket'], ['#rol-tarih', 'tarih'], ['#rol-durum', 'durum']].forEach(function (p) {
      var sec = $(p[0]);
      sec.textContent = '';
      sec.appendChild(el('option', { value: '', metin: '(yok)' }));
      durum.sutunlar.forEach(function (ad) {
        sec.appendChild(el('option', { value: ad, metin: ad }));
      });
      sec.value = durum.roller[p[1]] || '';
      sec.onchange = function () { rolDegisti(); };
    });
  }

  async function rolDegisti() {
    var yeni = { etiket: $('#rol-etiket').value, tarih: $('#rol-tarih').value, durum: $('#rol-durum').value };
    durum.roller = yeni;
    try { await korumali(function () { return Api.rollerKaydet(yeni); }); }
    catch (e) {}
  }

  /* ---- Tablo ---- */
  function tabloCiz() {
    rollerCubuguCiz();
    var bas = $('#tablo-baslik');
    bas.textContent = '';
    durum.sutunlar.forEach(function (a) { bas.appendChild(el('th', { metin: a })); });
    if (durum.sutunlar.length) bas.appendChild(el('th', {}));

    var arama = C.normalize($('#arama').value);
    var gorunen = durum.satirlar.filter(function (s) {
      if (!arama) return true;
      return C.normalize(durum.sutunlar.map(function (a) { return hd(s, a); }).join(' ')).indexOf(arama) !== -1;
    });

    // Çok büyük veride tarayıcıyı kilitlememek için ekranda gösterilen satırı sınırla.
    var SINIR = 300;
    var govde = $('#tablo-govde');
    govde.textContent = '';
    var parca = document.createDocumentFragment();
    gorunen.slice(0, SINIR).forEach(function (s) { parca.appendChild(satirCiz(s)); });
    govde.appendChild(parca);

    var bilgi = $('#tablo-bilgi');
    if (gorunen.length > SINIR) {
      bilgi.textContent = (arama ? 'Eşleşen ' : 'Toplam ') + gorunen.length.toLocaleString('tr') +
        ' kayıttan ilk ' + SINIR + ' tanesi gösteriliyor. Daraltmak için arama kutusunu kullanın.';
      bilgi.hidden = false;
    } else if (!arama && durum.satirlar.length) {
      bilgi.textContent = 'Toplam ' + durum.satirlar.length.toLocaleString('tr') + ' kayıt.';
      bilgi.hidden = false;
    } else if (arama) {
      bilgi.textContent = gorunen.length.toLocaleString('tr') + ' kayıt bulundu.';
      bilgi.hidden = false;
    } else {
      bilgi.hidden = true;
    }

    var bos = !durum.satirlar.length;
    $('#bos-durum').hidden = !bos;
    $('#tablo').hidden = bos;
  }

  function satirCiz(s) {
    var tr = el('tr', {});
    durum.sutunlar.forEach(function (a) {
      var girdi = el('input', {
        sinif: 'hucre', deger: hd(s, a), 'aria-label': a,
        onchange: function () { hucreDegisti(s, a, girdi); },
      });
      tr.appendChild(el('td', {}, [girdi]));
    });
    tr.appendChild(el('td', { sinif: 'islem' }, [
      el('button', { sinif: 'sil-dugme', metin: 'Sil', onclick: function () { satirSil(s); } }),
    ]));
    return tr;
  }

  async function hucreDegisti(s, sutun, girdi) {
    s.hucreler = s.hucreler || {};
    s.hucreler[sutun] = girdi.value.trim();
    try {
      var v = await korumali(function () { return Api.sinavKaydet([{ id: s.id, hucreler: s.hucreler }]); });
      isleYanit(v);
    } catch (e) {}
  }

  function isleYanit(v) {
    if (v.sutunlar) durum.sutunlar = v.sutunlar;
    if (v.roller) durum.roller = v.roller;
    (v.satirlar || []).forEach(function (yeni) {
      var mevcut = durum.satirlar.filter(function (x) { return x.id === yeni.id; })[0];
      if (mevcut) mevcut.hucreler = yeni.hucreler;
      else durum.satirlar.push(yeni);
    });
  }

  async function satirEkle() {
    if (!durum.sutunlar.length) {
      // Boş sistemde elle başlamak için makul varsayılan sütunlar.
      durum.sutunlar = ['Ad', 'Sınav Tarihi', 'Durum'];
      durum.roller = { etiket: 'Ad', tarih: 'Sınav Tarihi', durum: 'Durum' };
    }
    var hucreler = {};
    durum.sutunlar.forEach(function (a) { hucreler[a] = ''; });
    var v = await korumali(function () { return Api.sinavKaydet([{ hucreler: hucreler }], durum.sutunlar, durum.roller); });
    isleYanit(v);
    tabloCiz();
    var son = $('#tablo-govde').querySelector('tr:last-child input');
    if (son) son.focus();
  }

  async function satirSil(s) {
    if (!confirm('Bu kayıt silinecek. Emin misiniz?')) return;
    await korumali(function () { return Api.sinavSil(s.id); });
    durum.satirlar = durum.satirlar.filter(function (x) { return x.id !== s.id; });
    tabloCiz();
  }

  async function tumunuSil() {
    if (!confirm('Tüm kayıtlar ve sütunlar silinecek. Bu işlem geri alınamaz. Emin misiniz?')) return;
    await korumali(function () { return Api.sinavTemizle(); });
    durum.satirlar = []; durum.sutunlar = []; durum.roller = { etiket: '', tarih: '', durum: '' };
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
    try { kitap = XLSX.read(new Uint8Array(arabellek), { type: 'array', cellDates: true }); }
    catch (e) { throw new Error('Bu dosya bir Excel/CSV dosyası gibi görünmüyor.'); }
    var sayfa = kitap.Sheets[kitap.SheetNames[0]];
    if (!sayfa) throw new Error('Dosyada okunacak sayfa bulunamadı.');
    var matris = XLSX.utils.sheet_to_json(sayfa, { header: 1, raw: true, defval: '' });
    var cozum = C.tabloyuCoz(matris);
    if (!cozum.satirlar.length) throw new Error('Dosyada veri satırı bulunamadı. Başlık satırını kontrol edin.');

    // Sütunları birleştir; roller yoksa dosyadan algılananı kullan.
    var sutunlar = durum.sutunlar.slice();
    cozum.sutunlar.forEach(function (a) { if (sutunlar.indexOf(a) === -1) sutunlar.push(a); });
    var roller = (durum.roller.etiket || durum.roller.tarih || durum.roller.durum) ? durum.roller : cozum.roller;

    // Var olan kayıtlarla etiket+tarih üzerinden eşleştir (rol seçiliyse); eşleşen güncellenir.
    var dizin = {};
    durum.satirlar.forEach(function (s) {
      var an = anahtar(s, roller);
      if (an) dizin[an] = s;
    });
    var gonderilecek = [], eklenen = 0, guncellenen = 0, gorulen = {};
    cozum.satirlar.forEach(function (y) {
      // Güvenilir anahtar yalnızca etiket+tarih dolu olduğunda; aksi halde her satır yenidir
      // (ör. tarih sütunu olmayan isim listesinde aynı isimliler birbirini düşürmesin).
      var an = anahtar(y, roller);
      if (an && gorulen[an]) return;
      if (an) gorulen[an] = true;
      var eski = an && dizin[an];
      if (eski) {
        var h = {};
        Object.keys(eski.hucreler || {}).forEach(function (k) { h[k] = eski.hucreler[k]; });
        Object.keys(y.hucreler).forEach(function (k) { if (y.hucreler[k]) h[k] = y.hucreler[k]; });
        gonderilecek.push({ id: eski.id, hucreler: h });
        guncellenen++;
      } else {
        gonderilecek.push({ hucreler: y.hucreler });
        eklenen++;
      }
    });

    await Api.sinavKaydet(gonderilecek, sutunlar, roller);
    await sinavlariGetir();
    tabloCiz();
    var parcalar = [];
    if (eklenen) parcalar.push(eklenen + ' kayıt eklendi');
    if (guncellenen) parcalar.push(guncellenen + ' kayıt güncellendi');
    bildir((parcalar.join(', ') || 'Dosya alındı') + '.');
  }

  function anahtar(s, roller) {
    if (!roller.etiket || !roller.tarih) return '';
    var e = C.normalize((s.hucreler && s.hucreler[roller.etiket]) || '');
    var t = C.tarihCevir((s.hucreler && s.hucreler[roller.tarih]) || '');
    if (!e || !t) return '';
    return e + '|' + t;
  }

  function exceleIndir() {
    var veri = [durum.sutunlar.slice()].concat(durum.satirlar.map(function (s) {
      return durum.sutunlar.map(function (a) { return hd(s, a); });
    }));
    var sayfa = XLSX.utils.aoa_to_sheet(veri);
    var kitap = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(kitap, sayfa, 'Sınavlar');
    XLSX.writeFile(kitap, 'dosya-takip.xlsx');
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
      var adHucre = el('td', {}, [el('div', { sinif: 'kul-ad' }, [
        el('span', { sinif: 'kul-rozet', metin: basHarfler(k.ad) }),
        el('span', { metin: k.ad }),
      ])]);
      govde.appendChild(el('tr', {}, [
        adHucre,
        el('td', { metin: k.kullaniciAdi }),
        el('td', {}, [el('span', { sinif: 'rol-rozet ' + k.rol, metin: k.rol === 'yonetici' ? 'Yönetici' : 'Kullanıcı' })]),
        islem,
      ]));
    });
  }

  async function sifreSifirla(k) {
    var yeni = prompt('"' + k.ad + '" için yeni şifre (en az 8 karakter):');
    if (yeni === null) return;
    try { await korumali(function () { return Api.kullaniciSifre(k.id, yeni); }); bildir(k.ad + ' için şifre güncellendi.'); } catch (e) {}
  }

  async function kullaniciSil(k) {
    if (!confirm('"' + k.ad + '" kullanıcısı silinecek. Emin misiniz?')) return;
    await korumali(function () { return Api.kullaniciSil(k.id); });
    kullanicilariCiz();
  }

  /* ---- Olaylar ---- */
  function formVeri(form) { var o = {}; new FormData(form).forEach(function (v, k) { o[k] = v; }); return o; }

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
