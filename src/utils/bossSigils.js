/**
 * Boss targeting sigils — the same summoning-circle language as Ash's Fireball,
 * one design per ability:
 *
 *   holy      Blasphemous Fire — crimson and gold over the grove, beams trace the cross
 *   curse     Cursefire        — witch-green hex that locks onto the doomed tower
 *   provoked  Provoked Burn    — amber alarm ring, a slash along each strike line
 *   mark      Mark of Flame    — a huge blood brand; fire fronts run the X in to the grove
 *   meteor    Meteor Strike    — azure astrolabe sized to its cluster, a meteor falls in
 *   purify    Purify           — a map-wide inverted pentagram, drawn under the action
 *   doom      Doomfire         — a molten seal clamped round each strongest-fire cluster
 *   breath    Fire Breathe     — dragonfire on the first and last hex of the blanket
 *   summon    Summon           — King of Flame's spectral summoning circle and rift
 *
 * Every sigil runs on game time (pauses and fast-forwards with the ignitions it
 * telegraphs). Rings are pre-rendered once per style and size, so a frame is a
 * handful of rotated drawImage calls plus a few glows and strokes.
 *
 * Timeline per sigil, in seconds of its own age:
 *   0 → reveal   pens draw the rings outer to inner
 *   → impact     rings spin up and flicker, motes spiral into the core
 *   impact(s)    flare and shock ring (several impacts pulse in turn)
 *   → life       rings unwind inside-out and are gone
 */

import { CONFIG } from '../config.js';
import { axialToPixel } from './hexMath.js';
import { makeGlyphs, traceGlyph, mulberry32 } from './ashFireballSigil.js';

const TAU = Math.PI * 2;
const STEP = CONFIG.HEX_RADIUS * Math.sqrt(3);
const HEX_ROW = CONFIG.HEX_RADIUS * 1.5;
const LINE = 1.25;
const MAX_SPRITE_PX = 2048;

/** Telegraph leads (ms) the boss adds before the strikes these sigils mark. */
export const HOLY_SIGIL_LEAD_MS = 1300;
export const CURSE_SIGIL_LEAD_MS = 1200;
export const MARK_SIGIL_LEAD_MS = 1500;
export const METEOR_SIGIL_LEAD_MS = 1300;
export const DOOM_SIGIL_LEAD_MS = 1200;
export const BREATH_SIGIL_LEAD_MS = 1200;

/** Sigil radius in hex steps. */
export const SIGIL_SIZE = {
  holy: 2.05,
  curse: 1.2,
  provoked: 2.6,
  mark: 4.3,
  purify: Math.floor(CONFIG.MAP_SIZE / 2) + 0.55,
  breath: 1.35,
  summon: 6.2,
};

/** Doomfire seal radii. Clusters snap to one so the cast never builds new art. */
export const DOOM_SIGIL_SIZES = [1.35, 2, 2.7, 3.5, 4.4, 5.4];

/** The smallest seal that covers `radiusSteps`. */
export function doomSigilSize(radiusSteps) {
  for (const size of DOOM_SIGIL_SIZES) if (size >= radiusSteps) return size;
  return DOOM_SIGIL_SIZES[DOOM_SIGIL_SIZES.length - 1];
}

/** A meteor cluster of `ringCount` rings, from its center out to its outer hex edge. */
export function meteorSigilSize(ringCount) {
  return Math.max(1, ringCount - 0.5) * 0.98;
}

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (t) => t * t * (3 - 2 * t);
const easeOutBack = (t) => {
  const c = 1.7;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

let motion = 1;
let motionAt = 0;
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

/** Screen angle of hex direction `dir` (0 = east, counter-clockwise on screen). */
export function hexDirectionAngle(dir) {
  const d = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]][((dir % 6) + 6) % 6];
  const p = axialToPixel(d[0], d[1]);
  return Math.atan2(p.y, p.x);
}

/* ---------------------------------------------------------------- shapes */

function circle(g, r, x = 0, y = 0) {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, TAU);
}

function polygon(g, n, r, rot = 0) {
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
}

/** Star polygon {n/k}, one continuous stroke. */
function starPolygon(g, n, k, r, rot = 0) {
  let i = 0;
  const steps = n / gcd(n, k);
  for (let pass = 0; pass < gcd(n, k); pass++) {
    for (let s = 0; s <= steps; s++) {
      const idx = (pass + s * k) % n;
      const a = rot + (idx / n) * TAU;
      if (s === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      i++;
    }
  }
}

function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}

function runeBand(g, glyphs, count, r, w, h, skip) {
  for (let i = 0; i < count; i++) {
    if (skip && skip(i)) continue;
    const a = (i / count) * TAU;
    g.save();
    g.translate(Math.cos(a) * r, Math.sin(a) * r);
    g.rotate(a + Math.PI / 2);
    traceGlyph(g, glyphs[i % glyphs.length], w, h);
    g.restore();
  }
}

function dotBand(g, count, r, dot, offset = 0.5) {
  for (let i = 0; i < count; i++) {
    const a = ((i + offset) / count) * TAU;
    circle(g, dot, Math.cos(a) * r, Math.sin(a) * r);
  }
}

/** Cross pattée outline: four flared arms meeting at a small square. */
function patteeCross(g, cx, cy, s, rot = 0) {
  const c = Math.cos(rot);
  const sn = Math.sin(rot);
  const pt = (x, y, k) => {
    const kc = Math.cos((k * Math.PI) / 2);
    const ks = Math.sin((k * Math.PI) / 2);
    const rx = x * kc - y * ks;
    const ry = x * ks + y * kc;
    return [cx + rx * c - ry * sn, cy + rx * sn + ry * c];
  };
  const start = pt(-0.12 * s, -0.12 * s, 0);
  g.moveTo(start[0], start[1]);
  for (let k = 0; k < 4; k++) {
    for (const [x, y] of [[-0.42 * s, -s], [0.42 * s, -s], [0.12 * s, -0.12 * s]]) {
      const p = pt(x, y, k);
      g.lineTo(p[0], p[1]);
    }
  }
  g.closePath();
}

function zigzagRing(g, n, r0, r1, rot = 0) {
  for (let i = 0; i <= n * 2; i++) {
    const a = rot + (i / (n * 2)) * TAU;
    const r = i % 2 ? r1 : r0;
    if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
}

/** Inward-pointing teeth from r0 down to r1. */
function teeth(g, n, r0, r1, half, rot = 0) {
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    g.moveTo(Math.cos(a - half) * r0, Math.sin(a - half) * r0);
    g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    g.lineTo(Math.cos(a + half) * r0, Math.sin(a + half) * r0);
    g.closePath();
  }
}

/* ---------------------------------------------------------------- designs */

const HOLY_PASSES = [
  [8, 'rgba(255, 176, 40, 0.10)'],
  [4.4, 'rgba(255, 40, 56, 0.24)'],
  [3, 'rgba(24, 0, 4, 0.82)'],
  [2, 'rgba(232, 30, 52, 0.96)'],
  [0.9, 'rgba(255, 216, 120, 1)'],
];

function holyOuter({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.97 * U), 1.3);
  stroke((g) => circle(g, 0.86 * U), 1);
  stroke((g) => circle(g, 1.0 * U), 0.5);
  const band = 0.915 * U;
  stroke((g) => {
    for (let i = 0; i < 28; i++) {
      if (i % 7 === 0) continue;
      const a = (i / 28) * TAU;
      g.save();
      g.translate(Math.cos(a) * band, Math.sin(a) * band);
      g.rotate(a + Math.PI / 2);
      if (i % 2) {
        g.moveTo(0, -0.03 * U);
        g.lineTo(0, 0.03 * U);
        g.moveTo(-0.017 * U, -0.008 * U);
        g.lineTo(0.017 * U, -0.008 * U);
      } else {
        circle(g, 0.01 * U);
      }
      g.restore();
    }
  }, 0.9);
  const marks = (g) => {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU;
      patteeCross(g, Math.cos(a) * band, Math.sin(a) * band, 0.042 * U, a);
    }
  };
  fill(marks, ink.mark);
  stroke(marks, 0.6);
}

function holyThorns({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.6 * U), 1);
  const crown = (g) => zigzagRing(g, 36, 0.64 * U, 0.77 * U);
  fill(crown, ink.tint);
  stroke(crown, 0.9);
  stroke((g) => circle(g, 0.79 * U), 0.5);
  stroke((g) => dotBand(g, 36, 0.8 * U, 0.008 * U, 0.25), 0.6);
}

/** Stays upright: its arms are the four arms of the strike. */
function holyCross({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.3 * U), 0.8);
  const big = (g) => patteeCross(g, 0, 0, 0.56 * U);
  fill(big, 'rgba(40, 0, 6, 0.55)');
  stroke(big, 1.2);
  stroke((g) => patteeCross(g, 0, 0, 0.3 * U), 0.6);
  fill((g) => circle(g, 0.06 * U), ink.mark);
  stroke((g) => circle(g, 0.06 * U), 0.7);
}

const CURSE_PASSES = [
  [8, 'rgba(60, 255, 110, 0.10)'],
  [4.4, 'rgba(80, 255, 120, 0.22)'],
  [3, 'rgba(0, 20, 8, 0.82)'],
  [2, 'rgba(140, 255, 130, 0.96)'],
  [0.9, 'rgba(236, 255, 226, 1)'],
];

function curseOuter({ U, stroke, glyphs }) {
  stroke((g) => circle(g, 0.97 * U), 1.2);
  stroke((g) => circle(g, 0.83 * U), 0.9);
  stroke((g) => circle(g, 1.0 * U), 0.5);
  stroke((g) => runeBand(g, glyphs, 12, 0.9 * U, 0.05 * U, 0.05 * U), 0.9);
  stroke((g) => dotBand(g, 12, 0.9 * U, 0.012 * U), 0.6);
}

function curseThorns({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.7 * U), 1);
  const hooks = (g) => {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const bx0 = Math.cos(a - 0.09) * 0.7 * U;
      const by0 = Math.sin(a - 0.09) * 0.7 * U;
      const bx1 = Math.cos(a + 0.09) * 0.7 * U;
      const by1 = Math.sin(a + 0.09) * 0.7 * U;
      const tx = Math.cos(a + 0.16) * 0.83 * U;
      const ty = Math.sin(a + 0.16) * 0.83 * U;
      const cx = Math.cos(a + 0.02) * 0.8 * U;
      const cy = Math.sin(a + 0.02) * 0.8 * U;
      g.moveTo(bx0, by0);
      g.quadraticCurveTo(cx, cy, tx, ty);
      g.quadraticCurveTo(Math.cos(a + 0.12) * 0.75 * U, Math.sin(a + 0.12) * 0.75 * U, bx1, by1);
      g.closePath();
    }
  };
  fill(hooks, ink.tint);
  stroke(hooks, 0.8);
}

function curseTriangle({ U, stroke }) {
  stroke((g) => polygon(g, 3, 0.58 * U, Math.PI / 2), 1.1);
  stroke((g) => circle(g, 0.29 * U), 0.8);
  stroke((g) => {
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i / 3) * TAU;
      circle(g, 0.045 * U, Math.cos(a) * 0.58 * U, Math.sin(a) * 0.58 * U);
    }
  }, 0.8);
}

/** A round-pupiled witch eye weeping three drops. Never turns. */
function curseEye({ U, stroke, fill, ink }) {
  const w = 0.3 * U;
  const lid = (g) => {
    g.moveTo(-w, 0);
    g.quadraticCurveTo(0, -0.24 * U, w, 0);
    g.quadraticCurveTo(0, 0.24 * U, -w, 0);
    g.closePath();
  };
  fill(lid, ink.eye);
  stroke(lid, 1);
  stroke((g) => circle(g, 0.1 * U), 0.8);
  fill((g) => circle(g, 0.055 * U), ink.mark);
  const drops = (g) => {
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.11 * U;
      const y = 0.17 * U + (i === 0 ? 0.05 * U : 0);
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 0.03 * U, y + 0.06 * U, x, y + 0.08 * U);
      g.quadraticCurveTo(x - 0.03 * U, y + 0.06 * U, x, y);
      g.closePath();
    }
  };
  fill(drops, ink.mark);
  stroke(drops, 0.6);
}

const PROVOKED_PASSES = [
  [8, 'rgba(255, 120, 10, 0.10)'],
  [4.4, 'rgba(255, 140, 30, 0.22)'],
  [3, 'rgba(32, 10, 0, 0.82)'],
  [2, 'rgba(255, 176, 64, 0.96)'],
  [0.9, 'rgba(255, 248, 228, 1)'],
];

function provokedOuter({ U, stroke }) {
  stroke((g) => circle(g, 1.0 * U), 0.5);
  stroke((g) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const span = (TAU / 12) * 0.36;
      g.moveTo(Math.cos(a - span) * 0.95 * U, Math.sin(a - span) * 0.95 * U);
      g.arc(0, 0, 0.95 * U, a - span, a + span);
    }
  }, 1.5);
  stroke((g) => circle(g, 0.86 * U), 0.8);
  stroke((g) => {
    for (let i = 0; i < 24; i++) {
      const a = ((i + 0.5) / 24) * TAU;
      g.moveTo(Math.cos(a - 0.04) * 0.935 * U, Math.sin(a - 0.04) * 0.935 * U);
      g.lineTo(Math.cos(a) * 0.875 * U, Math.sin(a) * 0.875 * U);
      g.lineTo(Math.cos(a + 0.04) * 0.935 * U, Math.sin(a + 0.04) * 0.935 * U);
    }
  }, 0.8);
}

function provokedHex({ U, stroke }) {
  stroke((g) => polygon(g, 6, 0.72 * U, -Math.PI / 2), 1.1);
  stroke((g) => polygon(g, 6, 0.6 * U, 0), 0.9);
  stroke((g) => {
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i / 6) * TAU;
      g.moveTo(Math.cos(a) * 0.72 * U, Math.sin(a) * 0.72 * U);
      g.lineTo(Math.cos(a) * 0.5 * U, Math.sin(a) * 0.5 * U);
    }
  }, 0.7);
  stroke((g) => circle(g, 0.5 * U), 0.6);
}

function provokedCore({ U, stroke, fill, ink }) {
  const rays = (g) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const r1 = (i % 2 ? 0.33 : 0.43) * U;
      g.moveTo(Math.cos(a - 0.09) * 0.22 * U, Math.sin(a - 0.09) * 0.22 * U);
      g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      g.lineTo(Math.cos(a + 0.09) * 0.22 * U, Math.sin(a + 0.09) * 0.22 * U);
      g.closePath();
    }
  };
  fill(rays, ink.mark);
  stroke(rays, 0.6);
  const core = (g) => circle(g, 0.17 * U);
  fill(core, 'rgba(40, 12, 0, 0.75)');
  stroke(core, 1);
  fill((g) => circle(g, 0.06 * U), ink.mark);
}

const MARK_PASSES = [
  [9, 'rgba(200, 0, 10, 0.11)'],
  [4.6, 'rgba(220, 20, 20, 0.24)'],
  [3.2, 'rgba(6, 0, 0, 0.88)'],
  [2.1, 'rgba(236, 40, 36, 0.97)'],
  [0.9, 'rgba(255, 214, 190, 1)'],
];

function markOuter({ U, stroke, fill, ink, glyphs }) {
  stroke((g) => circle(g, 1.0 * U), 1.6);
  stroke((g) => circle(g, 0.92 * U), 1.1);
  stroke((g) => runeBand(g, glyphs, 44, 0.96 * U, 0.016 * U, 0.024 * U), 1);
  const fangs = (g) => teeth(g, 8, 0.92 * U, 0.8 * U, 0.07, TAU / 16);
  fill(fangs, ink.eye);
  stroke(fangs, 0.9);
}

function markOctagram({ U, stroke }) {
  stroke((g) => starPolygon(g, 8, 3, 0.8 * U, TAU / 16), 1.1);
  stroke((g) => circle(g, 0.8 * U), 0.7);
  stroke((g) => circle(g, 0.58 * U), 0.6);
}

function markTeeth({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.5 * U), 1.1);
  stroke((g) => circle(g, 0.42 * U), 0.8);
  const ring = (g) => teeth(g, 16, 0.5 * U, 0.43 * U, 0.09);
  fill(ring, ink.tint);
  stroke(ring, 0.6);
}

/** The brand. Its X lies along the four diagonals the fire runs in on. */
function markBrand({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.35 * U), 1.2);
  const arms = (g) => {
    for (const a of [-Math.PI / 3, (-2 * Math.PI) / 3, Math.PI / 3, (2 * Math.PI) / 3]) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const px = -s;
      const py = c;
      const tip = 0.13 * U;
      const end = 0.33 * U;
      g.moveTo(c * tip, s * tip);
      g.lineTo(c * end, s * end);
      // Barbs point inward, the way the fire comes.
      g.moveTo(c * (end - 0.07 * U) + px * 0.05 * U, s * (end - 0.07 * U) + py * 0.05 * U);
      g.lineTo(c * (end - 0.12 * U), s * (end - 0.12 * U));
      g.lineTo(c * (end - 0.07 * U) - px * 0.05 * U, s * (end - 0.07 * U) - py * 0.05 * U);
    }
  };
  stroke(arms, 1.3);
  const eye = (g) => circle(g, 0.1 * U);
  fill(eye, ink.eye);
  stroke(eye, 1);
  fill((g) => circle(g, 0.045 * U), ink.mark);
}

const METEOR_PASSES = [
  [8, 'rgba(60, 150, 255, 0.10)'],
  [4.4, 'rgba(80, 170, 255, 0.22)'],
  [3, 'rgba(0, 8, 28, 0.82)'],
  [2, 'rgba(130, 200, 255, 0.96)'],
  [0.9, 'rgba(236, 248, 255, 1)'],
];

function meteorOuter({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 1.0 * U), 1.3);
  stroke((g) => circle(g, 0.9 * U), 1);
  stroke((g) => {
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      const r0 = (i % 6 === 0 ? 0.9 : 0.955) * U;
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a) * U, Math.sin(a) * U);
    }
  }, 0.55);
  const diamonds = (g) => {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU;
      const x = Math.cos(a) * 0.95 * U;
      const y = Math.sin(a) * 0.95 * U;
      const d = 0.04 * U;
      g.moveTo(x + Math.cos(a) * d * 1.6, y + Math.sin(a) * d * 1.6);
      g.lineTo(x - Math.sin(a) * d, y + Math.cos(a) * d);
      g.lineTo(x - Math.cos(a) * d * 1.6, y - Math.sin(a) * d * 1.6);
      g.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d);
      g.closePath();
    }
  };
  fill(diamonds, ink.mark);
  stroke(diamonds, 0.6);
}

function meteorConstellation({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.7 * U), 1);
  stroke((g) => {
    g.save();
    g.rotate(0.5);
    g.scale(1, 0.52);
    circle(g, 0.64 * U);
    g.restore();
  }, 0.55);
  const rand = mulberry32(0x51f);
  const pts = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + (rand() - 0.5) * 0.5;
    const r = (0.3 + rand() * 0.32) * U;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  stroke((g) => {
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.moveTo(pts[2][0], pts[2][1]);
    g.lineTo(pts[5][0], pts[5][1]);
  }, 0.6);
  const stars = (g) => {
    for (const [x, y] of pts) {
      const s = 0.035 * U;
      g.moveTo(x, y - s);
      g.lineTo(x + s * 0.28, y - s * 0.28);
      g.lineTo(x + s, y);
      g.lineTo(x + s * 0.28, y + s * 0.28);
      g.lineTo(x, y + s);
      g.lineTo(x - s * 0.28, y + s * 0.28);
      g.lineTo(x - s, y);
      g.lineTo(x - s * 0.28, y - s * 0.28);
      g.closePath();
    }
  };
  fill(stars, ink.mark);
  stroke(stars, 0.5);
}

function meteorReticle({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.4 * U), 1);
  stroke((g) => circle(g, 0.1 * U), 0.8);
  stroke((g) => {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU;
      g.moveTo(Math.cos(a) * 0.16 * U, Math.sin(a) * 0.16 * U);
      g.lineTo(Math.cos(a) * 0.34 * U, Math.sin(a) * 0.34 * U);
    }
  }, 0.8);
  const pins = (g) => teeth(g, 4, 0.47 * U, 0.4 * U, 0.08, TAU / 8);
  fill(pins, ink.mark);
  stroke(pins, 0.5);
}

const PURIFY_PASSES = [
  [12, 'rgba(255, 0, 0, 0.11)'],
  [6, 'rgba(230, 10, 0, 0.24)'],
  [3.4, 'rgba(8, 0, 0, 0.8)'],
  [2.3, 'rgba(240, 36, 16, 0.97)'],
  [1, 'rgba(255, 200, 150, 1)'],
];

function purifyOuter({ U, stroke, glyphs }) {
  stroke((g) => circle(g, 1.0 * U), 1.6);
  stroke((g) => circle(g, 0.93 * U), 1.2);
  stroke((g) => runeBand(g, glyphs, 54, 0.965 * U, 0.012 * U, 0.02 * U), 1.1);
}

/** Inverted: one point to the south. Seals sit on its five points. */
function purifyPentagram({ U, stroke, fill, ink, glyphs }) {
  stroke((g) => starPolygon(g, 5, 2, 0.9 * U, Math.PI / 2), 1.5);
  const seals = (g) => {
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i / 5) * TAU;
      circle(g, 0.065 * U, Math.cos(a) * 0.9 * U, Math.sin(a) * 0.9 * U);
    }
  };
  fill(seals, 'rgba(30, 0, 0, 0.7)');
  stroke(seals, 1.1);
  stroke((g) => {
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i / 5) * TAU;
      g.save();
      g.translate(Math.cos(a) * 0.9 * U, Math.sin(a) * 0.9 * U);
      traceGlyph(g, glyphs[i + 7], 0.02 * U, 0.035 * U);
      g.restore();
    }
  }, 0.9);
}

function purifyCore({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.34 * U), 1.2);
  stroke((g) => circle(g, 0.3 * U), 0.6);
  stroke((g) => {
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      g.moveTo(Math.cos(a) * 0.3 * U, Math.sin(a) * 0.3 * U);
      g.lineTo(Math.cos(a) * (i % 2 ? 0.32 : 0.34) * U, Math.sin(a) * (i % 2 ? 0.32 : 0.34) * U);
    }
  }, 0.6);
  stroke((g) => polygon(g, 5, 0.22 * U, Math.PI / 2), 0.9);
  stroke((g) => starPolygon(g, 5, 2, 0.21 * U, Math.PI / 2), 0.6);
  fill((g) => circle(g, 0.028 * U), ink.eye);
  stroke((g) => circle(g, 0.028 * U), 0.7);
}

/* The Molten Seal: a molten rim clamps a magenta heptagram and a keyhole shut. */

const DOOM_MOLTEN_PASSES = [
  [8, 'rgba(255, 110, 0, 0.11)'],
  [4.4, 'rgba(255, 80, 0, 0.24)'],
  [3, 'rgba(16, 2, 10, 0.86)'],
  [2, 'rgba(255, 140, 30, 0.97)'],
  [0.9, 'rgba(255, 238, 170, 1)'],
];

const DOOM_MAGENTA_PASSES = [
  [8, 'rgba(255, 0, 170, 0.11)'],
  [4.4, 'rgba(240, 20, 170, 0.24)'],
  [3, 'rgba(16, 0, 14, 0.86)'],
  [2, 'rgba(255, 60, 200, 0.97)'],
  [0.9, 'rgba(255, 222, 250, 1)'],
];

function doomOuter({ U, stroke, fill, ink, glyphs }) {
  stroke((g) => circle(g, 1.0 * U), 1.5);
  const scallops = (g) => {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU;
      const a1 = ((i + 1) / n) * TAU;
      const am = (a0 + a1) / 2;
      g.moveTo(Math.cos(a0) * 0.86 * U, Math.sin(a0) * 0.86 * U);
      g.quadraticCurveTo(Math.cos(am) * 0.99 * U, Math.sin(am) * 0.99 * U, Math.cos(a1) * 0.86 * U, Math.sin(a1) * 0.86 * U);
    }
  };
  fill(scallops, ink.tint);
  stroke(scallops, 1.1);
  stroke((g) => circle(g, 0.86 * U), 0.9);
  stroke((g) => runeBand(g, glyphs, 16, 0.8 * U, 0.035 * U, 0.04 * U), 0.8);
}

function doomHeptagram({ U, stroke, fill, ink }) {
  stroke((g) => starPolygon(g, 7, 2, 0.72 * U, -Math.PI / 2), 1.1);
  stroke((g) => circle(g, 0.72 * U), 0.6);
  stroke((g) => circle(g, 0.48 * U), 0.8);
  const studs = (g) => {
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i / 7) * TAU;
      circle(g, 0.045 * U, Math.cos(a) * 0.72 * U, Math.sin(a) * 0.72 * U);
    }
  };
  fill(studs, ink.eye);
  stroke(studs, 0.8);
}

/** A keyhole locked in a ring: the seal closing on the fire. Never turns. */
function doomLock({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.36 * U), 1.2);
  stroke((g) => circle(g, 0.3 * U), 0.6);
  const key = (g) => {
    const cy = -0.06 * U;
    const r = 0.1 * U;
    const k = 0.45;
    g.moveTo(Math.cos(Math.PI / 2 - k) * r, cy + Math.sin(Math.PI / 2 - k) * r);
    g.arc(0, cy, r, Math.PI / 2 - k, Math.PI / 2 + k, true);
    g.lineTo(-0.075 * U, 0.2 * U);
    g.lineTo(0.075 * U, 0.2 * U);
    g.closePath();
  };
  fill(key, ink.eye);
  stroke(key, 1);
  const bolts = (g) => {
    for (let i = 0; i < 4; i++) {
      const a = TAU / 8 + (i / 4) * TAU;
      const x = Math.cos(a) * 0.255 * U;
      const y = Math.sin(a) * 0.255 * U;
      const d = 0.03 * U;
      g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      g.lineTo(x - Math.sin(a) * d * 0.6, y + Math.cos(a) * d * 0.6);
      g.lineTo(x - Math.cos(a) * d, y - Math.sin(a) * d);
      g.lineTo(x + Math.sin(a) * d * 0.6, y - Math.cos(a) * d * 0.6);
      g.closePath();
    }
  };
  fill(bolts, ink.mark);
  stroke(bolts, 0.5);
}

/* Dragonfire: a ring of gold scales, curling flame tongues, an emerald slit eye. */

const BREATH_SCALE_PASSES = [
  [8, 'rgba(255, 170, 20, 0.11)'],
  [4.4, 'rgba(255, 130, 0, 0.24)'],
  [3, 'rgba(26, 8, 0, 0.84)'],
  [2, 'rgba(255, 196, 60, 0.97)'],
  [0.9, 'rgba(255, 248, 210, 1)'],
];

const BREATH_FLAME_PASSES = [
  [8, 'rgba(255, 70, 0, 0.11)'],
  [4.4, 'rgba(255, 60, 0, 0.24)'],
  [3, 'rgba(26, 4, 0, 0.84)'],
  [2, 'rgba(255, 100, 30, 0.97)'],
  [0.9, 'rgba(255, 230, 170, 1)'],
];

const BREATH_EYE_PASSES = [
  [8, 'rgba(30, 255, 120, 0.1)'],
  [4.4, 'rgba(40, 230, 110, 0.22)'],
  [3, 'rgba(0, 18, 6, 0.86)'],
  [2, 'rgba(90, 255, 150, 0.96)'],
  [0.9, 'rgba(230, 255, 220, 1)'],
];

function breathScales({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 1.0 * U), 1.3);
  const row = (n, r1, r0, off) => (g) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + off) / n) * TAU;
      const h = TAU / n / 2;
      const rc = r0 + (r1 - r0) * 0.25;
      g.moveTo(Math.cos(a - h) * r1, Math.sin(a - h) * r1);
      g.quadraticCurveTo(Math.cos(a - h) * rc, Math.sin(a - h) * rc, Math.cos(a) * r0, Math.sin(a) * r0);
      g.quadraticCurveTo(Math.cos(a + h) * rc, Math.sin(a + h) * rc, Math.cos(a + h) * r1, Math.sin(a + h) * r1);
    }
  };
  const outerRow = row(20, 0.97 * U, 0.86 * U, 0);
  const innerRow = row(20, 0.9 * U, 0.79 * U, 0.5);
  fill(innerRow, ink.tint);
  stroke(outerRow, 0.9);
  stroke(innerRow, 0.8);
  stroke((g) => circle(g, 0.78 * U), 0.9);
}

function breathTongues({ U, stroke, fill, ink }) {
  const tongues = (g) => {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const p = (r, da) => [Math.cos(a + da) * r * U, Math.sin(a + da) * r * U];
      const b0 = p(0.47, -0.2);
      const b1 = p(0.47, 0.2);
      const tip = p(0.74, 0.22);
      const c0 = p(0.7, -0.12);
      const c1 = p(0.56, 0.3);
      g.moveTo(b0[0], b0[1]);
      g.quadraticCurveTo(c0[0], c0[1], tip[0], tip[1]);
      g.quadraticCurveTo(c1[0], c1[1], b1[0], b1[1]);
      g.closePath();
    }
  };
  fill(tongues, ink.tint);
  stroke(tongues, 0.9);
  stroke((g) => circle(g, 0.47 * U), 1);
}

/** A slit-pupiled dragon eye. Never turns. */
function breathEye({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.4 * U), 1.1);
  const w = 0.34 * U;
  const lid = (g) => {
    g.moveTo(-w, 0);
    g.quadraticCurveTo(0, -0.27 * U, w, 0);
    g.quadraticCurveTo(0, 0.27 * U, -w, 0);
    g.closePath();
  };
  fill(lid, 'rgba(0, 20, 8, 0.8)');
  fill((g) => circle(g, 0.13 * U), 'rgba(40, 210, 110, 0.55)');
  stroke(lid, 1.1);
  stroke((g) => circle(g, 0.13 * U), 0.7);
  const slit = (g) => {
    g.moveTo(0, -0.13 * U);
    g.quadraticCurveTo(0.042 * U, 0, 0, 0.13 * U);
    g.quadraticCurveTo(-0.042 * U, 0, 0, -0.13 * U);
    g.closePath();
  };
  fill(slit, ink.eye);
  stroke(slit, 0.6);
  fill((g) => circle(g, 0.022 * U, 0.06 * U, -0.05 * U), ink.mark);
}

/* The summoning circle: spectral names, a heptagram of seals, a violet rift at its heart. */

const SUMMON_PASSES = [
  [10, 'rgba(0, 255, 200, 0.1)'],
  [5, 'rgba(20, 240, 210, 0.22)'],
  [3, 'rgba(0, 12, 16, 0.8)'],
  [2.1, 'rgba(80, 255, 220, 0.96)'],
  [0.9, 'rgba(230, 255, 250, 1)'],
];

const SUMMON_RIFT_PASSES = [
  [10, 'rgba(160, 40, 255, 0.11)'],
  [5, 'rgba(150, 50, 255, 0.24)'],
  [3, 'rgba(8, 0, 18, 0.82)'],
  [2.1, 'rgba(190, 110, 255, 0.97)'],
  [0.9, 'rgba(246, 228, 255, 1)'],
];

function summonOuter({ U, stroke, glyphs }) {
  stroke((g) => circle(g, 1.0 * U), 1.5);
  stroke((g) => circle(g, 0.92 * U), 1.1);
  stroke((g) => runeBand(g, glyphs, 36, 0.96 * U, 0.018 * U, 0.026 * U), 1);
  stroke((g) => dotBand(g, 72, 0.895 * U, 0.004 * U), 0.6);
}

function summonHeptagram({ U, stroke, fill, ink, glyphs }) {
  stroke((g) => starPolygon(g, 7, 3, 0.85 * U, -Math.PI / 2), 1.3);
  stroke((g) => circle(g, 0.85 * U), 0.5);
  const seals = (g) => {
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i / 7) * TAU;
      circle(g, 0.06 * U, Math.cos(a) * 0.85 * U, Math.sin(a) * 0.85 * U);
    }
  };
  fill(seals, ink.eye);
  stroke(seals, 1);
  stroke((g) => {
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i / 7) * TAU;
      g.save();
      g.translate(Math.cos(a) * 0.85 * U, Math.sin(a) * 0.85 * U);
      traceGlyph(g, glyphs[i + 20], 0.024 * U, 0.034 * U);
      g.restore();
    }
  }, 0.8);
}

function summonRiftArt({ U, stroke, fill, ink }) {
  stroke((g) => circle(g, 0.34 * U), 1.2);
  stroke((g) => {
    for (let k = 0; k < 6; k++) {
      const base = (k / 6) * TAU;
      for (let i = 0; i <= 16; i++) {
        const u = i / 16;
        const r = (0.05 + 0.28 * u) * U;
        const a = base + u * 2.4;
        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
    }
  }, 0.9);
  fill((g) => circle(g, 0.06 * U), ink.eye);
  stroke((g) => circle(g, 0.06 * U), 0.8);
}

/* ---------------------------------------------------------------- extras */

function strokeBeam(ctx, x0, y0, x1, y1, halo, core, alpha, width) {
  if (alpha <= 0.004) return;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.globalAlpha = alpha * 0.16;
  ctx.strokeStyle = halo;
  ctx.lineWidth = width * 6;
  ctx.stroke();
  ctx.globalAlpha = alpha * 0.55;
  ctx.lineWidth = width * 2.2;
  ctx.stroke();
  ctx.globalAlpha = alpha * 0.9;
  ctx.strokeStyle = core;
  ctx.lineWidth = width;
  ctx.stroke();
}

/**
 * Beams that run from the circle out to the map edge along the strike axes.
 * `inward` fronts start at the edge and run to the circle (Mark of Flame);
 * otherwise a front runs outward from the center after impact (Blasphemous Fire).
 */
function paintAxisBeams(ctx, s, sx, sy, t, k, axes, inward) {
  const d = s.data;
  const U = s.U;
  const grow = easeInOutCubic(clamp01((t - k.reveal * 0.4) / Math.max(0.1, d.leadSec - k.reveal * 0.4)));
  if (grow <= 0) return;
  const fade = k.outerFade;
  if (fade <= 0.004) return;
  const style = s.style;
  const since = t - d.leadSec;
  const run = since >= 0 ? since / d.staggerSec : -1;
  for (const ax of axes) {
    const c = Math.cos(ax.angle);
    const sn = Math.sin(ax.angle);
    const len = ax.len;
    let lo = U * 0.98;
    let hi = U + (len - U) * grow;
    let head = -1;
    if (run >= 0) {
      // The front sits on the hex igniting right now; the beam is what has not burned yet.
      head = inward ? ax.start - run * ax.perHex : run * ax.perHex;
      if (inward) hi = Math.min(hi, head);
      else lo = Math.max(lo, head);
      if (head < U * 0.98 || head > len) head = -1;
    }
    if (hi > lo) {
      strokeBeam(ctx, sx + c * lo, sy + sn * lo, sx + c * hi, sy + sn * hi, style.beamHalo, style.beamCore, fade * (0.5 + 0.35 * k.charge), 1.6);
    }
    if (head >= 0) {
      const hx = sx + c * head;
      const hy = sy + sn * head;
      k.glow(s.art.accent, hx, hy, STEP * 1.1, fade);
      k.glow(s.art.glow, hx, hy, STEP * 0.45, fade);
    }
  }
}

function holyBeams(ctx, s, sx, sy, t, k) {
  const d = s.data;
  const lenX = (d.halfSize + 0.5) * STEP;
  const lenY = (d.halfSize + 0.5) * HEX_ROW;
  paintAxisBeams(ctx, s, sx, sy, t, k, [
    { angle: 0, len: lenX, perHex: STEP, start: 0 },
    { angle: Math.PI, len: lenX, perHex: STEP, start: 0 },
    { angle: Math.PI / 2, len: lenY, perHex: HEX_ROW, start: 0 },
    { angle: -Math.PI / 2, len: lenY, perHex: HEX_ROW, start: 0 },
  ], false);
}

function markBeams(ctx, s, sx, sy, t, k) {
  const len = (s.data.halfSize + 0.5) * STEP;
  const start = s.data.halfSize * STEP;
  paintAxisBeams(ctx, s, sx, sy, t, k, [
    { angle: -Math.PI / 3, len, perHex: STEP, start },
    { angle: (-2 * Math.PI) / 3, len, perHex: STEP, start },
    { angle: Math.PI / 3, len, perHex: STEP, start },
    { angle: (2 * Math.PI) / 3, len, perHex: STEP, start },
  ], true);
}

/** Four brackets close in from outside and lock on the target. */
function curseBrackets(ctx, s, sx, sy, t, k) {
  const fade = k.outerFade;
  if (fade <= 0.004) return;
  const U = s.U;
  const close = easeOutCubic(clamp01(t / Math.max(0.2, k.reveal * 0.9)));
  const d = U * (1.65 - 0.55 * close);
  const arm = U * 0.24;
  const jitter = k.charge > 0 ? Math.sin(t * 40) * 1.2 * k.charge : 0;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i / 4) * TAU;
      const cx = Math.cos(a) * (d + jitter);
      const cy = Math.sin(a) * (d + jitter);
      const ux = -Math.sign(Math.cos(a));
      const uy = -Math.sign(Math.sin(a));
      ctx.moveTo(cx + ux * arm, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + uy * arm);
    }
  };
  path();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = fade * 0.85;
  ctx.strokeStyle = 'rgba(0, 20, 8, 0.9)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = fade * (0.7 + 0.3 * k.charge);
  ctx.strokeStyle = 'rgb(120, 255, 130)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.strokeStyle = 'rgb(236, 255, 226)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/** One slash per firing, drawn along its strike line, then a pulse runs it as the line ignites. */
function provokedSlashes(ctx, s, sx, sy, t, k) {
  const fade = k.outerFade;
  if (fade <= 0.004) return;
  const U = s.U * 1.04;
  for (const sl of s.data.slashes) {
    const c = Math.cos(sl.angle);
    const sn = Math.sin(sl.angle);
    const lead = Math.max(0.12, sl.impact - sl.born);
    const p = easeInOutCubic(clamp01((t - sl.born) / (lead * 0.7)));
    if (p <= 0) continue;
    const after = t - sl.impact;
    const gone = after > 0 ? 1 - smooth(clamp01((after - 0.3) / 0.4)) : 1;
    const a = fade * gone;
    if (a <= 0.004) continue;
    const x0 = sx + c * U;
    const y0 = sy + sn * U;
    const x1 = sx + c * U * (1 - 2 * p);
    const y1 = sy + sn * U * (1 - 2 * p);
    strokeBeam(ctx, x0, y0, x1, y1, 'rgb(255, 120, 20)', 'rgb(255, 244, 220)', a * (0.7 + 0.3 * k.charge), 1.8);
    if (p < 1) k.glow(s.art.glow, x1, y1, STEP * 0.5, a);
    if (after >= 0 && after < 0.32) {
      const u = after / 0.25;
      const hx = sx + c * U * (1 - 2 * Math.min(1, u));
      const hy = sy + sn * U * (1 - 2 * Math.min(1, u));
      k.glow(s.art.accent, hx, hy, STEP * 1.2, (1 - after / 0.32) * a);
    }
  }
}

/** The meteor falls in over the last moments before its cluster ignites. */
function meteorStreak(ctx, s, sx, sy, t, k) {
  if (!k.move) return;
  const fall = 0.42;
  const impact = s.impacts[0];
  const p = clamp01((t - (impact - fall)) / fall);
  if (p <= 0 || p >= 1) return;
  const U = s.U;
  // Fall in from the board's middle (with an upward lean) so the streak stays over the island.
  const fromGrove = Math.hypot(s.x, s.y);
  let vx = fromGrove > STEP ? -s.x / fromGrove : 0;
  let vy = (fromGrove > STEP ? -s.y / fromGrove : 0) - 0.5;
  const vl = Math.hypot(vx, vy) || 1;
  vx /= vl;
  vy /= vl;
  const reach = Math.min(U * 1.6 + 140, Math.max(U + STEP * 2, fromGrove * 0.9));
  const ox = vx * reach;
  const oy = vy * reach;
  const at = (u) => [sx + ox * (1 - u * u), sy + oy * (1 - u * u)];
  const size = Math.max(STEP * 1.3, U * 0.8);
  const [hx, hy] = at(p);
  const len = Math.hypot(ox, oy);
  const tail = Math.min(len * 0.55, size * 2.2 + len * 0.45 * p);
  const tx = hx + (ox / len) * tail;
  const ty = hy + (oy / len) * tail;
  const grad = ctx.createLinearGradient(hx, hy, tx, ty);
  grad.addColorStop(0, 'rgba(255, 236, 190, 0.95)');
  grad.addColorStop(0.25, 'rgba(255, 140, 40, 0.6)');
  grad.addColorStop(1, 'rgba(255, 60, 0, 0)');
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = grad;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = size * 0.55;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = size * 0.2;
  ctx.stroke();
  ctx.restore();
  for (let i = 3; i >= 1; i--) {
    const [x, y] = at(Math.max(0, p - i * 0.06));
    k.glow(s.art.accent, x, y, size * (1 - i * 0.15), (1 - i / 4) * 0.4);
  }
  k.glow(s.art.accent, hx, hy, size * 1.25, 1);
  k.glow(s.art.glow, hx, hy, size * 0.5, 1);
}

/** Purify's shock rings roll across the whole map on every strike. */
function purifyShock(ctx, s, sx, sy, t, k) {
  if (!k.move) return;
  for (const imp of s.impacts) {
    const since = t - imp;
    if (since < 0 || since > 0.75) continue;
    const w = since / 0.75;
    k.ring(sx, sy, s.U * (0.12 + 0.95 * easeOutCubic(w)), (1 - w) * 0.7, 3.2 * (1 - w) + 0.8);
    const flash = (1 - clamp01(since / 0.4)) ** 2;
    if (flash > 0.01) {
      ctx.globalAlpha = flash * 0.3;
      ctx.fillStyle = 'rgb(150, 0, 0)';
      ctx.fillRect(sx - s.U * 1.1, sy - s.U * 1.1, s.U * 2.2, s.U * 2.2);
    }
  }
}

/** Molten cracks split out from the seal's rim as it charges and flare on every strike. */
function doomCracks(ctx, s, sx, sy, t, k) {
  if (!k.move) return;
  const d = s.data;
  const SEGS = 5;
  if (!d.cracks) {
    const rand = mulberry32(((s.phase * 1e6) | 0) + 1);
    d.cracks = [];
    for (let i = 0; i < 7; i++) {
      let a = (i / 7) * TAU + (rand() - 0.5) * 0.5;
      const pts = [];
      for (let j = 0; j <= SEGS; j++) {
        const r = 0.98 + 0.42 * (j / SEGS);
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
        a += (rand() - 0.5) * 0.24;
      }
      d.cracks.push(pts);
    }
  }
  const first = s.impacts[0];
  const from = k.reveal * 0.6;
  const grow = clamp01((t - from) / Math.max(0.2, first - from));
  const fade = k.outerFade;
  if (grow <= 0 || fade <= 0.01) return;
  let pulse = 0;
  for (const imp of s.impacts) {
    const since = t - imp;
    if (since >= 0 && since < 0.4) pulse = Math.max(pulse, 1 - since / 0.4);
  }
  const U = s.U;
  const reach = grow * SEGS;
  ctx.beginPath();
  for (const pts of d.cracks) {
    ctx.moveTo(sx + pts[0][0] * U, sy + pts[0][1] * U);
    for (let j = 1; j <= SEGS; j++) {
      const f = reach - (j - 1);
      if (f <= 0) break;
      const [x0, y0] = pts[j - 1];
      const [x1, y1] = pts[j];
      const u = Math.min(1, f);
      ctx.lineTo(sx + (x0 + (x1 - x0) * u) * U, sy + (y0 + (y1 - y0) * u) * U);
    }
  }
  const heat = (0.5 + 0.5 * k.charge + pulse) * fade;
  ctx.globalAlpha = Math.min(1, heat * 0.4);
  ctx.strokeStyle = 'rgb(255, 40, 190)';
  ctx.lineWidth = 5 + 3 * pulse;
  ctx.stroke();
  ctx.globalAlpha = Math.min(1, heat);
  ctx.strokeStyle = 'rgb(255, 200, 120)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

/** The first hex of the breath roars a jet of flame down the row it sweeps along. */
function breathJet(ctx, s, sx, sy, t, k) {
  if (!k.move || s.data.role !== 'start') return;
  const since = t - s.impacts[0];
  if (since < 0 || since > 0.7) return;
  const f = since / 0.7;
  const reach = s.U * (0.6 + 2.6 * easeOutCubic(f));
  const fade = (1 - f) ** 1.4;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(s.data.angle || 0);
  for (let j = 0; j < 4; j++) {
    const u = (j + 1) / 4;
    ctx.save();
    ctx.translate(reach * u, 0);
    ctx.scale(1.8, 1);
    glow(ctx, j % 2 ? s.art.glow : s.art.accent, 0, 0, s.U * (0.9 + 0.8 * u), fade * (1 - u * 0.5));
    ctx.restore();
  }
  ctx.restore();
}

/** Rings collapse into the rift while it charges, then a pillar of light rises out of it. */
function summonRift(ctx, s, sx, sy, t, k) {
  if (!k.move) return;
  const U = s.U;
  const since = t - s.impacts[0];
  const pre = k.charge;
  if (pre > 0) {
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.8 + i / 3) % 1;
      k.ring(sx, sy, U * (0.95 - 0.85 * p), pre * 0.45 * Math.sin(Math.PI * p), 1.4);
    }
  }
  const post = since >= 0 ? Math.exp(-since * 2.2) : 0;
  const a = Math.max(pre * 0.7, post) * k.outerFade;
  if (a < 0.01) return;
  const w = STEP * (0.7 + 0.8 * pre + 1.6 * post);
  const h = U * (0.7 + 0.5 * post);
  const pillar = (width, top, c0, c1, alpha) => {
    const grad = ctx.createLinearGradient(sx, sy, sx, sy - top);
    grad.addColorStop(0, c0);
    grad.addColorStop(0.35, c1);
    grad.addColorStop(1, 'rgba(120, 40, 255, 0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx - width / 2, sy);
    ctx.lineTo(sx - width * 0.18, sy - top);
    ctx.lineTo(sx + width * 0.18, sy - top);
    ctx.lineTo(sx + width / 2, sy);
    ctx.closePath();
    ctx.fill();
  };
  pillar(w * 2.2, h * 1.1, 'rgba(170, 80, 255, 0.6)', 'rgba(120, 40, 255, 0.25)', a * 0.8);
  pillar(w, h, 'rgba(220, 255, 250, 1)', 'rgba(60, 240, 215, 0.6)', a);
  k.glow(s.art.accent, sx, sy, w * 3.2, a * 0.7);
  k.glow(s.art.glow, sx, sy, w * 1.4, a * 0.8);
}

/* ---------------------------------------------------------------- styles */

const STYLES = {
  holy: {
    seed: 0x7b3,
    passes: HOLY_PASSES,
    ink: { mark: 'rgba(255, 214, 150, 0.95)', tint: 'rgba(255, 40, 50, 0.09)', eye: 'rgba(40, 0, 6, 0.85)' },
    glow: [[0, 'rgba(255, 250, 236, 1)'], [0.2, 'rgba(255, 200, 120, 0.85)'], [0.5, 'rgba(255, 40, 40, 0.32)'], [1, 'rgba(140, 0, 0, 0)']],
    accent: [[0, 'rgba(255, 252, 236, 1)'], [0.2, 'rgba(255, 210, 110, 0.9)'], [0.5, 'rgba(255, 70, 30, 0.38)'], [1, 'rgba(160, 10, 0, 0)']],
    wash: [[0, 'rgba(70, 0, 8, 0.6)'], [0.55, 'rgba(36, 0, 4, 0.5)'], [0.85, 'rgba(14, 0, 2, 0.24)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.3,
    pen: 'rgb(255, 214, 130)',
    shockHalo: 'rgb(255, 50, 50)',
    shockCore: 'rgb(255, 232, 170)',
    beamHalo: 'rgb(240, 30, 50)',
    beamCore: 'rgb(255, 220, 140)',
    reveal: 1.0,
    charge: 0.45,
    hold: 0.55,
    exit: 0.9,
    exitGap: 0.18,
    converge: 14,
    embers: 16,
    noCull: true,
    extra: holyBeams,
    layers: [
      { r: 1.02, spin: 0.09, dir: 1, a0: -Math.PI / 2, pens: [0.97, 0.86], reveal: [0.08, 0.62], draw: holyOuter },
      { r: 0.82, spin: -0.22, dir: -1, a0: Math.PI / 2, pens: [0.6], reveal: [0.3, 0.82], draw: holyThorns },
      { r: 0.6, spin: 0, dir: 0, a0: 0, pens: [], reveal: [0.55, 0.95], draw: holyCross },
    ],
  },
  curse: {
    seed: 0x3c1,
    passes: CURSE_PASSES,
    ink: { mark: 'rgba(214, 255, 190, 0.95)', tint: 'rgba(40, 200, 80, 0.1)', eye: 'rgba(0, 30, 10, 0.88)' },
    glow: [[0, 'rgba(246, 255, 236, 1)'], [0.2, 'rgba(160, 255, 140, 0.85)'], [0.5, 'rgba(30, 200, 70, 0.32)'], [1, 'rgba(0, 80, 20, 0)']],
    accent: [[0, 'rgba(250, 255, 236, 1)'], [0.2, 'rgba(210, 255, 120, 0.9)'], [0.5, 'rgba(70, 210, 40, 0.38)'], [1, 'rgba(0, 80, 0, 0)']],
    wash: [[0, 'rgba(0, 40, 12, 0.58)'], [0.55, 'rgba(0, 22, 6, 0.5)'], [0.85, 'rgba(0, 8, 2, 0.24)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.3,
    pen: 'rgb(180, 255, 170)',
    shockHalo: 'rgb(60, 255, 100)',
    shockCore: 'rgb(236, 255, 226)',
    reveal: 0.95,
    charge: 0.4,
    hold: 0.45,
    exit: 0.8,
    exitGap: 0.14,
    converge: 10,
    embers: 12,
    extra: curseBrackets,
    cullScale: 1.8,
    layers: [
      { r: 1.02, spin: 0.16, dir: 1, a0: -Math.PI / 2, pens: [0.97, 0.83], reveal: [0.06, 0.6], draw: curseOuter },
      { r: 0.86, spin: -0.32, dir: -1, a0: Math.PI / 2, pens: [0.7], reveal: [0.28, 0.8], draw: curseThorns },
      { r: 0.64, spin: 0.5, dir: 1, a0: Math.PI / 2, pens: [0.29], reveal: [0.45, 0.9], draw: curseTriangle },
      { r: 0.36, spin: 0, dir: 0, a0: 0, pens: [], reveal: [0.7, 1], draw: curseEye },
    ],
  },
  provoked: {
    seed: 0x2e9,
    passes: PROVOKED_PASSES,
    ink: { mark: 'rgba(255, 228, 170, 0.95)', tint: 'rgba(255, 120, 20, 0.09)', eye: 'rgba(40, 12, 0, 0.85)' },
    glow: [[0, 'rgba(255, 250, 236, 1)'], [0.2, 'rgba(255, 200, 110, 0.85)'], [0.5, 'rgba(255, 110, 10, 0.32)'], [1, 'rgba(140, 40, 0, 0)']],
    accent: [[0, 'rgba(255, 252, 236, 1)'], [0.2, 'rgba(255, 196, 92, 0.9)'], [0.5, 'rgba(255, 92, 24, 0.38)'], [1, 'rgba(160, 20, 0, 0)']],
    wash: [[0, 'rgba(60, 20, 0, 0.5)'], [0.55, 'rgba(32, 10, 0, 0.42)'], [0.85, 'rgba(12, 4, 0, 0.2)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.2,
    pen: 'rgb(255, 210, 150)',
    shockHalo: 'rgb(255, 130, 20)',
    shockCore: 'rgb(255, 246, 226)',
    reveal: 0.6,
    charge: 0.25,
    hold: 0.4,
    exit: 0.7,
    exitGap: 0.12,
    converge: 8,
    embers: 10,
    extra: provokedSlashes,
    layers: [
      { r: 1.02, spin: 0.26, dir: 1, a0: -Math.PI / 2, pens: [0.95], reveal: [0.04, 0.55], draw: provokedOuter },
      { r: 0.76, spin: -0.38, dir: -1, a0: Math.PI / 2, pens: [0.72], reveal: [0.25, 0.75], draw: provokedHex },
      { r: 0.46, spin: 0, dir: 0, a0: 0, pens: [], reveal: [0.5, 0.9], draw: provokedCore },
    ],
  },
  mark: {
    seed: 0x9d2,
    passes: MARK_PASSES,
    maxRes: 2,
    ink: { mark: 'rgba(255, 160, 120, 0.95)', tint: 'rgba(170, 0, 0, 0.12)', eye: 'rgba(20, 0, 0, 0.9)' },
    glow: [[0, 'rgba(255, 236, 220, 1)'], [0.2, 'rgba(255, 90, 60, 0.85)'], [0.5, 'rgba(180, 0, 0, 0.34)'], [1, 'rgba(60, 0, 0, 0)']],
    accent: [[0, 'rgba(255, 252, 236, 1)'], [0.2, 'rgba(255, 170, 80, 0.9)'], [0.5, 'rgba(230, 40, 10, 0.4)'], [1, 'rgba(120, 0, 0, 0)']],
    wash: [[0, 'rgba(40, 0, 0, 0.78)'], [0.5, 'rgba(20, 0, 0, 0.7)'], [0.82, 'rgba(8, 0, 0, 0.4)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.25,
    pen: 'rgb(255, 150, 120)',
    shockHalo: 'rgb(220, 10, 10)',
    shockCore: 'rgb(255, 226, 200)',
    beamHalo: 'rgb(220, 10, 10)',
    beamCore: 'rgb(255, 200, 170)',
    reveal: 1.3,
    charge: 1.6,
    hold: 0.6,
    exit: 1.1,
    exitGap: 0.22,
    converge: 22,
    embers: 26,
    noCull: true,
    extra: markBeams,
    layers: [
      { r: 1.03, spin: 0.06, dir: 1, a0: -Math.PI / 2, pens: [1.0, 0.92], reveal: [0.05, 0.55], draw: markOuter },
      { r: 0.82, spin: -0.11, dir: -1, a0: Math.PI / 2, pens: [0.8], reveal: [0.22, 0.72], draw: markOctagram },
      { r: 0.52, spin: 0.22, dir: 1, a0: -Math.PI / 2, pens: [0.5], reveal: [0.42, 0.88], draw: markTeeth },
      { r: 0.38, spin: 0, dir: 0, a0: 0, pens: [], reveal: [0.62, 1], draw: markBrand },
    ],
  },
  meteor: {
    seed: 0x51f,
    passes: METEOR_PASSES,
    maxRes: 2,
    ink: { mark: 'rgba(220, 240, 255, 0.95)', tint: 'rgba(60, 140, 255, 0.07)', eye: 'rgba(0, 10, 30, 0.85)' },
    glow: [[0, 'rgba(240, 250, 255, 1)'], [0.2, 'rgba(150, 210, 255, 0.85)'], [0.5, 'rgba(40, 110, 255, 0.3)'], [1, 'rgba(0, 30, 120, 0)']],
    accent: [[0, 'rgba(255, 252, 236, 1)'], [0.2, 'rgba(255, 196, 92, 0.9)'], [0.5, 'rgba(255, 92, 24, 0.38)'], [1, 'rgba(160, 20, 0, 0)']],
    wash: [[0, 'rgba(0, 10, 40, 0.55)'], [0.55, 'rgba(0, 6, 24, 0.48)'], [0.85, 'rgba(0, 2, 10, 0.24)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.25,
    pen: 'rgb(180, 220, 255)',
    shockHalo: 'rgb(255, 120, 40)',
    shockCore: 'rgb(255, 240, 220)',
    reveal: 1.0,
    charge: 0.4,
    hold: 0.45,
    exit: 0.85,
    exitGap: 0.15,
    converge: 12,
    embers: 14,
    extra: meteorStreak,
    cullScale: 3.2,
    layers: [
      { r: 1.02, spin: 0.1, dir: 1, a0: -Math.PI / 2, pens: [1.0, 0.9], reveal: [0.06, 0.6], draw: meteorOuter },
      { r: 0.74, spin: -0.2, dir: -1, a0: Math.PI / 2, pens: [0.7], reveal: [0.25, 0.78], draw: meteorConstellation },
      { r: 0.5, spin: 0.34, dir: 1, a0: -Math.PI / 2, pens: [0.4], reveal: [0.45, 0.92], draw: meteorReticle },
    ],
  },
  purify: {
    seed: 0x666,
    passes: PURIFY_PASSES,
    maxRes: 1.25,
    lineScale: 1.35,
    ground: true,
    groundAlpha: 0.85,
    ink: { mark: 'rgba(255, 170, 120, 0.95)', tint: 'rgba(200, 0, 0, 0.06)', eye: 'rgba(30, 0, 0, 0.8)' },
    glow: [[0, 'rgba(255, 240, 220, 1)'], [0.2, 'rgba(255, 110, 40, 0.85)'], [0.5, 'rgba(200, 10, 0, 0.32)'], [1, 'rgba(80, 0, 0, 0)']],
    accent: [[0, 'rgba(255, 252, 236, 1)'], [0.2, 'rgba(255, 150, 60, 0.9)'], [0.5, 'rgba(220, 30, 0, 0.38)'], [1, 'rgba(100, 0, 0, 0)']],
    // A ring of dark: the middle of the board stays readable under the pentagram.
    wash: [[0, 'rgba(30, 0, 0, 0.08)'], [0.6, 'rgba(36, 0, 0, 0.24)'], [0.88, 'rgba(18, 0, 0, 0.32)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.3,
    pen: 'rgb(255, 150, 90)',
    shockHalo: 'rgb(255, 30, 0)',
    shockCore: 'rgb(255, 220, 180)',
    reveal: 0.75,
    charge: 0.3,
    hold: 0.35,
    exit: 0.6,
    exitGap: 0.1,
    converge: 0,
    embers: 0,
    noCull: true,
    noCenterFlare: true,
    extra: purifyShock,
    layers: [
      { r: 1.02, spin: 0.035, dir: 1, a0: -Math.PI / 2, pens: [1.0, 0.93], reveal: [0, 0.5], draw: purifyOuter },
      { r: 0.98, spin: -0.012, dir: -1, a0: Math.PI / 2, pens: [0.9], reveal: [0.15, 0.75], upright: true, draw: purifyPentagram },
      { r: 0.36, spin: 0.04, dir: 1, a0: Math.PI / 2, pens: [0.34], reveal: [0.4, 0.95], upright: true, draw: purifyCore },
    ],
  },
  doom: {
    seed: 0xd00,
    passes: DOOM_MAGENTA_PASSES,
    ink: { mark: 'rgba(255, 200, 120, 0.95)', tint: 'rgba(255, 40, 180, 0.1)', eye: 'rgba(20, 0, 14, 0.9)' },
    glow: [[0, 'rgba(255, 240, 252, 1)'], [0.2, 'rgba(255, 110, 220, 0.85)'], [0.5, 'rgba(220, 0, 150, 0.32)'], [1, 'rgba(90, 0, 60, 0)']],
    accent: [[0, 'rgba(255, 250, 230, 1)'], [0.2, 'rgba(255, 180, 70, 0.9)'], [0.5, 'rgba(255, 80, 0, 0.38)'], [1, 'rgba(140, 20, 0, 0)']],
    wash: [[0, 'rgba(30, 0, 24, 0.62)'], [0.55, 'rgba(18, 0, 14, 0.52)'], [0.85, 'rgba(8, 0, 6, 0.26)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.3,
    pen: 'rgb(255, 150, 220)',
    shockHalo: 'rgb(255, 40, 190)',
    shockCore: 'rgb(255, 226, 190)',
    reveal: 0.9,
    charge: 0.45,
    hold: 0.5,
    exit: 0.8,
    exitGap: 0.14,
    converge: 6,
    embers: 8,
    extra: doomCracks,
    cullScale: 1.8,
    layers: [
      { r: 1.02, spin: 0.14, dir: 1, a0: -Math.PI / 2, pens: [0.98, 0.86], reveal: [0.05, 0.6], passes: DOOM_MOLTEN_PASSES, draw: doomOuter },
      { r: 0.76, spin: -0.3, dir: -1, a0: Math.PI / 2, pens: [0.72], reveal: [0.28, 0.8], draw: doomHeptagram },
      { r: 0.4, spin: 0, dir: 0, a0: 0, pens: [], reveal: [0.6, 1], draw: doomLock },
    ],
  },
  breath: {
    seed: 0xb4e,
    passes: BREATH_FLAME_PASSES,
    ink: { mark: 'rgba(220, 255, 230, 0.95)', tint: 'rgba(255, 110, 0, 0.12)', eye: 'rgba(4, 10, 2, 0.95)' },
    glow: [[0, 'rgba(255, 252, 236, 1)'], [0.2, 'rgba(255, 210, 100, 0.85)'], [0.5, 'rgba(255, 100, 0, 0.34)'], [1, 'rgba(160, 30, 0, 0)']],
    accent: [[0, 'rgba(255, 255, 240, 1)'], [0.2, 'rgba(255, 190, 60, 0.9)'], [0.5, 'rgba(255, 70, 0, 0.4)'], [1, 'rgba(150, 10, 0, 0)']],
    wash: [[0, 'rgba(50, 16, 0, 0.55)'], [0.55, 'rgba(28, 8, 0, 0.46)'], [0.85, 'rgba(10, 3, 0, 0.22)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.3,
    pen: 'rgb(255, 214, 120)',
    shockHalo: 'rgb(255, 120, 0)',
    shockCore: 'rgb(255, 246, 220)',
    reveal: 0.9,
    charge: 0.4,
    hold: 0.45,
    exit: 0.75,
    exitGap: 0.14,
    converge: 8,
    embers: 10,
    extra: breathJet,
    cullScale: 3.6,
    layers: [
      { r: 1.02, spin: 0.12, dir: 1, a0: -Math.PI / 2, pens: [0.98, 0.8], reveal: [0.05, 0.6], passes: BREATH_SCALE_PASSES, draw: breathScales },
      { r: 0.78, spin: -0.34, dir: -1, a0: Math.PI / 2, pens: [0.6], reveal: [0.25, 0.8], draw: breathTongues },
      { r: 0.44, spin: 0, dir: 0, a0: 0, pens: [], reveal: [0.6, 1], passes: BREATH_EYE_PASSES, draw: breathEye },
    ],
  },
  summon: {
    seed: 0x5a7,
    passes: SUMMON_PASSES,
    maxRes: 1.5,
    lineScale: 1.2,
    ground: true,
    groundAlpha: 0.85,
    ink: { mark: 'rgba(220, 255, 250, 0.95)', tint: 'rgba(0, 200, 180, 0.08)', eye: 'rgba(6, 0, 18, 0.88)' },
    glow: [[0, 'rgba(236, 255, 252, 1)'], [0.2, 'rgba(120, 255, 225, 0.85)'], [0.5, 'rgba(0, 200, 180, 0.3)'], [1, 'rgba(0, 60, 80, 0)']],
    accent: [[0, 'rgba(250, 240, 255, 1)'], [0.2, 'rgba(200, 140, 255, 0.9)'], [0.5, 'rgba(120, 40, 255, 0.36)'], [1, 'rgba(40, 0, 90, 0)']],
    // Dark at the rim, light in the middle, so the board under the circle stays readable.
    wash: [[0, 'rgba(10, 0, 30, 0.12)'], [0.6, 'rgba(12, 0, 36, 0.3)'], [0.88, 'rgba(6, 0, 20, 0.34)'], [1, 'rgba(0, 0, 0, 0)']],
    washScale: 2.3,
    pen: 'rgb(150, 255, 230)',
    shockHalo: 'rgb(0, 255, 200)',
    shockCore: 'rgb(236, 255, 250)',
    reveal: 0.8,
    charge: 0.35,
    hold: 0.9,
    exit: 0.8,
    exitGap: 0.12,
    converge: 18,
    embers: 14,
    noCull: true,
    extra: summonRift,
    layers: [
      { r: 1.02, spin: 0.05, dir: 1, a0: -Math.PI / 2, pens: [1.0, 0.92], reveal: [0, 0.55], draw: summonOuter },
      { r: 0.92, spin: -0.04, dir: -1, a0: -Math.PI / 2, pens: [0.85], reveal: [0.15, 0.75], upright: true, draw: summonHeptagram },
      { r: 0.38, spin: 0.9, dir: 1, a0: -Math.PI / 2, pens: [0.34], reveal: [0.4, 0.95], passes: SUMMON_RIFT_PASSES, draw: summonRiftArt },
    ],
  },
};

/* ---------------------------------------------------------------- art */

const artCache = new Map();
const glyphCache = new Map();

function targetRes(style) {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const res = Math.min(2.5, Math.max(1.25, Math.round(dpr * 1.25 * 4) / 4));
  return Math.min(res, style.maxRes ?? res);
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

function buildLayerSprite(style, layer, U, baseRes) {
  const pad = 0.12 * U + 10;
  const cssSize = (layer.r * U + pad) * 2;
  const res = Math.min(baseRes, MAX_SPRITE_PX / cssSize);
  const size = Math.ceil(cssSize * res);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  g.translate(size / 2, size / 2);
  g.scale(res, res);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  let glyphs = glyphCache.get(style.seed);
  if (!glyphs) {
    glyphs = makeGlyphs(64, style.seed);
    glyphCache.set(style.seed, glyphs);
  }
  const strokes = [];
  const fills = [];
  layer.draw({
    U,
    ink: style.ink,
    glyphs,
    stroke: (fn, w = 1) => strokes.push([fn, w]),
    fill: (fn, color) => fills.push([fn, color]),
  });
  for (const [fn, color] of fills) {
    g.beginPath();
    fn(g);
    g.fillStyle = color;
    g.fill();
  }
  const weight = LINE * (style.lineScale ?? 1);
  for (const [mult, color] of layer.passes ?? style.passes) {
    g.strokeStyle = color;
    for (const [fn, w] of strokes) {
      g.lineWidth = w * mult * weight;
      g.beginPath();
      fn(g);
      g.stroke();
    }
  }
  return { canvas, half: cssSize / 2 };
}

function artFor(styleId, size) {
  const style = STYLES[styleId];
  const res = targetRes(style);
  const key = `${styleId}:${size.toFixed(2)}:${res}`;
  let art = artCache.get(key);
  if (art) return art;
  const U = size * STEP;
  let shared = artCache.get(`${styleId}:glows`);
  if (!shared) {
    shared = {
      glow: radialSprite(style.glow),
      accent: radialSprite(style.accent),
      wash: style.wash ? radialSprite(style.wash, 256) : null,
    };
    artCache.set(`${styleId}:glows`, shared);
  }
  art = { ...shared, layers: style.layers.map((layer) => buildLayerSprite(style, layer, U, res)) };
  artCache.set(key, art);
  return art;
}

/** Build a style's rings ahead of its first cast so the cast frame doesn't pay for it. */
export function warmBossSigil(styleId, size) {
  if (typeof document === 'undefined' || !STYLES[styleId]) return;
  const run = () => artFor(styleId, size);
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 3000 });
  else setTimeout(run, 0);
}

/* ---------------------------------------------------------------- lifecycle */

const sigils = [];

function lifeOf(s) {
  const st = s.style;
  const last = s.impacts[s.impacts.length - 1];
  return last + st.hold + st.exit + st.exitGap * (st.layers.length - 1);
}

/**
 * @param {keyof typeof STYLES} styleId
 * @param {{ q?: number, r?: number, x?: number, y?: number, size: number, impacts: number[], chargeAt?: number, data?: object }} opts
 *   impacts: seconds from now. size: radius in hex steps.
 */
export function spawnBossSigil(styleId, opts) {
  const style = STYLES[styleId];
  if (!style || typeof document === 'undefined') return null;
  const world = opts.x != null ? { x: opts.x, y: opts.y } : axialToPixel(opts.q, opts.r);
  const size = opts.size;
  const s = {
    styleId,
    style,
    x: world.x,
    y: world.y,
    U: size * STEP,
    art: artFor(styleId, size),
    age: 0,
    spinClock: 0,
    phase: Math.random() * TAU,
    impacts: opts.impacts.slice().sort((a, b) => a - b),
    chargeAt: opts.chargeAt ?? null,
    data: opts.data || {},
    life: 0,
  };
  s.life = lifeOf(s);
  sigils.push(s);
  return s;
}

/** The live sigil of a style that has not started to unwind, if any. */
export function findOpenBossSigil(styleId) {
  for (let i = sigils.length - 1; i >= 0; i--) {
    const s = sigils[i];
    if (s.styleId !== styleId) continue;
    if (s.age < s.impacts[s.impacts.length - 1] + s.style.hold) return s;
  }
  return null;
}

/** Re-time a sigil's strikes (seconds from now), e.g. once the cast decides how many hits. */
export function retimeBossSigil(s, impactsFromNow) {
  s.impacts = impactsFromNow.map((d) => s.age + d).sort((a, b) => a - b);
  s.life = lifeOf(s);
}

/** Add one more strike (seconds from now) to a sigil that is still open. */
export function addBossSigilImpact(s, fromNow) {
  s.impacts.push(s.age + fromNow);
  s.impacts.sort((a, b) => a - b);
  s.life = lifeOf(s);
  return s.age + fromNow;
}

export function clearBossSigils() {
  sigils.length = 0;
}

export function bossSigilsActive() {
  return sigils.length > 0;
}

function revealWindow(s) {
  return Math.max(0.15, Math.min(s.style.reveal, s.impacts[0] * 0.85));
}

function chargeOf(s, t) {
  const first = s.impacts[0];
  const last = s.impacts[s.impacts.length - 1];
  const start = s.chargeAt != null ? s.chargeAt : Math.max(revealWindow(s) * 0.8, first - s.style.charge);
  if (t < start || t >= last) return 0;
  const end = s.chargeAt != null ? last : first;
  if (t >= end) return 0.7;
  return smooth((t - start) / Math.max(0.05, end - start));
}

function spinSpeed(s, t) {
  const last = s.impacts[s.impacts.length - 1];
  if (t >= last) return 0.5 + 2.3 * Math.exp(-(t - last) * 2.2);
  return 1 + 1.8 * chargeOf(s, t);
}

/** Advance on game time, alongside the boss's pending ignitions. */
export function tickBossSigils(deltaTime) {
  if (!sigils.length || !(deltaTime > 0)) return;
  const move = motionOf();
  for (let i = sigils.length - 1; i >= 0; i--) {
    const s = sigils[i];
    s.age += deltaTime;
    if (s.age >= s.life) {
      sigils.splice(i, 1);
      continue;
    }
    if (move) s.spinClock += deltaTime * spinSpeed(s, s.age);
  }
}

/* ---------------------------------------------------------------- paint */

function forEachVisible(renderer, fn) {
  for (const s of sigils) {
    const sx = s.x + renderer.offsetX;
    const sy = s.y + renderer.offsetY;
    if (!s.style.noCull && !renderer.isHexInViewport(sx, sy, s.U * (s.style.cullScale ?? 1.4))) continue;
    fn(s, sx, sy);
  }
}

function glow(ctx, sprite, x, y, size, alpha) {
  if (alpha <= 0.004 || size <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
}

function ringStrokeFor(ctx, style) {
  return (x, y, r, alpha, width) => {
    if (alpha <= 0.004 || r <= 0) return;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.globalAlpha = alpha * 0.35;
    ctx.strokeStyle = style.shockHalo;
    ctx.lineWidth = width * 4;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = style.shockCore;
    ctx.lineWidth = width;
    ctx.stroke();
  };
}

function flashOf(s, t) {
  let f = 0;
  for (const imp of s.impacts) {
    const since = t - imp;
    if (since >= 0 && since < 0.45) f = Math.max(f, (1 - since / 0.45) ** 2);
  }
  return f;
}

function layerStates(s, t, move) {
  const st = s.style;
  const W = revealWindow(s);
  const charge = chargeOf(s, t);
  const last = s.impacts[s.impacts.length - 1];
  let pulse = 0;
  for (const imp of s.impacts) if (t >= imp) pulse = Math.max(pulse, 0.05 * Math.exp(-(t - imp) * 6));
  const n = st.layers.length;
  const states = [];
  for (let i = 0; i < n; i++) {
    const L = st.layers[i];
    const p = clamp01((t - L.reveal[0] * W) / Math.max(0.01, (L.reveal[1] - L.reveal[0]) * W));
    const exitAt = last + st.hold + (n - 1 - i) * st.exitGap;
    const e = clamp01((t - exitAt) / st.exit);
    const fade = 1 - smooth(e);
    if (p <= 0 || fade <= 0.004) {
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
    const angle = L.spin === 0 ? 0 : (L.upright ? 0 : (i % 2 ? -1 : 1) * s.phase) + L.spin * s.spinClock;
    states.push({ L, sprite: s.art.layers[i], p, alpha, scale, angle, span });
  }
  return { states, W, charge };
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

/** Under the fires: the ground darkens; ground-drawn styles (Purify) put their rings here too. */
export function paintBossSigilGround(renderer) {
  if (!sigils.length) return;
  const ctx = renderer.ctx;
  const move = motionOf();
  ctx.save();
  forEachVisible(renderer, (s, sx, sy) => {
    const t = s.age;
    const st = s.style;
    const last = s.impacts[s.impacts.length - 1];
    const tailStart = last + st.hold * 0.6;
    const out = 1 - smooth(clamp01((t - tailStart) / Math.max(0.1, s.life - tailStart)));
    const a = easeOutCubic(clamp01(t / 0.35)) * out;
    if (s.art.wash && a > 0.01) {
      const d = s.U * st.washScale;
      ctx.globalAlpha = a;
      ctx.drawImage(s.art.wash, sx - d / 2, sy - d / 2, d, d);
    }
    if (st.ground) {
      const { states } = layerStates(s, t, move);
      ctx.globalCompositeOperation = 'source-over';
      for (const L of states) if (L) drawLayer(ctx, L, sx, sy, L.alpha * st.groundAlpha);
    }
  });
  ctx.restore();
}

/** Over the fires: the rings, pens, charge, flares, embers and each style's signature. */
export function paintBossSigils(renderer) {
  if (!sigils.length) return;
  const ctx = renderer.ctx;
  const move = motionOf();
  ctx.save();
  ctx.lineCap = 'round';
  forEachVisible(renderer, (s, sx, sy) => paintOne(ctx, s, sx, sy, move));
  ctx.restore();
}

function paintOne(ctx, s, sx, sy, move) {
  const st = s.style;
  const art = s.art;
  const t = s.age;
  const U = s.U;
  const { states, W, charge } = layerStates(s, t, move);
  const flash = flashOf(s, t);
  const first = s.impacts[0];
  const last = s.impacts[s.impacts.length - 1];
  const flicker = 0.5 + 0.5 * Math.sin(t * (16 + 34 * charge) + s.phase);
  const boost = charge * (0.2 + 0.32 * flicker) + flash * 0.9 + (t > first ? 0.07 : 0);

  if (!st.ground) {
    ctx.globalCompositeOperation = 'source-over';
    for (const L of states) if (L) drawLayer(ctx, L, sx, sy, L.alpha);
  }
  ctx.globalCompositeOperation = 'lighter';
  if (boost > 0.01) {
    const k = st.ground ? 0.55 : 1;
    for (const L of states) if (L) drawLayer(ctx, L, sx, sy, L.alpha * boost * k);
  }

  const ring = ringStrokeFor(ctx, st);
  const outer = states[0];
  const kit = {
    move,
    charge,
    reveal: W,
    outerFade: outer ? outer.alpha : 0,
    glow: (sprite, x, y, size, alpha) => glow(ctx, sprite, x, y, size, alpha),
    ring,
  };

  if (move) {
    for (const L of states) {
      if (!L || L.L.dir === 0 || L.p >= 1) continue;
      const head = L.L.a0 + L.L.dir * L.span + L.angle;
      const fadeHead = 1 - smooth(clamp01((L.p - 0.88) / 0.12));
      for (const pr of L.L.pens) {
        const rr = pr * U * L.scale;
        const hx = sx + Math.cos(head) * rr;
        const hy = sy + Math.sin(head) * rr;
        ctx.beginPath();
        ctx.arc(sx, sy, rr, head - L.L.dir * 0.55, head, L.L.dir < 0);
        ctx.globalAlpha = 0.5 * fadeHead;
        ctx.strokeStyle = st.pen;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        glow(ctx, art.glow, hx, hy, STEP * 0.62, fadeHead);
        glow(ctx, art.glow, hx, hy, STEP * 0.2, fadeHead);
      }
    }

    if (t < 0.7) {
      const open = clamp01(t / 0.35);
      if (!st.noCenterFlare) glow(ctx, art.glow, sx, sy, STEP * (0.25 + 1.3 * easeOutCubic(open)), 1 - 0.55 * open);
      const w = clamp01((t - 0.04) / 0.58);
      if (w > 0 && w < 1) ring(sx, sy, U * easeOutCubic(w), (1 - w) * 0.9, 2);
    }

    if (charge > 0 && st.converge) {
      const cStart = s.chargeAt != null ? s.chargeAt : first - st.charge;
      for (let i = 0; i < st.converge; i++) {
        const t0 = cStart + (i % 6) * 0.05 + Math.floor(i / 6) * ((first - cStart) / 4);
        const p = clamp01((t - t0) / 0.5);
        if (p <= 0 || p >= 1) continue;
        const a = s.phase + (i / st.converge) * TAU + p * 1.7;
        const rr = U * 0.72 * (1 - p * p);
        glow(ctx, art.glow, sx + Math.cos(a) * rr, sy + Math.sin(a) * rr, STEP * (0.26 - 0.1 * p), Math.sin(Math.PI * p));
      }
    }
    if (charge > 0 && !st.noCenterFlare) {
      glow(ctx, art.glow, sx, sy, Math.min(U * 0.9, STEP * (0.9 + 0.7 * charge)), charge * (0.45 + 0.35 * flicker));
    }

    if (st.embers && t > last + 0.4) {
      for (let i = 0; i < st.embers; i++) {
        const t0 = last + 0.45 + i * 0.075;
        const p = clamp01((t - t0) / 1.35);
        if (p <= 0 || p >= 1) continue;
        const a = s.phase * 0.7 + (i / st.embers) * TAU * 1.618;
        const rr = U * (0.66 + 0.3 * ((i * 7) % 5) / 4);
        const x = sx + Math.cos(a) * rr + Math.sin(p * 5 + i) * STEP * 0.08;
        const y = sy + Math.sin(a) * rr - p * STEP * 1.15;
        glow(ctx, i % 3 ? art.glow : art.accent, x, y, STEP * 0.2 * (1 - 0.5 * p), Math.sin(Math.PI * p) * 0.85);
      }
    }
  }

  if (st.extra) st.extra(ctx, s, sx, sy, t, kit);

  if (!st.noCenterFlare) {
    for (const imp of s.impacts) {
      const since = t - imp;
      if (since < 0 || since >= 0.8) continue;
      const f = clamp01(since / 0.6);
      const big = Math.min(U * 1.3, STEP * 3.8);
      glow(ctx, art.accent, sx, sy, big * (0.42 + 0.58 * easeOutCubic(f)), (1 - f) ** 1.5);
      const w = clamp01(since / 0.75);
      if (move && w < 1) ring(sx, sy, U * (0.35 + 0.85 * easeOutCubic(w)), (1 - w) * 0.85, 3 * (1 - w) + 0.6);
    }
  }

  ctx.globalCompositeOperation = 'source-over';
}
