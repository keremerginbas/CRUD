import { SITE_URL } from "@shared/site";

const isProduction = process.env.NODE_ENV === "production";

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
  openaiApiKey: process.env.OPENAI_API_KEY ?? "",
};

export function isPayTRConfigured() {
  const { merchantId, merchantKey, merchantSalt } = ENV.paytr;
  return Boolean(merchantId && merchantKey && merchantSalt);
}

/** Yönetici girişi yalnızca güçlü bir oturum anahtarı ve şifre tanımlıysa açılır. */
export function isAdminLoginConfigured() {
  return ENV.jwtSecret.length >= 32 && ENV.adminPassword.length >= 10;
}
