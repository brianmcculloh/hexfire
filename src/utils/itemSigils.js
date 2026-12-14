/**
 * Item sigils — short seals under ordinary map spawns. Smaller than the boss circles and a
 * different language on purpose: hexagonal like the board, no runes, nothing spins up.
 *
 *   crate   Gilded Maw     gold hex jaw closing round a sapphire band
 *   chest   Crowned Maw    horned double frame, ruby studs, longer fangs
 *   vault   Infernal Maw   serrated frame, horn blades, two interlocking rows of fangs, the
 *                          ground cracking open around it
 *   sample  Crystal Bloom  a faceted crystal lattice with the sample tag's atom at its heart
 *
 * The mimic seals are stamped: the frame falls with the container and lands on its bounce,
 * the engraving burns outward from the impact, the jaws snap shut around the box, then the
 * brand cools and flakes away as embers. The sample's lattice crystallizes outward from the
 * dig hex and shatters into glints.
 *
 * Runs on real frame time, frozen while paused, so the stamp lands with the drop bounce.
 * Each layer is pre-rendered once per style; a frame is a few drawImage calls and glows.
 */

import { CONFIG } from '../config.js';
import { axialToPixel } from './hexMath.js';

const TAU = Math.PI * 2;
const COS30 = Math.sqrt(3) / 2;
const LINE = 1.15;
/** Pointy-top, matching the board. */
const HEX_ROT = Math.PI / 6;

/** Hex center spacing. Read lazily: systems import this module while config is still loading. */
const stepPx = () => CONFIG.HEX_RADIUS * Math.sqrt(3);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const smooth = (t) => t * t * (3 - 2 * t);
const easeOutBack = (t) => {
  const c = 1.9;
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

/* ---------------------------------------------------------------- shapes */

function vtx(i, r) {
  const a = HEX_ROT + (i * TAU) / 6;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

function hexPath(g, r, reverse = false) {
  for (let k = 0; k < 6; k++) {
    const [x, y] = vtx(reverse ? 6 - k : k, r);
    if (k === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

/** Flat-top hex (the hexagram's inner hexagon). */
function flatHexPath(g, r) {
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
}

function circle(g, r, x = 0, y = 0) {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, TAU);
}

function triangle(g, r, rot) {
  for (let i = 0; i < 3; i++) {
    const a = rot + (i * TAU) / 3;
    if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
}

/**
 * Fangs along each edge of a hex of circumradius r. dir 1 points them at the center
 * (an upper jaw closing in), -1 points them out (the lower jaw).
 */
function edgeFangs(g, r, perEdge, depth, width, dir = 1, inset = 0.1) {
  for (let e = 0; e < 6; e++) {
    const [ax, ay] = vtx(e, r);
    const [bx, by] = vtx(e + 1, r);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const ml = Math.hypot(mx, my);
    const nx = (-mx / ml) * dir;
    const ny = (-my / ml) * dir;
    const ex = bx - ax;
    const ey = by - ay;
    const slot = (1 - 2 * inset) / perEdge;
    for (let k = 0; k < perEdge; k++) {
      const um = inset + slot * (k + 0.5);
      const hw = (slot * width) / 2;
      const b0x = ax + ex * (um - hw);
      const b0y = ay + ey * (um - hw);
      const b1x = ax + ex * (um + hw);
      const b1y = ay + ey * (um + hw);
      const tx = ax + ex * um + nx * depth;
      const ty = ay + ey * um + ny * depth;
      g.moveTo(b0x, b0y);
      g.quadraticCurveTo(b0x + nx * depth * 0.55, b0y + ny * depth * 0.55, tx, ty);
      g.quadraticCurveTo(b1x + nx * depth * 0.55, b1y + ny * depth * 0.55, b1x, b1y);
      g.closePath();
    }
  }
}

/** A curved horn out of each hex corner. `half` is the base half-width in radians. */
function vertexHorns(g, r0, r1, half, curl) {
  for (let i = 0; i < 6; i++) {
    const a = HEX_ROT + (i * TAU) / 6;
    const p = (r, da) => [Math.cos(a + da) * r, Math.sin(a + da) * r];
    const b0 = p(r0, -half);
    const b1 = p(r0, half);
    const tip = p(r1, curl);
    const c0 = p(r0 + (r1 - r0) * 0.62, -half * 0.5 + curl * 0.25);
    const c1 = p(r0 + (r1 - r0) * 0.42, half * 0.95 + curl * 0.7);
    g.moveTo(b0[0], b0[1]);
    g.quadraticCurveTo(c0[0], c0[1], tip[0], tip[1]);
    g.quadraticCurveTo(c1[0], c1[1], b1[0], b1[1]);
    g.closePath();
  }
}

/** Hex outline with outward saw teeth along every edge. */
function serratedHexPath(g, r, perEdge, h) {
  let first = true;
  for (let e = 0; e < 6; e++) {
    const [ax, ay] = vtx(e, r);
    const [bx, by] = vtx(e + 1, r);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const ml = Math.hypot(mx, my);
    const nx = mx / ml;
    const ny = my / ml;
    for (let k = 0; k < perEdge; k++) {
      const u0 = k / perEdge;
      const um = (k + 0.5) / perEdge;
      const x0 = ax + (bx - ax) * u0;
      const y0 = ay + (by - ay) * u0;
      if (first) {
        g.moveTo(x0, y0);
        first = false;
      } else {
        g.lineTo(x0, y0);
      }
      g.lineTo(ax + (bx - ax) * um + nx * h, ay + (by - ay) * um + ny * h);
    }
  }
  g.closePath();
}

/** A rhombus gem on each edge midpoint, `rm` from the center, long axis pointing out. */
function edgeGems(g, rm, len, wid) {
  for (let e = 0; e < 6; e++) {
    const a = HEX_ROT + ((e + 0.5) * TAU) / 6;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const cx = c * rm;
    const cy = s * rm;
    g.moveTo(cx + c * len, cy + s * len);
    g.lineTo(cx - s * wid, cy + c * wid);
    g.lineTo(cx - c * len, cy - s * len);
    g.lineTo(cx + s * wid, cy - c * wid);
    g.closePath();
  }
}

/** Studs along each edge of a hex of circumradius r, at the given edge fractions. */
function edgeStuds(g, r, at, dot) {
  for (let e = 0; e < 6; e++) {
    const [ax, ay] = vtx(e, r);
    const [bx, by] = vtx(e + 1, r);
    for (const u of at) circle(g, dot, ax + (bx - ax) * u, ay + (by - ay) * u);
  }
}

function vertexStuds(g, r, dot) {
  for (let i = 0; i < 6; i++) {
    const [x, y] = vtx(i, r);
    circle(g, dot, x, y);
  }
}

/** An elongated hexagonal crystal from r0 to r1 along angle a, with its ridge. */
function shard(g, a, r0, r1, w) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const P = (r, o) => [c * r - s * o, s * r + c * o];
  const L = r1 - r0;
  const pts = [P(r0, 0), P(r0 + L * 0.22, w), P(r0 + L * 0.74, w), P(r1, 0), P(r0 + L * 0.74, -w), P(r0 + L * 0.22, -w)];
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}

function shardRidges(g, a, r0, r1) {
  g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
  g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
}

/* ---------------------------------------------------------------- designs */

const GOLD_CORE = [
  [2.8, 'rgba(26, 10, 0, 0.86)'],
  [1.8, 'rgba(255, 200, 66, 0.97)'],
  [0.8, 'rgba(255, 247, 200, 1)'],
];

const BONE = [
  [4.2, 'rgba(255, 140, 50, 0.13)'],
  [2.6, 'rgba(24, 8, 0, 0.88)'],
  [1.5, 'rgba(246, 232, 200, 0.98)'],
  [0.55, 'rgba(255, 255, 248, 1)'],
];

function crateFrame({ U, stroke, fill, ink }) {
  fill((g) => {
    hexPath(g, 0.97 * U);
    hexPath(g, 0.84 * U, true);
  }, ink.band);
  stroke((g) => hexPath(g, 0.97 * U), 1.3);
  stroke((g) => hexPath(g, 0.84 * U), 1);
  // Plank seams across the band.
  stroke((g) => {
    for (let e = 0; e < 6; e++) {
      const [ax, ay] = vtx(e, 0.97 * U);
      const [bx, by] = vtx(e + 1, 0.97 * U);
      const [cx, cy] = vtx(e, 0.84 * U);
      const [dx, dy] = vtx(e + 1, 0.84 * U);
      for (const u of [0.34, 0.66]) {
        g.moveTo(ax + (bx - ax) * u, ay + (by - ay) * u);
        g.lineTo(cx + (dx - cx) * u, cy + (dy - cy) * u);
      }
    }
  }, 0.65);
  const rivets = (g) => vertexStuds(g, 0.905 * U, 0.032 * U);
  fill(rivets, ink.mark);
  stroke(rivets, 0.6);
}

function crateJaw({ U, stroke, fill, ink }) {
  const fangs = (g) => edgeFangs(g, 0.84 * U, 3, 0.2 * U, 0.6, 1);
  fill(fangs, ink.bone);
  stroke(fangs, 0.75);
}

function chestFrame({ U, stroke, fill, ink }) {
  const horns = (g) => vertexHorns(g, 0.9 * U, 1.17 * U, 0.1, 0.16);
  fill(horns, ink.horn);
  stroke(horns, 0.9);
  fill((g) => {
    hexPath(g, 0.9 * U);
    hexPath(g, 0.76 * U, true);
  }, ink.band);
  stroke((g) => hexPath(g, 0.9 * U), 1.4);
  stroke((g) => hexPath(g, 0.76 * U), 1);
  stroke((g) => hexPath(g, 0.95 * U), 0.45);
  const gems = (g) => edgeGems(g, 0.83 * U * COS30, 0.085 * U, 0.05 * U);
  fill(gems, ink.gem);
  stroke(gems, 0.6);
  const studs = (g) => edgeStuds(g, 0.83 * U, [0.2, 0.8], 0.02 * U);
  fill(studs, ink.mark);
  stroke(studs, 0.5);
}

function chestJaw({ U, stroke, fill, ink }) {
  const fangs = (g) => edgeFangs(g, 0.76 * U, 4, 0.22 * U, 0.7, 1);
  fill(fangs, ink.bone);
  stroke(fangs, 0.75);
}

function vaultFrame({ U, stroke, fill, ink }) {
  const blades = (g) => vertexHorns(g, 0.84 * U, 1.07 * U, 0.11, 0.22);
  fill(blades, ink.horn);
  stroke(blades, 1);
  fill((g) => {
    serratedHexPath(g, 0.86 * U, 5, 0.055 * U);
    hexPath(g, 0.72 * U, true);
  }, ink.band);
  stroke((g) => serratedHexPath(g, 0.86 * U, 5, 0.055 * U), 1.25);
  stroke((g) => hexPath(g, 0.72 * U), 1.15);
  stroke((g) => hexPath(g, 0.79 * U), 0.5);
  const gems = (g) => edgeGems(g, 0.79 * U * COS30, 0.062 * U, 0.038 * U);
  fill(gems, ink.gem);
  stroke(gems, 0.6);
  const rivets = (g) => vertexStuds(g, 0.79 * U, 0.03 * U);
  fill(rivets, ink.mark);
  stroke(rivets, 0.7);
}

function vaultJaw({ U, stroke, fill, ink }) {
  const fangs = (g) => edgeFangs(g, 0.72 * U, 4, 0.22 * U, 0.8, 1);
  fill(fangs, ink.bone);
  stroke(fangs, 0.8);
}

function vaultLowerJaw({ U, stroke, fill, ink }) {
  const fangs = (g) => edgeFangs(g, 0.4 * U, 3, 0.13 * U, 0.7, -1, 0.14);
  fill(fangs, ink.bone);
  stroke(fangs, 0.7);
  stroke((g) => hexPath(g, 0.4 * U), 0.8);
}

const CRYSTAL = [
  [8, 'rgba(40, 160, 255, 0.10)'],
  [4.4, 'rgba(60, 180, 255, 0.2)'],
  [3, 'rgba(0, 10, 30, 0.8)'],
  [2, 'rgba(120, 214, 255, 0.97)'],
  [0.9, 'rgba(236, 250, 255, 1)'],
];

const AMBER = [
  [6, 'rgba(255, 170, 60, 0.12)'],
  [2.6, 'rgba(30, 14, 0, 0.85)'],
  [1.6, 'rgba(255, 198, 112, 0.97)'],
  [0.6, 'rgba(255, 244, 214, 1)'],
];

function sampleFrame({ U, stroke, fill, ink }) {
  fill((g) => {
    hexPath(g, 0.94 * U);
    hexPath(g, 0.8 * U, true);
  }, ink.band);
  stroke((g) => hexPath(g, 0.94 * U), 1.2);
  stroke((g) => hexPath(g, 0.8 * U), 0.9);
  // Bevel facets: corner to corner, and a notch on each edge.
  stroke((g) => {
    for (let i = 0; i < 6; i++) {
      const [ox, oy] = vtx(i, 0.94 * U);
      const [ix, iy] = vtx(i, 0.8 * U);
      g.moveTo(ox, oy);
      g.lineTo(ix, iy);
      const a = HEX_ROT + ((i + 0.5) * TAU) / 6;
      g.moveTo(Math.cos(a) * 0.94 * U * COS30, Math.sin(a) * 0.94 * U * COS30);
      g.lineTo(Math.cos(a) * 0.87 * U * COS30, Math.sin(a) * 0.87 * U * COS30);
    }
  }, 0.6);
}

function sampleShards({ U, stroke, fill, ink }) {
  const crystals = (g) => {
    for (let i = 0; i < 6; i++) {
      const a = HEX_ROT + (i * TAU) / 6;
      shard(g, a, 0.9 * U, 1.16 * U, 0.05 * U);
      const m = a + TAU / 12;
      shard(g, m, 0.84 * U, 1.0 * U, 0.032 * U);
    }
  };
  fill(crystals, ink.crystal);
  stroke(crystals, 0.85);
  stroke((g) => {
    for (let i = 0; i < 6; i++) {
      const a = HEX_ROT + (i * TAU) / 6;
      shardRidges(g, a, 0.9 * U, 1.16 * U);
      shardRidges(g, a + TAU / 12, 0.84 * U, 1.0 * U);
    }
  }, 0.45);
}

function sampleLattice({ U, stroke, fill, ink }) {
  stroke((g) => {
    triangle(g, 0.74 * U, -Math.PI / 2);
    triangle(g, 0.74 * U, Math.PI / 2);
  }, 1);
  stroke((g) => flatHexPath(g, (0.74 * U) / Math.sqrt(3)), 0.7);
  stroke((g) => {
    const r = (0.74 * U) / Math.sqrt(3);
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      g.moveTo(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  }, 0.5);
  const nodes = (g) => {
    for (let i = 0; i < 6; i++) {
      const a = HEX_ROT + (i * TAU) / 6;
      circle(g, 0.026 * U, Math.cos(a) * 0.74 * U, Math.sin(a) * 0.74 * U);
    }
  };
  fill(nodes, ink.node);
  stroke(nodes, 0.6);
}

/** The atom on the sample's tag: three orbits round a nucleus. The electrons are live. */
function sampleAtom({ U, stroke, fill, ink }) {
  stroke((g) => {
    for (const a of ATOM_ORBITS) {
      g.save();
      g.rotate(a);
      g.moveTo(ATOM_A * U, 0);
      g.ellipse(0, 0, ATOM_A * U, ATOM_B * U, 0, 0, TAU);
      g.restore();
    }
  }, 0.85);
  const nucleus = (g) => circle(g, 0.055 * U);
  fill(nucleus, ink.node);
  stroke(nucleus, 0.8);
}

const ATOM_A = 0.3;
const ATOM_B = 0.105;
const ATOM_ORBITS = [Math.PI / 2, Math.PI / 2 + Math.PI / 3, Math.PI / 2 - Math.PI / 3];

/* ---------------------------------------------------------------- styles */

/**
 * Times are seconds of the sigil's own age. `land` is when the container hits the ground
 * (renderer.getMapSpawnLandDropYOffsetMs falls for 240 ms). `snaps` are jaw snaps, from land.
 */
const STYLES = {
  crate: {
    size: 0.9,
    land: 0.24,
    burn: 0.38,
    snaps: [0.36],
    cool: 1.05,
    life: 1.75,
    passes: [[7, 'rgba(70, 130, 255, 0.12)'], [4, 'rgba(255, 170, 40, 0.18)'], ...GOLD_CORE],
    ink: {
      band: 'rgba(40, 90, 230, 0.3)',
      mark: 'rgba(255, 214, 110, 0.95)',
      bone: 'rgba(240, 226, 190, 0.6)',
    },
    glow: [[0, 'rgba(255, 250, 230, 1)'], [0.2, 'rgba(255, 214, 110, 0.85)'], [0.5, 'rgba(255, 150, 40, 0.3)'], [1, 'rgba(120, 40, 0, 0)']],
    accent: [[0, 'rgba(235, 245, 255, 1)'], [0.2, 'rgba(120, 170, 255, 0.85)'], [0.5, 'rgba(50, 90, 255, 0.3)'], [1, 'rgba(10, 20, 120, 0)']],
    wash: [[0, 'rgba(4, 10, 40, 0.5)'], [0.6, 'rgba(2, 6, 26, 0.36)'], [1, 'rgba(0, 0, 0, 0)']],
    washAlpha: 0.45,
    front: 'rgb(255, 200, 90)',
    shockHalo: 'rgb(90, 140, 255)',
    shockCore: 'rgb(255, 238, 190)',
    shocks: 1,
    flash: 0.5,
    spark: 'rgb(255, 214, 120)',
    sparks: 10,
    embers: 8,
    layers: [
      { r: 1.0, role: 'frame', draw: crateFrame },
      { r: 0.86, role: 'jaw', passes: BONE, draw: crateJaw },
    ],
  },
  chest: {
    size: 1.1,
    land: 0.24,
    burn: 0.42,
    snaps: [0.32, 0.66],
    cool: 1.35,
    life: 2.15,
    passes: [[7, 'rgba(255, 50, 50, 0.12)'], [4, 'rgba(255, 150, 30, 0.2)'], ...GOLD_CORE],
    ink: {
      band: 'rgba(16, 150, 160, 0.46)',
      mark: 'rgba(255, 214, 110, 0.95)',
      horn: 'rgba(255, 190, 60, 0.5)',
      gem: 'rgba(255, 40, 70, 0.92)',
      bone: 'rgba(240, 226, 190, 0.6)',
    },
    glow: [[0, 'rgba(255, 250, 230, 1)'], [0.2, 'rgba(255, 200, 90, 0.85)'], [0.5, 'rgba(255, 110, 20, 0.32)'], [1, 'rgba(130, 30, 0, 0)']],
    accent: [[0, 'rgba(255, 240, 236, 1)'], [0.2, 'rgba(255, 110, 110, 0.85)'], [0.5, 'rgba(230, 20, 40, 0.32)'], [1, 'rgba(90, 0, 10, 0)']],
    wash: [[0, 'rgba(30, 2, 4, 0.58)'], [0.6, 'rgba(18, 2, 4, 0.42)'], [1, 'rgba(0, 0, 0, 0)']],
    washAlpha: 0.65,
    front: 'rgb(255, 150, 60)',
    shockHalo: 'rgb(255, 50, 60)',
    shockCore: 'rgb(255, 232, 190)',
    shocks: 1,
    flash: 0.7,
    spark: 'rgb(255, 170, 80)',
    sparks: 14,
    embers: 12,
    layers: [
      { r: 1.2, role: 'frame', draw: chestFrame },
      { r: 0.78, role: 'jaw', passes: BONE, draw: chestJaw },
    ],
  },
  vault: {
    size: 1.35,
    land: 0.24,
    burn: 0.46,
    snaps: [0.3, 0.62, 0.94],
    cool: 1.75,
    life: 2.65,
    passes: [[8, 'rgba(255, 20, 90, 0.14)'], [4.4, 'rgba(255, 60, 20, 0.22)'], ...GOLD_CORE],
    ink: {
      band: 'rgba(150, 0, 30, 0.4)',
      mark: 'rgba(255, 214, 110, 0.95)',
      horn: 'rgba(255, 170, 50, 0.34)',
      gem: 'rgba(255, 40, 160, 0.92)',
      bone: 'rgba(240, 222, 186, 0.62)',
    },
    glow: [[0, 'rgba(255, 246, 226, 1)'], [0.2, 'rgba(255, 170, 70, 0.85)'], [0.5, 'rgba(255, 50, 10, 0.34)'], [1, 'rgba(110, 0, 0, 0)']],
    accent: [[0, 'rgba(255, 236, 250, 1)'], [0.2, 'rgba(255, 90, 200, 0.85)'], [0.5, 'rgba(220, 10, 120, 0.34)'], [1, 'rgba(80, 0, 40, 0)']],
    wash: [[0, 'rgba(36, 0, 6, 0.72)'], [0.55, 'rgba(22, 0, 4, 0.56)'], [0.85, 'rgba(8, 0, 2, 0.26)'], [1, 'rgba(0, 0, 0, 0)']],
    washAlpha: 0.9,
    front: 'rgb(255, 90, 40)',
    shockHalo: 'rgb(255, 20, 110)',
    shockCore: 'rgb(255, 220, 180)',
    shocks: 2,
    flash: 0.9,
    spark: 'rgb(255, 140, 60)',
    sparks: 22,
    embers: 18,
    cracks: { count: 6, from: 1.0, to: 1.75, halo: 'rgb(255, 30, 120)', core: 'rgb(255, 200, 130)' },
    layers: [
      { r: 1.1, role: 'frame', draw: vaultFrame },
      { r: 0.74, role: 'jaw', passes: BONE, draw: vaultJaw },
      { r: 0.56, role: 'lowerJaw', passes: BONE, draw: vaultLowerJaw },
    ],
  },
  sample: {
    size: 1.0,
    land: 0,
    burn: 0.55,
    snaps: [],
    cool: 1.55,
    life: 2.35,
    crystal: true,
    passes: CRYSTAL,
    ink: {
      band: 'rgba(60, 170, 255, 0.16)',
      crystal: 'rgba(120, 210, 255, 0.34)',
      node: 'rgba(255, 214, 140, 0.95)',
    },
    glow: [[0, 'rgba(240, 252, 255, 1)'], [0.2, 'rgba(140, 220, 255, 0.85)'], [0.5, 'rgba(40, 140, 255, 0.3)'], [1, 'rgba(0, 40, 120, 0)']],
    accent: [[0, 'rgba(255, 250, 236, 1)'], [0.2, 'rgba(255, 210, 130, 0.85)'], [0.5, 'rgba(255, 150, 40, 0.3)'], [1, 'rgba(120, 50, 0, 0)']],
    wash: [[0, 'rgba(0, 16, 40, 0.42)'], [0.6, 'rgba(0, 10, 28, 0.3)'], [1, 'rgba(0, 0, 0, 0)']],
    washAlpha: 0.6,
    front: 'rgb(150, 225, 255)',
    shockHalo: 'rgb(60, 170, 255)',
    shockCore: 'rgb(236, 250, 255)',
    shocks: 1,
    flash: 0.55,
    sparks: 0,
    embers: 0,
    glints: 14,
    layers: [
      { r: 1.0, role: 'frame', draw: sampleFrame },
      { r: 1.2, role: 'shards', draw: sampleShards },
      { r: 0.8, role: 'lattice', draw: sampleLattice },
      { r: 0.4, role: 'atom', air: true, passes: AMBER, draw: sampleAtom },
    ],
  },
};

/* ---------------------------------------------------------------- art */

const artCache = new Map();

function targetRes() {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(2.5, Math.max(1.25, Math.round(dpr * 1.25 * 4) / 4));
}

function radialSprite(stops, size = 96) {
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

function buildLayerSprite(style, layer, U, res) {
  const pad = 0.1 * U + 12;
  const cssSize = (layer.r * U + pad) * 2;
  const size = Math.ceil(cssSize * res);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  g.translate(size / 2, size / 2);
  g.scale(res, res);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const strokes = [];
  const fills = [];
  layer.draw({
    U,
    ink: style.ink,
    stroke: (fn, w = 1) => strokes.push([fn, w]),
    fill: (fn, color) => fills.push([fn, color]),
  });
  for (const [fn, color] of fills) {
    g.beginPath();
    fn(g);
    g.fillStyle = color;
    g.fill();
  }
  for (const [mult, color] of layer.passes ?? style.passes) {
    g.strokeStyle = color;
    for (const [fn, w] of strokes) {
      g.lineWidth = w * mult * LINE;
      g.beginPath();
      fn(g);
      g.stroke();
    }
  }
  return { canvas, half: cssSize / 2 };
}

function artFor(styleId) {
  const style = STYLES[styleId];
  const res = targetRes();
  const key = `${styleId}:${res}`;
  let art = artCache.get(key);
  if (art) return art;
  const U = style.size * stepPx();
  art = {
    glow: radialSprite(style.glow),
    accent: radialSprite(style.accent),
    wash: radialSprite(style.wash, 192),
    layers: style.layers.map((layer) => buildLayerSprite(style, layer, U, res)),
  };
  artCache.set(key, art);
  return art;
}

/** Bake every style while idle so the first spawn of each doesn't pay for it. */
export function warmItemSigils() {
  if (typeof document === 'undefined') return;
  const ids = Object.keys(STYLES);
  const step = () => {
    const id = ids.shift();
    if (!id) return;
    artFor(id);
    if (ids.length) schedule(step);
  };
  const schedule = (fn) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout: 4000 });
    else setTimeout(fn, 50);
  };
  schedule(step);
}

/* ---------------------------------------------------------------- lifecycle */

const sigils = [];

/**
 * Stamp a seal under a fresh spawn.
 * @param {'crate'|'chest'|'vault'|'sample'} styleId
 * @param {number} q
 * @param {number} r
 */
export function spawnItemSigil(styleId, q, r) {
  const style = STYLES[styleId];
  if (!style || typeof document === 'undefined') return null;
  for (let i = sigils.length - 1; i >= 0; i--) {
    if (sigils[i].q === q && sigils[i].r === r) sigils.splice(i, 1);
  }
  const world = axialToPixel(q, r);
  const seed = ((q * 73856093) ^ (r * 19349663) ^ (Date.now() & 0xffff)) >>> 0;
  const s = {
    styleId,
    style,
    q,
    r,
    x: world.x,
    y: world.y,
    U: style.size * stepPx(),
    art: artFor(styleId),
    age: 0,
    seed,
    sparks: null,
    embers: null,
    cracks: null,
    glints: null,
  };
  sigils.push(s);
  return s;
}

export function tickItemSigils(deltaTime) {
  if (!sigils.length || !(deltaTime > 0)) return;
  const dt = Math.min(deltaTime, 0.1);
  for (let i = sigils.length - 1; i >= 0; i--) {
    const s = sigils[i];
    s.age += dt;
    if (s.age >= s.style.life) sigils.splice(i, 1);
  }
}

/** @param {string[]} [styleIds] Only these styles; all when omitted. */
export function clearItemSigils(styleIds) {
  if (!styleIds) {
    sigils.length = 0;
    return;
  }
  for (let i = sigils.length - 1; i >= 0; i--) {
    if (styleIds.includes(sigils[i].styleId)) sigils.splice(i, 1);
  }
}

export function itemSigilsActive() {
  return sigils.length > 0;
}

/* ---------------------------------------------------------------- timeline */

/** Jaw opening offset: the jaw gapes just before each snap and bites past shut after it. */
function jawOffset(since, snaps) {
  let v = 0;
  for (const ts of snaps) {
    const d = since - ts;
    if (d > -0.2 && d < 0) v += 0.12 * smooth((d + 0.2) / 0.2);
    else if (d >= 0 && d < 0.3) v -= 0.05 * Math.sin((d / 0.3) * Math.PI) * (1 - d / 0.3);
  }
  return v;
}

function stateOf(s, move) {
  const st = s.style;
  const t = s.age;
  const since = t - st.land;
  const cool = smooth(clamp01((t - st.cool) / (st.life - st.cool)));
  const fade = 1 - cool;
  const scale = 1 - 0.035 * cool;
  const reveal = since < 0 ? 0 : move ? easeOutCubic(clamp01(since / st.burn)) : 1;
  let boost = 0;
  if (since >= 0) {
    boost += Math.exp(-since * 4.5);
    for (const ts of st.snaps) {
      const d = since - ts;
      if (d >= 0) boost += 0.55 * Math.exp(-d * 10);
    }
  }
  const wobble = since >= 0 && move ? 1 - 0.05 * Math.exp(-since * 9) * Math.cos(since * 28) : 1;
  return { t, since, fade, scale, reveal, boost: Math.min(1.2, boost) * fade, wobble, jaw: move ? jawOffset(since, st.snaps) : 0 };
}

function layerScale(L, s, k, move) {
  switch (L.role) {
    case 'jaw':
      return k.scale * (1 + k.jaw);
    case 'lowerJaw':
      return k.scale * (1 - k.jaw * 0.8);
    case 'shards': {
      if (!move) return k.scale;
      const p = clamp01((k.since - s.style.burn * 0.35) / 0.4);
      return k.scale * (0.55 + 0.45 * easeOutBack(p));
    }
    case 'atom':
      return k.scale * (move ? 0.7 + 0.3 * easeOutBack(clamp01((k.since - 0.12) / 0.45)) : 1);
    default:
      return k.scale * k.wobble;
  }
}

/* ---------------------------------------------------------------- paint */

function forEachVisible(renderer, fn) {
  for (const s of sigils) {
    const sx = s.x + renderer.offsetX;
    const sy = s.y + renderer.offsetY;
    if (!renderer.isHexInViewport(sx, sy, s.U * 2)) continue;
    fn(s, sx, sy);
  }
}

function glow(ctx, sprite, x, y, size, alpha) {
  if (alpha <= 0.004 || size <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
}

function drawSprite(ctx, sprite, x, y, scale, alpha) {
  if (alpha <= 0.004 || scale <= 0) return;
  const h = sprite.half * scale;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(sprite.canvas, x - h, y - h, h * 2, h * 2);
}

function strokeHex(ctx, x, y, r, halo, core, alpha, width) {
  if (alpha <= 0.004 || r <= 0) return;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const [vx, vy] = vtx(i, r);
    if (i === 0) ctx.moveTo(x + vx, y + vy);
    else ctx.lineTo(x + vx, y + vy);
  }
  ctx.closePath();
  ctx.globalAlpha = Math.min(1, alpha * 0.35);
  ctx.strokeStyle = halo;
  ctx.lineWidth = width * 4;
  ctx.stroke();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.strokeStyle = core;
  ctx.lineWidth = width;
  ctx.stroke();
}

function clipHex(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const [vx, vy] = vtx(i, r);
    if (i === 0) ctx.moveTo(x + vx, y + vy);
    else ctx.lineTo(x + vx, y + vy);
  }
  ctx.closePath();
  ctx.clip();
}

/**
 * On the ground, over the fires and under towers and items: the darkened ground, the seal
 * and its engraving burning in, the cracks.
 */
export function paintItemSigilGround(renderer) {
  if (!sigils.length) return;
  const ctx = renderer.ctx;
  const move = motionOf();
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  forEachVisible(renderer, (s, sx, sy) => paintGround(ctx, s, sx, sy, move));
  ctx.restore();
}

function paintGround(ctx, s, sx, sy, move) {
  const st = s.style;
  const art = s.art;
  const U = s.U;
  const k = stateOf(s, move);

  ctx.globalCompositeOperation = 'source-over';
  const washIn = st.land > 0 ? clamp01(k.t / (st.land + 0.15)) : clamp01(k.t / 0.3);
  const wa = st.washAlpha * smooth(washIn) * k.fade;
  if (wa > 0.01) {
    const d = U * 2.5;
    ctx.globalAlpha = wa;
    ctx.drawImage(art.wash, sx - d / 2, sy - d / 2, d, d);
  }

  // The frame falls with the container, a shadow that hardens as it nears the ground.
  if (k.since < 0) {
    if (!move) return;
    const u = clamp01(k.t / st.land);
    const frame = art.layers[0];
    drawSprite(ctx, frame, sx, sy, 1 + 0.6 * (1 - u * u), 0.6 * u * u);
    return;
  }

  if (st.cracks) paintCracks(ctx, s, sx, sy, k);

  const clipped = k.reveal < 1;
  const clipR = U * 1.32 * k.reveal;
  const drawLayers = (alphaMul, mode) => {
    for (let i = 0; i < st.layers.length; i++) {
      const L = st.layers[i];
      if (L.air) continue;
      const revealed = L.role === 'frame' && !st.crystal;
      if (clipped && !revealed) {
        ctx.save();
        clipHex(ctx, sx, sy, clipR);
        ctx.globalCompositeOperation = mode;
        drawSprite(ctx, art.layers[i], sx, sy, layerScale(L, s, k, move), alphaMul);
        ctx.restore();
      } else {
        ctx.globalCompositeOperation = mode;
        drawSprite(ctx, art.layers[i], sx, sy, layerScale(L, s, k, move), alphaMul);
      }
    }
  };
  drawLayers(k.fade, 'source-over');
  if (k.boost > 0.01) drawLayers(k.boost * 0.85, 'lighter');

  ctx.globalCompositeOperation = 'lighter';
  if (clipped && move) {
    strokeHex(ctx, sx, sy, clipR * 0.97, st.front, 'rgb(255, 250, 235)', (1 - k.reveal) * 0.9 * k.fade, 1.6);
  }
  if (st.crystal && move) paintShimmer(ctx, s, sx, sy, k);
  ctx.globalCompositeOperation = 'source-over';
}

/** Molten cracks split the ground out from the blade tips, flaring with every snap. */
function paintCracks(ctx, s, sx, sy, k) {
  const c = s.style.cracks;
  const U = s.U;
  const SEGS = 5;
  if (!s.cracks) {
    const rand = mulberry32(s.seed + 7);
    s.cracks = [];
    for (let i = 0; i < c.count; i++) {
      let a = HEX_ROT + (i * TAU) / 6 + 0.22 + (rand() - 0.5) * 0.2;
      const pts = [];
      for (let j = 0; j <= SEGS; j++) {
        const r = c.from + (c.to - c.from) * (j / SEGS) * (0.8 + rand() * 0.25);
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
        a += (rand() - 0.5) * 0.3;
      }
      s.cracks.push(pts);
    }
  }
  const grow = easeOutCubic(clamp01(k.since / 0.34));
  if (grow <= 0 || k.fade <= 0.01) return;
  const reach = grow * SEGS;
  ctx.beginPath();
  for (const pts of s.cracks) {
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
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.55 * k.fade;
  ctx.strokeStyle = 'rgb(16, 2, 4)';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  const heat = (0.45 + 0.6 * k.boost) * k.fade;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, heat * 0.45);
  ctx.strokeStyle = c.halo;
  ctx.lineWidth = 4 + 3 * k.boost;
  ctx.stroke();
  ctx.globalAlpha = Math.min(1, heat);
  ctx.strokeStyle = c.core;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
}

/** A prismatic band sweeps across the lattice once it has grown in. */
function paintShimmer(ctx, s, sx, sy, k) {
  const p = (k.since - 0.5) / 0.6;
  if (p <= 0 || p >= 1) return;
  const U = s.U;
  const ang = -Math.PI / 3;
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const d = U * (-1.25 + 2.5 * p);
  const w = U * 0.16;
  const L = U * 1.5;
  const cx = sx + dx * d;
  const cy = sy + dy * d;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - dx * w - dy * L, cy - dy * w + dx * L);
  ctx.lineTo(cx + dx * w - dy * L, cy + dy * w + dx * L);
  ctx.lineTo(cx + dx * w + dy * L, cy + dy * w - dx * L);
  ctx.lineTo(cx - dx * w + dy * L, cy - dy * w - dx * L);
  ctx.closePath();
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  const a = Math.sin(Math.PI * p) * 0.9 * k.fade;
  for (let i = 0; i < s.style.layers.length; i++) {
    const L2 = s.style.layers[i];
    if (L2.air) continue;
    drawSprite(ctx, s.art.layers[i], sx, sy, layerScale(L2, s, k, true), a);
  }
  ctx.restore();
}

/**
 * Over towers and items: the impact flash and shockwave, flying sparks, the embers as the
 * brand cools, and for the sample its atom, orbiting electrons and the shatter.
 */
export function paintItemSigilAir(renderer) {
  if (!sigils.length) return;
  const ctx = renderer.ctx;
  const move = motionOf();
  ctx.save();
  ctx.lineCap = 'round';
  forEachVisible(renderer, (s, sx, sy) => paintAir(ctx, s, sx, sy, move));
  ctx.restore();
}

function paintAir(ctx, s, sx, sy, move) {
  const st = s.style;
  const art = s.art;
  const U = s.U;
  const k = stateOf(s, move);
  if (k.since < 0) return;

  for (let i = 0; i < st.layers.length; i++) {
    const L = st.layers[i];
    if (!L.air) continue;
    const a = clamp01(k.since / 0.25) * k.fade;
    ctx.globalCompositeOperation = 'source-over';
    drawSprite(ctx, art.layers[i], sx, sy, layerScale(L, s, k, move), a);
    if (k.boost > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      drawSprite(ctx, art.layers[i], sx, sy, layerScale(L, s, k, move), a * k.boost * 0.7);
    }
  }

  ctx.globalCompositeOperation = 'lighter';
  if (!move) {
    ctx.globalCompositeOperation = 'source-over';
    return;
  }

  // Impact: a flash and a hex shockwave rolling out over the neighbors.
  if (k.since < 0.6) {
    const f = clamp01(k.since / 0.5);
    glow(ctx, art.glow, sx, sy, U * (0.9 + 0.9 * easeOutCubic(f)), st.flash * (1 - f) ** 1.6);
  }
  for (let j = 0; j < st.shocks; j++) {
    const w = clamp01((k.since - j * 0.09) / 0.55);
    if (w <= 0 || w >= 1) continue;
    strokeHex(ctx, sx, sy, U * (0.55 + (0.95 + j * 0.25) * easeOutCubic(w)), st.shockHalo, st.shockCore, (1 - w) * 0.85, 2.4 * (1 - w) + 0.6);
  }

  if (st.sparks) paintSparks(ctx, s, sx, sy, k);
  if (st.embers) paintEmbers(ctx, s, sx, sy, k);
  if (st.crystal) {
    paintElectrons(ctx, s, sx, sy, k);
    paintGlints(ctx, s, sx, sy, k);
  }
  ctx.globalCompositeOperation = 'source-over';
}

function paintSparks(ctx, s, sx, sy, k) {
  const st = s.style;
  const U = s.U;
  if (!s.sparks) {
    const rand = mulberry32(s.seed + 3);
    s.sparks = [];
    for (let i = 0; i < st.sparks; i++) {
      s.sparks.push({ a: rand() * TAU, v: 0.6 + rand() * 0.7, life: 0.4 + rand() * 0.35, delay: rand() * 0.06 });
    }
  }
  ctx.strokeStyle = st.spark;
  for (const sp of s.sparks) {
    const p = (k.since - sp.delay) / sp.life;
    if (p <= 0 || p >= 1) continue;
    const e = easeOutCubic(p);
    const r1 = U * (0.4 + 0.85 * sp.v * e);
    const r0 = r1 - U * 0.16 * (1 - p);
    const sag = p * p * stepPx() * 0.3;
    const c = Math.cos(sp.a);
    const sn = Math.sin(sp.a);
    ctx.globalAlpha = (1 - p) * 0.95;
    ctx.lineWidth = 1.7 * (1 - p * 0.5);
    ctx.beginPath();
    ctx.moveTo(sx + c * r0, sy + sn * r0 + sag * 0.6);
    ctx.lineTo(sx + c * r1, sy + sn * r1 + sag);
    ctx.stroke();
    glow(ctx, s.art.glow, sx + c * r1, sy + sn * r1 + sag, stepPx() * 0.14, (1 - p) * 0.8);
  }
}

/** The brand cools: embers lift off the frame and drift up. */
function paintEmbers(ctx, s, sx, sy, k) {
  const st = s.style;
  const U = s.U;
  if (!s.embers) {
    const rand = mulberry32(s.seed + 11);
    s.embers = [];
    for (let i = 0; i < st.embers; i++) {
      s.embers.push({ a: rand() * TAU, r: 0.72 + rand() * 0.3, t0: st.cool - 0.45 + rand() * (st.life - st.cool), life: 0.8 + rand() * 0.5, sway: rand() * TAU, hot: rand() < 0.35 });
    }
  }
  for (const em of s.embers) {
    const p = (k.t - em.t0) / em.life;
    if (p <= 0 || p >= 1) continue;
    const x = sx + Math.cos(em.a) * em.r * U + Math.sin(p * 5 + em.sway) * stepPx() * 0.08;
    const y = sy + Math.sin(em.a) * em.r * U - p * stepPx() * 0.95;
    const a = Math.sin(Math.PI * p) * 0.9;
    glow(ctx, em.hot ? s.art.accent : s.art.glow, x, y, stepPx() * 0.2 * (1 - 0.45 * p), a);
  }
}

function paintElectrons(ctx, s, sx, sy, k) {
  const U = s.U;
  const atomIdx = s.style.layers.findIndex((L) => L.role === 'atom');
  const scale = atomIdx >= 0 ? layerScale(s.style.layers[atomIdx], s, k, true) : 1;
  const a = clamp01((k.since - 0.2) / 0.3) * k.fade;
  if (a <= 0.01) return;
  for (let i = 0; i < ATOM_ORBITS.length; i++) {
    const rot = ATOM_ORBITS[i];
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const speed = (i % 2 ? -1 : 1) * (5.2 + i * 0.7);
    for (let j = 3; j >= 0; j--) {
      const th = k.since * speed + i * 2.1 - j * 0.22 * Math.sign(speed);
      const lx = Math.cos(th) * ATOM_A * U * scale;
      const ly = Math.sin(th) * ATOM_B * U * scale;
      const x = sx + lx * cr - ly * sr;
      const y = sy + lx * sr + ly * cr;
      const fall = 1 - j / 4;
      glow(ctx, s.art.glow, x, y, stepPx() * (j ? 0.14 : 0.26) * fall, a * fall);
    }
  }
}

/** Crystal glints: a burst as the lattice forms, and the shatter as it goes. */
function paintGlints(ctx, s, sx, sy, k) {
  const st = s.style;
  const U = s.U;
  if (!s.glints) {
    const rand = mulberry32(s.seed + 5);
    s.glints = [];
    for (let i = 0; i < st.glints; i++) {
      const shatter = i % 2 === 1;
      s.glints.push({
        a: HEX_ROT + Math.floor(rand() * 12) * (TAU / 12) + (rand() - 0.5) * 0.25,
        r: 0.85 + rand() * 0.3,
        t0: shatter ? st.cool + rand() * 0.25 : 0.2 + rand() * 0.45,
        life: 0.45 + rand() * 0.35,
        fly: shatter ? 0.35 + rand() * 0.4 : 0.05,
      });
    }
  }
  ctx.strokeStyle = 'rgb(236, 250, 255)';
  for (const gl of s.glints) {
    const p = (k.t - gl.t0) / gl.life;
    if (p <= 0 || p >= 1) continue;
    const r = U * (gl.r + gl.fly * easeOutCubic(p));
    const x = sx + Math.cos(gl.a) * r;
    const y = sy + Math.sin(gl.a) * r;
    const tw = Math.sin(Math.PI * p);
    const l = stepPx() * 0.11 * tw;
    ctx.globalAlpha = tw;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x - l, y);
    ctx.lineTo(x + l, y);
    ctx.moveTo(x, y - l);
    ctx.lineTo(x, y + l);
    ctx.stroke();
    glow(ctx, s.art.glow, x, y, stepPx() * 0.22 * tw, tw * 0.8);
  }
}
