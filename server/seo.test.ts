import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({
  getPublishedBlogPosts: vi.fn().mockResolvedValue([
    { slug: "ornek-yazi", title: "Örnek <Yazı>", excerpt: "Özet", content: "Birinci paragraf.\n\nİkinci paragraf.", date: "2026-04-29", author: "Brandan", updatedAt: new Date("2026-05-01") },
  ]),
  getBlogPostBySlug: vi.fn().mockResolvedValue(undefined),
}));

import { products } from "@shared/catalog";
import { getPageMeta } from "@shared/seo";
import { renderLlmsTxt, renderPage, renderRobots, renderSitemap } from "./seo";

const template = `<html><head><!--seo-head--><title>x</title><!--/seo-head--></head><body><div id="root"><!--app-html--></div></body></html>`;

describe("sayfa başlıkları ve durum kodları", () => {
  it("her ürün sayfası kendi başlığını, kanonik adresini ve ürün verisini taşır", async () => {
    for (const product of products) {
      const page = await renderPage(template, `/katalog/${product.slug}`);
      expect(page.status).toBe(200);
      expect(page.html).toContain(`<link rel="canonical" href="https://brandan.com.tr/katalog/${product.slug}" />`);
      expect(page.html).toContain(`"@type":"Product"`);
      expect(page.html).toContain(`<h1>${product.name}</h1>`);
    }
  });

  it("olmayan sayfa, ürün ve blog yazısı 404 ve noindex döner", async () => {
    for (const path of ["/olmayan-sayfa", "/katalog/yok", "/blog/yok", "/tasarim-editoru/yok"]) {
      const page = await renderPage(template, path);
      expect(page.status, path).toBe(404);
      expect(page.html).toContain("noindex");
    }
  });

  it("sepet ve ödeme sayfaları indekslenmez", () => {
    for (const path of ["/sepet", "/odeme", "/siparis/BC123", "/yonetim", "/yonetim/siparisler"]) {
      expect(getPageMeta(path).robots, path).toBe("noindex, nofollow");
      expect(getPageMeta(path).status).toBe(200);
    }
  });

  it("blog yazısını içerik ve BlogPosting verisiyle, HTML'i kaçırarak basar", async () => {
    const page = await renderPage(template, "/blog/ornek-yazi");
    expect(page.status).toBe(200);
    expect(page.html).toContain(`"@type":"BlogPosting"`);
    expect(page.html).toContain("<h1>Örnek &lt;Yazı&gt;</h1>");
    expect(page.html).toContain("<p>İkinci paragraf.</p>");
    expect(page.html).not.toContain("<Yazı>");
  });

  it("sorgu dizesi ve sondaki eğik çizgi kanonik adresi değiştirmez", async () => {
    const page = await renderPage(template, "/katalog/?utm_source=x");
    expect(page.html).toContain(`<link rel="canonical" href="https://brandan.com.tr/katalog" />`);
  });

  it("başlıkta marka adı bir kez geçer", () => {
    for (const path of ["/", "/katalog", "/hakkimizda", "/blog", "/katalog/pvc-branda"]) {
      expect(getPageMeta(path).title.match(/Brandan/g)?.length, path).toBe(1);
    }
  });
});

describe("kartvizit sayfaları", () => {
  it("tanıtım sayfası kendi başlığını, SSS verisini ve kâğıt listesini taşır", async () => {
    const page = await renderPage(template, "/kartvizit");
    expect(page.status).toBe(200);
    expect(page.html).toContain(`<link rel="canonical" href="https://brandan.com.tr/kartvizit" />`);
    expect(page.html).toContain(`"@type":"FAQPage"`);
    expect(page.html).toContain("350 gr kuşe");
    expect(page.html).toContain(`href="/kartvizit/tasarla"`);
  });

  it("tasarım ekranı ve tanıtım sayfası site haritasındadır", async () => {
    const xml = await renderSitemap();
    expect(xml).toContain("<loc>https://brandan.com.tr/kartvizit</loc>");
    expect(xml).toContain("<loc>https://brandan.com.tr/kartvizit/tasarla</loc>");
  });
});

describe("site haritası, robots ve llms.txt", () => {
  it("site haritası gerçek ürün ve blog adreslerini içerir, kapalı sayfaları içermez", async () => {
    const xml = await renderSitemap();
    for (const product of products) expect(xml).toContain(`<loc>https://brandan.com.tr/katalog/${product.slug}</loc>`);
    expect(xml).toContain("<loc>https://brandan.com.tr/blog/ornek-yazi</loc>");
    expect(xml).toContain("<loc>https://brandan.com.tr/iletisim</loc>");
    expect(xml).not.toContain("/sepet");
    expect(xml).not.toContain("/odeme");
  });

  it("robots yönetim ve ödeme sayfalarını kapatır, site haritasını gösterir", () => {
    const robots = renderRobots();
    expect(robots).toContain("Disallow: /yonetim");
    expect(robots).toContain("Sitemap: https://brandan.com.tr/sitemap.xml");
    expect(robots).toContain("User-agent: GPTBot");
  });

  it("llms.txt ürünleri fiyatlarıyla listeler", async () => {
    const text = await renderLlmsTxt();
    for (const product of products) expect(text).toContain(`${product.pricePerSqm} ₺`);
  });
});
