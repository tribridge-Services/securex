import React, {useEffect, useRef, useState} from 'react';
import {Dimensions, Image, Linking, NativeEventEmitter, NativeModules, PixelRatio, Pressable, ScrollView, Text, View} from 'react-native';
import {Badge, Btn, Card, Screen, T, useApp} from '../ui';
import {SX, SecureXVideo, cacheDir} from '../native';
import {api, friendly} from '../api';
import {DENIED, prettySize, prettyType} from '../labels';
import {WEB_HOST} from '../config';

function Watermark({lines}: {lines: string[]}) {
  const [k, setK] = useState(0);
  useEffect(() => { const t = setInterval(() => setK(x => x + 1), 6000); return () => clearInterval(t); }, []);
  const base = [[2, 4], [42, 10], [18, 28], [50, 40], [4, 52], [34, 66], [56, 80], [6, 86]];
  return (
    <View pointerEvents="none" style={{position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden'}}>
      {base.map(([x, y], i) => (
        <View key={i} style={{position: 'absolute', left: `${(x + k * 7 + i * 3) % 55}%` as any, top: `${(y + k * 5) % 88}%` as any, transform: [{rotate: '-22deg'}]}}>
          {lines.map(l => <Text key={l} style={{color: 'rgba(255,255,255,0.4)', fontSize: 11, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 3}}>{l}</Text>)}
        </View>
      ))}
    </View>
  );
}

function PdfPage({uri, width}: {uri: string; width: number}) {
  const [h, setH] = useState(width * 1.4);
  useEffect(() => { Image.getSize(uri, (w, hh) => setH((width * hh) / w), () => {}); }, [uri, width]);
  return <Image source={{uri}} style={{width, height: h, marginBottom: 6}} />;
}

export default function Viewer({shareId}: {shareId: string}) {
  const {p, back, nav} = useApp();
  const [info, setInfo] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [noKey, setNoKey] = useState(false); // the file's key is sealed for a different phone (or an earlier install of the app)
  const trace = useRef('');

  // preview: show the card and any device lock, but do not claim the share for this phone until the file really opens.
  useEffect(() => { api('share_info', {share_id: shareId, preview: true}).then(setInfo).catch(e => setErr(friendly(e))); }, [shareId]);
  useEffect(() => () => {
    SX.stopCaptureWatch(); SX.setSecure(false); SX.purgeCache();
    if (trace.current) api('end_view', {trace_code: trace.current}).catch(() => {});
  }, []);
  useEffect(() => {
    if (!view) return;
    const sub = new NativeEventEmitter(NativeModules.SecureX).addListener('sxCapture', () => { api('report_capture', {trace_code: view.trace}).catch(() => {}); });
    SX.startCaptureWatch();
    return () => sub.remove();
  }, [view]);

  async function open() {
    if (busy) return;
    setBusy(true); setErr(''); setNoKey(false);
    const stamp = Date.now();
    const enc = `${cacheDir}/sx_${stamp}.sxe`, plain = `${cacheDir}/sx_${stamp}.bin`;
    try {
      // Before a view is used: can THIS phone unseal the file key? (Re-sealing it for our own key only works if it can.)
      if (info?.key_probe) {
        let ok = true;
        try { await SX.rewrap(info.key_probe, await SX.ensureDeviceKey()); } catch { ok = false; }
        if (!ok) { setNoKey(true); return; }
      }
      const r = await api('open_file', {share_id: shareId});
      if (r.state !== 'ok') { setInfo((i: any) => ({...i, state: r.state})); return; }
      trace.current = r.trace_code;
      await SX.download(r.download_url, enc);
      try { await SX.decryptWrapped(enc, r.wrapped_key, plain); }
      catch { setErr('This file failed its integrity check: it may be damaged or have been changed after it was sent. It was not opened. Ask the sender to share it again.'); return; }
      finally { await SX.deleteFile(enc); }
      SX.setSecure(!!r.block_capture);
      const pages: string[] = [];
      if (r.mime_type === 'application/pdf') {
        const n = await SX.pdfPageCount(plain);
        const w = Math.round(Dimensions.get('window').width * PixelRatio.get());
        for (let i = 0; i < Math.min(n, 40); i++) pages.push('file://' + await SX.pdfRenderPage(plain, i, w, `${cacheDir}/sx_p${i}_${stamp}.png`));
        await SX.deleteFile(plain);
      }
      setView({trace: r.trace_code, mime: r.mime_type, plain, pages, email: r.viewer_email, name: r.file_name});
    } catch (e) { setErr(friendly(e)); await SX.deleteFile(plain); }
    finally { setBusy(false); }
  }

  if (view) {
    const W = Dimensions.get('window').width;
    return (
      <View style={{flex: 1, backgroundColor: '#000'}}>
        <View style={{paddingTop: 44, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center'}}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={back}><Text style={{color: '#fff', fontSize: 16}}>‹ Close</Text></Pressable>
          <Text numberOfLines={1} style={{color: '#A8B3C7', flex: 1, marginLeft: 12}}>{view.name}</Text>
        </View>
        <View style={{flex: 1}}>
          {view.mime.startsWith('image/') ? <Image source={{uri: 'file://' + view.plain}} style={{flex: 1}} resizeMode="contain" /> :
            view.mime.startsWith('video/') ? <SecureXVideo path={view.plain} style={{flex: 1}} /> :
            <ScrollView>{view.pages.map((u: string) => <PdfPage key={u} uri={u} width={W} />)}</ScrollView>}
          <Watermark lines={['SECUREX', `Viewed by: ${view.email}`, `Share ID: ${shareId} · ${view.trace}`]} />
        </View>
      </View>
    );
  }

  const denied = info && info.state !== 'ok' ? DENIED[info.state] : '';
  return (
    <Screen title="Protected file">
      {!info && !err ? <T sub>Checking access…</T> : null}
      {denied ? <Card><T style={{color: info.state === 'revoked' ? p.danger : p.warn}}>{denied}</T></Card> : null}
      {info?.state === 'ok' && info.delivery === 'web' ? (<>
        <T size={18} bold>{info.sender_first_name ?? 'A SECUREX user'} sent you a browser link.</T>
        <Card>
          <T bold>{info.file_name}</T>
          <T sub>{prettyType(info.mime_type)} · {prettySize(info.size_bytes)}</T>
          <T sub size={13} style={{marginTop: 8}}>This file opens in a web browser, not in this app. {info.web_ready ? 'Sign in on the website with this same email and open it from Received files.' : 'Open the full link the sender gave you (the long part after the # is the key). Opening it here would not work.'}</T>
          <T sub size={13}>No view has been used.</T>
        </Card>
        {info.web_ready ? <Btn label="Open in my browser" onPress={() => Linking.openURL(`https://${WEB_HOST}/w/${shareId}`).catch(() => setErr('Could not open the browser.'))} /> : null}
      </>) : null}
      {noKey ? (
        <Card>
          <T style={{color: p.warn}} bold>This phone cannot open this file.</T>
          <T sub size={13} style={{marginTop: 6}}>It was locked for a different phone, or for an earlier install of SECUREX on this phone (a new install gets a new key). No view was used. Ask {info?.sender_first_name ?? 'the sender'} to share the file with you again now that this phone is signed in.</T>
        </Card>
      ) : null}
      {info?.state === 'ok' && info.delivery !== 'web' ? (<>
        <T size={18} bold>Protected file shared by {info.sender_first_name ?? 'a SECUREX user'}.</T>
        <Card>
          <T bold>{info.file_name}</T>
          <T sub>{prettyType(info.mime_type)} · {prettySize(info.size_bytes)}</T>
          <T sub size={13} style={{marginTop: 8}}>{info.max_views == null ? 'Unlimited authorised views' : info.max_views === 1 ? 'View once' : `${info.max_views} views allowed, ${info.views_used} used`}</T>
          <T sub size={13}>{info.expires_at ? `Expires ${new Date(info.expires_at).toLocaleString()}` : 'No expiry'}</T>
          <T sub size={13}>{info.block_capture ? 'Screenshots are blocked on supported devices.' : 'Screenshots are not blocked, but captures are detected where supported.'}</T>
          <T sub size={13}>Your email appears on screen as a watermark, and the sender can see that you opened it.</T>
          {!info.is_owner ? <T sub size={13}>The first phone that opens this file keeps it. Other phones are refused.</T> : null}
        </Card>
        {!info.is_owner && info.max_views === 1 ? <Card><Badge label="VIEW ONCE" color={p.warn} /><T size={13} style={{marginTop: 6}}>Opening uses up your only view.</T></Card> : null}
        <Btn label="Open file" busy={busy} onPress={open} />
        {!info.is_owner ? <Btn kind="ghost" label="Send a Secure File Back" onPress={() => nav('protect', {prefill: info.sender_email})} /> : null}
        {!info.is_owner ? <Btn kind="ghost" label="Report this file" onPress={() => api('report_abuse', {share_id: shareId, reason: 'reported by recipient'}).then(() => setErr('Thanks. Your report was sent.')).catch(e => setErr(friendly(e)))} /> : null}
      </>) : null}
      {err ? <Text style={{color: p.danger, marginTop: 12}}>{err}</Text> : null}
    </Screen>
  );
}
