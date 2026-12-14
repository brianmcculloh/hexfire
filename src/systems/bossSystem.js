// Boss System - Manages boss waves and boss abilities

import {
  CONFIG,
  getFireSpawnProbabilities,
  getFireTypeStrengthRank,
  pickFireTypeFromSpawnProbabilities,
  getBossPatternForWaveGroup,
  getBossPatternByName,
  applyBossFireTypeProbabilityCap,
  applyBossWeakSpawnProbZeroAfterFinalGroup,
} from '../config.js';
import { getHexesInRing, getHexInDirection, isInBounds, getNeighbors, hexKey, hexDistance, axialToPixel } from '../utils/hexMath.js';
import { triggerBossAbilityFx, cancelPendingScreenShakes } from '../utils/bossAbilityFx.js';
import { spawnAshFireballSigil, tickAshFireballSigils, warmAshFireballSigil, ASH_FIREBALL_SIGIL_LEAD_MS } from '../utils/ashFireballSigil.js';
import {
  spawnBossSigil,
  tickBossSigils,
  warmBossSigil,
  findOpenBossSigil,
  retimeBossSigil,
  addBossSigilImpact,
  hexDirectionAngle,
  meteorSigilSize,
  doomSigilSize,
  DOOM_SIGIL_SIZES,
  SIGIL_SIZE,
  HOLY_SIGIL_LEAD_MS,
  CURSE_SIGIL_LEAD_MS,
  MARK_SIGIL_LEAD_MS,
  METEOR_SIGIL_LEAD_MS,
  DOOM_SIGIL_LEAD_MS,
  BREATH_SIGIL_LEAD_MS,
} from '../utils/bossSigils.js';
import { triggerChromaticAberration } from '../utils/chromaticAberration.js';
import { rngSim } from '../utils/rng.js';
import {
  CAST_GROW_SEC,
  CAST_PRE_FIRE_SEC,
  CAST_SPEECH_HOLD_LARGE_SEC,
  CAST_SPEECH_LEAD_SEC,
  CAST_VISUAL_LEAD_SEC,
} from '../utils/bossAbilityFloatFx.js';

/** Per-boss ability counters swapped when a summoned boss casts (keeps main + summoned state isolated). */
const BOSS_ACTIVATION_COUNTER_KEYS = [
  'serpentineCharActivationCount',
  'collapsingFireActivationCount',
  'barrageOfFlamesActivationCount',
  'arrayOfFlamesActivationCount',
  'firelashActivationCount',
  'fireBreatheHexIndex',
  'fireBreatheSoundIndex',
  'fireBreatheActivationCount',
  'purifyActivationCount',
  'doomfireActivationCount',
];

/** Interval-ability type → counter incremented once per cast of that ability. */
const ABILITY_TYPE_ACTIVATION_COUNTER = {
  'serpentine-char': 'serpentineCharActivationCount',
  'collapsing-fire': 'collapsingFireActivationCount',
  'barrage-of-flames': 'barrageOfFlamesActivationCount',
  'array-of-flames': 'arrayOfFlamesActivationCount',
  firelash: 'firelashActivationCount',
  'fire-breathe': 'fireBreatheActivationCount',
  purify: 'purifyActivationCount',
  doomfire: 'doomfireActivationCount',
};

/**
 * Where an interval clock sits after `activeSeconds` of running.
 * A completed cycle leaves timer at 0 (that cast already happened).
 * Barrage holds report remaining hold time instead of starting the next wait.
 * @param {Object} ability
 * @param {number} activeSeconds
 * @returns {{ timer: number, fires: number, interval: number, barrageRemainingSec: number|null }}
 */
export function projectAbilityClock(ability, activeSeconds) {
  const active = Math.max(0, Number(activeSeconds) || 0);
  const type = ability?.type;

  if (type === 'firelash') {
    const intervals = ability.params?.intervals ?? [25, 20, 15, 10, 8, 6, 5, 4, 3, 2, 1];
    let remaining = active;
    let fires = 0;
    while (fires < 100000) {
      const interval = Number(intervals[Math.min(fires, intervals.length - 1)]);
      if (!(interval > 0)) break;
      if (remaining < interval) {
        return { timer: remaining, fires, interval, barrageRemainingSec: null };
      }
      remaining -= interval;
      fires++;
    }
    const interval = Number(intervals[intervals.length - 1]) || 0;
    return { timer: 0, fires, interval, barrageRemainingSec: null };
  }

  if (type === 'barrage-of-flames') {
    const interval = Number(ability.interval) || 0;
    const params = ability.params || {};
    const starting = params.startingDuration ?? 3;
    const increment = params.durationIncrement ?? 1;
    let remaining = active;
    let fires = 0;
    if (!(interval > 0)) {
      return { timer: 0, fires: 0, interval: 0, barrageRemainingSec: null };
    }
    while (fires < 100000) {
      if (remaining < interval) {
        return { timer: remaining, fires, interval, barrageRemainingSec: null };
      }
      remaining -= interval;
      const duration = starting + fires * increment;
      fires++;
      if (!(duration > 0) || remaining < duration) {
        return {
          timer: interval,
          fires,
          interval,
          barrageRemainingSec: Math.max(0, duration - remaining),
        };
      }
      remaining -= duration;
    }
    return { timer: 0, fires, interval, barrageRemainingSec: null };
  }

  const interval = Number(ability?.interval) || 0;
  if (!(interval > 0)) {
    return { timer: 0, fires: 0, interval: 0, barrageRemainingSec: null };
  }
  const fires = Math.floor(active / interval + 1e-9);
  let timer = active - fires * interval;
  if (timer < 0 || interval - timer < 1e-6) {
    return { timer: 0, fires: timer < 0 ? fires : fires + 1, interval, barrageRemainingSec: null };
  }
  return { timer, fires, interval, barrageRemainingSec: null };
}

export class BossSystem {
  constructor(gridSystem, fireSystem, gameState = null) {
    this.gridSystem = gridSystem;
    this.fireSystem = fireSystem;
    this.gameState = gameState;
    
    // Boss state
    this.isBossWave = false;
    this.currentWaveGroup = 1;
    this.bossPattern = null;
    this.abilityTimers = []; // Array of timers, one per ability { timer, ability }
    this.pendingIgnitions = []; // Array of {q, r, delay} for staggered ignitions
    // pendingStokes: {q, r, delay, maxFireType}. pendingHellStokeVortexes follows those strikes.
    this.clearStokeQueue();
    this.pendingTriggerQueue = []; // Queue of trigger events to fire after modal closes
    this.lastWaveNumber = 0; // Track wave number to detect wave changes
    this.serpentineCharActivationCount = 0; // Tracks how many times serpentine char has fired this boss wave (for length scaling)
    this.collapsingFireActivationCount = 0; // Tracks how many times collapsing fire has fired (for ring offset)
    this.barrageOfFlamesActivationCount = 0; // Tracks how many times barrage of flames has fired (for scaling)
    this.arrayOfFlamesActivationCount = 0; // Tracks rotation pattern for array of flames (0, 1, 2, 0, ...)
    this.firelashActivationCount = 0; // Tracks firelash activations for progressive interval
    this.fireBreatheHexIndex = 0; // Position in row-by-row sweep for fire-breathe
    this.fireBreatheSoundIndex = 0; // Alternates fire-breathe / fire-breathe-2 SFX each cast
    this.fireBreatheActivationCount = 0; // Casts completed this wave (scales hexes per activation)
    this.purifyActivationCount = 0; // Every 3rd firing does triple strike, then escalating path-end fast vortexes
    this.castingState = 'idle'; // 'idle', 'announcing', 'entering', 'active', 'exiting'
    this.castingAnimationStart = 0; // When current animation phase started
    this.castingDuration = 0; // Total casting duration (spell effect time)
    this.currentCastingAbility = null; // The ability currently being cast (for animation/text)
    /** Summoned boss fighting alongside the main boss (e.g. King of Flame summon). */
    this.summonedBoss = null;
    this.firedSummonTriggers = new Set();
    this.summonAnimationTriggered = {};
    this._activeCaster = 'main';
    this._savedMainActivationCounters = null;
    /** Provoked burn: delay offset so multiple map pickups in one tick chain separate grove strikes */
    this.provokedBurnChainOffsetMs = 0;
    this._provokedBurnNextShakeAt = 0;
    /** Scheduled provoked-burn SFX timeouts (cancelled on wave end). */
    this._provokedBurnSfxTimeoutIds = [];
  }

  /** Cancel queued/playing provoked-burn SFX (wave end, load, retry). */
  cancelProvokedBurnSfx() {
    for (const id of this._provokedBurnSfxTimeoutIds) {
      clearTimeout(id);
    }
    this._provokedBurnSfxTimeoutIds.length = 0;
    if (typeof window !== 'undefined' && window.AudioManager?.stopSFXKey) {
      window.AudioManager.stopSFXKey('provoked-burn');
      window.AudioManager.stopSFXKey('sigil-provoked-burn');
    }
  }

  /**
   * Drop in-flight boss wave effects when a wave ends (scheduled SFX, pending ignitions).
   */
  onWaveCompleteCleanup() {
    this.cancelProvokedBurnSfx();
    cancelPendingScreenShakes();
    this.pendingIgnitions = [];
    this.clearStokeQueue();
    this.provokedBurnChainOffsetMs = 0;
    this._provokedBurnNextShakeAt = 0;
    this.resetBossCastingVisualState();
    this.resetSummonedCastingVisualState();
  }

  /**
   * Check if current wave is a boss wave (5th wave of group)
   * @returns {boolean} True if boss wave
   */
  checkBossWave() {
    if (!this.gameState?.waveSystem) return false;
    
    const waveInGroup = this.gameState.waveSystem.waveInGroup || 1;
    const currentWaveGroup = this.gameState.waveSystem.currentWaveGroup || 1;
    const waveNumber = this.gameState.wave?.number || 1;
    
    // Boss wave is the 5th wave (last wave of group)
    const isBoss = waveInGroup === CONFIG.WAVES_PER_GROUP;
    
    // Track wave number to detect when wave changes (for reset)
    const lastWaveNumber = this.lastWaveNumber || 0;
    const waveChanged = waveNumber !== lastWaveNumber;
    this.lastWaveNumber = waveNumber;
    
    if (isBoss && !this.isBossWave) {
      // Just became a boss wave - initialize
      this.isBossWave = true;
      this.currentWaveGroup = currentWaveGroup;
      this.bossPattern = getBossPatternForWaveGroup(currentWaveGroup);
      this.resetActivationCounters();
      this.resetBossCastingVisualState();
      this.clearSummonedBoss();
      this.firedSummonTriggers = new Set();
      this.summonAnimationTriggered = {};
      this.initAbilityTimers();
      this.pendingIgnitions = [];
      this.clearStokeQueue();
      this.provokedBurnChainOffsetMs = 0;
      this._provokedBurnNextShakeAt = 0;
    } else if (!isBoss && this.isBossWave) {
      // No longer a boss wave - reset
      this.isBossWave = false;
      this.bossPattern = null;
      this.resetActivationCounters();
      this.abilityTimers = [];
      this.pendingIgnitions = [];
      this.clearStokeQueue();
      this.provokedBurnChainOffsetMs = 0;
      this._provokedBurnNextShakeAt = 0;
      this.resetBossCastingVisualState();
      this.clearSummonedBoss();
      this.firedSummonTriggers = new Set();
      this.summonAnimationTriggered = {};
    } else if (isBoss && this.currentWaveGroup !== currentWaveGroup) {
      // Wave group changed while still in boss wave
      this.currentWaveGroup = currentWaveGroup;
      this.bossPattern = getBossPatternForWaveGroup(currentWaveGroup);
      this.resetActivationCounters();
      this.resetBossCastingVisualState();
      this.clearSummonedBoss();
      this.firedSummonTriggers = new Set();
      this.summonAnimationTriggered = {};
      this.initAbilityTimers();
      this.pendingIgnitions = [];
      this.clearStokeQueue();
      this.provokedBurnChainOffsetMs = 0;
      this._provokedBurnNextShakeAt = 0;
    } else if (isBoss && waveChanged) {
      // Same boss wave but wave number changed (wave restarted or new wave started)
      this.resetActivationCounters();
      this.resetBossCastingVisualState();
      this.clearSummonedBoss();
      this.firedSummonTriggers = new Set();
      this.summonAnimationTriggered = {};
      this.initAbilityTimers();
      this.pendingIgnitions = [];
      this.clearStokeQueue();
      this.provokedBurnChainOffsetMs = 0;
      this._provokedBurnNextShakeAt = 0;
    }
    
    return isBoss;
  }

  /**
   * Boss mechanics (interval + trigger abilities) only apply on the boss wave (last wave of each group).
   */
  isBossWaveStage() {
    const wpg = CONFIG.WAVES_PER_GROUP || 5;
    const waveInGroup = this.gameState?.waveSystem?.waveInGroup || 1;
    return waveInGroup === wpg;
  }

  /** Pre-render the sigils this boss can cast (Legion included) so no cast frame builds them. */
  warmAbilitySigils(pattern = this.bossPattern) {
    const types = new Map();
    for (const ability of pattern?.abilities || []) {
      types.set(ability.type, ability);
      if (ability.type === 'legion') {
        for (const entry of ability.params?.abilitySubset || []) {
          const type = typeof entry === 'string' ? entry : entry?.type;
          if (type && !types.has(type)) types.set(type, entry?.params ? entry : null);
        }
      }
    }
    if (types.has('fireball')) warmAshFireballSigil();
    if (types.has('holy-fire')) warmBossSigil('holy', SIGIL_SIZE.holy);
    if (types.has('cursefire')) warmBossSigil('curse', SIGIL_SIZE.curse);
    if (types.has('provoked-burn')) warmBossSigil('provoked', SIGIL_SIZE.provoked);
    if (types.has('mark-of-flame')) warmBossSigil('mark', SIGIL_SIZE.mark);
    if (types.has('purify')) warmBossSigil('purify', SIGIL_SIZE.purify);
    if (types.has('doomfire')) for (const size of DOOM_SIGIL_SIZES) warmBossSigil('doom', size);
    if (types.has('fire-breathe')) warmBossSigil('breath', SIGIL_SIZE.breath);
    if (types.has('summon-boss')) warmBossSigil('summon', SIGIL_SIZE.summon);
    if (types.has('meteor-strike')) {
      const rings = types.get('meteor-strike')?.params?.clusterRingCounts || [2, 3, 4, 5];
      for (const ringCount of rings) warmBossSigil('meteor', meteorSigilSize(ringCount));
    }
  }

  /**
   * Initialize ability timers from the boss pattern's abilities array
   * Only abilities with an interval are added to the timer loop (trigger-only abilities fire via triggerBossAbilities)
   */
  initAbilityTimers() {
    this.abilityTimers = [];
    if (!this.bossPattern?.abilities) return;
    this.warmAbilitySigils();
    this.bossPattern.abilities.forEach(ability => {
      if (ability.type === 'summon-boss') return;
      if (ability.interval != null && ability.interval > 0) {
        // Firelash: use intervals[0] for the first wait (ignore top-level interval)
        if (ability.type === 'firelash') {
          const intervals = ability.params?.intervals ?? [25, 20, 15, 10, 8, 6, 5, 4, 3, 2, 1];
          ability.interval = intervals[0];
        }
        this.abilityTimers.push({ timer: 0, ability, animationTriggered: false });
      }
    });
  }

  /**
   * Update boss system (call every frame with deltaTime)
   * @param {number} deltaTime - Time elapsed in seconds
   */
  update(deltaTime) {
    // Reset provoked-burn chain offset each frame (tower/item collects run before boss.update in gameLoop).
    // Keep _provokedBurnNextShakeAt across frames so rapid pickups still get gapped shakes.
    this.provokedBurnChainOffsetMs = 0;

    // Always process pending ignitions and stokes (triggered abilities may add these outside boss wave)
    tickAshFireballSigils(deltaTime);
    tickBossSigils(deltaTime);
    this.processPendingIgnitions(deltaTime);
    this.processPendingStokes(deltaTime);
    this.processPurifyPathVortexes(deltaTime);

    // Check if we're in a boss wave
    if (!this.checkBossWave() || !this.bossPattern) {
      return;
    }

    // Only update if wave is active (not in placement phase)
    if (!this.gameState?.wave?.isActive) {
      // Boss wave placement / between-waves: update() used to return here without advancing
      // casting animation, so the boss could stay visually "mid-cast" from the prior wave or session.
      this.cancelProvokedBurnSfx();
      this.resetBossCastingVisualState();
      this.resetSummonedCastingVisualState();
      return;
    }

    this.updateSummonTriggers();

    // Update casting animation state
    this.updateCastingAnimation(deltaTime);
    this.updateSummonedCastingAnimation(deltaTime);

    // Update each ability timer independently
    const waveElapsed = this.getWaveElapsedSeconds();
    for (const at of this.abilityTimers) {
      this._armSavedBarrageHold(at);
      // Barrage-of-flames: timer doesn't reset until barrage duration ends
      if (at.ability.type === 'barrage-of-flames' && at.barrageEndTime != null) {
        if (Date.now() >= at.barrageEndTime) {
          at.timer = 0;
          at.barrageEndTime = null;
        }
        continue;
      }

      const intervalTriggerAt = this._getAbilityIntervalTriggerAt(at.ability);
      if (waveElapsed < intervalTriggerAt) {
        continue;
      }

      at.timer += deltaTime;

      // Speech, then the grow, then the hit. Skip the lead if the wave ends first.
      const timeUntilAbilityFires = at.ability.interval - at.timer;
      const waveTimeRemaining = this.gameState?.wave?.untimedSurvival
        ? Infinity
        : (this.gameState?.wave?.timeRemaining ?? Infinity);
      const waveEndsBeforeAbility = waveTimeRemaining <= timeUntilAbilityFires;
      const visualLead = Math.min(CAST_VISUAL_LEAD_SEC, at.ability.interval);
      if (at.timer >= at.ability.interval - visualLead && !at.animationTriggered && this.castingState === 'idle' && !waveEndsBeforeAbility) {
        at.animationTriggered = true;
        const speechLead = Math.max(0, timeUntilAbilityFires - CAST_PRE_FIRE_SEC);
        this._beginCasterVisual(this, at.ability, speechLead);
        // Purify's map pentagram telegraphs every cast during the wind-up (no hex target needed).
        if (at.ability.type === 'purify') {
          spawnBossSigil('purify', { q: 0, r: 0, size: SIGIL_SIZE.purify, impacts: [Math.max(0.2, timeUntilAbilityFires)] });
        }
      }

      // Check if it's time for this ability to fire
      if (at.timer >= at.ability.interval) {
        this.castBossAbility(at.ability);
        if (at.ability.type === 'barrage-of-flames') {
          const params = at.ability.params || {};
          const duration = (params.startingDuration ?? 3) + this.barrageOfFlamesActivationCount * (params.durationIncrement ?? 1);
          at.barrageEndTime = Date.now() + duration * 1000;
          this.barrageOfFlamesActivationCount++;
        } else if (at.ability.type === 'firelash') {
          this.firelashActivationCount++;
          const params = at.ability.params || {};
          const intervals = params.intervals ?? [25, 20, 15, 10, 8, 6, 5, 4, 3, 2, 1];
          const nextIndex = Math.min(this.firelashActivationCount, intervals.length - 1);
          at.ability.interval = intervals[nextIndex];
          at.timer = 0;
        } else {
          at.timer = 0;
        }
        at.animationTriggered = false;
      }
    }

    if (this.summonedBoss?.abilityTimers) {
      this.updateSummonedAbilityTimers(deltaTime);
    }
  }

  /**
   * Queue a trigger event to fire when the player resumes (e.g. after a modal)
   * @param {string} triggerEvent - The event name
   */
  queueTriggerAbility(triggerEvent) {
    this.pendingTriggerQueue.push(triggerEvent);
  }

  /**
   * Fire any queued trigger abilities (call when player resumes after modal)
   */
  flushQueuedTriggerAbilities() {
    while (this.pendingTriggerQueue.length > 0) {
      const event = this.pendingTriggerQueue.shift();
      this.triggerBossAbilities(event);
    }
  }

  /**
   * Clear boss power-up / cast visuals when not in an active wave (e.g. boss-wave placement).
   */
  resetBossCastingVisualState() {
    this.castingState = 'idle';
    this.castingAnimationStart = 0;
    this.castingDuration = 0;
    this.currentCastingAbility = null;
    this._nameplatePresentedFor = null;
  }

  resetSummonedCastingVisualState() {
    if (!this.summonedBoss) return;
    this.summonedBoss.castingState = 'idle';
    this.summonedBoss.castingAnimationStart = 0;
    this.summonedBoss.castingDuration = 0;
    this.summonedBoss.currentCastingAbility = null;
    this.summonedBoss._nameplatePresentedFor = null;
  }

  clearSummonedBoss() {
    this.summonedBoss = null;
    if (this.gameState?.renderer?.clearSummonedBossVisualRelics) {
      this.gameState.renderer.clearSummonedBossVisualRelics();
    }
  }

  createEmptyActivationCounters() {
    const counters = {};
    for (const key of BOSS_ACTIVATION_COUNTER_KEYS) {
      counters[key] = 0;
    }
    return counters;
  }

  /** Reset per-boss ability progression counters (e.g. collapsing-fire ring index). */
  resetActivationCounters() {
    for (const key of BOSS_ACTIVATION_COUNTER_KEYS) {
      this[key] = 0;
    }
  }

  /** Pull barrage deadlines earlier (or later) when sim time runs ahead of real time. */
  shiftWallClockDeadlines(aheadMs) {
    const shift = (timers) => {
      if (!Array.isArray(timers)) return;
      for (const at of timers) {
        if (at.barrageEndTime != null) at.barrageEndTime -= aheadMs;
      }
    };
    shift(this.abilityTimers);
    shift(this.summonedBoss?.abilityTimers);
  }

  /**
   * Turn a saved barrage hold into a wall-clock deadline on the first running frame.
   * Arming at resume (not at load) keeps the pause-until-resume screen from eating the hold.
   * @param {{ barrageRemainingSec?: number|null, barrageEndTime?: number|null, timer: number }} at
   */
  _armSavedBarrageHold(at) {
    if (at.barrageRemainingSec == null) return;
    const remaining = Number(at.barrageRemainingSec);
    at.barrageRemainingSec = null;
    if (!Number.isFinite(remaining) || remaining <= 0) {
      at.timer = 0;
      at.barrageEndTime = null;
      return;
    }
    at.barrageEndTime = Date.now() + remaining * 1000;
  }

  /**
   * Drop in-flight boss wave state so the next wave starts its pattern from zero.
   * Mid-wave loads use {@link restorePatternState} instead of this.
   */
  resetBossWaveForLoadOrRetry() {
    this.cancelProvokedBurnSfx();
    cancelPendingScreenShakes();
    this.resetActivationCounters();
    this.isBossWave = false;
    this.lastWaveNumber = 0;
    this.pendingIgnitions = [];
    this.clearStokeQueue();
    this.provokedBurnChainOffsetMs = 0;
    this._provokedBurnNextShakeAt = 0;
    this.resetBossCastingVisualState();
    this.clearSummonedBoss();
    this.firedSummonTriggers = new Set();
    this.summonAnimationTriggered = {};
    this.abilityTimers = [];
  }

  /**
   * Pattern clocks for an active boss wave, so a mid-wave load continues the schedule.
   * @returns {Object|null}
   */
  serializePatternState() {
    const wave = this.gameState?.wave;
    if (!wave?.isActive || !this.isBossWave || !this.bossPattern) return null;
    return {
      waveNumber: wave.number ?? 0,
      waveGroup: this.currentWaveGroup,
      counters: this._snapshotActivationCounters(this),
      timers: this._snapshotAbilityTimers(this.abilityTimers),
      firedSummonTriggers: Array.from(this.firedSummonTriggers || []),
      summoned: this.summonedBoss?.bossPattern?.name
        ? {
            bossName: this.summonedBoss.bossPattern.name,
            counters: this._snapshotActivationCounters(this.summonedBoss.activationCounters),
            timers: this._snapshotAbilityTimers(this.summonedBoss.abilityTimers),
          }
        : null,
      pendingIgnitions: this._snapshotIgnitions(this.pendingIgnitions),
      pendingStokes: this._snapshotStokes(this.pendingStokes),
      pendingHellStokeVortexes: this._snapshotHellStokeFollow(this.pendingHellStokeVortexes),
      pendingPurifyVortexes: this._snapshotPurifyFollow(this.pendingPurifyVortexes),
    };
  }

  /**
   * Restore a saved boss-wave schedule. Returns false when the save has no usable clock
   * (caller should {@link adoptClocksFromWaveElapsed} for older saves).
   * @param {Object|null|undefined} data
   * @returns {boolean}
   */
  restorePatternState(data) {
    if (!data || typeof data !== 'object') return false;
    if (!this._canRestoreBossWaveClock(data.waveNumber)) return false;

    this._beginBossWaveClock(this.gameState?.waveSystem?.currentWaveGroup || data.waveGroup);
    if (!this._applyAbilityTimerSnapshot(this.abilityTimers, data.timers)) return false;
    this._applyActivationCounterSnapshot(this, data.counters);

    this.firedSummonTriggers = new Set(
      Array.isArray(data.firedSummonTriggers) ? data.firedSummonTriggers.map((key) => String(key)) : []
    );
    for (const key of this.firedSummonTriggers) {
      this.summonAnimationTriggered[key] = true;
    }

    if (data.summoned?.bossName) {
      if (!this._installSummonedBoss(data.summoned.bossName, { replace: true })) return false;
      if (!this._applyAbilityTimerSnapshot(this.summonedBoss.abilityTimers, data.summoned.timers)) return false;
      this._applyActivationCounterSnapshot(this.summonedBoss.activationCounters, data.summoned.counters);
    }

    this.pendingIgnitions = this._restoreIgnitions(data.pendingIgnitions);
    this.pendingStokes = this._restoreStokes(data.pendingStokes);
    this.pendingHellStokeVortexes = this._restoreHellStokeFollow(data.pendingHellStokeVortexes);
    this.pendingPurifyVortexes = this._restorePurifyFollow(data.pendingPurifyVortexes);
    this.lastWaveNumber = this.gameState?.wave?.number || 0;
    return true;
  }

  /**
   * Older saves stored the wave clock but not pattern timers. Place each ability
   * where that clock says it should be, without replaying casts that already happened.
   * Legion's random sub-casts cannot be reconstructed; those counters restart.
   */
  adoptClocksFromWaveElapsed() {
    const wave = this.gameState?.wave;
    if (!wave?.isActive) {
      this.resetBossWaveForLoadOrRetry();
      return;
    }
    const waveInGroup = this.gameState?.waveSystem?.waveInGroup || 1;
    if (waveInGroup !== (CONFIG.WAVES_PER_GROUP || 5)) {
      this.resetBossWaveForLoadOrRetry();
      this.lastWaveNumber = wave.number || 0;
      return;
    }

    this._beginBossWaveClock(this.gameState?.waveSystem?.currentWaveGroup || 1);
    const elapsed = this.getWaveElapsedSeconds();
    const firesByType = this._projectAbilityTimers(this.abilityTimers, elapsed, 0);
    this._applyProjectedFires(this, firesByType, this.bossPattern?.abilities);
    this._projectSummonsFromElapsed(elapsed);
    this.lastWaveNumber = wave.number || 0;
  }

  _canRestoreBossWaveClock(savedWaveNumber) {
    const wave = this.gameState?.wave;
    if (!wave?.isActive) return false;
    const waveInGroup = this.gameState?.waveSystem?.waveInGroup || 1;
    if (waveInGroup !== (CONFIG.WAVES_PER_GROUP || 5)) return false;
    if (savedWaveNumber != null && Number(savedWaveNumber) !== Number(wave.number || 0)) return false;
    return true;
  }

  /** Fresh boss-wave pattern with timers at zero. Caller then overlays the saved or projected clock. */
  _beginBossWaveClock(waveGroup) {
    const currentWaveGroup = Math.max(1, Math.floor(Number(waveGroup)) || this.gameState?.waveSystem?.currentWaveGroup || 1);
    this.cancelProvokedBurnSfx();
    cancelPendingScreenShakes();
    this.isBossWave = true;
    this.currentWaveGroup = currentWaveGroup;
    this.bossPattern = getBossPatternForWaveGroup(currentWaveGroup);
    this.resetActivationCounters();
    this.resetBossCastingVisualState();
    this.clearSummonedBoss();
    this.firedSummonTriggers = new Set();
    this.summonAnimationTriggered = {};
    this.initAbilityTimers();
    this.pendingIgnitions = [];
    this.clearStokeQueue();
    this.provokedBurnChainOffsetMs = 0;
    this._provokedBurnNextShakeAt = 0;
  }

  _snapshotActivationCounters(source) {
    const counters = {};
    if (!source) return counters;
    for (const key of BOSS_ACTIVATION_COUNTER_KEYS) {
      counters[key] = Math.max(0, Math.floor(Number(source[key]) || 0));
    }
    return counters;
  }

  _applyActivationCounterSnapshot(target, counters) {
    if (!target || !counters || typeof counters !== 'object') return;
    for (const key of BOSS_ACTIVATION_COUNTER_KEYS) {
      const n = Number(counters[key]);
      if (Number.isFinite(n) && n >= 0) target[key] = n;
    }
  }

  _snapshotAbilityTimers(timers) {
    return (timers || []).map((at) => {
      let barrageRemainingSec = null;
      if (at.barrageEndTime != null) {
        barrageRemainingSec = Math.max(0, (at.barrageEndTime - Date.now()) / 1000);
      } else if (at.barrageRemainingSec != null) {
        barrageRemainingSec = Math.max(0, Number(at.barrageRemainingSec) || 0);
      }
      return {
        type: at.ability?.type || '',
        timer: Math.max(0, Number(at.timer) || 0),
        interval: Math.max(0, Number(at.ability?.interval) || 0),
        barrageRemainingSec,
      };
    });
  }

  /**
   * @param {Array} timers
   * @param {Array|undefined} snapshot
   * @returns {boolean} False when the pattern no longer matches the save.
   */
  _applyAbilityTimerSnapshot(timers, snapshot) {
    if (!Array.isArray(snapshot) || snapshot.length !== timers.length) return false;
    for (let i = 0; i < snapshot.length; i++) {
      if ((snapshot[i]?.type || '') !== (timers[i].ability?.type || '')) return false;
    }
    for (let i = 0; i < snapshot.length; i++) {
      const at = timers[i];
      const row = snapshot[i];
      const interval = Number(row.interval);
      if (Number.isFinite(interval) && interval > 0) at.ability.interval = interval;
      const cap = Number(at.ability.interval) || 0;
      let timer = Math.max(0, Number(row.timer) || 0);
      const holdingBarrage = row.barrageRemainingSec != null && Number(row.barrageRemainingSec) > 0;
      if (!holdingBarrage && cap > 0 && timer >= cap) timer = 0;
      at.timer = timer;
      at.animationTriggered = false;
      at.barrageEndTime = null;
      if (row.barrageRemainingSec != null && Number.isFinite(Number(row.barrageRemainingSec))) {
        at.barrageRemainingSec = Math.max(0, Number(row.barrageRemainingSec));
      } else {
        at.barrageRemainingSec = null;
      }
    }
    return true;
  }

  _activeSecondsForTimer(ability, waveElapsed, existedSince = 0) {
    const triggerAt = this._getAbilityIntervalTriggerAt(ability);
    const runStart = Math.max(Number(existedSince) || 0, triggerAt);
    if (waveElapsed < runStart) return 0;
    return waveElapsed - runStart;
  }

  _projectAbilityTimers(timers, waveElapsed, existedSince = 0) {
    const firesByType = {};
    for (const at of timers || []) {
      const active = this._activeSecondsForTimer(at.ability, waveElapsed, existedSince);
      const projected = projectAbilityClock(at.ability, active);
      if (projected.interval > 0) at.ability.interval = projected.interval;
      at.timer = projected.timer;
      at.animationTriggered = false;
      at.barrageEndTime = null;
      at.barrageRemainingSec = projected.barrageRemainingSec;
      const type = at.ability?.type;
      if (type) firesByType[type] = (firesByType[type] || 0) + projected.fires;
    }
    return firesByType;
  }

  _applyProjectedFires(target, firesByType, abilities) {
    if (!target || !firesByType) return;
    for (const [type, fires] of Object.entries(firesByType)) {
      const key = ABILITY_TYPE_ACTIVATION_COUNTER[type];
      if (key) target[key] = fires;
      if (type === 'fire-breathe') {
        const ability = (abilities || []).find((a) => a.type === 'fire-breathe');
        const params = ability?.params || {};
        const len = this._countFireBreatheHexes();
        const totalHexes = this._totalFireBreatheHexesAfterFires(params, fires);
        target.fireBreatheSoundIndex = fires % 2;
        target.fireBreatheHexIndex = len > 0 ? totalHexes % len : 0;
      }
    }
  }

  _getFireBreatheHexIncrement(params = {}) {
    const fromParams = Number(params.hexIncrementPerCast);
    if (Number.isFinite(fromParams)) return Math.max(0, Math.floor(fromParams));
    return Math.max(0, Math.floor(Number(CONFIG.FIRE_BREATHE_HEX_INCREMENT_PER_CAST) || 0));
  }

  _getFireBreatheBaseHexCount(params = {}) {
    return Math.max(0, Math.floor(Number(params.hexCount) || 15));
  }

  /**
   * Hexes ignited on a given cast (0 = first cast).
   * @param {object} params
   * @param {number} activationIndex
   */
  _getFireBreatheHexCountForActivation(params = {}, activationIndex = 0) {
    const base = this._getFireBreatheBaseHexCount(params);
    const inc = this._getFireBreatheHexIncrement(params);
    const n = Math.max(0, Math.floor(Number(activationIndex) || 0));
    return base + n * inc;
  }

  /** Total hexes ignited after `fireCount` completed casts (for sweep index projection). */
  _totalFireBreatheHexesAfterFires(params = {}, fireCount = 0) {
    const fires = Math.max(0, Math.floor(Number(fireCount) || 0));
    if (fires === 0) return 0;
    const base = this._getFireBreatheBaseHexCount(params);
    const inc = this._getFireBreatheHexIncrement(params);
    return fires * base + (inc * fires * (fires - 1)) / 2;
  }

  _countFireBreatheHexes() {
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    let count = 0;
    for (let r = -halfSize; r <= halfSize; r++) {
      for (let q = -halfSize; q <= halfSize; q++) {
        if (!isInBounds(q, r)) continue;
        const hex = this.gridSystem?.getHex?.(q, r);
        if (!hex || hex.hasFireSpawner || hex.isTown) continue;
        count++;
      }
    }
    return count;
  }

  _projectSummonsFromElapsed(waveElapsed) {
    if (!this.bossPattern?.abilities) return;
    let summonAt = null;
    for (const ability of this.bossPattern.abilities) {
      if (ability.type !== 'summon-boss') continue;
      const triggerAt = this._getSummonTriggerAt(ability);
      if (triggerAt == null || waveElapsed < triggerAt) continue;
      const key = this._getSummonTriggerKey(ability);
      this.firedSummonTriggers.add(key);
      this.summonAnimationTriggered[key] = true;
      const bossName = ability.params?.bossName;
      if (!bossName || !this._installSummonedBoss(bossName, { replace: true })) continue;
      summonAt = triggerAt;
    }
    if (summonAt == null || !this.summonedBoss?.abilityTimers) return;
    const firesByType = this._projectAbilityTimers(this.summonedBoss.abilityTimers, waveElapsed, summonAt);
    this._applyProjectedFires(
      this.summonedBoss.activationCounters,
      firesByType,
      this.summonedBoss.bossPattern?.abilities
    );
  }

  _snapshotIgnitions(list) {
    return (list || []).map((p) => {
      const row = { q: p.q, r: p.r, delay: p.delay };
      if (p.fireType != null) row.fireType = p.fireType;
      if (p.spawnLightning === false) row.spawnLightning = false;
      if (p.skipVortexState) row.skipVortexState = true;
      if (p.visualOnly) row.visualOnly = true;
      if (p.allowAnyHex) row.allowAnyHex = true;
      return row;
    });
  }

  _restoreIgnitions(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const p of list) {
      if (p == null || !Number.isFinite(Number(p.q)) || !Number.isFinite(Number(p.r))) continue;
      const delay = Number(p.delay);
      if (!Number.isFinite(delay)) continue;
      const row = { q: Number(p.q), r: Number(p.r), delay };
      if (p.fireType != null) row.fireType = p.fireType;
      if (p.spawnLightning === false) row.spawnLightning = false;
      if (p.skipVortexState) row.skipVortexState = true;
      if (p.visualOnly) row.visualOnly = true;
      if (p.allowAnyHex) row.allowAnyHex = true;
      out.push(row);
    }
    return out;
  }

  _snapshotStokes(list) {
    return (list || []).flatMap((p) => {
      if (p == null || !Number.isFinite(Number(p.q)) || !Number.isFinite(Number(p.r))) return [];
      return [{
        q: Number(p.q),
        r: Number(p.r),
        delay: Number(p.delay) || 0,
        maxFireType: p.maxFireType,
      }];
    });
  }

  _restoreStokes(list) {
    if (!Array.isArray(list)) return [];
    return this._snapshotStokes(list);
  }

  _snapshotSpawnRows(spawns) {
    if (!Array.isArray(spawns)) return null;
    return spawns.flatMap((s) => {
      if (s == null || !Number.isFinite(Number(s.q)) || !Number.isFinite(Number(s.r))) return [];
      return [{
        q: Number(s.q),
        r: Number(s.r),
        pathIndex: s.pathIndex,
        pathPosition: s.pathPosition,
        delay: Number(s.delay) || 0,
      }];
    });
  }

  _snapshotHellStokeFollow(follow) {
    if (!follow) return null;
    return {
      delay: Number(follow.delay) || 0,
      count: Math.max(0, Math.floor(Number(follow.count) || 0)),
      staggerMs: Math.max(0, Math.floor(Number(follow.staggerMs) || 0)),
      minGroveDistance: follow.minGroveDistance,
      spawns: this._snapshotSpawnRows(follow.spawns),
    };
  }

  _restoreHellStokeFollow(follow) {
    if (!follow || typeof follow !== 'object') return null;
    return this._snapshotHellStokeFollow(follow);
  }

  _snapshotPurifyFollow(follow) {
    if (!follow) return null;
    return {
      delay: Number(follow.delay) || 0,
      perPath: Math.max(0, Math.floor(Number(follow.perPath) || 0)),
      staggerMs: Math.max(0, Math.floor(Number(follow.staggerMs) || 0)),
      spawns: this._snapshotSpawnRows(follow.spawns),
    };
  }

  _restorePurifyFollow(follow) {
    if (!follow || typeof follow !== 'object') return null;
    return this._snapshotPurifyFollow(follow);
  }

  /**
   * @param {string} bossName
   * @param {{ replace?: boolean }} [options]
   * @returns {boolean}
   */
  _installSummonedBoss(bossName, options = {}) {
    const resolved = getBossPatternByName(bossName);
    if (!resolved?.pattern) {
      console.warn(`summon-boss: unknown boss name "${bossName}"`);
      return false;
    }
    if (!options.replace && this.summonedBoss?.bossPattern?.name === resolved.pattern.name) {
      return true;
    }
    this.summonedBoss = {
      bossPattern: {
        ...resolved.pattern,
        abilities: (resolved.pattern.abilities || []).map((a) => ({
          ...a,
          params: a.params ? { ...a.params } : undefined,
        })),
      },
      waveGroup: resolved.waveGroup,
      abilityTimers: [],
      activationCounters: this.createEmptyActivationCounters(),
      castingState: 'idle',
      castingAnimationStart: 0,
      castingDuration: 0,
      currentCastingAbility: null,
    };
    this.warmAbilitySigils(this.summonedBoss.bossPattern);
    this.initSummonedAbilityTimers();
    return true;
  }

  _swapToSummonedActivationCounters() {
    const summoned = this.summonedBoss?.activationCounters;
    if (!summoned) return;
    this._savedMainActivationCounters = {};
    for (const key of BOSS_ACTIVATION_COUNTER_KEYS) {
      this._savedMainActivationCounters[key] = this[key];
      this[key] = summoned[key] ?? 0;
    }
  }

  _swapFromSummonedActivationCounters() {
    const summoned = this.summonedBoss?.activationCounters;
    if (!summoned || !this._savedMainActivationCounters) return;
    for (const key of BOSS_ACTIVATION_COUNTER_KEYS) {
      summoned[key] = this[key];
      this[key] = this._savedMainActivationCounters[key];
    }
    this._savedMainActivationCounters = null;
  }

  initSummonedAbilityTimers() {
    if (!this.summonedBoss?.bossPattern?.abilities) return;
    const timers = [];
    this.summonedBoss.bossPattern.abilities.forEach(ability => {
      if (ability.type === 'summon-boss') return;
      if (ability.interval != null && ability.interval > 0) {
        if (ability.type === 'firelash') {
          const intervals = ability.params?.intervals ?? [25, 20, 15, 10, 8, 6, 5, 4, 3, 2, 1];
          ability.interval = intervals[0];
        }
        timers.push({ timer: 0, ability, animationTriggered: false });
      }
    });
    this.summonedBoss.abilityTimers = timers;
  }

  getWaveDurationSeconds() {
    const w = this.gameState?.wave;
    if (!w) return CONFIG.WAVE_DURATION ?? 120;
    if (w.untimedSurvival) return Infinity;
    if (w.isScenario) return w.scenarioWaveDuration ?? CONFIG.SCENARIO_WAVE_DURATION ?? 300;
    return CONFIG.WAVE_DURATION ?? 120;
  }

  getWaveElapsedSeconds() {
    const w = this.gameState?.wave;
    if (!w) return 0;
    if (w.untimedSurvival) return Math.max(0, w.survivalElapsed || 0);
    const duration = w.isScenario
      ? (w.scenarioWaveDuration ?? CONFIG.SCENARIO_WAVE_DURATION ?? 300)
      : (CONFIG.WAVE_DURATION ?? 120);
    const remaining = Number.isFinite(w.timeRemaining) ? w.timeRemaining : duration;
    return Math.max(0, duration - remaining);
  }

  _getSummonTriggerKey(ability) {
    return String(ability.params?.bossName || ability.name || 'summon');
  }

  _getSummonTriggerAt(ability) {
    const triggerAt = ability.triggerAt ?? ability.params?.triggerAt;
    return triggerAt != null && triggerAt >= 0 ? Number(triggerAt) : null;
  }

  /**
   * Optional delay (seconds into wave) before an interval ability's timer starts.
   * First cast fires at triggerAt + interval; later casts every interval.
   * @param {Object} ability
   * @returns {number}
   */
  _getAbilityIntervalTriggerAt(ability) {
    const triggerAt = ability.triggerAt ?? ability.params?.triggerAt;
    if (triggerAt == null || triggerAt < 0) return 0;
    return Number(triggerAt);
  }

  /**
   * Fire summon-boss abilities once when wave elapsed time reaches triggerAt.
   * Starts the main boss cast animation 1s before the summon (same as interval abilities).
   */
  updateSummonTriggers() {
    if (!this.bossPattern?.abilities) return;

    const elapsed = this.getWaveElapsedSeconds();

    for (const ability of this.bossPattern.abilities) {
      if (ability.type !== 'summon-boss') continue;

      const triggerAt = this._getSummonTriggerAt(ability);
      if (triggerAt == null) {
        console.warn('summon-boss ability missing triggerAt (seconds into wave)');
        continue;
      }

      const key = this._getSummonTriggerKey(ability);
      if (this.firedSummonTriggers.has(key)) continue;

      const timeUntilTrigger = triggerAt - elapsed;
      const waveTimeRemaining = this.gameState?.wave?.untimedSurvival
        ? Infinity
        : (this.gameState?.wave?.timeRemaining ?? Infinity);
      const waveEndsBeforeTrigger = timeUntilTrigger > 0 && waveTimeRemaining <= timeUntilTrigger;

      if (
        timeUntilTrigger <= CAST_VISUAL_LEAD_SEC &&
        timeUntilTrigger > 0 &&
        !this.summonAnimationTriggered[key] &&
        this.castingState === 'idle' &&
        !waveEndsBeforeTrigger
      ) {
        this.summonAnimationTriggered[key] = true;
        const speechLead = Math.max(0, timeUntilTrigger - CAST_PRE_FIRE_SEC);
        this._beginCasterVisual(this, ability, speechLead);
        spawnBossSigil('summon', { q: 0, r: 0, size: SIGIL_SIZE.summon, impacts: [timeUntilTrigger] });
      }

      if (elapsed >= triggerAt) {
        this.firedSummonTriggers.add(key);
        if (this.castingState === 'idle') {
          this._beginCasterVisual(this, ability, 0);
        }
        this.castSummonBoss(ability);
        this._presentCasterNameplate(this, {
          ability,
          layer: 'main',
          caster: this.bossPattern?.name,
        });
        this.castingDuration = Math.max(this.castingDuration, 0.8);
      }
    }
  }

  /**
   * Summon a past boss by name to fight alongside the main boss for the rest of the wave.
   * @param {Object} ability - summon-boss ability with params.bossName
   */
  castSummonBoss(ability) {
    const bossName = ability.params?.bossName;
    if (!bossName) {
      console.warn('summon-boss ability missing params.bossName');
      return;
    }

    const resolved = getBossPatternByName(bossName);
    if (!resolved?.pattern) {
      console.warn(`summon-boss: unknown boss name "${bossName}"`);
      return;
    }
    if (this.summonedBoss?.bossPattern?.name === resolved.pattern.name) {
      return;
    }
    if (!this._installSummonedBoss(bossName)) return;
    if (!findOpenBossSigil('summon')) {
      spawnBossSigil('summon', { q: 0, r: 0, size: SIGIL_SIZE.summon, impacts: [0.3] });
    }

    if (typeof window !== 'undefined' && window.AudioManager) {
      const baseVol = window.__audioConfig?.sfxVolume ?? CONFIG.AUDIO_SFX_VOLUME ?? 0.8;
      window.AudioManager.playSFX('summon', { volume: Math.min(1, baseVol * 2) });
    }
  }

  updateSummonedAbilityTimers(deltaTime) {
    const sb = this.summonedBoss;
    if (!sb?.abilityTimers) return;

    const waveElapsed = this.getWaveElapsedSeconds();
    for (const at of sb.abilityTimers) {
      this._armSavedBarrageHold(at);
      if (at.ability.type === 'barrage-of-flames' && at.barrageEndTime != null) {
        if (Date.now() >= at.barrageEndTime) {
          at.timer = 0;
          at.barrageEndTime = null;
        }
        continue;
      }

      const intervalTriggerAt = this._getAbilityIntervalTriggerAt(at.ability);
      if (waveElapsed < intervalTriggerAt) {
        continue;
      }

      at.timer += deltaTime;

      const timeUntilAbilityFires = at.ability.interval - at.timer;
      const waveTimeRemaining = this.gameState?.wave?.untimedSurvival
        ? Infinity
        : (this.gameState?.wave?.timeRemaining ?? Infinity);
      const waveEndsBeforeAbility = waveTimeRemaining <= timeUntilAbilityFires;
      const visualLead = Math.min(CAST_VISUAL_LEAD_SEC, at.ability.interval);
      if (at.timer >= at.ability.interval - visualLead && !at.animationTriggered && sb.castingState === 'idle' && !waveEndsBeforeAbility) {
        at.animationTriggered = true;
        const speechLead = Math.max(0, timeUntilAbilityFires - CAST_PRE_FIRE_SEC);
        this._beginCasterVisual(sb, at.ability, speechLead);
        if (at.ability.type === 'purify') {
          spawnBossSigil('purify', { q: 0, r: 0, size: SIGIL_SIZE.purify, impacts: [Math.max(0.2, timeUntilAbilityFires)] });
        }
      }

      if (at.timer >= at.ability.interval) {
        this.castBossAbility(at.ability, { caster: 'summoned' });
        this._swapToSummonedActivationCounters();
        if (at.ability.type === 'barrage-of-flames') {
          const params = at.ability.params || {};
          const duration = (params.startingDuration ?? 3) + this.barrageOfFlamesActivationCount * (params.durationIncrement ?? 1);
          at.barrageEndTime = Date.now() + duration * 1000;
          this.barrageOfFlamesActivationCount++;
        } else if (at.ability.type === 'firelash') {
          this.firelashActivationCount++;
          const params = at.ability.params || {};
          const intervals = params.intervals ?? [25, 20, 15, 10, 8, 6, 5, 4, 3, 2, 1];
          const nextIndex = Math.min(this.firelashActivationCount, intervals.length - 1);
          at.ability.interval = intervals[nextIndex];
          at.timer = 0;
        } else {
          at.timer = 0;
        }
        this._swapFromSummonedActivationCounters();
        at.animationTriggered = false;
      }
    }
  }

  /**
   * Resting speech, then the grow. speechLead is how long to talk before the portrait moves.
   * @param {object} caster
   * @param {object} ability
   * @param {number} speechLead
   */
  _beginCasterVisual(caster, ability, speechLead) {
    if (!caster) return;
    caster.currentCastingAbility = ability;
    caster._nameplatePresentedFor = null;
    const lead = Math.max(0, Number(speechLead) || 0);
    caster.castingAnnouncingDuration = lead;
    caster.castingState = lead > 0.05 ? 'announcing' : 'entering';
    caster.castingAnimationStart = Date.now();
  }

  /**
   * One name plate per cast. The wind-up shows it at full size; a cast that skipped
   * the wind-up shows it when the ability fires.
   * @param {object} caster
   * @param {{ ability?: object, layer?: string, caster?: string, tone?: string }} [options]
   */
  _castSpeechStillUp(caster) {
    const state = caster?.castingState;
    if (state === 'announcing' || state === 'entering') return true;
    if (state !== 'active') return false;
    const elapsed = (Date.now() - (caster.castingAnimationStart || 0)) / 1000;
    return elapsed < CAST_SPEECH_HOLD_LARGE_SEC;
  }

  _presentCasterNameplate(caster, options = {}) {
    const ability = options.ability || caster?.currentCastingAbility;
    if (!caster || !ability || ability.type === 'provoked-burn') return;
    if (caster._nameplatePresentedFor === ability) return;
    // The hit can land while the portrait is still speaking. Keep the plate until that second ends.
    if (caster.currentCastingAbility === ability && this._castSpeechStillUp(caster)) return;
    const name = ability.name || ability.type;
    if (!name) return;
    caster._nameplatePresentedFor = ability;
    this.gameState?.renderer?.triggerBossAbilityText?.(name, {
      layer: options.layer ?? 'main',
      tone: options.tone,
      caster: options.caster,
    });
  }

  /**
   * @param {object} caster
   * @param {{ layer?: string, caster?: string, tone?: string, clearAbility?: boolean }} options
   */
  _advanceCasterVisual(caster, options = {}) {
    if (!caster || caster.castingState === 'idle') return;

    const now = Date.now();
    const elapsed = (now - caster.castingAnimationStart) / 1000;
    const exitDuration = 0.2;
    // Extra second at full size is the speech hold. The name plate replaces it after that.
    const activeDuration = (caster.castingDuration > 0 ? (0.6 + caster.castingDuration) : 0.8) + CAST_SPEECH_HOLD_LARGE_SEC;
    const announceFor = caster.castingAnnouncingDuration ?? CAST_SPEECH_LEAD_SEC;

    if (caster.castingState === 'announcing') {
      if (elapsed >= announceFor) {
        caster.castingState = 'entering';
        caster.castingAnimationStart = now;
      }
    } else if (caster.castingState === 'entering') {
      if (elapsed >= CAST_GROW_SEC) {
        caster.castingState = 'active';
        caster.castingAnimationStart = now;
      }
    } else if (caster.castingState === 'active') {
      if (elapsed >= CAST_SPEECH_HOLD_LARGE_SEC) {
        this._presentCasterNameplate(caster, options);
      }
      if (elapsed >= activeDuration) {
        caster.castingState = 'exiting';
        caster.castingAnimationStart = now;
      }
    } else if (caster.castingState === 'exiting') {
      if (elapsed >= exitDuration) {
        caster.castingState = 'idle';
        caster.castingDuration = 0;
        caster._nameplatePresentedFor = null;
        if (options.clearAbility) caster.currentCastingAbility = null;
      }
    }
  }

  updateSummonedCastingAnimation() {
    const sb = this.summonedBoss;
    if (!sb) return;
    this._advanceCasterVisual(sb, {
      layer: 'summoned',
      caster: sb.bossPattern?.name,
    });
  }

  /**
   * Provoked Burn and similar: fire once per qualifying map pickup during an active boss wave.
   */
  notifyMapItemCollected() {
    if (!this.gameState?.wave?.isActive) return;
    if (!this.isBossWaveStage()) return;
    this.triggerBossAbilities('map item collected');
  }

  /**
   * Trigger abilities that match the given event (e.g. 'map item collected')
   * Fires all abilities in the current wave group's boss that have the matching trigger
   * @param {string} triggerEvent - The event name
   */
  triggerBossAbilities(triggerEvent) {
    if (!this.gameState?.waveSystem) return;
    if (!this.isBossWaveStage()) return;

    const currentWaveGroup = this.gameState.waveSystem.currentWaveGroup || 1;
    this.currentWaveGroup = currentWaveGroup; // Ensure SFX and fire types use correct group

    const bossPattern = getBossPatternForWaveGroup(currentWaveGroup);
    if (!bossPattern?.abilities) return;

    const matchingAbilities = bossPattern.abilities.filter(a => a.trigger === triggerEvent);
    matchingAbilities.forEach(ability => {
      // Trigger abilities bypass the timer loop, so we must start the casting animation manually.
      // The effect itself still fires now; there is no spare second to speak first.
      if (this.castingState === 'idle') {
        this._beginCasterVisual(this, ability, 0);
      }
      this.castBossAbility(ability);
    });
  }

  /**
   * Process pending staggered ignitions.
   *
   * Hot path during boss waves: purify schedules ~100 entries per cast and runs
   * every frame for ~10s. The old `.filter()` allocated a fresh array each frame
   * (~600 array allocations + ~10k {q,r,delay} object scans per cast). We now
   * walk the array in place and swap-and-pop ready entries, which keeps the
   * array stable and zero-alloc per frame.
   *
   * @param {number} deltaTime - Time elapsed in seconds
   */
  processPendingIgnitions(deltaTime) {
    const list = this.pendingIgnitions;
    if (list.length === 0) return;

    const deltaMs = deltaTime * 1000;
    let i = 0;
    while (i < list.length) {
      const pending = list[i];
      pending.delay -= deltaMs;
      if (pending.delay <= 0) {
        if (typeof pending.onIgnite === 'function') {
          pending.onIgnite();
        }
        const fireType = pending.fireType || this.getAvailableFireTypesRanked()[0];
        // spawnLightning defaults to true (boss strike bolt). Set pending.spawnLightning=false to skip.
        const spawnLightning = pending.spawnLightning !== false;
        const hex = this.gridSystem.getHex(pending.q, pending.r);
        const pathSweep = !!pending.skipVortexState;
        const visualOnly = pending.visualOnly
          || (pathSweep && !!(hex?.hasVortex || hex?.hasFireSpawner))
          || (pending.allowAnyHex && !!hex?.hasFireSpawner);
        try {
          if (pathSweep || visualOnly) {
            // Path sweep: bolt + flash on EVERY hex first, including already-burning tiles.
            // igniteHex alone is easy to miss on a burning hex because the fill-up animation
            // does not replay, so the sweep looks like it died at the fire front.
            if (spawnLightning) this.fireSystem.playStrikeVisual?.(pending.q, pending.r, fireType);
            if (!visualOnly) {
              this.fireSystem.igniteHex(pending.q, pending.r, fireType, true, true, { spawnLightning: false });
              this.gameState?.renderer?.resetHexFireFillAnimation?.(pending.q, pending.r);
            }
          } else {
            this.fireSystem.igniteHex(pending.q, pending.r, fireType, true, true, { spawnLightning });
          }
        } catch (e) {
          // One hex must not abort the rest of a staggered path sweep.
        }
        // Swap-and-pop: replace this slot with the tail entry and shrink length by 1.
        const lastIndex = list.length - 1;
        if (i !== lastIndex) list[i] = list[lastIndex];
        list.pop();
        // Don't advance i — the moved tail entry still needs processing.
      } else {
        i++;
      }
    }
  }

  /** Drop queued Hell Stoke strikes and the fast-vortex follow-up. */
  clearStokeQueue() {
    this.pendingStokes = [];
    this.pendingHellStokeVortexes = null;
    this.pendingPurifyVortexes = null;
  }

  /**
   * Process pending staggered stoke strikes. Same in-place semantics as
   * {@link processPendingIgnitions}. Fast vortexes spawn only after every
   * queued strike from that cast has fired.
   * @param {number} deltaTime - Time elapsed in seconds
   */
  processPendingStokes(deltaTime) {
    const list = this.pendingStokes;
    const deltaMs = deltaTime * 1000;
    let i = 0;
    while (i < list.length) {
      const pending = list[i];
      pending.delay -= deltaMs;
      if (pending.delay <= 0) {
        this.fireSystem.stokeHex(pending.q, pending.r, pending.maxFireType);
        const lastIndex = list.length - 1;
        if (i !== lastIndex) list[i] = list[lastIndex];
        list.pop();
      } else {
        i++;
      }
    }

    this.processHellStokeVortexes(deltaMs, list.length);
  }

  /**
   * After the stoke strikes finish, spawn the queued fast vortexes one at a time.
   * @param {number} deltaMs
   * @param {number} stokesRemaining
   */
  processHellStokeVortexes(deltaMs, stokesRemaining) {
    const follow = this.pendingHellStokeVortexes;
    if (!follow) return;

    let tick = deltaMs;
    if (!follow.spawns) {
      follow.delay -= deltaMs;
      if (stokesRemaining > 0 || follow.delay > 0) return;
      const stagger = Math.max(0, Math.floor(Number(follow.staggerMs) || 100));
      const locs = this.pickHellStokeVortexLocations(follow.count, follow.minGroveDistance);
      follow.spawns = locs.map((loc, index) => ({
        ...loc,
        delay: index * stagger,
      }));
      if (follow.spawns.length === 0) {
        this.pendingHellStokeVortexes = null;
        return;
      }
      // This frame was spent waiting out the strikes. The first vortex spawns now.
      tick = 0;
    }

    const spawns = follow.spawns;
    let i = 0;
    while (i < spawns.length) {
      spawns[i].delay -= tick;
      if (spawns[i].delay <= 0) {
        this.spawnOneHellStokeVortex(spawns[i]);
        spawns.splice(i, 1);
      } else {
        i++;
      }
    }
    if (spawns.length === 0) this.pendingHellStokeVortexes = null;
  }

  /**
   * Path hexes at least `minGroveDistance` hexes from the nearest Ancient Grove tile,
   * through the outer end of each path.
   * @param {number} minGroveDistance
   * @returns {Array<{q: number, r: number, pathIndex: number, pathPosition: number}>}
   */
  getHellStokeVortexHexes(minGroveDistance) {
    const minDist = Math.max(1, Math.floor(Number(minGroveDistance) || 3));
    const paths = this.gameState?.pathSystem?.currentPaths || [];
    const candidates = [];
    const seen = new Set();
    for (let pathIndex = 0; pathIndex < paths.length; pathIndex++) {
      const path = paths[pathIndex];
      if (!Array.isArray(path)) continue;
      for (let pathPosition = 0; pathPosition < path.length; pathPosition++) {
        const hex = path[pathPosition];
        if (!hex || !Number.isFinite(hex.q) || !Number.isFinite(hex.r)) continue;
        const key = hexKey(hex.q, hex.r);
        if (seen.has(key)) continue;
        seen.add(key);
        // The grove is the 7-hex town (radius 1). Distance from that cluster is
        // distance from center minus 1, so 3 means the two rings around the grove are excluded.
        const fromGrove = Math.max(0, hexDistance(0, 0, hex.q, hex.r) - 1);
        if (fromGrove < minDist) continue;
        const live = this.gridSystem.getHex(hex.q, hex.r);
        if (!live || live.hasVortex || live.isTown) continue;
        candidates.push({ q: hex.q, r: hex.r, pathIndex, pathPosition });
      }
    }
    return candidates;
  }

  /**
   * Choose distinct path hexes for this Hell Stoke's fast vortexes.
   * @param {number} count
   * @param {number} minGroveDistance
   * @returns {Array<{q: number, r: number, pathIndex: number, pathPosition: number}>}
   */
  pickHellStokeVortexLocations(count, minGroveDistance) {
    const want = Math.max(0, Math.floor(Number(count) || 0));
    if (want === 0) return [];
    const pool = this.getHellStokeVortexHexes(minGroveDistance);
    const picked = [];
    const n = Math.min(want, pool.length);
    for (let i = 0; i < n; i++) {
      const idx = rngSim().int(pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    return picked;
  }

  /**
   * One fast vortex, then a super lightning bolt on the hex it landed on.
   * The fast spawn sound plays for this vortex; Hell Stoke's own sound already played at cast start.
   * @param {{q: number, r: number, pathIndex: number, pathPosition: number}} loc
   */
  spawnOneHellStokeVortex(loc) {
    const fireType = this.getHellStokeMaxFireType?.() || CONFIG.FIRE_TYPE_FLAME;
    const id = this.gameState?.vortexSystem?.spawnVortex?.(loc.q, loc.r, {
      isFast: true,
      pathIndex: loc.pathIndex,
      pathPosition: loc.pathPosition,
      playSpawnSfx: false,
      notifyAppear: false,
    });
    if (!id) return;
    this.fireSystem?.playStrikeVisual?.(loc.q, loc.r, fireType, { super: true });
    this.playHellStokeFastVortexSfx();
  }

  /**
   * One fast-vortex spawn sting. Bypasses the normal 400ms dedupe so each
   * vortex in the 100ms sequence gets its own play.
   */
  playHellStokeFastVortexSfx() {
    const am = typeof window !== 'undefined' ? window.AudioManager : null;
    if (!am?.playSFX) return;
    const baseVol = window.__audioConfig?.sfxVolume ?? 1;
    am.playSFX('vortex_spawns_fast', {
      volume: baseVol * 1.5,
      dedupeMs: 0,
      maxConcurrent: 8,
    });
  }

  /**
   * Cast a boss ability
   * @param {Object} ability - The ability to cast { type, name, interval, params }
   * @param {{ caster?: 'main'|'summoned' }} [options]
   */
  castBossAbility(ability, options = {}) {
    if (!ability) return;
    const caster = options.caster ?? 'main';
    const isSummoned = caster === 'summoned';

    if (ability.type === 'summon-boss') {
      if (isSummoned) return;
      this.castSummonBoss(ability);
      triggerChromaticAberration({ ms: 600, px: 7 });
      triggerBossAbilityFx(ability, { shake: 'sustained', shakeDurationMs: 600 });
      return;
    }

    // Legion delegates to two random sub-abilities (each sub-ability fires its own shake)
    if (ability.type === 'legion') {
      this.castLegion(ability.params, ability, options);
      return;
    }

    if (isSummoned) this._swapToSummonedActivationCounters();
    const savedCastingDuration = this.castingDuration;
    if (isSummoned && this.summonedBoss) {
      this.castingDuration = this.summonedBoss.castingDuration ?? 0;
    }

    try {
      // Play boss ability SFX: use ability.type as sound key (e.g. scatter-strike.wav). soundMode: 'once' | 'loop' | 'multiple'
      // Abilities with custom timing (distraction, provoked-burn, heat-seek, piercing-flame, surround) handle SFX in their cast methods
      const soundMode = ability.soundMode ?? 'once';
      const soundKey = (ability.type === 'stoke') ? 'hell-stoke' : ability.type;
      if (soundMode === 'once' && !['distraction', 'heat-seek', 'piercing-flame', 'surround', 'collapsing-fire', 'barrage-of-flames', 'purify', 'doomfire', 'provoked-burn', 'fire-breathe', 'fireball', 'holy-fire'].includes(ability.type)) {
        if (typeof window !== 'undefined' && window.AudioManager) {
          window.AudioManager.playSFX(soundKey);
        }
      }

      // Name plate usually appeared when the portrait reached full size. This covers
      // casts that fire without that wind-up. Provoked-burn shows its own banner.
      if (ability.type !== 'provoked-burn') {
        const plateCaster = isSummoned ? this.summonedBoss : this;
        this._presentCasterNameplate(plateCaster || this, {
          ability,
          layer: isSummoned ? 'summoned' : 'main',
          caster: isSummoned ? this.summonedBoss?.bossPattern?.name : this.bossPattern?.name,
        });
      }

      // Abilities that draw a targeting sigil first report its lead here.
      this._castLeadMs = 0;

      // Cast the ability
      switch (ability.type) {
      case 'scatter-strike':
        this.castScatterStrike(ability.params);
        break;
      case 'holy-fire':
        this.castHolyFire(ability.params);
        break;
      case 'fireball':
        this.castFireball(ability.params);
        break;
      case 'distraction':
        this.castDistraction(ability.params, ability);
        break;
      case 'cursefire':
        this.castCursefire(ability.params);
        break;
      case 'surround':
        this.castSurround(ability.params, ability);
        break;
      case 'napalm':
        this.castNapalm(ability.params);
        break;
      case 'provoked-burn':
        this.castProvokedBurn(ability.params, ability);
        break;
      case 'heat-seek':
        this.castHeatSeek(ability.params, ability);
        break;
      case 'mark-of-flame':
        this.castMarkOfFlame(ability.params);
        break;
      case 'piercing-flame':
        this.castPiercingFlame(ability.params, ability);
        break;
      case 'hell-stoke':
      case 'stoke': // Legacy alias
        this.castStoke(ability.params, ability);
        break;
      case 'serpentine-char':
        this.castSerpentineChar(ability.params);
        break;
      case 'collapsing-fire':
        this.castCollapsingFire(ability.params);
        break;
      case 'barrage-of-flames':
        this.castBarrageOfFlames(ability.params, ability);
        break;
      case 'meteor-strike':
        this.castMeteorStrike(ability.params);
        break;
      case 'array-of-flames':
        this.castArrayOfFlames(ability.params);
        break;
      case 'doomfire':
        this.castDoomfire(ability.params, ability);
        break;
      case 'firelash':
        this.castFirelash(ability.params, ability);
        break;
      case 'fire-breathe':
        this.castFireBreathe(ability.params);
        break;
      case 'purify':
        this.castPurify(ability.params, ability);
        break;
      default:
        console.warn(`Unknown boss ability: ${ability.type}`);
      }

      // Sustained shake + chroma for the full ability duration.
      // Provoked-burn schedules per-firing shakes (with gaps) inside castProvokedBurn.
      if (ability.type !== 'provoked-burn') {
        const fullMs = Math.max(400, (this.castingDuration > 0 ? this.castingDuration : 0.5) * 1000);
        // A sigil's lead is the circle drawing in. Punch on impact, not for the whole telegraph.
        const leadMs = this._castLeadMs || 0;
        const punchMs = Math.max(400, fullMs - leadMs);
        triggerChromaticAberration({ ms: punchMs, px: 4, delayMs: leadMs });
        triggerBossAbilityFx(ability, { shake: 'sustained', shakeDurationMs: punchMs, shakeDelayMs: leadMs });
      }
    } finally {
      if (isSummoned && this.summonedBoss) {
        this.summonedBoss.castingDuration = this.castingDuration;
        this.castingDuration = savedCastingDuration;
      }
      if (isSummoned) this._swapFromSummonedActivationCounters();
    }
  }

  /**
   * Update casting animation state (called every frame)
   * @param {number} deltaTime - Time elapsed in seconds
   */
  updateCastingAnimation(deltaTime) {
    this._advanceCasterVisual(this, {
      layer: 'main',
      caster: this.bossPattern?.name,
    });
  }

  /**
   * Cast scatter strike ability - randomly ignites hexes with staggered timing
   * @param {Object} params - Ability parameters {hexCount, staggerRange}
   * @param {number} baseDelayMs - Optional base delay added to all ignitions (for chained strikes)
   * @param {{ allowAnyHex?: boolean }} [options]
   *   allowAnyHex: pick from every map hex (town, towers, spawners, already-burning).
   *   Always schedules `hexCount` strikes (with replacement if the map is smaller).
   */
  castScatterStrike(params, baseDelayMs = 0, options = {}) {
    const hexCount = params.hexCount || 20;
    const staggerMin = params.staggerRange?.min || 50;
    const staggerMax = params.staggerRange?.max || 100;
    const igniteFireType = this.getAvailableFireTypesRanked()[0];
    const allowAnyHex = !!options.allowAnyHex;

    const pool = allowAnyHex ? this.getAllMapHexes() : this.getValidHexes();
    if (pool.length === 0) {
      return 0;
    }

    const selectedHexes = [];
    const availableHexes = [...pool];
    const uniqueCount = Math.min(hexCount, availableHexes.length);
    for (let i = 0; i < uniqueCount; i++) {
      const randomIndex = rngSim().int(availableHexes.length);
      selectedHexes.push(availableHexes.splice(randomIndex, 1)[0]);
    }
    if (allowAnyHex) {
      while (selectedHexes.length < hexCount) {
        selectedHexes.push(pool[rngSim().int(pool.length)]);
      }
    }

    // Schedule ignitions with a seeded stagger so the same run seed ignites on the same clock.
    let maxDelay = 0;
    selectedHexes.forEach(hex => {
      const delay = baseDelayMs + rngSim().nextFloat() * (staggerMax - staggerMin) + staggerMin;
      maxDelay = Math.max(maxDelay, delay);
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: delay,
        fireType: igniteFireType,
        allowAnyHex,
      });
    });

    if (selectedHexes.length > 0) {
      this.castingDuration = Math.max(this.castingDuration || 0, maxDelay / 1000 + 0.3);
    }
    return maxDelay;
  }

  /**
   * Cast purify - like scatter-strike with 100 hexes. Every 3rd activation fires 3 times in a row with stagger between them.
   * After those three hits, waits, then spawns fast vortexes (this wave group's vortex type) at every path end.
   * The first triple spawns 1 per path, the next triple 2 per path, then 3, and so on.
   * @param {Object} params - Ability parameters {hexCount, staggerRange, tripleStaggerMs, pathEndVortexDelayMs, pathEndVortexStaggerMs}
   * @param {Object} [ability] - Full ability object (for per-ability FX flags)
   */
  castPurify(params, ability = {}) {
    this.purifyActivationCount++;
    const tripleStaggerMs = params.tripleStaggerMs ?? 800;
    const triplePurify = this.purifyActivationCount % 3 === 0;
    this.markPurifySigil(triplePurify ? 3 : 1, tripleStaggerMs);

    const purifySounds = ['purify-a', 'purify-b', 'purify-c', 'purify-d', 'purify-e'];
    const playRandomPurifySound = () => {
      const key = purifySounds[Math.floor(Math.random() * purifySounds.length)];
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX(key);
      }
    };

    if (triplePurify) {
      playRandomPurifySound();
      if (typeof window !== 'undefined') {
        setTimeout(() => playRandomPurifySound(), tripleStaggerMs);
        setTimeout(() => playRandomPurifySound(), tripleStaggerMs * 2);
      }
      const strikeEndMs = Math.max(
        this.castScatterStrike(params, 0, { allowAnyHex: true }) || 0,
        this.castScatterStrike(params, tripleStaggerMs, { allowAnyHex: true }) || 0,
        this.castScatterStrike(params, tripleStaggerMs * 2, { allowAnyHex: true }) || 0,
      );
      const perPath = this.purifyActivationCount / 3;
      const vortexSpanMs = this.queuePurifyPathEndVortexes(params, perPath, strikeEndMs);
      this.castingDuration = (strikeEndMs + vortexSpanMs) / 1000 + 0.5; // Cover all 3 strikes and the vortex follow-up
    } else {
      playRandomPurifySound();
      this.castScatterStrike(params, 0, { allowAnyHex: true });
    }
  }

  /**
   * Line Purify's pentagram up with this cast's strike(s). It usually opened during the wind-up;
   * if that was skipped, it flashes in now.
   * @param {number} strikes - 1 for a normal cast, 3 for a triple
   * @param {number} staggerMs - Gap between strikes in a triple
   */
  markPurifySigil(strikes, staggerMs) {
    const first = 0.075;
    const impacts = [];
    for (let i = 0; i < strikes; i++) impacts.push(first + (i * staggerMs) / 1000);
    const open = findOpenBossSigil('purify');
    if (open) {
      retimeBossSigil(open, impacts);
      return;
    }
    spawnBossSigil('purify', { q: 0, r: 0, size: SIGIL_SIZE.purify, impacts: impacts.map((d) => d + 0.12) });
  }

  /**
   * After a purify triple's last hit, queue fast vortexes at every path end.
   * `perPath` is how many land on each path (1 on the first triple, then 2, 3, ...).
   * @param {Object} params
   * @param {number} perPath
   * @param {number} strikeEndMs - Delay of the last scheduled hit
   * @returns {number} Milliseconds from the last hit through the final vortex
   */
  queuePurifyPathEndVortexes(params, perPath, strikeEndMs) {
    const rawStagger = params?.pathEndVortexStaggerMs;
    if (rawStagger == null || !Number.isFinite(Number(rawStagger))) return 0;
    const countPerPath = Math.max(0, Math.floor(Number(perPath) || 0));
    if (countPerPath === 0) return 0;

    const staggerMs = Math.max(0, Math.floor(Number(rawStagger)));
    const rawDelay = params?.pathEndVortexDelayMs;
    const leadInMs = rawDelay != null && Number.isFinite(Number(rawDelay))
      ? Math.max(0, Math.floor(Number(rawDelay)))
      : 0;
    const pathCount = this.gameState?.pathSystem?.currentPaths?.length || 0;
    this.pendingPurifyVortexes = {
      delay: Math.max(0, Number(strikeEndMs) || 0) + leadInMs,
      perPath: countPerPath,
      staggerMs,
      spawns: null,
    };
    const vortexCount = countPerPath * pathCount;
    const staggerSpan = vortexCount > 0 ? Math.max(0, vortexCount - 1) * staggerMs : 0;
    return leadInMs + staggerSpan;
  }

  /**
   * Spawn the queued path-end vortexes after the post-strike pause.
   * The first vortex lands when that pause ends; later ones step in every staggerMs.
   * @param {number} deltaTime - Time elapsed in seconds
   */
  processPurifyPathVortexes(deltaTime) {
    const follow = this.pendingPurifyVortexes;
    if (!follow) return;

    const deltaMs = deltaTime * 1000;
    let tick = deltaMs;
    if (!follow.spawns) {
      follow.delay -= deltaMs;
      if (follow.delay > 0) return;
      const stagger = Math.max(0, Math.floor(Number(follow.staggerMs) || 0));
      const locs = this.pickPurifyPathEndVortexLocations(follow.perPath);
      follow.spawns = locs.map((loc, index) => ({
        ...loc,
        delay: index * stagger,
      }));
      if (follow.spawns.length === 0) {
        this.pendingPurifyVortexes = null;
        return;
      }
      // This frame finished the post-strike pause. The first vortex spawns now; stagger starts after it.
      tick = 0;
    }

    const spawns = follow.spawns;
    let i = 0;
    while (i < spawns.length) {
      spawns[i].delay -= tick;
      if (spawns[i].delay <= 0) {
        this.spawnOnePurifyPathVortex(spawns[i]);
        spawns.splice(i, 1);
      } else {
        i++;
      }
    }
    if (spawns.length === 0) this.pendingPurifyVortexes = null;
  }

  /**
   * Free path hexes for one purify triple, outermost first.
   * Layer 0 is the end of every path, layer 1 is one hex inward, and so on,
   * so the spawns read as one vortex at each end before the next is added.
   * @param {number} perPath
   * @returns {Array<{q: number, r: number, pathIndex: number, pathPosition: number}>}
   */
  pickPurifyPathEndVortexLocations(perPath) {
    const layers = Math.max(0, Math.floor(Number(perPath) || 0));
    if (layers === 0) return [];
    const paths = this.gameState?.pathSystem?.currentPaths || [];
    const reserved = new Set();
    const rows = [];
    for (let depth = 0; depth < layers; depth++) rows.push([]);

    for (let pathIndex = 0; pathIndex < paths.length; pathIndex++) {
      const path = paths[pathIndex];
      if (!Array.isArray(path) || path.length === 0) continue;
      let found = 0;
      for (let pos = path.length - 1; pos >= 0 && found < layers; pos--) {
        const cell = path[pos];
        if (!cell || !Number.isFinite(cell.q) || !Number.isFinite(cell.r)) continue;
        const key = hexKey(cell.q, cell.r);
        if (reserved.has(key)) continue;
        const hex = this.gridSystem.getHex(cell.q, cell.r);
        if (!hex || hex.hasVortex || hex.hasSixagon || hex.isTown) continue;
        reserved.add(key);
        rows[found].push({
          q: cell.q,
          r: cell.r,
          pathIndex,
          pathPosition: pos,
        });
        found++;
      }
    }

    const ordered = [];
    for (const row of rows) {
      for (const loc of row) ordered.push(loc);
    }
    return ordered;
  }

  /**
   * One fast vortex of the current wave group's vortex type.
   * Level is left unset so {@link VortexSystem.spawnVortex} resolves it from the wave group.
   * @param {{q: number, r: number, pathIndex: number, pathPosition: number}} loc
   */
  spawnOnePurifyPathVortex(loc) {
    const id = this.gameState?.vortexSystem?.spawnVortex?.(loc.q, loc.r, {
      isFast: true,
      pathIndex: loc.pathIndex,
      pathPosition: loc.pathPosition,
      playSpawnSfx: false,
      notifyAppear: false,
    });
    if (!id) return;
    const fireType = this.getAvailableFireTypesRanked?.()[0] || CONFIG.FIRE_TYPE_FLAME;
    this.fireSystem?.playStrikeVisual?.(loc.q, loc.r, fireType, { super: true });
    this.playPurifyFastVortexSfx();
  }

  /**
   * Sounds for each purify path-end vortex: the fast-vortex sting, plus one random
   * purify-vortex clip. Dedupe is off so the stagger still plays every spawn.
   */
  playPurifyFastVortexSfx() {
    const am = typeof window !== 'undefined' ? window.AudioManager : null;
    if (!am?.playSFX) return;
    const baseVol = window.__audioConfig?.sfxVolume ?? 1;
    am.playSFX('vortex_spawns_fast', {
      volume: baseVol * 1.5,
      dedupeMs: 0,
      // A late triple lands a vortex on every path end in one staggered burst.
      maxConcurrent: 16,
    });
    const purifyVortexSounds = ['purify-vortex-a', 'purify-vortex-b', 'purify-vortex-c', 'purify-vortex-d', 'purify-vortex-e'];
    const key = purifyVortexSounds[Math.floor(Math.random() * purifyVortexSounds.length)];
    am.playSFX(key, {
      dedupeMs: 0,
      maxConcurrent: 8,
    });
  }

  /**
   * Cast holy fire ability - ignites hexes in a cross shape centered on the town
   * Horizontal bar goes left to right across the map at r=0
   * Vertical bar zigzags down the center column, alternating left/right on odd rows
   * @param {Object} params - Ability parameters {staggerPerHex}
   */
  castHolyFire(params) {
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    const staggerPerHex = params.staggerPerHex || 30;

    const hexesToIgnite = [];

    // Horizontal bar: r=0, q from -halfSize to halfSize
    for (let q = -halfSize; q <= halfSize; q++) {
      const hex = this.gridSystem.getHex(q, 0);
      if (!hex || hex.isTown) continue;
      hexesToIgnite.push({ q, r: 0, dist: Math.abs(q) });
    }

    // Vertical bar: zigzag pattern through center column
    for (let r = -halfSize; r <= halfSize; r++) {
      if (r === 0) continue; // Already handled in horizontal bar

      let q;
      if (r % 2 === 0) {
        // Even r: exact center column
        q = -r / 2;
      } else {
        // Odd r: two candidate hexes straddle the center line
        // Alternate which side to pick: |r| % 4 === 1 → floor (left), |r| % 4 === 3 → ceil (right)
        const qExact = -r / 2;
        q = (Math.abs(r) % 4 === 1) ? Math.floor(qExact) : Math.ceil(qExact);
      }

      const hex = this.gridSystem.getHex(q, r);
      if (!hex || hex.isTown) continue;
      hexesToIgnite.push({ q, r, dist: Math.abs(r) });
    }

    const holyFireType = this.getAvailableFireTypesRanked()[0];
    // The sigil draws over the grove first, then the cross radiates outward from center.
    const lead = HOLY_SIGIL_LEAD_MS;
    let maxDelay = 0;
    hexesToIgnite.forEach(hex => {
      const delay = lead + hex.dist * staggerPerHex;
      maxDelay = Math.max(maxDelay, delay);
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: delay,
        fireType: holyFireType,
      });
    });
    if (hexesToIgnite.length > 0) {
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('sigil-holy-fire');
        setTimeout(() => window.AudioManager.playSFX('holy-fire'), lead);
      }
      this.castingDuration = maxDelay / 1000 + 0.3;
      this._castLeadMs = lead;
      spawnBossSigil('holy', {
        q: 0,
        r: 0,
        size: SIGIL_SIZE.holy,
        impacts: [lead / 1000],
        data: { leadSec: lead / 1000, staggerSec: staggerPerHex / 1000, halfSize },
      });
    }
  }

  /**
   * Cast fireball ability - ignites two 19-hex clusters at random locations
   * Center hex is blaze, ring 1 (6 hexes) are flame, ring 2 (12 hexes) are cinder
   * @param {Object} params - Ability parameters {staggerPerRing}
   */
  castFireball(params) {
    const clusterCount = params.clusterCount || 2;
    const staggerPerRing = params.staggerPerRing || 80;

    // Sigils telegraph first; strike SFX aligns with the center hex igniting.
    const lead = ASH_FIREBALL_SIGIL_LEAD_MS;
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('sigil-fireball');
      setTimeout(() => window.AudioManager.playSFX('fireball'), lead);
    }

    const allHexes = this.gridSystem.getAllHexes();
    const validCenters = allHexes.filter(hex => {
      if (!hex) return false;
      if (hex.isTown) return false;
      if (hex.hasFireSpawner) return false;
      return true;
    });

    if (validCenters.length === 0) return;

    // Pick multiple random centers (without replacement)
    const availableCenters = [...validCenters];
    for (let i = 0; i < clusterCount && availableCenters.length > 0; i++) {
      const randomIndex = rngSim().int(availableCenters.length);
      const center = availableCenters.splice(randomIndex, 1)[0];
      this.spawnFireballCluster(center.q, center.r, staggerPerRing);
    }
  }

  /**
   * Spawn a single fireball cluster at a given center
   * Fire types are dynamically assigned based on the current wave:
   *   Ring 0 (center): strongest available fire type
   *   Ring 1 (inner):  second strongest available fire type
   *   Ring 2 (outer):  third strongest available fire type (falls back to second or first if fewer types available)
   * @param {number} centerQ - Center hex q coordinate
   * @param {number} centerR - Center hex r coordinate
   * @param {number} staggerPerRing - Milliseconds delay per ring
   */
  spawnFireballCluster(centerQ, centerR, staggerPerRing) {
    // Get fire types ranked strongest to weakest for the current wave
    const rankedTypes = this.getAvailableFireTypesRanked();
    const centerType = rankedTypes[0]; // Strongest
    const ring1Type = rankedTypes[1] || rankedTypes[0]; // Second strongest, or fallback
    const ring2Type = rankedTypes[2] || rankedTypes[1] || rankedTypes[0]; // Third strongest, or fallback

    // The sigil draws in first. Same rings and fire types; the whole cluster waits.
    const lead = ASH_FIREBALL_SIGIL_LEAD_MS;

    // Ring 0: center hex (strongest)
    const centerHex = this.gridSystem.getHex(centerQ, centerR);
    if (centerHex && !centerHex.hasFireSpawner) {
      this.pendingIgnitions.push({
        q: centerQ,
        r: centerR,
        delay: lead,
        fireType: centerType
      });
    }

    // Ring 1: 6 adjacent hexes (second strongest)
    const ring1 = getHexesInRing(centerQ, centerR, 1);
    ring1.forEach(hex => {
      if (!isInBounds(hex.q, hex.r)) return;
      const hexData = this.gridSystem.getHex(hex.q, hex.r);
      if (!hexData || hexData.hasFireSpawner) return;
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: lead + staggerPerRing,
        fireType: ring1Type
      });
    });

    // Ring 2: 12 outer hexes (third strongest)
    const ring2 = getHexesInRing(centerQ, centerR, 2);
    ring2.forEach(hex => {
      if (!isInBounds(hex.q, hex.r)) return;
      const hexData = this.gridSystem.getHex(hex.q, hex.r);
      if (!hexData || hexData.hasFireSpawner) return;
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: lead + staggerPerRing * 2,
        fireType: ring2Type
      });
    });

    this.castingDuration = Math.max(this.castingDuration || 0, (lead + staggerPerRing * 2) / 1000 + 0.3);
    this._castLeadMs = lead;
    spawnAshFireballSigil(centerQ, centerR);
  }

  /**
   * Get available fire types for the current wave, ranked strongest to weakest.
   * Blackfyre is never included: boss “strongest available” caps at Cataclysm unless an ability sets `fireType` explicitly.
   * If the spawn table only gives Blackfyre among the seven natural types (all others 0%), returns Cataclysm only.
   * @returns {Array<string>} Fire types with non-zero probability, strongest first
   */
  getAvailableFireTypesRanked() {
    const waveNumber = this.gameState?.wave?.number || 1;
    const waveGroup = this.gameState?.waveSystem?.currentWaveGroup ?? 1;
    const probs = getFireSpawnProbabilities(waveNumber);
    const finalGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_WAVE_GROUP)) || 22);
    const cataclysmRank = getFireTypeStrengthRank(CONFIG.FIRE_TYPE_CATACLYSM);
    const postCampaignBossTiers = waveGroup > finalGroup;

    // Fire types ordered weakest to strongest (Blackfyre omitted — not a boss-ability tier)
    const fireTypesWeakToStrong = [
      { key: 'cinder', type: CONFIG.FIRE_TYPE_CINDER },
      { key: 'flame', type: CONFIG.FIRE_TYPE_FLAME },
      { key: 'blaze', type: CONFIG.FIRE_TYPE_BLAZE },
      { key: 'firestorm', type: CONFIG.FIRE_TYPE_FIRESTORM },
      { key: 'inferno', type: CONFIG.FIRE_TYPE_INFERNO },
      { key: 'cataclysm', type: CONFIG.FIRE_TYPE_CATACLYSM },
    ];

    // Filter to types with non-zero probability, then reverse to strongest first
    const available = fireTypesWeakToStrong
      .filter(ft => {
        if ((probs[ft.key] || 0) <= 0) return false;
        if (!postCampaignBossTiers) return true;
        return getFireTypeStrengthRank(ft.type) >= cataclysmRank;
      })
      .map(ft => ft.type)
      .reverse();

    if (available.length > 0) return available;

    const onlyBlackfyreAmongNaturalSpawns =
      (probs.blackfyre || 0) > 0 &&
      ['cinder', 'flame', 'blaze', 'firestorm', 'inferno', 'cataclysm'].every((k) => (probs[k] || 0) <= 0);
    if (onlyBlackfyreAmongNaturalSpawns) {
      return [CONFIG.FIRE_TYPE_CATACLYSM];
    }
    return postCampaignBossTiers ? [CONFIG.FIRE_TYPE_CATACLYSM] : [CONFIG.FIRE_TYPE_CINDER];
  }

  /**
   * Strongest fire type Hell Stoke may escalate to on the current wave.
   * Unlike {@link getAvailableFireTypesRanked}, this includes Blackfyre when the spawn
   * table allows it (e.g. post-campaign waves) so stoking can promote Cataclysm → Blackfyre.
   * @returns {string}
   */
  getHellStokeMaxFireType() {
    const waveNumber = this.gameState?.wave?.number || 1;
    const probs = getFireSpawnProbabilities(waveNumber);
    if ((probs.blackfyre || 0) > 0) {
      return CONFIG.FIRE_TYPE_BLACKFYRE;
    }
    return this.getAvailableFireTypesRanked()[0] || CONFIG.FIRE_TYPE_CATACLYSM;
  }

  /**
   * Ordered hexes for a path sweep: stored path first, then any extra same-color path
   * tiles connected at the outer end. Never stops for burning tiles or vortexes.
   * @param {Array<{q:number, r:number, pathColor?: string}>} seedPath
   * @returns {Array<{q:number, r:number}>}
   */
  collectConnectedPathHexes(seedPath) {
    const ordered = [];
    const seen = new Set();
    const add = (q, r) => {
      const key = `${q},${r}`;
      if (seen.has(key)) return false;
      seen.add(key);
      ordered.push({ q, r });
      return true;
    };
    if (!Array.isArray(seedPath)) return ordered;
    for (let i = 0; i < seedPath.length; i++) {
      const hex = seedPath[i];
      if (!hex || !Number.isFinite(hex.q) || !Number.isFinite(hex.r)) continue;
      add(hex.q, hex.r);
    }
    if (ordered.length === 0) return ordered;
    const startLive = this.gridSystem.getHex(ordered[0].q, ordered[0].r);
    const color = seedPath[0]?.pathColor || startLive?.pathColor || null;
    let current = ordered[ordered.length - 1];
    for (let guard = 0; guard < 64; guard++) {
      let next = null;
      const neighbors = getNeighbors(current.q, current.r);
      for (let n = 0; n < neighbors.length; n++) {
        const nb = neighbors[n];
        const live = this.gridSystem.getHex(nb.q, nb.r);
        if (!live?.isPath) continue;
        if (color && live.pathColor && live.pathColor !== color) continue;
        if (seen.has(`${nb.q},${nb.r}`)) continue;
        next = nb;
        break;
      }
      if (!next) break;
      add(next.q, next.r);
      current = next;
    }
    return ordered;
  }

  /**
   * Cast distraction ability - strikes random edge hexes, then sweeps every hex on a full path.
   * Already-burning path hexes are still struck (refill, or upgrade if this fire is stronger).
   * Vortex hexes get the lightning bolt only — their hex state is left unchanged.
   * @param {Object} params - Ability parameters {edgeHexCount, edgeStagger, pathDelay, pathStagger}
   * @param {Object} ability - Full ability object (for sound)
   */
  castDistraction(params, ability = {}) {
    const edgeHexCount = params.edgeHexCount || 6;
    const edgeStagger = params.edgeStagger || 50;
    const pathDelay = params.pathDelay || 200;
    const pathStagger = params.pathStagger || 30;

    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    const distractionFireType = this.getAvailableFireTypesRanked()[0];

    // Step 1: Gather all edge hexes that are NOT path hexes
    const edgeHexes = [];
    const allHexes = this.gridSystem.getAllHexes();
    allHexes.forEach(hex => {
      if (!hex) return;
      if (hex.isTown) return;
      if (hex.isPath) return;
      if (hex.hasFireSpawner) return;
      // Edge hex: q or r is at the boundary
      if (hex.q === -halfSize || hex.q === halfSize || hex.r === -halfSize || hex.r === halfSize) {
        edgeHexes.push(hex);
      }
    });

    // Select random edge hexes (without replacement)
    const selectedEdgeHexes = [];
    const availableEdge = [...edgeHexes];
    const countToSelect = Math.min(edgeHexCount, availableEdge.length);
    for (let i = 0; i < countToSelect; i++) {
      const randomIndex = rngSim().int(availableEdge.length);
      selectedEdgeHexes.push(availableEdge.splice(randomIndex, 1)[0]);
    }

    // Schedule edge hex ignitions with stagger
    selectedEdgeHexes.forEach((hex, index) => {
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: index * edgeStagger,
        fireType: distractionFireType,
      });
    });

    // Step 2: Pick a random path and schedule its ignitions
    const paths = this.gameState?.pathSystem?.currentPaths || [];
    if (paths.length > 0) {
      const randomPath = paths[rngSim().int(paths.length)];
      
      // Calculate when path strikes begin
      const edgeTotalTime = (countToSelect - 1) * edgeStagger; // Time for last edge hex
      const pathStartDelay = edgeTotalTime + pathDelay;

      // Play ability SFX when path strikes start
      const soundKey = ability.type || 'distraction';
      setTimeout(() => {
        if (typeof window !== 'undefined' && window.AudioManager) {
          window.AudioManager.playSFX(soundKey);
        }
      }, pathStartDelay);

      // Snapshot every hex on the chosen path (including already-burning tiles), then
      // extend along any extra same-color path hexes so a fire front cannot truncate the sweep.
      const pathHexes = this.collectConnectedPathHexes(randomPath);

      pathHexes.forEach((hex, index) => {
        this.pendingIgnitions.push({
          q: hex.q,
          r: hex.r,
          delay: pathStartDelay + (index * pathStagger),
          fireType: distractionFireType,
          skipVortexState: true,
        });
      });

      // Set casting duration so boss stays large for the full ability
      const totalDuration = (pathStartDelay + Math.max(0, pathHexes.length - 1) * pathStagger) / 1000;
      this.castingDuration = totalDuration + 0.3; // Add small buffer
    } else {
      // No paths available, just do edge strikes
      const totalDuration = ((countToSelect - 1) * edgeStagger) / 1000;
      this.castingDuration = totalDuration + 0.3;
    }
  }

  /**
   * Cast Surround ability - selects a random ring around the grove and ignites all hexes
   * in a clockwise pattern starting at the top-left corner
   * @param {Object} params - Ability parameters {staggerPerHex, minRing, maxRing}
   * @param {Object} ability - Full ability object (for sound)
   */
  castSurround(params, ability = {}) {
    const staggerPerHex = params.staggerPerHex || 60;
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    const minRing = params.minRing ?? 2;
    const maxRing = params.maxRing ?? halfSize;

    const ring = minRing + rngSim().int((maxRing - minRing + 1));
    let ringHexes = getHexesInRing(0, 0, ring);

    // Rotate so we start at top-left (last hex in getHexesInRing order) and go clockwise
    ringHexes = [...ringHexes.slice(-1), ...ringHexes.slice(0, -1)];

    const fireType = this.getAvailableFireTypesRanked()[0];
    const hexesToIgnite = ringHexes.filter(h => isInBounds(h.q, h.r)).filter(h => {
      const hex = this.gridSystem.getHex(h.q, h.r);
      return hex && !hex.hasFireSpawner;
    });

    hexesToIgnite.forEach((hex, index) => {
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: index * staggerPerHex,
        fireType
      });
    });

    if (hexesToIgnite.length > 0) {
      const totalDuration = ((hexesToIgnite.length - 1) * staggerPerHex) / 1000;
      this.castingDuration = totalDuration + 0.3;
      const totalDurationMs = (hexesToIgnite.length - 1) * staggerPerHex + 300;

      // Loop ability SFX for entire spell duration if soundMode is 'loop'
      if (ability.soundMode === 'loop' && typeof window !== 'undefined' && window.AudioManager?.playLoopingSFX) {
        const soundKey = ability.type || 'surround';
        const loopHandle = window.AudioManager.playLoopingSFX(soundKey);
        if (loopHandle) {
          setTimeout(() => loopHandle.stop(), totalDurationMs);
        }
      }

    }
  }

  /**
   * Cast napalm ability - ignites two adjacent rows across the map
   * Row 1: left to right. Row 2 (below): right to left. Both start at same time, staggered by staggerPerHex
   * @param {Object} params - Ability parameters {staggerPerHex}
   */
  castNapalm(params) {
    const staggerPerHex = params.staggerPerHex || 80;
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);

    // Helper: get valid ignitable hexes in a row (constant r).
    // Grove/town hexes are included so the napalm line can burn through the grove.
    const getHexesInRow = (r) => {
      const hexes = [];
      for (let q = -halfSize; q <= halfSize; q++) {
        if (!isInBounds(q, r)) continue;
        const hex = this.gridSystem.getHex(q, r);
        if (!hex || hex.hasFireSpawner) continue;
        hexes.push(hex);
      }
      return hexes;
    };

    // Find r values where both row r and row r+1 have at least one valid hex
    const validRowIndices = [];
    for (let r = -halfSize; r < halfSize; r++) {
      const row1 = getHexesInRow(r);
      const row2 = getHexesInRow(r + 1);
      if (row1.length > 0 && row2.length > 0) {
        validRowIndices.push(r);
      }
    }

    if (validRowIndices.length === 0) return;

    const napalmFireType = this.getAvailableFireTypesRanked()[0];
    const chosenR = validRowIndices[rngSim().int(validRowIndices.length)];
    const row1 = getHexesInRow(chosenR).sort((a, b) => a.q - b.q); // Left to right (ascending q)
    const row2 = getHexesInRow(chosenR + 1).sort((a, b) => b.q - a.q); // Right to left (descending q)

    const maxLen = Math.max(row1.length, row2.length);
    for (let i = 0; i < maxLen; i++) {
      const delay = i * staggerPerHex;
      if (row1[i]) {
        this.pendingIgnitions.push({ q: row1[i].q, r: row1[i].r, delay, fireType: napalmFireType });
      }
      if (row2[i]) {
        this.pendingIgnitions.push({ q: row2[i].q, r: row2[i].r, delay, fireType: napalmFireType });
      }
    }

    const totalDuration = ((maxLen - 1) * staggerPerHex) / 1000;
    this.castingDuration = totalDuration + 0.3;
  }

  /**
   * Cast provoked burn ability - random direction through the grove (5 hexes when valid).
   * Uses strongest wave fire type. Multiple pickups in one frame chain separate lines (strikeGapMs).
   * SFX is scheduled per strike using chainBase + delayMs (matches first hex ignition).
   * @param {Object} params - { delayMs, staggerPerHex, strikeGapMs }
   * @param {Object} ability - Full ability object (soundMode, type for SFX key)
   */
  castProvokedBurn(params, ability = {}) {
    const delayMs = params.delayMs ?? 1000;
    const staggerPerHex = params.staggerPerHex ?? 50;
    // Small gap between chained firings so each shake is distinct
    const strikeGapMs = params.strikeGapMs ?? 150;
    const strongestFire = this.getAvailableFireTypesRanked()[0];

    const chainBase = this.provokedBurnChainOffsetMs;

    // One ability-name banner per chain / ~1s (water-tank blasts and rapid pickups spam otherwise)
    if (chainBase === 0 && this.gameState?.renderer) {
      const now = Date.now();
      if (!this._provokedBurnLastTextAt || now - this._provokedBurnLastTextAt > 900) {
        this._provokedBurnLastTextAt = now;
        this.gameState.renderer.triggerBossAbilityText(ability.name || ability.type, {
          layer: 'main',
          caster: this.bossPattern?.name,
        });
      }
    }

    const soundMode = ability.soundMode ?? 'once';
    if (soundMode === 'once' && typeof window !== 'undefined' && window.AudioManager) {
      const sfxDelayMs = chainBase + delayMs;
      const timeoutId = setTimeout(() => {
        const idx = this._provokedBurnSfxTimeoutIds.indexOf(timeoutId);
        if (idx >= 0) this._provokedBurnSfxTimeoutIds.splice(idx, 1);
        if (!this.gameState?.wave?.isActive) return;
        window.AudioManager?.playSFX('provoked-burn');
      }, sfxDelayMs);
      this._provokedBurnSfxTimeoutIds.push(timeoutId);
    }

    // Pick a random direction (0-5); each direction gives a unique line through center
    const direction = rngSim().int(6);
    const oppositeDir = (direction + 3) % 6;

    // Build the 5-hex line: ring2_start -> ring1 -> center -> ring1_opposite -> ring2_end
    const lineHexes = [
      getHexInDirection(0, 0, direction, 2),   // Start: hex outside grove
      getHexInDirection(0, 0, direction, 1),   // First grove hex
      { q: 0, r: 0 },                          // Center
      getHexInDirection(0, 0, oppositeDir, 1), // Second grove hex
      getHexInDirection(0, 0, oppositeDir, 2), // End: hex outside grove opposite start
    ];

    let maxRelativeDelayMs = 0;
    lineHexes.forEach((hex, index) => {
      if (!isInBounds(hex.q, hex.r)) return;
      const gridHex = this.gridSystem.getHex(hex.q, hex.r);
      if (!gridHex || gridHex.hasFireSpawner) return;

      const relativeDelay = delayMs + index * staggerPerHex;
      maxRelativeDelayMs = Math.max(maxRelativeDelayMs, relativeDelay);
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: chainBase + relativeDelay,
        fireType: strongestFire,
        // Per-hex lightning bolts (default true via processPendingIgnitions)
      });
    });

    // Shake only while this firing's line is igniting (aligned with first hex / SFX).
    // Wall-clock next-available time keeps a small gap when multiple firings land in quick succession
    // across frames (chain offset resets each frame, but shakes must not blend together).
    if (maxRelativeDelayMs > 0) {
      const now = Date.now();
      const naturalStart = now + chainBase + delayMs;
      const shakeStart = Math.max(naturalStart, this._provokedBurnNextShakeAt || 0);
      const shakeDurationMs = Math.max(250, (maxRelativeDelayMs - delayMs) + 200);
      const shakeGapMs = 120;
      this._provokedBurnNextShakeAt = shakeStart + shakeDurationMs + shakeGapMs;
      triggerBossAbilityFx(ability, {
        shake: 'sustained',
        shakeDurationMs,
        shakeDelayMs: Math.max(0, shakeStart - now),
      });
    }

    if (maxRelativeDelayMs > 0) {
      if (soundMode === 'once' && typeof window !== 'undefined' && window.AudioManager) {
        const sigilDelayMs = chainBase;
        const sigilTimeoutId = setTimeout(() => {
          const idx = this._provokedBurnSfxTimeoutIds.indexOf(sigilTimeoutId);
          if (idx >= 0) this._provokedBurnSfxTimeoutIds.splice(idx, 1);
          if (!this.gameState?.wave?.isActive) return;
          window.AudioManager?.playSFX('sigil-provoked-burn');
        }, sigilDelayMs);
        this._provokedBurnSfxTimeoutIds.push(sigilTimeoutId);
      }
      this.markProvokedBurnSigil(direction, (chainBase + delayMs) / 1000);
    }

    const lineSpanMs = maxRelativeDelayMs;
    this.provokedBurnChainOffsetMs += lineSpanMs + strikeGapMs;

    const lastHexDelay = chainBase + lineSpanMs;
    const castEndSec = lastHexDelay / 1000 + 0.3;
    this.castingDuration = Math.max(this.castingDuration || 0, castEndSec);
  }

  /**
   * Provoked Burn's grove sigil. Rapid pickups chain firings, so a firing joins the
   * sigil already open and adds its own slash instead of stacking another circle.
   * @param {number} direction - Hex direction the strike line starts from
   * @param {number} impactSec - Seconds until the line's first hex ignites
   */
  markProvokedBurnSigil(direction, impactSec) {
    const angle = hexDirectionAngle(direction);
    const open = findOpenBossSigil('provoked');
    if (open) {
      const impact = addBossSigilImpact(open, impactSec);
      open.data.slashes.push({ angle, born: open.age, impact });
      return;
    }
    spawnBossSigil('provoked', {
      q: 0,
      r: 0,
      size: SIGIL_SIZE.provoked,
      impacts: [impactSec],
      data: { slashes: [{ angle, born: 0, impact: impactSec }] },
    });
  }

  /**
   * Cast mark of flame ability - ignites hexes in an X pattern through the Ancient Grove,
   * extending to the map edges. Both diagonals ignite simultaneously with the same
   * stagger delay between each hex in each line (center grove hex ignites last).
   * Grove hits are pending boss strikes (isSpawn), not adjacent-hex spread — they do not
   * void the no-fire-spread bonus / 3-star check. Later grove-to-grove spread from those
   * fires still can, once they have existed for a full game tick.
   * @param {Object} params - Ability parameters {staggerPerHex}
   */
  castMarkOfFlame(params) {
    const staggerPerHex = params.staggerPerHex || 80;
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    const markFlameFireType = this.getAvailableFireTypesRanked()[0];

    // X has 4 rays from center: NE(1), SW(4), NW(2), SE(5)
    const directions = [1, 4, 2, 5]; // NE, SW, NW, SE

    // Trace each ray from edges inward; all rays advance together (edges first, center last)
    const ignitedKeys = new Set();
    // The brand draws over the grove first; then the fire runs in from the edges.
    const lead = MARK_SIGIL_LEAD_MS;
    for (let dist = 0; dist <= halfSize; dist++) {
      const delay = lead + (halfSize - dist) * staggerPerHex;
      for (const dir of directions) {
        const hex = getHexInDirection(0, 0, dir, dist);
        if (!isInBounds(hex.q, hex.r)) continue;
        const key = `${hex.q},${hex.r}`;
        if (ignitedKeys.has(key)) continue;
        const gridHex = this.gridSystem.getHex(hex.q, hex.r);
        if (!gridHex || gridHex.hasFireSpawner) continue;
        ignitedKeys.add(key);
        this.pendingIgnitions.push({
          q: hex.q,
          r: hex.r,
          delay,
          fireType: markFlameFireType,
        });
      }
    }

    const totalDuration = (lead + halfSize * staggerPerHex) / 1000;
    this.castingDuration = totalDuration + 0.3;
    this._castLeadMs = lead;
    spawnBossSigil('mark', {
      q: 0,
      r: 0,
      size: SIGIL_SIZE.mark,
      impacts: [totalDuration],
      chargeAt: (lead / 1000) * 0.85,
      data: { leadSec: lead / 1000, staggerSec: staggerPerHex / 1000, halfSize },
    });
  }

  /**
   * Cast heat seek ability - ignites every hex on a path at once, then the next path,
   * alternating back through the paths until each has been struck `passes` times.
   * Two paths: first, second, first again, second again.
   * @param {Object} params - Ability parameters {staggerMs, passes}
   * @param {Object} ability - Full ability object (for sound - soundMode 'multiple' plays per strike)
   */
  castHeatSeek(params, ability = {}) {
    const staggerMs = params.staggerMs ?? 200;
    const passes = Math.max(1, Math.floor(Number(params.passes) || 2));

    const paths = this.gameState?.pathSystem?.currentPaths || [];
    if (paths.length === 0) return;

    const soundKey = ability.type || 'heat-seek';
    const heatSeekFireType = this.getAvailableFireTypesRanked()[0];

    for (let pass = 0; pass < passes; pass++) {
      paths.forEach((path, pathIndex) => {
        const pathDelay = (pass * paths.length + pathIndex) * staggerMs;
        path.forEach(hex => {
          this.pendingIgnitions.push({
            q: hex.q,
            r: hex.r,
            delay: pathDelay,
            fireType: heatSeekFireType,
            // Replay the strike on hexes that are already burning from the previous pass.
            skipVortexState: true,
          });
        });

        // Play ability SFX when this path is struck (soundMode 'multiple')
        setTimeout(() => {
          if (typeof window !== 'undefined' && window.AudioManager) {
            window.AudioManager.playSFX(soundKey);
          }
        }, pathDelay);
      });
    }

    const strikeCount = paths.length * passes;
    const totalDuration = ((strikeCount - 1) * staggerMs) / 1000;
    this.castingDuration = totalDuration + 0.3;
  }

  /**
   * Cast piercing flame ability - strikes only items specifically placed by the player
   * Targets: towers, suppression bombs (excludes mystery boxes, power-ups, water tanks, currency items, dig sites)
   * Every strike uses the strongest fire type the current wave can spawn (Inferno on Galgathorn's wave).
   * @param {Object} params - Ability parameters {staggerPerTarget}
   * @param {Object} ability - Full ability object (for sound)
   */
  castPiercingFlame(params, ability = {}) {
    const staggerPerTarget = params.staggerPerTarget || 100;
    const fireType = this.getAvailableFireTypesRanked()[0];

    // Gather hexes with player-placed items only (towers and suppression bombs)
    const targetHexes = [];
    const allHexes = this.gridSystem.getAllHexes();
    allHexes.forEach(hex => {
      if (!hex) return;

      const hasPlayerPlacedItem = hex.hasTower || hex.hasSuppressionBomb;
      if (hasPlayerPlacedItem) {
        targetHexes.push(hex);
      }
    });

    // Fallback: if no player items, strike 5 random hexes instead
    let hexesToStrike = targetHexes;
    if (hexesToStrike.length === 0) {
      const validHexes = this.getValidHexes();
      const count = Math.min(5, validHexes.length);
      const available = [...validHexes];
      for (let i = 0; i < count; i++) {
        const idx = rngSim().int(available.length);
        hexesToStrike.push(available.splice(idx, 1)[0]);
      }
    }

    const piercingFlameSounds = ['piercing-flame-a', 'piercing-flame-b', 'piercing-flame-c', 'piercing-flame-d', 'piercing-flame-e'];
    const isHittingPlayerItems = targetHexes.length > 0;

    hexesToStrike.forEach((hex, index) => {
      const ignition = {
        q: hex.q,
        r: hex.r,
        delay: index * staggerPerTarget,
        fireType
      };
      if (isHittingPlayerItems) {
        ignition.onIgnite = () => {
          if (typeof window !== 'undefined' && window.AudioManager) {
            const soundKey = piercingFlameSounds[Math.floor(Math.random() * piercingFlameSounds.length)];
            window.AudioManager.playSFX(soundKey);
          }
        };
      }
      this.pendingIgnitions.push(ignition);
    });

    if (hexesToStrike.length > 0) {
      const totalDuration = ((hexesToStrike.length - 1) * staggerPerTarget) / 1000;
      this.castingDuration = totalDuration + 0.3;
    }
  }

  /**
   * Cast cursefire ability - strikes all spawned items, power-ups, AND one random placed player tower
   * with strongest fire type.
   * Item targets: water tanks, mystery boxes, temp power-ups, currency items, dig sites, burning vaults, artifacts.
   * Tower target: one randomly selected tower from {@link towerSystem.getAllTowers()} (placed on the map).
   * Excludes: suppression bombs, inventory/stored towers (they aren't on the map).
   * @param {Object} params - Ability parameters {staggerPerTarget}
   */
  castCursefire(params) {
    const staggerPerTarget = params.staggerPerTarget || 80;

    // Gather all hexes with targetable items (water tanks, mystery boxes, temp power-ups, currency items, dig sites)
    // Exclude: towers (handled separately below), suppression bombs
    const targetHexes = [];
    const allHexes = this.gridSystem.getAllHexes();
    allHexes.forEach(hex => {
      if (!hex) return;
      if (hex.hasTower) return;
      if (hex.hasSuppressionBomb) return;

      const hasTargetableItem = hex.hasWaterTank || hex.hasMysteryItem ||
        hex.hasTempPowerUpItem || hex.hasHexalonSample || hex.hasCurrencyItem || hex.hasDigSite || hex.hasBurningVault || hex.hasDungeonEntrance || hex.hasArtifactItem;
      if (hasTargetableItem) {
        targetHexes.push(hex);
      }
    });

    // Pick one random placed player tower (if any). Append its hex to the strike list so the
    // tower's underlying hex ignites along with the items, matching the description in patterns.js.
    const placedTowers = this.gameState?.towerSystem?.getAllTowers?.() || [];
    let towerHex = null;
    if (placedTowers.length > 0) {
      const randomTower = placedTowers[rngSim().int(placedTowers.length)];
      towerHex = this.gridSystem.getHex?.(randomTower.q, randomTower.r) || null;
      if (towerHex) {
        targetHexes.push(towerHex);
      }
    }

    const fireType = this.getAvailableFireTypesRanked()[0]; // Strongest available for this wave

    // If no targetable items / no placed tower, strike 4 random valid hexes instead
    let hexesToStrike = targetHexes;
    if (hexesToStrike.length === 0) {
      const validHexes = this.getValidHexes();
      const count = Math.min(4, validHexes.length);
      const available = [...validHexes];
      for (let i = 0; i < count; i++) {
        const idx = rngSim().int(available.length);
        hexesToStrike.push(available.splice(idx, 1)[0]);
      }
    }

    // A doomed tower gets a sigil, and the whole volley waits while it draws.
    const lead = towerHex ? CURSE_SIGIL_LEAD_MS : 0;
    hexesToStrike.forEach((hex, index) => {
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: lead + index * staggerPerTarget,
        fireType
      });
    });

    if (hexesToStrike.length > 0) {
      const totalDuration = (lead + (hexesToStrike.length - 1) * staggerPerTarget) / 1000;
      this.castingDuration = totalDuration + 0.3;
    }
    if (towerHex) {
      this._castLeadMs = lead;
      const towerIndex = hexesToStrike.indexOf(towerHex);
      spawnBossSigil('curse', {
        q: towerHex.q,
        r: towerHex.r,
        size: SIGIL_SIZE.curse,
        impacts: [(lead + Math.max(0, towerIndex) * staggerPerTarget) / 1000],
      });
    }
  }

  /**
   * Cast hell stoke ability - strikes all actively burning hexes, upgrades each by one fire level
   * (flame→blaze, blaze→firestorm, …, cataclysm→blackfyre when the wave allows Blackfyre),
   * and restores full health. Cap uses {@link getHellStokeMaxFireType} so post-campaign waves
   * can escalate to Blackfyre (other boss abilities still cap at Cataclysm via getAvailableFireTypesRanked).
   * After those strikes, spawns fast vortexes on the paths when `fastVortexCount` is set.
   * Hell Stoke's cast sound plays when the ability starts; the fast vortex spawn sound plays with the vortexes.
   * @param {Object} params - Ability parameters {staggerPerHex, fastVortexCount, vortexStaggerMs, minGroveDistance}
   * @param {Object} [ability] - Full ability object (for per-ability FX flags)
   */
  castStoke(params, ability = {}) {
    const staggerPerHex = params.staggerPerHex || 50;
    const burningHexes = this.gridSystem.getBurningHexes();
    const maxFireType = this.getHellStokeMaxFireType();

    burningHexes.forEach((hex, index) => {
      this.pendingStokes.push({
        q: hex.q,
        r: hex.r,
        delay: index * staggerPerHex,
        maxFireType,
      });
    });

    const fastVortexCount = Math.max(0, Math.floor(Number(params.fastVortexCount) || 0));
    const vortexStaggerMs = Math.max(0, Math.floor(Number(params.vortexStaggerMs) || 100));
    // One strike-stagger after the last fire, then the vortexes step out one by one.
    const vortexDelayMs = burningHexes.length * staggerPerHex;
    if (fastVortexCount > 0) {
      this.pendingHellStokeVortexes = {
        delay: vortexDelayMs,
        count: fastVortexCount,
        staggerMs: vortexStaggerMs,
        minGroveDistance: params.minGroveDistance,
        spawns: null,
      };
    }

    if (burningHexes.length > 0 || fastVortexCount > 0) {
      const vortexSpanMs = fastVortexCount > 0
        ? vortexDelayMs + Math.max(0, fastVortexCount - 1) * vortexStaggerMs
        : vortexDelayMs;
      this.castingDuration = vortexSpanMs / 1000 + 0.3;
    }
  }

  /**
   * Cast collapsing fire ability - ignites 3 rings stepping inward each activation.
   * Each activation advances the starting ring inward; at the center the trio wraps to the
   * outer rings (e.g. center + two outermost). After a full cycle, the sequence restarts.
   * @param {Object} params - Ability parameters {staggerPerRing}
   */
  castCollapsingFire(params) {
    const staggerPerRing = params.staggerPerRing || 100;
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    const ringCount = halfSize + 1;

    const cycleIndex = this.collapsingFireActivationCount % ringCount;
    const startRing = halfSize - cycleIndex;
    this.collapsingFireActivationCount++;

    // Hit 3 rings stepping inward; after center, wrap to outer rings (e.g. 0 → 10 → 9).
    const rings = [];
    for (let i = 0; i < 3; i++) {
      rings.push((startRing - i + ringCount) % ringCount);
    }

    // Fire types by position: inner=strongest, middle=2nd strongest, outer=weakest
    // If <3 types: outer two use 2nd strongest; if 1 type: all use it
    const ranked = this.getAvailableFireTypesRanked();
    const fireTypeForRingIndex = (ringIndex) => {
      if (ranked.length === 1) return ranked[0];
      if (ranked.length === 2) {
        return ringIndex === 2 ? ranked[0] : ranked[1]; // inner=strongest, outer+middle=2nd
      }
      // 3+ types: inner=strongest, middle=2nd, outer=weakest
      const idx = 2 - ringIndex; // ringIndex 0 (outer)->idx 2 (weakest), 1->idx 1, 2->idx 0 (strongest)
      return ranked[idx];
    };

    rings.forEach((ring, ringIndex) => {
      const ringHexes = getHexesInRing(0, 0, ring);
      const ignitable = ringHexes.filter(h => {
        if (!isInBounds(h.q, h.r)) return false;
        const hex = this.gridSystem.getHex(h.q, h.r);
        return hex && !hex.hasFireSpawner;
      });

      const delay = ringIndex * staggerPerRing;
      const fireType = fireTypeForRingIndex(ringIndex);
      ignitable.forEach(hex => {
        this.pendingIgnitions.push({
          q: hex.q,
          r: hex.r,
          delay,
          fireType,
        });
      });

      // Play ring sound synced to when this ring's hexes are struck
      const soundKeys = ['collapsing-fire-a', 'collapsing-fire-b', 'collapsing-fire-c'];
      if (soundKeys[ringIndex] && typeof window !== 'undefined' && window.AudioManager) {
        setTimeout(() => {
          if (window.AudioManager) window.AudioManager.playSFX(soundKeys[ringIndex]);
        }, delay);
      }
    });

    if (rings.length > 0) {
      const totalDuration = ((rings.length - 1) * staggerPerRing) / 1000;
      this.castingDuration = totalDuration + 0.3;
    }
  }

  /**
   * Cast barrage of flames - randomly strikes hexes every second for an escalating duration.
   * Interval timer doesn't reset until barrage ends (interval + duration between activations).
   * Each activation: duration += durationIncrement, hexes per strike += hexIncrement.
   * @param {Object} params - Ability parameters {startingDuration, durationIncrement, startingHexes, hexIncrement, strikeIntervalMs}
   * @param {Object} ability - Full ability object (for sound)
   */
  castBarrageOfFlames(params, ability = {}) {
    const startingDuration = params.startingDuration ?? 3;
    const durationIncrement = params.durationIncrement ?? 1;
    const startingHexes = params.startingHexes ?? 4;
    const hexIncrement = params.hexIncrement ?? 2;
    const strikeIntervalMs = params.strikeIntervalMs ?? 1000;

    const activationCount = this.barrageOfFlamesActivationCount;
    const duration = startingDuration + activationCount * durationIncrement;
    const hexCountPerStrike = startingHexes + activationCount * hexIncrement;

    const validHexes = this.getValidHexes();
    const fireType = this.getRandomFireTypeForWaveGroup();
    const barrageSounds = ['barrage-of-flames-a', 'barrage-of-flames-b', 'barrage-of-flames-c', 'barrage-of-flames-d', 'barrage-of-flames-e'];

    // Each second within duration: strike a new random set of hexes
    for (let secondIndex = 0; secondIndex < duration; secondIndex++) {
      const delay = secondIndex * strikeIntervalMs;

      if (validHexes.length === 0) break;

      const available = [...validHexes];
      const countToStrike = Math.min(hexCountPerStrike, available.length);
      const struckHexes = [];
      for (let i = 0; i < countToStrike; i++) {
        const idx = rngSim().int(available.length);
        struckHexes.push(available.splice(idx, 1)[0]);
      }

      struckHexes.forEach((hex, hexIndex) => {
        const ignition = {
          q: hex.q,
          r: hex.r,
          delay,
          fireType,
        };
        if (hexIndex === 0 && typeof window !== 'undefined' && window.AudioManager) {
          ignition.onIgnite = () => {
            const soundKey = barrageSounds[Math.floor(Math.random() * barrageSounds.length)];
            window.AudioManager.playSFX(soundKey);
          };
        }
        this.pendingIgnitions.push(ignition);
      });
    }

    this.castingDuration = duration + 0.3;
  }

  /**
   * Cast meteor strike - strikes random clusters at clusterOffsetMs stagger.
   * Each entry in clusterRingCounts is one cluster (ring 0 through ringCount-1 at a random center).
   * @param {Object} params - Ability parameters {clusterOffsetMs, clusterRingCounts}
   */
  castMeteorStrike(params = {}) {
    const clusterOffsetMs = params.clusterOffsetMs ?? 150;
    const clusterRingCounts = Array.isArray(params.clusterRingCounts) && params.clusterRingCounts.length > 0
      ? params.clusterRingCounts
      : [2, 3, 4, 5];

    const allHexes = this.gridSystem.getAllHexes();
    const validCenters = allHexes.filter(hex => {
      if (!hex) return false;
      if (hex.isTown) return false;
      if (hex.hasFireSpawner) return false;
      return true;
    });

    if (validCenters.length < clusterRingCounts.length) return;

    const availableCenters = [...validCenters];
    const fireType = this.getRandomFireTypeForWaveGroup();
    // Each cluster's sigil draws at its size first; the meteors then land in turn.
    const lead = METEOR_SIGIL_LEAD_MS;

    for (let clusterIndex = 0; clusterIndex < clusterRingCounts.length; clusterIndex++) {
      const randomIdx = rngSim().int(availableCenters.length);
      const center = availableCenters.splice(randomIdx, 1)[0];
      const ringCount = clusterRingCounts[clusterIndex];
      const delay = lead + clusterIndex * clusterOffsetMs;
      spawnBossSigil('meteor', {
        q: center.q,
        r: center.r,
        size: meteorSigilSize(ringCount),
        impacts: [delay / 1000],
      });

      const clusterHexes = [];
      for (let ring = 0; ring < ringCount; ring++) {
        clusterHexes.push(...getHexesInRing(center.q, center.r, ring));
      }

      clusterHexes.forEach(hex => {
        if (!isInBounds(hex.q, hex.r)) return;
        const hexData = this.gridSystem.getHex(hex.q, hex.r);
        if (!hexData || hexData.hasFireSpawner) return;
        this.pendingIgnitions.push({
          q: hex.q,
          r: hex.r,
          delay,
          fireType,
        });
      });
    }

    const totalDurationMs = lead + (clusterRingCounts.length - 1) * clusterOffsetMs;
    this.castingDuration = totalDurationMs / 1000 + 0.3;
    this._castLeadMs = lead;
  }

  /**
   * Cast firelash - ignites a 3-wide straight slash across the map edge-to-edge through the grove.
   * Random direction, random start side, random fire type per hex. Stagger between each group of 3 hexes along the line.
   * @param {Object} params - Ability parameters {staggerPerGroup}
   * @param {Object} ability - Full ability object
   */
  castFirelash(params, ability = {}) {
    const staggerPerGroup = params.staggerPerGroup ?? 35;
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);

    // Pick random direction 0-5 (through grove center)
    const direction = rngSim().int(6);
    const oppositeDir = (direction + 3) % 6;

    // Build center line by walking from center until out of bounds (handles rhombus shape for all 6 orientations)
    const centerLine = [{ q: 0, r: 0 }];
    for (let d = 1; d <= halfSize + 5; d++) {
      const h = getHexInDirection(0, 0, oppositeDir, d);
      if (!isInBounds(h.q, h.r)) break;
      centerLine.unshift(h);
    }
    for (let d = 1; d <= halfSize + 5; d++) {
      const h = getHexInDirection(0, 0, direction, d);
      if (!isInBounds(h.q, h.r)) break;
      centerLine.push(h);
    }

    // Perpendicular directions for 3-wide stripe (left and right of the line)
    const perpLeft = (direction + 2) % 6;
    const perpRight = (direction + 4) % 6;

    // Build groups: each position along the line yields up to 3 hexes (center + 2 perpendicular)
    const groups = [];
    const seen = new Set();
    for (const { q, r } of centerLine) {
      const hexes = [
        { q, r },
        getHexInDirection(q, r, perpLeft, 1),
        getHexInDirection(q, r, perpRight, 1),
      ].filter(h => {
        const key = hexKey(h.q, h.r);
        if (seen.has(key)) return false;
        if (!isInBounds(h.q, h.r)) return false;
        const gridHex = this.gridSystem.getHex(h.q, h.r);
        if (!gridHex || gridHex.hasFireSpawner) return false;
        seen.add(key);
        return true;
      });
      if (hexes.length > 0) groups.push(hexes);
    }

    // Randomly start from either end of the slash (reverse ignition order 50% of the time)
    if (groups.length > 1 && rngSim().nextFloat() < 0.5) {
      groups.reverse();
    }

    groups.forEach((groupHexes, groupIndex) => {
      const delay = groupIndex * staggerPerGroup;
      groupHexes.forEach(({ q, r }) => {
        const fireType = this.getRandomFireTypeForWaveGroup();
        this.pendingIgnitions.push({ q, r, delay, fireType });
      });
    });

    if (groups.length > 0) {
      this.castingDuration = ((groups.length - 1) * staggerPerGroup) / 1000 + 0.3;
    }
  }

  /**
   * Find the canonical ability definition for a type from BOSS_PATTERNS (first occurrence).
   * @param {string} type - Ability type (e.g. 'scatter-strike')
   * @returns {{ type, name, params, ... }|null}
   */
  getAbilityDefinition(type) {
    const patterns = CONFIG.BOSS_PATTERNS || {};
    for (const groupKey of Object.keys(patterns)) {
      const pattern = patterns[groupKey];
      if (!pattern?.abilities) continue;
      for (const ability of pattern.abilities) {
        if (ability.type === type) return { ...ability };
      }
    }
    return null;
  }

  /**
   * Cast legion - selects two random abilities from the subset and casts them with a stagger between them.
   * Subset entries: string (type only, uses original definition) or { type, params? } (override params).
   * @param {Object} params - Ability parameters {abilitySubset, staggerMs}
   * @param {Object} ability - Full ability object
   * @param {{ caster?: 'main'|'summoned' }} [options]
   */
  castLegion(params, ability = {}, options = {}) {
    const staggerMs = params.staggerMs ?? 200;
    const subset = params.abilitySubset ?? [];
    if (subset.length < 2) return;
    const caster = options.caster ?? 'main';

    const resolveEntry = (entry) => {
      const type = typeof entry === 'string' ? entry : entry?.type;
      if (!type) return null;
      const def = this.getAbilityDefinition(type);
      if (!def) return null;
      if (typeof entry === 'object' && entry.params != null) {
        def.params = { ...(def.params || {}), ...entry.params };
      }
      return def;
    };

    const resolved = subset.map(resolveEntry).filter(Boolean);
    if (resolved.length < 2) return;

    const available = [...resolved];
    const idx1 = rngSim().int(available.length);
    const ability1 = available.splice(idx1, 1)[0];
    const idx2 = rngSim().int(available.length);
    const ability2 = available.splice(idx2, 1)[0];

    this.castBossAbility(ability1, { caster });
    if (typeof window !== 'undefined') {
      setTimeout(() => this.castBossAbility(ability2, { caster }), staggerMs);
    } else {
      this.castBossAbility(ability2, { caster });
    }
    if (caster === 'summoned' && this.summonedBoss) {
      this.summonedBoss.castingDuration = staggerMs / 1000 + 0.5;
    } else {
      this.castingDuration = staggerMs / 1000 + 0.5; // Cover both abilities in casting animation
    }
  }

  /**
   * Cast fire breathe - progressively ignites hexes row by row (left to right), starting top-left.
   * Each activation ignites hexCount hexes, then picks up where it left off next time. Wraps to start when done.
   * @param {Object} params - Ability parameters {hexCount, staggerMs, hexIncrementPerCast?}
   */
  castFireBreathe(params) {
    const fireBreatheSounds = ['fire-breathe', 'fire-breathe-2'];
    const soundKey = fireBreatheSounds[this.fireBreatheSoundIndex % fireBreatheSounds.length];
    this.fireBreatheSoundIndex = (this.fireBreatheSoundIndex + 1) % fireBreatheSounds.length;
    // Dragonfire sigils mark where the blanket starts and ends; the roar comes with the flames.
    const lead = BREATH_SIGIL_LEAD_MS;
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('sigil-fire-breathe');
      setTimeout(() => window.AudioManager.playSFX(soundKey), lead);
    }

    const hexCount = this._getFireBreatheHexCountForActivation(params, this.fireBreatheActivationCount);
    this.fireBreatheActivationCount++;
    const staggerMs = params.staggerMs ?? 40;
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);

    const hexesInOrder = [];
    for (let r = -halfSize; r <= halfSize; r++) {
      for (let q = -halfSize; q <= halfSize; q++) {
        if (!isInBounds(q, r)) continue;
        const hex = this.gridSystem.getHex(q, r);
        if (!hex || hex.hasFireSpawner || hex.isTown) continue;
        hexesInOrder.push({ q, r });
      }
    }

    if (hexesInOrder.length === 0) return;

    const startIndex = this.fireBreatheHexIndex % hexesInOrder.length;
    const toIgnite = [];
    for (let i = 0; i < hexCount; i++) {
      const idx = (startIndex + i) % hexesInOrder.length;
      toIgnite.push(hexesInOrder[idx]);
    }

    const fireType = this.getRandomFireTypeForWaveGroup();
    toIgnite.forEach(({ q, r }, i) => {
      this.pendingIgnitions.push({
        q, r,
        delay: lead + i * staggerMs,
        fireType,
      });
    });

    this.fireBreatheHexIndex = (startIndex + hexCount) % hexesInOrder.length;

    if (toIgnite.length > 0) {
      const endMs = lead + (toIgnite.length - 1) * staggerMs;
      this.castingDuration = endMs / 1000 + 0.3;
      this._castLeadMs = lead;
      const first = toIgnite[0];
      const last = toIgnite[toIgnite.length - 1];
      spawnBossSigil('breath', {
        q: first.q,
        r: first.r,
        size: SIGIL_SIZE.breath,
        impacts: [lead / 1000],
        data: { role: 'start', angle: 0 },
      });
      if (toIgnite.length > 1) {
        spawnBossSigil('breath', { q: last.q, r: last.r, size: SIGIL_SIZE.breath, impacts: [endMs / 1000], data: { role: 'end' } });
      }
    }
  }

  /**
   * Cast array of flames - starts at top-left, progresses row by row left to right, hits every Nth hex.
   * Pattern rotates each activation: 1st hits 0,3,6,... 2nd hits 1,4,7,... 3rd hits 2,5,8,... then repeats.
   * Each struck hex rolls fire type independently from wave spawn weights.
   * @param {Object} params - Ability parameters {staggerPerHex, hexStep}
   */
  castArrayOfFlames(params) {
    const staggerPerHex = params.staggerPerHex ?? 50;
    const hexStep = params.hexStep ?? 3;

    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);

    // Build hexes in order: row by row, left to right (r from -halfSize to halfSize, q from -halfSize to halfSize)
    const hexesInOrder = [];
    for (let r = -halfSize; r <= halfSize; r++) {
      for (let q = -halfSize; q <= halfSize; q++) {
        if (isInBounds(q, r)) {
          hexesInOrder.push({ q, r });
        }
      }
    }

    const startOffset = this.arrayOfFlamesActivationCount % hexStep;

    let strikeIndex = 0;
    hexesInOrder.forEach((hex, index) => {
      if (index % hexStep !== startOffset) return;

      const hexData = this.gridSystem.getHex(hex.q, hex.r);
      if (!hexData || hexData.hasFireSpawner) return;

      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: strikeIndex * staggerPerHex,
        fireType: this.getRandomFireTypeForWaveGroup(),
      });
      strikeIndex++;
    });

    this.arrayOfFlamesActivationCount++;

    if (strikeIndex > 0) {
      this.castingDuration = ((strikeIndex - 1) * staggerPerHex) / 1000 + 0.3;
    }
  }

  /**
   * Core doomfire strike — targets rings around strongest-fire clusters (or random fallback hexes).
   * @param {Object} params - Ability parameters {staggerPerHex, fallbackHexCount}
   * @param {number} [baseDelayMs=0] - Added to every ignition delay (for chained triple strikes)
   * @param {Array} [seals] - Collects each cluster's struck ring ({ x, y, radius, delayMs, weight }) for its sigil
   * @returns {number} Estimated strike duration in seconds
   */
  _executeDoomfireStrike(params, baseDelayMs = 0, seals = null) {
    const staggerPerHex = params.staggerPerHex ?? 150;
    const strongestType = this.getAvailableFireTypesRanked()[0];
    const burningHexes = this.gridSystem.getBurningHexes();

    const strongestHexes = burningHexes
      .filter(h => h.fireType === strongestType)
      .map(h => ({ q: h.q, r: h.r }));

    if (strongestHexes.length === 0) {
      const fallbackHexCount = params.fallbackHexCount ?? 5;
      const validHexes = this.getValidHexes();
      if (validHexes.length === 0) return 0.3;
      const count = Math.min(fallbackHexCount, validHexes.length);
      const available = [...validHexes];
      for (let i = 0; i < count; i++) {
        const idx = rngSim().int(available.length);
        const hex = available.splice(idx, 1)[0];
        this.pendingIgnitions.push({
          q: hex.q,
          r: hex.r,
          delay: baseDelayMs + i * staggerPerHex,
          fireType: strongestType,
        });
      }
      return count > 0 ? ((count - 1) * staggerPerHex) / 1000 + 0.3 : 0.3;
    }

    const hexSet = new Set(strongestHexes.map(h => hexKey(h.q, h.r)));
    const clusters = [];
    const visited = new Set();

    for (const { q, r } of strongestHexes) {
      const key = hexKey(q, r);
      if (visited.has(key)) continue;

      const cluster = [];
      const queue = [{ q, r }];
      visited.add(key);

      while (queue.length > 0) {
        const curr = queue.shift();
        cluster.push(curr);
        for (const n of getNeighbors(curr.q, curr.r)) {
          const nk = hexKey(n.q, n.r);
          if (hexSet.has(nk) && !visited.has(nk)) {
            visited.add(nk);
            queue.push(n);
          }
        }
      }
      clusters.push(cluster);
    }

    clusters.forEach((cluster, clusterIndex) => {
      const ringSet = new Set();
      for (const { q, r } of cluster) {
        for (const n of getNeighbors(q, r)) {
          const nk = hexKey(n.q, n.r);
          if (!hexSet.has(nk) && isInBounds(n.q, n.r)) {
            const hex = this.gridSystem.getHex(n.q, n.r);
            if (hex && !hex.hasFireSpawner) {
              ringSet.add(nk);
            }
          }
        }
      }

      const ringHexes = [...ringSet].map(k => {
        const [q, r] = k.split(',').map(Number);
        return { q, r };
      });

      const delay = baseDelayMs + clusterIndex * staggerPerHex;
      ringHexes.forEach(({ q, r }) => {
        this.pendingIgnitions.push({ q, r, delay, fireType: strongestType });
      });
      if (seals && ringHexes.length > 0) seals.push({ ...this._doomSealBounds(ringHexes), delayMs: delay, weight: ringHexes.length });
    });

    return clusters.length > 0 ? ((clusters.length - 1) * staggerPerHex) / 1000 + 0.3 : 0.3;
  }

  /**
   * Cast doomfire - targets every hex of the strongest fire type on the map.
   * Every 3rd activation fires 3 times in quick succession (like King of Flame's Purify).
   * @param {Object} params - Ability parameters {staggerPerHex, fallbackHexCount, tripleStaggerMs}
   * @param {Object} [ability] - Full ability object (for per-ability FX flags)
   */
  castDoomfire(params, ability = {}) {
    this.doomfireActivationCount++;
    const tripleStaggerMs = params.tripleStaggerMs ?? 500;
    const triple = this.doomfireActivationCount % 3 === 0;

    // Seals clamp onto the strongest fire before it spreads; the random fallback strikes at once.
    const strongestType = this.getAvailableFireTypesRanked()[0];
    const sealing = this.gridSystem.getBurningHexes().some((h) => h.fireType === strongestType);
    const lead = sealing ? DOOM_SIGIL_LEAD_MS : 0;
    const seals = sealing ? [] : null;

    const playDoomfireSound = () => {
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('doomfire');
      }
    };
    const playAt = (ms) => {
      if (ms <= 0) playDoomfireSound();
      else if (typeof window !== 'undefined') setTimeout(playDoomfireSound, ms);
    };

    if (sealing && typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('sigil-doomfire');
    }

    if (triple) {
      playAt(lead);
      playAt(lead + tripleStaggerMs);
      playAt(lead + tripleStaggerMs * 2);
      const strikeDuration = this._executeDoomfireStrike(params, lead, seals);
      this._executeDoomfireStrike(params, lead + tripleStaggerMs);
      this._executeDoomfireStrike(params, lead + tripleStaggerMs * 2);
      this.castingDuration = (lead + tripleStaggerMs * 2) / 1000 + strikeDuration;
    } else {
      playAt(lead);
      this.castingDuration = lead / 1000 + this._executeDoomfireStrike(params, lead, seals);
    }

    if (!seals?.length) return;
    this._castLeadMs = lead;
    // The biggest rings get seals; a field of tiny clusters would just be noise.
    seals.sort((a, b) => b.weight - a.weight);
    for (const seal of seals.slice(0, 8)) {
      const first = seal.delayMs / 1000;
      const gap = tripleStaggerMs / 1000;
      spawnBossSigil('doom', {
        x: seal.x,
        y: seal.y,
        size: doomSigilSize(seal.radius),
        impacts: triple ? [first, first + gap, first + gap * 2] : [first],
      });
    }
  }

  /**
   * Center and radius (in hex steps, out to the hex edges) of the ring Doomfire strikes.
   * @param {{q: number, r: number}[]} hexes
   */
  _doomSealBounds(hexes) {
    const step = CONFIG.HEX_RADIUS * Math.sqrt(3);
    const pts = hexes.map(({ q, r }) => axialToPixel(q, r));
    let x = 0;
    let y = 0;
    for (const p of pts) {
      x += p.x;
      y += p.y;
    }
    x /= pts.length;
    y /= pts.length;
    let far = 0;
    for (const p of pts) far = Math.max(far, Math.hypot(p.x - x, p.y - y));
    return { x, y, radius: far / step + 0.55 };
  }

  /**
   * Cast serpentine char ability - picks a random start hex and ignites a meandering path
   * that wanders randomly across the map (any hex with equal chance, can carve through paths, items, grove).
   * Path length grows each activation: startingLength + (activationCount * incrementBy).
   * Revisiting hexes is allowed so length is never truncated by map occupancy or existing fire.
   * @param {Object} params - Ability parameters {staggerPerHex, startingLength, incrementBy}
   */
  castSerpentineChar(params) {
    const staggerPerHex = params.staggerPerHex || 50;
    const startingLength = params.startingLength ?? 10;
    const incrementBy = params.incrementBy ?? 3;

    const targetLength = startingLength + (this.serpentineCharActivationCount * incrementBy);
    this.serpentineCharActivationCount++;

    const allHexes = this.gridSystem.getAllHexes();
    const ignitableHexes = allHexes.filter(hex =>
      hex && !hex.hasFireSpawner && isInBounds(hex.q, hex.r)
    );
    if (ignitableHexes.length === 0) return;

    const isIgnitableStep = (q, r) => {
      if (!isInBounds(q, r)) return false;
      const gridHex = this.gridSystem.getHex(q, r);
      return !!(gridHex && !gridHex.hasFireSpawner);
    };

    const startHex = ignitableHexes[rngSim().int(ignitableHexes.length)];
    const path = [{ q: startHex.q, r: startHex.r }];
    const visited = new Set([hexKey(startHex.q, startHex.r)]);
    let currentHex = { q: startHex.q, r: startHex.r };

    while (path.length < targetLength) {
      const prevHex = path.length >= 2 ? path[path.length - 2] : null;
      const prevKey = prevHex ? hexKey(prevHex.q, prevHex.r) : null;
      const neighbors = getNeighbors(currentHex.q, currentHex.r);

      let candidates = neighbors.filter((n) => {
        if (!isIgnitableStep(n.q, n.r)) return false;
        if (visited.has(hexKey(n.q, n.r))) return false;
        return true;
      });

      if (candidates.length === 0) {
        // Prefer spreading, but cross burning/occupied/revisited hexes rather than shorten the path.
        candidates = neighbors.filter((n) => {
          if (!isIgnitableStep(n.q, n.r)) return false;
          if (prevKey && hexKey(n.q, n.r) === prevKey) return false;
          return true;
        });
      }

      if (candidates.length === 0) {
        const bridge = ignitableHexes[rngSim().int(ignitableHexes.length)];
        path.push({ q: bridge.q, r: bridge.r });
        visited.add(hexKey(bridge.q, bridge.r));
        currentHex = { q: bridge.q, r: bridge.r };
        continue;
      }

      const next = candidates[rngSim().int(candidates.length)];
      path.push({ q: next.q, r: next.r });
      visited.add(hexKey(next.q, next.r));
      currentHex = { q: next.q, r: next.r };
    }

    const fireType = this.getRandomFireTypeForWaveGroup();

    path.forEach((hex, index) => {
      this.pendingIgnitions.push({
        q: hex.q,
        r: hex.r,
        delay: index * staggerPerHex,
        fireType,
      });
    });

    const totalDuration = ((targetLength - 1) * staggerPerHex) / 1000;
    this.castingDuration = totalDuration + 0.3;
  }

  /**
   * Every hex currently on the map (no type / occupancy / burning filter), except sixagons,
   * which can never ignite. Used by Purify so each cast still schedules a full hexCount of strikes.
   * @returns {Array}
   */
  getAllMapHexes() {
    const allHexes = this.gridSystem.getAllHexes() || [];
    const out = [];
    for (let i = 0; i < allHexes.length; i++) {
      const hex = allHexes[i];
      if (hex && !hex.hasSixagon) out.push(hex);
    }
    return out;
  }

  /**
   * Get all valid hexes that can be ignited (includes already burning hexes - they will be refilled or upgraded)
   * @returns {Array} Array of valid hex objects
   */
  getValidHexes() {
    const validHexes = [];
    
    // Get all hexes from the grid system
    const allHexes = this.gridSystem.getAllHexes();
    
    allHexes.forEach(hex => {
      // Skip invalid hexes
      if (!hex) return;
      if (hex.isTown) return; // Don't ignite town hexes
      // Allow burning hexes - igniteHex with force=true will refill (if weaker) or replace (if stronger)
      if (hex.hasFireSpawner) return; // Don't ignite spawner hexes
      if (hex.hasSixagon) return; // Seals never burn, even from boss strikes
      if (hex.hasTower) return; // Don't ignite tower hexes directly (they can catch fire from adjacent fires)
      
      // Check if town ring hex (optional - might want to exclude these too)
      // For now, allow igniting town ring hexes
      
      validHexes.push(hex);
    });

    return validHexes;
  }

  /**
   * Random fire type for boss abilities from the wave table, capped at Cataclysm (never Blackfyre).
   * If every boss-legal weight is zero after caps (e.g. wave is Blackfyre-only), returns Cataclysm.
   * @returns {string} Fire type
   */
  getRandomFireTypeForWaveGroup() {
    const waveGroup = this.gameState?.waveSystem?.currentWaveGroup ?? 1;
    const finalGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_WAVE_GROUP)) || 22);
    if (CONFIG.DEBUG_ALL_FIRE_TYPES) {
      if (waveGroup > finalGroup) {
        return CONFIG.FIRE_TYPE_CATACLYSM;
      }
      const pool = [
        CONFIG.FIRE_TYPE_CINDER,
        CONFIG.FIRE_TYPE_FLAME,
        CONFIG.FIRE_TYPE_BLAZE,
        CONFIG.FIRE_TYPE_FIRESTORM,
        CONFIG.FIRE_TYPE_INFERNO,
        CONFIG.FIRE_TYPE_CATACLYSM,
      ];
      return pool[rngSim().int(pool.length)];
    }
    const waveNumber = this.gameState?.wave?.number || 1;
    const probs = applyBossFireTypeProbabilityCap(
      applyBossWeakSpawnProbZeroAfterFinalGroup(getFireSpawnProbabilities(waveNumber), waveGroup)
    );
    const bossRollOrder = ['cinder', 'flame', 'blaze', 'firestorm', 'inferno', 'cataclysm', 'blackfyre'];
    let total = 0;
    for (const k of bossRollOrder) {
      total += Math.max(0, probs[k] || 0);
    }
    if (total <= 0) {
      return CONFIG.FIRE_TYPE_CATACLYSM;
    }
    return pickFireTypeFromSpawnProbabilities(probs);
  }
}

