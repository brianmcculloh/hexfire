/**
 * Hero-blessing hologram polish for map sprites + inventory icons.
 *
 * Same iridescent source-atop foil on both surfaces (opaque sprite pixels only).
 */

import {
  CONFIG,
  areHeroBlessingVisualsEnabled,
  getHeroBlessingVisualTargets,
  getHeroBlessingVisualTargetsFingerprint,
} from '../config.js';

/** @type {string} */
let lastDomFingerprint = '\0';

/** Reused scratch canvas for source-atop holo compositing (avoids per-frame alloc). */
let holoScratch = null;
let holoScratchCtx = null;

/** @type {WeakMap<HTMLElement, { canvases: HTMLCanvasElement[], phase: number }>} */
const inventoryHoloBindings = new WeakMap();

/** Active inventory/HUD cards with live holo canvases (for the RAF tick). */
/** @type {Set<HTMLElement>} */
const inventoryHoloCards = new Set();

let lastInventoryHoloPaintSec = 0;

/**
 * Mark a DOM node as a blessing visual target and apply the current class state.
 * @param {HTMLElement|null|undefined} el
 * @param {string} targetKey - e.g. "tower:jet" or "item:suppression-bomb"
 * @param {boolean} blessed
 */
export function markHeroBlessingTarget(el, targetKey, blessed) {
  if (!el) return;
  el.dataset.heroBlessingTarget = targetKey;
  const showBlessed = !!blessed && areHeroBlessingVisualsEnabled();
  el.classList.toggle('hero-blessed', showBlessed);
  if (showBlessed) ensureInventoryHoloLayers(el);
  else teardownInventoryHoloLayers(el);
}

/**
 * Toggle `.hero-blessed` on marked inventory / HUD nodes when targets change.
 * Cheap: no-ops until the fingerprint changes (e.g. survival hero rotation).
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
export function syncHeroBlessingDomClasses(gameState) {
  const targets = getHeroBlessingVisualTargets(gameState);
  const fp = getHeroBlessingVisualTargetsFingerprint(targets);
  if (fp === lastDomFingerprint) return;
  lastDomFingerprint = fp;

  const nodes = document.querySelectorAll('[data-hero-blessing-target]');
  for (let i = 0; i < nodes.length; i++) {
    const el = /** @type {HTMLElement} */ (nodes[i]);
    const key = el.getAttribute('data-hero-blessing-target') || '';
    let blessed = false;
    if (key.startsWith('tower:')) {
      blessed = !!targets.towers?.has(key.slice(6));
    } else if (key.startsWith('item:')) {
      blessed = !!targets.items?.has(key.slice(5));
    }
    const showBlessed = blessed && areHeroBlessingVisualsEnabled();
    el.classList.toggle('hero-blessed', showBlessed);
    if (showBlessed) ensureInventoryHoloLayers(el);
    else teardownInventoryHoloLayers(el);
  }
}

/** Force next sync to re-apply (after inventory rebuild). */
export function invalidateHeroBlessingDomSync() {
  lastDomFingerprint = '\0';
}

/** Strip mistaken holo canvases from map-bottom power-up HUD (class-only layout). */
export function repairBottomEdgePowerUpHudHolos() {
  const root = document.querySelector('.bottom-edge-power-ups');
  if (!root) return;
  root.querySelectorAll('.power-up-indicator').forEach((el) => {
    teardownInventoryHoloLayers(/** @type {HTMLElement} */ (el));
  });
}

/**
 * Stable phase from an id string so blessed entities don't pulse in lockstep.
 * @param {string} seedKey
 * @returns {number}
 */
export function heroBlessingPhaseFromSeed(seedKey) {
  if (!seedKey) return 0;
  let h = 0;
  for (let i = 0; i < seedKey.length; i++) h = (h * 31 + seedKey.charCodeAt(i)) | 0;
  return (((h >>> 0) % 1000) / 1000) * Math.PI * 2;
}

/**
 * @param {number} cssW
 * @param {number} cssH
 * @returns {CanvasRenderingContext2D|null}
 */
function getHoloScratchCtx(cssW, cssH) {
  const w = Math.max(1, Math.ceil(cssW));
  const h = Math.max(1, Math.ceil(cssH));
  if (!holoScratch) {
    holoScratch = document.createElement('canvas');
    holoScratchCtx = holoScratch.getContext('2d', { alpha: true });
  }
  if (!holoScratchCtx) return null;
  if (holoScratch.width !== w || holoScratch.height !== h) {
    holoScratch.width = w;
    holoScratch.height = h;
  }
  return holoScratchCtx;
}

/** Foil hue / sweep speed (sec⁻¹ scale on `nowSec`). */
const HERO_BLESSING_HOLO_TIME_SCALE = 2.16;

/** Cached map holo blits — recomposite at {@link getHeroBlessingHoloTimeBucket} rate, blit every frame. */
/** @type {Map<string, { canvas: HTMLCanvasElement, bucket: number, pw: number, ph: number }>} */
const mapHoloBlitCache = new Map();

/**
 * Quantized time bucket for blessing holo animation (shared map + inventory).
 * @param {number} nowSec
 * @returns {number}
 */
export function getHeroBlessingHoloTimeBucket(nowSec) {
  const interval = Math.max(
    1 / 60,
    Number(CONFIG.HERO_BLESSING_INVENTORY_HOLO_INTERVAL_SEC) || 1 / 24
  );
  return Math.floor(nowSec / interval);
}

/** Drop cached map holo bitmaps (placement / settings). */
export function purgeMapHoloBlitCache() {
  mapHoloBlitCache.clear();
}

/**
 * Paint holo-tinted sprite into `sctx` (0,0)–(pw,ph). Caller sizes the canvas.
 * @param {CanvasRenderingContext2D} sctx
 * @param {CanvasImageSource} sprite
 * @param {number} pw
 * @param {number} ph
 * @param {number} nowSec
 * @param {number} phase
 * @param {{ objectFit?: 'fill'|'contain', fastHolo?: boolean }} options
 */
function compositeBlessedSprite(sctx, sprite, pw, ph, nowSec, phase, options = {}) {
  const contain = options.objectFit === 'contain';
  const fastHolo = options.fastHolo !== false;
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.globalCompositeOperation = 'source-over';
  sctx.globalAlpha = 1;
  sctx.clearRect(0, 0, pw, ph);
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = fastHolo ? 'medium' : 'high';
  const placed = drawSpriteIntoBox(sctx, sprite, pw, ph, contain);
  paintIridescentHolo(sctx, pw, ph, nowSec, phase, { fastHolo });
  sctx.globalCompositeOperation = 'destination-in';
  sctx.drawImage(
    /** @type {CanvasImageSource} */ (sprite),
    placed.ox,
    placed.oy,
    placed.dw,
    placed.dh
  );
  sctx.globalCompositeOperation = 'source-over';
}

/**
 * Paint a money/security-thread hologram onto opaque sprite pixels already on `sctx`.
 * @param {CanvasRenderingContext2D} sctx
 * @param {number} w
 * @param {number} h
 * @param {number} nowSec
 * @param {number} phase
 */
function paintIridescentHolo(sctx, w, h, nowSec, phase, options = {}) {
  const fast = options.fastHolo === true;
  const t = nowSec * HERO_BLESSING_HOLO_TIME_SCALE + phase;
  const hue = (t * 55) % 360;
  const ang = t * 0.85;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const reach = Math.max(w, h) * 0.85;
  const x0 = cx + Math.cos(ang) * reach;
  const y0 = cy + Math.sin(ang) * reach;
  const x1 = cx - Math.cos(ang) * reach;
  const y1 = cy - Math.sin(ang) * reach;

  sctx.globalCompositeOperation = 'source-atop';
  const g = sctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, `hsla(${hue % 360}, 95%, 58%, 0.34)`);
  g.addColorStop(0.2, `hsla(${(hue + 55) % 360}, 92%, 62%, 0.28)`);
  g.addColorStop(0.4, `hsla(${(hue + 120) % 360}, 95%, 60%, 0.32)`);
  g.addColorStop(0.6, `hsla(${(hue + 185) % 360}, 90%, 58%, 0.28)`);
  g.addColorStop(0.8, `hsla(${(hue + 250) % 360}, 95%, 62%, 0.3)`);
  g.addColorStop(1, `hsla(${(hue + 310) % 360}, 92%, 58%, 0.34)`);
  sctx.fillStyle = g;
  sctx.fillRect(0, 0, w, h);

  if (!fast) {
    const g2 = sctx.createLinearGradient(0, h, w, 0);
    g2.addColorStop(0, `hsla(${(hue + 40) % 360}, 85%, 55%, 0.2)`);
    g2.addColorStop(0.5, `hsla(${(hue + 160) % 360}, 80%, 60%, 0.16)`);
    g2.addColorStop(1, `hsla(${(hue + 280) % 360}, 85%, 55%, 0.2)`);
    sctx.fillStyle = g2;
    sctx.fillRect(0, 0, w, h);
  }

  sctx.globalCompositeOperation = 'source-over';
}

/**
 * Draw sprite into a box, optionally matching CSS object-fit: contain (inventory icons).
 * @param {CanvasRenderingContext2D} sctx
 * @param {CanvasImageSource} sprite
 * @param {number} boxW
 * @param {number} boxH
 * @param {boolean} contain
 * @returns {{ ox: number, oy: number, dw: number, dh: number }}
 */
function drawSpriteIntoBox(sctx, sprite, boxW, boxH, contain) {
  const nw =
    /** @type {HTMLImageElement} */ (sprite).naturalWidth ||
    /** @type {HTMLCanvasElement} */ (sprite).width ||
    0;
  const nh =
    /** @type {HTMLImageElement} */ (sprite).naturalHeight ||
    /** @type {HTMLCanvasElement} */ (sprite).height ||
    0;
  if (!(nw > 0) || !(nh > 0)) {
    sctx.drawImage(/** @type {CanvasImageSource} */ (sprite), 0, 0, boxW, boxH);
    return { ox: 0, oy: 0, dw: boxW, dh: boxH };
  }
  if (!contain) {
    sctx.drawImage(/** @type {CanvasImageSource} */ (sprite), 0, 0, boxW, boxH);
    return { ox: 0, oy: 0, dw: boxW, dh: boxH };
  }
  const scale = Math.min(boxW / nw, boxH / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  const ox = (boxW - dw) / 2;
  const oy = (boxH - dh) / 2;
  sctx.drawImage(/** @type {CanvasImageSource} */ (sprite), ox, oy, dw, dh);
  return { ox, oy, dw, dh };
}

/**
 * Draw `sprite` with an animated hologram tint clipped to its opaque pixels.
 * @param {CanvasRenderingContext2D} ctx - destination (already transformed)
 * @param {CanvasImageSource} sprite
 * @param {number} dx
 * @param {number} dy
 * @param {number} w
 * @param {number} h
 * @param {number} nowSec
 * @param {number} phase
 * @param {{ objectFit?: 'fill'|'contain', fastHolo?: boolean, mapCacheKey?: string }} [options]
 * @returns {boolean} true if holo blit succeeded; false if caller should fall back
 */
export function drawSpriteWithHeroBlessingHolo(ctx, sprite, dx, dy, w, h, nowSec, phase, options = {}) {
  if (!areHeroBlessingVisualsEnabled()) return false;
  if (!ctx || !sprite || !(w > 0) || !(h > 0)) return false;

  const pw = Math.max(1, Math.round(w));
  const ph = Math.max(1, Math.round(h));
  const holoOpts = {
    objectFit: options.objectFit,
    fastHolo: options.fastHolo !== false,
  };

  const mapCacheKey = options.mapCacheKey;
  if (mapCacheKey) {
    const bucket = getHeroBlessingHoloTimeBucket(nowSec);
    let entry = mapHoloBlitCache.get(mapCacheKey);
    if (entry && entry.bucket === bucket && entry.pw === pw && entry.ph === ph) {
      ctx.drawImage(entry.canvas, dx, dy, w, h);
      return true;
    }
    if (!entry) {
      const max =
        Math.max(32, Math.floor(Number(CONFIG.HERO_BLESSING_MAP_HOLO_CACHE_MAX) || 384));
      if (mapHoloBlitCache.size >= max) {
        const first = mapHoloBlitCache.keys().next().value;
        if (first != null) mapHoloBlitCache.delete(first);
      }
      entry = { canvas: document.createElement('canvas'), bucket: -1, pw: 0, ph: 0 };
      mapHoloBlitCache.set(mapCacheKey, entry);
    }
    if (entry.canvas.width !== pw || entry.canvas.height !== ph) {
      entry.canvas.width = pw;
      entry.canvas.height = ph;
    }
    const cacheCtx = entry.canvas.getContext('2d');
    if (!cacheCtx) return false;
    compositeBlessedSprite(cacheCtx, sprite, pw, ph, nowSec, phase, holoOpts);
    entry.bucket = bucket;
    entry.pw = pw;
    entry.ph = ph;
    ctx.drawImage(entry.canvas, dx, dy, w, h);
    return true;
  }

  const sctx = getHoloScratchCtx(w, h);
  if (!sctx || !holoScratch) return false;
  const sw = holoScratch.width;
  const sh = holoScratch.height;
  compositeBlessedSprite(sctx, sprite, sw, sh, nowSec, phase, holoOpts);
  ctx.drawImage(holoScratch, dx, dy, w, h);
  return true;
}

/**
 * CSS layout box for an inventory img (matches the element box object-fit uses).
 * Prefer inline width/height; never fall back to a square container guess.
 * @param {HTMLImageElement} img
 * @returns {{ w: number, h: number }}
 */
function getImgDisplaySize(img) {
  const styleW = parseFloat(img.style.width);
  const styleH = parseFloat(img.style.height);
  const hasW = Number.isFinite(styleW) && styleW > 0;
  const hasH = Number.isFinite(styleH) && styleH > 0;
  const nw = img.naturalWidth || 0;
  const nh = img.naturalHeight || 0;

  if (hasW && hasH) return { w: styleW, h: styleH };
  if (hasH && nw > 0 && nh > 0) return { w: styleH * (nw / nh), h: styleH };
  if (hasW && nw > 0 && nh > 0) return { w: styleW, h: styleW * (nh / nw) };

  // offset* is pre-transform layout size (correct for rotate(90deg) icons).
  const ow = img.offsetWidth;
  const oh = img.offsetHeight;
  if (ow > 0 && oh > 0) return { w: ow, h: oh };
  if (nw > 0 && nh > 0) return { w: nw, h: nh };
  return { w: 1, h: 1 };
}

/**
 * Host for anchoring inventory holo overlays (.icon-inner when present).
 * @param {HTMLImageElement} img
 * @returns {HTMLElement|null}
 */
function getInventoryHoloAnchorHost(img) {
  return (
    img.closest('.icon-inner') ||
    img.closest('.icon') ||
    (img.parentElement instanceof HTMLElement ? img.parentElement : null)
  );
}

/** True when the img participates in normal (flex) layout — canvas as a sibling would shove it sideways. */
function isInventoryImgInDocumentFlow(img) {
  const pos = (img.style.position || '').trim() || getComputedStyle(img).position;
  return pos === 'static' || pos === 'relative';
}

/**
 * @param {HTMLImageElement} img
 */
function saveImgPreHoloInlineLayout(img) {
  if (img.dataset.heroHoloSavedLayout === '1') return;
  img.dataset.heroHoloSavedLayout = '1';
  img.dataset.heroHoloOrigPosition = img.style.position;
  img.dataset.heroHoloOrigLeft = img.style.left;
  img.dataset.heroHoloOrigTop = img.style.top;
  img.dataset.heroHoloOrigMargin = img.style.margin;
  img.dataset.heroHoloOrigTransform = img.style.transform;
}

/**
 * @param {HTMLImageElement} img
 */
function restoreImgPreHoloInlineLayout(img) {
  if (img.dataset.heroHoloSavedLayout !== '1') return;
  img.style.position = img.dataset.heroHoloOrigPosition || '';
  img.style.left = img.dataset.heroHoloOrigLeft || '';
  img.style.top = img.dataset.heroHoloOrigTop || '';
  img.style.margin = img.dataset.heroHoloOrigMargin || '';
  img.style.transform = img.dataset.heroHoloOrigTransform || '';
  img.removeAttribute('data-hero-holo-saved-layout');
  img.removeAttribute('data-hero-holo-orig-position');
  img.removeAttribute('data-hero-holo-orig-left');
  img.removeAttribute('data-hero-holo-orig-top');
  img.removeAttribute('data-hero-holo-orig-margin');
  img.removeAttribute('data-hero-holo-orig-transform');
}

/**
 * @param {HTMLElement} host
 */
function saveIconInnerHostPreHoloLayout(host) {
  if (!host || host.dataset.heroHoloHostSaved === '1') return;
  host.dataset.heroHoloHostSaved = '1';
  host.dataset.heroHoloOrigHostWidth = host.style.width;
  host.dataset.heroHoloOrigHostHeight = host.style.height;
}

/**
 * @param {HTMLElement|null|undefined} host
 */
function restoreIconInnerHostPreHoloLayout(host) {
  if (!host || host.dataset.heroHoloHostSaved !== '1') return;
  host.style.width = host.dataset.heroHoloOrigHostWidth || '';
  host.style.height = host.dataset.heroHoloOrigHostHeight || '';
  host.removeAttribute('data-hero-holo-host-saved');
  host.removeAttribute('data-hero-holo-orig-host-width');
  host.removeAttribute('data-hero-holo-orig-host-height');
}

/** Inventory `.icon-inner` centers with transform; pixel anchoring collapses the host when img leaves flow. */
function shouldCenterIconInnerHoloHost(host, img) {
  return (
    !!host?.classList.contains('icon-inner')
    && !!host.closest('.inventory-item .icon')
    && isInventoryImgInDocumentFlow(img)
  );
}

/**
 * Stack the holo canvas on the img without adding a second flex sibling (bombs, shields, etc.).
 * Tower sprites are already position:absolute — we only snap in-flow item icons.
 * @param {HTMLImageElement} img
 * @param {HTMLCanvasElement} canvas
 * @param {number} cssW
 * @param {number} cssH
 * @returns {boolean}
 */
function anchorInventoryHoloCanvasToImg(img, canvas, cssW, cssH) {
  if (!img?.isConnected || !canvas) return false;
  if (!(img.offsetWidth > 0 && img.offsetHeight > 0)) return false;

  const host = getInventoryHoloAnchorHost(img);
  if (!host) return false;

  if (getComputedStyle(host).position === 'static') {
    host.style.position = 'relative';
  }

  const inFlow = isInventoryImgInDocumentFlow(img);
  const centerInIconInner = shouldCenterIconInnerHoloHost(host, img);

  let canvasLeft = img.style.left;
  let canvasTop = img.style.top;
  const centerTransform = 'translate(-50%, -50%)';

  if (inFlow && centerInIconInner) {
    saveImgPreHoloInlineLayout(img);
    saveIconInnerHostPreHoloLayout(host);
    const hostW = Math.max(host.offsetWidth, cssW, 1);
    const hostH = Math.max(host.offsetHeight, cssH, 1);
    host.style.width = `${hostW}px`;
    host.style.height = `${hostH}px`;

    img.style.position = 'absolute';
    img.style.left = '50%';
    img.style.top = '50%';
    img.style.margin = '0';
    const priorTransform = (img.dataset.heroHoloOrigTransform || '').trim();
    img.style.transform = priorTransform && priorTransform !== 'none'
      ? `${centerTransform} ${priorTransform}`
      : centerTransform;

    canvasLeft = '50%';
    canvasTop = '50%';
  } else if (inFlow) {
    const hostRect = host.getBoundingClientRect();
    const imgRect = img.getBoundingClientRect();
    const left = imgRect.left - hostRect.left;
    const top = imgRect.top - hostRect.top;
    saveImgPreHoloInlineLayout(img);
    img.style.position = 'absolute';
    img.style.left = `${left}px`;
    img.style.top = `${top}px`;
    img.style.margin = '0';
    canvasLeft = `${left}px`;
    canvasTop = `${top}px`;
  }

  canvas.style.position = 'absolute';
  canvas.style.left = canvasLeft;
  canvas.style.top = canvasTop;
  canvas.style.margin = '0';
  // Already-absolute sprites (inventory towers) centre themselves with their own translate/rotate.
  canvas.style.transform = centerInIconInner || !inFlow ? img.style.transform : '';
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.style.zIndex = '1';
  canvas.dataset.holoAnchored = '1';
  return true;
}

/**
 * Bind canvases over each icon img so we can run the same map foil effect.
 * @param {HTMLElement} cardEl
 */
function isBottomEdgePowerUpHud(cardEl) {
  if (!cardEl) return false;
  if (cardEl.classList?.contains('power-up-indicator')) return true;
  return !!cardEl.closest?.('.bottom-edge-power-ups');
}

function ensureInventoryHoloLayers(cardEl) {
  // Bottom-edge HUD icons use class-based layout (not .inventory-item wrappers).
  // Holo canvases only copy inline styles, so they break positioning and hide the img.
  // Marking can run before the node is appended (`.closest` fails); class check covers that.
  if (isBottomEdgePowerUpHud(cardEl)) {
    teardownInventoryHoloLayers(cardEl);
    return;
  }
  if (!cardEl || inventoryHoloBindings.has(cardEl)) {
    if (cardEl) inventoryHoloCards.add(cardEl);
    return;
  }

  const imgs = cardEl.querySelectorAll('img');
  if (!imgs.length) return;

  const phase = heroBlessingPhaseFromSeed(
    cardEl.id || cardEl.dataset.heroBlessingTarget || 'inventory'
  );
  /** @type {HTMLCanvasElement[]} */
  const canvases = [];

  imgs.forEach((img, index) => {
    // Skip UI chrome (supercharge bolts, details button, etc.)
    if (
      img.closest('.tower-frame-supercharge-badges') ||
      img.closest('.tower-frame-supercharger-tokens') ||
      img.closest('.inventory-tower-broken-hammer') ||
      img.closest('.tower-details-btn') ||
      img.classList.contains('tower-frame-supercharge-badge') ||
      img.classList.contains('tower-frame-supercharger-token')
    ) {
      return;
    }

    // Snapshot layout box before we hide the img.
    const { w: cssW, h: cssH } = getImgDisplaySize(img);

    const canvas = document.createElement('canvas');
    canvas.className = 'hero-blessing-holo-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.dataset.holoSourceIndex = String(index);
    canvas.dataset.holoCssW = String(cssW);
    canvas.dataset.holoCssH = String(cssH);
    // Inventory tower imgs use object-fit: contain — match that when blitting.
    const fit = (img.style.objectFit || '').trim() || 'contain';
    canvas.dataset.holoObjectFit = fit === 'contain' ? 'contain' : 'fill';

    // Copy positioning/transform from the img; lock the same layout box.
    canvas.style.cssText = img.style.cssText;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.style.visibility = 'visible';
    canvas.style.pointerEvents = 'none';
    canvas.style.opacity = '1';

    img.style.opacity = '0';
    img.dataset.heroHoloHidden = '1';

    img.parentNode?.insertBefore(canvas, img.nextSibling);
    // @ts-ignore
    canvas._holoImg = img;
    anchorInventoryHoloCanvasToImg(img, canvas, cssW, cssH);
    canvases.push(canvas);
  });

  if (!canvases.length) return;
  inventoryHoloBindings.set(cardEl, { canvases, phase });
  inventoryHoloCards.add(cardEl);
}

/**
 * @param {HTMLElement} cardEl
 */
function teardownInventoryHoloLayers(cardEl) {
  if (!cardEl) return;
  inventoryHoloCards.delete(cardEl);
  const binding = inventoryHoloBindings.get(cardEl);
  if (!binding) {
    // Still restore any leftover hidden imgs
    cardEl.querySelectorAll('img[data-hero-holo-hidden="1"]').forEach((img) => {
      const imgEl = /** @type {HTMLImageElement} */ (img);
      restoreIconInnerHostPreHoloLayout(getInventoryHoloAnchorHost(imgEl));
      restoreImgPreHoloInlineLayout(imgEl);
      imgEl.style.opacity = '';
      imgEl.style.visibility = '';
      imgEl.removeAttribute('data-hero-holo-hidden');
    });
    cardEl.querySelectorAll('canvas.hero-blessing-holo-canvas').forEach((c) => c.remove());
    return;
  }

  for (const canvas of binding.canvases) {
    // @ts-ignore
    const img = canvas._holoImg;
    if (img) {
      restoreIconInnerHostPreHoloLayout(getInventoryHoloAnchorHost(img));
      restoreImgPreHoloInlineLayout(img);
      img.style.opacity = '';
      img.style.visibility = '';
      img.removeAttribute('data-hero-holo-hidden');
    }
    canvas.remove();
  }
  inventoryHoloBindings.delete(cardEl);
}

/** Remove every inventory holo layer (settings toggle off). */
export function purgeAllHeroBlessingHolos() {
  purgeMapHoloBlitCache();
  for (const cardEl of [...inventoryHoloCards]) {
    teardownInventoryHoloLayers(cardEl);
  }
}

/**
 * Redraw inventory/HUD holo canvases (same foil as the map).
 * @param {number} [nowSec]
 */
export function tickInventoryHeroBlessingHolos(nowSec) {
  if (!areHeroBlessingVisualsEnabled() || !inventoryHoloCards.size) return;
  const t =
    nowSec ??
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  const interval = Math.max(
    1 / 60,
    Number(CONFIG.HERO_BLESSING_INVENTORY_HOLO_INTERVAL_SEC) || 1 / 24
  );
  if (t - lastInventoryHoloPaintSec < interval) return;
  lastInventoryHoloPaintSec = t;

  const maxDpr = Math.max(1, Number(CONFIG.HERO_BLESSING_INVENTORY_HOLO_MAX_DPR) || 1.5);
  const dpr = Math.min(maxDpr, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);

  for (const cardEl of inventoryHoloCards) {
    if (!cardEl.isConnected || !cardEl.classList.contains('hero-blessed')) {
      teardownInventoryHoloLayers(cardEl);
      continue;
    }
    const binding = inventoryHoloBindings.get(cardEl);
    if (!binding) continue;

    for (let i = 0; i < binding.canvases.length; i++) {
      const canvas = binding.canvases[i];
      // @ts-ignore
      const img = canvas._holoImg;
      if (!img || !img.complete || !(img.naturalWidth > 0)) continue;

      const cssW = Math.max(1, Number(canvas.dataset.holoCssW) || getImgDisplaySize(img).w);
      const cssH = Math.max(1, Number(canvas.dataset.holoCssH) || getImgDisplaySize(img).h);
      if (canvas.dataset.holoAnchored !== '1') {
        anchorInventoryHoloCanvasToImg(img, canvas, cssW, cssH);
      }
      const objectFit = canvas.dataset.holoObjectFit === 'contain' ? 'contain' : 'fill';
      const pw = Math.max(1, Math.round(cssW * dpr));
      const ph = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
        // Keep CSS box locked to the original img layout box (set at bind).
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      // Draw in device pixels directly — avoids dpr transform + scratch size mismatch.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pw, ph);
      drawSpriteWithHeroBlessingHolo(ctx, img, 0, 0, pw, ph, t, binding.phase + i * 0.37, {
        objectFit,
        fastHolo: true,
      });
    }
  }
}

/**
 * Per-frame blessing bookkeeping: inventory class sync + inventory holo tick.
 * Tower/bomb holograms on the map are applied during their own sprite blits.
 * @param {import('./renderer.js').Renderer} renderer
 */
export function drawHeroBlessingVisuals(renderer) {
  if (!areHeroBlessingVisualsEnabled()) {
    if (inventoryHoloCards.size) purgeAllHeroBlessingHolos();
    return;
  }
  syncHeroBlessingDomClasses(renderer?.gameState);
  tickInventoryHeroBlessingHolos();
}
