/**
 * Screen-edge vignette while temporary power-ups are active.
 *
 * One buff: that buff's color, breathing with the same pulse as before.
 * Two or more: an even conical blend (one slice per buff) that rotates clockwise.
 * The soft edge mask is built once per canvas size. Each frame only fills the
 * border band, then blits it. The opaque core stays put; the feather runs farther in.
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

/** Full turn of the color split. Frame-stepped like the pulse so both stay in sync. */
const ROTATION_FRAMES = 14 * 60;
const ROTATION_STEP = (Math.PI * 2) / ROTATION_FRAMES;

/**
 * Soft reach of the vignette, in CSS pixels.
 * The opaque core still ends at CORE_REACH. The feather that used to die at
 * PREV_TAIL_REACH now continues to TAIL_REACH (+25%), and that extra length
 * is the lightest part of the fade.
 */
const BAND_PX = 106;
const CORE_REACH = 46;
const PREV_TAIL_REACH = 80;
const TAIL_REACH = 100;
/** Pulls the existing rim down a little so the longer feather stays soft. */
const RIM_GAIN = 0.88;
const WHEEL_SAMPLES = 48;
/** How much of each center-to-center span stays a pure color before the blend. */
const PLATEAU = 0.34;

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
    };
  }
  return renderer._tempPowerGlow;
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
  return rgbs;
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

function layoutFor(w, h) {
  const maxBand = Math.max(8, Math.floor(Math.min(w, h) / 2) - 1);
  const band = Math.min(BAND_PX, maxBand);
  const scale = band / BAND_PX;
  return {
    band,
    core: CORE_REACH * scale,
    tail: TAIL_REACH * scale,
    prevTail: PREV_TAIL_REACH * scale,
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

function paintMaskStrip(ctx, w, h, band, core, tail, prevTail, originX, originY, iw, ih) {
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

function ensureBuffers(state, cssW, cssH) {
  const w = Math.max(1, Math.round(cssW));
  const h = Math.max(1, Math.round(cssH));
  const layout = layoutFor(w, h);
  const key = `${w}x${h}`;
  if (state.layoutKey === key && state.mask && state.glow) return state;

  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d', { alpha: true });
  const { band, core, tail, prevTail } = layout;
  paintMaskStrip(mctx, w, h, band, core, tail, prevTail, 0, 0, w, band);
  paintMaskStrip(mctx, w, h, band, core, tail, prevTail, 0, h - band, w, band);
  const midH = h - 2 * band;
  if (midH > 0) {
    paintMaskStrip(mctx, w, h, band, core, tail, prevTail, 0, band, band, midH);
    paintMaskStrip(mctx, w, h, band, core, tail, prevTail, w - band, band, band, midH);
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

// Same edge falloff and conic wheel (or solid color) as the 2D path, computed per pixel on
// the GPU. The 2D path's four masked band blits cost 1-1.5 ms of main thread per frame
// under load, more when the rotating wheel repaints the glow canvas every frame.
const GLOW_FRAG = `#version 300 es
precision highp float;
in vec2 vDevice;
uniform vec2 uScale;
uniform vec2 uCssSize;
uniform vec3 uReach;
uniform float uRimGain;
uniform float uAngle;
uniform float uUseSolid;
uniform vec3 uSolid;
uniform sampler2D uLut;
uniform float uLutN;
out vec4 outColor;
float smoothFalloff(float t) { float s = 1.0 - t; return s * s * (3.0 - 2.0 * s); }
float featherRemain(float u) { float s = 1.0 - u; return 0.55 * s + 0.45 * s * s * (3.0 - 2.0 * s); }
float edgeAlpha(float dist, float core, float tail, float prevTail) {
  if (dist >= tail) return 0.0;
  float coreA = dist < core ? smoothFalloff(dist / core) : 0.0;
  float prevA = dist < prevTail ? smoothFalloff(dist / prevTail) * 0.38 : 0.0;
  float inner = min(1.0, coreA * 0.94 + prevA) * uRimGain;
  if (dist <= core || !(tail > core)) return inner;
  float base = min(1.0, (prevTail > 0.0 ? smoothFalloff(core / prevTail) : 0.0) * 0.38) * uRimGain;
  return base * featherRemain((dist - core) / (tail - core));
}
void main() {
  vec2 css = vDevice / uScale;
  float dist = min(min(css.x, css.y), min(uCssSize.x - css.x, uCssSize.y - css.y));
  float a = edgeAlpha(dist, uReach.x, uReach.y, uReach.z);
  vec3 c = uSolid;
  if (uUseSolid < 0.5) {
    vec2 d = css - uCssSize * 0.5;
    float t = fract((atan(d.y, d.x) - uAngle) / 6.283185307179586);
    c = texture(uLut, vec2((t * (uLutN - 1.0) + 0.5) / uLutN, 0.5)).rgb;
  }
  outColor = vec4(c * a, a);
}`;

/**
 * GPU version of paintGlow + blitGlow. Returns false if the GL layer can't be used.
 */
function drawGlowGl(renderer, state, rgbs, pulse) {
  const layer = renderer._getGlSpriteLayer?.();
  if (!layer) return false;
  const info = layer.rectProgram('tempPowerUpBorderGlow', GLOW_FRAG);
  if (!info) return false;
  const gl = layer.gl;
  const ctx = renderer.ctx;
  const m = ctx.getTransform();
  const sx = m.a;
  const sy = m.d;
  const { w, h } = state;
  const { band, core, tail, prevTail } = layoutFor(w, h);
  const solid = rgbs.length === 1 ? rgbs[0] : null;

  if (!solid) {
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
  }

  // The four border bands, in device pixels (same split as fillBands).
  const rects = state.glRects || (state.glRects = []);
  rects.length = 0;
  const midH = h - band * 2;
  rects.push(0, 0, w * sx, band * sy, 0, (h - band) * sy, w * sx, band * sy);
  if (midH > 0) rects.push(0, band * sy, band * sx, midH * sy, (w - band) * sx, band * sy, band * sx, midH * sy);
  for (let i = 0; i < rects.length; i++) rects[i] = Math.round(rects[i]);

  layer.begin(ctx.canvas.width, ctx.canvas.height, m, 'source-over');
  layer.drawRects(info, rects, (g, p) => {
    g.uniform2f(p.uniform('uScale'), sx, sy);
    g.uniform2f(p.uniform('uCssSize'), w, h);
    g.uniform3f(p.uniform('uReach'), core, tail, prevTail);
    g.uniform1f(p.uniform('uRimGain'), RIM_GAIN);
    g.uniform1f(p.uniform('uAngle'), solid ? 0 : state.angle);
    g.uniform1f(p.uniform('uUseSolid'), solid ? 1 : 0);
    g.uniform3f(p.uniform('uSolid'), solid ? solid[0] / 255 : 0, solid ? solid[1] / 255 : 0, solid ? solid[2] / 255 : 0);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, solid ? null : state.lutTex);
    g.uniform1i(p.uniform('uLut'), 1);
    g.uniform1f(p.uniform('uLutN'), solid ? 1 : state.stops.length);
    g.activeTexture(g.TEXTURE0);
  });
  layer.end(ctx, { mode: 'screen', alpha: pulse, rects });
  return true;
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

  const state = ensureBuffers(getState(renderer), cssW, cssH);

  // Same breath as the previous vignette (~3s). A little hotter so neon hues
  // read on the dark rock border; the sine itself is unchanged.
  renderer.backgroundPulseTime += 0.003;
  const pulse = Math.sin(renderer.backgroundPulseTime * Math.PI * 2 * 1.875) * 0.18 + 0.48;

  if (rgbs.length === 1) {
    if (drawGlowGl(renderer, state, rgbs, pulse)) return;
    const key = rgbKey(rgbs[0]);
    if (state.solidKey !== key) {
      paintGlow(state, null, 0, rgbs[0]);
      state.solidKey = key;
    }
  } else {
    state.angle = (state.angle + ROTATION_STEP) % (Math.PI * 2);
    const key = rgbs.map(rgbKey).join('|');
    if (state.stopsKey !== key) {
      state.stops = buildStops(rgbs);
      state.stopsKey = key;
    }
    state.solidKey = '';
    if (drawGlowGl(renderer, state, rgbs, pulse)) return;
    paintGlow(state, state.stops, state.angle, null);
  }

  blitGlow(renderer.ctx, state, pulse);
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
