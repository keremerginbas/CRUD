/* Sınav Takip — arayüzden bağımsız mantık. Hem tarayıcıda hem Node'da çalışır. */
(function (kok, fabrika) {
  if (typeof module === 'object' && module.exports) module.exports = fabrika();
  else kok.SinavCekirdek = fabrika();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
  var BELIRTILMEMIS = 'Belirtilmemiş';

  function metin(v) {
    return v === null || v === undefined ? '' : String(v).trim();
  }

  function normalize(s) {
    return metin(s)
      .replace(/[İIı]/g, 'i')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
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
    if (v instanceof Date) {
      return isNaN(v) ? '' : isoYap(v.getFullYear(), v.getMonth() + 1, v.getDate());
    }
    var s = metin(v);
    if (!s) return '';
    var m = ISO.exec(s);
    if (m) return isoYap(+m[1], +m[2], +m[3]) || s;
    m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(s);
    if (m) {
      var yil = m[3].length === 2 ? 2000 + +m[3] : +m[3];
      return isoYap(yil, +m[2], +m[1]) || s;
    }
    // Excel tarihi sayı olarak saklar: 30.12.1899'dan beri geçen gün sayısı.
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      var seri = Math.floor(Number(s));
      if (seri >= 20000 && seri <= 80000) return gunEkle('1899-12-30', seri);
    }
    return s;
  }

  function tarihGoster(iso) {
    var m = ISO.exec(metin(iso));
    return m ? m[3] + '.' + m[2] + '.' + m[1] : metin(iso);
  }

  function alanBul(baslik) {
    if (typeof baslik !== 'string') return null;
    var n = normalize(baslik);
    if (!n) return null;
    if (n.indexOf('bb') === 0) return 'bb';
    if (/^(okul|kurum|school)/.test(n) || /(okul|kurum|school)$/.test(n)) return 'okul';
    if (n.indexOf('tarih') !== -1 || n.indexOf('date') !== -1) return 'tarih';
    if (n.indexOf('durum') !== -1 || n.indexOf('status') !== -1) return 'bb';
    return null;
  }

  function satirBosMu(satir) {
    for (var i = 0; i < satir.length; i++) if (metin(satir[i])) return false;
    return true;
  }

  function sutunlariEsle(basliklar) {
    var es = { okul: -1, tarih: -1, bb: -1 };
    for (var i = 0; i < basliklar.length; i++) {
      var alan = alanBul(basliklar[i]);
      if (!alan) continue;
      // "BB ..." ile başlayan sütun, yalnızca "durum" geçen sütundan önceliklidir.
      var bbOncelikli = alan === 'bb' && normalize(basliklar[i]).indexOf('bb') === 0 &&
        es.bb !== -1 && normalize(basliklar[es.bb]).indexOf('bb') !== 0;
      if (es[alan] === -1 || bbOncelikli) es[alan] = i;
    }
    return es;
  }

  function puan(es) {
    return (es.okul !== -1) + (es.tarih !== -1) + (es.bb !== -1);
  }

  function hucre(v) {
    return v instanceof Date ? tarihGoster(tarihCevir(v)) : metin(v);
  }

  function tabloyuCoz(matris) {
    var bos = { satirlar: [], ekSutunlar: [], tanindi: { okul: false, tarih: false, bb: false } };
    var satirlar = (matris || []).map(function (s) { return Array.isArray(s) ? s : []; });

    var baslikNo = -1, enIyi = 0, ilkDolu = -1;
    for (var i = 0; i < satirlar.length && i < 15; i++) {
      if (satirBosMu(satirlar[i])) continue;
      if (ilkDolu === -1) ilkDolu = i;
      var p = puan(sutunlariEsle(satirlar[i]));
      if (p > enIyi) { enIyi = p; baslikNo = i; }
    }
    if (ilkDolu === -1) return bos;
    if (baslikNo === -1) baslikNo = ilkDolu;

    var basliklar = satirlar[baslikNo];
    var es = sutunlariEsle(basliklar);
    var tanindi = { okul: es.okul !== -1, tarih: es.tarih !== -1, bb: es.bb !== -1 };
    if (enIyi === 0) es.okul = 0;

    var genislik = basliklar.length;
    for (i = baslikNo + 1; i < satirlar.length; i++) genislik = Math.max(genislik, satirlar[i].length);

    var ekler = [], kullanilan = {};
    for (var c = 0; c < genislik; c++) {
      if (c === es.okul || c === es.tarih || c === es.bb) continue;
      var ad = metin(basliklar[c]) || 'Sütun ' + (c + 1);
      var taban = ad, k = 2;
      while (kullanilan[ad]) ad = taban + ' ' + k++;
      kullanilan[ad] = true;
      ekler.push({ no: c, ad: ad });
    }

    var sonuc = [];
    for (i = baslikNo + 1; i < satirlar.length; i++) {
      var s = satirlar[i];
      if (satirBosMu(s)) continue;
      var kayit = {
        okul: es.okul === -1 ? '' : hucre(s[es.okul]),
        tarih: es.tarih === -1 ? '' : tarihCevir(s[es.tarih]),
        bb: es.bb === -1 ? '' : hucre(s[es.bb]),
        ekstra: {},
      };
      for (var e = 0; e < ekler.length; e++) kayit.ekstra[ekler[e].ad] = hucre(s[ekler[e].no]);
      sonuc.push(kayit);
    }
    // İçinde hiç veri olmayan ek sütunları (boş kenar sütunları) gösterme.
    var dolu = ekler.filter(function (x) {
      return metin(basliklar[x.no]) || sonuc.some(function (r) { return r.ekstra[x.ad]; });
    });
    if (dolu.length !== ekler.length) {
      ekler.forEach(function (x) {
        if (dolu.indexOf(x) === -1) sonuc.forEach(function (r) { delete r.ekstra[x.ad]; });
      });
    }
    return { satirlar: sonuc, ekSutunlar: dolu.map(function (x) { return x.ad; }), tanindi: tanindi };
  }

  function anahtar(satir) {
    var o = normalize(satir.okul);
    return o ? o + '|' + metin(satir.tarih) : '';
  }

  function kopya(satir) {
    var ekstra = {};
    Object.keys(satir.ekstra || {}).forEach(function (k) { ekstra[k] = satir.ekstra[k]; });
    return { id: satir.id, okul: satir.okul, tarih: satir.tarih, bb: satir.bb, ekstra: ekstra };
  }

  function birlestir(mevcut, yeni, idUret) {
    var satirlar = (mevcut || []).map(kopya);
    var dizin = {};
    satirlar.forEach(function (s) { var a = anahtar(s); if (a && !dizin[a]) dizin[a] = s; });
    var eklenen = 0, guncellenenler = [];
    (yeni || []).forEach(function (y) {
      var a = anahtar(y);
      var eski = a && dizin[a];
      if (eski) {
        if (metin(y.bb)) eski.bb = y.bb;
        Object.keys(y.ekstra || {}).forEach(function (k) {
          if (metin(y.ekstra[k])) eski.ekstra[k] = y.ekstra[k];
        });
        if (guncellenenler.indexOf(eski) === -1 && !eski._yeni) guncellenenler.push(eski);
        return;
      }
      var s = kopya(y);
      s.id = idUret();
      Object.defineProperty(s, '_yeni', { value: true, enumerable: false });
      satirlar.push(s);
      if (a) dizin[a] = s;
      eklenen++;
    });
    return { satirlar: satirlar, eklenen: eklenen, guncellenen: guncellenenler.length };
  }

  function ozet(satirlar, bugunIso) {
    var sinir = gunEkle(bugunIso, 6);
    var yediGun = 0, gecmis = 0, yaklasan = [], gruplar = {}, sira = [];
    (satirlar || []).forEach(function (s) {
      var ad = metin(s.bb) || BELIRTILMEMIS;
      var n = normalize(ad) || ad;
      if (!gruplar[n]) { gruplar[n] = { ad: ad, sayi: 0 }; sira.push(gruplar[n]); }
      gruplar[n].sayi++;
      if (!ISO.test(s.tarih)) return;
      if (s.tarih < bugunIso) { gecmis++; return; }
      if (s.tarih <= sinir) yediGun++;
      yaklasan.push(s);
    });
    yaklasan.sort(function (a, b) { return a.tarih < b.tarih ? -1 : a.tarih > b.tarih ? 1 : 0; });
    sira.sort(function (a, b) {
      var ab = a.ad === BELIRTILMEMIS, bb = b.ad === BELIRTILMEMIS;
      if (ab !== bb) return ab ? 1 : -1;
      return b.sayi - a.sayi;
    });
    return {
      toplam: (satirlar || []).length,
      yediGun: yediGun,
      gecmis: gecmis,
      bbSayilari: sira,
      yaklasan: yaklasan.slice(0, 8),
    };
  }

  function durumRengi(ad) {
    var n = normalize(ad), h = 0;
    for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 9973;
    return h % 6;
  }

  function bugun() {
    return tarihCevir(new Date());
  }

  return {
    normalize: normalize, tarihCevir: tarihCevir, tarihGoster: tarihGoster,
    tabloyuCoz: tabloyuCoz, birlestir: birlestir, ozet: ozet, durumRengi: durumRengi,
    gunEkle: gunEkle, bugun: bugun, BELIRTILMEMIS: BELIRTILMEMIS,
  };
});
