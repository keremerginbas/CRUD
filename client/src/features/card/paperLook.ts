/*
 * Kâğıt türlerinin görünümü: tamamı canvas üzerinde üretilen (indirme gerektirmeyen) dokular.
 * Renk dokusuna kraft tonu ve lif, tuale için keten örgüsü bindirilir; kabartma haritası ışığın
 * dokuyu yakalamasını sağlar.
 */
import { CARD_PAPERS, type CardPaperId } from "@shared/cards";

export type PaperLook = (typeof CARD_PAPERS)[number]["look"];

export function paperLookOf(paper: CardPaperId): PaperLook {
  return CARD_PAPERS.find((item) => item.id === paper)?.look ?? "smooth";
}

export const PAPER_SURFACE: Record<PaperLook, { roughness: number; thickness: number; core: string; bumpScale: number }> = {
  smooth: { roughness: 0.5, thickness: 0.05, core: "#f3f1ec", bumpScale: 0 },
  matte: { roughness: 0.94, thickness: 0.065, core: "#efece6", bumpScale: 0 },
  kraft: { roughness: 0.96, thickness: 0.045, core: "#b08a5c", bumpScale: 1.2 },
  textured: { roughness: 0.86, thickness: 0.055, core: "#f1eee6", bumpScale: 0.45 },
  velvet: { roughness: 1, thickness: 0.11, core: "#e9e6e0", bumpScale: 0.8 },
};

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map<string, HTMLCanvasElement>();

function cached(key: string, width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const id = `${key}:${width}x${height}`;
  let canvas = cache.get(id);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) paint(ctx);
    if (cache.size > 12) cache.clear();
    cache.set(id, canvas);
  }
  return canvas;
}

function fibres(ctx: CanvasRenderingContext2D, width: number, height: number, count: number, colors: string[], seed: number) {
  const next = random(seed);
  ctx.lineCap = "round";
  for (let index = 0; index < count; index++) {
    const x = next() * width;
    const y = next() * height;
    const angle = next() * Math.PI;
    const length = (4 + next() * 22) * (width / 1200);
    ctx.strokeStyle = colors[Math.floor(next() * colors.length)];
    ctx.globalAlpha = 0.05 + next() * 0.13;
    ctx.lineWidth = 0.6 + next() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(angle) * length * 0.5 + (next() - 0.5) * 4, y + Math.sin(angle) * length * 0.5 + (next() - 0.5) * 4, x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function weave(ctx: CanvasRenderingContext2D, width: number, height: number, dark: string, light: string, strength: number) {
  const period = Math.max(4, Math.round(width / 210));
  const next = random(7);
  for (let y = 0; y < height; y += period) {
    ctx.globalAlpha = strength * (0.6 + next() * 0.4);
    ctx.fillStyle = dark;
    ctx.fillRect(0, y, width, 1);
    ctx.fillStyle = light;
    ctx.fillRect(0, y + Math.floor(period / 2), width, 1);
  }
  for (let x = 0; x < width; x += period) {
    ctx.globalAlpha = strength * (0.5 + next() * 0.4);
    ctx.fillStyle = dark;
    ctx.fillRect(x, 0, 1, height);
    ctx.fillStyle = light;
    ctx.fillRect(x + Math.floor(period / 2), 0, 1, height);
  }
  ctx.globalAlpha = 1;
}

/** Baskının üzerine kâğıdın kendi rengini ve dokusunu bindirir (canvas yerinde değişir). */
export function applyPaperLook(canvas: HTMLCanvasElement, look: PaperLook) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width, height } = canvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (look === "kraft") {
    // Kraft kâğıtta beyaz mürekkep yoktur: açık renkler kâğıdın kahverengisine döner.
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#c79f6c";
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(
      cached("kraft-fibre", width, height, (layer) => fibres(layer, width, height, Math.round((width * height) / 900), ["#4a3018", "#6b4a27", "#f3ddb6"], 11)),
      0,
      0,
    );
  } else if (look === "textured") {
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(cached("linen", width, height, (layer) => weave(layer, width, height, "#000000", "#ffffff", 0.05)), 0, 0);
  } else if (look === "velvet") {
    // Kadife yüzey ışığı yutar; renkler bir ton derinleşir.
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#ecebee";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

/** Kabartma haritasını çizer: orta gri düz yüzey, açık tonlar yüksek. */
export function drawPaperBump(ctx: CanvasRenderingContext2D, width: number, height: number, look: PaperLook) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, width, height);
  if (look === "textured") ctx.drawImage(cached("linen-bump", width, height, (layer) => weave(layer, width, height, "#000000", "#ffffff", 0.55)), 0, 0);
  else if (look === "kraft") ctx.drawImage(cached("kraft-bump", width, height, (layer) => fibres(layer, width, height, Math.round((width * height) / 700), ["#000000", "#ffffff"], 23)), 0, 0);
  else if (look === "velvet") {
    ctx.drawImage(
      cached("velvet-bump", width, height, (layer) => {
        const next = random(5);
        for (let index = 0; index < (width * height) / 14; index++) {
          layer.globalAlpha = 0.1 + next() * 0.2;
          layer.fillStyle = next() > 0.5 ? "#ffffff" : "#000000";
          layer.fillRect(next() * width, next() * height, 1.5, 1.5);
        }
      }),
      0,
      0,
    );
  }
}
