/**
 * 'realistic' fire interior (proof of concept). A looping flame field — rising, domain-warped
 * gradient-noise fbm turned into a temperature map — is baked into FRAMES small frames, colored
 * per fire type through a temperature ramp (soot → fire color → near white) into one atlas per
 * color, and drawn as two crossfaded additive pattern fills through the hex path over a soot wash.
 * Per frame there is no noise math and no allocation; frames bake lazily on first use.
 */
import { FIRE_STYLE_EXTRAS } from './renderer.js';

const W = 64;
const H = 80;
const FRAMES = 32;
const LOOP_SEC = 1.6;
const MAX_COLORS = 20;
const BAKES_PER_FRAME = 3;
/** All frames of one color share an atlas (one texture per color, like the other styles). */
const ATLAS_COLS = 8;
const GUTTER = 3;
const CELL_W = W + GUTTER * 2;
const CELL_H = H + GUTTER * 2;

/** Temperature per frame (0–255), baked on first use. */
const temps = new Array(FRAMES);
/** Quantized color key → ramp + atlas (see buildRamp), insertion order = LRU. */
const colorCache = new Map();
const keyByColor = new Map();
const keyRgb = new Map();
let lastKey = -1;
let lastEntry = null;
let bakeTick = -1;
let bakesLeft = 0;
let imageScratch = null;

function hash(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Gradient noise (≈0–1) on a px × py lattice that wraps, so scrolling a whole period is seamless. */
function makeNoise(px, py, seed) {
  const gx = new Float32Array(px * py);
  const gy = new Float32Array(px * py);
  for (let j = 0; j < py; j++) {
    for (let i = 0; i < px; i++) {
      const a = hash(i, j, seed) * Math.PI * 2;
      gx[j * px + i] = Math.cos(a);
      gy[j * px + i] = Math.sin(a);
    }
  }
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const x0 = ((xi % px) + px) % px;
    const y0 = (((yi % py) + py) % py) * px;
    const x1 = (x0 + 1) % px;
    const y1 = ((y0 / px + 1) % py) * px;
    const a = gx[y0 + x0] * fx + gy[y0 + x0] * fy;
    const b = gx[y0 + x1] * (fx - 1) + gy[y0 + x1] * fy;
    const c = gx[y1 + x0] * fx + gy[y1 + x0] * (fy - 1);
    const d = gx[y1 + x1] * (fx - 1) + gy[y1 + x1] * (fy - 1);
    const top = a + (b - a) * ux;
    return 0.5 + (top + (c + (d - c) * ux - top) * uy) * 0.95;
  };
}

let octaves = null;

/**
 * Each octave scrolls up a whole number of periods per loop (finer octaves faster), so frame
 * FRAMES-1 flows into frame 0. v runs 0 (hex bottom) → 1 (top).
 */
function bakeTemp(f) {
  const tau = f / FRAMES;
  const out = new Uint8Array(W * H);
  if (!octaves) {
    octaves = [makeNoise(3, 3, 7), makeNoise(5, 2, 1), makeNoise(10, 4, 2), makeNoise(20, 8, 3)];
  }
  const [warpN, n1, n2, n3] = octaves;
  for (let py = 0; py < H; py++) {
    const v = 1 - (py + 0.5) / H;
    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      const warp = warpN(u * 3, (v - tau * 2) * 3) - 0.5;
      const uu = u + warp * 0.3 * (0.2 + v);
      let n =
        n1(uu * 5, (v - tau * 2) * 2) * 0.52 +
        n2(uu * 10, (v - tau * 3) * 4) * 0.3 +
        n3(uu * 20, (v - tau * 5) * 8) * 0.18;
      n = Math.min(1, Math.max(0, (n - 0.5) * 2.2 + 0.5));
      const edge = Math.min(u, 1 - u);
      const edgeK = edge < 0.12 ? 0.6 + 0.4 * (edge / 0.12) : 1;
      const t = (1.75 * (1 - v) * (0.1 + n) - 0.3 * v - 0.12) * edgeK;
      out[py * W + px] = t <= 0 ? 0 : t >= 1 ? 255 : (t * 255) | 0;
    }
  }
  return out;
}

/**
 * 256-entry RGBA ramp for one fire color. Dark colors (blackfyre) ramp from a brightened copy
 * of their hue and get a heavier soot wash, so they read as dark fire rather than no fire.
 */
function buildRamp(rgb) {
  const mx = Math.max(rgb.r, rgb.g, rgb.b, 1);
  const dark = mx < 140;
  const k = dark ? 235 / mx : 1;
  const r = Math.min(255, rgb.r * k);
  const g = Math.min(255, rgb.g * k);
  const b = Math.min(255, rgb.b * k);
  const stops = dark
    ? [
        [0.1, 0.4, 0, 0],
        [0.32, 0.7, 0.5, 0],
        [0.55, 1, 0.85, 0.15],
        [0.8, 1, 0.95, 0.5],
        [1, 1, 1, 0.85],
      ]
    : [
        [0.1, 0.45, 0, 0],
        [0.3, 0.75, 0.45, 0],
        [0.55, 1, 0.8, 0],
        [0.78, 1, 0.95, 0.5],
        [1, 1, 1, 0.92],
      ];
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s = 0;
    while (s < stops.length - 1 && t > stops[s + 1][0]) s++;
    let shade;
    let alpha;
    let white;
    if (t <= stops[0][0]) {
      shade = stops[0][1];
      alpha = 0;
      white = 0;
    } else {
      const A = stops[s];
      const B = stops[Math.min(s + 1, stops.length - 1)];
      const span = B[0] - A[0] || 1;
      const w = Math.min(1, (t - A[0]) / span);
      shade = A[1] + (B[1] - A[1]) * w;
      alpha = A[2] + (B[2] - A[2]) * w;
      white = A[3] + (B[3] - A[3]) * w;
    }
    lut[i * 4] = r * shade + (255 - r * shade) * white;
    lut[i * 4 + 1] = g * shade + (255 - g * shade) * white;
    lut[i * 4 + 2] = b * shade + (255 - b * shade) * white;
    lut[i * 4 + 3] = alpha * 255;
  }
  const atlas = document.createElement('canvas');
  atlas.width = ATLAS_COLS * CELL_W;
  atlas.height = Math.ceil(FRAMES / ATLAS_COLS) * CELL_H;
  return {
    lut,
    sootAlpha: dark ? 0.55 : 0.42,
    atlas,
    g: atlas.getContext('2d'),
    filled: new Uint8Array(FRAMES),
    filledCount: 0,
    pattern: null,
    glow: null,
  };
}

/** Color string → ramp key. Dark colors (blackfyre's cycle) snap coarser so they share ramps. */
function colorKey(r, color) {
  let key = keyByColor.get(color);
  if (key !== undefined) return key;
  const rgb = r._parseColorToRgb(color);
  if (!rgb) return -1;
  const sh = Math.max(rgb.r, rgb.g, rgb.b) < 140 ? 5 : 4;
  key = (sh << 12) | ((rgb.r >> sh) << 8) | ((rgb.g >> sh) << 4) | (rgb.b >> sh);
  if (keyByColor.size >= 256) keyByColor.clear();
  keyByColor.set(color, key);
  keyRgb.set(key, rgb);
  return key;
}

function colorEntry(r, color) {
  const key = colorKey(r, color);
  if (key < 0) return null;
  if (key === lastKey) return lastEntry;
  let entry = colorCache.get(key);
  if (entry) {
    colorCache.delete(key);
  } else {
    entry = buildRamp(keyRgb.get(key));
    if (colorCache.size >= MAX_COLORS) colorCache.delete(colorCache.keys().next().value);
  }
  colorCache.set(key, entry);
  lastKey = key;
  lastEntry = entry;
  return entry;
}

/**
 * Fill atlas cell f for this color. Frames bake lazily, at most BAKES_PER_FRAME per rendered
 * frame; past the budget the nearest baked frame stands in. Returns the frame index to draw.
 */
function ensureFrame(r, entry, f) {
  if (entry.filled[f]) return f;
  const tick = r.flashAnimationTime;
  if (tick !== bakeTick) {
    bakeTick = tick;
    bakesLeft = BAKES_PER_FRAME;
  }
  if (bakesLeft <= 0 && entry.filledCount > 0) {
    for (let k = 1; k < FRAMES; k++) {
      const g = (f + FRAMES - k) % FRAMES;
      if (entry.filled[g]) return g;
    }
  }
  bakesLeft--;
  const temp = temps[f] || (temps[f] = bakeTemp(f));
  if (!imageScratch) imageScratch = entry.g.createImageData(W, H);
  const px = imageScratch.data;
  const lut = entry.lut;
  for (let i = 0; i < W * H; i++) {
    const o = temp[i] * 4;
    const p = i * 4;
    px[p] = lut[o];
    px[p + 1] = lut[o + 1];
    px[p + 2] = lut[o + 2];
    px[p + 3] = lut[o + 3];
  }
  entry.g.putImageData(imageScratch, (f % ATLAS_COLS) * CELL_W + GUTTER, Math.floor(f / ATLAS_COLS) * CELL_H + GUTTER);
  entry.filled[f] = 1;
  entry.filledCount++;
  entry.pattern = null;
  return f;
}

function atlasPattern(r, entry) {
  return entry.pattern || (entry.pattern = r.ctx.createPattern(entry.atlas, 'no-repeat'));
}

function fillRealistic(r, x, y, radius, animationKey, color, opacity, hotCoreAlphaMult) {
  const entry = colorEntry(r, color);
  if (!entry) return;
  const ctx = r.ctx;
  const look = r._fireLook;
  const speed = look ? look.speed : 1;
  const lick = look ? look.lick : 1;
  const phase = r._firePhaseFromKey(animationKey);
  const m = r._fireStyleMatrixScratch();
  const prevOp = ctx.globalCompositeOperation;
  const prevAlpha = ctx.globalAlpha;
  const op = Math.max(0.35, Math.min(1, opacity));
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;

  // Flat soot wash: a third textured fill per hex measurably cuts frame throughput.
  ctx.globalAlpha = entry.sootAlpha * op;
  ctx.fillStyle = 'rgb(10, 3, 0)';
  ctx.fill();
  m.b = 0;
  m.c = 0;

  const pos = ((((r.flashAnimationTime || 0) * speed) / LOOP_SEC) * FRAMES + phase * 5.37) % FRAMES;
  const p = pos < 0 ? pos + FRAMES : pos;
  const f0 = ensureFrame(r, entry, Math.floor(p) % FRAMES);
  const f1 = ensureFrame(r, entry, (Math.floor(p) + 1) % FRAMES);
  const blend = p - Math.floor(p);
  const flip = Math.floor(Math.abs(phase) * 13) & 1 ? -1 : 1;
  const fw = radius * 1.95;
  const fh = radius * 2.1 * (0.88 + 0.12 * lick);
  const x0 = x - (flip * fw) / 2;
  const y0 = y + radius * 1.04 - fh;
  const pattern = atlasPattern(r, entry);
  const mult = Number.isFinite(hotCoreAlphaMult) ? Math.max(0.55, Math.min(1.2, hotCoreAlphaMult)) : 1;
  const a = Math.min(1, op * 1.3 * mult);
  m.a = (flip * fw) / W;
  m.d = fh / H;
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 2; k++) {
    const f = k ? f1 : f0;
    m.e = x0 - m.a * ((f % ATLAS_COLS) * CELL_W + GUTTER);
    m.f = y0 - m.d * (Math.floor(f / ATLAS_COLS) * CELL_H + GUTTER);
    pattern.setTransform(m);
    ctx.globalAlpha = a * (k ? blend : 1 - blend);
    ctx.fillStyle = pattern;
    ctx.fill();
  }
  ctx.globalCompositeOperation = prevOp;
  ctx.globalAlpha = prevAlpha;
  ctx.imageSmoothingEnabled = prevSmooth;
}

/** Soft radial light in the fire's mid-flame color, baked once per ramp. */
function glowSprite(entry) {
  if (entry.glow) return entry.glow;
  const S = 64;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const g = canvas.getContext('2d');
  const o = 150 * 4;
  const rgb = `${entry.lut[o]}, ${entry.lut[o + 1]}, ${entry.lut[o + 2]}`;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, `rgba(${rgb}, 1)`);
  grad.addColorStop(0.45, `rgba(${rgb}, 0.8)`);
  grad.addColorStop(0.75, `rgba(${rgb}, 0.32)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  entry.glow = canvas;
  return canvas;
}

/**
 * Light spilling from a fire onto the ground around it. The renderer calls this for each
 * burning hex / vortex before the fire fills, inside one 'lighter' pass.
 * @param {number} strength - 0–1 (fill level × how exposed the hex is)
 */
function groundGlow(r, x, y, radius, color, strength, phase) {
  const entry = colorEntry(r, color);
  if (!entry) return;
  const t = r.flashAnimationTime || 0;
  const flicker = 0.8 + 0.13 * Math.sin(t * 6.3 + phase) + 0.07 * Math.sin(t * 14.7 + phase * 1.7);
  const a = 0.75 * strength * flicker;
  if (a < 0.01) return;
  const d = radius * 3.5;
  r.ctx.globalAlpha = Math.min(1, a);
  r.ctx.drawImage(glowSprite(entry), x - d / 2, y - d / 2, d, d);
}

fillRealistic.groundGlow = groundGlow;
fillRealistic.vortexFills = true;
FIRE_STYLE_EXTRAS.realistic = fillRealistic;
