'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Logo from '@/components/Logo';
import OtpSignIn from '@/components/OtpSignIn';
import { supabase } from '@/lib/supabase';

// The middle of the home page is the way in: sign in with the email a file was sent to, then land on Received files.
export default function HomeAccess() {
  const router = useRouter();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [me, setMe] = useState('');
  const go = useRef(router.replace); go.current = router.replace;
  const wasOut = useRef(false); // only a sign-in that happens on this page sends you on; a returning, signed-in visit stays put

  useEffect(() => {
    let live = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!live) return;
      if (!data.session) wasOut.current = true;
      setAuthed(!!data.session); setMe(data.session?.user.email ?? '');
    });
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => {
      setAuthed(!!s); setMe(s?.user.email ?? '');
      if (!s) wasOut.current = true;
      else if (evt === 'SIGNED_IN' && wasOut.current) go.current('/received');
    });
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, []);

  return (
    <section className="sx-access" aria-labelledby="access">
      <Logo size={72} animated />
      <p className="eyebrow">Your files. Your control.</p>
      {authed ? <>
        <h1 id="access">Welcome back</h1>
        <p className="sub">Signed in as <b>{me}</b>.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link className="btn" href="/received">Received files</Link>
          <Link className="btn ghost" href="/dashboard">My shared files</Link>
          <Link className="btn ghost" href="/protect">Send a file</Link>
          <Link className="btn ghost" href="/trace">Trace a leak</Link>
        </div>
        <p className="sub" style={{ fontSize: 14 }}>New here? <Link href="/guide">Read the guide</Link> for every feature and step.</p>
      </> : <>
        <h1 id="access">Sign in to access your files</h1>
        <p className="sub">Use the email address a file was shared with. We email you a one-time code, so there is no password to remember. If you are new, the same code creates your account.</p>
        {authed === null ? <p className="sub">Loading…</p> : <OtpSignIn />}
        <p className="sub" style={{ fontSize: 14 }}>Want to share a file? <Link href="/protect">Protect a file</Link>. New here? <Link href="/guide">Read the guide</Link>.</p>
      </>}
    </section>
  );
}
