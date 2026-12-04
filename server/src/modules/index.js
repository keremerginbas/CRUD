// Ek modüller: her biri kendi uçlarını kaydeder. ctx: app.js'teki ortak yardımcılar
// (db, q, auth, manager, admin, MANAGER_ROLES, SPECIALTIES, CALL_VIEW, me, normalizePhone, getSettings, listingById ...)
import { register as today } from './today.js';
import { register as portfolio } from './portfolio.js';
import { register as buyers } from './buyers.js';
import { register as market } from './market.js';
import { createMedia } from './media.js';
import { register as listingIo } from './listing-io.js';
import { register as shares } from './shares.js';
import { register as reports } from './reports.js';
import { register as geo } from './geo.js';

// Türkiye saatiyle gün (YYYY-MM-DD) ve SQL'de aynı dönüşüm
export const trDay = (d = new Date()) => new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
export const TR_DATE = (col) => `date(${col}, '+3 hours')`;

export function registerModules(app, ctx) {
  // ctx.media: görsel saklama ve imzalı adres (bkz. media.js); modüller fotoğraf işlerinde bunu kullanır
  ctx.media = createMedia(ctx);
  ctx.media.register(app);
  // listing-io: Excel aktarma · shares: ilan paylaşım bağlantısı ve dijital kartvizit · reports: fiyat belirleme raporu
  // (market, ctx.valuate'i reports'tan önce tanımlar)
  // geo: il / ilçe / mahalle listesi (üye ol formu ve bölge seçimi); ctx.geo'yu tanımlar
  for (const register of [geo, today, listingIo, portfolio, buyers, market, shares, reports]) register(app, ctx);
}
