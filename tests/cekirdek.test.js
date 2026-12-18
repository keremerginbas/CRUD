const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/cekirdek.js');

test('normalize: Türkçe harfleri sadeleştirir, işaretleri atar', () => {
  assert.equal(C.normalize('  OKUL İSMİ '), 'okulismi');
  assert.equal(C.normalize('Sınav Tarihi:'), 'sinavtarihi');
  assert.equal(C.normalize('B.B. Durumu'), 'bbdurumu');
  assert.equal(C.normalize(null), '');
});

test('tarihCevir: noktalı, eğik çizgili ve tireli gün-ay-yıl', () => {
  assert.equal(C.tarihCevir('05.01.2027'), '2027-01-05');
  assert.equal(C.tarihCevir('5.1.2027'), '2027-01-05');
  assert.equal(C.tarihCevir('05/01/2027'), '2027-01-05');
  assert.equal(C.tarihCevir('05-01-2027'), '2027-01-05');
  assert.equal(C.tarihCevir(' 5.1.27 '), '2027-01-05');
});

test('tarihCevir: ISO, Date ve Excel seri numarası', () => {
  assert.equal(C.tarihCevir('2027-01-05'), '2027-01-05');
  assert.equal(C.tarihCevir(new Date(2027, 0, 5)), '2027-01-05');
  assert.equal(C.tarihCevir(46392), '2027-01-05');
  assert.equal(C.tarihCevir('46392'), '2027-01-05');
});

test('tarihCevir: boş değer boş, çevrilemeyen metin olduğu gibi kalır', () => {
  assert.equal(C.tarihCevir(''), '');
  assert.equal(C.tarihCevir(null), '');
  assert.equal(C.tarihCevir(undefined), '');
  assert.equal(C.tarihCevir('Ocak sonu'), 'Ocak sonu');
  assert.equal(C.tarihCevir('31.02.2027'), '31.02.2027');
  assert.equal(C.tarihCevir(7), '7');
});

test('tarihGoster: ISO tarihi GG.AA.YYYY yapar, diğerini aynen bırakır', () => {
  assert.equal(C.tarihGoster('2027-01-05'), '05.01.2027');
  assert.equal(C.tarihGoster('Ocak sonu'), 'Ocak sonu');
  assert.equal(C.tarihGoster(''), '');
});

test('tabloyuCoz: sütunları başlıktan tanır, fazladan sütunları korur', () => {
  const r = C.tabloyuCoz([
    ['Okul Adı', 'Sınav Tarihi', 'BB Durumu', 'Öğrenci Sayısı'],
    ['Atatürk Ortaokulu', '22.12.2026', 'Tamamlandı', 120],
    ['Cumhuriyet Lisesi', 46392, 'Bekliyor', ''],
  ]);
  assert.deepEqual(r.tanindi, { okul: true, tarih: true, bb: true });
  assert.deepEqual(r.ekSutunlar, ['Öğrenci Sayısı']);
  assert.deepEqual(r.satirlar, [
    { okul: 'Atatürk Ortaokulu', tarih: '2026-12-22', bb: 'Tamamlandı', ekstra: { 'Öğrenci Sayısı': '120' } },
    { okul: 'Cumhuriyet Lisesi', tarih: '2027-01-05', bb: 'Bekliyor', ekstra: { 'Öğrenci Sayısı': '' } },
  ]);
});

test('tabloyuCoz: sütun sırası ve adları farklı olsa da tanır', () => {
  const r = C.tabloyuCoz([
    ['TARİH', 'BB', 'KURUM'],
    ['01.02.2027', 'Var', 'Fatih İlkokulu'],
  ]);
  assert.deepEqual(r.satirlar, [{ okul: 'Fatih İlkokulu', tarih: '2027-02-01', bb: 'Var', ekstra: {} }]);
});

test('tabloyuCoz: başlığın üstündeki unvan ve boş satırları atlar', () => {
  const r = C.tabloyuCoz([
    ['2026-2027 Sınav Programı'],
    [],
    ['Sıra', 'Okul İsmi', 'Tarih', 'Durum'],
    [1, 'Fatih İlkokulu', '01.02.2027', 'Bekliyor'],
    ['', '', '', ''],
    [2, 'Mimar Sinan Lisesi', '02.02.2027', 'Geldi'],
  ]);
  assert.equal(r.satirlar.length, 2);
  assert.equal(r.satirlar[0].okul, 'Fatih İlkokulu');
  assert.equal(r.satirlar[1].bb, 'Geldi');
  assert.deepEqual(r.ekSutunlar, ['Sıra']);
});

test('tabloyuCoz: hiçbir başlık tanınmazsa ilk sütunu okul sayar', () => {
  const r = C.tabloyuCoz([
    ['Ad', 'Not'],
    ['Fatih İlkokulu', 'x'],
  ]);
  assert.deepEqual(r.tanindi, { okul: false, tarih: false, bb: false });
  assert.deepEqual(r.satirlar, [{ okul: 'Fatih İlkokulu', tarih: '', bb: '', ekstra: { Not: 'x' } }]);
});

test('tabloyuCoz: boş tablo boş sonuç verir', () => {
  assert.deepEqual(C.tabloyuCoz([]).satirlar, []);
  assert.deepEqual(C.tabloyuCoz([[], ['', null]]).satirlar, []);
  assert.deepEqual(C.tabloyuCoz([['Okul', 'Tarih']]).satirlar, []);
});

test('tabloyuCoz: adsız ve aynı adlı ek sütunlar birbirini ezmez', () => {
  const r = C.tabloyuCoz([
    ['Okul', 'Not', 'Not', ''],
    ['A Okulu', 'bir', 'iki', 'üç'],
  ]);
  assert.deepEqual(r.ekSutunlar, ['Not', 'Not 2', 'Sütun 4']);
  assert.deepEqual(r.satirlar[0].ekstra, { 'Not': 'bir', 'Not 2': 'iki', 'Sütun 4': 'üç' });
});

const idSayac = () => { let n = 0; return () => 'id' + (++n); };

test('birlestir: yeni satırlara kimlik verip ekler', () => {
  const r = C.birlestir([], [{ okul: 'A', tarih: '2027-01-05', bb: 'x', ekstra: {} }], idSayac());
  assert.equal(r.eklenen, 1);
  assert.equal(r.guncellenen, 0);
  assert.equal(r.satirlar[0].id, 'id1');
});

test('birlestir: aynı okul ve tarih tekrar yüklenince çoğaltmaz, günceller', () => {
  const mevcut = [{ id: 'm1', okul: 'Fatih İlkokulu', tarih: '2027-01-05', bb: 'Bekliyor', ekstra: { Not: 'eski', Salon: '3' } }];
  const r = C.birlestir(mevcut, [
    { okul: ' fatih ilkokulu', tarih: '2027-01-05', bb: 'Tamamlandı', ekstra: { Not: '' } },
    { okul: 'Fatih İlkokulu', tarih: '2027-02-05', bb: '', ekstra: {} },
  ], idSayac());
  assert.equal(r.satirlar.length, 2);
  assert.equal(r.eklenen, 1);
  assert.equal(r.guncellenen, 1);
  assert.deepEqual(r.satirlar[0], { id: 'm1', okul: 'Fatih İlkokulu', tarih: '2027-01-05', bb: 'Tamamlandı', ekstra: { Not: 'eski', Salon: '3' } });
  assert.equal(mevcut[0].bb, 'Bekliyor', 'girdi değişmemeli');
});

test('birlestir: aynı dosyanın içindeki tekrar eden satır da çoğalmaz', () => {
  const s = { okul: 'A', tarih: '2027-01-05', bb: 'x', ekstra: {} };
  const r = C.birlestir([], [s, { ...s }], idSayac());
  assert.equal(r.satirlar.length, 1);
});

test('ozet: sayıları ve yaklaşan sınavları hesaplar', () => {
  const s = (okul, tarih, bb) => ({ id: okul, okul, tarih, bb, ekstra: {} });
  const r = C.ozet([
    s('dün', '2026-12-17', 'Tamamlandı'),
    s('bugün', '2026-12-18', 'Bekliyor'),
    s('altı gün', '2026-12-24', 'bekliyor '),
    s('yedi gün', '2026-12-25', ''),
    s('tarihsiz', '', 'Bekliyor'),
    s('bozuk', 'Ocak sonu', 'Tamamlandı'),
  ], '2026-12-18');
  assert.equal(r.toplam, 6);
  assert.equal(r.yediGun, 2);
  assert.equal(r.gecmis, 1);
  assert.deepEqual(r.yaklasan.map(x => x.okul), ['bugün', 'altı gün', 'yedi gün']);
  assert.deepEqual(r.bbSayilari, [
    { ad: 'Bekliyor', sayi: 3 },
    { ad: 'Tamamlandı', sayi: 2 },
    { ad: 'Belirtilmemiş', sayi: 1 },
  ]);
});

test('ozet: ay ve yıl sınırını doğru geçer, yaklaşanları 8 ile sınırlar', () => {
  const satirlar = [];
  for (let g = 1; g <= 12; g++) satirlar.push({ id: g, okul: 'o' + g, tarih: '2027-01-' + String(g).padStart(2, '0'), bb: '', ekstra: {} });
  const r = C.ozet(satirlar, '2026-12-29');
  assert.equal(r.yediGun, 4);
  assert.equal(r.yaklasan.length, 8);
  assert.equal(C.ozet([], '2026-12-29').toplam, 0);
});

test('durumRengi: aynı durum hep aynı renk, yazım farkı etkilemez', () => {
  const a = C.durumRengi('Bekliyor');
  assert.equal(a, C.durumRengi(' bekliyor'));
  assert.ok(Number.isInteger(a) && a >= 0 && a <= 5);
  assert.ok(C.durumRengi('') >= 0);
});
