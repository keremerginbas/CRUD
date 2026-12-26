import React, { useEffect, useRef, useState } from 'react';
import { startFibres } from './fibres';
import logo from './xre-logo.png';
import './xre-login.css';

const TITLE = 'SMS Paneli', GLYPHS = 'ABCDEFGHJKLMNPRSTUVYZabcdefghkmnprstuvyz';

/** Başlık soldan sağa harf harf çözülür (harf başına 28 ms). */
function Scramble({ text }) {
  const [n, set] = useState(() => (window.matchMedia('(prefers-reduced-motion:reduce)').matches ? text.length : 0));
  useEffect(() => {
    if (n >= text.length) return undefined;
    const t = setTimeout(() => set(n + 1), n ? 40 : 160);
    return () => clearTimeout(t);
  }, [n, text]);
  const rest = [...text.slice(n)].map((c, i) => (c === ' ' ? c : GLYPHS[(i * 7 + n * 13) % GLYPHS.length])).join('');
  return <h1><span className="xl-hide">{text}</span><span aria-hidden="true">{text.slice(0, n)}<span className="xl-sc">{rest}</span></span></h1>;
}

export default function XreLogin({ children }) {
  const canvas = useRef(null);
  useEffect(() => startFibres(canvas.current), []);
  return (
    <div className="xl-track">
      <div className="xl">
        <canvas ref={canvas} className="xl-art" aria-hidden="true" />
        <img className="xl-logo" src={logo} width="560" height="428" alt="X Real Estate Türkiye" />
        <div className="xl-main">
          <Scramble text={TITLE} />
          <p className="xl-sub">Müşterilerinize tek yerden SMS gönderin, gönderimlerinizi takip edin.</p>
          {children}
        </div>
      </div>
    </div>
  );
}
