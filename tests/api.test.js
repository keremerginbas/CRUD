// api.php'yi PHP'nin kendi sunucusunda, geçici bir veri klasörüyle çalıştırıp dışarıdan dener.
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

test('ilk açılışta kurulum gerekir, kimse giriş yapmamıştır', async () => {
  const r = await yonetici.get('durum');
  assert.equal(r.kod, 200);
  assert.equal(r.kurulumGerekli, true);
  assert.equal(r.kullanici, null);
  assert.ok(r.csrf.length >= 32);
  assert.ok(r._cerezler.some(c => /httponly/i.test(c) && /samesite=lax/i.test(c)), 'oturum çerezi korumalı olmalı');
});

test('giriş yapmadan sınavlar okunamaz', async () => {
  const r = await yonetici.get('sinavlar');
  assert.equal(r.kod, 401);
  assert.equal(r.tamam, false);
});

test('CSRF anahtarı olmayan ya da yanlış olan POST reddedilir', async () => {
  const govde = { kullaniciAdi: 'saldirgan', ad: 'x', sifre: 'uzunbirsifre' };
  assert.equal((await yonetici.post('kurulum', govde, { 'X-CSRF-Token': '' })).kod, 403);
  assert.equal((await yonetici.post('kurulum', govde, { 'X-CSRF-Token': 'yanlis' })).kod, 403);
  assert.equal((await yonetici.get('durum')).kurulumGerekli, true);
});

test('kurulum kısa şifreyi ve geçersiz kullanıcı adını kabul etmez', async () => {
  assert.equal((await yonetici.post('kurulum', { kullaniciAdi: 'mudur', ad: 'Müdür', sifre: '1234567' })).kod, 400);
  assert.equal((await yonetici.post('kurulum', { kullaniciAdi: 'a b', ad: 'Müdür', sifre: 'uzunbirsifre' })).kod, 400);
});

test('kurulum ilk yöneticiyi oluşturur ve giriş yapmış sayar', async () => {
  const r = await yonetici.post('kurulum', { kullaniciAdi: 'Mudur', ad: 'Müdür Bey', sifre: 'cok-gizli-1' });
  assert.equal(r.kod, 200);
  assert.deepEqual({ ...r.kullanici, id: 0 }, { id: 0, kullaniciAdi: 'mudur', ad: 'Müdür Bey', rol: 'yonetici' });
  const d = await yonetici.get('durum');
  assert.equal(d.kurulumGerekli, false);
  assert.equal(d.kullanici.kullaniciAdi, 'mudur');
});

test('kurulum ikinci kez yapılamaz', async () => {
  const baska = await new Istemci().baslat();
  const r = await baska.post('kurulum', { kullaniciAdi: 'hirsiz', ad: 'x', sifre: 'uzunbirsifre' });
  assert.equal(r.kod, 403);
});

test('yanlış şifre girişi reddeder, doğru şifre kabul eder, çıkış oturumu kapatır', async () => {
  const k = new Istemci();
  assert.equal((await k.giris('mudur', 'yanlis-sifre')).kod, 401);
  assert.equal((await k.giris('olmayan', 'cok-gizli-1')).kod, 401);
  const r = await k.giris(' MUDUR ', 'cok-gizli-1');
  assert.equal(r.kod, 200);
  assert.equal(r.kullanici.rol, 'yonetici');
  assert.equal((await k.get('sinavlar')).kod, 200);
  assert.equal((await k.post('cikis')).kod, 200);
  assert.equal((await k.get('sinavlar')).kod, 401);
});

let ilkId;
test('sınav kaydetme yeni satırlara numara verir ve liste onları döndürür', async () => {
  const r = await yonetici.post('sinav-kaydet', {
    satirlar: [
      { okul: 'Atatürk Ortaokulu', tarih: '2026-12-22', bb: 'Tamamlandı', ekstra: { 'Öğrenci Sayısı': '120' } },
      { okul: '<script>alert(1)</script>', tarih: 'Ocak sonu', bb: '', ekstra: {} },
    ],
    ekSutunlar: ['Öğrenci Sayısı'],
  });
  assert.equal(r.kod, 200);
  assert.equal(r.satirlar.length, 2);
  ilkId = r.satirlar[0].id;
  assert.ok(Number.isInteger(ilkId));
  const l = await yonetici.get('sinavlar');
  assert.deepEqual(l.ekSutunlar, ['Öğrenci Sayısı']);
  assert.deepEqual(l.satirlar[0], { id: ilkId, okul: 'Atatürk Ortaokulu', tarih: '2026-12-22', bb: 'Tamamlandı', ekstra: { 'Öğrenci Sayısı': '120' } });
  assert.equal(l.satirlar[1].okul, '<script>alert(1)</script>');
  assert.deepEqual(l.satirlar[1].ekstra, {});
});

test('numarası olan satır güncellenir, çoğalmaz; ek sütun listesi birikir', async () => {
  const r = await yonetici.post('sinav-kaydet', {
    satirlar: [{ id: ilkId, okul: 'Atatürk Ortaokulu', tarih: '2026-12-23', bb: 'Bekliyor', ekstra: { 'Öğrenci Sayısı': '125', Salon: 'A' } }],
    ekSutunlar: ['Salon', 'Öğrenci Sayısı'],
  });
  assert.equal(r.kod, 200);
  const l = await yonetici.get('sinavlar');
  assert.equal(l.satirlar.length, 2);
  assert.equal(l.satirlar[0].tarih, '2026-12-23');
  assert.equal(l.satirlar[0].bb, 'Bekliyor');
  assert.deepEqual(l.ekSutunlar, ['Öğrenci Sayısı', 'Salon']);
});

test('geçersiz sınav verisi reddedilir ve hiçbir şey kaydedilmez', async () => {
  assert.equal((await yonetici.post('sinav-kaydet', { satirlar: 'x' })).kod, 400);
  assert.equal((await yonetici.post('sinav-kaydet', { satirlar: [{ okul: 'İyi', tarih: '', bb: '', ekstra: {} }, { okul: 'x'.repeat(301), tarih: '', bb: '', ekstra: {} }] })).kod, 400);
  assert.equal((await yonetici.post('sinav-kaydet', { satirlar: [{ id: 999999, okul: 'Yok', tarih: '', bb: '', ekstra: {} }] })).kod, 400);
  assert.equal((await yonetici.get('sinavlar')).satirlar.length, 2);
});

test('sınav silinir; tümünü silme tabloyu boşaltır', async () => {
  assert.equal((await yonetici.post('sinav-sil', { id: ilkId })).kod, 200);
  assert.equal((await yonetici.get('sinavlar')).satirlar.length, 1);
  assert.equal((await yonetici.post('sinav-temizle')).kod, 200);
  const l = await yonetici.get('sinavlar');
  assert.deepEqual(l.satirlar, []);
  assert.deepEqual(l.ekSutunlar, []);
});

let ogretmenId;
test('yönetici kullanıcı ekler; aynı ad ikinci kez eklenemez', async () => {
  const r = await yonetici.post('kullanici-ekle', { kullaniciAdi: 'ayse', ad: 'Ayşe Öğretmen', sifre: 'ayse-sifre-1', rol: 'kullanici' });
  assert.equal(r.kod, 200);
  ogretmenId = r.kullanici.id;
  assert.equal((await yonetici.post('kullanici-ekle', { kullaniciAdi: 'AYSE', ad: 'x', sifre: 'ayse-sifre-2', rol: 'kullanici' })).kod, 400);
  assert.equal((await yonetici.post('kullanici-ekle', { kullaniciAdi: 'ali', ad: 'Ali', sifre: 'ali-sifre-12', rol: 'patron' })).kod, 400);
  assert.equal((await yonetici.post('kullanici-ekle', { kullaniciAdi: 'ali', ad: 'Ali', sifre: 'kisa', rol: 'kullanici' })).kod, 400);
  const l = await yonetici.get('kullanicilar');
  assert.deepEqual(l.kullanicilar.map(k => [k.kullaniciAdi, k.rol]), [['mudur', 'yonetici'], ['ayse', 'kullanici']]);
  assert.ok(!JSON.stringify(l).includes('sifre'), 'şifre bilgisi dışarı verilmemeli');
});

const ogretmen = new Istemci();
test('normal kullanıcı sınavları düzenler ama kullanıcıları yönetemez', async () => {
  assert.equal((await ogretmen.giris('ayse', 'ayse-sifre-1')).kod, 200);
  assert.equal((await ogretmen.post('sinav-kaydet', { satirlar: [{ okul: 'Fatih İlkokulu', tarih: '2027-01-05', bb: 'Bekliyor', ekstra: {} }] })).kod, 200);
  assert.equal((await yonetici.get('sinavlar')).satirlar.length, 1, 'veri herkes için ortak');
  assert.equal((await ogretmen.get('kullanicilar')).kod, 403);
  assert.equal((await ogretmen.post('kullanici-ekle', { kullaniciAdi: 'hile', ad: 'x', sifre: 'uzunbirsifre', rol: 'yonetici' })).kod, 403);
  assert.equal((await ogretmen.post('kullanici-sil', { id: 1 })).kod, 403);
  assert.equal((await ogretmen.post('kullanici-sifre', { id: 1, sifre: 'ele-gecirildi' })).kod, 403);
});

test('kullanıcı kendi şifresini eski şifresiyle değiştirir', async () => {
  assert.equal((await ogretmen.post('sifre-degistir', { eski: 'yanlis', yeni: 'yeni-sifre-99' })).kod, 400);
  assert.equal((await ogretmen.post('sifre-degistir', { eski: 'ayse-sifre-1', yeni: 'yeni-sifre-99' })).kod, 200);
  assert.equal((await new Istemci().giris('ayse', 'ayse-sifre-1')).kod, 401);
  assert.equal((await new Istemci().giris('ayse', 'yeni-sifre-99')).kod, 200);
});

test('yönetici şifre sıfırlar; kendini silemez; silinen kullanıcının oturumu düşer', async () => {
  assert.equal((await yonetici.post('kullanici-sifre', { id: ogretmenId, sifre: 'sifirlandi-1' })).kod, 200);
  assert.equal((await new Istemci().giris('ayse', 'sifirlandi-1')).kod, 200);
  const ben = (await yonetici.get('durum')).kullanici.id;
  assert.equal((await yonetici.post('kullanici-sil', { id: ben })).kod, 400);
  assert.equal((await yonetici.post('kullanici-sil', { id: ogretmenId })).kod, 200);
  assert.equal((await ogretmen.get('sinavlar')).kod, 401);
  assert.equal((await new Istemci().giris('ayse', 'sifirlandi-1')).kod, 401);
});

test('art arda 5 hatalı girişten sonra doğru şifre de bir süre reddedilir', async () => {
  await yonetici.post('kullanici-ekle', { kullaniciAdi: 'kilit', ad: 'Kilit', sifre: 'kilit-sifre-1', rol: 'kullanici' });
  const k = await new Istemci().baslat();
  for (let i = 0; i < 5; i++) assert.equal((await k.post('giris', { kullaniciAdi: 'kilit', sifre: 'yanlis' + i })).kod, 401);
  assert.equal((await k.post('giris', { kullaniciAdi: 'kilit', sifre: 'kilit-sifre-1' })).kod, 429);
  assert.equal((await new Istemci().giris('mudur', 'cok-gizli-1')).kod, 200, 'başka kullanıcı etkilenmemeli');
});

test('bilinmeyen işlem ve bozuk JSON anlaşılır hata verir', async () => {
  assert.equal((await yonetici.get('yok-boyle-bir-sey')).kod, 404);
  const y = await fetch(ADRES + '?islem=sinav-kaydet', { method: 'POST', headers: { Cookie: yonetici.cerez, 'X-CSRF-Token': yonetici.csrf }, body: '{bozuk' });
  assert.equal(y.status, 400);
  assert.equal((await y.json()).tamam, false);
});

test('veritabanı dosyası tahmin edilemez adla ve korumalı klasörde durur', () => {
  const dosyalar = fs.readdirSync(veriDizini);
  assert.ok(dosyalar.some(d => /^sinav-[0-9a-f]{32}\.sqlite$/.test(d)), dosyalar.join(','));
  assert.match(fs.readFileSync(path.join(veriDizini, '.htaccess'), 'utf8'), /Require all denied/);
});
