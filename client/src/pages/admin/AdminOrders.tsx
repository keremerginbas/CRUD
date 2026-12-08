import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import Navbar from "@/components/Navbar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/_core/hooks/useAuth";
import { Package, Search, ChevronRight, ArrowLeft } from "lucide-react";

const statusConfig: Record<string, { label: string; color: string }> = {
  pending: { label: "Beklemede", color: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" },
  confirmed: { label: "Onaylandı", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  production: { label: "Üretimde", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
  shipped: { label: "Kargoda", color: "bg-orange-500/10 text-orange-400 border-orange-500/20" },
  delivered: { label: "Teslim Edildi", color: "bg-green-500/10 text-green-400 border-green-500/20" },
  cancelled: { label: "İptal Edildi", color: "bg-red-500/10 text-red-400 border-red-500/20" },
};

export default function AdminOrders() {
  const { user, isAuthenticated } = useAuth();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  const { data: orders, isLoading } = trpc.admin.allOrders.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === "admin",
  });

  if (!isAuthenticated || user?.role !== "admin") {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <div className="pt-24 container text-center py-20">
          <p className="text-muted-foreground">Erişim reddedildi.</p>
        </div>
      </div>
    );
  }

  const filtered = orders?.filter(o => {
    const matchSearch = search
      ? o.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
        o.customerName.toLowerCase().includes(search.toLowerCase()) ||
        o.customerEmail.toLowerCase().includes(search.toLowerCase())
      : true;
    const matchStatus = statusFilter ? o.status === statusFilter : true;
    return matchSearch && matchStatus;
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="container">
          <div className="flex items-center gap-3 mb-8">
            <Link href="/admin">
              <Button variant="ghost" size="sm" className="text-muted-foreground">
                <ArrowLeft className="w-4 h-4 mr-1" />
                Admin Panel
              </Button>
            </Link>
            <div className="h-4 w-px bg-border" />
            <h1 className="text-2xl font-black font-['Montserrat']">
              Sipariş <span className="text-gold-gradient">Yönetimi</span>
            </h1>
          </div>

          {/* Filters */}
          <div className="flex flex-col md:flex-row gap-4 mb-6">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Sipariş no, müşteri adı veya e-posta ara..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9 bg-card border-border"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button
                variant={statusFilter === null ? "default" : "outline"}
                size="sm"
                onClick={() => setStatusFilter(null)}
                className={statusFilter === null ? "bg-primary text-primary-foreground" : "border-border"}
              >
                Tümü
              </Button>
              {Object.entries(statusConfig).map(([key, val]) => (
                <Button
                  key={key}
                  variant={statusFilter === key ? "default" : "outline"}
                  size="sm"
                  onClick={() => setStatusFilter(key)}
                  className={statusFilter === key ? "bg-primary text-primary-foreground" : "border-border text-xs"}
                >
                  {val.label}
                </Button>
              ))}
            </div>
          </div>

          <Card className="bg-card border-border">
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-6 space-y-3">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="h-16 bg-muted rounded-lg animate-pulse" />
                  ))}
                </div>
              ) : filtered && filtered.length > 0 ? (
                <div className="divide-y divide-border">
                  {filtered.map(order => {
                    const status = statusConfig[order.status] || statusConfig.pending;
                    return (
                      <Link key={order.id} href={`/admin/siparisler/${order.id}`}>
                        <div className="flex items-center justify-between p-4 hover:bg-muted/20 cursor-pointer transition-colors">
                          <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                              <Package className="w-5 h-5 text-primary" />
                            </div>
                            <div>
                              <div className="font-semibold text-sm">#{order.orderNumber}</div>
                              <div className="text-xs text-muted-foreground">
                                {order.customerName} • {order.customerEmail}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right hidden md:block">
                              <div className="font-bold text-primary text-sm">
                                {parseFloat(String(order.totalAmount)).toLocaleString("tr-TR")} ₺
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {new Date(order.createdAt).toLocaleDateString("tr-TR")}
                              </div>
                            </div>
                            <Badge className={`${status.color} text-xs`}>{status.label}</Badge>
                            <ChevronRight className="w-4 h-4 text-muted-foreground" />
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-16 text-muted-foreground">
                  <Package className="w-10 h-10 mx-auto mb-3 opacity-20" />
                  <p>Sipariş bulunamadı</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
