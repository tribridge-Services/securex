// Checks the browser-key seal used by sign-in delivery (supabase/functions/api/webkey.ts). Run: node tests/web-key.test.mjs
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { escrowOn, sealSecret, sealWebKey, unsealWebKey, WEB_KEY_RE } from '../supabase/functions/api/webkey.ts';

const secret = crypto.randomBytes(32).toString('hex');
const key = crypto.randomBytes(32).toString('base64url');
const id = crypto.randomUUID();
assert.ok(WEB_KEY_RE.test(key));

assert.equal(escrowOn(''), false); assert.equal(escrowOn(undefined), false); assert.equal(escrowOn('x'.repeat(31)), false); assert.equal(escrowOn('x'.repeat(32)), true);

// Which secret seals keys: an explicit WEB_KEY_SECRET wins, otherwise the service-role key, otherwise nothing.
const svc = crypto.randomBytes(48).toString('base64url');
assert.equal(sealSecret(secret, svc), secret);
assert.equal(sealSecret('', svc), svc); assert.equal(sealSecret(undefined, svc), svc); assert.equal(sealSecret('too short', svc), svc);
assert.equal(sealSecret('', ''), ''); assert.equal(sealSecret(undefined, undefined), ''); assert.equal(sealSecret('short', 'short'), '');
assert.equal(escrowOn(sealSecret('', svc)), true, 'works with no WEB_KEY_SECRET at all');

const sealed = await sealWebKey(secret, id, key);
assert.ok(!sealed.includes(key));
assert.equal(await unsealWebKey(secret, id, sealed), key);
assert.notEqual(await sealWebKey(secret, id, key), sealed, 'fresh nonce each time');

assert.equal(await unsealWebKey(secret, crypto.randomUUID(), sealed), null, 'bound to its file');
assert.equal(await unsealWebKey(crypto.randomBytes(32).toString('hex'), id, sealed), null, 'wrong secret');
const bad = Buffer.from(sealed, 'base64url'); bad[20] ^= 1;
assert.equal(await unsealWebKey(secret, id, bad.toString('base64url')), null, 'tampering');
assert.equal(await unsealWebKey(secret, id, 'AAAA'), null, 'too short');
assert.equal(await unsealWebKey(secret, id, '!!not base64!!'), null, 'garbage');
assert.equal(await unsealWebKey('short', id, sealed), null, 'escrow off');
await assert.rejects(() => sealWebKey('short', id, key));
await assert.rejects(() => sealWebKey(secret, id, 'not-a-43-char-key'));
console.log('Web key seal: round-trips, is bound to the file and secret, rejects tampering, falls back to the service-role key when WEB_KEY_SECRET is not set, and is inert when no secret exists');
