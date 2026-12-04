import React, {useEffect, useState} from 'react';
import {Linking, Text, View} from 'react-native';
import {supabase} from '../supabase';
import {Btn, Card, Screen, T, useApp} from '../ui';
import {describeEvent} from '../labels';
import {completePending} from '../pending';
import {WEB_HOST} from '../config';

export default function Home() {
  const {p, nav, profile} = useApp();
  const [s, setS] = useState<any>(null);
  const [recent, setRecent] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [err, setErr] = useState('');
  useEffect(() => {
    completePending();
    (async () => {
      const a = await supabase.rpc('my_dashboard_stats');
      if (a.error) setErr(a.error.message); else setS(a.data);
      const b = await supabase.from('access_logs').select('id,event,result,created_at').order('created_at', {ascending: false}).limit(5);
      if (!b.error) setRecent(b.data ?? []);
      const c = await supabase.from('notifications').select('id', {count: 'exact', head: true}).is('read_at', null);
      setUnread(c.count ?? 0);
    })();
  }, []);
  const Tile = ({label, v}: {label: string; v?: number}) => (
    <View style={{flexGrow: 1, flexBasis: '45%', backgroundColor: p.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: p.line}}>
      <Text style={{color: p.electric, fontSize: 26, fontWeight: '700'}}>{v ?? '–'}</Text>
      <Text style={{color: p.sub, marginTop: 2}}>{label}</Text>
    </View>
  );
  return (
    <Screen>
      <T size={24} bold>Welcome, {profile.first_name}</T>
      <Btn label="Protect a File" onPress={() => nav('protect')} />
      <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16}}>
        <Tile label="Protected files" v={s?.files} /><Tile label="Active shares" v={s?.active} />
        <Tile label="Revoked" v={s?.revoked} /><Tile label="Total views" v={s?.views} />
      </View>
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}
      <Btn kind="ghost" label="My Shared Files" onPress={() => nav('myfiles')} />
      <Btn kind="ghost" label="Received Files" onPress={() => nav('received')} />
      <Btn kind="ghost" label={unread ? `Activity (${unread} new)` : 'Activity'} onPress={() => nav('activity')} />
      <Btn kind="ghost" label="Settings" onPress={() => nav('settings')} />
      <T bold style={{marginTop: 24}}>Tools and help</T>
      <T sub size={12} style={{marginTop: 4}}>These open the SECUREX website in your browser.</T>
      <Btn kind="ghost" label="Trace a leak" onPress={() => Linking.openURL(`https://${WEB_HOST}/trace`).catch(() => setErr('Could not open the browser.'))} />
      <Btn kind="ghost" label="Guide: every feature and step" onPress={() => Linking.openURL(`https://${WEB_HOST}/guide`).catch(() => setErr('Could not open the browser.'))} />
      <T bold style={{marginTop: 24}}>Recent activity</T>
      {recent.length === 0 ? <T sub style={{marginTop: 6}}>Nothing yet. Activity appears here once you share a file.</T> :
        recent.map(r => <Card key={r.id} style={{padding: 12, marginTop: 8}}><T>{describeEvent(r)}</T><T sub size={12}>{new Date(r.created_at).toLocaleString()}</T></Card>)}
    </Screen>
  );
}
