'use client';
import { useEffect, useRef, useState } from 'react';
import Logo from '@/components/Logo';
import OtpSignIn from '@/components/OtpSignIn';
import type { SupabaseClient } from '@supabase/supabase-js';
import { apiWith, viewerClient } from '@/lib/supabase';
import { decryptSX1 } from '@/lib/sx1';
import { APK_URL } from '@/lib/config';

const MSG: Record<string, string> = {
  revoked: 'Access to this file has been revoked by its owner.',
  exhausted: "This file's viewing allowance has been used up. Ask the sender to share it again.",
  expired: 'This share has expired.',
  not_authorized: "This account isn't authorised to open this file. Sign in with the email address the sender used.",
  pending_key: 'This file is not ready to open yet.',
  not_found: 'This file could not be found. The link may be wrong or the share was deleted.',
  device_locked: 'Access denied. This file is locked to the first device it was opened on, and this is a different device. Open it on that device, or ask the sender to share it again.',
  device_required: 'This page is out of date. Refresh it and try again.',
};
const errText = (e: any) => ({ rate_limited: 'Too many attempts. Wait a minute and try again.', account_suspended: 'This account has been suspended.' } as Record<string, string>)[e?.message] ?? 'Something went wrong. Check your connection and try again.';

function Watermark({ lines }: { lines: string[] }) {
  const [k, setK] = useState(0);
  useEffect(() => { const t = setInterval(() => setK(x => x + 1), 6000); return () => clearInterval(t); }, []);
  const base = [[2, 4], [42, 10], [18, 28], [50, 40], [4, 52], [34, 66], [56, 80], [6, 86]];
  return (
    <div className="wm" aria-hidden="true">
      {base.map(([x, y], i) => <div key={i} style={{ left: `${(x + k * 7 + i * 3) % 55}%`, top: `${(y + k * 5) % 88}%` }}>{lines.join('\n')}</div>)}
    </div>
  );
}

function Viewer({ v, lines, onTrace }: { v: any; lines: string[]; onTrace: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState('');
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const blob = new Blob([v.bytes], { type: v.mime });
    if (v.mime.startsWith('video/')) { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }
    createImageBitmap(blob).then(bmp => {
      const c = canvas.current!; c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0);
      // Burn the viewer's identity into the pixels so a saved or captured copy still carries it.
      const fs = Math.max(14, Math.round(bmp.width / 46)); g.font = `700 ${fs}px sans-serif`;
      g.fillStyle = 'rgba(255,255,255,0.38)'; g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 3;
      g.save(); g.rotate(-0.38);
      const stepX = fs * 22, stepY = fs * 7;
      for (let y = -bmp.width; y < bmp.height + bmp.width; y += stepY) for (let x = -bmp.height; x < bmp.width + bmp.height; x += stepX) lines.forEach((l, i) => g.fillText(l, x, y + i * fs * 1.25));
      g.restore();
    });
  }, [v]);
  useEffect(() => {
    const blur = () => setHidden(true), focus = () => setHidden(false);
    const key = (e: KeyboardEvent) => { if (e.key === 'PrintScreen') { setHidden(true); onTrace(); setTimeout(() => setHidden(false), 1500); } };
    // Deterrents only: view-only means no save, print, copy or source shortcuts from this page.
    const block = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'c', 'u', 'a'].includes(e.key.toLowerCase())) e.preventDefault(); };
    window.addEventListener('blur', blur); window.addEventListener('focus', focus); window.addEventListener('keyup', key); window.addEventListener('keydown', block);
    return () => { window.removeEventListener('blur', blur); window.removeEventListener('focus', focus); window.removeEventListener('keyup', key); window.removeEventListener('keydown', block); };
  }, [onTrace]);
  return (
    <div className={`viewer${hidden ? ' blurred' : ''}`} onContextMenu={e => e.preventDefault()}>
      {v.mime.startsWith('video/')
        ? <video src={url} controls controlsList="nodownload noplaybackrate" disablePictureInPicture playsInline onContextMenu={e => e.preventDefault()} />
        : <canvas ref={canvas} />}
      <Watermark lines={lines} />
    </div>
  );
}

export default function WebShare({ params }: { params: { shareId: string } }) {
  const id = params.shareId;
  const [sb, setSb] = useState<SupabaseClient | null>(null);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [me, setMe] = useState('');
  const [hasKey, setHasKey] = useState(true);
  const [info, setInfo] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const keyRef = useRef('');
  const trace = useRef('');

  useEffect(() => {
    const store = `sx-key-${id}`;
    const m = location.hash.match(/k=([A-Za-z0-9_-]{43})/);
    if (m) { sessionStorage.setItem(store, m[1]); history.replaceState(null, '', location.pathname); } // scrub the key from the address bar
    keyRef.current = sessionStorage.getItem(store) ?? '';
    setHasKey(!!keyRef.current);
    const c = viewerClient(); // session lives only in this tab
    setSb(c);
    c.auth.getSession().then(({ data }) => { setAuthed(!!data.session); setMe(data.session?.user.email ?? ''); });
    const { data: sub } = c.auth.onAuthStateChange((_e, s) => { setAuthed(!!s); setMe(s?.user.email ?? ''); setInfo(null); setErr(''); });
    return () => sub.subscription.unsubscribe();
  }, [id]);
  useEffect(() => { if (authed && sb) apiWith(sb, 'share_info', { share_id: id }).then(setInfo).catch(e => setErr(errText(e))); }, [authed, sb, id]);

  const endView = () => { const t = trace.current; if (t && sb) { trace.current = ''; apiWith(sb, 'end_view', { trace_code: t }, true).catch(() => {}); } };
  useEffect(() => { window.addEventListener('pagehide', endView); return () => { window.removeEventListener('pagehide', endView); endView(); }; }, [sb]);
  const reportCapture = () => { if (trace.current && sb) apiWith(sb, 'report_capture', { trace_code: trace.current }).catch(() => {}); };

  async function open() {
    if (busy || !sb) return;
    setBusy(true); setErr('');
    try {
      const r = await apiWith(sb, 'open_file', { share_id: id });
      if (r.state !== 'ok') { setInfo((i: any) => ({ ...i, state: r.state })); return; }
      trace.current = r.trace_code;
      const res = await fetch(r.download_url);
      if (!res.ok) throw new Error('download_failed');
      let bytes: Uint8Array;
      try { bytes = await decryptSX1(await res.arrayBuffer(), keyRef.current); }
      catch { setErr('This file failed its integrity check, or the link is incomplete. It was not opened.'); return; }
      sessionStorage.removeItem(`sx-key-${id}`); keyRef.current = '';
      setView({ mime: r.mime_type, bytes, name: r.file_name, lines: ['SECUREX', `Viewed by: ${r.viewer_email}`, `Share ID: ${id} · ${r.trace_code}`] });
    } catch (e: any) { setErr(errText(e)); }
    finally { setBusy(false); }
  }

  const denied = info && info.state !== 'ok' ? MSG[info.state] ?? 'This file is not available.' : '';
  return (
    <div className="wrap"><section style={{ maxWidth: 720, textAlign: 'center' }}>
      {view ? <>
        <p className="sub">{view.name}</p>
        <Viewer v={view} lines={view.lines} onTrace={reportCapture} />
        <p className="sub" style={{ fontSize: 12 }}>View only. Your email and a trace code are shown on this file. Closing this tab ends your session.</p>
        <p><button className="btn ghost small" onClick={() => { endView(); setView(null); sb?.auth.signOut(); }}>Done: sign out and close</button></p>
      </> : <>
        <Logo size={88} animated />
        <h1 style={{ fontSize: 32 }}>A protected file was shared with you</h1>
        {!hasKey ? <div className="notice">This link is missing its decryption key. Open the full link you were sent, including everything after the # sign.</div> : null}
        {authed === false && sb ? <OtpSignIn client={sb} hint="Sign in with the email address the sender used. We email you a one-time code." /> : null}
        {authed && !info && !err ? <p className="sub">Checking access…</p> : null}
        {info?.state === 'not_authorized' ? (
          <div className="notice" style={{ textAlign: 'left' }}>
            <b>Access denied.</b> This file was shared with a specific email address. You are signed in as <b>{me}</b>, which is not on the list. The attempt was recorded and the owner was told.
          </div>
        ) : denied ? <div className="notice" style={{ textAlign: 'left' }}>{denied}</div> : null}
        {info?.state === 'ok' ? (
          <div className="card" style={{ textAlign: 'left' }}>
            <h2 style={{ fontSize: 22 }}>Protected file shared by {info.sender_first_name || 'a SECUREX user'}.</h2>
            <p><b>{info.file_name}</b><br /><span className="sub">{info.mime_type} · {Math.max(1, Math.round(info.size_bytes / 1024))} KB</span></p>
            <ul className="sub">
              <li>{info.max_views == null ? 'Unlimited authorised views' : info.max_views === 1 ? 'View once: opening it uses your only view' : `${info.max_views} views allowed, ${info.views_used} used`}</li>
              <li>{info.expires_at ? `Expires ${new Date(info.expires_at).toLocaleString()}` : 'No expiry'}</li>
              <li>Your email appears on the file as a watermark, and the sender can see that you opened it.</li>
              {info.is_owner ? null : <li>This file is now locked to this device. You can sign in and open it here as often as the sender allows, but other devices are refused.</li>}
              <li>A browser cannot block screenshots. The watermark and trace code identify this session.</li>
            </ul>
            <div className="row"><button className="btn" onClick={open} disabled={busy || !hasKey}>{busy ? 'Opening…' : 'Open file'}</button>
              <a className="btn ghost" href={APK_URL}>Send a Secure File Back (needs the app)</a></div>
          </div>) : null}
        {authed ? <p><span className="sub">Signed in as {me} · </span><button className="btn ghost small" onClick={() => sb?.auth.signOut()}>Not you? Sign out</button></p> : null}
        {err ? <p className="err">{err}</p> : null}
      </>}
    </section></div>
  );
}
