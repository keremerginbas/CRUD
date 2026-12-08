import { useEffect } from "react";
import { Link, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import PageLayout from "@/components/PageLayout";
import { CheckCircle, PackageSearch, Home, ShieldCheck } from "lucide-react";
import { useCartStore } from "@/stores/cartStore";
import { trpc } from "@/lib/trpc";
import { formatPrice, getPaymentStatus } from "@/lib/orderStatus";

export default function PaymentSuccess() {
  const clearCart = useCartStore((state) => state.clearCart);
  const orderNumber = new URLSearchParams(useSearch()).get("order") ?? "";

  useEffect(() => {
    clearCart();
  }, [clearCart]);

  // Ödeme sonucu PayTR bildirimiyle kesinleşir; durum sunucudan okunur.
  const { data: order } = trpc.orders.byOrderNumber.useQuery(
    { orderNumber },
    { enabled: !!orderNumber, retry: false }
  );
  const payment = order ? getPaymentStatus(order.paymentStatus) : null;

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <div className="mx-auto max-w-lg py-10 text-center">
          <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full border border-success/30 bg-success/10">
            <CheckCircle className="h-12 w-12 text-success" aria-hidden="true" />
          </div>

          <h1 className="display-font mb-3 text-3xl font-bold">Ödemeniz alındı</h1>
          <p className="mb-8 text-muted-foreground">
            Teşekkür ederiz. Ödeme onayı ulaştığında siparişiniz üretim sırasına alınır; sipariş ve tasarım
            bilgileriniz ekibimiz tarafından kontrol edilir.
          </p>

          <Card className="mb-8 border-border bg-card text-left">
            <CardContent className="space-y-3">
              {orderNumber && (
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Sipariş numarası</dt>
                    <dd className="font-mono font-semibold">{orderNumber}</dd>
                  </div>
                  {order && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Tutar</dt>
                      <dd className="font-semibold text-primary">{formatPrice(order.totalAmount)}</dd>
                    </div>
                  )}
                  {payment && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Ödeme durumu</dt>
                      <dd>{payment.label}</dd>
                    </div>
                  )}
                </dl>
              )}
              <div className="flex items-start gap-3 border-t border-border pt-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <p className="text-sm text-muted-foreground">
                  Ölçüye özel üretimlerde gerekirse sizi arayarak ölçü, renk, baskı ve montaj detaylarını teyit ederiz.
                  Kargo ve teslimat bilgileri sipariş sonrasında paylaşılır.
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild>
              <Link href={orderNumber ? `/siparis/${orderNumber}` : "/siparislerim"}>
                <PackageSearch className="h-4 w-4" aria-hidden="true" />
                {orderNumber ? "Sipariş Durumunu Gör" : "Sipariş Sorgula"}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/">
                <Home className="h-4 w-4" aria-hidden="true" />
                Ana Sayfaya Dön
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
