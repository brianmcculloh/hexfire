import {
  clampShieldLevel,
  getEffectiveShieldHealth,
  getShieldItemSpriteFilename,
} from '../config.js';
import {
  AUTO_TOSS_SETTLE_SFX_OPTIONS,
  heroThrowSpecFromOptions,
  isHeroThrowInFlight,
  scheduleHeroThrowSettledSfx,
} from '../systems/currencyItemSystem.js';
import { axialToPixel } from './hexMath.js';
import { rngSim } from './rng.js';

/** @typedef {import('./autoShieldsUI.js').AutoShieldMode} AutoShieldMode */

let tossIdCounter = 0;

/**
 * @param {import('../main.js').GameState} gameState
 * @returns {object[]}
 */
export function getAutoShieldTossQueue(gameState) {
  if (!Array.isArray(gameState?.autoShieldTossQueue)) {
    gameState.autoShieldTossQueue = [];
  }
  return gameState.autoShieldTossQueue;
}

export function hasPendingAutoShieldTosses(gameState) {
  return getAutoShieldTossQueue(gameState).some((entry) => !entry.resolved);
}

export function isAutoShieldTossInFlight(gameState) {
  const queue = getAutoShieldTossQueue(gameState);
  return queue.some((entry) => !entry.resolved && entry.heroThrow && isHeroThrowInFlight(entry));
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {{ q: number, r: number }} hex
 * @param {number} staggerIndex
 */
function buildAutoShieldHeroThrow(gameState, hex, staggerIndex) {
  const to = axialToPixel(hex.q, hex.r);
  const origin = gameState?.renderer?.getInventoryThrowOriginWorld?.();
  const fromX = Number.isFinite(origin?.x) ? origin.x : to.x + 200;
  const fromY = Number.isFinite(origin?.y) ? origin.y : to.y;
  const dist = Math.hypot(to.x - fromX, to.y - fromY);
  return heroThrowSpecFromOptions({
    fromX,
    fromY,
    durationMs: Math.round(Math.max(720, Math.min(1180, 460 + dist * 0.58))),
    spin: rngSim().next() < 0.5 ? -1 : 1,
    delayMs: staggerIndex * 95,
  });
}

/**
 * Pre-compute the same tower assignments as instant auto-shields (without mutating state).
 * @param {import('../main.js').GameState} gameState
 * @param {AutoShieldMode} mode
 * @param {{
 *   getAutoShieldTargetPool: Function,
 *   getShieldApplyOrderIndices: Function,
 *   getTowerShieldAmount: Function,
 * }} helpers
 */
export function planAutoShieldApplications(gameState, mode, helpers) {
  const shields = gameState?.player?.inventory?.purchasedShields;
  if (!Array.isArray(shields) || shields.length === 0) return [];

  const simulated = new Map();
  const amountFor = (target) => {
    if (simulated.has(target.sortKey)) return simulated.get(target.sortKey);
    return helpers.getTowerShieldAmount(target.tower);
  };

  const pick = (pool) => {
    if (!pool.length) return null;
    let best = pool[0];
    let bestAmount = amountFor(best);
    for (let i = 1; i < pool.length; i++) {
      const target = pool[i];
      const amount = amountFor(target);
      if (amount < bestAmount) {
        best = target;
        bestAmount = amount;
        continue;
      }
      if (amount === bestAmount && target.sortKey < best.sortKey) {
        best = target;
        bestAmount = amount;
      }
    }
    return best;
  };

  const order = helpers.getShieldApplyOrderIndices(shields);
  /** @type {Array<{ level: number, target: object }>} */
  const plan = [];

  for (const index of order) {
    const level = Math.max(1, Math.floor(Number(shields[index]?.level) || 1));
    const pool = helpers.getAutoShieldTargetPool(gameState, mode);
    const target = pick(pool);
    if (!target) break;
    plan.push({ level, target });
    const add = getEffectiveShieldHealth(clampShieldLevel(level), gameState);
    simulated.set(target.sortKey, amountFor(target) + add);
  }

  return plan;
}

function resolveTossTarget(gameState, entry) {
  const { tower, location, kind, index } = entry.target;
  const success =
    location === 'inventory'
      ? gameState.shieldSystem?.applyShieldToInventoryTower?.(kind, index, entry.level)
      : gameState.shieldSystem?.applyShieldToTower?.(tower.id, entry.level);
  if (!success) return false;

  const shields = gameState?.player?.inventory?.purchasedShields;
  if (Array.isArray(shields)) {
    const shieldIndex = shields.findIndex(
      (s) => clampShieldLevel(s?.level) === clampShieldLevel(entry.level)
    );
    if (shieldIndex >= 0) shields.splice(shieldIndex, 1);
  }

  gameState.runStats?.recordItemPlacedOnMap?.('shield', {
    level: entry.level,
    q: tower.q,
    r: tower.r,
    targetTowerId: tower.id,
    ...(location === 'inventory' ? { inventoryKind: kind, inventoryIndex: index } : {}),
    autoShield: true,
    autoShieldMode: entry.mode,
  });

  if (!entry.heroThrow && typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('shield_applied');
  }

  if (window.updateInventory) window.updateInventory();
  if (window.updateUI) window.updateUI();

  return true;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {AutoShieldMode} mode
 * @param {object} helpers
 * @returns {{ scheduled: number, appliedNow: number, total: number }}
 */
export function scheduleAutoShieldApplications(gameState, mode, helpers) {
  if (hasPendingAutoShieldTosses(gameState)) {
    return { scheduled: 0, appliedNow: 0, total: 0 };
  }

  const plan = planAutoShieldApplications(gameState, mode, helpers);
  if (!plan.length) return { scheduled: 0, appliedNow: 0, total: 0 };

  const queue = getAutoShieldTossQueue(gameState);
  let stagger = 0;
  let scheduled = 0;
  let appliedNow = 0;

  for (const step of plan) {
    const { target, level } = step;
    const isMapTower =
      target.location === 'map' &&
      Number.isFinite(target.tower?.q) &&
      Number.isFinite(target.tower?.r);

    if (!isMapTower) {
      const entry = { target, level, mode, resolved: false };
      if (resolveTossTarget(gameState, entry)) appliedNow += 1;
      continue;
    }

    const q = target.tower.q;
    const r = target.tower.r;
    const entry = {
      id: `auto_shield_${tossIdCounter++}`,
      q,
      r,
      level,
      heroThrow: buildAutoShieldHeroThrow(gameState, { q, r }, stagger),
      resolved: false,
      target,
      mode,
    };
    queue.push(entry);
    scheduleHeroThrowSettledSfx('shield_applied', entry, AUTO_TOSS_SETTLE_SFX_OPTIONS, stagger * 6);
    scheduled += 1;
    stagger += 1;
  }

  return { scheduled, appliedNow, total: scheduled + appliedNow };
}

/**
 * @param {import('../main.js').GameState} gameState
 */
export function updateAutoShieldTosses(gameState) {
  const queue = getAutoShieldTossQueue(gameState);
  if (!queue.length) return 0;

  let resolvedNow = 0;
  for (const entry of queue) {
    if (entry.resolved) continue;
    if (entry.heroThrow && isHeroThrowInFlight(entry)) continue;
    if (resolveTossTarget(gameState, entry)) {
      entry.resolved = true;
      resolvedNow += 1;
    } else {
      entry.resolved = true;
    }
  }

  gameState.autoShieldTossQueue = queue.filter((e) => !e.resolved);
  return resolvedNow;
}

export function getShieldTossSpriteFilename(level) {
  return getShieldItemSpriteFilename(clampShieldLevel(level));
}