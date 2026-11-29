// A random ID that identifies this browser to SECUREX, so a share can be locked to the first device that opens it.
// It is NOT the sign-in session: that lives only in the tab (sessionStorage) and ends when the tab closes, while
// this ID must survive that, so the same person can sign in again and again on the same device.
// Kept in localStorage and mirrored in a first-party cookie; if one is cleared the other restores it.
// Only a hash of it is ever stored on the server. Clearing both (or using a private window) makes this a new device.
export const DEVICE_ID_RE = /^[A-Za-z0-9_-]{22,128}$/; // keep in sync with supabase/functions/api/device.ts
const KEY = 'sx-device-id';
const COOKIE = 'sx_did';

export function newDeviceId(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); // base64url, 43 chars
}

let cached = '';
export function deviceId(): string {
  if (cached) return cached;
  let id = '';
  try { const v = localStorage.getItem(KEY) ?? ''; if (DEVICE_ID_RE.test(v)) id = v; } catch { /* storage blocked */ }
  if (!id) { const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{22,128})`)); if (m) id = m[1]; }
  if (!id) id = newDeviceId();
  try { localStorage.setItem(KEY, id); } catch { /* storage blocked */ }
  try { document.cookie = `${COOKIE}=${id}; max-age=${400 * 86400}; path=/; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`; } catch { /* cookies blocked */ }
  return (cached = id);
}
