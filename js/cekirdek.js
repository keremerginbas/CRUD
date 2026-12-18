/* Dosya Takip Sistemi — arayüzden bağımsız mantık. Node ve tarayıcıda çalışır.
   Esnek model: Excel'deki sütunlar olduğu gibi tutulur; panel için tarih/etiket/durum
   rolleri tahmin edilir, kullanıcı değiştirebilir. */
(function (kok, fabrika) {
  if (typeof module === 'object' && module.exports) module.exports = fabrika();
  else kok.SinavCekirdek = fabrika();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
  var SAYI = /^-?\d+([.,]\d+)?$/;
  var BELIRTILMEMIS = 'Belirtilmemiş';

  function metin(v) { return v === null || v === undefined ? '' : String(v).trim(); }

  function normalize(s) {
    return metin(s).replace(/[İIı]/g, 'i').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  }

  function iki(n) { return (n < 10 ? '0' : '') + n; }

  function isoYap(y, a, g) {
    var d = new Date(Date.UTC(y, a - 1, g));
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== a - 1 || d.getUTCDate() !== g) return '';
    return y + '-' + iki(a) + '-' + iki(g);
  }

  function gunEkle(iso, gun) {
    var m = ISO.exec(iso);
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + gun));
    return d.getUTCFullYear() + '-' + iki(d.getUTCMonth() + 1) + '-' + iki(d.getUTCDate());
  }

  function tarihCevir(v) {
    if (v instanceof Date) return isNaN(v) ? '' : isoYap(v.getFullYear(), v.getMonth() + 1, v.getDate());
    var s = metin(v);
    if (!s) return '';
    var m = ISO.exec(s);
    if (m) return isoYap(+m[1], +m[2], +m[3]) || s;
    m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(s);
    if (m) { var yil = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return isoYap(yil, +m[2], +m[1]) || s; }
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      var seri = Math.floor(Number(s));
      if (seri >= 20000 && seri <= 80000) return gunEkle('1899-12-30', seri);
    }
    return s;
  }

  function tarihMi(v) { return ISO.test(tarihCevir(v)); }

  function tarihGoster(iso) {
    var m = ISO.exec(metin(iso));
    return m ? m[3] + '.' + m[2] + '.' + m[1] : metin(iso);
  }

  function hucre(v) { return v instanceof Date ? tarihGoster(tarihCevir(v)) : metin(v); }

  function satirBosMu(s) {
    for (var i = 0; i < s.length; i++) if (metin(s[i])) return false;
    return true;
  }

  function doluSayi(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) if (metin(s[i])) n++;
    return n;
  }

  function tarihSayisi(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) if (metin(s[i]) && tarihMi(s[i])) n++;
    return n;
  }

  function baslikSec(satirlar) {
    var son = satirlar.length < 15 ? satirlar.length : 15;
    // Başlık: en az iki dolu hücresi olan, içinde tarih bulunmayan ilk satır (başlıklar
    // metindir, tarih taşımaz). Böyle biri yoksa en az iki dolu hücreli ilk satır.
    for (var i = 0; i < son; i++) {
      if (!satirBosMu(satirlar[i]) && doluSayi(satirlar[i]) >= 2 && tarihSayisi(satirlar[i]) === 0) return i;
    }
    for (i = 0; i < son; i++) {
      if (!satirBosMu(satirlar[i]) && doluSayi(satirlar[i]) >= 2) return i;
    }
    for (i = 0; i < satirlar.length; i++) if (!satirBosMu(satirlar[i])) return i;
    return -1;
  }

  function rolleriBul(sutunlar, satirlar) {
    function sutunDegerleri(ad) {
      return satirlar.map(function (s) { return s.hucreler[ad]; }).filter(function (x) { return metin(x); });
    }
    // Tarih: en çok tarih çözülen sütun; eşitlikte başlığında "tarih" geçen, sonra en soldaki.
    var tarih = '', enTarih = 0;
    sutunlar.forEach(function (ad) {
      var degerler = sutunDegerleri(ad);
      var sayi = degerler.filter(tarihMi).length;
      var baslikta = /tarih|date/.test(normalize(ad)) ? 1 : 0;
      if (sayi > 0 && (sayi > enTarih || (sayi === enTarih && baslikta && !/tarih|date/.test(normalize(tarih))))) {
        enTarih = sayi; tarih = ad;
      }
    });
    // Durum: başlığı durum/sonuç/yapıldı/yapılmadı içeren ya da "bb" ile başlayan ilk sütun.
    var durum = '';
    for (var i = 0; i < sutunlar.length; i++) {
      if (sutunlar[i] === tarih) continue;
      var n = normalize(sutunlar[i]);
      if (/durum|status|sonuc|yapildi|yapilmadi/.test(n) || n.indexOf('bb') === 0) { durum = sutunlar[i]; break; }
    }
    // Etiket: tarih ve durum dışında, çoğunlukla sayısal olmayan (ör. "Sıra" değil) ilk dolu sütun.
    var etiket = '';
    for (i = 0; i < sutunlar.length; i++) {
      if (sutunlar[i] === tarih || sutunlar[i] === durum) continue;
      var degerler = sutunDegerleri(sutunlar[i]);
      if (!degerler.length) continue;
      var sayisal = degerler.filter(function (x) { return SAYI.test(metin(x)); }).length;
      if (sayisal <= degerler.length / 2) { etiket = sutunlar[i]; break; }
    }
    if (!etiket) {
      for (i = 0; i < sutunlar.length; i++) {
        if (sutunlar[i] !== tarih && sutunlar[i] !== durum) { etiket = sutunlar[i]; break; }
      }
    }
    return { etiket: etiket, tarih: tarih, durum: durum };
  }

  function tabloyuCoz(matris) {
    var bos = { sutunlar: [], satirlar: [], roller: { etiket: '', tarih: '', durum: '' } };
    var satirlar = (matris || []).map(function (s) { return Array.isArray(s) ? s : []; });
    var baslikNo = baslikSec(satirlar);
    if (baslikNo === -1) return bos;

    var basliklar = satirlar[baslikNo];
    var genislik = basliklar.length;
    for (var i = baslikNo + 1; i < satirlar.length; i++) genislik = Math.max(genislik, satirlar[i].length);

    function sutunBos(c) {
      if (metin(basliklar[c])) return false;
      for (var r = baslikNo + 1; r < satirlar.length; r++) if (metin(satirlar[r][c])) return false;
      return true;
    }

    var kolonlar = [], kullanilan = {};
    for (var c = 0; c < genislik; c++) {
      if (sutunBos(c)) continue;
      var ad = metin(basliklar[c]) || 'Sütun ' + (c + 1);
      var taban = ad, k = 2;
      while (kullanilan[ad]) ad = taban + ' ' + k++;
      kullanilan[ad] = true;
      kolonlar.push({ no: c, ad: ad });
    }

    var sonuc = [];
    for (i = baslikNo + 1; i < satirlar.length; i++) {
      if (satirBosMu(satirlar[i])) continue;
      var h = {};
      kolonlar.forEach(function (kol) { h[kol.ad] = hucre(satirlar[i][kol.no]); });
      sonuc.push({ hucreler: h });
    }

    var sutunAdlari = kolonlar.map(function (x) { return x.ad; });
    return { sutunlar: sutunAdlari, satirlar: sonuc, roller: rolleriBul(sutunAdlari, sonuc) };
  }

  function ozet(satirlar, roller, bugunIso) {
    roller = roller || {};
    var sinir = gunEkle(bugunIso, 6);
    var yediGun = 0, gecmis = 0, yaklasanlar = [], gruplar = {}, sira = [];
    (satirlar || []).forEach(function (s) {
      var h = s.hucreler || {};
      if (roller.durum) {
        var ad = metin(h[roller.durum]) || BELIRTILMEMIS;
        var n = normalize(ad) || ad;
        if (!gruplar[n]) { gruplar[n] = { ad: ad, sayi: 0 }; sira.push(gruplar[n]); }
        gruplar[n].sayi++;
      }
      if (!roller.tarih) return;
      var iso = tarihCevir(h[roller.tarih]);
      if (!ISO.test(iso)) return;
      if (iso < bugunIso) { gecmis++; return; }
      if (iso <= sinir) yediGun++;
      yaklasanlar.push({ s: s, iso: iso });
    });
    yaklasanlar.sort(function (a, b) { return a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0; });
    sira.sort(function (a, b) {
      var ab = a.ad === BELIRTILMEMIS, bb = b.ad === BELIRTILMEMIS;
      if (ab !== bb) return ab ? 1 : -1;
      return b.sayi - a.sayi;
    });
    return {
      toplam: (satirlar || []).length,
      yediGun: yediGun, gecmis: gecmis, bbSayilari: sira,
      yaklasan: yaklasanlar.slice(0, 8).map(function (x) { return x.s; }),
    };
  }

  function durumRengi(ad) {
    var n = normalize(ad), h = 0;
    for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 9973;
    return h % 6;
  }

  function bugun() { return tarihCevir(new Date()); }

  return {
    normalize: normalize, tarihCevir: tarihCevir, tarihGoster: tarihGoster, tarihMi: tarihMi,
    tabloyuCoz: tabloyuCoz, ozet: ozet, durumRengi: durumRengi,
    gunEkle: gunEkle, bugun: bugun, BELIRTILMEMIS: BELIRTILMEMIS,
  };
});
