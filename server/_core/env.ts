import { SITE_URL } from "@shared/site";

// Sunucu her zaman üretim modunda çalışır; geliştirme modu yalnızca "npm run dev"
// (--dev) ile açılır. Barındırma panelindeki veya .env içindeki NODE_ENV değeri
// yanlış olsa bile canlı site derlenmiş dosyaları sunar.
const isProduction = !process.argv.includes("--dev");

export const ENV = {
  isProduction,
  port: parseInt(process.env.PORT || "3000", 10),
  databaseUrl: process.env.DATABASE_URL ?? "",
  /** Ödeme dönüş adresleri ve bildirim bağlantıları bu adresten üretilir; istemciden gelen değer kullanılmaz. */
  siteUrl: (process.env.PUBLIC_SITE_URL || SITE_URL).replace(/\/+$/, ""),
  jwtSecret: process.env.JWT_SECRET ?? "",
  adminPassword: process.env.ADMIN_PASSWORD ?? "",
  ownerWhatsapp: (process.env.OWNER_WHATSAPP_NUMBER || "905418663030").replace(/\D/g, ""),
  paytr: {
    merchantId: process.env.PAYTR_MERCHANT_ID ?? "",
    merchantKey: process.env.PAYTR_MERCHANT_KEY ?? "",
    merchantSalt: process.env.PAYTR_MERCHANT_SALT ?? "",
    testMode: process.env.PAYTR_TEST_MODE === "1",
  },
  smtp: {
    host: process.env.SMTP_HOST ?? "",
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.SMTP_FROM ?? "",
    notifyTo: process.env.NOTIFY_EMAIL ?? "",
  },
  /** Sipariş olaylarının gönderileceği otomasyon adresi (n8n, Make vb.). https zorunludur (yerel deneme hariç). */
  orderWebhook: {
    url: /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(process.env.ORDER_WEBHOOK_URL ?? "") ? (process.env.ORDER_WEBHOOK_URL as string) : "",
    secret: process.env.ORDER_WEBHOOK_SECRET ?? "",
  },
  /** Otomatik blog: yapay zeka belirli aralıklarla konu seçer, yazar, görsel üretir ve yayınlar. */
  blog: {
    auto: process.env.BLOG_AUTO_ENABLED !== "0",
    intervalDays: Math.max(0.5, parseFloat(process.env.BLOG_INTERVAL_DAYS || "3.5") || 3.5),
    model: process.env.OPENAI_BLOG_MODEL || "gpt-6.2-astra",
    withImage: process.env.BLOG_IMAGE_ENABLED !== "0",
  },
  ai: {
    apiKey: process.env.OPENAI_API_KEY ?? "",
    textModel: process.env.OPENAI_TEXT_MODEL || "gpt-6-luna",
    imageModel: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-flare",
    imageQuality: process.env.OPENAI_IMAGE_QUALITY || "medium",
    chatPerHour: parseInt(process.env.AI_CHAT_PER_HOUR || "30", 10) || 30,
    imagePerVisitorPerDay: parseInt(process.env.AI_IMAGE_PER_VISITOR || "5", 10) || 5,
    imageDailyLimit: parseInt(process.env.AI_IMAGE_DAILY_LIMIT || "200", 10) || 200,
    chatDailyLimit: parseInt(process.env.AI_CHAT_DAILY_LIMIT || "3000", 10) || 3000,
  },
};

export function isAiConfigured() {
  return ENV.ai.apiKey.length > 0;
}

export function isPayTRConfigured() {
  const { merchantId, merchantKey, merchantSalt } = ENV.paytr;
  return Boolean(merchantId && merchantKey && merchantSalt);
}

/** Yönetici girişi yalnızca güçlü bir oturum anahtarı ve şifre tanımlıysa açılır. */
export function isAdminLoginConfigured() {
  return ENV.jwtSecret.length >= 32 && ENV.adminPassword.length >= 10;
}
