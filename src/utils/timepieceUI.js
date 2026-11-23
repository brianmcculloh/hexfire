// Timepiece inventory stack — grant, spend, and use-confirm UI + rewind sequence

import { getTimepieceItemSpritePath } from '../config.js';
import { showConfirmModal } from './modal.js';
import {
  applyWaveRewindMapState,
  mergeLiveDungeonEntrancesIntoRewindSnapshot,
} from './waveRewindSnapshot.js';
import { assetUrl } from './assetUrl.js';

export const TIMEPIECE_COLOR = '#E8C547';

export function getTimepieceIconSrc() {
  return assetUrl(getTimepieceItemSpritePath());
}

const BLACK_FADE_BASE_MS = 380;
/** Added to fade-in and fade-out of the black backdrop. */
const BLACK_FADE_DURATION_EXTRA_MS = 1000;
const BLACK_FADE_IN_MS = BLACK_FADE_BASE_MS + BLACK_FADE_DURATION_EXTRA_MS;
/** Wait after confirm before the backdrop begins fading to black (icon still flies immediately). */
const BLACK_FADE_DELAY_MS = 2000;
/** Extra time at full black after fade-in completes, before map reveal. */
const BLACK_HOLD_EXTRA_MS = 1000;
const FLY_TO_CENTER_MS = 520;
const CENTER_HOLD_MS = 180;
const ICON_FADE_OUT_MS = 900;
/** Start fading the center icon this many ms before the map reveal finishes. */
const ICON_FADE_BEFORE_MAP_DONE_MS = 2000;
const TIMELINE_EASE = (t) => 1 - (1 - t) ** 2;

function mountTimepieceCinematicOverlay() {
  if (typeof document === 'undefined') return null;
  document.getElementById('timepiece-cinematic')?.remove();

  const root = document.createElement('div');
  root.id = 'timepiece-cinematic';
  root.className = 'timepiece-cinematic';
  root.setAttribute('aria-hidden', 'true');

  const backdrop = document.createElement('div');
  backdrop.className = 'timepiece-cinematic-backdrop';

  const icon = document.createElement('img');
  icon.className = 'timepiece-cinematic-icon';
  icon.src = getTimepieceIconSrc();
  icon.alt = '';
  icon.decoding = 'async';

  root.appendChild(backdrop);
  root.appendChild(icon);
  document.body.appendChild(root);
  return { root, backdrop, icon };
}

function teardownTimepieceCinematicOverlay() {
  document.getElementById('timepiece-cinematic')?.remove();
}

/**
 * @param {HTMLElement} el
 * @param {number} from
 * @param {number} to
 * @param {number} durationMs
 */
function animateElementOpacity(el, from, to, durationMs) {
  if (!el || durationMs <= 0) {
    if (el) el.style.opacity = String(to);
    return Promise.resolve();
  }
  const start = performance.now();
  el.style.opacity = String(from);
  return new Promise((resolve) => {
    const step = (now) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = TIMELINE_EASE(t);
      el.style.opacity = String(from + (to - from) * eased);
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getTimepieceCinematicTargetWidth() {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  return Math.min(520, vw * 0.72);
}

/**
 * @param {HTMLImageElement} icon
 * @param {DOMRect} fromRect
 */
function placeIconAtInventoryRect(icon, fromRect) {
  icon.classList.add('timepiece-cinematic-icon--flying');
  icon.style.opacity = '1';
  icon.style.left = `${fromRect.left}px`;
  icon.style.top = `${fromRect.top}px`;
  icon.style.width = `${fromRect.width}px`;
  icon.style.height = `${fromRect.height}px`;
}

/**
 * @param {HTMLImageElement} icon
 * @param {DOMRect|null|undefined} fromRect
 */
function flyTimepieceIconToCenter(icon, fromRect) {
  if (!icon || !fromRect || fromRect.width <= 0) {
    icon.classList.remove('timepiece-cinematic-icon--flying');
    icon.style.opacity = '1';
    return Promise.resolve();
  }

  placeIconAtInventoryRect(icon, fromRect);
  const targetW = getTimepieceCinematicTargetWidth();

  return new Promise((resolve) => {
    const onEnd = (e) => {
      if (e.propertyName && e.propertyName !== 'transform' && e.propertyName !== 'width') return;
      icon.removeEventListener('transitionend', onEnd);
      icon.classList.remove('timepiece-cinematic-icon--flying');
      icon.classList.add('timepiece-cinematic-icon--centered');
      resolve();
    };
    icon.addEventListener('transitionend', onEnd);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        icon.style.transition = `left ${FLY_TO_CENTER_MS}ms ease, top ${FLY_TO_CENTER_MS}ms ease, width ${FLY_TO_CENTER_MS}ms ease, height ${FLY_TO_CENTER_MS}ms ease, transform ${FLY_TO_CENTER_MS}ms ease`;
        icon.style.left = '50%';
        icon.style.top = '50%';
        icon.style.width = `${targetW}px`;
        icon.style.height = 'auto';
        icon.style.transform = 'translate(-50%, calc(-50% + 10px))';
      });
    });

    window.setTimeout(() => {
      icon.removeEventListener('transitionend', onEnd);
      icon.classList.remove('timepiece-cinematic-icon--flying');
      icon.classList.add('timepiece-cinematic-icon--centered');
      resolve();
    }, FLY_TO_CENTER_MS + 80);
  });
}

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

  try {
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('timepiece', { volumeMultiplier: 1.2 });
    }

    const overlay = mountTimepieceCinematicOverlay();

    if (overlay) {
      overlay.backdrop.style.opacity = '0';
      overlay.icon.style.opacity = '0';

      const flyPromise = flyTimepieceIconToCenter(overlay.icon, sourceRect);
      const blackIn = sleep(BLACK_FADE_DELAY_MS).then(() =>
        animateElementOpacity(overlay.backdrop, 0, 1, BLACK_FADE_IN_MS)
      );

      await Promise.all([flyPromise, blackIn]);
      await sleep(CENTER_HOLD_MS + BLACK_HOLD_EXTRA_MS);
    }

    mergeLiveDungeonEntrancesIntoRewindSnapshot(gameState, snap);
    applyWaveRewindMapState(gameState, snap, { refillGroveHealth: true });
    renderer?.beginTimepieceRewindCinematic?.();
    renderer?.startMapReveal?.();

    const mapRevealMs = Math.max(500, (renderer?.mapRevealDurationSec ?? 3) * 1000);
    const blackFadeOutMs = mapRevealMs + BLACK_FADE_DURATION_EXTRA_MS;
    const iconFadeDelay = Math.max(0, mapRevealMs - ICON_FADE_BEFORE_MAP_DONE_MS);

    if (overlay) {
      const backdropPromise = animateElementOpacity(overlay.backdrop, 1, 0, blackFadeOutMs);
      const iconPromise = sleep(iconFadeDelay).then(() =>
        animateElementOpacity(overlay.icon, Number(overlay.icon.style.opacity) || 1, 0, ICON_FADE_OUT_MS)
      );
      await Promise.all([backdropPromise, iconPromise, waitForMapRevealComplete(renderer)]);
    } else {
      await waitForMapRevealComplete(renderer);
    }
  } finally {
    teardownTimepieceCinematicOverlay();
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