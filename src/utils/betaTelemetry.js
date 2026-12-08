// Upload finished runs to the central beta archive and read them back.

import { CONFIG } from '../config.js';
import { countPerfectWaves, sumStarsEarned } from '../systems/starSystem.js';
import { setLocalStorageItemWithRetry } from './localStorageQuota.js';
import { getPlayerIdentity, sanitizeDisplayName } from './platform.js';
import { getSerializedGameStateSnapshot } from './saveLoad.js';

const PENDING_KEY = 'hexfire_beta_pending_submit';
const LIVE_BETA_API_URL = 'https://spewnicorn.com/hexfire/api/beta.php';
const ARRAY_CAP = 200;
const WAVE_CAP = 400;

const EVENT_ARRAYS = [
  'towerShopPurchases',
  'towerPlacements',
  'towerInventoryUpgrades',
  'towerMapUpgrades',
  'towersDestroyed',
  'shopPurchases',
  'itemsPlacedOnMap',
  'mapItemCollections',
  'digSiteSpawns',
  'digSiteOutcomes',
  'comboEvents',
  'vortexComboEvents',
];

function apiUrl() {
  const raw = String(CONFIG.BETA_API_URL ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (typeof location !== 'undefined') {
    const host = location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    if (isLocal) {
      const params = new URLSearchParams(location.search);
      if (params.get('betaApi') === 'local') return new URL(raw, location.href).toString();
      return LIVE_BETA_API_URL;
    }
  }
  return raw;
}

function viewKey() {
  return String(CONFIG.BETA_VIEW_KEY || '');
}

function capList(arr, cap) {
  if (!Array.isArray(arr)) return [];
  if (arr.length <= cap) return arr;
  return arr.slice(-cap);
}

function slimStats(data, { events = true } = {}) {
  if (!data || typeof data !== 'object') return {};
  let copy;
  try {
    copy = JSON.parse(JSON.stringify(data));
  } catch {
    return {};
  }
  delete copy.digSiteDamageById;
  delete copy.waveStarTracking;
  copy.groveDamageByWave = capList(copy.groveDamageByWave, WAVE_CAP);
  copy.towerDamageByWave = capList(copy.towerDamageByWave, WAVE_CAP);
  copy.starsByWave = capList(copy.starsByWave, WAVE_CAP);
  if (!events) {
    for (const key of EVENT_ARRAYS) copy[key] = [];
    return copy;
  }
  for (const key of EVENT_ARRAYS) copy[key] = capList(copy[key], ARRAY_CAP);
  return copy;
}

const ANALYSIS_SCHEMA = 2;
const LOADOUT_TOWER_CAP = 80;

function int(value) {
  return Math.max(0, Math.floor(Number(value)) || 0);
}

/** Tally rows into { key: [count, firstWaveGroup, spend] }. */
function tally(rows, keyOf, spendOf = null) {
  const out = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    const key = keyOf(row);
    if (!key) continue;
    const group = int(row.waveGroup) || 1;
    const entry = out[key] || [0, group, 0];
    entry[0] += 1;
    entry[1] = Math.min(entry[1], group);
    if (spendOf) entry[2] += int(spendOf(row));
    out[key] = entry;
  }
  if (!spendOf) {
    for (const key of Object.keys(out)) out[key] = out[key].slice(0, 2);
  }
  return out;
}

function buildUsage(data) {
  const upgrades = [
    ...(Array.isArray(data.towerInventoryUpgrades) ? data.towerInventoryUpgrades : []),
    ...(Array.isArray(data.towerMapUpgrades) ? data.towerMapUpgrades : []),
  ].filter((row) => row && !row.atPlacement);
  const upgradeKinds = {};
  for (const row of upgrades) {
    const kind = String(row.upgradeKind || 'other');
    upgradeKinds[kind] = (upgradeKinds[kind] || 0) + 1;
  }
  const shopRows = Array.isArray(data.shopPurchases) ? data.shopPurchases : [];
  const digOutcomes = Array.isArray(data.digSiteOutcomes) ? data.digSiteOutcomes : [];
  const sumValues = (obj) => Object.values(obj && typeof obj === 'object' ? obj : {}).reduce((sum, n) => sum + int(n), 0);
  return {
    towersBought: tally(data.towerShopPurchases, (row) => row.towerType && String(row.towerType)),
    towersPlaced: tally(data.towerPlacements, (row) => row.towerType && String(row.towerType)),
    towerUpgrades: tally(upgrades, (row) => row.towerType && String(row.towerType)),
    upgradeKinds,
    shop: tally(
      shopRows.filter((row) => row.category !== 'power_up' && row.category !== 'tower'),
      (row) => row.category && String(row.category),
      (row) => row.currency,
    ),
    powerUps: tally(
      shopRows.filter((row) => row.category === 'power_up'),
      (row) => row.powerUpId && String(row.powerUpId),
      (row) => row.currency,
    ),
    itemsPlaced: tally(data.itemsPlacedOnMap, (row) => row.kind && String(row.kind)),
    pickups: tally(data.mapItemCollections, (row) => row.kind && String(row.kind)),
    digSites: {
      protected: digOutcomes.filter((row) => row?.outcome === 'protected').length,
      destroyed: digOutcomes.filter((row) => row?.outcome === 'destroyed').length,
    },
    mechanics: {
      rotations: int(data.towerRotations),
      movementTokensUsed: int(data.movementTokensUsed),
      suppressionBombsDetonated: int(data.suppressionBombsDetonated),
      waterTanksCollected: int(data.waterTanksCollected),
      waterTanksLostToFire: int(data.waterTanksLostToFire),
      upgradePlansUsed: int(data.upgradePlansUsed),
      combos: sumValues(data.combosByTier),
      vortexCombos: sumValues(data.vortexCombosByTier),
    },
  };
}

const ACCOLADE_IDS = ['defender', 'hunter', 'protector'];

/** Awards earned this run, how many were still unspent, and every streak including the best. */
function buildAccolades(gameState) {
  const earned = gameState?.groupFeatAwardEarnedTotal || {};
  const held = gameState?.groupFeatAwardCounts || {};
  const peaks = gameState?.groupFeatStreakPeaks || {};
  const current = gameState?.groupFeatStreaks || {};
  const log = gameState?.groupFeatStreakLog || {};
  const out = {};
  for (const id of ACCOLADE_IDS) {
    const ending = int(current[id]);
    const finished = (Array.isArray(log[id]) ? log[id] : []).map((n) => int(n)).filter((n) => n > 0);
    const streaks = ending > 0 ? finished.concat(ending) : finished;
    const best = Math.max(int(peaks[id]), ending, ...streaks, 0);
    out[id] = {
      earned: int(earned[id]),
      held: int(held[id]),
      streak: ending,
      best,
      streaks,
    };
  }
  return out;
}

function buildLoadout(gameState) {
  const player = gameState?.player || {};
  const inventory = player.inventory || {};
  const list = (value) => (Array.isArray(value) ? value.length : 0);
  const mapTowers = gameState?.towerSystem?.getAllTowers?.() || [];
  const towerCounts = {};
  const towers = [];
  for (const tower of mapTowers) {
    if (!tower?.type) continue;
    towerCounts[tower.type] = (towerCounts[tower.type] || 0) + 1;
    if (towers.length < LOADOUT_TOWER_CAP) {
      towers.push([String(tower.type), int(tower.rangeLevel) || 1, int(tower.powerLevel) || 1]);
    }
  }
  const supercharges = {};
  for (const [type, tracks] of Object.entries(player.towerSupercharges || {})) {
    const on = Object.entries(tracks || {}).filter(([, value]) => value).map(([track]) => track);
    if (on.length) supercharges[type] = on;
  }
  const powerUps = {};
  for (const [id, count] of Object.entries(player.powerUps || {})) {
    if (int(count) > 0) powerUps[id] = int(count);
  }
  return {
    towers,
    towerCounts,
    powerUps,
    specialties: { ...(player.specialties || {}) },
    accolades: buildAccolades(gameState),
    supercharges,
    artifacts: list(inventory.collectedArtifactIds),
    unspent: {
      currency: int(player.currency),
      upgradePlans: int(player.upgradePlans),
      specialtyPlans: int(player.specialtyPlans),
      superchargers: int(player.superchargers),
      movementTokens: int(player.movementTokens),
      storedTowers: list(inventory.storedTowers) + list(inventory.purchasedTowers),
      suppressionBombs: list(inventory.purchasedSuppressionBombs),
      shields: list(inventory.purchasedShields),
      emps: list(inventory.purchasedEmps),
      hexelixirs: list(inventory.purchasedHexelixirs),
      treeJuice: int(player.treeJuice),
      timepiece: int(player.timepiece),
      towerRepairs: int(player.towerRepairs),
      towerSellbacks: int(player.towerSellbacks),
      partsVouchers: int(player.partsVouchers),
      tokenVouchers: int(player.tokenVouchers),
    },
  };
}

/** What was on the map when the run ended. */
function buildEndState(gameState) {
  const burning = {};
  let burningTotal = 0;
  for (const hex of gameState?.gridSystem?.getBurningHexes?.() || []) {
    const type = String(hex?.fireType || 'unknown');
    burning[type] = (burning[type] || 0) + 1;
    burningTotal += 1;
  }
  return {
    burning,
    burningTotal,
    waveActive: !!gameState?.wave?.isActive,
    towersOnMap: (gameState?.towerSystem?.getAllTowers?.() || []).length,
  };
}

function buildAnalysis(stats, gameState = null) {
  const data = stats || {};
  const grove = Array.isArray(data.groveDamageByWave) ? data.groveDamageByWave : [];
  const tower = Array.isArray(data.towerDamageByWave) ? data.towerDamageByWave : [];
  const stars = Array.isArray(data.starsByWave) ? data.starsByWave : [];
  const towerByWave = new Map(tower.map((row) => [row?.wave, row]));
  const starByWave = new Map(stars.map((row) => [row?.wave, row]));
  const lostByWave = {};
  for (const row of Array.isArray(data.towersDestroyed) ? data.towersDestroyed : []) {
    const key = `${int(row?.waveGroup)}-${int(row?.waveInGroup)}`;
    lostByWave[key] = (lostByWave[key] || 0) + 1;
  }
  const waves = grove.slice(0, WAVE_CAP).map((row) => {
    const star = starByWave.get(row?.wave);
    const dmg = towerByWave.get(row?.wave);
    const g = Math.floor(Number(row?.waveGroup)) || 0;
    const w = Math.floor(Number(row?.waveInGroup)) || 0;
    return {
      wave: Math.floor(Number(row?.wave)) || 0,
      g,
      w,
      grove: Math.round(Number(row?.damage) || 0),
      fires: Math.floor(Number(row?.firesExtinguished)) || 0,
      towers: Math.round(Number(dmg?.damage) || 0),
      lost: lostByWave[`${g}-${w}`] || 0,
      stars: star ? Math.max(0, Math.min(3, Math.floor(Number(star.stars)) || 0)) : null,
      perfect: !!star?.perfect,
    };
  });

  const towersLostByGroup = {};
  const towersLostByType = {};
  for (const row of Array.isArray(data.towersDestroyed) ? data.towersDestroyed : []) {
    const g = Math.floor(Number(row?.waveGroup)) || 0;
    const type = String(row?.towerType || 'unknown');
    towersLostByGroup[g] = (towersLostByGroup[g] || 0) + 1;
    towersLostByType[type] = (towersLostByType[type] || 0) + 1;
  }

  const spendByCategory = {};
  for (const row of Array.isArray(data.shopPurchases) ? data.shopPurchases : []) {
    const cat = String(row?.category || 'other');
    spendByCategory[cat] = (spendByCategory[cat] || 0) + (Math.floor(Number(row?.currency)) || 0);
  }

  return {
    schema: ANALYSIS_SCHEMA,
    waves,
    towersLostByGroup,
    towersLostByType,
    spendByCategory,
    firesByType: data.firesExtinguishedByType || {},
    combosByTier: data.combosByTier || {},
    highestComboTierId: data.highestComboTierId || null,
    highestComboHexCount: Math.floor(Number(data.highestComboHexCount)) || 0,
    vortexCombosByTier: data.vortexCombosByTier || {},
    currencySpent: Math.floor(Number(data.currencySpentTotal)) || 0,
    upgradePlansUsed: Math.floor(Number(data.upgradePlansUsed)) || 0,
    townHealthUpgrades: Math.floor(Number(data.townHealthUpgradesPurchased)) || 0,
    scenariosCompleted: Math.floor(Number(data.scenariosCompleted)) || 0,
    usage: buildUsage(data),
    loadout: gameState ? buildLoadout(gameState) : null,
    end: gameState ? buildEndState(gameState) : null,
  };
}

function groveSnapshot(gameState) {
  const town = gameState?.gridSystem?.getTownCenter?.();
  return {
    hp: Math.max(0, Math.round(Number(town?.townHealth) || 0)),
    max: Math.max(0, Math.round(Number(town?.maxTownHealth) || 0)),
  };
}

function runMode(gameState) {
  if (gameState?.wave?.isScenario) return 'scenario';
  if (gameState?.rng?.mode === 'daily') return 'daily';
  if (gameState?.rng?.mode === 'weekly') return 'weekly';
  return 'campaign';
}

function isMeaningfulAbandon(gameState) {
  const stats = gameState?.runStats?.data;
  if (!stats?.runId) return false;
  if (gameState.tutorialMode) return false;
  const waves = Math.floor(Number(stats.wavesCompleted)) || 0;
  const score = Math.floor(Number(gameState.player?.score)) || 0;
  const level = Math.floor(Number(gameState.player?.level)) || 1;
  const waveNumber = Math.floor(Number(gameState.wave?.number)) || 1;
  return waves > 0 || score > 0 || level > 1 || waveNumber > 1;
}

function describeClient() {
  if (typeof navigator === 'undefined') return { browser: '', os: '', device: '' };
  const ua = String(navigator.userAgent || '');
  const brands = navigator.userAgentData?.brands;
  let browser = '';
  if (Array.isArray(brands)) {
    const named = brands.find((brand) => brand?.brand && !/not.a.brand|chromium/i.test(brand.brand));
    if (named?.brand) browser = named.version ? `${named.brand} ${named.version}` : named.brand;
  }
  if (!browser) {
    const matchers = [
      [/Edg\/(\d+)/, 'Edge'],
      [/OPR\/(\d+)/, 'Opera'],
      [/Firefox\/(\d+)/, 'Firefox'],
      [/Chrome\/(\d+)/, 'Chrome'],
      [/Version\/(\d+).+Safari/, 'Safari'],
    ];
    for (const [pattern, name] of matchers) {
      const match = ua.match(pattern);
      if (match) {
        browser = `${name} ${match[1]}`;
        break;
      }
    }
  }
  let os = String(navigator.userAgentData?.platform || '');
  if (!os) {
    if (/Windows/.test(ua)) os = 'Windows';
    else if (/Android/.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
    else if (/Mac OS X/.test(ua)) os = 'macOS';
    else if (/CrOS/.test(ua)) os = 'ChromeOS';
    else if (/Linux/.test(ua)) os = 'Linux';
  }
  const touch = Number(navigator.maxTouchPoints) || 0;
  let device = 'Desktop';
  if (/iPad/.test(ua) || (os === 'macOS' && touch > 1)) {
    device = 'Tablet';
    if (os === 'macOS' && touch > 1) os = 'iPadOS';
  } else if (/iPhone|iPod/.test(ua)) device = 'Phone';
  else if (/Android/.test(ua)) device = /Mobile/.test(ua) ? 'Phone' : 'Tablet';
  else if (navigator.userAgentData?.mobile) device = 'Phone';
  return {
    browser: browser.slice(0, 48),
    os: os.slice(0, 48),
    device: device.slice(0, 24),
  };
}

function buildContext(gameState, slim) {
  const player = gameState?.player || {};
  const powerUps = player.powerUps && typeof player.powerUps === 'object' ? player.powerUps : {};
  const client = describeClient();
  const ctx = {
    playerLevel: Math.floor(Number(player.level)) || 1,
    xp: Math.floor(Number(player.xp)) || 0,
    score: Math.floor(Number(player.score)) || 0,
    currency: Math.floor(Number(player.currency)) || 0,
    upgradePlans: Math.floor(Number(player.upgradePlans)) || 0,
    specialties: player.specialties && typeof player.specialties === 'object' ? { ...player.specialties } : {},
    powerUps: slim ? Object.keys(powerUps) : { ...powerUps },
    townLevel: Math.floor(Number(gameState?.townLevel)) || 1,
    waveActive: !!gameState?.wave?.isActive,
    endlessMode: !!gameState?.meta?.endlessMode,
    tooltipLevel: CONFIG.TOOLTIP_LEVEL,
    notificationLevel: CONFIG.NOTIFICATION_LEVEL,
    browser: client.browser,
    os: client.os,
    device: client.device,
  };
  if (typeof navigator !== 'undefined') {
    ctx.userAgent = String(navigator.userAgent || '').slice(0, 180);
    ctx.language = navigator.language || '';
  }
  if (typeof window !== 'undefined') {
    ctx.viewport = `${window.innerWidth}x${window.innerHeight}`;
    ctx.devicePixelRatio = window.devicePixelRatio || 1;
    try {
      ctx.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      ctx.timezone = '';
    }
  }
  if (typeof screen !== 'undefined') {
    ctx.screen = `${screen.width}x${screen.height}`;
  }
  return ctx;
}

export function buildBetaRunBody(gameState, outcome, { slim = false } = {}) {
  const stats = gameState?.runStats?.data;
  if (!stats?.runId) return null;
  const identity = getPlayerIdentity({
    displayName: sanitizeDisplayName(gameState?.meta?.displayName || '', 'Player'),
  });
  const grove = groveSnapshot(gameState);
  const now = Date.now();
  const startedAt = Math.floor(Number(stats.runStartedAt)) || now;
  const mode = runMode(gameState);
  const cause = outcome === 'game_over'
    ? (grove.hp <= 0 ? 'grove_destroyed' : 'other')
    : '';
  const metaAtStart = Math.max(
    0,
    Math.floor(Number(gameState?.meta?.activeRunProgression?.bestCompletedWaveGroup)) || 0,
  );
  const storedStats = slimStats(stats, { events: !slim });
  const client = describeClient();
  return {
    action: 'submit',
    runId: String(stats.runId),
    playerId: identity.id,
    playerName: sanitizeDisplayName(identity.name, 'Player'),
    gameVersion: String(CONFIG.GAME_VERSION || '0'),
    contentVersion: String(gameState?.rng?.contentVersion || CONFIG.CONTENT_VERSION || ''),
    difficulty: String(CONFIG.GAME_DIFFICULTY || 'easy'),
    platform: identity.platform === 'steam' ? 'steam' : 'web',
    mode,
    outcome,
    campaignVictory: !!stats.campaignVictory || outcome === 'victory',
    finalWave: Math.max(1, Math.floor(Number(gameState?.wave?.number)) || 1),
    finalWaveGroup: Math.max(
      1,
      Math.floor(Number(gameState?.waveSystem?.currentWaveGroup ?? gameState?.wave?.currentGroup)) || 1,
    ),
    finalWaveInGroup: Math.max(
      1,
      Math.floor(Number(gameState?.waveSystem?.waveInGroup ?? gameState?.wave?.waveInGroup)) || 1,
    ),
    wavesCompleted: Math.max(0, Math.floor(Number(stats.wavesCompleted)) || 0),
    waveGroupsCompleted: Math.max(0, Math.floor(Number(stats.waveGroupsCompleted)) || 0),
    stars: Math.max(0, Math.floor(sumStarsEarned(stats.starsByWave)) || 0),
    perfectWaves: Math.max(0, Math.floor(countPerfectWaves(stats.starsByWave)) || 0),
    score: Math.max(0, Math.floor(Number(gameState?.player?.score)) || 0),
    durationMs: Math.max(0, now - startedAt),
    startedAt,
    endedAt: now,
    debugModeUsed: !!(stats.debugModeUsed || CONFIG.DEBUG_MODE),
    loadedAfterDeath: !!stats.loadedAfterDeath,
    metaWaveGroup: Math.max(
      0,
      Math.floor(Number(gameState?.meta?.progression?.bestCompletedWaveGroup)) || 0,
    ),
    metaAtStart,
    playerLevel: Math.max(1, Math.floor(Number(gameState?.player?.level)) || 1),
    groveHp: grove.hp,
    groveMaxHp: grove.max,
    scenarioId: mode === 'scenario' ? String(gameState?.wave?.scenarioName || '') : '',
    seed: gameState?.rng?.runSeed != null ? String(gameState.rng.runSeed) : '',
    dailyDate: mode === 'daily' ? String(gameState?.rng?.dailyDateKey || '') : '',
    endlessMode: !!gameState?.meta?.endlessMode,
    cause,
    clientBrowser: client.browser,
    clientOs: client.os,
    clientDevice: client.device,
    analysis: buildAnalysis(stats, gameState),
    payload: {
      stats: storedStats,
      context: buildContext(gameState, slim),
    },
  };
}

function storePending(body) {
  try {
    const result = setLocalStorageItemWithRetry(PENDING_KEY, JSON.stringify(body));
    if (!result?.ok && body?.payload?.stats) {
      const slim = {
        ...body,
        payload: { ...body.payload, stats: slimStats(body.payload.stats, { events: false }) },
      };
      setLocalStorageItemWithRetry(PENDING_KEY, JSON.stringify(slim));
    }
  } catch {
    /* ignore quota */
  }
}

function takePending() {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    localStorage.removeItem(PENDING_KEY);
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

async function postJson(body) {
  const base = apiUrl();
  if (!base) {
    const err = new Error('Beta API is not configured.');
    err.code = 'NO_API';
    throw err;
  }
  const res = await fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || `Beta submit failed (${res.status})`);
    err.code = json.code || 'HTTP';
    throw err;
  }
  return json;
}

/**
 * Upload a finished run. Abandons that never left wave 1 are skipped.
 * A later death replaces an earlier quit or victory for the same run id.
 * @param {object} gameState
 * @param {'game_over'|'victory'|'abandon'} outcome
 */
export async function submitBetaTelemetry(gameState, outcome) {
  if (!CONFIG.BETA_TELEMETRY) return { ok: false, skipped: 'disabled' };
  if (!gameState || gameState.tutorialMode) return { ok: false, skipped: 'tutorial' };
  if (outcome === 'abandon' && !isMeaningfulAbandon(gameState)) {
    return { ok: false, skipped: 'empty' };
  }
  const body = buildBetaRunBody(gameState, outcome, { slim: false });
  if (!body) return { ok: false, skipped: 'no-run' };
  if (!apiUrl()) {
    storePending(body);
    return { ok: false, skipped: 'no_api' };
  }
  try {
    const result = await postJson(body);
    return { ok: true, result };
  } catch (err) {
    storePending(body);
    return { ok: false, error: err?.message || 'submit failed' };
  }
}

export function installBetaPageHide(gameState) {
  if (typeof window === 'undefined') return;
  const send = () => {
    if (!CONFIG.BETA_TELEMETRY || !gameState || gameState.tutorialMode) return;
    const outcome = gameState.gameOver
      ? 'game_over'
      : (gameState.runStats?.data?.campaignVictory ? 'victory' : 'abandon');
    if (outcome === 'abandon' && !isMeaningfulAbandon(gameState)) return;
    const body = buildBetaRunBody(gameState, outcome, { slim: true });
    if (!body) return;
    const base = apiUrl();
    if (!base) return;
    const payload = JSON.stringify(body);
    if (payload.length > 60000) return;
    try {
      fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* ignore */
    }
  };
  window.addEventListener('pagehide', send);
}

export async function flushPendingBetaSubmit() {
  const pending = takePending();
  if (!pending || !apiUrl() || !CONFIG.BETA_TELEMETRY) return;
  try {
    await postJson(pending);
  } catch {
    storePending(pending);
  }
}

async function apiGet(params) {
  const base = apiUrl();
  if (!base) {
    const err = new Error('Beta API is not configured.');
    err.code = 'NO_API';
    throw err;
  }
  const url = new URL(base, typeof location !== 'undefined' ? location.href : undefined);
  Object.entries(params).forEach(([key, value]) => {
    if (value != null && value !== '') url.searchParams.set(key, String(value));
  });
  const res = await fetch(url.toString(), {
    method: 'GET',
    cache: 'no-store',
    headers: { 'X-Beta-Key': viewKey() },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || `Beta request failed (${res.status})`);
    err.code = json.code || 'HTTP';
    throw err;
  }
  return json;
}

/** This browser's player id, so the dashboard can hide your own runs. */
export function currentBetaPlayerId() {
  return getPlayerIdentity().id;
}

export async function fetchBetaRuns() {
  return apiGet({ action: 'list' });
}

export async function fetchBetaRun(runId) {
  return apiGet({ action: 'run', runId });
}

export async function deleteBetaRun(runId) {
  return postJson({ action: 'delete', viewKey: viewKey(), runId });
}

export async function deleteDebugBetaRuns() {
  return postJson({ action: 'deleteDebug', viewKey: viewKey() });
}

const FEEDBACK_SNAPSHOT_MAX = 600000;

/**
 * Store a feedback report centrally so it can be read from any machine.
 * Includes the save snapshot when it is small enough to keep.
 * @param {object} gameState
 * @param {string} message
 * @param {'bug'|'idea'|'other'} kind
 */
export async function submitBetaFeedback(gameState, message, kind = 'other') {
  if (!CONFIG.BETA_TELEMETRY) return { ok: false, skipped: 'disabled' };
  if (!apiUrl()) return { ok: false, skipped: 'no_api' };
  const identity = getPlayerIdentity({
    displayName: sanitizeDisplayName(gameState?.meta?.displayName || '', 'Player'),
  });
  const client = describeClient();
  const player = gameState?.player || {};
  const grove = groveSnapshot(gameState);
  let snapshot = null;
  try {
    const serialized = getSerializedGameStateSnapshot(gameState);
    if (JSON.stringify(serialized).length <= FEEDBACK_SNAPSHOT_MAX) snapshot = serialized;
  } catch {
    snapshot = null;
  }
  const started = !document.body?.classList?.contains('game-not-started');
  return postJson({
    action: 'feedback',
    feedbackId: `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    playerId: identity.id,
    playerName: sanitizeDisplayName(identity.name, 'Player'),
    kind,
    message: String(message || '').slice(0, 4000),
    gameVersion: String(CONFIG.GAME_VERSION || '0'),
    difficulty: String(CONFIG.GAME_DIFFICULTY || ''),
    mode: started ? runMode(gameState) : '',
    runId: started ? String(gameState?.runStats?.data?.runId || '') : '',
    wave: started ? int(gameState?.wave?.number) : 0,
    waveGroup: started ? int(gameState?.waveSystem?.currentWaveGroup ?? gameState?.wave?.currentGroup) : 0,
    waveInGroup: started ? int(gameState?.waveSystem?.waveInGroup ?? gameState?.wave?.waveInGroup) : 0,
    waveActive: !!gameState?.wave?.isActive,
    debugMode: !!(CONFIG.DEBUG_MODE || gameState?.runStats?.data?.debugModeUsed),
    clientBrowser: client.browser,
    clientOs: client.os,
    clientDevice: client.device,
    createdAt: Date.now(),
    context: {
      inRun: started,
      playerLevel: int(player.level) || 1,
      currency: int(player.currency),
      groveHp: grove.hp,
      groveMax: grove.max,
      towersOnMap: (gameState?.towerSystem?.getAllTowers?.() || []).length,
      viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
    },
    snapshot,
  });
}

export async function fetchBetaFeedback() {
  return apiGet({ action: 'feedbackList' });
}

export async function fetchBetaFeedbackSnapshot(feedbackId) {
  return apiGet({ action: 'feedbackSnapshot', feedbackId });
}

export async function updateBetaFeedbackStatus(feedbackId, status) {
  return postJson({ action: 'feedbackUpdate', viewKey: viewKey(), feedbackId, status });
}

export async function deleteBetaFeedback(feedbackId) {
  return postJson({ action: 'feedbackDelete', viewKey: viewKey(), feedbackId });
}
