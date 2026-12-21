// Santral sayfasını menüye ve yönlendirmeye ekler. Tekrar çalıştırılabilir: satır zaten varsa dokunmaz.
// Dosyaların biçimi değişse de çalışsın diye sabit metin aramaz: Ayarlar'ın rota ve menü satırını bulur,
// menü satırını kopyalayıp Santral'e çevirir. Sonuç sözdizimi denetiminden geçmezse hiçbir dosya değişmez.
// Kullanım: node yama.js <v2 klasörü>
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const kok = process.argv[2];
if (!kok) { console.error('Kullanım: node yama.js <v2 klasörü>'); process.exit(1); }
const dur = m => { console.error(`DURDU: ${m} Hiçbir dosya değiştirilmedi.`); process.exit(2); };

function rota(s) {
  if (/\[\s*'\/santral'\s*,\s*'santral'\s*\]/.test(s)) return null;
  const re = /\[\s*'\/settings'\s*,\s*'ayarlar'\s*\]/;
  if (!re.test(s)) dur('public/js/app.js içinde Ayarlar rotası bulunamadı.');
  return s.replace(re, m => `['/santral', 'santral'], ${m}`);
}
function menu(s) {
  if (/href="\/santral"/.test(s)) return null;
  const satirlar = s.split('\n');
  const i = satirlar.findIndex(l => /<a class="menu-oge[^\n]*href="\/settings"/.test(l) && /<span>Ayarlar<\/span>/.test(l));
  if (i < 0) dur('public/js/kabuk.js içinde Ayarlar menü satırı bulunamadı.');
  let yeni = satirlar[i]
    .replace(/class="menu-oge \$\{[^}]*\}"/, `class="menu-oge \${yol.startsWith('/santral') ? 'aktif' : ''}"`)
    .replace('href="/settings"', 'href="/santral"')
    .replace(/(title|data-ipucu)="Ayarlar"/g, '$1="Santral"')
    .replace('<span>Ayarlar</span>', '<span>Santral</span>')
    .replace(/\b(ik|ikon)\('[^']+'\)/, (m, fn) => `${fn}('${fn === 'ik' ? 'phone' : 'telefon'}')`);
  if (!yeni.includes('href="/santral"') || !yeni.includes('<span>Santral</span>') || yeni === satirlar[i]) dur('Ayarlar menü satırı Santral satırına çevrilemedi.');
  satirlar.splice(i, 0, yeni);
  return satirlar.join('\n');
}
// Müşteri kartındaki "Ara" düğmesi: dosya eksik olsa da uygulama açılsın diye sonradan, hatayı yutarak yüklenir.
function araDugmesi(s) {
  if (s.includes('santral-ara.js')) return null;
  return s.replace(/\s*$/, '') + "\n// Santral: müşteri kartına \"Ara\" düğmesi (js/santral-ara.js)\nimport('./santral-ara.js').catch(() => {});\n";
}
const birlestir = (...fnler) => s => { let son = s, degisti = false; for (const fn of fnler) { const y = fn(son); if (y !== null) { son = y; degisti = true; } } return degisti ? son : null; };
const isler = [['public/js/app.js', birlestir(rota, araDugmesi)], ['public/js/kabuk.js', menu]].map(([dosya, fn]) => {
  const f = path.join(kok, dosya);
  return { dosya, f, yeni: fn(fs.readFileSync(f, 'utf8')) };
});
// Yazmadan önce: yeni içerik geçerli JavaScript mi?
const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'santral-yama-'));
try {
  for (const y of isler) {
    if (y.yeni === null) continue;
    const t = path.join(gecici, path.basename(y.dosya, '.js') + '.mjs');
    fs.writeFileSync(t, y.yeni);
    try { execFileSync(process.execPath, ['--check', t], { stdio: 'pipe' }); } catch { dur(`${y.dosya} için üretilen içerik sözdizimi denetiminden geçmedi.`); }
  }
} finally { fs.rmSync(gecici, { recursive: true, force: true }); }
for (const y of isler) {
  if (y.yeni === null) { console.log(`${y.dosya}: zaten ekli`); continue; }
  fs.writeFileSync(y.f, y.yeni);
  console.log(`${y.dosya}: Santral satırları eklendi`);
}
