// Character speech bubbles (hero / boss / neutral): shared placement, entrance and exit.

/** Matches the `.csb-out` animation in style.css. */
export const SPEECH_BUBBLE_OUT_MS = 240;

/** Closest the tail may sit to a bubble edge, in unscaled px (clears the chamfered corners). */
const TAIL_EDGE_PAD = 30;

/**
 * @param {string} className
 * @param {string} html
 * @param {HTMLElement} [parent]
 * @returns {HTMLDivElement}
 */
export function createSpeechBubble(className, html, parent = document.body) {
  const bubble = document.createElement('div');
  bubble.className = className;
  bubble.innerHTML = html;
  bubble.style.position = 'fixed';
  bubble.style.opacity = '0';
  parent.appendChild(bubble);
  return bubble;
}

/**
 * Seat a bubble so its bottom edge sits on `bottomY` and its tail points at `tailX`.
 * The box clamps inside the viewport; the tail slides along the bottom edge so it
 * keeps aiming at the speaker. `scale` grows the bubble about the tail tip.
 * @param {HTMLElement} bubble
 * @param {number} tailX - Viewport x the tail points at
 * @param {number} bottomY - Viewport y of the bubble's bottom edge
 * @param {{ centerX?: number, align?: 'center'|'right', scale?: number, padding?: number }} [options]
 *   `centerX` is where the box centers (or its right edge for `align: 'right'`); defaults to `tailX`.
 */
export function placeSpeechBubble(bubble, tailX, bottomY, options = {}) {
  if (!bubble) return;
  const width = bubble.offsetWidth;
  const height = bubble.offsetHeight;
  if (!width || !height) return;
  const scale = options.scale > 0 ? options.scale : 1;
  const padding = options.padding ?? 12;
  const anchorX = options.centerX ?? tailX;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const visW = width * scale;
  let visLeft = options.align === 'right' ? anchorX - visW : anchorX - visW / 2;
  visLeft = Math.max(padding, Math.min(vw - padding - visW, visLeft));
  if (visW > vw - padding * 2) visLeft = (vw - visW) / 2;

  const edge = Math.min(TAIL_EDGE_PAD, width / 2) * scale;
  const tailVis = Math.max(visLeft + edge, Math.min(visLeft + visW - edge, tailX));
  const tailLocal = (tailVis - visLeft) / scale;
  const left = visLeft - tailLocal * (1 - scale);

  let bottom = Math.min(vh - padding, bottomY);
  bottom = Math.max(padding + height * scale, bottom);
  const top = bottom - height;

  const key = `${left.toFixed(1)}|${top.toFixed(1)}|${tailLocal.toFixed(1)}|${scale}`;
  if (bubble._csbPlaceKey === key) return;
  bubble._csbPlaceKey = key;
  bubble.style.left = `${left}px`;
  bubble.style.top = `${top}px`;
  bubble.style.setProperty('--tail-x', `${tailLocal}px`);
  bubble.style.scale = scale === 1 ? '' : String(scale);
}

/** Fade a bubble in with the tail-anchored pop. Safe to call again on a hidden bubble. */
export function revealSpeechBubble(bubble) {
  if (!bubble?.isConnected) return;
  bubble.classList.remove('csb-out', 'csb-in');
  void bubble.offsetWidth;
  bubble.classList.add('csb-in');
  bubble.style.opacity = '1';
}

/**
 * Fade a bubble out (shrinks back toward the speaker).
 * @param {HTMLElement} bubble
 * @param {{ remove?: boolean }} [options] - `remove` (default true) detaches it once the fade ends
 */
export function dismissSpeechBubble(bubble, options = {}) {
  if (!bubble) return;
  bubble.classList.remove('csb-in');
  bubble.classList.add('csb-out');
  bubble.style.opacity = '0';
  if (options.remove === false) return;
  setTimeout(() => {
    if (bubble.classList.contains('csb-out')) bubble.remove();
  }, SPEECH_BUBBLE_OUT_MS);
}
