import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { renderPage } from "../seo";

/** Üretimde derlenmiş istemciyi sunar; her sayfa adresine kendi başlığı ve içeriği gömülür. */
export function serveStatic(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");
  // Şablon belge kökünün dışında durur (bkz. scripts/postbuild.mjs).
  const templatePath = path.resolve(import.meta.dirname, "template.html");
  if (!fs.existsSync(templatePath)) {
    throw new Error(`Derlenmiş istemci bulunamadı: ${templatePath}. Önce "npm run build" çalıştırın.`);
  }
  const template = fs.readFileSync(templatePath, "utf-8");

  // Dosya adında içerik özeti bulunan derleme çıktıları kalıcı olarak önbelleğe alınabilir.
  app.use("/assets", express.static(path.join(distPath, "assets"), { immutable: true, maxAge: "1y" }));
  // Bulunmayan derleme dosyası sunucu hatası değil, "bulunamadı"dır (eski sürümden kalan istekler).
  app.use("/assets", (_req, res) => {
    res.status(404).type("text/plain").send("Not found");
  });
  app.use(express.static(distPath, { index: false, maxAge: "1d" }));

  app.get("*", async (req, res, next) => {
    try {
      // Uzantılı adresler dosyadır; bulunamadıysa uygulama sayfası değil 404 dönülür.
      if (/\.[a-z0-9]{2,5}$/i.test(req.path)) {
        res.status(404).type("text/plain").send("Not found");
        return;
      }
      const page = await renderPage(template, req.originalUrl);
      res.status(page.status).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }).end(page.html);
    } catch (error) {
      next(error);
    }
  });
}
