import { APK_URL } from '@/lib/config';
export default function How() {
  return (
    <div className="wrap"><section><p className="eyebrow">How it works</p><h1>From file to revoked, step by step</h1>
      <ol className="steps">
        <li><b>Install and sign in.</b> Install the Android app, enter your email, then the code we send you.</li>
        <li><b>Protect a file.</b> Choose a file and your rules. The phone encrypts it and creates a key just for each recipient.</li>
        <li><b>Share the link.</b> Use the Android share sheet or show the QR code.</li>
        <li><b>The recipient opens it.</b> In the app, or in any browser if you chose a browser link. They sign in with an emailed code. The server checks who they are, whether access is revoked or expired, and how many views remain.</li>
        <li><b>The file is shown with a watermark.</b> Their email and a trace code float across the screen. Capture blocking applies where supported.</li>
        <li><b>You stay in control.</b> Watch activity, extend expiry, or press Take Back. The next attempt is refused.</li>
      </ol>
      <div className="card"><h3>Install the Android app</h3>
        <ol className="sub"><li>Open the download link on your phone and download the APK.</li><li>If Android asks, allow your browser to install unknown apps.</li><li>Open the downloaded file and tap Install.</li></ol>
        <div className="row"><a className="btn" href={APK_URL}>Download the APK</a></div></div>
    </section></div>
  );
}
