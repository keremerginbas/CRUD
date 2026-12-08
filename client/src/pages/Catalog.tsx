import { useState } from "react";
import { Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { products, categories } from "@shared/catalog";
import { ChevronRight, Search } from "lucide-react";

const ALL = "Tümü";

export default function Catalog() {
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL);
  const [search, setSearch] = useState("");

  const term = search.trim().toLocaleLowerCase("tr-TR");
  const filtered = products.filter(
    (product) =>
      (selectedCategory === ALL || product.category === selectedCategory) &&
      (term === "" ||
        `${product.name} ${product.shortDescription} ${product.category}`.toLocaleLowerCase("tr-TR").includes(term))
  );

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <div className="mb-10 max-w-3xl">
          <Badge className="mb-3 bg-primary/12 text-primary">Branda Ürünleri</Badge>
          <h1 className="display-font text-4xl font-bold md:text-6xl">Branda Kataloğu</h1>
          <p className="mt-4 text-muted-foreground">
            PVC, şeffaf, mesh, kamyon, gölgelik ve reklam brandalarını m² fiyatlarıyla inceleyin; size uygun ürünü
            seçip ölçünüze göre online tasarlayın.
          </p>
        </div>

        <div className="industrial-card mb-8 rounded-3xl p-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <label htmlFor="katalog-arama" className="sr-only">
                Ürün ara
              </label>
              <Search
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="katalog-arama"
                type="search"
                placeholder="PVC, şeffaf, kamyon, reklam..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Kategori filtresi">
              {[ALL, ...categories].map((category) => (
                <Button
                  key={category}
                  variant={selectedCategory === category ? "default" : "outline"}
                  size="sm"
                  aria-pressed={selectedCategory === category}
                  onClick={() => setSelectedCategory(category)}
                >
                  {category}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <p className="mb-5 text-sm text-muted-foreground" aria-live="polite">
          {filtered.length} ürün listeleniyor
        </p>

        {filtered.length === 0 ? (
          <div className="industrial-card rounded-3xl p-10 text-center">
            <p className="text-muted-foreground">Aramanıza uygun ürün bulunamadı.</p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => {
                setSearch("");
                setSelectedCategory(ALL);
              }}
            >
              Filtreleri Temizle
            </Button>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((product) => (
              <Link key={product.slug} href={`/katalog/${product.slug}`} className="group block rounded-xl">
                <Card className="industrial-card h-full gap-0 overflow-hidden py-0 transition group-hover:-translate-y-1 group-hover:border-primary/50">
                  <div className="preview-stage relative h-44 overflow-hidden p-6">
                    <div
                      className="cloth-wave wave-edge relative h-full rounded-2xl"
                      style={{
                        background: `linear-gradient(135deg, ${product.colors[0]}, ${product.colors[1] ?? product.colors[0]})`,
                      }}
                    />
                    {product.isFeatured && (
                      <Badge className="absolute left-4 top-4 bg-primary text-primary-foreground">Öne Çıkan</Badge>
                    )}
                  </div>
                  <CardContent className="p-5">
                    <Badge variant="outline" className="mb-3">
                      {product.category}
                    </Badge>
                    <h2 className="display-font text-2xl font-bold">{product.name}</h2>
                    <p className="mt-2 min-h-12 text-sm leading-6 text-muted-foreground">{product.shortDescription}</p>
                    <div className="mt-5 flex items-center justify-between">
                      <div>
                        <div className="text-xs text-muted-foreground">m² fiyatı</div>
                        <div className="text-2xl font-bold text-primary">
                          {product.pricePerSqm.toLocaleString("tr-TR")} ₺
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                        İncele{" "}
                        <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </PageLayout>
  );
}
