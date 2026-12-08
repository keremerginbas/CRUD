import { useParams, Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import NotFound from "@/pages/NotFound";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { getProductBySlug, products } from "@shared/catalog";
import { company } from "@shared/site";
import { ArrowRight, CheckCircle, ChevronRight, Layers, MapPin, Palette, Ruler } from "lucide-react";

export default function ProductDetail() {
  const params = useParams<{ slug: string }>();
  const product = getProductBySlug(params.slug ?? "");

  if (!product) return <NotFound />;

  const related = products.filter((item) => item.slug !== product.slug).slice(0, 3);
  const whatsappText = encodeURIComponent(`Merhaba, ${product.name} için teklif almak istiyorum.`);

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <nav aria-label="Sayfa yolu" className="mb-8">
          <ol className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <li>
              <Link href="/" className="hover:text-primary">
                Ana Sayfa
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="h-4 w-4" />
            </li>
            <li>
              <Link href="/katalog" className="hover:text-primary">
                Katalog
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="h-4 w-4" />
            </li>
            <li aria-current="page" className="text-foreground">
              {product.name}
            </li>
          </ol>
        </nav>

        <div className="grid gap-12 lg:grid-cols-[.95fr_1.05fr]">
          <div>
            <div className="preview-stage relative overflow-hidden rounded-[2rem] border border-border/70 p-8 lg:sticky lg:top-28">
              <div
                className="cloth-wave wave-edge relative aspect-[4/2.35] rounded-3xl border-4 border-black/30"
                style={{
                  background: `linear-gradient(135deg, ${product.colors[0]}, ${product.colors[1] ?? product.colors[0]})`,
                }}
                role="img"
                aria-label={`${product.name} temsili görseli`}
              >
                <div className="absolute inset-x-10 top-6 h-2 rounded-full bg-white/20" />
                <div className="absolute inset-x-8 bottom-6 h-2 rounded-full bg-black/20" />
              </div>
            </div>
          </div>

          <div>
            <Badge className="mb-4 bg-primary/12 text-primary">{product.category}</Badge>
            <h1 className="display-font text-4xl font-bold md:text-6xl">{product.name}</h1>
            <div className="mt-5 flex items-baseline gap-3">
              <span className="text-4xl font-bold text-primary">{product.pricePerSqm.toLocaleString("tr-TR")} ₺</span>
              <span className="text-muted-foreground">/ m²</span>
            </div>
            <p className="mt-6 text-lg leading-8 text-muted-foreground">{product.description}</p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href={`/tasarim-editoru/${product.slug}`}>
                  <Palette className="h-5 w-5" aria-hidden="true" /> Ölçünü Gir ve Tasarla{" "}
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="bg-card/60">
                <a href={`https://wa.me/${company.whatsapp}?text=${whatsappText}`} target="_blank" rel="noopener noreferrer">
                  <WhatsAppIcon className="h-5 w-5" /> WhatsApp’tan Teklif Al
                </a>
              </Button>
            </div>

            <Card className="industrial-card mt-8">
              <CardContent className="px-5">
                <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
                  <Ruler className="h-4 w-4 text-primary" aria-hidden="true" /> Ölçü Aralığı
                </h2>
                <dl className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Genişlik</dt>
                    <dd className="font-semibold">
                      {product.minWidth.toLocaleString("tr-TR")} – {product.maxWidth.toLocaleString("tr-TR")} m
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Yükseklik</dt>
                    <dd className="font-semibold">
                      {product.minHeight.toLocaleString("tr-TR")} – {product.maxHeight.toLocaleString("tr-TR")} m
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs text-muted-foreground">
                  Fiyat, genişlik × yükseklik × m² fiyatı üzerinden hesaplanır. Bu aralığın dışındaki ölçüler için bize
                  ulaşın.
                </p>
              </CardContent>
            </Card>

            <section className="mt-8" aria-labelledby="ozellikler-baslik">
              <h2 id="ozellikler-baslik" className="mb-3 text-lg font-bold">
                Özellikler
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {product.features.map((feature) => (
                  <li key={feature} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <CheckCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> {feature}
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-8" aria-labelledby="malzeme-baslik">
              <h2 id="malzeme-baslik" className="mb-3 flex items-center gap-2 text-lg font-bold">
                <Layers className="h-4 w-4 text-primary" aria-hidden="true" /> Malzeme Seçenekleri
              </h2>
              <ul className="flex flex-wrap gap-2">
                {product.materials.map((material) => (
                  <li key={material}>
                    <Badge variant="outline">{material}</Badge>
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-8" aria-labelledby="kullanim-baslik">
              <h2 id="kullanim-baslik" className="mb-3 flex items-center gap-2 text-lg font-bold">
                <MapPin className="h-4 w-4 text-primary" aria-hidden="true" /> Kullanım Alanları
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {product.applications.map((item) => (
                  <li key={item} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <CheckCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> {item}
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-8" aria-labelledby="renk-baslik">
              <h2 id="renk-baslik" className="mb-3 text-lg font-bold">
                Renk Seçenekleri
              </h2>
              <ul className="flex flex-wrap gap-2" aria-label="Hazır renkler">
                {product.colors.map((color) => (
                  <li
                    key={color}
                    className="h-8 w-8 rounded-full border border-border"
                    style={{ backgroundColor: color }}
                    title={color}
                  >
                    <span className="sr-only">{color}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">Farklı renkleri tasarım editöründe seçebilirsiniz.</p>
            </section>
          </div>
        </div>

        <section className="mt-16" aria-labelledby="diger-baslik">
          <h2 id="diger-baslik" className="display-font mb-6 text-2xl font-bold">
            Diğer Branda Çeşitleri
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {related.map((item) => (
              <Link key={item.slug} href={`/katalog/${item.slug}`} className="group block rounded-2xl">
                <div className="industrial-card h-full rounded-2xl p-5 transition group-hover:border-primary/50">
                  <h3 className="display-font text-lg font-bold group-hover:text-primary">{item.name}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{item.shortDescription}</p>
                  <p className="mt-3 text-sm font-bold text-primary">{item.pricePerSqm.toLocaleString("tr-TR")} ₺ / m²</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </PageLayout>
  );
}
