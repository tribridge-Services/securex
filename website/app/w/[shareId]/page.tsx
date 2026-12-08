'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Logo from '@/components/Logo';
import OtpSignIn from '@/components/OtpSignIn';
import { apiWith } from '@/lib/supabase';
import { useReceiverClient } from '@/lib/receiver';
import { decryptSX1 } from '@/lib/sx1';
import { embedCanvas, markAmps, markField } from '@/lib/forensic';
import { APK_URL, ANDROID_PACKAGE } from '@/lib/config';

const MSG: Record<string, string> = {
  revoked: 'Access to this file has been revoked by its owner.',
  exhausted: "This file's viewing allowance has been used up. Ask the sender to share it again.",
  expired: 'This share has expired.',
  not_authorized: "This account isn't authorised to open this file. Sign in with the email address the sender used.",
  pending_key: 'This file is not ready to open yet.',
  not_found: 'This file could not be found. It may have been deleted by the sender.',
  device_locked: 'Access denied. This file is locked to the first device it was opened on, and this is a different device. Open it on that device, or ask the sender to share it again.',
  device_required: 'This page is out of date. Refresh it and try again.',
  key_unavailable: 'This file was sent before sign-in delivery existed, so it cannot be opened from your account. Ask the sender to send it again.',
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

// The watermark is not optional. If it is deleted, hidden, faded, shrunk or its text is changed (browser dev tools,
// an extension, a user stylesheet), the file is closed. This stops casual removal. It cannot stop someone who modifies this
// page's own code: anything shown in a browser can in the end be copied, which is why the viewer's email is also burned into
// image pixels and the view is logged against a trace code.
const alphaOf = (c: string) => { const m = c.match(/rgba?\(\s*\d+[ ,]+\d+[ ,]+\d+(?:\s*[,/]\s*([\d.]+%?))?\s*\)/); if (!m || m[1] == null) return 1; return m[1].endsWith('%') ? parseFloat(m[1]) / 100 : parseFloat(m[1]); };
function watermarkIntact(box: HTMLElement, needle: string): boolean {
  if (!box.isConnected) return false;
  const a = box.getBoundingClientRect();
  if (a.width < 40 || a.height < 40) return false;
  const wm = Array.from(box.children).find(c => c.classList.contains('wm')) as HTMLElement | undefined;
  if (!wm || wm.children.length < 8) return false;
  const cs = getComputedStyle(wm);
  if (cs.display === 'none' || cs.visibility !== 'visible' || parseFloat(cs.opacity) < 0.9 || cs.pointerEvents !== 'none' || cs.position !== 'absolute') return false;
  const b = wm.getBoundingClientRect();
  if (b.width < a.width * 0.9 || b.height < a.height * 0.9) return false;
  let shown = 0;
  for (const c of Array.from(wm.children) as HTMLElement[]) {
    const s = getComputedStyle(c), r = c.getBoundingClientRect();
    if (!c.textContent?.includes(needle)) return false;
    if (s.display === 'none' || s.visibility !== 'visible' || parseFloat(s.opacity) < 0.9 || alphaOf(s.color) < 0.3 || parseFloat(s.fontSize) < 9) return false;
    if (r.width > 0 && r.right > a.left && r.left < a.right && r.bottom > a.top && r.top < a.bottom) shown++;
  }
  return shown >= 6;
}

function Viewer({ v, lines, onTrace, onTamper }: { v: any; lines: string[]; onTrace: () => void; onTamper: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState('');
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const blob = new Blob([v.bytes], { type: v.mime });
    if (v.mime.startsWith('video/')) { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }
    createImageBitmap(blob).then(bmp => {
      const c = canvas.current!; c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0);
      // The invisible mark: a faint pattern over the whole picture that is unique to this viewing (see lib/forensic.ts).
      // If it cannot be drawn the picture still opens: the visible watermark is the part that is required.
      if (v.seed) { try { embedCanvas(g, bmp.width, bmp.height, markField(v.seed), undefined, markAmps(c)); } catch { /* visible watermark below still applies */ } }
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
  // Tamper watchdog: re-checks on every DOM change and twice a second.
  useEffect(() => {
    const el = box.current; if (!el) return;
    const needle = lines[1] ?? lines[0];
    const born = performance.now();
    let dead = false, raf = 0;
    const check = () => { if (dead || performance.now() - born < 400) return; if (!watermarkIntact(el, needle)) { dead = true; onTamper(); } }; // 400 ms: let the first paint settle
    const mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(check); });
    mo.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
    const t = setInterval(check, 500);
    return () => { dead = true; mo.disconnect(); clearInterval(t); cancelAnimationFrame(raf); };
  }, [lines, onTamper]);
  return (
    <div ref={box} className={`viewer${hidden ? ' blurred' : ''}`} onContextMenu={e => e.preventDefault()}>
      {v.mime.startsWith('video/')
        ? <video src={url} controls controlsList="nodownload noplaybackrate" disablePictureInPicture playsInline onContextMenu={e => e.preventDefault()} />
        : <canvas ref={canvas} />}
      <Watermark lines={lines} />
    </div>
  );
}

// If someone deletes the viewer from the page by hand, React cannot remove what is already gone and throws.
// This keeps that from leaving a blank screen: the page shows that it was closed.
class Guard extends React.Component<{ children: React.ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() {
    return this.state.bad
      ? <div className="wrap"><section style={{ maxWidth: 560, textAlign: 'center' }}><h1 style={{ fontSize: 28 }}>The file was closed</h1><p className="sub">This page was changed while a protected file was open, so it was closed. Reload the page to open it again.</p><button className="btn" onClick={() => location.reload()}>Reload</button></section></div>
      : this.props.children;
  }
}

export default function WebShare(props: { params: { shareId: string } }) { return <Guard><WebShareInner {...props} /></Guard>; }

function WebShareInner({ params }: { params: { shareId: string } }) {
  const id = params.shareId;
  const { sb, persistent, authed, me } = useReceiverClient();
  const [hasKey, setHasKey] = useState(true);
  const [info, setInfo] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [warn, setWarn] = useState(''); // survives the reload of the file card that follows a close
  const [tick, setTick] = useState(0);
  const keyRef = useRef('');
  const trace = useRef('');

  useEffect(() => {
    const store = `sx-key-${id}`;
    const m = location.hash.match(/k=([A-Za-z0-9_-]{43})/);
    if (m) { sessionStorage.setItem(store, m[1]); history.replaceState(null, '', location.pathname); } // scrub the key from the address bar
    keyRef.current = sessionStorage.getItem(store) ?? '';
    setHasKey(!!keyRef.current);
  }, [id]);
  useEffect(() => {
    setInfo(null); setErr('');
    if (!authed || !sb) return;
    let live = true;
    apiWith(sb, 'share_info', { share_id: id, preview: true }).then(r => { if (live) setInfo(r); }).catch(e => { if (live) setErr(errText(e)); });
    return () => { live = false; };
  }, [authed, sb, id, me, tick]);

  const endView = () => { const t = trace.current; if (t && sb) { trace.current = ''; apiWith(sb, 'end_view', { trace_code: t }, true).catch(() => {}); } };
  useEffect(() => { window.addEventListener('pagehide', endView); return () => { window.removeEventListener('pagehide', endView); endView(); }; }, [sb]);
  const reportCapture = useCallback(() => { if (trace.current && sb) apiWith(sb, 'report_capture', { trace_code: trace.current }).catch(() => {}); }, [sb]);
  const onTamper = useCallback(() => {
    endView(); setView(null); setTick(t => t + 1);
    setWarn('The on-screen watermark was removed or hidden, so the file was closed. The watermark is required to view a protected file. Reload the page to open it again (a limited allowance counts each opening).');
  }, [sb]);

  async function open() {
    if (busy || !sb) return;
    setBusy(true); setErr(''); setWarn('');
    try {
      const r = await apiWith(sb, 'open_file', { share_id: id, have_key: !!keyRef.current });
      if (r.state !== 'ok') { setInfo((i: any) => ({ ...i, state: r.state })); return; }
      trace.current = r.trace_code;
      const res = await fetch(r.download_url);
      if (!res.ok) throw new Error('download_failed');
      const buf = await res.arrayBuffer();
      // The sealed key from the server is the normal path. A key left from an old link (keyRef) is still tried first if there is one.
      let bytes: Uint8Array | null = null;
      for (const k of [keyRef.current, r.web_key].filter(Boolean) as string[]) { try { bytes = await decryptSX1(buf, k); break; } catch { /* try the next key */ } }
      if (!bytes) { setErr('This file failed its integrity check, so it was not opened. Ask the sender to send it again.'); return; }
      sessionStorage.removeItem(`sx-key-${id}`); keyRef.current = ''; setHasKey(false);
      setView({ mime: r.mime_type, bytes, name: r.file_name, seed: r.wm_seed ?? '', lines: ['SECUREX', `Viewed by: ${r.viewer_email}`, `Share ID: ${id} · ${r.trace_code}`] });
    } catch (e: any) { setErr(errText(e)); }
    finally { setBusy(false); }
  }

  const denied = info && info.state !== 'ok' ? MSG[info.state] ?? 'This file is not available.' : '';
  const canOpen = hasKey || !!info?.web_ready;
  const intent = `intent://s/${id}#Intent;scheme=securex;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(APK_URL)};end`;
  return (
    <div className="wrap"><section style={{ maxWidth: 720, textAlign: 'center' }}>
      {view ? <>
        <p className="sub">{view.name}</p>
        <Viewer v={view} lines={view.lines} onTrace={reportCapture} onTamper={onTamper} />
        <p className="sub" style={{ fontSize: 12 }}>View only. Your email and a trace code are shown on this file{view.seed ? ', and a faint invisible mark unique to this viewing is built into the picture' : ''}. {persistent ? 'Sign out when you finish on a shared computer.' : 'Closing this tab ends your session.'}</p>
        <p><button className="btn ghost small" onClick={() => { endView(); setView(null); setTick(t => t + 1); if (!persistent) sb?.auth.signOut(); }}>{persistent ? 'Done: close file' : 'Done: sign out and close'}</button></p>
      </> : <>
        <Logo size={72} animated />
        {authed === false && sb ? <>
          <p className="eyebrow">Protected file</p>
          <h1 style={{ fontSize: 32 }}>Sign in to access this file</h1>
          <p className="sub">Sign in with the email address the file was sent to. We email you a one-time code.</p>
          <div style={{ maxWidth: 460, margin: '0 auto' }}><OtpSignIn client={sb} /></div>
        </> : <h1 style={{ fontSize: 32 }}>A protected file was shared with you</h1>}
        {info?.state === 'ok' && !canOpen && info.delivery === 'web' ? <div className="notice">This file was sent before sign-in delivery existed, so it cannot be opened from your account. Ask {info.sender_first_name || 'the sender'} to send it again.</div> : null}
        {authed && !info && !err ? <p className="sub">Checking access…</p> : null}
        {info?.state === 'not_authorized' ? (
          <div className="notice" style={{ textAlign: 'left' }}>
            <b>Access denied.</b> This file was shared with a specific email address. You are signed in as <b>{me}</b>, which is not on the list. The attempt was recorded and the owner was told.
          </div>
        ) : denied ? <div className="notice" style={{ textAlign: 'left' }}>{denied}</div> : null}
        {info?.state === 'ok' && info.delivery !== 'web' ? (
          <div className="card" style={{ textAlign: 'left' }}>
            <h2 style={{ fontSize: 22 }}>This file opens in the app.</h2>
            <p className="sub">{info.sender_first_name || 'A SECUREX user'} shared <b>{info.file_name}</b> in private mode, so it opens only in the SECUREX Android app.</p>
            <div className="row"><a className="btn" href={intent}>Open in SECUREX</a></div>
          </div>
        ) : null}
        {info?.state === 'ok' && info.delivery === 'web' ? (
          <div className="card" style={{ textAlign: 'left' }}>
            <h2 style={{ fontSize: 22 }}>Protected file shared by {info.sender_first_name || 'a SECUREX user'}.</h2>
            <p><b>{info.file_name}</b><br /><span className="sub">{info.mime_type} · {Math.max(1, Math.round(info.size_bytes / 1024))} KB</span></p>
            <div className="row"><button className="btn" onClick={open} disabled={busy || !canOpen}>{busy ? 'Opening…' : 'Open file'}</button></div>
            <ul className="sub">
              <li>{info.max_views == null ? 'Unlimited authorised views' : info.max_views === 1 ? 'View once: opening it uses your only view' : `${info.max_views} views allowed, ${info.views_used} used`}</li>
              <li>{info.expires_at ? `Expires ${new Date(info.expires_at).toLocaleString()}` : 'No expiry'}</li>
              <li>Your email appears on the file as a watermark, and the sender can see that you opened it. The watermark cannot be turned off: if it is removed, the file closes.</li>
              {info.is_owner ? null : <li>This file is now locked to this device. You can sign in and open it here as often as the sender allows, but other devices are refused.</li>}
              <li>A browser cannot block screenshots. The watermark and trace code identify this session.</li>
            </ul>
          </div>) : null}
        {authed ? <p><span className="sub">Signed in as {me} · </span><button className="btn ghost small" onClick={() => sb?.auth.signOut()}>Not you? Sign out</button>{persistent ? <> <Link className="btn ghost small" href="/received">Received files</Link></> : null}</p> : null}
        {err ? <p className="err">{err}</p> : null}
        {warn ? <p className="err">{warn}</p> : null}
        <p className="sub" style={{ fontSize: 13, marginTop: 28 }}>Prefer the Android app? {APK_URL !== '#' ? <><a href={APK_URL}>Download SECUREX for Android</a> · </> : null}<Link href="/how-it-works">How to install</Link></p>
      </>}
    </section></div>
  );
}
