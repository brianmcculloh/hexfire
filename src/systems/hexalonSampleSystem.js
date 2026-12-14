// Hexalon Samples — one water-collectible vial per wave. Uncollected vials stay
// on the map through later waves and only clear when the wave group ends, so a
// later wave can hold every sample from the group (up to five). The spawn time
// is chosen when the wave starts. Thirty seconds beforehand an open hex is
// chosen and dug up. A full set of five in a wave group pays a cash bonus.
// Taking one angers the fire gods: the hex and the next four rings ignite, each
// hex rolling this wave's fire spawn chances, with electricity arcing out from
// the collection hex.

import { CONFIG, getFireTypeConfig, getPowerUpMultiplier, getHeroPowerFireDamageResistanceMultiplier, isFinalSurvivalBossWaveGroup } from '../config.js';
import { isMetaItemUnlocked } from '../utils/metaProgression.js';
import { getHexesInRing } from '../utils/hexMath.js';
import { spawnItemSigil, clearItemSigils } from '../utils/itemSigils.js';
import { rngSim } from '../utils/rng.js';

let hexalonSampleIdCounter = 0;

function sampleConfig() {
  return CONFIG.HEXALON_SAMPLE || {};
}

function samplesPerGroup() {
  return Math.max(1, Math.floor(Number(sampleConfig().samplesPerGroup) || CONFIG.WAVES_PER_GROUP || 5));
}

/**
 * @param {object|null|undefined} gameState
 * @returns {number}
 */
export function getHexalonSampleStack(gameState) {
  return Math.max(0, Math.floor(Number(gameState?.player?.inventory?.hexalonSamples) || 0));
}

/** @param {object|null|undefined} gameState */
export function areHexalonSamplesUnlocked(gameState) {
  return isMetaItemUnlocked(gameState, 'hexalon_samples');
}

/**
 * Base cash for a completed set: bonusPerSample × samples × wave group.
 * Incomplete sets pay nothing.
 * @param {number} collected
 * @param {number} waveGroup
 * @returns {number}
 */
export function getHexalonSampleGroupBonus(collected, waveGroup) {
  const needed = samplesPerGroup();
  const count = Math.max(0, Math.floor(Number(collected) || 0));
  if (count < needed) return 0;
  const per = Math.max(0, Math.floor(Number(sampleConfig().bonusPerSample) || 50));
  const group = Math.max(1, Math.floor(Number(waveGroup) || 1));
  return per * needed * group;
}

export class HexalonSampleSystem {
  constructor(gridSystem, fireSystem, gameState) {
    this.gridSystem = gridSystem;
    this.fireSystem = fireSystem;
    this.gameState = gameState;
    this.items = new Map();
    /** @type {Array<{ q: number, r: number, dueAt: number, fireType: string, arc: boolean, fromQ?: number, fromR?: number }>} */
    this.pendingIgnitions = [];
    /** Bursts waiting out the collect sound before ignition starts. */
    this.pendingAnger = [];
    this.resolved = false;
    /** @type {{ q: number|null, r: number|null, spawnElapsed: number }|null} Time is rolled at wave start. Hex is chosen when the dig begins. */
    this.plan = null;
    this.previewActive = false;
    this.digAge = 0;
    this.digEmitAcc = 0;
    /** @type {Array<{ kind: string, x: number, y: number, vx: number, vy: number, life: number, maxLife: number, size: number, rot: number, vr: number, color: string }>} */
    this.digParticles = [];
  }

  /**
   * Roll this wave's spawn clock. Vials already on the map stay until collected
   * or the wave group ends. The hex is chosen later, when the dig begins.
   */
  beginWave() {
    this.pendingAnger = [];
    this.pendingIgnitions = [];
    this._clearPlan();
    if (this.gameState?.wave) this.gameState.wave.hexalonSampleCollectedThisWave = false;
    if (
      this.gameState?.tutorialMode ||
      !this.gameState?.wave?.isActive ||
      !areHexalonSamplesUnlocked(this.gameState)
    ) {
      this.resolved = true;
      return;
    }
    const spawnElapsed = this._rollSpawnElapsed();
    if (!Number.isFinite(spawnElapsed)) {
      this.resolved = true;
      return;
    }
    this.plan = { q: null, r: null, spawnElapsed };
    this.resolved = false;
  }

  /**
   * @returns {number|null}
   */
  _rollSpawnElapsed() {
    const skipFirst = Math.max(0, Number(sampleConfig().skipFirstSeconds) || 31);
    const skipLast = Math.max(0, Number(sampleConfig().skipLastSeconds) || 3);
    const duration = this._waveDuration();
    const span = duration - skipFirst - skipLast;
    if (!(span > 0)) return null;
    return skipFirst + rngSim().nextFloat() * span;
  }

  /**
   * @returns {number}
   */
  _waveDuration() {
    const wave = this.gameState?.wave;
    if (wave?.untimedSurvival || isFinalSurvivalBossWaveGroup(this.gameState)) {
      return CONFIG.WAVE_DURATION ?? 180;
    }
    if (wave?.isScenario) return wave.scenarioWaveDuration ?? CONFIG.SCENARIO_WAVE_DURATION ?? 300;
    return CONFIG.WAVE_DURATION ?? 180;
  }

  /**
   * Seconds since this wave's clock started. Null before the wave is running.
   * @returns {number|null}
   */
  _waveElapsed() {
    const wave = this.gameState?.wave;
    if (!wave?.isActive) return null;
    if (wave.untimedSurvival) return Math.max(0, Number(wave.survivalElapsed) || 0);
    const remaining = Number(wave.timeRemaining);
    if (!Number.isFinite(remaining)) return null;
    return Math.max(0, this._waveDuration() - remaining);
  }

  _pickHex() {
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    const valid = [];
    for (let q = -halfSize; q <= halfSize; q++) {
      for (let r = -halfSize; r <= halfSize; r++) {
        const hex = this.gridSystem.getHex(q, r);
        if (hex && this._isSelectableHex(hex)) valid.push({ q, r });
      }
    }
    if (valid.length === 0) return null;
    return valid[rngSim().int(valid.length)];
  }

  /**
   * Open, unburned, unoccupied ground. Paths are allowed. The grove is not.
   * @param {object|null|undefined} hex
   */
  _isSelectableHex(hex) {
    if (!hex || hex.isTown || hex.isBurning || hex.hasVortex) return false;
    return !this._hasBlockingOccupant(hex);
  }

  /**
   * The dig hex can still receive the vial after fire or a vortex reaches it.
   * @param {object|null|undefined} hex
   */
  _canHostPlannedSample(hex) {
    if (!hex || hex.isTown) return false;
    return !this._hasBlockingOccupant(hex);
  }

  /**
   * Structures and pickups. Fire and vortexes do not count — the dig hex stays
   * open to both, and can still be extinguished.
   * @param {object} hex
   */
  _hasBlockingOccupant(hex) {
    return !!(
      hex.hasTower ||
      hex.hasWaterTank ||
      hex.hasFireSpawner ||
      hex.hasTempPowerUpItem ||
      hex.hasMysteryItem ||
      hex.hasCurrencyItem ||
      hex.hasBurningVault ||
      hex.hasDungeonEntrance ||
      hex.hasArtifactItem ||
      hex.hasSixagon ||
      hex.hasDigSite ||
      hex.hasSuppressionBomb ||
      hex.hasHexalonSample
    );
  }

  /**
   * @param {number} q
   * @param {number} r
   * @param {boolean} on
   */
  _setPending(q, r, on) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !!hex.pendingHexalonSample === on) return;
    this.gridSystem.setHex(q, r, { pendingHexalonSample: on });
  }

  /**
   * @param {number} q
   * @param {number} r
   * @param {{ health?: number, maxHealth?: number, skipSpawnBounce?: boolean, silent?: boolean }} [options]
   * @returns {string|null}
   */
  spawnSample(q, r, options = {}) {
    if (!areHexalonSamplesUnlocked(this.gameState)) return null;
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !this._canHostPlannedSample(hex)) return null;

    const existing = this.getItemAt(q, r);
    if (existing) return null;

    const maxHealth = Math.max(1, Math.floor(Number(options.maxHealth ?? options.health ?? sampleConfig().health) || 4));
    const health = Math.max(0, Math.min(maxHealth, Number(options.health ?? maxHealth) || maxHealth));
    const spawnWave = Math.max(
      1,
      Math.floor(Number(options.spawnWave ?? this.gameState?.wave?.number) || 1),
    );
    const itemId = `hexalon_sample_${hexalonSampleIdCounter++}`;
    const item = {
      id: itemId,
      q,
      r,
      health,
      maxHealth,
      spawnWave,
      isActive: true,
      mysteryLandDropAtMs:
        options.skipSpawnBounce || typeof performance === 'undefined' ? undefined : performance.now(),
    };
    this.items.set(itemId, item);
    this.gridSystem.placeHexalonSample(q, r, itemId);
    if (!options.silent && typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('sample_spawns');
    }
    if (!options.silent && !options.skipSpawnBounce) {
      this.gameState.hintSystem?.notify?.('hexalonSampleSpawned', { q, r, hexalonSampleId: itemId });
    }
    return itemId;
  }

  /**
   * @param {number} deltaTime seconds
   */
  update(deltaTime) {
    this._tickPendingAnger(deltaTime);
    this._tickIgnitions();
    const wave = this.gameState?.wave;
    if (
      !wave?.isActive ||
      this.gameState?.tutorialMode ||
      this.gameState?.gameOver ||
      !areHexalonSamplesUnlocked(this.gameState)
    ) {
      return;
    }

    const waitingToSpawn = !this.resolved;
    if (waitingToSpawn) this._tickPlannedSpawn(deltaTime);
    else this._tickDigFx(deltaTime, false);
  }

  /**
   * @param {number} deltaTime seconds
   */
  _tickPlannedSpawn(deltaTime) {
    if (!this.plan || !Number.isFinite(this.plan.spawnElapsed)) {
      const spawnElapsed = this._rollSpawnElapsed();
      if (!Number.isFinite(spawnElapsed)) {
        this.resolved = true;
        return;
      }
      this.plan = { q: null, r: null, spawnElapsed };
    }
    const elapsed = this._waveElapsed();
    if (elapsed == null) return;
    const lead = Math.max(0, Number(sampleConfig().previewLeadSeconds) || 30);
    const spawnAt = this.plan.spawnElapsed;
    if (!this._hasPlanHex() && elapsed + 1e-4 >= spawnAt - lead) {
      const spawningNow = elapsed + 1e-4 >= spawnAt;
      this._beginRumble({ notify: !spawningNow });
    }
    if (elapsed + 1e-4 >= spawnAt) {
      this._spawnPlanned();
      this._tickDigFx(deltaTime, false);
      return;
    }
    if (this._hasPlanHex()) this.previewActive = true;
    if (this.previewActive) this._tickDigFx(deltaTime, true);
  }

  _hasPlanHex() {
    return !!(this.plan && Number.isFinite(this.plan.q) && Number.isFinite(this.plan.r));
  }

  /**
   * Pick an open hex and reserve it for the rest of the dig.
   * @param {{ notify?: boolean }} [options]
   */
  _beginRumble(options = {}) {
    const spot = this._pickHex();
    if (!spot || !this.plan) return;
    this.plan.q = spot.q;
    this.plan.r = spot.r;
    this._setPending(spot.q, spot.r, true);
    this.previewActive = true;
    this.digAge = 0;
    this.digEmitAcc = 0;
    spawnItemSigil('sample', spot.q, spot.r);
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('sample_charging');
    }
    if (options.notify !== false) {
      this.gameState.hintSystem?.notify?.('hexalonSampleRumble', { q: spot.q, r: spot.r });
    }
  }

  _spawnPlanned() {
    const plan = this.plan;
    this.previewActive = false;
    if (!this._hasPlanHex()) {
      this.resolved = true;
      return;
    }
    this._setPending(plan.q, plan.r, false);
    const id = this.spawnSample(plan.q, plan.r);
    this.resolved = true;
    if (!id) this.digParticles = [];
  }

  /**
   * Shake-and-dirt telegraph. Positions are pixels relative to the hex center.
   * @param {number} deltaTime seconds
   * @param {boolean} emitting
   */
  _tickDigFx(deltaTime, emitting) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (dt <= 0 && this.digParticles.length === 0) return;
    if (emitting) {
      this.digAge += dt;
      this.digEmitAcc += dt;
      const emitEvery = 0.055;
      const cap = 58;
      while (this.digEmitAcc >= emitEvery && this.digParticles.length < cap) {
        this.digEmitAcc -= emitEvery;
        this._emitDigParticle('puff');
        this._emitDigParticle('puff');
        if (this.digParticles.length < cap) this._emitDigParticle('debris');
        if (this.digParticles.length < cap) this._emitDigParticle('speck');
        if (this.digParticles.length < cap) this._emitDigParticle('speck');
        if (this.digParticles.length < cap) this._emitDigParticle('speck');
      }
    }
    const alive = [];
    for (const p of this.digParticles) {
      const grav = p.kind === 'debris' ? 340 : p.kind === 'speck' ? 260 : 70;
      p.vy += grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.life -= dt;
      if (p.life > 0) alive.push(p);
    }
    this.digParticles = alive;
  }

  /**
   * @param {'puff'|'debris'|'speck'} kind
   */
  _emitDigParticle(kind) {
    const radius = CONFIG.HEX_RADIUS || 32;
    const debris = kind === 'debris';
    const speck = kind === 'speck';
    const colors = debris || speck
      ? ['#4a3422', '#6a4b30', '#3d2c1c', '#7a5a38', '#8d6b45']
      : ['#8d6a43', '#a9845c', '#c4a574', '#6d5136', '#d7c4a2'];
    const life = speck
      ? 0.32 + Math.random() * 0.28
      : debris
        ? 0.55 + Math.random() * 0.4
        : 0.4 + Math.random() * 0.35;
    const kick = speck ? 48 : debris ? 90 : 36;
    const rise = speck ? 28 + Math.random() * 50 : debris ? 55 + Math.random() * 95 : 22 + Math.random() * 48;
    this.digParticles.push({
      kind,
      x: (Math.random() - 0.5) * radius * (speck ? 0.42 : 0.55),
      y: (Math.random() - 0.35) * radius * 0.28,
      vx: (Math.random() - 0.5) * kick,
      vy: -rise,
      life,
      maxLife: life,
      size: speck ? 0.8 + Math.random() * 1.15 : debris ? 2.2 + Math.random() * 3.4 : 5 + Math.random() * 8,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * (speck ? 14 : debris ? 10 : 2),
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }

  /**
   * Draw data for the dig telegraph. Null when the hex is quiet.
   * `progress` runs 0 → 1 over the preview lead, reaching 1 as the sample climbs out.
   * @returns {{ q: number, r: number, age: number, progress: number, shaking: boolean, particles: Array }|null}
   */
  getDigFx() {
    if (!this._hasPlanHex()) return null;
    if (!this.previewActive && this.digParticles.length === 0) return null;
    let progress = 1;
    if (this.previewActive) {
      const lead = Math.max(1, Number(sampleConfig().previewLeadSeconds) || 30);
      const elapsed = this._waveElapsed();
      const remaining = elapsed == null ? lead : this.plan.spawnElapsed - elapsed;
      progress = Math.max(0, Math.min(1, 1 - remaining / lead));
    }
    return {
      q: this.plan.q,
      r: this.plan.r,
      age: this.digAge,
      progress,
      shaking: this.previewActive,
      particles: this.digParticles,
    };
  }

  /**
   * @param {number} q
   * @param {number} r
   * @param {number} damage
   * @returns {boolean}
   */
  damageItem(q, r, damage) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasHexalonSample) return false;
    const item = this.items.get(hex.hexalonSampleId);
    if (!item || !item.isActive) return false;
    item.health = Math.max(0, item.health - damage);
    return item.health <= 0;
  }

  /**
   * @param {number} q
   * @param {number} r
   */
  checkCollection(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasHexalonSample) return;
    const item = this.items.get(hex.hexalonSampleId);
    if (!item || !item.isActive) return;
    if (item.health <= 0) this.collectItem(q, r);
  }

  /**
   * @param {number} q
   * @param {number} r
   * @returns {boolean}
   */
  collectItem(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || !hex.hasHexalonSample) return false;
    const item = this.items.get(hex.hexalonSampleId);
    if (!item || !item.isActive) return false;

    if (!this.gameState.player.inventory) this.gameState.player.inventory = {};
    const nextStack = getHexalonSampleStack(this.gameState) + 1;
    this.gameState.player.inventory.hexalonSamples = nextStack;

    if (!this.gameState.wave) this.gameState.wave = {};
    const groupCount = Math.max(0, Math.floor(Number(this.gameState.wave.hexalonSamplesThisGroup) || 0)) + 1;
    this.gameState.wave.hexalonSamplesThisGroup = groupCount;
    const spawnWave = Math.floor(Number(item.spawnWave) || 0);
    const currentWave = Math.floor(Number(this.gameState.wave.number) || 0);
    if (!spawnWave || spawnWave === currentWave) {
      this.gameState.wave.hexalonSampleCollectedThisWave = true;
    }

    const sprite = sampleConfig().sprite || 'hexalon_sample.png';
    this.gameState.notificationSystem?.addMapCollectedSpriteFloat?.(q, r, {
      spriteCategory: 'items',
      spriteFilename: sprite,
    });

    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('sample_collected');
    }

    this.gameState.renderer?.spawnBonusItemCollectionParticles?.(q, r);
    this.gameState.renderer?.spawnHexalonSampleCollectFx?.(q, r);
    this.gameState.notificationSystem?.showToast?.('Hexalon Sample collected!', 2800, 'positive');

    this._removeItem(item.id);
    this.gridSystem.setHex(q, r, { isBeingSprayed: false });
    const delayMs = Math.max(0, Number(sampleConfig().ignitionDelayMs) || 0);
    this.pendingAnger.push({ q, r, remainingMs: delayMs });

    if (typeof window !== 'undefined' && window.updateInventory) window.updateInventory();
    if (typeof window !== 'undefined' && window.updateUI) window.updateUI();

    this.gameState.runStats?.recordMapItemCollection?.('hexalon_sample', { q, r, stack: nextStack });
    this.gameState.bossSystem?.notifyMapItemCollected?.();
    return true;
  }

  /**
   * Hold the fire-god burst until the collect sound has had a moment.
   * @param {number} deltaTime seconds
   */
  _tickPendingAnger(deltaTime) {
    if (!this.pendingAnger.length) return;
    const dtMs = Math.max(0, Number(deltaTime) || 0) * 1000;
    const waiting = [];
    for (const burst of this.pendingAnger) {
      burst.remainingMs -= dtMs;
      if (burst.remainingMs <= 0) this._beginAnger(burst.q, burst.r);
      else waiting.push(burst);
    }
    this.pendingAnger = waiting;
  }

  /**
   * Play the ignition sound and start the outward burn.
   * @param {number} q
   * @param {number} r
   */
  _beginAnger(q, r) {
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('sample_ignition');
    }
    this.gameState.renderer?.spawnHexalonAngerBurst?.(q, r);
    this._angerTheFireGods(q, r);
  }

  /**
   * One fire type for one hex, using this wave's spawn chances (same roll as lightning).
   * @returns {string}
   */
  _rollIgnitionFireType() {
    return this.fireSystem?.getRandomFireType?.() || CONFIG.FIRE_TYPE_CINDER;
  }

  /**
   * Ignite the collection hex, then the next four rings. Each hex rolls its own
   * fire type from this wave's spawn chances. A few hexes anywhere in that area
   * stay unburned.
   * @param {number} q
   * @param {number} r
   */
  _angerTheFireGods(q, r) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const delays = sampleConfig().ringDelaysMs || [0, 55, 120, 190, 265];
    const ringCount = Math.max(1, Math.floor(Number(sampleConfig().ringCount) || 4));
    const unburnedMin = Math.max(0, Math.floor(Number(sampleConfig().unburnedMin) ?? 3));
    const unburnedMax = Math.max(unburnedMin, Math.floor(Number(sampleConfig().unburnedMax) ?? 6));

    this.pendingIgnitions.push({
      q,
      r,
      dueAt: now + (Number(delays[0]) || 0),
      fireType: this._rollIgnitionFireType(),
      arc: false,
    });

    /** @type {Array<Array<{ q: number, r: number }>>} */
    const byRing = [];
    /** @type {Array<{ q: number, r: number }>} */
    const area = [];
    for (let ring = 1; ring <= ringCount; ring++) {
      const candidates = getHexesInRing(q, r, ring).filter((hex) => this._canIgnite(hex.q, hex.r));
      byRing.push(candidates);
      for (const hex of candidates) area.push(hex);
    }

    const spared = new Set();
    if (area.length > 0) {
      const skipWanted = rngSim().intRange(unburnedMin, unburnedMax);
      const skip = Math.min(skipWanted, area.length);
      const shuffled = rngSim().shuffledCopy(area);
      for (let i = 0; i < skip; i++) spared.add(`${shuffled[i].q},${shuffled[i].r}`);
    }

    for (let ring = 1; ring <= ringCount; ring++) {
      const dueAt = now + (Number(delays[ring]) || ring * 70);
      for (const hex of byRing[ring - 1]) {
        if (spared.has(`${hex.q},${hex.r}`)) continue;
        this.pendingIgnitions.push({
          q: hex.q,
          r: hex.r,
          dueAt,
          fireType: this._rollIgnitionFireType(),
          arc: true,
          fromQ: q,
          fromR: r,
        });
      }
    }
    this._tickIgnitions();
  }

  /**
   * @param {number} q
   * @param {number} r
   */
  _canIgnite(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || hex.hasFireSpawner || hex.hasSixagon) return false;
    return true;
  }

  _tickIgnitions() {
    if (!this.pendingIgnitions.length) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const waiting = [];
    for (const job of this.pendingIgnitions) {
      if (now < job.dueAt) {
        waiting.push(job);
        continue;
      }
      this.fireSystem?.igniteHex?.(job.q, job.r, job.fireType, true, false, { spawnLightning: false });
      if (job.arc) {
        this.gameState.renderer?.spawnHexalonIgnitionArc?.(job.fromQ, job.fromR, job.q, job.r);
      }
    }
    this.pendingIgnitions = waiting;
  }

  /** Finish a burst that is still waiting or in flight when the wave ends. */
  flushIgnitions() {
    if (this.pendingAnger.length) {
      const waiting = this.pendingAnger;
      this.pendingAnger = [];
      for (const burst of waiting) this._beginAnger(burst.q, burst.r);
    }
    if (!this.pendingIgnitions.length) return;
    const jobs = this.pendingIgnitions;
    this.pendingIgnitions = [];
    for (const job of jobs) {
      this.fireSystem?.igniteHex?.(job.q, job.r, job.fireType, true, false, { spawnLightning: false });
      if (job.arc) {
        this.gameState.renderer?.spawnHexalonIgnitionArc?.(job.fromQ, job.fromR, job.q, job.r);
      }
    }
  }

  /**
   * @param {number} deltaTime
   */
  updateHealth(deltaTime) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (dt <= 0) return;
    const doomed = [];
    this.items.forEach((item) => {
      if (!item.isActive) return;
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
        damagePerSecond += (this.gameState.vortexSystem?.getDamagePerSecondAt?.(item.q, item.r) || 0) * fireDamageMult;
      }
      item.health = Math.max(0, item.health - dt * damagePerSecond);
      if (item.health <= 0) doomed.push(item);
    });

    for (const item of doomed) {
      try {
        this.gameState?.renderer?.spawnFireExplosionParticles?.(item.q, item.r, 'tempPowerUp');
      } catch (e) {
        // ignore render side errors
      }
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('destroyed');
      }
      this._removeItem(item.id);
    }
  }

  /**
   * @param {string} itemId
   */
  _removeItem(itemId) {
    const item = this.items.get(itemId);
    if (!item) return;
    item.isActive = false;
    const hex = this.gridSystem.getHex(item.q, item.r);
    if (hex) this.gridSystem.setHex(item.q, item.r, { isBeingSprayed: false });
    this.gridSystem.removeHexalonSample(item.q, item.r);
    this.items.delete(itemId);
  }

  getAllItems() {
    return Array.from(this.items.values());
  }

  /**
   * @param {string} itemId
   */
  getItem(itemId) {
    return this.items.get(itemId) || null;
  }

  /**
   * @param {number} q
   * @param {number} r
   */
  getItemAt(q, r) {
    for (const item of this.items.values()) {
      if (item.q === q && item.r === r && item.isActive) return item;
    }
    return null;
  }

  /** Drop this wave's dig preview. Spawned vials stay on the map. */
  endWave() {
    this.pendingAnger = [];
    this.pendingIgnitions = [];
    this._clearPlan();
    this.resolved = true;
  }

  clearAllItems() {
    this._clearRuntime();
    this._clearPlan();
  }

  _clearRuntime() {
    this.pendingAnger = [];
    this.pendingIgnitions = [];
    this.items.forEach((item) => {
      this.gridSystem.removeHexalonSample(item.q, item.r);
    });
    this.items.clear();
  }

  _clearPlan() {
    if (this._hasPlanHex()) {
      this._setPending(this.plan.q, this.plan.r, false);
      clearItemSigils(['sample']);
    }
    this.plan = null;
    this.previewActive = false;
    this.digAge = 0;
    this.digEmitAcc = 0;
    this.digParticles = [];
  }

  /** New run: drop map vials and the in-progress wave-group tally. The stack lives on inventory. */
  resetRun() {
    this.clearAllItems();
    this.resolved = true;
    if (this.gameState?.wave) {
      this.gameState.wave.hexalonSamplesThisGroup = 0;
      this.gameState.wave.hexalonSampleCollectedThisWave = false;
    }
  }

  serializeState() {
    const hasClock = !this.resolved && this.plan && Number.isFinite(this.plan.spawnElapsed);
    const plan = hasClock
      ? {
          spawnElapsed: this.plan.spawnElapsed,
          q: this._hasPlanHex() ? this.plan.q : null,
          r: this._hasPlanHex() ? this.plan.r : null,
        }
      : null;
    return {
      resolved: !!this.resolved,
      plan,
      items: this.getAllItems().map((item) => ({
        q: item.q,
        r: item.r,
        health: item.health,
        maxHealth: item.maxHealth,
        spawnWave: Math.max(1, Math.floor(Number(item.spawnWave) || 0)) || undefined,
      })),
    };
  }

  /**
   * @param {object|null|undefined} state
   */
  restoreState(state) {
    this.clearAllItems();
    if (!state || typeof state !== 'object') {
      this.resolved = true;
      return;
    }
    this.resolved = !!state.resolved;
    const plan = state.plan;
    if (plan && Number.isFinite(plan.spawnElapsed)) {
      const q = Number.isFinite(plan.q) ? plan.q : null;
      const r = Number.isFinite(plan.r) ? plan.r : null;
      this.plan = { q, r, spawnElapsed: plan.spawnElapsed };
      if (q != null && r != null) this._setPending(q, r, true);
    }
    const rows = Array.isArray(state.items) ? state.items : [];
    for (const row of rows) {
      if (row == null || row.q == null || row.r == null) continue;
      this.spawnSample(row.q, row.r, {
        health: row.health,
        maxHealth: row.maxHealth,
        spawnWave: row.spawnWave,
        skipSpawnBounce: true,
        silent: true,
      });
    }
    if (this.resolved) this._clearPlan();
  }
}
