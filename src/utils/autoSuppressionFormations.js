import { CONFIG, getSuppressionBombMaxLevel, getSuppressionBombImpactZone, clampSuppressionBombLevel } from '../config.js';
import {
  getNeighbors,
  getHexInDirection,
  hexKey,
  hexDistance,
  isInBounds,
  axialToPixel,
} from './hexMath.js';
import {
  AUTO_TOSS_SETTLE_SFX_OPTIONS,
  heroThrowSpecFromOptions,
  HERO_TOSS_BOUNCE_TOTAL_MS,
  scheduleHeroThrowSettledSfx,
} from '../systems/currencyItemSystem.js';
import { rngSim } from './rng.js';

/** @typedef {'hexagon'|'defender'|'burning'|'water'|'hunter'|'protector'|'vortex'|'chaos'} AutoSuppressionFormation */

const HEX_CORNER_INWARD_STEPS = 4;

/** Last bomb in a batch must land (incl. bounces) before the 3-2-1 explosion UI ends (~3s). */
const AUTO_SUPPRESSION_TOSS_BATCH_DEADLINE_MS = 3000;

/**
 * Stagger + duration caps so a batch of bomb tosses finishes within {@link AUTO_SUPPRESSION_TOSS_BATCH_DEADLINE_MS}.
 * @param {number} batchSize
 * @returns {{ staggerMs: number, durationCapMs: number, minDurationMs: number } | null}
 */
function computeAutoSuppressionThrowSchedule(batchSize) {
  if (!Number.isFinite(batchSize) || batchSize <= 1) return null;

  const lastIndex = batchSize - 1;
  const arcBudgetMs = AUTO_SUPPRESSION_TOSS_BATCH_DEADLINE_MS - HERO_TOSS_BOUNCE_TOTAL_MS;
  const minStaggerMs = 0;
  const minDurationMs = 520;

  let durationCapMs = Math.min(1280, arcBudgetMs);
  let staggerMs = Math.min(
    110,
    Math.max(minStaggerMs, Math.floor((arcBudgetMs - durationCapMs) / lastIndex))
  );
  durationCapMs = Math.min(1280, arcBudgetMs - lastIndex * staggerMs);
  if (durationCapMs < minDurationMs) {
    durationCapMs = minDurationMs;
    staggerMs = Math.max(minStaggerMs, Math.floor((arcBudgetMs - durationCapMs) / lastIndex));
    durationCapMs = Math.min(1280, arcBudgetMs - lastIndex * staggerMs);
    durationCapMs = Math.max(minDurationMs, durationCapMs);
  }
  if (lastIndex * staggerMs + durationCapMs > arcBudgetMs) {
    staggerMs = 0;
    durationCapMs = Math.min(1280, arcBudgetMs);
    durationCapMs = Math.max(minDurationMs, durationCapMs);
  }

  return { staggerMs, durationCapMs, minDurationMs: Math.min(520, durationCapMs) };
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {number} fromQ
 * @param {number} fromR
 * @param {Set<string>} reserved
 * @returns {{ q: number, r: number } | null}
 */
export function findNearestPlaceableBombHex(gameState, fromQ, fromR, reserved) {
  const grid = gameState?.gridSystem;
  const bombSys = gameState?.suppressionBombSystem;
  if (!grid || !bombSys) return null;

  const maxRing = Math.floor(CONFIG.MAP_SIZE / 2) + 2;
  for (let ring = 0; ring <= maxRing; ring++) {
  const probes = ring === 0 ? [{ q: fromQ, r: fromR }] : getRingCandidates(fromQ, fromR, ring);
    for (const { q, r } of probes) {
      if (!grid.getHex(q, r)) continue;
      const key = hexKey(q, r);
      if (reserved.has(key)) continue;
      if (bombSys.canPlaceSuppressionBomb(q, r)) return { q, r };
    }
  }
  return null;
}

/**
 * Hexes within suppression radius that can hold a bomb and include the target feature hex.
 * @param {import('../main.js').GameState} gameState
 * @param {number} featureQ
 * @param {number} featureR
 * @param {number} bombLevel
 * @param {Set<string>} reserved
 */
function findBombHexCoveringFeature(gameState, featureQ, featureR, bombLevel, reserved) {
  const grid = gameState?.gridSystem;
  const bombSys = gameState?.suppressionBombSystem;
  if (!grid || !bombSys) return null;

  const level = clampSuppressionBombLevel(bombLevel);
  const zone = getSuppressionBombImpactZone(0, 0, level);
  const maxRadius = Math.max(...zone.map((h) => hexDistance(0, 0, h.q, h.r)), 0);

  /** @type {Array<{ q: number, r: number, score: number }>} */
  const candidates = [];

  for (let ring = 0; ring <= maxRadius + 2; ring++) {
    for (const probe of ring === 0 ? [{ q: featureQ, r: featureR }] : getRingCandidates(featureQ, featureR, ring)) {
      if (!grid.getHex(probe.q, probe.r)) continue;
      const key = hexKey(probe.q, probe.r);
      if (reserved.has(key)) continue;
      if (!bombSys.canPlaceSuppressionBomb(probe.q, probe.r)) continue;
      const impact = getSuppressionBombImpactZone(probe.q, probe.r, level);
      const hits = impact.some((h) => h.q === featureQ && h.r === featureR);
      if (!hits) continue;
      const score = hexDistance(probe.q, probe.r, featureQ, featureR);
      candidates.push({ q: probe.q, r: probe.r, score });
    }
    if (candidates.length) break;
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => a.score - b.score || a.q - b.q || a.r - b.r);
  return { q: candidates[0].q, r: candidates[0].r };
}

/** @returns {Array<{ q: number, r: number }>} */
function getRingCandidates(centerQ, centerR, ring) {
  const results = [];
  let currentQ = centerQ;
  let currentR = centerR - ring;
  const directions = [
    { dq: 1, dr: 0 },
    { dq: 0, dr: 1 },
    { dq: -1, dr: 1 },
    { dq: -1, dr: 0 },
    { dq: 0, dr: -1 },
    { dq: 1, dr: -1 },
  ];
  for (let side = 0; side < 6; side++) {
    for (let i = 0; i < ring; i++) {
      results.push({ q: currentQ, r: currentR });
      currentQ += directions[side].dq;
      currentR += directions[side].dr;
    }
  }
  return results;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {AutoSuppressionFormation} formation
 * @param {{ useAllLevels?: boolean, sourceLevel?: number }} [bombOptions]
 * @returns {Array<{ q: number, r: number }>}
 */
export function getFormationTargetHexes(gameState, formation, bombOptions = {}) {
  const grid = gameState?.gridSystem;
  if (!grid) return [];
  const useAllLevels = bombOptions.useAllLevels === true;
  const sourceLevel = clampSuppressionBombLevel(bombOptions.sourceLevel ?? 1);

  switch (formation) {
    case 'hexagon':
      return getHexagonFormationTargets(gameState);
    case 'defender':
      return getDefenderFormationTargets(gameState);
    case 'burning':
      return getAdjacentToMapObjects(gameState, (hex) => !!hex?.hasBurningVault);
    case 'water':
      return getAdjacentToMapObjects(gameState, (hex) => !!hex?.hasWaterTank);
    case 'hunter':
      return getEntranceFormationTargets(gameState, 'dungeon');
    case 'protector':
      return getEntranceFormationTargets(gameState, 'dig');
    case 'vortex':
      return getVortexFormationTargets(gameState);
    case 'chaos':
      return getChaosFormationTargets(gameState, useAllLevels, sourceLevel);
    default:
      return [];
  }
}

/**
 * @param {import('../main.js').GameState} gameState
 * @returns {Array<{ q: number, r: number }>}
 */
function getHexagonFormationTargets(gameState) {
  const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
  const targets = [];
  for (let dir = 0; dir < 6; dir++) {
    const corner = getHexInDirection(0, 0, dir, halfSize);
    if (!isInBounds(corner.q, corner.r)) continue;
    const inwardDir = (dir + 3) % 6;
    const spot = getHexInDirection(corner.q, corner.r, inwardDir, HEX_CORNER_INWARD_STEPS);
    if (gameState.gridSystem?.getHex(spot.q, spot.r)) {
      targets.push(spot);
    }
  }
  return targets;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @returns {Array<{ q: number, r: number }>}
 */
function getDefenderFormationTargets(gameState) {
  const grid = gameState.gridSystem;
  const townHexes = grid?.getTownHexes?.() || [];
  const keys = new Set();
  /** @type {Array<{ q: number, r: number }>} */
  const targets = [];

  const push = (q, r) => {
    const key = hexKey(q, r);
    if (keys.has(key)) return;
    if (!grid.getHex(q, r)) return;
    keys.add(key);
    targets.push({ q, r });
  };

  for (const town of townHexes) {
    push(town.q, town.r);
    for (const n of getNeighbors(town.q, town.r)) {
      push(n.q, n.r);
    }
  }
  return targets;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {(hex: object) => boolean} onHex
 * @returns {Array<{ q: number, r: number }>}
 */
function getAdjacentToMapObjects(gameState, onHex) {
  const grid = gameState.gridSystem;
  if (!grid?.getAllHexes) return [];
  const keys = new Set();
  /** @type {Array<{ q: number, r: number }>} */
  const targets = [];

  for (const hex of grid.getAllHexes()) {
    if (!onHex(hex)) continue;
    for (const n of getNeighbors(hex.q, hex.r)) {
      const key = hexKey(n.q, n.r);
      if (keys.has(key)) continue;
      if (!grid.getHex(n.q, n.r)) continue;
      keys.add(key);
      targets.push({ q: n.q, r: n.r });
    }
  }
  return targets;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {'dungeon'|'dig'} kind
 * @returns {Array<{ q: number, r: number }>}
 */
function getEntranceFormationTargets(gameState, kind) {
  const grid = gameState.gridSystem;
  const bombSys = gameState.suppressionBombSystem;
  if (!grid || !bombSys) return [];

  const features =
    kind === 'dungeon'
      ? gameState.dungeonEntranceSystem?.getAllItems?.()?.filter((e) => e?.isActive !== false) || []
      : gameState.digSiteSystem?.getAllDigSites?.()?.filter((s) => s?.isActive !== false) || [];

  /** @type {Array<{ q: number, r: number, featureQ: number, featureR: number, adjacent: boolean }>} */
  const targets = [];

  for (const feature of features) {
    const fq = feature.q;
    const fr = feature.r;
    const openAdjacent = [];
    for (const n of getNeighbors(fq, fr)) {
      if (bombSys.canPlaceSuppressionBomb(n.q, n.r)) {
        openAdjacent.push(n);
      }
    }
    if (openAdjacent.length) {
      for (const n of openAdjacent) {
        targets.push({ q: n.q, r: n.r, featureQ: fq, featureR: fr, adjacent: true });
      }
    } else {
      targets.push({ q: fq, r: fr, featureQ: fq, featureR: fr, adjacent: false });
    }
  }
  return targets;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @returns {Array<{ q: number, r: number }>}
 */
function getVortexFormationTargets(gameState) {
  const items = gameState.vortexSystem?.getAllItems?.()?.filter((v) => v?.isActive !== false) || [];
  return items.map((v) => ({ q: v.q, r: v.r }));
}

/**
 * @param {import('../main.js').GameState} gameState
 * @returns {Array<{ q: number, r: number }>}
 */
function getChaosFormationTargets(gameState, useAllLevels, sourceLevel) {
  const bombSys = gameState.suppressionBombSystem;
  const grid = gameState.gridSystem;
  if (!bombSys || !grid?.getAllHexes) return [];

  const open = grid.getAllHexes().filter((hex) => bombSys.canPlaceSuppressionBomb(hex.q, hex.r));
  rngSim().shuffle(open);
  const bombCount = countEligibleInventoryBombs(gameState, useAllLevels, sourceLevel);
  return open.slice(0, bombCount).map((h) => ({ q: h.q, r: h.r }));
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {AutoSuppressionFormation} formation
 * @param {object} rawTarget
 * @param {number} bombLevel
 * @param {Set<string>} reserved
 * @returns {{ q: number, r: number } | null}
 */
function resolveFormationPlacementSpot(gameState, formation, rawTarget, bombLevel, reserved) {
  const bombSys = gameState?.suppressionBombSystem;
  if (!bombSys) return null;

  const target = /** @type {{ q: number, r: number, featureQ?: number, featureR?: number, adjacent?: boolean }} */ (
    rawTarget
  );
  const isEntranceFormation = formation === 'hunter' || formation === 'protector';

  if (isEntranceFormation && target.adjacent === false) {
    const fq = target.featureQ ?? target.q;
    const fr = target.featureR ?? target.r;
    return (
      findBombHexCoveringFeature(gameState, fq, fr, bombLevel, reserved) ||
      findNearestPlaceableBombHex(gameState, fq, fr, reserved)
    );
  }
  if (isEntranceFormation && target.adjacent && bombSys.canPlaceSuppressionBomb(target.q, target.r)) {
    return { q: target.q, r: target.r };
  }
  return (
    (bombSys.canPlaceSuppressionBomb(target.q, target.r) ? { q: target.q, r: target.r } : null) ||
    findNearestPlaceableBombHex(gameState, target.q, target.r, reserved)
  );
}

/**
 * How many bombs this formation would place right now (dry run).
 * @param {import('../main.js').GameState} gameState
 * @param {AutoSuppressionFormation} formation
 * @param {boolean} useAllLevels
 * @param {number} sourceLevel
 */
export function countAutoSuppressionFormationPlacements(gameState, formation, useAllLevels, sourceLevel) {
  const bombSys = gameState?.suppressionBombSystem;
  if (!bombSys) return 0;

  const level = clampSuppressionBombLevel(sourceLevel);
  let bombsLeft = countEligibleInventoryBombs(gameState, useAllLevels, level);
  if (bombsLeft <= 0) return 0;

  if (formation === 'chaos') {
    const grid = gameState.gridSystem;
    const openCount = grid?.getAllHexes
      ? grid.getAllHexes().filter((hex) => bombSys.canPlaceSuppressionBomb(hex.q, hex.r)).length
      : 0;
    return Math.min(bombsLeft, openCount);
  }

  const bombOptions = { useAllLevels, sourceLevel: level };
  const targets = getFormationTargetHexes(gameState, formation, bombOptions);
  if (!targets.length) return 0;

  const reserved = new Set();
  let wouldPlace = 0;

  for (const rawTarget of targets) {
    if (bombsLeft <= 0) break;
    const spot = resolveFormationPlacementSpot(gameState, formation, rawTarget, level, reserved);
    if (!spot) continue;
    const key = hexKey(spot.q, spot.r);
    if (reserved.has(key) || !bombSys.canPlaceSuppressionBomb(spot.q, spot.r)) continue;
    reserved.add(key);
    wouldPlace += 1;
    bombsLeft -= 1;
  }

  return wouldPlace;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {boolean} useAllLevels
 * @param {number} sourceLevel
 */
export function countEligibleInventoryBombs(gameState, useAllLevels, sourceLevel) {
  const bombs = gameState?.player?.inventory?.purchasedSuppressionBombs;
  if (!Array.isArray(bombs)) return 0;
  let n = 0;
  for (const b of bombs) {
    if (!isBombEligibleForAuto(b, useAllLevels, sourceLevel)) continue;
    n += 1;
  }
  return n;
}

/**
 * @param {object|null|undefined} bomb
 * @param {boolean} useAllLevels
 * @param {number} sourceLevel
 */
function isBombEligibleForAuto(bomb, useAllLevels, sourceLevel) {
  if (!bomb) return false;
  const raw = Math.floor(Number(bomb.level) || 1);
  if (raw === 5) return false;
  const level = clampSuppressionBombLevel(raw);
  if (level > getSuppressionBombMaxLevel()) return false;
  if (!useAllLevels && level !== clampSuppressionBombLevel(sourceLevel)) return false;
  return true;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {boolean} useAllLevels
 * @param {number} sourceLevel
 * @returns {number} inventory index, or -1
 */
export function pickBombInventoryIndex(gameState, useAllLevels, sourceLevel) {
  const bombs = gameState?.player?.inventory?.purchasedSuppressionBombs;
  if (!Array.isArray(bombs)) return -1;
  /** @type {number[]} */
  const indices = [];
  for (let i = 0; i < bombs.length; i++) {
    if (isBombEligibleForAuto(bombs[i], useAllLevels, sourceLevel)) indices.push(i);
  }
  if (!indices.length) return -1;
  return rngSim().pick(indices);
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {object} hex
 * @param {number} staggerIndex
 */
export function buildAutoSuppressionHeroThrow(gameState, hex, staggerIndex, throwSchedule = null) {
  const to = axialToPixel(hex.q, hex.r);
  const origin = gameState?.renderer?.getInventoryThrowOriginWorld?.();
  const fromX = Number.isFinite(origin?.x) ? origin.x : to.x + 200;
  const fromY = Number.isFinite(origin?.y) ? origin.y : to.y;
  const dist = Math.hypot(to.x - fromX, to.y - fromY);
  let durationMs = Math.round(Math.max(720, Math.min(1280, 480 + dist * 0.62)));
  const staggerMs = throwSchedule?.staggerMs ?? 110;
  if (throwSchedule) {
    durationMs = Math.min(durationMs, throwSchedule.durationCapMs);
    durationMs = Math.max(throwSchedule.minDurationMs, durationMs);
  }
  return heroThrowSpecFromOptions({
    fromX,
    fromY,
    durationMs,
    spin: rngSim().next() < 0.5 ? -1 : 1,
    delayMs: staggerIndex * staggerMs,
  });
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {AutoSuppressionFormation} formation
 * @param {boolean} useAllLevels
 * @param {number} sourceLevel
 * @param {{ animate?: boolean }} [options]
 */
export function applyAutoSuppressionFormation(gameState, formation, useAllLevels, sourceLevel, options = {}) {
  const bombSys = gameState?.suppressionBombSystem;
  const inventory = gameState?.player?.inventory?.purchasedSuppressionBombs;
  if (!bombSys || !Array.isArray(inventory)) {
    return { placed: 0, skipped: 0 };
  }

  const bombOptions = { useAllLevels, sourceLevel };
  const targets = getFormationTargetHexes(gameState, formation, bombOptions);
  if (formation === 'chaos' && !targets.length) {
    return { placed: 0, skipped: 0 };
  }

  const level = clampSuppressionBombLevel(sourceLevel);
  const throwSchedule = options.animate
    ? computeAutoSuppressionThrowSchedule(
        countAutoSuppressionFormationPlacements(gameState, formation, useAllLevels, level)
      )
    : null;

  const reserved = new Set();
  let placed = 0;
  let skipped = 0;
  let stagger = 0;

  if (formation === 'chaos') {
    for (const target of targets) {
      const bombIndex = pickBombInventoryIndex(gameState, useAllLevels, sourceLevel);
      if (bombIndex < 0) break;
      const bomb = inventory[bombIndex];
      const key = hexKey(target.q, target.r);
      if (reserved.has(key) || !bombSys.canPlaceSuppressionBomb(target.q, target.r)) {
        skipped += 1;
        continue;
      }
      const heroThrow = options.animate
        ? buildAutoSuppressionHeroThrow(gameState, target, stagger, throwSchedule)
        : undefined;
      const bombId = bombSys.placeSuppressionBomb(target.q, target.r, bomb.level, {
        totalUses: bomb.totalUses,
        usesRemaining: bomb.usesRemaining,
        heroThrow,
      });
      if (!bombId) {
        skipped += 1;
        continue;
      }
      const placedBomb = bombSys.getSuppressionBomb?.(bombId);
      if (placedBomb?.heroThrow) {
        scheduleHeroThrowSettledSfx(
          'suppression_place',
          placedBomb,
          { volume: 0.625, ...AUTO_TOSS_SETTLE_SFX_OPTIONS },
          stagger * 6
        );
      }
      inventory.splice(bombIndex, 1);
      reserved.add(key);
      gameState.runStats?.recordItemPlacedOnMap?.('suppression_bomb', {
        level: bomb.level,
        q: target.q,
        r: target.r,
        autoSuppression: true,
        formation,
      });
      placed += 1;
      stagger += 1;
    }
    return { placed, skipped };
  }

  for (const rawTarget of targets) {
    const bombIndex = pickBombInventoryIndex(gameState, useAllLevels, sourceLevel);
    if (bombIndex < 0) break;

    const bomb = inventory[bombIndex];
    const spot = resolveFormationPlacementSpot(gameState, formation, rawTarget, bomb.level, reserved);

    if (!spot) {
      skipped += 1;
      continue;
    }

    const key = hexKey(spot.q, spot.r);
    if (reserved.has(key) || !bombSys.canPlaceSuppressionBomb(spot.q, spot.r)) {
      skipped += 1;
      continue;
    }

    const heroThrow = options.animate
      ? buildAutoSuppressionHeroThrow(gameState, spot, stagger, throwSchedule)
      : undefined;
    const bombId = bombSys.placeSuppressionBomb(spot.q, spot.r, bomb.level, {
      totalUses: bomb.totalUses,
      usesRemaining: bomb.usesRemaining,
      heroThrow,
    });
    if (!bombId) {
      skipped += 1;
      continue;
    }

    const placedBomb = bombSys.getSuppressionBomb?.(bombId);
    if (placedBomb?.heroThrow) {
      scheduleHeroThrowSettledSfx(
        'suppression_place',
        placedBomb,
        { volume: 0.625, ...AUTO_TOSS_SETTLE_SFX_OPTIONS },
        stagger * 6
      );
    }

    inventory.splice(bombIndex, 1);
    reserved.add(key);
    gameState.runStats?.recordItemPlacedOnMap?.('suppression_bomb', {
      level: bomb.level,
      q: spot.q,
      r: spot.r,
      autoSuppression: true,
      formation,
    });
    placed += 1;
    stagger += 1;
  }

  return { placed, skipped };
}