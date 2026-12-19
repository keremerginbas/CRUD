/* Ayrıştırıcı testleri — gerçek ilan.gov.tr ve konkordatotakip.com örnekleriyle (Aralık 2026). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const P = require('../lib/parse.js');

const fx = name => require(path.join(__dirname, 'fixtures', name));
const ig = fx('ilangov.json');
const igById = id => ig.find(x => x.detail.id === id);
const cats = fx('kt_categories.json');
const catInfo = {
  cats: Object.fromEntries(cats.map(c => [c.id, c])),
  ilRootId: cats.find(c => c.slug === 'il').id,
  typeRootId: cats.find(c => c.slug === 'konkordato-turu').id,
};
const ktPosts = fx('kt_posts.json');
const ktBySlug = s => P.parseKonkordatoPost(ktPosts.find(p => p.link.includes(s)), catInfo);

test('telefon: biçimler ve normalleştirme', () => {
  const t = 'Tel: 0532 430 06 51, (0342) 290-35-85 / +90 533 348 47 63 ve 0 216 555 12 34';
  assert.deepEqual(P.extractPhones(t).map(p => p.phone), ['0532 430 06 51', '0342 290 35 85', '0533 348 47 63', '0216 555 12 34']);
});

test('telefon: vergi no, TC kimlik, Mersis ve IBAN telefon sayılmaz', () => {
  const t = 'Vergi No: 3240462365, Mersis No: 0324046236500016, TCKN 12345678901, Şirketi(3300301338 vkn), IBAN TR12 0006 4000 0011 2345 6789 01, 444 1 444';
  assert.deepEqual(P.extractPhones(t), []);
});

test('telefon: rol ve bağlam (komiser)', () => {
  const t = 'KONKORDATO KOMİSERLERİ BİLGİLERİ: Hukukçu BURAK HUYSAL (Telefon No : 0532 545 46 29)';
  const [p] = P.extractPhones(t);
  assert.equal(p.phone, '0532 545 46 29');
  assert.equal(p.role, 'Komiser');
  assert.match(p.context, /BURAK HUYSAL/);
});

test('firma adı: büyük/küçük harf, iyelik eki, bitişik yazımlar', () => {
  assert.deepEqual(P.extractCompanies('Davacı Gapsan Tekstil Sanayi Ve Ticaret Anonim Şirketinin (3890003927) hakkında'),
    ['Gapsan Tekstil Sanayi Ve Ticaret Anonim Şirketi']);
  assert.deepEqual(P.extractCompanies('8080738801 vergi numaralı,WENTA MÜHENDİSLİK VE DIŞ TİCARET ANONİM ŞİRKETİ, 66334106368'),
    ['WENTA MÜHENDİSLİK VE DIŞ TİCARET ANONİM ŞİRKETİ']);
  assert.deepEqual(P.extractCompanies('2-BULUNG LOJİSTİK ANONİM ŞİRKETİ (Ticaret Sicil No: 857992-0)'), ['BULUNG LOJİSTİK ANONİM ŞİRKETİ']);
  assert.deepEqual(P.extractCompanies('Davacılar: -ÖZBEYEN GIDA SANAYİ VE TİCARET LİMİTED ŞİRKETİ,-HURİYE ÖZBEYEN'),
    ['ÖZBEYEN GIDA SANAYİ VE TİCARET LİMİTED ŞİRKETİ']);
  assert.deepEqual(P.extractCompanies('Davacılar/borçlular SALİHOĞULLARI GIDA TİCARET VE SANAYİ LİMİTED ŞİRKETİ ve LÜTFİ FANİ'),
    ['SALİHOĞULLARI GIDA TİCARET VE SANAYİ LİMİTED ŞİRKETİ']);
  assert.deepEqual(P.extractCompanies('3950776878 Vergi Numaralı Giga Tekstil Sanayi Ve Dış Ticaret Limited Şirketi, İsmail AKAY'),
    ['Giga Tekstil Sanayi Ve Dış Ticaret Limited Şirketi']);
});

test('firma adı: kısaltmalı ve tam yazım tek firmada birleşir', () => {
  const out = P.extractCompanies('ÖZELCAN BABYMALL MAĞAZICILIK DAĞITIM TİCARET VE SANAYİ A.Ş.\nÖZELCAN BABYMALL MAĞAZACILIK DAĞITIM TİCARET VE SANAYİ ANONİM ŞİRKETİ');
  assert.equal(out.length, 1);
  assert.match(out[0], /ANONİM ŞİRKETİ$/);
});

test('ilan.gov.tr: firma, il/ilçe, tarih ve komiser telefonları', () => {
  const x = igById('2330101');
  const r = P.parseIlanGov(x.detail, x.list);
  assert.equal(r.company, 'AKASLAN TAAHHÜT İNŞAAT OTOMOTİV SANAYİ VE TİCARET LİMİTED ŞİRKETİ');
  assert.equal(r.kind, 'Firma');
  assert.equal(r.province, 'GAZİANTEP');
  assert.equal(r.district, 'Şehitkamil');
  assert.equal(r.date, '2026-12-18'); // 2026-12-17T21:00Z = 18.12.2026 Türkiye saati
  assert.deepEqual(r.phones.map(p => [p.phone, p.role]), [['0342 290 35 85', 'Komiser'], ['0533 348 47 63', 'Komiser']]);
  assert.deepEqual(r.emails, ['ism.tekbas@gmail.com']);
  assert.equal(r.url, 'https://www.ilan.gov.tr' + x.detail.urlStr);
});

test('ilan.gov.tr: örneklerin hepsinde ad ve il bulunur', () => {
  const expected = {
    '2330009': 'Salıhoğulları Gıda İnşaat Nakliye Sanayi ve Ticaret Limited Şirketi',
    '2329899': 'BURSA KNITTED FABRIC TEKSTİL SANAYİ VE TİCARET LİMİTED ŞİRKETİ',
    '2328785': 'WENTA ISI TEKNOLOJİLERİ ANONİM ŞİRKETİ',
    '2326174': 'Gapsan Tekstil Sanayi Ve Ticaret Anonim Şirketi',
    '2325537': 'SALİHOĞULLARI GIDA PAZARLAMA İNŞAAT TURİZM TAAHHÜT TİCARET VE SANAYİ LİMİTED ŞİRKETİ',
    '2326629': 'URANTAS-URANLAR TURIZM INSAAT TAAHHÜT SANAYI VE TICARET ANONIM SIRKETI',
    '2329601': 'Erhan Kurt',
  };
  for (const x of ig) {
    const r = P.parseIlanGov(x.detail, x.list);
    assert.ok(r.company, `${x.detail.id} firma adı boş`);
    assert.ok(r.province, `${x.detail.id} il boş`);
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    if (expected[x.detail.id]) assert.equal(r.company, expected[x.detail.id], x.detail.id);
  }
  const multi = P.parseIlanGov(igById('2325189').detail, igById('2325189').list);
  assert.equal(multi.companies.length, 5);
  assert.equal(P.parseIlanGov(igById('2325537').detail).companies.length, 1);
  assert.equal(P.parseIlanGov(igById('2329601').detail).kind, 'Şahıs');
});

test('konkordatotakip: etiketli alanlar, ilçe/il kayıt yerinden', () => {
  const r = ktBySlug('basmakci-gokturkler');
  assert.equal(r.company, 'BAŞMAKÇI GÖKTÜRKLER TARIM ÜRÜNLERİ LİMİTED ŞİRKETİ');
  assert.equal(r.kind, 'Firma');
  assert.equal(r.province, 'AFYONKARAHİSAR');
  assert.equal(r.district, 'DİNAR');
  assert.equal(r.date, '2026-12-18');
  assert.deepEqual(r.taxIds, ['1480672138']);
  assert.ok(r.isNotice);
});

test('konkordatotakip: şahıs kaydı, ilçe mahkemeden', () => {
  const r = ktBySlug('arif-fikret-ulu');
  assert.equal(r.kind, 'Şahıs');
  assert.equal(r.province, 'AFYONKARAHİSAR');
  assert.equal(r.district, 'DAZKIRI');
});

test('konkordatotakip: komiser telefonları ve İstanbul', () => {
  const r = ktBySlug('metro-trafik');
  assert.equal(r.province, 'İSTANBUL');
  assert.ok(r.phones.length >= 3);
  assert.ok(r.phones.every(p => p.role === 'Komiser'));
  assert.ok(r.phones.some(p => p.phone === '0532 254 69 18' && /HAKAN TAŞTAN/.test(p.context)));
  const g = ktBySlug('gumus-ekomar');
  assert.ok(!g.phones.some(p => p.phone.startsWith('0330')), 'vergi numarası telefon sanıldı');
});

test('kayıt yeri çözümleme', () => {
  assert.deepEqual(P.parseRegistryPlace('3027 / DİNAR / AFYONKARAHİSAR'), {province: 'AFYONKARAHİSAR', district: 'DİNAR'});
  assert.deepEqual(P.parseRegistryPlace('17071 / GEBZE'), {province: 'KOCAELİ', district: 'GEBZE'});
  assert.deepEqual(P.parseRegistryPlace('ESPİYE-676 / GİRESUN'), {province: 'GİRESUN', district: 'ESPİYE'});
  assert.deepEqual(P.parseRegistryPlace('1134 / BOLVADİN / AFYON'), {province: 'AFYONKARAHİSAR', district: 'BOLVADİN'});
  assert.deepEqual(P.parseRegistryPlace('BİREYSEL'), {province: '', district: ''});
});

test('bağlantı sınıflandırma', () => {
  assert.deepEqual(P.classifyUrl('https://www.ilan.gov.tr/ilan/kategori/49/konkordato-ve-muhlet-iik-288inci-md?currentPage=0'),
    {site: 'ilangov', kind: 'list', categoryId: 49, url: 'https://www.ilan.gov.tr/ilan/kategori/49/konkordato-ve-muhlet-iik-288inci-md?currentPage=0'});
  assert.equal(P.classifyUrl('https://ilan.gov.tr/ilan/2326578/abc').kind, 'detail');
  assert.equal(P.classifyUrl('https://www.konkordatotakip.com/#google_vignette').kind, 'all');
  assert.deepEqual(P.classifyUrl('https://www.konkordatotakip.com/category/il/afyon/').slug, 'afyon');
  assert.equal(P.classifyUrl('https://www.konkordatotakip.com/2026/12/battal-kart/').slug, 'battal-kart');
  assert.equal(P.classifyUrl('https://www.konkordatotakip.com/tag/konkordato/').kind, 'tag');
  assert.throws(() => P.classifyUrl('https://example.com/'), /Desteklenmeyen/);
});

test('tarih: Türkiye saatine çevirme', () => {
  assert.equal(P.isoToTRDate('2026-12-17T21:00:00Z'), '2026-12-18');
  assert.equal(P.isoToTRDate('2026-12-18T00:00:00Z'), '2026-12-18');
  assert.equal(P.isoToTRDate('2026-12-18T13:49:00'), '2026-12-18');
  assert.equal(P.displayDate('2026-12-18'), '18.12.2026');
});

test('HTML → metin: stil blokları ve varlıklar temizlenir', () => {
  const t = P.htmlToText('<style>td{x:1}</style>table { border:1px; }<p>A&amp;B&#8211;C<br>D&nbsp;E</p>');
  assert.equal(t, 'A&B–C\nD E');
});
