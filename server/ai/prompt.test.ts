import { describe, expect, it } from "vitest";
import { products } from "@shared/catalog";
import { defaultDesignFor } from "@shared/design";
import { buildDesignInstructions, buildPrintPrompt, describeCurrentDesign, designJsonSchema, pickImageSize } from "./prompt";

describe("tasarım yönergesi", () => {
  it("her ürünün adresini, ölçü sınırını ve malzemelerini içerir", () => {
    const text = buildDesignInstructions();
    for (const product of products) {
      expect(text).toContain(product.slug);
      expect(text).toContain(`Genişlik ${product.minWidth}-${product.maxWidth} m`);
      for (const material of product.materials) expect(text).toContain(material);
    }
  });

  it("fiyat konuşmayı yasaklar", () => {
    expect(buildDesignInstructions()).toMatch(/Fiyat.*hiçbir şey söyleme/);
  });

  it("şemadaki ürün listesi katalogla aynıdır ve tüm alanlar zorunludur", () => {
    const slugSchema = designJsonSchema.properties.productSlug.anyOf[0] as { enum: string[] };
    expect(slugSchema.enum).toEqual(products.map(product => product.slug));
    expect([...designJsonSchema.required].sort()).toEqual(Object.keys(designJsonSchema.properties).sort());
    expect(designJsonSchema.additionalProperties).toBe(false);
  });
});

describe("mevcut tasarım özeti", () => {
  it("logonun yüklü olup olmadığını ve yazı yerleşimini modele bildirir", () => {
    const design = defaultDesignFor(products[0]);
    expect(describeCurrentDesign(design, true)).toContain('"logoYuklu":true');
    expect(describeCurrentDesign(design, true)).toContain('"logoScale":1');
    expect(describeCurrentDesign(design, false)).toContain('"logoYuklu":false');
    expect(describeCurrentDesign(design, false)).not.toContain("logoScale");
    expect(describeCurrentDesign(design)).toContain('"textSize":0.36');
  });
});

describe("görsel boyutu", () => {
  const parse = (size: string) => size.split("x").map(Number) as [number, number];

  it.each([
    [4, 3],
    [3, 4],
    [1, 1],
    [30, 1],
    [0.5, 12],
    [25, 12],
    [8, 0.8],
    [12, 4],
    [3, 1],
  ])("%s x %s m için geçerli bir boyut verir", (width, height) => {
    const [w, h] = parse(pickImageSize(width, height));
    expect(w % 16).toBe(0);
    expect(h % 16).toBe(0);
    expect(w / h).toBeLessThanOrEqual(3);
    expect(h / w).toBeLessThanOrEqual(3);
    expect(w * h).toBeGreaterThanOrEqual(655_360);
    expect(w * h).toBeLessThanOrEqual(8_294_400);
    expect(Math.max(w, h)).toBeLessThanOrEqual(3840);
  });

  it("geniş brandalarda uzun kenarı 3840 piksele çıkarır", () => {
    expect(pickImageSize(6, 2)).toBe("3840x1280");
  });

  it("en-boy oranını korur", () => {
    const [w, h] = parse(pickImageSize(4, 3));
    expect(w / h).toBeCloseTo(4 / 3, 1);
    expect(w).toBe(3312);
    expect(h).toBe(2480);
  });
});

describe("baskı görseli yönergesi", () => {
  it("yazı içermeme kuralını ve müşterinin tarifini taşır", () => {
    const prompt = buildPrintPrompt("kahve çekirdekli sıcak bir kafe afişi", defaultDesignFor(products[5]));
    expect(prompt).toContain("no text, no letters");
    expect(prompt).toContain("kahve çekirdekli sıcak bir kafe afişi");
  });
});
