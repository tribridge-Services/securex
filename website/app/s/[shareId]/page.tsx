'use client';
import { useEffect, useState } from 'react';
import Logo from '@/components/Logo';
import { api, supabase } from '@/lib/supabase';
import { APK_URL, ANDROID_PACKAGE } from '@/lib/config';

const MSG: Record<string, string> = {
  revoked: 'Access to this file has been revoked by its owner.',
  exhausted: "This file's viewing allowance has been used up.",
  expired: 'This share has expired.',
  not_authorized: "This account isn't authorised to open this file.",
  pending_key: "The sender hasn't finished approving your access yet.",
  not_found: 'This file could not be found.',
};

export default function Share({ params }: { params: { shareId: string } }) {
  const id = params.shareId;
  const [state, setState] = useState('');
  const [who, setWho] = useState('');
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      // peek: this page only says a file was shared. It must never lock the share to this browser, because the file opens in the app.
      try { const r = await api('share_info', { share_id: id, peek: true }); setState(r.state); setWho(r.sender_first_name ?? ''); } catch {}
    });
  }, [id]);
  const intent = `intent://s/${id}#Intent;scheme=securex;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(APK_URL)};end`;
  return (
    <div className="wrap"><section style={{ maxWidth: 640, textAlign: 'center' }}>
      <Logo size={96} animated />
      <h1 style={{ fontSize: 34 }}>A protected file was shared with you</h1>
      <p className="sub">Share ID {id}</p>
      {state === 'ok' ? <p className="ok">Protected file shared by {who || 'a SECUREX user'}. Open it in the app.</p> : state ? <div className="notice">{MSG[state] ?? 'This file is not available.'}</div> : null}
      <div className="card" style={{ textAlign: 'left' }}>
        <p>Protected files open only inside the SECUREX Android app. Your phone keeps the decryption key in its secure hardware, and a website cannot read it.</p>
        <div className="row"><a className="btn" href={intent}>Open in SECUREX</a><a className="btn ghost" href={APK_URL}>Get SECUREX for Android</a></div>
        <p className="sub" style={{ fontSize: 13 }}>In the app you will sign in with an emailed code, then your access, expiry and remaining views are checked before the file opens.</p>
      </div>
    </section></div>
  );
}
