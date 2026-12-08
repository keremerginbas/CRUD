import { useEffect, useState } from "react";
import { useParams, Link } from "wouter";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ORDER_STATUSES,
  type OrderStatus,
  formatDate,
  formatPrice,
  formatSize,
  getOrderStatus,
  getPaymentStatus,
  orderStatusConfig,
} from "@/lib/orderStatus";
import { toast } from "sonner";
import { ArrowLeft, Image as ImageIcon, Loader2, Save } from "lucide-react";

/** Yapay zeka asistanıyla hazırlanan siparişlerde müşterinin tarifi ve üretilen baskı görseli. */
function getAiDetails(designData: unknown): { prompt: string | null; printImage: string | null } {
  const data = designData && typeof designData === "object" ? (designData as Record<string, unknown>) : {};
  return {
    prompt: typeof data.aiPrompt === "string" && data.aiPrompt.trim() ? data.aiPrompt : null,
    printImage: typeof data.printImageUrl === "string" && data.printImageUrl.startsWith("/uploads/ai/") ? data.printImageUrl : null,
  };
}

/** Kartvizit siparişlerinde arka yüzün baskı görseli. */
function getBackImage(designData: unknown): string | null {
  const data = designData && typeof designData === "object" ? (designData as Record<string, unknown>) : {};
  return typeof data.designImageBackPath === "string" && data.designImageBackPath.startsWith("/uploads/") ? data.designImageBackPath : null;
}

function getDesignImage(designData: unknown): string | null {
  if (!designData || typeof designData !== "object") return null;
  const data = designData as Record<string, unknown>;
  if (typeof data.designImagePath === "string") return data.designImagePath;
  if (typeof data.designImageUrl === "string") return data.designImageUrl;
  return null;
}

function OrderContent({ id }: { id: number }) {
  const utils = trpc.useUtils();
  const { data: order, isLoading, error } = trpc.admin.orderById.useQuery({ id }, { enabled: id > 0, retry: false });

  const [status, setStatus] = useState<OrderStatus>("pending");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<"pending" | "paid" | "failed">("pending");

  // Form, sunucudaki güncel değerlerle doldurulur.
  useEffect(() => {
    if (!order) return;
    setStatus(order.status as OrderStatus);
    setTrackingNumber(order.trackingNumber ?? "");
    setPaymentStatus(order.paymentStatus as "pending" | "paid" | "failed");
  }, [order?.id, order?.status, order?.trackingNumber, order?.paymentStatus]);

  const updateOrder = trpc.admin.updateOrderStatus.useMutation({
    onSuccess: async () => {
      toast.success("Sipariş güncellendi");
      await Promise.all([utils.admin.orderById.invalidate({ id }), utils.admin.invalidate()]);
    },
    onError: (err) => toast.error("Güncelleme başarısız", { description: err.message }),
  });

  if (isLoading) {
    return (
      <div className="space-y-4" role="status" aria-label="Sipariş yükleniyor">
        <div className="h-8 w-1/3 animate-pulse rounded bg-card" />
        <div className="h-48 animate-pulse rounded bg-card" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="py-10 text-center">
        <p className="mb-4 text-muted-foreground" role="alert">
          {error?.message ?? "Sipariş bulunamadı."}
        </p>
        <Button asChild>
          <Link href="/yonetim/siparisler">Siparişlere Dön</Link>
        </Button>
      </div>
    );
  }

  const currentStatus = getOrderStatus(order.status);
  const payment = getPaymentStatus(order.paymentStatus);
  const items = Array.isArray(order.items) ? order.items : [];
  const addressLine = [order.shippingAddress, order.district, order.city, order.postalCode].filter(Boolean).join(", ");

  return (
    <div>
      <Link
        href="/yonetim/siparisler"
        className="mb-6 inline-flex items-center gap-1 rounded text-sm text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Siparişler
      </Link>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="display-font text-2xl font-bold">Sipariş {order.orderNumber}</h2>
          <p className="text-sm text-muted-foreground">{formatDate(order.createdAt, true)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge className={`${currentStatus.className} px-3 py-1.5`}>{currentStatus.label}</Badge>
          <Badge className={`${payment.className} px-3 py-1.5`}>{payment.label}</Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                <h3>Sipariş Kalemleri</h3>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul>
                {items.map((item) => {
                  const details = [formatSize(item.width, item.height), item.material, item.color].filter(Boolean);
                  const image = getDesignImage(item.designData);
                  const ai = getAiDetails(item.designData);
                  const backImage = getBackImage(item.designData);
                  return (
                    <li key={item.id} className="flex items-start justify-between gap-4 border-b border-border py-3 last:border-0">
                      <div className="min-w-0">
                        <div className="text-sm font-medium">{item.productName}</div>
                        {details.length > 0 && (
                          <div className="mt-0.5 text-xs text-muted-foreground">{details.join(" • ")}</div>
                        )}
                        {item.customText && (
                          <div className="mt-0.5 text-xs text-muted-foreground">Yazı: “{item.customText}”</div>
                        )}
                        {backImage && (
                          <p className="mt-2 text-xs">
                            <a href={backImage} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
                              Arka yüz baskı görselini aç
                            </a>
                          </p>
                        )}
                        {ai.prompt && (
                          <div className="mt-2 rounded-lg border border-border bg-muted/40 p-2 text-xs">
                            <span className="font-semibold">Müşterinin asistana tarifi:</span> {ai.prompt}
                          </div>
                        )}
                        {ai.printImage && (
                          <p className="mt-2 text-xs">
                            <a href={ai.printImage} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
                              Yapay zeka baskı görselini aç
                            </a>{" "}
                            <span className="text-muted-foreground">
                              (taslak çözünürlük; büyük ebat baskıdan önce müşteriyle teyit edin)
                            </span>
                          </p>
                        )}
                        {image && (
                          <a href={image} target="_blank" rel="noopener noreferrer" className="group mt-3 block rounded-xl">
                            <span className="mb-2 flex items-center gap-2 text-xs text-primary">
                              <ImageIcon className="h-4 w-4" aria-hidden="true" /> Tasarım görselini aç
                            </span>
                            <img
                              src={image}
                              alt={`${item.productName} tasarım görseli`}
                              loading="lazy"
                              className="max-h-56 w-full max-w-md rounded-xl border border-border object-contain group-hover:border-primary/60"
                            />
                          </a>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-semibold">{formatPrice(item.totalPrice)}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.width == null ? "1 paket" : `${item.quantity} adet × ${formatPrice(item.unitPrice)}`}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="flex justify-between pt-3 font-bold">
                <span>Toplam</span>
                <span className="text-primary">{formatPrice(order.totalAmount)}</span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                <h3>Müşteri Bilgileri</h3>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Ad Soyad</dt>
                  <dd className="font-medium">{order.customerName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Telefon</dt>
                  <dd className="font-medium">
                    <a href={`tel:${order.customerPhone}`} className="hover:text-primary">
                      {order.customerPhone}
                    </a>
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">E-posta</dt>
                  <dd className="break-all font-medium">
                    <a href={`mailto:${order.customerEmail}`} className="hover:text-primary">
                      {order.customerEmail}
                    </a>
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Teslimat adresi</dt>
                  <dd className="font-medium">{addressLine}</dd>
                </div>
                {order.notes && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">Sipariş notu</dt>
                    <dd className="whitespace-pre-line font-medium">{order.notes}</dd>
                  </div>
                )}
              </dl>
            </CardContent>
          </Card>
        </div>

        <div>
          <Card className="border-border bg-card lg:sticky lg:top-24">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                <h3>Siparişi Güncelle</h3>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="order-status" className="mb-1.5 block text-xs text-muted-foreground">
                  Sipariş durumu
                </Label>
                <Select value={status} onValueChange={(value) => setStatus(value as OrderStatus)}>
                  <SelectTrigger id="order-status" className="w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ORDER_STATUSES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {orderStatusConfig[value].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="order-payment" className="mb-1.5 block text-xs text-muted-foreground">
                  Ödeme durumu
                </Label>
                <Select value={paymentStatus} onValueChange={(value) => setPaymentStatus(value as "pending" | "paid" | "failed")}>
                  <SelectTrigger id="order-payment" className="w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Ödeme bekleniyor</SelectItem>
                    <SelectItem value="paid">Ödeme alındı</SelectItem>
                    <SelectItem value="failed">Ödeme başarısız</SelectItem>
                  </SelectContent>
                </Select>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Kartla ödemeler kendiliğinden işaretlenir. Havale veya elden ödemede buradan “Ödeme alındı” seçin; müşteriye
                  bilgi e-postası gider.
                </p>
              </div>

              <div>
                <Label htmlFor="order-tracking" className="mb-1.5 block text-xs text-muted-foreground">
                  Kargo takip numarası
                </Label>
                <Input
                  id="order-tracking"
                  value={trackingNumber}
                  maxLength={128}
                  onChange={(event) => setTrackingNumber(event.target.value)}
                  className="bg-background"
                />
              </div>

              <Button
                className="w-full"
                disabled={updateOrder.isPending}
                onClick={() =>
                  updateOrder.mutate({ id: order.id, status, paymentStatus, trackingNumber: trackingNumber.trim() || undefined })
                }
              >
                {updateOrder.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Kaydediliyor...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" aria-hidden="true" /> Kaydet
                  </>
                )}
              </Button>

              <dl className="space-y-2 border-t border-border pt-3 text-sm">
                {order.paidAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Ödeme tarihi</dt>
                    <dd>{formatDate(order.paidAt, true)}</dd>
                  </div>
                )}
                {order.paytrMerchantOid && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">PayTR işlem no</dt>
                    <dd className="break-all font-mono text-xs">{order.paytrMerchantOid}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Müşteri sayfası</dt>
                  <dd>
                    <Link href={`/siparis/${order.orderNumber}`} className="text-primary hover:underline">
                      Görüntüle
                    </Link>
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function AdminOrderDetail() {
  const params = useParams<{ id: string }>();
  const id = Number.parseInt(params.id ?? "", 10);

  return (
    <DashboardLayout title="Sipariş Detayı">
      <OrderContent id={Number.isFinite(id) ? id : 0} />
    </DashboardLayout>
  );
}
