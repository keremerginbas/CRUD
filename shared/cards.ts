/**
 * Kartvizit ürünü: seçenekler, fiyat kuralı ve tasarım şablonları.
 * Fiyatı hem tasarım ekranı hem sunucu buradan hesaplar; fiyat değiştirmek
 * için yalnızca bu dosya düzenlenir.
 */

/**
 * ÖNEMLİ: Aşağıdaki fiyatlar örnek değerlerdir. Gerçek fiyatlar girilip bu
 * değer `true` yapılana kadar sitede fiyat gösterilmez ve kartvizit siparişi
 * alınmaz; müşteri tasarımını yapıp WhatsApp'tan teklif ister.
 */
export const CARD_ORDERS_OPEN = false;

export const CARD_PRODUCT = {
  id: 100,
  slug: "kartvizit",
  name: "Kartvizit",
  /** Bitmiş ölçü (mm). */
  widthMm: 85,
  heightMm: 55,
  /** Kesim için her kenarda bırakılan taşma payı (mm). */
  bleedMm: 3,
  /** Baskı dosyasının çözünürlüğü. */
  dpi: 300,
} as const;

export const CARD_QUANTITIES = [100, 250, 500, 1000, 2000] as const;
export type CardQuantity = (typeof CARD_QUANTITIES)[number];

/** 350 gr kuşe, tek yön, selofansız temel paket fiyatları (₺). */
const BASE_PRICE: Record<CardQuantity, number> = { 100: 350, 250: 450, 500: 550, 1000: 750, 2000: 1200 };

export const CARD_PAPERS = [
  { id: "kuse-350", name: "350 gr kuşe", description: "Pürüzsüz, canlı renkler; en çok tercih edilen kâğıt.", multiplier: 1, look: "smooth" },
  { id: "bristol-400", name: "400 gr bristol", description: "Daha kalın ve tok; mat yüzey.", multiplier: 1.15, look: "matte" },
  { id: "kraft-300", name: "300 gr kraft", description: "Doğal kahverengi doku; el yapımı ve organik markalar için.", multiplier: 1.25, look: "kraft" },
  { id: "tuale-350", name: "350 gr tuale", description: "Dokulu, keten görünümlü yüzey.", multiplier: 1.4, look: "textured" },
  { id: "kadife-600", name: "600 gr kadife", description: "Çok kalın, kadife dokunuşlu lüks kart.", multiplier: 2.2, look: "velvet" },
] as const;
export type CardPaperId = (typeof CARD_PAPERS)[number]["id"];

export const CARD_FINISHES = [
  { id: "yok", name: "Selofansız", description: "Kâğıdın doğal yüzeyi.", extra: 0 },
  { id: "mat", name: "Mat selofan", description: "Parlamayan, ipeksi koruyucu kaplama.", extra: 0.1 },
  { id: "parlak", name: "Parlak selofan", description: "Renkleri canlandıran parlak kaplama.", extra: 0.1 },
  { id: "kabartma-lak", name: "Kabartma lak", description: "Logo ve yazıda parlak, kabarık vurgu.", extra: 0.35 },
  { id: "yaldiz", name: "Altın yaldız", description: "Logo ve yazıda metalik altın baskı.", extra: 0.5 },
] as const;
export type CardFinishId = (typeof CARD_FINISHES)[number]["id"];

export type CardOptions = {
  paper: CardPaperId;
  finish: CardFinishId;
  /** 1: tek yön, 2: çift yön baskı. */
  sides: 1 | 2;
  corners: "square" | "rounded";
  quantity: CardQuantity;
};

export const DEFAULT_CARD_OPTIONS: CardOptions = { paper: "kuse-350", finish: "mat", sides: 2, corners: "square", quantity: 500 };

const DOUBLE_SIDED_EXTRA = 0.2;
const ROUNDED_CORNERS_EXTRA = 0.1;

/** Güvenilmeyen girdiyi geçerli seçeneklere çevirir; geçersiz her alan varsayılana döner. */
export function sanitizeCardOptions(input: unknown): CardOptions {
  const value = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const quantity = Number(value.quantity);
  return {
    paper: CARD_PAPERS.some(paper => paper.id === value.paper) ? (value.paper as CardPaperId) : DEFAULT_CARD_OPTIONS.paper,
    finish: CARD_FINISHES.some(finish => finish.id === value.finish) ? (value.finish as CardFinishId) : DEFAULT_CARD_OPTIONS.finish,
    sides: Number(value.sides) === 1 ? 1 : 2,
    corners: value.corners === "rounded" ? "rounded" : "square",
    quantity: (CARD_QUANTITIES as readonly number[]).includes(quantity) ? (quantity as CardQuantity) : DEFAULT_CARD_OPTIONS.quantity,
  };
}

/** Seçilen paketin toplam fiyatı (₺, tam sayı). */
export function calculateCardPrice(options: CardOptions): number {
  const paper = CARD_PAPERS.find(item => item.id === options.paper)!;
  const finish = CARD_FINISHES.find(item => item.id === options.finish)!;
  const factor =
    paper.multiplier * (1 + finish.extra + (options.sides === 2 ? DOUBLE_SIDED_EXTRA : 0) + (options.corners === "rounded" ? ROUNDED_CORNERS_EXTRA : 0));
  return Math.round((BASE_PRICE[options.quantity] * factor) / 5) * 5;
}

/** Sipariş kayıtlarında ve e-postalarda görünen kısa özet. */
export function describeCardOptions(options: CardOptions): string {
  const paper = CARD_PAPERS.find(item => item.id === options.paper)!;
  const finish = CARD_FINISHES.find(item => item.id === options.finish)!;
  return [
    `${options.quantity.toLocaleString("tr-TR")} adet`,
    paper.name,
    finish.name,
    options.sides === 2 ? "Çift yön" : "Tek yön",
    ...(options.corners === "rounded" ? ["Oval köşe"] : []),
  ].join(" · ");
}

// ─── Tasarım ─────────────────────────────────────────────────────────────────

export const CARD_TEMPLATES = [
  { id: "klasik", name: "Klasik", description: "Ortalanmış ad, altında iletişim bilgileri." },
  { id: "minimal", name: "Minimal", description: "Bol boşluk, küçük ve zarif yazı." },
  { id: "serit", name: "Şerit", description: "Solda renkli dikey şerit, sağda bilgiler." },
  { id: "kose", name: "Köşe blok", description: "Köşede renkli blok ve logo." },
  { id: "diyagonal", name: "Diyagonal", description: "Çapraz kesilmiş iki renkli zemin." },
  { id: "cerceve", name: "Çerçeve", description: "İnce çerçeve içinde simetrik düzen." },
  { id: "yarim", name: "Yarım", description: "Kartın yarısı renk, yarısı bilgi." },
  { id: "dalga", name: "Dalga", description: "Altta yumuşak dalga formu." },
] as const;
export type CardTemplateId = (typeof CARD_TEMPLATES)[number]["id"];

export const CARD_BACK_STYLES = [
  { id: "logo", name: "Logo veya ad", description: "Ortada logo; logo yoksa firma adı." },
  { id: "qr", name: "Karekod", description: "Web sitenize veya rehber kaydınıza giden karekod." },
  { id: "desen", name: "Desen", description: "Vurgu renginde geometrik desen." },
  { id: "duz", name: "Düz renk", description: "Yalnızca zemin rengi." },
] as const;
export type CardBackStyle = (typeof CARD_BACK_STYLES)[number]["id"];

export const CARD_FONTS = [
  { id: "sans", name: "Modern" },
  { id: "serif", name: "Klasik" },
  { id: "display", name: "Güçlü" },
  { id: "mono", name: "Teknik" },
] as const;
export type CardFont = (typeof CARD_FONTS)[number]["id"];

/** Hazır renk takımları: zemin, vurgu, yazı. */
export const CARD_PALETTES = [
  { id: "gece", name: "Gece", background: "#111827", accent: "#f97316", text: "#f8fafc" },
  { id: "kar", name: "Kar", background: "#ffffff", accent: "#111827", text: "#111827" },
  { id: "okyanus", name: "Okyanus", background: "#0f2a43", accent: "#38bdf8", text: "#f1f5f9" },
  { id: "orman", name: "Orman", background: "#f5f1e8", accent: "#166534", text: "#1c1917" },
  { id: "bordo", name: "Bordo", background: "#4a0d18", accent: "#e7c27d", text: "#fdf6e3" },
  { id: "krem", name: "Krem", background: "#f7efe2", accent: "#b45309", text: "#292524" },
  { id: "lila", name: "Lila", background: "#2e1065", accent: "#f0abfc", text: "#faf5ff" },
  { id: "gri", name: "Grafit", background: "#27272a", accent: "#a3e635", text: "#fafafa" },
] as const;

export const CARD_FIELD_LIMITS = { name: 40, title: 50, company: 50, phone: 24, email: 60, website: 60, address: 90 } as const;
export type CardFields = Record<keyof typeof CARD_FIELD_LIMITS, string>;

export type CardDesign = {
  templateId: CardTemplateId;
  orientation: "landscape" | "portrait";
  /** #rrggbb */
  background: string;
  accent: string;
  textColor: string;
  font: CardFont;
  fields: CardFields;
  backStyle: CardBackStyle;
  /** 0.5 – 1.6 */
  logoScale: number;
  options: CardOptions;
};

export const DEFAULT_CARD_DESIGN: CardDesign = {
  templateId: "serit",
  orientation: "landscape",
  background: CARD_PALETTES[0].background,
  accent: CARD_PALETTES[0].accent,
  textColor: CARD_PALETTES[0].text,
  font: "sans",
  fields: { name: "Ad Soyad", title: "Unvan", company: "Firma Adı", phone: "+90 5xx xxx xx xx", email: "ad@firma.com", website: "www.firma.com", address: "" },
  backStyle: "logo",
  logoScale: 1,
  options: DEFAULT_CARD_OPTIONS,
};

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (value: unknown, fallback: string) => (typeof value === "string" && HEX.test(value.trim()) ? value.trim().toLowerCase() : fallback);
const oneOf = <T extends string>(list: readonly { id: T }[], value: unknown, fallback: T): T =>
  list.some(item => item.id === value) ? (value as T) : fallback;

/** Güvenilmeyen bir tasarımı (yapay zeka çıktısı, eski kayıt) geçerli hale getirir. */
export function sanitizeCardDesign(input: unknown, base: CardDesign = DEFAULT_CARD_DESIGN): CardDesign {
  const value = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const rawFields = (typeof value.fields === "object" && value.fields !== null ? value.fields : {}) as Record<string, unknown>;
  const fields = Object.fromEntries(
    (Object.keys(CARD_FIELD_LIMITS) as Array<keyof CardFields>).map(key => [
      key,
      typeof rawFields[key] === "string"
        ? (rawFields[key] as string).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, CARD_FIELD_LIMITS[key])
        : base.fields[key],
    ])
  ) as CardFields;
  const scale = Number(value.logoScale);
  return {
    templateId: oneOf(CARD_TEMPLATES, value.templateId, base.templateId),
    orientation: value.orientation === "portrait" ? "portrait" : value.orientation === "landscape" ? "landscape" : base.orientation,
    background: hex(value.background, base.background),
    accent: hex(value.accent, base.accent),
    textColor: hex(value.textColor, base.textColor),
    font: oneOf(CARD_FONTS, value.font, base.font),
    fields,
    backStyle: oneOf(CARD_BACK_STYLES, value.backStyle, base.backStyle),
    logoScale: Number.isFinite(scale) ? Math.min(1.6, Math.max(0.5, Math.round(scale * 100) / 100)) : base.logoScale,
    options: sanitizeCardOptions(value.options ?? base.options),
  };
}

/** Kartvizit sayfasında ve yapısal veride kullanılan sık sorulan sorular. */
export const CARD_FAQS: ReadonlyArray<readonly [question: string, answer: string]> = [
  ["Kartvizit ölçüsü nedir?", `Standart ${CARD_PRODUCT.widthMm} × ${CARD_PRODUCT.heightMm} mm. Yatay veya dikey tasarlayabilirsiniz.`],
  ["Hangi kâğıtlara baskı yapılıyor?", `${CARD_PAPERS.map(paper => paper.name).join(", ")} seçenekleri var.`],
  ["Logomu ekleyebilir miyim?", "Evet. PNG, JPEG, WebP veya SVG logonuzu yükleyip boyutunu ayarlayabilirsiniz."],
  ["Arka yüze karekod koyabilir miyim?", "Evet. Arka yüz için karekod seçerseniz web sitenize ya da rehbere kaydedilecek iletişim bilgilerinize giden karekod otomatik oluşturulur."],
  ["Tasarımı kendim yapmak zorunda mıyım?", "Hayır. Tasarım asistanına mesleğinizi ve bilgilerinizi yazmanız yeterli; şablonu, renkleri ve yerleşimi sizin için hazırlar, siz düzeltirsiniz."],
];

export const CARD_FIELD_LABELS: Record<keyof CardFields, string> = {
  name: "Ad soyad",
  title: "Unvan",
  company: "Firma",
  phone: "Telefon",
  email: "E-posta",
  website: "Web sitesi",
  address: "Adres",
};

/** Hâlâ örnek metni ("Ad Soyad", "ad@firma.com" gibi) taşıyan alanlar; bunlar basılmamalıdır. */
export function placeholderFields(design: CardDesign): Array<keyof CardFields> {
  return (Object.keys(CARD_FIELD_LIMITS) as Array<keyof CardFields>).filter(
    key => DEFAULT_CARD_DESIGN.fields[key] !== "" && design.fields[key].trim() === DEFAULT_CARD_DESIGN.fields[key]
  );
}
