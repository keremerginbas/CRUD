/*
 * Şablon şeridi: sekiz şablonun tamamı müşterinin kendi bilgileri ve renkleriyle canlı çizilir;
 * böylece her düzende kendi kartını görür. "Karıştır" rastgele bir şablon, renk ve yazı tipi dener.
 */
import { useEffect, useRef } from "react";
import { Shuffle } from "lucide-react";
import { CARD_TEMPLATES, type CardDesign, type CardTemplateId } from "@shared/cards";
import { cardSizeMm, renderCardFace, type CardImages } from "./renderCard";

type Props = {
  design: CardDesign;
  images: CardImages;
  /** Web yazı tipi yüklendiğinde artar; küçük ön izlemeler yeniden çizilir. */
  fontVersion: number;
  onSelect: (templateId: CardTemplateId) => void;
  onShuffle: () => void;
};

const THUMB_HEIGHT = 76;

function Thumb({ design, images, fontVersion, templateId }: Pick<Props, "design" | "images" | "fontVersion"> & { templateId: CardTemplateId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = cardSizeMm(design);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ratio = Math.min(2.5, window.devicePixelRatio || 1);
    const rendered = renderCardFace({ ...design, templateId }, "front", images, { pixelsPerMm: (THUMB_HEIGHT / h) * ratio, bleed: false });
    canvas.width = rendered.width;
    canvas.height = rendered.height;
    canvas.getContext("2d")?.drawImage(rendered, 0, 0);
  }, [design, images, fontVersion, templateId, h]);
  return <canvas ref={ref} aria-hidden="true" className="block rounded-[3px] shadow-md shadow-black/30" style={{ height: THUMB_HEIGHT, width: (THUMB_HEIGHT * w) / h }} />;
}

export default function TemplateStrip({ design, images, fontVersion, onSelect, onShuffle }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const currentIndex = CARD_TEMPLATES.findIndex((template) => template.id === design.templateId);

  // Seçili şablon şeridin görünen kısmında kalsın (sayfayı kaydırmadan).
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!list || !item) return;
    const left = item.offsetLeft - 12;
    const right = item.offsetLeft + item.offsetWidth + 12;
    if (left < list.scrollLeft) list.scrollTo({ left, behavior: "smooth" });
    else if (right > list.scrollLeft + list.clientWidth) list.scrollTo({ left: right - list.clientWidth, behavior: "smooth" });
  }, [design.templateId, design.orientation]);

  const move = (step: number) => {
    const next = CARD_TEMPLATES[(currentIndex + step + CARD_TEMPLATES.length) % CARD_TEMPLATES.length];
    onSelect(next.id);
    window.requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-template="${next.id}"]`)?.focus());
  };

  return (
    <div className="flex items-stretch gap-2 border-t border-border bg-card px-2 py-2 sm:px-3">
      <button
        type="button"
        onClick={onShuffle}
        title="Rastgele şablon, renk ve yazı tipi dene"
        className="flex w-[68px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl bg-primary px-1 text-xs font-bold text-primary-foreground shadow-lg shadow-primary/25 transition-transform hover:-translate-y-0.5 active:translate-y-0 active:scale-95 sm:w-20"
      >
        <Shuffle className="h-5 w-5" aria-hidden="true" />
        Karıştır
      </button>
      <div
        ref={listRef}
        role="radiogroup"
        aria-label="Kart şablonu"
        className="custom-scrollbar relative flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto pb-1"
        onKeyDown={(event) => {
          if (event.key === "ArrowRight" || event.key === "ArrowDown") {
            event.preventDefault();
            move(1);
          } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
            event.preventDefault();
            move(-1);
          }
        }}
      >
        {CARD_TEMPLATES.map((template) => {
          const active = template.id === design.templateId;
          return (
            <button
              key={template.id}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              data-template={template.id}
              title={template.description}
              onClick={() => onSelect(template.id)}
              className={`group flex shrink-0 snap-start flex-col items-center gap-1 rounded-xl border-2 p-1.5 transition-colors ${
                active ? "border-primary bg-primary/10" : "border-transparent bg-muted/60 hover:border-border"
              }`}
            >
              <Thumb design={design} images={images} fontVersion={fontVersion} templateId={template.id} />
              <span className={`text-[11px] font-bold leading-none ${active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"}`}>{template.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
