import { useParams, Link } from "wouter";
import { trpc } from "@/lib/trpc";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Package, ArrowLeft, Truck, CheckCircle, Clock, XCircle, MessageCircle, Image as ImageIcon } from "lucide-react";


const OWNER_WHATSAPP_NUMBER = "905418663030";

function getDesignImageUrl(item: Record<string, unknown>) {
  const designData = (item.designData || {}) as Record<string, unknown>;
  return typeof designData.designImageUrl === "string" ? designData.designImageUrl : "";
}

function buildOwnerWhatsAppUrl(order: Record<string, any>, items: Array<Record<string, unknown>>) {
  const lines = [
    "🟠 Yeni Brandan Siparişi",
    `Sipariş No: ${order.orderNumber}`,
    `Müşteri: ${order.customerName}`,
    `Telefon: ${order.customerPhone}`,
    `E-posta: ${order.customerEmail}`,
    `Adres: ${order.shippingAddress}`,
    `Şehir: ${order.city}${order.district ? ` / ${order.district}` : ""}`,
    "",
    "Sipariş Kalemleri:",
    ...items.flatMap((item, index) => [
      `${index + 1}) ${String(item.productName || "Ürün")}`,
      `   Ölçü: ${String(item.width || "-")} x ${String(item.height || "-")} m`,
      `   Malzeme: ${String(item.material || "-")}`,
      `   Renk: ${String(item.color || "-")}`,
      `   Yazı: ${String(item.customText || "-")}`,
      `   Adet: ${String(item.quantity || 1)}`,
      `   Tutar: ${Number(item.totalPrice || 0).toLocaleString("tr-TR")} ₺`,
      getDesignImageUrl(item) ? `   Tasarım Görseli: ${getDesignImageUrl(item)}` : "   Tasarım Görseli: Görsel alınamadı",
    ]),
    "",
    `Toplam: ${Number(order.totalAmount || 0).toLocaleString("tr-TR")} ₺`,
    `Sipariş Linki: ${window.location.origin}/siparis/${order.orderNumber}`,
  ];

  return `https://wa.me/${OWNER_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;
}

const statusConfig: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  pending: { label: "Beklemede", color: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20", icon: <Clock className="w-4 h-4" /> },
  paid: { label: "Ödendi", color: "bg-green-500/10 text-green-400 border-green-500/20", icon: <CheckCircle className="w-4 h-4" /> },
  confirmed: { label: "Onaylandı", color: "bg-blue-500/10 text-blue-400 border-blue-500/20", icon: <CheckCircle className="w-4 h-4" /> },
  production: { label: "Üretimde", color: "bg-purple-500/10 text-purple-400 border-purple-500/20", icon: <Package className="w-4 h-4" /> },
  shipped: { label: "Kargoda", color: "bg-orange-500/10 text-orange-400 border-orange-500/20", icon: <Truck className="w-4 h-4" /> },
  delivered: { label: "Teslim Edildi", color: "bg-green-500/10 text-green-400 border-green-500/20", icon: <CheckCircle className="w-4 h-4" /> },
  cancelled: { label: "İptal Edildi", color: "bg-red-500/10 text-red-400 border-red-500/20", icon: <XCircle className="w-4 h-4" /> },
};

export default function OrderDetail() {
  const params = useParams<{ orderNumber: string }>();
  const { data: order, isLoading } = trpc.orders.byOrderNumber.useQuery(
    { orderNumber: params.orderNumber || "" },
    { enabled: !!params.orderNumber }
  );

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="pt-24 container">
          <div className="animate-pulse space-y-4 max-w-2xl mx-auto">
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
          <Link href="/siparislerim">
            <Button>Siparişlerime Dön</Button>
          </Link>
        </div>
      </div>
    );
  }

  const status = statusConfig[order.status] || statusConfig.pending;
  const items = Array.isArray(order.items) ? order.items : [];
  const ownerWhatsAppUrl = buildOwnerWhatsAppUrl(order, items as Array<Record<string, unknown>>);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="container max-w-3xl">
          <div className="flex items-center gap-3 mb-8">
            <Link href="/siparislerim">
              <Button variant="ghost" size="sm" className="text-muted-foreground">
                <ArrowLeft className="w-4 h-4 mr-1" />
                Siparişlerim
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
                  year: "numeric", month: "long", day: "numeric"
                })}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <Badge className={`${status.color} flex items-center gap-1.5 px-3 py-1.5`}>
                {status.icon}
                {status.label}
              </Badge>
              <a href={ownerWhatsAppUrl} target="_blank" rel="noreferrer">
                <Button size="sm" className="bg-green-600 text-white hover:bg-green-700">
                  <MessageCircle className="w-4 h-4 mr-2" />
                  Ömür'e WhatsApp Gönder
                </Button>
              </a>
            </div>
          </div>

          {/* Order Items */}
          <Card className="bg-card border-border mb-6">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Sipariş Kalemleri</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {items.map((item: Record<string, unknown>, i: number) => (
                <div key={i} className="flex justify-between items-start py-2 border-b border-border last:border-0">
                  <div>
                    <div className="font-medium text-sm">{String(item.productName || "")}</div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {!!(item.width && item.height) && `${String(item.width)}×${String(item.height)}m`}
                      {!!item.material && ` • ${String(item.material)}`}
                      {!!item.color && ` • ${String(item.color)}`}
                    </div>
                    {getDesignImageUrl(item) && (
                      <a href={getDesignImageUrl(item)} target="_blank" rel="noreferrer" className="mt-3 block group">
                        <div className="flex items-center gap-2 text-xs text-primary mb-2">
                          <ImageIcon className="w-4 h-4" /> Tasarım görselini aç
                        </div>
                        <img
                          src={getDesignImageUrl(item)}
                          alt={`${String(item.productName || "Branda")} tasarım görseli`}
                          className="max-h-44 w-full max-w-sm rounded-xl border border-border object-cover transition group-hover:border-primary/60"
                        />
                      </a>
                    )}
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

          {/* Shipping Info */}
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Teslimat Bilgileri</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Ad Soyad</span>
                <span>{order.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">E-posta</span>
                <span>{order.customerEmail}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Telefon</span>
                <span>{order.customerPhone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Adres</span>
                <span className="text-right max-w-xs">{order.shippingAddress}</span>
              </div>
              {order.city && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Şehir</span>
                  <span>{order.city}{order.district ? ` / ${order.district}` : ""}</span>
                </div>
              )}
              {order.trackingNumber && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Kargo Takip No</span>
                  <span className="font-mono text-primary">{order.trackingNumber}</span>
                </div>
              )}
              {order.notes && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Not</span>
                  <span className="text-right max-w-xs">{order.notes}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <Footer />
    </div>
  );
}
