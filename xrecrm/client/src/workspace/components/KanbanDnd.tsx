// Kanban sürükle-bırak: fare, dokunmatik ekran (telefon/tablet) ve klavye ile çalışır.
// Tarayıcının yerleşik sürüklemesi dokunmayla çalışmadığı için @dnd-kit kullanılır.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from "@dnd-kit/core";

const INTERACTIVE = "button, a, input, select, textarea, label, [contenteditable]";
/** Düğme, seçim kutusu veya açılır listeden başlayan hareket sürükleme sayılmaz. */
// Müşteri adı bir düğmedir ama kartın büyük kısmını kapladığı için oradan da sürüklenebilir;
// kısa tıklama yine kartı açar (sürükleme ancak fare birkaç piksel oynayınca başlar).
const DRAGGABLE_CONTROL = ".b24-deal-title, .crm-contact-name";
const fromControl = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (el?.closest?.(DRAGGABLE_CONTROL)) return false;
  return Boolean(el?.closest?.(INTERACTIVE));
};

class CardPointerSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: ({ nativeEvent }: { nativeEvent: PointerEvent }) => nativeEvent.isPrimary && nativeEvent.button === 0 && nativeEvent.pointerType !== "touch" && !fromControl(nativeEvent.target),
    },
  ];
}
class CardTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: ({ nativeEvent }: { nativeEvent: TouchEvent }) => nativeEvent.touches.length === 1 && !fromControl(nativeEvent.target),
    },
  ];
}

const CARD = "card:";
const BAR = "bar:";
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const calm = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Kart yerine inerken eğikliği de yumuşakça düzelir.
const landing: DropAnimation = {
  duration: 220,
  easing: EASE,
  sideEffects: (args) => {
    args.dragOverlay.node.classList.add("is-landing");
    return defaultDropAnimationSideEffects({ styles: { active: { opacity: "0" } } })(args);
  },
};

// Öncelik: alttaki yüzen çubuk, sonra imlecin altındaki kart (önüne yerleşir), sonra sütun.
// Kısa sütunun altındaki boşluk da o sütuna sayılır. Panonun dışında bırakmak taşımayı iptal eder.
const collision: CollisionDetection = (args) => {
  const point = args.pointerCoordinates;
  const isBar = (id: unknown) => String(id).startsWith(BAR);
  // Klavye ile taşırken imleç yoktur: en yakın hedef seçilir.
  if (!point) return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => !isBar(c.id)) });
  const hits = pointerWithin(args);
  const bar = hits.filter((h) => isBar(h.id));
  if (bar.length) return bar;
  const cards = hits.filter((h) => String(h.id).startsWith(CARD));
  if (cards.length) return cards;
  if (hits.length) return hits;
  const column = args.droppableContainers.find((c) => {
    const rect = args.droppableRects.get(c.id);
    return !isBar(c.id) && !String(c.id).startsWith(CARD) && rect && point.x >= rect.left - 8 && point.x <= rect.right + 8 && point.y >= rect.top;
  });
  return column ? [{ id: column.id }] : [];
};

/** Kartın şu an bırakılırsa gideceği yer: sütun ve (elle sıralamada) önüne yerleşeceği kart. */
interface DropPlace {
  stage: string;
  beforeId: string | null;
}
const PlaceContext = createContext<DropPlace | null>(null);

export interface DropTarget {
  id: string;
  label: string;
  color: string;
}

export function KanbanBoard({
  children,
  activeId,
  activeStage,
  manual,
  barTargets = [],
  onStart,
  onMove,
  onCancel,
  className,
}: {
  children: ReactNode;
  activeId: string | null;
  /** Sürüklenen kartın bulunduğu aşama. */
  activeStage?: string;
  /** Elle sıralama: kart bırakıldığı yere yerleşir. Diğer sıralamalarda yerini sıralama belirler. */
  manual: boolean;
  /** Sürüklerken altta yüzen çubukta çıkan aşamalar (satış tamamlandı, kaybedildi). */
  barTargets?: DropTarget[];
  onStart: (id: string) => void;
  /** beforeId: önüne bırakılan kart; null ise sütunun sonu. */
  onMove: (id: string, stage: string, beforeId: string | null) => void;
  onCancel: () => void;
  className: string;
}) {
  const sensors = useSensors(
    // Fare: 6 piksel oynayınca sürükleme başlar; tıklama ve çift tıklama bozulmaz.
    useSensor(CardPointerSensor, { activationConstraint: { distance: 6 } }),
    // Dokunma: kısa basılı tutunca başlar; sayfa kaydırma engellenmez.
    useSensor(CardTouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  // Yatay kaydırma okları: tahta sağa/sola taşıyorsa kenarda ok görünür. Tıklayınca bir ekran kayar,
  // basılı tutunca ya da kart sürüklerken üzerine gelince sürekli kayar.
  const boardRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const holdTimer = useRef<number | null>(null);
  const updateEdges = () => {
    const el = boardRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const next = { left: el.scrollLeft > 8, right: el.scrollLeft < max - 8 };
    setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
  };
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateEdges, { passive: true });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateEdges) : null;
    observer?.observe(el);
    window.addEventListener("resize", updateEdges);
    return () => {
      el.removeEventListener("scroll", updateEdges);
      observer?.disconnect();
      window.removeEventListener("resize", updateEdges);
    };
  }, []);
  // Sütun sayısı değişince (huni değişimi, süzme) okların gerekip gerekmediği yeniden ölçülür.
  useEffect(updateEdges);
  const release = () => {
    if (holdTimer.current !== null) window.clearInterval(holdTimer.current);
    holdTimer.current = null;
  };
  useEffect(() => release, []);
  const step = (side: "left" | "right") => {
    const el = boardRef.current;
    if (!el) return;
    el.scrollBy({ left: (side === "right" ? 1 : -1) * Math.max(280, el.clientWidth * 0.7), behavior: "smooth" });
  };
  const hold = (side: "left" | "right", speed = 22) => {
    release();
    holdTimer.current = window.setInterval(() => boardRef.current?.scrollBy({ left: side === "right" ? speed : -speed }), 16);
  };
  // Taşınan kartın görüntüsü: kartın kendisinin birebir kopyası.
  const [ghost, setGhost] = useState<{ html: string; stage: string } | null>(null);
  const [place, setPlace] = useState<DropPlace | null>(null);
  // Kart yüzen çubuğun üzerindeyken sayfa altta kaymaz.
  const [onBar, setOnBar] = useState(false);
  // Kart bırakılınca yer değiştiren diğer kartlar sıçramaz, eski yerinden yenisine kayar.
  const before = useRef<Map<string, DOMRect> | null>(null);
  const cardNodes = () => [...(boardRef.current?.querySelectorAll<HTMLElement>("[data-kanban-card]") || [])];
  const remember = () => {
    before.current = calm() ? null : new Map(cardNodes().map((el) => [el.dataset.kanbanCard!, el.getBoundingClientRect()]));
  };
  useLayoutEffect(() => {
    const old = before.current;
    if (!old || activeId) return;
    before.current = null;
    for (const el of cardNodes()) {
      const from = old.get(el.dataset.kanbanCard!);
      if (!from || el.dataset.kanbanCard === lastActive.current || typeof el.animate !== "function") continue;
      const to = el.getBoundingClientRect();
      const x = from.left - to.left;
      const y = from.top - to.top;
      if (Math.abs(x) + Math.abs(y) > 1) el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 240, easing: EASE });
    }
  });
  const lastActive = useRef("");
  const start = (event: DragStartEvent) => {
    const id = String(event.active.id);
    lastActive.current = id;
    setOnBar(false);
    const el = cardNodes().find((node) => node.dataset.kanbanCard === id);
    if (el) {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.removeAttribute("tabindex");
      copy.classList.remove("is-dragging");
      setGhost({ html: copy.outerHTML, stage: getComputedStyle(el).getPropertyValue("--stage") });
      boardRef.current?.style.setProperty("--kanban-gap", `${el.offsetHeight}px`);
    }
    onStart(id);
  };
  const over = (event: DragOverEvent) => {
    const id = String(event.active.id);
    const target = event.over ? String(event.over.id) : "";
    setOnBar(target.startsWith(BAR));
    if (!target || target.startsWith(BAR) || target === CARD + id) return setPlace(null);
    const onCard = target.startsWith(CARD);
    const stage = onCard ? String(event.over?.data.current?.stage || "") : target;
    setPlace({ stage, beforeId: onCard && manual ? target.slice(CARD.length) : null });
  };
  const cancel = () => {
    remember();
    setPlace(null);
    onCancel();
  };
  const end = (event: DragEndEvent) => {
    const id = String(event.active.id);
    const over = event.over ? String(event.over.id) : "";
    if (!over || over === CARD + id) return cancel();
    remember();
    setPlace(null);
    if (over.startsWith(BAR)) onMove(id, over.slice(BAR.length), null);
    else if (over.startsWith(CARD)) onMove(id, String(event.over?.data.current?.stage || ""), over.slice(CARD.length));
    else onMove(id, over, null);
  };
  return (
    <DndContext sensors={sensors} collisionDetection={collision} onDragStart={start} onDragOver={over} onDragEnd={end} onDragCancel={cancel} autoScroll={onBar ? false : { threshold: { x: 0.12, y: 0.12 } }}>
      <div className="kanban-scroll-wrap">
        <div className={`${className} ${activeId ? "is-sorting" : ""}`} ref={boardRef}>
          <PlaceContext.Provider value={place && (manual || place.stage !== activeStage) ? place : null}>{children}</PlaceContext.Provider>
        </div>
        {edges.left && <EdgeScroller side="left" dragging={Boolean(activeId)} onStep={step} onHold={hold} onRelease={release} />}
        {edges.right && <EdgeScroller side="right" dragging={Boolean(activeId)} onStep={step} onHold={hold} onRelease={release} />}
      </div>
      <DragOverlay dropAnimation={calm() ? null : landing}>
        {activeId && ghost ? (
          // İçerik, ekrandaki kartın kendi işaretlemesidir; dışarıdan metin eklenmez.
          <div className="b24-kanban kanban-ghost" aria-hidden="true" style={{ ["--stage" as string]: ghost.stage } as CSSProperties} dangerouslySetInnerHTML={{ __html: ghost.html }} />
        ) : null}
      </DragOverlay>
      {activeId && createPortal(<DropBar targets={barTargets.filter((t) => t.id !== activeStage)} />, document.body)}
    </DndContext>
  );
}

/** Kart sürüklenirken ekranın altında yüzen kısayol: uzaktaki kapanış sütunlarına kaydırmadan bırakılır. */
function DropBar({ targets }: { targets: DropTarget[] }) {
  if (!targets.length) return null;
  return (
    <div className="kanban-dropbar" aria-hidden="true">
      {targets.map((t) => (
        <DropBarItem key={t.id} {...t} />
      ))}
    </div>
  );
}
function DropBarItem({ id, label, color }: DropTarget) {
  const { setNodeRef, isOver } = useDroppable({ id: BAR + id });
  return (
    <div ref={setNodeRef} className={`kanban-dropbar-item ${isOver ? "is-over" : ""}`} style={{ ["--stage" as string]: color } as CSSProperties}>
      <span>{label}</span>
    </div>
  );
}

/** Sütunda açılan yer: elle sıralamada sütunun sonunda, diğer sıralamalarda başında. */
export function KanbanSlot({ stage }: { stage: string }) {
  const place = useContext(PlaceContext);
  return <div className={`kanban-slot ${place?.stage === stage && !place.beforeId ? "is-open" : ""}`} aria-hidden="true" />;
}

function EdgeScroller({ side, dragging, onStep, onHold, onRelease }: { side: "left" | "right"; dragging: boolean; onStep: (side: "left" | "right") => void; onHold: (side: "left" | "right", speed?: number) => void; onRelease: () => void }) {
  const longPress = useRef(false);
  const over = useRef(false);
  const pressTimer = useRef<number | null>(null);
  const hoverTimer = useRef<number | null>(null);
  const stopTimers = () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    pressTimer.current = hoverTimer.current = null;
  };
  // Ok kaybolurken (kaydıracak yer kalmadı) zamanlayıcılar ve kaydırma durur.
  useEffect(
    () => () => {
      stopTimers();
      onRelease();
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <div
      className={`kanban-edge kanban-edge-${side} ${dragging ? "is-dragging" : ""}`}
      // Kart sürüklenirken kenar şeridinin üzerine gelmek tahtayı o yöne kaydırır.
      onMouseEnter={() => dragging && onHold(side)}
      onMouseLeave={() => dragging && onRelease()}
    >
      <button
        type="button"
        aria-label={side === "right" ? "Sağa kaydır" : "Sola kaydır"}
        title={side === "right" ? "Sağdaki aşamaları göster" : "Soldaki aşamaları göster"}
        // Fare okun üzerine gelince (tıklamadan) tahta o yöne akıcı biçimde kayar; çekilince durur.
        onMouseEnter={() => {
          over.current = true;
          if (dragging) return;
          hoverTimer.current = window.setTimeout(() => over.current && onHold(side, 11), 140);
        }}
        onMouseLeave={() => {
          over.current = false;
          stopTimers();
          onRelease();
        }}
        // Basılı tutmak daha hızlı kaydırır; kısa tıklama bir ekran atlar.
        onPointerDown={() => {
          longPress.current = false;
          pressTimer.current = window.setTimeout(() => {
            longPress.current = true;
            onHold(side, 26);
          }, 260);
        }}
        onPointerUp={() => {
          if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
          pressTimer.current = null;
          // Fare hâlâ okun üzerindeyse yavaş kaydırma sürer.
          if (longPress.current) (over.current && !dragging ? onHold(side, 11) : onRelease());
        }}
        onClick={() => {
          if (!longPress.current) onStep(side);
          longPress.current = false;
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d={side === "right" ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
        </svg>
      </button>
    </div>
  );
}

export function KanbanColumn({ id, className, style, disabled = false, children }: { id: string; className: string; style?: CSSProperties; /** Bu sütuna kart bırakılamaz. */ disabled?: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled });
  const place = useContext(PlaceContext);
  return (
    <section ref={setNodeRef} className={`${className} ${isOver || place?.stage === id ? "drag-over" : ""}`} style={style}>
      {children}
    </section>
  );
}

export function KanbanCard({ id, stage, className, dropDisabled = false, children, ...rest }: { id: string; stage: string; className: string; dropDisabled?: boolean; children: ReactNode } & Omit<HTMLAttributes<HTMLElement>, "id">) {
  const { setNodeRef: dragRef, attributes, listeners, isDragging } = useDraggable({ id });
  // Kart aynı zamanda bırakma hedefidir: üzerine bırakılan kart bu kartın önüne yerleşir.
  const { setNodeRef: dropRef } = useDroppable({ id: CARD + id, data: { stage }, disabled: dropDisabled });
  const place = useContext(PlaceContext);
  const ref = (node: HTMLElement | null) => {
    dragRef(node);
    dropRef(node);
  };
  const showGap = place?.beforeId === id;
  return (
    <article ref={ref} data-kanban-card={id} className={`${className} ${isDragging ? "is-dragging" : ""} ${showGap ? "drop-before" : ""}`} {...rest} {...attributes} {...listeners} role={undefined} tabIndex={0} aria-roledescription="sürüklenebilir müşteri kartı">
      {children}
    </article>
  );
}
