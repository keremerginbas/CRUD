import { useParams, Link } from "wouter";
import { trpc } from "@/lib/trpc";
import Navbar from "@/components/Navbar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { ArrowLeft, Package, Save } from "lucide-react";
import { useState } from "react";

const statusOptions = [
  { value: "pending", label: "Beklemede" },
  { value: "confirmed", label: "Onaylandı" },
  { value: "production", label: "Üretimde" },
  { value: "shipped", label: "Kargoda" },
  { value: "delivered", label: "Teslim Edildi" },
  { value: "cancelled", label: "İptal Edildi" },
];

const statusConfig: Record<string, { label: string; color: string }> = {
  pending: { label: "Beklemede", color: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" },
  confirmed: { label: "Onaylandı", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  production: { label: "Üretimde", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
  shipped: { label: "Kargoda", color: "bg-orange-500/10 text-orange-400 border-orange-500/20" },
  delivered: { label: "Teslim Edildi", color: "bg-green-500/10 text-green-400 border-green-500/20" },
  cancelled: { label: "İptal Edildi", color: "bg-red-500/10 text-red-400 border-red-500/20" },
};

export default function AdminOrderDetail() {
  const params = useParams<{ id: string }>();
  const { user, isAuthenticated } = useAuth();
  const utils = trpc.useUtils();

  const { data: order, isLoading } = trpc.admin.orderById.useQuery(
    { id: parseInt(params.id || "0") },
    { enabled: isAuthenticated && user?.role === "admin" && !!params.id }
  );

  const [newStatus, setNewStatus] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");

  const updateOrder = trpc.admin.updateOrderStatus.useMutation({
    onSuccess: () => {
      toast.success("Sipariş güncellendi");
      utils.admin.orderById.invalidate({ id: parseInt(params.id || "0") });
    },
    onError: (err) => toast.error("Güncelleme başarısız", { description: err.message }),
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

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="pt-24 container">
          <div className="animate-pulse space-y-4 max-w-3xl mx-auto">
            <div className="h-8 bg-card rounded w-1/3" />
            <div className="h-48 bg-card rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="pt-24 container text-center py-20">
          <p className="text-muted-foreground mb-4">Sipariş bulunamadı.</p>
          <Link href="/admin/siparisler">
            <Button>Siparişlere Dön</Button>
          </Link>
        </div>
      </div>
    );
  }

  const status = statusConfig[order.status] || statusConfig.pending;
  const items = Array.isArray(order.items) ? order.items : [];

  const handleUpdate = () => {
    updateOrder.mutate({
      id: order.id,
      status: (newStatus || order.status) as "pending" | "confirmed" | "production" | "shipped" | "delivered" | "cancelled",
      trackingNumber: trackingNumber || undefined,
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="container max-w-4xl">
          <div className="flex items-center gap-3 mb-8">
            <Link href="/admin/siparisler">
              <Button variant="ghost" size="sm" className="text-muted-foreground">
                <ArrowLeft className="w-4 h-4 mr-1" />
                Siparişler
              </Button>
            </Link>
          </div>

          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-2xl font-black font-['Montserrat'] mb-1">
                Sipariş #{order.orderNumber}
              </h1>
              <p className="text-muted-foreground text-sm">
                {new Date(order.createdAt).toLocaleDateString("tr-TR", {
                  year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit"
                })}
              </p>
            </div>
            <Badge className={`${status.color} flex items-center gap-1.5 px-3 py-1.5`}>
              {status.label}
            </Badge>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Main content */}
            <div className="lg:col-span-2 space-y-6">
              {/* Order Items */}
              <Card className="bg-card border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Sipariş Kalemleri</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {items.map((item: Record<string, unknown>, i: number) => (
                    <div key={i} className="flex justify-between items-start py-2 border-b border-border last:border-0">
                      <div>
                        <div className="font-medium text-sm">{String(item.productName || "")}</div>
                        <div className="text-xs text-muted-foreground mt-0.5 space-x-2">
                          {!!(item.width && item.height) && <span>{String(item.width)}×{String(item.height)}m</span>}
                          {!!item.material && <span>• {String(item.material)}</span>}
                          {!!item.color && <span>• {String(item.color)}</span>}
                          {!!item.customText && <span>• Metin: &ldquo;{String(item.customText)}&rdquo;</span>}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold text-sm">
                          {parseFloat(String(item.totalPrice || 0)).toLocaleString("tr-TR")} ₺
                        </div>
                        <div className="text-xs text-muted-foreground">×{String(item.quantity || 1)}</div>
                      </div>
                    </div>
                  ))}
                  <div className="flex justify-between font-bold pt-2">
                    <span>Toplam</span>
                    <span className="text-primary">
                      {parseFloat(String(order.totalAmount)).toLocaleString("tr-TR")} ₺
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* Customer Info */}
              <Card className="bg-card border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Müşteri Bilgileri</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-muted-foreground block text-xs">Ad Soyad</span>
                      <span className="font-medium">{order.customerName}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-xs">E-posta</span>
                      <span className="font-medium">{order.customerEmail}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-xs">Telefon</span>
                      <span className="font-medium">{order.customerPhone}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-xs">Şehir</span>
                      <span className="font-medium">{order.city || "-"}</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-xs">Adres</span>
                    <span className="font-medium">{order.shippingAddress}</span>
                  </div>
                  {order.notes && (
                    <div>
                      <span className="text-muted-foreground block text-xs">Sipariş Notu</span>
                      <span className="font-medium">{order.notes}</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Actions */}
            <div>
              <Card className="bg-card border-border sticky top-24">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Sipariş Güncelle</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Sipariş Durumu</Label>
                    <Select
                      value={newStatus || order.status}
                      onValueChange={setNewStatus}
                    >
                      <SelectTrigger className="bg-background border-border">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {statusOptions.map(opt => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Kargo Takip No</Label>
                    <Input
                      value={trackingNumber || order.trackingNumber || ""}
                      onChange={e => setTrackingNumber(e.target.value)}
                      placeholder="Kargo takip numarası"
                      className="bg-background border-border"
                    />
                  </div>

                  <Button
                    onClick={handleUpdate}
                    disabled={updateOrder.isPending}
                    className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
                  >
                    <Save className="w-4 h-4 mr-2" />
                    {updateOrder.isPending ? "Kaydediliyor..." : "Kaydet"}
                  </Button>

                  <div className="border-t border-border pt-3 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Ödeme Durumu</span>
                      <Badge className={order.paymentStatus === "paid"
                        ? "bg-green-500/10 text-green-400 border-green-500/20"
                        : "bg-yellow-500/10 text-yellow-400 border-yellow-500/20"
                      }>
                        {order.paymentStatus === "paid" ? "Ödendi" : "Bekliyor"}
                      </Badge>
                    </div>
                    {order.paytrMerchantOid && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">PayTR ID</span>
                        <span className="font-mono text-xs">{order.paytrMerchantOid}</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
