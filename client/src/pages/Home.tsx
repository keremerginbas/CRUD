import { formatBlogDate } from "@/lib/orderStatus";
import { Link } from "wouter";
import { useMemo, useState } from "react";
import DescribeBox from "@/components/DescribeBox";
import PageLayout from "@/components/PageLayout";
import VhsBackdrop from "@/components/VhsBackdrop";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { company, faqs } from "@shared/site";
import { products, calculateUnitPrice } from "@shared/catalog";
import { trpc } from "@/lib/trpc";
import {
  ArrowRight,
  CheckCircle2,
  Factory,
  PenTool,
  Ruler,
  ShieldCheck,
  Truck,
  Waves,
  CreditCard,
  MapPin,
  Sparkles,
  ClipboardCheck,
  Headphones,
  PhoneCall,
  Calculator,
  Store,
  Warehouse,
  Building2,
  Umbrella,
  HelpCircle,
  Timer,
  BadgeCheck,
  Paintbrush,
  Box,
  Type,
  CalendarDays,
} from "lucide-react";

const heroBenefits = [
  "Özel ölçü üretim",
  "3D canlı ön izleme",
  "Anında m² fiyatı",
  "Yazı ve logo ekleme",
  "PayTR ile güvenli ödeme",
  "WhatsApp ile hızlı teklif",
];

const orderSteps = [
  [Ruler, "Ölçünüzü girin", "Genişlik, yükseklik, renk ve malzemeyi belirleyin."],
  [PenTool, "Online tasarlayın", "Yazı, logo ve renkleri editörde canlı olarak görün."],
  [ClipboardCheck, "Kontrol edin", "Ürün, ölçü, adet ve fiyatı siparişten önce gözden geçirin."],
  [CreditCard, "Siparişi tamamlayın", "Teslimat bilgilerinizi girip ödeme adımına geçin."],
  [PhoneCall, "Detayları netleştirelim", "Gerekirse ölçü, renk ve baskı detaylarını teyit etmek için sizi ararız."],
  [Factory, "Üretim", "Brandanız ölçünüze göre; kaynak, kuşgözü ve kenar detaylarıyla hazırlanır."],
  [Truck, "Teslimat", "Hazırlanan siparişiniz kargo ile adresinize gönderilir."],
  [Headphones, "Destek", "Sorularınız için telefon ve WhatsApp üzerinden bize ulaşabilirsiniz."],
] as const;

const usageAreas = [
  [Store, "Kafe ve restoran brandası", "Dış alan kapatma, tente önü ve şeffaf koruma çözümleri."],
  [Truck, "Kamyon ve araç brandası", "Taşıma güvenliği için dayanıklı, ölçüye özel branda üretimi."],
  [Building2, "Reklam ve cephe brandası", "Marka görünürlüğü için baskılı ve dikkat çekici yüzeyler."],
  [Warehouse, "Depo ve sanayi brandası", "Ağır hizmet PVC seçenekleriyle endüstriyel kullanım."],
  [Umbrella, "Gölgelik ve file sistemleri", "Bahçe, saha ve açık alanlarda güneşten koruma."],
  [Sparkles, "Etkinlik ve fuar kullanımı", "Geçici alanlar için hızlı kurulabilir görsel çözümler."],
] as const;

const editorFeatures = [
  [Paintbrush, "Renk ve malzeme seçimi", "Branda rengini ve malzemesini seçin, sonucu ekranda anında görün."],
  [Box, "3D ön izleme", "Brandanızı her açıdan çevirerek ölçü ve oranları kontrol edin."],
  [Type, "Yazı ve logo ekleme", "Kendi yazınızı ve logonuzu ekleyin, konumunu ve boyutunu ayarlayın."],
  [Calculator, "Anında fiyat", "Ölçü ve adet değiştikçe fiyat otomatik olarak güncellenir."],
] as const;

const trustCards = [
  [BadgeCheck, "Ölçüye özel üretim", "Standart ölçülere bağlı kalmadan, ihtiyacınız olan ölçüde branda hazırlanır."],
  [Timer, "Hızlı teklif", "Telefon, WhatsApp veya iletişim formu ile kısa sürede teklif isteyebilirsiniz."],
  [ShieldCheck, "Şeffaf sipariş", "Ürün, ölçü, alan ve fiyatı siparişi vermeden önce net olarak görürsünüz."],
] as const;

const trustMetrics = [
  [String(products.length), "Branda çeşidi"],
  ["3D", "Canlı ön izleme"],
  ["PayTR", "Güvenli ödeme"],
  ["Türkiye", "Geneli teslimat"],
] as const;

function parseSize(value: string) {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function BlogSection() {
  const { data: posts } = trpc.blog.list.useQuery();
  const latest = (posts ?? []).slice(0, 3);

  if (latest.length === 0) return null;

  return (
    <section className="py-18" aria-labelledby="blog-baslik">
      <div className="container grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
        <div>
          <Badge className="mb-3 bg-primary/12 text-primary">Blog</Badge>
          <h2 id="blog-baslik" className="display-font text-4xl font-bold">
            Branda rehberleri
          </h2>
          <p className="mt-4 text-muted-foreground">
            Ölçü alma, malzeme seçimi ve bakım hakkında hazırladığımız yazılar doğru brandayı seçmenize yardımcı olur.
          </p>
          <Button asChild className="mt-6">
            <Link href="/blog">
              Tüm Yazılar <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <div className="grid gap-4">
          {latest.map((post) => (
            <Link key={post.slug} href={`/blog/${post.slug}`} className="group block rounded-xl">
              <Card className="industrial-card transition group-hover:-translate-y-1 group-hover:border-primary/50">
                <CardContent className="p-5">
                  <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {post.date && (
                      <span className="flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" aria-hidden="true" /> {formatBlogDate(post.date)}
                      </span>
                    )}
                    {post.readTime && <span>{post.readTime} okuma</span>}
                  </div>
                  <h3 className="font-bold transition-colors group-hover:text-primary">{post.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{post.excerpt}</p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const featured = products.filter((product) => product.isFeatured);
  const [calcWidth, setCalcWidth] = useState("3");
  const [calcHeight, setCalcHeight] = useState("2");
  const [calcProductSlug, setCalcProductSlug] = useState(featured[0]?.slug ?? products[0]?.slug ?? "");

  const selectedCalcProduct = products.find((product) => product.slug === calcProductSlug) ?? products[0];
  const { calcArea, estimatedPrice } = useMemo(() => {
    const width = parseSize(calcWidth);
    const height = parseSize(calcHeight);
    return {
      calcArea: Number((width * height).toFixed(2)),
      estimatedPrice: selectedCalcProduct ? calculateUnitPrice(selectedCalcProduct, width, height) : 0,
    };
  }, [calcWidth, calcHeight, selectedCalcProduct]);

  const whatsappUrl = `https://wa.me/${company.whatsapp}`;

  return (
    <PageLayout>
      <section className="grain-bg relative overflow-hidden pb-20 pt-32 lg:pb-28 lg:pt-40">
        <div className="hero-grid absolute inset-x-0 bottom-0 h-80" aria-hidden="true" />
        <VhsBackdrop />
        <div className="absolute left-[-8rem] top-24 h-72 w-72 rounded-full bg-primary/20 blur-3xl" aria-hidden="true" />
        <div className="absolute right-[-6rem] top-36 h-80 w-80 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />

        <div className="container relative grid items-center gap-12 lg:grid-cols-[1.05fr_.95fr]">
          <div className="animate-in fade-in slide-in-from-bottom-6 duration-500">
            <Badge className="mb-5 border-primary/30 bg-primary/12 text-primary">
              {company.domain} | Online branda tasarım ve sipariş
            </Badge>

            <h1 className="vhs-title display-font max-w-4xl text-5xl font-bold tracking-tight md:text-7xl">
              Ölçünüze özel brandanızı tasarlayın, güvenle sipariş verin.
            </h1>

            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              PVC branda, şeffaf branda, kamyon brandası, mesh, gölgelik ve reklam brandası için ölçünüzü girin,
              rengini seçin, yazınızı ekleyin; fiyatı anında görün ve birkaç adımda sipariş verin.
            </p>

            <DescribeBox />

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href="/tasarim-editoru">
                  <PenTool className="h-5 w-5" aria-hidden="true" />
                  Hemen Tasarla
                </Link>
              </Button>

              <Button asChild size="lg" variant="outline" className="bg-card/60">
                <Link href="/katalog">
                  Ürünleri İncele
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {heroBenefits.map((item) => (
                <li key={item} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative animate-in fade-in zoom-in-95 duration-500">
            <div className="absolute -inset-8 rounded-[3rem] bg-primary/20 blur-3xl" aria-hidden="true" />

            <Link
              href="/tasarim-editoru"
              aria-label="Tasarım editörünü aç"
              className="group relative block rounded-[2rem]"
            >
              <div className="industrial-card relative overflow-hidden rounded-[2rem] p-6 transition-all duration-300 group-hover:-translate-y-1 group-hover:border-primary/60">
                <div className="mb-6 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.3em] text-primary">Canlı Ön İzleme</p>
                    <p className="display-font mt-2 text-2xl font-bold">Tıklayın ve hemen tasarlayın</p>
                  </div>
                  <Waves className="h-8 w-8 text-primary transition-transform duration-300 group-hover:scale-110" aria-hidden="true" />
                </div>

                <div className="preview-stage relative mx-auto aspect-[4/2.25] max-w-lg rounded-3xl p-8 shadow-inner">
                  <div className="cloth-wave wave-edge relative h-full rounded-2xl border-4 border-black/30 bg-gradient-to-br from-orange-500 via-red-600 to-red-800 shadow-2xl transition-transform duration-300 group-hover:scale-[1.015]">
                    <div className="absolute inset-x-8 top-5 h-2 rounded-full bg-white/20" />
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-white drop-shadow">
                      <div className="display-font text-3xl font-bold uppercase">{company.name}</div>
                      <div className="text-sm uppercase tracking-widest">{company.domain}</div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-3 text-xs text-muted-foreground">
                  <div className="rounded-2xl border border-border/70 bg-background/45 p-3 transition group-hover:border-primary/35">
                    <Sparkles className="mb-2 h-4 w-4 text-primary" aria-hidden="true" />
                    Renk seçimi
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/45 p-3 transition group-hover:border-primary/35">
                    <Ruler className="mb-2 h-4 w-4 text-primary" aria-hidden="true" />
                    Ölçü hesabı
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/45 p-3 transition group-hover:border-primary/35">
                    <Calculator className="mb-2 h-4 w-4 text-primary" aria-hidden="true" />
                    Anında fiyat
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between rounded-2xl border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
                  <span className="font-semibold">Online tasarım editörünü açın</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </div>
              </div>
            </Link>
          </div>
        </div>
      </section>

      <section className="border-y border-border/70 bg-card/25 py-8" aria-label="Öne çıkan özellikler">
        <ul className="container grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          {trustMetrics.map(([value, label]) => (
            <li key={label} className="industrial-card rounded-2xl p-5">
              <div className="display-font text-3xl font-bold text-primary">{value}</div>
              <div className="mt-1 text-sm text-muted-foreground">{label}</div>
            </li>
          ))}
        </ul>
      </section>

      <section className="py-10" aria-labelledby="kartvizit-duyuru">
        <div className="container">
          <Link
            href="/kartvizit"
            className="industrial-card group flex flex-col items-start justify-between gap-4 rounded-3xl p-6 transition hover:border-primary/60 sm:flex-row sm:items-center"
          >
            <span>
              <Badge className="mb-2 border-primary/30 bg-primary/12 text-primary">Yeni</Badge>
              <span id="kartvizit-duyuru" className="display-font block text-2xl font-bold">
                Kartvizitinizi de burada tasarlayın
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                Hazır şablonlar, 3D ön izleme ve karekodlu arka yüz. Bilgilerinizi yazın, kartı çevirip inceleyin.
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-2 font-semibold text-primary">
              Kartvizit ekranına git <ArrowRight className="h-5 w-5 transition group-hover:translate-x-1" aria-hidden="true" />
            </span>
          </Link>
        </div>
      </section>

      <section className="py-18" aria-labelledby="hesaplama-baslik">
        <div className="container grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <Badge className="mb-3 bg-primary/12 text-primary">Hızlı Hesaplama</Badge>
            <h2 id="hesaplama-baslik" className="display-font text-4xl font-bold">
              Yaklaşık m² ve fiyatı hemen görün
            </h2>
            <p className="mt-3 text-muted-foreground">
              Ölçünüzü girin, ürün tipini seçin ve tahmini fiyatı görün. Renk, yazı ve logo için editöre geçebilirsiniz.
            </p>
          </div>

          <Card className="industrial-card overflow-hidden">
            <CardContent className="grid gap-5 p-6 md:grid-cols-[1fr_1fr_1.2fr] md:items-end">
              <div>
                <Label htmlFor="calc-width" className="text-xs text-muted-foreground">
                  Genişlik (m)
                </Label>
                <Input
                  id="calc-width"
                  inputMode="decimal"
                  value={calcWidth}
                  onChange={(event) => setCalcWidth(event.target.value)}
                  className="mt-2 bg-background"
                  placeholder="3"
                />
              </div>
              <div>
                <Label htmlFor="calc-height" className="text-xs text-muted-foreground">
                  Yükseklik (m)
                </Label>
                <Input
                  id="calc-height"
                  inputMode="decimal"
                  value={calcHeight}
                  onChange={(event) => setCalcHeight(event.target.value)}
                  className="mt-2 bg-background"
                  placeholder="2"
                />
              </div>
              <div>
                <Label htmlFor="calc-product" className="text-xs text-muted-foreground">
                  Ürün tipi
                </Label>
                <Select value={calcProductSlug} onValueChange={setCalcProductSlug}>
                  <SelectTrigger id="calc-product" className="mt-2 w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((product) => (
                      <SelectItem key={product.slug} value={product.slug}>
                        {product.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-2xl border border-primary/20 bg-primary/10 p-4 md:col-span-2" aria-live="polite">
                <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <Calculator className="h-4 w-4" aria-hidden="true" /> Tahmini hesap
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <span className="text-muted-foreground">Alan:</span>{" "}
                    <strong>{calcArea.toLocaleString("tr-TR")} m²</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Fiyat:</span>{" "}
                    <strong>{estimatedPrice.toLocaleString("tr-TR")} ₺</strong>
                  </div>
                </div>
              </div>

              <Button asChild className="h-14 w-full rounded-2xl font-bold">
                <Link href={`/tasarim-editoru/${selectedCalcProduct?.slug ?? ""}`}>
                  Editörde Devam Et <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="bg-card/35 py-18" aria-labelledby="urunler-baslik">
        <div className="container">
          <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <Badge className="mb-3 bg-secondary text-secondary-foreground">Ürünler</Badge>
              <h2 id="urunler-baslik" className="display-font text-4xl font-bold">
                En çok tercih edilen branda çeşitleri
              </h2>
              <p className="mt-3 max-w-2xl text-muted-foreground">
                Her ürün sayfasında ölçü aralığı, malzeme seçenekleri, kullanım alanları ve m² fiyatını bulabilirsiniz.
              </p>
            </div>
            <Button asChild variant="outline" className="bg-card/60">
              <Link href="/katalog">Tüm Ürünler</Link>
            </Button>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((product) => (
              <Link key={product.slug} href={`/katalog/${product.slug}`} className="group block rounded-xl">
                <Card className="industrial-card h-full gap-0 overflow-hidden py-0 transition group-hover:-translate-y-1 group-hover:border-primary/50">
                  <div className="preview-stage h-36 p-5">
                    <div
                      className="cloth-wave wave-edge relative h-full rounded-xl transition-transform group-hover:scale-[1.02]"
                      style={{
                        background: `linear-gradient(135deg, ${product.colors[0]}, ${product.colors[1] ?? product.colors[0]})`,
                      }}
                    />
                  </div>
                  <CardContent className="p-5">
                    <Badge variant="outline" className="mb-3">
                      {product.category}
                    </Badge>
                    <h3 className="display-font text-xl font-bold">{product.name}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{product.shortDescription}</p>
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <div className="font-bold text-primary">{product.pricePerSqm.toLocaleString("tr-TR")} ₺ / m²</div>
                      <ArrowRight className="h-4 w-4 text-primary transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="py-18" aria-labelledby="kullanim-baslik">
        <div className="container">
          <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <Badge className="mb-3 bg-secondary text-secondary-foreground">Kullanım Alanları</Badge>
              <h2 id="kullanim-baslik" className="display-font text-4xl font-bold">
                Farklı ihtiyaçlar için branda çözümleri
              </h2>
              <p className="mt-3 max-w-2xl text-muted-foreground">
                Kafe, araç, reklam, depo ve açık alan kullanımları için ürün tipini seçip tasarıma geçebilirsiniz.
              </p>
            </div>
            <Button asChild variant="outline" className="bg-card/60">
              <Link href="/tasarim-editoru">Tasarıma Başla</Link>
            </Button>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {usageAreas.map(([Icon, title, text]) => (
              <Card key={title} className="industrial-card">
                <CardContent className="p-6">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="display-font text-xl font-bold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-card/35 py-18" aria-labelledby="surec-baslik">
        <div className="container">
          <div className="mb-10 grid gap-6 lg:grid-cols-[.85fr_1.15fr] lg:items-end">
            <div>
              <Badge className="mb-3 bg-primary/12 text-primary">Sipariş Süreci</Badge>
              <h2 id="surec-baslik" className="display-font text-4xl font-bold">
                Ölçüden teslimata sipariş adımları
              </h2>
            </div>
            <p className="text-muted-foreground">
              Brandanızı tasarlamaktan teslim almaya kadar hangi adımlardan geçeceğinizi önceden bilin. Her aşamada
              telefon veya WhatsApp üzerinden bize ulaşabilirsiniz.
            </p>
          </div>

          <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {orderSteps.map(([Icon, title, text], index) => (
              <li key={title}>
                <Card className="industrial-card h-full">
                  <CardContent className="p-6">
                    <div className="mb-4 flex items-center justify-between">
                      <Icon className="h-8 w-8 text-primary" aria-hidden="true" />
                      <span className="display-font text-2xl font-bold text-muted-foreground/50">{index + 1}</span>
                    </div>
                    <h3 className="font-bold">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="py-18" aria-labelledby="neden-baslik">
        <div className="container">
          <div className="mb-10 grid gap-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-end">
            <div>
              <Badge className="mb-3 bg-primary/12 text-primary">Neden {company.name}?</Badge>
              <h2 id="neden-baslik" className="display-font text-4xl font-bold">
                Ne sipariş ettiğinizi önceden görün
              </h2>
            </div>
            <p className="text-muted-foreground">
              Yalnızca ürün seçmezsiniz; ölçüyü, rengi, yazıyı ve fiyatı ekranda görerek karar verirsiniz.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {trustCards.map(([Icon, title, text]) => (
              <Card key={title} className="industrial-card">
                <CardContent className="p-6">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="display-font text-xl font-bold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-card/35 py-18" aria-labelledby="editor-baslik">
        <div className="container grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
          <div>
            <Badge className="mb-3 bg-primary/12 text-primary">Tasarım Editörü</Badge>
            <h2 id="editor-baslik" className="display-font text-4xl font-bold">
              Brandanızı sipariş vermeden önce görün
            </h2>
            <p className="mt-4 text-muted-foreground">
              Online editörde ölçü, renk, malzeme, yazı ve logoyu kendiniz belirler; sonucu 3D ön izlemede kontrol
              edersiniz.
            </p>
            <Button asChild className="mt-6">
              <Link href="/tasarim-editoru">
                Editörü Deneyin <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {editorFeatures.map(([Icon, title, text]) => (
              <Card key={title} className="industrial-card">
                <CardContent className="p-5">
                  <Icon className="mb-3 h-6 w-6 text-primary" aria-hidden="true" />
                  <h3 className="font-bold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="py-18" aria-labelledby="sss-baslik">
        <div className="container grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
          <div>
            <Badge className="mb-3 bg-primary/12 text-primary">Sık Sorulan Sorular</Badge>
            <h2 id="sss-baslik" className="display-font text-4xl font-bold">
              Sipariş öncesi merak edilenler
            </h2>
            <p className="mt-4 text-muted-foreground">
              Aradığınız cevabı bulamadıysanız WhatsApp üzerinden bize yazabilirsiniz.
            </p>
            <Button asChild className="mt-6">
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon className="h-4 w-4" /> WhatsApp’tan Sorun
              </a>
            </Button>
          </div>

          <div className="grid gap-4">
            {faqs.map(([question, answer]) => (
              <Card key={question} className="industrial-card">
                <CardContent className="p-5">
                  <div className="flex gap-3">
                    <HelpCircle className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                      <h3 className="font-bold">{question}</h3>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">{answer}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <BlogSection />

      <section className="pb-20" aria-labelledby="teklif-baslik">
        <div className="container">
          <div className="overflow-hidden rounded-[2rem] bg-primary p-8 text-primary-foreground shadow-xl md:p-12">
            <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <ShieldCheck className="mb-4 h-9 w-9" aria-hidden="true" />
                <h2 id="teklif-baslik" className="display-font text-3xl font-bold">
                  Hızlı teklif almak ister misiniz?
                </h2>
                <p className="mt-3 opacity-90">
                  Ürün, ölçü ve renk bilgisini paylaşın; size en kısa sürede dönüş yapalım.
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-1 text-sm opacity-90">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {company.serviceAreas.join(" • ")}
                </p>
              </div>

              <Button asChild size="lg" variant="secondary" className="min-h-14 px-8 font-bold">
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <WhatsAppIcon className="h-5 w-5" /> WhatsApp’tan Yazın
                </a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-black/30 transition hover:-translate-y-1 hover:bg-primary/90"
        aria-label="WhatsApp üzerinden teklif alın"
      >
        <WhatsAppIcon className="h-7 w-7" />
      </a>
    </PageLayout>
  );
}
