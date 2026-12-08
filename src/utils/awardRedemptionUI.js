// Accolades tree UI (three paths — Defender, Hunter, Protector).

import {
  AWARD_REDEMPTION_THRESHOLDS,
  accoladeSlotReelStepDelayMs,
  buildAccoladeSlotReelSequence,
  claimAwardRedemption,
  ensureAccoladeTierRewardsForRun,
  getAccoladeAwardSpendCost,
  getAwardRedemptionCellState,
  getAwardRedemptionRewardBundle,
  getAwardRedemptionRewardDescription,
  getEligibleAccoladePoolBundles,
  getGroupFeatAwardCount,
  isAwardRedemptionModalOpen,
  rerollAccoladeTierReward,
  shouldRunAwardRedemptionIntro,
} from './awardRedemption.js';
import {
  GROUP_FEAT_IDS,
  GROUP_FEAT_LABELS,
  getGroupFeatSpriteUrl,
  getGroupFeatThemeIconUrl,
  playStreakTickSfx,
} from '../systems/groupFeatSystem.js';
import {
  buildRewardStackRow,
  playRewardBundleFloatAnimation,
} from './artifactTrader.js';
import { formatRewardBundlePhrase } from './dungeonRewardUI.js';
import { closeModalOverlay, playModalEnterAnimation } from './modal.js';
import { mountInfoScreenHero } from './infoScreenHero.js';
import { showConfirmModal } from './modal.js';

/** @typedef {'defender'|'hunter'|'protector'} GroupFeatId */

const AWARD_COLUMN_COLORS = {
  defender: '#5CFF4A',
  hunter: '#FF3A3A',
  protector: '#4AF8FF',
};

/** @param {HTMLElement} parent @param {number} amount @param {string} color */
function appendAccoladeStackMult(parent, amount, color) {
  const el = document.createElement('span');
  el.className = 'accolade-stack-count accolade-stack-count--stack';
  el.style.color = color;
  el.textContent = `x${amount}`;
  parent.appendChild(el);
}

/** Claim confirm exchange icons (+50% vs standard trader reward icon height). */
const ACCOLADE_CONFIRM_ICON_H_PX = 78;

/** @type {boolean} */
let accoladePurchaseInProgress = false;

function prefersReducedAccoladeMotion() {
  return !!(
    typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  );
}

/**
 * @param {HTMLElement} card
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {object[]} bundle
 */
/** Award streak tick — pitch rises as the reel nears its final reward. */
function playAccoladeReelTickSfx(stepIndex, totalSteps) {
  const total = Math.max(1, Math.floor(Number(totalSteps) || 1));
  const idx = Math.max(0, Math.min(total - 1, Math.floor(Number(stepIndex) || 0)));
  const t = total <= 1 ? 1 : idx / (total - 1);
  const virtualStep = Math.round(t * 14);
  playStreakTickSfx(virtualStep);
}

/** Lock-in when the reel stops on the next offer. */
function playAccoladeReelLockSfx() {
  const am = typeof window !== 'undefined' ? window.AudioManager : null;
  if (!am?.playSFX) return;
  am.playSFX('reward_locked', { volume: 0.85, dedupeMs: 0, maxConcurrent: 2 });
}

function setAccoladeCardRewardPreview(card, gameState, bundle) {
  const cluster = card.querySelector('.award-redemption-reward-cluster');
  const rewardLine = card.querySelector('.award-redemption-reward-line');
  if (!cluster) return;
  cluster.innerHTML = '';
  cluster.appendChild(buildRewardStackRow(bundle, gameState, { alwaysShowCount: true }));
  if (rewardLine) {
    rewardLine.textContent = formatRewardBundlePhrase(bundle, gameState) || 'Reward';
  }
}

/**
 * @param {HTMLElement} card
 * @param {object[][]} poolBundles
 * @param {object[]} finalBundle
 * @param {GroupFeatId} awardId
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @returns {Promise<void>}
 */
function playAccoladeSlotReelAnimation(card, awardId, poolBundles, finalBundle, gameState) {
  const cluster = card.querySelector('.award-redemption-reward-cluster');
  if (!cluster) return Promise.resolve();

  if (prefersReducedAccoladeMotion()) {
    setAccoladeCardRewardPreview(card, gameState, finalBundle);
    return Promise.resolve();
  }

  const sequence = buildAccoladeSlotReelSequence(poolBundles, finalBundle);
  card.classList.add('award-redemption-card--reeling');
  cluster.classList.add('award-redemption-reward-cluster--reel');

  return new Promise((resolve) => {
    let step = 0;

    const runStep = () => {
      const bundle = sequence[step];
      const isFinal = step >= sequence.length - 1;
      if (isFinal) {
        playAccoladeReelLockSfx();
      } else {
        playAccoladeReelTickSfx(step, sequence.length);
      }
      cluster.classList.remove('award-redemption-reward-cluster--tick');
      void cluster.offsetWidth;
      cluster.classList.add('award-redemption-reward-cluster--tick');
      setAccoladeCardRewardPreview(card, gameState, bundle);

      if (isFinal) {
        card.classList.remove('award-redemption-card--reeling');
        cluster.classList.remove('award-redemption-reward-cluster--reel', 'award-redemption-reward-cluster--tick');
        card.classList.add('award-redemption-card--reel-land');
        window.setTimeout(() => {
          card.classList.remove('award-redemption-card--reel-land');
          resolve();
        }, 160);
        return;
      }

      step += 1;
      const delay = accoladeSlotReelStepDelayMs(step, sequence.length);
      window.setTimeout(runStep, delay);
    };

    runStep();
  });
}

/**
 * Spend (awards) → reward preview for the claim confirm dialog.
 * @param {GroupFeatId} awardId
 * @param {number} spend
 * @param {object[]} rewardBundle
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
function buildAccoladeClaimConfirmIconHtml(awardId, spend, rewardBundle, gameState) {
  const pathColor = AWARD_COLUMN_COLORS[awardId] || '#FFFFFF';
  const wrap = document.createElement('div');
  wrap.className = 'accolade-claim-confirm-exchange';

  const spendUnit = document.createElement('div');
  spendUnit.className = 'artifact-trader-reward-unit';
  const awardImg = document.createElement('img');
  awardImg.src = getGroupFeatSpriteUrl(awardId);
  awardImg.alt = '';
  awardImg.className = 'collectible-sprite-smooth';
  awardImg.draggable = false;
  awardImg.setAttribute('aria-hidden', 'true');
  awardImg.style.cssText = `height: ${ACCOLADE_CONFIRM_ICON_H_PX}px; width: auto; flex-shrink: 0;`;
  spendUnit.appendChild(awardImg);
  const spendCount = document.createElement('span');
  spendCount.className = 'artifact-trader-reward-count accolade-confirm-spend-count';
  spendCount.dataset.traderRewardCountType = 'group_feat_award';
  spendCount.style.color = pathColor;
  spendCount.textContent = `x${spend}`;
  spendUnit.appendChild(spendCount);

  const arrow = document.createElement('img');
  arrow.className = 'artifact-trader-trade-arrow accolade-claim-confirm-arrow';
  arrow.src = 'assets/images/ui/trade-arrow.png';
  arrow.alt = '';
  arrow.draggable = false;
  arrow.setAttribute('aria-hidden', 'true');

  const rewardRow = buildRewardStackRow(
    rewardBundle,
    gameState,
    { alwaysShowCount: true },
  );

  wrap.appendChild(spendUnit);
  wrap.appendChild(arrow);
  wrap.appendChild(rewardRow);
  return wrap.outerHTML;
}

/** @type {(() => void) | null} */
let pendingPlacementAfterIntro = null;
/** @type {boolean} */
let wasGamePausedBeforeAwardModal = false;

/** @param {HTMLElement} el */
function isAwardTrackItemUnlocked(el) {
  return el.classList.contains('award-redemption-card--available');
}

/** @param {HTMLElement} above @param {HTMLElement} below */
function createAwardConnector(above, below) {
  const connector = document.createElement('div');
  connector.className = 'specialty-connector';
  connector.classList.add(
    isAwardTrackItemUnlocked(above) && isAwardTrackItemUnlocked(below)
      ? 'specialty-connector--bright'
      : 'specialty-connector--dim',
  );
  connector.setAttribute('aria-hidden', 'true');
  return connector;
}

/**
 * @param {HTMLElement} textWrap
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {number} threshold
 */
function appendAccoladeCardTierContent(textWrap, gameState, awardId, threshold) {
  const pathColor = AWARD_COLUMN_COLORS[awardId] || '#FFFFFF';
  const rewardBundle = getAwardRedemptionRewardBundle(gameState, awardId, threshold);
  const rewardPhrase = getAwardRedemptionRewardDescription(gameState, awardId, threshold);
  const row = document.createElement('span');
  row.className = 'award-redemption-card-line';

  const rewardCluster = document.createElement('span');
  rewardCluster.className = 'award-redemption-reward-cluster';
  const rewardRow = buildRewardStackRow(rewardBundle, gameState, { alwaysShowCount: true });
  rewardCluster.appendChild(rewardRow);

  const copy = document.createElement('span');
  copy.className = 'award-redemption-card-copy';
  const awardLine = document.createElement('span');
  awardLine.className = 'award-redemption-award-line';
  awardLine.style.color = pathColor;
  awardLine.textContent = `${threshold} ${threshold === 1 ? 'Award' : 'Awards'}`;
  const rewardLine = document.createElement('span');
  rewardLine.className = 'award-redemption-reward-line';
  rewardLine.textContent = rewardPhrase;
  copy.appendChild(awardLine);
  copy.appendChild(rewardLine);

  row.appendChild(rewardCluster);
  row.appendChild(copy);
  textWrap.appendChild(row);
}

/**
 * @param {HTMLElement} btn
 * @param {GroupFeatId} awardId
 * @param {'available'|'locked'} state
 * @param {number} threshold
 */
function appendAccoladeCardBody(btn, gameState, awardId, state, threshold) {
  void state;
  const textWrap = document.createElement('span');
  textWrap.className = 'specialty-level-card-text award-redemption-card-text';
  appendAccoladeCardTierContent(textWrap, gameState, awardId, threshold);
  btn.appendChild(textWrap);
}

/** @param {HTMLElement} wrap @param {HTMLElement[]} items */
function appendAwardTrackItems(wrap, items) {
  items.forEach((item, i) => {
    wrap.appendChild(item);
    if (i < items.length - 1) {
      wrap.appendChild(createAwardConnector(item, items[i + 1]));
    }
  });
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} [focusAwardId] — scroll column into view when opening from collection
 */
export function renderAwardRedemptionTree(gameState, focusAwardId) {
  const grid = document.getElementById('awardRedemptionTreeGrid');
  if (!grid) return;

  grid.innerHTML = '';
  grid.setAttribute('role', 'list');
  ensureAccoladeTierRewardsForRun(gameState);

  GROUP_FEAT_IDS.forEach((awardId) => {
    const col = document.createElement('div');
    col.className = `specialty-column award-redemption-column award-redemption-column--${awardId} specialty-column--award-${awardId}`;
    col.setAttribute('role', 'listitem');
    col.dataset.awardId = awardId;

    const icon = document.createElement('img');
    icon.className = 'specialty-column-icon';
    icon.src = getGroupFeatSpriteUrl(awardId);
    icon.alt = '';
    icon.setAttribute('aria-hidden', 'true');
    col.appendChild(icon);

    const label = GROUP_FEAT_LABELS[awardId] || awardId;
    const header = document.createElement('div');
    header.className = 'specialty-column-header award-redemption-column-header';

    const headerInner = document.createElement('div');
    headerInner.className = 'award-redemption-column-header-inner';

    const themeIcon = document.createElement('img');
    themeIcon.className = 'award-redemption-column-theme-icon';
    themeIcon.src = getGroupFeatThemeIconUrl(awardId);
    themeIcon.alt = '';
    themeIcon.draggable = false;
    themeIcon.setAttribute('aria-hidden', 'true');

    const textCol = document.createElement('div');
    textCol.className = 'award-redemption-column-header-text';

    const nameEl = document.createElement('span');
    nameEl.className = 'award-redemption-column-name';
    nameEl.textContent = label;

    const suffixRow = document.createElement('span');
    suffixRow.className = 'award-redemption-column-suffix-row';
    const suffixEl = document.createElement('span');
    suffixEl.className = 'award-redemption-column-suffix';
    suffixEl.textContent = 'Awards';
    suffixRow.appendChild(suffixEl);

    const earned = getGroupFeatAwardCount(gameState, awardId);
    const pathColor = AWARD_COLUMN_COLORS[awardId] || '#FFFFFF';
    if (earned > 0) {
      const countLine = document.createElement('span');
      countLine.className = 'award-redemption-count-line';
      countLine.style.color = pathColor;
      appendAccoladeStackMult(countLine, earned, pathColor);
      suffixRow.appendChild(countLine);
    }

    textCol.appendChild(nameEl);
    textCol.appendChild(suffixRow);
    headerInner.appendChild(themeIcon);
    headerInner.appendChild(textCol);
    header.appendChild(headerInner);
    col.appendChild(header);

    const levelsWrap = document.createElement('div');
    levelsWrap.className = 'specialty-levels';

    /** @type {HTMLElement[]} */
    const trackItems = [];

    for (const threshold of AWARD_REDEMPTION_THRESHOLDS) {
      const state = getAwardRedemptionCellState(gameState, awardId, threshold);
      const canClaim = state === 'available';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'specialty-level-card award-redemption-card';
      btn.classList.add(`award-redemption-card--${state}`);
      btn.classList.add(`specialty-level-card--${state === 'available' ? 'available' : 'locked'}`);
      if (canClaim) btn.classList.add('specialty-level-card--clickable');
      btn.dataset.awardId = awardId;
      btn.dataset.threshold = String(threshold);
      btn.setAttribute(
        'aria-label',
        `${GROUP_FEAT_LABELS[awardId]} — ${threshold} awards — ${getAwardRedemptionRewardDescription(gameState, awardId, threshold)}`,
      );

      appendAccoladeCardBody(btn, gameState, awardId, state, threshold);

      if (canClaim) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          void tryClaimAwardRedemption(gameState || window.gameState, awardId, threshold);
        });
      } else {
        btn.disabled = true;
      }

      trackItems.push(btn);
    }

    appendAwardTrackItems(levelsWrap, trackItems);
    col.appendChild(levelsWrap);
    grid.appendChild(col);
  });

  if (focusAwardId) {
    const target = grid.querySelector(`.award-redemption-column[data-award-id="${focusAwardId}"]`);
    target?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {number} threshold
 */
export async function tryClaimAwardRedemption(gameState, awardId, threshold) {
  if (!gameState?.player || accoladePurchaseInProgress) return;
  if (getAwardRedemptionCellState(gameState, awardId, threshold) !== 'available') return;

  const spend = getAccoladeAwardSpendCost(threshold);
  const rewardBundle = getAwardRedemptionRewardBundle(gameState, awardId, threshold);
  const confirmed = await showConfirmModal({
    title: 'Purchase with awards?',
    message: '',
    itemIcon: buildAccoladeClaimConfirmIconHtml(awardId, spend, rewardBundle, gameState),
    confirmText: 'Purchase',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-lime',
  });
  if (!confirmed) return;

  accoladePurchaseInProgress = true;
  const modal = document.getElementById('awardRedemptionModal');
  modal?.classList.add('accolades-purchase-busy');

  const claimCard = document.querySelector(
    `#awardRedemptionTreeGrid button[data-award-id="${awardId}"][data-threshold="${threshold}"]`,
  );
  const floatRoot = claimCard?.querySelector('.award-redemption-reward-cluster');

  const purchased = claimAwardRedemption(gameState, awardId, threshold);
  if (!purchased) {
    accoladePurchaseInProgress = false;
    modal?.classList.remove('accolades-purchase-busy');
    return;
  }
  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('earn');
    if (rewardBundle.some((p) => p?.type === 'upgrade_plans')) {
      window.AudioManager.playSFX('upgrade_plans');
    }
  }

  playRewardBundleFloatAnimation(floatRoot);
  await new Promise((r) => window.setTimeout(r, prefersReducedAccoladeMotion() ? 0 : 210));

  const poolBundles = getEligibleAccoladePoolBundles(gameState, threshold);
  const nextBundle = rerollAccoladeTierReward(gameState, awardId, threshold);

  if (claimCard) {
    await playAccoladeSlotReelAnimation(claimCard, awardId, poolBundles, nextBundle, gameState);
  }

  const focusId = modal?.dataset?.focusAwardId;
  renderAwardRedemptionTree(gameState, focusId || awardId);
  if (window.updateInventory) window.updateInventory();
  if (window.updateUI) window.updateUI();

  accoladePurchaseInProgress = false;
  modal?.classList.remove('accolades-purchase-busy');
}

/** @type {(() => void) | null} */
let awardModalOnCloseCallback = null;

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 * @param {{ onClose?: () => void }} [options]
 */
export function openAwardRedemptionModal(gameState, awardId, options = {}) {
  wasGamePausedBeforeAwardModal = !!(typeof window !== 'undefined' && window.gameLoop?.isPaused);
  awardModalOnCloseCallback = typeof options.onClose === 'function' ? options.onClose : null;

  if (typeof window !== 'undefined' && window.pauseGameWithAudio) {
    window.pauseGameWithAudio({ loop: 'ambient' });
  }
  window.syncPauseButton?.();

  const modal = document.getElementById('awardRedemptionModal');
  if (!modal) return;

  modal.dataset.focusAwardId = awardId || '';
  renderAwardRedemptionTree(gameState, awardId);
  modal.classList.add('active', 'upgrade-token-mask');
  playModalEnterAnimation(modal);
  modal.style.pointerEvents = 'auto';
  modal.setAttribute('aria-hidden', 'false');
  mountInfoScreenHero(modal, 'accolades');
}

function resumeAfterAwardModalIfNeeded() {
  const onClose = awardModalOnCloseCallback;
  awardModalOnCloseCallback = null;
  if (wasGamePausedBeforeAwardModal) {
    window.restoreActionPauseLoop?.();
    window.syncPauseButton?.();
    wasGamePausedBeforeAwardModal = false;
    onClose?.();
    return;
  }
  window.resumeGameAfterModalClose?.({ withAudio: false });
  window.syncPauseButton?.();
  wasGamePausedBeforeAwardModal = false;
  onClose?.();
}

/**
 * @param {(() => void) | null | undefined} [onDone]
 */
export function closeAwardRedemptionModal(onDone) {
  const modal = document.getElementById('awardRedemptionModal');
  if (!modal) {
    resumeAfterAwardModalIfNeeded();
    onDone?.();
    return;
  }
  window.gameState?.inputHandler?.tooltipSystem?.hide?.();
  closeModalOverlay(modal, {
    extraRemove: ['upgrade-token-mask'],
    onDone: () => {
      modal.setAttribute('aria-hidden', 'true');
      delete modal.dataset.focusAwardId;
      resumeAfterAwardModalIfNeeded();
      onDone?.();
    },
  });
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 */
function accoladeModalOnCloseFromCollection() {
  if (pendingPlacementAfterIntro) {
    finishAwardRedemptionIntroFlow();
  }
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {GroupFeatId} awardId
 */
export function handleAwardCollectionClick(gameState, awardId) {
  const gs = gameState || window.gameState;
  if (!gs || gs.isUpgradeSelectionMode || gs.isDungeonRewardMode) return;
  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('button1');
  }
  openAwardRedemptionModal(gs, awardId, { onClose: accoladeModalOnCloseFromCollection });
}

/**
 * Open Accolades from the collection Awards section (no column focus).
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
export function handleOpenAccoladesFromCollection(gameState) {
  const gs = gameState || window.gameState;
  if (!gs || gs.isUpgradeSelectionMode || gs.isDungeonRewardMode) return;
  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('button1');
  }
  openAwardRedemptionModal(gs, undefined, { onClose: accoladeModalOnCloseFromCollection });
}

/**
 * New wave groups hide the hex map until placement starts. The first-award tip
 * sits on that screen, so fade the map in fully before the bubble appears.
 * @param {() => void} done
 * @param {object | null | undefined} gameState
 */
function revealMapThen(done, gameState) {
  const renderer = gameState?.renderer;
  if (!renderer?.getMapRevealAlpha) {
    done();
    return;
  }
  if (renderer.mapAwaitingReveal && renderer.mapRevealStartMs == null) {
    renderer.startMapReveal?.();
  }
  const wait = () => {
    if (renderer.getMapRevealAlpha() >= 1) {
      done();
      return;
    }
    requestAnimationFrame(wait);
  };
  wait();
}

/**
 * Before placement UI: close wave shell, show collection tip, then continue.
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {() => void} continueToPlacement
 * @returns {boolean} true if intro was started (placement deferred)
 */
export function maybeBeginAwardRedemptionIntroFlow(gameState, continueToPlacement) {
  if (!shouldRunAwardRedemptionIntro(gameState)) return false;

  const awardId = gameState?.wave?.pendingAwardRedemptionIntro?.awardId;
  if (!awardId) return false;

  pendingPlacementAfterIntro = continueToPlacement;

  const dismissWaveShell = (next) => {
    const waveModal = document.getElementById('waveCompleteModal');
    if (waveModal?.classList.contains('active')) {
      gameState?.inputHandler?.tooltipSystem?.hide?.();
      closeModalOverlay(waveModal, {
        extraRemove: ['upgrade-token-mask', 'placement-phase', 'artifact-trader-modal'],
        onDone: next,
      });
      return;
    }
    next();
  };

  dismissWaveShell(() => {
    window.updateInventory?.();
    window.updateUI?.();
    revealMapThen(() => {
      gameState?.hintSystem?.notify?.('firstAwardRedemption', {
        awardId,
        onHintFinish: () => {
          queueMicrotask(() => {
            if (!isAwardRedemptionModalOpen() && pendingPlacementAfterIntro) {
              finishAwardRedemptionIntroFlow();
            }
          });
        },
      });
    }, gameState);
  });

  return true;
}

export function finishAwardRedemptionIntroFlow() {
  const gs = window.gameState;
  if (gs?.wave?.pendingAwardRedemptionIntro) {
    delete gs.wave.pendingAwardRedemptionIntro;
  }
  const cb = pendingPlacementAfterIntro;
  pendingPlacementAfterIntro = null;
  cb?.();
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
export function wireAwardRedemptionModal(gameState) {
  const modal = document.getElementById('awardRedemptionModal');
  const closeBtn = document.getElementById('closeAwardRedemptionBtn');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeAwardRedemptionModal());
  }
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target !== modal) return;
      closeAwardRedemptionModal();
    });
  }
}