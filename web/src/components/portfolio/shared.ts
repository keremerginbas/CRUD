import type { Call, Listing } from '../../types';

// Sunucunun /api/portfolio satırı: ilan + hesaplanan sağlık bilgileri
export type PortfolioRow = Listing & {
  deal: 'satilik' | 'kiralik';
  age_days: number; first_price: number | null; price_changes: number; last_price_change_at: string | null;
  price_delta_pct: number | null; per_m2: number | null; calls_30d: number;
  market_avg_m2: number | null; market_pos_pct: number | null; health: number | null; flags: string[];
  cover_url?: string | null; photo_count?: number; // kapak fotoğrafının küçük kopyası ve fotoğraf sayısı
};
// İlan fotoğrafı: adresler süreli ve imzalıdır, sunucudan geldiği gibi kullanılır (position 0 = kapak)
export type ListingPhoto = { id: number; url: string; thumb_url: string; position: number };
export const PHOTO_LIMIT = 12;
export type PortfolioSummary = {
  active: number; closed: number; avg_age: number | null; avg_health: number | null; flagged: number; total_value: number;
  aging: { label: string; count: number }[];
  by_category: { category: Listing['category']; satilik: number; kiralik: number }[];
};
export type ListingHistoryData = {
  listing: PortfolioRow;
  prices: { price: number; changed_at: string; user_name: string | null }[];
  calls: (Call & { user_id: number | null })[]; // user_id: görüşmeyi yapan danışman
  photos?: ListingPhoto[];
};

export const DEAL_LABELS = { satilik: 'Satılık', kiralik: 'Kiralık' } as const;
export const CLOSE_REASONS = [
  { value: 'satildi', label: 'Satıldı' }, { value: 'kiralandi', label: 'Kiralandı' }, { value: 'cekildi', label: 'Yayından çekildi' },
];
export const closeReasonLabel = (v?: string | null) => CLOSE_REASONS.find((r) => r.value === v)?.label ?? 'Kapalı';

// Sağlık puanının rengi: 80+ iyi, 60-79 izlenmeli, altı dikkat ister
export const healthColor = (h: number | null) => (h == null ? 'gray' : h >= 80 ? 'lime' : h >= 60 ? 'yellow' : 'red');

// Sunucu saati (UTC) → Türkiye günü (YYYY-MM-DD) ve tersi (o günün Türkiye gece yarısı, UTC yazımıyla)
// Tarih bozuksa boş döner (sayfa çökmesin)
export const trDayOf = (sqlUtc: string) => {
  const ms = new Date(`${sqlUtc.length <= 10 ? `${sqlUtc} 00:00:00` : sqlUtc}Z`.replace(' ', 'T')).getTime();
  return Number.isFinite(ms) ? new Date(ms + 3 * 3600e3).toISOString().slice(0, 10) : '';
};
export const trDayToUtc = (day: string) => new Date(`${day}T00:00:00+03:00`).toISOString().slice(0, 19).replace('T', ' ');
export const shortDay = (sqlUtc: string) => { const d = trDayOf(sqlUtc); return d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '—'; };

const compact = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });
export const compactPrice = (n: number) => `${compact.format(n)} ₺`;
export const pctText = (n: number) => `%${Math.abs(n).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;
