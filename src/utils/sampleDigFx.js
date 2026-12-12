/**
 * Hexalon Sample dig telegraph: a buried crystal shouldering its way up through the hex.
 *
 * Thumps come faster as the sample nears the surface. Each one heaves the mound, rolls a
 * dust shockwave and a ground ripple outward and flashes the rim. Cracks spread and leak
 * crystal-blue light, and in the last stretch a column of light climbs out of the pit.
 *
 * Painted pieces are cached; a frame is a handful of strokes and drawImage calls.
 */

const RES = 3;
const TAU = Math.PI * 2;
const cache = new Map();

const CRYSTAL = (a) => `rgba(40, 150, 255, ${a})`;
const CRYSTAL_HOT = (a) => `rgba(150, 222, 255, ${a})`;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

function hexPath(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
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

const dustSprite = () => radial('dust', [
  [0, 'rgba(150, 118, 80, 0.6)'],
  [0.45, 'rgba(120, 92, 60, 0.32)'],
  [1, 'rgba(90, 68, 44, 0)'],
]);

const crystalGlow = () => radial('crystalGlow', [
  [0, CRYSTAL_HOT(1)],
  [0.22, CRYSTAL(0.85)],
  [0.6, CRYSTAL(0.22)],
  [1, CRYSTAL(0)],
]);

const pitShadow = () => radial('pit', [
  [0, 'rgba(14, 8, 4, 0.9)'],
  [0.55, 'rgba(26, 16, 8, 0.6)'],
  [1, 'rgba(30, 20, 10, 0)'],
]);

/** Heaped dirt ring around a dark mouth: overlapping shaded lumps, lit from the top-left. */
function moundSprite(R) {
  const w = R * 1.5 * RES;
  const h = R * 1.0 * RES;
  return sprite(`mound:${R}`, w, h, (g) => {
    const cx = w / 2;
    const cy = h * 0.58;
    const rx = w * 0.4;
    const ry = h * 0.3;
    const rand = seeded(0xd16);

    // Soft contact shadow
    const sh = g.createRadialGradient(cx, cy + ry * 0.35, 0, cx, cy + ry * 0.35, rx * 1.15);
    sh.addColorStop(0, 'rgba(0,0,0,0.55)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh;
    g.fillRect(0, 0, w, h);

    // Lumps around the rim, back row first so the front row overlaps it
    const lumps = [];
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand() * 0.35;
      const big = rand() < 0.35;
      lumps.push({
        x: cx + Math.cos(a) * rx * (0.7 + rand() * 0.28),
        y: cy + Math.sin(a) * ry * (0.7 + rand() * 0.28),
        r: (big ? 0.32 + rand() * 0.1 : 0.18 + rand() * 0.1) * rx,
      });
    }
    lumps.sort((a, b) => a.y - b.y);
    for (const l of lumps) {
      const grad = g.createRadialGradient(l.x - l.r * 0.4, l.y - l.r * 0.5, l.r * 0.1, l.x, l.y, l.r * 1.05);
      grad.addColorStop(0, '#a87a4c');
      grad.addColorStop(0.45, '#6a4526');
      grad.addColorStop(1, '#2a180b');
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(l.x, l.y, l.r, l.r * 0.82, 0, 0, TAU);
      g.fill();
    }

    // The dark mouth the sample is pushing through
    const my = cy - ry * 0.05;
    const mouth = g.createRadialGradient(cx, my, 0, cx, my, rx * 0.62);
    mouth.addColorStop(0, '#040201');
    mouth.addColorStop(0.6, '#140b05');
    mouth.addColorStop(1, 'rgba(30, 18, 9, 0)');
    g.fillStyle = mouth;
    g.beginPath();
    g.ellipse(cx, my, rx * 0.62, ry * 0.6, 0, 0, TAU);
    g.fill();

    // Loose grit tumbling on the heap
    for (let i = 0; i < 18; i++) {
      const a = rand() * TAU;
      const d = 0.7 + rand() * 0.35;
      const x = cx + Math.cos(a) * rx * d;
      const y = cy + Math.sin(a) * ry * d;
      const s = (0.7 + rand() * 1.1) * RES;
      g.fillStyle = rand() < 0.5 ? 'rgba(20, 12, 6, 0.9)' : 'rgba(196, 156, 108, 0.7)';
      g.beginPath();
      g.ellipse(x, y, s, s * 0.75, rand() * TAU, 0, TAU);
      g.fill();
    }
  });
}

/** Three crystal tips breaking the surface; faceted, lit from the top-left. */
function crystalSprite(R) {
  const w = R * 0.9 * RES;
  const h = R * 0.9 * RES;
  return sprite(`crystals:${R}`, w, h, (g) => {
    const shards = [
      { x: 0.5, len: 0.78, wid: 0.14, tilt: -0.08 },
      { x: 0.32, len: 0.5, wid: 0.11, tilt: -0.42 },
      { x: 0.68, len: 0.56, wid: 0.11, tilt: 0.38 },
    ];
    for (const s of shards) {
      const L = s.len * h;
      const W = s.wid * w;
      g.save();
      g.translate(s.x * w, h * 0.98);
      g.rotate(s.tilt);
      const left = g.createLinearGradient(-W, 0, 0, 0);
      left.addColorStop(0, '#d8f4ff');
      left.addColorStop(1, '#5cc0ff');
      g.fillStyle = left;
      g.beginPath();
      g.moveTo(0, -L);
      g.lineTo(-W, -L * 0.72);
      g.lineTo(-W * 0.9, 0);
      g.lineTo(0, 0);
      g.closePath();
      g.fill();
      const right = g.createLinearGradient(0, 0, W, 0);
      right.addColorStop(0, '#1c7fe0');
      right.addColorStop(1, '#0a3f8c');
      g.fillStyle = right;
      g.beginPath();
      g.moveTo(0, -L);
      g.lineTo(W, -L * 0.72);
      g.lineTo(W * 0.9, 0);
      g.lineTo(0, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(8, 30, 70, 0.9)';
      g.lineWidth = 0.9 * RES;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(0, -L);
      g.lineTo(-W, -L * 0.72);
      g.lineTo(-W * 0.9, 0);
      g.lineTo(W * 0.9, 0);
      g.lineTo(W, -L * 0.72);
      g.closePath();
      g.stroke();
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      g.lineWidth = 0.7 * RES;
      g.beginPath();
      g.moveTo(0, -L * 0.96);
      g.lineTo(0, -L * 0.25);
      g.stroke();
      g.restore();
    }
  });
}

/** Seeded fissures from the mouth outward, in unit space. */
function cracks(seed) {
  const key = `cracks:${seed}`;
  let lines = cache.get(key);
  if (lines) return lines;
  const rand = seeded(seed);
  lines = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const base = (i / n) * TAU + rand() * 0.6;
    const pts = [{ x: Math.cos(base) * 0.18, y: Math.sin(base) * 0.12 }];
    let r = 0.18;
    while (r < 0.9) {
      r += 0.1 + rand() * 0.09;
      const a = base + (rand() - 0.5) * 0.28;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.82 });
    }
    lines.push({ pts, reach: 0.55 + rand() * 0.45 });
  }
  cache.set(key, lines);
  return lines;
}

function tracePartial(ctx, pts, frac, x, y, R) {
  const segs = pts.length - 1;
  const total = frac * segs;
  ctx.moveTo(x + pts[0].x * R, y + pts[0].y * R);
  for (let i = 1; i <= segs; i++) {
    if (i <= total) {
      ctx.lineTo(x + pts[i].x * R, y + pts[i].y * R);
    } else {
      const t = total - (i - 1);
      if (t <= 0) break;
      const a = pts[i - 1];
      const b = pts[i];
      ctx.lineTo(x + (a.x + (b.x - a.x) * t) * R, y + (a.y + (b.y - a.y) * t) * R);
      break;
    }
  }
}

/**
 * Thump timing. Monotonic phase whose rate climbs with progress.
 * @returns {{ index: number, since: number, kick: number }}
 */
function thumpClock(age, progress) {
  const rate = 0.65 + progress ** 1.4 * 1.9;
  const phase = age * rate;
  const index = Math.floor(phase);
  const since = (phase - index) / rate;
  const kick = Math.exp(-since * 9);
  return { index, since, kick, rate };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, R: number, age: number, progress: number, shaking: boolean,
 *   particles: Array, seed: number, time: number, motion: number }} o
 */
export function drawSampleDig(ctx, o) {
  const { x, y, R, shaking, particles, seed } = o;
  const still = o.motion < 0.5;
  const age = still ? 1 : o.age;
  const time = still ? 1 : o.time;
  const progress = Math.max(0, Math.min(1, o.progress ?? 0));
  const live = shaking ? 1 : 0;
  const clock = thumpClock(age, progress);
  const strength = 0.45 + progress * 0.55;
  const kick = live * clock.kick * strength;

  // Constant tremble plus a jolt on each thump
  const tremble = live * (0.5 + progress * 1.1);
  const jolt = kick * 2.6;
  const sx = still ? 0 : Math.sin(age * 37) * tremble + Math.sin(age * 61 + seed) * jolt;
  const sy = still ? 0 : Math.cos(age * 31) * tremble * 0.7 - jolt * 0.6;
  const glow = (0.25 + progress * 0.75) * (0.7 + 0.3 * Math.sin(time * 6 + seed)) + kick * 0.6;

  // Once the sample is out, the dig fades with its last dust
  let presence = 1;
  if (!live) {
    presence = 0;
    for (const p of particles || []) {
      if (p.maxLife > 0) presence = Math.max(presence, p.life / p.maxLife);
    }
    if (presence <= 0) return;
  }

  ctx.save();
  ctx.globalAlpha = presence;

  // ── Inside the hex: pit shadow, ripples, cracks, mound ──
  ctx.save();
  hexPath(ctx, x, y, R * 0.99);
  ctx.clip();

  const pitR = R * (0.62 + progress * 0.22);
  ctx.globalAlpha = (0.55 + progress * 0.3) * presence;
  ctx.drawImage(pitShadow(), x - pitR, y - pitR * 0.62 + R * 0.08, pitR * 2, pitR * 1.24);

  // Ground ripple rolling out from the last thump
  if (live) {
    const t = Math.min(1, clock.since * 1.6);
    const rr = R * (0.3 + t * 0.7);
    ctx.globalAlpha = (1 - t) * 0.6 * strength;
    ctx.strokeStyle = 'rgba(30, 18, 8, 1)';
    ctx.lineWidth = 3.2 * (1 - t * 0.6);
    hexPath(ctx, x, y + R * 0.06, rr);
    ctx.stroke();
    ctx.globalAlpha = (1 - t) * 0.4 * strength;
    ctx.strokeStyle = 'rgba(214, 180, 130, 1)';
    ctx.lineWidth = 1;
    hexPath(ctx, x, y + R * 0.06 - 1.2, rr);
    ctx.stroke();
  }

  // Cracks: dark grooves that spread, then crystal light inside them
  const lines = cracks(seed);
  const spread = 0.3 + progress * 0.7;
  const cy0 = y + R * 0.08;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.9 * presence;
  ctx.strokeStyle = 'rgba(16, 9, 4, 1)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const line of lines) tracePartial(ctx, line.pts, Math.min(1, spread / line.reach), x + sx * 0.3, cy0, R);
  ctx.stroke();

  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, glow * 0.35) * presence;
  ctx.strokeStyle = CRYSTAL(1);
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.globalAlpha = Math.min(1, glow) * presence;
  ctx.strokeStyle = CRYSTAL_HOT(1);
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';

  // Mound heaves up on the thump and settles
  const mound = moundSprite(R);
  const mw = mound.width / RES;
  const mh = mound.height / RES;
  const pop = kick * 0.12;
  const scale = 0.72 + progress * 0.3;
  ctx.globalAlpha = presence;
  ctx.save();
  ctx.translate(x + sx, y + R * 0.16 + sy);
  ctx.scale(scale * (1 - pop * 0.4), scale * (1 + pop));
  ctx.drawImage(mound, -mw / 2, -mh * 0.62, mw, mh);

  // Crystal tips push up out of the mouth, rising with each thump
  const emerge = Math.max(0, (progress - 0.3) / 0.7);
  if (emerge > 0) {
    const cs = crystalSprite(R);
    const cw = cs.width / RES;
    const ch = cs.height / RES;
    const rise = emerge * (0.75 + kick * 0.25);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-cw, -ch * 2, cw * 2, ch * 2 - mh * 0.05);
    ctx.clip();
    const k = 0.8 + emerge * 0.45;
    ctx.drawImage(cs, -cw * k / 2, -mh * 0.05 - ch * k * rise, cw * k, ch * k);
    ctx.restore();
  }
  ctx.restore();

  // Light welling up out of the mouth
  ctx.globalCompositeOperation = 'lighter';
  const well = R * (0.3 + progress * 0.22 + kick * 0.14) * scale;
  ctx.globalAlpha = Math.min(1, 0.2 + glow * 0.45) * presence;
  ctx.drawImage(crystalGlow(), x + sx - well, y + R * 0.06 + sy - well * 0.6, well * 2, well * 1.2);
  ctx.restore();

  // ── Over the board: rim flash, shockwave, light column, particles, glints ──
  ctx.globalCompositeOperation = 'lighter';
  if (live) {
    ctx.lineJoin = 'round';
    ctx.globalAlpha = Math.min(1, 0.22 + progress * 0.25 + kick * 0.6);
    ctx.strokeStyle = CRYSTAL(1);
    ctx.lineWidth = 2.2;
    hexPath(ctx, x, y, R * 0.97);
    ctx.stroke();

    // Shockwave: a low hex of light skimming outward past the rim
    const t = Math.min(1, clock.since * 1.25);
    if (t < 1) {
      const rr = R * (0.9 + t * (0.45 + progress * 0.2));
      const fade = (1 - t) ** 1.5 * strength;
      ctx.globalAlpha = 0.28 * fade;
      ctx.lineWidth = 6;
      hexPath(ctx, x, y, rr);
      ctx.stroke();
      ctx.globalAlpha = 0.85 * fade;
      ctx.strokeStyle = CRYSTAL_HOT(1);
      ctx.lineWidth = 1.4;
      hexPath(ctx, x, y, rr);
      ctx.stroke();
    }

    // Final stretch: a column of light climbs out of the pit
    const beam = Math.max(0, (progress - 0.55) / 0.45);
    if (beam > 0) {
      const bh = R * (0.8 + beam * 1.4);
      const bw = R * (0.34 + kick * 0.12);
      const col = sprite('sampleBeam', 32, 128, (g) => {
        const grad = g.createLinearGradient(0, 128, 0, 0);
        grad.addColorStop(0, CRYSTAL_HOT(0.9));
        grad.addColorStop(0.35, CRYSTAL(0.45));
        grad.addColorStop(1, CRYSTAL(0));
        g.fillStyle = grad;
        g.fillRect(0, 0, 32, 128);
        g.globalCompositeOperation = 'destination-in';
        const mask = g.createLinearGradient(0, 0, 32, 0);
        mask.addColorStop(0, 'rgba(0,0,0,0)');
        mask.addColorStop(0.5, 'rgba(0,0,0,1)');
        mask.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = mask;
        g.fillRect(0, 0, 32, 128);
      });
      ctx.globalAlpha = Math.min(1, beam * (0.45 + kick * 0.5));
      ctx.drawImage(col, x + sx - bw / 2, y + R * 0.08 - bh, bw, bh);
    }
  }

  // Dust shockwave on the ground
  ctx.globalCompositeOperation = 'source-over';
  if (live) {
    const t = Math.min(1, clock.since * 1.5);
    if (t < 1) {
      const dust = dustSprite();
      const puffs = 10;
      const ring = R * (0.35 + t * 0.75);
      ctx.globalAlpha = (1 - t) ** 1.3 * 0.75 * strength;
      for (let i = 0; i < puffs; i++) {
        const a = (i / puffs) * TAU + clock.index * 0.7;
        const px = x + Math.cos(a) * ring;
        const py = y + R * 0.14 + Math.sin(a) * ring * 0.5;
        const s = R * (0.2 + t * 0.22);
        ctx.drawImage(dust, px - s, py - s * 0.7, s * 2, s * 1.4);
      }
    }
  }

  drawParticles(ctx, x, y, particles);

  // Crystal glints spat up through the cracks
  if (!still && live) {
    const glints = 2 + Math.round(progress * 7);
    const gs = crystalGlow();
    ctx.globalCompositeOperation = 'lighter';
    const rand = seeded(seed ^ 0x9e37);
    for (let i = 0; i < glints; i++) {
      const period = 0.9 + rand() * 0.8;
      const phase = rand();
      const ox = (rand() - 0.5) * R * 0.9;
      const c = time / period + phase;
      const t = c - Math.floor(c);
      const gx = x + ox + Math.sin(t * 5 + i) * R * 0.06;
      const gy = y + R * 0.15 - t * R * (0.9 + progress * 0.7);
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.9;
      const s = 2.2 + (1 - t) * 1.8;
      ctx.drawImage(gs, gx - s, gy - s, s * 2, s * 2);
    }
  }

  ctx.restore();
}

/** Dust puffs that billow as they fade, shaded clods, and grit. */
function drawParticles(ctx, x, y, particles) {
  if (!particles || !particles.length) return;
  const dust = dustSprite();
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const life = p.maxLife > 0 ? p.life / p.maxLife : 0;
    if (life <= 0) continue;
    const px = x + p.x;
    const py = y + p.y;
    if (p.kind === 'puff') {
      const s = p.size * (0.8 + (1 - life) * 0.6);
      ctx.globalAlpha = life * 0.5;
      ctx.drawImage(dust, px - s, py - s * 0.8, s * 2, s * 1.6);
    } else if (p.kind === 'speck') {
      ctx.globalAlpha = life;
      ctx.fillStyle = p.color;
      const s = Math.max(0.7, p.size * 0.6);
      ctx.fillRect(px - s / 2, py - s / 2, s, s);
    } else {
      ctx.globalAlpha = Math.min(1, life * 1.4);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.rot || 0);
      const s = p.size * 0.75;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-s, -s * 0.3);
      ctx.lineTo(-s * 0.3, -s * 0.8);
      ctx.lineTo(s * 0.7, -s * 0.5);
      ctx.lineTo(s, s * 0.35);
      ctx.lineTo(-s * 0.2, s * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(235, 205, 160, 0.45)';
      ctx.beginPath();
      ctx.moveTo(-s, -s * 0.3);
      ctx.lineTo(-s * 0.3, -s * 0.8);
      ctx.lineTo(s * 0.7, -s * 0.5);
      ctx.lineTo(0, -s * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}
