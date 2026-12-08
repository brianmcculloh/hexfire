/**
 * Short A24-style RGB split on the game canvas.
 * Boss casts get a brief fringe. The grove seal break gets a harder one.
 * The SVG filter lives in index.html (#hexfire-chroma).
 */

const FILTER_ID = 'hexfire-chroma';

let clearTimer = 0;

function reducedMotion() {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

/**
 * @param {{ ms?: number, px?: number }} [opts]
 */
export function triggerChromaticAberration(opts = {}) {
  if (typeof document === 'undefined') return;
  if (reducedMotion()) return;
  const canvas = document.getElementById('gameCanvas');
  const filter = document.getElementById(FILTER_ID);
  if (!canvas || !filter) return;

  const px = Math.max(1, Math.min(14, Number(opts.px) || 4));
  const ms = Math.max(160, Math.min(1400, Number(opts.ms) || 420));
  const red = filter.querySelector('#chromaOffsetR');
  const blue = filter.querySelector('#chromaOffsetB');
  if (red) red.setAttribute('dx', String(-px));
  if (blue) blue.setAttribute('dx', String(px));

  canvas.classList.add('chromatic-aberration');
  if (clearTimer) clearTimeout(clearTimer);
  clearTimer = window.setTimeout(() => {
    clearTimer = 0;
    canvas.classList.remove('chromatic-aberration');
  }, ms);
}
