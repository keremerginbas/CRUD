import { Link } from "wouter";
import { useMemo, useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { products, blogPosts, company } from "@/data/brandaContent";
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
  PackageCheck,
  Calculator,
  Store,
  Warehouse,
  Building2,
  Umbrella,
  HelpCircle,
  Timer,
  BadgeCheck,
  FileJson,
  ImageDown,
  Paintbrush,
  PhoneCall,
  Star,
  MousePointerClick,
  Layers,
} from "lucide-react";
import { motion } from "framer-motion";
import { usePageSeo } from "@/hooks/usePageSeo";

const heroBenefits = [
  "Girişsiz hızlı tasarım",
  "PayTR güvenli ödeme hazırlığı",
  "PNG / JSON tasarım çıktısı",
  "SEO uyumlu ürün sayfaları",
  "WhatsApp hızlı teklif",
  "Özel ölçü üretim akışı",
];

const orderSteps = [
  [Ruler, "Ölçünü Gir", "Genişlik, yükseklik, renk ve malzemeyi belirle."],
  [PenTool, "Online Tasarla", "Yazı, logo ve renkleri editörde canlı olarak ön izle."],
  [ClipboardCheck, "Kontrol Et", "Alan, ürün, adet ve tasarım çıktısını siparişten önce gözden geçir."],
  [CreditCard, "Güvenle Öde", "PayTR altyapısına hazır güvenli ödeme akışıyla ilerle."],
  [Factory, "Üretime Hazırla", "Kaynak, kuşgözü ve kenar detayları üretim için planlanır."],
  [PackageCheck, "Paketle", "Tasarım verisi ve sipariş notları üretim kontrolüne bağlanır."],
  [Truck, "Teslim Al", "Siparişe göre üretim ve teslimat süreci başlar."],
  [Headphones, "Destek Al", "WhatsApp ve iletişim kanallarıyla proje detayları netleştirilir."],
] as const;

const usageAreas = [
  [Store, "Kafe & restoran brandası", "Dış alan kapatma, tente önü ve şeffaf koruma çözümleri."],
  [Truck, "Kamyon & araç brandası", "Taşıma güvenliği için dayanıklı, ölçüye özel branda üretimi."],
  [Building2, "Reklam & cephe brandası", "Marka görünürlüğü için baskılı ve dikkat çekici yüzeyler."],
  [Warehouse, "Depo & sanayi brandası", "Ağır hizmet PVC seçenekleriyle endüstriyel kullanım."],
  [Umbrella, "Gölgelik & file sistemleri", "Bahçe, saha ve açık alanlarda güneşten koruma."],
  [Sparkles, "Etkinlik & fuar kullanımı", "Geçici alanlar için hızlı kurulabilir görsel çözümler."],
] as const;

const editorFeatures = [
  [Paintbrush, "Renk ve malzeme seçimi", "Müşteri branda rengini ve ürün tipini ekranda anlık görür."],
  [ImageDown, "PNG çıktı", "Tasarım görseli indirilebilir; teklif ve onay sürecinde kullanılabilir."],
  [FileJson, "JSON tasarım verisi", "Üretim tarafına ölçü, renk, metin ve logo verileri aktarılabilir."],
  [MousePointerClick, "Sürükle bırak metin", "Yazı konumu editör üzerinde pratik şekilde ayarlanabilir."],
] as const;

const trustCards = [
  [BadgeCheck, "Ölçüye özel üretim", "Standart ölçüye bağlı kalmadan projeye göre branda hazırlanır."],
  [Timer, "Hızlı teklif akışı", "WhatsApp ve iletişim alanlarıyla müşteri hızlıca teklif ister."],
  [ShieldCheck, "Kontrollü sipariş", "Ürün, ölçü, alan ve tahmini fiyat siparişten önce görünür."],
] as const;

const faqs = [
  ["Özel ölçü branda yapılır mı?", "Evet. Genişlik ve yükseklik bilgisine göre ölçüye özel tasarım ve üretim akışı planlanır."],
  ["Logo veya yazı ekleyebilir miyim?", "Evet. Tasarım editöründe yazı, renk ve logo alanlarını kullanarak ön izleme oluşturabilirsiniz."],
  ["Fiyat nasıl hesaplanır?", "Temel hesaplama m² üzerinden yapılır. Malzeme, baskı, kuşgözü ve kenar detayları fiyata etki edebilir."],
  ["Siparişten önce tasarımımı görebilir miyim?", "Evet. 3D ön izleme ile ölçü, renk, yazı ve logo detaylarını siparişten önce kontrol edebilirsiniz."],
] as const;

function WhatsAppIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className} fill="none">
      <path
        fill="currentColor"
        d="M16.04 3.2C9.02 3.2 3.32 8.78 3.32 15.65c0 2.35.68 4.56 1.86 6.43L3.2 28.8l6.96-1.83a12.92 12.92 0 0 0 5.88 1.43c7.02 0 12.76-5.58 12.76-12.45S23.06 3.2 16.04 3.2Zm0 22.98c-1.9 0-3.67-.5-5.2-1.42l-.38-.23-4.13 1.08 1.1-3.9-.25-.4a10.2 10.2 0 0 1-1.61-5.66c0-5.64 4.7-10.23 10.47-10.23s10.5 4.59 10.5 10.23-4.73 10.53-10.5 10.53Z"
      />
      <path
        fill="currentColor"
        d="M21.86 18.42c-.32-.16-1.9-.92-2.2-1.02-.3-.11-.52-.16-.74.16-.22.31-.85 1.02-1.04 1.24-.19.21-.38.24-.7.08-.32-.16-1.36-.49-2.6-1.57-.96-.84-1.61-1.88-1.8-2.2-.2-.31-.02-.48.14-.64.15-.14.32-.37.48-.55.16-.18.21-.31.32-.52.11-.21.05-.39-.03-.55-.08-.15-.74-1.74-1.01-2.38-.27-.62-.54-.53-.74-.54h-.63c-.22 0-.56.08-.85.39-.3.31-1.12 1.07-1.12 2.6 0 1.54 1.15 3.03 1.31 3.24.16.21 2.27 3.4 5.5 4.76.77.32 1.36.52 1.83.66.77.24 1.47.2 2.02.12.62-.09 1.9-.76 2.17-1.5.27-.74.27-1.38.19-1.5-.08-.14-.3-.22-.62-.38Z"
      />
    </svg>
  );
}

export default function Home() {
  usePageSeo({
    title: "Brandan - Online Branda Tasarım ve Sipariş",
    description:
      "PVC branda, şeffaf branda, kamyon brandası ve daha fazlası için ölçünüze özel tasarım yapın ve güvenle sipariş verin. PayTR ile güvenli ödeme.",
    keywords:
      "branda, pvc branda, şeffaf branda, kamyon brandası, mesh branda, online tasarım, ölçüye özel",
    ogTitle: "Brandan - Online Branda Tasarım ve Sipariş",
    ogDescription: "Ölçünüze özel branda tasarımı yapın ve güvenle sipariş verin.",
    ogType: "website",
  });

  const featured = products.filter((product) => product.isFeatured);
  const [calcWidth, setCalcWidth] = useState("3");
  const [calcHeight, setCalcHeight] = useState("2");
  const [calcProductSlug, setCalcProductSlug] = useState(featured[0]?.slug ?? products[0]?.slug ?? "");

  const selectedCalcProduct = products.find((product) => product.slug === calcProductSlug) ?? featured[0] ?? products[0];
  const calcArea = useMemo(() => {
    const width = Number(calcWidth.replace(",", "."));
    const height = Number(calcHeight.replace(",", "."));
    if (!Number.isFinite(width) || !Number.isFinite(height)) return 0;
    return Math.max(0, Number((width * height).toFixed(2)));
  }, [calcWidth, calcHeight]);
  const estimatedPrice = Math.round(calcArea * (selectedCalcProduct?.pricePerSqm ?? 0));

  const trustMetrics = [
    ["6+", "Branda kategorisi"],
    ["3D", "Canlı ön izleme"],
    ["PayTR", "Güvenli ödeme altyapısı"],
    ["Türkiye", "Geneli teslimat planı"],
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />

      <main>
        <section className="grain-bg relative overflow-hidden pb-20 pt-32 lg:pb-28 lg:pt-40">
          <div className="hero-grid absolute inset-x-0 bottom-0 h-80" />
          <div className="absolute left-[-8rem] top-24 h-72 w-72 rounded-full bg-primary/20 blur-3xl" />
          <div className="absolute right-[-6rem] top-36 h-80 w-80 rounded-full bg-orange-500/10 blur-3xl" />

          <div className="container relative grid items-center gap-12 lg:grid-cols-[1.05fr_.95fr]">
            <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55 }}>
              <Badge className="mb-5 border-primary/30 bg-primary/12 text-primary">
                brandan.com.tr | Online branda tasarım ve sipariş
              </Badge>

              <h1 className="display-font max-w-4xl text-5xl font-bold tracking-tight md:text-7xl">
                <Link href="/tasarim-editoru" className="transition-colors hover:text-primary">
                  Brandan
                </Link>{" "}
                ile ölçüne özel brandanı tasarla, güvenle sipariş ver.
              </h1>

              <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
                PVC branda, şeffaf branda, kamyon brandası, mesh, gölgelik ve reklam brandaları için ölçünü gir,
                rengini seç, yazını ekle ve üretime hazır sipariş akışına birkaç adımda geç.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/tasarim-editoru">
                  <Button size="lg" className="bg-primary text-primary-foreground hover:bg-primary/90">
                    <PenTool className="mr-2 h-5 w-5" />
                    Hemen Tasarla
                  </Button>
                </Link>

                <Link href="/katalog">
                  <Button size="lg" variant="outline" className="bg-card/60">
                    Branda Çözümlerini İncele
                    <ArrowRight className="ml-2 h-5 w-5" />
                  </Button>
                </Link>
              </div>

              <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {heroBenefits.map((item) => (
                  <div key={item} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    {item}
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }} className="relative">
              <div className="absolute -inset-8 rounded-[3rem] bg-primary/20 blur-3xl" />

              <Link href="/tasarim-editoru" aria-label="Brandan tasarım editörüne git">
                <div className="industrial-card group relative overflow-hidden rounded-[2rem] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary/60 hover:shadow-[0_35px_120px_rgba(249,115,22,0.22)]">
                  <div className="absolute right-6 top-6 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-bold text-primary opacity-0 transition-all duration-300 group-hover:opacity-100">
                    Editörü Aç
                  </div>

                  <div className="mb-6 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.3em] text-primary">Canlı Ön İzleme</p>
                      <h2 className="display-font mt-2 text-2xl font-bold">Tıkla ve anında tasarla</h2>
                    </div>
                    <Waves className="h-8 w-8 text-primary transition-transform duration-300 group-hover:scale-110" />
                  </div>

                  <div className="relative mx-auto aspect-[4/2.25] max-w-lg rounded-3xl bg-slate-950 p-8 shadow-inner">
                    <div className="absolute inset-0 rounded-3xl bg-[radial-gradient(circle_at_50%_0%,rgba(249,115,22,.25),transparent_55%)]" />
                    <div className="absolute left-8 right-8 top-6 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

                    <div className="cloth-wave wave-edge relative h-full rounded-2xl border-4 border-orange-950/50 bg-gradient-to-br from-orange-500 via-red-600 to-red-800 shadow-2xl transition-transform duration-300 group-hover:scale-[1.015]">
                      <div className="absolute inset-x-8 top-5 h-2 rounded-full bg-white/20" />
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-white drop-shadow">
                        <div className="display-font text-3xl font-bold">BRANDAN</div>
                        <div className="text-sm tracking-widest">BRANDAN.COM.TR</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-3 text-xs text-muted-foreground">
                    <div className="rounded-2xl border border-border/70 bg-background/45 p-3 transition group-hover:border-primary/35">
                      <Sparkles className="mb-2 h-4 w-4 text-primary" />
                      Renk seçimi
                    </div>
                    <div className="rounded-2xl border border-border/70 bg-background/45 p-3 transition group-hover:border-primary/35">
                      <Ruler className="mb-2 h-4 w-4 text-primary" />
                      Ölçü hesabı
                    </div>
                    <div className="rounded-2xl border border-border/70 bg-background/45 p-3 transition group-hover:border-primary/35">
                      <CreditCard className="mb-2 h-4 w-4 text-primary" />
                      PayTR akışı
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between rounded-2xl border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
                    <span className="font-semibold">Tıklayın, online tasarım editörüne geçin</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            </motion.div>
          </div>
        </section>

        <section className="border-y border-border/70 bg-card/25 py-8">
          <div className="container grid gap-4 md:grid-cols-4">
            {trustMetrics.map(([value, label]) => (
              <div key={label} className="industrial-card rounded-2xl p-5 transition hover:-translate-y-1 hover:border-primary/50">
                <div className="display-font text-3xl font-bold text-primary">{value}</div>
                <div className="mt-1 text-sm text-muted-foreground">{label}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="py-18">
          <div className="container grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <Badge className="mb-3 bg-primary/12 text-primary">Hızlı Hesaplama</Badge>
              <h2 className="display-font text-4xl font-bold">Yaklaşık m² ve fiyatı hemen görün</h2>
              <p className="mt-3 text-muted-foreground">
                Ölçünüzü girin, ürün tipini seçin ve tahmini fiyatı görün. Detaylı tasarım için editöre geçebilirsiniz.
              </p>
            </div>

            <Card className="industrial-card overflow-hidden">
              <CardContent className="grid gap-5 p-6 md:grid-cols-[1fr_1fr_1.2fr] md:items-end">
                <div>
                  <Label className="text-xs text-muted-foreground">Genişlik</Label>
                  <Input value={calcWidth} onChange={(event) => setCalcWidth(event.target.value)} className="mt-2 bg-background" placeholder="3" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Yükseklik</Label>
                  <Input value={calcHeight} onChange={(event) => setCalcHeight(event.target.value)} className="mt-2 bg-background" placeholder="2" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Ürün tipi</Label>
                  <Select value={calcProductSlug} onValueChange={setCalcProductSlug}>
                    <SelectTrigger className="mt-2 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {products.map((product) => (
                        <SelectItem key={product.slug} value={product.slug}>{product.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="rounded-2xl border border-primary/20 bg-primary/10 p-4 md:col-span-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                    <Calculator className="h-4 w-4" /> Tahmini hesap
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div><span className="text-muted-foreground">Alan:</span> <strong>{calcArea.toLocaleString("tr-TR")} m²</strong></div>
                    <div><span className="text-muted-foreground">Fiyat:</span> <strong>{estimatedPrice.toLocaleString("tr-TR")} ₺</strong></div>
                  </div>
                </div>

                <Link href="/tasarim-editoru" className="md:col-span-1">
                  <Button className="h-14 w-full rounded-2xl bg-primary font-bold text-primary-foreground hover:bg-primary/90">
                    Editörde Devam Et <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="bg-card/35 py-18">
          <div className="container">
            <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <Badge className="mb-3 bg-secondary text-secondary-foreground">Kullanım Alanları</Badge>
                <h2 className="display-font text-4xl font-bold">Brandan her sektör için branda çözümü sunar</h2>
                <p className="mt-3 max-w-2xl text-muted-foreground">
                  Kafe, araç, reklam, depo ve açık alan kullanımları için ürün tipini hızlıca seçip tasarıma geçebilirsiniz.
                </p>
              </div>
              <Link href="/tasarim-editoru">
                <Button variant="outline" className="bg-card/60">Kendi Tasarımını Başlat</Button>
              </Link>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {usageAreas.map(([Icon, title, text]) => (
                <Card key={title} className="industrial-card group transition hover:-translate-y-1 hover:border-primary/50">
                  <CardContent className="p-6">
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary transition group-hover:scale-110">
                      <Icon className="h-6 w-6" />
                    </div>
                    <h3 className="display-font text-xl font-bold">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section className="py-18">
          <div className="container">
            <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <Badge className="mb-3 bg-secondary text-secondary-foreground">Ürünler</Badge>
                <h2 className="display-font text-4xl font-bold">Brandan’da en çok istenen branda çözümleri</h2>
                <p className="mt-3 max-w-2xl text-muted-foreground">
                  Her ürün sayfası ölçü, malzeme, kullanım alanı ve fiyat bilgisini net gösterir; müşteriyi hızlıca tasarım editörüne veya sepete yönlendirir.
                </p>
              </div>
              <Link href="/katalog">
                <Button variant="outline" className="bg-card/60">
                  Tüm Ürünler
                </Button>
              </Link>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {featured.map((product) => (
                <Link key={product.slug} href={`/katalog/${product.slug}`}>
                  <Card className="industrial-card group h-full cursor-pointer overflow-hidden transition hover:-translate-y-1 hover:border-primary/50">
                    <div className="h-36 bg-gradient-to-br from-primary/30 via-card to-slate-950/60 p-5">
                      <div className="cloth-wave wave-edge h-full rounded-xl bg-gradient-to-br from-orange-500 to-red-700 transition-transform group-hover:scale-[1.02]" />
                    </div>
                    <CardContent className="p-5">
                      <Badge variant="outline" className="mb-3">
                        {product.category}
                      </Badge>
                      <h3 className="display-font text-xl font-bold">{product.name}</h3>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">{product.shortDescription}</p>
                      <div className="mt-4 flex items-center justify-between gap-3">
                        <div className="font-bold text-primary">{product.pricePerSqm.toLocaleString("tr-TR")} ₺ / m²</div>
                        <ArrowRight className="h-4 w-4 text-primary transition-transform group-hover:translate-x-1" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-card/35 py-18">
          <div className="container">
            <div className="mb-10 grid gap-6 lg:grid-cols-[.85fr_1.15fr] lg:items-end">
              <div>
                <Badge className="mb-3 bg-primary/12 text-primary">Sipariş Akışı</Badge>
                <h2 className="display-font text-4xl font-bold">Ölçüden üretime daha kontrollü branda süreci</h2>
              </div>
              <p className="text-muted-foreground">
                Ana sayfa, müşterinin güven duyması için süreci daha net anlatacak şekilde güçlendirildi. Her adım, tasarım editöründen ödeme ve teslimata kadar kullanıcıyı yönlendirecek kısa karar noktalarıyla ilerler.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-4">
              {orderSteps.map(([Icon, title, text]) => (
                <Card key={title} className="industrial-card transition hover:-translate-y-1 hover:border-primary/50">
                  <CardContent className="p-6">
                    <Icon className="mb-4 h-8 w-8 text-primary" />
                    <h3 className="font-bold">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section className="py-18">
          <div className="container">
            <div className="mb-10 grid gap-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-end">
              <div>
                <Badge className="mb-3 bg-primary/12 text-primary">Neden Brandan?</Badge>
                <h2 className="display-font text-4xl font-bold">Online tasarım ile daha güvenli sipariş deneyimi</h2>
              </div>
              <p className="text-muted-foreground">
                Müşteri yalnızca ürün seçmez; ölçüsünü, rengini, yazısını ve tasarım çıktısını görerek daha kontrollü ilerler.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {trustCards.map(([Icon, title, text]) => (
                <Card key={title} className="industrial-card group transition hover:-translate-y-1 hover:border-primary/50">
                  <CardContent className="p-6">
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary transition group-hover:scale-110">
                      <Icon className="h-6 w-6" />
                    </div>
                    <h3 className="display-font text-xl font-bold">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-card/35 py-18">
          <div className="container grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
            <div>
              <Badge className="mb-3 bg-primary/12 text-primary">Editör Özellikleri</Badge>
              <h2 className="display-font text-4xl font-bold">Branda siparişini görsel hale getiren araçlar</h2>
              <p className="mt-4 text-muted-foreground">
                Brandan editörü, klasik teklif formunun ötesine geçerek tasarımı ve üretim verisini aynı akışta toplar.
              </p>
              <Link href="/tasarim-editoru">
                <Button className="mt-6 bg-primary text-primary-foreground">
                  Editörü Deneyin <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {editorFeatures.map(([Icon, title, text]) => (
                <Card key={title} className="industrial-card transition hover:-translate-y-1 hover:border-primary/50">
                  <CardContent className="p-5">
                    <Icon className="mb-3 h-6 w-6 text-primary" />
                    <h3 className="font-bold">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section className="py-18">
          <div className="container grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
            <div>
              <Badge className="mb-3 bg-primary/12 text-primary">Sık Sorulan Sorular</Badge>
              <h2 className="display-font text-4xl font-bold">Sipariş öncesi merak edilenler</h2>
              <p className="mt-4 text-muted-foreground">
                Müşterinin karar vermesini hızlandıran kısa cevaplar. Daha detaylı bilgi için WhatsApp üzerinden teklif alınabilir.
              </p>
              <a href={`https://wa.me/${company.whatsapp}`} target="_blank" rel="noreferrer">
                <Button className="mt-6 bg-primary text-primary-foreground">
                  <WhatsAppIcon className="mr-2 h-4 w-4" /> WhatsApp’tan Sor
                </Button>
              </a>
            </div>

            <div className="grid gap-4">
              {faqs.map(([question, answer]) => (
                <Card key={question} className="industrial-card">
                  <CardContent className="p-5">
                    <div className="flex gap-3">
                      <HelpCircle className="mt-1 h-5 w-5 shrink-0 text-primary" />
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

        <section className="py-18">
          <div className="container grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
            <div>
              <Badge className="mb-3 bg-primary/12 text-primary">SEO Rehberleri</Badge>
              <h2 className="display-font text-4xl font-bold">Blog ve haber alanı Brandan için hazır</h2>
              <p className="mt-4 text-muted-foreground">
                Branda ölçüsü, ürün seçimi, bakım, montaj ve online ödeme rehberleriyle arama motorlarında daha güçlü bir içerik ağı oluşturuldu.
              </p>
              <Link href="/blog">
                <Button className="mt-6 bg-primary text-primary-foreground">Blog Yazılarını Gör</Button>
              </Link>
            </div>

            <div className="grid gap-4">
              {blogPosts.slice(0, 3).map((post) => (
                <Card key={post.slug} className="industrial-card transition hover:-translate-y-1 hover:border-primary/50">
                  <CardContent className="p-5">
                    <div className="mb-2 text-xs text-primary">{post.readTime} okuma</div>
                    <h3 className="font-bold">{post.title}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">{post.excerpt}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section className="pb-20">
          <div className="container">
            <div className="industrial-card overflow-hidden rounded-[2rem] bg-primary p-8 text-primary-foreground md:p-12">
              <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
                <div>
                  <ShieldCheck className="mb-4 h-9 w-9" />
                  <h2 className="display-font text-3xl font-bold">Brandan’dan hızlı teklif almak ister misiniz?</h2>
                  <p className="mt-3 opacity-85">
                    Ürün, ölçü ve renk bilgisini paylaşın; üretime uygun şekilde geri dönüş yapalım.
                    <MapPin className="mx-1 inline h-4 w-4" />
                    {company.serviceAreas.join(" • ")}
                  </p>
                </div>

                <a href={`https://wa.me/${company.whatsapp}`} target="_blank" rel="noreferrer">
                  <Button size="lg" variant="secondary" className="h-full min-h-14 px-8 font-bold">
                    <WhatsAppIcon className="mr-2 h-5 w-5" /> WhatsApp’tan Yaz
                  </Button>
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <a
        href={`https://wa.me/${company.whatsapp}`}
        target="_blank"
        rel="noreferrer"
        className="fixed bottom-5 right-5 z-50 flex h-16 w-16 items-center justify-center rounded-full bg-[#ff8a00] text-black shadow-[0_18px_60px_rgba(255,138,0,0.45)] transition hover:-translate-y-1 hover:scale-105 hover:bg-[#ff9f1a]"
        aria-label="WhatsApp üzerinden hızlı teklif al"
      >
        <span className="absolute inset-0 rounded-full bg-[#ff8a00]/30 animate-ping" />
        <WhatsAppIcon className="relative h-8 w-8" />
      </a>

      <Footer />
    </div>
  );
}
