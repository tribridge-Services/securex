import Link from 'next/link';
import Demo from '@/components/Demo';
import HomeAccess from '@/components/HomeAccess';
import { APK_URL } from '@/lib/config';

const FEATURES = [
  ['Encrypted before upload', 'Files are encrypted on your phone or in your browser with AES-256-GCM before upload. The server stores only the encrypted file.'],
  ['Named recipients', 'Only the people you list can open a file, after signing in with an emailed one-time code.'],
  ['View once, limits, expiry', 'View allowances and expiry are enforced by the server, atomically, so parallel attempts cannot beat the limit.'],
  ['Take back', 'Revoke access whenever you choose. Future opens are refused by the backend, not just hidden in the app.'],
  ['Leak tracing', 'Every viewing session shows the viewer’s email and a trace code as a watermark, and the session is logged.'],
  ['Capture protection', 'Screenshot and recording blocking on supported Android devices, with capture alerts to the owner.'],
];

export default function Home() {
  return (
    <div className="wrap">
      <HomeAccess />

      <section aria-labelledby="demo"><h2 id="demo">See the idea</h2><Demo /></section>

      <section><p className="eyebrow">How it works</p><h2>Four steps, one owner</h2>
        <ol className="steps">
          <li><b>Protect.</b> Pick a file. SECUREX encrypts it on your phone and uploads only the encrypted copy.</li>
          <li><b>Send.</b> Type the email addresses of the people who may open it. There is no link to send.</li>
          <li><b>Open.</b> The recipient signs in with their email and an emailed code, then opens the file from Received files. The server checks permissions, expiry and remaining views.</li>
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
