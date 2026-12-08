/* Tasarım editörünün küçük form parçaları: etiketi girdiye bağlı, klavyeyle kullanılabilir alanlar. */
import { useEffect, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeHexColor } from "@/lib/designState";

const focusRing =
  "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export const designerFocusRing = focusRing;

type RangeFieldProps = {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Sağ üstte gösterilen değer metni. */
  display: ReactNode;
  /** Kaydırıcının yanında elle sayı girişi de gösterir. */
  numberInput?: boolean;
  unit?: string;
};

export function RangeField({ id, label, value, min, max, step, onChange, display, numberInput, unit }: RangeFieldProps) {
  const [draft, setDraft] = useState(String(value).replace(".", ","));

  useEffect(() => {
    setDraft(String(value).replace(".", ","));
  }, [value]);

  const commitDraft = () => {
    const parsed = Number(draft.trim().replace(",", "."));
    if (Number.isFinite(parsed)) onChange(Math.min(max, Math.max(min, parsed)));
    else setDraft(String(value).replace(".", ","));
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          {label}
        </Label>
        <output htmlFor={id} className="text-sm font-bold tabular-nums text-primary">
          {display}
        </output>
      </div>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className={`h-6 min-w-0 flex-1 cursor-pointer rounded-full accent-primary ${focusRing}`}
        />
        {numberInput ? (
          <div className="flex shrink-0 items-center gap-1">
            <Input
              type="text"
              inputMode="decimal"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commitDraft}
              onKeyDown={(event) => {
                if (event.key === "Enter") commitDraft();
              }}
              aria-label={`${label}, sayı olarak`}
              className="h-9 w-16 border-border bg-background px-2 text-center text-sm tabular-nums"
            />
            {unit ? <span className="text-xs text-muted-foreground">{unit}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

type HexColorFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/** Renk seçici + hex kutusu. Yazarken taslak tutulur; yalnızca geçerli #rrggbb değeri tasarıma işlenir. */
export function HexColorField({ id, label, value, onChange }: HexColorFieldProps) {
  const [draft, setDraft] = useState(value);
  const invalid = normalizeHexColor(draft) === null;

  useEffect(() => {
    setDraft(value);
  }, [value]);

  return (
    <div>
      <Label htmlFor={id} className="mb-2 block text-xs text-muted-foreground">
        {label}
      </Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`h-9 w-11 shrink-0 cursor-pointer rounded-md border border-border bg-transparent ${focusRing}`}
          aria-label={`${label} seçici`}
        />
        <Input
          id={id}
          value={draft}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            const normalized = normalizeHexColor(next);
            if (normalized) onChange(normalized);
          }}
          onBlur={() => setDraft(value)}
          maxLength={7}
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-hint` : undefined}
          className="border-border bg-background font-mono text-sm"
        />
      </div>
      {invalid ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-destructive">
          Renk kodu #rrggbb biçiminde olmalı (ör. #f97316).
        </p>
      ) : null}
    </div>
  );
}
