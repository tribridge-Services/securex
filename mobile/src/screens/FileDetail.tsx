import React, {useCallback, useEffect, useState} from 'react';
import {Alert, Share, Switch, Text, View} from 'react-native';
import {supabase} from '../supabase';
import {Badge, Btn, Card, Chip, Field, Screen, T, useApp} from '../ui';
import {api, friendly} from '../api';
import {WEB_HOST} from '../config';
import {describeEvent, prettySize, prettyType, statusOf} from '../labels';

const EXT = [{l: '+1 day', ms: 864e5}, {l: '+7 days', ms: 6048e5}, {l: '+30 days', ms: 2592e6}, {l: 'No expiry', ms: -1}];

export default function FileDetail({id}: {id: string}) {
  const {p, back, profile} = useApp();
  const [f, setF] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const {data, error} = await supabase.from('secure_files').select('*, file_recipients(email,status,views_used,recipient_id)').eq('id', id).single();
    if (error || !data) return setErr(friendly(error ?? 'not_found'));
    setF(data); setLimit(data.max_views ? String(data.max_views) : '');
    const l = await supabase.from('access_logs').select('id,event,result,created_at').eq('file_id', id).order('created_at', {ascending: false}).limit(20);
    setLogs(l.data ?? []);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<any>) => {
    if (busy) return;
    setBusy(true); setErr('');
    try { await fn(); await load(); } catch (e) { setErr(friendly(e)); }
    setBusy(false);
  };
  const confirm = (title: string, msg: string, label: string, fn: () => Promise<any>) =>
    Alert.alert(title, msg, [{text: 'Cancel', style: 'cancel'}, {text: label, style: 'destructive', onPress: () => act(fn)}]);

  if (!f) return <Screen title="File details">{err ? <Text style={{color: p.danger}}>{err}</Text> : <T sub>Loading…</T>}</Screen>;
  const st = statusOf(f);
  const color = st === 'active' ? p.ok : st === 'revoked' ? p.danger : p.warn;
  const note = f.delivery === 'web'
    ? `${profile.first_name} sent you a protected file on SECUREX (${f.file_name}).\n1. Open https://${WEB_HOST}\n2. Type your email address and tap "Send sign-in code"\n3. Enter the code that arrives in your email\n4. Open "Received files" and tap the file.`
    : `${profile.first_name} sent you a protected PDF on SECUREX (${f.file_name}). Open the SECUREX app, sign in with your email (a code is emailed to you) and open it from Received Files.`;
  const extend = (ms: number) => act(() => api('update_share', {
    file_id: f.id, expires_at: ms < 0 ? null : new Date(Math.max(Date.now(), f.expires_at ? +new Date(f.expires_at) : 0) + ms).toISOString(),
  }));
  return (
    <Screen title="File details">
      <Card>
        <T bold size={17}>{f.file_name}</T>
        <T sub>{prettyType(f.mime_type)} · {prettySize(f.size_bytes)}</T>
        <T sub size={13} style={{marginTop: 4}}>Share ID {f.share_id}</T>
        <T sub size={13}>Expires: {f.expires_at ? new Date(f.expires_at).toLocaleString() : 'never'}</T>
        <T sub size={13}>Views per person: {f.max_views ?? 'unlimited'}</T>
        <T sub size={13}>Opens in: {f.delivery === 'web' ? 'a web browser, after signing in with their email' : 'the SECUREX app only'}</T>
        <View style={{marginTop: 8}}><Badge label={st.toUpperCase()} color={color} /></View>
      </Card>

      <T bold style={{marginTop: 20}}>Recipients</T>
      {f.audience === 'sender_only' ? <T sub>Only you can open this file.</T> : f.file_recipients.map((r: any) => (
        <Card key={r.email} style={{padding: 12}}>
          <T>{r.email}</T>
          <T sub size={13}>{r.status === 'pending_key' ? 'Waiting for the recipient to join SECUREX' : r.status} · {r.views_used} {r.views_used === 1 ? 'view' : 'views'}</T>
          {st === 'active' && r.status !== 'revoked' && r.recipient_id ? <Btn kind="ghost" label={`Revoke ${r.email}`} disabled={busy}
            onPress={() => confirm('Revoke this person?', `${r.email} will lose access to this file.`, 'Revoke', () => api('revoke', {file_id: f.id, recipient_id: r.recipient_id}))} /> : null}
        </Card>
      ))}

      {f.status === 'active' ? (<>
        <T bold style={{marginTop: 20}}>Extend expiration</T>
        <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>{EXT.map(x => <Chip key={x.l} label={x.l} on={false} onPress={() => extend(x.ms)} />)}</View>
        <T bold style={{marginTop: 20}}>Edit permissions</T>
        <Field placeholder="Views per person (empty = unlimited)" keyboardType="number-pad" value={limit} onChangeText={setLimit} />
        <Btn kind="ghost" label="Save view limit" busy={busy} onPress={() => act(() => api('update_share', {file_id: f.id, max_views: limit.trim() ? parseInt(limit, 10) : null}))} />
        <Card><View style={{flexDirection: 'row', alignItems: 'center'}}>
          <T style={{flex: 1}}>Block screenshots and recording</T>
          <Switch value={f.block_capture} onValueChange={v => act(() => api('update_share', {file_id: f.id, block_capture: v}))} />
        </View></Card>
        {f.audience === 'listed' ? (<>
          <T bold style={{marginTop: 20}}>How they open it</T>
          <Card><T sub size={13}>{f.delivery === 'web'
            ? `There is no link. They go to ${WEB_HOST}, sign in with the email address you listed (a one-time code is emailed to them) and open the file from Received files.`
            : 'There is no link. They open the SECUREX app, sign in with the email address you listed and open the file from Received Files.'}</T></Card>
          <Btn kind="ghost" label="Share instructions" onPress={() => Share.share({message: note})} />
        </>) : null}
        <Btn kind="danger" label="TAKE BACK (revoke everyone)" busy={busy}
          onPress={() => confirm('Take back access?', 'Everyone loses access right away. This cannot erase what they already saw or copied.', 'Take back', () => api('revoke', {file_id: f.id}))} />
      </>) : null}

      <Btn kind="ghost" label="Delete this share" disabled={busy}
        onPress={() => confirm('Delete this share?', 'The encrypted file and its access records are removed for good.', 'Delete', async () => { await api('delete_share', {file_id: f.id}); back(); })} />
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}

      <T bold style={{marginTop: 24}}>Activity for this file</T>
      {logs.length === 0 ? <T sub>No activity yet.</T> : logs.map(l => <T key={l.id} sub size={13} style={{marginTop: 6}}>{describeEvent(l)} · {new Date(l.created_at).toLocaleString()}</T>)}
    </Screen>
  );
}
