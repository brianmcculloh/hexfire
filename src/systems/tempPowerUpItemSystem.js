// Temporary Power-up Item System - Manages temporary power-up items that spawn on the map

import { CONFIG, getFireTypeConfig, addPlayerScore, getPowerUpMultiplier, getPowerUpGraphicFilename, getTowerUnlockStatus, getHeroPowerRareSpawnMultiplier, getHeroPowerTempPowerUpSpawnMultiplier, getHeroPowerTempPowerUpBonusDurationSec, getHeroPowerFireDamageResistanceMultiplier, getSpecialtyTimeBonusSec } from '../config.js';
import { heroThrowSpecFromOptions, isHeroThrowInFlight, isValidMysteryDropHex } from './currencyItemSystem.js';
import { getNeighbors } from '../utils/hexMath.js';
import { isMetaItemUnlocked } from '../utils/metaProgression.js';
import { isImmuneToActiveWaterHit, markSpawnedDuringWaterHit } from '../utils/waterHitPass.js';
import { rngLoot, rngSim } from '../utils/rng.js';

let tempPowerUpItemIdCounter = 0;

/**
 * Burning-vault cluster rewards arc from the vault onto their hex.
 * Natural spawns leave this unset and use the vertical land-drop instead.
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

export class TempPowerUpItemSystem {
  constructor(gridSystem, fireSystem, gameState) {
    this.gridSystem = gridSystem;
    this.fireSystem = fireSystem;
    this.gameState = gameState;
    this.items = new Map(); // Map<itemId, TempPowerUpItemData>
  }

  /**
   * Spawn a temporary power-up item at a location
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {string} powerUpId - Power-up ID to grant when collected
   * @param {{ grantPermanent?: boolean, fromMystery?: boolean, skipSpawnBounce?: boolean, vaultThrow?: { fromQ: number, fromR: number, delayMs?: number, durationMs?: number, spin?: number }, heroThrow?: { fromX: number, fromY: number, durationMs?: number, spin?: number, delayMs?: number } }} [options] - fromMystery reserved for callers (e.g. mystery cluster); all spawns use the same drop-in bounce unless skipSpawnBounce. vaultThrow arcs the sprite from a burning vault. heroThrow arcs it from a hero portrait.
   * @returns {string|null} Item ID or null if spawn failed
   */
  spawnTempPowerUpItem(q, r, powerUpId, options = {}) {
    const grantPermanent = options.grantPermanent === true;
    const skipSpawnBounce = options.skipSpawnBounce === true;
    if (!isMetaItemUnlocked(this.gameState, powerUpId)) return null;

    const hex = this.gridSystem.getHex(q, r);
    if (!hex) return null;

    if (options.fromMystery) {
      if (!isValidMysteryDropHex(hex)) return null;
    } else if (
      hex.isTown ||
      hex.isPath ||
      hex.hasTower ||
      hex.hasWaterTank ||
      hex.isBurning ||
      hex.hasFireSpawner ||
      hex.hasTempPowerUpItem ||
      hex.hasMysteryItem ||
      hex.hasCurrencyItem ||
      hex.hasDigSite ||
      hex.hasBurningVault ||
      hex.hasDungeonEntrance ||
      hex.hasArtifactItem ||
      hex.hasSixagon ||
      hex.hasHexalonSample || hex.pendingHexalonSample
    ) {
      return null;
    }
    
    // Check if there's already a temp power-up item here
    const existingItem = Array.from(this.items.values()).find(item => item.q === q && item.r === r);
    if (existingItem) return null;
    
    const itemConfig = CONFIG.TEMP_POWER_UP_ITEMS[powerUpId];
    const permanentConfig = CONFIG.POWER_UPS[powerUpId];
    if (grantPermanent) {
      if (!permanentConfig) return null;
    } else if (!itemConfig) {
      return null;
    }
    
    const itemId = `temp_powerup_${tempPowerUpItemIdCounter++}`;
    const maxHealth = grantPermanent ? (itemConfig?.health ?? 20) : itemConfig.health;
    
    const item = {
      id: itemId,
      q,
      r,
      powerUpId,
      health: maxHealth,
      maxHealth,
      isActive: true,
      grantPermanent,
      spawnedFromMystery: !!options.fromMystery,
      mysteryLandDropAtMs:
        options.vaultThrow || options.heroThrow || skipSpawnBounce || typeof performance === 'undefined'
          ? undefined
          : performance.now(),
      vaultThrow: vaultThrowSpecFromOptions(options.vaultThrow),
      heroThrow: heroThrowSpecFromOptions(options.heroThrow),
    };
    
    markSpawnedDuringWaterHit(this.gameState, item);
    this.items.set(itemId, item);
    this.gridSystem.placeTempPowerUpItem(q, r, itemId);

    if (!skipSpawnBounce && !grantPermanent && !options.vaultThrow) {
      this.gameState.hintSystem?.notify?.('tempPowerUpSpawned', { q, r, tempPowerUpId: itemId });
    }

    return itemId;
  }

  /**
   * Get a random booster ID based on rarity weights (only available boosters)
   * @returns {string} Booster ID
   */
  getRandomPowerUpId() {
    const currentWaveGroup = this.gameState.waveSystem?.currentWaveGroup || 1;
    const playerLevel = Math.max(1, Math.floor(Number(this.gameState?.player?.level) || 1));
    const waveActive = !!(this.gameState?.wave?.isActive);
    
    // Filter to only available boosters (wave group + meta + shop level for this run)
    const availableItems = Object.values(CONFIG.TEMP_POWER_UP_ITEMS).filter(item => {
      const availableAtWaveGroup = item.availableAtWaveGroup || 999;
      return (
        currentWaveGroup >= availableAtWaveGroup &&
        isMetaItemUnlocked(this.gameState, item.id) &&
        getTowerUnlockStatus(item.id, playerLevel, null, waveActive).unlocked
      );
    });
    
    if (availableItems.length === 0) return null; // No boosters available yet
    
    const weights = CONFIG.TEMP_POWER_UP_RARITY_WEIGHTS;
    const powerUps = this.gameState?.player?.powerUps || {};
    const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
    const rareChanceMult = getPowerUpMultiplier('rareChanceBonus', powerUps, tempPowerUps, this.gameState)
      * getHeroPowerRareSpawnMultiplier(this.gameState);
    
    const weightForItem = (item) => {
      const base = weights[item.rarity] || 1;
      return item.rarity === 'rare' ? base * rareChanceMult : base;
    };
    
    // Calculate total weight
    let totalWeight = 0;
    availableItems.forEach(item => {
      totalWeight += weightForItem(item);
    });
    
    // Random roll
    let roll = rngLoot().nextFloat() * totalWeight;
    
    // Find which item this roll corresponds to
    for (const item of availableItems) {
      const weight = weightForItem(item);
      roll -= weight;
      if (roll <= 0) {
        return item.id;
      }
    }
    
    // Fallback to first available item
    return availableItems[0].id;
  }

  /**
   * Try to spawn a temporary power-up item randomly
   */
  trySpawnRandomItem() {
    if (!this.gameState.wave?.isActive) return; // Only spawn during active waves
    if (this.gameState.tutorialMode) return; // No temp power-ups during tutorial
    
    // Check if any boosters are available at current wave group
    const currentWaveGroup = this.gameState.waveSystem?.currentWaveGroup || 1;
    const playerLevel = Math.max(1, Math.floor(Number(this.gameState?.player?.level) || 1));
    const waveActive = !!(this.gameState?.wave?.isActive);
    const availableBoosters = Object.values(CONFIG.TEMP_POWER_UP_ITEMS).filter(item => {
      const availableAtWaveGroup = item.availableAtWaveGroup || 999;
      return (
        currentWaveGroup >= availableAtWaveGroup &&
        isMetaItemUnlocked(this.gameState, item.id) &&
        getTowerUnlockStatus(item.id, playerLevel, null, waveActive).unlocked
      );
    });
    if (availableBoosters.length === 0) return; // No boosters available yet
    
    // Find the earliest wave group when any booster becomes available
    const earliestWaveGroup = Math.min(...availableBoosters.map(item => item.availableAtWaveGroup || 999));
    
    // Calculate scaled spawn chance based on wave number
    const baseChance = CONFIG.TEMP_POWER_UP_SPAWN_CHANCE || 0.001;
    const currentWave = this.gameState.wave?.number || 1;
    const wavesPerGroup = CONFIG.WAVES_PER_GROUP || 5;
    // Calculate which wave number starts the earliest wave group
    const minWaveNumber = (earliestWaveGroup - 1) * wavesPerGroup + 1;
    // Calculate how many waves have passed since the earliest wave group started
    const wavesSinceMin = Math.max(0, currentWave - minWaveNumber + 1);
    const scalingFactor = CONFIG.TEMP_POWER_UP_SPAWN_SCALING || 0.15;
    // Scale chance: base chance increases by scalingFactor (15%) for each wave
    let scaledChance = baseChance * (1 + wavesSinceMin * scalingFactor);
    
    // Power-Up Magnet: same additive rule as Water Pressure on this multiplier (see getPowerUpMultiplier)
    const powerUps = this.gameState?.player?.powerUps || {};
    scaledChance *= getPowerUpMultiplier('tempPowerUpSpawnChance', powerUps, [], this.gameState)
      * getHeroPowerTempPowerUpSpawnMultiplier(this.gameState);
    
    // Get all valid spawn locations
    const validLocations = this.getValidSpawnLocations();
    if (validLocations.length === 0) return;
    
    // Calculate how many items to spawn based on spawn chance
    // If chance >= 1.0, spawn floor(chance) guaranteed, plus probability for fractional part
    let spawnCount = 0;
    if (scaledChance >= 1.0) {
      // Spawn guaranteed items (floor of chance)
      spawnCount = Math.floor(scaledChance);
      // Check fractional part for additional spawn
      const fractionalPart = scaledChance - spawnCount;
      if (fractionalPart > 0 && rngSim().nextFloat() < fractionalPart) {
        spawnCount += 1;
      }
    } else {
      // Chance < 1.0, use probability check
      if (rngSim().nextFloat() < scaledChance) {
        spawnCount = 1;
      }
    }
    
    // Limit spawn count to available locations
    spawnCount = Math.min(spawnCount, validLocations.length);
    
    // Spawn the items
    const locationsToUse = [...validLocations]; // Copy array to avoid modifying original
    let anySpawned = false;
    for (let i = 0; i < spawnCount; i++) {
      if (locationsToUse.length === 0) break; // No more valid locations
      
      // Pick random location from remaining valid locations
      const randomIndex = rngSim().int(locationsToUse.length);
      const location = locationsToUse.splice(randomIndex, 1)[0]; // Remove used location
      
      // Get random booster ID based on rarity (only available boosters)
      const powerUpId = this.getRandomPowerUpId();
      if (!powerUpId) break; // No boosters available
      
      // Spawn the item
      const itemId = this.spawnTempPowerUpItem(location.q, location.r, powerUpId);
      if (itemId) anySpawned = true;
    }
    
    // Play spawn sound effect only once if any items spawned
    if (anySpawned && window.AudioManager) {
      window.AudioManager.playSFX('water_tank_spawns');
    }
  }

  /**
   * Get valid spawn locations for temporary power-up items
   * @returns {Array} Array of {q, r} coordinates
   */
  getValidSpawnLocations() {
    const validLocations = [];
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    
    for (let q = -halfSize; q <= halfSize; q++) {
      for (let r = -halfSize; r <= halfSize; r++) {
        const hex = this.gridSystem.getHex(q, r);
        if (!hex) continue;
        
        // Can't spawn on town, path, fire spawners, towers, water tanks, fires, or existing items
        if (hex.isTown || hex.isPath || hex.hasTower || hex.hasWaterTank || hex.hasFireSpawner ||
            hex.isBurning || hex.hasTempPowerUpItem || hex.hasHexalonSample || hex.pendingHexalonSample || hex.hasMysteryItem || hex.hasCurrencyItem ||
            hex.hasBurningVault || hex.hasDungeonEntrance || hex.hasArtifactItem || hex.hasSixagon ||
            this.gridSystem.isTownRingHex(q, r)) {
          continue;
        }
        
        validLocations.push({ q, r });
      }
    }
    
    return validLocations;
  }

  /**
   * Damage a temporary power-up item
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {number} damage - Amount of damage to apply
   * @returns {boolean} True if item was destroyed
   */
  damageItem(q, r, damage) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasTempPowerUpItem) return false;
    
    const itemId = hex.tempPowerUpItemId;
    const item = this.items.get(itemId);
    if (!item || !item.isActive) return false;
    if (isImmuneToActiveWaterHit(this.gameState, item)) return false;
    
    item.health -= damage;
    item.health = Math.max(0, item.health);
    
    // Don't destroy here - let checkCollection handle collection when health reaches 0
    // This allows the item to be collected (grant power-up) rather than just destroyed
    return item.health <= 0;
  }

  /**
   * Collect a temporary power-up item (extinguished by water)
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @returns {boolean} True if item was collected
   */
  collectItem(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasTempPowerUpItem) return false;
    
    const itemId = hex.tempPowerUpItemId;
    const item = this.items.get(itemId);
    if (!item || !item.isActive) return false;
    
    const itemConfig = CONFIG.TEMP_POWER_UP_ITEMS[item.powerUpId];
    const permanentConfig = CONFIG.POWER_UPS[item.powerUpId];

    if (item.grantPermanent) {
      if (!permanentConfig) return false;
      const collectGfx = getPowerUpGraphicFilename(item.powerUpId);
      if (collectGfx && this.gameState.notificationSystem) {
        this.gameState.notificationSystem.addMapCollectedSpriteFloat(q, r, {
          spriteCategory: 'power_ups',
          spriteFilename: collectGfx,
        });
      }
      if (!this.gameState.player.powerUps) {
        this.gameState.player.powerUps = {};
      }
      this.gameState.player.powerUps[item.powerUpId] = (this.gameState.player.powerUps[item.powerUpId] || 0) + 1;

      if (item.powerUpId === 'tower_speed') {
        this.gameState.towerSystem?.refreshAllTowerAffectedHexes?.();
      }
      if (item.powerUpId === 'tower_health') {
        this.gameState.towerSystem?.refreshAllTowerMaxHealth?.();
      }

      addPlayerScore(this.gameState, 10);

      if (window.AudioManager) {
        window.AudioManager.playSFX('power_up_active');
      }

      if (this.gameState.renderer) {
        this.gameState.renderer.triggerPowerUpActivation(q, r, item.powerUpId);
        this.gameState.renderer.spawnBonusItemCollectionParticles(q, r);
      }

      if (this.gameState.notificationSystem) {
        const count = this.gameState.player.powerUps[item.powerUpId];
        this.gameState.notificationSystem.showToast(
          `${permanentConfig.name} gained permanently! (×${count})`,
          3000,
          'positive'
        );
      }

      this.destroyItem(itemId);
      this.gridSystem.setHex(q, r, { isBeingSprayed: false });

      if (window.updatePowerUpPanel) {
        window.updatePowerUpPanel();
      }
      if (window.updateTempPowerUpPanel) {
        window.updateTempPowerUpPanel();
      }
      if (window.updateBottomEdgePowerUps) {
        window.updateBottomEdgePowerUps();
      }
      if (window.updateUI) {
        window.updateUI();
      }

      this.gameState.runStats?.recordMapItemCollection?.('permanent_power_up', {
        powerUpId: item.powerUpId,
        q,
        r,
      });
      this.gameState.bossSystem?.notifyMapItemCollected?.();
      return true;
    }

    // Grant temporary power-up
    if (!itemConfig) return false;

    const collectGfx = getPowerUpGraphicFilename(item.powerUpId);
    if (collectGfx && this.gameState.notificationSystem) {
      this.gameState.notificationSystem.addMapCollectedSpriteFloat(q, r, {
        spriteCategory: 'power_ups',
        spriteFilename: collectGfx,
      });
    }

    const duration = itemConfig.duration + getHeroPowerTempPowerUpBonusDurationSec(this.gameState) + getSpecialtyTimeBonusSec(this.gameState);
    const expiresAt = Date.now() + (duration * 1000);
    
    // Add to temporary power-ups list
    if (!this.gameState.player.tempPowerUps) {
      this.gameState.player.tempPowerUps = [];
    }
    
    this.gameState.player.tempPowerUps.push({
      powerUpId: item.powerUpId,
      expiresAt: expiresAt,
    });

    // Range Extender (and any future temp that changes reach) needs immediate recompute of all tower AOEs
    this.gameState.towerSystem?.refreshAllTowerAffectedHexes?.();
    
    // Award score: 10 points per item collected
    addPlayerScore(this.gameState, 10);
    
    // Play power-up active sound
    if (window.AudioManager) {
      window.AudioManager.playSFX('power_up_active');
    }
    
    // Trigger activation animation
    if (this.gameState.renderer) {
      this.gameState.renderer.triggerPowerUpActivation(q, r, item.powerUpId);
      // Disabled: large center-screen notification (now using bottom-edge indicators instead)
      // this.gameState.renderer.triggerLargePowerUpNotification(item.powerUpId, duration);
      // Spawn water explosion particles
      this.gameState.renderer.spawnBonusItemCollectionParticles(q, r);
    }
    
    // Show notification (keep existing toast as well)
    if (this.gameState.notificationSystem) {
      const powerUpConfig = CONFIG.POWER_UPS[item.powerUpId];
      const name = powerUpConfig ? powerUpConfig.name : item.powerUpId;
      this.gameState.notificationSystem.showToast(`${name} +${duration}s!`, 3000, 'positive');
    }
    
    // Remove item from map
    this.destroyItem(itemId);
    
    // Clear the isBeingSprayed flag from the hex to prevent visual glitch
    this.gridSystem.setHex(q, r, { isBeingSprayed: false });
    
    // Only update temp power-up UI, don't touch permanent power-up panel or bottom edge permanent indicators
    // This preserves permanent power-up animations
    if (window.updateTempPowerUpPanel) {
      window.updateTempPowerUpPanel();
    }
    if (window.updateBottomEdgePowerUps) {
      window.updateBottomEdgePowerUps(true); // Only update temp section, preserve permanent power-ups
    }

    this.gameState.runStats?.recordMapItemCollection?.('temp_power_up', {
      powerUpId: item.powerUpId,
      q,
      r,
    });

    this.gameState.bossSystem?.notifyMapItemCollected?.();
    
    return true;
  }

  /**
   * Check if item should be collected (when health reaches 0 from water damage)
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   */
  checkCollection(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasTempPowerUpItem) return;
    
    const itemId = hex.tempPowerUpItemId;
    const item = this.items.get(itemId);
    if (!item || !item.isActive) return;
    if (isImmuneToActiveWaterHit(this.gameState, item)) return;
    
    // Collect when health reaches 0
    if (item.health <= 0) {
      this.collectItem(q, r);
    }
  }

  /**
   * Destroy a temporary power-up item
   * @param {string} itemId - Item ID
   */
  destroyItem(itemId) {
    const item = this.items.get(itemId);
    if (!item) return;
    
    item.isActive = false;
    
    // No fire explosion particles for temp power-ups (they just disappear when destroyed by fire)
    // Water explosion particles are used when collected (handled in collectItem)
    
    // Clear the isBeingSprayed flag from the hex to prevent visual glitch
    const hex = this.gridSystem.getHex(item.q, item.r);
    if (hex) {
      this.gridSystem.setHex(item.q, item.r, { isBeingSprayed: false });
    }
    
    this.gridSystem.removeTempPowerUpItem(item.q, item.r);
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
      if (!item.isActive || isHeroThrowInFlight(item)) return;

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
          this.gameState?.renderer?.spawnFireExplosionParticles?.(item.q, item.r, 'tempPowerUp');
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
   * 1 Hz tick — spawning only (HP is applied in {@link updateHealth}).
   */
  update(_deltaTime) {
    this.trySpawnRandomItem();
  }

  /**
   * Get all temporary power-up items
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
      this.gridSystem.removeTempPowerUpItem(item.q, item.r);
    });
    this.items.clear();
  }
}

