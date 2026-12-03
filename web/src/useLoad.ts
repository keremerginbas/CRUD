import { useCallback, useEffect, useRef, useState } from 'react';

// Bir API çağrısını yükler; reload ile yeniler
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(loader, deps);

  // Yalnızca en son başlatılan istek ekrana yazar (yavaş gelen eski cevap yeniyi ezmesin)
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const result = await load();
      if (mine !== seq.current) return;
      setData(result);
      setError(null);
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [load]);

  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}
