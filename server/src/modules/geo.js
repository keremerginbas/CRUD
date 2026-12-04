// Türkiye il / ilçe / mahalle listesi (server/src/geo/tr-geo.json): üye ol formu ve Ekip sayfasındaki bölge seçimi buradan beslenir.
// Dosya biçimi: { "İl": { "İlçe": ["Mahalle Mh.|Semt1,Semt2", ...] } } — "|" sonrası mahallenin bağlı olduğu semt(ler).
import { readFileSync } from 'node:fs';
import { proxyAware } from './shares.js';

const GEO_FILE = new URL('../geo/tr-geo.json', import.meta.url);
const collator = new Intl.Collator('tr');
const sortTr = (list) => [...list].sort(collator.compare);

// Karşılaştırma biçimi (market.js'teki foldTr ile aynı): Türkçe küçük harf, aksansız, noktalama yerine boşluk
const fold = (s) => String(s ?? '').trim().toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}+/gu, '').replace(/ı/g, 'i')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Mahalle adı sondaki "Mah.", "Mh.", "Mahallesi" eki olmadan karşılaştırılır
const hoodKey = (s) => { const k = fold(s); return k.replace(/ (mahallesi|mahalle|mah|mh)$/, '') || k; };

// Veri ilk kullanımda bir kez okunur. cities: fold(il) → { name, districts: fold(ilçe) → { name, hoods, semts, byKey, bySemt } }
let data;
function load() {
  if (data) return data;
  const raw = JSON.parse(readFileSync(GEO_FILE, 'utf8'));
  const cities = new Map();
  for (const [city, districts] of Object.entries(raw)) {
    const dmap = new Map();
    for (const [district, rows] of Object.entries(districts)) {
      const hoods = [];
      const byKey = new Map(); // hoodKey(mahalle) → resmi yazım
      const bySemt = new Map(); // fold(semt) → { name, hoods: [mahalle adları] }
      for (const row of rows) {
        const [name, semtText = ''] = String(row).split('|');
        const semt = semtText.split(',').map((s) => s.trim()).filter(Boolean);
        hoods.push({ name, semt });
        if (!byKey.has(hoodKey(name))) byKey.set(hoodKey(name), name);
        for (const s of semt) {
          const k = fold(s);
          if (!bySemt.has(k)) bySemt.set(k, { name: s, hoods: [] });
          bySemt.get(k).hoods.push(name);
        }
      }
      hoods.sort((a, b) => collator.compare(a.name, b.name));
      dmap.set(fold(district), { name: district, hoods, byKey, bySemt, semts: sortTr([...bySemt.values()].map((s) => s.name)) });
    }
    cities.set(fold(city), { name: city, districts: dmap, districtNames: sortTr(Object.keys(districts)) });
  }
  data = { cities, cityNames: sortTr(Object.keys(raw)) };
  return data;
}

const cityOf = (city) => load().cities.get(fold(city));
const districtsOf = (city, district) => { const hit = cityOf(city)?.districts.get(fold(district)); return hit ? [hit] : []; };

// Yazılan il / ilçe / mahalle listede var mı? Varsa listedeki resmi yazımıyla döner, yoksa null.
// Mahalle yerine o ilçenin bir semt adı da olabilir ("Balgat"); mahalle boşsa ilçenin tamamı demektir.
// kind: 'semt' ya da 'mahalle' verildiyse yalnızca o türde aranır (aynı adı taşıyan semt ve mahalle karışmasın diye:
// Kuşadası'nda hem "Davutlar" mahallesi hem "Davutlar" semti var). Cevapta bulunan yerin türü de döner.
export function resolve(city, district, neighborhood, kind) {
  const c = cityOf(city);
  const d = c?.districts.get(fold(district));
  if (!d) return null;
  const out = { city: c.name, district: d.name, neighborhood: null };
  if (neighborhood == null || !String(neighborhood).trim()) return out;
  const key = fold(neighborhood);
  // Ek yazılmamışsa ("Balgat") önce semt, ek yazılmışsa ("Balgat Mah.") mahalle sayılır
  // Tür verilmediyse: ek yazılmamışsa ("Balgat") önce semt, ek yazılmışsa ("Balgat Mah.") mahalle sayılır
  const semt = kind === 'mahalle' || (kind !== 'semt' && key !== hoodKey(neighborhood)) ? null : d.bySemt.get(key);
  if (semt) return { ...out, neighborhood: semt.name, kind: 'semt' };
  const name = kind === 'semt' ? null : d.byKey.get(hoodKey(neighborhood));
  return name ? { ...out, neighborhood: name, kind: 'mahalle' } : null;
}
export const has = (city, district, neighborhood, kind) => !!resolve(city, district, neighborhood, kind);

// Semte bağlı mahalle adları ("Balgat" → Çukurambar Mh., Kızılırmak Mh. …); semt değilse boş liste.
// İl verilmeden sorulmaz: aynı adı taşıyan ilçeler (51 ilde "Merkez") birbirine karışmasın.
export function mahallesOfSemt(city, district, semt) {
  const k = fold(semt);
  if (!k || !fold(city)) return [];
  return districtsOf(city, district).flatMap((d) => d.bySemt.get(k)?.hoods ?? []);
}

export const geo = { has, resolve, mahallesOfSemt, cities: () => load().cityNames, districts: (city) => cityOf(city)?.districtNames ?? null };

// ---- Uçlar: giriş yapmadan da okunur (üye ol formu kullanır). Yalnızca herkese açık yer adları döner. ----
const NAME_MAX = 60;
const RATE_WINDOW_MS = 60_000;

export function register(app, ctx) {
  ctx.geo = geo;
  const limit = Number(ctx.config?.geoRateLimit) > 0 ? Number(ctx.config.geoRateLimit) : 240; // bir adresten dakikada en çok istek
  // Ziyaretçi adresi: uygulama vekil (Caddy) arkasında çalışır, bağlantı adresi herkes için vekilin adresidir.
  // Bu yüzden shares.js'teki gibi güvenilen vekilin yazdığı X-Forwarded-For okunur (TRUSTED_PROXIES).
  const { clientIp } = proxyAware(ctx.config);
  const hits = new Map(); // ip → { n, until }
  const rateLimit = (req, res, next) => {
    const now = Date.now();
    const ip = clientIp(req) || '?';
    let h = hits.get(ip);
    if (!h || h.until <= now) {
      if (hits.size > 5000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
      if (hits.size > 5000) hits.clear();
      h = { n: 0, until: now + RATE_WINDOW_MS };
      hits.set(ip, h);
    }
    h.n += 1;
    if (h.n > limit) {
      res.set('retry-after', String(Math.ceil((h.until - now) / 1000)));
      return res.status(429).json({ error: 'Çok fazla istek geldi. Biraz sonra tekrar deneyin.' });
    }
    return next();
  };
  // Yalnızca kısa, düz metin kabul edilir (dizi, nesne, denetim karakteri, aşırı uzun değer reddedilir)
  const param = (req, res, key, label) => {
    const v = req.query[key];
    if (typeof v !== 'string' || !v.trim() || v.length > NAME_MAX || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v)) {
      res.status(400).json({ error: `${label} seçin` });
      return null;
    }
    return v.trim();
  };
  const cached = (res) => res.set('cache-control', 'public, max-age=86400');

  app.get('/api/geo/cities', rateLimit, (_req, res) => {
    cached(res).json({ cities: load().cityNames });
  });

  app.get('/api/geo/districts', rateLimit, (req, res) => {
    const city = param(req, res, 'city', 'İl');
    if (city == null) return undefined;
    const c = cityOf(city);
    if (!c) return res.status(404).json({ error: 'İl bulunamadı' });
    return cached(res).json({ city: c.name, districts: c.districtNames });
  });

  app.get('/api/geo/neighborhoods', rateLimit, (req, res) => {
    const city = param(req, res, 'city', 'İl');
    if (city == null) return undefined;
    const district = param(req, res, 'district', 'İlçe');
    if (district == null) return undefined;
    const c = cityOf(city);
    if (!c) return res.status(404).json({ error: 'İl bulunamadı' });
    const d = c.districts.get(fold(district));
    if (!d) return res.status(404).json({ error: 'İlçe bulunamadı' });
    return cached(res).json({ city: c.name, district: d.name, neighborhoods: d.hoods, semts: d.semts });
  });
}
