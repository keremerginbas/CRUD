import { Link } from "wouter";
import { ArrowRight, Layers, MessageSquareText, MousePointerClick, Palette, QrCode, RotateCw, Sparkles } from "lucide-react";
import PageLayout from "@/components/PageLayout";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  calculateCardPrice,
  CARD_FAQS,
  CARD_FINISHES,
  CARD_ORDERS_OPEN,
  CARD_PALETTES,
  CARD_PAPERS,
  CARD_PRODUCT,
  CARD_QUANTITIES,
  CARD_TEMPLATES,
  DEFAULT_CARD_OPTIONS,
} from "@shared/cards";
import { company } from "@shared/site";

const steps = [
  [MessageSquareText, "Bilgilerinizi yazın", "Ad, unvan, telefon ve diğer bilgilerinizi girin ya da asistana kendinizi anlatın."],
  [Palette, "Stilinizi seçin", `${CARD_TEMPLATES.length} şablon, hazır renk takımları ve dört yazı tipi; hepsi kendi bilgilerinizle canlı görünür.`],
  [RotateCw, "Çevirip inceleyin", "Kartı 3D olarak döndürün, arka yüze bakın; kâğıt ve kaplamanın görünümünü ekranda görün."],
] as const;

const highlights = [
  [Sparkles, "Tasarım asistanı", "Mesleğinizi ve tarzınızı yazın; şablonu, renkleri ve yerleşimi sizin için hazırlasın."],
  [QrCode, "Karekodlu arka yüz", "Web sitenize ya da rehbere kaydedilecek iletişim bilgilerinize giden karekod otomatik oluşur."],
  [Layers, "Kâğıt ve kaplama ön izlemesi", "Kraft, tuale, kadife; mat, parlak, kabartma lak ve yaldızın farkını sipariş vermeden görün."],
  [MousePointerClick, "Karıştır", "Tek tıkla yeni bir şablon ve renk takımı deneyin; beğendiğinizde durun."],
] as const;

const formatPrice = (value: number) => `${value.toLocaleString("tr-TR")} ₺`;

export default function CardLanding() {
  return (
    <PageLayout>
      <section className="grain-bg relative overflow-hidden pb-16 pt-32 lg:pt-40">
        <div className="absolute right-[-6rem] top-28 h-80 w-80 rounded-full bg-primary/15 blur-3xl" aria-hidden="true" />
        <div className="container relative grid items-center gap-12 lg:grid-cols-[1.1fr_.9fr]">
          <div>
            <Badge className="mb-5 border-primary/30 bg-primary/12 text-primary">Yeni · Kartvizit</Badge>
            <h1 className="display-font max-w-3xl text-5xl font-bold tracking-tight md:text-6xl">
              Kartvizitinizi kendiniz tasarlayın, elinize almadan görün.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              Bilgilerinizi yazın, şablonu ve renkleri seçin, kartı ekranda çevirip inceleyin. {CARD_PRODUCT.widthMm} ×{" "}
              {CARD_PRODUCT.heightMm} mm standart ölçü, tek veya çift yön baskı.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href="/kartvizit/tasarla">
                  Tasarlamaya Başla <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="bg-card/60">
                <a href={`https://wa.me/${company.whatsapp}?text=${encodeURIComponent("Merhaba, kartvizit hakkında bilgi almak istiyorum.")}`} target="_blank" rel="noopener noreferrer">
                  <WhatsAppIcon className="h-5 w-5" /> WhatsApp'tan Sorun
                </a>
              </Button>
            </div>
          </div>

          {/* Renk takımlarından üst üste dizilmiş örnek kartlar; yalnızca süsleme. */}
          <div className="relative mx-auto h-72 w-full max-w-md" aria-hidden="true">
            {CARD_PALETTES.slice(0, 4).map((palette, index) => (
              <div
                key={palette.id}
                className="absolute left-1/2 top-1/2 flex aspect-[85/55] w-64 flex-col justify-between rounded-xl p-5 shadow-2xl shadow-black/40"
                style={{
                  backgroundColor: palette.background,
                  color: palette.text,
                  transform: `translate(-50%, -50%) rotate(${(index - 1.5) * 9}deg) translate(${(index - 1.5) * 34}px, ${(index - 1.5) * -14}px)`,
                  zIndex: index,
                }}
              >
                <span className="h-1.5 w-10 rounded-full" style={{ backgroundColor: palette.accent }} />
                <span>
                  <span className="display-font block text-lg font-bold">Ad Soyad</span>
                  <span className="block text-xs opacity-70">Unvan · Firma Adı</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-border/70 bg-card/25 py-16" aria-labelledby="kartvizit-adimlar">
        <div className="container">
          <h2 id="kartvizit-adimlar" className="display-font text-3xl font-bold md:text-4xl">
            Üç adımda kartvizit
          </h2>
          <ol className="mt-8 grid gap-5 md:grid-cols-3">
            {steps.map(([Icon, title, text], index) => (
              <li key={title} className="industrial-card rounded-3xl p-6">
                <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="text-lg font-bold">
                  {index + 1}. {title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="py-16" aria-labelledby="kartvizit-ozellikler">
        <div className="container">
          <h2 id="kartvizit-ozellikler" className="display-font text-3xl font-bold md:text-4xl">
            Tasarım ekranında neler var?
          </h2>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {highlights.map(([Icon, title, text]) => (
              <li key={title} className="industrial-card rounded-3xl p-6">
                <Icon className="mb-4 h-6 w-6 text-primary" aria-hidden="true" />
                <h3 className="font-bold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-card/35 py-16" aria-labelledby="kartvizit-secenekler">
        <div className="container grid gap-10 lg:grid-cols-2">
          <div>
            <h2 id="kartvizit-secenekler" className="display-font text-3xl font-bold md:text-4xl">
              Kâğıt seçenekleri
            </h2>
            <ul className="mt-6 space-y-3">
              {CARD_PAPERS.map((paper) => (
                <li key={paper.id} className="rounded-2xl border border-border/70 bg-card/60 p-4">
                  <h3 className="font-semibold">{paper.name}</h3>
                  <p className="text-sm text-muted-foreground">{paper.description}</p>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="display-font text-3xl font-bold md:text-4xl">Kaplama seçenekleri</h2>
            <ul className="mt-6 space-y-3">
              {CARD_FINISHES.map((finish) => (
                <li key={finish.id} className="rounded-2xl border border-border/70 bg-card/60 p-4">
                  <h3 className="font-semibold">{finish.name}</h3>
                  <p className="text-sm text-muted-foreground">{finish.description}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {CARD_ORDERS_OPEN && (
        <section className="py-16" aria-labelledby="kartvizit-fiyat">
          <div className="container">
            <h2 id="kartvizit-fiyat" className="display-font text-3xl font-bold md:text-4xl">
              Fiyatlar
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">
              {CARD_PAPERS[0].name}, mat selofan, çift yön baskı için paket fiyatları. Diğer seçeneklerin fiyatını tasarım
              ekranında anında görürsünüz.
            </p>
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th scope="col" className="py-3 font-medium">Adet</th>
                    <th scope="col" className="py-3 font-medium">Paket fiyatı</th>
                    <th scope="col" className="py-3 font-medium">Kart başına</th>
                  </tr>
                </thead>
                <tbody>
                  {CARD_QUANTITIES.map((quantity) => {
                    const price = calculateCardPrice({ ...DEFAULT_CARD_OPTIONS, quantity });
                    return (
                      <tr key={quantity} className="border-b border-border/60">
                        <th scope="row" className="py-3 font-semibold">{quantity.toLocaleString("tr-TR")}</th>
                        <td className="py-3 font-semibold text-primary">{formatPrice(price)}</td>
                        <td className="py-3 text-muted-foreground">
                          {(price / quantity).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      <section className="py-16" aria-labelledby="kartvizit-sss">
        <div className="container max-w-3xl">
          <h2 id="kartvizit-sss" className="display-font text-3xl font-bold md:text-4xl">
            Sık sorulan sorular
          </h2>
          <dl className="mt-8 space-y-4">
            {CARD_FAQS.map(([question, answer]) => (
              <div key={question} className="industrial-card rounded-2xl p-5">
                <dt className="font-semibold">{question}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{answer}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-10 text-center">
            <Button asChild size="lg">
              <Link href="/kartvizit/tasarla">
                Kartvizitimi Tasarla <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </PageLayout>
  );
}
