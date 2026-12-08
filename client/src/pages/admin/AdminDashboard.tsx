import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatPrice, getOrderStatus } from "@/lib/orderStatus";
import { CheckCircle, ChevronRight, Clock, Mail, Package, TrendingUp, Truck } from "lucide-react";

function DashboardContent() {
  const { data: stats, isLoading: statsLoading } = trpc.admin.stats.useQuery();
  const { data: recentOrders, isLoading: ordersLoading, error } = trpc.admin.recentOrders.useQuery();
  const { data: messages } = trpc.admin.messages.useQuery();
  const unreadMessages = messages?.filter((message) => !message.isRead).length ?? 0;

  const cards = [
    { label: "Toplam Sipariş", value: stats?.totalOrders ?? 0, icon: Package },
    { label: "Bekleyen", value: stats?.pendingOrders ?? 0, icon: Clock },
    { label: "Ödenen", value: stats?.paidOrders ?? 0, icon: CheckCircle },
    { label: "Kargoda", value: stats?.shippedOrders ?? 0, icon: Truck },
    { label: "Toplam Ciro", value: formatPrice(stats?.totalRevenue ?? 0), icon: TrendingUp },
  ];

  return (
    <div className="space-y-8">
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {cards.map((card) => (
          <li key={card.label}>
            <Card className="h-full border-border bg-card">
              <CardContent>
                <card.icon className="mb-3 h-5 w-5 text-primary" aria-hidden="true" />
                <div className="display-font text-2xl font-bold">{statsLoading ? "…" : card.value}</div>
                <div className="mt-1 text-xs text-muted-foreground">{card.label}</div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      {unreadMessages > 0 && (
        <Link
          href="/yonetim/mesajlar"
          className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-sm font-semibold text-primary"
        >
          <span className="flex items-center gap-2">
            <Mail className="h-4 w-4" aria-hidden="true" /> {unreadMessages} okunmamış mesaj var
          </span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}

      <Card className="border-border bg-card">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">
            <h2>Son Siparişler</h2>
          </CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link href="/yonetim/siparisler">Tüm Siparişler</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              Siparişler yüklenemedi: {error.message}
            </p>
          ) : ordersLoading ? (
            <div className="space-y-2" role="status" aria-label="Siparişler yükleniyor">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-14 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : !recentOrders || recentOrders.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Henüz sipariş yok.</p>
          ) : (
            <ul className="divide-y divide-border">
              {recentOrders.map((order) => {
                const status = getOrderStatus(order.status);
                return (
                  <li key={order.id}>
                    <Link
                      href={`/yonetim/siparis/${order.id}`}
                      className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-muted/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">
                          {order.orderNumber} · {order.customerName}
                        </div>
                        <div className="text-xs text-muted-foreground">{formatDate(order.createdAt, true)}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-sm font-bold text-primary">{formatPrice(order.totalAmount)}</span>
                        <Badge className={status.className}>{status.label}</Badge>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminDashboard() {
  return (
    <DashboardLayout title="Genel Bakış">
      <DashboardContent />
    </DashboardLayout>
  );
}
