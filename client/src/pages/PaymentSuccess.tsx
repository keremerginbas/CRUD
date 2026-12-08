import { useEffect } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { CheckCircle, Package, Home, ShieldCheck, MessageCircle } from "lucide-react";
import { useCartStore } from "@/stores/cartStore";
import { motion } from "framer-motion";

export default function PaymentSuccess() {
  const clearCart = useCartStore(s => s.clearCart);
  const orderNumber = new URLSearchParams(window.location.search).get("order");

  useEffect(() => {
    clearCart();
  }, [clearCart]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16 container">
        <div className="max-w-lg mx-auto text-center py-16">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 15 }}
            className="w-24 h-24 rounded-full bg-green-500/10 border border-green-500/30 flex items-center justify-center mx-auto mb-6"
          >
            <CheckCircle className="w-12 h-12 text-green-400" />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <h1 className="text-3xl font-black font-['Montserrat'] mb-3">
              Brandan ödemeniz <span className="text-gold-gradient">alındı!</span>
            </h1>
            <p className="text-muted-foreground mb-8">
              PayTR ödeme bildirimi alındıktan sonra siparişiniz üretim sırasına alınır.
              Sipariş ve tasarım bilgileriniz Brandan ekibi tarafından kontrol edilecektir.
            </p>

            <Card className="bg-card border-border mb-8 text-left">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-primary" />
                  <div>
                    <div className="font-semibold text-sm">Ödeme ve Sipariş Durumu</div>
                    <div className="text-xs text-muted-foreground">Ödeme sonucu PayTR bildirimiyle doğrulanır</div>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground">
                  Ölçüye özel üretimlerde Brandan ekibi gerekirse sizi arayarak ölçü, renk, baskı ve montaj detaylarını teyit eder. Kargo veya teslimat bilgileri sipariş sonrasında paylaşılır.
                </div>
              </CardContent>
            </Card>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              {orderNumber ? (
                <Link href={`/siparis/${orderNumber}`}>
                  <Button className="bg-primary text-primary-foreground hover:bg-primary/90 glow-gold">
                    <MessageCircle className="w-4 h-4 mr-2" />
                    Siparişi ve Görseli Gönder
                  </Button>
                </Link>
              ) : (
                <Link href="/siparislerim">
                  <Button className="bg-primary text-primary-foreground hover:bg-primary/90 glow-gold">
                    <Package className="w-4 h-4 mr-2" />
                    Siparişlerimi Gör
                  </Button>
                </Link>
              )}
              <Link href="/">
                <Button variant="outline" className="border-border">
                  <Home className="w-4 h-4 mr-2" />
                  Ana Sayfaya Dön
                </Button>
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
