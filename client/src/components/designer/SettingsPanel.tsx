/* Tasarım ayarları: ölçü, renk, metin, malzeme, logo ve rüzgâr sekmeleri. Tüm renkler tema değişkenlerinden gelir. */
import { useId, useState, type DragEvent } from "react";
import { Image as ImageIcon, Layers, Palette, Settings, Trash2, Type, Upload, Waves, X } from "lucide-react";
import { products, type BrandaProduct } from "@shared/catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DESIGN_LIMITS, TEXT_FONTS, clampSize, normalizeHexColor, type DesignState, type TextFont } from "@/lib/designState";
import { HexColorField, RangeField, designerFocusRing } from "./fields";

export type DesignerLogo = { url: string; name: string };

type SettingsPanelProps = {
  design: DesignState;
  product: BrandaProduct;
  onPatch: (patch: Partial<DesignState>) => void;
  logo: DesignerLogo | null;
  logoLoading: boolean;
  onLogoFile: (file: File) => void;
  onLogoRemove: () => void;
  printImageLoading: boolean;
};

const fallbackColors = ["#ffffff", "#111827", "#dc2626", "#f97316", "#1d4ed8", "#15803d", "#f59e0b", "#64748b"];

const colorNames: Record<string, string> = {
  "#ffffff": "Beyaz",
  "#f8fafc": "Kırık beyaz",
  "#e2e8f0": "Açık gri",
  "#64748b": "Gri",
  "#111827": "Siyah",
  "#dc2626": "Kırmızı",
  "#ef4444": "Açık kırmızı",
  "#f97316": "Turuncu",
  "#f59e0b": "Sarı",
  "#1d4ed8": "Mavi",
  "#2563eb": "Açık mavi",
  "#0f766e": "Petrol yeşili",
  "#15803d": "Yeşil",
  "#16a34a": "Açık yeşil",
};

const sizePresets = [
  { label: "Küçük", w: 2, h: 1 },
  { label: "Standart", w: 3, h: 2 },
  { label: "Geniş", w: 5, h: 3 },
];

const tabs = [
  { value: "size", label: "Boyut", icon: Layers },
  { value: "design", label: "Renk", icon: Palette },
  { value: "text", label: "Metin", icon: Type },
  { value: "material", label: "Malzeme", icon: Settings },
  { value: "logo", label: "Logo", icon: ImageIcon },
  { value: "animation", label: "Rüzgâr", icon: Waves },
] as const;

const formatMeters = (value: number) => `${value.toLocaleString("tr-TR")} m`;

export default function SettingsPanel({ design, product, onPatch, logo, logoLoading, onLogoFile, onLogoRemove, printImageLoading }: SettingsPanelProps) {
  const uid = useId();
  const [dragActive, setDragActive] = useState(false);
  const availableColors = Array.from(
    new Set([...product.colors, ...fallbackColors].map((item) => normalizeHexColor(item)).filter((item): item is string => item !== null)),
  );
  const limits = DESIGN_LIMITS;
  const area = design.width * design.height;

  const handleDrag = (event: DragEvent, active: boolean) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(active);
  };

  return (
    <Tabs defaultValue="size" className="w-full gap-4">
      <TabsList className="grid h-auto w-full grid-cols-6 gap-1 bg-muted p-1">
        {tabs.map(({ value, label, icon: Icon }) => (
          <TabsTrigger key={value} value={value} aria-label={label} title={label} className="h-auto min-w-0 flex-col gap-1 px-0.5 py-2">
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span className="max-w-full truncate text-[10px] font-semibold leading-none">{label}</span>
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent value="size" className="mt-0 space-y-5">
        <div>
          <Label htmlFor={`${uid}-product`} className="text-xs text-muted-foreground">
            Ürün
          </Label>
          <Select value={design.productSlug} onValueChange={(productSlug) => onPatch({ productSlug })}>
            <SelectTrigger id={`${uid}-product`} className="mt-2 w-full border-border bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {products.map((item) => (
                <SelectItem key={item.slug} value={item.slug}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <RangeField
          id="designer-width"
          label="Genişlik (metre)"
          value={design.width}
          min={product.minWidth}
          max={product.maxWidth}
          step={0.1}
          onChange={(width) => onPatch({ width })}
          display={formatMeters(design.width)}
          numberInput
          unit="m"
        />
        <RangeField
          id="designer-height"
          label="Yükseklik (metre)"
          value={design.height}
          min={product.minHeight}
          max={product.maxHeight}
          step={0.1}
          onChange={(height) => onPatch({ height })}
          display={formatMeters(design.height)}
          numberInput
          unit="m"
        />
        <p className="text-xs text-muted-foreground">
          Bu ürün için ölçü aralığı: genişlik {product.minWidth.toLocaleString("tr-TR")}–{product.maxWidth.toLocaleString("tr-TR")} m, yükseklik{" "}
          {product.minHeight.toLocaleString("tr-TR")}–{product.maxHeight.toLocaleString("tr-TR")} m.
        </p>

        <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 p-3 text-sm">
          <span className="text-muted-foreground">Toplam alan</span>
          <span className="font-bold tabular-nums">{area.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²</span>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs text-muted-foreground">Hazır ölçüler</legend>
          <div className="grid grid-cols-3 gap-2">
            {sizePresets.map((preset) => {
              const width = clampSize(preset.w, product.minWidth, product.maxWidth);
              const height = clampSize(preset.h, product.minHeight, product.maxHeight);
              return (
                <Button
                  key={preset.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={design.width === width && design.height === height}
                  className="h-auto flex-col gap-0.5 border-border py-2 hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/10"
                  onClick={() => onPatch({ width, height })}
                >
                  <span className="text-xs font-bold">{preset.label}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {width}×{height} m
                  </span>
                </Button>
              );
            })}
          </div>
        </fieldset>
      </TabsContent>

      <TabsContent value="design" className="mt-0 space-y-5">
        <fieldset>
          <legend className="mb-3 block text-xs text-muted-foreground">Branda rengi</legend>
          <div className="flex flex-wrap gap-2">
            {availableColors.map((itemColor) => {
              const selected = design.color === itemColor;
              const name = colorNames[itemColor] ?? itemColor;
              return (
                <button
                  key={itemColor}
                  type="button"
                  title={name}
                  aria-label={`${name} branda rengi`}
                  aria-pressed={selected}
                  className={`h-10 w-10 rounded-lg border-2 transition-transform ${designerFocusRing} ${selected ? "scale-110 border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/50"}`}
                  style={{ backgroundColor: itemColor }}
                  onClick={() => onPatch({ color: itemColor })}
                />
              );
            })}
          </div>
        </fieldset>

        <HexColorField id={`${uid}-color`} label="Özel renk kodu" value={design.color} onChange={(color) => onPatch({ color })} />

        <RangeField
          id={`${uid}-opacity`}
          label="Opaklık"
          value={design.opacity}
          min={limits.opacity.min}
          max={limits.opacity.max}
          step={limits.opacity.step}
          onChange={(opacity) => onPatch({ opacity })}
          display={`%${Math.round(design.opacity * 100)}`}
        />

        {design.printImageUrl ? (
          <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-bold">Baskı görseli</p>
              {printImageLoading ? <span className="text-xs text-muted-foreground">Yükleniyor…</span> : null}
            </div>
            <img src={design.printImageUrl} alt="Branda yüzeyine uygulanan baskı görseli" className="h-28 w-full rounded-md border border-border bg-card object-cover" />
            <p className="text-xs text-muted-foreground">Görsel tüm branda yüzeyini kaplar; metin ve logo üzerine yerleşir.</p>
            <Button type="button" variant="outline" size="sm" className="w-full text-destructive hover:text-destructive" onClick={() => onPatch({ printImageUrl: null })}>
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" /> Baskı görselini kaldır
            </Button>
          </div>
        ) : null}
      </TabsContent>

      <TabsContent value="text" className="mt-0 space-y-5">
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <Label htmlFor={`${uid}-text`} className="text-xs text-muted-foreground">
              Branda üzerindeki metin
            </Label>
            <span className="text-xs tabular-nums text-muted-foreground" aria-hidden="true">
              {Array.from(design.text).length}/{limits.textLength}
            </span>
          </div>
          <Input
            id={`${uid}-text`}
            value={design.text}
            onChange={(event) => onPatch({ text: event.target.value })}
            placeholder="Örn. firma adı, kampanya metni veya telefon"
            maxLength={limits.textLength}
            className="border-border bg-background"
          />
        </div>

        <fieldset>
          <legend className="mb-3 block text-xs text-muted-foreground">Yazı tipi</legend>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(TEXT_FONTS) as TextFont[]).map((font) => {
              const selected = design.textFont === font;
              return (
                <button
                  key={font}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onPatch({ textFont: font })}
                  style={{ fontFamily: TEXT_FONTS[font].family, fontWeight: TEXT_FONTS[font].weight }}
                  className={`rounded-lg border p-2 text-sm transition-colors ${designerFocusRing} ${selected ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"}`}
                >
                  {TEXT_FONTS[font].label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <RangeField
          id={`${uid}-text-size`}
          label="Metin boyutu"
          value={design.textSize}
          min={limits.textSize.min}
          max={limits.textSize.max}
          step={limits.textSize.step}
          onChange={(textSize) => onPatch({ textSize })}
          display={design.textSize.toFixed(2).replace(".", ",")}
        />

        <HexColorField id={`${uid}-text-color`} label="Metin rengi" value={design.textColor} onChange={(textColor) => onPatch({ textColor })} />

        <RangeField
          id={`${uid}-text-x`}
          label="Metin konumu – yatay"
          value={design.textX}
          min={limits.textPosition.min}
          max={limits.textPosition.max}
          step={limits.textPosition.step}
          onChange={(textX) => onPatch({ textX })}
          display={design.textX.toFixed(1).replace(".", ",")}
        />
        <RangeField
          id={`${uid}-text-y`}
          label="Metin konumu – dikey"
          value={design.textY}
          min={limits.textPosition.min}
          max={limits.textPosition.max}
          step={limits.textPosition.step}
          onChange={(textY) => onPatch({ textY })}
          display={design.textY.toFixed(1).replace(".", ",")}
        />
        <p className="text-xs text-muted-foreground">İpucu: metni ön izlemede tutup sürükleyerek de konumlandırabilirsiniz.</p>
      </TabsContent>

      <TabsContent value="material" className="mt-0 space-y-5">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs text-muted-foreground">Malzeme</legend>
          {product.materials.map((item) => {
            const selected = design.material === item;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={selected}
                onClick={() => onPatch({ material: item })}
                className={`w-full rounded-lg border p-3 text-left text-sm font-medium transition-colors ${designerFocusRing} ${selected ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"}`}
              >
                {item}
              </button>
            );
          })}
        </fieldset>
        <RangeField
          id={`${uid}-thickness`}
          label="Kenar kalınlığı"
          value={design.thickness}
          min={limits.thickness.min}
          max={limits.thickness.max}
          step={limits.thickness.step}
          onChange={(thickness) => onPatch({ thickness })}
          display={`${design.thickness} mm`}
        />
      </TabsContent>

      <TabsContent value="logo" className="mt-0 space-y-5">
        <div
          className={`relative rounded-lg border-2 border-dashed p-6 text-center transition-colors focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/50 ${dragActive ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}
          onDragOver={(event) => handleDrag(event, true)}
          onDragLeave={(event) => handleDrag(event, false)}
          onDrop={(event) => {
            handleDrag(event, false);
            const file = event.dataTransfer.files?.[0];
            if (file) onLogoFile(file);
          }}
        >
          <input
            id={`${uid}-logo`}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onLogoFile(file);
              event.target.value = "";
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            disabled={logoLoading}
          />
          {logoLoading ? (
            <div className="mx-auto mb-2 h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" role="status" aria-label="Logo yükleniyor" />
          ) : (
            <Upload className="mx-auto mb-2 h-8 w-8 text-muted-foreground" aria-hidden="true" />
          )}
          <Label htmlFor={`${uid}-logo`} className="block text-sm font-semibold">
            Logo yükle
          </Label>
          <p className="mt-1 text-xs text-muted-foreground">Sürükleyip bırakın ya da tıklayın. PNG, JPEG, WebP veya SVG; en fazla 5 MB.</p>
        </div>

        {logo ? (
          <div className="space-y-4">
            <div className="h-32 w-full overflow-hidden rounded-lg border border-border bg-card">
              <img src={logo.url} alt={`Yüklenen logo: ${logo.name}`} className="h-full w-full object-contain p-2" />
            </div>
            <RangeField
              id={`${uid}-logo-scale`}
              label="Logo boyutu"
              value={design.logoScale}
              min={limits.logoScale.min}
              max={limits.logoScale.max}
              step={limits.logoScale.step}
              onChange={(logoScale) => onPatch({ logoScale })}
              display={`${design.logoScale.toFixed(1).replace(".", ",")}×`}
            />
            <RangeField
              id={`${uid}-logo-x`}
              label="Logo konumu – yatay"
              value={design.logoX}
              min={limits.logoPosition.min}
              max={limits.logoPosition.max}
              step={limits.logoPosition.step}
              onChange={(logoX) => onPatch({ logoX })}
              display={design.logoX.toFixed(2).replace(".", ",")}
            />
            <RangeField
              id={`${uid}-logo-y`}
              label="Logo konumu – dikey"
              value={design.logoY}
              min={limits.logoPosition.min}
              max={limits.logoPosition.max}
              step={limits.logoPosition.step}
              onChange={(logoY) => onPatch({ logoY })}
              display={design.logoY.toFixed(2).replace(".", ",")}
            />
            <RangeField
              id={`${uid}-logo-rotation`}
              label="Döndürme"
              value={design.logoRotation}
              min={limits.logoRotation.min}
              max={limits.logoRotation.max}
              step={limits.logoRotation.step}
              onChange={(logoRotation) => onPatch({ logoRotation })}
              display={`${design.logoRotation}°`}
            />
            <Button type="button" onClick={onLogoRemove} variant="outline" size="sm" className="w-full text-destructive hover:text-destructive">
              <X className="mr-2 h-4 w-4" aria-hidden="true" /> Logoyu kaldır
            </Button>
          </div>
        ) : null}
      </TabsContent>

      <TabsContent value="animation" className="mt-0 space-y-5">
        <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/40 p-4">
          <div>
            <Label htmlFor={`${uid}-wind`} className="text-sm font-bold">
              Rüzgâr animasyonu
            </Label>
            <p id={`${uid}-wind-hint`} className="mt-1 text-xs text-muted-foreground">
              Branda ön izlemede rüzgârda dalgalanır. Kapalıyken cihazınız daha az yorulur.
            </p>
          </div>
          <Switch
            id={`${uid}-wind`}
            checked={design.windAnimation}
            onCheckedChange={(windAnimation) => onPatch({ windAnimation })}
            aria-describedby={`${uid}-wind-hint`}
            className="h-6 w-11 [&_[data-slot=switch-thumb]]:size-5 [&_[data-slot=switch-thumb][data-state=checked]]:translate-x-[20px]"
          />
        </div>
      </TabsContent>
    </Tabs>
  );
}
