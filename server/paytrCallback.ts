import type { Express, Request, Response } from "express";
import { ENV } from "./_core/env";
import { notifyOwnerByEmail } from "./_core/mail";
import { sendOrderWebhook } from "./_core/webhook";
import { sendPaymentReceived } from "./customerMail";
import { getOrderByNumber, markOrderPaid, markOrderPaymentFailed } from "./db";
import { verifyPayTRCallback } from "./paytr";

/**
 * PayTR panelindeki Bildirim URL alanına şu adres yazılmalıdır:
 * https://brandan.com.tr/api/paytr/callback
 *
 * PayTR bu adrese form-urlencoded POST gönderir ve düz metin "OK" bekler;
 * "OK" almazsa aynı bildirimi tekrar tekrar gönderir. Bu yüzden işlem
 * tekrarlandığında sonucu değiştirmeyecek şekilde yazılmıştır.
 */
export async function handlePayTRCallback(body: Record<string, unknown>): Promise<{ status: number; text: "OK" | "FAIL" }> {
  const merchantOid = String(body.merchant_oid ?? "");
  const status = String(body.status ?? "");
  const totalAmount = String(body.total_amount ?? "");
  const hash = String(body.hash ?? "");

  if (!merchantOid || !status || !totalAmount || !hash) {
    return { status: 400, text: "FAIL" };
  }

  const { merchantKey, merchantSalt } = ENV.paytr;
  if (!merchantKey || !merchantSalt) {
    console.error("[PayTR] Bildirim geldi fakat PAYTR_MERCHANT_KEY / PAYTR_MERCHANT_SALT tanımlı değil.");
    return { status: 500, text: "FAIL" };
  }

  if (!verifyPayTRCallback({ merchantKey, merchantSalt }, merchantOid, status, totalAmount, hash)) {
    console.error("[PayTR] Bildirim imzası doğrulanamadı:", { merchantOid, status });
    return { status: 400, text: "FAIL" };
  }

  const order = await getOrderByNumber(merchantOid);
  if (!order) {
    // İmza geçerli ama sipariş yok: PayTR'nin sonsuza dek tekrar denememesi için OK dönülür.
    console.error("[PayTR] Bilinmeyen sipariş için bildirim:", merchantOid);
    return { status: 200, text: "OK" };
  }

  if (status !== "success") {
    await markOrderPaymentFailed(merchantOid);
    return { status: 200, text: "OK" };
  }

  // PayTR tutarları kuruş olarak gönderir. payment_amount sipariş tutarıdır;
  // total_amount taksit farkı nedeniyle daha yüksek olabilir ama düşük olamaz.
  const expectedKurus = Math.round(parseFloat(String(order.totalAmount)) * 100);
  const paidKurus = Number(body.payment_amount ?? totalAmount);
  if (!Number.isFinite(paidKurus) || paidKurus < expectedKurus || Number(totalAmount) < expectedKurus) {
    console.error("[PayTR] Ödenen tutar sipariş tutarıyla uyuşmuyor:", { merchantOid, expectedKurus, paidKurus, totalAmount });
    await markOrderPaymentFailed(merchantOid);
    return { status: 200, text: "OK" };
  }

  await markOrderPaid(merchantOid, hash);
  // Tekrar gelen bildirimde ikinci kez mesaj gitmesin.
  if (order.paymentStatus !== "paid") {
    void notifyOwnerByEmail(
      `Ödeme alındı: ${merchantOid}`,
      `Sipariş No: ${merchantOid}\nTutar: ${parseFloat(String(order.totalAmount)).toLocaleString("tr-TR")} ₺\nMüşteri: ${order.customerName} (${order.customerPhone})\nSipariş: ${ENV.siteUrl}/siparis/${merchantOid}`
    );
    void sendPaymentReceived({
      orderNumber: merchantOid,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      totalAmount: parseFloat(String(order.totalAmount)),
    });
    void sendOrderWebhook("order.paid", {
      orderNumber: merchantOid,
      totalAmount: parseFloat(String(order.totalAmount)),
      message: `✅ Ödeme alındı\nSipariş No: ${merchantOid}\nTutar: ${parseFloat(String(order.totalAmount)).toLocaleString("tr-TR")} ₺\nMüşteri: ${order.customerName} (${order.customerPhone})`,
      notifyWhatsapp: ENV.ownerWhatsapp,
      orderUrl: `${ENV.siteUrl}/siparis/${merchantOid}`,
    });
  }
  return { status: 200, text: "OK" };
}

export function registerPayTRCallbackRoutes(app: Express) {
  app.post("/api/paytr/callback", async (req: Request, res: Response) => {
    try {
      const result = await handlePayTRCallback((req.body ?? {}) as Record<string, unknown>);
      res.status(result.status).type("text/plain").send(result.text);
    } catch (error) {
      // Veritabanı hatasında OK dönülmez; PayTR bildirimi daha sonra yeniden gönderir.
      console.error("[PayTR] Bildirim işlenemedi:", error);
      res.status(500).type("text/plain").send("FAIL");
    }
  });
}
