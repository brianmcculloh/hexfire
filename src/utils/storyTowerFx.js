/**
 * Story panel 3: each tower gets the map's ground pool and the occasional
 * specular sheen. The sheen canvas sits in the same rotating pivot as the sprite.
 */

import { drawSpriteSheen, drawTowerGround, sheenPhase } from './towerFx.js';

/** Map turret height is roughly this many hex radii; ground art is sized from that. */
const TURRET_PER_HEX = 1.55;

/** @type {Array<{ wrap: HTMLElement, type: string, phase: number, ground: HTMLCanvasElement, groundCtx: CanvasRenderingContext2D, sheen: HTMLCanvasElement, sheenCtx: CanvasRenderingContext2D, img: HTMLImageElement, source: HTMLCanvasElement, sourceSize: number }>} */
let slots = [];
let rafId = 0;
let running = false;

function motionScale() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 0 : 1;
}

function makeCanvas(className) {
  const canvas = document.createElement('canvas');
  canvas.className = className;
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

function ensureSlots() {
  const wraps = document.querySelectorAll('#storyPanel3 .story-tower-spin-wrap[data-tower-type]');
  if (slots.length === wraps.length && slots.every((s) => s.wrap.isConnected)) return slots;
  slots = [];
  wraps.forEach((wrap, index) => {
    const img = wrap.querySelector('img');
    const pivot = wrap.querySelector('.story-tower-snap-pivot, .story-tower-spin-pivot');
    if (!img || !pivot) return;
    let ground = wrap.querySelector('.story-tower-ground');
    if (!ground) {
      ground = makeCanvas('story-tower-ground');
      wrap.prepend(ground);
    }
    let sheen = pivot.querySelector('.story-tower-sheen');
    if (!sheen) {
      sheen = makeCanvas('story-tower-sheen');
      pivot.appendChild(sheen);
    }
    const groundCtx = ground.getContext('2d');
    const sheenCtx = sheen.getContext('2d');
    if (!groundCtx || !sheenCtx) return;
    slots.push({
      wrap,
      type: wrap.getAttribute('data-tower-type') || 'jet',
      phase: index * 0.17 + 0.08,
      ground,
      groundCtx,
      sheen,
      sheenCtx,
      img,
      source: document.createElement('canvas'),
      sourceSize: 0,
    });
  });
  return slots;
}

function resizeCanvas(canvas, ctx, css) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${css}px`;
  canvas.style.height = `${css}px`;
  const px = Math.max(1, Math.round(css * dpr));
  if (canvas.width !== px || canvas.height !== px) {
    canvas.width = px;
    canvas.height = px;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return css;
}

function bakeSource(slot, css) {
  const { img, source } = slot;
  if (!img.naturalWidth || !img.naturalHeight) return false;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const px = Math.max(1, Math.round(css * dpr));
  if (slot.sourceSize === px) return true;
  source.width = px;
  source.height = px;
  const g = source.getContext('2d');
  if (!g) return false;
  g.clearRect(0, 0, px, px);
  const aspect = img.naturalWidth / img.naturalHeight;
  let dw = px;
  let dh = px;
  if (aspect > 1) dh = px / aspect;
  else dw = px * aspect;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (px - dw) / 2, (px - dh) / 2, dw, dh);
  slot.sourceSize = px;
  return true;
}

function syncSheenBox(slot, css) {
  const { img, sheen } = slot;
  sheen.style.left = img.style.left || `${-css / 2}px`;
  sheen.style.top = img.style.top || `${-css / 2}px`;
  sheen.style.width = `${css}px`;
  sheen.style.height = `${css}px`;
}

function frame() {
  if (!running) return;
  const list = ensureSlots();
  const motion = motionScale();
  const t = performance.now() / 1000;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    const icon = slot.wrap.clientWidth;
    if (icon < 8) continue;
    const groundCss = icon * 2.5;
    resizeCanvas(slot.ground, slot.groundCtx, groundCss);
    slot.groundCtx.clearRect(0, 0, groundCss, groundCss);
    drawTowerGround(slot.groundCtx, groundCss / 2, groundCss / 2, icon / TURRET_PER_HEX, {
      type: slot.type,
      power: 1,
      t,
      phase: slot.phase,
      motion,
      blessed: false,
    });

    const css = slot.img.clientWidth || icon;
    syncSheenBox(slot, css);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.max(1, Math.round(css * dpr));
    if (slot.sheen.width !== px || slot.sheen.height !== px) {
      slot.sheen.width = px;
      slot.sheen.height = px;
    }
    slot.sheenCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    slot.sheenCtx.clearRect(0, 0, css, css);
    if (motion && bakeSource(slot, css)) {
      const u = sheenPhase(t, slot.phase);
      if (u >= 0) drawSpriteSheen(slot.sheenCtx, slot.source, 0, 0, css, css, u);
    }
  }
  rafId = requestAnimationFrame(frame);
}

/**
 * Start or stop story-panel tower ground glow and sheen.
 * @param {boolean} active
 */
export function setStoryTowerFxActive(active) {
  if (active) {
    if (running) return;
    const list = ensureSlots();
    if (!list.length) return;
    running = true;
    rafId = requestAnimationFrame(frame);
    return;
  }
  running = false;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    slot.groundCtx.setTransform(1, 0, 0, 1, 0, 0);
    slot.groundCtx.clearRect(0, 0, slot.ground.width, slot.ground.height);
    slot.sheenCtx.setTransform(1, 0, 0, 1, 0, 0);
    slot.sheenCtx.clearRect(0, 0, slot.sheen.width, slot.sheen.height);
  }
}
