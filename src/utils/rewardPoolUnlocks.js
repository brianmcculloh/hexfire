import {
  CONFIG,
  clampSuppressionBombLevel,
  getTowerUnlockStatus,
  isTowerRepairShopUnlocked,
  isWaterTankDropPoolType,
  isWaterTankTypeAvailableAtWaveGroup,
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
    const wg = gameState?.waveSystem?.currentWaveGroup ?? gameState?.wave?.currentGroup ?? 1;
    return isWaterTankTypeAvailableAtWaveGroup(t, wg);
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
    const wg = gameState?.waveSystem?.currentWaveGroup ?? gameState?.wave?.currentGroup ?? 1;
    return Object.keys(CONFIG.WATER_TANK_TYPES || {}).some((id) => isWaterTankTypeAvailableAtWaveGroup(id, wg));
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

/**
 * Resolve one bundle part (expands random rows) and drop it when meta/run gates fail.
 * @param {object|null} gameState
 * @param {object} part
 * @returns {object|null}
 */
export function resolveRewardBundlePart(gameState, part) {
  if (!part?.type) return null;
  if (part.type === 'permanent_power_up_random') {
    const powerUpId = pickRandomUnlockedPermanentPowerUpId(gameState);
    if (!powerUpId) return null;
    return {
      type: 'permanent_power_up',
      powerUpId,
      count: part.count != null && part.count > 0 ? Math.floor(part.count) : 1,
    };
  }
  if (!isWeightedRewardUnlockedInRun(gameState, part)) return null;
  return { ...part };
}

/**
 * Reward bundles (dungeon, artifact trader, etc.) — only unlocked parts.
 * @param {object|null} gameState
 * @param {object[]} bundle
 * @returns {object[]}
 */
export function filterRewardBundleParts(gameState, bundle) {
  const out = [];
  for (const part of Array.isArray(bundle) ? bundle : []) {
    const resolved = resolveRewardBundlePart(gameState, part);
    if (resolved) out.push(resolved);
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
