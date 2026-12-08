import { describe, expect, it } from "vitest";
import { CARD_ORDERS_OPEN } from "@shared/cards";
import { priceOrderItems } from "./routers";

describe("kartvizit siparişi kapalıyken", () => {
  it("fiyatlar onaylanana kadar sunucu kartvizit siparişini reddeder", () => {
    // Bu test, örnek fiyatlarla yanlışlıkla sipariş alınmasını engelleyen kilidi korur.
    if (CARD_ORDERS_OPEN) return;
    expect(() => priceOrderItems([{ kind: "card", quantity: 1, designData: {} }])).toThrow(/henüz açık değil/);
  });
});
