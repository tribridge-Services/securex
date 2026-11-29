import React, {useEffect, useState} from 'react';
import {Pressable, View} from 'react-native';
import {Badge, Card, Screen, T, useApp} from '../ui';
import {api, friendly} from '../api';
import {prettyType, statusOf} from '../labels';

export function ReceivedList({q = ''}: {q?: string}) {
  const {p, nav} = useApp();
  const [items, setItems] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('list_received').then(r => setItems(r.items)).catch(e => setErr(friendly(e))); }, []);
  if (err) return <T style={{color: p.danger, marginTop: 12}}>{err}</T>;
  if (!items) return <T sub style={{marginTop: 12}}>Loading…</T>;
  const rows = items.filter(f => f.file_name.toLowerCase().includes(q.toLowerCase()));
  if (!rows.length) return <T sub style={{marginTop: 12}}>No files have been shared with you yet.</T>;
  return (<>{rows.map(f => {
    const st = f.my_status === 'revoked' ? 'revoked' : statusOf(f);
    const color = st === 'active' ? p.ok : st === 'revoked' ? p.danger : p.warn;
    const body = (
      <Card>
        <T bold>{f.file_name}</T>
        <T sub size={13}>From {f.sender_first_name ?? 'a SECUREX user'} · {prettyType(f.mime_type)}</T>
        {f.delivery === 'web' ? <T sub size={12} style={{marginTop: 4}}>Browser link: open the link you were sent in your web browser.</T> : null}
        <View style={{marginTop: 8}}><Badge label={st.toUpperCase()} color={color} /></View>
      </Card>
    );
    return f.delivery === 'web' ? <View key={f.id}>{body}</View> : (
      <Pressable key={f.id} accessibilityRole="button" onPress={() => nav('viewer', {shareId: f.share_id})}>{body}</Pressable>
    );
  })}</>);
}

export default function Received() {
  return <Screen title="Received Files"><ReceivedList /></Screen>;
}
