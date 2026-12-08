import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ORDER_STATUSES, formatDate, formatPrice, getOrderStatus, getPaymentStatus } from "@/lib/orderStatus";
import { ChevronRight, Search } from "lucide-react";

function OrdersContent() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const { data: orders, isLoading, error } = trpc.admin.allOrders.useQuery();

  const term = search.trim().toLocaleLowerCase("tr-TR");
  const filtered = (orders ?? []).filter((order) => {
    const matchesSearch =
      term === "" ||
      [order.orderNumber, order.customerName, order.customerEmail, order.customerPhone]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase("tr-TR").includes(term));
    const matchesStatus = statusFilter ? order.status === statusFilter : true;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="industrial-card space-y-4 rounded-2xl p-4">
        <div className="relative">
          <label htmlFor="order-search" className="sr-only">
            Siparişlerde ara
          </label>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id="order-search"
            type="search"
            placeholder="Sipariş no, müşteri adı, e-posta veya telefon"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Durum filtresi">
          <Button
            size="sm"
            variant={statusFilter === null ? "default" : "outline"}
            aria-pressed={statusFilter === null}
            onClick={() => setStatusFilter(null)}
          >
            Tümü
          </Button>
          {ORDER_STATUSES.map((status) => (
            <Button
              key={status}
              size="sm"
              variant={statusFilter === status ? "default" : "outline"}
              aria-pressed={statusFilter === status}
              onClick={() => setStatusFilter(status)}
            >
              {getOrderStatus(status).label}
            </Button>
          ))}
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          Siparişler yüklenemedi: {error.message}
        </p>
      ) : isLoading ? (
        <div className="space-y-2" role="status" aria-label="Siparişler yükleniyor">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="h-16 animate-pulse rounded-xl bg-card" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Bu ölçütlere uyan sipariş yok.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{filtered.length} sipariş</p>
          <ul className="space-y-2">
            {filtered.map((order) => {
              const status = getOrderStatus(order.status);
              const payment = getPaymentStatus(order.paymentStatus);
              return (
                <li key={order.id}>
                  <Link
                    href={`/yonetim/siparis/${order.id}`}
                    className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 transition hover:border-primary/50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">
                        {order.orderNumber} · {order.customerName}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        {formatDate(order.createdAt, true)} · {order.city} · {order.customerPhone}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <span className="mr-1 text-sm font-bold text-primary">{formatPrice(order.totalAmount)}</span>
                      <Badge className={payment.className}>{payment.label}</Badge>
                      <Badge className={status.className}>{status.label}</Badge>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

export default function AdminOrders() {
  return (
    <DashboardLayout title="Siparişler">
      <OrdersContent />
    </DashboardLayout>
  );
}
