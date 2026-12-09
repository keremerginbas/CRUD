import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  ENV: {
    siteUrl: "https://brandan.com.tr",
    databaseUrl: "mysql://x",
    blog: { auto: true, intervalDays: 3.5, model: "m", withImage: true },
    ai: { apiKey: "k", textModel: "t", imageModel: "i", imageQuality: "low" },
    smtp: { host: "", port: 465, user: "", pass: "", from: "", notifyTo: "" },
  },
}));
vi.mock("../_core/env", () => ({ ...env, isAiConfigured: () => env.ENV.ai.apiKey.length > 0 }));
const openai = vi.hoisted(() => ({ requestJson: vi.fn(), generatePrintImage: vi.fn(), isFlagged: vi.fn() }));
vi.mock("../ai/openai", () => openai);
const db = vi.hoisted(() => ({
  acquireLock: vi.fn(),
  releaseLock: vi.fn(),
  blogSlugExists: vi.fn(),
  claimOnce: vi.fn(),
  createBlogPost: vi.fn(),
  getAllBlogPostsForAdmin: vi.fn(),
  getLatestBlogPostTime: vi.fn(),
}));
vi.mock("../db", () => db);
vi.mock("../storage", () => ({ sniffImage: () => ({ ext: "webp", contentType: "image/webp" }), saveImage: vi.fn().mockResolvedValue({ url: "/uploads/blog/x-1.webp" }) }));
vi.mock("../_core/mail", () => ({ notifyOwnerByEmail: vi.fn().mockResolvedValue(true) }));

import { blogPlainText, parseBlogContent } from "@shared/blogContent";
import { buildBlogInstructions, generateAndPublishPost, maybeGenerateScheduledPost, preparePost, slugify, stripPrices } from "./auto";

const body = Array.from({ length: 5 }, (_, index) => `## Bölüm ${index + 1}\n\n${"Branda seçerken kullanım alanını düşünmek gerekir. ".repeat(18)}\n\n- Birinci madde\n- İkinci madde`).join("\n\n");
const raw = {
  topicReason: "Kış için işlenmemiş bir konu.",
  title: "Kışın Kafe Terası Nasıl Kapatılır? Şeffaf Branda Rehberi",
  slug: "Kışın Kafe Terası Şeffaf Branda",
  excerpt: "Kış aylarında terasınızı sıcak ve aydınlık tutmanın yolları.",
  category: "Rehber",
  tags: ["şeffaf branda", "kafe", "kış", "teras", "montaj", "fazla"],
  content: `Giriş paragrafı. [Şeffaf branda](/katalog/seffaf-branda) bunun için uygundur.\n\n${body}`,
  imagePrompt: "A cafe terrace enclosed with clear tarpaulin on a rainy day",
};

beforeEach(() => {
  vi.clearAllMocks();
  env.ENV.blog.auto = true;
  env.ENV.ai.apiKey = "k";
  openai.requestJson.mockResolvedValue(raw);
  openai.generatePrintImage.mockResolvedValue(Buffer.from("x"));
  openai.isFlagged.mockResolvedValue(false);
  db.acquireLock.mockResolvedValue(true);
  db.releaseLock.mockResolvedValue(undefined);
  db.blogSlugExists.mockResolvedValue(false);
  db.claimOnce.mockResolvedValue(true);
  db.getAllBlogPostsForAdmin.mockResolvedValue([{ title: "Branda Ölçüsü Nasıl Alınır?" }]);
  db.getLatestBlogPostTime.mockResolvedValue(null);
});

describe("blog içerik biçimi", () => {
  it("başlık, madde ve paragrafları bloklara ayırır; yalnızca site içi bağlantıları kabul eder", () => {
    const blocks = parseBlogContent("Giriş [editör](/tasarim-editoru) ve [dış](//kotu.example) ile <b>etiket</b>.\n\n## Başlık\n- bir\n- **iki**\n\n### Alt\nSon [x](https://kotu.example).");
    expect(blocks.map(block => block.type)).toEqual(["p", "h2", "ul", "h3", "p"]);
    const first = blocks[0] as { inlines: { text: string; href?: string }[] };
    expect(first.inlines.find(inline => inline.href)).toEqual({ text: "editör", href: "/tasarim-editoru" });
    expect(first.inlines.filter(inline => inline.href)).toHaveLength(1);
    expect(blogPlainText("- **iki**")).toBe("iki");
    expect(JSON.stringify(blocks)).not.toContain("https://kotu.example\"");
  });
});

describe("yazı hazırlama", () => {
  it("Türkçe karakterli başlıktan adres üretir", () => {
    expect(slugify("Kışın Çatı İçin Gölgelik & Şeffaf Branda Üğ")).toBe("kisin-cati-icin-golgelik-seffaf-branda-ug");
  });

  it("para tutarı geçen cümleleri ve maddeleri çıkarır, diğerlerini korur", () => {
    const cleaned = stripPrices("Branda dayanıklıdır. Metrekaresi 85 ₺ civarındadır. Montajı kolaydır.\n- Fiyatı 1.200 TL\n- Su geçirmez\n## 500 lira altı seçenekler");
    expect(cleaned).toBe("Branda dayanıklıdır. Montajı kolaydır.\n\n- Su geçirmez");
  });

  it("ölçüleri (metre, mm, gr) fiyat sanmaz", () => {
    const text = "4 x 3 metre ölçüde, 650 gr/m² PVC ve 0.50 mm kalınlık yeterlidir.";
    expect(stripPrices(text)).toBe(text);
  });

  it("etiketleri beşle sınırlar, okuma süresini hesaplar, HTML'i temizler", () => {
    const post = preparePost({ ...raw, content: `${raw.content}\n\n<script>alert(1)</script>` });
    expect(post.tags).toHaveLength(5);
    expect(post.slug).toBe("kisin-kafe-terasi-seffaf-branda");
    expect(post.readTime).toMatch(/^\d+ dk$/);
    expect(post.content).not.toContain("<script>");
  });

  it("çok kısa ya da bölümsüz yazıyı reddeder", () => {
    expect(() => preparePost({ ...raw, content: "Kısa." })).toThrow(/ölçütlerini/);
  });

  it("yönerge fiyat ve garanti yazmayı yasaklar, mevcut ürün adreslerini verir", () => {
    const text = buildBlogInstructions();
    expect(text).toMatch(/ASLA fiyat/);
    expect(text).toContain("/katalog/seffaf-branda");
    expect(text).toContain("/kartvizit");
  });
});

describe("yazı üretimi", () => {
  it("mevcut başlıkları modele verir, yazıyı görseliyle yayınlar", async () => {
    const result = await generateAndPublishPost();
    expect(openai.requestJson.mock.calls[0][1]).toContain("Branda Ölçüsü Nasıl Alınır?");
    expect(openai.generatePrintImage.mock.calls[0][1]).toBe("1536x864");
    expect(openai.generatePrintImage.mock.calls[0][2]).toBe(75);
    expect(openai.generatePrintImage.mock.calls[0][0]).toContain("no text");
    expect(db.createBlogPost).toHaveBeenCalledWith(expect.objectContaining({ slug: "kisin-kafe-terasi-seffaf-branda", isPublished: true, imageUrl: "/uploads/blog/x-1.webp", author: "Brandan" }));
    expect(result).toMatchObject({ hasImage: true });
  });

  it("aynı adres varsa sonuna sayı ekler", async () => {
    db.blogSlugExists.mockResolvedValueOnce(true).mockResolvedValue(false);
    expect((await generateAndPublishPost()).slug).toBe("kisin-kafe-terasi-seffaf-branda-2");
  });

  it("görsel üretilemezse yazıyı görselsiz yayınlar", async () => {
    openai.generatePrintImage.mockRejectedValue(new Error("x"));
    expect((await generateAndPublishPost()).hasImage).toBe(false);
    expect(db.createBlogPost).toHaveBeenCalledWith(expect.objectContaining({ imageUrl: null }));
  });

  it("başka bir üretim sürerken ikinci yazıyı üretmez", async () => {
    db.acquireLock.mockResolvedValue(false);
    await expect(generateAndPublishPost()).rejects.toThrow(/başka bir yazı hazırlanıyor/);
    expect(openai.requestJson).not.toHaveBeenCalled();
    expect(db.createBlogPost).not.toHaveBeenCalled();
    expect(db.releaseLock).not.toHaveBeenCalled();
  });

  it("üretim başarısız olsa da kilidi bırakır", async () => {
    openai.requestJson.mockRejectedValue(new Error("x"));
    await expect(generateAndPublishPost()).rejects.toThrow();
    expect(db.releaseLock).toHaveBeenCalledWith("blog");
  });

  it("denetime takılan yazıyı yayınlamaz", async () => {
    openai.isFlagged.mockResolvedValue(true);
    await expect(generateAndPublishPost()).rejects.toThrow(/denetim/);
    expect(db.createBlogPost).not.toHaveBeenCalled();
  });
});

describe("zamanlama", () => {
  const tick = async (now: number) => {
    vi.useFakeTimers({ now });
    await maybeGenerateScheduledPost();
    vi.useRealTimers();
  };
  const DAY = 86_400_000;
  let clock = Date.UTC(2030, 0, 1);
  const next = () => (clock += 30 * 60_000);

  it("son yazıdan beri süre dolmadıysa üretmez", async () => {
    const now = next();
    db.getLatestBlogPostTime.mockResolvedValue(new Date(now - 2 * DAY));
    await tick(now);
    expect(db.createBlogPost).not.toHaveBeenCalled();
  });

  it("süre dolduysa bir yazı üretir", async () => {
    const now = next();
    db.getLatestBlogPostTime.mockResolvedValue(new Date(now - 4 * DAY));
    await tick(now);
    expect(db.createBlogPost).toHaveBeenCalledOnce();
  });

  it("başka bir süreç aynı saati aldıysa üretmez", async () => {
    const now = next();
    db.claimOnce.mockResolvedValue(false);
    await tick(now);
    expect(db.createBlogPost).not.toHaveBeenCalled();
  });

  it("kapalıyken veya anahtar yokken hiçbir şey yapmaz", async () => {
    env.ENV.blog.auto = false;
    await tick(next());
    env.ENV.blog.auto = true;
    env.ENV.ai.apiKey = "";
    await tick(next());
    expect(db.getLatestBlogPostTime).not.toHaveBeenCalled();
  });

  it("on dakika içinde ikinci kez kontrol etmez", async () => {
    const now = next();
    await tick(now);
    await tick(now + 60_000);
    expect(db.getLatestBlogPostTime).toHaveBeenCalledOnce();
  });
});
