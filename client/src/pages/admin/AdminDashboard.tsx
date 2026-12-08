import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import Navbar from "@/components/Navbar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { Package, ShoppingBag, TrendingUp, Users, ChevronRight, Clock, Truck, CheckCircle } from "lucide-react";

export default function AdminDashboard() {
  const { user, isAuthenticated } = useAuth();
  const { data: stats } = trpc.admin.stats.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === "admin",
  });
  const { data: recentOrders } = trpc.admin.recentOrders.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === "admin",
  });

  if (!isAuthenticated || user?.role !== "admin") {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <div className="pt-24 container text-center py-20">
          <h2 className="text-2xl font-bold mb-3">Erişim Reddedildi</h2>
          <p className="text-muted-foreground mb-6">Bu sayfaya erişim yetkiniz bulunmamaktadır.</p>
          <Link href="/">
            <Button>Ana Sayfaya Dön</Button>
          </Link>
        </div>
      </div>
    );
  }

  const statusConfig: Record<string, { label: string; color: string }> = {
    pending: { label: "Beklemede", color: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" },
    confirmed: { label: "Onaylandı", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
    production: { label: "Üretimde", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
    shipped: { label: "Kargoda", color: "bg-orange-500/10 text-orange-400 border-orange-500/20" },
    delivered: { label: "Teslim Edildi", color: "bg-green-500/10 text-green-400 border-green-500/20" },
    cancelled: { label: "İptal Edildi", color: "bg-red-500/10 text-red-400 border-red-500/20" },
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="container">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-3xl font-black font-['Montserrat'] mb-1">
                Admin <span className="text-gold-gradient">Paneli</span>
              </h1>
              <p className="text-muted-foreground">Brandan Yönetim Merkezi</p>
            </div>
            <div className="flex gap-2">
              <Link href="/admin/siparisler">
                <Button variant="outline" className="border-border">
                  Tüm Siparişler
                  <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </Link>
              <Link href="/admin/urunler">
                <Button className="bg-primary text-primary-foreground hover:bg-primary/90">
                  Ürün Yönetimi
                </Button>
              </Link>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {[
              {
                title: "Toplam Sipariş",
                value: stats?.totalOrders ?? 0,
                icon: <ShoppingBag className="w-5 h-5" />,
                color: "text-blue-400",
                bg: "bg-blue-500/10",
              },
              {
                title: "Bekleyen Siparişler",
                value: stats?.pendingOrders ?? 0,
                icon: <Clock className="w-5 h-5" />,
                color: "text-yellow-400",
                bg: "bg-yellow-500/10",
              },
              {
                title: "Kargodaki Siparişler",
                value: stats?.shippedOrders ?? 0,
                icon: <Truck className="w-5 h-5" />,
                color: "text-orange-400",
                bg: "bg-orange-500/10",
              },
              {
                title: "Toplam Gelir",
                value: `${(stats?.totalRevenue ?? 0).toLocaleString("tr-TR")} ₺`,
                icon: <TrendingUp className="w-5 h-5" />,
                color: "text-primary",
                bg: "bg-primary/10",
              },
            ].map((stat, i) => (
              <Card key={i} className="bg-card border-border">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm text-muted-foreground">{stat.title}</span>
                    <div className={`w-9 h-9 rounded-lg ${stat.bg} flex items-center justify-center ${stat.color}`}>
                      {stat.icon}
                    </div>
                  </div>
                  <div className={`text-2xl font-bold ${stat.color}`}>{stat.value}</div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Recent Orders */}
          <Card className="bg-card border-border">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Son Siparişler</CardTitle>
              <Link href="/admin/siparisler">
                <Button variant="ghost" size="sm" className="text-muted-foreground">
                  Tümünü Gör
                  <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {recentOrders && recentOrders.length > 0 ? (
                <div className="space-y-3">
                  {recentOrders.map(order => {
                    const status = statusConfig[order.status] || statusConfig.pending;
                    return (
                      <Link key={order.id} href={`/admin/siparisler/${order.id}`}>
                        <div className="flex items-center justify-between p-3 rounded-lg hover:bg-muted/30 cursor-pointer transition-colors">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
                              <Package className="w-4 h-4 text-primary" />
                            </div>
                            <div>
                              <div className="font-medium text-sm">#{order.orderNumber}</div>
                              <div className="text-xs text-muted-foreground">{order.customerName}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <div className="font-semibold text-sm text-primary">
                                {parseFloat(String(order.totalAmount)).toLocaleString("tr-TR")} ₺
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {new Date(order.createdAt).toLocaleDateString("tr-TR")}
                              </div>
                            </div>
                            <Badge className={`${status.color} text-xs`}>{status.label}</Badge>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Henüz sipariş yok</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
