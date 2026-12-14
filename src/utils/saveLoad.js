// Save/Load System - Serializes game state to localStorage

import { getScenarioByName } from '../scenarios.js';
import { CONFIG, getExpectedTownMaxHealth, getPlayerLevel, normalizeWaveGroupIndex, clampPerimeterRing, clampChargeTargetDistance, normalizeChargeMode, normalizeSentinelMode, isFinalSurvivalBossWaveGroup, normalizeTowerPurchasesByType, normalizeTowerPriceLocks, clampShieldLevel, clampSuppressionBombLevel, normalizePurchasedSuppressionBombs, normalizeSuppressionBombStoredUses, normalizeDungeonEmptyChanceReductionByLevel, applyDungeonEmptyChanceReductionForFlood, getDungeonLevelForWaveGroup } from '../config.js';
import { RunStatsTracker, getTotalRunFiresExtinguished } from '../systems/runStatsSystem.js';
import { mergeMetaProgression, normalizeMetaProgression, snapshotLoadedSaveMetaProgression } from './metaProgression.js';
import { migrateSeenShopItems, syncNewlyUnlockedFromSeen, seedAnnouncedUnlocksFromPlayerLevel } from './shopSeenItems.js';
import {
  normalizeMaxFiresExtinguishedByWave,
  normalizeMaxVortexesExtinguishedByWave,
} from '../systems/waveGroupStatsBuilder.js';
import { setLocalStorageItemWithRetry, MAX_MANUAL_SAVE_SLOTS } from './localStorageQuota.js';
import { artifactTraderWantsAreRevealed } from './artifactTrader.js';
import { ensureSpecialtyMilestoneRewards } from './specialtyRewards.js';
import { forceCloseItemReveal, seedLegacyItemReveals } from './itemReveal.js';
import { getTempPowerUpTimeReference } from './tempPowerUpClock.js';
import { areHexalonSamplesUnlocked } from '../systems/hexalonSampleSystem.js';
import { restoreRngState, initRunRng, serializeRngState, syncChallengeModeClass } from './rng.js';
import { restoreRunMoments, serializeRunMoments } from './runMoments.js';
import { emptyGroupFeatStreakLog, emptyGroupFeatStreaks, migratePendingGroupRewards } from '../systems/groupFeatSystem.js';
import { ensureAccoladeTierRewardsForRun } from './awardRedemption.js';
import { serializeSetAllEnabledByType, restoreSetAllEnabledByType } from './towerSettingsShared.js';
import {
  serializeAutoSuppressionUseAllBombLevels,
  restoreAutoSuppressionUseAllBombLevels,
} from './autoSuppressionUI.js';

const SAVE_KEY_PREFIX = 'hexfire_save_';
const AUTOSAVE_KEY = 'hexfire_autosave';
const SAVE_NAME_KEY_PREFIX = 'hexfire_save_name_';
const SAVE_SUMMARY_KEY_PREFIX = 'hexfire_save_summary_';
const AUTOSAVE_SUMMARY_KEY = 'hexfire_autosave_summary';
const TUTORIAL_STATE_KEY = 'hexfire_tutorial_state';
export { MAX_MANUAL_SAVE_SLOTS };

/** Gzip + base64 wrapper — keeps large mid/late-game saves under localStorage quota. Legacy saves have no prefix. */
const GZIP_SAVE_PREFIX = 'HFz1:';

function supportsSaveGzip() {
  try {
    return (
      typeof CompressionStream !== 'undefined' &&
      typeof DecompressionStream !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof Response !== 'undefined'
    );
  } catch {
    return false;
  }
}

function bytesToBase64(u8) {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < u8.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gzipEncodeJsonString(jsonString) {
  const inputBytes = new TextEncoder().encode(jsonString);
  const stream = new Blob([inputBytes]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  return GZIP_SAVE_PREFIX + bytesToBase64(new Uint8Array(buf));
}

/**
 * @param {string} storageStr
 * @returns {Promise<string>} JSON text (not yet parsed)
 */
async function storageStringToJsonText(storageStr) {
  if (!storageStr.startsWith(GZIP_SAVE_PREFIX)) {
    return storageStr;
  }
  const u8 = base64ToBytes(storageStr.slice(GZIP_SAVE_PREFIX.length));
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

async function parseSaveFromStorageString(storageStr) {
  const jsonText = await storageStringToJsonText(storageStr);
  return JSON.parse(jsonText);
}

/**
 * Format timestamp as readable date string
 * @param {number} timestamp - Unix timestamp
 * @returns {string} Formatted date string
 */
export function formatTimestamp(timestamp) {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${month}/${day}/${year} ${hours}:${minutes}`;
}

/**
 * Legacy power-up ids: spread used `fire_resistance`, DPS used `damage_resistance`.
 * When `damage_resistance` is present we can infer pre-rename save layout.
 */
function migrateLegacyResistancePowerUpIds(powerUps) {
  if (!powerUps || typeof powerUps !== 'object') return;
  if (!Object.prototype.hasOwnProperty.call(powerUps, 'damage_resistance')) return;

  const dmgN = Number(powerUps.damage_resistance) || 0;
  delete powerUps.damage_resistance;
  const hasWaterTanks = Object.prototype.hasOwnProperty.call(powerUps, 'water_tanks')
    || Object.prototype.hasOwnProperty.call(powerUps, 'spread_resistance');
  const oldFire = Number(powerUps.fire_resistance) || 0;

  if (!hasWaterTanks) {
    delete powerUps.fire_resistance;
    powerUps.water_tanks = (Number(powerUps.water_tanks) || 0) + oldFire;
    powerUps.fire_resistance = dmgN;
  } else {
    powerUps.fire_resistance = oldFire + dmgN;
  }
}

/** Spread Resistance permanent/temp power-up → Water Tanks. */
function migrateSpreadResistanceToWaterTanks(powerUps) {
  if (!powerUps || typeof powerUps !== 'object') return;
  if (!Object.prototype.hasOwnProperty.call(powerUps, 'spread_resistance')) return;
  const n = Number(powerUps.spread_resistance) || 0;
  delete powerUps.spread_resistance;
  if (n > 0) {
    powerUps.water_tanks = (Number(powerUps.water_tanks) || 0) + n;
  }
}

function mapLegacyResistanceShopItemId(id) {
  if (id === 'damage_resistance') return 'fire_resistance';
  if (id === 'spread_resistance') return 'water_tanks';
  return id;
}

/**
 * Save the current game state
 * @param {Object} gameState - Current game state
 * @param {number|null} slot - Save slot number (0-9), or null for autosave
 * @param {string|null} customName - Custom name for the save (optional)
 * @returns {Promise<boolean>} True if save succeeded
 */
export async function saveGame(gameState, slot = null, customName = null) {
  const isAutosave = slot === null;
  // Don't overwrite autosave during tutorial - we need it intact for restore on exit
  if (isAutosave && gameState.tutorialMode) {
    return false;
  }
  try {
    const saveData = serializeGameState(gameState);
    const timestamp = Date.now();
    saveData.timestamp = timestamp;

    const jsonPlain = JSON.stringify(saveData);
    let toStore = jsonPlain;
    if (supportsSaveGzip()) {
      try {
        toStore = await gzipEncodeJsonString(jsonPlain);
      } catch (zipErr) {
        console.warn('Save gzip failed; storing uncompressed (may hit quota on large runs)', zipErr);
        toStore = jsonPlain;
      }
    }

    const writeOptions = {
      keepManualSlot: isAutosave ? null : slot,
      protectKeys: isAutosave ? [AUTOSAVE_KEY] : [`${SAVE_KEY_PREFIX}${slot}`],
    };

    if (isAutosave) {
      const result = setLocalStorageItemWithRetry(AUTOSAVE_KEY, toStore, writeOptions);
      if (!result.ok) {
        console.error('Failed to save game (autosave): storage quota exceeded after cleanup', result.actions);
        gameState._lastSaveFailed = { kind: 'autosave', actions: result.actions };
        return false;
      }
      if (result.recovered) {
        gameState._lastSaveRecovered = { kind: 'autosave', actions: result.actions };
      }
      writeSaveListSummary(null, buildSaveListSummary(saveData, null, 'Autosave'));
      return true;
    }

    if (slot < 0 || slot >= MAX_MANUAL_SAVE_SLOTS) {
      console.error('Invalid save slot:', slot);
      return false;
    }

    const saveKey = `${SAVE_KEY_PREFIX}${slot}`;
    const saveResult = setLocalStorageItemWithRetry(saveKey, toStore, writeOptions);
    if (!saveResult.ok) {
      console.error('Failed to save game (manual slot): storage quota exceeded after cleanup', saveResult.actions);
      gameState._lastSaveFailed = { kind: 'manual', slot, actions: saveResult.actions };
      return false;
    }
    if (saveResult.recovered) {
      gameState._lastSaveRecovered = { kind: 'manual', slot, actions: saveResult.actions };
    }

    const saveNameKey = `${SAVE_NAME_KEY_PREFIX}${slot}`;
    const existingName = localStorage.getItem(saveNameKey);
    const saveName = customName || existingName || formatTimestamp(timestamp);
    setLocalStorageItemWithRetry(saveNameKey, saveName, writeOptions);
    writeSaveListSummary(slot, buildSaveListSummary(saveData, slot, saveName));

    return true;
  } catch (error) {
    console.error('Failed to save game:', error);
    return false;
  }
}

/**
 * Load game state from a save slot
 * @param {number|null} slot - Save slot number (0-9), or null for autosave
 * @returns {Promise<Object|null>} Loaded game state or null
 */
export async function loadGame(slot = null) {
  const isAutosave = slot === null;

  try {
    let saveDataStr;
    if (isAutosave) {
      saveDataStr = localStorage.getItem(AUTOSAVE_KEY);
    } else {
      if (slot < 0 || slot >= MAX_MANUAL_SAVE_SLOTS) {
        console.error('Invalid save slot:', slot);
        return null;
      }
      const saveKey = `${SAVE_KEY_PREFIX}${slot}`;
      saveDataStr = localStorage.getItem(saveKey);
    }

    if (!saveDataStr) {
      return null;
    }

    const saveData = await parseSaveFromStorageString(saveDataStr);
    const strippedDungeons = migrateSaveStripDungeonEntrancesOnFinalSurvival(saveData);
    const gameState = deserializeGameState(saveData);
    if (strippedDungeons) {
      gameState._dungeonEntrancesStrippedOnLoad = true;
    }

    return gameState;
  } catch (error) {
    console.error('Failed to load game:', error);
    return null;
  }
}

/**
 * Check if a save slot has data
 * @param {number|null} slot - Save slot number (0-9), or null for autosave
 * @returns {boolean} True if slot has save data
 */
export function hasSaveData(slot = 0) {
  if (slot === null) {
    return localStorage.getItem(AUTOSAVE_KEY) !== null;
  }
  const saveKey = `${SAVE_KEY_PREFIX}${slot}`;
  return localStorage.getItem(saveKey) !== null;
}

function saveSummaryKey(slot) {
  return slot === null ? AUTOSAVE_SUMMARY_KEY : `${SAVE_SUMMARY_KEY_PREFIX}${slot}`;
}

function slotInfoKey(slot) {
  return slot === null ? 'autosave' : String(slot);
}

/**
 * Compact slot-list fields. Avoids gzip-decoding the full save just to draw a row.
 * @param {object} saveData
 * @param {number|null} slot
 * @param {string} saveName
 */
function buildSaveListSummary(saveData, slot, saveName) {
  const wavesPerGroup = 5; // CONFIG.WAVES_PER_GROUP
  const overallWave = saveData.wave?.number || 1;
  const waveGroup = saveData.wave?.currentGroup || 1;
  const waveInGroup = saveData.wave?.waveInGroup || (((overallWave - 1) % wavesPerGroup) + 1);
  return {
    slot,
    name: saveName || formatTimestamp(saveData.timestamp || Date.now()),
    wave: overallWave,
    waveGroup,
    waveInGroup,
    level: saveData.player?.level || 1,
    xp: saveData.player?.xp || 0,
    currency: saveData.player?.currency || 0,
    timestamp: saveData.timestamp || Date.now(),
    isAutosave: slot === null,
  };
}

function writeSaveListSummary(slot, summary) {
  try {
    localStorage.setItem(saveSummaryKey(slot), JSON.stringify(summary));
  } catch {
    // The list can still be built by decoding the full save.
  }
}

function clearSaveListSummary(slot) {
  try {
    localStorage.removeItem(saveSummaryKey(slot));
  } catch {
    /* ignore */
  }
}

function applyLiveSaveName(slot, summary) {
  if (!summary) return summary;
  if (slot === null) {
    summary.name = 'Autosave';
    return summary;
  }
  const liveName = localStorage.getItem(`${SAVE_NAME_KEY_PREFIX}${slot}`);
  if (liveName) summary.name = liveName;
  return summary;
}

function readSaveListSummary(slot) {
  try {
    const raw = localStorage.getItem(saveSummaryKey(slot));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.name !== 'string') return null;
    if (!Number.isFinite(Number(parsed.waveGroup))) return null;
    return applyLiveSaveName(slot, {
      slot,
      name: parsed.name,
      wave: Number(parsed.wave) || 1,
      waveGroup: Number(parsed.waveGroup) || 1,
      waveInGroup: Number(parsed.waveInGroup) || 1,
      level: Number(parsed.level) || 1,
      xp: Number(parsed.xp) || 0,
      currency: Number(parsed.currency) || 0,
      timestamp: Number(parsed.timestamp) || Date.now(),
      isAutosave: slot === null,
    });
  } catch {
    return null;
  }
}

/**
 * Synchronous slot-list lookup.
 * `null` = empty slot. `undefined` = a save exists but its summary is not cached yet.
 * @param {number|null} slot
 * @returns {object|null|undefined}
 */
function peekSaveListInfo(slot) {
  if (!hasSaveData(slot)) {
    clearSaveListSummary(slot);
    return null;
  }
  return readSaveListSummary(slot) ?? undefined;
}

/** @type {Map<string, Promise<object|null>>} */
const saveInfoInflight = new Map();

async function readSaveInfoFromBlob(slot) {
  try {
    let saveDataStr;
    let saveName = null;

    if (slot === null) {
      saveDataStr = localStorage.getItem(AUTOSAVE_KEY);
      saveName = 'Autosave';
    } else {
      saveDataStr = localStorage.getItem(`${SAVE_KEY_PREFIX}${slot}`);
      saveName = localStorage.getItem(`${SAVE_NAME_KEY_PREFIX}${slot}`);
    }

    if (!saveDataStr) {
      clearSaveListSummary(slot);
      return null;
    }

    const saveData = await parseSaveFromStorageString(saveDataStr);
    const summary = buildSaveListSummary(
      saveData,
      slot,
      saveName || formatTimestamp(saveData.timestamp || Date.now())
    );
    writeSaveListSummary(slot, summary);
    return summary;
  } catch {
    return null;
  }
}

/**
 * Get save data info for a slot
 * @param {number|null} slot - Save slot number (0-9), or null for autosave
 * @returns {Promise<Object|null>} Save info or null
 */
export async function getSaveInfo(slot = 0) {
  const peeked = peekSaveListInfo(slot);
  if (peeked !== undefined) return peeked;

  const key = slotInfoKey(slot);
  const pending = saveInfoInflight.get(key);
  if (pending) return pending;

  const promise = readSaveInfoFromBlob(slot).finally(() => {
    if (saveInfoInflight.get(key) === promise) saveInfoInflight.delete(key);
  });
  saveInfoInflight.set(key, promise);
  return promise;
}

/**
 * Decode any uncached saves in the background so the save/load list can paint at once.
 */
let saveListSummaryWarmStarted = false;
export function warmSaveListSummaries() {
  if (saveListSummaryWarmStarted) return;
  saveListSummaryWarmStarted = true;
  const slots = [null, ...Array.from({ length: MAX_MANUAL_SAVE_SLOTS }, (_, i) => i)];
  void Promise.all(slots.map((slot) => getSaveInfo(slot)));
}

/**
 * Get all save slot infos
 * @returns {Promise<Array>} Array of save info objects
 */
export async function getAllSaveInfos() {
  const slots = [null, ...Array.from({ length: MAX_MANUAL_SAVE_SLOTS }, (_, i) => i)];
  const infos = await Promise.all(slots.map((slot) => getSaveInfo(slot)));
  return infos.filter(Boolean);
}

/**
 * Newest save by timestamp. `null` is the autosave. `undefined` when nothing is saved.
 * @returns {Promise<number|null|undefined>}
 */
export async function getMostRecentSaveSlot() {
  const infos = await getAllSaveInfos();
  let best = null;
  for (const info of infos) {
    if (!best || (info.timestamp || 0) > (best.timestamp || 0)) best = info;
  }
  return best ? best.slot : undefined;
}

/**
 * Rename a save slot
 * @param {number} slot - Save slot number (0-9)
 * @param {string} newName - New name for the save
 * @returns {boolean} True if renamed successfully
 */
export function renameSave(slot, newName) {
  if (slot < 0 || slot >= MAX_MANUAL_SAVE_SLOTS) {
    console.error('Invalid save slot:', slot);
    return false;
  }
  
  if (!hasSaveData(slot)) {
    return false;
  }
  
  const saveNameKey = `${SAVE_NAME_KEY_PREFIX}${slot}`;
  localStorage.setItem(saveNameKey, newName);
  const cached = readSaveListSummary(slot);
  if (cached) {
    cached.name = newName;
    writeSaveListSummary(slot, cached);
  }
  return true;
}

/**
 * Delete save data from a slot
 * @param {number|null} slot - Save slot number (0-9), or null for autosave
 * @returns {boolean} True if deleted
 */
export function deleteSave(slot = 0) {
  if (slot === null) {
    localStorage.removeItem(AUTOSAVE_KEY);
    clearSaveListSummary(null);
    return true;
  }
  const saveKey = `${SAVE_KEY_PREFIX}${slot}`;
  const saveNameKey = `${SAVE_NAME_KEY_PREFIX}${slot}`;
  localStorage.removeItem(saveKey);
  localStorage.removeItem(saveNameKey);
  clearSaveListSummary(slot);
  return true;
}

/**
 * Save tutorial state (for resuming tutorial later)
 * @param {Object} gameState - Current game state (in tutorial mode)
 * @returns {boolean} True if save succeeded
 */
export function saveTutorialState(gameState) {
  try {
    const saveData = serializeGameState(gameState);
    saveData.timestamp = Date.now();
    saveData.isTutorial = true;
    const sidePanel = typeof document !== 'undefined' ? document.getElementById('sidePanel') : null;
    saveData.sidebarExpanded = sidePanel ? !sidePanel.classList.contains('collapsed') : false;
    sessionStorage.setItem(TUTORIAL_STATE_KEY, JSON.stringify(saveData));
    return true;
  } catch (error) {
    console.error('Failed to save tutorial state:', error);
    return false;
  }
}

/**
 * Load tutorial state
 * @returns {Object|null} Loaded tutorial state or null
 */
export function loadTutorialState() {
  try {
    const str = sessionStorage.getItem(TUTORIAL_STATE_KEY);
    if (!str) return null;
    return JSON.parse(str);
  } catch (error) {
    console.error('Failed to load tutorial state:', error);
    return null;
  }
}

/**
 * Clear saved tutorial state
 */
export function clearTutorialState() {
  sessionStorage.removeItem(TUTORIAL_STATE_KEY);
}

/**
 * Same payload as a save file — for feedback / bug reports (exported for diagnostics).
 * @param {Object} gameState
 * @returns {Object}
 */
export function getSerializedGameStateSnapshot(gameState) {
  return serializeGameState(gameState);
}

/** Serialize game state to a saveable format (internal). */
function serializeGameState(gameState) {
  const tempPowerUpClockMs = getTempPowerUpTimeReference(
    gameState,
    typeof window !== 'undefined' ? window.gameLoop : null
  );
  const playerTempPowerUps = (gameState.player?.tempPowerUps || [])
    .map((temp) => {
      const rawExp = temp?.expiresAt;
      const expiresAt =
        typeof rawExp === 'number' && Number.isFinite(rawExp) ? rawExp : Number(rawExp);
      if (!temp?.powerUpId || !Number.isFinite(expiresAt)) return null;
      const remainingMs = Math.max(0, expiresAt - tempPowerUpClockMs);
      if (remainingMs <= 0) return null;
      return {
        powerUpId: temp.powerUpId,
        remainingMs,
      };
    })
    .filter(Boolean);
  return {
    version: '2.0',
    timestamp: Date.now(),
    tempPowerUpClockMs,
    
    // Grid state (fires)
    grid: serializeGrid(gameState.gridSystem),
    
    // Town state
    town: serializeTown(gameState.gridSystem),
    
    // Towers
    towers: serializeTowers(gameState.towerSystem),
    
    // Suppression bombs
    suppressionBombs: serializeSuppressionBombs(gameState.suppressionBombSystem),
    
    // Water tanks
    waterTanks: serializeWaterTanks(gameState.waterTankSystem),
    
    // Dig sites
    digSites: serializeDigSites(gameState.digSiteSystem),
    
    // Temp power-up items
    tempPowerUpItems: serializeTempPowerUpItems(gameState.tempPowerUpItemSystem),
    
    // Mystery boxes on the map (drops from boxes are water tanks / temp pickups / currency items — those are saved separately)
    mysteryItems: serializeMysteryItems(gameState.mysteryItemSystem),

    burningVaults: serializeBurningVaults(gameState.burningVaultSystem),

    dungeonEntrances: serializeDungeonEntrances(gameState.dungeonEntranceSystem),
    dungeonMidWaveSpawns: serializeDungeonMidWaveSpawns(gameState.dungeonEntranceSystem),

    vortexes: serializeVortexes(gameState.vortexSystem),
    vortexWave: serializeVortexWaveTracking(gameState.vortexSystem),
    fireWave: serializeFireWaveTracking(gameState.fireSystem),

    artifacts: serializeArtifacts(gameState.artifactSystem),

    sixagons: gameState.sixagonSystem
      ? gameState.sixagonSystem.getAll().map((item) => ({ q: item.q, r: item.r }))
      : [],

    hexalonSampleState: gameState.hexalonSampleSystem?.serializeState?.() || null,
    
    // Bonus pickups on the map (money, XP orbs, tokens, shields, upgrade plans from mystery clusters, etc.)
    currencyItems: serializeCurrencyItems(gameState.currencyItemSystem),
    
    // Fire spawners
    fireSpawners: serializeFireSpawners(gameState.fireSpawnerSystem),
    
    // Paths
    paths: serializePaths(gameState.pathSystem),
    
    // Player progression
    player: {
      level: gameState.player.level,
      xp: gameState.player.xp,
      score: gameState.player.score ?? 0,
      currency: gameState.player.currency || 0,
      upgradePlans: gameState.player.upgradePlans || 0,
      specialtyPlans: gameState.player.specialtyPlans || 0,
      superchargers: gameState.player.superchargers || 0,
      towerSupercharges: cloneTowerSupercharges(gameState.player.towerSupercharges),
      specialties: { ...(gameState.player.specialties || { time: 0, power: 0, money: 0, health: 0 }) },
      accoladeTierRewards: gameState.player.accoladeTierRewards
        ? JSON.parse(JSON.stringify(gameState.player.accoladeTierRewards))
        : null,
      specialtyTimeMilestonePowerUps: null,
      specialtyPowerMilestonePowerUps:
        gameState.player.specialtyPowerMilestonePowerUps
        && typeof gameState.player.specialtyPowerMilestonePowerUps === 'object'
          ? { ...gameState.player.specialtyPowerMilestonePowerUps }
          : null,
      movementTokens: gameState.player.movementTokens || 0,
      movementTokensPurchased: gameState.player.movementTokensPurchased || 0,
      partsVouchersPurchased: gameState.player.partsVouchersPurchased || 0,
      upgradePlansPurchased: gameState.player.upgradePlansPurchased || 0,
      townHealthUpgradesPurchased: gameState.player.townHealthUpgradesPurchased || 0,
      treeJuice: gameState.player.treeJuice || 0,
      timepiece: gameState.player.timepiece || 0,
      timepiecePurchases: Math.max(0, Math.floor(Number(gameState.player.timepiecePurchases) || 0)),
      empPurchases: Math.max(0, Math.floor(Number(gameState.player.empPurchases) || 0)),
      hexelixirPurchases: Math.max(0, Math.floor(Number(gameState.player.hexelixirPurchases) || 0)),
      towerRepairsPurchased: gameState.player.towerRepairsPurchased || 0,
      towerSellbacksPurchased: gameState.player.towerSellbacksPurchased || 0,
      shieldPurchasesByLevel: {
        1: Math.max(0, Math.floor(Number(gameState.player.shieldPurchasesByLevel?.[1]) || 0)),
        2: Math.max(0, Math.floor(Number(gameState.player.shieldPurchasesByLevel?.[2]) || 0)),
        3: Math.max(0, Math.floor(Number(gameState.player.shieldPurchasesByLevel?.[3]) || 0)),
        4: Math.max(0, Math.floor(Number(gameState.player.shieldPurchasesByLevel?.[4]) || 0)),
      },
      suppressionBombPurchasesByLevel: {
        1: Math.max(0, Math.floor(Number(gameState.player.suppressionBombPurchasesByLevel?.[1]) || 0)),
        2: Math.max(0, Math.floor(Number(gameState.player.suppressionBombPurchasesByLevel?.[2]) || 0)),
        3: Math.max(0, Math.floor(Number(gameState.player.suppressionBombPurchasesByLevel?.[3]) || 0)),
        4: Math.max(
          0,
          Math.floor(Number(gameState.player.suppressionBombPurchasesByLevel?.[4]) || 0)
            + Math.floor(Number(gameState.player.suppressionBombPurchasesByLevel?.[5]) || 0)
        ),
      },
      runShopPricePasses: Array.isArray(gameState.player.runShopPricePasses)
        ? [...gameState.player.runShopPricePasses]
        : [],
      upgradePlanPriceLocked: gameState.player.upgradePlanPriceLocked ?? null,
      townUpgradePriceLocked: gameState.player.townUpgradePriceLocked ?? null,
      towerRepairPriceLocked: gameState.player.towerRepairPriceLocked ?? null,
      shieldPriceLockedByLevel: gameState.player.shieldPriceLockedByLevel
        ? { ...gameState.player.shieldPriceLockedByLevel }
        : null,
      suppressionBombPriceLockedByLevel: gameState.player.suppressionBombPriceLockedByLevel
        ? { ...gameState.player.suppressionBombPriceLockedByLevel }
        : null,
      shieldBundlePriceLocked: gameState.player.shieldBundlePriceLocked ?? null,
      suppressionBundlePriceLocked: gameState.player.suppressionBundlePriceLocked ?? null,
      powerUpPriceLockedById: gameState.player.powerUpPriceLockedById
        ? { ...gameState.player.powerUpPriceLockedById }
        : null,
      powerUpPriceLockCountById: gameState.player.powerUpPriceLockCountById
        ? { ...gameState.player.powerUpPriceLockCountById }
        : null,
      towerPurchasesByType: normalizeTowerPurchasesByType(gameState.player.towerPurchasesByType),
      towerPriceLockedByType: normalizeTowerPriceLocks(gameState.player.towerPriceLockedByType),
      towerSellbacks: gameState.player.towerSellbacks || 0,
      towerRepairs: gameState.player.towerRepairs || 0,
      partsVouchers: gameState.player.partsVouchers || 0,
      tokenVouchers: gameState.player.tokenVouchers || 0,
      inventory: serializeInventory(gameState.player.inventory),
      powerUps: { ...(gameState.player.powerUps || {}) },
      powerUpsPurchased: { ...(gameState.player.powerUpsPurchased || {}) },
      tempPowerUps: playerTempPowerUps,
      seenShopItems: Array.from(gameState.player.seenShopItems || []),
      announcedUnlocks: Array.from(gameState.player.announcedUnlocks || []),
      itemRevealsSeen: Array.from(gameState.player.itemRevealsSeen || []),
    },
    // Redundant copy for older readers / migration; always mirrors player.tempPowerUps
    tempPowerUps: playerTempPowerUps,
    
    // Wave state
    wave: {
      number: gameState.wave.number,
      currentGroup: gameState.wave.currentGroup || (gameState.waveSystem?.currentWaveGroup || 1),
      waveInGroup: gameState.wave.waveInGroup || (gameState.waveSystem?.waveInGroup || 1),
      timeRemaining: Number.isFinite(gameState.wave.timeRemaining)
        ? gameState.wave.timeRemaining
        : null,
      untimedSurvival: !!gameState.wave.untimedSurvival,
      survivalElapsed: Math.max(0, Number(gameState.wave.survivalElapsed) || 0),
      isActive: gameState.wave.isActive,
      isPlacementPhase: gameState.wave.isPlacementPhase || false,
      // Player level when the active wave started (unlock fallback at wave end).
      levelAtStart: Number.isFinite(gameState.wave.levelAtStart)
        ? gameState.wave.levelAtStart
        : null,
      isScenario: gameState.wave.isScenario || false,
      scenarioNumber: gameState.wave.scenarioNumber || null,
      scenarioName: gameState.wave.scenarioName || null,
      forceDungeonEmpty: !!gameState.wave.forceDungeonEmpty,
      scenarioWaveDuration: gameState.wave.scenarioWaveDuration || null,
      tempPowerUpMessageShown: gameState.waveSystem?.tempPowerUpMessageShown || false,
      townBonusAward: gameState.wave.townBonusAward ?? 0,
      hexalonSamplesThisGroup: Math.max(0, Math.floor(Number(gameState.wave.hexalonSamplesThisGroup) || 0)),
      hexalonSampleCollectedThisWave: !!gameState.wave.hexalonSampleCollectedThisWave,
      dungeonsFloodedThisGroup: Math.max(0, Math.floor(Number(gameState.wave.dungeonsFloodedThisGroup) || 0)),
      townNoSpreadBonusAward: gameState.wave.townNoSpreadBonusAward ?? 0,
      perfectBonusAward: gameState.wave.perfectBonusAward ?? 0,
      vortexPersonalBestBonusAward: gameState.wave.vortexPersonalBestBonusAward ?? 0,
      statsCompletedWave: Math.max(0, Math.floor(Number(gameState.wave.statsCompletedWave)) || 0) || null,
      statsWaveGroup: Math.max(0, Math.floor(Number(gameState.wave.statsWaveGroup)) || 0) || null,
      vortexesExtinguishedCount: Number.isFinite(Number(gameState.wave.vortexesExtinguishedCount))
        ? Math.max(0, Math.floor(Number(gameState.wave.vortexesExtinguishedCount)))
        : null,
      firesExtinguishedCount: Number.isFinite(Number(gameState.wave.firesExtinguishedCount))
        ? Math.max(0, Math.floor(Number(gameState.wave.firesExtinguishedCount)))
        : null,
      firesExtinguishedHighScoreBanner: !!gameState.wave.firesExtinguishedHighScoreBanner,
      firesExtinguishedSubtext: serializeExtinguishPersonalBest(gameState.wave.firesExtinguishedSubtext),
      vortexesExtinguishedHighScoreBanner: !!gameState.wave.vortexesExtinguishedHighScoreBanner,
      vortexesExtinguishedSubtext: serializeExtinguishPersonalBest(gameState.wave.vortexesExtinguishedSubtext),
      lastStarResult: gameState.wave.lastStarResult
        ? {
            wave: gameState.wave.lastStarResult.wave,
            waveGroup: gameState.wave.lastStarResult.waveGroup,
            waveInGroup: gameState.wave.lastStarResult.waveInGroup,
            stars: gameState.wave.lastStarResult.stars,
            perfect: !!gameState.wave.lastStarResult.perfect,
            criteria: gameState.wave.lastStarResult.criteria || undefined,
          }
        : null,
      pendingGroupRewards: gameState.wave.pendingGroupRewards || null,
      pendingAwardRedemptionIntro: gameState.wave.pendingAwardRedemptionIntro || null,
      // Must persist with logical currentGroup so load restores "waiting for Collect" (paths/spawners still previous group).
      pendingGroupTransition:
        gameState.waveSystem?.pendingGroupTransition != null
          ? {
              waveGroup: Math.max(1, Math.floor(Number(gameState.waveSystem.pendingGroupTransition.waveGroup)) || 1),
              waveNumber: Math.max(1, Math.floor(Number(gameState.waveSystem.pendingGroupTransition.waveNumber)) || 1),
            }
          : null,
    },

    // Wave group 30: rotating hero allies (portrait + active power slot)
    survivalHero: isFinalSurvivalBossWaveGroup(gameState)
      ? (gameState.survivalHeroSystem?.serializeState?.() ?? null)
      : null,

    // Mid-wave boss and hero pattern clocks (null between waves).
    bossPatternClock: gameState.wave?.isActive
      ? (gameState.bossSystem?.serializePatternState?.() ?? null)
      : null,
    heroAbilityClock: gameState.wave?.isActive
      ? (gameState.heroAbilitySystem?.serializeState?.() ?? null)
      : null,
    
    // Town level
    townLevel: gameState.townLevel || 1,
    
    // Scenario unlocks
    scenarioUnlockedItems: gameState.scenarioUnlockedItems || null,

    // Campaign / endless (mirrors settings; included in saves)
    meta: {
      endlessMode: gameState.meta?.endlessMode ?? false,
      endlessUnlocked: gameState.meta?.endlessUnlocked ?? false,
      progression: normalizeMetaProgression(gameState.meta?.progression),
      // Frozen at run start. Never fall back to account progression here — that list
      // can include unlocks granted when this run ended.
      activeRunProgression: gameState.meta?.activeRunProgression
        ? normalizeMetaProgression(gameState.meta.activeRunProgression)
        : null,
      useRunStartMetaProgression: gameState.meta?.useRunStartMetaProgression === true
        || gameState.meta?.activeRunProgression != null,
      showFpsCounter: CONFIG.SHOW_FPS_COUNTER === true,
      mapZoom: (() => {
        const levels = CONFIG.MAP_ZOOM_LEVELS || [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
        const z = CONFIG.MAP_ZOOM;
        if (typeof z === 'number' && levels.includes(z)) return z;
        return CONFIG.MAP_ZOOM_DEFAULT ?? 1;
      })(),
      maxFiresExtinguishedByWave: normalizeMaxFiresExtinguishedByWave(
        gameState.meta?.maxFiresExtinguishedByWave
      ),
      maxVortexesExtinguishedByWave: normalizeMaxVortexesExtinguishedByWave(
        gameState.meta?.maxVortexesExtinguishedByWave
      ),
    },

    runStats: gameState.runStats?.toJSON?.() ?? null,
    runMoments: serializeRunMoments(gameState),
    rng: serializeRngState(gameState),
    totalFiresExtinguished: getTotalRunFiresExtinguished(gameState),
    groupFeatStreaks: emptyGroupFeatStreaks(gameState.groupFeatStreaks),
    groupFeatAwardCounts: emptyGroupFeatStreaks(gameState.groupFeatAwardCounts),
    groupFeatAwardEarnedTotal: emptyGroupFeatStreaks(gameState.groupFeatAwardEarnedTotal),
    groupFeatStreakPeaks: emptyGroupFeatStreaks(gameState.groupFeatStreakPeaks),
    groupFeatStreakLog: emptyGroupFeatStreakLog(gameState.groupFeatStreakLog),
    dungeonEmptyChanceReductionByLevel: normalizeDungeonEmptyChanceReductionByLevel(
      gameState.dungeonEmptyChanceReductionByLevel,
    ),

    towerSettingsSetAll: serializeSetAllEnabledByType(),
    autoSuppressionUseAllBombLevels: serializeAutoSuppressionUseAllBombLevels(),

    waveRewindSnapshot: gameState.waveRewindSnapshot ?? null,
  };
}

/**
 * Deserialize save data into game state
 * @param {Object} saveData - Saved data
 * @returns {Object} Full save data (applyLoadedState handles the actual restoration)
 */
function deserializeGameState(saveData) {
  // Return the full save data - applyLoadedState will handle restoration
  // This allows us to access all saved fields (town, suppressionBombs, waterTanks, etc.)
  return saveData;
}

/**
 * Serialize grid state
 * @param {GridSystem} gridSystem - Grid system
 * @returns {Array} Serialized grid data
 */
function serializeGrid(gridSystem) {
  if (!gridSystem) return [];
  
  const burningHexes = gridSystem.getBurningHexes();
  return burningHexes.map(hex => ({
    q: hex.q,
    r: hex.r,
    fireType: hex.fireType,
    burnDuration: hex.burnDuration,
    extinguishProgress: hex.extinguishProgress,
    maxExtinguishTime: hex.maxExtinguishTime,
    fireIgnitedBySpawn: !!hex.fireIgnitedBySpawn,
  }));
}

/**
 * Serialize town state
 * @param {GridSystem} gridSystem - Grid system
 * @returns {Object|null} Serialized town data
 */
function serializeTown(gridSystem) {
  if (!gridSystem || !gridSystem.getTownCenter) return null;
  
  const townCenter = gridSystem.getTownCenter();
  if (!townCenter) return null;
  
  return {
    q: townCenter.q,
    r: townCenter.r,
    townHealth: townCenter.townHealth ?? 0,
    maxTownHealth: townCenter.maxTownHealth ?? 0,
    townDamageThisWave: gridSystem.townDamageThisWave || 0,
    townSpreadDamageThisWave: gridSystem.townSpreadDamageThisWave || 0,
    townReceivedSpreadFireThisWave: !!gridSystem.townReceivedSpreadFireThisWave,
    townGroveSealBreakAnnouncedThisWave: !!gridSystem.groveSealBreakAnnouncedThisWave,
  };
}

/**
 * Fix corrupt grove HP in serialized save data (0 current/max from the old bug).
 * @param {Object} saveData
 * @returns {{ saveData: Object, repaired: boolean }}
 */
export function repairSaveDataTownHealth(saveData) {
  if (!saveData) return { saveData, repaired: false };

  const townLevel = Math.max(1, Math.floor(Number(saveData.townLevel) || 1));
  saveData.townLevel = townLevel;

  const savedMax = saveData.town?.maxTownHealth;
  const savedCurrent = saveData.town?.townHealth;
  let maxHealth =
    typeof savedMax === 'number' && savedMax > 0
      ? savedMax
      : getExpectedTownMaxHealth(townLevel);

  let currentHealth = typeof savedCurrent === 'number' ? savedCurrent : maxHealth;
  const betweenWaves = !saveData.wave?.isActive;
  const wasCorrupt = (savedCurrent ?? 0) <= 0 || (savedMax ?? 0) <= 0;

  if (betweenWaves && currentHealth <= 0) {
    currentHealth = maxHealth;
  } else {
    currentHealth = Math.min(maxHealth, Math.max(0, currentHealth));
  }

  const repaired =
    wasCorrupt &&
    betweenWaves &&
    ((savedCurrent ?? 0) !== currentHealth || (savedMax ?? 0) !== maxHealth);

  saveData.town = {
    ...(saveData.town || {}),
    townHealth: currentHealth,
    maxTownHealth: maxHealth,
  };

  return { saveData, repaired };
}

/**
 * Final survival (wave group 30+): dungeons do not spawn — drop any stale serialized entrances.
 * @param {Object} saveData
 * @returns {boolean} Whether save data was modified
 */
function migrateSaveStripDungeonEntrancesOnFinalSurvival(saveData) {
  if (!saveData) return false;

  const survivalGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP) || 30));
  const wg = Math.max(
    1,
    Math.floor(Number(saveData.wave?.currentGroup ?? saveData.waveSystem?.currentWaveGroup) || 0)
  );
  if (wg < survivalGroup) return false;

  let changed = false;

  if (Array.isArray(saveData.dungeonEntrances) && saveData.dungeonEntrances.length > 0) {
    saveData.dungeonEntrances = [];
    changed = true;
  }

  const midRaw = saveData.dungeonMidWaveSpawns;
  const hadMidWave =
    (Array.isArray(midRaw) && midRaw.length > 0) ||
    (midRaw && typeof midRaw === 'object' && !Array.isArray(midRaw) &&
      ((Array.isArray(midRaw.delayed) && midRaw.delayed.length > 0) ||
        (Array.isArray(midRaw.staggered) && midRaw.staggered.length > 0))) ||
    (Number.isFinite(Number(saveData.dungeonMidWaveSpawnRemainingSec)) &&
      Number(saveData.dungeonMidWaveSpawnRemainingSec) > 0);

  if (hadMidWave) {
    saveData.dungeonMidWaveSpawns = { delayed: [], staggered: [] };
    if (Object.prototype.hasOwnProperty.call(saveData, 'dungeonMidWaveSpawnRemainingSec')) {
      delete saveData.dungeonMidWaveSpawnRemainingSec;
    }
    changed = true;
  }

  const snap = saveData.waveRewindSnapshot;
  if (snap && typeof snap === 'object') {
    if (Array.isArray(snap.dungeonEntrances) && snap.dungeonEntrances.length > 0) {
      snap.dungeonEntrances = [];
      changed = true;
    }
    const snapMid = snap.dungeonMidWaveSpawns;
    const hadSnapMid =
      (Array.isArray(snapMid) && snapMid.length > 0) ||
      (snapMid && typeof snapMid === 'object' && !Array.isArray(snapMid) &&
        ((Array.isArray(snapMid.delayed) && snapMid.delayed.length > 0) ||
          (Array.isArray(snapMid.staggered) && snapMid.staggered.length > 0)));
    if (hadSnapMid) {
      snap.dungeonMidWaveSpawns = { delayed: [], staggered: [] };
      changed = true;
    }
  }

  return changed;
}

/**
 * Patch grove HP in a localStorage save (autosave or manual slot) and write it back.
 * @param {number|null} slot - null = autosave, 0-9 = manual slot
 * @returns {Promise<{ ok: boolean, repaired: boolean, message: string }>}
 */
export async function repairStoredSave(slot = null) {
  const isAutosave = slot === null;
  const storageKey = isAutosave ? AUTOSAVE_KEY : `${SAVE_KEY_PREFIX}${slot}`;

  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return { ok: false, repaired: false, message: 'No save data found for that slot.' };
    }

    const saveData = await parseSaveFromStorageString(raw);
    const { saveData: repairedData, repaired } = repairSaveDataTownHealth(saveData);

    if (!repaired) {
      return {
        ok: true,
        repaired: false,
        message: 'Save grove HP looks OK; no changes written.',
      };
    }

    const jsonPlain = JSON.stringify(repairedData);
    let toStore = jsonPlain;
    if (supportsSaveGzip()) {
      try {
        toStore = await gzipEncodeJsonString(jsonPlain);
      } catch {
        toStore = jsonPlain;
      }
    }
    const writeResult = setLocalStorageItemWithRetry(storageKey, toStore, {
      keepManualSlot: isAutosave ? null : slot,
    });
    if (!writeResult.ok) {
      return { ok: false, repaired: false, message: 'Storage quota exceeded; could not write repaired save.' };
    }

    return {
      ok: true,
      repaired: true,
      message: `Repaired grove HP (${repairedData.town.townHealth} / ${repairedData.town.maxTownHealth}). Reload or load the save.`,
    };
  } catch (e) {
    console.error('repairStoredSave failed:', e);
    return { ok: false, repaired: false, message: String(e?.message || e) };
  }
}

/**
 * Remove dungeon entrance data from a stored save on wave group 30+ (autosave or manual slot).
 * @param {number|null} slot
 * @returns {Promise<{ ok: boolean, stripped: boolean, message: string }>}
 */
export async function stripDungeonEntrancesFromStoredSave(slot = null) {
  const isAutosave = slot === null;
  const storageKey = isAutosave ? AUTOSAVE_KEY : `${SAVE_KEY_PREFIX}${slot}`;

  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return { ok: false, stripped: false, message: 'No save data found for that slot.' };
    }

    const saveData = await parseSaveFromStorageString(raw);
    const stripped = migrateSaveStripDungeonEntrancesOnFinalSurvival(saveData);

    if (!stripped) {
      return {
        ok: true,
        stripped: false,
        message: 'No dungeon entrances in this save (or not on wave group 30).',
      };
    }

    const jsonPlain = JSON.stringify(saveData);
    let toStore = jsonPlain;
    if (supportsSaveGzip()) {
      try {
        toStore = await gzipEncodeJsonString(jsonPlain);
      } catch {
        toStore = jsonPlain;
      }
    }
    const writeResult = setLocalStorageItemWithRetry(storageKey, toStore, {
      keepManualSlot: isAutosave ? null : slot,
    });
    if (!writeResult.ok) {
      return { ok: false, stripped: false, message: 'Storage quota exceeded; could not write save.' };
    }

    return {
      ok: true,
      stripped: true,
      message: 'Removed dungeon entrances from stored save. Reload the page or load the slot.',
    };
  } catch (e) {
    console.error('stripDungeonEntrancesFromStoredSave failed:', e);
    return { ok: false, stripped: false, message: String(e?.message || e) };
  }
}

/**
 * Apply grove HP from save data onto a live grid (with corrupt-save repair).
 * @returns {boolean} True if save data was repaired (0 HP between waves)
 */
function applyTownHealthFromSave(gameState, loadedData) {
  if (!gameState.gridSystem?.setTownHealth) return false;

  const townLevel = Math.max(1, Math.floor(Number(loadedData.townLevel) || gameState.townLevel || 1));
  gameState.townLevel = townLevel;

  const { saveData: patched, repaired } = repairSaveDataTownHealth({
    townLevel,
    town: loadedData.town,
    wave: loadedData.wave,
  });

  gameState.gridSystem.setTownHealth(patched.town.townHealth, patched.town.maxTownHealth);
  loadedData.town = patched.town;
  if (gameState.gridSystem) {
    if (loadedData.wave?.isActive) {
      gameState.gridSystem.townDamageThisWave = Math.max(0, Number(patched.town.townDamageThisWave) || 0);
      gameState.gridSystem.townSpreadDamageThisWave = Math.max(0, Number(patched.town.townSpreadDamageThisWave) || 0);
      gameState.gridSystem.townReceivedSpreadFireThisWave = !!patched.town.townReceivedSpreadFireThisWave;
      gameState.gridSystem.groveSealBreakAnnouncedThisWave =
        typeof patched.town.townGroveSealBreakAnnouncedThisWave === 'boolean'
          ? patched.town.townGroveSealBreakAnnouncedThisWave
          : !!patched.town.townReceivedSpreadFireThisWave;
    } else {
      gameState.gridSystem.resetTownDamageThisWave?.();
    }
  }
  return repaired;
}

/**
 * Serialize towers
 * @param {TowerSystem} towerSystem - Tower system
 * @returns {Array} Serialized tower data
 */
function serializeTowers(towerSystem) {
  if (!towerSystem) return [];
  
  const towers = towerSystem.getAllTowers();
  return towers.map(tower => ({
    q: tower.q,
    r: tower.r,
    type: tower.type,
    direction: tower.direction,
    rangeLevel: tower.rangeLevel,
    powerLevel: tower.powerLevel,
    health: tower.health,
    maxHealth: tower.maxHealth,
    runStatsInstanceId: tower.runStatsInstanceId ?? null,
    shield: tower.shield ? {
      level: tower.shield.level,
      health: tower.shield.health,
      maxHealth: tower.shield.maxHealth,
    } : null,
    sentinelMode: normalizeSentinelMode(tower.sentinelMode || CONFIG.SENTINEL_MODE_DEFAULT),
    perimeterRing: clampPerimeterRing(tower.perimeterRing ?? CONFIG.PERIMETER_RING_DEFAULT),
    chargeTargetDistance: clampChargeTargetDistance(
      tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT
    ),
    chargeMode: normalizeChargeMode(tower.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT),
  }));
}

/**
 * Serialize suppression bombs
 * @param {SuppressionBombSystem} suppressionBombSystem - Suppression bomb system
 * @returns {Array} Serialized bomb data
 */
function serializeSuppressionBombs(suppressionBombSystem) {
  if (!suppressionBombSystem || !suppressionBombSystem.getAllSuppressionBombs) return [];
  
  const bombs = suppressionBombSystem.getAllSuppressionBombs();
  return bombs.map(bomb => ({
    q: bomb.q,
    r: bomb.r,
    level: bomb.level,
    totalUses: bomb.totalUses,
    usesRemaining: bomb.usesRemaining,
  }));
}

/**
 * Serialize water tanks
 * @param {WaterTankSystem} waterTankSystem - Water tank system
 * @returns {Array} Serialized tank data
 */
function serializeWaterTanks(waterTankSystem) {
  if (!waterTankSystem || !waterTankSystem.getAllWaterTanks) return [];
  
  const tanks = waterTankSystem.getAllWaterTanks();
  return tanks.map(tank => ({
    q: tank.q,
    r: tank.r,
    typeId: tank.typeId,
    health: tank.health,
    maxHealth: tank.maxHealth,
    spawnedFromMystery: !!tank.spawnedFromMystery,
  }));
}

/**
 * Serialize dig sites
 * @param {DigSiteSystem} digSiteSystem - Dig site system
 * @returns {Array} Serialized site data
 */
function serializeDigSites(digSiteSystem) {
  if (!digSiteSystem || !digSiteSystem.getAllDigSites) return [];
  
  const sites = digSiteSystem.getAllDigSites();
  return sites.map(site => ({
    q: site.q,
    r: site.r,
    type: site.type,
    health: site.health,
    maxHealth: site.maxHealth,
  }));
}

/**
 * @param {object} gameState
 * @param {Array<{ q: number, r: number, type: number, health?: number, maxHealth?: number }>} rows
 */
function restoreDigSitesFromSave(gameState, rows) {
  if (!gameState.digSiteSystem || !Array.isArray(rows)) return;
  gameState.digSiteSystem.clearAllDigSites();
  rows.forEach((siteData) => {
    if (siteData == null || siteData.q == null || siteData.r == null) return;
    const siteId = gameState.digSiteSystem.spawnDigSite(siteData.q, siteData.r, siteData.type, {
      skipSpawnBounce: true,
      fromSave: true,
    });
    if (siteId && siteData.health !== undefined) {
      const site = gameState.digSiteSystem.getDigSite(siteId);
      if (site) {
        site.health = siteData.health;
        site.maxHealth = siteData.maxHealth || site.health;
      }
    }
  });

  if (!gameState.tutorialMode) {
    let mapWaveGroup =
      gameState.waveSystem?.currentWaveGroup ||
      gameState.wave?.currentGroup;
    if (!mapWaveGroup) {
      const wavesPerGroup = gameState.waveSystem?.wavesPerGroup || CONFIG.WAVES_PER_GROUP || 5;
      mapWaveGroup = Math.ceil((gameState.wave?.number || 1) / wavesPerGroup);
    }
    gameState.digSiteSystem.ensureDigSitePresent(mapWaveGroup, { skipSpawnBounce: true });
  }
}

/**
 * @param {object} gameState
 * @param {Array<object>} rows
 */
function restoreTowersFromSave(gameState, rows) {
  if (!gameState.towerSystem || !Array.isArray(rows)) return;
  const prevSuppress = !!gameState.suppressRunStatsHooks;
  gameState.suppressRunStatsHooks = true;
  gameState.towerSystem.clearAllTowers();
  rows.forEach((towerData) => {
    if (towerData == null || towerData.q == null || towerData.r == null) return;
    const storedPayload = {
      fromSave: true,
      rangeLevel: towerData.rangeLevel || 1,
      powerLevel: towerData.powerLevel || 1,
      shield: towerData.shield || null,
      sentinelMode: normalizeSentinelMode(towerData.sentinelMode || CONFIG.SENTINEL_MODE_DEFAULT),
      perimeterRing: towerData.perimeterRing ?? CONFIG.PERIMETER_RING_DEFAULT,
      chargeTargetDistance: clampChargeTargetDistance(
        towerData.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT
      ),
      chargeMode: normalizeChargeMode(towerData.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT),
      runStatsInstanceId: towerData.runStatsInstanceId ?? null,
    };
    const towerId = gameState.towerSystem.placeTower(
      towerData.q,
      towerData.r,
      towerData.direction,
      towerData.type || 'jet',
      true,
      storedPayload
    );
    if (towerId) {
      const tower = gameState.towerSystem.getTower(towerId);
      if (tower) {
        if (towerData.health !== undefined) {
          tower.health = towerData.health;
          tower.maxHealth = towerData.maxHealth || tower.health;
        }
        if (towerData.shield && towerData.shield.level && !tower.shield) {
          tower.shield = {
            level: towerData.shield.level,
            health: towerData.shield.health,
            maxHealth: towerData.shield.maxHealth,
          };
        }
      }
      return;
    }
    // Do not silently delete towers that fail live-spawn rules during load.
    if (!gameState.player.inventory) gameState.player.inventory = {};
    if (!gameState.player.inventory.storedTowers) gameState.player.inventory.storedTowers = [];
    gameState.player.inventory.storedTowers.push({
      type: towerData.type || 'jet',
      rangeLevel: storedPayload.rangeLevel,
      powerLevel: storedPayload.powerLevel,
      shield: storedPayload.shield ? { ...storedPayload.shield } : null,
      sentinelMode: storedPayload.sentinelMode,
      perimeterRing: storedPayload.perimeterRing,
      chargeTargetDistance: storedPayload.chargeTargetDistance,
      chargeMode: storedPayload.chargeMode,
      runStatsInstanceId: storedPayload.runStatsInstanceId,
    });
  });
  gameState.towerSystem?.refreshAllTowerMaxHealth?.();
  gameState.suppressRunStatsHooks = prevSuppress;
}

/**
 * Serialize temp power-up items
 * @param {TempPowerUpItemSystem} tempPowerUpItemSystem - Temp power-up item system
 * @returns {Array} Serialized item data
 */
function serializeTempPowerUpItems(tempPowerUpItemSystem) {
  if (!tempPowerUpItemSystem || !tempPowerUpItemSystem.getAllItems) return [];
  
  const items = tempPowerUpItemSystem.getAllItems();
  return items.map(item => ({
    q: item.q,
    r: item.r,
    powerUpId: item.powerUpId,
    health: item.health,
    maxHealth: item.maxHealth,
    grantPermanent: !!item.grantPermanent,
    spawnedFromMystery: !!item.spawnedFromMystery,
  }));
}

function cloneTowerSupercharges(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [towerType, row] of Object.entries(raw)) {
    if (!row || typeof row !== 'object') continue;
    const attrs = {};
    for (const [attr, on] of Object.entries(row)) {
      if (on) attrs[attr] = true;
    }
    if (Object.keys(attrs).length) out[towerType] = attrs;
  }
  return out;
}

/**
 * Serialize mystery boxes on the map
 * @param {*} mysteryItemSystem
 */
function serializeMysteryItems(mysteryItemSystem) {
  if (!mysteryItemSystem || !mysteryItemSystem.getAllItems) return [];
  return mysteryItemSystem.getAllItems().map((item) => ({
    q: item.q,
    r: item.r,
    itemId: item.itemId,
    health: item.health,
    maxHealth: item.maxHealth,
  }));
}

function serializeBurningVaults(burningVaultSystem) {
  if (!burningVaultSystem || !burningVaultSystem.getAllItems) return [];
  return burningVaultSystem.getAllItems().map((item) => ({
    q: item.q,
    r: item.r,
    health: item.health,
    maxHealth: item.maxHealth,
    kind: item.kind === 'crate' || item.kind === 'chest' ? item.kind : 'vault',
  }));
}

function serializeDungeonEntrances(dungeonEntranceSystem) {
  if (!dungeonEntranceSystem || !dungeonEntranceSystem.getAllItems) return [];
  return dungeonEntranceSystem.getAllItems().map((item) => ({
    q: item.q,
    r: item.r,
    level: item.level,
    health: item.health,
    maxHealth: item.maxHealth,
  }));
}

function serializeDungeonMidWaveSpawns(dungeonEntranceSystem) {
  const list = dungeonEntranceSystem?.pendingMidWaveSpawns;
  const delayed = Array.isArray(list)
    ? list
        .filter((entry) => entry && Number.isFinite(entry.remainingSec) && entry.remainingSec > 0)
        .map((entry) => ({
          remainingSec: entry.remainingSec,
          count: Math.max(1, Math.floor(Number(entry.count) || 2)),
        }))
    : [];
  const staggered = Array.isArray(dungeonEntranceSystem?.pendingStaggeredSpawns)
    ? dungeonEntranceSystem.pendingStaggeredSpawns
        .filter((entry) => entry && Number.isFinite(entry.remainingSec))
        .map((entry) => ({ remainingSec: Math.max(0, Number(entry.remainingSec) || 0) }))
    : [];
  return { delayed, staggered };
}

function serializeVortexes(vortexSystem) {
  if (!vortexSystem || !vortexSystem.getAllItems) return [];
  return vortexSystem.getAllItems().map((item) => ({
    q: item.q,
    r: item.r,
    level: item.level,
    isFast: !!item.isFast,
    inGrove: !!item.inGrove,
    health: item.health,
    maxHealth: item.maxHealth,
    pathIndex: item.pathIndex,
    pathPosition: item.pathPosition,
    moveTimer: item.moveTimer,
    sixagonJumpPending: item.sixagonJumpPending
      ? {
          intendedPathPosition: item.sixagonJumpPending.intendedPathPosition,
          blockedAtSec: item.sixagonJumpPending.blockedAtSec,
        }
      : null,
  }));
}

function serializeExtinguishPersonalBest(sub) {
  if (!sub || typeof sub !== 'object') return null;
  const personalBestAfter = Math.floor(Number(sub.personalBestAfter));
  if (!Number.isFinite(personalBestAfter)) return null;
  const previousRaw = Math.floor(Number(sub.previousBest));
  return {
    isNewHigh: !!sub.isNewHigh,
    equaledBest: !!sub.equaledBest,
    firstRecord: !!sub.firstRecord,
    hadPrior: !!sub.hadPrior,
    previousBest: Number.isFinite(previousRaw) ? previousRaw : null,
    personalBestAfter,
    thisRunCount: Math.max(0, Math.floor(Number(sub.thisRunCount)) || 0),
  };
}

function serializeVortexWaveTracking(vortexSystem) {
  if (!vortexSystem) return null;
  return {
    extinguishedThisWave: Math.max(0, Math.floor(Number(vortexSystem.vortexesExtinguishedThisWave)) || 0),
    waveExtinguishXpTotal: Math.max(0, Math.floor(Number(vortexSystem.waveExtinguishXpTotal)) || 0),
  };
}

const FIRE_WAVE_KEYS = ['cinder', 'flame', 'blaze', 'firestorm', 'inferno', 'cataclysm', 'blackfyre'];

function serializeFireWaveTracking(fireSystem) {
  const counts = fireSystem?.firesExtinguishedThisWave;
  if (!counts || typeof counts !== 'object') return null;
  const out = {};
  for (const key of FIRE_WAVE_KEYS) {
    out[key] = Math.max(0, Math.floor(Number(counts[key])) || 0);
  }
  return out;
}

function restoreFireWaveTracking(gameState, loadedData) {
  const fs = gameState?.fireSystem;
  if (!fs) return;
  const fromBlob = loadedData?.fireWave && typeof loadedData.fireWave === 'object' ? loadedData.fireWave : null;
  if (!fromBlob) {
    const fromStar = Math.floor(Number(loadedData?.wave?.lastStarResult?.criteria?.firesExtinguished));
    const snap = Math.floor(Number(loadedData?.wave?.firesExtinguishedCount));
    const total = Math.max(0, Number.isFinite(snap) ? snap : 0, Number.isFinite(fromStar) ? fromStar : 0);
    if (total > 0 && fs.firesExtinguishedThisWave) {
      fs.firesExtinguishedThisWave.cinder = total;
    }
    return;
  }
  if (!fs.firesExtinguishedThisWave || typeof fs.firesExtinguishedThisWave !== 'object') {
    fs.resetWaveTracking?.();
  }
  for (const key of FIRE_WAVE_KEYS) {
    if (!fs.firesExtinguishedThisWave) break;
    fs.firesExtinguishedThisWave[key] = Math.max(0, Math.floor(Number(fromBlob[key])) || 0);
  }
}

function restoreVortexWaveTracking(gameState, loadedData) {
  const vs = gameState?.vortexSystem;
  if (!vs) return;
  // Keep the completed-wave count when the save is between waves (complete modal still open).
  // The next wave start clears it. Older saves only have the live counter while a wave is active.
  const fromBlob = loadedData.vortexWave && typeof loadedData.vortexWave === 'object'
    ? loadedData.vortexWave
    : {};
  const fromTracking = gameState.runStats?.data?.waveStarTracking?.vortexesExtinguished;
  const extinguished = Math.max(
    Math.max(0, Math.floor(Number(fromBlob.extinguishedThisWave)) || 0),
    Math.max(0, Math.floor(Number(fromTracking)) || 0)
  );
  vs.vortexesExtinguishedThisWave = extinguished;
  vs.waveExtinguishXpTotal = Math.max(0, Math.floor(Number(fromBlob.waveExtinguishXpTotal)) || 0);
  const tracking = gameState.runStats?.data?.waveStarTracking;
  if (tracking && typeof tracking === 'object') {
    tracking.vortexesExtinguished = Math.max(
      Math.max(0, Math.floor(Number(tracking.vortexesExtinguished)) || 0),
      extinguished
    );
  }
}

function serializeArtifacts(artifactSystem) {
  if (!artifactSystem || !artifactSystem.getAllItems) return [];
  return artifactSystem.getAllItems().map((item) => ({
    q: item.q,
    r: item.r,
    artifactId: item.artifactId,
    health: item.health,
    maxHealth: item.maxHealth,
    timeLeftSeconds: item.timeLeftSeconds,
  }));
}

/**
 * Serialize currency / bonus map items (mystery cluster drops, etc.)
 * @param {*} currencyItemSystem
 */
function serializeCurrencyItems(currencyItemSystem) {
  if (!currencyItemSystem || !currencyItemSystem.getAllItems) return [];
  return currencyItemSystem.getAllItems().map((item) => ({
    q: item.q,
    r: item.r,
    itemType: item.itemType,
    value: item.value,
    health: item.health,
    maxHealth: item.maxHealth,
    spawnedFromMystery: !!item.spawnedFromMystery,
    spawnedFromHero: !!item.spawnedFromHero,
    spawnedFromBurningVault: !!item.spawnedFromBurningVault,
    towerType: item.towerType || null,
    rangeLevel: item.rangeLevel || null,
    powerLevel: item.powerLevel || null,
    arrivesBroken: !!item.arrivesBroken,
  }));
}

/**
 * Serialize fire spawners
 * @param {FireSpawnerSystem} fireSpawnerSystem - Fire spawner system
 * @returns {Array} Serialized spawner data
 */
function serializeFireSpawners(fireSpawnerSystem) {
  if (!fireSpawnerSystem || !fireSpawnerSystem.getAllSpawners) return [];
  
  const spawners = fireSpawnerSystem.getAllSpawners();
  return spawners.map(spawner => ({
    q: spawner.q,
    r: spawner.r,
    spawnerType: spawner.spawnerType,
  }));
}

/**
 * Serialize paths
 * @param {PathSystem} pathSystem - Path system
 * @returns {Array} Serialized path data
 */
function serializePaths(pathSystem) {
  if (!pathSystem || !pathSystem.currentPaths) return [];
  
  // Serialize each path (array of hex coordinates with pathColor)
  return pathSystem.currentPaths.map(path => 
    path.map(hex => ({
      q: hex.q,
      r: hex.r,
      pathColor: hex.pathColor || null,
    }))
  );
}

/**
 * Serialize inventory
 * @param {Object} inventory - Player inventory
 * @returns {Object} Serialized inventory
 */
function normalizeInventorySentinelModes(inventory) {
  if (!inventory) return;
  const lists = [inventory.storedTowers, inventory.purchasedTowers];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const tower of list) {
      if (!tower) continue;
      if (tower.type === 'sentinel' || tower.sentinelMode) {
        tower.sentinelMode = normalizeSentinelMode(tower.sentinelMode || CONFIG.SENTINEL_MODE_DEFAULT);
      }
    }
  }
}

function serializeInventory(inventory) {
  // Deep clone to avoid mutating original
  const serialized = JSON.parse(JSON.stringify(inventory || {}));
  normalizeInventorySentinelModes(serialized);
  return serialized;
}

/**
 * Restore active temporary power-ups using remaining duration (matches frozen UI clock between waves).
 * @param {Object} gameState
 * @param {Object} loadedData
 */
function restoreLoadedTempPowerUps(gameState, loadedData) {
  gameState._tempPowerUpUiHoldAtMs = null;
  const raw =
    loadedData.player && (loadedData.player.tempPowerUps !== undefined && loadedData.player.tempPowerUps !== null)
      ? loadedData.player.tempPowerUps
      : loadedData.tempPowerUps;
  const arr = Array.isArray(raw) ? raw : [];
  const clockRef = getTempPowerUpTimeReference(
    gameState,
    typeof window !== 'undefined' ? window.gameLoop : null
  );
  const saveClock =
    typeof loadedData.tempPowerUpClockMs === 'number' && Number.isFinite(loadedData.tempPowerUpClockMs)
      ? loadedData.tempPowerUpClockMs
      : typeof loadedData.timestamp === 'number' && Number.isFinite(loadedData.timestamp)
        ? loadedData.timestamp
        : null;
  gameState.player.tempPowerUps = arr
    .map((t) => {
      let powerUpId = t && t.powerUpId != null ? String(t.powerUpId) : '';
      if (powerUpId === 'damage_resistance') powerUpId = 'fire_resistance';
      if (powerUpId === 'spread_resistance') powerUpId = 'water_tanks';
      if (!powerUpId) return null;

      let remainingMs = NaN;
      if (typeof t.remainingMs === 'number' && Number.isFinite(t.remainingMs)) {
        remainingMs = Math.max(0, t.remainingMs);
      } else {
        const rawExp = t && t.expiresAt;
        const expiresAt =
          typeof rawExp === 'number' && !Number.isNaN(rawExp)
            ? rawExp
            : typeof rawExp === 'string' && rawExp.trim() !== ''
              ? Number(rawExp)
              : NaN;
        if (Number.isFinite(expiresAt) && saveClock != null) {
          remainingMs = Math.max(0, expiresAt - saveClock);
        }
      }

      if (!Number.isFinite(remainingMs) || remainingMs <= 0) return null;
      return {
        powerUpId,
        expiresAt: clockRef + remainingMs,
      };
    })
    .filter(Boolean);
}

/**
 * Apply loaded state to game systems (called after load)
 * @param {Object} gameState - Current game state
 * @param {Object} loadedData - Loaded save data
 */
export function applyLoadedState(gameState, loadedData) {
  forceCloseItemReveal();
  // Avoid a stale pause timestamp from the pre-load session affecting temp power-up expiry / UI
  gameState.pauseStartTime = null;

  if (loadedData.rng) {
    restoreRngState(gameState, loadedData.rng);
  } else {
    initRunRng(gameState, {
      mode: 'campaign',
      contentVersion: CONFIG.CONTENT_VERSION,
      waveNumber: loadedData.wave?.number || 1,
    });
  }
  if (typeof document !== 'undefined') {
    syncChallengeModeClass(gameState);
  }

  // Restore player data
  gameState.player.xp = loadedData.player.xp;
  gameState.player.level = loadedData.player.level;
  gameState.player.upgradePlans = loadedData.player.upgradePlans || 0;
  gameState.player.specialtyPlans = loadedData.player.specialtyPlans || 0;
  if (getPlayerLevel(loadedData.player.xp) > gameState.player.level) {
    gameState.progressionSystem?.reconcilePlayerLevelFromXP?.();
  }
  gameState.player.score = loadedData.player.score ?? 0;
  gameState.player.currency = loadedData.player.currency || 0;
  gameState.player.superchargers = loadedData.player.superchargers || 0;
  gameState.player.towerSupercharges = cloneTowerSupercharges(loadedData.player.towerSupercharges);
  gameState.player.specialties = {
    time: loadedData.player.specialties?.time || 0,
    power: loadedData.player.specialties?.power || 0,
    money: loadedData.player.specialties?.money ?? loadedData.player.specialties?.savvy ?? 0,
    health: loadedData.player.specialties?.health || 0,
  };
  gameState.player.accoladeTierRewards = loadedData.player?.accoladeTierRewards ?? null;
  ensureAccoladeTierRewardsForRun(gameState);
  gameState.player.specialtyTimeMilestonePowerUps = null;
  const loadedPowerMilestone = loadedData.player.specialtyPowerMilestonePowerUps;
  gameState.player.specialtyPowerMilestonePowerUps =
    loadedPowerMilestone && typeof loadedPowerMilestone === 'object' && !Array.isArray(loadedPowerMilestone)
      ? { ...loadedPowerMilestone }
      : null;
  ensureSpecialtyMilestoneRewards(gameState);
  gameState.player.movementTokens = loadedData.player.movementTokens || 0;
  gameState.player.movementTokensPurchased = Math.max(
    0,
    Math.floor(Number(loadedData.player.movementTokensPurchased) || 0)
  );
  gameState.player.partsVouchersPurchased = Math.max(
    0,
    Math.floor(Number(loadedData.player.partsVouchersPurchased) || 0)
  );
  gameState.player.upgradePlansPurchased = Math.max(
    0,
    Math.floor(Number(loadedData.player.upgradePlansPurchased) || 0)
  );
  gameState.player.townHealthUpgradesPurchased = Math.max(
    0,
    Math.floor(Number(loadedData.player.townHealthUpgradesPurchased) || 0)
  );
  gameState.player.treeJuice = Math.max(
    0,
    Math.floor(Number(loadedData.player.treeJuice) || 0)
  );
  gameState.player.timepiece = Math.max(
    0,
    Math.floor(Number(loadedData.player.timepiece) || 0)
  );
  gameState.player.timepiecePurchases = Math.max(
    0,
    Math.floor(Number(loadedData.player.timepiecePurchases) || 0)
  );
  const loadedEmpPurchases = loadedData.player.empPurchases;
  let empPurchases = Math.max(0, Math.floor(Number(loadedEmpPurchases) || 0));
  if (loadedEmpPurchases == null) {
    const invEmps = loadedData.player.inventory?.purchasedEmps;
    if (Array.isArray(invEmps)) {
      empPurchases = Math.max(empPurchases, invEmps.length);
    }
  }
  gameState.player.empPurchases = empPurchases;
  const loadedHexelixirPurchases = loadedData.player.hexelixirPurchases;
  let hexelixirPurchases = Math.max(0, Math.floor(Number(loadedHexelixirPurchases) || 0));
  if (loadedHexelixirPurchases == null) {
    const invHex = loadedData.player.inventory?.purchasedHexelixirs;
    if (Array.isArray(invHex)) {
      hexelixirPurchases = Math.max(hexelixirPurchases, invHex.length);
    }
  }
  gameState.player.hexelixirPurchases = hexelixirPurchases;
  gameState.player.towerRepairsPurchased = Math.max(
    0,
    Math.floor(Number(loadedData.player.towerRepairsPurchased) || 0)
  );
  gameState.player.towerSellbacksPurchased = Math.max(
    0,
    Math.floor(Number(loadedData.player.towerSellbacksPurchased) || 0)
  );
  const loadedShieldPurchases = loadedData.player.shieldPurchasesByLevel;
  gameState.player.shieldPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  if (loadedShieldPurchases && typeof loadedShieldPurchases === 'object') {
    for (let lv = 1; lv <= 4; lv++) {
      gameState.player.shieldPurchasesByLevel[lv] = Math.max(
        0,
        Math.floor(Number(loadedShieldPurchases[lv]) || 0)
      );
    }
  }
  const loadedBombPurchases = loadedData.player.suppressionBombPurchasesByLevel;
  gameState.player.suppressionBombPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  if (loadedBombPurchases && typeof loadedBombPurchases === 'object') {
    for (let lv = 1; lv <= 4; lv++) {
      gameState.player.suppressionBombPurchasesByLevel[lv] = Math.max(
        0,
        Math.floor(Number(loadedBombPurchases[lv]) || 0)
      );
    }
    gameState.player.suppressionBombPurchasesByLevel[4] += Math.max(
      0,
      Math.floor(Number(loadedBombPurchases[5]) || 0)
    );
  }
  gameState.player.runShopPricePasses = Array.isArray(loadedData.player.runShopPricePasses)
    ? loadedData.player.runShopPricePasses.filter(Boolean)
    : [];
  const lockedUpgrade = loadedData.player.upgradePlanPriceLocked;
  gameState.player.upgradePlanPriceLocked =
    lockedUpgrade == null || lockedUpgrade === ''
      ? null
      : (Number.isFinite(Number(lockedUpgrade)) && Number(lockedUpgrade) > 0
        ? Math.floor(Number(lockedUpgrade))
        : null);
  const lockedTown = loadedData.player.townUpgradePriceLocked;
  gameState.player.townUpgradePriceLocked =
    lockedTown == null || lockedTown === ''
      ? null
      : (Number.isFinite(Number(lockedTown)) && Number(lockedTown) > 0
        ? Math.floor(Number(lockedTown))
        : null);
  const lockedRepair = loadedData.player.towerRepairPriceLocked;
  gameState.player.towerRepairPriceLocked =
    lockedRepair == null || lockedRepair === ''
      ? null
      : (Number.isFinite(Number(lockedRepair)) && Number(lockedRepair) > 0
        ? Math.floor(Number(lockedRepair))
        : null);
  const normalizeLevelPriceLocks = (raw, maxLevel) => {
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    let any = false;
    for (let lv = 1; lv <= maxLevel; lv++) {
      const n = Math.floor(Number(raw[lv]));
      if (Number.isFinite(n) && n > 0) {
        out[lv] = n;
        any = true;
      }
    }
    return any ? out : null;
  };
  gameState.player.shieldPriceLockedByLevel = normalizeLevelPriceLocks(
    loadedData.player.shieldPriceLockedByLevel,
    4
  );
  const rawBombPriceLocks = loadedData.player.suppressionBombPriceLockedByLevel;
  if (rawBombPriceLocks && typeof rawBombPriceLocks === 'object') {
    if (rawBombPriceLocks[5] != null && rawBombPriceLocks[4] == null) {
      rawBombPriceLocks[4] = rawBombPriceLocks[5];
    }
  }
  gameState.player.suppressionBombPriceLockedByLevel = normalizeLevelPriceLocks(
    rawBombPriceLocks,
    4
  );
  const lockedShieldBundle = loadedData.player.shieldBundlePriceLocked;
  gameState.player.shieldBundlePriceLocked =
    lockedShieldBundle == null || lockedShieldBundle === ''
      ? null
      : (Number.isFinite(Number(lockedShieldBundle)) && Number(lockedShieldBundle) > 0
        ? Math.floor(Number(lockedShieldBundle))
        : null);
  const lockedBombBundle = loadedData.player.suppressionBundlePriceLocked;
  gameState.player.suppressionBundlePriceLocked =
    lockedBombBundle == null || lockedBombBundle === ''
      ? null
      : (Number.isFinite(Number(lockedBombBundle)) && Number(lockedBombBundle) > 0
        ? Math.floor(Number(lockedBombBundle))
        : null);
  const loadedPowerUpLocks = loadedData.player.powerUpPriceLockedById;
  if (loadedPowerUpLocks && typeof loadedPowerUpLocks === 'object' && !Array.isArray(loadedPowerUpLocks)) {
    const out = {};
    let any = false;
    for (const [id, raw] of Object.entries(loadedPowerUpLocks)) {
      const n = Math.floor(Number(raw));
      if (id && Number.isFinite(n) && n > 0) {
        out[id] = n;
        any = true;
      }
    }
    gameState.player.powerUpPriceLockedById = any ? out : null;
  } else {
    gameState.player.powerUpPriceLockedById = null;
  }
  const loadedPowerUpLockCounts = loadedData.player.powerUpPriceLockCountById;
  if (loadedPowerUpLockCounts && typeof loadedPowerUpLockCounts === 'object' && !Array.isArray(loadedPowerUpLockCounts)) {
    const counts = {};
    let anyCount = false;
    for (const [id, raw] of Object.entries(loadedPowerUpLockCounts)) {
      const n = Math.floor(Number(raw));
      if (id && Number.isFinite(n) && n >= 0) {
        counts[id] = n;
        anyCount = true;
      }
    }
    gameState.player.powerUpPriceLockCountById = anyCount ? counts : null;
  } else {
    gameState.player.powerUpPriceLockCountById = null;
  }
  gameState.player.towerPurchasesByType = normalizeTowerPurchasesByType(
    loadedData.player.towerPurchasesByType
  );
  gameState.player.towerPriceLockedByType = normalizeTowerPriceLocks(
    loadedData.player.towerPriceLockedByType
  );
  gameState.player.towerSellbacks = loadedData.player.towerSellbacks || 0;
  gameState.player.towerRepairs = loadedData.player.towerRepairs || 0;
  gameState.player.partsVouchers = loadedData.player.partsVouchers || 0;
  gameState.player.tokenVouchers = loadedData.player.tokenVouchers || 0;
  gameState.player.inventory = loadedData.player.inventory || {};
  normalizeInventorySentinelModes(gameState.player.inventory);
  if (Array.isArray(gameState.player.inventory.purchasedShields)) {
    for (const entry of gameState.player.inventory.purchasedShields) {
      if (entry && entry.type === 'shield') entry.level = clampShieldLevel(entry.level);
    }
  }
  normalizePurchasedSuppressionBombs(gameState.player.inventory);
  gameState.player.inventory.sixagons = Math.max(
    0,
    Math.floor(Number(gameState.player.inventory.sixagons) || 0)
  );
  gameState.player.inventory.hexalonSamples = Math.max(
    0,
    Math.floor(Number(gameState.player.inventory.hexalonSamples) || 0)
  );
  if (!Array.isArray(gameState.player.inventory.collectedArtifactIds)) {
    gameState.player.inventory.collectedArtifactIds = [];
  }
  if (!Array.isArray(gameState.player.inventory.loanedArtifactIds)) {
    gameState.player.inventory.loanedArtifactIds = [];
  }
  const rawLoanFees = gameState.player.inventory.artifactMuseumLoanFees;
  const loanFees = {};
  if (rawLoanFees && typeof rawLoanFees === 'object' && !Array.isArray(rawLoanFees)) {
    for (const [id, raw] of Object.entries(rawLoanFees)) {
      const n = Math.floor(Number(raw));
      if (id && Number.isFinite(n) && n >= 0) loanFees[String(id)] = n;
    }
  }
  gameState.player.inventory.artifactMuseumLoanFees = loanFees;
  if (!Array.isArray(gameState.player.inventory.seenCollectedArtifactIds)) {
    // Saves from before this field: treat existing artifacts as already viewed (no false "new" badges).
    gameState.player.inventory.seenCollectedArtifactIds = [...gameState.player.inventory.collectedArtifactIds];
  }
  if (!Array.isArray(gameState.player.inventory.artifactTraderAcknowledgedIds)) {
    gameState.player.inventory.artifactTraderAcknowledgedIds = [];
  }
  if (!Array.isArray(gameState.player.inventory.artifactTraderCompletedTrades)) {
    gameState.player.inventory.artifactTraderCompletedTrades = [];
  }
  const rawWants = gameState.player.inventory.artifactTraderWants;
  if (rawWants != null && typeof rawWants !== 'object') {
    gameState.player.inventory.artifactTraderWants = null;
  }
  if (!artifactTraderWantsAreRevealed(gameState)) {
    // Wants are rolled before the trader screen is shown. Only a visit (acknowledged
    // artifacts or a completed trade) means the player has already seen the board.
    const ack = gameState.player.inventory.artifactTraderAcknowledgedIds;
    const trades = gameState.player.inventory.artifactTraderCompletedTrades;
    const sawTrader =
      (Array.isArray(ack) && ack.length > 0) ||
      (Array.isArray(trades) && trades.length > 0);
    if (sawTrader) {
      gameState.player.inventory.artifactTraderWantsRevealed = true;
    }
  }
  gameState.player.powerUps = loadedData.player.powerUps || {};
  migrateLegacyResistancePowerUpIds(gameState.player.powerUps);
  migrateSpreadResistanceToWaterTanks(gameState.player.powerUps);
  const loadedPowerUpPurchases = loadedData.player.powerUpsPurchased;
  gameState.player.powerUpsPurchased = {};
  if (loadedPowerUpPurchases && typeof loadedPowerUpPurchases === 'object' && !Array.isArray(loadedPowerUpPurchases)) {
    migrateLegacyResistancePowerUpIds(loadedPowerUpPurchases);
    migrateSpreadResistanceToWaterTanks(loadedPowerUpPurchases);
    for (const [id, raw] of Object.entries(loadedPowerUpPurchases)) {
      const n = Math.max(0, Math.floor(Number(raw) || 0));
      if (id && n > 0) gameState.player.powerUpsPurchased[id] = n;
    }
  }
  gameState._tempPowerUpUiHoldAtMs = null;
  gameState.player.tempPowerUps = [];
  gameState.player.seenShopItems = new Set(
    (loadedData.player.seenShopItems || []).map(mapLegacyResistanceShopItemId)
  );
  // Initialize newlyUnlockedItems (temporary UI state, not saved)
  if (!gameState.player.newlyUnlockedItems) {
    gameState.player.newlyUnlockedItems = new Set();
  }
  // Discovery announcements already shown this run (prevents re-showing unlock modals).
  if (Array.isArray(loadedData.player.announcedUnlocks)) {
    gameState.player.announcedUnlocks = new Set(loadedData.player.announcedUnlocks);
  } else {
    // Legacy saves: treat everything unlockable at the saved level as already announced
    // so wave-end fallbacks cannot resurrect old discoveries.
    gameState.player.announcedUnlocks = new Set();
    seedAnnouncedUnlocksFromPlayerLevel(gameState);
  }
  if (Array.isArray(loadedData.player.itemRevealsSeen)) {
    gameState.player.itemRevealsSeen = new Set(
      loadedData.player.itemRevealsSeen.filter((id) => typeof id === 'string')
    );
    gameState._itemRevealsLegacySeed = false;
  } else {
    gameState.player.itemRevealsSeen = new Set();
    gameState._itemRevealsLegacySeed = true;
  }
  migrateSeenShopItems(gameState);
  syncNewlyUnlockedFromSeen(gameState);
  gameState.isMovementTokenMode = false;
  gameState.movementTokenOrigins = null;
  gameState.movementTokenStoredTowerIds = [];
  gameState.movementTokenIdRemap = null;
  gameState.movementTokenAvailableAtStart = 0;
  if (typeof document !== 'undefined') {
    document.body.classList.remove('movement-token-mode');
  }
  gameState.isRepairSelectionMode = false;
  gameState.isPartsRecycleMode = false;
  if (window.hideMovementInstructions) window.hideMovementInstructions();

  // Restore wave data
  gameState.wave.number = loadedData.wave.number;
  gameState.wave.untimedSurvival = !!loadedData.wave.untimedSurvival;
  gameState.wave.survivalElapsed =
    gameState.wave.untimedSurvival && loadedData.wave.isActive
      ? Math.max(0, Number(loadedData.wave.survivalElapsed) || 0)
      : 0;
  const tr = loadedData.wave.timeRemaining;
  if (gameState.wave.untimedSurvival && loadedData.wave.isActive) {
    gameState.wave.timeRemaining = Number.POSITIVE_INFINITY;
  } else {
    gameState.wave.untimedSurvival = false;
    gameState.wave.survivalElapsed = 0;
    gameState.wave.timeRemaining =
      typeof tr === 'number' && Number.isFinite(tr) ? tr : CONFIG.WAVE_DURATION;
  }
  gameState.wave.isActive = loadedData.wave.isActive;
  gameState.wave.isScenario = loadedData.wave.isScenario || false;
  // Wave-start player level for unlock checks. Mid-wave loads without this must NOT invent
  // currentLevel-1 (that re-fired discovery modals for already-unlocked items).
  if (Number.isFinite(loadedData.wave?.levelAtStart)) {
    gameState.wave.levelAtStart = loadedData.wave.levelAtStart;
  } else if (loadedData.wave?.isActive) {
    gameState.wave.levelAtStart = gameState.player.level;
  } else {
    gameState.wave.levelAtStart = undefined;
  }
  
  // Restore placement phase only if wave is not active (between waves)
  // If wave is active (mid-wave save), placement phase should be false
  if (loadedData.wave.isActive) {
    // Mid-wave save: not in placement phase
    gameState.wave.isPlacementPhase = false;
  } else {
    // Between waves: if wave is not active and not a scenario, it's placement phase
    // This handles both new saves (with isPlacementPhase flag) and old saves (without it)
    // Also fixes any saves that were incorrectly created with isPlacementPhase: false
    const isScenario = loadedData.wave.isScenario || false;
    if (isScenario) {
      // Scenarios might not have placement phase, use saved value or default to false
      gameState.wave.isPlacementPhase = loadedData.wave.isPlacementPhase || false;
    } else {
      // Normal waves: if not active, it's placement phase
      gameState.wave.isPlacementPhase = true;
    }
  }
  gameState.wave.scenarioNumber = loadedData.wave.scenarioNumber || null;
  restoreLoadedTempPowerUps(gameState, loadedData);
  gameState.wave.scenarioName = loadedData.wave.scenarioName || null;
  gameState.wave.forceDungeonEmpty = !!loadedData.wave.forceDungeonEmpty;
  gameState.wave.townBonusAward = loadedData.wave.townBonusAward ?? 0;
  gameState.wave.hexalonSamplesThisGroup = Math.max(0, Math.floor(Number(loadedData.wave.hexalonSamplesThisGroup) || 0));
  gameState.wave.hexalonSampleCollectedThisWave = !!loadedData.wave.hexalonSampleCollectedThisWave;
  gameState.wave.dungeonsFloodedThisGroup = Math.max(0, Math.floor(Number(loadedData.wave.dungeonsFloodedThisGroup) || 0));
  gameState.groupFeatStreaks = emptyGroupFeatStreaks(loadedData.groupFeatStreaks);
  gameState.groupFeatAwardCounts = emptyGroupFeatStreaks(loadedData.groupFeatAwardCounts);
  gameState.groupFeatAwardEarnedTotal = emptyGroupFeatStreaks(loadedData.groupFeatAwardEarnedTotal);
  gameState.groupFeatStreakPeaks = emptyGroupFeatStreaks(loadedData.groupFeatStreakPeaks);
  gameState.groupFeatStreakLog = emptyGroupFeatStreakLog(loadedData.groupFeatStreakLog);
  for (const id of ['defender', 'hunter', 'protector']) {
    gameState.groupFeatAwardEarnedTotal[id] = Math.max(
      gameState.groupFeatAwardEarnedTotal[id] || 0,
      gameState.groupFeatAwardCounts[id] || 0,
    );
  }
  gameState.dungeonEmptyChanceReductionByLevel = normalizeDungeonEmptyChanceReductionByLevel(
    loadedData.dungeonEmptyChanceReductionByLevel,
  );
  const backfillDungeonEmptyReduction = () => {
    const prior = normalizeDungeonEmptyChanceReductionByLevel(gameState.dungeonEmptyChanceReductionByLevel);
    if (Object.keys(prior).length > 0) return;
    const floodedThisGroup = Math.max(
      0,
      Math.floor(Number(gameState.wave.dungeonsFloodedThisGroup) || 0),
    );
    if (floodedThisGroup <= 0) return;
    const wg = Math.max(
      1,
      Math.floor(
        Number(gameState.waveSystem?.currentWaveGroup ?? gameState.wave?.currentGroup) || 1,
      ),
    );
    applyDungeonEmptyChanceReductionForFlood(
      gameState,
      getDungeonLevelForWaveGroup(wg),
      floodedThisGroup,
    );
  };
  backfillDungeonEmptyReduction();
  if (loadedData.groupFeatAwardCounts == null) {
    for (const id of ['defender', 'hunter', 'protector']) {
      const streak = Math.max(0, Math.floor(Number(gameState.groupFeatStreaks[id]) || 0));
      if (streak > 0) {
        gameState.groupFeatAwardCounts[id] = Math.max(gameState.groupFeatAwardCounts[id], 1);
        gameState.groupFeatStreakPeaks[id] = Math.max(gameState.groupFeatStreakPeaks[id], streak);
      }
    }
  } else {
    for (const id of ['defender', 'hunter', 'protector']) {
      const streak = Math.max(0, Math.floor(Number(gameState.groupFeatStreaks[id]) || 0));
      gameState.groupFeatStreakPeaks[id] = Math.max(
        gameState.groupFeatStreakPeaks[id] || 0,
        streak,
      );
    }
  }
  gameState.wave.townNoSpreadBonusAward = loadedData.wave.townNoSpreadBonusAward ?? 0;
  gameState.wave.perfectBonusAward = loadedData.wave.perfectBonusAward ?? 0;
  gameState.wave.vortexPersonalBestBonusAward = loadedData.wave.vortexPersonalBestBonusAward ?? 0;
  const savedCompletedWave = Math.floor(Number(loadedData.wave.statsCompletedWave));
  gameState.wave.statsCompletedWave = savedCompletedWave > 0
    ? savedCompletedWave
    : (Math.floor(Number(loadedData.wave.lastStarResult?.wave)) || null);
  const savedStatsGroup = Math.floor(Number(loadedData.wave.statsWaveGroup));
  gameState.wave.statsWaveGroup = savedStatsGroup > 0
    ? savedStatsGroup
    : (Math.floor(Number(loadedData.wave.lastStarResult?.waveGroup)) || null);
  const savedVortexCount = Number(loadedData.wave.vortexesExtinguishedCount);
  gameState.wave.vortexesExtinguishedCount = Number.isFinite(savedVortexCount)
    ? Math.max(0, Math.floor(savedVortexCount))
    : null;
  const savedFireCount = Number(loadedData.wave.firesExtinguishedCount);
  const starFires = Math.floor(Number(loadedData.wave.lastStarResult?.criteria?.firesExtinguished));
  gameState.wave.firesExtinguishedCount = Number.isFinite(savedFireCount)
    ? Math.max(0, Math.floor(savedFireCount))
    : (starFires > 0 ? starFires : null);
  gameState.wave.firesExtinguishedHighScoreBanner = !!loadedData.wave.firesExtinguishedHighScoreBanner;
  gameState.wave.firesExtinguishedSubtext = serializeExtinguishPersonalBest(loadedData.wave.firesExtinguishedSubtext);
  gameState.wave.vortexesExtinguishedHighScoreBanner = !!loadedData.wave.vortexesExtinguishedHighScoreBanner;
  gameState.wave.vortexesExtinguishedSubtext = serializeExtinguishPersonalBest(loadedData.wave.vortexesExtinguishedSubtext);
  gameState.wave.lastStarResult =
    loadedData.wave.lastStarResult && typeof loadedData.wave.lastStarResult === 'object'
      ? loadedData.wave.lastStarResult
      : null;
  gameState.wave.pendingGroupRewards = migratePendingGroupRewards(
    loadedData.wave.pendingGroupRewards ?? null,
    loadedData.groupFeatStreaks,
    loadedData.wave,
  );
  const awardIntro = loadedData.wave.pendingAwardRedemptionIntro;
  if (awardIntro && typeof awardIntro === 'object' && awardIntro.awardId) {
    gameState.wave.pendingAwardRedemptionIntro = { awardId: awardIntro.awardId };
  } else {
    delete gameState.wave.pendingAwardRedemptionIntro;
  }
  // Deferred map transition (group-complete modal open): must match logical wave group or UI/rendering diverges from paths/spawners
  if (gameState.waveSystem) {
    const rawPending = loadedData.wave.pendingGroupTransition;
    if (rawPending != null && typeof rawPending === 'object' && rawPending.waveGroup != null) {
      gameState.waveSystem.pendingGroupTransition = {
        waveGroup: Math.max(1, Math.floor(Number(rawPending.waveGroup)) || 1),
        waveNumber: Math.max(1, Math.floor(Number(rawPending.waveNumber ?? loadedData.wave.number)) || 1),
      };
    } else {
      const rewards = loadedData.wave.pendingGroupRewards;
      const legacyAwaitingCollect =
        rewards &&
        !rewards.isVictory &&
        typeof loadedData.wave.currentGroup === 'number' &&
        loadedData.wave.currentGroup >= 2;
      if (legacyAwaitingCollect) {
        gameState.waveSystem.pendingGroupTransition = {
          waveGroup: loadedData.wave.currentGroup,
          waveNumber: Math.max(1, Math.floor(Number(loadedData.wave.number)) || 1),
        };
      } else {
        gameState.waveSystem.pendingGroupTransition = null;
      }
    }
  }
  // Restore scenario wave duration (for old saves, look up from scenario by name)
  if (loadedData.wave.isScenario) {
    gameState.wave.scenarioWaveDuration = loadedData.wave.scenarioWaveDuration
      ?? (loadedData.wave.scenarioName ? (getScenarioByName(loadedData.wave.scenarioName)?.waveDuration ?? CONFIG.SCENARIO_WAVE_DURATION) : CONFIG.SCENARIO_WAVE_DURATION);
  }
  
  // Restore wave group data
    if (loadedData.wave.currentGroup && gameState.waveSystem) {
      const loadedWig = Math.max(1, Math.floor(Number(loadedData.wave.waveInGroup)) || 1);
      const loadedGroup = normalizeWaveGroupIndex(loadedData.wave.currentGroup, loadedWig);
      gameState.waveSystem.currentWaveGroup = loadedGroup;
      gameState.waveSystem.waveInGroup = loadedWig;
      // Restore temporary power-up message shown flag
      if (loadedData.wave.tempPowerUpMessageShown !== undefined) {
        gameState.waveSystem.tempPowerUpMessageShown = loadedData.wave.tempPowerUpMessageShown;
      }
    gameState.wave.currentGroup = loadedGroup;
    gameState.wave.waveInGroup = loadedWig;
  }

  // Migrate legacy final survival save positions → current survival slot (30-1)
  const survivalGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
  const survivalWaveInGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_IN_GROUP)) || 1);
  const wavesPerGroup = CONFIG.WAVES_PER_GROUP || 5;
  const cg = gameState.wave.currentGroup;
  const wg = gameState.wave.waveInGroup;
  const onPreviousSurvivalSlot = cg === 31 && wg === survivalWaveInGroup;
  const onIntermediateSurvival =
    cg === 30 && wg === wavesPerGroup && gameState.wave.untimedSurvival;
  const onLegacySurvival =
    cg === survivalGroup - 1 &&
    wg === wavesPerGroup &&
    gameState.wave.untimedSurvival;
  if (onPreviousSurvivalSlot || onIntermediateSurvival || onLegacySurvival) {
    const absoluteWave = (survivalGroup - 1) * wavesPerGroup + survivalWaveInGroup;
    gameState.wave.currentGroup = survivalGroup;
    gameState.wave.waveInGroup = survivalWaveInGroup;
    gameState.wave.number = absoluteWave;
    if (gameState.waveSystem) {
      gameState.waveSystem.currentWaveGroup = survivalGroup;
      gameState.waveSystem.waveInGroup = survivalWaveInGroup;
    }
  }
  
  // Restore town level
  if (loadedData.townLevel) {
    gameState.townLevel = loadedData.townLevel;
  }
  
  // Restore scenario unlocks
  gameState.scenarioUnlockedItems = loadedData.scenarioUnlockedItems || null;

  restoreSetAllEnabledByType(loadedData.towerSettingsSetAll);
  restoreAutoSuppressionUseAllBombLevels(loadedData.autoSuppressionUseAllBombLevels);

  if (loadedData.meta) {
    gameState.meta = gameState.meta || {};
    if (typeof loadedData.meta.endlessMode === 'boolean') {
      gameState.meta.endlessMode = loadedData.meta.endlessMode;
    }
    if (typeof loadedData.meta.endlessUnlocked === 'boolean') {
      gameState.meta.endlessUnlocked = loadedData.meta.endlessUnlocked;
    }
    // Account unlocks move forward only. This save's run keeps the set it started with.
    const runFreeze = loadedData.meta.activeRunProgression != null
      ? normalizeMetaProgression(loadedData.meta.activeRunProgression)
      : (loadedData.meta.progression !== undefined
        ? normalizeMetaProgression(loadedData.meta.progression)
        : normalizeMetaProgression({ unlockedIds: [] }));
    gameState.meta.progression = mergeMetaProgression(
      gameState.meta.progression,
      loadedData.meta.progression
    );
    gameState.meta.useRunStartMetaProgression = true;
    gameState.meta.activeRunProgression = runFreeze;
    if (typeof loadedData.meta.showFpsCounter === 'boolean') {
      CONFIG.SHOW_FPS_COUNTER = loadedData.meta.showFpsCounter;
    }
    snapshotLoadedSaveMetaProgression(gameState);
    if (typeof loadedData.meta.mapZoom === 'number' && Number.isFinite(loadedData.meta.mapZoom)) {
      const levels = CONFIG.MAP_ZOOM_LEVELS || [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < levels.length; i++) {
        const d = Math.abs(levels[i] - loadedData.meta.mapZoom);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      CONFIG.MAP_ZOOM = levels[bestIdx];
      gameState.renderer?.setMapZoom?.(CONFIG.MAP_ZOOM);
      if (typeof window !== 'undefined' && typeof window.updateMapZoomSettingsUI === 'function') {
        window.updateMapZoomSettingsUI();
      }
    }
    if (loadedData.meta.maxFiresExtinguishedByWave) {
      gameState.meta.maxFiresExtinguishedByWave = normalizeMaxFiresExtinguishedByWave(
        loadedData.meta.maxFiresExtinguishedByWave
      );
    }
    if (loadedData.meta.maxVortexesExtinguishedByWave) {
      gameState.meta.maxVortexesExtinguishedByWave = normalizeMaxVortexesExtinguishedByWave(
        loadedData.meta.maxVortexesExtinguishedByWave
      );
    }
  }

  if (typeof window !== 'undefined' && typeof window.updateFpsCounterVisibility === 'function') {
    window.updateFpsCounterVisibility();
  }

  gameState.runStats = RunStatsTracker.hydrate(gameState, loadedData.runStats || null);
  restoreRunMoments(gameState, loadedData.runMoments);
  if (gameState.wave.currentGroup >= survivalGroup) {
    gameState.runStats?.recordReachedWaveGroup30?.();
    gameState.runStats?.syncWaveGroup30SurvivalSeconds?.(gameState.wave.survivalElapsed);
  }

  if (isFinalSurvivalBossWaveGroup(gameState)) {
    gameState.survivalHeroSystem?.restoreAfterLoad?.(loadedData.survivalHero);
  } else {
    gameState.survivalHeroSystem?.destroy?.();
  }

  if (typeof loadedData.totalFiresExtinguished === 'number') {
    gameState.totalFiresExtinguished = Math.max(0, Math.floor(loadedData.totalFiresExtinguished));
  } else {
    gameState.totalFiresExtinguished = getTotalRunFiresExtinguished(gameState);
  }

  gameState.gameOver = false;

  gameState.waveRewindSnapshot =
    loadedData.waveRewindSnapshot && typeof loadedData.waveRewindSnapshot === 'object'
      ? loadedData.waveRewindSnapshot
      : null;

  const townSaveRepaired = applyTownHealthFromSave(gameState, loadedData);
  if (townSaveRepaired) {
    gameState._townSaveRepairedOnLoad = true;
  }
  
  // Restore grid (fires) - clear first. Seals are reapplied after fires so a
  // leftover in-memory Sixagon cannot block igniteHex during this pass.
  if (gameState.sixagonSystem) gameState.sixagonSystem.clearAll();
  gameState.gridSystem.reset();
  if (loadedData.grid && Array.isArray(loadedData.grid)) {
    loadedData.grid.forEach(hexData => {
      // Restore spawn-vs-spread origin so grove no-spread bonus stays accurate after load
      gameState.fireSystem.igniteHex(
        hexData.q,
        hexData.r,
        hexData.fireType,
        !!hexData.fireIgnitedBySpawn,
        false,
        { skipGroveSeal: true },
      );
      // Restore fire progress
      gameState.gridSystem.setHex(hexData.q, hexData.r, {
        burnDuration: hexData.burnDuration,
        extinguishProgress: hexData.extinguishProgress,
        maxExtinguishTime: hexData.maxExtinguishTime,
        fireIgnitedBySpawn: !!hexData.fireIgnitedBySpawn,
      });
    });
  }

  if (gameState.sixagonSystem && Array.isArray(loadedData.sixagons)) {
    loadedData.sixagons.forEach((row) => {
      if (row == null || row.q == null || row.r == null) return;
      gameState.sixagonSystem.restore(row.q, row.r);
    });
  }
  seedLegacyItemReveals(gameState);

  gameState.hexalonSampleSystem?.restoreState?.(loadedData.hexalonSampleState);
  if (gameState.hexalonSampleSystem && !areHexalonSamplesUnlocked(gameState)) {
    gameState.hexalonSampleSystem.clearAllItems?.();
    if (gameState.wave) {
      gameState.wave.hexalonSamplesThisGroup = 0;
      gameState.wave.hexalonSampleCollectedThisWave = false;
    }
  }

  // Dungeon entrances before paths/spawners/dig sites — they own their hex until flooded or the group ends.
  // Vacate leftover ambient flags on the target hex so restore can succeed over a prior in-memory map;
  // path/spawner/dig restore afterward yields to the entrance.
  const survivalGroupForDungeons = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP) || 30));
  const dungeonsDisabledThisGroup = Math.max(1, Math.floor(Number(gameState.wave?.currentGroup) || 0)) >= survivalGroupForDungeons;
  if (gameState.dungeonEntranceSystem) {
    gameState.dungeonEntranceSystem.clearAllItems();
    if (!dungeonsDisabledThisGroup && Array.isArray(loadedData.dungeonEntrances)) {
      loadedData.dungeonEntrances.forEach((row) => {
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

    if (!dungeonsDisabledThisGroup) {
      const restoredSpawns = [];
      const restoredStaggered = [];
      const midWaveRaw = loadedData.dungeonMidWaveSpawns;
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
      if (delayedList.length === 0 && restoredStaggered.length === 0) {
        const legacyRemaining = Number(loadedData.dungeonMidWaveSpawnRemainingSec);
        if (Number.isFinite(legacyRemaining) && legacyRemaining > 0) {
          restoredSpawns.push({ remainingSec: legacyRemaining, count: 2 });
        }
      }
      gameState.dungeonEntranceSystem.pendingMidWaveSpawns = restoredSpawns;
      gameState.dungeonEntranceSystem.pendingStaggeredSpawns = restoredStaggered;

      // Opening-of-group fallback: placement on wave 1 with no entrance and no queue → spawn one.
      const wig = Math.max(
        1,
        Math.floor(
          Number(loadedData.wave?.waveInGroup || gameState.waveSystem?.waveInGroup) || 1
        )
      );
      if (
        !gameState.tutorialMode &&
        !gameState.dungeonEntranceSystem.getActiveItem() &&
        !gameState.dungeonEntranceSystem.hasPendingMidWaveSpawns() &&
        !loadedData.wave?.isActive &&
        wig === 1
      ) {
        const wg =
          loadedData.wave?.currentGroup ||
          gameState.waveSystem?.currentWaveGroup ||
          1;
        gameState.dungeonEntranceSystem.ensureDungeonForWave(wg, {
          skipSpawnBounce: true,
        });
      }
    }
  }
  
  // Restore paths (use saved paths if available, otherwise generate new ones).
  // Path tiles stay paths even when a dungeon entrance is sitting on them.
  if (loadedData.paths && Array.isArray(loadedData.paths) && loadedData.paths.length > 0) {
    // Restore saved paths
    gameState.pathSystem.currentPaths = loadedData.paths;
    gameState.gridSystem.setPathHexes(loadedData.paths);
  } else {
    // Fallback: generate paths if not saved (for backwards compatibility)
    gameState.pathSystem.generatePaths(gameState.wave.number);
  }
  
  // Restore fire progression: if we're waiting on group-complete Collect, stay on the completed group's index
  // (matches paths/spawners on disk). After Collect, pending is cleared and setWaveGroup(next) runs in applyPendingGroupTransition.
  if (gameState.fireSystem && gameState.fireSystem.setWaveGroup) {
    const pending = gameState.waveSystem?.pendingGroupTransition;
    if (pending != null && pending.waveGroup != null) {
      const nextG = Math.max(1, Math.floor(Number(pending.waveGroup)));
      gameState.fireSystem.setWaveGroup(Math.max(1, nextG - 1));
    } else if (loadedData.wave.currentGroup) {
      gameState.fireSystem.setWaveGroup(loadedData.wave.currentGroup);
    }
  }
  
  // Restore fire spawners (after paths + dungeon so regen yields to entrance hexes)
  if (gameState.fireSpawnerSystem) {
    if (loadedData.fireSpawners && Array.isArray(loadedData.fireSpawners) && loadedData.fireSpawners.length > 0) {
      // Restore saved spawners exactly as they were (skip hexes owned by a dungeon entrance)
      gameState.fireSpawnerSystem.clearSpawners();
      const restoredSpawners = [];
      loadedData.fireSpawners.forEach(spawnerData => {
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
    } else {
      // No saved spawners (old save file) - regenerate based on effective map group
      let waveGroup = loadedData.wave.currentGroup;
      const pend = loadedData.wave.pendingGroupTransition;
      if (pend != null && pend.waveGroup != null) {
        waveGroup = Math.max(1, Math.floor(Number(pend.waveGroup)) - 1);
      }
      if (!waveGroup && gameState.waveSystem) {
        const wavesPerGroup = gameState.waveSystem.wavesPerGroup || 5;
        waveGroup = Math.ceil((loadedData.wave.number || 1) / wavesPerGroup);
      }
      if (waveGroup) {
        gameState.fireSpawnerSystem.generateSpawners(waveGroup);
      }
    }
  }

  gameState.suppressRunStatsHooks = true;

  // Restore suppression bombs
  if (gameState.suppressionBombSystem && loadedData.suppressionBombs && Array.isArray(loadedData.suppressionBombs)) {
    // Clear existing bombs first
    const existingBombs = gameState.suppressionBombSystem.getAllSuppressionBombs();
    existingBombs.forEach(bomb => {
      gameState.suppressionBombSystem.removeSuppressionBomb(bomb.id);
    });
    
    // Place saved bombs
    loadedData.suppressionBombs.forEach(bombData => {
      const norm = normalizeSuppressionBombStoredUses(
        bombData.level,
        bombData.totalUses,
        bombData.usesRemaining
      );
      gameState.suppressionBombSystem.placeSuppressionBomb(bombData.q, bombData.r, norm.level, {
        totalUses: norm.totalUses,
        usesRemaining: norm.usesRemaining,
        skipReflectHint: true,
      });
    });
  }
  
  // Restore water tanks
  if (gameState.waterTankSystem && loadedData.waterTanks && Array.isArray(loadedData.waterTanks)) {
    // Clear existing tanks first
    gameState.waterTankSystem.clearAllWaterTanks();
    
    // Place saved tanks
    loadedData.waterTanks.forEach(tankData => {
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
  
  gameState.suppressRunStatsHooks = false;
  
  // Restore temp power-up items
  if (gameState.tempPowerUpItemSystem && loadedData.tempPowerUpItems && Array.isArray(loadedData.tempPowerUpItems)) {
    // Clear existing items first
    gameState.tempPowerUpItemSystem.clearAllItems();
    
    // Spawn saved items
    loadedData.tempPowerUpItems.forEach(itemData => {
      let powerUpId = itemData.powerUpId;
      if (powerUpId === 'spread_resistance') powerUpId = 'water_tanks';
      const itemId = gameState.tempPowerUpItemSystem.spawnTempPowerUpItem(itemData.q, itemData.r, powerUpId, {
        grantPermanent: !!itemData.grantPermanent,
        fromMystery: !!itemData.spawnedFromMystery,
        skipSpawnBounce: true,
      });
      if (itemId && itemData.health !== undefined) {
        const item = gameState.tempPowerUpItemSystem.getItem(itemId);
        if (item) {
          item.health = itemData.health;
          item.maxHealth = itemData.maxHealth || item.health;
        }
      }
    });
  }
  
  // Restore mystery boxes (always clear first so legacy saves and in-session loads don't leave stale boxes)
  if (gameState.mysteryItemSystem) {
    gameState.mysteryItemSystem.clearAllItems();
    if (Array.isArray(loadedData.mysteryItems)) {
      loadedData.mysteryItems.forEach((row) => {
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
    if (Array.isArray(loadedData.burningVaults)) {
      loadedData.burningVaults.forEach((row) => {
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
    // Vortexes are wave-only — never restore into placement / between-wave state
    if (loadedData.wave?.isActive && Array.isArray(loadedData.vortexes)) {
      loadedData.vortexes.forEach((row) => {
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
            if (row.sixagonJumpPending && typeof row.sixagonJumpPending === 'object') {
              item.sixagonJumpPending = {
                intendedPathPosition: Math.max(
                  0,
                  Math.floor(Number(row.sixagonJumpPending.intendedPathPosition) || 0)
                ),
                blockedAtSec: Math.max(0, Number(row.sixagonJumpPending.blockedAtSec) || 0),
              };
            }
          }
        }
      });
    }
    restoreVortexWaveTracking(gameState, loadedData);
    restoreFireWaveTracking(gameState, loadedData);
    if (gameState.wave && gameState.wave.vortexesExtinguishedCount == null) {
      const restored = gameState.vortexSystem.getTotalVortexesExtinguishedThisWave?.() || 0;
      if (restored > 0) gameState.wave.vortexesExtinguishedCount = restored;
    }
  }

  if (gameState.artifactSystem) {
    gameState.artifactSystem.clearAllItems();
    if (Array.isArray(loadedData.artifacts)) {
      loadedData.artifacts.forEach((row) => {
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
  
  // Restore currency / bonus map items (currency, XP, tokens, etc. from mystery clusters)
  if (gameState.currencyItemSystem) {
    gameState.currencyItemSystem.clearAllItems();
    if (Array.isArray(loadedData.currencyItems)) {
      loadedData.currencyItems.forEach((row) => {
        if (row == null || row.q == null || row.r == null) return;
        const rawType = row.itemType != null ? String(row.itemType) : 'currency';
        const itemType = rawType === 'money' ? 'currency' : rawType;
        const value =
          itemType === 'currency' || itemType === 'xp'
            ? (row.value != null && Number.isFinite(Number(row.value)) ? Number(row.value) : 1)
            : itemType === 'shield' || itemType === 'suppression_bomb' || itemType === 'supercharger' || itemType === 'upgrade_plans'
              ? (row.value != null && Number.isFinite(Number(row.value)) ? Number(row.value) : 1)
              : 1;
        const fromMystery = !!row.spawnedFromMystery;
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
        const spawnedId = gameState.currencyItemSystem.spawnCurrencyItem(row.q, row.r, itemType, value, fromMystery, spawnOpts);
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

  // Dig sites last (v2 saves: digSites array, possibly empty — never random-regenerate that case).
  // After grid, paths, spawners, towers, and ambient items so restore is not blocked by fire/occupancy.
  if (gameState.digSiteSystem) {
    if (Array.isArray(loadedData.digSites)) {
      restoreDigSitesFromSave(gameState, loadedData.digSites);
    } else {
      // Legacy save without digSites key — approximate prior waves with one random generation
      gameState.digSiteSystem.clearAllDigSites();
      let waveGroup = loadedData.wave.currentGroup;
      if (!waveGroup && gameState.waveSystem) {
        const wavesPerGroup = gameState.waveSystem.wavesPerGroup || 5;
        waveGroup = Math.ceil((loadedData.wave.number || 1) / wavesPerGroup);
      }
      if (waveGroup) {
        gameState.digSiteSystem.generateDigSites(waveGroup);
      }
      if (!gameState.tutorialMode) {
        let mapWaveGroup =
          gameState.waveSystem?.currentWaveGroup ||
          loadedData.wave?.currentGroup;
        if (!mapWaveGroup) {
          const wavesPerGroup = gameState.waveSystem?.wavesPerGroup || CONFIG.WAVES_PER_GROUP || 5;
          mapWaveGroup = Math.ceil((loadedData.wave?.number || 1) / wavesPerGroup);
        }
        gameState.digSiteSystem.ensureDigSitePresent(mapWaveGroup, { skipSpawnBounce: true });
      }
    }
  }

  // Towers after map entities so fire/occupancy during load does not drop saved placements.
  if (loadedData.towers && Array.isArray(loadedData.towers)) {
    restoreTowersFromSave(gameState, loadedData.towers);
  }
  
  // Update UI
  if (window.updateUI) {
    window.updateUI();
  }
  if (window.updateInventory) {
    window.updateInventory();
  }
  
  // Update power-up panels to show loaded power-ups
  if (window.updatePowerUpPanel) {
    window.updatePowerUpPanel();
  }
  if (window.updateTempPowerUpPanel) {
    window.updateTempPowerUpPanel();
  }
  if (window.updateBottomEdgePowerUps) {
    window.updateBottomEdgePowerUps();
  }
  if (window.updateInventoryBadge) {
    window.updateInventoryBadge();
  }

  gameState.towerSystem?.refreshAllTowerAffectedHexes?.();
  gameState.towerSystem?.refreshAllTowerMaxHealth?.();

  if (gameState.wave?.isActive) {
    const restoredBossClock = gameState.bossSystem?.restorePatternState?.(loadedData.bossPatternClock) === true;
    if (!restoredBossClock) {
      gameState.bossSystem?.adoptClocksFromWaveElapsed?.();
    }
    gameState.heroAbilitySystem?.restoreState?.(loadedData.heroAbilityClock ?? null);
  } else {
    gameState.bossSystem?.resetBossWaveForLoadOrRetry?.();
    gameState.heroAbilitySystem?.resetForLoadOrRetry?.();
  }

  if (gameState._townSaveRepairedOnLoad) {
    void saveGame(gameState, null);
    delete gameState._townSaveRepairedOnLoad;
  }

  if (gameState._dungeonEntrancesStrippedOnLoad) {
    void saveGame(gameState, null);
    delete gameState._dungeonEntrancesStrippedOnLoad;
  }

  // Mid-wave saves stay paused until the player clicks Resume.
  // loadedWithActiveWave blocks splash-close and tool auto-resume (repair, etc.) until then.
  gameState.loadedWithActiveWave = !!loadedData.wave?.isActive;
  if (gameState.loadedWithActiveWave) {
    gameState.isPaused = true;
    gameState.pauseStartTime = Date.now();
    if (typeof window !== 'undefined' && window.gameLoop?.pause) {
      window.gameLoop.pause();
    }
  } else {
    gameState.loadedWithActiveWave = false;
  }
}

