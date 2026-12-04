const GROUPS: [string, string[]][] = [
  ['Protect', ['JPG, JPEG, PNG, WEBP, MP4, MOV and PDF files up to 50 MB', 'Encrypted on your phone with AES-256-GCM in chunks, so tampering or truncation is detected', 'File type checked from the file’s own bytes, not just its name']],
  ['Share', ['Unique share ID, link and QR code', 'Android share sheet: WhatsApp, Telegram, Gmail and any compatible app', 'Links open the app directly when installed (Android App Links)', 'Optional browser links: recipients view images and videos on the website with an emailed code, no install', 'Send from the website too: your browser encrypts the file before it is uploaded']],
  ['Control', ['People you list, or only you', 'Each recipient is locked to the first device they open the file on; other devices are refused','Unlimited, view once, or a set number of views per person', 'Expiry you can extend later, and Take Back at any time', 'Edit permissions after sharing']],
  ['Trace', ['Watermark with the viewer’s email, share ID and a trace code, moved around the screen', 'Invisible per-viewing mark on pictures opened in a browser, and a Trace a leak page that finds which viewing a leaked copy came from', 'Every session logged: viewer, time, duration, result', 'Screenshot and recording blocking on supported Android devices, with capture alerts']],
  ['Manage', ['All files, active, revoked, expired, view-once and received, with search and sorting', 'Activity feed and in-app notifications', 'Device and session management, theme, profile photo, account deletion']],
];
export default function Features() {
  return (
    <div className="wrap"><section><p className="eyebrow">Features</p><h1>Everything you need to stay in control</h1>
      <div className="grid">{GROUPS.map(([t, items]) => <div className="card" key={t}><h3>{t}</h3><ul className="sub">{items.map(i => <li key={i}>{i}</li>)}</ul></div>)}</div>
    </section></div>
  );
}
