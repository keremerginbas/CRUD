import { Link } from "wouter";
import { Layers, Phone, Mail, MapPin, Clock } from "lucide-react";
import { company } from "@shared/site";
import { products } from "@shared/catalog";
import WhatsAppIcon from "@/components/WhatsAppIcon";

const quickLinks = [
  ["/", "Ana Sayfa"],
  ["/katalog", "Ürünler"],
  ["/tasarim-editoru", "Tasarım Editörü"],
  ["/kartvizit", "Kartvizit"],
  ["/hakkimizda", "Hakkımızda"],
  ["/gecmis-calismalar", "Geçmiş Çalışmalar"],
  ["/blog", "Blog"],
  ["/iletisim", "İletişim"],
  ["/siparislerim", "Sipariş Sorgula"],
] as const;

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-border/70 bg-card/45">
      <div className="container py-14">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <Layers className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="display-font text-xl font-bold">{company.name}</span>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              PVC branda, şeffaf branda, kamyon brandası ve reklam brandası için ölçüye özel tasarım, üretim ve online
              sipariş. Ömür Delibal tarafından yönetilmektedir.
            </p>
            <a
              href={`https://wa.me/${company.whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
            >
              <WhatsAppIcon className="h-4 w-4" /> WhatsApp’tan Teklif Al
            </a>
          </div>

          <nav aria-label="Hızlı bağlantılar">
            <h2 className="mb-4 text-base font-bold">Hızlı Bağlantılar</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {quickLinks.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="hover:text-primary">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Ürünler">
            <h2 className="mb-4 text-base font-bold">Ürünler</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {products.map((product) => (
                <li key={product.slug}>
                  <Link href={`/katalog/${product.slug}`} className="hover:text-primary">
                    {product.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className="mb-4 text-base font-bold">İletişim</h2>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li className="flex gap-3">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <a href={`tel:${company.phoneE164}`} className="hover:text-primary">
                  {company.phone}
                </a>
              </li>
              <li className="flex gap-3">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <a href={`mailto:${company.email}`} className="hover:text-primary">
                  {company.email}
                </a>
              </li>
              <li className="flex gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> {company.address}
              </li>
              <li className="flex gap-3">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> {company.hours}
              </li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-border/70 py-5">
        <div className="container flex flex-col justify-between gap-3 text-xs text-muted-foreground md:flex-row">
          <span>
            © {year} {company.legalName}. Tüm hakları saklıdır.
          </span>
          <div className="flex gap-4">
            <Link href="/kvkk" className="hover:text-primary">
              KVKK Aydınlatma Metni
            </Link>
            <Link href="/gizlilik" className="hover:text-primary">
              Gizlilik Politikası
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
