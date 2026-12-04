import type { Listing } from '../../../types';

// Formdaki alanlar (hata mesajları ve "ilk hatalı alana git" bu adlarla çalışır)
export type Field = 'title' | 'price' | 'district' | 'neighborhood' | 'area' | 'rooms' | 'day' | 'url' | 'ref' | 'user_id';
export type Errors = Partial<Record<Field, string>>;
// Ekrandaki sıra: ilk hatalı alan buna göre bulunur
export const FIELD_ORDER: Field[] = ['title', 'price', 'district', 'neighborhood', 'area', 'rooms', 'ref', 'user_id', 'day', 'url'];
// "Diğer bilgiler" bölümünde duran alanlar (hata varsa bölüm kendiliğinden açılır)
export const EXTRA_FIELDS: Field[] = ['ref', 'user_id', 'day', 'url'];
export const fieldId = (f: Field) => `ilan-${f}`;

// "sahibinden.com/ilan/1" gibi yazılan adresin başına https:// eklenir
export const normalizeUrl = (raw: string | null | undefined) => {
  const url = (raw ?? '').trim();
  return url && !/^[a-z][a-z0-9+.-]*:/i.test(url) ? `https://${url}` : url;
};

export function validate(draft: Partial<Listing>, day: string, today: string, opts: { editing: boolean; dayChanged: boolean }): Errors {
  const e: Errors = {};
  if (!draft.title?.trim()) e.title = 'İlana kısa bir başlık yazın';
  if (draft.price != null && !(draft.price >= 0)) e.price = 'Fiyat eksi olamaz';
  if (draft.area != null && !(draft.area > 0)) e.area = 'm² sıfırdan büyük olmalı';
  if (opts.editing && !draft.ref?.trim()) e.ref = 'İlan no boş bırakılamaz';
  if (day && opts.dayChanged) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) e.day = 'Geçerli bir tarih seçin';
    else if (day > today) e.day = 'Yayın tarihi gelecekte olamaz';
  }
  const url = normalizeUrl(draft.url);
  if (url && (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url))) e.url = 'Bağlantı bir internet adresi olmalı (örn. https://sahibinden.com/ilan/123)';
  return e;
}

// Sunucudan dönen hata hangi alanla ilgiliyse onun yanında da gösterilir
export function fieldOfServerError(message: string): Field | null {
  if (/fiyat/i.test(message)) return 'price';
  if (/m²/.test(message)) return 'area';
  if (/bağlantı/i.test(message)) return 'url';
  if (/yayın tarihi/i.test(message)) return 'day';
  if (/danışman/i.test(message)) return 'user_id';
  if (/başlık/i.test(message)) return 'title';
  return null;
}
