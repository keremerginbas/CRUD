/*
 * Tasarım felsefesi: Eski ZIP’teki endüstriyel koyu 3D editör dili korunur.
 * Bu sayfada ana hedef; sol tarafta sekmeli üretim ayarları, ortada sahne derinliği olan 3D branda ön izlemesi,
 * sağ tarafta sabit sipariş paneli ve turuncu vurgu rengiyle profesyonel bir atölye hissi vermektir.
 * Masaüstü panel aç/kapat düğmeleri, sabit navbar ve panel başlıklarıyla çakışmaması için editör içinde aşağı konumlandırılır.
 */
import { Suspense, useCallback, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, OrbitControls, Text } from "@react-three/drei";
import * as THREE from "three";
import { Link, useParams } from "wouter";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { useCartStore } from "@/stores/cartStore";
import { products } from "@/data/brandaContent";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Image,
  Layers,
  Palette,
  Settings,
  ShoppingCart,
  Type,
  Upload,
  X,
  Waves,
} from "lucide-react";

type BrandaMeshProps = {
  width: number;
  height: number;
  color: string;
  opacity: number;
  text: string;
  textColor: string;
  textFont: "sans" | "serif" | "mono";
  textSize: number;
  textX: number;
  textY: number;
  setTextX: (value: number) => void;
  setTextY: (value: number) => void;
  isDraggingText: boolean;
  setIsDraggingText: (value: boolean) => void;
  material: string;
  thickness: number;
  logoUrl?: string | null;
  logoScale: number;
  logoX: number;
  logoY: number;
  logoRotation: number;
  windAnimation: boolean;
};

const fallbackColors = [
  "#ffffff",
  "#111827",
  "#dc2626",
  "#f97316",
  "#1d4ed8",
  "#15803d",
  "#f59e0b",
  "#64748b",
];

const materialSurface: Record<string, { roughness: number; metalness: number }> = {
  "650 gr/m² PVC": { roughness: 0.32, metalness: 0.08 },
  "900 gr/m² ağır hizmet PVC": { roughness: 0.28, metalness: 0.12 },
  "Alev yürümez opsiyon": { roughness: 0.48, metalness: 0.04 },
  "0.50 mm şeffaf PVC": { roughness: 0.1, metalness: 0.04 },
  "0.80 mm kalın şeffaf PVC": { roughness: 0.12, metalness: 0.04 },
  "Delikli mesh branda": { roughness: 0.62, metalness: 0.02 },
  "Gölgelik file": { roughness: 0.78, metalness: 0 },
  "Dijital baskı PVC": { roughness: 0.35, metalness: 0.08 },
};

function LogoOverlay({ logoUrl, width, height, logoScale, logoX, logoY, logoRotation }: {
  logoUrl: string;
  width: number;
  height: number;
  logoScale: number;
  logoX: number;
  logoY: number;
  logoRotation: number;
}) {
  const texture = useMemo(() => {
    const loadedTexture = new THREE.TextureLoader().load(logoUrl);
    loadedTexture.colorSpace = THREE.SRGBColorSpace;
    return loadedTexture;
  }, [logoUrl]);

  return (
    <mesh position={[logoX * width * 0.28, logoY * height * 0.28, 0.08]} rotation={[0, 0, (logoRotation * Math.PI) / 180]}>
      <planeGeometry args={[width * logoScale * 0.38, height * logoScale * 0.38]} />
      <meshStandardMaterial map={texture} transparent side={THREE.DoubleSide} roughness={0.8} metalness={0} />
    </mesh>
  );
}

function BrandaMesh({
  width,
  height,
  color,
  opacity,
  text,
  textColor,
  textFont,
  textSize,
  textX,
  textY,
  setTextX,
  setTextY,
  isDraggingText,
  setIsDraggingText,
  material,
  thickness,
  logoUrl,
  logoScale,
  logoX,
  logoY,
  logoRotation,
  windAnimation,
}: BrandaMeshProps) {
  const meshRef = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>>(null);
  const safeWidth = Math.min(Math.max(width, 0.5), 14);
  const safeHeight = Math.min(Math.max(height, 0.5), 8);
  const edgeDepth = Math.max(0.035, thickness * 0.008);
  const surface = materialSurface[material] ?? { roughness: 0.42, metalness: 0.06 };
  const edgeColor = useMemo(() => new THREE.Color(color).multiplyScalar(0.62), [color]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const time = state.clock.elapsedTime;
    const position = mesh.geometry.attributes.position as THREE.BufferAttribute;

    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index);
      const y = position.getY(index);
      const edgeWeight = 1 - Math.min(1, Math.abs(x) / (safeWidth / 2));
      const verticalWeight = 0.65 + 0.35 * (1 - Math.min(1, Math.abs(y) / (safeHeight / 2)));
     let wave = 0;

if (windAnimation) {
  wave =
    Math.sin(x * 4.5 + time * 4.2) * 0.16 +
    Math.sin((x + y) * 3.2 + time * 3.4) * 0.09 +
    Math.cos(y * 5.1 + time * 2.8) * 0.05;
} else {
  wave =
    Math.sin(x * 2.35 + time * 1.35) * 0.025 +
    Math.sin((x + y) * 1.4 + time * 0.9) * 0.012;
}

      position.setZ(index, wave * edgeWeight * verticalWeight);
    }

    position.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.rotation.y = Math.sin(time * 0.28) * 0.045;
    mesh.rotation.x = Math.sin(time * 0.18) * 0.014;
  });

  return (
    <group position={[0, 0.2, 0]}>
      <mesh ref={meshRef} castShadow receiveShadow>
        <planeGeometry args={[safeWidth, safeHeight, 28, 14]} />
        <meshStandardMaterial color={color} transparent opacity={opacity} roughness={surface.roughness} metalness={surface.metalness} side={THREE.DoubleSide} />
      </mesh>

      <mesh position={[0, safeHeight / 2 + 0.035, 0.03]} castShadow>
        <boxGeometry args={[safeWidth + 0.08, 0.07, edgeDepth]} />
        <meshStandardMaterial color={edgeColor} roughness={0.36} metalness={0.18} transparent opacity={Math.min(1, opacity + 0.08)} />
      </mesh>
      <mesh position={[0, -safeHeight / 2 - 0.035, 0.03]} castShadow>
        <boxGeometry args={[safeWidth + 0.08, 0.07, edgeDepth]} />
        <meshStandardMaterial color={edgeColor} roughness={0.36} metalness={0.18} transparent opacity={Math.min(1, opacity + 0.08)} />
      </mesh>
      <mesh position={[-safeWidth / 2 - 0.035, 0, 0.03]} castShadow>
        <boxGeometry args={[0.07, safeHeight, edgeDepth]} />
        <meshStandardMaterial color={edgeColor} roughness={0.36} metalness={0.18} transparent opacity={Math.min(1, opacity + 0.08)} />
      </mesh>
      <mesh position={[safeWidth / 2 + 0.035, 0, 0.03]} castShadow>
        <boxGeometry args={[0.07, safeHeight, edgeDepth]} />
        <meshStandardMaterial color={edgeColor} roughness={0.36} metalness={0.18} transparent opacity={Math.min(1, opacity + 0.08)} />
      </mesh>

      {[[-safeWidth / 2, safeHeight / 2], [safeWidth / 2, safeHeight / 2], [-safeWidth / 2, -safeHeight / 2], [safeWidth / 2, -safeHeight / 2]].map(([x, y], index) => (
        <mesh key={`${x}-${y}-${index}`} position={[x, y, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.055, 0.014, 10, 24]} />
          <meshStandardMaterial color="#d1d5db" metalness={0.82} roughness={0.18} />
        </mesh>
      ))}

      {logoUrl && <LogoOverlay logoUrl={logoUrl} width={safeWidth} height={safeHeight} logoScale={logoScale} logoX={logoX} logoY={logoY} logoRotation={logoRotation} />}

      {text.trim() && (
        <Suspense fallback={null}>
          <group
            position={[textX * safeWidth * 0.25, textY * safeHeight * 0.25 + 0.03, 0.16]}
            onPointerDown={(event) => {
              event.stopPropagation();
              setIsDraggingText(true);
              document.body.style.cursor = "grabbing";
            }}
            onPointerUp={(event) => {
              event.stopPropagation();
              setIsDraggingText(false);
              document.body.style.cursor = "default";
            }}
            onPointerLeave={(event) => {
              if (event.buttons) return;
              setIsDraggingText(false);
              document.body.style.cursor = "default";
            }}
            onPointerMove={(event) => {
              if (!event.buttons) return;

              event.stopPropagation();
              setIsDraggingText(true);

              const nextX = THREE.MathUtils.clamp(
                event.point.x / (safeWidth * 0.25),
                -2,
                2
              );

              const nextY = THREE.MathUtils.clamp(
                (event.point.y - 0.2 - 0.03) / (safeHeight * 0.25),
                -2,
                2
              );

              setTextX(Number(nextX.toFixed(2)));
              setTextY(Number(nextY.toFixed(2)));
            }}
          >
            <mesh position={[0, 0, -0.01]}>
              <planeGeometry args={[safeWidth * 0.72, Math.max(textSize * 2.1, 0.28)]} />
              <meshBasicMaterial transparent opacity={0.001} depthWrite={false} />
            </mesh>

            <Text
              position={[0, 0, 0]}
              fontSize={textSize}
              color={textColor}
              anchorX="center"
              anchorY="middle"
              maxWidth={safeWidth * 0.72}
              textAlign="center"
              outlineWidth={0.012}
              outlineColor="rgba(0,0,0,0.35)"
            >
              {text}
            </Text>
          </group>
        </Suspense>
      )}

      {material.toLocaleLowerCase("tr-TR").includes("mesh") || material.toLocaleLowerCase("tr-TR").includes("file") ? (
        <mesh position={[0, 0, 0.102]}>
          <planeGeometry args={[safeWidth, safeHeight, 20, 10]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.12} wireframe side={THREE.DoubleSide} />
        </mesh>
      ) : null}
    </group>
  );
}

function Scene(props: BrandaMeshProps) {
  return (
    <>
      <color attach="background" args={["#11111f"]} />
      <fog attach="fog" args={["#11111f", 7, 18]} />
      <ambientLight intensity={0.85} />
      <directionalLight position={[5, 6, 5]} intensity={1.65} castShadow />
      <directionalLight position={[-4, -2, 4]} intensity={0.48} />
      <spotLight position={[0, 6, 5]} angle={0.45} penumbra={0.7} intensity={1.2} color="#ff7a24" castShadow />
      <pointLight position={[0, 0, 5]} intensity={0.68} color="#f97316" />
      <Environment preset="city" />
      <BrandaMesh {...props} />
      <gridHelper args={[12, 24, "#303348", "#202235"]} position={[0, -3.05, -1.25]} />
      <OrbitControls
        enabled={!props.isDraggingText}
        enablePan={!props.isDraggingText}
        enableZoom
        enableRotate={!props.isDraggingText}
        minDistance={2}
        maxDistance={18}
      />
    </>
  );
}

function sanitizeFileName(value: string) {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "branda-tasarimi";
}

export default function Designer() {
  const params = useParams<{ slug?: string }>();
  const initialProduct = products.find((item) => item.slug === params.slug) ?? products[0];
  const [productSlug, setProductSlug] = useState(initialProduct.slug);
  const [width, setWidth] = useState(3);
  const [height, setHeight] = useState(2);
  const [color, setColor] = useState(initialProduct.colors[0]);
  const [opacity, setOpacity] = useState(1);
  const [text, setText] = useState("BRANDAN");
  const [textColor, setTextColor] = useState("#ffffff");
  const [textFont, setTextFont] = useState<"sans" | "serif" | "mono">("sans");
  const [textSize, setTextSize] = useState(0.36);
  const [textX, setTextX] = useState(0);
  const [textY, setTextY] = useState(0);
  const [windAnimation, setWindAnimation] = useState(false);
  const [material, setMaterial] = useState(initialProduct.materials[0]);
  const [thickness, setThickness] = useState(5);
  const [quantity, setQuantity] = useState(1);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoLoading, setLogoLoading] = useState(false);
  const [logoScale, setLogoScale] = useState(1);
  const [logoX, setLogoX] = useState(0);
  const [logoY, setLogoY] = useState(0);
  const [logoRotation, setLogoRotation] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [isLeftPanelOpen, setIsLeftPanelOpen] = useState(true);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(true);
  const [isDraggingText, setIsDraggingText] = useState(false);
  const previewRef = useRef<HTMLElement | null>(null);
  const addItem = useCartStore((state) => state.addItem);

  const product = products.find((item) => item.slug === productSlug) ?? products[0];
  const availableColors = useMemo(() => Array.from(new Set([...product.colors, ...fallbackColors])), [product.colors]);
  const area = Number((width * height).toFixed(2));
  const unitPrice = Math.max(1, Math.round(area * product.pricePerSqm));
  const totalPrice = unitPrice * quantity;

  const designData = useMemo(() => ({
    product: product.name,
    productSlug: product.slug,
    width,
    height,
    area,
    color,
    opacity,
    text,
    textColor,
    textFont,
    textSize,
    textX,
    textY,
    material,
    thickness,
    quantity,
    unitPrice,
    totalPrice,
    logoIncluded: Boolean(logoUrl),
    windAnimation,
    createdAt: new Date().toISOString(),
  }), [product.name, product.slug, width, height, area, color, opacity, text, textColor, textFont, textSize, textX, textY, material, thickness, quantity, unitPrice, totalPrice, logoUrl, windAnimation]);

  const updateProduct = (nextSlug: string) => {
    const nextProduct = products.find((item) => item.slug === nextSlug);
    if (!nextProduct) return;

    setProductSlug(nextProduct.slug);
    setColor(nextProduct.colors[0]);
    setMaterial(nextProduct.materials[0]);
    setWidth((current) => Math.min(Math.max(current, nextProduct.minWidth), nextProduct.maxWidth));
    setHeight((current) => Math.min(Math.max(current, nextProduct.minHeight), nextProduct.maxHeight));
  };

  const handleLogoUpload = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Lütfen bir resim dosyası seçin.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Logo dosyası 5 MB'dan küçük olmalı.");
      return;
    }

    setLogoLoading(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      setLogoUrl(String(event.target?.result ?? ""));
      setLogoLoading(false);
      toast.success("Logo yüklendi.");
    };
    reader.onerror = () => {
      setLogoLoading(false);
      toast.error("Logo yüklenirken bir hata oluştu.");
    };
    reader.readAsDataURL(file);
  }, []);

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(true);
  }, []);

  const handleDragLeave = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
  }, []);

  const handleDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) handleLogoUpload(file);
  }, [handleLogoUpload]);

  const buildDownloadFileName = (extension: "png" | "json") => `${sanitizeFileName(product.name)}-${width}x${height}m.${extension}`;

  const captureDesignImage = useCallback(() => {
    const canvas = previewRef.current?.querySelector("canvas");
    if (!canvas) return null;

    try {
      const maxWidth = 1200;
      const ratio = Math.min(1, maxWidth / canvas.width);
      const outputCanvas = document.createElement("canvas");
      outputCanvas.width = Math.max(1, Math.round(canvas.width * ratio));
      outputCanvas.height = Math.max(1, Math.round(canvas.height * ratio));

      const ctx = outputCanvas.getContext("2d");
      if (!ctx) return canvas.toDataURL("image/png", 1);

      ctx.fillStyle = "#11111f";
      ctx.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
      ctx.drawImage(canvas, 0, 0, outputCanvas.width, outputCanvas.height);

      return outputCanvas.toDataURL("image/png", 0.92);
    } catch {
      return null;
    }
  }, []);

  const downloadPng = () => {
    const image = captureDesignImage();
    if (!image) {
      toast.error("3D ön izleme alanı bulunamadı. Lütfen sayfayı yenileyip tekrar deneyin.");
      return;
    }

    const link = document.createElement("a");
    link.href = image;
    link.download = buildDownloadFileName("png");
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success("Tasarım görseli indirildi.");
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(designData, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = buildDownloadFileName("json");
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success("Tasarım bilgileri indirildi.");
  };

  const addToCart = () => {
    const designImage = captureDesignImage();

    addItem({
      productId: product.id,
      productName: product.name,
      quantity,
      unitPrice,
      width: String(width),
      height: String(height),
      color,
      material,
      customText: text,
      logoUrl: logoUrl || undefined,
      designData,
      designImage: designImage || undefined,
    });

    toast.success("Tasarım sepete eklendi", {
      description: designImage
        ? "Tasarım görseli de siparişe eklendi."
        : "Görsel alınamadı; sipariş bilgileri yine kaydedildi.",
    });
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#f6f0e8] pt-20 text-[#1f160f] transition-colors duration-300 dark:bg-[#050509] dark:text-white">
      <Navbar />

      <main id="tasarim-editoru" className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#f6f0e8] transition-colors duration-300 dark:bg-[#11111f] lg:flex-row" aria-label="3D branda tasarım editörü">
        <aside
          id="designer-settings-panel"
          className={`flex h-[44vh] w-full min-h-0 flex-col border-r border-border/70 bg-[#fffaf3]/95 text-[#1f160f] shadow-2xl dark:bg-[#050505]/95 dark:text-white backdrop-blur-xl transition-all duration-300 lg:h-full ${isLeftPanelOpen ? "opacity-100 lg:w-[390px] xl:w-[420px]" : "lg:w-0 lg:min-w-0 lg:border-r-0 lg:opacity-0 lg:pointer-events-none"}`}
          aria-hidden={!isLeftPanelOpen}
        >
          <div className="shrink-0 border-b border-border/70 bg-gradient-to-r from-primary/10 via-transparent to-transparent p-4 lg:pr-12">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="flex items-center gap-2 text-lg font-black">
                  <Settings className="h-5 w-5 text-primary" />
                  Tasarım Özelleştirme
                </h1>
                <p className="mt-1 text-xs text-muted-foreground">Ölçü, renk, yazı ve logoyu aynı panelden yönet.</p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setIsLeftPanelOpen(false)} className="hidden h-8 w-8 p-0 text-muted-foreground hover:text-primary lg:inline-flex" aria-label="Tasarım panelini kapat">
                <ChevronLeft className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="custom-scrollbar flex-1 space-y-6 overflow-y-auto p-4">
            <Tabs defaultValue="size" className="w-full">
              <TabsList className="sticky top-0 z-10 mb-4 grid w-full grid-cols-6 gap-1 bg-muted/50">
                <TabsTrigger value="size" title="Boyut"><Layers className="h-4 w-4" /></TabsTrigger>
                <TabsTrigger value="design" title="Renk"><Palette className="h-4 w-4" /></TabsTrigger>
                <TabsTrigger value="text" title="Metin"><Type className="h-4 w-4" /></TabsTrigger>
                <TabsTrigger value="material" title="Malzeme"><Settings className="h-4 w-4" /></TabsTrigger>
                <TabsTrigger value="logo" title="Logo"><Image className="h-4 w-4" /></TabsTrigger>
                <TabsTrigger value="animation" title="Animasyon"><Waves className="h-4 w-4" /></TabsTrigger>
              </TabsList>

              <TabsContent value="size" className="mt-0 space-y-5">
                <div>
                  <Label className="text-xs text-muted-foreground">Ürün</Label>
                  <Select value={productSlug} onValueChange={updateProduct}>
                    <SelectTrigger className="mt-2 border-border bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {products.map((item) => <SelectItem key={item.slug} value={item.slug}>{item.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <Label htmlFor="designer-width" className="text-xs text-muted-foreground">Genişlik (Metre)</Label>
                      <span className="text-sm font-bold text-primary">{width}m</span>
                    </div>
                    <Slider id="designer-width" value={[width]} onValueChange={([value]) => setWidth(Number(value.toFixed(1)))} min={product.minWidth} max={product.maxWidth} step={0.1} />
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <Label htmlFor="designer-height" className="text-xs text-muted-foreground">Yükseklik (Metre)</Label>
                      <span className="text-sm font-bold text-primary">{height}m</span>
                    </div>
                    <Slider id="designer-height" value={[height]} onValueChange={([value]) => setHeight(Number(value.toFixed(1)))} min={product.minHeight} max={product.maxHeight} step={0.1} />
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Toplam Alan:</span>
                    <span className="font-bold">{area.toFixed(2)} m²</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Hazır Ölçüler</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Küçük", w: 2, h: 1 },
                      { label: "Standart", w: 3, h: 2 },
                      { label: "Geniş", w: 5, h: 3 },
                    ].map((preset) => (
                      <Button
                        key={preset.label}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-auto flex-col gap-0 border-border py-2 hover:border-primary/60"
                        onClick={() => {
                          setWidth(Math.min(Math.max(preset.w, product.minWidth), product.maxWidth));
                          setHeight(Math.min(Math.max(preset.h, product.minHeight), product.maxHeight));
                        }}
                      >
                        <span className="text-xs font-bold">{preset.label}</span>
                        <span className="text-[10px] text-muted-foreground">{preset.w}×{preset.h}m</span>
                      </Button>
                    ))}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="design" className="mt-0 space-y-5">
                <div>
                  <Label className="mb-3 block text-xs text-muted-foreground">Branda Rengi</Label>
                  <div className="mb-3 grid grid-cols-5 gap-2">
                    {availableColors.map((itemColor) => {
                      const selected = color.toLowerCase() === itemColor.toLowerCase();
                      return (
                        <button
                          key={itemColor}
                          type="button"
                          className={`h-10 w-10 rounded-lg border-2 transition-all ${selected ? "scale-110 border-primary shadow-lg ring-2 ring-primary/30" : "border-border hover:border-primary/50"}`}
                          style={{ backgroundColor: itemColor }}
                          onClick={() => setColor(itemColor)}
                          aria-label={`${itemColor} branda rengini seç`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="color" value={color} onChange={(event) => setColor(event.target.value)} className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent" aria-label="Özel branda rengi seç" />
                    <Input value={color} onChange={(event) => setColor(event.target.value)} className="border-border bg-background font-mono text-sm" />
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <Label className="text-xs text-muted-foreground">Opaklık</Label>
                    <span className="text-sm font-bold text-primary">%{Math.round(opacity * 100)}</span>
                  </div>
                  <Slider value={[opacity]} onValueChange={([value]) => setOpacity(value)} min={0.15} max={1} step={0.05} />
                </div>
              </TabsContent>

              <TabsContent value="text" className="mt-0 space-y-5">
                <div>
                  <Label className="mb-2 block text-xs text-muted-foreground">Branda Üzerine Metin</Label>
                  <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Örn. Firma adı, kampanya metni veya telefon" maxLength={80} className="border-border bg-background" />
                </div>

                <div>
                  <Label className="mb-3 block text-xs text-muted-foreground">Yazı Tipi</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {['sans', 'serif', 'mono'].map((font) => (
                      <button key={font} type="button" onClick={() => setTextFont(font as any)} className={`rounded-lg border p-2 text-sm font-bold transition-all ${textFont === font ? 'border-primary bg-primary/20 text-primary' : 'border-border text-muted-foreground hover:border-primary/50'}`}>
                        {font.charAt(0).toUpperCase() + font.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <Label htmlFor="text-size" className="text-xs text-muted-foreground">Metin Boyutu</Label>
                    <span className="text-sm font-bold text-primary">{textSize.toFixed(2)}</span>
                  </div>
                  <Slider
                    id="text-size"
                    value={[textSize]}
                    onValueChange={([value]) => setTextSize(Number(value.toFixed(2)))}
                    min={0.16}
                    max={1.2}
                    step={0.02}
                  />
                </div>

                <div>
                  <Label className="mb-3 block text-xs text-muted-foreground">Metin Rengi</Label>
                  <div className="flex items-center gap-2">
                    <input type="color" value={textColor} onChange={(event) => setTextColor(event.target.value)} className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent" aria-label="Metin rengi seç" />
                    <Input value={textColor} onChange={(event) => setTextColor(event.target.value)} className="border-border bg-background font-mono text-sm" />
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <Label htmlFor="text-x" className="text-xs text-muted-foreground">Metin Konumu - Yatay</Label>
                    <span className="text-sm font-bold text-primary">{textX.toFixed(1)}</span>
                  </div>
                  <Slider id="text-x" value={[textX]} onValueChange={([value]) => setTextX(value)} min={-2} max={2} step={0.1} />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <Label htmlFor="text-y" className="text-xs text-muted-foreground">Metin Konumu - Dikey</Label>
                    <span className="text-sm font-bold text-primary">{textY.toFixed(1)}</span>
                  </div>
                  <Slider id="text-y" value={[textY]} onValueChange={([value]) => setTextY(value)} min={-2} max={2} step={0.1} />
                </div>
              </TabsContent>

              <TabsContent value="material" className="mt-0 space-y-5">
                <div className="space-y-2">
                  {product.materials.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setMaterial(item)}
                      className={`w-full rounded-lg border p-3 text-left text-sm transition-all ${material === item ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/30"}`}
                    >
                      <span className="font-medium">{item}</span>
                    </button>
                  ))}
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <Label className="text-xs text-muted-foreground">Kalınlık</Label>
                    <span className="text-sm font-bold text-primary">{thickness} mm</span>
                  </div>
                  <Slider value={[thickness]} onValueChange={([value]) => setThickness(value)} min={3} max={12} step={1} />
                </div>
              </TabsContent>

              <TabsContent value="animation" className="mt-0 space-y-5">
                <div className="rounded-lg border border-border bg-muted/30 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-sm font-bold">Rüzgar Animasyonu</Label>
                      <p className="text-xs text-muted-foreground mt-1">Branda sanki rüzgar esiyormuş gibi hareket etsin</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWindAnimation(!windAnimation)}
                      className={`relative h-8 w-14 rounded-full transition-colors ${windAnimation ? "bg-primary" : "bg-muted-foreground/30"}`}
                    >
                      <div className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-transform ${windAnimation ? "translate-x-7" : "translate-x-1"}`} />
                    </button>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="logo" className="mt-0 space-y-5">
                <div
                  className={`relative cursor-pointer rounded-lg border-2 border-dashed p-6 text-center transition-all ${dragActive ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <input type="file" accept="image/*" onChange={(event) => event.target.files?.[0] && handleLogoUpload(event.target.files[0])} className="absolute inset-0 cursor-pointer opacity-0" disabled={logoLoading} />
                  {logoLoading ? <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /> : <Upload className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />}
                  <p className="text-xs text-muted-foreground">Resim sürükle veya tıkla</p>
                </div>

                {logoUrl && (
                  <div className="space-y-4">
                    <div className="relative h-32 w-full overflow-hidden rounded-lg border border-border bg-card">
                      <img src={logoUrl} alt="Yüklenen logo ön izlemesi" className="h-full w-full object-contain p-2" />
                    </div>
                    <div>
                      <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground"><span>Logo Boyutu</span><span>{logoScale.toFixed(1)}x</span></div>
                      <Slider value={[logoScale]} onValueChange={([value]) => setLogoScale(value)} min={0.2} max={2} step={0.1} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><Label className="text-xs text-muted-foreground">X</Label><Slider value={[logoX]} onValueChange={([value]) => setLogoX(value)} min={-1} max={1} step={0.05} /></div>
                      <div><Label className="text-xs text-muted-foreground">Y</Label><Slider value={[logoY]} onValueChange={([value]) => setLogoY(value)} min={-1} max={1} step={0.05} /></div>
                    </div>
                    <div>
                      <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground"><span>Döndürme</span><span>{logoRotation}°</span></div>
                      <Slider value={[logoRotation]} onValueChange={([value]) => setLogoRotation(value)} min={-45} max={45} step={1} />
                    </div>
                    <Button type="button" onClick={() => setLogoUrl(null)} variant="outline" size="sm" className="w-full text-destructive"><X className="mr-2 h-4 w-4" /> Logoyu Kaldır</Button>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </aside>

        <section ref={previewRef} className="flex min-h-[360px] min-w-0 flex-1 flex-col bg-gradient-to-br from-[#171729] via-[#141423] to-[#0b0b12]" aria-label="Canlı 3D ön izleme alanı">
          <div className="shrink-0 border-b border-white/10 bg-black/30 px-4 py-3 backdrop-blur-xl">
            <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-primary">Canlı 3D Ön İzleme</p>
                <h2 className="truncate text-sm font-black text-white">{product.name}</h2>
              </div>

              <div className="flex min-w-0 flex-col gap-2 xl:flex-row xl:items-center xl:justify-end">
                <div className="min-w-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/80">
                  <strong className="text-white">{width}×{height}m</strong> · {area.toFixed(2)} m² · <span className="hidden sm:inline">{material}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/35 p-1.5 shadow-lg shadow-black/20">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setIsLeftPanelOpen((open) => !open)}
                    className="hidden h-9 rounded-xl px-3 text-xs font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-primary lg:inline-flex"
                    aria-expanded={isLeftPanelOpen}
                    aria-controls="designer-settings-panel"
                  >
                    {isLeftPanelOpen ? <ChevronLeft className="mr-1 h-4 w-4" /> : <ChevronRight className="mr-1 h-4 w-4" />}
                    {isLeftPanelOpen ? "Kapat" : "Özelleştir"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setIsRightPanelOpen((open) => !open)}
                    className="hidden h-9 rounded-xl px-3 text-xs font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-primary lg:inline-flex"
                    aria-expanded={isRightPanelOpen}
                    aria-controls="designer-order-panel"
                  >
                    {isRightPanelOpen ? "Kapat" : "Özet"}
                    {isRightPanelOpen ? <ChevronRight className="ml-1 h-4 w-4" /> : <ChevronLeft className="ml-1 h-4 w-4" />}
                  </Button>

                  <div className="hidden h-6 w-px bg-white/10 lg:block" aria-hidden="true" />

                  <Button type="button" size="sm" onClick={downloadPng} className="h-9 rounded-xl bg-white px-3 text-xs font-black text-black shadow-md transition-colors hover:bg-white/90">
                    <Download className="mr-1.5 h-4 w-4" /> Görsel
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={downloadJson} className="h-9 rounded-xl border-white/20 bg-white/5 px-3 text-xs font-black text-white transition-colors hover:bg-white/10 hover:text-white">
                    JSON
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="relative min-h-0 flex-1">
            <div className="pointer-events-none absolute inset-6 rounded-[2rem] border border-white/10 bg-[radial-gradient(circle_at_center,rgba(255,122,36,0.12),transparent_38%)]" />
            <Canvas camera={{ position: [0, 0, 8], fov: 50 }} shadows gl={{ preserveDrawingBuffer: true, antialias: true }}>
              <Suspense fallback={null}>
               <Scene
  width={width}
  height={height}
  color={color}
  opacity={opacity}
  text={text}
  textColor={textColor}
  textFont={textFont}
  textSize={textSize}
  textX={textX}
  textY={textY}
  setTextX={setTextX}
  setTextY={setTextY}
  isDraggingText={isDraggingText}
  setIsDraggingText={setIsDraggingText}
  material={material}
  thickness={thickness}
  logoUrl={logoUrl}
  logoScale={logoScale}
  logoX={logoX}
  logoY={logoY}
  logoRotation={logoRotation}
  windAnimation={windAnimation}
/> </Suspense>
            </Canvas>

            <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[10px] text-muted-foreground backdrop-blur">
                Yazıyı tutup sürükle: Konumlandır | Boş alanda sürükle: Döndür | Tekerlek: Yakınlaştır
              </div>
              <div className="hidden grid-cols-3 gap-2 text-center text-[10px] text-white/70 sm:grid">
                <div className="rounded-lg border border-white/10 bg-black/25 px-3 py-2"><strong className="block text-white">{thickness} mm</strong> Kalınlık</div>
                <div className="rounded-lg border border-white/10 bg-black/25 px-3 py-2"><strong className="block text-white">%{Math.round(opacity * 100)}</strong> Opaklık</div>
                <div className="rounded-lg border border-white/10 bg-black/25 px-3 py-2"><strong className="block text-white">{quantity} adet</strong> Sipariş</div>
              </div>
            </div>
          </div>
        </section>

        <aside
          id="designer-order-panel"
          className={`hidden h-full flex-col overflow-hidden border-l border-border/70 bg-[#fffaf3]/95 text-[#1f160f] shadow-2xl dark:bg-[#050505]/95 dark:text-white backdrop-blur-xl transition-all duration-300 lg:flex ${isRightPanelOpen ? "w-80 p-5 opacity-100 xl:w-[340px]" : "w-0 border-l-0 p-0 opacity-0 pointer-events-none"}`}
          aria-hidden={!isRightPanelOpen}
        >
          <div className="mb-6 flex items-center justify-between gap-3 border-b border-border/70 pb-4">
            <h2 className="flex items-center gap-2 text-sm font-black"><ShoppingCart className="h-4 w-4 text-primary" /> Sipariş Özeti</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => setIsRightPanelOpen(false)} className="h-8 w-8 p-0 text-muted-foreground hover:text-primary" aria-label="Sipariş panelini kapat">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto pr-1">
            <div className="space-y-3 text-xs">
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Ürün:</span><span className="text-right font-medium">{product.name}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Boyut:</span><span className="font-medium">{width}×{height}m</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Alan:</span><span className="font-medium">{area.toFixed(2)} m²</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Malzeme:</span><span className="text-right font-medium">{material}</span></div>
              <div className="flex items-center justify-between"><span className="text-muted-foreground">Renk:</span><div className="h-4 w-4 rounded border border-border" style={{ backgroundColor: color }} /></div>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Adet</Label>
              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/50 p-1">
                <button type="button" onClick={() => setQuantity(Math.max(1, quantity - 1))} className="flex h-8 w-8 items-center justify-center hover:text-primary" aria-label="Adedi azalt">-</button>
                <span className="text-sm font-bold">{quantity}</span>
                <button type="button" onClick={() => setQuantity(quantity + 1)} className="flex h-8 w-8 items-center justify-center hover:text-primary" aria-label="Adedi artır">+</button>
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 z-20 mt-auto space-y-4 border-t border-border bg-[#fffaf3]/95 dark:bg-[#050505]/95 pb-1 pt-5 backdrop-blur-xl">
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase text-muted-foreground">Toplam Tutar</span>
              <div className="text-2xl font-black text-primary">{totalPrice.toLocaleString("tr-TR")} ₺</div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" onClick={downloadPng} variant="outline" className="h-11 rounded-xl border-primary/50 bg-primary/10 text-xs font-bold text-primary hover:bg-primary/20">
                <Download className="mr-1.5 h-4 w-4" /> Görsel
              </Button>
              <Button type="button" onClick={downloadJson} variant="outline" className="h-11 rounded-xl border-white/15 bg-white/5 text-xs font-bold text-white hover:bg-white/10 hover:text-white">
                JSON
              </Button>
              <Button type="button" onClick={addToCart} className="col-span-2 h-12 w-full rounded-xl bg-primary font-bold text-primary-foreground shadow-lg hover:bg-primary/90">
                Sepete Ekle
              </Button>
            </div>
            <Link href="/sepet" className="block">
              <Button variant="ghost" className="w-full text-xs text-muted-foreground hover:text-foreground">
                Sepete Git <ChevronRight className="ml-1 h-3 w-3" />
              </Button>
            </Link>
          </div>
        </aside>

        <footer className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background/95 p-3 backdrop-blur-xl lg:hidden" aria-label="Mobil tasarım sipariş özeti">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Toplam Tutar</p>
                <p className="text-lg font-black text-primary">{totalPrice.toLocaleString("tr-TR")} ₺</p>
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={downloadPng} className="h-10 border-primary/40 text-primary">
                  <Download className="h-4 w-4" />
                  <span className="sr-only">Tasarımı indir</span>
                </Button>
                <Button type="button" size="sm" onClick={addToCart} className="h-10 bg-primary px-5 font-bold text-primary-foreground hover:bg-primary/90">
                  Sepete Ekle
                </Button>
              </div>
            </div>
            <div className="flex gap-2 text-[10px] text-muted-foreground">
              <button type="button" onClick={() => setIsLeftPanelOpen((open) => !open)} className="flex-1 rounded-lg border border-white/10 bg-white/5 py-2 font-bold hover:bg-white/10 hover:text-primary lg:hidden">
                ⚙️ Tasarım
              </button>
              <button type="button" onClick={() => setIsRightPanelOpen((open) => !open)} className="flex-1 rounded-lg border border-white/10 bg-white/5 py-2 font-bold hover:bg-white/10 hover:text-primary lg:hidden">
                📋 Özet
              </button>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
