import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { Package, ChevronRight, ShoppingBag, Clock, Truck, CheckCircle, XCircle } from "lucide-react";

const statusConfig: Record<string, { label: string; color: string }> = {
  pending: { label: "Beklemede", color: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" },
  paid: { label: "Ödendi", color: "bg-green-500/10 text-green-400 border-green-500/20" },
  confirmed: { label: "Onaylandı", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  production: { label: "Üretimde", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
  shipped: { label: "Kargoda", color: "bg-orange-500/10 text-orange-400 border-orange-500/20" },
  delivered: { label: "Teslim Edildi", color: "bg-green-500/10 text-green-400 border-green-500/20" },
  cancelled: { label: "İptal Edildi", color: "bg-red-500/10 text-red-400 border-red-500/20" },
};

export default function MyOrders() {
  const { isAuthenticated } = useAuth();
  const { data: orders, isLoading } = trpc.orders.myOrders.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <div className="pt-24 pb-16 container">
          <div className="max-w-md mx-auto text-center py-20">
            <div className="w-20 h-20 rounded-full bg-card border border-border flex items-center justify-center mx-auto mb-6">
              <Package className="w-10 h-10 text-muted-foreground" />
            </div>
            <h2 className="text-2xl font-bold mb-3">Giriş Gerekli</h2>
            <p className="text-muted-foreground mb-6">
              Siparişlerinizi görüntülemek için giriş yapmanız gerekiyor.
            </p>
            <Button
              className="bg-primary text-primary-foreground hover:bg-primary/90 glow-gold"
              onClick={() => window.location.href = getLoginUrl()}
            >
              Giriş Yap
            </Button>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="container max-w-3xl">
          <div className="mb-8">
            <h1 className="text-3xl font-black font-['Montserrat'] mb-2">
              Siparişlerim
            </h1>
            <p className="text-muted-foreground">Tüm sipariş geçmişiniz</p>
          </div>

          {isLoading ? (
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-24 bg-card rounded-xl animate-pulse" />
              ))}
            </div>
          ) : orders && orders.length > 0 ? (
            <div className="space-y-4">
              {orders.map(order => {
                const status = statusConfig[order.status] || statusConfig.pending;
                return (
                  <Link key={order.id} href={`/siparis/${order.orderNumber}`}>
                    <Card className="bg-card border-border card-hover cursor-pointer">
                      <CardContent className="p-5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                              <Package className="w-6 h-6 text-primary" />
                            </div>
                            <div>
                              <div className="font-semibold">#{order.orderNumber}</div>
                              <div className="text-xs text-muted-foreground">
                                {new Date(order.createdAt).toLocaleDateString("tr-TR")}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <div className="font-bold text-primary">
                                {parseFloat(String(order.totalAmount)).toLocaleString("tr-TR")} ₺
                              </div>
                              <Badge className={`${status.color} text-xs`}>
                                {status.label}
                              </Badge>
                            </div>
                            <ChevronRight className="w-4 h-4 text-muted-foreground" />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-20">
              <div className="w-20 h-20 rounded-full bg-card border border-border flex items-center justify-center mx-auto mb-6">
                <ShoppingBag className="w-10 h-10 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-bold mb-3">Henüz Siparişiniz Yok</h2>
              <p className="text-muted-foreground mb-6">
                İlk brandanızı tasarlayın ve sipariş verin!
              </p>
              <Link href="/tasarim-editoru">
                <Button className="bg-primary text-primary-foreground hover:bg-primary/90 glow-gold">
                  Hemen Tasarla
                </Button>
              </Link>
            </div>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
}
