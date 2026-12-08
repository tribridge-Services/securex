# SECUREX — Your Files. Your Control.
Founder and creator: Ashraf Abdalla · Android package `com.ashrafabdalla.securex` · Version 1.0.0 (code 1)

Bare React Native (no Expo) Android app, Next.js website, Supabase backend. The APK is built by GitHub Actions, so everything can be done from a phone.

## What is in this repo
| Folder | What it is |
|---|---|
| `mobile/` | React Native app source and the native Kotlin module (AES-256-GCM, Android Keystore, FLAG_SECURE, PDF/video viewers) |
| `website/` | Next.js site: home, features, how it works, security, about, contact, privacy, terms, sign in, dashboard, admin, received files, browser viewer, app landing page for PDFs, App Links file |
| `supabase/migrations/` | `0001_init.sql` to `0005_web_key_escrow.sql` (0005 is required now): tables, Row Level Security, atomic view counting, revocation, rate limits, storage, one-device-per-recipient lock |
| `supabase/functions/api/` | The Edge Function that performs every privileged action |
| `legal/` | About, Terms, Privacy (one source for the app and the website) |
| `.github/workflows/securex.yml` | Unpacks this zip, deploys the Edge Function, builds and publishes the APK |
| `tests/format.test.mjs` | Executable check of the encrypted file format (`node tests/format.test.mjs`) |

## Design decisions and trade-offs
- **Files stay yours.** Files are encrypted on the phone with AES-256-GCM in 1 MiB chunks (tampering, reordering and truncation fail authentication). Only ciphertext is uploaded, to a private bucket that accepts nothing else.
- **Keys the server cannot open.** Each phone has an RSA-2048 key pair in the Android Keystore. The file key is sealed to each recipient's phone key, so the server cannot decrypt. Taking back access deletes the sealed key and refuses new downloads.
- **No links. Recipients sign in and open files from Received files.** You type the recipients' email addresses. They open the SECUREX website, enter their email, type the 6-digit code that is emailed to them, and open **Received files**. Nothing is sent as a link, so there is nothing to mistype, expire or break.
  - *Pictures and videos (website delivery)*: encrypted on your phone or in your browser, then the file key is handed to the server, which keeps it sealed (AES-256-GCM, bound to that file, in `file_web_keys`) and gives it back only to a signed-in, listed, device-locked recipient who is opening that file. The sealing secret is `WEB_KEY_SECRET` if you set one, otherwise your project's own service-role key, so no setup is needed. Trade-off, stated plainly: while the sealed key exists, anyone who controls the server and the database could in principle decrypt that file. A browser also cannot block screenshots (the watermark is burned into images and moves over videos).
  - *PDFs and "Only me" (app only)*: the strongest mode. The file key is sealed to each recipient's phone, so the server cannot open it. The recipient needs the Android app and an account first, and opens the PDF from **Received Files** in the app. Someone who signs up later gets access after you open SECUREX once (the app finishes the key hand-off).
- **One phone per account for receiving.** A key belongs to the phone that made it. If a phone is lost or reset, files shared with it must be shared again.
- **One device per recipient, per file.** The first device a recipient gets past the access check on (right after signing in, when the page or app asks "may I open this?") is remembered for that file. That device can sign in and open the file as many times as the share allows. Signing in as the same person on any other device is refused with "device locked", logged as `access_denied (device locked)`, and the owner is notified (at most once an hour per person). Each device (browser or phone) makes a random ID and keeps it locally; the server stores only its SHA-256 hash in `file_recipients.device_hash`, set atomically by `bind_device()` so two devices arriving at once cannot both win. The owner is not locked. The app-link landing page (`/s/…`) only peeks and never locks anything. Trade-offs: the lock follows the device, not the person, so clearing browser data, a private window or a new phone looks like a new device and is refused until the sender shares the file again. A request with no device ID is refused (fail closed), so old app builds must be updated.
- **Leak tracing.** Every viewing session gets a trace code (stored in `file_views`) printed with the viewer's email across the screen. It is evidence, not proof of who held the device, and a camera can defeat it.
- **Server-side checks.** Expiry, revocation and view limits are enforced in Postgres (`consume_view` takes row locks) and the Edge Function. Clients are read-only under RLS.
- **Not included in v1, on purpose.** Exporting an encrypted package (useless without a server-released key), resumable uploads (failed uploads are retried 3 times and cleaned up), push notifications (the `notifications` table and `user_devices.push_token` are ready for Firebase), and web decryption (websites cannot hold Keystore keys).
- **Signing.** The APK is signed with the standard React Native debug key, fine for installing and testing. Publishing to Google Play needs your own release key.

## Step by step (all from your phone)

### Part A: Supabase
1. Open **supabase.com** in your browser and sign in. Tap **New project**. Name it `securex`, choose a database password and **save it somewhere**, choose the region closest to you, tap **Create new project**. Wait until it says it is ready.
2. Tap **SQL Editor** in the left menu, then **New query**. Open `supabase/migrations/0001_init.sql` from this repo, copy everything, paste it in, tap **Run**. You should see "Success".
3. Tap **New query** again, paste all of `supabase/migrations/0002_complete.sql`, tap **Run**. (It is safe to run twice.) Then do the same with `0003_web_delivery.sql` and then `0004_device_lock.sql`.
4. Tap **Authentication → Emails** (or **Email Templates**). Open **Confirm signup** and replace the body with `<h2>Your SECUREX code</h2><p>Your code is <b>{{ .Token }}</b></p>`, then save. Do the same for **Magic Link**. New users receive the first one and returning users the second, and both must show the code.
5. Tap **Authentication → Sign In / Providers → Email**. Make sure Email is on, then set **Email OTP length** to 6 and **Email OTP expiration** to 600 seconds. Save.
6. Tap **Project Settings → Authentication → SMTP Settings** and turn on **Custom SMTP**. The built-in sender allows only a few emails an hour, so sign-in codes would fail. Gmail works: **Sender email** = your Gmail address, **Sender name** = `SECUREX`, **Host** = `smtp.gmail.com`, **Port** = `465`, **Username** = your full Gmail address, **Password** = a Gmail **App password** (not your normal password: Google Account → Security → turn on 2-Step Verification → App passwords → create one, 16 letters). Save, then send yourself a test sign-in.
7. Tap **Authentication → Rate Limits** and set sensible limits (for example 30 emails per hour). This is your OTP rate limiting.
8. Tap **Project Settings → API**. Copy **Project URL** and the **anon public** key into a notes app. Never copy the `service_role` key anywhere.
9. Tap **Project Settings → General** and copy the **Reference ID** (the project ref).
10. Open **supabase.com/dashboard/account/tokens**, tap **Generate new token**, name it `securex-ci`, and copy it.

### Part B: GitHub
11. Open **github.com** → **+** → **New repository**. Name it `securex`, choose **Public** (your APK download link needs it, and the repo holds no secrets), tap **Create repository**.
12. In the repo tap **Add file → Upload files**, choose `securex.zip`, tap **Commit changes**. Do not unzip it.
13. Tap **Add file → Create new file**. In the name box type `.github/workflows/securex.yml` (typing the slashes creates the folders). Paste the full contents of the `securex.yml` file I gave you. Tap **Commit changes**.
14. Tap **Settings → Secrets and variables → Actions → New repository secret** and add these four now: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`. (Optional: `CONTACT_EMAIL`, defaults to servicestribridge@gmail.com.)
15. Tap **Actions → SECUREX → Run workflow**, choose task `deploy-functions`, tap **Run workflow**. This unpacks the zip into real repo files and deploys the API function. Wait for the green tick. If it is red, open the run, open the red step, copy the last 40 lines.

### Part C: Render (the website)
16. Open **render.com**, tap **New → Web Service**, connect GitHub, pick `securex`.
17. Set **Root Directory** `website`, **Build Command** `npm install && npm run build`, **Start Command** `npm start`, **Instance Type** Free.
18. Under **Environment Variables** add:
    - `NODE_VERSION` = `20`
    - `NEXT_PUBLIC_SUPABASE_URL` = your Project URL
    - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your anon key
    - `NEXT_PUBLIC_APK_URL` = `https://github.com/YOUR_GITHUB_USERNAME/securex/releases/download/apk-latest/securex.apk`
    - `NEXT_PUBLIC_CONTACT_EMAIL` = the contact email you want shown (optional)
19. Tap **Create Web Service**, wait for **Live**, and copy the host, for example `securex-web.onrender.com` (no `https://`).
20. Back in Supabase tap **Authentication → URL Configuration** and set **Site URL** to `https://` plus that host. Save.

### Part D: Build the APK
21. In GitHub add one more secret, `WEB_HOST` = your Render host (no `https://`).
22. Tap **Actions → SECUREX → Run workflow**, choose `build-apk`, tap **Run workflow**. It takes 10 to 20 minutes. Wait for the green tick.
23. Open the finished run and its **Summary**. Copy the **SHA-256** line. In Render add `ANDROID_SHA256` = that value, and tap **Manual Deploy → Deploy latest commit**. This lets the app's PDF landing page open the app directly.
24. On your phone open `https://github.com/YOUR_GITHUB_USERNAME/securex/releases/tag/apk-latest`, tap `securex.apk` to download, then open it. If Android asks, allow your browser to **Install unknown apps**, then tap **Install**.

### Part E: First run and admin
25. Open SECUREX, enter your email, enter the 6-digit code, enter your first and last name. You are in.
26. Make yourself admin: Supabase → **SQL Editor** → run `update public.profiles set is_admin = true where email = 'YOUR_EMAIL';` then open `https://YOUR_HOST/admin` and sign in.

## Access rules and hardening
- Nothing opens without signing in. The server checks the exact, OTP-verified email that signed in against the list you gave. Anyone else sees "Access denied", the attempt is logged, and you get a notification (at most one per person per hour).
- Someone who signs in from a file page gets a session that lives only in that browser tab; signing in from the home page keeps them signed in on that browser until they sign out.
- Each recipient can use a file on one device only: the first one they open it on. Any other device is denied.
- Files are view-only: no edit, save or export. They are shown flattened (canvas or rendered pages) with a watermark burned into images, and any change to the encrypted file fails authentication.
- The website sends a strict Content-Security-Policy, no-store caching and no-index headers on share pages.
- Senders and receivers can use either the Android app or the website. Sending PDFs and screenshot blocking need the app.

## Updating an existing deployment (new zip)
1. GitHub repo → **Add file → Upload files** → upload the new `securex.zip` to the repo root → **Commit changes**.
2. **Actions → Unzip SECUREX → Run workflow**. Render redeploys the website by itself.
3. Supabase → **SQL Editor** → run `0003_web_delivery.sql` (if you have not already) and then `0004_device_lock.sql`. **Run `0004` before step 4**: the new function needs it, and without it every recipient opening a file gets an error. Also run `0005_web_key_escrow.sql` (**required now**, safe to re-run): it creates the table that holds the sealed file keys.
4. **Actions → SECUREX → Run workflow** → `deploy-functions`.
5. **Actions → SECUREX → Run workflow** → `build-apk`, then install the new APK over the old one. (No new SQL is needed beyond `0005`.) Shares that already exist lock to whichever device each recipient uses next.
6. Nothing else to switch on: the invisible mark, **Trace a leak** and the guide (below) work as soon as steps 2 and 4 are done. Step 4 matters for the trace-code lookup: the page loads without it, but the lookup button then answers with an error.
7. After step 2, wait for Render to show the new deploy as **Live** (**Render → your service → Events**) before testing the new pages. While a deploy is running, or just after the free service has been asleep, any page can answer slowly or with a 502/504. See *If a page shows 504 or loads forever* in Troubleshooting.

## How recipients open files (sign-in delivery)
The home page asks people to sign in with their email; **Received files** lists everything sent to the address they signed in with, and tapping a file opens it.
- **Pictures and videos** open in the browser from **Received files** (**Open file**). The server hands the sealed key to the browser only after it has checked: signed in with the verified, listed email; not revoked; not expired; views left; and the first-device lock.
- **PDFs and "Only me" files** open only in the Android app (sign in there with the same email, **Received Files**). Their key is sealed to the recipient's phone, so no website can open them.
- **Files sent before this version** (browser files with no sealed key) cannot be opened from Received files. The list says so; ask the sender to send them again.
- The watermark is not optional. The viewer burns the viewer's email and a trace code into image pixels, overlays a moving watermark on images and videos, and closes the file if that overlay is removed, hidden, faded, shrunk or edited (dev tools, extensions, user stylesheets). That stops casual removal. It cannot stop someone who rewrites the page's own code or photographs the screen, which is why everything is also traced back to a session.
- **WEB_KEY_SECRET is now optional.** Without it, sealed keys use your project's service-role key. If you prefer your own secret, make a long random one (40+ characters), add it as `WEB_KEY_SECRET` (GitHub repository secret, then run `deploy-functions`, or directly in Supabase → **Project Settings → Edge Functions → Secrets**). **Never change either secret afterwards**: files sealed under the old one stop opening (rotating the service-role key does the same).
- Your privacy policy should say that the file key is kept in sealed form (`legal/privacy.md` already does).

## The in-app and on-site guide
**Menu → Guide** (website, no sign-in needed) is a full instruction card: getting started, sending from the website and the app, opening what you were sent, taking access back, watermarks, tracing a leak, devices, app versus browser, and a fix-it list. The signed-in menu, the front page and the dashboard also link **Trace a leak**, and the Android app's home screen has **Tools and help** buttons that open **Trace a leak** and the guide in the phone's browser. If you change how a feature works, update `website/app/guide/page.tsx` too.

## Tracing a leaked picture (invisible mark)
Every time a recipient opens a **picture** in a browser, the viewer builds a faint pattern into it that is unique to that viewing, on top of the visible watermark. The pattern is spread over the whole picture, so it survives a screenshot, a JPEG re-save, resizing, plain margins around the picture and a crop of a few percent.
- **Fastest way, if the visible text is still readable:** every copy shows `Viewed by: name@mail.com · CUDACFYP`. Open **Trace a leak**, type the 8-character code into **Find the viewer**, and it names the viewer, the file and when it was opened. This works for every file type (pictures, videos, PDFs, the app). It only answers for your own files, it is rate limited (60 lookups an hour), and each lookup is written to the file's activity log. It needs the updated function (`deploy-functions`).
- **Optional: let AI read the visible text (Google Gemini).** Off until you add a Gemini API key. Get a free key at Google AI Studio, then add it as `GEMINI_API_KEY` in Supabase → **Project Settings → Edge Functions → Secrets** (the workflow file is not replaced by the zip, so use the Supabase page rather than a GitHub secret), then run `deploy-functions` so the function restarts with the key. Optionally add `GEMINI_MODEL` (one model name, or several separated by commas) to choose the model; otherwise the function tries `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-2.5-flash` in turn. When a key is set, **Trace a leak** shows **Let AI read it**: the owner uploads the screenshot, ticks a box agreeing it goes to Google, and the browser sends a smaller JPEG copy to the function, which asks Gemini to transcribe the watermark. The model is only a reader: its answer is accepted only if it matches (exactly, or one wrong character away, shown as "close match") a trace code on the caller's own files, and an email printed on the picture that disagrees with the matching account is flagged. Limited to 15 readings an hour per person; each is written to the file's activity log; the picture is never stored by SECUREX. **Privacy:** on the free Gemini plan Google says it may use what you send to improve its products (check Google's current terms), so say so in your privacy policy, for example: "If the owner of a file chooses to, a copy of a leaked picture is sent to Google's Gemini service to read the watermark printed on it." The AI cannot detect the invisible mark (that is a statistical pixel test that runs in the browser). The Gemini part could only be tested here with a simulated Gemini, so if the first real attempt says "Gemini could not read the picture", the reason is shown in brackets (for example an unknown model name or a rejected key).
- **If the visible text was cropped or painted out:** sign in, open **My shared files**, tap **Trace a leak**, scroll to *Or find the hidden mark*, pick which of your pictures it is a copy of, and upload the copy you found. Your browser looks for each viewer's pattern in it and says whether it found one (and whose viewing it was). The leaked copy is checked on your device and is not uploaded. Crop the copy to just the picture first, and use the largest version you have.
- **What you see as a match:** a "match" means a statistical test found one viewer's pattern far above chance (calibrated on 20 real photos with no mark: the highest false score was about 6, a "match" needs 11 and a clear lead over the runner-up, and a "possible" lead starts at 8). In tests on screenshots of the real viewer, marked pictures scored 11 to 25 and unmarked ones about 5.
- **Limits, honestly:** it is evidence of whose viewing a picture came from, not proof of who passed it on. A photo taken of a screen usually destroys it, as does a hard crop, a very small copy, or a picture that is nearly pure black or white. Someone with technical skill can weaken it. It applies to **pictures opened in a browser**; videos, PDFs and files opened in the Android app carry only the visible watermark. The owner's browser is given each viewer's pattern to do the search, so treat a match as a strong lead, not as courtroom evidence.
- **How faint is it:** it is strongest where the picture is busy and weakest in plain skies and walls, where a stronger mark would show. In a completely plain area it may still be faintly visible as fine grain if you look closely. The viewer card tells the person that a mark is present.
- **No setup or SQL.** Each pattern is derived from the viewing's trace code with your project's service-role key, so nothing extra is stored. If you ever **rotate the service-role key**, pictures viewed before the change can no longer be traced.
- Your privacy policy should mention it. Suggested wording for `legal/privacy.md` (not applied for you): "Pictures opened in a browser carry a faint pattern, unique to each viewing, that lets the sender identify which viewing a leaked copy came from."

## Email delivery to other people
Recipients sign in with an emailed code, so Supabase must be able to email codes to any address. With Gmail SMTP (Supabase → **Project Settings → Authentication → SMTP Settings**: host `smtp.gmail.com`, port `465`, your Gmail address, a Gmail App password) that works for any recipient. Limits to know: Gmail allows roughly 500 emails a day, and Supabase has its own **Authentication → Rate Limits** setting (raise the emails-per-hour limit above the small default). Codes can land in spam the first time.

## Test checklist (the nine required steps plus extras)
You can test with one phone: both accounts register the same phone key, so sign out and in as the second user. (In real use every person has their own phone.)
1. Account A registers. 2. Sign out; account B registers (use a second email). 3. As A, protect a JPG and share it with B's email. 4. Sign in as B. 5. Open the website, sign in as B with B's email and the emailed code, open **Received files**, tap the file, then **Open file**: the image shows with a watermark. 6. As A, open My Shared Files and tap TAKE BACK, confirm. 7. As B, open the file from Received files again. 8. Expect: "Access to this file has been revoked by its owner."
Device lock: send a picture to B, open it from Received files in Chrome as B (works, and keeps working if you close the tab and sign in again). Then sign in as B in a different browser or on another device, or in a private window, and try to open the same file: expect "Access denied … locked to the first device", an "Access denied (device locked)" line in the file's activity, and a notification for A.
Also try: a third account signing in (the file is not in their list, so it is not shown), a one-hour share after it expires, View once (second open is refused), a wrong OTP, airplane mode during upload (clear error, no half-created share), and Settings → Delete account.

## What the backend processes
See `legal/privacy.md`. In short: email, name, optional photo, encrypted files and their metadata, recipient emails, device public keys and labels, access records and trace codes. Never plaintext files. Keys are never stored readable: private (app) shares hold only keys sealed to the recipients' phones, and a browser share holds its key sealed with a secret that lives only in the function settings (`WEB_KEY_SECRET`, or the service-role key if you did not set one).

## Troubleshooting
- **App says "This phone cannot open this file"**: the file's key was sealed for another phone, or for an earlier install of SECUREX on this phone (each install gets a new key, and a new install is also a new device). No view is used. Ask the sender to share the file again while this phone is signed in. If a recipient has several phones, the key goes to the one used most recently.
- **Tapping a received picture or video in the app opens the browser**: that is how pictures and videos are delivered. Sign in on the website with the same email and the file opens there. Only PDFs open inside the app.
- **"Address not found" or the site will not open from the app**: the app was built with the wrong `WEB_HOST`. In GitHub → **Settings → Secrets and variables → Actions** make `WEB_HOST` exactly your Render host (for example `securex-1-8mr1.onrender.com`, copied from the top of your Render service page, no `https://`, no `/`), then run `build-apk` and install the new APK. The build log prints the address it used.
- **Sending fails with "could not store the key"**: run `0005_web_key_escrow.sql` in the Supabase SQL Editor, then run `deploy-functions` and try again.
- **A received file says it was sent before sign-in delivery existed**: it has no sealed key. Ask the sender to send it again.
- **If a page shows 504 or loads forever**: a 504 or 502 is Render's front door giving up, not an error in a page. Every page of this website is plain client code, and none of them does server work, so a single page cannot be the cause. Usual reasons: (1) the free plan puts the service to sleep after about 15 minutes with no visitors, and waking it takes 30 to 60 seconds, sometimes longer; (2) a deploy is still running after **Unzip SECUREX** (the build takes several minutes on the free plan); (3) the build ran out of memory and failed, which leaves the old version running. To tell which: **Render → your service → Events** (the newest deploy should say **Live**) and **Logs** (copy the last 30 lines, including any `Out of memory` or `Killed` line). Then open the front page and the Features page: if those are slow too, it is the hosting. To stop the sleeping, a free uptime pinger (for example UptimeRobot, one HTTP check of your site's address every 5 minutes) keeps it awake, or move the Render service to a paid plan. If **Guide** and **Trace a leak** answer 404 instead, the site is still running the old build: run **Unzip SECUREX** again and wait for **Live**.
- **Build fails** (red step): open the run, open the red step, copy the last 40 lines. Most failures are a missing secret.
- **APK build fails with `Unknown prop type for "opacity": "undefined"` in `react-native-svg/.../ClipPathNativeComponent.ts`**: `react-native-svg` is too new for React Native 0.76.5 (15.13.0 dropped React Native below 0.78, 15.16.0 below 0.80). `scripts/build-mobile.sh` pins it to `15.8.0`. If you ever see this again, check that the pin is still in that file, and raise the pin only together with the React Native version.
- **`deploy-functions` fails with `HostedMutationConsentRequiredError`, or an unknown `--project-ref` flag**: Supabase CLI v3 needs `--yes` in unattended runs and `--remote=<project ref>` instead of `--project-ref`. The workflow in `.github/workflows/securex.yml` already does both and uses `supabase/setup-cli@v3`. A workflow file you pasted into GitHub earlier is not replaced by the zip, so copy the `functions` job from this zip's file if your repo still has the old one.
- **No code email**: set up custom SMTP (step 6) and check both email templates contain `{{ .Token }}`.
- **A PDF's landing page opens the browser, not the app**: the `ANDROID_SHA256` value is missing or wrong (step 23). The page's **Open in SECUREX** button still works.
