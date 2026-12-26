import React, { useEffect, useState } from 'react';
import { api } from './api';
import soa from './soa-logo.png';

// Logosu olmayan marka adıyla yazılır.
export const BRANDS = { SOA: { name: 'SOA Holding', logo: soa, w: 574, h: 197 }, XRE: { name: 'XRE' } };

export function Brand({ brand, className }) {
  const b = BRANDS[brand] || { name: brand };
  return b.logo ? <img className={className} src={b.logo} width={b.w} height={b.h} alt={b.name} /> : <span className={`${className} wordmark`}>{b.name}</span>;
}

/** Panelin hangi firmaya ait olduğunu alır; sekme adını ve simgesini ona göre ayarlar. */
export function useBrand() {
  const [brand, set] = useState(null);
  useEffect(() => { api('GET', '/brand').then((r) => set(r.brand), () => set('SOA')); }, []);
  useEffect(() => {
    if (!brand || brand === 'SOA') return;
    document.title = `${BRANDS[brand]?.name || brand} SMS Paneli`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0c1626"/><text x="32" y="46" text-anchor="middle" font-family="Arial,sans-serif" font-size="42" font-weight="700" fill="#fff">${brand[0]}</text></svg>`;
    document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"]').forEach((l) => l.remove());
    document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon', type: 'image/svg+xml', href: `data:image/svg+xml,${encodeURIComponent(svg)}` }));
  }, [brand]);
  return brand;
}
