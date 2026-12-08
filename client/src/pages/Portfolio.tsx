import { Link } from "wouter";
import PageLayout from "@/components/PageLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, PenTool } from "lucide-react";

const projects = [
  {
    title: "Depo girişi için reklam brandası",
    category: "Reklam Brandası",
    size: "5 × 3 m",
    material: "Baskılı PVC",
    description: "Depo girişine asılan, logo ve kurumsal renklerle hazırlanmış baskılı reklam brandası.",
    highlights: ["Logo ve kurumsal renk baskısı", "Dış mekâna uygun malzeme"],
    href: "/katalog/reklam-brandasi",
  },
  {
    title: "Kafe balkonu için şeffaf kapama",
    category: "Şeffaf Branda",
    size: "4 × 2,5 m",
    material: "Şeffaf PVC",
    description: "Kış aylarında balkon alanını kapatmak için hazırlanan, manzarayı kesmeyen şeffaf branda.",
    highlights: ["Işık geçirgen", "Rüzgâr ve yağmur koruması"],
    href: "/katalog/seffaf-branda",
  },
  {
    title: "Şantiye çevresi için mesh branda",
    category: "Mesh Branda",
    size: "10 × 8 m",
    material: "Mesh branda",
    description: "Şantiye çevresini kapatmak için kullanılan, rüzgâr geçirgen dokulu mesh branda.",
    highlights: ["Rüzgâr geçirgen yapı", "Geniş yüzeye uygun"],
    href: "/katalog/mesh-branda",
  },
  {
    title: "Araç üstü kamyon brandası",
    category: "Kamyon Brandası",
    size: "6 × 2,5 m",
    material: "Ağır hizmet PVC",
    description: "Araç kasası ölçüsüne göre hazırlanan, yükü yağmur ve güneşten koruyan kamyon brandası.",
    highlights: ["Araç ölçüsüne özel", "Gergi aparatlarına uygun"],
    href: "/katalog/kamyon-brandasi",
  },
  {
    title: "Bahçe pergolası için şeffaf kapama",
    category: "Şeffaf Branda",
    size: "3 × 3 m",
    material: "Şeffaf PVC",
    description: "Pergola yan yüzeyini kapatan, doğal ışığı geçirirken yağmurdan koruyan şeffaf branda.",
    highlights: ["Işık geçirgen", "Kolay temizlenir yüzey"],
    href: "/katalog/seffaf-branda",
  },
  {
    title: "Açık alan için gölgelik",
    category: "Gölgelik Branda",
    size: "15 × 10 m",
    material: "Gölgelik file",
    description: "Geniş bir açık alanda güneş etkisini azaltmak için hazırlanan gölgelik branda.",
    highlights: ["Güneş kırıcı etki", "Hava geçirgen doku"],
    href: "/katalog/golgelik-branda",
  },
];

export default function Portfolio() {
  return (
    <PageLayout>
      <section className="page-hero">
        <div className="container max-w-4xl">
          <h1 className="display-font mb-6 text-4xl font-bold md:text-5xl">Geçmiş Çalışmalarımız</h1>
          <p className="text-xl leading-8 text-muted-foreground">
            Kafe, depo, araç üstü ve reklam brandası uygulamalarından örnek çalışmalar. Benzer bir ihtiyacınız varsa
            ölçünüzü girerek kendi brandanızı tasarlayabilirsiniz.
          </p>
        </div>
      </section>

      <section className="py-16">
        <div className="container">
          <h2 className="sr-only">Örnek çalışmalar</h2>
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <article key={project.title} className="industrial-card flex flex-col overflow-hidden rounded-2xl">
                <div className="border-b border-border/70 bg-primary/10 p-6">
                  <Badge className="mb-3">{project.category}</Badge>
                  <h3 className="display-font text-xl font-bold">{project.title}</h3>
                </div>

                <div className="flex flex-1 flex-col gap-4 p-6">
                  <dl className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <dt className="mb-1 text-muted-foreground">Ölçü</dt>
                      <dd className="font-semibold">{project.size}</dd>
                    </div>
                    <div>
                      <dt className="mb-1 text-muted-foreground">Malzeme</dt>
                      <dd className="font-semibold">{project.material}</dd>
                    </div>
                  </dl>
                  <p className="text-sm text-muted-foreground">{project.description}</p>

                  <ul className="space-y-2 border-t border-border/70 pt-4">
                    {project.highlights.map((highlight) => (
                      <li key={highlight} className="flex items-center gap-2 text-sm">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>

                  <Link href={project.href} className="mt-auto rounded text-sm font-semibold text-primary hover:underline">
                    Bu ürünü incele
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-card/35 py-16">
        <div className="container max-w-4xl text-center">
          <h2 className="display-font mb-4 text-3xl font-bold">Sizin projeniz için de hazırlayalım</h2>
          <p className="mb-8 text-lg text-muted-foreground">
            Hemen tasarlamaya başlayın ya da ölçü ve kullanım alanını paylaşarak teklif isteyin.
          </p>
          <div className="flex flex-col justify-center gap-4 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/tasarim-editoru">
                <PenTool className="h-5 w-5" aria-hidden="true" /> Hemen Tasarla
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="bg-card/60">
              <Link href="/iletisim">Teklif İste</Link>
            </Button>
          </div>
        </div>
      </section>
    </PageLayout>
  );
}
