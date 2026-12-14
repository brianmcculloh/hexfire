// Game Loop - Manages rendering and game ticks

import { CONFIG, formatActiveWaveTimerText, formatWaterDamageRate, getTowerDisplayName, isPreWavePlacementIdle } from './config.js';
import { waterPowerOverlayRgba } from './utils/renderer.js';
import { beginWaterHitPass, endWaterHitPass } from './utils/waterHitPass.js';
import { isStarCinematicActive } from './systems/starSystem.js';
import { drawMomentReel, tickMomentReel } from './utils/runMoments.js';
import { AudioManager } from './utils/audioManager.js';
import { updateTowerStatusPanel } from './utils/towerStatusPanel.js';
import { isEmpSimulationActive } from './utils/mapPresentationDefer.js';
import { updateAutoShieldTosses } from './utils/autoShieldToss.js';
import { setHiddenIfChanged, setTextIfChanged } from './utils/domWrite.js';
import { tickItemSigils } from './utils/itemSigils.js';

function _hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function _lerpChannel(a, b, t) {
  return Math.round(a + (b - a) * t);
}

let waterPowerLegendGradientReady = false;
/** Seconds for the water-power map and its scale to fade fully in or out. */
const WATER_POWER_OVERLAY_FADE_SECONDS = 0.42;
let waterPowerOverlayOpacity = 0;
let waterPowerOverlayFadeInitialized = false;

/** Ease the overlay toward on or off. The first frame matches the current setting. */
function updateWaterPowerOverlayFade(dtSeconds) {
  const target = CONFIG.SHOW_WATER_POWER_OVERLAY === true ? 1 : 0;
  if (!waterPowerOverlayFadeInitialized) {
    waterPowerOverlayOpacity = target;
    waterPowerOverlayFadeInitialized = true;
    return waterPowerOverlayOpacity;
  }
  if (waterPowerOverlayOpacity === target) return waterPowerOverlayOpacity;
  const step = Math.min(1, Math.max(0, dtSeconds) / WATER_POWER_OVERLAY_FADE_SECONDS);
  const remaining = Math.abs(target - waterPowerOverlayOpacity);
  const eased = step * (0.45 + 0.55 * remaining);
  waterPowerOverlayOpacity = target > waterPowerOverlayOpacity
    ? Math.min(target, waterPowerOverlayOpacity + eased)
    : Math.max(target, waterPowerOverlayOpacity - eased);
  if (Math.abs(target - waterPowerOverlayOpacity) < 0.012) {
    waterPowerOverlayOpacity = target;
  }
  return waterPowerOverlayOpacity;
}

/** Show or hide the water-power scale, and keep its HP/s labels in sync with the map. */
function syncWaterPowerOverlayLegend(gameState, opacity = 0) {
  const el = document.getElementById('waterPowerOverlayLegend');
  if (!el) return;
  const visible = opacity > 0.004;
  el.style.opacity = visible ? String(opacity) : '0';
  setHiddenIfChanged(el, !visible);
  if (!visible) return;

  if (!waterPowerLegendGradientReady) {
    const bar = document.getElementById('waterPowerOverlayLegendBar');
    if (bar) {
      const stops = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        stops.push(`${waterPowerOverlayRgba(t)} ${(t * 100).toFixed(0)}%`);
      }
      bar.style.background = `linear-gradient(90deg, ${stops})`;
      waterPowerLegendGradientReady = true;
    }
  }

  const min = gameState?.towerSystem?.waterPowerCoverageMin || 0;
  const max = gameState?.towerSystem?.waterPowerCoverageMax || 0;
  const minEl = document.getElementById('waterPowerOverlayLegendMin');
  const maxEl = document.getElementById('waterPowerOverlayLegendMax');
  if (!minEl || !maxEl) return;
  if (!(max > 0)) {
    setTextIfChanged(minEl, 'none');
    setTextIfChanged(maxEl, '0 HP/s');
    return;
  }
  const minLabel = `${formatWaterDamageRate(min)} HP/s`;
  const maxLabel = `${formatWaterDamageRate(max)} HP/s`;
  if (Math.abs(max - min) < 0.005) {
    setTextIfChanged(minEl, 'covered');
    setTextIfChanged(maxEl, maxLabel);
  } else {
    setTextIfChanged(minEl, minLabel);
    setTextIfChanged(maxEl, maxLabel);
  }
}

function _lerpColor(hexA, hexB, t) {
  const A = _hexToRgb(hexA);
  const B = _hexToRgb(hexB);
  const r = _lerpChannel(A.r, B.r, t);
  const g = _lerpChannel(A.g, B.g, t);
  const b = _lerpChannel(A.b, B.b, t);
  return `#${[r, g, b].map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * FPS readout color, scaled for a 60fps target:
 *   ≥58 → bright lime, 45–58 → yellow→lime, 25–45 → orange→yellow, <25 → red→orange.
 * @param {number} fps
 * @returns {string} CSS hex color for the numeric part only
 */
function fpsValueColor(fps) {
  const fp = Math.max(0, Math.min(999, fps));
  if (fp >= 58) return '#BFFF00';
  if (fp >= 45) {
    const t = (fp - 45) / 13;
    return _lerpColor('#FFD700', '#BFFF00', t);
  }
  if (fp >= 25) {
    const t = (fp - 25) / 20;
    return _lerpColor('#FF5500', '#FFD700', t);
  }
  const t = fp / 25;
  return _lerpColor('#FF0000', '#FF5500', t);
}

function towerBurnToastLabel(towerType) {
  return getTowerDisplayName(towerType) || 'Tower';
}

export class GameLoop {
  constructor(gameState, renderer) {
    this.gameState = gameState;
    this.renderer = renderer;
    this.isPaused = false;
    this.lastTickTime = 0;
    this.lastFrameTime = 0;
    this.tickInterval = null;
    this.animationFrameId = null;
    this.tickCallbacks = [];
    this.idleTowerUpdateAccumulator = 0;
    this.idleTowerUpdateInterval = 0.25;
    this.gameSpeed = 1;
    this._hitStopUntil = 0;
    this._hitStopScale = 1;
    
    // FPS tracking
    this.frameCount = 0;
    this.fpsLastTime = performance.now();
    this.currentFps = 0;
    this.fpsUpdateInterval = 500; // Update FPS display every 500ms
    
    // Track alarm sound for grove burning
    this.alarmLoopHandle = null;
    // Single looped SFX while any player tower takes net fire/vortex damage (paired with burn toast)
    this.towerAlarmLoopHandle = null;
    // Single looped SFX while any active dig site takes net fire damage (paired with burn toast)
    this.digSiteAlarmLoopHandle = null;
    // Single looped SFX while any burning container is zapping a tower
    this.burningZapLoopHandle = null;
    // Single looped SFX while any sixagon is healing a tower
    this.sixagonHealLoopHandle = null;
    
    // Track countdown sound (plays once when 10 seconds left)
    this.countdownPlayed = false;

    /** Previous-frame burning state for one-shot "X is burning!" toasts (aligned with alarm SFX). */
    this._burnToastPrevGroveBurning = false;
    this._burnToastPrevTowerIds = new Set();
    this._burnToastPrevDigSiteIds = new Set();

    /**
     * Reusable per-frame scratch buffers for burn-toast prev-id Sets.
     */
    this._burnToastPrevTowerIdsScratch = new Set();
    this._burnToastPrevDigSiteIdsScratch = new Set();
  }

  /**
   * Start the game loop.
   *
   * Idempotent: if a render loop or tick interval is already alive, this becomes a
   * "reset state but don't spawn a second chain" call. Without this guard, calling
   * start() twice would stack two `requestAnimationFrame(render)` chains and two
   * `setInterval` ticks — the same compounding-loops failure mode that the
   * `_updateUIRafScheduled` flag in main.js prevents for `updateUI`. Today only one
   * caller invokes start(), but the guard prevents the bug from ever resurfacing if
   * the boot/restart flow grows.
   */
  start() {
    const alreadyRunning = this.animationFrameId != null || this.tickInterval != null;
    this.isPaused = false;
    this._burnToastPrevGroveBurning = false;
    this._burnToastPrevTowerIds.clear();
    this._burnToastPrevDigSiteIds.clear();
    this._burnToastPrevTowerIdsScratch.clear();
    this._burnToastPrevDigSiteIdsScratch.clear();
    if (alreadyRunning) return;
    this.startRenderLoop();
    this.startTickLoop();
  }

  /**
   * Pause the game loop
   */
  pause() {
    if (!this.isPaused) {
      this.isPaused = true;
      // Track when we paused for temporary power-up timer adjustment
      if (this.gameState) {
        this.gameState.pauseStartTime = Date.now();
      }
    }
  }

  /**
   * Resume the game loop
   */
  resume() {
    if (this.isPaused) {
      this.isPaused = false;
      this.lastTickTime = Date.now();
      
      // Extend temporary power-up expiration times by the paused duration
      if (this.gameState && this.gameState.pauseStartTime) {
        const pausedDuration = Date.now() - this.gameState.pauseStartTime;
        if (this.gameState.player && this.gameState.player.tempPowerUps) {
          this.gameState.player.tempPowerUps.forEach(temp => {
            temp.expiresAt += pausedDuration;
          });
        }
        this.gameState.pauseStartTime = null;
      }
    }
  }

  /**
   * Stop the game loop completely. Null the handles so a subsequent start() will
   * actually restart the chains rather than being treated as already-running by
   * the start() idempotency guard.
   */
  stop() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  /**
   * Start the render loop (60 FPS)
   * Rendering continues even when paused (only game logic stops)
   */
  startRenderLoop() {
    const render = (currentTime) => {
      // Calculate FPS
      this.frameCount++;
      const elapsed = currentTime - this.fpsLastTime;
      
      if (elapsed >= this.fpsUpdateInterval) {
        this.currentFps = Math.round((this.frameCount * 1000) / elapsed);
        this.frameCount = 0;
        this.fpsLastTime = currentTime;
        
        // FPS readout under top-left HUD (setting: CONFIG.SHOW_FPS_COUNTER)
        if (CONFIG.SHOW_FPS_COUNTER) {
          const fpsValueEl = document.getElementById('fpsCounterValue');
          if (fpsValueEl) {
            fpsValueEl.textContent = String(this.currentFps);
            fpsValueEl.style.color = fpsValueColor(this.currentFps);
          }
        }
      }
      
      // Always render, even when paused (so player can see towers during placement).
      // Skip the map while the star showcase is compositing — last frame stays on screen
      // under the overlay, and we avoid fighting hundreds of FX draws for GPU time.
      // Guard the frame so a single thrown error can't break the requestAnimationFrame
      // chain — without this, one bad frame permanently freezes the game (FPS → 0) until
      // a manual refresh. We log (throttled) and keep the loop alive instead.
      try {
        if (!isStarCinematicActive()) {
          this.render();
        }
      } catch (err) {
        this._reportRenderError(err);
      }
      this.animationFrameId = requestAnimationFrame(render);
    };
    render(performance.now());
  }

  /**
   * Start the game tick loop (1 second intervals)
   */
  startTickLoop() {
    this.lastTickTime = Date.now();
    
    this.tickInterval = setInterval(() => {
      if (!this.isPaused) {
        this.tick();
      }
    }, CONFIG.GAME_TICK_RATE / this.getGameSpeed());
  }

  /** Player-chosen speed (1, 2, or 3). Tutorial always runs at 1×. */
  getGameSpeed() {
    if (this.gameState?.tutorialMode) return 1;
    return this.gameSpeed || 1;
  }

  setGameSpeed(speed) {
    const allowed = CONFIG.GAME_SPEEDS || [1, 2, 3];
    const next = allowed.includes(speed) ? speed : 1;
    if (next === this.gameSpeed) return;
    this.gameSpeed = next;
    // Re-arm the tick so fire spread and spawners follow the new rate right away.
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
      this.startTickLoop();
    }
  }

  cycleGameSpeed() {
    const allowed = CONFIG.GAME_SPEEDS || [1, 2, 3];
    const i = allowed.indexOf(this.gameSpeed || 1);
    this.setGameSpeed(allowed[(i + 1) % allowed.length]);
    return this.gameSpeed;
  }

  /**
   * Briefly slow the simulation for impact (FX keep playing at full speed).
   * Overlapping calls extend rather than stack.
   */
  hitStop(ms = 140, scale = 0.06) {
    if (CONFIG.HIT_STOP_ENABLED === false || CONFIG.IMPACT_FX?.enabled === false) return;
    const until = performance.now() + Math.max(0, Math.min(400, ms));
    if (until > this._hitStopUntil) {
      this._hitStopUntil = until;
      this._hitStopScale = scale;
    }
  }

  getSimTimeScale() {
    const speed = this.getGameSpeed();
    if (this._hitStopUntil && performance.now() < this._hitStopUntil) return speed * this._hitStopScale;
    return speed;
  }

  /**
   * A few gameplay timers are wall-clock deadlines (temp power-ups, boss barrages).
   * Shift them by however far sim time ran ahead of (or behind) real time this
   * frame — the same idea resume() uses to add back paused time.
   */
  _shiftWallClockDeadlines(aheadMs) {
    if (!Number.isFinite(aheadMs) || aheadMs === 0) return;
    const temps = this.gameState?.player?.tempPowerUps;
    if (temps?.length) {
      for (let i = 0; i < temps.length; i++) {
        if (Number.isFinite(temps[i].expiresAt)) temps[i].expiresAt -= aheadMs;
      }
    }
    this.gameState?.bossSystem?.shiftWallClockDeadlines?.(aheadMs);
  }

  /**
   * Register a callback to be called on each tick
   * @param {Function} callback - Function to call on tick
   */
  onTick(callback) {
    this.tickCallbacks.push(callback);
  }

  /**
   * Game tick - updates game logic
   */
  tick() {
    // Call all registered tick callbacks
    this.tickCallbacks.forEach(callback => callback());
    
    // Update game state tick counter
    if (this.gameState) {
      this.gameState.tickCount = (this.gameState.tickCount || 0) + 1;
    }
  }

  /**
   * Render frame - draws everything
   */
  render() {
    // Calculate deltaTime for this frame
    const now = Date.now();
    const frameDelta = this.lastFrameTime ? (now - this.lastFrameTime) / 1000 : 0.016;
    tickMomentReel(this.gameState, frameDelta);
    // Simulation runs on scaled time (game speed × hit-stop); UI, camera, and FX stay real-time.
    const simDelta = frameDelta * this.getSimTimeScale();
    
    // Update notifications and timer for smooth animation (60fps)
    if (this.lastFrameTime) {
      
      // Update notifications
      if (this.gameState.notificationSystem) {
        this.gameState.notificationSystem.updateFrame(frameDelta);
      }
      updateAutoShieldTosses(this.gameState);
      if (this.gameState.comboSystem) {
        this.gameState.comboSystem.updateFrame(frameDelta);
      }
      
      // Update wave timer for smooth countdown (only when not paused and not in upgrade mode)
      const isEffectivelyPaused = this.isPaused || this.gameState.isUpgradeSelectionMode || this.gameState.isDungeonRewardMode || this.gameState.isBundleReceiptMode || this.gameState.isRepairSelectionMode || this.gameState.isPartsRecycleMode;
      if (simDelta !== frameDelta && this.gameState.wave?.isActive && !isEffectivelyPaused) {
        this._shiftWallClockDeadlines((simDelta - frameDelta) * 1000);
      }

      // Town / grove: any town hex on fire (used by grove alarm + burn-start toasts).
      // Old code iterated all burning hexes (could be hundreds late wave) calling
      // isTownHex on each. The cheap path checks the 7-hex town cluster directly.
      const isAnyTownHexBurning = this.gameState.gridSystem
        ? this.gameState.gridSystem.isAnyTownHexBurning(this.gameState.vortexSystem)
        : false;

      // Grove burn toasts use town hex scan below; tower/dig-site burn alerts run after
      // tower update / dig-site updateHealth (net damage only).
      
      if (this.gameState.waveSystem && this.gameState.wave.isActive && !isEffectivelyPaused) {
        this.gameState.waveSystem.update(simDelta);
        this.gameState.hexalonSampleSystem?.update?.(simDelta);
      }

      const wavePhaseActive = this.gameState.wave?.isActive || this.gameState.wave?.isPlacementPhase;
      const empPresentationActive = isEmpSimulationActive(this.gameState.empSystem);
      if (wavePhaseActive && (!isEffectivelyPaused || empPresentationActive)) {
        this.gameState.empSystem?.update?.(isEffectivelyPaused ? frameDelta : simDelta);
        this.gameState.hexelixirSystem?.update?.(isEffectivelyPaused ? frameDelta : simDelta);
      }

      // Survival hero rotation — transitions always tick; 30s slot only during active wave
      if (this.gameState.survivalHeroSystem?.started) {
        const waveRunning = !!this.gameState.wave?.isActive && !this.gameState.wave?.isPlacementPhase;
        const advanceSlot = waveRunning && !isEffectivelyPaused;
        this.gameState.survivalHeroSystem.update(simDelta, advanceSlot);
      }
      
      // Update timer display (always show current remaining time when wave is active, even if paused)
      if (this.gameState.waveSystem) {
        let timerText;
        
        timerText = formatActiveWaveTimerText(this.gameState);
        
        const waveTimer = document.getElementById('waveTimer');
        if (waveTimer) {
          setTextIfChanged(waveTimer, timerText);
        }
        
        // Update overlay timer
        const overlayWaveTimer = document.getElementById('overlayWaveTimer');
        if (overlayWaveTimer) {
          setTextIfChanged(overlayWaveTimer, timerText);
          
          // Change color to #ff0065 when 10 seconds or less remain (countdown waves only)
          const tr = this.gameState.wave.timeRemaining;
          const low =
            this.gameState.wave.isActive &&
            !this.gameState.wave.untimedSurvival &&
            Number.isFinite(tr) &&
            tr <= 10;
          overlayWaveTimer.classList.toggle('is-low', low);
          if (low) {
            overlayWaveTimer.style.color = '#ff0065';
            
            // Play countdown sound once when timer hits 10 seconds (volume doubled for visibility)
            if (!this.countdownPlayed) {
              this.countdownPlayed = true;
              const baseVol = window.__audioConfig?.sfxVolume ?? 0.8;
              AudioManager.playSFX('countdown', { volume: Math.min(1, baseVol * 2) });
            }
          } else {
            overlayWaveTimer.style.color = 'white';
            // Reset countdown flag when timer is above 10 seconds (for next wave)
            this.countdownPlayed = false;
          }
          
        }

        // Keep the compact floating top stats timer ticking when the left
        // overlays are hidden (no-op while they're visible).
        if (window.updateFloatingTopStats) {
          window.updateFloatingTopStats();
        }
        
        // Start looping alarm sound when grove is burning (but not after game over), and only when wave is not paused
        if (isAnyTownHexBurning && !this.gameState.gameOver && !isEffectivelyPaused && CONFIG.AUDIO_ALARM_GROVE_ENABLED !== false) {
          if (!this.alarmLoopHandle) {
            this.alarmLoopHandle = AudioManager.playLoopingSFX('alarm');
          }
        } else {
          // Stop alarm loop when grove is no longer burning, or when paused
          if (this.alarmLoopHandle) {
            this.alarmLoopHandle.stop();
            this.alarmLoopHandle = null;
          }
        }
      }

      // One zap loop while any burning container is shocking a tower. Extra bolts do not stack another copy.
      const burningZapActive = !this.gameState.gameOver
        && !isEffectivelyPaused
        && !!this.gameState.wave?.isActive
        && (this.gameState.burningVaultSystem?.getActiveZapLinks?.().length || 0) > 0;
      if (burningZapActive) {
        if (!this.burningZapLoopHandle) {
          this.burningZapLoopHandle = AudioManager.playLoopingSFX('burning_zap');
        }
      } else if (this.burningZapLoopHandle) {
        this.burningZapLoopHandle.stop();
        this.burningZapLoopHandle = null;
      }

      // Temporarily disabled: the heal loop was too distracting. Uncomment to restore.
      // One heal loop while any sixagon vine is attached. Extra towers do not stack another copy.
      /*
      const sixagonHealActive = !this.gameState.gameOver
        && !isEffectivelyPaused
        && !!this.gameState.wave?.isActive
        && !!this.gameState.sixagonSystem?.isAnyTowerReceivingHeal?.();
      if (sixagonHealActive) {
        if (!this.sixagonHealLoopHandle) {
          this.sixagonHealLoopHandle = AudioManager.playLoopingSFX('sixagon_healing', { loopGap: 0.75 });
        }
      } else if (this.sixagonHealLoopHandle) {
        this.sixagonHealLoopHandle.stop();
        this.sixagonHealLoopHandle = null;
      }
      */

      // One-shot toasts when something protected catches fire (same pause/game-over rules as alarm SFX)
      const ns = this.gameState.notificationSystem;
      const canBurnToast =
        ns && !this.gameState.gameOver && !isEffectivelyPaused;
      if (canBurnToast) {
        if (
          this.gameState.waveSystem &&
          isAnyTownHexBurning &&
          !this._burnToastPrevGroveBurning
        ) {
          // Replace the vortex-near toast if it's still up so entry doesn't stack two alerts.
          ns.dismissToastsWithMessage?.('A vortex is near The Grove!');
          ns.showToast('The Ancient Grove is burning!', 3000, 'negative');
        }
      }
      this._burnToastPrevGroveBurning = isAnyTownHexBurning;
      
      // One water pass covers this frame's sprays and the pickups those sprays pop
      // (gifts, burning containers). The pass ends before the next frame, so a later
      // spray or a second bomb can still collect what was left behind.
      beginWaterHitPass(this.gameState);
      try {
      // Update tower system every frame for smooth extinguishing (only when not paused and not in upgrade mode)
      let towerSystemUpdatedThisFrame = false;
      if (this.gameState.towerSystem && !isEffectivelyPaused) {
        const isWaveActive = this.gameState.wave?.isActive;
        const burningCount = this.gameState.gridSystem?.getBurningHexes?.().length || 0;
        const isIdle = !isWaveActive && burningCount === 0;
        if (isIdle) {
          this.idleTowerUpdateAccumulator += simDelta;
          if (this.idleTowerUpdateAccumulator >= this.idleTowerUpdateInterval) {
            const dt = this.idleTowerUpdateAccumulator;
            this.idleTowerUpdateAccumulator = 0;
            this.gameState.towerSystem.update(dt);
            towerSystemUpdatedThisFrame = true;
          }
        } else {
          this.idleTowerUpdateAccumulator = 0;
          this.gameState.towerSystem.update(simDelta);
          towerSystemUpdatedThisFrame = true;
        }

        if (towerSystemUpdatedThisFrame) {
          const damagingTowerIds =
            this.gameState.towerSystem.getTowerIdsWithNetFireDamage();
          const isAnyTowerTakingNetFireDamage = damagingTowerIds.size > 0;
          if (canBurnToast && ns) {
            for (const towerId of damagingTowerIds) {
              if (this._burnToastPrevTowerIds.has(towerId)) continue;
              const tower = this.gameState.towerSystem.towers.get(towerId);
              if (!tower?.isActive) continue;
              const label = towerBurnToastLabel(tower.type);
              ns.showToast(`Your ${label} is burning!`, 3000, 'negative');
            }
          }
          if (
            isAnyTowerTakingNetFireDamage &&
            !this.gameState.gameOver &&
            CONFIG.AUDIO_ALARM_TOWER_ENABLED !== false
          ) {
            if (!this.towerAlarmLoopHandle) {
              this.towerAlarmLoopHandle = AudioManager.playLoopingSFX('alarm_tower');
            }
          } else if (this.towerAlarmLoopHandle) {
            this.towerAlarmLoopHandle.stop();
            this.towerAlarmLoopHandle = null;
          }
          const prevTowerIds = this._burnToastPrevTowerIdsScratch;
          prevTowerIds.clear();
          for (const id of damagingTowerIds) prevTowerIds.add(id);
          this._burnToastPrevTowerIdsScratch = this._burnToastPrevTowerIds;
          this._burnToastPrevTowerIds = prevTowerIds;
        }
      } else if (isEffectivelyPaused) {
        // Coverage preview only — no damage. Lets dungeon (and other water-target)
        // tooltips show extinguish ETA during placement / pause from the current layout.
        if (this.gameState.towerSystem?.previewWaterHitRates) {
          this.gameState.towerSystem.previewWaterHitRates();
        } else {
          this.gameState.gridSystem?.clearWaterHitRateDisplay?.();
        }
        if (this.towerAlarmLoopHandle) {
          this.towerAlarmLoopHandle.stop();
          this.towerAlarmLoopHandle = null;
        }
      }
      
      // Update town health every frame for smooth animation (only when not paused and not in upgrade mode)
      if (this.gameState.gridSystem && !isEffectivelyPaused) {
        this.gameState.gridSystem.updateTownHealth(simDelta, this.gameState);
        if (
          this.gameState.wave?.isActive &&
          !this.gameState.gameOver &&
          this.gameState.gridSystem.isTownDestroyed?.()
        ) {
          if (typeof window !== 'undefined' && typeof window.handleGameOver === 'function') {
            window.handleGameOver();
          }
        } else if (
          !this.gameState.wave?.isActive &&
          !this.gameState.gameOver &&
          this.gameState.gridSystem.isTownDestroyed?.()
        ) {
          this.gameState.gridSystem.restoreTownHealth?.(this.gameState.townLevel);
        }
      }

      // Apply map-item HP every frame (after towers add water) so bars don't step on the 1 Hz tick
      if (this.gameState.wave?.isActive && !isEffectivelyPaused) {
        this.gameState.waterTankSystem?.updateHealth?.(simDelta);
        this.gameState.digSiteSystem?.updateHealth?.(simDelta);
        this.gameState.burningVaultSystem?.updateHealth?.(simDelta);
        this.gameState.sixagonSystem?.update?.(simDelta);
        this.gameState.dungeonEntranceSystem?.updateHealth?.(simDelta);
        this.gameState.tempPowerUpItemSystem?.updateHealth?.(simDelta);
        this.gameState.hexalonSampleSystem?.updateHealth?.(simDelta);
        this.gameState.mysteryItemSystem?.updateHealth?.(simDelta);
        this.gameState.artifactSystem?.updateHealth?.(simDelta);
        this.gameState.currencyItemSystem?.updateHealth?.(simDelta);

        // Dig-site burn alert: toast + alarm only when net fire beats water (hex can still burn while protected).
        const damagingDigSiteIds =
          this.gameState.digSiteSystem.getDigSiteIdsWithNetFireDamage();
        const isAnyDigSiteTakingNetFireDamage = damagingDigSiteIds.size > 0;
        if (canBurnToast && ns) {
          for (const siteId of damagingDigSiteIds) {
            if (this._burnToastPrevDigSiteIds.has(siteId)) continue;
            const site = this.gameState.digSiteSystem.digSites.get(siteId);
            if (!site?.isActive) continue;
            const siteName =
              CONFIG.DIG_SITE_TYPES[site.type]?.name || 'Dig site';
            ns.showToast(`Your ${siteName} is burning!`, 3000, 'negative');
          }
        }
        if (
          isAnyDigSiteTakingNetFireDamage &&
          !this.gameState.gameOver &&
          CONFIG.AUDIO_ALARM_DIG_SITE_ENABLED !== false
        ) {
          if (!this.digSiteAlarmLoopHandle) {
            this.digSiteAlarmLoopHandle = AudioManager.playLoopingSFX('alarm_dig_site');
          }
        } else if (this.digSiteAlarmLoopHandle) {
          this.digSiteAlarmLoopHandle.stop();
          this.digSiteAlarmLoopHandle = null;
        }
        const prevDigSiteIds = this._burnToastPrevDigSiteIdsScratch;
        prevDigSiteIds.clear();
        for (const id of damagingDigSiteIds) prevDigSiteIds.add(id);
        this._burnToastPrevDigSiteIdsScratch = this._burnToastPrevDigSiteIds;
        this._burnToastPrevDigSiteIds = prevDigSiteIds;
      } else if (
        (this.gameState.wave?.isActive && isEffectivelyPaused) ||
        this.gameState.wave?.isPlacementPhase
      ) {
        // Aim still matters while paused or during placement: a rotation fades a
        // vine or zap now, and turning onto a sixagon shows the vine immediately.
        // These updates only rebuild the beams. They do not heal or deal zap damage.
        this.gameState.burningVaultSystem?.updateZapLinksPaused?.(frameDelta);
        this.gameState.sixagonSystem?.update?.(frameDelta, true);
        if (this.digSiteAlarmLoopHandle) {
          this.digSiteAlarmLoopHandle.stop();
          this.digSiteAlarmLoopHandle = null;
        }
        if (this.towerAlarmLoopHandle) {
          this.towerAlarmLoopHandle.stop();
          this.towerAlarmLoopHandle = null;
        }
      } else if (!this.gameState.wave?.isActive) {
        this.gameState.sixagonSystem?.clearHealLinks?.();
        const prevDigSiteIds = this._burnToastPrevDigSiteIdsScratch;
        prevDigSiteIds.clear();
        this._burnToastPrevDigSiteIdsScratch = this._burnToastPrevDigSiteIds;
        this._burnToastPrevDigSiteIds = prevDigSiteIds;
        const prevTowerIds = this._burnToastPrevTowerIdsScratch;
        prevTowerIds.clear();
        this._burnToastPrevTowerIdsScratch = this._burnToastPrevTowerIds;
        this._burnToastPrevTowerIds = prevTowerIds;
        if (this.digSiteAlarmLoopHandle) {
          this.digSiteAlarmLoopHandle.stop();
          this.digSiteAlarmLoopHandle = null;
        }
        if (this.towerAlarmLoopHandle) {
          this.towerAlarmLoopHandle.stop();
          this.towerAlarmLoopHandle = null;
        }
      }
      } finally {
        endWaterHitPass(this.gameState);
      }
      
      // Update fire regrowth every frame for smooth animation (only when wave is active and not paused and not in upgrade mode)
      if (this.gameState.fireSystem && this.gameState.wave.isActive && !isEffectivelyPaused) {
        this.gameState.fireSystem.updateRegrowth(simDelta);
      }

      const vortexResolutionInFlight =
        !!this.gameState.comboSystem?.isVortexComboBatchInProgress?.();
      if (
        this.gameState.vortexSystem
        && this.gameState.wave.isActive
        && (!isEffectivelyPaused || vortexResolutionInFlight)
      ) {
        this.gameState.vortexSystem.updateRegrowth(simDelta);
      }
      // Keep grove-adjacent vortex alarm in sync (also stops on pause / wave end / clear).
      this.gameState.vortexSystem?.syncGroveAdjacentAlarm?.();
      
      // Update boss system every frame (only when wave is active and not paused and not in upgrade mode)
      if (this.gameState.bossSystem && this.gameState.wave.isActive && !isEffectivelyPaused) {
        this.gameState.bossSystem.update(simDelta);
      }
      // Item spawn seals are FX: real time, frozen while paused, so they land with the drop bounce.
      if (!isEffectivelyPaused) tickItemSigils(frameDelta);

      if (this.gameState.heroAbilitySystem) {
        if (this.gameState.wave.isActive && !isEffectivelyPaused) {
          this.gameState.heroAbilitySystem.update(simDelta);
        } else if (this.gameState.heroAbilitySystem.castingState !== 'idle') {
          this.gameState.heroAbilitySystem.resetCastingVisualState();
        }
      }
      
      // Update map scroll system every frame for smooth scrolling
      if (this.gameState.inputHandler) {
        const mapScrollSystem = this.gameState.inputHandler.getMapScrollSystem();
        if (mapScrollSystem) {
          mapScrollSystem.update(frameDelta);
        }
        this.gameState.inputHandler.syncDragGhostToHoveredHex?.();
      }
      // Update tutorial arrows when map scrolls so they stay fixed to hex targets
      if (this.gameState.tutorialMode && typeof this.gameState.updateTutorialArrow === 'function') {
        this.gameState.updateTutorialArrow();
      }
      this.gameState.hintSystem?.tick(isEffectivelyPaused ? 0 : frameDelta);
      this.gameState.hintSystem?.reposition();
    }
    
    // Update lastFrameTime for next frame
    this.lastFrameTime = now;

    // Clear canvas
    this.renderer.clear();
    this.renderer.drawMapAmbientFx();

    // Background-only FX (e.g. vortex spawn / boss power) — over wave-group art, under map/GUI
    this.renderer.syncBossPowerMapBackgroundFx();
    this.renderer.drawMapBackgroundFx();
    
    // Update renderer with deltaTime for smooth animations
    this.renderer.render(frameDelta);

    const mapRevealAlpha = this.renderer.getMapRevealAlpha();
    const mapRevealSweep = mapRevealAlpha < 1 ? this.renderer.getMapRevealSweep() : null;
    if (mapRevealAlpha < 1) {
      this.renderer.ctx.save();
      this.renderer.ctx.globalAlpha = mapRevealAlpha;
      if (mapRevealSweep) this.renderer.clipMapRevealSweep(mapRevealSweep);
    }

    // scale world-space draws around viewport center (HUD/boss stay outside)
    this.renderer.beginWorldZoomTransform();

    // Draw grid
    if (this.gameState.gridSystem) {
      this.renderer.drawGrid(this.gameState.gridSystem);
      this.renderer.drawMapAtmosphere(this.gameState.gridSystem);
      this.renderer.drawMapPathIntro(this.gameState.gridSystem);
    }
    
    // Boss targeting sigils: washes sit under the fires, the circles over them.
    if (this.gameState.gridSystem) {
      this.renderer.drawBossSigils(this.gameState.gridSystem, 'ground');
    }

    // Draw fires
    if (this.gameState.gridSystem) {
      this.renderer.drawFires(this.gameState.gridSystem);
      this.renderer.drawBossSigils(this.gameState.gridSystem, 'overlay');
      this.renderer.drawItemSigils(this.gameState.gridSystem, 'ground');
    }

    // Wet / scorched / frosted hex aftermath under towers and pickups
    this.renderer.impactFx.drawGround();
    
    // Draw towers
    const isPlacementPhase = !!this.gameState.wave?.isPlacementPhase;
    if (this.gameState.towerSystem) {
      const towers = this.gameState.towerSystem.getAllTowers();
      towers.forEach(tower => {
        const isSelected = tower.id === this.gameState.selectedTowerId;
        // Placement: omit bases here so AOE/water overlays can paint under them
        this.renderer.drawTower(tower, isSelected, { omitBase: isPlacementPhase });
        
        // Draw water spray if tower is active
        if (tower.affectedHexes && tower.affectedHexes.length > 0) {
          const isDragging = this.gameState.inputHandler?.isDragging && 
                            this.gameState.inputHandler?.dragData?.towerId === tower.id;
          this.renderer.drawTowerSpray(tower, tower.affectedHexes, isSelected, isDragging);
        }
      });

      // Placement: hovered rain/pulsing AOE at 2× opacity, above other towers' AOE fills
      this.renderer.drawHoveredRainPulsingAoeOverlay(this.gameState.towerSystem);

      if (isPlacementPhase) {
        // Shaded aim overlays under bases during placement (wave phase keeps late-pass order)
        this.renderer.drawAllBomberTrajectoryOverlays(this.gameState.towerSystem);
        this.renderer.drawAllBomberImpactOverlays(this.gameState.towerSystem);
        this.renderer.drawAllChargeTrajectoryOverlays(this.gameState.towerSystem);
        this.renderer.drawAllPerimeterRingOverlays(this.gameState.towerSystem);
        this.renderer.drawAllChargeImpactOverlays(this.gameState.towerSystem);
        // Bases above water sprays / AOE tints / aim shades
        this.renderer.drawAllTowerBases(this.gameState.towerSystem);
      }
      
      // Draw water bombs and explosion particles (always call to allow explosion-only frames)
      const waterBombs = this.gameState.towerSystem.getAllWaterBombs();
      this.renderer.drawWaterBombs(waterBombs);
    }
    
    // Suppression bomb blast overlays (sprites are drawn after vortexes)
    if (this.gameState.suppressionBombSystem) {
      this.renderer.drawSuppressionBombs(this.gameState.suppressionBombSystem, { pass: 'overlays' });
    }
    this.renderer.drawAutoShieldTossLandings?.(this.gameState);

    if (this.gameState.empSystem) {
      this.renderer.drawEmps(this.gameState.empSystem);
    }

    if (this.gameState.hexelixirSystem) {
      this.renderer.drawHexelixirs(this.gameState.hexelixirSystem);
    }
    
    // Draw water tanks
    if (this.gameState.waterTankSystem) {
      this.renderer.drawWaterTanks(this.gameState.waterTankSystem);
    }
    
    // Draw dig sites
    if (this.gameState.digSiteSystem) {
      this.renderer.drawDigSites(this.gameState.digSiteSystem);
    }
    
    // Draw fire spawners BEFORE items so items on the same hex render on top
    if (this.gameState.gridSystem) {
      this.renderer.redrawAllSpawners(this.gameState.gridSystem);
      this.renderer.drawAllSpawnerRings(this.gameState.gridSystem);
      this.renderer.drawMapPathIntroSpawnerFx(this.gameState.gridSystem);
    }
    
    // Draw temporary power-up items (after spawners so they appear on top when on same hex)
    if (this.gameState.tempPowerUpItemSystem) {
      this.renderer.drawTempPowerUpItems(this.gameState.tempPowerUpItemSystem);
    }
    if (this.gameState.hexalonSampleSystem) {
      this.renderer.drawHexalonSampleDig(this.gameState.hexalonSampleSystem);
      this.renderer.drawHexalonSamples(this.gameState.hexalonSampleSystem);
    }
    
    // Draw mystery items
    if (this.gameState.mysteryItemSystem) {
      this.renderer.drawMysteryItems(this.gameState.mysteryItemSystem);
    }

    if (this.gameState.artifactSystem) {
      this.renderer.drawArtifacts(this.gameState.artifactSystem);
    }

    if (this.gameState.burningVaultSystem) {
      this.renderer.drawBurningVaults(this.gameState.burningVaultSystem);
    }

    if (this.gameState.dungeonEntranceSystem) {
      this.renderer.drawDungeonEntrances(this.gameState.dungeonEntranceSystem);
    }
    this.renderer.drawMapItemEntranceFx();
    this.renderer.drawItemSigils(this.gameState.gridSystem, 'air');
    
    // Draw currency items
    if (this.gameState.currencyItemSystem) {
      this.renderer.drawCurrencyItems(this.gameState.currencyItemSystem);
    }

    // Upgrade/sellback overlays skip combat FX (water, vines, zaps).
    const skipCombatFxForSelection =
      this.gameState.isUpgradeSelectionMode ||
      this.gameState.isTowerSellbackMode ||
      this.gameState.isRepairSelectionMode ||
      this.gameState.isPartsRecycleMode;
    const skipAmbientCombatFx =
      skipCombatFxForSelection || isPreWavePlacementIdle(this.gameState);
    
    // Path hex borders are drawn in drawGrid() before towers to ensure path borders are above regular hex borders,
    // but towers (bases and turrets) are drawn after the grid to ensure they appear above path borders
    
    // Draw upgrade/sellback/movement-token rings for towers AFTER path borders so they appear on top
    // This ensures the pulsing hex rings are not covered by hex borders
    if (
      this.gameState.towerSystem &&
      (this.gameState.isUpgradeSelectionMode ||
        this.gameState.isTowerSellbackMode ||
        this.gameState.isMovementTokenMode)
    ) {
      this.renderer.drawAllUpgradeRings(this.gameState.towerSystem);
    }
    if (this.renderer.towerFocusPulseRings?.size) {
      this.renderer.drawAllTowerFocusPulseRings();
    }
    
    // Draw placement preview if dragging
    if (this.gameState.placementPreview) {
      const { q, r, isValid } = this.gameState.placementPreview;
      this.renderer.drawPlacementPreview(q, r, isValid);
    }
    
    // Draw all water particles (after spawners, before notifications so XP text appears on top)
    // Skip during upgrade/sellback/etc. — combat is paused and rings are the focus;
    // avoiding N-tower spray draw calls keeps upgrade-mode FPS near the vsync cap.
    // Do NOT skip for dungeon flood/reward — geyser spray must stay visible while paused.
    if (!skipAmbientCombatFx) {
      // Shared GL run: one composite for the group. Anything here that draws 2D must flush the run first.
      this.renderer.beginGlRun();
      try {
        this.renderer.drawAllWaterParticles();
        // Soft mist / shear spray peeling off jet & spread streams (full visuals only)
        this.renderer.drawJetMist();
        // Pulsing tower radial water blasts (dedicated FX; under turrets so spray reads from the nozzle)
        this.renderer.drawPulseBursts();
        // Bomber-family impact sheets (hex wash + rings; dedicated FX, not the particle budget)
        this.renderer.drawBomberBlasts();
      } finally {
        this.renderer.endGlRun();
      }
      this.renderer.drawPulseBurstArcs();
      // Heal vines above water spray, still under the sixagon sigil and turrets.
      this.renderer.drawSixagonHealVines();
      this.renderer.drawHexelixirHealVines();
    }

    if (this.gameState.sixagonSystem) {
      this.renderer.drawSixagons(this.gameState.sixagonSystem);
    }

    this.renderer.drawHeldInventoryMapSprite?.();
    
    // Draw all tower turrets (after water particles for proper z-index)
    if (this.gameState.towerSystem) {
      this.renderer.drawAllTowerTurrets(this.gameState.towerSystem);
    }

    // Hero blessing foil/rim (map + inventory class sync). After turrets so it reads on top of sprites.
    this.renderer.drawHeroBlessingVisuals();

    // Vortexes above every other hex occupant (towers, tanks, pickups, spawners, etc.)
    if (this.gameState.vortexSystem) {
      this.renderer.drawVortexes(this.gameState.vortexSystem);
    }
    this.renderer.drawVortexSpawnGhosts();
    this.renderer.drawVortexCollapses();

    // Draw all fire particles (after water particles, before notifications)
    if (!skipAmbientCombatFx) {
      this.renderer.drawAllFireParticles();

      this.renderer.beginGlRun();
      try {
        // Light sparks rising from ordinary burning hexes (under vortex/dungeon drama)
        this.renderer.drawFireHexSparks();
        // Vortex sparks / flame wisps (on top of vortex sprites + fire FX)
        this.renderer.drawVortexEmbers();
        // Burning vault / dungeon entrance smoulder sparks
        this.renderer.drawSmoulderSparks();
        // Burning vault tesla zaps (vault → targeting towers); above sprites/turrets, under HP bars
        this.renderer.drawBurningVaultZaps();
        // Fire spawner vent jets / flame tongues (volatile burn, after smoulder)
        this.renderer.drawSpawnerEmbers();
      } finally {
        this.renderer.endGlRun();
      }
      // Soft bubbles rising from water buckets / tanks / vats
      this.renderer.drawWaterTankBubbles();
    }

    // Suppression bomb sprites above vortexes, pickups, and other shared-hex occupants.
    if (this.gameState.suppressionBombSystem) {
      this.renderer.drawSuppressionBombs(this.gameState.suppressionBombSystem, { pass: 'sprites' });
    }
    // Bomber/charge/perimeter aim overlays — late pass during waves (above turrets).
    // Placement already drew these under tower bases above.
    if (this.gameState.towerSystem && !isPlacementPhase) {
      this.renderer.drawAllBomberTrajectoryOverlays(this.gameState.towerSystem);
      this.renderer.drawAllBomberImpactOverlays(this.gameState.towerSystem);
      this.renderer.drawAllChargeTrajectoryOverlays(this.gameState.towerSystem);
      this.renderer.drawAllPerimeterRingOverlays(this.gameState.towerSystem);
      this.renderer.drawAllChargeImpactOverlays(this.gameState.towerSystem);
    }

    // Water bucket/tank/vat blast preview on hover (pause + active, placement + waves).
    if (this.gameState.waterTankSystem) {
      this.renderer.drawHoveredWaterTankExplosionOverlay(this.gameState.waterTankSystem);
    }

    // Water and temp power-ups tossed out of a burning vault, above turrets so the throw reads as its own burst.
    if (this.gameState.waterTankSystem) {
      this.renderer.drawVaultThrownWaterTanks(this.gameState.waterTankSystem);
    }
    if (this.gameState.tempPowerUpItemSystem) {
      this.renderer.drawVaultThrownTempPowerUps(this.gameState.tempPowerUpItemSystem);
    }
    if (this.gameState.currencyItemSystem) {
      this.renderer.drawVaultThrownCurrencyItems(this.gameState.currencyItemSystem);
    }

    const waterPowerOverlayOpacityNow = updateWaterPowerOverlayFade(frameDelta);
    const waterPowerMapVisible = waterPowerOverlayOpacityNow > 0.004;

    // Map HP bars after water + fire FX so sprays/particles never obscure them.
    // While the water-power map is up, draw tower HP/shield bars in this pass only so
    // the overlay paints over them; skip every other map HP bar until the overlay is off.
    if (!waterPowerMapVisible) {
      this.renderer.drawAllWorldHealthBarsAfterParticles(this.gameState);
    } else if (this.gameState.towerSystem) {
      this.renderer.drawAllTowerHealthBars(this.gameState.towerSystem);
    }

    // Burning occupied-hex borders drain with fire intensity (late pass, above shields/turrets).
    if (this.gameState.gridSystem) {
      this.renderer.drawBurningOccupiedHexBorders(this.gameState.gridSystem);
    }

    // Arming countdown sits on top of that border so the digit stays readable.
    if (this.gameState.suppressionBombSystem) {
      this.renderer.drawSuppressionBombs(this.gameState.suppressionBombSystem, { pass: 'countdown' });
    }

    // Dungeon flood geyser: above tower streams, turrets, fire, and HP bars so the burst reads
    this.renderer.drawDungeonFloodGeysers();

    // Shockwaves, god rays, steam / smoke, shards — above combat FX, under map text
    this.renderer.impactFx.drawAir();

    // Grove seal-break pulse sits above hex art; the floating label is drawn with other map text.
    this.renderer.drawGroveSealPulse?.();

    // Draw notifications (XP popups, etc) - after water particles so they appear on top
    if (this.gameState.notificationSystem) {
      this.renderer.drawNotifications(this.gameState.notificationSystem);
    }
    
    // Draw lightning strikes (before hex flashes)
    this.renderer.drawLightningStrikes();
    this.renderer.drawHexalonIgnitionArcs();
    this.renderer.drawEmpExtinguishArcs();
    this.renderer.drawEmpShockwaveRings();
    
    // Draw hex flash effects (high z-index)
    this.renderer.updateAndDrawHexFlashes();

    // Tower hover AOe rims above map tints, particles, and combat FX (world space).
    if (this.gameState.towerSystem) {
      this.renderer.drawAllHoveredTowerAoePerimeterOutlines(this.gameState.towerSystem);
    }
    
    // Draw large center-screen power-up notifications (high z-index, on top of most things)
    if (this.renderer) {
      // Disabled: large power-up notifications (now using bottom-edge indicators instead)
      // this.renderer.drawLargePowerUpNotifications();
    }
    
    this.renderer.drawLastInteractedTowerHexBorder();

    // Draw rotation arrows for selected tower (high z-index)
    if (
      this.gameState.towerSystem &&
      this.gameState.selectedTowerId &&
      !this.gameState.inputHandler?.isPlacingTowerFromInventory?.()
    ) {
      const selectedTowerAfterTanks = this.gameState.towerSystem.getTower(this.gameState.selectedTowerId);
      if (selectedTowerAfterTanks) {
        this.renderer.drawRotationArrows(
          selectedTowerAfterTanks.q,
          selectedTowerAfterTanks.r,
          selectedTowerAfterTanks.direction,
          selectedTowerAfterTanks.type
        );
      }
    }

    if (this.renderer?.towerPierceHint) {
      this.renderer.drawTowerPierceHint();
    }

    // end world zoom before screen-fixed canvas layers
    this.renderer.endWorldZoomTransform();

    // Event light bloom + cinematic vignette (screen space)
    this.renderer.impactFx.drawScreen();

    // Final survival wave: rotating hero allies (group 30) — screen-fixed, not zoomed
    this.renderer.drawSurvivalRotatingHero();

    // Temp power-up edge frame (screen space). Drawn before the water-power map so
    // screen-blend glow does not wash out radar colors in the border band.
    if (this.renderer) {
      this.renderer.drawPowerUpBorderGlow();
    }

    // Water-power map: shade every covered hex above sprites and tower HP bars.
    // Screen-fixed (after world zoom) so it aligns with the viewport and layers correctly over edge glow.
    if (waterPowerMapVisible && this.gameState.towerSystem) {
      this.gameState.towerSystem.rebuildWaterPowerCoverage();
      this.renderer.drawWaterPowerOverlay(this.gameState.towerSystem, waterPowerOverlayOpacityNow);
    }
    // Re-draw hover rims above the screen-space water-power map so they stay bright.
    if (this.gameState.towerSystem) {
      this.renderer.beginWorldZoomTransform();
      this.renderer.drawAllHoveredTowerAoePerimeterOutlines(this.gameState.towerSystem);
      this.renderer.endWorldZoomTransform();
    }
    if (this.gameState.momentReel?.playing) {
      drawMomentReel(this.renderer, this.gameState.momentReel);
    }
    syncWaterPowerOverlayLegend(this.gameState, waterPowerOverlayOpacityNow);
    if (!waterPowerMapVisible) {
      const labelRoot = document.getElementById('waterPowerHexLabels');
      if (labelRoot) {
        setHiddenIfChanged(labelRoot, true);
        if (labelRoot.firstChild) labelRoot.replaceChildren();
      }
    }

    if (mapRevealAlpha < 1) {
      this.renderer.ctx.restore();
      this.renderer.drawMapRevealFrontier(mapRevealSweep);
    }

    // Boss-wave hero power portrait (bottom-left, under HP bars and DOM UI)
    this.renderer.drawHeroPowerPortrait();
    // Gifts tossed by a hero ability — screen space so they leave the portrait, then land on the map
    this.renderer.drawHeroTossedTreeJuice(this.gameState.currencyItemSystem);
    this.renderer.drawHeroTossedWaterTanks(this.gameState.waterTankSystem);
    if (this.gameState.suppressionBombSystem) {
      this.renderer.drawHeroTossedSuppressionBombs(this.gameState.suppressionBombSystem);
    }
    this.renderer.drawHeroTossedAutoShields?.(this.gameState);
    this.renderer.drawHeroTossedMysteryItems(this.gameState.mysteryItemSystem);
    this.renderer.drawHeroTossedTempPowerUps(this.gameState.tempPowerUpItemSystem);

    // Draw boss image (high z-index, after everything else)
    // Boss ability text is drawn inside drawBossImage() so it appears above the creature
    if (this.renderer) {
      this.renderer.drawBossImage();
      this.renderer.updateHeroPowerSpeechBubble();
    }
    
    // Draw minimap (separate canvas, always on top)
    if (this.renderer) {
      this.renderer.drawMinimap();
    }

    // Keep canvas tooltips in sync with live values (HP, timers) without requiring mouse movement
    this.gameState?.inputHandler?.refreshGameTooltipIfVisible?.();
    this.gameState?.inputHandler?.tickTowerPierceDwell?.();

    updateTowerStatusPanel(this.gameState);
  }

  /**
   * Log a render-loop exception without spamming the console. A broken frame can recur
   * every frame (60×/s), so we coalesce identical errors and only emit once per second,
   * with a running count so the underlying issue is still visible for debugging.
   * @param {unknown} err
   */
  _reportRenderError(err) {
    const now = performance.now();
    const message = err?.stack || err?.message || String(err);
    if (message === this._lastRenderErrorMessage && now - (this._lastRenderErrorLoggedAt || 0) < 1000) {
      this._renderErrorRepeatCount = (this._renderErrorRepeatCount || 0) + 1;
      return;
    }
    const repeats = this._renderErrorRepeatCount || 0;
    const suffix = message === this._lastRenderErrorMessage && repeats > 0
      ? ` (repeated ${repeats}× since last log)`
      : '';
    console.error(`🛑 Render frame error (loop kept alive)${suffix}:`, err);
    this._lastRenderErrorMessage = message;
    this._lastRenderErrorLoggedAt = now;
    this._renderErrorRepeatCount = 0;
  }

  /**
   * Get elapsed time since last tick in seconds
   * @returns {number} Elapsed time in seconds
   */
  getDeltaTime() {
    const now = Date.now();
    const delta = (now - this.lastTickTime) / 1000;
    return delta;
  }
}

