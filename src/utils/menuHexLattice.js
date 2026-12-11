/**
 * Menu backdrop "screensaver": glass hex snakes crawling a hidden lattice,
 * painted between the splash art and the firelight.
 *
 * Each new cell rolls over the shared edge of the previous one and lands in
 * place; cells never move after landing, they only dim and contract with age,
 * so every snake trails off into nothing. The lattice itself only shows where
 * something lights it: snake bodies, landing ripples, firelight from below,
 * a slow sweeping sheen, and sparks that run along its edges.
 *
 * Only ticks while a menu backdrop (splash or story) is active and the tab is visible; the
 * simulation clock freezes in between so it resumes exactly where it was.
 */

const SQRT3 = Math.sqrt(3);
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** Axial neighbor offsets; direction i points at -60*i degrees on screen. */
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
/** Lattice vertices alternate between two edge fans (pointy-top hexes, edge length = R). */
const VERTEX_EDGES = [[30, 150, 270], [90, 210, 330]].map((fan) => fan.map((d) => d * DEG));

const PALETTES = [
  { base: [226, 240, 255], glow: [130, 195, 255] }, // frost
  { base: [255, 236, 216], glow: [255, 150, 80] }, // ember
  { base: [214, 250, 246], glow: [90, 225, 215] }, // tide
  { base: [236, 230, 255], glow: [170, 145, 255] }, // aether
];

const FLIP_DUR = 0.95;
const SETTLE_DUR = 0.5;
const RIPPLE_DUR = 1.3;
const HEAD_FADE_DUR = 1.4;
const MAX_DT = 0.05;

const CELL_ALPHA = 0.72;
const SPINE_ALPHA = 0.3;
const LATTICE_ALPHA = 0.15;

let modal = null;
let canvas = null;
let ctx = null;
let scratch = null;
let sctx = null;
let lattice = null;
let initDone = false;
let running = false;
let needsLayout = true;
let rafId = 0;
let lastTs = 0;
let simT = 0;

let cssW = 0;
let cssH = 0;
let pxW = 0;
let pxH = 0;
let dpr = 1;
let R = 30;

/** @type {{q:number,r:number,x:number,y:number,inside:boolean}[]} */
let cells = [];
const cellIndex = new Map();
let snakes = [];
let ripples = [];
let runners = [];
let twinkles = [];
let nextSpawnAt = 0;
let twinkleCredit = 0;
/** @type {{cell:{canvas:HTMLCanvasElement,size:number},ring:{canvas:HTMLCanvasElement,size:number},glow:HTMLCanvasElement,reveal:HTMLCanvasElement}[]} */
let sprites = [];
let sparkSprite = null;

const keyOf = (q, r) => `${q},${r}`;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const rand = (a, b) => a + Math.random() * (b - a);
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
  const c1 = 1.1;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function makeCanvas(w, h, scale = dpr) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * scale));
  c.height = Math.max(1, Math.ceil(h * scale));
  const x = c.getContext('2d');
  x.scale(scale, scale);
  return [c, x];
}

/** Appends a pointy-top hex subpath centered at (cx, cy), optionally with rounded corners. */
function addHexPath(c, cx, cy, radius, cornerR = 0) {
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const a = (-90 + 60 * k) * DEG;
    pts.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
  }
  if (!cornerR) {
    c.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < 6; k++) c.lineTo(pts[k][0], pts[k][1]);
    c.closePath();
    return;
  }
  c.moveTo((pts[5][0] + pts[0][0]) / 2, (pts[5][1] + pts[0][1]) / 2);
  for (let k = 0; k < 6; k++) {
    const p = pts[k];
    const n = pts[(k + 1) % 6];
    c.arcTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2, cornerR);
  }
  c.closePath();
}

function bakeRadial(color, stops, size = 128) {
  const [c, x] = makeCanvas(size, size, 1);
  const h = size / 2;
  const g = x.createRadialGradient(h, h, 0, h, h, h);
  for (const [at, a] of stops) g.addColorStop(at, rgba(color, a));
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  return c;
}

/** Glass cell: rim-lit fill, bloomed outline, sheen, inner facet, glinting corners. */
function bakeCell(pal) {
  const pad = R * 0.6;
  const size = 2 * (R + pad);
  const [c, x] = makeCanvas(size, size);
  x.translate(size / 2, size / 2);
  const body = R * 0.9;
  const corner = R * 0.14;

  x.beginPath();
  addHexPath(x, 0, 0, body, corner);
  const fill = x.createRadialGradient(0, 0, 0, 0, 0, body);
  fill.addColorStop(0, rgba(pal.glow, 0.012));
  fill.addColorStop(0.55, rgba(pal.glow, 0.04));
  fill.addColorStop(1, rgba(pal.base, 0.14));
  x.fillStyle = fill;
  x.fill();

  x.save();
  x.clip();
  const sheen = x.createLinearGradient(-body * 0.6, -body, body * 0.2, body * 0.1);
  sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = sheen;
  x.fillRect(-body, -body, body * 2, body * 2);
  x.restore();

  x.shadowColor = rgba(pal.glow, 0.95);
  x.shadowBlur = R * 0.45 * dpr;
  x.strokeStyle = rgba(pal.base, 0.7);
  x.lineWidth = 1.6;
  x.stroke();
  x.shadowBlur = R * 0.16 * dpr;
  x.stroke();
  x.shadowBlur = 0;
  x.shadowColor = 'transparent';
  x.strokeStyle = 'rgba(255,255,255,0.85)';
  x.lineWidth = 0.9;
  x.stroke();

  const inner = body * 0.56;
  x.beginPath();
  addHexPath(x, 0, 0, inner, corner * 0.6);
  x.strokeStyle = rgba(pal.base, 0.22);
  x.lineWidth = 0.8;
  x.stroke();

  x.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (-90 + 60 * k) * DEG;
    x.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    x.lineTo(Math.cos(a) * (body - corner), Math.sin(a) * (body - corner));
  }
  x.strokeStyle = rgba(pal.base, 0.08);
  x.lineWidth = 0.7;
  x.stroke();

  x.shadowColor = rgba(pal.glow, 1);
  x.shadowBlur = 5 * dpr;
  x.fillStyle = 'rgba(255,255,255,0.9)';
  x.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (-90 + 60 * k) * DEG;
    const px = Math.cos(a) * (body - corner * 0.45);
    const py = Math.sin(a) * (body - corner * 0.45);
    x.moveTo(px + 1.25, py);
    x.arc(px, py, 1.25, 0, TAU);
  }
  x.fill();
  return { canvas: c, size };
}

function bakeRing(pal) {
  const pad = R * 0.45;
  const size = 2 * (R + pad);
  const [c, x] = makeCanvas(size, size);
  x.translate(size / 2, size / 2);
  x.beginPath();
  addHexPath(x, 0, 0, R * 0.9, R * 0.14);
  x.shadowColor = rgba(pal.glow, 1);
  x.shadowBlur = R * 0.35 * dpr;
  x.strokeStyle = rgba(pal.base, 0.8);
  x.lineWidth = 1.3;
  x.stroke();
  x.shadowBlur = 0;
  x.strokeStyle = 'rgba(255,255,255,0.6)';
  x.lineWidth = 0.7;
  x.stroke();
  return { canvas: c, size };
}

function bakeSprites() {
  sprites = PALETTES.map((pal) => ({
    cell: bakeCell(pal),
    ring: bakeRing(pal),
    glow: bakeRadial(pal.glow, [[0, 1], [0.22, 0.5], [0.55, 0.14], [1, 0]]),
    reveal: bakeRadial(mix(pal.base, pal.glow, 0.45), [[0, 1], [0.45, 0.42], [0.75, 0.12], [1, 0]]),
  }));
  sparkSprite = bakeRadial([255, 255, 255], [[0, 1], [0.3, 0.6], [0.65, 0.12], [1, 0]], 64);
}

function buildLattice() {
  cells = [];
  cellIndex.clear();
  const rSpan = Math.ceil((cssH / 2 + 2 * R) / (1.5 * R));
  const qSpan = Math.ceil((cssW / 2 + 2 * R) / (SQRT3 * R));
  const edge = R * 0.75;
  for (let r = -rSpan; r <= rSpan; r++) {
    for (let q = Math.floor(-r / 2 - qSpan); q <= Math.ceil(-r / 2 + qSpan); q++) {
      const x = cssW / 2 + R * SQRT3 * (q + r / 2);
      const y = cssH / 2 + R * 1.5 * r;
      if (x < -2 * R || x > cssW + 2 * R || y < -2 * R || y > cssH + 2 * R) continue;
      const inside = x > edge && x < cssW - edge && y > edge && y < cssH - edge;
      const cell = { q, r, x, y, inside };
      cells.push(cell);
      cellIndex.set(keyOf(q, r), cell);
    }
  }

  lattice = document.createElement('canvas');
  lattice.width = pxW;
  lattice.height = pxH;
  const lx = lattice.getContext('2d');
  lx.scale(dpr, dpr);
  lx.beginPath();
  for (const c of cells) addHexPath(lx, c.x, c.y, R);
  lx.strokeStyle = '#fff';
  lx.lineWidth = 0.8;
  lx.stroke();
  lx.beginPath();
  for (const c of cells) {
    for (let k = 0; k < 2; k++) {
      const a = (-90 + 60 * k) * DEG;
      const px = c.x + Math.cos(a) * R;
      const py = c.y + Math.sin(a) * R;
      lx.moveTo(px + 1.4, py);
      lx.arc(px, py, 1.4, 0, TAU);
    }
  }
  lx.fillStyle = '#fff';
  lx.fill();
}

function layout() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const nextDpr = Math.min(2, window.devicePixelRatio || 1);
  needsLayout = false;
  if (w === cssW && h === cssH && nextDpr === dpr && lattice) return;

  cssW = w;
  cssH = h;
  dpr = nextDpr;
  pxW = Math.round(w * dpr);
  pxH = Math.round(h * dpr);
  canvas.width = pxW;
  canvas.height = pxH;
  scratch = document.createElement('canvas');
  scratch.width = pxW;
  scratch.height = pxH;
  sctx = scratch.getContext('2d');
  R = Math.max(22, Math.min(42, Math.hypot(w, h) / 50));

  bakeSprites();
  buildLattice();
  snakes = [];
  ripples = [];
  runners = [];
  twinkles = [];
  nextSpawnAt = simT + 0.3;
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------

function cellAlpha(cell, snake) {
  const age = simT - cell.born;
  if (age < 0) return 0;
  const left = 1 - age / snake.cellLife;
  return left > 0 ? Math.pow(left, 1.3) : 0;
}

function occupancy(target, self) {
  let own = 0;
  let other = 0;
  for (const s of snakes) {
    for (const c of s.cells) {
      if (c.q !== target.q || c.r !== target.r) continue;
      const a = cellAlpha(c, s);
      if (s === self) own = Math.max(own, a);
      else other = Math.max(other, a);
    }
  }
  return { own, other };
}

function inMenuPanel(x, y) {
  return Math.abs(x / cssW - 0.5) < 0.17 && Math.abs(y / cssH - 0.5) < 0.32;
}

function addCell(snake, target, dir, crossing) {
  const cell = {
    q: target.q,
    r: target.r,
    x: target.x,
    y: target.y,
    born: simT,
    landed: false,
    crossing,
    rooted: dir < 0,
  };
  if (dir >= 0) {
    const back = (dir + 3) % 6;
    const phi = -60 * back * DEG;
    const apothem = (R * SQRT3) / 2;
    cell.hinge = phi;
    cell.mx = target.x + Math.cos(phi) * apothem;
    cell.my = target.y + Math.sin(phi) * apothem;
    const parent = snake.cells[snake.cells.length - 1];
    cell.px = parent.x;
    cell.py = parent.y;
  }
  snake.cells.push(cell);
}

function spawnSnake() {
  const used = PALETTES.map((_, i) => snakes.filter((s) => s.palIdx === i && !s.ended).length);
  const least = Math.min(...used);
  const options = used.map((n, i) => (n === least ? i : -1)).filter((i) => i >= 0);
  const palIdx = options[(Math.random() * options.length) | 0];

  let pick = null;
  const minDist = R * 5;
  for (let attempt = 0; attempt < 50 && !pick; attempt++) {
    const c = cells[(Math.random() * cells.length) | 0];
    if (!c.inside || (attempt < 35 && inMenuPanel(c.x, c.y))) continue;
    let clear = true;
    for (const s of snakes) {
      for (const sc of s.cells) {
        if (Math.hypot(sc.x - c.x, sc.y - c.y) < minDist && cellAlpha(sc, s) > 0.05) {
          clear = false;
          break;
        }
      }
      if (!clear) break;
    }
    if (clear) pick = c;
  }
  if (!pick) return;

  const stepEvery = rand(1.05, 1.5);
  const snake = {
    palIdx,
    cells: [],
    dir: (Math.random() * 6) | 0,
    stepEvery,
    cellLife: stepEvery * rand(13, 21),
    stepsLeft: (rand(30, 80)) | 0,
    nextStepAt: simT + stepEvery,
    ended: false,
    endT: 0,
  };
  addCell(snake, pick, -1, false);
  snakes.push(snake);
}

function stepSnake(s) {
  const head = s.cells[s.cells.length - 1];
  const choices = [];
  let total = 0;
  for (let i = 0; i < 6; i++) {
    const turn = (i - s.dir + 6) % 6;
    if (turn === 3) continue;
    const target = cellIndex.get(keyOf(head.q + DIRS[i][0], head.r + DIRS[i][1]));
    if (!target || !target.inside) continue;
    let w = turn === 0 ? 1 : turn === 1 || turn === 5 ? 1.3 : 0.45;
    const occ = occupancy(target, s);
    if (occ.own > 0.04) w *= 0.06;
    if (occ.other > 0.04) w *= 0.75;
    if (inMenuPanel(target.x, target.y)) w *= 0.6;
    choices.push({ dir: i, target, w, crossing: occ.other > 0.15 });
    total += w;
  }
  if (!total) return false;
  let roll = Math.random() * total;
  let choice = choices[choices.length - 1];
  for (const c of choices) {
    roll -= c.w;
    if (roll <= 0) {
      choice = c;
      break;
    }
  }
  s.dir = choice.dir;
  addCell(s, choice.target, choice.dir, choice.crossing);
  return true;
}

function addRipple(x, y, palIdx, strength = 1, reach = 1.5, dur = RIPPLE_DUR) {
  ripples.push({ x, y, palIdx, strength, reach, dur, born: simT });
}

function emitRunner(cell, palIdx) {
  const k = (Math.random() * 6) | 0;
  const a = (-90 + 60 * k) * DEG;
  const x = cell.x + Math.cos(a) * R;
  const y = cell.y + Math.sin(a) * R;
  runners.push({
    x,
    y,
    type: k % 2,
    angle: a,
    d: 0,
    hops: 2 + ((Math.random() * 4) | 0),
    speed: R / rand(0.28, 0.42),
    palIdx,
    trail: [{ x, y, t: simT }],
    done: false,
    doneT: 0,
  });
}

function onLand(cell, snake) {
  if (cell.rooted) {
    addRipple(cell.x, cell.y, snake.palIdx, 1.4, 2.1, 1.8);
    emitRunner(cell, snake.palIdx);
    emitRunner(cell, snake.palIdx);
    return;
  }
  if (cell.crossing) {
    addRipple(cell.x, cell.y, snake.palIdx, 1.5, 2.2, 1.7);
    for (let i = 0; i < 3; i++) emitRunner(cell, (snake.palIdx + i) % PALETTES.length);
    return;
  }
  addRipple(cell.x, cell.y, snake.palIdx, 0.8, 1.45);
  if (Math.random() < 0.22) emitRunner(cell, snake.palIdx);
}

function updateRunner(rn, dt) {
  if (rn.done) return;
  rn.d += rn.speed * dt;
  while (rn.d >= R) {
    rn.d -= R;
    rn.x += Math.cos(rn.angle) * R;
    rn.y += Math.sin(rn.angle) * R;
    rn.trail.push({ x: rn.x, y: rn.y, t: simT });
    rn.type ^= 1;
    rn.hops -= 1;
    if (rn.hops <= 0) {
      rn.done = true;
      rn.doneT = simT;
      rn.d = 0;
      twinkles.push({ x: rn.x, y: rn.y, type: rn.type, born: simT, dur: 1.2, palIdx: rn.palIdx, size: 1.4 });
      return;
    }
    const back = rn.angle + Math.PI;
    const next = VERTEX_EDGES[rn.type].filter((a) => Math.abs(Math.atan2(Math.sin(a - back), Math.cos(a - back))) > 0.1);
    rn.angle = next[(Math.random() * next.length) | 0];
  }
}

function update(dt) {
  const target = cssW * cssH > 1.6e6 ? 4 : 3;
  const live = snakes.filter((s) => !s.ended).length;
  if (live < target && simT >= nextSpawnAt) {
    spawnSnake();
    nextSpawnAt = simT + rand(1.4, 3.6);
  }

  for (const s of snakes) {
    if (!s.ended && simT >= s.nextStepAt) {
      if (s.stepsLeft <= 0 || !stepSnake(s)) {
        s.ended = true;
        s.endT = simT;
      } else {
        s.stepsLeft -= 1;
        s.nextStepAt = simT + s.stepEvery * rand(0.85, 1.15);
      }
    }
    for (const c of s.cells) {
      if (!c.landed && simT - c.born >= FLIP_DUR) {
        c.landed = true;
        onLand(c, s);
      }
    }
    while (s.cells.length > 1 && simT - s.cells[0].born > s.cellLife) s.cells.shift();
  }
  snakes = snakes.filter((s) => !(s.ended && s.cells.every((c) => simT - c.born > s.cellLife)));

  ripples = ripples.filter((rp) => simT - rp.born < rp.dur);

  for (const rn of runners) {
    updateRunner(rn, dt);
    while (rn.trail.length > 1 && simT - rn.trail[1].t > 1.2) rn.trail.shift();
  }
  runners = runners.filter((rn) => !(rn.done && simT - rn.doneT > 1.3));

  twinkleCredit += dt * 2.4 * ((cssW * cssH) / (1280 * 720));
  while (twinkleCredit >= 1) {
    twinkleCredit -= 1;
    const c = cells[(Math.random() * cells.length) | 0];
    const k = (Math.random() * 6) | 0;
    const a = (-90 + 60 * k) * DEG;
    twinkles.push({
      x: c.x + Math.cos(a) * R,
      y: c.y + Math.sin(a) * R,
      type: k % 2,
      born: simT,
      dur: rand(1.4, 2.4),
      palIdx: (Math.random() * PALETTES.length) | 0,
      size: rand(0.7, 1.1),
    });
  }
  twinkles = twinkles.filter((t) => simT - t.born < t.dur);
}

// ---------------------------------------------------------------------------
// Rendering (everything is additive on a transparent canvas)
// ---------------------------------------------------------------------------

function headFade(s) {
  return s.ended ? 1 - clamp01((simT - s.endT) / HEAD_FADE_DUR) : 1;
}

function flipAmount(cell) {
  const t = clamp01((simT - cell.born) / FLIP_DUR);
  return { t, sx: -1 + 2 * easeInOutCubic(t) };
}

/** Where the snake's spine currently ends: the spark rides from parent to child during the roll. */
function cellAnchor(cell) {
  if (cell.rooted || cell.landed) return [cell.x, cell.y];
  const e = easeInOutCubic(clamp01((simT - cell.born) / FLIP_DUR));
  return [cell.px + (cell.x - cell.px) * e, cell.py + (cell.y - cell.py) * e];
}

function drawSprite(c, img, size, x, y, scale, alpha) {
  if (alpha <= 0.002) return;
  const s = size * scale;
  c.globalAlpha = Math.min(1, alpha);
  c.drawImage(img, x - s / 2, y - s / 2, s, s);
}

function drawLatticeReveal() {
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.globalCompositeOperation = 'source-over';
  sctx.globalAlpha = 1;
  sctx.clearRect(0, 0, pxW, pxH);
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sctx.globalCompositeOperation = 'lighter';

  const flicker = 0.72 + 0.28 * (0.6 * Math.sin(simT * 1.14) + 0.4 * Math.sin(simT * 2.9 + 1.3));
  const fire = sctx.createLinearGradient(0, cssH, 0, cssH * 0.42);
  fire.addColorStop(0, `rgba(255,170,110,${(0.38 * flicker).toFixed(3)})`);
  fire.addColorStop(1, 'rgba(255,170,110,0)');
  sctx.fillStyle = fire;
  sctx.fillRect(0, cssH * 0.42, cssW, cssH * 0.58);

  const period = 22;
  const p = (simT % period) / period;
  if (p < 0.55) {
    const ux = 0.8;
    const uy = 0.6;
    const span = ux * cssW + uy * cssH;
    const bw = span * 0.14;
    const pos = -bw + (p / 0.55) * (span + 2 * bw);
    const band = sctx.createLinearGradient(ux * (pos - bw), uy * (pos - bw), ux * (pos + bw), uy * (pos + bw));
    band.addColorStop(0, 'rgba(200,225,255,0)');
    band.addColorStop(0.5, 'rgba(200,225,255,0.24)');
    band.addColorStop(1, 'rgba(200,225,255,0)');
    sctx.fillStyle = band;
    sctx.fillRect(0, 0, cssW, cssH);
  }

  for (const s of snakes) {
    const spr = sprites[s.palIdx];
    for (const c of s.cells) {
      const [x, y] = cellAnchor(c);
      drawSprite(sctx, spr.reveal, R * 4.2, x, y, 1, cellAlpha(c, s) * 0.32);
    }
    const head = s.cells[s.cells.length - 1];
    const [hx, hy] = cellAnchor(head);
    drawSprite(sctx, spr.reveal, R * 7.5, hx, hy, 1 + 0.05 * Math.sin(simT * 2.2), 0.8 * headFade(s));
  }
  for (const rp of ripples) {
    const t = (simT - rp.born) / rp.dur;
    drawSprite(sctx, sprites[rp.palIdx].reveal, R * 3, rp.x, rp.y, 1 + 2.4 * rp.reach * easeOutCubic(t), (1 - t) * 0.55 * rp.strength);
  }
  for (const rn of runners) {
    const a = rn.done ? 1 - clamp01((simT - rn.doneT) / 0.8) : 1;
    const x = rn.x + Math.cos(rn.angle) * rn.d;
    const y = rn.y + Math.sin(rn.angle) * rn.d;
    drawSprite(sctx, sprites[rn.palIdx].reveal, R * 3, x, y, 1, a * 0.7);
  }

  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.globalAlpha = 1;
  sctx.globalCompositeOperation = 'destination-in';
  sctx.drawImage(lattice, 0, 0);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = LATTICE_ALPHA;
  ctx.drawImage(scratch, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function strokeSpinePiece(color, alpha, draw) {
  if (alpha <= 0.003) return;
  for (const [width, a] of [[3.4, 0.22], [1, 1]]) {
    ctx.beginPath();
    draw();
    ctx.lineWidth = width;
    ctx.globalAlpha = Math.min(1, alpha * a);
    ctx.strokeStyle = color;
    ctx.stroke();
  }
}

/** Smooth curve through the shared-edge midpoints, so it bends gently inside each cell. */
function drawSpine(s) {
  const n = s.cells.length;
  if (n < 2) return;
  const color = rgba(mix(PALETTES[s.palIdx].base, PALETTES[s.palIdx].glow, 0.5), 1);
  const pts = s.cells.map(cellAnchor);
  const mid = (i) => [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
  const alphaAt = (i) => cellAlpha(s.cells[i], s) * SPINE_ALPHA * (0.8 + 0.2 * Math.sin(simT * 2.1 - (n - 1 - i) * 0.62));

  ctx.lineCap = 'round';
  strokeSpinePiece(color, alphaAt(0), () => {
    const m = mid(0);
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(m[0], m[1]);
  });
  for (let i = 1; i < n - 1; i++) {
    strokeSpinePiece(color, alphaAt(i), () => {
      const a = mid(i - 1);
      const b = mid(i);
      ctx.moveTo(a[0], a[1]);
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], b[0], b[1]);
    });
  }
  strokeSpinePiece(color, alphaAt(n - 1), () => {
    const m = mid(n - 2);
    ctx.moveTo(m[0], m[1]);
    ctx.lineTo(pts[n - 1][0], pts[n - 1][1]);
  });
}

function drawCell(cell, s, fromHead) {
  const a = cellAlpha(cell, s);
  if (a <= 0.003) return;
  const spr = sprites[s.palIdx].cell;
  const age = simT - cell.born;
  const wave = 0.82 + 0.18 * Math.sin(simT * 2.1 - fromHead * 0.62);
  let alpha = a * wave * CELL_ALPHA;

  ctx.save();
  if (!cell.landed && !cell.rooted) {
    const { t, sx } = flipAmount(cell);
    ctx.translate(cell.mx, cell.my);
    ctx.rotate(cell.hinge);
    ctx.scale(sx, 1);
    ctx.rotate(-cell.hinge);
    ctx.translate(-cell.mx, -cell.my);
    alpha *= smoothstep(0, 0.4, t) * (1 + 0.8 * (1 - Math.abs(sx))) * (sx < 0 ? 0.55 : 1);
  } else {
    let scale;
    if (!cell.landed) {
      const t = clamp01(age / FLIP_DUR);
      scale = Math.max(0, easeOutBack(t));
      alpha *= smoothstep(0, 0.5, t);
    } else {
      scale = 0.84 + 0.16 * Math.sqrt(a);
      const st = (age - FLIP_DUR) / SETTLE_DUR;
      if (st < 1) scale *= 1 + 0.06 * Math.sin(st * Math.PI) * (1 - st);
    }
    ctx.translate(cell.x, cell.y);
    ctx.scale(scale, scale);
    ctx.translate(-cell.x, -cell.y);
  }
  drawSprite(ctx, spr.canvas, spr.size, cell.x, cell.y, 1, alpha);
  ctx.restore();
}

/** Bright seam along the hinge edge while a rolling cell passes edge-on. */
function drawHingeGlint(cell, s) {
  if (cell.landed || cell.rooted) return;
  const { sx } = flipAmount(cell);
  const g = Math.pow(1 - Math.abs(sx), 2);
  if (g <= 0.01) return;
  const tx = Math.cos(cell.hinge + Math.PI / 2) * R * 0.46;
  const ty = Math.sin(cell.hinge + Math.PI / 2) * R * 0.46;
  const pal = PALETTES[s.palIdx];
  ctx.lineCap = 'round';
  for (const [width, color, a] of [[6, rgba(pal.glow, 1), 0.22], [1.3, 'rgba(255,255,255,1)', 0.85]]) {
    ctx.beginPath();
    ctx.moveTo(cell.mx - tx, cell.my - ty);
    ctx.lineTo(cell.mx + tx, cell.my + ty);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.globalAlpha = a * g;
    ctx.stroke();
  }
}

function drawHead(s) {
  const fade = headFade(s);
  if (fade <= 0) return;
  const head = s.cells[s.cells.length - 1];
  const spr = sprites[s.palIdx];
  const [x, y] = cellAnchor(head);
  const beat = 0.5 + 0.5 * Math.sin(simT * 2.6);
  if (head.landed) {
    drawSprite(ctx, spr.ring.canvas, spr.ring.size, head.x, head.y, 1.15 + 0.03 * beat, (0.22 + 0.14 * beat) * fade);
  }
  drawSprite(ctx, spr.glow, R * 1.7, x, y, 1, (0.2 + 0.1 * beat) * fade);
  drawSprite(ctx, sparkSprite, 9, x, y, 1, (0.55 + 0.3 * beat) * fade);
}

function drawRipples() {
  for (const rp of ripples) {
    const t = (simT - rp.born) / rp.dur;
    const spr = sprites[rp.palIdx].ring;
    const scale = 1 + (rp.reach - 1) * easeOutCubic(t);
    drawSprite(ctx, spr.canvas, spr.size, rp.x, rp.y, scale, Math.pow(1 - t, 2) * 0.45 * rp.strength);
  }
}

function drawRunners() {
  ctx.lineCap = 'round';
  for (const rn of runners) {
    const pal = PALETTES[rn.palIdx];
    const glow = rgba(pal.glow, 1);
    const pts = rn.trail;
    for (let i = 1; i < pts.length; i++) {
      const a = Math.exp(-(simT - pts[i].t) / 0.5);
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = glow;
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.5 * a;
      ctx.stroke();
    }
    const x = rn.x + Math.cos(rn.angle) * rn.d;
    const y = rn.y + Math.sin(rn.angle) * rn.d;
    const last = pts[pts.length - 1];
    if (!rn.done) {
      const grad = ctx.createLinearGradient(last.x, last.y, x, y);
      grad.addColorStop(0, rgba(pal.glow, 0.3));
      grad.addColorStop(1, rgba(pal.base, 0.9));
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(x, y);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 0.75;
      ctx.stroke();
    }
    const a = rn.done ? 1 - clamp01((simT - rn.doneT) / 0.6) : 1;
    drawSprite(ctx, sprites[rn.palIdx].glow, R * 0.9, x, y, 1, 0.35 * a);
    drawSprite(ctx, sparkSprite, 6, x, y, 1, 0.9 * a);
  }
}

/** A lattice vertex catching the light: three short rays along its edges. */
function drawTwinkles() {
  ctx.lineCap = 'round';
  for (const tw of twinkles) {
    const t = (simT - tw.born) / tw.dur;
    const a = Math.pow(Math.sin(t * Math.PI), 2);
    const pal = PALETTES[tw.palIdx];
    const len = R * 0.34 * tw.size * (0.6 + 0.4 * a);
    ctx.beginPath();
    for (const ang of VERTEX_EDGES[tw.type]) {
      ctx.moveTo(tw.x, tw.y);
      ctx.lineTo(tw.x + Math.cos(ang) * len, tw.y + Math.sin(ang) * len);
    }
    ctx.strokeStyle = rgba(pal.base, 1);
    ctx.lineWidth = 0.8;
    ctx.globalAlpha = 0.4 * a;
    ctx.stroke();
    drawSprite(ctx, sparkSprite, 5 * tw.size, tw.x, tw.y, 1, 0.7 * a);
  }
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, pxW, pxH);
  ctx.globalCompositeOperation = 'lighter';

  drawLatticeReveal();
  for (const s of snakes) drawSpine(s);
  for (const s of snakes) {
    const n = s.cells.length;
    s.cells.forEach((c, i) => drawCell(c, s, n - 1 - i));
  }
  for (const s of snakes) {
    for (const c of s.cells) drawHingeGlint(c, s);
  }
  drawRipples();
  drawTwinkles();
  drawRunners();
  for (const s of snakes) drawHead(s);
  ctx.globalAlpha = 1;
}

function tick(now) {
  if (!running) return;
  const dt = Math.max(0, Math.min(MAX_DT, (now - lastTs) / 1000));
  lastTs = now;
  if (needsLayout) layout();
  if (lattice) {
    simT += dt;
    update(dt);
    render();
  }
  rafId = requestAnimationFrame(tick);
}

function setRunning(on) {
  if (on === running) return;
  running = on;
  canvas.classList.toggle('is-live', on);
  if (on) {
    lastTs = performance.now();
    rafId = requestAnimationFrame(tick);
  } else if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

/**
 * Send a shockwave through the lattice from a viewport point, with sparks
 * running out along the nearest cell's edges.
 * @param {number} clientX
 * @param {number} clientY
 * @param {{ palette?: number, strength?: number, reach?: number, runners?: number }} [opts]
 *   palette: 0 frost, 1 ember, 2 tide, 3 aether
 */
export function pulseMenuHexLattice(clientX, clientY, { palette = 1, strength = 1.4, reach = 4, runners = 4 } = {}) {
  if (!running || !lattice || !canvas) return;
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const pal = ((palette % PALETTES.length) + PALETTES.length) % PALETTES.length;
  addRipple(x, y, pal, strength, reach, 2.2);
  let nearest = null;
  let best = Infinity;
  for (const c of cells) {
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < best) {
      best = d;
      nearest = c;
    }
  }
  if (nearest) for (let i = 0; i < runners; i++) emitRunner(nearest, pal);
}

/**
 * Wire the menu hex lattice. One canvas serves every menu backdrop: it moves
 * into whichever host is showing (the story screen sits above the splash) and
 * keeps its simulation running across the hand-off.
 */
export function initMenuHexLattice() {
  if (initDone) return;
  modal = document.getElementById('settingsModal');
  canvas = modal?.querySelector('.splash-hex-lattice') || null;
  ctx = canvas?.getContext('2d') || null;
  if (!modal || !canvas || !ctx) return;
  initDone = true;

  const hosts = ['storyScreenModal', 'settingsModal']
    .map((id) => document.getElementById(id))
    .filter(Boolean)
    .map((el) => ({ el, glow: el.querySelector('.splash-ambient-glow') }))
    .filter((h) => h.glow);

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const sync = () => {
    const host = hosts.find((h) => h.el.classList.contains('active'));
    if (host && canvas.nextElementSibling !== host.glow) {
      host.glow.parentElement.insertBefore(canvas, host.glow);
      needsLayout = true;
    }
    setRunning(!!host && !document.hidden && !reducedMotion?.matches);
  };
  for (const h of hosts) {
    new MutationObserver(sync).observe(h.el, { attributes: true, attributeFilter: ['class'] });
  }
  document.addEventListener('visibilitychange', sync);
  reducedMotion?.addEventListener?.('change', sync);
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      needsLayout = true;
    }).observe(canvas);
  } else {
    window.addEventListener('resize', () => {
      needsLayout = true;
    });
  }
  sync();
}
