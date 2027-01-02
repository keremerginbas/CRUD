import { useState } from "react";
import { Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { CalendarDays, Clock, BookOpen, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { formatBlogDate } from "@/lib/orderStatus";

const PAGE_SIZE = 6;

export default function Blog() {
  const { data: blogPosts = [], isLoading, isError } = trpc.blog.list.useQuery();
  const [visible, setVisible] = useState(PAGE_SIZE);
  const shown = blogPosts.slice(0, visible);

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <div className="mb-10 max-w-3xl">
          <Badge className="mb-3 bg-primary/12 text-primary">Blog</Badge>
          <h1 className="display-font text-4xl font-bold md:text-6xl">
            Branda seçimi, ölçü alma ve bakım rehberleri
          </h1>
          <p className="mt-4 text-muted-foreground">
            Doğru brandayı seçmenize, ölçüyü doğru almanıza ve brandanızı uzun süre kullanmanıza yardımcı olacak
            pratik yazılar.
          </p>
        </div>

        {isLoading ? (
          <div className="grid gap-6 lg:grid-cols-3" role="status" aria-label="Blog yazıları yükleniyor">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-64 animate-pulse rounded-xl bg-card" />
            ))}
          </div>
        ) : isError ? (
          <p className="py-12 text-center text-muted-foreground" role="alert">
            Blog yazıları şu anda yüklenemedi. Lütfen daha sonra tekrar deneyin.
          </p>
        ) : blogPosts.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">Henüz yayınlanmış bir yazı yok.</p>
        ) : (
          <>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {shown.map((post, index) => (
              <Link key={post.slug} href={`/blog/${post.slug}`} className="group block h-full rounded-xl">
                <Card className="industrial-card h-full transition-all duration-300 group-hover:border-primary/50">
                  <CardContent className="flex h-full flex-col px-6">
                    {post.imageUrl?.startsWith("/uploads/") ? (
                      <img
                        src={post.imageUrl}
                        alt=""
                        loading={index === 0 ? "eager" : "lazy"}
                        fetchPriority={index === 0 ? "high" : "auto"}
                        decoding="async"
                        width={1536}
                        height={864}
                        className="mb-5 aspect-video w-full rounded-xl border border-border object-cover"
                      />
                    ) : (
                      <BookOpen className="mb-5 h-8 w-8 text-primary" aria-hidden="true" />
                    )}
                    <div className="mb-3 flex gap-3 text-xs text-muted-foreground">
                      {post.date && (
                        <span className="flex items-center gap-1">
                          <CalendarDays className="h-3 w-3" aria-hidden="true" />{" "}
                          <time dateTime={post.date}>{formatBlogDate(post.date)}</time>
                        </span>
                      )}
                      {post.readTime && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" /> {post.readTime}
                        </span>
                      )}
                    </div>
                    <h2 className="display-font text-2xl font-bold transition-colors duration-300 group-hover:text-primary">
                      {post.title}
                    </h2>
                    <p className="mt-3 flex-grow text-sm leading-6 text-muted-foreground">{post.excerpt}</p>
                    <div className="mt-6 flex items-center gap-2 font-semibold text-primary">
                      <span>Devamını Oku</span>
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
          {visible < blogPosts.length && (
            <div className="mt-10 text-center">
              <Button variant="outline" size="lg" onClick={() => setVisible((count) => count + PAGE_SIZE)}>
                Daha Fazla Yazı Göster ({blogPosts.length - visible})
              </Button>
            </div>
          )}
          </>
        )}
      </div>
    </PageLayout>
  );
}
