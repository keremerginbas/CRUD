import { useParams, Link } from "wouter";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, Clock, ArrowLeft } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { usePageSeo } from "@/hooks/usePageSeo";

export default function BlogPost() {
  // URL'den (örneğin /blog/branda-bakimi) slug kısmını alıyoruz
  const { slug } = useParams<{ slug: string }>();

  // Backend'e gidip "bana sadece bu slug'a ait yazıyı getir" diyoruz
  const { data: post, isLoading } = trpc.blog.bySlug.useQuery(
    { slug: slug || "" },
    { enabled: !!slug } // Slug boş değilse çalıştır
  );

  usePageSeo({
    title: post ? `${post.title} - Brandan` : "Blog Yazısı Yükleniyor...",
    description: post?.excerpt || "",
    // ... diğer SEO ayarları
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <main className="pt-28 pb-16">
          <div className="container">
            <p className="text-muted-foreground">Blog yazısı yükleniyor...</p>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!post) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <main className="pt-28 pb-16">
          <div className="container text-center">
            <p className="text-muted-foreground mb-4">Blog yazısı bulunamadı.</p>
            <Link href="/blog" className="text-primary hover:underline">
              ← Blog'a dön
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container max-w-3xl">
          {/* Geri Dön Butonu */}
          <Link href="/blog" className="inline-flex items-center gap-2 text-primary hover:underline mb-6">
            <ArrowLeft className="h-4 w-4" />
            Blog'a Dön
          </Link>

          {/* Başlık ve Meta Bilgiler */}
          <article>
            <h1 className="display-font text-4xl md:text-5xl font-bold mb-4">{post.title}</h1>
            
            <div className="flex flex-wrap gap-4 text-sm text-muted-foreground mb-8">
              {post.date && (
                <span className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4" />
                  {post.date}
                </span>
              )}
              {post.readTime && (
                <span className="flex items-center gap-2">
                  <Clock className="h-4 w-4" />
                  {post.readTime}
                </span>
              )}
              {post.author && <span>Yazar: {post.author}</span>}
            </div>

            {/* Etiketler */}
            {post.tags && Array.isArray(post.tags) && post.tags.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-8">
                {post.tags.map((tag: string) => (
                  <Badge key={tag} variant="outline">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}

            {/* İçerik */}
            <div className="prose prose-invert max-w-none mb-8">
              <p className="text-muted-foreground">{post.excerpt}</p>
              {post.content && (
                <div className="mt-6 text-foreground whitespace-pre-wrap">
                  {post.content}
                </div>
              )}
            </div>
          </article>

          {/* Geri Dön Butonu (Alt) */}
          <Link href="/blog" className="inline-flex items-center gap-2 text-primary hover:underline mt-8">
            <ArrowLeft className="h-4 w-4" />
            Blog'a Dön
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
