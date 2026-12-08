import nodemailer from "nodemailer";
import { ENV } from "./env";

/**
 * Sipariş ve iletişim bildirimlerini işletme sahibine e-postayla gönderir.
 * SMTP ayarları tanımlı değilse sessizce atlar; bildirim hatası siparişi bozmaz.
 */
export type MailAttachment = { filename: string; path: string };

export async function notifyOwnerByEmail(subject: string, text: string, attachments: MailAttachment[] = []): Promise<boolean> {
  const { host, port, user, pass, from, notifyTo } = ENV.smtp;
  if (!host || !notifyTo) return false;
  try {
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass } : undefined,
    });
    await transport.sendMail({ from: from || user || notifyTo, to: notifyTo, subject, text, attachments });
    return true;
  } catch (error) {
    console.error("[Mail] Bildirim gönderilemedi:", error);
    return false;
  }
}
