'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, supabase } from '@/lib/supabase';

export default function Admin() {
  const r = useRouter();
  const [ok, setOk] = useState<boolean | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [maxMb, setMaxMb] = useState('50');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async (query = '') => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return r.replace('/signin');
    try {
      setStats(await api('admin_stats'));
      setUsers((await api('admin_users', { q: query })).items);
      setReports((await api('admin_reports')).items);
      setEvents((await api('admin_events')).items);
      const c = (await api('admin_config_get')).items.find((x: any) => x.key === 'max_file_mb');
      if (c) setMaxMb(String(c.value));
      setOk(true);
    } catch { setOk(false); }
  }, [r]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<any>) => { setMsg(''); try { await fn(); await load(q); } catch (e: any) { setMsg(e.message); } };

  if (ok === null) return <div className="wrap"><section><p className="sub">Loading…</p></section></div>;
  if (!ok) return <div className="wrap"><section><h1 style={{ fontSize: 30 }}>Not authorised</h1><p className="sub">This area is for SECUREX administrators only.</p></section></div>;
  return (
    <div className="wrap"><section>
      <p className="eyebrow">Administration</p><h1 style={{ fontSize: 34 }}>Admin console</h1>
      <div className="grid">{[['Users', stats.users], ['Suspended', stats.suspended], ['Files', stats.files], ['Active shares', stats.active], ['Revoked', stats.revoked], ['Storage (MB)', Math.round(stats.storage_bytes / 1048576)], ['Open reports', stats.open_reports], ['Denied (24h)', stats.denied_24h]].map(([l, v]) =>
        <div className="card" key={l as string}><h2 style={{ color: 'var(--electric)', margin: 0 }}>{v}</h2><p className="sub">{l}</p></div>)}</div>
      <p>Service health: database <b className={stats.health.database ? 'ok' : 'err'}>{stats.health.database ? 'OK' : 'DOWN'}</b> · storage <b className={stats.health.storage ? 'ok' : 'err'}>{stats.health.storage ? 'OK' : 'DOWN'}</b></p>
      {msg ? <p className="err">{msg}</p> : null}

      <h2 style={{ marginTop: 28 }}>Users</h2>
      <div className="row"><input type="search" placeholder="Search by email" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 320 }} /><button className="btn ghost small" onClick={() => load(q)}>Search</button></div>
      <div className="scroll"><table><thead><tr><th>Email</th><th>Name</th><th>Created</th><th>Status</th><th></th></tr></thead><tbody>
        {users.map(u => <tr key={u.id}><td>{u.email}{u.is_admin ? ' (admin)' : ''}</td><td>{u.first_name} {u.last_name}</td><td>{new Date(u.created_at).toLocaleDateString()}</td><td>{u.suspended ? 'Suspended' : 'Active'}</td>
          <td>{u.is_admin ? null : <button className={`btn small ${u.suspended ? 'ghost' : 'danger'}`} onClick={() => act(() => api('admin_suspend', { user_id: u.id, suspended: !u.suspended }))}>{u.suspended ? 'Unsuspend' : 'Suspend'}</button>}</td></tr>)}</tbody></table></div>

      <h2 style={{ marginTop: 28 }}>Abuse reports</h2>
      <div className="card">{reports.length === 0 ? <p className="sub">No reports.</p> : reports.map(x => <p key={x.id}>{x.reason} <span className="sub">· {new Date(x.created_at).toLocaleString()} · {x.status}</span> {x.status === 'open' ? <button className="btn ghost small" onClick={() => act(() => api('admin_resolve_report', { id: x.id }))}>Resolve</button> : null}</p>)}</div>

      <h2 style={{ marginTop: 28 }}>Security events</h2>
      <div className="card">{events.length === 0 ? <p className="sub">Nothing to review.</p> : events.slice(0, 30).map(e => <p key={e.id}>{e.event} <span className="sub">· {e.result} · {new Date(e.created_at).toLocaleString()}</span></p>)}</div>

      <h2 style={{ marginTop: 28 }}>Application configuration</h2>
      <div className="card"><label htmlFor="mb">Maximum file size (MB, up to 50 on the free tier)</label>
        <div className="row"><input id="mb" type="text" inputMode="numeric" value={maxMb} onChange={e => setMaxMb(e.target.value)} style={{ maxWidth: 120 }} />
          <button className="btn small" onClick={() => act(() => api('admin_config_set', { key: 'max_file_mb', value: Number(maxMb) }))}>Save</button></div></div>
    </section></div>
  );
}
