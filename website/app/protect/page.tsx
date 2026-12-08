'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import OtpSignIn from '@/components/OtpSignIn';
import { api, supabase } from '@/lib/supabase';
import { bytesToB64u, encryptSX1, sha256Hex, sniffType } from '@/lib/sx1';

const EXPIRY: [string, number][] = [['1 hour', 3600e3], ['24 hours', 864e5], ['7 days', 6048e5], ['30 days', 2592e6], ['No expiry', 0]];
const MAX = 50 * 1048576;
const ERR: Record<string, string> = {
  rate_limited: 'Too many shares in a short time. Wait a few minutes and try again.',
  account_suspended: 'This account has been suspended.',
  unsupported_type: 'This file type is not supported. Use a JPG, PNG, WEBP, MP4 or MOV.',
  bad_size: 'Files must be 50 MB or smaller.',
  no_recipients: 'Add at least one recipient email.',
  bad_expiry: 'Choose an expiry time in the future.',
  missing_web_key: 'The server did not accept the file key. Refresh the page and try again.',
  key_store_failed: 'The server could not store the key that lets your recipients open this file. Run migration 0005 in the Supabase SQL Editor (see the README), then try again.',
  unauthorized: 'Your session ended. Sign in again.',
};

export default function Protect() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mime, setMime] = useState('');
  const [preview, setPreview] = useState('');
  const [emails, setEmails] = useState('');
  const [rule, setRule] = useState('unlimited');
  const [limit, setLimit] = useState('3');
  const [ex, setEx] = useState(2);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [err, setErr] = useState('');
  const [detail, setDetail] = useState('');
  const [sent, setSent] = useState<{ name: string; to: string[] } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuthed(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setAuthed(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function pick(f: File | undefined) {
    setErr(''); setDetail(''); setFile(null); setPreview('');
    if (!f) return;
    const real = sniffType(new Uint8Array(await f.slice(0, 16).arrayBuffer()));
    if (!real) return setErr('Unsupported file. Use a JPG, PNG, WEBP, MP4 or MOV. PDFs need the Android app.');
    if (f.size <= 0 || f.size > MAX) return setErr('Files must be 50 MB or smaller.');
    setFile(f); setMime(real);
    if (real.startsWith('image/')) setPreview(URL.createObjectURL(f));
  }

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !file) return;
    setBusy(true); setErr(''); setDetail('');
    let fileId = '';
    try {
      const list = [...new Set(emails.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
      if (!list.length) throw new Error('Add at least one recipient email.');
      if (list.some(x => !/^\S+@\S+\.\S+$/.test(x))) throw new Error('One of the email addresses is not valid.');
      setStep('Encrypting in your browser…');
      const key = crypto.getRandomValues(new Uint8Array(32));
      const blob = await encryptSX1(file, key);
      setStep('Registering the share…');
      // No link is created. The key goes to the server, which keeps it sealed and hands it only to the people listed here
      // after they sign in with their email and an emailed code.
      const created = await api('create_share', {
        file_name: file.name, mime_type: mime, size_bytes: file.size, audience: 'listed', delivery: 'web',
        max_views: rule === 'once' ? 1 : rule === 'limited' ? Math.max(1, parseInt(limit, 10) || 1) : null,
        expires_at: EXPIRY[ex][1] ? new Date(Date.now() + EXPIRY[ex][1]).toISOString() : null, block_capture: true,
        recipients: list.map(x => ({ email: x })),
        web_key: bytesToB64u(key),
      });
      fileId = created.file_id;
      setStep('Uploading the encrypted file…');
      const up = await supabase.storage.from('protected-files').uploadToSignedUrl(created.upload_path, created.upload_token, blob, { contentType: 'application/octet-stream' });
      if (up.error) throw new Error('upload_failed');
      await api('finalize_share', { file_id: fileId, sha256: await sha256Hex(blob) });
      setSent({ name: file.name, to: list });
    } catch (e: any) {
      if (fileId) { try { await api('delete_share', { file_id: fileId }); } catch {} }
      const m = String(e?.message ?? '');
      setErr(m === 'upload_failed' ? 'The upload failed. Check your connection and try again.' : ERR[m] ?? (m.includes(' ') ? m : 'Something went wrong. Try again in a minute.'));
      if (e?.detail) setDetail(String(e.detail));
    }
    setBusy(false); setStep('');
  }

  function again() { setSent(null); setFile(null); setPreview(''); setEmails(''); setErr(''); setDetail(''); setCopied(false); }

  if (authed === null) return <div className="wrap"><section><p className="sub">Loading…</p></section></div>;
  if (!authed) return <div className="wrap"><section style={{ maxWidth: 460 }}><p className="eyebrow">Send a file</p><h1 style={{ fontSize: 34 }}>Sign in to protect a file</h1><OtpSignIn hint="We email you a one-time code." /></section></div>;

  if (sent) {
    const site = location.origin;
    const note = `I sent you a protected file on SECUREX (${sent.name}).\n1. Open ${site}\n2. Type your email address and tap "Send sign-in code"\n3. Enter the code that arrives in your email\n4. Open "Received files" and tap the file.`;
    return (
      <div className="wrap"><section style={{ maxWidth: 560 }}>
        <p className="eyebrow">Sent</p><h1 style={{ fontSize: 34 }}>Your file is on its way</h1>
        <div className="card">
          <p><b>{sent.name}</b> is ready for {sent.to.length === 1 ? 'this person' : 'these people'}:</p>
          <ul>{sent.to.map(x => <li key={x}>{x}</li>)}</ul>
          <p className="sub">There is no link to send. They go to <b>{site.replace(/^https?:\/\//, '')}</b>, sign in with that email address (a one-time code is emailed to them), and open the file from <b>Received files</b>. Anyone else is refused.</p>
          <div className="row">
            <button className="btn" onClick={() => { navigator.clipboard.writeText(note).then(() => setCopied(true)).catch(() => {}); }}>{copied ? 'Copied' : 'Copy a message for them'}</button>
            {typeof navigator !== 'undefined' && 'share' in navigator ? <button className="btn ghost" onClick={() => navigator.share({ text: note }).catch(() => {})}>Share…</button> : null}
          </div>
          <div className="row"><button className="btn ghost" onClick={again}>Send another file</button><Link className="btn ghost" href="/dashboard">My shared files</Link></div>
          <p className="sub" style={{ fontSize: 13 }}>Manage or take back access any time in your <Link href="/dashboard">dashboard</Link>.</p>
        </div>
      </section></div>
    );
  }

  return (
    <div className="wrap"><section style={{ maxWidth: 560 }}>
      <p className="eyebrow">Send a file</p><h1 style={{ fontSize: 34 }}>Protect a file</h1>
      <p className="sub">Your browser encrypts the file before it is uploaded. Type the email addresses of the people who may open it: they sign in with an emailed code and find it under Received files. No link needed. Images and videos up to 50 MB; for PDFs use the Android app.</p>
      <form onSubmit={go} className="card">
        <label htmlFor="f">Choose a file</label>
        <input id="f" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" onChange={e => pick(e.target.files?.[0])} disabled={busy} />
        {file ? <p className="sub">{file.name} · {mime} · {Math.max(1, Math.round(file.size / 1024))} KB</p> : null}
        {preview ? <img src={preview} alt="Preview" style={{ maxWidth: '100%', maxHeight: 180, borderRadius: 12 }} /> : null}
        <label htmlFor="r" style={{ display: 'block', marginTop: 14 }}>Who can open it (their email addresses)</label>
        <input id="r" type="text" placeholder="name@example.com, other@example.com" value={emails} onChange={e => setEmails(e.target.value)} />
        <label htmlFor="v" style={{ display: 'block', marginTop: 14 }}>Viewing rule</label>
        <select id="v" value={rule} onChange={e => setRule(e.target.value)}><option value="unlimited">Unlimited views</option><option value="once">View once</option><option value="limited">Limited views</option></select>
        {rule === 'limited' ? <input type="text" inputMode="numeric" value={limit} onChange={e => setLimit(e.target.value)} aria-label="Views per person" /> : null}
        <label htmlFor="x" style={{ display: 'block', marginTop: 14 }}>Expires after</label>
        <select id="x" value={ex} onChange={e => setEx(Number(e.target.value))}>{EXPIRY.map(([l], i) => <option key={l} value={i}>{l}</option>)}</select>
        <p className="sub" style={{ fontSize: 13 }}>Always on: encryption before upload, a watermark with the viewer’s email and a trace code, view-only display, and a lock to the first device that opens it. SECUREX keeps the file key sealed and gives it only to the people you list, after they sign in.</p>
        {step ? <p className="sub">{step}</p> : null}
        {err ? <p className="err">{err}</p> : null}
        {detail ? <p className="sub" style={{ fontSize: 13, wordBreak: 'break-word' }}>Technical detail: {detail}</p> : null}
        <div className="row"><button className="btn" disabled={busy || !file}>{busy ? 'Working…' : 'Encrypt and send'}</button></div>
      </form>
    </section></div>
  );
}
