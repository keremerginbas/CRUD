// Ek modüller: her biri kendi uçlarını kaydeder. ctx: app.js'teki ortak yardımcılar
// (db, q, auth, manager, admin, MANAGER_ROLES, SPECIALTIES, CALL_VIEW, me, normalizePhone, getSettings, listingById ...)
import { register as today } from './today.js';
import { register as portfolio } from './portfolio.js';
import { register as buyers } from './buyers.js';
import { register as market } from './market.js';

// Türkiye saatiyle gün (YYYY-MM-DD) ve SQL'de aynı dönüşüm
export const trDay = (d = new Date()) => new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
export const TR_DATE = (col) => `date(${col}, '+3 hours')`;

export function registerModules(app, ctx) {
  for (const register of [today, portfolio, buyers, market]) register(app, ctx);
}
