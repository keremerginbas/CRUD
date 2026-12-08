import { Toaster } from "@/components/ui/sonner";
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
import MyOrders from "./pages/MyOrders";
import Blog from "./pages/Blog";
import BlogPost from "./pages/BlogPost"; // 1. YENİ SAYFAMIZI İÇE AKTARDIK
import Contact from "./pages/Contact";
import KVKK from "./pages/KVKK";
import Privacy from "./pages/Privacy";
import About from "./pages/About";
import Portfolio from "./pages/Portfolio";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/katalog" component={Catalog} />
      <Route path="/katalog/:slug" component={ProductDetail} />
      <Route path="/tasarim-editoru" component={Designer} />
      <Route path="/tasarim-editoru/:slug" component={Designer} />
      
      <Route path="/blog" component={Blog} />
      <Route path="/blog/:slug" component={BlogPost} /> {/* 2. ROTAMIZI BURAYA EKLEDİK */}
      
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