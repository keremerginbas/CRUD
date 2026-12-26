import React, { useEffect, useLayoutEffect, useState } from 'react';
import { api } from './api';
import soa from './soa-logo.png';
import xre from './xre-mark.png';
import xreIcon from './xre-icon.png';

// Logosu olmayan marka adıyla yazılır.
export const BRANDS = { SOA: { name: 'SOA Holding', logo: soa, w: 574, h: 197 }, XRE: { name: 'XRE', logo: xre, w: 400, h: 175, icon: xreIcon, color: '#0a2a5d' } };

export function Brand({ brand, className }) {
  const b = BRANDS[brand] || { name: brand };
  return b.logo ? <img className={className} src={b.logo} width={b.w} height={b.h} alt={b.name} /> : <span className={`${className} wordmark`}>{b.name}</span>;
}

/** Panelin hangi firmaya ait olduğunu alır; sekme adını ve simgesini ona göre ayarlar. */
export function useBrand() {
  const [brand, set] = useState(null);
  useEffect(() => { api('GET', '/brand').then((r) => set(r.brand), () => set('SOA')); }, []);
  useLayoutEffect(() => {
    if (!brand || brand === 'SOA') return;
    const b = BRANDS[brand] || { name: brand };
    document.title = `${b.name} SMS Paneli`;
    document.documentElement.dataset.brand = brand; // renk teması buradan seçilir (xre.css)
    if (b.color) document.querySelector('meta[name=theme-color]')?.setAttribute('content', b.color);
    if (!b.icon) return;
    document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"]').forEach((l) => l.remove());
    ['icon', 'apple-touch-icon'].forEach((rel) => document.head.appendChild(Object.assign(document.createElement('link'), { rel, href: b.icon })));
  }, [brand]);
  return brand;
}
