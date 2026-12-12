// Timepiece inventory stack — grant, spend, and use-confirm UI + rewind sequence

import { getTimepieceItemSpritePath } from '../config.js';
import { showConfirmModal } from './modal.js';
import {
  applyWaveRewindMapState,
  mergeLiveDungeonEntrancesIntoRewindSnapshot,
} from './waveRewindSnapshot.js';
import { assetUrl } from './assetUrl.js';
import { startTimepieceCinematic } from './timepieceCinematic.js';

export const TIMEPIECE_COLOR = '#E8C547';

export function getTimepieceIconSrc() {
  return assetUrl(getTimepieceItemSpritePath());
}

/** The cover lifts over the map reveal plus this much. */
const REVEAL_TAIL_MS = 1000;

/**
 * @param {import('../utils/renderer.js').Renderer|null|undefined} renderer
 */
function waitForMapRevealComplete(renderer) {
  return new Promise((resolve) => {
    const deadline = performance.now() + 8000;
    const tick = () => {
      const alpha = renderer?.getMapRevealAlpha?.() ?? 1;
      const awaiting = renderer?.mapAwaitingReveal === true;
      if (alpha >= 0.999 && !awaiting) {
        resolve();
        return;
      }
      if (performance.now() > deadline) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/**
 * @param {object} [gameState]
 * @returns {number}
 */
export function getTimepieceCount(gameState) {
  return Math.max(0, Math.floor(Number(gameState?.player?.timepiece) || 0));
}

/**
 * @param {object} gameState
 * @param {number} [count]
 * @returns {number}
 */
export function grantTimepiece(gameState, count = 1) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!gameState?.player || n <= 0) return getTimepieceCount(gameState);
  gameState.player.timepiece = getTimepieceCount(gameState) + n;
  return gameState.player.timepiece;
}

/**
 * @param {object} gameState
 * @returns {boolean}
 */
export function spendTimepiece(gameState) {
  const owned = getTimepieceCount(gameState);
  if (!gameState?.player || owned <= 0) return false;
  gameState.player.timepiece = owned - 1;
  return true;
}

/** VFX + clear every burning hex (same beats as wave-end cleanup). */
function extinguishAllFiresImmediately(gameState) {
  const burningHexes = gameState.gridSystem?.getBurningHexes?.() || [];
  burningHexes.forEach((hex) => {
    gameState.renderer?.spawnExtinguishEffect?.(hex.q, hex.r, hex.fireType);
  });
  gameState.hexalonSampleSystem?.flushIgnitions?.();
  gameState.gridSystem?.clearAllFires?.();
}

/**
 * @param {object} gameState
 * @param {DOMRect|null|undefined} [sourceRect] Inventory icon bounds (captured before card removal).
 * @returns {Promise<void>}
 */
export async function playTimepieceRewindSequence(gameState, sourceRect) {
  const snap = gameState.waveRewindSnapshot;
  if (!snap) {
    gameState.notificationSystem?.showToast?.('No wave snapshot — start a new wave first.', 3500, 'negative');
    return;
  }

  const renderer = gameState.renderer;
  let cine = null;

  try {
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('timepiece', { volumeMultiplier: 1.2 });
    }

    cine = startTimepieceCinematic({ iconSrc: getTimepieceIconSrc(), sourceRect });
    await cine.intro();

    mergeLiveDungeonEntrancesIntoRewindSnapshot(gameState, snap);
    applyWaveRewindMapState(gameState, snap, { refillGroveHealth: true });
    renderer?.beginTimepieceRewindCinematic?.();
    renderer?.startMapReveal?.();

    const mapRevealMs = Math.max(500, (renderer?.mapRevealDurationSec ?? 3) * 1000);
    await Promise.all([cine.outro(mapRevealMs + REVEAL_TAIL_MS), waitForMapRevealComplete(renderer)]);
  } finally {
    cine?.destroy();
    renderer?.endTimepieceRewindCinematic?.();
  }

  gameState.waveSystem?.finishTimepieceRewindToPlacement?.();
}

/**
 * Inventory click: confirm spending one Timepiece during an active wave.
 * @param {object} [gameState]
 */
export async function handleTimepieceInventoryClick(gameState) {
  const gs = gameState || (typeof window !== 'undefined' ? window.gameState : null);
  if (!gs) return;

  if (
    gs.isUpgradeSelectionMode ||
    gs.isTowerSellbackMode ||
    gs.isRepairSelectionMode ||
    gs.isPartsRecycleMode ||
    gs.isMovementTokenMode
  ) {
    return;
  }

  const owned = getTimepieceCount(gs);
  if (owned <= 0) return;

  if (!gs.wave?.isActive || gs.wave?.isPlacementPhase) {
    gs.notificationSystem?.showToast?.('Use a Timepiece during an active wave.', 3000, 'negative');
    return;
  }

  if (!gs.waveRewindSnapshot) {
    gs.notificationSystem?.showToast?.('Wave rewind unavailable for this wave.', 3000, 'negative');
    return;
  }

  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('button1');
  }

  if (typeof window !== 'undefined' && typeof window.pauseGameWithAudio === 'function') {
    window.pauseGameWithAudio({ loop: 'upgrade' });
  }
  if (typeof window !== 'undefined' && typeof window.syncPauseButton === 'function') {
    window.syncPauseButton();
  }

  const result = await showConfirmModal({
    title: 'Use Timepiece?',
    titleColor: TIMEPIECE_COLOR,
    message: 'Start the current wave over with no penalty.',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-green',
    itemIcon: `<img src="${getTimepieceIconSrc()}" style="width: 192px; height: auto; image-rendering: pixelated;" />`,
    pinDialogRight: true,
  });

  const resume = () => {
    if (typeof window !== 'undefined' && typeof window.resumeUnlessPausedByPlayer === 'function') {
      window.resumeUnlessPausedByPlayer({ withAudio: false });
    }
    if (typeof window !== 'undefined' && typeof window.syncPauseButton === 'function') {
      window.syncPauseButton();
    }
  };

  if (!result) {
    resume();
    return;
  }

  extinguishAllFiresImmediately(gs);

  const invCard = document.getElementById('timepiece-inventory');
  const invImg = invCard?.querySelector('img.timepiece-inventory-sprite, .icon img');
  const sourceRect = invImg?.getBoundingClientRect?.() || null;

  if (!spendTimepiece(gs)) {
    resume();
    return;
  }

  if (typeof window !== 'undefined' && typeof window.updateInventory === 'function') {
    window.updateInventory();
  }

  gs.timepieceRewindInProgress = true;
  try {
    await playTimepieceRewindSequence(gs, sourceRect);
    gs.notificationSystem?.showToast?.('Timepiece used — wave restarted.', 3500, 'positive');
  } finally {
    gs.timepieceRewindInProgress = false;
    window.updateInventory?.();
    window.updateUI?.();
  }
}