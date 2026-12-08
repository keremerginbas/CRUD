import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  getAllCategories,
  getAllProducts,
  getFeaturedProducts,
  getProductBySlug,
  getProductById,
  getProductsByCategory,
  createProduct,
  updateProduct,
  deleteProduct,
  createOrder,
  getOrderByNumber,
  getOrderById,
  getOrderItems,
  getUserOrders,
  getAllOrders,
  updateOrderStatus,
  updateOrderPayment,
  getOrderStats,
  getAllBlogPosts,
  getBlogPostBySlug,
  createBlogPost,
  updateBlogPost,
  deleteBlogPost,
} from "./db";
import { generatePayTRPostData, verifyPayTRCallback } from "./paytr";
import { nanoid } from "nanoid";
import { notifyOwner } from "./_core/notification";
import { storagePut } from "./storage";

// Admin middleware
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Admin yetkisi gereklidir" });
  }
  return next({ ctx });
});

const OWNER_WHATSAPP_NUMBER = process.env.OWNER_WHATSAPP_NUMBER || "905418663030";

function dataUrlToBuffer(dataUrl?: string): { buffer: Buffer; ext: "png" | "jpg" | "jpeg" | "webp"; contentType: string } | null {
  if (!dataUrl) return null;
  const match = dataUrl.match(/^data:(image\/(png|jpe?g|webp));base64,(.+)$/);
  if (!match) return null;

  const contentType = match[1];
  const ext = match[2] === "jpeg" ? "jpg" : (match[2] as "png" | "jpg" | "webp");
  return { buffer: Buffer.from(match[3], "base64"), ext, contentType };
}

function buildOwnerWhatsAppMessage(args: {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  city: string;
  district?: string;
  totalAmount: string;
  items: Array<Record<string, unknown>>;
  orderUrl: string;
}) {
  const lines = [
    "🟠 Yeni Brandan Siparişi",
    `Sipariş No: ${args.orderNumber}`,
    `Müşteri: ${args.customerName}`,
    `Telefon: ${args.customerPhone}`,
    `E-posta: ${args.customerEmail}`,
    `Adres: ${args.shippingAddress}`,
    `Şehir: ${args.city}${args.district ? ` / ${args.district}` : ""}`,
    "",
    "Sipariş Kalemleri:",
    ...args.items.flatMap((item, index) => {
      const designData = (item.designData || {}) as Record<string, unknown>;
      return [
        `${index + 1}) ${String(item.productName || "Ürün")}`,
        `   Ölçü: ${String(item.width || "-")} x ${String(item.height || "-")} m`,
        `   Malzeme: ${String(item.material || "-")}`,
        `   Renk: ${String(item.color || "-")}`,
        `   Yazı: ${String(item.customText || "-")}`,
        `   Adet: ${String(item.quantity || 1)}`,
        `   Tutar: ${Number(item.totalPrice || 0).toLocaleString("tr-TR")} ₺`,
        designData.designImageUrl ? `   Tasarım Görseli: ${String(designData.designImageUrl)}` : "   Tasarım Görseli: Görsel alınamadı",
      ];
    }),
    "",
    `Toplam: ${Number(args.totalAmount).toLocaleString("tr-TR")} ₺`,
    `Sipariş Linki: ${args.orderUrl}`,
  ];

  return lines.join("\n");
}

function buildOwnerWhatsAppUrl(message: string) {
  return `https://wa.me/${OWNER_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export const appRouter = router({
  system: systemRouter,

  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  // ─── Categories ──────────────────────────────────────────────────────────
  categories: router({
    list: publicProcedure.query(async () => {
      return getAllCategories();
    }),
  }),

  // ─── Products ────────────────────────────────────────────────────────────
  products: router({
    list: publicProcedure.query(async () => {
      return getAllProducts();
    }),
    featured: publicProcedure.query(async () => {
      return getFeaturedProducts();
    }),
    bySlug: publicProcedure
      .input(z.object({ slug: z.string() }))
      .query(async ({ input }) => {
        const product = await getProductBySlug(input.slug);
        if (!product) throw new TRPCError({ code: "NOT_FOUND", message: "Ürün bulunamadı" });
        return product;
      }),
    byCategory: publicProcedure
      .input(z.object({ categoryId: z.number() }))
      .query(async ({ input }) => {
        return getProductsByCategory(input.categoryId);
      }),
    create: adminProcedure
      .input(z.object({
        categoryId: z.number(),
        name: z.string(),
        slug: z.string(),
        description: z.string().optional(),
        shortDescription: z.string().optional(),
        basePrice: z.string(),
        pricePerSqm: z.string(),
        imageUrl: z.string().optional(),
        materials: z.array(z.string()).optional(),
        colors: z.array(z.string()).optional(),
        isFeatured: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        await createProduct({
          ...input,
          materials: input.materials ? JSON.stringify(input.materials) as unknown as string[] : undefined,
          colors: input.colors ? JSON.stringify(input.colors) as unknown as string[] : undefined,
        });
        return { success: true };
      }),
    update: adminProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().optional(),
        description: z.string().optional(),
        basePrice: z.string().optional(),
        pricePerSqm: z.string().optional(),
        isActive: z.boolean().optional(),
        isFeatured: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateProduct(id, data);
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteProduct(input.id);
        return { success: true };
      }),
  }),

  // ─── Orders ──────────────────────────────────────────────────────────────
  orders: router({
    create: publicProcedure
      .input(z.object({
        customerName: z.string(),
        customerEmail: z.string().email(),
        customerPhone: z.string(),
        shippingAddress: z.string(),
        city: z.string(),
        district: z.string().optional(),
        postalCode: z.string().optional(),
        notes: z.string().optional(),
        sessionId: z.string().optional(),
        items: z.array(z.object({
          productId: z.number().optional(),
          productName: z.string(),
          quantity: z.number(),
          unitPrice: z.string(),
          totalPrice: z.string(),
          width: z.string().optional(),
          height: z.string().optional(),
          color: z.string().optional(),
          material: z.string().optional(),
          customText: z.string().optional(),
          logoUrl: z.string().optional(),
          designData: z.record(z.string(), z.unknown()).optional(),
          designImage: z.string().optional(),
        })),
        totalAmount: z.string(),
        origin: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        const userId = ctx.user?.id;
        const orderNumber = `BC-${Date.now()}-${nanoid(6).toUpperCase()}`;
        const siteUrl = (process.env.PUBLIC_SITE_URL || input.origin || "https://brandan.com.tr").replace(/\/$/, "");

        const enrichedItems = await Promise.all(input.items.map(async (item, index) => {
          const designData = { ...(item.designData || {}) } as Record<string, unknown>;
          const image = dataUrlToBuffer(item.designImage);

          if (image) {
            const upload = await storagePut(
              `designs/${orderNumber}-${index + 1}.${image.ext}`,
              image.buffer,
              image.contentType
            );
            designData.designImagePath = upload.url;
            designData.designImageUrl = `${siteUrl}${upload.url}`;
          }

          return { ...item, designData };
        }));

        const order = await createOrder(
          {
            userId,
            orderNumber,
            customerName: input.customerName,
            customerEmail: input.customerEmail,
            customerPhone: input.customerPhone,
            shippingAddress: input.shippingAddress,
            city: input.city,
            district: input.district,
            postalCode: input.postalCode,
            notes: input.notes,
            totalAmount: input.totalAmount,
            status: "pending",
          },
          enrichedItems.map(item => ({
            orderId: 0,
            productId: item.productId,
            productName: item.productName,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
            width: item.width,
            height: item.height,
            color: item.color,
            material: item.material,
            customText: item.customText,
            logoUrl: item.logoUrl,
            designData: item.designData,
          }))
        );

        // PayTR token oluştur. PayTR canlıya alınmadan önce .env içindeki üç zorunlu değer tanımlanmalıdır.
        const merchantId = process.env.PAYTR_MERCHANT_ID || "";
        const merchantKey = process.env.PAYTR_MERCHANT_KEY || "";
        const merchantSalt = process.env.PAYTR_MERCHANT_SALT || "";
        const paytrEnabled = Boolean(merchantId && merchantKey && merchantSalt);
        const paytrTestMode = process.env.PAYTR_TEST_MODE === "1" || process.env.NODE_ENV === "development";

        let iframeToken = "";
        let paymentMode: "paytr" | "manual" = "manual";
        let paymentNotice = paytrEnabled
          ? "PayTR ödeme sayfası hazırlanıyor."
          : "PayTR bilgileri henüz tanımlı olmadığı için sipariş ödeme bekliyor olarak oluşturuldu.";

        if (paytrEnabled) {
          try {
            const paymentAmount = Math.round(parseFloat(input.totalAmount) * 100);
            const userIp = (ctx.req.headers['x-forwarded-for'] as string || ctx.req.socket.remoteAddress || "127.0.0.1").split(",")[0].trim().replace("::ffff:", "");

            const postData = generatePayTRPostData(
              { merchantId, merchantKey, merchantSalt },
              {
                merchantOid: orderNumber,
                email: input.customerEmail,
                paymentAmount,
                currency: "TL",
                userName: input.customerName,
                userAddress: `${input.shippingAddress}, ${input.city}`,
                userPhone: input.customerPhone,
                merchantOkUrl: `${siteUrl}/odeme-basarili?order=${orderNumber}`,
                merchantFailUrl: `${siteUrl}/odeme-basarisiz?order=${orderNumber}`,
                userBasket: enrichedItems.map(item => ({
                  name: item.productName,
                  price: String(Math.round(parseFloat(item.unitPrice) * 100) / 100),
                  quantity: item.quantity,
                })),
                userIp,
                debugOn: paytrTestMode ? 1 : 0,
                testMode: paytrTestMode ? 1 : 0,
                timeoutLimit: 30,
                noInstallment: 0,
                maxInstallment: 0,
              }
            );

            const formData = new URLSearchParams();
            Object.entries(postData).forEach(([k, v]) => formData.append(k, String(v)));

            const response = await fetch("https://www.paytr.com/odeme/api/get-token", {
              method: "POST",
              body: formData,
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
            });
            const data = await response.json() as { status: string; token?: string; reason?: string };
            if (data.status === "success" && data.token) {
              iframeToken = data.token;
              paymentMode = "paytr";
              paymentNotice = "PayTR güvenli ödeme ekranına yönlendiriliyorsunuz.";
            } else {
              console.error("PayTR token error:", data.reason);
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: `PayTR ödeme ekranı hazırlanamadı: ${data.reason || "PayTR cevap vermedi"}`,
              });
            }
          } catch (e) {
            if (e instanceof TRPCError) throw e;
            console.error("PayTR request failed:", e);
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PayTR bağlantısı kurulamadı. Lütfen PayTR bilgilerinizin doğru olduğundan emin olun." });
          }
        }

        const ownerWhatsAppMessage = buildOwnerWhatsAppMessage({
          orderNumber,
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          customerPhone: input.customerPhone,
          shippingAddress: input.shippingAddress,
          city: input.city,
          district: input.district,
          totalAmount: input.totalAmount,
          items: enrichedItems,
          orderUrl: `${siteUrl}/siparis/${orderNumber}`,
        });
        const ownerWhatsAppUrl = buildOwnerWhatsAppUrl(ownerWhatsAppMessage);

        // Admin bildirimi
        try {
          await notifyOwner({
            title: `🛒 Yeni Sipariş: ${orderNumber}`,
            content: `${input.customerName} tarafından ${parseFloat(input.totalAmount).toLocaleString("tr-TR")} ₺ tutarında yeni sipariş oluşturuldu.\nMüşteri: ${input.customerEmail} | Tel: ${input.customerPhone}\nWhatsApp: ${ownerWhatsAppUrl}`,
          });
        } catch (e) {
          console.error("Notification failed:", e);
        }

        return { orderNumber, iframeToken, orderId: order?.id, paymentMode, paymentNotice, ownerWhatsAppUrl };
      }),

    byOrderNumber: publicProcedure
      .input(z.object({ orderNumber: z.string() }))
      .query(async ({ ctx, input }) => {
        const order = await getOrderByNumber(input.orderNumber);
        if (!order) throw new TRPCError({ code: "NOT_FOUND" });
        if (ctx.user && ctx.user.role !== "admin" && order.userId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        const items = await getOrderItems(order.id);
        return { ...order, items };
      }),

    myOrders: protectedProcedure.query(async ({ ctx }) => {
      return getUserOrders(ctx.user.id);
    }),

    paytrCallback: publicProcedure
      .input(z.object({
        merchant_oid: z.string(),
        status: z.string(),
        total_amount: z.string(),
        hash: z.string(),
      }))
      .mutation(async ({ input }) => {
        const merchantKey = process.env.PAYTR_MERCHANT_KEY || "";
        const merchantSalt = process.env.PAYTR_MERCHANT_SALT || "";

        if (merchantKey && merchantSalt) {
          const isValid = verifyPayTRCallback(
            { merchantId: "", merchantKey, merchantSalt },
            input.merchant_oid,
            input.status,
            input.total_amount,
            input.hash
          );
          if (!isValid) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Geçersiz hash" });
          }
        }

        if (input.status === "success") {
          await updateOrderPayment(input.merchant_oid, input.hash);
        }

        return "OK";
      }),
  }),

  // ─── Blog Posts ──────────────────────────────────────────────────────────
  blog: router({
    list: publicProcedure.query(async () => {
      return getAllBlogPosts();
    }),

    bySlug: publicProcedure
      .input(z.object({ slug: z.string() }))
      .query(async ({ input }) => {
        const post = await getBlogPostBySlug(input.slug);
        if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "Blog yazısı bulunamadı" });
        return post;
      }),

    create: adminProcedure
      .input(z.object({
        slug: z.string(),
        title: z.string(),
        excerpt: z.string(),
        content: z.string().optional(),
        date: z.string(),
        readTime: z.string().optional(),
        author: z.string().optional(),
        category: z.string().optional(),
        tags: z.array(z.string()).optional(),
        imageUrl: z.string().optional(),
        isPublished: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        await createBlogPost({
          ...input,
          tags: input.tags || [],
        });
        return { success: true };
      }),

    update: adminProcedure
      .input(z.object({
        id: z.number(),
        slug: z.string().optional(),
        title: z.string().optional(),
        excerpt: z.string().optional(),
        content: z.string().optional(),
        date: z.string().optional(),
        readTime: z.string().optional(),
        author: z.string().optional(),
        category: z.string().optional(),
        tags: z.array(z.string()).optional(),
        imageUrl: z.string().optional(),
        isPublished: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateBlogPost(id, data);
        return { success: true };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteBlogPost(input.id);
        return { success: true };
      }),
  }),

  // ─── Designer ───────────────────────────────────────────────────────────
  designer: router({
    uploadLogo: publicProcedure
      .input(z.object({ file: z.instanceof(File) }))
      .mutation(async ({ input }) => {
        try {
          const buffer = await input.file.arrayBuffer();
          const fileName = `logo-${nanoid(8)}.${input.file.name.split(".").pop()}`;
          const { url } = await storagePut(fileName, new Uint8Array(buffer), input.file.type);
          return { url };
        } catch (err) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Logo yüklenirken hata oluştu" });
        }
      }),
  }),

  // ─── Admin ───────────────────────────────────────────────────────────────
  admin: router({
    stats: adminProcedure.query(async () => {
      const raw = await getOrderStats();
      return {
        totalOrders: raw.total ?? 0,
        pendingOrders: raw.pending ?? 0,
        shippedOrders: raw.shipped ?? 0,
        totalRevenue: raw.totalRevenue ?? 0,
      };
    }),

    allOrders: adminProcedure.query(async () => {
      return getAllOrders();
    }),

    recentOrders: adminProcedure.query(async () => {
      const all = await getAllOrders();
      return all.slice(0, 10);
    }),

    orderById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const order = await getOrderById(input.id);
        if (!order) throw new TRPCError({ code: "NOT_FOUND" });
        const items = await getOrderItems(order.id);
        return { ...order, items };
      }),

    updateOrderStatus: adminProcedure
      .input(z.object({
        id: z.number(),
        status: z.enum(["pending", "confirmed", "production", "shipped", "delivered", "cancelled"]),
        trackingNumber: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        await updateOrderStatus(input.id, input.status, input.trackingNumber);
        return { success: true };
      }),
  }),
});

export type AppRouter = typeof appRouter;
