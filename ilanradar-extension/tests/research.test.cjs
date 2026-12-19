/* Firma telefonu web araştırması — saf mantık testleri. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../lib/research.js');

test('ayırt edici marka adı ve sorgular', () => {
  assert.deepEqual(R.brandOf('MAKWOOD ORMAN ÜRÜNLERİ LAMİNE AHŞAP SANAYİ VE TİCARET LİMİTED ŞİRKETİ').tokens, ['MAKWOOD']);
  assert.deepEqual(R.brandOf('ÇAMDALI İŞ ELBİSELERİ SANAYİ VE TİCARET LİMİTED ŞİRKETİ').tokens, ['CAMDALI', 'IS', 'ELBISELERI']);
  assert.deepEqual(R.brandOf('Sağlam Metal Sanayi Ve Ticaret Anonim Şirketi').tokens, ['SAGLAM', 'METAL']); // yaygın sözcük tek başına yetmez
  assert.deepEqual(R.brandOf('İKİ YAKA İNŞAAT PLASTİK SAN. VE TİC. LTD. ŞTİ.').tokens, ['IKI', 'YAKA']);
  assert.equal(R.brandOf('Plastik Sanayi Ve Ticaret Limited Şirketi').weak, true); // aranmaz
  assert.deepEqual(R.queriesFor('MAKWOOD ORMAN ÜRÜNLERİ LİMİTED ŞİRKETİ', 'MALATYA'),
    ['"MAKWOOD" Malatya telefon', 'MAKWOOD ORMAN ÜRÜNLERİ Malatya iletişim']);
});

test('firma sitesi: tel bağlantısı ve iletişim sayfası', () => {
  const html = '<html><head><title>Makwood Laminat</title></head><body><a href="/iletisim">İletişim</a><p>Makwood Orman Ürünleri</p><a href="tel:+904223334455">Bizi arayın</a> 0422 333 44 55</body></html>';
  const a = R.analyzePage({url: 'https://www.makwood.com.tr/', html, name: 'MAKWOOD ORMAN ÜRÜNLERİ LİMİTED ŞİRKETİ'});
  assert.equal(a.own, true);
  assert.deepEqual(a.candidates.map(c => [c.phone, c.score, c.kind]), [['0422 333 44 55', 'Yüksek', 'Firma sitesi']]);
  assert.deepEqual(a.contactLinks, ['https://www.makwood.com.tr/iletisim']);
});

test('rehber sayfası: komşu firmanın numarası alınmaz', () => {
  const html = '<div><h3>Akın Plastik Ltd. Şti.</h3> Tel: 0262 111 22 33</div>' +
    '<div><h3>Çamdalı İş Elbiseleri San. Tic. Ltd. Şti.</h3> Adres: Gebze/Kocaeli Tel: 0262 644 55 66</div>' +
    '<div><h3>Delta Ltd Şti</h3> Tel: 0262 999 88 77</div>';
  const a = R.analyzePage({url: 'https://rehber.example.org/kocaeli', html, name: 'ÇAMDALI İŞ ELBİSELERİ SANAYİ VE TİCARET LİMİTED ŞİRKETİ'});
  assert.deepEqual(a.candidates.map(c => c.phone), ['0262 644 55 66']);
});

test('komiser / avukat / mahkeme numaraları ve bilinen ilan numaraları elenir', () => {
  const html = '<p>ÇAMDALI İŞ ELBİSELERİ hakkında geçici mühlet. Konkordato komiseri SMMM Ali Veli Tel: 0532 999 88 77. Davacı vekili Av. Ayşe Kara 0533 111 22 33</p><p>ÇAMDALI İŞ ELBİSELERİ Tel: 0262 644 55 66</p>';
  const name = 'ÇAMDALI İŞ ELBİSELERİ SANAYİ VE TİCARET LİMİTED ŞİRKETİ';
  assert.deepEqual(R.analyzePage({url: 'https://haber.example.net/x', html, name}).candidates.map(c => c.phone), ['0262 644 55 66']);
  assert.deepEqual(R.analyzePage({url: 'https://haber.example.net/x', html, name, exclude: new Set(['0262 644 55 66'])}).candidates, []);
});

test('firma adı geçmeyen sayfadan numara alınmaz', () => {
  const a = R.analyzePage({url: 'https://x.example.com/', html: '<p>Bizi arayın 0212 555 11 22</p>', name: 'OSIMO ENDÜSTRİYEL MUTFAK LİMİTED ŞİRKETİ'});
  assert.deepEqual(a.candidates, []);
});

test('işletme kartı: başlık markayla eşleşmeli', () => {
  const name = 'OSIMO ENDÜSTRİYEL MUTFAK LİMİTED ŞİRKETİ';
  assert.equal(R.analyzePanel({title: 'Osimo Endüstriyel Mutfak', text: 'Telefon: 0332 345 67 89', phones: [], name})[0].phone, '0332 345 67 89');
  assert.deepEqual(R.analyzePanel({title: 'Başka Mutfak', text: 'Telefon: 0332 345 67 89', phones: [], name}), []);
});

test('arama yönlendirmeleri ve atlanan siteler', () => {
  assert.equal(R.decodeBingUrl('https://www.bing.com/ck/a?!&&p=abc&u=a1aHR0cHM6Ly93d3cuZXhhbXBsZS5jb20vaWxldGlzaW0&ntb=1'), 'https://www.example.com/iletisim');
  assert.equal(R.decodeGoogleUrl('https://www.google.com/url?q=https://firma.com.tr/&sa=U'), 'https://firma.com.tr/');
  assert.equal(R.skipUrl('https://www.facebook.com/firma'), true);
  assert.equal(R.skipUrl('https://www.konkordatotakip.com/2026/12/x/'), true);
  assert.equal(R.skipUrl('https://firma.com.tr/katalog.pdf'), true);
  assert.equal(R.skipUrl('https://firma.com.tr/iletisim'), false);
});

test('adaylar birleşir; iki farklı sitede geçen orta güvenli numara yükselir', () => {
  const m = R.mergeCandidates([
    {phone: '0262 644 55 66', score: 'Orta', url: 'https://a.com/x'},
    {phone: '0262 644 55 66', score: 'Orta', url: 'https://b.com/y'},
    {phone: '0216 000 11 22', score: 'Orta', url: 'https://a.com/x'},
  ], 'X LTD');
  assert.equal(m[0].phone, '0262 644 55 66');
  assert.equal(m[0].score, 'Yüksek');
  assert.equal(m[0].sources.length, 2);
  assert.equal(m[1].score, 'Orta');
});
