import React, {useEffect, useState} from 'react';
import {Linking, Pressable, View} from 'react-native';
import {Badge, Card, Screen, T, useApp} from '../ui';
import {api, friendly} from '../api';
import {WEB_HOST} from '../config';
import {prettyType, statusOf} from '../labels';

export function ReceivedList({q = ''}: {q?: string}) {
  const {p, nav} = useApp();
  const [items, setItems] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('list_received').then(r => setItems(r.items)).catch(e => setErr(friendly(e))); }, []);
  if (err) return <T style={{color: p.danger, marginTop: 12}}>{err}</T>;
  if (!items) return <T sub style={{marginTop: 12}}>Loading…</T>;
  const rows = items.filter(f => f.file_name.toLowerCase().includes(q.toLowerCase()));
  if (!rows.length) return <T sub style={{marginTop: 12}}>No files have been shared with you yet. A file appears here when it is sent to the email address you are signed in with.</T>;
  return (<>{rows.map(f => {
    const st = f.my_status === 'revoked' ? 'revoked' : statusOf(f);
    const color = st === 'active' ? p.ok : st === 'revoked' ? p.danger : p.warn;
    const web = f.delivery === 'web';
    const openable = st === 'active' && (!web || f.web_ready);
    const body = (
      <Card>
        <T bold>{f.file_name}</T>
        <T sub size={13}>From {f.sender_first_name ?? 'a SECUREX user'} · {prettyType(f.mime_type)}</T>
        {web && openable ? <T sub size={12} style={{marginTop: 4}}>Tap to open it in your browser. You sign in there with this same email.</T> : null}
        {web && st === 'active' && !f.web_ready ? <T sub size={12} style={{marginTop: 4}}>This file was sent before sign-in delivery existed and cannot be opened. Ask the sender to send it again.</T> : null}
        <View style={{marginTop: 8}}><Badge label={st.toUpperCase()} color={color} /></View>
      </Card>
    );
    if (!openable) return <View key={f.id}>{body}</View>;
    return (
      <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={`Open ${f.file_name}`}
        onPress={() => web ? Linking.openURL(`https://${WEB_HOST}/w/${f.share_id}`).catch(() => setErr('Could not open the browser.')) : nav('viewer', {shareId: f.share_id})}>{body}</Pressable>
    );
  })}</>);
}

export default function Received() {
  return <Screen title="Received Files"><ReceivedList /></Screen>;
}
