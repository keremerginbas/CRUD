import { Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import { Button } from "@/components/ui/button";
import { Home, LayoutGrid, SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <div className="industrial-card mx-auto max-w-xl rounded-3xl p-10 text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <SearchX className="h-8 w-8" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold uppercase tracking-[0.3em] text-primary">404</p>
          <h1 className="display-font mt-2 text-3xl font-bold md:text-4xl">Sayfa bulunamadı</h1>
          <p className="mt-4 text-muted-foreground">
            Aradığınız sayfa taşınmış veya kaldırılmış olabilir. Ana sayfaya dönebilir ya da ürünlerimize göz
            atabilirsiniz.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild>
              <Link href="/">
                <Home className="h-4 w-4" aria-hidden="true" /> Ana Sayfa
              </Link>
            </Button>
            <Button asChild variant="outline" className="bg-card/60">
              <Link href="/katalog">
                <LayoutGrid className="h-4 w-4" aria-hidden="true" /> Ürünleri İncele
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
