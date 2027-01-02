import { useParams, Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import NotFound from "@/pages/NotFound";
import { Button } from "@/components/ui/button";
import { CalendarDays, Clock, ArrowLeft, PenTool } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { usePageSeo } from "@/hooks/usePageSeo";
import { formatBlogDate } from "@/lib/orderStatus";
import { parseBlogContent, type BlogInline } from "@shared/blogContent";

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>();

  const { data: post, isLoading, isError } = trpc.blog.bySlug.useQuery({ slug: slug || "" }, { enabled: !!slug });
  const { data: allPosts = [] } = trpc.blog.list.useQuery(undefined, { enabled: !!post });
  // Önce aynı kategoriden, sonra en yeni yazılardan üç öneri.
  const others = allPosts.filter((item) => item.slug !== slug);
  const related = [
    ...others.filter((item) => post?.category && item.category === post.category),
    ...others.filter((item) => !post?.category || item.category !== post.category),
  ].slice(0, 3);

  // Yüklenirken undefined, bulunamadıysa null, bulunduysa yazının verisi.
  const settled = !isLoading && !isError;
  usePageSeo({
    blogPost: post
      ? { slug: post.slug, title: post.title, excerpt: post.excerpt, date: post.date, author: post.author, imageUrl: post.imageUrl }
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

  const blocks = parseBlogContent(post.content);
  const cover = post.imageUrl && post.imageUrl.startsWith("/uploads/") ? post.imageUrl : null;
  const renderInlines = (inlines: BlogInline[]) =>
    inlines.map((inline, index) =>
      inline.href ? (
        <Link key={index} href={inline.href} className="font-medium text-primary underline underline-offset-4">
          {inline.text}
        </Link>
      ) : (
        <span key={index}>{inline.text}</span>
      ),
    );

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
                <time dateTime={post.date}>{formatBlogDate(post.date)}</time>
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

          {cover && (
            <img
              src={cover}
              alt={post.title}
              width={1536}
              height={864}
              className="mt-8 aspect-video w-full rounded-2xl border border-border object-cover"
            />
          )}

          {blocks.length > 0 && (
            <div className="mt-8 space-y-5 text-base leading-8 text-foreground">
              {blocks.map((block, index) => {
                if (block.type === "h2") {
                  return (
                    <h2 key={index} className="display-font pt-4 text-2xl font-bold md:text-3xl">
                      {block.text}
                    </h2>
                  );
                }
                if (block.type === "p") return <p key={index}>{renderInlines(block.inlines)}</p>;
                if (block.type === "h3") {
                  return (
                    <h3 key={index} className="pt-2 text-xl font-bold">
                      {block.text}
                    </h3>
                  );
                }
                if (block.type === "ul") {
                  return (
                    <ul key={index} className="list-disc space-y-2 pl-6 marker:text-primary">
                      {block.items.map((item, itemIndex) => (
                        <li key={itemIndex}>{renderInlines(item)}</li>
                      ))}
                    </ul>
                  );
                }
                return null;
              })}
            </div>
          )}
        </article>

        {related.length > 0 && (
          <nav aria-labelledby="diger-yazilar" className="mt-12">
            <h2 id="diger-yazilar" className="display-font text-2xl font-bold">
              Bunlar da ilginizi çekebilir
            </h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-3">
              {related.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={`/blog/${item.slug}`}
                    className="group block h-full rounded-2xl border border-border bg-card p-3 transition hover:border-primary/50"
                  >
                    {item.imageUrl?.startsWith("/uploads/") && (
                      <img
                        src={item.imageUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        width={1536}
                        height={864}
                        className="mb-3 aspect-video w-full rounded-xl object-cover"
                      />
                    )}
                    <span className="block text-sm font-bold leading-5 transition-colors group-hover:text-primary">
                      {item.title}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">{formatBlogDate(item.date)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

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
