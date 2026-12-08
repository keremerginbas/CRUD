/*
 * Online branda tasarım editörü.
 * Masaüstü: solda ayarlar, ortada 3B ön izleme, sağda sipariş özeti.
 * Mobil: üstte ön izleme, altında "Tasarım / Sipariş Özeti" arasında geçiş yapan alan ve altta canlı fiyatlı
 * "Sepete Ekle" çubuğu; hiçbir şey üst üste binmez, her şey sayfa kaydırılarak erişilebilir.
 * Tüm tasarım tek bir DesignState nesnesinde tutulur (bkz. lib/designState.ts).
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { ChevronRight, Download, FileJson, Minus, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Plus, ShoppingCart, SlidersHorizontal, Sparkles } from "lucide-react";
import { calculateUnitPrice, getProductBySlug, isSizeAllowed, products } from "@shared/catalog";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import AssistantPanel, { PENDING_PROMPT_KEY } from "@/components/designer/AssistantPanel";
import SceneBoundary from "@/components/designer/SceneBoundary";
import SettingsPanel, { type DesignerLogo } from "@/components/designer/SettingsPanel";
import { designerFocusRing } from "@/components/designer/fields";
import { fontSpec, loadImage, renderProofCanvas, renderProofDataUrl, type DesignImages } from "@/lib/designRender";
import {
  APPLY_DESIGN_EVENT,
  DESIGN_LIMITS,
  PENDING_DESIGN_KEY,
  defaultDesignFor,
  designReducer,
  slugifyFileName,
  type DesignState,
} from "@/lib/designState";
import { useCartStore } from "@/stores/cartStore";

const DesignerScene = lazy(() => import("@/components/designer/DesignerScene"));

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const LOGO_MAX_BYTES = 5 * 1024 * 1024;

type MobileTab = "assistant" | "settings" | "summary";

/** Ana sayfadan tarifle gelindiyse mobilde asistan sekmesi açık başlar. */
function initialMobileTab(): MobileTab {
  try {
    return window.sessionStorage.getItem(PENDING_PROMPT_KEY) ? "assistant" : "settings";
  } catch {
    return "settings";
  }
}

const formatPrice = (value: number) => `${value.toLocaleString("tr-TR")} ₺`;
const formatNumber = (value: number) => value.toLocaleString("tr-TR");
const formatArea = (value: number) => `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;

function triggerDownload(href: string, fileName: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export default function Designer() {
  const params = useParams<{ slug?: string }>();
  const [, navigate] = useLocation();
  const addItem = useCartStore((state) => state.addItem);

  const [design, dispatch] = useReducer(designReducer, params.slug, (slug) =>
    defaultDesignFor((slug ? getProductBySlug(slug) : undefined) ?? products[0]),
  );
  const product = getProductBySlug(design.productSlug) ?? products[0];

  const [logo, setLogo] = useState<DesignerLogo | null>(null);
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const [logoLoading, setLogoLoading] = useState(false);
  const [printImage, setPrintImage] = useState<HTMLImageElement | null>(null);
  const [printImageLoading, setPrintImageLoading] = useState(false);
  const [fontVersion, setFontVersion] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>(initialMobileTab);
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(true);
  const [isSummaryOpen, setIsSummaryOpen] = useState(true);

  const captureRef = useRef<(() => string | null) | null>(null);
  const designRef = useRef(design);
  designRef.current = design;
  const logoUrlRef = useRef<string | null>(null);
  const logoRequestRef = useRef(0);

  const patch = useCallback((next: Partial<DesignState>) => dispatch({ type: "patch", patch: next }), []);
  /** Dışarıdan (asistan, başka sayfa) gelen kısmi tasarımı doğrulayıp mevcut tasarıma uygular. */
  const applyDesign = useCallback((partial: unknown) => dispatch({ type: "apply", partial }), []);
  const moveText = useCallback((textX: number, textY: number) => dispatch({ type: "patch", patch: { textX, textY } }), []);

  // Başka bir sayfanın/asistanın bıraktığı tasarımı açılışta bir kez al, uygula ve anahtarı sil.
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.sessionStorage.getItem(PENDING_DESIGN_KEY);
      if (raw !== null) window.sessionStorage.removeItem(PENDING_DESIGN_KEY);
    } catch {
      return;
    }
    if (raw === null) return;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("invalid-design");
      applyDesign(parsed);
      toast.success("Hazırlanan tasarım editöre aktarıldı.");
    } catch {
      toast.error("Aktarılan tasarım okunamadı; varsayılan tasarımla devam ediliyor.");
    }
  }, [applyDesign]);

  // Editör açıkken canlı güncelleme (ör. sayfadaki asistan).
  useEffect(() => {
    const onApply = (event: Event) => applyDesign((event as CustomEvent<unknown>).detail);
    window.addEventListener(APPLY_DESIGN_EVENT, onApply);
    return () => window.removeEventListener(APPLY_DESIGN_EVENT, onApply);
  }, [applyDesign]);

  // Adres çubuğundaki ürün değişirse (editör açıkken başka ürüne geçiş) ürünü güncelle.
  const routeSlug = useRef(params.slug);
  useEffect(() => {
    if (routeSlug.current === params.slug) return;
    routeSlug.current = params.slug;
    if (params.slug && getProductBySlug(params.slug)) patch({ productSlug: params.slug });
  }, [params.slug, patch]);

  // 3B sahneyi ilk boyamadan sonra yükle; ayarlar ve fiyat hemen kullanılabilir olsun.
  useEffect(() => {
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => setSceneReady(true), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, []);

  // Web yazı tipi (Türkçe harf alt kümesi dâhil) hazır olduğunda dokuyu yeniden çiz.
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts?.load) return;
    let cancelled = false;
    fonts
      .load(fontSpec(design, 48), design.text || "BRANDAN")
      .then(() => {
        if (!cancelled) setFontVersion((version) => version + 1);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.text, design.textFont]);

  // Baskı görseli: canvas'ı kirletmemesi için CORS ile yüklenir.
  const printImageUrl = design.printImageUrl;
  useEffect(() => {
    if (!printImageUrl) {
      setPrintImage(null);
      setPrintImageLoading(false);
      return;
    }
    let cancelled = false;
    setPrintImageLoading(true);
    loadImage(printImageUrl, "anonymous")
      .then((image) => {
        if (cancelled) return;
        setPrintImage(image);
        setPrintImageLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setPrintImage(null);
        setPrintImageLoading(false);
        patch({ printImageUrl: null });
        toast.error("Baskı görseli yüklenemedi.", { description: "Görsel adresine erişilemedi ya da paylaşım izni (CORS) yok." });
      });
    return () => {
      cancelled = true;
    };
  }, [printImageUrl, patch]);

  const releaseLogoUrl = useCallback(() => {
    if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
    logoUrlRef.current = null;
  }, []);

  useEffect(() => releaseLogoUrl, [releaseLogoUrl]);

  const removeLogo = useCallback(() => {
    logoRequestRef.current += 1;
    releaseLogoUrl();
    setLogo(null);
    setLogoImage(null);
    setLogoLoading(false);
  }, [releaseLogoUrl]);

  const handleLogoFile = useCallback(
    (file: File) => {
      if (!LOGO_TYPES.includes(file.type)) {
        toast.error("Bu dosya türü desteklenmiyor.", { description: "Lütfen PNG, JPEG, WebP veya SVG biçiminde bir logo seçin." });
        return;
      }
      if (file.size > LOGO_MAX_BYTES) {
        toast.error("Logo dosyası çok büyük.", { description: "Dosya boyutu en fazla 5 MB olabilir." });
        return;
      }

      const request = (logoRequestRef.current += 1);
      const url = URL.createObjectURL(file);
      setLogoLoading(true);
      loadImage(url)
        .then((image) => {
          if (logoRequestRef.current !== request) {
            URL.revokeObjectURL(url);
            return;
          }
          releaseLogoUrl();
          logoUrlRef.current = url;
          setLogo({ url, name: file.name });
          setLogoImage(image);
          setLogoLoading(false);
          // Logo ve yazı ikisi de tam ortadaysa üst üste biner: logoyu üste, yazıyı alta al.
          const current = designRef.current;
          const centered = current.logoX === 0 && current.logoY === 0 && current.textX === 0 && current.textY === 0;
          if (centered && current.text.trim()) patch({ logoY: 0.55, logoScale: 0.8, textY: -1.1 });
          toast.success("Logo yüklendi.", { description: "Konumunu ve boyutunu Logo sekmesinden ya da asistana yazarak değiştirebilirsiniz." });
        })
        .catch(() => {
          URL.revokeObjectURL(url);
          if (logoRequestRef.current !== request) return;
          setLogoLoading(false);
          toast.error("Logo okunamadı.", { description: "Dosya bozuk olabilir; lütfen başka bir dosya deneyin." });
        });
    },
    [releaseLogoUrl, patch],
  );

  const images = useMemo<DesignImages>(() => ({ logo: logoImage, print: printImage }), [logoImage, printImage]);

  const area = Number((design.width * design.height).toFixed(2));
  const unitPrice = calculateUnitPrice(product, design.width, design.height);
  const totalPrice = unitPrice * design.quantity;

  const buildExport = () => ({
    ...design,
    // Gömülü (data:) görseller sepeti ve JSON'u şişirmesin; prova görselinde zaten yer alır.
    printImageUrl: design.printImageUrl?.startsWith("data:") ? null : design.printImageUrl,
    printImageEmbedded: Boolean(design.printImageUrl?.startsWith("data:")),
    productName: product.name,
    area,
    unitPrice,
    totalPrice,
    logoIncluded: Boolean(logo),
    logoFileName: logo?.name ?? null,
    // Asistana yazılan tarif; atölye baskı görselini yorumlarken kullanır.
    aiPrompt,
    createdAt: new Date().toISOString(),
  });

  const fileName = (suffix: string, extension: "png" | "json") =>
    `${slugifyFileName(product.name)}-${design.width}x${design.height}m${suffix}.${extension}`;

  const downloadPreview = () => {
    const image = captureRef.current?.() ?? null;
    if (!image) {
      toast.error("3B ön izleme henüz hazır değil.", { description: "Birkaç saniye sonra tekrar deneyin ya da üretim provasını indirin." });
      return;
    }
    triggerDownload(image, fileName("-on-izleme", "png"));
    toast.success("Ön izleme görseli indirildi.");
  };

  const downloadProof = () => {
    try {
      const canvas = renderProofCanvas(design, images);
      if (!canvas) throw new Error("no-canvas");
      triggerDownload(canvas.toDataURL("image/png"), fileName("-prova", "png"));
      toast.success("Üretim provası indirildi.");
    } catch {
      toast.error("Üretim provası oluşturulamadı.");
    }
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(buildExport(), null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, fileName("", "json"));
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Tasarım bilgileri indirildi.");
  };

  const addToCart = () => {
    if (!isSizeAllowed(product, design.width, design.height)) {
      toast.error("Bu ölçü seçilen ürün için üretilemiyor.", { description: "Lütfen ölçüyü ürünün izin verdiği aralıkta seçin." });
      return;
    }

    const designImage = renderProofDataUrl(design, images) ?? undefined;
    let added: unknown;
    try {
      added = addItem({
        productSlug: product.slug,
        productId: product.id,
        productName: product.name,
        quantity: design.quantity,
        unitPrice,
        width: design.width,
        height: design.height,
        color: design.color,
        material: design.material,
        customText: design.text.trim(),
        designData: buildExport(),
        designImage,
      });
    } catch {
      added = false;
    }

    if (added === false) {
      toast.error("Tasarım sepete eklenemedi.", { description: "Sepetinizi kontrol edip tekrar deneyin." });
      return;
    }

    toast.success("Tasarım sepete eklendi.", {
      description: designImage ? "Üretim provası siparişe eklendi." : "Prova görseli oluşturulamadı; tasarım bilgileri yine kaydedildi.",
      action: { label: "Sepete git", onClick: () => navigate("/sepet") },
    });
  };

  const setQuantity = (quantity: number) => patch({ quantity });
  const quantityLimits = DESIGN_LIMITS.quantity;

  return (
    <div className="flex min-h-dvh flex-col bg-background pt-20 text-foreground lg:h-dvh lg:overflow-hidden">
      <Navbar />

      <main id="icerik" className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        {/* Ön izleme: mobilde başlık ve sahne ana akışın doğrudan parçasıdır (contents), sahne üstte sabit kalır. */}
        <section className="max-lg:contents lg:order-2 lg:flex lg:min-w-0 lg:flex-1 lg:flex-col" aria-label="Canlı 3B ön izleme">
          <header className="order-1 flex shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">Canlı 3B ön izleme</p>
              <h1 className="text-lg font-bold leading-tight lg:truncate">Online Branda Tasarım Editörü</h1>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {product.name} · {formatNumber(design.width)}×{formatNumber(design.height)} m · {formatArea(area)}
                <span className="hidden xl:inline"> · {design.material}</span>
              </p>
            </div>
            <div className="hidden shrink-0 items-center gap-2 lg:flex">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsSettingsOpen((open) => !open)}
                aria-expanded={isSettingsOpen}
                aria-controls="designer-settings-panel"
              >
                {isSettingsOpen ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
                Ayarlar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsSummaryOpen((open) => !open)}
                aria-expanded={isSummaryOpen}
                aria-controls="designer-order-panel"
              >
                Özet
                {isSummaryOpen ? <PanelRightClose aria-hidden="true" /> : <PanelRightOpen aria-hidden="true" />}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={downloadPreview}>
                <Download aria-hidden="true" /> Ön izlemeyi indir
              </Button>
            </div>
          </header>

          {/* Sahne bilinçli olarak her iki temada da koyudur. */}
          <div className="z-30 order-2 h-[42vh] min-h-[220px] shrink-0 border-b border-border bg-[#11111f] max-lg:[@media(min-height:600px)]:sticky max-lg:[@media(min-height:600px)]:top-20 lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink lg:border-b-0">
            <div className="relative h-full">
            <SceneBoundary>
              {sceneReady ? (
                <Suspense fallback={<ScenePlaceholder />}>
                  <DesignerScene design={design} images={images} fontVersion={fontVersion} onTextMove={moveText} captureRef={captureRef} />
                </Suspense>
              ) : (
                <ScenePlaceholder />
              )}
            </SceneBoundary>
            <p className="pointer-events-none absolute bottom-2 left-2 right-2 hidden rounded-lg bg-black/45 px-3 py-1.5 text-center text-[11px] text-white/85 backdrop-blur sm:block lg:bottom-4 lg:left-4 lg:right-auto lg:text-left">
              Metni tutup sürükleyin: konumlandırır · Boş alanda sürükleyin: döndürür · Tekerlek: yakınlaştırır
            </p>
            </div>
          </div>
        </section>

        {/* Mobil panel seçimi */}
        <div className="order-3 grid grid-cols-3 gap-1 border-b border-border bg-card p-2 lg:hidden" role="group" aria-label="Görüntülenecek bölüm">
          {(
            [
              { value: "assistant", label: "Asistan", icon: Sparkles, controls: "designer-settings-panel" },
              { value: "settings", label: "Tasarım", icon: SlidersHorizontal, controls: "designer-settings-panel" },
              { value: "summary", label: "Özet", icon: ShoppingCart, controls: "designer-order-panel" },
            ] as const
          ).map(({ value, label, icon: Icon, controls }) => {
            const active = mobileTab === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                aria-controls={controls}
                onClick={() => setMobileTab(value)}
                className={`flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-bold transition-colors ${designerFocusRing} ${active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Ayarlar */}
        <aside
          id="designer-settings-panel"
          aria-label="Tasarım ayarları"
          className={`custom-scrollbar order-4 max-lg:[&_*]:scroll-mt-[calc(42vh+6.5rem)] max-lg:[&_*]:scroll-mb-28 bg-card p-4 lg:order-1 lg:w-[380px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-border xl:w-[410px] ${mobileTab === "summary" ? "max-lg:hidden" : ""} ${isSettingsOpen ? "" : "lg:hidden"}`}
        >
          <div className={`lg:mb-5 ${mobileTab === "assistant" ? "" : "max-lg:hidden"}`}>
            <AssistantPanel design={design} hasLogo={Boolean(logo)} onApply={applyDesign} onPrompt={setAiPrompt} />
          </div>
          <div className={mobileTab === "settings" ? "" : "max-lg:hidden"}>
          <h2 className="mb-1 text-base font-bold">Tasarım ayarları</h2>
          <p className="mb-4 text-xs text-muted-foreground">Ölçü, renk, metin ve logoyu buradan yönetin; ön izleme anında güncellenir.</p>
          <SettingsPanel
            design={design}
            product={product}
            onPatch={patch}
            logo={logo}
            logoLoading={logoLoading}
            onLogoFile={handleLogoFile}
            onLogoRemove={removeLogo}
            printImageLoading={printImageLoading}
          />
          </div>
        </aside>

        {/* Sipariş özeti */}
        <aside
          id="designer-order-panel"
          aria-label="Sipariş özeti"
          className={`custom-scrollbar order-5 max-lg:[&_*]:scroll-mt-[calc(42vh+6.5rem)] max-lg:[&_*]:scroll-mb-28 flex-col gap-5 bg-card p-4 lg:order-3 lg:w-80 lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-border lg:p-5 xl:w-[340px] ${mobileTab === "summary" ? "flex" : "max-lg:hidden"} ${isSummaryOpen ? "lg:flex" : "lg:hidden"}`}
        >
          <h2 className="flex items-center gap-2 text-base font-bold">
            <ShoppingCart className="h-4 w-4 text-primary" aria-hidden="true" /> Sipariş özeti
          </h2>

          <dl className="space-y-3 text-sm">
            <SummaryRow label="Ürün" value={product.name} />
            <SummaryRow label="Boyut" value={`${formatNumber(design.width)}×${formatNumber(design.height)} m`} />
            <SummaryRow label="Alan" value={formatArea(area)} />
            <SummaryRow label="Malzeme" value={design.material} />
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Renk</dt>
              <dd className="flex items-center gap-2 font-medium">
                <span className="font-mono text-xs uppercase">{design.color}</span>
                <span className="h-4 w-4 rounded border border-border" style={{ backgroundColor: design.color }} aria-hidden="true" />
              </dd>
            </div>
            {design.text.trim() ? <SummaryRow label="Metin" value={design.text.trim()} /> : null}
            {logo ? <SummaryRow label="Logo" value={logo.name} /> : null}
            {design.printImageUrl ? <SummaryRow label="Baskı görseli" value="Eklendi" /> : null}
            <SummaryRow label="Birim fiyat" value={formatPrice(unitPrice)} />
          </dl>

          <div className="space-y-2 border-t border-border pt-4">
            <label htmlFor="designer-quantity" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Adet
            </label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                onClick={() => setQuantity(design.quantity - 1)}
                disabled={design.quantity <= quantityLimits.min}
                aria-label="Adedi azalt"
              >
                <Minus aria-hidden="true" />
              </Button>
              <input
                id="designer-quantity"
                type="number"
                inputMode="numeric"
                min={quantityLimits.min}
                max={quantityLimits.max}
                step={1}
                value={design.quantity}
                onChange={(event) => {
                  const next = Number.parseInt(event.target.value, 10);
                  if (Number.isFinite(next)) setQuantity(next);
                }}
                className={`h-10 min-w-0 flex-1 rounded-md border border-input bg-background text-center text-base font-bold tabular-nums ${designerFocusRing}`}
              />
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                onClick={() => setQuantity(design.quantity + 1)}
                disabled={design.quantity >= quantityLimits.max}
                aria-label="Adedi artır"
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="border-t border-border pt-4 lg:mt-auto">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Toplam tutar</p>
            <p className="text-2xl font-black tabular-nums text-primary">{formatPrice(totalPrice)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {design.quantity} adet × {formatPrice(unitPrice)}. Kesin tutar sipariş onayında hesaplanır.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button type="button" onClick={addToCart} size="lg" className="col-span-2 hidden h-12 font-bold lg:inline-flex">
              <ShoppingCart aria-hidden="true" /> Sepete Ekle
            </Button>
            <Button type="button" onClick={downloadProof} variant="outline" className="col-span-2 h-11">
              <Download aria-hidden="true" /> Üretim provasını indir
            </Button>
            <Button type="button" onClick={downloadPreview} variant="outline" className="h-11 px-2 text-xs">
              <Download aria-hidden="true" /> Ön izlemeyi indir
            </Button>
            <Button type="button" onClick={downloadJson} variant="outline" className="h-11 px-2 text-xs">
              <FileJson aria-hidden="true" /> JSON indir
            </Button>
            <Button asChild variant="ghost" className="col-span-2 text-muted-foreground hover:text-foreground">
              <Link href="/sepet">
                Sepete git <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </aside>

        {/* Mobil alt çubuk: akışın parçasıdır (sticky), içeriğin üzerine binmez. */}
        <div
          className="sticky bottom-0 z-40 order-6 mt-auto flex items-center justify-between gap-3 border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.35)] lg:hidden"
          role="region"
          aria-label="Fiyat ve sepete ekleme"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Toplam · {design.quantity} adet
            </p>
            <p className="truncate text-xl font-black tabular-nums text-primary" aria-live="polite">
              {formatPrice(totalPrice)}
            </p>
          </div>
          <Button type="button" onClick={addToCart} size="lg" className="h-12 shrink-0 px-5 font-bold">
            <ShoppingCart aria-hidden="true" /> Sepete Ekle
          </Button>
        </div>
      </main>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
    </div>
  );
}

function ScenePlaceholder() {
  return (
    <div className="flex h-full items-center justify-center text-sm text-white/70" role="status">
      3B ön izleme yükleniyor…
    </div>
  );
}
