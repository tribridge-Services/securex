// Device IDs are random secrets created on the viewer's own device (browser or phone) and sent with each request.
// The server never stores one: only this SHA-256 hash, so a database leak cannot be replayed as a device.
export const DEVICE_ID_RE = /^[A-Za-z0-9_-]{22,128}$/;

/** Returns the hash to store/compare, or null when the value is missing or malformed (callers must fail closed). */
export async function deviceHash(raw: unknown): Promise<string | null> {
  if (typeof raw !== "string" || !DEVICE_ID_RE.test(raw)) return null;
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`sx-device-v1:${raw}`)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
