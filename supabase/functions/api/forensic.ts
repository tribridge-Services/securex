// Seed for the invisible per-viewing watermark (the pattern itself is drawn in the browser: website/lib/forensic.ts).
//
// The seed is not stored. It is HMAC-SHA256 of the viewing's trace code under a server-only secret (the project's
// service-role key), so it can be re-created whenever the owner asks to trace a leaked picture, and nobody who only
// has the picture or the trace code can work it out. Consequence: rotating that key changes every seed, so pictures
// shown before a rotation can no longer be traced. The README says so.
const TRACE_RE = /^[A-Z2-9]{8}$/;
const enc = new TextEncoder();

function b64u(b: ArrayBuffer): string {
  let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 43-character base64url seed (256 bits) for one viewing, or throws if the secret or trace code is unusable. */
export async function wmSeed(secret: string, traceCode: string): Promise<string> {
  if (typeof secret !== "string" || secret.length < 16) throw new Error("wm_secret_missing");
  if (!TRACE_RE.test(traceCode)) throw new Error("bad_trace_code");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", key, enc.encode("sx-wm1|" + traceCode)));
}
