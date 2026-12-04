'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';
import { supabase } from '@/lib/supabase';

const LINKS = [
  ['/guide', 'Guide'],
  ['/features', 'Features'],
  ['/how-it-works', 'How it works'],
  ['/security', 'Security'],
  ['/about', 'About'],
  ['/protect', 'Send a file'],
  ['/contact', 'Contact'],
] as const;

const LEGAL = [
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms of Service'],
] as const;

/**
 * Slim one-row header + dismissible side panel.
 * The nav links, legal links, account actions and the theme setting live in the panel, so nothing in the
 * header can wrap over page content. While the panel is closed it is visibility:hidden, so it takes no
 * clicks, no focus and no space. The panel is a sibling of <header> (not a child) because the header's
 * backdrop-filter would otherwise become the containing block of a fixed child.
 */
export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  // Any navigation (links, back/forward) dismisses the panel.
  useEffect(() => { setOpen(false); }, [pathname]);

  // Track the dashboard session so the panel can offer Dashboard + Sign out (or Sign in).
  useEffect(() => {
    let live = true;
    supabase.auth.getSession().then(({ data }) => { if (live) setSignedIn(!!data.session); }).catch(() => {});
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { if (live) setSignedIn(!!s); });
    return () => { live = false; data.subscription.unsubscribe(); };
  }, []);

  const signOut = async () => {
    if (leaving) return;
    setLeaving(true);
    try { await supabase.auth.signOut(); } catch { /* fall through: still leave the page */ }
    setLeaving(false); setOpen(false); router.replace('/');
  };

  // The cookie notice is its own component; this just asks it to show again.
  const showCookieNotice = () => { setOpen(false); window.dispatchEvent(new Event('sx:cookie-notice')); };

  // While open: Esc closes, Tab stays inside the panel, page scroll is locked, focus returns to the trigger on close.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    const opener = trigger.current;
    document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); return; }
      if (e.key !== 'Tab' || !panel.current) return;
      const f = panel.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (!panel.current.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus();
    };
  }, [open]);

  return (
    <>
      <header className="top"><div className="wrap">
        <Link href="/" className="brand"><Logo size={30} />SECUREX</Link>
        <button ref={trigger} type="button" className="sx-icon-btn" aria-label="Open menu" aria-expanded={open} aria-controls="sx-panel" onClick={() => setOpen(true)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
      </div></header>

      <div className={`sx-scrim${open ? ' open' : ''}`} onClick={close} aria-hidden="true" />
      <div id="sx-panel" ref={panel} className={`sx-panel${open ? ' open' : ''}`} role="dialog" aria-modal="true" aria-label="Menu">
        <div className="sx-panel-head">
          <span className="sx-panel-title">Menu</span>
          <button ref={closeBtn} type="button" className="sx-icon-btn" aria-label="Close menu" onClick={close}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <div className="sx-body">
          <nav aria-label="Main" className="sx-nav">
            {LINKS.map(([href, label]) => (
              <Link key={href} href={href} onClick={close} aria-current={pathname === href ? 'page' : undefined}>{label}</Link>
            ))}
          </nav>
          <nav aria-label="Legal" className="sx-nav minor">
            <p className="sx-group">Legal</p>
            {LEGAL.map(([href, label]) => (
              <Link key={href} href={href} onClick={close} aria-current={pathname === href ? 'page' : undefined}>{label}</Link>
            ))}
            <button type="button" className="sx-nav-btn" onClick={showCookieNotice}>Cookies &amp; storage</button>
          </nav>
        </div>

        <div className="sx-panel-foot">
          {signedIn ? (
            <>
              <div className="sx-acct">
                <Link href="/dashboard" className="btn" onClick={close}>Dashboard</Link>
                <Link href="/received" className="btn" onClick={close}>Received files</Link>
                <Link href="/trace" className="btn ghost" style={{ gridColumn: '1 / -1' }} onClick={close}>Trace a leak</Link>
              </div>
              <button type="button" className="btn ghost small" onClick={signOut} disabled={leaving}>{leaving ? 'Signing out…' : 'Sign out'}</button>
            </>
          ) : (
            <Link href="/signin" className="btn" onClick={close}>Sign in</Link>
          )}
          <div>
            <p className="eyebrow">Appearance</p>
            <ThemeToggle />
          </div>
        </div>
      </div>
    </>
  );
}
