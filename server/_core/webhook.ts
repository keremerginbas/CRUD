import { ENV } from "./env";

export type OrderWebhookEvent = "order.created" | "order.paid";

/**
 * Sipariş olaylarını işletmenin otomasyon aracına (ör. n8n, Make, Zapier) bildirir.
 * Oradan WhatsApp, SMS veya başka bir kanala mesaj gönderilebilir.
 * ORDER_WEBHOOK_URL tanımlı değilse hiçbir şey yapmaz; hata siparişi etkilemez.
 */
export async function sendOrderWebhook(event: OrderWebhookEvent, data: Record<string, unknown>): Promise<boolean> {
  const { url, secret } = ENV.orderWebhook;
  if (!url) return false;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(secret ? { "X-Brandan-Secret": secret } : {}),
      },
      body: JSON.stringify({ event, sentAt: new Date().toISOString(), ...data }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`[Webhook] ${event} bildirimi reddedildi: HTTP ${response.status}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error(`[Webhook] ${event} bildirimi gönderilemedi:`, (error as Error).message);
    return false;
  }
}
