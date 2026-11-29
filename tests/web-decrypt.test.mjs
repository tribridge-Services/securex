// Proves the browser decryptor (website/lib/sx1.ts) reads the exact SX1 format the phone writes,
// including multi-chunk files, and rejects tampering. Run: node tests/web-decrypt.test.mjs
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { decryptSX1, encryptSX1, sniffType, bytesToB64u } from '../website/lib/sx1.ts';
const CHUNK = 1 << 20;
const nonce = (p, i) => Buffer.concat([p, Buffer.from([(i >>> 24) & 255, (i >>> 16) & 255, (i >>> 8) & 255, i & 255])]);
function enc(plain, key) {
  const prefix = crypto.randomBytes(8), parts = [Buffer.from([0x53, 0x58, 1]), prefix];
  for (let i = 0, off = 0; ; i++) {
    const piece = plain.subarray(off, off + CHUNK), fin = off + CHUNK >= plain.length;
    const c = crypto.createCipheriv('aes-256-gcm', key, nonce(prefix, i)); c.setAAD(Buffer.from([fin ? 1 : 0]));
    parts.push(c.update(piece), c.final(), c.getAuthTag());
    if (fin) break; off += CHUNK;
  }
  return Buffer.concat(parts);
}
const toAb = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const key = crypto.randomBytes(32), k64 = key.toString('base64url');
assert.equal(k64.length, 43);
for (const n of [1, 1000, CHUNK, CHUNK + 1, 2.5 * CHUNK]) {
  const plain = crypto.randomBytes(n), f = enc(plain, key);
  assert.deepEqual(Buffer.from(await decryptSX1(toAb(f), k64)), plain);
}
const f = enc(crypto.randomBytes(2.5 * CHUNK), key);
const t = Buffer.from(f); t[5000] ^= 1;
await assert.rejects(() => decryptSX1(toAb(t), k64));
await assert.rejects(() => decryptSX1(toAb(f.subarray(0, f.length - (CHUNK + 16))), k64));
await assert.rejects(() => decryptSX1(toAb(f), crypto.randomBytes(32).toString('base64url')));
console.log('Browser decryptor matches the phone format (1 byte to 2.5 chunks); tampering, truncation and wrong key are rejected');

// Sender side: the browser encrypts, both the browser decryptor and an independent Node implementation read it back.
function nodeDecrypt(file, key) {
  const prefix = file.subarray(3, 11), SZ = CHUNK + 16, out = [];
  for (let i = 0, off = 11; ; i++) {
    const piece = file.subarray(off, off + SZ), fin = off + SZ >= file.length;
    const d = crypto.createDecipheriv('aes-256-gcm', key, nonce(prefix, i)); d.setAAD(Buffer.from([fin ? 1 : 0]));
    d.setAuthTag(piece.subarray(piece.length - 16)); out.push(d.update(piece.subarray(0, piece.length - 16)), d.final());
    if (fin) break; off += SZ;
  }
  return Buffer.concat(out);
}
for (const n of [1, 777, CHUNK, CHUNK + 5, 2.5 * CHUNK]) {
  const plain = crypto.randomBytes(n), k = crypto.getRandomValues(new Uint8Array(32));
  const blob = await encryptSX1(new Blob([plain]), k);
  const ct = Buffer.from(await blob.arrayBuffer());
  assert.deepEqual(nodeDecrypt(ct, Buffer.from(k)), plain);
  assert.deepEqual(Buffer.from(await decryptSX1(toAb(ct), bytesToB64u(k))), plain);
}
assert.equal(sniffType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
assert.equal(sniffType(new TextEncoder().encode('....ftypqt  ')), 'video/quicktime');
assert.equal(sniffType(new TextEncoder().encode('%PDF-1.7')), null);
console.log('Browser sender: files it encrypts open in Node and in the browser decryptor; file-type sniffing works');
