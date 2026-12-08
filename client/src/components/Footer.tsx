import { Link } from "wouter";
import { Layers, Phone, Mail, MapPin, MessageCircle } from "lucide-react";
import { company, products } from "@/data/brandaContent";

export default function Footer() {
  return (
    <footer className="border-t border-border/70 bg-card/45">
      <div className="container py-14">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground"><Layers className="h-5 w-5" /></div>
              <div className="display-font text-xl font-bold">Brandan</div>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">PVC branda, şeffaf branda, kamyon brandası ve reklam brandası için ölçüye özel üretim, tasarım ve hızlı teklif akışı. Ömür Delibal tarafından yönetilmektedir.</p>
            <a href={`https://wa.me/${company.whatsapp}`} className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
              <MessageCircle className="h-4 w-4" /> WhatsApp Teklif
            </a>
          </div>
          <div>
            <h4 className="mb-4 font-bold">Hızlı Linkler</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">              {[['/', 'Ana Sayfa'], ['/katalog','Ürünler'], ['/tasarim-editoru','Tasarım Editörü'], ['/hakkimizda','Hakkımızda'], ['/gecmis-calismalar','Geçmiş Çalışmalar'], ['/blog','Blog'], ['/iletisim','İletişim']].map(([href,label]) => (
                <li key={href}><Link href={href}><span className="cursor-pointer hover:text-primary">{label}</span></Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-4 font-bold">Ürünler</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {products.slice(0, 6).map((product) => (
                <li key={product.slug}><Link href={`/katalog/${product.slug}`}><span className="cursor-pointer hover:text-primary">{product.name}</span></Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-4 font-bold">İletişim</h4>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li className="flex gap-3"><Phone className="mt-0.5 h-4 w-4 text-primary" /> {company.phone}</li>
              <li className="flex gap-3"><Mail className="mt-0.5 h-4 w-4 text-primary" /> {company.email}</li>
              <li className="flex gap-3"><MapPin className="mt-0.5 h-4 w-4 text-primary" /> {company.address}</li>
            </ul>
            <p className="mt-4 rounded-2xl border border-border bg-background/50 p-3 text-xs text-muted-foreground">{company.hours}</p>
          </div>
        </div>
      </div>
      <div className="border-t border-border/70 py-5">
        <div className="container flex flex-col justify-between gap-3 text-xs text-muted-foreground md:flex-row">
          <span>© 2026 Brandan. Tüm hakları saklıdır.</span>
          <div className="flex gap-4">
            <a href="/kvkk" className="hover:text-primary">KVKK</a>
            <a href="/gizlilik" className="hover:text-primary">Gizlilik Politikası</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
