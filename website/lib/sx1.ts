// SX1 decryptor (browser, WebCrypto). Same format as the Android module:
// 'S','X',0x01 + 8-byte nonce prefix, then 1 MiB AES-256-GCM chunks, nonce = prefix || counter (4 bytes, big-endian),
// AAD = 0x01 for the final chunk else 0x00. Tampered, reordered or truncated files fail authentication.
export const b64uToBytes = (s: string) => {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export async function decryptSX1(buf: ArrayBuffer, keyB64u: string): Promise<Uint8Array> {
  const SZ = (1 << 20) + 16;
  const raw = b64uToBytes(keyB64u);
  if (raw.length !== 32) throw new Error('bad_key');
  const key = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);
  const data = new Uint8Array(buf);
  if (data.length < 11 + 17 || data[0] !== 0x53 || data[1] !== 0x58 || data[2] !== 1) throw new Error('bad_format');
  const prefix = data.subarray(3, 11);
  const parts: Uint8Array[] = [];
  let total = 0;
  for (let off = 11, i = 0; ; i++) {
    const end = Math.min(off + SZ, data.length);
    const fin = end >= data.length;
    const iv = new Uint8Array(12);
    iv.set(prefix, 0);
    new DataView(iv.buffer).setUint32(8, i);
    const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: new Uint8Array([fin ? 1 : 0]), tagLength: 128 }, key, data.subarray(off, end)));
    parts.push(pt);
    total += pt.length;
    if (fin) break;
    off = end;
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
}

// ---------- sender side (browser): same SX1 format, so the phone and the website can open each other's files ----------
export const bytesToB64u = (b: Uint8Array) => btoa(String.fromCharCode(...Array.from(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function sha256Hex(blob: Blob): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(d), x => x.toString(16).padStart(2, '0')).join('');
}

// File type from the file's own bytes (not its name). The browser sender supports images and videos.
export function sniffType(h: Uint8Array): string | null {
  const at = (i: number, s: string) => h.length >= i + s.length && [...s].every((c, k) => h[i + k] === c.charCodeAt(0));
  if (h.length >= 3 && h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'image/jpeg';
  if (h.length >= 8 && h[0] === 0x89 && at(1, 'PNG')) return 'image/png';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  if (at(4, 'ftyp')) return at(8, 'qt') ? 'video/quicktime' : 'video/mp4';
  return null;
}

export async function encryptSX1(file: Blob, keyBytes: Uint8Array): Promise<Blob> {
  const CHUNK = 1 << 20;
  if (file.size <= 0) throw new Error('empty_file');
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const prefix = crypto.getRandomValues(new Uint8Array(8));
  const parts: BlobPart[] = [new Uint8Array([0x53, 0x58, 1]), prefix];
  for (let off = 0, i = 0; off < file.size; off += CHUNK, i++) {
    const end = Math.min(off + CHUNK, file.size);
    const iv = new Uint8Array(12);
    iv.set(prefix, 0);
    new DataView(iv.buffer).setUint32(8, i);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new Uint8Array([end >= file.size ? 1 : 0]), tagLength: 128 }, key, await file.slice(off, end).arrayBuffer());
    parts.push(new Uint8Array(ct));
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}
