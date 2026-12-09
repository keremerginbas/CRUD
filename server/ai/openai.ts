import { ENV } from "../_core/env";
import { buildDesignInstructions, describeCurrentDesign, designJsonSchema, type AiDesignPatch, type ChatMessage } from "./prompt";
import type { CardDesign } from "@shared/cards";
import type { DesignState } from "@shared/design";
import { buildCardInstructions, cardJsonSchema, describeCurrentCard, type AiCardPatch } from "./cardPrompt";

// Testlerde sahte bir sunucuya yönlendirebilmek için adres değiştirilebilir.
const API = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");

export class AiUnavailableError extends Error {}

async function post(path: string, body: unknown, timeoutMs: number): Promise<any> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ENV.ai.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new AiUnavailableError(`OpenAI isteği tamamlanamadı: ${(error as Error).message}`);
  }
  const data = (await response.json().catch(() => null)) as any;
  if (!response.ok) {
    // Anahtar ya da istek gövdesi kayıtlara yazılmaz; yalnızca OpenAI'ın hata kodu.
    throw new AiUnavailableError(`OpenAI ${response.status}: ${data?.error?.code ?? data?.error?.type ?? "bilinmeyen hata"}`);
  }
  return data;
}

/** Şemaya bağlı JSON yanıtı ister ve çözümler. */
export async function requestJson<T>(
  instructions: string,
  context: string,
  messages: ChatMessage[],
  schemaName: string,
  schema: unknown,
  options: { model?: string; maxOutputTokens?: number; timeoutMs?: number } = {}
): Promise<T> {
  const data = await post(
    "/responses",
    {
      model: options.model ?? ENV.ai.textModel,
      instructions,
      input: [{ role: "developer", content: context }, ...messages],
      max_output_tokens: options.maxOutputTokens ?? 1200,
      store: false,
      text: { format: { type: "json_schema", name: schemaName, strict: true, schema } },
    },
    options.timeoutMs ?? 45_000
  );

  const output: any[] = Array.isArray(data?.output) ? data.output : [];
  const text = output
    .filter(item => item?.type === "message")
    .flatMap(item => (Array.isArray(item.content) ? item.content : []))
    .find(part => part?.type === "output_text")?.text;
  if (typeof text !== "string") throw new AiUnavailableError("OpenAI yanıtında metin bulunamadı.");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AiUnavailableError("OpenAI yanıtı çözümlenemedi.");
  }
}

/** Konuşmayı ve mevcut tasarımı gönderir; şemaya bağlı tasarım değişikliğini alır. */
export function requestDesign(messages: ChatMessage[], current: DesignState, logoUploaded = false): Promise<AiDesignPatch> {
  return requestJson(buildDesignInstructions(), describeCurrentDesign(current, logoUploaded), messages, "branda_tasarimi", designJsonSchema);
}

/** Kartvizit için: konuşmadan iletişim bilgilerini ve tasarım tercihlerini çıkarır. */
export function requestCardDesign(messages: ChatMessage[], current: CardDesign, logoUploaded = false): Promise<AiCardPatch> {
  return requestJson(buildCardInstructions(), describeCurrentCard(current, logoUploaded), messages, "kartvizit_tasarimi", cardJsonSchema);
}

export async function generatePrintImage(
  prompt: string,
  size: string,
  /** Web sayfasında gösterilecek görseller için sıkıştırma (0-100); baskı görsellerinde verilmez. */
  compression?: number
): Promise<Buffer> {
  const data = await post(
    "/images/generations",
    {
      model: ENV.ai.imageModel,
      prompt,
      size,
      quality: ENV.ai.imageQuality,
      output_format: "webp",
      n: 1,
      ...(compression !== undefined ? { output_compression: compression } : {}),
    },
    5 * 60_000
  );
  const encoded = data?.data?.[0]?.b64_json;
  if (typeof encoded !== "string") throw new AiUnavailableError("OpenAI görsel döndürmedi.");
  return Buffer.from(encoded, "base64");
}

/** Uygunsuz içerik denetimi. Denetim servisine ulaşılamazsa istek engellenmez. */
export async function isFlagged(text: string): Promise<boolean> {
  try {
    const data = await post("/moderations", { model: "omni-moderation-latest", input: text }, 15_000);
    return Boolean(data?.results?.[0]?.flagged);
  } catch (error) {
    console.error("[AI] İçerik denetimi yapılamadı:", (error as Error).message);
    return false;
  }
}
