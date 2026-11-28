'use client';
import { useEffect, useState } from 'react';

export default function ThemeToggle() {
  const [t, setT] = useState('system');
  useEffect(() => { const s = localStorage.getItem('sx-theme'); if (s) { setT(s); document.documentElement.dataset.theme = s; } }, []);
  const next = () => {
    const n = t === 'system' ? 'dark' : t === 'dark' ? 'light' : 'system';
    setT(n); localStorage.setItem('sx-theme', n);
    if (n === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = n;
  };
  return <button className="btn ghost small" onClick={next} aria-label={`Theme: ${t}. Click to change`}>Theme: {t}</button>;
}
