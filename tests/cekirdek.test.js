const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/cekirdek.js');

test('normalize: Türkçe harfleri sadeleştirir, işaretleri atar', () => {
  assert.equal(C.normalize('  İHTİSAS '), 'ihtisas');
  assert.equal(C.normalize('Sınav Tarihi:'), 'sinavtarihi');
  assert.equal(C.normalize('Yapıldı/Yapılmadı'), 'yapildiyapilmadi');
  assert.equal(C.normalize(null), '');
});

test('tarihCevir: noktalı, eğik, tireli g.a.yyyy ve iki haneli yıl', () => {
  assert.equal(C.tarihCevir('14.01.2027'), '2027-01-14');
  assert.equal(C.tarihCevir('5.1.2027'), '2027-01-05');
  assert.equal(C.tarihCevir('05/01/2027'), '2027-01-05');
  assert.equal(C.tarihCevir('05-01-2027'), '2027-01-05');
  assert.equal(C.tarihCevir(' 5.1.27 '), '2027-01-05');
});

test('tarihCevir: ISO, Date ve Excel seri numarası', () => {
  assert.equal(C.tarihCevir('2027-01-14'), '2027-01-14');
  assert.equal(C.tarihCevir(new Date(2027, 0, 14)), '2027-01-14');
  assert.equal(C.tarihCevir(46392), '2027-01-05');
});

test('tarihCevir: boş boş, çevrilemeyen metin olduğu gibi (tarih aralığı dahil)', () => {
  assert.equal(C.tarihCevir(''), '');
  assert.equal(C.tarihCevir(null), '');
  assert.equal(C.tarihCevir('21.Eyl.2026-20.Oca.2027'), '21.Eyl.2026-20.Oca.2027');
  assert.equal(C.tarihCevir('31.02.2027'), '31.02.2027');
});

test('tarihGoster: ISO -> GG.AA.YYYY, diğeri aynen', () => {
  assert.equal(C.tarihGoster('2027-01-14'), '14.01.2027');
  assert.equal(C.tarihGoster('21.Eyl.2026-20.Oca.2027'), '21.Eyl.2026-20.Oca.2027');
  assert.equal(C.tarihGoster(''), '');
});

test('tabloyuCoz: gerçek İKMAL STE dosyasını çözer', () => {
  const r = C.tabloyuCoz([
    ['İKMAL STE'],
    ['Sıra', 'İhtisas', 'Başlama-Bitiş', 'Hazırbulunuşluk', 'Yapıldı/Yapılmadı', 'Ara sınav', 'Yapıldı/Yapılmadı2', 'Sınav tarihi'],
    [1, 'Personel', '21.Eyl.2026-20.Oca.2027', 'X', '', 'X', '', '14.01.2027'],
    [2, 'İkmal', '21.Eyl.2026-20.Oca.2027', 'X', '', 'X', '', new Date(2027, 0, 14)],
  ]);
  assert.deepEqual(r.sutunlar, ['Sıra', 'İhtisas', 'Başlama-Bitiş', 'Hazırbulunuşluk', 'Yapıldı/Yapılmadı', 'Ara sınav', 'Yapıldı/Yapılmadı2', 'Sınav tarihi']);
  assert.equal(r.satirlar.length, 2);
  assert.deepEqual(r.satirlar[0].hucreler, {
    'Sıra': '1', 'İhtisas': 'Personel', 'Başlama-Bitiş': '21.Eyl.2026-20.Oca.2027',
    'Hazırbulunuşluk': 'X', 'Yapıldı/Yapılmadı': '', 'Ara sınav': 'X', 'Yapıldı/Yapılmadı2': '', 'Sınav tarihi': '14.01.2027',
  });
  assert.equal(r.satirlar[1].hucreler['Sınav tarihi'], '14.01.2027', 'Excel tarihi GG.AA.YYYY olmalı');
  assert.equal(r.roller.tarih, 'Sınav tarihi');
  assert.equal(r.roller.etiket, 'İhtisas');
  assert.equal(r.roller.durum, 'Yapıldı/Yapılmadı');
});

test('tabloyuCoz: klasik okul/tarih/durum düzenini de çözer', () => {
  const r = C.tabloyuCoz([
    ['Okul Adı', 'Sınav Tarihi', 'Durum', 'Öğrenci Sayısı'],
    ['Atatürk Ortaokulu', '22.12.2026', 'Tamamlandı', 120],
    ['Cumhuriyet Lisesi', '05.01.2027', 'Bekliyor', ''],
  ]);
  assert.deepEqual(r.sutunlar, ['Okul Adı', 'Sınav Tarihi', 'Durum', 'Öğrenci Sayısı']);
  assert.equal(r.roller.tarih, 'Sınav Tarihi');
  assert.equal(r.roller.etiket, 'Okul Adı');
  assert.equal(r.roller.durum, 'Durum');
  assert.equal(r.satirlar[0].hucreler['Öğrenci Sayısı'], '120');
});

test('tabloyuCoz: boş ve adsız sütunları adlandırır, boş kenarı atar', () => {
  const r = C.tabloyuCoz([
    ['Ad', '', 'Ad', ''],
    ['A Okulu', 'bir', 'iki', ''],
  ]);
  assert.deepEqual(r.sutunlar, ['Ad', 'Sütun 2', 'Ad 2']);
  assert.deepEqual(r.satirlar[0].hucreler, { 'Ad': 'A Okulu', 'Sütun 2': 'bir', 'Ad 2': 'iki' });
});

test('tabloyuCoz: tamamen boş satırları atlar, boş tablo boş sonuç', () => {
  const r = C.tabloyuCoz([
    ['Okul', 'Sınav Tarihi'],
    ['A', '01.02.2027'],
    ['', ''],
    ['B', '02.02.2027'],
  ]);
  assert.equal(r.satirlar.length, 2);
  assert.deepEqual(C.tabloyuCoz([]).satirlar, []);
  assert.deepEqual(C.tabloyuCoz([['Okul', 'Tarih']]).satirlar, []);
});

test('tabloyuCoz: tarih sütunu yoksa rol boş kalır, sütunlar yine durur', () => {
  const r = C.tabloyuCoz([
    ['Birim', 'Açıklama'],
    ['A', 'x'],
  ]);
  assert.equal(r.roller.tarih, '');
  assert.equal(r.roller.etiket, 'Birim');
  assert.deepEqual(r.sutunlar, ['Birim', 'Açıklama']);
});

test('ozet: seçili rollere göre sayar ve yaklaşanları sıralar', () => {
  const s = (ihtisas, tarih, durum) => ({ id: ihtisas, hucreler: { 'İhtisas': ihtisas, 'Sınav tarihi': tarih, 'Durum': durum } });
  const roller = { etiket: 'İhtisas', tarih: 'Sınav tarihi', durum: 'Durum' };
  const r = C.ozet([
    s('dün', '17.12.2026', 'Tamamlandı'),
    s('bugün', '18.12.2026', 'Bekliyor'),
    s('altı gün', '24.12.2026', 'bekliyor '),
    s('yedi gün', '25.12.2026', ''),
    s('tarihsiz', '', 'Bekliyor'),
    s('aralık', '21.Eyl.2026-20.Oca.2027', 'Tamamlandı'),
  ], roller, '2026-12-18');
  assert.equal(r.toplam, 6);
  assert.equal(r.yediGun, 2);
  assert.equal(r.gecmis, 1);
  assert.deepEqual(r.yaklasan.map(x => x.hucreler['İhtisas']), ['bugün', 'altı gün', 'yedi gün']);
  assert.deepEqual(r.bbSayilari, [
    { ad: 'Bekliyor', sayi: 3 },
    { ad: 'Tamamlandı', sayi: 2 },
    { ad: 'Belirtilmemiş', sayi: 1 },
  ]);
});

test('ozet: tarih ya da durum rolü boşsa ilgili sayılar sıfır/boş', () => {
  const satir = [{ id: 1, hucreler: { 'Birim': 'A' } }, { id: 2, hucreler: { 'Birim': 'B' } }];
  const r = C.ozet(satir, { etiket: 'Birim', tarih: '', durum: '' }, '2026-12-18');
  assert.equal(r.toplam, 2);
  assert.equal(r.yediGun, 0);
  assert.equal(r.gecmis, 0);
  assert.deepEqual(r.yaklasan, []);
  assert.deepEqual(r.bbSayilari, []);
});

test('ozet: yaklaşanları 8 ile sınırlar, ay/yıl sınırını geçer', () => {
  const satirlar = [];
  for (let g = 1; g <= 12; g++) satirlar.push({ id: g, hucreler: { T: '2027-01-' + String(g).padStart(2, '0') } });
  const r = C.ozet(satirlar, { etiket: '', tarih: 'T', durum: '' }, '2026-12-29');
  assert.equal(r.yediGun, 4);
  assert.equal(r.yaklasan.length, 8);
});

test('durumRengi: aynı durum hep aynı renk, yazım farkı etkilemez', () => {
  assert.equal(C.durumRengi('Bekliyor'), C.durumRengi(' bekliyor'));
  const a = C.durumRengi('Tamamlandı');
  assert.ok(Number.isInteger(a) && a >= 0 && a <= 5);
});

test('etiket sütunu: baştaki sayısal "Sıra" sütununu etiket seçmez', () => {
  const r = C.tabloyuCoz([
    ['Sıra', 'İhtisas', 'Sınav tarihi'],
    [1, 'Personel', '14.01.2027'],
    [2, 'İkmal', '14.01.2027'],
  ]);
  assert.equal(r.roller.etiket, 'İhtisas');
});
