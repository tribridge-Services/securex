'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { APK_URL } from '@/lib/config';

const KEY = 'sx-app-banner';

// A slim strip under the header that points to the Android app. It sits in the page flow (never over content),
// can be dismissed for good, and is left off the file viewer so nothing competes with a protected file.
export default function AppBanner() {
  const path = usePathname();
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(localStorage.getItem(KEY) !== '1'); } catch { setShow(true); } }, []);
  if (!show || path?.startsWith('/w/')) return null;
  const close = () => { setShow(false); try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked: it comes back next visit */ } };
  return (
    <div className="sx-appbar" role="region" aria-label="Android app">
      <div className="wrap">
        <span className="sx-appbar-t"><b><span className="sx-appbar-full">SECUREX for Android</span><span className="sx-appbar-short">Android app</span></b><span className="sx-appbar-s"> · prefer the app?</span></span>
        <span className="sx-appbar-l">
          {APK_URL !== '#' ? <a href={APK_URL}>Download APK</a> : null}
          <Link href="/how-it-works">How to install</Link>
          <button type="button" className="sx-appbar-x" aria-label="Dismiss the Android app banner" onClick={close}>×</button>
        </span>
      </div>
    </div>
  );
}
