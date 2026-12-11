// Shared DOM for wave group complete + victory modals (reward grid + total earned)

import { CONFIG, applyCurrencyGainBonuses, getCurrencyGainBreakdown, getTownProtectionBonusFull, getPerfectWaveBonusCurrency, getVortexLevelForWaveGroup, getVortexLevelConfig, getArtifactById, getWaveExtinguishPar, getShieldItemSpriteFilename } from '../config.js';
import { assetUrl } from '../utils/assetUrl.js';
import { areHexalonSamplesUnlocked, getHexalonSampleGroupBonus } from './hexalonSampleSystem.js';
import { getGroupFeatStreakBonusCurrency, getPendingGroupFeatAwardBase } from './groupFeatSystem.js';
import {
  MODAL_LUCKIEST_FIGURE_CLASS,
  modalCurrencyFigureInlineStyle,
  stampModalCurrencyFigure,
} from '../utils/modal.js';

function moneyText(amount) {
  return `$${Math.round(Number(amount) || 0).toLocaleString('en-US')}`;
}

function moneyTextHtml(amount) {
  return `<span class="${MODAL_LUCKIEST_FIGURE_CLASS}">${moneyText(amount)}</span>`;
}

function escapeTooltipHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatMultiplier(value) {
  const rounded = Math.round(Number(value) * 1000) / 1000;
  return String(rounded);
}

function completedWaveGroup(gs) {
  return Math.max(1, Math.floor(Number(gs?.wave?.statsWaveGroup ?? gs?.waveSystem?.currentWaveGroup ?? gs?.wave?.currentGroup) || 1));
}

function completedWaveNumber(gs) {
  return Math.max(1, Math.floor(Number(gs?.wave?.statsCompletedWave ?? gs?.wave?.number) || 1));
}

function completedWaveInGroup(gs) {
  const per = CONFIG.WAVES_PER_GROUP || 5;
  return ((completedWaveNumber(gs) - 1) % per) + 1;
}

function fullProtectionLine(waveGroup) {
  const full = getTownProtectionBonusFull(waveGroup);
  const start = CONFIG.TOWN_PROTECTION_BONUS_BASE ?? 250;
  const step = CONFIG.TOWN_NO_FIRE_SPREAD_BONUS_PER_WAVE_GROUP ?? 50;
  return `${moneyText(start)} + wave group ${waveGroup} × ${moneyText(step)} = ${moneyText(full)}`;
}

/** How the stored grove-protection award was cut from the full wave-group payout. */
function groveDamageLines(gs, rawAward) {
  const waveGroup = completedWaveGroup(gs);
  const full = getTownProtectionBonusFull(waveGroup);
  const lines = [fullProtectionLine(waveGroup)];
  const town = gs?.gridSystem?.getTownCenter?.();
  const maxHealth = town?.maxTownHealth ? Math.round(town.maxTownHealth) : 0;
  const damage = Math.max(0, Number(gs?.gridSystem?.getTownDamageThisWave?.() || 0));
  if (maxHealth > 0) {
    const fraction = Math.min(1, Math.max(0, damage / maxHealth));
    const computed = Math.round((1 - fraction) * full);
    if (computed === rawAward) {
      if (damage <= 0) {
        lines.push('No grove damage, so the full bonus is paid');
      } else {
        const keptPct = Math.round((1 - fraction) * 1000) / 10;
        const damageText = Number.isInteger(damage)
          ? damage.toLocaleString('en-US')
          : damage.toLocaleString('en-US', { maximumFractionDigits: 1 });
        lines.push(`Lost ${damageText} / ${maxHealth.toLocaleString('en-US')} grove HP`);
        lines.push(`${keptPct}% kept → ${moneyText(rawAward)}`);
      }
    }
  }
  return lines;
}

/**
 * Hover copy for a dollar amount: reward formula, then each currency bonus in payout order.
 * @param {string} title
 * @param {string[]} prelude
 * @param {number} baseAmount - Before hero / Money specialty
 * @param {object} gameState
 */
export function currencyRewardTooltipHtml(title, prelude, baseAmount, gameState) {
  const breakdown = getCurrencyGainBreakdown(baseAmount, gameState);
  const rows = [`<div style="font-weight:bold;color:#FFFFFF;margin-bottom:6px;">${escapeTooltipHtml(title)}</div>`];
  for (const line of prelude) {
    if (line) rows.push(`<div style="color:#DDDDDD;font-size:12px;line-height:1.35;">${escapeTooltipHtml(line)}</div>`);
  }
  rows.push(`<div style="margin-top:8px;color:#FFFFFF;">Base ${moneyTextHtml(breakdown.base)}</div>`);
  if (breakdown.steps.length === 0) {
    rows.push('<div style="color:#AAAAAA;font-size:12px;">No currency bonuses</div>');
  }
  for (const step of breakdown.steps) {
    if (step.kind === 'hero') {
      rows.push(`<div style="color:#7DD3FC;">${escapeTooltipHtml(step.name)} × ${formatMultiplier(step.multiplier)} → ${moneyTextHtml(step.amount)}</div>`);
    } else if (step.kind === 'money') {
      const rank = step.keyword
        ? step.keyword.charAt(0) + step.keyword.slice(1).toLowerCase()
        : '';
      const label = `Money Specialty +${step.percent}%`;
      const who = rank ? `${rank} ${label}` : label;
      rows.push(`<div style="color:#FFE566;">${escapeTooltipHtml(who)} = ${moneyTextHtml(step.amount)}</div>`);
    }
  }
  rows.push(`<div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.15);color:#00FF88;">${moneyTextHtml(breakdown.amount)}</div>`);
  return `<div style="font-size:13px;line-height:1.4;max-width:280px;">${rows.join('')}</div>`;
}

export function escapeHtmlAttribute(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

/** @param {string} name @param {string} description */
export function placementMapItemTooltipHtml(name, description) {
  const title = escapeTooltipHtml(name);
  const body = escapeTooltipHtml(description);
  return `<div style="font-size:13px;line-height:1.4;max-width:280px;"><div style="font-weight:bold;color:#FFFFFF;margin-bottom:6px;">${title}</div><div style="color:#DDDDDD;font-size:12px;line-height:1.4;">${body}</div></div>`;
}

/** @param {HTMLElement|null|undefined} el @param {string} html */
function attachHoverTooltip(el, html) {
  if (!el || !html) return;
  const tooltipOf = () => el.ownerDocument?.defaultView?.gameState?.inputHandler?.tooltipSystem
    || (typeof window !== 'undefined' ? window.gameState?.inputHandler?.tooltipSystem : null);
  el.addEventListener('mouseenter', (e) => {
    tooltipOf()?.show(html, e.clientX, e.clientY);
  });
  el.addEventListener('mousemove', (e) => {
    tooltipOf()?.updateMousePosition(e.clientX, e.clientY);
  });
  el.addEventListener('mouseleave', () => {
    tooltipOf()?.hide();
  });
}

/** @param {HTMLElement|null|undefined} el @param {string} html */
export function attachCurrencyRewardTooltip(el, html) {
  if (!el || !html) return;
  el.style.width = 'fit-content';
  attachHoverTooltip(el, html);
}

/**
 * Placement / unlock map-item cards: description lives in data-map-item-tooltip, not on the card.
 * @param {ParentNode|null|undefined} root
 */
export function wirePlacementNewMapItemTooltips(root) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll('.placement-new-item-frame[data-map-item-tooltip]').forEach((frame) => {
    if (frame.dataset.mapItemTooltipWired === '1') return;
    const description = frame.getAttribute('data-map-item-tooltip') || '';
    if (!description) return;
    const nameEl = frame.querySelector('.placement-new-item-name');
    const name = nameEl ? nameEl.innerText.replace(/\s+/g, ' ').trim() : '';
    attachHoverTooltip(frame, placementMapItemTooltipHtml(name, description));
    frame.dataset.mapItemTooltipWired = '1';
  });
}

export function groveProtectionRewardTooltip(gs) {
  const raw = Math.max(0, Math.round(gs?.wave?.townBonusAward || 0));
  return currencyRewardTooltipHtml('Grove protection', groveDamageLines(gs, raw), raw, gs);
}

export function noFireSpreadRewardTooltip(gs) {
  const raw = Math.max(0, Math.round(gs?.wave?.townNoSpreadBonusAward || 0));
  const waveGroup = completedWaveGroup(gs);
  return currencyRewardTooltipHtml(
    'No fire spread',
    ['No fire spread onto or between grove hexes', fullProtectionLine(waveGroup)],
    raw,
    gs,
  );
}

export function perfectWaveRewardTooltip(gs) {
  const raw = Math.max(0, Math.round(gs?.wave?.perfectBonusAward || 0));
  const waveNumber = completedWaveNumber(gs);
  const waveInGroup = completedWaveInGroup(gs);
  const par = getWaveExtinguishPar(waveNumber);
  const bonus = getPerfectWaveBonusCurrency(waveNumber, waveInGroup);
  return currencyRewardTooltipHtml(
    'Perfect wave',
    [
      'All three stars, and fires extinguished met par',
      `${par.toLocaleString('en-US')} par × wave ${waveInGroup} = ${moneyText(bonus)}`,
    ],
    raw,
    gs,
  );
}

export function groupFeatAwardRewardTooltip(gs, featLabel, waveGroup) {
  const wg = Math.max(1, Math.floor(Number(waveGroup) || 1));
  const per = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_AWARD_PER_WAVE_GROUP) || 0));
  const base = per * wg;
  const name = featLabel || 'Award';
  return currencyRewardTooltipHtml(
    `${name} Award`,
    [
      `Wave group ${wg} × ${moneyText(per)}`,
      'One payout for earning this award this group',
    ],
    base,
    gs,
  );
}

export function groupFeatCombinedAwardRewardTooltip(gs, featLabel, waveGroup, streak) {
  const wg = Math.max(1, Math.floor(Number(waveGroup) || 1));
  const per = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_AWARD_PER_WAVE_GROUP) || 0));
  const n = Math.max(1, Math.floor(Number(streak) || 1));
  const awardBase = per * wg;
  const streakBase = getGroupFeatStreakBonusCurrency(n);
  const raw = awardBase + streakBase;
  const name = featLabel || 'Award';
  const streakLines = n > 1
    ? [`Streak bonus (x${n}): ${moneyText(streakBase)}`]
    : ['Streak bonus: none at x1 (bonus begins at x2)'];
  return currencyRewardTooltipHtml(
    `${name} Award`,
    [
      `Flat award: wave group ${wg} × ${moneyText(per)} = ${moneyText(awardBase)}`,
      ...streakLines,
      `Added together ${moneyText(raw)} before currency bonuses`,
    ],
    raw,
    gs,
  );
}

export function vortexPersonalBestRewardTooltip(gs) {
  const raw = Math.max(0, Math.round(gs?.wave?.vortexPersonalBestBonusAward || 0));
  const per = Math.max(0, Math.round(Number(CONFIG.VORTEX_PERSONAL_BEST_BONUS_PER) || 0));
  const count = per > 0 ? Math.round(raw / per) : 0;
  const prelude = ['New vortex personal best'];
  if (per > 0 && count > 0) prelude.push(`${count.toLocaleString('en-US')} × ${moneyText(per)}`);
  return currencyRewardTooltipHtml('Vortex personal best', prelude, raw, gs);
}

export function bossBonusRewardTooltip(gs) {
  const raw = Math.max(0, Math.round(Number(CONFIG.WAVE_GROUP_BONUS_REWARD) || 0));
  return currencyRewardTooltipHtml('Boss bonus', ['Clearing the wave group', `Flat bonus ${moneyText(raw)}`], raw, gs);
}

export function digSiteCashRewardTooltip(gs, baseAmount, siteName) {
  const raw = Math.max(0, Math.round(Number(baseAmount) || 0));
  const name = siteName || 'Dig site';
  return currencyRewardTooltipHtml(`${name} cash`, ['Dig site cash reward'], raw, gs);
}

export function digSiteProtectionRewardTooltip(gs, baseAmount, siteName) {
  const raw = Math.max(0, Math.round(Number(baseAmount) || 0));
  const name = siteName || 'Dig site';
  return currencyRewardTooltipHtml(`${name} protection`, ['Survived the wave group'], raw, gs);
}

export function digSiteSurvivalCashRewardTooltip(gs, poolAmount, protectionAmount, siteName) {
  const pool = Math.max(0, Math.round(Number(poolAmount) || 0));
  const prot = Math.max(0, Math.round(Number(protectionAmount) || 0));
  const raw = pool + prot;
  const name = siteName || 'Dig site';
  if (pool <= 0) return digSiteProtectionRewardTooltip(gs, prot, siteName);
  if (prot <= 0) return digSiteCashRewardTooltip(gs, pool, siteName);
  return currencyRewardTooltipHtml(
    `${name} cash`,
    [`Dig site cash reward ${moneyText(pool)}`, `Survived the wave group ${moneyText(prot)}`, `Added together ${moneyText(raw)}`],
    raw,
    gs,
  );
}

export function digSiteNoDamageRewardTooltip(gs, baseAmount, siteName) {
  const raw = Math.max(0, Math.round(Number(baseAmount) || 0));
  const name = siteName || 'Dig site';
  const lines = ['Survived with no fire damage'];
  return currencyRewardTooltipHtml(`${name} no damage`, lines, raw, gs);
}

/**
 * @param {Array<{ label: string, amount: number }>} parts - Already bonus-adjusted amounts
 */
/** Scenario complete shows one payout: the raw rewards added first, then currency bonuses once. */
export function scenarioCurrencyRewardTooltip(gs) {
  const parts = [
    ['Grove protection', gs?.wave?.townBonusAward],
    ['No fire spread', gs?.wave?.townNoSpreadBonusAward],
    ['Perfect wave', gs?.wave?.perfectBonusAward],
    ['Vortex personal best', gs?.wave?.vortexPersonalBestBonusAward],
  ];
  const prelude = [];
  let raw = 0;
  for (const [label, value] of parts) {
    const amount = Math.max(0, Math.round(Number(value) || 0));
    if (amount <= 0) continue;
    raw += amount;
    prelude.push(`${label} ${moneyText(amount)}`);
  }
  if (prelude.length > 1) prelude.push(`Added together ${moneyText(raw)}`);
  return currencyRewardTooltipHtml('Currency earned', prelude, raw, gs);
}

/**
 * @param {Array<{ label: string, amount: number }>} parts - Already bonus-adjusted amounts
 */
export function totalEarnedRewardTooltip(parts) {
  const rows = ['<div style="font-weight:bold;color:#FFFFFF;margin-bottom:6px;">Total earned</div>'];
  let sum = 0;
  for (const part of parts) {
    const amount = Math.round(Number(part?.amount) || 0);
    if (amount <= 0) continue;
    sum += amount;
    rows.push(`<div style="color:#DDDDDD;font-size:12px;line-height:1.4;">${escapeTooltipHtml(part.label)} ${moneyTextHtml(amount)}</div>`);
  }
  rows.push('<div style="color:#AAAAAA;font-size:11px;margin-top:6px;">Each line is that reward’s base, then currency bonuses. Hover a reward for the steps.</div>');
  rows.push(`<div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.15);color:#00FF88;">${moneyTextHtml(sum)}</div>`);
  return `<div style="font-size:13px;line-height:1.4;max-width:300px;">${rows.join('')}</div>`;
}

/**
 * Dig-site / grove style currency line: `$base` alone, or `$base + $bonus` with a yellow tag.
 * @param {HTMLElement} textContainer
 * @param {number} baseAmount - Already currency-bonus-adjusted
 * @param {number} [noDamageBonusAmount] - Already currency-bonus-adjusted; omit/0 for plain amount
 * @param {string} [bonusLabel='No damage bonus!'] - Yellow tag text when bonus is shown
 */
/**
 * Wave-complete / group-complete row for a Perfect-star cash bonus.
 * Star graphic sits in the same round frame as the other stat icons.
 * @param {number} amount - Already currency-bonus-adjusted
 * @param {{ itemCss?: string, tooltipHtml?: string }} [options]
 * @returns {HTMLElement|null}
 */
export function createPerfectWaveBonusStatItem(amount, options = {}) {
  const bonus = Math.max(0, Math.round(Number(amount) || 0));
  if (bonus <= 0) return null;

  const item = document.createElement('div');
  item.style.cssText = options.itemCss
    || 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 270px;';

  const frame = document.createElement('div');
  frame.className = 'hud-medal';
  frame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';

  const icon = document.createElement('img');
  icon.src = assetUrl('assets/images/misc/star_perfect.png');
  icon.alt = '';
  icon.style.cssText = 'width: 72px; height: auto; image-rendering: auto;';
  frame.appendChild(icon);
  item.appendChild(frame);

  const textContainer = document.createElement('div');
  textContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1;';

  const valueEl = document.createElement('div');
  valueEl.textContent = `$${bonus.toLocaleString('en-US')}`;
  stampModalCurrencyFigure(valueEl, 26, '#00FF88', 'margin-bottom: 5px;');
  attachCurrencyRewardTooltip(valueEl, options.tooltipHtml);
  textContainer.appendChild(valueEl);

  const label = document.createElement('div');
  setBrLines(label, ['PERFECT', 'WAVE BONUS']);
  label.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
  textContainer.appendChild(label);

  item.appendChild(textContainer);
  return item;
}

export function appendCurrencyAmountWithOptionalNoDamageBonus(
  textContainer,
  baseAmount,
  noDamageBonusAmount = 0,
  bonusLabel = 'No damage bonus!',
  options = {},
) {
  const bonus = typeof noDamageBonusAmount === 'number' && noDamageBonusAmount > 0
    ? Math.round(noDamageBonusAmount)
    : 0;
  const base = Math.max(0, Math.round(baseAmount || 0));
  const compactTop = options.compactTop === true ? 'margin-top: -10px;' : '';

  if (bonus > 0) {
    const pairFs = '22px';
    const pairText = modalCurrencyFigureInlineStyle(pairFs);
    const valueEl = document.createElement('div');
    valueEl.style.cssText = `${compactTop}display: flex; flex-wrap: nowrap; align-items: center; gap: 5px; line-height: 1.1; margin-bottom: 4px; white-space: nowrap;`;
    const baseSpan = document.createElement('span');
    baseSpan.className = MODAL_LUCKIEST_FIGURE_CLASS;
    baseSpan.textContent = `$${base}`;
    baseSpan.style.cssText = pairText;
    attachCurrencyRewardTooltip(baseSpan, options.baseTooltip);
    valueEl.appendChild(baseSpan);
    const plus = document.createElement('span');
    plus.textContent = '+';
    plus.style.cssText = `font-size: ${pairFs}; font-weight: 800; font-family: "Exo 2", sans-serif; color: #E2E8F0;`;
    valueEl.appendChild(plus);
    const bonusSpan = document.createElement('span');
    bonusSpan.className = MODAL_LUCKIEST_FIGURE_CLASS;
    bonusSpan.textContent = `$${bonus}`;
    bonusSpan.style.cssText = pairText;
    attachCurrencyRewardTooltip(bonusSpan, options.bonusTooltip);
    valueEl.appendChild(bonusSpan);
    textContainer.appendChild(valueEl);
    const ndTag = document.createElement('div');
    ndTag.textContent = bonusLabel;
    ndTag.style.cssText = 'color: #FFE566; font-size: 11px; font-weight: bold; font-family: "Exo 2", sans-serif; line-height: 1.15; margin-bottom: 4px; text-transform: none;';
    textContainer.appendChild(ndTag);
    return;
  }

  const valueEl = document.createElement('div');
  valueEl.textContent = `$${base}`;
  stampModalCurrencyFigure(valueEl, 26, '#00FF88', `${compactTop}margin-bottom: 5px;`);
  attachCurrencyRewardTooltip(valueEl, options.baseTooltip);
  textContainer.appendChild(valueEl);
}

/** @param {unknown} raw */
export function normalizeMaxCountByWave(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    const n = Math.round(Number(value));
    if (Number.isFinite(n) && n >= 0) out[String(key)] = n;
  }
  return out;
}

/** @param {unknown} raw */
export function normalizeMaxFiresExtinguishedByWave(raw) {
  return normalizeMaxCountByWave(raw);
}

/** @param {unknown} raw */
export function normalizeMaxVortexesExtinguishedByWave(raw) {
  return normalizeMaxCountByWave(raw);
}

const FIRES_PB_GOLD_BASE =
  'position: absolute; top: 16px; right: 4px; z-index: 2; font-weight: 400; line-height: 1.08; color: #FFD700; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5); text-transform: none; pointer-events: none; letter-spacing: 0; text-align: center;';

const FIRES_PB_GREY_BASE =
  'font-size: 12px; font-weight: normal; font-family: "Exo 2", sans-serif; line-height: 1.2; color: rgba(148, 163, 184, 0.92); margin-top: 4px; text-transform: none;';

/** @param {HTMLElement} el @param {string[]} lines */
function setBrLines(el, lines) {
  el.replaceChildren();
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) el.appendChild(document.createElement('br'));
    el.appendChild(document.createTextNode(lines[i]));
  }
}

/**
 * Wave-complete fires/vortexes stat: PB ribbon / compare line (shared by single-wave and group modals).
 * @param {HTMLElement} textContainer
 * @param {object|undefined} sub
 * @param {boolean} showHighScore
 */
export function appendExtinguishedPersonalBestLine(textContainer, sub, showHighScore) {
  if (!sub || typeof sub.personalBestAfter !== 'number' || Number.isNaN(sub.personalBestAfter)) {
    return;
  }
  const thisRun = typeof sub.thisRunCount === 'number' && !Number.isNaN(sub.thisRunCount)
    ? Math.max(0, Math.floor(sub.thisRunCount))
    : null;
  // Never celebrate or label a zero score as a personal best (matched / set / new / compare).
  if (thisRun === 0) {
    if (sub.hadPrior && typeof sub.previousBest === 'number' && sub.previousBest > 0) {
      const compare = document.createElement('div');
      compare.textContent = `Personal best: ${sub.previousBest}`;
      compare.style.cssText = FIRES_PB_GREY_BASE;
      textContainer.appendChild(compare);
    }
    return;
  }
  // "new high score!" already shows the new total — list the score they beat underneath.
  if (showHighScore && sub.isNewHigh) {
    const prev = sub.previousBest;
    if (typeof prev === 'number' && !Number.isNaN(prev)) {
      const prevLine = document.createElement('div');
      prevLine.textContent = `Previous best: ${prev}`;
      prevLine.style.cssText = FIRES_PB_GREY_BASE;
      textContainer.appendChild(prevLine);
    }
    return;
  }
  const skipPersonalBestRibbon = showHighScore && sub.isNewHigh;
  if (sub.isNewHigh && !skipPersonalBestRibbon) {
    const gold = document.createElement('div');
    gold.className = 'wave-complete-stat-celebrate';
    setBrLines(gold, ['new personal', 'best!']);
    gold.style.cssText = `${FIRES_PB_GOLD_BASE} font-size: 12px;`;
    textContainer.appendChild(gold);
    return;
  }
  if (sub.equaledBest) {
    const gold = document.createElement('div');
    gold.className = 'wave-complete-stat-celebrate';
    setBrLines(gold, ['Matched personal', 'best!']);
    gold.style.cssText = `${FIRES_PB_GOLD_BASE} font-size: 11px;`;
    textContainer.appendChild(gold);
    return;
  }
  if (sub.firstRecord) {
    const setLine = document.createElement('div');
    setLine.textContent = 'Personal best set!';
    setLine.style.cssText = FIRES_PB_GREY_BASE;
    textContainer.appendChild(setLine);
    return;
  }
  const compare = document.createElement('div');
  compare.textContent = `Personal best: ${sub.personalBestAfter}`;
  compare.style.cssText = FIRES_PB_GREY_BASE;
  textContainer.appendChild(compare);
}

/** @deprecated Use {@link appendExtinguishedPersonalBestLine} */
export function appendFiresExtinguishedPersonalBestLine(firesTextContainer, fireSub, showFiresHighScore) {
  return appendExtinguishedPersonalBestLine(firesTextContainer, fireSub, showFiresHighScore);
}

/**
 * Vortexes Extinguished row for wave-complete / group-complete modals.
 * Number color matches the vortex level for the completed wave group; icon is always vortex_extinguished.
 * @param {object} gs - gameState
 * @param {{ itemCss?: string }} [options]
 * @returns {HTMLElement}
 */
/**
 * "[extinguished]/[par]" for wave-complete fire counts, with "par" below the par number.
 * Both numbers stay the fire blue, or the vortex-stat gold when par is met.
 * @param {HTMLElement} el
 * @param {object} gs
 * @param {number} count
 */
export function fillFiresExtinguishedCountEl(el, gs, count) {
  const wave = gs?.wave;
  const stored = Math.floor(Number(wave?.statsCompletedWave));
  const completedWave = stored > 0
    ? stored
    : Math.max(1, (Math.floor(Number(wave?.number)) || 1) - 1);
  const par = getWaveExtinguishPar(completedWave);
  const extinguished = Math.max(0, Math.floor(Number(count)) || 0);
  const met = extinguished >= par;
  const waveGroup = Math.max(
    1,
    Math.floor(Number(wave?.statsWaveGroup ?? gs?.waveSystem?.currentWaveGroup ?? wave?.currentGroup) || 1)
  );
  const levelCfg = getVortexLevelConfig(getVortexLevelForWaveGroup(waveGroup)) || {};
  const color = met ? (levelCfg.color || 'hsl(46, 100%, 60%)') : '#7DD3FC';
  const numberStyle = modalCurrencyFigureInlineStyle(26, color);

  el.replaceChildren();
  el.className = 'wave-complete-extinguish-count';

  const countSpan = document.createElement('span');
  countSpan.className = MODAL_LUCKIEST_FIGURE_CLASS;
  countSpan.textContent = `${extinguished.toLocaleString()}/`;
  countSpan.style.cssText = numberStyle;

  const parStack = document.createElement('span');
  parStack.className = 'wave-complete-par-label';

  const parValue = document.createElement('span');
  parValue.className = MODAL_LUCKIEST_FIGURE_CLASS;
  parValue.textContent = par.toLocaleString();
  parValue.style.cssText = numberStyle;

  const parLabel = document.createElement('span');
  parLabel.className = 'wave-complete-par-word';
  parLabel.textContent = 'par';

  parStack.append(parValue, parLabel);
  el.append(countSpan, parStack);
}

/**
 * Cash shown and paid when this wave beat the stored vortex personal best.
 * Base amount is vortexes extinguished × {@link CONFIG.VORTEX_PERSONAL_BEST_BONUS_PER},
 * then currency-gain bonuses. 0 when this wave did not set a new high.
 * @param {object} gs
 * @returns {number}
 */
export function getVortexPersonalBestBonusCurrency(gs) {
  const base = Math.max(0, Math.round(Number(gs?.wave?.vortexPersonalBestBonusAward) || 0));
  if (base <= 0) return 0;
  return applyCurrencyGainBonuses(base, gs);
}

export function createVortexesExtinguishedStatItem(gs, options = {}) {
  const wave = gs?.wave;
  const waveGroup = Math.max(
    1,
    Math.floor(Number(wave?.statsWaveGroup ?? gs?.waveSystem?.currentWaveGroup ?? wave?.currentGroup) || 1)
  );
  const level = getVortexLevelForWaveGroup(waveGroup);
  const levelCfg = getVortexLevelConfig(level) || {};
  const color = levelCfg.color || '#FF8C00';
  // Prefer the wave-end snapshot (set in completeWave before map cleanup).
  const snapRaw = Number(wave?.vortexesExtinguishedCount);
  const live =
    gs?.vortexSystem?.getTotalVortexesExtinguishedThisWave?.() ||
    Math.max(0, Math.floor(Number(gs?.vortexSystem?.vortexesExtinguishedThisWave)) || 0);
  const total = Number.isFinite(snapRaw) ? Math.max(0, Math.floor(snapRaw)) : live;
  const showHighScore = !!(wave && wave.vortexesExtinguishedHighScoreBanner);

  const item = document.createElement('div');
  item.style.cssText =
    options.itemCss ||
    'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 270px;';

  const frame = document.createElement('div');
  frame.className = 'hud-medal';
  frame.style.cssText =
    'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';

  const icon = document.createElement('img');
  icon.src = assetUrl('assets/images/items/vortex_extinguished.png');
  icon.alt = 'Vortexes Extinguished';
  icon.style.cssText = 'width: 64px; height: auto; image-rendering: crisp-edges;';
  frame.appendChild(icon);
  item.appendChild(frame);

  const textContainer = document.createElement('div');
  textContainer.style.cssText =
    'display: flex; flex-direction: column; gap: 2px; flex: 1; position: relative;';

  const personalBestBonus = getVortexPersonalBestBonusCurrency(gs);
  const numberWrap = document.createElement('div');
  numberWrap.style.cssText = 'position: relative; display: inline-flex; flex-wrap: nowrap; align-items: center; gap: 5px; align-self: flex-start; margin-bottom: 5px; white-space: nowrap; line-height: 1;';
  const numberEl = document.createElement('div');
  numberEl.textContent = String(total);
  const countSize = personalBestBonus > 0 ? '22px' : '26px';
  stampModalCurrencyFigure(numberEl, countSize, color);
  numberWrap.appendChild(numberEl);
  if (personalBestBonus > 0) {
    const plus = document.createElement('span');
    plus.textContent = '+';
    plus.style.cssText = 'font-size: 22px; font-weight: 800; font-family: "Exo 2", sans-serif; color: #E2E8F0; line-height: 1;';
    numberWrap.appendChild(plus);
    const bonusSpan = document.createElement('span');
    bonusSpan.textContent = `$${personalBestBonus}`;
    stampModalCurrencyFigure(bonusSpan, 22);
    attachCurrencyRewardTooltip(bonusSpan, vortexPersonalBestRewardTooltip(gs));
    numberWrap.appendChild(bonusSpan);
  }
  if (showHighScore) {
    const hs = document.createElement('div');
    hs.className = 'wave-complete-stat-celebrate wave-complete-high-score';
    hs.innerHTML = 'new high<br>score!';
    frame.appendChild(hs);
  }
  textContainer.appendChild(numberWrap);

  const label = document.createElement('div');
  setBrLines(label, ['VORTEXES', 'EXTINGUISHED']);
  label.style.cssText =
    'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
  textContainer.appendChild(label);

  appendExtinguishedPersonalBestLine(
    textContainer,
    wave && wave.vortexesExtinguishedSubtext,
    showHighScore
  );

  item.appendChild(textContainer);
  return item;
}

/**
 * Circle with the sample vial, and five slots to its right filled for each sample collected this realm.
 * Cash is paid only when every slot is filled.
 * @param {number} collected
 * @param {number} needed
 * @param {number} bonusCurrency
 * @param {number} bonusBase
 * @param {number} waveGroup
 * @param {object} gs
 */
function createHexalonSampleCollectionRow(collected, needed, bonusCurrency, bonusBase, waveGroup, gs) {
  const row = document.createElement('div');
  row.className = 'hexalon-sample-collection-row';
  row.style.cssText = 'display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 16px; width: 100%; max-width: 540px; margin-top: 8px;';

  const frame = document.createElement('div');
  frame.className = 'hud-medal';
  frame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';
  const icon = document.createElement('img');
  icon.src = 'assets/images/items/hexalon_sample.png';
  icon.alt = 'Hexalon Sample';
  icon.style.cssText = 'width: 50px; height: auto; image-rendering: auto;';
  frame.appendChild(icon);
  row.appendChild(frame);

  const text = document.createElement('div');
  text.style.cssText = 'display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 0;';

  const slots = document.createElement('div');
  slots.style.cssText = 'display: flex; flex-direction: row; align-items: center; gap: 2px;';
  const filled = Math.max(0, Math.min(needed, collected));
  for (let i = 0; i < needed; i++) {
    const slot = document.createElement('img');
    slot.src = 'assets/images/items/hexalon_sample.png';
    slot.alt = '';
    slot.className = i < filled ? 'hexalon-sample-slot' : 'hexalon-sample-slot hexalon-sample-silhouette';
    slots.appendChild(slot);
  }
  text.appendChild(slots);

  if (bonusCurrency > 0) {
    const amount = document.createElement('div');
    amount.className = 'hexalon-sample-bonus';
    amount.textContent = `$${bonusCurrency}`;
    stampModalCurrencyFigure(amount, 26);
    const per = Math.max(0, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.bonusPerSample) || 50));
    attachCurrencyRewardTooltip(
      amount,
      currencyRewardTooltipHtml(
        'Hexalon sample collection',
        [
          `${moneyText(per)} × ${needed} samples × wave group ${waveGroup}`,
          `${moneyText(per * needed)} × ${waveGroup} = ${moneyText(bonusBase)}`,
        ],
        bonusBase,
        gs,
      ),
    );
    text.appendChild(amount);
  }

  const label = document.createElement('div');
  label.textContent = `${filled}/${needed} HEXALON SAMPLES`;
  label.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; line-height: 1.2; white-space: nowrap;';
  text.appendChild(label);

  row.appendChild(text);
  return row;
}

/**
 * Wave-complete sample row: circular frame like the other bonuses, check on the
 * right (filled green if collected, outlined silhouette if not), and a label.
 * @param {boolean} collected
 * @param {{ itemCss?: string }} [options]
 * @returns {HTMLDivElement}
 */
export function createWaveHexalonSampleStatus(collected, options = {}) {
  const got = !!collected;
  const item = document.createElement('div');
  item.className = 'wave-complete-sample-status';
  item.style.cssText = options.itemCss
    || 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 100%; max-width: 270px;';
  item.setAttribute('aria-label', got ? 'Sample collected' : 'Sample not collected');

  const frame = document.createElement('div');
  frame.className = 'hud-medal';
  frame.style.cssText =
    'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';

  const icon = document.createElement('img');
  icon.src = assetUrl('assets/images/items/hexalon_sample.png');
  icon.alt = 'Hexalon Sample';
  icon.className = got
    ? 'wave-complete-sample-icon'
    : 'wave-complete-sample-icon hexalon-sample-silhouette';
  frame.appendChild(icon);
  item.appendChild(frame);

  const textContainer = document.createElement('div');
  textContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1;';

  const check = document.createElement('img');
  check.src = assetUrl('assets/images/ui/trade-checkmark.png');
  check.alt = '';
  check.className = got
    ? 'wave-complete-sample-check wave-complete-sample-check--collected'
    : 'wave-complete-sample-check hexalon-sample-silhouette';
  textContainer.appendChild(check);

  const label = document.createElement('div');
  label.textContent = got ? 'Sample Collected!' : 'Sample Not Collected';
  label.style.cssText =
    'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
  textContainer.appendChild(label);

  item.appendChild(textContainer);
  return item;
}

/** How long each sample icon stays in its scale pulse. The bonus amount lasts twice this long. */
const HEXALON_SAMPLE_PULSE_MS = 600;
/** How long after one pulse starts before the next one starts. */
const HEXALON_SAMPLE_PULSE_DELAY_MS = 300;

/**
 * Play the full-set stinger, then pulse each collected vial left to right,
 * and the bonus amount after them.
 * @param {ParentNode|null|undefined} root
 */
export function playAllHexalonSamplesCollectedFlourish(root) {
  const slots = [...(root?.querySelectorAll?.('.hexalon-sample-slot:not(.hexalon-sample-silhouette)') || [])];
  const amount = root?.querySelector?.('.hexalon-sample-bonus') || null;
  const targets = amount ? [...slots, amount] : slots;
  if (!targets.length) return;
  if (typeof window !== 'undefined' && window.AudioManager?.playSFX) {
    window.AudioManager.playSFX('all_samples_collected', { volumeMultiplier: 2 });
  }
  targets.forEach((el, index) => {
    const durationMs = el === amount ? HEXALON_SAMPLE_PULSE_MS * 2 : HEXALON_SAMPLE_PULSE_MS;
    el.classList.remove('is-collected-pulse');
    el.style.animationDuration = `${durationMs}ms`;
    el.style.animationDelay = `${index * HEXALON_SAMPLE_PULSE_DELAY_MS}ms`;
    void el.offsetWidth;
    el.classList.add('is-collected-pulse');
  });
}

/**
 * @param {{ gameState: object }} ws - WaveSystem instance
 * @param {Array} digSiteRewards
 */
export function buildWaveGroupCompleteStatsContainer(ws, digSiteRewards = []) {
  const gs = ws.gameState;
  const townBonusCurrency = applyCurrencyGainBonuses(
    Math.max(0, Math.round(gs.wave.townBonusAward || 0)),
    gs,
  );
  const townNoSpreadBonusCurrency = applyCurrencyGainBonuses(
    Math.max(0, Math.round(gs.wave.townNoSpreadBonusAward || 0)),
    gs,
  );
  const perfectBonusCurrency = applyCurrencyGainBonuses(
    Math.max(0, Math.round(gs.wave.perfectBonusAward || 0)),
    gs,
  );
  const groupBonusCurrency = applyCurrencyGainBonuses(CONFIG.WAVE_GROUP_BONUS_REWARD, gs);
  const totalExtinguished = Math.max(
    gs.fireSystem?.getTotalFiresExtinguishedThisWave?.() || 0,
    Math.max(0, Math.floor(Number(gs.wave?.firesExtinguishedCount)) || 0),
  );
  const digSiteCurrencyTotal = digSiteRewards.reduce((s, e) => {
    let row = 0;
    if (e.reward?.type === 'currency') row += applyCurrencyGainBonuses(e.reward.amount ?? 0, gs);
    const prot = e.protectionBonusCurrency;
    if (typeof prot === 'number' && prot > 0) row += applyCurrencyGainBonuses(prot, gs);
    const nd = e.noDamageBonusCurrency;
    if (typeof nd === 'number' && nd > 0) row += applyCurrencyGainBonuses(nd, gs);
    return s + row;
  }, 0);
  const vortexPersonalBestBonusCurrency = getVortexPersonalBestBonusCurrency(gs);
  const hexalonPending = gs.wave?.pendingGroupRewards;
  const samplesUnlocked = areHexalonSamplesUnlocked(gs);
  const hexalonNeeded = Math.max(1, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.samplesPerGroup) || CONFIG.WAVES_PER_GROUP || 5));
  const hexalonCollected = samplesUnlocked
    ? Math.max(
      0,
      Math.min(
        hexalonNeeded,
        Math.floor(Number(hexalonPending?.hexalonSamplesCollected ?? gs.wave?.hexalonSamplesThisGroup) || 0),
      ),
    )
    : 0;
  const hexalonWaveGroup = Math.max(
    1,
    Math.floor(Number(hexalonPending?.hexalonSampleWaveGroup) || completedWaveGroup(gs)),
  );
  const hexalonBonusBase = !samplesUnlocked
    ? 0
    : (typeof hexalonPending?.hexalonSampleBonus === 'number'
      ? Math.max(0, Math.round(hexalonPending.hexalonSampleBonus))
      : getHexalonSampleGroupBonus(hexalonCollected, hexalonWaveGroup));
  const hexalonBonusCurrency = samplesUnlocked ? applyCurrencyGainBonuses(hexalonBonusBase, gs) : 0;
  const pendingFeats = Array.isArray(hexalonPending?.feats) ? hexalonPending.feats : [];
  const featAwardBase = getPendingGroupFeatAwardBase(hexalonPending, gs);
  const featAwardCurrency = featAwardBase > 0 ? applyCurrencyGainBonuses(featAwardBase, gs) : 0;
  let featAwardTotal = 0;
  let featStreakTotal = 0;
  const featAwardParts = [];
  for (const feat of pendingFeats) {
    if (!feat || featAwardCurrency <= 0) continue;
    featAwardTotal += featAwardCurrency;
    const name = feat.label || 'Award';
    featAwardParts.push({ label: `${name} Award`, amount: featAwardCurrency });
    const streakBase = getGroupFeatStreakBonusCurrency(feat.streak);
    if (streakBase > 0) {
      const streakAdj = applyCurrencyGainBonuses(streakBase, gs);
      featStreakTotal += streakAdj;
      featAwardParts.push({
        label: `${name} streak x${Math.max(1, Math.floor(Number(feat.streak) || 1))}`,
        amount: streakAdj,
      });
    }
  }
  const totalParts = [
    { label: 'Grove protection', amount: townBonusCurrency },
    { label: 'No fire spread', amount: townNoSpreadBonusCurrency },
    { label: 'Perfect wave', amount: perfectBonusCurrency },
    { label: 'Vortex personal best', amount: vortexPersonalBestBonusCurrency },
    { label: 'Boss bonus', amount: groupBonusCurrency },
    ...(samplesUnlocked ? [{ label: 'Hexalon samples', amount: hexalonBonusCurrency }] : []),
    ...featAwardParts,
  ];
  for (const entry of digSiteRewards) {
    const siteName = entry?.siteName || 'Dig site';
    if (entry?.reward?.type === 'currency') {
      totalParts.push({
        label: `${siteName} cash`,
        amount: applyCurrencyGainBonuses(entry.reward.amount ?? 0, gs),
      });
    }
    const prot = entry?.protectionBonusCurrency;
    if (typeof prot === 'number' && prot > 0) {
      totalParts.push({
        label: `${siteName} protection`,
        amount: applyCurrencyGainBonuses(prot, gs),
      });
    }
    const nd = entry?.noDamageBonusCurrency;
    if (typeof nd === 'number' && nd > 0) {
      totalParts.push({
        label: `${siteName} no damage`,
        amount: applyCurrencyGainBonuses(nd, gs),
      });
    }
  }
  const totalEarned = groupBonusCurrency + townBonusCurrency + townNoSpreadBonusCurrency + perfectBonusCurrency + vortexPersonalBestBonusCurrency + digSiteCurrencyTotal + hexalonBonusCurrency + featAwardTotal + featStreakTotal;

  const statsContainer = document.createElement('div');
  statsContainer.style.cssText = 'display: flex; flex-direction: column; align-items: center; gap: 0; width: 100%; margin-top: 16px;';

  const statItemsContainer = document.createElement('div');
  statItemsContainer.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 12px; width: 100%; max-width: 540px; justify-items: center;';

  const leftColumn = document.createElement('div');
  leftColumn.style.cssText = 'display: flex; flex-direction: column; align-items: flex-end; gap: 0; width: 100%;';

  const rightColumn = document.createElement('div');
  rightColumn.style.cssText = 'display: flex; flex-direction: column; align-items: flex-start; gap: 0; width: 100%;';

  const firesStatItem = document.createElement('div');
  firesStatItem.style.cssText = 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 270px;';

  const firesFrame = document.createElement('div');
  firesFrame.className = 'hud-medal';
  firesFrame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';

  const firesIcon = document.createElement('img');
  firesIcon.src = 'assets/images/misc/fires_extinguished.png';
  firesIcon.style.cssText = 'width: 64px; height: auto; image-rendering: crisp-edges;';
  firesFrame.appendChild(firesIcon);
  firesStatItem.appendChild(firesFrame);

  const firesTextContainer = document.createElement('div');
  firesTextContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1; position: relative;';

  const wave = ws.gameState.wave;
  const showFiresHighScore = !!(wave && wave.firesExtinguishedHighScoreBanner);

  const firesNumberWrap = document.createElement('div');
  firesNumberWrap.style.cssText = 'position: relative; display: inline-block; align-self: flex-start; margin-bottom: 5px;';
  const firesNumber = document.createElement('div');
  fillFiresExtinguishedCountEl(firesNumber, gs, totalExtinguished);
  firesNumberWrap.appendChild(firesNumber);
  if (showFiresHighScore) {
    const hs = document.createElement('div');
    hs.className = 'wave-complete-stat-celebrate wave-complete-high-score';
    hs.innerHTML = 'new high<br>score!';
    firesFrame.appendChild(hs);
  }
  firesTextContainer.appendChild(firesNumberWrap);

  const firesLabel = document.createElement('div');
  setBrLines(firesLabel, ['FIRES', 'EXTINGUISHED']);
  firesLabel.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
  firesTextContainer.appendChild(firesLabel);

  appendExtinguishedPersonalBestLine(
    firesTextContainer,
    wave && wave.firesExtinguishedSubtext,
    showFiresHighScore
  );


  firesStatItem.appendChild(firesTextContainer);
  leftColumn.appendChild(firesStatItem);
  leftColumn.appendChild(createVortexesExtinguishedStatItem(gs));

  const townStatItem = document.createElement('div');
  townStatItem.style.cssText = 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 270px;';

  const townFrame = document.createElement('div');
  townFrame.className = 'hud-medal';
  townFrame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';

  const townIcon = document.createElement('img');
  townIcon.src = 'assets/images/items/town.png';
  townIcon.style.cssText = 'width: 64px; height: auto; image-rendering: crisp-edges;';
  townFrame.appendChild(townIcon);
  townStatItem.appendChild(townFrame);

  const townTextContainer = document.createElement('div');
  townTextContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1;';

  appendCurrencyAmountWithOptionalNoDamageBonus(
    townTextContainer,
    townBonusCurrency,
    townNoSpreadBonusCurrency,
    'No fire spread bonus!',
    {
      baseTooltip: groveProtectionRewardTooltip(gs),
      bonusTooltip: noFireSpreadRewardTooltip(gs),
    },
  );

  const townLabel = document.createElement('div');
  setBrLines(townLabel, ['ANCIENT GROVE', 'PROTECTION BONUS']);
  townLabel.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
  townTextContainer.appendChild(townLabel);

  townStatItem.appendChild(townTextContainer);
  leftColumn.appendChild(townStatItem);

  const perfectStatItem = createPerfectWaveBonusStatItem(perfectBonusCurrency, {
    tooltipHtml: perfectWaveRewardTooltip(gs),
  });
  if (perfectStatItem) leftColumn.appendChild(perfectStatItem);

  const tokenStatItem = document.createElement('div');
  tokenStatItem.style.cssText = 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 270px;';

  const tokenFrame = document.createElement('div');
  tokenFrame.className = 'hud-medal';
  tokenFrame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';

  const tokenIcon = document.createElement('img');
  tokenIcon.src = 'assets/images/items/upgrade_token.png';
  tokenIcon.style.cssText = 'width: 64px; height: auto; image-rendering: crisp-edges;';
  tokenFrame.appendChild(tokenIcon);
  tokenStatItem.appendChild(tokenFrame);

  const tokenTextContainer = document.createElement('div');
  tokenTextContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1;';

  const tokenAmount = document.createElement('div');
  tokenAmount.textContent = '+1';
  stampModalCurrencyFigure(tokenAmount, 26, '#ff67e7', 'margin-bottom: 5px;');
  tokenTextContainer.appendChild(tokenAmount);

  const tokenAmountRef = tokenAmount;

  const tokenLabel = document.createElement('div');
  setBrLines(tokenLabel, ['UPGRADE', 'PLANS']);
  tokenLabel.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
  tokenTextContainer.appendChild(tokenLabel);

  tokenStatItem.appendChild(tokenTextContainer);
  rightColumn.appendChild(tokenStatItem);

  const groupBonusStatItem = document.createElement('div');
  groupBonusStatItem.style.cssText = 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 270px;';

  const groupBonusFrame = document.createElement('div');
  groupBonusFrame.className = 'hud-medal';
  groupBonusFrame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';

  const groupBonusIcon = document.createElement('img');
  groupBonusIcon.src = 'assets/images/misc/group_bonus.png';
  groupBonusIcon.style.cssText = 'width: 64px; height: auto; image-rendering: crisp-edges;';
  groupBonusFrame.appendChild(groupBonusIcon);
  groupBonusStatItem.appendChild(groupBonusFrame);

  const groupBonusTextContainer = document.createElement('div');
  groupBonusTextContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1;';

  const groupBonusAmount = document.createElement('div');
  groupBonusAmount.textContent = `$${groupBonusCurrency}`;
  stampModalCurrencyFigure(groupBonusAmount, 26, '#00FF88', 'margin-bottom: 5px;');
  attachCurrencyRewardTooltip(groupBonusAmount, bossBonusRewardTooltip(gs));
  groupBonusTextContainer.appendChild(groupBonusAmount);

  const groupBonusLabel = document.createElement('div');
  setBrLines(groupBonusLabel, ['BOSS', 'BONUS']);
  groupBonusLabel.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
  groupBonusTextContainer.appendChild(groupBonusLabel);

  groupBonusStatItem.appendChild(groupBonusTextContainer);
  rightColumn.appendChild(groupBonusStatItem);

  for (let i = 0; i < digSiteRewards.length; i++) {
    const {
      siteName,
      siteType,
      reward,
      protectionBonusCurrency,
      noDamageBonusCurrency,
      noDamageReward,
    } = digSiteRewards[i];
    if (!reward || !reward.type) continue;
    const protectionExtra = typeof protectionBonusCurrency === 'number' && protectionBonusCurrency > 0
      ? Math.round(protectionBonusCurrency)
      : 0;
    const noDamageExtra = typeof noDamageBonusCurrency === 'number' && noDamageBonusCurrency > 0
      ? Math.round(noDamageBonusCurrency)
      : 0;
    const protectionAdj = protectionExtra > 0 ? applyCurrencyGainBonuses(protectionExtra, gs) : 0;
    const noDamageAdj = noDamageExtra > 0 ? applyCurrencyGainBonuses(noDamageExtra, gs) : 0;
    const siteConfig = CONFIG.DIG_SITE_TYPES?.[siteType];
    const sprite = siteConfig?.sprite ?? 'dig_site_1.png';
    const bonusLabelName = (siteName ?? 'Dig Site').toUpperCase();

    const card = document.createElement('div');
    card.style.cssText = 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 270px;';

    const frame = document.createElement('div');
    frame.className = 'hud-medal';
    frame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;';

    const icon = document.createElement('img');
    icon.src = `assets/images/items/${sprite}`;
    icon.style.cssText = 'width: 64px; height: auto; image-rendering: crisp-edges;';
    frame.appendChild(icon);
    card.appendChild(frame);

    const textContainer = document.createElement('div');
    textContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1;';

    if (reward.type === 'shield' || reward.type === 'suppression_bomb') {
      const stackCount = Math.max(1, Math.floor(Number(reward.count) || 1));
      const valueRow = document.createElement('div');
      valueRow.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 5px;';
      const imgWrap = document.createElement('div');
      imgWrap.style.cssText =
        'position: relative; flex-shrink: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;';
      const itemImg = document.createElement('img');
      itemImg.src = reward.type === 'shield'
        ? `assets/images/items/${getShieldItemSpriteFilename()}`
        : `assets/images/items/suppression_${reward.level}.png`;
      itemImg.style.cssText = 'width: 32px; height: 32px; object-fit: contain; image-rendering: crisp-edges; flex-shrink: 0;';
      imgWrap.appendChild(itemImg);
      if (stackCount > 1) {
        const badge = document.createElement('div');
        badge.className = 'wave-complete-reward-stack-badge';
        badge.textContent = `x${stackCount}`;
        badge.style.cssText =
          'position: absolute; bottom: -4px; right: -6px; font-size: 12px; line-height: 1; color: #f472b8; text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.9); pointer-events: none;';
        imgWrap.appendChild(badge);
      }
      valueRow.appendChild(imgWrap);
      const valueSpan = document.createElement('span');
      const valueColor = reward.type === 'shield' ? CONFIG.COLOR_SHIELD : '#00D9FF';
      valueSpan.style.cssText = `font-size: 14px; font-weight: bold; font-family: "Exo 2", sans-serif; line-height: 1; color: ${valueColor};`;
      valueSpan.textContent = reward.type === 'shield' ? 'Shield' : `Suppression Bomb Level ${reward.level}`;
      valueRow.appendChild(valueSpan);
      textContainer.appendChild(valueRow);
    } else if (reward.type === 'movement_token' || reward.type === 'upgrade_plan') {
      const stackCount = Math.max(1, Math.floor(Number(reward.count) || 1));
      const valueRow = document.createElement('div');
      valueRow.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 5px;';
      const imgWrap = document.createElement('div');
      imgWrap.style.cssText =
        'position: relative; flex-shrink: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;';
      const itemImg = document.createElement('img');
      itemImg.src = reward.type === 'movement_token'
        ? 'assets/images/items/movement_token.png'
        : 'assets/images/items/upgrade_token.png';
      itemImg.style.cssText = 'width: 32px; height: 32px; object-fit: contain; image-rendering: crisp-edges; flex-shrink: 0;';
      imgWrap.appendChild(itemImg);
      if (stackCount > 1) {
        const badge = document.createElement('div');
        badge.className = 'wave-complete-reward-stack-badge';
        badge.textContent = `x${stackCount}`;
        badge.style.cssText =
          'position: absolute; bottom: -4px; right: -6px; font-size: 12px; line-height: 1; color: #f472b8; text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.9); pointer-events: none;';
        imgWrap.appendChild(badge);
      }
      valueRow.appendChild(imgWrap);
      const valueSpan = document.createElement('span');
      valueSpan.className = MODAL_LUCKIEST_FIGURE_CLASS;
      valueSpan.style.cssText = 'font-size: 14px; font-weight: 400; line-height: 1;';
      valueSpan.style.color = reward.type === 'movement_token' ? '#4FC3F7' : '#ff67e7';
      if (reward.type === 'movement_token') {
        valueSpan.textContent = stackCount === 1 ? '+1 Movement Token' : `+${stackCount} Movement Tokens`;
      } else {
        valueSpan.textContent = stackCount === 1 ? '+1 Upgrade Plan' : `+${stackCount} Upgrade Plans`;
      }
      valueRow.appendChild(valueSpan);
      textContainer.appendChild(valueRow);
    } else if (reward.type === 'tree_juice') {
      const stackCount = Math.max(1, Math.floor(Number(reward.count) || 1));
      const valueRow = document.createElement('div');
      valueRow.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 5px;';
      const imgWrap = document.createElement('div');
      imgWrap.style.cssText =
        'position: relative; flex-shrink: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;';
      const itemImg = document.createElement('img');
      itemImg.src = 'assets/images/items/town_defense.png';
      itemImg.style.cssText = 'width: 32px; height: 32px; object-fit: contain; image-rendering: crisp-edges; flex-shrink: 0;';
      imgWrap.appendChild(itemImg);
      if (stackCount > 1) {
        const badge = document.createElement('div');
        badge.className = 'wave-complete-reward-stack-badge';
        badge.textContent = `x${stackCount}`;
        badge.style.cssText =
          'position: absolute; bottom: -4px; right: -6px; font-size: 12px; line-height: 1; color: #f472b8; text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.9); pointer-events: none;';
        imgWrap.appendChild(badge);
      }
      valueRow.appendChild(imgWrap);
      const valueSpan = document.createElement('span');
      valueSpan.className = MODAL_LUCKIEST_FIGURE_CLASS;
      valueSpan.style.cssText = 'font-size: 14px; font-weight: 400; line-height: 1; color: #4ADE80;';
      valueSpan.textContent = stackCount === 1 ? '+1 Tree Juice' : `+${stackCount} Tree Juice`;
      valueRow.appendChild(valueSpan);
      textContainer.appendChild(valueRow);
    } else if (reward.type === 'artifact') {
      const def = getArtifactById(reward.artifactId);
      const valueRow = document.createElement('div');
      valueRow.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 5px;';
      const imgWrap = document.createElement('div');
      imgWrap.style.cssText =
        'position: relative; flex-shrink: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;';
      const itemImg = document.createElement('img');
      itemImg.src = `assets/images/artifacts/${def?.sprite || CONFIG.ARTIFACT_PLACEMENT_MODAL_SPRITE || 'artifact.png'}`;
      itemImg.alt = def?.name || 'Artifact';
      itemImg.className = 'artifact-sprite-smooth';
      itemImg.style.cssText = 'width: 32px; height: 32px; object-fit: contain; flex-shrink: 0;';
      imgWrap.appendChild(itemImg);
      valueRow.appendChild(imgWrap);
      const valueSpan = document.createElement('span');
      valueSpan.style.cssText = 'font-size: 14px; font-weight: bold; font-family: "Exo 2", sans-serif; line-height: 1; color: #FFD700;';
      valueSpan.textContent = def?.name || 'Artifact';
      valueRow.appendChild(valueSpan);
      textContainer.appendChild(valueRow);
    } else if (reward.type === 'currency') {
      appendCurrencyAmountWithOptionalNoDamageBonus(
        textContainer,
        applyCurrencyGainBonuses(reward.amount ?? 0, gs) + protectionAdj,
        noDamageAdj,
        'No damage bonus!',
        {
          baseTooltip: digSiteSurvivalCashRewardTooltip(gs, reward.amount ?? 0, protectionExtra, siteName),
          bonusTooltip: digSiteNoDamageRewardTooltip(gs, noDamageExtra, siteName),
        },
      );
    } else {
      continue;
    }

    if (noDamageReward?.type === 'artifact' && noDamageAdj <= 0) {
      const def = getArtifactById(noDamageReward.artifactId);
      const valueRow = document.createElement('div');
      valueRow.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 4px;';
      const imgWrap = document.createElement('div');
      imgWrap.style.cssText =
        'position: relative; flex-shrink: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;';
      const itemImg = document.createElement('img');
      itemImg.src = `assets/images/artifacts/${def?.sprite || CONFIG.ARTIFACT_PLACEMENT_MODAL_SPRITE || 'artifact.png'}`;
      itemImg.alt = def?.name || 'Artifact';
      itemImg.className = 'artifact-sprite-smooth';
      itemImg.style.cssText = 'width: 32px; height: 32px; object-fit: contain; flex-shrink: 0;';
      imgWrap.appendChild(itemImg);
      valueRow.appendChild(imgWrap);
      const valueSpan = document.createElement('span');
      valueSpan.style.cssText = 'font-size: 14px; font-weight: bold; font-family: "Exo 2", sans-serif; line-height: 1; color: #FFD700;';
      valueSpan.textContent = def?.name || 'Artifact';
      valueRow.appendChild(valueSpan);
      textContainer.appendChild(valueRow);
      const ndTag = document.createElement('div');
      ndTag.textContent = 'No damage bonus!';
      ndTag.style.cssText = 'color: #FFE566; font-size: 11px; font-weight: bold; font-family: "Exo 2", sans-serif; line-height: 1.15; margin-bottom: 4px; text-transform: none;';
      textContainer.appendChild(ndTag);
    }

    if (reward.type !== 'currency' && (protectionAdj > 0 || noDamageAdj > 0)) {
      appendCurrencyAmountWithOptionalNoDamageBonus(
        textContainer,
        protectionAdj,
        noDamageAdj,
        'No damage bonus!',
        {
          compactTop: reward.type === 'artifact',
          baseTooltip: digSiteProtectionRewardTooltip(gs, protectionExtra, siteName),
          bonusTooltip: digSiteNoDamageRewardTooltip(gs, noDamageExtra, siteName),
        },
      );
    }

    const labelEl = document.createElement('div');
    setBrLines(labelEl, [bonusLabelName, 'PROTECTION BONUS']);
    labelEl.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
    textContainer.appendChild(labelEl);

    card.appendChild(textContainer);

    // Left already has fires + vortexes + grove (3); right has plans + boss (2).
    // Always fill the shorter column so dig sites pair into rows instead of stacking left.
    if (leftColumn.childElementCount <= rightColumn.childElementCount) {
      leftColumn.appendChild(card);
    } else {
      rightColumn.appendChild(card);
    }
  }

  statItemsContainer.appendChild(leftColumn);
  statItemsContainer.appendChild(rightColumn);

  statsContainer.appendChild(statItemsContainer);

  if (samplesUnlocked) {
    statsContainer.appendChild(createHexalonSampleCollectionRow(
      hexalonCollected,
      hexalonNeeded,
      hexalonBonusCurrency,
      hexalonBonusBase,
      hexalonWaveGroup,
      gs,
    ));
  }

  const totalEarnedSection = document.createElement('div');
  totalEarnedSection.className = 'wave-group-total-earned-section';
  totalEarnedSection.style.cssText = 'position: relative; width: 100%; max-width: 365px;';

  const totalEarnedBg = document.createElement('div');
  totalEarnedBg.className = 'hud-card hud-card--green hud-card--feature hud-total-earned';

  const totalEarnedIcon = document.createElement('img');
  totalEarnedIcon.src = 'assets/images/misc/total_earned.png';
  totalEarnedIcon.style.cssText = 'width: 75px; height: auto; image-rendering: crisp-edges; flex-shrink: 0;';
  totalEarnedBg.appendChild(totalEarnedIcon);

  const totalTextContainer = document.createElement('div');
  totalTextContainer.style.cssText = 'display: flex; flex-direction: column; align-items: flex-start; gap: 0;';

  const totalLabel = document.createElement('div');
  totalLabel.textContent = 'TOTAL EARNED';
  totalLabel.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1;';
  totalTextContainer.appendChild(totalLabel);

  const totalAmount = document.createElement('div');
  totalAmount.textContent = `$${totalEarned}`;
  stampModalCurrencyFigure(totalAmount, 42);
  attachCurrencyRewardTooltip(totalAmount, totalEarnedRewardTooltip(totalParts));
  totalTextContainer.appendChild(totalAmount);

  totalEarnedBg.appendChild(totalTextContainer);
  totalEarnedSection.appendChild(totalEarnedBg);
  statsContainer.appendChild(totalEarnedSection);

  return {
    statsContainer,
    tokenAmountRef,
    totalAmount,
    totalEarned,
    hexalonAllCollected: samplesUnlocked && hexalonCollected >= hexalonNeeded,
  };
}
