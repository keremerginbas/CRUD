import { useParams, Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import NotFound from "@/pages/NotFound";
import { Button } from "@/components/ui/button";
import { CalendarDays, Clock, ArrowLeft, PenTool } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { usePageSeo } from "@/hooks/usePageSeo";

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>();

  const { data: post, isLoading, isError } = trpc.blog.bySlug.useQuery({ slug: slug || "" }, { enabled: !!slug });

  // Yüklenirken undefined, bulunamadıysa null, bulunduysa yazının verisi.
  const settled = !isLoading && !isError;
  usePageSeo({
    blogPost: post
      ? { slug: post.slug, title: post.title, excerpt: post.excerpt, date: post.date, author: post.author }
      : settled
        ? null
        : undefined,
  });

  if (isLoading) {
    return (
      <PageLayout className="pb-16 pt-28">
        <div className="container max-w-3xl" role="status" aria-label="Yazı yükleniyor">
          <div className="h-10 w-3/4 animate-pulse rounded bg-card" />
          <div className="mt-6 h-64 animate-pulse rounded bg-card" />
        </div>
      </PageLayout>
    );
  }

  if (isError) {
    return (
      <PageLayout className="pb-16 pt-28">
        <div className="container max-w-3xl text-center">
          <p className="mb-4 text-muted-foreground" role="alert">
            Yazı şu anda yüklenemedi. Lütfen daha sonra tekrar deneyin.
          </p>
          <Link href="/blog" className="inline-flex items-center gap-2 text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Blog’a dön
          </Link>
        </div>
      </PageLayout>
    );
  }

  if (!post) return <NotFound />;

  const paragraphs = (post.content ?? "")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container max-w-3xl">
        <Link href="/blog" className="mb-6 inline-flex items-center gap-2 rounded text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Blog’a dön
        </Link>

        <article>
          <h1 className="display-font mb-4 text-4xl font-bold md:text-5xl">{post.title}</h1>

          <div className="mb-8 flex flex-wrap gap-4 text-sm text-muted-foreground">
            {post.date && (
              <span className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <time dateTime={post.date}>{post.date}</time>
              </span>
            )}
            {post.readTime && (
              <span className="flex items-center gap-2">
                <Clock className="h-4 w-4" aria-hidden="true" />
                {post.readTime}
              </span>
            )}
            {post.author && <span>Yazar: {post.author}</span>}
          </div>

          <p className="text-lg leading-8 text-muted-foreground">{post.excerpt}</p>

          {paragraphs.length > 0 && (
            <div className="mt-6 space-y-5 text-base leading-8 text-foreground">
              {paragraphs.map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          )}
        </article>

        <aside className="industrial-card mt-12 rounded-3xl p-6">
          <h2 className="display-font text-xl font-bold">Brandanızı şimdi tasarlayın</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Ölçünüzü girin, rengini seçin ve fiyatı anında görün.
          </p>
          <Button asChild className="mt-4">
            <Link href="/tasarim-editoru">
              <PenTool className="h-4 w-4" aria-hidden="true" /> Tasarım Editörünü Aç
            </Link>
          </Button>
        </aside>
      </div>
    </PageLayout>
  );
}
