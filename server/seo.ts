import { CARD_FAQS, CARD_FINISHES, CARD_PAPERS, CARD_PRODUCT, CARD_TEMPLATES } from "@shared/cards";
import { parseBlogContent, type BlogInline } from "@shared/blogContent";
import { products } from "@shared/catalog";
import { absoluteUrl, getPageMeta, indexableStaticPaths, normalizePath, OG_IMAGE_PATH, type PageMeta } from "@shared/seo";
import { company, faqs, SITE_URL } from "@shared/site";
import { getBlogPostBySlug, getPublishedBlogPosts } from "./db";

type BlogPost = Awaited<ReturnType<typeof getPublishedBlogPosts>>[number];

// Blog yazıları her istekte veritabanından okunmasın diye kısa süreli bellekte tutulur.
let blogCache: { at: number; posts: BlogPost[] } | null = null;
async function cachedBlogPosts(): Promise<BlogPost[]> {
  if (blogCache && Date.now() - blogCache.at < 60_000) return blogCache.posts;
  try {
    blogCache = { at: Date.now(), posts: await getPublishedBlogPosts() };
  } catch (error) {
    console.error("[SEO] Blog yazıları okunamadı:", error);
    blogCache = { at: Date.now(), posts: blogCache?.posts ?? [] };
  }
  return blogCache.posts;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** JSON-LD içindeki "</script>" gibi dizilerin HTML'i bozmasını engeller. */
function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function renderHead(meta: PageMeta): string {
  const url = absoluteUrl(meta.path);
  const image = absoluteUrl(meta.image ?? OG_IMAGE_PATH);
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="robots" content="${meta.robots}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(company.name)}" />`,
    `<meta property="og:locale" content="tr_TR" />`,
    `<meta property="og:type" content="${meta.ogType}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    ...meta.jsonLd.map(item => `<script type="application/ld+json" data-seo>${safeJson(item)}</script>`),
  ];
  return tags.join("\n    ");
}

const nav = `<nav aria-label="Site"><a href="/">Ana Sayfa</a> · <a href="/katalog">Katalog</a> · <a href="/tasarim-editoru">Tasarım Editörü</a> · <a href="/kartvizit">Kartvizit</a> · <a href="/blog">Blog</a> · <a href="/hakkimizda">Hakkımızda</a> · <a href="/iletisim">İletişim</a></nav>`;

function productListHtml() {
  return `<ul>${products
    .map(
      product =>
        `<li><a href="/katalog/${product.slug}">${escapeHtml(product.name)}</a>: ${escapeHtml(product.shortDescription)} m² fiyatı ${product.pricePerSqm} ₺.</li>`
    )
    .join("")}</ul>`;
}

function contactHtml() {
  return `<p>Telefon ve WhatsApp: <a href="tel:${company.phoneE164}">${escapeHtml(company.phone)}</a> · E-posta: <a href="mailto:${company.email}">${company.email}</a> · ${escapeHtml(company.hours)}</p>`;
}

/**
 * JavaScript çalıştırmayan tarayıcılar ve botlar için sayfanın gerçek içeriğinin
 * sade bir HTML özeti. React yüklendiğinde bu bölümün yerini uygulama alır.
 */
async function renderBody(path: string, meta: PageMeta): Promise<string> {
  const parts: string[] = [];
  const h1 = (textValue: string) => parts.push(`<h1>${escapeHtml(textValue)}</h1>`);
  const p = (textValue: string) => parts.push(`<p>${escapeHtml(textValue)}</p>`);

  if (meta.status === 404) {
    h1("Sayfa bulunamadı");
    p("Aradığınız sayfa taşınmış veya kaldırılmış olabilir.");
  } else if (path === "/") {
    h1("Özel ölçü branda tasarımı, üretimi ve online sipariş");
    p(meta.description);
    parts.push("<h2>Ürünler</h2>", productListHtml(), "<h2>Sık sorulan sorular</h2>");
    faqs.forEach(([question, answer]) => parts.push(`<h3>${escapeHtml(question)}</h3><p>${escapeHtml(answer)}</p>`));
    parts.push(contactHtml());
  } else if (path === "/katalog") {
    h1("Branda kataloğu");
    p(meta.description);
    parts.push(productListHtml());
  } else if (path.startsWith("/katalog/")) {
    const product = products.find(item => `/katalog/${item.slug}` === path)!;
    h1(product.name);
    p(product.description);
    parts.push(
      `<p>m² fiyatı: ${product.pricePerSqm} ₺. Ölçü aralığı: genişlik ${product.minWidth}-${product.maxWidth} m, yükseklik ${product.minHeight}-${product.maxHeight} m.</p>`,
      `<h2>Kullanım alanları</h2><ul>${product.applications.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`,
      `<h2>Malzeme seçenekleri</h2><ul>${product.materials.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`,
      `<h2>Özellikler</h2><ul>${product.features.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`,
      `<p><a href="/tasarim-editoru/${product.slug}">${escapeHtml(product.name)} tasarla ve fiyat al</a></p>`
    );
  } else if (path === "/blog") {
    h1("Blog");
    p(meta.description);
    const posts = await cachedBlogPosts();
    parts.push(
      `<ul>${posts.map(post => `<li><a href="/blog/${escapeHtml(post.slug)}">${escapeHtml(post.title)}</a>: ${escapeHtml(post.excerpt)}</li>`).join("")}</ul>`
    );
  } else if (path.startsWith("/blog/")) {
    const post = (await cachedBlogPosts()).find(item => `/blog/${item.slug}` === path);
    if (post) {
      h1(post.title);
      p(post.excerpt);
      const inline = (inlines: BlogInline[]) =>
        inlines.map(item => (item.href ? `<a href="${escapeHtml(item.href)}">${escapeHtml(item.text)}</a>` : escapeHtml(item.text))).join("");
      for (const block of parseBlogContent(post.content)) {
        if (block.type === "p") parts.push(`<p>${inline(block.inlines)}</p>`);
        else if (block.type === "ul") parts.push(`<ul>${block.items.map(item => `<li>${inline(item)}</li>`).join("")}</ul>`);
        else parts.push(`<${block.type}>${escapeHtml(block.text)}</${block.type}>`);
      }
    }
  } else if (path === "/kartvizit") {
    h1("Kartvizit tasarla ve bastır");
    p(meta.description);
    parts.push(
      `<p>Ölçü: ${CARD_PRODUCT.widthMm} × ${CARD_PRODUCT.heightMm} mm. ${CARD_TEMPLATES.length} hazır şablon, yatay veya dikey.</p>`,
      `<h2>Kâğıt seçenekleri</h2><ul>${CARD_PAPERS.map(paper => `<li>${escapeHtml(paper.name)}: ${escapeHtml(paper.description)}</li>`).join("")}</ul>`,
      `<h2>Kaplama seçenekleri</h2><ul>${CARD_FINISHES.map(finish => `<li>${escapeHtml(finish.name)}: ${escapeHtml(finish.description)}</li>`).join("")}</ul>`,
      "<h2>Sık sorulan sorular</h2>"
    );
    CARD_FAQS.forEach(([question, answer]) => parts.push(`<h3>${escapeHtml(question)}</h3><p>${escapeHtml(answer)}</p>`));
    parts.push(`<p><a href="/kartvizit/tasarla">Kartvizitinizi tasarlamaya başlayın</a></p>`);
  } else if (path === "/iletisim") {
    h1("İletişim");
    p(meta.description);
    parts.push(contactHtml(), `<p>${escapeHtml(company.legalName)}, ${escapeHtml(company.address)}</p>`);
  } else {
    h1(meta.title.replace(/\s*\|\s*Brandan$/, ""));
    p(meta.description);
  }

  return `<div data-prerender style="max-width:960px;margin:0 auto;padding:96px 20px 40px;font-family:Manrope,system-ui,sans-serif;line-height:1.6">${nav}<main>${parts.join("")}</main></div>`;
}

export async function resolvePage(rawPath: string): Promise<{ meta: PageMeta; path: string }> {
  const path = normalizePath(rawPath);
  const blogMatch = /^\/blog\/([^/]+)$/.exec(path);
  if (blogMatch) {
    const slug = decodeURIComponent(blogMatch[1]);
    let post: Awaited<ReturnType<typeof getBlogPostBySlug>> | null = null;
    try {
      post = (await cachedBlogPosts()).find(item => item.slug === slug) ?? (await getBlogPostBySlug(slug)) ?? null;
    } catch {
      post = null;
    }
    return { meta: getPageMeta(path, { blogPost: post }), path };
  }
  return { meta: getPageMeta(path), path };
}

/** index.html şablonuna sayfaya özel başlık, etiketler ve içerik özetini yerleştirir. */
export async function renderPage(template: string, rawPath: string): Promise<{ html: string; status: number }> {
  const { meta, path } = await resolvePage(rawPath);
  const body = await renderBody(path, meta);
  const html = template
    .replace(/<!--seo-head-->[\s\S]*?<!--\/seo-head-->/, renderHead(meta))
    .replace("<!--app-html-->", body);
  return { html, status: meta.status };
}

export async function renderSitemap(): Promise<string> {
  const posts = await cachedBlogPosts();
  const entries: Array<{ path: string; lastmod?: string; priority: string }> = [
    ...indexableStaticPaths.map(path => ({ path, priority: path === "/" ? "1.0" : path === "/katalog" || path === "/tasarim-editoru" ? "0.9" : "0.6" })),
    ...products.map(product => ({ path: `/katalog/${product.slug}`, priority: "0.8" })),
    ...posts.map(post => ({
      path: `/blog/${post.slug}`,
      lastmod: (post.updatedAt instanceof Date ? post.updatedAt.toISOString() : String(post.date)).slice(0, 10),
      priority: "0.6",
    })),
  ];
  const urls = entries
    .map(
      entry =>
        `  <url>\n    <loc>${escapeHtml(absoluteUrl(entry.path))}</loc>${entry.lastmod ? `\n    <lastmod>${entry.lastmod}</lastmod>` : ""}\n    <priority>${entry.priority}</priority>\n  </url>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function renderRobots(): string {
  const disallow = ["/yonetim", "/api/", "/sepet", "/odeme", "/odeme-basarili", "/odeme-basarisiz", "/siparis/", "/siparislerim", "/uploads/"];
  return [
    "User-agent: *",
    "Allow: /",
    "Allow: /uploads/blog/",
    ...disallow.map(path => `Disallow: ${path}`),
    "",
    "# Yapay zeka arama motorları ve asistanları siteyi okuyabilir.",
    ...["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "PerplexityBot", "Google-Extended", "Bingbot"].flatMap(agent => [
      `User-agent: ${agent}`,
      "Allow: /",
      "Allow: /uploads/blog/",
      ...disallow.map(path => `Disallow: ${path}`),
      "",
    ]),
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    "",
  ].join("\n");
}

/** llms.txt: yapay zeka asistanlarının siteyi doğru özetlemesi için kısa, olgusal bir rehber. */
export async function renderLlmsTxt(): Promise<string> {
  const posts = await cachedBlogPosts();
  return [
    `# ${company.name}`,
    "",
    `> ${company.legalName}. Özel ölçü branda tasarımı, üretimi ve online siparişi. Müşteri ürünü seçer, ölçüsünü girer, 3D editörde rengini, yazısını ve logosunu görür, fiyatı anında öğrenir ve online sipariş verir.`,
    "",
    "## İletişim",
    `- Web: ${SITE_URL}`,
    `- Telefon / WhatsApp: ${company.phone}`,
    `- E-posta: ${company.email}`,
    `- Konum: ${company.address}`,
    `- Çalışma saatleri: ${company.hours}`,
    "",
    "## Fiyatlandırma",
    "Fiyat m² üzerinden hesaplanır: genişlik (m) × yükseklik (m) × ürünün m² fiyatı. Fiyatlar Türk Lirası (₺) cinsindendir.",
    "",
    "## Ürünler",
    ...products.map(
      product =>
        `- [${product.name}](${absoluteUrl(`/katalog/${product.slug}`)}): ${product.shortDescription} m² fiyatı ${product.pricePerSqm} ₺. Genişlik ${product.minWidth}-${product.maxWidth} m, yükseklik ${product.minHeight}-${product.maxHeight} m. Malzemeler: ${product.materials.join(", ")}.`
    ),
    "",
    "## Kartvizit",
    `Online kartvizit tasarımı ve baskısı. Ölçü ${CARD_PRODUCT.widthMm} × ${CARD_PRODUCT.heightMm} mm. Kâğıtlar: ${CARD_PAPERS.map(paper => paper.name).join(", ")}. Kaplamalar: ${CARD_FINISHES.map(finish => finish.name).join(", ")}. Tasarım ekranı: ${absoluteUrl("/kartvizit/tasarla")}`,
    "",
    "## Sayfalar",
    `- [Katalog](${absoluteUrl("/katalog")})`,
    `- [Online tasarım editörü](${absoluteUrl("/tasarim-editoru")})`,
    `- [Blog](${absoluteUrl("/blog")})`,
    `- [İletişim](${absoluteUrl("/iletisim")})`,
    "",
    "## Sık sorulan sorular",
    ...faqs.flatMap(([question, answer]) => [`### ${question}`, answer, ""]),
    ...(posts.length ? ["## Rehber yazıları", ...posts.map(post => `- [${post.title}](${absoluteUrl(`/blog/${post.slug}`)}): ${post.excerpt}`), ""] : []),
  ].join("\n");
}
