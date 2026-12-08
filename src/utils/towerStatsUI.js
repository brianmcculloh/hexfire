// Tower statistics comparison modal — max-upgrade baselines, relative stat bars

import {
  CONFIG,
  getTowerRange,
  getSpreadTowerRange,
  getRainRange,
  getTowerPower,
  getSpreadTowerPower,
  getRainPower,
  getPulsingPower,
  getBomberPower,
  getBomberMaxDistance,
  getBomberImpactZone,
  getSentinelBaselinePowerPerImpactHex,
  getSentinelImpactZone,
  getPerimeterPower,
  getChargePerHexPower,
  getChargeImpactZone,
  getPulsingAttackInterval,
  getBomberAttackInterval,
  getSentinelAttackInterval,
  getPerimeterShotIntervalSeconds,
  getChargeAttackInterval,
  getTowerDisplayName,
  formatWaterDamageRate,
  formatDisplayHundredths,
  formatEveryInterval,
  getTowerUnlockStatus,
  getPlayerLevel,
  getTowerBaseHealth,
  getTowerExtinguishType,
  getExtinguishTypeDisplayName,
  formatExtinguishTypeValueHtml,
} from '../config.js';
import { getHexLine, getSpreadTowerTargets, getHexesInRadius } from '../utils/hexMath.js';
import { isMetaItemUnlocked } from './metaProgression.js';
import { closeModalOverlay, playModalEnterAnimation } from './modal.js';
import { mountInfoScreenHero } from './infoScreenHero.js';

const MAX_LEVEL = 4;
const CHARGE_STATS_MODE = CONFIG.CHARGE_MODE_BALANCED;

/** Tower stats modal only — slightly cooler / darker than HUD shop green. */
const CURRENCY_STAT_COLOR = '#00C8A0';
/** Tower stats range bars — slightly warmer than pure #00FF00. */
const RANGE_STAT_COLOR = '#2DDB2D';
/** Matches tower tooltip Speed row label (#FFC41D). */
const SPEED_STAT_COLOR = '#FFC41D';

const TOWER_TYPES_WITH_SPEED = new Set(['pulsing', 'bomber', 'sentinel', 'perimeter', 'charge']);

/** Left-to-right, top-to-bottom (2×4 grid), sorted by cost. */
const TOWER_TYPES_BY_COST = [
  { type: 'jet', cost: CONFIG.TOWER_COST_JET },
  { type: 'spread', cost: CONFIG.TOWER_COST_SPREAD },
  { type: 'rain', cost: CONFIG.TOWER_COST_RAIN },
  { type: 'pulsing', cost: CONFIG.TOWER_COST_PULSING },
  { type: 'perimeter', cost: CONFIG.TOWER_COST_PERIMETER },
  { type: 'bomber', cost: CONFIG.TOWER_COST_BOMBER },
  { type: 'charge', cost: CONFIG.TOWER_COST_CHARGE },
  { type: 'sentinel', cost: CONFIG.TOWER_COST_SENTINEL },
];

const STAT_ROWS = [
  { key: 'totalPower', label: 'POWER', color: '#00D9FF' },
  { key: 'range', label: 'RANGE', color: RANGE_STAT_COLOR },
  { key: 'area', label: 'AREA', color: '#F7375C' },
  { key: 'health', label: 'HEALTH', color: '#ff30cf' },
  { key: 'speed', label: 'SPEED', color: SPEED_STAT_COLOR, periodicOnly: true },
  { key: 'cost', label: 'AFFORDABLE', color: CURRENCY_STAT_COLOR },
];

/** Short role summary shown below stats on the tower comparison modal. */
const TOWER_USAGE_SUMMARY = {
  jet: 'Short range, high durability',
  spread: 'Directional coverage',
  rain: 'Area coverage',
  pulsing: 'Powerful, focused impact',
  perimeter: 'Ring sweep with configurable range',
  bomber: 'Powerful, distant area impact',
  charge: 'Configurable between area and impact',
  sentinel: 'Versatile auto-targeting modes',
};

/** Full tower description, formerly shown on map and inventory hover tooltips. */
const TOWER_DESCRIPTION = {
  jet: 'Short-range single stream with high power and durability. Rotateable.',
  spread: 'Multiple streams of water covering a directional area with standard power and range. Rotateable.',
  rain: 'Constant water targeting a large area on the map with standard power.',
  pulsing: 'Periodic water bursts on the tower hex and surrounding hexes, with high power.',
  bomber: 'Periodic water bombs from 5–10 hexes away. Full power on the target hex. Impact upgrades strengthen the outer rings. Rotateable.',
  sentinel: 'Periodic water bombs targeting map objects by mode. Auto-rotating turret.',
  perimeter: 'Water bombs sweep clockwise around a selected hex ring. Auto-rotating turret.',
  charge: 'Directional charge shots to a selected target hex. Choose Area (less power per hex), Balance (standard), or Power (more power per hex) impact. Rotateable.',
};

/**
 * @typedef {{ compare: number, text: string, title?: string }} StatDisplay
 */

/** @param {number} n */
function formatHpPerHex(n) {
  return `${formatWaterDamageRate(n)} HP/hex`;
}

/** @param {number} n */
function formatHexCount(n) {
  const v = Math.round(n);
  return `${v} hex${v === 1 ? '' : 'es'}`;
}

/** @param {number} n */
function formatCost(n) {
  return `$${Math.round(n).toLocaleString()}`;
}

/** @param {number} n */
function formatHealth(n) {
  return `${Math.round(n)} HP`;
}

/**
 * @param {number} min
 * @param {number} max
 * @param {(n: number) => string} formatOne
 * @param {string} [title]
 * @returns {StatDisplay}
 */
function statFromRange(min, max, formatOne, title) {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const compare = hi;
  const text = lo === hi ? formatOne(hi) : `${formatOne(lo)}–${formatOne(hi)}`;
  return {
    compare,
    text,
    title: title ?? (lo !== hi ? `Varies from ${formatOne(lo)} to ${formatOne(hi)}` : undefined),
  };
}

/**
 * Range display with the unit suffix once at the end (e.g. "6 - 60 hexes", "6.6 - 12 HP").
 * @param {number} min
 * @param {number} max
 * @param {(n: number) => string} formatValue
 * @param {string} unitSuffix
 * @param {string} [title]
 * @returns {StatDisplay}
 */
function statFromRangeSharedUnit(min, max, formatValue, unitSuffix, title) {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const compare = hi;
  const suffix = unitSuffix ? ` ${unitSuffix}` : '';
  const text =
    lo === hi
      ? `${formatValue(hi)}${suffix}`
      : `${formatValue(lo)} - ${formatValue(hi)}${suffix}`;
  return {
    compare,
    text,
    title:
      title ??
      (lo !== hi
        ? `Varies from ${formatValue(lo)}${suffix} to ${formatValue(hi)}${suffix}`
        : undefined),
  };
}

/** @param {number} value */
function statFromValue(value, formatOne) {
  return { compare: value, text: formatOne(value) };
}

/** @param {string} towerType */
function getTowerRangeBounds(towerType) {
  switch (towerType) {
    case 'jet':
      return { min: getTowerRange(MAX_LEVEL), max: getTowerRange(MAX_LEVEL) };
    case 'spread':
      return { min: getSpreadTowerRange(MAX_LEVEL), max: getSpreadTowerRange(MAX_LEVEL) };
    case 'rain':
      return { min: getRainRange(MAX_LEVEL), max: getRainRange(MAX_LEVEL) };
    case 'pulsing':
      return { min: 1, max: 1 };
    case 'bomber':
      return { min: getBomberMaxDistance(MAX_LEVEL), max: getBomberMaxDistance(MAX_LEVEL) };
    case 'sentinel':
      return { min: CONFIG.CHARGE_TARGET_MAX ?? 20, max: CONFIG.CHARGE_TARGET_MAX ?? 20 };
    case 'perimeter': {
      const min = CONFIG.PERIMETER_RING_MIN ?? 1;
      const max = CONFIG.PERIMETER_RING_MAX ?? 10;
      return { min, max };
    }
    case 'charge':
      return { min: CONFIG.CHARGE_TARGET_MAX ?? 20, max: CONFIG.CHARGE_TARGET_MAX ?? 20 };
    default:
      return { min: 0, max: 0 };
  }
}

/** Hexes on a perimeter target ring (ring N → N×6). */
function getPerimeterRingHexCount(ring) {
  return Math.max(1, Math.floor(Number(ring)) || 1) * 6;
}

/** Furthest ring from a tower that still lies on the map (MAP_SIZE 21 → ring 10). */
function getMapMaxHexRing() {
  return Math.floor(CONFIG.MAP_SIZE / 2);
}

/** @param {string} towerType */
function getTowerAreaBounds(towerType) {
  const q = 0;
  const r = 0;
  const direction = 0;
  switch (towerType) {
    case 'jet':
      return {
        min: getHexLine(q, r, direction, getTowerRange(MAX_LEVEL)).length,
        max: getHexLine(q, r, direction, getTowerRange(MAX_LEVEL)).length,
      };
    case 'spread':
      return {
        min: getSpreadTowerTargets(q, r, direction, getSpreadTowerRange(MAX_LEVEL)).length,
        max: getSpreadTowerTargets(q, r, direction, getSpreadTowerRange(MAX_LEVEL)).length,
      };
    case 'rain':
      return {
        min: getHexesInRadius(q, r, getRainRange(MAX_LEVEL)).length,
        max: getHexesInRadius(q, r, getRainRange(MAX_LEVEL)).length,
      };
    case 'pulsing':
      return { min: getHexesInRadius(q, r, 1).length, max: getHexesInRadius(q, r, 1).length };
    case 'bomber':
      return {
        min: getBomberImpactZone(0, 0, MAX_LEVEL, 0).length,
        max: getBomberImpactZone(0, 0, MAX_LEVEL, 0).length,
      };
    case 'sentinel':
      return {
        min: getSentinelImpactZone(0, 0).length,
        max: getSentinelImpactZone(0, 0).length,
      };
    case 'perimeter': {
      const minRing = CONFIG.PERIMETER_RING_MIN ?? 1;
      const maxRing = getMapMaxHexRing();
      return {
        min: getPerimeterRingHexCount(minRing),
        max: getPerimeterRingHexCount(maxRing),
      };
    }
    case 'charge': {
      const count = getChargeImpactZone(0, 0, CHARGE_STATS_MODE).length;
      return { min: count, max: count };
    }
    default:
      return { min: 0, max: 0 };
  }
}

/** @param {string} towerType */
function usesContinuousSprayPerHex(towerType) {
  return towerType === 'jet' || towerType === 'spread' || towerType === 'rain' || towerType === 'pulsing';
}

/**
 * Single per-hex power figure for the comparison modal (max upgrades).
 * Bomber uses the mean HP per bomb across its blast hexes.
 * @param {string} towerType
 */
function getTowerPowerPerHexStatValue(towerType) {
  switch (towerType) {
    case 'jet':
      return getTowerPower(MAX_LEVEL);
    case 'spread':
      return getSpreadTowerPower(MAX_LEVEL);
    case 'rain':
      return getRainPower(MAX_LEVEL);
    case 'pulsing':
      return getPulsingPower(MAX_LEVEL);
    case 'bomber': {
      const hexes = getBomberImpactZone(0, 0, MAX_LEVEL, 0);
      if (!hexes.length) return 0;
      const total = hexes.reduce(
        (sum, hex) => sum + getBomberPower(MAX_LEVEL) * hex.powerMultiplier,
        0
      );
      return total / hexes.length;
    }
    case 'sentinel':
      return getSentinelBaselinePowerPerImpactHex(MAX_LEVEL);
    case 'perimeter':
      return getPerimeterPower(MAX_LEVEL);
    case 'charge':
      return getChargePerHexPower(MAX_LEVEL, CHARGE_STATS_MODE);
    default:
      return 0;
  }
}

/** @param {number} n */
function formatRangeHexCount(n) {
  const v = formatDisplayHundredths(n);
  const num = Number(n);
  return `${v} hex${num === 1 ? '' : 'es'}`;
}

/** @param {string} towerType */
function buildTowerRangeStat(towerType) {
  const { min, max } = getTowerRangeBounds(towerType);
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  if (towerType === 'perimeter') {
    return {
      compare: hi,
      text: formatRangeHexCount(hi),
      title: `Target ring can be set from ${lo} to ${hi} hexes from the tower (${lo * 6}–${hi * 6} hexes on the ring).`,
    };
  }
  if (towerType === 'rain') {
    return {
      compare: hi,
      text: formatRangeHexCount(hi),
      title: `Covers all hexes within ${formatRangeHexCount(hi)} of the tower.`,
    };
  }
  return statFromRange(lo, hi, formatRangeHexCount);
}

/** @param {string} towerType */
function buildTowerAreaStat(towerType) {
  const { min, max } = getTowerAreaBounds(towerType);
  if (towerType === 'perimeter') {
    const minRing = CONFIG.PERIMETER_RING_MIN ?? 1;
    const maxRing = getMapMaxHexRing();
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    return {
      compare: (lo + hi) / 2,
      text: `${Math.round(lo)} - ${Math.round(hi)} hexes`,
      title: `Hexes hit over one full ring sweep—from ring ${minRing} (${formatHexCount(lo)}) to the map edge (ring ${maxRing}, ${formatHexCount(hi)}).`,
    };
  }
  return statFromRange(min, max, formatHexCount);
}

/** @param {string} towerType */
function buildTowerTotalPowerStat(towerType) {
  const value = getTowerPowerPerHexStatValue(towerType);
  const stat = statFromValue(value, formatHpPerHex);
  if (towerType === 'sentinel') {
    stat.title =
      'HP on each hex in a bomb’s 7-hex splash (attack power budget ÷ 7). Matches tower tooltips for comparing with other towers.';
    return stat;
  }
  if (towerType === 'bomber') {
    stat.title =
      'Average HP per bomb across all hexes in the blast (center hexes hit harder; outer rings are weaker).';
  } else if (usesContinuousSprayPerHex(towerType)) {
    stat.title = 'Sustained extinguishing on each covered hex (HP per second per hex).';
  } else {
    stat.title = 'HP delivered to each hex when a bomb hits it (before speed and ring timing).';
  }
  return stat;
}

/** @param {string} towerType */
function getTowerMaxSpeedAttackIntervalSeconds(towerType) {
  switch (towerType) {
    case 'pulsing':
      return getPulsingAttackInterval(MAX_LEVEL);
    case 'bomber':
      return getBomberAttackInterval(MAX_LEVEL);
    case 'sentinel':
      return getSentinelAttackInterval(MAX_LEVEL);
    case 'perimeter':
      return getPerimeterShotIntervalSeconds(MAX_LEVEL);
    case 'charge':
      return getChargeAttackInterval(MAX_LEVEL);
    default:
      return null;
  }
}

/** @param {string} towerType */
function buildTowerSpeedStat(towerType) {
  if (!TOWER_TYPES_WITH_SPEED.has(towerType)) return null;
  const interval = getTowerMaxSpeedAttackIntervalSeconds(towerType);
  if (interval == null || interval <= 0) return null;
  return {
    compare: 1 / interval,
    text: formatEveryInterval(interval),
    title: 'Time between attacks at max speed upgrade (no run power-ups).',
  };
}

/** @typedef {'hidden' | 'mystery' | 'visible'} TowerStatsCardMode */

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {string} towerType
 * @returns {TowerStatsCardMode}
 */
function getTowerStatsCardMode(gameState, towerType) {
  if (!isMetaItemUnlocked(gameState, towerType)) return 'hidden';
  const playerLevel = gameState?.player?.level ?? getPlayerLevel(gameState?.player?.xp ?? 0);
  const { unlocked } = getTowerUnlockStatus(towerType, playerLevel, null, false);
  return unlocked ? 'visible' : 'mystery';
}

/** @returns {Array<{ type: string, name: string, cost: number, totalPower: StatDisplay, range: StatDisplay, area: StatDisplay, health: StatDisplay, speed: StatDisplay | null, costStat: StatDisplay }>} */
export function computeTowerComparisonStats() {
  return TOWER_TYPES_BY_COST.map(({ type, cost }) => {
    const health = getTowerBaseHealth(type);
    return {
      type,
      name: type === 'charge' ? 'Charge Tower (Balance Mode)' : getTowerDisplayName(type),
      usage: TOWER_USAGE_SUMMARY[type] ?? '',
      description: TOWER_DESCRIPTION[type] ?? '',
      cost,
      totalPower: buildTowerTotalPowerStat(type),
      range: buildTowerRangeStat(type),
      area: buildTowerAreaStat(type),
      extinguishType: {
        compare: 0,
        text: getExtinguishTypeDisplayName(getTowerExtinguishType(type)),
      },
      health: statFromValue(health, formatHealth),
      speed: buildTowerSpeedStat(type),
      costStat: statFromValue(cost, formatCost),
    };
  });
}

/**
 * @param {number} value
 * @param {number} max
 */
function statBarWidthPercent(value, max) {
  if (!max || max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

/**
 * Visual-only bar width for stats where one outlier flattens everyone else (power, speed).
 * Keeps 0 → 0% and max → 100%; mid values get a concave boost (ratio^exponent, exponent < 1).
 * Displayed numeric labels stay exact — only the bar fill changes.
 */
const VISUAL_STAT_BAR_CURVE = {
  totalPower: 0.55,
  speed: 0.55,
};

/**
 * @param {number} value
 * @param {number} max
 * @param {'totalPower'|'speed'} statKey
 */
function visualStatBarWidthPercent(value, max, statKey) {
  const exponent = VISUAL_STAT_BAR_CURVE[statKey];
  if (exponent == null || exponent >= 1) return statBarWidthPercent(value, max);
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return Math.max(0, Math.min(100, 100 * Math.pow(ratio, exponent)));
}

/**
 * Fixed speed bar widths (modal only) so the slowest tower matches other short reference bars.
 * Charge max-level interval is honest in the label; bar aligns ~pulsing range / sentinel affordable.
 */
const SPEED_BAR_VISUAL_WIDTH_PCT = {
  charge: 5,
};

/**
 * @param {string} towerType
 * @param {number} compare
 * @param {number} max
 */
function getSpeedBarWidthPercent(towerType, compare, max) {
  const fixed = SPEED_BAR_VISUAL_WIDTH_PCT[towerType];
  if (Number.isFinite(fixed)) return Math.max(0, Math.min(100, fixed));
  return visualStatBarWidthPercent(compare, max, 'speed');
}

/** Budget bars use 5–100% so the most expensive tower still shows a sliver of color. */
const BUDGET_BAR_MIN_PCT = 5;

/** Visual-only budget bar tweaks (percentage points off the computed width). */
const BUDGET_BAR_VISUAL_ADJUST_PP = {
  spread: -10,
  rain: -20,
  pulsing: -25,
  perimeter: -25,
  bomber: -30,
  charge: -5,
  sentinel: 0,
};

/**
 * Budget bar: cheapest tower = full bar, most expensive ≈ BUDGET_BAR_MIN_PCT (inverse of cost scale).
 * @param {number} cost
 * @param {number} minCost
 * @param {number} maxCost
 */
function budgetBarWidthPercent(cost, minCost, maxCost) {
  const span = maxCost - minCost;
  if (span <= 0) return 100;
  const normalized = (maxCost - cost) / span;
  return BUDGET_BAR_MIN_PCT + normalized * (100 - BUDGET_BAR_MIN_PCT);
}

/**
 * @param {string} towerType
 * @param {number} cost
 * @param {number} minCost
 * @param {number} maxCost
 */
function getBudgetBarWidthPercent(towerType, cost, minCost, maxCost) {
  const adjust = BUDGET_BAR_VISUAL_ADJUST_PP[towerType] ?? 0;
  const pct = budgetBarWidthPercent(cost, minCost, maxCost) + adjust;
  return Math.max(BUDGET_BAR_MIN_PCT, Math.min(100, pct));
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
export function renderTowerStatsModal(gameState) {
  const list = document.getElementById('towerStatsList');
  if (!list) return;

  const gs = gameState || (typeof window !== 'undefined' ? window.gameState : null);
  const allStats = computeTowerComparisonStats();
  const stats = allStats
    .map((tower) => ({
      ...tower,
      cardMode: getTowerStatsCardMode(gs, tower.type),
    }))
    .filter((tower) => tower.cardMode !== 'hidden');

  // Always scale bars against every tower in the game (including meta-/level-locked),
  // so unlocked towers leave headroom for discovery.
  const minCost = Math.min(...allStats.map((s) => s.cost));
  const maxCost = Math.max(...allStats.map((s) => s.cost));
  const maxima = {
    totalPower: Math.max(...allStats.map((s) => s.totalPower.compare), 1),
    range: Math.max(...allStats.map((s) => s.range.compare), 1),
    area: Math.max(...allStats.map((s) => s.area.compare), 1),
    health: Math.max(...allStats.map((s) => s.health.compare), 1),
    speed: Math.max(
      ...allStats.filter((s) => s.speed).map((s) => s.speed.compare),
      1
    ),
  };

  list.replaceChildren();

  for (const tower of stats) {
    const isMystery = tower.cardMode === 'mystery';
    const row = document.createElement('div');
    row.className = isMystery ? 'tower-stats-row tower-stats-row--mystery' : 'tower-stats-row';
    row.dataset.towerType = tower.type;

    const iconSlot = document.createElement('div');
    const centeredTypes = new Set(['rain', 'pulsing', 'sentinel', 'perimeter', 'charge']);
    iconSlot.className = centeredTypes.has(tower.type)
      ? 'tower-stats-icon-slot tower-stats-icon-slot--centered'
      : 'tower-stats-icon-slot';
    if (isMystery) {
      iconSlot.classList.add('tower-stats-icon-slot--mystery');
      iconSlot.setAttribute('role', 'img');
      iconSlot.setAttribute('aria-label', 'Undiscovered tower');
      iconSlot.textContent = '?';
    } else {
      iconSlot.setAttribute('role', 'img');
      iconSlot.setAttribute('aria-label', tower.name);
      if (typeof window.createTowerIconHTML === 'function') {
        iconSlot.innerHTML = window.createTowerIconHTML(tower.type, MAX_LEVEL, MAX_LEVEL, false);
      }
      wireShopStyleTowerTooltip(iconSlot, tower.type, tower.cost, gs);
    }

    const body = document.createElement('div');
    body.className = 'tower-stats-body';

    const title = document.createElement('div');
    title.className = 'tower-stats-row-title';
    title.textContent = isMystery ? '???' : tower.name;
    body.appendChild(title);

    for (const { key, label, color, periodicOnly } of STAT_ROWS) {
      if (periodicOnly && !TOWER_TYPES_WITH_SPEED.has(tower.type)) continue;
      const statKey = key === 'cost' ? 'costStat' : key;
      const stat = tower[statKey];
      if (!stat) continue;
      const pct = isMystery
        ? 0
        : key === 'cost'
          ? getBudgetBarWidthPercent(tower.type, tower.cost, minCost, maxCost)
          : key === 'speed'
            ? getSpeedBarWidthPercent(tower.type, stat.compare, maxima[key])
            : key === 'totalPower'
              ? visualStatBarWidthPercent(stat.compare, maxima[key], key)
              : statBarWidthPercent(stat.compare, maxima[key]);

      const statRow = document.createElement('div');
      statRow.className = 'tower-stats-metric';

      const statLabel = document.createElement('span');
      statLabel.className = 'tower-stats-metric-label';
      statLabel.style.color = color;
      statLabel.textContent = label;

      const barWrap = document.createElement('span');
      barWrap.className = 'tower-stats-metric-bar-wrap';

      const track = document.createElement('span');
      track.className = 'tower-stats-metric-track';
      track.setAttribute('aria-hidden', 'true');

      const fill = document.createElement('span');
      fill.className = 'tower-stats-metric-fill';
      fill.dataset.targetWidth = pct.toFixed(2);
      fill.style.width = '0%';
      fill.style.background = color;

      track.appendChild(fill);
      barWrap.appendChild(track);

      const statValue = document.createElement('span');
      statValue.className = 'tower-stats-metric-value';
      statValue.style.color = color;
      statValue.textContent = isMystery ? '???' : stat.text;
      if (!isMystery && stat.title) {
        statValue.title = stat.title;
        statValue.classList.add('tower-stats-metric-value--varies');
      }

      statRow.appendChild(statLabel);
      statRow.appendChild(barWrap);
      statRow.appendChild(statValue);
      body.appendChild(statRow);
    }

    if (!isMystery) {
      const typeRow = document.createElement('div');
      typeRow.className = 'tower-stats-extinguish-type';
      typeRow.innerHTML =
        `<span class="tower-stats-usage-label">Type:</span> ` +
        formatExtinguishTypeValueHtml(getTowerExtinguishType(tower.type), 'stats');
      body.appendChild(typeRow);
    }

    if (!isMystery && tower.usage) {
      const usageRow = document.createElement('div');
      usageRow.className = 'tower-stats-usage';
      usageRow.innerHTML = `<span class="tower-stats-usage-label">Usage:</span> ${tower.usage}`;
      body.appendChild(usageRow);
    }

    if (!isMystery && tower.description) {
      const descriptionRow = document.createElement('div');
      descriptionRow.className = 'tower-stats-description';
      descriptionRow.textContent = tower.description;
      body.appendChild(descriptionRow);
    }

    row.appendChild(iconSlot);
    row.appendChild(body);
    list.appendChild(row);
  }
}

/**
 * @param {HTMLElement} el
 * @param {string} towerType
 * @param {number} cost
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
function wireShopStyleTowerTooltip(el, towerType, cost, gameState) {
  const gs = gameState || window.gameState;
  const tooltipSystem = gs?.inputHandler?.tooltipSystem;
  if (!tooltipSystem?.getTowerTooltipContentForInventory) return;

  const showTip = (clientX, clientY) => {
    const html = tooltipSystem.getTowerTooltipContentForInventory(
      { type: towerType, rangeLevel: MAX_LEVEL, powerLevel: MAX_LEVEL },
      gs,
      { cost }
    );
    tooltipSystem.show(html, clientX, clientY - 16, { allowInTutorial: true });
  };

  el.addEventListener('mouseenter', (e) => showTip(e.clientX, e.clientY));
  el.addEventListener('mousemove', (e) => {
    tooltipSystem.updateMousePosition?.(e.clientX, e.clientY);
  });
  el.addEventListener('mouseleave', () => tooltipSystem.hide?.());
}

/**
 * Animate all stat bars from 0 → target width (ease-out). Call after the modal is shown.
 * @param {ParentNode | null | undefined} [root]
 */
function animateTowerStatBars(root) {
  const list = root || document.getElementById('towerStatsList');
  if (!list) return;
  const fills = list.querySelectorAll('.tower-stats-metric-fill');
  fills.forEach((fill) => {
    const target = fill.dataset.targetWidth;
    if (target == null) return;
    fill.style.width = `${target}%`;
  });
}

/**
 * Top-left details control on shop/inventory tower cards (visible on card hover).
 * Opens the tower statistics comparison modal.
 * @param {HTMLElement} cardEl
 * @param {import('../main.js').GameState} gameState
 */
export function attachTowerDetailsButton(cardEl, gameState) {
  if (!cardEl) return;

  cardEl.querySelector('.tower-details-btn')?.remove();

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tower-details-btn';
  btn.setAttribute('aria-label', 'View tower statistics');
  btn.innerHTML = '<img src="assets/images/ui/icon-details.png" alt="" draggable="false" />';

  const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
  const detailsTooltipHtml =
    '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.4;">Click to view tower statistics</div>';

  const showDetailsTooltip = (clientX, clientY) => {
    tooltipSystem?.show?.(detailsTooltipHtml, clientX, clientY - 12);
  };

  const restoreCardTooltipIfNeeded = (relatedTarget) => {
    if (!tooltipSystem || !relatedTarget || !cardEl.contains(relatedTarget) || btn.contains(relatedTarget)) {
      return;
    }
    const rect = cardEl.getBoundingClientRect();
    cardEl.dispatchEvent(
      new MouseEvent('mouseenter', {
        bubbles: false,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top,
      })
    );
  };

  btn.addEventListener('mouseenter', (e) => {
    e.stopPropagation();
    const gs = gameState || window.gameState;
    if (gs?.tutorialMode) return;
    showDetailsTooltip(e.clientX, e.clientY);
  });
  btn.addEventListener('mouseleave', (e) => {
    tooltipSystem?.hide?.();
    restoreCardTooltipIfNeeded(e.relatedTarget);
  });
  btn.addEventListener('mousemove', (e) => {
    e.stopPropagation();
    const gs = gameState || window.gameState;
    if (gs?.tutorialMode) return;
    showDetailsTooltip(e.clientX, e.clientY);
  });

  // Inventory tower pick/drag uses mousedown — don't start placement from this control.
  btn.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    e.preventDefault();
  });

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    const gs = gameState || window.gameState;
    if (!gs || gs.scenarioMode || gs.tutorialMode) return;
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('button1');
    }
    tooltipSystem?.hide?.();
    openTowerStatsModal(gs);
  });

  cardEl.appendChild(btn);
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
export function openTowerStatsModal(gameState) {
  const modal = document.getElementById('towerStatsModal');
  if (!modal) return;
  renderTowerStatsModal(gameState);
  const scroll = modal.querySelector('.tower-stats-list-wrap');
  if (scroll) scroll.scrollTop = 0;
  modal.classList.add('active', 'upgrade-token-mask');
  playModalEnterAnimation(modal);
  modal.style.pointerEvents = 'auto';
  modal.setAttribute('aria-hidden', 'false');
  mountInfoScreenHero(modal, 'towerStats');
  // Double rAF so the browser paints width:0 before transitioning to the target.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => animateTowerStatBars(modal));
  });
}

export function closeTowerStatsModal(onDone) {
  const modal = document.getElementById('towerStatsModal');
  if (!modal) {
    onDone?.();
    return;
  }
  const gs = window.gameState;
  gs?.inputHandler?.tooltipSystem?.hide?.();
  closeModalOverlay(modal, {
    extraRemove: ['upgrade-token-mask'],
    onDone: () => {
      modal.setAttribute('aria-hidden', 'true');
      onDone?.();
    },
  });
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {(el: HTMLElement, text: string, options?: object) => void} [bindTooltip]
 */
export function wireTowerStatsModal(gameState, bindTooltip) {
  const modal = document.getElementById('towerStatsModal');
  const closeBtn = document.getElementById('closeTowerStatsBtn');
  const headerBtn = document.getElementById('towerStatsHeaderBtn');

  const tooltipText =
    'Shows health and shields for all towers currently placed on the map. Click to view general tower stats comparison.';

  if (headerBtn) {
    if (bindTooltip) {
      bindTooltip(headerBtn, tooltipText, { allowInTutorial: true });
    } else {
      headerBtn.setAttribute('data-tooltip', tooltipText);
    }
    if (headerBtn.dataset.towerStatsHeaderBound !== '1') {
      headerBtn.dataset.towerStatsHeaderBound = '1';
      headerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gs = gameState || window.gameState;
        if (!gs || gs.scenarioMode) return;
        openTowerStatsModal(gs);
      });
    }
  }

  if (closeBtn && closeBtn.dataset.towerStatsCloseBound !== '1') {
    closeBtn.dataset.towerStatsCloseBound = '1';
    closeBtn.addEventListener('click', () => closeTowerStatsModal());
  }

  if (modal && modal.dataset.towerStatsOverlayBound !== '1') {
    modal.dataset.towerStatsOverlayBound = '1';
    modal.addEventListener('click', (e) => {
      if (e.target !== modal) return;
      closeTowerStatsModal();
    });
  }
}
