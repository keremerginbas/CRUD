import { IconPhoto } from '@tabler/icons-react';
import { useEffect, useState, type CSSProperties } from 'react';

// Pazar ilanının kapak görseli (yalnızca ofis içi). Görsel yoksa ya da adresin süresi dolduysa sade bir yer tutucu görünür.
const SIZES = {
  // Liste kartı: masaüstünde 88×66, telefonda küçülür
  card: { width: 'clamp(60px, 17vw, 88px)', aspectRatio: '4 / 3', borderRadius: 10 },
  // Benzer ilan ve fiyat belirleme satırları
  tiny: { width: 44, aspectRatio: '4 / 3', borderRadius: 8 },
  // Ayrıntı çekmecesinin üstü
  large: { width: '100%', aspectRatio: '4 / 3', maxHeight: 280, borderRadius: 16 },
} satisfies Record<string, CSSProperties>;

export function Thumb({ url, size = 'card' }: { url: string | null | undefined; size?: keyof typeof SIZES }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [url]);
  const show = !!url && !failed;
  return (
    <div aria-hidden={!show || undefined} style={{
      ...SIZES[size], flex: 'none', overflow: 'hidden', display: 'grid', placeItems: 'center',
      background: 'var(--mantine-color-dark-6)', border: '1px solid var(--xre-line)', color: 'var(--mantine-color-dark-3)',
    }}>
      {show
        ? <img src={url} alt="İlan görseli" loading="lazy" decoding="async" onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        : <IconPhoto size={size === 'tiny' ? 16 : size === 'large' ? 32 : 22} stroke={1.5} />}
    </div>
  );
}
