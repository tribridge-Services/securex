export default function Security() {
  return (
    <div className="wrap"><section><p className="eyebrow">Security</p><h1>What protects your files, and what cannot</h1>
      <div className="grid">
        <div className="card"><h3>Encryption</h3><p className="sub">AES-256-GCM, applied on your phone or in your browser before upload. Each file has its own random key. The server stores the encrypted file only.</p></div>
        <div className="card"><h3>Keys</h3><p className="sub">Pictures and videos: the file’s key is kept on the server in sealed form (encrypted with a secret that only the server holds) and is handed only to a listed recipient who has signed in and passed every check. PDFs (Android app): the key is sealed to each recipient’s phone, so the server cannot open it. Keys are never put in links or logs.</p></div>
        <div className="card"><h3>Server-enforced rules</h3><p className="sub">Revocation, expiry and view limits are checked by the backend. View counting uses a database lock so simultaneous attempts cannot exceed the limit. Reinstalling the app does not restore a used view.</p></div>
        <div className="card"><h3>Access control</h3><p className="sub">Row Level Security on every sensitive table. Privileged actions run in server functions that re-check the caller. Protected files are never in a public bucket.</p></div>
        <div className="card"><h3>Sign-in</h3><p className="sub">Passwordless email one-time codes through Supabase Auth, with rate limiting. Sessions are stored encrypted with a Keystore key.</p></div>
        <div className="card"><h3>No links</h3><p className="sub">Nothing is sent as a link. Recipients sign in with their email and an emailed code and open the file from Received files. The server refuses the file to anyone who is not on your list, has been revoked, or has used up their views.</p></div>
        <div className="card"><h3>Only the people you list</h3><p className="sub">Nothing opens without signing in. The server checks the exact email address that signed in with a one-time code. Anyone else sees “Access denied”, the attempt is logged, and you are notified. Receivers on the web get a session that ends when the tab closes.</p></div>
        <div className="card"><h3>One device per recipient</h3><p className="sub">A shared file locks to the first device its recipient opens it on. That device can sign in and open the file as often as the share allows. Signing in as the same person on any other device is refused, recorded, and reported to you. The server keeps only a hash of a random device ID.</p></div>
        <div className="card"><h3>View only</h3><p className="sub">There is no edit, save or export in SECUREX. Files are shown as flattened images or video, and any change to the encrypted file is detected and refused. A photo or screenshot of the screen cannot be prevented.</p></div>
        <div className="card"><h3>Leak tracing</h3><p className="sub">Each viewing session has a trace code printed with the viewer’s email on screen and recorded on the server. It is evidence, not proof of who held the device.</p></div>
      </div>
      <div className="card glass" style={{ marginTop: 16 }}><h3>Honest limits</h3>
        <ul className="sub">
          <li>Taking back access cannot erase what someone already saw, copied, photographed or recorded.</li>
          <li>Screenshot and recording blocking works on supported Android devices. A camera aimed at a screen and modified devices cannot be controlled.</li>
          <li>Pictures and videos open in the browser, which lets people view without installing anything, but a website cannot block screenshots. Because the file key is kept on the server in sealed form, whoever controls the server could in principle open these files; PDFs sent to the Android app are sealed to the recipient’s phone and are not exposed this way.</li>
          <li>For PDFs, keys belong to the phone that made them. If a phone is lost or reset, PDFs shared with it must be shared again.</li>
          <li>The one-device lock follows the device, not the person. A recipient who clears their browser data, uses a private window or gets a new phone looks like a new device and is refused until you share the file again.</li>
          <li>This site shows no security certifications because SECUREX has none yet.</li>
        </ul></div>
    </section></div>
  );
}
