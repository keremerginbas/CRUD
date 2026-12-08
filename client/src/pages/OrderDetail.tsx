import { useParams, Link } from "wouter";
import { trpc } from "@/lib/trpc";
import PageLayout from "@/components/PageLayout";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { company } from "@shared/site";
import { formatDate, formatPrice, formatSize, getOrderStatus, getPaymentStatus } from "@/lib/orderStatus";
import { ArrowLeft, Image as ImageIcon, PackageSearch } from "lucide-react";

const statusHints: Record<string, string> = {
  pending: "Siparişiniz alındı. Ödeme ve onay sonrasında üretim sırasına alınacaktır.",
  paid: "Ödemeniz alındı. Siparişiniz kontrol edilip onaylanacaktır.",
  confirmed: "Siparişiniz onaylandı ve üretim sırasına alındı.",
  production: "Brandanız üretim aşamasında.",
  preparing: "Siparişiniz gönderim için hazırlanıyor.",
  shipped: "Siparişiniz kargoya verildi.",
  delivered: "Siparişiniz teslim edildi.",
  cancelled: "Bu sipariş iptal edildi.",
};

/** Müşterinin sipariş hakkında yazabilmesi için yalnızca sipariş numarasını içeren WhatsApp bağlantısı. */
function buildOwnerWhatsAppUrl(orderNumber: string) {
  const text = `Merhaba, ${orderNumber} numaralı siparişim hakkında bilgi almak istiyorum.`;
  return `https://wa.me/${company.whatsapp}?text=${encodeURIComponent(text)}`;
}

export default function OrderDetail() {
  const params = useParams<{ orderNumber: string }>();
  const orderNumber = params.orderNumber ?? "";
  const { data: order, isLoading, isError } = trpc.orders.byOrderNumber.useQuery(
    { orderNumber },
    { enabled: !!orderNumber, retry: false }
  );

  if (isLoading) {
    return (
      <PageLayout className="pb-16 pt-28">
        <div className="container" role="status" aria-label="Sipariş yükleniyor">
          <div className="mx-auto max-w-3xl animate-pulse space-y-4">
            <div className="h-8 w-1/3 rounded bg-card" />
            <div className="h-48 rounded bg-card" />
          </div>
        </div>
      </PageLayout>
    );
  }

  if (!order) {
    return (
      <PageLayout className="pb-16 pt-28">
        <div className="container">
          <div className="industrial-card mx-auto max-w-xl rounded-3xl p-10 text-center">
            <PackageSearch className="mx-auto mb-4 h-12 w-12 text-muted-foreground" aria-hidden="true" />
            <h1 className="display-font text-2xl font-bold">
              {isError ? "Sipariş bilgisi alınamadı" : "Sipariş bulunamadı"}
            </h1>
            <p className="mt-3 text-muted-foreground">
              <strong className="text-foreground">{orderNumber}</strong> numaralı sipariş görüntülenemedi. Numarayı
              kontrol edip tekrar deneyin.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild>
                <Link href="/siparislerim">Tekrar Sorgula</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/iletisim">İletişime Geç</Link>
              </Button>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  const status = getOrderStatus(order.status);
  const payment = getPaymentStatus(order.paymentStatus);
  const items = Array.isArray(order.items) ? order.items : [];

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container max-w-3xl">
        <Link
          href="/siparislerim"
          className="mb-6 inline-flex items-center gap-1 rounded text-sm text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Sipariş Sorgula
        </Link>

        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="display-font mb-1 text-2xl font-bold">Sipariş {order.orderNumber}</h1>
            <p className="text-sm text-muted-foreground">{formatDate(order.createdAt)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge className={`${status.className} px-3 py-1.5`}>{status.label}</Badge>
            <Badge className={`${payment.className} px-3 py-1.5`}>{payment.label}</Badge>
          </div>
        </div>

        <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">{statusHints[order.status] ?? ""}</p>
          <Button asChild className="shrink-0">
            <a href={buildOwnerWhatsAppUrl(order.orderNumber)} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon className="h-4 w-4" /> WhatsApp’tan Sorun
            </a>
          </Button>
        </div>

        <Card className="mb-6 border-border bg-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              <h2>Sipariş Kalemleri</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul>
              {items.map((item, index) => {
                const details = [formatSize(item.width, item.height), item.material, item.color].filter(Boolean);
                return (
                  <li
                    key={index}
                    className="flex items-start justify-between gap-4 border-b border-border py-3 last:border-0"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{item.productName}</div>
                      {details.length > 0 && (
                        <div className="mt-0.5 text-xs text-muted-foreground">{details.join(" • ")}</div>
                      )}
                      {item.customText && (
                        <div className="mt-0.5 text-xs text-muted-foreground">Yazı: “{item.customText}”</div>
                      )}
                      {item.designImagePath && (
                        <a
                          href={item.designImagePath}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group mt-3 block rounded-xl"
                        >
                          <span className="mb-2 flex items-center gap-2 text-xs text-primary">
                            <ImageIcon className="h-4 w-4" aria-hidden="true" /> Tasarım görselini aç
                          </span>
                          <img
                            src={item.designImagePath}
                            alt={`${item.productName} tasarım görseli`}
                            loading="lazy"
                            className="max-h-44 w-full max-w-sm rounded-xl border border-border object-cover transition group-hover:border-primary/60"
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
            <div className="flex justify-between pt-2 font-bold">
              <span>Toplam</span>
              <span className="text-primary">{formatPrice(order.totalAmount)}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              <h2>Teslimat Bilgileri</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Alıcı</dt>
                <dd>{order.customerName}</dd>
              </div>
              {order.city && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">İl</dt>
                  <dd>{order.city}</dd>
                </div>
              )}
              {order.paidAt && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Ödeme tarihi</dt>
                  <dd>{formatDate(order.paidAt, true)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Kargo takip numarası</dt>
                <dd className={order.trackingNumber ? "font-mono text-primary" : "text-muted-foreground"}>
                  {order.trackingNumber || "Kargoya verildiğinde burada görünür"}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-xs text-muted-foreground">
              Gizliliğiniz için adres ve iletişim bilgileri bu sayfada gösterilmez.
            </p>
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  );
}
