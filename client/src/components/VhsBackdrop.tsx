import { useEffect, useState } from "react";

/**
 * Ana sayfa karşılama alanının arkasındaki VHS / 8-bit katmanı: tarama çizgileri,
 * hafif parazit, aşağı kayan bant ve köşelerde kaset göstergeleri.
 * Tamamen dekoratiftir: tıklamaları engellemez, ekran okuyuculara okunmaz,
 * yalnızca koyu temada görünür ve "hareketi azalt" tercihinde hareketsizdir.
 */
export default function VhsBackdrop() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const pad = (value: number) => String(value).padStart(2, "0");
  const timecode = `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;

  return (
    <div className="vhs-layer" aria-hidden="true">
      <div className="vhs-noise" />
      <div className="vhs-scanlines" />
      <div className="vhs-band" />
      <span className="vhs-osd vhs-osd-play">
        PLAY <span className="vhs-blink">▶</span>
      </span>
      <span className="vhs-osd vhs-osd-time">SP {timecode}</span>
      <span className="vhs-osd vhs-osd-label">BRANDAN · ÖZEL ÖLÇÜ</span>
    </div>
  );
}
