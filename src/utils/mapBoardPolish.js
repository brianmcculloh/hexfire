/**
 * Settled-map polish. Drawn with the grid, not instead of the hex tiles.
 *
 * Baked into the static map (rebuilt when the board, camera, or realm changes):
 *   - a cut-rock skirt and contact shadow under the island, so the board has thickness
 *   - broad soft-light patches so the rock field is not one flat value
 *   - a cut-stone bevel on rock seams (light from the upper left)
 *   - recessed shading just inside every path and the grove
 *
 * Drawn every frame, and only these, because they move:
 *   - the path and grove rims, which glow like the entrance build-out
 *   - a slow current of light running down each path toward the grove
 *   - the grove's light pool and fireflies
 *   - cloud shadows drifting over the island
 *   - dust over a settled dig site, a slow iris around a settled dungeon entrance
 */

import { axialToPixel, getHexVertices, getNeighbors } from './hexMath.js';

/** Edge i of getHexVertices maps to this neighbor index. Same table as the path outline. */
const EDGE_TO_NEIGHBOR = [0, 5, 4, 3, 2, 1];

const LIGHT_X = -0.62;
const LIGHT_Y = -0.78;
const BEVEL_INSET = 0.9;
const SKIRT_DEPTH = 0.34;

const SHADOW_LAYERS = [
  { dy: 30, alpha: 0.1 },
  { dy: 22, alpha: 0.16 },
  { dy: 16, alpha: 0.24 },
];

const PATCH_COLORS = [
  'rgba(255, 214, 176, 0.95)',
  'rgba(148, 168, 214, 0.9)',
  'rgba(36, 24, 48, 0.8)',
  'rgba(255, 236, 214, 0.75)',
  'rgba(96, 118, 150, 0.85)',
];

const GROVE_GOLD = 'rgb(255, 206, 104)';

const spriteCache = new Map();

function hashString(value) {
  const str = String(value ?? '');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return ((h >>> 0) / 4294967295) * Math.PI * 2;
}

export function realmFamily(group) {
  const g = group | 0;
  if (g === 1 || g === 7 || g === 9 || g === 16) return 'verdant';
  if (g === 2 || g === 4 || g === 6) return 'arid';
  if (g === 3 || g === 10 || (g >= 14 && g <= 29)) return 'fire';
  if (g === 5 || g === 8 || g === 12 || g === 15 || g === 17 || g === 30) return 'arcane';
  return 'stone';
}

export function realmWash(group) {
  switch (realmFamily(group)) {
    case 'verdant':
      return 'rgb(150, 126, 98)';
    case 'arid':
      return 'rgb(198, 156, 96)';
    case 'fire':
      return 'rgb(176, 74, 46)';
    case 'arcane':
      return 'rgb(126, 146, 198)';
    default:
      return 'rgb(154, 142, 136)';
  }
}

function addHex(path, x, y, radius) {
  const v = getHexVertices(x, y, radius);
  path.moveTo(v[0].x, v[0].y);
  for (let i = 1; i < 6; i++) path.lineTo(v[i].x, v[i].y);
  path.closePath();
}

function addBevelEdge(path, ax, ay, bx, by, ix, iy) {
  path.moveTo(ax + ix, ay + iy);
  path.lineTo(bx + ix, by + iy);
}

function addQuad(path, ax, ay, bx, by, top, bottom) {
  path.moveTo(ax, ay + top);
  path.lineTo(bx, by + top);
  path.lineTo(bx, by + bottom);
  path.lineTo(ax, ay + bottom);
  path.closePath();
}

/**
 * World-space paths for the island. Rebuilt only when the map structure changes.
 * @param {Array<{q: number, r: number, isPath?: boolean, isTown?: boolean}>} hexes
 * @param {Array<Array<{q: number, r: number}>>|null} paths
 */
export function buildMapBoardGeometry(hexes, paths, options) {
  const radius = options.radius;
  const treatPathsAsRock = !!options.treatPathsAsRock;
  const groveAsRock = !!options.groveAsRock;
  const depth = radius * SKIRT_DEPTH;
  const shadow = new Path2D();
  const patch = new Path2D();
  const light = new Path2D();
  const mid = new Path2D();
  const dark = new Path2D();
  const pathRegion = new Path2D();
  const groveRegion = new Path2D();
  const skirt = new Path2D();
  const skirtLow = new Path2D();
  const skirtLip = new Path2D();
  const skirtFoot = new Path2D();
  const present = new Set();
  const rock = new Set();
  const centers = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < hexes.length; i++) {
    const hex = hexes[i];
    const key = `${hex.q},${hex.r}`;
    present.add(key);
    const revealedPath = !!hex.isPath && !treatPathsAsRock;
    const town = !!hex.isTown && !groveAsRock;
    if (!revealedPath && !town) rock.add(key);
    const p = axialToPixel(hex.q, hex.r, radius);
    centers.push(p);
    addHex(shadow, p.x, p.y, radius);
    if (!revealedPath) addHex(patch, p.x, p.y, radius);
    if (revealedPath && !hex.isTown) addHex(pathRegion, p.x, p.y, radius);
    if (town) addHex(groveRegion, p.x, p.y, radius);
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  for (let i = 0; i < hexes.length; i++) {
    const hex = hexes[i];
    const key = `${hex.q},${hex.r}`;
    const { x, y } = axialToPixel(hex.q, hex.r, radius);
    const verts = getHexVertices(x, y, radius);
    const neighbors = getNeighbors(hex.q, hex.r);
    const isRock = rock.has(key);
    for (let e = 0; e < 6; e++) {
      const n = neighbors[EDGE_TO_NEIGHBOR[e]];
      const nKey = `${n.q},${n.r}`;
      const a = verts[e];
      const b = verts[(e + 1) % 6];
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const nx = (mx - x) / radius;
      const ny = (my - y) / radius;

      // Island rim: extrude the edges that face the viewer into a rock face.
      if (!present.has(nKey) && ny > 0.3) {
        addQuad(skirt, a.x, a.y, b.x, b.y, 0, depth);
        addQuad(skirtLow, a.x, a.y, b.x, b.y, depth * 0.52, depth);
        skirtLip.moveTo(a.x, a.y + 0.6);
        skirtLip.lineTo(b.x, b.y + 0.6);
        skirtFoot.moveTo(a.x, a.y + depth);
        skirtFoot.lineTo(b.x, b.y + depth);
      }

      if (!isRock) continue;
      if (present.has(nKey) && !rock.has(nKey)) continue;
      let ix = -nx;
      let iy = -ny;
      const il = Math.hypot(ix, iy) || 1;
      ix = (ix / il) * BEVEL_INSET;
      iy = (iy / il) * BEVEL_INSET;
      const face = nx * radius * LIGHT_X + ny * radius * LIGHT_Y;
      const target = face > 0.18 ? light : face < -0.12 ? dark : mid;
      addBevelEdge(target, a.x, a.y, b.x, b.y, ix, iy);
    }
  }

  const spots = [];
  if (centers.length) {
    const step = Math.max(1, Math.floor(centers.length / 6));
    for (let i = 0; i < 5; i++) {
      const c = centers[(i * step + i * 13) % centers.length];
      spots.push({
        x: c.x,
        y: c.y,
        r: radius * (5.6 + (i % 3) * 1.35),
        color: PATCH_COLORS[i],
      });
    }
  }

  // Spines run from the grove end outward; the current flows back along them.
  const spines = [];
  if (Array.isArray(paths) && !treatPathsAsRock) {
    for (let p = 0; p < paths.length; p++) {
      const path = paths[p];
      const n = Array.isArray(path) ? path.length : 0;
      const pts = new Array(n);
      const cum = new Array(n);
      let length = 0;
      for (let i = 0; i < n; i++) {
        const pt = axialToPixel(path[i].q, path[i].r, radius);
        pts[i] = pt;
        if (i > 0) length += Math.hypot(pt.x - pts[i - 1].x, pt.y - pts[i - 1].y);
        cum[i] = length;
      }
      spines.push({ pathIndex: p, pts, cum, length });
    }
  }

  const pad = radius * 1.2;
  const bounds = centers.length
    ? { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 + depth }
    : null;

  return {
    shadow,
    patch,
    light,
    mid,
    dark,
    spots,
    spines,
    pathRegion,
    groveRegion,
    skirt,
    skirtLow,
    skirtLip,
    skirtFoot,
    bounds,
  };
}

/** Contact shadow, then the island's rock face below the front edges. */
export function drawIslandShadow(ctx, geo, ox, oy) {
  if (!geo) return;
  ctx.save();
  ctx.fillStyle = '#0e0810';
  for (let i = 0; i < SHADOW_LAYERS.length; i++) {
    const layer = SHADOW_LAYERS[i];
    ctx.save();
    ctx.translate(ox, oy + layer.dy);
    ctx.globalAlpha *= layer.alpha;
    ctx.fill(geo.shadow);
    ctx.restore();
  }
  ctx.translate(ox, oy);
  ctx.fillStyle = 'rgb(62, 46, 60)';
  ctx.fill(geo.skirt);
  ctx.fillStyle = 'rgb(34, 23, 34)';
  ctx.fill(geo.skirtLow);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(8, 4, 10, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke(geo.skirtFoot);
  ctx.strokeStyle = 'rgba(255, 228, 206, 0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke(geo.skirtLip);
  ctx.restore();
}

export function drawTerrainPatches(ctx, geo, ox, oy, realmGroup) {
  if (!geo) return;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clip(geo.patch);
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha *= 0.22;
  ctx.fillStyle = realmWash(realmGroup);
  ctx.fill(geo.patch);
  ctx.globalAlpha = 0.5;
  const spots = geo.spots;
  for (let i = 0; i < spots.length; i++) {
    const spot = spots[i];
    const g = ctx.createRadialGradient(spot.x, spot.y, spot.r * 0.12, spot.x, spot.y, spot.r);
    g.addColorStop(0, spot.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, spot.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawCutStoneBevel(ctx, geo, ox, oy) {
  if (!geo) return;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.stroke(geo.mid);
  ctx.strokeStyle = 'rgba(255, 232, 208, 0.31)';
  ctx.lineWidth = 1.15;
  ctx.stroke(geo.light);
  ctx.strokeStyle = 'rgba(8, 4, 14, 0.38)';
  ctx.lineWidth = 1.25;
  ctx.stroke(geo.dark);
  ctx.restore();
}

/**
 * Sinks a path or the grove a little below the rock: soft occlusion just inside
 * its silhouette, plus a faint band of its own color bleeding off the rim.
 * Outlines stay open where a path meets the grove, so the join stays seamless.
 */
export function drawRecessedRegion(ctx, region, outlines, tint, calm) {
  if (!region || !outlines.length) return;
  ctx.save();
  ctx.clip(region);
  if (calm) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = calm;
    ctx.fill(region);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const shade = [
    [38, 'rgba(4, 14, 10, 0.1)'],
    [24, 'rgba(4, 14, 10, 0.13)'],
    [12, 'rgba(4, 10, 8, 0.18)'],
    [5, 'rgba(2, 6, 6, 0.26)'],
  ];
  for (let s = 0; s < shade.length; s++) {
    ctx.lineWidth = shade[s][0];
    ctx.strokeStyle = shade[s][1];
    for (let i = 0; i < outlines.length; i++) ctx.stroke(outlines[i]);
  }
  if (tint) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 11;
    ctx.strokeStyle = tint;
    for (let i = 0; i < outlines.length; i++) ctx.stroke(outlines[i]);
  }
  ctx.restore();
}

/**
 * Settled rim, built the way the entrance draws it: a dark keyline to seat it,
 * a soft glow that breathes, the colored core, and a hot center thread.
 */
export function strokeGlowRim(ctx, path, color, glow) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(4, 6, 10, 0.55)';
  ctx.lineWidth = 5;
  ctx.stroke(path);
  ctx.globalCompositeOperation = 'lighter';
  const base = ctx.globalAlpha;
  ctx.globalAlpha = base * glow;
  ctx.strokeStyle = color;
  ctx.lineWidth = 10;
  ctx.stroke(path);
  ctx.globalAlpha = base * glow * 1.4;
  ctx.lineWidth = 5;
  ctx.stroke(path);
  ctx.globalAlpha = base;
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineWidth = 2.1;
  ctx.stroke(path);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = base * 0.42;
  ctx.strokeStyle = 'rgb(255, 255, 255)';
  ctx.lineWidth = 0.8;
  ctx.stroke(path);
  ctx.globalAlpha = base;
  ctx.globalCompositeOperation = 'source-over';
}

export function groveRimColor() {
  return GROVE_GOLD;
}

function pointAlong(spine, d) {
  const { pts, cum } = spine;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const span = cum[i] - cum[i - 1] || 1;
  const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / span));
  const a = pts[i - 1];
  const b = pts[i];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function cachedSprite(key, paint) {
  let canvas = spriteCache.get(key);
  if (canvas) return canvas;
  canvas = paint();
  spriteCache.set(key, canvas);
  return canvas;
}

function radialSprite(size, stops) {
  return cachedSprite(`radial:${size}:${stops.map((s) => s.join(',')).join('|')}`, () => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    const mid = size / 2;
    const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
    for (let i = 0; i < stops.length; i++) grad.addColorStop(stops[i][0], stops[i][1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return canvas;
  });
}

/** Soft swell of light in the path's own color, with a small hot core. */
function currentSprite(color) {
  return cachedSprite(`current:${color}`, () => {
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    const mid = size / 2;
    const swell = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
    swell.addColorStop(0, color);
    swell.addColorStop(0.45, color);
    swell.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.55;
    g.fillStyle = swell;
    g.fillRect(0, 0, size, size);
    g.globalAlpha = 1;
    const core = g.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.28);
    core.addColorStop(0, 'rgba(255,255,255,0.85)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = core;
    g.fillRect(0, 0, size, size);
    return canvas;
  });
}

/**
 * Light flowing down each path toward the grove: the way fire will travel.
 * A few broad, faint swells per path, faded in and out at both ends.
 */
export function drawPathCurrents(ctx, spines, colorFor, time, motion, radius) {
  if (!spines || !spines.length || motion < 0.5) return;
  const spacing = radius * 7;
  const speed = radius * 1.35;
  const size = radius * 1.7;
  const edge = radius * 1.4;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let s = 0; s < spines.length; s++) {
    const spine = spines[s];
    if (!spine || spine.pts.length < 2 || !(spine.length > radius)) continue;
    const color = colorFor(spine.pathIndex);
    if (!color) continue;
    const sprite = currentSprite(color);
    const count = Math.max(1, Math.round(spine.length / spacing));
    const gap = spine.length / count;
    const travel = (time * speed + s * gap * 0.37) % gap;
    for (let k = 0; k < count; k++) {
      const d = spine.length - (travel + k * gap);
      if (d < 0) continue;
      const fade = Math.min(1, d / edge, (spine.length - d) / edge);
      if (fade <= 0.02) continue;
      const p = pointAlong(spine, d);
      ctx.globalAlpha = 0.34 * fade;
      ctx.drawImage(sprite, p.x - size * 0.5, p.y - size * 0.5, size, size);
    }
  }
  ctx.restore();
}

export function readMapPolishMotion(state) {
  const now = performance.now();
  if (!state.at || now - state.at > 1000) {
    state.at = now;
    try {
      state.m = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    } catch {
      state.m = 1;
    }
  }
  return state.m;
}

function groveBreathSprite() {
  return radialSprite(128, [
    [0, 'rgba(255, 236, 196, 0.95)'],
    [0.22, 'rgba(214, 170, 96, 0.5)'],
    [0.55, 'rgba(120, 78, 42, 0.2)'],
    [1, 'rgba(70, 44, 28, 0)'],
  ]);
}

/** Soft halo behind the great tree. Skipped by the caller while the grove is burning. */
export function drawGroveBreath(ctx, x, y, radius, time, motion) {
  const breath = motion > 0.5 ? 0.5 + 0.5 * Math.sin(time * 1.15) : 0.62;
  const size = radius * (3.15 + breath * 0.22);
  const sprite = groveBreathSprite();
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha *= 0.14 + breath * 0.12;
  ctx.drawImage(sprite, x - size * 0.5, y - size * 0.58, size, size);
  ctx.restore();
}

function groveLightSprite() {
  return radialSprite(256, [
    [0, 'rgba(255, 236, 170, 0.9)'],
    [0.35, 'rgba(255, 214, 130, 0.45)'],
    [0.7, 'rgba(255, 190, 110, 0.12)'],
    [1, 'rgba(255, 190, 110, 0)'],
  ]);
}

function fireflySprite() {
  return radialSprite(32, [
    [0, 'rgba(255, 255, 230, 1)'],
    [0.18, 'rgba(255, 240, 160, 0.95)'],
    [0.45, 'rgba(220, 255, 140, 0.32)'],
    [1, 'rgba(200, 255, 120, 0)'],
  ]);
}

const FIREFLIES = Array.from({ length: 16 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453;
  const b = Math.sin(i * 78.233) * 12543.123;
  const fa = a - Math.floor(a);
  const fb = b - Math.floor(b);
  return {
    angle: fa * Math.PI * 2,
    orbit: 0.55 + fb * 1.25,
    spin: (fb > 0.5 ? 1 : -1) * (0.05 + fa * 0.09),
    bob: 0.6 + fb * 0.9,
    blink: 0.7 + fa * 1.3,
    phase: fb * 9,
    size: 7 + fa * 6,
  };
});

/**
 * Warm light spilling off the grove onto the rock around it, and fireflies
 * drifting over the canopy. Caller skips this while the grove burns or is hidden.
 */
export function drawGroveAura(ctx, x, y, radius, time, motion) {
  const step = radius * Math.sqrt(3);
  const breath = motion > 0.5 ? 0.5 + 0.5 * Math.sin(time * 0.9) : 0.6;
  const pool = step * (4.4 + breath * 0.25);
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.5 + breath * 0.15;
  ctx.drawImage(groveLightSprite(), x - pool * 0.5, y - pool * 0.5, pool, pool);
  if (motion > 0.5) {
    ctx.globalCompositeOperation = 'lighter';
    const sprite = fireflySprite();
    for (let i = 0; i < FIREFLIES.length; i++) {
      const f = FIREFLIES[i];
      const a = f.angle + time * f.spin;
      const wob = Math.sin(time * 0.37 + f.phase) * 0.18;
      const r = step * (f.orbit + wob);
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r * 0.82 - Math.sin(time * f.bob + f.phase) * radius * 0.35;
      const twinkle = Math.sin(time * f.blink + f.phase);
      if (twinkle <= 0) continue;
      ctx.globalAlpha = twinkle * twinkle * 0.95;
      const s = f.size * (0.8 + 0.2 * twinkle);
      ctx.drawImage(sprite, px - s * 0.5, py - s * 0.5, s, s);
    }
  }
  ctx.restore();
}

function cloudSprite() {
  return cachedSprite('cloud', () => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    const puffs = [
      [0.5, 0.52, 0.34],
      [0.32, 0.56, 0.24],
      [0.68, 0.5, 0.26],
      [0.44, 0.38, 0.22],
      [0.6, 0.64, 0.2],
      [0.22, 0.46, 0.15],
      [0.8, 0.6, 0.15],
    ];
    for (let i = 0; i < puffs.length; i++) {
      const [px, py, pr] = puffs[i];
      const cx = px * size;
      const cy = py * size;
      const r = pr * size;
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, 'rgba(0,0,0,0.55)');
      grad.addColorStop(0.6, 'rgba(0,0,0,0.3)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
    return canvas;
  });
}

const CLOUDS = [
  { scale: 8.5, along: 0.0, across: 0.22, speed: 1 },
  { scale: 6.5, along: 0.36, across: 0.68, speed: 1.18 },
  { scale: 10, along: 0.62, across: 0.44, speed: 0.86 },
  { scale: 5.5, along: 0.84, across: 0.9, speed: 1.08 },
];
const CLOUD_SCALE = 0.2;

/**
 * Slow cloud shadows over the island only. Rendered into a small buffer, masked to
 * the island there, then stretched over the board, so the cost is a handful of
 * small blits per frame. The mask is rebuilt only when the island shape changes.
 */
export function drawCloudShadows(ctx, geo, ox, oy, time, motion, radius, state) {
  const b = geo?.bounds;
  if (!b) return;
  const w = Math.max(1, Math.ceil(b.w * CLOUD_SCALE));
  const h = Math.max(1, Math.ceil(b.h * CLOUD_SCALE));
  if (!state.mask || state.geo !== geo) {
    const mask = state.mask || document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    const mg = mask.getContext('2d');
    mg.setTransform(CLOUD_SCALE, 0, 0, CLOUD_SCALE, -b.x * CLOUD_SCALE, -b.y * CLOUD_SCALE);
    mg.fillStyle = '#000';
    mg.fill(geo.shadow);
    state.mask = mask;
    state.geo = geo;
    state.buffer = state.buffer || document.createElement('canvas');
    state.buffer.width = w;
    state.buffer.height = h;
  }
  const buf = state.buffer;
  const g = buf.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, w, h);
  const sprite = cloudSprite();
  const t = motion > 0.5 ? time : 40;
  const windX = 0.94;
  const windY = 0.34;
  for (let i = 0; i < CLOUDS.length; i++) {
    const c = CLOUDS[i];
    const size = radius * c.scale * CLOUD_SCALE * 2;
    const spanX = w + size * 2;
    const travel = ((t * radius * 0.16 * c.speed * CLOUD_SCALE + c.along * spanX) % spanX) - size;
    const cx = travel;
    const cy = c.across * h + (travel - w * 0.5) * (windY / windX) * 0.35;
    g.drawImage(sprite, cx - size * 0.5, cy - size * 0.4, size, size * 0.8);
  }
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(state.mask, 0, 0);
  ctx.save();
  ctx.globalAlpha *= 0.36;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(buf, b.x + ox, b.y + oy, w / CLOUD_SCALE, h / CLOUD_SCALE);
  ctx.restore();
}

function dustSprite() {
  return radialSprite(64, [
    [0, 'rgba(92, 72, 52, 0.95)'],
    [0.28, 'rgba(176, 148, 112, 0.8)'],
    [0.62, 'rgba(214, 190, 154, 0.35)'],
    [1, 'rgba(214, 190, 154, 0)'],
  ]);
}

/**
 * Dust lifting off a settled dig site. Grains rise off the top of the mound
 * and fade, so they read above the sprite instead of hiding in its middle.
 */
export function drawDigSiteDust(ctx, x, y, radius, time, motion, seed) {
  const sprite = dustSprite();
  const phase = hashString(seed);
  const speed = motion > 0.5 ? time : 0.35;
  const originY = y - radius * 0.05;
  ctx.save();
  for (let i = 0; i < 8; i++) {
    const life = (speed * 0.42 + phase * 0.15 + i * 0.125) % 1;
    const fade = Math.sin(life * Math.PI);
    if (fade < 0.04) continue;
    const spread = (i - 3.5) * radius * 0.11;
    const sway = Math.sin(speed * 1.6 + i * 1.7 + phase) * radius * 0.16 * life;
    const px = x + spread + sway;
    const py = originY - life * radius * 1.25;
    const puff = i % 4 === 0;
    const size = (puff ? 22 : 11) * (0.65 + life * 0.7);
    ctx.globalAlpha = (puff ? 0.72 : 0.88) * fade;
    ctx.drawImage(sprite, px - size * 0.5, py - size * 0.5, size, size);
  }
  ctx.restore();
}

function irisGlow() {
  return radialSprite(96, [
    [0, 'rgba(210, 244, 255, 0.15)'],
    [0.45, 'rgba(120, 210, 255, 0.45)'],
    [0.72, 'rgba(70, 160, 220, 0.2)'],
    [1, 'rgba(40, 90, 140, 0)'],
  ]);
}

/** Slow ring drawn in the entrance's local space, on top of the sprite so the rim stays visible. */
export function drawDungeonIris(ctx, radius, time, motion, seed) {
  const phase = hashString(seed);
  const spin = (motion > 0.5 ? time : 1.4) * 0.72 + phase;
  const breath = 0.5 + 0.5 * Math.sin(time * 1.35 + phase);
  const glow = irisGlow();
  const ring = radius * 1.18;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const gs = radius * (2.15 + breath * 0.08);
  ctx.globalAlpha *= 0.28 + breath * 0.1;
  ctx.drawImage(glow, -gs * 0.5, -gs * 0.5, gs, gs);
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = 'rgba(176, 230, 255, 0.9)';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(0, 0, ring, spin, spin + 1.4);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(0, 0, ring, spin + 0.14, spin + 0.62);
  ctx.stroke();
  ctx.restore();
}
