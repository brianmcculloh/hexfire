// Tooltip System - Displays hover information for game elements

import { CONFIG, getFireTypeConfig, getFireTypeDisplayColor, getTowerPower, getSpreadTowerPower, getPulsingPower, getPulsingAttackInterval, getRainPower, getBomberPower, getBomberAttackInterval, getSentinelAttackInterval, getSentinelPower, getSentinelPowerPerBomb, getSentinelBombSplashTotalHp, getSentinelImpactZone, getSentinelModeLabel, getSentinelModeIcon, getSentinelModeIcons, getSentinelModeIconStyle, normalizeSentinelMode, getPowerUpMultiplier, getTowerRange, getSpreadTowerRange, getRainRange, getEffectiveDurationTowerAttackIntervalWithHeroPower, getEffectivePerimeterAttackInterval, getPowerUpGraphicFilename, getPermanentPowerUpShopCostIncrease, getSuppressionBombShopCost, getSuppressionBombPurchasesForLevel, getEmpShopCost, getTowerShopCost, getTowerPurchasesForType, getTowerBaseShopCost, getTowerShopCostIncrease, getShieldCost, getSuppressionBombCost, getBomberImpactZone, getBomberImpactSplashLabel, getArtifactById, getSuppressionBombTotalUses, getSuppressionBombRadius, getSuppressionBombHexCount, getEffectiveSuppressionBombPower, getTowerExtinguishType, formatExtinguishTypeTooltipLine, EXTINGUISH_TYPE_SUPPRESSION, EXTINGUISH_TYPE_WATER, getEffectiveShieldHealth, clampSuppressionBombLevel, clampShieldLevel, getShieldItemSpriteFilename, getSuppressionBundleItemSpritePath, formatWaterDamageRate, formatDisplayHundredths, formatClockMinutesSecondsTenths, getTowerMaxHealth, getTowerBaseHealth, formatEveryInterval, formatDurationSeconds, getPermanentPowerUpDescription, getTempPowerUpDescription, getPowerUpPerStackFraction, formatPowerUpEffectPercent, formatTempPowerUpMapPickupSummary, getWaterTankTypeConfig, getHeroPowerJetMultiplier, getHeroPowerSpreadMultiplier, getHeroPowerRainTowerMultiplier, getHeroPowerBomberDamageMultiplier, getHeroPowerPulsingTowerMultiplier, getHeroPowerPerimeterTowerMultiplier, getHeroPowerChargeTowerMultiplier, getHeroPowerFireDamageResistanceMultiplier, getPerimeterPower, clampPerimeterRing, getChargeAttackInterval, getChargePerHexPower, getChargeTotalHpPerBomb, getChargeImpactZone, clampChargeTargetDistance, normalizeChargeMode, getChargeModeLabel, getChargeModeIcon, getHealthBarFillColor, getVortexLevelConfig, getEffectiveDungeonEmptyChancePercent, getTowerDisplayName, getTowerSuperchargePowerMultiplier, getTowerSuperchargeRangeBonus, getTowerSuperchargedAttrs, getSuperchargeAttributeDef, getSuperchargerCount, getSuperchargerTokenCost, getTowerStatSlotCount, getTowerUpgradeTrackAttrId, getBurningContainerConfig, normalizeBurningContainerKind, getDigSiteBaseCashReward, getDigSiteNoDamageBonusHint, getDigSiteProtectionBonusCurrency, getHeroBlessingEnhancementTooltipHtmlForTower, getHeroBlessingEnhancementTooltipHtmlForItem } from '../config.js';
import { getTowerRangeHexBonusForGameState, getTempPowerUpTimeReference, isHealthBarDamageSimActive } from './tempPowerUpClock.js';
import { getArtifactTraderSoughtTooltipLine, getArtifactTradedLabelColor, isArtifactTradedToTrader } from './artifactTrader.js';
import { getArtifactOnLoanLabelColor, isArtifactLoanedToMuseum } from './artifactMuseum.js';
import { assetUrl } from './assetUrl.js';
import { getShopPricePassDef, hasShopPricePass, getShopPricePassAcquireHint } from './shopPricePasses.js';

/** Muted helper copy for placement-phase inventory hints (matches shop footnotes). */
const TOOLTIP_HELPER_NOTE_COLOR = '#AAAAAA';
const PLACEMENT_PHASE_DRAG_STORE_HINT = 'During placement phase, drag to move or right-click to store in inventory.';

function tooltipPlacementPhaseDragStoreHintHtml(marginTopPx = 12) {
  return `<div style="color: ${TOOLTIP_HELPER_NOTE_COLOR}; margin-top: ${marginTopPx}px; font-size: 11px;">${PLACEMENT_PHASE_DRAG_STORE_HINT}</div>`;
}

/**
 * Sixagon heal-vine stack line, e.g. "2 healing vines (+125% health regen)".
 * @param {number} stacks
 * @param {number} regrowMultiplier - Combined multiplier from {@link SixagonSystem#getTowerRegrowMultiplier}
 * @returns {string}
 */
export function formatSixagonHealVineStatus(stacks, regrowMultiplier) {
  const count = Math.max(1, Math.floor(Number(stacks)) || 1);
  const mult = Number.isFinite(regrowMultiplier) ? regrowMultiplier : 1;
  const healPct = Math.round((mult - 1) * 100);
  const vineWord = count === 1 ? 'healing vine' : 'healing vines';
  return `${count} ${vineWord} (+${healPct}% health regen)`;
}

function getEmpTooltipDescriptionHtml() {
  return `<div style="color: #FFFFFF; margin-top: 8px; font-size: 15px; line-height: 1.5;">Triggers an immensely powerful shockwave that covers the entire map with suppression, extinguishing all fires and vortices.</div>`;
}

function getHexelixirTooltipDescriptionHtml() {
  return `<div style="color: #FFFFFF; margin-top: 8px; font-size: 15px; line-height: 1.5;">Place anywhere on the map to fully restore health and shields of all towers.</div>`;
}

/** @param {{ placementDragHint?: boolean }} [options] */
function appendPlacementDragHintIfRequested(html, options = {}) {
  if (options.placementDragHint !== true) return html;
  return html + tooltipPlacementPhaseDragStoreHintHtml();
}

/** Muted shop note: starting price, then the per-purchase increase, each on its own line. */
export function shopOriginalCostNote(originalCost, increaseSentence) {
  const base = Math.max(0, Math.floor(Number(originalCost) || 0));
  const increase = String(increaseSentence || '').replace(/\.\s*$/, '');
  return `<div style="color: #AAAAAA; margin-top: 8px; font-size: 12px; line-height: 1.4;">Original cost: $${base.toLocaleString()}<br>${increase}</div>`;
}

/** Shop note when a price pass locked this item — still show catalog original cost. */
export function shopPriceLockedNote(originalCost) {
  const base = Math.max(0, Math.floor(Number(originalCost) || 0));
  return `<div style="color: #AAAAAA; margin-top: 8px; font-size: 12px; line-height: 1.4;">Original cost: $${base.toLocaleString()}<br>Price locked for this run</div>`;
}

/** Shop-only helper: when this item first appeared in the shop (player level). */
export function shopUnlockedAtLevelNote(unlockLevel) {
  const level = Math.max(1, Math.floor(Number(unlockLevel) || 0));
  if (level <= 0) return '';
  return `<div style="color: #AAAAAA; margin-top: 8px; font-size: 12px; line-height: 1.4;">Unlocked at Level ${level}</div>`;
}

/** Append {@link shopUnlockedAtLevelNote} after existing shop helper text. */
export function appendShopUnlockedAtLevelNote(tooltipHtml, unlockLevel) {
  const note = shopUnlockedAtLevelNote(unlockLevel);
  if (!note) return tooltipHtml || '';
  return `${tooltipHtml || ''}${note}`;
}

/**
 * Smooth a 0–1 fill ratio with rate-tracking so tooltip HP coasts between
 * discrete game-tick updates (same system as map bars / overlay).
 * Prefer sharing map animation keys (`hp-*`) so hover inherits an already-warm meter.
 * @param {number} targetRatio
 * @param {{
 *   renderer?: { getLinearAnimatedValue?: Function, getAnimatedValue?: Function, deltaTime?: number }|null,
 *   animationKey?: string|null,
 *   hintVelocity?: number,
 * }} [options]
 * @returns {number}
 */
function getSmoothedTooltipRatio(targetRatio, options = {}) {
  const clamped = Math.max(0, Math.min(1, targetRatio));
  const renderer = options.renderer;
  const key = options.animationKey;
  if (!renderer || !key) {
    return clamped;
  }
  const gs = options.gameState ?? renderer.gameState ?? null;
  // Frozen sim: show the real ratio and pin shared animator state — never coast.
  if (!isHealthBarDamageSimActive(gs)) {
    if (typeof renderer.getLinearAnimatedValue === 'function') {
      renderer.getLinearAnimatedValue(key, clamped, 0, 1, {
        hintVelocity: 0,
        clampUnitInterval: true,
      });
    }
    return clamped;
  }
  // Match map bars (0.12s). HP is applied per frame; a 1s tick made shared
  // hp-* keys coast a burst all the way to empty.
  const tickSec = options.tickSec != null
    ? Math.max(0.05, Number(options.tickSec) || 0.05)
    : 0.12;
  const dt = renderer.deltaTime || 0.016;
  // Non-zero hint seeds coast. Zero hint while sim is live is omitted so brief spray
  // gaps (jet/pulse) keep residual velocity — unless stopCoast pins invent-drain (e.g. HP
  // behind an active shield). Frozen sim still pins with hintVelocity:0 above.
  let hintOpts = {};
  if (options.stopCoast) {
    hintOpts = { hintVelocity: 0 };
  } else if (options != null && Object.prototype.hasOwnProperty.call(options, 'hintVelocity')) {
    const hv = Number(options.hintVelocity) || 0;
    if (Math.abs(hv) > 1e-9) {
      hintOpts = { hintVelocity: hv };
    }
  }
  hintOpts = { ...hintOpts, clampUnitInterval: true };
  let smoothed;
  if (typeof renderer.getLinearAnimatedValue === 'function') {
    smoothed = renderer.getLinearAnimatedValue(key, clamped, dt, tickSec, hintOpts);
  } else if (typeof renderer.getAnimatedValue === 'function') {
    smoothed = renderer.getAnimatedValue(key, clamped, dt);
  } else {
    return clamped;
  }
  return Math.max(0, Math.min(1, smoothed));
}

/**
 * Tooltip HP row: heart icon, RTS-style bar, then "current / max" (no percentage).
 * @param {number} currentHealth
 * @param {number} maxHealth
 * @param {{
 *   className?: string,
 *   fillColor?: string,
 *   renderer?: object|null,
 *   animationKey?: string|null,
 *   hintVelocity?: number,
 * }} [options]
 * @returns {string}
 */
export function buildTooltipHealthRow(currentHealth, maxHealth, options = {}) {
  const max = Math.max(1, Math.round(maxHealth));
  const targetRatio = Math.max(0, Math.min(1, Math.max(0, currentHealth) / max));
  const ratio = getSmoothedTooltipRatio(targetRatio, options);
  // Whole numbers only — tenths belong on the extinguish ETA countdown, not HP text.
  const current = Math.round(ratio * max);
  const pct = ratio * 100;
  const fillColor = options.fillColor || getHealthBarFillColor(ratio);
  const extraClass = options.className ? ` ${options.className}` : '';
  return (
    `<div class="tooltip-health-row${extraClass}">` +
    `<img class="tooltip-health-row__icon" src="assets/images/misc/health.png" alt="" />` +
    `<div class="tooltip-health-row__bar-group">` +
    `<span class="tooltip-health-row__track" aria-hidden="true">` +
    `<span class="tooltip-health-row__fill" style="width:${pct.toFixed(2)}%;background:${fillColor};"></span>` +
    `</span>` +
    `<span class="tooltip-health-row__text">${current} / ${max}</span>` +
    `</div>` +
    `</div>`
  );
}

/**
 * Tooltip shield row: shield icon, pink bar (matches map / Towers On Map panel), then "current / max".
 * @param {number} shieldLevel 1–4 (sprite tier)
 * @param {number} currentShield
 * @param {number} maxShield
 * @param {{
 *   className?: string,
 *   renderer?: object|null,
 *   animationKey?: string|null,
 * }} [options]
 * @returns {string}
 */
/**
 * Remaining HP that water still needs to drain/flood on this hex (null if water doesn't finish an item here).
 * Dig sites are excluded (water protects them, doesn't drain HP).
 * @param {object|null|undefined} gameState
 * @param {number} q
 * @param {number} r
 * @returns {{ remaining: number, animKey: string }|null}
 */
function getWaterExtinguishRemainingInfo(gameState, q, r) {
  const hex = gameState?.gridSystem?.getHex?.(q, r);
  if (!hex) return null;

  const infoOf = (item, keyPrefix) => {
    if (!item || item.isActive === false || item.id == null) return null;
    const hp = Number(item.health);
    if (!Number.isFinite(hp)) return null;
    return { remaining: Math.max(0, hp), animKey: `${keyPrefix}-${item.id}` };
  };

  if (hex.hasWaterTank) {
    return infoOf(gameState.waterTankSystem?.getWaterTankAt?.(q, r), 'eta-tank');
  }
  if (hex.hasBurningVault) {
    return infoOf(gameState.burningVaultSystem?.getItemAt?.(q, r), 'eta-vault');
  }
  if (hex.hasDungeonEntrance) {
    // Dungeon health is remaining unflooded HP — water counts this down to 0.
    return infoOf(gameState.dungeonEntranceSystem?.getItemAt?.(q, r), 'eta-dungeon');
  }
  if (hex.hasVortex) {
    return infoOf(gameState.vortexSystem?.getItemAt?.(q, r), 'eta-vortex');
  }
  if (hex.hasTempPowerUpItem) {
    return infoOf(gameState.tempPowerUpItemSystem?.getItemAt?.(q, r), 'eta-temp');
  }
  if (hex.hasHexalonSample) {
    return infoOf(gameState.hexalonSampleSystem?.getItemAt?.(q, r), 'eta-hexalon');
  }
  if (hex.hasMysteryItem) {
    return infoOf(gameState.mysteryItemSystem?.getItemAt?.(q, r), 'eta-mystery');
  }
  if (hex.hasArtifactItem) {
    return infoOf(gameState.artifactSystem?.getItemAt?.(q, r), 'eta-artifact');
  }
  if (hex.hasCurrencyItem) {
    const cis = gameState.currencyItemSystem;
    const item =
      (hex.currencyItemId && cis?.getItem?.(hex.currencyItemId)) ||
      cis?.getItemAt?.(q, r);
    return infoOf(item, 'eta-currency');
  }
  if (hex.isBurning) {
    const progress = Number(hex.extinguishProgress);
    if (!Number.isFinite(progress)) return null;
    return { remaining: Math.max(0, progress), animKey: `eta-fire-${q},${r}` };
  }

  return null;
}

/**
 * Live water power currently hitting a map hex (HP/second).
 * Shown only while actively extinguishing (rate > 0). When remaining HP is known,
 * appends an orange ETA countdown in seconds:tenths form (coasted between discrete HP samples).
 * @param {object|null|undefined} gameState
 * @param {number} q
 * @param {number} r
 * @returns {string} HTML row, or empty string when rate is 0
 */
export function buildTooltipWaterHitRateRow(gameState, q, r) {
  const rate = gameState?.gridSystem?.getWaterHitRate?.(q, r) || 0;
  if (!(rate > 0)) return '';

  let countdownHtml = '';
  const info = getWaterExtinguishRemainingInfo(gameState, q, r);
  if (info) {
    let remainingHp = info.remaining;
    const renderer = gameState?.renderer;
    if (renderer && typeof renderer.getLinearAnimatedValue === 'function') {
      const tickSec = Math.max(0.05, (CONFIG.GAME_TICK_RATE || 1000) / 1000);
      // Coast remaining HP only while damage sim is live. Pause/placement still show
      // remainingHp / rate as a frozen prediction from coverage preview.
      const hintOpts = isHealthBarDamageSimActive(gameState)
        ? { hintVelocity: -rate }
        : { hintVelocity: 0 };
      remainingHp = Math.max(
        0,
        renderer.getLinearAnimatedValue(
          info.animKey,
          info.remaining,
          renderer.deltaTime || 0.016,
          tickSec,
          hintOpts
        )
      );
    }
    const seconds = remainingHp / rate;
    countdownHtml =
      `<span style="color: #FFC41D; font-weight: 700; font-variant-numeric: tabular-nums;">${formatClockMinutesSecondsTenths(seconds)}</span>`;
  }
  return (
    `<div style="color: #00D9FF; margin-top: 4px; font-size: 13px; display: flex; align-items: center; gap: 6px; line-height: 1.2;">` +
    `<img src="assets/images/misc/fire_blue.png" style="width: 16px; height: 16px; image-rendering: crisp-edges; flex-shrink: 0;" alt="" />` +
    `<span>Extinguishing at ${formatWaterDamageRate(rate)} HP/sec</span>` +
    countdownHtml +
    `</div>`
  );
}

/**
 * Seconds until this vortex steps into the grove. Directly under the extinguish row.
 * Infinity (a Sixagon seals the path) renders as ∞.
 * @param {object|null|undefined} gameState
 * @param {object} item
 * @returns {string}
 */
function getActiveWaveTimeRemainingSec(gameState) {
  if (!gameState?.wave?.isActive) return null;
  const tr = Number(gameState.wave.timeRemaining);
  if (!Number.isFinite(tr)) return null;
  return Math.max(0, tr);
}

function buildVortexTimeToGroveRow(gameState, item) {
  const seconds = gameState?.vortexSystem?.getSecondsUntilGrove?.(item);
  if (seconds == null || (!Number.isFinite(seconds) && seconds !== Infinity)) return '';
  const value = seconds === Infinity ? '∞' : formatClockMinutesSecondsTenths(seconds);
  const waveSec = getActiveWaveTimeRemainingSec(gameState);
  const wontReachBeforeWaveEnds =
    waveSec != null
    && (seconds === Infinity || (Number.isFinite(seconds) && seconds > waveSec + 0.05));
  const timeColor = wontReachBeforeWaveEnds ? '#00D9FF' : '#FF3B3B';
  const icon = wontReachBeforeWaveEnds ? 'fire_blue.png' : 'fire_red.png';
  return (
    `<div style="color: #FFFFFF; margin-top: 2px; font-size: 13px; display: flex; align-items: center; gap: 6px; line-height: 1.2;">` +
    `<img src="assets/images/misc/${icon}" style="width: 16px; height: 16px; image-rendering: crisp-edges; flex-shrink: 0;" alt="" />` +
    `<span>Time until reaches grove: <span style="color: ${timeColor}; font-weight: 700; font-variant-numeric: tabular-nums;">${value}</span></span>` +
    `</div>`
  );
}

export function buildTooltipShieldRow(shieldLevel, currentShield, maxShield, options = {}) {
  const max = Math.max(1, Math.round(maxShield));
  const targetRatio = Math.max(0, Math.min(1, Math.max(0, currentShield) / max));
  const ratio = getSmoothedTooltipRatio(targetRatio, options);
  const current = Math.round(ratio * max);
  const pct = ratio * 100;
  const extraClass = options.className ? ` ${options.className}` : '';
  const shieldSprite = getShieldItemSpriteFilename();
  return (
    `<div class="tooltip-health-row tooltip-shield-row${extraClass}">` +
    `<img class="tooltip-health-row__icon tooltip-shield-row__icon" src="assets/images/items/${shieldSprite}" alt="" />` +
    `<div class="tooltip-health-row__bar-group">` +
    `<span class="tooltip-health-row__track" aria-hidden="true">` +
    `<span class="tooltip-health-row__fill tooltip-shield-row__fill" style="width:${pct.toFixed(2)}%;"></span>` +
    `</span>` +
    `<span class="tooltip-health-row__text tooltip-shield-row__text">${current} / ${max}</span>` +
    `</div>` +
    `</div>`
  );
}

/**
 * @param {unknown} value
 * @param {boolean} [legacyDisabled]
 * @returns {'all'|'hud'|'none'}
 */
export function normalizeTooltipLevel(value, legacyDisabled = false) {
  if (value === 'all' || value === 'hud' || value === 'none') return value;
  return legacyDisabled === true ? 'none' : 'all';
}

/**
 * @returns {'all'|'hud'|'none'}
 */
export function getTooltipLevel() {
  return normalizeTooltipLevel(CONFIG.TOOLTIP_LEVEL, CONFIG.DISABLE_GAME_TOOLTIPS === true);
}

/**
 * Hover intent: a settled pointer shows the tooltip immediately; a moving one
 * waits briefly so sweeping across items does not flash tips.
 * Speeds are px/ms. Aiming is a careful hover; faster motion is a pass-through.
 */
const HOVER_INTENT_AIM_SPEED = 0.6;
const HOVER_INTENT_IDLE_MS = 36;
const HOVER_INTENT_DWELL_MS = 170;
const HOVER_INTENT_SPEED_WINDOW_MS = 48;
const HOVER_INTENT_HOST_SELECTOR = [
  '[data-tooltip]',
  '[data-hexfire-tooltip-bound]',
  '[data-debug-panel-tooltip-bound]',
  '.inventory-item',
  '.power-up-indicator',
].join(', ');

const pointerMotion = {
  samples: [],
  x: 0,
  y: 0,
  hoverEl: null,
  listening: false,
};

function ensurePointerTracking() {
  if (pointerMotion.listening || typeof document === 'undefined') return;
  pointerMotion.listening = true;
  document.addEventListener('pointermove', (event) => {
    const now = performance.now();
    pointerMotion.x = event.clientX;
    pointerMotion.y = event.clientY;
    if (event.target instanceof Element) pointerMotion.hoverEl = event.target;
    const samples = pointerMotion.samples;
    samples.push({ x: event.clientX, y: event.clientY, t: now });
    const cutoff = now - 120;
    while (samples.length > 2 && samples[0].t < cutoff) samples.shift();
  }, { capture: true, passive: true });
}

/** @returns {'aim'|'fly'} */
function readHoverMotion(now = performance.now()) {
  ensurePointerTracking();
  const samples = pointerMotion.samples;
  if (samples.length === 0) return 'aim';
  const newest = samples[samples.length - 1];
  if (now - newest.t >= HOVER_INTENT_IDLE_MS) return 'aim';

  let oldest = newest;
  for (let i = samples.length - 1; i >= 0; i--) {
    if (newest.t - samples[i].t > HOVER_INTENT_SPEED_WINDOW_MS) break;
    oldest = samples[i];
  }
  const dt = newest.t - oldest.t;
  const dist = Math.hypot(newest.x - oldest.x, newest.y - oldest.y);
  // A short gap with almost no travel is a resting pointer, not a pass-through.
  if (dt < 12) return dist >= 4 ? 'fly' : 'aim';
  const speed = dist / dt;
  return speed <= HOVER_INTENT_AIM_SPEED ? 'aim' : 'fly';
}

function cardSurface(el) {
  let node = el;
  while (
    node?.parentElement &&
    node.parentElement !== document.body &&
    node.parentElement !== document.documentElement
  ) {
    const parent = node.parentElement;
    if (parent.id === 'game-tooltip' || parent.id === 'splash-menu-tooltip') return node;
    const a = node.getBoundingClientRect();
    const p = parent.getBoundingClientRect();
    const area = Math.max(1, a.width * a.height);
    const pArea = Math.max(1, p.width * p.height);
    const parentMuchBigger = pArea > area * 1.75 && (p.width > a.width + 16 || p.height > a.height + 16);
    const parentHuge = p.width > window.innerWidth * 0.8 || p.height > window.innerHeight * 0.8;
    if (parentMuchBigger && (parentHuge || (a.width >= 48 && a.height >= 36))) return node;
    node = parent;
  }
  return node;
}

/** Element that should count as one tooltip target while the pointer moves inside it. */
function hoverIntentElement(el) {
  if (!el || el.nodeType !== 1) return null;
  if (el.closest('#game-tooltip, #splash-menu-tooltip')) return null;
  const marked = el.closest(HOVER_INTENT_HOST_SELECTOR);
  if (marked) return marked;
  const control = el.closest('button, [role="button"], a');
  if (control && !control.closest('#game-tooltip, #splash-menu-tooltip')) return control;
  return cardSurface(el);
}

function currentHoverIntentElement() {
  ensurePointerTracking();
  const raw = pointerMotion.hoverEl || document.elementFromPoint(pointerMotion.x, pointerMotion.y);
  return hoverIntentElement(raw);
}

function fallbackHoverIntentKey(content) {
  return `tip:${String(content).replace(/\d+/g, '#').slice(0, 160)}`;
}

/**
 * Shared by game tooltips and the main-menu tooltip.
 * `show(true)` means the pointer is aiming — reveal with no fade delay.
 * `show(false)` means the dwell elapsed while the pointer was still moving.
 * Leaving the target cancels via `cancel()` (mouseleave). The wait must not
 * end itself from the target's border box: art and badges draw outside that
 * box while the pointer is still on the item, and dropping the wait there
 * never retries once the cursor stops.
 * @returns {{ request: Function, cancel: Function }}
 */
export function createHoverIntentGate() {
  ensurePointerTracking();
  let hold = null;
  let api = null;
  let openKey = null;
  let raf = 0;
  let timer = 0;

  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = 0;
  };

  const cancel = () => {
    hold = null;
    api = null;
    openKey = null;
    stop();
    clearTimer();
  };

  const finish = (instant) => {
    if (!hold || !api) return;
    const show = api.show;
    const key = hold.key;
    hold = null;
    openKey = key;
    stop();
    clearTimer();
    show(instant);
  };

  const armTimer = () => {
    clearTimer();
    // rAF can stop if a frame bails. A resting cursor still gets the tooltip.
    timer = setTimeout(() => finish(true), HOVER_INTENT_DWELL_MS);
  };

  const tick = () => {
    raf = 0;
    if (!hold || !api) return;
    const aimed = readHoverMotion() === 'aim';
    if (!aimed && performance.now() - hold.since < HOVER_INTENT_DWELL_MS) {
      raf = requestAnimationFrame(tick);
      return;
    }
    finish(aimed);
  };

  const request = (key, nextApi) => {
    api = nextApi;
    if (hold && hold.key === key) {
      if (readHoverMotion() === 'aim') {
        finish(true);
        return;
      }
      if (!raf) raf = requestAnimationFrame(tick);
      if (!timer) armTimer();
      return;
    }
    if (readHoverMotion() === 'aim' || (openKey === key && openKey != null)) {
      hold = null;
      stop();
      clearTimer();
      openKey = key;
      nextApi.show(true);
      return;
    }
    if (typeof nextApi.conceal === 'function') nextApi.conceal();
    openKey = null;
    hold = { key, since: performance.now() };
    armTimer();
    if (!raf) raf = requestAnimationFrame(tick);
  };

  return { request, cancel };
}

/** Bold 14/16px line at the top of a tooltip is the item name. Status labels stay on Exo 2. */
function markTooltipItemNames(root) {
  root.querySelectorAll('div, span').forEach((el) => {
    const style = el.getAttribute('style') || '';
    const bold = /font-weight:\s*(bold|700)\b/i.test(style);
    const titleSize = /font-size:\s*(14|16)px\b/i.test(style);
    if (!bold || !titleSize) return;
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (/^(traded|on loan|permanent)$/i.test(text)) return;
    if (/^[A-Za-z][A-Za-z ]{0,20}:$/.test(text)) return;
    const sizeMatch = style.match(/font-size:\s*(\d+(?:\.\d+)?)px/i);
    if (sizeMatch) {
      el.style.fontSize = `${parseFloat(sizeMatch[1]) + 2}px`;
    }
    el.classList.add('tooltip-item-name');
  });
}

export class TooltipSystem {
  constructor(gameState = null) {
    this.gameState = gameState;
    this.tooltip = null;
    this.currentContent = null;
    this.mouseX = 0;
    this.mouseY = 0;
    /** True if the last show() came from the map canvas (live refresh in game loop). */
    this._fromCanvas = false;
    /** True while a map tooltip is waiting on hover intent (not on screen yet). */
    this._holdFromCanvas = false;
    /** Last HTML written to #game-tooltip; skipping duplicate writes keeps CSS animations running (canvas refreshes every frame). */
    this._lastRenderedHtml = null;
    /** Hover-intent target currently shown, or null while hidden. */
    this._intentKey = null;
    /** Latest show() payload, including one deferred until the pointer settles. */
    this._pendingPayload = null;
    this._enterSnap = 0;
    this._intentGate = createHoverIntentGate();
    /** When true, #game-tooltip is reparented under #settingsModal for correct stacking. */
    this.createTooltip();
  }

  /** Keep tooltip on body (last child) so it stacks above #settingsModal. */
  _ensureTooltipOnBody() {
    if (!this.tooltip) return;
    document.body.appendChild(this.tooltip);
  }

  _syncSplashMenuTooltipMode() {
    if (!this.tooltip) return;
    const splash = document.getElementById('settingsModal');
    const onSplashMenu =
      splash?.classList.contains('active') &&
      !this._fromCanvas &&
      !this.tooltip.classList.contains('game-tooltip--hero-portrait');
    this.tooltip.classList.toggle('game-tooltip--splash-menu', onSplashMenu);
  }

  /**
   * Create the tooltip element
   */
  createTooltip() {
    this.tooltip = document.createElement('div');
    this.tooltip.id = 'game-tooltip';
    this.tooltip.style.display = 'none';
    this.tooltip.style.position = 'fixed'; /* Fixed positioning to appear above sidebar (which is also fixed) */
    this.tooltip.style.pointerEvents = 'none';
    this.tooltip.style.zIndex = '210000'; // Above gameplay hints (200000); CSS !important is the source of truth
    this.tooltip.style.maxWidth = '320px';
    // Frame (chamfered glass, ring, ember tick) lives in CSS on ::before / ::after.
    this.tooltip.style.padding = '14px 16px';
    this.tooltip.style.fontSize = '13px';
    this.tooltip.style.fontFamily = "'Exo 2', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";
    this.tooltip.style.lineHeight = '1.6';
    
    // Append to body so the tooltip stacks with other fixed UI (sidebar, hints, modals).
    // CSS sets z-index: 210000 !important, above gameplay hints (200000).
    document.body.appendChild(this.tooltip);
  }

  /**
   * Show tooltip with content
   * @param {string|Array<string>} htmlContent - HTML content to display (single string or array of strings for multiple tooltips)
   * @param {number} mouseX - Mouse X position
   * @param {number} mouseY - Mouse Y position
   * @param {{ allowInTutorial?: boolean, fromCanvas?: boolean, heroPortrait?: boolean, intentKey?: string }} [options] - allowInTutorial for UI during tutorial; fromCanvas when the map is the source (enables per-frame content refresh); heroPortrait raises stacking above speech bubbles; intentKey separates map targets that share the canvas element
   */
  show(htmlContent, mouseX, mouseY, options = {}) {
    if (!this.tooltip) return;
    const level = getTooltipLevel();
    const fromCanvas = options.fromCanvas === true;
    if (level === 'none' || (level === 'hud' && fromCanvas)) {
      this.hide();
      return;
    }
    // Disable tooltips during tutorial to avoid cluttering the UI (exceptions via allowInTutorial)
    if (this.gameState?.tutorialMode && !options.allowInTutorial) {
      this.hide();
      return;
    }

    const contents = Array.isArray(htmlContent) ? htmlContent : [htmlContent];
    let combinedContent = '';
    contents.forEach((content, index) => {
      if (index > 0) {
        combinedContent += '<div class="game-tooltip-sep"></div>';
      }
      combinedContent += content;
    });

    const payload = { combinedContent, mouseX, mouseY, options };
    const key = this._hoverIntentKey(options, combinedContent);

    // Already reading this target: keep it current, including live map stats.
    if (this.isVisible() && this._intentKey === key) {
      this._pendingPayload = payload;
      this._commitTooltip(payload);
      return;
    }

    this._pendingPayload = payload;
    this._holdFromCanvas = fromCanvas;
    this._intentGate.request(key, {
      conceal: () => this._concealTooltipForIntent(),
      show: () => {
        const pending = this._pendingPayload;
        if (!pending) return;
        this._holdFromCanvas = false;
        this._intentKey = key;
        this._commitTooltip(pending);
      },
    });
  }

  _hoverIntentKey(options, combinedContent) {
    if (options.intentKey != null) return options.intentKey;
    if (options.fromCanvas) return `canvas:${fallbackHoverIntentKey(combinedContent)}`;
    return currentHoverIntentElement() ?? fallbackHoverIntentKey(combinedContent);
  }

  /**
   * Put a prepared tooltip on screen, already at full opacity.
   * @param {{ combinedContent: string, mouseX: number, mouseY: number, options: object }} payload
   */
  _commitTooltip(payload) {
    const { combinedContent, mouseX, mouseY, options } = payload;
    this._fromCanvas = options.fromCanvas === true;
    this._holdFromCanvas = false;
    this.tooltip.classList.toggle('game-tooltip--hero-portrait', options.heroPortrait === true);

    const blackfyreSpawnerTooltip = combinedContent.includes('game-tooltip-blackfyre-spawner');
    const tempPowerUpPickupTooltip = combinedContent.includes('game-tooltip-temp-powerup-pickup');
    const tooltipMaxWidth = tempPowerUpPickupTooltip
      ? 'max-content'
      : blackfyreSpawnerTooltip
        ? '330px'
        : '320px';

    this.tooltip.classList.toggle('game-tooltip--temp-powerup-pickup', tempPowerUpPickupTooltip);

    const alreadyVisible = this.tooltip.style.display === 'block';
    this.currentContent = combinedContent;
    this.mouseX = mouseX;
    this.mouseY = mouseY;

    if (alreadyVisible && combinedContent === this._lastRenderedHtml) {
      this._ensureTooltipOnBody();
      this._syncSplashMenuTooltipMode();
      this.tooltip.style.maxWidth = tooltipMaxWidth;
      this._updatePositionAfterLayout();
      return;
    }

    this._lastRenderedHtml = combinedContent;
    this.tooltip.innerHTML = combinedContent;
    markTooltipItemNames(this.tooltip);
    this._ensureTooltipOnBody();
    this._syncSplashMenuTooltipMode();
    this._syncAccent();
    // Show at full opacity. A fade started while display is still none never
    // runs, and the fill stays at opacity 0 until the tab is backgrounded.
    this._clearEnterMotion();
    this.tooltip.style.display = 'block';
    this.tooltip.style.maxWidth = tooltipMaxWidth;
    this._updatePositionAfterLayout();
  }

  /** Hide the box without cancelling a hover-intent wait for a new target. */
  _concealTooltipForIntent() {
    if (!this.tooltip) return;
    if (this._enterSnap) {
      cancelAnimationFrame(this._enterSnap);
      this._enterSnap = 0;
    }
    this.tooltip.style.display = 'none';
    this.tooltip.classList.remove(
      'game-tooltip--enter',
      'game-tooltip--intent',
      'game-tooltip--hero-portrait',
      'game-tooltip--temp-powerup-pickup',
      'game-tooltip--splash-menu'
    );
    this.currentContent = null;
    this._lastRenderedHtml = null;
    this._fromCanvas = false;
    this._intentKey = null;
    this._clearTooltipHealthAnimations();
  }

  /**
   * Tint the frame's corner glints and top tick from the content: a saturated item/tower name
   * colour first, then a rarity word, else the default ember (set in CSS).
   */
  _syncAccent() {
    const el = this.tooltip;
    const toRgb = (node) => {
      if (!node) return null;
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(node).color);
      if (!m) return null;
      const rgb = [+m[1], +m[2], +m[3]];
      const hi = Math.max(...rgb);
      return hi > 90 && hi - Math.min(...rgb) > 60 ? rgb : null;
    };
    let rgb = null;
    const name = el.querySelector('.tooltip-item-name');
    if (name) {
      rgb = toRgb(name);
      if (!rgb) {
        for (const child of name.querySelectorAll('[style*="color"]')) {
          rgb = toRgb(child);
          if (rgb) break;
        }
      }
    }
    if (!rgb) {
      for (const node of el.querySelectorAll('div, span')) {
        if (node.childElementCount === 0 && /^(common|uncommon|rare|epic|legendary)$/i.test(node.textContent.trim())) {
          rgb = toRgb(node);
          if (rgb) break;
        }
      }
    }
    if (rgb) {
      const hi = rgb.map((c) => Math.round(c + (255 - c) * 0.5));
      el.style.setProperty('--tt-accent', rgb.join(', '));
      el.style.setProperty('--tt-accent-hi', hi.join(', '));
    } else {
      el.style.removeProperty('--tt-accent');
      el.style.removeProperty('--tt-accent-hi');
    }
  }

  /** Drop a leftover fade. Entrance motion stays off so the glass cannot stick at opacity 0. */
  _clearEnterMotion() {
    const el = this.tooltip;
    if (!el) return;
    el.classList.remove('game-tooltip--enter', 'game-tooltip--intent');
    if (this._enterSnap) {
      cancelAnimationFrame(this._enterSnap);
      this._enterSnap = 0;
    }
    clearTimeout(this._enterTimer);
  }

  _updatePositionAfterLayout() {
    this.updatePosition();
    if (!this.tooltip?.classList.contains('game-tooltip--splash-menu')) return;
    requestAnimationFrame(() => {
      if (this.tooltip?.style.display === 'block' && this.currentContent) {
        this.updatePosition();
      }
    });
  }

  /**
   * Hide the tooltip
   */
  hide() {
    if (!this.tooltip) return;

    this._intentGate?.cancel();
    this._pendingPayload = null;
    this._holdFromCanvas = false;
    this._intentKey = null;
    if (this._enterSnap) {
      cancelAnimationFrame(this._enterSnap);
      this._enterSnap = 0;
    }
    clearTimeout(this._enterTimer);

    this.tooltip.style.display = 'none';
    this.tooltip.style.maxWidth = '320px';
    this.tooltip.classList.remove('game-tooltip--hero-portrait');
    this.tooltip.classList.remove('game-tooltip--temp-powerup-pickup');
    this.tooltip.classList.remove('game-tooltip--splash-menu');
    this.tooltip.classList.remove('game-tooltip--enter');
    this.tooltip.classList.remove('game-tooltip--intent');
    this.currentContent = null;
    this._fromCanvas = false;
    this._lastRenderedHtml = null;
    this._ensureTooltipOnBody();
    this._clearTooltipHealthAnimations();
  }

  /** Keep shared `hp-*` meter state warm across hover; only drop legacy `tt-hp-*` keys. */
  _clearTooltipHealthAnimations() {
    const renderer = this.gameState?.renderer;
    if (!renderer) return;
    const clearLegacy = (map) => {
      if (!map || typeof map.keys !== 'function') return;
      for (const key of [...map.keys()]) {
        if (typeof key === 'string' && key.startsWith('tt-hp-')) {
          map.delete(key);
        }
      }
    };
    clearLegacy(renderer.linearAnimatedValues);
    clearLegacy(renderer.animatedValues);
  }

  /**
   * Hint velocity (ratio/sec) from live water hit rate and/or fire+vortex DPS on a hex.
   * Cold tooltips use this so the bar moves immediately before the next tick sample.
   * Approximate is fine — real samples correct the rate within a tick.
   * @param {number} q
   * @param {number} r
   * @param {number} maxHealth
   * @param {{ gaining?: boolean, waterOnly?: boolean, ignoreWater?: boolean }} [opts]
   *   - gaining: dungeon flood counts up (displayed value = flooded)
   *   - waterOnly: ignore fire/vortex threat (vortex HP only drains from water)
   *   - ignoreWater: legacy; towers now use waterProtects like dig sites
   *   - waterProtects: water on the hex blocks fire/vortex DPS (dig sites, towers)
   * @returns {number}
   */
  _hintHealthRatioVelocity(q, r, maxHealth, opts = {}) {
    // Frozen sim (placement / pause): never seed coast — mouse-move tooltip rebuilds
    // would keep integrating a fake drain while real HP is unchanged.
    if (!isHealthBarDamageSimActive(this.gameState)) return 0;

    const max = Math.max(1, Number(maxHealth) || 1);
    const hex = this.gameState?.gridSystem?.getHex?.(q, r);
    const waterRate = Math.max(0, this.gameState?.gridSystem?.getWaterHitRate?.(q, r) || 0);

    let threatDps = 0;
    if (hex?.isBurning) {
      const fireConfig = getFireTypeConfig(hex.fireType);
      threatDps += fireConfig ? fireConfig.damagePerSecond : 1;
    }
    if (hex?.hasVortex) {
      threatDps += this.gameState?.vortexSystem?.getDamagePerSecondAt?.(q, r) || 0;
    }

    let netHpPerSec = 0;
    if (opts.gaining) {
      netHpPerSec = waterRate;
    } else if (opts.fireRefills) {
      // Burning vault/chest: match burningVaultSystem.updateHealth multipliers.
      let refill = threatDps;
      if (refill > 0) {
        const powerUps = this.gameState?.player?.powerUps || {};
        const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
        refill *=
          getPowerUpMultiplier('fireDamage', powerUps, tempPowerUps, this.gameState) *
          getHeroPowerFireDamageResistanceMultiplier(this.gameState);
      }
      netHpPerSec = refill - waterRate;
    } else if (opts.waterOnly) {
      // Vortexes (etc.): only water reduces HP — never treat their own DPS as self-damage.
      netHpPerSec = waterRate > 0 ? -waterRate : 0;
    } else if (opts.ignoreWater) {
      // Legacy: fire/vortex only (no water protection).
      if (threatDps > 0) {
        const powerUps = this.gameState?.player?.powerUps || {};
        const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
        const fireDamageMult =
          getPowerUpMultiplier('fireDamage', powerUps, tempPowerUps, this.gameState) *
          getHeroPowerFireDamageResistanceMultiplier(this.gameState);
        netHpPerSec = -threatDps * fireDamageMult;
      }
      const towerAtHex = this.gameState?.towerSystem?.getTowerAt?.(q, r);
      if (towerAtHex?.id) {
        netHpPerSec -= this.gameState?.burningVaultSystem?.getZapDpsOnTower?.(towerAtHex.id) || 0;
      }
    } else if (opts.waterProtects) {
      let threatAfterMult = threatDps;
      if (threatAfterMult > 0) {
        const powerUps = this.gameState?.player?.powerUps || {};
        const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
        threatAfterMult *=
          getPowerUpMultiplier('fireDamage', powerUps, tempPowerUps, this.gameState) *
          getHeroPowerFireDamageResistanceMultiplier(this.gameState);
      }
      netHpPerSec = -Math.max(0, threatAfterMult - waterRate);
    } else {
      // Tanks / pickups / grove: water and fire both reduce HP
      netHpPerSec = -(waterRate + threatDps);
    }

    if (!Number.isFinite(netHpPerSec) || Math.abs(netHpPerSec) < 1e-6) return 0;
    return netHpPerSec / max;
  }

  /** True when a game canvas tooltip is currently shown (used to refresh live stats without mouse movement). */
  isVisible() {
    if (!this.tooltip) return false;
    return this.tooltip.style.display !== 'none' && this.currentContent != null;
  }

  /** True if the visible tooltip was opened from the map canvas (not inventory / UI). */
  isFromCanvas() {
    return this._fromCanvas === true || this._holdFromCanvas === true;
  }

  /**
   * Update tooltip position to follow mouse
   * @param {number} mouseX - Mouse X position
   * @param {number} mouseY - Mouse Y position
   */
  updateMousePosition(mouseX, mouseY) {
    this.mouseX = mouseX;
    this.mouseY = mouseY;
    if (this._pendingPayload) {
      this._pendingPayload.mouseX = mouseX;
      this._pendingPayload.mouseY = mouseY;
    }
    if (this.tooltip?.style.display === 'block' && this.currentContent) {
      this.updatePosition();
    }
  }

  /**
   * Update tooltip position based on current mouse position
   */
  updatePosition() {
    if (!this.tooltip || !this.currentContent) return;
    
    const tooltipWidth = this.tooltip.offsetWidth || 200;
    const tooltipHeight = this.tooltip.offsetHeight || 50;
    const offsetY = 50; // 50px above cursor
    
    // Use viewport coordinates since tooltip is position: fixed
    let left = this.mouseX - tooltipWidth / 2;
    let top = this.mouseY - tooltipHeight - offsetY;
    
    // Keep tooltip within viewport
    const padding = 10;
    
    if (left < padding) {
      left = padding;
    } else if (left + tooltipWidth > window.innerWidth - padding) {
      left = window.innerWidth - tooltipWidth - padding;
    }
    
    if (top < padding) {
      top = this.mouseY + offsetY; // Show below cursor if not enough space above
    }
    
    if (top + tooltipHeight > window.innerHeight - padding) {
      top = window.innerHeight - tooltipHeight - padding;
    }
    
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
  }

  /**
   * Generate HTML content for a tower tooltip
   * @param {Object} tower - Tower object
   * @param {Object} gameState - Game state (optional, for power-up calculations)
   * @param {{ vitalsOnly?: boolean, baselinePowerStats?: boolean, showBasePowerOnly?: boolean }} [options] - vitalsOnly omits usage/placement/mode helper text; baselinePowerStats uses config power only (shop previews); showBasePowerOnly shows only the base power figure (no boosted value, no “Base:” line)
   * @returns {string} HTML content
   */
  getTowerTooltipContent(tower, gameState = null, options = {}) {
    const vitalsOnly = options.vitalsOnly === true;
    const baselinePowerStats = options.baselinePowerStats === true;
    const showBasePowerOnly = options.showBasePowerOnly === true;
    const typeNames = {
      'jet': 'Jet Tower',
      'spread': 'Spread Tower',
      'pulsing': 'Pulsing Tower',
      'rain': 'Rain Tower',
      'bomber': 'Bomber Tower',
      'sentinel': 'Sentinel Tower',
      'perimeter': 'Perimeter Tower',
      'charge': 'Charge Tower',
    };
    const towerName = typeNames[tower.type] || 'Tower';

    const rangeLevel = tower.rangeLevel ?? 1;
    const powerLevel = tower.powerLevel ?? 1;
    let towerIconHtml = '';
    if (typeof window !== 'undefined' && typeof window.createTowerIconHTML === 'function') {
      towerIconHtml = window.createTowerIconHTML(
        tower.type,
        rangeLevel,
        powerLevel,
        false,
        !!tower.broken
      );
    }

    // Match map/status panel HP basis (tower.health / tower.maxHealth) so shared animator keys agree.
    const storedMax = Math.max(1, tower.maxHealth || getTowerBaseHealth(tower.type));
    const storedCurrent = Math.max(0, tower.health || 0);
    const renderer = gameState?.renderer || this.gameState?.renderer || null;
    const gsForAnim = gameState || this.gameState;
    const shieldAbsorbing = !!(tower.shield && tower.shield.health > 0);
    // Prefer renderer helpers so map / panel / tooltip share identical coast rates.
    const healthHint =
      typeof renderer?._towerHealthBarHintOpts === 'function'
        ? renderer._towerHealthBarHintOpts(tower)
        : {
            hintVelocity: shieldAbsorbing
              ? 0
              : this._hintHealthRatioVelocity(tower.q, tower.r, storedMax, { waterProtects: true }),
          };
    const hpAnim = tower.id && renderer
      ? {
          renderer,
          gameState: gsForAnim,
          animationKey: `hp-tower-${tower.id}`,
          tickSec: 0.12,
          clampUnitInterval: true,
          stopCoast: shieldAbsorbing || Math.abs(Number(healthHint.hintVelocity) || 0) < 1e-9,
          hintVelocity: Number(healthHint.hintVelocity) || 0,
        }
      : {};
    const healthLine = buildTooltipHealthRow(storedCurrent, storedMax, hpAnim);
    let shieldLine = '';
    if (shieldAbsorbing) {
      const shieldHint =
        typeof renderer?._towerShieldBarHintOpts === 'function'
          ? renderer._towerShieldBarHintOpts(tower)
          : {
              hintVelocity: this._hintHealthRatioVelocity(
                tower.q,
                tower.r,
                tower.shield.maxHealth,
                { waterProtects: true }
              ),
            };
      const shieldAnim = tower.id && renderer
        ? {
            renderer,
            gameState: gsForAnim,
            animationKey: `hp-shield-${tower.id}`,
            tickSec: 0.12,
            clampUnitInterval: true,
            hintVelocity: Number(shieldHint.hintVelocity) || 0,
            stopCoast: Math.abs(Number(shieldHint.hintVelocity) || 0) < 1e-9,
          }
        : {};
      shieldLine = buildTooltipShieldRow(
        tower.shield.level,
        tower.shield.health,
        tower.shield.maxHealth,
        shieldAnim
      );
    }

    const extinguishTypeLine = vitalsOnly
      ? ''
      : `<div class="tooltip-extinguish-type">${formatExtinguishTypeTooltipLine(getTowerExtinguishType(tower.type))}</div>`;
    const statusBarsHtml = vitalsOnly
      ? ''
      : (shieldLine
        ? `<div class="tooltip-hp-stack">${healthLine}${shieldLine}</div>`
        : healthLine);
    const vitalsBlock = vitalsOnly
      ? ''
      : `<div class="tooltip-tower-vitals">${statusBarsHtml}${extinguishTypeLine}</div>`;

    let content = '';
    if (towerIconHtml && typeof towerIconHtml === 'string' && towerIconHtml.includes('<')) {
      content += `<div class="tooltip-tower-header">
        <div class="tooltip-tower-icon">${towerIconHtml}</div>
        <div class="tooltip-tower-header-right">
          <div style="font-weight: bold; color: #FFD700; font-size: 14px;"><span class="tower-tooltip-name">${towerName}</span></div>
          ${vitalsBlock}
        </div>
      </div>`;
    } else {
      content += `<div style="font-weight: bold; color: #FFD700; margin-bottom: 8px; font-size: 14px;"><span class="tower-tooltip-name">${towerName}</span></div>`;
      if (!vitalsOnly) {
      content += buildTooltipHealthRow(storedCurrent, storedMax, {
        className: 'tooltip-health-row--spaced',
        ...hpAnim,
      });
      if (shieldLine) {
        content += shieldLine;
      }
      content += extinguishTypeLine;
      }
    }

    content += `<div class="tower-tooltip-details">`;
    if (tower.id && gameState?.sixagonSystem?.isTowerReceivingHeal?.(tower.id)) {
      const stacks = gameState.sixagonSystem.getHealStackCount?.(tower.id) || 1;
      const mult = gameState.sixagonSystem.getTowerRegrowMultiplier?.(tower.id);
      content += `<div style="color: #7DFF9A; font-size: 13px; line-height: 1.4; margin-bottom: 6px;">${formatSixagonHealVineStatus(stacks, mult)}</div>`;
    }

    // Show upgrade levels with correct labels based on tower type
    const isBomber = tower.type === 'bomber';
    const isPulsing = tower.type === 'pulsing';
    const isSentinel = tower.type === 'sentinel';
    const isPerimeter = tower.type === 'perimeter';
    const isCharge = tower.type === 'charge';
    
    // Helper function to create level graphics (filled + silhouettes)
    const createLevelGraphics = (currentLevel, maxLevel, graphicPath, graphicColor) => {
      let graphics = '';
      const slotStyle = 'width: 16px; height: 16px; image-rendering: crisp-edges; transform: translateY(3px);';
      for (let i = 0; i < maxLevel; i++) {
        if (i < currentLevel) {
          graphics += `<img src="${graphicPath}" style="${slotStyle} filter: none;" />`;
        } else {
          graphics += `<img src="${graphicPath}" style="${slotStyle} filter: brightness(0) opacity(0.3);" />`;
        }
      }
      return graphics;
    };
    
    // Calculate actual extinguishing power per second and attribute values
    const powerUps = gameState?.player?.powerUps || {};
    const tempPowerUps = gameState?.player?.tempPowerUps || [];
    const waterPowerMultiplier = getPowerUpMultiplier('waterTowerPower', powerUps, tempPowerUps, gameState);
    /** Permanent shop power-ups only (no temp pickups or hero blessing on power-up strength). */
    const permanentWaterPowerMultiplier = getPowerUpMultiplier(
      'waterTowerPower',
      powerUps,
      [],
      gameState,
      { heroPermPowerUpBoost: false },
    );
    const superchargePower = getTowerSuperchargePowerMultiplier(gameState, tower.type);
    const superchargeRange = getTowerSuperchargeRangeBonus(gameState, tower.type);
    const intervalNow = getTempPowerUpTimeReference(
      gameState,
      typeof window !== 'undefined' ? window.gameLoop : null
    );
    
    const rangeSlots = getTowerStatSlotCount(gameState, tower.type, getTowerUpgradeTrackAttrId(tower.type, 'range'));
    const powerSlots = getTowerStatSlotCount(gameState, tower.type, getTowerUpgradeTrackAttrId(tower.type, 'power'));

    /** Level power × permanent Water Pressure (etc.); omits temp pickups, hero blessings, supercharge. */
    const powerWithPermanentShopBoosts = (levelPower) => (
      baselinePowerStats ? levelPower : levelPower * permanentWaterPowerMultiplier
    );

    const applyRunPowerScale = (basePower, towerType) => {
      if (baselinePowerStats) return basePower;
      switch (towerType) {
        case 'bomber':
          return basePower * waterPowerMultiplier * getHeroPowerBomberDamageMultiplier(gameState) * superchargePower;
        case 'sentinel':
        case 'pulsing':
          return basePower * waterPowerMultiplier * getHeroPowerPulsingTowerMultiplier(gameState) * superchargePower;
        case 'perimeter':
          return basePower * waterPowerMultiplier * getHeroPowerPerimeterTowerMultiplier(gameState) * superchargePower;
        case 'charge':
          return basePower
            * waterPowerMultiplier
            * getHeroPowerBomberDamageMultiplier(gameState)
            * getHeroPowerChargeTowerMultiplier(gameState)
            * superchargePower;
        default:
          return basePower;
      }
    };

    /** Current = all boosts; Base line = level stat with permanent shop power-ups only. */
    const powerAmountHtml = (current, base, unit, { icon = 'assets/images/misc/fire_blue.png', marginLeft = 2, suffix = '' } = {}) => {
      if (showBasePowerOnly) {
        return `<span style="margin-left: ${marginLeft}px; display: inline-flex; align-items: center; gap: 4px;"><img src="${icon}" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatWaterDamageRate(base)} ${unit}${suffix}</span>`;
      }
      const baseDiffersFromCurrent = formatWaterDamageRate(current) !== formatWaterDamageRate(base);
      const baseLine = baselinePowerStats || !baseDiffersFromCurrent
        ? ''
        : `<span style="color: #00D9FF; font-size: 10px; line-height: 1.15; padding-left: 20px;">(Base: ${formatWaterDamageRate(base)} ${unit})</span>`;
      return `<span style="margin-left: ${marginLeft}px; display: inline-flex; flex-direction: column; align-items: flex-start; gap: 1px;">
        <span style="display: inline-flex; align-items: center; gap: 4px;"><img src="${icon}" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatWaterDamageRate(current)} ${unit}${suffix}</span>
        ${baseLine}
      </span>`;
    };

    if (isBomber) {
      // Bomber towers: Speed and Impact Zone
      const speedGraphics = createLevelGraphics(tower.rangeLevel, rangeSlots, 'assets/images/misc/speed.png', '#FFC41D');
      const impactGraphics = createLevelGraphics(tower.powerLevel, powerSlots, 'assets/images/misc/impact.png', '#F7375C');
      const attackInterval = getEffectiveDurationTowerAttackIntervalWithHeroPower(
        getBomberAttackInterval(tower.rangeLevel),
        powerUps,
        tempPowerUps,
        tower.type,
        gameState,
        intervalNow
      );
      const basePower = getBomberPower(tower.powerLevel);
      const impactLevel = tower.powerLevel;
      const rangeHexBonus = baselinePowerStats
        ? 0
        : getTowerRangeHexBonusForGameState(
          gameState,
          typeof window !== 'undefined' ? window.gameLoop : null
        ) + superchargeRange;
      const impactHexes = getBomberImpactZone(0, 0, impactLevel, rangeHexBonus);
      const perHexPower = applyRunPowerScale(basePower, 'bomber');
      const totalHpPerBomb = impactHexes.reduce((sum, h) => sum + perHexPower * h.powerMultiplier, 0);
      const splashLabel = getBomberImpactSplashLabel(impactLevel);
      
      content += `<div style="color: #FFC41D; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">Speed: <span style="display: inline-flex; align-items: center; gap: 2px;">${speedGraphics}</span> <span style="margin-left: 2px; display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/fire_orange.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatEveryInterval(attackInterval)}</span></div>`;
      content += `<div style="color: #F7375C; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">Impact: <span style="display: inline-flex; align-items: center; gap: 2px;">${impactGraphics}</span> <span style="margin-left: 2px;">${splashLabel}</span></div>`;
      if (!vitalsOnly) {
      content += `<div style="color: #00D9FF; margin-bottom: 4px; display: flex; align-items: flex-start; gap: 6px;">${powerAmountHtml(perHexPower, powerWithPermanentShopBoosts(basePower), 'HP/hex', { marginLeft: 0, suffix: ` at target (${formatWaterDamageRate(totalHpPerBomb)} HP/bomb)` })}</div>`;
      }
    } else if (isSentinel) {
      const speedGraphics = createLevelGraphics(tower.rangeLevel, rangeSlots, 'assets/images/misc/speed.png', '#FFC41D');
      const powerGraphics = createLevelGraphics(tower.powerLevel, powerSlots, 'assets/images/misc/power.png', '#00D9FF');
      const attackInterval = getEffectiveDurationTowerAttackIntervalWithHeroPower(
        getSentinelAttackInterval(tower.rangeLevel),
        powerUps,
        tempPowerUps,
        tower.type,
        gameState,
        intervalNow
      );
      const totalVolleyPower = applyRunPowerScale(getSentinelPower(tower.powerLevel), 'sentinel');
      const impactHexes = getSentinelImpactZone(0, 0);
      const totalHexes = impactHexes.length;
      const modeId = normalizeSentinelMode(tower.sentinelMode || CONFIG.SENTINEL_MODE_DEFAULT);
      const isPlacedOnMap = Number.isFinite(tower.q) && Number.isFinite(tower.r);
      let liveTargetCount = null;
      if (isPlacedOnMap && modeId !== CONFIG.SENTINEL_MODE_RANDOM && gameState?.towerSystem?.getSentinelTargets) {
        liveTargetCount = gameState.towerSystem.getSentinelTargets(tower, modeId).length;
      }
      const targetsForMath = liveTargetCount == null ? 1 : liveTargetCount;
      const hpPerHex = targetsForMath > 0
        ? getSentinelPowerPerBomb(totalVolleyPower, targetsForMath)
        : 0;
      const hpPerBombCluster = targetsForMath > 0
        ? getSentinelBombSplashTotalHp(totalVolleyPower, targetsForMath)
        : 0;
      const baseHpPerHex = targetsForMath > 0
        ? getSentinelPowerPerBomb(
          powerWithPermanentShopBoosts(getSentinelPower(tower.powerLevel)),
          targetsForMath,
        )
        : 0;
      const modeLabel = getSentinelModeLabel(modeId);
      const modeIcons = getSentinelModeIcons(modeId);
      const modeIconStyle = getSentinelModeIconStyle(modeId);
      const modeIconHtml = modeIcons.length > 1
        ? `<span style="position:relative;display:block;width:48px;height:40px;">${modeIcons.map((src, i) => `<img src="${assetUrl(src)}" alt="" style="position:absolute;left:${i * 10}px;top:${i * 8}px;height:30px;max-width:34px;width:auto;object-fit:contain;image-rendering:pixelated;z-index:${i + 1};${i > 0 ? 'filter:drop-shadow(-2px -1px 1px rgba(0,0,0,0.55));' : ''}" />`).join('')}</span>`
        : `<img src="${assetUrl(modeIcons[0] || getSentinelModeIcon(modeId))}" alt="" style="${modeIconStyle}" />`;
      content += `<div style="color: #FFC41D; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">Speed: <span style="display: inline-flex; align-items: center; gap: 2px;">${speedGraphics}</span> <span style="margin-left: 2px; display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/fire_orange.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatEveryInterval(attackInterval)}</span></div>`;
      const sentinelPowerHp = showBasePowerOnly ? baseHpPerHex : hpPerHex;
      const sentinelBaseDiffers = !showBasePowerOnly && !baselinePowerStats
        && formatWaterDamageRate(hpPerHex) !== formatWaterDamageRate(baseHpPerHex);
      const sentinelPowerBaseLine = sentinelBaseDiffers
        ? `<span class="tower-tooltip-sentinel-power__base">(Base: ${formatWaterDamageRate(baseHpPerHex)} HP/hex)</span>`
        : '';
      const sentinelImpactLine = !vitalsOnly
        ? `<span class="tower-tooltip-sentinel-power__impact"><img src="assets/images/misc/impact.png" alt="" /> ${totalHexes} hexes/bomb</span>`
        : '';
      content += `<div class="tower-tooltip-sentinel-power">
        <span class="tower-tooltip-sentinel-power__label">Power:</span>
        <span class="tower-tooltip-sentinel-power__bolts">${powerGraphics}</span>
        <div class="tower-tooltip-sentinel-power__values">
          <span class="tower-tooltip-sentinel-power__main">
            <img src="assets/images/misc/fire_blue.png" alt="" class="tower-tooltip-sentinel-power__hp-icon" />
            ${formatWaterDamageRate(sentinelPowerHp)} HP/hex
          </span>
          ${sentinelPowerBaseLine}
        </div>
        ${sentinelImpactLine}
      </div>`;
      if (!vitalsOnly) {
      let targetsDetailHtml = '';
      if (isPlacedOnMap) {
        if (liveTargetCount === 0) {
          targetsDetailHtml = '<div style="color: #00D9FF; font-size: 12px;">0 targets (no volley)</div>';
        } else if (liveTargetCount != null) {
          targetsDetailHtml = `<div style="color: #00D9FF; font-size: 12px;">${liveTargetCount} target${liveTargetCount !== 1 ? 's' : ''} (${formatWaterDamageRate(hpPerBombCluster)} HP/bomb)</div>`;
        } else if (modeId === CONFIG.SENTINEL_MODE_RANDOM) {
          targetsDetailHtml = '<div style="color: #00D9FF; font-size: 12px;">Targets vary each volley</div>';
        }
      }
      content += `<div style="display: flex; align-items: center; gap: 10px; margin-top: 8px;">
        <div style="flex-shrink: 0; width: 52px; min-width: 52px; height: 44px; display: flex; align-items: center; justify-content: center; overflow: visible;">
          ${modeIconHtml}
        </div>
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
          <div style="font-weight: bold; color: #FFD700; font-size: 13px;">Current Mode: ${modeLabel}</div>
          ${targetsDetailHtml}
          ${isPlacedOnMap ? '<div style="color: #AAAAAA; font-size: 11px;">Click tower to configure</div>' : ''}
        </div>
      </div>`;
      }
    } else if (isPerimeter) {
      const speedGraphics = createLevelGraphics(tower.rangeLevel, rangeSlots, 'assets/images/misc/speed.png', '#FFC41D');
      const powerGraphics = createLevelGraphics(tower.powerLevel, powerSlots, 'assets/images/misc/power.png', '#00D9FF');
      const attackInterval = getEffectivePerimeterAttackInterval(
        tower.rangeLevel,
        powerUps,
        tempPowerUps,
        intervalNow,
        gameState
      );
      const perimeterBasePower = getPerimeterPower(tower.powerLevel);
      const perHexPower = applyRunPowerScale(perimeterBasePower, 'perimeter');
      const baseHpPerHex = powerWithPermanentShopBoosts(perimeterBasePower);
      const totalHexes = 1;
      const targetRing = clampPerimeterRing(tower.perimeterRing ?? CONFIG.PERIMETER_RING_DEFAULT);
      const ringHexCount = targetRing * 6;
      const isPlacedOnMap = Number.isFinite(tower.q) && Number.isFinite(tower.r);

      content += `<div style="color: #FFC41D; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">Speed: <span style="display: inline-flex; align-items: center; gap: 2px;">${speedGraphics}</span> <span style="margin-left: 2px; display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/fire_orange.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatEveryInterval(attackInterval)}</span></div>`;
      const perimeterPowerHp = showBasePowerOnly ? baseHpPerHex : perHexPower;
      const perimeterBaseDiffers = !showBasePowerOnly && !baselinePowerStats
        && formatWaterDamageRate(perHexPower) !== formatWaterDamageRate(baseHpPerHex);
      const perimeterPowerBaseLine = perimeterBaseDiffers
        ? `<span class="tower-tooltip-sentinel-power__base">(Base: ${formatWaterDamageRate(baseHpPerHex)} HP/hex)</span>`
        : '';
      const perimeterImpactLine = !vitalsOnly
        ? `<span class="tower-tooltip-sentinel-power__impact"><img src="assets/images/misc/impact.png" alt="" /> ${totalHexes} hex${totalHexes !== 1 ? 'es' : ''}</span>`
        : '';
      content += `<div class="tower-tooltip-sentinel-power">
        <span class="tower-tooltip-sentinel-power__label">Power:</span>
        <span class="tower-tooltip-sentinel-power__bolts">${powerGraphics}</span>
        <div class="tower-tooltip-sentinel-power__values">
          <span class="tower-tooltip-sentinel-power__main">
            <img src="assets/images/misc/fire_blue.png" alt="" class="tower-tooltip-sentinel-power__hp-icon" />
            ${formatWaterDamageRate(perimeterPowerHp)} HP/hex
          </span>
          ${perimeterPowerBaseLine}
        </div>
        ${perimeterImpactLine}
      </div>`;
      if (!vitalsOnly) {
      content += `<div style="display: flex; align-items: center; gap: 10px; margin-top: 8px;">
        <div style="flex-shrink: 0; width: 52px; min-width: 52px; height: 44px; display: flex; align-items: center; justify-content: center; overflow: visible;">
          <div style="width: 40px; height: 40px; border-radius: 50%; border: 2px solid rgba(55, 90, 200, 0.9); display: flex; align-items: center; justify-content: center; color: #6B9AE8; font-weight: bold; font-size: 18px;">${targetRing}</div>
        </div>
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
          <div style="font-weight: bold; color: #FFD700; font-size: 13px;">Target ring: ${targetRing} (${ringHexCount} hex${ringHexCount !== 1 ? 'es' : ''})</div>
          ${isPlacedOnMap ? '<div style="color: #AAAAAA; font-size: 11px;">Click tower to configure</div>' : ''}
        </div>
      </div>`;
      }
    } else if (isCharge) {
      const speedGraphics = createLevelGraphics(tower.rangeLevel, rangeSlots, 'assets/images/misc/speed.png', '#FFC41D');
      const powerGraphics = createLevelGraphics(tower.powerLevel, powerSlots, 'assets/images/misc/power.png', '#00D9FF');
      const attackInterval = getEffectiveDurationTowerAttackIntervalWithHeroPower(
        getChargeAttackInterval(tower.rangeLevel),
        powerUps,
        tempPowerUps,
        tower.type,
        gameState,
        intervalNow
      );
      const chargeMode = normalizeChargeMode(tower.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT);
      const impactHexes = getChargeImpactZone(0, 0, chargeMode);
      const chargeBasePerHex = getChargePerHexPower(tower.powerLevel, chargeMode);
      const perHexPower = applyRunPowerScale(chargeBasePerHex, 'charge');
      const totalHpPerBomb = applyRunPowerScale(
        getChargeTotalHpPerBomb(tower.powerLevel, chargeMode),
        'charge'
      );
      const totalHexes = impactHexes.length;
      const modeLabel = getChargeModeLabel(chargeMode);
      const modeIcon = getChargeModeIcon(chargeMode);
      const chargeModeBadge = {
        area: { background: 'rgba(0, 217, 255, 0.32)', border: '#5ce8ff' },
        balanced: { background: 'rgba(45, 200, 55, 0.38)', border: '#6cff62' },
        power: { background: 'rgba(247, 55, 92, 0.38)', border: '#ff6b85' },
      }[chargeMode] || { background: 'rgba(45, 200, 55, 0.38)', border: '#6cff62' };
      const targetDistance = clampChargeTargetDistance(
        tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT
      );
      const isPlacedOnMap = Number.isFinite(tower.q) && Number.isFinite(tower.r);

      content += `<div style="color: #FFC41D; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">Speed: <span style="display: inline-flex; align-items: center; gap: 2px;">${speedGraphics}</span> <span style="margin-left: 2px; display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/fire_orange.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatEveryInterval(attackInterval)}</span></div>`;
      const chargeBaseHpPerHex = powerWithPermanentShopBoosts(chargeBasePerHex);
      const chargePowerHp = showBasePowerOnly ? chargeBaseHpPerHex : perHexPower;
      const chargeBaseDiffers = !showBasePowerOnly && !baselinePowerStats
        && formatWaterDamageRate(perHexPower) !== formatWaterDamageRate(chargeBaseHpPerHex);
      const chargePowerBaseLine = chargeBaseDiffers
        ? `<span class="tower-tooltip-sentinel-power__base">(Base: ${formatWaterDamageRate(chargeBaseHpPerHex)} HP/hex)</span>`
        : '';
      const chargeImpactLine = !vitalsOnly
        ? `<span class="tower-tooltip-sentinel-power__impact"><img src="assets/images/misc/impact.png" alt="" /> ${totalHexes} hex${totalHexes !== 1 ? 'es' : ''}</span>`
        : '';
      content += `<div class="tower-tooltip-sentinel-power">
        <span class="tower-tooltip-sentinel-power__label">Power:</span>
        <span class="tower-tooltip-sentinel-power__bolts">${powerGraphics}</span>
        <div class="tower-tooltip-sentinel-power__values">
          <span class="tower-tooltip-sentinel-power__main">
            <img src="assets/images/misc/fire_blue.png" alt="" class="tower-tooltip-sentinel-power__hp-icon" />
            ${formatWaterDamageRate(chargePowerHp)} HP/hex
          </span>
          ${chargePowerBaseLine}
        </div>
        ${chargeImpactLine}
      </div>`;
      if (!vitalsOnly) {
      content += `<div style="display: flex; align-items: center; gap: 10px; margin-top: 8px;">
        <div style="flex-shrink: 0; width: 52px; min-width: 52px; height: 44px; display: flex; align-items: center; justify-content: center; overflow: visible;">
          <div style="width: 40px; height: 40px; border-radius: 50%; border: 2px solid rgba(85, 255, 95, 0.9); display: flex; align-items: center; justify-content: center; color: #9AFF8E; font-weight: bold; font-size: 18px;">${targetDistance}</div>
        </div>
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
          <div style="font-weight: bold; color: #FFD700; font-size: 13px;">Target hex: ${targetDistance} (up to ${CONFIG.CHARGE_TARGET_MAX})</div>
          ${isPlacedOnMap ? '<div style="color: #AAAAAA; font-size: 11px;">Click tower to configure</div>' : ''}
        </div>
      </div>`;
      content += `<div style="display: flex; align-items: center; gap: 10px; margin-top: 8px;">
        <div style="flex-shrink: 0; width: 52px; min-width: 52px; height: 44px; display: flex; align-items: center; justify-content: center; overflow: visible;">
          <div style="width: 44px; height: 40px; border-radius: 6px; border: 2px solid ${chargeModeBadge.border}; background: ${chargeModeBadge.background}; display: flex; align-items: center; justify-content: center;">
            <img src="${assetUrl(modeIcon)}" alt="" style="height: 28px; width: auto; max-width: 36px; object-fit: contain; image-rendering: pixelated;" />
          </div>
        </div>
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
          <div style="font-weight: bold; color: #FFD700; font-size: 13px;">Impact mode: ${modeLabel}</div>
          <div style="color: #00D9FF; font-size: 12px;">${formatWaterDamageRate(totalHpPerBomb)} HP/bomb</div>
        </div>
      </div>`;
      }
    } else if (isPulsing) {
      // Pulsing towers: Speed and Power
      const speedGraphics = createLevelGraphics(tower.rangeLevel, rangeSlots, 'assets/images/misc/speed.png', '#FFC41D');
      const powerGraphics = createLevelGraphics(tower.powerLevel, powerSlots, 'assets/images/misc/power.png', '#00D9FF');
      const attackInterval = getEffectiveDurationTowerAttackIntervalWithHeroPower(
        getPulsingAttackInterval(tower.rangeLevel),
        powerUps,
        tempPowerUps,
        tower.type,
        gameState,
        intervalNow
      );
      const pulsingBasePower = getPulsingPower(tower.powerLevel);
      const perHexPower = applyRunPowerScale(pulsingBasePower, 'pulsing');
      const pulseRadius = baselinePowerStats
        ? 1
        : 1 + getTowerRangeHexBonusForGameState(
          gameState,
          typeof window !== 'undefined' ? window.gameLoop : null
        ) + superchargeRange;
      const pulseHexCount = 1 + 3 * pulseRadius * (pulseRadius + 1);
      content += `<div style="color: #FFC41D; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">Speed: <span style="display: inline-flex; align-items: center; gap: 2px;">${speedGraphics}</span> <span style="margin-left: 2px; display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/fire_orange.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatEveryInterval(attackInterval)}</span></div>`;
      content += `<div style="color: #00D9FF; margin-bottom: 4px; display: flex; align-items: flex-start; gap: 6px;">Power: <span style="display: inline-flex; align-items: center; gap: 2px;">${powerGraphics}</span> ${powerAmountHtml(perHexPower, powerWithPermanentShopBoosts(pulsingBasePower), 'HP/hex')}</div>`;
      if (!vitalsOnly) {
      const hpPerBomb = perHexPower * attackInterval;
      content += `<div style="color: #F7375C; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;"><img src="assets/images/misc/impact.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${pulseHexCount} hex${pulseHexCount !== 1 ? 'es' : ''} (${formatWaterDamageRate(hpPerBomb)} HP/bomb)</div>`;
      }
    } else {
      // Other towers: Range and Power (jet, spread, rain)
      const rangeGraphics = createLevelGraphics(tower.rangeLevel, rangeSlots, 'assets/images/misc/range.png?v=2', '#00FF00');
      const powerGraphics = createLevelGraphics(tower.powerLevel, powerSlots, 'assets/images/misc/power.png', '#00D9FF');
      let configPower = 0;
      let rangeValue = 0;
      const rangeHexBonus = getTowerRangeHexBonusForGameState(
        gameState,
        typeof window !== 'undefined' ? window.gameLoop : null
      ) + superchargeRange;
      if (tower.type === 'rain') {
        configPower = getRainPower(tower.powerLevel);
        rangeValue = getRainRange(tower.rangeLevel) + (baselinePowerStats ? 0 : rangeHexBonus);
      } else if (tower.type === 'spread') {
        configPower = getSpreadTowerPower(tower.powerLevel);
        rangeValue = getSpreadTowerRange(tower.rangeLevel) + (baselinePowerStats ? 0 : rangeHexBonus);
      } else {
        configPower = getTowerPower(tower.powerLevel);
        rangeValue = getTowerRange(tower.rangeLevel) + (baselinePowerStats ? 0 : rangeHexBonus);
      }
      let scaledPower = configPower;
      if (!baselinePowerStats) {
        if (tower.type === 'rain') {
          scaledPower *= getHeroPowerRainTowerMultiplier(gameState);
        } else if (tower.type === 'jet') {
          scaledPower *= getHeroPowerJetMultiplier(gameState);
        } else if (tower.type === 'spread') {
          scaledPower *= getHeroPowerSpreadMultiplier(gameState);
        }
        scaledPower *= waterPowerMultiplier * superchargePower;
      }
      const extinguishingPowerPerSecond = scaledPower;
      const rangeForLabel = Math.round(rangeValue * 100) / 100;
      const rangeUnitLabel = tower.type === 'rain'
        ? (rangeForLabel === 1 ? 'hex ring' : 'hex rings')
        : (rangeForLabel === 1 ? 'hex' : 'hexes');
      content += `<div style="color: #00FF00; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">Range: <span style="display: inline-flex; align-items: center; gap: 2px;">${rangeGraphics}</span> <span style="margin-left: 2px; display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/fire_green.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatDisplayHundredths(rangeValue)} ${rangeUnitLabel}</span></div>`;
      content += `<div style="color: #00D9FF; margin-bottom: 4px; display: flex; align-items: flex-start; gap: 6px;">Power: <span style="display: inline-flex; align-items: center; gap: 2px;">${powerGraphics}</span> ${powerAmountHtml(extinguishingPowerPerSecond, powerWithPermanentShopBoosts(configPower), 'HP/s')}</div>`;
    }
    
    if (!vitalsOnly) {
    const chargedAttrs = getTowerSuperchargedAttrs(gameState, tower.type);
    if (chargedAttrs.length) {
      const labels = chargedAttrs.map((id) => getSuperchargeAttributeDef(id)?.label || id);
      const lines = chargedAttrs.map((id) => getSuperchargeAttributeDef(id)?.summary).filter(Boolean);
      content += `<div style="display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(255,210,74,0.25);">
        <img src="${assetUrl(`assets/images/items/${CONFIG.TOWER_SUPERCHARGE?.sprite || 'supercharger.png'}`)}" alt="" style="width: 28px; height: auto; image-rendering: pixelated; flex-shrink: 0; margin-top: 1px;" />
        <div style="min-width: 0;">
          <div style="font-weight: bold; color: #FFD24A; font-size: 13px; margin-bottom: 2px;">Supercharged (${labels.join(' + ')})</div>
          ${lines.map((line) => `<div style="color: #FFFFFF; font-size: 12px; line-height: 1.35;">${line}</div>`).join('')}
        </div>
      </div>`;
    }
    
    // Add placement-phase instruction (matches inventory style: non-italic, white, smaller)
    /*
    const placementHint = CONFIG.TOWER_SELECT_MODE === 'click'
      ? 'During placement phase, drag or click to move. Right-click to select, right-click again to store in inventory.'
      : 'During placement phase, drag or click to move, or right-click to store in inventory.';
    const waveSelectHint = CONFIG.TOWER_SELECT_MODE === 'click'
      ? 'During waves, click to select tower.'
      : 'During waves, right-click to select tower.';
    content += `<div style="color: #AAAAAA; margin-top: 12px; font-size: 11px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">${placementHint} ${waveSelectHint}</div>`;
    */
    }

    content += getHeroBlessingEnhancementTooltipHtmlForTower(gameState || this.gameState, tower);

    content += `</div>`;

    return content;
  }

  /**
   * Generate HTML content for a town tooltip
   * @param {Object} hex - Town hex object
   * @param {number} townLevel - Current town level
   * @returns {string} HTML content
   */
  getTownTooltipContent(hex, townLevel) {
    const currentHealth = Math.max(0, hex.townHealth || 0);
    const maxHealth = Math.round(hex.maxTownHealth || 0);
    const renderer = this.gameState?.renderer || null;
    
    let content = `<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">`;
    content += `<img src="assets/images/items/town.png" style="width: 48px; height: auto; image-rendering: crisp-edges;" />`;
    content += `<div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">`;
    content += `<div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">Ancient Grove</div>`;
    content += `<div style="color: #FFFFFF;">Level: ${townLevel}</div>`;
    content += buildTooltipHealthRow(currentHealth, maxHealth, {
      renderer,
      animationKey: renderer ? 'hp-grove' : null,
      hintVelocity: this._hintHealthRatioVelocity(0, 0, maxHealth),
    });
    content += `</div></div>`;
    content += `<div style="color: #FFFFFF; margin-top: 8px; font-size: 15px;">Protect all 7 hexes of the Grove from fire!</div>`;
    //content += `<div style="color: #AAAAAA; margin-top: 6px; font-size: 12px;">The grove includes the surrounding ring of trees. Make sure to protect all 7 hex tiles!</div>`;
    
    return content;
  }

  /**
   * Generate HTML content for a water tank tooltip
   * @param {Object} tank - Water tank object
   * @returns {string} HTML content
   */
  getWaterTankTooltipContent(tank) {
    const typeConfig = getWaterTankTypeConfig(tank.typeId);
    const currentHealth = Math.max(0, tank.health || 0);
    const maxHealth = Math.round(tank.maxHealth || typeConfig.health);
    const blastHexCount = 1 + 3 * typeConfig.explosionRings * (typeConfig.explosionRings + 1);
    const power = formatWaterDamageRate(typeConfig.explosionDamage);
    const renderer = this.gameState?.renderer || null;
    const healthRow = buildTooltipHealthRow(currentHealth, maxHealth, {
      renderer,
      animationKey: tank.id && renderer ? `hp-tank-${tank.id}` : null,
      hintVelocity: this._hintHealthRatioVelocity(tank.q, tank.r, maxHealth),
    });
    const waterRow = buildTooltipWaterHitRateRow(this.gameState, tank.q, tank.r);
    const damageRow =
      `<div style="color: #00D9FF; margin-top: 4px; font-size: 13px; display: flex; align-items: center; gap: 6px; line-height: 1.2;">` +
      `<img src="assets/images/misc/fire_blue.png" style="width: 16px; height: 16px; image-rendering: crisp-edges; flex-shrink: 0;" alt="" />` +
      `<span>Damage: ${power} HP</span>` +
      `</div>`;
    
    return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="${assetUrl(`assets/images/items/${typeConfig.sprite}`)}" style="width: 48px; height: auto; image-rendering: crisp-edges;" />
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
          <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">${typeConfig.name}</div>
          <div class="tooltip-extinguish-type">${formatExtinguishTypeTooltipLine(EXTINGUISH_TYPE_WATER)}</div>
          ${healthRow}
          ${damageRow}
          ${waterRow}
        </div>
      </div>
      <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4;">Hit with water to trigger a ${typeConfig.explosionRings}-ring blast (~${blastHexCount} hexes) that extinguishes nearby fires with ${power} HP (does nothing if destroyed by fire).</div>
    `;
  }

  /**
   * Generate HTML content for a suppression bomb tooltip
   * @param {Object} bomb - Suppression bomb object
   * @returns {string} HTML content
   */
  getSuppressionBombTooltipContent(bomb) {
    const level = clampSuppressionBombLevel(bomb.level);
    const totalUses = Number.isFinite(bomb.totalUses) ? bomb.totalUses : getSuppressionBombTotalUses(level);
    const usesRemaining = Number.isFinite(bomb.usesRemaining) ? bomb.usesRemaining : totalUses;
    const radius = getSuppressionBombRadius(level);
    const hexCount = getSuppressionBombHexCount(level);
    const power = formatWaterDamageRate(getEffectiveSuppressionBombPower(this.gameState, level));
    
    let content = `<div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">Suppression Bomb Level ${level}</div>`;
    content += `<div class="tooltip-suppression-meta-row" style="margin-bottom: 4px;">` +
      `<span style="color: #F7375C; display: inline-flex; align-items: center; gap: 4px;">Uses: <img src="assets/images/misc/health.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${usesRemaining}/${totalUses}</span>` +
      `<span style="color: #00D9FF; display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/fire_blue.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${power} HP</span>` +
      `<span class="tooltip-extinguish-type">${formatExtinguishTypeTooltipLine(EXTINGUISH_TYPE_SUPPRESSION)}</span>` +
      `</div>`;
    content += `<div style="color: #FFFFFF; margin-top: 8px; font-size: 15px; line-height: 1.5;">Triggered when adjacent to a burning hex. Explodes and extinguishes fire in a ${radius}-ring area (${hexCount} hexes) with ${power} HP.</div>`;
    content += getHeroBlessingEnhancementTooltipHtmlForItem(this.gameState, 'suppression-bomb');
    
    return content;
  }

  /**
   * Generate HTML content for a tower tooltip in inventory/shop (matches map tooltip; optional cost for shop).
   * @param {Object} towerData - { type, rangeLevel?, powerLevel?, shield? }
   * @param {Object} gameState - Game state (for power-up calculations)
   * @param {{ cost?: number, vitalsOnly?: boolean, baselinePowerStats?: boolean }} options - cost = shop (shows baseline power unless baselinePowerStats overridden); vitalsOnly omits usage/placement/mode helper text
   * @returns {string} HTML content
   */
  getTowerTooltipContentForInventory(towerData, gameState = null, options = {}) {
    const powerUps = gameState?.player?.powerUps || {};
    const tempPowerUps = gameState?.player?.tempPowerUps || [];
    const maxHealth = getTowerMaxHealth(powerUps, tempPowerUps, towerData.type);
    const virtualTower = {
      type: towerData.type,
      rangeLevel: towerData.rangeLevel ?? 1,
      powerLevel: towerData.powerLevel ?? 1,
      health: maxHealth,
      maxHealth,
      shield: towerData.shield ?? null,
      broken: !!towerData.broken,
      sentinelMode: normalizeSentinelMode(towerData.sentinelMode ?? CONFIG.SENTINEL_MODE_DEFAULT),
      perimeterRing: clampPerimeterRing(towerData.perimeterRing ?? CONFIG.PERIMETER_RING_DEFAULT),
      chargeTargetDistance: clampChargeTargetDistance(
        towerData.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT
      ),
      chargeMode: normalizeChargeMode(towerData.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT),
    };
    const shopPreview = options.cost != null;
    let html = this.getTowerTooltipContent(virtualTower, gameState, {
      ...options,
      baselinePowerStats: options.baselinePowerStats ?? shopPreview,
    });
    if (options.cost != null) {
      const costStep = getTowerShopCostIncrease(towerData.type);
      const lockedPrice = gameState?.player?.towerPriceLockedByType?.[towerData.type];
      const priceLocked = Number.isFinite(lockedPrice) && lockedPrice > 0;
      if (costStep > 0 && !priceLocked) {
        html += shopOriginalCostNote(
          getTowerBaseShopCost(towerData.type),
          `Cost increases by $${costStep} each purchase`
        );
      } else if (priceLocked) {
        html += shopPriceLockedNote(getTowerBaseShopCost(towerData.type));
      }
    }
    return html;
  }

  /**
   * Generate HTML content for a suppression bomb tooltip in inventory/shop (matches map tooltip; optional cost for shop).
   * @param {Object} bombData - { level }
   * @param {{ cost?: number, placementDragHint?: boolean, gameState?: object }} options
   * placementDragHint — placement-phase drag hint (player inventory only, not shop/map).
   * @returns {string} HTML content
   */
  getSuppressionBombTooltipContentForInventory(bombData, options = {}) {
    let html = this.getSuppressionBombTooltipContent({
      level: bombData.level,
      usesRemaining: bombData.usesRemaining,
      totalUses: bombData.totalUses,
    });
    html = appendPlacementDragHintIfRequested(html, options);
    const gs = options.gameState ?? this.gameState;
    const lvl = Math.max(1, Math.round(Number(bombData?.level) || 1));
    const costStep = Math.max(0, Math.floor(Number(CONFIG.SUPPRESSION_BOMB_COST_INCREASE_PER_PURCHASE) || 0));
    const priceLocked = Number.isFinite(gs?.player?.suppressionBombPriceLockedByLevel?.[lvl])
      && gs.player.suppressionBombPriceLockedByLevel[lvl] > 0;
    if (options.cost != null && costStep > 0 && !priceLocked) {
      html += shopOriginalCostNote(
        getSuppressionBombCost(lvl),
        `Cost increases by $${costStep} each purchase`
      );
    } else if (options.cost != null && priceLocked) {
      html += shopPriceLockedNote(getSuppressionBombCost(lvl));
    }
    return html;
  }

  /**
   * @param {object|null|undefined} [hexelixir]
   * @returns {string}
   */
  getHexelixirTooltipContent(hexelixir) {
    void hexelixir;
    let html = `<div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">Hexelixir</div>`;
    html += getHexelixirTooltipDescriptionHtml();
    return html;
  }

  /**
   * @param {object|null} [gameState]
   * @param {{ cost?: number, placementDragHint?: boolean }} [options]
   * @returns {string}
   */
  getHexelixirTooltipContentForInventory(gameState = null, options = {}) {
    void gameState;
    let html = `<div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">Hexelixir</div>`;
    html += getHexelixirTooltipDescriptionHtml();
    const costStep = Math.max(0, Math.floor(Number(CONFIG.HEXELIXIR_COST_INCREASE_PER_PURCHASE) || 0));
    if (options.cost != null && costStep > 0) {
      html += shopOriginalCostNote(
        Math.max(0, Math.floor(Number(CONFIG.HEXELIXIR_COST) || 0)),
        `Cost increases by $${costStep.toLocaleString()} each purchase`
      );
    }
    html = appendPlacementDragHintIfRequested(html, options);
    return html;
  }

  /**
   * @param {object|null} [gameState]
   * @param {{ cost?: number }} [options]
   * @returns {string}
   */
  getTimepieceTooltipContentForInventory(gameState = null, options = {}) {
    void gameState;
    let html = `<div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">Timepiece</div>`;
    html += `<div style="color: #FFFFFF; margin-top: 8px; font-size: 15px; line-height: 1.5;">Use during a wave to restart that wave from the beginning with no star penalty. Tower damage, dungeon flood progress, and items collected during the wave are kept. The grove is fully healed.</div>`;
    const costStep = Math.max(0, Math.floor(Number(CONFIG.TIMEPIECE_COST_INCREASE_PER_PURCHASE) || 0));
    if (options.cost != null && costStep > 0) {
      html += shopOriginalCostNote(
        Math.max(0, Math.floor(Number(CONFIG.TIMEPIECE_COST) || 0)),
        `Cost increases by $${costStep.toLocaleString()} each purchase`
      );
    }
    return html;
  }

  /**
   * @param {object|null|undefined} [emp]
   * @returns {string}
   */
  getEmpTooltipContent(emp) {
    void emp;
    let html = `<div style="font-weight: bold; color: #FFFFFF; margin-bottom: 4px; font-size: 14px;">E.M.P.</div>`;
    html += `<div class="tooltip-extinguish-type" style="margin-bottom: 8px;">${formatExtinguishTypeTooltipLine(EXTINGUISH_TYPE_SUPPRESSION)}</div>`;
    html += getEmpTooltipDescriptionHtml();
    return html;
  }

  /**
   * @param {object|null} [gameState]
   * @param {{ cost?: number, placementDragHint?: boolean }} [options]
   * @returns {string}
   */
  getEmpTooltipContentForInventory(gameState = null, options = {}) {
    void gameState;
    let html = `<div style="font-weight: bold; color: #FFFFFF; margin-bottom: 4px; font-size: 14px;">E.M.P.</div>`;
    html += `<div class="tooltip-extinguish-type" style="margin-bottom: 8px;">${formatExtinguishTypeTooltipLine(EXTINGUISH_TYPE_SUPPRESSION)}</div>`;
    html += getEmpTooltipDescriptionHtml();
    const costStep = Math.max(0, Math.floor(Number(CONFIG.EMP_COST_INCREASE_PER_PURCHASE) || 0));
    if (options.cost != null && costStep > 0) {
      html += shopOriginalCostNote(
        Math.max(0, Math.floor(Number(CONFIG.EMP_COST) || 0)),
        `Cost increases by $${costStep.toLocaleString()} each purchase`
      );
    }
    html = appendPlacementDragHintIfRequested(html, options);
    return html;
  }

  /**
   * Tooltip for shop price passes (collection, trader rewards, specialty rewards).
   * @param {string} passId
   * @param {object|null} [gameState]
   * @returns {string}
   */
  getShopPricePassTooltipContent(passId, gameState = null) {
    const def = getShopPricePassDef(passId);
    if (!def) {
      return `<div style="color: #FFFFFF;">Unknown pass</div>`;
    }
    const lockedPrice =
      passId === 'upgrade_pass'
        ? gameState?.player?.upgradePlanPriceLocked
        : passId === 'juice_pass'
          ? gameState?.player?.townUpgradePriceLocked
          : passId === 'repairs_pass'
            ? gameState?.player?.towerRepairPriceLocked
            : null;
    const lockedLine = passId === 'item_pass' && hasShopPricePass(gameState, 'item_pass')
      ? `<div style="color: #00FF88; margin-top: 8px; font-size: 13px;">Shield &amp; bomb shop prices locked for this run</div>`
      : passId === 'powerup_pass' && hasShopPricePass(gameState, 'powerup_pass')
        ? `<div style="color: #00FF88; margin-top: 8px; font-size: 13px;">Permanent power-up shop prices locked for this run</div>`
      : passId === 'tower_pass' && hasShopPricePass(gameState, 'tower_pass')
        ? `<div style="color: #00FF88; margin-top: 8px; font-size: 13px;">Tower shop prices locked for this run</div>`
      : Number.isFinite(lockedPrice) && lockedPrice > 0
        ? `<div style="color: #00FF88; margin-top: 8px; font-size: 13px;">Shop price locked at $${lockedPrice} for this run</div>`
        : '';
    return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="assets/images/items/${def.sprite}" style="width: 32px; height: auto; image-rendering: pixelated;" alt="" />
        <div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${def.name}</div>
      </div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">${def.description}</div>
      ${lockedLine}
      <div style="color: #AAAAAA; margin-top: 12px; font-size: 11px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">${getShopPricePassAcquireHint(passId)}</div>
    `;
  }

  /**
   * Tooltip HTML for an item on the level-up rewards / discoveries screen.
   * Matches shop and inventory tab tooltips (same strings and structure as createShopItemWithTooltip).
   * @param {{ towerType: string, unlockLevel?: number, level?: number }} unlock
   * @param {Object|null} gameState
   * @param {{ omitShopCost?: boolean }} [options] - If omitShopCost, do not show shop prices (e.g. artifact trader rewards, level-up unlock tooltips)
   * @returns {string}
   */
  getLevelUpRewardTooltipContent(unlock, gameState = null, options = {}) {
    const omitCost = options.omitShopCost === true;
    const towerType = unlock.towerType;
    const level = unlock.level;

    const towerIds = ['jet', 'spread', 'rain', 'pulsing', 'bomber', 'sentinel', 'perimeter', 'charge'];
    if (towerIds.includes(towerType)) {
      const cost = getTowerShopCost(
        towerType,
        getTowerPurchasesForType(gameState, towerType),
        gameState
      );
      return this.getTowerTooltipContentForInventory(
        { type: towerType, rangeLevel: 1, powerLevel: 1 },
        gameState,
        omitCost ? {} : { cost }
      );
    }

    if (towerType === 'suppression_bomb') {
      const lvl = level ?? 1;
      const cost = getSuppressionBombShopCost(
        lvl,
        getSuppressionBombPurchasesForLevel(gameState, lvl),
        gameState
      );
      return this.getSuppressionBombTooltipContentForInventory(
        { level: lvl },
        omitCost ? {} : { cost, gameState }
      );
    }

    if (towerType === 'suppression_bundle') {
      const name = 'Suppression Bundle';
      const description =
        'Buy in bulk and save! 10 random Suppression Bombs.';
      const costStep = Math.max(0, Math.floor(Number(CONFIG.SUPPRESSION_BOMB_COST_INCREASE_PER_PURCHASE) || 0));
      const priceLocked = Number.isFinite(gameState?.player?.suppressionBundlePriceLocked)
        && gameState.player.suppressionBundlePriceLocked > 0;
      const title = name;
      const costIncreaseNote = !omitCost && costStep > 0 && !priceLocked
        ? shopOriginalCostNote(CONFIG.SUPPRESSION_BUNDLE_COST, `Cost increases by $${costStep} each bomb purchased`)
        : '';
      const lockedNote = !omitCost && priceLocked
        ? shopPriceLockedNote(CONFIG.SUPPRESSION_BUNDLE_COST)
        : '';
      return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="${assetUrl(getSuppressionBundleItemSpritePath())}" style="width: 32px; height: auto; image-rendering: pixelated;" alt="" />
        <div style="flex: 1;">
          <div style="font-weight: bold; margin-bottom: 2px; color: #FFFFFF; font-size: 14px;">${title}</div>
        </div>
      </div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">${description}</div>
      ${costIncreaseNote}
      ${lockedNote}
    `;
    }

    if (towerType === 'shield') {
      const lvl = 1;
      const costStep = Math.max(0, Math.floor(Number(CONFIG.SHIELD_COST_INCREASE_PER_PURCHASE) || 0));
      const priceLocked = Number.isFinite(gameState?.player?.shieldPriceLockedByLevel?.[lvl])
        && gameState.player.shieldPriceLockedByLevel[lvl] > 0;
      const hp = formatDisplayHundredths(getEffectiveShieldHealth(lvl, this.gameState));
      const shieldSprite = getShieldItemSpriteFilename();
      const name = 'Shield';
      const description = `Apply to any tower for +${hp} HP of fire protection`;
      const title = name;
      const costIncreaseNote = !omitCost && costStep > 0 && !priceLocked
        ? shopOriginalCostNote(getShieldCost(lvl), `Cost increases by $${costStep} each purchase`)
        : '';
      const lockedNote = !omitCost && priceLocked
        ? shopPriceLockedNote(getShieldCost(lvl))
        : '';
      return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${title}</div>
      <div style="color: ${CONFIG.COLOR_SHIELD}; font-size: 15px; line-height: 1.5;">${description}</div>
      ${costIncreaseNote}
      ${lockedNote}
      ${getHeroBlessingEnhancementTooltipHtmlForItem(gameState || this.gameState, 'shield')}
    `;
    }

    if (towerType === 'town_health') {
      const costStep = Math.max(0, Math.floor(Number(CONFIG.TOWN_UPGRADE_COST_INCREASE_PER_PURCHASE) || 0));
      const priceLocked = Number.isFinite(gameState?.player?.townUpgradePriceLocked) && gameState.player.townUpgradePriceLocked > 0;
      const title = 'Tree Juice';
      const costIncreaseNote = !omitCost && costStep > 0 && !priceLocked
        ? shopOriginalCostNote(CONFIG.TOWN_UPGRADE_COST, `Cost increases by $${costStep} each purchase`)
        : '';
      const lockedNote = !omitCost && priceLocked
        ? shopPriceLockedNote(CONFIG.TOWN_UPGRADE_COST)
        : '';
      return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${title}</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">${
        omitCost
          ? `Permanently adds +${CONFIG.TOWN_HEALTH_PER_UPGRADE} max HP to the Ancient Grove and restores grove health to 100% when used`
          : `Adds Tree Juice to your inventory. Use it at any time to permanently add +${CONFIG.TOWN_HEALTH_PER_UPGRADE} max HP to the Ancient Grove and restore grove health to 100%`
      }</div>
      ${costIncreaseNote}
      ${lockedNote}
    `;
    }

    if (towerType === 'upgrade_token' || towerType === 'upgrade_plan') {
      const costStep = Math.max(0, Math.floor(Number(CONFIG.UPGRADE_PLAN_COST_INCREASE_PER_PURCHASE) || 0));
      const priceLocked = Number.isFinite(gameState?.player?.upgradePlanPriceLocked) && gameState.player.upgradePlanPriceLocked > 0;
      const title = 'Upgrade Plans';
      const costIncreaseNote = !omitCost && costStep > 0 && !priceLocked
        ? shopOriginalCostNote(CONFIG.UPGRADE_PLAN_COST, `Cost increases by $${costStep} each purchase`)
        : '';
      const lockedNote = !omitCost && priceLocked
        ? shopPriceLockedNote(CONFIG.UPGRADE_PLAN_COST)
        : '';
      return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${title}</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">Upgrade one tower at any time</div>
      ${costIncreaseNote}
      ${lockedNote}
    `;
    }

    if (towerType === 'specialty_plan') {
      return `
      <div style="font-weight: bold; color: #FDA801; margin-bottom: 8px; font-size: 14px;">Specialty Plans</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">Unlock one level in your specialty research tree</div>
    `;
    }

    if (towerType === 'supercharger') {
      const cost = getSuperchargerTokenCost();
      const owned = getSuperchargerCount(gameState);
      const ready = owned >= cost;
      return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="${assetUrl(`assets/images/items/${CONFIG.TOWER_SUPERCHARGE?.sprite || 'supercharger.png'}`)}" style="width: 32px; height: auto; image-rendering: pixelated;" alt="" />
        <div style="font-weight: bold; color: #FFD24A; font-size: 14px;">Superchargers</div>
      </div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">Collect ${cost} to supercharge one attribute of a tower type. Every tower of that type becomes stronger for the rest of the run.</div>
      <div style="color: ${ready ? '#00FF88' : '#FFFFFF'}; font-size: 13px; margin-top: 8px;">${ready ? `Click to supercharge a tower type (${owned} collected)` : `${owned}/${cost} collected`}</div>
    `;
    }

    if (towerType === 'movement_token') {
      const costStep = Math.max(0, Math.floor(Number(CONFIG.MOVEMENT_TOKEN_COST_INCREASE_PER_PURCHASE) || 0));
      const title = 'Movement Token';
      const hasSellback = (gameState?.player?.tokenVouchers || 0) > 0;
      const costIncreaseNote = !omitCost && costStep > 0
        ? shopOriginalCostNote(CONFIG.MOVEMENT_TOKEN_COST, `Cost increases by $${costStep} each purchase`)
        : '';
      const sellbackFootnote = hasSellback
        ? `<div style="color: #AAAAAA; margin-top: 12px; font-size: 11px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">Click the sellback button <img src="assets/images/misc/sellback.png" style="width: 18px; height: auto; vertical-align: middle; image-rendering: pixelated;" alt="" /> to sell tokens back to the shop</div>`
        : '';
      return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${title}</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">Reposition towers during a wave (1 token per tower moved or stored)</div>
      ${costIncreaseNote}
      ${sellbackFootnote}
    `;
    }

    if (towerType === 'tower_repair') {
      const costStep = Math.max(0, Math.floor(Number(CONFIG.TOWER_REPAIR_COST_INCREASE_PER_PURCHASE) || 0));
      const priceLocked = Number.isFinite(gameState?.player?.towerRepairPriceLocked) && gameState.player.towerRepairPriceLocked > 0;
      const title = 'Repair Supplies';
      const costIncreaseNote = !omitCost && costStep > 0 && !priceLocked
        ? shopOriginalCostNote(CONFIG.TOWER_REPAIR_COST, `Cost increases by $${costStep} each purchase`)
        : '';
      const lockedNote = !omitCost && priceLocked
        ? shopPriceLockedNote(CONFIG.TOWER_REPAIR_COST)
        : '';
      return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${title}</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">Repair one broken tower from your inventory.</div>
      ${costIncreaseNote}
      ${lockedNote}
    `;
    }

    if (towerType === 'parts_voucher') {
      const costStep = Math.max(0, Math.floor(Number(CONFIG.MOVEMENT_TOKEN_COST_INCREASE_PER_PURCHASE) || 0));
      const title = 'Parts Voucher';
      const costIncreaseNote = !omitCost && costStep > 0
        ? shopOriginalCostNote(CONFIG.PARTS_VOUCHER_COST, `Cost increases by $${costStep} each purchase`)
        : '';
      return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${title}</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">Recycle one broken tower for its parts value.</div>
      ${costIncreaseNote}
      <div style="color: #AAAAAA; margin-top: 12px; font-size: 11px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">Towers can only be recycled between waves</div>
    `;
    }

    if (towerType === 'token_voucher') {
      const title = 'Token Voucher';
      return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${title}</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">Sell movement tokens back to the shop for currency.</div>
      <div style="color: #AAAAAA; margin-top: 12px; font-size: 11px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">Click the sellback button <img src="assets/images/misc/sellback.png" style="width: 18px; height: auto; vertical-align: middle; image-rendering: pixelated;" alt="" /> on movement tokens in your inventory to choose a sell bundle</div>
    `;
    }

    if (towerType === 'tower_sellback') {
      const costStep = Math.max(0, Math.floor(Number(CONFIG.TOWER_REPAIR_COST_INCREASE_PER_PURCHASE) || 0));
      const title = 'Tower Sellback';
      const costIncreaseNote = !omitCost && costStep > 0
        ? shopOriginalCostNote(CONFIG.TOWER_SELLBACK_COST, `Cost increases by $${costStep} each purchase`)
        : '';
      return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${title}</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">Sell a tower back to the shop and recieve all upgrade plans spent on it.</div>
      ${costIncreaseNote}
    `;
    }

    if (['water_pressure', 'xp_boost', 'tower_health', 'water_tanks', 'fire_resistance', 'tower_speed', 'temp_power_up_spawn_boost', 'increased_rares'].includes(towerType)) {
      const powerUp = CONFIG.POWER_UPS[towerType];
      if (!powerUp) {
        return `<div style="color: #FFFFFF;">Unknown power-up</div>`;
      }
      const description = getPermanentPowerUpDescription(powerUp) || 'Permanent power-up';
      const graphicFilename = getPowerUpGraphicFilename(towerType);
      const name = powerUp.name;
      const nameLine = name;
      const baseCost = Math.max(0, Math.floor(Number(powerUp.cost) || 0));
      const lockedPrice = Number(gameState?.player?.powerUpPriceLockedById?.[towerType]);
      const priceLocked = Number.isFinite(lockedPrice) && lockedPrice > 0;
      const increase = getPermanentPowerUpShopCostIncrease(towerType, gameState);
      const originalCostNote = omitCost
        ? ''
        : priceLocked
          ? shopPriceLockedNote(baseCost)
          : (increase > 0
            ? shopOriginalCostNote(baseCost, `Cost increases by $${increase} each purchase`)
            : '');
      if (graphicFilename) {
        return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/power_ups/${graphicFilename}" style="width: 32px; height: auto; image-rendering: crisp-edges;" />
          <div style="flex: 1;">
            <div style="font-weight: bold; margin-bottom: 2px; color: #FFFFFF; font-size: 14px;">${nameLine}</div>
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4;">${description}</div>
        ${originalCostNote}
      `;
      }
      return `
        <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${nameLine}</div>
        <div style="color: #FFFFFF; font-size: 14px; line-height: 1.4;">${description}</div>
        ${originalCostNote}
      `;
    }

    return `<div style="color: #FFFFFF;">New item unlocked</div>`;
  }

  /**
   * Sixagon seal. Inventory copy explains placement; the map copy is the placed sigil.
   * @param {{ placed?: boolean }} [options]
   * @returns {string}
   */
  getSixagonTooltipContent(options = {}) {
    const placed = options.placed === true;
    let content = `<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">`;
    content += `<img src="${assetUrl('assets/images/items/sixagon.png')}" style="width: 48px; height: auto;" />`;
    content += `<div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">Sixagon</div></div>`;
    if (placed) {
      content += `<div style="color: #FFFFFF; font-size: 14px; line-height: 1.45; margin-bottom: 8px;">A permanent seal. Paths still run through this hex. Fire and vortexes cannot cross it or land on it, and nothing can spawn or be placed here.</div>`;
    } else {
      content += `<div style="color: #FFFFFF; font-size: 14px; line-height: 1.45; margin-bottom: 8px;">Drag onto an empty, unburned hex outside the Ancient Grove. It stays for the rest of the run and cannot be moved. Paths still run through it. Fire and vortexes cannot cross it or land on it.</div>`;
    }
    content += `<div style="font-size: 13px; color: #D6F4FF; line-height: 1.45;">These sigils are made of a pure hydrophobic material that can never burn, and a technological property known as "quantum origin array" causes the placement be replicated in the exact same spot in every realm.</div>`;
    const vineBonusMult = 1 + (Number(CONFIG.SIXAGON_HEAL_REGROW_BONUS) || 0.5);
    content += `<div style="font-size: 13px; color: #B8FFC8; line-height: 1.45; margin-top: 6px;">Towers spraying this hex gain ${formatSixagonHealVineStatus(1, vineBonusMult)}. Extra vines from other Sixagons stack multiplicatively.</div>`;
    return content;
  }

  /**
   * Generate HTML content for a dig site tooltip
   * @param {Object} site - Dig site object
   * @returns {string} HTML content
   */
  getDigSiteTooltipContent(site) {
    const siteConfig = CONFIG.DIG_SITE_TYPES[site.type];
    if (!siteConfig) {
      return `<div style="color: #FFFFFF;">Unknown Dig Site</div>`;
    }
    
    const currentHealth = Math.max(0, site.health || 0);
    const maxHealth = Math.round(site.maxHealth || siteConfig.health);
    const renderer = this.gameState?.renderer || null;
    
    let content = `<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">`;
    content += `<img src="assets/images/items/${siteConfig.sprite}" style="width: 48px; height: auto; image-rendering: crisp-edges;" />`;
    content += `<div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;"><div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${siteConfig.name}</div>`;
    content += buildTooltipHealthRow(currentHealth, maxHealth, {
      renderer,
      animationKey: site.id && renderer ? `hp-dig-${site.id}` : null,
      hintVelocity: this._hintHealthRatioVelocity(site.q, site.r, maxHealth, { waterProtects: true }),
    });
    content += buildTooltipWaterHitRateRow(this.gameState, site.q, site.r);
    content += `</div></div>`;
    const wg = Math.max(
      1,
      Math.floor(Number(this.gameState?.waveSystem?.currentWaveGroup ?? this.gameState?.wave?.currentGroup) || 1),
    );
    const baseCash = getDigSiteBaseCashReward(site.type);
    const protectionBonus = getDigSiteProtectionBonusCurrency(site.type, wg);
    const baseText = baseCash > 0
      ? ` Surviving sites earn $${baseCash.toLocaleString()} cash.`
      : '';
    const protectionText = protectionBonus > 0
      ? ` Keep it standing for a $${protectionBonus.toLocaleString()} bonus.`
      : '';
    const noDamageText = getDigSiteNoDamageBonusHint(site.type);
    content += `<div style="color: #FFFFFF; margin-top: 8px; font-size: 15px; line-height: 1.5;">Protect dig sites from burning down to receive rewards at the end of the wave group.${baseText}${protectionText}${noDamageText}</div>`;
    
    return content;
  }

  /**
   * @param {Object} item - Burning vault item ({ q, r, health, maxHealth })
   * @returns {string} HTML content
   */
  getBurningVaultTooltipContent(item) {
    const cfg = getBurningContainerConfig(item?.kind);
    const kind = normalizeBurningContainerKind(item?.kind);
    const name = cfg?.name || 'Burning Vault';
    const sprite = cfg?.sprite || 'burning_vault.png';
    const currentHealth = Math.max(0, item.health || 0);
    const maxHealth = Math.round(item.maxHealth || cfg?.maxHealth || 1);
    const renderer = this.gameState?.renderer || null;

    let content = `<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">`;
    content += `<img src="assets/images/items/${sprite}" style="width: 48px; height: auto; image-rendering: crisp-edges;" />`;
    content += `<div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">`;
    content += `<div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${name}</div>`;
    content += buildTooltipHealthRow(currentHealth, maxHealth, {
      renderer,
      animationKey: item.id && renderer ? `hp-vault-${item.id}` : null,
      hintVelocity: this._hintHealthRatioVelocity(item.q, item.r, maxHealth, { fireRefills: true }),
    });
    content += buildTooltipWaterHitRateRow(this.gameState, item.q, item.r);
    content += `</div></div>`;
    const blurb = kind === 'crate'
      ? 'A small smoldering crate with a modest reward inside. It shocks any tower currently extinguishing it.'
      : kind === 'chest'
        ? 'A smaller smoldering chest with a modest reward inside. It shocks any tower currently extinguishing it.'
        : 'A smoldering treasure chest appears, holding a powerful reward inside. It shocks any tower currently extinguishing it.';
    content += `<div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">${blurb}</div>`;
    const zapDps = Math.max(0, Number(cfg?.targetingTowerDamagePerSecond) || 0);
    if (zapDps > 0) {
      content += `<div style="padding: 8px; background: rgba(0, 0, 0, 0.2); border-left: 3px solid #FF4D88; border-radius: 4px; margin-bottom: 6px;">`;
      content += `<p style="color: #eee; margin: 0; font-size: 13px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">`;
      content += `<span style="display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/damage.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatWaterDamageRate(zapDps)} HP/s to each targeting tower</span>`;
      content += `</p></div>`;
    }
    content += `<div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Open with water before this wave group ends</div>`;

    return content;
  }

  /**
   * @param {Object} item - Dungeon entrance ({ level, health, maxHealth, ... })
   * @returns {string} HTML content
   */
  getDungeonEntranceTooltipContent(item) {
    const level = Math.max(1, Math.floor(Number(item.level) || 1));
    const levelCfg = CONFIG.DUNGEON_ENTRANCE?.levels?.[level] || CONFIG.DUNGEON_ENTRANCE?.levels?.[1] || {};
    const name = levelCfg.name || `Dungeon Entrance ${level}`;
    const sprite = levelCfg.sprite || `dungeon_${level}.png`;
    const maxHealth = Math.max(1, Math.round(item.maxHealth || levelCfg.maxHealth || 1));
    const remaining = Math.max(0, item.health || 0);
    const flooded = Math.max(0, maxHealth - remaining);
    const renderer = this.gameState?.renderer || null;
    const lore = 'A locked burning dungeon entrance. Flood it with water before this wave group ends to flush out its treasures.';

    let content = `<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">`;
    content += `<img src="assets/images/items/${sprite}" style="width: 48px; height: auto; image-rendering: crisp-edges;" />`;
    content += `<div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">`;
    content += `<div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${name}</div>`;
    content += `<div style="font-size: 12px; color: #4FC3F7;">Level ${level} Dungeon</div>`;
    content += buildTooltipHealthRow(flooded, maxHealth, {
      renderer,
      animationKey: item.id && renderer ? `hp-dungeon-${item.id}` : null,
      fillColor: '#4FC3F7',
      hintVelocity: this._hintHealthRatioVelocity(item.q, item.r, maxHealth, { gaining: true }),
    });
    content += buildTooltipWaterHitRateRow(this.gameState, item.q, item.r);
    content += `</div></div>`;
    const emptyPct = getEffectiveDungeonEmptyChancePercent(this.gameState, level);
    const emptyTone = emptyPct > 0 ? '#FCA5A5' : '#86EFAC';
    const emptyBorder = emptyPct > 0 ? '#F87171' : '#4ADE80';
    content += `<div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">${lore}</div>`;
    content += `<div style="padding: 8px; background: rgba(0, 0, 0, 0.2); border-left: 3px solid ${emptyBorder}; border-radius: 4px; margin-bottom: 6px;">`;
    const emptyLabel = emptyPct > 0
      ? `${emptyPct}% chance of no treasure`
      : '100% chance of treasure';
    content += `<p style="color: ${emptyTone}; margin: 0; font-size: 13px;">${emptyLabel}</p>`;
    content += `</div>`;

    return content;
  }

  getVortexTooltipContent(item) {
    const level = Math.max(1, Math.floor(Number(item.level) || 1));
    const isFast = !!item.isFast;
    const levelCfg = getVortexLevelConfig(level, { isFast }) || CONFIG.VORTEX?.levels?.[level] || {};
    const name = levelCfg.name || (isFast ? `Fast Fire Vortex ${level}` : `Fire Vortex ${level}`);
    const sprite = levelCfg.sprite || `vortex_squall.png`;
    const color = levelCfg.color || '#FF8C00';
    const blackfyreVisuals = levelCfg.blackfyreVisuals === true;
    /** Near-black Blackfyre ink disappears on the tooltip; ash is the readable bar/border. */
    const uiColor = blackfyreVisuals ? 'hsl(270, 16%, 72%)' : color;
    const maxHealth = Math.max(1, Number(item.maxHealth || levelCfg.maxHealth || 1));
    const remaining = Math.max(0, Number(item.health) || 0);
    const dps = Math.max(
      0,
      Number(
        this.gameState?.vortexSystem?.getDamagePerSecondAt?.(item.q, item.r) ??
          item.damagePerSecond ??
          levelCfg.damagePerSecond
      ) || 0
    );
    const moveInterval = Math.max(0.5, Number(item.moveIntervalSeconds ?? levelCfg.moveIntervalSeconds) || 10);
    const renderer = this.gameState?.renderer || null;
    const lore = levelCfg.lore ||
      'A fire vortex that forms at the far end of a path and marches slowly toward the grove.';

    let content = `<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">`;
    content += `<img src="${assetUrl(`assets/images/items/${sprite}`)}" style="width: 48px; height: auto; image-rendering: crisp-edges;" />`;
    content += `<div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">`;
    content += blackfyreVisuals
      ? `<div class="placement-blackfyre-name-color-anim" style="font-weight: bold; font-size: 14px;">${name}</div>`
      : `<div style="font-weight: bold; color: ${color}; font-size: 14px;">${name}</div>`;
    content += `<div style="font-size: 12px; color: #FFAB40;">Level ${level}${isFast ? ' Fast' : ''} Vortex</div>`;
    content += buildTooltipHealthRow(remaining, maxHealth, {
      renderer,
      animationKey: item.id && renderer ? `hp-vortex-${item.id}` : null,
      fillColor: uiColor,
      // Vortex HP only drops from water — never hint from the vortex's own DPS.
      hintVelocity: this._hintHealthRatioVelocity(item.q, item.r, maxHealth, { waterOnly: true }),
    });
    content += buildTooltipWaterHitRateRow(this.gameState, item.q, item.r);
    content += buildVortexTimeToGroveRow(this.gameState, item);
    content += `</div></div>`;
    content += `<div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 8px;">${lore}</div>`;
    content += `<div style="padding: 8px; background: rgba(0, 0, 0, 0.2); border-left: 3px solid ${uiColor}; border-radius: 4px; margin-bottom: 6px;">`;
    content += `<p style="color: #eee; margin: 0; font-size: 13px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">`;
    content += `<span style="display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/health.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatDisplayHundredths(maxHealth)} HP</span>`;
    content += `<span style="display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/damage.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatDisplayHundredths(dps)} HP/s</span>`;
    content += `<span style="display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;"><img src="assets/images/misc/clock.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> Moves every ${formatDisplayHundredths(moveInterval)}s</span>`;
    content += `</p></div>`;

    return content;
  }

  /**
   * Generate HTML content for a booster item tooltip
   * @param {Object} item - Booster item object
   * @returns {string} HTML content
   */
  _mapItemHealthAnim(item, keyPrefix) {
    const renderer = this.gameState?.renderer || null;
    if (!item?.id || !renderer) return {};
    const maxHealth = Math.max(1, Number(item.maxHealth) || 1);
    return {
      renderer,
      animationKey: `${keyPrefix}-${item.id}`,
      hintVelocity: this._hintHealthRatioVelocity(item.q, item.r, maxHealth),
    };
  }

  /** Shown on the dig hex until the vial surfaces. */
  getHexalonSampleUnearthingTooltipContent() {
    return `<div style="font-size: 13px; color: #FFFFFF; line-height: 1.45;">Something here is being unearthed...</div>`;
  }

  getHexalonSampleTooltipContent(item) {
    const sprite = CONFIG.HEXALON_SAMPLE?.sprite || 'hexalon_sample.png';
    const hpAnim = this._mapItemHealthAnim(item, 'hp-hexalon');
    const healthRow = buildTooltipHealthRow(item.health, item.maxHealth, hpAnim);
    const waterRow = buildTooltipWaterHitRateRow(this.gameState, item.q, item.r);
    const needed = Math.max(1, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.samplesPerGroup) || CONFIG.WAVES_PER_GROUP || 5));
    const per = Math.max(0, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.bonusPerSample) || 50));
    return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="assets/images/items/${sprite}" style="width: 48px; height: auto;" alt="" />
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
          <div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">Hexalon Sample</div>
          ${healthRow}
          ${waterRow}
        </div>
      </div>
      <div style="font-size: 13px; color: #FFFFFF; line-height: 1.45; margin-bottom: 6px;">Collect with water before the wave group ends. Gather all ${needed} in a wave group and the realm pays out $${per} per sample multiplied by the wave group.</div>
      <div style="font-size: 13px; color: #FFB020; line-height: 1.45;">Collecting a sample angers the fire gods and ignites the surrounding area.</div>`;
  }

  /**
   * Collection-tab stack. Trading these in comes later.
   * @param {object} gameState
   */
  getHexalonSampleCollectionTooltipContent(gameState) {
    const sprite = CONFIG.HEXALON_SAMPLE?.sprite || 'hexalon_sample.png';
    const needed = Math.max(1, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.samplesPerGroup) || CONFIG.WAVES_PER_GROUP || 5));
    const per = Math.max(0, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.bonusPerSample) || 50));
    return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="assets/images/items/${sprite}" style="width: 48px; height: auto;" alt="" />
        <div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">Hexalon Sample</div>
      </div>
      <div style="font-size: 13px; color: #FFFFFF; line-height: 1.45; margin-bottom: 6px;">Collect with water before the wave group ends. Gather all ${needed} in a wave group and the realm pays out $${per} per sample multiplied by the wave group.</div>
      <div style="font-size: 13px; color: #FFB020; line-height: 1.45;">Collecting a sample angers the fire gods and ignites the surrounding area.</div>`;
  }

  getTempPowerUpItemTooltipContent(item) {
    const tempPowerUpConfig = CONFIG.TEMP_POWER_UP_ITEMS[item.powerUpId];
    const permanentPowerUpConfig = CONFIG.POWER_UPS[item.powerUpId];
    const hpAnim = this._mapItemHealthAnim(item, 'hp-temp');
    
    if (!tempPowerUpConfig && !permanentPowerUpConfig) {
      return `<div style="color: #FFFFFF;">Unknown Power-up</div>`;
    }

    if (item.grantPermanent && permanentPowerUpConfig) {
      const graphicFilename = getPowerUpGraphicFilename(item.powerUpId);
      const displayName = permanentPowerUpConfig.name || item.powerUpId;
      const healthRow = buildTooltipHealthRow(item.health, item.maxHealth, hpAnim);
      const badge =
        '<div style="font-size: 11px; font-weight: bold; color: #FFD54F; margin-bottom: 6px; letter-spacing: 0.04em;">PERMANENT PICKUP</div>';
      const body = `<div style="font-size: 14px; color: #FFFFFF; line-height: 1.45; margin-bottom: 6px;">${getPermanentPowerUpDescription(permanentPowerUpConfig)}</div>
        <div style="font-size: 13px; color: #B8E986; line-height: 1.4;">Collecting this adds one permanent stack (same as buying this power-up in the shop). It does not time out.</div>`;
      const waterRow = buildTooltipWaterHitRateRow(this.gameState, item.q, item.r);
      if (graphicFilename) {
        return `
        ${badge}
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/power_ups/${graphicFilename}" style="width: 48px; height: auto; image-rendering: crisp-edges;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${displayName}</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        ${body}
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>`;
      }
      return `
        ${badge}
        <div style="font-weight: bold; color: #FFFFFF; font-size: 14px; margin-bottom: 6px;">${displayName}</div>
        ${buildTooltipHealthRow(item.health, item.maxHealth, { className: 'tooltip-health-row--spaced', ...hpAnim })}
        ${waterRow}
        ${body}
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>`;
    }
    
    // Use temp power-up config for name/icon/effect/value, fall back to permanent config if needed
    const name = tempPowerUpConfig?.name || permanentPowerUpConfig?.name || 'Power-up';
    const duration = tempPowerUpConfig?.duration || 10;
    
    // Get power-up graphic filename (key by runtime pickup id so art matches the hex item)
    const graphicFilename = getPowerUpGraphicFilename(item.powerUpId);
    
    // Prefer temp power-up config values, fall back to permanent config
    const effectType = tempPowerUpConfig?.effect || permanentPowerUpConfig?.effect;

    const effectConfig = tempPowerUpConfig || permanentPowerUpConfig;
    const mainSummary = formatTempPowerUpMapPickupSummary(effectType, effectConfig, duration);
    const mainSummaryColor = '#00E6CC';

    const healthRow = buildTooltipHealthRow(item.health, item.maxHealth, hpAnim);
    const waterRow = buildTooltipWaterHitRateRow(this.gameState, item.q, item.r);
    const displayName = typeof name === 'string' && name === name.toUpperCase()
      ? name.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
      : name;

    const summaryLine = `<div style="font-size: 14px; color: ${mainSummaryColor}; line-height: 1.2; white-space: nowrap;">${mainSummary}</div>`;
    const textColumn = `
      <div style="display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
        <div class="tooltip-item-name" style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${displayName}</div>
        ${healthRow}
        ${summaryLine}
        ${waterRow}
      </div>`;

    if (graphicFilename) {
      return `
        <div class="game-tooltip-temp-powerup-pickup" style="display: flex; align-items: center; gap: 8px;">
          <img src="assets/images/power_ups/${graphicFilename}" style="width: 48px; height: auto; image-rendering: crisp-edges; flex-shrink: 0;" alt="" />
          ${textColumn}
        </div>`;
    }
    const fallbackChar = name?.charAt(0) || '?';
    return `
      <div class="game-tooltip-temp-powerup-pickup" style="display: flex; align-items: center; gap: 8px;">
        <div style="font-size: 48px; flex-shrink: 0; line-height: 1;">${fallbackChar}</div>
        ${textColumn}
      </div>`;
  }

  /**
   * Generate HTML content for a mystery item tooltip
   * @param {Object} item - Mystery item object {id, q, r, itemId, health, maxHealth}
   * @returns {string} HTML content for the tooltip
   */
  getMysteryItemTooltipContent(item) {
    const itemConfig = CONFIG.MYSTERY_ITEMS[item.itemId];
    if (!itemConfig) return '';
    
    const rarityColor = {
      common: '#F74700',
      uncommon: '#37AEE5',
      rare: '#C945E3',
    }[itemConfig.rarity] || '#FFFFFF';

    const displayName = 'Gift of the Grove';
    return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="${assetUrl(`assets/images/items/${itemConfig.sprite}`)}" style="width: 48px; height: auto; image-rendering: pixelated; flex-shrink: 0;" />
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
          <div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${displayName}</div>
          <div style="font-size: 14px; color: ${rarityColor};">${itemConfig.rarity.charAt(0).toUpperCase() + itemConfig.rarity.slice(1)}</div>
          ${buildTooltipHealthRow(item.health, item.maxHealth, this._mapItemHealthAnim(item, 'hp-mystery'))}
          ${buildTooltipWaterHitRateRow(this.gameState, item.q, item.r)}
        </div>
      </div>
      <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">${itemConfig.description}</div>
      <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Open with water</div>
    `;
  }

  /**
   * Map artifact tooltip: name, health, time, config lore, footnote.
   * @param {{ artifactId: string, health: number, maxHealth: number, timeLeftSeconds: number }} item
   */
  getArtifactItemTooltipContent(item) {
    const def = getArtifactById(item.artifactId);
    if (!def) return '';

    const name = def.name || 'Artifact';
    const rawTimeLeft = Math.max(0, Number(item.timeLeftSeconds) || 0);
    const renderer = this.gameState?.renderer || null;
    let displayTimeLeft = rawTimeLeft;
    // Lifetime ticks once/sec on the game tick — coast the tooltip readout between samples.
    if (renderer && typeof renderer.getLinearAnimatedValue === 'function' && item.id) {
      const tickSec = Math.max(0.05, (CONFIG.GAME_TICK_RATE || 1000) / 1000);
      const hintOpts = isHealthBarDamageSimActive(this.gameState)
        ? { hintVelocity: -1 }
        : { hintVelocity: 0 };
      displayTimeLeft = Math.max(
        0,
        renderer.getLinearAnimatedValue(
          `timer-artifact-${item.id}`,
          rawTimeLeft,
          renderer.deltaTime || 0.016,
          tickSec,
          hintOpts
        )
      );
    }
    const timeLeftText = formatClockMinutesSecondsTenths(displayTimeLeft);
    const timeColor = displayTimeLeft <= 3 ? '#FF3B30' : '#00E6CC';
    const displayName = typeof name === 'string' && name === name.toUpperCase()
      ? name.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
      : name;
    const lore = def.lore || '';
    const artifactLabelColor = '#CCFF33';
    const healthRow = buildTooltipHealthRow(item.health, item.maxHealth, this._mapItemHealthAnim(item, 'hp-artifact'));

    return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="${assetUrl(`assets/images/artifacts/${def.sprite}`)}" class="artifact-sprite-smooth" style="width: 48px; height: auto; flex-shrink: 0;" />
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
          <div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${displayName}</div>
          <div style="font-size: 14px; color: ${artifactLabelColor};">Artifact</div>
          <div class="tooltip-health-meta-row">
            ${healthRow}
            <span style="display: inline-flex; align-items: center; gap: 6px; color: ${timeColor}; font-size: 14px; white-space: nowrap; flex-shrink: 0; font-variant-numeric: tabular-nums; font-weight: 700;">
              <img src="assets/images/misc/clock.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${timeLeftText}
            </span>
          </div>
          ${buildTooltipWaterHitRateRow(this.gameState, item.q, item.r)}
        </div>
      </div>
      <div style="font-size: 14px; color: #CCCCCC; line-height: 1.4; margin-bottom: 6px;">${lore}</div>
    `;
  }

  /**
   * Owned artifact in collection / trader UI: image, name + taxonomy row, white lore, dim footnote with top border (no health / timer).
   * @param {string} artifactId
   * @param {object} [gameState] - Defaults to tooltip system's gameState (trader sought line).
   */
  getArtifactTooltipContentForInventory(artifactId, gameState = this.gameState) {
    const def = getArtifactById(artifactId);
    if (!def) return '';

    const name = def.name || 'Artifact';
    const displayName = typeof name === 'string' && name === name.toUpperCase()
      ? name.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
      : name;
    const lore = def.lore || '';
    const sought = getArtifactTraderSoughtTooltipLine(gameState, artifactId);
    const onLoan = isArtifactLoanedToMuseum(gameState, artifactId);
    const traded = isArtifactTradedToTrader(gameState, artifactId);
    const onLoanColor = getArtifactOnLoanLabelColor();
    const tradedColor = getArtifactTradedLabelColor();
    const tradedLine = traded
      ? `<div style="font-size: 14px; color: ${tradedColor}; font-weight: bold; margin-top: 8px; line-height: 1.4;">TRADED</div>`
      : '';
    const onLoanLine =
      !traded && onLoan
        ? `<div style="font-size: 14px; color: ${onLoanColor}; font-weight: bold; margin-top: 8px; line-height: 1.4;">ON LOAN</div>`
        : '';
    const footnoteBlock =
      onLoan || traded
        ? ''
        : `<div style="color: #AAAAAA; margin-top: 12px; font-size: 11px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">Claim rewards for artifacts at the merchant. Or, click this artifact to loan it to the museum and receive a finder's fee.</div>`;

    return `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="assets/images/artifacts/${def.sprite}" class="artifact-sprite-smooth" style="width: 48px; height: auto;" />
        <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2;">
          <div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${displayName}</div>
          <div style="font-size: 14px; color: #FF4444;">Artifact</div>
        </div>
      </div>
      <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 8px;">${lore}</div>
      <div style="font-size: 14px; line-height: 1.4;"><span style="color: #FFFFFF;">${sought.label}</span><span style="color: ${sought.color}; font-weight: 600;">${sought.value}</span></div>
      ${tradedLine}
      ${onLoanLine}
      ${footnoteBlock}
    `;
  }

  /**
   * Generate HTML content for a map bonus pickup tooltip (currency, XP, shield token, etc.)
   * @param {Object} item - Bonus item object {id, q, r, itemType, value, health, maxHealth}
   * @returns {string} HTML content for the tooltip
   */
  getCurrencyItemTooltipContent(item) {
    const healthRow = buildTooltipHealthRow(
      item.health,
      item.maxHealth,
      this._mapItemHealthAnim(item, 'hp-currency')
    );
    const waterRow = buildTooltipWaterHitRateRow(this.gameState, item.q, item.r);
    
    if (item.itemType === 'movement_token') {
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/movement_token.png" style="width: 48px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">Movement Token</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">Reposition towers during a wave (1 token per tower moved or stored)</div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'xp') {
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/xp.png" style="width: 60px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">Experience</div>
            <div style="font-size: 14px; color: #FCD619;">+${Math.round(item.value)} XP</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'tree_juice') {
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/town_defense.png" style="width: 56px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">Tree Juice</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">Adds Tree Juice to your inventory. Use it to permanently add +${CONFIG.TOWN_HEALTH_PER_UPGRADE} max HP to the grove and restore grove health to 100%.</div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'tower') {
      const towerType = item.towerType || 'jet';
      const rangeLevel = Math.min(4, Math.max(1, Math.floor(Number(item.rangeLevel) || 1)));
      const powerLevel = Math.min(4, Math.max(1, Math.floor(Number(item.powerLevel) || 1)));
      const name = getTowerDisplayName(towerType) || 'Tower';
      const usesSpeed = towerType === 'pulsing' || towerType === 'bomber' || towerType === 'sentinel' || towerType === 'perimeter' || towerType === 'charge';
      const firstLabel = usesSpeed ? 'Speed' : 'Range';
      const secondLabel = towerType === 'bomber' ? 'Impact' : 'Power';
      const iconHtml = typeof window !== 'undefined' && typeof window.createTowerIconHTML === 'function'
        ? window.createTowerIconHTML(towerType, rangeLevel, powerLevel, false)
        : '';
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          ${iconHtml ? `<div style="flex-shrink: 0; transform: scale(0.9);">${iconHtml}</div>` : ''}
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">${name}</div>
            <div style="font-size: 13px; color: #B8E986;">${firstLabel} ${rangeLevel} · ${secondLabel} ${powerLevel}</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">Adds this tower to your inventory.</div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'shield') {
      const level = clampShieldLevel(item.value || 1);
      const hp = formatDisplayHundredths(getEffectiveShieldHealth(level, this.gameState));
      const shieldSprite = getShieldItemSpriteFilename();
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/${shieldSprite}" style="width: 48px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">Shield</div>
            <div style="font-size: 14px; color: ${CONFIG.COLOR_SHIELD};">Apply to any tower for +${hp} HP of fire protection</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'suppression_bomb') {
      const level = clampSuppressionBombLevel(item.value || 1);
      const totalUses = getSuppressionBombTotalUses(level);
      const radius = getSuppressionBombRadius(level);
      const hexCount = getSuppressionBombHexCount(level);
      const power = formatWaterDamageRate(getEffectiveSuppressionBombPower(this.gameState, level));
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/suppression_${level}.png" style="width: 48px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">Suppression Bomb Level ${level}</div>
            <div class="tooltip-suppression-meta-row" style="margin-bottom: 4px;">
              <span style="color: #F7375C; display: inline-flex; align-items: center; gap: 4px;">Uses: <img src="assets/images/misc/health.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${totalUses}/${totalUses}</span>
              <span style="color: #00D9FF; display: inline-flex; align-items: center; gap: 4px;"><img src="assets/images/misc/fire_blue.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${power} HP</span>
              <span class="tooltip-extinguish-type">${formatExtinguishTypeTooltipLine(EXTINGUISH_TYPE_SUPPRESSION)}</span>
            </div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">Triggered when adjacent to a burning hex. Explodes and extinguishes fire in a ${radius}-ring area (${hexCount} hexes) with ${power} HP.</div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'upgrade_plans') {
      const planCount = Math.max(1, Math.floor(Number(item.value) || 1));
      const countLabel = planCount > 1
        ? ` <span class="modal-luckiest-figure" style="color: #ff67e7; font-size: 16px;">x${planCount}</span>`
        : '';
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/upgrade_token.png" style="width: 48px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">Upgrade Plans${countLabel}</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">Upgrade one tower at any time</div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'specialty_plans') {
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/special.png" style="width: 48px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FDA801;">Specialty Plans</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">Unlock one level in your specialty research tree</div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'supercharger') {
      const cost = getSuperchargerTokenCost();
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="${assetUrl(`assets/images/items/${CONFIG.TOWER_SUPERCHARGE?.sprite || 'supercharger.png'}`)}" style="width: 48px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFD24A;">Supercharger</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">Collect ${cost} to supercharge one attribute of a tower type globally</div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    if (item.itemType === 'currency' || item.itemType === 'money' || item.itemType == null) {
      return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/currency.png" style="width: 60px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">Money</div>
            <div style="font-size: 14px; color: #00FF88;">Value: $${item.value}</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
    }
    return `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/items/currency.png" style="width: 48px; height: auto; image-rendering: pixelated;" />
          <div style="flex: 1; display: flex; flex-direction: column; gap: 2px; line-height: 1.2; min-width: 0;">
            <div style="font-weight: bold; font-size: 14px; color: #FFFFFF;">Bonus pickup</div>
            <div style="font-size: 13px; color: #CCCCCC;">Type: ${String(item.itemType)}</div>
            ${healthRow}
            ${waterRow}
          </div>
        </div>
        <div style="font-size: 12px; color: #AAAAAA; margin-top: 6px;">Collect with water</div>
      `;
  }

  /**
   * Generate HTML content for a fire spawner tooltip
   * @param {Object} spawner - Spawner object {q, r, spawnerType}
   * @param {Object} hex - Hex data
   * @returns {string} HTML content
   */
  getFireSpawnerTooltipContent(spawner, hex) {
    const fireTypeNames = {
      [CONFIG.FIRE_TYPE_CINDER]: 'Cinder',
      [CONFIG.FIRE_TYPE_FLAME]: 'Flame',
      [CONFIG.FIRE_TYPE_BLAZE]: 'Blaze',
      [CONFIG.FIRE_TYPE_FIRESTORM]: 'Firestorm',
      [CONFIG.FIRE_TYPE_INFERNO]: 'Inferno',
      [CONFIG.FIRE_TYPE_CATACLYSM]: 'Cataclysm',
      [CONFIG.FIRE_TYPE_BLACKFYRE]: 'Blackfyre',
    };
    
    const spawnerTypeName = fireTypeNames[spawner.spawnerType] || spawner.spawnerType;
    const isBlackfyre = spawner.spawnerType === CONFIG.FIRE_TYPE_BLACKFYRE;
    
    // Get fire type color for the spawner
    const fireConfig = getFireTypeConfig(spawner.spawnerType);
    const spawnerColor = getFireTypeDisplayColor(spawner.spawnerType) || '#FF6B35';
    
    // Get spawner graphic filename (matches assets/images/items/{type}_spawner.png)
    const spawnerGraphicFilename = `${spawner.spawnerType}_spawner.png`;
    
    // Use type name + "Spawner" as the title (e.g., "Cinder Spawner", "Flame Spawner")
    const spawnerTitle = `${spawnerTypeName} Spawner`;
    
    // Description: explain that fires spawn outward in all directions and that spawners are indestructible
    const description = `Spawns ${spawnerTypeName.toLowerCase()} fires that spread outwards in all directions. Fire spawners are indestructible.`;
    
    // Get fire type stats for display
    const extinguishTime = fireConfig ? fireConfig.extinguishTime : 0;
    const damagePerSecond = fireConfig ? fireConfig.damagePerSecond : 0;
    
    const titleInner = isBlackfyre
      ? `<div class="placement-fire-type-entry--dark-fire" style="flex: 1; min-width: 0;"><div class="placement-fire-type-name placement-blackfyre-name-color-anim" style="font-weight: bold; font-size: 14px; line-height: 1.25; white-space: normal; padding-right: 0;">${spawnerTitle}</div></div>`
      : `<div style="flex: 1;"><div style="font-weight: bold; color: ${spawnerColor}; font-size: 14px;">${spawnerTitle}</div></div>`;
    
    let content = `<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">`;
    content += `<img src="${assetUrl(`assets/images/items/${spawnerGraphicFilename}`)}" style="width: 32px; height: auto; image-rendering: crisp-edges;" />`;
    content += titleInner;
    content += `</div>`;
    content += `<div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 12px;">${description}</div>`;
    
    const statsBarBorder = isBlackfyre ? 'rgba(255, 255, 255, 0.35)' : spawnerColor;
    const statsPAttrs = isBlackfyre
      ? ' class="game-tooltip-blackfyre-stats-row" style="color: #eee; margin: 0; font-size: 13px; display: flex; align-items: center; gap: 10px; flex-wrap: nowrap;"'
      : ' style="color: #eee; margin: 0; font-size: 13px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap;"';
    // Add fire type info (Blackfyre: same hex stack + name glow as wave placement modal)
    content += `<div style="margin-top: 12px; padding: 8px; background: rgba(0, 0, 0, 0.2); border-left: 3px solid ${statsBarBorder}; border-radius: 4px;">`;
    content += `<p${statsPAttrs}>`;
    if (isBlackfyre) {
      content += `<span class="placement-fire-type-hex-stack" aria-hidden="true">`;
      content += `<span class="placement-fire-type-hex placement-fire-type-hex--rim"></span>`;
      content += `<span class="placement-fire-type-hex placement-fire-type-hex--fill placement-blackfyre-color-anim"></span>`;
      content += `</span>`;
      content += `<span class="placement-fire-type-entry--dark-fire" style="display: inline-flex; align-items: center; flex-shrink: 0;">`;
      content += `<span class="placement-fire-type-name placement-blackfyre-name-color-anim" style="padding-right: 0;">${spawnerTypeName}</span>`;
      content += `</span>`;
    } else {
      content += `<span style="display: inline-flex; align-items: center; gap: 6px; color: ${spawnerColor}; font-weight: bold;">`;
      content += `<span style="display: inline-block; width: 16px; height: 19px; background: ${spawnerColor}; clip-path: polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%); border: 2px solid rgba(255, 255, 255, 0.3);"></span>`;
      content += `${spawnerTypeName}</span>`;
    }
    content += `<span style="display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;"><img src="assets/images/misc/health.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatDisplayHundredths(extinguishTime)} HP</span>`;
    content += `<span style="display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;"><img src="assets/images/misc/damage.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /> ${formatDisplayHundredths(damagePerSecond)} HP/s</span>`;
    content += `</p></div>`;
    
    return isBlackfyre ? `<div class="game-tooltip-blackfyre-spawner">${content}</div>` : content;
  }
}

