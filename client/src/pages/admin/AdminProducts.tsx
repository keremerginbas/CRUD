import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import Navbar from "@/components/Navbar";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/_core/hooks/useAuth";
import { Layers, ArrowLeft, Edit, Star } from "lucide-react";

export default function AdminProducts() {
  const { user, isAuthenticated } = useAuth();
  const { data: products, isLoading } = trpc.products.list.useQuery();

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

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="container">
          <div className="flex items-center gap-3 mb-8">
            <Link href="/admin">
              <Button variant="ghost" size="sm" className="text-muted-foreground">
                <ArrowLeft className="w-4 h-4 mr-1" />
                Admin Panel
              </Button>
            </Link>
            <div className="h-4 w-px bg-border" />
            <h1 className="text-2xl font-black font-['Montserrat']">
              Ürün <span className="text-gold-gradient">Yönetimi</span>
            </h1>
          </div>

          <Card className="bg-card border-border">
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-6 space-y-3">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="h-16 bg-muted rounded-lg animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {products?.map(product => (
                    <div key={product.id} className="flex items-center justify-between p-4">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Layers className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <div className="font-semibold text-sm flex items-center gap-2">
                            {product.name}
                            {product.isFeatured && (
                              <Star className="w-3.5 h-3.5 text-primary fill-primary" />
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {parseFloat(String(product.pricePerSqm)).toLocaleString("tr-TR")} ₺/m²
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant="outline" className="border-border text-muted-foreground text-xs">
                          {product.isActive ? "Aktif" : "Pasif"}
                        </Badge>
                        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => {
                          // Toast for not-yet-implemented feature
                          import("sonner").then(({ toast }) => toast.info("Ürün düzenleme yakında!"));
                        }}>
                          <Edit className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
