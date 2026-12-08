'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Logo from '@/components/Logo';
import OtpSignIn from '@/components/OtpSignIn';
import { apiWith } from '@/lib/supabase';
import { useReceiverClient } from '@/lib/receiver';
import { APK_URL, ANDROID_PACKAGE } from '@/lib/config';

const MSG: Record<string, string> = {
  revoked: 'Access to this file has been revoked by its owner.',
  exhausted: "This file's viewing allowance has been used up.",
  expired: 'This share has expired.',
  pending_key: "The sender hasn't finished approving your access yet.",
  not_found: 'This file could not be found. It may have been deleted by the sender.',
};
const errText = (e: any) => ({ rate_limited: 'Too many attempts. Wait a minute and try again.', account_suspended: 'This account has been suspended.' } as Record<string, string>)[e?.message] ?? 'Something went wrong. Check your connection and try again.';

// App landing page (used for PDF files, which open only in the Android app). The page is for signing in: once the account is verified, the server says whether the file opens in a
// browser (go straight to the viewer) or only in the Android app (offer the app).
export default function Share({ params }: { params: { shareId: string } }) {
  const id = params.shareId;
  const router = useRouter();
  const go = useRef(router.replace); go.current = router.replace; // keeps the effect below from re-running when the router object changes
  const { sb, authed, me } = useReceiverClient();
  const [info, setInfo] = useState<any>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    setInfo(null); setErr('');
    if (!authed || !sb) return;
    let live = true;
    // peek: this page only checks who you are. It must never lock the share to this browser, because the file may open in the app.
    apiWith(sb, 'share_info', { share_id: id, peek: true })
      .then(r => { if (!live) return; setInfo(r); if (r.state === 'ok' && r.delivery === 'web') go.current(`/w/${id}`); })
      .catch(e => { if (live) setErr(errText(e)); });
    return () => { live = false; };
  }, [authed, sb, id, me]);

  const intent = `intent://s/${id}#Intent;scheme=securex;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(APK_URL)};end`;
  const denied = info && info.state !== 'ok' && info.state !== 'not_authorized' ? MSG[info.state] ?? 'This file is not available.' : '';

  return (
    <div className="wrap"><section className="sx-access">
      <Logo size={72} animated />
      <p className="eyebrow">Protected file</p>
      {authed === false && sb ? <>
        <h1>Sign in to access this file</h1>
        <p className="sub">Sign in with the email address the file was sent to. We email you a one-time code, so there is no password.</p>
        <OtpSignIn client={sb} />
      </> : <>
        <h1>{info?.state === 'ok' ? 'Your file is ready' : info ? 'This file isn’t available' : 'Checking your access'}</h1>
        {authed === null || (authed && !info && !err) ? <p className="sub">One moment…</p> : null}
        {info?.state === 'not_authorized' ? (
          <div className="notice"><b>Access denied.</b> This file was shared with a specific email address. You are signed in as <b>{me}</b>, which is not on the list. The attempt was recorded and the owner was told.</div>
        ) : denied ? <div className="notice">{denied}</div> : null}
        {info?.state === 'ok' && info.delivery === 'web' ? <p className="sub">Opening it in your browser…</p> : null}
        {info?.state === 'ok' && info.delivery !== 'web' ? (
          <div className="card" style={{ textAlign: 'left' }}>
            <p><b>Protected file shared by {info.sender_first_name || 'a SECUREX user'}.</b></p>
            <p className="sub">The sender chose private mode, so this file opens only in the SECUREX Android app. Your phone keeps the decryption key in its secure hardware, and a website cannot read it.</p>
            <div className="row"><a className="btn" href={intent}>Open in SECUREX</a></div>
            <p className="sub" style={{ fontSize: 13 }}>In the app you will sign in with an emailed code, then your access, expiry and remaining views are checked before the file opens.</p>
          </div>
        ) : null}
        {err ? <p className="err">{err}</p> : null}
        {authed ? <p><span className="sub">Signed in as {me} · </span><button className="btn ghost small" onClick={() => sb?.auth.signOut()}>Not you? Sign out</button></p> : null}
      </>}
      <p className="apk-note">Prefer the Android app? {APK_URL !== '#' ? <><a href={APK_URL}>Download SECUREX for Android</a> · </> : null}<Link href="/how-it-works">How to install</Link></p>
    </section></div>
  );
}
