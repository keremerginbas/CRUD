import { SPECIALTY_LABELS, type Specialty } from '../../specialties';

export type BuyerStatus = 'aktif' | 'buldu' | 'vazgecti';
export type Deal = 'satilik' | 'kiralik';
// Sunucunun /api/buyers satırı: alıcı + aradığı ev
export type Buyer = {
  id: number; contact_id: number | null; owner_id: number | null; owner_name: string | null;
  name: string; phone: string | null; deal: Deal; category: Specialty;
  districts: string | null; rooms: string | null;
  price_min: number | null; price_max: number | null; area_min: number | null; area_max: number | null;
  note: string | null; status: BuyerStatus; next_follow_at: string | null; created_at: string; updated_at: string;
  match_count?: number; follow_due: boolean;
};
export type MatchState = 'paylasildi' | 'ilgilendi' | 'ilgilenmedi';
export type MatchKind = 'listing' | 'market';
// Alıcıya uyan ilan (ofis ya da pazar): puan, gerekçeler ve alıcının tepkisi
export type MatchRow = {
  id: number; title: string; ref?: string; source?: string; url: string | null; user_name?: string | null;
  district: string | null; neighborhood: string | null; rooms: string | null; area: number | null;
  price: number | null; currency?: string; score: number; reasons: string[]; state: MatchState | null;
};
export type BuyerMatches = { buyer: Buyer; office: MatchRow[]; market: MatchRow[] };

export const DEAL_LABELS = { satilik: 'Satılık', kiralik: 'Kiralık' } as const;
export const STATUS_LABELS: Record<BuyerStatus, string> = { aktif: 'Arıyor', buldu: 'Buldu', vazgecti: 'Vazgeçti' };
export const STATUS_COLORS: Record<BuyerStatus, string> = { aktif: 'xre', buldu: 'lime', vazgecti: 'gray' };
export const MATCH_STATES: { value: MatchState; label: string; color: string }[] = [
  { value: 'paylasildi', label: 'Paylaştım', color: 'xre' },
  { value: 'ilgilendi', label: 'İlgilendi', color: 'lime' },
  { value: 'ilgilenmedi', label: 'İlgilenmedi', color: 'red' },
];
export const scoreColor = (s: number) => (s >= 90 ? 'lime' : s >= 75 ? 'yellow' : 'orange');
export const splitList = (s: string | null | undefined) => (s ? s.split(',').filter(Boolean) : []);

// 3.000.000 → "3M", 1.250.000 → "1,3M", 25.000 → "25.000"
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}M` : n.toLocaleString('tr-TR'));
function range(min: number | null, max: number | null, unit: string, fmt: (n: number) => string) {
  if (min != null && max != null) {
    // "3M–5M" yerine "3–5M": iki uç da milyonsa birim bir kez yazılır
    const a = fmt(min), b = fmt(max);
    return `${a.endsWith('M') && b.endsWith('M') ? a.slice(0, -1) : a}–${b} ${unit}`;
  }
  if (max != null) return `en çok ${fmt(max)} ${unit}`;
  if (min != null) return `en az ${fmt(min)} ${unit}`;
  return null;
}

// Alıcının aradığını kısa etiketlere çevirir: Satılık · Konut · Çankaya, Gölbaşı · 2+1, 3+1 · 3–5M ₺ · 90–140 m²
export const criteriaChips = (b: Buyer) => [
  DEAL_LABELS[b.deal], SPECIALTY_LABELS[b.category],
  splitList(b.districts).join(', '), b.category === 'konut' ? splitList(b.rooms).join(', ') : '',
  range(b.price_min, b.price_max, '₺', short), range(b.area_min, b.area_max, 'm²', (n) => n.toLocaleString('tr-TR')),
].filter((x): x is string => !!x);

const pad = (n: number) => String(n).padStart(2, '0');
// Tarih seçicinin yerel yazımı ("YYYY-MM-DD HH:MM:SS") ile sunucunun UTC yazımı arasında çeviri
export const toLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
export const utcToLocal = (sqlUtc: string) => toLocal(new Date(`${sqlUtc.replace(' ', 'T')}Z`));
export const localToIso = (local: string) => new Date(local.replace(' ', 'T')).toISOString();
// Hızlı takip: n gün sonra sabah 10:00
export const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(10, 0, 0, 0); return d; };
export const FOLLOW_DAYS = [3, 7, 15];
