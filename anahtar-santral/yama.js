// Santral sayfasını menüye ve yönlendirmeye ekler. Tekrar çalıştırılabilir: satır zaten varsa dokunmaz.
// Kullanım: node yama.js <v2 klasörü>
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const kok = process.argv[2];
if (!kok) { console.error('Kullanım: node yama.js <v2 klasörü>'); process.exit(1); }
const YAMALAR = [
  { dosya: 'public/js/app.js', var: "['/santral', 'santral']", capa: "  ['/settings', 'ayarlar'],", ekle: "  ['/santral', 'santral'],\n" },
  { dosya: 'public/js/kabuk.js', var: 'href="/santral"',
    capa: `        <a class="menu-oge \${yol.startsWith('/settings') ? 'aktif' : ''}" href="/settings" title="Ayarlar">`,
    ekle: `        <a class="menu-oge \${yol.startsWith('/santral') ? 'aktif' : ''}" href="/santral" title="Santral">\${ikon('telefon')}<span>Santral</span></a>\n` },
];
// Önce hepsi denetlenir; biri uymuyorsa hiçbir dosya değiştirilmez.
const is = YAMALAR.map(y => {
  const f = path.join(kok, y.dosya), s = fs.readFileSync(f, 'utf8');
  if (s.includes(y.var)) return { ...y, f, s, hazir: true };
  if (!s.includes(y.capa)) { console.error(`DURDU: ${y.dosya} beklenen biçimde değil (ekleme yeri bulunamadı). Hiçbir dosya değiştirilmedi.`); process.exit(2); }
  return { ...y, f, s, hazir: false };
});
for (const y of is) {
  if (y.hazir) { console.log(`${y.dosya}: zaten ekli`); continue; }
  fs.writeFileSync(y.f, y.s.replace(y.capa, y.ekle + y.capa));
  console.log(`${y.dosya}: Santral satırı eklendi`);
}
