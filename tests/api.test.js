// api.php'yi PHP'nin kendi sunucusunda, geçici veri klasörüyle çalıştırıp dışarıdan dener.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const KOK = path.join(__dirname, '..');
const PORT = 8700 + Math.floor(Math.random() * 200);
const ADRES = `http://127.0.0.1:${PORT}/api.php`;
let sunucu, veriDizini;

class Istemci {
  constructor() { this.cerez = ''; this.csrf = ''; }
  async istek(yontem, islem, govde, basliklar = {}) {
    const h = { ...basliklar };
    if (this.cerez) h.Cookie = this.cerez;
    if (yontem === 'POST') {
      h['Content-Type'] = 'application/json';
      if (this.csrf && !('X-CSRF-Token' in basliklar)) h['X-CSRF-Token'] = this.csrf;
    }
    const y = await fetch(`${ADRES}?islem=${islem}`, { method: yontem, headers: h, body: yontem === 'POST' ? JSON.stringify(govde || {}) : undefined });
    const c = y.headers.getSetCookie();
    if (c.length) this.cerez = c.map(x => x.split(';')[0]).join('; ');
    const j = await y.json();
    if (j.csrf) this.csrf = j.csrf;
    return { kod: y.status, ...j, _cerezler: c };
  }
  get(islem) { return this.istek('GET', islem); }
  post(islem, govde, basliklar) { return this.istek('POST', islem, govde, basliklar); }
  async baslat() { await this.get('durum'); return this; }
  async giris(kullaniciAdi, sifre) { await this.baslat(); return this.post('giris', { kullaniciAdi, sifre }); }
}

test.before(async () => {
  veriDizini = fs.mkdtempSync(path.join(os.tmpdir(), 'sinav-test-'));
  sunucu = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', KOK], {
    env: { ...process.env, SINAV_VERI_DIZINI: veriDizini }, stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(ADRES + '?islem=durum'); return; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  throw new Error('PHP sunucusu açılmadı');
});
test.after(() => { sunucu.kill(); fs.rmSync(veriDizini, { recursive: true, force: true }); });

const yonetici = new Istemci();

test('ilk açılışta kurulum gerekir; oturum çerezi korumalı', async () => {
  const r = await yonetici.get('durum');
  assert.equal(r.kod, 200);
  assert.equal(r.kurulumGerekli, true);
  assert.equal(r.kullanici, null);
  assert.ok(r.csrf.length >= 32);
  assert.ok(r._cerezler.some(c => /httponly/i.test(c) && /samesite=lax/i.test(c)));
});

test('giriş yapmadan sınavlar okunamaz', async () => {
  assert.equal((await yonetici.get('sinavlar')).kod, 401);
});

test('CSRF anahtarı olmadan POST reddedilir', async () => {
  assert.equal((await yonetici.post('kurulum', { kullaniciAdi: 'x', ad: 'x', sifre: 'uzunbirsifre' }, { 'X-CSRF-Token': 'yanlis' })).kod, 403);
});

test('kurulum kısa şifreyi/geçersiz adı kabul etmez, sonra yöneticiyi oluşturur', async () => {
  assert.equal((await yonetici.post('kurulum', { kullaniciAdi: 'mudur', ad: 'M', sifre: '1234567' })).kod, 400);
  assert.equal((await yonetici.post('kurulum', { kullaniciAdi: 'a b', ad: 'M', sifre: 'uzunbirsifre' })).kod, 400);
  const r = await yonetici.post('kurulum', { kullaniciAdi: 'Mudur', ad: 'Müdür Bey', sifre: 'cok-gizli-1' });
  assert.equal(r.kod, 200);
  assert.deepEqual({ ...r.kullanici, id: 0 }, { id: 0, kullaniciAdi: 'mudur', ad: 'Müdür Bey', rol: 'yonetici' });
  assert.equal((await yonetici.get('durum')).kurulumGerekli, false);
});

test('kurulum ikinci kez yapılamaz', async () => {
  const b = await new Istemci().baslat();
  assert.equal((await b.post('kurulum', { kullaniciAdi: 'hirsiz', ad: 'x', sifre: 'uzunbirsifre' })).kod, 403);
});

test('yanlış şifre reddedilir, doğru şifre kabul, çıkış oturumu kapatır', async () => {
  const k = new Istemci();
  assert.equal((await k.giris('mudur', 'yanlis')).kod, 401);
  const r = await k.giris(' MUDUR ', 'cok-gizli-1');
  assert.equal(r.kod, 200);
  assert.equal((await k.get('sinavlar')).kod, 200);
  assert.equal((await k.post('cikis')).kod, 200);
  assert.equal((await k.get('sinavlar')).kod, 401);
});

test('boş tabloda sinavlar boş liste, boş roller döner', async () => {
  const l = await yonetici.get('sinavlar');
  assert.deepEqual(l.satirlar, []);
  assert.deepEqual(l.sutunlar, []);
  assert.deepEqual(l.roller, { etiket: '', tarih: '', durum: '' });
});

let id1, id2;
test('sinav-kaydet serbest sütunlu satırları ekler, numara verir, sütun ve rolleri saklar', async () => {
  const r = await yonetici.post('sinav-kaydet', {
    satirlar: [
      { hucreler: { 'İhtisas': 'Personel', 'Sınav tarihi': '14.01.2027', 'Yapıldı/Yapılmadı': '<script>alert(1)</script>' } },
      { hucreler: { 'İhtisas': 'İkmal', 'Sınav tarihi': '14.01.2027', 'Yapıldı/Yapılmadı': '' } },
    ],
    sutunlar: ['İhtisas', 'Sınav tarihi', 'Yapıldı/Yapılmadı'],
    roller: { etiket: 'İhtisas', tarih: 'Sınav tarihi', durum: 'Yapıldı/Yapılmadı' },
  });
  assert.equal(r.kod, 200);
  assert.equal(r.satirlar.length, 2);
  id1 = r.satirlar[0].id; id2 = r.satirlar[1].id;
  assert.ok(Number.isInteger(id1) && id1 !== id2);
  const l = await yonetici.get('sinavlar');
  assert.deepEqual(l.sutunlar, ['İhtisas', 'Sınav tarihi', 'Yapıldı/Yapılmadı']);
  assert.deepEqual(l.roller, { etiket: 'İhtisas', tarih: 'Sınav tarihi', durum: 'Yapıldı/Yapılmadı' });
  assert.equal(l.satirlar[0].hucreler['İhtisas'], 'Personel');
  assert.equal(l.satirlar[0].hucreler['Yapıldı/Yapılmadı'], '<script>alert(1)</script>', 'değer olduğu gibi saklanmalı');
});

test('numarası olan satır güncellenir, çoğalmaz; yeni sütun listeye eklenir', async () => {
  const r = await yonetici.post('sinav-kaydet', {
    satirlar: [{ id: id1, hucreler: { 'İhtisas': 'Personel', 'Sınav tarihi': '20.01.2027', 'Yapıldı/Yapılmadı': 'Yapıldı', 'Salon': 'A' } }],
    sutunlar: ['Salon'],
  });
  assert.equal(r.kod, 200);
  const l = await yonetici.get('sinavlar');
  assert.equal(l.satirlar.length, 2);
  assert.equal(l.satirlar[0].hucreler['Sınav tarihi'], '20.01.2027');
  assert.equal(l.satirlar[0].hucreler['Salon'], 'A');
  assert.deepEqual(l.sutunlar, ['İhtisas', 'Sınav tarihi', 'Yapıldı/Yapılmadı', 'Salon']);
});

test('roller-kaydet rolleri değiştirir; sütunda olmayan rol boşa düşer', async () => {
  const r = await yonetici.post('roller-kaydet', { roller: { etiket: 'İhtisas', tarih: 'Sınav tarihi', durum: 'Olmayan Sütun' } });
  assert.equal(r.kod, 200);
  assert.deepEqual((await yonetici.get('sinavlar')).roller, { etiket: 'İhtisas', tarih: 'Sınav tarihi', durum: '' });
});

test('geçersiz sınav verisi reddedilir ve hiçbir şey kaydedilmez', async () => {
  assert.equal((await yonetici.post('sinav-kaydet', { satirlar: 'x' })).kod, 400);
  assert.equal((await yonetici.post('sinav-kaydet', { satirlar: [{ hucreler: 'x' }] })).kod, 400);
  assert.equal((await yonetici.post('sinav-kaydet', { satirlar: [{ id: 999999, hucreler: { a: 'b' } }] })).kod, 400);
  assert.equal((await yonetici.get('sinavlar')).satirlar.length, 2);
});

test('sınav silinir; tümünü silme satırları, sütunları ve rolleri temizler', async () => {
  assert.equal((await yonetici.post('sinav-sil', { id: id2 })).kod, 200);
  assert.equal((await yonetici.get('sinavlar')).satirlar.length, 1);
  assert.equal((await yonetici.post('sinav-temizle')).kod, 200);
  const l = await yonetici.get('sinavlar');
  assert.deepEqual(l.satirlar, []);
  assert.deepEqual(l.sutunlar, []);
  assert.deepEqual(l.roller, { etiket: '', tarih: '', durum: '' });
});

let ogretmenId;
test('yönetici kullanıcı ekler; aynı ad, geçersiz rol, kısa şifre reddedilir', async () => {
  const r = await yonetici.post('kullanici-ekle', { kullaniciAdi: 'ayse', ad: 'Ayşe', sifre: 'ayse-sifre-1', rol: 'kullanici' });
  assert.equal(r.kod, 200);
  ogretmenId = r.kullanici.id;
  assert.equal((await yonetici.post('kullanici-ekle', { kullaniciAdi: 'AYSE', ad: 'x', sifre: 'ayse-sifre-2', rol: 'kullanici' })).kod, 400);
  assert.equal((await yonetici.post('kullanici-ekle', { kullaniciAdi: 'ali', ad: 'Ali', sifre: 'ali-sifre-12', rol: 'patron' })).kod, 400);
  assert.equal((await yonetici.post('kullanici-ekle', { kullaniciAdi: 'ali', ad: 'Ali', sifre: 'kisa', rol: 'kullanici' })).kod, 400);
  const l = await yonetici.get('kullanicilar');
  assert.deepEqual(l.kullanicilar.map(k => [k.kullaniciAdi, k.rol]), [['mudur', 'yonetici'], ['ayse', 'kullanici']]);
  assert.ok(!JSON.stringify(l).includes('sifre'));
});

const ogretmen = new Istemci();
test('normal kullanıcı sınavları düzenler ama kullanıcıları yönetemez', async () => {
  assert.equal((await ogretmen.giris('ayse', 'ayse-sifre-1')).kod, 200);
  assert.equal((await ogretmen.post('sinav-kaydet', { satirlar: [{ hucreler: { 'İhtisas': 'Eğitim', 'Sınav tarihi': '05.01.2027' } }], sutunlar: ['İhtisas', 'Sınav tarihi'] })).kod, 200);
  assert.equal((await yonetici.get('sinavlar')).satirlar.length, 1, 'veri ortak');
  assert.equal((await ogretmen.get('kullanicilar')).kod, 403);
  assert.equal((await ogretmen.post('kullanici-ekle', { kullaniciAdi: 'hile', ad: 'x', sifre: 'uzunbirsifre', rol: 'yonetici' })).kod, 403);
  assert.equal((await ogretmen.post('kullanici-sil', { id: 1 })).kod, 403);
  assert.equal((await ogretmen.post('kullanici-sifre', { id: 1, sifre: 'ele-gecirildi' })).kod, 403);
  assert.equal((await ogretmen.post('sinav-temizle')).kod, 403, 'toplu silme yalnız yönetici');
});

test('kullanıcı kendi şifresini eski şifresiyle değiştirir', async () => {
  assert.equal((await ogretmen.post('sifre-degistir', { eski: 'yanlis', yeni: 'yeni-sifre-99' })).kod, 400);
  assert.equal((await ogretmen.post('sifre-degistir', { eski: 'ayse-sifre-1', yeni: 'yeni-sifre-99' })).kod, 200);
  assert.equal((await new Istemci().giris('ayse', 'yeni-sifre-99')).kod, 200);
});

test('yönetici şifre sıfırlar; kendini silemez; silinen kullanıcının oturumu düşer', async () => {
  assert.equal((await yonetici.post('kullanici-sifre', { id: ogretmenId, sifre: 'sifirlandi-1' })).kod, 200);
  const ben = (await yonetici.get('durum')).kullanici.id;
  assert.equal((await yonetici.post('kullanici-sil', { id: ben })).kod, 400);
  assert.equal((await yonetici.post('kullanici-sil', { id: ogretmenId })).kod, 200);
  assert.equal((await ogretmen.get('sinavlar')).kod, 401);
});

test('art arda 5 hatalı girişten sonra doğru şifre de bir süre reddedilir', async () => {
  await yonetici.post('kullanici-ekle', { kullaniciAdi: 'kilit', ad: 'Kilit', sifre: 'kilit-sifre-1', rol: 'kullanici' });
  const k = await new Istemci().baslat();
  for (let i = 0; i < 5; i++) assert.equal((await k.post('giris', { kullaniciAdi: 'kilit', sifre: 'yanlis' + i })).kod, 401);
  assert.equal((await k.post('giris', { kullaniciAdi: 'kilit', sifre: 'kilit-sifre-1' })).kod, 429);
  assert.equal((await new Istemci().giris('mudur', 'cok-gizli-1')).kod, 200);
});

test('bilinmeyen işlem 404, bozuk JSON 400', async () => {
  assert.equal((await yonetici.get('yok-boyle')).kod, 404);
  const y = await fetch(ADRES + '?islem=sinav-kaydet', { method: 'POST', headers: { Cookie: yonetici.cerez, 'X-CSRF-Token': yonetici.csrf }, body: '{bozuk' });
  assert.equal(y.status, 400);
});

test('GET/POST dışı yöntemle yazma işlemine CSRF atlatarak ulaşılamaz', async () => {
  await yonetici.post('sinav-kaydet', { satirlar: [{ hucreler: { a: 'b' } }], sutunlar: ['a'] });
  const once = (await yonetici.get('sinavlar')).satirlar.length;
  assert.ok(once >= 1);
  const y = await fetch(ADRES + '?islem=sinav-temizle', { method: 'DELETE', headers: { Cookie: yonetici.cerez } });
  assert.equal(y.status, 404);
  assert.equal((await yonetici.get('sinavlar')).satirlar.length, once, 'veri silinmemeli');
});

test('veritabanı tahmin edilemez adla ve korumalı klasörde durur', () => {
  const dosyalar = fs.readdirSync(veriDizini);
  assert.ok(dosyalar.some(d => /^sinav-[0-9a-f]{32}\.sqlite$/.test(d)), dosyalar.join(','));
  assert.match(fs.readFileSync(path.join(veriDizini, '.htaccess'), 'utf8'), /Require all denied/);
});
