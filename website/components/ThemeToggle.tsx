'use client';
import { useEffect, useState } from 'react';

const OPTIONS = [['system', 'System'], ['dark', 'Dark'], ['light', 'Light']] as const;
type Theme = (typeof OPTIONS)[number][0];

// Lives in the side panel. The panel stays mounted while closed, so the saved theme is still applied on every page load.
export default function ThemeToggle() {
  const [t, setT] = useState<Theme>('system');
  useEffect(() => {
    try {
      const s = localStorage.getItem('sx-theme');
      if (s === 'dark' || s === 'light') { setT(s); document.documentElement.dataset.theme = s; }
    } catch {}
  }, []);
  const pick = (n: Theme) => {
    setT(n);
    try { localStorage.setItem('sx-theme', n); } catch {}
    if (n === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = n;
  };
  return (
    <div className="sx-seg" role="group" aria-label="Theme">
      {OPTIONS.map(([v, label]) => <button key={v} type="button" aria-pressed={t === v} onClick={() => pick(v)}>{label}</button>)}
    </div>
  );
}
