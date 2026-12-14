/**
 * Captures map / wave-clock state at active-wave start and restores it for Timepiece rewinds.
 * Player inventory, tower placements (except map env), currency, and XP are not reverted.
 * Timepiece: dungeon flood progress is taken from the live map (not wave-start HP); grove refills.
 */

import { CONFIG, getEffectiveIgnitionChance, isFinalSurvivalBossWaveGroup } from '../config.js';
import { restoreRngState } from './rng.js';
import { getSerializedGameStateSnapshot } from './saveLoad.js';
import { resetMapPresentationUiWaits } from './mapPresentationDefer.js';

/**
 * @param {object} gameState
 * @returns {object|null}
 */
export function captureWaveRewindSnapshot(gameState) {
  if (!gameState?.wave) return null;
  const full = getSerializedGameStateSnapshot(gameState);
  const w = gameState.wave || {};
  const waveDuration = w.isScenario
    ? (w.scenarioWaveDuration ?? CONFIG.SCENARIO_WAVE_DURATION)
    : CONFIG.WAVE_DURATION;
  const survivalFinal = isFinalSurvivalBossWaveGroup(gameState);
  return {
    grid: full.grid,
    town: full.town,
    suppressionBombs: full.suppressionBombs,
    waterTanks: full.waterTanks,
    digSites: full.digSites,
    tempPowerUpItems: full.tempPowerUpItems,
    mysteryItems: full.mysteryItems,
    burningVaults: full.burningVaults,
    dungeonEntrances: full.dungeonEntrances,
    dungeonMidWaveSpawns: full.dungeonMidWaveSpawns,
    vortexes: full.vortexes,
    vortexWave: full.vortexWave,
    fireWave: full.fireWave,
    artifacts: full.artifacts,
    sixagons: full.sixagons,
    hexalonSampleState: full.hexalonSampleState,
    currencyItems: full.currencyItems,
    fireSpawners: full.fireSpawners,
    paths: full.paths,
    rng: full.rng,
    bossPatternClock: null,
    heroAbilityClock: null,
    survivalHero: full.survivalHero,
    wave: {
      rewindToPlacement: true,
      isActive: false,
      isPlacementPhase: true,
      timeRemaining: survivalFinal ? Number.POSITIVE_INFINITY : waveDuration,
      survivalElapsed: 0,
      untimedSurvival: survivalFinal,
      levelAtStart: undefined,
      hexalonSampleCollectedThisWave: false,
      townBonusStart: w.townBonusStart,
      townBonusAward: w.townBonusAward ?? 0,
      townNoSpreadBonusAward: w.townNoSpreadBonusAward ?? 0,
      perfectBonusAward: w.perfectBonusAward ?? 0,
      vortexPersonalBestBonusAward: w.vortexPersonalBestBonusAward ?? 0,
      firesExtinguishedCount: null,
      vortexesExtinguishedCount: null,
    },
  };
}

/**
 * Replace snapshot dungeon rows with current map state (flood progress) before Timepiece restore.
 * @param {object} gameState
 * @param {object} snap
 */
export function mergeLiveDungeonEntrancesIntoRewindSnapshot(gameState, snap) {
  if (!snap || !gameState?.dungeonEntranceSystem?.getAllItems) return;
  const items = gameState.dungeonEntranceSystem.getAllItems();
  snap.dungeonEntrances = items.map((item) => ({
    q: item.q,
    r: item.r,
    level: item.level,
    health: item.health,
    maxHealth: item.maxHealth,
  }));
  const list = gameState.dungeonEntranceSystem.pendingMidWaveSpawns;
  const delayed = Array.isArray(list)
    ? list
        .filter((entry) => entry && Number.isFinite(entry.remainingSec) && entry.remainingSec > 0)
        .map((entry) => ({
          remainingSec: entry.remainingSec,
          count: Math.max(1, Math.floor(Number(entry.count) || 2)),
        }))
    : [];
  const staggered = Array.isArray(gameState.dungeonEntranceSystem.pendingStaggeredSpawns)
    ? gameState.dungeonEntranceSystem.pendingStaggeredSpawns
        .filter((entry) => entry && Number.isFinite(entry.remainingSec))
        .map((entry) => ({ remainingSec: Math.max(0, Number(entry.remainingSec) || 0) }))
    : [];
  snap.dungeonMidWaveSpawns = { delayed, staggered };
}

/**
 * Restore wave-start map environment from a snapshot produced by {@link captureWaveRewindSnapshot}.
 * @param {object} gameState
 * @param {object} snap
 * @param {{ refillGroveHealth?: boolean }} [options]
 */
export function applyWaveRewindMapState(gameState, snap, options = {}) {
  if (!gameState || !snap) return;

  resetMapPresentationUiWaits(gameState);

  gameState.empSystem?.resetPendingExplosions?.();
  gameState.empSystem?.flushRingJobs?.();
  gameState.empSystem?.clearAllEmps?.();
  gameState.hexelixirSystem?.resetPendingActivations?.();
  gameState.hexelixirSystem?.clearAllHexelixirs?.();
  gameState.suppressionBombSystem?.resetPendingExplosions?.();

  if (gameState.towerSystem) {
    gameState.towerSystem.clearAllWaterBombs();
    gameState.towerSystem.getAllTowers?.().forEach((tower) => {
      tower.flashTime = 0;
      tower.pendingPulseBurst = false;
      tower.timeSinceLastAttack = 0;
    });
  }

  if (snap.rng) {
    restoreRngState(gameState, snap.rng);
  }

  if (gameState.sixagonSystem) {
    gameState.sixagonSystem.clearAll();
  }

  gameState.gridSystem?.clearAllFires?.();
  gameState.hexalonSampleSystem?.flushIgnitions?.();

  if (gameState.gridSystem?.getAllHexes) {
    for (const hex of gameState.gridSystem.getAllHexes()) {
      if (hex.isBeingSprayed) hex.isBeingSprayed = false;
    }
  }

  if (Array.isArray(snap.grid)) {
    snap.grid.forEach((hexData) => {
      gameState.fireSystem.igniteHex(
        hexData.q,
        hexData.r,
        hexData.fireType,
        !!hexData.fireIgnitedBySpawn,
        false,
        { skipGroveSeal: true },
      );
      gameState.gridSystem.setHex(hexData.q, hexData.r, {
        burnDuration: hexData.burnDuration,
        extinguishProgress: hexData.extinguishProgress,
        maxExtinguishTime: hexData.maxExtinguishTime,
        fireIgnitedBySpawn: !!hexData.fireIgnitedBySpawn,
      });
      // Restored burns are already in progress — don't replay the entrance fill.
      gameState.renderer?.snapHexFireFill?.(gameState.gridSystem.getHex(hexData.q, hexData.r));
    });
  }

  if (gameState.sixagonSystem && Array.isArray(snap.sixagons)) {
    snap.sixagons.forEach((row) => {
      if (row == null || row.q == null || row.r == null) return;
      gameState.sixagonSystem.restore(row.q, row.r);
    });
  }

  gameState.hexalonSampleSystem?.restoreState?.(snap.hexalonSampleState);

  if (gameState.dungeonEntranceSystem) {
    gameState.dungeonEntranceSystem.clearAllItems();
    if (Array.isArray(snap.dungeonEntrances)) {
      snap.dungeonEntrances.forEach((row) => {
        if (row == null || row.q == null || row.r == null) return;
        const hex = gameState.gridSystem.getHex(row.q, row.r);
        if (hex && !hex.isTown && !hex.hasTower) {
          gameState.gridSystem.setHex(row.q, row.r, {
            hasFireSpawner: false,
            fireSpawnerType: null,
            fireSpawnerColor: null,
            hasDigSite: false,
            digSiteId: null,
            hasWaterTank: false,
            waterTankId: null,
            hasTempPowerUpItem: false,
            tempPowerUpItemId: null,
            hasHexalonSample: false,
            hexalonSampleId: null,
            hasMysteryItem: false,
            mysteryItemId: null,
            hasCurrencyItem: false,
            currencyItemId: null,
            hasBurningVault: false,
            burningVaultId: null,
            hasArtifactItem: false,
            artifactItemId: null,
            isBurning: false,
          });
        }
        const spawnedId = gameState.dungeonEntranceSystem.spawnDungeonEntrance(row.q, row.r, {
          level: row.level,
          health: row.health,
          maxHealth: row.maxHealth,
          skipSpawnBounce: true,
        });
        if (spawnedId && row.health !== undefined) {
          const item = gameState.dungeonEntranceSystem.getItem(spawnedId);
          if (item) {
            item.health = row.health;
            item.maxHealth = row.maxHealth != null ? row.maxHealth : item.maxHealth;
            if (row.level != null) item.level = row.level;
          }
        }
      });
    }
    const restoredSpawns = [];
    const restoredStaggered = [];
    const midWaveRaw = snap.dungeonMidWaveSpawns;
    const delayedList = Array.isArray(midWaveRaw)
      ? midWaveRaw
      : Array.isArray(midWaveRaw?.delayed)
        ? midWaveRaw.delayed
        : [];
    delayedList.forEach((row) => {
      const remaining = Number(row?.remainingSec);
      const count = Math.max(1, Math.floor(Number(row?.count) || 2));
      if (Number.isFinite(remaining) && remaining > 0) {
        restoredSpawns.push({ remainingSec: remaining, count });
      }
    });
    if (!Array.isArray(midWaveRaw) && Array.isArray(midWaveRaw?.staggered)) {
      midWaveRaw.staggered.forEach((row) => {
        const remaining = Number(row?.remainingSec);
        if (Number.isFinite(remaining)) {
          restoredStaggered.push({ remainingSec: Math.max(0, remaining) });
        }
      });
    }
    gameState.dungeonEntranceSystem.pendingMidWaveSpawns = restoredSpawns;
    gameState.dungeonEntranceSystem.pendingStaggeredSpawns = restoredStaggered;
  }

  if (snap.paths && Array.isArray(snap.paths) && snap.paths.length > 0) {
    gameState.pathSystem.currentPaths = snap.paths;
    gameState.gridSystem.setPathHexes(snap.paths);
  }

  if (gameState.fireSpawnerSystem && Array.isArray(snap.fireSpawners)) {
    gameState.fireSpawnerSystem.clearSpawners();
    const restoredSpawners = [];
    snap.fireSpawners.forEach((spawnerData) => {
      const hex = gameState.gridSystem.getHex(spawnerData.q, spawnerData.r);
      if (hex?.hasDungeonEntrance) return;
      gameState.fireSpawnerSystem.placeSpawner(spawnerData.q, spawnerData.r, spawnerData.spawnerType);
      restoredSpawners.push({
        q: spawnerData.q,
        r: spawnerData.r,
        spawnerType: spawnerData.spawnerType,
      });
    });
    gameState.fireSpawnerSystem.currentSpawners = restoredSpawners;
  }

  if (gameState.suppressionBombSystem && Array.isArray(snap.suppressionBombs)) {
    const existingBombs = gameState.suppressionBombSystem.getAllSuppressionBombs();
    existingBombs.forEach((bomb) => {
      gameState.suppressionBombSystem.removeSuppressionBomb(bomb.id);
    });
    snap.suppressionBombs.forEach((bombData) => {
      gameState.suppressionBombSystem.placeSuppressionBomb(bombData.q, bombData.r, bombData.level, {
        totalUses: bombData.totalUses,
        usesRemaining: bombData.usesRemaining,
        skipReflectHint: true,
      });
    });
  }

  if (gameState.waterTankSystem && Array.isArray(snap.waterTanks)) {
    gameState.waterTankSystem.clearAllWaterTanks();
    snap.waterTanks.forEach((tankData) => {
      const tankId = gameState.waterTankSystem.spawnWaterTank(tankData.q, tankData.r, {
        skipSpawnBounce: true,
        typeId: tankData.typeId,
        fromMystery: !!tankData.spawnedFromMystery,
      });
      if (tankId && tankData.health !== undefined) {
        const tank = gameState.waterTankSystem.getWaterTank(tankId);
        if (tank) {
          tank.health = tankData.health;
          tank.maxHealth = tankData.maxHealth || tank.health;
        }
      }
    });
  }

  if (gameState.digSiteSystem && Array.isArray(snap.digSites)) {
    gameState.digSiteSystem.clearAllDigSites();
    snap.digSites.forEach((siteData) => {
      const siteId = gameState.digSiteSystem.spawnDigSite(siteData.q, siteData.r, siteData.type, {
        skipSpawnBounce: true,
      });
      if (siteId && siteData.health !== undefined) {
        const site = gameState.digSiteSystem.getDigSite(siteId);
        if (site) {
          site.health = siteData.health;
          site.maxHealth = siteData.maxHealth || site.health;
        }
      }
    });
  }

  if (gameState.tempPowerUpItemSystem && Array.isArray(snap.tempPowerUpItems)) {
    gameState.tempPowerUpItemSystem.clearAllItems();
    snap.tempPowerUpItems.forEach((itemData) => {
      const itemId = gameState.tempPowerUpItemSystem.spawnTempPowerUpItem(
        itemData.q,
        itemData.r,
        itemData.powerUpId,
        {
          grantPermanent: !!itemData.grantPermanent,
          fromMystery: !!itemData.spawnedFromMystery,
          skipSpawnBounce: true,
        },
      );
      if (itemId && itemData.health !== undefined) {
        const item = gameState.tempPowerUpItemSystem.getItem(itemId);
        if (item) {
          item.health = itemData.health;
          item.maxHealth = itemData.maxHealth || item.health;
        }
      }
    });
  }

  if (gameState.mysteryItemSystem) {
    gameState.mysteryItemSystem.clearAllItems();
    if (Array.isArray(snap.mysteryItems)) {
      snap.mysteryItems.forEach((row) => {
        if (row == null || row.itemId == null || row.q == null || row.r == null) return;
        const spawnedId = gameState.mysteryItemSystem.spawnMysteryItem(row.q, row.r, String(row.itemId), {
          skipSpawnBounce: true,
        });
        if (spawnedId && row.health !== undefined) {
          const item = gameState.mysteryItemSystem.getItem(spawnedId);
          if (item) {
            item.health = row.health;
            item.maxHealth = row.maxHealth != null ? row.maxHealth : item.maxHealth;
          }
        }
      });
    }
  }

  if (gameState.burningVaultSystem) {
    gameState.burningVaultSystem.clearAllItems();
    if (Array.isArray(snap.burningVaults)) {
      snap.burningVaults.forEach((row) => {
        if (row == null || row.q == null || row.r == null) return;
        const spawnedId = gameState.burningVaultSystem.spawnBurningVault(row.q, row.r, {
          skipSpawnBounce: true,
          kind: row.kind === 'crate' || row.kind === 'chest' ? row.kind : 'vault',
        });
        if (spawnedId && row.health !== undefined) {
          const item = gameState.burningVaultSystem.getItem(spawnedId);
          if (item) {
            item.health = row.health;
            item.maxHealth = row.maxHealth != null ? row.maxHealth : item.maxHealth;
          }
        }
      });
    }
  }

  if (gameState.vortexSystem) {
    gameState.vortexSystem.clearAllItems();
    if (Array.isArray(snap.vortexes)) {
      snap.vortexes.forEach((row) => {
        if (row == null || row.q == null || row.r == null) return;
        const spawnedId = gameState.vortexSystem.spawnVortex(row.q, row.r, {
          level: row.level,
          isFast: !!row.isFast,
          inGrove: !!row.inGrove,
          health: row.health,
          maxHealth: row.maxHealth,
          pathIndex: row.pathIndex,
          pathPosition: row.pathPosition,
          moveTimer: row.moveTimer,
          skipSpawnBounce: true,
          notifyAppear: false,
          playSpawnSfx: false,
        });
        if (spawnedId && row.health !== undefined) {
          const item = gameState.vortexSystem.getItem(spawnedId);
          if (item) {
            item.health = row.health;
            item.maxHealth = row.maxHealth != null ? row.maxHealth : item.maxHealth;
            if (row.level != null) item.level = row.level;
            item.isFast = !!row.isFast;
            item.inGrove = !!row.inGrove || !!item.inGrove;
            if (row.moveTimer != null) item.moveTimer = row.moveTimer;
          }
        }
      });
    }
    restoreFireWaveTrackingFromSnap(gameState, snap);
    restoreVortexWaveTrackingFromSnap(gameState, snap);
  }

  if (gameState.artifactSystem) {
    gameState.artifactSystem.clearAllItems();
    if (Array.isArray(snap.artifacts)) {
      snap.artifacts.forEach((row) => {
        if (row == null || row.artifactId == null || row.q == null || row.r == null) return;
        const spawnedId = gameState.artifactSystem.spawnArtifact(row.q, row.r, String(row.artifactId), {
          health: row.health,
          timeLeftSeconds: row.timeLeftSeconds,
          skipSpawnBounce: true,
        });
        if (spawnedId) {
          const item = gameState.artifactSystem.getItem(spawnedId);
          if (item) {
            if (row.health !== undefined) item.health = row.health;
            if (row.maxHealth !== undefined) item.maxHealth = row.maxHealth;
            if (row.timeLeftSeconds !== undefined && Number.isFinite(Number(row.timeLeftSeconds))) {
              item.timeLeftSeconds = Math.max(0, Number(row.timeLeftSeconds));
            }
          }
        }
      });
    }
  }

  if (gameState.currencyItemSystem) {
    gameState.currencyItemSystem.clearAllItems();
    if (Array.isArray(snap.currencyItems)) {
      snap.currencyItems.forEach((row) => {
        if (row == null || row.q == null || row.r == null) return;
        const rawType = row.itemType != null ? String(row.itemType) : 'currency';
        const itemType = rawType === 'money' ? 'currency' : rawType;
        const value =
          itemType === 'currency' || itemType === 'xp'
            ? (row.value != null && Number.isFinite(Number(row.value)) ? Number(row.value) : 1)
            : itemType === 'shield' || itemType === 'suppression_bomb' || itemType === 'supercharger' || itemType === 'upgrade_plans'
              ? (row.value != null && Number.isFinite(Number(row.value)) ? Number(row.value) : 1)
              : 1;
        const spawnOpts = {
          skipSpawnBounce: true,
          fromBurningVault: !!row.spawnedFromBurningVault,
          spawnedFromHero: !!row.spawnedFromHero,
        };
        if (itemType === 'tower') {
          spawnOpts.towerType = row.towerType || 'jet';
          spawnOpts.rangeLevel = row.rangeLevel || 1;
          spawnOpts.powerLevel = row.powerLevel || 1;
          spawnOpts.arrivesBroken = !!row.arrivesBroken;
        }
        const spawnedId = gameState.currencyItemSystem.spawnCurrencyItem(
          row.q,
          row.r,
          itemType,
          value,
          !!row.spawnedFromMystery,
          spawnOpts,
        );
        if (spawnedId && row.health !== undefined) {
          const item = gameState.currencyItemSystem.getItem(spawnedId);
          if (item) {
            item.health = row.health;
            item.maxHealth = row.maxHealth != null ? row.maxHealth : item.maxHealth;
          }
        }
      });
    }
  }

  const wt = snap.wave || {};
  const rewindToPlacement =
    wt.rewindToPlacement === true || (wt.isPlacementPhase && !wt.isActive);
  if (gameState.wave) {
    if (rewindToPlacement) {
      gameState.wave.isActive = false;
      gameState.wave.isPlacementPhase = true;
      gameState.wave.survivalElapsed = 0;
      gameState.wave.levelAtStart = undefined;
      if (wt.untimedSurvival) {
        gameState.wave.untimedSurvival = true;
        gameState.wave.timeRemaining = Number.POSITIVE_INFINITY;
      } else {
        gameState.wave.untimedSurvival = false;
        gameState.wave.timeRemaining =
          typeof wt.timeRemaining === 'number' && Number.isFinite(wt.timeRemaining)
            ? wt.timeRemaining
            : CONFIG.WAVE_DURATION;
      }
    } else if (wt.untimedSurvival) {
      gameState.wave.isActive = true;
      gameState.wave.isPlacementPhase = false;
      gameState.wave.untimedSurvival = true;
      gameState.wave.timeRemaining = Number.POSITIVE_INFINITY;
      gameState.wave.survivalElapsed = Math.max(0, Number(wt.survivalElapsed) || 0);
      if (Number.isFinite(wt.levelAtStart)) {
        gameState.wave.levelAtStart = wt.levelAtStart;
      }
    } else {
      gameState.wave.isActive = true;
      gameState.wave.isPlacementPhase = false;
      gameState.wave.untimedSurvival = false;
      gameState.wave.survivalElapsed = 0;
      gameState.wave.timeRemaining =
        typeof wt.timeRemaining === 'number' && Number.isFinite(wt.timeRemaining)
          ? wt.timeRemaining
          : CONFIG.WAVE_DURATION;
      if (Number.isFinite(wt.levelAtStart)) {
        gameState.wave.levelAtStart = wt.levelAtStart;
      }
    }
    gameState.wave.hexalonSampleCollectedThisWave = rewindToPlacement
      ? false
      : !!wt.hexalonSampleCollectedThisWave;
    gameState.wave.townBonusStart = wt.townBonusStart;
    gameState.wave.townBonusAward = wt.townBonusAward ?? 0;
    gameState.wave.townNoSpreadBonusAward = wt.townNoSpreadBonusAward ?? 0;
    gameState.wave.perfectBonusAward = wt.perfectBonusAward ?? 0;
    gameState.wave.vortexPersonalBestBonusAward = wt.vortexPersonalBestBonusAward ?? 0;
    gameState.wave.firesExtinguishedCount = null;
    gameState.wave.vortexesExtinguishedCount = null;
  }

  if (snap.town && gameState.gridSystem) {
    gameState.gridSystem.townDamageThisWave = snap.town.townDamageThisWave || 0;
    gameState.gridSystem.townSpreadDamageThisWave = snap.town.townSpreadDamageThisWave || 0;
    gameState.gridSystem.townReceivedSpreadFireThisWave = !!snap.town.townReceivedSpreadFireThisWave;
    gameState.gridSystem.groveSealBreakAnnouncedThisWave = !!snap.town.townGroveSealBreakAnnouncedThisWave;
  } else {
    gameState.gridSystem?.resetTownDamageThisWave?.();
  }

  if (options.refillGroveHealth) {
    gameState.gridSystem?.restoreTownHealth?.(gameState.townLevel);
  }

  gameState.runStats?.resetTowerDamageForNewWave?.();
  gameState.runStats?.resetWaveStarTracking?.();

  if (rewindToPlacement) {
    gameState.fireSystem?.resetWaveTracking?.();
    gameState.vortexSystem?.resetWaveTracking?.();
    gameState.bossSystem?.resetBossWaveForLoadOrRetry?.();
    gameState.heroAbilitySystem?.resetForLoadOrRetry?.();
    gameState.survivalHeroSystem?.restoreAfterLoad?.(snap.survivalHero);
  } else {
    const restoredBossClock = gameState.bossSystem?.restorePatternState?.(snap.bossPatternClock) === true;
    if (!restoredBossClock) {
      gameState.bossSystem?.adoptClocksFromWaveElapsed?.();
    }
    gameState.heroAbilitySystem?.restoreState?.(snap.heroAbilityClock ?? null);
    gameState.survivalHeroSystem?.restoreAfterLoad?.(snap.survivalHero);
  }

  gameState.towerSystem?.refreshAllTowerAffectedHexes?.();

  try {
    const effectiveChance = getEffectiveIgnitionChance(gameState);
    gameState.fireSystem?.setDynamicIgnitionChance?.(effectiveChance);
  } catch (e) {
    // ignore
  }

  gameState.waveSystem?.updateClearAllButtonVisibility?.();
}

const FIRE_WAVE_KEYS = ['cinder', 'flame', 'blaze', 'firestorm', 'inferno', 'cataclysm', 'blackfyre'];

function restoreFireWaveTrackingFromSnap(gameState, snap) {
  const fs = gameState?.fireSystem;
  if (!fs) return;
  fs.resetWaveTracking?.();
  const fromBlob = snap?.fireWave && typeof snap.fireWave === 'object' ? snap.fireWave : null;
  if (!fromBlob) return;
  for (const key of FIRE_WAVE_KEYS) {
    if (!fs.firesExtinguishedThisWave) break;
    fs.firesExtinguishedThisWave[key] = Math.max(0, Math.floor(Number(fromBlob[key])) || 0);
  }
}

function restoreVortexWaveTrackingFromSnap(gameState, snap) {
  const vs = gameState?.vortexSystem;
  if (!vs) return;
  const fromBlob = snap?.vortexWave && typeof snap.vortexWave === 'object' ? snap.vortexWave : {};
  vs.vortexesExtinguishedThisWave = Math.max(0, Math.floor(Number(fromBlob.extinguishedThisWave)) || 0);
  vs.waveExtinguishXpTotal = Math.max(0, Math.floor(Number(fromBlob.waveExtinguishXpTotal)) || 0);
}