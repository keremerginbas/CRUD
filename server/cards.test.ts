import { describe, expect, it, vi } from "vitest";

vi.mock("@shared/cards", async original => ({ ...(await original<typeof import("@shared/cards")>()), CARD_ORDERS_OPEN: true }));

import {
  calculateCardPrice,
  CARD_FINISHES,
  CARD_PAPERS,
  CARD_QUANTITIES,
  DEFAULT_CARD_DESIGN,
  DEFAULT_CARD_OPTIONS,
  describeCardOptions,
  placeholderFields,
  sanitizeCardDesign,
  sanitizeCardOptions,
} from "@shared/cards";
import { applyCardPatch, buildCardInstructions, cardJsonSchema, type AiCardPatch } from "./ai/cardPrompt";
import { priceOrderItems } from "./routers";

const noChange = Object.fromEntries(Object.keys(cardJsonSchema.properties).map(key => [key, null])) as unknown as AiCardPatch;

describe("kartvizit fiyatı", () => {
  it("her seçenek birleşimi için pozitif, 5'in katı bir fiyat verir", () => {
    for (const quantity of CARD_QUANTITIES)
      for (const paper of CARD_PAPERS)
        for (const finish of CARD_FINISHES)
          for (const sides of [1, 2] as const) {
            const price = calculateCardPrice({ paper: paper.id, finish: finish.id, sides, corners: "rounded", quantity });
            expect(price).toBeGreaterThan(0);
            expect(price % 5).toBe(0);
          }
  });

  it("adet arttıkça paket fiyatı artar, kart başına fiyat düşer", () => {
    const prices = CARD_QUANTITIES.map(quantity => calculateCardPrice({ ...DEFAULT_CARD_OPTIONS, quantity }));
    for (let i = 1; i < prices.length; i++) {
      expect(prices[i]).toBeGreaterThan(prices[i - 1]);
      expect(prices[i] / CARD_QUANTITIES[i]).toBeLessThan(prices[i - 1] / CARD_QUANTITIES[i - 1]);
    }
  });

  it("çift yön, kaplama ve oval köşe fiyatı artırır", () => {
    const base = calculateCardPrice({ paper: "kuse-350", finish: "yok", sides: 1, corners: "square", quantity: 1000 });
    expect(base).toBe(750);
    expect(calculateCardPrice({ paper: "kuse-350", finish: "yok", sides: 2, corners: "square", quantity: 1000 })).toBeGreaterThan(base);
    expect(calculateCardPrice({ paper: "kuse-350", finish: "yaldiz", sides: 1, corners: "square", quantity: 1000 })).toBeGreaterThan(base);
    expect(calculateCardPrice({ paper: "kuse-350", finish: "yok", sides: 1, corners: "rounded", quantity: 1000 })).toBeGreaterThan(base);
  });

  it("geçersiz seçenekleri varsayılana çeker", () => {
    expect(sanitizeCardOptions({ paper: "altın", finish: 5, sides: 7, corners: "x", quantity: 3 })).toEqual(DEFAULT_CARD_OPTIONS);
    expect(sanitizeCardOptions(null)).toEqual(DEFAULT_CARD_OPTIONS);
    expect(sanitizeCardOptions({ quantity: "1000", sides: "1" })).toMatchObject({ quantity: 1000, sides: 1 });
  });

  it("özet adet, kâğıt, kaplama ve yönü içerir", () => {
    expect(describeCardOptions({ paper: "kraft-300", finish: "mat", sides: 2, corners: "rounded", quantity: 1000 })).toBe(
      "1.000 adet · 300 gr kraft · Mat selofan · Çift yön · Oval köşe"
    );
  });
});

describe("kartvizit tasarımı doğrulaması", () => {
  it("geçersiz renk, şablon ve aşırı uzun metni düzeltir", () => {
    const design = sanitizeCardDesign({ templateId: "yok", background: "kırmızı", accent: "#FF00AA", font: "comic", fields: { name: "A".repeat(200), phone: 5 }, logoScale: 99 });
    expect(design.templateId).toBe(DEFAULT_CARD_DESIGN.templateId);
    expect(design.background).toBe(DEFAULT_CARD_DESIGN.background);
    expect(design.accent).toBe("#ff00aa");
    expect(design.font).toBe(DEFAULT_CARD_DESIGN.font);
    expect(design.fields.name).toHaveLength(40);
    expect(design.fields.phone).toBe(DEFAULT_CARD_DESIGN.fields.phone);
    expect(design.logoScale).toBe(1.6);
  });

  it("boş dize alanı boşaltır, satır sonu ve denetim karakterlerini temizler", () => {
    const design = sanitizeCardDesign({ fields: { address: "", name: "Ayşe\nYılmaz\u0000" } });
    expect(design.fields.address).toBe("");
    expect(design.fields.name).toBe("Ayşe Yılmaz");
  });
});

describe("kartvizit siparişi", () => {
  const card = { kind: "card" as const, quantity: 1, designData: { fields: { name: "Ayşe Yılmaz", company: "Kahve Durağı" }, options: { paper: "kraft-300", finish: "mat", sides: 2, corners: "square", quantity: 1000 } } };

  it("fiyatı seçeneklerden hesaplar, istemcinin fiyatını yok sayar", () => {
    const { priced, totalAmount } = priceOrderItems([{ ...card, unitPrice: "1", totalPrice: "1" } as never]);
    const expected = calculateCardPrice({ paper: "kraft-300", finish: "mat", sides: 2, corners: "square", quantity: 1000 });
    expect(totalAmount).toBe(expected);
    expect(priced[0]).toMatchObject({ kind: "card", quantity: 1, width: null, height: null, unitPrice: expected });
    expect(priced[0].product.name).toBe("Kartvizit");
    expect(priced[0].material).toContain("1.000 adet");
    expect(priced[0].customText).toBe("Ayşe Yılmaz · Kahve Durağı");
  });

  it("sepet adedi kaç gönderilirse gönderilsin tek paket sayar", () => {
    expect(priceOrderItems([{ ...card, quantity: 50 }]).priced[0].quantity).toBe(1);
  });

  it("tek yönlü kartta arka yüz görselini kaydetmez", () => {
    const single = { ...card, designImageBack: "data:image/png;base64,AAAA", designData: { ...card.designData, options: { ...card.designData.options, sides: 1 } } };
    expect(priceOrderItems([single]).priced[0].designImageBack).toBeUndefined();
  });

  it("branda ile aynı siparişte birlikte fiyatlanır", () => {
    const { priced, totalAmount } = priceOrderItems([card, { productSlug: "pvc-branda", quantity: 1, width: 2, height: 2 }]);
    expect(priced.map(item => item.kind)).toEqual(["card", "tarp"]);
    expect(totalAmount).toBe(priced[0].totalPrice + 340);
  });
});

describe("örnek bilgi denetimi", () => {
  it("örnek metni taşıyan alanları bildirir, doldurulan ve boşaltılanları bildirmez", () => {
    expect(placeholderFields(DEFAULT_CARD_DESIGN)).toEqual(["name", "title", "company", "phone", "email", "website"]);
    const design = sanitizeCardDesign({ fields: { name: "Ayşe Yılmaz", title: "", company: "", phone: "0555 111 22 33", email: "" } });
    expect(placeholderFields(design)).toEqual(["website"]);
  });
});

describe("kartvizit asistanı", () => {
  it("yönerge şablonları, kâğıtları ve uydurma yasağını içerir", () => {
    const text = buildCardInstructions();
    for (const paper of CARD_PAPERS) expect(text).toContain(paper.id);
    expect(text).toContain("ASLA telefon");
    expect(text).toMatch(/Fiyat.*hiçbir şey söyleme/);
  });

  it("şemadaki tüm alanlar zorunlu ve ek alan kapalı", () => {
    expect([...cardJsonSchema.required].sort()).toEqual(Object.keys(cardJsonSchema.properties).sort());
    expect(cardJsonSchema.additionalProperties).toBe(false);
  });

  it("null alanlar mevcut tasarımı korur, dolu alanlar uygulanır ve doğrulanır", () => {
    const current = sanitizeCardDesign({ fields: { name: "Ayşe Yılmaz", phone: "0555 111 22 33" }, templateId: "klasik" });
    const next = sanitizeCardDesign(applyCardPatch(current, { ...noChange, reply: "", title: "Avukat", background: "#4a0d18", quantity: 1000, paper: "uydurma" }), current);
    expect(next.fields).toMatchObject({ name: "Ayşe Yılmaz", phone: "0555 111 22 33", title: "Avukat" });
    expect(next.templateId).toBe("klasik");
    expect(next.background).toBe("#4a0d18");
    expect(next.options.quantity).toBe(1000);
    expect(next.options.paper).toBe(current.options.paper);
  });

  it("müşteri bilgilerini verince doldurulmayan alanlardaki örnek metni temizler", () => {
    const next = sanitizeCardDesign(applyCardPatch(DEFAULT_CARD_DESIGN, { ...noChange, reply: "", name: "Mehmet Demir", phone: "0532 111 22 33" }), DEFAULT_CARD_DESIGN);
    expect(next.fields).toEqual({ name: "Mehmet Demir", title: "", company: "", phone: "0532 111 22 33", email: "", website: "", address: "" });
  });

  it("yalnızca stil değişirse örnek metinlere dokunmaz", () => {
    const next = sanitizeCardDesign(applyCardPatch(DEFAULT_CARD_DESIGN, { ...noChange, reply: "", background: "#000000" }), DEFAULT_CARD_DESIGN);
    expect(next.fields).toEqual(DEFAULT_CARD_DESIGN.fields);
  });

  it("müşterinin kendi yazdığı alanı korur", () => {
    const current = sanitizeCardDesign({ fields: { email: "ayse@ornek.com" } });
    const next = sanitizeCardDesign(applyCardPatch(current, { ...noChange, reply: "", name: "Ayşe Yılmaz" }), current);
    expect(next.fields.email).toBe("ayse@ornek.com");
    expect(next.fields.website).toBe("");
  });

  it("boş dize alanı boşaltır", () => {
    const current = sanitizeCardDesign({ fields: { address: "Kızılay" } });
    expect(sanitizeCardDesign(applyCardPatch(current, { ...noChange, reply: "", address: "" }), current).fields.address).toBe("");
  });
});
