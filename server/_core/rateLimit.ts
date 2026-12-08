import { TRPCError } from "@trpc/server";
import type { Request } from "express";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

// Süresi dolan kayıtları temizle; süreç kapanışını engellemesin.
setInterval(() => {
  const now = Date.now();
  buckets.forEach((bucket, key) => {
    if (bucket.resetAt <= now) buckets.delete(key);
  });
}, 60_000).unref();

export function clientIp(req: Request): string {
  return (req.ip || req.socket?.remoteAddress || "unknown").replace("::ffff:", "");
}

/** Pencere içinde `limit` aşıldıysa false döner; aşılmadıysa sayacı artırır. */
export function takeToken(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

export function enforceRateLimit(req: Request, name: string, limit: number, windowMs: number) {
  if (!takeToken(`${name}:${clientIp(req)}`, limit, windowMs)) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Çok fazla istek gönderildi. Lütfen biraz sonra tekrar deneyin.",
    });
  }
}

export function resetRateLimits() {
  buckets.clear();
}
