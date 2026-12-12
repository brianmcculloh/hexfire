/**
 * Map consumables: the E.M.P. and the Hexelixir.
 *
 *   E.M.P.     the device charges on a dashed capacitor ring while lightning crawls over it and
 *              motes spiral in. In the final half second the field collapses into a white core,
 *              then the blast throws a fresnel dome, radial bolts and a shockwave front that rolls
 *              across the whole map in step with the ring-by-ring extinguish.
 *   Hexelixir  the bottle floats on a blooming petal sigil, bubbling and breathing light. The
 *              heal opens with a bloom burst, vines grow out to each tower and land with a
 *              renewal flare, then healing motes spiral up each tower until the heal ends.
 *
 * Gradients and glyphs are painted once into cached canvases; a frame is drawImage calls and a
 * few batched strokes.
 */

const RES = 3;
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

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sprite(key, w, h, paint) {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  paint(c.getContext('2d'), c);
  cache.set(key, c);
  return c;
}

function hexPath(g, x, y, r, rot = 0) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30) + rot;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

function radial(key, stops) {
  return sprite(key, 64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, color] of stops) grad.addColorStop(at, color);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

function blit(ctx, img, x, y, r, alpha) {
  if (alpha <= 0.004 || r <= 0) return;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
}

/* ------------------------------------------------------------------------------------------ */
/* Shared sprites                                                                              */
/* ------------------------------------------------------------------------------------------ */

const empGlow = () => radial('empGlow', [
  [0, 'rgba(235, 252, 255, 1)'],
  [0.18, 'rgba(120, 220, 255, 0.85)'],
  [0.5, 'rgba(40, 150, 255, 0.28)'],
  [1, 'rgba(20, 90, 255, 0)'],
]);

const empSpark = () => radial('empSpark', [
  [0, 'rgba(255, 255, 255, 1)'],
  [0.3, 'rgba(150, 235, 255, 0.8)'],
  [1, 'rgba(60, 170, 255, 0)'],
]);

const whiteCore = () => radial('whiteCore', [
  [0, 'rgba(255, 255, 255, 1)'],
  [0.4, 'rgba(255, 255, 255, 0.55)'],
  [1, 'rgba(255, 255, 255, 0)'],
]);

const darkPool = () => radial('darkPool', [
  [0, 'rgba(0, 6, 20, 0.6)'],
  [0.6, 'rgba(0, 6, 20, 0.3)'],
  [1, 'rgba(0, 6, 20, 0)'],
]);

/** Bright rim, hollow middle: reads as an energy bubble rather than a disc. */
const empDome = () => sprite('empDome', 128, 128, (g) => {
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(80, 180, 255, 0)');
  grad.addColorStop(0.55, 'rgba(80, 190, 255, 0.12)');
  grad.addColorStop(0.82, 'rgba(150, 230, 255, 0.55)');
  grad.addColorStop(0.93, 'rgba(240, 255, 255, 0.95)');
  grad.addColorStop(1, 'rgba(120, 210, 255, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
});

const HEX_TINTS = {
  emp: ['rgba(60, 170, 255, 0.10)', 'rgba(70, 190, 255, 0.28)', 'rgba(160, 235, 255, 0.75)', 'rgba(230, 255, 255, 0.95)'],
  elixir: ['rgba(60, 220, 130, 0.10)', 'rgba(80, 230, 150, 0.26)', 'rgba(170, 255, 200, 0.7)', 'rgba(255, 200, 240, 0.9)'],
};

/** A hex lit along its edges: the shockwave's footprint, and the floor under a live device. */
function energizedHex(R, tint = 'emp') {
  const s = R * 2.1 * RES;
  return sprite(`energizedHex:${tint}:${R}`, s, s, (g) => {
    const c = s / 2;
    const r = R * RES;
    const stops = HEX_TINTS[tint];
    g.save();
    hexPath(g, c, c, r * 0.97);
    g.clip();
    const grad = g.createRadialGradient(c, c, r * 0.2, c, c, r);
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.65, stops[1]);
    grad.addColorStop(0.92, stops[2]);
    grad.addColorStop(1, stops[3]);
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    g.restore();
    g.strokeStyle = stops[3];
    g.lineWidth = 1.4 * RES;
    hexPath(g, c, c, r * 0.95);
    g.stroke();
  });
}

/**
 * Countdown badge: a little hex plate with the digit. Glow is baked at cache time.
 * @param {'emp'|'elixir'} theme
 */
function digitBadge(digit, theme) {
  const size = 34 * RES;
  return sprite(`badge:${theme}:${digit}`, size, size, (g) => {
    const c = size / 2;
    const r = size * 0.36;
    const rim = theme === 'emp' ? 'rgba(120, 225, 255, 1)' : 'rgba(255, 140, 220, 1)';
    const rim2 = theme === 'emp' ? 'rgba(40, 140, 255, 1)' : 'rgba(120, 255, 170, 1)';
    const plate = theme === 'emp' ? ['#14284a', '#060d1c'] : ['#3a1640', '#14061a'];

    g.save();
    g.shadowColor = rim;
    g.shadowBlur = 7 * RES;
    hexPath(g, c, c, r, Math.PI / 6);
    const pg = g.createLinearGradient(0, c - r, 0, c + r);
    pg.addColorStop(0, plate[0]);
    pg.addColorStop(1, plate[1]);
    g.fillStyle = pg;
    g.fill();
    g.restore();

    const rg = g.createLinearGradient(0, c - r, 0, c + r);
    rg.addColorStop(0, rim);
    rg.addColorStop(1, rim2);
    g.strokeStyle = rg;
    g.lineWidth = 1.8 * RES;
    hexPath(g, c, c, r, Math.PI / 6);
    g.stroke();

    g.font = `900 ${Math.round(r * 1.25)}px "Exo 2", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.save();
    g.shadowColor = rim;
    g.shadowBlur = 5 * RES;
    g.fillStyle = '#ffffff';
    g.fillText(String(digit), c, c + r * 0.06);
    g.restore();
    g.fillStyle = '#ffffff';
    g.fillText(String(digit), c, c + r * 0.06);
  });
}

function drawBadge(ctx, digit, theme, x, y, scale, alpha) {
  const img = digitBadge(digit, theme);
  const w = (img.width / RES) * scale;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, x - w / 2, y - w / 2, w, w);
}

/**
 * The E.M.P. countdown plate: hex badge under the item, popping each time the digit changes.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} R
 * @param {number} remaining
 * @param {number} [motion]
 */
export function drawEmpCountdownBadge(ctx, x, y, R, remaining, motion = 1) {
  const { digit, since } = countdownTick(remaining);
  const kick = motion > 0.5 ? Math.exp(-since * 7) : 0;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  drawBadge(ctx, digit, 'emp', x, y + R * 0.68, 1 + kick * 0.45, 1);
  ctx.restore();
}

/** Seconds since the countdown digit last changed, and that digit. */
function countdownTick(remaining) {
  const digit = Math.max(1, Math.ceil(remaining));
  return { digit, since: Math.max(0, digit - remaining) };
}

function drawSprite(ctx, img, x, y, w, h, brighten) {
  if (!img) return;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  if (brighten > 0.01) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, brighten);
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** Jagged polyline from a to b into the current path. */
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

/* ------------------------------------------------------------------------------------------ */
/* E.M.P. — charging                                                                           */
/* ------------------------------------------------------------------------------------------ */

/**
 * Placed E.M.P. during its countdown.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, R: number, remaining: number, total: number, time: number,
 *   motion: number, simplified: boolean, seed: number, img: HTMLImageElement|null,
 *   spriteW: number, spriteH: number }} o
 */
export function drawEmpCharge(ctx, o) {
  const { x, y, R, time, motion, simplified, seed, img, spriteW, spriteH } = o;
  const total = Math.max(0.01, o.total);
  const remaining = Math.max(0, o.remaining);
  const p = clamp01(1 - remaining / total);
  const { since } = countdownTick(remaining);
  const kick = Math.exp(-since * 7);
  const collapse = clamp01(1 - remaining / 0.5);
  const m = motion;

  ctx.save();

  // Behind the device: dark pool and a charged field that swells on each tick
  blit(ctx, darkPool(), x, y, R * 1.35, 1);
  ctx.globalCompositeOperation = 'lighter';
  const floor = energizedHex(R, 'emp');
  const fw = floor.width / RES;
  ctx.globalAlpha = Math.min(1, 0.4 + p * 0.4 + kick * 0.35);
  ctx.drawImage(floor, x - fw / 2, y - fw / 2, fw, fw);
  blit(ctx, empGlow(), x, y, R * (1.25 + p * 0.6 + kick * 0.35), 0.35 + p * 0.35 + kick * 0.25);

  // Motes spiraling in from beyond the hex
  if (!simplified) {
    const motes = Math.round(10 + p * 18);
    const spin = 0.7 + p * 1.6;
    for (let i = 0; i < motes; i++) {
      const u = (time * spin + i * 0.618) % 1;
      const r = R * (1.75 - u * 1.3);
      const a = i * 2.39996 + u * 2.6;
      blit(ctx, empSpark(), x + Math.cos(a) * r, y + Math.sin(a) * r * 0.9, 2.6 + (1 - u) * 3, Math.sin(u * Math.PI) * 0.95);
    }
  }

  // Device: trembles harder as it nears detonation
  const frame = Math.floor(time * 14);
  const jit = seeded(seed + frame * 13);
  const shake = (p * p * 2.2 + collapse * 2.5) * m;
  const sx = x + (jit() - 0.5) * shake;
  const sy = y + (jit() - 0.5) * shake;
  const scale = 1 + kick * 0.07 + collapse * 0.1;
  drawSprite(ctx, img, sx, sy, spriteW * scale, spriteH * scale, kick * 0.22 + collapse * 0.55);

  // Over the device: capacitor ring, spinning dashed orbit, lightning
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(90, 200, 255, ${0.3 + p * 0.3 + kick * 0.4})`;
  ctx.lineWidth = 2;
  hexPath(ctx, x, y, R * 0.98);
  ctx.stroke();

  const cells = 12;
  const lit = p * cells;
  const ringR = R * 1.06;
  for (let pass = 0; pass < 2; pass++) {
    ctx.lineWidth = pass === 0 ? 6 : 2.4;
    for (let i = 0; i < cells; i++) {
      const a0 = -Math.PI / 2 + (i / cells) * TAU + 0.07;
      const a1 = a0 + TAU / cells - 0.14;
      const on = i < Math.floor(lit);
      const live = i === Math.floor(lit);
      let a = on ? 0.95 : 0.16;
      if (live) a = 0.3 + 0.65 * (0.5 + 0.5 * Math.sin(time * 30));
      if (pass === 0) a *= 0.3;
      ctx.strokeStyle = on || live ? `rgba(160, 235, 255, ${a})` : `rgba(70, 150, 255, ${a})`;
      ctx.beginPath();
      ctx.arc(x, y, ringR, a0, a1);
      ctx.stroke();
    }
  }

  ctx.setLineDash([3, 8]);
  ctx.lineDashOffset = -time * 40 * (1 + p * 3) * m;
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = `rgba(200, 245, 255, ${0.35 + p * 0.4})`;
  ctx.beginPath();
  ctx.arc(x, y, R * 1.2, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  const arcs = Math.round((simplified ? 1 : 2) + p * (simplified ? 2 : 5));
  ctx.beginPath();
  for (let j = 0; j < arcs; j++) {
    const rng = seeded(seed + frame * 977 + j * 131);
    if (rng() > 0.55 + p * 0.45) continue;
    const a0 = rng() * TAU;
    const a1 = a0 + (rng() - 0.5) * 1.6;
    const r0 = R * (0.25 + rng() * 0.25);
    const r1 = R * (0.95 + rng() * 0.25);
    boltPath(ctx, sx + Math.cos(a0) * r0, sy + Math.sin(a0) * r0, x + Math.cos(a1) * r1, y + Math.sin(a1) * r1, 7, R * 0.14, rng);
  }
  ctx.strokeStyle = 'rgba(60, 170, 255, 0.6)';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240, 255, 255, 1)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Collapse: a hex of light crushes inward onto a white core
  if (collapse > 0) {
    ctx.strokeStyle = `rgba(235, 255, 255, ${collapse})`;
    ctx.lineWidth = 2 + collapse * 2;
    hexPath(ctx, x, y, R * (1.8 - collapse * 1.5));
    ctx.stroke();
    blit(ctx, whiteCore(), x, y, R * (0.4 + collapse * 1.0), collapse * 0.9);
  }

  drawEmpCountdownBadge(ctx, x, y, R, remaining, m);

  ctx.restore();
}

/* ------------------------------------------------------------------------------------------ */
/* E.M.P. — blast                                                                              */
/* ------------------------------------------------------------------------------------------ */

/**
 * The detonation itself: origin flash, energy dome, radial bolts, lingering static and the
 * shockwave front. Returns false once nothing is left to draw.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, age: number, R: number, stepMs: number, reach: number,
 *   seed: number, simplified: boolean }} o  `reach` is the screen distance the front must cover.
 */
export function drawEmpBlast(ctx, o) {
  const { x, y, age, R, seed, simplified } = o;
  const ringPx = R * SQRT3 * 0.93;
  const front = (age * 1000 / Math.max(1, o.stepMs)) * ringPx;
  const frontLife = front < o.reach + R * 4;
  const originLife = age < 1.4;
  if (!frontLife && !originLife) return false;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Shockwave front: soft trailing band, cyan halo, white leading edge
  if (frontLife && front > R * 0.3) {
    const fade = clamp01(1 - front / (o.reach + R * 4)) * clamp01(front / (R * 1.5));
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, front - R * 0.55), 0, TAU);
    ctx.strokeStyle = `rgba(40, 140, 255, ${0.14 * fade})`;
    ctx.lineWidth = R * 1.1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, front, 0, TAU);
    ctx.strokeStyle = `rgba(90, 200, 255, ${0.45 * fade})`;
    ctx.lineWidth = R * 0.32;
    ctx.stroke();
    ctx.strokeStyle = `rgba(240, 255, 255, ${0.9 * fade})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  if (originLife) {
    // White-out at the device
    const flash = Math.exp(-age * 9);
    blit(ctx, whiteCore(), x, y, R * (1.8 + age * 6), flash * 0.95);
    blit(ctx, empGlow(), x, y, R * (2.6 + age * 3), Math.exp(-age * 3.2) * 0.7);

    // Energy dome balloons out and thins
    const domeT = clamp01(age / 0.55);
    if (domeT < 1) {
      const eased = 1 - (1 - domeT) ** 3;
      blit(ctx, empDome(), x, y, R * (0.6 + eased * 3.6), (1 - domeT) * 0.95);
    }

    // Radial bolts with forks, re-struck every 45ms
    const boltT = age / 0.6;
    if (boltT < 1) {
      const frame = Math.floor(age * 22);
      const flick = frame % 3 === 2 ? 0.4 : 1;
      const count = simplified ? 5 : 9;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const rng = seeded(seed + i * 7919 + frame * 104729);
        const base = seeded(seed + i * 7919)();
        const a = (i / count) * TAU + base * 0.5;
        const len = R * (3.4 + base * 3) * (0.55 + 0.45 * clamp01(boltT * 3));
        const ex = x + Math.cos(a) * len;
        const ey = y + Math.sin(a) * len;
        boltPath(ctx, x, y, ex, ey, 9, R * 0.45, rng);
        const fu = 0.4 + rng() * 0.3;
        const fx = x + Math.cos(a) * len * fu;
        const fy = y + Math.sin(a) * len * fu;
        const fa = a + (rng() < 0.5 ? -1 : 1) * (0.5 + rng() * 0.4);
        const fl = len * (0.3 + rng() * 0.25);
        boltPath(ctx, fx, fy, fx + Math.cos(fa) * fl, fy + Math.sin(fa) * fl, 5, R * 0.25, rng);
      }
      const ba = (1 - boltT) * flick;
      ctx.strokeStyle = `rgba(50, 150, 255, ${0.5 * ba})`;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = `rgba(150, 230, 255, ${0.8 * ba})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 255, 255, ${ba})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Hex ripples off the origin
    for (let k = 0; k < 3; k++) {
      const t = (age - k * 0.09) / 0.7;
      if (t <= 0 || t >= 1) continue;
      const eased = 1 - (1 - t) ** 2;
      ctx.strokeStyle = `rgba(190, 245, 255, ${(1 - t) * (0.75 - k * 0.18)})`;
      ctx.lineWidth = 3 - k * 0.7;
      hexPath(ctx, x, y, R * (1 + eased * (2.2 + k * 0.9)));
      ctx.stroke();
    }

    // Static keeps crackling over the scorched hex after the blast
    const linger = clamp01(1 - (age - 0.3) / 1.1);
    if (linger > 0 && age > 0.2) {
      const frame = Math.floor(age * 16);
      ctx.beginPath();
      for (let j = 0; j < 4; j++) {
        const rng = seeded(seed + frame * 389 + j * 53);
        if (rng() > linger + 0.15) continue;
        const a0 = rng() * TAU;
        const a1 = a0 + (rng() - 0.5) * 2;
        boltPath(ctx, x + Math.cos(a0) * R * 0.2, y + Math.sin(a0) * R * 0.2,
          x + Math.cos(a1) * R * 0.85, y + Math.sin(a1) * R * 0.85, 5, R * 0.14, rng);
      }
      ctx.strokeStyle = `rgba(140, 225, 255, ${0.75 * linger})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      blit(ctx, empGlow(), x, y, R * 0.9, 0.35 * linger);
    }
  }

  ctx.restore();
  return true;
}

/**
 * Every hex the front crosses lights along its edges and decays.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{x:number,y:number}>} centers  screen positions, already culled
 * @param {number} t  0-1 through the ring's visual life
 */
export function drawEmpRingHexes(ctx, centers, R, t) {
  if (!centers.length) return;
  const attack = clamp01(t / 0.06);
  const intensity = attack * Math.exp(-t * 4.2);
  if (intensity <= 0.01) return;
  const img = energizedHex(R);
  const w = img.width / RES;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, intensity);
  for (const c of centers) ctx.drawImage(img, c.x - w / 2, c.y - w / 2, w, w);
  ctx.restore();
}

/**
 * Short arcs hopping hex to hex outward from the origin, so the blast reads as a lightning
 * web spreading over the board. Batched into a few strokes per alpha bucket.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ x0:number, y0:number, x1:number, y1:number, elapsed:number, life:number, seed:number }>} arcs
 */
export function drawEmpHopArcs(ctx, arcs, R) {
  if (!arcs.length) return;
  const BUCKETS = 4;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const spark = empSpark();
  for (let b = 0; b < BUCKETS; b++) {
    const lo = b / BUCKETS;
    const hi = (b + 1) / BUCKETS;
    ctx.beginPath();
    let any = false;
    for (const a of arcs) {
      const t = a.elapsed / a.life;
      if (t < lo || t >= hi) continue;
      any = true;
      const frame = Math.floor(a.elapsed / 45);
      const rng = seeded(a.seed + frame * 7919);
      boltPath(ctx, a.x0, a.y0, a.x1, a.y1, 5, R * 0.28, rng);
    }
    if (!any) continue;
    const alpha = 1 - (lo + hi) / 2;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = `rgba(50, 160, 255, ${0.45 * alpha})`;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = `rgba(225, 252, 255, ${0.95 * alpha})`;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
  for (const a of arcs) {
    const t = a.elapsed / a.life;
    if (t > 0.6) continue;
    blit(ctx, spark, a.x1, a.y1, R * 0.28 * (1 - t * 0.6), (1 - t / 0.6) * 0.9);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------------------------------ */
/* Hexelixir                                                                                    */
/* ------------------------------------------------------------------------------------------ */

const elixirPink = () => radial('elixirPink', [
  [0, 'rgba(255, 230, 248, 1)'],
  [0.2, 'rgba(255, 120, 215, 0.8)'],
  [0.55, 'rgba(230, 60, 180, 0.25)'],
  [1, 'rgba(200, 40, 160, 0)'],
]);

const elixirGreen = () => radial('elixirGreen', [
  [0, 'rgba(235, 255, 240, 1)'],
  [0.2, 'rgba(120, 255, 170, 0.8)'],
  [0.55, 'rgba(50, 220, 120, 0.25)'],
  [1, 'rgba(30, 190, 100, 0)'],
]);

const elixirBubble = () => sprite('elixirBubble', 32, 32, (g) => {
  const grad = g.createRadialGradient(16, 16, 6, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255, 150, 225, 0.05)');
  grad.addColorStop(0.75, 'rgba(255, 170, 230, 0.35)');
  grad.addColorStop(0.95, 'rgba(255, 230, 250, 0.95)');
  grad.addColorStop(1, 'rgba(255, 230, 250, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(16, 16, 15, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255, 255, 255, 0.9)';
  g.beginPath();
  g.ellipse(11, 10, 3.2, 2.2, -0.6, 0, TAU);
  g.fill();
});

/** One leaf, tip pointing up, origin at its base. */
const leafSprite = () => sprite('elixirLeaf', 24 * RES, 48 * RES, (g, c) => {
  const w = c.width;
  const h = c.height;
  const grad = g.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, 'rgba(20, 150, 80, 1)');
  grad.addColorStop(0.55, 'rgba(70, 225, 130, 1)');
  grad.addColorStop(1, 'rgba(200, 255, 215, 1)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(w / 2, h);
  g.bezierCurveTo(w * 0.02, h * 0.62, w * 0.18, h * 0.18, w / 2, 0);
  g.bezierCurveTo(w * 0.82, h * 0.18, w * 0.98, h * 0.62, w / 2, h);
  g.fill();
  g.strokeStyle = 'rgba(235, 255, 240, 0.7)';
  g.lineWidth = RES;
  g.beginPath();
  g.moveTo(w / 2, h * 0.95);
  g.lineTo(w / 2, h * 0.12);
  g.stroke();
});

/** Blooming ring of petals rooted at `base` px from the centre, each up to `len` long. */
function drawPetalRing(ctx, x, y, base, len, open, spin, alpha, count) {
  if (open <= 0.01 || alpha <= 0.01) return;
  const leaf = leafSprite();
  const lw = len * 0.5;
  const lh = len * open;
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    const a = spin + (i / count) * TAU;
    ctx.save();
    ctx.translate(x + Math.cos(a) * base, y + Math.sin(a) * base * 0.82);
    ctx.rotate(a + Math.PI / 2);
    ctx.drawImage(leaf, -lw / 2, -lh, lw, lh);
    ctx.restore();
  }
}

/**
 * Placed Hexelixir during its countdown.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, R: number, remaining: number, total: number, time: number,
 *   motion: number, simplified: boolean, img: HTMLImageElement|null, spriteW: number, spriteH: number }} o
 */
export function drawHexelixirBrew(ctx, o) {
  const { x, y, R, time, motion, simplified, img, spriteW, spriteH } = o;
  const total = Math.max(0.01, o.total);
  const remaining = Math.max(0, o.remaining);
  const p = clamp01(1 - remaining / total);
  const { digit, since } = countdownTick(remaining);
  const kick = Math.exp(-since * 6);
  const gather = clamp01(1 - remaining / 0.5);
  const breathe = 0.5 + 0.5 * Math.sin(time * 2.4);
  const m = motion;

  ctx.save();

  // Light pool and the petal sigil opening beneath the bottle
  ctx.globalCompositeOperation = 'lighter';
  const floor = energizedHex(R, 'elixir');
  const fw = floor.width / RES;
  ctx.globalAlpha = Math.min(1, 0.35 + p * 0.35 + kick * 0.3);
  ctx.drawImage(floor, x - fw / 2, y - fw / 2, fw, fw);
  blit(ctx, elixirGreen(), x, y + R * 0.1, R * (1.4 + p * 0.5 + breathe * 0.12), 0.3 + p * 0.25);
  blit(ctx, elixirPink(), x, y, R * (1.0 + p * 0.45 + kick * 0.35), 0.28 + p * 0.25 + kick * 0.25);

  ctx.globalCompositeOperation = 'source-over';
  const open = clamp01(0.45 + p * 0.65) * (1 - gather * 0.6);
  drawPetalRing(ctx, x, y + R * 0.1, R * 0.5, R * 0.72, open, time * 0.25 * m, 0.95, 9);
  ctx.globalCompositeOperation = 'lighter';
  drawPetalRing(ctx, x, y + R * 0.1, R * 0.5, R * 0.72, open, time * 0.25 * m, 0.06 + kick * 0.3, 9);
  drawPetalRing(ctx, x, y + R * 0.1, R * 0.42, R * 0.58, open * 0.9, -time * 0.35 * m + 0.35, 0.3 + kick * 0.3, 9);

  // Rim stroke breathing between green and pink
  ctx.lineWidth = 2;
  ctx.strokeStyle = `rgba(150, 255, 190, ${0.25 + p * 0.3 + kick * 0.25})`;
  hexPath(ctx, x, y, R * 0.95);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 150, 225, ${(0.2 + p * 0.3) * breathe})`;
  ctx.lineWidth = 1.2;
  hexPath(ctx, x, y, R * 0.88);
  ctx.stroke();

  // Helix motes rising around the bottle
  if (!simplified) {
    const n = Math.round(8 + p * 12);
    for (let i = 0; i < n; i++) {
      const u = (time * (0.45 + p * 0.5) + i / n) % 1;
      const a = u * TAU * 1.5 + i * 0.9;
      const r = R * (0.62 - u * 0.25 - gather * 0.25);
      const mx = x + Math.cos(a) * r;
      const my = y + R * 0.35 - u * R * 1.25 + Math.sin(a) * r * 0.25;
      blit(ctx, i % 2 ? elixirPink() : elixirGreen(), mx, my, 2.5 + Math.sin(u * Math.PI) * 3, Math.sin(u * Math.PI) * 0.9);
    }
  }

  const wisps = simplified ? 0 : 3;
  const wispAt = (i, lag) => {
    const a = time * (1.6 + p * 1.4) * m + (i / wisps) * TAU - lag;
    return { a, wx: x + Math.cos(a) * R * 0.95, wy: y - R * 0.05 + Math.sin(a) * R * 0.32 };
  };
  const drawWisps = (front) => {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < wisps; i++) {
      for (let k = 5; k >= 0; k--) {
        const { a, wx, wy } = wispAt(i, k * 0.12);
        if ((Math.sin(a) > 0) !== front) continue;
        const tail = 1 - k / 6;
        blit(ctx, i % 2 ? elixirPink() : elixirGreen(), wx, wy, (3 + tail * 4.5) * (0.8 + p * 0.4), tail * 0.85);
      }
    }
  };
  drawWisps(false);

  // Bottle floats a little higher as it brews and sways
  const lift = (2 + p * 5 + Math.sin(time * 2.2) * 1.6) * m;
  const tilt = Math.sin(time * 1.7) * 0.06 * m + (gather > 0 ? Math.sin(time * 40) * 0.05 * gather * m : 0);
  const bx = x;
  const by = y - lift;
  const scale = 1 + kick * 0.06 + gather * 0.08;
  ctx.globalCompositeOperation = 'source-over';
  // Contact shadow stays on the floor
  blit(ctx, darkPool(), x, y + spriteH * 0.42, spriteW * 0.42 * (1 - lift / 30), 0.7);
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(tilt);
  drawSprite(ctx, img, 0, 0, spriteW * scale, spriteH * scale, kick * 0.2 + gather * 0.5 + p * 0.08);
  ctx.restore();

  drawWisps(true);

  // Bubbles from the cork
  if (!simplified) {
    ctx.globalCompositeOperation = 'source-over';
    const bubbles = Math.round(3 + p * 6);
    const top = by - spriteH * 0.45;
    for (let i = 0; i < bubbles; i++) {
      const u = (time * (0.55 + (i % 3) * 0.17) + i * 0.37) % 1;
      const bxw = bx + Math.sin(u * 7 + i * 2.1) * R * 0.14 + (i % 2 ? 4 : -4);
      const byw = top - u * R * 0.85;
      const size = 1.6 + (i % 3) * 0.9 + u * 1.4;
      const popping = u > 0.85;
      blit(ctx, elixirBubble(), bxw, byw, popping ? size * (1 + (u - 0.85) * 5) : size, popping ? (1 - u) / 0.15 * 0.8 : 0.85);
    }
  }

  // Gather: petals fold in and a bright drop of light forms at the bottle
  if (gather > 0) {
    ctx.globalCompositeOperation = 'lighter';
    blit(ctx, whiteCore(), bx, by, R * (0.3 + gather * 0.8), gather * 0.7);
    ctx.strokeStyle = `rgba(220, 255, 235, ${gather})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, R * (1.5 - gather * 1.2), 0, TAU);
    ctx.stroke();
  }

  ctx.globalCompositeOperation = 'source-over';
  drawBadge(ctx, digit, 'elixir', x, y + R * 0.7, 1 + kick * 0.45, 1);
  ctx.restore();
}

/**
 * Bloom burst at the bottle when the heal begins.
 * @param {CanvasRenderingContext2D} ctx
 * @returns {boolean} false once finished
 */
export function drawHexelixirBurst(ctx, { x, y, R, age, seed, simplified }) {
  if (age >= 1.3) return false;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const flash = Math.exp(-age * 4);
  blit(ctx, whiteCore(), x, y, R * (1.6 + age * 4), flash * 0.9);

  // A great flower opens and fades
  const bloom = clamp01(age / 1.1);
  const eb = 1 - (1 - bloom) ** 3;
  ctx.globalCompositeOperation = 'source-over';
  drawPetalRing(ctx, x, y, R * (0.3 + eb * 1.3), R * (0.6 + eb * 0.7), 1, age * 0.8, (1 - bloom) * 0.85, 12);
  ctx.globalCompositeOperation = 'lighter';
  drawPetalRing(ctx, x, y, R * (0.3 + eb * 1.3), R * (0.6 + eb * 0.7), 1, age * 0.8, (1 - bloom) * 0.4, 12);
  blit(ctx, elixirPink(), x, y, R * (2 + age * 3), Math.exp(-age * 3) * 0.6);
  blit(ctx, elixirGreen(), x, y, R * (2.6 + age * 4), Math.exp(-age * 2.6) * 0.45);

  for (let k = 0; k < 3; k++) {
    const t = (age - k * 0.12) / 0.9;
    if (t <= 0 || t >= 1) continue;
    const eased = 1 - (1 - t) ** 3;
    ctx.strokeStyle = k === 1 ? `rgba(255, 160, 228, ${(1 - t) * 0.8})` : `rgba(170, 255, 200, ${(1 - t) * 0.8})`;
    ctx.lineWidth = 4 - k;
    ctx.beginPath();
    ctx.arc(x, y, R * (0.6 + eased * (3 + k * 1.2)), 0, TAU);
    ctx.stroke();
  }

  // Leaves flung outward, spinning as they drift down
  const n = simplified ? 8 : 18;
  const leaf = leafSprite();
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < n; i++) {
    const rng = seeded(seed + i * 613);
    const a = (i / n) * TAU + rng() * 0.4;
    const speed = R * (2.2 + rng() * 2.4);
    const t = clamp01(age / 1.3);
    const travel = speed * (1 - (1 - t) ** 2) * 0.9;
    const lx = x + Math.cos(a) * travel;
    const ly = y + Math.sin(a) * travel * 0.8 + t * t * R * 0.6;
    const s = R * (0.22 + rng() * 0.16);
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.9;
    ctx.translate(lx, ly);
    ctx.rotate(a + Math.PI / 2 + age * (rng() < 0.5 ? -6 : 6));
    ctx.drawImage(leaf, -s / 2, -s, s, s * 2);
    ctx.restore();
  }

  ctx.restore();
  return true;
}

/**
 * Renewal on a tower: a flare when its vine lands, then motes spiraling up while it heals.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, R: number, since: number, time: number, fade: number,
 *   seed: number, simplified: boolean }} o  `since` = seconds since the vine reached it.
 */
export function drawHexelixirTowerRenewal(ctx, o) {
  const { x, y, R, since, time, fade, seed, simplified } = o;
  if (since < 0 || fade <= 0.02) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (since < 0.7) {
    const t = since / 0.7;
    const eased = 1 - (1 - t) ** 2;
    blit(ctx, whiteCore(), x, y, R * (0.5 + eased * 0.9), (1 - t) * 0.85);
    blit(ctx, elixirGreen(), x, y, R * (0.8 + eased * 1.2), (1 - t) * 0.6);
    ctx.strokeStyle = `rgba(190, 255, 215, ${(1 - t) * 0.9})`;
    ctx.lineWidth = 2.5;
    hexPath(ctx, x, y, R * (0.5 + eased * 0.65));
    ctx.stroke();
  }

  // Healing column
  const floor = energizedHex(R, 'elixir');
  const fw = floor.width / RES;
  ctx.globalAlpha = (0.35 + 0.15 * Math.sin(time * 4 + seed)) * fade;
  ctx.drawImage(floor, x - fw / 2, y - fw / 2, fw, fw);
  blit(ctx, elixirGreen(), x, y - R * 0.2, R * 0.95, 0.35 * fade);
  const n = simplified ? 5 : 12;
  for (let i = 0; i < n; i++) {
    const u = (time * 0.6 + i / n + (seed % 97) * 0.01) % 1;
    const a = u * TAU * 2 + i * 1.3;
    const r = R * (0.5 - u * 0.25);
    const px = x + Math.cos(a) * r;
    const py = y + R * 0.3 - u * R * 1.3 + Math.sin(a) * r * 0.3;
    const sz = 2.4 + Math.sin(u * Math.PI) * 3.4;
    blit(ctx, i % 3 === 0 ? elixirPink() : elixirGreen(), px, py, sz, Math.sin(u * Math.PI) * 0.95 * fade);
  }

  // A few + glyphs drifting up
  if (!simplified) {
    ctx.strokeStyle = `rgba(210, 255, 225, ${0.85 * fade})`;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const u = (time * 0.5 + i / 3 + (seed % 53) * 0.013) % 1;
      if (u > 0.85) continue;
      const px = x + (i - 1) * R * 0.32 + Math.sin(u * 5 + i) * 3;
      const py = y - u * R * 1.1;
      const s = 2.6 + (1 - u) * 1.6;
      ctx.moveTo(px - s, py);
      ctx.lineTo(px + s, py);
      ctx.moveTo(px, py - s);
      ctx.lineTo(px, py + s);
    }
    ctx.stroke();
  }

  ctx.restore();
}

/** Vine growth: how much of a link of `len` px is drawn `elapsed` seconds into the heal. */
export function hexelixirVineGrowth(elapsed, len, maxLen, R) {
  const speed = Math.max(R * 16, maxLen / 0.75);
  return clamp01((elapsed * speed) / Math.max(1, len));
}

/** Seconds after heal start that a vine of `len` px lands. */
export function hexelixirVineArrival(len, maxLen, R) {
  const speed = Math.max(R * 16, maxLen / 0.75);
  return len / speed;
}

export function drawHexelixirVineTip(ctx, x, y, R, alpha) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blit(ctx, whiteCore(), x, y, R * 0.35, alpha * 0.9);
  blit(ctx, elixirGreen(), x, y, R * 0.55, alpha * 0.7);
  blit(ctx, elixirPink(), x, y, R * 0.4, alpha * 0.5);
  ctx.restore();
}

/** One leaf on a heal vine; `angle` points from the stem to the leaf tip. */
export function drawHexelixirVineLeaf(ctx, x, y, angle, size, alpha) {
  if (size <= 0.5 || alpha <= 0.02) return;
  const leaf = leafSprite();
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle + Math.PI / 2);
  ctx.drawImage(leaf, -size * 0.25, -size, size * 0.5, size);
  ctx.restore();
}
