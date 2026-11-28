import React, {useCallback, useEffect, useState} from 'react';
import {ActivityIndicator, BackHandler, Linking, Platform, StatusBar, View, useColorScheme} from 'react-native';
import type {Session} from '@supabase/supabase-js';
import {supabase} from './src/supabase';
import {SX} from './src/native';
import {palette} from './src/theme';
import {AppCtx} from './src/ui';
import {Auth, ProfileSetup} from './src/screens/Auth';
import Home from './src/screens/Home';
import Protect from './src/screens/Protect';
import MyFiles from './src/screens/MyFiles';
import FileDetail from './src/screens/FileDetail';
import Received from './src/screens/Received';
import Viewer from './src/screens/Viewer';
import Activity from './src/screens/Activity';
import Settings from './src/screens/Settings';
import Legal from './src/screens/Legal';
import {completePending} from './src/pending';

const SCREENS: Record<string, React.ComponentType<any>> = {
  home: Home, protect: Protect, myfiles: MyFiles, filedetail: FileDetail, received: Received,
  viewer: Viewer, activity: Activity, settings: Settings, legal: Legal,
};
type Entry = {n: string; p?: any};

export default function App() {
  const sys = useColorScheme();
  const [themeMode, setTM] = useState('system');
  const dark = themeMode === 'system' ? sys !== 'light' : themeMode === 'dark';
  const p = palette(dark);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [stack, setStack] = useState<Entry[]>([{n: 'home'}]);
  const [pending, setPending] = useState<string | null>(null);

  const setThemeMode = (m: string) => { setTM(m); SX.storeSet('theme', m); };

  useEffect(() => {
    SX.purgeCache();
    SX.storeGet('theme').then(t => { if (t) setTM(t); });
    supabase.auth.getSession().then(({data}) => { setSession(data.session); setReady(true); });
    const {data} = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(async () => {
    if (!session) { setProfile(null); setStack([{n: 'home'}]); return; }
    const {data} = await supabase.from('profiles').select('id,email,first_name,last_name,avatar_path,created_at').eq('id', session.user.id).single();
    setProfile(data ?? {});
  }, [session]);
  useEffect(() => { loadProfile(); }, [loadProfile]);

  // Register this phone's public key (the private half never leaves the Android Keystore).
  useEffect(() => {
    if (!session) return;
    (async () => {
      try {
        const pub = await SX.ensureDeviceKey();
        const {data} = await supabase.from('user_devices').select('id').eq('user_id', session.user.id).eq('public_key', pub).maybeSingle();
        const c: any = Platform.constants;
        if (!data) await supabase.from('user_devices').insert({user_id: session.user.id, label: `${c?.Brand ?? 'Android'} ${c?.Model ?? 'device'}`.slice(0, 60), public_key: pub});
        else await supabase.from('user_devices').update({last_seen: new Date().toISOString()}).eq('id', data.id);
        completePending();
      } catch {}
    })();
  }, [session?.user.id]);

  // Deep links: https://<host>/s/<shareId> and securex://s/<shareId>
  useEffect(() => {
    const h = (url: string | null) => { const m = url?.match(/\/s\/([A-Za-z0-9]+)/); if (m) setPending(m[1]); };
    Linking.getInitialURL().then(h);
    const sub = Linking.addEventListener('url', e => h(e.url));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (pending && session && profile?.first_name) { setStack([{n: 'home'}, {n: 'viewer', p: {shareId: pending}}]); setPending(null); }
  }, [pending, session, profile]);

  useEffect(() => {
    const s = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) { setStack(x => x.slice(0, -1)); return true; }
      return false;
    });
    return () => s.remove();
  }, [stack.length]);

  const ctx = {
    p, dark, session, profile, canBack: stack.length > 1, themeMode, setThemeMode, reloadProfile: loadProfile,
    nav: (n: string, params?: any) => setStack(s => [...s, {n, p: params}]),
    back: () => setStack(s => (s.length > 1 ? s.slice(0, -1) : s)),
    reset: (n: string, params?: any) => setStack(n === 'home' ? [{n: 'home'}] : [{n: 'home'}, {n, p: params}]),
  };

  let body: React.ReactNode;
  if (!ready || (session && profile === null)) body = <View style={{flex: 1, justifyContent: 'center'}}><ActivityIndicator color={p.electric} /></View>;
  else if (!session) body = <Auth />;
  else if (!profile.first_name) body = <ProfileSetup />;
  else {
    const top = stack[stack.length - 1];
    const C = SCREENS[top.n];
    body = <C key={`${stack.length}-${top.n}`} {...top.p} />;
  }
  return (
    <AppCtx.Provider value={ctx}>
      <View style={{flex: 1, backgroundColor: p.bg}}>
        <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={p.bg} />
        {body}
      </View>
    </AppCtx.Provider>
  );
}
