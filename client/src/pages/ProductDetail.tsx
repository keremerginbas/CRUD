import { useParams, Link } from "wouter";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { products } from "@/data/brandaContent";
import { ArrowRight, CheckCircle, ChevronLeft, Palette, Ruler } from "lucide-react";

export default function ProductDetail() {
  const params = useParams<{ slug: string }>();
  const product = products.find((item) => item.slug === params.slug);

  if (!product) {
    return <div className="min-h-screen bg-background text-foreground"><Navbar /><div className="container pt-32 text-center"><p className="text-muted-foreground">Ürün bulunamadı.</p><Link href="/katalog"><Button className="mt-4">Kataloğa Dön</Button></Link></div></div>;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container">
          <div className="mb-8 flex items-center gap-2 text-sm text-muted-foreground"><Link href="/katalog"><span className="cursor-pointer hover:text-primary">Ürünler</span></Link><ChevronLeft className="h-4 w-4 rotate-180" /><span className="text-foreground">{product.name}</span></div>
          <div className="grid gap-12 lg:grid-cols-[.95fr_1.05fr]">
            <div className="industrial-card relative overflow-hidden rounded-[2rem] bg-slate-950 p-8"><div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(249,115,22,.25),transparent_55%)]" /><div className="cloth-wave wave-edge relative aspect-[4/2.35] rounded-3xl border-4 border-black/30" style={{ background: `linear-gradient(135deg, ${product.colors[0]}, ${product.colors[1] || '#111827'})` }}><div className="absolute inset-x-10 top-6 h-2 rounded-full bg-white/20" /><div className="absolute inset-x-8 bottom-6 h-2 rounded-full bg-black/20" /></div></div>
            <div>
              <Badge className="mb-4 bg-primary/12 text-primary">{product.category}</Badge>
              <h1 className="display-font text-4xl font-bold md:text-6xl">{product.name}</h1>
              <div className="mt-5 flex items-baseline gap-3"><span className="text-4xl font-bold text-primary">{product.pricePerSqm.toLocaleString('tr-TR')} ₺</span><span className="text-muted-foreground">/ m² başlangıç</span></div>
              <p className="mt-6 text-lg leading-8 text-muted-foreground">{product.description}</p>
              <Card className="industrial-card mt-6"><CardContent className="p-5"><h3 className="mb-3 flex items-center gap-2 font-bold"><Ruler className="h-4 w-4 text-primary" /> Ölçü Aralığı</h3><div className="grid grid-cols-2 gap-4 text-sm text-muted-foreground"><div><b className="text-foreground">Genişlik:</b> {product.minWidth}m - {product.maxWidth}m</div><div><b className="text-foreground">Yükseklik:</b> {product.minHeight}m - {product.maxHeight}m</div></div></CardContent></Card>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">{product.features.map((feature) => <div key={feature} className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle className="h-4 w-4 text-primary" /> {feature}</div>)}</div>
              <div className="mt-6"><h3 className="mb-2 font-bold">Kullanım Alanları</h3><div className="flex flex-wrap gap-2">{product.applications.map((item) => <Badge key={item} variant="outline">{item}</Badge>)}</div></div>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row"><Link href={`/tasarim-editoru/${product.slug}`}><Button size="lg" className="bg-primary text-primary-foreground hover:bg-primary/90"><Palette className="mr-2 h-5 w-5" /> Editörde Tasarla <ArrowRight className="ml-2 h-5 w-5" /></Button></Link><Link href="/iletisim"><Button size="lg" variant="outline" className="bg-card/60">Teklif Al</Button></Link></div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
