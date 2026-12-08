/*
 * Kartvizit sahnesi: spot ışığı altında süzülen kart. three.js tembel yüklenir; yüklenene kadar ve
 * WebGL açılamayan cihazlarda aynı çizimi kullanan düz (CSS 3B dönüşlü) ön izleme gösterilir.
 * Sahne iki temada da bilinçli olarak koyu kalır.
 */
import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import type { CardDesign } from "@shared/cards";
import { applyPaperLook, paperLookOf } from "./paperLook";
import { cardSizeMm, renderPreviewFace, type CardImages, type CardSide } from "./renderCard";

const CardStage3D = lazy(() => import("./CardStage3D"));

export type CardStageProps = {
  design: CardDesign;
  images: CardImages;
  side: CardSide;
  onSideChange: (side: CardSide) => void;
  /** Her artışta kart "dağıtılır" (şablon/renk değişimi, Karıştır). */
  dealKey: number;
  /** Web yazı tipi yüklendiğinde artar. */
  fontVersion: number;
};

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

class StageBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[Kartvizit] 3B sahne başlatılamadı; düz ön izlemeye geçildi.", error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function FlatFace({ design, images, side, fontVersion }: { design: CardDesign; images: CardImages; side: CardSide; fontVersion: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const rendered = renderPreviewFace(design, side, images, 10);
    applyPaperLook(rendered, paperLookOf(design.options.paper));
    canvas.width = rendered.width;
    canvas.height = rendered.height;
    canvas.getContext("2d")?.drawImage(rendered, 0, 0);
  }, [design, images, side, fontVersion]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="absolute inset-0 h-full w-full shadow-2xl shadow-black/60"
      style={{
        backfaceVisibility: "hidden",
        transform: side === "back" ? "rotateY(180deg)" : undefined,
        borderRadius: design.options.corners === "rounded" ? "4.5% / 7%" : "1px",
      }}
    />
  );
}

/** WebGL gerektirmeyen ön izleme: iki yüz, CSS ile dönen bir kartta. */
function CardFlat({ design, images, side, onSideChange, fontVersion }: CardStageProps) {
  const { w, h } = cardSizeMm(design);
  const ratio = w / h;
  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ containerType: "size", perspective: "1400px" }}>
      <button
        type="button"
        onClick={() => onSideChange(side === "front" ? "back" : "front")}
        aria-label="Kartı çevir"
        className="relative transition-transform duration-700"
        style={{
          width: `min(74cqw, ${(66 * ratio).toFixed(2)}cqh)`,
          aspectRatio: `${w} / ${h}`,
          transformStyle: "preserve-3d",
          transitionTimingFunction: "cubic-bezier(0.3, 1.45, 0.45, 1)",
          transform: `rotateY(${side === "back" ? 180 : 0}deg)`,
        }}
      >
        <FlatFace design={design} images={images} side="front" fontVersion={fontVersion} />
        <FlatFace design={design} images={images} side="back" fontVersion={fontVersion} />
      </button>
    </div>
  );
}

export default function CardStage(props: CardStageProps) {
  const { side, onSideChange } = props;
  const [webgl] = useState(detectWebGL);
  const reducedMotion = usePrefersReducedMotion();
  const flip = () => onSideChange(side === "front" ? "back" : "front");
  const flat = <CardFlat {...props} />;
  const oneSided = props.design.options.sides === 1;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0c0d15]" data-card-stage={webgl ? "3d" : "flat"}>
      {webgl ? (
        <StageBoundary fallback={flat}>
          <Suspense fallback={flat}>
            <CardStage3D design={props.design} images={props.images} side={side} onFlip={flip} dealKey={props.dealKey} fontVersion={props.fontVersion} reducedMotion={reducedMotion} />
          </Suspense>
        </StageBoundary>
      ) : (
        flat
      )}

      {/* Sahne ışığının kenarlarda sönmesi */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at 45% 35%, transparent 45%, rgba(4,5,10,0.6) 100%)" }} />

      <p className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white/85 backdrop-blur" aria-live="polite">
        {side === "front" ? "Ön yüz" : oneSided ? "Arka yüz · baskısız" : "Arka yüz"}
      </p>
      <p className="pointer-events-none absolute bottom-3 left-3 hidden max-w-[45%] text-[11px] leading-snug text-white/60 lg:block">
        Kartı sürükleyerek döndürün, çevirmek için üzerine tıklayın.
      </p>
      <button
        type="button"
        onClick={flip}
        aria-label={side === "front" ? "Kartı çevir, arka yüzü göster" : "Kartı çevir, ön yüzü göster"}
        className="absolute bottom-3 right-3 inline-flex h-10 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 text-sm font-bold text-white backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" /> Çevir
      </button>
    </div>
  );
}
