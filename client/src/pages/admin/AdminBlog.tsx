import { Link } from "wouter";
import { toast } from "sonner";
import { ExternalLink, Eye, EyeOff, Loader2, Sparkles, Trash2 } from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

function BlogContent() {
  const utils = trpc.useUtils();
  const { data: posts, isLoading, error } = trpc.blog.adminList.useQuery();
  const { data: auto } = trpc.blog.autoStatus.useQuery();
  const refresh = () => Promise.all([utils.blog.adminList.invalidate(), utils.blog.list.invalidate()]);

  const generate = trpc.blog.generateNow.useMutation({
    onSuccess: async (result) => {
      toast.success("Yeni yazı yayınlandı", { description: result.title });
      await refresh();
    },
    onError: (err) => toast.error("Yazı üretilemedi", { description: err.message }),
  });
  const update = trpc.blog.update.useMutation({
    onSuccess: refresh,
    onError: (err) => toast.error("Yazı güncellenemedi", { description: err.message }),
  });
  const remove = trpc.blog.delete.useMutation({
    onSuccess: async () => {
      toast.success("Yazı silindi");
      await refresh();
    },
    onError: (err) => toast.error("Yazı silinemedi", { description: err.message }),
  });

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Yazılar yüklenemedi: {error.message}
      </p>
    );
  }

  const all = posts ?? [];
  const intervalText = auto ? auto.intervalDays.toLocaleString("tr-TR") : "";

  return (
    <div className="space-y-6">
      <section className="industrial-card rounded-2xl p-5" aria-labelledby="otomatik-blog">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 id="otomatik-blog" className="flex items-center gap-2 text-base font-bold">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" /> Otomatik blog
              {auto && (
                <Badge variant="outline" className={auto.enabled ? "border-primary/40 text-primary" : "text-muted-foreground"}>
                  {auto.enabled ? "Açık" : "Kapalı"}
                </Badge>
              )}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {auto?.enabled
                ? `Yapay zeka yaklaşık ${intervalText} günde bir konu seçer, yazıyı yazar${auto.withImage ? ", kapak görselini üretir" : ""} ve yayınlar. Her yeni yazıda size e-posta gelir; beğenmediğiniz yazıyı aşağıdan yayından kaldırabilir veya silebilirsiniz.`
                : "Otomatik yazı üretimi kapalı. Açmak için sunucuda OPENAI_API_KEY tanımlı olmalı ve BLOG_AUTO_ENABLED değeri 0 olmamalı."}
            </p>
          </div>
          <Button onClick={() => generate.mutate()} disabled={generate.isPending || !auto?.canGenerate}>
            {generate.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
            {generate.isPending ? "Yazı hazırlanıyor (1-2 dk)…" : "Şimdi yazı üret"}
          </Button>
        </div>
      </section>

      {isLoading ? (
        <div className="space-y-2" role="status" aria-label="Yazılar yükleniyor">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-20 animate-pulse rounded-xl bg-card" />
          ))}
        </div>
      ) : all.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Henüz yazı yok.</p>
      ) : (
        <ul className="space-y-2">
          {all.map((post) => (
            <li key={post.id} className="industrial-card flex flex-wrap items-center gap-4 rounded-xl p-4">
              {post.imageUrl?.startsWith("/uploads/") && (
                <img src={post.imageUrl} alt="" loading="lazy" className="h-16 w-28 shrink-0 rounded-lg border border-border object-cover" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-semibold">{post.title}</h3>
                  <Badge variant="outline" className={post.isPublished ? "border-primary/40 text-primary" : "text-muted-foreground"}>
                    {post.isPublished ? "Yayında" : "Yayında değil"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {post.date}
                  {post.category ? ` · ${post.category}` : ""}
                  {post.readTime ? ` · ${post.readTime}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {post.isPublished && (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/blog/${post.slug}`}>
                      <ExternalLink aria-hidden="true" /> Görüntüle
                    </Link>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={update.isPending}
                  onClick={() => update.mutate({ id: post.id, isPublished: !post.isPublished })}
                >
                  {post.isPublished ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  {post.isPublished ? "Yayından kaldır" : "Yayınla"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive"
                  disabled={remove.isPending}
                  aria-label={`${post.title} yazısını sil`}
                  onClick={() => {
                    if (window.confirm(`"${post.title}" yazısı kalıcı olarak silinsin mi?`)) remove.mutate({ id: post.id });
                  }}
                >
                  <Trash2 aria-hidden="true" /> Sil
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminBlog() {
  return (
    <DashboardLayout title="Blog">
      <BlogContent />
    </DashboardLayout>
  );
}
