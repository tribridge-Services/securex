import React, {useCallback, useEffect, useState} from 'react';
import {Alert, Image, Switch, Text, View} from 'react-native';
import {supabase} from '../supabase';
import {Btn, Card, Chip, Field, Screen, T, useApp} from '../ui';
import {SX, cacheDir} from '../native';
import {api, friendly} from '../api';

export default function Settings() {
  const {p, session, profile, nav, reloadProfile, themeMode, setThemeMode} = useApp();
  const [first, setFirst] = useState(profile.first_name ?? '');
  const [last, setLast] = useState(profile.last_name ?? '');
  const [prefs, setPrefs] = useState<any>({notify_opens: true, notify_capture: true});
  const [devices, setDevices] = useState<any[]>([]);
  const [myKey, setMyKey] = useState('');
  const [avatar, setAvatar] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const s = await supabase.from('user_settings').select('*').eq('user_id', session.user.id).maybeSingle();
    if (s.data) setPrefs(s.data);
    const d = await supabase.from('user_devices').select('id,label,public_key,created_at,last_seen').order('created_at', {ascending: false});
    setDevices(d.data ?? []);
    setMyKey(await SX.ensureDeviceKey().catch(() => ''));
    if (profile.avatar_path) {
      const u = await supabase.storage.from('avatars').createSignedUrl(profile.avatar_path, 3600);
      if (u.data) setAvatar(u.data.signedUrl);
    }
  }, [session.user.id, profile.avatar_path]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, ok = '') => {
    if (busy) return;
    setBusy(true); setMsg('');
    try { await fn(); if (ok) setMsg(ok); } catch (e) { setMsg(friendly(e)); }
    setBusy(false);
  };
  const setPref = (k: string, v: boolean) => { setPrefs((x: any) => ({...x, [k]: v})); supabase.from('user_settings').update({[k]: v}).eq('user_id', session.user.id).then(() => {}); };

  const saveProfile = () => run(async () => {
    const {error} = await supabase.from('profiles').update({first_name: first.trim(), last_name: last.trim()}).eq('id', session.user.id);
    if (error) throw error;
    reloadProfile();
  }, 'Profile saved.');

  const photo = () => run(async () => {
    const f = await SX.pickFile('image');
    if (!f) return;
    if (!f.sniffed?.startsWith('image/') || f.size > 2 * 1048576) throw new Error('Choose a JPG, PNG or WEBP image under 2 MB.');
    const path = `${session.user.id}/avatar_${Date.now()}`;
    const tmp = `${cacheDir}/sx_avatar_${Date.now()}`;
    await SX.copyUri(f.uri, tmp);
    try {
      const {data, error} = await supabase.storage.from('avatars').createSignedUploadUrl(path);
      if (error || !data) throw error ?? new Error('upload_failed');
      await SX.upload(tmp, data.signedUrl, f.sniffed);
    } finally { await SX.deleteFile(tmp); }
    const {error: e2} = await supabase.from('profiles').update({avatar_path: path}).eq('id', session.user.id);
    if (e2) throw e2;
    reloadProfile();
  }, 'Photo updated.');

  const deleteAccount = () => Alert.alert('Delete your account?', 'Your files, shares, access records and profile are deleted permanently.', [
    {text: 'Cancel', style: 'cancel'},
    {text: 'Continue', style: 'destructive', onPress: () => Alert.alert('Are you absolutely sure?', 'This cannot be undone.', [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Delete forever', style: 'destructive', onPress: () => run(async () => { await api('delete_account'); await supabase.auth.signOut(); })},
    ])},
  ]);

  return (
    <Screen title="Settings">
      <T bold>Profile</T>
      <View style={{flexDirection: 'row', alignItems: 'center', marginTop: 10}}>
        {avatar ? <Image source={{uri: avatar}} style={{width: 64, height: 64, borderRadius: 32, marginRight: 12}} /> : null}
        <View style={{flex: 1}}><T>{profile.email}</T><T sub size={12} selectable>ID {session.user.id}</T><T sub size={12}>Created {new Date(profile.created_at ?? session.user.created_at).toLocaleDateString()}</T></View>
      </View>
      <Field placeholder="First name" autoCapitalize="words" value={first} onChangeText={setFirst} />
      <Field placeholder="Last name" autoCapitalize="words" value={last} onChangeText={setLast} />
      <Btn label="Save profile" disabled={busy || !first.trim() || !last.trim()} onPress={saveProfile} />
      <Btn kind="ghost" label="Change profile photo" disabled={busy} onPress={photo} />

      <T bold style={{marginTop: 24}}>Theme</T>
      <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>
        {[['system', 'System'], ['dark', 'Dark'], ['light', 'Light']].map(([k, l]) => (
          <Chip key={k} label={l} on={themeMode === k} onPress={() => {setThemeMode(k); supabase.from('user_settings').update({theme: k}).eq('user_id', session.user.id).then(() => {});}} />))}
      </View>

      <T bold style={{marginTop: 24}}>Notifications</T>
      <Card>
        <View style={{flexDirection: 'row', alignItems: 'center'}}><T style={{flex: 1}}>When someone opens my file</T><Switch value={prefs.notify_opens} onValueChange={v => setPref('notify_opens', v)} /></View>
        <View style={{flexDirection: 'row', alignItems: 'center', marginTop: 8}}><T style={{flex: 1}}>When a capture is detected</T><Switch value={prefs.notify_capture} onValueChange={v => setPref('notify_capture', v)} /></View>
      </Card>

      <T bold style={{marginTop: 24}}>Security and devices</T>
      {devices.map(d => (
        <Card key={d.id} style={{padding: 12}}>
          <T>{d.label ?? 'Android device'}{d.public_key === myKey ? ' (this phone)' : ''}</T>
          <T sub size={12}>Added {new Date(d.created_at).toLocaleDateString()}</T>
          {d.public_key !== myKey ? <Btn kind="ghost" label="Remove device" disabled={busy} onPress={() => run(async () => { await supabase.from('user_devices').delete().eq('id', d.id); await load(); })} /> : null}
        </Card>
      ))}
      <Btn kind="ghost" label="Sign out on all other devices" disabled={busy} onPress={() => run(async () => { const {error} = await supabase.auth.signOut({scope: 'others'}); if (error) throw error; }, 'Other sessions were signed out.')} />

      <T bold style={{marginTop: 24}}>Privacy and legal</T>
      <Btn kind="ghost" label="About SECUREX" onPress={() => nav('legal', {doc: 'about'})} />
      <Btn kind="ghost" label="Terms of Service" onPress={() => nav('legal', {doc: 'terms'})} />
      <Btn kind="ghost" label="Privacy Policy" onPress={() => nav('legal', {doc: 'privacy'})} />

      {msg ? <Text style={{color: msg.endsWith('.') && !/wrong|fail|error/i.test(msg) ? p.ok : p.danger, marginTop: 12}}>{msg}</Text> : null}
      <Btn label="Sign out" disabled={busy} onPress={() => supabase.auth.signOut()} />
      <Btn kind="danger" label="Delete account" disabled={busy} onPress={deleteAccount} />
    </Screen>
  );
}
