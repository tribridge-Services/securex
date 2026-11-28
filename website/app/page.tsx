import Link from 'next/link';
import Logo from '@/components/Logo';
import Demo from '@/components/Demo';
import { APK_URL } from '@/lib/config';

const FEATURES = [
  ['End-to-end encryption', 'Files are encrypted on your phone with AES-256-GCM before upload. Keys stay in the Android Keystore.'],
  ['Named recipients', 'Only the people you list can open a file, after signing in with an emailed one-time code.'],
  ['View once, limits, expiry', 'View allowances and expiry are enforced by the server, atomically, so parallel attempts cannot beat the limit.'],
  ['Take back', 'Revoke access whenever you choose. Future opens are refused by the backend, not just hidden in the app.'],
  ['Leak tracing', 'Every viewing session shows the viewer’s email and a trace code as a watermark, and the session is logged.'],
  ['Capture protection', 'Screenshot and recording blocking on supported Android devices, with capture alerts to the owner.'],
];

export default function Home() {
  return (
    <div className="wrap">
      <div className="hero">
        <div>
          <p className="eyebrow">Secure file sharing for Android</p>
          <h1>Your Files. Your Control.</h1>
          <p className="lead">Share private files with confidence. Control who can open them, limit how many times they are viewed, and revoke access when you choose.</p>
          <div className="row"><a className="btn" href={APK_URL}>Get SECUREX</a><Link className="btn ghost" href="/features">Explore Features</Link></div>
          <p className="sub" style={{ fontSize: 13 }}>Android app. Sideload the APK; enable “install unknown apps” for your browser.</p>
        </div>
        <Logo size={300} animated />
      </div>

      <section aria-labelledby="demo"><h2 id="demo">See the idea</h2><Demo /></section>

      <section><p className="eyebrow">How it works</p><h2>Four steps, one owner</h2>
        <ol className="steps">
          <li><b>Protect.</b> Pick a file. SECUREX encrypts it on your phone and uploads only the encrypted copy.</li>
          <li><b>Share.</b> Send the link or QR code with the Android share sheet.</li>
          <li><b>Open.</b> The recipient signs in with an emailed code. The server checks permissions, expiry and remaining views.</li>
          <li><b>Take back.</b> Revoke at any time. The recipient sees that access was revoked by the owner.</li>
        </ol>
      </section>

      <section><p className="eyebrow">Features</p><h2>Built around control</h2>
        <div className="grid">{FEATURES.map(([t, d]) => <div className="card" key={t}><h3>{t}</h3><p className="sub">{d}</p></div>)}</div>
      </section>

      <section><div className="card glass"><p className="eyebrow">Honest by design</p><h2>What SECUREX does not promise</h2>
        <p className="sub">Revocation cannot erase what someone already saw or copied. Screenshot blocking works on supported Android devices only, and a camera pointed at a screen cannot be stopped. SECUREX raises the cost of leaking and shows who was viewing. Read the <Link href="/security">Security</Link> page.</p></div></section>

      <section><div className="card"><h2>Get SECUREX for Android</h2>
        <p className="sub">Package <code>com.ashrafabdalla.securex</code> · Version 1.0.0</p>
        <div className="row"><a className="btn" href={APK_URL}>Download the APK</a><Link className="btn ghost" href="/how-it-works">How to install</Link></div></div></section>
    </div>
  );
}
