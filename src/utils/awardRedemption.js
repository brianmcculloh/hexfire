// Accolades — spend awards from groupFeatAwardCounts; per-run tier offers (artifact-trader style).

import { CONFIG } from '../config.js';
import { GROUP_FEAT_IDS, emptyGroupFeatStreaks } from '../systems/groupFeatSystem.js';
import { applyRewardBundleToPlayer } from './artifactTrader.js';
import { filterRewardBundleParts } from './rewardPoolUnlocks.js';
import { rngLoot } from './rng.js';
import { formatRewardBundlePhrase } from './dungeonRewardUI.js';

/** @typedef {'defender'|'hunter'|'protector'} GroupFeatId */

export const AWARD_REDEMPTION_THRESHOLDS = [1, 2, 3, 5, 10];

/** Placeholder rewards for tiers that do not have a pool yet. */
const UPGRADE_PLANS_BY_THRESHOLD = {
  1: 1,
  2: 2,
  3: 3,
  5: 5,
  10: 8,
};

function isRewardPartOk(p) {
  return p && typeof p === 'object' && typeof p.type === 'string' && p.type.length > 0;
}

function bundleFingerprint(parts) {
  return JSON.stringify(
    (Array.isArray(parts) ? parts : []).map((p) => ({
      type: p.type,
      powerUpId: p.powerUpId || null,
      level: p.level != null ? p.level : null,
      count: p.count != null ? p.count : 1,
    })),
  );
}

function cloneBundle(bundle) {
  return (Array.isArray(bundle) ? bundle : []).map((p) => ({ ...p }));
}

/**
 * @param {number} threshold
 * @returns {object[][]}
 */
function getAccoladeTierPoolEntries(threshold) {
  const pool = CONFIG.ACCOLADE_TIER_REWARD_POOLS?.[threshold];
  if (Array.isArray(pool) && pool.length > 0) return pool;
  const plans = UPGRADE_PLANS_BY_THRESHOLD[threshold] || 1;
  return [[{ type: 'upgrade_plans', count: plans }]];
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {number} threshold
 * @param {Set<string>} usedFingerprints
 * @returns {object[]}
 */
function pickAccoladeRewardBundleForPath(gameState, threshold, usedFingerprints) {
  const pool = getAccoladeTierPoolEntries(threshold);
  /** @type {{ bundle: object[], fp: string }[]} */
  const unique = [];
  /** @type {object[][]} */
  const anyEligible = [];
  for (const entry of pool) {
    const raw = Array.isArray(entry) ? entry : entry?.rewards;
    if (!Array.isArray(raw)) continue;
    const filtered = filterRewardBundleParts(gameState, raw);
    if (!filtered.length) continue;
    anyEligible.push(filtered);
    const fp = bundleFingerprint(filtered);
    if (!usedFingerprints.has(fp)) {
      unique.push({ bundle: filtered, fp });
    }
  }
  const pickFrom = unique.length > 0 ? unique : anyEligible.map((bundle) => ({
    bundle,
    fp: bundleFingerprint(bundle),
  }));
  if (!pickFrom.length) {
    return [{ type: 'upgrade_plans', count: UPGRADE_PLANS_BY_THRESHOLD[threshold] || 1 }];
  }
  shuffleInPlace(pickFrom);
  const chosen = pickFrom[0];
  usedFingerprints.add(chosen.fp);
  return cloneBundle(chosen.bundle);
}

function shuffleInPlace(arr) {
  return rngLoot().shuffle(arr);
}

/**
 * Eligible reward bundles for a tier (deduped), for display / reel animation.
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {number} threshold
 * @returns {object[][]}
 */
export function getEligibleAccoladePoolBundles(gameState, threshold) {
  const pool = getAccoladeTierPoolEntries(threshold);
  /** @type {object[][]} */
  const out = [];
  const seen = new Set();
  for (const entry of pool) {
    const raw = Array.isArray(entry) ? entry : entry?.rewards;
    if (!Array.isArray(raw)) continue;
    const filtered = filterRewardBundleParts(gameState, raw);
    if (!filtered.length) continue;
    const fp = bundleFingerprint(filtered);
    if (seen.has(fp)) continue;
    seen.add(fp);
    out.push(cloneBundle(filtered));
  }
  if (!out.length) {
    return [[{ type: 'upgrade_plans', count: UPGRADE_PLANS_BY_THRESHOLD[threshold] || 1 }]];
  }
  return out;
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {number} threshold
 * @returns {object[]}
 */
export function pickRandomAccoladePoolBundle(gameState, threshold) {
  const bundles = getEligibleAccoladePoolBundles(gameState, threshold);
  return cloneBundle(rngLoot().pick(bundles));
}

/**
 * Pick the next offer for one path/tier after a purchase.
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {number} threshold
 * @returns {object[]}
 */
export function rerollAccoladeTierReward(gameState, awardId, threshold) {
  ensureAccoladeTierRewardsForRun(gameState);
  const next = pickRandomAccoladePoolBundle(gameState, threshold);
  if (!gameState?.player?.accoladeTierRewards?.[awardId]) {
    gameState.player.accoladeTierRewards[awardId] = {};
  }
  gameState.player.accoladeTierRewards[awardId][threshold] = next;
  return next;
}

/**
 * Slot-reel step sequence ending on `finalBundle`.
 * @param {object[][]} poolBundles
 * @param {object[]} finalBundle
 * @returns {object[][]}
 */
export function buildAccoladeSlotReelSequence(poolBundles, finalBundle) {
  const pool = poolBundles.length > 0 ? poolBundles : [finalBundle];
  const stepCount = Math.min(34, Math.max(18, pool.length * 5));
  /** @type {object[][]} */
  const sequence = [];
  for (let i = 0; i < stepCount - 1; i++) {
    sequence.push(cloneBundle(rngLoot().pick(pool)));
  }
  sequence.push(cloneBundle(finalBundle));
  return sequence;
}

/** Delay(ms) between reel steps; eases out toward the end. */
export function accoladeSlotReelStepDelayMs(stepIndex, totalSteps) {
  const n = Math.max(2, Math.floor(Number(totalSteps) || 2));
  const i = Math.max(0, Math.min(n - 1, Math.floor(Number(stepIndex) || 0)));
  const t = i / (n - 1);
  return Math.round((35 + Math.pow(t, 2.65) * 380) * 0.5);
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @returns {Record<GroupFeatId, Record<number, object[]>>}
 */
export function generateAccoladeTierRewards(gameState) {
  /** @type {Record<GroupFeatId, Record<number, object[]>>} */
  const out = { defender: {}, hunter: {}, protector: {} };
  for (const threshold of AWARD_REDEMPTION_THRESHOLDS) {
    const used = new Set();
    for (const id of GROUP_FEAT_IDS) {
      out[id][threshold] = pickAccoladeRewardBundleForPath(gameState, threshold, used);
    }
  }
  return out;
}

function normalizeStoredBundle(bundle) {
  if (!Array.isArray(bundle) || !bundle.length || !bundle.every(isRewardPartOk)) return null;
  return cloneBundle(bundle);
}

/**
 * @param {unknown} raw
 * @returns {raw is Record<GroupFeatId, Record<number, object[]>>}
 */
function accoladeTierRewardsShapeOk(raw) {
  if (!raw || typeof raw !== 'object') return false;
  for (const id of GROUP_FEAT_IDS) {
    const byTier = raw[id];
    if (!byTier || typeof byTier !== 'object') return false;
    for (const threshold of AWARD_REDEMPTION_THRESHOLDS) {
      const bundle = normalizeStoredBundle(byTier[threshold] ?? byTier[String(threshold)]);
      if (!bundle) return false;
    }
  }
  return true;
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @returns {Record<GroupFeatId, Record<number, object[]>>|null}
 */
export function ensureAccoladeTierRewardsForRun(gameState) {
  if (!gameState?.player) return null;
  if (!accoladeTierRewardsShapeOk(gameState.player.accoladeTierRewards)) {
    gameState.player.accoladeTierRewards = generateAccoladeTierRewards(gameState);
  }
  return gameState.player.accoladeTierRewards;
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @returns {number}
 */
export function getGroupFeatAwardCount(gameState, awardId) {
  const counts = emptyGroupFeatStreaks(gameState?.groupFeatAwardCounts);
  return Math.max(0, Math.floor(Number(counts[awardId]) || 0));
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {number} threshold
 * @returns {'available'|'locked'}
 */
export function getAwardRedemptionCellState(gameState, awardId, threshold) {
  const count = getGroupFeatAwardCount(gameState, awardId);
  if (count >= threshold) return 'available';
  return 'locked';
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {number} threshold
 * @returns {object[]}
 */
export function getAwardRedemptionRewardBundle(gameState, awardId, threshold) {
  ensureAccoladeTierRewardsForRun(gameState);
  const byPath = gameState?.player?.accoladeTierRewards?.[awardId];
  const bundle = byPath?.[threshold] ?? byPath?.[String(threshold)];
  if (normalizeStoredBundle(bundle)) return cloneBundle(bundle);
  return [{ type: 'upgrade_plans', count: UPGRADE_PLANS_BY_THRESHOLD[threshold] || 1 }];
}

/** @deprecated Use getAwardRedemptionRewardBundle — kept for call sites mid-migration. */
export function getAwardRedemptionUpgradePlanCount(threshold) {
  return UPGRADE_PLANS_BY_THRESHOLD[threshold] || 1;
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {number} threshold
 */
export function getAwardRedemptionRewardDescription(gameState, awardId, threshold) {
  void awardId;
  const bundle = getAwardRedemptionRewardBundle(gameState, awardId, threshold);
  return formatRewardBundlePhrase(bundle, gameState) || 'Reward';
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {number} threshold
 * @returns {boolean}
 */
export function canClaimAwardRedemption(gameState, awardId, threshold) {
  if (!GROUP_FEAT_IDS.includes(awardId)) return false;
  if (!AWARD_REDEMPTION_THRESHOLDS.includes(threshold)) return false;
  return getAwardRedemptionCellState(gameState, awardId, threshold) === 'available';
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {number} threshold
 * @returns {boolean}
 */
export function claimAwardRedemption(gameState, awardId, threshold) {
  if (!gameState?.player || !canClaimAwardRedemption(gameState, awardId, threshold)) return false;

  const bundle = getAwardRedemptionRewardBundle(gameState, awardId, threshold);
  if (!bundle.length) return false;

  if (!gameState.groupFeatAwardCounts) {
    gameState.groupFeatAwardCounts = emptyGroupFeatStreaks();
  }
  gameState.groupFeatAwardCounts[awardId] = Math.max(
    0,
    Math.floor(Number(gameState.groupFeatAwardCounts[awardId]) || 0) - threshold,
  );

  applyRewardBundleToPlayer(gameState, bundle, { ignoreRunUnlockGates: true });
  return true;
}

/**
 * @param {number} threshold
 * @returns {number}
 */
export function getAccoladeAwardSpendCost(threshold) {
  return Math.max(1, Math.floor(Number(threshold)) || 1);
}

/**
 * Queue the first-award intro tip after wave-complete collect (threshold 1).
 * @param {object} gameState
 * @param {Array<{ id?: string }>} feats
 */
export function noteAwardRedemptionIntroPending(gameState, feats) {
  if (!gameState || gameState.tutorialMode) return;
  if (gameState.hintSystem?.hasSeen?.('firstAwardRedemption')) return;
  if (gameState.wave?.pendingAwardRedemptionIntro?.awardId) return;
  const counts = emptyGroupFeatStreaks(gameState.groupFeatAwardCounts);
  const before = GROUP_FEAT_IDS.reduce((sum, id) => sum + (counts[id] || 0), 0);
  if (before > 0) return;
  if (!Array.isArray(feats) || feats.length === 0) return;
  let awardId = feats[0]?.id;
  if (awardId === 'archeologist') awardId = 'protector';
  if (!GROUP_FEAT_IDS.includes(awardId)) return;
  if (!gameState.wave) gameState.wave = {};
  gameState.wave.pendingAwardRedemptionIntro = { awardId };
}

export function isAwardRedemptionModalOpen() {
  const modal = document.getElementById('awardRedemptionModal');
  return !!modal?.classList.contains('active');
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
export function shouldRunAwardRedemptionIntro(gameState) {
  const awardId = gameState?.wave?.pendingAwardRedemptionIntro?.awardId;
  if (!awardId) return false;
  if (gameState.tutorialMode || gameState.gameOver) return false;
  if (gameState.hintSystem?.hasSeen?.('firstAwardRedemption')) {
    delete gameState.wave.pendingAwardRedemptionIntro;
    return false;
  }
  return GROUP_FEAT_IDS.includes(awardId);
}