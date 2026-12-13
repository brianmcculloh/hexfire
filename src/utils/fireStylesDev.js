// Dev-only fire style picker: adds the 'flow' and 'embers' interior styles and wires the
// "Fire style" slider in Advanced Settings → Developer.
//
// To remove before shipping: delete this file, its import in main.js, and the
// #settingFireStyle row in index.html. Fires fall back to CONFIG.FIRE_VISUAL_STYLE.

import { CONFIG } from '../config.js';
import { FIRE_STYLE_EXTRAS } from './renderer.js';
import './fireRealistic.js';

const STYLES = ['tongues', 'flow', 'embers', 'realistic'];
const LABELS = { tongues: 'Tongues', flow: 'Flow', embers: 'Embers', realistic: 'Realistic' };
const STORAGE_KEY = 'hexfire.devFireStyle';

function bakeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Tileable vertically-stretched value noise: bright streaks that read as rising flame when scrolled. */
function bakeFlowMask(c) {
  const W = 64;
  const H = 128;
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  const rnd = bakeRng(7);
  const octaves = [[5, 3, 0.65], [10, 6, 0.35]];
  const lats = octaves.map(([gx, gy]) => {
    const lat = new Float32Array(gx * gy);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    return lat;
  });
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let n = 0;
      for (let o = 0; o < octaves.length; o++) {
        const [gx, gy, wgt] = octaves[o];
        const lat = lats[o];
        const u = (x / W) * gx;
        const v = (y / H) * gy;
        const i0 = Math.floor(u);
        const j0 = Math.floor(v);
        const fu = smooth(u - i0);
        const fv = smooth(v - j0);
        const i1 = (i0 + 1) % gx;
        const j1 = (j0 + 1) % gy;
        const top = lat[j0 * gx + i0] + (lat[j0 * gx + i1] - lat[j0 * gx + i0]) * fu;
        const bot = lat[j1 * gx + i0] + (lat[j1 * gx + i1] - lat[j1 * gx + i0]) * fu;
        n += wgt * (top + (bot - top) * fv);
      }
      let a = (n - 0.38) / 0.5;
      a = a < 0 ? 0 : a > 1 ? 1 : a;
      const p = (y * W + x) * 4;
      img.data[p] = 255;
      img.data[p + 1] = 255;
      img.data[p + 2] = 255;
      img.data[p + 3] = Math.round(smooth(a) * 255);
    }
  }
  g.putImageData(img, 0, 0);
}

/** Tileable Worley cracks: thin glowing veins between dark coal cells. */
function bakeEmberMask(c) {
  const S = 96;
  const N = 9;
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const rnd = bakeRng(13);
  const px = new Float32Array(N);
  const py = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    px[i] = rnd() * S;
    py[i] = rnd() * S;
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let d1 = Infinity;
      let d2 = Infinity;
      for (let i = 0; i < N; i++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const d = Math.hypot(x - px[i] - ox * S, y - py[i] - oy * S);
            if (d < d1) {
              d2 = d1;
              d1 = d;
            } else if (d < d2) {
              d2 = d;
            }
          }
        }
      }
      const p = (y * S + x) * 4;
      img.data[p] = 255;
      img.data[p + 1] = 255;
      img.data[p + 2] = 255;
      // Sharp crack plus a wider soft glow so veins don't read as lead lines at small scale.
      const edge = d2 - d1;
      img.data[p + 3] = Math.round(Math.min(1, Math.exp(-edge / 2.5) + 0.35 * Math.exp(-edge / 9)) * 255);
    }
  }
  g.putImageData(img, 0, 0);
}

/**
 * 'flow': two layers of streaky noise scrolling upward at different speeds and scales,
 * over a hot core sitting low in the hex (heat at the base).
 */
function fillFlow(r, x, y, radius, animationKey, color, opacity, hotCoreAlphaMult) {
  const { phase, t1, t2 } = r._fireOrganicClock(animationKey);
  const spr = r._fireStylePattern('flow', color, bakeFlowMask, true);
  r._fillFireHotCore(x, y + radius * 0.35, radius * 0.8, animationKey, color, opacity, hotCoreAlphaMult * 0.8);
  if (!spr.pattern) return;
  const ctx = r.ctx;
  const m = r._fireStyleMatrixScratch();
  const op = Math.max(0.35, Math.min(1, opacity));
  const mult = Number.isFinite(hotCoreAlphaMult) ? Math.max(0, hotCoreAlphaMult) : 1;
  const time = t1 / 10.8;
  const prevOp = ctx.globalCompositeOperation;
  const prevAlpha = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  for (let layer = 0; layer < 2; layer++) {
    const scale = (radius * 2.2 / spr.h) * (layer ? 0.7 : 1);
    const tileH = spr.h * scale;
    const scroll = (time * radius * (layer ? 1.5 : 0.95) + phase * 17) % tileH;
    m.a = layer ? -scale : scale;
    m.b = 0;
    m.c = 0;
    m.d = scale;
    m.e = x + phase * 23 * (layer + 1) + (layer ? Math.sin(t2 * 0.3) * radius * 0.15 : 0);
    m.f = y - scroll;
    spr.pattern.setTransform(m);
    ctx.globalAlpha = Math.min(1, (layer ? 0.3 : 0.42) * op * mult);
    ctx.fillStyle = spr.pattern;
    ctx.fill();
  }
  ctx.globalCompositeOperation = prevOp;
  ctx.globalAlpha = prevAlpha;
}

/**
 * 'embers': charred body with glowing veins that breathe slowly, plus a small low core.
 * Calmest option — no scrolling, only a slow per-hex pulse.
 */
function fillEmbers(r, x, y, radius, animationKey, color, opacity, hotCoreAlphaMult) {
  const { phase, t1, t2 } = r._fireOrganicClock(animationKey);
  const ctx = r.ctx;
  ctx.fillStyle = 'rgba(12, 4, 0, 0.38)';
  ctx.fill();
  const spr = r._fireStylePattern('embers', color, bakeEmberMask, true);
  if (spr.pattern) {
    const m = r._fireStyleMatrixScratch();
    const op = Math.max(0.35, Math.min(1, opacity));
    const mult = Number.isFinite(hotCoreAlphaMult) ? Math.max(0, hotCoreAlphaMult) : 1;
    const scale = (radius * 0.9) / spr.w;
    const pulse = 0.5 + 0.5 * Math.sin(t1 * 0.16 + phase);
    const flicker = 0.08 * Math.sin(t2 * 0.9 + phase * 2);
    m.a = scale;
    m.b = 0;
    m.c = 0;
    m.d = scale;
    m.e = x + phase * 31;
    m.f = y + phase * 19;
    spr.pattern.setTransform(m);
    const prevOp = ctx.globalCompositeOperation;
    const prevAlpha = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, (0.5 + 0.35 * pulse + flicker) * op * Math.max(0.6, mult));
    ctx.fillStyle = spr.pattern;
    ctx.fill();
    ctx.globalCompositeOperation = prevOp;
    ctx.globalAlpha = prevAlpha;
  }
  r._fillFireHotCore(x, y + radius * 0.2, radius * 0.7, animationKey, color, opacity, hotCoreAlphaMult * 0.7);
}

FIRE_STYLE_EXTRAS.flow = fillFlow;
FIRE_STYLE_EXTRAS.embers = fillEmbers;

function applyStyle(style, slider, label) {
  CONFIG.FIRE_VISUAL_STYLE = style;
  if (slider) slider.value = String(STYLES.indexOf(style));
  if (label) label.textContent = LABELS[style];
}

function wireFireStyleSetting() {
  let saved = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch (e) { /* storage unavailable */ }
  const slider = document.getElementById('settingFireStyle');
  const label = document.getElementById('settingFireStyleValue');
  const initial = STYLES.includes(saved) ? saved : STYLES.includes(CONFIG.FIRE_VISUAL_STYLE) ? CONFIG.FIRE_VISUAL_STYLE : STYLES[0];
  applyStyle(initial, slider, label);
  if (!slider) return;
  slider.addEventListener('input', () => {
    const style = STYLES[Number(slider.value)] || STYLES[0];
    applyStyle(style, null, label);
    try {
      localStorage.setItem(STORAGE_KEY, style);
    } catch (e) { /* storage unavailable */ }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wireFireStyleSetting, { once: true });
} else {
  wireFireStyleSetting();
}
