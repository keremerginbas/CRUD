/*
 * Kartvizit yüzlerini 2B canvas'a çizen saf çizici. Aynı kod; 3B sahnedeki dokuyu, şablon şeridindeki
 * küçük ön izlemeleri, indirilen ön izlemeyi ve 300 dpi baskı dosyasını üretir.
 *
 * Bütün ölçüler milimetredir; (0,0) kesim çizgisinin sol üst köşesidir. Taşma payı açıkken zemin ve
 * kenara dayanan şekiller eksi koordinatlara uzanır, yazılar kesimden en az 4 mm içeride kalır.
 */
import QRCode from "qrcode";
import { CARD_PRODUCT, type CardDesign, type CardFont } from "@shared/cards";

export type CardSide = "front" | "back";
export type CardImages = { logo: HTMLImageElement | null; qr: HTMLCanvasElement | HTMLImageElement | null };
export type RenderOptions = { pixelsPerMm: number; bleed: boolean; layer?: "color" | "foil" };

// ─── Yazı tipleri ────────────────────────────────────────────────────────────

const FONT_STACK: Record<CardFont, string> = {
  sans: '"Manrope", system-ui, -apple-system, "Segoe UI", sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  display: '"Space Grotesk", "Manrope", system-ui, sans-serif',
  mono: '"Courier New", ui-monospace, monospace',
};
/** [ad, gövde] kalınlıkları. */
const FONT_WEIGHT: Record<CardFont, { name: number; body: number; light: number }> = {
  sans: { name: 800, body: 500, light: 400 },
  serif: { name: 700, body: 400, light: 400 },
  display: { name: 700, body: 600, light: 600 },
  mono: { name: 700, body: 400, light: 400 },
};

const FONT_SAMPLE = "AaĞğŞşİıÖöÜüÇç0123";

/** Sitenin yüklediği web yazı tiplerini (Türkçe karakter alt kümeleriyle) hazır eder. */
export function ensureCardFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return Promise.resolve();
  const specs = ['400 16px "Manrope"', '500 16px "Manrope"', '800 16px "Manrope"', '600 16px "Space Grotesk"', '700 16px "Space Grotesk"'];
  return Promise.all(specs.map((spec) => document.fonts.load(spec, FONT_SAMPLE).catch(() => undefined))).then(() => undefined);
}

// ─── Renk yardımcıları ───────────────────────────────────────────────────────

function rgb(hex: string): [number, number, number] {
  const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#000000";
  return [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)];
}
function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  const channel = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${channel(ar, br)}${channel(ag, bg)}${channel(ab, bb)}`;
}
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
/** `on` zemini üzerinde en okunaklı rengi seçer. */
function readableOn(on: string, candidates: string[]): string {
  let best = candidates[0];
  for (const candidate of candidates) if (contrast(candidate, on) > contrast(best, on)) best = candidate;
  if (contrast(best, on) >= 3) return best;
  return luminance(on) > 0.4 ? "#111111" : "#ffffff";
}

// ─── Çizim kalemi ────────────────────────────────────────────────────────────

type IconId = "phone" | "mail" | "web" | "pin";
type Align = "left" | "center" | "right";

type TextRow = {
  kind?: "text";
  text: string;
  /** Punto yüksekliği, mm. */
  size: number;
  weight: number;
  color: string;
  foil?: boolean;
  upper?: boolean;
  /** Harf aralığı, em. */
  tracking?: number;
  icon?: IconId;
  iconColor?: string;
  /** Satırdan sonraki boşluk, mm. */
  gap?: number;
  maxLines?: number;
  /** Çok satırlı satırda: bu orana kadar küçülerek tek satıra sığıyorsa bölünmez. */
  wrapBelow?: number;
  /** Sığmayınca puntonun inebileceği en küçük oran (varsayılan 0,7). */
  minScale?: number;
  family?: string;
};
type RuleRow = { kind: "rule" | "diamond"; width: number; color: string; gap?: number; before?: number };
type LogoRow = { kind: "logo"; width: number; height: number; gap?: number };
type Row = TextRow | RuleRow | LogoRow;

type Pen = {
  ctx: CanvasRenderingContext2D;
  ppm: number;
  /** Kesim ölçüsü, mm. */
  W: number;
  H: number;
  /** Taşma payı, mm (kapalıysa 0). */
  B: number;
  portrait: boolean;
  design: CardDesign;
  images: CardImages;
  /** Maske modunda özel kaplama alan öğelerin rengi; renkli çizimde null. */
  maskOn: string | null;
  family: string;
  weight: { name: number; body: number; light: number };
  bg: string;
  accent: string;
  text: string;
  muted: string;
  onAccent: string;
};

function ink(pen: Pen, color: string, foil = false) {
  const { ctx } = pen;
  if (pen.maskOn === null) {
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
  } else if (foil) {
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = pen.maskOn;
    ctx.strokeStyle = pen.maskOn;
  } else {
    // Kaplama almayan öğe, altındaki kaplamayı örter.
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000";
    ctx.strokeStyle = "#000";
  }
}

function rect(pen: Pen, x: number, y: number, w: number, h: number, color: string, foil = false) {
  ink(pen, color, foil);
  pen.ctx.fillRect(x, y, w, h);
}

function poly(pen: Pen, points: Array<[number, number]>, color: string, foil = false) {
  ink(pen, color, foil);
  const { ctx } = pen;
  ctx.beginPath();
  points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function setFont(pen: Pen, row: Pick<TextRow, "size" | "weight" | "tracking" | "family">, size = row.size) {
  const { ctx } = pen;
  ctx.font = `${row.weight} ${size * pen.ppm}px ${row.family ?? pen.family}`;
  if ("letterSpacing" in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(row.tracking ?? 0) * size * pen.ppm}px`;
}

/** Geçerli yazı tipiyle metnin genişliği, mm. */
function measure(pen: Pen, text: string): number {
  return pen.ctx.measureText(text).width / pen.ppm;
}

function ellipsize(pen: Pen, text: string, maxW: number): string {
  if (measure(pen, text) <= maxW) return text;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(pen, `${chars.slice(0, mid).join("").trimEnd()}…`) <= maxW) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? `${chars.slice(0, low).join("").trimEnd()}…` : "…";
}

const display = (row: TextRow) => (row.upper ? row.text.toLocaleUpperCase("tr-TR") : row.text);

type FittedRow =
  | { row: TextRow; lines: string[]; size: number; height: number; width: number }
  | { row: RuleRow | LogoRow; height: number; width: number };

const LINE = 1.3;
const iconSpace = (size: number) => size * 1.7;

/** Satırı genişliğe sığdırır: önce puntoyu küçültür, yetmezse üç nokta koyar. Adres iki satıra bölünebilir. */
function fitRow(pen: Pen, row: TextRow, maxW: number, scale: number): FittedRow {
  const text = display(row);
  const available = maxW - (row.icon ? iconSpace(row.size * scale) : 0);
  let size = row.size * scale;
  setFont(pen, row, size);
  let width = measure(pen, text);
  const maxLines = row.maxLines ?? 1;

  // Çok satıra izin veren satır önce biraz küçülmeyi dener; yetmezse satıra bölünür.
  const shrinkOnly = maxLines > 1 && row.wrapBelow !== undefined && width * row.wrapBelow <= available;
  if (maxLines > 1 && width > available && !shrinkOnly) {
    if (row.wrapBelow !== undefined) {
      size *= 0.86;
      setFont(pen, row, size);
    }
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (measure(pen, next) <= available || !current) current = next;
      else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    const kept = lines.slice(0, maxLines);
    if (lines.length > maxLines) kept[maxLines - 1] = `${kept[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`;
    const fitted = kept.map((line) => ellipsize(pen, line, available));
    return { row, lines: fitted, size, height: size * LINE * fitted.length, width: Math.max(...fitted.map((line) => measure(pen, line))) + (row.icon ? iconSpace(size) : 0) };
  }

  if (width > available) {
    size = Math.max(size * (row.minScale ?? 0.7), (size * available) / width);
    setFont(pen, row, size);
    width = measure(pen, text);
  }
  const line = width > available ? ellipsize(pen, text, available) : text;
  return { row, lines: [line], size, height: size * LINE, width: Math.min(measure(pen, line), available) + (row.icon ? iconSpace(size) : 0) };
}

function logoFit(pen: Pen, maxW: number, maxH: number): { w: number; h: number } | null {
  const logo = pen.images.logo;
  if (!logo || !logo.naturalWidth || !logo.naturalHeight) return null;
  // Varsayılan ölçekte (1) logo kutunun yaklaşık dörtte üçünü, 1,6'da tamamını doldurur;
  // hiçbir ölçekte kutudan taşmaz. Kutular logonun rahat okunacağı kadar büyük tutulur.
  const factor = Math.min(1, Math.max(0.4, 0.27 + pen.design.logoScale * 0.46));
  const ratio = logo.naturalWidth / logo.naturalHeight;
  let w = maxW * factor;
  let h = w / ratio;
  if (h > maxH * factor) {
    h = maxH * factor;
    w = h * ratio;
  }
  return { w, h };
}

let tintCanvas: HTMLCanvasElement | null = null;

/** Logoyu verilen dikdörtgene basar. Maske modunda logonun silueti kaplama rengine boyanır. */
function paintLogo(pen: Pen, x: number, y: number, w: number, h: number) {
  const logo = pen.images.logo;
  if (!logo) return;
  const { ctx } = pen;
  ctx.globalCompositeOperation = "source-over";
  if (pen.maskOn === null) {
    ctx.drawImage(logo, x, y, w, h);
    return;
  }
  const pw = Math.max(1, Math.round(w * pen.ppm));
  const ph = Math.max(1, Math.round(h * pen.ppm));
  tintCanvas ??= document.createElement("canvas");
  tintCanvas.width = pw;
  tintCanvas.height = ph;
  const tint = tintCanvas.getContext("2d");
  if (!tint) return;
  tint.globalCompositeOperation = "source-over";
  tint.drawImage(logo, 0, 0, pw, ph);
  tint.globalCompositeOperation = "source-in";
  tint.fillStyle = pen.maskOn;
  tint.fillRect(0, 0, pw, ph);
  ctx.drawImage(tintCanvas, x, y, w, h);
}

/** Logoyu kutuya sığdırıp merkezine göre çizer; logo yoksa false döner. */
function drawLogo(pen: Pen, cx: number, cy: number, maxW: number, maxH: number): boolean {
  const size = logoFit(pen, maxW, maxH);
  if (!size) return false;
  paintLogo(pen, cx - size.w / 2, cy - size.h / 2, size.w, size.h);
  return true;
}

function drawIcon(pen: Pen, icon: IconId, x: number, cy: number, size: number, color: string) {
  const { ctx } = pen;
  ink(pen, color, true);
  ctx.save();
  ctx.translate(x, cy - size / 2);
  ctx.scale(size, size);
  ctx.lineWidth = 0.095;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  if (icon === "phone") {
    roundRectPath(ctx, 0.27, 0.06, 0.46, 0.88, 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0.43, 0.77);
    ctx.lineTo(0.57, 0.77);
    ctx.stroke();
  } else if (icon === "mail") {
    roundRectPath(ctx, 0.08, 0.2, 0.84, 0.6, 0.07);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0.12, 0.27);
    ctx.lineTo(0.5, 0.56);
    ctx.lineTo(0.88, 0.27);
    ctx.stroke();
  } else if (icon === "web") {
    ctx.arc(0.5, 0.5, 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0.5, 0.5, 0.18, 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0.08, 0.5);
    ctx.lineTo(0.92, 0.5);
    ctx.stroke();
  } else {
    ctx.moveTo(0.5, 0.95);
    ctx.bezierCurveTo(0.3, 0.68, 0.17, 0.55, 0.17, 0.38);
    ctx.arc(0.5, 0.38, 0.33, Math.PI, 0);
    ctx.bezierCurveTo(0.83, 0.55, 0.7, 0.68, 0.5, 0.95);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0.5, 0.38, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Tek satır metni verilen taban noktasına basar (yatay hizalı, dikey ortalı). */
function fillText(pen: Pen, text: string, x: number, cy: number, align: Align) {
  const { ctx } = pen;
  ctx.save();
  ctx.scale(1 / pen.ppm, 1 / pen.ppm);
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x * pen.ppm, cy * pen.ppm);
  ctx.restore();
}

type BlockBox = { x: number; y: number; maxW: number; maxH: number; align?: Align; valign?: "top" | "middle" | "bottom" };

const isText = (row: Row): row is TextRow => row.kind === undefined || row.kind === "text";
const rowGap = (row: Row, scale: number) => (row.gap ?? (isText(row) ? row.size * 0.22 : 2)) * scale;

/**
 * Satır grubunu kutuya yerleştirir. Sığmazsa önce bütün puntoları küçültür, yine sığmazsa sondaki
 * satırları atar; kutunun dışına hiçbir şey çizilmez. Çizilen alanın üst ve alt sınırını döndürür.
 */
function drawBlock(pen: Pen, rows: Row[], box: BlockBox): { top: number; bottom: number } {
  const align = box.align ?? "left";
  let list = rows.filter((row) => !isText(row) || row.text.trim().length > 0);
  // Logo yoksa logo satırı yer tutmaz.
  list = list.filter((row) => row.kind !== "logo" || logoFit(pen, row.width, row.height) !== null);

  let fitted: FittedRow[] = [];
  let total = 0;
  let scale = 1;
  const layout = () => {
    fitted = list.map((row) => {
      if (row.kind === "rule" || row.kind === "diamond") return { row, height: (row.kind === "diamond" ? 1.6 : 0.4) * scale + (row.before ?? 0) * scale, width: row.width };
      if (row.kind === "logo") {
        const size = logoFit(pen, Math.min(row.width, box.maxW), row.height * scale)!;
        return { row, height: size.h, width: size.w };
      }
      return fitRow(pen, row as TextRow, box.maxW, scale);
    });
    total = fitted.reduce((sum, item, index) => sum + item.height + (index < fitted.length - 1 ? rowGap(item.row, scale) : 0), 0);
  };
  for (const candidate of [1, 0.93, 0.86, 0.8, 0.74, 0.68]) {
    scale = candidate;
    layout();
    if (total <= box.maxH) break;
  }
  while (total > box.maxH && list.length > 1) {
    list = list.slice(0, -1);
    layout();
  }
  if (total > box.maxH) return { top: box.y, bottom: box.y };

  const valign = box.valign ?? "top";
  let y = valign === "top" ? box.y : valign === "middle" ? box.y + (box.maxH - total) / 2 : box.y + box.maxH - total;
  const top = y;
  const anchor = align === "left" ? box.x : align === "center" ? box.x + box.maxW / 2 : box.x + box.maxW;

  fitted.forEach((item, index) => {
    const row = item.row;
    if (row.kind === "logo") {
      const x0 = align === "left" ? box.x : align === "center" ? anchor - item.width / 2 : anchor - item.width;
      paintLogo(pen, x0, y, item.width, item.height);
    } else if (row.kind === "rule" || row.kind === "diamond") {
      const before = (row.before ?? 0) * scale;
      const cy = y + before + (item.height - before) / 2;
      const x0 = align === "left" ? box.x : align === "center" ? anchor - row.width / 2 : anchor - row.width;
      if (row.kind === "rule") rect(pen, x0, cy - 0.2, row.width, 0.4, row.color, true);
      else {
        const half = row.width / 2;
        const mid = x0 + half;
        rect(pen, x0, cy - 0.1, half - 1.6, 0.2, row.color, true);
        rect(pen, mid + 1.6, cy - 0.1, half - 1.6, 0.2, row.color, true);
        poly(pen, [[mid, cy - 0.9], [mid + 0.9, cy], [mid, cy + 0.9], [mid - 0.9, cy]], row.color, true);
      }
    } else if ("lines" in item) {
      const textRow = item.row;
      const lineHeight = item.size * LINE;
      const space = textRow.icon ? iconSpace(item.size) : 0;
      item.lines.forEach((line, lineIndex) => {
        const cy = y + lineHeight * (lineIndex + 0.5);
        setFont(pen, textRow, item.size);
        const width = measure(pen, line);
        // Harf aralığı son harften sonra da boşluk bırakır; ortalı ve sağa dayalı satırda telafi edilir.
        const trail = (textRow.tracking ?? 0) * item.size;
        let textX: number;
        let iconX: number;
        if (align === "left") {
          iconX = box.x;
          textX = box.x + space;
        } else if (align === "center") {
          const start = anchor - (space + width - trail) / 2;
          iconX = start;
          textX = start + space;
        } else {
          textX = anchor - width + trail;
          iconX = textX - space;
        }
        if (textRow.icon && lineIndex === 0) drawIcon(pen, textRow.icon, iconX, cy, item.size * 1.08, textRow.iconColor ?? pen.accent);
        ink(pen, textRow.color, textRow.foil);
        setFont(pen, textRow, item.size);
        fillText(pen, line, textX, cy + item.size * 0.04, "left");
      });
    }
    y += item.height + (index < fitted.length - 1 ? rowGap(row, scale) : 0);
  });
  return { top, bottom: top + total };
}

/** Aşağıdan yukarı okunan dikey yazı (şerit şablonu). */
function drawVerticalText(pen: Pen, row: TextRow, cx: number, yBottom: number, maxLen: number) {
  if (!row.text.trim() || maxLen < 6) return;
  const fitted = fitRow(pen, row, maxLen, 1);
  if (!("lines" in fitted)) return;
  const { ctx } = pen;
  ctx.save();
  ctx.translate(cx, yBottom);
  ctx.rotate(-Math.PI / 2);
  ink(pen, row.color, row.foil);
  setFont(pen, row, fitted.size);
  fillText(pen, fitted.lines[0], 0, fitted.size * 0.04, "left");
  ctx.restore();
}

// ─── İçerik satırları ────────────────────────────────────────────────────────

function initials(design: CardDesign): string {
  const source = (design.fields.company || design.fields.name).trim();
  const words = source.split(/\s+/).filter((word) => /[0-9A-Za-z\u00c0-\u024f]/.test(word));
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toLocaleUpperCase("tr-TR"))
    .join("");
}

/** Logo varsa logoyu, yoksa firma/ad baş harflerini çizer. */
function drawMark(pen: Pen, cx: number, cy: number, maxW: number, maxH: number, color: string) {
  if (drawLogo(pen, cx, cy, maxW, maxH)) return;
  const letters = initials(pen.design);
  if (!letters) return;
  const size = Math.min(maxH * 0.62, (maxW * 0.62) / Math.max(1, letters.length * 0.62));
  const row: TextRow = { text: letters, size, weight: pen.weight.name, color, foil: true, tracking: 0.04 };
  setFont(pen, row);
  ink(pen, color, true);
  const width = measure(pen, letters) - 0.04 * size;
  fillText(pen, letters, cx - width / 2, cy + size * 0.04, "left");
}

type RowOptions = { nameSize?: number; titleSize?: number; companySize?: number; company?: boolean; nameUpper?: boolean; nameTracking?: number; nameWeight?: number; titleColor?: string; titleUpper?: boolean };

function identityRows(pen: Pen, options: RowOptions = {}): TextRow[] {
  const { fields } = pen.design;
  const nameSize = options.nameSize ?? 5.2;
  const rows: TextRow[] = [
    {
      text: fields.name,
      size: nameSize,
      weight: options.nameWeight ?? pen.weight.name,
      color: pen.text,
      foil: true,
      minScale: 0.58,
      maxLines: pen.portrait ? 2 : 1,
      wrapBelow: 0.78,
      upper: options.nameUpper,
      tracking: options.nameTracking ?? (pen.design.font === "mono" ? -0.03 : -0.01),
      gap: nameSize * 0.16,
    },
    {
      text: fields.title,
      size: options.titleSize ?? 2.6,
      weight: pen.weight.body,
      color: options.titleColor ?? pen.accent,
      upper: options.titleUpper ?? true,
      tracking: options.titleUpper === false ? 0 : 0.12,
      gap: 1.5,
    },
  ];
  if (options.company !== false) rows.push({ text: fields.company, size: options.companySize ?? 2.8, weight: pen.weight.body, color: pen.muted });
  return rows;
}

function contactRows(pen: Pen, options: { size?: number; icons?: boolean; color?: string; iconColor?: string; gap?: number } = {}): TextRow[] {
  const { fields } = pen.design;
  const size = options.size ?? 2.45;
  const base = { size, weight: pen.weight.body, color: options.color ?? pen.text, iconColor: options.iconColor, gap: options.gap ?? size * 0.3 };
  const icons = options.icons !== false;
  return [
    { ...base, text: fields.phone, icon: icons ? ("phone" as const) : undefined },
    { ...base, text: fields.email, icon: icons ? ("mail" as const) : undefined },
    { ...base, text: fields.website, icon: icons ? ("web" as const) : undefined },
    { ...base, text: fields.address, icon: icons ? ("pin" as const) : undefined, maxLines: 2 },
  ];
}

/** Ortalı düzenlerde telefon ve e-posta aynı satıra sığıyorsa "·" ile birleştirir. */
function joinedContactRows(pen: Pen, maxW: number, options: { size?: number; color?: string } = {}): TextRow[] {
  const rows = contactRows(pen, { ...options, icons: false });
  const [phone, email, website, address] = rows;
  const join = (a: TextRow, b: TextRow): TextRow[] => {
    if (!a.text.trim() || !b.text.trim()) return [a, b];
    const text = `${a.text}   ·   ${b.text}`;
    setFont(pen, a);
    return measure(pen, text) <= maxW ? [{ ...a, text }] : [a, b];
  };
  const first = join(phone, email);
  if (first.length === 1) return [...first, website, address];
  return [phone, ...join(email, website), address];
}

// ─── Ön yüz şablonları ───────────────────────────────────────────────────────

function frontKlasik(pen: Pen) {
  const { W, H, portrait } = pen;
  const m = portrait ? 6 : 7;
  const maxW = W - 2 * m;
  const contacts = portrait ? contactRows(pen, { icons: false, size: 2.35 }) : joinedContactRows(pen, maxW, { size: 2.35 });
  const bottom = drawBlock(pen, contacts, { x: m, y: H * 0.5, maxW, maxH: H * 0.5 - m, align: "center", valign: "bottom" });
  const ruleY = bottom.top - (portrait ? 5 : 3.6);
  rect(pen, W / 2 - 7, ruleY, 14, 0.4, pen.accent, true);
  drawBlock(
    pen,
    [{ kind: "logo", width: portrait ? 38 : 46, height: portrait ? 23 : 18, gap: 2.6 }, ...identityRows(pen, { nameSize: portrait ? 5 : 5.6, company: true })],
    { x: m, y: m, maxW, maxH: ruleY - m - 2.5, align: "center", valign: "middle" },
  );
}

function frontMinimal(pen: Pen) {
  const { W, H, portrait } = pen;
  const m = portrait ? 6.5 : 7.5;
  const light = pen.weight.body;
  const name = identityRows(pen, { nameSize: 4.1, nameWeight: Math.min(700, light + 100), titleSize: 2.3, titleColor: pen.muted, titleUpper: false, company: false });
  const contacts = contactRows(pen, { icons: false, size: 2.2, color: pen.muted, gap: 0.55 });
  const company: TextRow = { text: pen.design.fields.company, size: 2.1, weight: pen.weight.body, color: pen.text, upper: true, tracking: 0.2 };

  if (!portrait) {
    rect(pen, m, m, 6, 0.6, pen.accent, true);
    drawBlock(pen, name, { x: m, y: m + 3.4, maxW: W * 0.56, maxH: H * 0.4 });
    if (!drawLogo(pen, W - m - 13, m + 8, 26, 16)) rect(pen, W - m - 2.4, m, 2.4, 2.4, pen.accent, true);
    drawBlock(pen, contacts, { x: m, y: H * 0.5, maxW: W * 0.56, maxH: H * 0.5 - m, valign: "bottom" });
    drawBlock(pen, [company], { x: W * 0.64, y: H - m - 6, maxW: W * 0.36 - m, maxH: 6, align: "right", valign: "bottom" });
    return;
  }
  const hasLogo = logoFit(pen, 34, 19) !== null;
  if (hasLogo) {
    const size = logoFit(pen, 34, 19)!;
    drawLogo(pen, m + size.w / 2, m + size.h / 2, 34, 19);
  } else rect(pen, m, m, 6, 0.6, pen.accent, true);
  drawBlock(pen, name, { x: m, y: H * 0.3, maxW: W - 2 * m, maxH: H * 0.24 });
  drawBlock(pen, [{ ...company, gap: 3 }, ...contacts], { x: m, y: H * 0.56, maxW: W - 2 * m, maxH: H * 0.44 - m, valign: "bottom" });
}

function frontSerit(pen: Pen) {
  const { W, H, B, portrait } = pen;
  // Logo varsa şerit genişler; dar şeritte logo okunamayacak kadar küçük kalıyordu.
  const withLogo = pen.images.logo !== null;
  const S = withLogo ? (portrait ? 20 : 26) : portrait ? 13 : 17;
  const m = 6;
  rect(pen, -B, -B, S + B, H + 2 * B, pen.accent, true);
  const markH = withLogo ? (portrait ? 17 : 21) : portrait ? 9 : 11;
  const hasMark = logoFit(pen, S - (withLogo ? 4 : 5), markH) !== null || initials(pen.design).length > 0;
  drawMark(pen, S / 2, m + markH / 2, S - (withLogo ? 4 : 5), markH, pen.onAccent);
  drawVerticalText(
    pen,
    { text: pen.design.fields.company, size: portrait ? 2.5 : 2.7, weight: pen.weight.body, color: pen.onAccent, upper: true, tracking: 0.22 },
    S / 2,
    H - m,
    H - 2 * m - (hasMark ? markH + 4 : 0),
  );
  const x = S + (portrait ? 5.5 : 7);
  const maxW = W - x - m;
  const top = drawBlock(pen, identityRows(pen, { nameSize: portrait ? 4.6 : 5.4, company: false }), { x, y: m + 0.5, maxW, maxH: H * 0.42 });
  drawBlock(pen, contactRows(pen), { x, y: top.bottom + 3, maxW, maxH: H - m - top.bottom - 3, valign: "bottom" });
}

function frontKose(pen: Pen) {
  const { W, H, B, portrait, ctx } = pen;
  const m = 6.5;
  // Logo varsa köşe bloğu büyür.
  const withLogo = pen.images.logo !== null;
  const bw = withLogo ? (portrait ? 32 : 36) : portrait ? 27 : 30;
  const bh = withLogo ? (portrait ? 30 : 29) : portrait ? 27 : 25;
  // Köşe bloğu: iç köşesi yumuşatılmış, dış kenarları taşma payına uzanır.
  ink(pen, pen.accent, false);
  ctx.beginPath();
  ctx.moveTo(W - bw, -B);
  ctx.lineTo(W + B, -B);
  ctx.lineTo(W + B, bh);
  ctx.lineTo(W - bw + 7, bh);
  ctx.arcTo(W - bw, bh, W - bw, bh - 7, 7);
  ctx.closePath();
  ctx.fill();
  drawMark(pen, W - bw / 2, bh / 2, bw - (withLogo ? 6 : 9), bh - (withLogo ? 6 : 9), pen.onAccent);

  if (!portrait) {
    const top = drawBlock(pen, identityRows(pen, { nameSize: 5.2 }), { x: m, y: m + 0.5, maxW: W - bw - m - 4, maxH: H * 0.48 });
    const y = Math.max(top.bottom + 3, bh + 3);
    drawBlock(pen, contactRows(pen), { x: m, y, maxW: W - 2 * m, maxH: H - m - y, valign: "bottom" });
    return;
  }
  const top = drawBlock(pen, identityRows(pen, { nameSize: 4.8 }), { x: m, y: bh + 6, maxW: W - 2 * m, maxH: H * 0.26 });
  drawBlock(pen, contactRows(pen), { x: m, y: top.bottom + 3, maxW: W - 2 * m, maxH: H - m - top.bottom - 3, valign: "bottom" });
}

function frontDiyagonal(pen: Pen) {
  const { W, H, B, portrait } = pen;
  const m = 6.5;
  if (!portrait) {
    const slope = (0.14 * W) / H;
    const edge = (y: number) => 0.6 * W + slope * y;
    poly(pen, [[edge(-B), -B], [W + B, -B], [W + B, H + B], [edge(H + B), H + B]], pen.accent, false);
    poly(pen, [[edge(-B) - 3.4, -B], [edge(-B) - 2.5, -B], [edge(H + B) - 2.5, H + B], [edge(H + B) - 3.4, H + B]], pen.accent, true);
    drawMark(pen, (edge(H / 2) + W) / 2 + 0.5, H / 2, W - edge(H / 2) - 7, H * 0.62, pen.onAccent);
    const maxW = edge(0) - 3.4 - m - 3;
    const top = drawBlock(pen, identityRows(pen, { nameSize: 5 }), { x: m, y: m + 0.5, maxW, maxH: H * 0.46 });
    drawBlock(pen, contactRows(pen), { x: m, y: top.bottom + 3, maxW, maxH: H - m - top.bottom - 3, valign: "bottom" });
    return;
  }
  const slope = (-0.12 * H) / W;
  const edge = (x: number) => 0.4 * H + slope * x;
  poly(pen, [[-B, -B], [W + B, -B], [W + B, edge(W + B)], [-B, edge(-B)]], pen.accent, false);
  poly(pen, [[-B, edge(-B) + 2.4], [W + B, edge(W + B) + 2.4], [W + B, edge(W + B) + 3.3], [-B, edge(-B) + 3.3]], pen.accent, true);
  drawMark(pen, W / 2, edge(W / 2) / 2 - 0.5, W - 12, edge(W) - 8, pen.onAccent);
  const y = edge(0) + 7.5;
  const top = drawBlock(pen, identityRows(pen, { nameSize: 4.8 }), { x: m, y, maxW: W - 2 * m, maxH: H * 0.24 });
  drawBlock(pen, contactRows(pen), { x: m, y: top.bottom + 3, maxW: W - 2 * m, maxH: H - m - top.bottom - 3, valign: "bottom" });
}

function frontCerceve(pen: Pen) {
  const { W, H, portrait, ctx } = pen;
  const f = 4.2;
  ink(pen, pen.accent, true);
  ctx.lineWidth = 0.35;
  ctx.strokeRect(f, f, W - 2 * f, H - 2 * f);
  ctx.lineWidth = 0.14;
  ctx.strokeRect(f + 1.2, f + 1.2, W - 2 * f - 2.4, H - 2 * f - 2.4);
  const pad = f + (portrait ? 4.5 : 6);
  const maxW = W - 2 * pad;
  const contacts = portrait ? contactRows(pen, { icons: false, size: 2.25 }) : joinedContactRows(pen, maxW, { size: 2.25 });
  const identity = identityRows(pen, { nameSize: portrait ? 4 : 4.5, nameUpper: true, nameTracking: 0.1, titleSize: 2.4, titleColor: pen.muted, companySize: 2.6 });
  identity[identity.length - 1] = { ...identity[identity.length - 1], color: pen.text };
  drawBlock(
    pen,
    [
      { kind: "logo", width: portrait ? 34 : 42, height: portrait ? 19 : 14, gap: 2.4 },
      ...identity.slice(0, 2),
      identity[2],
      { kind: "diamond", width: portrait ? 22 : 30, color: pen.accent, before: portrait ? 2.4 : 1.2, gap: portrait ? 3.2 : 2 },
      ...contacts,
    ],
    { x: pad, y: f + 3.2, maxW, maxH: H - 2 * (f + 3.2), align: "center", valign: "middle" },
  );
}

function frontYarim(pen: Pen) {
  const { W, H, B, portrait } = pen;
  const m = 6.5;
  const company: TextRow = { text: pen.design.fields.company, size: 2.6, weight: pen.weight.body, color: pen.onAccent, upper: true, tracking: 0.16 };
  const hasCompany = company.text.trim().length > 0;
  if (!portrait) {
    const P = W * 0.4;
    rect(pen, -B, -B, P + B, H + 2 * B, pen.accent, false);
    drawMark(pen, P / 2, H / 2 - (hasCompany ? 4 : 0), P - 7, H * 0.6, pen.onAccent);
    drawBlock(pen, [company], { x: 4.5, y: H - m - 9, maxW: P - 9, maxH: 9, align: "center", valign: "bottom" });
    const x = P + 6.5;
    drawBlock(
      pen,
      [...identityRows(pen, { nameSize: 5, company: false }), { kind: "rule", width: 9, color: pen.accent, before: 1.6, gap: 3.2 }, ...contactRows(pen)],
      { x, y: m, maxW: W - x - m, maxH: H - 2 * m, valign: "middle" },
    );
    return;
  }
  const P = H * 0.38;
  rect(pen, -B, -B, W + 2 * B, P + B, pen.accent, false);
  drawMark(pen, W / 2, P / 2 - (hasCompany ? 3 : 0), W - 12, P * 0.64, pen.onAccent);
  drawBlock(pen, [company], { x: 5, y: P - 9.5, maxW: W - 10, maxH: 6, align: "center", valign: "bottom" });
  drawBlock(
    pen,
    [...identityRows(pen, { nameSize: 4.8, company: false }), { kind: "rule", width: 9, color: pen.accent, before: 1.6, gap: 3.2 }, ...contactRows(pen)],
    { x: m, y: P + 5, maxW: W - 2 * m, maxH: H - P - 5 - m, valign: "middle" },
  );
}

function frontDalga(pen: Pen) {
  const { W, H, B, portrait, ctx } = pen;
  const m = 6.5;
  const depth = portrait ? 19 : 14;
  const wave = (lift: number, a: number, b: number, color: string) => {
    ink(pen, color, false);
    ctx.beginPath();
    ctx.moveTo(-B, H - depth - lift + a);
    ctx.bezierCurveTo(W * 0.3, H - depth - lift - 9 + a, W * 0.58, H - depth - lift + 11 + b, W + B, H - depth - lift - 3 + b);
    ctx.lineTo(W + B, H + B);
    ctx.lineTo(-B, H + B);
    ctx.closePath();
    ctx.fill();
  };
  wave(3.2, 2.5, -2.5, mix(pen.accent, pen.bg, 0.62));
  wave(0, 0, 0, pen.accent);

  if (!portrait) {
    drawBlock(pen, [{ kind: "logo", width: 34, height: 15, gap: 2.2 }, ...identityRows(pen, { nameSize: 5 })], { x: m, y: m, maxW: W * 0.5 - m - 2, maxH: H - depth - 9 - m });
    const x = W * 0.54;
    drawBlock(pen, contactRows(pen), { x, y: m + 0.8, maxW: W - m - x, maxH: H - depth - 7 - m });
    return;
  }
  const top = drawBlock(pen, [{ kind: "logo", width: 38, height: 17, gap: 3 }, ...identityRows(pen, { nameSize: 4.8 })], { x: m, y: m, maxW: W - 2 * m, maxH: H * 0.36 });
  drawBlock(pen, contactRows(pen), { x: m, y: top.bottom + 4.5, maxW: W - 2 * m, maxH: H - depth - 11 - top.bottom - 4.5 });
}

const FRONT: Record<CardDesign["templateId"], (pen: Pen) => void> = {
  klasik: frontKlasik,
  minimal: frontMinimal,
  serit: frontSerit,
  kose: frontKose,
  diyagonal: frontDiyagonal,
  cerceve: frontCerceve,
  yarim: frontYarim,
  dalga: frontDalga,
};

// ─── Arka yüz ────────────────────────────────────────────────────────────────

function backLogo(pen: Pen) {
  const { W, H } = pen;
  const m = 7;
  const { fields } = pen.design;
  const website: TextRow = { text: fields.website, size: 2.3, weight: pen.weight.body, color: pen.muted, tracking: 0.08 };
  if (logoFit(pen, W * 0.72, H * 0.6)) {
    drawLogo(pen, W / 2, H / 2 - (website.text.trim() ? 2 : 0), W * 0.72, H * 0.6);
    drawBlock(pen, [website], { x: m, y: H - m - 5, maxW: W - 2 * m, maxH: 5, align: "center", valign: "bottom" });
    return;
  }
  const headline = fields.company.trim() || fields.name.trim();
  drawBlock(
    pen,
    [
      { text: headline, size: pen.portrait ? 5 : 6.2, weight: pen.weight.name, color: pen.text, foil: true, tracking: -0.01, gap: 0.6 },
      { kind: "rule", width: 12, color: pen.accent, before: 2.2, gap: 3.4 },
      website,
    ],
    { x: m, y: m, maxW: W - 2 * m, maxH: H - 2 * m, align: "center", valign: "middle" },
  );
}

function backQr(pen: Pen) {
  const { W, H, ctx } = pen;
  const qr = pen.images.qr;
  if (!qr) return backLogo(pen);
  const payload = cardQrPayload(pen.design);
  const tile = Math.min(W, H) * 0.54;
  const caption: TextRow = {
    text: payload?.kind === "url" ? pen.design.fields.website : "Rehbere eklemek için okutun",
    size: 2.3,
    weight: pen.weight.body,
    color: pen.muted,
    tracking: 0.04,
  };
  const x = (W - tile) / 2;
  const y = (H - tile) / 2 - 3;
  // Karekod her zaman açık zemin üzerinde koyu basılır; koyu kartlarda da okunur.
  ink(pen, "#ffffff", false);
  roundRectPath(ctx, x, y, tile, tile, 2.2);
  ctx.fill();
  if (pen.maskOn === null) {
    const pad = tile * 0.085;
    const smoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr, x + pad, y + pad, tile - 2 * pad, tile - 2 * pad);
    ctx.imageSmoothingEnabled = smoothing;
  }
  rect(pen, W / 2 - 5, y + tile + 3, 10, 0.4, pen.accent, true);
  drawBlock(pen, [caption], { x: 6, y: y + tile + 5, maxW: W - 12, maxH: 5, align: "center" });
}

function backDesen(pen: Pen) {
  const { W, H, B, ctx } = pen;
  const cell = 85 / 8;
  const startX = W / 2 - Math.ceil((W / 2 + B) / cell) * cell;
  const startY = H / 2 - Math.ceil((H / 2 + B) / cell) * cell;
  const tones = [pen.accent, mix(pen.accent, pen.bg, 0.45), mix(pen.accent, pen.bg, 0.76)];
  const hash = (i: number, j: number, salt: number) => {
    const value = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453;
    return value - Math.floor(value);
  };
  for (let j = 0; startY + j * cell < H + B; j++) {
    for (let i = 0; startX + i * cell < W + B; i++) {
      const x = startX + i * cell;
      const y = startY + j * cell;
      const pick = hash(i, j, 1);
      const tone = tones[Math.floor(hash(i, j, 2) * 3)];
      const corner = Math.floor(hash(i, j, 3) * 4);
      if (pick < 0.36) {
        // Çeyrek daire
        const cx = x + (corner % 2 ? cell : 0);
        const cy = y + (corner > 1 ? cell : 0);
        ink(pen, tone, false);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, cell, cell);
        ctx.clip();
        ctx.beginPath();
        ctx.arc(cx, cy, cell, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (pick < 0.54) {
        ink(pen, pen.accent, true);
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, cell * 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (pick < 0.78) {
        const points: Array<[number, number]> = [[x, y], [x + cell, y], [x + cell, y + cell], [x, y + cell]];
        points.splice(corner, 1);
        poly(pen, points, tone, false);
      }
    }
  }
}

// ─── Karekod ─────────────────────────────────────────────────────────────────

const vEscape = (value: string) => value.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, " ");

/** Karekodun içeriği: yeterli bilgi varsa rehber kaydı (vCard), yoksa web adresi. */
export function cardQrPayload(design: CardDesign): { kind: "vcard" | "url"; text: string } | null {
  const fields = Object.fromEntries(Object.entries(design.fields).map(([key, value]) => [key, value.trim()])) as CardDesign["fields"];
  if (fields.name && (fields.phone || fields.email)) {
    const parts = fields.name.split(/\s+/);
    const last = parts.length > 1 ? parts[parts.length - 1] : "";
    const first = parts.length > 1 ? parts.slice(0, -1).join(" ") : fields.name;
    const url = fields.website ? (/^https?:\/\//i.test(fields.website) ? fields.website : `https://${fields.website}`) : "";
    const lines = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `N:${vEscape(last)};${vEscape(first)};;;`,
      `FN:${vEscape(fields.name)}`,
      fields.title && `TITLE:${vEscape(fields.title)}`,
      fields.company && `ORG:${vEscape(fields.company)}`,
      fields.phone && `TEL;TYPE=CELL:${vEscape(fields.phone)}`,
      fields.email && `EMAIL:${vEscape(fields.email)}`,
      url && `URL:${vEscape(url)}`,
      fields.address && `ADR:;;${vEscape(fields.address)};;;;`,
      "END:VCARD",
    ];
    return { kind: "vcard", text: lines.filter(Boolean).join("\n") };
  }
  if (fields.website) return { kind: "url", text: /^https?:\/\//i.test(fields.website) ? fields.website : `https://${fields.website}` };
  return null;
}

/** Karekodu şeffaf zeminli, kenar boşluksuz bir canvas olarak üretir; kodlanacak bilgi yoksa null döner. */
export function buildQrCanvas(design: CardDesign): HTMLCanvasElement | null {
  const payload = cardQrPayload(design);
  if (!payload) return null;
  try {
    const qr = QRCode.create(payload.text, { errorCorrectionLevel: "M" });
    const count = qr.modules.size;
    const scale = Math.max(4, Math.ceil(520 / count));
    const canvas = document.createElement("canvas");
    canvas.width = count * scale;
    canvas.height = count * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#111111";
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.modules.get(row, col)) ctx.fillRect(col * scale, row * scale, scale, scale);
      }
    }
    return canvas;
  } catch {
    return null;
  }
}

// ─── Dışa açık çizim işlevleri ───────────────────────────────────────────────

/** Kartın kesim ölçüsü (mm), yöne göre. */
export function cardSizeMm(design: Pick<CardDesign, "orientation">): { w: number; h: number } {
  return design.orientation === "portrait"
    ? { w: CARD_PRODUCT.heightMm, h: CARD_PRODUCT.widthMm }
    : { w: CARD_PRODUCT.widthMm, h: CARD_PRODUCT.heightMm };
}

function draw(design: CardDesign, side: CardSide, images: CardImages, ppm: number, bleed: boolean, maskOn: string | null): HTMLCanvasElement {
  const { w: W, h: H } = cardSizeMm(design);
  const B = bleed ? CARD_PRODUCT.bleedMm : 0;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round((W + 2 * B) * ppm));
  canvas.height = Math.max(1, Math.round((H + 2 * B) * ppm));
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  // Yuvarlamadan doğan kesirli piksel, eksen başına ölçekle giderilir.
  const sx = canvas.width / (W + 2 * B);
  const sy = canvas.height / (H + 2 * B);
  ctx.scale(sx, sy);
  ctx.translate(B, B);
  ctx.imageSmoothingQuality = "high";

  const bg = design.background;
  const pen: Pen = {
    ctx,
    ppm: Math.min(sx, sy),
    W,
    H,
    B,
    portrait: design.orientation === "portrait",
    design: { ...design, fields: Object.fromEntries(Object.entries(design.fields).map(([key, value]) => [key, value.trim()])) as CardDesign["fields"] },
    images,
    maskOn,
    family: FONT_STACK[design.font],
    weight: FONT_WEIGHT[design.font],
    bg,
    accent: design.accent,
    text: design.textColor,
    muted: mix(design.textColor, bg, 0.3),
    onAccent: readableOn(design.accent, [bg, design.textColor]),
  };

  if (maskOn === null) rect(pen, -B, -B, W + 2 * B, H + 2 * B, bg);
  if (side === "front") FRONT[design.templateId](pen);
  else if (design.backStyle === "logo") backLogo(pen);
  else if (design.backStyle === "qr") backQr(pen);
  else if (design.backStyle === "desen") backDesen(pen);
  ctx.globalCompositeOperation = "source-over";
  return canvas;
}

/**
 * Kartın bir yüzünü çizer. `layer: "foil"` özel kaplama (kabartma lak, yaldız) alan öğelerin
 * — ad, logo ve vurgu şekilleri — siyah zemin üzerinde beyaz maskesini verir.
 */
export function renderCardFace(design: CardDesign, side: CardSide, images: CardImages, opts: RenderOptions): HTMLCanvasElement {
  if (opts.layer !== "foil") return draw(design, side, images, opts.pixelsPerMm, opts.bleed, null);
  const overlay = draw(design, side, images, opts.pixelsPerMm, opts.bleed, "#ffffff");
  const canvas = document.createElement("canvas");
  canvas.width = overlay.width;
  canvas.height = overlay.height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(overlay, 0, 0);
  }
  return canvas;
}

/** Özel kaplama alan öğeleri verilen renkte, şeffaf zemin üzerinde çizer (3B sahnedeki yüzey haritaları için). */
export function renderFoilOverlay(design: CardDesign, side: CardSide, images: CardImages, pixelsPerMm: number, color: string): HTMLCanvasElement {
  return draw(design, side, images, pixelsPerMm, false, color);
}

/** Tek yön baskıda arka yüz boş kâğıttır. */
export function isBlankBack(design: CardDesign, side: CardSide): boolean {
  return side === "back" && design.options.sides === 1;
}

/** Ekran ön izlemesi: taşma payı yok; tek yön baskıda arka yüz beyaz kâğıt olarak gelir. */
export function renderPreviewFace(design: CardDesign, side: CardSide, images: CardImages, pixelsPerMm: number): HTMLCanvasElement {
  if (!isBlankBack(design, side)) return renderCardFace(design, side, images, { pixelsPerMm, bleed: false });
  const { w, h } = cardSizeMm(design);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * pixelsPerMm);
  canvas.height = Math.round(h * pixelsPerMm);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#fbfaf7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

const PRINT_PPM = CARD_PRODUCT.dpi / 25.4;
const MAX_DATA_URL = 900 * 1024;

function toDataUrl(canvas: HTMLCanvasElement): string {
  const png = canvas.toDataURL("image/png");
  return png.length > MAX_DATA_URL ? canvas.toDataURL("image/jpeg", 0.92) : png;
}

/** Baskı dosyaları: 300 dpi, her kenarda 3 mm taşma payı (yatay kartta 1075×720 px). */
export function exportPrintImages(design: CardDesign, images: CardImages): { front: string; back: string | null } {
  const opts: RenderOptions = { pixelsPerMm: PRINT_PPM, bleed: true };
  return {
    front: toDataUrl(renderCardFace(design, "front", images, opts)),
    back: design.options.sides === 1 ? null : toDataUrl(renderCardFace(design, "back", images, opts)),
  };
}

/** Müşterinin indirdiği ön izleme: taşma payı olmadan, PNG. */
export function exportPreviewImages(design: CardDesign, images: CardImages): { front: string; back: string | null } {
  const opts: RenderOptions = { pixelsPerMm: PRINT_PPM, bleed: false };
  return {
    front: renderCardFace(design, "front", images, opts).toDataURL("image/png"),
    back: design.options.sides === 1 ? null : renderCardFace(design, "back", images, opts).toDataURL("image/png"),
  };
}
