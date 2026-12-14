import { CONFIG, getTowerUnlockStatus, isTowerRepairShopUnlocked, getSuppressionBombMaxLevel, getShieldMaxLevel } from '../config.js';
import { isMetaItemUnlocked } from './metaProgression.js';

const MULTI_LEVEL_SHOP_TYPES = ['suppression_bomb', 'shield'];
const SHIELD_MAX_LEVEL = getShieldMaxLevel();
const SHOP_TOWER_TYPES = ['jet', 'spread', 'pulsing', 'rain', 'bomber', 'sentinel', 'perimeter', 'charge'];
const SHOP_ITEMS_CATEGORY_TYPES = [
  'town_health',
  'upgrade_token',
  'movement_token',
  'tower_repair',
  'tower_sellback',
  'parts_voucher',
  'token_voucher',
  'suppression_bundle',
  'hexelixir',
];

/**
 * Key used in player.seenShopItems — matches shop tile itemType (e.g. shield_1, powerup_fire_resistance).
 */
export function getShopSeenKey(itemType) {
  if (!itemType) return null;
  if (itemType.startsWith('powerup_')) {
    return itemType.replace('powerup_', '');
  }
  return itemType;
}

export function isShopItemSeen(gameState, itemType) {
  const key = getShopSeenKey(itemType);
  if (!key || !gameState?.player?.seenShopItems) return true;
  const seen = gameState.player.seenShopItems;
  if (seen.has(key)) return true;
  // Legacy saves: a single "shield" / "suppression_bomb" entry meant all levels were seen.
  for (const baseType of MULTI_LEVEL_SHOP_TYPES) {
    if (key.startsWith(`${baseType}_`) && seen.has(baseType)) return true;
  }
  return false;
}

export function markShopItemSeen(gameState, itemType) {
  const key = getShopSeenKey(itemType);
  if (!key || !gameState?.player?.seenShopItems) return false;
  if (gameState.player.seenShopItems.has(key)) return false;
  gameState.player.seenShopItems.add(key);
  return true;
}

/** Expand legacy whole-type seen keys into per-level keys after load. */
export function migrateSeenShopItems(gameState) {
  if (!gameState?.player?.seenShopItems) return;
  const seen = gameState.player.seenShopItems;
  const playerLevel = gameState.player?.level ?? 1;

  for (const type of MULTI_LEVEL_SHOP_TYPES) {
    if (!seen.has(type)) continue;
    const maxLevel = type === 'suppression_bomb' ? getSuppressionBombMaxLevel() : SHIELD_MAX_LEVEL;
    for (let level = 1; level <= maxLevel; level++) {
      const status = getTowerUnlockStatus(type, playerLevel, level, false);
      if (status.unlocked) {
        seen.add(`${type}_${level}`);
      }
    }
    seen.delete(type);
  }
}

function isPartsVoucherVisibleInShop(gameState) {
  return (
    isMetaItemUnlocked(gameState, 'tower_sellback') &&
    isMetaItemUnlocked(gameState, 'parts_voucher')
  );
}

function isShopItemsCategoryEntryVisible(gameState, itemType) {
  if (itemType === 'parts_voucher') return isPartsVoucherVisibleInShop(gameState);
  if (itemType === 'token_voucher') return isMetaItemUnlocked(gameState, 'token_voucher');
  if (itemType === 'tower_sellback') return isMetaItemUnlocked(gameState, 'tower_sellback');
  if (itemType === 'tower_repair') return true;
  if (itemType === 'suppression_bundle') {
    return isMetaItemUnlocked(gameState, itemType);
  }
  if (!isMetaItemUnlocked(gameState, itemType)) return false;
  return true;
}

function isUnlockedShopSlot(gameState, itemType, playerLevel, level = null) {
  if (itemType === 'tower_repair') return isTowerRepairShopUnlocked(gameState);
  if (level != null) {
    return getTowerUnlockStatus(itemType, playerLevel, level, false).unlocked;
  }
  if (itemType.startsWith('powerup_')) {
    const id = itemType.replace('powerup_', '');
    return getTowerUnlockStatus(id, playerLevel, null, false).unlocked;
  }
  return getTowerUnlockStatus(itemType, playerLevel, null, false).unlocked;
}

/**
 * Shop item types that are unlocked, visible in the items sub-tab, and not yet marked seen.
 * @returns {string[]}
 */
export function getUnseenVisibleShopItemSlots(gameState, playerLevel) {
  const slots = [];

  for (const itemType of SHOP_ITEMS_CATEGORY_TYPES) {
    if (!isShopItemsCategoryEntryVisible(gameState, itemType)) continue;
    const slotKey = itemType;
    if (isUnlockedShopSlot(gameState, slotKey, playerLevel) && !isShopItemSeen(gameState, slotKey)) {
      slots.push(slotKey);
    }
  }

  for (const itemType of MULTI_LEVEL_SHOP_TYPES) {
    const maxLevel = itemType === 'suppression_bomb' ? getSuppressionBombMaxLevel() : SHIELD_MAX_LEVEL;
    for (let level = 1; level <= maxLevel; level++) {
      // Per-level meta gate (e.g. suppression_bomb_4); levels without a meta entry stay unlocked.
      if (!isMetaItemUnlocked(gameState, `${itemType}_${level}`)) continue;
      const slotKey = `${itemType}_${level}`;
      if (isUnlockedShopSlot(gameState, itemType, playerLevel, level) && !isShopItemSeen(gameState, slotKey)) {
        slots.push(slotKey);
      }
    }
  }

  return slots;
}

export function countUnseenVisibleShopTowers(gameState, playerLevel) {
  let count = 0;
  for (const towerType of SHOP_TOWER_TYPES) {
    if (!isMetaItemUnlocked(gameState, towerType)) continue;
    if (!isUnlockedShopSlot(gameState, towerType, playerLevel)) continue;
    if (!isShopItemSeen(gameState, towerType)) count++;
  }
  return count;
}

export function countUnseenVisibleShopItemsCategory(gameState, playerLevel) {
  return getUnseenVisibleShopItemSlots(gameState, playerLevel).length;
}

export function countUnseenVisibleShopPowerups(gameState, playerLevel) {
  if (!CONFIG.POWER_UPS) return 0;
  let count = 0;
  Object.values(CONFIG.POWER_UPS).forEach((powerUp) => {
    if (!isMetaItemUnlocked(gameState, powerUp.id)) return;
    const slotKey = `powerup_${powerUp.id}`;
    if (!isUnlockedShopSlot(gameState, slotKey, playerLevel)) return;
    if (!isShopItemSeen(gameState, slotKey)) count++;
  });
  return count;
}

function shopHighlightKeyForProgressionType(configType, level = null) {
  if (configType === 'upgrade_plan') return 'upgrade_token';
  if (CONFIG.POWER_UPS?.[configType]) return `powerup_${configType}`;
  if (level != null && MULTI_LEVEL_SHOP_TYPES.includes(configType)) return `${configType}_${level}`;
  return configType;
}

function unlockStatusTypeForConfigType(configType) {
  return configType === 'upgrade_plan' ? 'upgrade_token' : configType;
}

function announcementKeyForSlot(configType, level = null) {
  const statusType = unlockStatusTypeForConfigType(configType);
  if (level != null && (statusType === 'suppression_bomb' || statusType === 'shield')) {
    return `${statusType}_${level}`;
  }
  return String(statusType);
}

function isShopDiscoverySlotVisible(gameState, configType, level = null) {
  if (configType === 'parts_voucher') return isPartsVoucherVisibleInShop(gameState);
  if (configType === 'token_voucher') return isMetaItemUnlocked(gameState, 'token_voucher');
  if (configType === 'tower_sellback') return isMetaItemUnlocked(gameState, 'tower_sellback');
  if (SHOP_TOWER_TYPES.includes(configType)) return isMetaItemUnlocked(gameState, configType);
  if (configType === 'suppression_bomb' || configType === 'shield') {
    const lv = level ?? 1;
    return isMetaItemUnlocked(gameState, `${configType}_${lv}`);
  }
  if (configType === 'suppression_bundle') return isMetaItemUnlocked(gameState, configType);
  if (CONFIG.POWER_UPS?.[configType]) return isMetaItemUnlocked(gameState, configType);
  return isMetaItemUnlocked(gameState, configType);
}

/**
 * Every shop slot that can unlock at a player level and should surface in level-up DISCOVERIES.
 * Built from {@link CONFIG.ITEM_UNLOCK_PROGRESSION} plus permanent power-ups only defined in {@link CONFIG.POWER_UPS}.
 * @returns {Array<{ configType: string, statusType: string, discoveryType: string, level: number|null, shopHighlightKey: string, announcementKey: string }>}
 */
export function getShopLevelGatedDiscoverySlots() {
  const slots = [];
  const progressionTypes = new Set();
  for (const entry of CONFIG.ITEM_UNLOCK_PROGRESSION || []) {
    const configType = entry?.type;
    if (!configType) continue;
    progressionTypes.add(configType);
    const unlockLevel = Number(entry.unlockLevel) || 0;
    if (unlockLevel <= 0) continue;
    const level = entry.level ?? null;
    slots.push({
      configType,
      statusType: unlockStatusTypeForConfigType(configType),
      discoveryType: configType,
      level,
      shopHighlightKey: shopHighlightKeyForProgressionType(configType, level),
      announcementKey: announcementKeyForSlot(configType, level),
    });
  }
  for (const powerUp of Object.values(CONFIG.POWER_UPS || {})) {
    if (progressionTypes.has(powerUp.id)) continue;
    const unlockLevel = Number(powerUp.unlockLevel) || 0;
    if (unlockLevel <= 0) continue;
    slots.push({
      configType: powerUp.id,
      statusType: powerUp.id,
      discoveryType: powerUp.id,
      level: null,
      shopHighlightKey: `powerup_${powerUp.id}`,
      announcementKey: powerUp.id,
    });
  }
  return slots;
}

/**
 * Detect shop items that just unlocked or were missed between two player levels.
 * Mutates seen/highlight state; does not mark {@link gameState.player.announcedUnlocks} (callers own that).
 * @param {object} gameState
 * @param {number} previousLevel
 * @param {number} newLevel
 * @param {{ isAnnounced?: (announcementKey: string) => boolean, markAnnounced?: (announcementKey: string) => void, toast?: (message: string) => void, getItemDisplayName?: (discoveryType: string, level?: number|null) => string }} [hooks]
 * @returns {Array<{ towerType: string, unlockLevel: number, level?: number|null }>}
 */
export function detectShopUnlockTransitions(gameState, previousLevel, newLevel, hooks = {}) {
  const newlyUnlocked = [];
  if (!gameState?.player) return newlyUnlocked;
  if (!gameState.player.newlyUnlockedItems) {
    gameState.player.newlyUnlockedItems = new Set();
  }
  const isAnnounced = hooks.isAnnounced || (() => false);
  const markAnnounced = hooks.markAnnounced || null;
  const toast = hooks.toast || null;
  const getItemDisplayName = hooks.getItemDisplayName || ((t) => t);

  for (const slot of getShopLevelGatedDiscoverySlots()) {
    if (!isShopDiscoverySlotVisible(gameState, slot.configType, slot.level)) continue;

    const { statusType, discoveryType, level, shopHighlightKey, announcementKey } = slot;
    const currentStatus = getTowerUnlockStatus(statusType, newLevel, level, false);
    if (!currentStatus.unlocked) continue;

    const previousStatus = getTowerUnlockStatus(statusType, previousLevel, level, false);
    const wasAlreadySeen = isShopItemSeen(gameState, shopHighlightKey);
    const justUnlocked = !previousStatus.unlocked && currentStatus.unlocked;
    const wasMissed =
      currentStatus.unlocked
      && !wasAlreadySeen
      && currentStatus.unlockLevel <= newLevel
      && previousStatus.unlocked;

    if (!justUnlocked && !wasMissed) continue;

    gameState.player.seenShopItems.delete(shopHighlightKey);
    if (level != null) {
      gameState.player.seenShopItems.delete(statusType);
    }
    gameState.player.newlyUnlockedItems.add(shopHighlightKey);

    if (justUnlocked && !isAnnounced(announcementKey)) {
      if (markAnnounced) markAnnounced(announcementKey);
      newlyUnlocked.push({
        towerType: discoveryType,
        unlockLevel: currentStatus.unlockLevel,
        level,
      });
      if (toast) {
        toast(`${getItemDisplayName(discoveryType, level)} unlocked in the shop!`);
      }
    }
  }

  return newlyUnlocked;
}

/**
 * Seed player.announcedUnlocks with every discoverable item already unlocked at the
 * current player level. Used for legacy saves that predate announcedUnlocks so wave-end
 * unlock fallbacks cannot resurrect old discovery modals.
 * @param {object} gameState
 */
export function seedAnnouncedUnlocksFromPlayerLevel(gameState) {
  if (!gameState?.player) return;
  if (!gameState.player.announcedUnlocks) {
    gameState.player.announcedUnlocks = new Set();
  }
  const set = gameState.player.announcedUnlocks;
  const playerLevel = gameState.player.level ?? 1;

  for (const slot of getShopLevelGatedDiscoverySlots()) {
    if (!isShopDiscoverySlotVisible(gameState, slot.configType, slot.level)) continue;
    const status = getTowerUnlockStatus(slot.statusType, playerLevel, slot.level, false);
    if (status.unlocked) {
      set.add(slot.announcementKey);
    }
  }
}

/** Restore transient highlight set after load (newlyUnlockedItems is not persisted). */
export function syncNewlyUnlockedFromSeen(gameState) {
  if (!gameState?.player) return;
  const set = new Set();
  const playerLevel = gameState.player.level ?? 1;

  getUnseenVisibleShopItemSlots(gameState, playerLevel).forEach((key) => set.add(key));

  for (const towerType of SHOP_TOWER_TYPES) {
    if (!isMetaItemUnlocked(gameState, towerType)) continue;
    if (!isUnlockedShopSlot(gameState, towerType, playerLevel)) continue;
    if (!isShopItemSeen(gameState, towerType)) set.add(towerType);
  }

  if (CONFIG.POWER_UPS) {
    Object.values(CONFIG.POWER_UPS).forEach((powerUp) => {
      if (!isMetaItemUnlocked(gameState, powerUp.id)) return;
      const slotKey = `powerup_${powerUp.id}`;
      if (!isUnlockedShopSlot(gameState, slotKey, playerLevel)) return;
      if (!isShopItemSeen(gameState, slotKey)) set.add(slotKey);
    });
  }

  gameState.player.newlyUnlockedItems = set;
}

export function isShopItemHighlightedAsNew(gameState, itemType, isUnlocked) {
  if (!itemType || !isUnlocked) return false;
  return !isShopItemSeen(gameState, itemType);
}

export function markAllVisibleUnlockedShopItemsAsSeen(gameState) {
  if (!gameState?.player?.seenShopItems) return;
  const playerLevel = gameState.player.level ?? 1;

  getUnseenVisibleShopItemSlots(gameState, playerLevel).forEach((key) => {
    gameState.player.seenShopItems.add(key);
  });

  for (const towerType of SHOP_TOWER_TYPES) {
    if (!isMetaItemUnlocked(gameState, towerType)) continue;
    if (!isUnlockedShopSlot(gameState, towerType, playerLevel)) continue;
    gameState.player.seenShopItems.add(towerType);
  }

  if (CONFIG.POWER_UPS) {
    Object.values(CONFIG.POWER_UPS).forEach((powerUp) => {
      if (!isMetaItemUnlocked(gameState, powerUp.id)) return;
      const slotKey = `powerup_${powerUp.id}`;
      if (!isUnlockedShopSlot(gameState, slotKey, playerLevel)) return;
      gameState.player.seenShopItems.add(getShopSeenKey(slotKey));
    });
  }

  if (gameState.player.newlyUnlockedItems) {
    gameState.player.newlyUnlockedItems.clear();
  }
}
