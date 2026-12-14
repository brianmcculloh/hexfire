/**
 * Story screen ("Chronicle of Hexalon") dressing: hex reliquary frames around
 * each chapter's art, glass text cards, glyph-split headers, the chapter chain,
 * and two FX canvases that frame the active reliquary (rings, honeycomb, aura,
 * themed particles, lightning, landing shockwaves).
 *
 * The markup in index.html stays the source of the story text; everything here
 * is decoration added once on init. The FX loop only runs while the story
 * modal is active and the tab is visible.
 */
import { assetUrl } from './assetUrl.js';
import { prefersReducedModalMotion } from './modal.js';
import { pulseMenuHexLattice } from './menuHexLattice.js';

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const CHAPTERS = [
  null,
  { glow: [70, 235, 130], core: [220, 255, 225], kind: 'firefly', rate: 7, lattice: 2 },
  { glow: [255, 104, 32], core: [255, 225, 175], kind: 'ember', rate: 15, lattice: 1, lightning: true },
  { glow: [70, 175, 255], core: [220, 242, 255], kind: 'bubble', rate: 9, lattice: 0 },
  { glow: [255, 190, 60], core: [255, 247, 210], kind: 'glint', rate: 6, lattice: 1 },
  { glow: [255, 58, 34], core: [255, 210, 175], kind: 'ember', rate: 24, lattice: 1, heat: true },
];

/** Reliquary entrance (storyRelIn) reaches full size here; FX land in sync. */
const LAND_S = 0.44;
const DPR_CAP = 1.5;
const LAT_R = 15;
const LAT_REACH = 1.8;
const MAX_PARTICLES = 220;
const SQ3 = Math.sqrt(3);
const HEX_UNIT = [[0, -1], [1, -0.5], [1, 0.5], [0, 1], [-1, 0.5], [-1, -0.5]];

let initDone = false;
let modal = null;
let container = null;
let panels = [];
let chainNodes = [];
let chainLinks = [];
let backCv = null;
let frontCv = null;
let bctx = null;
let fctx = null;

let running = false;
let raf = 0;
let lastNow = 0;
let simT = 0;
let chapter = 0;
let chapterT = -10;
let landed = true;
let dpr = 1;
let box = { x: 0, y: 0, w: 0, h: 0 };
let geo = null;
let artClient = { x: 0, y: 0 };
let latKey = '';
let latCanvas = null;
let scratch = null;
let sctx = null;
let measuredAt = -1;
let measureDirty = true;

let particles = [];
let shocks = [];
let bolts = [];
let flashes = [];
let spawnAcc = 0;
let nextBolt = 0;
let nextHeat = 0;
let nextTwinkle = 0;

const spriteCache = new Map();

const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const smooth = (t) => t * t * (3 - 2 * t);

/* ---------------------------------------------------------------- markup */

function hexPoints(scale, cx = 216.5, cy = 250, rx = 216.5, ry = 250) {
  return HEX_UNIT.map(([x, y]) => `${(cx + x * rx * scale).toFixed(1)},${(cy + y * ry * scale).toFixed(1)}`).join(' ');
}

function smallHex(cx, cy, r) {
  return HEX_UNIT.map(([x, y]) => `${(cx + x * r * (SQ3 / 2)).toFixed(1)},${(cy + y * r).toFixed(1)}`).join(' ');
}

function buildReliquary() {
  const el = document.createElement('div');
  el.className = 'story-reliquary';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    '<div class="srw-glow"></div><div class="srw-rays"></div><div class="srw-honey"></div><div class="srw-vignette"></div>';
  return el;
}

function buildFrame(n) {
  const verts = HEX_UNIT.map(([x, y]) => [216.5 + x * 216.5, 250 + y * 250]);
  const nodes = verts.map(([x, y], i) => `<polygon class="sr-node" style="--k:${i}" points="${smallHex(x, y, 10)}"/>`).join('');
  const ticks = verts
    .map(([x, y], i) => {
      const [x2, y2] = verts[(i + 1) % 6];
      const mx = (x + x2) / 2;
      const my = (y + y2) / 2;
      const ix = mx + (216.5 - mx) * 0.07;
      const iy = my + (250 - my) * 0.07;
      return `<line class="sr-tick" x1="${mx.toFixed(1)}" y1="${my.toFixed(1)}" x2="${ix.toFixed(1)}" y2="${iy.toFixed(1)}"/>`;
    })
    .join('');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'story-reliquary-frame');
  svg.setAttribute('viewBox', '-40 -40 513 580');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `
    <defs>
      <linearGradient id="srGrad${n}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="433" y2="500">
        <stop offset="0" class="sr-stop-hi"/>
        <stop offset="0.3" class="sr-stop-acc"/>
        <stop offset="0.52" class="sr-stop-deep"/>
        <stop offset="0.76" class="sr-stop-acc"/>
        <stop offset="1" class="sr-stop-hi"/>
        <animateTransform attributeName="gradientTransform" type="rotate" from="0 216.5 250" to="360 216.5 250" dur="10s" repeatCount="indefinite"/>
      </linearGradient>
      <filter id="srBlur${n}" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="9"/></filter>
    </defs>
    <polygon class="sr-glow" points="${hexPoints(1)}" filter="url(#srBlur${n})"/>
    <polygon class="sr-outer" points="${hexPoints(1.045)}"/>
    <polygon class="sr-rim" points="${hexPoints(1)}" stroke="url(#srGrad${n})"/>
    <polygon class="sr-inner" points="${hexPoints(0.94)}"/>
    <polygon class="sr-trace sr-trace--a" points="${hexPoints(1)}" pathLength="100"/>
    <polygon class="sr-trace sr-trace--b" points="${hexPoints(1)}" pathLength="100"/>
    ${ticks}
    ${nodes}`;
  return svg;
}

function buildCard() {
  const el = document.createElement('div');
  el.className = 'story-card';
  el.setAttribute('aria-hidden', 'true');
  const corner = (mod) =>
    `<svg class="story-card-corner story-card-corner--${mod}" viewBox="0 0 64 64">` +
    '<path class="scc-glow" d="M1 56 L1 27 L27 1 L56 1"/>' +
    '<path class="scc-line" d="M1 56 L1 27 L27 1 L56 1"/>' +
    `<polygon class="scc-node" points="${smallHex(14, 14, 5.5)}"/>` +
    '</svg>';
  el.innerHTML =
    '<div class="story-card-glass"></div>' +
    '<div class="story-card-honey"></div>' +
    '<div class="story-card-edge"></div>' +
    '<div class="story-card-scan"></div>' +
    corner('tl') +
    corner('br');
  return el;
}

function buildKicker(n) {
  const el = document.createElement('div');
  el.className = 'story-kicker';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    '<span class="story-kicker-hex">' +
    `<svg viewBox="0 0 40 46"><polygon class="skh-fill" points="${smallHex(20, 23, 21)}"/>` +
    `<polygon class="skh-ring" points="${smallHex(20, 23, 21)}"/></svg>` +
    `<span class="story-kicker-num">${ROMAN[n - 1]}</span></span>` +
    `<span class="story-kicker-label">Chapter ${ROMAN[n - 1]}</span>` +
    '<span class="story-kicker-rule"></span>';
  return el;
}

function buildDivider() {
  const el = document.createElement('div');
  el.className = 'story-divider';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    '<span class="story-divider-line"></span>' +
    `<svg class="story-divider-gem" viewBox="0 0 20 22"><polygon points="${smallHex(10, 11, 9)}"/></svg>` +
    '<span class="story-divider-line story-divider-line--r"></span>';
  return el;
}

function splitHeader(h) {
  const text = h.textContent.trim().replace(/\s+/g, ' ');
  h.setAttribute('aria-label', text);
  h.textContent = '';
  let i = 0;
  text.split(' ').forEach((word) => {
    const w = document.createElement('span');
    w.className = 'story-hw';
    w.setAttribute('aria-hidden', 'true');
    for (const ch of word) {
      const g = document.createElement('span');
      g.className = 'story-hg';
      g.textContent = ch;
      g.style.setProperty('--i', String(i++));
      w.append(g);
    }
    h.append(w);
  });
}

/** Reload story art through the shared asset cache-bust so it matches the map. */
function bustStoryImages(root) {
  root.querySelectorAll('img[src]').forEach((img) => {
    const raw = img.getAttribute('src') || '';
    const path = raw.split('#')[0].split('?')[0];
    if (!path.startsWith('assets/')) return;
    const next = assetUrl(path);
    if (raw !== next) img.setAttribute('src', next);
  });
}

function enhancePanel(panel, n) {
  const art = panel.querySelector('.story-image');
  if (art && !art.querySelector('.story-art')) {
    const wrap = document.createElement('div');
    wrap.className = 'story-art';
    while (art.firstChild) wrap.appendChild(art.firstChild);
    art.append(buildReliquary(), wrap, buildFrame(n));
  }
  const text = panel.querySelector('.story-text');
  if (text && !text.querySelector('.story-card')) {
    text.prepend(buildCard());
    const header = text.querySelector('.story-panel-header');
    if (header) {
      header.before(buildKicker(n));
      splitHeader(header);
      header.after(buildDivider());
    }
    text.querySelectorAll('.story-paragraph').forEach((p, k) => p.style.setProperty('--p', String(k)));
  }
}

function buildChain() {
  const el = document.createElement('div');
  el.className = 'story-chain';
  el.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 5; i++) {
    if (i) {
      const link = document.createElement('span');
      link.className = 'story-chain-link';
      link.innerHTML = '<span class="story-chain-fill"></span>';
      el.append(link);
      chainLinks.push(link);
    }
    const node = document.createElement('span');
    node.className = 'story-chain-node';
    node.innerHTML =
      `<svg viewBox="0 0 40 46"><polygon class="scn-fill" points="${smallHex(20, 23, 21)}"/>` +
      `<polygon class="scn-ring" points="${smallHex(20, 23, 21)}"/></svg>` +
      `<span class="story-chain-num">${ROMAN[i]}</span>`;
    el.append(node);
    chainNodes.push(node);
  }
  return el;
}

function syncChain() {
  chainNodes.forEach((node, i) => {
    node.classList.toggle('is-done', i + 1 < chapter);
    node.classList.toggle('is-current', i + 1 === chapter);
  });
  chainLinks.forEach((link, i) => link.classList.toggle('is-done', i + 2 <= chapter));
}

/* ---------------------------------------------------------------- sprites */

function glowSprite(rgb, core) {
  const key = `g${rgb}|${core}`;
  let c = spriteCache.get(key);
  if (c) return c;
  const s = 64;
  c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, `rgba(${core},1)`);
  gr.addColorStop(0.16, `rgba(${rgb},0.9)`);
  gr.addColorStop(0.42, `rgba(${rgb},0.3)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, s, s);
  spriteCache.set(key, c);
  return c;
}

function auraSprite(rgb) {
  const key = `a${rgb}`;
  let c = spriteCache.get(key);
  if (c) return c;
  const s = 128;
  c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, `rgba(${rgb},0.55)`);
  gr.addColorStop(0.35, `rgba(${rgb},0.24)`);
  gr.addColorStop(0.7, `rgba(${rgb},0.07)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, s, s);
  spriteCache.set(key, c);
  return c;
}

function starSprite(rgb, core) {
  const key = `s${rgb}|${core}`;
  let c = spriteCache.get(key);
  if (c) return c;
  const s = 64;
  const h = s / 2;
  c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  x.globalCompositeOperation = 'lighter';
  for (const [w, len, a] of [[5, 0.95, 0.35], [1.6, 1, 1]]) {
    for (const vertical of [true, false]) {
      const gr = vertical ? x.createLinearGradient(h, 0, h, s) : x.createLinearGradient(0, h, s, h);
      gr.addColorStop(0, `rgba(${rgb},0)`);
      gr.addColorStop(0.5, `rgba(${core},${a})`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      x.fillStyle = gr;
      if (vertical) x.fillRect(h - w / 2, h - h * len, w, s * len);
      else x.fillRect(h - h * len, h - w / 2, s * len, w);
    }
  }
  const dot = x.createRadialGradient(h, h, 0, h, h, h * 0.4);
  dot.addColorStop(0, `rgba(${core},1)`);
  dot.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = dot;
  x.fillRect(0, 0, s, s);
  spriteCache.set(key, c);
  return c;
}

function drawSprite(ctx, img, size, x, y, alpha) {
  if (alpha <= 0.004) return;
  ctx.globalAlpha = alpha > 1 ? 1 : alpha;
  ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
}

/* ---------------------------------------------------------------- geometry */

function hexPath(ctx, cx, cy, hw, hh, scale, rot = 0) {
  ctx.beginPath();
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  HEX_UNIT.forEach(([ux, uy], i) => {
    const px = ux * hw * scale;
    const py = uy * hh * scale;
    const x = cx + px * c - py * s;
    const y = cy + px * s + py * c;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
}

function hexPerimeterPoint(g, scale, p) {
  const f = ((p % 1) + 1) % 1 * 6;
  const i = Math.floor(f);
  const t = f - i;
  const [ax, ay] = HEX_UNIT[i];
  const [bx, by] = HEX_UNIT[(i + 1) % 6];
  return [g.cx + (ax + (bx - ax) * t) * g.hw * scale, g.cy + (ay + (by - ay) * t) * g.hh * scale];
}

/** Hex "radius" of a point relative to the reliquary: 1 on the rim. */
function hexNorm(dx, dy, g) {
  const x = Math.abs(dx) / g.hw;
  const y = Math.abs(dy) / g.hh;
  return Math.max(x, x * 0.5 + y);
}

/** Layout only moves on resize or chapter change, so re-read it sparingly. */
function measure() {
  if (geo && !measureDirty && simT - measuredAt < 0.5) return true;
  measureDirty = false;
  measuredAt = simT;
  const panel = panels[chapter - 1];
  const art = panel?.querySelector('.story-image');
  if (!art || !container) return false;
  const cr = container.getBoundingClientRect();
  const ar = art.getBoundingClientRect();
  if (!cr.width || !ar.width) return false;
  const k = container.clientWidth / cr.width;
  const w = ar.width * k;
  const h = ar.height * k;
  const x = (ar.left - cr.left) * k;
  const y = (ar.top - cr.top) * k;
  const m = Math.max(w, h) * 0.6;
  const bx = Math.round(x - m);
  const by = Math.round(y - m);
  const bw = Math.round(w + 2 * m);
  const bh = Math.round(h + 2 * m);
  const nextDpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
  if (bx !== box.x || by !== box.y || bw !== box.w || bh !== box.h || nextDpr !== dpr) {
    box = { x: bx, y: by, w: bw, h: bh };
    dpr = nextDpr;
    for (const cv of [backCv, frontCv]) {
      cv.style.left = `${bx}px`;
      cv.style.top = `${by}px`;
      cv.style.width = `${bw}px`;
      cv.style.height = `${bh}px`;
      cv.width = Math.max(1, Math.round(bw * dpr));
      cv.height = Math.max(1, Math.round(bh * dpr));
    }
  }
  geo = { cx: x + w / 2 - bx, cy: y + h / 2 - by, hw: w / 2, hh: h / 2 };
  artClient = { x: ar.left + ar.width / 2, y: ar.top + ar.height / 2 };
  const key = `${bw}x${bh}@${dpr}|${Math.round(geo.cx)},${Math.round(geo.cy)},${Math.round(geo.hw)}`;
  if (key !== latKey) buildLattice(key);
  return true;
}

/**
 * Bake the honeycomb halo once as an alpha mask (falloff included); each
 * frame only paints light into a scratch layer and keeps it where the mask is.
 */
function buildLattice(key) {
  latKey = key;
  const g = geo;
  latCanvas = latCanvas || document.createElement('canvas');
  scratch = scratch || document.createElement('canvas');
  latCanvas.width = scratch.width = backCv.width;
  latCanvas.height = scratch.height = backCv.height;
  sctx = scratch.getContext('2d');
  const lctx = latCanvas.getContext('2d');
  lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  lctx.strokeStyle = '#fff';
  lctx.lineWidth = 1.1;
  const r = LAT_R * 0.84;
  const step = LAT_R * SQ3;
  const rows = Math.ceil((g.hh * LAT_REACH) / (LAT_R * 1.5)) + 1;
  const cols = Math.ceil((g.hw * LAT_REACH * 1.2) / step) + 1;
  for (let row = -rows; row <= rows; row++) {
    for (let q = -cols; q <= cols; q++) {
      const dx = q * step + (row & 1 ? step / 2 : 0);
      const dy = row * LAT_R * 1.5;
      const n = hexNorm(dx, dy, g);
      if (n < 1.04 || n > LAT_REACH) continue;
      lctx.globalAlpha = Math.pow(1 - (n - 1) / (LAT_REACH - 1), 1.5);
      lctx.beginPath();
      HEX_UNIT.forEach(([ux, uy], i) => {
        const px = g.cx + dx + ux * r * (SQ3 / 2);
        const py = g.cy + dy + uy * r;
        if (i) lctx.lineTo(px, py);
        else lctx.moveTo(px, py);
      });
      lctx.closePath();
      lctx.stroke();
    }
  }
}

function ringLight(ctx, g, radius, band, rgb, alpha) {
  if (alpha <= 0.004 || radius <= 0) return;
  const inner = Math.max(0, radius - band);
  const gr = ctx.createRadialGradient(g.cx, g.cy, inner, g.cx, g.cy, radius + band);
  gr.addColorStop(0, `rgba(${rgb},0)`);
  gr.addColorStop((radius - inner) / (radius + band - inner), `rgba(${rgb},${Math.min(1, alpha).toFixed(3)})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = gr;
  ctx.fillRect(g.cx - radius - band, g.cy - radius - band, (radius + band) * 2, (radius + band) * 2);
}

/* ---------------------------------------------------------------- spawning */

function spawnParticle(th, g) {
  const p = { born: simT, kind: th.kind, rgb: th.glow, core: th.core, seed: Math.random() * 6.283 };
  switch (th.kind) {
    case 'firefly':
      p.x = g.cx + rand(-1.2, 1.2) * g.hw;
      p.y = g.cy + rand(-0.7, 1.0) * g.hh;
      p.vx = rand(-9, 9);
      p.vy = rand(-16, -4);
      p.life = rand(3.2, 6);
      p.size = rand(12, 22);
      break;
    case 'ember':
      p.x = g.cx + rand(-1, 1) * g.hw * 0.95;
      p.y = g.cy + g.hh * rand(0.35, 1.05);
      p.vx = rand(-14, 14);
      p.vy = -rand(36, th.heat ? 95 : 75);
      p.life = rand(1.6, 3.1);
      p.size = rand(6, th.heat ? 15 : 12);
      break;
    case 'bubble':
      p.x = g.cx + rand(-0.8, 0.8) * g.hw;
      p.y = g.cy + g.hh * rand(0.15, 0.95);
      p.vx = 0;
      p.vy = -rand(18, 42);
      p.life = rand(2.4, 4.4);
      p.size = rand(2.2, 6.5);
      break;
    default:
      p.x = g.cx + rand(-1.25, 1.25) * g.hw;
      p.y = g.cy + rand(-1.15, 1.15) * g.hh;
      p.vx = 0;
      p.vy = -rand(3, 9);
      p.life = rand(1.1, 2);
      p.size = rand(16, 30);
  }
  return p;
}

function burstSparks(th, g, count, fromScale = 1, speed = [140, 330]) {
  for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
    const [x, y] = hexPerimeterPoint(g, fromScale, Math.random());
    const a = Math.atan2(y - g.cy, x - g.cx) + rand(-0.25, 0.25);
    const v = rand(speed[0], speed[1]);
    particles.push({
      kind: 'spark',
      born: simT,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: rand(0.55, 1.1),
      size: rand(7, 12),
      rgb: th.glow,
      core: th.core,
      seed: 0,
    });
  }
}

function makeBolt(g) {
  const x0 = g.cx + rand(-0.75, 0.75) * g.hw;
  const y0 = g.cy - g.hh * rand(1.15, 1.4);
  const x1 = g.cx + rand(-0.45, 0.45) * g.hw;
  const y1 = g.cy + rand(0.05, 0.55) * g.hh;
  let pts = [[x0, y0], [x1, y1]];
  let off = Math.hypot(x1 - x0, y1 - y0) * 0.2;
  for (let level = 0; level < 6; level++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const o = rand(-off, off);
      next.push([(ax + bx) / 2 + (-(by - ay) / len) * o, (ay + by) / 2 + ((bx - ax) / len) * o], pts[i]);
    }
    pts = next;
    off *= 0.52;
  }
  const branches = [];
  const nb = 1 + ((Math.random() * 2) | 0);
  for (let b = 0; b < nb; b++) {
    const from = pts[Math.floor(rand(0.25, 0.7) * pts.length)];
    const ang = Math.atan2(y1 - y0, x1 - x0) + rand(0.5, 1.1) * (Math.random() < 0.5 ? -1 : 1);
    const len = g.hh * rand(0.25, 0.45);
    const br = [from];
    let [bx, by] = from;
    for (let s = 1; s <= 8; s++) {
      bx += Math.cos(ang) * (len / 8) + rand(-6, 6);
      by += Math.sin(ang) * (len / 8) + rand(-6, 6);
      br.push([bx, by]);
    }
    branches.push(br);
  }
  return { born: simT, life: 0.46, pts, branches, end: [x1, y1] };
}

/* ---------------------------------------------------------------- update */

function onLand(th, g) {
  shocks.push({ born: simT, life: 1.0, rgb: th.glow, from: 1, to: 1.75, w: 3.2 });
  shocks.push({ born: simT + 0.12, life: 1.2, rgb: th.core, from: 1, to: 2.05, w: 1.6 });
  flashes.push({ born: simT, life: 0.6, x: g.cx, y: g.cy, size: g.hw * 3.2, rgb: th.glow, core: th.core, a: 0.75 });
  burstSparks(th, g, 30);
  pulseMenuHexLattice(artClient.x, artClient.y, { palette: th.lattice, strength: 1.6, reach: 5, runners: 6 });
  nextBolt = simT + 0.5;
  nextHeat = simT + 2.2;
}

function update(dt, th, g, intro) {
  spawnAcc += dt * th.rate * (0.25 + 0.75 * intro);
  while (spawnAcc >= 1) {
    spawnAcc -= 1;
    if (particles.length < MAX_PARTICLES) particles.push(spawnParticle(th, g));
  }

  if (landed && th.lightning && simT >= nextBolt) {
    const bolt = makeBolt(g);
    bolts.push(bolt);
    flashes.push({ born: simT, life: 0.35, x: bolt.end[0], y: bolt.end[1], size: g.hw * 1.4, rgb: [150, 190, 255], core: [255, 255, 255], a: 0.85 });
    flashes.push({ born: simT, life: 0.3, x: g.cx, y: g.cy, size: g.hw * 2.6, rgb: [120, 160, 255], core: [210, 225, 255], a: 0.3 });
    for (let i = 0; i < 10 && particles.length < MAX_PARTICLES; i++) {
      const a = rand(-Math.PI, 0);
      const v = rand(60, 200);
      particles.push({
        kind: 'spark',
        born: simT,
        x: bolt.end[0],
        y: bolt.end[1],
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: rand(0.35, 0.7),
        size: rand(5, 9),
        rgb: [140, 185, 255],
        core: [255, 255, 255],
        seed: 0,
      });
    }
    nextBolt = simT + rand(1.6, 3.6);
  }

  if (landed && th.heat && simT >= nextHeat) {
    shocks.push({ born: simT, life: 1.3, rgb: th.glow, from: 0.98, to: 1.6, w: 4 });
    flashes.push({ born: simT, life: 0.8, x: g.cx, y: g.cy + g.hh * 0.2, size: g.hw * 2.8, rgb: th.glow, core: [255, 150, 90], a: 0.45 });
    burstSparks(th, g, 14, 0.96, [70, 170]);
    nextHeat = simT + rand(2.4, 3.4);
  }

  if (landed && simT >= nextTwinkle) {
    const v = HEX_UNIT[(Math.random() * 6) | 0];
    particles.push({
      kind: 'glint',
      born: simT,
      x: g.cx + v[0] * g.hw,
      y: g.cy + v[1] * g.hh,
      vx: 0,
      vy: 0,
      life: rand(0.7, 1.1),
      size: rand(30, 46),
      rgb: th.glow,
      core: th.core,
      seed: 0,
    });
    nextTwinkle = simT + rand(0.6, 1.4);
  }

  for (const p of particles) {
    const age = simT - p.born;
    if (p.kind === 'spark') {
      const drag = Math.pow(0.12, dt);
      p.vx *= drag;
      p.vy = p.vy * drag + 60 * dt;
    } else if (p.kind === 'firefly') {
      p.vx += Math.sin(age * 1.7 + p.seed) * 14 * dt;
      p.vy += Math.cos(age * 1.3 + p.seed) * 8 * dt;
    } else if (p.kind === 'bubble') {
      p.x += Math.sin(age * 3.2 + p.seed) * 14 * dt;
    } else if (p.kind === 'ember') {
      p.vx += Math.sin(age * 2.6 + p.seed) * 22 * dt;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  particles = particles.filter((p) => simT - p.born < p.life && !(p.die && simT >= p.die));
  shocks = shocks.filter((s) => simT - s.born < s.life);
  bolts = bolts.filter((b) => simT - b.born < b.life);
  flashes = flashes.filter((f) => simT - f.born < f.life);
}

/* ---------------------------------------------------------------- drawing */

function beginCtx(ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
}

function drawBack(th, g, intro, et) {
  const ctx = bctx;
  beginCtx(ctx);
  const rgb = th.glow;
  const landT = et - LAND_S;
  const landBoost = landT > 0 ? Math.max(0, 1 - landT / 0.9) : 0;

  const breathe = 0.82 + 0.18 * Math.sin(simT * 1.25);
  drawSprite(ctx, auraSprite(rgb), g.hw * 4.2, g.cx, g.cy, (0.62 * breathe + 0.5 * landBoost) * intro);

  // Honeycomb halo: a steady base, two outward light waves, and the landing shock.
  if (latCanvas && sctx) {
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
    sctx.globalAlpha = 1;
    sctx.clearRect(0, 0, scratch.width, scratch.height);
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.globalCompositeOperation = 'lighter';
    sctx.fillStyle = `rgba(${rgb},${(0.2 * intro * breathe).toFixed(3)})`;
    sctx.fillRect(0, 0, box.w, box.h);
    const span = g.hh * (LAT_REACH - 0.95);
    for (let k = 0; k < 2; k++) {
      const p = (simT / 3.4 + k / 2) % 1;
      ringLight(sctx, g, g.hh * 1.02 + span * p, 34, rgb, 0.75 * intro * Math.sin(Math.PI * p));
    }
    if (landT > 0 && landBoost > 0) {
      ringLight(sctx, g, g.hh * (1 + landT * 1.4), 46, th.core, 1.2 * landBoost);
    }
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalCompositeOperation = 'destination-in';
    sctx.drawImage(latCanvas, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(scratch, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Dashed marching ring and a slowly turning outer ring with lit vertices.
  ctx.setLineDash([16, 12]);
  ctx.lineDashOffset = -simT * 26;
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = `rgb(${rgb})`;
  ctx.globalAlpha = 0.55 * intro;
  hexPath(ctx, g.cx, g.cy, g.hw, g.hh, 1.12);
  ctx.stroke();
  ctx.setLineDash([]);

  const rot = simT * 0.09;
  ctx.lineWidth = 1;
  ctx.strokeStyle = `rgb(${th.core})`;
  ctx.globalAlpha = 0.26 * intro;
  hexPath(ctx, g.cx, g.cy, g.hw, g.hh, 1.27, rot);
  ctx.stroke();
  const node = glowSprite(rgb, th.core);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  HEX_UNIT.forEach(([ux, uy], i) => {
    const px = ux * g.hw * 1.27;
    const py = uy * g.hh * 1.27;
    const beat = 0.6 + 0.4 * Math.sin(simT * 2.4 + i * 1.05);
    drawSprite(ctx, node, 22, g.cx + px * c - py * s, g.cy + px * s + py * c, beat * 0.9 * intro);
  });

  // Comets chasing each other round the dashed ring.
  for (let k = 0; k < 2; k++) {
    const head = simT * 0.075 + k * 0.5;
    for (let i = 0; i < 14; i++) {
      const [x, y] = hexPerimeterPoint(g, 1.12, head - i * 0.0045);
      drawSprite(ctx, node, 26 - i * 1.4, x, y, (1 - i / 14) * 0.85 * intro);
    }
  }

  for (const sh of shocks) {
    const t = (simT - sh.born) / sh.life;
    if (t < 0) continue;
    const sc = sh.from + (sh.to - sh.from) * easeOut(t);
    const a = Math.pow(1 - t, 2);
    ctx.strokeStyle = `rgb(${sh.rgb})`;
    ctx.lineWidth = sh.w * 3.5;
    ctx.globalAlpha = a * 0.22;
    hexPath(ctx, g.cx, g.cy, g.hw, g.hh, sc);
    ctx.stroke();
    ctx.lineWidth = sh.w * (1 - t * 0.6);
    ctx.globalAlpha = a * 0.9;
    ctx.stroke();
  }
}

function drawBolt(ctx, pts, width, alpha, color) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

function drawFront(th, g) {
  const ctx = fctx;
  beginCtx(ctx);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const f of flashes) {
    const t = (simT - f.born) / f.life;
    drawSprite(ctx, glowSprite(f.rgb, f.core), f.size * (0.8 + 0.3 * t), f.x, f.y, f.a * Math.pow(1 - t, 1.6));
  }

  for (const b of bolts) {
    const t = (simT - b.born) / b.life;
    const flick = t < 0.12 ? 1 : t < 0.2 ? 0.25 : t < 0.32 ? 0.9 : (1 - t) * 0.9;
    drawBolt(ctx, b.pts, 9, 0.18 * flick, 'rgb(110,150,255)');
    drawBolt(ctx, b.pts, 3.2, 0.55 * flick, 'rgb(170,205,255)');
    drawBolt(ctx, b.pts, 1.3, flick, 'rgb(255,255,255)');
    for (const br of b.branches) {
      drawBolt(ctx, br, 4, 0.2 * flick, 'rgb(120,160,255)');
      drawBolt(ctx, br, 1, 0.75 * flick, 'rgb(225,235,255)');
    }
  }

  for (const p of particles) {
    const age = simT - p.born;
    const u = age / p.life;
    const env = Math.pow(Math.sin(Math.PI * clamp01(u)), 0.7) * (p.die ? clamp01((p.die - simT) / 0.5) : 1);
    switch (p.kind) {
      case 'firefly': {
        const blink = 0.45 + 0.55 * Math.max(0, Math.sin(age * 2.3 + p.seed * 3));
        drawSprite(ctx, glowSprite(p.rgb, p.core), p.size * 1.6, p.x, p.y, env * blink * 0.55);
        drawSprite(ctx, glowSprite(p.rgb, p.core), p.size * 0.45, p.x, p.y, env * blink);
        break;
      }
      case 'ember': {
        const flick = 0.7 + 0.3 * Math.sin(age * 14 + p.seed * 5);
        drawSprite(ctx, glowSprite(p.rgb, p.core), p.size * 1.8, p.x, p.y, env * flick * 0.85);
        break;
      }
      case 'bubble': {
        ctx.globalAlpha = env * 0.75;
        ctx.strokeStyle = `rgb(${p.core})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
        drawSprite(ctx, glowSprite(p.rgb, p.core), p.size * 4.5, p.x, p.y, env * 0.35);
        drawSprite(ctx, glowSprite(p.rgb, p.core), p.size * 1.2, p.x - p.size * 0.35, p.y - p.size * 0.35, env * 0.9);
        break;
      }
      case 'glint': {
        const tw = Math.sin(Math.PI * clamp01(u));
        drawSprite(ctx, starSprite(p.rgb, p.core), p.size * (0.4 + 0.6 * tw), p.x, p.y, tw);
        break;
      }
      case 'spark': {
        const a = 1 - u;
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = `rgb(${p.core})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        drawSprite(ctx, glowSprite(p.rgb, p.core), p.size * 1.6, p.x, p.y, a * 0.8);
        break;
      }
      default:
        break;
    }
  }
}

/* ---------------------------------------------------------------- loop */

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 1 / 60;
  lastNow = now;
  simT += dt;
  const th = CHAPTERS[chapter];
  if (!th || !measure()) return;
  const g = geo;
  const et = simT - chapterT;
  if (!landed && et >= LAND_S) {
    landed = true;
    onLand(th, g);
  }
  const intro = smooth(clamp01((et - LAND_S + 0.15) / 0.7));
  update(dt, th, g, intro);
  drawBack(th, g, intro, et);
  drawFront(th, g);
}

function setRunning(on) {
  if (on === running) return;
  running = on;
  backCv?.classList.toggle('is-live', on);
  frontCv?.classList.toggle('is-live', on);
  if (on) {
    lastNow = 0;
    raf = requestAnimationFrame(frame);
  } else {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

let wasActive = false;

function sync() {
  const active = !!modal?.classList.contains('active');
  if (wasActive && !active) {
    chapter = 0;
    particles = [];
    shocks = [];
    bolts = [];
    flashes = [];
  }
  wasActive = active;
  if (active && chapter === 0) {
    const shown = panels.findIndex((p) => p?.matches('.story-panel-visible, .story-panel-fade-in'));
    if (shown >= 0) {
      chapter = shown + 1;
      chapterT = simT;
      landed = false;
      syncChain();
    }
  }
  setRunning(active && !document.hidden && !prefersReducedModalMotion() && chapter > 0);
}

/* ---------------------------------------------------------------- api */

/** Dress the story panels once; safe to call again. */
export function initStoryChronicle() {
  if (initDone) return;
  modal = document.getElementById('storyScreenModal');
  container = modal?.querySelector('.story-screen-container') || null;
  if (!modal || !container) return;
  initDone = true;
  bustStoryImages(modal);

  panels = [1, 2, 3, 4, 5].map((n) => document.getElementById(`storyPanel${n}`));
  panels.forEach((panel, i) => panel && enhancePanel(panel, i + 1));

  backCv = document.createElement('canvas');
  backCv.className = 'story-fx story-fx--back';
  backCv.setAttribute('aria-hidden', 'true');
  frontCv = document.createElement('canvas');
  frontCv.className = 'story-fx story-fx--front';
  frontCv.setAttribute('aria-hidden', 'true');
  bctx = backCv.getContext('2d');
  fctx = frontCv.getContext('2d');
  container.prepend(backCv);
  const skip = container.querySelector('.story-skip-btn');
  container.insertBefore(frontCv, skip || null);
  container.insertBefore(buildChain(), skip || null);

  new MutationObserver(sync).observe(modal, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('resize', () => {
    measureDirty = true;
  });
}

/**
 * Point the chronicle at a chapter (1–5): lights the chapter chain and replays
 * the reliquary landing FX in that chapter's colours.
 * @param {number} n
 */
export function setStoryChronicleChapter(n) {
  if (!initDone || n < 1 || n > 5) return;
  const changed = n !== chapter;
  chapter = n;
  syncChain();
  measureDirty = true;
  if (changed) {
    chapterT = simT;
    landed = false;
    spawnAcc = 0;
    for (const p of particles) if (!p.die) p.die = simT + 0.5;
    shocks = [];
    bolts = [];
  }
  sync();
}
