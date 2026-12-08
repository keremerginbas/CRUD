import type { Express, Request, Response } from "express";
import { updateOrderPayment } from "./db";
import { verifyPayTRCallback } from "./paytr";

function hasPayTRSecrets() {
  return Boolean(process.env.PAYTR_MERCHANT_KEY && process.env.PAYTR_MERCHANT_SALT);
}

/**
 * PayTR panelindeki Bildirim URL alanına şu adres yazılmalıdır:
 * https://brandacim.com/api/paytr/callback
 *
 * PayTR bu adrese form-urlencoded POST isteği gönderir ve başarılı işlemde düz metin OK cevabı bekler.
 */
export function registerPayTRCallbackRoutes(app: Express) {
  app.post("/api/paytr/callback", async (req: Request, res: Response) => {
    const merchantOid = String(req.body?.merchant_oid || "");
    const status = String(req.body?.status || "");
    const totalAmount = String(req.body?.total_amount || "");
    const hash = String(req.body?.hash || "");

    if (!merchantOid || !status || !totalAmount || !hash) {
      console.error("PayTR callback eksik veri:", req.body);
      return res.status(400).send("FAIL");
    }

    if (!hasPayTRSecrets()) {
      console.error("PayTR callback geldi fakat PAYTR_MERCHANT_KEY veya PAYTR_MERCHANT_SALT tanımlı değil.");
      return res.status(500).send("FAIL");
    }

    const isValid = verifyPayTRCallback(
      {
        merchantId: process.env.PAYTR_MERCHANT_ID || "",
        merchantKey: process.env.PAYTR_MERCHANT_KEY || "",
        merchantSalt: process.env.PAYTR_MERCHANT_SALT || "",
      },
      merchantOid,
      status,
      totalAmount,
      hash
    );

    if (!isValid) {
      console.error("PayTR callback hash doğrulanamadı:", { merchantOid, status, totalAmount });
      return res.status(400).send("FAIL");
    }

    if (status === "success") {
      await updateOrderPayment(merchantOid, hash);
    } else {
      console.warn("PayTR başarısız ödeme bildirimi:", { merchantOid, status });
    }

    return res.status(200).send("OK");
  });
}
