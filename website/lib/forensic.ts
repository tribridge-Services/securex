// Invisible per-viewing watermark ("forensic mark") for images shown in the browser viewer.
//
// What it is: a faint, smooth pattern of brightness changes over the WHOLE picture, unique to one viewing session.
// It is generated from a seed the server makes for that session (HMAC of the trace code under a server-only secret).
// It is a random +1/-1 value on a GRID x GRID mesh, smoothly interpolated, scaled to about +-AMP grey levels.
// It is spread over the whole picture in cells of 1/GRID of its width, far larger than a pixel, so it survives what a
// visible watermark does not: painting out the visible text, a screenshot (the picture is shown smaller than its real size),
// re-saving as JPEG, resizing, and a crop of a few percent. A finer mesh is easier to find (less of the picture's own detail
// competes with it); a coarser one tolerates a rougher crop. 96 cells is the measured balance.
//
// What it is not: unbreakable. Anyone who reads this code and has their own seed could estimate and subtract their own
// pattern, a very hard crop removes it, and a photo of a screen warps it. It identifies casual and professional-editor leaks,
// not a determined engineer. See the README.
//
// Finding it again (the owner's /trace page): resample the leaked picture onto the same mesh, remove the picture's own
// content with a high-pass, and measure how well it lines up with each viewer's pattern. A match stands out by many
// standard deviations; everyone else's pattern scores like noise. The search also tries small shifts and scale changes.

export const GRID = 96;
export const AMP = 5; // grey levels (0-255) added by the mark when no per-cell strength is given (tests, reference)
export const A_MIN = 2; // weakest cell: plain skies and walls, where a mark would show
export const A_MAX = 7; // strongest cell: busy texture, where it is hidden
const SUB = 4; // samples per cell side when judging how busy the picture is
const ACT_FULL = 10; // a cell this many grey levels busier than a plain one gets the full strength

const IGNORE_RING = 1; // outermost cells are ignored when matching: rounded corners, crops and letter-boxing land there

function fromB64u(s: string): Uint8Array {
  const t = s.replace(/-/g, '+').replace(/_/g, '/'); const b = atob(t + '==='.slice((t.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}

function sfc32(a: number, b: number, c: number, d: number) {
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
    return t >>> 0;
  };
}

/** GRID x GRID values of +1 / -1, a pure function of the seed (at least 16 bytes, base64url). */
export function markField(seed: string): Float32Array {
  const raw = fromB64u(seed);
  if (raw.length < 16) throw new Error('bad_seed');
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const w = (i: number) => (raw.length >= 32 ? dv.getUint32(i * 4) ^ dv.getUint32(16 + i * 4) : dv.getUint32(i * 4));
  const next = sfc32(w(0), w(1), w(2), w(3));
  for (let i = 0; i < 20; i++) next();
  const f = new Float32Array(GRID * GRID);
  for (let i = 0; i < f.length; i++) f[i] = next() >>> 31 ? 1 : -1;
  return f;
}

// ---------------------------------------------------------------------------------------------------------- embedding

/** Typed-array version (used by tests and as a reference). Adds the pattern to rows y0..y0+rows of an RGBA buffer. */
export function embedRows(px: Uint8ClampedArray, W: number, H: number, y0: number, rows: number, field: Float32Array, amp = AMP, amps?: Uint8Array) {
  if (amps) { const f = new Float32Array(field.length); for (let i = 0; i < f.length; i++) f[i] = field[i] * amps[i]; field = f; amp = 1; }
  const xa = new Int32Array(W), xb = new Int32Array(W), xf = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const u = ((x + 0.5) / W) * GRID - 0.5, i0 = Math.floor(u);
    xa[x] = Math.min(GRID - 1, Math.max(0, i0)); xb[x] = Math.min(GRID - 1, Math.max(0, i0 + 1)); xf[x] = u - i0;
  }
  for (let yy = 0; yy < rows; yy++) {
    const v = ((y0 + yy + 0.5) / H) * GRID - 0.5, j0 = Math.floor(v), fy = v - j0;
    const ra = Math.min(GRID - 1, Math.max(0, j0)) * GRID, rb = Math.min(GRID - 1, Math.max(0, j0 + 1)) * GRID;
    for (let x = 0; x < W; x++) {
      const fx = xf[x];
      const top = field[ra + xa[x]] * (1 - fx) + field[ra + xb[x]] * fx, bot = field[rb + xa[x]] * (1 - fx) + field[rb + xb[x]] * fx;
      const d = amp * (top * (1 - fy) + bot * fy), k = (yy * W + x) * 4;
      px[k] += d; px[k + 1] += d; px[k + 2] += d;
    }
  }
}

/**
 * Browser version: no pixel read-back (so it also works where a browser blocks canvas reads), and no memory spike on big
 * photos. The pattern is built as two small meshes (the + part and the - part), scaled up smoothly by the browser, then
 * added ('lighter') and subtracted ('difference') across the whole picture.
 */
export function embedCanvas(ctx: CanvasRenderingContext2D, W: number, H: number, field: Float32Array, amp = AMP, amps?: Uint8Array) {
  const mesh = (sign: number) => {
    const c = document.createElement('canvas'); c.width = GRID; c.height = GRID;
    const g = c.getContext('2d')!; const id = g.createImageData(GRID, GRID);
    for (let i = 0; i < GRID * GRID; i++) { const v = field[i] * sign > 0 ? (amps ? amps[i] : amp) : 0; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    g.putImageData(id, 0, 0); return c;
  };
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(mesh(1), 0, 0, GRID, GRID, 0, 0, W, H);
  ctx.globalCompositeOperation = 'difference'; ctx.drawImage(mesh(-1), 0, 0, GRID, GRID, 0, 0, W, H);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------- strength

/**
 * How strong the mark should be in each cell. A mark is easy to see in a plain sky or wall and invisible in busy texture,
 * so cells are weighted by how busy the picture is there. `luma` is the picture shrunk to (GRID*SUB)^2 samples.
 * Only the embedder needs this: the tracer does not have to know the strengths, it just looks for the pattern's signs.
 */
export function ampsFromLuma(luma: Float32Array, lo = A_MIN, hi = A_MAX): Uint8Array {
  const S = GRID * SUB, mean = new Float32Array(GRID * GRID), within = new Float32Array(GRID * GRID);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    let m = 0, q = 0;
    for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) { const v = luma[(j * SUB + b) * S + i * SUB + a]; m += v; q += v * v; }
    m /= SUB * SUB; mean[j * GRID + i] = m; within[j * GRID + i] = Math.sqrt(Math.max(0, q / (SUB * SUB) - m * m));
  }
  const hp = new Float32Array(GRID * GRID); highpass(mean, hp);
  const out = new Uint8Array(GRID * GRID);
  for (let i = 0; i < out.length; i++) {
    const act = Math.max(within[i], Math.abs(hp[i]));
    out[i] = Math.round(lo + (hi - lo) * Math.min(1, Math.max(0, (act - 1.5) / ACT_FULL))); // ~1.5 levels of activity is sensor noise
  }
  return out;
}

/** Browser: per-cell strengths for the picture already drawn on `src`. */
export function markAmps(src: HTMLCanvasElement): Uint8Array {
  const S = GRID * SUB, c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, src.width, src.height, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S);
  return ampsFromLuma(lumaOf(d.data, S, S));
}

// ---------------------------------------------------------------------------------------------------------- detection

export type Rect = { x0: number; y0: number; x1: number; y1: number };
export type Candidate = { id: string; seed: string };
export type Hit = { id: string; z: number; rect: Rect };
export type Trace = { hits: Hit[]; best: Hit | null; verdict: 'match' | 'possible' | 'none'; effective: Rect };

// Thresholds are in "standard deviations above chance". Calibrated on 20 real photos with no mark at all, each searched
// against 40 other viewers' patterns at three sizes/crops: the best unmarked score was 6.2 (median 5.6). A marked picture
// scores 17-30 typically, and 8-12 after a heavy crop of a busy picture. A "match" must also beat the runner-up clearly.
export const Z_MATCH = 11;
export const Z_POSSIBLE = 8;
export const Z_MARGIN = 3;

export function lumaOf(px: Uint8ClampedArray | Uint8Array, w: number, h: number): Float32Array {
  const y = new Float32Array(w * h);
  for (let i = 0, k = 0; i < y.length; i++, k += 4) y[i] = 0.299 * px[k] + 0.587 * px[k + 1] + 0.114 * px[k + 2];
  return y;
}

class Integral {
  s: Float64Array; w1: number; h1: number;
  constructor(y: Float32Array, w: number, h: number) {
    this.w1 = w + 1; this.h1 = h + 1; this.s = new Float64Array(this.w1 * this.h1);
    for (let j = 0; j < h; j++) { let row = 0; for (let i = 0; i < w; i++) { row += y[j * w + i]; this.s[(j + 1) * this.w1 + i + 1] = this.s[j * this.w1 + i + 1] + row; } }
  }
  /** Integral at fractional coordinates (bilinear between the whole-pixel values). */
  at(x: number, y: number) {
    x = Math.min(this.w1 - 1, Math.max(0, x)); y = Math.min(this.h1 - 1, Math.max(0, y));
    const i = Math.min(this.w1 - 2, Math.floor(x)), j = Math.min(this.h1 - 2, Math.floor(y)), fx = x - i, fy = y - j, s = this.s, w1 = this.w1;
    return (s[j * w1 + i] * (1 - fx) + s[j * w1 + i + 1] * fx) * (1 - fy) + (s[(j + 1) * w1 + i] * (1 - fx) + s[(j + 1) * w1 + i + 1] * fx) * fy;
  }
}

const NODES = (GRID + 1) * (GRID + 1);
/** Mean brightness of each of the GRID x GRID cells of `r`, via the integral image. */
function cellMeans(ii: Integral, r: Rect, out: Float32Array, node: Float64Array) {
  const cw = (r.x1 - r.x0) / GRID, ch = (r.y1 - r.y0) / GRID;
  for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) node[j * (GRID + 1) + i] = ii.at(r.x0 + i * cw, r.y0 + j * ch);
  const area = cw * ch;
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const a = j * (GRID + 1) + i, b = a + GRID + 1;
    out[j * GRID + i] = (node[b + 1] - node[b] - node[a + 1] + node[a]) / area;
  }
}

const at = (g: Float32Array, i: number, j: number) => g[Math.min(GRID - 1, Math.max(0, j)) * GRID + Math.min(GRID - 1, Math.max(0, i))];
/** Cell minus the mean of its 8 neighbours: removes the picture's own smooth content, keeps cell-scale texture. */
function highpass(c: Float32Array, out: Float32Array) {
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const m = (at(c, i - 1, j - 1) + at(c, i, j - 1) + at(c, i + 1, j - 1) + at(c, i - 1, j) + at(c, i + 1, j) + at(c, i - 1, j + 1) + at(c, i, j + 1) + at(c, i + 1, j + 1)) / 8;
    out[j * GRID + i] = c[j * GRID + i] - m;
  }
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) if (i < IGNORE_RING || j < IGNORE_RING || i >= GRID - IGNORE_RING || j >= GRID - IGNORE_RING) out[j * GRID + i] = 0;
}

/** What a seed's pattern looks like after the same cell-averaging and high-pass the leaked picture goes through. */
function template(field: Float32Array): Float32Array {
  const k = [1 / 8, 3 / 4, 1 / 8];
  const sm = new Float32Array(GRID * GRID);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    let s = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) s += k[dj + 1] * k[di + 1] * at(field, i + di, j + dj);
    sm[j * GRID + i] = s;
  }
  const out = new Float32Array(GRID * GRID); highpass(sm, out);
  let n = 0; for (let i = 0; i < out.length; i++) n += out[i] * out[i]; n = Math.sqrt(n) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= n;
  return out;
}

const DIM = (GRID - 2 * IGNORE_RING) ** 2;
const CLIP = 1.5; // a cell more than this many standard deviations from its neighbours (a hard edge) is trimmed before matching

/** Trim flat bands (letter-boxing, plain page background) from the edges: the picture is what is left. */
export function trimFlat(y: Float32Array, w: number, h: number, thr = 2.5): Rect {
  const rowStd = (j: number) => { let m = 0, s = 0; for (let i = 0; i < w; i++) m += y[j * w + i]; m /= w; for (let i = 0; i < w; i++) s += (y[j * w + i] - m) ** 2; return Math.sqrt(s / w); };
  const colStd = (i: number) => { let m = 0, s = 0; for (let j = 0; j < h; j++) m += y[j * w + i]; m /= h; for (let j = 0; j < h; j++) s += (y[j * w + i] - m) ** 2; return Math.sqrt(s / h); };
  let y0 = 0, y1 = h, x0 = 0, x1 = w;
  while (y0 < y1 - 1 && rowStd(y0) < thr) y0++;
  while (y1 > y0 + 1 && rowStd(y1 - 1) < thr) y1--;
  while (x0 < x1 - 1 && colStd(x0) < thr) x0++;
  while (x1 > x0 + 1 && colStd(x1 - 1) < thr) x1--;
  if ((x1 - x0) * (y1 - y0) < 0.25 * w * h) return { x0: 0, y0: 0, x1: w, y1: h };
  return { x0, y0, x1, y1 };
}

/**
 * Like trimFlat, but for bands that are only MOSTLY plain: the page background of a screenshot with the viewer's moving
 * watermark text drifting across it. A row or column counts as band when at least 75% of its pixels are the same as their
 * neighbour. (Plain sky inside a photo can count too, which is why this is only one of several starting guesses.)
 */
export function trimBands(y: Float32Array, w: number, h: number): Rect {
  const flatRow = (j: number) => { let n = 0; for (let i = 0; i + 1 < w; i++) if (Math.abs(y[j * w + i + 1] - y[j * w + i]) < 1) n++; return n >= 0.75 * (w - 1); };
  const flatCol = (i: number) => { let n = 0; for (let j = 0; j + 1 < h; j++) if (Math.abs(y[(j + 1) * w + i] - y[j * w + i]) < 1) n++; return n >= 0.75 * (h - 1); };
  let y0 = 0, y1 = h, x0 = 0, x1 = w;
  while (y0 < y1 - 1 && flatRow(y0)) y0++;
  while (y1 > y0 + 1 && flatRow(y1 - 1)) y1--;
  while (x0 < x1 - 1 && flatCol(x0)) x0++;
  while (x1 > x0 + 1 && flatCol(x1 - 1)) x1--;
  if ((x1 - x0) * (y1 - y0) < 0.25 * w * h) return { x0: 0, y0: 0, x1: w, y1: h };
  return { x0, y0, x1, y1 };
}

/**
 * Look for each candidate's pattern in a picture (RGBA pixels). `rect` optionally says where the picture sits inside the
 * image (default: the flat-trimmed area, and the whole image, are both tried).
 */
export function traceImage(px: Uint8ClampedArray | Uint8Array, w: number, h: number, candidates: Candidate[], rect?: Rect): Trace {
  const y = lumaOf(px, w, h), ii = new Integral(y, w, h);
  const T = candidates.map(c => template(markField(c.seed)));
  const starts: Rect[] = rect ? [rect] : [];
  if (!rect) { // several guesses at where the picture sits; skip any that nearly repeat an earlier one
    const near = (a: Rect, b: Rect) => Math.abs(a.x0 - b.x0) + Math.abs(a.x1 - b.x1) < 0.03 * w && Math.abs(a.y0 - b.y0) + Math.abs(a.y1 - b.y1) < 0.03 * h;
    for (const g of [trimFlat(y, w, h), { x0: 0, y0: 0, x1: w, y1: h }, trimBands(y, w, h)]) if (!starts.some(x => near(x, g))) starts.push(g);
  }
  const cm = new Float32Array(GRID * GRID), hp = new Float32Array(GRID * GRID), node = new Float64Array(NODES);
  const bestPer = candidates.map(() => ({ z: -Infinity, rect: starts[0] }));

  const evalRect = (r: Rect): number => { // returns the best z over candidates and updates per-candidate bests
    if (r.x1 - r.x0 < GRID * 2 || r.y1 - r.y0 < GRID * 2) return -Infinity;
    cellMeans(ii, r, cm, node); highpass(cm, hp);
    let n = 0; for (let i = 0; i < hp.length; i++) n += hp[i] * hp[i];
    if (n < 1e-9) return -Infinity;
    { const lim = CLIP * Math.sqrt(n / DIM); n = 0; for (let i = 0; i < hp.length; i++) { const v = hp[i]; hp[i] = v > lim ? lim : v < -lim ? -lim : v; n += hp[i] * hp[i]; } }
    const inv = Math.sqrt(DIM) / Math.sqrt(n);
    let top = -Infinity;
    for (let k = 0; k < T.length; k++) {
      let d = 0; const t = T[k]; for (let i = 0; i < hp.length; i++) d += hp[i] * t[i];
      const z = d * inv; // cosine x sqrt(cells): standard deviations above chance
      if (z > bestPer[k].z) bestPer[k] = { z, rect: r };
      if (z > top) top = z;
    }
    return top;
  };

  for (const s of starts) {
    const cw = (s.x1 - s.x0) / GRID, ch = (s.y1 - s.y0) / GRID;
    const offs = [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6];
    const coarse: { z: number; r: Rect }[] = [];
    for (const a of offs) for (const b of offs) for (const c of offs) for (const d of offs) {
      const r = { x0: s.x0 + a * cw, y0: s.y0 + b * ch, x1: s.x1 + c * cw, y1: s.y1 + d * ch };
      const z = evalRect(r); if (z > -Infinity) coarse.push({ z, r });
    }
    coarse.sort((p, q) => q.z - p.z);
    for (const seed of coarse.slice(0, 6)) {
      let cur = seed.r, curZ = seed.z;
      for (const step of [0.5, 0.25, 0.12, 0.06, 0.03]) {
        let moved = true, guard = 0;
        while (moved && guard++ < 16) {
          moved = false;
          for (const key of ['x0', 'y0', 'x1', 'y1'] as const) for (const sgn of [-1, 1]) {
            const span = key[0] === 'x' ? cw : ch;
            const r = { ...cur, [key]: cur[key] + sgn * step * span };
            const z = evalRect(r); if (z > curZ) { cur = r; curZ = z; moved = true; }
          }
        }
      }
    }
  }
  const hits = candidates.map((c, k) => ({ id: c.id, z: bestPer[k].z, rect: bestPer[k].rect })).sort((a, b) => b.z - a.z);
  const best = hits[0] ?? null;
  const second = hits[1]?.z ?? -Infinity;
  const verdict = !best ? 'none' : best.z >= Z_MATCH && best.z - second >= Z_MARGIN ? 'match' : best.z >= Z_POSSIBLE ? 'possible' : 'none';
  return { hits, best, verdict, effective: best?.rect ?? starts[0] };
}
