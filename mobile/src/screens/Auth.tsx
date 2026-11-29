import React, {useState} from 'react';
import {Text} from 'react-native';
import {supabase} from '../supabase';
import {Btn, Field, Screen, T, useApp} from '../ui';
import Logo from '../Logo';

export function Auth() {
  const {p, dark} = useApp();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const addr = email.trim().toLowerCase();
  const run = async (fn: () => PromiseLike<{error: {message: string} | null}>, after?: () => void) => {
    if (busy) return; // blocks duplicate submissions
    setBusy(true); setErr('');
    const {error} = await fn();
    setBusy(false);
    if (error) {
      const raw = String(error.message ?? '');
      const m = raw.startsWith('{') || raw.length > 200 ? '' : raw; // never show raw server dumps
      setErr(/rate|limit/i.test(m) ? 'Too many codes requested. Wait a few minutes and try again.'
        : /expired|invalid/i.test(m) ? 'That code is wrong or has expired. Request a new one.'
        : m || 'The server could not send your code right now (error 500). Wait a minute and try again. If it keeps happening, the email settings need fixing.');
    } else after?.();
  };
  return (
    <Screen>
      <Logo size={84} fill={dark ? '#111827' : '#FFFFFF'} />
      <T size={30} bold style={{marginTop: 16}}>SECUREX</T>
      <T sub>Your Files. Your Control.</T>
      {!sent ? (<>
        <Field placeholder="Email address" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Btn label="Send sign-in code" busy={busy} disabled={!addr.includes('@')}
          onPress={() => run(() => supabase.auth.signInWithOtp({email: addr, options: {shouldCreateUser: true}}), () => setSent(true))} />
      </>) : (<>
        <T sub style={{marginTop: 20}}>Enter the code we emailed to {addr}.</T>
        <Field placeholder="Code" keyboardType="number-pad" maxLength={10} value={code} onChangeText={setCode} />
        <Btn label="Verify and continue" busy={busy} disabled={code.trim().length < 6}
          onPress={() => run(() => supabase.auth.verifyOtp({email: addr, token: code.trim(), type: 'email'}))} />
        <Btn kind="ghost" label="Use a different email" onPress={() => {setSent(false); setCode(''); setErr('');}} />
      </>)}
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}
    </Screen>
  );
}

export function ProfileSetup() {
  const {p, session, reloadProfile} = useApp();
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    const {error} = await supabase.from('profiles').update({first_name: first.trim(), last_name: last.trim()}).eq('id', session.user.id);
    setBusy(false);
    if (error) setErr(error.message); else reloadProfile();
  };
  return (
    <Screen title="Set up your profile">
      <T sub>{session.user.email}</T>
      <Field placeholder="First name" autoCapitalize="words" value={first} onChangeText={setFirst} />
      <Field placeholder="Last name" autoCapitalize="words" value={last} onChangeText={setLast} />
      <Btn label="Save profile" busy={busy} disabled={!first.trim() || !last.trim()} onPress={save} />
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}
    </Screen>
  );
}
