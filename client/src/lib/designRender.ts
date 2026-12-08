/*
 * Branda yüzeyinin 2B çizimi. Aynı fonksiyon hem 3B ön izlemenin dokusunu hem de siparişe eklenen
 * düz üretim provasını üretir; böylece müşterinin gördüğü ile atölyeye giden görsel aynı kalır.
 * Metin, CSS yazı tipi aileleriyle 2B canvas üzerinde çizilir (ğ, ş, İ gibi harfler eksiksiz çıkar).
 */
import { TEXT_FONTS, type DesignState } from "@/lib/designState";

export type DesignImages = {
  logo: HTMLImageElement | null;
  print: HTMLImageElement | null;
};

/** Metnin yüzey üzerindeki sınırları, 0–1 aralığında (v yukarı doğru artar). */
export type TextBounds = { u0: number; u1: number; v0: number; v1: number };

type SurfaceDesign = Pick<
  DesignState,
  | "width"
  | "height"
  | "text"
  | "textColor"
  | "textFont"
  | "textSize"
  | "textX"
  | "textY"
  | "logoScale"
  | "logoX"
  | "logoY"
  | "logoRotation"
>;

/** En-boy oranını koruyan, uzun kenarı `longest` olan mantıksal çizim ölçüsü. */
export function surfaceSize(width: number, height: number, longest: number): { w: number; h: number } {
  const max = Math.max(width, height, 0.0001);
  return { w: (width / max) * longest, h: (height / max) * longest };
}

export function fontSpec(design: Pick<DesignState, "textFont">, px: number): string {
  const font = TEXT_FONTS[design.textFont];
  return `${font.weight} ${px}px ${font.family}`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && ctx.measureText(candidate).width > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function imageSize(image: HTMLImageElement): { iw: number; ih: number } {
  // Ölçüsü tanımsız SVG'lerde naturalWidth 0 gelebilir.
  return { iw: image.naturalWidth || image.width || 512, ih: image.naturalHeight || image.height || 512 };
}

/**
 * Baskı görseli, logo ve metni saydam zemin üzerine çizer. `w`×`h` mantıksal ölçüdür;
 * çağıran taraf gerekirse ctx.setTransform ile piksel ölçüsüne ölçekler.
 */
export function drawDesignOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  design: SurfaceDesign,
  images: DesignImages,
): TextBounds | null {
  if (images.print) {
    const { iw, ih } = imageSize(images.print);
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.drawImage(images.print, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
  }

  if (images.logo) {
    const { iw, ih } = imageSize(images.logo);
    const scale = Math.min((w * 0.38 * design.logoScale) / iw, (h * 0.38 * design.logoScale) / ih);
    ctx.save();
    // -1 ve 1 logoyu kenara yaslar (küçük bir payla); böylece köşeler erişilebilir olur.
    const margin = Math.min(w, h) * 0.04;
    const travelX = Math.max(0, w / 2 - (iw * scale) / 2 - margin);
    const travelY = Math.max(0, h / 2 - (ih * scale) / 2 - margin);
    ctx.translate(w / 2 + design.logoX * travelX, h / 2 - design.logoY * travelY);
    ctx.rotate((-design.logoRotation * Math.PI) / 180);
    ctx.drawImage(images.logo, (-iw * scale) / 2, (-ih * scale) / 2, iw * scale, ih * scale);
    ctx.restore();
  }

  const text = design.text.trim();
  if (!text) return null;

  // Metin her zaman yüzeye sığar: önce kelimelerden satıra bölünür, taşarsa punto küçültülür.
  const maxWidth = w * 0.9;
  const maxHeight = h * 0.9;
  const lineRatio = 1.18;
  let fontPx = Math.max(4, design.textSize * 0.5 * Math.min(w, h));
  let lines: string[] = [];
  let widest = 0;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    ctx.font = fontSpec(design, fontPx);
    lines = wrapLines(ctx, text, maxWidth);
    widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const fit = Math.min(1, maxWidth / widest, maxHeight / (fontPx * lineRatio * lines.length));
    if (fit >= 0.995) break;
    fontPx *= fit;
  }
  ctx.font = fontSpec(design, fontPx);
  widest = Math.max(...lines.map((line) => ctx.measureText(line).width));

  const lineHeight = fontPx * lineRatio;
  const blockHeight = lineHeight * lines.length;
  // Yazı bloğu hangi konuma alınırsa alınsın brandanın dışına taşmaz.
  const edge = Math.min(w, h) * 0.03;
  const within = (value: number, half: number, size: number) =>
    half * 2 + edge * 2 >= size ? size / 2 : Math.min(size - half - edge, Math.max(half + edge, value));
  const cx = within(w / 2 + design.textX * w * 0.25, widest / 2, w);
  const cy = within(h / 2 - design.textY * h * 0.25, blockHeight / 2, h);

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1, fontPx * 0.06);
  ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
  ctx.fillStyle = design.textColor;
  lines.forEach((line, index) => {
    const y = cy - blockHeight / 2 + lineHeight * (index + 0.5);
    ctx.strokeText(line, cx, y);
    ctx.fillText(line, cx, y);
  });
  ctx.restore();

  return {
    u0: (cx - widest / 2) / w,
    u1: (cx + widest / 2) / w,
    v0: 1 - (cy + blockHeight / 2) / h,
    v1: 1 - (cy - blockHeight / 2) / h,
  };
}

/** Brandanın düz (2B) provası: zemin rengi + baskı + logo + metin, gerçek en-boy oranında. */
export function renderProofCanvas(
  design: DesignState,
  images: DesignImages,
  longestSide = 1200,
): HTMLCanvasElement | null {
  const { w, h } = surfaceSize(design.width, design.height, longestSide);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = design.opacity;
  ctx.fillStyle = design.color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 1;
  drawDesignOverlay(ctx, canvas.width, canvas.height, design, images);
  return canvas;
}

const PROOF_MAX_BYTES = 400 * 1024;

function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Math.floor((base64.length * 3) / 4);
}

/**
 * Sepete/siparişe eklenen prova görseli. Uzun kenar en fazla 1200 px, veri ~400 KB altında.
 * Görsel dışa aktarılamazsa (ör. CORS'suz baskı görseli) null döner.
 */
export function renderProofDataUrl(design: DesignState, images: DesignImages): string | null {
  try {
    for (const side of [1200, 960, 720, 512]) {
      const canvas = renderProofCanvas(design, images, side);
      if (!canvas) return null;
      for (const quality of [0.86, 0.74, 0.6]) {
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        if (dataUrlBytes(dataUrl) <= PROOF_MAX_BYTES) return dataUrl;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Görseli yükler; `crossOrigin` verilirse canvas'ı kirletmeyecek şekilde ister. */
export function loadImage(url: string, crossOrigin?: "anonymous"): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (crossOrigin && !/^(data|blob):/i.test(url)) image.crossOrigin = crossOrigin;
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image-load-failed"));
    image.src = url;
  });
}
