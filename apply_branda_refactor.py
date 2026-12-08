from pathlib import Path

root = Path('/home/ubuntu/omur_project_src/omur-projee')
src = root / 'client' / 'src'
(src / 'data').mkdir(parents=True, exist_ok=True)

files = {}

files['client/src/data/brandaContent.ts'] = r'''export type BrandaProduct = {
  id: number;
  slug: string;
  name: string;
  category: string;
  pricePerSqm: number;
  shortDescription: string;
  description: string;
  applications: string[];
  materials: string[];
  colors: string[];
  features: string[];
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
  isFeatured?: boolean;
};

export const products: BrandaProduct[] = [
  {
    id: 1,
    slug: 'pvc-branda',
    name: 'PVC Branda',
    category: 'Endüstriyel Branda',
    pricePerSqm: 85,
    shortDescription: 'Su geçirmez, UV dayanımlı ve uzun ömürlü genel kullanım brandası.',
    description: 'PVC branda; depo, sundurma, açık alan kapatma, makine koruma ve şantiye çözümleri için en dengeli seçenektir. Kalın dokusu, kaynaklı kenar yapısı ve kuşgözü montajı ile ölçünüze göre hazırlanır.',
    applications: ['Depo ve sundurma kapatma', 'Makine ve ekipman koruma', 'Şantiye alanları', 'Kış bahçesi yan kapama'],
    materials: ['650 gr/m² PVC', '900 gr/m² ağır hizmet PVC', 'Alev yürümez opsiyon'],
    colors: ['#dc2626', '#0f766e', '#1d4ed8', '#111827', '#f8fafc'],
    features: ['Su geçirmez yüzey', 'UV ve rüzgâr dayanımı', 'Kaynaklı kenar güçlendirme', 'Kuşgözü / kolon destek seçeneği'],
    minWidth: 1,
    maxWidth: 12,
    minHeight: 1,
    maxHeight: 8,
    isFeatured: true,
  },
  {
    id: 2,
    slug: 'seffaf-branda',
    name: 'Şeffaf Branda',
    category: 'Kafe ve Bahçe Kapama',
    pricePerSqm: 110,
    shortDescription: 'Işığı kesmeden rüzgâr ve yağmura karşı koruma sağlayan şeffaf kapama çözümü.',
    description: 'Şeffaf branda; kafe, restoran, balkon, teras ve pergola alanlarında manzarayı kapatmadan koruma sağlar. Fermuar, fitil, çıtçıt ve kuşgözü detaylarıyla pratik kullanım sunar.',
    applications: ['Kafe ve restoran kapama', 'Balkon ve teras koruma', 'Pergola yan kapama', 'Bahçe oturma alanları'],
    materials: ['0.50 mm şeffaf PVC', '0.80 mm kalın şeffaf PVC', 'Renkli PVC çerçeve'],
    colors: ['#f8fafc', '#e2e8f0', '#111827', '#dc2626'],
    features: ['Yüksek ışık geçirgenliği', 'Rüzgâr ve yağmur koruması', 'Fermuar/çıtçıt seçenekleri', 'Kolay temizlenebilir yüzey'],
    minWidth: 0.8,
    maxWidth: 8,
    minHeight: 0.8,
    maxHeight: 4,
    isFeatured: true,
  },
  {
    id: 3,
    slug: 'mesh-branda',
    name: 'Mesh Branda',
    category: 'Reklam ve Cephe',
    pricePerSqm: 95,
    shortDescription: 'Rüzgâr geçirgen dokusuyla cephe, iskele ve büyük ebat reklam uygulamaları için uygundur.',
    description: 'Mesh branda delikli dokusu sayesinde rüzgâr yükünü azaltır. İnşaat iskelesi, cephe giydirme, açık hava reklamı ve büyük görsel baskılar için tercih edilir.',
    applications: ['İskele cephe kaplama', 'Büyük ebat reklam', 'Etkinlik alanı giydirme', 'Şantiye çevreleme'],
    materials: ['Delikli mesh branda', 'UV baskıya uygun yüzey', 'Güçlendirilmiş kenar kaynak'],
    colors: ['#f97316', '#1d4ed8', '#111827', '#f8fafc'],
    features: ['Rüzgâr geçirgen yapı', 'Dijital baskıya uygun', 'Hafif ve dayanıklı', 'Geniş yüzeylerde stabil görünüm'],
    minWidth: 1,
    maxWidth: 30,
    minHeight: 1,
    maxHeight: 15,
  },
  {
    id: 4,
    slug: 'kamyon-brandasi',
    name: 'Kamyon ve Dorse Brandası',
    category: 'Araç Üstü Branda',
    pricePerSqm: 125,
    shortDescription: 'Nakliye araçları için yüksek mukavemetli, gergi sistemine uygun branda.',
    description: 'Kamyon ve dorse brandası; nakliye sırasında yükü yağmur, güneş ve yol şartlarından korumak için üretilir. Kolon destek, kaynaklı birleşim ve bağlantı aparatlarıyla araç ölçüsüne göre hazırlanır.',
    applications: ['Kamyon kasası kapama', 'Dorse üstü branda', 'Pickup ve römork örtüsü', 'Yük koruma brandası'],
    materials: ['900 gr/m² ağır hizmet PVC', 'Kolon destekli kenar', 'Aşınma dirençli yüzey'],
    colors: ['#111827', '#dc2626', '#1d4ed8', '#16a34a'],
    features: ['Yüksek yırtılma dayanımı', 'Gergi aparatlarına uygun', 'Su ve güneş koruması', 'Araç ölçüsüne özel üretim'],
    minWidth: 1,
    maxWidth: 14,
    minHeight: 1,
    maxHeight: 5,
    isFeatured: true,
  },
  {
    id: 5,
    slug: 'golgelik-branda',
    name: 'Gölgelik Branda',
    category: 'Bahçe ve Gölgelendirme',
    pricePerSqm: 75,
    shortDescription: 'Bahçe, otopark ve açık alanlarda güneş kontrolü sağlayan ekonomik çözüm.',
    description: 'Gölgelik branda; yazlık alanlarda güneş etkisini azaltmak, otopark ve bahçe bölümlerinde konforlu gölge oluşturmak için hazırlanır. Hafif, pratik ve ölçüye göre üretilebilir.',
    applications: ['Bahçe gölgelendirme', 'Otopark gölgelik', 'Pergola üst örtü', 'Tarım ve sera alanları'],
    materials: ['Gölgelik file', 'PVC gölgelik kumaş', 'Kenar kolon destek'],
    colors: ['#15803d', '#0f766e', '#f59e0b', '#64748b'],
    features: ['Güneş kırıcı etki', 'Hafif ve pratik montaj', 'Ölçüye göre üretim', 'Ekonomik çözüm'],
    minWidth: 1,
    maxWidth: 20,
    minHeight: 1,
    maxHeight: 10,
  },
  {
    id: 6,
    slug: 'reklam-brandasi',
    name: 'Reklam Brandası',
    category: 'Baskılı Branda',
    pricePerSqm: 140,
    shortDescription: 'Mağaza, etkinlik ve cephe tanıtımı için baskılı özel branda üretimi.',
    description: 'Reklam brandası; kampanya, mağaza önü, cephe, fuar ve etkinlik alanlarında yüksek görünürlük sağlar. Logo, görsel ve metinlerle baskıya hazır şekilde tasarlanabilir.',
    applications: ['Mağaza önü reklam', 'Cephe tanıtım brandası', 'Fuar ve etkinlik alanları', 'Kampanya duyuruları'],
    materials: ['Dijital baskı PVC', 'Mesh baskı', 'Laminasyon opsiyonu'],
    colors: ['#f97316', '#ef4444', '#2563eb', '#111827', '#f8fafc'],
    features: ['Canlı baskı renkleri', 'Dış mekâna uygun mürekkep', 'Kuşgözü ve kenar kaynak', 'Markaya özel tasarım'],
    minWidth: 0.5,
    maxWidth: 25,
    minHeight: 0.5,
    maxHeight: 12,
  },
];

export const categories = Array.from(new Set(products.map((product) => product.category)));

export const blogPosts = [
  {
    slug: 'branda-olcusu-nasil-alinir',
    title: 'Branda Ölçüsü Nasıl Alınır? Hatalı Siparişi Önleyen Pratik Rehber',
    excerpt: 'Genişlik, yükseklik, pay bırakma, kuşgözü aralığı ve montaj yönü gibi detaylarla doğru ölçü almanın püf noktaları.',
    date: '2026-04-29',
    readTime: '5 dk',
    tags: ['Ölçü Alma', 'Montaj', 'SEO Rehberi'],
  },
  {
    slug: 'pvc-mi-seffaf-branda-mi',
    title: 'PVC Branda mı Şeffaf Branda mı? Kullanım Alanına Göre Seçim',
    excerpt: 'Depo, kafe, balkon, kamyon ve reklam uygulamalarında hangi branda türünün daha verimli olduğunu karşılaştırdık.',
    date: '2026-04-29',
    readTime: '6 dk',
    tags: ['PVC Branda', 'Şeffaf Branda', 'Ürün Seçimi'],
  },
  {
    slug: 'branda-bakimi-ve-temizligi',
    title: 'Branda Bakımı ve Temizliği: Kullanım Ömrünü Uzatan 7 Öneri',
    excerpt: 'Brandanın renk, dikiş, kaynak ve yüzey kalitesini korumak için uygulanabilecek basit bakım önerileri.',
    date: '2026-04-29',
    readTime: '4 dk',
    tags: ['Bakım', 'Temizlik', 'Dayanıklılık'],
  },
];

export const company = {
  name: 'Ömür Branda',
  phone: '+90 541 866 30 30',
  whatsapp: '905418663030',
  email: 'kurumsal@brandan.com.tr',
  address: 'Ankara / Türkiye',
  hours: 'Pazartesi - Cumartesi: 09:00 - 18:00',
};
'''

files['client/index.html'] = r'''<!doctype html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1" />
    <title>Ömür Branda | Özel Ölçü Branda Tasarım, Üretim ve Sipariş</title>
    <meta name="description" content="PVC branda, şeffaf branda, kamyon brandası, mesh branda ve reklam brandası için özel ölçü tasarım, hızlı teklif ve online sipariş." />
    <meta name="keywords" content="branda, pvc branda, şeffaf branda, kamyon brandası, reklam brandası, branda tasarım, özel ölçü branda" />
    <meta name="robots" content="index, follow" />
    <meta property="og:title" content="Ömür Branda | Özel Ölçü Branda Tasarım" />
    <meta property="og:description" content="Ürünü seçin, ölçünüzü girin, brandanızı online tasarlayın ve hızlı teklif alın." />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="tr_TR" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
    <script defer src="%VITE_ANALYTICS_ENDPOINT%/umami" data-website-id="%VITE_ANALYTICS_WEBSITE_ID%"></script>
  </body>
</html>
'''

files['client/src/index.css'] = r'''@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));

@theme inline {
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
}

:root {
  --radius: 1rem;
  --background: oklch(0.985 0.008 78);
  --foreground: oklch(0.18 0.025 55);
  --card: oklch(1 0.004 80);
  --card-foreground: oklch(0.18 0.025 55);
  --popover: oklch(1 0.004 80);
  --popover-foreground: oklch(0.18 0.025 55);
  --primary: oklch(0.66 0.18 45);
  --primary-foreground: oklch(0.985 0.01 80);
  --secondary: oklch(0.93 0.03 79);
  --secondary-foreground: oklch(0.26 0.03 55);
  --muted: oklch(0.94 0.018 82);
  --muted-foreground: oklch(0.47 0.025 61);
  --accent: oklch(0.9 0.065 81);
  --accent-foreground: oklch(0.23 0.035 49);
  --destructive: oklch(0.56 0.22 27);
  --destructive-foreground: oklch(0.985 0 0);
  --border: oklch(0.86 0.018 78);
  --input: oklch(0.86 0.018 78);
  --ring: oklch(0.66 0.18 45);
}

.dark {
  --background: oklch(0.145 0.025 260);
  --foreground: oklch(0.95 0.01 78);
  --card: oklch(0.205 0.03 260);
  --card-foreground: oklch(0.95 0.01 78);
  --popover: oklch(0.205 0.03 260);
  --popover-foreground: oklch(0.95 0.01 78);
  --primary: oklch(0.72 0.19 52);
  --primary-foreground: oklch(0.12 0.02 260);
  --secondary: oklch(0.27 0.03 260);
  --secondary-foreground: oklch(0.92 0.01 78);
  --muted: oklch(0.25 0.025 260);
  --muted-foreground: oklch(0.74 0.018 78);
  --accent: oklch(0.32 0.05 260);
  --accent-foreground: oklch(0.96 0.01 78);
  --destructive: oklch(0.65 0.2 25);
  --destructive-foreground: oklch(0.985 0 0);
  --border: oklch(1 0 0 / 12%);
  --input: oklch(1 0 0 / 15%);
  --ring: oklch(0.72 0.19 52);
}

@layer base {
  * { @apply border-border outline-ring/50; }
  html { scroll-behavior: smooth; }
  body {
    @apply bg-background text-foreground;
    font-family: 'Manrope', system-ui, sans-serif;
  }
  h1, h2, h3, .display-font { font-family: 'Space Grotesk', 'Manrope', system-ui, sans-serif; }
  button:not(:disabled), [role="button"]:not([aria-disabled="true"]), a[href] { @apply cursor-pointer; }
}

@layer components {
  .container { width: 100%; margin-inline: auto; padding-inline: 1rem; }
  @media (min-width: 640px) { .container { padding-inline: 1.5rem; } }
  @media (min-width: 1024px) { .container { padding-inline: 2rem; max-width: 1240px; } }
  .industrial-card { @apply border border-border/70 bg-card/80 shadow-xl shadow-black/10 backdrop-blur; }
  .orange-glow { box-shadow: 0 20px 80px -30px oklch(0.72 0.19 52 / .75); }
  .grain-bg { position: relative; overflow: hidden; }
  .grain-bg::before { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .23; background-image: radial-gradient(circle at 20% 20%, rgba(255,255,255,.2) 0 1px, transparent 1px), radial-gradient(circle at 80% 10%, rgba(251,146,60,.14), transparent 24%), linear-gradient(135deg, rgba(251,146,60,.08), transparent 45%); background-size: 24px 24px, 100% 100%, 100% 100%; }
  .hero-grid { background-image: linear-gradient(rgba(251,146,60,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(251,146,60,.12) 1px, transparent 1px); background-size: 42px 42px; mask-image: linear-gradient(to bottom, black, transparent 78%); }
  .cloth-wave { transform-origin: top center; animation: cloth-sway 4.8s ease-in-out infinite; }
  .cloth-wave::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 0%, rgba(255,255,255,.18) 22%, transparent 38%, rgba(0,0,0,.15) 58%, transparent 78%); mix-blend-mode: soft-light; animation: light-sweep 3.8s ease-in-out infinite; }
  .wave-edge { clip-path: polygon(0 7%, 8% 3%, 18% 8%, 31% 4%, 43% 9%, 56% 3%, 69% 8%, 82% 4%, 100% 7%, 100% 100%, 0 100%); }
}

@keyframes cloth-sway {
  0%, 100% { transform: perspective(900px) rotateY(-7deg) rotateX(2deg) translateY(0); filter: drop-shadow(0 28px 28px rgba(0,0,0,.35)); }
  50% { transform: perspective(900px) rotateY(7deg) rotateX(-1deg) translateY(5px); filter: drop-shadow(0 34px 34px rgba(0,0,0,.42)); }
}
@keyframes light-sweep { 0%, 100% { transform: translateX(-18%); opacity: .45; } 50% { transform: translateX(18%); opacity: .8; } }
'''

files['client/src/App.tsx'] = r'''import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Catalog from "./pages/Catalog";
import ProductDetail from "./pages/ProductDetail";
import Designer from "./pages/Designer";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import PaymentSuccess from "./pages/PaymentSuccess";
import PaymentFail from "./pages/PaymentFail";
import OrderDetail from "./pages/OrderDetail";
import Blog from "./pages/Blog";
import Contact from "./pages/Contact";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/katalog" component={Catalog} />
      <Route path="/katalog/:slug" component={ProductDetail} />
      <Route path="/tasarim-editoru" component={Designer} />
      <Route path="/tasarim-editoru/:slug" component={Designer} />
      <Route path="/blog" component={Blog} />
      <Route path="/iletisim" component={Contact} />
      <Route path="/sepet" component={Cart} />
      <Route path="/odeme" component={Checkout} />
      <Route path="/odeme-basarili" component={PaymentSuccess} />
      <Route path="/odeme-basarisiz" component={PaymentFail} />
      <Route path="/siparis/:orderNumber" component={OrderDetail} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster richColors position="top-right" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
'''

files['client/src/components/Navbar.tsx'] = r'''import { Link, useLocation } from "wouter";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/stores/cartStore";
import { Menu, X, ShoppingCart, Layers, Phone, PenTool } from "lucide-react";

const navItems = [
  { href: '/', label: 'Ana Sayfa' },
  { href: '/katalog', label: 'Ürünler' },
  { href: '/tasarim-editoru', label: 'Hemen Tasarla' },
  { href: '/blog', label: 'Blog / Haber' },
  { href: '/iletisim', label: 'İletişim' },
];

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [location] = useLocation();
  const totalItems = useCartStore((state) => state.getTotalItems());

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 border-b border-border/70 bg-background/88 backdrop-blur-xl">
      <div className="container">
        <div className="flex h-20 items-center justify-between gap-4">
          <Link href="/">
            <div className="flex items-center gap-3 cursor-pointer">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground orange-glow">
                <Layers className="h-6 w-6" />
              </div>
              <div>
                <div className="display-font text-xl font-bold tracking-tight">Ömür Branda</div>
                <div className="text-xs text-muted-foreground">Özel ölçü üretim ve tasarım</div>
              </div>
            </div>
          </Link>

          <div className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => {
              const active = location === item.href || (item.href !== '/' && location.startsWith(item.href));
              return (
                <Link key={item.href} href={item.href}>
                  <span className={`rounded-full px-4 py-2 text-sm font-semibold transition ${active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            <a href="tel:+905418663030" className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary">
              <Phone className="h-4 w-4" /> Teklif Al
            </a>
            <Link href="/sepet">
              <Button variant="outline" size="sm" className="relative border-border bg-card/60">
                <ShoppingCart className="mr-2 h-4 w-4" /> Sepet
                {totalItems > 0 && <Badge className="absolute -right-2 -top-2 h-5 min-w-5 rounded-full px-1 text-[10px]">{totalItems}</Badge>}
              </Button>
            </Link>
            <Link href="/tasarim-editoru">
              <Button size="sm" className="bg-primary text-primary-foreground hover:bg-primary/90">
                <PenTool className="mr-2 h-4 w-4" /> Hemen Tasarla
              </Button>
            </Link>
          </div>

          <button className="lg:hidden" onClick={() => setIsOpen((value) => !value)} aria-label="Menüyü aç/kapat">
            {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {isOpen && (
          <div className="border-t border-border py-4 lg:hidden">
            <div className="flex flex-col gap-2">
              {navItems.map((item) => (
                <Link key={item.href} href={item.href}>
                  <span onClick={() => setIsOpen(false)} className="block rounded-xl px-4 py-3 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
                    {item.label}
                  </span>
                </Link>
              ))}
              <Link href="/sepet">
                <Button variant="outline" className="mt-2 w-full justify-center bg-card/60" onClick={() => setIsOpen(false)}>
                  <ShoppingCart className="mr-2 h-4 w-4" /> Sepetim ({totalItems})
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
'''

files['client/src/components/Footer.tsx'] = r'''import { Link } from "wouter";
import { Layers, Phone, Mail, MapPin, MessageCircle } from "lucide-react";
import { company, products } from "@/data/brandaContent";

export default function Footer() {
  return (
    <footer className="border-t border-border/70 bg-card/45">
      <div className="container py-14">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground"><Layers className="h-5 w-5" /></div>
              <div className="display-font text-xl font-bold">Ömür Branda</div>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">PVC branda, şeffaf branda, kamyon brandası ve reklam brandası için ölçüye özel üretim, tasarım ve hızlı teklif akışı.</p>
            <a href={`https://wa.me/${company.whatsapp}`} className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
              <MessageCircle className="h-4 w-4" /> WhatsApp Teklif
            </a>
          </div>
          <div>
            <h4 className="mb-4 font-bold">Hızlı Linkler</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {[['/','Ana Sayfa'], ['/katalog','Ürünler'], ['/tasarim-editoru','Tasarım Editörü'], ['/blog','Blog / Haber'], ['/iletisim','İletişim'], ['/sepet','Sepetim']].map(([href,label]) => (
                <li key={href}><Link href={href}><span className="cursor-pointer hover:text-primary">{label}</span></Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-4 font-bold">Ürünler</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {products.slice(0, 6).map((product) => (
                <li key={product.slug}><Link href={`/katalog/${product.slug}`}><span className="cursor-pointer hover:text-primary">{product.name}</span></Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-4 font-bold">İletişim</h4>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li className="flex gap-3"><Phone className="mt-0.5 h-4 w-4 text-primary" /> {company.phone}</li>
              <li className="flex gap-3"><Mail className="mt-0.5 h-4 w-4 text-primary" /> {company.email}</li>
              <li className="flex gap-3"><MapPin className="mt-0.5 h-4 w-4 text-primary" /> {company.address}</li>
            </ul>
            <p className="mt-4 rounded-2xl border border-border bg-background/50 p-3 text-xs text-muted-foreground">{company.hours}</p>
          </div>
        </div>
      </div>
      <div className="border-t border-border/70 py-5">
        <div className="container flex flex-col justify-between gap-3 text-xs text-muted-foreground md:flex-row">
          <span>© 2026 Ömür Branda. Tüm hakları saklıdır.</span>
          <span>SEO uyumlu statik vitrin, ürün ve tasarım editörü altyapısı.</span>
        </div>
      </div>
    </footer>
  );
}
'''

files['client/src/pages/Home.tsx'] = r'''import { Link } from "wouter";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { products, blogPosts, company } from "@/data/brandaContent";
import { ArrowRight, CheckCircle2, Factory, PenTool, Ruler, ShieldCheck, Truck, Waves } from "lucide-react";
import { motion } from "framer-motion";

export default function Home() {
  const featured = products.filter((product) => product.isFeatured);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main>
        <section className="grain-bg relative overflow-hidden pb-20 pt-32 lg:pb-28 lg:pt-40">
          <div className="hero-grid absolute inset-x-0 bottom-0 h-80" />
          <div className="container relative grid items-center gap-12 lg:grid-cols-[1.08fr_.92fr]">
            <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55 }}>
              <Badge className="mb-5 border-primary/30 bg-primary/12 text-primary">Özel ölçü branda tasarım ve üretim</Badge>
              <h1 className="display-font max-w-4xl text-5xl font-bold tracking-tight md:text-7xl">
                Brandanızı ölçüsüne göre tasarlayın, hızlı teklif alın.
              </h1>
              <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
                PVC branda, şeffaf branda, kamyon brandası, mesh ve reklam brandaları için giriş yapmadan ürün seçin, ölçü girin, tasarım editöründe ön izleyin ve sepete ekleyin.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/tasarim-editoru"><Button size="lg" className="bg-primary text-primary-foreground hover:bg-primary/90"><PenTool className="mr-2 h-5 w-5" /> Hemen Tasarla</Button></Link>
                <Link href="/katalog"><Button size="lg" variant="outline" className="bg-card/60">Ürünleri İncele <ArrowRight className="ml-2 h-5 w-5" /></Button></Link>
              </div>
              <div className="mt-8 grid gap-3 sm:grid-cols-3">
                {['Girişsiz kullanım', 'SEO uyumlu sayfalar', 'PNG / JSON tasarım çıktısı'].map((item) => <div key={item} className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-primary" /> {item}</div>)}
              </div>
            </motion.div>
            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }} className="relative">
              <div className="absolute -inset-8 rounded-[3rem] bg-primary/20 blur-3xl" />
              <div className="industrial-card relative overflow-hidden rounded-[2rem] p-6">
                <div className="mb-6 flex items-center justify-between">
                  <div><p className="text-xs uppercase tracking-[0.3em] text-primary">Canlı Ön İzleme</p><h2 className="display-font text-2xl font-bold">Sallanan branda efekti</h2></div>
                  <Waves className="h-8 w-8 text-primary" />
                </div>
                <div className="relative mx-auto aspect-[4/2.25] max-w-lg rounded-3xl bg-slate-950 p-8">
                  <div className="absolute inset-0 rounded-3xl bg-[radial-gradient(circle_at_50%_0%,rgba(249,115,22,.25),transparent_55%)]" />
                  <div className="cloth-wave wave-edge relative h-full rounded-2xl border-4 border-orange-950/50 bg-gradient-to-br from-orange-500 via-red-600 to-red-800 shadow-2xl">
                    <div className="absolute inset-x-8 top-5 h-2 rounded-full bg-white/20" />
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-white drop-shadow"><div className="display-font text-3xl font-bold">ÖMÜR BRANDA</div><div className="text-sm tracking-widest">ÖZEL ÖLÇÜ ÜRETİM</div></div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        <section className="py-18">
          <div className="container">
            <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div><Badge className="mb-3 bg-secondary text-secondary-foreground">Ürünler</Badge><h2 className="display-font text-4xl font-bold">En çok istenen branda çözümleri</h2></div>
              <Link href="/katalog"><Button variant="outline" className="bg-card/60">Tüm Ürünler</Button></Link>
            </div>
            <div className="grid gap-6 md:grid-cols-3">
              {featured.map((product) => (
                <Link key={product.slug} href={`/katalog/${product.slug}`}>
                  <Card className="industrial-card h-full cursor-pointer overflow-hidden transition hover:-translate-y-1 hover:border-primary/50">
                    <div className="h-36 bg-gradient-to-br from-primary/30 via-card to-slate-950/60 p-5"><div className="cloth-wave wave-edge h-full rounded-xl bg-gradient-to-br from-orange-500 to-red-700" /></div>
                    <CardContent className="p-5"><Badge variant="outline" className="mb-3">{product.category}</Badge><h3 className="display-font text-xl font-bold">{product.name}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{product.shortDescription}</p><div className="mt-4 font-bold text-primary">{product.pricePerSqm.toLocaleString('tr-TR')} ₺ / m²</div></CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-card/35 py-18">
          <div className="container grid gap-6 md:grid-cols-4">
            {[
              [Ruler, 'Ölçünü Gir', 'Genişlik, yükseklik, renk ve malzemeyi belirle.'],
              [PenTool, 'Online Tasarla', 'Yazı, logo ve renkleri editörde ön izle.'],
              [Factory, 'Üretime Hazırla', 'Kaynak, kuşgözü ve kenar detayları planlanır.'],
              [Truck, 'Teslim Al', 'Siparişe göre üretim ve teslimat süreci başlar.'],
            ].map(([Icon, title, text]) => (
              <Card key={String(title)} className="industrial-card"><CardContent className="p-6"><Icon className="mb-4 h-8 w-8 text-primary" /><h3 className="font-bold">{String(title)}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{String(text)}</p></CardContent></Card>
            ))}
          </div>
        </section>

        <section className="py-18">
          <div className="container grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
            <div><Badge className="mb-3 bg-primary/12 text-primary">SEO Rehberleri</Badge><h2 className="display-font text-4xl font-bold">Blog ve haber alanı hazır</h2><p className="mt-4 text-muted-foreground">Branda ölçüsü, ürün seçimi, bakım ve montaj rehberleriyle arama motorlarında daha güçlü içerik ağı oluşturuldu.</p><Link href="/blog"><Button className="mt-6 bg-primary text-primary-foreground">Blog Yazılarını Gör</Button></Link></div>
            <div className="grid gap-4">
              {blogPosts.map((post) => <Card key={post.slug} className="industrial-card"><CardContent className="p-5"><div className="mb-2 text-xs text-primary">{post.readTime} okuma</div><h3 className="font-bold">{post.title}</h3><p className="mt-2 text-sm text-muted-foreground">{post.excerpt}</p></CardContent></Card>)}
            </div>
          </div>
        </section>

        <section className="pb-20">
          <div className="container"><div className="industrial-card rounded-[2rem] bg-primary p-8 text-primary-foreground md:p-12"><div className="grid gap-6 md:grid-cols-[1fr_auto]"><div><ShieldCheck className="mb-4 h-9 w-9" /><h2 className="display-font text-3xl font-bold">Proje için hızlı teklif almak ister misiniz?</h2><p className="mt-3 opacity-85">Ürün, ölçü ve renk bilgisini paylaşın; üretime uygun şekilde geri dönüş yapalım.</p></div><a href={`https://wa.me/${company.whatsapp}`}><Button size="lg" variant="secondary" className="h-full min-h-14 px-8 font-bold">WhatsApp’tan Yaz</Button></a></div></div></div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
'''

files['client/src/pages/Catalog.tsx'] = r'''import { useState } from "react";
import { Link } from "wouter";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { products, categories } from "@/data/brandaContent";
import { ChevronRight, Search, SlidersHorizontal } from "lucide-react";
import { motion } from "framer-motion";

export default function Catalog() {
  const [selectedCategory, setSelectedCategory] = useState<string>('Tümü');
  const [search, setSearch] = useState('');
  const filtered = products.filter((product) => (selectedCategory === 'Tümü' || product.category === selectedCategory) && (search.trim() === '' || `${product.name} ${product.shortDescription} ${product.category}`.toLowerCase().includes(search.toLowerCase())));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container">
          <div className="mb-10 max-w-3xl"><Badge className="mb-3 bg-primary/12 text-primary">Branda Ürünleri</Badge><h1 className="display-font text-4xl font-bold md:text-6xl">Uygun ürünleri seçin, ölçünüze göre tasarlayın.</h1><p className="mt-4 text-muted-foreground">Katalog artık üyelik gerektirmez. PVC, şeffaf, mesh, kamyon, gölgelik ve reklam brandaları doğrudan tasarım editörüne bağlanır.</p></div>
          <div className="industrial-card mb-8 rounded-3xl p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
              <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="PVC, şeffaf, kamyon, reklam..." value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
              <div className="flex flex-wrap gap-2"><Button variant={selectedCategory === 'Tümü' ? 'default' : 'outline'} size="sm" onClick={() => setSelectedCategory('Tümü')}>Tümü</Button>{categories.map((category) => <Button key={category} variant={selectedCategory === category ? 'default' : 'outline'} size="sm" onClick={() => setSelectedCategory(category)}>{category}</Button>)}</div>
            </div>
          </div>
          <div className="mb-5 flex items-center gap-2 text-sm text-muted-foreground"><SlidersHorizontal className="h-4 w-4" /> {filtered.length} ürün listeleniyor</div>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((product, index) => (
              <motion.div key={product.slug} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
                <Card className="industrial-card h-full overflow-hidden transition hover:-translate-y-1 hover:border-primary/50">
                  <Link href={`/katalog/${product.slug}`}>
                    <div className="cursor-pointer">
                      <div className="relative h-44 overflow-hidden bg-slate-950 p-6"><div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_0%,rgba(249,115,22,.3),transparent_55%)]" /><div className="cloth-wave wave-edge relative h-full rounded-2xl" style={{ background: `linear-gradient(135deg, ${product.colors[0]}, ${product.colors[1] || '#111827'})` }} />{product.isFeatured && <Badge className="absolute left-4 top-4 bg-primary text-primary-foreground">Öne Çıkan</Badge>}</div>
                      <CardContent className="p-5"><Badge variant="outline" className="mb-3">{product.category}</Badge><h3 className="display-font text-2xl font-bold">{product.name}</h3><p className="mt-2 min-h-12 text-sm leading-6 text-muted-foreground">{product.shortDescription}</p><div className="mt-5 flex items-center justify-between"><div><div className="text-xs text-muted-foreground">m² başına</div><div className="text-2xl font-bold text-primary">{product.pricePerSqm.toLocaleString('tr-TR')} ₺</div></div><Button size="sm" variant="outline" className="bg-card/60">İncele <ChevronRight className="ml-1 h-4 w-4" /></Button></div></CardContent>
                    </div>
                  </Link>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
'''

files['client/src/pages/ProductDetail.tsx'] = r'''import { useParams, Link } from "wouter";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { products } from "@/data/brandaContent";
import { ArrowRight, CheckCircle, ChevronLeft, Palette, Ruler } from "lucide-react";

export default function ProductDetail() {
  const params = useParams<{ slug: string }>();
  const product = products.find((item) => item.slug === params.slug);

  if (!product) {
    return <div className="min-h-screen bg-background text-foreground"><Navbar /><div className="container pt-32 text-center"><p className="text-muted-foreground">Ürün bulunamadı.</p><Link href="/katalog"><Button className="mt-4">Kataloğa Dön</Button></Link></div></div>;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container">
          <div className="mb-8 flex items-center gap-2 text-sm text-muted-foreground"><Link href="/katalog"><span className="cursor-pointer hover:text-primary">Ürünler</span></Link><ChevronLeft className="h-4 w-4 rotate-180" /><span className="text-foreground">{product.name}</span></div>
          <div className="grid gap-12 lg:grid-cols-[.95fr_1.05fr]">
            <div className="industrial-card relative overflow-hidden rounded-[2rem] bg-slate-950 p-8"><div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(249,115,22,.25),transparent_55%)]" /><div className="cloth-wave wave-edge relative aspect-[4/2.35] rounded-3xl border-4 border-black/30" style={{ background: `linear-gradient(135deg, ${product.colors[0]}, ${product.colors[1] || '#111827'})` }}><div className="absolute inset-x-10 top-6 h-2 rounded-full bg-white/20" /><div className="absolute inset-x-8 bottom-6 h-2 rounded-full bg-black/20" /></div></div>
            <div>
              <Badge className="mb-4 bg-primary/12 text-primary">{product.category}</Badge>
              <h1 className="display-font text-4xl font-bold md:text-6xl">{product.name}</h1>
              <div className="mt-5 flex items-baseline gap-3"><span className="text-4xl font-bold text-primary">{product.pricePerSqm.toLocaleString('tr-TR')} ₺</span><span className="text-muted-foreground">/ m² başlangıç</span></div>
              <p className="mt-6 text-lg leading-8 text-muted-foreground">{product.description}</p>
              <Card className="industrial-card mt-6"><CardContent className="p-5"><h3 className="mb-3 flex items-center gap-2 font-bold"><Ruler className="h-4 w-4 text-primary" /> Ölçü Aralığı</h3><div className="grid grid-cols-2 gap-4 text-sm text-muted-foreground"><div><b className="text-foreground">Genişlik:</b> {product.minWidth}m - {product.maxWidth}m</div><div><b className="text-foreground">Yükseklik:</b> {product.minHeight}m - {product.maxHeight}m</div></div></CardContent></Card>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">{product.features.map((feature) => <div key={feature} className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle className="h-4 w-4 text-primary" /> {feature}</div>)}</div>
              <div className="mt-6"><h3 className="mb-2 font-bold">Kullanım Alanları</h3><div className="flex flex-wrap gap-2">{product.applications.map((item) => <Badge key={item} variant="outline">{item}</Badge>)}</div></div>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row"><Link href={`/tasarim-editoru/${product.slug}`}><Button size="lg" className="bg-primary text-primary-foreground hover:bg-primary/90"><Palette className="mr-2 h-5 w-5" /> Editörde Tasarla <ArrowRight className="ml-2 h-5 w-5" /></Button></Link><Link href="/iletisim"><Button size="lg" variant="outline" className="bg-card/60">Teklif Al</Button></Link></div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
'''

files['client/src/pages/Blog.tsx'] = r'''import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { blogPosts } from "@/data/brandaContent";
import { CalendarDays, Clock, SearchCheck } from "lucide-react";

export default function Blog() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container">
          <div className="mb-10 max-w-3xl"><Badge className="mb-3 bg-primary/12 text-primary">Blog / Haber</Badge><h1 className="display-font text-4xl font-bold md:text-6xl">Branda seçimi, ölçü alma ve bakım rehberleri</h1><p className="mt-4 text-muted-foreground">Bu bölüm siteyi arama motorlarında güçlendirmek için hazırlandı. Yeni haberler ve rehber yazıları aynı yapı çoğaltılarak eklenebilir.</p></div>
          <div className="grid gap-6 lg:grid-cols-3">
            {blogPosts.map((post) => (
              <Card key={post.slug} className="industrial-card h-full"><CardContent className="p-6"><SearchCheck className="mb-5 h-8 w-8 text-primary" /><div className="mb-3 flex gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" /> {post.date}</span><span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {post.readTime}</span></div><h2 className="display-font text-2xl font-bold">{post.title}</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">{post.excerpt}</p><div className="mt-5 flex flex-wrap gap-2">{post.tags.map((tag) => <Badge key={tag} variant="outline">{tag}</Badge>)}</div></CardContent></Card>
            ))}
          </div>
          <div className="industrial-card mt-10 rounded-3xl p-6"><h2 className="display-font text-2xl font-bold">SEO için nasıl yeni yazı eklenir?</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Yeni blog yazıları için <b>client/src/data/brandaContent.ts</b> dosyasındaki <b>blogPosts</b> listesine başlık, açıklama, tarih ve etiket eklemeniz yeterlidir. Kod bilgisi az olan kullanıcılar için içerik tek dosyada tutuldu.</p></div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
'''

files['client/src/pages/Contact.tsx'] = r'''import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { company } from "@/data/brandaContent";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";

export default function Contact() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
          <div><h1 className="display-font text-4xl font-bold md:text-6xl">Branda teklifi ve proje danışmanlığı</h1><p className="mt-5 text-lg leading-8 text-muted-foreground">Ölçü, renk, kullanım alanı ve montaj detaylarını paylaşın. Giriş yapmadan hızlıca teklif isteyebilirsiniz.</p><div className="mt-8 space-y-4"><div className="flex gap-3"><Phone className="h-5 w-5 text-primary" /> {company.phone}</div><div className="flex gap-3"><Mail className="h-5 w-5 text-primary" /> {company.email}</div><div className="flex gap-3"><MapPin className="h-5 w-5 text-primary" /> {company.address}</div></div><a href={`https://wa.me/${company.whatsapp}`}><Button className="mt-8 bg-primary text-primary-foreground"><MessageCircle className="mr-2 h-5 w-5" /> WhatsApp’tan Hızlı Yaz</Button></a></div>
          <Card className="industrial-card"><CardContent className="p-6"><h2 className="display-font mb-5 text-2xl font-bold">Teklif Formu</h2><div className="grid gap-4"><Input placeholder="Ad Soyad" /><Input placeholder="Telefon" /><Input placeholder="Ürün tipi: PVC / şeffaf / kamyon..." /><Input placeholder="Yaklaşık ölçü: örn. 3 x 2 metre" /><Textarea placeholder="Kullanım alanı, renk, montaj ve teslimat notları" rows={6} /><Button className="bg-primary text-primary-foreground">Form Bilgilerini Hazırla</Button><p className="text-xs text-muted-foreground">Not: Bu statik form demo olarak bırakıldı. Hosting sonrası Formspree, Netlify Forms veya kendi PHP/Node form sisteminize bağlanabilir.</p></div></CardContent></Card>
        </div>
      </main>
      <Footer />
    </div>
  );
}
'''

files['client/src/pages/Designer.tsx'] = r'''import { useMemo, useState } from "react";
import { useParams, Link } from "wouter";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import { useCartStore } from "@/stores/cartStore";
import { products } from "@/data/brandaContent";
import { ChevronLeft, ChevronRight, Download, Minus, Plus, ShoppingCart, Waves } from "lucide-react";

const colorOptions = [
  { name: 'Kırmızı', value: '#dc2626' },
  { name: 'Turuncu', value: '#f97316' },
  { name: 'Lacivert', value: '#1d4ed8' },
  { name: 'Yeşil', value: '#15803d' },
  { name: 'Siyah', value: '#111827' },
  { name: 'Beyaz', value: '#f8fafc' },
];

export default function Designer() {
  const params = useParams<{ slug?: string }>();
  const initialProduct = products.find((item) => item.slug === params.slug) ?? products[0];
  const [productSlug, setProductSlug] = useState(initialProduct.slug);
  const [width, setWidth] = useState(3);
  const [height, setHeight] = useState(2);
  const [quantity, setQuantity] = useState(1);
  const [color, setColor] = useState(initialProduct.colors[0]);
  const [text, setText] = useState('ÖMÜR BRANDA');
  const [opacity, setOpacity] = useState(100);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const addItem = useCartStore((state) => state.addItem);

  const product = products.find((item) => item.slug === productSlug) ?? products[0];
  const area = Number((width * height).toFixed(2));
  const total = Math.max(1, Math.round(area * product.pricePerSqm * quantity));
  const previewTextColor = color === '#f8fafc' ? '#111827' : '#ffffff';

  const designData = useMemo(() => ({ product: product.name, width, height, color, text, opacity, quantity, area, total }), [product.name, width, height, color, text, opacity, quantity, area, total]);

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(designData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `branda-tasarim-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.globalAlpha = opacity / 100;
    ctx.beginPath();
    ctx.moveTo(220, 210);
    for (let x = 220; x <= 1060; x += 70) ctx.lineTo(x, 210 + Math.sin((x - 220) / 70) * 18);
    ctx.lineTo(1060, 510);
    for (let x = 1060; x >= 220; x -= 70) ctx.lineTo(x, 510 + Math.sin((x - 220) / 70) * 12);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.fillStyle = previewTextColor;
    ctx.font = 'bold 74px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 640, 370);
    ctx.font = '28px sans-serif';
    ctx.fillText(`${product.name} • ${width}m x ${height}m • ${area} m²`, 640, 430);
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `branda-onizleme-${Date.now()}.png`;
    link.click();
  };

  const addToCart = () => {
    addItem({ productId: product.id, productName: product.name, quantity, unitPrice: Math.round(area * product.pricePerSqm), width: String(width), height: String(height), color, material: product.materials[0], customText: text, designData });
    toast.success('Tasarım sepete eklendi.');
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-20">
        <div className="border-b border-border/70 bg-card/50">
          <div className="container flex min-h-20 flex-col justify-between gap-3 py-4 lg:flex-row lg:items-center"><div><div className="text-xs uppercase tracking-[0.25em] text-primary">Girişsiz Tasarım Editörü</div><h1 className="display-font text-2xl font-bold">Özel Branda Tasarımı</h1></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={downloadPng} className="bg-card/70"><Download className="mr-2 h-4 w-4" /> Görseli İndir</Button><Button variant="outline" onClick={downloadJson} className="bg-card/70">JSON İndir</Button></div></div>
        </div>

        <div className="grid min-h-[calc(100vh-160px)] grid-cols-1 lg:grid-cols-[auto_1fr_auto]">
          <aside className={`${leftOpen ? 'w-full lg:w-[360px]' : 'w-full lg:w-14'} border-b border-border bg-card/70 lg:border-b-0 lg:border-r transition-all`}>
            <button className="flex w-full items-center justify-between border-b border-border p-4 text-sm font-bold" onClick={() => setLeftOpen((value) => !value)}><span>{leftOpen ? 'Tasarım Ayarları' : ''}</span>{leftOpen ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>
            {leftOpen && <div className="space-y-6 p-5">
              <div><Label>Ürün</Label><Select value={productSlug} onValueChange={(value) => { setProductSlug(value); const next = products.find((item) => item.slug === value); if (next) setColor(next.colors[0]); }}><SelectTrigger className="mt-2"><SelectValue /></SelectTrigger><SelectContent>{products.map((item) => <SelectItem key={item.slug} value={item.slug}>{item.name}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid grid-cols-2 gap-3"><div><Label>Genişlik (m)</Label><Input type="number" min="0.5" step="0.1" value={width} onChange={(e) => setWidth(Number(e.target.value) || 1)} className="mt-2" /></div><div><Label>Yükseklik (m)</Label><Input type="number" min="0.5" step="0.1" value={height} onChange={(e) => setHeight(Number(e.target.value) || 1)} className="mt-2" /></div></div>
              <div><Label>Yazı</Label><Input value={text} onChange={(e) => setText(e.target.value)} className="mt-2" /></div>
              <div><Label>Renk</Label><div className="mt-3 flex flex-wrap gap-2">{colorOptions.map((item) => <button key={item.value} title={item.name} onClick={() => setColor(item.value)} className={`h-9 w-9 rounded-full border-2 ${color === item.value ? 'border-primary ring-2 ring-primary/40' : 'border-border'}`} style={{ background: item.value }} />)}</div></div>
              <div><div className="mb-2 flex justify-between text-sm"><Label>Opaklık</Label><span>{opacity}%</span></div><Slider value={[opacity]} min={35} max={100} step={1} onValueChange={(value) => setOpacity(value[0] ?? 100)} /></div>
            </div>}
          </aside>

          <section className="relative flex min-h-[58vh] items-center justify-center overflow-hidden bg-slate-950 p-6 lg:min-h-0">
            <div className="absolute inset-0 hero-grid opacity-60" />
            <div className="absolute left-5 top-5 rounded-full border border-white/10 bg-black/35 px-3 py-2 text-xs text-white/75"><Waves className="mr-1 inline h-3 w-3" /> Gerçek kumaş hissi için sallanma efekti aktif</div>
            <div className="relative w-full max-w-3xl">
              <div className="cloth-wave wave-edge relative mx-auto aspect-[4/2.2] rounded-3xl border-4 border-black/35 shadow-2xl" style={{ background: `linear-gradient(135deg, ${color}, #111827)`, opacity: opacity / 100 }}>
                <div className="absolute inset-x-8 top-6 h-2 rounded-full bg-white/25" />
                <div className="absolute inset-x-6 bottom-5 h-2 rounded-full bg-black/25" />
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center" style={{ color: previewTextColor }}><div className="display-font text-4xl font-bold drop-shadow md:text-6xl">{text}</div><div className="mt-3 text-sm font-bold tracking-[0.35em] opacity-80">{product.name.toUpperCase()}</div></div>
                {[0,1,2,3].map((i) => <span key={i} className={`absolute h-3 w-3 rounded-full border border-black/40 bg-white/60 ${i === 0 ? 'left-3 top-3' : i === 1 ? 'right-3 top-3' : i === 2 ? 'bottom-3 left-3' : 'bottom-3 right-3'}`} />)}
              </div>
            </div>
          </section>

          <aside className={`${rightOpen ? 'w-full lg:w-[330px]' : 'w-full lg:w-14'} border-t border-border bg-card/80 lg:border-l lg:border-t-0 transition-all`}>
            <button className="flex w-full items-center justify-between border-b border-border p-4 text-sm font-bold" onClick={() => setRightOpen((value) => !value)}><span>{rightOpen ? 'Sipariş Özeti' : ''}</span>{rightOpen ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}</button>
            {rightOpen && <div className="flex h-full flex-col p-5"><div className="space-y-3 text-sm text-muted-foreground"><div className="flex justify-between"><span>Ürün</span><b className="text-foreground">{product.name}</b></div><div className="flex justify-between"><span>Boyut</span><b className="text-foreground">{width} x {height} m</b></div><div className="flex justify-between"><span>Alan</span><b className="text-foreground">{area} m²</b></div><div className="flex justify-between"><span>Birim</span><b className="text-foreground">{product.pricePerSqm} ₺ / m²</b></div></div><div className="my-6 border-t border-border" /><div><Label>Adet</Label><div className="mt-2 flex items-center justify-between rounded-xl border border-border bg-background/60 p-2"><Button variant="ghost" size="icon" onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus className="h-4 w-4" /></Button><b>{quantity}</b><Button variant="ghost" size="icon" onClick={() => setQuantity(quantity + 1)}><Plus className="h-4 w-4" /></Button></div></div><div className="mt-auto pt-8"><div className="mb-4 text-sm text-muted-foreground">Toplam Tutar</div><div className="mb-5 text-4xl font-bold text-primary">{total.toLocaleString('tr-TR')} ₺</div><Button onClick={addToCart} className="w-full bg-primary text-primary-foreground hover:bg-primary/90"><ShoppingCart className="mr-2 h-5 w-5" /> Sepete Ekle</Button><Link href="/sepet"><Button variant="ghost" className="mt-2 w-full">Sepete Git</Button></Link></div></div>}
          </aside>
        </div>
      </main>
    </div>
  );
}
'''

files['README_KOLAY_KURULUM.md'] = r'''# Ömür Branda Sitesi Kolay Kurulum Notları

Bu proje kullanıcının gönderdiği özgün ZIP projesi içinde düzenlenmiştir. Altyapı **React + TypeScript + Vite + Tailwind CSS** kullanır. Yani klasik tek dosyalı HTML/CSS/JS değildir; fakat hosting’e atılacak çıktı statik dosyalardan oluşur.

## Hızlı Çalıştırma

```bash
pnpm install
pnpm dev
```

## Yayına Hazır Build

```bash
pnpm build
```

Build sonrası statik site çıktısı `dist/public` klasörüne oluşur. cPanel, Netlify, Vercel veya klasik hosting kullanıyorsanız asıl yayına koyacağınız klasör genelde burasıdır.

## Kolay İçerik Düzenleme

Ürünler, blog yazıları ve firma bilgileri tek dosyada toplandı:

```text
client/src/data/brandaContent.ts
```

Bu dosyada ürün adı, fiyat, açıklama, telefon, WhatsApp ve blog başlıklarını değiştirebilirsiniz.

## Yapılan Ana Değişiklikler

| Alan | Değişiklik |
|---|---|
| Giriş yap | Navbar ve müşteri akışından kaldırıldı. Kullanıcılar girişsiz ürün seçip tasarım yapabilir. |
| Ürünler | PVC, şeffaf, mesh, kamyon, gölgelik ve reklam brandası eklendi. |
| Tasarım editörü | Header/panel çakışmaları azaltıldı; sol/sağ paneller açılır kapanır yapıldı. |
| Branda ön izlemesi | Sabit dönme yerine kumaş hissi veren sallanma/dalgalanma animasyonu eklendi. |
| İndirme | PNG görsel ve JSON tasarım indirme butonları eklendi. |
| SEO | Ana sayfa meta bilgileri, ürün içerikleri, blog/haber ve iletişim sayfası güçlendirildi. |

## HTML/CSS/JS’e Çevirmek Gerekir mi?

Bu yapı, doğrudan HTML/CSS/JS’e göre biraz daha profesyoneldir ve sayfaları yönetmeyi kolaylaştırır. Kodlara müdahale etmek zor gelirse en pratik çözüm, ürün ve firma bilgilerinin bulunduğu `brandaContent.ts` dosyasını düzenlemektir. Tamamen düz HTML/CSS/JS’e çevirmek mümkündür; ancak sepet, editör ve ürün detayları gibi alanlarda bakım zorlaşabilir.
'''

# Apply files
for rel, content in files.items():
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding='utf-8')

# Update todo if exists
(root / 'todo.md').write_text('# Özgün ZIP Projesi Üzerinde Yapılanlar\n\n| Durum | İş | Not |\n|---|---|---|\n| [x] | Giriş yap / üyelik bağlantıları kaldırıldı | Navbar ve ana rota akışı girişsiz hale getirildi. |\n| [x] | Ana sayfa yenilendi | Branda üretimi, özel ölçü, hızlı tasarım ve teklif akışı öne çıkarıldı. |\n| [x] | Ürünler düzenlendi | PVC, şeffaf, mesh, kamyon, gölgelik ve reklam brandası eklendi. |\n| [x] | Blog/haber ve iletişim eklendi | SEO rehberleri ve teklif iletişim sayfası hazırlandı. |\n| [x] | Tasarım editörü sadeleştirildi | Header/panel çakışması azaltıldı, açılır kapanır paneller eklendi. |\n| [x] | Sallanan branda efekti eklendi | CSS tabanlı kumaş/dalga animasyonu ile gerçekçi ön izleme sağlandı. |\n| [x] | Kolay kurulum belgesi eklendi | README_KOLAY_KURULUM.md dosyası hazırlandı. |\n', encoding='utf-8')

print(f'Applied {len(files)} files into original uploaded project: {root}')
