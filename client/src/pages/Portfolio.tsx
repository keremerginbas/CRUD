import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { usePageSeo } from "@/hooks/usePageSeo";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2 } from "lucide-react";

export default function Portfolio() {
  usePageSeo({
    title: "Geçmiş Çalışmalarımız | Brandan",
    description: "Brandan'ın tamamladığı başarılı branda projeleri. Farklı sektörlerde gerçekleştirilen tasarım ve üretim örnekleri.",
    keywords: "portfolio, geçmiş çalışmalar, branda projeleri, referanslar",
    ogTitle: "Geçmiş Çalışmalarımız | Brandan",
    ogDescription: "Brandan'ın başarılı branda projeleri ve müşteri referansları.",
  });

  const projects = [
    {
      id: 1,
      title: "E-Ticaret Şirketi - Reklam Brandası",
      category: "Reklam",
      size: "5m × 3m",
      material: "Baskılı PVC",
      description: "Büyük bir e-ticaret şirketinin depo girişine yerleştirilen reklam brandası. Logo ve kurumsal renkleriyle tasarlandı.",
      results: ["Profesyonel görünüm", "Dayanıklı malzeme", "Hızlı teslimat"]
    },
    {
      id: 2,
      title: "Kafe Zincirleri - Şeffaf Balkon Brandası",
      category: "Şeffaf Kapama",
      size: "4m × 2.5m",
      material: "Şeffaf PVC",
      description: "Kış mevsiminde kapalı balkon alanı oluşturmak için şeffaf branda. Manzarayı kapatmadan ısı koruması sağladı.",
      results: ["Işık geçirgen", "Rüzgâr koruması", "Estetik görünüm"]
    },
    {
      id: 3,
      title: "İnşaat Şantiyesi - Güvenlik Brandası",
      category: "Mesh Gölgelik",
      size: "10m × 8m",
      material: "Mesh File",
      description: "Şantiye çevresine yerleştirilen güvenlik ve gölgelik brandası. Yüksek dayanıklılık ve rüzgâr geçirgenliği.",
      results: ["Güvenlik sağlama", "Gölgelik", "Uzun ömürlü"]
    },
    {
      id: 4,
      title: "Otomotiv Showroom - Kamyon Brandası",
      category: "Kamyon Brandası",
      size: "6m × 2.5m",
      material: "Ağır Hizmet PVC",
      description: "Otomotiv showroom'unun araçlarını korumak için özel ölçü kamyon brandası. Kurumsal kimlik yansıtıyor.",
      results: ["Araç koruması", "Markalaşma", "Profesyonel tasarım"]
    },
    {
      id: 5,
      title: "Peyzaj Mimarı - Pergola Kapama",
      category: "Şeffaf Kapama",
      size: "3m × 3m",
      material: "Şeffaf PVC",
      description: "Bahçe pergolasına yerleştirilen şeffaf branda. Yağmur koruması sağlarken doğal ışık geçişine izin veriyor.",
      results: ["Estetik", "Işık geçirgen", "Kolay temizlik"]
    },
    {
      id: 6,
      title: "Spor Kompleksi - Gölgelik Sistemi",
      category: "Mesh Gölgelik",
      size: "15m × 10m",
      material: "Mesh File",
      description: "Spor kompleksinin açık alanına yerleştirilen gölgelik sistemi. %85 gölge oranı sağlıyor.",
      results: ["Yüksek gölgelendirme", "Hava geçirgenliği", "Dayanıklı"]
    }
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main>
        {/* Hero Section */}
        <section className="py-20 bg-gradient-to-br from-primary/10 to-transparent">
          <div className="container max-w-4xl">
            <h1 className="text-5xl font-bold mb-6">Geçmiş Çalışmalarımız</h1>
            <p className="text-xl text-muted-foreground">
              Brandan, çeşitli sektörlerde başarılı branda tasarım ve üretim projeleri gerçekleştirmiştir. 
              Müşteri memnuniyeti ve kalite, her projenin merkezinde yer almaktadır.
            </p>
          </div>
        </section>

        {/* Projects Grid */}
        <section className="py-16">
          <div className="container">
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
              {projects.map((project) => (
                <div key={project.id} className="bg-card border border-border/50 rounded-lg overflow-hidden hover:border-primary/50 transition-colors">
                  {/* Project Header */}
                  <div className="bg-gradient-to-r from-primary/20 to-primary/10 p-6 border-b border-border/50">
                    <Badge className="mb-3">{project.category}</Badge>
                    <h3 className="text-xl font-bold">{project.title}</h3>
                  </div>

                  {/* Project Details */}
                  <div className="p-6 space-y-4">
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Ölçü</p>
                      <p className="font-semibold">{project.size}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Malzeme</p>
                      <p className="font-semibold">{project.material}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Açıklama</p>
                      <p className="text-sm">{project.description}</p>
                    </div>

                    {/* Results */}
                    <div className="pt-4 border-t border-border/50">
                      <p className="text-sm text-muted-foreground mb-3">Başarı Noktaları</p>
                      <div className="space-y-2">
                        {project.results.map((result, idx) => (
                          <div key={idx} className="flex items-center gap-2 text-sm">
                            <CheckCircle2 className="h-4 w-4 text-primary flex-shrink-0" />
                            <span>{result}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Statistics */}
        <section className="py-16 bg-muted/30">
          <div className="container">
            <h2 className="text-3xl font-bold mb-12 text-center">Başarı Metrikleri</h2>
            <div className="grid md:grid-cols-4 gap-8">
              {[
                { number: "1000+", label: "Tamamlanan Proje" },
                { number: "500+", label: "Memnun Müşteri" },
                { number: "98%", label: "Müşteri Memnuniyeti" },
                { number: "15+", label: "Yıl Deneyim" }
              ].map((stat, idx) => (
                <div key={idx} className="text-center">
                  <div className="text-4xl font-bold text-primary mb-2">{stat.number}</div>
                  <div className="text-muted-foreground">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Why Choose Us */}
        <section className="py-16">
          <div className="container max-w-4xl">
            <h2 className="text-3xl font-bold mb-12">Neden Brandan'ı Seçmelisiniz?</h2>
            <div className="space-y-6">
              {[
                {
                  title: "Deneyim",
                  description: "15+ yıl branda endüstrisinde deneyim. Farklı sektörlerde binlerce başarılı proje."
                },
                {
                  title: "Kalite",
                  description: "Premium malzeme seçimi ve profesyonel üretim. Her branda, kalite kontrolünden geçer."
                },
                {
                  title: "Hız",
                  description: "Hızlı teklif, hızlı üretim, hızlı teslimat. Acil siparişler için özel çözümler."
                },
                {
                  title: "Özelleştirme",
                  description: "Her müşteri için özel tasarım. Online editör veya profesyonel tasarım hizmeti."
                },
                {
                  title: "Destek",
                  description: "Satış öncesi danışma, satış sonrası destek. 24/7 müşteri hizmetleri."
                },
                {
                  title: "Fiyat",
                  description: "Rekabetçi fiyatlar. Kalite kaybı olmadan uygun maliyetli çözümler."
                }
              ].map((item, idx) => (
                <div key={idx} className="flex gap-4">
                  <div className="flex-shrink-0">
                    <CheckCircle2 className="h-6 w-6 text-primary mt-1" />
                  </div>
                  <div>
                    <h3 className="font-bold mb-2">{item.title}</h3>
                    <p className="text-muted-foreground">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="py-16 bg-primary/10">
          <div className="container max-w-4xl text-center">
            <h2 className="text-3xl font-bold mb-6">Sizin Projeniz Başlasın</h2>
            <p className="text-lg text-muted-foreground mb-8">
              Brandan, sonraki başarılı projeniz için hazırdır. Hemen tasarlamaya başlayın veya bize teklif talebinde bulunun.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <a href="/tasarim-editoru" className="inline-block px-8 py-3 bg-primary text-primary-foreground rounded-lg font-bold hover:bg-primary/90 transition-colors">
                Hemen Tasarla
              </a>
              <a href="/iletisim" className="inline-block px-8 py-3 bg-background border border-primary text-primary rounded-lg font-bold hover:bg-primary/10 transition-colors">
                Teklif İste
              </a>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
