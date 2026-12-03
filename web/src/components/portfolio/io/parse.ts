// Excel/CSV satırlarını ilan alanlarına çevirir: başlık eşleme, Türkçe sayı ve tarih çözme.
// Buradaki sütun düzeni dışa alınan dosya ve örnek dosyayla aynıdır (dışa alınan dosya temiz geri aktarılır).

export type Cell = string | number | boolean | Date | null | undefined;
export type Field =
  | 'ref' | 'title' | 'category' | 'deal' | 'price' | 'district' | 'neighborhood' | 'rooms' | 'area'
  | 'published_at' | 'active' | 'owner' | 'url' | 'description';
// Sunucuya giden satır: row = dosyadaki satır numarası (başlık 1. satır)
export type ImportRow = { row: number } & Partial<Record<Field, string | number>>;
export type ExportRow = {
  ref: string; title: string; category: string; deal: string; price: number | null; district: string | null;
  neighborhood: string | null; rooms: string | null; area: number | null; published_at: string | null; active: number;
  owner: string | null; url: string | null; description: string | null;
};

// Dosyadaki sütunlar (sıra, başlık, genişlik). aliases: tanınan diğer başlıklar (önce yazılan önceliklidir)
export const COLUMNS: { field: Field; header: string; width: number; aliases: string[] }[] = [
  { field: 'ref', header: 'İlan No', width: 16, aliases: ['ilan numarası', 'ilan kodu', 'portföy no', 'referans', 'referans kodu', 'ref', 'external_id', 'kod', 'no'] },
  { field: 'title', header: 'Başlık', width: 44, aliases: ['ilan başlığı', 'title'] },
  { field: 'category', header: 'İlan Türü', width: 12, aliases: ['kategori', 'tür', 'emlak türü', 'category', 'property_type', 'emlak tipi'] },
  { field: 'deal', header: 'İşlem', width: 11, aliases: ['işlem türü', 'satılık/kiralık', 'deal', 'transaction_type'] },
  { field: 'price', header: 'Fiyat', width: 15, aliases: ['fiyat (tl)', 'fiyat tl', 'satış fiyatı', 'tutar', 'price'] },
  { field: 'district', header: 'İlçe', width: 16, aliases: ['bölge', 'district'] },
  { field: 'neighborhood', header: 'Mahalle', width: 20, aliases: ['semt', 'neighborhood'] },
  { field: 'rooms', header: 'Oda Sayısı', width: 11, aliases: ['oda', 'rooms'] },
  { field: 'area', header: 'm² (Net)', width: 10, aliases: ['net m²', 'm²', 'metrekare', 'alan', 'area', 'area_m2', 'm² (brüt)', 'brüt m²'] },
  { field: 'published_at', header: 'İlan Tarihi', width: 13, aliases: ['yayın tarihi', 'tarih', 'published_at'] },
  { field: 'active', header: 'Durum', width: 9, aliases: ['status', 'aktif', 'yayında'] },
  { field: 'owner', header: 'Danışman', width: 22, aliases: ['danışman adı', 'danışman e-posta', 'danışman eposta', 'sorumlu', 'e-posta', 'eposta', 'email', 'owner'] },
  { field: 'url', header: 'URL', width: 34, aliases: ['link', 'bağlantı', 'ilan linki', 'ilan adresi', 'source_url'] },
  { field: 'description', header: 'Açıklama', width: 50, aliases: ['description', 'notlar', 'not'] },
];
export const headerOf = (f: Field) => COLUMNS.find((c) => c.field === f)!.header;

export const CATEGORY_LABELS: Record<string, string> = { konut: 'Konut', ticari: 'Ticari', arazi: 'Arazi' };
export const DEAL_LABELS: Record<string, string> = { satilik: 'Satılık', kiralik: 'Kiralık' };

// Örnek dosyadaki satırlar: kullanıcı silmeyi unutursa aktarılmaz
export const SAMPLE_REFS = ['ORNEK-1', 'ORNEK-2'];
export const SAMPLE_ROWS: ExportRow[] = [
  { ref: SAMPLE_REFS[0], title: 'Örnek: Ayrancı’da 3+1 daire', category: 'konut', deal: 'satilik', price: 4250000, district: 'Çankaya', neighborhood: 'Ayrancı', rooms: '3+1', area: 120, published_at: null, active: 1, owner: null, url: 'https://ornek.com/ilan/1', description: 'Bu satır örnektir; silebilir ya da üzerine yazabilirsiniz.' },
  { ref: SAMPLE_REFS[1], title: 'Örnek: Kızılay’da kiralık dükkân', category: 'ticari', deal: 'kiralik', price: 40000, district: 'Çankaya', neighborhood: 'Kızılay', rooms: null, area: 80, published_at: null, active: 1, owner: null, url: null, description: null },
];

// "m² (Net)" → "m2net", "İlan No" → "ilanno": harf büyüklüğü, Türkçe harf, boşluk ve işaret farkı yok sayılır
export const fold = (s: unknown) => String(s ?? '').replace(/[İIı]/g, 'i').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

const pad = (n: number) => String(n).padStart(2, '0');
const isEmpty = (v: Cell) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

// "1.250.000", "1.250.000,50", "1,250,000.50", "3,5", "25 000 ₺" → sayı; anlaşılmazsa null
// Tek virgül + tam üç hane ("25,000") iki türlü okunabilir (İngilizce binlik / Türkçe ondalık): commaThousands verilirse
// binlik sayılır (fiyatta üç ondalık hane olmaz), verilmezse tahmin edilmez (sunucu o satır için hata döner). Sunucuyla aynı kural
export function parseTrNumber(v: Cell, commaThousands = false): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let s = v.replace(/[\s ]/g, '').replace(/(₺|tl|try|m²|m2)$/i, '').replace(/^₺/, '');
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', '');
  else if (/^[+-]?[1-9]\d{0,2},\d{3}$/.test(s)) { if (!commaThousands) return null; s = s.replace(',', ''); }
  else if (comma >= 0) s = /^[+-]?\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replaceAll(',', '') : s.replace(',', '.');
  else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replaceAll('.', '');
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

// Tarih hücresi → "YYYY-MM-DD": Excel tarihi, Excel gün sayısı, 05.01.2026, 5/1/26, 2026-01-05
export function parseDay(v: Cell): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10); // Excel tarihleri UTC gece yarısı gelir
  if (typeof v === 'number' || (typeof v === 'string' && /^\d{5}(\.\d+)?$/.test(v.trim()))) {
    const n = Number(v);
    return n > 20000 && n < 80000 ? new Date(Math.round((n - 25569) * 86400e3)).toISOString().slice(0, 10) : null;
  }
  const s = String(v ?? '').trim();
  let m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(s);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(s);
  if (m && s.length === 10) return s;
  if (m) { // tam zaman (UTC) → Türkiye günü
    const t = new Date(`${s.replace(' ', 'T').replace(/Z$/, '')}Z`).getTime();
    return Number.isFinite(t) ? new Date(t + 3 * 3600e3).toISOString().slice(0, 10) : null;
  }
  return null;
}

// Hücreyi yazıya çevirir (sayı olarak yazılmış ilan no: 12345678 → "12345678")
const text = (v: Cell) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'number' ? (Number.isInteger(v) ? v.toFixed(0) : String(v)) : String(v ?? '').trim());

// Sunucunun sakladığı en uzun yazı (fazlası zaten kesilir): uzun açıklamalar gönderiyi boşuna büyütmesin.
// İlan no kesilmez sayılır (40'tan uzunsa sunucu o satırı hata olarak bildirir); bağlantı kesilirse bozulacağı için sınırı geniştir
const MAX_TEXT: Record<Field, number> = {
  ref: 100, title: 300, category: 60, deal: 60, price: 60, district: 80, neighborhood: 80, rooms: 12, area: 60,
  published_at: 60, active: 60, owner: 200, url: 2000, description: 4000,
};
const clip = (field: Field, s: string) => s.slice(0, MAX_TEXT[field]);

// CSV metnini satırlara böler: ; ya da , ayırıcı, çift tırnaklı alanlar ("" = tırnak), alan içinde satır sonu, BOM
export function parseCsv(input: string): string[][] {
  const src = input.replace(/^﻿/, '');
  const first = src.slice(0, src.search(/\r?\n/) === -1 ? src.length : src.search(/\r?\n/));
  const count = (ch: string) => first.replace(/"[^"]*"/g, '').split(ch).length - 1;
  const sep = count(';') >= count(',') && count(';') > 0 ? ';' : count('\t') > count(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false, wasQuoted = false;
  const endField = () => {
    // Excel'in formül koruması için başa eklenen tek tırnak atılır ('=A1 → =A1 yazısı)
    row.push(wasQuoted ? field : field.trim().replace(/^'(?=[=+\-@])/, ''));
    field = ''; wasQuoted = false;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch;
    } else if (ch === '"' && field.trim() === '') { quoted = true; wasQuoted = true; field = ''; }
    else if (ch === sep) endField();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      endField(); rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { endField(); rows.push(row); }
  return rows;
}

// CSV dosyasını okur: UTF-8 değilse (eski Excel) Türkçe Windows kodlaması denenir
export function decodeCsv(buf: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { /* UTF-8 değil */ }
  try { return new TextDecoder('windows-1254').decode(buf); } catch { return new TextDecoder().decode(buf); }
}

export type Parsed = {
  rows: ImportRow[];
  mapped: { field: Field; header: string }[]; // tanınan sütunlar (dosyadaki başlığıyla)
  ignored: string[]; // tanınmayan / kullanılmayan sütun başlıkları
  emptyRows: number; // atlanan boş satır
  sampleRows: number; // atlanan örnek satır
  missing: Field[]; // dosyada olmayan zorunlu sütunlar
};

export function mapTable(table: Cell[][]): Parsed {
  const headerIndex = table.findIndex((r) => r.some((c) => !isEmpty(c)));
  if (headerIndex < 0) throw new Error('Dosya boş görünüyor.');
  const headers = table[headerIndex].map((h) => text(h));
  const folded = headers.map(fold);

  // Her alan için önce asıl başlık, sonra diğer adlar aranır; bir sütun yalnızca bir alana bağlanır
  const used = new Map<number, Field>();
  for (const col of COLUMNS) {
    for (const name of [col.header, ...col.aliases]) {
      const i = folded.findIndex((h, idx) => h !== '' && h === fold(name) && !used.has(idx));
      if (i >= 0) { used.set(i, col.field); break; }
    }
  }
  const mapped = [...used.entries()].sort((a, b) => a[0] - b[0]).map(([i, field]) => ({ field, header: headers[i] }));
  const ignored = headers.filter((h, i) => h !== '' && !used.has(i));
  const has = new Set(used.values());
  const missing = (['ref'] as Field[]).filter((f) => !has.has(f));

  const rows: ImportRow[] = [];
  let emptyRows = 0, sampleRows = 0;
  table.slice(headerIndex + 1).forEach((cells, offset) => {
    const out: ImportRow = { row: headerIndex + offset + 2 };
    let filled = 0;
    for (const [i, field] of used) {
      const v = cells[i];
      if (isEmpty(v)) continue;
      filled++;
      if (field === 'price' || field === 'area') {
        // Çözülemeyen değer olduğu gibi gider; sunucu o satır için anlaşılır bir hata döner
        out[field] = parseTrNumber(v, field === 'price') ?? clip(field, text(v));
      } else if (field === 'published_at') out[field] = parseDay(v) ?? clip(field, text(v));
      else if (field === 'active' && typeof v === 'boolean') out[field] = v ? 'Aktif' : 'Pasif';
      else out[field] = clip(field, text(v));
    }
    if (!filled) { emptyRows++; return; }
    if (typeof out.ref === 'string' && SAMPLE_REFS.includes(out.ref.toUpperCase())) { sampleRows++; return; }
    rows.push(out);
  });
  return { rows, mapped, ignored, emptyRows, sampleRows, missing };
}

const trDayOf = (sqlUtc: string) => {
  const ms = new Date(`${sqlUtc.length <= 10 ? `${sqlUtc} 00:00:00` : sqlUtc}Z`.replace(' ', 'T')).getTime();
  return Number.isFinite(ms) ? new Date(ms + 3 * 3600e3).toISOString().slice(0, 10) : '';
};
// İlan satırı → dosya hücreleri (COLUMNS sırasıyla). Tarih gün.ay.yıl yazısı olarak yazılır
export function toCells(r: ExportRow): (string | number | null)[] {
  const day = r.published_at ? trDayOf(r.published_at) : '';
  const values: Record<Field, string | number | null> = {
    ref: r.ref, title: r.title, category: CATEGORY_LABELS[r.category] ?? r.category, deal: DEAL_LABELS[r.deal] ?? r.deal,
    price: r.price, district: r.district, neighborhood: r.neighborhood, rooms: r.rooms, area: r.area,
    published_at: day ? `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}` : null,
    active: r.active ? 'Aktif' : 'Pasif', owner: r.owner, url: r.url, description: r.description,
  };
  return COLUMNS.map((c) => values[c.field]);
}
