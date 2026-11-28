import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const CHUNK = 1 << 20;
const nonce = (p, i) => Buffer.concat([p, Buffer.from([(i >>> 24) & 255, (i >>> 16) & 255, (i >>> 8) & 255, i & 255])]);
function enc(plain, key, chunk = CHUNK) {
  const prefix = crypto.randomBytes(8), parts = [Buffer.from([0x53, 0x58, 1]), prefix];
  for (let i = 0, off = 0; ; i++) {
    const piece = plain.subarray(off, off + chunk), fin = off + chunk >= plain.length;
    const c = crypto.createCipheriv('aes-256-gcm', key, nonce(prefix, i)); c.setAAD(Buffer.from([fin ? 1 : 0]));
    parts.push(c.update(piece), c.final(), c.getAuthTag());
    if (fin) break; off += chunk;
  }
  return Buffer.concat(parts);
}
function dec(file, key, chunk = CHUNK) {
  assert.equal(file[0], 0x53); const prefix = file.subarray(3, 11), sz = chunk + 16, out = [];
  for (let i = 0, off = 11; ; i++) {
    const piece = file.subarray(off, off + sz), fin = off + sz >= file.length;
    const d = crypto.createDecipheriv('aes-256-gcm', key, nonce(prefix, i)); d.setAAD(Buffer.from([fin ? 1 : 0]));
    d.setAuthTag(piece.subarray(piece.length - 16)); out.push(d.update(piece.subarray(0, piece.length - 16)), d.final());
    if (fin) break; off += sz;
  }
  return Buffer.concat(out);
}
const key = crypto.randomBytes(32), CH = 64;                      // tiny chunks so the test covers multi-chunk files
const plain = crypto.randomBytes(CH * 3 + 10), f = enc(plain, key, CH);
assert.deepEqual(dec(f, key, CH), plain);                          // round trip
const t = Buffer.from(f); t[40] ^= 1; assert.throws(() => dec(t, key, CH));            // bit flip
assert.throws(() => dec(f.subarray(0, f.length - (CH + 16)), key, CH));                // dropped final chunk
const sw = Buffer.from(f); f.copy(sw, 11, 11 + CH + 16, 11 + 2 * (CH + 16)); f.copy(sw, 11 + CH + 16, 11, 11 + CH + 16);
assert.throws(() => dec(sw, key, CH));                                                  // reordered chunks
assert.throws(() => dec(f, crypto.randomBytes(32), CH));                                // wrong key
console.log('SX1 format: round-trip, bit-flip, truncation, reorder, wrong-key all behave correctly');
