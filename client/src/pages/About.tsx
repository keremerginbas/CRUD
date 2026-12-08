import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { usePageSeo } from "@/hooks/usePageSeo";
import { CheckCircle2, Zap, Shield, Headphones } from "lucide-react";

export default function About() {
  usePageSeo({
    title: "Hakkımızda | Brandan",
    description: "Brandan hakkında bilgi. Ömür Delibal tarafından kurulan, özel ölçü branda üretimi yapan profesyonel atölye.",
    keywords: "hakkımızda, brandan, branda üretimi, özel ölçü",
    ogTitle: "Hakkımızda | Brandan",
    ogDescription: "Brandan - Profesyonel branda tasarım ve üretim hizmetleri.",
  });

  const values = [
    {
      icon: <CheckCircle2 className="h-8 w-8 text-primary" />,
      title: "Kalite",
      description: "Her branda, en yüksek kalite standartlarıyla üretilir. Malzeme seçiminden teslimata kadar her aşama kontrol edilir."
    },
    {
      icon: <Zap className="h-8 w-8 text-primary" />,
      title: "Hız",
      description: "Hızlı teklif, hızlı üretim, hızlı teslimat. Müşteri memnuniyeti için zamanı verimli kullanırız."
    },
    {
      icon: <Shield className="h-8 w-8 text-primary" />,
      title: "Güvenilirlik",
      description: "Yılların deneyimi ve binlerce memnun müşteri. Brandan, güvenilir bir iş ortağıdır."
    },
    {
      icon: <Headphones className="h-8 w-8 text-primary" />,
      title: "Destek",
      description: "Sorularınız, teklif talebiniz veya sorunlarınız için her zaman yanınızdayız."
    }
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main>
        {/* Hero Section */}
        <section className="py-20 bg-gradient-to-br from-primary/10 to-transparent">
          <div className="container max-w-4xl">
            <h1 className="text-5xl font-bold mb-6">Hakkımızda</h1>
            <p className="text-xl text-muted-foreground mb-8">
              Brandan, Ömür Delibal tarafından kurulan, özel ölçü branda tasarım ve üretim hizmetleri sunan profesyonel bir atölyedir.
            </p>
          </div>
        </section>

        {/* Our Story */}
        <section className="py-16">
          <div className="container max-w-4xl">
            <div className="grid md:grid-cols-2 gap-12 items-center">
              <div>
                <h2 className="text-3xl font-bold mb-6">Hikayemiz</h2>
                <p className="text-muted-foreground mb-4">
                  Brandan, branda endüstrisinde yıllarca deneyim kazanan Ömür Delibal tarafından kurulmuştur. Müşterilerin ihtiyaçlarını anlamak ve onlara en iyi çözümleri sunmak amacıyla bu yolculuğa çıktık.
                </p>
                <p className="text-muted-foreground mb-4">
                  Geleneksel üretim yöntemlerini modern teknoloji ile birleştirerek, her müşteriye özel ölçü ve tasarımda branda sunuyoruz.
                </p>
                <p className="text-muted-foreground">
                  Bugün, Türkiye'nin birçok bölgesinde memnun müşterilerimiz bulunmaktadır. Kalite, hız ve güvenilirlik, bizi rakiplerinden ayıran temel değerlerimizdir.
                </p>
              </div>
              <div className="bg-gradient-to-br from-primary/20 to-primary/5 rounded-2xl p-8 border border-primary/20">
                <div className="space-y-4">
                  <div>
                    <div className="text-4xl font-bold text-primary">1000+</div>
                    <div className="text-sm text-muted-foreground">Tamamlanan Proje</div>
                  </div>
                  <div>
                    <div className="text-4xl font-bold text-primary">500+</div>
                    <div className="text-sm text-muted-foreground">Memnun Müşteri</div>
                  </div>
                  <div>
                    <div className="text-4xl font-bold text-primary">15+</div>
                    <div className="text-sm text-muted-foreground">Yıl Deneyim</div>
                  </div>
                  <div>
                    <div className="text-4xl font-bold text-primary">24/7</div>
                    <div className="text-sm text-muted-foreground">Müşteri Desteği</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Our Values */}
        <section className="py-16 bg-muted/30">
          <div className="container max-w-4xl">
            <h2 className="text-3xl font-bold mb-12 text-center">Değerlerimiz</h2>
            <div className="grid md:grid-cols-2 gap-8">
              {values.map((value, index) => (
                <div key={index} className="bg-background rounded-lg p-6 border border-border/50">
                  <div className="mb-4">{value.icon}</div>
                  <h3 className="text-xl font-bold mb-3">{value.title}</h3>
                  <p className="text-muted-foreground">{value.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Our Process */}
        <section className="py-16">
          <div className="container max-w-4xl">
            <h2 className="text-3xl font-bold mb-12">Çalışma Sürecimiz</h2>
            <div className="space-y-8">
              {[
                {
                  step: "1",
                  title: "Danışma",
                  description: "Müşterinin ihtiyaçlarını, kullanım alanını ve bütçesini anlarız."
                },
                {
                  step: "2",
                  title: "Tasarım",
                  description: "Online tasarım editörümüzü kullanarak kendi tasarımınızı oluşturabilir veya biz tasarlaması yapabiliriz."
                },
                {
                  step: "3",
                  title: "Teklif",
                  description: "Detaylı teklif sunuyoruz. Malzeme, ölçü, teslimat süresi ve fiyat açıkça belirtilir."
                },
                {
                  step: "4",
                  title: "Üretim",
                  description: "Onaylanan tasarım doğrultusunda, profesyonel ekibimiz brandayı üretir."
                },
                {
                  step: "5",
                  title: "Kalite Kontrol",
                  description: "Her branda, teslimattan önce kapsamlı kalite kontrolünden geçer."
                },
                {
                  step: "6",
                  title: "Teslimat",
                  description: "Güvenli kargo ile müşteriye ulaştırılır. Kurulum desteği sağlanır."
                }
              ].map((item, index) => (
                <div key={index} className="flex gap-6">
                  <div className="flex-shrink-0">
                    <div className="flex items-center justify-center h-12 w-12 rounded-lg bg-primary text-primary-foreground font-bold">
                      {item.step}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-xl font-bold mb-2">{item.title}</h3>
                    <p className="text-muted-foreground">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Contact CTA */}
        <section className="py-16 bg-primary/10">
          <div className="container max-w-4xl text-center">
            <h2 className="text-3xl font-bold mb-6">Bize Ulaşın</h2>
            <p className="text-lg text-muted-foreground mb-8">
              Sorularınız, teklif talebiniz veya işbirliği için bizimle iletişime geçin.
            </p>
            <div className="space-y-4">
              <p><strong>Telefon:</strong> +90 541 866 3030</p>
              <p><strong>Email:</strong> info@brandan.com.tr</p>
              <p><strong>WhatsApp:</strong> +90 541 866 3030</p>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
