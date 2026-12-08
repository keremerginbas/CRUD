import nodemailer from "nodemailer";
import { company } from "@shared/site";
import { ENV } from "./env";

export type MailAttachment = { filename: string; path: string };
export type OutgoingMail = { to: string; subject: string; text: string; html?: string; attachments?: MailAttachment[]; replyTo?: string };

export function isMailConfigured() {
  return Boolean(ENV.smtp.host && (ENV.smtp.from || ENV.smtp.user));
}

/**
 * E-posta gönderir. SMTP ayarları tanımlı değilse sessizce atlar;
 * gönderim hatası siparişi veya ödemeyi bozmaz, yalnızca kayda geçer.
 */
export async function sendMail(mail: OutgoingMail): Promise<boolean> {
  const { host, port, user, pass, from } = ENV.smtp;
  if (!isMailConfigured() || !mail.to) return false;
  try {
    const transport = nodemailer.createTransport({ host, port, secure: port === 465, auth: user ? { user, pass } : undefined });
    await transport.sendMail({ from: { name: company.name, address: from || user }, ...mail });
    return true;
  } catch (error) {
    console.error("[Mail] E-posta gönderilemedi:", (error as Error).message);
    return false;
  }
}

/** Sipariş ve iletişim bildirimlerini işletme sahibine gönderir. */
export async function notifyOwnerByEmail(subject: string, text: string, attachments: MailAttachment[] = []): Promise<boolean> {
  if (!ENV.smtp.notifyTo) return false;
  return sendMail({ to: ENV.smtp.notifyTo, subject, text, attachments });
}
