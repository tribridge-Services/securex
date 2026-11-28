import React, {useEffect, useState} from 'react';
import {Alert, Text, View} from 'react-native';
import {supabase} from '../supabase';
import {Btn, Card, Chip, Screen, T, useApp} from '../ui';
import {api, friendly} from '../api';
import {describeEvent} from '../labels';

export default function Activity() {
  const {p} = useApp();
  const [tab, setTab] = useState('Activity');
  const [logs, setLogs] = useState<any[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const load = async () => {
    const a = await supabase.from('access_logs').select('id,event,result,created_at').order('created_at', {ascending: false}).limit(100);
    if (a.error) setErr(friendly(a.error)); else setLogs(a.data ?? []);
    const n = await supabase.from('notifications').select('id,kind,body,file_id,read_at,created_at').order('created_at', {ascending: false}).limit(50);
    if (!n.error) setNotes(n.data ?? []);
    await supabase.from('notifications').update({read_at: new Date().toISOString()}).is('read_at', null);
  };
  useEffect(() => { load(); }, []);
  const takeBack = (fileId: string) => Alert.alert('Take back access?', 'Everyone with access to this file will lose it right away.', [
    {text: 'Cancel', style: 'cancel'},
    {text: 'Take back', style: 'destructive', onPress: () => api('revoke', {file_id: fileId}).then(load).catch(e => setErr(friendly(e)))},
  ]);
  return (
    <Screen title="Activity">
      <View style={{flexDirection: 'row'}}>{['Activity', 'Notifications'].map(t => <Chip key={t} label={t} on={tab === t} onPress={() => setTab(t)} />)}</View>
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}
      {tab === 'Activity' ? (logs.length === 0 ? <T sub style={{marginTop: 12}}>No activity yet.</T> :
        logs.map(l => <Card key={l.id} style={{padding: 12}}><T>{describeEvent(l)}</T><T sub size={12}>{new Date(l.created_at).toLocaleString()}</T></Card>)) :
        (notes.length === 0 ? <T sub style={{marginTop: 12}}>No notifications.</T> : notes.map(n => (
          <Card key={n.id} style={{padding: 12, borderColor: n.read_at ? p.line : p.electric}}>
            <T>{n.body}</T><T sub size={12}>{new Date(n.created_at).toLocaleString()}</T>
            {n.kind === 'capture' && n.file_id ? <Btn kind="danger" label="Take back access" onPress={() => takeBack(n.file_id)} /> : null}
          </Card>)))}
    </Screen>
  );
}
