'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, supabase } from '@/lib/supabase';
import ReceivedList from '@/components/ReceivedList';

const EV: Record<string, string> = { file_protected: 'File protected', file_shared: 'File shared', recipient_authenticated: 'Recipient authenticated', open_attempt: 'File opened', access_denied: 'Access denied', access_revoked: 'Access revoked', allowance_exhausted: 'Viewing allowance exhausted', screenshot_detected: 'Screenshot detected', permissions_updated: 'Permissions updated', share_deleted: 'Share deleted' };

export default function Dashboard() {
  const r = useRouter();
  const [uid, setUid] = useState('');
  const [profile, setProfile] = useState<any>(null);
  const [stats, setStats] = useState<any>(null);
  const [files, setFiles] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return r.replace('/signin');
    setUid(data.session.user.id);
    setProfile((await supabase.from('profiles').select('first_name,last_name,email,created_at').eq('id', data.session.user.id).single()).data);
    setStats((await supabase.rpc('my_dashboard_stats')).data);
    setFiles((await supabase.from('secure_files').select('id,file_name,status,expires_at,max_views,created_at,file_recipients(email,status,views_used)').eq('owner_id', data.session.user.id).eq('upload_state', 'ready').neq('status', 'deleted').order('created_at', { ascending: false })).data ?? []);
    setLogs((await supabase.from('access_logs').select('id,event,result,created_at').order('created_at', { ascending: false }).limit(15)).data ?? []);
  }, [r]);
  useEffect(() => { load(); }, [load]);

  async function takeBack(f: any) {
    if (busy || !confirm(`Take back access to "${f.file_name}"? This cannot erase what recipients already saw or copied.`)) return;
    setBusy(f.id); setErr('');
    try { await api('revoke', { file_id: f.id }); await load(); } catch (e: any) { setErr(e.message); }
    setBusy('');
  }
  async function extend(f: any) {
    if (busy) return;
    setBusy(f.id); setErr('');
    try { await api('update_share', { file_id: f.id, expires_at: new Date(Math.max(Date.now(), f.expires_at ? +new Date(f.expires_at) : 0) + 7 * 864e5).toISOString() }); await load(); } catch (e: any) { setErr(e.message); }
    setBusy('');
  }
  async function removeShare(f: any) {
    if (busy || !confirm(`Delete "${f.file_name}" and its access records for good?`)) return;
    setBusy(f.id); setErr('');
    try { await api('delete_share', { file_id: f.id }); await load(); } catch (e: any) { setErr(e.message); }
    setBusy('');
  }
  async function del() {
    if (!confirm('Delete your account and all your shares permanently?') || !confirm('This cannot be undone. Delete forever?')) return;
    try { await api('delete_account'); await supabase.auth.signOut(); r.replace('/'); } catch (e: any) { setErr(e.message); }
  }
  if (!profile) return <div className="wrap"><section><p className="sub">Loading…</p></section></div>;
  const st = (f: any) => (f.status === 'active' && f.expires_at && new Date(f.expires_at) <= new Date() ? 'expired' : f.status);
  return (
    <div className="wrap"><section>
      <p className="eyebrow">Dashboard</p><h1 style={{ fontSize: 34 }}>Welcome, {profile.first_name || profile.email}</h1>
      <div className="grid">{[['Protected files', stats?.files], ['Active shares', stats?.active], ['Revoked', stats?.revoked], ['Total views', stats?.views]].map(([l, v]) =>
        <div className="card" key={l as string}><h2 style={{ color: 'var(--electric)', margin: 0 }}>{v ?? '–'}</h2><p className="sub">{l}</p></div>)}</div>
      <p className="sub">Protect a new file <Link href="/protect">on the web</Link> or in the Android app. <Link href="/how-it-works">Get the app</Link></p>
      <div className="sx-tools">
        <div className="card"><h3>Trace a leak</h3><p className="sub">Found a copy of one of your pictures somewhere? Upload it and find out which viewing it came from.</p><Link className="btn" href="/trace">Trace a leak</Link></div>
        <div className="card"><h3>Guide</h3><p className="sub">Every feature and procedure, step by step: sending, receiving, taking back, tracing.</p><Link className="btn ghost" href="/guide">Open the guide</Link></div>
      </div>
      {err ? <p className="err">{err}</p> : null}
      <h2 style={{ marginTop: 32 }}>My shared files</h2>
      <div className="scroll"><table><thead><tr><th>File</th><th>Recipients</th><th>Shared</th><th>Views</th><th>Status</th><th></th></tr></thead><tbody>
        {files.length === 0 ? <tr><td colSpan={6} className="sub">No shares yet.</td></tr> : files.map(f => {
          const s = st(f); const c = s === 'active' ? 'var(--ok)' : s === 'revoked' ? 'var(--danger)' : 'var(--warn)';
          return <tr key={f.id}><td>{f.file_name}</td><td>{f.file_recipients.map((x: any) => x.email).join(', ') || 'Only me'}</td><td>{new Date(f.created_at).toLocaleDateString()}</td>
            <td>{f.file_recipients.reduce((n: number, x: any) => n + x.views_used, 0)}</td><td><span className="badge" style={{ color: c, borderColor: c }}>{s.toUpperCase()}</span></td>
            <td><div className="row" style={{ margin: 0 }}>{s !== 'revoked' ? <button className="btn ghost small" disabled={busy === f.id} onClick={() => extend(f)}>+7 days</button> : null}{s === 'active' ? <button className="btn danger small" disabled={busy === f.id} onClick={() => takeBack(f)}>Take back</button> : null}<button className="btn ghost small" disabled={busy === f.id} onClick={() => removeShare(f)}>Delete</button></div></td></tr>;
        })}</tbody></table></div>
      <h2 style={{ marginTop: 32 }}>Received files</h2>
      <ReceivedList limit={3} />
      <h2 style={{ marginTop: 32 }}>Recent activity</h2>
      <div className="card">{logs.length === 0 ? <p className="sub">Nothing yet.</p> : logs.map(l => <p key={l.id}>{EV[l.event] ?? l.event}{l.result && l.result !== 'ok' ? ` (${l.result})` : ''} <span className="sub">· {new Date(l.created_at).toLocaleString()}</span></p>)}</div>
      <h2 style={{ marginTop: 32 }}>Account</h2>
      <div className="card"><p>{profile.email}</p><p className="sub">User ID {uid} · Created {new Date(profile.created_at).toLocaleDateString()}</p>
        <div className="row"><button className="btn ghost" onClick={async () => { await supabase.auth.signOut(); r.replace('/'); }}>Sign out</button>
          <button className="btn ghost" onClick={async () => { await supabase.auth.signOut({ scope: 'others' }); setErr('Other sessions signed out.'); }}>Sign out other devices</button>
          <button className="btn danger" onClick={del}>Delete account</button></div></div>
    </section></div>
  );
}
