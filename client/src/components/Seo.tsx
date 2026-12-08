import { useRoute } from "wouter";
import { usePageSeo } from "@/hooks/usePageSeo";

function StaticSeo() {
  usePageSeo();
  return null;
}

/**
 * Tüm sayfaların başlık/açıklama/kanonik/JSON-LD etiketlerini tek yerden yönetir.
 * Blog yazısı sayfası verisi veritabanından geldiği için kendi çağrısını yapar.
 */
export default function Seo() {
  const [isBlogPost] = useRoute("/blog/:slug");
  return isBlogPost ? null : <StaticSeo />;
}
