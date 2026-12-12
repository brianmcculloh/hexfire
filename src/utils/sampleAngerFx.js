/**
 * Hexalon Sample collected: the fire gods take it badly.
 *
 *   collect  the jar's crystals burst out in a blue flash and a beam of light. While the ignition
 *            delay runs, the rings about to burn are traced as smouldering hexagons, a ring of
 *            fire tightens on the hex and embers are drawn in
 *   anger    a fire nova: white-hot flash, a flame pillar, embers flung out and a hexagonal
 *            shockwave that rolls through each ring as it ignites
 *   strike   every hex that catches is hit from above by a bolt of fire-lightning tinted by the
 *            fire type it catches, with a ground flare, a rim burst and sparks
 *
 * Everything is a pure function of age and a seed. Glows are cached sprites; bolts are batched.
 */

const TAU = Math.PI * 2;
const SQRT3 = Math.sqrt(3);
const cache = new Map();

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function radial(key, stops) {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, col] of stops) grad.addColorStop(at, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  cache.set(key, c);
  return c;
}

function blit(ctx, img, x, y, r, alpha) {
  if (alpha <= 0.004 || r <= 0) return;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
}

const whiteCore = () => radial('white', [
  [0, 'rgba(255, 255, 255, 1)'],
  [0.4, 'rgba(255, 250, 235, 0.55)'],
  [1, 'rgba(255, 240, 220, 0)'],
]);

const crystalGlow = () => radial('crystal', [
  [0, 'rgba(235, 250, 255, 1)'],
  [0.2, 'rgba(120, 200, 255, 0.85)'],
  [0.55, 'rgba(40, 130, 255, 0.25)'],
  [1, 'rgba(20, 90, 255, 0)'],
]);

const fireGlow = () => radial('fire', [
  [0, 'rgba(255, 245, 210, 1)'],
  [0.2, 'rgba(255, 170, 60, 0.85)'],
  [0.55, 'rgba(230, 70, 20, 0.28)'],
  [1, 'rgba(160, 20, 0, 0)'],
]);

const ember = () => radial('ember', [
  [0, 'rgba(255, 250, 220, 1)'],
  [0.3, 'rgba(255, 170, 60, 0.8)'],
  [1, 'rgba(255, 80, 20, 0)'],
]);

/** Glow in a fire type's own colour, quantised so the cache stays small. */
function tintGlow(rgb) {
  const q = rgb.map((v) => Math.round(v / 16) * 16);
  const [r, g, b] = q;
  return radial(`tint:${q.join(',')}`, [
    [0, 'rgba(255, 255, 255, 1)'],
    [0.18, `rgba(${Math.min(255, r + 60)}, ${Math.min(255, g + 60)}, ${Math.min(255, b + 60)}, 0.9)`],
    [0.5, `rgba(${r}, ${g}, ${b}, 0.35)`],
    [1, `rgba(${r}, ${g}, ${b}, 0)`],
  ]);
}

/** Tall soft column, for the crystal beam and the flame pillar. */
function column(key, stops) {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 128, 0, 0);
  for (const [at, col] of stops) v.addColorStop(at, col);
  g.fillStyle = v;
  g.fillRect(0, 0, 32, 128);
  g.globalCompositeOperation = 'destination-in';
  const h = g.createLinearGradient(0, 0, 32, 0);
  h.addColorStop(0, 'rgba(0,0,0,0)');
  h.addColorStop(0.5, 'rgba(0,0,0,1)');
  h.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = h;
  g.fillRect(0, 0, 32, 128);
  cache.set(key, c);
  return c;
}

const crystalBeam = () => column('beam', [
  [0, 'rgba(200, 240, 255, 1)'],
  [0.4, 'rgba(90, 180, 255, 0.6)'],
  [1, 'rgba(40, 120, 255, 0)'],
]);

const flamePillar = () => column('pillar', [
  [0, 'rgba(255, 250, 220, 1)'],
  [0.25, 'rgba(255, 180, 60, 0.85)'],
  [0.6, 'rgba(240, 80, 20, 0.4)'],
  [1, 'rgba(160, 20, 0, 0)'],
]);

/** A hex smouldering along its edges, for the hexes about to burn. */
function smoulderHex(R) {
  const key = `smoulder:${R}`;
  let c = cache.get(key);
  if (c) return c;
  const RES = 3;
  const s = Math.ceil(R * 2.1 * RES);
  c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  const m = s / 2;
  const r = R * RES;
  g.save();
  pointyHexPath(g, m, m, r * 0.97);
  g.clip();
  const grad = g.createRadialGradient(m, m, r * 0.25, m, m, r);
  grad.addColorStop(0, 'rgba(255, 60, 10, 0)');
  grad.addColorStop(0.6, 'rgba(255, 70, 15, 0.2)');
  grad.addColorStop(0.9, 'rgba(255, 140, 40, 0.7)');
  grad.addColorStop(1, 'rgba(255, 220, 140, 0.95)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  g.restore();
  g.strokeStyle = 'rgba(255, 200, 110, 0.9)';
  g.lineWidth = 1.3 * RES;
  pointyHexPath(g, m, m, r * 0.95);
  g.stroke();
  cache.set(key, c);
  return c;
}

function drawHexes(ctx, img, centers, alpha) {
  if (!centers || alpha <= 0.01) return;
  const w = img.width / 3;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  for (const c of centers) ctx.drawImage(img, c.x - w / 2, c.y - w / 2, w, w);
}

/** Flat-topped hexagon through the centres of ring `k` (pointy-top grid). */
function ringHexPath(ctx, x, y, radius) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function pointyHexPath(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function boltPath(ctx, x0, y0, x1, y1, steps, jag, rng) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  ctx.moveTo(x0, y0);
  for (let s = 1; s < steps; s++) {
    const u = s / steps;
    const off = (rng() - 0.5) * 2 * jag * Math.sin(u * Math.PI);
    ctx.lineTo(x0 + dx * u + px * off, y0 + dy * u + py * off);
  }
  ctx.lineTo(x1, y1);
}

/** Parse `hsl(h, s%, l%)` or `#rrggbb` into [r, g, b]. */
export function cssToRgb(css) {
  if (typeof css !== 'string') return [255, 140, 40];
  const hex = css.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = css.match(/hsla?\(\s*([\d.-]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i);
  if (!m) return [255, 140, 40];
  const h = ((Number(m[1]) % 360) + 360) % 360 / 360;
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/* ------------------------------------------------------------------------------------------ */

/**
 * The jar bursts, then the rings about to burn are telegraphed until the anger lands.
 * @returns {boolean} false once finished
 */
export function drawSampleCollect(ctx, o) {
  const { x, y, R, age, windup, ringCount, seed, simplified } = o;
  const end = Math.max(0.35, windup) + 0.12;
  if (age >= end) return false;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Crystal burst
  const burst = clamp01(age / 0.55);
  if (burst < 1) {
    const fl = Math.exp(-age * 9);
    blit(ctx, whiteCore(), x, y, R * (1 + age * 5), fl * 0.95);
    blit(ctx, crystalGlow(), x, y, R * (1.6 + age * 3), (1 - burst) * 0.8);
    const beam = crystalBeam();
    const bw = R * 0.9 * (1 - burst * 0.7);
    const bh = R * 4.2;
    ctx.globalAlpha = (1 - burst) * 0.85;
    ctx.drawImage(beam, x - bw / 2, y - bh, bw, bh);
    ctx.strokeStyle = `rgba(170, 230, 255, ${(1 - burst) * 0.9})`;
    ctx.lineWidth = 3 * (1 - burst) + 0.5;
    pointyHexPath(ctx, x, y, R * (0.6 + burst * 1.2));
    ctx.stroke();

    // Crystal shards: faceted chips thrown up and out
    const n = simplified ? 6 : 12;
    for (let i = 0; i < n; i++) {
      const rng = seeded(seed + i * 911);
      const a = (i / n) * TAU + rng() * 0.5;
      const v = R * (2 + rng() * 2.2);
      const t = age;
      const sx = x + Math.cos(a) * v * t * (1 - t * 0.6);
      const sy = y + Math.sin(a) * v * 0.7 * t - R * 2.4 * t + R * 5 * t * t;
      const s = R * (0.09 + rng() * 0.08) * (1 - burst * 0.5);
      const spin = a + t * (rng() < 0.5 ? -9 : 9);
      ctx.globalAlpha = (1 - burst) * 0.95;
      ctx.fillStyle = i % 3 ? 'rgba(90, 170, 255, 1)' : 'rgba(220, 245, 255, 1)';
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(spin) * s * 1.6, sy + Math.sin(spin) * s * 1.6);
      ctx.lineTo(sx + Math.cos(spin + 2.2) * s, sy + Math.sin(spin + 2.2) * s);
      ctx.lineTo(sx + Math.cos(spin + 4.0) * s, sy + Math.sin(spin + 4.0) * s);
      ctx.closePath();
      ctx.fill();
      blit(ctx, crystalGlow(), sx, sy, s * 3, (1 - burst) * 0.5);
    }
  }

  // Telegraph: the hexes about to burn smoulder in ring by ring, pulsing faster as the anger nears
  const w = Math.max(0.2, windup);
  const tele = clamp01((age - 0.05) / (w - 0.05));
  const fadeOut = clamp01((end - age) / 0.12);
  if (tele > 0) {
    const pulse = 0.7 + 0.3 * Math.sin(age * (14 + tele * 26));
    const sm = smoulderHex(R);
    const rings = o.ringCenters || [];
    for (let k = 1; k <= rings.length; k++) {
      const appear = clamp01(tele * (rings.length + 1) - (k - 1));
      if (appear <= 0) continue;
      drawHexes(ctx, sm, rings[k - 1], appear * pulse * fadeOut * (0.75 - (k - 1) * 0.1));
    }

    // A ring of fire tightening on the hex
    const close = tele * tele;
    ctx.strokeStyle = `rgba(255, 150, 60, ${0.85 * tele * fadeOut})`;
    ctx.lineWidth = 2 + tele * 3;
    pointyHexPath(ctx, x, y, R * (2.4 - close * 2.0));
    ctx.stroke();
    blit(ctx, fireGlow(), x, y, R * (0.6 + tele * 1.1), tele * 0.75 * fadeOut);

    if (!simplified) {
      for (let i = 0; i < 16; i++) {
        const u = (age * 1.6 + i * 0.618) % 1;
        const a = i * 2.39996 + u * 1.5;
        const r = R * (2.6 - u * 2.3);
        blit(ctx, ember(), x + Math.cos(a) * r, y + Math.sin(a) * r * 0.85, 2 + u * 2.5, Math.sin(u * Math.PI) * tele * fadeOut);
      }
    }
  }

  ctx.restore();
  return true;
}

/**
 * Fire nova at the collected hex; the shockwave follows the ring ignition timing.
 * @param {{ ringDelaysMs: number[] }} o
 * @returns {boolean} false once finished
 */
export function drawSampleAnger(ctx, o) {
  const { x, y, R, age, ringCount, seed, simplified } = o;
  if (age >= 1.6) return false;
  const delays = o.ringDelaysMs;
  const ringAt = (k) => (Number(delays[k]) || k * 70) / 1000;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // White-hot flash and lingering heat
  blit(ctx, whiteCore(), x, y, R * (1.5 + age * 6), Math.exp(-age * 8) * 0.95);
  blit(ctx, fireGlow(), x, y, R * (2.4 + age * 3), Math.exp(-age * 2.4) * 0.85);

  // Shockwave: a hexagon front that reaches ring k exactly when ring k ignites
  const lastAt = ringAt(ringCount);
  let front;
  if (age <= lastAt) {
    let k = 0;
    while (k < ringCount && ringAt(k + 1) < age) k++;
    const t0 = ringAt(k);
    const t1 = ringAt(k + 1);
    front = (k + clamp01((age - t0) / Math.max(0.001, t1 - t0))) * SQRT3 * R;
  } else {
    front = (ringCount + (age - lastAt) * 6) * SQRT3 * R;
  }
  const frontFade = age <= lastAt ? 1 : clamp01(1 - (age - lastAt) / 0.35);
  if (frontFade > 0 && front > 1) {
    ringHexPath(ctx, x, y, front);
    ctx.strokeStyle = `rgba(255, 80, 20, ${0.28 * frontFade})`;
    ctx.lineWidth = R * 0.9;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 170, 60, ${0.6 * frontFade})`;
    ctx.lineWidth = R * 0.25;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 245, 210, ${0.95 * frontFade})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // Each ring of hexes flares as the front crosses it, then burns out
  const sm = smoulderHex(R);
  const rings = o.ringCenters || [];
  for (let k = 1; k <= rings.length; k++) {
    const since = age - ringAt(k);
    if (since < 0 || since > 0.8) continue;
    drawHexes(ctx, sm, rings[k - 1], Math.exp(-since * 4.5) * 0.95);
  }

  // Flame pillar
  const pillarT = clamp01(age / 0.95);
  if (pillarT < 1) {
    const pillar = flamePillar();
    const flick = 0.85 + 0.15 * Math.sin(age * 60 + seed);
    const pw = R * (1.3 - pillarT * 0.6) * flick;
    const ph = R * (3.2 + Math.sin(pillarT * Math.PI) * 2.2);
    ctx.globalAlpha = (1 - pillarT) ** 1.4;
    ctx.drawImage(pillar, x - pw / 2, y - ph + R * 0.3, pw, ph);
    ctx.globalAlpha = (1 - pillarT) * 0.7;
    ctx.drawImage(pillar, x - pw * 0.25, y - ph * 0.8 + R * 0.3, pw * 0.5, ph * 0.8);
  }

  // Hex ripples off the centre
  for (let k = 0; k < 2; k++) {
    const t = (age - k * 0.1) / 0.55;
    if (t <= 0 || t >= 1) continue;
    ctx.strokeStyle = `rgba(255, 230, 170, ${(1 - t) * 0.8})`;
    ctx.lineWidth = 3 - k;
    pointyHexPath(ctx, x, y, R * (0.8 + (1 - (1 - t) ** 2) * 1.6));
    ctx.stroke();
  }

  // Embers flung out on ballistic arcs
  const n = simplified ? 14 : 34;
  for (let i = 0; i < n; i++) {
    const rng = seeded(seed + i * 4099);
    const delay = rng() * 0.08;
    const t = age - delay;
    const life = 0.8 + rng() * 0.6;
    if (t <= 0 || t >= life) continue;
    const a = rng() * TAU;
    const v = R * (2.4 + rng() * 4);
    const drag = 1 - Math.exp(-t * 2.6);
    const ex = x + Math.cos(a) * v * drag / 2.6;
    const ey = y + Math.sin(a) * v * 0.75 * drag / 2.6 - R * 1.4 * drag + R * 1.6 * t * t;
    const f = 1 - t / life;
    blit(ctx, ember(), ex, ey, 2 + rng() * 3.2, f * 0.95);
  }

  ctx.restore();
  return true;
}

/**
 * Fire-lightning strikes, one per igniting hex.
 * @param {Array<{ x: number, y: number, elapsed: number, life: number, seed: number, rgb: number[] }>} strikes
 */
export function drawSampleStrikes(ctx, strikes, R, simplified) {
  if (!strikes.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Bolts, batched into alpha buckets
  const BUCKETS = 3;
  for (let b = 0; b < BUCKETS; b++) {
    const lo = (b / BUCKETS) * 0.5;
    const hi = ((b + 1) / BUCKETS) * 0.5;
    ctx.beginPath();
    let any = false;
    for (const s of strikes) {
      const t = s.elapsed / s.life;
      if (t < lo || t >= hi) continue;
      const frame = Math.floor(s.elapsed / 40);
      if (frame % 4 === 3) continue;
      any = true;
      const rng = seeded(s.seed + frame * 7919);
      const top = seeded(s.seed)();
      const sx = s.x + (top - 0.5) * R * 1.6;
      const sy = s.y - R * (3 + top * 1.2);
      boltPath(ctx, sx, sy, s.x, s.y, 8, R * 0.32, rng);
      if (!simplified && rng() < 0.6) {
        const fu = 0.35 + rng() * 0.3;
        const fx = sx + (s.x - sx) * fu;
        const fy = sy + (s.y - sy) * fu;
        const side = rng() < 0.5 ? -1 : 1;
        boltPath(ctx, fx, fy, fx + side * R * (0.4 + rng() * 0.5), fy + R * (0.4 + rng() * 0.4), 4, R * 0.12, rng);
      }
    }
    if (!any) continue;
    const alpha = 1 - (lo + hi);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = `rgba(255, 90, 20, ${0.45 * alpha})`;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 190, 80, ${0.85 * alpha})`;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 250, 225, ${alpha})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Impacts: flare, rim burst, sparks
  for (const s of strikes) {
    const t = s.elapsed / s.life;
    const tint = tintGlow(s.rgb);
    blit(ctx, whiteCore(), s.x, s.y, R * (0.5 + t * 0.6), Math.exp(-t * 7) * 0.9);
    blit(ctx, tint, s.x, s.y, R * (0.9 + t * 0.7), (1 - t) * 0.8);
    const rim = clamp01(t / 0.6);
    if (rim < 1) {
      const [r, g, b] = s.rgb;
      ctx.globalAlpha = 1;
      ctx.strokeStyle = `rgba(${Math.min(255, r + 80)}, ${Math.min(255, g + 80)}, ${Math.min(255, b + 80)}, ${(1 - rim) * 0.9})`;
      ctx.lineWidth = 2.5 * (1 - rim) + 0.6;
      pointyHexPath(ctx, s.x, s.y, R * (0.55 + (1 - (1 - rim) ** 2) * 0.45));
      ctx.stroke();
    }
    if (!simplified) {
      for (let i = 0; i < 5; i++) {
        const rng = seeded(s.seed + i * 131);
        const a = -Math.PI / 2 + (rng() - 0.5) * 2.6;
        const v = R * (1 + rng() * 1.4);
        const st = s.elapsed / 1000;
        const px = s.x + Math.cos(a) * v * st;
        const py = s.y + Math.sin(a) * v * st + R * 3 * st * st;
        blit(ctx, ember(), px, py, 1.8 + rng() * 1.6, (1 - t) * 0.9);
      }
    }
  }

  ctx.restore();
}
