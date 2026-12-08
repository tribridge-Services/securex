// Sign-in delivery: how a recipient opens a file in the browser WITHOUT any link.
// The sender's client encrypts the file and hands the file key to the API, which SEALS it here (AES-256-GCM, key derived
// with HKDF from a server-side secret, file id bound in as AAD so a sealed key cannot be moved to another file) and stores
// only the sealed form. The API hands the key back only to a signed-in, listed, device-locked recipient who is opening
// that file (never to the owner's browser, never to anyone else).
// The secret is WEB_KEY_SECRET when it is set (32+ characters); otherwise the project's own SUPABASE_SERVICE_ROLE_KEY,
// which every Edge Function already has, so nothing has to be configured for this to work (see sealSecret).
// Runs unchanged under Deno (Edge Functions) and Node (tests/web-key.test.mjs).
const enc = new TextEncoder();

/** A file key as the website writes it: 32 random bytes, base64url, 43 characters. */
export const WEB_KEY_RE = /^[A-Za-z0-9_-]{43}$/;
export const escrowOn = (secret?: string | null) => typeof secret === "string" && secret.length >= 32;

/** Which secret seals the keys: an explicit WEB_KEY_SECRET wins, else the service-role key. "" means neither is usable. */
export const sealSecret = (webKeySecret?: string | null, serviceKey?: string | null): string =>
  escrowOn(webKeySecret) ? (webKeySecret as string) : escrowOn(serviceKey) ? (serviceKey as string) : "";

const b64u = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function sealKey(secret: string) {
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("securex-web-key-v1"), info: enc.encode("file-key-seal") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function sealWebKey(secret: string, fileId: string, key: string): Promise<string> {
  if (!escrowOn(secret)) throw new Error("escrow_off");
  if (!WEB_KEY_RE.test(key)) throw new Error("bad_key");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(fileId) }, await sealKey(secret), enc.encode(key)));
  const out = new Uint8Array(iv.length + ct.length); out.set(iv); out.set(ct, iv.length);
  return b64u(out);
}

/** The original key, or null if the secret changed, the data was altered, or it belongs to another file. */
export async function unsealWebKey(secret: string, fileId: string, sealed: string): Promise<string | null> {
  try {
    if (!escrowOn(secret)) return null;
    const raw = unb64u(sealed);
    if (raw.length < 12 + 16) return null;
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12), additionalData: enc.encode(fileId) }, await sealKey(secret), raw.slice(12));
    const key = new TextDecoder().decode(pt);
    return WEB_KEY_RE.test(key) ? key : null;
  } catch { return null; }
}
