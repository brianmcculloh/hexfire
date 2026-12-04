// Run statistics: detailed per-run metrics for future UI / history (saved with game).

import { CONFIG } from '../config.js';
import { setLocalStorageItemWithRetry } from '../utils/localStorageQuota.js';
import { achievementEvents } from './achievementSystem.js';
import { emptyWaveStarTracking, normalizeStarsByWave, sumStarsEarned, countPerfectWaves } from './starSystem.js';

const HISTORY_KEY = 'hexfire_run_stats_history_v1';
const HISTORY_MAX = 15;
/** Older archives kept only this many rows of each event list. */
const HISTORY_DETAIL_ARRAY_CAP = 30;

/**
 * Whole-run shop totals by wave group and item. Much smaller than one row per purchase.
 * @param {Array<object>|null|undefined} purchases
 */
function summarizeShopPurchases(purchases) {
  if (!Array.isArray(purchases) || purchases.length === 0) return [];
  const map = new Map();
  for (const p of purchases) {
    if (!p || typeof p !== 'object') continue;
    const waveGroup = Math.max(1, Math.floor(Number(p.waveGroup)) || 1);
    const category = p.category ? String(p.category) : '';
    const towerType = p.towerType ? String(p.towerType) : '';
    const levelNum = Math.floor(Number(p.level));
    const level = p.level != null && p.level !== '' && Number.isFinite(levelNum) ? levelNum : null;
    const powerUpId = p.powerUpId ? String(p.powerUpId) : '';
    const key = `${waveGroup}|${category}|${towerType}|${level ?? ''}|${powerUpId}`;
    let row = map.get(key);
    if (!row) {
      row = {
        waveGroup,
        category,
        towerType: towerType || null,
        level,
        powerUpId: powerUpId || null,
        count: 0,
        currency: 0,
      };
      map.set(key, row);
    }
    row.count += 1;
    row.currency += Math.max(0, Math.round(Number(p.currency)) || 0);
  }
  return [...map.values()].sort((a, b) => {
    if (a.waveGroup !== b.waveGroup) return a.waveGroup - b.waveGroup;
    return String(a.category).localeCompare(String(b.category))
      || String(a.towerType || '').localeCompare(String(b.towerType || ''))
      || (a.level || 0) - (b.level || 0);
  });
}

/**
 * One fire count per completed wave, plus any extinguishes on the wave that was still
 * in progress when the run ended (those live on {@link firesExtinguishedByWaveGroup}).
 * @param {object} data
 */
function buildFiresByWave(data) {
  const per = Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);
  /** @type {Array<{ wave: number, waveGroup: number, waveInGroup: number, fires: number }>} */
  const rows = [];
  const summedByGroup = {};
  for (const row of Array.isArray(data?.groveDamageByWave) ? data.groveDamageByWave : []) {
    if (!row) continue;
    const waveGroup = Math.max(1, Math.floor(Number(row.waveGroup)) || 1);
    const waveInGroup = Math.max(1, Math.min(per, Math.floor(Number(row.waveInGroup)) || 1));
    const fires = Math.max(0, Math.floor(Number(row.firesExtinguished)) || 0);
    const wave = Math.max(1, Math.floor(Number(row.wave)) || ((waveGroup - 1) * per + waveInGroup));
    const existing = rows.find((r) => r.waveGroup === waveGroup && r.waveInGroup === waveInGroup);
    if (existing) existing.fires += fires;
    else rows.push({ wave, waveGroup, waveInGroup, fires });
    summedByGroup[waveGroup] = (summedByGroup[waveGroup] || 0) + fires;
  }
  const byGroup = data?.firesExtinguishedByWaveGroup;
  if (byGroup && typeof byGroup === 'object') {
    for (const [key, raw] of Object.entries(byGroup)) {
      const waveGroup = Math.max(0, Math.floor(Number(key)) || 0);
      if (!waveGroup) continue;
      const total = Math.max(0, Math.floor(Number(raw)) || 0);
      const extra = total - (summedByGroup[waveGroup] || 0);
      if (extra <= 0) continue;
      const inGroup = rows.filter((r) => r.waveGroup === waveGroup);
      const last = inGroup.length ? inGroup[inGroup.length - 1] : null;
      const nextInGroup = last ? last.waveInGroup + 1 : 1;
      if (last && nextInGroup > per) {
        last.fires += extra;
      } else {
        const waveInGroup = Math.max(1, Math.min(per, nextInGroup));
        rows.push({
          wave: (waveGroup - 1) * per + waveInGroup,
          waveGroup,
          waveInGroup,
          fires: extra,
        });
      }
    }
  }
  rows.sort((a, b) => a.wave - b.wave || a.waveInGroup - b.waveInGroup);
  return rows;
}

/** Damage only — fire counts live on {@link buildFiresByWave}. */
function compactGroveDamageByWave(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => ({
    wave: row?.wave ?? null,
    waveGroup: row?.waveGroup ?? null,
    waveInGroup: row?.waveInGroup ?? null,
    damage: typeof row?.damage === 'number' ? row.damage : 0,
  }));
}

function compactTowerShopPurchases(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => ({
    towerType: row?.towerType ?? null,
    wave: row?.wave ?? null,
    waveGroup: row?.waveGroup ?? null,
    waveInGroup: row?.waveInGroup ?? null,
    runStatsInstanceId: row?.runStatsInstanceId ?? null,
  }));
}

/**
 * Small stats snapshot for run history UI — not a full {@link RunStatsTracker#toJSON}.
 * Keeps whole-run totals that the history screen shows. Placement, upgrade, destruction,
 * tower-damage, and dig-site logs stay on the live save only.
 * @param {object|null|undefined} data
 * @returns {object|null}
 */
function compactStatsForHistory(data) {
  if (!data || typeof data !== 'object') return null;
  const live = data.runId != null;

  let firesByWave;
  let firesByWaveComplete;
  if (Array.isArray(data.firesByWave)) {
    firesByWave = data.firesByWave;
    firesByWaveComplete = data.firesByWaveComplete !== false;
  } else if (live) {
    firesByWave = buildFiresByWave(data);
    firesByWaveComplete = true;
  } else {
    firesByWave = buildFiresByWave(data);
    const waves = Math.max(0, Math.floor(Number(data.wavesCompleted)) || 0);
    const groveLen = Array.isArray(data.groveDamageByWave) ? data.groveDamageByWave.length : 0;
    firesByWaveComplete = groveLen >= waves;
  }

  let shopPurchaseSummary;
  let shopPurchaseSummaryComplete;
  if (Array.isArray(data.shopPurchaseSummary)) {
    shopPurchaseSummary = data.shopPurchaseSummary;
    shopPurchaseSummaryComplete = data.shopPurchaseSummaryComplete !== false;
  } else if (live) {
    shopPurchaseSummary = summarizeShopPurchases(data.shopPurchases);
    shopPurchaseSummaryComplete = true;
  } else {
    const raw = Array.isArray(data.shopPurchases) ? data.shopPurchases : [];
    shopPurchaseSummary = summarizeShopPurchases(raw);
    shopPurchaseSummaryComplete = raw.length < HISTORY_DETAIL_ARRAY_CAP;
  }

  let groveDamageByWave;
  let groveDamageComplete;
  if (data.groveDamageComplete === true && Array.isArray(data.groveDamageByWave)) {
    groveDamageByWave = data.groveDamageByWave;
    groveDamageComplete = true;
  } else if (live) {
    groveDamageByWave = compactGroveDamageByWave(data.groveDamageByWave);
    groveDamageComplete = true;
  } else {
    const raw = Array.isArray(data.groveDamageByWave) ? data.groveDamageByWave : [];
    groveDamageByWave = compactGroveDamageByWave(raw);
    const waves = Math.max(0, Math.floor(Number(data.wavesCompleted)) || 0);
    groveDamageComplete = raw.length >= waves;
  }

  let towerShopPurchases;
  let towerShopPurchasesComplete;
  if (data.towerShopPurchasesComplete === true && Array.isArray(data.towerShopPurchases)) {
    towerShopPurchases = data.towerShopPurchases;
    towerShopPurchasesComplete = true;
  } else if (live) {
    towerShopPurchases = compactTowerShopPurchases(data.towerShopPurchases);
    towerShopPurchasesComplete = true;
  } else {
    const raw = Array.isArray(data.towerShopPurchases) ? data.towerShopPurchases : [];
    towerShopPurchases = compactTowerShopPurchases(raw);
    towerShopPurchasesComplete = raw.length < HISTORY_DETAIL_ARRAY_CAP;
  }

  return {
    wavesCompleted: data.wavesCompleted,
    waveGroupsCompleted: data.waveGroupsCompleted,
    reachedWaveGroup30: data.reachedWaveGroup30,
    waveGroup30SurvivalSeconds: data.waveGroup30SurvivalSeconds,
    campaignVictory: data.campaignVictory,
    scenariosCompleted: data.scenariosCompleted,
    currencySpentTotal: data.currencySpentTotal,
    townHealthUpgradesPurchased: data.townHealthUpgradesPurchased,
    upgradePlansUsed: data.upgradePlansUsed,
    upgradePlansFromShop: data.upgradePlansFromShop,
    upgradePlansFromDigOrGroup: data.upgradePlansFromDigOrGroup,
    upgradePlansFromMapDrops: data.upgradePlansFromMapDrops,
    movementTokensUsed: data.movementTokensUsed,
    movementTokensFromShop: data.movementTokensFromShop,
    movementTokensFromDig: data.movementTokensFromDig,
    movementTokensFromMapDrops: data.movementTokensFromMapDrops,
    towerRotations: data.towerRotations,
    movementTokenRepositions: data.movementTokenRepositions,
    suppressionBombsDetonated: data.suppressionBombsDetonated,
    waterTanksCollected: data.waterTanksCollected,
    waterTanksLostToFire: data.waterTanksLostToFire,
    firesExtinguishedByType: data.firesExtinguishedByType,
    firesByWave,
    firesByWaveComplete,
    powerUpsPurchased: data.powerUpsPurchased,
    shopPurchaseSummary,
    shopPurchaseSummaryComplete,
    towerShopPurchases,
    towerShopPurchasesComplete,
    groveDamageByWave,
    groveDamageComplete,
    combosByTier: data.combosByTier,
    comboXpTotal: data.comboXpTotal,
    highestComboHexCount: data.highestComboHexCount,
    highestComboTierId: data.highestComboTierId,
    vortexCombosByTier: data.vortexCombosByTier,
    vortexComboXpTotal: data.vortexComboXpTotal,
    highestVortexComboCount: data.highestVortexComboCount,
    highestVortexComboTierId: data.highestVortexComboTierId,
    debugModeUsed: !!data.debugModeUsed,
    loadedAfterDeath: !!data.loadedAfterDeath,
    starsByWave: normalizeStarsByWave(data.starsByWave),
    starsEarned: sumStarsEarned(data.starsByWave),
    perfectWaves: countPerfectWaves(data.starsByWave),
    playerLevel: positiveIntOrNull(data.playerLevel),
    xpGained: nonNegativeIntOrNull(data.xpGained),
  };
}

function positiveIntOrNull(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function nonNegativeIntOrNull(value) {
  if (value == null || value === '') return null;
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Level and XP at the moment a run is archived. XP resets each run, so the total is XP gained. */
function snapshotPlayerProgress(tracker, meta = {}) {
  const player = tracker?.gameState?.player;
  return {
    playerLevel: positiveIntOrNull(meta.playerLevel ?? player?.level ?? tracker?.data?.playerLevel),
    xpGained: nonNegativeIntOrNull(meta.xpGained ?? player?.xp ?? tracker?.data?.xpGained),
  };
}

function emptyCombosByTier() {
  return {
    giant: 0,
    monster: 0,
    ludicrous: 0,
    god: 0,
  };
}

function emptyVortexCombosByTier() {
  return {
    nice: 0,
    super: 0,
    mega: 0,
    ultra: 0,
    monster: 0,
    ludicrous: 0,
    god: 0,
  };
}

function emptyFireByType() {
  return {
    cinder: 0,
    flame: 0,
    blaze: 0,
    firestorm: 0,
    inferno: 0,
    cataclysm: 0,
    blackfyre: 0,
  };
}

function emptyData() {
  return {
    version: 1,
    runId: null,
    runStartedAt: null,
    nextTowerInstanceId: 1,
    /** @type {Record<string, number>} */
    firesExtinguishedByType: emptyFireByType(),
    /** @type {Record<number, number>} Per wave group (1-based), updated as fires are extinguished */
    firesExtinguishedByWaveGroup: {},
    /** Run-wide fire count after last flushed wave (for per-wave deltas) */
    lastRunTotalFiresExtinguished: 0,
    /** Cumulative tower + shield damage from fire this wave (flushed in completeWave) */
    towerDamageThisWave: 0,
    groveDamageByWave: [],
    towerDamageByWave: [],
    towerShopPurchases: [],
    towerPlacements: [],
    towerInventoryUpgrades: [],
    towerMapUpgrades: [],
    towersDestroyed: [],
    towerRotations: 0,
    movementTokenRepositions: 0,
    shopPurchases: [],
    itemsPlacedOnMap: [],
    mapItemCollections: [],
    waterTanksCollected: 0,
    waterTanksLostToFire: 0,
    suppressionBombsDetonated: 0,
    digSiteSpawns: [],
    digSiteDamageById: {},
    digSiteOutcomes: [],
    upgradePlansFromShop: 0,
    upgradePlansUsed: 0,
    upgradePlansFromDigOrGroup: 0,
    upgradePlansFromMapDrops: 0,
    movementTokensFromShop: 0,
    movementTokensUsed: 0,
    movementTokensFromDig: 0,
    movementTokensFromMapDrops: 0,
    powerUpsPurchased: {},
    townHealthUpgradesPurchased: 0,
    currencySpentTotal: 0,
    wavesCompleted: 0,
    waveGroupsCompleted: 0,
    scenariosCompleted: 0,
    campaignVictory: false,
    reachedWaveGroup30: false,
    waveGroup30SurvivalSeconds: null,
    /** @type {Record<string, number>} Count of each combo tier achieved this run */
    combosByTier: emptyCombosByTier(),
    /** Total boosted combo XP earned this run */
    comboXpTotal: 0,
    /** Largest contiguous combo (hex count) achieved this run */
    highestComboHexCount: 0,
    /** Tier id for {@link highestComboHexCount} (giant, monster, ludicrous, god) */
    highestComboTierId: null,
    /** @type {Array<{ tierId: string, text: string, hexCount: number, xp: number, baseXp: number, wave: number, waveGroup: number, waveInGroup: number, at: number }>} */
    comboEvents: [],
    /** @type {Record<string, number>} Count of each vortex combo tier achieved this run */
    vortexCombosByTier: emptyVortexCombosByTier(),
    /** Total boosted vortex combo XP earned this run */
    vortexComboXpTotal: 0,
    /** Largest vortex combo (count) achieved this run */
    highestVortexComboCount: 0,
    /** Tier id for {@link highestVortexComboCount} */
    highestVortexComboTierId: null,
    /** @type {Array<{ tierId: string, text: string, count: number, xp: number, baseXp: number, wave: number, waveGroup: number, waveInGroup: number, at: number }>} */
    vortexComboEvents: [],
    /** True if debugging was on at any point during this run (sticky). */
    debugModeUsed: false,
    /** True if this run was continued from a save after a previous death (sticky). */
    loadedAfterDeath: false,
    /** @type {Array<{ wave: number, waveGroup: number, waveInGroup: number, stars: number, perfect: boolean, criteria?: object }>} */
    starsByWave: [],
    /** Live per-wave counters used to score stars (reset at wave start; persisted mid-wave). */
    waveStarTracking: emptyWaveStarTracking(),
  };
}

function normalizeFireType(fireType) {
  if (!fireType || fireType === 'none') return null;
  const key = String(fireType).toLowerCase();
  return emptyFireByType()[key] !== undefined ? key : null;
}

export class RunStatsTracker {
  /**
   * @param {Object} gameState
   */
  constructor(gameState) {
    this.gameState = gameState;
    this.beginNewRun();
  }

  beginNewRun() {
    this.data = emptyData();
    this.data.runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    this.data.runStartedAt = Date.now();
    this.data.lastRunTotalFiresExtinguished = 0;
    this.noteDebugModeIfOn();
  }

  /** Sticky: once debugging is used, the run stays flagged even if it is turned off. */
  markDebugModeUsed() {
    if (this.data) this.data.debugModeUsed = true;
  }

  noteDebugModeIfOn() {
    if (CONFIG.DEBUG_MODE) this.markDebugModeUsed();
  }

  getCtx() {
    const gs = this.gameState;
    const w = gs?.wave || {};
    const ws = gs?.waveSystem;
    return {
      wave: typeof w.number === 'number' ? w.number : 1,
      waveGroup: ws?.currentWaveGroup ?? w.currentGroup ?? 1,
      waveInGroup: ws?.waveInGroup ?? w.waveInGroup ?? 1,
    };
  }

  allocateTowerInstanceId() {
    const id = this.data.nextTowerInstanceId++;
    return id;
  }

  recordFireExtinguished(fireType) {
    const g = Math.max(1, Math.floor(Number(this.getCtx().waveGroup)) || 1);
    if (!this.data.firesExtinguishedByWaveGroup) this.data.firesExtinguishedByWaveGroup = {};
    this.data.firesExtinguishedByWaveGroup[g] = (this.data.firesExtinguishedByWaveGroup[g] || 0) + 1;
    achievementEvents.fireExtinguished(this.gameState);
    const key = normalizeFireType(fireType);
    if (!key) return;
    this.data.firesExtinguishedByType[key] = (this.data.firesExtinguishedByType[key] || 0) + 1;
  }

  /**
   * Record a contiguous fire combo achieved during the run.
   * @param {string} tierId - Combo tier id from {@link CONFIG.COMBO_TIERS}
   * @param {string} text - Combo phrase
   * @param {number} hexCount - Contiguous hexes in the combo
   * @param {number} xpAwarded - Boosted XP granted
   * @param {number} baseXp - Tier baseline after wave-group scaling, before XP power-up boosts
   */
  recordCombo(tierId, text, hexCount, xpAwarded, baseXp) {
    const id = String(tierId || 'unknown').toLowerCase();
    if (!this.data.combosByTier) this.data.combosByTier = emptyCombosByTier();
    if (this.data.combosByTier[id] === undefined) this.data.combosByTier[id] = 0;
    this.data.combosByTier[id] += 1;
    const hex = Math.max(0, Math.floor(Number(hexCount)) || 0);
    if (hex > (this.data.highestComboHexCount || 0)) {
      this.data.highestComboHexCount = hex;
      this.data.highestComboTierId = id;
    }
    achievementEvents.combo(this.gameState, id);
    const xp = Math.max(0, Math.round(Number(xpAwarded)) || 0);
    this.data.comboXpTotal = (this.data.comboXpTotal || 0) + xp;
    const ctx = this.getCtx();
    if (!Array.isArray(this.data.comboEvents)) this.data.comboEvents = [];
    this.data.comboEvents.push({
      tierId: id,
      text: String(text || ''),
      hexCount: hex,
      xp,
      baseXp: Math.max(0, Math.round(Number(baseXp)) || 0),
      wave: ctx.wave,
      waveGroup: ctx.waveGroup,
      waveInGroup: ctx.waveInGroup,
      at: Date.now(),
    });
  }

  /**
   * Record a timed vortex combo achieved during the run.
   * @param {string} tierId - Tier id from {@link CONFIG.VORTEX_COMBO_TIERS}
   * @param {string} text - Combo phrase
   * @param {number} count - Vortexes in the combo chain
   * @param {number} xpAwarded - Boosted XP granted
   * @param {number} baseXp - Tier baseline after wave-group scaling, before XP power-up boosts
   */
  recordVortexCombo(tierId, text, count, xpAwarded, baseXp) {
    const id = String(tierId || 'unknown').toLowerCase();
    if (!this.data.vortexCombosByTier) this.data.vortexCombosByTier = emptyVortexCombosByTier();
    if (this.data.vortexCombosByTier[id] === undefined) this.data.vortexCombosByTier[id] = 0;
    this.data.vortexCombosByTier[id] += 1;
    const n = Math.max(0, Math.floor(Number(count)) || 0);
    if (n > (this.data.highestVortexComboCount || 0)) {
      this.data.highestVortexComboCount = n;
      this.data.highestVortexComboTierId = id;
    }
    achievementEvents.vortexCombo(this.gameState, n);
    const xp = Math.max(0, Math.round(Number(xpAwarded)) || 0);
    this.data.vortexComboXpTotal = (this.data.vortexComboXpTotal || 0) + xp;
    const ctx = this.getCtx();
    if (!Array.isArray(this.data.vortexComboEvents)) this.data.vortexComboEvents = [];
    this.data.vortexComboEvents.push({
      tierId: id,
      text: String(text || ''),
      count: n,
      xp,
      baseXp: Math.max(0, Math.round(Number(baseXp)) || 0),
      wave: ctx.wave,
      waveGroup: ctx.waveGroup,
      waveInGroup: ctx.waveInGroup,
      at: Date.now(),
    });
  }

  resetTowerDamageForNewWave() {
    this.data.towerDamageThisWave = 0;
  }

  resetWaveStarTracking() {
    this.data.waveStarTracking = emptyWaveStarTracking();
  }

  recordWaveStars(row) {
    if (!row) return;
    if (!Array.isArray(this.data.starsByWave)) this.data.starsByWave = [];
    const wave = Math.max(1, Math.floor(Number(row.wave)) || 1);
    const next = {
      wave,
      waveGroup: Math.max(1, Math.floor(Number(row.waveGroup)) || 1),
      waveInGroup: Math.max(1, Math.floor(Number(row.waveInGroup)) || 1),
      stars: Math.max(0, Math.min(3, Math.floor(Number(row.stars)) || 0)),
      perfect: !!row.perfect,
      criteria: row.criteria && typeof row.criteria === 'object' ? { ...row.criteria } : undefined,
    };
    const idx = this.data.starsByWave.findIndex((existing) => existing && existing.wave === wave);
    if (idx >= 0) this.data.starsByWave[idx] = next;
    else this.data.starsByWave.push(next);
    achievementEvents.waveStars(this.gameState, next, this.data.starsByWave);
  }

  recordDungeonFloodedThisWave() {
    if (!this.data.waveStarTracking) this.data.waveStarTracking = emptyWaveStarTracking();
    this.data.waveStarTracking.dungeonsFlooded =
      (Math.max(0, Math.floor(Number(this.data.waveStarTracking.dungeonsFlooded)) || 0)) + 1;
    if (this.gameState?.wave) {
      this.gameState.wave.dungeonsFloodedThisGroup =
        (Math.max(0, Math.floor(Number(this.gameState.wave.dungeonsFloodedThisGroup) || 0)) || 0) + 1;
    }
    achievementEvents.dungeonFlooded(this.gameState, this.data.waveStarTracking.dungeonsFlooded);
  }

  recordVortexExtinguishedThisWave() {
    if (!this.data.waveStarTracking) this.data.waveStarTracking = emptyWaveStarTracking();
    this.data.waveStarTracking.vortexesExtinguished =
      (Math.max(0, Math.floor(Number(this.data.waveStarTracking.vortexesExtinguished)) || 0)) + 1;
  }

  addTowerDamageThisWave(amount) {
    if (!amount || amount <= 0 || Number.isNaN(amount)) return;
    this.data.towerDamageThisWave += amount;
  }

  /**
   * Call at start of completeWave (before wave number increments).
   * @param {number} completedWave
   * @param {number} completedWaveGroup
   * @param {number} completedWaveInGroup
   * @param {number} groveDamage
   * @param {{ firesExtinguished?: number, townBonusCurrency?: number, runTotalFiresExtinguished?: number }} [extras]
   */
  flushWaveSegment(completedWave, completedWaveGroup, completedWaveInGroup, groveDamage, extras = {}) {
    const g = Math.max(0, groveDamage || 0);
    const wavesPerGroup = CONFIG.WAVES_PER_GROUP || 5;
    const prevRunTotal = Math.max(
      0,
      Math.floor(Number(this.data.lastRunTotalFiresExtinguished)) || 0
    );
    const runTotal = Math.max(
      0,
      Math.floor(Number(extras.runTotalFiresExtinguished)) || 0
    );
    const firesFromCounter = Math.max(0, Math.floor(Number(extras.firesExtinguished)) || 0);
    const firesFromRunTotal = Math.max(0, runTotal - prevRunTotal);
    const fires = Math.max(firesFromCounter, firesFromRunTotal);
    this.data.lastRunTotalFiresExtinguished = runTotal;
    const townBonus = Math.max(0, Math.floor(Number(extras.townBonusCurrency)) || 0);
    const groupBonus =
      completedWaveInGroup >= wavesPerGroup
        ? Math.max(0, Math.floor(Number(CONFIG.WAVE_GROUP_BONUS_REWARD)) || 0)
        : 0;
    this.data.groveDamageByWave.push({
      wave: completedWave,
      waveGroup: completedWaveGroup,
      waveInGroup: completedWaveInGroup,
      damage: g,
      firesExtinguished: fires,
      runTotalFiresAtWaveEnd: runTotal,
      townBonusCurrency: townBonus,
      groupBonusCurrency: groupBonus,
    });
    this.data.towerDamageByWave.push({
      wave: completedWave,
      waveGroup: completedWaveGroup,
      waveInGroup: completedWaveInGroup,
      damage: this.data.towerDamageThisWave || 0,
    });
    this.data.wavesCompleted = (this.data.wavesCompleted || 0) + 1;
    achievementEvents.waveCompleted(this.gameState, completedWaveGroup, g);
  }

  recordTowerShopPurchase(entry) {
    this.data.towerShopPurchases.push({
      ...this.getCtx(),
      ...entry,
    });
  }

  recordTowerPlacedOnMap(entry) {
    this.data.towerPlacements.push({
      ...this.getCtx(),
      ...entry,
    });
  }

  recordInventoryTowerUpgraded(towerType, upgradeKind, newLevel, runStatsInstanceId, plansSpent) {
    this.data.towerInventoryUpgrades.push({
      ...this.getCtx(),
      towerType,
      upgradeKind,
      newLevel,
      runStatsInstanceId: runStatsInstanceId ?? null,
      plansSpent: plansSpent ?? 0,
    });
  }

  recordMapTowerUpgraded(towerId, towerType, upgradeKind, newLevel, runStatsInstanceId, plansSpent) {
    this.data.towerMapUpgrades.push({
      ...this.getCtx(),
      towerId,
      towerType,
      upgradeKind,
      newLevel,
      runStatsInstanceId: runStatsInstanceId ?? null,
      plansSpent: plansSpent ?? 0,
    });
  }

  recordTowerDestroyed(entry) {
    this.data.towersDestroyed.push({
      ...this.getCtx(),
      ...entry,
      cause: entry.cause || 'fire',
    });
    if (this.gameState?.wave?.isActive) {
      if (!this.data.waveStarTracking) this.data.waveStarTracking = emptyWaveStarTracking();
      this.data.waveStarTracking.towersDestroyed =
        (Math.max(0, Math.floor(Number(this.data.waveStarTracking.towersDestroyed)) || 0)) + 1;
    }
  }

  recordRotation() {
    this.data.towerRotations++;
  }

  recordMovementTokenUse() {
    this.data.movementTokensUsed++;
    this.data.movementTokenRepositions++;
  }

  recordShopSpend(amount) {
    if (amount > 0) this.data.currencySpentTotal += amount;
  }

  recordShopPurchase(category, detail) {
    this.data.shopPurchases.push({
      ...this.getCtx(),
      category,
      ...detail,
    });
  }

  recordItemPlacedOnMap(kind, detail) {
    this.data.itemsPlacedOnMap.push({
      ...this.getCtx(),
      kind,
      ...detail,
    });
  }

  recordMapItemCollection(kind, detail) {
    this.data.mapItemCollections.push({
      ...this.getCtx(),
      kind,
      ...detail,
    });
  }

  recordWaterTankCollected() {
    this.data.waterTanksCollected++;
  }

  recordWaterTankLostToFire() {
    this.data.waterTanksLostToFire++;
  }

  recordSuppressionBombDetonated() {
    this.data.suppressionBombsDetonated++;
  }

  recordDigSiteSpawn(siteId, siteType, q, r) {
    this.data.digSiteSpawns.push({
      ...this.getCtx(),
      siteId,
      siteType,
      q,
      r,
    });
    if (!this.data.digSiteDamageById[siteId]) this.data.digSiteDamageById[siteId] = 0;
  }

  addDigSiteDamage(siteId, siteType, amount) {
    if (!amount || amount <= 0) return;
    if (!this.data.digSiteDamageById[siteId]) this.data.digSiteDamageById[siteId] = 0;
    this.data.digSiteDamageById[siteId] += amount;
    if (this.gameState?.wave?.isActive) {
      if (!this.data.waveStarTracking) this.data.waveStarTracking = emptyWaveStarTracking();
      this.data.waveStarTracking.digSiteDamage =
        (Math.max(0, Number(this.data.waveStarTracking.digSiteDamage) || 0)) + amount;
    }
  }

  /**
   * Fire damage accumulated on this dig site for the current lifetime (non-destructive).
   * Cleared when the site is destroyed or when {@link recordDigSiteSurvivedGroup} runs.
   */
  getDigSiteDamageTotal(siteId) {
    if (!siteId) return 0;
    return this.data.digSiteDamageById[siteId] || 0;
  }

  recordDigSiteDestroyed(siteId, siteType, q, r) {
    const totalDamage = this.data.digSiteDamageById[siteId] || 0;
    this.data.digSiteOutcomes.push({
      outcome: 'destroyed',
      ...this.getCtx(),
      siteId,
      siteType,
      q,
      r,
      totalFireDamage: totalDamage,
    });
    delete this.data.digSiteDamageById[siteId];
  }

  recordDigSiteSurvivedGroup(siteId, siteType, q, r, completedWaveGroup) {
    const totalDamage = this.data.digSiteDamageById[siteId] || 0;
    this.data.digSiteOutcomes.push({
      outcome: 'protected',
      waveGroup: completedWaveGroup,
      siteId,
      siteType,
      q,
      r,
      totalFireDamage: totalDamage,
    });
    delete this.data.digSiteDamageById[siteId];
  }

  recordUpgradePlanFromShop() {
    this.data.upgradePlansFromShop++;
  }

  recordUpgradePlanFromDigOrGroup() {
    this.data.upgradePlansFromDigOrGroup++;
  }

  recordUpgradePlanFromMapDrop(count = 1) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (n > 0) this.data.upgradePlansFromMapDrops = (this.data.upgradePlansFromMapDrops || 0) + n;
  }

  recordUpgradePlansUsed(count) {
    if (count > 0) this.data.upgradePlansUsed += count;
  }

  recordMovementTokenFromShop() {
    this.data.movementTokensFromShop++;
  }

  recordMovementTokenFromDig() {
    this.data.movementTokensFromDig++;
  }

  recordMovementTokenFromMapDrop() {
    this.data.movementTokensFromMapDrops++;
  }

  recordPowerUpPurchased(powerUpId) {
    if (!powerUpId) return;
    this.data.powerUpsPurchased[powerUpId] = (this.data.powerUpsPurchased[powerUpId] || 0) + 1;
  }

  recordTownHealthUpgrade() {
    this.data.townHealthUpgradesPurchased++;
  }

  recordWaveGroupCompleted() {
    this.data.waveGroupsCompleted++;
  }

  recordReachedWaveGroup30() {
    if (!this.data.reachedWaveGroup30) achievementEvents.reachedLastRealm(this.gameState);
    this.data.reachedWaveGroup30 = true;
    if (this.data.waveGroup30SurvivalSeconds == null) {
      this.data.waveGroup30SurvivalSeconds = 0;
    }
  }

  syncWaveGroup30SurvivalSeconds(seconds) {
    const targetG = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
    const g = Math.max(1, Math.floor(Number(this.getCtx().waveGroup)) || 1);
    if (g < targetG) return;
    this.recordReachedWaveGroup30();
    this.data.waveGroup30SurvivalSeconds = Math.max(0, Number(seconds) || 0);
  }

  finalizeWaveGroup30Outcome(gameState) {
    const targetG = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
    const g = Math.max(
      1,
      Math.floor(Number(gameState?.waveSystem?.currentWaveGroup ?? gameState?.wave?.currentGroup) || 1)
    );
    if (g < targetG) return;
    this.recordReachedWaveGroup30();
    this.data.waveGroup30SurvivalSeconds = Math.max(0, Number(gameState?.wave?.survivalElapsed) || 0);
  }

  recordScenarioCompleted() {
    this.data.scenariosCompleted++;
  }

  recordCampaignVictory() {
    this.data.campaignVictory = true;
    achievementEvents.campaignVictory(this.gameState);
  }

  recordTowerUpgradeConsumedAtPlacement(towerType, upgradeType, level, runStatsInstanceId) {
    this.data.towerInventoryUpgrades.push({
      ...this.getCtx(),
      towerType,
      upgradeKind: upgradeType,
      newLevel: level,
      runStatsInstanceId: runStatsInstanceId ?? null,
      plansSpent: 0,
      atPlacement: true,
    });
  }

  toJSON() {
    this.noteDebugModeIfOn();
    return JSON.parse(JSON.stringify(this.data));
  }

  /**
   * @param {Object} gameState
   * @param {Object|null} json
   */
  static hydrate(gameState, json) {
    const t = new RunStatsTracker(gameState);
    if (json && typeof json === 'object') {
      const merged = { ...emptyData(), ...json };
      merged.firesExtinguishedByType = {
        ...emptyFireByType(),
        ...(json.firesExtinguishedByType || {}),
      };
      merged.digSiteDamageById =
        json.digSiteDamageById && typeof json.digSiteDamageById === 'object'
          ? { ...json.digSiteDamageById }
          : {};
      merged.groveDamageByWave = Array.isArray(json.groveDamageByWave) ? json.groveDamageByWave : [];
      merged.towerDamageByWave = Array.isArray(json.towerDamageByWave) ? json.towerDamageByWave : [];
      merged.towerShopPurchases = Array.isArray(json.towerShopPurchases) ? json.towerShopPurchases : [];
      merged.towerPlacements = Array.isArray(json.towerPlacements) ? json.towerPlacements : [];
      merged.towerInventoryUpgrades = Array.isArray(json.towerInventoryUpgrades) ? json.towerInventoryUpgrades : [];
      merged.towerMapUpgrades = Array.isArray(json.towerMapUpgrades) ? json.towerMapUpgrades : [];
      merged.towersDestroyed = Array.isArray(json.towersDestroyed) ? json.towersDestroyed : [];
      merged.shopPurchases = Array.isArray(json.shopPurchases) ? json.shopPurchases : [];
      merged.itemsPlacedOnMap = Array.isArray(json.itemsPlacedOnMap) ? json.itemsPlacedOnMap : [];
      merged.mapItemCollections = Array.isArray(json.mapItemCollections) ? json.mapItemCollections : [];
      merged.digSiteSpawns = Array.isArray(json.digSiteSpawns) ? json.digSiteSpawns : [];
      merged.digSiteOutcomes = Array.isArray(json.digSiteOutcomes) ? json.digSiteOutcomes : [];
      merged.powerUpsPurchased =
        json.powerUpsPurchased && typeof json.powerUpsPurchased === 'object' ? { ...json.powerUpsPurchased } : {};
      merged.firesExtinguishedByWaveGroup =
        json.firesExtinguishedByWaveGroup && typeof json.firesExtinguishedByWaveGroup === 'object'
          ? { ...json.firesExtinguishedByWaveGroup }
          : {};
      merged.combosByTier = {
        ...emptyCombosByTier(),
        ...(json.combosByTier && typeof json.combosByTier === 'object' ? json.combosByTier : {}),
      };
      merged.comboXpTotal = Math.max(0, Math.round(Number(json.comboXpTotal)) || 0);
      merged.highestComboHexCount = Math.max(
        0,
        Math.floor(Number(json.highestComboHexCount)) || 0
      );
      merged.highestComboTierId =
        json.highestComboTierId != null && String(json.highestComboTierId).length
          ? String(json.highestComboTierId).toLowerCase()
          : null;
      merged.comboEvents = Array.isArray(json.comboEvents) ? json.comboEvents : [];
      if (!merged.highestComboHexCount && merged.comboEvents.length > 0) {
        for (const ev of merged.comboEvents) {
          const h = Math.max(0, Math.floor(Number(ev?.hexCount)) || 0);
          if (h >= merged.highestComboHexCount) {
            merged.highestComboHexCount = h;
            merged.highestComboTierId = ev?.tierId
              ? String(ev.tierId).toLowerCase()
              : merged.highestComboTierId;
          }
        }
      }
      merged.vortexCombosByTier = {
        ...emptyVortexCombosByTier(),
        ...(json.vortexCombosByTier && typeof json.vortexCombosByTier === 'object'
          ? json.vortexCombosByTier
          : {}),
      };
      merged.vortexComboXpTotal = Math.max(0, Math.round(Number(json.vortexComboXpTotal)) || 0);
      merged.highestVortexComboCount = Math.max(
        0,
        Math.floor(Number(json.highestVortexComboCount)) || 0
      );
      merged.highestVortexComboTierId =
        json.highestVortexComboTierId != null && String(json.highestVortexComboTierId).length
          ? String(json.highestVortexComboTierId).toLowerCase()
          : null;
      merged.vortexComboEvents = Array.isArray(json.vortexComboEvents) ? json.vortexComboEvents : [];
      if (!merged.highestVortexComboCount && merged.vortexComboEvents.length > 0) {
        for (const ev of merged.vortexComboEvents) {
          const n = Math.max(0, Math.floor(Number(ev?.count)) || 0);
          if (n >= merged.highestVortexComboCount) {
            merged.highestVortexComboCount = n;
            merged.highestVortexComboTierId = ev?.tierId
              ? String(ev.tierId).toLowerCase()
              : merged.highestVortexComboTierId;
          }
        }
      }
      merged.lastRunTotalFiresExtinguished = Math.max(
        0,
        Math.floor(Number(json.lastRunTotalFiresExtinguished)) || 0
      );
      merged.debugModeUsed = !!(json.debugModeUsed || merged.debugModeUsed);
      merged.loadedAfterDeath = !!(json.loadedAfterDeath || historyContainsRunId(merged.runId));
      merged.starsByWave = normalizeStarsByWave(json.starsByWave);
      merged.waveStarTracking = emptyWaveStarTracking(json.waveStarTracking);
      t.data = merged;
    }
    t.noteDebugModeIfOn();
    return t;
  }
}

/**
 * Append a finished run to local history (browser).
 * @param {RunStatsTracker} tracker
 * @param {Object} meta
 * @param {'game_over'|'victory'|'new_game'} meta.outcome
 */
export function appendRunToHistory(tracker, meta = {}) {
  try {
    tracker?.noteDebugModeIfOn?.();
    const debugModeUsed = !!tracker?.data?.debugModeUsed;
    const runId = tracker?.data?.runId;
    const raw = localStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return;
    const priorIdx = runId ? list.findIndex((e) => e && e.runId === runId) : -1;
    const prior = priorIdx >= 0 ? list[priorIdx] : null;
    if ((meta.outcome || 'unknown') === 'victory' && prior) return;
    if (prior && prior.outcome === 'victory') list.splice(priorIdx, 1);
    const loadedAfterDeath = !!(
      tracker?.data?.loadedAfterDeath ||
      (runId && list.some((e) => e && e.runId === runId && e.outcome !== 'victory'))
    );
    if (loadedAfterDeath && tracker?.data) tracker.data.loadedAfterDeath = true;
    const progress = snapshotPlayerProgress(tracker, meta);
    if (tracker?.data) {
      tracker.data.playerLevel = progress.playerLevel;
      tracker.data.xpGained = progress.xpGained;
    }
    const entry = {
      savedAt: Date.now(),
      outcome: meta.outcome || 'unknown',
      runId,
      loadedAfterDeath,
      summary: {
        wavesCompleted: tracker?.data?.wavesCompleted,
        waveGroupsCompleted: tracker?.data?.waveGroupsCompleted,
        fires: tracker?.data?.firesExtinguishedByType,
        towersDestroyed: tracker?.data?.towersDestroyed?.length,
        finalScore: meta.finalScore,
        finalWave: meta.finalWave,
        finalWaveGroup: Math.max(0, Math.floor(Number(meta.finalWaveGroup)) || 0) || null,
        campaignVictory: !!tracker?.data?.campaignVictory,
        reachedWaveGroup30: !!tracker?.data?.reachedWaveGroup30,
        waveGroup30SurvivalSeconds: tracker?.data?.reachedWaveGroup30
          ? Math.max(0, Number(tracker?.data?.waveGroup30SurvivalSeconds) || 0)
          : null,
        highestComboHexCount: Math.max(0, Math.floor(Number(tracker?.data?.highestComboHexCount)) || 0),
        highestComboTierId: tracker?.data?.highestComboTierId ?? null,
        highestVortexComboCount: Math.max(
          0,
          Math.floor(Number(tracker?.data?.highestVortexComboCount)) || 0
        ),
        highestVortexComboTierId: tracker?.data?.highestVortexComboTierId ?? null,
        debugModeUsed,
        loadedAfterDeath,
        starsEarned: sumStarsEarned(tracker?.data?.starsByWave),
        perfectWaves: countPerfectWaves(tracker?.data?.starsByWave),
        playerLevel: progress.playerLevel,
        xpGained: progress.xpGained,
      },
      stats: compactStatsForHistory(tracker?.data),
    };
    list.push(entry);
    while (list.length > HISTORY_MAX) list.shift();
    const payload = JSON.stringify(list);
    const result = setLocalStorageItemWithRetry(HISTORY_KEY, payload);
    if (!result.ok) {
      while (list.length > 5) list.shift();
      setLocalStorageItemWithRetry(HISTORY_KEY, JSON.stringify(list));
    }
  } catch (e) {
    // ignore quota / privacy mode
  }
}

export function getRunHistoryFromStorage() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function historyContainsRunId(runId) {
  if (!runId) return false;
  return getRunHistoryFromStorage().some(
    (entry) => entry && entry.runId === runId && entry.outcome !== 'victory'
  );
}

/**
 * One-time shrink of bloated run history (legacy entries stored full runStats per run).
 * @returns {number} Bytes freed (approx), or 0
 */
export function migrateRunHistoryStorage() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return 0;
    const before = raw.length;
    const list = JSON.parse(raw);
    if (!Array.isArray(list) || list.length === 0) return 0;

    const aggressive = before > 500_000;
    const migrated = (aggressive ? list.slice(-HISTORY_MAX) : list).map((entry) => ({
      savedAt: entry.savedAt,
      outcome: entry.outcome,
      runId: entry.runId,
      loadedAfterDeath: !!entry.loadedAfterDeath,
      summary: entry.summary || {},
      stats: aggressive ? null : compactStatsForHistory(entry.stats),
    }));

    const next = JSON.stringify(migrated);
    if (next.length >= before * 0.95) return 0;

    const result = setLocalStorageItemWithRetry(HISTORY_KEY, next);
    return result.ok ? Math.max(0, before - next.length) : 0;
  } catch {
    return 0;
  }
}

export function clearRunHistoryFromStorage() {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch (e) {
    // ignore privacy mode failures
  }
}

/**
 * Remove one archived run by its storage index (oldest-first, same order as {@link getRunHistoryFromStorage}).
 * @param {number} index
 * @returns {boolean}
 */
export function deleteRunHistoryEntry(index) {
  try {
    const list = getRunHistoryFromStorage();
    const i = Math.floor(Number(index));
    if (!Number.isInteger(i) || i < 0 || i >= list.length) return false;
    list.splice(i, 1);
    if (list.length === 0) {
      localStorage.removeItem(HISTORY_KEY);
      return true;
    }
    const result = setLocalStorageItemWithRetry(HISTORY_KEY, JSON.stringify(list));
    return !!result?.ok;
  } catch (e) {
    return false;
  }
}

/**
 * Run-wide fire extinguish count (player + natural burnout). Prefer runStats tallies over
 * {@link gameState.totalFiresExtinguished}, which is not persisted in saves and misses burnout.
 * @param {object} [gameState]
 * @returns {number}
 */
export function getTotalRunFiresExtinguished(gameState) {
  const data = gameState?.runStats?.data;
  let best = Math.max(0, Math.floor(Number(gameState?.totalFiresExtinguished)) || 0);
  if (data?.firesExtinguishedByType && typeof data.firesExtinguishedByType === 'object') {
    const byType = Object.values(data.firesExtinguishedByType).reduce(
      (sum, v) => sum + (Math.max(0, Math.floor(Number(v)) || 0)),
      0
    );
    best = Math.max(best, byType);
  }
  const lastRun = Math.max(0, Math.floor(Number(data?.lastRunTotalFiresExtinguished)) || 0);
  return Math.max(best, lastRun);
}

/**
 * Per-map stats for the current run (aggregated from {@link RunStatsTracker} event logs).
 * @param {object|null|undefined} statsData - runStats.data or hydrated stats object
 * @param {number} waveGroup - 1-based wave group
 * @param {object|null|undefined} [gameState] - live run (adds in-progress wave fires for current group)
 * @returns {{
 *   wavesCleared: number,
 *   firesExtinguished: number,
 *   groveDamage: number,
 *   towerDamage: number,
 *   currencyEarned: number,
 *   towersDestroyed: number,
 *   mapItemsCollected: number,
 *   currencySpent: number,
 *   hasData: boolean,
 * }}
 */
/**
 * Backfill per-wave fire counts on flushed rows when older saves lack them but the run has extinguishments.
 * @param {object} data - runStats.data
 * @param {number} runTotalFires - gameState.totalFiresExtinguished
 */
export function backfillWaveFiresFromRunTotal(data, runTotalFires) {
  if (!data || !Array.isArray(data.groveDamageByWave)) return;
  const total = Math.max(0, Math.floor(Number(runTotalFires)) || 0);
  if (total <= 0) return;

  const sorted = [...data.groveDamageByWave].sort((a, b) => (a.wave || 0) - (b.wave || 0));
  const hasRunTotalMarkers = sorted.some(
    row => row && typeof row.runTotalFiresAtWaveEnd === 'number'
  );

  if (hasRunTotalMarkers) {
    let prev = 0;
    for (const row of sorted) {
      if (!row) continue;
      const end = Math.max(0, Math.floor(Number(row.runTotalFiresAtWaveEnd)) || 0);
      const delta = Math.max(0, end - prev);
      if ((row.firesExtinguished || 0) < delta) row.firesExtinguished = delta;
      prev = end;
    }
    data.lastRunTotalFiresExtinguished = Math.max(
      prev,
      Math.floor(Number(data.lastRunTotalFiresExtinguished)) || 0
    );
    return;
  }

  const needsBackfill = sorted.some(row => row && !(row.firesExtinguished > 0));
  if (!needsBackfill) return;

  const n = sorted.length;
  if (n <= 0) return;
  const base = Math.floor(total / n);
  let remainder = total - base * n;
  sorted.forEach((row, i) => {
    if (!row || row.firesExtinguished > 0) return;
    row.firesExtinguished = base + (i < remainder ? 1 : 0);
  });
  data.lastRunTotalFiresExtinguished = total;
}

export function aggregateRunStatsForWaveGroup(statsData, waveGroup, gameState = null) {
  const g = Math.max(1, Math.floor(Number(waveGroup)) || 1);
  const data = statsData && typeof statsData === 'object' ? statsData : {};

  if (gameState) {
    backfillWaveFiresFromRunTotal(data, gameState.totalFiresExtinguished);
  }

  const waveRows = (Array.isArray(data.groveDamageByWave) ? data.groveDamageByWave : []).filter(
    row => row && Number(row.waveGroup) === g
  );

  const wavesCleared = waveRows.length;
  const firesFromWaveRows = waveRows.reduce(
    (sum, row) => sum + (Math.max(0, Math.floor(Number(row.firesExtinguished)) || 0)),
    0
  );
  const firesFromGroupMap = Math.max(
    0,
    Math.floor(Number(data.firesExtinguishedByWaveGroup?.[g] ?? data.firesExtinguishedByWaveGroup?.[String(g)])) || 0
  );
  let firesExtinguished = Math.max(firesFromWaveRows, firesFromGroupMap);

  const ws = gameState?.waveSystem;
  const currentGroup = Math.max(
    1,
    Math.floor(Number(ws?.currentWaveGroup ?? gameState?.wave?.currentGroup)) || 1
  );
  if (currentGroup === g && gameState?.wave?.isActive && gameState?.fireSystem) {
    const liveFires = gameState.fireSystem.getTotalFiresExtinguishedThisWave?.() || 0;
    firesExtinguished = Math.max(firesExtinguished, firesFromWaveRows + liveFires);
  }
  const groveDamage = waveRows.reduce((sum, row) => sum + (Math.max(0, Number(row.damage)) || 0), 0);
  const townBonus = waveRows.reduce(
    (sum, row) => sum + (Math.max(0, Math.floor(Number(row.townBonusCurrency)) || 0)),
    0
  );
  const groupBonus = waveRows.reduce(
    (sum, row) => sum + (Math.max(0, Math.floor(Number(row.groupBonusCurrency)) || 0)),
    0
  );

  const towerDamage = (Array.isArray(data.towerDamageByWave) ? data.towerDamageByWave : [])
    .filter(row => row && row.waveGroup === g)
    .reduce((sum, row) => sum + (Math.max(0, Number(row.damage)) || 0), 0);

  let currencyFromMap = 0;
  for (const row of Array.isArray(data.mapItemCollections) ? data.mapItemCollections : []) {
    if (!row || row.waveGroup !== g) continue;
    const type = row.itemType || row.kind || '';
    if (type === 'currency' || type === 'currency_item' || type === 'money') {
      currencyFromMap += Math.max(0, Math.floor(Number(row.value)) || 0);
    }
  }

  let currencySpent = 0;
  for (const row of Array.isArray(data.shopPurchases) ? data.shopPurchases : []) {
    if (!row || row.waveGroup !== g) continue;
    currencySpent += Math.max(0, Math.floor(Number(row.currency)) || 0);
  }

  const towersDestroyed = (Array.isArray(data.towersDestroyed) ? data.towersDestroyed : []).filter(
    row => row && row.waveGroup === g
  ).length;

  const mapItemsCollected = (Array.isArray(data.mapItemCollections) ? data.mapItemCollections : [])
    .filter(row => row && row.waveGroup === g).length;

  const currencyEarned = townBonus + groupBonus + currencyFromMap;

  return {
    wavesCleared,
    firesExtinguished,
    groveDamage,
    towerDamage,
    currencyEarned,
    towersDestroyed,
    mapItemsCollected,
    currencySpent,
    hasData: wavesCleared > 0 || mapItemsCollected > 0 || currencySpent > 0,
  };
}
