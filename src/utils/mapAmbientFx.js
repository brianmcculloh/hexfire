/**
 * Persistent firelight + rising embers over the wave-group background art (under the map).
 * Canvas port of the main menu ambience (.splash-ambient-glow / .splash-ember in style.css):
 * same keyframes, sizes and timings, but baked into sprites so a frame is one gradient
 * blit plus ~50 tiny sprite blits with no allocation. Purely time-driven, so it keeps
 * flickering while paused just like the menus.
 */

const FIRELIGHT_PERIOD_S = 5.5;
const FIRELIGHT_OPACITY_KEYS = [[0, 0.8], [0.22, 1], [0.3, 0.72], [0.55, 0.95], [0.68, 0.65], [0.84, 1], [1, 0.8]];
const FIRELIGHT_SCALE_KEYS = [[0, 1], [0.22, 1.05], [0.55, 0.97], [0.84, 1.03], [1, 1]];

const EMBER_COUNT = 52;
const BOKEH_COUNT = 8;
/** Ember box-shadow is 8px blur + 2px spread around the dot. */
const EMBER_HALO_PX = 10;

// .splash-ambient-glow: left/right -10%, height 85%, bottom -30% → centre at viewport bottom + 30%.
const GLOW_BOX_WIDTH_FR = 1.2;
const GLOW_BOX_HEIGHT_FR = 0.85;
const GLOW_CENTER_Y_FR = 1.3;
const GLOW_GRADIENT_EDGE = 0.72;

function keyframeValue(keys, p) {
  for (let i = 1; i < keys.length; i++) {
    const [p1, v1] = keys[i];
    if (p <= p1) {
      const [p0, v0] = keys[i - 1];
      const t = (p - p0) / (p1 - p0);
      return v0 + (v1 - v0) * t * t * (3 - 2 * t);
    }
  }
  return keys[keys.length - 1][1];
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Bottom firelight — same ellipse + stops as .splash-ambient-glow (one gradient blit per frame).
 * @param {number} glowBoost compensates for full-brightness map art (menu uses brightness(0.32)).
 */
function drawFirelightGlow(ctx, w, h, alphaMul, glowBoost, scaleY) {
  const cx = w * 0.5;
  const cy = h * GLOW_CENTER_Y_FR;
  const rx = w * (GLOW_BOX_WIDTH_FR / 2);
  const ry = h * GLOW_BOX_HEIGHT_FR * scaleY;
  const a0 = Math.min(1, 0.62 * glowBoost);
  const aMid = Math.min(1, 0.2 * glowBoost);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = Math.min(1, alphaMul);
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(255, 120, 40, ${a0})`);
  g.addColorStop(0.42 / GLOW_GRADIENT_EDGE, `rgba(255, 70, 20, ${aMid})`);
  g.addColorStop(GLOW_GRADIENT_EDGE, 'rgba(255, 70, 20, 0)');
  g.addColorStop(1, 'rgba(255, 70, 20, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Soft warm lift on bright map backgrounds where screen alone washes out (menu art is pre-darkened).
  if (glowBoost > 1.05) {
    const lift = Math.min(0.42, (glowBoost - 1) * 0.22) * alphaMul;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = lift;
    ctx.translate(cx, cy);
    ctx.scale(rx, ry * 0.92);
    const liftGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    liftGrad.addColorStop(0, 'rgba(255, 92, 32, 0.55)');
    liftGrad.addColorStop(0.35, 'rgba(255, 60, 18, 0.18)');
    liftGrad.addColorStop(0.72, 'rgba(255, 40, 10, 0)');
    liftGrad.addColorStop(1, 'rgba(255, 40, 10, 0)');
    ctx.fillStyle = liftGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** Hot dot of the given CSS size with its fixed-width orange halo, baked at 3× for crisp downscaling. */
function bakeEmber(sizePx) {
  const scale = 3;
  const core = (sizePx / 2) * scale;
  const outer = core + EMBER_HALO_PX * scale;
  const size = Math.ceil(outer * 2);
  const c = makeCanvas(size, size);
  const x = c.getContext('2d');
  const m = size / 2;
  const halo = x.createRadialGradient(m, m, core * 0.6, m, m, outer);
  halo.addColorStop(0, 'rgba(255, 120, 40, 0.7)');
  halo.addColorStop(0.35, 'rgba(255, 120, 40, 0.28)');
  halo.addColorStop(1, 'rgba(255, 120, 40, 0)');
  x.fillStyle = halo;
  x.fillRect(0, 0, size, size);
  const disc = x.createRadialGradient(m, m, 0, m, m, core * Math.SQRT2);
  disc.addColorStop(0, '#fff6d8');
  disc.addColorStop(0.4, '#ffc060');
  disc.addColorStop(0.75, '#ff7a28');
  x.fillStyle = disc;
  x.beginPath();
  x.arc(m, m, core, 0, Math.PI * 2);
  x.fill();
  return c;
}

function bakeBokeh() {
  const size = 96;
  const c = makeCanvas(size, size);
  const x = c.getContext('2d');
  const m = size / 2;
  const g = x.createRadialGradient(m, m, 0, m, m, m);
  g.addColorStop(0, 'rgba(255, 190, 110, 0.9)');
  g.addColorStop(0.45 * Math.SQRT2, 'rgba(255, 120, 50, 0.45)');
  g.addColorStop(1, 'rgba(255, 90, 30, 0)');
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  return c;
}

function makeEmbers() {
  const embers = [];
  for (let i = 0; i < EMBER_COUNT; i++) {
    const bokeh = i < BOKEH_COUNT;
    const dur = bokeh ? 14 + Math.random() * 10 : 6 + Math.random() * 9;
    const size = bokeh ? 16 + Math.random() * 22 : 2.5 + Math.random() * 4.5;
    embers.push({
      bokeh,
      sprite: null,
      drawSize: bokeh ? size : size + EMBER_HALO_PX * 2,
      x: Math.random(),
      size,
      dur,
      offset: Math.random() * dur,
      dx: (Math.random() - 0.5) * (bokeh ? 260 : 180),
      opacity: bokeh ? 0.18 + Math.random() * 0.17 : 0.55 + Math.random() * 0.45,
      bottom: bokeh ? 40 : 12,
    });
  }
  return embers;
}

function emberOpacity(p, o) {
  if (p < 0.1) return o * (p / 0.1);
  if (p < 0.7) return o + (o * 0.6 - o) * ((p - 0.1) / 0.6);
  return o * 0.6 * (1 - (p - 0.7) / 0.3);
}

export class MapAmbientFx {
  constructor() {
    this.embersReady = false;
    this.embers = makeEmbers();
    const mq = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
    this.reducedMotion = !!mq?.matches;
    mq?.addEventListener?.('change', (e) => { this.reducedMotion = !!e.matches; });
  }

  /**
   * @param {CanvasRenderingContext2D} ctx - CSS-pixel space
   * @param {number} w
   * @param {number} h
   * @param {number} nowMs
   * @param {number} [intensity=1] ember opacity scale
   * @param {number} [glowIntensity=1] firelight strength (boost for full-brightness map art)
   */
  draw(ctx, w, h, nowMs, intensity = 1, glowIntensity = 1) {
    if (!(intensity > 0) || !(w > 0) || !(h > 0)) return;
    if (!this.embersReady) {
      const bokeh = bakeBokeh();
      for (const e of this.embers) e.sprite = e.bokeh ? bokeh : bakeEmber(e.size);
      this.embersReady = true;
    }
    const tSec = nowMs / 1000;

    ctx.save();
    ctx.imageSmoothingEnabled = true;

    let glowAlpha = 1;
    let scaleY = 1;
    if (!this.reducedMotion) {
      const p = (tSec % FIRELIGHT_PERIOD_S) / FIRELIGHT_PERIOD_S;
      glowAlpha = keyframeValue(FIRELIGHT_OPACITY_KEYS, p);
      scaleY = keyframeValue(FIRELIGHT_SCALE_KEYS, p);
    }
    const glowBoost = Math.max(0, Number(glowIntensity) || 0);
    if (glowBoost > 0) {
      drawFirelightGlow(ctx, w, h, glowAlpha * intensity, glowBoost, scaleY);
    }

    if (!this.reducedMotion) {
      ctx.globalCompositeOperation = 'source-over';
      const rise = h * 1.05;
      for (let i = 0; i < this.embers.length; i++) {
        const e = this.embers[i];
        const p = ((tSec + e.offset) % e.dur) / e.dur;
        const a = emberOpacity(p, e.opacity) * intensity;
        if (a <= 0.01) continue;
        const d = e.drawSize * (1 - 0.65 * p);
        const cx = e.x * w + e.size / 2 + e.dx * p;
        const cy = h + e.bottom - e.size / 2 - rise * p;
        ctx.globalAlpha = Math.min(1, a);
        ctx.drawImage(e.sprite, cx - d / 2, cy - d / 2, d, d);
      }
    }

    ctx.restore();
  }
}
