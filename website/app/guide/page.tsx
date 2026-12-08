import Link from 'next/link';
import { APK_URL } from '@/lib/config';

export const metadata = { title: 'Guide — SECUREX' };

const TOC: [string, string][] = [
  ['start', 'Get started'], ['send', 'Send a file'], ['receive', 'Open a file you were sent'], ['control', 'Stay in control'],
  ['marks', 'Watermarks'], ['trace', 'Trace a leak'], ['devices', 'Devices and sessions'], ['compare', 'App or browser?'],
  ['fix', 'If something goes wrong'], ['limits', 'What SECUREX cannot do'],
];

// The instruction card: every feature and procedure in one place, written to match what the website and app actually do.
export default function Guide() {
  return (
    <div className="wrap"><section className="sx-guide">
      <p className="eyebrow">Guide</p>
      <h1 style={{ fontSize: 34 }}>Every feature and procedure</h1>
      <p className="sub">SECUREX lets you share a picture, video or PDF so that only the people you choose can see it, only as often and for as long as you allow, with their name on the screen. You can take access back whenever you like.</p>

      <nav className="card sx-toc" aria-label="Contents">
        <p className="eyebrow" style={{ margin: 0 }}>Jump to</p>
        <div>{TOC.map(([id, t]) => <a key={id} href={`#${id}`}>{t}</a>)}</div>
      </nav>

      <div className="card" id="start">
        <h2>Get started</h2>
        <ol className="steps">
          <li><b>Sign in with your email.</b> Enter your email address and we send a one-time code. Type the code in. There is no password. A new address creates your account with the same code.</li>
          <li><b>Use the same address everywhere.</b> Files are shared to an email address. To see a file sent to you, sign in with exactly that address.</li>
          <li><b>Pick where you work.</b> The website does everything except PDFs and screenshot blocking. The Android app also protects PDFs and can block screenshots (<Link href="/how-it-works">how to install</Link>{APK_URL !== '#' ? <>, <a href={APK_URL}>download the APK</a></> : null}).</li>
          <li><b>Open the menu</b> (the three lines at the top) for Dashboard, Received files, Send a file, Trace a leak, this guide, About, Terms, Privacy and Sign out.</li>
        </ol>
      </div>

      <div className="card" id="send">
        <h2>Send a file</h2>
        <h3>On the website</h3>
        <ol className="steps">
          <li>Menu → <b>Send a file</b> (sign in if asked).</li>
          <li><b>Choose a file.</b> Pictures (JPG, PNG, WEBP) and videos (MP4, MOV) up to 50 MB. PDFs are sent from the Android app. Your browser encrypts the file before it leaves your device.</li>
          <li><b>Who can open it.</b> Type the recipients’ email addresses, separated by commas. Only those people can open it. Anyone else sees “Access denied”.</li>
          <li><b>Viewing rule.</b> Unlimited views, <b>View once</b>, or <b>Limited views</b> (a number of views per person).</li>
          <li><b>Expires after.</b> 1 hour, 24 hours, 7 days or 30 days. Browser links never last longer than 30 days.</li>
          <li><b>Optional: “Let them open it from their Received files too”</b> (only shown if the site owner has turned it on). The recipient can then open the file from their account without needing the full link. This stores a sealed copy of the file’s key on the server, so use it only when that trade-off suits you. It is removed when you take the share back or delete it.</li>
          <li>Tap <b>Encrypt and create link</b>. Copy the whole link (the long part after the <code>#</code> is the key) or show the QR code, and send it to your recipients.</li>
        </ol>
        <h3>In the Android app</h3>
        <ol className="steps">
          <li>Home → <b>Protect a File</b> → <b>Choose a file</b> (pictures, videos or PDFs).</li>
          <li><b>Who can open it:</b> People I list (type their emails) or Only me.</li>
          <li><b>Viewing rules</b> and <b>Expires after</b>, as above.</li>
          <li><b>Protection:</b> <i>Block screenshots and recording</i> (supported Android devices only) and <i>Open in a browser (no app needed)</i>. Leave the browser switch off for a private file that only opens in the app.</li>
          <li><b>Encrypt and create link</b>, then <b>Share link</b> (WhatsApp, email and so on) or show the QR code.</li>
        </ol>
        <h3>Private file or browser link?</h3>
        <ul className="sub">
          <li><b>Private (app only):</b> the key is sealed to each recipient’s phone, so even we cannot open it. Recipients need the Android app. If they have not signed in on it yet when you send, the file waits until you next open SECUREX after they have. Best for sensitive files.</li>
          <li><b>Browser link:</b> opens in any browser after an emailed code. The key travels in the link, screenshots cannot be blocked, and the watermark still shows who looked. Pictures and videos only.</li>
        </ul>
      </div>

      <div className="card" id="receive">
        <h2>Open a file you were sent</h2>
        <ol className="steps">
          <li><b>Tap the link</b> you were sent, or sign in at the website and open <b>Received files</b> (menu, or the front page after signing in). It lists everything shared with the email you signed in with.</li>
          <li><b>Sign in</b> with the email address the sender used. If you see “not authorised”, you are signed in with a different address.</li>
          <li><b>Check the card.</b> It shows who sent it, the file type, views left and when it expires. Looking at the card costs nothing.</li>
          <li><b>Tap Open file.</b> Each open uses one view. The file appears with your email and a trace code moving across it. There is no save, download or share button.</li>
          <li><b>Private files open in the Android app only.</b> <b>Browser files</b> open in a browser: with the full link, or from Received files if the sender allowed that.</li>
          <li><b>One device per file.</b> The first device that opens a file keeps it. Another phone or browser is refused, and the sender is told. If you changed phone or reinstalled the app, ask the sender to share the file again.</li>
        </ol>
      </div>

      <div className="card" id="control">
        <h2>Stay in control of what you sent</h2>
        <ul className="sub">
          <li><b>See who opened it.</b> Dashboard (website) or <b>My Shared Files</b> and <b>Activity</b> (app) show each person, the number of views, and every opening, refusal and capture alert with its time.</li>
          <li><b>Extend:</b> Dashboard <b>+7 days</b>, or the extra-time buttons on the file in the app.</li>
          <li><b>Change the view limit</b> after sharing (app: open the file, set the limit, Save view limit).</li>
          <li><b>Take back</b> (website button, or <b>TAKE BACK</b> in the app) cancels everyone’s access at once. In the app you can also revoke one person. The next attempt is refused. It cannot erase what someone already saw or copied.</li>
          <li><b>Delete</b> removes the share and its records for good.</li>
          <li><b>Notifications</b> (app → Settings): switch on alerts for when someone opens your file and when a capture is detected.</li>
        </ul>
      </div>

      <div className="card" id="marks">
        <h2>Watermarks</h2>
        <p><b>Visible watermark (always on).</b> Every viewing shows the viewer’s email and a trace code. On pictures it is also burned into the pixels and a moving overlay covers pictures and videos. If someone tries to remove, hide, fade or edit the overlay with browser tools, the file closes. This stops casual removal. It cannot stop someone photographing the screen.</p>
        <p><b>Invisible mark (pictures opened in a browser).</b> On top of the visible watermark, each viewing of a picture gets a faint pattern unique to that viewing, spread over the whole picture. You cannot see it in a busy photo (it is faintest in plain skies and walls, where it may show as very fine grain if you look closely). It survives a screenshot, a re-save as JPEG, resizing and a small crop. It lets you find out whose viewing a leaked picture came from. The viewer sees a line saying it is there.</p>
      </div>

      <div className="card" id="trace">
        <h2>Trace a leak</h2>
        <p className="sub">Use this when a picture you shared turns up somewhere it should not be. Start from the menu (when signed in) → <b>Trace a leak</b>, or from the Dashboard.</p>
        <p><b>Two ways, easiest first.</b> (1) <b>Read the watermark.</b> If the leaked copy still shows the line “Viewed by: email · CODE”, type the 8-character code into the “Can you still read the watermark?” box. It names the viewer straight away, for pictures, videos and PDFs. If you would rather not type it, and your service has AI reading switched on, upload the screenshot under “Let AI read it”: Google’s Gemini reads the printed text and SECUREX checks it against your own files’ viewings. (2) <b>Check the hidden mark</b> when that text has been cropped or painted out. This works on pictures opened in a browser.</p>
        <p className="sub"><b>About the AI option.</b> It sends the picture to Google, so you tick a box each time to agree. On the free Gemini plan Google may keep what it receives and use it to improve its products, so only use it for copies you are comfortable sending. The AI only reads text: it cannot see the hidden mark, and it cannot name anyone, because a code it reads counts only if it matches a viewing of one of <i>your</i> files. A “close match” means it misread one character, so compare it with the picture yourself. The hidden-mark search never leaves your device.</p>
        <ol className="steps">
          <li><b>Get the best copy you can.</b> The original file is best; a screenshot works. Crop it to just the picture (no phone frame, page or comments around it) and use the largest version you have.</li>
          <li>Open <Link href="/trace">Trace a leak</Link> and <b>choose which of your pictures</b> it is a copy of.</li>
          <li><b>Upload the leaked copy.</b> It is checked in your browser and is not uploaded anywhere. On a phone the search can take up to a minute: leave the page open.</li>
          <li><b>Read the result.</b>
            <span className="sub" style={{ display: 'block', marginTop: 6 }}><b>Match</b> names the person whose viewing the picture came from, with the time and trace code. This is a strong result.</span>
            <span className="sub" style={{ display: 'block', marginTop: 6 }}><b>Possible match</b> is a lead, usually because the copy is small, cropped or compressed. Try a larger or tighter copy.</span>
            <span className="sub" style={{ display: 'block', marginTop: 6 }}><b>No match</b> does not clear anyone: the mark cannot be read from a photo of a screen, a hard crop, a tiny image, or a picture that is nearly all black or white.</span>
          </li>
          <li><b>What it means.</b> It tells you whose viewing the picture came from, not who passed it on afterwards, and it is evidence rather than court-proof. Only pictures opened in a <i>browser</i> carry the invisible mark; videos, PDFs and files opened in the app carry only the visible watermark, so for those use the trace code box above.</li>
        </ol>
        <div className="row"><Link className="btn" href="/trace">Open Trace a leak</Link></div>
      </div>

      <div className="card" id="devices">
        <h2>Devices and sessions</h2>
        <ul className="sub">
          <li>Each recipient is locked to the first device they open a file on.</li>
          <li>A new install of the app is a new device with a new key. Files sent before it cannot be opened on it: ask the sender to share them again.</li>
          <li>App → Settings → <b>Security and devices</b> lists your signed-in phones, removes old ones, and can sign you out everywhere else.</li>
          <li>On a shared computer, sign out when you finish (menu → Sign out). If you opened a file without staying signed in, you are signed out when you close the tab.</li>
        </ul>
      </div>

      <div className="card" id="compare">
        <h2>App or browser?</h2>
        <div className="scroll"><table><thead><tr><th></th><th>Android app</th><th>Browser</th></tr></thead><tbody>
          <tr><td>Files</td><td>Pictures, videos, PDFs</td><td>Pictures and videos</td></tr>
          <tr><td>Who can open</td><td>Recipients who have the app</td><td>Anyone you list, with an emailed code</td></tr>
          <tr><td>Key</td><td>Sealed to each phone, never leaves it</td><td>In the link (and optionally sealed on the server)</td></tr>
          <tr><td>Screenshots</td><td>Can be blocked on supported phones</td><td>Cannot be blocked</td></tr>
          <tr><td>Watermark</td><td>Visible, always on</td><td>Visible, always on, plus the invisible mark on pictures</td></tr>
        </tbody></table></div>
      </div>

      <div className="card" id="fix">
        <h2>If something goes wrong</h2>
        <details><summary>No sign-in code arrives</summary><p className="sub">Check spam, wait a minute, then ask for a new code. Use only the newest code.</p></details>
        <details><summary>“The server could not load your files” on Received files</summary><p className="sub">Tap Try again. If it keeps happening, copy the line under “Technical detail” and send it to the site owner.</p></details>
        <details><summary>Received files is empty</summary><p className="sub">You are probably signed in with a different email than the one the sender typed. Sign out and sign in with that exact address. Files from before you had an account appear after you sign in.</p></details>
        <details><summary>The app says “This phone cannot open this file”</summary><p className="sub">The file’s key was made for another phone, or for an earlier install of the app on this one. No view was used. Ask the sender to share the file again while this phone is signed in.</p></details>
        <details><summary>The app says the file is “a browser link”</summary><p className="sub">It was sent as a browser link and opens in a web browser, not the app. Sign in at the website with the same email and open it from Received files, or use the full link the sender gave you, including the part after the <code>#</code>.</p></details>
        <details><summary>“Locked to the first device”</summary><p className="sub">Open it on the device you used first, or ask the sender to share it again.</p></details>
        <details><summary>“Viewing allowance used up” or “expired”</summary><p className="sub">Ask the sender to extend it or share it again.</p></details>
        <details><summary>The link opens the browser instead of the app</summary><p className="sub">Use the “Open in SECUREX” button on the page, or open the file from Received files in the app.</p></details>
      </div>

      <div className="card" id="limits">
        <h2>What SECUREX cannot do</h2>
        <ul className="sub">
          <li>Stop someone from photographing a screen with another phone. The visible watermark and the activity log are there so a leak can be traced back.</li>
          <li>Block screenshots in a browser, or in the app on phones that do not support it. Captures are detected and reported where the phone allows.</li>
          <li>Take back what someone already saw, copied or photographed.</li>
          <li>Guarantee the invisible mark survives a determined attacker, a photo of a screen, a hard crop or a very small copy.</li>
        </ul>
        <p className="sub">More: <Link href="/security">Security</Link> · <Link href="/features">Features</Link> · <Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms</Link> · <Link href="/contact">Contact</Link></p>
      </div>
    </section></div>
  );
}
