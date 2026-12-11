import {
  CONFIG,
  clampSuppressionBombLevel,
  getTowerUnlockStatus,
  isTowerRepairShopUnlocked,
  isWaterTankDropPoolType,
  isWaterTankTypeAvailable,
} from '../config.js';
import { isMetaItemUnlocked } from './metaProgression.js';
import { isShopPricePassType } from './shopPricePasses.js';
import { rngLoot } from './rng.js';

/** Permanent power-up IDs whose shop progression key differs from POWER_UPS id */
const POWER_UP_ID_TO_UNLOCK_TYPE = {
  temp_power_up_spawn_boost: 'power_up_magnet',
};

export function getShopUnlockTypeForPowerUpId(powerUpId) {
  return POWER_UP_ID_TO_UNLOCK_TYPE[powerUpId] || powerUpId;
}

function waveActiveForShopGate(gameState) {
  return !!(gameState?.wave?.isActive);
}

/**
 * True if at least one temp pickup could spawn from mystery temp_power_up rows
 * (wave group + meta + shop level rules).
 */
export function hasUnlockedTempPowerUpForMystery(gameState) {
  const currentWaveGroup = gameState?.waveSystem?.currentWaveGroup || 1;
  const playerLevel = Math.max(1, Math.floor(Number(gameState?.player?.level) || 1));
  const wa = waveActiveForShopGate(gameState);
  return Object.values(CONFIG.TEMP_POWER_UP_ITEMS || {}).some((item) => {
    const wg = item.availableAtWaveGroup || 999;
    return (
      currentWaveGroup >= wg &&
      isMetaItemUnlocked(gameState, item.id) &&
      getTowerUnlockStatus(item.id, playerLevel, null, wa).unlocked
    );
  });
}

/** Shop tower types that can drop from `random_tower` vault rewards. */
const SHOP_TOWER_TYPES = ['jet', 'spread', 'pulsing', 'rain', 'bomber', 'sentinel', 'perimeter', 'charge'];
const TOWER_MAX_UPGRADE_LEVEL = 4;

function isShopTowerUnlockedInRun(gameState, towerType) {
  if (!towerType) return false;
  if (!isMetaItemUnlocked(gameState, towerType)) return false;
  const playerLevel = Math.max(1, Math.floor(Number(gameState?.player?.level) || 1));
  const wa = waveActiveForShopGate(gameState);
  return getTowerUnlockStatus(towerType, playerLevel, null, wa).unlocked;
}

/** True if at least one shop tower is currently unlocked. */
export function hasUnlockedTowerForReward(gameState) {
  return SHOP_TOWER_TYPES.some((towerType) => isShopTowerUnlockedInRun(gameState, towerType));
}

/** Random currently-unlocked shop tower type, or null. */
export function pickRandomUnlockedTowerType(gameState) {
  const types = SHOP_TOWER_TYPES.filter((towerType) => isShopTowerUnlockedInRun(gameState, towerType));
  if (!types.length) return null;
  return rngLoot().pick(types);
}

/**
 * Shop tower id from a pool row such as `jet_tower` or `jet`.
 * `random_tower` is not a specific tower.
 * @param {{ type?: string }|null|undefined} row
 * @returns {string|null}
 */
export function specificTowerTypeFromRewardRow(row) {
  const t = row?.type;
  if (typeof t !== 'string' || !t || t === 'random_tower') return null;
  const base = t.endsWith('_tower') ? t.slice(0, -'_tower'.length) : t;
  return SHOP_TOWER_TYPES.includes(base) ? base : null;
}

/**
 * Tower type this reward row should spawn, or null if it is not a tower row or the tower is locked.
 * @param {object} gameState
 * @param {{ type?: string }|null|undefined} row
 * @returns {string|null}
 */
export function resolveRewardPoolTowerType(gameState, row) {
  const specific = specificTowerTypeFromRewardRow(row);
  if (specific) return isShopTowerUnlockedInRun(gameState, specific) ? specific : null;
  if (row?.type === 'random_tower') return pickRandomUnlockedTowerType(gameState);
  return null;
}

/**
 * Roll how many real upgrades a vault tower has, then assign each one at random
 * to Speed/Range or Power. Level 1 is the base (zero upgrades). One upgrade on a
 * track raises it by 1, so two power upgrades is power level 3, and one on each
 * track is range 2 / power 2. Each track stops at level 4 (three upgrades). A
 * later upgrade on a full track goes to the other track so the rolled count is
 * kept. Six is the ceiling (3 + 3).
 * @param {number} minUpgrades
 * @param {number} maxUpgrades
 * @returns {{ rangeLevel: number, powerLevel: number }}
 */
export function rollRandomTowerUpgradeLevels(minUpgrades, maxUpgrades) {
  const maxPerTrack = TOWER_MAX_UPGRADE_LEVEL - 1;
  const maxTotal = maxPerTrack * 2;
  let minU = Math.max(0, Math.floor(Number(minUpgrades) || 0));
  let maxU = Math.max(minU, Math.floor(Number(maxUpgrades) || minU));
  minU = Math.min(minU, maxTotal);
  maxU = Math.min(maxU, maxTotal);
  const count = rngLoot().intRange(minU, maxU);

  let rangeUpgrades = 0;
  let powerUpgrades = 0;
  for (let i = 0; i < count; i++) {
    const open = [];
    if (rangeUpgrades < maxPerTrack) open.push('range');
    if (powerUpgrades < maxPerTrack) open.push('power');
    if (!open.length) break;
    const track = open.length === 1 ? open[0] : rngLoot().pick(open);
    if (track === 'range') rangeUpgrades += 1;
    else powerUpgrades += 1;
  }

  return {
    rangeLevel: 1 + rangeUpgrades,
    powerLevel: 1 + powerUpgrades,
  };
}

/** True if at least one permanent power-up can spawn from a mystery reward row. */
export function hasUnlockedPermanentPowerUpForMystery(gameState) {
  return Object.keys(CONFIG.POWER_UPS || {}).some((powerUpId) =>
    isWeightedRewardUnlockedInRun(gameState, { type: 'permanent_power_up', powerUpId })
  );
}

/** Random shop-unlocked permanent power-up id, or null if none are available. */
export function pickRandomUnlockedPermanentPowerUpId(gameState) {
  const ids = Object.keys(CONFIG.POWER_UPS || {}).filter((powerUpId) =>
    isWeightedRewardUnlockedInRun(gameState, { type: 'permanent_power_up', powerUpId })
  );
  if (!ids.length) return null;
  return rngLoot().pick(ids);
}

/**
 * True if a random artifact could spawn from an `artifact_random` pool row:
 * meta "Artifacts" unlocked and at least one {@link CONFIG.ARTIFACTS} not owned and not already on the map.
 */
export function hasUnlockedArtifactForMystery(gameState) {
  if (!isMetaItemUnlocked(gameState, 'artifacts')) return false;
  const owned = new Set(gameState?.player?.inventory?.collectedArtifactIds || []);
  let onMap = new Set();
  if (gameState?.artifactSystem?.getArtifactIdsOnMap) {
    onMap = gameState.artifactSystem.getArtifactIdsOnMap();
  }
  return (CONFIG.ARTIFACTS || []).some((def) => def?.id && !owned.has(def.id) && !onMap.has(def.id));
}

/**
 * Weighted pool row (mystery drop, burning vault, etc.) — unlocked for this run / wave moment.
 */
export function isWeightedRewardUnlockedInRun(gameState, row) {
  if (!row || !row.type) return false;
  const playerLevel = Math.max(1, Math.floor(Number(gameState?.player?.level) || 1));
  const wa = waveActiveForShopGate(gameState);
  const t = row.type;

  if (t === 'currency' || t === 'money' || t === 'xp') return true;
  if (isWaterTankDropPoolType(t)) {
    return isWaterTankTypeAvailable(t, gameState);
  }

  if (t === 'shield') {
    const lv = row.level != null ? Number(row.level) : null;
    if (lv != null && Number.isFinite(lv)) {
      return getTowerUnlockStatus('shield', playerLevel, lv, wa).unlocked;
    }
    return getTowerUnlockStatus('shield', playerLevel, null, wa).unlocked;
  }

  if (t === 'suppression_bomb') {
    const lv =
      row.level != null && Number.isFinite(Number(row.level))
        ? clampSuppressionBombLevel(row.level)
        : 1;
    if (!isMetaItemUnlocked(gameState, `suppression_bomb_${lv}`)) return false;
    return getTowerUnlockStatus('suppression_bomb', playerLevel, lv, wa).unlocked;
  }

  if (t === 'suppression_bundle') {
    return (
      isMetaItemUnlocked(gameState, 'suppression_bundle')
      && getTowerUnlockStatus('suppression_bundle', playerLevel, null, wa).unlocked
    );
  }

  if (t === 'upgrade_plan' || t === 'upgrade_plans') {
    return getTowerUnlockStatus('upgrade_token', playerLevel, null, wa).unlocked;
  }

  if (t === 'movement_token') {
    return getTowerUnlockStatus('movement_token', playerLevel, null, wa).unlocked;
  }

  if (t === 'tree_juice') {
    return getTowerUnlockStatus('town_health', playerLevel, null, wa).unlocked;
  }

  if (t === 'permanent_power_up') {
    const id = row.powerUpId;
    if (!id) return false;
    if (!isMetaItemUnlocked(gameState, id)) return false;
    const unlockType = getShopUnlockTypeForPowerUpId(id);
    return getTowerUnlockStatus(unlockType, playerLevel, null, wa).unlocked;
  }

  if (t === 'temp_power_up' || t === 'temp_power_up_cluster') {
    return hasUnlockedTempPowerUpForMystery(gameState);
  }

  if (t === 'water_item_cluster') {
    return Object.keys(CONFIG.WATER_TANK_TYPES || {}).some((id) => isWaterTankTypeAvailable(id, gameState));
  }

  if (t === 'permanent_power_up_random') {
    return hasUnlockedPermanentPowerUpForMystery(gameState);
  }

  if (t === 'artifact_random') {
    return hasUnlockedArtifactForMystery(gameState);
  }

  if (t === 'random_tower') {
    return hasUnlockedTowerForReward(gameState);
  }

  const specificTower = specificTowerTypeFromRewardRow(row);
  if (specificTower) return isShopTowerUnlockedInRun(gameState, specificTower);
  if (t.endsWith('_tower')) return false;

  if (t === 'supercharger' || t === 'superchargers') {
    return isMetaItemUnlocked(gameState, 'supercharger');
  }

  if (t === 'repair_supplies' || t === 'tower_repair') {
    return isTowerRepairShopUnlocked(gameState);
  }

  if (t === 'parts_voucher') {
    return isMetaItemUnlocked(gameState, 'parts_voucher');
  }

  if (t === 'token_voucher') {
    return isMetaItemUnlocked(gameState, 'token_voucher');
  }

  if (t === 'sixagon') {
    return isMetaItemUnlocked(gameState, 'sixagon');
  }

  if (t === 'specialty_plans' || t === 'specialty_plan') {
    return isMetaItemUnlocked(gameState, 'specialty_plans');
  }

  if (t === 'artifact') {
    return isMetaItemUnlocked(gameState, 'artifacts');
  }

  if (isShopPricePassType(t)) {
    return isMetaItemUnlocked(gameState, 'artifacts');
  }

  return false;
}

export function filterWeightedRewardPool(gameState, pool) {
  return (pool || []).filter((row) => isWeightedRewardUnlockedInRun(gameState, row));
}

function isSuperchargerRewardType(type) {
  return type === 'supercharger' || type === 'superchargers';
}

/** @param {object} part */
function rewardPartMergeKey(part) {
  if (!part?.type) return null;
  if (isShopPricePassType(part.type)) return `pass:${part.type}`;
  if (part.type === 'shield' || part.type === 'suppression_bomb') {
    return `${part.type}:${part.level || 1}`;
  }
  if (part.type === 'permanent_power_up') return `${part.type}:${part.powerUpId || ''}`;
  if (isSuperchargerRewardType(part.type)) return 'supercharger';
  if (part.type === 'specialty_plans' || part.type === 'specialty_plan') return 'specialty_plans';
  if (part.type === 'repair_supplies' || part.type === 'tower_repair') return 'repair_supplies';
  return part.type;
}

/** @param {object[]} bundle @param {object} part */
function mergeRewardPartIntoBundle(bundle, part) {
  if (!part?.type) return;
  if (isShopPricePassType(part.type)) {
    bundle.push({ ...part });
    return;
  }
  const key = rewardPartMergeKey(part);
  const existing = bundle.find((p) => rewardPartMergeKey(p) === key);
  if (!existing) {
    const count = part.count != null && part.count > 0 ? Math.floor(part.count) : 1;
    bundle.push({ ...part, count });
    return;
  }
  if (part.type === 'currency' || existing.type === 'currency') {
    const sum = (x) => (Number(x.amount) || 0) * (x.count > 0 ? Math.floor(x.count) : 1);
    existing.amount = sum(existing) + sum(part);
    existing.count = 1;
    return;
  }
  const a = existing.count > 0 ? Math.floor(existing.count) : 1;
  const b = part.count != null && part.count > 0 ? Math.floor(part.count) : 1;
  existing.count = a + b;
}

/**
 * War Council accolade rewards — meta progression only, not run player-level shop unlocks.
 * @param {object|null} gameState
 * @param {{ type?: string, powerUpId?: string, level?: number }} row
 */
export function isAccoladeRewardPartUnlocked(gameState, row) {
  if (!row?.type) return false;
  const t = row.type;

  if (t === 'currency' || t === 'money' || t === 'xp') return true;
  if (isWaterTankDropPoolType(t)) {
    return isWaterTankTypeAvailable(t, gameState);
  }

  if (t === 'shield') {
    return isMetaItemUnlocked(gameState, 'shield');
  }

  if (t === 'suppression_bomb') {
    const lv =
      row.level != null && Number.isFinite(Number(row.level))
        ? clampSuppressionBombLevel(row.level)
        : 1;
    return isMetaItemUnlocked(gameState, `suppression_bomb_${lv}`);
  }

  if (t === 'suppression_bundle') {
    return isMetaItemUnlocked(gameState, 'suppression_bundle');
  }

  if (t === 'upgrade_plan' || t === 'upgrade_plans') {
    return isMetaItemUnlocked(gameState, 'upgrade_token');
  }

  if (t === 'movement_token') {
    return isMetaItemUnlocked(gameState, 'movement_token');
  }

  if (t === 'tree_juice') {
    return isMetaItemUnlocked(gameState, 'town_health');
  }

  if (t === 'permanent_power_up') {
    const id = row.powerUpId;
    if (!id) return false;
    return isMetaItemUnlocked(gameState, id);
  }

  if (t === 'temp_power_up' || t === 'temp_power_up_cluster') {
    return hasUnlockedTempPowerUpForMystery(gameState);
  }

  if (t === 'water_item_cluster') {
    return Object.keys(CONFIG.WATER_TANK_TYPES || {}).some((id) => isWaterTankTypeAvailable(id, gameState));
  }

  if (t === 'permanent_power_up_random') {
    return hasUnlockedPermanentPowerUpForAccoladeMystery(gameState);
  }

  if (t === 'artifact_random') {
    return hasUnlockedArtifactForMystery(gameState);
  }

  if (t === 'random_tower') {
    return SHOP_TOWER_TYPES.some((towerType) => isMetaItemUnlocked(gameState, towerType));
  }

  const specificTower = specificTowerTypeFromRewardRow(row);
  if (specificTower) {
    return (
      isMetaItemUnlocked(gameState, specificTower)
      || isMetaItemUnlocked(gameState, `${specificTower}_tower`)
    );
  }
  if (t.endsWith('_tower')) return false;

  if (t === 'supercharger' || t === 'superchargers') {
    return isMetaItemUnlocked(gameState, 'supercharger');
  }

  if (t === 'repair_supplies' || t === 'tower_repair') {
    return isMetaItemUnlocked(gameState, 'tower_repair');
  }

  if (t === 'parts_voucher') return isMetaItemUnlocked(gameState, 'parts_voucher');
  if (t === 'token_voucher') return isMetaItemUnlocked(gameState, 'token_voucher');
  if (t === 'sixagon') return isMetaItemUnlocked(gameState, 'sixagon');
  if (t === 'specialty_plans' || t === 'specialty_plan') {
    return isMetaItemUnlocked(gameState, 'specialty_plans');
  }
  if (t === 'artifact') return isMetaItemUnlocked(gameState, 'artifacts');
  if (isShopPricePassType(t)) return isMetaItemUnlocked(gameState, 'artifacts');

  return isMetaItemUnlocked(gameState, t);
}

/** @param {object|null} gameState */
export function hasUnlockedPermanentPowerUpForAccoladeMystery(gameState) {
  return Object.keys(CONFIG.POWER_UPS || {}).some((powerUpId) =>
    isAccoladeRewardPartUnlocked(gameState, { type: 'permanent_power_up', powerUpId })
  );
}

function pickRandomAccoladePermanentPowerUpId(gameState) {
  const ids = Object.keys(CONFIG.POWER_UPS || {}).filter((powerUpId) =>
    isAccoladeRewardPartUnlocked(gameState, { type: 'permanent_power_up', powerUpId })
  );
  if (!ids.length) return null;
  return rngLoot().pick(ids);
}

/**
 * Build accolade bundle parts for display / grants — all meta-eligible parts kept.
 * @param {object|null} gameState
 * @param {object[]} bundle
 * @returns {object[]}
 */
export function filterAccoladeRewardBundleParts(gameState, bundle) {
  const out = [];
  for (const part of Array.isArray(bundle) ? bundle : []) {
    if (!part?.type) continue;
    if (part.type === 'permanent_power_up_random') {
      if (!hasUnlockedPermanentPowerUpForAccoladeMystery(gameState)) continue;
      const rolls = part.count != null && part.count > 0 ? Math.floor(part.count) : 1;
      for (let i = 0; i < rolls; i++) {
        const powerUpId = pickRandomAccoladePermanentPowerUpId(gameState);
        if (!powerUpId) continue;
        mergeRewardPartIntoBundle(out, { type: 'permanent_power_up', powerUpId, count: 1 });
      }
      continue;
    }
    if (!isAccoladeRewardPartUnlocked(gameState, part)) continue;
    mergeRewardPartIntoBundle(out, { ...part });
  }
  return out;
}

/**
 * Resolve one bundle part and drop it when meta/run gates fail.
 * `permanent_power_up_random` is expanded in {@link filterRewardBundleParts}.
 * @param {object|null} gameState
 * @param {object} part
 * @param {{ ignoreUnlockGates?: boolean }} [options]
 * @returns {object|null}
 */
export function resolveRewardBundlePart(gameState, part, options = {}) {
  if (!part?.type) return null;
  if (part.type === 'permanent_power_up_random') return null;
  if (!options.ignoreUnlockGates && !isWeightedRewardUnlockedInRun(gameState, part)) return null;
  return { ...part };
}

/**
 * Reward bundles (dungeon, artifact trader, etc.) — only unlocked parts.
 * Mystery permanent power-ups roll once per count and merge identical types.
 * @param {object|null} gameState
 * @param {object[]} bundle
 * @param {{ ignoreUnlockGates?: boolean }} [options]
 * @returns {object[]}
 */
export function filterRewardBundleParts(gameState, bundle, options = {}) {
  const out = [];
  for (const part of Array.isArray(bundle) ? bundle : []) {
    if (!part?.type) continue;
    if (part.type === 'permanent_power_up_random') {
      if (!hasUnlockedPermanentPowerUpForMystery(gameState)) continue;
      const rolls = part.count != null && part.count > 0 ? Math.floor(part.count) : 1;
      for (let i = 0; i < rolls; i++) {
        const powerUpId = pickRandomUnlockedPermanentPowerUpId(gameState);
        if (!powerUpId) continue;
        mergeRewardPartIntoBundle(out, { type: 'permanent_power_up', powerUpId, count: 1 });
      }
      continue;
    }
    const resolved = resolveRewardBundlePart(gameState, part, options);
    if (resolved) mergeRewardPartIntoBundle(out, resolved);
  }
  return out;
}

/** `{ weight, rewards: [...] }` row is eligible when at least one part survives filtering. */
export function isWeightedRewardBundlePoolRowEligible(gameState, row) {
  const rewards = Array.isArray(row?.rewards) ? row.rewards : null;
  if (!rewards?.length) return false;
  return filterRewardBundleParts(gameState, rewards).length > 0;
}

/** Dungeon / artifact-trader style pools: array of weighted bundle rows. */
export function filterWeightedRewardBundlePool(gameState, pool) {
  return (pool || []).filter((row) => isWeightedRewardBundlePoolRowEligible(gameState, row));
}
