/**
 * Hero blessing: the look of a tower or item running on borrowed divine power.
 *
 * On the sprite (map + inventory): prismatic foil blended into the art so shading survives,
 * a trading-card shine that sweeps across every few seconds, and a gold rim light hugging the
 * silhouette. On the map: a rotating gold sigil under the tower with sparks running its ring,
 * light motes rising off it, twinkling glints and a hex-shaped power pulse.
 *
 * Painted pieces are cached (rim masks per sprite size); a frame is drawImage calls.
 */

const TAU = Math.PI * 2;
const cache = new Map();

const GOLD_HOT = [255, 246, 214];
const GOLD = [255, 208, 96];
const AMBER = [236, 146, 40];

const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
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

const glowSprite = () => sprite('glow', 64, 64, (g) => {
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, rgba(GOLD_HOT, 1));
  grad.addColorStop(0.25, rgba(GOLD, 0.7));
  grad.addColorStop(0.6, rgba(AMBER, 0.18));
  grad.addColorStop(1, rgba(AMBER, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
});

const poolSprite = () => sprite('pool', 128, 128, (g) => {
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, rgba(GOLD_HOT, 0.55));
  grad.addColorStop(0.35, rgba(GOLD, 0.32));
  grad.addColorStop(0.7, rgba(AMBER, 0.1));
  grad.addColorStop(1, rgba(AMBER, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
});

/** Four-point star glint. */
const starSprite = () => sprite('star', 64, 64, (g) => {
  const c = 32;
  const halo = g.createRadialGradient(c, c, 0, c, c, 20);
  halo.addColorStop(0, rgba(GOLD_HOT, 0.8));
  halo.addColorStop(1, rgba(GOLD, 0));
  g.fillStyle = halo;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255, 255, 255, 1)';
  g.shadowColor = rgba(GOLD, 1);
  g.shadowBlur = 6;
  const star = (L, w) => {
    g.beginPath();
    g.moveTo(0, -L);
    g.quadraticCurveTo(w, -w, L, 0);
    g.quadraticCurveTo(w, w, 0, L);
    g.quadraticCurveTo(-w, w, -L, 0);
    g.quadraticCurveTo(-w, -w, 0, -L);
    g.fill();
  };
  g.translate(c, c);
  star(30, 3);
  g.rotate(Math.PI / 4);
  g.globalAlpha = 0.5;
  star(15, 2);
});

const RING_R = 0.44;
/** Rune ring: double circle, tick marks and glyph dashes. Rotates under the tower. */
const ringSprite = () => sprite('ring', 256, 256, (g, S) => {
  const c = S / 2;
  const r = S * RING_R;
  g.strokeStyle = rgba(GOLD, 0.95);
  g.shadowColor = rgba(GOLD, 0.9);
  g.shadowBlur = 8;
  g.lineWidth = 2.6;
  g.beginPath();
  g.arc(c, c, r, 0, TAU);
  g.stroke();
  g.lineWidth = 1.4;
  g.strokeStyle = rgba(GOLD_HOT, 0.7);
  g.beginPath();
  g.arc(c, c, r - 11, 0, TAU);
  g.stroke();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU;
    const major = i % 3 === 0;
    const r0 = r - (major ? 11 : 7);
    g.lineWidth = major ? 2 : 1.2;
    g.strokeStyle = rgba(major ? GOLD_HOT : GOLD, major ? 0.95 : 0.6);
    g.beginPath();
    g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    g.stroke();
  }
  // Glyph dashes in the band just outside the ring
  g.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.12;
    const len = 0.12 + h01(i + 7) * 0.14;
    g.strokeStyle = rgba(GOLD, 0.55 + h01(i) * 0.35);
    g.beginPath();
    g.arc(c, c, r + 8, a, a + len);
    g.stroke();
    g.fillStyle = rgba(GOLD_HOT, 0.9);
    g.beginPath();
    g.arc(c + Math.cos(a + len + 0.06) * (r + 8), c + Math.sin(a + len + 0.06) * (r + 8), 2, 0, TAU);
    g.fill();
  }
});

function hexPath(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

const HEX_R = 0.42;
/**
 * Consecrated tile: gilded edge on the board's pointy-top hex, warm wash inside,
 * diamond studs at the vertices.
 */
const sealSprite = () => sprite('seal', 256, 256, (g, S) => {
  const c = S / 2;
  const r = S * HEX_R;
  const wash = g.createRadialGradient(c, c, r * 0.2, c, c, r);
  wash.addColorStop(0, rgba(GOLD, 0.05));
  wash.addColorStop(0.75, rgba(GOLD, 0.16));
  wash.addColorStop(1, rgba(GOLD_HOT, 0.42));
  g.fillStyle = wash;
  hexPath(g, c, c, r);
  g.fill();
  g.shadowColor = rgba(GOLD, 1);
  g.shadowBlur = 14;
  g.strokeStyle = rgba(GOLD, 0.95);
  g.lineWidth = 4;
  hexPath(g, c, c, r);
  g.stroke();
  g.shadowBlur = 4;
  g.strokeStyle = rgba(GOLD_HOT, 1);
  g.lineWidth = 1.6;
  hexPath(g, c, c, r);
  g.stroke();
  g.strokeStyle = rgba(GOLD_HOT, 0.4);
  g.lineWidth = 1.2;
  hexPath(g, c, c, r * 0.88);
  g.stroke();
  g.fillStyle = rgba(GOLD_HOT, 1);
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    g.beginPath();
    g.moveTo(x, y - 6);
    g.lineTo(x + 4, y);
    g.lineTo(x, y + 6);
    g.lineTo(x - 4, y);
    g.closePath();
    g.fill();
  }
});

/** Soft column of light rising off the tile, anchored at its bottom-centre. */
const pillarSprite = () => sprite('pillar', 64, 256, (g, w, h) => {
  const v = g.createLinearGradient(0, h, 0, 0);
  v.addColorStop(0, rgba(GOLD_HOT, 0.9));
  v.addColorStop(0.25, rgba(GOLD, 0.5));
  v.addColorStop(0.7, rgba(GOLD, 0.12));
  v.addColorStop(1, rgba(GOLD, 0));
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  const across = g.createLinearGradient(0, 0, w, 0);
  across.addColorStop(0, 'rgba(0,0,0,0)');
  across.addColorStop(0.5, 'rgba(0,0,0,1)');
  across.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = across;
  g.fillRect(0, 0, w, h);
});

const PULSE_R = 0.46;
const pulseSprite = () => sprite('pulse', 256, 256, (g, S) => {
  const c = S / 2;
  g.shadowColor = rgba(GOLD, 1);
  g.shadowBlur = 12;
  g.strokeStyle = rgba(GOLD_HOT, 1);
  g.lineWidth = 4;
  hexPath(g, c, c, S * PULSE_R);
  g.stroke();
});

/** 0..1 slow breathing shared by every layer. */
const breathe = (t, phase) => 0.5 + 0.5 * Math.sin(t * 2.1 + phase);

/**
 * Ground layer under a blessed tower (draw before the base sprite).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} R hex radius
 * @param {number} t seconds
 * @param {number} phase per-entity phase
 * @param {number} [motion] 0 freezes animation
 */
export function drawBlessingGround(ctx, x, y, R, t, phase, motion = 1) {
  const tt = motion ? t : 0;
  const b = motion ? breathe(tt, phase) : 0.5;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  let s = R * (1.05 + 0.08 * b);
  ctx.globalAlpha = 0.5 + 0.25 * b;
  ctx.drawImage(poolSprite(), x - s, y - s, s * 2, s * 2);

  const pw = R * 1.45;
  const ph = R * (2.4 + 0.25 * b);
  ctx.globalAlpha = 0.32 + 0.18 * b;
  ctx.drawImage(pillarSprite(), x - pw / 2, y + R * 0.35 - ph, pw, ph);

  // Seal traces the tile edge; the rune ring turns just inside it
  s = (R * 0.97) / HEX_R / 2;
  ctx.globalAlpha = 0.6 + 0.35 * b;
  ctx.drawImage(sealSprite(), x - s, y - s, s * 2, s * 2);

  const ringR = R * 0.9;
  s = ringR / RING_R / 2;
  const ang = tt * 0.35 + phase;
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = 0.6 + 0.25 * b;
  ctx.drawImage(ringSprite(), -s, -s, s * 2, s * 2);
  ctx.rotate(-ang);

  // Two sparks chasing each other round the ring, each with a fading tail
  const glow = glowSprite();
  for (let k = 0; k < 2; k++) {
    const head = tt * 1.9 + phase + k * Math.PI;
    for (let i = 0; i < 6; i++) {
      const a = head - i * 0.09;
      const gs = R * (0.22 - i * 0.025);
      ctx.globalAlpha = (1 - i / 6) * 0.95;
      ctx.drawImage(glow, Math.cos(a) * ringR - gs, Math.sin(a) * ringR - gs, gs * 2, gs * 2);
    }
  }
  ctx.restore();
}

/**
 * Crown layer above a blessed tower or item (draw after the top sprite).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} R hex radius
 * @param {number} t seconds
 * @param {number} phase per-entity phase
 * @param {{ motion?: number, scale?: number, pulse?: boolean }} [o]
 */
export function drawBlessingCrown(ctx, x, y, R, t, phase, o = {}) {
  const motion = o.motion ?? 1;
  if (!motion) return;
  const sc = o.scale ?? 1;
  const seed = Math.floor(phase * 1000) | 0;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (o.pulse !== false) {
    const u = frac(t / 2.6 + phase / TAU);
    if (u < 0.6) {
      const f = u / 0.6;
      const pr = R * sc * (0.7 + 0.6 * (1 - (1 - f) ** 2));
      const d = pr / PULSE_R / 2;
      ctx.globalAlpha = (1 - f) * (1 - f) * 0.8;
      ctx.drawImage(pulseSprite(), x - d, y - d, d * 2, d * 2);
    }
  }

  const glow = glowSprite();
  const n = Math.round(9 * sc);
  for (let i = 0; i < n; i++) {
    const k = seed + i * 11;
    const s1 = h01(k);
    const T = 1.7 + h01(k + 1) * 1.1;
    const u = frac(t / T + h01(k + 2));
    const px = x + (s1 - 0.5) * R * 1.3 * sc + Math.sin(u * TAU + s1 * 9) * R * 0.07;
    const py = y + R * 0.45 * sc - u * R * 1.55 * sc;
    const a = Math.sin(Math.PI * u);
    const gs = (3 + h01(k + 3) * 3) * sc * (1 - u * 0.35);
    ctx.globalAlpha = a * 0.85;
    ctx.drawImage(glow, px - gs * 2, py - gs * 2, gs * 4, gs * 4);
    ctx.globalAlpha = a;
    ctx.drawImage(glow, px - gs * 0.7, py - gs * 0.7, gs * 1.4, gs * 1.4);
  }

  const star = starSprite();
  for (let i = 0; i < 3; i++) {
    const k = seed + 300 + i * 17;
    const P = 2.1 + h01(k) * 0.9;
    const v = t / P + h01(k + 1);
    const slot = Math.floor(v);
    const l = (v - slot) * P;
    if (l > 0.42) continue;
    const ks = (slot * 131 + k) | 0;
    const ra = h01(ks) * TAU;
    const rd = Math.sqrt(h01(ks + 1)) * R * 0.5 * sc;
    const pop = Math.sin((l / 0.42) * Math.PI);
    const ss = R * (0.32 + 0.16 * h01(ks + 2)) * sc * pop;
    ctx.globalAlpha = pop;
    ctx.save();
    ctx.translate(x + Math.cos(ra) * rd, y + Math.sin(ra) * rd * 0.85);
    ctx.rotate(l * 1.2);
    ctx.drawImage(star, -ss, -ss, ss * 2, ss * 2);
    ctx.restore();
  }
  ctx.restore();
}

/** @type {WeakMap<object, Map<string, HTMLCanvasElement>>} */
const rimCache = new WeakMap();
let rimScratch = null;

/**
 * Gold rim light hugging the sprite silhouette (sprite minus an eroded copy).
 * Cached per sprite + placement box.
 */
function rimFor(spriteImg, pw, ph, ox, oy, dw, dh) {
  let bySize = rimCache.get(spriteImg);
  if (!bySize) {
    bySize = new Map();
    rimCache.set(spriteImg, bySize);
  }
  const key = `${pw}x${ph}:${Math.round(ox)},${Math.round(oy)},${Math.round(dw)}x${Math.round(dh)}`;
  let rim = bySize.get(key);
  if (rim) return rim;
  if (bySize.size > 24) bySize.clear();

  rim = document.createElement('canvas');
  rim.width = pw;
  rim.height = ph;
  if (!rimScratch) rimScratch = document.createElement('canvas');
  rimScratch.width = pw;
  rimScratch.height = ph;
  const e = rimScratch.getContext('2d');
  const d = Math.max(1.25, Math.min(pw, ph) * 0.028);
  e.clearRect(0, 0, pw, ph);
  e.drawImage(spriteImg, ox, oy, dw, dh);
  e.globalCompositeOperation = 'destination-in';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    e.drawImage(spriteImg, ox + Math.cos(a) * d, oy + Math.sin(a) * d, dw, dh);
  }
  e.globalCompositeOperation = 'source-over';

  const g = rim.getContext('2d');
  g.drawImage(spriteImg, ox, oy, dw, dh);
  g.globalCompositeOperation = 'destination-out';
  g.drawImage(rimScratch, 0, 0);
  g.globalCompositeOperation = 'source-in';
  const grad = g.createLinearGradient(0, 0, pw * 0.4, ph);
  grad.addColorStop(0, rgba(GOLD_HOT, 1));
  grad.addColorStop(0.5, rgba(GOLD, 0.95));
  grad.addColorStop(1, rgba(AMBER, 0.85));
  g.fillStyle = grad;
  g.fillRect(0, 0, pw, ph);
  bySize.set(key, rim);
  return rim;
}

const SWEEP_PERIOD = 2.8;
const SWEEP_ACTIVE = 0.42;

/**
 * Paint the blessed look onto a sprite already drawn into `g` at the placement box,
 * then clip everything to the sprite's own pixels.
 * @param {CanvasRenderingContext2D} g
 * @param {CanvasImageSource} spriteImg
 * @param {number} pw canvas width
 * @param {number} ph canvas height
 * @param {{ ox: number, oy: number, dw: number, dh: number }} box
 * @param {number} t seconds
 * @param {number} phase
 */
export function paintBlessedSprite(g, spriteImg, pw, ph, box, t, phase) {
  const { ox, oy, dw, dh } = box;
  const b = breathe(t, phase);

  // Thin-film foil: two hue cycles drifting across, blended so the art's shading survives
  const hue = (t * 40 + phase * 57) % 360;
  const ang = 0.7 + Math.sin(t * 0.45 + phase) * 0.35;
  const cx = pw / 2;
  const cy = ph / 2;
  const reach = Math.max(pw, ph) * 0.75;
  const dx = Math.cos(ang) * reach;
  const dy = Math.sin(ang) * reach;
  const foil = g.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  for (let i = 0; i <= 8; i++) {
    foil.addColorStop(i / 8, `hsla(${(hue + i * 90) % 360}, 100%, 62%, 0.75)`);
  }
  g.globalCompositeOperation = 'overlay';
  g.fillStyle = foil;
  g.fillRect(0, 0, pw, ph);

  // Warm lift so the piece reads gilded rather than rainbow-washed
  g.globalCompositeOperation = 'soft-light';
  g.fillStyle = rgba(GOLD, 0.35 + 0.15 * b);
  g.fillRect(0, 0, pw, ph);

  // Card shine: a bright band with prismatic fringes sweeps corner to corner, then rests
  const u = frac(t / SWEEP_PERIOD + phase / TAU);
  if (u < SWEEP_ACTIVE) {
    const f = u / SWEEP_ACTIVE;
    const nx = 0.857;
    const ny = 0.514;
    const span = pw * nx + ph * ny;
    const bw = span * 0.17;
    const pos = -bw + f * (span + bw * 2);
    const band = g.createLinearGradient(nx * (pos - bw), ny * (pos - bw), nx * (pos + bw), ny * (pos + bw));
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.3, `hsla(${(hue + 180) % 360}, 100%, 70%, 0.35)`);
    band.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    band.addColorStop(0.62, rgba(GOLD_HOT, 0.6));
    band.addColorStop(0.75, `hsla(${(hue + 300) % 360}, 100%, 70%, 0.3)`);
    band.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = band;
    g.fillRect(0, 0, pw, ph);
  }

  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.55 + 0.4 * b;
  g.drawImage(rimFor(spriteImg, pw, ph, ox, oy, dw, dh), 0, 0);
  g.globalAlpha = 1;

  g.globalCompositeOperation = 'destination-in';
  g.drawImage(spriteImg, ox, oy, dw, dh);
  g.globalCompositeOperation = 'source-over';
}

/** Paint every cached piece up front. */
export function prewarmBlessingFx() {
  glowSprite();
  poolSprite();
  starSprite();
  ringSprite();
  sealSprite();
  pillarSprite();
  pulseSprite();
}
