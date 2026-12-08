import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    // Doğrulama hatalarında ham şema çıktısı yerine okunabilir tek bir mesaj gönderilir.
    if (error.cause instanceof ZodError) {
      const issue = error.cause.issues[0];
      const custom = issue && issue.code === "custom" ? issue.message : undefined;
      const patternMessage = issue && issue.code === "invalid_format" && !/^Invalid/.test(issue.message) ? issue.message : undefined;
      return { ...shape, message: custom ?? patternMessage ?? "Gönderilen bilgiler geçersiz. Lütfen alanları kontrol edin." };
    }
    return shape;
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const adminProcedure = t.procedure.use(({ ctx, next }) => {
  if (ctx.user?.role !== "admin") {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Yönetici girişi gereklidir." });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});
