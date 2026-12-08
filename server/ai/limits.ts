import { TRPCError } from "@trpc/server";
import { incrementAiUsage } from "../db";

// Veritabanı yokken (ör. geliştirme) sayaç bellekte tutulur.
const memory = new Map<string, number>();

/**
 * Site genelindeki günlük kullanımı bir artırır; sınır aşıldıysa isteği reddeder.
 * OpenAI faturasının bir günde kontrolsüz büyümesini engeller.
 */
export async function consumeDailyBudget(kind: "chat" | "image", limit: number) {
  let used: number | null = null;
  try {
    used = await incrementAiUsage(kind);
  } catch (error) {
    console.error("[AI] Kullanım sayacı yazılamadı:", (error as Error).message);
  }
  if (used === null) {
    const key = `${new Date().toISOString().slice(0, 10)}:${kind}`;
    used = (memory.get(key) ?? 0) + 1;
    memory.set(key, used);
  }
  if (used > limit) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message:
        kind === "image"
          ? "Bugünlük görsel üretim kapasitemiz doldu. Tasarımınıza editörden devam edebilir, yarın tekrar deneyebilirsiniz."
          : "Asistan bugün çok yoğun. Tasarımınıza editörden devam edebilirsiniz.",
    });
  }
}

export function resetAiBudgetMemory() {
  memory.clear();
}
