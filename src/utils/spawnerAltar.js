/**
 * Fire spawner altars: the forge each spawner tower stands on.
 *
 *   base   charred crust plate, molten veins, rune circle, the tower lit from the floor
 *   front  heat shockwaves on each heartbeat, rising embers, orbiting sparks
 *
 * All art is painted once per palette into cached canvases; a frame is only drawImage calls
 * and a few hex strokes. Stronger fire types beat faster, glow hotter and carry more embers.
 * Blackfyre's color drifts, so its art is cached per hue bucket and crossfaded.
 */

const RES = 3;
const TAU = Math.PI * 2;
const cache = new Map();

/** 0 = cinder … 6 = blackfyre */
const RANK = { cinder: 0, flame: 1, blaze: 2, firestorm: 3, inferno: 4, cataclysm: 5, blackfyre: 6 };
const BLACKFYRE_HUE_STEP = 20;

function hashString(value) {
  let h = 2166136261;
  const s = String(value);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseHsl(color) {
  const m = /hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i.exec(String(color));
  if (m) return { h: Number(m[1]), s: Number(m[2]), l: Number(m[3]) };
  return { h: 30, s: 100, l: 55 };
}

const hsl = (h, s, l, a = 1) => `hsla(${h}, ${s}%, ${l}%, ${a})`;

function makePalette(key, h, s, l, black) {
  return {
    key,
    glow: hsl(h, s, l),
    glowA: (a) => hsl(h, s, l, a),
    hot: hsl(h, 100, Math.min(92, l + 30)),
    hotA: (a) => hsl(h, 100, Math.min(92, l + 30), a),
    mid: hsl(h, 95, Math.max(30, l - 12)),
    deep: hsl(h, black ? 50 : 85, black ? 14 : 27),
    crust: hsl(h, black ? 22 : 42, black ? 5 : 13),
    crustEdge: hsl(h, black ? 18 : 36, black ? 3 : 8),
  };
}

/**
 * The palette (or the two Blackfyre buckets to crossfade) for a spawner.
 * @returns {{ a: object, b: object|null, mix: number }}
 */
function palettesFor(type, color) {
  if (type === 'blackfyre') {
    const { h } = parseHsl(color);
    const f = h / BLACKFYRE_HUE_STEP;
    const lo = Math.floor(f);
    const hueA = ((lo * BLACKFYRE_HUE_STEP) % 360 + 360) % 360;
    const hueB = (((lo + 1) * BLACKFYRE_HUE_STEP) % 360 + 360) % 360;
    return {
      a: palette(`bf:${hueA}`, () => makePalette(`bf:${hueA}`, hueA, 88, 60, true)),
      b: palette(`bf:${hueB}`, () => makePalette(`bf:${hueB}`, hueB, 88, 60, true)),
      mix: f - lo,
    };
  }
  const key = `${type}:${color}`;
  return {
    a: palette(key, () => {
      const { h, s, l } = parseHsl(color);
      return makePalette(key, h, s, l, false);
    }),
    b: null,
    mix: 0,
  };
}

const palettes = new Map();
function palette(key, make) {
  let p = palettes.get(key);
  if (!p) {
    p = make();
    palettes.set(key, p);
  }
  return p;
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

/** Seeded crack network in unit space (hex radius 1): main fissures to the rim plus offshoots. */
function crackNetwork(seed) {
  const rand = seeded(seed);
  const lines = [];
  const mains = 7;
  for (let i = 0; i < mains; i++) {
    const base = (i / mains) * TAU + rand() * 0.5;
    let a = base;
    let r = 0.14 + rand() * 0.06;
    let x = Math.cos(a) * r;
    let y = Math.sin(a) * r;
    const pts = [{ x, y }];
    const reach = 0.92 + rand() * 0.06;
    while (r < reach) {
      const step = 0.1 + rand() * 0.08;
      a = base + (rand() - 0.5) * 0.5;
      r = Math.min(reach, r + step);
      x = Math.cos(a) * r;
      y = Math.sin(a) * r;
      pts.push({ x, y });
      if (rand() < 0.4 && r > 0.35 && r < 0.8) {
        const ba = a + (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.5);
        const bl = 0.1 + rand() * 0.14;
        lines.push({ w: 0.55, pts: [{ x, y }, { x: x + Math.cos(ba) * bl, y: y + Math.sin(ba) * bl }] });
      }
    }
    lines.push({ w: 1, pts });
  }
  return lines;
}

function strokeCracks(g, lines, scale, cx, cy, width, style) {
  g.strokeStyle = style;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const line of lines) {
    g.lineWidth = width * line.w;
    g.beginPath();
    line.pts.forEach((p, i) => {
      const x = cx + p.x * scale;
      const y = cy + p.y * scale;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.stroke();
  }
}

const CRACK_SEED = 0x5eed;

/** The crust plate: dark scorched stone, unlit fissures, bevel and a glowing rim. */
function baseSprite(pal, R) {
  const pad = 1.04;
  const size = R * 2 * pad * RES;
  return sprite(`base:${pal.key}:${R}`, size, size, (g) => {
    const c = size / 2;
    const r = R * RES;
    g.save();
    hexPath(g, c, c, r);
    g.clip();

    const fill = g.createRadialGradient(c, c, 0, c, c, r);
    fill.addColorStop(0, pal.glow);
    fill.addColorStop(0.3, pal.mid);
    fill.addColorStop(0.55, pal.deep);
    fill.addColorStop(0.8, pal.crust);
    fill.addColorStop(1, pal.crustEdge);
    g.fillStyle = fill;
    g.fillRect(0, 0, size, size);

    // Grit: ash flecks and darker pits
    const rand = seeded(0xa5a5);
    for (let i = 0; i < 220; i++) {
      const a = rand() * TAU;
      const d = Math.sqrt(rand()) * r;
      const s = (0.4 + rand() * 1.1) * RES;
      g.fillStyle = rand() < 0.55 ? 'rgba(0,0,0,0.35)' : 'rgba(255,240,220,0.06)';
      g.beginPath();
      g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, s, 0, TAU);
      g.fill();
    }

    // Fissures cut into the crust (the veins sprite lights them)
    const lines = crackNetwork(CRACK_SEED);
    strokeCracks(g, lines, r, c, c, 4.2 * RES, 'rgba(0,0,0,0.6)');
    strokeCracks(g, lines, r, c, c, 2.2 * RES, pal.mid);

    // Bevel: lit from the top-left like the rest of the board
    const bevel = g.createLinearGradient(c - r, c - r, c + r, c + r);
    bevel.addColorStop(0, 'rgba(255,236,210,0.22)');
    bevel.addColorStop(0.45, 'rgba(255,236,210,0)');
    bevel.addColorStop(0.55, 'rgba(0,0,0,0)');
    bevel.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.lineWidth = r * 0.14;
    g.strokeStyle = bevel;
    hexPath(g, c, c, r * 0.95);
    g.stroke();

    g.lineWidth = 1.2 * RES;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    hexPath(g, c, c, r * 0.86);
    g.stroke();
    g.restore();

    // Forged rivets at the corners, glowing from the heat inside
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      const sx = c + Math.cos(a) * r * 0.87;
      const sy = c + Math.sin(a) * r * 0.87;
      const sr = 2.3 * RES;
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.beginPath();
      g.arc(sx, sy + 0.5 * RES, sr * 1.15, 0, TAU);
      g.fill();
      const stud = g.createRadialGradient(sx - sr * 0.35, sy - sr * 0.35, 0, sx, sy, sr);
      stud.addColorStop(0, pal.hot);
      stud.addColorStop(0.45, pal.glow);
      stud.addColorStop(1, pal.deep);
      g.fillStyle = stud;
      g.beginPath();
      g.arc(sx, sy, sr, 0, TAU);
      g.fill();
    }

    // Rim
    g.lineJoin = 'round';
    g.lineWidth = 3.2 * RES;
    g.strokeStyle = pal.glowA(0.35);
    hexPath(g, c, c, r * 0.985);
    g.stroke();
    g.lineWidth = 1.3 * RES;
    g.strokeStyle = pal.glow;
    hexPath(g, c, c, r * 0.985);
    g.stroke();
  });
}

/** Molten light in the fissures, drawn additively and pulsed. */
function veinsSprite(pal, R) {
  const size = R * 2.1 * RES;
  return sprite(`veins:${pal.key}:${R}`, size, size, (g) => {
    const c = size / 2;
    const r = R * RES;
    hexPath(g, c, c, r * 0.97);
    g.clip();
    const lines = crackNetwork(CRACK_SEED);
    strokeCracks(g, lines, r, c, c, 8 * RES, pal.glowA(0.22));
    strokeCracks(g, lines, r, c, c, 3.6 * RES, pal.glowA(0.85));
    strokeCracks(g, lines, r, c, c, 1.5 * RES, pal.hot);
    const pool = g.createRadialGradient(c, c, 0, c, c, r * 0.6);
    pool.addColorStop(0, pal.hotA(0.85));
    pool.addColorStop(0.4, pal.glowA(0.5));
    pool.addColorStop(1, pal.glowA(0));
    g.fillStyle = pool;
    g.fillRect(0, 0, size, size);
  });
}

/** Rune circle: two rings with a band of glyphs between them. */
function runeSprite(pal, R) {
  const size = R * 2 * RES;
  return sprite(`runes:${pal.key}:${R}`, size, size, (g) => {
    const c = size / 2;
    const outer = R * 0.8 * RES;
    const inner = R * 0.66 * RES;
    g.lineCap = 'round';
    g.lineJoin = 'round';

    g.strokeStyle = pal.glowA(0.25);
    g.lineWidth = 3.4 * RES;
    for (const rr of [outer, inner]) {
      g.beginPath();
      g.arc(c, c, rr, 0, TAU);
      g.stroke();
    }
    g.strokeStyle = pal.hot;
    g.lineWidth = 0.9 * RES;
    for (const rr of [outer, inner]) {
      g.beginPath();
      g.arc(c, c, rr, 0, TAU);
      g.stroke();
    }

    const rand = seeded(0x7e1);
    const glyphs = 16;
    const band = outer - inner;
    for (let i = 0; i < glyphs; i++) {
      const a = (i / glyphs) * TAU;
      g.save();
      g.translate(c + Math.cos(a) * (inner + band / 2), c + Math.sin(a) * (inner + band / 2));
      g.rotate(a + Math.PI / 2);
      const h = band * 0.34;
      const w = band * 0.2;
      g.beginPath();
      g.moveTo(0, -h);
      g.lineTo(0, h);
      const marks = 1 + Math.floor(rand() * 3);
      for (let m = 0; m < marks; m++) {
        const y = -h + (m + 0.5) * ((2 * h) / marks) * 0.9;
        const dir = rand() < 0.5 ? -1 : 1;
        g.moveTo(0, y);
        g.lineTo(dir * w, y + (rand() < 0.5 ? -1 : 1) * w * 0.8);
      }
      g.strokeStyle = pal.glowA(0.6);
      g.lineWidth = 2.8 * RES;
      g.stroke();
      g.strokeStyle = pal.hot;
      g.lineWidth = 1 * RES;
      g.stroke();
      g.restore();
    }
  });
}

/** Wide, flat falloff so the light reaches past the rim onto the neighboring rock. */
function auraSprite(pal) {
  return sprite(`aura:${pal.key}`, 128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, pal.glowA(0.55));
    grad.addColorStop(0.55, pal.glowA(0.34));
    grad.addColorStop(0.78, pal.glowA(0.1));
    grad.addColorStop(1, pal.glowA(0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

function glowSprite(pal) {
  return sprite(`glow:${pal.key}`, 64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, pal.hotA(1));
    grad.addColorStop(0.25, pal.glowA(0.75));
    grad.addColorStop(0.6, pal.glowA(0.18));
    grad.addColorStop(1, pal.glowA(0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

/** The tower's silhouette lit from below in the fire color; drawn additively over the sprite. */
function underlightSprite(pal, img, w, h) {
  const key = `under:${pal.key}:${img.src}:${Math.round(w)}x${Math.round(h)}`;
  return sprite(key, w * RES, h * RES, (g, cv) => {
    g.drawImage(img, 0, 0, cv.width, cv.height);
    g.globalCompositeOperation = 'source-in';
    const grad = g.createLinearGradient(0, cv.height, 0, 0);
    grad.addColorStop(0, pal.hotA(0.95));
    grad.addColorStop(0.3, pal.glowA(0.55));
    grad.addColorStop(0.7, pal.glowA(0));
    g.fillStyle = grad;
    g.fillRect(0, 0, cv.width, cv.height);
  });
}

function rankOf(type) {
  return RANK[type] ?? 0;
}

/**
 * Double heartbeat, 0..~1.1. `u` is the phase within one beat cycle.
 */
function heartbeat(u) {
  const k = (c, w) => Math.exp(-(((u - c) / w) ** 2));
  return k(0.06, 0.05) + 0.6 * k(0.24, 0.055);
}

/**
 * Shared timing for one spawner so the base and front layers beat together.
 * @param {string} type
 * @param {string} seedKey "q,r"
 * @param {number} time seconds
 */
export function spawnerAltarClock(type, seedKey, time) {
  const rank = rankOf(type);
  const period = 1.55 - rank * 0.09;
  const offset = (hashString(seedKey) % 1000) / 1000;
  const cycle = time / period + offset;
  const u = cycle - Math.floor(cycle);
  return { rank, period, u, beat: heartbeat(u), offset };
}

function drawCrossfaded(ctx, pals, alpha, draw) {
  if (!pals.b || pals.mix <= 0.001) {
    ctx.globalAlpha = alpha;
    draw(pals.a);
    return;
  }
  ctx.globalAlpha = alpha;
  draw(pals.a);
  ctx.globalAlpha = alpha * pals.mix;
  draw(pals.b);
}

/**
 * Plate, veins, runes, the tower and its underlight. Replaces the old flat hex + icon.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, R: number, type: string, color: string, seedKey: string,
 *   time: number, motion: number, simplified: boolean, img: HTMLImageElement|null, iconSize: number }} o
 */
export function drawSpawnerAltarBase(ctx, o) {
  const { x, y, R, type, color, seedKey, motion, simplified, img, iconSize } = o;
  const time = motion > 0.5 ? o.time : 1.4;
  const pals = palettesFor(type, color);
  const clock = spawnerAltarClock(type, seedKey, time);
  const heat = 1 + clock.rank * 0.1;
  const turn = (hashString(seedKey) % 6) * (Math.PI / 3);

  ctx.save();
  ctx.translate(x, y);

  // Light pooling on the surrounding rock
  if (!simplified) {
    ctx.globalCompositeOperation = 'lighter';
    drawCrossfaded(ctx, pals, 0.5 + clock.beat * 0.3, (p) => {
      const g = auraSprite(p);
      const gw = R * 3.4;
      ctx.drawImage(g, -gw / 2, -gw * 0.46, gw, gw * 0.92);
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // Plate, turned a seeded multiple of 60° so neighbors' cracks differ
  ctx.rotate(turn);
  drawCrossfaded(ctx, pals, 1, (p) => {
    const s = baseSprite(p, R);
    const w = s.width / RES;
    ctx.drawImage(s, -w / 2, -w / 2, w, w);
  });

  // Molten veins breathe on the heartbeat
  ctx.globalCompositeOperation = 'lighter';
  const flicker = simplified ? 0 : Math.sin(time * 9.7 + clock.offset * 20) * 0.05;
  const veinAlpha = Math.min(1, (0.42 + clock.beat * 0.5 + flicker) * (0.85 + heat * 0.15));
  drawCrossfaded(ctx, pals, veinAlpha, (p) => {
    const s = veinsSprite(p, R);
    const w = s.width / RES;
    ctx.drawImage(s, -w / 2, -w / 2, w, w);
  });
  ctx.rotate(-turn);

  // Rune circle turns slowly; stronger fire spins it faster
  const spin = time * (0.22 + clock.rank * 0.035) + clock.offset * TAU;
  ctx.rotate(spin);
  drawCrossfaded(ctx, pals, 0.5 + clock.beat * 0.35, (p) => {
    const s = runeSprite(p, R);
    const w = s.width / RES;
    ctx.drawImage(s, -w / 2, -w / 2, w, w);
  });
  ctx.rotate(-spin);

  // Heat bloom behind the tower
  drawCrossfaded(ctx, pals, 0.28 + clock.beat * 0.22, (p) => {
    const g = glowSprite(p);
    const gw = R * 1.7;
    ctx.drawImage(g, -gw / 2, -gw * 0.42, gw, gw * 0.84);
  });

  // Contact shadow so the tower sits in the plate
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.5;
  const shadow = sprite('altarShadow', 64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
  ctx.drawImage(shadow, -R * 0.55, R * 0.42, R * 1.1, R * 0.4);

  // The tower itself, then its floor-lit silhouette
  if (img && img.complete && img.naturalWidth > 0) {
    const aspect = img.naturalWidth / img.naturalHeight;
    const sw = aspect > 1 ? iconSize : iconSize * aspect;
    const sh = aspect > 1 ? iconSize / aspect : iconSize;
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -sw / 2, -sh / 2, sw, sh);
    ctx.globalCompositeOperation = 'lighter';
    drawCrossfaded(ctx, pals, 0.16 + clock.beat * 0.3, (p) => {
      ctx.drawImage(underlightSprite(p, img, sw, sh), -sw / 2, -sh / 2, sw, sh);
    });
  }

  ctx.restore();
}

/**
 * Heat shockwaves on each beat, embers rising off the forge, sparks orbiting the runes.
 * Drawn after the base pass so they sit over the tower.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, R: number, type: string, color: string, seedKey: string,
 *   time: number, motion: number, simplified: boolean }} o
 */
export function drawSpawnerAltarFront(ctx, o) {
  const { x, y, R, type, color, seedKey, motion, simplified } = o;
  const time = motion > 0.5 ? o.time : 1.4;
  const pals = palettesFor(type, color);
  const pal = pals.mix > 0.5 && pals.b ? pals.b : pals.a;
  const clock = spawnerAltarClock(type, seedKey, time);

  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';

  // Shockwaves: one per heartbeat, overlapping the next cycle's
  const ringDur = 1.3;
  for (let k = 0; k < 2; k++) {
    const age = ((clock.u - 0.05 + 1) % 1) * clock.period + k * clock.period;
    const t = age / ringDur;
    if (t >= 1) continue;
    const ease = 1 - (1 - t) ** 3;
    const rr = R * (0.98 + ease * (0.42 + clock.rank * 0.03));
    const fade = (1 - t) ** 1.6;
    ctx.globalAlpha = 0.3 * fade;
    ctx.strokeStyle = pal.glow;
    ctx.lineWidth = 6 * (1 - t * 0.5);
    hexPath(ctx, 0, 0, rr);
    ctx.stroke();
    ctx.globalAlpha = 0.95 * fade;
    ctx.strokeStyle = pal.hot;
    ctx.lineWidth = 1.5;
    hexPath(ctx, 0, 0, rr);
    ctx.stroke();
  }

  if (!simplified && motion > 0.5) {
    const glow = glowSprite(pal);

    // Embers lifting off the plate and drifting up past the tower
    const embers = 5 + clock.rank;
    const rand = seeded(hashString(seedKey) ^ 0x51);
    for (let i = 0; i < embers; i++) {
      const period = 1.5 + rand() * 1.3;
      const phase = rand();
      const startX = (rand() - 0.5) * R * 1.1;
      const sway = 0.08 + rand() * 0.12;
      const size = (2.4 + rand() * 2.2) * (1 + clock.rank * 0.05);
      const c = time / period + phase;
      const t = c - Math.floor(c);
      const ex = startX + Math.sin(t * 7 + i * 1.7) * R * sway;
      const ey = R * 0.35 - t * R * 1.85;
      const a = Math.sin(t * Math.PI) ** 1.4;
      ctx.globalAlpha = 0.9 * a;
      const s = size * (1 - t * 0.45);
      ctx.drawImage(glow, ex - s, ey - s, s * 2, s * 2);
    }

    // Sparks riding the rune circle
    const motes = 2 + Math.floor(clock.rank / 2);
    const orbit = R * 0.73;
    const spin = time * (0.9 + clock.rank * 0.08) + clock.offset * TAU;
    for (let i = 0; i < motes; i++) {
      const a = spin + (i / motes) * TAU;
      const mx = Math.cos(a) * orbit;
      const my = Math.sin(a) * orbit;
      // Behind the tower's body the motes dim so they read as circling it
      const front = Math.sin(a) > -0.2 ? 1 : 0.35;
      ctx.globalAlpha = (0.55 + clock.beat * 0.35) * front;
      const s = 3.2 + clock.beat * 1.2;
      ctx.drawImage(glow, mx - s, my - s, s * 2, s * 2);
    }
  }

  ctx.restore();
}
