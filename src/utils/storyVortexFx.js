/**
 * Story panel 2: level-2 whirlwind uses the map vortex dressing
 * (gravity well, spiral arms, debris under the sticker; ribbons and core over it).
 * The sticker itself stays the HTML image so it can keep its glow, spun on the same clock.
 */

import { CONFIG } from '../config.js';
import { drawVortexOver, drawVortexUnder } from './vortexFx.js';

const LEVEL = 2;
/** Matches vortex level 2 spinRevolutionsPerSecond. */
const SPIN = 0.412;
const PHASE = 0.37;
const SPRITE_PER_HEX = 1.782 * (CONFIG.MAP_VORTEX_SPRITE_SCALE ?? 1);

/** @type {HTMLCanvasElement|null} */
let underCanvas = null;
/** @type {CanvasRenderingContext2D|null} */
let underCtx = null;
/** @type {HTMLCanvasElement|null} */
let overCanvas = null;
/** @type {CanvasRenderingContext2D|null} */
let overCtx = null;
/** @type {HTMLImageElement|null} */
let icon = null;
let rafId = 0;
let running = false;

function motionScale() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 0 : 1;
}

function ensureNodes() {
  if (underCanvas?.isConnected && overCanvas?.isConnected) return underCanvas;
  underCanvas = document.querySelector('#storyPanel2 .story-vortex-fx--under');
  overCanvas = document.querySelector('#storyPanel2 .story-vortex-fx--over');
  icon = document.querySelector('#storyPanel2 .story-vortex-icon');
  underCtx = underCanvas?.getContext('2d') || null;
  overCtx = overCanvas?.getContext('2d') || null;
  return underCanvas;
}

function resizeCanvas(canvas, ctx) {
  const wrap = canvas.parentElement;
  if (!wrap) return { w: 0, h: 0 };
  const overscan = 2.9;
  const cssW = Math.max(1, (wrap.clientWidth || 1) * overscan);
  const cssH = Math.max(1, (wrap.clientHeight || wrap.clientWidth || 1) * overscan);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const pw = Math.round(cssW * dpr);
  const ph = Math.round(cssH * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w: cssW, h: cssH };
}

function frame() {
  if (!running) return;
  if (underCanvas && underCtx && overCanvas && overCtx) {
    const under = resizeCanvas(underCanvas, underCtx);
    const over = resizeCanvas(overCanvas, overCtx);
    const iconW = icon?.clientWidth || underCanvas.parentElement?.clientWidth || 0;
    if (iconW > 8) {
      const motion = motionScale();
      const t = performance.now() / 1000;
      const angle = t * SPIN * Math.PI * 2 + PHASE;
      if (icon && motion) icon.style.transform = `rotate(${angle}rad)`;
      const options = {
        x: under.w * 0.5,
        y: under.h * 0.5,
        R: iconW / SPRITE_PER_HEX,
        level: LEVEL,
        fast: false,
        t,
        phase: PHASE,
        spin: SPIN,
        motion,
        simplified: false,
        density: 1,
      };
      underCtx.clearRect(0, 0, under.w, under.h);
      drawVortexUnder(underCtx, options);
      overCtx.clearRect(0, 0, over.w, over.h);
      drawVortexOver(overCtx, { ...options, x: over.w * 0.5, y: over.h * 0.5 });
    }
  }
  rafId = requestAnimationFrame(frame);
}

/**
 * Start or stop the story-panel vortex dressing.
 * @param {boolean} active
 */
export function setStoryVortexFxActive(active) {
  if (active) {
    if (running) return;
    if (!ensureNodes()) return;
    running = true;
    rafId = requestAnimationFrame(frame);
    return;
  }
  running = false;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (icon) icon.style.transform = '';
  for (const [canvas, ctx] of [[underCanvas, underCtx], [overCanvas, overCtx]]) {
    if (!canvas || !ctx) continue;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}
