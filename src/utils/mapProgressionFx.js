/**
 * Realms of Hexalon FX layers.
 *
 * Two canvases sandwich the realm grid: the back layer draws the honeycomb chain
 * connectors, the current realm's summoning rings / aura / lattice reveal and the
 * conquest energy pulse; the front layer draws entrance landings, embers, sparks
 * and twinkles. Realm geometry is re-measured from the DOM every frame so scroll,
 * hover lift and the CSS entrance build stay locked together.
 */

import { prefersReducedModalMotion } from './modal.js';

const DPR_CAP = 2;
const TAU = Math.PI * 2;

export const MAP_FX_CURRENT_SCALE = 1.06;
export const MAP_FX_ENTER_BASE_MS = 160;
export const MAP_FX_ENTER_STAGGER_MS = 34;
/** Point in `mpHexIn` (style.css, 560ms) where the hex reaches full size. */
const ENTER_LAND_MS = 300;

const CHAIN_R = 5.8;
const CHAIN_PAD = 3;
const STUB_LEN = 44;
const LAT_R = 13;
const RIPPLE_EVERY = 3.6;

const PAL = {
  cool: { base: [226, 238, 255], glow: [120, 176, 255], lattice: [170, 204, 255] },
  gold: { base: [255, 226, 160], glow: [255, 138, 36], lattice: [255, 182, 96] },
  frontier: { base: [170, 212, 255], glow: [70, 138, 255], lattice: [118, 172, 255] },
  dim: { base: [138, 152, 190], glow: null, lattice: [120, 134, 172] },
};

const fx = {
  inited: false,
  modal: null,
  screen: null,
  wrap: null,
  grid: null,
  back: null,
  front: null,
  bctx: null,
  fctx: null,
  dpr: 0,
  w: 0,
  h: 0,
  left: NaN,
  top: NaN,
  gridX: 0,
  gridY: 0,
  sprites: null,
  cells: [],
  segs: [],
  currentIndex: -1,
  hoverIndex: -1,
  running: false,
  raf: 0,
  lastTs: 0,
  t: 0,
  enterT: -1e9,
  reduced: false,
  particles: [],
  rings: [],
  twinkles: [],
  pulseS: -1,
  pulseV: 0,
  pulseNext: 0,
  nextRipple: 0,
  curFlash: 0,
  emberAcc: 0,
  twinkleAcc: 0,
  /** Play `realm_current` when the current realm hex finishes its entrance landing. */
  playRealmCurrentSfx: false,
};

/* ------------------------------------------------------------------ utils */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, u) => a + (b - a) * u;
const rand = (a, b) => a + Math.random() * (b - a);
const easeOutCubic = (u) => 1 - (1 - u) ** 3;
const easeOutBack = (u) => {
  const c = 1.9;
  return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2;
};
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

/** Flat-top hexagon path (matches the realm clip-path orientation). */
function hexPath(ctx, cx, cy, r, ry = r * 0.8660254) {
  ctx.moveTo(cx + r, cy);
  ctx.lineTo(cx + r * 0.5, cy + ry);
  ctx.lineTo(cx - r * 0.5, cy + ry);
  ctx.lineTo(cx - r, cy);
  ctx.lineTo(cx - r * 0.5, cy - ry);
  ctx.lineTo(cx + r * 0.5, cy - ry);
  ctx.closePath();
}

function hexVertex(k, rx, ry) {
  const a = (k * Math.PI) / 3;
  return [rx * Math.cos(a), (ry / 0.8660254) * Math.sin(a)];
}

/** Random point on a flat-top hex rim (rx = half width, ry = half height). */
function hexRimPoint(rx, ry) {
  const k = Math.floor(Math.random() * 6);
  const [ax, ay] = hexVertex(k, rx, ry);
  const [bx, by] = hexVertex(k + 1, rx, ry);
  const u = Math.random();
  return [lerp(ax, bx, u), lerp(ay, by, u)];
}

/* --------------------------------------------------------------- sprites */

function bakeChainHex(pal, dpr) {
  const half = CHAIN_R + 8;
  const px = Math.ceil(half * 2 * dpr);
  const c = makeCanvas(px, px);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const r = CHAIN_R * 0.86;
  if (pal.glow) {
    g.shadowColor = rgba(pal.glow, 0.95);
    g.shadowBlur = 6;
  }
  g.beginPath();
  hexPath(g, half, half, r);
  g.fillStyle = rgba(pal.base, 0.22);
  g.fill();
  g.lineWidth = 1.15;
  g.strokeStyle = rgba(pal.base, 0.95);
  g.stroke();
  g.shadowBlur = 0;
  g.beginPath();
  hexPath(g, half, half, r * 0.38);
  g.fillStyle = rgba(pal.base, 0.75);
  g.fill();
  return { c, size: half * 2 };
}

function bakeRadial(col, dpr, stops = [1, 0.42, 0.12]) {
  const css = 128;
  const px = Math.ceil(css * dpr);
  const c = makeCanvas(px, px);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  grd.addColorStop(0, rgba(col, stops[0]));
  grd.addColorStop(0.25, rgba(col, stops[1]));
  grd.addColorStop(0.6, rgba(col, stops[2]));
  grd.addColorStop(1, rgba(col, 0));
  g.fillStyle = grd;
  g.fillRect(0, 0, px, px);
  return c;
}

function bakeSpark(dpr) {
  const px = Math.ceil(32 * dpr);
  const c = makeCanvas(px, px);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,240,205,0.85)');
  grd.addColorStop(0.45, 'rgba(255,170,80,0.28)');
  grd.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, px, px);
  return c;
}

function bakeSprites(dpr) {
  fx.sprites = {
    chain: {
      cool: bakeChainHex(PAL.cool, dpr),
      gold: bakeChainHex(PAL.gold, dpr),
      frontier: bakeChainHex(PAL.frontier, dpr),
      dim: bakeChainHex(PAL.dim, dpr),
    },
    glow: {
      cool: bakeRadial(PAL.cool.glow, dpr),
      gold: bakeRadial(PAL.gold.glow, dpr),
      frontier: bakeRadial(PAL.frontier.glow, dpr),
      dim: bakeRadial([120, 130, 170], dpr),
      white: bakeRadial([255, 255, 255], dpr, [1, 0.5, 0.1]),
    },
    spark: bakeSpark(dpr),
  };
}

function drawSprite(ctx, img, x, y, size, alpha) {
  if (alpha <= 0.004 || size <= 0.2) return;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
}

/* --------------------------------------------------------------- timing */

function landTime(i) {
  return fx.enterT + (MAP_FX_ENTER_BASE_MS + i * MAP_FX_ENTER_STAGGER_MS + ENTER_LAND_MS) / 1000;
}

function entranceDone() {
  const n = fx.cells.length;
  return fx.t > landTime(Math.max(0, n - 1)) + 0.5;
}

/* ----------------------------------------------------------- geometry */

function measure() {
  const screen = fx.screen;
  const w = screen.clientWidth;
  const h = screen.clientHeight;
  const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1);
  if (w !== fx.w || h !== fx.h || dpr !== fx.dpr) {
    if (dpr !== fx.dpr || !fx.sprites) bakeSprites(dpr);
    fx.w = w;
    fx.h = h;
    fx.dpr = dpr;
    for (const cv of [fx.back, fx.front]) {
      cv.width = Math.max(1, Math.round(w * dpr));
      cv.height = Math.max(1, Math.round(h * dpr));
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
    }
  }
  /* Cover the full board so realm lattice / chain FX can extend behind the title row. */
  const left = 0;
  const top = 0;
  if (left !== fx.left || top !== fx.top) {
    fx.left = left;
    fx.top = top;
    for (const cv of [fx.back, fx.front]) {
      cv.style.left = `${left}px`;
      cv.style.top = `${top}px`;
    }
  }

  const cr = fx.back.getBoundingClientRect();
  const k = cr.width > 0 ? w / cr.width : 1;
  const gr = fx.grid.getBoundingClientRect();
  fx.gridX = (gr.left - cr.left) * k;
  fx.gridY = (gr.top - cr.top) * k;
  for (const c of fx.cells) {
    const r = c.hex.getBoundingClientRect();
    c.x = (r.left + r.width / 2 - cr.left) * k;
    c.y = (r.top + r.height / 2 - cr.top) * k;
    const s = c.state === 'current' ? MAP_FX_CURRENT_SCALE : 1;
    c.rx = (c.hex.offsetWidth / 2) * s;
    c.ry = (c.hex.offsetHeight / 2) * s;
    c.row = c.el.offsetTop;
    c.vis = c.y > -c.ry * 3 && c.y < h + c.ry * 3;
  }
}

function linkKind(i) {
  const cur = fx.currentIndex;
  if (i < cur - 1) return 'cool';
  if (i === cur - 1) return 'into';
  if (i === cur) return 'frontier';
  return 'dim';
}

/**
 * Chain segments between consecutive realms. Same-row neighbours get one bridge;
 * row wraps get a fading stub out of the row end and a stub into the next row.
 * `s0` is the distance along the conquest path, `m0..m1` the link-local progress.
 */
function buildChain() {
  const segs = fx.segs;
  segs.length = 0;
  const cells = fx.cells;
  let s = 0;
  for (let i = 0; i < cells.length; i++) {
    const a = cells[i];
    a.s0 = s;
    s += a.rx * 2;
    a.s1 = s;
    const b = cells[i + 1];
    if (!b) break;
    const kind = linkKind(i);
    if (Math.abs(a.row - b.row) < 4) {
      const x0 = a.x + a.rx + CHAIN_PAD;
      const x1 = b.x - b.rx - CHAIN_PAD;
      const len = Math.max(0, x1 - x0);
      segs.push({ i, kind, x0, y0: a.y, x1, y1: b.y, len, s0: s, m0: 0, m1: 1, fade: 0 });
      s += len;
    } else {
      const ox = a.x + a.rx + CHAIN_PAD;
      segs.push({ i, kind, x0: ox, y0: a.y, x1: ox + STUB_LEN, y1: a.y, len: STUB_LEN, s0: s, m0: 0, m1: 0.5, fade: 1 });
      s += STUB_LEN;
      const ix = b.x - b.rx - CHAIN_PAD;
      segs.push({ i, kind, x0: ix - STUB_LEN, y0: b.y, x1: ix, y1: b.y, len: STUB_LEN, s0: s, m0: 0.5, m1: 1, fade: -1 });
      s += STUB_LEN;
    }
  }
}

function pathPoint(s) {
  for (const seg of fx.segs) {
    if (s >= seg.s0 && s <= seg.s0 + seg.len) {
      const u = seg.len > 0 ? (s - seg.s0) / seg.len : 0;
      return [lerp(seg.x0, seg.x1, u), lerp(seg.y0, seg.y1, u)];
    }
  }
  return null;
}

/* ---------------------------------------------------------------- spawns */

function pushRing(cell, layer, opts) {
  fx.rings.push({
    cell,
    layer,
    t0: fx.t,
    dur: opts.dur,
    r0: opts.r0,
    r1: opts.r1,
    pal: opts.pal,
    width: opts.width ?? 1.5,
    alpha: opts.alpha ?? 1,
    spin: opts.spin ?? 0,
  });
}

function burst(cell, count, pal, speed, opts = {}) {
  const c = fx.cells[cell];
  for (let n = 0; n < count; n++) {
    const [px, py] = opts.from ?? hexRimPoint(c.rx, c.ry);
    const a = opts.angle != null ? opts.angle + rand(-opts.spread, opts.spread) : Math.atan2(py, px) + rand(-0.35, 0.35);
    const v = rand(speed * 0.45, speed);
    fx.particles.push({
      cell,
      kind: 'spark',
      x: px,
      y: py,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      drag: 3.2,
      rise: 0,
      age: 0,
      life: rand(0.35, 0.8),
      size: rand(1.2, 2.4),
      pal,
      phase: 0,
    });
  }
}

function spawnLanding(c) {
  if (fx.reduced) return;
  const i = c.i;
  if (c.state === 'current') {
    pushRing(i, 'front', { dur: 0.7, r0: 0.96, r1: 1.55, pal: PAL.gold, width: 3, alpha: 1 });
    pushRing(i, 'front', { dur: 1.2, r0: 1.0, r1: 2.4, pal: PAL.gold, width: 1.4, alpha: 0.6, spin: 0.5 });
    burst(i, 26, PAL.gold, 260);
    fx.curFlash = 1;
    if (fx.playRealmCurrentSfx) {
      window.AudioManager?.playSFX?.('realm_current');
      fx.playRealmCurrentSfx = false;
    }
  } else if (c.state === 'beaten') {
    pushRing(i, 'front', { dur: 0.48, r0: 0.98, r1: 1.22, pal: PAL.cool, width: 2, alpha: 0.75 });
    burst(i, 4, PAL.cool, 120);
  } else if (c.state === 'next') {
    pushRing(i, 'front', { dur: 0.55, r0: 0.98, r1: 1.2, pal: PAL.frontier, width: 1.6, alpha: 0.55 });
  } else {
    pushRing(i, 'front', { dur: 0.45, r0: 0.98, r1: 1.12, pal: PAL.dim, width: 1.2, alpha: 0.35 });
  }
}

function onPulseArrive(ci) {
  pushRing(ci, 'back', { dur: 1.3, r0: 1.0, r1: 1.7, pal: PAL.gold, width: 2.2, alpha: 0.8 });
  const c = fx.cells[ci];
  burst(ci, 10, PAL.gold, 150, { from: [-c.rx, 0], angle: Math.PI, spread: 1.1 });
  fx.curFlash = Math.max(fx.curFlash, 0.55);
}

/* ----------------------------------------------------------------- step */

function step(dt) {
  const cells = fx.cells;
  for (const c of cells) {
    if (!c.landed && fx.t >= landTime(c.i)) {
      c.landed = true;
      spawnLanding(c);
    }
    const target = c.i === fx.hoverIndex ? 1 : 0;
    c.hover += (target - c.hover) * Math.min(1, dt * 9);
  }
  if (fx.reduced || dt <= 0) return;

  fx.curFlash *= Math.exp(-dt * 2.6);
  const cur = cells[fx.currentIndex];
  const done = entranceDone();

  if (cur && done) {
    if (fx.t >= fx.nextRipple) {
      fx.nextRipple = fx.t + RIPPLE_EVERY;
      pushRing(cur.i, 'back', { dur: 2.2, r0: 1.04, r1: 1.85, pal: PAL.gold, width: 1.6, alpha: 0.55 });
    }
    if (cur.i > 0) {
      const end = cur.s0;
      if (fx.pulseS < 0) {
        if (fx.t >= fx.pulseNext) {
          fx.pulseS = 0;
          fx.pulseV = end / Math.min(4.2, Math.max(1.1, end / 850));
        }
      } else {
        fx.pulseS += fx.pulseV * dt;
        if (fx.pulseS >= end) {
          fx.pulseS = -1;
          fx.pulseNext = fx.t + 2.4;
          onPulseArrive(cur.i);
        }
      }
    }
  }

  if (cur && cur.landed) {
    fx.emberAcc += dt * 11;
    while (fx.emberAcc >= 1) {
      fx.emberAcc -= 1;
      const [px, py] = hexRimPoint(cur.rx * 0.97, cur.ry * 0.97);
      fx.particles.push({
        cell: cur.i,
        kind: 'ember',
        x: px,
        y: py,
        vx: rand(-14, 14),
        vy: rand(-48, -18),
        drag: 0.4,
        rise: 16,
        age: 0,
        life: rand(1.6, 3.2),
        size: rand(1.3, 3),
        pal: PAL.gold,
        phase: rand(0, TAU),
      });
    }
  }

  const beaten = [];
  for (const c of cells) if (c.state === 'beaten' && c.landed && c.vis) beaten.push(c);
  const hov = cells[fx.hoverIndex];
  const hovBoost = hov && hov.state !== 'locked' ? 5 * hov.hover : 0;
  fx.twinkleAcc += dt * ((beaten.length ? 1.8 : 0) + hovBoost);
  while (fx.twinkleAcc >= 1) {
    fx.twinkleAcc -= 1;
    const pickHover = hovBoost > 0 && Math.random() < hovBoost / (hovBoost + (beaten.length ? 1.8 : 0));
    const c = pickHover ? hov : beaten[Math.floor(Math.random() * beaten.length)];
    if (!c) continue;
    const [px, py] = Math.random() < 0.55 ? hexVertex(Math.floor(Math.random() * 6), c.rx, c.ry) : hexRimPoint(c.rx, c.ry);
    fx.twinkles.push({ cell: c.i, x: px, y: py, age: 0, life: rand(0.6, 1.1), size: rand(6, 12), pal: c.state === 'current' ? PAL.gold : PAL.cool });
  }

  for (let n = fx.particles.length - 1; n >= 0; n--) {
    const p = fx.particles[n];
    p.age += dt;
    if (p.age >= p.life) {
      fx.particles.splice(n, 1);
      continue;
    }
    const d = Math.exp(-p.drag * dt);
    p.vx *= d;
    p.vy = p.vy * d - p.rise * dt;
    if (p.kind === 'ember') p.vx += Math.sin(fx.t * 2.2 + p.phase) * 18 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (let n = fx.twinkles.length - 1; n >= 0; n--) {
    const tw = fx.twinkles[n];
    tw.age += dt;
    if (tw.age >= tw.life) fx.twinkles.splice(n, 1);
  }
  for (let n = fx.rings.length - 1; n >= 0; n--) {
    if (fx.t - fx.rings[n].t0 >= fx.rings[n].dur) fx.rings.splice(n, 1);
  }
}

/* ----------------------------------------------------------------- draw */

function drawRing(ctx, ring) {
  const c = fx.cells[ring.cell];
  if (!c || !c.vis) return;
  const e = clamp01((fx.t - ring.t0) / ring.dur);
  const k = lerp(ring.r0, ring.r1, easeOutCubic(e));
  const a = ring.alpha * (1 - e) ** 1.6;
  if (a <= 0.004) return;
  ctx.save();
  ctx.translate(c.x, c.y);
  if (ring.spin) ctx.rotate(ring.spin * easeOutCubic(e));
  ctx.beginPath();
  hexPath(ctx, 0, 0, c.rx * k, c.ry * k);
  ctx.globalAlpha = a;
  ctx.lineWidth = ring.width * (1 - e * 0.5);
  ctx.strokeStyle = rgba(ring.pal.base, 1);
  if (ring.pal.glow) {
    ctx.shadowColor = rgba(ring.pal.glow, 1);
    ctx.shadowBlur = 10;
  }
  ctx.stroke();
  ctx.restore();
}

function latticeSources() {
  const out = [];
  const cur = fx.cells[fx.currentIndex];
  if (cur && cur.landed && cur.vis) {
    const ringIn = easeOutCubic(clamp01((fx.t - landTime(cur.i)) / 0.9));
    out.push({ c: cur, w: ringIn, pal: PAL.gold, reach: 2.5 });
  }
  for (const c of fx.cells) {
    if (c === cur || c.hover < 0.01 || !c.vis) continue;
    const pal = c.state === 'beaten' ? PAL.cool : c.state === 'next' ? PAL.frontier : PAL.dim;
    out.push({ c, w: c.hover * (c.state === 'locked' ? 0.55 : 0.85), pal, reach: 1.7 });
  }
  return out;
}

function drawLattice(ctx) {
  const sources = latticeSources();
  if (!sources.length) return;
  const stepX = LAT_R * 1.5;
  const stepY = LAT_R * Math.sqrt(3);
  const ox = fx.gridX;
  const oy = fx.gridY;
  const t = fx.t;
  const backRings = fx.rings.filter((r) => r.layer === 'back');
  const buckets = new Map();

  for (const src of sources) {
    const { c } = src;
    const reach = c.rx * src.reach;
    const q0 = Math.floor((c.x - reach - ox) / stepX);
    const q1 = Math.ceil((c.x + reach - ox) / stepX);
    for (let q = q0; q <= q1; q++) {
      const hx = ox + q * stepX;
      const r0 = Math.floor((c.y - reach - oy) / stepY - q / 2);
      const r1 = Math.ceil((c.y + reach - oy) / stepY - q / 2);
      for (let r = r0; r <= r1; r++) {
        const hy = oy + stepY * (r + q / 2);
        const dx = hx - c.x;
        const dy = (hy - c.y) * 1.12;
        const d = Math.hypot(dx, dy);
        if (d < c.ry * 0.82) continue;
        const dn = d / reach;
        if (dn >= 1) continue;
        let a = src.w * (1 - dn) ** 1.5 * (0.5 + 0.5 * Math.sin(t * 1.6 - d * 0.05));
        for (const ring of backRings) {
          if (ring.cell !== c.i) continue;
          const e = clamp01((t - ring.t0) / ring.dur);
          const rr = c.rx * lerp(ring.r0, ring.r1, easeOutCubic(e));
          a += src.w * 0.9 * (1 - e) * Math.exp(-(((d - rr) / 16) ** 2));
        }
        a *= 0.62;
        if (a < 0.012) continue;
        const bucket = Math.min(12, Math.round(a * 30));
        const key = `${src.pal === PAL.gold ? 'g' : src.pal === PAL.cool ? 'c' : src.pal === PAL.frontier ? 'f' : 'd'}${bucket}`;
        let entry = buckets.get(key);
        if (!entry) {
          entry = { pal: src.pal, a: bucket / 30, pts: [] };
          buckets.set(key, entry);
        }
        entry.pts.push(hx, hy);
      }
    }
  }

  ctx.lineWidth = 1;
  for (const entry of buckets.values()) {
    ctx.beginPath();
    for (let n = 0; n < entry.pts.length; n += 2) hexPath(ctx, entry.pts[n], entry.pts[n + 1], LAT_R * 0.86);
    ctx.globalAlpha = entry.a;
    ctx.strokeStyle = rgba(entry.pal.lattice, 1);
    ctx.stroke();
  }
}

function drawChain(ctx) {
  const S = fx.sprites.chain;
  const t = fx.t;
  const stagger = MAP_FX_ENTER_STAGGER_MS / 1000;
  const pulseOn = fx.pulseS >= 0;
  const fs = (t * 0.36) % 1;
  const baseAlpha = { cool: 0.72, into: 0.9, frontier: 0.5, dim: 0.2 };

  for (const seg of fx.segs) {
    const a0 = fx.cells[seg.i];
    if (!a0.vis && !fx.cells[seg.i + 1]?.vis) continue;
    const n = Math.max(1, Math.round(seg.len / (CHAIN_R * 1.5)));
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      const m = lerp(seg.m0, seg.m1, u);
      const tk = landTime(seg.i) + m * stagger;
      const e = clamp01((t - tk) / 0.26);
      if (e <= 0) continue;
      const zig = ((Math.round(seg.s0 / (CHAIN_R * 1.5)) + k) & 1 ? 1 : -1) * CHAIN_R * 0.433;
      const x = lerp(seg.x0, seg.x1, u);
      const y = lerp(seg.y0, seg.y1, u) + zig;
      let a = baseAlpha[seg.kind];
      if (seg.fade > 0) a *= (1 - u) ** 1.3;
      else if (seg.fade < 0) a *= u ** 1.3;
      const sg = seg.s0 + u * seg.len;
      if (!fx.reduced) a *= 0.82 + 0.18 * Math.sin(t * 2.1 - sg * 0.018);
      let scale = 1;
      if ((seg.kind === 'cool' || seg.kind === 'into') && pulseOn) {
        const b = Math.exp(-(((sg - fx.pulseS) / 34) ** 2));
        a += b * 0.95;
        scale += b * 0.4;
      }
      if (seg.kind === 'frontier' && !fx.reduced) {
        const b = Math.exp(-(((m - fs) / 0.12) ** 2)) * Math.sin(Math.PI * fs);
        a += b * 0.7;
        scale += b * 0.25;
      }
      a = a * e + (1 - e) * e * 2.2;
      scale *= easeOutBack(e);
      const size = S.cool.size * scale;
      if (seg.kind === 'into') {
        drawSprite(ctx, S.cool.c, x, y, size, a * (1 - m));
        drawSprite(ctx, S.gold.c, x, y, size, a * m);
      } else {
        drawSprite(ctx, S[seg.kind].c, x, y, size, a);
      }
    }
  }

  const fsSeg = fx.segs.find((s) => s.kind === 'frontier' && fs >= s.m0 && fs <= s.m1);
  if (fsSeg && !fx.reduced && entranceDone()) {
    const u = (fs - fsSeg.m0) / (fsSeg.m1 - fsSeg.m0);
    const env = Math.sin(Math.PI * fs);
    const x = lerp(fsSeg.x0, fsSeg.x1, u);
    const y = lerp(fsSeg.y0, fsSeg.y1, u);
    drawSprite(ctx, fx.sprites.glow.frontier, x, y, 34, env * 0.55);
    drawSprite(ctx, fx.sprites.spark, x, y, 9, env * 0.9);
  }

  if (pulseOn) {
    const p = pathPoint(fx.pulseS);
    if (p) {
      drawSprite(ctx, fx.sprites.glow.cool, p[0], p[1], 40, 0.6);
      drawSprite(ctx, fx.sprites.glow.white, p[0], p[1], 12, 0.9);
    }
  }
}

function drawCurrentRings(ctx, c) {
  const t = fx.t;
  const ringIn = easeOutCubic(clamp01((t - landTime(c.i) - 0.05) / 0.9));
  if (ringIn <= 0) return;
  const spinIn = (1 - ringIn) * 2.2;
  const gold = PAL.gold;

  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(t * 0.32 + spinIn);
  const R1 = c.rx * (1.21 + 0.015 * Math.sin(t * 1.4)) * (0.8 + 0.2 * ringIn);
  ctx.beginPath();
  hexPath(ctx, 0, 0, R1);
  ctx.setLineDash([26, 12]);
  ctx.lineDashOffset = -t * 22;
  ctx.lineWidth = 2.2;
  ctx.globalAlpha = 0.8 * ringIn;
  ctx.strokeStyle = rgba(gold.base, 1);
  ctx.shadowColor = rgba(gold.glow, 1);
  ctx.shadowBlur = 9;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(-t * 0.2 - spinIn * 0.7 + Math.PI / 6);
  const R2 = c.rx * 1.36 * (0.85 + 0.15 * ringIn);
  ctx.beginPath();
  hexPath(ctx, 0, 0, R2);
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.38 * ringIn;
  ctx.strokeStyle = rgba(gold.base, 1);
  ctx.stroke();
  ctx.restore();

  const rot = -t * 0.2 - spinIn * 0.7 + Math.PI / 6;
  const R2y = R2 * 0.8660254;
  for (let k = 0; k < 6; k++) {
    const [vx, vy] = hexVertex(k, R2, R2y);
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    const x = c.x + vx * cs - vy * sn;
    const y = c.y + vx * sn + vy * cs;
    const tw = 0.6 + 0.4 * Math.sin(t * 2.4 + k * 1.05);
    drawSprite(ctx, fx.sprites.chain.gold.c, x, y, fx.sprites.chain.gold.size * 1.15, ringIn * tw);
  }
}

function drawBack() {
  const ctx = fx.bctx;
  const dpr = fx.dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, fx.back.width, fx.back.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  const G = fx.sprites.glow;
  const t = fx.t;
  const cur = fx.cells[fx.currentIndex];

  if (cur && cur.landed && cur.vis) {
    const ringIn = easeOutCubic(clamp01((t - landTime(cur.i)) / 0.9));
    const breathe = fx.reduced ? 1 : 0.85 + 0.15 * Math.sin(t * 1.7);
    drawSprite(ctx, G.gold, cur.x, cur.y, cur.rx * 3.8, 0.6 * ringIn * breathe + fx.curFlash * 0.3);
  }
  for (const c of fx.cells) {
    if (!c.vis) continue;
    if (c.hover > 0.01 && c !== cur) {
      const g = c.state === 'beaten' ? G.cool : c.state === 'next' ? G.frontier : G.dim;
      drawSprite(ctx, g, c.x, c.y, c.rx * 2.9, 0.34 * c.hover);
    }
    if (fx.pulseS >= c.s0 - 30 && fx.pulseS <= c.s1 + 30 && c.state === 'beaten') {
      const mid = (c.s0 + c.s1) / 2;
      const b = 1 - Math.min(1, Math.abs(fx.pulseS - mid) / (c.rx + 30));
      drawSprite(ctx, G.cool, c.x, c.y, c.rx * 2.6, 0.32 * b);
    }
  }

  drawLattice(ctx);
  drawChain(ctx);
  if (cur && cur.landed && cur.vis) drawCurrentRings(ctx, cur);
  for (const ring of fx.rings) if (ring.layer === 'back') drawRing(ctx, ring);
  ctx.globalAlpha = 1;
}

function drawFront() {
  const ctx = fx.fctx;
  const dpr = fx.dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, fx.front.width, fx.front.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  const G = fx.sprites.glow;
  const cur = fx.cells[fx.currentIndex];

  if (cur && cur.vis && fx.curFlash > 0.01) {
    drawSprite(ctx, G.gold, cur.x, cur.y, cur.rx * 2.4, fx.curFlash * 0.5);
  }
  for (const ring of fx.rings) if (ring.layer === 'front') drawRing(ctx, ring);

  for (const p of fx.particles) {
    const c = fx.cells[p.cell];
    if (!c || !c.vis) continue;
    const e = p.age / p.life;
    const x = c.x + p.x;
    const y = c.y + p.y;
    if (p.kind === 'ember') {
      const env = Math.min(1, e * 6) * (1 - e) ** 1.2;
      const flick = 0.75 + 0.25 * Math.sin(fx.t * 13 + p.phase);
      drawSprite(ctx, G.gold, x, y, p.size * 9, env * 0.35 * flick);
      drawSprite(ctx, fx.sprites.spark, x, y, p.size * 3.2, env * flick);
    } else {
      const env = (1 - e) ** 1.4;
      const glow = p.pal === PAL.gold ? G.gold : G.cool;
      drawSprite(ctx, glow, x, y, p.size * 8, env * 0.45);
      drawSprite(ctx, fx.sprites.spark, x, y, p.size * 3, env);
    }
  }

  ctx.lineCap = 'round';
  for (const tw of fx.twinkles) {
    const c = fx.cells[tw.cell];
    if (!c || !c.vis) continue;
    const e = tw.age / tw.life;
    const env = Math.sin(Math.PI * e) ** 2;
    const x = c.x + tw.x;
    const y = c.y + tw.y;
    const s = tw.size * (0.6 + 0.4 * env);
    drawSprite(ctx, tw.pal === PAL.gold ? G.gold : G.cool, x, y, s * 3.4, env * 0.5);
    ctx.globalAlpha = env * 0.95;
    ctx.strokeStyle = rgba(tw.pal.base, 1);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x - s, y);
    ctx.lineTo(x + s, y);
    ctx.moveTo(x, y - s * 0.62);
    ctx.lineTo(x, y + s * 0.62);
    ctx.stroke();
    drawSprite(ctx, G.white, x, y, 7, env);
  }
  ctx.globalAlpha = 1;
}

/* ------------------------------------------------------------------ loop */

function frame(ts) {
  fx.raf = 0;
  if (!fx.running) return;
  const dt = fx.lastTs ? Math.min(0.05, (ts - fx.lastTs) / 1000) : 0;
  fx.lastTs = ts;
  if (!fx.reduced) fx.t += dt;
  if (fx.cells.length && fx.wrap.isConnected) {
    measure();
    buildChain();
    step(fx.reduced ? 0 : dt);
    drawBack();
    drawFront();
  }
  fx.raf = requestAnimationFrame(frame);
}

function start() {
  if (fx.running || document.hidden) return;
  fx.running = true;
  fx.lastTs = 0;
  fx.raf = requestAnimationFrame(frame);
}

function stop() {
  fx.running = false;
  if (fx.raf) cancelAnimationFrame(fx.raf);
  fx.raf = 0;
}

function syncRunState() {
  if (fx.modal?.classList.contains('active') && !document.hidden) start();
  else stop();
}

function ensureInit(grid) {
  if (fx.inited && fx.grid === grid) return true;
  const modal = grid.closest('.map-progression-overlay');
  const screen = grid.closest('.map-progression-screen');
  const wrap = grid.closest('.map-progression-grid-wrap');
  const back = screen?.querySelector('.map-progression-fx--back');
  const front = screen?.querySelector('.map-progression-fx--front');
  if (!modal || !wrap || !back || !front) return false;
  fx.modal = modal;
  fx.screen = screen;
  fx.grid = grid;
  fx.wrap = wrap;
  fx.back = back;
  fx.front = front;
  fx.bctx = back.getContext('2d');
  fx.fctx = front.getContext('2d');
  fx.w = fx.h = 0;
  fx.left = fx.top = NaN;

  if (!fx.inited) {
    new MutationObserver(syncRunState).observe(modal, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', syncRunState);
  }
  grid.addEventListener('pointerover', (e) => {
    const cell = e.target.closest?.('.map-progression-cell');
    fx.hoverIndex = cell ? fx.cells.findIndex((c) => c.el === cell) : -1;
  });
  grid.addEventListener('pointerleave', () => {
    fx.hoverIndex = -1;
  });
  fx.inited = true;
  return true;
}

/**
 * Rebind the FX layers to freshly built realm cells.
 * @param {HTMLElement} grid
 * @param {{ enter?: boolean }} [opts] play the linear build-out entrance
 */
export function syncMapProgressionFx(grid, { enter = false, playRealmCurrentSfx = false } = {}) {
  if (!grid || !ensureInit(grid)) return;
  fx.reduced = prefersReducedModalMotion();
  const playEnter = enter && !fx.reduced;
  fx.playRealmCurrentSfx = playRealmCurrentSfx && playEnter;
  fx.cells = Array.from(grid.querySelectorAll('.map-progression-cell'), (el, i) => ({
    el,
    hex: el.querySelector('.map-progression-hex'),
    state: el.dataset.state || 'locked',
    i,
    x: 0,
    y: 0,
    rx: 0,
    ry: 0,
    row: 0,
    s0: 0,
    s1: 0,
    hover: 0,
    vis: true,
    landed: !playEnter,
  }));
  const cur = fx.cells.findIndex((c) => c.state === 'current');
  fx.currentIndex = cur >= 0 ? cur : fx.cells.length;
  fx.hoverIndex = -1;
  fx.particles.length = 0;
  fx.rings.length = 0;
  fx.twinkles.length = 0;
  fx.pulseS = -1;
  fx.enterT = playEnter ? fx.t : -1e9;
  fx.pulseNext = fx.t + (playEnter ? 0.2 : 0.6);
  fx.nextRipple = fx.t + 0.4;
  fx.curFlash = 0;
  syncRunState();
}
