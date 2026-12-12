/**
 * Timepiece rewind cinematic.
 *
 *   seize     the Timepiece leaps out of the inventory to the centre of the screen; colour drains
 *             from the world and a gilded clock face with Roman numerals unfolds around it
 *   unwind    great ghostly hands sweep backwards ever faster, gold dust and light streaks are
 *             drawn into the dial, echo rings collapse inward and the world sinks into darkness
 *   collapse  the dial folds into the Timepiece, which flares white-gold and the screen goes dark
 *   (the wave is reset while the screen is covered)
 *   release   a golden shockwave throws the dust back out, TIME REWOUND rises in Cinzel and the
 *             darkness lifts as the map re-forms
 *
 * One canvas over the game plus a saturation-blend layer that greys the world out. The dial is
 * painted once into cached canvases (with a pre-blurred bloom copy); a frame is rotated
 * drawImage calls, a conic sweep, one batched streak stroke and a few hundred dust sprites.
 */

const TAU = Math.PI * 2;
const FONT = '"Cinzel", "Times New Roman", serif';
const GOLD_HI = '#fff3bf';
const GOLD = '#f2c94c';
const GOLD_LO = '#a8681a';

export const TIMEPIECE_INTRO_MS = 4300;
const FLY_MS = 680;
const FACE_IN = [380, 1150];
const UNWIND_END = 3350;
const COLLAPSE_END = 3900;
const FLASH_END = 4050;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = {
  out: (t) => 1 - (1 - t) ** 3,
  in: (t) => t * t * t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => {
    const c1 = 1.5;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
};
const span = (t, a, b) => clamp01((t - a) / (b - a));

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

function radialSprite(stops, size = 128) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, col] of stops) grad.addColorStop(at, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function goldStroke(g, cx, cy, F) {
  const grad = g.createLinearGradient(cx - F, cy - F, cx + F, cy + F);
  grad.addColorStop(0, GOLD_HI);
  grad.addColorStop(0.45, GOLD);
  grad.addColorStop(1, GOLD_LO);
  return grad;
}

/** Bloom copy of a sprite; falls back to none where canvas filters are missing. */
function bloomOf(src, blurPx) {
  const c = makeCanvas(src.width, src.height);
  const g = c.getContext('2d');
  if (!('filter' in g)) return null;
  g.filter = `blur(${blurPx}px)`;
  g.drawImage(src, 0, 0);
  g.filter = 'none';
  return c;
}

/** Gilded dial: double bezel, minute ticks, Roman numerals and an inner studded ring. */
function paintDial(F) {
  const S = F * 2.2;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;
  const gold = goldStroke(g, cx, cy, F);
  g.strokeStyle = gold;
  g.fillStyle = gold;
  g.lineCap = 'round';

  g.lineWidth = F * 0.016;
  g.beginPath();
  g.arc(cx, cy, F, 0, TAU);
  g.stroke();
  g.lineWidth = F * 0.006;
  g.beginPath();
  g.arc(cx, cy, F * 0.955, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, F * 1.035, 0, TAU);
  g.stroke();

  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU - Math.PI / 2;
    const major = i % 5 === 0;
    const r0 = F * (major ? 0.86 : 0.905);
    const r1 = F * 0.94;
    g.lineWidth = F * (major ? 0.014 : 0.006);
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    g.stroke();
  }

  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  g.font = `700 ${Math.round(F * 0.105)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU - Math.PI / 2;
    g.save();
    g.translate(cx + Math.cos(a) * F * 0.76, cy + Math.sin(a) * F * 0.76);
    g.rotate(a + Math.PI / 2);
    g.fillText(numerals[i], 0, 0);
    g.restore();
  }

  g.lineWidth = F * 0.005;
  g.beginPath();
  g.arc(cx, cy, F * 0.64, 0, TAU);
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU - Math.PI / 2;
    const x = cx + Math.cos(a) * F * 0.64;
    const y = cy + Math.sin(a) * F * 0.64;
    const s = F * (i % 3 === 0 ? 0.028 : 0.016);
    g.beginPath();
    g.moveTo(x, y - s);
    g.lineTo(x + s * 0.7, y);
    g.lineTo(x, y + s);
    g.lineTo(x - s * 0.7, y);
    g.closePath();
    g.fill();
  }
  return c;
}

/** Outer arcane ring that counter-rotates: dashes, small runes, a thin hairline. */
function paintGlyphRing(F) {
  const S = F * 2.7;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;
  g.strokeStyle = goldStroke(g, cx, cy, F);
  g.lineCap = 'round';
  g.lineWidth = F * 0.004;
  g.beginPath();
  g.arc(cx, cy, F * 1.24, 0, TAU);
  g.stroke();

  const n = 48;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU;
    const a1 = a0 + (TAU / n) * (i % 4 === 0 ? 0.25 : 0.55);
    g.lineWidth = F * (i % 4 === 0 ? 0.02 : 0.008);
    g.beginPath();
    g.arc(cx, cy, F * 1.16, a0, a1);
    g.stroke();
  }
  // Rune ticks: little crossbars and chevrons around the hairline
  g.lineWidth = F * 0.006;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU + 0.07;
    const r = F * 1.24;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const s = F * 0.022;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    if (i % 2) {
      g.moveTo(-s, -s);
      g.lineTo(0, 0);
      g.lineTo(-s, s);
    } else {
      g.moveTo(-s, 0);
      g.lineTo(s, 0);
      g.moveTo(0, -s * 0.8);
      g.lineTo(0, s * 0.8);
    }
    g.stroke();
    g.restore();
  }
  return c;
}

function paintTitle(text, size) {
  const probe = makeCanvas(4, 4).getContext('2d');
  const font = `900 ${size}px ${FONT}`;
  probe.font = font;
  const spacing = size * 0.14;
  const widths = [...text].map((ch) => probe.measureText(ch).width);
  const textW = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
  const pad = size * 0.6;
  const c = makeCanvas(textW + pad * 2, size * 1.9);
  const g = c.getContext('2d');
  g.font = font;
  g.textBaseline = 'middle';
  const y = c.height / 2;

  const layout = (fn) => {
    let x = pad;
    [...text].forEach((ch, i) => {
      fn(ch, x);
      x += widths[i] + spacing;
    });
  };
  // Dark rim for legibility over anything
  g.save();
  g.shadowColor = 'rgba(0, 0, 0, 0.9)';
  g.shadowBlur = size * 0.22;
  g.fillStyle = 'rgba(20, 10, 0, 0.9)';
  layout((ch, x) => g.fillText(ch, x, y + size * 0.04));
  g.restore();
  // Warm glow
  g.save();
  g.shadowColor = 'rgba(255, 196, 64, 0.85)';
  g.shadowBlur = size * 0.35;
  const fill = g.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5);
  fill.addColorStop(0, '#fffbe6');
  fill.addColorStop(0.42, '#ffd966');
  fill.addColorStop(0.58, '#e0a024');
  fill.addColorStop(1, '#fff0a8');
  g.fillStyle = fill;
  layout((ch, x) => g.fillText(ch, x, y));
  g.restore();
  g.fillStyle = fill;
  layout((ch, x) => g.fillText(ch, x, y));
  return c;
}

/**
 * @param {{ iconSrc: string, sourceRect?: DOMRect|null }} opts
 */
export function startTimepieceCinematic({ iconSrc, sourceRect = null }) {
  document.getElementById('timepiece-cinematic')?.remove();
  const reduced = prefersReducedMotion();

  const root = document.createElement('div');
  root.id = 'timepiece-cinematic';
  root.className = 'timepiece-cinematic';
  root.setAttribute('aria-hidden', 'true');
  const desat = document.createElement('div');
  desat.className = 'timepiece-cinematic-desat';
  const canvas = document.createElement('canvas');
  canvas.className = 'timepiece-cinematic-canvas';
  root.appendChild(desat);
  root.appendChild(canvas);
  document.body.appendChild(root);
  const ctx = canvas.getContext('2d');

  const icon = new Image();
  icon.decoding = 'async';
  icon.src = iconSrc;
  document.fonts?.load?.(`900 64px ${FONT}`).catch(() => {});

  const glowGold = radialSprite([
    [0, 'rgba(255, 246, 210, 1)'],
    [0.2, 'rgba(255, 210, 90, 0.75)'],
    [0.55, 'rgba(230, 150, 30, 0.22)'],
    [1, 'rgba(200, 110, 10, 0)'],
  ]);
  const dust = radialSprite([
    [0, 'rgba(255, 252, 230, 1)'],
    [0.3, 'rgba(255, 214, 110, 0.75)'],
    [1, 'rgba(255, 170, 40, 0)'],
  ], 32);
  const dustBlue = radialSprite([
    [0, 'rgba(235, 248, 255, 1)'],
    [0.3, 'rgba(140, 200, 255, 0.7)'],
    [1, 'rgba(80, 140, 255, 0)'],
  ], 32);
  const vignette = radialSprite([
    [0, 'rgba(6, 8, 18, 0.35)'],
    [0.6, 'rgba(4, 5, 12, 0.75)'],
    [1, 'rgba(0, 0, 0, 0.98)'],
  ], 256);

  let W = 0;
  let H = 0;
  let dpr = 1;
  let F = 300;
  let iconS = 240;
  let diag = 1000;
  let dial = null;
  let dialBloom = null;
  let glyphs = null;
  let title = null;
  let titleSheen = null;

  const N = reduced ? 0 : 150;
  const pr = new Float32Array(N);
  const pa = new Float32Array(N);
  const pv = new Float32Array(N);
  const ps = new Float32Array(N);
  const pk = new Uint8Array(N);
  const STREAKS = reduced ? 0 : 44;

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w === W && h === H && dial) return;
    W = w;
    H = h;
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    F = Math.min(W, H) * 0.36;
    iconS = Math.min(270, Math.min(W, H) * 0.3);
    diag = Math.hypot(W, H) / 2;
    dial = paintDial(F * dpr);
    dialBloom = bloomOf(dial, F * dpr * 0.025);
    glyphs = paintGlyphRing(F * dpr);
    title = null;
  }

  function seedDust(outward) {
    for (let i = 0; i < N; i++) {
      pk[i] = Math.random() < 0.22 ? 1 : 0;
      ps[i] = 1.5 + Math.random() * 3.5;
      pa[i] = Math.random() * TAU;
      if (outward) {
        pr[i] = iconS * (0.2 + Math.random() * 0.3);
        pv[i] = diag * (0.6 + Math.random() * 1.4);
      } else {
        pr[i] = F * 0.5 + Math.random() * diag;
        pv[i] = 0.4 + Math.random() * 0.9;
      }
    }
  }

  const center = () => ({ x: W / 2, y: H / 2 });
  const from = sourceRect && sourceRect.width > 0
    ? {
      x: sourceRect.left + sourceRect.width / 2,
      y: sourceRect.top + sourceRect.height / 2,
      s: Math.max(sourceRect.width, sourceRect.height),
    }
    : null;

  /* --------------------------------- drawing helpers ----------------------------------- */

  function drawRotated(img, x, y, angle, scale, alpha, op = 'source-over') {
    if (!img || alpha <= 0.004) return;
    const w = (img.width / dpr) * scale;
    const h = (img.height / dpr) * scale;
    ctx.save();
    ctx.globalCompositeOperation = op;
    ctx.globalAlpha = clamp01(alpha);
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function blit(img, x, y, r, alpha) {
    if (alpha <= 0.004 || r <= 0) return;
    ctx.globalAlpha = clamp01(alpha);
    ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  }

  function drawCover(alpha) {
    if (alpha <= 0.004) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = clamp01(alpha) * 0.55;
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = clamp01(alpha);
    const r = diag * 1.05;
    ctx.drawImage(vignette, W / 2 - r, H / 2 - r, r * 2, r * 2);
    if (alpha >= 0.999) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#020308';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawHands(angle, speed, alpha) {
    if (alpha <= 0.01) return;
    const { x, y } = center();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // Sweep trail behind the minute hand (hands run counter-clockwise, so it trails clockwise)
    const trail = Math.min(0.26, Math.abs(speed) * 0.035);
    if (trail > 0.01 && typeof ctx.createConicGradient === 'function') {
      const cg = ctx.createConicGradient(angle, x, y);
      cg.addColorStop(0, `rgba(255, 214, 110, ${0.34 * alpha})`);
      cg.addColorStop(trail, 'rgba(255, 190, 60, 0)');
      cg.addColorStop(1, 'rgba(255, 190, 60, 0)');
      ctx.fillStyle = cg;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, F * 0.74, angle, angle + trail * TAU);
      ctx.closePath();
      ctx.fill();
    }
    ctx.lineCap = 'round';
    const hand = (a, len, width) => {
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(a) * F * 0.1, y - Math.sin(a) * F * 0.1);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.globalAlpha = 0.45 * alpha;
      ctx.strokeStyle = 'rgba(255, 190, 70, 1)';
      ctx.lineWidth = width * 2.6;
      ctx.stroke();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = GOLD_HI;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    hand(angle, F * 0.74, Math.max(2, F * 0.016));
    hand(angle / 12 + 1.2, F * 0.5, Math.max(3, F * 0.026));
    ctx.restore();
  }

  function drawDust(dt, mode, intensity) {
    if (!N || intensity <= 0.01) return;
    const { x, y } = center();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < N; i++) {
      if (mode === 'in') {
        const pull = (60 + diag * 0.35 * intensity) * pv[i];
        pr[i] -= pull * dt;
        pa[i] -= (0.5 + intensity * 2.4) * dt * (1 + F / Math.max(40, pr[i])) * 0.6;
        if (pr[i] < iconS * 0.28) {
          pr[i] = diag * (0.8 + Math.random() * 0.4);
          pa[i] = Math.random() * TAU;
        }
      } else {
        pr[i] += pv[i] * dt;
        pv[i] *= Math.exp(-dt * 1.6);
        pa[i] += dt * 0.25;
      }
      const r = pr[i];
      const px = x + Math.cos(pa[i]) * r;
      const py = y + Math.sin(pa[i]) * r;
      const nearFade = clamp01((r - iconS * 0.28) / (F * 0.3));
      const farFade = clamp01((diag * 1.1 - r) / (diag * 0.3));
      blit(pk[i] ? dustBlue : dust, px, py, ps[i] * (mode === 'in' ? 1 : 1.3), intensity * nearFade * farFade * 0.9);
    }
  }

  function drawStreaks(t, intensity) {
    if (!STREAKS || intensity <= 0.01) return;
    const { x, y } = center();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < STREAKS; i++) {
      const a = i * 2.39996 + 0.3;
      const u = (t * (0.6 + (i % 5) * 0.12) * (0.6 + intensity) + i * 0.618) % 1;
      const d = F * 0.95 + (diag - F * 0.95) * (1 - u);
      const len = diag * (0.05 + intensity * 0.16) * Math.sin(u * Math.PI);
      ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      ctx.lineTo(x + Math.cos(a) * (d + len), y + Math.sin(a) * (d + len));
    }
    ctx.globalAlpha = 0.32 * intensity;
    ctx.strokeStyle = 'rgba(255, 220, 140, 1)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  function drawRing(radius, alpha, width, color = '255, 214, 110') {
    if (alpha <= 0.01 || radius <= 0) return;
    const { x, y } = center();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = `rgba(${color}, ${0.35 * alpha})`;
    ctx.lineWidth = width * 4;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 248, 220, ${alpha})`;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  }

  function drawIcon(x, y, size, angle, glow, alpha) {
    if (!icon.complete || !icon.naturalWidth || alpha <= 0.01) return;
    const h = size * (icon.naturalHeight / icon.naturalWidth);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    blit(glowGold, x, y, size * (0.95 + glow * 0.35), (0.35 + glow * 0.5) * alpha);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(icon, -size / 2, -h / 2, size, h);
    if (glow > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp01(glow * 0.6) * alpha;
      ctx.drawImage(icon, -size / 2, -h / 2, size, h);
    }
    ctx.restore();
  }

  function ensureTitle() {
    if (title) return;
    title = paintTitle('TIME REWOUND', Math.round(Math.min(W * 0.075, 78) * dpr));
    titleSheen = makeCanvas(title.width, title.height);
  }

  function drawTitle(x, y, scale, alpha, sheenU) {
    if (alpha <= 0.01) return;
    ensureTitle();
    const w = (title.width / dpr) * scale;
    const h = (title.height / dpr) * scale;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = clamp01(alpha);
    ctx.drawImage(title, x - w / 2, y - h / 2, w, h);
    if (sheenU > -0.3 && sheenU < 1.3) {
      const g = titleSheen.getContext('2d');
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, titleSheen.width, titleSheen.height);
      g.drawImage(title, 0, 0);
      g.globalCompositeOperation = 'source-in';
      const bx = sheenU * titleSheen.width;
      const grad = g.createLinearGradient(bx - titleSheen.width * 0.12, 0, bx + titleSheen.width * 0.12, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, titleSheen.width, titleSheen.height);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(titleSheen, x - w / 2, y - h / 2, w, h);
    }
    ctx.restore();
  }

  /* ------------------------------------ timelines -------------------------------------- */

  let handAngle = -Math.PI / 2;
  let dialSpin = 0;
  let glyphSpin = 0;

  function frameIntro(t, dt) {
    const { x: cx, y: cy } = center();
    const flyT = span(t, 0, FLY_MS);
    const faceT = span(t, FACE_IN[0], FACE_IN[1]);
    const unwind = span(t, FACE_IN[0], UNWIND_END);
    const collapse = span(t, UNWIND_END, COLLAPSE_END);
    const flash = span(t, COLLAPSE_END - 80, FLASH_END);
    const black = span(t, COLLAPSE_END, TIMEPIECE_INTRO_MS - 60);

    desat.style.opacity = String(0.85 * ease.out(span(t, 0, 1400)));
    drawCover(Math.max(0.3 * ease.out(flyT) + 0.55 * ease.inOut(unwind) + 0.15 * collapse, black));

    // Hands accelerate backwards; the dial and glyph ring wind against each other
    const speed = -(0.6 + 11 * ease.in(unwind) + 22 * collapse) * (reduced ? 0.15 : 1);
    handAngle += speed * dt;
    dialSpin += (-0.08 - 1.4 * ease.in(unwind) - 6 * collapse) * dt * (reduced ? 0 : 1);
    glyphSpin += (0.12 + 0.9 * ease.in(unwind) + 4 * collapse) * dt * (reduced ? 0 : 1);

    const faceScale = (1.22 - 0.22 * ease.out(faceT)) * (1 - 0.86 * ease.in(collapse));
    const faceAlpha = ease.out(faceT) * (1 - collapse * 0.6) * (1 - black);

    drawStreaks(t / 1000, (0.25 + 0.75 * ease.in(unwind)) * faceT * (1 - collapse));

    // Echo rings collapsing in toward the dial
    if (!reduced) {
      for (let k = 0; k < 6; k++) {
        const born = FACE_IN[0] + k * 480;
        const age = (t - born) / 1300;
        if (age <= 0 || age >= 1) continue;
        drawRing(F * 1.05 + (diag - F) * (1 - ease.out(age)), Math.sin(age * Math.PI) * 0.55 * (1 - collapse), 1.4);
      }
    }

    drawDust(dt, 'in', (0.35 + 0.65 * unwind) * faceT * (1 - black));

    drawRotated(glowGold, cx, cy, 0, (F * 2.6 * faceScale) / (glowGold.width / dpr), faceAlpha * 0.32, 'lighter');
    drawRotated(glyphs, cx, cy, glyphSpin, faceScale, faceAlpha * 0.8, 'lighter');
    drawRotated(dialBloom, cx, cy, dialSpin, faceScale, faceAlpha * (0.6 + 0.4 * unwind), 'lighter');
    drawRotated(dial, cx, cy, dialSpin, faceScale, faceAlpha, 'lighter');
    const savedF = F;
    F *= faceScale;
    drawHands(handAngle, speed, faceAlpha);
    F = savedF;

    // The Timepiece itself
    let ix = cx;
    let iy = cy;
    let size = iconS;
    let angle = 0;
    if (from && flyT < 1) {
      const e = ease.back(flyT);
      const lift = Math.sin(flyT * Math.PI) * Math.min(160, H * 0.18);
      ix = from.x + (cx - from.x) * ease.out(flyT);
      iy = from.y + (cy - from.y) * ease.out(flyT) - lift;
      size = from.s + (iconS - from.s) * e;
      angle = (1 - ease.out(flyT)) * -TAU * (reduced ? 0 : 1);
    }
    const shake = reduced ? 0 : (collapse * 6 + ease.in(unwind) * 1.5);
    ix += (Math.random() - 0.5) * shake;
    iy += (Math.random() - 0.5) * shake;
    size *= 1 + 0.04 * Math.sin(t / 140) * unwind + 0.18 * ease.in(collapse);
    const arrive = Math.exp(-Math.max(0, t - FLY_MS) / 160) * (t > FLY_MS ? 1 : 0);
    drawIcon(ix, iy, size, angle, 0.25 * unwind + collapse + arrive * 0.8, 1 - black);

    if (t > FLY_MS && !reduced) {
      const a = (t - FLY_MS) / 700;
      if (a < 1) drawRing(iconS * 0.5 + ease.out(a) * F * 1.1, (1 - a) * 0.9, 2.4);
    }

    // White-gold flash at the fold
    if (flash > 0) {
      const f = flash < 0.5 ? flash * 2 : 1 - (flash - 0.5) * 2;
      ctx.globalCompositeOperation = 'lighter';
      blit(glowGold, cx, cy, diag * (0.4 + flash * 1.2), f);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = clamp01(f * 0.85) * (1 - black * 0.5);
      ctx.fillStyle = '#fff6d8';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function frameOutro(t, dt, total) {
    const { x: cx, y: cy } = center();
    const u = clamp01(t / total);
    const lift = ease.inOut(span(t, 120, total));
    desat.style.opacity = String(0.85 * (1 - ease.out(span(t, 0, total * 0.85))));
    drawCover(1 - lift);

    // Release shockwave and the dial blown outward as a ghost
    const wave = span(t, 0, 1100);
    if (wave < 1) {
      drawRing(iconS * 0.4 + ease.out(wave) * diag * 1.1, (1 - wave), 3.5);
      drawRing(iconS * 0.3 + ease.out(span(t, 120, 1300)) * diag * 0.8, (1 - span(t, 120, 1300)) * 0.7, 1.8, '140, 200, 255');
      ctx.globalCompositeOperation = 'lighter';
      blit(glowGold, cx, cy, diag * (0.3 + wave * 0.6), (1 - wave) * 0.85);
    }
    const ghost = span(t, 0, 1500);
    if (ghost < 1 && !reduced) {
      const s = 0.4 + ease.out(ghost) * 1.6;
      drawRotated(glyphs, cx, cy, glyphSpin + ghost * 0.8, s, (1 - ghost) * 0.55, 'lighter');
      drawRotated(dial, cx, cy, dialSpin - ghost * 0.5, s * 0.9, (1 - ghost) * 0.7, 'lighter');
    }

    drawDust(dt, 'out', 1 - span(t, 400, 2200));

    // The Timepiece settles, ticks forward once, then rises away
    const settle = span(t, 0, 600);
    const away = span(t, 1500, 2300);
    const size = iconS * (0.7 + 0.3 * ease.back(settle)) * (1 - 0.35 * ease.in(away));
    const tick = reduced ? 0 : (ease.back(span(t, 650, 1050)) * (TAU / 12));
    drawIcon(cx, cy - ease.in(away) * 40, size, tick, (1 - settle) * 0.9 + 0.15, 1 - away);

    // TIME REWOUND
    const tIn = span(t, 250, 800);
    const tOut = span(t, 1900, 2600);
    if (tIn > 0 && tOut < 1) {
      drawTitle(
        cx,
        cy + iconS * 0.62 + 34,
        1.12 - 0.12 * ease.out(tIn) + 0.04 * tOut,
        ease.out(tIn) * (1 - tOut),
        span(t, 500, 1500) * 1.5 - 0.25,
      );
    }
    return u;
  }

  /* ------------------------------------- driver ---------------------------------------- */

  let mode = 'intro';
  let modeStart = performance.now();
  let last = modeStart;
  let outroTotal = 3000;
  let resolveMode = null;
  let raf = 0;
  let destroyed = false;

  function tick(now) {
    if (destroyed) return;
    resize();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now - modeStart;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);

    if (mode === 'intro') {
      frameIntro(Math.min(t, TIMEPIECE_INTRO_MS), dt);
      if (t >= TIMEPIECE_INTRO_MS && resolveMode) {
        const r = resolveMode;
        resolveMode = null;
        r();
      }
    } else if (mode === 'hold') {
      drawCover(1);
    } else if (mode === 'outro') {
      frameOutro(t, dt, outroTotal);
      if (t >= outroTotal && resolveMode) {
        const r = resolveMode;
        resolveMode = null;
        r();
      }
    }
    raf = requestAnimationFrame(tick);
  }

  resize();
  seedDust(false);

  return {
    /** Resolves once the screen is fully covered. */
    intro() {
      mode = 'intro';
      modeStart = performance.now();
      last = modeStart;
      raf = requestAnimationFrame(tick);
      return new Promise((resolve) => {
        resolveMode = () => {
          mode = 'hold';
          ensureTitle();
          resolve();
        };
      });
    },
    /** Lifts the cover over `totalMs` while the release plays. */
    outro(totalMs) {
      outroTotal = Math.max(1200, totalMs);
      seedDust(true);
      mode = 'outro';
      modeStart = performance.now();
      last = modeStart;
      return new Promise((resolve) => {
        resolveMode = resolve;
      });
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      root.remove();
    },
  };
}
