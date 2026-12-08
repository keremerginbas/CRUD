import crypto from "crypto";
import type { CookieOptions, Request, Response } from "express";
import { parse as parseCookie } from "cookie";
import { jwtVerify, SignJWT } from "jose";
import { ENV, isAdminLoginConfigured } from "./env";

export const ADMIN_COOKIE = "brandan_admin";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export type SessionUser = { name: string; role: "admin" };

function secretKey() {
  return new TextEncoder().encode(ENV.jwtSecret);
}

function cookieOptions(): CookieOptions {
  return { httpOnly: true, path: "/", sameSite: "lax", secure: ENV.isProduction };
}

export function verifyAdminPassword(candidate: string): boolean {
  if (!isAdminLoginConfigured()) return false;
  const digest = (value: string) => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(digest(candidate), digest(ENV.adminPassword));
}

export async function startAdminSession(res: Response) {
  const token = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + SESSION_MS) / 1000))
    .sign(secretKey());
  res.cookie(ADMIN_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_MS });
}

export function endAdminSession(res: Response) {
  res.clearCookie(ADMIN_COOKIE, cookieOptions());
}

export async function readSession(req: Request): Promise<SessionUser | null> {
  if (!isAdminLoginConfigured()) return null;
  const token = parseCookie(req.headers.cookie ?? "")[ADMIN_COOKIE];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload.role === "admin" ? { name: "Yönetici", role: "admin" } : null;
  } catch {
    return null;
  }
}
