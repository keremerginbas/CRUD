import { company } from "@shared/site";
import { ENV } from "./_core/env";
import { sendMail, type OutgoingMail } from "./_core/mail";

/** Müşteriye giden e-postalarda kullanılan sipariş özeti. */
export type CustomerOrder = {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  totalAmount: number;
  items: Array<{
    productName: string;
    /** Branda için metre; kartvizit gibi sabit ölçülü ürünlerde null. */
    width: number | string | null;
    height: number | string | null;
    quantity: number;
    material?: string | null;
    customText?: string | null;
    totalPrice: number | string;
  }>;
};

const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const money = (value: number | string) => `${Number(value).toLocaleString("tr-TR")} ₺`;
const size = (value: number | string) => Number(value).toLocaleString("tr-TR");
const trackUrl = (orderNumber: string) => `${ENV.siteUrl}/siparis/${orderNumber}`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] || "Merhaba";

/** Brandada ölçü ve adet, kartvizitte paket özeti (adet, kâğıt, kaplama). */
function itemDetail(item: CustomerOrder["items"][number]) {
  if (item.width === null || item.height === null) return item.material ?? "";
  return `${size(item.width)} × ${size(item.height)} m, ${item.quantity} adet`;
}

function itemLines(order: CustomerOrder) {
  return order.items.map(
    item =>
      `- ${item.productName}, ${itemDetail(item)}${item.customText ? `, yazı: "${item.customText}"` : ""}: ${money(item.totalPrice)}`
  );
}

function footerText() {
  return ["", `Sorularınız için: ${company.phone} · ${company.email}`, company.name, ENV.siteUrl];
}

/** Tüm müşteri e-postalarının ortak görünümü: sade, her posta programında okunur. */
function layout(title: string, bodyHtml: string, orderNumber: string) {
  return `<!doctype html><html lang="tr"><body style="margin:0;padding:0;background:#f4f1ec;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ec;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#111827;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:bold">${esc(company.name)}<span style="color:#f97316"> ·</span> <span style="font-size:13px;font-weight:normal;color:#cbd5e1">Özel ölçü branda</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">${esc(title)}</h1>
${bodyHtml}
<p style="margin:24px 0 0"><a href="${esc(trackUrl(orderNumber))}" style="display:inline-block;background:#f97316;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">Sipariş durumunu görüntüle</a></p>
</td></tr>
<tr><td style="padding:18px 28px;background:#faf7f2;font-size:13px;line-height:1.6;color:#57534e">Sorularınız için: <a href="tel:${esc(company.phoneE164)}" style="color:#57534e">${esc(company.phone)}</a> · <a href="mailto:${esc(company.email)}" style="color:#57534e">${esc(company.email)}</a><br>${esc(company.legalName)}</td></tr>
</table></td></tr></table></body></html>`;
}

function itemsTable(order: CustomerOrder) {
  const rows = order.items
    .map(
      item => `<tr>
<td style="padding:10px 0;border-bottom:1px solid #e7e5e4;font-size:14px;line-height:1.5"><strong>${esc(item.productName)}</strong><br><span style="color:#57534e">${item.width === null || item.height === null ? esc(item.material ?? "") : `${size(item.width)} × ${size(item.height)} m · ${item.quantity} adet${item.material ? ` · ${esc(item.material)}` : ""}`}${item.customText ? `<br>Yazı: “${esc(item.customText)}”` : ""}</span></td>
<td align="right" valign="top" style="padding:10px 0;border-bottom:1px solid #e7e5e4;font-size:14px;white-space:nowrap">${money(item.totalPrice)}</td></tr>`
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}
<tr><td style="padding:12px 0;font-size:15px;font-weight:bold">Toplam</td><td align="right" style="padding:12px 0;font-size:15px;font-weight:bold;color:#ea580c;white-space:nowrap">${money(order.totalAmount)}</td></tr></table>`;
}

const paragraph = (text: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6">${text}</p>`;
const orderNo = (order: CustomerOrder) => `<p style="margin:0 0 14px;font-size:14px;color:#57534e">Sipariş numaranız: <strong style="color:#1c1917">${esc(order.orderNumber)}</strong></p>`;

export function buildOrderConfirmation(order: CustomerOrder, paymentMode: "paytr" | "manual"): OutgoingMail {
  const next =
    paymentMode === "paytr"
      ? "Ödemeniz onaylandığında size ayrıca bilgi vereceğiz."
      : "Ödeme ve üretim detayları için sizinle iletişime geçeceğiz.";
  return {
    to: order.customerEmail,
    replyTo: company.email,
    subject: `Siparişiniz alındı: ${order.orderNumber}`,
    text: [
      `Merhaba ${firstName(order.customerName)},`,
      "",
      `Siparişinizi aldık. ${next}`,
      "",
      `Sipariş numaranız: ${order.orderNumber}`,
      ...itemLines(order),
      `Toplam: ${money(order.totalAmount)}`,
      "",
      `Sipariş durumu: ${trackUrl(order.orderNumber)}`,
      ...footerText(),
    ].join("\n"),
    html: layout(
      "Siparişinizi aldık",
      paragraph(`Merhaba ${esc(firstName(order.customerName))}, siparişiniz bize ulaştı. ${esc(next)}`) + orderNo(order) + itemsTable(order),
      order.orderNumber
    ),
  };
}

export function buildPaymentReceived(order: Pick<CustomerOrder, "orderNumber" | "customerName" | "customerEmail" | "totalAmount">): OutgoingMail {
  return {
    to: order.customerEmail,
    replyTo: company.email,
    subject: `Ödemeniz alındı: ${order.orderNumber}`,
    text: [
      `Merhaba ${firstName(order.customerName)},`,
      "",
      `${money(order.totalAmount)} tutarındaki ödemenizi aldık. Siparişiniz üretim sırasına alındı.`,
      "",
      `Sipariş numaranız: ${order.orderNumber}`,
      `Sipariş durumu: ${trackUrl(order.orderNumber)}`,
      ...footerText(),
    ].join("\n"),
    html: layout(
      "Ödemenizi aldık",
      paragraph(`Merhaba ${esc(firstName(order.customerName))}, <strong>${money(order.totalAmount)}</strong> tutarındaki ödemenizi aldık. Siparişiniz üretim sırasına alındı.`) +
        `<p style="margin:0 0 14px;font-size:14px;color:#57534e">Sipariş numaranız: <strong style="color:#1c1917">${esc(order.orderNumber)}</strong></p>`,
      order.orderNumber
    ),
  };
}

export function buildOrderShipped(
  order: Pick<CustomerOrder, "orderNumber" | "customerName" | "customerEmail">,
  trackingNumber?: string | null
): OutgoingMail {
  const tracking = trackingNumber?.trim();
  return {
    to: order.customerEmail,
    replyTo: company.email,
    subject: `Siparişiniz kargoya verildi: ${order.orderNumber}`,
    text: [
      `Merhaba ${firstName(order.customerName)},`,
      "",
      "Siparişiniz kargoya verildi.",
      ...(tracking ? [`Kargo takip numarası: ${tracking}`] : []),
      "",
      `Sipariş numaranız: ${order.orderNumber}`,
      `Sipariş durumu: ${trackUrl(order.orderNumber)}`,
      ...footerText(),
    ].join("\n"),
    html: layout(
      "Siparişiniz kargoya verildi",
      paragraph(`Merhaba ${esc(firstName(order.customerName))}, siparişiniz kargoya verildi.`) +
        (tracking ? paragraph(`Kargo takip numarası: <strong>${esc(tracking)}</strong>`) : "") +
        `<p style="margin:0 0 14px;font-size:14px;color:#57534e">Sipariş numaranız: <strong style="color:#1c1917">${esc(order.orderNumber)}</strong></p>`,
      order.orderNumber
    ),
  };
}

export const sendOrderConfirmation = (order: CustomerOrder, paymentMode: "paytr" | "manual") => sendMail(buildOrderConfirmation(order, paymentMode));
export const sendPaymentReceived = (order: Parameters<typeof buildPaymentReceived>[0]) => sendMail(buildPaymentReceived(order));
export const sendOrderShipped = (order: Parameters<typeof buildOrderShipped>[0], trackingNumber?: string | null) =>
  sendMail(buildOrderShipped(order, trackingNumber));
