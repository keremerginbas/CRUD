import "dotenv/config";
import mysql from "mysql2/promise";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import {
  aiUsage,
  blogPosts,
  contactMessages,
  orderItems,
  orders,
  type InsertBlogPost,
  type InsertContactMessage,
  type InsertOrder,
  type InsertOrderItem,
} from "../drizzle/schema";

let _db: MySql2Database | null = null;

export function getDb(): MySql2Database | null {
  const dbUrl = process.env.DATABASE_URL;
  if (!_db && dbUrl) {
    try {
      // Zaman damgaları her iki yönde de UTC olarak aktarılır. Aksi halde sunucunun
      // saat dilimi (Türkiye, UTC+3) iki kez uygulanır ve tarihler 3 saat ileri görünür.
      const pool = mysql.createPool({ uri: dbUrl, timezone: "Z" });
      pool.pool.on("connection", connection => {
        connection.query("SET time_zone = '+00:00'");
      });
      _db = drizzle(pool);
    } catch (error) {
      console.error("[Database] Bağlantı kurulamadı:", error);
      _db = null;
    }
  }
  return _db;
}

/**
 * MariaDB JSON sütunlarını metin olarak döndürür, MySQL ise nesne olarak.
 * İki veritabanında da aynı sonucu almak için metin gelirse çözümlenir.
 */
function parseJson<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value !== "string") return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function normalizePost<T extends { tags: unknown }>(post: T) {
  const tags = parseJson<unknown>(post.tags, []);
  return { ...post, tags: Array.isArray(tags) ? tags.map(String) : [] };
}

function requireDb(): MySql2Database {
  const db = getDb();
  if (!db) throw new Error("Veritabanı bağlantısı yok (DATABASE_URL tanımlı mı?)");
  return db;
}

// ─── Siparişler ──────────────────────────────────────────────────────────────

export type OrderStatus = NonNullable<InsertOrder["status"]>;

/** Sipariş ve kalemleri tek işlemde yazılır; biri başarısız olursa hiçbiri kalmaz. */
export async function createOrder(orderData: InsertOrder, items: Omit<InsertOrderItem, "orderId">[]) {
  return requireDb().transaction(async tx => {
    const [result] = await tx.insert(orders).values(orderData);
    const orderId = result.insertId;
    if (items.length > 0) {
      await tx.insert(orderItems).values(items.map(item => ({ ...item, orderId })));
    }
    return { id: orderId };
  });
}

export async function getOrderByNumber(orderNumber: string) {
  const db = getDb();
  if (!db) return undefined;
  const [row] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);
  return row ? withPaidAt(row) : undefined;
}

export async function getOrderById(id: number) {
  const db = getDb();
  if (!db) return undefined;
  const [row] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  return row ? withPaidAt(row) : undefined;
}

export async function getOrderItems(orderId: number) {
  const db = getDb();
  if (!db) return [];
  const rows = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  return rows.map(row => ({ ...row, designData: parseJson<Record<string, unknown>>(row.designData, {}) }));
}

export async function getAllOrders() {
  const db = getDb();
  if (!db) return [];
  const rows = await db.select().from(orders).orderBy(desc(orders.createdAt));
  return rows.map(withPaidAt);
}

export type PaymentStatus = NonNullable<InsertOrder["paymentStatus"]>;

/**
 * Ödeme tarihi yalnızca ödeme alınmış siparişte anlamlıdır. Bazı kurulumlarda
 * sütun her güncellemede kendiliğinden bugünün tarihini aldığı için, ödenmemiş
 * siparişte tarih gösterilmez.
 */
function withPaidAt<T extends { paymentStatus: string; paidAt: Date | null }>(order: T): T {
  return order.paymentStatus === "paid" ? order : { ...order, paidAt: null };
}

export async function updateOrderStatus(
  id: number,
  changes: { status: OrderStatus; trackingNumber?: string; paymentStatus?: PaymentStatus; paidAt?: Date | null }
) {
  const { status, trackingNumber, paymentStatus, paidAt } = changes;
  await requireDb()
    .update(orders)
    .set({
      status,
      ...(trackingNumber !== undefined ? { trackingNumber } : {}),
      ...(paymentStatus !== undefined ? { paymentStatus } : {}),
      ...(paidAt !== undefined ? { paidAt } : {}),
    })
    .where(eq(orders.id, id));
}

/**
 * Ödemeyi yalnızca daha önce ödenmemiş siparişte işler. PayTR aynı bildirimi
 * tekrar gönderirse sipariş durumu (ör. "kargolandı") geri alınmaz.
 */
export async function markOrderPaid(orderNumber: string, paytrHash: string) {
  await requireDb()
    .update(orders)
    .set({ paymentStatus: "paid", status: "paid", paidAt: new Date(), paytrToken: paytrHash, paytrMerchantOid: orderNumber })
    .where(and(eq(orders.orderNumber, orderNumber), ne(orders.paymentStatus, "paid")));
}

export async function markOrderPaymentFailed(orderNumber: string) {
  await requireDb()
    .update(orders)
    .set({ paymentStatus: "failed" })
    .where(and(eq(orders.orderNumber, orderNumber), ne(orders.paymentStatus, "paid")));
}

export async function getOrderStats() {
  const all = await getAllOrders();
  const paid = all.filter(order => order.paymentStatus === "paid");
  return {
    totalOrders: all.length,
    pendingOrders: all.filter(order => order.status === "pending").length,
    paidOrders: paid.length,
    shippedOrders: all.filter(order => order.status === "shipped").length,
    // Ciro yalnızca ödemesi alınmış ve iptal edilmemiş siparişlerden hesaplanır.
    totalRevenue: paid
      .filter(order => order.status !== "cancelled")
      .reduce((sum, order) => sum + parseFloat(String(order.totalAmount)), 0),
  };
}

// ─── Blog ────────────────────────────────────────────────────────────────────

export async function getPublishedBlogPosts() {
  const db = getDb();
  if (!db) return [];
  const rows = await db.select().from(blogPosts).where(eq(blogPosts.isPublished, true)).orderBy(desc(blogPosts.date), desc(blogPosts.id));
  return rows.map(normalizePost);
}

export async function getAllBlogPostsForAdmin() {
  const db = getDb();
  if (!db) return [];
  const rows = await db.select().from(blogPosts).orderBy(desc(blogPosts.date), desc(blogPosts.id));
  return rows.map(normalizePost);
}

export async function getBlogPostBySlug(slug: string) {
  const db = getDb();
  if (!db) return undefined;
  const [row] = await db
    .select()
    .from(blogPosts)
    .where(and(eq(blogPosts.slug, slug), eq(blogPosts.isPublished, true)))
    .limit(1);
  return row ? normalizePost(row) : undefined;
}

export async function createBlogPost(data: InsertBlogPost) {
  await requireDb().insert(blogPosts).values(data);
}

export async function updateBlogPost(id: number, data: Partial<InsertBlogPost>) {
  await requireDb().update(blogPosts).set(data).where(eq(blogPosts.id, id));
}

export async function deleteBlogPost(id: number) {
  await requireDb().delete(blogPosts).where(eq(blogPosts.id, id));
}

// ─── İletişim mesajları ──────────────────────────────────────────────────────

export async function createContactMessage(data: InsertContactMessage) {
  await requireDb().insert(contactMessages).values(data);
}

export async function getContactMessages() {
  const db = getDb();
  if (!db) return [];
  return db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(500);
}

export async function setContactMessageRead(id: number, isRead: boolean) {
  await requireDb().update(contactMessages).set({ isRead }).where(eq(contactMessages.id, id));
}

// ─── Yapay zeka kullanım sayacı ──────────────────────────────────────────────

/** Bugünün sayacını bir artırır ve yeni değeri döndürür. Veritabanı yoksa null döner. */
export async function incrementAiUsage(kind: "chat" | "image"): Promise<number | null> {
  const db = getDb();
  if (!db) return null;
  const day = new Date().toISOString().slice(0, 10);
  await db
    .insert(aiUsage)
    .values({ day, kind, count: 1 })
    .onDuplicateKeyUpdate({ set: { count: sql`${aiUsage.count} + 1` } });
  const [row] = await db.select().from(aiUsage).where(and(eq(aiUsage.day, day), eq(aiUsage.kind, kind))).limit(1);
  return row?.count ?? null;
}

export async function getAiUsageToday() {
  const db = getDb();
  if (!db) return { chat: 0, image: 0 };
  const day = new Date().toISOString().slice(0, 10);
  const rows = await db.select().from(aiUsage).where(eq(aiUsage.day, day));
  return {
    chat: rows.find(row => row.kind === "chat")?.count ?? 0,
    image: rows.find(row => row.kind === "image")?.count ?? 0,
  };
}

/**
 * Bir işi yalnızca bir sürecin yapmasını sağlar: anahtar ilk kez yazılabiliyorsa true döner.
 * Sunucu birden fazla süreçle çalışsa da aynı blog yazısı iki kez üretilmez.
 */
export async function claimOnce(key: string, kind: string): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  try {
    await db.insert(aiUsage).values({ day: key.slice(0, 10), kind: kind.slice(0, 16), count: 1 });
    return true;
  } catch {
    return false;
  }
}

/** Yayında olsun olmasın en son eklenen blog yazısının zamanı. */
export async function getLatestBlogPostTime(): Promise<Date | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db.select({ createdAt: blogPosts.createdAt }).from(blogPosts).orderBy(desc(blogPosts.createdAt)).limit(1);
  return row?.createdAt ?? null;
}

export async function blogSlugExists(slug: string): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const [row] = await db.select({ id: blogPosts.id }).from(blogPosts).where(eq(blogPosts.slug, slug)).limit(1);
  return Boolean(row);
}

/**
 * Süreçler arası kilit: aynı anda yalnızca bir blog yazısı üretilir. Kilit bir satırda
 * tutulur ve sahibi çökerse `staleSeconds` sonra kendiliğinden serbest kalır.
 * Veritabanı yoksa kilit alınamaz (false döner).
 */
export async function acquireLock(name: string, staleSeconds: number): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const now = Math.floor(Date.now() / 1000);
  const key = and(eq(aiUsage.day, "lock"), eq(aiUsage.kind, name.slice(0, 16)));
  const [result] = await db
    .update(aiUsage)
    .set({ count: now })
    .where(and(key, sql`${aiUsage.count} < ${now - staleSeconds}`));
  if (result.affectedRows === 1) return true;
  const [existing] = await db.select().from(aiUsage).where(key).limit(1);
  if (existing) return false;
  try {
    await db.insert(aiUsage).values({ day: "lock", kind: name.slice(0, 16), count: now });
    return true;
  } catch {
    return false;
  }
}

export async function releaseLock(name: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  await db
    .update(aiUsage)
    .set({ count: 0 })
    .where(and(eq(aiUsage.day, "lock"), eq(aiUsage.kind, name.slice(0, 16))));
}
