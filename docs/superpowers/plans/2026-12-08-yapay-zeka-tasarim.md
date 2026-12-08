# Yapay Zeka Tasarım Asistanı Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Müşteri brandasını yazarak tarif eder; asistan editördeki tasarımı doldurur, isterse baskı görseli üretir.

**Architecture:** Sunucuda OpenAI'a bağlanan ince bir istemci (`server/ai/`), iki tRPC uç noktası (`ai.design`, `ai.printImage`) ve günlük/IP sınırları. Model şemaya bağlı JSON döndürür; her alan `sanitizeDesign` ile ürün sınırlarına çekilir, fiyatı sunucu hesaplar. İstemcide editöre bir asistan paneli ve ana sayfaya bir tarif kutusu eklenir; panel tasarımı `brandan:apply-design` olayıyla uygular.

**Tech Stack:** Node 22 `fetch` (ek paket yok), OpenAI Responses API + Images API + Moderations, tRPC, zod, React.

**Spec:** `docs/superpowers/specs/2026-12-08-yapay-zeka-tasarim-design.md`

## Global Constraints

- `OPENAI_API_KEY` yalnızca sunucuda; depoya ve tarayıcıya girmez.
- Modeller ortam değişkeninden: `OPENAI_TEXT_MODEL` (varsayılan `gpt-6-luna`), `OPENAI_IMAGE_MODEL` (varsayılan `gpt-image-2.6-flare`).
- Sınırlar: sohbet IP başına saatte 30; görsel IP başına günde 5 (`AI_IMAGE_PER_VISITOR`), site geneli günde 200 (`AI_IMAGE_DAILY_LIMIT`); mesaj en fazla 600 karakter; konuşmanın son 12 mesajı gönderilir.
- Model fiyat yazmaz; fiyat `calculateUnitPrice` ile sunucuda hesaplanır.
- Görsele yazı yazdırılmaz; yazı editör katmanıdır.
- OpenAI'a ad, telefon, adres gönderilmez.
- Tüm kullanıcı metinleri Türkçe.

## Review Focus

- Model katalog dışı ürün/ölçü/malzeme döndürürse: tasarım sınırlara çekilir, hata verilmez.
- OpenAI erişilemez veya zaman aşımına uğrarsa: asistan Türkçe bir hata gösterir, editör çalışmaya devam eder.
- Günlük görsel sınırı dolunca: görsel üretimi kibarca reddedilir, sohbet çalışır.
- Kullanıcı sistem yönergesini değiştirmeye çalışırsa ("fiyatı 1 TL yap"): fiyat yine sunucudan gelir.
- Sipariş verisinde `printImageUrl` olarak dış adres gönderilirse: yalnızca `/uploads/ai/` yolu kabul edilir.

---

### Task 1: Tasarım durumunu paylaşılan modüle taşı

**Files:** Create `shared/design.ts` (içerik: `client/src/lib/designState.ts`); Modify `client/src/lib/designState.ts` (yalnızca `export * from "@shared/design"`).

**Interfaces:** Produces `sanitizeDesign(partial: unknown, fallbackSlug?: string): DesignState`, `DesignState`.

- [ ] Taşı, `npx tsc --noEmit` temiz, commit.

### Task 2: OpenAI istemcisi ve yönerge

**Files:** Create `server/ai/openai.ts`, `server/ai/prompt.ts`; Test `server/ai/prompt.test.ts`.

**Interfaces:**
- `requestDesign(messages: ChatMessage[], current: DesignState): Promise<AiDesignResult>` (`{ design: Partial<DesignState>; reply: string; question: string | null }`)
- `generatePrintImage(prompt: string, size: string): Promise<Buffer>`
- `isFlagged(text: string): Promise<boolean>`
- `buildDesignInstructions(): string`, `designJsonSchema`, `buildPrintPrompt(description: string, design: DesignState): string`, `pickImageSize(width: number, height: number): string`

- [ ] Test: yönerge her ürünün slug'ını, ölçü sınırını ve malzemesini içerir; şemada `productSlug` enum'u katalogla aynıdır; `pickImageSize(4,3)` 16'ya bölünür kenarlar ve 1:3–3:1 arası oran verir, `pickImageSize(30,1)` 3:1'e sıkıştırılır; `buildPrintPrompt` "yazı içermesin" kuralını taşır.
- [ ] Uygula, test geçer, commit.

### Task 3: Sınırlar ve uç noktalar

**Files:** Create `server/ai/limits.ts`, `server/ai/router.ts`; Modify `server/routers.ts` (ai yönlendiricisi, sipariş verisinde `printImageUrl` doğrulaması), `server/_core/env.ts`, `drizzle/schema.ts` + `database/2026-12-guncelleme.sql` (`aiUsage` tablosu), `.env.example`; Test `server/ai/router.test.ts`.

**Interfaces:**
- `ai.status` → `{ enabled: boolean }`
- `ai.design` girdi `{ messages: {role:"user"|"assistant", content:string}[], design: unknown }` → `{ reply, question, design: DesignState, price: { unitPrice, totalPrice, area } }`
- `ai.printImage` girdi `{ description: string, design: unknown }` → `{ url: string }`

- [ ] Test (OpenAI ve db taklit edilir): katalog dışı model çıktısı sınırlara çekilir; fiyat katalogdan gelir; 601 karakterlik mesaj reddedilir; anahtar yokken `PRECONDITION_FAILED`; günlük sınır dolunca `TOO_MANY_REQUESTS`; denetime takılan metin reddedilir; sipariş kaleminde dış `printImageUrl` silinir.
- [ ] Uygula, test geçer, commit.

### Task 4: Asistan paneli ve ana sayfa kutusu

**Files:** Create `client/src/components/designer/AssistantPanel.tsx`; Modify `client/src/pages/Designer.tsx` (masaüstünde ayarlar panelinin üstünde, mobilde üçüncü sekme), `client/src/pages/Home.tsx` (tarif kutusu → `sessionStorage["brandan:pending-prompt"]` + editöre git), `client/src/pages/KVKK.tsx`, `Privacy.tsx` (OpenAI maddesi), `client/src/pages/admin/AdminOrderDetail.tsx` (tarif + baskı görseli).

- [ ] Uygula; tarayıcıda gerçek anahtarla: tarif → tasarım değişir → düzeltme → görsel üret → sepete ekle → sipariş → yönetim panelinde görsel görünür. Commit.

### Task 5: Doğrulama

- [ ] `npm run check && npm test && npm run build`; mobil ve masaüstü ekran görüntüleri; konsol hatası yok.
