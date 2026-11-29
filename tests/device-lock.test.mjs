// Checks the pieces of the one-device-per-recipient lock that run outside Postgres:
//  - the server hashes/validates device IDs and fails closed on anything malformed,
//  - the website keeps one stable ID per browser (across tabs, sign-ins and partial storage clearing),
//  - the website, the phone app and the server agree on what a valid ID looks like.
// The first-device-wins rule itself is atomic SQL (supabase/migrations/0004_device_lock.sql, bind_device).
// Run: node tests/device-lock.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deviceHash, DEVICE_ID_RE as SERVER_RE } from '../supabase/functions/api/device.ts';
import { DEVICE_ID_RE as WEB_RE, newDeviceId } from '../website/lib/device.ts';

// ---- Server: validation and hashing ----
const id = newDeviceId();
assert.equal(id.length, 43);
assert.match(id, SERVER_RE);
const h = await deviceHash(id);
assert.match(h, /^[0-9a-f]{64}$/);
assert.equal(await deviceHash(id), h, 'hash is deterministic, so the same device always matches');
assert.notEqual(await deviceHash(newDeviceId()), h, 'different devices get different hashes');
assert.ok(!h.includes(id), 'the raw ID is never what is stored');
for (const bad of [undefined, null, '', 0, 42, {}, [], 'short', 'a'.repeat(21), 'a'.repeat(129), `${id} `, ' ' + id, `${id}\n`, id + '=', 'é'.repeat(30), 'a b'.repeat(10), '../'.repeat(10)])
  assert.equal(await deviceHash(bad), null, `rejects ${JSON.stringify(bad)}`);
assert.notEqual(await deviceHash('a'.repeat(22)), null);
assert.notEqual(await deviceHash('a'.repeat(128)), null);
const seen = new Set(); for (let i = 0; i < 2000; i++) seen.add(newDeviceId()); assert.equal(seen.size, 2000, 'IDs do not collide');
console.log('Server: device IDs are validated and hashed; missing or malformed IDs are rejected (fail closed)');

// ---- All three places that define "valid" must agree ----
assert.equal(WEB_RE.source, SERVER_RE.source, 'website and server ID patterns match');
const mobile = readFileSync(new URL('../mobile/src/device.ts', import.meta.url), 'utf8').match(/const RE = \/(.+)\/;/);
assert.ok(mobile, 'found the pattern in mobile/src/device.ts');
assert.equal(mobile[1], SERVER_RE.source, 'phone app and server ID patterns match');
console.log('Website, app and server agree on the device ID format');

// ---- Website: one stable ID per browser ----
let n = 0, lastCookieWrite = '';
function browser({ storage = true, https = true, cookies = true, keep } = {}) {
  const ls = keep?.ls ?? new Map(), ck = keep?.ck ?? new Map();
  globalThis.localStorage = storage
    ? { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)) }
    : { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      get cookie() { return [...ck].map(([k, v]) => `${k}=${v}`).join('; '); },
      set cookie(s) { if (!cookies) throw new Error('blocked'); lastCookieWrite = s; const kv = s.split(';')[0]; const i = kv.indexOf('='); ck.set(kv.slice(0, i), kv.slice(i + 1)); },
    },
  });
  globalThis.location = { protocol: https ? 'https:' : 'http:' };
  return { ls, ck };
}
// Each call loads a fresh copy of the module, like a new page load, so its in-memory cache starts empty.
const load = async () => (await import(`../website/lib/device.ts?session=${n++}`)).deviceId;

let b = browser();
const first = (await load())();
assert.match(first, WEB_RE);
assert.equal(b.ls.get('sx-device-id'), first, 'saved in localStorage');
assert.equal(b.ck.get('sx_did'), first, 'mirrored in a cookie');
assert.match(lastCookieWrite, /max-age=\d{7,}/, 'cookie lasts well over a year');
assert.match(lastCookieWrite, /SameSite=Strict/);
assert.match(lastCookieWrite, /Secure/, 'cookie is Secure on https');
for (let i = 0; i < 5; i++) assert.equal((await load())(), first, 'same browser, new tab or sign-in: same ID');
const reuse = await load(); assert.equal(reuse(), reuse(), 'stable within one page too');

b.ls.clear();
assert.equal((await load())(), first, 'cookie restores the ID when localStorage is cleared');
assert.equal(b.ls.get('sx-device-id'), first, 'and puts it back in localStorage');
b.ck.clear();
assert.equal((await load())(), first, 'localStorage keeps the ID when the cookie is cleared');
assert.equal(b.ck.get('sx_did'), first, 'and writes the cookie again');

b.ls.clear(); b.ck.clear();
const afterWipe = (await load())();
assert.match(afterWipe, WEB_RE); assert.notEqual(afterWipe, first, 'clearing everything makes this a new device');

b = browser();
const other = (await load())();
assert.notEqual(other, first, 'a different browser or device gets a different ID');

b = browser({ storage: false, cookies: false });
const blocked = (await load())(); assert.match(blocked, WEB_RE, 'still produces a valid ID when storage and cookies are blocked');

b = browser({ https: false }); (await load())();
assert.doesNotMatch(lastCookieWrite, /Secure/, 'no Secure flag on plain http (local development)');

b = browser(); b.ls.set('sx-device-id', 'not valid!!'); b.ck.set('sx_did', 'also bad');
const repaired = (await load())(); assert.match(repaired, WEB_RE, 'a corrupted stored ID is replaced, not sent to the server');
console.log('Website: one stable ID per browser across tabs and sign-ins, restored from the cookie or localStorage, new after a full wipe');
