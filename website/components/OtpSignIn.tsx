'use client';
import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

// Email one-time-code sign-in. The parent page listens to auth state, so nothing navigates away.
export default function OtpSignIn({ hint, client }: { hint?: string; client?: SupabaseClient }) {
  const sb = client ?? supabase;
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const addr = email.trim().toLowerCase();
  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr('');
    const res = sent ? await sb.auth.verifyOtp({ email: addr, token: code.trim(), type: 'email' }) : await sb.auth.signInWithOtp({ email: addr, options: { shouldCreateUser: true } });
    setBusy(false);
    if (res.error) return setErr(/expired|invalid/i.test(res.error.message) ? 'That code is wrong or has expired. Request a new one.' : /rate|limit/i.test(res.error.message) ? 'Too many codes requested. Wait a few minutes and try again.' : 'The code could not be sent right now. Try again in a minute.');
    if (!sent) setSent(true);
  }
  return (
    <form onSubmit={go} className="card" style={{ textAlign: 'left' }}>
      {hint ? <p className="sub">{hint}</p> : null}
      {!sent ? <>
        <label htmlFor="oe">Email address</label>
        <input id="oe" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
      </> : <>
        <p className="sub">Enter the code we emailed to {addr}.</p>
        <label htmlFor="oc">Code</label>
        <input id="oc" type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} required />
      </>}
      <div className="row">
        <button className="btn" disabled={busy || (!sent && !addr.includes('@')) || (sent && code.trim().length < 6)}>{busy ? 'Please wait…' : sent ? 'Verify and continue' : 'Send sign-in code'}</button>
        {sent ? <button type="button" className="btn ghost" onClick={() => { setSent(false); setCode(''); }}>Different email</button> : null}
      </div>
      {err ? <p className="err">{err}</p> : null}
    </form>
  );
}
