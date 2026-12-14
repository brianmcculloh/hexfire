// Timed hero powers. Mirrors boss casts: speak, then grow, then the name plate, then the blessing.

import {
  CONFIG,
  getActiveHeroPowerPattern,
  getResolvedHeroPowers,
  isHeroPowerMechanicallyActive,
} from '../config.js';
import { axialToPixel } from '../utils/hexMath.js';
import { rngSim } from '../utils/rng.js';
import { CAST_GROW_SEC, CAST_PRE_FIRE_SEC, CAST_SPEECH_HOLD_LARGE_SEC, CAST_SPEECH_LEAD_SEC, CAST_VISUAL_LEAD_SEC } from '../utils/bossAbilityFloatFx.js';

export class HeroAbilitySystem {
  /** @param {import('../main.js').GameState} gameState */
  constructor(gameState) {
    this.gameState = gameState;
    this.reset();
  }

  reset() {
    /** @type {Array<{ timer: number, ability: object, animationTriggered: boolean }>} */
    this.abilityTimers = [];
    this.castingState = 'idle';
    this.castingAnimationStart = 0;
    this.castingDuration = 0;
    this.currentCastingAbility = null;
    this.syncKey = '';
    this.needsInit = true;
    /** When true, the next cast skips the activation speech bubble (merged into wave-start intro). */
    this.skipNextActivationSpeechBubble = false;
  }

  /** Retry / jump / between-wave load: next active wave starts the interval from zero. */
  resetForLoadOrRetry() {
    this.reset();
    this.gameState?.renderer?.clearHeroPowerSpeechBubble?.();
  }

  /**
   * Timed hero powers for an active wave. Null when nothing is counting.
   * @returns {{ timers: Array<{ type: string, timer: number }> }|null}
   */
  serializeState() {
    if (!this.gameState?.wave?.isActive || !this.abilityTimers.length) return null;
    return {
      timers: this.abilityTimers.map((at) => ({
        type: at.ability?.type || '',
        timer: Math.max(0, Number(at.timer) || 0),
        wait: Math.max(0, Number(at.wait) || 0),
      })),
    };
  }

  /**
   * Continue hero power timers from a mid-wave save.
   * Saves without this block are lined up to the wave clock.
   * @param {{ timers?: Array<{ type: string, timer: number }> }|null|undefined} data
   */
  restoreState(data) {
    this.resetCastingVisualState();
    this.gameState?.renderer?.clearHeroPowerSpeechBubble?.();
    if (!isHeroPowerMechanicallyActive(this.gameState)) {
      this.reset();
      return;
    }
    this.initAbilityTimers();
    this.syncKey = this._waveKey();
    this.needsInit = false;
    if (!this._applySavedTimers(data?.timers)) {
      this._projectTimersFromWaveElapsed();
    }
  }

  /**
   * @param {Array<{ type?: string, timer?: number }>|undefined} rows
   * @returns {boolean}
   */
  _applySavedTimers(rows) {
    if (!Array.isArray(rows) || rows.length !== this.abilityTimers.length) return false;
    for (let i = 0; i < rows.length; i++) {
      if ((rows[i]?.type || '') !== (this.abilityTimers[i].ability?.type || '')) return false;
    }
    for (let i = 0; i < rows.length; i++) {
      const at = this.abilityTimers[i];
      const wait = Number(rows[i].wait);
      if (!(wait > 0)) return false;
      const repeat = at.repeatInterval > 0 ? at.repeatInterval : wait;
      let timer = Math.max(0, Number(rows[i].timer) || 0);
      if (timer >= wait) {
        timer = 0;
        at.wait = repeat;
      } else {
        at.wait = wait;
      }
      at.timer = timer;
      at.animationTriggered = false;
    }
    return true;
  }

  _waveElapsedSeconds() {
    const fromBoss = this.gameState?.bossSystem?.getWaveElapsedSeconds?.();
    if (Number.isFinite(fromBoss)) return Math.max(0, fromBoss);
    const w = this.gameState?.wave;
    if (!w) return 0;
    if (w.untimedSurvival) return Math.max(0, Number(w.survivalElapsed) || 0);
    const duration = w.isScenario
      ? (w.scenarioWaveDuration ?? CONFIG.SCENARIO_WAVE_DURATION ?? 300)
      : (CONFIG.WAVE_DURATION ?? 120);
    const remaining = Number.isFinite(w.timeRemaining) ? w.timeRemaining : duration;
    return Math.max(0, duration - remaining);
  }

  _projectTimersFromWaveElapsed() {
    let elapsed = this._waveElapsedSeconds();
    // Survival allies rotate on a slot clock and each ally's power timer starts at 0.
    if (this.gameState?.wave?.untimedSurvival) {
      const slot = Math.max(1, Number(CONFIG.SURVIVAL_HERO_ROTATION_INTERVAL_SEC) || 30);
      elapsed = elapsed % slot;
    }
    for (const at of this.abilityTimers) {
      const scheduled = this._scheduleForElapsed(at.ability, elapsed);
      at.timer = scheduled.timer;
      at.wait = scheduled.wait;
      at.animationTriggered = false;
    }
  }

  /**
   * First cast uses firstInterval when set; later casts use interval.
   * A completed cycle leaves timer at 0 so that cast is not played again.
   * @param {object} ability
   * @param {number} elapsed seconds since this hero's clock started
   * @returns {{ timer: number, wait: number }}
   */
  _scheduleForElapsed(ability, elapsed) {
    const repeat = Number(ability?.interval) || 0;
    const first = Number(ability?.firstInterval);
    const firstWait = first > 0 ? first : repeat;
    const cycle = repeat > 0 ? repeat : firstWait;
    const t = Math.max(0, Number(elapsed) || 0);
    if (!(firstWait > 0)) return { timer: 0, wait: 0 };
    if (!(first > 0) || Math.abs(firstWait - cycle) < 1e-9) {
      const fires = Math.floor(t / cycle + 1e-9);
      let timer = t - fires * cycle;
      if (timer < 0 || cycle - timer < 1e-6) timer = 0;
      return { timer, wait: cycle };
    }
    if (t < firstWait) {
      return { timer: t, wait: firstWait };
    }
    const after = t - firstWait;
    const fires = Math.floor(after / cycle + 1e-9);
    let timer = after - fires * cycle;
    if (timer < 0 || cycle - timer < 1e-6) timer = 0;
    return { timer, wait: cycle };
  }

  resetCastingVisualState() {
    this.castingState = 'idle';
    this.castingAnimationStart = 0;
    this.castingDuration = 0;
    this.currentCastingAbility = null;
    this._nameplatePresentedFor = null;
  }

  _waveKey() {
    const w = this.gameState?.wave;
    const ws = this.gameState?.waveSystem;
    const hero = this.gameState?.survivalHeroSystem?.getPowerHeroGroup?.() ?? '';
    return `${w?.number ?? 0}|${ws?.currentWaveGroup ?? 0}|${ws?.waveInGroup ?? 0}|${hero}`;
  }

  initAbilityTimers() {
    this.abilityTimers = [];
    const powers = getResolvedHeroPowers(getActiveHeroPowerPattern(this.gameState), this.gameState);
    for (const ability of powers) {
      const interval = Number(ability?.interval) || 0;
      const first = Number(ability?.firstInterval);
      const wait = first > 0 ? first : interval;
      if (wait > 0) {
        this.abilityTimers.push({
          timer: 0,
          ability,
          animationTriggered: false,
          wait,
          repeatInterval: interval > 0 ? interval : wait,
        });
      }
    }
  }

  /**
   * @param {number} deltaTime seconds; pass 0 while paused so the cast animation can still finish
   */
  update(deltaTime) {
    if (!isHeroPowerMechanicallyActive(this.gameState)) {
      if (this.castingState !== 'idle') this.resetCastingVisualState();
      return;
    }

    const key = this._waveKey();
    if (this.needsInit || key !== this.syncKey) {
      this.syncKey = key;
      this.needsInit = false;
      this.initAbilityTimers();
      this.resetCastingVisualState();
    }

    const dt = Math.max(0, Number(deltaTime) || 0);
    this.updateCastingAnimation();

    const waveTimeRemaining = this.gameState?.wave?.untimedSurvival
      ? Infinity
      : (this.gameState?.wave?.timeRemaining ?? Infinity);

    for (const at of this.abilityTimers) {
      const wait = at.wait > 0 ? at.wait : (Number(at.ability?.interval) || 0);
      at.timer += dt;
      const timeUntilFire = wait - at.timer;
      const waveEndsBeforeAbility = waveTimeRemaining <= timeUntilFire;
      const visualLead = Math.min(CAST_VISUAL_LEAD_SEC, wait);
      if (
        at.timer >= wait - visualLead &&
        !at.animationTriggered &&
        this.castingState === 'idle' &&
        !waveEndsBeforeAbility
      ) {
        at.animationTriggered = true;
        const speechLead = Math.max(0, timeUntilFire - CAST_PRE_FIRE_SEC);
        this._beginCastVisual(at.ability, speechLead);
      }

      if (at.timer >= wait) {
        // A long frame can skip the windup. Still play the grow with the cast.
        if (this.castingState === 'idle') {
          this._beginCastVisual(at.ability, 0);
        }
        this.castHeroAbility(at.ability);
        at.wait = at.repeatInterval > 0 ? at.repeatInterval : wait;
        at.timer = 0;
        at.animationTriggered = false;
      }
    }
  }

  /**
   * Speech at rest, then the grow. speechLead is 0 when there isn't a spare second.
   * @param {object} ability
   * @param {number} speechLead
   */
  _beginCastVisual(ability, speechLead) {
    this.currentCastingAbility = ability;
    this._nameplatePresentedFor = null;
    const lead = Math.max(0, Number(speechLead) || 0);
    this.castingAnnouncingDuration = lead;
    this.castingState = lead > 0.05 ? 'announcing' : 'entering';
    this.castingAnimationStart = Date.now();
  }

  _presentCastNameplate(ability) {
    if (!ability || this._nameplatePresentedFor === ability) return;
    if (this.currentCastingAbility === ability) {
      const state = this.castingState;
      const elapsed = (Date.now() - (this.castingAnimationStart || 0)) / 1000;
      const speaking = state === 'announcing' || state === 'entering'
        || (state === 'active' && elapsed < CAST_SPEECH_HOLD_LARGE_SEC);
      if (speaking) return;
    }
    const name = ability.name || ability.type;
    if (!name) return;
    this._nameplatePresentedFor = ability;
    this.gameState?.renderer?.triggerBossAbilityText?.(name, {
      layer: 'hero',
      tone: 'grove',
      caster: getActiveHeroPowerPattern(this.gameState)?.name,
    });
  }

  /**
   * Same phases as boss casts: two seconds of speech, the grow, one more second of speech
   * at full size, then the name plate. Exit is 0.2s.
   */
  updateCastingAnimation() {
    if (this.castingState === 'idle') return;

    const now = Date.now();
    const elapsed = (now - this.castingAnimationStart) / 1000;
    const exitDuration = 0.2;
    const activeDuration = (this.castingDuration > 0 ? (0.6 + this.castingDuration) : 0.8) + CAST_SPEECH_HOLD_LARGE_SEC;
    const announceFor = this.castingAnnouncingDuration ?? CAST_SPEECH_LEAD_SEC;

    if (this.castingState === 'announcing') {
      if (elapsed >= announceFor) {
        this.castingState = 'entering';
        this.castingAnimationStart = now;
      }
    } else if (this.castingState === 'entering') {
      if (elapsed >= CAST_GROW_SEC) {
        this.castingState = 'active';
        this.castingAnimationStart = now;
      }
    } else if (this.castingState === 'active') {
      if (elapsed >= CAST_SPEECH_HOLD_LARGE_SEC) {
        this._presentCastNameplate(this.currentCastingAbility);
      }
      if (elapsed >= activeDuration) {
        this.castingState = 'exiting';
        this.castingAnimationStart = now;
      }
    } else if (this.castingState === 'exiting') {
      if (elapsed >= exitDuration) {
        this.castingState = 'idle';
        this.castingDuration = 0;
        this._nameplatePresentedFor = null;
        this.currentCastingAbility = null;
      }
    }
  }

  /**
   * @param {object} ability resolved hero power
   */
  castHeroAbility(ability) {
    if (!ability) return;
    this.currentCastingAbility = ability;
    this.gameState?.renderer?.impactFx?.blessingWash?.();

    const soundMode = ability.soundMode ?? 'once';
    const soundKey = ability.soundKey || ability.type;
    if (soundMode === 'once' && soundKey && typeof window !== 'undefined' && window.AudioManager) {
      // Dedicated file is assets/sounds/sfx/heroes/{type}.wav. Missing files play heroes/default.wav.
      window.AudioManager.playSFX(soundKey, { fallbackKey: 'hero-ability-default' });
    }

    this._presentCastNameplate(ability);

    switch (ability.type) {
      case 'ancient-blessing':
        this.castAncientBlessing();
        break;
      case 'seek-water':
        this.castSeekWater();
        break;
      case 'windfall':
        this.castWindfall();
        break;
      case 'fortune':
        this.castFortune();
        break;
      case 'suppression':
        this.castSuppression();
        break;
      case 'favor':
        this.castFavor();
        break;
      case 'sentry':
        this.castSentry(ability);
        break;
      default:
        break;
    }
  }

  /**
   * Hex that can hold a tossed gift.
   * Unburned ground is preferred. Burning hexes are used only when nothing else is open,
   * including when every hex is on fire, already holding something, or both.
   * @param {object|null|undefined} hex
   * @param {{ allowBurning?: boolean, allowOccupied?: boolean }} [options]
   */
  isGiftLandingHex(hex, options = {}) {
    if (!hex || hex.isTown) return false;
    if (!options.allowBurning && hex.isBurning) return false;
    if (!options.allowOccupied && this._giftHexOccupied(hex)) return false;
    if (options.allowOccupied && !this._canForceGiftOntoHex(hex)) return false;
    return true;
  }

  /** True when a structure or pickup already claims the hex. */
  _giftHexOccupied(hex) {
    return !!(
      hex.hasTower ||
      hex.hasWaterTank ||
      hex.hasFireSpawner ||
      hex.hasTempPowerUpItem ||
      hex.hasHexalonSample || hex.pendingHexalonSample ||
      hex.hasMysteryItem ||
      hex.hasCurrencyItem ||
      hex.hasBurningVault ||
      hex.hasDungeonEntrance ||
      hex.hasArtifactItem ||
      hex.hasDigSite ||
      hex.hasSuppressionBomb ||
      hex.hasSixagon
    );
  }

  /**
   * Last-resort landing when every open hex is taken.
   * A second water tank or map pickup is not stacked on one already there.
   * @param {object} hex
   */
  _canForceGiftOntoHex(hex) {
    if (!hex || hex.isTown) return false;
    if (hex.hasWaterTank || hex.hasCurrencyItem) return false;
    return true;
  }

  /**
   * Arc a tossed gift from the hero portrait onto `hex`.
   * Later gifts in the same cast leave a beat later so they don't stack in the air.
   * @param {object} hex
   * @param {number} staggerIndex
   */
  _heroThrowForHex(hex, staggerIndex) {
    const to = axialToPixel(hex.q, hex.r);
    const origin = this.gameState?.renderer?.getHeroThrowOriginWorld?.();
    const fromX = Number.isFinite(origin?.x) ? origin.x : to.x;
    const fromY = Number.isFinite(origin?.y) ? origin.y : to.y - 180;
    const dist = Math.hypot(to.x - fromX, to.y - fromY);
    return {
      fromX,
      fromY,
      durationMs: Math.round(Math.max(720, Math.min(1280, 480 + dist * 0.62))),
      spin: rngSim().next() < 0.5 ? -1 : 1,
      delayMs: staggerIndex * 110,
    };
  }

  /**
   * Open unburned hexes first, then open burning hexes, then burning hexes that
   * already hold something, then any remaining hex that can still take a gift.
   * @param {Array<object>} hexes
   * @returns {object|null}
   */
  _pickAncientBlessingHex(hexes) {
    const open = [];
    const burningOpen = [];
    const burningOccupied = [];
    const occupied = [];
    for (const hex of hexes) {
      if (this.isGiftLandingHex(hex)) {
        open.push(hex);
      } else if (this.isGiftLandingHex(hex, { allowBurning: true })) {
        burningOpen.push(hex);
      } else if (hex?.isBurning && this.isGiftLandingHex(hex, { allowBurning: true, allowOccupied: true })) {
        burningOccupied.push(hex);
      } else if (this.isGiftLandingHex(hex, { allowBurning: true, allowOccupied: true })) {
        occupied.push(hex);
      }
    }
    if (open.length) return rngSim().pick(open);
    if (burningOpen.length) return rngSim().pick(burningOpen);
    if (burningOccupied.length) return rngSim().pick(burningOccupied);
    if (occupied.length) return rngSim().pick(occupied);
    return null;
  }

  /**
   * Toss 2 tree juices and 3 of each water item onto random hexes.
   * Landings prefer open unburned hexes, then open burning hexes, then occupied hexes.
   */
  castAncientBlessing() {
    const grid = this.gameState?.gridSystem;
    const currency = this.gameState?.currencyItemSystem;
    const water = this.gameState?.waterTankSystem;
    if (!grid?.getAllHexes) return;

    const gifts = [];
    for (let i = 0; i < 2; i++) gifts.push({ kind: 'tree_juice' });
    for (const typeId of Object.keys(CONFIG.WATER_TANK_TYPES || {})) {
      for (let i = 0; i < 3; i++) gifts.push({ kind: 'water', typeId });
    }
    rngSim().shuffle(gifts);

    let thrown = 0;

    for (const gift of gifts) {
      const hex = this._pickAncientBlessingHex(grid.getAllHexes());
      if (!hex) break;

      const heroThrow = this._heroThrowForHex(hex, thrown);
      const onFire = !!hex.isBurning;
      const sharing = this._giftHexOccupied(hex);

      if (gift.kind === 'tree_juice') {
        const id = currency?.spawnCurrencyItem?.(hex.q, hex.r, 'tree_juice', 1, false, {
          allowPath: true,
          allowBurning: onFire,
          allowOccupied: sharing,
          heroThrow,
        });
        if (!id) continue;
      } else {
        const id = water?.spawnWaterTank?.(hex.q, hex.r, {
          typeId: gift.typeId,
          allowBurning: onFire,
          allowOccupied: sharing,
          heroThrow,
        });
        if (!id) continue;
      }
      thrown += 1;
    }
  }

  /**
   * Toss an equally weighted count of water buckets (3 through 6).
   * Each bucket uses the Ancient Blessing landing order: open unburned hexes first,
   * then open burning hexes, then hexes that already hold something.
   */
  castSeekWater() {
    const grid = this.gameState?.gridSystem;
    const water = this.gameState?.waterTankSystem;
    if (!grid?.getAllHexes || !water?.spawnWaterTank) return;

    const count = rngSim().intRange(3, 6);
    let thrown = 0;

    for (let i = 0; i < count; i++) {
      const hex = this._pickAncientBlessingHex(grid.getAllHexes());
      if (!hex) break;

      const onFire = !!hex.isBurning;
      const sharing = this._giftHexOccupied(hex);
      const id = water.spawnWaterTank(hex.q, hex.r, {
        typeId: 'water_bucket',
        allowBurning: onFire,
        allowOccupied: sharing,
        heroThrow: this._heroThrowForHex(hex, thrown),
      });
      if (!id) continue;
      thrown += 1;
    }
  }

  /**
   * Toss an equally weighted count of Gifts of the Grove (3 through 6).
   * Each gift's rarity uses the usual weighted pool, limited to gifts available this wave group.
   * Landings use the same open hexes as a normal gift spawn.
   */
  castWindfall() {
    const grid = this.gameState?.gridSystem;
    const mystery = this.gameState?.mysteryItemSystem;
    if (!grid?.getHex || !mystery?.getValidSpawnLocations || !mystery?.spawnMysteryItem) return;

    const count = rngSim().intRange(3, 6);
    let thrown = 0;

    for (let i = 0; i < count; i++) {
      const locations = mystery.getValidSpawnLocations();
      if (!locations.length) break;
      const spot = rngSim().pick(locations);
      const itemId = mystery.getRandomMysteryItemId?.();
      if (!spot || !itemId) break;

      const hex = grid.getHex(spot.q, spot.r) || spot;
      const id = mystery.spawnMysteryItem(spot.q, spot.r, itemId, {
        heroThrow: this._heroThrowForHex(hex, thrown),
      });
      if (!id) continue;
      thrown += 1;
    }
  }

  /**
   * Toss an equally weighted count of money pickups (10 through 15).
   * Each face value is an equally weighted whole dollar from $10 through $30.
   * Fortune triples that value when the pickup is collected.
   * Landings follow the Ancient Blessing order: open unburned hexes first, then burning hexes.
   */
  castFortune() {
    const grid = this.gameState?.gridSystem;
    const currency = this.gameState?.currencyItemSystem;
    if (!grid?.getAllHexes || !currency?.spawnCurrencyItem) return;

    const count = rngSim().intRange(10, 15);
    let thrown = 0;

    for (let i = 0; i < count; i++) {
      const hex = this._pickAncientBlessingHex(grid.getAllHexes());
      if (!hex) break;

      const onFire = !!hex.isBurning;
      const sharing = this._giftHexOccupied(hex);
      const id = currency.spawnCurrencyItem(hex.q, hex.r, 'currency', rngSim().intRange(10, 30), false, {
        allowPath: true,
        allowBurning: onFire,
        allowOccupied: sharing,
        heroThrow: this._heroThrowForHex(hex, thrown),
      });
      if (!id) continue;
      thrown += 1;
    }
  }

  /**
   * Toss an equally weighted count of level-1 suppression bombs (6 through 10).
   * Landings follow the Ancient Blessing order.
   */
  castSuppression() {
    this._tossCurrencyPickups(rngSim().intRange(6, 10), 'suppression_bomb', 1);
  }

  /**
   * Toss an equally weighted count of temporary power-ups (5 through 10).
   * Each power-up is chosen with the usual rarity weights, limited to ones available now.
   * Landings use the same open hexes as a normal temp power-up spawn.
   */
  castFavor() {
    const grid = this.gameState?.gridSystem;
    const temp = this.gameState?.tempPowerUpItemSystem;
    if (!grid?.getHex || !temp?.getValidSpawnLocations || !temp?.spawnTempPowerUpItem) return;

    const count = rngSim().intRange(5, 10);
    let thrown = 0;

    for (let i = 0; i < count; i++) {
      const locations = temp.getValidSpawnLocations();
      if (!locations.length) break;
      const spot = rngSim().pick(locations);
      const powerUpId = temp.getRandomPowerUpId?.();
      if (!spot || !powerUpId) break;

      const hex = grid.getHex(spot.q, spot.r) || spot;
      const id = temp.spawnTempPowerUpItem(spot.q, spot.r, powerUpId, {
        heroThrow: this._heroThrowForHex(hex, thrown),
      });
      if (!id) continue;
      thrown += 1;
    }
  }

  /**
   * While sentinel towers are locked, toss an equally weighted count of level-1 shields (6 through 12).
   * Sentry's shield-strength bonus applies when a shield is used, not to the tossed level.
   * @param {object} ability
   */
  castSentry(ability) {
    if (!ability?.metaLocked) return;
    this._tossCurrencyPickups(rngSim().intRange(6, 12), 'shield', 1);
  }

  /**
   * Toss currency-system pickups onto Ancient Blessing landings.
   * @param {number} count
   * @param {string} itemType
   * @param {number} value level for shields and suppression bombs, or a money amount
   */
  _tossCurrencyPickups(count, itemType, value) {
    const grid = this.gameState?.gridSystem;
    const currency = this.gameState?.currencyItemSystem;
    if (!grid?.getAllHexes || !currency?.spawnCurrencyItem) return;

    let thrown = 0;
    const n = Math.max(0, Math.floor(Number(count) || 0));
    for (let i = 0; i < n; i++) {
      const hex = this._pickAncientBlessingHex(grid.getAllHexes());
      if (!hex) break;

      const onFire = !!hex.isBurning;
      const sharing = this._giftHexOccupied(hex);
      const id = currency.spawnCurrencyItem(hex.q, hex.r, itemType, value, false, {
        allowPath: true,
        allowBurning: onFire,
        allowOccupied: sharing,
        heroThrow: this._heroThrowForHex(hex, thrown),
      });
      if (!id) continue;
      thrown += 1;
    }
  }
}
