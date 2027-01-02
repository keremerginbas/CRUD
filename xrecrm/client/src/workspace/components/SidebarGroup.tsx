// Sol menü grupları: başlığa basınca açılıp kapanır, tercih bu tarayıcıda saklanır.
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

const KEY = "xre-sidebar-groups-v1";
const read = (defaults: readonly string[]) => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || "null");
    if (Array.isArray(saved)) return new Set(saved.filter((x): x is string => typeof x === "string"));
  } catch {
    /* depolama kapalı */
  }
  return new Set(defaults);
};

/** active: açık sayfanın grubu; o sayfaya gidilince grup kendiliğinden açılır. */
export function useSidebarGroups(defaults: readonly string[], active: string | undefined) {
  const [open, setOpen] = useState(() => read(defaults));
  useEffect(() => {
    if (active) setOpen((current) => (current.has(active) ? current : new Set(current).add(active)));
  }, [active]);
  const toggle = (id: string) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify([...next]));
    } catch {
      /* depolama kapalı */
    }
  };
  return { open, toggle };
}

export function SidebarGroup({ id, label, open, active, count, onToggle, children }: { id: string; label: string; open: boolean; /** Açık sayfa bu grupta. */ active: boolean; /** Grup kapalıyken başlıkta görünen bekleyen sayısı. */ count: number; onToggle: () => void; children: ReactNode }) {
  return (
    <div className={`nav-group ${open ? "" : "is-closed"}`}>
      <button type="button" className={`nav-label ${!open && active ? "has-active" : ""}`} aria-expanded={open} aria-controls={`nav-group-${id}`} onClick={onToggle}>
        <span>{label}</span>
        {!open && count > 0 && (
          <b className="nav-count" aria-label={`${count} bekleyen`}>
            {count}
          </b>
        )}
        <ChevronDown size={15} aria-hidden />
      </button>
      <div className="nav-group-items" id={`nav-group-${id}`}>
        <div>{children}</div>
      </div>
    </div>
  );
}
