import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { XCircle, RefreshCw, ShoppingCart, PhoneCall } from "lucide-react";
import { motion } from "framer-motion";

export default function PaymentFail() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16 container">
        <div className="max-w-lg mx-auto text-center py-16">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 15 }}
            className="w-24 h-24 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-6"
          >
            <XCircle className="w-12 h-12 text-red-400" />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <h1 className="text-3xl font-black font-['Montserrat'] mb-3">
              Brandan ödeme işlemi <span className="text-red-400">tamamlanamadı</span>
            </h1>
            <p className="text-muted-foreground mb-8">
              PayTR ödeme ekranı işlemi tamamlayamadı. Kart limitinizi, 3D Secure onayını veya bağlantınızı kontrol ederek yeniden deneyebilirsiniz.
              Sepetiniz korunur; isterseniz Brandan ekibiyle manuel sipariş için iletişime geçebilirsiniz.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link href="/odeme">
                <Button className="bg-primary text-primary-foreground hover:bg-primary/90 glow-gold">
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Tekrar Dene
                </Button>
              </Link>
              <Link href="/sepet">
                <Button variant="outline" className="border-border">
                  <ShoppingCart className="w-4 h-4 mr-2" />
                  Sepete Dön
                </Button>
              </Link>
              <Link href="/iletisim">
                <Button variant="outline" className="border-border">
                  <PhoneCall className="w-4 h-4 mr-2" />
                  Destek Al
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
