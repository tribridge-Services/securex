'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

const KEY = 'sx-cookie-ack';

/**
 * Small, dismissible notice about cookies and browser storage. It is deliberately non-blocking: no backdrop,
 * no focus trap, it never takes focus, and while it is showing the page gets matching bottom padding
 * (--sx-cookie-h) so the end of every page stays reachable. Everything SECUREX stores is essential
 * (sign-in session, device ID cookie, theme), so this is an acknowledgement, not an accept/reject gate.
 * If non-essential storage (analytics etc.) is ever added, gate it on a real choice stored here.
 * The side panel can show it again by dispatching a `sx:cookie-notice` event on window.
 */
export default function CookieNotice() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked: show it, remember for this visit only */ }
    if (!seen) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener('sx:cookie-notice', reopen);
    return () => window.removeEventListener('sx:cookie-notice', reopen);
  }, []);

  // Reserve room under the page equal to the notice's height while it is visible.
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const set = () => document.documentElement.style.setProperty('--sx-cookie-h', `${el.offsetHeight + 24}px`);
    set();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(el);
    window.addEventListener('resize', set);
    return () => { ro?.disconnect(); window.removeEventListener('resize', set); document.documentElement.style.removeProperty('--sx-cookie-h'); };
  }, [open]);

  const dismiss = () => {
    setOpen(false);
    try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked */ }
  };

  if (!open) return null;
  return (
    <section ref={ref} className="sx-cookie" aria-label="Cookies and browser storage">
      <button type="button" className="sx-cookie-x" aria-label="Dismiss cookie notice" onClick={dismiss}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <p><strong>Cookies &amp; storage.</strong> SECUREX stores only what it needs to work: your sign-in, a device-ID cookie that locks a shared file to the first device that opens it, and your theme. No ads, no tracking.</p>
      <div className="row">
        <Link href="/privacy" onClick={dismiss}>Privacy Policy</Link>
        <button type="button" className="btn small" onClick={dismiss}>Got it</button>
      </div>
    </section>
  );
}
