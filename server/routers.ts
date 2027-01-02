import crypto from "crypto";
import path from "path";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getTrafficStats } from "./stats";
import { calculateCardPrice, CARD_ORDERS_OPEN, CARD_PRODUCT, describeCardOptions, sanitizeCardDesign } from "@shared/cards";
import { calculateUnitPrice, getProductBySlug, isSizeAllowed, products } from "@shared/catalog";
import { endAdminSession, startAdminSession, verifyAdminPassword } from "./_core/auth";
import { ENV, isAdminLoginConfigured, isPayTRConfigured } from "./_core/env";
import { notifyOwnerByEmail } from "./_core/mail";
import { sendOrderWebhook } from "./_core/webhook";
import { sendOrderConfirmation, sendOrderShipped, sendPaymentReceived } from "./customerMail";
import { clientIp, enforceRateLimit } from "./_core/rateLimit";
import { adminProcedure, publicProcedure, router } from "./_core/trpc";
import { aiRouter } from "./ai/router";
import { blogAutoStatus, generateAndPublishPost, GenerationInProgressError } from "./blog/auto";
import {
  createBlogPost,
  createContactMessage,
  createOrder,
  deleteBlogPost,
  getAllBlogPostsForAdmin,
  getAllOrders,
  getBlogPostBySlug,
  getContactMessages,
  getOrderById,
  getOrderByNumber,
  getOrderItems,
  getOrderStats,
  getPublishedBlogPosts,
  setContactMessageRead,
  updateBlogPost,
  updateOrderStatus,
} from "./db";
import { generatePayTRPostData } from "./paytr";
import { decodeImageDataUrl, saveImage, UPLOADS_DIR } from "./storage";

const HOUR = 60 * 60 * 1000;

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();

const orderItemInput = z.object({
  /** "card": kartvizit paketi. Belirtilmezse branda kalemidir. */
  kind: z.enum(["tarp", "card"]).optional(),
  productSlug: z.string().max(64).optional(),
  /** Eski sepetlerde yalnızca ürün adı bulunur; ürün eşleştirmesi için kullanılır, fiyatı etkilemez. */
  productName: z.string().max(256).optional(),
  quantity: z.number().int().min(1).max(100),
  width: z.coerce.number().min(0).max(100).optional(),
  height: z.coerce.number().min(0).max(100).optional(),
  color: optionalText(64),
  material: optionalText(128),
  customText: optionalText(200),
  designData: z.record(z.string(), z.unknown()).optional(),
  designImage: z.string().max(7_500_000).optional(),
  /** Kartvizitin arka yüz baskı görseli. */
  designImageBack: z.string().max(7_500_000).optional(),
});

const orderInput = z.object({
  customerName: text(120),
  customerEmail: z.string().trim().email().max(320),
  customerPhone: z
    .string()
    .trim()
    .regex(/^[0-9+() -]{10,20}$/, "Geçerli bir telefon numarası girin."),
  shippingAddress: text(600),
  city: text(128),
  district: optionalText(128),
  postalCode: optionalText(10),
  notes: optionalText(1000),
  items: z.array(orderItemInput).min(1).max(20),
});

const ORDER_STATUSES = ["pending", "paid", "confirmed", "production", "preparing", "shipped", "delivered", "cancelled"] as const;

/** PayTR sipariş numarasında yalnızca harf ve rakam kabul eder. */
export function generateOrderNumber(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = Array.from(crypto.randomBytes(10), byte => alphabet[byte % alphabet.length]).join("");
  return `BC${Date.now().toString(36).toUpperCase()}${random}`;
}

function resolveProduct(item: z.infer<typeof orderItemInput>) {
  return (
    (item.productSlug && getProductBySlug(item.productSlug)) ||
    (item.productName && products.find(product => product.name === item.productName)) ||
    undefined
  );
}

/**
 * Sipariş kalemlerinin fiyatını katalogdan hesaplar. İstemcinin gönderdiği
 * hiçbir fiyat kullanılmaz; ölçü ürün sınırlarının dışındaysa sipariş reddedilir.
 */
export function priceOrderItems(items: z.infer<typeof orderItemInput>[]) {
  const priced = items.map(item => {
    if (item.kind === "card") {
      if (!CARD_ORDERS_OPEN) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Kartvizit siparişi henüz açık değil. Lütfen teklif için bizimle iletişime geçin." });
      }
      // Kartvizit paket olarak satılır: adet tasarımın içindedir, sepette tek kalemdir.
      const design = sanitizeCardDesign(item.designData);
      const unitPrice = calculateCardPrice(design.options);
      return {
        kind: "card" as const,
        product: { id: CARD_PRODUCT.id, name: CARD_PRODUCT.name },
        width: null,
        height: null,
        sizeLabel: `${CARD_PRODUCT.widthMm} x ${CARD_PRODUCT.heightMm} mm`,
        quantity: 1,
        unitPrice,
        totalPrice: unitPrice,
        color: design.background,
        material: describeCardOptions(design.options),
        customText: [design.fields.name, design.fields.company].filter(Boolean).join(" · ") || undefined,
        designData: { ...design, kind: "card" } as Record<string, unknown>,
        designImage: item.designImage,
        designImageBack: design.options.sides === 2 ? item.designImageBack : undefined,
      };
    }

    const product = resolveProduct(item);
    if (!product) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Sepetteki bir ürün artık satışta değil. Lütfen sepeti güncelleyin." });
    }
    const width = Math.round((item.width ?? 0) * 100) / 100;
    const height = Math.round((item.height ?? 0) * 100) / 100;
    if (!isSizeAllowed(product, width, height)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `${product.name} için ölçü ${product.minWidth}-${product.maxWidth} m genişlik ve ${product.minHeight}-${product.maxHeight} m yükseklik arasında olmalıdır.`,
      });
    }
    const unitPrice = calculateUnitPrice(product, width, height);
    return {
      kind: "tarp" as const,
      product: { id: product.id, name: product.name },
      width: width as number | null,
      height: height as number | null,
      sizeLabel: `${width} x ${height} m`,
      quantity: item.quantity,
      unitPrice,
      totalPrice: unitPrice * item.quantity,
      color: item.color,
      material: item.material && product.materials.includes(item.material) ? item.material : product.materials[0],
      customText: item.customText,
      designData: cleanDesignData(item.designData ?? {}),
      designImage: item.designImage,
      designImageBack: undefined as string | undefined,
    };
  });
  const totalAmount = priced.reduce((sum, item) => sum + item.totalPrice, 0);
  return { priced, totalAmount };
}

function maskName(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map(part => `${part[0]}${"*".repeat(Math.min(Math.max(part.length - 1, 1), 6))}`)
    .join(" ");
}

function formatTRY(amount: number) {
  return `${amount.toLocaleString("tr-TR")} ₺`;
}

/**
 * Tasarım verisindeki baskı görseli yalnızca bu sitenin ürettiği dosya olabilir;
 * dış adresler ve gömülü veriler sipariş kaydına alınmaz.
 */
export function cleanDesignData(designData: Record<string, unknown>): Record<string, unknown> {
  const cleaned = { ...designData };
  delete cleaned.designImage;
  if (typeof cleaned.printImageUrl !== "string" || !/^\/uploads\/ai\/[A-Za-z0-9-]+\.(webp|png|jpg)$/.test(cleaned.printImageUrl)) {
    cleaned.printImageUrl = null;
  }
  cleaned.aiPrompt = typeof cleaned.aiPrompt === "string" ? cleaned.aiPrompt.slice(0, 600) : null;
  return cleaned;
}

export const appRouter = router({
  ai: aiRouter,

  auth: router({
    me: publicProcedure.query(({ ctx }) => ctx.user),

    login: publicProcedure.input(z.object({ password: z.string().min(1).max(200) })).mutation(async ({ ctx, input }) => {
      enforceRateLimit(ctx.req, "admin-login", 5, 15 * 60 * 1000);
      if (!isAdminLoginConfigured()) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Yönetici girişi yapılandırılmamış. Sunucuda ADMIN_PASSWORD ve JWT_SECRET tanımlanmalı.",
        });
      }
      if (!verifyAdminPassword(input.password)) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Şifre hatalı." });
      }
      await startAdminSession(ctx.res);
      return { success: true } as const;
    }),

    logout: publicProcedure.mutation(({ ctx }) => {
      endAdminSession(ctx.res);
      return { success: true } as const;
    }),
  }),

  orders: router({
    create: publicProcedure.input(orderInput).mutation(async ({ ctx, input }) => {
      enforceRateLimit(ctx.req, "order-create", 10, HOUR);

      const { priced, totalAmount } = priceOrderItems(input.items);
      const orderNumber = generateOrderNumber();

      const items = await Promise.all(
        priced.map(async (item, index) => {
          const designData: Record<string, unknown> = { ...item.designData };
          const image = decodeImageDataUrl(item.designImage);
          let designImagePath: string | null = null;
          if (image) {
            const saved = await saveImage("designs", `${orderNumber}-${index + 1}`, image.buffer, image.kind);
            designImagePath = saved.url;
            designData.designImagePath = saved.url;
            designData.designImageUrl = `${ENV.siteUrl}${saved.url}`;
          }
          const backImage = decodeImageDataUrl(item.designImageBack);
          if (backImage) {
            const saved = await saveImage("designs", `${orderNumber}-${index + 1}-arka`, backImage.buffer, backImage.kind);
            designData.designImageBackPath = saved.url;
          }
          return { ...item, designData, designImagePath };
        })
      );

      await createOrder(
        {
          orderNumber,
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          customerPhone: input.customerPhone,
          shippingAddress: input.shippingAddress,
          city: input.city,
          district: input.district,
          postalCode: input.postalCode,
          notes: input.notes,
          totalAmount: totalAmount.toFixed(2),
          status: "pending",
          paymentStatus: "pending",
        },
        items.map(item => ({
          productId: item.product.id,
          productName: item.product.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toFixed(2),
          totalPrice: item.totalPrice.toFixed(2),
          width: item.width === null ? null : item.width.toFixed(2),
          height: item.height === null ? null : item.height.toFixed(2),
          color: item.color,
          material: item.material,
          customText: item.customText,
          designData: item.designData,
        }))
      );

      let iframeToken = "";
      let paymentMode: "paytr" | "manual" = "manual";
      let paymentNotice = "Siparişiniz alındı. Ödeme ve üretim detayları için sizinle iletişime geçeceğiz.";

      if (isPayTRConfigured()) {
        const postData = generatePayTRPostData(ENV.paytr, {
          merchantOid: orderNumber,
          email: input.customerEmail,
          paymentAmount: Math.round(totalAmount * 100),
          currency: "TL",
          userName: input.customerName,
          userAddress: `${input.shippingAddress}, ${input.city}`,
          userPhone: input.customerPhone,
          merchantOkUrl: `${ENV.siteUrl}/odeme-basarili?order=${orderNumber}`,
          merchantFailUrl: `${ENV.siteUrl}/odeme-basarisiz?order=${orderNumber}`,
          userBasket: items.map(item => ({ name: item.product.name, price: item.unitPrice.toFixed(2), quantity: item.quantity })),
          userIp: clientIp(ctx.req),
          debugOn: ENV.paytr.testMode ? 1 : 0,
          testMode: ENV.paytr.testMode ? 1 : 0,
          timeoutLimit: 30,
          noInstallment: 0,
          maxInstallment: 0,
        });

        let data: { status?: string; token?: string; reason?: string };
        try {
          const response = await fetch("https://www.paytr.com/odeme/api/get-token", {
            method: "POST",
            body: new URLSearchParams(Object.entries(postData).map(([key, value]) => [key, String(value)])),
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            signal: AbortSignal.timeout(20_000),
          });
          data = (await response.json()) as typeof data;
        } catch (error) {
          console.error("[PayTR] Ödeme ekranı isteği başarısız:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: `Ödeme ekranı açılamadı. Siparişiniz ${orderNumber} numarasıyla kaydedildi; lütfen bizimle iletişime geçin.`,
          });
        }
        if (data.status !== "success" || !data.token) {
          console.error("[PayTR] Token alınamadı:", data.reason);
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Ödeme ekranı hazırlanamadı. Siparişiniz ${orderNumber} numarasıyla kaydedildi; lütfen bizimle iletişime geçin.`,
          });
        }
        iframeToken = data.token;
        paymentMode = "paytr";
        paymentNotice = "Güvenli ödeme ekranına yönlendiriliyorsunuz.";
      }

      const summary = [
        `Sipariş No: ${orderNumber}`,
        `Müşteri: ${input.customerName}`,
        `Telefon: ${input.customerPhone}`,
        `E-posta: ${input.customerEmail}`,
        `Adres: ${input.shippingAddress}, ${input.district ? `${input.district} / ` : ""}${input.city}`,
        "",
        ...items.flatMap((item, index) => [
          `${index + 1}) ${item.product.name}: ${item.sizeLabel}, ${item.kind === "card" ? "1 paket" : `${item.quantity} adet`}, ${formatTRY(item.totalPrice)}`,
          `   Malzeme: ${item.material} | Renk: ${item.color ?? "-"} | Yazı: ${item.customText ?? "-"}`,
          ...(item.designImagePath ? [`   Tasarım: ${ENV.siteUrl}${item.designImagePath}`] : []),
          ...(typeof item.designData.designImageBackPath === "string" ? [`   Arka yüz: ${ENV.siteUrl}${item.designData.designImageBackPath}`] : []),
        ]),
        "",
        `Toplam: ${formatTRY(totalAmount)}`,
        `Sipariş: ${ENV.siteUrl}/siparis/${orderNumber}`,
      ].join("\n");

      // Bildirim siparişi bekletmez; hata olursa yalnızca kayda geçer.
      // Tasarım görselleri e-postaya ek olarak da konur; atölye bağlantıya tıklamadan görür.
      const mailAttachments = items.flatMap((item, index) =>
        item.designImagePath
          ? [{ filename: `${orderNumber}-${index + 1}${path.extname(item.designImagePath)}`, path: path.join(UPLOADS_DIR, item.designImagePath.replace(/^\/uploads\//, "")) }]
          : []
      );
      void notifyOwnerByEmail(`Yeni sipariş: ${orderNumber} (${formatTRY(totalAmount)})`, summary, mailAttachments);
      void sendOrderConfirmation(
        {
          orderNumber,
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          totalAmount,
          items: items.map(item => ({
            productName: item.product.name,
            width: item.width,
            height: item.height,
            quantity: item.quantity,
            material: item.material,
            customText: item.customText,
            totalPrice: item.totalPrice,
          })),
        },
        paymentMode
      );
      void sendOrderWebhook("order.created", {
        orderNumber,
        totalAmount,
        paymentMode,
        /** WhatsApp'a olduğu gibi gönderilebilecek hazır Türkçe özet. */
        message: `🟠 Yeni Brandan siparişi\n${summary}`,
        /** İlk kalemin tasarım görseli; WhatsApp mesajına resim olarak eklenebilir. */
        imageUrl: items.find(item => item.designImagePath) ? `${ENV.siteUrl}${items.find(item => item.designImagePath)!.designImagePath}` : null,
        notifyWhatsapp: ENV.ownerWhatsapp,
        customer: {
          name: input.customerName,
          phone: input.customerPhone,
          email: input.customerEmail,
          address: input.shippingAddress,
          district: input.district ?? null,
          city: input.city,
          notes: input.notes ?? null,
        },
        items: items.map(item => ({
          productName: item.product.name,
          width: item.width,
          height: item.height,
          quantity: item.quantity,
          material: item.material,
          color: item.color ?? null,
          text: item.customText ?? null,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
          designImageUrl: item.designImagePath ? `${ENV.siteUrl}${item.designImagePath}` : null,
          printImageUrl: typeof item.designData.printImageUrl === "string" ? `${ENV.siteUrl}${item.designData.printImageUrl}` : null,
          aiPrompt: item.designData.aiPrompt ?? null,
        })),
        orderUrl: `${ENV.siteUrl}/siparis/${orderNumber}`,
      });

      const ownerWhatsAppUrl = `https://wa.me/${ENV.ownerWhatsapp}?text=${encodeURIComponent(
        `Merhaba, ${orderNumber} numaralı siparişimi oluşturdum.\n${ENV.siteUrl}/siparis/${orderNumber}`
      )}`;

      return { orderNumber, iframeToken, paymentMode, paymentNotice, totalAmount, ownerWhatsAppUrl };
    }),

    /** Herkese açık sipariş takibi: iletişim ve adres bilgisi döndürmez. */
    byOrderNumber: publicProcedure.input(z.object({ orderNumber: z.string().trim().min(6).max(32) })).query(async ({ ctx, input }) => {
      enforceRateLimit(ctx.req, "order-lookup", 60, HOUR);
      const order = await getOrderByNumber(input.orderNumber);
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Sipariş bulunamadı." });
      const items = await getOrderItems(order.id);
      return {
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        totalAmount: String(order.totalAmount),
        createdAt: order.createdAt,
        paidAt: order.paidAt,
        trackingNumber: order.trackingNumber,
        customerName: maskName(order.customerName),
        city: order.city,
        items: items.map(item => ({
          productName: item.productName,
          quantity: item.quantity,
          width: item.width,
          height: item.height,
          color: item.color,
          material: item.material,
          customText: item.customText,
          unitPrice: String(item.unitPrice),
          totalPrice: String(item.totalPrice),
          designImagePath: typeof item.designData?.designImagePath === "string" ? item.designData.designImagePath : null,
        })),
      };
    }),
  }),

  contact: router({
    send: publicProcedure
      .input(
        z.object({
          name: text(128),
          phone: z.string().trim().regex(/^[0-9+() -]{10,20}$/, "Geçerli bir telefon numarası girin."),
          email: z.union([z.literal(""), z.string().trim().email().max(320)]).optional(),
          message: text(4000),
          /** Gizli alan: gerçek kullanıcılar boş bırakır, botlar doldurur. */
          website: z.string().max(200).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        enforceRateLimit(ctx.req, "contact", 5, HOUR);
        if (input.website) return { success: true } as const;
        await createContactMessage({
          name: input.name,
          phone: input.phone,
          email: input.email || null,
          message: input.message,
        });
        void notifyOwnerByEmail(
          `Yeni iletişim mesajı: ${input.name}`,
          `Ad: ${input.name}\nTelefon: ${input.phone}\nE-posta: ${input.email || "-"}\n\n${input.message}`
        );
        return { success: true } as const;
      }),
  }),

  blog: router({
    list: publicProcedure.query(() => getPublishedBlogPosts()),

    bySlug: publicProcedure.input(z.object({ slug: z.string().max(256) })).query(async ({ input }) => {
      const post = await getBlogPostBySlug(input.slug);
      if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "Blog yazısı bulunamadı." });
      return post;
    }),

    adminList: adminProcedure.query(() => getAllBlogPostsForAdmin()),

    autoStatus: adminProcedure.query(() => blogAutoStatus()),

    /** Zamanlamayı beklemeden hemen bir yazı üretip yayınlar. */
    generateNow: adminProcedure.mutation(async ({ ctx }) => {
      enforceRateLimit(ctx.req, "blog-generate", 6, HOUR);
      try {
        return await generateAndPublishPost();
      } catch (error) {
        if (error instanceof GenerationInProgressError) {
          throw new TRPCError({ code: "CONFLICT", message: "Şu anda bir yazı hazırlanıyor. Birkaç dakika sonra listeyi yenileyin." });
        }
        console.error("[Blog] Elle üretim başarısız:", (error as Error).message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Yazı üretilemedi. Biraz sonra tekrar deneyin." });
      }
    }),

    create: adminProcedure
      .input(
        z.object({
          slug: z.string().trim().regex(/^[a-z0-9-]{3,200}$/, "Adres yalnızca küçük harf, rakam ve tire içerebilir."),
          title: text(512),
          excerpt: text(1000),
          content: z.string().max(60_000).optional(),
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          readTime: optionalText(32),
          author: optionalText(128),
          category: optionalText(128),
          tags: z.array(z.string().max(64)).max(12).optional(),
          isPublished: z.boolean().optional(),
        })
      )
      .mutation(async ({ input }) => {
        await createBlogPost({ ...input, tags: input.tags ?? [] });
        return { success: true } as const;
      }),

    update: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          title: text(512).optional(),
          excerpt: text(1000).optional(),
          content: z.string().max(60_000).optional(),
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          readTime: optionalText(32),
          author: optionalText(128),
          category: optionalText(128),
          tags: z.array(z.string().max(64)).max(12).optional(),
          isPublished: z.boolean().optional(),
        })
      )
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateBlogPost(id, data);
        return { success: true } as const;
      }),

    delete: adminProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ input }) => {
      await deleteBlogPost(input.id);
      return { success: true } as const;
    }),
  }),

  admin: router({
    stats: adminProcedure.query(() => getOrderStats()),
    traffic: adminProcedure
      .input(z.object({ days: z.number().int().min(1).max(365).default(30) }).optional())
      .query(({ input }) => getTrafficStats(input?.days ?? 30)),
    allOrders: adminProcedure.query(() => getAllOrders()),
    recentOrders: adminProcedure.query(async () => (await getAllOrders()).slice(0, 10)),

    orderById: adminProcedure.input(z.object({ id: z.number().int() })).query(async ({ input }) => {
      const order = await getOrderById(input.id);
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Sipariş bulunamadı." });
      return { ...order, items: await getOrderItems(order.id) };
    }),

    updateOrderStatus: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          status: z.enum(ORDER_STATUSES),
          trackingNumber: optionalText(128),
          /** Havale veya elden ödeme gibi PayTR dışı ödemeleri yönetici işaretler. */
          paymentStatus: z.enum(["pending", "paid", "failed"]).optional(),
        })
      )
      .mutation(async ({ input }) => {
        const before = await getOrderById(input.id);
        if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Sipariş bulunamadı." });

        // Durum "Ödendi" seçildiyse ödeme de alınmış sayılır.
        const paymentStatus = input.status === "paid" ? "paid" : (input.paymentStatus ?? before.paymentStatus);
        const becamePaid = paymentStatus === "paid" && before.paymentStatus !== "paid";
        await updateOrderStatus(input.id, {
          status: input.status,
          trackingNumber: input.trackingNumber,
          paymentStatus,
          paidAt: paymentStatus === "paid" ? (becamePaid ? new Date() : before.paidAt) : null,
        });

        if (becamePaid) {
          void sendPaymentReceived({
            orderNumber: before.orderNumber,
            customerName: before.customerName,
            customerEmail: before.customerEmail,
            totalAmount: parseFloat(String(before.totalAmount)),
          });
        }
        // Müşteriye "kargolandı" postası yalnızca durum ilk kez kargolandıya geçtiğinde gider.
        if (input.status === "shipped" && before.status !== "shipped") {
          void sendOrderShipped(before, input.trackingNumber ?? before.trackingNumber);
        }
        return { success: true } as const;
      }),

    messages: adminProcedure.query(() => getContactMessages()),

    setMessageRead: adminProcedure.input(z.object({ id: z.number().int(), isRead: z.boolean() })).mutation(async ({ input }) => {
      await setContactMessageRead(input.id, input.isRead);
      return { success: true } as const;
    }),
  }),
});

export type AppRouter = typeof appRouter;
