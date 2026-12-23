// Kullanıcının görünüm tercihleri. Herkes yalnız kendininkini okur ve yazar.
const D = require('../db');
const SECENEK = { renk: ['soa', 'okyanus', 'orman', 'mor', 'bordo', 'grafit'], fon: ['duz', 'ag', 'aurora', 'izgara', 'gunbatimi', 'deniz', 'nebula', 'sis', 'bahar', 'kum', 'celik', 'gorsel'], yazi: ['inter', 'arimo-g', 'arimo', 'roboto', 'open'], boy: ['kucuk', 'normal', 'buyuk'], yogunluk: ['sikisik', 'rahat'] };
const anahtar = u => 'gorunum/' + u.id;
module.exports = [
  ['GET', '/gorunum-tercihi', ({ u, ok }) => ok(D.kvAl(anahtar(u)) || {})],
  ['PUT', '/gorunum-tercihi', ({ u, b, ok, hata }) => {
    const y = {}; for (const [k, l] of Object.entries(SECENEK)) { if (b[k] === undefined) continue; if (!l.includes(b[k])) return hata(422, 'Geçersiz görünüm seçimi.'); y[k] = b[k]; }
    D.kvKoy(anahtar(u), y); return ok(y);
  }],
];
