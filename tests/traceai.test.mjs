// Checks the optional AI reading of the visible watermark (supabase/functions/api/traceai.ts). Run: node tests/traceai.test.mjs
import assert from 'node:assert/strict';
import { AiError, checkImage, geminiRead, matchReadings, modelList, readingsFromText, withinOne } from '../supabase/functions/api/traceai.ts';

// ---- the picture the browser sends must really be a picture
const b64 = (bytes) => Buffer.from([...bytes, ...new Array(400).fill(7)]).toString('base64');
assert.equal(checkImage(b64([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
assert.equal(checkImage(b64([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])), 'image/png');
assert.equal(checkImage(b64([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])), 'image/webp');
assert.equal(checkImage(b64([0x25, 0x50, 0x44, 0x46])), null, 'a PDF is not accepted');
assert.equal(checkImage('data:image/png;base64,AAAA'), null, 'a data: URL prefix is rejected');
assert.equal(checkImage('A'.repeat(100)), null, 'too short');
assert.equal(checkImage('*' + b64([0xff, 0xd8, 0xff])), null, 'not base64');
assert.equal(checkImage(b64([0xff, 0xd8, 0xff]), 100), null, 'over the size cap');
assert.equal(checkImage(null), null); assert.equal(checkImage({}), null);

// ---- one-edit tolerance
assert.ok(withinOne('CUDACFYP', 'CUDACFYP'));
assert.ok(withinOne('CUDACFYP', 'CUDAGFYP'), 'one wrong character');
assert.ok(withinOne('CUDACFYP', 'CUDAFYP'), 'one missing character');
assert.ok(withinOne('CUDACFYP', 'CUDAACFYP'), 'one extra character');
assert.ok(!withinOne('CUDACFYP', 'CUDAGFYQ'), 'two wrong characters');
assert.ok(!withinOne('CUDACFYP', 'CUDFYP'), 'two missing');
assert.ok(!withinOne('CUDACFYP', 'XXXXXXXX'));

// ---- reading the model's answer
let r = readingsFromText('{"watermarks":[{"email":"Servicestribridge@Gmail.com","code":"cuda cfyp","share_id":"260e8f0e7152278894"},{"email":"","code":"CUDACFYP"},{"email":"x@y.z","code":"AB"}]}');
assert.deepEqual(r, [{ code: 'CUDACFYP', email: 'servicestribridge@gmail.com' }], 'cleaned, lower-cased email, duplicates and junk dropped');
r = readingsFromText('```json\n{"watermarks":[{"email":"a@b.co","code":"ZZZZZZZZ"}]}\n```');
assert.equal(r[0].code, 'ZZZZZZZZ', 'code fences are tolerated');
r = readingsFromText('Viewed by a@b.co. The code is CUDACFYP and the share id is 260e8f0e71.');
assert.deepEqual(r.map((x) => x.code), ['CUDACFYP'], 'plain text falls back to 8-character words');
assert.deepEqual(readingsFromText(''), []); assert.deepEqual(readingsFromText('{"watermarks":[]}'), []); assert.deepEqual(readingsFromText(undefined), []);
assert.ok(readingsFromText(JSON.stringify({ watermarks: Array.from({ length: 50 }, (_, i) => ({ code: 'ABCDEFG' + String.fromCharCode(65 + (i % 26)) + (i % 9) })) })).length <= 12, 'readings are capped');

// ---- only real codes on the owner's own files can ever match
const known = [{ trace_code: 'CUDACFYP', id: 1 }, { trace_code: 'KMNPQRST', id: 2 }, { trace_code: 'BADCODE0', id: 3 } /* not a real code shape */];
let m = matchReadings([{ code: 'CUDACFYP', email: '' }], known);
assert.deepEqual(m.map((x) => [x.how, x.row.id]), [['exact', 1]]);
m = matchReadings([{ code: 'CUDAGFYP', email: '' }], known);
assert.deepEqual(m.map((x) => [x.how, x.row.id]), [['close', 1]], 'one wrong character gives a close match');
m = matchReadings([{ code: 'CUDAGFYP', email: '' }, { code: 'KMNPQRST', email: '' }], known);
assert.deepEqual(m.map((x) => [x.how, x.row.id]), [['exact', 2]], 'an exact match beats close ones');
assert.deepEqual(matchReadings([{ code: 'XXXXXXXX', email: '' }], known), [], 'unknown code matches nothing');
assert.deepEqual(matchReadings([{ code: 'BADCODE0', email: '' }], known), [], 'rows that are not real code shapes are ignored');
assert.deepEqual(matchReadings([], known), []);

// ---- model list
assert.equal(modelList(undefined)[0], 'gemini-3.8-flash');
assert.deepEqual(modelList('my-model, gemini-3.8-flash').slice(0, 2), ['my-model', 'gemini-3.8-flash']);
assert.equal(new Set(modelList('gemini-3.8-flash')).size, modelList('gemini-3.8-flash').length, 'no duplicates');
assert.ok(!modelList('bad model/../x').includes('bad model/../x'), 'odd model names are dropped');

// ---- the Gemini call (fake fetch)
const png = { mime: 'image/png', b64: 'QUJD' };
const ok = (text) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
const err = (status, message) => new Response(JSON.stringify({ error: { message } }), { status });
let seen;
let out = await geminiRead(png, 'K'.repeat(30), ['m1'], async (url, init) => { seen = { url, init }; return ok('{"watermarks":[]}'); });
assert.equal(out.model, 'm1'); assert.equal(out.text, '{"watermarks":[]}');
assert.match(seen.url, /v1beta\/models\/m1:generateContent$/);
assert.equal(seen.init.headers['x-goog-api-key'], 'K'.repeat(30), 'the key travels in a header, never in the URL');
assert.ok(!seen.url.includes('KKKK'));
const sent = JSON.parse(seen.init.body);
assert.equal(sent.contents[0].parts[1].inline_data.mime_type, 'image/png');
assert.equal(sent.generationConfig.temperature, 0);

const calls = [];
out = await geminiRead(png, 'K'.repeat(30), ['gone', 'next'], async (url) => { calls.push(url); return url.includes('/gone:') ? err(404, 'models/gone is not found') : ok('hello'); });
assert.equal(out.model, 'next'); assert.equal(calls.length, 2, 'an unknown model name falls through to the next one');

await assert.rejects(geminiRead(png, 'K'.repeat(30), ['a', 'b'], async () => err(429, 'quota')), (e) => e instanceof AiError && e.code === 'ai_busy', 'quota: stop, do not hammer');
await assert.rejects(geminiRead(png, 'K'.repeat(30), ['a'], async () => err(403, 'API key not valid')), (e) => e.code === 'ai_key_rejected');
await assert.rejects(geminiRead(png, 'K'.repeat(30), ['a', 'b'], async () => err(400, 'API key not valid. Please pass a valid API key.')), (e) => e.code === 'ai_failed', 'a bad-key 400 does not loop through models');
await assert.rejects(geminiRead(png, 'K'.repeat(30), ['a'], async () => err(500, 'boom')), (e) => e.code === 'ai_failed' && /500/.test(e.detail));
await assert.rejects(geminiRead(png, 'K'.repeat(30), ['a'], async () => { throw new TypeError('network down'); }), (e) => e.code === 'ai_timeout');
await assert.rejects(geminiRead(png, 'K'.repeat(30), ['a', 'b'], async () => err(404, 'nope')), (e) => e.code === 'ai_failed', 'every model unknown');
const leak = await geminiRead(png, 'SECRETKEYSECRETKEYSECRETKEY', ['a'], async () => err(500, 'bad SECRETKEYSECRETKEYSECRETKEY here')).catch((e) => e);
assert.ok(!leak.detail.includes('SECRETKEY'), 'the key is scrubbed from error text');
out = await geminiRead(png, 'K'.repeat(30), ['a'], async () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }));
assert.equal(out.text, '', 'an empty answer is returned as empty text');

console.log('AI watermark reading: image checks, one-edit matching, tolerant parsing, model fallback and error handling all behave; only codes on the owner\'s own files can match');
