/*
 * Kartvizit tasarım ekranı.
 * Masaüstü: solda adım sekmeleri (Bilgiler / Stil / Baskı / Asistan), ortada 3B sahne ve altında canlı
 * şablon şeridi, sağda özet. Mobil: üstte sahne, altında şerit, sekmeler ve en altta işlem çubuğu.
 * Bütün tasarım tek bir CardDesign nesnesidir; dışarı çıkan her kopya sanitizeCardDesign'dan geçer.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { Check, Download, FileText, ImagePlus, MessageCircle, Palette, Printer, RectangleHorizontal, RectangleVertical, ShoppingCart, Sparkles, Trash2 } from "lucide-react";
import {
  CARD_BACK_STYLES,
  CARD_FIELD_LIMITS,
  CARD_FINISHES,
  CARD_FONTS,
  CARD_ORDERS_OPEN,
  CARD_PALETTES,
  CARD_PAPERS,
  CARD_PRODUCT,
  CARD_QUANTITIES,
  CARD_TEMPLATES,
  DEFAULT_CARD_DESIGN,
  calculateCardPrice,
  describeCardOptions,
  sanitizeCardDesign,
  type CardDesign,
  type CardFields,
  type CardFont,
  type CardOptions,
  type CardTemplateId,
} from "@shared/cards";
import { CARD_FIELD_LABELS, placeholderFields } from "@shared/cards";
import { company } from "@shared/site";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HexColorField, RangeField, designerFocusRing } from "@/components/designer/fields";
import CardAssistant from "@/features/card/CardAssistant";
import CardStage from "@/features/card/CardStage";
import TemplateStrip from "@/features/card/TemplateStrip";
import { buildQrCanvas, cardQrPayload, ensureCardFonts, exportPreviewImages, exportPrintImages, type CardImages, type CardSide } from "@/features/card/renderCard";
import { loadImage } from "@/lib/designRender";
import { trpc } from "@/lib/trpc";
import { useCartStore } from "@/stores/cartStore";

export const CARD_DESIGN_STORAGE_KEY = "brandan:card-design";
const LOGO_STORAGE_KEY = "brandan:card-logo";
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const LOGO_MAX_BYTES = 5 * 1024 * 1024;
/** Oturumda saklanacak logo için üst sınır (data URL karakteri). */
const LOGO_STORAGE_LIMIT = 1_500_000;

type Tab = "bilgiler" | "stil" | "baski" | "asistan" | "ozet";

type Action =
  | { type: "patch"; patch: Partial<Omit<CardDesign, "fields" | "options">> }
  | { type: "field"; key: keyof CardFields; value: string }
  | { type: "options"; patch: Partial<CardOptions> }
  | { type: "replace"; design: CardDesign };

/**
 * Her değişiklik sanitizeCardDesign'dan geçer. Tek istisna: yazarken sondaki boşluk korunur
 * (yoksa iki kelime arasına boşluk yazılamaz); dışarı çıkan kopyada o da kırpılır.
 */
function reducer(state: CardDesign, action: Action): CardDesign {
  if (action.type === "replace") return sanitizeCardDesign(action.design, state);
  if (action.type === "options") return sanitizeCardDesign({ ...state, options: { ...state.options, ...action.patch } }, state);
  if (action.type === "patch") return { ...sanitizeCardDesign({ ...state, ...action.patch }, state), fields: state.fields };
  const typed = action.value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/^\s+/, "")
    .replace(/\s{2,}/g, " ")
    .slice(0, CARD_FIELD_LIMITS[action.key]);
  return { ...state, fields: { ...state.fields, [action.key]: typed } };
}

function initialDesign(): CardDesign {
  try {
    const stored = window.sessionStorage.getItem(CARD_DESIGN_STORAGE_KEY);
    if (stored) return sanitizeCardDesign(JSON.parse(stored));
  } catch {
    // Bozuk kayıt: varsayılan tasarımla başla.
  }
  return DEFAULT_CARD_DESIGN;
}

const formatPrice = (value: number) => `${value.toLocaleString("tr-TR")} ₺`;

function triggerDownload(href: string, fileName: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

const FIELD_META: Array<{ key: keyof CardFields; label: string; placeholder: string; type?: string; inputMode?: "tel" | "email" | "url"; autoComplete?: string }> = [
  { key: "name", label: "Ad soyad", placeholder: "Ayşe Yılmaz", autoComplete: "name" },
  { key: "title", label: "Unvan", placeholder: "Mimar", autoComplete: "organization-title" },
  { key: "company", label: "Firma", placeholder: "Yılmaz Mimarlık", autoComplete: "organization" },
  { key: "phone", label: "Telefon", placeholder: "+90 555 111 22 33", inputMode: "tel", autoComplete: "tel" },
  { key: "email", label: "E-posta", placeholder: "ayse@firma.com", inputMode: "email", autoComplete: "email" },
  { key: "website", label: "Web sitesi", placeholder: "www.firma.com", inputMode: "url", autoComplete: "url" },
  { key: "address", label: "Adres", placeholder: "Mahalle, cadde, no, ilçe / il", autoComplete: "street-address" },
];

const FONT_PREVIEW: Record<CardFont, string> = {
  sans: '"Manrope", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  display: '"Space Grotesk", "Manrope", system-ui, sans-serif',
  mono: '"Courier New", ui-monospace, monospace',
};

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="border-t border-border pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-bold">{title}</h3>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Choice({ active, onClick, children, className = "" }: { active: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`relative rounded-xl border-2 px-3 py-2.5 text-left text-sm transition-colors ${designerFocusRing} ${
        active ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-foreground hover:border-primary/50"
      } ${className}`}
    >
      {children}
    </button>
  );
}

function ChoiceText({ name, description, active }: { name: string; description?: string; active: boolean }) {
  return (
    <>
      <span className="flex items-center justify-between gap-2 font-bold">
        {name}
        {active ? <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> : null}
      </span>
      {description ? <span className="mt-0.5 block text-xs font-normal leading-snug text-muted-foreground">{description}</span> : null}
    </>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
    </div>
  );
}

export default function CardDesigner() {
  const [, navigate] = useLocation();
  const [design, dispatch] = useReducer(reducer, undefined, initialDesign);
  /** Dışarı çıkan (kayıt, sepet, asistan, WhatsApp, çizim) her yerde kullanılan temiz kopya. */
  const clean = useMemo(() => sanitizeCardDesign(design), [design]);

  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoName, setLogoName] = useState("");
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const [fontVersion, setFontVersion] = useState(0);
  const [side, setSide] = useState<CardSide>("front");
  const [dealKey, setDealKey] = useState(0);
  const [tab, setTab] = useState<Tab>("bilgiler");
  const fileRef = useRef<HTMLInputElement>(null);
  const aiStatus = trpc.ai.status.useQuery(undefined, { staleTime: 5 * 60_000 });
  const assistantEnabled = Boolean(aiStatus.data?.enabled);

  // Web yazı tipleri hazır olunca (ve yeni karakter alt kümeleri yüklendikçe) çizimler yenilenir.
  useEffect(() => {
    let alive = true;
    const bump = () => alive && setFontVersion((version) => version + 1);
    void ensureCardFonts().then(bump);
    document.fonts?.addEventListener?.("loadingdone", bump);
    return () => {
      alive = false;
      document.fonts?.removeEventListener?.("loadingdone", bump);
    };
  }, []);

  // Yenilemede emek kaybolmasın: tasarım oturum boyunca saklanır.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(CARD_DESIGN_STORAGE_KEY, JSON.stringify(clean));
      } catch {
        // Depolama kapalıysa sessizce geç.
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [clean]);

  // Oturumda saklanan logoyu geri yükle.
  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(LOGO_STORAGE_KEY);
      if (!stored) return;
      const parsed = JSON.parse(stored) as { url?: unknown; name?: unknown };
      if (typeof parsed.url !== "string" || !parsed.url.startsWith("data:image/")) return;
      const url = parsed.url;
      loadImage(url)
        .then((image) => {
          setLogoImage(image);
          setLogoUrl(url);
          setLogoName(typeof parsed.name === "string" ? parsed.name : "Logo");
        })
        .catch(() => undefined);
    } catch {
      // Kayıt okunamadı: logosuz devam.
    }
  }, []);

  const qrNeeded = clean.backStyle === "qr" && clean.options.sides === 2;
  const qrKey = JSON.stringify(clean.fields);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const qr = useMemo(() => (qrNeeded ? buildQrCanvas(clean) : null), [qrNeeded, qrKey]);
  const images = useMemo<CardImages>(() => ({ logo: logoImage, qr }), [logoImage, qr]);
  const qrPossible = cardQrPayload(clean) !== null;

  const deal = useCallback(() => {
    setSide("front");
    setDealKey((key) => key + 1);
  }, []);

  const setField = (key: keyof CardFields, value: string) => dispatch({ type: "field", key, value });
  const setOptions = (patch: Partial<CardOptions>) => dispatch({ type: "options", patch });

  const selectTemplate = useCallback(
    (templateId: CardTemplateId) => {
      dispatch({ type: "patch", patch: { templateId } });
      deal();
    },
    [deal],
  );

  const shuffle = useCallback(() => {
    const pick = <T,>(list: readonly T[], avoid?: (item: T) => boolean): T => {
      const pool = avoid ? list.filter((item) => !avoid(item)) : list;
      return pool[Math.floor(Math.random() * pool.length)] ?? list[0];
    };
    const template = pick(CARD_TEMPLATES, (item) => item.id === design.templateId);
    const palette = pick(CARD_PALETTES, (item) => item.background === design.background && item.accent === design.accent);
    const font = pick(CARD_FONTS);
    dispatch({ type: "patch", patch: { templateId: template.id, background: palette.background, accent: palette.accent, textColor: palette.text, font: font.id } });
    deal();
  }, [deal, design.accent, design.background, design.templateId]);

  const applyAssistant = useCallback(
    (next: CardDesign) => {
      const changed = next.templateId !== clean.templateId || next.background !== clean.background || next.accent !== clean.accent || next.orientation !== clean.orientation;
      dispatch({ type: "replace", design: next });
      if (changed) deal();
    },
    [clean.accent, clean.background, clean.orientation, clean.templateId, deal],
  );

  const handleLogoFile = (file: File | undefined) => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      toast.error("Bu dosya türü desteklenmiyor.", { description: "Lütfen PNG, JPEG, WebP veya SVG biçiminde bir logo seçin." });
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error("Logo dosyası çok büyük.", { description: "Dosya boyutu en fazla 5 MB olabilir." });
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => toast.error("Logo okunamadı.", { description: "Dosya bozuk olabilir; lütfen başka bir dosya deneyin." });
    reader.onload = () => {
      const url = String(reader.result);
      loadImage(url)
        .then((image) => {
          if (!image.naturalWidth || !image.naturalHeight) throw new Error("empty-image");
          setLogoImage(image);
          setLogoUrl(url);
          setLogoName(file.name);
          try {
            if (url.length <= LOGO_STORAGE_LIMIT) window.sessionStorage.setItem(LOGO_STORAGE_KEY, JSON.stringify({ url, name: file.name }));
            else window.sessionStorage.removeItem(LOGO_STORAGE_KEY);
          } catch {
            // Depolama dolu: logo yalnızca bu sayfa açıkken kalır.
          }
          toast.success("Logo yüklendi.", { description: "Boyutunu aşağıdaki kaydırıcıyla ayarlayabilirsiniz." });
        })
        .catch(() => toast.error("Logo okunamadı.", { description: "Dosya bozuk olabilir; lütfen başka bir dosya deneyin." }));
    };
    reader.readAsDataURL(file);
  };

  const removeLogo = () => {
    setLogoImage(null);
    setLogoUrl(null);
    setLogoName("");
    try {
      window.sessionStorage.removeItem(LOGO_STORAGE_KEY);
    } catch {
      // Yok sayılır.
    }
  };

  const template = CARD_TEMPLATES.find((item) => item.id === clean.templateId)!;
  const paper = CARD_PAPERS.find((item) => item.id === clean.options.paper)!;
  const finish = CARD_FINISHES.find((item) => item.id === clean.options.finish)!;
  const backStyle = CARD_BACK_STYLES.find((item) => item.id === clean.backStyle)!;
  const font = CARD_FONTS.find((item) => item.id === clean.font)!;
  const palette = CARD_PALETTES.find((item) => item.background === clean.background && item.accent === clean.accent && item.text === clean.textColor);
  const optionSummary = describeCardOptions(clean.options);
  const price = CARD_ORDERS_OPEN ? calculateCardPrice(clean.options) : null;

  const whatsappUrl = useMemo(() => {
    const fieldLines = FIELD_META.filter(({ key }) => clean.fields[key]).map(({ key, label }) => `${label}: ${clean.fields[key]}`);
    const lines = [
      "Merhaba, tasarladığım kartvizit için teklif almak istiyorum.",
      "",
      ...fieldLines,
      "",
      `Tasarım: ${template.name} şablonu, ${clean.orientation === "portrait" ? "dikey" : "yatay"}, ${font.name} yazı tipi`,
      `Renkler: ${palette ? `${palette.name} — ` : ""}zemin ${clean.background}, vurgu ${clean.accent}, yazı ${clean.textColor}`,
      clean.options.sides === 2 ? `Arka yüz: ${backStyle.name}` : "Arka yüz: baskısız",
      `Baskı: ${optionSummary}`,
      `Logo: ${logoImage ? "var, bu sohbetten göndereceğim" : "yok"}`,
    ];
    return `https://wa.me/${company.whatsapp}?text=${encodeURIComponent(lines.join("\n"))}`;
  }, [backStyle.name, clean, font.name, logoImage, optionSummary, palette, template.name]);

  /** Kartta örnek metin ("Ad Soyad", "ad@firma.com") kaldıysa devam etmeden önce uyarır. */
  const hasPlaceholders = () => {
    const leftovers = placeholderFields(clean);
    if (leftovers.length === 0) return false;
    toast.warning("Kartta hâlâ örnek bilgiler var.", {
      description: `${leftovers.map((key) => CARD_FIELD_LABELS[key]).join(", ")}: kendi bilginizi yazın ya da alanı boş bırakın.`,
    });
    return true;
  };

  const requestQuote = () => {
    if (hasPlaceholders()) return;
    window.open(whatsappUrl, "_blank", "noopener,noreferrer");
  };

  const downloadPreview = () => {
    try {
      const preview = exportPreviewImages(clean, images);
      triggerDownload(preview.front, "kartvizit-on-yuz.png");
      if (preview.back) window.setTimeout(() => triggerDownload(preview.back!, "kartvizit-arka-yuz.png"), 350);
      toast.success(preview.back ? "Ön ve arka yüz ön izlemesi indirildi." : "Ön izleme indirildi.");
    } catch {
      toast.error("Ön izleme oluşturulamadı.", { description: "Lütfen tekrar deneyin." });
    }
  };

  const addToCart = () => {
    if (hasPlaceholders()) return;
    let added = false;
    try {
      const print = exportPrintImages(clean, images);
      added = useCartStore.getState().addItem({
        kind: "card",
        productSlug: CARD_PRODUCT.slug,
        productId: CARD_PRODUCT.id,
        productName: CARD_PRODUCT.name,
        quantity: 1,
        unitPrice: calculateCardPrice(clean.options),
        width: 0,
        height: 0,
        color: clean.background,
        material: describeCardOptions(clean.options),
        customText: clean.fields.name,
        designData: clean as unknown as Record<string, unknown>,
        designImage: print.front,
        designImageBack: print.back ?? undefined,
      });
    } catch {
      added = false;
    }
    if (!added) {
      toast.error("Kartvizit sepete eklenemedi.", { description: "Lütfen tekrar deneyin." });
      return;
    }
    toast.success("Kartvizit sepete eklendi.", {
      description: "Baskı dosyanız siparişe eklendi.",
      action: { label: "Sepete git", onClick: () => navigate("/sepet") },
    });
  };

  // Geliştirme ve otomatik kontrol için: baskı dosyalarını konsoldan üretmeye yarar.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const target = window as unknown as { __cardDesigner?: unknown };
    target.__cardDesigner = { design: clean, exportPrintImages: () => exportPrintImages(clean, images), whatsappUrl };
    return () => {
      delete target.__cardDesigner;
    };
  }, [clean, images, whatsappUrl]);

  const tabs: Array<{ id: Tab; label: string; icon: typeof FileText; mobileOnly?: boolean }> = [
    { id: "bilgiler", label: "Bilgiler", icon: FileText },
    { id: "stil", label: "Stil", icon: Palette },
    { id: "baski", label: "Baskı", icon: Printer },
    ...(assistantEnabled ? [{ id: "asistan" as const, label: "Asistan", icon: Sparkles }] : []),
    { id: "ozet", label: "Özet", icon: ShoppingCart, mobileOnly: true },
  ];
  // Masaüstünde özet her zaman sağdadır; "Özet" sekmesi yalnızca mobilde anlamlıdır.
  const panelClass = (id: Tab) => (tab === id ? "" : tab === "ozet" && id === "bilgiler" ? "max-lg:hidden" : "hidden");
  const activeTab: Tab = tab === "asistan" && !assistantEnabled ? "bilgiler" : tab;
  useEffect(() => {
    if (activeTab !== tab) setTab(activeTab);
  }, [activeTab, tab]);

  const primaryAction = CARD_ORDERS_OPEN ? (
    <>
      <ShoppingCart aria-hidden="true" /> Sepete Ekle
    </>
  ) : (
    <>
      <MessageCircle aria-hidden="true" /> WhatsApp'tan teklif iste
    </>
  );
  const onPrimary = CARD_ORDERS_OPEN ? addToCart : requestQuote;
  const scrollPad = "max-lg:[&_*]:scroll-mt-[calc(42vh+6.5rem)] max-lg:[&_*]:scroll-mb-28";

  return (
    <div className="flex min-h-dvh flex-col bg-background pt-20 text-foreground lg:h-dvh lg:overflow-hidden">
      <Navbar />

      <main id="icerik" className="flex min-w-0 flex-1 flex-col lg:min-h-0 lg:flex-row">
        {/* Sahne ve şablon şeridi */}
        <section className="max-lg:contents lg:order-2 lg:flex lg:min-w-0 lg:flex-1 lg:flex-col" aria-label="Canlı kart ön izlemesi">
          <header className="order-1 flex shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 py-2.5 lg:py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">Canlı 3B ön izleme</p>
              <h1 className="text-lg font-bold leading-tight">Kartvizit Tasarla</h1>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {template.name} · {CARD_PRODUCT.widthMm}×{CARD_PRODUCT.heightMm} mm · {paper.name}
                <span className="hidden xl:inline"> · {finish.name}</span>
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={downloadPreview} className="hidden shrink-0 lg:inline-flex">
              <Download aria-hidden="true" /> Ön izlemeyi indir
            </Button>
          </header>

          <div className="z-30 order-2 h-[42vh] min-h-[230px] shrink-0 border-b border-border max-lg:[@media(min-height:600px)]:sticky max-lg:[@media(min-height:600px)]:top-20 lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink lg:border-b-0">
            <CardStage design={clean} images={images} side={side} onSideChange={setSide} dealKey={dealKey} fontVersion={fontVersion} />
          </div>

          <div className="order-3 min-w-0 shrink-0">
            <TemplateStrip design={clean} images={images} fontVersion={fontVersion} onSelect={selectTemplate} onShuffle={shuffle} />
          </div>
        </section>

        {/* Adım sekmeleri ve ayarlar */}
        <aside aria-label="Kart ayarları" className={`custom-scrollbar order-4 min-w-0 bg-card lg:order-1 lg:w-[380px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-border xl:w-[400px] ${scrollPad}`}>
          <div
            role="tablist"
            aria-label="Tasarım adımları"
            className="sticky top-0 z-10 flex gap-1 border-b border-border bg-card p-2 max-lg:static"
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              const visible = tabs.filter((item) => !item.mobileOnly || window.matchMedia("(max-width: 1023px)").matches);
              const index = visible.findIndex((item) => item.id === tab);
              const next = visible[(index + (event.key === "ArrowRight" ? 1 : -1) + visible.length) % visible.length];
              setTab(next.id);
              document.getElementById(`card-tab-${next.id}`)?.focus();
            }}
          >
            {tabs.map(({ id, label, icon: Icon, mobileOnly }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  id={`card-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={id === "ozet" ? "card-summary-panel" : `card-panel-${id}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setTab(id)}
                  className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-1 text-[13px] font-bold transition-colors ${designerFocusRing} ${
                    active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                  } ${mobileOnly ? "lg:hidden" : ""}`}
                >
                  <Icon className="h-4 w-4 shrink-0 max-[420px]:hidden" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Bilgiler */}
          <div id="card-panel-bilgiler" role="tabpanel" aria-labelledby="card-tab-bilgiler" className={`space-y-4 p-4 ${panelClass("bilgiler")}`}>
            <Section title="Kart bilgileri" hint="Boş bıraktığınız alanlar karta basılmaz.">
              <div className="space-y-3">
                {FIELD_META.map(({ key, label, placeholder, inputMode, autoComplete }) => (
                  <div key={key}>
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <Label htmlFor={`card-field-${key}`} className="text-xs text-muted-foreground">
                        {label}
                      </Label>
                      <span className="text-[11px] tabular-nums text-muted-foreground" aria-hidden="true">
                        {design.fields[key].length}/{CARD_FIELD_LIMITS[key]}
                      </span>
                    </div>
                    <Input
                      id={`card-field-${key}`}
                      value={design.fields[key]}
                      onChange={(event) => setField(key, event.target.value)}
                      maxLength={CARD_FIELD_LIMITS[key]}
                      placeholder={placeholder}
                      inputMode={inputMode}
                      autoComplete={autoComplete}
                      spellCheck={false}
                      className="border-border bg-background"
                    />
                  </div>
                ))}
              </div>
            </Section>

            <Section title="Logo" hint="PNG, JPEG, WebP veya SVG; en fazla 5 MB. Şeffaf zeminli logo en iyi sonucu verir.">
              <input
                ref={fileRef}
                type="file"
                accept={LOGO_TYPES.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  handleLogoFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              {logoUrl ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 rounded-xl border border-border bg-background p-2">
                    <img src={logoUrl} alt="Yüklenen logo" className="h-12 w-16 shrink-0 rounded-md bg-muted object-contain p-1" />
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{logoName}</p>
                    <Button type="button" variant="ghost" size="icon" onClick={removeLogo} aria-label="Logoyu kaldır">
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                  <RangeField
                    id="card-logo-scale"
                    label="Logo boyutu"
                    value={design.logoScale}
                    min={0.5}
                    max={1.6}
                    step={0.05}
                    onChange={(logoScale) => dispatch({ type: "patch", patch: { logoScale } })}
                    display={`%${Math.round(design.logoScale * 100)}`}
                  />
                  <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                    <ImagePlus aria-hidden="true" /> Logoyu değiştir
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="outline" className="h-11 w-full" onClick={() => fileRef.current?.click()}>
                  <ImagePlus aria-hidden="true" /> Logo yükle
                </Button>
              )}
            </Section>
          </div>

          {/* Stil */}
          <div id="card-panel-stil" role="tabpanel" aria-labelledby="card-tab-stil" className={`space-y-4 p-4 ${panelClass("stil")}`}>
            <Section title="Yön">
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Kart yönü">
                <Choice active={clean.orientation === "landscape"} onClick={() => (dispatch({ type: "patch", patch: { orientation: "landscape" } }), deal())} className="flex items-center gap-2 font-bold">
                  <RectangleHorizontal className="h-5 w-5 text-primary" aria-hidden="true" /> Yatay
                </Choice>
                <Choice active={clean.orientation === "portrait"} onClick={() => (dispatch({ type: "patch", patch: { orientation: "portrait" } }), deal())} className="flex items-center gap-2 font-bold">
                  <RectangleVertical className="h-5 w-5 text-primary" aria-hidden="true" /> Dikey
                </Choice>
              </div>
            </Section>

            <Section title="Renk takımı" hint="Hazır bir takım seçin ya da renkleri aşağıdan kendiniz belirleyin.">
              <div className="grid grid-cols-4 gap-2" role="group" aria-label="Hazır renk takımları">
                {CARD_PALETTES.map((item) => {
                  const active = palette?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        dispatch({ type: "patch", patch: { background: item.background, accent: item.accent, textColor: item.text } });
                        deal();
                      }}
                      className={`rounded-xl border-2 p-1.5 text-center transition-colors ${designerFocusRing} ${active ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50"}`}
                    >
                      <span className="relative block h-9 overflow-hidden rounded-md border border-black/10" style={{ backgroundColor: item.background }} aria-hidden="true">
                        <span className="absolute inset-y-0 left-0 w-1/3" style={{ backgroundColor: item.accent }} />
                        <span className="absolute right-1.5 top-1/2 h-1 w-1/3 -translate-y-1/2 rounded-full" style={{ backgroundColor: item.text }} />
                      </span>
                      <span className="mt-1 block truncate text-[11px] font-bold">{item.name}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 min-[420px]:grid-cols-3 lg:grid-cols-1 xl:grid-cols-1">
                <HexColorField id="card-color-background" label="Zemin" value={clean.background} onChange={(background) => dispatch({ type: "patch", patch: { background } })} />
                <HexColorField id="card-color-accent" label="Vurgu" value={clean.accent} onChange={(accent) => dispatch({ type: "patch", patch: { accent } })} />
                <HexColorField id="card-color-text" label="Yazı" value={clean.textColor} onChange={(textColor) => dispatch({ type: "patch", patch: { textColor } })} />
              </div>
            </Section>

            <Section title="Yazı tipi">
              <div className="grid grid-cols-4 gap-2" role="group" aria-label="Yazı tipi">
                {CARD_FONTS.map((item) => (
                  <Choice key={item.id} active={clean.font === item.id} onClick={() => dispatch({ type: "patch", patch: { font: item.id } })} className="px-1 text-center">
                    <span className="block text-2xl leading-none" style={{ fontFamily: FONT_PREVIEW[item.id], fontWeight: 700 }} aria-hidden="true">
                      Aa
                    </span>
                    <span className="mt-1 block text-[11px] font-bold">{item.name}</span>
                  </Choice>
                ))}
              </div>
            </Section>

            <Section title="Arka yüz" hint={clean.options.sides === 1 ? "Tek yön baskı seçili: arka yüz basılmaz. Baskı sekmesinden çift yön seçebilirsiniz." : undefined}>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Arka yüz tasarımı">
                {CARD_BACK_STYLES.map((item) => (
                  <Choice
                    key={item.id}
                    active={clean.backStyle === item.id}
                    onClick={() => {
                      dispatch({ type: "patch", patch: { backStyle: item.id } });
                      if (clean.options.sides === 2) setSide("back");
                    }}
                  >
                    <ChoiceText name={item.name} description={item.description} active={clean.backStyle === item.id} />
                  </Choice>
                ))}
              </div>
              {clean.backStyle === "qr" && !qrPossible ? (
                <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground" role="status">
                  Karekod için ad ile birlikte telefon veya e-posta, ya da bir web sitesi girin. Şimdilik arka yüzde logo veya ad gösteriliyor.
                </p>
              ) : null}
            </Section>
          </div>

          {/* Baskı */}
          <div id="card-panel-baski" role="tabpanel" aria-labelledby="card-tab-baski" className={`space-y-4 p-4 ${panelClass("baski")}`}>
            <Section title="Kâğıt">
              <div className="grid gap-2" role="group" aria-label="Kâğıt türü">
                {CARD_PAPERS.map((item) => (
                  <Choice key={item.id} active={clean.options.paper === item.id} onClick={() => setOptions({ paper: item.id })}>
                    <ChoiceText name={item.name} description={item.description} active={clean.options.paper === item.id} />
                  </Choice>
                ))}
              </div>
            </Section>

            <Section title="Kaplama" hint="Kabartma lak ve altın yaldız; adınıza, logonuza ve vurgu çizgilerine uygulanır.">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1" role="group" aria-label="Kaplama">
                {CARD_FINISHES.map((item) => (
                  <Choice key={item.id} active={clean.options.finish === item.id} onClick={() => (setOptions({ finish: item.id }), setSide("front"))}>
                    <ChoiceText name={item.name} description={item.description} active={clean.options.finish === item.id} />
                  </Choice>
                ))}
              </div>
            </Section>

            <Section title="Baskı yönü ve köşe">
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Baskı yönü">
                <Choice active={clean.options.sides === 1} onClick={() => (setOptions({ sides: 1 }), setSide("front"))} className="font-bold">
                  Tek yön
                </Choice>
                <Choice active={clean.options.sides === 2} onClick={() => setOptions({ sides: 2 })} className="font-bold">
                  Çift yön
                </Choice>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Köşe biçimi">
                <Choice active={clean.options.corners === "square"} onClick={() => setOptions({ corners: "square" })} className="font-bold">
                  Düz köşe
                </Choice>
                <Choice active={clean.options.corners === "rounded"} onClick={() => setOptions({ corners: "rounded" })} className="font-bold">
                  Oval köşe
                </Choice>
              </div>
            </Section>

            <Section title="Adet" hint="Sahnedeki deste, seçtiğiniz adede göre yükselir.">
              <div className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5" role="group" aria-label="Adet">
                {CARD_QUANTITIES.map((quantity) => (
                  <Choice key={quantity} active={clean.options.quantity === quantity} onClick={() => setOptions({ quantity })} className="px-1 text-center">
                    <span className="block font-bold tabular-nums">{quantity.toLocaleString("tr-TR")}</span>
                    {CARD_ORDERS_OPEN ? (
                      <span className="block text-[11px] tabular-nums text-muted-foreground">{formatPrice(calculateCardPrice({ ...clean.options, quantity }))}</span>
                    ) : (
                      <span className="block text-[11px] text-muted-foreground">adet</span>
                    )}
                  </Choice>
                ))}
              </div>
            </Section>
          </div>

          {/* Asistan */}
          {assistantEnabled ? (
            <div id="card-panel-asistan" role="tabpanel" aria-labelledby="card-tab-asistan" className={`p-4 ${panelClass("asistan")}`}>
              <CardAssistant design={clean} hasLogo={Boolean(logoImage)} onApply={applyAssistant} />
            </div>
          ) : null}
        </aside>

        {/* Özet */}
        <aside
          id="card-summary-panel"
          aria-label="Kartvizit özeti"
          className={`custom-scrollbar order-5 flex-col gap-5 bg-card p-4 lg:order-3 lg:flex lg:w-80 lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-border lg:p-5 ${scrollPad} ${tab === "ozet" ? "flex" : "max-lg:hidden"}`}
        >
          <h2 className="flex items-center gap-2 text-base font-bold">
            <FileText className="h-4 w-4 text-primary" aria-hidden="true" /> Kartvizit özeti
          </h2>

          <dl className="space-y-3 text-sm">
            <Row label="Şablon" value={template.name} />
            <Row label="Ölçü" value={`${CARD_PRODUCT.widthMm}×${CARD_PRODUCT.heightMm} mm · ${clean.orientation === "portrait" ? "dikey" : "yatay"}`} />
            <Row
              label="Renkler"
              value={
                <span className="flex items-center justify-end gap-1.5">
                  {palette ? <span>{palette.name}</span> : null}
                  {[clean.background, clean.accent, clean.textColor].map((color, index) => (
                    <span key={index} className="h-4 w-4 rounded border border-border" style={{ backgroundColor: color }} aria-hidden="true" />
                  ))}
                </span>
              }
            />
            <Row label="Yazı tipi" value={font.name} />
            <Row label="Kâğıt" value={paper.name} />
            <Row label="Kaplama" value={finish.name} />
            <Row label="Baskı" value={clean.options.sides === 2 ? `Çift yön · arka: ${backStyle.name}` : "Tek yön"} />
            <Row label="Köşe" value={clean.options.corners === "rounded" ? "Oval" : "Düz"} />
            <Row label="Adet" value={clean.options.quantity.toLocaleString("tr-TR")} />
            <Row label="Logo" value={logoImage ? "Yüklendi" : "Yok"} />
          </dl>

          <p className="rounded-xl bg-muted px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            Baskı dosyanız {CARD_PRODUCT.dpi} dpi çözünürlükte ve her kenarda {CARD_PRODUCT.bleedMm} mm taşma payıyla hazırlanır. Ekrandaki renkler baskıda küçük farklar gösterebilir.
          </p>

          <div className="border-t border-border pt-4 lg:mt-auto">
            {price !== null ? (
              <>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Paket fiyatı</p>
                <p className="text-2xl font-black tabular-nums text-primary">{formatPrice(price)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Kart başına yaklaşık {(price / clean.options.quantity).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-bold">Fiyat için teklif alın</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Tasarımınızın özeti WhatsApp mesajına hazır yazılır; gönderdiğinizde size fiyat ve teslim süresini bildirelim.
                </p>
              </>
            )}
          </div>

          <div className="grid gap-2">
            <Button type="button" onClick={onPrimary} size="lg" className="hidden h-12 font-bold lg:inline-flex">
              {primaryAction}
            </Button>
            <Button type="button" onClick={downloadPreview} variant="outline" className="h-11">
              <Download aria-hidden="true" /> Ön izlemeyi indir
            </Button>
          </div>
        </aside>

        {/* Mobil alt çubuk: akışın parçasıdır (sticky), içeriğin üzerine binmez. */}
        <div
          className="sticky bottom-0 z-40 order-6 mt-auto flex items-center justify-between gap-3 border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.35)] lg:hidden"
          role="region"
          aria-label="Kartvizit işlemleri"
        >
          {price !== null ? (
            <div className="min-w-0">
              <p className="truncate text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{clean.options.quantity.toLocaleString("tr-TR")} adet</p>
              <p className="truncate text-xl font-black tabular-nums text-primary" aria-live="polite">
                {formatPrice(price)}
              </p>
            </div>
          ) : (
            <Button type="button" variant="outline" size="icon" onClick={downloadPreview} aria-label="Ön izlemeyi indir" className="h-12 w-12 shrink-0">
              <Download aria-hidden="true" />
            </Button>
          )}
          <Button type="button" onClick={onPrimary} size="lg" className={`h-12 min-w-0 px-4 font-bold ${price === null ? "flex-1" : "shrink-0"}`}>
            {primaryAction}
          </Button>
        </div>
      </main>
    </div>
  );
}
