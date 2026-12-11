const CHEV_PATH = '<path d="M3 2l6 6-6 6M12 2l6 6-6 6"/>';

export const BTN_CHEV_NEXT_HTML = `<svg class="btn-chev" viewBox="0 0 24 16" aria-hidden="true">${CHEV_PATH}</svg>`;
export const BTN_CHEV_BACK_HTML = `<svg class="btn-chev btn-chev--back" viewBox="0 0 24 16" aria-hidden="true">${CHEV_PATH}</svg>`;

function escapeText(text) {
  const span = document.createElement('span');
  span.textContent = String(text);
  return span.innerHTML;
}

/** Label + double chevron, matching the story panel buttons. `dir` is 'next' or 'back'. */
export function setChevronButtonLabel(btn, text, dir = 'next') {
  if (!btn) return;
  const label = `<span class="btn-chev-label">${escapeText(text)}</span>`;
  btn.innerHTML = dir === 'back' ? `${BTN_CHEV_BACK_HTML}${label}` : `${label}${BTN_CHEV_NEXT_HTML}`;
}
