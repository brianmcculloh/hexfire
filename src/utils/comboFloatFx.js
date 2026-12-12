/**
 * Combo flourish — a tiered title slam floating over the combo.
 *
 * Phrase "MONSTER 91X FIRE COMBO!" is split into a giant tier word ("MONSTER"), a ribbon
 * banner ("91× FIRE COMBO!") and a counting XP line. Everything scales with `comboPower`
 * (0–1 tier strength): type size, starburst rays, shockwave rings, sparks, shake, word echoes,
 * sheen frequency. Fire combos shed rising embers, vortex combos orbit swirling motes.
 *
 * All text art is painted once per notification into offscreen canvases (glow via
 * downscaled silhouettes, no shadowBlur); per frame is drawImage + a few strokes.
 */

const COMBO_FONT = '"Luckiest Guy", Impact, sans-serif';
const TAU = Math.PI * 2;
/** Seconds until the tier word lands. */
const IMPACT = 0.15;
const EXIT_SEC = 0.75;
const OUTLINE = '#130a1c';
const COMBO_ICON_SRC = {
  fire: 'assets/images/misc/combo_fire.png',
  vortex: 'assets/images/misc/combo_vortex.png',
};

/** @type {Map<string, HTMLImageElement>} */
const comboIconImages = new Map();

function preloadComboIcon(kind) {
  const src = COMBO_ICON_SRC[kind];
  if (!src || typeof Image === 'undefined' || comboIconImages.has(src)) return;
  const img = new Image();
  img.src = src;
  img.decode?.().catch(() => {});
  comboIconImages.set(src, img);
}

preloadComboIcon('fire');
preloadComboIcon('vortex');

function getComboIcon(kind) {
  const src = COMBO_ICON_SRC[kind];
  if (!src) return null;
  preloadComboIcon(kind);
  const img = comboIconImages.get(src);
  if (!img || !img.complete || img.naturalWidth <= 0) return null;
  return img;
}

if (typeof document !== 'undefined' && document.fonts?.load) {
  document.fonts.load(`400 64px ${COMBO_FONT}`).catch(() => {});
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function easeOutBack(t, k = 1.9) {
  const u = t - 1;
  return 1 + (k + 1) * u * u * u + k * u * u;
}

function parseHexColor(hex) {
  const raw = String(hex || '#00F0FF').replace('#', '');
  const n = raw.length === 3
    ? parseInt(raw.split('').map((c) => c + c).join(''), 16)
    : parseInt(raw.padEnd(6, '0').slice(0, 6), 16);
  if (!Number.isFinite(n)) return { r: 0, g: 240, b: 255 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };

function mixRgb(a, b, t) {
  return { r: lerp(a.r, b.r, t), g: lerp(a.g, b.g, t), b: lerp(a.b, b.b, t) };
}

function rgba({ r, g, b }, a = 1) {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/* ───────────────────────── shared sprites ───────────────────────── */

const spriteCache = new Map();

/** Soft radial glow: white-hot core into the tint. Drawn with 'lighter'. */
function glowSprite(rgb) {
  const key = `g${rgb.r},${rgb.g},${rgb.b}`;
  let c = spriteCache.get(key);
  if (c) return c;
  const S = 128;
  c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, rgba(mixRgb(rgb, WHITE, 0.85), 1));
  grad.addColorStop(0.18, rgba(mixRgb(rgb, WHITE, 0.35), 0.8));
  grad.addColorStop(0.45, rgba(rgb, 0.32));
  grad.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  spriteCache.set(key, c);
  return c;
}

/** Starburst: tapered light wedges fading outward. */
function raysSprite(rgb, count) {
  const key = `r${rgb.r},${rgb.g},${rgb.b},${count}`;
  let c = spriteCache.get(key);
  if (c) return c;
  const S = 512;
  const R = S / 2;
  c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.translate(R, R);
  const grad = g.createRadialGradient(0, 0, R * 0.08, 0, 0, R);
  grad.addColorStop(0, rgba(mixRgb(rgb, WHITE, 0.7), 0.95));
  grad.addColorStop(0.35, rgba(rgb, 0.55));
  grad.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = grad;
  const step = TAU / count;
  for (let i = 0; i < count; i++) {
    const a = i * step;
    const half = step * (i % 2 ? 0.16 : 0.26);
    const len = R * (i % 2 ? 0.78 : 1);
    g.beginPath();
    g.moveTo(Math.cos(a - half * 0.25) * R * 0.05, Math.sin(a - half * 0.25) * R * 0.05);
    g.lineTo(Math.cos(a - half) * len, Math.sin(a - half) * len);
    g.lineTo(Math.cos(a + half) * len, Math.sin(a + half) * len);
    g.lineTo(Math.cos(a + half * 0.25) * R * 0.05, Math.sin(a + half * 0.25) * R * 0.05);
    g.closePath();
    g.fill();
  }
  spriteCache.set(key, c);
  return c;
}

/** Four-point twinkle star for sparks. */
function starSprite(rgb) {
  const key = `s${rgb.r},${rgb.g},${rgb.b}`;
  let c = spriteCache.get(key);
  if (c) return c;
  const S = 64;
  const R = S / 2;
  c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.translate(R, R);
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, R);
  halo.addColorStop(0, rgba(mixRgb(rgb, WHITE, 0.6), 0.75));
  halo.addColorStop(0.4, rgba(rgb, 0.22));
  halo.addColorStop(1, rgba(rgb, 0));
  g.fillStyle = halo;
  g.fillRect(-R, -R, S, S);
  g.fillStyle = '#ffffff';
  g.beginPath();
  const w = R * 0.13;
  g.moveTo(0, -R * 0.95);
  g.quadraticCurveTo(w, -w, R * 0.95, 0);
  g.quadraticCurveTo(w, w, 0, R * 0.95);
  g.quadraticCurveTo(-w, w, -R * 0.95, 0);
  g.quadraticCurveTo(-w, -w, 0, -R * 0.95);
  g.fill();
  spriteCache.set(key, c);
  return c;
}

/* ───────────────────────── text art (painted once) ───────────────────────── */

function spacedWidth(ctx, text, track) {
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    w += ctx.measureText(text[i]).width;
    if (i < text.length - 1) w += track;
  }
  return w;
}

/** Calls fn(ctx, glyph, x) for each glyph laid out centered on cx with tracking. */
function runGlyphs(ctx, text, cx, track, fn) {
  let x = cx - spacedWidth(ctx, text, track) / 2;
  for (let i = 0; i < text.length; i++) {
    fn(text[i], x);
    x += ctx.measureText(text[i]).width + track;
  }
}

function strokeFillText(ctx, text, cx, y, track, { stroke = null, lineWidth = 0, fill = null }) {
  runGlyphs(ctx, text, cx, track, (ch, x) => {
    if (stroke && lineWidth > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.strokeText(ch, x, y);
    }
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillText(ch, x, y);
    }
  });
}

function setTextState(ctx, font) {
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
}

/**
 * Soft glow without shadowBlur: paint the silhouette small, then upscale with smoothing.
 * @param {CanvasRenderingContext2D} dst - already scaled to CSS px
 */
function blurredSilhouette(dst, w, h, scale, paint, alpha) {
  const sc = makeCanvas(w * scale, h * scale);
  const g = sc.getContext('2d');
  g.scale(scale, scale);
  paint(g);
  dst.save();
  dst.globalAlpha = alpha;
  dst.imageSmoothingEnabled = true;
  dst.imageSmoothingQuality = 'high';
  dst.drawImage(sc, 0, 0, w, h);
  dst.restore();
}

/**
 * Chunky sticker word: dark outline + 3D extrude, glossy gradient face, rim light.
 * The tinted bloom + drop shadow live in a separate low-res canvas (upscaled when drawn), so the
 * word canvases stay tight — big offscreen blits are what cost the most on the first frame.
 * @returns {{ canvas: HTMLCanvasElement, face: HTMLCanvasElement, glow: HTMLCanvasElement, w: number, h: number, cy: number, gw: number, gh: number, gcy: number, textW: number }}
 */
function paintTierWord(text, size, rgb, res) {
  const font = `400 ${size}px ${COMBO_FONT}`;
  const track = size * 0.045;
  const measure = makeCanvas(1, 1).getContext('2d');
  setTextState(measure, font);
  const textW = spacedWidth(measure, text, track);
  const outline = size * 0.2;
  const depth = Math.max(4, size * 0.11);
  const pad = outline * 0.6 + size * 0.1;
  const w = textW + pad * 2;
  const h = size + depth + pad * 2;
  const cx = w / 2;
  const cy = pad + size * 0.5;

  const gpad = size * 0.55;
  const gw = w + gpad * 2;
  const gh = h + gpad * 2;
  const gScale = 1 / 8;
  const glow = makeCanvas(gw * gScale, gh * gScale);
  const gg = glow.getContext('2d');
  gg.scale(gScale, gScale);
  setTextState(gg, font);
  const sil = (color, lw, dy, alpha) => {
    gg.globalAlpha = alpha;
    strokeFillText(gg, text, gpad + cx, gpad + cy + dy, track, { stroke: color, lineWidth: lw, fill: color });
  };
  sil(rgba(rgb, 1), outline * 3.2, 0, 0.9);
  sil(rgba(mixRgb(rgb, WHITE, 0.35), 1), outline * 1.6, 0, 0.7);
  sil('rgba(0,0,0,1)', outline * 1.1, depth + size * 0.08, 0.7);

  const canvas = makeCanvas(w * res, h * res);
  const g = canvas.getContext('2d');
  g.scale(res, res);
  setTextState(g, font);
  // Three stamps suffice: glyph strokes are far thicker than a third of the extrude depth.
  for (const k of [1, 0.5, 0]) {
    strokeFillText(g, text, cx, cy + depth * k, track, { stroke: OUTLINE, lineWidth: outline, fill: OUTLINE });
  }
  strokeFillText(g, text, cx, cy + depth, track, { fill: rgba(mixRgb(rgb, BLACK, 0.62), 1) });
  strokeFillText(g, text, cx, cy + depth * 0.66, track, { fill: rgba(mixRgb(rgb, BLACK, 0.48), 1) });
  strokeFillText(g, text, cx, cy + depth * 0.33, track, { fill: rgba(mixRgb(rgb, BLACK, 0.32), 1) });

  const face = makeCanvas(w * res, h * res);
  const f = face.getContext('2d');
  f.scale(res, res);
  setTextState(f, font);
  const top = cy - size * 0.48;
  const bottom = cy + size * 0.42;
  const grad = f.createLinearGradient(0, top, 0, bottom);
  grad.addColorStop(0, rgba(mixRgb(rgb, WHITE, 0.78), 1));
  grad.addColorStop(0.42, rgba(mixRgb(rgb, WHITE, 0.22), 1));
  grad.addColorStop(0.58, rgba(rgb, 1));
  grad.addColorStop(1, rgba(mixRgb(rgb, BLACK, 0.18), 1));
  strokeFillText(f, text, cx, cy, track, { fill: grad });
  f.globalCompositeOperation = 'source-atop';
  const gloss = f.createLinearGradient(0, top, 0, cy);
  gloss.addColorStop(0, 'rgba(255,255,255,0.55)');
  gloss.addColorStop(1, 'rgba(255,255,255,0.06)');
  f.fillStyle = gloss;
  f.fillRect(0, top, w, cy - top - size * 0.04);
  f.globalCompositeOperation = 'source-over';
  g.drawImage(face, 0, 0, w, h);

  strokeFillText(g, text, cx, cy, track, {
    stroke: rgba(mixRgb(rgb, WHITE, 0.85), 0.5),
    lineWidth: Math.max(1, size * 0.026),
  });

  return { canvas, face, glow, w, h, cy, gw, gh, gcy: gpad + cy, textW };
}

/** Ribbon banner: dark skewed plate with lit tier-color edges and chevron tails. */
function paintBanner(text, size, rgb, res) {
  const font = `400 ${size}px ${COMBO_FONT}`;
  const track = size * 0.06;
  const measure = makeCanvas(1, 1).getContext('2d');
  setTextState(measure, font);
  const textW = spacedWidth(measure, text, track);
  const plateH = size * 1.42;
  const plateW = textW + size * 1.5;
  const skew = plateH * 0.28;
  const tail = size * 0.7;
  const pad = size * 0.8;
  const w = plateW + (skew + tail) * 2 + pad * 2;
  const h = plateH + pad * 2;
  const cx = w / 2;
  const cy = h / 2;

  const canvas = makeCanvas(w * res, h * res);
  const g = canvas.getContext('2d');
  g.scale(res, res);

  const x0 = cx - plateW / 2;
  const x1 = cx + plateW / 2;
  const y0 = cy - plateH / 2;
  const y1 = cy + plateH / 2;
  const platePath = (ctx) => {
    ctx.beginPath();
    ctx.moveTo(x0 + skew, y0);
    ctx.lineTo(x1 + skew, y0);
    ctx.lineTo(x1 - skew, y1);
    ctx.lineTo(x0 - skew, y1);
    ctx.closePath();
  };

  blurredSilhouette(g, w, h, 1 / 8, (ctx) => {
    ctx.fillStyle = rgba(rgb, 1);
    platePath(ctx);
    ctx.fill();
  }, 0.7);

  for (const dir of [-1, 1]) {
    const ex = dir < 0 ? x0 - skew * 0.5 : x1 + skew * 0.5;
    g.fillStyle = rgba(mixRgb(rgb, BLACK, 0.45), 1);
    g.beginPath();
    g.moveTo(ex, y0 + plateH * 0.16);
    g.lineTo(ex + dir * tail, y0 + plateH * 0.16);
    g.lineTo(ex + dir * tail * 0.62, cy + plateH * 0.08);
    g.lineTo(ex + dir * tail, y1 - plateH * 0.02 + plateH * 0.14);
    g.lineTo(ex, y1 + plateH * 0.14);
    g.closePath();
    g.fill();
    g.strokeStyle = OUTLINE;
    g.lineWidth = size * 0.1;
    g.stroke();
  }

  const plate = g.createLinearGradient(0, y0, 0, y1);
  plate.addColorStop(0, 'rgba(38, 22, 58, 0.96)');
  plate.addColorStop(1, 'rgba(12, 7, 22, 0.96)');
  g.fillStyle = plate;
  platePath(g);
  g.fill();
  g.strokeStyle = OUTLINE;
  g.lineWidth = size * 0.14;
  g.stroke();

  g.lineCap = 'round';
  const edge = rgba(mixRgb(rgb, WHITE, 0.25), 1);
  g.strokeStyle = edge;
  g.lineWidth = Math.max(1.5, size * 0.07);
  g.beginPath();
  g.moveTo(x0 + skew + size * 0.2, y0 + size * 0.14);
  g.lineTo(x1 + skew - size * 0.2, y0 + size * 0.14);
  g.moveTo(x0 - skew + size * 0.2, y1 - size * 0.14);
  g.lineTo(x1 - skew - size * 0.2, y1 - size * 0.14);
  g.stroke();

  setTextState(g, font);
  const ty = cy + size * 0.04;
  strokeFillText(g, text, cx, ty + size * 0.07, track, { stroke: OUTLINE, lineWidth: size * 0.24, fill: OUTLINE });
  const txt = g.createLinearGradient(0, ty - size * 0.45, 0, ty + size * 0.4);
  txt.addColorStop(0, '#ffffff');
  txt.addColorStop(0.55, '#ffffff');
  txt.addColorStop(1, rgba(mixRgb(rgb, WHITE, 0.55), 1));
  strokeFillText(g, text, cx, ty, track, { stroke: OUTLINE, lineWidth: size * 0.18, fill: txt });

  return { canvas, w, h, plateH };
}

/** "MONSTER 91X FIRE COMBO!" → { word: 'MONSTER', banner: '91× FIRE COMBO!' }. */
function splitPhrase(phrase) {
  const m = /^([A-Z]+)\s+(\d+)X\s+(.+)$/.exec(phrase);
  if (!m) return { word: phrase, banner: '' };
  return { word: m[1], banner: `${m[2]}× ${m[3]}` };
}

function devicePixelScale() {
  const dpr = typeof window !== 'undefined' ? Number(window.devicePixelRatio) || 1 : 1;
  return Math.max(1.25, Math.min(2.5, dpr));
}

/** Tier word art depends only on tier (not on the count), so it is shared across combos. */
const wordArtCache = new Map();

function buildArt(notif) {
  const power = clamp01(Number(notif.comboPower ?? 0.5));
  const rgb = parseHexColor(notif.color);
  const res = devicePixelScale();
  const { word, banner } = splitPhrase(String(notif.text || '').toUpperCase());
  const size = Math.round(52 + 48 * power);
  const wordKey = `${word}|${notif.color}|${size}|${res}`;
  let wordArt = wordArtCache.get(wordKey);
  if (!wordArt) {
    wordArt = paintTierWord(word, size, rgb, res);
    wordArtCache.set(wordKey, wordArt);
  }
  const bannerSize = Math.round(size * 0.36);
  const fit = Math.min(1, 700 / wordArt.textW);

  const rnd = mulberry32((Number(notif.id) || 1) * 2654435761);
  const sparks = [];
  const sparkCount = Math.round(14 + 34 * power);
  for (let i = 0; i < sparkCount; i++) {
    const a = (i / sparkCount) * TAU + rnd() * 0.4;
    sparks.push({
      a,
      v: size * (2.4 + rnd() * 3.2) * (0.75 + power * 0.6),
      life: 0.55 + rnd() * 0.5,
      delay: rnd() * 0.06,
      size: size * (0.12 + rnd() * 0.16),
      star: rnd() < 0.35,
      white: rnd() < 0.4,
    });
  }
  const motes = [];
  const moteCount = Math.round(6 + 18 * power);
  for (let i = 0; i < moteCount; i++) {
    motes.push({
      phase: rnd(),
      x: rnd() * 2 - 1,
      speed: 0.7 + rnd() * 0.7,
      size: size * (0.06 + rnd() * 0.08),
      sway: rnd() * TAU,
      band: rnd(),
    });
  }

  const rayCount = power >= 0.75 ? 20 : power >= 0.45 ? 16 : 12;
  return {
    power,
    rgb,
    hot: mixRgb(rgb, WHITE, 0.5),
    size,
    fit,
    word: wordArt,
    bannerText: banner,
    bannerSize,
    res,
    banner: null,
    sparks,
    motes,
    rays: raysSprite(rgb, rayCount),
    raysWhite: power >= 0.6 ? raysSprite(mixRgb(rgb, WHITE, 0.75), rayCount + 4) : null,
    glow: glowSprite(rgb),
    glowWhite: glowSprite(mixRgb(rgb, WHITE, 0.8)),
    glowGold: glowSprite({ r: 255, g: 206, b: 84 }),
    star: starSprite(mixRgb(rgb, WHITE, 0.35)),
    xpFont: `400 ${Math.round(size * 0.4)}px ${COMBO_FONT}`,
    xpSize: Math.round(size * 0.4),
  };
}

/* ───────────────────────── per-frame drawing ───────────────────────── */

let sheenCanvas = null;

/** Diagonal light band swept across the word face (masked to the glyphs). */
function drawSheen(ctx, word, u, alpha) {
  if (u <= 0 || u >= 1 || alpha <= 0) return;
  const fw = word.face.width;
  const fh = word.face.height;
  if (!sheenCanvas) sheenCanvas = makeCanvas(fw, fh);
  if (sheenCanvas.width < fw || sheenCanvas.height < fh) {
    sheenCanvas.width = Math.max(sheenCanvas.width, fw);
    sheenCanvas.height = Math.max(sheenCanvas.height, fh);
  }
  const s = sheenCanvas.getContext('2d');
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.globalCompositeOperation = 'source-over';
  s.clearRect(0, 0, fw, fh);
  s.drawImage(word.face, 0, 0);
  s.globalCompositeOperation = 'source-in';
  const band = fw * 0.16;
  const x = lerp(-band * 2, fw + band, u);
  const grad = s.createLinearGradient(x, 0, x + band + fh * 0.4, fh);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  s.fillStyle = grad;
  s.fillRect(0, 0, fw, fh);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= alpha;
  ctx.drawImage(sheenCanvas, 0, 0, fw, fh, -word.w / 2, -word.cy, word.w, word.h);
  ctx.restore();
}

function drawSprite(ctx, img, x, y, w, h) {
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ id?: number, text: string, color: string, comboKind?: 'fire'|'vortex', comboPower?: number, comboXp?: number, comboXpText?: string, life: number, maxLife: number }} notif
 * @param {number} screenX
 * @param {number} screenY
 * @param {number} mapZoom
 */
export function drawComboFloatNotification(ctx, notif, screenX, screenY, mapZoom) {
  if (typeof document === 'undefined') return;
  const life = Math.max(0, Number(notif.life) || 0);
  const maxLife = Math.max(1, Number(notif.maxLife) || 3);
  const reduced = prefersReducedMotion();

  const exitStart = maxLife - EXIT_SEC;
  const exitT = clamp01((life - exitStart) / EXIT_SEC);
  const opacity = clamp01(life / (reduced ? 0.2 : 0.06)) * (1 - exitT * exitT);
  if (opacity <= 0.01) return;

  if (!notif._comboArt) notif._comboArt = buildArt(notif);
  const art = notif._comboArt;
  const { power, size: S, rgb } = art;
  const zoom = Number.isFinite(mapZoom) && mapZoom > 0 ? mapZoom : 1;
  const viewW = Number(ctx.canvas?.clientWidth) || 0;
  const fit = viewW > 0 ? Math.min(art.fit, (viewW * 0.58) / art.word.textW) : art.fit;
  const kind = notif.comboKind === 'vortex' ? 'vortex' : 'fire';
  const since = life - IMPACT;
  const landed = reduced || since >= 0;

  // Word slam: drops in from huge, lands, then a damped wobble.
  let wordScale = 1;
  if (!reduced) {
    if (since < 0) {
      const u = life / IMPACT;
      wordScale = lerp(2.6 + power * 0.8, 1, u * u);
    } else {
      wordScale = 1 - (0.14 + power * 0.08) * Math.exp(-since * 9) * Math.cos(since * 30);
    }
    wordScale *= 1 + exitT * 0.08;
  }

  let shakeX = 0;
  let shakeY = 0;
  if (!reduced && since >= 0 && since < 0.6) {
    const amp = S * (0.03 + power * 0.09) * Math.exp(-since * 9);
    shakeX = Math.sin(since * 97 + 1.3) * amp;
    shakeY = Math.cos(since * 83) * amp * 0.7;
  }

  const holdT = clamp01((life - IMPACT) / Math.max(0.1, exitStart - IMPACT));
  const lift = S * 1.05 + S * 0.12 * holdT + S * 0.7 * exitT * exitT;

  ctx.save();
  ctx.translate(screenX, screenY);
  ctx.scale(fit / zoom, fit / zoom);
  ctx.translate(shakeX, -lift + shakeY);
  const baseAlpha = ctx.globalAlpha * opacity;
  ctx.globalAlpha = baseAlpha;
  ctx.imageSmoothingEnabled = true;

  /* background light: bloom, starburst, flare */
  ctx.globalCompositeOperation = 'lighter';
  const bloomPulse = landed ? 1 + Math.exp(-Math.max(0, since) * 5) * 0.8 : clamp01(life / IMPACT) * 0.6;
  ctx.globalAlpha = baseAlpha * (0.32 + 0.3 * power) * Math.min(1.6, bloomPulse);
  const bloomR = S * (2.2 + 2.2 * power);
  drawSprite(ctx, art.glow, 0, 0, bloomR * 2.4, bloomR * 1.3);

  if (landed) {
    const grow = reduced ? 1 : easeOutBack(clamp01(since / 0.4), 1.4);
    const rayR = S * (2.1 + 2.7 * power) * grow * (1 - exitT * 0.4);
    const spin = reduced ? 0 : life * (0.22 + power * 0.25);
    ctx.save();
    ctx.globalAlpha = baseAlpha * (0.24 + 0.46 * power);
    ctx.scale(1, 0.62);
    ctx.rotate(spin);
    drawSprite(ctx, art.rays, 0, 0, rayR * 2, rayR * 2);
    if (art.raysWhite) {
      ctx.rotate(-spin * 2.3);
      ctx.globalAlpha = baseAlpha * (0.1 + 0.25 * power) * (0.75 + 0.25 * Math.sin(life * 5));
      drawSprite(ctx, art.raysWhite, 0, 0, rayR * 1.5, rayR * 1.5);
    }
    ctx.restore();
  }

  if (!reduced && since >= 0 && since < 0.7) {
    const u = since / 0.7;
    const fade = (1 - u) ** 2;
    ctx.globalAlpha = baseAlpha * fade * (0.55 + 0.45 * power);
    drawSprite(ctx, art.glowWhite, 0, 0, S * (6 + 8 * power) * (0.6 + u * 0.6), S * (0.32 + 0.2 * power));
    ctx.globalAlpha = baseAlpha * fade * (0.5 + 0.5 * power);
    drawSprite(ctx, art.glowWhite, 0, 0, S * (2.4 + 2 * power) * (1 + u), S * (2.4 + 2 * power) * (1 + u) * 0.7);
  }

  /* shockwave rings */
  if (!reduced && since >= 0) {
    const ringCount = 1 + Math.round(power * 3);
    ctx.lineCap = 'round';
    for (let i = 0; i < ringCount; i++) {
      const t = (since - i * 0.08) / (0.55 + power * 0.25);
      if (t <= 0 || t >= 1) continue;
      const e = easeOutCubic(t);
      const rx = S * (0.8 + e * (2.4 + 2.6 * power + i * 0.5));
      ctx.globalAlpha = baseAlpha * (1 - t) * (0.9 - i * 0.12);
      ctx.strokeStyle = rgba(i % 2 ? art.hot : mixRgb(rgb, WHITE, 0.8), 1);
      ctx.lineWidth = Math.max(1, S * (0.095 - i * 0.015) * (1 - t));
      ctx.beginPath();
      ctx.ellipse(0, S * 0.15, rx, rx * 0.42, 0, 0, TAU);
      ctx.stroke();
    }
  }

  /* sparks: ballistic burst at impact */
  if (!reduced && since >= 0) {
    for (let i = 0; i < art.sparks.length; i++) {
      const sp = art.sparks[i];
      const t = (since - sp.delay) / sp.life;
      if (t <= 0 || t >= 1) continue;
      const tt = since - sp.delay;
      const k = 3.4;
      const travel = (sp.v * (1 - Math.exp(-k * tt))) / k;
      const x = Math.cos(sp.a) * travel;
      const y = Math.sin(sp.a) * travel * 0.62 + S * 1.4 * tt * tt;
      const sz = sp.size * (1 - t * 0.6) * (sp.star ? 2.2 : 1.4);
      ctx.globalAlpha = baseAlpha * (1 - t);
      drawSprite(ctx, sp.star ? art.star : sp.white ? art.glowWhite : art.glow, x, y, sz, sz);
    }
  }

  /* ambient motes: fire embers rise, vortex motes orbit */
  if (!reduced && since >= 0) {
    const appear = clamp01(since / 0.3);
    for (let i = 0; i < art.motes.length; i++) {
      const m = art.motes[i];
      let x;
      let y;
      let a;
      if (kind === 'vortex') {
        const ang = m.phase * TAU + life * m.speed * (1.6 + power);
        const rx = S * (1.5 + m.band * (1 + power));
        x = Math.cos(ang) * rx;
        y = Math.sin(ang) * rx * 0.36 + S * 0.1;
        a = (0.45 + 0.55 * Math.sin(ang)) * appear;
      } else {
        const cyc = (m.phase + life * m.speed * 0.55) % 1;
        x = m.x * S * (1.6 + power * 1.4) + Math.sin(m.sway + life * 2.4) * S * 0.18;
        y = S * 0.9 - cyc * S * (2.6 + power * 1.2);
        a = Math.sin(cyc * Math.PI) * appear;
      }
      if (a <= 0.02) continue;
      ctx.globalAlpha = baseAlpha * a;
      const twinkle = i % 3 === 0;
      const sz = m.size * (twinkle ? 4.2 : kind === 'vortex' ? 3.2 : 2.6);
      drawSprite(ctx, twinkle ? art.star : art.glow, x, y, sz, sz);
    }
  }

  ctx.globalCompositeOperation = 'source-over';

  /* combo icon above the word */
  const icon = getComboIcon(kind);
  const word = art.word;
  if (icon) {
    const iconT = reduced ? 1 : clamp01((since - 0.1) / 0.32);
    if (iconT > 0) {
      const pop = reduced ? 1 : easeOutBack(iconT, 2.4);
      const iconPx = S * (0.95 + 0.3 * power) * pop;
      const bob = reduced ? 0 : Math.sin(life * 3.2) * S * 0.04;
      const iy = -S * 0.68 - iconPx * 0.5 + bob;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = baseAlpha * clamp01(iconT * 2) * (0.35 + 0.3 * power);
      drawSprite(ctx, art.glow, 0, iy, iconPx * 2.1, iconPx * 2.1);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = baseAlpha * clamp01(iconT * 3);
      ctx.save();
      ctx.translate(0, iy);
      ctx.rotate(reduced ? 0 : Math.sin(life * 2.1) * 0.06 * (1 - iconT * 0.5));
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(icon, -iconPx / 2, -iconPx / 2, iconPx, iconPx);
      ctx.restore();
    }
  }

  /* tier word + impact echoes + sheen */
  ctx.save();
  ctx.scale(wordScale, wordScale);
  ctx.globalAlpha = baseAlpha * (reduced ? 1 : clamp01(life / 0.08));
  ctx.drawImage(word.glow, -word.gw / 2, -word.gcy, word.gw, word.gh);
  ctx.drawImage(word.canvas, -word.w / 2, -word.cy, word.w, word.h);
  if (!reduced && since >= 0) {
    ctx.globalCompositeOperation = 'lighter';
    const echoes = power >= 0.5 ? 3 : 2;
    for (let i = 0; i < echoes; i++) {
      const u = (since - i * 0.07) / 0.5;
      if (u <= 0 || u >= 1) continue;
      const sc = 1 + easeOutCubic(u) * (0.3 + 0.45 * power);
      ctx.globalAlpha = baseAlpha * (1 - u) * (0.32 + 0.2 * power);
      ctx.drawImage(word.face, -word.w * sc / 2, -word.cy * sc, word.w * sc, word.h * sc);
    }
    if (since < 0.22) {
      ctx.globalAlpha = baseAlpha * (1 - since / 0.22);
      ctx.drawImage(word.face, -word.w / 2, -word.cy, word.w, word.h);
    }
    if (power >= 0.95) {
      ctx.globalAlpha = baseAlpha * (0.1 + 0.1 * Math.sin(life * 7));
      ctx.drawImage(word.face, -word.w / 2, -word.cy, word.w, word.h);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = baseAlpha;
    const period = lerp(2.4, 1.1, power);
    const sweep = since - 0.25;
    if (sweep > 0) drawSheen(ctx, word, (sweep % period) / 0.55, 0.8);
  }
  ctx.restore();

  /* banner unfurls under the word (painted on a later frame than the word to split the cost) */
  if (art.bannerText && !art.banner && (reduced || life > 0.02)) {
    art.banner = paintBanner(art.bannerText, art.bannerSize, rgb, art.res);
  }
  const banner = art.banner;
  const bannerY = S * 0.78;
  if (banner) {
    const bt = reduced ? 1 : clamp01((since - 0.06) / 0.26);
    if (bt > 0) {
      const sx = reduced ? 1 : Math.max(0.02, easeOutBack(bt, 1.6));
      const sy = reduced ? 1 : lerp(0.5, 1, easeOutCubic(bt));
      ctx.save();
      ctx.translate(0, bannerY);
      ctx.scale(sx, sy);
      ctx.globalAlpha = baseAlpha * clamp01(bt * 2.5);
      ctx.drawImage(banner.canvas, -banner.w / 2, -banner.h / 2, banner.w, banner.h);
      if (!reduced && bt < 1) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = baseAlpha * (1 - bt) * 0.8;
        drawSprite(ctx, art.glowWhite, 0, 0, banner.w * 0.9, banner.plateH * 1.6);
      }
      ctx.restore();
    }
  }

  /* XP: pops in and counts up, then glints */
  const xpTotal = Math.max(0, Number(notif.comboXp) || 0);
  if (xpTotal > 0 || notif.comboXpText) {
    const xt = reduced ? 1 : clamp01((since - 0.28) / 0.3);
    if (xt > 0) {
      const countDur = 0.55 + 0.45 * power;
      const ct = reduced ? 1 : clamp01((since - 0.3) / countDur);
      const shown = xpTotal > 0 ? Math.round(xpTotal * easeOutCubic(ct)) : 0;
      const text = xpTotal > 0 ? `+${shown.toLocaleString()} XP` : String(notif.comboXpText);
      const xs = art.xpSize;
      const xy = bannerY + (banner ? banner.plateH * 0.5 : 0) + xs * 0.95;
      const done = !reduced && ct >= 1 ? since - 0.3 - countDur : -1;
      const pulse = done >= 0 && done < 0.35 ? 1 + Math.sin((done / 0.35) * Math.PI) * 0.12 : 1;
      const pop = (reduced ? 1 : easeOutBack(xt, 2.2)) * pulse;
      ctx.save();
      ctx.translate(0, xy);
      ctx.scale(pop, pop);
      if (done >= 0 && done < 0.5) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = baseAlpha * (1 - done / 0.5) * 0.7;
        drawSprite(ctx, art.glowGold, 0, 0, xs * 9, xs * 2.4);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = baseAlpha * clamp01(xt * 3);
      setTextState(ctx, art.xpFont);
      ctx.textAlign = 'center';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = xs * 0.26;
      ctx.strokeText(text, 0, xs * 0.08);
      ctx.fillStyle = '#ffd34d';
      ctx.fillText(text, 0, xs * 0.08);
      ctx.fillStyle = '#fff7d1';
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }

  ctx.restore();
}

let prewarmed = false;

/**
 * Paints each tier's text art and sprites once during idle time so the first real combo of a
 * tier doesn't pay for sprite creation and first-time glyph rasterization (~15–50ms cold).
 * @param {Array<{ text: string, color: string, power: number }>} entries
 */
export function prewarmComboFlourishes(entries) {
  if (prewarmed || typeof document === 'undefined' || !entries?.length) return;
  prewarmed = true;
  const queue = entries.slice();
  const idle = typeof window !== 'undefined' && window.requestIdleCallback
    ? (fn) => window.requestIdleCallback(fn, { timeout: 4000 })
    : (fn) => setTimeout(fn, 250);
  const step = () => {
    const e = queue.shift();
    if (!e) return;
    try {
      const art = buildArt({ id: 1, text: String(e.text || '').toUpperCase(), color: e.color, comboPower: e.power });
      if (art.bannerText) paintBanner(art.bannerText, art.bannerSize, art.rgb, art.res);
    } catch (_) {
      /* warm-up only */
    }
    if (queue.length) idle(step);
  };
  const fontReady = document.fonts?.load ? document.fonts.load(`400 64px ${COMBO_FONT}`) : Promise.resolve();
  fontReady.catch(() => {}).then(() => idle(step));
}

/**
 * Kept for the notification payload shape; the flourish derives its particles from the
 * notification id and tier power when it first draws.
 * @param {number} seed
 * @param {string} color
 */
export function createComboBurst(seed, color) {
  return { seed, color: color || '#00F0FF' };
}
