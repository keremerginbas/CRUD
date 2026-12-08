import { Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { company } from "@shared/site";
import { CheckCircle2, Eye, Headphones, Mail, Phone, Ruler } from "lucide-react";

const values = [
  {
    icon: Ruler,
    title: "Ölçüye özel üretim",
    description: "Standart ölçülerle sınırlı kalmadan, ihtiyacınız olan ölçüde branda hazırlıyoruz.",
  },
  {
    icon: Eye,
    title: "Şeffaf fiyat",
    description: "m² fiyatları sitede açıkça yer alır; ölçünüzü girdiğinizde tutarı sipariş vermeden önce görürsünüz.",
  },
  {
    icon: CheckCircle2,
    title: "Özenli işçilik",
    description: "Kaynak, kuşgözü ve kenar güçlendirme gibi detayları kullanım alanına göre planlıyoruz.",
  },
  {
    icon: Headphones,
    title: "Ulaşılabilir destek",
    description: "Sorularınız ve teklif talepleriniz için telefon, WhatsApp ve e-posta ile bize ulaşabilirsiniz.",
  },
];

const steps = [
  { title: "İhtiyacı belirleme", description: "Kullanım alanınızı, ölçünüzü ve beklentinizi öğreniriz." },
  {
    title: "Tasarım",
    description: "Online tasarım editöründe brandanızı kendiniz oluşturabilir ya da tasarım için bizden destek alabilirsiniz.",
  },
  { title: "Fiyat ve onay", description: "Malzeme, ölçü ve fiyat bilgisi netleşir; onayınızla sipariş oluşturulur." },
  { title: "Üretim", description: "Onaylanan ölçü ve tasarıma göre brandanız üretilir." },
  { title: "Teslimat", description: "Hazırlanan siparişiniz kargo ile adresinize gönderilir." },
];

export default function About() {
  return (
    <PageLayout>
      <section className="page-hero">
        <div className="container max-w-4xl">
          <h1 className="display-font mb-6 text-4xl font-bold md:text-5xl">Hakkımızda</h1>
          <p className="text-xl leading-8 text-muted-foreground">
            {company.name}, Ömür Delibal tarafından kurulan; özel ölçü branda tasarımı, üretimi ve online siparişini
            tek yerde sunan bir branda atölyesidir.
          </p>
        </div>
      </section>

      <section className="py-16">
        <div className="container max-w-4xl">
          <h2 className="display-font mb-6 text-3xl font-bold">Ne yapıyoruz?</h2>
          <div className="space-y-4 text-muted-foreground">
            <p>
              PVC branda, şeffaf branda, mesh branda, kamyon ve dorse brandası, gölgelik ve reklam brandası
              üretiyoruz. Her sipariş, müşterinin verdiği ölçüye ve kullanım alanına göre hazırlanır.
            </p>
            <p>
              Sitemizdeki tasarım editörüyle ölçünüzü, renginizi, yazınızı ve logonuzu belirleyip sonucu 3D ön
              izlemede görebilir, fiyatı anında öğrenerek siparişinizi online verebilirsiniz.
            </p>
            <p>Hizmet bölgelerimiz: {company.serviceAreas.join(", ")}.</p>
          </div>
        </div>
      </section>

      <section className="bg-card/35 py-16">
        <div className="container max-w-4xl">
          <h2 className="display-font mb-10 text-3xl font-bold">Çalışma anlayışımız</h2>
          <div className="grid gap-6 md:grid-cols-2">
            {values.map(({ icon: Icon, title, description }) => (
              <div key={title} className="industrial-card rounded-2xl p-6">
                <Icon className="mb-4 h-8 w-8 text-primary" aria-hidden="true" />
                <h3 className="mb-2 text-xl font-bold">{title}</h3>
                <p className="text-muted-foreground">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="container max-w-4xl">
          <h2 className="display-font mb-10 text-3xl font-bold">Çalışma sürecimiz</h2>
          <ol className="space-y-8">
            {steps.map((item, index) => (
              <li key={item.title} className="flex gap-6">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground">
                  {index + 1}
                </span>
                <div>
                  <h3 className="mb-1 text-xl font-bold">{item.title}</h3>
                  <p className="text-muted-foreground">{item.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-card/35 py-16">
        <div className="container max-w-4xl text-center">
          <h2 className="display-font mb-4 text-3xl font-bold">Bize ulaşın</h2>
          <p className="mb-8 text-lg text-muted-foreground">
            Sorularınız ve teklif talepleriniz için bizimle iletişime geçin. {company.hours}
          </p>
          <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg">
              <a href={`https://wa.me/${company.whatsapp}`} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon className="h-5 w-5" /> WhatsApp
              </a>
            </Button>
            <Button asChild size="lg" variant="outline" className="bg-card/60">
              <a href={`tel:${company.phoneE164}`}>
                <Phone className="h-5 w-5" aria-hidden="true" /> {company.phone}
              </a>
            </Button>
            <Button asChild size="lg" variant="outline" className="bg-card/60">
              <a href={`mailto:${company.email}`}>
                <Mail className="h-5 w-5" aria-hidden="true" /> {company.email}
              </a>
            </Button>
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            Ya da{" "}
            <Link href="/iletisim" className="font-semibold text-primary hover:underline">
              iletişim formunu
            </Link>{" "}
            doldurun.
          </p>
        </div>
      </section>
    </PageLayout>
  );
}
