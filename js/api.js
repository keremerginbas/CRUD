/* Sunucuyla konuşan ince katman. CSRF anahtarını saklar, hataları Türkçe fırlatır. */
window.SinavApi = (function () {
  'use strict';
  var csrf = '';

  function adres(islem) { return 'api.php?islem=' + encodeURIComponent(islem); }

  async function coz(yanit) {
    var veri;
    try { veri = await yanit.json(); } catch (e) { veri = {}; }
    if (veri && veri.csrf) csrf = veri.csrf;
    if (!yanit.ok || (veri && veri.tamam === false)) {
      var hata = new Error((veri && veri.hata) || 'Bağlantı hatası. İnternetinizi ve sunucuyu kontrol edin.');
      hata.kod = yanit.status;
      throw hata;
    }
    return veri;
  }

  async function get(islem) {
    return coz(await fetch(adres(islem), { headers: { Accept: 'application/json' } }));
  }

  async function post(islem, govde) {
    return coz(await fetch(adres(islem), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(govde || {}),
    }));
  }

  return {
    durum: function () { return get('durum'); },
    kurulum: function (g) { return post('kurulum', g); },
    giris: function (g) { return post('giris', g); },
    cikis: function () { return post('cikis'); },
    sifreDegistir: function (g) { return post('sifre-degistir', g); },
    sinavlar: function () { return get('sinavlar'); },
    sinavKaydet: function (satirlar, sutunlar, roller) {
      var g = { satirlar: satirlar };
      if (sutunlar) g.sutunlar = sutunlar;
      if (roller) g.roller = roller;
      return post('sinav-kaydet', g);
    },
    rollerKaydet: function (roller) { return post('roller-kaydet', { roller: roller }); },
    sinavSil: function (id) { return post('sinav-sil', { id: id }); },
    sinavTemizle: function () { return post('sinav-temizle'); },
    kullanicilar: function () { return get('kullanicilar'); },
    kullaniciEkle: function (g) { return post('kullanici-ekle', g); },
    kullaniciSil: function (id) { return post('kullanici-sil', { id: id }); },
    kullaniciSifre: function (id, sifre) { return post('kullanici-sifre', { id: id, sifre: sifre }); },
  };
})();
