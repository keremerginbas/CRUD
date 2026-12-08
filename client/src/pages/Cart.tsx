import { Link, useLocation } from "wouter";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/stores/cartStore";
import { ShoppingCart, Trash2, Plus, Minus, ArrowRight, Layers, Tag } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export default function Cart() {
  const [, navigate] = useLocation();
  const { items, removeItem, updateQty, getTotalPrice, clearCart } = useCartStore();
  const total = getTotalPrice();

  if (items.length === 0) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <div className="pt-24 pb-16 container">
          <div className="max-w-md mx-auto text-center py-20">
            <div className="w-24 h-24 rounded-full bg-card border border-border flex items-center justify-center mx-auto mb-6">
              <ShoppingCart className="w-10 h-10 text-muted-foreground" />
            </div>
            <h2 className="text-2xl font-bold mb-3">Sepetiniz Boş</h2>
            <p className="text-muted-foreground mb-8">
              Henüz sepetinize ürün eklemediniz. 3D editörümüzle kendi brandanızı tasarlayın!
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link href="/tasarim-editoru">
                <Button className="bg-primary text-primary-foreground hover:bg-primary/90 glow-gold">
                  Hemen Tasarla
                </Button>
              </Link>
              <Link href="/katalog">
                <Button variant="outline" className="border-border">
                  Kataloğa Bak
                </Button>
              </Link>
            </div>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="container">
          <div className="mb-8">
            <h1 className="text-3xl font-black font-['Montserrat'] mb-2">
              Alışveriş <span className="text-gold-gradient">Sepetim</span>
            </h1>
            <p className="text-muted-foreground">{items.length} ürün</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Cart Items */}
            <div className="lg:col-span-2 space-y-4">
              <AnimatePresence>
                {items.map((item) => (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    layout
                  >
                    <Card className="bg-card border-border">
                      <CardContent className="p-5">
                        <div className="flex gap-4">
                          <div className="w-24 h-20 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 border border-border overflow-hidden">
                            {item.designImage ? (
                              <img
                                src={item.designImage}
                                alt={`${item.productName} tasarım ön izlemesi`}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div
                                className="w-12 h-12 rounded"
                                style={{ backgroundColor: item.color || "#333" }}
                              />
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <h3 className="font-semibold text-sm mb-1 truncate">{item.productName}</h3>
                            <div className="flex flex-wrap gap-2 mb-3">
                              {item.width && item.height && (
                                <Badge variant="outline" className="text-xs border-border text-muted-foreground">
                                  {item.width}×{item.height}m
                                </Badge>
                              )}
                              {item.material && (
                                <Badge variant="outline" className="text-xs border-border text-muted-foreground">
                                  {item.material}
                                </Badge>
                              )}
                              {item.color && (
                                <Badge variant="outline" className="text-xs border-border text-muted-foreground flex items-center gap-1">
                                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                                  {item.color}
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center justify-between">
                              {/* Quantity controls */}
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7 border-border"
                                  onClick={() => item.quantity > 1 ? updateQty(item.id, item.quantity - 1) : removeItem(item.id)}
                                >
                                  <Minus className="w-3 h-3" />
                                </Button>
                                <span className="w-8 text-center text-sm font-medium">{item.quantity}</span>
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="h-7 w-7 border-border"
                                  onClick={() => updateQty(item.id, item.quantity + 1)}
                                >
                                  <Plus className="w-3 h-3" />
                                </Button>
                              </div>

                              <div className="flex items-center gap-3">
                                <span className="font-bold text-primary">
                                  {(item.unitPrice * item.quantity).toLocaleString("tr-TR")} ₺
                                </span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                  onClick={() => removeItem(item.id)}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                ))}
              </AnimatePresence>

              <div className="flex justify-between items-center pt-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => clearCart()}
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Sepeti Temizle
                </Button>
                <Link href="/tasarim-editoru">
                  <Button variant="outline" size="sm" className="border-border">
                    + Ürün Ekle
                  </Button>
                </Link>
              </div>
            </div>

            {/* Order Summary */}
            <div>
              <Card className="bg-card border-border sticky top-24">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg">Sipariş Özeti</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Items summary */}
                  <div className="space-y-2">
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
                  </div>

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
                    {total >= 500 && (
                      <div className="flex items-center gap-2 text-xs text-green-400 bg-green-400/10 rounded-lg p-2">
                        <Tag className="w-3 h-3" />
                        Ücretsiz kargo kazandınız!
                      </div>
                    )}
                  </div>

                  <div className="border-t border-border pt-3">
                    <div className="flex justify-between font-bold text-lg">
                      <span>Toplam</span>
                      <span className="text-primary">{total.toLocaleString("tr-TR")} ₺</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">KDV dahil</p>
                  </div>

                  <Button
                    className="w-full bg-primary text-primary-foreground hover:bg-primary/90 glow-gold font-bold py-6"
                    onClick={() => navigate("/odeme")}
                  >
                    Ödemeye Geç
                    <ArrowRight className="w-5 h-5 ml-2" />
                  </Button>

                  <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
                    <span>🔒 Güvenli Ödeme</span>
                    <span>🚚 Hızlı Kargo</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
