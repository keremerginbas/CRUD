import { useState } from "react";
import { Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getItemUnitPrice, useCartStore } from "@/stores/cartStore";
import { formatPrice, formatSize } from "@/lib/orderStatus";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Lock, ShoppingBag, ArrowLeft, CheckCircle2, Loader2, PackageSearch } from "lucide-react";

type OrderResult = {
  orderNumber: string;
  iframeToken: string | null;
  paymentMode: "paytr" | "manual";
  paymentNotice: string | null;
  totalAmount: number;
  ownerWhatsAppUrl: string | null;
};

const emptyForm = {
  customerName: "",
  customerEmail: "",
  customerPhone: "",
  shippingAddress: "",
  city: "",
  district: "",
  postalCode: "",
  notes: "",
};

function rememberOrderNumber(orderNumber: string) {
  try {
    const saved = JSON.parse(localStorage.getItem("brandan-order-numbers") || "[]") as unknown;
    const list = Array.isArray(saved) ? saved.filter((value): value is string => typeof value === "string") : [];
    localStorage.setItem(
      "brandan-order-numbers",
      JSON.stringify(Array.from(new Set([orderNumber, ...list])).slice(0, 20))
    );
  } catch {
    // Kayıt yapılamazsa sipariş akışı etkilenmez.
  }
}

export default function Checkout() {
  const items = useCartStore((state) => state.items);
  const clearCart = useCartStore((state) => state.clearCart);
  const estimatedTotal = items.reduce((sum, item) => sum + getItemUnitPrice(item) * item.quantity, 0);

  const [form, setForm] = useState(emptyForm);
  const [result, setResult] = useState<OrderResult | null>(null);
  const [submittedEstimate, setSubmittedEstimate] = useState(0);

  const createOrder = trpc.orders.create.useMutation({
    onSuccess: (data) => {
      const order: OrderResult = {
        orderNumber: data.orderNumber,
        iframeToken: data.iframeToken ?? null,
        paymentMode: data.paymentMode,
        paymentNotice: data.paymentNotice ?? null,
        totalAmount: Number(data.totalAmount),
        ownerWhatsAppUrl: data.ownerWhatsAppUrl ?? null,
      };
      rememberOrderNumber(order.orderNumber);
      setResult(order);
      // Kartla ödemede sepet, ödeme başarılı sayfasında temizlenir.
      if (!order.iframeToken) clearCart();
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    },
    onError: (error) => {
      toast.error("Sipariş oluşturulamadı", { description: error.message });
    },
  });

  const update = (field: keyof typeof emptyForm, value: string) => setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (items.length === 0) {
      toast.error("Sepetiniz boş");
      return;
    }

    setSubmittedEstimate(estimatedTotal);
    createOrder.mutate({
      customerName: form.customerName.trim(),
      customerEmail: form.customerEmail.trim(),
      customerPhone: form.customerPhone.trim(),
      shippingAddress: form.shippingAddress.trim(),
      city: form.city.trim(),
      district: form.district.trim() || undefined,
      postalCode: form.postalCode.trim() || undefined,
      notes: form.notes.trim() || undefined,
      items: items.map((item) => ({
        kind: item.kind,
        productSlug: item.productSlug,
        quantity: item.quantity,
        width: item.width,
        height: item.height,
        color: item.color || undefined,
        material: item.material || undefined,
        customText: item.customText || undefined,
        designData: item.designData,
        designImage: item.designImage?.startsWith("data:") ? item.designImage : undefined,
        designImageBack: item.designImageBack?.startsWith("data:") ? item.designImageBack : undefined,
      })),
    });
  };

  const totalDiffers = result !== null && Math.abs(result.totalAmount - submittedEstimate) >= 0.01;

  // Sipariş oluşturuldu: kartla ödeme ekranı veya sipariş onayı.
  if (result) {
    return (
      <PageLayout className="pb-16 pt-28">
        <div className="container">
          <div className="mx-auto max-w-2xl">
            {result.iframeToken ? (
              <>
                <div className="mb-2 flex items-center gap-2">
                  <Lock className="h-5 w-5 text-primary" aria-hidden="true" />
                  <h1 className="display-font text-2xl font-bold">Güvenli Ödeme</h1>
                </div>
                <p className="mb-6 text-sm text-muted-foreground">
                  Sipariş No: <strong className="text-foreground">{result.orderNumber}</strong> · Ödenecek tutar:{" "}
                  <strong className="text-primary">{formatPrice(result.totalAmount)}</strong>
                </p>
              </>
            ) : (
              <div className="mb-6 text-center">
                <CheckCircle2 className="mx-auto mb-4 h-14 w-14 text-success" aria-hidden="true" />
                <h1 className="display-font text-3xl font-bold">Siparişiniz alındı</h1>
                <p className="mt-3 text-muted-foreground">
                  Sipariş No: <strong className="text-foreground">{result.orderNumber}</strong> · Toplam:{" "}
                  <strong className="text-primary">{formatPrice(result.totalAmount)}</strong>
                </p>
              </div>
            )}

            {totalDiffers && (
              <p role="status" className="mb-4 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
                Kesin tutar güncel fiyatlarla {formatPrice(result.totalAmount)} olarak hesaplandı (sepetteki tahmini
                tutar: {formatPrice(submittedEstimate)}).
              </p>
            )}

            {result.paymentNotice && (
              <p className="mb-4 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
                {result.paymentNotice}
              </p>
            )}

            {result.iframeToken ? (
              <>
                <Card className="overflow-hidden border-border bg-card py-0">
                  <CardContent className="p-0">
                    <iframe
                      src={`https://www.paytr.com/odeme/guvenli/${result.iframeToken}`}
                      id="paytriframe"
                      style={{ width: "100%", height: "720px", border: 0 }}
                      title="PayTR güvenli ödeme formu"
                    />
                  </CardContent>
                </Card>
                <p className="mt-4 text-center text-xs text-muted-foreground">
                  Ödeme işlemi PayTR altyapısı üzerinden gerçekleşir; kart bilgileriniz sitemizde saklanmaz.
                </p>
              </>
            ) : (
              <div className="flex flex-col justify-center gap-3 sm:flex-row">
                {result.ownerWhatsAppUrl && (
                  <Button asChild size="lg">
                    <a href={result.ownerWhatsAppUrl} target="_blank" rel="noopener noreferrer">
                      <WhatsAppIcon className="h-5 w-5" /> Siparişi WhatsApp’tan İlet
                    </a>
                  </Button>
                )}
                <Button asChild size="lg" variant="outline">
                  <Link href={`/siparis/${result.orderNumber}`}>
                    <PackageSearch className="h-5 w-5" aria-hidden="true" /> Sipariş Durumunu Gör
                  </Link>
                </Button>
              </div>
            )}

            {result.iframeToken && (
              <div className="mt-4 text-center">
                <Button asChild variant="outline" size="sm">
                  <Link href={`/siparis/${result.orderNumber}`}>Sipariş Durumunu Gör</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </PageLayout>
    );
  }

  if (items.length === 0) {
    return (
      <PageLayout className="pb-16 pt-28">
        <div className="container py-16 text-center">
          <h1 className="display-font mb-3 text-2xl font-bold">Sepetiniz boş</h1>
          <p className="mb-6 text-muted-foreground">Sipariş verebilmek için önce sepetinize ürün ekleyin.</p>
          <Button asChild>
            <Link href="/tasarim-editoru">Hemen Tasarla</Link>
          </Button>
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <div className="mb-8">
          <Link href="/sepet" className="mb-3 inline-flex items-center gap-1 rounded text-sm text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Sepete Dön
          </Link>
          <h1 className="display-font text-3xl font-bold">Sipariş Bilgileri</h1>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <form onSubmit={handleSubmit} className="space-y-6">
              <Card className="border-border bg-card">
                <CardHeader>
                  <CardTitle className="text-base">
                    <h2>İletişim Bilgileri</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <Label htmlFor="checkout-name" className="mb-1.5 block text-sm">
                        Ad Soyad *
                      </Label>
                      <Input
                        id="checkout-name"
                        name="name"
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={256}
                        value={form.customerName}
                        onChange={(event) => update("customerName", event.target.value)}
                        placeholder="Adınız Soyadınız"
                        className="bg-background"
                      />
                    </div>
                    <div>
                      <Label htmlFor="checkout-email" className="mb-1.5 block text-sm">
                        E-posta *
                      </Label>
                      <Input
                        id="checkout-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={320}
                        value={form.customerEmail}
                        onChange={(event) => update("customerEmail", event.target.value)}
                        placeholder="ornek@eposta.com"
                        className="bg-background"
                      />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="checkout-phone" className="mb-1.5 block text-sm">
                      Telefon *
                    </Label>
                    <Input
                      id="checkout-phone"
                      name="tel"
                      type="tel"
                      autoComplete="tel"
                      required
                      minLength={10}
                      maxLength={20}
                      value={form.customerPhone}
                      onChange={(event) => update("customerPhone", event.target.value)}
                      placeholder="05XX XXX XX XX"
                      className="bg-background"
                    />
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader>
                  <CardTitle className="text-base">
                    <h2>Teslimat Adresi</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="checkout-address" className="mb-1.5 block text-sm">
                      Adres *
                    </Label>
                    <Textarea
                      id="checkout-address"
                      name="street-address"
                      autoComplete="street-address"
                      required
                      minLength={10}
                      value={form.shippingAddress}
                      onChange={(event) => update("shippingAddress", event.target.value)}
                      placeholder="Mahalle, cadde, sokak, bina no, daire no"
                      className="bg-background"
                      rows={3}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <Label htmlFor="checkout-city" className="mb-1.5 block text-sm">
                        İl *
                      </Label>
                      <Input
                        id="checkout-city"
                        name="city"
                        autoComplete="address-level1"
                        required
                        maxLength={128}
                        value={form.city}
                        onChange={(event) => update("city", event.target.value)}
                        className="bg-background"
                      />
                    </div>
                    <div>
                      <Label htmlFor="checkout-district" className="mb-1.5 block text-sm">
                        İlçe
                      </Label>
                      <Input
                        id="checkout-district"
                        name="district"
                        autoComplete="address-level2"
                        maxLength={128}
                        value={form.district}
                        onChange={(event) => update("district", event.target.value)}
                        className="bg-background"
                      />
                    </div>
                    <div>
                      <Label htmlFor="checkout-postal" className="mb-1.5 block text-sm">
                        Posta Kodu
                      </Label>
                      <Input
                        id="checkout-postal"
                        name="postal-code"
                        autoComplete="postal-code"
                        inputMode="numeric"
                        maxLength={10}
                        value={form.postalCode}
                        onChange={(event) => update("postalCode", event.target.value)}
                        className="bg-background"
                      />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="checkout-notes" className="mb-1.5 block text-sm">
                      Sipariş Notu
                    </Label>
                    <Textarea
                      id="checkout-notes"
                      name="notes"
                      maxLength={1000}
                      value={form.notes}
                      onChange={(event) => update("notes", event.target.value)}
                      placeholder="Kuşgözü aralığı, kenar detayı gibi özel istekleriniz"
                      className="bg-background"
                      rows={2}
                    />
                  </div>
                </CardContent>
              </Card>

              <Button type="submit" size="lg" disabled={createOrder.isPending} className="h-14 w-full text-base font-bold">
                {createOrder.isPending ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Siparişiniz oluşturuluyor...
                  </>
                ) : (
                  <>
                    <Lock className="h-5 w-5" aria-hidden="true" />
                    Siparişi Onayla
                  </>
                )}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Siparişi onaylayarak{" "}
                <Link href="/kvkk" className="text-primary hover:underline">
                  KVKK Aydınlatma Metni
                </Link>
                ’ni okuduğunuzu kabul etmiş olursunuz.
              </p>
            </form>
          </div>

          <div>
            <Card className="sticky top-24 border-border bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  <h2>Sipariş Özeti</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="space-y-3">
                  {items.map((item) => (
                    <li key={item.id} className="flex justify-between gap-2 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {item.productName}{item.kind === "card" ? "" : ` × ${item.quantity}`}
                        </span>
                        <span className="block text-xs text-muted-foreground">{item.kind === "card" ? item.material : formatSize(item.width, item.height)}</span>
                      </span>
                      <span className="shrink-0 font-medium">{formatPrice(getItemUnitPrice(item) * item.quantity)}</span>
                    </li>
                  ))}
                </ul>

                <div className="border-t border-border pt-3">
                  <div className="flex justify-between text-lg font-bold">
                    <span>Toplam</span>
                    <span className="text-primary">{formatPrice(estimatedTotal)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Kesin tutar sipariş oluşturulurken güncel fiyatlarla hesaplanır. Kargo ve teslimat bilgisi sipariş
                    sonrasında paylaşılır.
                  </p>
                </div>

                <p className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
                  <Lock className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                  Kart bilgileriniz sitemizde saklanmaz.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
