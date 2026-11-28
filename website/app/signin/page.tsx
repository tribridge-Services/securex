'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function SignIn() {
  const r = useRouter();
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
    const res = sent ? await supabase.auth.verifyOtp({ email: addr, token: code.trim(), type: 'email' }) : await supabase.auth.signInWithOtp({ email: addr, options: { shouldCreateUser: true } });
    setBusy(false);
    if (res.error) return setErr(/expired|invalid/i.test(res.error.message) ? 'That code is wrong or has expired. Request a new one.' : res.error.message);
    if (sent) r.push('/dashboard'); else setSent(true);
  }
  return (
    <div className="wrap"><section style={{ maxWidth: 420 }}>
      <p className="eyebrow">Sign in</p><h1 style={{ fontSize: 34 }}>Welcome back</h1>
      <form onSubmit={go} className="card">
        {!sent ? <>
          <label htmlFor="e">Email address</label>
          <input id="e" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
        </> : <>
          <p className="sub">Enter the code we emailed to {addr}.</p>
          <label htmlFor="c">Code</label>
          <input id="c" type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} required />
        </>}
        <div className="row"><button className="btn" disabled={busy || (!sent && !addr.includes('@')) || (sent && code.trim().length < 6)}>{busy ? 'Please wait…' : sent ? 'Verify and continue' : 'Send sign-in code'}</button>
          {sent ? <button type="button" className="btn ghost" onClick={() => { setSent(false); setCode(''); }}>Different email</button> : null}</div>
        {err ? <p className="err">{err}</p> : null}
      </form>
      <p className="sub" style={{ fontSize: 13 }}>Protecting new files happens in the Android app, where your keys live. This site manages shares you have already created.</p>
    </section></div>
  );
}
