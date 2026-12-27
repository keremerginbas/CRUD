// Çalışma takvimi: mesai saatleri, çalışılan günler, resmî tatiller, kişi bazlı vardiya ve proje bazlı danışman grupları.
// Operasyon uyarıları (ilk arama, görevler, otomatik dağıtım) bu takvime göre çalışır; ödeme vadeleri etkilenmez.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const D = require('../db');
const { Hata, uc, yonetici, KLASOR } = require('./63-sozlesme').ortak;
const DOSYA = path.join(KLASOR, 'mesai.json'), SAAT = 3600e3, GUN = 864e5;
const VARSAYILAN = { bas: 9, son: 18, gunler: [0, 1, 2, 3, 4, 5, 6], tatiller: [], vardiya: {}, projeGrup: {} };
let bellek = null;
const ayar = () => { if (!bellek) { try { bellek = { ...VARSAYILAN, ...JSON.parse(fs.readFileSync(DOSYA, 'utf8')) }; } catch { bellek = { ...VARSAYILAN }; } } return bellek; };
const yaz = a => { fs.writeFileSync(DOSYA, JSON.stringify(a), { mode: 0o600 }); bellek = a; };
const yerel = an => new Date(an + 3 * SAAT), gunStr = an => yerel(an).toISOString().slice(0, 10), saat = an => { const y = yerel(an); return y.getUTCHours() + y.getUTCMinutes() / 60; };
const gunBasi = an => { const y = yerel(an); return Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate()) - 3 * SAAT; };
/** O gün çalışılıyor mu (hafta günü açık ve tatil değil) */
const gunAcik = an => { const a = ayar(); return a.gunler.includes(yerel(an).getUTCDay()) && !a.tatiller.includes(gunStr(an)); };
/** Şu an mesai içinde mi */
const acik = an => { const a = ayar(), s = saat(an); return gunAcik(an) && s >= a.bas && s < a.son; };
/** O günün mesai başlangıcı */
const gunBas = an => gunBasi(an) + ayar().bas * SAAT;
/** Mesai içindeyse şimdi; değilse bir sonraki mesai başlangıcı */
function sonrakiAcilis(an) { if (acik(an)) return an; for (let i = 0, x = gunBasi(an); i < 60; i++, x += GUN) if (gunAcik(x) && gunBas(x) > an) return gunBas(x); return gunBas(an + GUN); }
/** Kişi şu an çalışıyor mu: mesai açık ve (vardiyası tanımlıysa) vardiya saatinde */
const vardiyada = (id, an) => { const v = ayar().vardiya[String(id)], s = saat(an); return !v || (s >= v.bas && s < v.son); };
const kisiAcik = (id, an) => acik(an) && vardiyada(id, an);
/** Projeye özel danışman grubu (tanımlı değilse null) */
const grup = pid => { const g = ayar().projeGrup[String(pid || '')]; return Array.isArray(g) && g.length ? g : null; };
const SAATLER = Array.from({ length: 33 }, (_, i) => 6 + i / 2); // 06.00–22.00, yarım saat adımlı
const saatOku = (v, ad) => { const n = Number(v); if (!SAATLER.includes(n)) throw new Hata(422, `${ad} için geçerli bir saat seçin.`); return n; };
const yetkili = fn => uc(c => { let sy = false; try { sy = require('./69-takip').arac.satisYon().some(x => x.id === c.u.id); } catch { /* yok */ } if (!yonetici(c.u) && !sy) throw new Hata(403, 'Bu ayarı yalnız yönetici ve satış yöneticisi değiştirebilir.'); return fn(c); });
const gorunum = () => { const a = ayar(); return { bas: a.bas, son: a.son, gunler: a.gunler, tatiller: [...a.tatiller].sort(), vardiya: a.vardiya, projeGrup: a.projeGrup, saatler: SAATLER }; };
module.exports = [
  ['GET', '/mesai', uc(({ ok }) => ok(gorunum()))],
  ['PUT', '/mesai', uc(({ b, u, ok }) => {
    if (!yonetici(u)) throw new Hata(403, 'Çalışma takvimini yalnız yönetici değiştirebilir.'); const bas = saatOku(b.bas, 'Başlangıç'), son = saatOku(b.son, 'Bitiş'); if (son <= bas) throw new Hata(422, 'Bitiş saati başlangıçtan sonra olmalı.');
    const gunler = [...new Set((Array.isArray(b.gunler) ? b.gunler : []).map(Number))].filter(g => g >= 0 && g <= 6); if (!gunler.length) throw new Hata(422, 'En az bir çalışma günü seçin.');
    const ham = Array.isArray(b.tatiller) ? b.tatiller : String(b.tatiller || '').split(/[\s,;]+/), tatiller = []; for (const t of ham.map(x => String(x).trim()).filter(Boolean)) { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(t), g = m ? `${m[3]}-${m[2]}-${m[1]}` : t; if (!/^\d{4}-\d{2}-\d{2}$/.test(g) || Number.isNaN(Date.parse(g))) throw new Hata(422, `Tatil tarihi anlaşılamadı: ${t}. Gün.ay.yıl biçiminde yazın (ör. 01.01.2027).`); tatiller.push(g); }
    yaz({ ...ayar(), bas, son, gunler, tatiller: [...new Set(tatiller)].slice(0, 200) }); return ok(gorunum());
  })],
  ['PUT', '/mesai/vardiya/:user', yetkili(({ p, b, ok }) => {
    const k = D.al('users', p.user); if (!k) throw new Hata(404, 'Kişi bulunamadı.'); const a = ayar(), v = { ...a.vardiya };
    if (b.bas == null || b.bas === '') delete v[k.id]; else { const bas = saatOku(b.bas, 'Vardiya başlangıcı'), son = saatOku(b.son, 'Vardiya bitişi'); if (son <= bas) throw new Hata(422, 'Vardiya bitişi başlangıçtan sonra olmalı.'); v[k.id] = { bas, son }; }
    yaz({ ...a, vardiya: v }); return ok(gorunum());
  })],
  ['PUT', '/mesai/proje-grup/:proje', yetkili(({ p, b, ok }) => {
    if (!D.al('projects', p.proje)) throw new Hata(404, 'Proje bulunamadı.'); const a = ayar(), g = { ...a.projeGrup }, l = [...new Set((Array.isArray(b.kisiler) ? b.kisiler : []).map(String))].filter(id => { const k = D.al('users', id); return k && k.is_active !== false; }).slice(0, 50);
    if (l.length) g[p.proje] = l; else delete g[p.proje]; yaz({ ...a, projeGrup: g }); return ok(gorunum());
  })],
];
module.exports.mesai = { ayar, acik, gunAcik, gunBas, sonrakiAcilis, kisiAcik, vardiyada, grup, gunBasi };
