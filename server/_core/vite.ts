import type { Express } from "express";
import fs from "fs";
import type { Server } from "http";
import path from "path";
import { renderPage } from "../seo";

/** Geliştirme modunda Vite'ı ara katman olarak çalıştırır. Yalnızca geliştirmede yüklenir. */
export async function setupVite(app: Express, server: Server) {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: path.resolve(import.meta.dirname, "../..", "vite.config.ts"),
    server: { middlewareMode: true, hmr: { server }, allowedHosts: true },
    appType: "custom",
  });

  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    try {
      const templatePath = path.resolve(import.meta.dirname, "../..", "client", "index.html");
      const template = await vite.transformIndexHtml(req.originalUrl, await fs.promises.readFile(templatePath, "utf-8"));
      const page = await renderPage(template, req.originalUrl);
      res.status(page.status).set({ "Content-Type": "text/html" }).end(page.html);
    } catch (error) {
      vite.ssrFixStacktrace(error as Error);
      next(error);
    }
  });
}
