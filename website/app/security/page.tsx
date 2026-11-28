export default function Security() {
  return (
    <div className="wrap"><section><p className="eyebrow">Security</p><h1>What protects your files, and what cannot</h1>
      <div className="grid">
        <div className="card"><h3>Encryption</h3><p className="sub">AES-256-GCM, applied on your phone before upload. Each file has its own random key. The server stores ciphertext only.</p></div>
        <div className="card"><h3>Keys</h3><p className="sub">Each phone holds a private key in the Android Keystore. A file’s key is sealed to each recipient’s phone, so the server cannot open it. Keys are never put in links or logs.</p></div>
        <div className="card"><h3>Server-enforced rules</h3><p className="sub">Revocation, expiry and view limits are checked by the backend. View counting uses a database lock so simultaneous attempts cannot exceed the limit. Reinstalling the app does not restore a used view.</p></div>
        <div className="card"><h3>Access control</h3><p className="sub">Row Level Security on every sensitive table. Privileged actions run in server functions that re-check the caller. Protected files are never in a public bucket.</p></div>
        <div className="card"><h3>Sign-in</h3><p className="sub">Passwordless email one-time codes through Supabase Auth, with rate limiting. Sessions are stored encrypted with a Keystore key.</p></div>
        <div className="card"><h3>Leak tracing</h3><p className="sub">Each viewing session has a trace code printed with the viewer’s email on screen and recorded on the server. It is evidence, not proof of who held the device.</p></div>
      </div>
      <div className="card glass" style={{ marginTop: 16 }}><h3>Honest limits</h3>
        <ul className="sub">
          <li>Taking back access cannot erase what someone already saw, copied, photographed or recorded.</li>
          <li>Screenshot and recording blocking works on supported Android devices. A camera aimed at a screen and modified devices cannot be controlled.</li>
          <li>Websites cannot prevent screenshots, so protected files open only in the Android app.</li>
          <li>Keys belong to the phone that made them. If a phone is lost or reset, files shared with it must be shared again.</li>
          <li>This site shows no security certifications because SECUREX has none yet.</li>
        </ul></div>
    </section></div>
  );
}
