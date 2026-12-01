import React, {useEffect, useState} from 'react';
import {Image, Share, Switch, Text, View} from 'react-native';
import {Btn, Card, Chip, Field, QR, Screen, T, useApp} from '../ui';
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
  const [web, setWeb] = useState(false);
  const [escrow, setEscrow] = useState(false); // server can also let recipients open browser shares from Received files
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('config').then((c: any) => setEscrow(!!c?.web_escrow)).catch(() => {}); }, []);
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
    if (real === 'application/pdf') setWeb(false);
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
      const useWeb = web && audience === 'listed' && file.mime !== 'application/pdf';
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
        ...(useWeb && escrow ? {web_key: enc.key} : {}),
        recipients: list.map((e, i) => ({email: e, wrapped_key: useWeb ? null : enc.wrapped[i + 1] || null})),
      });
      fileId = created.file_id;
      setStep('Uploading the encrypted file…');
      await retry(() => SX.upload(out, created.upload_url, 'application/octet-stream'));
      await api('finalize_share', {file_id: fileId, sha256: enc.sha256});
      setDone({...created, web: useWeb, key: enc.key, pending: useWeb ? [] : list.filter((_, i) => !enc.wrapped[i + 1])});
    } catch (e: any) {
      if (fileId) { try { await api('delete_share', {file_id: fileId}); } catch {} }
      setErr(friendly(e));
    } finally {
      await SX.deleteFile(out);
      setBusy(false); setStep('');
    }
  }

  if (done) {
    const url = done.web ? `https://${WEB_HOST}/w/${done.share_id}#k=${done.key}` : `https://${WEB_HOST}/s/${done.share_id}`;
    return (
      <Screen title="File protected">
        <T sub>Share ID {done.share_id}</T>
        {done.web ? <T sub size={13}>Recipients open this link in any browser and sign in with an emailed code. Send the whole link: the part after the # is the decryption key.</T> : null}
        <Card><T selectable>{url}</T></Card>
        <View style={{alignItems: 'center', marginTop: 16}}><QR value={url} /></View>
        {done.pending.length ? <Card><T>{done.pending.join(', ')} {done.pending.length === 1 ? "doesn't" : "don't"} have SECUREX yet. They get access after they sign up and you open SECUREX once more.</T></Card> : null}
        <Btn label="Share link" onPress={() => Share.share({message: `${profile.first_name} shared a protected file with you on SECUREX: ${url}`})} />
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
        {audience === 'listed' && file?.mime !== 'application/pdf' ? (
          <View style={{marginTop: 14}}>
            <View style={{flexDirection: 'row', alignItems: 'center'}}>
              <View style={{flex: 1}}><T>Open in a browser (no app needed)</T><T sub size={12}>Recipients sign in with an emailed code on the website.</T></View>
              <Switch value={web} onValueChange={v => {setWeb(v); if (v && ex === 0) setEx(3);}} />
            </View>
            {web && escrow ? <T sub size={12} style={{marginTop: 6}}>SECUREX also keeps a sealed copy of the key so the people you list can open this from Received files on the website. It is handed only to them, and removed if you take the share back.</T> : null}
            {web ? <T sub size={12} style={{marginTop: 6}}>Trade-off: the decryption key travels inside the link, screenshots cannot be blocked in a browser, and the watermark still shows who viewed it. Images and videos only, and browser links always expire within 30 days. Private mode (app only) is stronger.</T> : null}
          </View>
        ) : null}
        <T sub size={12} style={{marginTop: 10}}>Always on: end-to-end encryption, a watermark with the viewer's email and a trace code, and no save or export option for viewers.</T>
      </Card>
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}
      {busy ? <T sub style={{marginTop: 12}}>{step}</T> : null}
      <Btn label="Encrypt and create link" busy={busy} disabled={!file} onPress={go} />
    </Screen>
  );
}
