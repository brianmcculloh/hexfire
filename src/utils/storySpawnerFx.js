/**
 * Story panel 2: the flame spawner uses the same altar as the map
 * (plate, veins, runes, underlight, shockwaves, embers, orbiting sparks).
 */

import { CONFIG, getFireTypeDisplayColor } from '../config.js';
import { assetUrl } from './assetUrl.js';
import { drawSpawnerAltarBase, drawSpawnerAltarFront } from './spawnerAltar.js';

/** Map icon size is HEX_RADIUS × this (see Renderer._spawnerAltarOptions). */
const ICON_PER_HEX = 1.594176;
const TYPE = CONFIG.FIRE_TYPE_FLAME;

let canvas = null;
let ctx = null;
let rafId = 0;
let running = false;
/** @type {HTMLImageElement|null} */
let img = null;
let lastCssW = 0;
let lastCssH = 0;

function motionScale() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 0 : 1;
}

function ensureImage() {
  if (img) return img;
  img = new Image();
  img.src = assetUrl('assets/images/items/flame_spawner.png');
  return img;
}

function ensureCanvas() {
  if (canvas?.isConnected) return canvas;
  canvas = document.querySelector('#storyPanel2 .story-spawner-fx');
  ctx = canvas?.getContext('2d') || null;
  return canvas;
}

function resize() {
  if (!canvas || !ctx) return 0;
  const wrap = canvas.parentElement;
  if (!wrap) return 0;
  const icon = wrap.clientWidth || 0;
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
  lastCssW = cssW;
  lastCssH = cssH;
  return icon;
}

function frame() {
  if (!running) return;
  const icon = resize();
  if (ctx && icon > 8) {
    const sprite = ensureImage();
    ctx.clearRect(0, 0, lastCssW, lastCssH);
    const options = {
      x: lastCssW * 0.5,
      y: lastCssH * 0.5,
      R: icon / ICON_PER_HEX,
      type: TYPE,
      color: getFireTypeDisplayColor(TYPE),
      seedKey: 'story-flame',
      time: performance.now() / 1000,
      motion: motionScale(),
      simplified: false,
      img: sprite,
      iconSize: icon,
    };
    drawSpawnerAltarBase(ctx, options);
    drawSpawnerAltarFront(ctx, options);
  }
  rafId = requestAnimationFrame(frame);
}

/**
 * Start or stop the story-panel spawner altar.
 * @param {boolean} active
 */
export function setStorySpawnerFxActive(active) {
  if (active) {
    if (running) return;
    if (!ensureCanvas()) return;
    ensureImage();
    running = true;
    rafId = requestAnimationFrame(frame);
    return;
  }
  running = false;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (ctx && canvas) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}
