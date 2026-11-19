const CHEEBRY_CORNER_GAP_W = 56;
const CHEEBRY_CORNER_GAP_H = 72;
/** Extra right padding on the full-height fallback, minus the bubble's normal 18px. */
const CHEEBRY_CORNER_BOOST = 45;

function ensureCheebryCornerFloats(bubble) {
  let lead = bubble.querySelector(':scope > .cheebry-corner-lead');
  let gap = bubble.querySelector(':scope > .cheebry-corner-gap');
  if (!lead) {
    lead = document.createElement('span');
    lead.className = 'cheebry-corner-lead';
    lead.setAttribute('aria-hidden', 'true');
    bubble.insertBefore(lead, bubble.firstChild);
  }
  if (!gap) {
    gap = document.createElement('span');
    gap.className = 'cheebry-corner-gap';
    gap.setAttribute('aria-hidden', 'true');
    if (lead.nextSibling) bubble.insertBefore(gap, lead.nextSibling);
    else bubble.appendChild(gap);
  }
  return { lead, gap };
}

function cheebryCornerBaseMax(bubble) {
  if (bubble.closest('#tutorialArrow, #hintArrow, .hint-arrow')) {
    const inline = parseFloat(bubble.style.maxWidth);
    return Number.isFinite(inline) && inline > 0 ? inline : 350;
  }
  if (!bubble.dataset.cheebryBaseMax) {
    const computed = parseFloat(getComputedStyle(bubble).maxWidth);
    bubble.dataset.cheebryBaseMax = String(Number.isFinite(computed) && computed > 0 ? computed : 280);
  }
  return parseFloat(bubble.dataset.cheebryBaseMax);
}

function cheebryLineOverlap(textEl, img) {
  if (!img || img.clientWidth < 10) return 0;
  const range = document.createRange();
  range.selectNodeContents(textEl);
  const cheebry = img.getBoundingClientRect();
  let overlap = 0;
  for (const line of range.getClientRects()) {
    if (line.width < 1 || line.bottom <= cheebry.top + 2 || line.top >= cheebry.bottom) continue;
    const into = line.right - (cheebry.left - 6);
    if (into > overlap) overlap = into;
  }
  return overlap;
}

function applyCheebryCornerFit(bubble, fitJson) {
  let fit;
  try {
    fit = JSON.parse(fitJson);
  } catch {
    return;
  }
  bubble.classList.toggle('cheebry-pad-full', !!fit.padFull);
  if (fit.maxWidth) bubble.style.maxWidth = `${fit.maxWidth}px`;
  if (fit.padFull) return;
  const { lead, gap } = ensureCheebryCornerFloats(bubble);
  lead.style.height = `${fit.lead || 0}px`;
  gap.style.height = `${fit.gapH || CHEEBRY_CORNER_GAP_H}px`;
  gap.style.width = `${fit.gapW || CHEEBRY_CORNER_GAP_W}px`;
}

function isCheebryCornerBubble(bubble, hasButton) {
  if (hasButton) return false;
  return bubble.classList.contains('tutorial-water-tank-bubble')
    || bubble.classList.contains('tutorial-hex-indicator-bubble')
    || !!bubble.closest('#tutorialArrow')
    || !!bubble.closest('#hintArrow, .hint-arrow');
}

/**
 * No-button tutorial and tip bubbles: keep the top lines full width and indent only
 * the lines that sit beside Cheebry. Short copy keeps the full-height right pad.
 * Safe to call every frame — it remeasures only when the copy or width changes.
 */
export function fitCheebryCornerWrap(bubble) {
  if (!bubble || bubble.getClientRects().length === 0) return;
  const textEl = bubble.querySelector('.tutorial-speech-bubble-text');
  if (!textEl) return;
  const btn = bubble.querySelector('.tutorial-speech-bubble-btn');
  const hasButton = !!(btn && btn.style.display !== 'none');
  if (!isCheebryCornerBubble(bubble, hasButton)) {
    bubble.classList.remove('cheebry-pad-full');
    delete bubble.dataset.cheebryFit;
    delete bubble.dataset.cheebryFitSig;
    return;
  }

  const baseMax = cheebryCornerBaseMax(bubble);
  const boxSizing = getComputedStyle(bubble).boxSizing;
  const sig = `${textEl.textContent}|${Math.round(baseMax)}|${boxSizing}`;
  if (bubble.dataset.cheebryFitSig === sig && bubble.dataset.cheebryFit) {
    applyCheebryCornerFit(bubble, bubble.dataset.cheebryFit);
    return;
  }

  const { lead, gap } = ensureCheebryCornerFloats(bubble);
  const wideMax = boxSizing === 'border-box' ? baseMax : baseMax + CHEEBRY_CORNER_BOOST;

  bubble.classList.add('cheebry-pad-full');
  bubble.style.maxWidth = `${baseMax}px`;
  const paddedHeight = textEl.getBoundingClientRect().height;
  if (paddedHeight <= CHEEBRY_CORNER_GAP_H + 4) {
    const fit = JSON.stringify({ padFull: true, maxWidth: baseMax, lead: 0, gapH: CHEEBRY_CORNER_GAP_H, gapW: CHEEBRY_CORNER_GAP_W });
    bubble.dataset.cheebryFitSig = sig;
    bubble.dataset.cheebryFit = fit;
    applyCheebryCornerFit(bubble, fit);
    return;
  }

  bubble.classList.remove('cheebry-pad-full');
  bubble.style.maxWidth = `${wideMax}px`;
  let gapW = CHEEBRY_CORNER_GAP_W;
  const gapH = CHEEBRY_CORNER_GAP_H;
  gap.style.width = `${gapW}px`;
  gap.style.height = `${gapH}px`;

  const placeLead = (leadPx) => {
    lead.style.height = `${leadPx}px`;
    const textRect = textEl.getBoundingClientRect();
    const gapRect = gap.getBoundingClientRect();
    return gapRect.bottom - textRect.bottom;
  };
  const fitLead = () => {
    let lo = 0;
    let hi = 320;
    let best = 0;
    for (let i = 0; i < 9; i++) {
      const mid = Math.round((lo + hi) / 2);
      if (placeLead(mid) <= 2) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    placeLead(best);
    return best;
  };

  let leadPx = fitLead();
  const img = bubble.querySelector('.cheebry-helper');
  const overlap = cheebryLineOverlap(textEl, img);
  if (overlap > 1) {
    gapW = Math.min(88, Math.ceil(gapW + overlap));
    gap.style.width = `${gapW}px`;
    leadPx = fitLead();
  }

  const fit = JSON.stringify({ padFull: false, maxWidth: wideMax, lead: leadPx, gapH, gapW });
  bubble.dataset.cheebryFitSig = sig;
  bubble.dataset.cheebryFit = fit;
  applyCheebryCornerFit(bubble, fit);
}
