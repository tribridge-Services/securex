# SECUREX — Your Files. Your Control.
Founder and creator: Ashraf Abdalla · Android package `com.ashrafabdalla.securex` · Version 1.0.0 (code 1)

Bare React Native (no Expo) Android app, Next.js website, Supabase backend. The APK is built by GitHub Actions, so everything can be done from a phone.

## What is in this repo
| Folder | What it is |
|---|---|
| `mobile/` | React Native app source and the native Kotlin module (AES-256-GCM, Android Keystore, FLAG_SECURE, PDF/video viewers) |
| `website/` | Next.js site: home, features, how it works, security, about, contact, privacy, terms, sign in, dashboard, admin, share-link page, App Links file |
| `supabase/migrations/` | `0001_init.sql` then `0002_complete.sql`: tables, Row Level Security, atomic view counting, revocation, rate limits, storage |
| `supabase/functions/api/` | The Edge Function that performs every privileged action |
| `legal/` | About, Terms, Privacy (one source for the app and the website) |
| `.github/workflows/securex.yml` | Unpacks this zip, deploys the Edge Function, builds and publishes the APK |
| `tests/format.test.mjs` | Executable check of the encrypted file format (`node tests/format.test.mjs`) |

## Design decisions and trade-offs
- **Files stay yours.** Files are encrypted on the phone with AES-256-GCM in 1 MiB chunks (tampering, reordering and truncation fail authentication). Only ciphertext is uploaded, to a private bucket that accepts nothing else.
- **Keys the server cannot open.** Each phone has an RSA-2048 key pair in the Android Keystore. The file key is sealed to each recipient's phone key, so the server cannot decrypt. Taking back access deletes the sealed key and refuses new downloads.
- **Why there is no "anyone with the link" mode.** It would require the server to hold the key, which breaks the privacy promise. v1 supports people you list, or only you. Someone without an account gets access after they sign up and you open SECUREX once (the app finishes the key hand-off).
- **One phone per account for receiving.** A key belongs to the phone that made it. If a phone is lost or reset, files shared with it must be shared again.
- **Leak tracing.** Every viewing session gets a trace code (stored in `file_views`) printed with the viewer's email across the screen. It is evidence, not proof of who held the device, and a camera can defeat it.
- **Server-side checks.** Expiry, revocation and view limits are enforced in Postgres (`consume_view` takes row locks) and the Edge Function. Clients are read-only under RLS.
- **Not included in v1, on purpose.** Exporting an encrypted package (useless without a server-released key), resumable uploads (failed uploads are retried 3 times and cleaned up), push notifications (the `notifications` table and `user_devices.push_token` are ready for Firebase), and web decryption (websites cannot hold Keystore keys).
- **Signing.** The APK is signed with the standard React Native debug key, fine for installing and testing. Publishing to Google Play needs your own release key.

## Step by step (all from your phone)

### Part A: Supabase
1. Open **supabase.com** in your browser and sign in. Tap **New project**. Name it `securex`, choose a database password and **save it somewhere**, choose the region closest to you, tap **Create new project**. Wait until it says it is ready.
2. Tap **SQL Editor** in the left menu, then **New query**. Open `supabase/migrations/0001_init.sql` from this repo, copy everything, paste it in, tap **Run**. You should see "Success".
3. Tap **New query** again, paste all of `supabase/migrations/0002_complete.sql`, tap **Run**. (It is safe to run twice.)
4. Tap **Authentication → Emails** (or **Email Templates**). Open **Confirm signup** and replace the body with `<h2>Your SECUREX code</h2><p>Your code is <b>{{ .Token }}</b></p>`, then save. Do the same for **Magic Link**. New users receive the first one and returning users the second, and both must show the code.
5. Tap **Authentication → Sign In / Providers → Email**. Make sure Email is on, then set **Email OTP length** to 6 and **Email OTP expiration** to 600 seconds. Save.
6. Tap **Project Settings → Authentication → SMTP Settings** and turn on **Custom SMTP**. The built-in sender allows only a few emails an hour, so sign-in codes would fail. Free options: Brevo, Resend, or Gmail (host `smtp.gmail.com`, port 465, your Gmail address, and a Gmail **App password**). Save.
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
23. Open the finished run and its **Summary**. Copy the **SHA-256** line. In Render add `ANDROID_SHA256` = that value, and tap **Manual Deploy → Deploy latest commit**. This lets share links open the app directly.
24. On your phone open `https://github.com/YOUR_GITHUB_USERNAME/securex/releases/tag/apk-latest`, tap `securex.apk` to download, then open it. If Android asks, allow your browser to **Install unknown apps**, then tap **Install**.

### Part E: First run and admin
25. Open SECUREX, enter your email, enter the 6-digit code, enter your first and last name. You are in.
26. Make yourself admin: Supabase → **SQL Editor** → run `update public.profiles set is_admin = true where email = 'YOUR_EMAIL';` then open `https://YOUR_HOST/admin` and sign in.

## Test checklist (the nine required steps plus extras)
You can test with one phone: both accounts register the same phone key, so sign out and in as the second user. (In real use every person has their own phone.)
1. Account A registers. 2. Sign out; account B registers (use a second email). 3. As A, protect a JPG and share it with B's email. 4. Sign in as B. 5. Open the share link, tap Open file: the image shows with a watermark. 6. As A, open My Shared Files and tap TAKE BACK, confirm. 7. As B, open the link again. 8. Expect: "Access to this file has been revoked by its owner."
Also try: a third account opening the link (denied), a one-hour share after it expires, View once (second open is refused), a wrong OTP, airplane mode during upload (clear error, no half-created share), and Settings → Delete account.

## What the backend processes
See `legal/privacy.md`. In short: email, name, optional photo, encrypted files and their metadata, recipient emails, device public keys and labels, access records and trace codes. Never plaintext files or keys.

## Troubleshooting
- **Build fails** (red step): open the run, open the red step, copy the last 40 lines. Most failures are a missing secret.
- **No code email**: set up custom SMTP (step 6) and check both email templates contain `{{ .Token }}`.
- **Link opens the browser, not the app**: the `ANDROID_SHA256` value is missing or wrong (step 23). The page's **Open in SECUREX** button still works.
