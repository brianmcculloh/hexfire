/**
 * Tower water, painted once and stamped per frame.
 *
 * Streams (jet / spread): a translucent tapered rope along the gameplay axis inside a churning
 * mist sleeve. Turbulent edges shed droplets, aerated streaks race toward the tip, a pressure
 * flare sits at the nozzle and the rope pinches off into drops where the jet breaks up.
 *
 * Projectiles (bomber / sentinel / perimeter / charge): glossy liquid orbs that wobble in
 * flight, trail beads, and arc above a ground shadow.
 *
 * Splashes: top-down splat crowns, foam rings and droplets thrown up and falling back.
 *
 * Every painted piece is cached per colour; callers own opacity (water visibility slider)
 * through ctx.globalAlpha.
 */

const TAU = Math.PI * 2;
const cache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function sprite(key, w, h, paint) {
  let c = cache.get(key);
  if (c) return c;
  c = makeCanvas(w, h);
  paint(c.getContext('2d'), w, h);
  cache.set(key, c);
  return c;
}

function h01(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

const rgba = (r, g, b, a) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const mix = (a, b, t) => a + (b - a) * t;
const lift = (rgb, t) => [mix(rgb[0], 255, t), mix(rgb[1], 255, t), mix(rgb[2], 255, t)];
const shade = (rgb, t) => [rgb[0] * t, rgb[1] * t, rgb[2] * t];
const rgbKey = (rgb) => `${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0}`;

/* ------------------------------------------------------------------ */
/* Shared soft pieces                                                  */
/* ------------------------------------------------------------------ */

/** Soft round glow, white core into `rgb`. */
export function glowSprite(rgb = [140, 215, 255]) {
  return sprite(`glow:${rgbKey(rgb)}`, 64, 64, (g) => {
    const hot = lift(rgb, 0.75);
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, rgba(...hot, 1));
    grad.addColorStop(0.22, rgba(...rgb, 0.75));
    grad.addColorStop(0.55, rgba(...rgb, 0.22));
    grad.addColorStop(1, rgba(...rgb, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

/** Ground contact shadow (soft ellipse). */
export function shadowSprite() {
  return sprite('shadow', 64, 32, (g) => {
    g.translate(32, 16);
    g.scale(1, 0.5);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 32);
    grad.addColorStop(0, 'rgba(4,10,24,0.85)');
    grad.addColorStop(0.5, 'rgba(4,10,24,0.45)');
    grad.addColorStop(1, 'rgba(4,10,24,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 32, 0, TAU);
    g.fill();
  });
}

/* ------------------------------------------------------------------ */
/* Streams                                                             */
/* ------------------------------------------------------------------ */

const STREAM_DEEP = [26, 112, 236];
const STREAM_MID = [86, 190, 255];
const STREAM_HOT = [228, 250, 255];

/** Cross-section of the rope in normalised space (y = -1 .. 1). Lit side at -y. */
const bodyGradients = new WeakMap();
function bodyGradient(ctx) {
  let grad = bodyGradients.get(ctx);
  if (grad) return grad;
  grad = ctx.createLinearGradient(0, -1, 0, 1);
  grad.addColorStop(0, rgba(...lift(STREAM_DEEP, 0.15), 0.55));
  grad.addColorStop(0.1, rgba(...STREAM_DEEP, 0.78));
  grad.addColorStop(0.26, rgba(...STREAM_MID, 0.74));
  grad.addColorStop(0.38, rgba(...lift(STREAM_MID, 0.5), 0.8));
  grad.addColorStop(0.46, rgba(...lift(STREAM_MID, 0.7), 0.82));
  grad.addColorStop(0.56, rgba(...lift(STREAM_MID, 0.35), 0.72));
  grad.addColorStop(0.74, rgba(...STREAM_MID, 0.66));
  grad.addColorStop(0.9, rgba(...STREAM_DEEP, 0.74));
  grad.addColorStop(1, rgba(...shade(STREAM_DEEP, 0.75), 0.5));
  bodyGradients.set(ctx, grad);
  return grad;
}

const FLOW_W = 256;
const FLOW_H = 64;
/** Horizontal streak tile, seamless along x; fades toward the rope edges. */
function flowSprite() {
  return sprite('flow', FLOW_W, FLOW_H, (g, w, h) => {
    for (let i = 0; i < 34; i++) {
      const y = h * (0.16 + 0.68 * h01(i * 3 + 1));
      const edge = 1 - Math.abs(y / h - 0.5) * 1.7;
      const len = 26 + h01(i * 3 + 2) * 96;
      const x0 = h01(i * 7 + 5) * w;
      const thick = 1.4 + h01(i * 11 + 3) * 3.2;
      const a = (0.22 + h01(i * 13 + 9) * 0.6) * Math.max(0.15, edge);
      const hot = h01(i * 17) < 0.45;
      for (const ox of [x0, x0 - w]) {
        const grad = g.createLinearGradient(ox, 0, ox + len, 0);
        const c = hot ? [255, 255, 255] : [190, 240, 255];
        grad.addColorStop(0, rgba(...c, 0));
        grad.addColorStop(0.7, rgba(...c, a));
        grad.addColorStop(1, rgba(...c, 0));
        g.fillStyle = grad;
        g.beginPath();
        g.ellipse(ox + len / 2, y, len / 2, thick / 2, 0, 0, TAU);
        g.fill();
      }
    }
  });
}

const MIST_W = 256;
const MIST_H = 64;
/**
 * Aerated sleeve tile, seamless along x: overlapping soft puffs, densest near the rope edges
 * and thinning outward, so the jet reads as churning water rather than a hard bar.
 */
function mistSprite() {
  return sprite('streamMist', MIST_W, MIST_H, (g, w, h) => {
    for (let i = 0; i < 90; i++) {
      // Two bands hugging the edges (y≈0.3 / 0.7), plus a few strays further out.
      const side = h01(i * 5 + 1) < 0.5 ? -1 : 1;
      const spread = Math.pow(h01(i * 5 + 2), 1.6);
      const y = h * (0.5 + side * (0.12 + spread * 0.3));
      const x = h01(i * 5 + 3) * w;
      const r = h * (0.08 + h01(i * 5 + 4) * 0.13) * (1 - spread * 0.35);
      const a = (0.16 + h01(i * 7 + 9) * 0.26) * (1 - spread * 0.55);
      const c = h01(i * 11) < 0.5 ? [215, 240, 255] : [150, 210, 255];
      for (const ox of [x, x - w, x + w]) {
        const grad = g.createRadialGradient(ox, y, 0, ox, y, r);
        grad.addColorStop(0, rgba(...c, a));
        grad.addColorStop(0.55, rgba(...c, a * 0.45));
        grad.addColorStop(1, rgba(...c, 0));
        g.fillStyle = grad;
        g.fillRect(ox - r, y - r, r * 2, r * 2);
      }
    }
  });
}

/** Stamp a seamless tile along the rope, one segment per tile so it follows the taper. */
function stampAlong(ctx, img, iw, ih, len, half, tile, scroll, heightK, yOff) {
  // Positive scroll carries the texture downstream (away from the nozzle).
  const segs = Math.ceil(len / tile) + 1;
  for (let s = 0; s < segs; s++) {
    const x0 = (s - 1) * tile + scroll;
    const xa = Math.max(0, x0);
    const xb = Math.min(len, x0 + tile);
    if (xb <= xa) continue;
    const um = ((xa + xb) * 0.5) / len;
    const hh = half * (0.42 + 0.58 * Math.pow(um, 0.7)) * endTaper(um) * heightK;
    const srcX = ((xa - x0) / tile) * iw;
    const srcW = ((xb - xa) / tile) * iw;
    ctx.drawImage(img, srcX, 0, Math.max(1, srcW), ih, xa, yOff - hh, xb - xa, hh * 2);
  }
}

/** Soft halo strip stretched along a stream: gaussian across, faded at both ends. */
function bloomSprite() {
  return sprite('streamBloom', 128, 64, (g, w, h) => {
    const img = g.createImageData(w, h);
    const [r, gg, b] = [70, 165, 255];
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h * 2 - 1;
      const across = Math.exp(-v * v * 5.5);
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const ends = Math.min(1, u / 0.12, (1 - u) / 0.08);
        const a = across * ends * 0.26;
        const i = (y * w + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = gg;
        img.data[i + 2] = b;
        img.data[i + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
  });
}

/** Spray fan opening toward +x (nozzle flare). */
function fanSprite() {
  return sprite('fan', 128, 64, (g, w, h) => {
    const grad = g.createRadialGradient(0, h / 2, 0, 0, h / 2, w);
    grad.addColorStop(0, rgba(...STREAM_HOT, 0.95));
    grad.addColorStop(0.25, rgba(...lift(STREAM_MID, 0.4), 0.55));
    grad.addColorStop(0.6, rgba(...STREAM_MID, 0.18));
    grad.addColorStop(1, rgba(...STREAM_MID, 0));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, h / 2);
    g.quadraticCurveTo(w * 0.45, -h * 0.05, w, h * 0.06);
    g.lineTo(w, h * 0.94);
    g.quadraticCurveTo(w * 0.45, h * 1.05, 0, h / 2);
    g.fill();
    // Spray fingers
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const a = (h01(i + 40) - 0.5) * 0.9;
      const L = w * (0.5 + h01(i + 60) * 0.45);
      g.strokeStyle = rgba(230, 250, 255, 0.18 + h01(i + 80) * 0.2);
      g.lineWidth = 1.5 + h01(i + 90) * 2;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(w * 0.06, h / 2);
      g.lineTo(w * 0.06 + Math.cos(a) * L, h / 2 + Math.sin(a) * L);
      g.stroke();
    }
  });
}

const PATH_MAX = 30;
const BREAKUP_DROPS = 5;
const frac = (v) => v - Math.floor(v);

/** Rope narrows over its last stretch so the break into drops reads as a pinch-off. */
function endTaper(u) {
  if (u <= 0.78) return 1;
  const k = (u - 0.78) / 0.22;
  return 1 - 0.42 * k * k * (3 - 2 * k);
}
const topX = new Float32Array(PATH_MAX + 1);
const topY = new Float32Array(PATH_MAX + 1);
const botY = new Float32Array(PATH_MAX + 1);

/**
 * Tapered liquid rope from (sx, sy) to (ex, ey).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} sx
 * @param {number} sy
 * @param {number} ex
 * @param {number} ey
 * @param {{ half: number, t: number, seed?: number, simple?: boolean, nozzle?: boolean,
 *   tip?: boolean, tipReach?: number, motion?: number }} o half = rope half-width (px) at the
 *   tip; tipReach caps how far past (ex, ey) the break-up drops may fly
 */
export function drawWaterStream(ctx, sx, sy, ex, ey, o) {
  const dx = ex - sx;
  const dy = ey - sy;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const half = Math.max(1.2, o.half);
  const motion = o.motion ?? 1;
  const t = (o.t || 0) * motion;
  const seed = o.seed || 0;
  const ang = Math.atan2(dy, dx);
  // Keep the lit side toward screen-up whichever way the jet points.
  const flip = Math.cos(ang) < 0 ? -1 : 1;

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ang);
  const baseComp = ctx.globalCompositeOperation;
  const baseAlpha = ctx.globalAlpha;

  // Rope silhouette: narrow at the nozzle, swelling toward the tip, edges rippling downstream.
  const n = Math.max(6, Math.min(PATH_MAX, Math.round(len / 13)));
  const hMax = half * 1.18;
  const k1 = 0.105;
  const k2 = 0.083;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = len * u;
    const base = half * (0.42 + 0.58 * Math.pow(u, 0.7)) * endTaper(u);
    const wob = motion ? 0.11 + 0.07 * u : 0;
    topX[i] = x;
    topY[i] = -base * (1 + wob * (Math.sin(x * k1 - t * 15 + seed) + 0.45 * Math.sin(x * 0.31 - t * 27 + seed * 2.1)));
    botY[i] = base * (1 + wob * (Math.sin(x * k2 - t * 12.5 + seed * 1.7) + 0.45 * Math.sin(x * 0.27 - t * 24 + seed * 0.6)));
  }
  const tipR = (botY[n] - topY[n]) * 0.5;
  const tipC = (botY[n] + topY[n]) * 0.5;

  if (!o.simple) {
    // Churning sleeve drifting downstream slower than the water inside it.
    const mist = mistSprite();
    const tile = Math.max(120, half * 32);
    ctx.globalAlpha = baseAlpha;
    stampAlong(ctx, mist, MIST_W, MIST_H, len, half, tile, (t * 85 + seed * 40) % tile, 2.7, 0);
  }

  // Body in normalised y so one cached gradient fits every width.
  ctx.save();
  ctx.scale(1, hMax * flip);
  const ny = 1 / hMax;
  ctx.beginPath();
  ctx.moveTo(topX[0], topY[0] * ny);
  for (let i = 1; i <= n; i++) ctx.lineTo(topX[i], topY[i] * ny);
  ctx.ellipse(len, tipC * ny, Math.max(0.5, tipR), Math.max(0.01, tipR * ny), 0, -Math.PI / 2, Math.PI / 2);
  for (let i = n; i >= 0; i--) ctx.lineTo(topX[i], botY[i] * ny);
  ctx.closePath();
  ctx.fillStyle = bodyGradient(ctx);
  ctx.fill();
  ctx.restore();

  if (!o.simple && motion) {
    // Droplets peeling off both edges, drifting downstream and outward before fading.
    const bead = beadSprite(STREAM_MID);
    const tt = o.t || 0;
    const shed = Math.min(9, Math.max(3, Math.round(len / 30)));
    for (let i = 0; i < shed; i++) {
      const hs = h01(i * 37 + ((seed * 311) | 0));
      const life = frac(tt * (1.1 + hs * 0.8) + hs * 3.7);
      const cyc = Math.floor(tt * (1.1 + hs * 0.8) + hs * 3.7);
      const id = h01(((cyc * 13 + i * 101) ^ ((seed * 57) | 0)) | 0);
      const u0 = 0.12 + id * 0.8;
      const side = id < 0.5 ? -1 : 1;
      const x = len * u0 + life * half * (3 + hs * 3);
      if (x > len) continue;
      const edge = half * (0.42 + 0.58 * Math.pow(u0, 0.7)) * endTaper(u0);
      const y = side * (edge * 0.9 + life * half * (0.9 + id * 0.9));
      const r = half * (0.2 + hs * 0.2) * (1 - life * 0.5);
      const sz = (r / bead.refRadius) * bead.size;
      ctx.globalAlpha = baseAlpha * Math.min(1, life * 5) * (1 - life) * 0.9;
      ctx.drawImage(bead.canvas, x - sz / 2, y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = baseAlpha;
  }

  const tip = o.tip !== false;
  if (tip) {
    // The narrowed rope pinches off into a chain of drops that keep flying forward and
    // shrink away, instead of ending in a burst.
    const bead = beadSprite(STREAM_MID);
    const tt = o.t || 0;
    const count0 = o.simple ? 3 : BREAKUP_DROPS;
    // Short, thick jets (range 1, high power) would fling the trail far past the target hex.
    const fullReach = half * 1.35 * count0 * (1 + count0 * 0.12);
    const maxReach = Math.min(len * 0.28, o.tipReach ?? Infinity);
    const gap = half * 1.35 * Math.min(1, maxReach / fullReach);
    const cycle = motion ? tt * 5.5 + seed * 0.37 : 0.5;
    const phase = frac(cycle);
    const born = Math.floor(cycle);
    const count = o.simple ? 3 : BREAKUP_DROPS;
    for (let i = 0; i < count; i++) {
      const j = i + phase;
      const k = j / count;
      // Per-drop identity survives the phase wrap, so each drop keeps its size and drift.
      const id = h01(((born - i) * 7.31 + seed * 13) | 0);
      // Drops spread apart as they fly, and drift slightly off the line.
      const bx = len - half * 0.15 + gap * j * (1 + j * 0.12);
      const by = (id - 0.5) * half * 0.9 * k * flip;
      const r = half * (0.38 + id * 0.24) * (1 - k * 0.65);
      const s = (r / bead.refRadius) * bead.size;
      // Fade in off the rope end so drops don't pop into existence, then out with distance.
      ctx.globalAlpha = baseAlpha * Math.min(1, (i + phase) * 1.6) * (1 - k) * 0.95;
      ctx.drawImage(bead.canvas, bx - s / 2, by - s / 2, s, s);
    }
    ctx.globalAlpha = baseAlpha;
  }

  // Everything below is light: one composite switch per stream.
  ctx.globalCompositeOperation = 'lighter';
  if (!o.simple) {
    const bw = half * 5;
    ctx.globalAlpha = baseAlpha * 0.5;
    ctx.drawImage(bloomSprite(), 0, -bw / 2, len + half * 0.4, bw);
    ctx.globalAlpha = baseAlpha;
  }

  // Aerated streaks racing downstream.
  const flow = flowSprite();
  const flowTile = Math.max(70, half * 22);
  ctx.globalAlpha = baseAlpha * 0.9;
  stampAlong(ctx, flow, FLOW_W, FLOW_H, len, half, flowTile, (t * 260) % flowTile, 1.05, 0);
  ctx.globalAlpha = baseAlpha;

  // Running glints on the lit side.
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = Math.max(0.7, half * 0.14);
  const dashA = Math.max(3, half * 1.6);
  const dashB = Math.max(6, half * 5.5);
  ctx.setLineDash([dashA, dashB, dashA * 0.4, dashB * 0.6, dashA * 0.8, dashB * 1.3]);
  ctx.lineDashOffset = -t * 300;
  ctx.beginPath();
  ctx.moveTo(len * 0.06, -flip * half * 0.26);
  ctx.lineTo(len * 0.92, -flip * half * 0.4);
  ctx.stroke();
  ctx.setLineDash([]);

  const fan = fanSprite();
  const flick = motion ? 0.88 + 0.12 * Math.sin(t * 47 + seed * 3) : 1;
  if (o.nozzle !== false) {
    const glow = glowSprite(STREAM_MID);
    const gs = half * (3.4 + 0.5 * flick);
    ctx.drawImage(glow, -gs / 2, -gs / 2, gs, gs);
    const nl = half * 5.5 * flick;
    const nw = half * 2.6;
    ctx.drawImage(fan, -half * 0.3, -nw / 2, nl, nw);
  }

  ctx.globalCompositeOperation = baseComp;
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Droplet / particle sprites                                          */
/* ------------------------------------------------------------------ */

/**
 * Crisp water bead: lit top-left, deep rim, thin halo. Body radius is `ref` px of the canvas.
 * @returns {{ canvas: HTMLCanvasElement, refRadius: number, size: number, halfSize: number }}
 */
export function beadSprite(rgb) {
  const key = `bead:${rgbKey(rgb)}`;
  let entry = cache.get(key);
  if (entry) return entry;
  const ref = 14;
  const size = 44;
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const m = size / 2;
  const halo = g.createRadialGradient(m, m, ref * 0.6, m, m, size / 2);
  halo.addColorStop(0, rgba(...rgb, 0.45));
  halo.addColorStop(1, rgba(...rgb, 0));
  g.fillStyle = halo;
  g.fillRect(0, 0, size, size);
  const body = g.createRadialGradient(m - ref * 0.35, m - ref * 0.4, ref * 0.1, m, m, ref);
  body.addColorStop(0, rgba(...lift(rgb, 0.85), 1));
  body.addColorStop(0.45, rgba(...lift(rgb, 0.25), 0.95));
  body.addColorStop(0.85, rgba(...rgb, 0.9));
  body.addColorStop(1, rgba(...shade(rgb, 0.6), 0.9));
  g.fillStyle = body;
  g.beginPath();
  g.arc(m, m, ref, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.ellipse(m - ref * 0.36, m - ref * 0.4, ref * 0.32, ref * 0.2, -0.6, 0, TAU);
  g.fill();
  entry = { canvas: c, refRadius: ref, size, halfSize: m };
  cache.set(key, entry);
  return entry;
}

/**
 * Rain streak, head at +x: bright white-blue core inside a deeper blue sheath so it reads
 * on dark rock and on light grass alike.
 */
export function rainStreakSprite() {
  return sprite('rainStreak', 96, 20, (g, w, h) => {
    const sheath = g.createLinearGradient(0, 0, w, 0);
    sheath.addColorStop(0, 'rgba(70,140,235,0)');
    sheath.addColorStop(0.5, 'rgba(70,140,235,0.45)');
    sheath.addColorStop(0.9, 'rgba(70,140,235,0.75)');
    sheath.addColorStop(1, 'rgba(70,140,235,0)');
    g.fillStyle = sheath;
    g.beginPath();
    g.moveTo(0, h / 2);
    g.quadraticCurveTo(w * 0.72, h * 0.14, w * 0.9, h * 0.22);
    g.arc(w * 0.88, h / 2, h * 0.28, -Math.PI / 2, Math.PI / 2);
    g.quadraticCurveTo(w * 0.72, h * 0.86, 0, h / 2);
    g.fill();
    const core = g.createLinearGradient(0, 0, w, 0);
    core.addColorStop(0, 'rgba(225,245,255,0)');
    core.addColorStop(0.55, 'rgba(225,245,255,0.7)');
    core.addColorStop(0.88, 'rgba(255,255,255,1)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = core;
    g.beginPath();
    g.moveTo(w * 0.08, h / 2);
    g.quadraticCurveTo(w * 0.72, h * 0.34, w * 0.88, h * 0.36);
    g.arc(w * 0.88, h / 2, h * 0.14, -Math.PI / 2, Math.PI / 2);
    g.quadraticCurveTo(w * 0.72, h * 0.66, w * 0.08, h / 2);
    g.fill();
  });
}

/** Thin foam ring (outer radius = half the canvas). */
export function ringSprite(rgb) {
  return sprite(`ring:${rgbKey(rgb)}`, 128, 128, (g, S) => {
    const c = S / 2;
    g.lineCap = 'round';
    g.strokeStyle = rgba(...rgb, 0.5);
    g.lineWidth = 7;
    g.beginPath();
    g.arc(c, c, c - 6, 0, TAU);
    g.stroke();
    g.strokeStyle = rgba(...lift(rgb, 0.8), 0.95);
    g.lineWidth = 2.6;
    g.beginPath();
    g.arc(c, c, c - 6, 0, TAU);
    g.stroke();
    // Broken foam beads riding the crest
    g.fillStyle = 'rgba(255,255,255,0.95)';
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU + h01(i + 200) * 0.2;
      const rr = c - 6 + (h01(i + 220) - 0.5) * 5;
      g.beginPath();
      g.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 0.9 + h01(i + 240) * 1.8, 0, TAU);
      g.fill();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Projectile orbs                                                     */
/* ------------------------------------------------------------------ */

const ORB_S = 96;
const ORB_R = 22;

/** Glossy liquid orb in `rgb`: halo, lit body, caustic, specular. */
export function orbSprite(rgb) {
  return sprite(`orb:${rgbKey(rgb)}`, ORB_S, ORB_S, (g, S) => {
    const c = S / 2;
    const halo = g.createRadialGradient(c, c, ORB_R * 0.8, c, c, ORB_R * 1.9);
    halo.addColorStop(0, rgba(...rgb, 0.38));
    halo.addColorStop(0.4, rgba(...rgb, 0.12));
    halo.addColorStop(1, rgba(...rgb, 0));
    g.fillStyle = halo;
    g.fillRect(0, 0, S, S);

    const body = g.createRadialGradient(c - 7, c - 8, 1, c, c, ORB_R + 1);
    body.addColorStop(0, rgba(...lift(rgb, 0.62), 1));
    body.addColorStop(0.3, rgba(...lift(rgb, 0.14), 0.97));
    body.addColorStop(0.72, rgba(...rgb, 0.96));
    body.addColorStop(1, rgba(...shade(rgb, 0.42), 0.97));
    g.fillStyle = body;
    g.beginPath();
    g.arc(c, c, ORB_R, 0, TAU);
    g.fill();
    g.strokeStyle = rgba(...shade(rgb, 0.3), 0.55);
    g.lineWidth = 1.6;
    g.stroke();

    // Refracted light pooling on the far side
    g.strokeStyle = rgba(...lift(rgb, 0.7), 0.55);
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(c, c, ORB_R * 0.7, 0.15 * Math.PI, 0.8 * Math.PI);
    g.stroke();

    g.strokeStyle = rgba(...lift(rgb, 0.55), 0.5);
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(c, c, ORB_R - 2, Math.PI * 1.05, Math.PI * 1.75);
    g.stroke();

    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.save();
    g.translate(c - 8, c - 9);
    g.rotate(-0.65);
    g.beginPath();
    g.ellipse(0, 0, 7, 4, 0, 0, TAU);
    g.fill();
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath();
    g.arc(c + 8, c + 9, 2.2, 0, TAU);
    g.fill();
  });
}

/** Tapered wake behind an orb, pointing -x from the head at the right edge. */
function wakeSprite(rgb) {
  return sprite(`wake:${rgbKey(rgb)}`, 128, 32, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, rgba(...rgb, 0));
    grad.addColorStop(0.45, rgba(...rgb, 0.28));
    grad.addColorStop(0.85, rgba(...lift(rgb, 0.2), 0.7));
    grad.addColorStop(1, rgba(...lift(rgb, 0.4), 0.85));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, h / 2);
    g.bezierCurveTo(w * 0.5, h * 0.36, w * 0.8, h * 0.02, w, h * 0.06);
    g.lineTo(w, h * 0.94);
    g.bezierCurveTo(w * 0.8, h * 0.98, w * 0.5, h * 0.64, 0, h / 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(w * 0.3, h * 0.46);
    g.quadraticCurveTo(w * 0.75, h * 0.3, w, h * 0.28);
    g.stroke();
  });
}

/**
 * Liquid orb with squash-and-stretch, wake, trailing beads and optional ground shadow.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x head centre (already lifted by arc height)
 * @param {number} y
 * @param {number} r body radius px
 * @param {{ rgb: number[], angle?: number, t?: number, seed?: number, wake?: number,
 *   beads?: boolean, wobble?: number, groundY?: number, height?: number }} o
 */
export function drawWaterOrb(ctx, x, y, r, o) {
  const rgb = o.rgb;
  const t = o.t || 0;
  const seed = o.seed || 0;
  const hasDir = Number.isFinite(o.angle);
  const ang = hasDir ? o.angle : 0;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const base = ctx.globalAlpha;

  if (o.groundY != null && o.height > 0.5) {
    const sh = shadowSprite();
    const k = Math.max(0.35, 1 - o.height / 70);
    const w = r * 2.6 * k;
    ctx.globalAlpha = base * 0.42 * k;
    ctx.drawImage(sh, x - w / 2, o.groundY - w * 0.25, w, w * 0.5);
    ctx.globalAlpha = base;
  }

  if (hasDir && (o.wake ?? 1) > 0) {
    const wk = wakeSprite(rgb);
    const L = r * 5.2 * (o.wake ?? 1);
    const W = r * 1.9;
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.globalAlpha = base * 0.7 * Math.min(1, o.wake ?? 1);
    ctx.drawImage(wk, -L + r * 0.4, -W / 2, L, W);
    ctx.rotate(-ang);
    ctx.translate(-x, -y);
    ctx.globalAlpha = base;
  }

  const orb = orbSprite(rgb);
  if (hasDir && o.beads !== false) {
    for (let k = 0; k < 2; k++) {
      const back = r * (1.75 + k * 1.15);
      const side = Math.sin(t * 9 + seed + k * 1.9) * r * 0.32;
      const bx = x - ca * back - sa * side;
      const by = y - sa * back + ca * side;
      const br = r * (0.42 - k * 0.09);
      const d = (ORB_S / ORB_R) * br;
      ctx.globalAlpha = base * (0.8 - k * 0.2);
      ctx.drawImage(orb, bx - d / 2, by - d / 2, d, d);
    }
    ctx.globalAlpha = base;
  }

  // Wobble stretches along travel; specular stays lit from the top-left.
  const wob = o.wobble ?? 1;
  const s1 = 1 + wob * (0.12 * Math.sin(t * 13 + seed) + 0.06 * Math.sin(t * 23 + seed * 2.3));
  const stretch = hasDir ? s1 * 1.1 : s1;
  const squash = 1 / Math.sqrt(stretch);
  const d = (ORB_S / ORB_R) * r;
  // Stretch along travel = rotate·scale·rotate⁻¹, applied as one affine transform.
  const cc = ca * ca;
  const ss = sa * sa;
  const cs = ca * sa;
  const m11 = stretch * cc + squash * ss;
  const m22 = stretch * ss + squash * cc;
  const m12 = (stretch - squash) * cs;
  ctx.transform(m11, m12, m12, m22, x, y);
  ctx.drawImage(orb, -d / 2, -d / 2, d, d);
  const det = m11 * m22 - m12 * m12;
  const i11 = m22 / det;
  const i22 = m11 / det;
  const i12 = -m12 / det;
  ctx.transform(i11, i12, i12, i22, -(i11 * x + i12 * y), -(i12 * x + i22 * y));
}

/* ------------------------------------------------------------------ */
/* Splash splats                                                       */
/* ------------------------------------------------------------------ */

/**
 * Top-down splash crown: a bright pool, teardrops thrown outward and a ring of beads.
 * Three variants per colour so repeated hits don't stamp the same shape.
 */
export function splatSprite(rgb, variant = 0) {
  const v = ((variant % 3) + 3) % 3;
  return sprite(`splat:${rgbKey(rgb)}:${v}`, 192, 192, (g, S) => {
    const c = S / 2;
    const seed = 1000 + v * 97;
    const hot = lift(rgb, 0.7);
    const pool = g.createRadialGradient(c, c, 0, c, c, S * 0.34);
    pool.addColorStop(0, rgba(...hot, 0.85));
    pool.addColorStop(0.55, rgba(...rgb, 0.5));
    pool.addColorStop(1, rgba(...rgb, 0));
    g.fillStyle = pool;
    g.fillRect(0, 0, S, S);

    const count = 15 + v * 2;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + (h01(seed + i) - 0.5) * 0.35;
      const r0 = S * (0.13 + h01(seed + i + 50) * 0.08);
      const L = S * (0.12 + h01(seed + i + 100) * 0.17);
      const W = S * (0.022 + h01(seed + i + 150) * 0.03);
      g.save();
      g.translate(c, c);
      g.rotate(a);
      const grad = g.createLinearGradient(r0, 0, r0 + L, 0);
      grad.addColorStop(0, rgba(...rgb, 0.25));
      grad.addColorStop(0.6, rgba(...lift(rgb, 0.35), 0.9));
      grad.addColorStop(1, rgba(...hot, 1));
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(r0, -W * 0.35);
      g.quadraticCurveTo(r0 + L * 0.7, -W, r0 + L, -W * 0.55);
      g.arc(r0 + L, 0, W * 0.55, -Math.PI / 2, Math.PI / 2);
      g.quadraticCurveTo(r0 + L * 0.7, W, r0, W * 0.35);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      g.arc(r0 + L - W * 0.15, -W * 0.18, W * 0.22, 0, TAU);
      g.fill();
      g.restore();
    }
    for (let i = 0; i < 16; i++) {
      const a = h01(seed + i + 300) * TAU;
      const rr = S * (0.36 + h01(seed + i + 330) * 0.11);
      const br = S * (0.007 + h01(seed + i + 360) * 0.014);
      g.fillStyle = rgba(...hot, 0.95);
      g.beginPath();
      g.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, br, 0, TAU);
      g.fill();
    }
  });
}

/** Soft additive splash bloom used under crowns. */
export function splashGlow(rgb) {
  return glowSprite(rgb);
}

/** Paint every shared piece up front (palette pieces are painted on first use). */
export function prewarmWaterFx() {
  shadowSprite();
  flowSprite();
  mistSprite();
  fanSprite();
  glowSprite(STREAM_MID);
  beadSprite([100, 200, 255]);
  rainStreakSprite();
}

export const WATER_STREAM_RGB = STREAM_MID;
