import { CARD_FAQS } from "./cards";
import { getProductBySlug, products, type BrandaProduct } from "./catalog";
import { company, faqs, SITE_URL } from "./site";

export type PageMeta = {
  /** Tam <title> metni (marka eki dahil). */
  title: string;
  description: string;
  /** Kanonik yol, ör. "/katalog/pvc-branda". */
  path: string;
  /** Arama motoruna kapalı sayfalar için "noindex, nofollow". */
  robots: "index, follow" | "noindex, nofollow";
  ogType: "website" | "article" | "product";
  /** Sayfada bulunacak JSON-LD nesneleri. */
  jsonLd: Record<string, unknown>[];
  /** Sunucunun döndüreceği HTTP durum kodu. */
  status: 200 | 404;
  /** Paylaşım görselinin yolu; verilmezse sitenin genel görseli kullanılır. */
  image?: string;
};

export type BlogPostMeta = {
  slug: string;
  title: string;
  excerpt: string;
  date?: string | null;
  author?: string | null;
  /** Yazının kapak görseli (ör. "/uploads/blog/…"). */
  imageUrl?: string | null;
};

export const OG_IMAGE_PATH = "/og-image.png";
const BRAND = company.name;

function withBrand(title: string) {
  return `${title} | ${BRAND}`;
}

export function absoluteUrl(path: string) {
  return `${SITE_URL}${path === "/" ? "/" : path}`;
}

export const organizationJsonLd: Record<string, unknown> = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  "@id": `${SITE_URL}/#organization`,
  name: company.name,
  legalName: company.legalName,
  url: SITE_URL,
  image: absoluteUrl(OG_IMAGE_PATH),
  telephone: company.phoneE164,
  email: company.email,
  address: { "@type": "PostalAddress", addressLocality: company.city, addressCountry: company.country },
  areaServed: "TR",
  openingHours: "Mo-Sa 09:00-18:00",
  priceRange: "₺₺",
  description:
    "Özel ölçü PVC branda, şeffaf branda, kamyon brandası, mesh branda, gölgelik ve reklam brandası tasarım, üretim ve online sipariş.",
};

function breadcrumb(items: Array<[name: string, path: string]>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, path], index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: absoluteUrl(path),
    })),
  };
}

export function productJsonLd(product: BrandaProduct): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    category: product.category,
    brand: { "@type": "Brand", name: BRAND },
    url: absoluteUrl(`/katalog/${product.slug}`),
    image: absoluteUrl(OG_IMAGE_PATH),
    offers: {
      "@type": "Offer",
      priceCurrency: "TRY",
      price: product.pricePerSqm,
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: product.pricePerSqm,
        priceCurrency: "TRY",
        unitCode: "MTK",
        unitText: "m²",
      },
      availability: "https://schema.org/InStock",
      url: absoluteUrl(`/katalog/${product.slug}`),
      seller: { "@id": `${SITE_URL}/#organization` },
    },
  };
}

type StaticPage = Pick<PageMeta, "title" | "description"> & Partial<Pick<PageMeta, "robots">> & { crumb?: string };

const NOINDEX = "noindex, nofollow" as const;

const staticPages: Record<string, StaticPage> = {
  "/": {
    title: "Brandan | Özel Ölçü Branda Tasarım, Üretim ve Online Sipariş",
    description:
      "PVC branda, şeffaf branda, kamyon brandası, mesh branda ve reklam brandası için özel ölçü tasarım, m² fiyatı ve online sipariş. Brandanızı 3D editörde tasarlayın.",
  },
  "/katalog": {
    title: withBrand("Branda Kataloğu: PVC, Şeffaf, Kamyon, Mesh ve Reklam Brandası"),
    description:
      "PVC, şeffaf, mesh, kamyon, gölgelik ve reklam brandası çeşitlerini m² fiyatlarıyla inceleyin, ölçünüze göre online tasarlayıp sipariş verin.",
    crumb: "Katalog",
  },
  "/tasarim-editoru": {
    title: withBrand("Online Branda Tasarım Editörü: 3D Ön İzleme ve Anında Fiyat"),
    description:
      "Branda ölçüsünü, rengini, malzemesini, yazı ve logonuzu seçin; 3D ön izlemede görün, fiyatı anında öğrenin ve sipariş verin.",
    crumb: "Tasarım Editörü",
  },
  "/kartvizit": {
    title: withBrand("Kartvizit Tasarla ve Bastır: Online Kartvizit Editörü"),
    description:
      "Kartvizitinizi online tasarlayın: hazır şablonlar, 3D ön izleme, karekodlu arka yüz ve yapay zeka asistanı. Kuşe, bristol, kraft, tuale ve kadife kâğıt seçenekleri.",
    crumb: "Kartvizit",
  },
  "/kartvizit/tasarla": {
    title: withBrand("Kartvizit Tasarım Ekranı: 3D Ön İzleme"),
    description: "Bilgilerinizi yazın, şablon ve renk seçin, kartvizitinizi 3D olarak çevirip inceleyin.",
    crumb: "Kartvizit Tasarla",
  },
  "/blog": {
    title: withBrand("Blog: Branda Seçimi, Ölçü Alma ve Bakım Rehberleri"),
    description: "Branda ölçüsü alma, malzeme seçimi, bakım ve online sipariş hakkında pratik rehberler.",
    crumb: "Blog",
  },
  "/iletisim": {
    title: withBrand("İletişim: Branda Teklifi ve Danışmanlık"),
    description: `Özel ölçü branda teklifi için Brandan ile iletişime geçin. Telefon ve WhatsApp: ${company.phone}.`,
    crumb: "İletişim",
  },
  "/hakkimizda": {
    title: withBrand("Hakkımızda"),
    description: "Brandan; özel ölçü branda tasarımı, üretimi ve online siparişi tek yerde sunar.",
    crumb: "Hakkımızda",
  },
  "/gecmis-calismalar": {
    title: withBrand("Geçmiş Çalışmalarımız"),
    description: "Kafe, depo, araç üstü ve reklam brandası uygulamalarından örnek çalışmalar.",
    crumb: "Geçmiş Çalışmalar",
  },
  "/kvkk": {
    title: withBrand("KVKK Aydınlatma Metni"),
    description: "Brandan kişisel verilerin korunması (KVKK) aydınlatma metni.",
    crumb: "KVKK",
  },
  "/gizlilik": {
    title: withBrand("Gizlilik Politikası"),
    description: "Brandan gizlilik politikası ve çerez kullanımı.",
    crumb: "Gizlilik",
  },
  "/sepet": { title: withBrand("Sepetim"), description: "Sepetinizdeki branda tasarımları.", robots: NOINDEX },
  "/odeme": { title: withBrand("Ödeme"), description: "Güvenli ödeme adımı.", robots: NOINDEX },
  "/odeme-basarili": { title: withBrand("Ödeme Başarılı"), description: "Siparişiniz alındı.", robots: NOINDEX },
  "/odeme-basarisiz": { title: withBrand("Ödeme Tamamlanamadı"), description: "Ödeme tamamlanamadı.", robots: NOINDEX },
  "/siparislerim": {
    title: withBrand("Sipariş Sorgula"),
    description: "Sipariş numaranızla siparişinizin durumunu sorgulayın.",
    robots: NOINDEX,
  },
};

/** Site haritasında yer alacak sabit sayfalar. */
export const indexableStaticPaths = Object.entries(staticPages)
  .filter(([, page]) => page.robots !== NOINDEX)
  .map(([path]) => path);

export function normalizePath(rawPath: string): string {
  const path = rawPath.split(/[?#]/)[0] || "/";
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

function notFoundMeta(path: string): PageMeta {
  return {
    title: withBrand("Sayfa Bulunamadı"),
    description: "Aradığınız sayfa bulunamadı.",
    path,
    robots: NOINDEX,
    ogType: "website",
    jsonLd: [],
    status: 404,
  };
}

/**
 * Bir yolun başlık, açıklama, kanonik adres ve yapısal verisini üretir.
 * Sunucu HTML'e gömer, istemci sayfa geçişlerinde aynı değerleri uygular.
 * Blog yazıları veritabanında olduğu için çağıran taraf `blogPost` verir;
 * `blogPost: null` yazının bulunmadığını, `undefined` henüz bilinmediğini belirtir.
 */
export function getPageMeta(rawPath: string, extra: { blogPost?: BlogPostMeta | null } = {}): PageMeta {
  const path = normalizePath(rawPath);

  const page = staticPages[path];
  if (page) {
    const jsonLd: Record<string, unknown>[] = [];
    if (path === "/") {
      jsonLd.push(organizationJsonLd, {
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: BRAND,
        url: SITE_URL,
        inLanguage: "tr-TR",
      }, {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs.map(([question, answer]) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      });
    } else if (page.crumb && page.robots !== NOINDEX) {
      jsonLd.push(breadcrumb([["Ana Sayfa", "/"], [page.crumb, path]]));
      if (path === "/katalog") {
        jsonLd.push({
          "@context": "https://schema.org",
          "@type": "ItemList",
          itemListElement: products.map((product, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: product.name,
            url: absoluteUrl(`/katalog/${product.slug}`),
          })),
        });
      }
      if (path === "/iletisim" || path === "/hakkimizda") jsonLd.push(organizationJsonLd);
      if (path === "/kartvizit") {
        jsonLd.push({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: CARD_FAQS.map(([question, answer]) => ({
            "@type": "Question",
            name: question,
            acceptedAnswer: { "@type": "Answer", text: answer },
          })),
        });
      }
    }
    return {
      title: page.title,
      description: page.description,
      path,
      robots: page.robots ?? "index, follow",
      ogType: "website",
      jsonLd,
      status: 200,
    };
  }

  const productMatch = path.match(/^\/katalog\/([^/]+)$/);
  if (productMatch) {
    const product = getProductBySlug(productMatch[1]);
    if (!product) return notFoundMeta(path);
    return {
      title: withBrand(`${product.name}: Özel Ölçü, ${product.pricePerSqm} ₺/m²`),
      description: `${product.shortDescription} ${product.minWidth}-${product.maxWidth} m genişlik, ${product.minHeight}-${product.maxHeight} m yükseklik arasında özel ölçü üretim; m² fiyatı ${product.pricePerSqm} ₺.`,
      path,
      robots: "index, follow",
      ogType: "product",
      jsonLd: [
        productJsonLd(product),
        breadcrumb([["Ana Sayfa", "/"], ["Katalog", "/katalog"], [product.name, path]]),
      ],
      status: 200,
    };
  }

  const designerMatch = path.match(/^\/tasarim-editoru\/([^/]+)$/);
  if (designerMatch) {
    const product = getProductBySlug(designerMatch[1]);
    if (!product) return notFoundMeta(path);
    const base = staticPages["/tasarim-editoru"];
    return {
      title: withBrand(`${product.name} Tasarla: Online Branda Editörü`),
      description: base.description,
      // Ürüne özel editör adresleri aynı sayfanın varyasyonu; kanonik adres ana editördür.
      path: "/tasarim-editoru",
      robots: "index, follow",
      ogType: "website",
      jsonLd: [],
      status: 200,
    };
  }

  const blogMatch = path.match(/^\/blog\/([^/]+)$/);
  if (blogMatch) {
    const post = extra.blogPost;
    if (post === null) return notFoundMeta(path);
    if (!post) {
      return { ...notFoundMeta(path), title: withBrand("Blog"), status: 200, robots: "index, follow" };
    }
    // Yalnızca sitenin kendi yüklediği görseller paylaşım görseli olur.
    const cover = post.imageUrl && /^\/uploads\/[A-Za-z0-9\-_/.]+$/.test(post.imageUrl) ? post.imageUrl : undefined;
    return {
      title: withBrand(post.title),
      description: post.excerpt,
      path,
      robots: "index, follow",
      ogType: "article",
      image: cover,
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.title,
          description: post.excerpt,
          ...(post.date ? { datePublished: post.date, dateModified: post.date } : {}),
          author: { "@type": "Organization", name: post.author || BRAND },
          publisher: { "@id": `${SITE_URL}/#organization` },
          mainEntityOfPage: absoluteUrl(path),
          image: absoluteUrl(cover ?? OG_IMAGE_PATH),
        },
        breadcrumb([["Ana Sayfa", "/"], ["Blog", "/blog"], [post.title, path]]),
      ],
      status: 200,
    };
  }

  if (/^\/siparis\/[^/]+$/.test(path)) {
    return { ...notFoundMeta(path), title: withBrand("Sipariş Durumu"), description: "Sipariş durumu.", status: 200 };
  }

  if (path === "/yonetim" || path.startsWith("/yonetim/")) {
    return { ...notFoundMeta(path), title: withBrand("Yönetim"), description: "Yönetim paneli.", status: 200 };
  }

  return notFoundMeta(path);
}
