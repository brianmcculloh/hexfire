/**
 * Viewport frame while temporary power-ups are active.
 *
 * The old effect was one soft conic wash. This one is a bezel, in the same
 * family as the story reliquary and the realm hex frames:
 *
 *   - a slow aurora of every active buff color, breathing along the rim
 *   - a double hairline (outer glint, inner rail) like the reliquary strokes
 *   - a specular sheen sliding around the frame
 *   - two counter-running traces with white-hot heads
 *   - a third, quieter trace when three or more buffs are up
 *   - four inset hex jewels, one per corner, that flare as a trace arrives
 *   - a handful of motes drifting in off the rim and dying
 *
 * All of that is one border-band fragment shader. The 2D path is only used when
 * the GL layer can't compile it, and it stays a handful of cached sprites.
 *
 * Gameplay is untouched: same buffs, same colors, same moment it appears.
 */

import { getTempPowerUpTimeReference } from './tempPowerUpTime.js';

/** Stable slice order so the wheel doesn't reshuffle as pickups expire. */
const GLOW_ORDER = [
  'water_pressure',
  'xp_boost',
  'tower_speed',
  'tower_health',
  'water_tanks',
  'fire_resistance',
  'temp_power_up_spawn_boost',
  'increased_rares',
  'range_extender',
];

/** Neon identity colors for active temp power-up edge vignettes (#hex → RGB). */
const GLOW_RGB = {
  water_pressure: [0, 255, 226],
  xp_boost: [255, 214, 28],
  tower_speed: [255, 122, 0],
  tower_health: [131, 242, 27], // #83F21B — Tower Durability
  water_tanks: [26, 169, 255], // #1AA9FF
  fire_resistance: [255, 28, 214],
  temp_power_up_spawn_boost: [186, 40, 255],
  increased_rares: [242, 0, 246], // #F200F6 — Rare Items
  range_extender: [38, 222, 38], // #26DE26
};

const GLOW_ALIAS = {
  power_up_magnet: 'temp_power_up_spawn_boost',
};

const FALLBACK_RGB = [80, 170, 255];

/**
 * Soft reach of the veil, in CSS pixels.
 * The bright bezel lives inside the core. Past that, only a faint feather.
 * FRAME_SCALE is the width with one buff active. Each further unique type adds
 * 25% of that base (additive), so five types are twice as thick as one.
 */
const FRAME_SCALE = 1.5;
const BAND_PX = Math.round(140 * FRAME_SCALE);
const CORE_REACH = 38 * FRAME_SCALE;
const PREV_TAIL_REACH = 72 * FRAME_SCALE;
const TAIL_REACH = 124 * FRAME_SCALE;
/** Extra width, as a fraction of the one-type band, per unique type after the first. */
const BAND_PER_EXTRA_TYPE = 0.25;
const RIM_GAIN = 0.88;
const WHEEL_SAMPLES = 48;
/** How much of each center-to-center span stays a pure color before the blend. */
const PLATEAU = 0.34;
const MAX_COLORS = 9;

/** One turn of the color field. Slow on purpose — the traces carry the motion. */
const VEIL_PERIOD = 42;
const TRACE_A_PERIOD = 16;
const TRACE_B_PERIOD = 25;
const TRACE_C_PERIOD = 34;
const SHEEN_PERIOD = 21;

function getState(renderer) {
  if (!renderer._tempPowerGlow) {
    renderer._tempPowerGlow = {
      mask: null,
      glow: null,
      layoutKey: '',
      solidKey: '',
      stopsKey: '',
      stops: null,
      angle: 0,
      band: 0,
      w: 0,
      h: 0,
      t0: null,
      motion: 1,
      motionChecked: 0,
      path: '',
    };
  }
  return renderer._tempPowerGlow;
}

function glowSeconds(state) {
  if (state.t0 == null) state.t0 = performance.now();
  return (performance.now() - state.t0) * 0.001;
}

function motionOf(state) {
  const now = performance.now();
  if (now - state.motionChecked > 1000) {
    state.motionChecked = now;
    try {
      state.motion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    } catch {
      state.motion = 1;
    }
  }
  return state.motion;
}

function smoothFalloff(t) {
  const s = 1 - t;
  return s * s * (3 - 2 * s);
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-5) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h, s, l) {
  if (s < 1e-5) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function lerpHsl(a, b, t) {
  let dh = b[0] - a[0];
  if (dh > 0.5) dh -= 1;
  else if (dh < -0.5) dh += 1;
  let h = a[0] + dh * t;
  if (h < 0) h += 1;
  else if (h >= 1) h -= 1;
  return [
    h,
    Math.max(a[1], b[1]),
    a[2] + (b[2] - a[2]) * t,
  ];
}

/** Bright electric core of a hue. Lift is modest so deep blue stays deep. */
function withGleam(hsl, amount) {
  if (amount < 0.02) return hsl;
  const targetL = Math.min(0.74, hsl[2] + 0.2);
  return [
    hsl[0],
    Math.min(1, hsl[1] + (1 - hsl[1]) * amount * 0.3),
    hsl[2] + (targetL - hsl[2]) * amount,
  ];
}

function blendT(f) {
  if (f <= PLATEAU) return 0;
  if (f >= 1 - PLATEAU) return 1;
  const x = (f - PLATEAU) / (1 - 2 * PLATEAU);
  return x * x * (3 - 2 * x);
}

/**
 * Color at position u (0–1) around the wheel. Each buff owns an equal slice;
 * pure at the slice center, smooth HSL blend into the neighbors.
 * @param {Array<[number, number, number]>} hsls
 * @param {number} u
 */
export function sampleGlowWheel(hsls, u) {
  const n = hsls.length;
  if (n === 1) return hslToRgb(hsls[0][0], hsls[0][1], hsls[0][2]);
  let pos = u * n - 0.5;
  pos = ((pos % n) + n) % n;
  const i = Math.floor(pos) % n;
  const f = pos - Math.floor(pos);
  const mixed = lerpHsl(hsls[i], hsls[(i + 1) % n], blendT(f));
  const gleam = Math.exp(-f * f * 48);
  const shone = withGleam(mixed, gleam);
  return hslToRgb(shone[0], shone[1], shone[2]);
}

function rgbKey(rgb) {
  return `${rgb[0]},${rgb[1]},${rgb[2]}`;
}

/**
 * Unique active buff colors in canonical order.
 * @param {Array<{ powerUpId?: string, expiresAt?: number }>} tempPowerUps
 * @param {number} timeReference
 * @returns {Array<[number, number, number]>}
 */
export function collectActiveGlowRgbs(tempPowerUps, timeReference) {
  const active = new Set();
  for (let i = 0; i < tempPowerUps.length; i++) {
    const temp = tempPowerUps[i];
    if (!temp || !(temp.expiresAt > timeReference) || !temp.powerUpId) continue;
    active.add(GLOW_ALIAS[temp.powerUpId] || temp.powerUpId);
  }
  if (active.size === 0) return [];

  const rgbs = [];
  const seen = new Set();
  for (let i = 0; i < GLOW_ORDER.length; i++) {
    const id = GLOW_ORDER[i];
    if (!active.has(id)) continue;
    rgbs.push(GLOW_RGB[id]);
    seen.add(id);
  }
  for (const id of active) {
    if (seen.has(id)) continue;
    rgbs.push(GLOW_RGB[id] || FALLBACK_RGB);
  }
  return rgbs.length > MAX_COLORS ? rgbs.slice(0, MAX_COLORS) : rgbs;
}

function buildStops(rgbs) {
  const hsls = rgbs.map((rgb) => rgbToHsl(rgb[0], rgb[1], rgb[2]));
  const stops = new Array(WHEEL_SAMPLES + 1);
  for (let i = 0; i <= WHEEL_SAMPLES; i++) {
    const u = i / WHEEL_SAMPLES;
    const rgb = sampleGlowWheel(hsls, u >= 1 ? 0 : u);
    stops[i] = {
      offset: u,
      rgb,
      color: `rgba(${rgb[0]},${rgb[1]},${rgb[2]},1)`,
    };
  }
  return stops;
}

/** 1 type → 1. Each additional unique type adds 25% of the one-type width. */
function bandScaleForCount(count) {
  const n = Math.max(1, count | 0);
  return 1 + BAND_PER_EXTRA_TYPE * (n - 1);
}

function layoutFor(w, h, bandScale = 1) {
  const maxBand = Math.max(8, Math.floor(Math.min(w, h) / 2) - 1);
  const want = BAND_PX * bandScale;
  const band = Math.min(want, maxBand);
  const fit = want > 0 ? band / want : 1;
  return {
    band,
    fit,
    bandScale,
    core: CORE_REACH * bandScale * fit,
    tail: TAIL_REACH * bandScale * fit,
    prevTail: PREV_TAIL_REACH * bandScale * fit,
  };
}

/** Soft tip: linear enough to stay visible, smoothstep so it still eases out. */
function featherRemain(u) {
  const s = 1 - u;
  const smooth = s * s * (3 - 2 * s);
  return 0.55 * s + 0.45 * smooth;
}

function edgeAlpha(dist, core, tail, prevTail) {
  if (dist >= tail) return 0;
  const coreA = dist < core ? smoothFalloff(dist / core) : 0;
  const prevA = dist < prevTail ? smoothFalloff(dist / prevTail) * 0.38 : 0;
  const inner = Math.min(1, coreA * 0.94 + prevA) * RIM_GAIN;
  if (dist <= core || !(tail > core)) return inner;
  const base = Math.min(1, (prevTail > 0 ? smoothFalloff(core / prevTail) : 0) * 0.38) * RIM_GAIN;
  const u = (dist - core) / (tail - core);
  return base * featherRemain(u);
}

function paintMaskStrip(ctx, w, h, core, tail, prevTail, originX, originY, iw, ih) {
  const img = ctx.createImageData(iw, ih);
  const data = img.data;
  for (let y = 0; y < ih; y++) {
    const sy = originY + y + 0.5;
    const bottom = h - sy;
    for (let x = 0; x < iw; x++) {
      const sx = originX + x + 0.5;
      const dist = Math.min(sx, sy, w - sx, bottom);
      const a = edgeAlpha(dist, core, tail, prevTail);
      const i = (y * iw + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = (a * 255 + 0.5) | 0;
    }
  }
  ctx.putImageData(img, originX, originY);
}

function ensureBuffers(state, cssW, cssH, bandScale = 1) {
  const w = Math.max(1, Math.round(cssW));
  const h = Math.max(1, Math.round(cssH));
  const layout = layoutFor(w, h, bandScale);
  const key = `${w}x${h}@${bandScale}`;
  if (state.layoutKey === key && state.mask && state.glow) return state;

  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d', { alpha: true });
  const { band, core, tail, prevTail } = layout;
  paintMaskStrip(mctx, w, h, core, tail, prevTail, 0, 0, w, band);
  paintMaskStrip(mctx, w, h, core, tail, prevTail, 0, h - band, w, band);
  const midH = h - 2 * band;
  if (midH > 0) {
    paintMaskStrip(mctx, w, h, core, tail, prevTail, 0, band, band, midH);
    paintMaskStrip(mctx, w, h, core, tail, prevTail, w - band, band, band, midH);
  }

  const glow = document.createElement('canvas');
  glow.width = w;
  glow.height = h;

  state.mask = mask;
  state.glow = glow;
  state.layoutKey = key;
  state.solidKey = '';
  state.w = w;
  state.h = h;
  state.band = band;
  return state;
}

function fillBands(ctx, w, h, band) {
  ctx.fillRect(0, 0, w, band);
  ctx.fillRect(0, h - band, w, band);
  if (h > band * 2) {
    ctx.fillRect(0, band, band, h - band * 2);
    ctx.fillRect(w - band, band, band, h - band * 2);
  }
}

function maskBands(ctx, mask, w, h, band) {
  ctx.drawImage(mask, 0, 0, w, band, 0, 0, w, band);
  ctx.drawImage(mask, 0, h - band, w, band, 0, h - band, w, band);
  if (h > band * 2) {
    ctx.drawImage(mask, 0, band, band, h - band * 2, 0, band, band, h - band * 2);
    ctx.drawImage(mask, w - band, band, band, h - band * 2, w - band, band, band, h - band * 2);
  }
}

function paintGlow(state, stops, angle, solidRgb) {
  const { glow, mask, w, h, band } = state;
  const ctx = glow.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, band);
  ctx.clearRect(0, h - band, w, band);
  if (h > band * 2) {
    ctx.clearRect(0, band, band, h - band * 2);
    ctx.clearRect(w - band, band, band, h - band * 2);
  }

  if (solidRgb) {
    ctx.fillStyle = `rgb(${solidRgb[0]},${solidRgb[1]},${solidRgb[2]})`;
  } else if (typeof ctx.createConicGradient === 'function') {
    const gradient = ctx.createConicGradient(angle, w / 2, h / 2);
    for (let i = 0; i < stops.length; i++) {
      gradient.addColorStop(stops[i].offset, stops[i].color);
    }
    ctx.fillStyle = gradient;
  } else {
    const fallback = stops?.[0]?.color || '#6BA6FF';
    ctx.fillStyle = fallback;
  }

  fillBands(ctx, w, h, band);
  // One full-canvas destination-in. Strip-by-strip would punch out the earlier
  // edges, because destination-in clears every pixel the new draw doesn't cover.
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
}

function blitGlow(mainCtx, state, alpha) {
  const { glow, w, h, band } = state;
  mainCtx.save();
  mainCtx.globalCompositeOperation = 'screen';
  mainCtx.globalAlpha = alpha;
  mainCtx.imageSmoothingEnabled = true;
  maskBands(mainCtx, glow, w, h, band);
  mainCtx.restore();
}

const GLOW_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vDevice;
uniform vec2 uScale;
uniform vec2 uCssSize;
uniform vec3 uReach;
uniform float uRimGain;
uniform float uTime;
uniform float uMotion;
uniform float uFit;
uniform float uBandScale;
uniform float uCount;
uniform vec3 uColors[9];
uniform sampler2D uLut;
uniform float uLutN;
out vec4 outColor;

float smoothFalloff(float t) {
  float s = 1.0 - t;
  return s * s * (3.0 - 2.0 * s);
}
float featherRemain(float u) {
  float s = 1.0 - u;
  float smoothv = s * s * (3.0 - 2.0 * s);
  return 0.55 * s + 0.45 * smoothv;
}
float edgeAlpha(float dist, float core, float tail, float prevTail) {
  if (dist >= tail) return 0.0;
  float coreA = dist < core ? smoothFalloff(dist / max(core, 0.0001)) : 0.0;
  float prevA = dist < prevTail ? smoothFalloff(dist / max(prevTail, 0.0001)) * 0.38 : 0.0;
  float inner = min(1.0, coreA * 0.94 + prevA) * uRimGain;
  if (dist <= core || !(tail > core)) return inner;
  float base = min(1.0, (prevTail > 0.0 ? smoothFalloff(core / prevTail) : 0.0) * 0.38) * uRimGain;
  return base * featherRemain((dist - core) / (tail - core));
}
vec3 buffAt(int i) {
  int n = int(uCount + 0.5);
  if (n < 1) n = 1;
  if (n > 9) n = 9;
  int k = i;
  if (k < 0) k = 0;
  k -= n * (k / n);
  if (k == 1) return uColors[1];
  if (k == 2) return uColors[2];
  if (k == 3) return uColors[3];
  if (k == 4) return uColors[4];
  if (k == 5) return uColors[5];
  if (k == 6) return uColors[6];
  if (k == 7) return uColors[7];
  if (k == 8) return uColors[8];
  return uColors[0];
}
vec3 lutAt(float t) {
  float u = fract(t);
  return texture(uLut, vec2((u * (uLutN - 1.0) + 0.5) / uLutN, 0.5)).rgb;
}
float perimeterT(vec2 p, vec2 size) {
  float w = size.x;
  float h = size.y;
  float dL = p.x;
  float dR = w - p.x;
  float dT = p.y;
  float dB = h - p.y;
  float u;
  if (dT <= dL && dT <= dR && dT <= dB) u = p.x;
  else if (dR <= dL && dR <= dB) u = w + p.y;
  else if (dB <= dL) u = w + h + (w - p.x);
  else u = w + h + w + (h - p.y);
  return u / max(2.0 * (w + h), 1.0);
}
vec2 perimPoint(float u, vec2 size) {
  float w = size.x;
  float h = size.y;
  float d = fract(u) * (w + h) * 2.0;
  if (d < w) return vec2(d, 0.0);
  d -= w;
  if (d < h) return vec2(w, d);
  d -= h;
  if (d < w) return vec2(w - d, h);
  return vec2(0.0, h - (d - w));
}
float sdHex(vec2 p, float r) {
  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}
void addLight(inout vec3 premul, inout float cover, vec3 col, float a) {
  a = clamp(a, 0.0, 1.0);
  premul += col * a;
  cover += a;
}
void addTrace(inout vec3 premul, inout float cover, float u, float perim, float head, float dist, float center, float width, float tailPx, float corePx, float gain, vec3 local) {
  float behind = fract(head - u) * perim;
  float ahead = fract(u - head) * perim;
  float tail = exp(-behind / tailPx) * smoothstep(tailPx * 2.7, tailPx * 0.22, behind);
  float core = exp(-(behind * behind) / (corePx * corePx));
  float nose = exp(-(ahead * ahead) / (corePx * corePx * 0.45));
  float spark = max(core, nose * 0.65);
  float band = exp(-((dist - center) * (dist - center)) / (width * width));
  vec3 rgb = mix(local, vec3(1.0), clamp(spark * 0.92, 0.0, 1.0));
  float a = band * gain * clamp(tail * 0.78 + spark, 0.0, 1.0);
  addLight(premul, cover, rgb, a);
}
void main() {
  vec2 css = vDevice / uScale;
  vec2 size = uCssSize;
  float dist = min(min(css.x, css.y), min(size.x - css.x, size.y - css.y));
  float s = max(uFit, 0.35) * ${FRAME_SCALE.toFixed(2)} * uBandScale;
  if (dist > uReach.y + 2.0) {
    outColor = vec4(0.0);
    return;
  }
  float perim = max(2.0 * (size.x + size.y), 1.0);
  float u = perimeterT(css, size);
  float travel = uTime * uMotion;
  float breath = uMotion > 0.5
    ? mix(0.5 + 0.5 * sin(uTime * 1.4959965), 0.5 + 0.5 * sin(uTime * 3.7 + 1.7), 0.15)
    : 0.62;
  float veilShift = travel / ${VEIL_PERIOD.toFixed(1)};
  vec3 veilCol = lutAt(u + veilShift);
  vec3 premul = vec3(0.0);
  float cover = 0.0;

  float swell = 0.9 + 0.1 * sin(u * 6.2831853 * 2.0 + travel * 0.28);
  float veilA = edgeAlpha(dist, uReach.x, uReach.y, uReach.z) * (0.30 + 0.16 * breath) * swell;
  addLight(premul, cover, veilCol, veilA);

  vec2 fromMid = css - size * 0.5;
  float ang = atan(fromMid.y, fromMid.x);
  float aurora = pow(0.5 + 0.5 * sin(ang * 3.0 - travel * 0.04), 3.0);
  aurora *= 0.62 + 0.38 * pow(0.5 + 0.5 * sin(ang * 7.0 + travel * 0.025), 2.0);
  float auroraMask = smoothstep(8.0 * s, 28.0 * s, dist) * smoothstep(uReach.y, uReach.y * 0.45, dist);
  addLight(premul, cover, mix(veilCol, vec3(1.0), 0.3), aurora * auroraMask * 0.055 * (0.75 + 0.25 * breath));

  float rim = exp(-((dist - 6.0 * s) * (dist - 6.0 * s)) / ((7.2 * s) * (7.2 * s)));
  addLight(premul, cover, mix(veilCol, vec3(1.0), 0.18), rim * (0.20 + 0.08 * breath));

  float rail = exp(-((dist - 13.5 * s) * (dist - 13.5 * s)) / ((1.35 * s) * (1.35 * s)));
  float march = 0.62 + 0.38 * smoothstep(0.38, 0.7, fract((u * perim - travel * 26.0) / (24.0 * s)));
  addLight(premul, cover, mix(veilCol, vec3(1.0), 0.22), rail * march * 0.2);

  float sheenHead = fract(travel / ${SHEEN_PERIOD.toFixed(1)} + 0.18);
  float sheenBehind = fract(sheenHead - u) * perim;
  float sheen = exp(-sheenBehind / (440.0 * s)) * smoothstep(820.0 * s, 80.0 * s, sheenBehind);
  float sheenBand = exp(-((dist - 5.5 * s) * (dist - 5.5 * s)) / ((13.0 * s) * (13.0 * s)));
  addLight(premul, cover, mix(vec3(1.0), veilCol, 0.38), sheen * sheenBand * 0.26);

  float headA = fract(travel / ${TRACE_A_PERIOD.toFixed(1)});
  float headB = fract(-travel / ${TRACE_B_PERIOD.toFixed(1)} + 0.37);
  float pulse = 0.92 + 0.08 * breath;
  addTrace(premul, cover, u, perim, headA, dist, 5.2 * s, 7.4 * s, 280.0 * s, 18.0 * s, 0.7 * pulse, veilCol);
  addTrace(premul, cover, u, perim, headB, dist, 15.0 * s, 5.6 * s, 190.0 * s, 13.0 * s, 0.42 * pulse, mix(veilCol, vec3(1.0), 0.16));
  if (uCount > 2.5) {
    float headC = fract(travel / ${TRACE_C_PERIOD.toFixed(1)} + 0.62);
    addTrace(premul, cover, u, perim, headC, dist, 24.0 * s, 7.0 * s, 150.0 * s, 12.0 * s, 0.22 * pulse, veilCol);
  }

  float hair = smoothstep(3.0 * s, 0.55 * s, dist);
  addLight(premul, cover, mix(veilCol, vec3(1.0), 0.8), hair * (0.22 + 0.48 * sheen));

  vec2 mid = size * 0.5;
  vec2 corner = vec2(0.0);
  float cornerU = 0.0;
  float ci = 0.0;
  if (css.x < mid.x) {
    if (css.y < mid.y) {
      corner = vec2(0.0);
      cornerU = 0.0;
      ci = 0.0;
    } else {
      corner = vec2(0.0, size.y);
      cornerU = (size.x * 2.0 + size.y) / perim;
      ci = 3.0;
    }
  } else if (css.y < mid.y) {
    corner = vec2(size.x, 0.0);
    cornerU = size.x / perim;
    ci = 1.0;
  } else {
    corner = vec2(size.x, size.y);
    cornerU = (size.x + size.y) / perim;
    ci = 2.0;
  }
  vec2 inset = vec2(css.x < mid.x ? 1.0 : -1.0, css.y < mid.y ? 1.0 : -1.0);
  vec2 nodePos = corner + inset * 22.0 * s;
  float cd = length(css - nodePos);
  if (cd < 48.0 * s) {
    float nodeBreath = 0.58 + 0.42 * sin(uTime * 1.4959965 + ci * 1.5707963);
    if (uMotion < 0.5) nodeBreath = 0.78;
    vec3 gem = buffAt(int(ci + 0.5));
    float halo = exp(-(cd * cd) / ((26.0 * s) * (26.0 * s)));
    float dA = abs(fract(headA - cornerU + 0.5) - 0.5) * perim;
    float dB = abs(fract(headB - cornerU + 0.5) - 0.5) * perim;
    float catchL = max(exp(-(dA * dA) / ((96.0 * s) * (96.0 * s))), exp(-(dB * dB) / ((96.0 * s) * (96.0 * s))) * 0.8);
    addLight(premul, cover, gem, halo * (0.16 + 0.2 * catchL) * nodeBreath);
    vec2 lp = css - nodePos;
    float sd = sdHex(lp, 8.6 * s);
    float outline = (1.0 - smoothstep(0.2 * s, 1.55 * s, abs(sd)));
    float gemCore = 1.0 - smoothstep(0.0, 3.4 * s, sdHex(lp, 3.2 * s));
    addLight(premul, cover, mix(gem, vec3(1.0), 0.45 + 0.55 * catchL), outline * (0.34 + 0.5 * catchL) * nodeBreath);
    addLight(premul, cover, mix(gem, vec3(1.0), 0.7), gemCore * (0.28 + 0.4 * catchL) * nodeBreath);
  }

  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float mu = fract(fi * 0.618034 + 0.17 + travel * dir * (0.012 + fi * 0.003));
    float phase = fract(uTime * (0.07 + fi * 0.011) + fi * 0.41);
    float inward = phase * 58.0 * s;
    vec2 pos = perimPoint(mu, size);
    vec2 toMid = size * 0.5 - pos;
    vec2 dirV = toMid * inversesqrt(max(dot(toMid, toMid), 0.01));
    vec2 tang = vec2(-dirV.y, dirV.x);
    vec2 mp = pos + dirV * inward + tang * sin(uTime * 1.5 + fi * 2.2) * 6.5 * s;
    vec2 delta = css - mp;
    float d2 = dot(delta, delta);
    float coreR = (2.6 + fi * 0.28) * s;
    float spark = exp(-d2 / (coreR * coreR));
    float glow = exp(-d2 / ((coreR * 3.6) * (coreR * 3.6)));
    float life = pow(1.0 - phase, 0.6) * smoothstep(0.0, 0.1, phase);
    vec3 mc = mix(buffAt(i), vec3(1.0), 0.62 * spark);
    addLight(premul, cover, mc, (spark + glow * 0.45) * life * 0.55);
  }

  if (cover > 1.0) {
    premul /= cover;
    cover = 1.0;
  }
  premul = min(premul, vec3(cover));
  outColor = vec4(premul, cover);
}
`;

function fillColorBuf(state, rgbs) {
  const buf = state.colorBuf || (state.colorBuf = new Float32Array(MAX_COLORS * 3));
  const n = rgbs.length;
  for (let i = 0; i < MAX_COLORS; i++) {
    const c = rgbs[i < n ? i : n - 1];
    buf[i * 3] = c[0] / 255;
    buf[i * 3 + 1] = c[1] / 255;
    buf[i * 3 + 2] = c[2] / 255;
  }
  return buf;
}

/**
 * GPU frame. Returns false if the GL layer can't be used.
 */
function drawGlowGl(renderer, state, rgbs, time, motion, bandScale) {
  const layer = renderer._getGlSpriteLayer?.();
  if (!layer) return false;
  const info = layer.rectProgram('tempPowerUpBorderGlowBand', GLOW_FRAG);
  if (!info) return false;
  const gl = layer.gl;
  const ctx = renderer.ctx;
  const m = ctx.getTransform();
  const sx = m.a;
  const sy = m.d;
  if (!(sx > 0.01) || !(sy > 0.01)) return false;
  const { w, h } = state;
  const layout = layoutFor(w, h, bandScale);
  const { band, fit, core, tail, prevTail } = layout;

  if (!state.lutTex || state.lutGl !== gl) {
    state.lutTex = gl.createTexture();
    state.lutGl = gl;
    state.lutKey = '';
  }
  if (state.lutKey !== state.stopsKey) {
    const stops = state.stops;
    const data = new Uint8Array(stops.length * 4);
    for (let i = 0; i < stops.length; i++) {
      data[i * 4] = stops[i].rgb[0];
      data[i * 4 + 1] = stops[i].rgb[1];
      data[i * 4 + 2] = stops[i].rgb[2];
      data[i * 4 + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, state.lutTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, stops.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    state.lutKey = state.stopsKey;
  }

  const rects = state.glRects || (state.glRects = []);
  rects.length = 0;
  const midH = h - band * 2;
  rects.push(0, 0, w * sx, band * sy, 0, (h - band) * sy, w * sx, band * sy);
  if (midH > 0) rects.push(0, band * sy, band * sx, midH * sy, (w - band) * sx, band * sy, band * sx, midH * sy);
  for (let i = 0; i < rects.length; i++) rects[i] = Math.round(rects[i]);

  const colors = fillColorBuf(state, rgbs);
  layer.begin(ctx.canvas.width, ctx.canvas.height, m, 'source-over');
  layer.drawRects(info, rects, (g, p) => {
    g.uniform2f(p.uniform('uScale'), sx, sy);
    g.uniform2f(p.uniform('uCssSize'), w, h);
    g.uniform3f(p.uniform('uReach'), core, tail, prevTail);
    g.uniform1f(p.uniform('uRimGain'), RIM_GAIN);
    g.uniform1f(p.uniform('uTime'), time);
    g.uniform1f(p.uniform('uMotion'), motion);
    g.uniform1f(p.uniform('uFit'), fit);
    g.uniform1f(p.uniform('uBandScale'), bandScale);
    g.uniform1f(p.uniform('uCount'), rgbs.length);
    g.uniform3fv(p.uniform('uColors[0]'), colors);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, state.lutTex);
    g.uniform1i(p.uniform('uLut'), 1);
    g.uniform1f(p.uniform('uLutN'), state.stops.length);
    g.activeTexture(g.TEXTURE0);
  });
  layer.end(ctx, { mode: 'screen', alpha: 1, rects });
  return true;
}

const ribbonSprites = new Map();

function ribbonSprite(rgb) {
  const key = rgbKey(rgb);
  let canvas = ribbonSprites.get(key);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const g = canvas.getContext('2d');
  const grd = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  grd.addColorStop(0, 'rgba(255,255,255,0.95)');
  grd.addColorStop(0.18, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.88)`);
  grd.addColorStop(0.46, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.26)`);
  grd.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 96, 96);
  ribbonSprites.set(key, canvas);
  return canvas;
}

function wrap01(u) {
  return ((u % 1) + 1) % 1;
}

function perimPointCss(u, w, h) {
  const per = 2 * (w + h);
  let d = wrap01(u) * per;
  if (d < w) return [d, 2];
  d -= w;
  if (d < h) return [w - 2, d];
  d -= h;
  if (d < w) return [w - d, h - 2];
  d -= w;
  return [2, h - d];
}

function nudgeInward(x, y, w, h, px) {
  const dx = w * 0.5 - x;
  const dy = h * 0.5 - y;
  const len = Math.hypot(dx, dy) || 1;
  return [x + (dx / len) * px, y + (dy / len) * px];
}

function drawSpriteAt(ctx, sprite, x, y, size, alpha) {
  if (alpha < 0.015 || size < 0.5) return;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  ctx.drawImage(sprite, x - size * 0.5, y - size * 0.5, size, size);
}

/** Cached-sprite cousin of the shader, used only when the GL frame can't compile. */
function drawFrame2d(ctx, state, rgbs, time, motion, bandScale) {
  const { w, h } = state;
  const travel = time * motion;
  const breath = motion > 0.5 ? 0.5 + 0.5 * Math.sin(time * 1.4959965) : 0.62;
  const veilMul = 0.3 + 0.16 * breath;
  if (rgbs.length === 1) {
    const key = rgbKey(rgbs[0]);
    if (state.solidKey !== key) {
      paintGlow(state, null, 0, rgbs[0]);
      state.solidKey = key;
    }
  } else {
    state.solidKey = '';
    paintGlow(state, state.stops, (travel / VEIL_PERIOD) * Math.PI * 2, null);
  }
  blitGlow(ctx, state, veilMul);

  const hsls = rgbs.map((rgb) => rgbToHsl(rgb[0], rgb[1], rgb[2]));
  const shift = travel / VEIL_PERIOD;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.imageSmoothingEnabled = true;

  const frame = FRAME_SCALE * bandScale;
  const heads = [
    [wrap01(travel / TRACE_A_PERIOD), 6 * frame, 280 * frame, 0.55],
    [wrap01(-travel / TRACE_B_PERIOD + 0.37), 16 * frame, 190 * frame, 0.36],
  ];
  if (rgbs.length > 2) heads.push([wrap01(travel / TRACE_C_PERIOD + 0.62), 24 * frame, 150 * frame, 0.22]);
  const per = 2 * (w + h);
  for (let t = 0; t < heads.length; t++) {
    const [head, inward, tailPx, alpha] = heads[t];
    const rgb = sampleGlowWheel(hsls, wrap01(head + shift));
    const sprite = ribbonSprite(rgb);
    const steps = 7;
    for (let i = 0; i < steps; i++) {
      const dist = (i / (steps - 1)) * tailPx;
      let [x, y] = perimPointCss(head - dist / per, w, h);
      [x, y] = nudgeInward(x, y, w, h, inward);
      const fall = Math.exp(-dist / (tailPx * 0.46));
      const size = (i === 0 ? 30 : 22) * frame * (1 - (i / steps) * 0.4);
      drawSpriteAt(ctx, sprite, x, y, size, alpha * fall * (0.92 + 0.08 * breath));
    }
  }

  const jewel = 22 * frame;
  const corners = [
    [jewel, jewel],
    [w - jewel, jewel],
    [w - jewel, h - jewel],
    [jewel, h - jewel],
  ];
  for (let i = 0; i < 4; i++) {
    const rgb = rgbs[i % rgbs.length];
    const sprite = ribbonSprite(rgb);
    const nodeBreath = motion > 0.5 ? 0.58 + 0.42 * Math.sin(time * 1.4959965 + i * 1.5707963) : 0.78;
    drawSpriteAt(ctx, sprite, corners[i][0], corners[i][1], 54 * frame, 0.32 * nodeBreath);
    drawSpriteAt(ctx, ribbonSprite([255, 255, 255]), corners[i][0], corners[i][1], 14 * frame, 0.28 * nodeBreath);
  }

  for (let i = 0; i < 5; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const mu = wrap01(i * 0.618034 + 0.17 + travel * dir * (0.012 + i * 0.003));
    const phase = wrap01(time * (0.07 + i * 0.011) + i * 0.41);
    const life = (1 - phase) ** 0.6 * (phase < 0.1 ? phase / 0.1 : 1);
    let [x, y] = perimPointCss(mu, w, h);
    [x, y] = nudgeInward(x, y, w, h, phase * 58 * frame);
    const rgb = rgbs[i % rgbs.length];
    drawSpriteAt(ctx, ribbonSprite(rgb), x, y, (16 + i) * frame, 0.5 * life);
  }

  ctx.restore();
}

/**
 * Viewport-edge glow for active temporary power-ups.
 * @param {object} renderer
 */
export function drawTempPowerUpBorderGlow(renderer) {
  const tempPowerUps = renderer.gameState?.player?.tempPowerUps || [];
  const timeReference = getTempPowerUpTimeReference(
    renderer.gameState,
    typeof window !== 'undefined' ? window.gameLoop : null,
  );
  const rgbs = collectActiveGlowRgbs(tempPowerUps, timeReference);

  if (rgbs.length === 0) {
    renderer.backgroundPulseTime = 0;
    return;
  }

  const cssW = renderer.canvasCssWidth ?? (renderer.canvas.width / (renderer.dpr || 1));
  const cssH = renderer.canvasCssHeight ?? (renderer.canvas.height / (renderer.dpr || 1));
  if (!(cssW > 1) || !(cssH > 1)) return;

  const state = getState(renderer);
  state.w = Math.max(1, Math.round(cssW));
  state.h = Math.max(1, Math.round(cssH));
  const bandScale = bandScaleForCount(rgbs.length);
  const key = rgbs.map(rgbKey).join('|');
  if (state.stopsKey !== key) {
    state.stops = buildStops(rgbs);
    state.stopsKey = key;
    state.lutKey = '';
    state.solidKey = '';
  }

  const time = glowSeconds(state);
  const motion = motionOf(state);
  renderer.backgroundPulseTime = time;

  if (drawGlowGl(renderer, state, rgbs, time, motion, bandScale)) {
    state.path = 'gl';
    return;
  }
  state.path = '2d';
  ensureBuffers(state, cssW, cssH, bandScale);
  drawFrame2d(renderer.ctx, state, rgbs, time, motion, bandScale);
}

/**
 * Build the edge mask ahead of the first pickup so activation doesn't hitch.
 * @param {object} renderer
 */
export function prepareTempPowerUpBorderGlow(renderer) {
  const cssW = renderer.canvasCssWidth ?? 0;
  const cssH = renderer.canvasCssHeight ?? 0;
  if (!(cssW > 1) || !(cssH > 1)) return;
  ensureBuffers(getState(renderer), cssW, cssH);
}
