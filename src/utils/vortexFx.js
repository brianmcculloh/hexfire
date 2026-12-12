/**
 * Map vortex dressing, layered around the spinning sticker.
 *
 * Under the sticker: a gravity well, a heartbeat halo, wound spiral arms and debris that
 * spirals inward and vanishes beneath the icon. Over it: orbiting fire ribbons and, as the
 * tier climbs, a hotter core, shock rings and crackling arcs. Level 6 reads as a black hole
 * (void well, photon ring, rings that collapse inward). Fast vortexes whip: tighter-wound
 * arms, quicker orbits, white-hot speed arcs and a smeared spin.
 *
 * Every painted piece is cached; a frame is drawImage calls plus the odd bolt stroke.
 */

const TAU = Math.PI * 2;
const cache = new Map();

const PALETTES = {
  1: { core: [255, 240, 160], mid: [255, 196, 40], deep: [255, 118, 20], spark: [255, 250, 215] },
  2: { core: [255, 214, 140], mid: [255, 124, 30], deep: [215, 44, 12], spark: [255, 236, 190] },
  3: { core: [255, 184, 164], mid: [255, 56, 76], deep: [170, 12, 54], spark: [255, 214, 200] },
  4: { core: [255, 184, 240], mid: [238, 56, 196], deep: [128, 20, 170], spark: [255, 210, 245] },
  5: { core: [232, 196, 255], mid: [164, 76, 255], deep: [70, 22, 176], spark: [240, 222, 255] },
  6: { core: [236, 220, 255], mid: [140, 70, 240], deep: [12, 4, 22], spark: [214, 200, 236] },
};
const FAST_HOT = [255, 84, 120];
const WHITE = [255, 255, 255];

export function vortexPalette(level) {
  return PALETTES[Math.max(1, Math.min(6, level | 0))];
}

/** 0 at Squall, 1 at Tornado, 1.25 for the Abyss. */
function menace(level) {
  return level >= 6 ? 1.25 : (Math.max(1, level) - 1) / 4;
}

const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
const mix = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
const frac = (v) => v - Math.floor(v);

function h01(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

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

function radial(key, stops) {
  return sprite(key, 128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, color] of stops) grad.addColorStop(at, color);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

function haloSprite(level) {
  const p = vortexPalette(level);
  if (level >= 6) {
    return radial('halo6', [
      [0, rgba(p.mid, 0.06)],
      [0.46, rgba(p.mid, 0.4)],
      [0.66, rgba([96, 34, 180], 0.2)],
      [1, rgba([60, 20, 120], 0)],
    ]);
  }
  return radial(`halo${level}`, [
    [0, rgba(p.core, 0.62)],
    [0.22, rgba(p.mid, 0.46)],
    [0.55, rgba(p.deep, 0.16)],
    [1, rgba(p.deep, 0)],
  ]);
}

function wellSprite(level) {
  const p = vortexPalette(level);
  const d = level >= 6 ? [2, 0, 5] : mix([6, 2, 8], p.deep, 0.22);
  return radial(`well${level}`, [
    [0, rgba(d, level >= 6 ? 1 : 0.9)],
    [0.42, rgba(d, level >= 6 ? 0.86 : 0.58)],
    [0.74, rgba(d, 0.2)],
    [1, rgba(d, 0)],
  ]);
}

const glintSprite = (level) => {
  const p = vortexPalette(level);
  return radial(`glint${level}`, [
    [0, 'rgba(255, 255, 255, 0.95)'],
    [0.2, rgba(p.core, 0.8)],
    [0.5, rgba(p.mid, 0.28)],
    [1, rgba(p.mid, 0)],
  ]);
};

const RING_PEAK = 0.84;
function ringSprite(level) {
  const p = vortexPalette(level);
  return radial(`ring${level}`, [
    [0, rgba(p.mid, 0)],
    [0.6, rgba(p.mid, 0)],
    [0.76, rgba(p.mid, 0.45)],
    [RING_PEAK, rgba(p.core, 0.95)],
    [0.91, rgba(p.mid, 0.4)],
    [1, rgba(p.mid, 0)],
  ]);
}

/** Wound spiral arms, trailing against the spin. Fast arms wind tighter and there are more. */
function diskSprite(level, fast) {
  return sprite(`disk${level}${fast ? 'f' : ''}`, 256, 256, (g, S) => {
    const p = vortexPalette(level);
    const c = S / 2;
    const rMax = S * 0.48;
    const arms = fast ? 4 : 3;
    const tight = fast ? 3.2 : 2.3;
    const r0 = 0.15;
    const steps = 80;
    const hot = level >= 6 ? p.core : mix(p.core, WHITE, 0.3);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      const glow = pass === 0;
      g.shadowBlur = glow ? 14 : 0;
      g.shadowColor = rgba(p.mid, 0.9);
      for (let k = 0; k < arms; k++) {
        let px = 0;
        let py = 0;
        for (let j = 0; j <= steps; j++) {
          const f = j / steps;
          const rr = r0 + (1 - r0) * f;
          const th = (k / arms) * TAU - tight * Math.log(rr / r0);
          const x = c + Math.cos(th) * rr * rMax;
          const y = c + Math.sin(th) * rr * rMax;
          if (j > 0) {
            const col = f < 0.3 ? mix(hot, p.mid, f / 0.3) : mix(p.mid, p.deep, (f - 0.3) / 0.7);
            const a = Math.pow(1 - f, 1.1) * (glow ? 0.55 : 0.9);
            g.strokeStyle = rgba(col, a);
            g.lineWidth = rMax * (glow ? 0.16 : 0.07) * (1 - f * 0.75);
            g.beginPath();
            g.moveTo(px, py);
            g.lineTo(x, y);
            g.stroke();
          }
          px = x;
          py = y;
        }
      }
    }
    g.shadowBlur = 0;
    g.globalCompositeOperation = 'destination-in';
    const mask = g.createRadialGradient(c, c, 0, c, c, c);
    mask.addColorStop(0, 'rgba(0,0,0,0.35)');
    mask.addColorStop(0.25, 'rgba(0,0,0,1)');
    mask.addColorStop(0.7, 'rgba(0,0,0,0.85)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mask;
    g.fillRect(0, 0, S, S);
  });
}

const ARC_R = 0.4;
/**
 * Tapered arc: hot head at angle 0, tail fading back against the spin.
 * `speed` is the thin white-hot whip used by fast vortexes.
 */
function arcSprite(level, speed) {
  return sprite(speed ? 'arcSpeed' : `arc${level}`, 256, 256, (g, S) => {
    const p = vortexPalette(level);
    const c = S / 2;
    const rad = S * ARC_R;
    const len = speed ? 1.25 : 2.3;
    const segs = 44;
    g.lineCap = 'round';
    g.globalCompositeOperation = 'lighter';
    g.shadowColor = speed ? rgba(FAST_HOT, 0.9) : rgba(p.mid, 0.95);
    g.shadowBlur = speed ? 8 : 12;
    for (let j = 0; j < segs; j++) {
      const f = (j + 1) / segs;
      const a0 = -len * (1 - j / segs);
      const a1 = -len * (1 - f);
      let col;
      if (speed) col = mix(FAST_HOT, WHITE, f * f);
      else if (level >= 6) col = f > 0.8 ? mix(p.mid, p.core, (f - 0.8) / 0.2) : mix([60, 20, 120], p.mid, f / 0.8);
      else col = f > 0.8 ? mix(p.mid, mix(p.core, WHITE, 0.5), (f - 0.8) / 0.2) : mix(p.deep, p.mid, f / 0.8);
      g.strokeStyle = rgba(col, Math.pow(f, 1.5));
      g.lineWidth = speed ? 1.2 + 3.4 * f * f : 2 + 9 * Math.pow(f, 1.4);
      g.beginPath();
      g.arc(c, c, rad, a0, a1 + 0.01);
      g.stroke();
    }
    g.shadowBlur = 0;
    const hx = c + rad;
    const hr = speed ? 7 : 12;
    const head = g.createRadialGradient(hx, c, 0, hx, c, hr);
    head.addColorStop(0, 'rgba(255,255,255,0.95)');
    head.addColorStop(0.4, rgba(speed ? FAST_HOT : p.core, 0.6));
    head.addColorStop(1, rgba(speed ? FAST_HOT : p.mid, 0));
    g.fillStyle = head;
    g.fillRect(hx - hr, c - hr, hr * 2, hr * 2);
  });
}

/** Horizontal capsule streak, head on the right. */
function streakSprite(key, rgb) {
  return sprite(`streak${key}`, 64, 16, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, rgba(rgb, 0));
    grad.addColorStop(0.65, rgba(rgb, 0.7));
    grad.addColorStop(0.9, rgba(mix(rgb, WHITE, 0.6), 1));
    grad.addColorStop(1, rgba(WHITE, 0));
    g.shadowColor = rgba(rgb, 0.9);
    g.shadowBlur = 4;
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(w / 2, h / 2, w / 2 - 2, h / 2 - 4, 0, 0, TAU);
    g.fill();
  });
}

/** Ring of dark churning cloud: the storm wall the upper tiers drag around them. */
function stormWallSprite(level) {
  return sprite(`storm${level}`, 256, 256, (g, S) => {
    const p = vortexPalette(level);
    const c = S / 2;
    const tint = level >= 6 ? [6, 2, 12] : mix([10, 6, 14], p.deep, 0.35);
    let seed = 0x5eed + level * 131;
    const rnd = () => h01(seed++);
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * TAU + rnd() * 0.3;
      const rr = S * (0.3 + rnd() * 0.12);
      const pr = S * (0.07 + rnd() * 0.08);
      const x = c + Math.cos(a) * rr;
      const y = c + Math.sin(a) * rr;
      const grad = g.createRadialGradient(x, y, 0, x, y, pr);
      grad.addColorStop(0, rgba(tint, 0.5 + rnd() * 0.3));
      grad.addColorStop(1, rgba(tint, 0));
      g.fillStyle = grad;
      g.fillRect(x - pr, y - pr, pr * 2, pr * 2);
    }
    // Hot rim catching light on the inside edge of the wall
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 18; i++) {
      const a = rnd() * TAU;
      const len = 0.25 + rnd() * 0.5;
      g.strokeStyle = rgba(p.mid, 0.12 + rnd() * 0.12);
      g.lineWidth = S * (0.008 + rnd() * 0.012);
      g.beginPath();
      g.arc(c, c, S * (0.26 + rnd() * 0.06), a, a + len);
      g.stroke();
    }
  });
}

const voidMoteSprite = () => radial('voidMote', [
  [0, 'rgba(4, 0, 10, 0.95)'],
  [0.5, 'rgba(20, 6, 36, 0.6)'],
  [1, 'rgba(30, 10, 50, 0)'],
]);

/** Sharp-ish double thump for the upper tiers, a slow swell below. 0..~1. */
function pulse(t, level, phase) {
  if (level < 4) return 0.5 + 0.5 * Math.sin(t * (2 + level * 0.45) + phase);
  const rate = level >= 6 ? 0.95 : level === 5 ? 0.85 : 0.72;
  const f = frac(t * rate + phase / TAU);
  const a = f / 0.07;
  const b = (f - 0.2) / 0.07;
  const c = (f - 1) / 0.07;
  return Math.exp(-a * a) + 0.65 * Math.exp(-b * b) + Math.exp(-c * c);
}

let bA = 1, bB = 0, bC = 0, bD = 1, bE = 0, bF = 0;
function captureBase(ctx) {
  const m = ctx.getTransform();
  bA = m.a; bB = m.b; bC = m.c; bD = m.d; bE = m.e; bF = m.f;
}
function resetBase(ctx) {
  ctx.setTransform(bA, bB, bC, bD, bE, bF);
}
/** drawImage in a frame translated to (px, py) and rotated by (cos, sin), composed onto the base. */
function drawRot(ctx, img, px, py, cos, sin, dx, dy, w, h) {
  ctx.setTransform(
    bA * cos + bC * sin,
    bB * cos + bD * sin,
    bC * cos - bA * sin,
    bD * cos - bB * sin,
    bA * px + bC * py + bE,
    bB * px + bD * py + bF
  );
  ctx.drawImage(img, dx, dy, w, h);
}
function drawSpun(ctx, img, x, y, ang, half) {
  drawRot(ctx, img, x, y, Math.cos(ang), Math.sin(ang), -half, -half, half * 2, half * 2);
}

function idSeed(phase) {
  return Math.floor(phase * 1000) | 0;
}

/**
 * Layers beneath the sticker.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, R: number, level: number, fast: boolean, t: number, phase: number,
 *   spin: number, motion?: number, simplified?: boolean, density?: number,
 *   trail?: { x: number, y: number, k: number } | null }} o
 */
export function drawVortexUnder(ctx, o) {
  const { x, y, R, level, fast, phase, spin } = o;
  const motion = o.motion ?? 1;
  const t = motion ? o.t : 0;
  const m = menace(level);
  const ang = t * spin * TAU + phase;
  const beat = motion ? pulse(t, level, phase) : 0.5;
  const halo = haloSprite(level);

  ctx.save();
  captureBase(ctx);

  ctx.globalCompositeOperation = 'lighter';
  if (o.trail && motion) {
    const n = fast ? 7 : 4;
    for (let i = 1; i <= n; i++) {
      const f = i / (n + 1);
      const r = R * (1.1 - 0.6 * f);
      ctx.globalAlpha = (1 - f) * (fast ? 0.55 : 0.4) * o.trail.k;
      ctx.drawImage(halo, x + (o.trail.x - x) * f - r, y + (o.trail.y - y) * f - r, r * 2, r * 2);
    }
  }

  ctx.globalCompositeOperation = 'source-over';
  if (level >= 3) {
    const sr = R * (1.75 + 0.25 * m);
    ctx.globalAlpha = Math.min(0.8, (m - 0.25) * 0.75);
    drawSpun(ctx, stormWallSprite(level), x, y, ang * 0.32, sr);
    resetBase(ctx);
  }
  const wr = R * (1.02 + 0.3 * m) * (level >= 6 ? 1 + 0.04 * beat : 1);
  ctx.globalAlpha = level >= 6 ? 0.95 : 0.42 + 0.32 * m;
  ctx.drawImage(wellSprite(level), x - wr, y - wr, wr * 2, wr * 2);

  ctx.globalCompositeOperation = 'lighter';
  const hr = R * (1.3 + 0.45 * m) * (1 + 0.07 * beat);
  ctx.globalAlpha = Math.min(1, (0.3 + 0.18 * m) * (0.75 + 0.4 * beat) * (fast ? 1.12 : 1));
  ctx.drawImage(halo, x - hr, y - hr, hr * 2, hr * 2);

  const disk = diskSprite(level, fast);
  const dr = R * (1.32 + 0.38 * Math.min(1, m)) * (fast ? 1.06 : 1);
  const diskA = Math.min(1, (level >= 6 ? 0.7 : 0.62 + 0.22 * m) * (0.85 + 0.2 * beat));
  const dAng = ang * 0.8;
  if (fast && motion) {
    const lag = Math.min(0.5, 0.05 * spin * TAU);
    ctx.globalAlpha = diskA * 0.42;
    drawSpun(ctx, disk, x, y, dAng - lag, dr);
    ctx.globalAlpha = diskA * 0.2;
    drawSpun(ctx, disk, x, y, dAng - lag * 2, dr);
  }
  ctx.globalAlpha = diskA;
  drawSpun(ctx, disk, x, y, dAng, dr);
  ctx.globalAlpha = Math.min(1, diskA * 1.15);
  drawSpun(ctx, disk, x, y, ang * 1.5 + 1.3, dr * 0.62);
  resetBase(ctx);

  if (o.simplified) {
    ctx.restore();
    return;
  }

  const p = vortexPalette(level);
  const seed = idSeed(phase);
  const density = o.density ?? 1;
  const n = Math.round((6 + level * 3.5) * (fast ? 1.35 : 1) * density);
  const outer = R * (1.6 + 0.4 * m);
  const inner = R * 0.32;
  const midStreak = streakSprite(`m${level}`, p.mid);
  const hotStreak = fast ? streakSprite('fast', FAST_HOT) : streakSprite(`s${level}`, p.spark);
  const whirl = fast ? 4.4 : 2.6;
  const period = (fast ? 0.68 : 1.25) / (1 + 0.15 * m);
  for (let i = 0; i < n; i++) {
    const k = seed + i * 7;
    const s1 = h01(k + 1);
    const s2 = h01(k + 2);
    const s3 = h01(k + 3);
    const s4 = h01(k + 4);
    const T = period * (0.75 + 0.5 * s2);
    const u = motion ? frac(t / T + s1) : s1;
    const rad = inner + (outer - inner) * Math.pow(1 - u, 1.1);
    const a = s3 * TAU + ang * 0.6 + u * u * whirl;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    const dir = a + Math.PI / 2 + 0.45;
    const len = (4 + 12 * u) * (fast ? 1.7 : 1);
    const wid = 2.2 + 1.4 * s4;
    ctx.globalAlpha = Math.min(1, u * 4) * Math.pow(1 - u, 0.5) * 0.95;
    drawRot(ctx, s4 < 0.32 ? hotStreak : midStreak, px, py, Math.cos(dir), Math.sin(dir), -len, -wid / 2, len * 1.25, wid);
  }

  if (level >= 6) {
    ctx.globalCompositeOperation = 'source-over';
    const vm = voidMoteSprite();
    const vn = Math.round(9 * density);
    for (let i = 0; i < vn; i++) {
      const k = seed + 500 + i * 5;
      const u = motion ? frac(t / (period * (0.8 + 0.6 * h01(k))) + h01(k + 1)) : h01(k + 1);
      const rad = inner + (outer * 1.1 - inner) * Math.pow(1 - u, 1.2);
      const a = h01(k + 2) * TAU + ang * 0.5 + u * u * 3;
      const s = R * (0.1 + 0.08 * h01(k + 3)) * (1 - u * 0.6);
      ctx.globalAlpha = Math.min(1, u * 3) * (1 - u * 0.4);
      resetBase(ctx);
      ctx.drawImage(vm, x + Math.cos(a) * rad - s, y + Math.sin(a) * rad - s, s * 2, s * 2);
    }
  }
  ctx.restore();
}

/**
 * Layers above the sticker.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Parameters<typeof drawVortexUnder>[1]} o
 */
export function drawVortexOver(ctx, o) {
  const { x, y, R, level, fast, phase, spin } = o;
  const motion = o.motion ?? 1;
  const t = motion ? o.t : 0;
  const m = menace(level);
  const ang = t * spin * TAU + phase;
  const beat = motion ? pulse(t, level, phase) : 0.5;
  const p = vortexPalette(level);

  ctx.save();
  captureBase(ctx);
  ctx.globalCompositeOperation = 'lighter';

  const ribbon = arcSprite(level, false);
  const count = level >= 5 ? 4 : level >= 3 ? 3 : 2;
  for (let i = 0; i < count; i++) {
    const rr = R * (0.72 + 0.1 * i + 0.07 * Math.min(1, m));
    const sp = (fast ? 1.9 : 1.2) + 0.28 * i;
    ctx.globalAlpha = Math.min(1, 0.55 + 0.22 * m + 0.12 * beat) * (1 - i * 0.12);
    drawSpun(ctx, ribbon, x, y, ang * sp + (i / count) * TAU + i * 0.7, rr / ARC_R / 2);
  }

  if (fast) {
    const whip = arcSprite(level, true);
    for (let k = 0; k < 5; k++) {
      const rr = R * (1.0 + 0.11 * k);
      const flick = motion ? 0.5 + 0.5 * Math.sin(t * (23 + k * 5) + k * 2.1) : 0.6;
      ctx.globalAlpha = 0.35 + 0.5 * flick;
      drawSpun(ctx, whip, x, y, ang * (2.5 + 0.3 * k) + k * 1.7, rr / ARC_R / 2);
    }
  }
  resetBase(ctx);

  if (level < 6) {
    const gr = R * (0.3 + 0.12 * m) * (1 + 0.25 * beat);
    ctx.globalAlpha = Math.min(1, 0.3 + 0.12 * m + 0.3 * beat);
    ctx.drawImage(glintSprite(level), x - gr, y - gr, gr * 2, gr * 2);
  } else {
    const pr = (R * 0.66 * (1 + 0.035 * beat)) / RING_PEAK;
    ctx.globalAlpha = Math.min(1, 0.5 + 0.35 * beat);
    ctx.drawImage(ringSprite(level), x - pr, y - pr, pr * 2, pr * 2);
  }

  if (level >= 5 && motion) {
    const P = (level >= 6 ? 1.15 : 1.5) * (fast ? 0.7 : 1);
    const ring = ringSprite(level);
    for (let j = 0; j < 2; j++) {
      const u = frac(t / P + phase / TAU + j * 0.5);
      let rr;
      if (level >= 6) {
        rr = R * (2.1 - 1.4 * u);
        ctx.globalAlpha = Math.sin(Math.PI * u) * 0.5;
      } else {
        rr = R * (0.75 + 1.3 * u);
        ctx.globalAlpha = (1 - u) * (1 - u) * 0.55;
      }
      const d = rr / RING_PEAK;
      ctx.drawImage(ring, x - d, y - d, d * 2, d * 2);
    }
  }

  if (level >= 4 && motion && !o.simplified) {
    drawCrackle(ctx, x, y, R, level, fast, t, phase, p, m);
  }
  ctx.restore();
}

function drawCrackle(ctx, x, y, R, level, fast, t, phase, p, m) {
  const rate = (0.35 + (level - 3) * 0.55) * (fast ? 1.5 : 1);
  const v = t * rate + phase;
  const slot = Math.floor(v);
  const local = (v - slot) / rate;
  const life = 0.17;
  if (local > life) return;
  const k = (slot * 977 + idSeed(phase)) | 0;
  if (h01(k) > 0.8) return;
  const fade = 1 - local / life;
  const flash = fade * (local < 0.05 || local > 0.09 ? 1 : 0.45);

  const a0 = h01(k + 1) * TAU;
  const swing = (h01(k + 2) - 0.5) * 1.2;
  const r0 = R * 0.5;
  const r1 = R * (1.45 + 0.3 * m);
  const pts = 7;
  ctx.beginPath();
  let fx = 0;
  let fy = 0;
  for (let i = 0; i <= pts; i++) {
    const f = i / pts;
    const a = a0 + swing * f;
    const rr = r0 + (r1 - r0) * f;
    const j = i === 0 || i === pts ? 0 : (h01(k + 10 + i) - 0.5) * R * 0.34;
    const px = x + Math.cos(a) * rr - Math.sin(a) * j;
    const py = y + Math.sin(a) * rr + Math.cos(a) * j;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
    if (i === 3) {
      fx = px;
      fy = py;
    }
  }
  const fa = a0 + swing * 0.4 + (h01(k + 30) < 0.5 ? -0.6 : 0.6);
  ctx.moveTo(fx, fy);
  ctx.lineTo(fx + Math.cos(fa) * R * 0.32 + (h01(k + 31) - 0.5) * 6, fy + Math.sin(fa) * R * 0.32);
  ctx.lineTo(fx + Math.cos(fa + 0.3) * R * 0.55, fy + Math.sin(fa + 0.3) * R * 0.55);

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.globalAlpha = flash * 0.55;
  ctx.strokeStyle = rgba(fast ? FAST_HOT : p.mid, 1);
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.globalAlpha = flash;
  ctx.strokeStyle = rgba(level >= 6 ? p.core : mix(p.core, WHITE, 0.6), 1);
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

/**
 * Extinguish: the sticker spins up and is swallowed, then the well bursts.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, R: number, level: number, fast: boolean, angle0: number, spin: number,
 *   startMs: number, seed: number, spriteW: number, spriteH: number }} fx
 * @param {number} nowMs
 * @param {CanvasImageSource | null} img
 * @returns {boolean} false once finished
 */
export function drawVortexCollapse(ctx, fx, nowMs, img) {
  const dur = 0.85;
  const age = (nowMs - fx.startMs) / 1000;
  if (age >= dur) return false;
  const u = Math.max(0, age / dur);
  const { x, y, R, level, fast } = fx;
  const p = vortexPalette(level);
  const SPLIT = 0.42;

  ctx.save();
  captureBase(ctx);

  const uA = Math.min(1, u / SPLIT);
  if (uA < 1) {
    const sc = 1 - Math.pow(uA, 1.6);
    const ang = fx.angle0 + fx.spin * TAU * age + uA * uA * TAU * 2.4;
    ctx.globalCompositeOperation = 'lighter';
    const hr = R * (0.4 + 1.3 * (1 - uA));
    ctx.globalAlpha = 0.65;
    ctx.drawImage(haloSprite(level), x - hr, y - hr, hr * 2, hr * 2);

    const streak = streakSprite(fast ? 'fast' : `s${level}`, fast ? FAST_HOT : p.spark);
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + h01(fx.seed + i) * 0.4 + uA * 2.2;
      const rad = R * (0.2 + 1.7 * Math.pow(1 - uA, 1.4));
      const dir = a + Math.PI * 0.85;
      const len = 8 + 16 * uA;
      ctx.globalAlpha = Math.min(1, uA * 3) * 0.9;
      drawRot(ctx, streak, x + Math.cos(a) * rad, y + Math.sin(a) * rad, Math.cos(dir), Math.sin(dir), -len, -1.6, len * 1.2, 3.2);
    }

    if (img && sc > 0.02) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      const w = fx.spriteW * sc;
      const h = fx.spriteH * sc;
      drawRot(ctx, img, x, y, Math.cos(ang), Math.sin(ang), -w / 2, -h / 2, w, h);
    }
    resetBase(ctx);
  }

  ctx.globalCompositeOperation = 'lighter';
  if (u > SPLIT - 0.04 && u < 0.75) {
    const f = (u - (SPLIT - 0.04)) / (0.75 - SPLIT + 0.04);
    const r = R * (0.5 + 2.2 * f);
    ctx.globalAlpha = (1 - f) * (1 - f);
    ctx.drawImage(glintSprite(level), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha *= 0.8;
    ctx.drawImage(haloSprite(level), x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
  }

  if (u > SPLIT) {
    const uB = (u - SPLIT) / (1 - SPLIT);
    const eo = 1 - Math.pow(1 - uB, 3);
    const ring = ringSprite(level);
    let d = (R * (0.4 + 2.5 * eo)) / RING_PEAK;
    ctx.globalAlpha = Math.pow(1 - uB, 1.5) * 0.9;
    ctx.drawImage(ring, x - d, y - d, d * 2, d * 2);
    d = (R * (0.3 + 1.6 * eo)) / RING_PEAK;
    ctx.globalAlpha = Math.pow(1 - uB, 2) * 0.6;
    ctx.drawImage(ring, x - d, y - d, d * 2, d * 2);

    const hot = streakSprite(fast ? 'fast' : `s${level}`, fast ? FAST_HOT : p.spark);
    const warm = streakSprite(`m${level}`, p.mid);
    const n = 12 + level * 2;
    for (let i = 0; i < n; i++) {
      const s = h01(fx.seed + 100 + i);
      const a = h01(fx.seed + 200 + i) * TAU;
      const dist = R * (0.35 + (1.6 + 1.2 * s) * eo);
      const len = 6 + 16 * (1 - uB);
      ctx.globalAlpha = Math.pow(1 - uB, 1.2);
      const c = Math.cos(a);
      const sn = Math.sin(a);
      drawRot(ctx, i & 1 ? hot : warm, x + c * dist, y + sn * dist, c, sn, -len, -1.8, len * 1.25, 3.6);
    }
    resetBase(ctx);

    if (level >= 6) {
      ctx.globalCompositeOperation = 'source-over';
      const vm = voidMoteSprite();
      for (let i = 0; i < 10; i++) {
        const a = h01(fx.seed + 300 + i) * TAU;
        const dist = R * (0.3 + 1.4 * eo * (0.6 + 0.4 * h01(fx.seed + 400 + i)));
        const s = R * 0.16 * (1 - uB * 0.5);
        ctx.globalAlpha = 1 - uB;
        ctx.drawImage(vm, x + Math.cos(a) * dist - s, y + Math.sin(a) * dist - s, s * 2, s * 2);
      }
    }
  }
  ctx.restore();
  return true;
}

/** Paint every cached piece up front so the first vortex on screen doesn't hitch. */
export function prewarmVortexFx() {
  for (let level = 1; level <= 6; level++) {
    haloSprite(level);
    wellSprite(level);
    glintSprite(level);
    ringSprite(level);
    if (level >= 3) stormWallSprite(level);
    diskSprite(level, false);
    diskSprite(level, true);
    arcSprite(level, false);
    arcSprite(level, true);
    const p = vortexPalette(level);
    streakSprite(`m${level}`, p.mid);
    streakSprite(`s${level}`, p.spark);
  }
  streakSprite('fast', FAST_HOT);
  voidMoteSprite();
}
