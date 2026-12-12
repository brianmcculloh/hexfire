/**
 * Ash's Fireball — a summoning circle on each targeted cluster.
 *
 * Timeline (game seconds, so it pauses and fast-forwards with the ignitions):
 *   0.00  a point of light opens the circle and a shockwave rolls out
 *   0.12  pens draw the rune band, the petal chain, then the seal, ring by ring
 *   1.00  the circle charges: rings spin up, flicker, motes spiral into the core
 *   1.50  impact — the centre ignites under an ember flare (rings 1–2 land after)
 *   1.95+ the circle unwinds inside-out, shedding embers, and is gone by LIFE
 *
 * The dread wash is painted under the fires; the circle itself sits over them so
 * it stays legible through the ignition. Each ring is pre-rendered once into a
 * sprite, so a frame is a handful of rotated drawImage calls per circle.
 */

import { CONFIG } from '../config.js';
import { axialToPixel } from './hexMath.js';

const TAU = Math.PI * 2;

/** How long the circle draws before the center hex ignites. Boss ignitions add this to the ring stagger. */
export const ASH_FIREBALL_SIGIL_LEAD_MS = 1500;

const IMPACT = ASH_FIREBALL_SIGIL_LEAD_MS / 1000;
const CHARGE_AT = 1.0;
const LIFE = IMPACT + 2.65;

/** Sized so the rune band sits on the outer edge of the 19-hex cluster it strikes. */
const SIGIL_SCALE = 0.76;
const STEP = CONFIG.HEX_RADIUS * Math.sqrt(3) * SIGIL_SCALE;
const OUTER_R = 3.17;
const LINE = 1.25;

/** [width multiplier, color] — soft halo, dark keyline for contrast over flames, violet body, hot core. */
const PASSES = [
  [8, 'rgba(170, 48, 255, 0.10)'],
  [4.4, 'rgba(190, 70, 255, 0.24)'],
  [3, 'rgba(14, 0, 26, 0.8)'],
  [2, 'rgba(204, 118, 255, 0.96)'],
  [0.9, 'rgba(255, 238, 255, 1)'],
];
const PETAL_TINT = 'rgba(150, 40, 235, 0.085)';
const MARK_FILL = 'rgba(232, 180, 255, 0.95)';
const EYE_FILL = 'rgba(40, 0, 60, 0.85)';

/**
 * Rings, outermost first. Spin alternates direction. `reveal` is when the pen draws it,
 * `exit` when it unwinds — inner rings leave first.
 */
const LAYERS = [
  { r: OUTER_R + 0.08, spin: 0.11, reveal: [0.12, 0.74], dir: 1, a0: -Math.PI / 2, pens: [3.02, 2.64], exit: [IMPACT + 1.05, LIFE], draw: drawOuter },
  { r: 2.7, spin: -0.2, reveal: [0.3, 0.92], dir: -1, a0: Math.PI / 2, pens: [1.98], exit: [IMPACT + 0.85, LIFE - 0.25], draw: drawChain },
  { r: 1.32, spin: 0.36, reveal: [0.52, 1.02], dir: 1, a0: -Math.PI / 2, pens: [1.26], exit: [IMPACT + 0.65, LIFE - 0.55], draw: drawSeal },
  { r: 0.6, spin: 0, reveal: [0.78, 1.1], dir: 0, a0: 0, pens: [], exit: [IMPACT + 0.45, LIFE - 0.85], draw: drawCore },
];

const RUNE_COUNT = 30;
const CHAIN_COUNT = 24;
const CONVERGE_MOTES = 18;
const EXIT_MOTES = 22;

const sigils = [];
let sprites = null;
let spriteRes = 0;
let glowViolet = null;
let glowEmber = null;
let washSprite = null;
let glyphs = null;
let motion = 1;
let motionAt = 0;

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (t) => t * t * (3 - 2 * t);
const easeOutBack = (t) => {
  const c = 1.7;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

function motionOf() {
  const now = performance.now();
  if (now - motionAt > 1000) {
    motionAt = now;
    try {
      motion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    } catch {
      motion = 1;
    }
  }
  return motion;
}

/* ---------------------------------------------------------------- glyphs */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Angular script: a stem plus one or two marks, unit box [-0.5, 0.5] × [-1, 1]. */
export function makeGlyphs(count, seed = 0xa5e1) {
  const rand = mulberry32(seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    const ops = [];
    const sx = [-0.5, 0, 0.5][Math.floor(rand() * 3)];
    const tall = rand() < 0.7;
    ops.push(['p', [[sx, tall ? -1 : -0.35], [sx, 1]]]);
    const extras = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < extras; k++) {
      const side = sx > 0 ? -1 : sx < 0 ? 1 : rand() < 0.5 ? -1 : 1;
      switch (Math.floor(rand() * 6)) {
        case 0:
          ops.push(['p', [[sx, -0.9], [sx + side, -0.1 + rand() * 0.5]]]);
          break;
        case 1: {
          const y = -0.6 + rand() * 1.2;
          ops.push(['p', [[-0.5, y], [0.5, y]]]);
          break;
        }
        case 2: {
          const up = rand() < 0.5;
          ops.push(['a', sx + side * 0.25, up ? -0.45 : 0.45, 0.42, up ? Math.PI : 0, up ? TAU : Math.PI]);
          break;
        }
        case 3: {
          const y0 = -0.75 + rand() * 0.6;
          const d = rand() < 0.5 ? 1 : -1;
          ops.push(['p', [[-0.5, y0], [0, y0 + 0.45 * d], [0.5, y0]]]);
          break;
        }
        case 4:
          ops.push(['c', sx + side * 0.32, -0.55 + rand() * 1.1, 0.15]);
          break;
        default:
          ops.push(['p', [[sx, -1], [sx + 0.5 * side, -0.62], [sx + 0.5 * side, -0.1]]]);
          break;
      }
    }
    out.push(ops);
  }
  return out;
}

export function traceGlyph(g, ops, w, h) {
  for (const op of ops) {
    if (op[0] === 'p') {
      const pts = op[1];
      g.moveTo(pts[0][0] * w * 2, pts[0][1] * h);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * w * 2, pts[i][1] * h);
    } else if (op[0] === 'a') {
      const [, cx, cy, r, a0, a1] = op;
      g.moveTo(cx * w * 2 + Math.cos(a0) * r * w * 2, cy * h + Math.sin(a0) * r * w * 2);
      g.arc(cx * w * 2, cy * h, r * w * 2, a0, a1);
    } else {
      const [, cx, cy, r] = op;
      g.moveTo(cx * w * 2 + r * w * 2, cy * h);
      g.arc(cx * w * 2, cy * h, r * w * 2, 0, TAU);
    }
  }
}

/* ---------------------------------------------------------------- ring art */

function circle(g, r) {
  g.moveTo(r, 0);
  g.arc(0, 0, r, 0, TAU);
}

function drawOuter({ S, stroke, fill }) {
  stroke((g) => circle(g, 3.02 * S), 1.3);
  stroke((g) => circle(g, 2.64 * S), 1);
  stroke((g) => circle(g, OUTER_R * S), 0.5);

  const marks = (g) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = ca * OUTER_R * S;
      const y = sa * OUTER_R * S;
      const d = (i % 3 === 0 ? 0.1 : 0.065) * S;
      g.moveTo(x + ca * d * 1.7, y + sa * d * 1.7);
      g.lineTo(x - sa * d, y + ca * d);
      g.lineTo(x - ca * d * 1.7, y - sa * d * 1.7);
      g.lineTo(x + sa * d, y - ca * d);
      g.closePath();
    }
  };
  fill(marks, MARK_FILL);
  stroke(marks, 0.6);

  const gr = 2.83 * S;
  stroke((g) => {
    for (let i = 0; i < RUNE_COUNT; i++) {
      const a = (i / RUNE_COUNT) * TAU;
      g.save();
      g.translate(Math.cos(a) * gr, Math.sin(a) * gr);
      g.rotate(a + Math.PI / 2);
      traceGlyph(g, glyphs[i], 0.1 * S, 0.145 * S);
      g.restore();
    }
  }, 1);
  stroke((g) => {
    for (let i = 0; i < RUNE_COUNT; i++) {
      const a = ((i + 0.5) / RUNE_COUNT) * TAU;
      const x = Math.cos(a) * gr;
      const y = Math.sin(a) * gr;
      g.moveTo(x + 0.022 * S, y);
      g.arc(x, y, 0.022 * S, 0, TAU);
    }
  }, 0.6);
}

function drawChain({ S, stroke, fill }) {
  const ring = 1.98 * S;
  const pr = 0.66 * S;
  const petals = (g) => {
    for (let i = 0; i < CHAIN_COUNT; i++) {
      const a = (i / CHAIN_COUNT) * TAU;
      const x = Math.cos(a) * ring;
      const y = Math.sin(a) * ring;
      g.moveTo(x + pr, y);
      g.arc(x, y, pr, 0, TAU);
    }
  };
  for (let i = 0; i < CHAIN_COUNT; i++) {
    const a = (i / CHAIN_COUNT) * TAU;
    fill((g) => circle2(g, Math.cos(a) * ring, Math.sin(a) * ring, pr), PETAL_TINT);
  }
  stroke(petals, 0.9);
  stroke((g) => circle(g, 1.32 * S), 0.7);
  stroke((g) => {
    for (let i = 0; i < CHAIN_COUNT; i++) {
      const a = ((i + 0.5) / CHAIN_COUNT) * TAU;
      const x = Math.cos(a) * ring;
      const y = Math.sin(a) * ring;
      g.moveTo(x + 0.03 * S, y);
      g.arc(x, y, 0.03 * S, 0, TAU);
    }
  }, 0.7);
}

function circle2(g, x, y, r) {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, TAU);
}

function drawSeal({ S, stroke }) {
  stroke((g) => circle(g, 1.26 * S), 1.05);
  stroke((g) => {
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      const inner = (i % 4 === 0 ? 1.04 : 1.14) * S;
      g.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      g.lineTo(Math.cos(a) * 1.26 * S, Math.sin(a) * 1.26 * S);
    }
  }, 0.6);
  // Star points line up with the six neighbor hexes before it starts turning.
  stroke((g) => {
    const r = 1.04 * S;
    for (let t = 0; t < 2; t++) {
      for (let i = 0; i < 3; i++) {
        const a = t * (Math.PI / 3) + i * (TAU / 3);
        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
    }
  }, 1.1);
  stroke((g) => {
    const r = (1.04 * S) / Math.sqrt(3);
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + (i / 6) * TAU;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  }, 0.8);
}

/** An upright slit eye — it never turns, it only stares. */
function drawCore({ S, stroke, fill }) {
  stroke((g) => circle(g, 0.5 * S), 1.1);
  const w = 0.4 * S;
  const lid = (g) => {
    g.moveTo(-w, 0);
    g.quadraticCurveTo(0, -0.34 * S, w, 0);
    g.quadraticCurveTo(0, 0.34 * S, -w, 0);
    g.closePath();
  };
  fill(lid, EYE_FILL);
  stroke(lid, 1);
  const slit = (g) => {
    g.moveTo(0, -0.15 * S);
    g.quadraticCurveTo(0.055 * S, 0, 0, 0.15 * S);
    g.quadraticCurveTo(-0.055 * S, 0, 0, -0.15 * S);
    g.closePath();
  };
  fill(slit, MARK_FILL);
  stroke(slit, 0.7);
  stroke((g) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      circle2(g, Math.cos(a) * 0.5 * S, Math.sin(a) * 0.5 * S, 0.035 * S);
    }
  }, 0.8);
}

/* ---------------------------------------------------------------- sprites */

function buildLayerSprite(layer, res) {
  const S = STEP * res;
  const pad = 0.2 * S;
  const size = Math.ceil((layer.r * S + pad) * 2);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  g.translate(size / 2, size / 2);
  g.lineCap = 'round';
  g.lineJoin = 'round';

  const strokes = [];
  const fills = [];
  layer.draw({
    S,
    stroke: (fn, w = 1) => strokes.push([fn, w]),
    fill: (fn, color) => fills.push([fn, color]),
  });
  for (const [fn, color] of fills) {
    g.beginPath();
    fn(g);
    g.fillStyle = color;
    g.fill();
  }
  for (const [mult, color] of PASSES) {
    g.strokeStyle = color;
    for (const [fn, w] of strokes) {
      g.lineWidth = w * mult * LINE * res;
      g.beginPath();
      fn(g);
      g.stroke();
    }
  }
  return { canvas, half: size / 2 / res };
}

function radialSprite(stops, size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const mid = size / 2;
  const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return canvas;
}

function targetRes() {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(2.5, Math.max(1.25, Math.round(dpr * 1.25 * 4) / 4));
}

function ensureArt() {
  const res = targetRes();
  if (sprites && spriteRes === res) return;
  if (!glyphs) glyphs = makeGlyphs(RUNE_COUNT);
  sprites = LAYERS.map((layer) => buildLayerSprite(layer, res));
  spriteRes = res;
  if (!glowViolet) {
    glowViolet = radialSprite([
      [0, 'rgba(255, 245, 255, 1)'],
      [0.18, 'rgba(236, 160, 255, 0.85)'],
      [0.45, 'rgba(160, 40, 255, 0.32)'],
      [1, 'rgba(90, 0, 160, 0)'],
    ]);
    glowEmber = radialSprite([
      [0, 'rgba(255, 252, 236, 1)'],
      [0.2, 'rgba(255, 196, 92, 0.9)'],
      [0.5, 'rgba(255, 92, 24, 0.38)'],
      [1, 'rgba(160, 20, 0, 0)'],
    ]);
    washSprite = radialSprite([
      [0, 'rgba(46, 0, 78, 0.7)'],
      [0.5, 'rgba(22, 0, 40, 0.66)'],
      [0.82, 'rgba(10, 0, 20, 0.34)'],
      [1, 'rgba(6, 0, 12, 0)'],
    ], 256);
  }
}

/** Build the ring sprites ahead of the first cast so the cast frame doesn't pay for it. */
export function warmAshFireballSigil() {
  if (typeof document === 'undefined' || (sprites && spriteRes === targetRes())) return;
  const run = () => ensureArt();
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 0);
}

/* ---------------------------------------------------------------- lifecycle */

/**
 * @param {number} q
 * @param {number} r
 */
export function spawnAshFireballSigil(q, r) {
  ensureArt();
  sigils.push({ q, r, age: 0, spinClock: 0, phase: Math.random() * TAU });
}

export function clearAshFireballSigils() {
  sigils.length = 0;
}

export function ashFireballSigilsActive() {
  return sigils.length > 0;
}

function chargeOf(t) {
  return t < CHARGE_AT || t >= IMPACT ? 0 : smooth((t - CHARGE_AT) / (IMPACT - CHARGE_AT));
}

function spinSpeed(t) {
  if (t < CHARGE_AT) return 1;
  if (t < IMPACT) return 1 + 1.8 * chargeOf(t);
  return 0.5 + 2.3 * Math.exp(-(t - IMPACT) * 2.2);
}

/** Advance on game time, alongside the boss's pending ignitions. */
export function tickAshFireballSigils(deltaTime) {
  if (!sigils.length || !(deltaTime > 0)) return;
  const move = motionOf();
  for (let i = sigils.length - 1; i >= 0; i--) {
    const s = sigils[i];
    s.age += deltaTime;
    if (s.age >= LIFE) {
      sigils.splice(i, 1);
      continue;
    }
    if (move) s.spinClock += deltaTime * spinSpeed(s.age);
  }
}

/* ---------------------------------------------------------------- paint */

function forEachVisible(renderer, fn) {
  const reach = STEP * OUTER_R * 1.35;
  for (const s of sigils) {
    const world = axialToPixel(s.q, s.r);
    const sx = world.x + renderer.offsetX;
    const sy = world.y + renderer.offsetY;
    if (!renderer.isHexInViewport(sx, sy, reach)) continue;
    fn(s, sx, sy);
  }
}

/** Under the fires: the ground darkens beneath the circle. */
export function paintAshFireballSigilGround(renderer) {
  if (!sigils.length || !washSprite) return;
  const ctx = renderer.ctx;
  ctx.save();
  forEachVisible(renderer, (s, sx, sy) => {
    const t = s.age;
    const out = 1 - smooth(clamp01((t - (IMPACT + 1.2)) / (LIFE - IMPACT - 1.2)));
    const a = easeOutCubic(clamp01(t / 0.4)) * out;
    if (a <= 0.01) return;
    const d = STEP * 7.2;
    ctx.globalAlpha = a;
    ctx.drawImage(washSprite, sx - d / 2, sy - d / 2, d, d);
  });
  ctx.restore();
}

function glow(ctx, sprite, x, y, size, alpha) {
  if (alpha <= 0.004 || size <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
}

function ringStroke(ctx, x, y, r, alpha, width) {
  if (alpha <= 0.004 || r <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.globalAlpha = alpha * 0.35;
  ctx.strokeStyle = 'rgb(180, 60, 255)';
  ctx.lineWidth = width * 4;
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = 'rgb(255, 236, 255)';
  ctx.lineWidth = width;
  ctx.stroke();
}

/** Over the fires: the circle, its pens, the charge, the flare and the embers. */
export function paintAshFireballSigils(renderer) {
  if (!sigils.length || !sprites) return;
  const ctx = renderer.ctx;
  const move = motionOf();
  ctx.save();
  ctx.lineCap = 'round';
  forEachVisible(renderer, (s, sx, sy) => paintOne(ctx, s, sx, sy, move));
  ctx.restore();
}

function paintOne(ctx, s, sx, sy, move) {
  const t = s.age;
  const charge = chargeOf(t);
  const sinceImpact = t - IMPACT;
  const flash = sinceImpact >= 0 ? (1 - clamp01(sinceImpact / 0.45)) ** 2 : 0;
  const pulse = sinceImpact >= 0 ? 0.05 * Math.exp(-sinceImpact * 6) : 0;
  const flicker = 0.5 + 0.5 * Math.sin(t * (16 + 34 * charge) + s.phase);
  const boost = charge * (0.2 + 0.32 * flicker) + flash * 0.9 + (sinceImpact > 0 ? 0.07 : 0);

  const states = [];
  for (let i = 0; i < LAYERS.length; i++) {
    const L = LAYERS[i];
    const p = clamp01((t - L.reveal[0]) / (L.reveal[1] - L.reveal[0]));
    if (p <= 0) {
      states.push(null);
      continue;
    }
    const e = clamp01((t - L.exit[0]) / (L.exit[1] - L.exit[0]));
    const fade = 1 - smooth(e);
    if (fade <= 0.004) {
      states.push(null);
      continue;
    }
    let scale = 1 - 0.03 * charge + pulse + 0.08 * easeOutCubic(e);
    let alpha = fade;
    let span = TAU;
    if (L.dir === 0 || !move) {
      alpha *= clamp01(p * 2.5);
      if (L.dir === 0 && move) scale *= 0.6 + 0.4 * easeOutBack(p);
    } else {
      span = TAU * easeInOutCubic(p);
    }
    const angle = L.spin === 0 ? 0 : (i % 2 ? -1 : 1) * s.phase + L.spin * s.spinClock;
    states.push({ L, sprite: sprites[i], p, alpha, scale, angle, span });
  }

  ctx.globalCompositeOperation = 'source-over';
  for (const st of states) if (st) drawLayer(ctx, st, sx, sy, st.alpha);

  ctx.globalCompositeOperation = 'lighter';
  if (boost > 0.01) {
    for (const st of states) if (st) drawLayer(ctx, st, sx, sy, st.alpha * boost);
  }

  if (move) {
    // Pens: a hot head and a fading tail riding each ring as it is drawn.
    for (const st of states) {
      if (!st || st.L.dir === 0 || st.p >= 1) continue;
      const head = st.L.a0 + st.L.dir * st.span + st.angle;
      const fadeHead = 1 - smooth(clamp01((st.p - 0.88) / 0.12));
      for (const pr of st.L.pens) {
        const rr = pr * STEP * st.scale;
        const hx = sx + Math.cos(head) * rr;
        const hy = sy + Math.sin(head) * rr;
        ctx.beginPath();
        const tail = 0.55;
        ctx.arc(sx, sy, rr, head - st.L.dir * tail, head, st.L.dir < 0);
        ctx.globalAlpha = 0.5 * fadeHead;
        ctx.strokeStyle = 'rgb(236, 170, 255)';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        glow(ctx, glowViolet, hx, hy, STEP * 0.62, fadeHead);
        glow(ctx, glowViolet, hx, hy, STEP * 0.2, fadeHead);
      }
    }

    // Summoning: a point of light and a shockwave that marks the circle's reach.
    if (t < 0.7) {
      const open = clamp01(t / 0.35);
      glow(ctx, glowViolet, sx, sy, STEP * (0.25 + 1.3 * easeOutCubic(open)), 1 - 0.55 * open);
      const w = clamp01((t - 0.04) / 0.58);
      if (w > 0 && w < 1) ringStroke(ctx, sx, sy, STEP * OUTER_R * easeOutCubic(w), (1 - w) * 0.9, 2);
    }

    // Charge: motes spiral in from the petal chain and feed the eye.
    if (charge > 0) {
      for (let i = 0; i < CONVERGE_MOTES; i++) {
        const t0 = CHARGE_AT - 0.05 + (i % 6) * 0.05;
        const p = clamp01((t - t0) / 0.5);
        if (p <= 0 || p >= 1) continue;
        const a = s.phase + (i / CONVERGE_MOTES) * TAU + p * 1.7;
        const rr = STEP * 2.2 * (1 - p * p);
        glow(ctx, glowViolet, sx + Math.cos(a) * rr, sy + Math.sin(a) * rr, STEP * (0.26 - 0.1 * p), Math.sin(Math.PI * p));
      }
      glow(ctx, glowViolet, sx, sy, STEP * (0.9 + 0.7 * charge), charge * (0.45 + 0.35 * flicker));
    }

    // Exit: embers lift off the rune band as the circle unwinds.
    if (t > IMPACT + 0.4) {
      for (let i = 0; i < EXIT_MOTES; i++) {
        const t0 = IMPACT + 0.45 + i * 0.075;
        const p = clamp01((t - t0) / 1.35);
        if (p <= 0 || p >= 1) continue;
        const a = s.phase * 0.7 + (i / EXIT_MOTES) * TAU * 1.618;
        const rr = STEP * (2.0 + 0.9 * ((i * 7) % 5) / 4);
        const x = sx + Math.cos(a) * rr + Math.sin(p * 5 + i) * STEP * 0.08;
        const y = sy + Math.sin(a) * rr - p * STEP * 1.15;
        glow(ctx, i % 3 ? glowViolet : glowEmber, x, y, STEP * 0.2 * (1 - 0.5 * p), Math.sin(Math.PI * p) * 0.85);
      }
    }
  }

  // Impact: the fireball's ember flare inside the circle and a violet shock ring.
  if (sinceImpact >= 0 && sinceImpact < 0.8) {
    const f = clamp01(sinceImpact / 0.6);
    glow(ctx, glowEmber, sx, sy, STEP * (1.6 + 2.2 * easeOutCubic(f)), (1 - f) ** 1.5);
    const w = clamp01(sinceImpact / 0.75);
    if (move && w < 1) ringStroke(ctx, sx, sy, STEP * (1.1 + 2.6 * easeOutCubic(w)), (1 - w) * 0.85, 3 * (1 - w) + 0.6);
  }

  ctx.globalCompositeOperation = 'source-over';
}

function drawLayer(ctx, st, sx, sy, alpha) {
  if (alpha <= 0.004) return;
  const { sprite, L, span } = st;
  const half = sprite.half;
  ctx.save();
  ctx.translate(sx, sy);
  if (st.angle) ctx.rotate(st.angle);
  if (st.scale !== 1) ctx.scale(st.scale, st.scale);
  if (span < TAU - 1e-3) {
    if (span <= 1e-3) {
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, half * 1.05, L.a0, L.a0 + L.dir * span, L.dir < 0);
    ctx.closePath();
    ctx.clip();
  }
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(sprite.canvas, -half, -half, half * 2, half * 2);
  ctx.restore();
}
