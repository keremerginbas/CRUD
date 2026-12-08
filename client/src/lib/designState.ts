/*
 * Tasarım editörünün tek durum nesnesi.
 * Editör, sepet, JSON dışa aktarma ve (yakında) yapay zekâ ile tasarım doldurma aynı tipi kullanır.
 * Dışarıdan gelen her veri `sanitizeDesign` üzerinden geçer; böylece geçersiz ölçü/renk/malzeme
 * editöre de sipariş kaydına da ulaşamaz.
 */
import { getProductBySlug, products, type BrandaProduct } from "@shared/catalog";

export type TextFont = "sans" | "serif" | "mono";

export type DesignState = {
  productSlug: string;
  /** Metre, 0.1 adımlı, ürünün min/max aralığında. */
  width: number;
  height: number;
  /** #rrggbb */
  color: string;
  /** 0.15 – 1 */
  opacity: number;
  /** En fazla 80 karakter. */
  text: string;
  /** #rrggbb */
  textColor: string;
  textFont: TextFont;
  /** 0.16 – 1.2. Harf yüksekliği = textSize × 0.5 × brandanın kısa kenarı. */
  textSize: number;
  /** -2 – 2. 0 merkez, ±2 brandanın kenarı. */
  textX: number;
  textY: number;
  /** Ürünün `materials` listesinden biri. */
  material: string;
  /** mm, tam sayı 3 – 12. */
  thickness: number;
  /** Tam sayı 1 – 100. */
  quantity: number;
  /** 0.2 – 2 */
  logoScale: number;
  /** -1 – 1 */
  logoX: number;
  logoY: number;
  /** Derece, -45 – 45. */
  logoRotation: number;
  windAnimation: boolean;
  /** Tüm branda yüzeyini kaplayan baskı görseli (ör. yapay zekâ üretimi). */
  printImageUrl: string | null;
};

/** Başka bir sayfa/asistan bu anahtara JSON yazarsa editör açılışta bir kez okur, uygular ve siler. */
export const PENDING_DESIGN_KEY = "brandan:pending-design";
/** Editör açıkken canlı uygulama: `window.dispatchEvent(new CustomEvent(APPLY_DESIGN_EVENT, { detail: partial }))`. */
export const APPLY_DESIGN_EVENT = "brandan:apply-design";

export const DESIGN_LIMITS = {
  opacity: { min: 0.15, max: 1, step: 0.05 },
  textSize: { min: 0.16, max: 1.2, step: 0.02 },
  textPosition: { min: -2, max: 2, step: 0.1 },
  thickness: { min: 3, max: 12, step: 1 },
  quantity: { min: 1, max: 100 },
  logoScale: { min: 0.2, max: 2, step: 0.1 },
  logoPosition: { min: -1, max: 1, step: 0.05 },
  logoRotation: { min: -45, max: 45, step: 1 },
  textLength: 80,
} as const;

export const TEXT_FONTS: Record<TextFont, { label: string; family: string; weight: number }> = {
  sans: { label: "Düz", family: '"Manrope", "Segoe UI", "Helvetica Neue", Arial, sans-serif', weight: 800 },
  serif: { label: "Tırnaklı", family: 'Georgia, "Times New Roman", "DejaVu Serif", serif', weight: 700 },
  mono: { label: "Daktilo", family: '"Courier New", "DejaVu Sans Mono", ui-monospace, monospace', weight: 700 },
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SHORT_HEX_COLOR = /^#[0-9a-f]{3}$/i;
const MAX_URL_LENGTH = 2048;
const MAX_DATA_URL_LENGTH = 4_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.trim().replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function numberIn(value: unknown, min: number, max: number, fallback: number, decimals = 2): number {
  const parsed = toNumber(value);
  return roundTo(clamp(parsed ?? fallback, min, max), decimals);
}

/** Ölçüyü 0.1 m adımına yuvarlar; yuvarlama sınırı aşarsa içeride kalan en yakın adıma çeker. */
export function clampSize(value: number, min: number, max: number): number {
  const lowest = Math.ceil(roundTo(min * 10, 6)) / 10;
  const highest = Math.floor(roundTo(max * 10, 6)) / 10;
  return clamp(roundTo(value, 1), lowest, highest);
}

/** Geçerli bir #rrggbb döndürür (küçük harf); #rgb genişletilir, geçersizse null. */
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (HEX_COLOR.test(trimmed)) return trimmed.toLowerCase();
  if (SHORT_HEX_COLOR.test(trimmed)) {
    const short = trimmed.toLowerCase();
    const r = short.charAt(1);
    const g = short.charAt(2);
    const b = short.charAt(3);
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

/** Açık zeminde koyu, koyu zeminde açık yazı rengi önerir. */
export function contrastTextColor(hex: string): string {
  const color = normalizeHexColor(hex) ?? "#000000";
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#111827" : "#ffffff";
}

function sanitizeImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = value.trim();
  if (!url) return null;
  if (/^data:image\/(png|jpeg|webp);base64,/i.test(url)) {
    return url.length <= MAX_DATA_URL_LENGTH ? url : null;
  }
  if (url.length > MAX_URL_LENGTH) return null;
  if (/^https?:\/\//i.test(url) || /^blob:/i.test(url)) return url;
  // Aynı kaynaktan göreli yol ("/uploads/…"); protokol-göreli "//" kabul edilmez.
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return null;
}

function sanitizeText(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, " ");
  return Array.from(cleaned).slice(0, DESIGN_LIMITS.textLength).join("");
}

export function defaultDesignFor(product: BrandaProduct): DesignState {
  const color = normalizeHexColor(product.colors[0]) ?? "#dc2626";
  return {
    productSlug: product.slug,
    width: clampSize(3, product.minWidth, product.maxWidth),
    height: clampSize(2, product.minHeight, product.maxHeight),
    color,
    opacity: 1,
    text: "BRANDAN",
    textColor: contrastTextColor(color),
    textFont: "sans",
    textSize: 0.36,
    textX: 0,
    textY: 0,
    material: product.materials[0],
    thickness: 5,
    quantity: 1,
    logoScale: 1,
    logoX: 0,
    logoY: 0,
    logoRotation: 0,
    windAnimation: false,
    printImageUrl: null,
  };
}

/**
 * Güvenilmeyen bir girdiyi (sessionStorage, yapay zekâ çıktısı, eski JSON dışa aktarımı) geçerli bir
 * DesignState'e çevirir. Eksik ya da geçersiz her alan, seçilen ürünün varsayılanıyla doldurulur.
 */
export function sanitizeDesign(partial: unknown, fallbackSlug?: string): DesignState {
  const input = isRecord(partial) ? partial : {};
  const product =
    (typeof input.productSlug === "string" ? getProductBySlug(input.productSlug) : undefined) ??
    (fallbackSlug ? getProductBySlug(fallbackSlug) : undefined) ??
    products[0];
  const base = defaultDesignFor(product);
  const limits = DESIGN_LIMITS;

  const color = normalizeHexColor(input.color) ?? base.color;
  const width = toNumber(input.width);
  const height = toNumber(input.height);
  const textFont = input.textFont;

  return {
    productSlug: product.slug,
    width: clampSize(width ?? base.width, product.minWidth, product.maxWidth),
    height: clampSize(height ?? base.height, product.minHeight, product.maxHeight),
    color,
    opacity: numberIn(input.opacity, limits.opacity.min, limits.opacity.max, base.opacity),
    text: sanitizeText(input.text, base.text),
    textColor: normalizeHexColor(input.textColor) ?? contrastTextColor(color),
    textFont: textFont === "sans" || textFont === "serif" || textFont === "mono" ? textFont : base.textFont,
    textSize: numberIn(input.textSize, limits.textSize.min, limits.textSize.max, base.textSize),
    textX: numberIn(input.textX, limits.textPosition.min, limits.textPosition.max, base.textX),
    textY: numberIn(input.textY, limits.textPosition.min, limits.textPosition.max, base.textY),
    material:
      typeof input.material === "string" && product.materials.includes(input.material)
        ? input.material
        : product.materials[0],
    thickness: numberIn(input.thickness, limits.thickness.min, limits.thickness.max, base.thickness, 0),
    quantity: numberIn(input.quantity, limits.quantity.min, limits.quantity.max, base.quantity, 0),
    logoScale: numberIn(input.logoScale, limits.logoScale.min, limits.logoScale.max, base.logoScale),
    logoX: numberIn(input.logoX, limits.logoPosition.min, limits.logoPosition.max, base.logoX),
    logoY: numberIn(input.logoY, limits.logoPosition.min, limits.logoPosition.max, base.logoY),
    logoRotation: numberIn(input.logoRotation, limits.logoRotation.min, limits.logoRotation.max, base.logoRotation, 0),
    windAnimation: typeof input.windAnimation === "boolean" ? input.windAnimation : base.windAnimation,
    printImageUrl: sanitizeImageUrl(input.printImageUrl),
  };
}

export type DesignAction =
  /** Alan(lar)ı günceller; ürün değişirse renk ve malzeme yeni ürünün varsayılanına döner. */
  | { type: "patch"; patch: Partial<DesignState> }
  /** Dışarıdan gelen (kısmi, güvenilmeyen) tasarımı mevcut tasarımın üzerine uygular. */
  | { type: "apply"; partial: unknown }
  | { type: "reset"; productSlug: string };

export function designReducer(state: DesignState, action: DesignAction): DesignState {
  switch (action.type) {
    case "patch": {
      const { patch } = action;
      const productChanged = patch.productSlug !== undefined && patch.productSlug !== state.productSlug;
      if (!productChanged) return sanitizeDesign({ ...state, ...patch }, state.productSlug);

      const nextProduct = getProductBySlug(patch.productSlug ?? "");
      if (!nextProduct) return state;
      const color = normalizeHexColor(nextProduct.colors[0]) ?? state.color;
      return sanitizeDesign(
        {
          ...state,
          color,
          textColor: state.textColor === contrastTextColor(state.color) ? contrastTextColor(color) : state.textColor,
          material: nextProduct.materials[0],
          ...patch,
        },
        state.productSlug,
      );
    }
    case "apply": {
      if (!isRecord(action.partial)) return state;
      const partial = action.partial;
      const merged: Record<string, unknown> = { ...state, ...partial };
      const productChanged = typeof partial.productSlug === "string" && partial.productSlug !== state.productSlug;
      if (productChanged) {
        // Ürün değiştiyse ve yeni değer verilmediyse eski ürünün renk/malzemesini taşımayız.
        if (partial.color === undefined) delete merged.color;
        if (partial.material === undefined) delete merged.material;
      }
      if (partial.color !== undefined && partial.textColor === undefined) delete merged.textColor;
      return sanitizeDesign(merged, state.productSlug);
    }
    case "reset": {
      const product = getProductBySlug(action.productSlug);
      return product ? defaultDesignFor(product) : state;
    }
    default:
      return state;
  }
}

/** Dosya adı için Türkçe karakterleri sadeleştirir. */
export function slugifyFileName(value: string): string {
  return (
    value
      .toLocaleLowerCase("tr-TR")
      .replace(/ğ/g, "g")
      .replace(/ü/g, "u")
      .replace(/ş/g, "s")
      .replace(/ı/g, "i")
      .replace(/ö/g, "o")
      .replace(/ç/g, "c")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "branda-tasarimi"
  );
}
