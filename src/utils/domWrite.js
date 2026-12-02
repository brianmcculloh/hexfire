/**
 * HUD writes that skip unchanged values. Writing the same text still replaces the text
 * node, and the next canvas font change then forces a style/layout pass mid-frame.
 */

/** @param {Element|null} el @param {*} value */
export function setTextIfChanged(el, value) {
  if (!el) return;
  const text = String(value);
  const node = el.firstChild;
  if (node && node === el.lastChild && node.nodeType === 3 && node.data === text) return;
  el.textContent = text;
}

/** @param {Element|null} el @param {string} name @param {string} value */
export function setAttrIfChanged(el, name, value) {
  if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** @param {HTMLElement|null} el @param {boolean} hidden */
export function setHiddenIfChanged(el, hidden) {
  if (el && el.hidden !== hidden) el.hidden = hidden;
}
