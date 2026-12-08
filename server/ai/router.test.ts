import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  ENV: {
    siteUrl: "https://brandan.com.tr",
    orderWebhook: { url: "", secret: "" },
    ai: { apiKey: "test", textModel: "t", imageModel: "i", imageQuality: "low", chatPerHour: 30, imagePerVisitorPerDay: 5, imageDailyLimit: 2, chatDailyLimit: 1000 },
    paytr: { merchantId: "", merchantKey: "", merchantSalt: "", testMode: false },
  },
}));
vi.mock("../_core/env", () => ({
  ...env,
  isAiConfigured: () => env.ENV.ai.apiKey.length > 0,
  isPayTRConfigured: () => false,
  isAdminLoginConfigured: () => false,
}));

const openai = vi.hoisted(() => ({
  requestDesign: vi.fn(),
  generatePrintImage: vi.fn(),
  isFlagged: vi.fn(),
  AiUnavailableError: class extends Error {},
}));
vi.mock("./openai", () => openai);
vi.mock("../db", () => ({ incrementAiUsage: vi.fn().mockResolvedValue(null) }));
const jobs = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../storage", () => ({
  sniffImage: () => ({ ext: "webp", contentType: "image/webp" }),
  newJobId: () => "0123456789abcdef",
  writeImageJob: vi.fn(async (id: string, job: unknown) => void jobs.set(id, job)),
  readImageJob: vi.fn(async (id: string) => jobs.get(id) ?? null),
  saveJobImage: vi.fn(async (id: string) => ({ url: `/uploads/ai/ai-${id}.webp` })),
}));

import { products } from "@shared/catalog";
import { resetRateLimits } from "../_core/rateLimit";
import { cleanDesignData } from "../routers";
import { resetAiBudgetMemory } from "./limits";
import { aiRouter } from "./router";

const seffaf = products.find(product => product.slug === "seffaf-branda")!;
const caller = () =>
  aiRouter.createCaller({ req: { ip: "1.2.3.4", headers: {}, socket: {} } as never, res: {} as never, user: null });
const noChange = { productSlug: null, width: null, height: null, color: null, text: null, textColor: null, textFont: null, material: null, quantity: null, textSize: null, textX: null, textY: null, logoScale: null, logoX: null, logoY: null, logoRotation: null, reply: "Tamam.", question: null };
const ask = (content: string, design: unknown = {}) => caller().design({ messages: [{ role: "user", content }], design });

beforeEach(() => {
  vi.clearAllMocks();
  jobs.clear();
  resetRateLimits();
  resetAiBudgetMemory();
  env.ENV.ai.apiKey = "test";
  openai.isFlagged.mockResolvedValue(false);
  openai.requestDesign.mockResolvedValue(noChange);
  openai.generatePrintImage.mockResolvedValue(Buffer.from("x"));
});

describe("ai.design", () => {
  it("modelin seçtiği ürünü ve ölçüyü uygular, fiyatı katalogdan hesaplar", async () => {
    openai.requestDesign.mockResolvedValue({ ...noChange, productSlug: "seffaf-branda", width: 4, height: 3, text: "Kahve Durağı" });
    const result = await ask("kafem için 4x3 şeffaf branda, Kahve Durağı yazsın");
    expect(result.design).toMatchObject({ productSlug: "seffaf-branda", width: 4, height: 3, text: "Kahve Durağı" });
    expect(result.price).toEqual({ unitPrice: 4 * 3 * seffaf.pricePerSqm, totalPrice: 4 * 3 * seffaf.pricePerSqm, area: 12 });
  });

  it("katalog dışı ölçü, malzeme ve rengi ürün sınırlarına çeker", async () => {
    openai.requestDesign.mockResolvedValue({ ...noChange, productSlug: "seffaf-branda", width: 500, height: 0.01, material: "altın kaplama", color: "kırmızımsı", quantity: 9999 });
    const { design } = await ask("çok büyük bir branda");
    expect(design.width).toBe(seffaf.maxWidth);
    expect(design.height).toBe(seffaf.minHeight);
    expect(design.material).toBe(seffaf.materials[0]);
    expect(design.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(design.quantity).toBe(100);
  });

  it("null alanlar mevcut tasarımı korur", async () => {
    openai.requestDesign.mockResolvedValue({ ...noChange, color: "#1e3a8a" });
    const { design } = await ask("rengi lacivert yap", { productSlug: "kamyon-brandasi", width: 6, height: 2.5, text: "NAKLİYAT" });
    expect(design).toMatchObject({ productSlug: "kamyon-brandasi", width: 6, height: 2.5, text: "NAKLİYAT", color: "#1e3a8a" });
  });

  it("yazı büyüklüğünü ve konumunu uygular, sınırların dışına taşırmaz", async () => {
    openai.requestDesign.mockResolvedValue({ ...noChange, textSize: 9, textY: -1.1 });
    const { design } = await ask("yazıyı çok büyüt ve alta al");
    expect(design.textSize).toBe(1.2);
    expect(design.textY).toBe(-1.1);
  });

  it("logo yüklüyse yerleşimini uygular ve modele logonun yüklü olduğunu bildirir", async () => {
    openai.requestDesign.mockResolvedValue({ ...noChange, logoScale: 0.6, logoX: 0.8, logoY: 0.7 });
    const result = await caller().design({ messages: [{ role: "user", content: "logoyu sağ üste al" }], design: {}, logoUploaded: true });
    expect(result.design).toMatchObject({ logoScale: 0.6, logoX: 0.8, logoY: 0.7 });
    expect(openai.requestDesign.mock.calls[0][2]).toBe(true);
  });

  it("logo yüklü değilken modelin logo ayarlarını yok sayar", async () => {
    openai.requestDesign.mockResolvedValue({ ...noChange, logoScale: 2, logoX: 1 });
    const { design } = await ask("logoyu büyüt");
    expect(design).toMatchObject({ logoScale: 1, logoX: 0 });
  });

  it("600 karakterden uzun mesajı modele göndermeden reddeder", async () => {
    await expect(ask("a".repeat(601))).rejects.toThrow(/600/);
    expect(openai.requestDesign).not.toHaveBeenCalled();
  });

  it("yalnızca son 12 mesajı gönderir", async () => {
    const messages = Array.from({ length: 21 }, (_, index) => ({ role: index % 2 === 0 ? ("user" as const) : ("assistant" as const), content: `m${index}` }));
    await caller().design({ messages, design: {} });
    expect(openai.requestDesign.mock.calls[0][0]).toHaveLength(12);
  });

  it("denetime takılan mesajı reddeder", async () => {
    openai.isFlagged.mockResolvedValue(true);
    await expect(ask("uygunsuz bir şey")).rejects.toThrow(/yardımcı olamıyorum/);
    expect(openai.requestDesign).not.toHaveBeenCalled();
  });

  it("anahtar tanımlı değilken kapalıdır", async () => {
    env.ENV.ai.apiKey = "";
    await expect(ask("branda")).rejects.toThrow(/kullanılamıyor/);
    expect(await caller().status()).toEqual({ enabled: false });
  });

  it("OpenAI hatasında anlaşılır bir mesaj döner, ayrıntı sızdırmaz", async () => {
    openai.requestDesign.mockRejectedValue(new Error("401 sk-gizli"));
    await expect(ask("branda")).rejects.toThrow(/ulaşılamıyor/);
    await expect(ask("branda")).rejects.not.toThrow(/sk-gizli/);
  });

  it("saatlik mesaj sınırını uygular", async () => {
    for (let index = 0; index < 30; index++) await ask("branda");
    await expect(ask("branda")).rejects.toThrow(/Çok fazla istek/);
  });
});

describe("ai.printImage", () => {
  const generate = () => caller().printImage({ description: "kahve çekirdekli afiş", design: { productSlug: "reklam-brandasi", width: 4, height: 3 } });

  const settle = () => new Promise(resolve => setTimeout(resolve, 0));

  it("işi başlatır; görsel hazır olunca sonuç adresini verir", async () => {
    let finish!: (buffer: Buffer) => void;
    openai.generatePrintImage.mockReturnValue(new Promise<Buffer>(resolve => (finish = resolve)));
    const { jobId } = await generate();
    expect(await caller().printImageResult({ jobId })).toMatchObject({ status: "pending", url: null });
    finish(Buffer.from("x"));
    await settle();
    expect(await caller().printImageResult({ jobId })).toMatchObject({ status: "done", url: "/uploads/ai/ai-0123456789abcdef.webp" });
    expect(openai.generatePrintImage.mock.calls[0][1]).toBe("3312x2480");
    expect(openai.generatePrintImage.mock.calls[0][0]).toContain("no text");
  });

  it("üretim başarısız olursa hata durumunu bildirir, ayrıntı sızdırmaz", async () => {
    openai.generatePrintImage.mockRejectedValue(new Error("500 sk-gizli"));
    const { jobId } = await generate();
    await settle();
    const result = await caller().printImageResult({ jobId });
    expect(result.status).toBe("error");
    expect(result.message).not.toContain("sk-gizli");
  });

  it("bilinmeyen iş kimliğini reddeder", async () => {
    await expect(caller().printImageResult({ jobId: "ffffffffffffffff" })).rejects.toThrow(/bulunamadı/);
    await expect(caller().printImageResult({ jobId: "../../etc/passwd" })).rejects.toThrow();
  });

  it("site geneli günlük sınır dolunca reddeder", async () => {
    await generate();
    await generate();
    await expect(generate()).rejects.toThrow(/kapasitemiz doldu/);
    expect(openai.generatePrintImage).toHaveBeenCalledTimes(2);
  });

  it("denetime takılan tarif kotayı harcamaz", async () => {
    openai.isFlagged.mockResolvedValue(true);
    await expect(generate()).rejects.toThrow(/yardımcı olamıyorum/);
    openai.isFlagged.mockResolvedValue(false);
    await generate();
    await generate();
    expect(openai.generatePrintImage).toHaveBeenCalledTimes(2);
  });
});

describe("sipariş verisinde baskı görseli", () => {
  it("yalnızca sitenin ürettiği dosya yolunu kabul eder", () => {
    expect(cleanDesignData({ printImageUrl: "/uploads/ai/ai-0123456789abcdef.webp" }).printImageUrl).toBe("/uploads/ai/ai-0123456789abcdef.webp");
    for (const bad of ["https://kotu.example/x.png", "//kotu.example/x.png", "/uploads/ai/../../etc/passwd", "data:image/png;base64,AAAA", "javascript:alert(1)", 42]) {
      expect(cleanDesignData({ printImageUrl: bad }).printImageUrl, String(bad)).toBeNull();
    }
  });

  it("tarifi 600 karakterle sınırlar ve gömülü görseli atar", () => {
    const cleaned = cleanDesignData({ aiPrompt: "a".repeat(900), designImage: "data:..." });
    expect((cleaned.aiPrompt as string).length).toBe(600);
    expect(cleaned.designImage).toBeUndefined();
  });
});
