# Privacy Policy
Version 1.0. SECUREX is created and operated by Ashraf Abdalla.

## What stays on your phone
- Your original files. SECUREX never uploads a file you do not choose to share.
- Your private encryption keys. They live in the Android Keystore and never leave it.
- File keys. They exist on your phone only while a file is being encrypted or opened.

## What our servers process
- Your email address, first name, last name and an optional profile photo.
- For files you choose to share: the encrypted file only, plus its name, type, size and your sharing rules (who, how many views, expiry).
- Recipient email addresses you enter.
- The public key of each of your devices, and a device label such as the phone model.
- Access records: who opened a file, when, whether access was allowed or denied, and a trace code for each viewing session.
- A device identifier. Your phone or browser creates a random ID and keeps it on the device. We store only a one-way hash of it, together with the time it was first used, against each file shared with you. A shared file is locked to the first device it is opened on, and any other device is refused. Clearing your browser data or using a private window makes your browser look like a new device.
- In-app notifications and, if someone reports a file, the abuse report.
- Network logs kept by our hosting providers (Supabase and Render), which may include IP addresses.

## What we cannot see
What your files contain, in normal operation. Files are encrypted before they leave your phone or browser, and we store only the encrypted file and its metadata, so that recipients can open a file and you can take access back. For PDFs and files only you can open (Android app), the key is sealed to the recipient's phone, so we cannot open them. For pictures and videos delivered through the website, see the next section: we keep the key in sealed form, so we do not look at your files, but our systems can decrypt them while that key is stored.

## Sign-in delivery (pictures and videos)
We do not send files as links. You type the email addresses of the people who may open a file. They sign in to the website with that address and an emailed one-time code, and open the file from Received files. So that this works, the file's decryption key is kept on our servers in sealed form (encrypted with a secret held only in our server settings) and is given only to a signed-in person on your list, while access is not revoked or expired and views remain. The sealed key is deleted when you take the share back or delete it. Someone who controls our servers and that secret could decrypt these files; use the Android app's private mode (PDFs, or Only me) when that is not acceptable. Someone who signs in from a file page has a sign-in session that ends when they close the tab; the random device ID described above stays in the browser so the same device is recognised the next time. When someone signed in with an address that is not on your list tries to open a file, we record it and tell you.

## Watermarks and logging
When you open a protected file, your email address and a trace code appear on screen, and the sender can see that you opened it, when, and for how long. If your device detects a screen capture, the sender is told.

## Who sees what
Senders see access records about their own files, including viewers' email addresses. Administrators can see account details and security events for abuse prevention and support.

## What we do not do
No advertising, no selling of data, no third-party analytics.

## Deleting data
You can delete any share, which removes the encrypted file and its access records. You can delete your account, which removes your profile, files, shares and records. Access records about your own viewing of other people's files stay with those senders until they delete the share or their account.

## Your keys and your phone
Your keys belong to the phone that created them. If you lose or reset the phone, files shared with you on it cannot be opened until the sender shares them again.

## Contact
[contact email]
