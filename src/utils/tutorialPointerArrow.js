// Tutorial-style animated pointer (SVG + pulse) for exchange / trade rows.

const POINTER_TRAIL_1 = 'M15 3l9 6 9-6';
const POINTER_TRAIL_2 = 'M13 12l11 7 11-7';
const POINTER_HEAD = 'M5 22l19 8 19-8-19 23z';

/** @typedef {'right'|'left'|'up'|'down'} TutorialPointerDirection */

/**
 * @param {SVGElement} svg
 */
function appendTutorialPointerPaths(svg) {
  const trail1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  trail1.setAttribute('class', 'tutorial-pointer-trail tutorial-pointer-trail-1');
  trail1.setAttribute('d', POINTER_TRAIL_1);
  const trail2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  trail2.setAttribute('class', 'tutorial-pointer-trail tutorial-pointer-trail-2');
  trail2.setAttribute('d', POINTER_TRAIL_2);
  const head = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  head.setAttribute('class', 'tutorial-pointer-head');
  head.setAttribute('d', POINTER_HEAD);
  svg.append(trail1, trail2, head);
}

/**
 * Same pointer used in tips / tutorials (defaults to tutorial white + cyan trails).
 * @param {{
 *   direction?: TutorialPointerDirection,
 *   className?: string,
 *   sizePx?: number,
 * }} [options]
 * @returns {HTMLElement}
 */
export function createTutorialPointerArrow(options = {}) {
  const direction = options.direction || 'right';
  const sizePx = Number(options.sizePx);

  const root = document.createElement('span');
  root.className = [
    'ui-trade-pointer',
    `ui-trade-pointer--points-${direction}`,
    'artifact-trader-trade-arrow',
    options.className || '',
  ].filter(Boolean).join(' ');
  root.setAttribute('aria-hidden', 'true');

  if (Number.isFinite(sizePx) && sizePx > 0) {
    root.style.setProperty('--ui-trade-pointer-size', `${sizePx}px`);
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'tutorial-arrow-wrapper';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'tutorial-arrow-icon');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('aria-hidden', 'true');
  appendTutorialPointerPaths(svg);

  wrapper.appendChild(svg);
  root.appendChild(wrapper);
  return root;
}

/**
 * @param {Parameters<typeof createTutorialPointerArrow>[0]} [options]
 * @returns {string}
 */
export function tutorialPointerArrowOuterHtml(options = {}) {
  return createTutorialPointerArrow(options).outerHTML;
}