// Currency Item System - Manages currency items that spawn from mystery boxes

import { CONFIG, getFireTypeConfig, addPlayerScore, getPowerUpMultiplier, resolveWaterTankTypeIdFromPoolRow, getWeightedRewardPoolEntryWeight, getHeroPowerFireDamageResistanceMultiplier, getSuppressionBombTotalUses, clampSuppressionBombLevel, getSuppressionBombMaxLevel, applyCurrencyGainBonuses, getShieldItemSpriteFilename, clampShieldLevel } from '../config.js';
import { getNeighbors } from '../utils/hexMath.js';
import { filterWeightedRewardPool, isWeightedRewardUnlockedInRun } from '../utils/rewardPoolUnlocks.js';
import { grantTreeJuice } from '../utils/treeJuiceUI.js';
import { maybeRevealItem } from '../utils/itemReveal.js';
import { isImmuneToActiveWaterHit, markSpawnedDuringWaterHit } from '../utils/waterHitPass.js';
import { rngLoot } from '../utils/rng.js';

let currencyItemIdCounter = 0;

/**
 * Burning-vault multi rewards arc from the vault onto their hex.
 * A single vault reward leaves this unset and drops on the vault hex.
 * @param {{ fromQ?: number, fromR?: number, delayMs?: number, durationMs?: number, spin?: number }|null|undefined} spec
 */
function vaultThrowSpecFromOptions(spec) {
  if (!spec || !Number.isFinite(spec.fromQ) || !Number.isFinite(spec.fromR)) return undefined;
  return {
    fromQ: spec.fromQ,
    fromR: spec.fromR,
    startMs: typeof performance !== 'undefined' ? performance.now() : 0,
    delayMs: Math.max(0, Number(spec.delayMs) || 0),
    durationMs: Math.max(160, Number(spec.durationMs) || 420),
    spin: Number.isFinite(spec.spin) ? spec.spin : 1,
  };
}

/** Damped hops after a hero toss lands. Amplitudes are world pixels. */
const HERO_TOSS_BOUNCE_MS = [200, 160, 120];
const HERO_TOSS_BOUNCE_AMPS = [28, 13, 5];
/** Total ms of post-land bounces for {@link heroThrowSpecFromOptions} arcs. */
export const HERO_TOSS_BOUNCE_TOTAL_MS = HERO_TOSS_BOUNCE_MS.reduce((sum, ms) => sum + ms, 0);

/**
 * Arc from a screen-fixed hero portrait (stored as world pixels) onto a hex.
 * @param {{ fromX?: number, fromY?: number, durationMs?: number, spin?: number }|null|undefined} spec
 */
export function heroThrowSpecFromOptions(spec) {
  if (!spec || !Number.isFinite(spec.fromX) || !Number.isFinite(spec.fromY)) return undefined;
  return {
    fromX: spec.fromX,
    fromY: spec.fromY,
    startMs: typeof performance !== 'undefined' ? performance.now() : 0,
    delayMs: Math.max(0, Number(spec.delayMs) || 0),
    durationMs: Math.max(520, Number(spec.durationMs) || 900),
    spin: Number.isFinite(spec.spin) ? spec.spin : 1,
    bounceDurationsMs: HERO_TOSS_BOUNCE_MS,
    bounceAmpsPx: HERO_TOSS_BOUNCE_AMPS,
  };
}

/** True while a hero-tossed pickup is still in the air or bouncing on its hex. */
export function isHeroThrowInFlight(item, now = typeof performance !== 'undefined' ? performance.now() : 0) {
  const flight = item?.heroThrow;
  if (!flight || !Number.isFinite(flight.startMs)) return false;
  const bounceMs = (flight.bounceDurationsMs || []).reduce((sum, ms) => sum + ms, 0);
  const delayMs = Math.max(0, Number(flight.delayMs) || 0);
  return now < flight.startMs + delayMs + (Number(flight.durationMs) || 0) + bounceMs;
}

/** Auto-shield / auto-suppression toss settles: dense layering without hammering identical timestamps. */
export const AUTO_TOSS_SETTLE_SFX_OPTIONS = Object.freeze({
  dedupeMs: 8,
  maxConcurrent: 40,
});

/**
 * When a hero toss finishes (arc + bounces), matching map/inventory toss visuals.
 * @param {string} sfxId - AudioManager key
 * @param {{ heroThrow?: object }} throwHost
 * @param {object} [soundOptions]
 * @param {number} [extraDelayMs=0] - Spreads simultaneous lands (e.g. stagger index × 6).
 */
export function scheduleHeroThrowSettledSfx(sfxId, throwHost, soundOptions = {}, extraDelayMs = 0) {
  const flight = throwHost?.heroThrow;
  if (!flight || !Number.isFinite(flight.startMs)) return;
  const delayMs = Math.max(0, Number(flight.delayMs) || 0);
  const durationMs = Math.max(520, Number(flight.durationMs) || 900);
  const bounceMs = (flight.bounceDurationsMs || []).reduce((sum, ms) => sum + ms, 0);
  const settleAt = flight.startMs + delayMs + durationMs + bounceMs;
  const jitter = Math.max(0, Number(extraDelayMs) || 0);
  const wait =
    Math.max(0, settleAt - (typeof performance !== 'undefined' ? performance.now() : 0)) + jitter;

  const play = () => {
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX(sfxId, soundOptions);
    }
  };

  if (wait <= 0) play();
  else setTimeout(play, wait);
}

/**
 * Hex eligible for items dropped when a mystery box opens.
 * Paths and burning hexes are allowed; blocked by towers, spawners, and existing map items.
 * @param {object|null|undefined} hex
 * @returns {boolean}
 */
export function isValidMysteryDropHex(hex, options = {}) {
  if (!hex) return false;
  // Paths and the grove are allowed. Block only towers, spawners, and hexes that already hold a spawned item.
  if (hex.hasTower || hex.hasFireSpawner) return false;
  if (
    hex.hasWaterTank ||
    hex.hasTempPowerUpItem ||
    hex.hasHexalonSample || hex.pendingHexalonSample ||
    (hex.hasMysteryItem && !options.ignoreMysteryItem) ||
    hex.hasCurrencyItem ||
    hex.hasBurningVault ||
    hex.hasDungeonEntrance ||
    hex.hasArtifactItem ||
    hex.hasDigSite ||
    hex.hasSuppressionBomb ||
    hex.hasSixagon
  ) {
    return false;
  }
  return true;
}

/** Sprite shown when a map currency pickup is collected (floating fade, not mystery-box open). */
function getCurrencyItemCollectSpriteSpec(item) {
  if (!item?.itemType) return null;
  switch (item.itemType) {
    case 'currency':
    case 'money':
      return { spriteCategory: 'items', spriteFilename: 'currency.png' };
    case 'xp':
      return { spriteCategory: 'items', spriteFilename: 'xp.png' };
    case 'movement_token':
      return { spriteCategory: 'items', spriteFilename: 'movement_token.png' };
    case 'shield':
      return { spriteCategory: 'items', spriteFilename: getShieldItemSpriteFilename() };
    case 'suppression_bomb': {
      const level = clampSuppressionBombLevel(item.value || 1);
      return { spriteCategory: 'items', spriteFilename: `suppression_${level}.png` };
    }
    case 'upgrade_plans':
      return { spriteCategory: 'items', spriteFilename: 'upgrade_token.png' };
    case 'specialty_plans':
      return { spriteCategory: 'items', spriteFilename: 'special.png' };
    case 'supercharger':
      return { spriteCategory: 'items', spriteFilename: CONFIG.TOWER_SUPERCHARGE?.sprite || 'supercharger.png' };
    case 'tree_juice':
      return { spriteCategory: 'items', spriteFilename: 'town_defense.png' };
    case 'tower': {
      const towerType = item.towerType || 'jet';
      const rangeLevel = Math.min(4, Math.max(1, Math.floor(Number(item.rangeLevel) || 1)));
      return { spriteCategory: 'towers', spriteFilename: `${towerType}_range_${rangeLevel}.png` };
    }
    default:
      return null;
  }
}

export class CurrencyItemSystem {
  constructor(gridSystem, fireSystem, gameState) {
    this.gridSystem = gridSystem;
    this.fireSystem = fireSystem;
    this.gameState = gameState;
    this.items = new Map(); // Map<itemId, CurrencyItemData>
  }

  getRandomUnlockedPermanentPowerUpId() {
    const ids = Object.keys(CONFIG.POWER_UPS || {}).filter((powerUpId) =>
      isWeightedRewardUnlockedInRun(this.gameState, { type: 'permanent_power_up', powerUpId })
    );
    if (!ids.length) return null;
    return rngLoot().pick(ids);
  }

  /**
   * Spawn a bonus item at a location (currency, movement token, shield, upgrade_plans)
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {string} itemType - Type of item: 'currency', 'xp', 'movement_token', 'shield', 'suppression_bomb', 'upgrade_plans', 'tree_juice'
   * @param {number} value - Value for currency/xp (amount), shield tier (legacy level field; always normalized), suppression_bomb level (1–max), upgrade_plans/supercharger count, or 1 for movement_token
   * @param {boolean} fromMystery - True when spawned from a mystery box cluster (for boss triggers)
   * @param {{ skipSpawnBounce?: boolean, allowPath?: boolean, allowBurning?: boolean, allowOccupied?: boolean, spawnedFromHero?: boolean, heroThrow?: { fromX: number, fromY: number, durationMs?: number, spin?: number, delayMs?: number } }} [spawnOptions] - Set skipSpawnBounce when restoring from save (no drop-in animation). allowPath lets a path hex hold the pickup. allowBurning lets it land on fire. allowOccupied lets it share a hex that already holds another map object (not another pickup). heroThrow arcs the sprite from a hero portrait. spawnedFromHero marks a restored hero toss so collecting it still provokes the boss.
   * @returns {string|null} Item ID or null if spawn failed
   */
  spawnCurrencyItem(q, r, itemType = 'currency', value = 1, fromMystery = false, spawnOptions = {}) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex) return null;

    if (fromMystery) {
      if (!isValidMysteryDropHex(hex)) return null;
    } else if (
      hex.isTown ||
      (hex.isPath && !spawnOptions?.allowPath) ||
      hex.hasCurrencyItem ||
      (!spawnOptions?.allowBurning && hex.isBurning) ||
      (!spawnOptions?.allowOccupied && (
        hex.hasTower ||
        hex.hasWaterTank ||
        hex.hasFireSpawner ||
        hex.hasTempPowerUpItem ||
        hex.hasHexalonSample || hex.pendingHexalonSample ||
        hex.hasMysteryItem ||
        hex.hasBurningVault ||
        hex.hasDungeonEntrance ||
        hex.hasArtifactItem ||
        hex.hasDigSite ||
        hex.hasSuppressionBomb ||
        hex.hasSixagon
      ))
    ) {
      return null;
    }
    
    // Check if there's already a currency item here
    const existingItem = Array.from(this.items.values()).find(item => item.q === q && item.r === r);
    if (existingItem) return null;
    
    const itemId = `currency_${currencyItemIdCounter++}`;
    
    const normalizedType = itemType === 'money' ? 'currency' : itemType;
    const heroThrow = heroThrowSpecFromOptions(spawnOptions?.heroThrow);
    const item = {
      id: itemId,
      q,
      r,
      itemType: normalizedType, // 'currency', 'xp', 'movement_token', 'shield', 'suppression_bomb', 'upgrade_plans', 'tree_juice', 'tower'
      value: (normalizedType === 'currency' || normalizedType === 'xp'
        ? (value || 1)
        : normalizedType === 'shield' || normalizedType === 'suppression_bomb' || normalizedType === 'supercharger' || normalizedType === 'upgrade_plans'
          ? Math.max(1, Math.floor(Number(value) || 1))
          : null),
      health: 4, // Same health as mystery boxes
      maxHealth: 4,
      isActive: true,
      spawnedFromMystery: !!fromMystery,
      // Hero tosses (suppression bombs, shields, money, tree juice, and the rest) count as map pickups for Provoked Burn.
      spawnedFromHero: !!(heroThrow || spawnOptions?.spawnedFromHero),
      mysteryLandDropAtMs:
        spawnOptions?.vaultThrow || heroThrow || spawnOptions?.skipSpawnBounce || typeof performance === 'undefined'
          ? undefined
          : performance.now(),
      vaultThrow: vaultThrowSpecFromOptions(spawnOptions?.vaultThrow),
      heroThrow,
      spawnedFromBurningVault: !!spawnOptions?.fromBurningVault,
    };
    if (normalizedType === 'tower') {
      const rangeLevel = Math.min(4, Math.max(1, Math.floor(Number(spawnOptions?.rangeLevel) || 1)));
      const powerLevel = Math.min(4, Math.max(1, Math.floor(Number(spawnOptions?.powerLevel) || 1)));
      item.towerType = spawnOptions?.towerType || 'jet';
      item.rangeLevel = rangeLevel;
      item.powerLevel = powerLevel;
      item.arrivesBroken = !!spawnOptions?.arrivesBroken;
    }
    
    markSpawnedDuringWaterHit(this.gameState, item);
    this.items.set(itemId, item);
    this.gridSystem.placeCurrencyItem(q, r, itemId);
    
    return itemId;
  }

  /**
   * Spawn multiple bonus items in a hex cluster using weighted drop pool
   * @param {number} centerQ - Center hex q coordinate
   * @param {number} centerR - Center hex r coordinate
   * @param {number} count - Number of items to spawn (1 to max)
   * @param {Array} dropPool - Array of {type, weight, minValue?, maxValue?, level?} objects.
   *   For type 'xp', minValue/maxValue define inclusive random XP (like money).
   *   For suppression_bomb, set level per entry (multiple rows = weighted levels); omit level to roll random unlocked level.
   *   For shield, level is optional (ignored — single tier); omit level for a standard shield drop.
   * @returns {number} Number of items actually spawned
   */
  spawnCurrencyItemsInCluster(centerQ, centerR, count, dropPool) {
    let pool = filterWeightedRewardPool(this.gameState, dropPool);
    if (!pool.length) {
      pool = [{ type: 'currency', weight: 1, minValue: 10, maxValue: 50 }];
    }

    // Get the 7 hexes: center + 6 neighbors. The origin hex is eligible even if the
    // collected gift is still flagged there — drops can land where the gift just was.
    const hexes = [{ q: centerQ, r: centerR }, ...getNeighbors(centerQ, centerR)];
    
    // Filter to only available hexes
    const availableHexes = hexes.filter(({ q, r }) =>
      isValidMysteryDropHex(this.gridSystem.getHex(q, r), {
        ignoreMysteryItem: q === centerQ && r === centerR,
      })
    );
    
    // Limit count to available hexes
    const actualCount = Math.min(count, availableHexes.length);
    
    // Shuffle available hexes to randomize placement
    const shuffledHexes = rngLoot().shuffledCopy(availableHexes);
    
    // Calculate total weight for random selection
    const totalWeight = pool.reduce(
      (sum, item) => sum + getWeightedRewardPoolEntryWeight(item, this.gameState),
      0
    );
    
    // Spawn items
    let spawned = 0;
    for (let i = 0; i < actualCount; i++) {
      const { q, r } = shuffledHexes[i];
      
      // Select item type based on weights
      let roll = rngLoot().nextFloat() * totalWeight;
      let selectedItem = null;
      for (const poolItem of pool) {
        roll -= getWeightedRewardPoolEntryWeight(poolItem, this.gameState);
        if (roll <= 0) {
          selectedItem = poolItem;
          break;
        }
      }
      
      // Fallback to first item if something went wrong
      if (!selectedItem) {
        selectedItem = pool[0];
      }
      
      let didSpawn = false;
      const waterTypeId = resolveWaterTankTypeIdFromPoolRow(selectedItem);
      if (waterTypeId) {
        const tankId = this.gameState.waterTankSystem?.spawnWaterTank(q, r, {
          typeId: waterTypeId,
          fromMystery: true,
        });
        didSpawn = !!tankId;
      } else if (selectedItem.type === 'temp_power_up') {
        const powerUpId = this.gameState.tempPowerUpItemSystem?.getRandomPowerUpId();
        if (powerUpId) {
          const itemId = this.gameState.tempPowerUpItemSystem?.spawnTempPowerUpItem(q, r, powerUpId, {
            fromMystery: true,
          });
          didSpawn = !!itemId;
        }
      } else if (selectedItem.type === 'permanent_power_up_random') {
        const powerUpId = this.getRandomUnlockedPermanentPowerUpId();
        if (powerUpId) {
          const itemId = this.gameState.tempPowerUpItemSystem?.spawnTempPowerUpItem(q, r, powerUpId, {
            fromMystery: true,
            grantPermanent: true,
          });
          didSpawn = !!itemId;
        }
      } else if (selectedItem.type === 'artifact_random') {
        const ast = this.gameState.artifactSystem;
        const defs = ast?.getSpawnableDefinitions?.() || [];
        if (defs.length) {
          const def = rngLoot().pick(defs);
          didSpawn = !!ast?.spawnArtifact?.(q, r, def.id, {
            timeLeftSeconds: CONFIG.ARTIFACT_LIFETIME_SECONDS ?? 10,
            fromMystery: true,
          });
        }
      } else if (selectedItem.type === 'shield') {
        const level = clampShieldLevel(
          selectedItem.level != null && Number.isFinite(Number(selectedItem.level))
            ? selectedItem.level
            : 1
        );
        didSpawn = !!this.spawnCurrencyItem(q, r, 'shield', level, true);
      } else if (selectedItem.type === 'suppression_bomb') {
        let level;
        if (selectedItem.level != null && Number.isFinite(Number(selectedItem.level))) {
          level = clampSuppressionBombLevel(selectedItem.level);
        } else {
          level = rngLoot().int(getSuppressionBombMaxLevel()) + 1;
        }
        didSpawn = !!this.spawnCurrencyItem(q, r, 'suppression_bomb', level, true);
      } else {
        // currency, xp, movement_token, upgrade_plans, etc. go through currency items
        let value = 1;
        if (selectedItem.type === 'currency' || selectedItem.type === 'money' || selectedItem.type === 'xp') {
          const minValue = selectedItem.minValue || 1;
          const maxValue = selectedItem.maxValue || 25;
          value = rngLoot().intRange(minValue, maxValue);
        } else if (selectedItem.type === 'supercharger' || selectedItem.type === 'upgrade_plans') {
          value = Math.max(1, Math.floor(Number(selectedItem.count) || 1));
        }
        const normalizedType = selectedItem.type === 'money' ? 'currency' : selectedItem.type;
        didSpawn = !!this.spawnCurrencyItem(q, r, normalizedType, value, true);
      }
      if (didSpawn) {
        spawned++;
      }
    }
    
    return spawned;
  }

  /**
   * Damage a currency item
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {number} damage - Amount of damage to apply
   * @returns {boolean} True if item was destroyed
   */
  damageItem(q, r, damage) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasCurrencyItem) return false;
    
    const itemId = hex.currencyItemId;
    const item = this.items.get(itemId);
    if (!item || !item.isActive) return false;
    if (isImmuneToActiveWaterHit(this.gameState, item)) return false;
    
    item.health -= damage;
    item.health = Math.max(0, item.health);
    
    return item.health <= 0;
  }

  /**
   * Put a collected map bonus into the player's inventory / currencies.
   * Burning vault rewards call this only after the pickup modal is dismissed.
   * @param {object} item
   * @returns {{ currencyValue: number, mapBonusXpGranted: number }}
   */
  _grantCollectedCurrencyItem(item) {
    let mapBonusXpGranted = 0;
    let currencyValue = item.value ?? 1;
    if (item.itemType === 'xp') {
      mapBonusXpGranted = this.gameState.progressionSystem?.awardBonusMapXP(item.value) ?? 0;
    }
    if (item.itemType === 'currency' || item.itemType === 'money') {
      currencyValue = applyCurrencyGainBonuses(currencyValue, this.gameState);
    }

    if (item.itemType === 'currency' || item.itemType === 'money') {
      this.gameState.player.currency = (this.gameState.player.currency || 0) + currencyValue;
    } else if (item.itemType === 'movement_token') {
      if (!this.gameState.player.movementTokens) {
        this.gameState.player.movementTokens = 0;
      }
      this.gameState.player.movementTokens += 1;
      this.gameState.runStats?.recordMovementTokenFromMapDrop?.();
    } else if (item.itemType === 'shield') {
      if (!this.gameState.player.inventory.purchasedShields) {
        this.gameState.player.inventory.purchasedShields = [];
      }
      const level = clampShieldLevel(item.value || 1);
      this.gameState.player.inventory.purchasedShields.push({ type: 'shield', level });
    } else if (item.itemType === 'suppression_bomb') {
      if (!this.gameState.player.inventory.purchasedSuppressionBombs) {
        this.gameState.player.inventory.purchasedSuppressionBombs = [];
      }
      const level = clampSuppressionBombLevel(item.value || 1);
      const totalUses = getSuppressionBombTotalUses(level);
      this.gameState.player.inventory.purchasedSuppressionBombs.push({
        type: 'suppression_bomb',
        level,
        totalUses,
        usesRemaining: totalUses,
      });
    } else if (item.itemType === 'upgrade_plans') {
      const planCount = Math.max(1, Math.floor(Number(item.value) || 1));
      this.gameState.player.upgradePlans = (this.gameState.player.upgradePlans || 0) + planCount;
      this.gameState.runStats?.recordUpgradePlanFromMapDrop?.(planCount);
    } else if (item.itemType === 'specialty_plans') {
      this.gameState.player.specialtyPlans = (this.gameState.player.specialtyPlans || 0) + 1;
      maybeRevealItem(this.gameState, 'specialty_plans');
    } else if (item.itemType === 'supercharger') {
      const amount = Math.max(1, Math.floor(Number(item.value) || 1));
      this.gameState.player.superchargers = (this.gameState.player.superchargers || 0) + amount;
    } else if (item.itemType === 'tree_juice') {
      grantTreeJuice(this.gameState, 1);
      if (this.gameState.notificationSystem) {
        this.gameState.notificationSystem.showToast(
          'Tree Juice collected!',
          3500,
          'positive'
        );
      }
    } else if (item.itemType === 'tower') {
      if (!this.gameState.player.inventory.purchasedTowers) {
        this.gameState.player.inventory.purchasedTowers = [];
      }
      const towerType = item.towerType || 'jet';
      const rangeLevel = Math.min(4, Math.max(1, Math.floor(Number(item.rangeLevel) || 1)));
      const powerLevel = Math.min(4, Math.max(1, Math.floor(Number(item.powerLevel) || 1)));
      const rid = this.gameState.runStats?.allocateTowerInstanceId?.();
      this.gameState.player.inventory.purchasedTowers.push({
        type: towerType,
        rangeLevel,
        powerLevel,
        ...(item.arrivesBroken ? { broken: true } : {}),
        ...(rid != null ? { runStatsInstanceId: rid } : {}),
      });
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('earn');
      }
    }

    return { currencyValue, mapBonusXpGranted };
  }

  /**
   * Collect a bonus item (extinguished by water)
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @returns {boolean} True if item was collected
   */
  collectItem(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasCurrencyItem) return false;
    
    const itemId = hex.currencyItemId;
    const item = this.items.get(itemId);
    if (!item || !item.isActive) return false;
    if (isHeroThrowInFlight(item)) return false;
    
    // Award score: 10 points per item collected
    addPlayerScore(this.gameState, 10);
    
    // Play collect sound
    if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('collect');

    const { currencyValue, mapBonusXpGranted } = this._grantCollectedCurrencyItem(item);

    const collectSpriteSpec = getCurrencyItemCollectSpriteSpec(item);
    let floatSpec = collectSpriteSpec ? { ...collectSpriteSpec } : null;
    if (floatSpec && (item.itemType === 'currency' || item.itemType === 'money')) {
      floatSpec.valueText = `+$${currencyValue}`;
      floatSpec.valueColor = '#00FF88';
    } else if (floatSpec && item.itemType === 'xp') {
      floatSpec.valueText = `+${mapBonusXpGranted} XP`;
      floatSpec.valueColor = '#7DD3FC';
    } else if (floatSpec && item.itemType === 'upgrade_plans') {
      const planCount = Math.max(1, Math.floor(Number(item.value) || 1));
      if (planCount > 1) {
        floatSpec.valueText = `x${planCount}`;
        floatSpec.valueColor = '#ff67e7';
      }
    }
    if (floatSpec && this.gameState.notificationSystem) {
      this.gameState.notificationSystem.addMapCollectedSpriteFloat(q, r, floatSpec);
    }

    // Bonus-item particle effect (non-player-placed: currency, movement tokens, etc.)
    if (this.gameState.renderer) {
      this.gameState.renderer.spawnBonusItemCollectionParticles(q, r);
    }
    
    // Update UI
    if (window.updateUI) {
      window.updateUI();
    }
    
    if (window.updateInventory) {
      window.updateInventory();
    }
    
    // Remove item from map
    this.destroyItem(itemId);
    
    // Clear the isBeingSprayed flag from the hex to prevent visual glitch
    this.gridSystem.setHex(q, r, { isBeingSprayed: false });

    this.gameState.runStats?.recordMapItemCollection?.('currency_item', {
      itemType: item.itemType,
      value: item.value,
      towerType: item.towerType,
      rangeLevel: item.rangeLevel,
      powerLevel: item.powerLevel,
      q,
      r,
    });

    // Mystery drops and hero-tossed gifts provoke Mytherios. Player-placed pickups do not.
    if (item.spawnedFromMystery || item.spawnedFromHero) {
      this.gameState.bossSystem?.notifyMapItemCollected?.();
    }
    
    return true;
  }

  /**
   * Check if item should be collected (when health reaches 0 from water damage)
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   */
  checkCollection(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasCurrencyItem) return;
    
    const itemId = hex.currencyItemId;
    const item = this.items.get(itemId);
    if (!item || !item.isActive) return;
    if (isHeroThrowInFlight(item)) return;
    if (isImmuneToActiveWaterHit(this.gameState, item)) return;
    
    // Collect when health reaches 0
    if (item.health <= 0) {
      this.collectItem(q, r);
    }
  }

  /**
   * Destroy a currency item
   * @param {string} itemId - Item ID
   */
  destroyItem(itemId) {
    const item = this.items.get(itemId);
    if (!item) return;
    
    item.isActive = false;
    
    // Clear the isBeingSprayed flag from the hex to prevent visual glitch
    const hex = this.gridSystem.getHex(item.q, item.r);
    if (hex) {
      this.gridSystem.setHex(item.q, item.r, { isBeingSprayed: false });
    }
    
    this.gridSystem.removeCurrencyItem(item.q, item.r);
    this.items.delete(itemId);
  }

  /**
   * Per-frame fire/vortex damage so map HP bars track smoothly.
   * @param {number} deltaTime
   */
  updateHealth(deltaTime) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (dt <= 0) return;

    const itemsToRemove = [];

    this.items.forEach(item => {
      if (!item.isActive) return;
      if (isHeroThrowInFlight(item)) return;

      const itemHex = this.gridSystem.getHex(item.q, item.r);
      const hasVortexThreat = !!(itemHex && itemHex.hasVortex);
      if (!itemHex || (!itemHex.isBurning && !hasVortexThreat)) return;

      const powerUps = this.gameState?.player?.powerUps || {};
      const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
      const fireDamageMult = getPowerUpMultiplier('fireDamage', powerUps, tempPowerUps, this.gameState)
        * getHeroPowerFireDamageResistanceMultiplier(this.gameState);
      let damagePerSecond = 0;
      if (itemHex.isBurning) {
        const fireConfig = getFireTypeConfig(itemHex.fireType);
        damagePerSecond += (fireConfig ? fireConfig.damagePerSecond : 1) * fireDamageMult;
      }
      if (hasVortexThreat) {
        damagePerSecond +=
          (this.gameState.vortexSystem?.getDamagePerSecondAt?.(item.q, item.r) || 0) * fireDamageMult;
      }
      item.health = Math.max(0, item.health - dt * damagePerSecond);

      if (item.health <= 0) {
        try {
          this.gameState?.renderer?.spawnFireExplosionParticles?.(item.q, item.r, 'currencyItem');
        } catch (e) {
          // ignore render side errors
        }
        if (window.AudioManager) {
          window.AudioManager.playSFX('destroyed');
        }
        itemsToRemove.push(item.id);
      }
    });

    itemsToRemove.forEach(itemId => {
      this.destroyItem(itemId);
    });
  }

  /**
   * 1 Hz tick — no spawn here (HP is applied in {@link updateHealth}).
   */
  update(_deltaTime) {
    // no-op: health runs per-frame
  }

  /**
   * Get all currency items
   * @returns {Array} Array of item data
   */
  getAllItems() {
    return Array.from(this.items.values());
  }

  /**
   * Get an item by ID
   * @param {string} itemId - Item ID
   * @returns {Object|null} Item data or null
   */
  getItem(itemId) {
    return this.items.get(itemId) || null;
  }

  /**
   * Get item at specific hex coordinates
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @returns {Object|null} Item data or null
   */
  getItemAt(q, r) {
    for (const item of this.items.values()) {
      if (item.q === q && item.r === r && item.isActive) {
        return item;
      }
    }
    return null;
  }

  /**
   * Clear all items
   */
  clearAllItems() {
    this.items.forEach(item => {
      this.gridSystem.removeCurrencyItem(item.q, item.r);
    });
    this.items.clear();
  }
}
