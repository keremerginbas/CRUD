import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { company } from "@/data/brandaContent";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { usePageSeo } from "@/hooks/usePageSeo";

export default function Contact() {
  usePageSeo({
    title: "İletişim - Branda Teklifi ve Danışmanlık",
    description: "Brandan'dan branda teklifi isteyin. Giriş yapmadan hızlıca ölçü, renk ve montaj detaylarını paylasıarak teklif alabilirsiniz.",
    keywords: "İletişim, branda teklifi, danışmanlık, WhatsApp, telefon",
    ogTitle: "İletişim - Branda Teklifi",
    ogDescription: "Brandan'dan hızlıca teklif isteyin.",
    ogType: "website",
  });
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
          <div><h1 className="display-font text-4xl font-bold md:text-6xl">Branda teklifi ve proje danışmanlığı</h1><p className="mt-5 text-lg leading-8 text-muted-foreground">Ölçü, renk, kullanım alanı ve montaj detaylarını paylaşın. Giriş yapmadan hızlıca teklif isteyebilirsiniz.</p><div className="mt-8 space-y-4"><div className="flex gap-3"><Phone className="h-5 w-5 text-primary" /> {company.phone}</div><div className="flex gap-3"><Mail className="h-5 w-5 text-primary" /> {company.email}</div><div className="flex gap-3"><MapPin className="h-5 w-5 text-primary" /> {company.address}</div></div><a href={`https://wa.me/${company.whatsapp}`}><Button className="mt-8 bg-primary text-primary-foreground"><MessageCircle className="mr-2 h-5 w-5" /> WhatsApp’tan Hızlı Yaz</Button></a></div>
          <Card className="industrial-card"><CardContent className="p-6"><h2 className="display-font mb-5 text-2xl font-bold">Teklif Formu</h2><div className="grid gap-4"><Input placeholder="Ad Soyad" /><Input placeholder="Telefon" /><Input placeholder="Ürün tipi: PVC / şeffaf / kamyon..." /><Input placeholder="Yaklaşık ölçü: örn. 3 x 2 metre" /><Textarea placeholder="Kullanım alanı, renk, montaj ve teslimat notları" rows={6} /><Button className="bg-primary text-primary-foreground">Form Bilgilerini Hazırla</Button><p className="text-xs text-muted-foreground">Not: Bu statik form demo olarak bırakıldı. Hosting sonrası Formspree, Netlify Forms veya kendi PHP/Node form sisteminize bağlanabilir.</p></div></CardContent></Card>
        </div>
      </main>
      <Footer />
    </div>
  );
}
