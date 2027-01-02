import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatPrice, getOrderStatus } from "@/lib/orderStatus";
import { Bot, CheckCircle, Eye, Search, Users, ChevronRight, Clock, Mail, Package, TrendingUp, Truck } from "lucide-react";

type Count = { name: string; count: number };

function CountList({ title, items, empty }: { title: string; items: Count[]; empty: string }) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.name} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="truncate">{item.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{item.count}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-muted">
                <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(item.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TrafficCard() {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = trpc.admin.traffic.useQuery({ days });
  const maxViews = Math.max(1, ...(data?.days.map((day) => day.views) ?? [1]));
  const totals = [
    { label: "Sayfa görüntüleme", value: data?.totals.views ?? 0, icon: Eye },
    { label: "Ziyaretçi (günlük tekil)", value: data?.totals.visitors ?? 0, icon: Users },
    { label: "Arama / yapay zekadan gelen", value: data?.totals.fromSearch ?? 0, icon: Search },
    { label: "Robot taraması", value: data?.totals.bots ?? 0, icon: Bot },
  ];

  return (
    <Card className="border-border bg-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="text-base">
          <h2>Ziyaretler ve görünürlük</h2>
        </CardTitle>
        <div className="flex gap-2" role="group" aria-label="Dönem">
          {[7, 30, 90].map((option) => (
            <Button
              key={option}
              size="sm"
              variant={days === option ? "default" : "outline"}
              aria-pressed={days === option}
              onClick={() => setDays(option)}
            >
              {option} gün
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-8">
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            İstatistikler yüklenemedi: {error.message}
          </p>
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {totals.map((item) => (
                <li key={item.label} className="rounded-xl border border-border p-4">
                  <item.icon className="mb-2 h-4 w-4 text-primary" aria-hidden="true" />
                  <div className="display-font text-2xl font-bold tabular-nums">{isLoading ? "…" : item.value}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{item.label}</div>
                </li>
              ))}
            </ul>

            {data && (
              <>
                <div>
                  <h3 className="mb-3 text-sm font-semibold">Günlük sayfa görüntüleme</h3>
                  <div className="flex h-28 items-end gap-px" role="img" aria-label={`Son ${days} günde toplam ${data.totals.views} sayfa görüntüleme`}>
                    {data.days.map((day) => (
                      <div
                        key={day.day}
                        title={`${formatDate(day.day)}: ${day.views} görüntüleme, ${day.visitors} ziyaretçi, ${day.bots} robot`}
                        className="flex-1 rounded-t bg-primary/80 hover:bg-primary"
                        style={{ height: `${Math.max(2, (day.views / maxViews) * 100)}%`, opacity: day.views ? 1 : 0.25 }}
                      />
                    ))}
                  </div>
                  <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                    <span>{formatDate(data.days[0]?.day)}</span>
                    <span>Bugün</span>
                  </div>
                </div>

                <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-4">
                  <CountList title="En çok gezilen sayfalar" items={data.topPages} empty="Henüz kayıt yok." />
                  <CountList title="Ziyaretçiler nereden geldi" items={data.sources} empty="Henüz kayıt yok." />
                  <CountList title="Siteyi tarayan robotlar" items={data.bots} empty="Henüz robot ziyareti yok." />
                  <CountList title="Arama motorlarının okuduğu sayfalar" items={data.botPages} empty="Henüz kayıt yok." />
                </div>
                <p className="text-xs text-muted-foreground">
                  Sayım bu bölüm eklendiği günden itibaren başlar. Çerez kullanılmaz, IP adresi saklanmaz. Google'daki sıralama
                  ve gösterim sayıları için Google Search Console gerekir.
                </p>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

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

      <TrafficCard />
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
