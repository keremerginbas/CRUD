import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./_core/env", () => ({
  ENV: {
    siteUrl: "https://brandan.com.tr",
    ownerWhatsapp: "905418663030",
    orderWebhook: { url: "", secret: "" },
    paytr: { merchantId: "1", merchantKey: "test-key", merchantSalt: "test-salt", testMode: true },
  },
}));

const order = { orderNumber: "BCTEST1", totalAmount: "1020.00", paymentStatus: "pending", customerName: "Ayşe", customerPhone: "0555", customerEmail: "a@ornek.com" };
const customerMail = vi.hoisted(() => ({ sendPaymentReceived: vi.fn().mockResolvedValue(true) }));
vi.mock("./customerMail", () => customerMail);
const webhook = vi.hoisted(() => ({ sendOrderWebhook: vi.fn().mockResolvedValue(true) }));
vi.mock("./_core/webhook", () => webhook);
vi.mock("./_core/mail", () => ({ notifyOwnerByEmail: vi.fn().mockResolvedValue(true) }));
const db = vi.hoisted(() => ({
  getOrderByNumber: vi.fn(),
  markOrderPaid: vi.fn(),
  markOrderPaymentFailed: vi.fn(),
}));
vi.mock("./db", () => db);

import { handlePayTRCallback } from "./paytrCallback";
import { verifyPayTRCallback } from "./paytr";

function sign(oid: string, status: string, total: string) {
  return crypto.createHmac("sha256", "test-key").update(oid + "test-salt" + status + total).digest("base64");
}

beforeEach(() => {
  vi.clearAllMocks();
  db.getOrderByNumber.mockResolvedValue(order);
});

describe("PayTR bildirimi", () => {
  it("geçerli imzayı doğrular, bozuk imzayı reddeder", () => {
    const config = { merchantKey: "test-key", merchantSalt: "test-salt" };
    expect(verifyPayTRCallback(config, "A", "success", "100", sign("A", "success", "100"))).toBe(true);
    expect(verifyPayTRCallback(config, "A", "success", "100", sign("A", "success", "1"))).toBe(false);
    expect(verifyPayTRCallback(config, "A", "success", "100", "")).toBe(false);
    expect(verifyPayTRCallback({ merchantKey: "", merchantSalt: "" }, "A", "success", "100", sign("A", "success", "100"))).toBe(false);
  });

  it("imzasız bildirimi işlemez", async () => {
    const result = await handlePayTRCallback({ merchant_oid: "BCTEST1", status: "success", total_amount: "102000", hash: "sahte" });
    expect(result.text).toBe("FAIL");
    expect(db.markOrderPaid).not.toHaveBeenCalled();
  });

  it("tutar sipariş tutarına eşitse ödendi olarak işaretler", async () => {
    const result = await handlePayTRCallback({ merchant_oid: "BCTEST1", status: "success", total_amount: "102000", hash: sign("BCTEST1", "success", "102000") });
    expect(result).toEqual({ status: 200, text: "OK" });
    expect(db.markOrderPaid).toHaveBeenCalledOnce();
    expect(customerMail.sendPaymentReceived).toHaveBeenCalledWith(expect.objectContaining({ customerEmail: "a@ornek.com", totalAmount: 1020 }));
    expect(webhook.sendOrderWebhook).toHaveBeenCalledWith("order.paid", expect.objectContaining({ orderNumber: "BCTEST1", totalAmount: 1020 }));
  });

  it("zaten ödenmiş siparişte tekrar gelen bildirim ikinci kez mesaj göndermez", async () => {
    db.getOrderByNumber.mockResolvedValue({ ...order, paymentStatus: "paid" });
    await handlePayTRCallback({ merchant_oid: "BCTEST1", status: "success", total_amount: "102000", hash: sign("BCTEST1", "success", "102000") });
    expect(webhook.sendOrderWebhook).not.toHaveBeenCalled();
    expect(customerMail.sendPaymentReceived).not.toHaveBeenCalled();
  });

  it("eksik ödenen tutarı ödendi saymaz", async () => {
    const result = await handlePayTRCallback({ merchant_oid: "BCTEST1", status: "success", total_amount: "100", hash: sign("BCTEST1", "success", "100") });
    expect(result.text).toBe("OK");
    expect(db.markOrderPaid).not.toHaveBeenCalled();
    expect(db.markOrderPaymentFailed).toHaveBeenCalledOnce();
  });

  it("başarısız ödemeyi kaydeder", async () => {
    await handlePayTRCallback({ merchant_oid: "BCTEST1", status: "failed", total_amount: "102000", hash: sign("BCTEST1", "failed", "102000") });
    expect(db.markOrderPaymentFailed).toHaveBeenCalledOnce();
    expect(db.markOrderPaid).not.toHaveBeenCalled();
  });

  it("bilinmeyen siparişte OK döner ama hiçbir şeyi değiştirmez", async () => {
    db.getOrderByNumber.mockResolvedValue(undefined);
    const result = await handlePayTRCallback({ merchant_oid: "YOK", status: "success", total_amount: "1", hash: sign("YOK", "success", "1") });
    expect(result.text).toBe("OK");
    expect(db.markOrderPaid).not.toHaveBeenCalled();
  });
});
