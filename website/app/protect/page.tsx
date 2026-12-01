'use client';
import { useEffect, useState } from 'react';
import OtpSignIn from '@/components/OtpSignIn';
import QR from '@/components/QR';
import { api, supabase } from '@/lib/supabase';
import { bytesToB64u, encryptSX1, sha256Hex, sniffType } from '@/lib/sx1';

const EXPIRY: [string, number][] = [['1 hour', 3600e3], ['24 hours', 864e5], ['7 days', 6048e5], ['30 days', 2592e6]];
const MAX = 50 * 1048576;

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
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [escrow, setEscrow] = useState(false); // the server can let recipients open this from Received files
  const [allow, setAllow] = useState(true);
  const [sentEscrow, setSentEscrow] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuthed(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setAuthed(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (authed) api<{ web_escrow?: boolean }>('config').then(c => setEscrow(!!c.web_escrow)).catch(() => {}); }, [authed]);

  async function pick(f: File | undefined) {
    setErr(''); setFile(null); setPreview('');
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
    setBusy(true); setErr('');
    let fileId = '';
    try {
      const list = [...new Set(emails.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
      if (!list.length) throw new Error('Add at least one recipient email.');
      if (list.some(x => !/^\S+@\S+\.\S+$/.test(x))) throw new Error('One of the email addresses is not valid.');
      setStep('Encrypting in your browser…');
      const key = crypto.getRandomValues(new Uint8Array(32));
      const blob = await encryptSX1(file, key);
      setStep('Registering the share…');
      const created = await api('create_share', {
        file_name: file.name, mime_type: mime, size_bytes: file.size, audience: 'listed', delivery: 'web',
        max_views: rule === 'once' ? 1 : rule === 'limited' ? Math.max(1, parseInt(limit, 10) || 1) : null,
        expires_at: new Date(Date.now() + EXPIRY[ex][1]).toISOString(), block_capture: true,
        recipients: list.map(x => ({ email: x })),
        ...(escrow && allow ? { web_key: bytesToB64u(key) } : {}),
      });
      fileId = created.file_id;
      setStep('Uploading the encrypted file…');
      const up = await supabase.storage.from('protected-files').uploadToSignedUrl(created.upload_path, created.upload_token, blob, { contentType: 'application/octet-stream' });
      if (up.error) throw new Error('upload_failed');
      await api('finalize_share', { file_id: fileId, sha256: await sha256Hex(blob) });
      setSentEscrow(escrow && allow);
      setLink(`${location.origin}/w/${created.share_id}#k=${bytesToB64u(key)}`);
    } catch (e: any) {
      if (fileId) { try { await api('delete_share', { file_id: fileId }); } catch {} }
      setErr(e.message === 'upload_failed' ? 'The upload failed. Check your connection and try again.' : e.message?.includes(' ') ? e.message : 'Something went wrong. Try again in a minute.');
    }
    setBusy(false); setStep('');
  }

  if (authed === null) return <div className="wrap"><section><p className="sub">Loading…</p></section></div>;
  if (!authed) return <div className="wrap"><section style={{ maxWidth: 460 }}><p className="eyebrow">Send a file</p><h1 style={{ fontSize: 34 }}>Sign in to protect a file</h1><OtpSignIn hint="We email you a one-time code." /></section></div>;

  if (link) return (
    <div className="wrap"><section style={{ maxWidth: 560 }}>
      <p className="eyebrow">Done</p><h1 style={{ fontSize: 34 }}>Your protected link</h1>
      <div className="card">
        <input type="text" readOnly value={link} onFocus={e => e.target.select()} aria-label="Protected link" />
        <div className="row">
          <button className="btn" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? 'Copied' : 'Copy link'}</button>
          {typeof navigator !== 'undefined' && 'share' in navigator ? <button className="btn ghost" onClick={() => navigator.share({ text: 'A protected file for you on SECUREX', url: link }).catch(() => {})}>Share…</button> : null}
        </div>
        <div style={{ textAlign: 'center', margin: '12px 0' }}><QR value={link} size={180} /></div>
        {sentEscrow
          ? <p className="notice warn"><b>Copy it now.</b> We cannot show this link again. The people you listed can also open the file from <b>Received files</b> after they sign in, without the link.</p>
          : <p className="notice warn"><b>Copy it now.</b> The decryption key is in the part after the # and is not stored on our servers, so we cannot show this link again. Send the whole link.</p>}
        <p className="sub">Only the email addresses you listed can open it. Anyone else sees “Access denied”. Manage or take back access in your <a href="/dashboard">dashboard</a>.</p>
      </div>
    </section></div>
  );

  return (
    <div className="wrap"><section style={{ maxWidth: 560 }}>
      <p className="eyebrow">Send a file</p><h1 style={{ fontSize: 34 }}>Protect a file</h1>
      <p className="sub">Your browser encrypts the file before it is uploaded. Recipients sign in with an emailed code. Images and videos up to 50 MB; for PDFs use the Android app.</p>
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
        {escrow ? <>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={allow} onChange={e => setAllow(e.target.checked)} style={{ width: 20, height: 20, margin: '2px 0 0', flexShrink: 0 }} />
            <span>Let them open it from their <b>Received files</b> too</span>
          </label>
          <p className="sub" style={{ fontSize: 13 }}>{allow
            ? 'SECUREX keeps a sealed copy of the key for this, and hands it only to the people you listed. Turn this off and only the full link can open the file; not even SECUREX can.'
            : 'Link-only: only the full link (with the key after the #) opens this file. Not even SECUREX can open it.'}</p>
        </> : null}
        <p className="sub" style={{ fontSize: 13 }}>Always on: end-to-end encryption, a watermark with the viewer’s email and a trace code, view-only display. Links expire within 30 days.</p>
        {step ? <p className="sub">{step}</p> : null}
        {err ? <p className="err">{err}</p> : null}
        <div className="row"><button className="btn" disabled={busy || !file}>{busy ? 'Working…' : 'Encrypt and create link'}</button></div>
      </form>
    </section></div>
  );
}
