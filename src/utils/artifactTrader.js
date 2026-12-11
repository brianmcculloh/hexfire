/**
 * Artifact trader: per-run want list + helpers (UI mount in WaveSystem).
 * Wants: 6 individuals (left), 3 pairs + 3 multi-want rows (right). The last multi-want row is 3 items, or
 * (33% chance) 4 from one of the 4-item sets. Pair/multi set exclusivity: pair sets differ from
 * the three “right column” multi-want sets. Rewards are drawn from CONFIG.ARTIFACT_TRADER_REWARD_POOLS per size.
 */

import {
  CONFIG,
  getArtifactById,
  getArtifactsBySet,
  getSuppressionBombTotalUses,
  clampSuppressionBombLevel,
  getPowerUpGraphicFilename,
  ARTIFACT_SET_IDS,
  applyCurrencyGainBonuses,
  getMovementTokenShopCost,
  getPermanentPowerUpShopPurchaseCost,
  getUpgradePlanShopCost,
  getTownUpgradeShopCost,
  getTowerRepairShopCost,
  getEscalatingShopBulkCost,
  getShieldShopCost,
  getSuppressionBombShopCost,
  getShieldPurchasesForLevel,
  getSuppressionBombPurchasesForLevel,
  getSuppressionBombMaxLevel,
  clampShieldLevel,
  getShieldItemSpriteFilename,
  getSuppressionBundleItemSpritePath,
  getTowerUnlockStatus,
  pickRandomSuppressionBundleLevel,
} from '../config.js';
import { createModalFloatingImage, createModalFloatingText } from './modal.js';
import { grantTreeJuice } from './treeJuiceUI.js';
import {
  grantShopPricePass,
  getPassIdFromRewardBundle,
  getShopPricePassDef,
  isShopPricePassType,
} from './shopPricePasses.js';
import { rngLoot } from './rng.js';
import { isMetaItemUnlocked } from './metaProgression.js';
import {
  filterRewardBundleParts,
  isWeightedRewardBundlePoolRowEligible,
  isWeightedRewardUnlockedInRun,
} from './rewardPoolUnlocks.js';
import { grantSixagons } from '../systems/sixagonSystem.js';
import { maybeRevealItem } from './itemReveal.js';
import { assetUrl } from './assetUrl.js';
import { createTutorialPointerArrow } from './tutorialPointerArrow.js';

function shuffleInPlace(arr) {
  return rngLoot().shuffle(arr);
}

/** Pick `count` distinct artifact ids from a single set (no global uniqueness). */
function pickDistinctIdsFromSet(setId, count) {
  const defs = getArtifactsBySet(setId);
  if (!defs || defs.length < count) return null;
  const ids = defs.map((d) => d.id).filter(Boolean);
  shuffleInPlace(ids);
  return ids.slice(0, count);
}

/** Chance the last right-column multi-want row is a 4-item set instead of a triple. */
const TRADER_LAST_ROW_FOUR_PROB = 1 / 3;
const TRADER_INDIVIDUAL_COUNT = 6;
const TRADER_PAIR_COUNT = 3;
/** Right-column multi-want rows (triples, with the last optionally a quad). */
const TRADER_MULTI_COUNT = 3;

/**
 * A reward bundle: array of parts, each { type, count, ... } — one icon per part, with an xN count when n > 1.
 * @param {string} poolKey
 * @param {{ gameState?: object|null, blockedPassIds?: Set<string> }} [options]
 * @returns {object[]}
 */
function pickRandomRewardFromPool(poolKey, options = {}) {
  const { gameState = null, blockedPassIds = new Set() } = options;
  const ownedPasses = new Set(gameState?.player?.runShopPricePasses || []);
  const blocked = new Set([...blockedPassIds, ...ownedPasses]);

  const pool = CONFIG.ARTIFACT_TRADER_REWARD_POOLS?.[poolKey];
  if (Array.isArray(pool) && pool.length > 0) {
    // Legacy shape: pool is array of reward bundles; uniform random.
    if (Array.isArray(pool[0])) {
      const eligible = pool.filter((bundle) => !traderRewardRowBlocked(bundle, blocked, gameState));
      const pickFrom = eligible.length > 0
        ? eligible
        : pool.filter((bundle) => !traderRewardRowBlocked(bundle, blocked, gameState));
      if (pickFrom.length === 0) {
        return [{ type: 'upgrade_plans', count: 1 }];
      }
      const legacy = rngLoot().pick(pickFrom);
      if (Array.isArray(legacy) && legacy.length > 0) {
        const filtered = filterRewardBundleParts(gameState, legacy);
        if (filtered.length > 0) return filtered;
      }
    }
    // Weighted shape: [{ weight, rewards: [...] }, ...]
    const eligibleRows = pool.filter(
      (row) =>
        isWeightedRewardBundlePoolRowEligible(gameState, row) &&
        !traderRewardRowBlocked(row?.rewards, blocked, gameState)
    );
    // Never fall back to rows that contain an already-used pass on this trader screen.
    const rows = eligibleRows.length > 0
      ? eligibleRows
      : pool.filter((row) => !traderRewardRowBlocked(row?.rewards, blocked, gameState));
    if (rows.length === 0) {
      return [{ type: 'upgrade_plans', count: 1 }];
    }
    const totalWeight = rows.reduce((sum, row) => sum + (row?.weight || 1), 0);
    if (totalWeight > 0) {
      let roll = rngLoot().nextFloat() * totalWeight;
      for (const row of rows) {
        roll -= (row?.weight || 1);
        if (roll <= 0 && Array.isArray(row?.rewards) && row.rewards.length > 0) {
          const filtered = filterRewardBundleParts(gameState, row.rewards);
          if (filtered.length > 0) return filtered;
        }
      }
      // Float leftover after the last row, or a zero-reward row: use the last valid pool entry.
      for (let i = rows.length - 1; i >= 0; i--) {
        if (Array.isArray(rows[i]?.rewards) && rows[i].rewards.length > 0) {
          const filtered = filterRewardBundleParts(gameState, rows[i].rewards);
          if (filtered.length > 0) return filtered;
        }
      }
    }
  }
  return [{ type: 'upgrade_plans', count: 1 }];
}

function isRewardPartOk(p) {
  return p && typeof p === 'object' && typeof p.type === 'string' && p.type.length > 0;
}

function isSuperchargerRewardType(type) {
  return type === 'supercharger' || type === 'superchargers';
}

function rewardBundleHasLockedSuperchargers(rewards, gameState) {
  if (isMetaItemUnlocked(gameState, 'supercharger')) return false;
  if (!Array.isArray(rewards)) return false;
  return rewards.some((part) => isSuperchargerRewardType(part?.type));
}

function rewardBundleHasBlockedPass(rewards, blockedPassIds) {
  if (!Array.isArray(rewards) || !blockedPassIds?.size) return false;
  for (const part of rewards) {
    if (part?.type && isShopPricePassType(part.type) && blockedPassIds.has(part.type)) {
      return true;
    }
  }
  return false;
}

function rewardBundleHasLockedPoolParts(rewards, gameState) {
  if (!Array.isArray(rewards)) return false;
  return rewards.some(
    (part) => part?.type && part.type !== 'permanent_power_up_random' && !isWeightedRewardUnlockedInRun(gameState, part)
  );
}

function traderRewardRowBlocked(rewards, blockedPassIds, gameState) {
  return rewardBundleHasBlockedPass(rewards, blockedPassIds)
    || rewardBundleHasLockedSuperchargers(rewards, gameState)
    || rewardBundleHasLockedPoolParts(rewards, gameState);
}

function rewardPartMergeKey(part) {
  if (!part?.type) return null;
  if (isShopPricePassType(part.type)) return `pass:${part.type}`;
  if (part.type === 'shield' || part.type === 'suppression_bomb') {
    return `${part.type}:${part.level || 1}`;
  }
  if (part.type === 'permanent_power_up') return `${part.type}:${part.powerUpId || ''}`;
  if (isSuperchargerRewardType(part.type)) return 'supercharger';
  if (part.type === 'specialty_plans' || part.type === 'specialty_plan') return 'specialty_plans';
  if (part.type === 'repair_supplies' || part.type === 'tower_repair') return 'repair_supplies';
  return part.type;
}

function cloneRewardPart(part) {
  if (part == null) return part;
  return JSON.parse(JSON.stringify(part));
}

/** Merge a substitute into an existing same-type part, or append. */
function mergeRewardPartIntoBundle(bundle, part) {
  if (!isRewardPartOk(part)) return bundle;
  if (isShopPricePassType(part.type)) {
    bundle.push(cloneRewardPart(part));
    return bundle;
  }
  const key = rewardPartMergeKey(part);
  const existing = bundle.find((p) => rewardPartMergeKey(p) === key);
  if (!existing) {
    bundle.push(cloneRewardPart(part));
    return bundle;
  }
  if (part.type === 'currency' || existing.type === 'currency') {
    const sum = (x) => (Number(x.amount) || 0) * (x.count > 0 ? Math.floor(x.count) : 1);
    existing.amount = sum(existing) + sum(part);
    existing.count = 1;
    return bundle;
  }
  const a = existing.count > 0 ? Math.floor(existing.count) : 1;
  const b = part.count > 0 ? Math.floor(part.count) : 1;
  existing.count = a + b;
  return bundle;
}

/**
 * Headline (first) parts from trader pools, excluding blocked passes and locked superchargers.
 * @param {Set<string>} blockedPassIds
 * @param {object|null} gameState
 * @returns {{ poolKey: string, weight: number, part: object }[]}
 */
function collectTraderHeadlineCandidates(blockedPassIds, gameState) {
  const pools = CONFIG.ARTIFACT_TRADER_REWARD_POOLS || {};
  const candidates = [];
  for (const [poolKey, pool] of Object.entries(pools)) {
    if (!Array.isArray(pool) || pool.length === 0) continue;
    for (const row of pool) {
      const rewards = Array.isArray(row) ? row : row?.rewards;
      if (!Array.isArray(rewards) || rewards.length === 0) continue;
      if (traderRewardRowBlocked(rewards, blockedPassIds, gameState)) continue;
      const headline = rewards[0];
      if (!isRewardPartOk(headline)) continue;
      if (isShopPricePassType(headline.type) && blockedPassIds.has(headline.type)) continue;
      if (isSuperchargerRewardType(headline.type) && rewardBundleHasLockedSuperchargers([headline], gameState)) {
        continue;
      }
      candidates.push({
        poolKey,
        weight: Number(row?.weight) > 0 ? row.weight : 1,
        part: headline,
      });
    }
  }
  return candidates;
}

function pickWeightedHeadlineCandidate(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const totalWeight = candidates.reduce((sum, c) => sum + (c.weight || 1), 0);
  if (totalWeight <= 0) return candidates[0];
  let roll = rngLoot().nextFloat() * totalWeight;
  for (const c of candidates) {
    roll -= (c.weight || 1);
    if (roll <= 0) return c;
  }
  return candidates[candidates.length - 1];
}

/**
 * One powerful non-duplicate item from trader reward pools (same pool first, then any).
 * Prefers a type not already in the kept remainder of the bundle.
 */
function pickPassSubstitutePart(poolKey, blockedPassIds, gameState, keptTypes = new Set()) {
  const candidates = collectTraderHeadlineCandidates(blockedPassIds, gameState);
  const inPool = candidates.filter((c) => c.poolKey === poolKey);
  const base = inPool.length > 0 ? inPool : candidates;
  const distinct = keptTypes.size > 0
    ? base.filter((c) => !keptTypes.has(rewardPartMergeKey(c.part)))
    : base;
  const pickFrom = distinct.length > 0 ? distinct : base;
  const picked = pickWeightedHeadlineCandidate(pickFrom);
  if (picked?.part) return cloneRewardPart(picked.part);
  return { type: 'upgrade_plans', count: 3 };
}

/**
 * Swap blocked pass parts in place; keep the rest of the bundle (e.g. keep upgrade plans ×2).
 */
function replaceBlockedPassesInBundle(bundle, poolKey, blockedPassIds, gameState) {
  let current = Array.isArray(bundle) ? bundle.map(cloneRewardPart) : [];
  for (let guard = 0; guard < 8; guard++) {
    const passIdx = current.findIndex(
      (p) => p?.type && isShopPricePassType(p.type) && blockedPassIds.has(p.type)
    );
    if (passIdx < 0) break;
    const kept = current.filter((_, i) => i !== passIdx);
    const keptTypes = new Set(kept.map((p) => rewardPartMergeKey(p)).filter(Boolean));
    const sub = pickPassSubstitutePart(poolKey, blockedPassIds, gameState, keptTypes);
    current = mergeRewardPartIntoBundle(kept, sub);
    const subPid = isShopPricePassType(sub?.type) ? sub.type : null;
    if (subPid) blockedPassIds.add(subPid);
  }
  return current.length > 0 ? current : [{ type: 'upgrade_plans', count: 1 }];
}

/** @param {object} wants */
function wantsHasDuplicatePasses(wants) {
  const seen = new Set();
  const rows = [
    ...(wants?.individuals || []),
    ...(wants?.pairs || []),
    ...(wants?.triples || []),
  ];
  for (const row of rows) {
    const pid = getPassIdFromRewardBundle(row?.reward);
    if (!pid) continue;
    if (seen.has(pid)) return true;
    seen.add(pid);
  }
  return false;
}

/**
 * Ensure each shop price pass appears on at most one unclaimed trader row, and never
 * if the player already owns that pass (specialty mastery, prior trade, etc.).
 * Only the pass is swapped; other parts of the locked bundle stay. Completed trades are left alone.
 * @param {object} wants
 * @param {object|null} [gameState]
 */
function sanitizeArtifactTraderWantPassUniqueness(wants, gameState = null) {
  if (!wants) return wants;
  const blockedPassIds = new Set(gameState?.player?.runShopPricePasses || []);

  const completedKeys = new Set(gameState?.player?.inventory?.artifactTraderCompletedTrades || []);

  const fixBundle = (bundle, poolKey) => {
    let current = replaceBlockedPassesInBundle(
      Array.isArray(bundle) ? bundle : [{ type: 'upgrade_plans', count: 1 }],
      poolKey,
      blockedPassIds,
      gameState
    );
    if (rewardBundleHasLockedSuperchargers(current, gameState)) {
      current = current.filter((p) => !isSuperchargerRewardType(p?.type));
      if (current.length === 0) {
        current = pickRandomRewardFromPool(poolKey, { gameState, blockedPassIds });
      }
    }
    const pid = getPassIdFromRewardBundle(current);
    if (pid) blockedPassIds.add(pid);
    return current.length > 0 ? current : [{ type: 'upgrade_plans', count: 1 }];
  };

  const maybeFix = (row, ids, poolKey) => {
    if (!row) return;
    if (completedKeys.has(makeTradeRowKey(ids))) return;
    row.reward = fixBundle(row.reward, poolKey);
  };

  for (const row of wants.individuals || []) {
    maybeFix(row, [row.artifactId], 'single');
  }
  for (const row of wants.pairs || []) {
    maybeFix(row, row.ids, 'pair');
  }
  for (const row of wants.triples || []) {
    const poolKey = row?.ids?.length >= 4 ? 'quad' : 'triple';
    maybeFix(row, row.ids, poolKey);
  }
  return wants;
}

/**
 * @returns {{
 *   individuals: { artifactId: string, reward: object[] }[],
 *   pairs: { set: string, ids: [string, string], reward: object[] }[],
 *   triples: { set: string, ids: string[], reward: object[] }[],
 * }}
 */
export function generateArtifactTraderWants(gameState = null) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const blockedPassIds = new Set();
    const pickFromPool = (poolKey) => {
      const reward = pickRandomRewardFromPool(poolKey, { gameState, blockedPassIds });
      const pid = getPassIdFromRewardBundle(reward);
      if (pid) blockedPassIds.add(pid);
      return reward;
    };

    const usedSets = new Set();
    const triples = [];
    let multiFail = false;

    // First (MULTI_COUNT - 1) multi-want rows are always triples from distinct sets.
    for (let i = 0; i < TRADER_MULTI_COUNT - 1; i++) {
      const eligible = ARTIFACT_SET_IDS.filter(
        (sid) => getArtifactsBySet(sid).length >= 3 && !usedSets.has(sid)
      );
      if (eligible.length < 1) {
        multiFail = true;
        break;
      }
      shuffleInPlace(eligible);
      const setId = eligible[0];
      const ids = pickDistinctIdsFromSet(setId, 3);
      if (!ids) {
        multiFail = true;
        break;
      }
      usedSets.add(setId);
      triples.push({ set: setId, ids, reward: pickFromPool('triple') });
    }
    if (multiFail) continue;

    // Last multi-want row: ~33% chance of a quad (if a free 4-item set exists), else a triple.
    const useFourOnLast = rngLoot().nextFloat() < TRADER_LAST_ROW_FOUR_PROB;
    const quadOnlyEligible = ARTIFACT_SET_IDS.filter(
      (sid) => !usedSets.has(sid) && getArtifactsBySet(sid).length >= 4
    );
    const tripleOnlyEligible = ARTIFACT_SET_IDS.filter(
      (sid) => !usedSets.has(sid) && getArtifactsBySet(sid).length >= 3
    );

    let lastSet;
    let lastIds;
    /** @type {'triple' | 'quad'} */
    let lastPoolKey;

    if (useFourOnLast && quadOnlyEligible.length > 0) {
      shuffleInPlace(quadOnlyEligible);
      lastSet = quadOnlyEligible[0];
      const ids4 = pickDistinctIdsFromSet(lastSet, 4);
      if (!ids4) continue;
      lastIds = ids4;
      lastPoolKey = 'quad';
    } else {
      if (tripleOnlyEligible.length < 1) continue;
      shuffleInPlace(tripleOnlyEligible);
      lastSet = tripleOnlyEligible[0];
      const idsB = pickDistinctIdsFromSet(lastSet, 3);
      if (!idsB) continue;
      lastIds = idsB;
      lastPoolKey = 'triple';
    }
    usedSets.add(lastSet);
    triples.push({ set: lastSet, ids: lastIds, reward: pickFromPool(lastPoolKey) });

    const pairEligible = ARTIFACT_SET_IDS.filter(
      (sid) => getArtifactsBySet(sid).length >= 2 && !usedSets.has(sid)
    );
    shuffleInPlace(pairEligible);
    if (pairEligible.length < TRADER_PAIR_COUNT) continue;

    const pairs = [];
    let pairFail = false;
    for (let i = 0; i < TRADER_PAIR_COUNT; i++) {
      const setId = pairEligible[i];
      const pids = pickDistinctIdsFromSet(setId, 2);
      if (!pids) {
        pairFail = true;
        break;
      }
      pairs.push({ set: setId, ids: [pids[0], pids[1]], reward: pickFromPool('pair') });
    }
    if (pairFail) continue;

    const allArtifactIds = (CONFIG.ARTIFACTS || [])
      .map((a) => a && a.id)
      .filter((id) => id && getArtifactById(id));
    if (allArtifactIds.length < TRADER_INDIVIDUAL_COUNT) continue;
    const indPool = [...allArtifactIds];
    shuffleInPlace(indPool);
    const indIds = indPool.slice(0, TRADER_INDIVIDUAL_COUNT);
    const individuals = indIds.map((artifactId) => ({
      artifactId,
      reward: pickFromPool('single'),
    }));

    const result = {
      individuals,
      pairs,
      triples,
    };
    if (wantsHasDuplicatePasses(result)) continue;
    return result;
  }
  const fallbackBlocked = new Set();
  const fallbackPick = (poolKey) => {
    const reward = pickRandomRewardFromPool(poolKey, { gameState, blockedPassIds: fallbackBlocked });
    const pid = getPassIdFromRewardBundle(reward);
    if (pid) fallbackBlocked.add(pid);
    return reward;
  };
  return {
    individuals: [
      { artifactId: 'ace_of_hearts', reward: fallbackPick('single') },
      { artifactId: 'backpack_red', reward: fallbackPick('single') },
      { artifactId: 'book_green', reward: fallbackPick('single') },
      { artifactId: 'die_blue', reward: fallbackPick('single') },
      { artifactId: 'key_1', reward: fallbackPick('single') },
      { artifactId: 'flag_yellow', reward: fallbackPick('single') },
    ],
    pairs: [
      { set: 'keys', ids: ['key_2', 'key_3'], reward: fallbackPick('pair') },
      { set: 'dice', ids: ['die_black', 'die_red'], reward: fallbackPick('pair') },
      { set: 'books', ids: ['book_red', 'book_blue'], reward: fallbackPick('pair') },
    ],
    triples: [
      { set: 'aces', ids: ['ace_of_diamonds', 'ace_of_clubs', 'ace_of_spades'], reward: fallbackPick('triple') },
      { set: 'medals', ids: ['medal_1', 'medal_2', 'medal_3'], reward: fallbackPick('triple') },
      { set: 'potions', ids: ['potion_green', 'potion_yellow', 'potion_pink', 'potion_red'], reward: fallbackPick('quad') },
    ],
  };
}

/**
 * Old format: individuals were string[]; rows had no `reward`. Rewrap with default upgrade plan rewards.
 * @returns {object|null} migrated wants, or null if not legacy
 */
function tryMigrateLegacyArtifactTraderWants(w) {
  if (!w || !Array.isArray(w.individuals) || w.individuals.length !== 5) return null;
  const first = w.individuals[0];
  if (first && typeof first === 'object' && first.artifactId) return null;
  if (typeof first !== 'string') return null;
  if (!Array.isArray(w.pairs) || w.pairs.length !== 3) return null;
  if (!Array.isArray(w.triples) || w.triples.length !== 2) return null;
  const def = [{ type: 'upgrade_plans', count: 1 }];
  const defR = () => JSON.parse(JSON.stringify(def));
  return {
    individuals: w.individuals.map((id) => ({ artifactId: id, reward: defR() })),
    pairs: w.pairs.map((p) => ({ set: p.set, ids: p.ids, reward: defR() })),
    triples: w.triples.map((t) => ({ set: t.set, ids: t.ids, reward: defR() })),
  };
}

function artifactTraderWantsShapeOk(w) {
  if (!w || typeof w !== 'object') return false;
  if (!Array.isArray(w.individuals) || w.individuals.length !== TRADER_INDIVIDUAL_COUNT) return false;
  if (!Array.isArray(w.pairs) || w.pairs.length !== TRADER_PAIR_COUNT) return false;
  if (!Array.isArray(w.triples) || w.triples.length !== TRADER_MULTI_COUNT) return false;

  for (const row of w.individuals) {
    if (!row || typeof row !== 'object' || !row.artifactId || !Array.isArray(row.reward) || !row.reward.length) {
      return false;
    }
    if (!row.reward.every(isRewardPartOk)) return false;
  }
  for (const p of w.pairs) {
    if (!p || !Array.isArray(p.ids) || p.ids.length !== 2 || !p.ids[0] || !p.ids[1]) return false;
    if (!Array.isArray(p.reward) || !p.reward.length || !p.reward.every(isRewardPartOk)) return false;
  }
  for (let i = 0; i < w.triples.length; i++) {
    const t = w.triples[i];
    if (!t || !Array.isArray(t.ids) || !Array.isArray(t.reward) || !t.reward.length) return false;
    if (!t.reward.every(isRewardPartOk)) return false;
    const isLast = i === w.triples.length - 1;
    if (isLast) {
      if (t.ids.length !== 3 && t.ids.length !== 4) return false;
    } else if (t.ids.length !== 3) {
      return false;
    }
  }
  return true;
}

export function ensureArtifactTraderWantsForRun(gameState) {
  const inv = gameState?.player?.inventory;
  if (!inv) return null;
  const legacy = tryMigrateLegacyArtifactTraderWants(inv.artifactTraderWants);
  if (legacy) {
    inv.artifactTraderWants = legacy;
  } else if (!artifactTraderWantsShapeOk(inv.artifactTraderWants)) {
    inv.artifactTraderWants = generateArtifactTraderWants(gameState);
    inv.artifactTraderCompletedTrades = [];
  }
  if (!Array.isArray(inv.artifactTraderCompletedTrades)) {
    inv.artifactTraderCompletedTrades = [];
  }
  sanitizeArtifactTraderWantPassUniqueness(inv.artifactTraderWants, gameState);
  return inv.artifactTraderWants;
}

/** Collected artifacts not yet acknowledged on the trader screen. */
function unseenCollectedArtifactIds(gameState) {
  const inv = gameState?.player?.inventory;
  if (!inv) return [];
  const col = Array.isArray(inv.collectedArtifactIds) ? inv.collectedArtifactIds : [];
  const ack = new Set(Array.isArray(inv.artifactTraderAcknowledgedIds) ? inv.artifactTraderAcknowledgedIds.map(String) : []);
  return col.filter((id) => id && getArtifactById(id) && !ack.has(String(id)));
}

function artifactTraderHasUnseenSoughtArtifacts(gameState) {
  return unseenCollectedArtifactIds(gameState).some((id) => isArtifactSoughtByTrader(gameState, id));
}

/** Persist that the post-wave trader screen has been shown at least once. */
export function markArtifactTraderIntroShown(gameState) {
  if (!gameState) return;
  gameState.meta = gameState.meta || {};
  if (gameState.meta.artifactTraderIntroShown) return;
  gameState.meta.artifactTraderIntroShown = true;
  if (typeof window !== 'undefined' && typeof window.saveUserSettings === 'function') {
    window.saveUserSettings();
  }
}

function artifactTraderIntroStillPending(gameState) {
  if (gameState?.meta?.artifactTraderIntroShown) return false;
  // Continue on the post-wave screen acknowledges every artifact held so far.
  const ack = gameState?.player?.inventory?.artifactTraderAcknowledgedIds;
  if (Array.isArray(ack) && ack.length > 0) {
    markArtifactTraderIntroShown(gameState);
    return false;
  }
  return unseenCollectedArtifactIds(gameState).length > 0;
}

export function artifactTraderShouldOffer(gameState, waveSystem) {
  if (!gameState || gameState.tutorialMode) return false;
  if (gameState.wave?.isScenario) return false;
  ensureArtifactTraderWantsForRun(gameState);
  // First collected artifact, even when the trader is not seeking it.
  // Not gated on the want list already being revealed — that flag can be set by a save
  // load or by opening the board early, and this screen still has to appear once.
  if (artifactTraderIntroStillPending(gameState)) return true;
  const firstGroup = CONFIG.ARTIFACT_SPAWN?.availableAtWaveGroup ?? 5;
  const wg = waveSystem?.currentWaveGroup ?? gameState.wave?.currentGroup ?? 1;
  if (wg < firstGroup) return false;
  return artifactTraderHasUnseenSoughtArtifacts(gameState);
}

export function artifactTraderAcknowledgeAllCollected(gameState) {
  const inv = gameState?.player?.inventory;
  if (!inv) return;
  const col = Array.isArray(inv.collectedArtifactIds) ? inv.collectedArtifactIds.map(String) : [];
  const prev = new Set(Array.isArray(inv.artifactTraderAcknowledgedIds) ? inv.artifactTraderAcknowledgedIds.map(String) : []);
  col.forEach((id) => prev.add(id));
  inv.artifactTraderAcknowledgedIds = [...prev];
}

/** True after the artifact trader modal has been shown this run (want list is visible in tooltips). */
export function artifactTraderWantsAreRevealed(gameState) {
  const inv = gameState?.player?.inventory;
  if (!inv) return false;
  return inv.artifactTraderWantsRevealed === true;
}

/** Call when the artifact trader screen is first displayed (locks in tooltip sought yes/no). */
export function revealArtifactTraderWants(gameState) {
  const inv = gameState?.player?.inventory;
  if (!inv) return;
  inv.artifactTraderWantsRevealed = true;
  if (typeof window !== 'undefined' && typeof window.updateInventory === 'function') {
    window.updateInventory();
  }
}

/**
 * All artifact ids the trader is seeking this run (singles + pair/triple/quad rows).
 * @param {object} [gameState]
 * @returns {Set<string>}
 */
export function getArtifactTraderSoughtArtifactIds(gameState) {
  const wants = gameState?.player?.inventory?.artifactTraderWants;
  const sought = new Set();
  if (!wants || typeof wants !== 'object') return sought;
  (wants.individuals || []).forEach((row) => {
    if (row?.artifactId) sought.add(String(row.artifactId));
  });
  (wants.pairs || []).forEach((row) => {
    (row?.ids || []).forEach((id) => {
      if (id) sought.add(String(id));
    });
  });
  (wants.triples || []).forEach((row) => {
    (row?.ids || []).forEach((id) => {
      if (id) sought.add(String(id));
    });
  });
  return sought;
}

export function isArtifactSoughtByTrader(gameState, artifactId) {
  if (!artifactId) return false;
  return getArtifactTraderSoughtArtifactIds(gameState).has(String(artifactId));
}

/** @returns {string} */
export function getArtifactTradedLabelColor() {
  return '#FF3333';
}

/**
 * Artifact ids surrendered in completed trader bounties this run.
 * @param {object} [gameState]
 * @returns {string[]}
 */
export function getTradedArtifactIds(gameState) {
  const completed = gameState?.player?.inventory?.artifactTraderCompletedTrades;
  if (!Array.isArray(completed)) return [];
  const ids = new Set();
  for (const key of completed) {
    if (key == null || key === '') continue;
    String(key)
      .split('|')
      .forEach((id) => {
        if (id) ids.add(String(id));
      });
  }
  return [...ids];
}

export function isArtifactTradedToTrader(gameState, artifactId) {
  if (!artifactId) return false;
  const s = String(artifactId);
  return getTradedArtifactIds(gameState).some((id) => id === s);
}

/**
 * @returns {{ label: string, value: string, color: string }}
 */
export function getArtifactTraderSoughtTooltipLine(gameState, artifactId) {
  const prefix = 'Sought by artifact trader: ';
  if (!artifactTraderWantsAreRevealed(gameState)) {
    return { label: prefix, value: '???', color: '#FFFFFF' };
  }
  const sought = isArtifactSoughtByTrader(gameState, artifactId);
  return {
    label: prefix,
    value: sought ? 'yes' : 'no',
    color: sought ? '#39FF14' : '#FF3333',
  };
}

function playerOwnsArtifactId(gameState, artifactId) {
  const col = gameState?.player?.inventory?.collectedArtifactIds;
  if (!Array.isArray(col)) return false;
  const s = String(artifactId);
  if (!col.some((id) => String(id) === s)) return false;
  if (isArtifactTradedToTrader(gameState, artifactId)) return false;
  const loaned = gameState?.player?.inventory?.loanedArtifactIds;
  if (Array.isArray(loaned) && loaned.some((id) => String(id) === s)) return false;
  return true;
}

/**
 * For pair/triple/quad bounties: an artifact counts toward the set if the player still holds it
 * OR already surrendered it in an individual (or other) trader claim this run. Singles still
 * require the item to be in hand at claim time.
 * @param {object} gameState
 * @param {string} artifactId
 * @returns {boolean}
 */
function artifactFulfilledForComboTrade(gameState, artifactId) {
  if (!artifactId) return false;
  const s = String(artifactId);
  const col = gameState?.player?.inventory?.collectedArtifactIds;
  if (!Array.isArray(col) || !col.some((id) => String(id) === s)) return false;
  if (playerOwnsArtifactId(gameState, artifactId)) return true;
  return isArtifactTradedToTrader(gameState, artifactId);
}

/** Every artifact portrait in the trader uses this pixel height (width auto). */
const TRADER_ARTIFACT_IMG_HEIGHT_PX = 58;
/** Same height for all want boxes; widths scale by set size. */
const TRADER_ARTIFACT_BOX_H = 100;
const TRADER_ARTIFACT_BOX_W_SINGLE = 108;
const TRADER_ARTIFACT_BOX_W_PAIR = 196;
const TRADER_ARTIFACT_BOX_W_TRIPLE = 244;
const TRADER_ARTIFACT_BOX_W_QUAD = 308;
const TRADER_ROW_ARROW_COL_W = 48;
const TRADER_ROW_COL_GAP = 12;
const TRADER_REWARD_ICON_H_PX = 52;
const TRADER_REWARD_COL_MAX_W_PX = 240;
const TRADER_REWARD_UNIT_GAP_PX = 10;
/** Tuck later reward icons over earlier ones so multi-item bundles read as a stack. */
const TRADER_REWARD_OVERLAP_PX = 12;
const TRADER_REWARD_WRAP_AT = 3;
/** Narrow reward rows still need room for the Claim button. */
const TRADER_CLAIM_BTN_MIN_W_PX = 72;
const TRADER_DIM_FILTER = 'brightness(0.38) saturate(0.92)';
const TRADER_DIM_FILTER_HEAVY = 'brightness(0.32) saturate(0.9)';
const TRADER_SET_PLUS_H_PX = 16;
const TRADER_SET_PLUS_RESERVE_W_PX = 18;

/** Horiz. padding 3+3; innerW uses total 6 so layout math matches the box. */
const TRADER_WANT_BOX_H_PAD_PX = 3;
const TRADER_WANT_BOX_INNER_W_SUB = TRADER_WANT_BOX_H_PAD_PX * 2;

function artifactTraderBoxStyle(widthPx, heightPx) {
  return `box-sizing: border-box; padding: ${TRADER_WANT_BOX_H_PAD_PX}px; width: ${widthPx}px; height: ${heightPx}px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;`;
}

function artifactImgElement(artifactId, maxWidthPx) {
  const def = getArtifactById(artifactId);
  if (!def) return null;
  const img = document.createElement('img');
  img.dataset.artifactId = String(artifactId);
  img.src = `assets/images/artifacts/${def.sprite}`;
  img.alt = def.name || artifactId;
  const mw = Math.max(40, Math.round(maxWidthPx));
  img.style.cssText = `height: ${TRADER_ARTIFACT_IMG_HEIGHT_PX}px; width: auto; max-width: ${mw}px; min-width: 0; object-fit: contain; cursor: inherit; flex-shrink: 1;`;
  img.classList.add('artifact-sprite-smooth');
  return img;
}

function createSetPlusElement() {
  const img = document.createElement('img');
  img.className = 'artifact-trader-set-plus';
  img.src = 'assets/images/ui/plus.png';
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.style.cssText = `height: ${TRADER_SET_PLUS_H_PX}px; width: auto; max-width: ${TRADER_SET_PLUS_RESERVE_W_PX}px; object-fit: contain; image-rendering: crisp-edges; flex-shrink: 0; pointer-events: none; cursor: inherit;`;
  return img;
}

function makeTradeRowKey(artifactIds) {
  return [...artifactIds].map(String).sort().join('|');
}

function isTradeRowCompleted(gameState, key) {
  const arr = gameState?.player?.inventory?.artifactTraderCompletedTrades;
  return Array.isArray(arr) && arr.includes(key);
}

function markTradeRowCompleted(gameState, key) {
  const inv = gameState?.player?.inventory;
  if (!inv) return;
  if (!Array.isArray(inv.artifactTraderCompletedTrades)) inv.artifactTraderCompletedTrades = [];
  if (!inv.artifactTraderCompletedTrades.includes(key)) inv.artifactTraderCompletedTrades.push(key);
}

function createArtifactBoxInnerFlex(direction, gapPx) {
  const inner = document.createElement('div');
  inner.className = 'artifact-trader-want-box-inner';
  inner.style.cssText = `display: flex; flex-direction: ${direction}; align-items: center; justify-content: center; gap: ${gapPx}px; width: 100%; height: 100%;`;
  return inner;
}

function createArtifactWantBox(artifactIds, _gameState, layout, boxWidthPx, boxHeightPx) {
  const n = Math.max(1, artifactIds.length);
  const innerW = Math.max(40, boxWidthPx - TRADER_WANT_BOX_INNER_W_SUB);
  const box = document.createElement('div');
  box.className = 'hud-card artifact-trader-want-box';
  box.style.cssText = artifactTraderBoxStyle(boxWidthPx, boxHeightPx);
  const g = layout.gap;

  if (n === 1) {
    const inner = createArtifactBoxInnerFlex(layout.direction, g);
    const el = artifactImgElement(artifactIds[0], Math.floor(innerW));
    if (el) inner.appendChild(el);
    box.appendChild(inner);
    return box;
  }

  const m = n - 1;
  const numGaps = 2 * n - 2;
  const availableForImages = innerW - m * TRADER_SET_PLUS_RESERVE_W_PX - numGaps * g;
  const maxW = Math.max(24, Math.floor(availableForImages / n));

  const inner = createArtifactBoxInnerFlex(layout.direction, g);
  artifactIds.forEach((aid, i) => {
    const el = artifactImgElement(aid, maxW);
    if (el) inner.appendChild(el);
    if (i < n - 1) inner.appendChild(createSetPlusElement());
  });
  box.appendChild(inner);
  return box;
}

function createTradeArrowElement() {
  return createTutorialPointerArrow({ direction: 'right', sizePx: 40 });
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {object[]} rewardBundle
 * @param {{ ignoreRunUnlockGates?: boolean }} [options] - Guaranteed rewards (e.g. specialty milestones) skip shop/wave gates.
 */
/** @param {import('../main.js').GameState | null | undefined} gameState */
function grantSuppressionBombBundleReward(gameState) {
  if (!gameState?.player) return;
  if (!Array.isArray(gameState.player.inventory?.purchasedSuppressionBombs)) {
    if (!gameState.player.inventory) gameState.player.inventory = {};
    gameState.player.inventory.purchasedSuppressionBombs = [];
  }
  if (!gameState.player.suppressionBombPurchasesByLevel || typeof gameState.player.suppressionBombPurchasesByLevel !== 'object') {
    gameState.player.suppressionBombPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  }
  const playerLevel = Math.max(1, Math.floor(Number(gameState.player.level) || 1));
  const unlockedLevels = [];
  for (let lv = 1; lv <= getSuppressionBombMaxLevel(); lv++) {
    if (!isMetaItemUnlocked(gameState, `suppression_bomb_${lv}`)) continue;
    if (!getTowerUnlockStatus('suppression_bomb', playerLevel, lv, false).unlocked) continue;
    unlockedLevels.push(lv);
  }
  const pool = unlockedLevels.length > 0 ? unlockedLevels : [1];
  const purchaseTracker = { ...gameState.player.suppressionBombPurchasesByLevel };
  for (let i = 0; i < 10; i++) {
    const level = pickRandomSuppressionBundleLevel(pool);
    const bought = Math.max(0, Math.floor(Number(purchaseTracker[level]) || 0));
    purchaseTracker[level] = bought + 1;
    const totalUses = getSuppressionBombTotalUses(level);
    gameState.player.inventory.purchasedSuppressionBombs.push({
      type: 'suppression_bomb',
      level,
      totalUses,
      usesRemaining: totalUses,
    });
  }
  gameState.player.suppressionBombPurchasesByLevel = purchaseTracker;
}

function applyRewardBundleToPlayer(gameState, rewardBundle, options = {}) {
  const ignoreRunUnlockGates = options.ignoreRunUnlockGates === true;
  for (const part of rewardBundle) {
    if (!part || !part.type) continue;
    if (!ignoreRunUnlockGates && !isWeightedRewardUnlockedInRun(gameState, part)) continue;
    const n = part.count != null && part.count > 0 ? Math.floor(part.count) : 1;
    if (part.type === 'upgrade_plans') {
      gameState.player.upgradePlans = (gameState.player.upgradePlans || 0) + n;
    } else if (part.type === 'currency') {
      const amt = part.amount != null && part.amount > 0 ? Number(part.amount) : 0;
      if (amt > 0) {
        const granted = applyCurrencyGainBonuses(amt * n, gameState);
        gameState.player.currency = (gameState.player.currency || 0) + granted;
      }
    } else if (part.type === 'permanent_power_up') {
      const powerUpId = part.powerUpId;
      if (!powerUpId || !CONFIG.POWER_UPS?.[powerUpId]) continue;
      if (!gameState.player.powerUps) gameState.player.powerUps = {};
      gameState.player.powerUps[powerUpId] = (gameState.player.powerUps[powerUpId] || 0) + n;
      if (powerUpId === 'tower_speed') {
        gameState.towerSystem?.refreshAllTowerAffectedHexes?.();
      }
      if (powerUpId === 'tower_health') {
        gameState.towerSystem?.refreshAllTowerMaxHealth?.();
      }
    } else if (part.type === 'shield') {
      const level = clampShieldLevel(part.level || 1);
      if (!Array.isArray(gameState.player?.inventory?.purchasedShields)) {
        gameState.player.inventory.purchasedShields = [];
      }
      for (let i = 0; i < n; i++) {
        gameState.player.inventory.purchasedShields.push({ type: 'shield', level });
      }
    } else if (part.type === 'suppression_bomb') {
      const level = clampSuppressionBombLevel(part.level || 1);
      if (!Array.isArray(gameState.player?.inventory?.purchasedSuppressionBombs)) {
        gameState.player.inventory.purchasedSuppressionBombs = [];
      }
      for (let i = 0; i < n; i++) {
        const totalUses = getSuppressionBombTotalUses(level);
        gameState.player.inventory.purchasedSuppressionBombs.push({ type: 'suppression_bomb', level, totalUses, usesRemaining: totalUses });
      }
    } else if (part.type === 'tree_juice') {
      grantTreeJuice(gameState, n);
    } else if (part.type === 'movement_token') {
      gameState.player.movementTokens = (gameState.player.movementTokens || 0) + n;
    } else if (part.type === 'repair_supplies' || part.type === 'tower_repair') {
      gameState.player.towerRepairs = (gameState.player.towerRepairs || 0) + n;
    } else if (part.type === 'supercharger' || part.type === 'superchargers') {
      gameState.player.superchargers = (gameState.player.superchargers || 0) + n;
    } else if (part.type === 'specialty_plans' || part.type === 'specialty_plan') {
      gameState.player.specialtyPlans = (gameState.player.specialtyPlans || 0) + n;
      maybeRevealItem(gameState, 'specialty_plans');
    } else if (isShopPricePassType(part.type)) {
      grantShopPricePass(gameState, part.type);
    } else if (part.type === 'sixagon') {
      grantSixagons(gameState, n);
    } else if (part.type === 'suppression_bundle') {
      for (let i = 0; i < n; i++) grantSuppressionBombBundleReward(gameState);
    }
  }
}

function rewardPartDisplayCount(part) {
  if (!part || !part.type) return 0;
  if (isShopPricePassType(part.type)) return 1;
  if (part.type === 'currency') {
    const n = part.count != null && part.count > 0 ? Math.floor(part.count) : 1;
    const amt = part.amount != null && part.amount > 0 ? Number(part.amount) : 0;
    return amt * n > 0 ? 1 : 0;
  }
  return part.count != null && part.count > 0 ? Math.floor(part.count) : 1;
}

function rewardUnitVisualWidth(part) {
  const n = rewardPartDisplayCount(part);
  if (n <= 0) return 0;
  // Counts sit under the icon; pass sprites are slightly wider than 1:1 at this height.
  if (isShopPricePassType(part.type)) return Math.round(TRADER_REWARD_ICON_H_PX * 1.1);
  return TRADER_REWARD_ICON_H_PX;
}

/**
 * @param {object} part
 * @param {number} unitIndex - index within a multi-count part (for unique nodes only)
 * @returns {HTMLImageElement|null}
 */
function createTraderRewardIconElement(part, unitIndex = 0, gameState = null) {
  if (!part || !part.type) return null;
  const n = part.count != null && part.count > 0 ? Math.floor(part.count) : 1;

  if (part.type === 'currency') {
    if (unitIndex > 0) return null;
    const amt = part.amount != null && part.amount > 0 ? Number(part.amount) : 0;
    const baseTotal = amt * n;
    const total = gameState ? applyCurrencyGainBonuses(baseTotal, gameState) : baseTotal;
    if (total <= 0) return null;
    const icon = document.createElement('img');
    icon.src = 'assets/images/items/currency.png';
    icon.alt = 'Currency';
    icon.dataset.traderReward = 'currency';
    icon.dataset.traderCurrencyAmount = String(total);
    icon.dataset.traderFloatText = `+$${total}`;
    icon.dataset.traderFloatColor = '#00FF88';
    return icon;
  }

  const img = document.createElement('img');
  if (part.type === 'upgrade_plans') {
    img.src = 'assets/images/items/upgrade_token.png';
    img.alt = 'Upgrade plans';
    img.dataset.traderReward = 'upgrade_plans';
  } else if (part.type === 'shield') {
    const level = clampShieldLevel(part.level || 1);
    img.src = `assets/images/items/${getShieldItemSpriteFilename(level)}`;
    img.alt = 'Shield';
    img.dataset.traderReward = 'shield';
    img.dataset.traderRewardLevel = String(level);
  } else if (part.type === 'suppression_bomb') {
    const level = clampSuppressionBombLevel(part.level || 1);
    img.src = `assets/images/items/suppression_${level}.png`;
    img.alt = 'Suppression bomb';
    img.dataset.traderReward = 'suppression_bomb';
    img.dataset.traderRewardLevel = String(level);
  } else if (part.type === 'tree_juice') {
    img.src = 'assets/images/items/town_defense.png';
    img.alt = 'Tree juice';
    img.dataset.traderReward = 'tree_juice';
  } else if (part.type === 'supercharger' || part.type === 'superchargers') {
    img.src = `assets/images/items/${CONFIG.TOWER_SUPERCHARGE?.sprite || 'supercharger.png'}`;
    img.alt = 'Superchargers';
    img.dataset.traderReward = 'supercharger';
  } else if (part.type === 'specialty_plans' || part.type === 'specialty_plan') {
    img.src = 'assets/images/items/special.png';
    img.alt = 'Specialty plans';
    img.dataset.traderReward = 'specialty_plans';
  } else if (part.type === 'movement_token') {
    img.src = 'assets/images/items/movement_token.png';
    img.alt = 'Movement token';
    img.dataset.traderReward = 'movement_token';
  } else if (part.type === 'repair_supplies' || part.type === 'tower_repair') {
    img.src = 'assets/images/items/repair.png';
    img.alt = 'Repair supplies';
    img.dataset.traderReward = 'repair_supplies';
  } else if (isShopPricePassType(part.type)) {
    const def = getShopPricePassDef(part.type);
    if (!def?.sprite) return null;
    img.src = `assets/images/items/${def.sprite}`;
    img.alt = def.name || part.type;
    img.dataset.traderReward = part.type;
  } else if (part.type === 'permanent_power_up') {
    const powerUpId = part.powerUpId;
    const gfx = powerUpId ? getPowerUpGraphicFilename(powerUpId) : null;
    if (!gfx) return null;
    img.src = `assets/images/power_ups/${gfx}`;
    img.alt = CONFIG.POWER_UPS?.[powerUpId]?.name || 'Power-up';
    img.dataset.traderReward = 'permanent_power_up';
    img.dataset.traderRewardPowerUpId = powerUpId;
  } else if (part.type === 'sixagon') {
    img.src = assetUrl('assets/images/items/sixagon.png');
    img.alt = 'Sixagon';
    img.dataset.traderReward = 'sixagon';
    img.dataset.traderFloatText = 'Sixagon';
    img.dataset.traderFloatColor = '#7AD7FF';
  } else if (part.type === 'suppression_bundle') {
    img.src = assetUrl(getSuppressionBundleItemSpritePath());
    img.alt = 'Suppression bundle';
    img.dataset.traderReward = 'suppression_bundle';
  } else {
    return null;
  }
  return img;
}

function styleTraderRewardIcon(img) {
  img.classList.add('collectible-sprite-smooth');
  img.style.cssText = `height: ${TRADER_REWARD_ICON_H_PX}px; width: auto; flex-shrink: 0; cursor: inherit;`;
  return img;
}

/**
 * Inventory / trader stack count color for a reward bundle part (matches collection card xN colors).
 * @param {object | null | undefined} part
 * @returns {string}
 */
export function getRewardPartStackCountColor(part) {
  if (!part?.type) return '#F1F5F9';
  const type = part.type;
  if (type === 'upgrade_plans') return '#ff67e7';
  if (type === 'movement_token') return '#4FC3F7';
  if (type === 'tree_juice') return '#00FF88';
  if (type === 'supercharger' || type === 'superchargers') return '#FFD24A';
  if (type === 'specialty_plans' || type === 'specialty_plan') return '#FDA801';
  if (type === 'shield') return CONFIG.COLOR_SHIELD || '#ff30cf';
  if (type === 'suppression_bomb' || type === 'suppression_bundle') return '#00D9FF';
  if (type === 'repair_supplies' || type === 'tower_repair') return '#9ae6b4';
  if (type === 'sixagon') return '#7AD7FF';
  if (type === 'hexelixir') return '#FF5CC8';
  if (type === 'emp') return '#00E5FF';
  if (type === 'currency') return '#00FF88';
  if (type === 'tower_sellback') return '#ff2d2d';
  if (type === 'parts_voucher') return '#f7d154';
  if (type === 'token_voucher') return '#4FC3F7';
  if (type === 'permanent_power_up') return '#FFFFFF';
  if (isShopPricePassType(type)) return '#f7d154';
  return '#F1F5F9';
}

function createTraderRewardUnit(part, gameState = null, options = {}) {
  const icon = createTraderRewardIconElement(part, 0, gameState);
  if (!icon) return null;
  styleTraderRewardIcon(icon);
  const unit = document.createElement('div');
  unit.className = 'artifact-trader-reward-unit';
  unit.appendChild(icon);
  const n = rewardPartDisplayCount(part);
  const showCount = part.type !== 'currency' && (n > 1 || options.alwaysShowCount);
  if (showCount && n > 0) {
    const countEl = document.createElement('span');
    countEl.className = 'artifact-trader-reward-count';
    countEl.dataset.traderRewardCountType = part.type;
    countEl.style.color = getRewardPartStackCountColor(part);
    countEl.textContent = `x${n}`;
    unit.appendChild(countEl);
  }
  return unit;
}

/**
 * Live shop-replacement value for a reward bundle.
 * Escalating shop items (upgrade plans, tree juice, repair supplies, movement tokens,
 * permanent power-ups) use the next sequential shop prices from current run state.
 * @param {object[]} bundle
 * @param {object|null} [gameState]
 * @returns {number}
 */
export function getRewardBundleCurrentShopValue(bundle, gameState = null) {
  if (!Array.isArray(bundle)) return 0;
  let total = 0;
  let tokenOffset = 0;
  let upgradePlanOffset = 0;
  let treeJuiceOffset = 0;
  let repairOffset = 0;
  const purchasedTokens = Math.max(0, Math.floor(Number(gameState?.player?.movementTokensPurchased) || 0));
  const upgradePlansPurchased = Math.max(0, Math.floor(Number(gameState?.player?.upgradePlansPurchased) || 0));
  const townUpgradesPurchased = Math.max(0, Math.floor(Number(gameState?.player?.townHealthUpgradesPurchased) || 0));
  const towerRepairsPurchased = Math.max(0, Math.floor(Number(gameState?.player?.towerRepairsPurchased) || 0));
  const powerPurchased = { ...(gameState?.player?.powerUpsPurchased || {}) };
  /** @type {Record<number, number>} */
  const shieldOwned = {};
  /** @type {Record<number, number>} */
  const bombOwned = {};
  shieldOwned[1] = getShieldPurchasesForLevel(gameState, 1);
  for (let lv = 1; lv <= getSuppressionBombMaxLevel(); lv++) {
    bombOwned[lv] = getSuppressionBombPurchasesForLevel(gameState, lv);
  }

  for (const part of bundle) {
    if (!part?.type) continue;
    const n = part.count != null && part.count > 0 ? Math.floor(part.count) : 1;
    if (part.type === 'currency') {
      const amt = part.amount != null && part.amount > 0 ? Number(part.amount) : 0;
      if (amt > 0) total += applyCurrencyGainBonuses(amt * n, gameState);
      continue;
    }
    if (part.type === 'upgrade_plans') {
      total += getEscalatingShopBulkCost(
        (count) => getUpgradePlanShopCost(count, gameState),
        upgradePlansPurchased + upgradePlanOffset,
        n
      );
      upgradePlanOffset += n;
      continue;
    }
    if (part.type === 'tree_juice') {
      total += getEscalatingShopBulkCost(
        (count) => getTownUpgradeShopCost(count, gameState),
        townUpgradesPurchased + treeJuiceOffset,
        n
      );
      treeJuiceOffset += n;
      continue;
    }
    if (part.type === 'repair_supplies' || part.type === 'tower_repair') {
      total += getEscalatingShopBulkCost(
        (count) => getTowerRepairShopCost(count, gameState),
        towerRepairsPurchased + repairOffset,
        n
      );
      repairOffset += n;
      continue;
    }
    if (isShopPricePassType(part.type)) {
      total += Number(getShopPricePassDef(part.type)?.shopValue) || 0;
      continue;
    }
    if (part.type === 'shield') {
      const level = clampShieldLevel(part.level || 1);
      let owned = Math.max(0, Math.floor(Number(shieldOwned[1]) || 0));
      for (let i = 0; i < n; i++) {
        total += getShieldShopCost(level, owned, gameState);
        owned += 1;
      }
      shieldOwned[1] = owned;
      continue;
    }
    if (part.type === 'suppression_bomb') {
      const level = clampSuppressionBombLevel(part.level || 1);
      let owned = Math.max(0, Math.floor(Number(bombOwned[level]) || 0));
      for (let i = 0; i < n; i++) {
        total += getSuppressionBombShopCost(level, owned, gameState);
        owned += 1;
      }
      bombOwned[level] = owned;
      continue;
    }
    if (part.type === 'movement_token') {
      total += getEscalatingShopBulkCost(
        (count) => getMovementTokenShopCost(count),
        purchasedTokens + tokenOffset,
        n
      );
      tokenOffset += n;
      continue;
    }
    if (part.type === 'permanent_power_up') {
      const id = part.powerUpId;
      if (!id || !CONFIG.POWER_UPS?.[id]) continue;
      let purchased = Math.max(0, Math.floor(Number(powerPurchased[id]) || 0));
      for (let i = 0; i < n; i++) {
        total += getPermanentPowerUpShopPurchaseCost(id, purchased);
        purchased += 1;
      }
      powerPurchased[id] = purchased;
      continue;
    }
    // Baseline shop-value used by ARTIFACT_TRADER_REWARD_POOLS / DUNGEON comments (not sold in shop).
    if (part.type === 'supercharger' || part.type === 'superchargers') {
      total += 5000 * n;
      continue;
    }
    if (part.type === 'specialty_plans' || part.type === 'specialty_plan') {
      total += 5000 * n;
    }
  }
  return Math.round(total);
}

function rewardUnitIsCurrency(unit) {
  return !!(unit?.querySelector && unit.querySelector("[data-trader-reward='currency']"));
}

/**
 * @param {object[]} rewardBundle
 * @param {object|null} [gameState]
 * @param {{ wrapAt?: number, overlapPx?: number, currencyOverlapPx?: number, unitGapPx?: number }} [options]
 *   wrapAt: max unique reward types per row (0 = never wrap)
 *   overlapPx: overlap subsequent units (e.g. time-specialty stacks)
 *   currencyOverlapPx: extra tuck when an item sits over currency (defaults to overlapPx)
 *   unitGapPx: gap between units when not overlapping
 *   alwaysShowCount: show x1 as well as x2+
 * @returns {HTMLElement}
 */
function buildArtifactTraderRewardRow(rewardBundle, gameState = null, options = {}) {
  const unitOpts = { alwaysShowCount: !!options.alwaysShowCount };
  const units = [];
  for (const part of rewardBundle || []) {
    if (!part || !part.type) continue;
    const unit = createTraderRewardUnit(part, gameState, unitOpts);
    if (unit) units.push(unit);
  }

  if (units.length === 0) {
    const fallback = createTraderRewardUnit({ type: 'upgrade_plans', count: 1 }, gameState, unitOpts);
    if (fallback) units.push(fallback);
  }

  const wrapAt = Number.isFinite(options.wrapAt) && options.wrapAt > 0 ? Math.floor(options.wrapAt) : 0;
  const overlapExplicit = Object.prototype.hasOwnProperty.call(options, 'overlapPx');
  const overlapPx = overlapExplicit
    ? (Number.isFinite(options.overlapPx) && options.overlapPx > 0 ? Number(options.overlapPx) : 0)
    : (units.length > 1 ? TRADER_REWARD_OVERLAP_PX : 0);
  const currencyOverlapPx = Number.isFinite(options.currencyOverlapPx) && options.currencyOverlapPx > 0
    ? Number(options.currencyOverlapPx)
    : overlapPx;
  const useOverlap = overlapPx > 0 || currencyOverlapPx > 0;
  const unitGapPx = useOverlap
    ? 0
    : (Number.isFinite(options.unitGapPx) ? Math.max(0, Number(options.unitGapPx)) : TRADER_REWARD_UNIT_GAP_PX);
  const row = document.createElement('div');
  row.className = 'artifact-trader-reward-row';
  if (useOverlap) row.classList.add('artifact-trader-reward-row--overlap');

  const overlapForUnit = (chunk, i) => {
    if (i <= 0) return 0;
    return rewardUnitIsCurrency(chunk[i - 1]) && !rewardUnitIsCurrency(chunk[i])
      ? currencyOverlapPx
      : overlapPx;
  };

  const appendUnitRow = (chunk) => {
    const stack = document.createElement('div');
    stack.className = 'artifact-trader-reward-stack';
    stack.style.cssText = `display: inline-flex; flex-direction: row; flex-wrap: nowrap; align-items: flex-start; justify-content: center; gap: ${unitGapPx}px;`;
    chunk.forEach((unit, i) => {
      const tuck = overlapForUnit(chunk, i);
      if (useOverlap) {
        unit.style.position = 'relative';
        unit.style.zIndex = String(i + 1);
        if (tuck > 0) unit.style.marginLeft = `-${tuck}px`;
      }
      stack.appendChild(unit);
    });
    row.appendChild(stack);
  };

  if (wrapAt && units.length > wrapAt) {
    row.style.cssText =
      `display: flex; flex-direction: column; flex-wrap: nowrap; align-items: center; justify-content: center; gap: ${overlapPx ? 0 : 4}px; min-height: 0; max-width: 100%; position: relative;`;
    for (let i = 0; i < units.length; i += wrapAt) {
      appendUnitRow(units.slice(i, i + wrapAt));
    }
    return row;
  }

  row.style.cssText =
    'display: flex; flex-direction: row; flex-wrap: nowrap; align-items: center; justify-content: center; gap: 0; min-height: 0; max-width: 100%; white-space: nowrap;';
  appendUnitRow(units);
  return row;
}

/**
 * Float-up reward visuals from a reward stack row (artifact trader claim, specialty milestone, etc.).
 * @param {ParentNode | null | undefined} rewardWrap
 */
export function playRewardBundleFloatAnimation(rewardWrap) {
  if (!rewardWrap) return;
  const floatTargets = rewardWrap.querySelectorAll("img:not([data-trader-reward='currency']), [data-trader-float-text]");
  floatTargets.forEach((el) => {
    const text = el.getAttribute('data-trader-float-text');
    if (text) {
      const color = el.getAttribute('data-trader-float-color') || '#FFFFFF';
      createModalFloatingText(el, text, color, 34, 1.6875, 40, 0);
      return;
    }
    if (el.tagName === 'IMG') {
      const h = Math.max(24, Math.round(el.getBoundingClientRect().height || 52));
      createModalFloatingImage(el, /** @type {HTMLImageElement} */ (el).src, h, 1.6875, 40, 0);
    }
  });

  rewardWrap.querySelectorAll('.accolade-stack-count--stack').forEach((el) => {
    const label = (el.textContent || '').trim();
    if (!label) return;
    const style = typeof window !== 'undefined' ? window.getComputedStyle(el) : null;
    const color = el.style.color || style?.color || '#FFFFFF';
    const fontSize = Math.max(
      18,
      Math.round(Number.parseFloat(style?.fontSize || '') || 23),
    );
    createModalFloatingText(el, label, color, fontSize, 1.6875, 40, 0);
  });
}

export {
  applyRewardBundleToPlayer,
  buildArtifactTraderRewardRow as buildRewardStackRow,
  wireTraderRewardTooltips,
};

function rewardBundleVisualWidth(bundle, wrapAt = TRADER_REWARD_WRAP_AT, overlapPx = TRADER_REWARD_OVERLAP_PX) {
  const parts = (Array.isArray(bundle) ? bundle : []).filter((part) => rewardPartDisplayCount(part) > 0);
  if (parts.length === 0) return TRADER_REWARD_ICON_H_PX;
  const widths = parts.map(rewardUnitVisualWidth);
  const at = Number.isFinite(wrapAt) && wrapAt > 0 ? Math.floor(wrapAt) : widths.length;
  const useOverlap = parts.length > 1 && Number.isFinite(overlapPx) && overlapPx > 0;
  const gap = useOverlap ? -overlapPx : TRADER_REWARD_UNIT_GAP_PX;
  let maxRow = 0;
  for (let i = 0; i < widths.length; i += at) {
    const chunk = widths.slice(i, i + at);
    const rowW = chunk.reduce((sum, w) => sum + w, 0)
      + Math.max(0, chunk.length - 1) * gap;
    if (rowW > maxRow) maxRow = rowW;
  }
  return maxRow;
}

function computeRewardColWidth(rewardBundle) {
  const bundle = Array.isArray(rewardBundle) && rewardBundle.length
    ? rewardBundle
    : [{ type: 'upgrade_plans', count: 1 }];
  const stackW = rewardBundleVisualWidth(bundle);
  return Math.min(
    TRADER_REWARD_COL_MAX_W_PX,
    Math.ceil(Math.max(stackW + 6, TRADER_CLAIM_BTN_MIN_W_PX))
  );
}

/** Shared reward-column width for a denomination so rows line up vertically. */
function maxRewardColWidthForBundles(bundles) {
  if (!Array.isArray(bundles) || bundles.length === 0) {
    return computeRewardColWidth(null);
  }
  return Math.max(...bundles.map((b) => computeRewardColWidth(b)));
}

function createTradeRow(artifactBoxEl, artifactIds, gameState, rowOpts = {}) {
  const wantColWidth = rowOpts.wantColWidth ?? artifactBoxEl.getBoundingClientRect?.().width ?? TRADER_ARTIFACT_BOX_W_SINGLE;
  const rewardColWidth = rowOpts.rewardColWidth ?? computeRewardColWidth(rowOpts.reward);
  const colGap = rowOpts.colGap ?? TRADER_ROW_COL_GAP;
  const maxRow = rowOpts.maxRowWidth
    ?? (Math.round(wantColWidth) + TRADER_ROW_ARROW_COL_W + rewardColWidth + colGap * 2);
  const rewardBundle = rowOpts.reward;
  const viewOnly = rowOpts.viewOnly === true;
  const key = makeTradeRowKey(artifactIds);
  const row = document.createElement('div');
  row.className = 'artifact-trader-trade-row';
  row.dataset.tradeKey = key;
  row._artifactIds = artifactIds;
  row._tradeKey = key;
  row.style.cssText = `display: grid; grid-template-columns: ${Math.round(wantColWidth)}px ${TRADER_ROW_ARROW_COL_W}px ${rewardColWidth}px; align-items: center; justify-content: start; column-gap: ${colGap}px; width: ${maxRow}px; max-width: ${maxRow}px;`;

  row.appendChild(artifactBoxEl);
  row.appendChild(createTradeArrowElement());

  const rewardCol = document.createElement('div');
  rewardCol.className = 'artifact-trader-reward-col';
  const rewardWrap = buildArtifactTraderRewardRow(
    Array.isArray(rewardBundle) && rewardBundle.length ? rewardBundle : [{ type: 'upgrade_plans', count: 1 }],
    gameState,
    { wrapAt: TRADER_REWARD_WRAP_AT, overlapPx: TRADER_REWARD_OVERLAP_PX },
  );
  rewardCol.appendChild(rewardWrap);
  const tradeBtn = document.createElement('button');
  tradeBtn.type = 'button';
  tradeBtn.className = 'artifact-trader-trade-btn choice-btn cta-button cta-yellow cta-small';
  tradeBtn.textContent = 'Claim';
  if (viewOnly) {
    tradeBtn.disabled = true;
    tradeBtn.setAttribute('aria-hidden', 'true');
    tradeBtn.style.display = 'none';
  }
  tradeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (viewOnly || tradeBtn.disabled) return;
    // Trigger floating visuals BEFORE row state refresh/hide so anchors keep correct viewport coordinates.
    playRewardBundleFloatAnimation(rewardWrap);

    markTradeRowCompleted(gameState, key);
    const loanFees = gameState?.player?.inventory?.artifactMuseumLoanFees;
    if (loanFees && typeof loanFees === 'object') {
      artifactIds.forEach((id) => {
        if (id) delete loanFees[String(id)];
      });
    }
    applyRewardBundleToPlayer(
      gameState,
      Array.isArray(rewardBundle) && rewardBundle.length ? rewardBundle : [{ type: 'upgrade_plans', count: 1 }]
    );
    if (window.AudioManager && window.AudioManager.playSFX) {
      window.AudioManager.playSFX('purchase');
    }
    if (window.updateUI) window.updateUI();
    if (window.updateInventory) window.updateInventory();
    if (window.updateShop) window.updateShop();
    refresh();
    if (typeof rowOpts.onClaim === 'function') rowOpts.onClaim();
  });
  rewardCol.appendChild(tradeBtn);
  const completedCheckmark = document.createElement('img');
  completedCheckmark.className = 'artifact-trader-completed-check';
  completedCheckmark.src = 'assets/images/ui/trade-checkmark.png';
  completedCheckmark.alt = 'Claimed';
  completedCheckmark.setAttribute('aria-hidden', 'true');
  completedCheckmark.style.cssText = `height: 26px; width: auto; object-fit: contain; image-rendering: crisp-edges; flex-shrink: 0; cursor: inherit; display: none;`;
  rewardCol.appendChild(completedCheckmark);
  rewardCol.style.cssText = `display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: ${TRADER_ARTIFACT_BOX_H}px; width: ${rewardColWidth}px; min-width: ${rewardColWidth}px; max-width: ${rewardColWidth}px; gap: 0;`;
  row.appendChild(rewardCol);

  const refresh = () => {
    const completed = isTradeRowCompleted(gameState, key);
    const isComboRow = Array.isArray(artifactIds) && artifactIds.length > 1;
    const artifactSatisfied = (id) =>
      isComboRow
        ? artifactFulfilledForComboTrade(gameState, id)
        : playerOwnsArtifactId(gameState, id);
    const allOwned =
      Array.isArray(artifactIds) &&
      artifactIds.length > 0 &&
      artifactIds.every((id) => artifactSatisfied(id));
    const canExecuteTrade = allOwned && !completed;
    const dimFilter = TRADER_DIM_FILTER;
    const dimFilterHeavy = TRADER_DIM_FILTER_HEAVY;

    const clearPieceDim = () => {
      row.querySelectorAll('.artifact-trader-want-box img[data-artifact-id]').forEach((img) => {
        img.style.filter = '';
      });
      row.querySelectorAll('.artifact-trader-set-plus').forEach((el) => {
        el.style.filter = '';
      });
      row.querySelectorAll('.artifact-trader-trade-arrow').forEach((el) => {
        el.style.filter = '';
      });
      rewardCol.style.filter = '';
      tradeBtn.style.filter = '';
      completedCheckmark.style.filter = '';
    };

    tradeBtn.disabled = viewOnly || !canExecuteTrade;

    artifactBoxEl.classList.remove(
      'artifact-trader-want-box--traded',
      'artifact-trader-want-box--available',
      'artifact-trader-want-box--locked'
    );

    if (completed) {
      artifactBoxEl.classList.add('artifact-trader-want-box--traded');
      clearPieceDim();
      rewardWrap.style.display = 'none';
      tradeBtn.style.display = 'none';
      completedCheckmark.style.display = 'block';
      row.style.filter = dimFilterHeavy;
      return;
    }

    if (canExecuteTrade && !viewOnly) {
      artifactBoxEl.classList.add('artifact-trader-want-box--available');
    } else {
      artifactBoxEl.classList.add('artifact-trader-want-box--locked');
    }

    completedCheckmark.style.display = 'none';
    rewardWrap.style.display = '';
    tradeBtn.style.display = viewOnly ? 'none' : '';

    row.style.filter = '';

    if (allOwned) {
      clearPieceDim();
      return;
    }

    row.querySelectorAll('.artifact-trader-want-box img[data-artifact-id]').forEach((img) => {
      const id = img.getAttribute('data-artifact-id');
      img.style.filter = artifactSatisfied(id) ? '' : dimFilter;
    });
    row.querySelectorAll('.artifact-trader-set-plus').forEach((el) => {
      el.style.filter = dimFilter;
    });
    row.querySelectorAll('.artifact-trader-trade-arrow').forEach((el) => {
      el.style.filter = dimFilter;
    });
    rewardCol.style.filter = dimFilter;
  };
  row._refreshArtifactTraderRow = refresh;
  refresh();
  return row;
}

/** @param {string} title */
function createTraderColumn(title) {
  const col = document.createElement('div');
  col.className = 'artifact-trader-col';
  col.style.cssText = 'display: flex; flex-direction: column; gap: 10px; align-items: flex-start;';
  const label = document.createElement('label');
  label.className = 'label label-orange artifact-trader-col-label';
  const text = document.createElement('span');
  text.className = 'label-text';
  text.textContent = title;
  label.appendChild(text);
  col.appendChild(label);
  return col;
}

function wireTraderItemTooltips(root, gameState) {
  root.querySelectorAll('img[data-artifact-id]').forEach((img) => {
    const id = img.getAttribute('data-artifact-id');
    if (!id) return;
    img.addEventListener('mouseenter', (e) => {
      const ts = gameState?.inputHandler?.tooltipSystem;
      if (!ts) return;
      const html = ts.getArtifactTooltipContentForInventory(id, gameState);
      ts.show(html, e.clientX, e.clientY);
    });
    img.addEventListener('mouseleave', () => {
      gameState?.inputHandler?.tooltipSystem?.hide();
    });
    img.addEventListener('mousemove', (e) => {
      const ts = gameState?.inputHandler?.tooltipSystem;
      if (ts?.isVisible?.()) ts.updateMousePosition(e.clientX, e.clientY);
    });
  });
}

function wireTraderRewardTooltips(root, gameState) {
  root.querySelectorAll('img[data-trader-reward]').forEach((img) => {
    img.addEventListener('mouseenter', (e) => {
      const ts = gameState?.inputHandler?.tooltipSystem;
      if (!ts) return;
      const key = img.getAttribute('data-trader-reward') || 'upgrade_plans';
      const rawLvl = Math.round(Number(img.getAttribute('data-trader-reward-level') || 1));
      const lvl = key === 'suppression_bomb'
        ? clampSuppressionBombLevel(rawLvl)
        : Math.min(4, Math.max(1, rawLvl));
      let html = '';
      if (key === 'currency') {
        const amt = Number(img.getAttribute('data-trader-currency-amount') || 0);
        html = `<div style="font-weight:bold; font-size:14px; color:#FFFFFF; margin-bottom:8px;">Currency</div><div style="font-size:14px; color:#00FF88; line-height:1.4;">$${amt > 0 ? amt : 0}</div>`;
      } else if (key === 'upgrade_plans') {
        html = ts.getLevelUpRewardTooltipContent?.({ towerType: 'upgrade_plan' }, gameState, { omitShopCost: true }) || '';
      } else if (key === 'tree_juice') {
        html = ts.getLevelUpRewardTooltipContent?.({ towerType: 'town_health' }, gameState, { omitShopCost: true }) || '';
      } else if (key === 'shield') {
        html = ts.getLevelUpRewardTooltipContent?.({ towerType: 'shield', level: lvl }, gameState, { omitShopCost: true }) || '';
      } else if (key === 'suppression_bomb') {
        html = ts.getSuppressionBombTooltipContentForInventory?.({ level: lvl }, {}) || '';
      } else if (key === 'permanent_power_up') {
        const powerUpId = img.getAttribute('data-trader-reward-power-up-id');
        if (powerUpId) {
          html = ts.getLevelUpRewardTooltipContent?.({ towerType: powerUpId }, gameState, { omitShopCost: true }) || '';
        }
      } else if (key === 'movement_token') {
        html = ts.getLevelUpRewardTooltipContent?.({ towerType: 'movement_token' }, gameState, { omitShopCost: true }) || '';
      } else if (key === 'repair_supplies' || key === 'tower_repair') {
        html = ts.getLevelUpRewardTooltipContent?.({ towerType: 'tower_repair' }, gameState, { omitShopCost: true }) || '';
      } else if (key === 'supercharger') {
        html = ts.getLevelUpRewardTooltipContent?.({ towerType: 'supercharger' }, gameState, { omitShopCost: true }) || '';
      } else if (key === 'specialty_plans') {
        html = ts.getLevelUpRewardTooltipContent?.({ towerType: 'specialty_plan' }, gameState, { omitShopCost: true }) || '';
      } else if (key === 'sixagon') {
        html = ts.getSixagonTooltipContent?.({ placed: false }) || '';
      } else if (isShopPricePassType(key)) {
        html = ts.getShopPricePassTooltipContent?.(key, gameState) || '';
      }
      if (!html) return;
      ts.show(html, e.clientX, e.clientY);
    });
    img.addEventListener('mouseleave', () => {
      gameState?.inputHandler?.tooltipSystem?.hide();
    });
    img.addEventListener('mousemove', (e) => {
      const ts = gameState?.inputHandler?.tooltipSystem;
      if (ts?.isVisible?.()) ts.updateMousePosition(e.clientX, e.clientY);
    });
  });
}

/**
 * @param {HTMLElement} statsDiv
 * @param {ReturnType<typeof generateArtifactTraderWants>} wants
 * @param {object} gameState
 * @param {{ continueButton?: HTMLElement | null, viewOnly?: boolean, blurb?: string, onClaim?: () => void }} [opts]
 */
export function mountArtifactTraderModalBody(statsDiv, wants, gameState, opts = {}) {
  statsDiv.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'artifact-trader-body';
  const viewOnly = opts.viewOnly === true;
  const onClaim = typeof opts.onClaim === 'function' ? opts.onClaim : undefined;

  const blurb = document.createElement('p');
  blurb.textContent = opts.blurb
    || (viewOnly
      ? "Reference the trader's bounty board for this run. Claims can only be made when the trader appears between waves. Open Collection and click Artifact Trader at any time to get back to this screen."
      : "You come across a traveling trader who seems to be inquiring about some specific artifacts, and it appears he has posted bounties for them. Claim your reward for your dilligent searching!");
  blurb.style.cssText =
    'color: #E2E8F0; font-size: 15px; line-height: 1.45; margin: 6px auto 10px; max-width: 720px; width: 100%; font-family: "Exo 2", sans-serif; text-align: center; text-wrap: balance;';
  wrap.appendChild(blurb);

  const columns = document.createElement('div');
  columns.className = 'hud-card hud-card--ember hud-card--feature artifact-trader-columns';

  const leftCol = createTraderColumn('Single artifacts');
  const leftSinglesMaxRewardW = maxRewardColWidthForBundles(
    wants.individuals.map((ind) => ind.reward)
  );
  wants.individuals.forEach((ind) => {
    const aid = ind.artifactId;
    const box = createArtifactWantBox(
      [aid],
      gameState,
      { direction: 'row', gap: 0 },
      TRADER_ARTIFACT_BOX_W_SINGLE,
      TRADER_ARTIFACT_BOX_H
    );
    leftCol.appendChild(
      createTradeRow(box, [aid], gameState, {
        maxRowWidth: TRADER_ARTIFACT_BOX_W_SINGLE + TRADER_ROW_ARROW_COL_W + leftSinglesMaxRewardW + TRADER_ROW_COL_GAP * 2,
        wantColWidth: TRADER_ARTIFACT_BOX_W_SINGLE,
        rewardColWidth: leftSinglesMaxRewardW,
        reward: ind.reward,
        viewOnly,
        onClaim,
      })
    );
  });

  const rightCol = createTraderColumn('Artifact sets');
  const rightPairsMaxRewardW = maxRewardColWidthForBundles(
    wants.pairs.map((pair) => pair.reward)
  );
  wants.pairs.forEach((pair) => {
    const box = createArtifactWantBox(
      pair.ids,
      gameState,
      { direction: 'row', gap: 4 },
      TRADER_ARTIFACT_BOX_W_PAIR,
      TRADER_ARTIFACT_BOX_H
    );
    rightCol.appendChild(
      createTradeRow(box, pair.ids, gameState, {
        maxRowWidth: TRADER_ARTIFACT_BOX_W_PAIR + TRADER_ROW_ARROW_COL_W + rightPairsMaxRewardW + TRADER_ROW_COL_GAP * 2,
        wantColWidth: TRADER_ARTIFACT_BOX_W_PAIR,
        rewardColWidth: rightPairsMaxRewardW,
        reward: pair.reward,
        viewOnly,
        onClaim,
      })
    );
  });

  const tripleWantRows = wants.triples.filter((t) => t.ids.length < 4);
  const quadWantRows = wants.triples.filter((t) => t.ids.length >= 4);
  const rightTriplesMaxRewardW = maxRewardColWidthForBundles(
    tripleWantRows.map((triple) => triple.reward)
  );
  const rightQuadsMaxRewardW = maxRewardColWidthForBundles(
    quadWantRows.map((triple) => triple.reward)
  );
  wants.triples.forEach((triple) => {
    const n = triple.ids.length;
    const isQuad = n >= 4;
    const w = isQuad ? TRADER_ARTIFACT_BOX_W_QUAD : TRADER_ARTIFACT_BOX_W_TRIPLE;
    const rewardW = isQuad ? rightQuadsMaxRewardW : rightTriplesMaxRewardW;
    const box = createArtifactWantBox(
      triple.ids,
      gameState,
      { direction: 'row', gap: 4 },
      w,
      TRADER_ARTIFACT_BOX_H
    );
    rightCol.appendChild(
      createTradeRow(box, triple.ids, gameState, {
        maxRowWidth: w + TRADER_ROW_ARROW_COL_W + rewardW + TRADER_ROW_COL_GAP * 2,
        wantColWidth: w,
        rewardColWidth: rewardW,
        reward: triple.reward,
        viewOnly,
        onClaim,
      })
    );
  });

  columns.appendChild(leftCol);
  columns.appendChild(rightCol);
  const columnsScroll = document.createElement('div');
  columnsScroll.className = 'artifact-trader-columns-scroll';
  columnsScroll.appendChild(columns);
  wrap.appendChild(columnsScroll);

  const btn = opts.continueButton;
  if (btn) {
    const btnWrap = document.createElement('div');
    btnWrap.className = 'artifact-trader-continue-wrap';
    btnWrap.appendChild(btn);
    wrap.appendChild(btnWrap);
  }

  statsDiv.appendChild(wrap);
  wireTraderItemTooltips(wrap, gameState);
  wireTraderRewardTooltips(wrap, gameState);
}
