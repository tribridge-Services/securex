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
};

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

  useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { go.current('/signin'); return; }
      const q = await supabase.from('secure_files').select('id,file_name,mime_type,created_at').eq('owner_id', data.session.user.id).eq('upload_state', 'ready').neq('status', 'deleted').like('mime_type', 'image/%').order('created_at', { ascending: false });
      if (!live) return;
      setFiles(q.data ?? []); if (q.data?.length) setFileId(q.data[0].id);
    })();
    return () => { live = false; };
  }, []);
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);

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
      <p className="sub">Every time a recipient opens one of your pictures in a browser, SECUREX builds a faint pattern into it that is unique to that viewing. You cannot see it, but it survives a screenshot, a re-save and a small crop. Upload the copy you found, and your browser looks for each viewer's pattern in it. The picture is checked on this device and is not uploaded.</p>
      {files.length === 0 ? <div className="card"><p>You have not shared any pictures yet. Only pictures opened in a browser carry the mark.</p><p><Link href="/protect">Protect a picture</Link></p></div> : <div className="card">
        <label htmlFor="f">Which of your pictures is it a copy of?</label>
        <select id="f" value={fileId} onChange={e => { setFileId(e.target.value); setOut(null); setErr(''); }} disabled={busy}>
          {files.map(f => <option key={f.id} value={f.id}>{f.file_name} · {new Date(f.created_at).toLocaleDateString()}</option>)}
        </select>
        <label htmlFor="u" style={{ marginTop: 14 }}>The leaked copy</label>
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
