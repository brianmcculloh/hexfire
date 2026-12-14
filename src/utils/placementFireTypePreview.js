// Animated fire-type previews for placement modal "new fire type" cards.

import { CONFIG } from '../config.js';

/** Layout box for the hex slot in the placement card (unchanged from the old static hex). */
export const PLACEMENT_NEW_FIRE_HEX_CSS_SIZE = 100;
/** Larger bitmap so ground glow can fade before the canvas edge (avoids a square clip). */
const PREVIEW_CANVAS_CSS_SIZE = 168;
/** Hex center within the 100×100 slot (legacy 74×89 hex: top 15px). */
const SLOT_CENTER_X = PLACEMENT_NEW_FIRE_HEX_CSS_SIZE * 0.5;
const SLOT_CENTER_Y = 15 + 89 * 0.5;
const PREVIEW_CANVAS_OFFSET_X = SLOT_CENTER_X - PREVIEW_CANVAS_CSS_SIZE * 0.5;
const PREVIEW_CANVAS_OFFSET_Y = SLOT_CENTER_Y - PREVIEW_CANVAS_CSS_SIZE * 0.5;
const PREVIEW_CENTER_X = PREVIEW_CANVAS_CSS_SIZE * 0.5;
const PREVIEW_CENTER_Y = PREVIEW_CANVAS_CSS_SIZE * 0.5;
const PREVIEW_VISUAL_SCALE = 89 / (2 * (CONFIG.HEX_RADIUS || 40));

let rafId = 0;
/** @type {HTMLElement | null} */
let activeRoot = null;
/** @type {Array<{ fireType: string, state: { animationKey: string, sparks: object[], spawnAcc: number } }>} */
let entries = [];
let lastTs = 0;

/**
 * @param {HTMLElement} root
 * @param {import('./renderer.js').Renderer} renderer
 */
export function mountPlacementFireTypePreviews(root, renderer) {
  stopPlacementFireTypePreviews();
  if (!root || !renderer) return;

  const canvases = root.querySelectorAll('.placement-new-fire-type-hex-canvas[data-fire-type]');
  if (!canvases.length) return;

  entries = [];
  canvases.forEach((canvas) => {
    const fireType = canvas.getAttribute('data-fire-type');
    if (!fireType) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = PREVIEW_CANVAS_CSS_SIZE;
    const cssH = PREVIEW_CANVAS_CSS_SIZE;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.left = `${PREVIEW_CANVAS_OFFSET_X}px`;
    canvas.style.top = `${PREVIEW_CANVAS_OFFSET_Y}px`;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const animationKey = `fire-preview-${fireType.replace(/[^a-z0-9_-]/gi, '')}-0,0`;
    renderer.animatedValues?.set(animationKey, 1);

    entries.push({
      canvas,
      ctx,
      fireType,
      dpr,
      state: {
        animationKey,
        sparks: [],
        spawnAcc: 0,
      },
    });
  });

  if (!entries.length) return;

  activeRoot = root;
  lastTs = performance.now();

  const tick = (ts) => {
    if (!activeRoot) return;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    for (let i = 0; i < entries.length; i++) {
      const { ctx, fireType, state, dpr } = entries[i];
      ctx.clearRect(0, 0, PREVIEW_CANVAS_CSS_SIZE, PREVIEW_CANVAS_CSS_SIZE);
      renderer.drawPlacementFireTypePreview(
        ctx,
        PREVIEW_CENTER_X,
        PREVIEW_CENTER_Y,
        PREVIEW_VISUAL_SCALE,
        fireType,
        state,
        dt,
        PREVIEW_CANVAS_CSS_SIZE,
      );
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

export function stopPlacementFireTypePreviews() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  activeRoot = null;
  entries = [];
}