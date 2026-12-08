import { Link, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import PageLayout from "@/components/PageLayout";
import { XCircle, RefreshCw, ShoppingCart, PhoneCall } from "lucide-react";

export default function PaymentFail() {
  const orderNumber = new URLSearchParams(useSearch()).get("order") ?? "";

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <div className="mx-auto max-w-lg py-10 text-center">
          <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full border border-destructive/30 bg-destructive/10">
            <XCircle className="h-12 w-12 text-destructive" aria-hidden="true" />
          </div>

          <h1 className="display-font mb-3 text-3xl font-bold">Ödeme tamamlanamadı</h1>
          <p className="mb-8 text-muted-foreground">
            Ödeme işlemi sonuçlanmadı. Kart limitinizi, 3D Secure onayını veya
            internet bağlantınızı kontrol ederek yeniden deneyebilirsiniz. Sepetiniz korunuyor.
          </p>

          {orderNumber && (
            <p className="mb-6 text-sm text-muted-foreground">
              Sipariş numarası: <strong className="font-mono text-foreground">{orderNumber}</strong>
            </p>
          )}

          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild>
              <Link href="/odeme">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Tekrar Dene
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/sepet">
                <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                Sepete Dön
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/iletisim">
                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                Destek Al
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
