import crypto from "crypto";
import fs from "fs";
import path from "path";

export const UPLOADS_DIR = path.resolve(process.cwd(), "uploads");
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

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
export async function saveImage(folder: "designs" | "ai", prefix: string, buffer: Buffer, kind: ImageKind) {
  const safePrefix = prefix.replace(/[^A-Za-z0-9-]/g, "");
  const fileName = `${safePrefix}-${crypto.randomBytes(8).toString("hex")}.${kind.ext}`;
  const dir = path.join(UPLOADS_DIR, folder);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, fileName), buffer);
  return { url: `/uploads/${folder}/${fileName}` };
}
