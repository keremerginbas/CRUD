import { describe, expect, it } from "vitest";
import { products } from "@shared/catalog";
import { generateOrderNumber, priceOrderItems } from "./routers";

const pvc = products.find(product => product.slug === "pvc-branda")!;

describe("sipariş fiyatlandırması", () => {
  it("fiyatı katalogdan hesaplar", () => {
    const { priced, totalAmount } = priceOrderItems([{ productSlug: "pvc-branda", quantity: 2, width: 4, height: 3 }]);
    expect(priced[0].unitPrice).toBe(4 * 3 * pvc.pricePerSqm);
    expect(totalAmount).toBe(2 * 4 * 3 * pvc.pricePerSqm);
  });

  it("istemcinin gönderdiği fiyat alanlarını yok sayar", () => {
    const tampered = { productSlug: "pvc-branda", quantity: 1, width: 4, height: 3, unitPrice: "1", totalPrice: "1" };
    expect(priceOrderItems([tampered]).totalAmount).toBe(4 * 3 * pvc.pricePerSqm);
  });

  it("ürün sınırları dışındaki ölçüyü reddeder", () => {
    expect(() => priceOrderItems([{ productSlug: "pvc-branda", quantity: 1, width: pvc.maxWidth + 1, height: 2 }])).toThrow(/ölçü/);
    expect(() => priceOrderItems([{ productSlug: "pvc-branda", quantity: 1, width: 0.01, height: 2 }])).toThrow(/ölçü/);
  });

  it("bilinmeyen ürünü reddeder", () => {
    expect(() => priceOrderItems([{ productSlug: "yok", quantity: 1, width: 2, height: 2 }])).toThrow();
  });

  it("eski sepetlerdeki ürünü adından eşleştirir", () => {
    expect(priceOrderItems([{ productName: pvc.name, quantity: 1, width: 2, height: 2 }]).priced[0].product.slug).toBe("pvc-branda");
  });

  it("katalogda olmayan malzemeyi ürünün ilk malzemesiyle değiştirir", () => {
    expect(priceOrderItems([{ productSlug: "pvc-branda", quantity: 1, width: 2, height: 2, material: "altın" }]).priced[0].material).toBe(pvc.materials[0]);
  });

  it("PayTR'nin kabul ettiği harf-rakam sipariş numarası üretir", () => {
    const first = generateOrderNumber();
    expect(first).toMatch(/^[A-Z0-9]{12,32}$/);
    expect(generateOrderNumber()).not.toBe(first);
  });
});
