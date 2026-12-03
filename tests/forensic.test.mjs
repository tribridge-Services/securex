// Checks the invisible per-viewing watermark: the server seed (supabase/functions/api/forensic.ts) and the pattern,
// embedding and tracing code (website/lib/forensic.ts). Run: node tests/forensic.test.mjs
// Browser-only parts (the canvas embedder, JPEG re-saves, real photos) are covered by the browser harness, not here.
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { wmSeed } from '../supabase/functions/api/forensic.ts';
import { GRID, AMP, A_MIN, A_MAX, markField, embedRows, ampsFromLuma, traceImage, lumaOf, trimFlat, trimBands, Z_MATCH, Z_POSSIBLE } from '../website/lib/forensic.ts';

// ---- server seed
const secret = crypto.randomBytes(32).toString('hex');
const s1 = await wmSeed(secret, 'ABCD2345');
assert.match(s1, /^[A-Za-z0-9_-]{43}$/);
assert.equal(await wmSeed(secret, 'ABCD2345'), s1, 'same viewing, same seed');
assert.notEqual(await wmSeed(secret, 'ABCD2346'), s1, 'different viewing, different seed');
assert.notEqual(await wmSeed(crypto.randomBytes(32).toString('hex'), 'ABCD2345'), s1, 'different secret, different seed');
await assert.rejects(() => wmSeed('short', 'ABCD2345'));
await assert.rejects(() => wmSeed(secret, 'abcd2345'));
await assert.rejects(() => wmSeed(secret, 'ABCD234'));
await assert.rejects(() => wmSeed(secret, 'ABCD2345; drop'));

// ---- pattern
const seeds = Array.from({ length: 25 }, () => crypto.randomBytes(32).toString('base64url'));
const f0 = markField(seeds[0]);
assert.equal(f0.length, GRID * GRID);
assert.ok(f0.every((v) => v === 1 || v === -1));
assert.deepEqual([...markField(seeds[0])], [...f0], 'a pure function of the seed');
let agree = 0; const f1 = markField(seeds[1]); for (let i = 0; i < f0.length; i++) if (f0[i] === f1[i]) agree++;
assert.ok(Math.abs(agree / f0.length - 0.5) < 0.05, 'two seeds agree on about half the cells');
const plus = [...f0].filter((v) => v > 0).length / f0.length; assert.ok(plus > 0.45 && plus < 0.55, 'balanced');
assert.throws(() => markField('abc'));

// ---- a synthetic "photo": layered value noise, edges and a gradient (deterministic)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function photo(W, H, seed) {
  const r = rng(seed), px = new Uint8ClampedArray(W * H * 4);
  const layers = [];
  for (const cells of [3, 6, 12, 24, 48]) { const g = Float32Array.from({ length: (cells + 2) * (cells + 2) }, () => r() - 0.5); layers.push({ cells, g, w: 1 / cells }); }
  const amp = [60, 34, 20, 12, 7];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 110 + 50 * (x / W) - 30 * (y / H);
    layers.forEach((L, k) => {
      const u = (x / W) * L.cells, vv = (y / H) * L.cells, i = Math.floor(u), j = Math.floor(vv), fx = u - i, fy = vv - j, c = L.cells + 2;
      const a = L.g[j * c + i], b = L.g[j * c + i + 1], d = L.g[(j + 1) * c + i], e = L.g[(j + 1) * c + i + 1];
      v += amp[k] * ((a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy) * 2;
    });
    if ((x - W * 0.3) ** 2 + (y - H * 0.6) ** 2 < (H * 0.18) ** 2) v += 45; // a hard-edged disc
    v += (r() - 0.5) * 6; // sensor noise
    const k = (y * W + x) * 4; px[k] = px[k + 1] = px[k + 2] = Math.max(0, Math.min(255, v)); px[k + 3] = 255;
  }
  return px;
}
const downscale = (px, W, H, f) => { // box filter by integer factor
  const w = Math.floor(W / f), h = Math.floor(H / f), out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += px[((y * f + j) * W + x * f + i) * 4 + c]; out[(y * w + x) * 4 + c] = Math.round(s / (f * f)); out[(y * w + x) * 4 + 3] = 255; }
  return { px: out, w, h };
};
const crop = (px, W, H, p) => { const dx = Math.round(W * p), dy = Math.round(H * p), w = W - 2 * dx, h = H - 2 * dy, out = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] = px[((y + dy) * W + x + dx) * 4 + c]; return { px: out, w, h }; };
const frame = (px, W, H, m, grey) => { const w = W + 2 * m, h = H + 2 * m, out = new Uint8ClampedArray(w * h * 4).fill(grey); for (let i = 3; i < out.length; i += 4) out[i] = 255; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) out[((y + m) * w + x + m) * 4 + c] = px[(y * W + x) * 4 + c]; return { px: out, w, h }; };

const W = 960, H = 720; // big enough that the mesh cells are several pixels
const base = photo(W, H, 7);
const marked = new Uint8ClampedArray(base); embedRows(marked, W, H, 0, H, markField(seeds[0]));

// the mark is faint: the largest per-pixel change is AMP, the average much less
let maxd = 0, sum = 0; for (let i = 0; i < base.length; i += 4) { const d = Math.abs(marked[i] - base[i]); if (d > maxd) maxd = d; sum += d; }
assert.ok(maxd <= AMP + 1, `max change ${maxd}`); assert.ok(sum / (W * H) < AMP * 0.8, 'mean change is well below the peak');

const cands = seeds.map((s, i) => ({ id: 'v' + i, seed: s })); // viewer 0 is the real one
const run = (img, w, h, rect) => traceImage(img, w, h, cands, rect);

let t = run(marked, W, H);
assert.equal(t.verdict, 'match'); assert.equal(t.best.id, 'v0'); assert.ok(t.best.z > Z_MATCH + 5, `intact z ${t.best.z}`);
assert.ok(t.hits[1].z < Z_POSSIBLE - 1, 'the other viewers score like chance');

t = run(base, W, H); assert.equal(t.verdict, 'none', `unmarked z ${t.best.z}`);

// a different viewer's picture points at that viewer, not viewer 0
const other = new Uint8ClampedArray(base); embedRows(other, W, H, 0, H, markField(seeds[7]));
t = run(other, W, H); assert.equal(t.best.id, 'v7'); assert.equal(t.verdict, 'match');

// screenshot-like damage
const ds = downscale(marked, W, H, 2); t = run(ds.px, ds.w, ds.h); assert.equal(t.best.id, 'v0', 'halved'); assert.equal(t.verdict, 'match');
const ds3 = downscale(marked, W, H, 3); t = run(ds3.px, ds3.w, ds3.h); assert.equal(t.best.id, 'v0', 'a third'); assert.notEqual(t.verdict, 'none');
const noisy = new Uint8ClampedArray(marked); const r = rng(3); for (let i = 0; i < noisy.length; i += 4) { const n = (r() + r() + r() - 1.5) * 8; noisy[i] = noisy[i + 1] = noisy[i + 2] = noisy[i] + n; }
t = run(noisy, W, H); assert.equal(t.best.id, 'v0', 'noise'); assert.equal(t.verdict, 'match');
const c3 = crop(marked, W, H, 0.03); t = run(c3.px, c3.w, c3.h); assert.equal(t.best.id, 'v0', '3% crop'); assert.notEqual(t.verdict, 'none');
const fr = frame(ds.px, ds.w, ds.h, 60, 20); t = run(fr.px, fr.w, fr.h); assert.equal(t.best.id, 'v0', 'plain margin around the picture'); assert.equal(t.verdict, 'match');

// helpers
const flat = trimFlat(lumaOf(fr.px, fr.w, fr.h), fr.w, fr.h);
assert.ok(Math.abs(flat.x0 - 60) <= 2 && Math.abs(flat.y0 - 60) <= 2, `trimmed to the picture: ${JSON.stringify(flat)}`);
assert.deepEqual(trimFlat(new Float32Array(100 * 100).fill(40), 100, 100), { x0: 0, y0: 0, x1: 100, y1: 100 }, 'a flat image is left whole');


// ---- per-cell strength: faint on plain areas, strong on busy ones
const S = GRID * 4;
const sample = (px, w, h) => { const l = lumaOf(px, w, h), out = new Float32Array(S * S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let a = 0, n = 0; const x0 = Math.floor(i * w / S), x1 = Math.max(x0 + 1, Math.floor((i + 1) * w / S)), y0 = Math.floor(j * h / S), y1 = Math.max(y0 + 1, Math.floor((j + 1) * h / S)); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { a += l[y * w + x]; n++; } out[j * S + i] = a / n; } return out; };
{
  const rr = rng(11), flatL = new Float32Array(S * S).map(() => 120 + (rr() - 0.5) * 2), busyL = new Float32Array(S * S).map(() => 40 + rr() * 160);
  const af = ampsFromLuma(flatL), ab = ampsFromLuma(busyL);
  assert.ok(af.every((v) => v === A_MIN), 'plain picture: every cell at the weakest strength');
  assert.ok(ab.every((v) => v === A_MAX), 'busy picture: every cell at full strength');
  const ph = photo(W, H, 7), am = ampsFromLuma(sample(ph, W, H));
  assert.ok(am.every((v) => v >= A_MIN && v <= A_MAX));
  // a picture that is half plain sky, half texture: the sky cells are clearly weaker than the texture cells
  const half = new Uint8ClampedArray(W * H * 4); const r2 = rng(5);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, v = y < H / 2 ? 150 + 40 * (y / H) + (r2() - 0.5) * 1.5 : 60 + r2() * 140; half[k] = half[k + 1] = half[k + 2] = v; half[k + 3] = 255; }
  const ah = ampsFromLuma(sample(half, W, H)); let top = 0, bot = 0; for (let j = 4; j < GRID / 2 - 4; j++) for (let i = 4; i < GRID - 4; i++) top += ah[j * GRID + i]; for (let j = GRID / 2 + 4; j < GRID - 4; j++) for (let i = 4; i < GRID - 4; i++) bot += ah[j * GRID + i];
  const n = (GRID / 2 - 8) * (GRID - 8); assert.ok(top / n < A_MIN + 0.6 && bot / n > A_MAX - 0.6, `sky ${top / n} vs texture ${bot / n}`);
  // embedding with those strengths: still faint, still found
  const m2 = new Uint8ClampedArray(ph); embedRows(m2, W, H, 0, H, markField(seeds[3]), AMP, am);
  let mx = 0, sm = 0; for (let i = 0; i < ph.length; i += 4) { const d = Math.abs(m2[i] - ph[i]); if (d > mx) mx = d; sm += d; }
  assert.ok(mx <= A_MAX + 1 && sm / (W * H) < A_MAX * 0.7);
  const tt = traceImage(m2, W, H, cands); assert.equal(tt.best.id, 'v3'); assert.equal(tt.verdict, 'match');
  const d2 = downscale(m2, W, H, 2); const t2 = traceImage(d2.px, d2.w, d2.h, cands); assert.equal(t2.best.id, 'v3', 'adaptive strengths survive a screenshot-sized copy'); assert.notEqual(t2.verdict, 'none');
  // the plain half of the half-sky picture carries a mark too (faint, but the pattern is in it)
  const h2 = new Uint8ClampedArray(half); embedRows(h2, W, H, 0, H, markField(seeds[9]), AMP, ah);
  const th = traceImage(h2, W, H, cands); assert.equal(th.best.id, 'v9'); assert.notEqual(th.verdict, 'none');
}

// ---- bands that are mostly plain but crossed by overlay text (a screenshot of the viewer)
{
  const ds = downscale(marked, W, H, 2), fr = frame(ds.px, ds.w, ds.h, 70, 18), rr = rng(21);
  for (let n = 0; n < 40; n++) { const x = Math.floor(rr() * (fr.w - 60)), y = Math.floor(rr() * fr.h); if (y > 70 && y < fr.h - 70 && x > 70 && x < fr.w - 130) continue; for (let i = 0; i < 50; i++) { const k = (y * fr.w + x + i) * 4; if (k + 2 < fr.px.length) fr.px[k] = fr.px[k + 1] = fr.px[k + 2] = 235; } }
  const b = trimBands(lumaOf(fr.px, fr.w, fr.h), fr.w, fr.h);
  assert.ok(Math.abs(b.x0 - 70) <= 3 && Math.abs(b.y0 - 70) <= 3 && Math.abs(b.x1 - (fr.w - 70)) <= 3 && Math.abs(b.y1 - (fr.h - 70)) <= 3, `bands trimmed: ${JSON.stringify(b)}`);
  const tb = traceImage(fr.px, fr.w, fr.h, cands); assert.equal(tb.best.id, 'v0', 'margins with text crossing them'); assert.notEqual(tb.verdict, 'none');
}

// a nearly-black or nearly-white picture cannot carry a mark; tracing it must not crash or invent a match
const dark = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < dark.length; i += 4) dark[i + 3] = 255;
t = run(dark, W, H); assert.equal(t.verdict, 'none');
assert.equal(traceImage(new Uint8ClampedArray(16 * 16 * 4), 16, 16, cands).verdict, 'none', 'tiny image');
assert.equal(traceImage(marked, W, H, []).verdict, 'none', 'no candidates');

console.log('Forensic mark: seed is private and per-viewing; the pattern is faint and adapts to the picture; the right viewer is found after downscale, noise, crop and margins; unmarked pictures match nobody');
