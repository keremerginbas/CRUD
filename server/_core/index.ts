import "dotenv/config";
import compression from "compression";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import fs from "fs";
import { createServer } from "http";
import path from "path";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { maybeGenerateScheduledPost, startBlogScheduler } from "../blog/auto";
import { SITE_URL } from "../../shared/site";
import { classifyReferrer, cleanPath, detectBot, recordBot, recordView, visitorHash } from "../stats";
import { registerPayTRCallbackRoutes } from "../paytrCallback";
import { appRouter } from "../routers";
import { renderLlmsTxt, renderRobots, renderSitemap } from "../seo";
import { UPLOADS_DIR } from "../storage";
import { createContext } from "./context";
import { ENV, isAdminLoginConfigured, isPayTRConfigured } from "./env";
import { clientIp, takeToken } from "./rateLimit";

export async function createApp() {
  const app = express();
  const server = createServer(app);

  // Plesk/nginx arkasında gerçek ziyaretçi IP'si ve https bilgisi için.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(
    helmet({
      // Geliştirmede Vite satır içi betik kullandığı için içerik politikası yalnızca üretimde açılır.
      contentSecurityPolicy: ENV.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "https://www.paytr.com"],
              styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
              fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
              imgSrc: ["'self'", "data:", "blob:"],
              connectSrc: ["'self'", "blob:", "data:"],
              workerSrc: ["'self'", "blob:"],
              frameSrc: ["https://www.paytr.com"],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'", "https://www.paytr.com"],
              frameAncestors: ["'self'"],
            },
          }
        : false,
      // Alt alan adları (webmail, mail) başka sunucu ve sertifikalarla çalışabilir;
      // HTTPS zorunluluğu yalnızca bu site için bildirilir.
      hsts: { maxAge: 15552000, includeSubDomains: false },
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(compression());

  // PayTR bildirimi form verisi gönderir; diğer istekler JSON'dur.
  app.use(express.urlencoded({ limit: "100kb", extended: false }));
  app.use(express.json({ limit: "12mb" }));

  // Yalnızca görsel dosyaları sunulur; yüklenen bir dosya asla sayfa olarak çalıştırılamaz.
  app.use("/uploads", (req, res, next) => {
    if (!/\.(png|jpe?g|webp)$/i.test(req.path)) {
      res.status(404).end();
      return;
    }
    // Blog kapak görselleri arama motorlarında çıkabilir; müşteri tasarımları çıkmaz.
    if (!req.path.startsWith("/blog/")) res.setHeader("X-Robots-Tag", "noindex");
    next();
  });
  app.use("/uploads", express.static(UPLOADS_DIR, { index: false, dotfiles: "deny", maxAge: "30d" }));
  app.use("/uploads", (_req, res) => {
    res.status(404).end();
  });

  registerPayTRCallbackRoutes(app);

  // Otomatik blog: ziyaretler, sunucu uykudan uyandığında sıradaki yazının kontrolünü tetikler.
  // Kontrol isteği bekletmez ve en fazla on dakikada bir çalışır.
  app.use((_req, _res, next) => {
    void maybeGenerateScheduledPost();
    next();
  });

  app.use("/api/trpc", (req: Request, res: Response, next: NextFunction) => {
    if (!takeToken(`api:${clientIp(req)}`, 240, 60_000)) {
      res.status(429).json({ error: "Çok fazla istek. Lütfen biraz sonra tekrar deneyin." });
      return;
    }
    next();
  });
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
      onError({ error, path }) {
        if (error.code === "INTERNAL_SERVER_ERROR") console.error(`[API] ${path}:`, error);
      },
    })
  );
  // Ziyaret sayacı: tarayıcı her sayfa geçişinde yolu bildirir. Çerez ve IP saklanmaz.
  app.post("/api/pv", (req: Request, res: Response) => {
    res.status(204).end();
    const userAgent = String(req.headers["user-agent"] ?? "");
    const pagePath = cleanPath(req.body?.p);
    if (!pagePath || detectBot(userAgent)) return;
    if (!takeToken(`pv:${clientIp(req)}`, 60, 60_000)) return;
    const referrer = typeof req.body?.r === "string" ? req.body.r.slice(0, 500) : "";
    const source = req.body?.first === true ? classifyReferrer(referrer, new URL(SITE_URL).hostname) : "";
    void recordView(pagePath, source, visitorHash(clientIp(req), userAgent, new Date().toISOString().slice(0, 10)));
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Arama motoru ve yapay zeka robotlarının sayfa ziyaretleri (görünürlük göstergesi).
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (req.method === "GET" && !/\.[a-z0-9]{2,5}$/i.test(req.path)) {
      const bot = detectBot(String(req.headers["user-agent"] ?? ""));
      const pagePath = bot ? cleanPath(req.path) : null;
      if (bot && pagePath) void recordBot(pagePath, bot);
    }
    next();
  });

  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send(renderRobots());
  });
  app.get("/sitemap.xml", async (_req, res, next) => {
    try {
      res.type("application/xml").send(await renderSitemap());
    } catch (error) {
      next(error);
    }
  });
  app.get("/llms.txt", async (_req, res, next) => {
    try {
      res.type("text/plain").send(await renderLlmsTxt());
    } catch (error) {
      next(error);
    }
  });

  if (ENV.isProduction) {
    const { serveStatic } = await import("./static");
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[Server]", error);
    if (!res.headersSent) res.status(500).type("text/plain").send("Sunucu hatası");
  });

  return { app, server };
}

/**
 * Yeni sürüm yüklendiğinde sunucuyu kendiliğinden yeniden başlatır.
 * Derlenmiş dosyalar değişip 20 saniye boyunca sabit kaldığında süreç kapanır;
 * barındırma tarafındaki uygulama yöneticisi (Passenger) bir sonraki istekte
 * yeni dosyalarla yeniden açar. Böylece güncellemeden sonra elle yeniden
 * başlatmayı unutmak eski sürümün yayında kalmasına yol açmaz.
 */
function restartWhenBuildChanges(server: import("http").Server) {
  const files = [import.meta.filename, path.resolve(import.meta.dirname, "template.html")];
  const stamp = () =>
    files
      .map(file => {
        try {
          return fs.statSync(file).mtimeMs;
        } catch {
          return 0;
        }
      })
      .join(":");
  const started = stamp();
  let changed = "";
  let stableChecks = 0;
  setInterval(() => {
    const current = stamp();
    if (current === started) return;
    if (current !== changed) {
      changed = current;
      stableChecks = 0;
      return;
    }
    stableChecks += 1;
    if (stableChecks < 2 || current.includes("0:") || current.endsWith(":0")) return;
    console.log("[Server] Yeni sürüm algılandı, yeniden başlatılıyor.");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  }, 10_000).unref();
}

async function start() {
  const { server } = await createApp();

  if (ENV.isProduction) {
    if (!ENV.databaseUrl) console.warn("[Config] DATABASE_URL tanımlı değil: sipariş, blog ve iletişim formu çalışmaz.");
    if (!isPayTRConfigured()) console.warn("[Config] PayTR bilgileri eksik: siparişler ödeme alınmadan kaydedilir.");
    if (!isAdminLoginConfigured()) console.warn("[Config] ADMIN_PASSWORD (en az 10 karakter) ve JWT_SECRET (en az 32 karakter) tanımlı değil: yönetim paneline girilemez.");
  }

  server.on("error", error => {
    console.error(`[Server] ${ENV.port} portu dinlenemedi:`, error);
    process.exit(1);
  });
  if (ENV.isProduction) {
    restartWhenBuildChanges(server);
    startBlogScheduler();
  }
  server.listen(ENV.port, () => {
    console.log(`Brandan ${ENV.isProduction ? "üretim" : "geliştirme"} sunucusu: http://localhost:${ENV.port}/`);
  });
}

// Testler createApp'i içe aktarır; sunucu yalnızca doğrudan çalıştırıldığında başlar.
if (!process.env.VITEST) {
  start().catch(error => {
    console.error(error);
    process.exit(1);
  });
}
