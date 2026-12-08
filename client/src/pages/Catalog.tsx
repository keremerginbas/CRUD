import { useState } from "react";
import { Link } from "wouter";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { products, categories } from "@/data/brandaContent";
import { ChevronRight, Search, SlidersHorizontal } from "lucide-react";
import { motion } from "framer-motion";
import { usePageSeo } from "@/hooks/usePageSeo";

export default function Catalog() {
  usePageSeo({
    title: "Branda Kataloğu - PVC, Şeffaf, Kamyon ve Mesh Brandalar",
    description: "Brandan'da PVC, şeffaf, mesh, kamyon, gölgelik ve reklam brandaları için ölçünüze özel tasarım yapın.",
    keywords: "branda kataloğu, pvc branda, şeffaf branda, mesh branda, kamyon brandası, gölgelik, reklam brandası",
    ogTitle: "Branda Kataloğu",
    ogDescription: "Tüm branda çeşitlerini görün ve ölçünüze özel tasarım yapın.",
    ogType: "website",
  });
  const [selectedCategory, setSelectedCategory] = useState<string>('Tümü');
  const [search, setSearch] = useState('');
  const filtered = products.filter((product) => (selectedCategory === 'Tümü' || product.category === selectedCategory) && (search.trim() === '' || `${product.name} ${product.shortDescription} ${product.category}`.toLowerCase().includes(search.toLowerCase())));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container">
          <div className="mb-10 max-w-3xl"><Badge className="mb-3 bg-primary/12 text-primary">Branda Ürünleri</Badge><h1 className="display-font text-4xl font-bold md:text-6xl">Uygun ürünleri seçin, ölçünüze göre tasarlayın.</h1><p className="mt-4 text-muted-foreground">Katalog artık üyelik gerektirmez. PVC, şeffaf, mesh, kamyon, gölgelik ve reklam brandaları doğrudan tasarım editörüne bağlanır.</p></div>
          <div className="industrial-card mb-8 rounded-3xl p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
              <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="PVC, şeffaf, kamyon, reklam..." value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
              <div className="flex flex-wrap gap-2"><Button variant={selectedCategory === 'Tümü' ? 'default' : 'outline'} size="sm" onClick={() => setSelectedCategory('Tümü')}>Tümü</Button>{categories.map((category) => <Button key={category} variant={selectedCategory === category ? 'default' : 'outline'} size="sm" onClick={() => setSelectedCategory(category)}>{category}</Button>)}</div>
            </div>
          </div>
          <div className="mb-5 flex items-center gap-2 text-sm text-muted-foreground"><SlidersHorizontal className="h-4 w-4" /> {filtered.length} ürün listeleniyor</div>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((product, index) => (
              <motion.div key={product.slug} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
                <Card className="industrial-card h-full overflow-hidden transition hover:-translate-y-1 hover:border-primary/50">
                  <Link href={`/katalog/${product.slug}`}>
                    <div className="cursor-pointer">
                      <div className="relative h-44 overflow-hidden bg-slate-950 p-6"><div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_0%,rgba(249,115,22,.3),transparent_55%)]" /><div className="cloth-wave wave-edge relative h-full rounded-2xl" style={{ background: `linear-gradient(135deg, ${product.colors[0]}, ${product.colors[1] || '#111827'})` }} />{product.isFeatured && <Badge className="absolute left-4 top-4 bg-primary text-primary-foreground">Öne Çıkan</Badge>}</div>
                      <CardContent className="p-5"><Badge variant="outline" className="mb-3">{product.category}</Badge><h3 className="display-font text-2xl font-bold">{product.name}</h3><p className="mt-2 min-h-12 text-sm leading-6 text-muted-foreground">{product.shortDescription}</p><div className="mt-5 flex items-center justify-between"><div><div className="text-xs text-muted-foreground">m² başına</div><div className="text-2xl font-bold text-primary">{product.pricePerSqm.toLocaleString('tr-TR')} ₺</div></div><Button size="sm" variant="outline" className="bg-card/60">İncele <ChevronRight className="ml-1 h-4 w-4" /></Button></div></CardContent>
                    </div>
                  </Link>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
