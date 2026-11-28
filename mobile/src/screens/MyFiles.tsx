import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Alert, Text, View} from 'react-native';
import {supabase} from '../supabase';
import {Badge, Btn, Card, Chip, Field, Screen, T, useApp} from '../ui';
import {api, friendly} from '../api';
import {completePending} from '../pending';
import {prettyType, statusOf} from '../labels';
import {ReceivedList} from './Received';

const TABS = ['All', 'Active', 'Revoked', 'Expired', 'View once', 'Received'];
const SORTS: [string, string][] = [['new', 'Newest'], ['old', 'Oldest'], ['name', 'Name']];

export default function MyFiles() {
  const {p, nav, session} = useApp();
  const [tab, setTab] = useState('All');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('new');
  const [files, setFiles] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const {data, error} = await supabase.from('secure_files')
      .select('id,share_id,file_name,mime_type,size_bytes,status,expires_at,max_views,created_at,audience,file_recipients(email,status,views_used)')
      .eq('owner_id', session.user.id).eq('upload_state', 'ready').neq('status', 'deleted').order('created_at', {ascending: false});
    if (error) setErr(friendly(error)); else {setErr(''); setFiles(data ?? []);}
  }, [session.user.id]);
  useEffect(() => { load(); completePending().then(n => n && load()); }, [load]);

  const rows = useMemo(() => {
    let r = (files ?? []).map(f => ({...f, st: statusOf(f)}));
    if (tab === 'Active') r = r.filter(f => f.st === 'active');
    else if (tab === 'Revoked') r = r.filter(f => f.st === 'revoked');
    else if (tab === 'Expired') r = r.filter(f => f.st === 'expired');
    else if (tab === 'View once') r = r.filter(f => f.max_views === 1);
    const s = q.trim().toLowerCase();
    if (s) r = r.filter(f => f.file_name.toLowerCase().includes(s) || f.file_recipients.some((x: any) => x.email.includes(s)));
    r.sort((a, b) => sort === 'name' ? a.file_name.localeCompare(b.file_name) : sort === 'old' ? +new Date(a.created_at) - +new Date(b.created_at) : +new Date(b.created_at) - +new Date(a.created_at));
    return r;
  }, [files, tab, q, sort]);

  const takeBack = (f: any) => Alert.alert(
    'Take back access?',
    `Everyone you shared "${f.file_name}" with will lose access right away. This cannot erase anything they already saw, copied or recorded.`,
    [{text: 'Cancel', style: 'cancel'}, {text: 'Take back', style: 'destructive', onPress: async () => {
      if (busy) return;
      setBusy(f.id);
      try { await api('revoke', {file_id: f.id}); await load(); } catch (e) { setErr(friendly(e)); }
      setBusy('');
    }}],
  );

  return (
    <Screen title="My Files">
      <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>{TABS.map(t => <Chip key={t} label={t} on={tab === t} onPress={() => setTab(t)} />)}</View>
      <Field placeholder="Search by file name or recipient" value={q} onChangeText={setQ} />
      {tab !== 'Received' ? <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>{SORTS.map(([k, l]) => <Chip key={k} label={l} on={sort === k} onPress={() => setSort(k)} />)}</View> : null}
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}
      {tab === 'Received' ? <ReceivedList q={q} /> : files === null ? <T sub style={{marginTop: 12}}>Loading…</T> : rows.length === 0 ? <T sub style={{marginTop: 12}}>Nothing here yet.</T> :
        rows.map(f => {
          const views = f.file_recipients.reduce((n: number, r: any) => n + r.views_used, 0);
          const color = f.st === 'active' ? p.ok : f.st === 'revoked' ? p.danger : p.warn;
          return (
            <Card key={f.id}>
              <T bold>{f.file_name}</T>
              <T sub size={13}>{prettyType(f.mime_type)}</T>
              <T sub size={13} style={{marginTop: 4}}>To: {f.audience === 'sender_only' ? 'Only me' : f.file_recipients.map((r: any) => r.email).join(', ')}</T>
              <T sub size={13}>Shared {new Date(f.created_at).toLocaleDateString()} · {views} {views === 1 ? 'view' : 'views'}</T>
              <View style={{marginTop: 8}}><Badge label={f.st.toUpperCase()} color={color} /></View>
              <Btn kind="ghost" label="Details" onPress={() => nav('filedetail', {id: f.id})} />
              {f.st === 'active' ? <Btn kind="danger" label="TAKE BACK" busy={busy === f.id} onPress={() => takeBack(f)} /> : null}
            </Card>
          );
        })}
    </Screen>
  );
}
