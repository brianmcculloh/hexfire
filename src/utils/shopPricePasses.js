/**
 * Run-scoped shop price passes (artifact trader and specialty milestones) — lock escalating shop prices for one item type.
 */

import { maybeRevealItem } from './itemReveal.js';
import {
  CONFIG,
  getUpgradePlanShopCost,
  getTownUpgradeShopCost,
  getTowerRepairShopCost,
  getShieldShopCost,
  getSuppressionBombShopCost,
  getShieldBundleShopCost,
  getSuppressionBundleShopCost,
  getShieldPurchasesForLevel,
  getSuppressionBombPurchasesForLevel,
  getTotalShieldUnitsPurchased,
  getTotalSuppressionBombUnitsPurchased,
  getSuppressionBombMaxLevel,
  getPermanentPowerUpShopPurchaseCost,
  getTowerShopCost,
  getTowerPurchasesForType,
  SHOP_TOWER_TYPES,
} from '../config.js';

export const SHOP_PRICE_PASS_IDS = ['repairs_pass', 'juice_pass', 'upgrade_pass', 'item_pass', 'powerup_pass', 'tower_pass'];

/** @param {string} passId */
export function isShopPricePassType(passId) {
  return SHOP_PRICE_PASS_IDS.includes(passId);
}

/** @param {object|null|undefined} gameState @param {string} passId */
export function hasShopPricePass(gameState, passId) {
  const passes = gameState?.player?.runShopPricePasses;
  return Array.isArray(passes) && passes.includes(passId);
}

/** @param {object|null|undefined} gameState @returns {string[]} */
export function getOwnedShopPricePassIds(gameState) {
  const passes = gameState?.player?.runShopPricePasses;
  if (!Array.isArray(passes)) return [];
  return SHOP_PRICE_PASS_IDS.filter((id) => passes.includes(id));
}

/** @param {string} passId */
export function getShopPricePassDef(passId) {
  return CONFIG.SHOP_PRICE_PASSES?.[passId] || null;
}

/** True if a specialty milestone can grant this pass. */
export function isShopPricePassGrantedBySpecialty(passId) {
  if (!isShopPricePassType(passId)) return false;
  const byPath = CONFIG.SPECIALTY_MILESTONE_REWARDS || {};
  for (const levels of Object.values(byPath)) {
    if (!levels || typeof levels !== 'object') continue;
    for (const cfg of Object.values(levels)) {
      if (Array.isArray(cfg?.passes) && cfg.passes.includes(passId)) return true;
    }
  }
  return false;
}

/** True if an artifact-trader reward pool can grant this pass. */
export function isShopPricePassGrantedByTrader(passId) {
  if (!isShopPricePassType(passId)) return false;
  const pools = CONFIG.ARTIFACT_TRADER_REWARD_POOLS || {};
  for (const pool of Object.values(pools)) {
    if (!Array.isArray(pool)) continue;
    for (const row of pool) {
      const rewards = Array.isArray(row) ? row : row?.rewards;
      if (!Array.isArray(rewards)) continue;
      if (rewards.some((part) => part?.type === passId)) return true;
    }
  }
  return false;
}

/** Footer line for pass tooltips (wherever the pass is actually granted; never sold in shop). */
export function getShopPricePassAcquireHint(passId) {
  const specialty = isShopPricePassGrantedBySpecialty(passId);
  const trader = isShopPricePassGrantedByTrader(passId);
  if (specialty && trader) {
    return 'Acquired from the Artifact Trader and specialties — not sold in the shop';
  }
  if (specialty) {
    return 'Acquired from specialties — not sold in the shop';
  }
  if (trader) {
    return 'Acquired from the Artifact Trader — not sold in the shop';
  }
  return 'Not sold in the shop';
}

/**
 * Apply a shop price pass for the rest of the run.
 * Each pass freezes the current price of its shop items.
 * @param {object} gameState
 * @param {string} passId
 * @returns {boolean} false if already owned or unknown pass
 */
export function grantShopPricePass(gameState, passId) {
  if (!gameState?.player || !isShopPricePassType(passId) || hasShopPricePass(gameState, passId)) {
    return false;
  }
  const def = getShopPricePassDef(passId);
  if (!def) return false;

  if (!Array.isArray(gameState.player.runShopPricePasses)) {
    gameState.player.runShopPricePasses = [];
  }
  gameState.player.runShopPricePasses.push(passId);
  maybeRevealItem(gameState, passId);

  if (passId === 'repairs_pass') {
    gameState.player.towerRepairPriceLocked = getTowerRepairShopCost(
      gameState.player.towerRepairsPurchased || 0,
      gameState
    );
  } else if (passId === 'juice_pass') {
    gameState.player.townUpgradePriceLocked = getTownUpgradeShopCost(
      gameState.player.townHealthUpgradesPurchased || 0,
      gameState
    );
  } else if (passId === 'upgrade_pass') {
    gameState.player.upgradePlanPriceLocked = getUpgradePlanShopCost(
      gameState.player.upgradePlansPurchased || 0,
      gameState
    );
  } else if (passId === 'item_pass') {
    const shieldLocks = {};
    for (let lv = 1; lv <= 4; lv++) {
      shieldLocks[lv] = getShieldShopCost(lv, getShieldPurchasesForLevel(gameState, lv), gameState);
    }
    gameState.player.shieldPriceLockedByLevel = shieldLocks;
    gameState.player.shieldBundlePriceLocked = getShieldBundleShopCost(
      getTotalShieldUnitsPurchased(gameState),
      gameState
    );

    const bombLocks = {};
    const maxBombLv = getSuppressionBombMaxLevel();
    for (let lv = 1; lv <= maxBombLv; lv++) {
      bombLocks[lv] = getSuppressionBombShopCost(
        lv,
        getSuppressionBombPurchasesForLevel(gameState, lv),
        gameState
      );
    }
    gameState.player.suppressionBombPriceLockedByLevel = bombLocks;
    gameState.player.suppressionBundlePriceLocked = getSuppressionBundleShopCost(
      getTotalSuppressionBombUnitsPurchased(gameState),
      gameState
    );
  } else if (passId === 'powerup_pass') {
    const locks = {};
    const counts = {};
    const purchased = gameState.player.powerUpsPurchased || {};
    // Pass empty player so cost helper ignores any prior locks while we snapshot rates.
    const unlockGs = { player: {} };
    for (const powerUpId of Object.keys(CONFIG.POWER_UPS || {})) {
      const count = Math.max(0, Math.floor(Number(purchased[powerUpId]) || 0));
      counts[powerUpId] = count;
      locks[powerUpId] = getPermanentPowerUpShopPurchaseCost(powerUpId, count, unlockGs);
    }
    gameState.player.powerUpPriceLockedById = locks;
    gameState.player.powerUpPriceLockCountById = counts;
  } else if (passId === 'tower_pass') {
    const locks = {};
    for (const towerType of SHOP_TOWER_TYPES) {
      locks[towerType] = getTowerShopCost(
        towerType,
        getTowerPurchasesForType(gameState, towerType),
        gameState
      );
    }
    gameState.player.towerPriceLockedByType = locks;
  }

  const name = def.name || passId;
  const toast = `${name} acquired! Shop price locked for this run.`;
  gameState.notificationSystem?.showToast?.(toast, 3500, 'positive');
  return true;
}

/**
 * @param {object[]} bundle
 * @returns {string|null}
 */
export function getPassIdFromRewardBundle(bundle) {
  if (!Array.isArray(bundle)) return null;
  for (const part of bundle) {
    if (part?.type && isShopPricePassType(part.type)) return part.type;
  }
  return null;
}
