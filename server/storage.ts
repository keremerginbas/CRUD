import crypto from "crypto";
import fs from "fs";
import path from "path";

export const UPLOADS_DIR = path.resolve(process.cwd(), "uploads");
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type ImageKind = { ext: "png" | "jpg" | "webp"; contentType: string };

/** Dosya türünü istemcinin beyanına değil, içeriğin ilk baytlarına göre belirler. */
export function sniffImage(buffer: Buffer): ImageKind | null {
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: "png", contentType: "image/png" };
  }
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  if (buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return { ext: "webp", contentType: "image/webp" };
  }
  return null;
}

export function decodeImageDataUrl(dataUrl: string | undefined): { buffer: Buffer; kind: ImageKind } | null {
  if (!dataUrl) return null;
  const match = /^data:image\/(?:png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  // base64 uzunluğundan boyutu çözmeden önce kontrol et.
  if (match[1].length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4) return null;
  const buffer = Buffer.from(match[1], "base64");
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null;
  const kind = sniffImage(buffer);
  return kind ? { buffer, kind } : null;
}

/**
 * Görseli uploads/<folder>/ altına tahmin edilemez bir adla kaydeder.
 * Dosya adı tamamen sunucuda üretilir; istemciden gelen ad kullanılmaz.
 */
export async function saveImage(folder: "designs" | "ai" | "blog", prefix: string, buffer: Buffer, kind: ImageKind) {
  const safePrefix = prefix.replace(/[^A-Za-z0-9-]/g, "");
  const fileName = `${safePrefix}-${crypto.randomBytes(8).toString("hex")}.${kind.ext}`;
  const dir = path.join(UPLOADS_DIR, folder);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, fileName), buffer);
  return { url: `/uploads/${folder}/${fileName}` };
}

// ─── Arka plan görsel işleri ─────────────────────────────────────────────────
// Büyük görsellerin üretimi bir dakikayı aşabildiği için istek hemen yanıtlanır,
// sonuç dosyaya yazılır ve tarayıcı durumu sorar. Durum dosyada tutulduğu için
// sunucu birden fazla süreçle çalışsa da her süreç aynı sonucu görür.

export type ImageJob = { status: "pending" | "done" | "error"; startedAt: number; url?: string; message?: string };

const JOBS_DIR = path.join(UPLOADS_DIR, "ai", ".jobs");
const jobPath = (id: string) => path.join(JOBS_DIR, `${id}.json`);
const isJobId = (id: string) => /^[a-f0-9]{16}$/.test(id);

export function newJobId(): string {
  return crypto.randomBytes(8).toString("hex");
}

export async function writeImageJob(id: string, job: ImageJob) {
  if (!isJobId(id)) throw new Error("Geçersiz iş kimliği");
  await fs.promises.mkdir(JOBS_DIR, { recursive: true });
  await fs.promises.writeFile(jobPath(id), JSON.stringify(job));
}

export async function readImageJob(id: string): Promise<ImageJob | null> {
  if (!isJobId(id)) return null;
  try {
    return JSON.parse(await fs.promises.readFile(jobPath(id), "utf-8")) as ImageJob;
  } catch {
    return null;
  }
}

/** Üretilen görseli iş kimliğiyle adlandırarak kaydeder. */
export async function saveJobImage(id: string, buffer: Buffer, kind: ImageKind) {
  if (!isJobId(id)) throw new Error("Geçersiz iş kimliği");
  const dir = path.join(UPLOADS_DIR, "ai");
  await fs.promises.mkdir(dir, { recursive: true });
  const fileName = `ai-${id}.${kind.ext}`;
  await fs.promises.writeFile(path.join(dir, fileName), buffer);
  return { url: `/uploads/ai/${fileName}` };
}
