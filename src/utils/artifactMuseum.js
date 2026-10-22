/**
 * Museum artifact loans — finder's fee, on-loan collection state (still owned for map spawn).
 */

import { CONFIG, getArtifactById, rollArtifactMuseumFindersFee, applyCurrencyGainBonuses } from '../config.js';
import { isArtifactSoughtByTrader, isArtifactTradedToTrader } from './artifactTrader.js';

export { rollArtifactMuseumFindersFee };

function loanFeeMap(gameState) {
  const inv = gameState?.player?.inventory;
  if (!inv) return null;
  if (!inv.artifactMuseumLoanFees || typeof inv.artifactMuseumLoanFees !== 'object' || Array.isArray(inv.artifactMuseumLoanFees)) {
    inv.artifactMuseumLoanFees = {};
  }
  return inv.artifactMuseumLoanFees;
}

/**
 * Base finder's fee for an artifact. Rolled once, then kept until loaned or traded.
 * The sought multiplier is applied when the fee is read, not stored, so a roll made
 * before the trader's list exists still pays the higher rate once that artifact is sought.
 * @param {object} gameState
 * @param {string} artifactId
 * @returns {number}
 */
function storedArtifactMuseumFindersFee(gameState, artifactId) {
  const fees = loanFeeMap(gameState);
  const key = String(artifactId || '');
  if (fees && key) {
    const existing = fees[key];
    if (Number.isFinite(existing) && existing >= 0) return Math.floor(existing);
  }
  const fee = rollArtifactMuseumFindersFee();
  if (fees && key) fees[key] = fee;
  return fee;
}

/**
 * One finder's fee per artifact. Same roll as any other artifact; sought artifacts pay that roll times
 * {@link CONFIG.ARTIFACT_MUSEUM_LOAN_FEE_SOUGHT_MULTIPLIER}.
 * @param {object} gameState
 * @param {string} artifactId
 * @returns {number}
 */
export function getOrRollArtifactMuseumFindersFee(gameState, artifactId) {
  const fee = storedArtifactMuseumFindersFee(gameState, artifactId);
  if (!isArtifactSoughtByTrader(gameState, artifactId)) return fee;
  const mult = Number(CONFIG.ARTIFACT_MUSEUM_LOAN_FEE_SOUGHT_MULTIPLIER);
  const factor = Number.isFinite(mult) && mult > 0 ? mult : 3;
  return Math.floor(fee * factor);
}

/** Drop a stored finder's fee after the artifact is loaned or traded. */
export function clearArtifactMuseumFindersFee(gameState, artifactId) {
  const fees = gameState?.player?.inventory?.artifactMuseumLoanFees;
  if (!fees || typeof fees !== 'object' || !artifactId) return;
  delete fees[String(artifactId)];
}

const ON_LOAN_COLOR = '#FFD700';

export function getArtifactOnLoanLabelColor() {
  return ON_LOAN_COLOR;
}

export function getLoanedArtifactIds(gameState) {
  const inv = gameState?.player?.inventory;
  if (!inv) return [];
  const arr = inv.loanedArtifactIds;
  return Array.isArray(arr) ? arr.map(String) : [];
}

export function isArtifactLoanedToMuseum(gameState, artifactId) {
  if (!artifactId) return false;
  return getLoanedArtifactIds(gameState).includes(String(artifactId));
}

/**
 * @returns {string|null} Block reason for UI, or null if loan is allowed.
 */
export function getArtifactMuseumLoanBlockReason(gameState, artifactId) {
  if (!artifactId || !getArtifactById(artifactId)) return 'Unknown artifact.';
  if (isArtifactTradedToTrader(gameState, artifactId)) {
    return 'This artifact has already been traded to the Artifact Trader.';
  }
  if (isArtifactLoanedToMuseum(gameState, artifactId)) return 'This artifact is already on loan to the museum.';
  return null;
}

/**
 * Permanently loan artifact to museum; stays in collectedArtifactIds (no re-spawn).
 * @param {object} gameState
 * @param {string} artifactId
 * @param {number} findersFee
 * @returns {boolean}
 */
export function loanArtifactToMuseum(gameState, artifactId, findersFee) {
  const block = getArtifactMuseumLoanBlockReason(gameState, artifactId);
  if (block) return false;

  const inv = gameState?.player?.inventory;
  if (!inv) return false;

  const col = Array.isArray(inv.collectedArtifactIds) ? inv.collectedArtifactIds : [];
  if (!col.some((id) => String(id) === String(artifactId))) return false;

  if (!Array.isArray(inv.loanedArtifactIds)) inv.loanedArtifactIds = [];
  const key = String(artifactId);
  if (!inv.loanedArtifactIds.includes(key)) inv.loanedArtifactIds.push(key);

  const fee = applyCurrencyGainBonuses(Math.max(0, Math.floor(Number(findersFee) || 0)), gameState);
  gameState.player.currency = (gameState.player.currency || 0) + fee;
  clearArtifactMuseumFindersFee(gameState, key);

  if (!Array.isArray(inv.seenCollectedArtifactIds)) inv.seenCollectedArtifactIds = [];
  if (!inv.seenCollectedArtifactIds.includes(key)) {
    inv.seenCollectedArtifactIds.push(key);
  }

  gameState.runStats?.recordMapItemCollection?.('artifact_museum_loan', {
    artifactId: key,
    findersFee: fee,
  });

  return true;
}
