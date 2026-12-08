import { Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MAX_QUANTITY, getItemUnitPrice, useCartStore } from "@/stores/cartStore";
import { formatPrice, formatSize } from "@/lib/orderStatus";
import { ShoppingCart, Trash2, Plus, Minus, ArrowRight, Lock, PenTool } from "lucide-react";

export default function Cart() {
  const items = useCartStore((state) => state.items);
  const removeItem = useCartStore((state) => state.removeItem);
  const updateQty = useCartStore((state) => state.updateQty);
  const clearCart = useCartStore((state) => state.clearCart);

  const total = items.reduce((sum, item) => sum + getItemUnitPrice(item) * item.quantity, 0);

  if (items.length === 0) {
    return (
      <PageLayout className="pb-16 pt-28">
        <div className="container">
          <div className="mx-auto max-w-md py-16 text-center">
            <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full border border-border bg-card">
              <ShoppingCart className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
            </div>
            <h1 className="display-font mb-3 text-2xl font-bold">Sepetiniz boş</h1>
            <p className="mb-8 text-muted-foreground">
              Henüz sepetinize ürün eklemediniz. Tasarım editöründe brandanızı ölçünüze göre oluşturabilirsiniz.
            </p>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild>
                <Link href="/tasarim-editoru">
                  <PenTool className="h-4 w-4" aria-hidden="true" /> Hemen Tasarla
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/katalog">Ürünleri İncele</Link>
              </Button>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <div className="mb-8">
          <h1 className="display-font mb-2 text-3xl font-bold">Sepetim</h1>
          <p className="text-muted-foreground">{items.length} kalem</p>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <ul className="space-y-4">
              {items.map((item) => {
                const unitPrice = getItemUnitPrice(item);
                return (
                  <li key={item.id}>
                    <Card className="border-border bg-card py-0">
                      <CardContent className="p-5">
                        <div className="flex gap-4">
                          <div className="flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                            {item.designImage ? (
                              <img
                                src={item.designImage}
                                alt={`${item.productName} tasarım ön izlemesi`}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div
                                className="h-12 w-12 rounded border border-border"
                                style={{ backgroundColor: item.color || "var(--muted-foreground)" }}
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <h2 className="mb-1 truncate text-sm font-semibold">{item.productName}</h2>
                            <div className="mb-3 flex flex-wrap gap-2">
                              {item.kind !== "card" && (
                                <Badge variant="outline" className="text-xs text-muted-foreground">
                                  {formatSize(item.width, item.height)}
                                </Badge>
                              )}
                              {item.material && (
                                <Badge variant="outline" className="text-xs text-muted-foreground">
                                  {item.material}
                                </Badge>
                              )}
                              {item.color && (
                                <Badge variant="outline" className="flex items-center gap-1 text-xs text-muted-foreground">
                                  <span
                                    className="h-3 w-3 rounded-full border border-border"
                                    style={{ backgroundColor: item.color }}
                                    aria-hidden="true"
                                  />
                                  Renk
                                </Badge>
                              )}
                              {item.customText && (
                                <Badge variant="outline" className="max-w-full truncate text-xs text-muted-foreground">
                                  Yazı: {item.customText}
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-3">
                              {item.kind === "card" ? (
                                // Kartvizit paket olarak satılır; adet tasarım ekranında seçilir.
                                <Link href="/kartvizit/tasarla" className="rounded text-xs text-primary underline underline-offset-2">
                                  Tasarımı düzenle
                                </Link>
                              ) : (
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="outline"
                                  size="icon-sm"
                                  aria-label={`${item.productName} adedini azalt`}
                                  disabled={item.quantity <= 1}
                                  onClick={() => updateQty(item.id, item.quantity - 1)}
                                >
                                  <Minus className="h-3 w-3" aria-hidden="true" />
                                </Button>
                                <span className="w-8 text-center text-sm font-medium" aria-label={`Adet: ${item.quantity}`}>
                                  {item.quantity}
                                </span>
                                <Button
                                  variant="outline"
                                  size="icon-sm"
                                  aria-label={`${item.productName} adedini artır`}
                                  disabled={item.quantity >= MAX_QUANTITY}
                                  onClick={() => updateQty(item.id, item.quantity + 1)}
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                </Button>
                              </div>
                              )}

                              <div className="flex items-center gap-3">
                                <div className="text-right">
                                  <div className="font-bold text-primary">{formatPrice(unitPrice * item.quantity)}</div>
                                  {item.quantity > 1 && (
                                    <div className="text-xs text-muted-foreground">Adet: {formatPrice(unitPrice)}</div>
                                  )}
                                </div>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-muted-foreground hover:text-destructive"
                                  aria-label={`${item.productName} ürününü sepetten çıkar`}
                                  onClick={() => removeItem(item.id)}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-center justify-between pt-2">
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => clearCart()}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Sepeti Temizle
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/tasarim-editoru">
                  <Plus className="h-4 w-4" aria-hidden="true" /> Yeni Tasarım Ekle
                </Link>
              </Button>
            </div>
          </div>

          <div>
            <Card className="sticky top-24 border-border bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">
                  <h2>Sipariş Özeti</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-2">
                  {items.map((item) => (
                    <li key={item.id} className="flex justify-between text-sm">
                      <span className="mr-2 flex-1 truncate text-muted-foreground">
                        {item.productName}{item.kind === "card" ? "" : ` × ${item.quantity}`}
                      </span>
                      <span className="shrink-0 font-medium">{formatPrice(getItemUnitPrice(item) * item.quantity)}</span>
                    </li>
                  ))}
                </ul>

                <div className="border-t border-border pt-3">
                  <div className="flex justify-between text-lg font-bold">
                    <span>Toplam</span>
                    <span className="text-primary">{formatPrice(total)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Fiyatlar m² üzerinden hesaplanır. Kargo ve teslimat bilgisi sipariş sonrasında paylaşılır.
                  </p>
                </div>

                <Button asChild size="lg" className="h-12 w-full font-bold">
                  <Link href="/odeme">
                    Siparişi Tamamla
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Link>
                </Button>

                <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Ödeme adımı güvenli bağlantı üzerinden yapılır
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
