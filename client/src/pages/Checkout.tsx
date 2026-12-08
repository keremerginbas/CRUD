import { useState } from "react";
import { useLocation } from "wouter";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/stores/cartStore";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Lock, CreditCard, ShoppingBag, ArrowLeft } from "lucide-react";
import { Link } from "wouter";

export default function Checkout() {
  const [, navigate] = useLocation();
  const { items, getTotalPrice, clearCart } = useCartStore();
  const total = getTotalPrice();

  const [form, setForm] = useState({
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    shippingAddress: "",
    city: "",
    district: "",
    postalCode: "",
    notes: "",
  });

  const [iframeToken, setIframeToken] = useState<string | null>(null);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);

  const createOrder = trpc.orders.create.useMutation({
    onSuccess: (data) => {
      const savedOrders = JSON.parse(localStorage.getItem("brandan-order-numbers") || "[]") as string[];
      localStorage.setItem("brandan-order-numbers", JSON.stringify(Array.from(new Set([data.orderNumber, ...savedOrders])).slice(0, 20)));

      if (data.iframeToken) {
        setIframeToken(data.iframeToken);
        setOrderNumber(data.orderNumber);
        toast.success("PayTR ödeme ekranı hazırlandı", {
          description: data.paymentNotice || `Sipariş No: ${data.orderNumber}`,
        });
      } else {
        toast.success("Sipariş oluşturuldu", {
          description: data.paymentNotice || `Sipariş No: ${data.orderNumber}`,
        });
        clearCart();
        if (data.ownerWhatsAppUrl) {
          window.open(data.ownerWhatsAppUrl, "_blank", "noopener,noreferrer");
        }
        navigate(`/siparis/${data.orderNumber}`);
      }
    },
    onError: (err) => {
      toast.error("Sipariş oluşturulamadı", { description: err.message });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      toast.error("Sepetiniz boş");
      return;
    }

    createOrder.mutate({
      ...form,
      items: items.map(item => ({
        productId: item.productId || undefined,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: String(item.unitPrice),
        totalPrice: String(item.unitPrice * item.quantity),
        width: item.width,
        height: item.height,
        color: item.color,
        material: item.material,
        customText: item.customText,
        designData: item.designData,
        designImage: item.designImage,
      })),
      totalAmount: String(total),
      origin: window.location.origin,
    });
  };

  const update = (field: string, value: string) =>
    setForm(prev => ({ ...prev, [field]: value }));

  if (items.length === 0 && !iframeToken) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="pt-24 container text-center py-20">
          <p className="text-muted-foreground mb-4">Sepetiniz boş.</p>
          <Link href="/sepet">
            <Button>Sepete Dön</Button>
          </Link>
        </div>
      </div>
    );
  }

  // PayTR iframe göster
  if (iframeToken) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <div className="pt-24 pb-16 container">
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center gap-2 mb-6">
              <Lock className="w-5 h-5 text-primary" />
              <h1 className="text-2xl font-bold">Güvenli Ödeme</h1>
              <Badge className="bg-green-500/10 text-green-400 border-green-500/20">SSL Korumalı</Badge>
            </div>
            <Card className="bg-card border-border">
              <CardContent className="p-0">
                <iframe
                  src={`https://www.paytr.com/odeme/guvenli/${iframeToken}`}
                  id="paytriframe"
                  frameBorder="0"
                  scrolling="no"
                  style={{ width: "100%", height: "600px" }}
                  title="PayTR Ödeme"
                />
              </CardContent>
            </Card>
            <p className="text-xs text-muted-foreground text-center mt-4">
              Ödeme işlemi PayTR güvenli altyapısı üzerinden gerçekleştirilmektedir.
              Kart bilgileriniz şifrelenerek iletilmektedir.
            </p>
            {orderNumber && (
              <div className="mt-4 text-center">
                <Link href={`/siparis/${orderNumber}`}>
                  <Button variant="outline" size="sm" className="border-border">
                    Sipariş Detayını Gör
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="container">
          <div className="flex items-center gap-3 mb-8">
            <Link href="/sepet">
              <Button variant="ghost" size="sm" className="text-muted-foreground">
                <ArrowLeft className="w-4 h-4 mr-1" />
                Sepete Dön
              </Button>
            </Link>
            <div className="h-4 w-px bg-border" />
            <h1 className="text-2xl font-black font-['Montserrat']">
              Sipariş <span className="text-gold-gradient">Bilgileri</span>
            </h1>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Form */}
            <div className="lg:col-span-2">
              <form onSubmit={handleSubmit} className="space-y-6">
                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="text-base">İletişim Bilgileri</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Label className="text-sm text-muted-foreground mb-1.5 block">Ad Soyad *</Label>
                        <Input
                          required
                          value={form.customerName}
                          onChange={e => update("customerName", e.target.value)}
                          placeholder="Ahmet Yılmaz"
                          className="bg-background border-border"
                        />
                      </div>
                      <div>
                        <Label className="text-sm text-muted-foreground mb-1.5 block">E-posta *</Label>
                        <Input
                          required
                          type="email"
                          value={form.customerEmail}
                          onChange={e => update("customerEmail", e.target.value)}
                          placeholder="ahmet@example.com"
                          className="bg-background border-border"
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-sm text-muted-foreground mb-1.5 block">Telefon *</Label>
                      <Input
                        required
                        type="tel"
                        value={form.customerPhone}
                        onChange={e => update("customerPhone", e.target.value)}
                        placeholder="05XX XXX XX XX"
                        className="bg-background border-border"
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="text-base">Teslimat Adresi</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label className="text-sm text-muted-foreground mb-1.5 block">Adres *</Label>
                      <Textarea
                        required
                        value={form.shippingAddress}
                        onChange={e => update("shippingAddress", e.target.value)}
                        placeholder="Mahalle, cadde, sokak, bina no, daire no..."
                        className="bg-background border-border"
                        rows={3}
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <Label className="text-sm text-muted-foreground mb-1.5 block">Şehir *</Label>
                        <Input
                          required
                          value={form.city}
                          onChange={e => update("city", e.target.value)}
                          placeholder="İstanbul"
                          className="bg-background border-border"
                        />
                      </div>
                      <div>
                        <Label className="text-sm text-muted-foreground mb-1.5 block">İlçe</Label>
                        <Input
                          value={form.district}
                          onChange={e => update("district", e.target.value)}
                          placeholder="Kadıköy"
                          className="bg-background border-border"
                        />
                      </div>
                      <div>
                        <Label className="text-sm text-muted-foreground mb-1.5 block">Posta Kodu</Label>
                        <Input
                          value={form.postalCode}
                          onChange={e => update("postalCode", e.target.value)}
                          placeholder="34000"
                          className="bg-background border-border"
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-sm text-muted-foreground mb-1.5 block">Sipariş Notu</Label>
                      <Textarea
                        value={form.notes}
                        onChange={e => update("notes", e.target.value)}
                        placeholder="Özel istekleriniz, logo dosyası bağlantısı..."
                        className="bg-background border-border"
                        rows={2}
                      />
                    </div>
                  </CardContent>
                </Card>

                <Button
                  type="submit"
                  disabled={createOrder.isPending}
                  className="w-full bg-primary text-primary-foreground hover:bg-primary/90 glow-gold font-bold py-6 text-base"
                >
                  {createOrder.isPending ? (
                    "İşleniyor..."
                  ) : (
                    <>
                      <Lock className="w-5 h-5 mr-2" />
                      Güvenli Ödemeye Geç
                      <CreditCard className="w-5 h-5 ml-2" />
                    </>
                  )}
                </Button>
              </form>
            </div>

            {/* Order Summary */}
            <div>
              <Card className="bg-card border-border sticky top-24">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4" />
                    Sipariş Özeti
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {items.map(item => (
                    <div key={item.id} className="flex justify-between text-sm">
                      <span className="text-muted-foreground truncate flex-1 mr-2">
                        {item.productName} ×{item.quantity}
                      </span>
                      <span className="font-medium shrink-0">
                        {(item.unitPrice * item.quantity).toLocaleString("tr-TR")} ₺
                      </span>
                    </div>
                  ))}

                  <div className="border-t border-border pt-3 space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Ara Toplam</span>
                      <span>{total.toLocaleString("tr-TR")} ₺</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Kargo</span>
                      <span className={total >= 500 ? "text-green-400" : ""}>
                        {total >= 500 ? "Ücretsiz" : "Hesaplanacak"}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-lg border-t border-border pt-2">
                      <span>Toplam</span>
                      <span className="text-primary">{total.toLocaleString("tr-TR")} ₺</span>
                    </div>
                  </div>

                  <div className="bg-primary/5 border border-primary/20 rounded-lg p-3 space-y-1.5 text-xs text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Lock className="w-3 h-3 text-primary" />
                      <span>SSL korumalı sipariş formu</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-3 h-3 text-primary" />
                      <span>PayTR bilgileri tanımlanınca kartla güvenli ödeme açılır</span>
                    </div>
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
