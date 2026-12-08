import { useEffect } from "react";
import { useLocation } from "wouter";

interface UsePageSeoOptions {
  title?: string;
  description?: string;
  keywords?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogType?: string;
}

export function usePageSeo(options: UsePageSeoOptions = {}) {
  const [location] = useLocation();

  useEffect(() => {
    // Get the current origin
    const origin = window.location.origin;

    // Set title
    if (options.title) {
      document.title = `${options.title} | Brandan`;
    }

    // Set meta description
    if (options.description) {
      const metaDescription = document.querySelector('meta[name="description"]');
      if (metaDescription) {
        metaDescription.setAttribute("content", options.description);
      } else {
        const meta = document.createElement("meta");
        meta.name = "description";
        meta.content = options.description;
        document.head.appendChild(meta);
      }
    }

    // Set keywords
    if (options.keywords) {
      const metaKeywords = document.querySelector('meta[name="keywords"]');
      if (metaKeywords) {
        metaKeywords.setAttribute("content", options.keywords);
      } else {
        const meta = document.createElement("meta");
        meta.name = "keywords";
        meta.content = options.keywords;
        document.head.appendChild(meta);
      }
    }

    // Set Open Graph tags
    const setOgTag = (property: string, content: string) => {
      let meta = document.querySelector(`meta[property="${property}"]`);
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("property", property);
        document.head.appendChild(meta);
      }
      meta.setAttribute("content", content);
    };

    if (options.ogTitle) {
      setOgTag("og:title", options.ogTitle);
    }

    if (options.ogDescription) {
      setOgTag("og:description", options.ogDescription);
    }

    if (options.ogImage) {
      setOgTag("og:image", options.ogImage);
    }

    if (options.ogType) {
      setOgTag("og:type", options.ogType);
    }

    setOgTag("og:url", `${origin}${location}`);

    // Set canonical URL
    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement("link") as HTMLLinkElement;
      canonicalLink.rel = "canonical";
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = `${origin}${location}`;
  }, [location, options]);
}
