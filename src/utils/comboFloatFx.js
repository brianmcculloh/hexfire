/**
 * Arcade combo float — same visual language as the wave-complete PERFECT word:
 * Luckiest Guy, overshoot pop, chunky 3D extrude, colored glow, ring + spark burst.
 */

const COMBO_FONT = '"Luckiest Guy", Impact, sans-serif';
const POP_IN_SEC = 0.62;
const FADE_OUT_SEC = 3;
const COMBO_ICON_PX = 80;
const COMBO_ICON_GAP = 6;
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

function parseHexColor(hex) {
  const raw = String(hex || '#00F0FF').replace('#', '');
  const n = raw.length === 3
    ? parseInt(raw.split('').map((c) => c + c).join(''), 16)
    : parseInt(raw.padEnd(6, '0').slice(0, 6), 16);
  if (!Number.isFinite(n)) return { r: 0, g: 240, b: 255 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function toHex({ r, g, b }) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function mixRgb(a, b, t) {
  return {
    r: lerp(a.r, b.r, t),
    g: lerp(a.g, b.g, t),
    b: lerp(a.b, b.b, t),
  };
}

function rgba({ r, g, b }, a) {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

/** @param {{ r: number, g: number, b: number }} rgb */
function colorLuminance(rgb) {
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

/**
 * @param {number} seed
 * @param {string} color
 * @returns {{ sparks: Array<{ a: number, d: number, delay: number }>, rings: number }}
 */
export function createComboBurst(seed, color) {
  const sparks = [];
  const n = 24;
  for (let i = 0; i < n; i++) {
    sparks.push({
      a: ((360 / n) * i + (seed + i * 17) % 13) * (Math.PI / 180),
      d: 52 + (i % 6) * 16,
      delay: (i % 8) * 0.018,
    });
  }
  return { sparks, color: color || '#00F0FF' };
}

function comboMotion(life, maxLife, reduced) {
  const fadeSec = Math.min(FADE_OUT_SEC, Math.max(0.2, (maxLife || 2) - POP_IN_SEC));
  const outStart = Math.max(POP_IN_SEC, (maxLife || 2) - fadeSec);
  if (reduced) {
    const fade = life >= outStart ? 1 - clamp01((life - outStart) / fadeSec) : Math.min(1, life / 0.18);
    return { scale: 1, lift: 0.55 + life * 0.08, opacity: fade, tilt: 0 };
  }

  if (life <= POP_IN_SEC) {
    const u = life / POP_IN_SEC;
    if (u < 0.58) {
      const s = u / 0.58;
      const e = 1 - (1 - s) ** 3;
      return {
        scale: lerp(0.28, 1.18, e),
        lift: lerp(0.22, 1.08, e),
        opacity: Math.min(1, s * 2.2),
        tilt: lerp(-8, 2, e),
      };
    }
    const s = (u - 0.58) / 0.42;
    const e = s * s * (3 - 2 * s);
    return {
      scale: lerp(1.18, 1, e),
      lift: lerp(1.08, 0.98, e),
      opacity: 1,
      tilt: lerp(2, 0, e),
    };
  }

  if (life >= outStart) {
    const s = clamp01((life - outStart) / fadeSec);
    return {
      scale: 1,
      lift: lerp(0.98, 1.28, s),
      opacity: 1 - s,
      tilt: 0,
    };
  }

  const hold = clamp01((life - POP_IN_SEC) / Math.max(0.001, outStart - POP_IN_SEC));
  return {
    scale: 1,
    lift: lerp(0.98, 1.18, hold),
    opacity: 1,
    tilt: 0,
  };
}

function measureSpaced(ctx, text, tracking) {
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    w += ctx.measureText(text[i]).width;
    if (i < text.length - 1) w += tracking;
  }
  return w;
}

function fillSpaced(ctx, text, x, y, tracking) {
  const w = measureSpaced(ctx, text, tracking);
  let cx = x - w / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < text.length; i++) {
    ctx.fillText(text[i], cx, y);
    cx += ctx.measureText(text[i]).width + tracking;
  }
}

function paintArcadeWord(ctx, text, fontSize, colorHex) {
  const tracking = fontSize * 0.08;
  const rgb = parseHexColor(colorHex);
  const lum = colorLuminance(rgb);
  const lightFace = lum > 0.7;
  const highlight = toHex(mixRgb(rgb, { r: 255, g: 255, b: 255 }, lightFace ? 0.12 : 0.42));
  const mid = toHex(mixRgb(rgb, { r: 0, g: 0, b: 0 }, lightFace ? 0.55 : 0.28));
  const deep = toHex(mixRgb(rgb, { r: 0, g: 0, b: 0 }, lightFace ? 0.78 : 0.58));
  ctx.font = `400 ${fontSize}px ${COMBO_FONT}`;

  const stamp = (dx, dy, fill, blur = 0, glow = null) => {
    ctx.save();
    ctx.translate(dx, dy);
    if (blur > 0) {
      ctx.shadowColor = glow || fill;
      ctx.shadowBlur = blur;
    }
    ctx.fillStyle = fill;
    fillSpaced(ctx, text, 0, 0, tracking);
    ctx.restore();
  };

  const legibilitySteps = lightFace ? 5 : 4;
  for (let i = legibilitySteps; i >= 1; i -= 1) {
    const t = i / legibilitySteps;
    stamp(0, fontSize * (0.05 + 0.035 * i), `rgba(0, 0, 0, ${0.55 + t * 0.4})`);
  }
  stamp(0, fontSize * 0.2, 'rgba(0, 0, 0, 0.88)', lightFace ? 6 : 14, 'rgba(0, 0, 0, 0.92)');
  stamp(0, fontSize * 0.12, deep);
  stamp(0, fontSize * 0.06, mid);
  stamp(0, 0, highlight, lightFace ? fontSize * 0.12 : fontSize * 0.28, rgba(rgb, 0.95));
  stamp(0, 0, highlight);
}

function drawBurst(ctx, burst, life, colorHex) {
  if (!burst?.sparks || prefersReducedMotion()) return;
  const rgb = parseHexColor(colorHex);
  const ringLife = 0.85;
  for (let i = 0; i < 3; i++) {
    const born = i * 0.09;
    const t = (life - born) / ringLife;
    if (t < 0 || t > 1) continue;
    const r = 18 + t * (92 + i * 18);
    ctx.save();
    ctx.globalAlpha = (1 - t) * (0.85 - i * 0.18);
    ctx.strokeStyle = rgba(mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.35), 1);
    ctx.lineWidth = 3.2 - i * 0.6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const sparkLife = 0.62;
  for (let i = 0; i < burst.sparks.length; i++) {
    const sp = burst.sparks[i];
    const t = (life - sp.delay) / sparkLife;
    if (t < 0 || t > 1) continue;
    const e = 1 - (1 - t) ** 2;
    const dist = sp.d * e;
    const x = Math.cos(sp.a) * dist;
    const y = Math.sin(sp.a) * dist - e * 10;
    const size = lerp(7, 1.5, t);
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.95;
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : toHex(mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.35));
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (life < 0.22) {
    const t = life / 0.22;
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.55;
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 70);
    g.addColorStop(0, rgba(mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.7), 1));
    g.addColorStop(0.4, rgba(rgb, 0.45));
    g.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ text: string, color: string, comboKind?: 'fire'|'vortex', comboXpText?: string, comboBurst?: object, life: number, maxLife: number }} notif
 * @param {number} screenX
 * @param {number} screenY
 * @param {number} mapZoom
 */
export function drawComboFloatNotification(ctx, notif, screenX, screenY, mapZoom) {
  const life = Math.max(0, Number(notif.life) || 0);
  const maxLife = Math.max(0.2, Number(notif.maxLife) || 2);
  const reduced = prefersReducedMotion();
  const motion = comboMotion(life, maxLife, reduced);
  if (motion.opacity <= 0.01) return;

  const phrase = String(notif.text || '').toUpperCase();
  const xp = String(notif.comboXpText || '');
  const color = notif.color || '#00F0FF';
  const longPhrase = phrase.length > 20;
  const mainSize = longPhrase ? 48 : phrase.length > 14 ? 56 : 64;
  const xpSize = Math.round(mainSize * 0.72);
  const zoom = Number.isFinite(mapZoom) && mapZoom > 0 ? mapZoom : 1;
  const screenScale = motion.scale / zoom;

  ctx.save();
  ctx.globalAlpha = motion.opacity;
  ctx.translate(screenX, screenY);
  ctx.scale(screenScale, screenScale);
  ctx.rotate((motion.tilt * Math.PI) / 180);
  ctx.translate(0, -mainSize * motion.lift);

  if (!reduced) {
    ctx.save();
    ctx.translate(0, mainSize * 0.55);
    drawBurst(ctx, notif.comboBurst, life, color);
    ctx.restore();
  }

  const icon = getComboIcon(notif.comboKind);
  if (icon) {
    const iconTop = -(mainSize * 0.5 + COMBO_ICON_GAP + COMBO_ICON_PX);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(icon, -COMBO_ICON_PX / 2, iconTop, COMBO_ICON_PX, COMBO_ICON_PX);
    ctx.restore();
  }

  paintArcadeWord(ctx, phrase, mainSize, color);
  if (xp) {
    const xpDelay = reduced ? 0 : 0.08;
    const xpLife = Math.max(0, life - xpDelay);
    if (xpLife > 0) {
      const xpMotion = comboMotion(xpLife, Math.max(0.2, maxLife - xpDelay), reduced);
      ctx.save();
      ctx.globalAlpha = motion.opacity * xpMotion.opacity;
      ctx.translate(0, mainSize * 0.92);
      ctx.scale(xpMotion.scale, xpMotion.scale);
      paintArcadeWord(ctx, xp, xpSize, '#FFFFFF');
      ctx.restore();
    }
  }

  ctx.restore();
}
