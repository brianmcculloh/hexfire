// Burning Crate / Chest / Vault — high-health map objects; fire refills them, water drains them.
// Towers currently applying water are shocked back (per-kind fraction) along tesla bolts.
// Crates and chests share this system (same hex flag, zaps, and sounds) with the chest reward pool.

import { CONFIG, getFireTypeConfig, getPowerUpMultiplier, addPlayerScore, getPowerUpGraphicFilename, getWaterTankTypeConfig, resolveWaterTankTypeIdFromPoolRow, getHeroPowerFireDamageResistanceMultiplier, clampSuppressionBombLevel, getSuppressionBombMaxLevel, getSuppressionBombRadius, isWaterTankTypeAvailableAtWaveGroup, getBurningContainerConfig, normalizeBurningContainerKind, getTowerDisplayName } from '../config.js';
import { isMetaItemUnlocked } from '../utils/metaProgression.js';
import { filterWeightedRewardPool, resolveRewardPoolTowerType, rollRandomTowerUpgradeLevels } from '../utils/rewardPoolUnlocks.js';
import { getHexesInRing, hexDistance, hexKey, isInBounds } from '../utils/hexMath.js';
import { isValidMysteryDropHex } from './currencyItemSystem.js';
import { rngLoot, rngSim } from '../utils/rng.js';

let burningVaultIdCounter = 0;

export class BurningVaultSystem {
  constructor(gridSystem, fireSystem, gameState) {
    this.gridSystem = gridSystem;
    this.fireSystem = fireSystem;
    this.gameState = gameState;
    this.items = new Map();
    /** Same accumulation pattern as dig sites: tower hits add “strength” each frame; cleared once per vault tick */
    this.waterPowerOnVaults = new Map();
    /** @type {Map<string, Map<string, number>>} vaultId → (towerId → remaining zap linger seconds) */
    this.targetingTowers = new Map();
    /** Towers that sprayed, or were still aimed while paused, this frame. */
    this._zapRefreshedThisFrame = new Set();
    /** Reused each health tick for the renderer (vault → tower shock bolts). */
    this._activeZapLinks = [];
    this._zapExpiredIds = [];
  }

  getValidSpawnLocations() {
    const validLocations = [];
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);

    for (let q = -halfSize; q <= halfSize; q++) {
      for (let r = -halfSize; r <= halfSize; r++) {
        const hex = this.gridSystem.getHex(q, r);
        if (!hex) continue;

        if (hex.isTown || hex.hasTower || hex.hasWaterTank || hex.hasFireSpawner ||
            hex.isBurning || hex.hasTempPowerUpItem || hex.hasHexalonSample || hex.pendingHexalonSample || hex.hasMysteryItem || hex.hasCurrencyItem ||
            hex.hasDigSite || hex.hasBurningVault || hex.hasDungeonEntrance || hex.hasArtifactItem ||
            hex.hasSixagon ||
            this.gridSystem.isTownRingHex(q, r) ||
            isInsideGroveSpawnBuffer(q, r)) {
          continue;
        }

        validLocations.push({ q, r });
      }
    }

    return validLocations;
  }

  /**
   * @param {{ notifyAppear?: boolean, skipSpawnBounce?: boolean, kind?: 'vault'|'chest'|'crate' }} [options] - If notifyAppear, play appear SFX and show toast. skipSpawnBounce when restoring from save. kind defaults to a vault.
   * @returns {string|null}
   */
  spawnBurningVault(q, r, options = {}) {
    const kind = normalizeBurningContainerKind(options.kind);
    if (!isMetaItemUnlocked(this.gameState, burningContainerMetaId(kind))) return null;

    const hex = this.gridSystem.getHex(q, r);
    if (!hex) return null;

    if (hex.isTown || hex.hasTower || hex.hasWaterTank || hex.isBurning || hex.hasFireSpawner ||
        hex.hasTempPowerUpItem || hex.hasHexalonSample || hex.pendingHexalonSample || hex.hasMysteryItem || hex.hasCurrencyItem || hex.hasDigSite || hex.hasBurningVault ||
        hex.hasDungeonEntrance || hex.hasArtifactItem || hex.hasSixagon ||
        (!options.skipSpawnBounce && isInsideGroveSpawnBuffer(q, r))) {
      return null;
    }

    const existing = Array.from(this.items.values()).find((item) => item.q === q && item.r === r);
    if (existing) return null;

    const cfg = getBurningContainerConfig(kind);
    const idPrefix = kind === 'crate' ? 'burning_crate' : kind === 'chest' ? 'burning_chest' : 'burning_vault';
    const id = `${idPrefix}_${burningVaultIdCounter++}`;
    const maxHealth = cfg?.maxHealth ?? (kind === 'vault' ? 2000 : 1000);

    const item = {
      id,
      kind,
      q,
      r,
      health: maxHealth,
      maxHealth,
      isActive: true,
      mysteryLandDropAtMs:
        options.skipSpawnBounce || typeof performance === 'undefined' ? undefined : performance.now(),
    };

    this.items.set(id, item);
    this.gridSystem.placeBurningVault(q, r, id);
    this.waterPowerOnVaults.set(id, 0);
    this.targetingTowers.set(id, new Map());

    if (options.notifyAppear) {
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('burning_vault_appears', { volume: 0.72, dedupeMs: 500 });
      }
      const name = cfg?.name || (kind === 'crate' ? 'Burning Crate' : kind === 'chest' ? 'Burning Chest' : 'Burning Vault');
      this.gameState.notificationSystem?.showToast(
        `A ${name} appeared!`,
        4500,
        'warning'
      );
    }

    if (!options.skipSpawnBounce) {
      const trigger = kind === 'crate' ? 'burningCrateSpawned' : kind === 'chest' ? 'burningChestSpawned' : 'burningVaultSpawned';
      this.gameState.hintSystem?.notify?.(trigger, { q, r, burningVaultId: id });
    }

    return id;
  }

  trySpawnRandomItem() {
    if (!this.gameState.wave?.isActive) return;
    if (this.gameState.tutorialMode) return;

    // Same additive pattern as Gifts of the Grove: each unlocked type rolls on
    // its own chance. Later types do not replace earlier ones.
    this._trySpawnKind('crate');
    this._trySpawnKind('chest');
    this._trySpawnKind('vault');
  }

  /**
   * One independent spawn roll, like Gifts of the Grove. Chance uses this
   * kind's base rate and grows from its own unlock group, so crates keep
   * their curve after chests unlock (and both after vaults).
   * @param {'vault'|'chest'|'crate'} kind
   */
  _trySpawnKind(kind) {
    if (!isMetaItemUnlocked(this.gameState, burningContainerMetaId(kind))) return;

    const waveGroup = this.gameState.waveSystem?.currentWaveGroup || 1;
    const cfg = getBurningContainerConfig(kind);
    const minGroup = cfg?.availableAtWaveGroup ?? (kind === 'crate' ? 6 : kind === 'chest' ? 10 : 14);
    if (waveGroup < minGroup) return;

    const groupsSince = Math.max(0, waveGroup - minGroup);
    const base = cfg?.baseSpawnChancePerTick ?? (kind === 'vault' ? 0.001 : 0.002);
    const scale = cfg?.spawnChancePerWaveGroup ?? CONFIG.BURNING_VAULT?.spawnChancePerWaveGroup ?? 0.25;
    const cap = cfg?.spawnChanceCap ?? (kind === 'vault' ? 0.045 : 0.09);
    const chance = Math.min(cap, base * (1 + groupsSince * scale));
    if (chance <= 0) return;

    if (rngSim().nextFloat() >= chance) return;

    const locs = this.getValidSpawnLocations();
    if (locs.length === 0) return;

    const loc = this._pickSpawnLocation(locs);
    if (!loc) return;
    this.spawnBurningVault(loc.q, loc.r, { notifyAppear: true, kind });
  }

  /**
   * Prefer hexes nearer a fire spawner. The adjacent ring weighs the most, and
   * each ring farther out is less likely, spread across those rings so spawns
   * are not piled on the hexes touching the spawner. The falloff is tuned so
   * the average distance is about half of the old mild bias.
   * @param {{ q: number, r: number }[]} locs
   */
  _pickSpawnLocation(locs) {
    const spawners = this.gameState.fireSpawnerSystem?.getAllSpawners?.() || [];
    if (!spawners.length) return rngSim().pick(locs);

    const ringScale = burningContainerSpawnRingScale(spawners.length);
    const weights = new Array(locs.length);
    for (let i = 0; i < locs.length; i++) {
      const loc = locs[i];
      let nearest = Infinity;
      for (let s = 0; s < spawners.length; s++) {
        const d = hexDistance(loc.q, loc.r, spawners[s].q, spawners[s].r);
        if (d < nearest) nearest = d;
      }
      weights[i] = burningContainerSpawnWeight(nearest, ringScale);
    }
    return weightedPick(locs, weights, rngSim());
  }

  /**
   * Tower “water strength” for this tick (same units as dig-site accumulation).
   * @param {number} q
   * @param {number} r
   * @param {number} strength
   * @param {string} [towerId] - If a tower applied this water, it becomes a zap target.
   */
  addWaterPower(q, r, strength, towerId) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex?.hasBurningVault) return;

    const id = hex.burningVaultId;
    const item = this.items.get(id);
    if (!item?.isActive) return;

    const cur = this.waterPowerOnVaults.get(id) || 0;
    this.waterPowerOnVaults.set(id, cur + strength);

    if (towerId && burningContainerDamageReflectFraction(item) > 0) {
      this.registerTargetingTower(id, towerId);
    }
  }

  /**
   * Mark a tower as currently extinguishing this vault (refreshes zap linger).
   * @param {string} vaultId
   * @param {string} towerId
   */
  registerTargetingTower(vaultId, towerId) {
    if (!vaultId || !towerId) return;
    let map = this.targetingTowers.get(vaultId);
    if (!map) {
      map = new Map();
      this.targetingTowers.set(vaultId, map);
    }
    const item = this.items.get(vaultId);
    const linger = Math.max(0.05, Number(getBurningContainerConfig(item?.kind)?.zapLingerSeconds) || 0.5);
    const isNew = !map.has(towerId);
    map.set(towerId, linger);
    this._zapRefreshedThisFrame.add(towerId);
    if (isNew) this.considerReflectHazardHint({ vaultId });
  }

  /**
   * One-time warning when a targeting tower would take splash from a nearby
   * suppression bomb or water tank.
   * @param {{ vaultId?: string, bomb?: { q: number, r: number, level?: number, isActive?: boolean }, tank?: { q: number, r: number, typeId?: string, isActive?: boolean } }} [source]
   */
  considerReflectHazardHint(source = {}) {
    const hints = this.gameState.hintSystem;
    if (!hints || hints.hasSeen?.('firstBurningContainerSplash')) return;
    const item = this._targetedContainerInSplashRange(source);
    if (!item) return;
    const { containerName, towerName } = this._splashHintNames(item);
    hints.notify?.('burningContainerSplashDamage', {
      q: item.q,
      r: item.r,
      burningVaultId: item.id,
      containerName,
      towerName,
    });
  }

  /**
   * Plural container type and one targeting tower, for the splash warning copy.
   * @param {object} item
   */
  _splashHintNames(item) {
    const cfgName = getBurningContainerConfig(item?.kind)?.name || 'Burning Crate';
    const containerName = /s$/i.test(cfgName) ? cfgName : `${cfgName}s`;
    const targeting = this._targetingTowersFor(item);
    const tower = targeting.length
      ? targeting[Math.floor(Math.random() * targeting.length)]
      : null;
    const display = getTowerDisplayName(tower?.type);
    const towerName = display ? display.toLowerCase() : 'tower';
    return { containerName, towerName };
  }

  _targetingTowersFor(item) {
    const tmap = this.targetingTowers.get(item?.id);
    const out = [];
    if (!tmap) return out;
    const towers = this.gameState.towerSystem;
    for (const towerId of tmap.keys()) {
      const tower = towers?.getTower(towerId);
      if (tower?.isActive) out.push(tower);
    }
    return out;
  }

  /**
   * @param {{ vaultId?: string, bomb?: object, tank?: object }} source
   */
  _targetedContainerInSplashRange({ vaultId, bomb, tank } = {}) {
    const items = vaultId
      ? [this.items.get(vaultId)].filter(Boolean)
      : this.items.values();
    for (const item of items) {
      if (!item?.isActive) continue;
      if (burningContainerDamageReflectFraction(item) <= 0) continue;
      if (!this._containerHasTargetingTower(item)) continue;
      if (bomb) {
        if (this._bombReachesContainer(bomb, item)) return item;
        continue;
      }
      if (tank) {
        if (this._tankReachesContainer(tank, item)) return item;
        continue;
      }
      if (this._anySplashReachesContainer(item)) return item;
    }
    return null;
  }

  _containerHasTargetingTower(item) {
    return this._targetingTowersFor(item).length > 0;
  }

  _bombReachesContainer(bomb, item) {
    if (!bomb || bomb.isActive === false) return false;
    const radius = getSuppressionBombRadius(bomb.level);
    return hexDistance(bomb.q, bomb.r, item.q, item.r) <= radius;
  }

  _tankReachesContainer(tank, item) {
    if (!tank || tank.isActive === false) return false;
    const rings = Math.max(0, Math.floor(Number(getWaterTankTypeConfig(tank.typeId)?.explosionRings) || 0));
    return hexDistance(tank.q, tank.r, item.q, item.r) <= rings;
  }

  _anySplashReachesContainer(item) {
    const bombs = this.gameState.suppressionBombSystem?.getAllSuppressionBombs?.() || [];
    for (let i = 0; i < bombs.length; i++) {
      if (this._bombReachesContainer(bombs[i], item)) return true;
    }
    const tanks = this.gameState.waterTankSystem?.getAllWaterTanks?.() || [];
    for (let i = 0; i < tanks.length; i++) {
      if (this._tankReachesContainer(tanks[i], item)) return true;
    }
    return false;
  }

  /**
   * True when the tower's current spray or line covers this hex.
   * @param {object} tower
   * @param {number} q
   * @param {number} r
   */
  _towerAimsAt(tower, q, r) {
    const hexes = tower?.affectedHexes;
    if (!hexes) return false;
    for (let i = 0; i < hexes.length; i++) {
      const h = hexes[i];
      if (h.q === q && h.r === r && (h.q !== tower.q || h.r !== tower.r)) return true;
    }
    return false;
  }

  /**
   * Pause has no water hits. Aim refreshes bolts that still point at a container,
   * and bolts whose tower turned away are left to fade.
   */
  _refreshZapsFromAim() {
    const towers = this.gameState.towerSystem?.towers;
    if (!towers || this.items.size === 0) return;
    for (const tower of towers.values()) {
      if (!tower?.isActive) continue;
      const hexes = tower.affectedHexes;
      if (!hexes) continue;
      for (let i = 0; i < hexes.length; i++) {
        const h = hexes[i];
        if (h.q === tower.q && h.r === tower.r) continue;
        const hex = this.gridSystem.getHex(h.q, h.r);
        if (!hex?.hasBurningVault || !hex.burningVaultId) continue;
        const item = this.items.get(hex.burningVaultId);
        if (item?.isActive && burningContainerDamageReflectFraction(item) > 0) {
          this.registerTargetingTower(hex.burningVaultId, tower.id);
        }
      }
    }
  }

  /**
   * Rebuild zap bolts without touching container health or tower damage.
   * Used while the sim is paused so a rotation can fade a bolt immediately.
   * @param {number} deltaTime
   */
  updateZapLinksPaused(deltaTime) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (dt <= 0) return;
    this._refreshZapsFromAim();
    this._activeZapLinks.length = 0;
    const expired = this._zapExpiredIds;

    this.items.forEach((item) => {
      if (!item.isActive) return;
      const reflect = burningContainerDamageReflectFraction(item);
      const tmap = reflect > 0 ? this.targetingTowers.get(item.id) : null;
      if (!tmap || tmap.size === 0) return;
      const lingerMax = Math.max(0.05, Number(getBurningContainerConfig(item.kind)?.zapLingerSeconds) || 0.65);
      expired.length = 0;
      tmap.forEach((remaining, towerId) => {
        const tower = this.gameState.towerSystem?.getTower(towerId);
        if (!tower?.isActive) {
          expired.push(towerId);
          return;
        }
        const next = remaining - dt;
        if (next <= 0) {
          expired.push(towerId);
          return;
        }
        tmap.set(towerId, next);
        const aimed = this._towerAimsAt(tower, item.q, item.r);
        const refreshed = this._zapRefreshedThisFrame.has(towerId);
        this._activeZapLinks.push({
          vaultId: item.id,
          kind: normalizeBurningContainerKind(item.kind),
          vaultQ: item.q,
          vaultR: item.r,
          towerId,
          towerQ: tower.q,
          towerR: tower.r,
          dps: 0,
          fade: (aimed || refreshed) ? 1 : Math.max(0, next / lingerMax),
        });
      });
      for (let i = 0; i < expired.length; i++) tmap.delete(expired[i]);
    });
    this._zapRefreshedThisFrame.clear();
  }

  /**
   * Vault → tower shock bolts currently live (for the renderer).
   * @returns {Array<{ vaultId: string, vaultQ: number, vaultR: number, towerId: string, towerQ: number, towerR: number }>}
   */
  getActiveZapLinks() {
    return this._activeZapLinks;
  }

  /**
   * Combined shock DPS currently hitting a tower (stacks if it is spraying multiple vaults).
   * @param {string} towerId
   * @returns {number}
   */
  getZapDpsOnTower(towerId) {
    if (!towerId) return 0;
    const links = this._activeZapLinks;
    let total = 0;
    for (let i = 0; i < links.length; i++) {
      if (links[i].towerId === towerId) total += links[i].dps || 0;
    }
    return total;
  }

  /**
   * Map pickups refuse burning hexes; also ensure a failed extinguish (e.g. bad progress) can’t block the drop.
   */
  _ensureExtinguishedForRewardDrop(q, r) {
    const h0 = this.gridSystem.getHex(q, r);
    if (!h0 || !h0.isBurning) return;

    this.fireSystem?.extinguishHex(q, r, 1e12);
    const h1 = this.gridSystem.getHex(q, r);
    if (h1?.isBurning) {
      this.gridSystem.setHex(q, r, {
        isBurning: false,
        fireType: CONFIG.FIRE_TYPE_NONE,
        burnDuration: 0,
        extinguishProgress: 0,
        maxExtinguishTime: 0,
      });
    }
  }

  _rollBurningVaultPoolReward(kind = 'vault') {
    const normalized = normalizeBurningContainerKind(kind);
    const source = normalized === 'vault'
      ? (CONFIG.BURNING_VAULT_REWARD_POOL || [])
      : (CONFIG.BURNING_CHEST_REWARD_POOL || []);
    let pool = filterWeightedRewardPool(this.gameState, source);
    if (!pool.length) {
      pool = normalized === 'vault'
        ? [{ type: 'currency', weight: 1, minValue: 800, maxValue: 2000 }]
        : [{ type: 'currency', weight: 1, minValue: 50, maxValue: 140 }];
    }
    const totalWeight = pool.reduce((sum, row) => sum + (row.weight || 1), 0);
    if (totalWeight <= 0) return null;
    let roll = rngLoot().nextFloat() * totalWeight;
    let selected = pool[0];
    for (const row of pool) {
      roll -= (row.weight || 1);
      if (roll <= 0) {
        selected = row;
        break;
      }
    }
    return selected;
  }

  /**
   * @param {{ fromQ: number, fromR: number, delayMs?: number, durationMs?: number, spin?: number }} [vaultThrow]
   * @returns {{ ok: boolean, preview: { spriteCategory: 'items'|'power_ups', spriteFilename: string }|null }}
   */
  _trySpawnOnePoolRewardAt(q, r, selected, vaultThrow) {
    const itemPreview = (spriteFilename) => ({ spriteCategory: 'items', spriteFilename });
    const powerPreview = (powerUpId) => {
      const fn = getPowerUpGraphicFilename(powerUpId);
      return fn ? { spriteCategory: 'power_ups', spriteFilename: fn } : null;
    };

    const type = selected.type;
    const waterTypeId = resolveWaterTankTypeIdFromPoolRow(selected);
    if (waterTypeId) {
      const id = this.gameState.waterTankSystem?.spawnWaterTank(q, r, { typeId: waterTypeId });
      const sprite = getWaterTankTypeConfig(waterTypeId).sprite;
      return { ok: !!id, preview: id ? itemPreview(sprite) : null };
    }
    if (type === 'permanent_power_up') {
      const powerUpId = selected.powerUpId;
      if (!powerUpId || !CONFIG.POWER_UPS?.[powerUpId]) return { ok: false, preview: null };
      const id = this.gameState.tempPowerUpItemSystem?.spawnTempPowerUpItem(q, r, powerUpId, { grantPermanent: true });
      return { ok: !!id, preview: id ? powerPreview(powerUpId) : null };
    }
    if (type === 'shield') {
      let level = 1;
      if (selected.level != null && Number.isFinite(Number(selected.level))) {
        level = Math.min(4, Math.max(1, Math.round(Number(selected.level))));
      } else {
        level = rngLoot().intRange(1, 4);
      }
      const id = this.gameState.currencyItemSystem?.spawnCurrencyItem(q, r, 'shield', level, true, { fromBurningVault: true, vaultThrow });
      return { ok: !!id, preview: id ? itemPreview(`shield_${level}.png`) : null };
    }
    if (type === 'suppression_bomb') {
      let level = 1;
      if (selected.level != null && Number.isFinite(Number(selected.level))) {
        level = clampSuppressionBombLevel(selected.level);
      } else {
        level = rngLoot().int(getSuppressionBombMaxLevel()) + 1;
      }
      const id = this.gameState.currencyItemSystem?.spawnCurrencyItem(q, r, 'suppression_bomb', level, true, { fromBurningVault: true, vaultThrow });
      return { ok: !!id, preview: id ? itemPreview(`suppression_${level}.png`) : null };
    }
    if (type === 'currency' || type === 'money' || type === 'xp' || type === 'movement_token' || type === 'upgrade_plans' || type === 'specialty_plans' || type === 'tree_juice' || type === 'supercharger') {
      let value = 1;
      if (type === 'currency' || type === 'money' || type === 'xp') {
        const minV = selected.minValue ?? 1;
        const maxV = selected.maxValue ?? 50;
        value = rngLoot().intRange(minV, maxV);
      } else if (type === 'supercharger' || type === 'upgrade_plans') {
        value = Math.max(1, Math.floor(Number(selected.count) || 1));
      }
      let spriteFilename = 'currency.png';
      if (type === 'xp') spriteFilename = 'xp.png';
      else if (type === 'movement_token') spriteFilename = 'movement_token.png';
      else if (type === 'upgrade_plans') spriteFilename = 'upgrade_token.png';
      else if (type === 'specialty_plans') spriteFilename = 'special.png';
      else if (type === 'supercharger') spriteFilename = CONFIG.TOWER_SUPERCHARGE?.sprite || 'supercharger.png';
      else if (type === 'tree_juice') spriteFilename = 'town_defense.png';

      const normalizedType = type === 'money' ? 'currency' : type;
      const id = this.gameState.currencyItemSystem?.spawnCurrencyItem(q, r, normalizedType, value, true, { fromBurningVault: true, vaultThrow });
      return { ok: !!id, preview: id ? itemPreview(spriteFilename) : null };
    }
    const towerType = resolveRewardPoolTowerType(this.gameState, selected);
    if (towerType) {
      const { rangeLevel, powerLevel } = rollRandomTowerUpgradeLevels(
        selected.minUpgrades,
        selected.maxUpgrades,
      );
      const id = this.gameState.currencyItemSystem?.spawnCurrencyItem(q, r, 'tower', 1, true, {
        towerType,
        rangeLevel,
        powerLevel,
        arrivesBroken: true,
        fromBurningVault: true,
        vaultThrow,
      });
      return {
        ok: !!id,
        preview: id ? { spriteCategory: 'towers', spriteFilename: `${towerType}_range_${rangeLevel}.png` } : null,
      };
    }
    return { ok: false, preview: null };
  }

  /**
   * Unoccupied hex that can hold a vault reward. Burning hexes are skipped
   * unless `allowBurning` is set (cluster fallback when nothing else is open).
   * @param {Set<string>} reserved
   * @param {boolean} [allowBurning]
   */
  _isOpenRewardHex(q, r, reserved, allowBurning = false) {
    if (reserved && reserved.has(hexKey(q, r))) return false;
    const hex = this.gridSystem.getHex(q, r);
    if (!hex) return false;
    if (!allowBurning && hex.isBurning) return false;
    return isValidMysteryDropHex(hex);
  }

  /**
   * Nearest open reward hex, searching ring by ring. Equal-distance hexes are shuffled.
   * @param {Set<string>} reserved
   * @param {number} [minRing]
   * @param {boolean} [allowBurning]
   * @returns {{ q: number, r: number }|null}
   */
  _nearestOpenRewardHex(q, r, reserved, minRing = 0, allowBurning = false) {
    const maxRing = Math.floor(CONFIG.MAP_SIZE / 2) + 1;
    for (let ring = minRing; ring <= maxRing; ring++) {
      const hexes = rngLoot().shuffledCopy(getHexesInRing(q, r, ring));
      for (let i = 0; i < hexes.length; i++) {
        const loc = hexes[i];
        if (!isInBounds(loc.q, loc.r)) continue;
        if (this._isOpenRewardHex(loc.q, loc.r, reserved, allowBurning)) return loc;
      }
    }
    return null;
  }

  /**
   * @param {Set<string>} reserved
   * @param {boolean} [allowBurning]
   * @returns {{ q: number, r: number }|null}
   */
  _claimNearestRewardHex(q, r, reserved, minRing = 0, allowBurning = false) {
    const loc = this._nearestOpenRewardHex(q, r, reserved, minRing, allowBurning);
    if (!loc) return null;
    reserved.add(hexKey(loc.q, loc.r));
    return loc;
  }

  /**
   * Place every rolled pickup. Prefer the vault, then the nearest open hex.
   * @param {(q: number, r: number) => string|null|undefined|false} spawnAt
   */
  _spawnEachReward(q, r, count, spawnAt) {
    const reserved = new Set();
    let spawned = 0;
    let guard = 0;
    while (spawned < count && guard < 80) {
      guard++;
      const loc = this._claimNearestRewardHex(q, r, reserved);
      if (!loc) return;
      if (spawnAt(loc.q, loc.r)) spawned++;
    }
  }

  /**
   * Bucket / tank / vat for a `water_item_cluster` reward.
   * Equal odds among types unlocked this wave group. Map spawn weights are ignored,
   * so a vat is as likely as a bucket once both can appear.
   */
  _pickVaultWaterType() {
    const wg = this.gameState?.waveSystem?.currentWaveGroup || 1;
    const ids = Object.keys(CONFIG.WATER_TANK_TYPES || {}).filter((id) =>
      isWaterTankTypeAvailableAtWaveGroup(id, wg)
    );
    if (ids.length === 0) return 'water_bucket';
    return rngLoot().pick(ids);
  }

  /**
   * One outward water hex. Ring weight is shared across that ring’s open hexes
   * so closer rings stay more likely even though outer rings have more hexes.
   * @param {Set<string>} reserved
   * @param {{ q: number, r: number }[]} placed
   * @param {Map<number, number>} ringCounts
   */
  _pickOneScatteredWaterHex(originQ, originR, reserved, placed, ringCounts, minSep, perRingCap, ring1Cap, allowBurning = false) {
    const maxRing = Math.floor(CONFIG.MAP_SIZE / 2);
    const candidates = [];
    const weights = [];
    for (let ring = 1; ring <= maxRing; ring++) {
      const used = ringCounts.get(ring) || 0;
      const cap = ring === 1 ? Math.min(ring1Cap, perRingCap) : perRingCap;
      if (used >= cap) continue;
      const ringWeight = waterScatterRingWeight(ring);
      if (ringWeight <= 0) continue;
      const hexes = getHexesInRing(originQ, originR, ring);
      const eligible = [];
      for (let i = 0; i < hexes.length; i++) {
        const loc = hexes[i];
        if (!isInBounds(loc.q, loc.r)) continue;
        if (!this._isOpenRewardHex(loc.q, loc.r, reserved, allowBurning)) continue;
        if (minHexDistanceTo(loc, placed) < minSep) continue;
        eligible.push(loc);
      }
      if (eligible.length === 0) continue;
      const each = ringWeight / eligible.length;
      for (let i = 0; i < eligible.length; i++) {
        candidates.push(eligible[i]);
        weights.push(each);
      }
    }
    return weightedPick(candidates, weights, rngLoot());
  }

  /**
   * One scatter hex, loosening separation and ring caps if the strict pass misses.
   * `constraints` is mutated so later pickups keep the loosened rules.
   * @param {{ minSep: number, perRingCap: number, ring1Cap: number }} constraints
   * @param {boolean} allowBurning
   * @returns {{ q: number, r: number }|null}
   */
  _pickScatterHexWithFallback(originQ, originR, reserved, placed, ringCounts, count, constraints, allowBurning) {
    const pick = () => this._pickOneScatteredWaterHex(
      originQ, originR, reserved, placed, ringCounts,
      constraints.minSep, constraints.perRingCap, constraints.ring1Cap, allowBurning
    );
    let loc = pick();
    if (!loc && constraints.minSep > 1) {
      constraints.minSep = 1;
      loc = pick();
    }
    if (!loc) {
      constraints.perRingCap = count;
      constraints.ring1Cap = Math.min(2, count);
      loc = pick();
    }
    if (!loc) {
      constraints.ring1Cap = count;
      loc = pick();
    }
    if (!loc) loc = this._claimNearestRewardHex(originQ, originR, reserved, 1, allowBurning);
    return loc;
  }

  /**
   * Scatter pickups past the vault hex: closer rings are more likely, but items
   * stay apart and are capped per ring so they can’t pile up on the center or one ring.
   * Hexes that are not on fire are filled first. Burning hexes are used only after
   * no unburned hex is left, so a full map of fire still receives the cluster.
   * @param {Set<string>} reserved
   * @returns {{ q: number, r: number }[]}
   */
  _pickScatteredWaterHexes(originQ, originR, count, reserved) {
    const placed = [];
    const ringCounts = new Map();
    const freshConstraints = () => ({
      minSep: 2,
      perRingCap: Math.max(1, Math.ceil(count / 3)),
      ring1Cap: 1,
    });
    const open = freshConstraints();
    const burning = freshConstraints();
    let openExhausted = false;

    for (let n = 0; n < count; n++) {
      let loc = null;
      if (!openExhausted) {
        loc = this._pickScatterHexWithFallback(
          originQ, originR, reserved, placed, ringCounts, count, open, false
        );
        if (!loc) openExhausted = true;
      }
      if (!loc) {
        loc = this._pickScatterHexWithFallback(
          originQ, originR, reserved, placed, ringCounts, count, burning, true
        );
      }
      if (!loc) break;
      if (!reserved.has(hexKey(loc.q, loc.r))) reserved.add(hexKey(loc.q, loc.r));
      placed.push(loc);
      const ring = hexDistance(originQ, originR, loc.q, loc.r);
      ringCounts.set(ring, (ringCounts.get(ring) || 0) + 1);
    }
    return placed;
  }

  /**
   * Arc for every clustered pickup. They all leave the vault hex and land outward.
   * @param {number} throwIndex
   */
  _vaultThrowSpec(originQ, originR, q, r, throwIndex) {
    const dist = hexDistance(originQ, originR, q, r);
    const thrownOut = dist > 0;
    return {
      fromQ: originQ,
      fromR: originR,
      delayMs: thrownOut ? 28 + throwIndex * 46 : 0,
      durationMs: thrownOut ? 300 + dist * 68 : 260,
      spin: thrownOut ? (throwIndex % 2 === 0 ? 1 : -1) * (0.85 + (throwIndex % 3) * 0.22) : 0,
    };
  }

  _spawnVaultWaterTank(originQ, originR, q, r, throwIndex) {
    const typeId = this._pickVaultWaterType();
    return this.gameState.waterTankSystem?.spawnWaterTank(q, r, {
      typeId,
      fromMystery: true,
      vaultThrow: this._vaultThrowSpec(originQ, originR, q, r, throwIndex),
    });
  }

  /**
   * Throw every pickup outward. The vault hex is never a target: a tower still
   * aimed there would pop a center tank and chain the rest before the player
   * wants them gone. Scatter starts on the first ring.
   * @param {number} want
   * @param {(q: number, r: number, throwIndex: number) => string|null|undefined|false} spawnAt
   */
  _spawnScatteredClusterFromVault(q, r, want, spawnAt) {
    const reserved = new Set();

    // Clear leftover fire so it can’t spread into the first ring, but keep the
    // hex reserved so no cluster pickup can land on it.
    this._ensureExtinguishedForRewardDrop(q, r);
    reserved.add(hexKey(q, r));

    const spots = this._pickScatteredWaterHexes(q, r, want, reserved);
    let thrown = 0;
    for (let i = 0; i < spots.length; i++) {
      const loc = spots[i];
      if (loc.q === q && loc.r === r) continue;
      let id = spawnAt(loc.q, loc.r, thrown);
      if (!id) {
        const fallback = this._claimNearestRewardHex(q, r, reserved, 1, false)
          || this._claimNearestRewardHex(q, r, reserved, 1, true);
        if (fallback && !(fallback.q === q && fallback.r === r)) {
          id = spawnAt(fallback.q, fallback.r, thrown);
        }
      }
      if (id) thrown++;
    }
  }

  /**
   * @param {Object} selected - `water_item_cluster` pool row
   */
  _spawnWaterClusterFromVault(q, r, selected) {
    const minCount = Math.max(1, Math.floor(Number(selected.minCount) || 2));
    const maxCount = Math.max(minCount, Math.floor(Number(selected.maxCount) || 7));
    const want = rngLoot().intRange(minCount, maxCount);
    this._spawnScatteredClusterFromVault(q, r, want, (dq, dr, throwIndex) =>
      this._spawnVaultWaterTank(q, r, dq, dr, throwIndex)
    );
  }

  /**
   * @param {Object} selected - `temp_power_up_cluster` pool row
   */
  _spawnTempPowerUpClusterFromVault(q, r, selected) {
    const sys = this.gameState.tempPowerUpItemSystem;
    if (!sys?.getRandomPowerUpId?.()) return;
    const minCount = Math.max(1, Math.floor(Number(selected.minCount) || 2));
    const maxCount = Math.max(minCount, Math.floor(Number(selected.maxCount) || 7));
    const want = rngLoot().intRange(minCount, maxCount);
    this._spawnScatteredClusterFromVault(q, r, want, (dq, dr, throwIndex) => {
      const powerUpId = sys.getRandomPowerUpId?.();
      if (!powerUpId) return null;
      return sys.spawnTempPowerUpItem(dq, dr, powerUpId, {
        fromMystery: true,
        vaultThrow: this._vaultThrowSpec(q, r, dq, dr, throwIndex),
      });
    });
  }

  /**
   * Spawns the rolled reward. Clusters, and any reward whose count is greater than 1,
   * throw every pickup outward, starting on the first ring, and leave the vault
   * hex empty. A single reward (towers, one upgrade plan, and anything else with
   * count 1) stays on the vault hex.
   * @param {Object} selected - Row from {@link CONFIG.BURNING_VAULT_REWARD_POOL}
   */
  _spawnPoolRewardOnVaultHex(q, r, selected) {
    if (selected.type === 'water_item_cluster') {
      this._spawnWaterClusterFromVault(q, r, selected);
      return;
    }
    if (selected.type === 'temp_power_up_cluster') {
      this._spawnTempPowerUpClusterFromVault(q, r, selected);
      return;
    }
    const count = rewardPickupCount(selected);
    if (count > 1) {
      const single = { ...selected, count: 1 };
      delete single.minCount;
      delete single.maxCount;
      this._spawnScatteredClusterFromVault(q, r, count, (dq, dr, throwIndex) => {
        const result = this._trySpawnOnePoolRewardAt(
          dq, dr, single, this._vaultThrowSpec(q, r, dq, dr, throwIndex)
        );
        return result?.ok ? 'ok' : null;
      });
      return;
    }
    this._placeSingleRewardOnVaultHex(q, r, selected);
  }

  /**
   * One reward, on the hex the vault occupied. Fire on that hex is cleared so it
   * is not pushed out to a neighbor.
   */
  _placeSingleRewardOnVaultHex(q, r, selected) {
    this._ensureExtinguishedForRewardDrop(q, r);
    const placed = this._trySpawnOnePoolRewardAt(q, r, selected);
    if (placed?.ok) return;
    this._spawnEachReward(q, r, 1, (dq, dr) => {
      const result = this._trySpawnOnePoolRewardAt(dq, dr, selected);
      return result?.ok ? 'ok' : null;
    });
  }

  openVault(item) {
    const { q, r } = item;
    const kind = normalizeBurningContainerKind(item?.kind);
    this.destroyItem(item.id);

    const selected = this._rollBurningVaultPoolReward(kind);
    if (selected) {
      this._spawnPoolRewardOnVaultHex(q, r, selected);
    }
    addPlayerScore(this.gameState, 25);

    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('burning_vault_collected', { volume: 0.7, dedupeMs: 250 });
    }
    this.gameState.renderer?.spawnBonusItemCollectionParticles?.(q, r);
    this.gameState.bossSystem?.notifyMapItemCollected?.();
  }

  /**
   * Per-frame fire refill / water drain. Water accumulator is HP this frame
   * (towers add power×dt or burst amounts); fire is DPS × dt.
   * Each tower currently targeting this container takes
   * incoming water HP × targetingTowerDamageFraction.
   * @param {number} deltaTime
   */
  updateHealth(deltaTime) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (dt <= 0) return;

    const toOpen = [];
    const zapDamageByTower = new Map();
    this._activeZapLinks.length = 0;

    this.items.forEach((item) => {
      if (!item.isActive) return;

      const hex = this.gridSystem.getHex(item.q, item.r);
      if (!hex) return;

      let fireDps = 0;
      const powerUps = this.gameState?.player?.powerUps || {};
      const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
      const fireDamageMult = getPowerUpMultiplier('fireDamage', powerUps, tempPowerUps, this.gameState)
        * getHeroPowerFireDamageResistanceMultiplier(this.gameState);
      if (hex.isBurning) {
        const fireConfig = getFireTypeConfig(hex.fireType);
        fireDps += (fireConfig ? fireConfig.damagePerSecond : 0) * fireDamageMult;
      }
      if (hex.hasVortex) {
        fireDps +=
          (this.gameState.vortexSystem?.getDamagePerSecondAt?.(item.q, item.r) || 0) * fireDamageMult;
      }

      const waterHp = this.waterPowerOnVaults.get(item.id) || 0;
      item.health += fireDps * dt - waterHp;
      item.health = Math.max(0, Math.min(item.maxHealth, item.health));

      const reflect = burningContainerDamageReflectFraction(item);
      const tmap = reflect > 0 ? this.targetingTowers.get(item.id) : null;
      if (tmap && tmap.size) {
        const reflectedHp = Math.max(0, waterHp) * reflect;
        const reflectedDps = reflectedHp / dt;
        const expired = [];
        const lingerMax = Math.max(0.05, Number(getBurningContainerConfig(item.kind)?.zapLingerSeconds) || 0.65);
        tmap.forEach((remaining, towerId) => {
          const tower = this.gameState.towerSystem?.getTower(towerId);
          if (!tower?.isActive) {
            expired.push(towerId);
            return;
          }
          const next = remaining - dt;
          if (next <= 0) {
            expired.push(towerId);
            return;
          }
          tmap.set(towerId, next);

          if (reflectedHp > 0) {
            zapDamageByTower.set(towerId, (zapDamageByTower.get(towerId) || 0) + reflectedHp);
          }
          const aimed = this._towerAimsAt(tower, item.q, item.r);
          const refreshed = this._zapRefreshedThisFrame.has(towerId);
          this._activeZapLinks.push({
            vaultId: item.id,
            kind: normalizeBurningContainerKind(item.kind),
            vaultQ: item.q,
            vaultR: item.r,
            towerId,
            towerQ: tower.q,
            towerR: tower.r,
            dps: reflectedDps,
            fade: (aimed || refreshed) ? 1 : Math.max(0, next / lingerMax),
          });
        });
        for (let i = 0; i < expired.length; i++) tmap.delete(expired[i]);
      }

      if (item.health <= 0) {
        toOpen.push(item);
      }

      this.waterPowerOnVaults.set(item.id, 0);
    });

    if (zapDamageByTower && zapDamageByTower.size) {
      const towerSystem = this.gameState.towerSystem;
      zapDamageByTower.forEach((amount, towerId) => {
        towerSystem?.applyExternalDamage?.(towerId, amount);
      });
    }

    toOpen.forEach((item) => this.openVault(item));
    this._zapRefreshedThisFrame.clear();
  }

  /**
   * 1 Hz tick — spawning only (HP is applied in {@link updateHealth}).
   */
  update(_deltaTime) {
    this.trySpawnRandomItem();
  }

  destroyItem(itemId) {
    const item = this.items.get(itemId);
    if (!item) return;

    item.isActive = false;
    const hex = this.gridSystem.getHex(item.q, item.r);
    if (hex) {
      this.gridSystem.setHex(item.q, item.r, { isBeingSprayed: false });
    }
    this.gridSystem.removeBurningVault(item.q, item.r);
    this.items.delete(itemId);
    this.waterPowerOnVaults.delete(itemId);
    this.targetingTowers.delete(itemId);
  }

  clearAllItems() {
    this.items.forEach((item) => {
      this.gridSystem.removeBurningVault(item.q, item.r);
    });
    this.items.clear();
    this.waterPowerOnVaults.clear();
    this.targetingTowers.clear();
    this._zapRefreshedThisFrame.clear();
    this._activeZapLinks.length = 0;
  }

  getAllItems() {
    return Array.from(this.items.values());
  }

  getItem(itemId) {
    return this.items.get(itemId) || null;
  }

  getItemAt(q, r) {
    for (const item of this.items.values()) {
      if (item.q === q && item.r === r && item.isActive) return item;
    }
    return null;
  }
}

/**
 * Center grove hex is ring 1. The grove cluster is rings 1–2, and the two rings
 * around it are 3 and 4. Chests and vaults cannot spawn before ring 5.
 */
const MIN_SPAWN_HEX_DISTANCE_FROM_GROVE = 4;

function isInsideGroveSpawnBuffer(q, r) {
  return hexDistance(q, r, 0, 0) < MIN_SPAWN_HEX_DISTANCE_FROM_GROVE;
}

/**
 * Per-ring falloff for chest/vault placement, indexed by spawner count minus 1
 * (1 spawner → 0.69, 7 or more → 0.40). Distance 1 stays weight 1; each ring
 * farther multiplies by this. Chosen so the average distance to the nearest
 * spawner is about half of the old 0.92 bias, while the chance still spreads
 * over the nearer rings instead of stacking on the adjacent ring. More spawners
 * already sit closer together, so the falloff steepens with the count to keep
 * that half-distance ratio.
 */
const SPAWN_NEAR_SPAWNER_RING_SCALE_BY_COUNT = [0.69, 0.62, 0.57, 0.52, 0.46, 0.43, 0.40];

function burningContainerSpawnRingScale(spawnerCount) {
  const index = Math.min(
    SPAWN_NEAR_SPAWNER_RING_SCALE_BY_COUNT.length - 1,
    Math.max(0, (spawnerCount | 0) - 1),
  );
  return SPAWN_NEAR_SPAWNER_RING_SCALE_BY_COUNT[index];
}

function burningContainerSpawnWeight(distToSpawner, ringScale) {
  if (!Number.isFinite(distToSpawner) || distToSpawner < 1) return 1;
  return Math.pow(ringScale, distToSpawner - 1);
}

/** @param {'vault'|'chest'|'crate'|string} _kind */
function burningContainerMetaId(_kind) {
  return 'burning_vaults';
}

/**
 * Fraction of this frame's incoming water HP dealt back to each targeting tower.
 * 0 disables the shock.
 */
function burningContainerDamageReflectFraction(item) {
  return Math.max(0, Number(getBurningContainerConfig(item?.kind)?.targetingTowerDamageFraction) || 0);
}

/** Reward types that can drop several separate pickups via `count` or minCount/maxCount. */
const MULTI_PICKUP_TYPES = new Set([
  'upgrade_plans',
  'supercharger',
  'currency',
  'money',
  'shield',
  'suppression_bomb',
  'movement_token',
]);

/**
 * How many separate map pickups a non-cluster reward should drop.
 * `minCount` / `maxCount` roll a count the same way clusters do. A fixed `count`
 * (such as 3) is that many pickups. Count 1 stays a single item on the vault hex.
 * Each currency pickup still rolls its own value between minValue and maxValue.
 * @param {Object} selected
 */
function rewardPickupCount(selected) {
  if (!selected || !MULTI_PICKUP_TYPES.has(selected.type)) return 1;
  if (selected.minCount != null || selected.maxCount != null) {
    const minCount = Math.max(1, Math.floor(Number(selected.minCount ?? selected.maxCount) || 1));
    const maxCount = Math.max(minCount, Math.floor(Number(selected.maxCount ?? selected.minCount) || minCount));
    return rngLoot().intRange(minCount, maxCount);
  }
  return Math.max(1, Math.floor(Number(selected.count) || 1));
}

/**
 * Closer rings are more likely, with the peak just outside the vault so the
 * burst doesn’t sit on the center hex or fly to the map edge.
 * @param {number} ring
 */
function waterScatterRingWeight(ring) {
  if (ring <= 0) return 0;
  if (ring === 1) return 0.75;
  if (ring === 2) return 4.6;
  if (ring === 3) return 5.2;
  if (ring === 4) return 3.3;
  if (ring === 5) return 1.8;
  if (ring === 6) return 0.95;
  if (ring === 7) return 0.48;
  return Math.max(0.1, 0.48 * Math.pow(0.55, ring - 7));
}

/**
 * @param {{ q: number, r: number }} loc
 * @param {{ q: number, r: number }[]} placed
 */
function minHexDistanceTo(loc, placed) {
  let best = Infinity;
  for (let i = 0; i < placed.length; i++) {
    const d = hexDistance(loc.q, loc.r, placed[i].q, placed[i].r);
    if (d < best) best = d;
  }
  return best;
}

/**
 * @param {{ q: number, r: number }[]} items
 * @param {number[]} weights
 */
function weightedPick(items, weights, rng) {
  if (!items.length) return null;
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  if (total <= 0) return null;
  let roll = rng.nextFloat() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}
