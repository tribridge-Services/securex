'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, supabase } from '@/lib/supabase';
import { traceImage, Z_MATCH, Z_POSSIBLE } from '@/lib/forensic';

const MAX_SIDE = 1600; // the search needs the picture's overall brightness pattern, not its pixels
const ERR: Record<string, string> = {
  not_found: 'That file was not found in your account.',
  rate_limited: 'Too many searches just now. Wait a few minutes and try again.',
  unauthorized: 'Your session expired. Sign in again.',
  ai_off: 'AI reading is not switched on for this service.',
  ai_busy: 'Gemini is busy or its free limit is used up. Try again later, or type the code instead.',
  ai_key_rejected: 'Gemini did not accept the API key set for this service. Whoever runs SECUREX needs to check it.',
  ai_failed: 'Gemini could not read the picture just now. Try again, or type the code instead.',
  ai_timeout: 'Gemini did not answer in time. Try again, or type the code instead.',
  bad_image: 'That picture could not be used. Use a PNG, JPG or WEBP.',
};
const AI_DETAIL = new Set(['ai_failed', 'ai_key_rejected']);

type AiMatch = { how: 'exact' | 'close'; trace_code: string; email: string; file_name: string; started_at: string; ended_at: string | null; is_you: boolean; email_on_picture: string | null; email_agrees: boolean | null };

// A smaller JPEG copy of the leaked picture for the AI to read: legible text, well under the upload limit.
async function smallJpeg(file: File): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('bad_image');
  for (const [side, q] of [[1600, 0.85], [1280, 0.75], [1000, 0.7]] as const) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', q);
    const b64 = url.slice(url.indexOf(',') + 1);
    if (b64.length <= 2_800_000) return b64;
  }
  throw new Error('bad_image');
}

type Item = { id: string; seed: string; email: string; at: string };
type Outcome = { verdict: 'match' | 'possible' | 'none'; who?: Item; z?: number; second?: number; viewings: number; ms: number };

// Owner tool: upload a picture that leaked, and see which viewing of your file it came from.
export default function TracePage() {
  const router = useRouter();
  const go = useRef(router.replace); go.current = router.replace;
  const [files, setFiles] = useState<any[] | null>(null);
  const [fileId, setFileId] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [out, setOut] = useState<Outcome | null>(null);
  const [thumb, setThumb] = useState('');
  const [code, setCode] = useState('');
  const [found, setFound] = useState<null | { found: boolean; email?: string; file_name?: string; started_at?: string; ended_at?: string | null; trace_code?: string; is_you?: boolean }>(null);
  const [looking, setLooking] = useState(false);
  const [ai, setAi] = useState(false); // is AI reading switched on for this service
  const [aiFile, setAiFile] = useState<File | null>(null);
  const [aiOk, setAiOk] = useState(false); // "send this picture to Google": asked again for every reading
  const [aiBusy, setAiBusy] = useState(false);
  const [aiRes, setAiRes] = useState<null | { read: { code: string; email: string }[]; matches: AiMatch[] }>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { go.current('/signin'); return; }
      const q = await supabase.from('secure_files').select('id,file_name,mime_type,created_at').eq('owner_id', data.session.user.id).eq('upload_state', 'ready').neq('status', 'deleted').like('mime_type', 'image/%').order('created_at', { ascending: false });
      if (!live) return;
      setFiles(q.data ?? []); if (q.data?.length) setFileId(q.data[0].id);
      api('config').then(c => { if (live) setAi(!!c?.trace_ai); }).catch(() => {});
    })();
    return () => { live = false; };
  }, []);
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);

  async function lookup() {
    const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    setErr(''); setFound(null);
    if (!/^[A-Z2-9]{8}$/.test(c)) { setErr('A trace code is 8 letters and digits, like CUDACFYP. It never contains the letters I or O or the digits 0 or 1.'); return; }
    setLooking(true);
    try { setFound(await api('trace_lookup', { code: c })); }
    catch (e: any) { setErr(ERR[e?.message] ?? e?.message ?? 'Something went wrong. Try again.'); }
    finally { setLooking(false); }
  }

  async function runAi() {
    if (!aiFile || !aiOk || aiBusy) return;
    setAiBusy(true); setErr(''); setAiRes(null); setFound(null);
    try {
      const image = await smallJpeg(aiFile);
      setAiRes(await api('trace_read', { image }));
    } catch (e: any) { setErr((ERR[e?.message] ?? e?.message ?? 'Something went wrong. Try again.') + (AI_DETAIL.has(e?.message) && e?.detail ? ` (${e.detail})` : '')); }
    finally { setAiBusy(false); setAiOk(false); }
  }

  async function run(file: File) {
    if (busy) return;
    setBusy(true); setErr(''); setOut(null); setNote('Fetching the list of viewings…');
    try {
      const r = await api('trace_candidates', { file_id: fileId });
      const items: Item[] = r.items ?? [];
      if (!r.image) throw new Error('Only pictures can be traced.');
      if (!items.length) { setOut({ verdict: 'none', viewings: 0, ms: 0 }); return; }
      setNote('Reading the picture…');
      const bmp = await createImageBitmap(file).catch(() => null);
      if (!bmp) throw new Error('That picture could not be read. Use a PNG, JPG or WEBP.');
      if (Math.min(bmp.width, bmp.height) < 192) throw new Error('That picture is too small to carry a readable mark (it needs at least 192 pixels on each side).');
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h);
      const px = g.getImageData(0, 0, w, h);
      setThumb(URL.createObjectURL(file));
      setNote(`Searching ${items.length} ${items.length === 1 ? 'viewing' : 'viewings'}. This can take up to a minute on a phone…`);
      await new Promise(res => setTimeout(res, 60)); // let the message paint before the heavy part
      const t0 = performance.now();
      const t = traceImage(px.data, w, h, items.map(i => ({ id: i.id, seed: i.seed })));
      const who = t.best ? items.find(i => i.id === t.best!.id) : undefined;
      setOut({ verdict: t.verdict, who: t.verdict === 'none' ? undefined : who, z: t.best?.z, second: t.hits[1]?.z, viewings: items.length, ms: performance.now() - t0 });
    } catch (e: any) { setErr(ERR[e?.message] ?? e?.message ?? 'Something went wrong. Try again.'); }
    finally { setBusy(false); setNote(''); }
  }

  if (!files) return <div className="wrap"><section><p className="sub">Loading…</p></section></div>;
  return (
    <div className="wrap"><section style={{ maxWidth: 720 }}>
      <p className="eyebrow">Trace a leak</p>
      <h1 style={{ fontSize: 34 }}>Who was this picture shown to?</h1>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>1. Can you still read the watermark?</h2>
        <p className="sub">Every viewing prints the viewer's email and a trace code on the picture, video or document, like <b>Viewed by: name@mail.com · CUDACFYP</b>. If a leaked copy still shows it, type the 8-character code here. This works for every kind of file.</p>
        <label htmlFor="code" style={{ display: 'block' }}>Trace code</label>
        <input id="code" type="text" value={code} maxLength={12} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="CUDACFYP" onChange={e => { setCode(e.target.value); setFound(null); setErr(''); }} onKeyDown={e => { if (e.key === 'Enter') lookup(); }} disabled={looking} />
        <div className="row"><button className="btn" type="button" onClick={lookup} disabled={looking || !code.trim()}>{looking ? 'Looking…' : 'Find the viewer'}</button></div>
        {found?.found ? <div className="notice" role="status" style={{ borderColor: 'var(--ok)', background: 'rgba(60,200,120,.08)', marginTop: 12 }}>
          <b>This copy came from the viewing by {found.email}{found.is_you ? ' (you)' : ''}</b><br />
          File: {found.file_name}<br />Opened {new Date(found.started_at!).toLocaleString()}{found.ended_at ? ` · closed ${new Date(found.ended_at).toLocaleTimeString()}` : ''} · trace code {found.trace_code}
          <br /><span className="sub" style={{ fontSize: 13 }}>It shows whose viewing the copy came from, not who passed it on afterwards.</span>
        </div> : null}
        {found && !found.found ? <div className="notice warn" role="status" style={{ marginTop: 12 }}><b>No viewing of your files has that code.</b><br /><span className="sub" style={{ fontSize: 13 }}>Check each character against the picture. It may belong to someone else's file.</span></div> : null}
        {ai ? <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>Rather not type it? Let AI read it</h3>
          <p className="sub" style={{ fontSize: 14 }}>Upload the leaked screenshot or photo and Google's Gemini reads the text printed on it. SECUREX then checks what it read against the viewings of your own files, so the AI can never name someone who did not open one of your files.</p>
          <label htmlFor="ai" style={{ display: 'block', marginBottom: 6 }}>The leaked copy</label>
          <input id="ai" type="file" accept="image/png,image/jpeg,image/webp" disabled={aiBusy} onChange={e => { setAiFile(e.target.files?.[0] ?? null); setAiRes(null); setErr(''); }} />
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 12, cursor: 'pointer' }}>
            <input id="ai-ok" type="checkbox" checked={aiOk} disabled={aiBusy} onChange={e => setAiOk(e.target.checked)} style={{ width: 20, height: 20, margin: '2px 0 0', flexShrink: 0 }} />
            <span>I understand this picture is sent to Google. On the free Gemini plan Google may keep it and use it to improve its products. Only use this for copies I am comfortable sending.</span>
          </label>
          <div className="row"><button className="btn" type="button" id="ai-go" onClick={runAi} disabled={!aiFile || !aiOk || aiBusy}>{aiBusy ? 'Reading…' : 'Read the watermark with AI'}</button></div>
          {aiBusy ? <p className="sub" role="status">Gemini is reading the picture. This takes a few seconds…</p> : null}
          {aiRes && aiRes.matches.length === 0 ? <div className="notice warn" role="status" style={{ marginTop: 12 }}>
            <b>{aiRes.read.length ? 'What the AI read does not match any viewing of your files.' : 'The AI could not read a watermark in that picture.'}</b><br />
            {aiRes.read.length ? <span>It read: {aiRes.read.map(r => r.code + (r.email ? ' (' + r.email + ')' : '')).join(', ')}. </span> : null}
            <span className="sub" style={{ fontSize: 13 }}>Look at the picture yourself and type the code above, or try the hidden-mark search below. A copy of someone else's file, or one where the text was edited, will not match.</span>
          </div> : null}
          {aiRes?.matches.map(m => <div key={m.trace_code} className={m.how === 'exact' && m.email_agrees !== false ? 'notice' : 'notice warn'} role="status" style={m.how === 'exact' && m.email_agrees !== false ? { borderColor: 'var(--ok)', background: 'rgba(60,200,120,.08)', marginTop: 12 } : { marginTop: 12 }}>
            <b>{m.how === 'exact' ? 'The AI read a code that matches' : 'Close match, check it yourself'}: {m.email}{m.is_you ? ' (you)' : ''}</b><br />
            File: {m.file_name}<br />Opened {new Date(m.started_at).toLocaleString()}{m.ended_at ? ` · closed ${new Date(m.ended_at).toLocaleTimeString()}` : ''} · trace code {m.trace_code}
            {m.how === 'close' ? <><br /><span className="sub" style={{ fontSize: 13 }}>The AI read the code with one character wrong, so compare it with the picture letter by letter before you rely on it.</span></> : null}
            {m.email_agrees === true ? <><br /><span className="sub" style={{ fontSize: 13 }}>The email printed on the picture agrees.</span></> : null}
            {m.email_agrees === false ? <><br /><span className="sub" style={{ fontSize: 13 }}><b>The email printed on the picture ({m.email_on_picture}) is different.</b> Either the AI misread it or the text on the picture was edited. Check the picture yourself.</span></> : null}
            <br /><span className="sub" style={{ fontSize: 13 }}>It shows whose viewing the copy came from, not who passed it on afterwards.</span>
          </div>)}
        </div> : null}
      </div>
      <h2 style={{ marginTop: 28 }}>2. Or find the hidden mark</h2>
      <p className="sub">If the visible text was cropped or painted out, upload the copy instead. Every time a recipient opens one of your <b>pictures</b> in a browser, SECUREX also builds a faint pattern into it that is unique to that viewing. You cannot see it, but it survives a screenshot, a re-save and a small crop. Your browser looks for each viewer's pattern in the copy. The picture is checked on this device and is not uploaded.</p>
      {files.length === 0 ? <div className="card"><p>You have not shared any pictures yet. Only pictures opened in a browser carry the mark.</p><p><Link href="/protect">Protect a picture</Link></p></div> : <div className="card">
        <label htmlFor="f" style={{ display: 'block', marginBottom: 6 }}>Which of your pictures is it a copy of?</label>
        <select id="f" value={fileId} onChange={e => { setFileId(e.target.value); setOut(null); setErr(''); }} disabled={busy}>
          {files.map(f => <option key={f.id} value={f.id}>{f.file_name} · {new Date(f.created_at).toLocaleDateString()}</option>)}
        </select>
        <label htmlFor="u" style={{ display: 'block', marginTop: 14, marginBottom: 6 }}>The leaked copy</label>
        <input id="u" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || !fileId} onChange={e => { const f = e.target.files?.[0]; if (f) run(f); e.target.value = ''; }} />
        <p className="sub" style={{ fontSize: 13 }}>For the best result, crop the copy to just the picture (no phone frame or page around it) and use the largest version you have. A screenshot is fine.</p>
      </div>}
      {busy ? <p className="sub" role="status">{note}</p> : null}
      {err ? <p className="err" role="alert">{err}</p> : null}
      {thumb && out ? <p><img src={thumb} alt="The picture you checked" style={{ maxWidth: 220, maxHeight: 160, borderRadius: 10, border: '1px solid var(--line)' }} /></p> : null}
      {out?.viewings === 0 ? <div className="notice warn"><b>Nobody has opened this picture yet.</b><br />The mark is created at the moment someone views it, so there is nothing to compare with.</div> : null}
      {out?.verdict === 'match' && out.who ? <div className="notice" style={{ borderColor: 'var(--ok)', background: 'rgba(60,200,120,.08)' }}>
        <b>Match: this copy came from the viewing by {out.who.email}</b><br />
        Opened {new Date(out.who.at).toLocaleString()} · trace code {out.who.id}.
        <br /><span className="sub" style={{ fontSize: 13 }}>Confidence: very high ({out.z!.toFixed(0)} against a chance level of about 5). This tells you whose viewing the picture came from. It does not tell you who passed it on afterwards.</span>
      </div> : null}
      {out?.verdict === 'possible' && out.who ? <div className="notice warn">
        <b>Possible match: {out.who.email}</b> (opened {new Date(out.who.at).toLocaleString()}, trace code {out.who.id}).<br />
        <span className="sub" style={{ fontSize: 13 }}>The pattern is weak, usually because the copy is small, heavily cropped or compressed. Treat this as a lead, not a finding. Try a larger or tighter-cropped copy if you have one.</span>
      </div> : null}
      {out && out.viewings > 0 && out.verdict === 'none' ? <div className="notice warn">
        <b>No match found among {out.viewings} {out.viewings === 1 ? 'viewing' : 'viewings'}.</b><br />
        <span className="sub" style={{ fontSize: 13 }}>This does not clear anyone. The mark cannot be read if the copy is a photo of a screen, a hard crop, a very small image, almost pure black or white, from a different file, or was made by someone who knew how to remove it.</span>
      </div> : null}
      <h2 style={{ marginTop: 32 }}>What this can and cannot do</h2>
      <ul className="sub">
        <li>It works on pictures opened in a web browser. Videos, PDFs and files opened in the Android app carry only the visible watermark.</li>
        <li>It is evidence of which viewing a picture came from, found by a statistical test ({Z_MATCH}+ is a match, {Z_POSSIBLE}-{Z_MATCH} is a lead). It is not proof that would stand alone in court.</li>
        <li>A determined person with technical skill can weaken or remove it, and a photo taken of a screen usually destroys it.</li>
        <li>Rotating this project's Supabase service-role key changes how marks are generated, so pictures viewed before the change can no longer be traced.</li>
      </ul>
      <p><Link href="/guide#trace">Step-by-step instructions</Link> · <Link href="/dashboard">Back to the dashboard</Link></p>
    </section></div>
  );
}
