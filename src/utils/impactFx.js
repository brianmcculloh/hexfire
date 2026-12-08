// Impact FX — shared "game feel" layer for big map moments.
//
// Ground pass (under towers): wet / scorched / frosted hex aftermath that lingers after an event.
// Air pass (above combat FX): shockwaves, god rays, rainbow mist, landing splashes, steam / smoke
// puffs, sprite shards, and wind-up charges.
// Screen pass (after world zoom): soft light bloom at the event + cinematic vignette.
// Camera: trauma-based world kick applied inside the renderer's world transform, so HUD art
// drawn outside that transform stays still.
//
// Everything is hex-anchored (q, r + pixel offsets) so it follows camera pans. All pools are
// capped and every pass early-outs when empty, so idle cost is a handful of length checks.

import { CONFIG } from '../config.js';
import { axialToPixel } from './hexMath.js';

const TAU = Math.PI * 2;

const HEX_COS = new Float64Array(6);
const HEX_SIN = new Float64Array(6);
for (let i = 0; i < 6; i++) {
  const a = (Math.PI / 180) * (60 * i - 30);
  HEX_COS[i] = Math.cos(a);
  HEX_SIN[i] = Math.sin(a);
}

const MAX_DECALS = 240;
const MAX_RINGS = 48;
const MAX_RAYS = 12;
const MAX_SPLASHES = 160;
const MAX_PUFFS = 180;
const MAX_SHARDS = 24;
const MAX_FLASHES = 8;
const MAX_MOTES = 220;

/** World kick peak, in CSS px at trauma 1. */
const KICK_MAX_PX = 10;
/** World kick peak roll, in radians at trauma 1. */
const KICK_MAX_ROT = 0.0065;
/** Trauma drained per second. */
const KICK_DECAY = 1.55;

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function parseHexColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return [255, 235, 120];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t);
}

/** 0 → 1 → 0 with a fast attack and a long tail. */
function envelope(t, attack = 0.12) {
  if (t <= 0 || t >= 1) return 0;
  if (t < attack) return t / attack;
  return Math.pow(1 - (t - attack) / (1 - attack), 1.35);
}

function pushCapped(list, item, max) {
  if (list.length >= max) list.shift();
  list.push(item);
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hexPath(ctx, x, y, radius) {
  ctx.moveTo(x + radius * HEX_COS[0], y + radius * HEX_SIN[0]);
  for (let i = 1; i < 6; i++) ctx.lineTo(x + radius * HEX_COS[i], y + radius * HEX_SIN[i]);
  ctx.closePath();
}

function prefersReducedMotion() {
  try {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export class ImpactFx {
  /**
   * @param {import('./renderer.js').Renderer} renderer
   */
  constructor(renderer) {
    this.renderer = renderer;
    this.decals = [];
    this.rings = [];
    this.rays = [];
    this.rainbows = [];
    this.splashes = [];
    this.puffs = [];
    this.shards = [];
    this.charges = [];
    this.flashes = [];
    this.motes = [];
    this.washes = [];
    this.trauma = 0;
    this.danger = 0;
    this._kickTime = 0;
    this._cam = { x: 0, y: 0, rot: 0 };
    this._camActive = false;
    this._sprites = {};
    this._reducedMotion = prefersReducedMotion();
    try {
      window.matchMedia?.('(prefers-reduced-motion: reduce)')
        .addEventListener?.('change', (e) => { this._reducedMotion = !!e.matches; });
    } catch { /* older engines */ }
  }

  get enabled() {
    return CONFIG.IMPACT_FX?.enabled !== false;
  }

  /** Lighter variant when either "Simple fire" or "Simple water" is on. */
  get lite() {
    const r = this.renderer;
    return !!(r?.isSimplifiedFireVisualsEnabled?.() || r?.isSimplifiedWaterVisualsEnabled?.());
  }

  clear() {
    this.decals.length = 0;
    this.rings.length = 0;
    this.rays.length = 0;
    this.rainbows.length = 0;
    this.splashes.length = 0;
    this.puffs.length = 0;
    this.shards.length = 0;
    this.charges.length = 0;
    this.flashes.length = 0;
    this.motes.length = 0;
    this.washes.length = 0;
    this.trauma = 0;
    this.danger = 0;
    this._camActive = false;
  }

  // ---------------------------------------------------------------------------
  // Baked sprites
  // ---------------------------------------------------------------------------

  /** White radial glow, 128px. Tinted at draw time with 'lighter' + a colored copy. */
  _glowSprite(key, r, g, b) {
    const cacheKey = `glow:${key}`;
    let c = this._sprites[cacheKey];
    if (c) return c;
    const s = 128;
    c = makeCanvas(s, s);
    const x = c.getContext('2d');
    const grad = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, `rgba(255,255,255,1)`);
    grad.addColorStop(0.18, `rgba(${Math.min(255, r + 80)},${Math.min(255, g + 80)},${Math.min(255, b + 80)},0.85)`);
    grad.addColorStop(0.45, `rgba(${r},${g},${b},0.38)`);
    grad.addColorStop(0.75, `rgba(${r},${g},${b},0.1)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = grad;
    x.fillRect(0, 0, s, s);
    this._sprites[cacheKey] = c;
    return c;
  }

  /** Bloom for screen flashes: near-gaussian falloff, no hard core, so it reads as light. */
  _bloomSprite(r, g, b) {
    const cacheKey = `bloom:${r},${g},${b}`;
    let c = this._sprites[cacheKey];
    if (c) return c;
    const s = 128;
    c = makeCanvas(s, s);
    const x = c.getContext('2d');
    const grad = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    const lr = Math.min(255, r + 60);
    const lg = Math.min(255, g + 60);
    const lb = Math.min(255, b + 60);
    grad.addColorStop(0, `rgba(${lr},${lg},${lb},0.9)`);
    grad.addColorStop(0.12, `rgba(${lr},${lg},${lb},0.72)`);
    grad.addColorStop(0.28, `rgba(${r},${g},${b},0.42)`);
    grad.addColorStop(0.48, `rgba(${r},${g},${b},0.17)`);
    grad.addColorStop(0.72, `rgba(${r},${g},${b},0.05)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = grad;
    x.fillRect(0, 0, s, s);
    this._sprites[cacheKey] = c;
    return c;
  }

  /** Soft puff for steam / smoke (no hot core). */
  _puffSprite(key, r, g, b) {
    const cacheKey = `puff:${key}`;
    let c = this._sprites[cacheKey];
    if (c) return c;
    const s = 96;
    c = makeCanvas(s, s);
    const x = c.getContext('2d');
    // Two offset blobs so the puff isn't a perfect disc.
    const blob = (cx, cy, rad, a) => {
      const grad = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grad.addColorStop(0, `rgba(${r},${g},${b},${a})`);
      grad.addColorStop(0.55, `rgba(${r},${g},${b},${a * 0.45})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      x.fillStyle = grad;
      x.beginPath();
      x.arc(cx, cy, rad, 0, TAU);
      x.fill();
    };
    blob(s * 0.5, s * 0.52, s * 0.42, 0.8);
    blob(s * 0.38, s * 0.42, s * 0.26, 0.55);
    blob(s * 0.64, s * 0.4, s * 0.22, 0.5);
    this._sprites[cacheKey] = c;
    return c;
  }

  /** Tapered light shaft: bright at the origin (left), fading to the tip (right). */
  _raySprite(r, g, b) {
    const cacheKey = `ray:${r},${g},${b}`;
    let c = this._sprites[cacheKey];
    if (c) return c;
    const w = 256;
    const h = 48;
    c = makeCanvas(w, h);
    const x = c.getContext('2d');
    x.beginPath();
    x.moveTo(0, h / 2 - 2);
    x.lineTo(w, 0);
    x.lineTo(w, h);
    x.lineTo(0, h / 2 + 2);
    x.closePath();
    const along = x.createLinearGradient(0, 0, w, 0);
    along.addColorStop(0, 'rgba(255,255,255,1)');
    along.addColorStop(0.18, `rgba(${r},${g},${b},0.7)`);
    along.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = along;
    x.fill();
    // Feather the long edges.
    x.globalCompositeOperation = 'destination-in';
    const across = x.createLinearGradient(0, 0, 0, h);
    across.addColorStop(0, 'rgba(0,0,0,0)');
    across.addColorStop(0.5, 'rgba(0,0,0,1)');
    across.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = across;
    x.fillRect(0, 0, w, h);
    this._sprites[cacheKey] = c;
    return c;
  }

  /** Upper-half rainbow arc with feathered feet. Center of the arc is (w/2, h). */
  _rainbowSprite() {
    let c = this._sprites.rainbow;
    if (c) return c;
    const w = 256;
    const h = 136;
    c = makeCanvas(w, h);
    const x = c.getContext('2d');
    const cx = w / 2;
    const cy = h;
    const outer = 124;
    const inner = 92;
    const grad = x.createRadialGradient(cx, cy, inner, cx, cy, outer);
    grad.addColorStop(0, 'rgba(150, 80, 255, 0)');
    grad.addColorStop(0.1, 'rgba(150, 80, 255, 0.55)');
    grad.addColorStop(0.26, 'rgba(70, 120, 255, 0.7)');
    grad.addColorStop(0.42, 'rgba(60, 220, 255, 0.7)');
    grad.addColorStop(0.56, 'rgba(90, 255, 120, 0.7)');
    grad.addColorStop(0.7, 'rgba(255, 240, 90, 0.75)');
    grad.addColorStop(0.84, 'rgba(255, 150, 60, 0.7)');
    grad.addColorStop(0.94, 'rgba(255, 70, 90, 0.55)');
    grad.addColorStop(1, 'rgba(255, 70, 90, 0)');
    x.fillStyle = grad;
    x.beginPath();
    x.arc(cx, cy, outer, Math.PI, TAU);
    x.arc(cx, cy, inner, TAU, Math.PI, true);
    x.closePath();
    x.fill();
    x.globalCompositeOperation = 'destination-in';
    const feet = x.createLinearGradient(0, 0, 0, h);
    feet.addColorStop(0, 'rgba(0,0,0,1)');
    feet.addColorStop(0.55, 'rgba(0,0,0,0.85)');
    feet.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = feet;
    x.fillRect(0, 0, w, h);
    this._sprites.rainbow = c;
    return c;
  }

  /** Full-frame cinematic vignette (transparent center, dark edges). Stretched to the viewport. */
  _vignetteSprite() {
    let c = this._sprites.vignette;
    if (c) return c;
    const s = 256;
    c = makeCanvas(s, s);
    const x = c.getContext('2d');
    const grad = x.createRadialGradient(s / 2, s / 2, s * 0.22, s / 2, s / 2, s * 0.72);
    grad.addColorStop(0, 'rgba(2, 6, 14, 0)');
    grad.addColorStop(0.55, 'rgba(2, 6, 14, 0.35)');
    grad.addColorStop(1, 'rgba(2, 6, 14, 0.9)');
    x.fillStyle = grad;
    x.fillRect(0, 0, s, s);
    this._sprites.vignette = c;
    return c;
  }

  // ---------------------------------------------------------------------------
  // Primitive spawners
  // ---------------------------------------------------------------------------

  /**
   * Camera kick. Trauma stacks and decays; visible shake is trauma² so small hits stay small.
   * @param {number} amount 0–1
   */
  kick(amount) {
    if (!this.enabled) return;
    if (CONFIG.SCREEN_SHAKE_ENABLED === false || this._reducedMotion) return;
    const scale = Number(CONFIG.IMPACT_FX?.shakeScale ?? 1);
    if (!(scale > 0)) return;
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount) * scale);
  }

  /**
   * @param {number} q
   * @param {number} r
   * @param {{ kind: 'wet'|'scorch'|'frost'|'glow', life?: number, delay?: number, strength?: number, rgb?: number[] }} opts
   */
  decal(q, r, opts) {
    if (!this.enabled) return;
    const key = `${q},${r}`;
    // One decal per hex per kind: refresh instead of stacking.
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      if (d.key === key && d.kind === opts.kind) {
        d.age = Math.min(d.age, 0.25 * d.life);
        d.strength = Math.max(d.strength, opts.strength ?? 1);
        return;
      }
    }
    pushCapped(this.decals, {
      key,
      q,
      r,
      kind: opts.kind,
      life: opts.life ?? 2,
      age: -(opts.delay ?? 0),
      strength: opts.strength ?? 1,
      rgb: opts.rgb || null,
      seed: Math.random() * 1000,
    }, MAX_DECALS);
  }

  /**
   * Expanding shock ring with a dark leading band (reads as refraction) and a hot core.
   * @param {number} q
   * @param {number} r
   * @param {{ rgb?: number[], maxR?: number, dur?: number, width?: number, delay?: number, hex?: boolean, implode?: boolean, alpha?: number, ox?: number, oy?: number }} [opts]
   */
  ring(q, r, opts = {}) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    pushCapped(this.rings, {
      q,
      r,
      ox: opts.ox ?? 0,
      oy: opts.oy ?? 0,
      rgb: opts.rgb || [140, 230, 255],
      maxR: opts.maxR ?? hexR * 2.5,
      dur: opts.dur ?? 0.6,
      width: opts.width ?? 5,
      age: -(opts.delay ?? 0),
      hex: !!opts.hex,
      implode: !!opts.implode,
      alpha: opts.alpha ?? 1,
    }, MAX_RINGS);
  }

  /**
   * Radial god rays.
   * @param {number} q
   * @param {number} r
   * @param {{ rgb?: number[], count?: number, len?: number, dur?: number, width?: number, spin?: number, delay?: number, alpha?: number, oy?: number }} [opts]
   */
  addRays(q, r, opts = {}) {
    if (!this.enabled) return;
    const count = Math.max(3, Math.round(opts.count ?? 10));
    const shafts = [];
    for (let i = 0; i < count; i++) {
      shafts.push({
        a: (i / count) * TAU + (Math.random() - 0.5) * (TAU / count) * 0.7,
        len: 0.6 + Math.random() * 0.55,
        w: 0.6 + Math.random() * 0.8,
        ph: Math.random() * TAU,
        sp: 4 + Math.random() * 6,
      });
    }
    pushCapped(this.rays, {
      q,
      r,
      oy: opts.oy ?? 0,
      rgb: opts.rgb || [255, 240, 190],
      len: opts.len ?? CONFIG.HEX_RADIUS * 3,
      width: opts.width ?? CONFIG.HEX_RADIUS * 0.55,
      dur: opts.dur ?? 1,
      spin: opts.spin ?? 0.35,
      age: -(opts.delay ?? 0),
      alpha: opts.alpha ?? 0.75,
      rot: Math.random() * TAU,
      shafts,
    }, MAX_RAYS);
  }

  /**
   * Landing splashes scattered in a ring band around a hex (droplets coming back down).
   * @param {number} q
   * @param {number} r
   * @param {{ count?: number, minR?: number, maxR?: number, t0?: number, t1?: number, size?: number, rgb?: number[] }} [opts]
   */
  splashRing(q, r, opts = {}) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    let count = Math.round(opts.count ?? 16);
    if (this.lite) count = Math.ceil(count * 0.4);
    const minR = opts.minR ?? hexR * 0.6;
    const maxR = opts.maxR ?? hexR * 2;
    const t0 = opts.t0 ?? 0.2;
    const t1 = opts.t1 ?? 1;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const d = minR + Math.random() * (maxR - minR);
      pushCapped(this.splashes, {
        q,
        r,
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        age: -(t0 + Math.random() * (t1 - t0)),
        dur: 0.42 + Math.random() * 0.25,
        size: (opts.size ?? hexR * 0.22) * (0.6 + Math.random() * 0.8),
        rgb: opts.rgb || [200, 245, 255],
      }, MAX_SPLASHES);
    }
  }

  /**
   * Billowing puffs (steam, smoke, dust).
   * @param {number} q
   * @param {number} r
   * @param {{ kind?: 'steam'|'smoke'|'dust', count?: number, spread?: number, rise?: number, size?: number, life?: number, delay?: number, alpha?: number }} [opts]
   */
  addPuffs(q, r, opts = {}) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    let count = Math.round(opts.count ?? 4);
    if (this.lite) count = Math.ceil(count * 0.5);
    const spread = opts.spread ?? hexR * 0.5;
    const rise = opts.rise ?? hexR * 0.9;
    const size = opts.size ?? hexR * 0.7;
    const life = opts.life ?? 1.2;
    const kind = opts.kind || 'steam';
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const d = Math.sqrt(Math.random()) * spread;
      const outward = kind === 'dust' ? hexR * (0.8 + Math.random() * 0.9) : hexR * 0.15;
      pushCapped(this.puffs, {
        q,
        r,
        kind,
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        vx: Math.cos(a) * outward + (Math.random() - 0.5) * hexR * 0.25,
        vy: kind === 'dust' ? Math.sin(a) * outward * 0.6 : -rise * (0.7 + Math.random() * 0.6),
        size: size * (0.65 + Math.random() * 0.6),
        grow: size * (0.6 + Math.random() * 0.7),
        rot: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 1.2,
        age: -(opts.delay ?? 0) - Math.random() * 0.08,
        life: life * (0.75 + Math.random() * 0.5),
        alpha: opts.alpha ?? 1,
      }, MAX_PUFFS);
    }
  }

  /**
   * Break a sprite into flying shards (the sprite should stop drawing at the same moment).
   * @param {HTMLImageElement|HTMLCanvasElement} img
   * @param {number} q
   * @param {number} r
   * @param {number} w drawn width
   * @param {number} h drawn height
   * @param {{ pieces?: number, power?: number, up?: number, glow?: number[], life?: number, oy?: number }} [opts]
   */
  shatter(img, q, r, w, h, opts = {}) {
    if (!this.enabled || !img) return;
    const pieces = Math.max(4, Math.round((opts.pieces ?? 9) * (this.lite ? 0.6 : 1)));
    const power = opts.power ?? CONFIG.HEX_RADIUS * 4.2;
    const up = opts.up ?? CONFIG.HEX_RADIUS * 3;
    const hw = w / 2;
    const hh = h / 2;
    // Perimeter points around the sprite rect, then fan triangles from a jittered center.
    const perim = [];
    for (let i = 0; i < pieces; i++) {
      const a = (i / pieces) * TAU + (Math.random() - 0.5) * (TAU / pieces) * 0.5;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const k = Math.min(hw / Math.max(1e-6, Math.abs(c)), hh / Math.max(1e-6, Math.abs(s)));
      perim.push({ x: c * k, y: s * k, a });
    }
    const cx = (Math.random() - 0.5) * w * 0.12;
    const cy = (Math.random() - 0.5) * h * 0.12;
    for (let i = 0; i < pieces; i++) {
      const p0 = perim[i];
      const p1 = perim[(i + 1) % pieces];
      const gx = (cx + p0.x + p1.x) / 3;
      const gy = (cy + p0.y + p1.y) / 3;
      const dir = Math.atan2(gy, gx);
      const sp = power * (0.55 + Math.random() * 0.6);
      pushCapped(this.shards, {
        img,
        q,
        r,
        oy: opts.oy ?? 0,
        w,
        h,
        pts: [cx - gx, cy - gy, p0.x - gx, p0.y - gy, p1.x - gx, p1.y - gy],
        gx,
        gy,
        x: 0,
        y: 0,
        vx: Math.cos(dir) * sp,
        vy: Math.sin(dir) * sp * 0.6 - up * (0.6 + Math.random() * 0.6),
        rot: 0,
        spin: (Math.random() - 0.5) * 9,
        age: 0,
        life: (opts.life ?? 0.95) * (0.8 + Math.random() * 0.4),
        glow: opts.glow || [150, 240, 255],
      }, MAX_SHARDS);
    }
  }

  /**
   * Wind-up before a burst: converging motes, building glow, and a tremor on the sprite.
   * @param {number} q
   * @param {number} r
   * @param {number} durationSec
   * @param {{ rgb?: number[] }} [opts]
   */
  charge(q, r, durationSec, opts = {}) {
    if (!this.enabled) return;
    this.charges.push({
      q,
      r,
      age: 0,
      dur: Math.max(0.1, durationSec),
      rgb: opts.rgb || [120, 230, 255],
      emitAcc: 0,
    });
  }

  /**
   * Converging / rising motes (small additive dots with a short streak).
   * Charges emit these; loot pops use them as a rising sparkle column.
   */
  _mote(q, r, m) {
    pushCapped(this.motes, { q, r, ...m }, MAX_MOTES);
  }

  /**
   * Full-frame warm light from the hero's side when a power fires.
   */
  blessingWash() {
    if (!this.enabled) return;
    pushCapped(this.washes, { kind: 'bless', age: 0, dur: this._reducedMotion ? 0.35 : 1.15 }, 4);
  }

  /**
   * Full-frame red omen when the grove seal breaks.
   */
  omenWash() {
    if (!this.enabled) return;
    pushCapped(this.washes, { kind: 'omen', age: 0, dur: this._reducedMotion ? 0.4 : 1.05 }, 4);
    if (!this._reducedMotion) this.kick(0.72);
  }

  flash(q, r, opts = {}) {
    if (!this.enabled) return;
    pushCapped(this.flashes, {
      q,
      r,
      rgb: opts.rgb || [180, 240, 255],
      radius: opts.radius ?? CONFIG.HEX_RADIUS * 6,
      dur: opts.dur ?? 0.5,
      alpha: opts.alpha ?? 0.6,
      vignette: opts.vignette ?? 0,
      age: 0,
    }, MAX_FLASHES);
  }

  /** Sprite tremor for a charging hex (used by the sprite's own draw). */
  getTremor(q, r) {
    for (let i = 0; i < this.charges.length; i++) {
      const c = this.charges[i];
      if (c.q !== q || c.r !== r) continue;
      const t = clamp01(c.age / c.dur);
      const amp = (0.6 + t * t * 3.2);
      const k = c.age * 60;
      return {
        x: Math.sin(k * 1.7) * amp + Math.sin(k * 0.63) * amp * 0.4,
        y: Math.cos(k * 1.3) * amp * 0.6,
        scale: 1 + t * t * 0.08 + Math.sin(c.age * 38) * 0.012 * t,
        glow: t,
      };
    }
    return null;
  }

  /** World camera offset for this frame, or null when still. */
  getCameraOffset() {
    return this._camActive ? this._cam : null;
  }

  // ---------------------------------------------------------------------------
  // Composite events
  // ---------------------------------------------------------------------------

  /** Water floods a dungeon entrance: the hero moment. */
  dungeonBurst(q, r, sprite) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    const lite = this.lite;
    this.charges = this.charges.filter((c) => c.q !== q || c.r !== r);
    this.kick(0.62);
    this.flash(q, r, { rgb: [110, 210, 255], radius: hexR * 10, dur: 0.85, alpha: 0.32, vignette: 0.55 });
    this.flash(q, r, { rgb: [200, 245, 255], radius: hexR * 3.2, dur: 0.22, alpha: 0.35 });
    this.ring(q, r, { rgb: [200, 245, 255], maxR: hexR * 4.4, dur: 0.6, width: 4 });
    this.ring(q, r, { rgb: [80, 190, 255], maxR: hexR * 6.4, dur: 1, width: 2.6, delay: 0.08, alpha: 0.8 });
    this.ring(q, r, { rgb: [120, 255, 220], maxR: hexR * 2.6, dur: 0.75, width: 2.4, delay: 0.18, hex: true, alpha: 0.8 });
    this.addRays(q, r, {
      rgb: [190, 245, 255],
      count: lite ? 8 : 14,
      len: hexR * 5.2,
      width: hexR * 0.9,
      dur: 1.6,
      spin: 0.22,
      alpha: 0.55,
      oy: -hexR * 0.35,
    });
    this.rainbows.push({ q, r, age: -0.3, dur: 2.8 });
    this.splashRing(q, r, { count: 26, minR: hexR * 0.9, maxR: hexR * 3.1, t0: 0.55, t1: 1.6, size: hexR * 0.3 });
    this.addPuffs(q, r, { kind: 'steam', count: 7, spread: hexR * 0.6, rise: hexR * 1.6, size: hexR * 1.05, life: 1.8, delay: 0.15, alpha: 0.85 });
    this.addPuffs(q, r, { kind: 'dust', count: 6, spread: hexR * 0.3, size: hexR * 0.75, life: 0.9, alpha: 0.7 });
    this.decal(q, r, { kind: 'wet', life: 7, strength: 1.4 });
    const { neighbors } = this._ring1(q, r);
    for (let i = 0; i < neighbors.length; i++) {
      const n = neighbors[i];
      this.decal(n.q, n.r, { kind: 'wet', life: 6, delay: 0.5 + i * 0.06, strength: 1 });
    }
    if (sprite?.img) {
      this.shatter(sprite.img, q, r, sprite.w, sprite.h, {
        pieces: 10,
        power: hexR * 4.6,
        up: hexR * 3.2,
        glow: [150, 240, 255],
        life: 1.05,
      });
    }
  }

  /**
   * Extinguish calls until the next update() are one mass clear (wave end): the douse
   * rolls outward from the map center instead of popping everywhere at once.
   */
  beginMassDouse() {
    this._massDouse = true;
  }

  /** Fire put out on a hex. Frequent, so this stays light. */
  extinguish(q, r, tier = 1) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    const t = Math.max(1, Math.min(7, tier | 0));
    if (this._massDouse) {
      const p = axialToPixel(q, r);
      const delay = Math.hypot(p.x, p.y) / (hexR * 16);
      this.decal(q, r, { kind: 'wet', life: 2.4, delay, strength: 0.9 });
      this.addPuffs(q, r, { kind: 'steam', count: 1, spread: hexR * 0.3, rise: hexR * 0.9, size: hexR * 0.7, life: 1.1, delay, alpha: 0.6 });
      this.ring(q, r, { rgb: [170, 235, 255], maxR: hexR * 1.1, dur: 0.4, width: 2, alpha: 0.45, hex: true, delay });
      return;
    }
    this.decal(q, r, { kind: 'wet', life: 1.6 + t * 0.25, strength: 0.7 + t * 0.06 });
    this.addPuffs(q, r, {
      kind: 'steam',
      count: t >= 4 ? 3 : 2,
      spread: hexR * 0.45,
      rise: hexR * 0.85,
      size: hexR * (0.55 + t * 0.04),
      life: 0.9 + t * 0.08,
      alpha: 0.55 + t * 0.04,
    });
    if (t >= 3) {
      this.ring(q, r, { rgb: [170, 235, 255], maxR: hexR * (1.2 + t * 0.12), dur: 0.38, width: 2.4, alpha: 0.55, hex: true });
    }
    if (t >= 5 && this.trauma < 0.2) this.kick(0.08 + (t - 5) * 0.04);
  }

  /** Tower / grove / item destroyed by fire. */
  fireBurst(q, r, itemType = 'tower') {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    const big = itemType === 'town';
    const player = itemType === 'tower' || big;
    const s = big ? 1.8 : player ? 1 : 0.6;
    this.kick(big ? 0.85 : player ? 0.36 : 0.12);
    this.flash(q, r, {
      rgb: [255, 150, 60],
      radius: hexR * 6 * s,
      dur: big ? 0.9 : 0.45,
      alpha: player ? 0.55 : 0.3,
      vignette: big ? 0.6 : 0,
    });
    this.ring(q, r, { rgb: [255, 170, 80], maxR: hexR * 3 * s, dur: 0.5, width: 5 * Math.min(1.4, s) });
    if (player) this.ring(q, r, { rgb: [255, 90, 40], maxR: hexR * 4.6 * s, dur: 0.85, width: 3, delay: 0.06 });
    this.addPuffs(q, r, { kind: 'smoke', count: big ? 10 : player ? 6 : 3, spread: hexR * 0.4 * s, rise: hexR * 1.2, size: hexR * 0.85 * s, life: 2, delay: 0.1, alpha: 0.8 });
    this.decal(q, r, { kind: 'scorch', life: big ? 12 : 7, strength: player ? 1 : 0.7 });
    if (player) {
      this.addRays(q, r, { rgb: [255, 170, 90], count: 9, len: hexR * 3.4 * s, width: hexR * 0.6, dur: 0.55, spin: 0.6, alpha: 0.5 });
    }
  }

  /**
   * Water tank / bucket / vat blast. The wet wave rolls outward ring by ring.
   * @param {number} q
   * @param {number} r
   * @param {{ q: number, r: number }[]} hexes
   */
  waterBlast(q, r, hexes) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    const { x: cx, y: cy } = axialToPixel(q, r);
    let reach = hexR;
    for (let i = 0; i < hexes.length; i++) {
      const h = hexes[i];
      const p = axialToPixel(h.q, h.r);
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d > reach) reach = d;
      this.decal(h.q, h.r, { kind: 'wet', life: 3.2, delay: d / (hexR * 9), strength: 1 - Math.min(0.5, d / (reach * 3 + 1)) });
    }
    const size = Math.min(1.6, 0.7 + hexes.length / 30);
    this.kick(0.22 * size);
    this.flash(q, r, { rgb: [140, 225, 255], radius: reach + hexR * 3, dur: 0.5, alpha: 0.5 });
    this.ring(q, r, { rgb: [210, 250, 255], maxR: reach + hexR, dur: 0.5, width: 6 });
    this.ring(q, r, { rgb: [80, 190, 255], maxR: reach + hexR * 2, dur: 0.8, width: 3, delay: 0.07 });
    this.splashRing(q, r, { count: Math.min(30, 8 + hexes.length), minR: hexR * 0.5, maxR: reach + hexR * 0.6, t0: 0.18, t1: 0.9 });
    this.addPuffs(q, r, { kind: 'steam', count: 4, spread: hexR * 0.5, rise: hexR, size: hexR * 0.9, life: 1.3, alpha: 0.6 });
  }

  /** Suppression bomb: a frost-white gas front. */
  frostBlast(q, r, hexes, level = 1) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    const { x: cx, y: cy } = axialToPixel(q, r);
    let reach = hexR;
    for (let i = 0; i < hexes.length; i++) {
      const h = hexes[i];
      const p = axialToPixel(h.q, h.r);
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d > reach) reach = d;
      this.decal(h.q, h.r, { kind: 'frost', life: 2.6 + level * 0.3, delay: d / (hexR * 7) });
    }
    this.kick(0.2 + level * 0.06);
    this.flash(q, r, { rgb: [230, 245, 255], radius: reach + hexR * 3, dur: 0.55, alpha: 0.55 });
    this.ring(q, r, { rgb: [255, 255, 255], maxR: reach + hexR * 1.2, dur: 0.6, width: 7 });
    this.ring(q, r, { rgb: [170, 215, 255], maxR: reach + hexR * 2, dur: 0.9, width: 3, delay: 0.1, hex: true });
    this.addPuffs(q, r, { kind: 'steam', count: 6 + level, spread: reach * 0.6, rise: hexR * 0.4, size: hexR * 1.1, life: 1.6, alpha: 0.7 });
  }

  /** Bomber / sentinel / perimeter / charge impact. Can be very frequent. */
  bombImpact(q, r, hexes, rgb) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    for (let i = 0; i < hexes.length; i++) {
      const h = hexes[i];
      this.decal(h.q, h.r, { kind: 'wet', life: 1.6, strength: 0.6 });
    }
    this.ring(q, r, { rgb: rgb || [200, 240, 255], maxR: hexR * (1.6 + Math.min(4, hexes.length) * 0.35), dur: 0.42, width: 3.5, alpha: 0.7 });
    if (hexes.length >= 7) this.kick(0.06);
  }

  /** E.M.P. detonation. */
  empBlast(q, r) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    this.kick(0.32);
    this.flash(q, r, { rgb: [120, 200, 255], radius: hexR * 8, dur: 0.45, alpha: 0.6, vignette: 0.25 });
    this.ring(q, r, { rgb: [180, 230, 255], maxR: hexR * 5, dur: 0.55, width: 6 });
    this.ring(q, r, { rgb: [90, 160, 255], maxR: hexR * 7.5, dur: 0.9, width: 2.5, delay: 0.1 });
  }

  /** Something good popped out of the map (mystery box, currency, power-up). */
  lootPop(q, r, rgb = [255, 225, 140]) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    this.addRays(q, r, { rgb, count: this.lite ? 5 : 8, len: hexR * 1.9, width: hexR * 0.4, dur: 0.6, spin: 0.9, alpha: 0.45 });
    this.ring(q, r, { rgb, maxR: hexR * 1.5, dur: 0.38, width: 2.2, alpha: 0.6 });
    const n = this.lite ? 4 : 9;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const d = Math.random() * hexR * 0.45;
      this._mote(q, r, {
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        vx: (Math.random() - 0.5) * hexR * 0.6,
        vy: -hexR * (1.2 + Math.random() * 1.4),
        drag: 1.6,
        age: -Math.random() * 0.12,
        life: 0.55 + Math.random() * 0.35,
        size: 1.2 + Math.random() * 1.6,
        rgb,
      });
    }
  }

  /** Player drops a tower on the map: a weighty thunk. */
  towerLanded(q, r) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    this.ring(q, r, { rgb: [220, 235, 255], maxR: hexR * 1.55, dur: 0.32, width: 3, hex: true, alpha: 0.8 });
    this.ring(q, r, { rgb: [140, 200, 255], maxR: hexR * 2.3, dur: 0.5, width: 1.6, delay: 0.05, alpha: 0.5 });
    this.addPuffs(q, r, { kind: 'dust', count: 5, spread: hexR * 0.35, size: hexR * 0.5, life: 0.6, alpha: 0.5 });
    this.kick(0.05);
  }

  /** Vortex tears open: a ring that collapses inward instead of out. */
  vortexOpen(q, r, rgb = [200, 120, 255]) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    this.ring(q, r, { rgb, maxR: hexR * 3.2, dur: 0.55, width: 4, implode: true });
    this.ring(q, r, { rgb: [255, 255, 255], maxR: hexR * 2.2, dur: 0.45, width: 2, implode: true, delay: 0.12, alpha: 0.6 });
    this.kick(0.14);
  }

  /** Boss-vortex super bolt landing. */
  superBolt(q, r, rgb = [200, 140, 255]) {
    if (!this.enabled) return;
    this.kick(0.3);
    this.flash(q, r, { rgb, radius: CONFIG.HEX_RADIUS * 8, dur: 0.4, alpha: 0.26, vignette: 0.3 });
    this._hitStop(80);
  }

  /**
   * Combo celebration. `cells` are the hexes involved (fire component or vortex kill sites);
   * `power` is 0..1 by tier so small combos stay tasteful and god combos feel huge.
   */
  comboBurst(q, r, { color = '#FEEF1A', power = 0.5, cells = [], kind = 'fire' } = {}) {
    if (!this.enabled) return;
    const hexR = CONFIG.HEX_RADIUS;
    const rgb = parseHexColor(color);
    const p = clamp01(power);
    const center = axialToPixel(q, r);
    // Chain reaction: a sparkle ring sweeps outward across the cluster.
    const maxCells = this.lite ? 14 : 36;
    const step = Math.max(1, Math.ceil(cells.length / maxCells));
    for (let i = 0; i < cells.length; i += step) {
      const c = cells[i];
      const cp = axialToPixel(c.q, c.r);
      const delay = Math.hypot(cp.x - center.x, cp.y - center.y) / (hexR * 22);
      this.ring(c.q, c.r, { rgb, maxR: hexR * (kind === 'vortex' ? 1.9 : 1.05), dur: 0.42, width: kind === 'vortex' ? 3 : 2, hex: kind !== 'vortex', alpha: 0.7, delay });
      if (kind === 'vortex') {
        this.flash(c.q, c.r, { rgb, radius: hexR * 2.4, dur: 0.35, alpha: 0.3 });
      }
    }
    this.flash(q, r, { rgb, radius: hexR * (5 + p * 7), dur: 0.5 + p * 0.5, alpha: 0.18 + p * 0.2, vignette: 0.2 + p * 0.35 });
    this.ring(q, r, { rgb, maxR: hexR * (3 + p * 4), dur: 0.6 + p * 0.3, width: 3 + p * 2, delay: 0.05 });
    this.ring(q, r, { rgb: [255, 255, 255], maxR: hexR * (2 + p * 2.5), dur: 0.45, width: 1.6, delay: 0.12, alpha: 0.7 });
    if (p >= 0.35) {
      this.addRays(q, r, { rgb, count: Math.round(6 + p * 8), len: hexR * (3 + p * 3), width: hexR * 0.5, dur: 0.9 + p * 0.5, spin: 0.35, alpha: 0.35 + p * 0.2 });
    }
    const motes = Math.round((this.lite ? 8 : 18) * (0.4 + p));
    for (let i = 0; i < motes; i++) {
      const a = Math.random() * TAU;
      const sp = hexR * (1.5 + Math.random() * 3 * (0.5 + p));
      this._mote(q, r, {
        ox: 0,
        oy: 0,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - hexR * 1.2,
        drag: 2.2,
        gravity: hexR * 1.4,
        age: -Math.random() * 0.15,
        life: 0.7 + Math.random() * 0.6,
        rgb,
        size: hexR * (0.12 + Math.random() * 0.1),
      });
    }
    this.kick(0.12 + p * 0.5);
    if (p >= 0.6) this._hitStop(90 + p * 130);
  }

  _hitStop(ms) {
    if (typeof window === 'undefined') return;
    window.gameLoop?.hitStop?.(ms);
  }

  _ring1(q, r) {
    const dirs = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
    const neighbors = [];
    for (let i = 0; i < 6; i++) neighbors.push({ q: q + dirs[i][0], r: r + dirs[i][1] });
    return { neighbors };
  }

  // ---------------------------------------------------------------------------
  // Simulation
  // ---------------------------------------------------------------------------

  /** @param {number} deltaTime seconds */
  update(deltaTime) {
    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    this._massDouse = false;

    // Camera kick
    if (this.trauma > 0) {
      this._kickTime += dt;
      this.trauma = Math.max(0, this.trauma - KICK_DECAY * dt);
      const s = this.trauma * this.trauma;
      const t = this._kickTime * 38;
      this._cam.x = KICK_MAX_PX * s * (Math.sin(t * 1.13) * 0.6 + Math.sin(t * 2.71 + 1.3) * 0.4);
      this._cam.y = KICK_MAX_PX * s * (Math.cos(t * 1.37 + 0.4) * 0.6 + Math.sin(t * 2.29 + 2.1) * 0.4);
      this._cam.rot = KICK_MAX_ROT * s * Math.sin(t * 0.91 + 0.7);
      this._camActive = s > 0.0004;
    } else {
      this._camActive = false;
    }

    if (this.decals.length) {
      let w = 0;
      for (let i = 0; i < this.decals.length; i++) {
        const d = this.decals[i];
        d.age += dt;
        if (d.age < d.life) this.decals[w++] = d;
      }
      this.decals.length = w;
    }
    if (this.rings.length) {
      let w = 0;
      for (let i = 0; i < this.rings.length; i++) {
        const o = this.rings[i];
        o.age += dt;
        if (o.age < o.dur) this.rings[w++] = o;
      }
      this.rings.length = w;
    }
    if (this.rays.length) {
      let w = 0;
      for (let i = 0; i < this.rays.length; i++) {
        const o = this.rays[i];
        o.age += dt;
        if (o.age < o.dur) this.rays[w++] = o;
      }
      this.rays.length = w;
    }
    if (this.rainbows.length) {
      let w = 0;
      for (let i = 0; i < this.rainbows.length; i++) {
        const o = this.rainbows[i];
        o.age += dt;
        if (o.age < o.dur) this.rainbows[w++] = o;
      }
      this.rainbows.length = w;
    }
    if (this.splashes.length) {
      let w = 0;
      for (let i = 0; i < this.splashes.length; i++) {
        const o = this.splashes[i];
        o.age += dt;
        if (o.age < o.dur) this.splashes[w++] = o;
      }
      this.splashes.length = w;
    }
    if (this.puffs.length) {
      let w = 0;
      for (let i = 0; i < this.puffs.length; i++) {
        const p = this.puffs[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        if (p.age > 0) {
          p.ox += p.vx * dt;
          p.oy += p.vy * dt;
          const drag = p.kind === 'dust' ? 4.2 : 1.6;
          const k = Math.exp(-drag * dt);
          p.vx *= k;
          p.vy *= k;
          p.rot += p.spin * dt;
        }
        this.puffs[w++] = p;
      }
      this.puffs.length = w;
    }
    if (this.shards.length) {
      const g = CONFIG.HEX_RADIUS * 14;
      let w = 0;
      for (let i = 0; i < this.shards.length; i++) {
        const s = this.shards[i];
        s.age += dt;
        if (s.age >= s.life) continue;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += g * dt;
        s.vx *= Math.exp(-0.8 * dt);
        s.rot += s.spin * dt;
        this.shards[w++] = s;
      }
      this.shards.length = w;
    }
    if (this.charges.length) {
      const hexR = CONFIG.HEX_RADIUS;
      let w = 0;
      for (let i = 0; i < this.charges.length; i++) {
        const c = this.charges[i];
        c.age += dt;
        if (c.age >= c.dur + 0.15) continue;
        // Motes accelerate inward as the charge builds.
        const t = clamp01(c.age / c.dur);
        c.emitAcc += dt * (18 + t * 50) * (this.lite ? 0.4 : 1);
        while (c.emitAcc >= 1) {
          c.emitAcc -= 1;
          const a = Math.random() * TAU;
          const d = hexR * (1.6 + Math.random() * 1.4);
          const life = 0.32 + Math.random() * 0.2;
          this._mote(c.q, c.r, {
            ox: Math.cos(a) * d,
            oy: Math.sin(a) * d,
            vx: (-Math.cos(a) * d) / life,
            vy: (-Math.sin(a) * d) / life,
            drag: 0,
            age: 0,
            life,
            size: 1.2 + Math.random() * 1.5,
            rgb: c.rgb,
          });
        }
        this.charges[w++] = c;
      }
      this.charges.length = w;
    }
    if (this.motes.length) {
      let w = 0;
      for (let i = 0; i < this.motes.length; i++) {
        const m = this.motes[i];
        m.age += dt;
        if (m.age >= m.life) continue;
        if (m.age > 0) {
          if (m.gravity) m.vy += m.gravity * dt;
          m.ox += m.vx * dt;
          m.oy += m.vy * dt;
          if (m.drag) {
            const k = Math.exp(-m.drag * dt);
            m.vx *= k;
            m.vy *= k;
          }
        }
        this.motes[w++] = m;
      }
      this.motes.length = w;
    }
    if (this.flashes.length) {
      let w = 0;
      for (let i = 0; i < this.flashes.length; i++) {
        const f = this.flashes[i];
        f.age += dt;
        if (f.age < f.dur) this.flashes[w++] = f;
      }
      this.flashes.length = w;
    }
    if (this.washes.length) {
      let w = 0;
      for (let i = 0; i < this.washes.length; i++) {
        const wash = this.washes[i];
        wash.age += dt;
        if (wash.age < wash.dur) this.washes[w++] = wash;
      }
      this.washes.length = w;
    }
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------

  _screen(q, r) {
    const p = axialToPixel(q, r);
    return { x: p.x + this.renderer.offsetX, y: p.y + this.renderer.offsetY };
  }

  /** Ground pass: call after fires, before towers. */
  drawGround() {
    if (!this.decals.length) return;
    const R = this.renderer;
    const ctx = R.ctx;
    const grid = R.gameState?.gridSystem;
    const hexR = CONFIG.HEX_RADIUS;
    const now = performance.now() / 1000;
    // Visible wet decals are gathered first so each blend mode is set once per pass;
    // per-decal composite switching is what costs GPU time at mass-douse counts.
    const wet = this._wetScratch || (this._wetScratch = []);
    wet.length = 0;
    ctx.save();
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      if (d.age <= 0) continue;
      const hex = grid?.getHex?.(d.q, d.r);
      if (!hex) continue;
      // Fire back on the hex boils the water off.
      if (hex.isBurning && d.kind !== 'scorch') continue;
      const { x, y } = this._screen(d.q, d.r);
      if (!R.isHexInViewport(x, y)) continue;
      const t = d.age / d.life;
      const fadeIn = clamp01(d.age / 0.12);
      const fadeOut = t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1;
      const a = fadeIn * fadeOut * fadeOut * Math.min(1.4, d.strength);
      if (a <= 0.01) continue;

      if (d.kind === 'wet') {
        wet.push(d, x, y, a);
      } else if (d.kind === 'scorch') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.5 * a;
        ctx.fillStyle = 'rgb(18, 10, 8)';
        ctx.beginPath();
        hexPath(ctx, x, y, hexR * 0.98);
        ctx.fill();
        // Smouldering ember glints that wink out over time.
        ctx.globalCompositeOperation = 'lighter';
        const ember = this._glowSprite('ember', 255, 120, 30);
        for (let k = 0; k < 6; k++) {
          const s = d.seed + k * 17.3;
          const ex = x + Math.cos(s) * hexR * 0.55 * ((k % 3) / 3 + 0.3);
          const ey = y + Math.sin(s * 1.7) * hexR * 0.5 * ((k % 2) / 2 + 0.4);
          const flick = 0.45 + 0.55 * Math.sin(now * (5 + k) + s);
          const life = clamp01(1 - t * (1.4 + k * 0.15));
          const ea = a * flick * life * 0.75;
          if (ea <= 0.02) continue;
          const es = hexR * (0.18 + (k % 3) * 0.05);
          ctx.globalAlpha = ea;
          ctx.drawImage(ember, ex - es / 2, ey - es / 2, es, es);
        }
      } else if (d.kind === 'frost') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.16 * a;
        ctx.fillStyle = 'rgb(200, 225, 255)';
        ctx.beginPath();
        hexPath(ctx, x, y, hexR * 0.95);
        ctx.fill();
        ctx.globalAlpha = 0.42 * a;
        ctx.strokeStyle = 'rgb(235, 245, 255)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        // Six crystalline spokes.
        for (let k = 0; k < 6; k++) {
          const len = hexR * (0.35 + ((d.seed * (k + 1)) % 1) * 0.4);
          ctx.moveTo(x, y);
          ctx.lineTo(x + HEX_COS[k] * len, y + HEX_SIN[k] * len);
        }
        ctx.stroke();
      }
    }
    if (wet.length) this._drawWet(ctx, wet, hexR, now);
    ctx.restore();
  }

  _wetSprite() {
    if (this._wetSpr) return this._wetSpr;
    const R = CONFIG.HEX_RADIUS;
    const s = 2;
    const w = Math.ceil(R * 2 * s);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = w;
    const g = c.getContext('2d');
    g.scale(s, s);
    g.translate(R, R);
    g.beginPath();
    hexPath(g, 0, 0, R * 0.97);
    const grad = g.createRadialGradient(0, -R * 0.15, 0, 0, 0, R);
    grad.addColorStop(0, 'rgba(14, 44, 74, 0.2)');
    grad.addColorStop(0.7, 'rgba(8, 30, 54, 0.26)');
    grad.addColorStop(1, 'rgba(6, 22, 42, 0.32)');
    g.fillStyle = grad;
    g.fill();
    this._wetSpr = c;
    return c;
  }

  /** `list` is flat [decal, x, y, alpha, ...]. */
  _drawWet(ctx, list, hexR, now) {
    const base = this._wetSprite();
    const bw = hexR * 2;
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < list.length; i += 4) {
      ctx.globalAlpha = Math.min(1, list[i + 3]);
      ctx.drawImage(base, list[i + 1] - hexR, list[i + 2] - hexR, bw, bw);
    }
    ctx.globalCompositeOperation = 'lighter';
    const sheen = this._bloomSprite(60, 140, 200);
    const glint = this._glowSprite('wet', 120, 210, 255);
    const sw = hexR * 1.5;
    const gw = hexR * 0.9;
    const gh = hexR * 0.28;
    let ripples = false;
    for (let i = 0; i < list.length; i += 4) {
      const d = list[i];
      const x = list[i + 1];
      const y = list[i + 2];
      const a = list[i + 3];
      ctx.globalAlpha = 0.14 * a;
      ctx.drawImage(sheen, x - sw / 2, y - sw / 2, sw, sw);
      const slide = ((now * 0.35 + d.seed) % 1) * 2 - 1;
      ctx.globalAlpha = 0.22 * a;
      ctx.drawImage(glint, x + slide * hexR * 0.35 - gw / 2, y - hexR * 0.25 + slide * hexR * 0.18 - gh / 2, gw, gh);
      if (d.age < 0.55) ripples = true;
    }
    if (!ripples) return;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgb(190, 240, 255)';
    for (let i = 0; i < list.length; i += 4) {
      const d = list[i];
      if (d.age >= 0.55) continue;
      const u = d.age / 0.55;
      ctx.globalAlpha = 0.5 * (1 - u) * list[i + 3];
      ctx.beginPath();
      hexPath(ctx, list[i + 1], list[i + 2], hexR * (0.25 + 0.65 * easeOutQuad(u)));
      ctx.stroke();
    }
  }

  /** Air pass: call after the dungeon geyser, before map notifications. */
  drawAir() {
    if (
      !this.rings.length && !this.rays.length && !this.rainbows.length && !this.splashes.length &&
      !this.puffs.length && !this.shards.length && !this.charges.length && !this.motes.length
    ) return;
    const R = this.renderer;
    const ctx = R.ctx;
    const hexR = CONFIG.HEX_RADIUS;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Charges: building glow + brightening hex outline under the motes.
    for (let i = 0; i < this.charges.length; i++) {
      const c = this.charges[i];
      const { x, y } = this._screen(c.q, c.r);
      const t = clamp01(c.age / c.dur);
      const [cr, cg, cb] = c.rgb;
      const glow = this._bloomSprite(cr, cg, cb);
      const gs = hexR * (1.5 + t * 1.6);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.2 + t * 0.45;
      ctx.drawImage(glow, x - gs, y - gs, gs * 2, gs * 2);
      ctx.globalAlpha = 0.25 + t * 0.6;
      ctx.strokeStyle = `rgb(${cr},${cg},${cb})`;
      ctx.lineWidth = 1.5 + t * 2.5;
      ctx.beginPath();
      hexPath(ctx, x, y, hexR * (1 - t * 0.08));
      ctx.stroke();
      // Cracks of light spiking out as it nears the burst.
      if (t > 0.35) {
        const k = (t - 0.35) / 0.65;
        ctx.globalAlpha = 0.6 * k;
        ctx.strokeStyle = 'rgb(235, 252, 255)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let s = 0; s < 6; s++) {
          const a = (s / 6) * TAU + 0.4;
          const len = hexR * (0.35 + k * 0.5) * (0.7 + ((s * 37) % 10) / 20);
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(a) * len * 0.5 + Math.cos(a + 1.2) * 3, y + Math.sin(a) * len * 0.5 + Math.sin(a + 1.2) * 3);
          ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        }
        ctx.stroke();
      }
    }

    // God rays
    if (this.rays.length) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.rays.length; i++) {
        const o = this.rays[i];
        if (o.age <= 0) continue;
        const { x, y } = this._screen(o.q, o.r);
        const t = o.age / o.dur;
        const env = envelope(t, 0.1);
        if (env <= 0.01) continue;
        const grow = 0.55 + 0.45 * easeOutCubic(Math.min(1, t * 2.5));
        const [cr, cg, cb] = o.rgb;
        const ray = this._raySprite(cr, cg, cb);
        for (let s = 0; s < o.shafts.length; s++) {
          const sh = o.shafts[s];
          const flick = 0.75 + 0.25 * Math.sin(o.age * sh.sp + sh.ph);
          const len = o.len * sh.len * grow;
          const wid = o.width * sh.w;
          ctx.globalAlpha = o.alpha * env * flick;
          ctx.save();
          ctx.translate(x, y + o.oy);
          ctx.rotate(o.rot + sh.a + o.age * o.spin);
          ctx.drawImage(ray, 0, -wid / 2, len, wid);
          ctx.restore();
        }
        const glow = this._bloomSprite(cr, cg, cb);
        const gs = o.len * 0.45 * grow;
        ctx.globalAlpha = o.alpha * env * 0.7;
        ctx.drawImage(glow, x - gs, y + o.oy - gs, gs * 2, gs * 2);
      }
    }

    // Rainbow in the geyser mist
    if (this.rainbows.length) {
      const bow = this._rainbowSprite();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < this.rainbows.length; i++) {
        const o = this.rainbows[i];
        if (o.age <= 0) continue;
        const { x, y } = this._screen(o.q, o.r);
        const t = o.age / o.dur;
        const env = t < 0.18 ? t / 0.18 : Math.pow(1 - (t - 0.18) / 0.82, 1.3);
        const w = hexR * (6.2 + t * 0.9);
        const h = w * (bow.height / bow.width);
        ctx.globalAlpha = 0.62 * env;
        ctx.drawImage(bow, x - w / 2, y - h + hexR * 0.35, w, h);
      }
    }

    // Shock rings
    for (let i = 0; i < this.rings.length; i++) {
      const o = this.rings[i];
      if (o.age <= 0) continue;
      const { x: bx, y: by } = this._screen(o.q, o.r);
      const x = bx + o.ox;
      const y = by + o.oy;
      const t = o.age / o.dur;
      const e = easeOutCubic(t);
      const rad = o.implode ? o.maxR * (1 - e) + 2 : Math.max(2, o.maxR * (0.12 + 0.88 * e));
      const fade = (1 - t) * (1 - t) * o.alpha;
      if (fade <= 0.01) continue;
      const lw = o.width * (1.2 - t * 0.7);
      const [cr, cg, cb] = o.rgb;
      const path = () => {
        ctx.beginPath();
        if (o.hex) hexPath(ctx, x, y, rad);
        else ctx.arc(x, y, rad, 0, TAU);
      };
      // Dark leading band: reads as the air bending ahead of the front.
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = fade * 0.22;
      ctx.strokeStyle = 'rgb(4, 10, 20)';
      ctx.lineWidth = lw * 2.4;
      ctx.beginPath();
      if (o.hex) hexPath(ctx, x, y, rad + lw * (o.implode ? -1.4 : 1.4));
      else ctx.arc(x, y, Math.max(1, rad + lw * (o.implode ? -1.4 : 1.4)), 0, TAU);
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.3;
      ctx.strokeStyle = `rgb(${cr},${cg},${cb})`;
      ctx.lineWidth = lw * 2.4;
      path();
      ctx.stroke();
      ctx.globalAlpha = fade * 0.75;
      ctx.lineWidth = lw * 0.8;
      ctx.stroke();
      ctx.globalAlpha = fade * 0.7;
      ctx.strokeStyle = 'rgb(255, 255, 255)';
      ctx.lineWidth = Math.max(1, lw * 0.28);
      ctx.stroke();
    }

    // Landing splashes: a crown ring and a hop of spray.
    if (this.splashes.length) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.splashes.length; i++) {
        const o = this.splashes[i];
        if (o.age <= 0) continue;
        const { x: bx, y: by } = this._screen(o.q, o.r);
        const x = bx + o.ox;
        const y = by + o.oy;
        if (!R.isHexInViewport(x, y)) continue;
        const t = o.age / o.dur;
        const [cr, cg, cb] = o.rgb;
        ctx.globalAlpha = 0.7 * (1 - t);
        ctx.strokeStyle = `rgb(${cr},${cg},${cb})`;
        ctx.lineWidth = 1.4 * (1.2 - t);
        ctx.beginPath();
        ctx.ellipse(x, y, o.size * (0.3 + t * 1.1), o.size * (0.18 + t * 0.62), 0, 0, TAU);
        ctx.stroke();
        if (t < 0.6) {
          const u = t / 0.6;
          const hop = Math.sin(u * Math.PI) * o.size * 0.9;
          ctx.globalAlpha = 0.85 * (1 - u);
          ctx.fillStyle = 'rgb(235, 250, 255)';
          const sp = o.size * (0.25 + u * 0.55);
          ctx.fillRect(x - sp - 1, y - hop - 1, 2, 2);
          ctx.fillRect(x + sp - 1, y - hop * 0.8 - 1, 2, 2);
          ctx.fillRect(x - 1, y - hop * 1.25 - 1, 2, 2);
        }
      }
    }

    // Puffs (steam / smoke / dust)
    if (this.puffs.length) {
      const steam = this._puffSprite('steam', 225, 240, 255);
      const smoke = this._puffSprite('smoke', 38, 32, 34);
      const dust = this._puffSprite('dust', 170, 160, 140);
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < this.puffs.length; i++) {
        const p = this.puffs[i];
        if (p.age <= 0) continue;
        const { x: bx, y: by } = this._screen(p.q, p.r);
        const x = bx + p.ox;
        const y = by + p.oy;
        if (!R.isHexInViewport(x, y)) continue;
        const t = p.age / p.life;
        const env = t < 0.15 ? t / 0.15 : Math.pow(1 - (t - 0.15) / 0.85, 1.5);
        const base = p.kind === 'smoke' ? 0.42 : p.kind === 'dust' ? 0.32 : 0.3;
        const a = base * env * p.alpha;
        if (a <= 0.01) continue;
        const s = p.size + p.grow * easeOutQuad(t);
        const img = p.kind === 'smoke' ? smoke : p.kind === 'dust' ? dust : steam;
        ctx.globalAlpha = a;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.rot);
        ctx.drawImage(img, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    }

    // Motes (charge inflow, loot sparkle)
    if (this.motes.length) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.motes.length; i++) {
        const m = this.motes[i];
        if (m.age <= 0) continue;
        const { x: bx, y: by } = this._screen(m.q, m.r);
        const x = bx + m.ox;
        const y = by + m.oy;
        const t = m.age / m.life;
        const a = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
        const [cr, cg, cb] = m.rgb;
        ctx.globalAlpha = a * 0.55;
        ctx.strokeStyle = `rgb(${cr},${cg},${cb})`;
        ctx.lineWidth = m.size * 1.6;
        ctx.beginPath();
        ctx.moveTo(x - m.vx * 0.03, y - m.vy * 0.03);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgb(255, 255, 255)';
        ctx.fillRect(x - m.size / 2, y - m.size / 2, m.size, m.size);
      }
    }

    // Shards of a shattered sprite, with a glowing fracture edge.
    if (this.shards.length) {
      for (let i = 0; i < this.shards.length; i++) {
        const s = this.shards[i];
        const { x: bx, y: by } = this._screen(s.q, s.r);
        const t = s.age / s.life;
        const a = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
        if (a <= 0.01) continue;
        const p = s.pts;
        ctx.save();
        ctx.translate(bx + s.gx + s.x, by + s.oy + s.gy + s.y);
        ctx.rotate(s.rot);
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(p[2], p[3]);
        ctx.lineTo(p[4], p[5]);
        ctx.closePath();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = a;
        ctx.save();
        ctx.clip();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(s.img, -s.w / 2 - s.gx, -s.h / 2 - s.gy, s.w, s.h);
        ctx.restore();
        const [gr, gg, gb] = s.glow;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * (1 - t) * 0.9;
        ctx.strokeStyle = `rgb(${gr},${gg},${gb})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /** Screen pass: call after the world zoom transform ends. */
  /**
   * Grove-in-danger level, 0..1, sampled once per frame. Eased here so the edge glow
   * breathes in and out instead of snapping when the last town fire goes out.
   */
  setDanger(target, dt) {
    const goal = this.enabled && CONFIG.DANGER_VIGNETTE_ENABLED !== false ? clamp01(target) : 0;
    const step = Math.max(0, Math.min(0.05, Number(dt) || 0));
    const k = Math.min(1, step * (goal > this.danger ? 2.5 : 1.2));
    this.danger += (goal - this.danger) * k;
    if (this.danger < 0.003) this.danger = 0;
  }

  _dangerSprite() {
    let c = this._sprites.danger;
    if (c) return c;
    const s = 256;
    c = makeCanvas(s, s);
    const x = c.getContext('2d');
    const grad = x.createRadialGradient(s / 2, s / 2, s * 0.24, s / 2, s / 2, s * 0.62);
    grad.addColorStop(0, 'rgba(255, 40, 20, 0)');
    grad.addColorStop(0.45, 'rgba(235, 34, 16, 0.3)');
    grad.addColorStop(1, 'rgba(180, 12, 4, 1)');
    x.fillStyle = grad;
    x.fillRect(0, 0, s, s);
    this._sprites.danger = c;
    return c;
  }

  drawScreen() {
    if (!this.flashes.length && !this.danger && !this.washes.length) return;
    const R = this.renderer;
    const ctx = R.ctx;
    const w = R.canvasCssWidth ?? 0;
    const h = R.canvasCssHeight ?? 0;
    const z = R.getMapZoom?.() ?? 1;
    const cx = w / 2;
    const cy = h / 2;
    ctx.save();
    if (this.danger) {
      const t = performance.now() / 1000;
      const rate = 0.7 + this.danger * 0.9;
      const pulse = this._reducedMotion ? 0.85 : 0.68 + 0.32 * Math.sin(t * TAU * rate);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = Math.min(1, this.danger * 0.72 * pulse);
      ctx.drawImage(this._dangerSprite(), 0, 0, w, h);
    }
    for (let i = 0; i < this.washes.length; i++) {
      const wash = this.washes[i];
      const t = wash.age / wash.dur;
      const env = t < 0.1 ? t / 0.1 : Math.pow(1 - (t - 0.1) / 0.9, 1.7);
      if (env <= 0.01) continue;
      if (wash.kind === 'bless') {
        const glow = ctx.createRadialGradient(w * 0.18, h * 0.78, 0, w * 0.28, h * 0.7, Math.max(w, h) * 0.85);
        glow.addColorStop(0, `rgba(255, 244, 196, ${0.55 * env})`);
        glow.addColorStop(0.28, `rgba(255, 214, 120, ${0.28 * env})`);
        glow.addColorStop(0.55, `rgba(110, 210, 255, ${0.16 * env})`);
        glow.addColorStop(1, 'rgba(80, 160, 255, 0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1;
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
        const veil = ctx.createLinearGradient(0, 0, 0, h);
        veil.addColorStop(0, `rgba(255, 236, 180, ${0.08 * env})`);
        veil.addColorStop(1, `rgba(80, 180, 255, ${0.05 * env})`);
        ctx.fillStyle = veil;
        ctx.fillRect(0, 0, w, h);
      } else {
        const omen = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.18, w / 2, h / 2, Math.max(w, h) * 0.72);
        omen.addColorStop(0, `rgba(80, 0, 0, ${0.12 * env})`);
        omen.addColorStop(0.55, `rgba(160, 16, 8, ${0.45 * env})`);
        omen.addColorStop(1, `rgba(40, 0, 0, ${0.78 * env})`);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.fillStyle = omen;
        ctx.fillRect(0, 0, w, h);
      }
    }
    for (let i = 0; i < this.flashes.length; i++) {
      const f = this.flashes[i];
      const t = f.age / f.dur;
      const env = t < 0.08 ? t / 0.08 : Math.pow(1 - (t - 0.08) / 0.92, 2);
      if (env <= 0.01) continue;
      if (f.vignette > 0) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = f.vignette * env;
        ctx.drawImage(this._vignetteSprite(), 0, 0, w, h);
      }
      const p = this._screen(f.q, f.r);
      const sx = (p.x - cx) * z + cx;
      const sy = (p.y - cy) * z + cy;
      const rad = f.radius * z * (0.75 + 0.35 * easeOutCubic(t));
      const [cr, cg, cb] = f.rgb;
      const glow = this._bloomSprite(cr, cg, cb);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = f.alpha * env;
      ctx.drawImage(glow, sx - rad, sy - rad, rad * 2, rad * 2);
    }
    ctx.restore();
  }
}
