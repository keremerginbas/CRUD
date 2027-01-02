import { lazy, Suspense, useEffect } from "react";
import { Route, Switch, useLocation } from "wouter";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import ErrorBoundary from "./components/ErrorBoundary";
import Seo from "./components/Seo";
import { ThemeProvider } from "./contexts/ThemeContext";
import { dismissPreloader } from "./lib/preloader";

// Her sayfa ayrı parça olarak yüklenir; three.js yalnızca tasarım editöründe indirilir.
const Home = lazy(() => import("./pages/Home"));
const Catalog = lazy(() => import("./pages/Catalog"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const Designer = lazy(() => import("./pages/Designer"));
const CardLanding = lazy(() => import("./pages/CardLanding"));
const CardDesigner = lazy(() => import("./pages/CardDesigner"));
const Cart = lazy(() => import("./pages/Cart"));
const Checkout = lazy(() => import("./pages/Checkout"));
const PaymentSuccess = lazy(() => import("./pages/PaymentSuccess"));
const PaymentFail = lazy(() => import("./pages/PaymentFail"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
const MyOrders = lazy(() => import("./pages/MyOrders"));
const Blog = lazy(() => import("./pages/Blog"));
const BlogPost = lazy(() => import("./pages/BlogPost"));
const Contact = lazy(() => import("./pages/Contact"));
const KVKK = lazy(() => import("./pages/KVKK"));
const Privacy = lazy(() => import("./pages/Privacy"));
const About = lazy(() => import("./pages/About"));
const Portfolio = lazy(() => import("./pages/Portfolio"));
const NotFound = lazy(() => import("./pages/NotFound"));
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminOrders = lazy(() => import("./pages/admin/AdminOrders"));
const AdminOrderDetail = lazy(() => import("./pages/admin/AdminOrderDetail"));
const AdminMessages = lazy(() => import("./pages/admin/AdminMessages"));
const AdminBlog = lazy(() => import("./pages/admin/AdminBlog"));

/** Sayfa değişince en üste anında dön (global yumuşak kaydırma burada devre dışı). */
// Kaynak (Google, doğrudan vb.) sekme başına bir kez bildirilir; sayfa yenilemek yeni giriş sayılmaz.
let firstView = (() => {
  try {
    if (sessionStorage.getItem("brandan:pv")) return false;
    sessionStorage.setItem("brandan:pv", "1");
  } catch {
    // Depolama kapalıysa her yükleme giriş sayılır.
  }
  return true;
})();

/** Ziyaret sayacına sayfa yolunu bildirir; çerez veya kişisel veri gönderilmez. */
function reportPageView(pathname: string) {
  if (pathname.startsWith("/yonetim")) return;
  const body = JSON.stringify({ p: pathname, r: firstView ? document.referrer : "", first: firstView });
  firstView = false;
  fetch("/api/pv", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(
    () => undefined
  );
}

function ScrollToTop() {
  const [pathname] = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    reportPageView(pathname);
  }, [pathname]);

  return null;
}

/**
 * İlk sayfa çizildiğinde açılış ekranını kapatır ve sık gezilen sayfaların
 * kodunu boşta indirir; böylece menü tıklamalarında yükleme çarkı görünmez.
 */
function AppReady() {
  useEffect(() => {
    dismissPreloader();
    const preload = () => {
      void import("./pages/Home");
      void import("./pages/Catalog");
      void import("./pages/ProductDetail");
      void import("./pages/Blog");
      void import("./pages/BlogPost");
      void import("./pages/Contact");
      void import("./pages/About");
      void import("./pages/Portfolio");
      void import("./pages/Cart");
      void import("./pages/CardLanding");
      void import("./pages/Designer");
    };
    const idle = window.requestIdleCallback ?? ((callback: () => void) => window.setTimeout(callback, 1500));
    idle(preload);
  }, []);
  return null;
}

function PageFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background" role="status" aria-live="polite">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary" />
      <span className="sr-only">Sayfa yükleniyor</span>
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/katalog" component={Catalog} />
        <Route path="/katalog/:slug" component={ProductDetail} />
        <Route path="/tasarim-editoru" component={Designer} />
        <Route path="/tasarim-editoru/:slug" component={Designer} />
        <Route path="/kartvizit" component={CardLanding} />
        <Route path="/kartvizit/tasarla" component={CardDesigner} />
        <Route path="/blog" component={Blog} />
        <Route path="/blog/:slug" component={BlogPost} />
        <Route path="/iletisim" component={Contact} />
        <Route path="/hakkimizda" component={About} />
        <Route path="/gecmis-calismalar" component={Portfolio} />
        <Route path="/kvkk" component={KVKK} />
        <Route path="/gizlilik" component={Privacy} />
        <Route path="/sepet" component={Cart} />
        <Route path="/odeme" component={Checkout} />
        <Route path="/odeme-basarili" component={PaymentSuccess} />
        <Route path="/odeme-basarisiz" component={PaymentFail} />
        <Route path="/siparislerim" component={MyOrders} />
        <Route path="/siparis/:orderNumber" component={OrderDetail} />
        <Route path="/yonetim/giris" component={AdminLogin} />
        <Route path="/yonetim" component={AdminDashboard} />
        <Route path="/yonetim/siparisler" component={AdminOrders} />
        <Route path="/yonetim/siparis/:id" component={AdminOrderDetail} />
        <Route path="/yonetim/mesajlar" component={AdminMessages} />
        <Route path="/yonetim/blog" component={AdminBlog} />
        <Route component={NotFound} />
      </Switch>
      <AppReady />
    </Suspense>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster richColors position="top-right" />
          <ScrollToTop />
          <Seo />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
