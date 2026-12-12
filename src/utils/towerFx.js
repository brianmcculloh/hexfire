/**
 * Tower presence on the map: what makes a turret read as a solid machine bolted to its hex
 * instead of a sticker on the board.
 *
 * Under the tower: a soft contact shadow and an occluded socket, plus an energy glow in the
 * tower's colour that strengthens with power level and breathes slowly.
 * On the turret: a drop shadow cast from its own silhouette (sells height above the pad), an
 * occasional specular sheen sliding across the metal, and a recoil / muzzle splash when a
 * bomb-family tower fires.
 *
 * Everything painted is cached (per colour, per silhouette canvas); a frame is drawImage calls.
 */

const TAU = Math.PI * 2;
const cache = new Map();

const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const frac = (v) => v - Math.floor(v);

function sprite(key, w, h, paint) {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  cache.set(key, c);
  return c;
}

/** Signature colour per tower family (matches the pad art). */
const TYPE_RGB = {
  jet: [255, 70, 110],
  spread: [140, 240, 70],
  rain: [80, 200, 255],
  pulsing: [255, 160, 50],
  bomber: [230, 80, 255],
  sentinel: [255, 205, 70],
  perimeter: [90, 130, 255],
  charge: [205, 255, 70],
};

export function towerTypeRgb(type) {
  return TYPE_RGB[type] || [140, 210, 255];
}

/** Contact shadow + occluded socket, wider than tall (board is seen from slightly above). */
const groundShadow = () => sprite('ground', 128, 96, (g, w, h) => {
  g.translate(w / 2, h / 2);
  g.scale(1, h / w);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, w / 2);
  grad.addColorStop(0, 'rgba(6,8,16,0.78)');
  grad.addColorStop(0.5, 'rgba(6,8,16,0.5)');
  grad.addColorStop(0.78, 'rgba(6,8,16,0.18)');
  grad.addColorStop(1, 'rgba(6,8,16,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, w / 2, 0, TAU);
  g.fill();
});

/** Energy pool in the tower colour: hollow centre (the pad covers it), bright rim falloff. */
const energySprite = (rgb) => sprite(`energy:${rgb.join(',')}`, 128, 128, (g, w) => {
  const c = w / 2;
  const grad = g.createRadialGradient(c, c, c * 0.25, c, c, c);
  grad.addColorStop(0, rgba(rgb, 0));
  grad.addColorStop(0.42, rgba(rgb, 0.5));
  grad.addColorStop(0.62, rgba(rgb, 0.24));
  grad.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, w);
});

/** Thin hex rim light hugging the socket. */
const rimSprite = (rgb) => sprite(`rim:${rgb.join(',')}`, 128, 128, (g, w) => {
  const c = w / 2;
  const r = c - 8;
  const path = () => {
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + (i * TAU) / 6;
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
  };
  g.lineJoin = 'round';
  g.strokeStyle = rgba(rgb, 0.28);
  g.lineWidth = 9;
  path();
  g.stroke();
  g.strokeStyle = rgba(rgb.map((v) => v + (255 - v) * 0.5), 0.75);
  g.lineWidth = 2.2;
  path();
  g.stroke();
});

/** Small hot spark in the tower colour. */
const sparkSprite = (rgb) => sprite(`spark:${rgb.join(',')}`, 48, 48, (g, w) => {
  const c = w / 2;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, rgba(rgb.map((v) => v + (255 - v) * 0.4), 0.85));
  grad.addColorStop(0.5, rgba(rgb, 0.22));
  grad.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, w);
});

/** Footprint of the baked ground sprite, in hex radii. */
const GROUND_SPAN = 2.3;
const GROUND_PX = 176;

/**
 * Shadow, energy pool and rim pre-composited into one source-over sprite per (type, power),
 * so the under-tower pass is a single drawImage with no composite switching.
 */
const groundSprite = (type, power, blessed) => sprite(
  blessed ? 'g:blessed' : `g:${type}:${power}`,
  GROUND_PX,
  GROUND_PX,
  (g, w) => {
    const c = w / 2;
    const u = w / GROUND_SPAN; // px per hex radius
    const sw = u * 1.78;
    g.globalAlpha = 0.62;
    g.drawImage(groundShadow(), c - sw / 2 + u * 0.04, c - sw * 0.375 + u * 0.12, sw, sw * 0.75);
    if (blessed) return;
    const rgb = towerTypeRgb(type);
    g.globalAlpha = 0.2 + (power - 1) * 0.11;
    const es = u * 2.05;
    g.drawImage(energySprite(rgb), c - es / 2, c - es / 2, es, es);
    if (power >= 2) {
      g.globalAlpha = Math.min(0.8, 0.18 + (power - 2) * 0.15);
      const rs = u * 1.84 * (64 / 56);
      g.drawImage(rimSprite(rgb), c - rs / 2, c - rs / 2, rs, rs);
    }
  },
);

/**
 * Under-tower pass: contact shadow, energy pool and rim light.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x hex centre
 * @param {number} y
 * @param {number} R hex radius
 * @param {{ type: string, power?: number, t?: number, phase?: number, motion?: number, blessed?: boolean }} o
 */
export function drawTowerGround(ctx, x, y, R, o) {
  const power = Math.max(1, Math.min(5, o.power || 1));
  const motion = o.motion ?? 1;
  const t = (o.t || 0) * motion;
  const phase = o.phase || 0;
  const base = ctx.globalAlpha;

  // Blessing paints its own sigil here; the energy pool would muddy it.
  const blessed = !!o.blessed;
  const breathe = 0.5 + 0.5 * Math.sin(t * 1.7 + phase * TAU);
  ctx.globalAlpha = base * (blessed ? 1 : 0.86 + 0.14 * breathe);
  const gs = R * GROUND_SPAN;
  ctx.drawImage(groundSprite(o.type, power, blessed), x - gs / 2, y - gs / 2, gs, gs);

  // Light running around the socket rim: one at power 3, two at 4, three at 5.
  const runners = !blessed && motion ? Math.max(0, power - 2) : 0;
  if (runners) {
    const spark = sparkSprite(towerTypeRgb(o.type));
    const rr = R * 0.92;
    const ss = R * 0.5;
    ctx.globalAlpha = base * 0.95;
    for (let i = 0; i < runners; i++) {
      const f = frac(t * 0.16 + phase + i / runners) * 6;
      const k = Math.floor(f);
      const u = f - k;
      const a0 = Math.PI / 6 + (k * TAU) / 6;
      const a1 = a0 + TAU / 6;
      const px = x + rr * (Math.cos(a0) + (Math.cos(a1) - Math.cos(a0)) * u);
      const py = y + rr * (Math.sin(a0) + (Math.sin(a1) - Math.sin(a0)) * u);
      ctx.drawImage(spark, px - ss / 2, py - ss / 2, ss, ss);
    }
  }
  ctx.globalAlpha = base;
}

const silhouettes = new WeakMap();

/** Solid dark silhouette of a (cached, pre-scaled) sprite canvas. */
export function silhouetteOf(src) {
  let s = silhouettes.get(src);
  if (s) return s;
  s = document.createElement('canvas');
  s.width = src.width;
  s.height = src.height;
  const g = s.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = 'rgb(8,10,20)';
  g.fillRect(0, 0, s.width, s.height);
  silhouettes.set(src, s);
  return s;
}

const SHEEN_FRAMES = 12;
const sheens = new WeakMap();

/** Sheen band baked at one sweep position, masked to the sprite's opaque pixels. */
function sheenFrame(src, i) {
  let frames = sheens.get(src);
  if (!frames) {
    frames = new Array(SHEEN_FRAMES).fill(null);
    sheens.set(src, frames);
  }
  let f = frames[i];
  if (f) return f;
  const sw = src.width;
  const shh = src.height;
  f = document.createElement('canvas');
  f.width = sw;
  f.height = shh;
  const g = f.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  const u = i / (SHEEN_FRAMES - 1);
  const span = sw + shh;
  const cx = -shh + span * u * 1.2;
  const grad = g.createLinearGradient(cx, 0, cx + shh * 0.9, shh);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.56, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, sw, shh);
  frames[i] = f;
  return f;
}

/**
 * Specular band sliding across a sprite's opaque pixels.
 * @param {CanvasRenderingContext2D} ctx (already transformed like the sprite)
 * @param {HTMLCanvasElement} src pre-scaled sprite (stable cache entry)
 * @param {number} u 0..1 sweep progress
 */
export function drawSpriteSheen(ctx, src, dx, dy, w, h, u) {
  if (!src.width || !src.height) return;
  const i = Math.min(SHEEN_FRAMES - 1, Math.max(0, Math.round(u * (SHEEN_FRAMES - 1))));
  const prev = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(sheenFrame(src, i), dx, dy, w, h);
  ctx.globalCompositeOperation = prev;
}

/**
 * Sheen progress for a tower right now: a short sweep every ~7s, staggered per tower.
 * @returns {number} -1 when idle, else 0..1
 */
export function sheenPhase(tSec, phase) {
  const period = 7.5;
  const k = frac(tSec / period + phase);
  const dur = 0.75 / period;
  return k < dur ? k / dur : -1;
}

/** Recoil offset (px, along -aim) and splash progress after a shot. */
export function recoilAt(msSinceShot) {
  if (!(msSinceShot >= 0) || msSinceShot > 220) return 0;
  const k = msSinceShot / 220;
  return Math.pow(1 - k, 2.2);
}

const muzzleSprite = (rgb) => sprite(`muzzle:${rgb.join(',')}`, 64, 64, (g, w) => {
  const c = w / 2;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.25, rgba(rgb, 0.7));
  grad.addColorStop(0.6, rgba(rgb, 0.18));
  grad.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, w);
  // Spray petals
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    g.save();
    g.translate(c, c);
    g.rotate(a);
    const pg = g.createLinearGradient(4, 0, c, 0);
    pg.addColorStop(0, rgba(rgb, 0.5));
    pg.addColorStop(1, rgba(rgb, 0));
    g.fillStyle = pg;
    g.beginPath();
    g.ellipse(c * 0.5, 0, c * 0.48, 2.6, 0, 0, TAU);
    g.fill();
    g.restore();
  }
});

/**
 * Water burst at a muzzle right after a shot.
 * @param {number} k 1 at the shot, falling to 0
 */
export function drawMuzzleSplash(ctx, x, y, angle, size, rgb, k) {
  if (k <= 0.02) return;
  const base = ctx.globalAlpha;
  ctx.globalAlpha = base * Math.min(1, k * 1.1);
  const s = size * (0.7 + (1 - k) * 0.9);
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  // translate · rotate · scale(1.25, 0.85), and its inverse afterwards
  ctx.transform(ca * 1.25, sa * 1.25, -sa * 0.85, ca * 0.85, x, y);
  ctx.drawImage(muzzleSprite(rgb), -s / 2, -s / 2, s, s);
  ctx.transform(ca / 1.25, -sa / 0.85, sa / 1.25, ca / 0.85, 0, 0);
  ctx.translate(-x, -y);
  ctx.globalAlpha = base;
}

export function prewarmTowerFx() {
  groundShadow();
  for (const k of Object.keys(TYPE_RGB)) {
    energySprite(TYPE_RGB[k]);
    rimSprite(TYPE_RGB[k]);
  }
}
