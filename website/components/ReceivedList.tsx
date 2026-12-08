'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/supabase';

// Web version of the Android app's Received screen. Data comes from the same `list_received` API action.
// This is how files are delivered: the recipient signs in with an emailed code and opens the file here. No link is involved.
type Item = {
  id: string; share_id: string; file_name: string; mime_type: string; size_bytes: number;
  status: string; expires_at: string | null; max_views: number | null; views_used: number;
  delivery: 'app' | 'web'; my_status: string; sender_first_name?: string | null; web_ready?: boolean;
};
type State = 'active' | 'pending' | 'used up' | 'expired' | 'revoked';

const TYPE: Record<string, string> = {
  'image/jpeg': 'JPG image', 'image/png': 'PNG image', 'image/webp': 'WEBP image',
  'video/mp4': 'MP4 video', 'video/quicktime': 'MOV video', 'application/pdf': 'PDF document',
};
const NOTE: Partial<Record<State, string>> = {
  pending: "The sender hasn't finished approving your access yet.",
  revoked: 'Access to this file has been revoked by its owner.',
  expired: 'This share has expired.',
  'used up': "This file's viewing allowance has been used up. Ask the sender to share it again.",
};
const ERR: Record<string, string> = {
  unauthorized: 'Your session has ended. Please sign in again.',
  email_unverified: 'Verify your email address to see files shared with you.',
  account_suspended: 'This account has been suspended.',
  rate_limited: 'Too many requests. Wait a minute and try again.',
  list_failed: 'The server could not load your files just now. Try again in a moment.',
};
const RANK: Record<State, number> = { active: 0, pending: 1, 'used up': 2, expired: 3, revoked: 4 };
const COLOR: Record<State, string> = { active: 'var(--ok)', pending: 'var(--warn)', 'used up': 'var(--warn)', expired: 'var(--warn)', revoked: 'var(--danger)' };

const prettySize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// Display-only mirror of the server's access() checks, in the same order. The server still decides when a file is opened.
function stateOf(f: Item): State {
  if (f.status === 'revoked' || f.my_status === 'revoked') return 'revoked';
  if (f.expires_at && new Date(f.expires_at) <= new Date()) return 'expired';
  if (f.my_status !== 'active') return 'pending';
  if (f.max_views != null && f.views_used >= f.max_views) return 'used up';
  return 'active';
}
const viewsText = (f: Item) =>
  f.max_views == null ? 'Unlimited views' : f.max_views === 1 ? (f.views_used ? 'Viewed once' : 'View once') : `${f.views_used} of ${f.max_views} views used`;

/** `limit` shows only the first N (dashboard preview) plus a link to the full page. `q` filters by file name. */
export default function ReceivedList({ q = '', limit }: { q?: string; limit?: number }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [hidden, setHidden] = useState(0);
  const [err, setErr] = useState('');
  const [detail, setDetail] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setErr(''); setDetail('');
    api<{ items: Item[]; hidden?: number }>('list_received')
      .then(r => { if (live) { setItems((r.items ?? []).filter(f => f.status !== 'deleted')); setHidden(r.hidden ?? 0); } })
      .catch(e => { if (live) { setErr(e?.message in ERR ? e.message : 'network'); setDetail(e?.detail ?? ''); } });
    return () => { live = false; };
  }, [tick]);

  if (err) return (
    <div className="card">
      <p className="err">{ERR[err] ?? 'Could not load received files. Check your connection and try again.'}</p>
      {detail ? <p className="sub" style={{ fontSize: 13, wordBreak: 'break-word' }}>Technical detail (send this to the developer): {detail}</p> : null}
      <div className="row">
        {err === 'unauthorized' ? <Link className="btn small" href="/signin">Sign in</Link> : null}
        <button type="button" className="btn ghost small" onClick={() => setTick(t => t + 1)}>Try again</button>
      </div>
    </div>
  );
  if (!items) return <p className="sub">Loading…</p>;
  // Shares addressed to this account whose upload never finished: say so, instead of pretending nothing was sent.
  const unfinished = hidden ? <p className="notice warn">{hidden === 1 ? '1 file addressed to you is' : `${hidden} files addressed to you are`} not ready yet: the sender’s upload did not finish. Ask them to send {hidden === 1 ? 'it' : 'them'} again.</p> : null;
  if (!items.length) return (
    <>
      {unfinished}
      <div className="card">
        <p>No files have been shared with you yet.</p>
        <p className="sub">A file appears here when it is sent to the exact email address you are signed in with. Not seeing one? Ask the sender which address they used, or sign out and sign in with that one.</p>
      </div>
    </>
  );

  const needle = q.trim().toLowerCase();
  const rows = items
    .map(f => ({ f, s: stateOf(f) }))
    .filter(({ f }) => !needle || f.file_name.toLowerCase().includes(needle))
    .sort((a, b) => RANK[a.s] - RANK[b.s] || a.f.file_name.localeCompare(b.f.file_name)); // usable files first
  if (!rows.length) return <p className="sub">No received files match “{q.trim()}”.</p>;
  const shown = limit ? rows.slice(0, limit) : rows;

  return (
    <>
      {unfinished}
      <div style={{ display: 'grid', gap: 12 }}>
        {shown.map(({ f, s }) => (
          <div className="card" key={f.id}>
            <div className="row" style={{ margin: 0, justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              {s === 'active' && (f.delivery !== 'web' || f.web_ready)
                ? <Link href={f.delivery === 'web' ? `/w/${f.share_id}` : `/s/${f.share_id}`} style={{ overflowWrap: 'anywhere', fontWeight: 700 }}>{f.file_name}</Link>
                : <b style={{ overflowWrap: 'anywhere' }}>{f.file_name}</b>}
              <span className="badge" style={{ color: COLOR[s], borderColor: COLOR[s], flexShrink: 0 }}>{s.toUpperCase()}</span>
            </div>
            <p className="sub" style={{ fontSize: 13 }}>From {f.sender_first_name || 'a SECUREX user'} · {TYPE[f.mime_type] ?? f.mime_type} · {prettySize(f.size_bytes)}</p>
            <p className="sub" style={{ fontSize: 13 }}>{viewsText(f)} · {f.expires_at ? `Expires ${new Date(f.expires_at).toLocaleString()}` : 'No expiry'}</p>
            {NOTE[s] ? <p className="sub" style={{ fontSize: 13 }}>{NOTE[s]}</p> : null}
            {s === 'active' ? (
              f.delivery === 'web'
                // Sign-in delivery: the server holds the sealed key, so signing in is all it takes. The key is released only on open.
                ? f.web_ready
                  ? <div className="row"><Link className="btn small" href={`/w/${f.share_id}`}>Open file</Link><span className="sub" style={{ fontSize: 13 }}>Shown with your email as a watermark.</span></div>
                  : <p className="sub" style={{ fontSize: 13 }}>This file was sent before sign-in delivery existed, so it cannot be opened from here. Ask {f.sender_first_name || 'the sender'} to send it again.</p>
                // PDFs only: they open in the Android app. /s/ is the landing page, so just visiting it never locks the share to a device.
                : <div className="row"><Link className="btn small" href={`/s/${f.share_id}`}>Open in SECUREX app</Link><span className="sub" style={{ fontSize: 13 }}>PDF files open in the Android app.</span></div>
            ) : null}
          </div>
        ))}
      </div>
      {limit && rows.length > limit ? <p><Link href="/received">View all {rows.length} received files</Link></p> : null}
    </>
  );
}
