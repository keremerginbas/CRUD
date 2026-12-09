import { useEffect } from "react";
import { useLocation } from "wouter";
import { SITE_URL } from "@shared/site";
import { OG_IMAGE_PATH, absoluteUrl, getPageMeta, type BlogPostMeta } from "@shared/seo";

type UsePageSeoOptions = {
  /**
   * Blog yazısı sayfaları için: yazı yüklendiyse verisi, bulunamadıysa `null`,
   * sorgu sürüyorsa `undefined`.
   */
  blogPost?: BlogPostMeta | null;
};

function setMeta(attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

function setCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.appendChild(link);
  }
  link.href = href;
}

/**
 * Başlık, açıklama, kanonik adres, Open Graph ve JSON-LD değerlerini
 * @shared/seo içindeki getPageMeta'dan üretir. Sunucu aynı fonksiyonla aynı
 * etiketleri HTML'e gömdüğü için istemci yalnızca sayfa geçişlerinde günceller.
 */
export function usePageSeo(options: UsePageSeoOptions = {}) {
  const [location] = useLocation();
  const { blogPost } = options;

  // Efekt her render'da yeniden çalışmasın diye yalnızca ilkel değerlere bağlanır.
  const hasBlogPost = blogPost !== undefined;
  const postMissing = blogPost === null;
  const postSlug = blogPost?.slug ?? "";
  const postTitle = blogPost?.title ?? "";
  const postExcerpt = blogPost?.excerpt ?? "";
  const postDate = blogPost?.date ?? "";
  const postAuthor = blogPost?.author ?? "";

  useEffect(() => {
    const extra = !hasBlogPost
      ? {}
      : postMissing
        ? { blogPost: null }
        : {
            blogPost: {
              slug: postSlug,
              title: postTitle,
              excerpt: postExcerpt,
              date: postDate || null,
              author: postAuthor || null,
            },
          };

    const meta = getPageMeta(location, extra);
    const url = `${SITE_URL}${meta.path === "/" ? "/" : meta.path}`;
    const image = absoluteUrl(meta.image ?? OG_IMAGE_PATH);

    document.title = meta.title;
    setMeta("name", "description", meta.description);
    setMeta("name", "robots", meta.robots);
    setCanonical(url);

    setMeta("property", "og:title", meta.title);
    setMeta("property", "og:description", meta.description);
    setMeta("property", "og:url", url);
    setMeta("property", "og:type", meta.ogType);
    setMeta("property", "og:image", image);

    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", meta.title);
    setMeta("name", "twitter:description", meta.description);
    setMeta("name", "twitter:image", image);

    document.head
      .querySelectorAll('script[type="application/ld+json"][data-seo]')
      .forEach((script) => script.remove());

    for (const entry of meta.jsonLd) {
      const script = document.createElement("script");
      script.type = "application/ld+json";
      script.setAttribute("data-seo", "");
      script.textContent = JSON.stringify(entry);
      document.head.appendChild(script);
    }
  }, [location, hasBlogPost, postMissing, postSlug, postTitle, postExcerpt, postDate, postAuthor]);
}
