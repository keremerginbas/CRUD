import { CARD_PAPERS, CARD_PRODUCT } from "@shared/cards";
import { products } from "@shared/catalog";
import { blogPlainText, parseBlogContent } from "@shared/blogContent";
import { company } from "@shared/site";
import { ENV, isAiConfigured } from "../_core/env";
import { notifyOwnerByEmail } from "../_core/mail";
import { generatePrintImage, isFlagged, requestJson } from "../ai/openai";
import { acquireLock, blogSlugExists, claimOnce, createBlogPost, getAllBlogPostsForAdmin, getLatestBlogPostTime, releaseLock } from "../db";
import { saveImage, sniffImage } from "../storage";

export type GeneratedPost = {
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  tags: string[];
  content: string;
  imagePrompt: string;
  topicReason: string;
};

export const blogJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["topicReason", "title", "slug", "excerpt", "category", "tags", "content", "imagePrompt"],
  properties: {
    topicReason: { type: "string", description: "Bu konunun neden seçildiği: hangi müşteri sorusunu yanıtlıyor, mevcut yazılardan farkı ne (bir iki cümle)" },
    title: { type: "string", description: "Türkçe başlık, 45-70 karakter, arama yapan birinin yazacağı ifadeyi içerir" },
    slug: { type: "string", description: "Küçük harf, Türkçe karakter içermeyen, tireli adres" },
    excerpt: { type: "string", description: "140-170 karakterlik özet" },
    category: { type: "string", description: "Tek kelimelik ya da iki kelimelik kategori" },
    tags: { type: "array", items: { type: "string" }, description: "3-5 etiket" },
    content: { type: "string", description: "Yazının tamamı; '## ' başlıklar, '- ' maddeler ve boş satırla ayrılmış paragraflar" },
    imagePrompt: { type: "string", description: "Kapak görseli için İngilizce, somut bir sahne tarifi; yazı içermeyen fotoğraf" },
  },
} as const;

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

export function buildBlogInstructions(): string {
  const catalog = products
    .map(product => `- ${product.name} (/katalog/${product.slug}): ${product.shortDescription} Kullanım: ${product.applications.join(", ")}. Malzemeler: ${product.materials.join(", ")}.`)
    .join("\n");
  return [
    `Sen ${company.name} için yazan deneyimli bir içerik editörüsün. ${company.name}, Türkiye'de özel ölçü branda üretir ve online satar; ayrıca kartvizit tasarım ve baskı hizmeti verir.`,
    "Görevin: sitenin blogu için, gerçek bir müşterinin sorusuna yanıt veren, özgün ve işe yarar tek bir Türkçe yazı hazırlamak.",
    "",
    "ÜRÜNLER",
    catalog,
    `- Kartvizit (/kartvizit): ${CARD_PRODUCT.widthMm} × ${CARD_PRODUCT.heightMm} mm, online tasarım ekranı. Kâğıtlar: ${CARD_PAPERS.map(paper => paper.name).join(", ")}.`,
    "- Online branda tasarım editörü: /tasarim-editoru",
    "",
    "KONU SEÇİMİ (önce analiz et)",
    "- Sana mevcut yazıların başlıkları ve içinde bulunulan ay verilecek. Hangi ürün ve müşteri sorularının henüz işlenmediğini değerlendir.",
    "- Mevcut bir yazıyla aynı ya da çok benzer konuyu SEÇME; farklı bir ürün, kullanım alanı veya soru bul.",
    "- İnsanların arama motoruna gerçekten yazdığı türden somut bir soru seç (ör. ölçü alma, malzeme karşılaştırma, montaj, bakım, mevsime uygun kullanım, belirli bir iş kolu için çözüm, kartvizit tasarım ipuçları).",
    "- Mevsime uygun konulara öncelik ver (kışın yağmur/kar/rüzgâr koruması, yazın gölgelendirme gibi).",
    "",
    "YAZIM KURALLARI",
    "- 650-950 kelime. Giriş paragrafı, 4-6 '## ' başlıklı bölüm, gerekirse '- ' ile madde listeleri, kısa bir sonuç.",
    "- Somut ve uygulanabilir ol: adım adım anlat, nelere dikkat edileceğini söyle. Boş, tekrar eden, reklam kokan cümle yazma.",
    "- ASLA fiyat, tutar, indirim, kampanya, teslim süresi, garanti süresi, sertifika, standart numarası, istatistik veya müşteri sayısı yazma. Fiyat için okuyucuyu sitedeki editöre yönlendir.",
    "- Emin olmadığın teknik değerleri (dayanım, sıcaklık, ömür yılı gibi) rakamla verme; genel ve doğru ifadeler kullan.",
    "- Rakip firma veya marka adı anma. Sağlık, hukuk, güvenlik konusunda kesin vaat verme.",
    "- Yazının içinde konuyla ilgili 2-3 site içi bağlantı kullan; yalnızca yukarıdaki adresleri ve şu biçimi kullan: [bağlantı metni](/katalog/pvc-branda). Dış bağlantı verme.",
    "- Başlığı tekrar etme; içerik doğrudan giriş paragrafıyla başlasın. HTML kullanma.",
    "- Türkçe yazım ve noktalama kurallarına uy; doğal, samimi ama profesyonel bir dil kullan.",
    "",
    "KAPAK GÖRSELİ",
    "- imagePrompt: yazının konusunu gösteren gerçekçi bir fotoğraf sahnesi tarif et (ör. yağmurlu bir günde şeffaf brandayla kapatılmış kafe terası). İçinde yazı, logo, marka ya da tanınabilir kişi olmasın.",
  ].join("\n");
}

const TR_MAP: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };

export function slugify(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşüâîû]/g, letter => TR_MAP[letter] ?? letter)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90)
    .replace(/-+$/, "");
}

const MONEY = /\d[\d.,]*\s*(₺|TL\b|lira\b|liralık\b|kuruş\b|€|\$|euro\b|dolar\b)|(₺|\$|€)\s*\d/i;

/** Para tutarı geçen cümleleri (ve madde satırlarını) metinden çıkarır. */
export function stripPrices(content: string): string {
  return content
    .split("\n")
    .map(line => {
      if (!MONEY.test(line)) return line;
      if (/^\s*(#{2,3}|[-*•])\s+/.test(line)) return "";
      return line
        .split(/(?<=[.!?])\s+/)
        .filter(sentence => !MONEY.test(sentence))
        .join(" ");
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Modelin çıktısını yayına uygun hale getirir; uygun değilse hata fırlatır. */
export function preparePost(raw: GeneratedPost) {
  const content = stripPrices(String(raw.content ?? "").replace(/<[^>]*>/g, ""));
  const words = blogPlainText(content).split(/\s+/).filter(Boolean).length;
  const headings = parseBlogContent(content).filter(block => block.type === "h2").length;
  const title = String(raw.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (title.length < 15 || words < 350 || headings < 2) {
    throw new Error(`Üretilen yazı yayın ölçütlerini karşılamıyor (başlık ${title.length} karakter, ${words} kelime, ${headings} bölüm).`);
  }
  if (MONEY.test(title) || MONEY.test(String(raw.excerpt ?? ""))) throw new Error("Başlıkta veya özette fiyat var.");
  return {
    title,
    slug: slugify(raw.slug || title) || slugify(title),
    excerpt: String(raw.excerpt ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
    category: String(raw.category ?? "Rehber").trim().slice(0, 60) || "Rehber",
    tags: (Array.isArray(raw.tags) ? raw.tags : []).map(tag => String(tag).trim().slice(0, 40)).filter(Boolean).slice(0, 5),
    content,
    readTime: `${Math.max(2, Math.round(words / 200))} dk`,
    words,
  };
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = base;
  for (let attempt = 2; attempt < 20 && (await blogSlugExists(slug)); attempt++) slug = `${base}-${attempt}`;
  return slug;
}

export class GenerationInProgressError extends Error {}

/**
 * Konuyu seçer, yazıyı yazar, kapak görselini üretir ve yayınlar.
 * Aynı anda yalnızca bir üretim çalışır: zamanlanmış üretim sürerken panelden
 * "Şimdi yazı üret"e basılırsa (ya da sunucu iki süreçle çalışıyorsa) ikinci
 * istek reddedilir; aksi halde aynı konuda iki yazı yayınlanırdı.
 */
export async function generateAndPublishPost(): Promise<{ slug: string; title: string; hasImage: boolean; topicReason: string }> {
  if (!isAiConfigured()) throw new Error("Yapay zeka anahtarı tanımlı değil.");
  if (!(await acquireLock("blog", 10 * 60))) throw new GenerationInProgressError("Şu anda başka bir yazı hazırlanıyor.");
  try {
    return await generateLocked();
  } finally {
    await releaseLock("blog").catch(() => undefined);
  }
}

async function generateLocked(): Promise<{ slug: string; title: string; hasImage: boolean; topicReason: string }> {

  const existing = await getAllBlogPostsForAdmin();
  const now = new Date();
  const context = [
    `Bugün: ${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}.`,
    existing.length
      ? `Mevcut yazılar (bunlarla aynı konuyu seçme):\n${existing.slice(0, 80).map(post => `- ${post.title}`).join("\n")}`
      : "Blogda henüz yazı yok.",
  ].join("\n\n");

  const raw = await requestJson<GeneratedPost>(
    buildBlogInstructions(),
    context,
    [{ role: "user", content: "Analizini yap, konuyu seç ve yazıyı hazırla." }],
    "blog_yazisi",
    blogJsonSchema,
    { model: ENV.blog.model, maxOutputTokens: 6000, timeoutMs: 180_000 }
  );

  const post = preparePost(raw);
  if (await isFlagged(`${post.title}\n${post.content}`.slice(0, 8000))) throw new Error("Üretilen yazı içerik denetimine takıldı.");
  const slug = await uniqueSlug(post.slug);

  // Görsel üretilemezse yazı görselsiz yayınlanır.
  let imageUrl: string | null = null;
  if (ENV.blog.withImage) {
    try {
      const prompt = `${String(raw.imagePrompt).slice(0, 600)}\nRealistic editorial photograph, natural light, wide 16:9 composition. STRICT: no text, no letters, no numbers, no logos, no watermarks, no recognisable people.`;
      // Kapak görseli sayfa hızını düşürmesin diye sıkıştırılmış olarak istenir.
      const buffer = await generatePrintImage(prompt, "1536x864", 75);
      const kind = sniffImage(buffer);
      if (kind) imageUrl = (await saveImage("blog", slug.slice(0, 40), buffer, kind)).url;
    } catch (error) {
      console.error("[Blog] Kapak görseli üretilemedi:", (error as Error).message);
    }
  }

  await createBlogPost({
    slug,
    title: post.title,
    excerpt: post.excerpt,
    content: post.content,
    date: now.toISOString().slice(0, 10),
    readTime: post.readTime,
    author: company.name,
    category: post.category,
    tags: post.tags,
    imageUrl,
    isPublished: true,
  });

  console.log(`[Blog] Yeni yazı yayınlandı: ${slug} (${post.words} kelime${imageUrl ? ", görselli" : ""})`);
  void notifyOwnerByEmail(
    `Yeni blog yazısı yayınlandı: ${post.title}`,
    `Otomatik blog sistemi yeni bir yazı yayınladı.\n\nBaşlık: ${post.title}\nAdres: ${ENV.siteUrl}/blog/${slug}\nNeden bu konu: ${raw.topicReason}\n\nYazıyı beğenmezseniz yönetim panelindeki Blog sayfasından yayından kaldırabilir veya silebilirsiniz: ${ENV.siteUrl}/yonetim/blog`
  );
  return { slug, title: post.title, hasImage: Boolean(imageUrl), topicReason: String(raw.topicReason ?? "") };
}

// ─── Zamanlama ───────────────────────────────────────────────────────────────

let lastCheck = 0;
let running = false;

export function blogAutoStatus() {
  return {
    enabled: ENV.blog.auto && isAiConfigured(),
    /** Zamanlama kapalı olsa da anahtar tanımlıysa elle yazı üretilebilir. */
    canGenerate: isAiConfigured(),
    intervalDays: ENV.blog.intervalDays,
    withImage: ENV.blog.withImage,
  };
}

/**
 * Sıradaki yazının zamanı geldiyse üretir. Sunucu ayakta kaldıkça düzenli olarak,
 * ayrıca gelen ziyaretlerle tetiklenir; saatte en fazla bir deneme yapılır ve
 * birden fazla süreç çalışsa da aynı saat içinde yalnızca biri üretir.
 */
export async function maybeGenerateScheduledPost(): Promise<void> {
  if (running || !ENV.blog.auto || !isAiConfigured() || !ENV.databaseUrl) return;
  const now = Date.now();
  if (now - lastCheck < 10 * 60_000) return;
  lastCheck = now;
  running = true;
  try {
    const latest = await getLatestBlogPostTime();
    if (latest && now - latest.getTime() < ENV.blog.intervalDays * 24 * 60 * 60_000) return;
    if (!(await claimOnce(`b${Math.floor(now / 3_600_000)}`, "blog"))) return;
    await generateAndPublishPost();
  } catch (error) {
    console.error("[Blog] Otomatik yazı üretilemedi:", (error as Error).message);
  } finally {
    running = false;
  }
}

export function startBlogScheduler() {
  if (!ENV.blog.auto) return;
  setTimeout(() => void maybeGenerateScheduledPost(), 2 * 60_000).unref();
  setInterval(() => void maybeGenerateScheduledPost(), 30 * 60_000).unref();
}
