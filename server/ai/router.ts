import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { calculateCardPrice, CARD_ORDERS_OPEN, sanitizeCardDesign } from "@shared/cards";
import { calculateUnitPrice, getProductBySlug, products } from "@shared/catalog";
import { designReducer, sanitizeDesign, type DesignState } from "@shared/design";
import { ENV, isAiConfigured } from "../_core/env";
import { enforceRateLimit } from "../_core/rateLimit";
import { publicProcedure, router } from "../_core/trpc";
import { newJobId, readImageJob, saveJobImage, sniffImage, writeImageJob } from "../storage";
import { consumeDailyBudget } from "./limits";
import { applyCardPatch } from "./cardPrompt";
import { AiUnavailableError, generatePrintImage, isFlagged, requestCardDesign, requestDesign } from "./openai";
import { buildPrintPrompt, pickImageSize, type AiDesignPatch } from "./prompt";

const HOUR = 60 * 60 * 1000;
export const MAX_MESSAGE_LENGTH = 600;
const HISTORY_LIMIT = 12;
const IMAGE_JOB_TIMEOUT_MS = 6 * 60 * 1000;

function requireAi() {
  if (!isAiConfigured()) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tasarım asistanı şu anda kullanılamıyor." });
  }
}

function rejectFlagged(): never {
  throw new TRPCError({ code: "BAD_REQUEST", message: "Bu isteğe yardımcı olamıyorum. Lütfen brandanızı farklı şekilde tarif edin." });
}

function toUserError(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  console.error("[AI]", error instanceof AiUnavailableError ? error.message : error);
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "Asistana şu anda ulaşılamıyor. Tasarımınıza editörden devam edebilir veya biraz sonra tekrar deneyebilirsiniz.",
  });
}

/** Modelin doldurduğu alanları mevcut tasarımın üzerine uygular; her değer ürün sınırlarına çekilir. */
export function applyAiPatch(current: DesignState, patch: AiDesignPatch): DesignState {
  const { reply: _reply, question: _question, ...fields } = patch;
  const partial = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined));
  return designReducer(current, { type: "apply", partial });
}

export function priceOf(design: DesignState) {
  const product = getProductBySlug(design.productSlug) ?? products[0];
  const unitPrice = calculateUnitPrice(product, design.width, design.height);
  return {
    unitPrice,
    totalPrice: unitPrice * design.quantity,
    area: Math.round(design.width * design.height * 100) / 100,
  };
}

export const aiRouter = router({
  status: publicProcedure.query(() => ({ enabled: isAiConfigured() })),

  design: publicProcedure
    .input(
      z.object({
        messages: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
          .min(1)
          .max(40),
        design: z.unknown(),
        /** Müşteri editöre logo yüklediyse true; asistan logoyu ancak o zaman yerleştirir. */
        logoUploaded: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireAi();
      const messages = input.messages.slice(-HISTORY_LIMIT);
      const last = messages[messages.length - 1];
      if (last.role !== "user") throw new TRPCError({ code: "BAD_REQUEST", message: "Son mesaj müşteriden gelmelidir." });
      if (messages.some(message => message.role === "user" && message.content.length > MAX_MESSAGE_LENGTH)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Mesaj en fazla ${MAX_MESSAGE_LENGTH} karakter olabilir.` });
      }
      enforceRateLimit(ctx.req, "ai-chat", ENV.ai.chatPerHour, HOUR);
      await consumeDailyBudget("chat", ENV.ai.chatDailyLimit);

      try {
        if (await isFlagged(last.content)) rejectFlagged();
        const current = sanitizeDesign(input.design);
        const logoUploaded = input.logoUploaded === true;
        const patch = await requestDesign(messages, current, logoUploaded);
        if (!logoUploaded) Object.assign(patch, { logoScale: null, logoX: null, logoY: null, logoRotation: null });
        const design = applyAiPatch(current, patch);
        return {
          reply: String(patch.reply ?? "").slice(0, 600),
          question: patch.question ? String(patch.question).slice(0, 300) : null,
          design,
          price: priceOf(design),
        };
      } catch (error) {
        toUserError(error);
      }
    }),

  /** Kartvizit asistanı: tariften iletişim bilgilerini ve tasarım tercihlerini çıkarıp tasarıma uygular. */
  card: publicProcedure
    .input(
      z.object({
        messages: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
          .min(1)
          .max(40),
        design: z.unknown(),
        logoUploaded: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireAi();
      const messages = input.messages.slice(-HISTORY_LIMIT);
      const last = messages[messages.length - 1];
      if (last.role !== "user") throw new TRPCError({ code: "BAD_REQUEST", message: "Son mesaj müşteriden gelmelidir." });
      if (messages.some(message => message.role === "user" && message.content.length > MAX_MESSAGE_LENGTH)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Mesaj en fazla ${MAX_MESSAGE_LENGTH} karakter olabilir.` });
      }
      enforceRateLimit(ctx.req, "ai-chat", ENV.ai.chatPerHour, HOUR);
      await consumeDailyBudget("chat", ENV.ai.chatDailyLimit);

      try {
        if (await isFlagged(last.content)) rejectFlagged();
        const current = sanitizeCardDesign(input.design);
        const patch = await requestCardDesign(messages, current, input.logoUploaded === true);
        const design = sanitizeCardDesign(applyCardPatch(current, patch), current);
        return {
          reply: String(patch.reply ?? "").slice(0, 600),
          question: patch.question ? String(patch.question).slice(0, 300) : null,
          design,
          /** Fiyatlar onaylanana kadar müşteriye fiyat gösterilmez. */
          price: CARD_ORDERS_OPEN ? calculateCardPrice(design.options) : null,
        };
      } catch (error) {
        toUserError(error);
      }
    }),

  /**
   * Baskı görseli üretimini başlatır ve hemen bir iş kimliği döndürür. Büyük
   * görseller bir dakikayı aşabildiği için sonuç `printImageResult` ile sorulur;
   * böylece barındırma tarafındaki istek zaman aşımına takılmaz.
   */
  printImage: publicProcedure
    .input(z.object({ description: z.string().trim().min(3).max(MAX_MESSAGE_LENGTH), design: z.unknown() }))
    .mutation(async ({ ctx, input }) => {
      requireAi();
      enforceRateLimit(ctx.req, "ai-image", ENV.ai.imagePerVisitorPerDay, 24 * HOUR);
      try {
        // Denetim, günlük kotadan önce yapılır: reddedilen istek kotayı harcamaz.
        if (await isFlagged(input.description)) rejectFlagged();
        await consumeDailyBudget("image", ENV.ai.imageDailyLimit);
        const design = sanitizeDesign(input.design);
        const jobId = newJobId();
        const startedAt = Date.now();
        await writeImageJob(jobId, { status: "pending", startedAt });

        void (async () => {
          try {
            const buffer = await generatePrintImage(buildPrintPrompt(input.description, design), pickImageSize(design.width, design.height));
            const kind = sniffImage(buffer);
            if (!kind) throw new AiUnavailableError("OpenAI'dan gelen dosya görsel değil.");
            const saved = await saveJobImage(jobId, buffer, kind);
            await writeImageJob(jobId, { status: "done", startedAt, url: saved.url });
          } catch (error) {
            console.error("[AI] Görsel üretilemedi:", error instanceof Error ? error.message : error);
            await writeImageJob(jobId, {
              status: "error",
              startedAt,
              message: "Görsel üretilemedi. Lütfen biraz sonra tekrar deneyin.",
            }).catch(() => undefined);
          }
        })();

        return { jobId };
      } catch (error) {
        toUserError(error);
      }
    }),

  printImageResult: publicProcedure.input(z.object({ jobId: z.string().regex(/^[a-f0-9]{16}$/) })).query(async ({ input }) => {
    const job = await readImageJob(input.jobId);
    if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "Görsel isteği bulunamadı." });
    if (job.status === "pending" && Date.now() - job.startedAt > IMAGE_JOB_TIMEOUT_MS) {
      return { status: "error" as const, url: null, message: "Görsel üretimi çok uzun sürdü. Lütfen tekrar deneyin." };
    }
    return { status: job.status, url: job.url ?? null, message: job.message ?? null };
  }),
});
