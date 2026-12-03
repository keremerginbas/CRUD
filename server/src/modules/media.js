// Görsel saklama: dosyalar diskte durur, panele süreli imzalı adresle verilir.
// <img> etiketi oturum anahtarı gönderemediği için adres imzalanır: /media/<tür>/<dosya>?e=<bitiş>&s=<imza>
// İmzalı adres yalnızca giriş yapmış kullanıcıya dönen API cevaplarında yer alır; süresi dolunca çalışmaz.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const KINDS = ['listings', 'market', 'cards'];
const FILE_RE = /^[a-z0-9]{1,40}(\.t)?\.jpg$/;
const TTL_SEC = 12 * 3600;

// JPEG mi? (FF D8 FF ile başlar, FF D9 ile biter). Panel ve eklenti görselleri JPEG'e çevirip gönderir
export const isJpeg = (buf) => Buffer.isBuffer(buf) && buf.length > 100 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  && buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9;
// "data:image/jpeg;base64,..." ya da düz base64 → Buffer (JPEG değilse ya da sınırı aşıyorsa null)
export function jpegFromBase64(value, maxBytes) {
  if (typeof value !== 'string' || value.length > maxBytes * 1.4 + 64) return null;
  const b64 = value.startsWith('data:') ? value.slice(value.indexOf(',') + 1) : value;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) return null;
  const buf = Buffer.from(b64, 'base64');
  return buf.length <= maxBytes && isJpeg(buf) ? buf : null;
}

export function createMedia({ config }) {
  const root = resolve(config.mediaDir || join(dirname(config.dbPath && config.dbPath !== ':memory:' ? config.dbPath : './data/x'), 'media'));
  const key = createHmac('sha256', String(config.jwtSecret)).update('media-v1').digest();
  const sig = (kind, file, exp) => createHmac('sha256', key).update(`${kind}/${file}/${exp}`).digest('base64url').slice(0, 32);
  const pathOf = (kind, file) => {
    if (!KINDS.includes(kind) || !FILE_RE.test(file)) throw new Error('Geçersiz görsel adı');
    return join(root, kind, file);
  };
  return {
    root,
    newName: () => randomBytes(12).toString('hex'),
    // Süre saat başına yuvarlanır: aynı görselin adresi bir süre değişmez, tarayıcı önbelleği işe yarar
    url(kind, file) {
      const exp = (Math.floor(Date.now() / 1000 / 3600) + 1) * 3600 + TTL_SEC;
      return `/media/${kind}/${file}?e=${exp}&s=${sig(kind, file, exp)}`;
    },
    save(kind, file, buf) {
      const p = pathOf(kind, file);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, buf, { mode: 0o640 });
    },
    remove(kind, file) { try { rmSync(pathOf(kind, file), { force: true }); } catch { /* yok say */ } },
    exists(kind, file) { try { return existsSync(pathOf(kind, file)); } catch { return false; } },
    register(app) {
      app.get('/media/:kind/:file', (req, res) => {
        const { kind, file } = req.params;
        const exp = Number(req.query.e);
        const given = Buffer.from(String(req.query.s ?? ''));
        const want = KINDS.includes(kind) && FILE_RE.test(file) && Number.isInteger(exp) ? Buffer.from(sig(kind, file, exp)) : null;
        if (!want || given.length !== want.length || !timingSafeEqual(given, want) || exp < Date.now() / 1000) return res.status(403).end();
        res.set({ 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' });
        res.sendFile(join(root, kind, file), (err) => { if (err && !res.headersSent) res.status(404).end(); });
      });
    },
  };
}
