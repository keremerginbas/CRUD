// Pazar sayfasının ortak türleri ve yazıları
import { SPECIALTY_COLORS, SPECIALTY_LABELS } from '../../specialties';
import type { Region } from '../../types';

export type Follow = { favorite: boolean; note: string | null; remind_at: string | null };
export type MarketRow = {
  id: number; source: string; source_ref: string; url: string | null; title: string;
  deal: 'satilik' | 'kiralik'; category: 'konut' | 'ticari' | 'arazi' | 'diger';
  seller_type: 'sahibinden' | 'ofis' | 'insaat' | 'banka' | 'bilinmiyor';
  city: string | null; district: string | null; neighborhood: string | null; rooms: string | null; area: number | null;
  price: number | null; currency: string; first_price: number | null; status: 'aktif' | 'pasif';
  first_seen_at: string; last_seen_at: string; removed_at: string | null; relisted_count: number;
  details: Record<string, string>; age_days: number; per_m2: number | null; price_delta_pct: number | null;
  last_price_change_at: string | null; district_avg_m2: number | null; pos_pct: number | null; follow: Follow | null; signals: string[];
  thumb_url: string | null; // kapak görselinin süreli adresi (yoksa null)
};
// Danışmanın görebildiği kapsam: yöneticilerde restricted=false; bölgesi olmayan danışmanda no_region=true
export type MarketScope = { restricted: boolean; regions: Region[]; no_region: boolean };
export type MarketPlace = { city: string | null; district: string; neighborhood: string | null; count: number };
// "Çankaya · Çukurambar" (mahalle yoksa yalnızca ilçe)
export const regionLabel = (r: Region) => [r.district, r.neighborhood].filter(Boolean).join(' · ');
export type MarketDetail = MarketRow & { prices: { id: number; price: number; seen_at: string }[]; similar: MarketRow[] };
export type MarketSummary = {
  total_active: number; new_7d: number; removed_7d: number;
  signals: Record<'yeni' | 'dusen' | 'artan' | 'yeniden' | 'yorgun' | 'ort_alti' | 'takip', number>;
  districts: { district: string; count: number; avg_m2: number; median_m2: number }[];
  sources: string[]; last_ingest_at: string | null; ingest_enabled: boolean; thumbs: number;
} & MarketScope;
export type Valuation = { enough: false; count: number } | {
  enough: true; count: number; outliers: number; level: 'mahalle' | 'ilce';
  per_m2: { low: number; mid: number; high: number }; price: { low: number; mid: number; high: number } | null;
  comps: { id: number; title: string; price: number; area: number; per_m2: number; status: 'aktif' | 'pasif'; age_days: number; url: string | null; thumb_url: string | null }[];
  // Danışmanda: hesaba giren ama bölgesi dışında olduğu için listede gösterilmeyen ilan sayısı
  hidden_comps?: number;
};

export const CATEGORY_LABELS: Record<MarketRow['category'], string> = { ...SPECIALTY_LABELS, diger: 'Diğer' };
export const CATEGORY_COLORS: Record<MarketRow['category'], string> = { ...SPECIALTY_COLORS, diger: 'gray' };
export const DEAL_LABELS = { satilik: 'Satılık', kiralik: 'Kiralık' } as const;
export const SELLER_LABELS: Record<MarketRow['seller_type'], string> = {
  sahibinden: 'Sahibinden', ofis: 'Emlak ofisi', insaat: 'İnşaat firması', banka: 'Banka', bilinmiyor: 'Bilinmiyor',
};
const SOURCE_LABELS: Record<string, string> = { sahibinden: 'Sahibinden', hepsiemlak: 'Hepsiemlak', emlakjet: 'Emlakjet', elle: 'Elle eklendi', csv: 'Dosyadan' };
export const sourceLabel = (s: string) => SOURCE_LABELS[s] ?? s;
export const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export const money = (n: number | null, currency = 'TRY') => (n == null ? '' : `${n.toLocaleString('tr-TR')} ${currency === 'TRY' ? '₺' : currency}`);
export const ageText = (days: number) => (days <= 0 ? 'Bugün eklendi' : `${days} gündür yayında`);
export const placeText = (l: Pick<MarketRow, 'city' | 'district' | 'neighborhood'>) => [l.neighborhood, l.district, l.city].filter(Boolean).join(', ');
export const sizeText = (l: Pick<MarketRow, 'rooms' | 'area'>) => [l.rooms, l.area ? `${l.area.toLocaleString('tr-TR')} m²` : null].filter(Boolean).join(' · ');
// Bölge ortalamasına göre konum: ucuzsa yeşil, pahalıysa kırmızı
export function positionText(pos: number | null) {
  if (pos == null) return null;
  const pct = Math.round(Math.abs(pos));
  if (pct < 1) return { label: 'Bölge ortalamasında', color: 'gray' };
  return pos < 0 ? { label: `Bölge ort. %${pct} altında`, color: 'lime' } : { label: `Bölge ort. %${pct} üstünde`, color: 'red' };
}
