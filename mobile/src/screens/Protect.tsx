import React, {useState} from 'react';
import {Image, Share, Switch, Text, View} from 'react-native';
import {Btn, Card, Chip, Field, Screen, T, useApp} from '../ui';
import {SX, cacheDir} from '../native';
import {api, friendly, retry} from '../api';
import {WEB_HOST} from '../config';
import {prettySize, prettyType} from '../labels';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'application/pdf'];
const EXPIRY = [{l: 'No expiry', ms: 0}, {l: '1 hour', ms: 3600e3}, {l: '24 hours', ms: 864e5}, {l: '7 days', ms: 6048e5}, {l: '30 days', ms: 2592e6}];

export default function Protect({prefill}: {prefill?: string}) {
  const {p, profile, reset} = useApp();
  const [file, setFile] = useState<{uri: string; name: string; size: number; mime: string} | null>(null);
  const [audience, setAudience] = useState<'listed' | 'sender_only'>('listed');
  const [emails, setEmails] = useState(prefill ?? '');
  const [rule, setRule] = useState<'unlimited' | 'once' | 'limited'>('unlimited');
  const [limit, setLimit] = useState('3');
  const [ex, setEx] = useState(0);
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState<any>(null);

  async function pick() {
    setErr('');
    const f = await SX.pickFile('any');
    if (!f) return;
    const real = f.sniffed;
    if (!real || !ALLOWED.includes(real)) return setErr('This file type is not supported. Use JPG, PNG, WEBP, MP4, MOV or PDF.');
    if (f.mime && f.mime !== 'application/octet-stream' && f.mime !== real && !(f.mime.startsWith('video/') && real.startsWith('video/')))
      return setErr("The file's contents do not match its type, so it was rejected.");
    if (f.size <= 0 || f.size > 50 * 1048576) return setErr('Files must be 50 MB or smaller.');
    setFile({uri: f.uri, name: f.name, size: f.size, mime: real});
  }

  async function go() {
    if (busy || !file) return;
    setErr(''); setBusy(true);
    let fileId: string | null = null;
    const out = `${cacheDir}/sx_up_${Date.now()}.sxe`;
    try {
      const list = audience === 'listed' ? [...new Set(emails.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))] : [];
      if (audience === 'listed' && !list.length) throw new Error('Add at least one recipient email.');
      if (list.some(e => !/^\S+@\S+\.\S+$/.test(e))) throw new Error('One of the email addresses is not valid.');
      // Pictures and videos for listed people are delivered through the website: they sign in with their email and an emailed
      // code and open the file from Received files. No link. PDFs (and "Only me") stay in the Android app.
      const useWeb = audience === 'listed' && file.mime !== 'application/pdf';
      setStep('Preparing keys…');
      const own = await SX.ensureDeviceKey();
      const pubs: string[] = [];
      if (!useWeb) for (const e of list) pubs.push((await api('lookup_recipient', {email: e})).public_key ?? '');
      setStep('Encrypting on your phone…');
      const enc = await SX.encryptAndWrap(file.uri, out, [own, ...pubs], useWeb);
      setStep('Registering the share…');
      const created = await api('create_share', {
        file_name: file.name, mime_type: file.mime, size_bytes: file.size, audience, delivery: useWeb ? 'web' : 'app',
        max_views: rule === 'once' ? 1 : rule === 'limited' ? Math.max(1, parseInt(limit, 10) || 1) : null,
        expires_at: EXPIRY[ex].ms ? new Date(Date.now() + EXPIRY[ex].ms).toISOString() : null,
        block_capture: block, owner_wrapped_key: enc.wrapped[0],
        ...(useWeb ? {web_key: enc.key} : {}),
        recipients: list.map((e, i) => ({email: e, wrapped_key: useWeb ? null : enc.wrapped[i + 1] || null})),
      });
      fileId = created.file_id;
      setStep('Uploading the encrypted file…');
      await retry(() => SX.upload(out, created.upload_url, 'application/octet-stream'));
      await api('finalize_share', {file_id: fileId, sha256: enc.sha256});
      setDone({...created, web: useWeb, to: list, name: file.name, pending: useWeb ? [] : list.filter((_, i) => !enc.wrapped[i + 1])});
    } catch (e: any) {
      if (fileId) { try { await api('delete_share', {file_id: fileId}); } catch {} }
      setErr(friendly(e));
    } finally {
      await SX.deleteFile(out);
      setBusy(false); setStep('');
    }
  }

  if (done) {
    const site = `https://${WEB_HOST}`;
    const note = done.web
      ? `${profile.first_name} sent you a protected file on SECUREX (${done.name}).\n1. Open ${site}\n2. Type your email address and tap "Send sign-in code"\n3. Enter the code that arrives in your email\n4. Open "Received files" and tap the file.`
      : `${profile.first_name} sent you a protected PDF on SECUREX (${done.name}). Open the SECUREX app, sign in with your email (a code is emailed to you) and open it from Received Files.`;
    return (
      <Screen title="File sent">
        <T sub>{done.name}</T>
        <Card>
          <T bold>Who can open it</T>
          {done.to.length ? done.to.map((e: string) => <T key={e}>{e}</T>) : <T>Only you</T>}
        </Card>
        {done.to.length ? (
          <Card>
            <T>There is no link to send. {done.web ? `They go to ${WEB_HOST}, sign in with that email address (a one-time code is emailed to them) and open the file from Received files.` : 'They open the SECUREX app, sign in with that email address and open the file from Received Files.'}</T>
          </Card>
        ) : null}
        {done.pending.length ? <Card><T>{done.pending.join(', ')} {done.pending.length === 1 ? "doesn't" : "don't"} have SECUREX yet. They get access after they sign up and you open SECUREX once more.</T></Card> : null}
        {done.to.length ? <Btn label="Share instructions" onPress={() => Share.share({message: note})} /> : null}
        <Btn kind="ghost" label="Done" onPress={() => reset('home')} />
      </Screen>
    );
  }

  return (
    <Screen title="Protect a File">
      <Btn kind={file ? 'ghost' : 'primary'} label={file ? 'Choose a different file' : 'Choose a file'} onPress={pick} disabled={busy} />
      {file ? (
        <Card>
          {file.mime.startsWith('image/') ? <Image source={{uri: file.uri}} style={{width: '100%', height: 160, borderRadius: 12, marginBottom: 10}} resizeMode="contain" /> : null}
          <T bold>{file.name}</T><T sub>{prettyType(file.mime)} · {prettySize(file.size)}</T>
        </Card>
      ) : null}
      <T bold style={{marginTop: 20}}>Who can open it</T>
      <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>
        <Chip label="People I list" on={audience === 'listed'} onPress={() => setAudience('listed')} />
        <Chip label="Only me" on={audience === 'sender_only'} onPress={() => setAudience('sender_only')} />
      </View>
      {audience === 'listed' ? <Field placeholder="Recipient emails, separated by commas" keyboardType="email-address" multiline value={emails} onChangeText={setEmails} /> : null}
      <T bold style={{marginTop: 20}}>Viewing rules</T>
      <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>
        <Chip label="Unlimited views" on={rule === 'unlimited'} onPress={() => setRule('unlimited')} />
        <Chip label="View once" on={rule === 'once'} onPress={() => setRule('once')} />
        <Chip label="Limited views" on={rule === 'limited'} onPress={() => setRule('limited')} />
      </View>
      {rule === 'limited' ? <Field placeholder="Views allowed per person" keyboardType="number-pad" value={limit} onChangeText={setLimit} /> : null}
      <T bold style={{marginTop: 20}}>Expires after</T>
      <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>{EXPIRY.map((x, i) => <Chip key={x.l} label={x.l} on={ex === i} onPress={() => setEx(i)} />)}</View>
      <T bold style={{marginTop: 20}}>Protection</T>
      <Card>
        <View style={{flexDirection: 'row', alignItems: 'center'}}>
          <View style={{flex: 1}}><T>Block screenshots and recording</T><T sub size={12}>Works on supported Android devices only.</T></View>
          <Switch value={block} onValueChange={setBlock} />
        </View>
        {audience === 'listed' ? (
          <T sub size={12} style={{marginTop: 14}}>{file?.mime === 'application/pdf'
            ? 'PDFs open in the SECUREX Android app: your recipients sign in there with their email.'
            : 'Your recipients sign in on the SECUREX website with their email and an emailed code, then open the file from Received files. No link is sent. Screenshots cannot be blocked in a browser, and the watermark still shows who viewed it.'}</T>
        ) : null}
        <T sub size={12} style={{marginTop: 10}}>Always on: end-to-end encryption, a watermark with the viewer's email and a trace code, and no save or export option for viewers.</T>
      </Card>
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}
      {busy ? <T sub style={{marginTop: 12}}>{step}</T> : null}
      <Btn label="Encrypt and send" busy={busy} disabled={!file} onPress={go} />
    </Screen>
  );
}
