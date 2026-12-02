import { clampSuppressionBombLevel } from '../config.js';
import { showConfirmModal } from './modal.js';
import { createSetAllToggle } from './towerSettingsShared.js';
import {
  applyAutoSuppressionFormation,
  countEligibleInventoryBombs,
  countAutoSuppressionFormationPlacements,
} from './autoSuppressionFormations.js';

/** Cyan stack count on suppression bomb inventory cards */
export const AUTO_SUPPRESSION_ACCENT = '#00D9FF';

let activeOverlay = null;
let useAllBombLevels = false;

const AUTO_SUPPRESSION_OPTIONS = [
  {
    formation: /** @type {import('./autoSuppressionFormations.js').AutoSuppressionFormation} */ ('hexagon'),
    label: 'Hexagon Formation',
    tooltip: 'Six bombs at ring 4 from each map corner.',
  },
  {
    formation: 'defender',
    label: 'Defender Formation',
    tooltip: 'Cover the grove and every hex beside it.',
  },
  {
    formation: 'burning',
    label: 'Burning Formation',
    tooltip: 'Adjacent to every burning container on the map.',
  },
  {
    formation: 'water',
    label: 'Water Formation',
    tooltip: 'Adjacent to every water container on the map.',
  },
  {
    formation: 'hunter',
    label: 'Hunter Formation',
    tooltip: 'Ring dungeon entrances with adjacent bombs.',
  },
  {
    formation: 'protector',
    label: 'Protector Formation',
    tooltip: 'Ring dig sites with adjacent bombs.',
  },
  {
    formation: 'vortex',
    label: 'Vortex Formation',
    tooltip: 'One bomb near each active vortex.',
  },
  {
    formation: 'chaos',
    label: 'Chaos Formation',
    tooltip: 'Random open hexes until bombs or space runs out.',
  },
];

export function isAutoSuppressionUseAllBombLevels() {
  return useAllBombLevels;
}

export function setAutoSuppressionUseAllBombLevels(on) {
  useAllBombLevels = !!on;
}

export function serializeAutoSuppressionUseAllBombLevels() {
  return useAllBombLevels ? true : null;
}

export function restoreAutoSuppressionUseAllBombLevels(value) {
  useAllBombLevels = value === true;
}

export function isAutoSuppressionPickerOpen() {
  return !!activeOverlay;
}

/** @param {import('../main.js').GameState} gameState */
export function isAutoSuppressionPickerBlocked(gameState) {
  return !!(
    gameState?.isUpgradeSelectionMode ||
    gameState?.isDungeonRewardMode ||
    gameState?.isBundleReceiptMode ||
    gameState?.isTowerSellbackMode ||
    gameState?.isRepairSelectionMode ||
    gameState?.isPartsRecycleMode ||
    gameState?.isMovementTokenMode
  );
}

/**
 * @param {HTMLElement} cardEl
 * @param {import('../main.js').GameState} gameState
 * @param {number} level
 */
export function attachAutoSuppressionButton(cardEl, gameState, level) {
  if (!cardEl) return;

  cardEl.querySelector('.auto-suppression-btn')?.remove();

  if (gameState?.tutorialMode) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'auto-suppression-btn';
  btn.dataset.bombLevel = String(level);
  btn.setAttribute('aria-label', 'Auto-place suppression bombs in a formation');
  btn.innerHTML = '<img src="assets/images/misc/autoshields.png" alt="" draggable="false" />';

  const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
  const tooltipHtml =
    '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.4;">Click to place suppression bombs automatically</div>';

  const showBtnTooltip = (clientX, clientY) => {
    tooltipSystem?.show?.(tooltipHtml, clientX, clientY - 12);
  };

  const restoreCardTooltipIfNeeded = (relatedTarget) => {
    if (!tooltipSystem || !relatedTarget || !cardEl.contains(relatedTarget) || btn.contains(relatedTarget)) {
      return;
    }
    const levelMatch = cardEl.id?.match(/^suppression-bomb-to-place-level-(\d+)$/);
    const cardLevel = levelMatch ? parseInt(levelMatch[1], 10) : level;
    const sample = (gameState.player.inventory.purchasedSuppressionBombs || []).find((b) => b.level === cardLevel);
    const content = tooltipSystem.getSuppressionBombTooltipContentForInventory?.(sample || { level: cardLevel }, {
      placementDragHint: true,
    });
    if (!content) return;
    const rect = cardEl.getBoundingClientRect();
    tooltipSystem.show(content, rect.left + rect.width / 2, rect.top - 20);
  };

  btn.addEventListener('mouseenter', (e) => showBtnTooltip(e.clientX, e.clientY));
  btn.addEventListener('mouseleave', (e) => {
    tooltipSystem?.hide?.();
    restoreCardTooltipIfNeeded(e.relatedTarget);
  });
  btn.addEventListener('mousemove', (e) => showBtnTooltip(e.clientX, e.clientY));

  btn.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    e.preventDefault();
  });

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (isAutoSuppressionPickerBlocked(gameState)) return;
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('button1');
    }
    showAutoSuppressionModal(gameState, level, cardEl);
  });

  cardEl.appendChild(btn);
}

function hideAutoSuppressionPicker() {
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
}

/**
 * @param {DOMRect | null | undefined} preferred
 * @returns {DOMRect | null}
 */
function resolveAnchorRect(preferred) {
  if (preferred && preferred.width > 0 && preferred.height > 0) return preferred;
  const card = document.querySelector('[id^="suppression-bomb-to-place-level-"]');
  if (card) return card.getBoundingClientRect();
  const grid = document.getElementById('inventoryGrid');
  if (grid) return grid.getBoundingClientRect();
  return null;
}

/**
 * @param {HTMLElement} panel
 * @param {DOMRect | null} anchor
 */
function positionPanelNearAnchor(panel, anchor) {
  const margin = 12;
  const rect = panel.getBoundingClientRect();
  let left;
  let top;
  if (anchor) {
    left = anchor.left + anchor.width / 2 - rect.width / 2;
    top = anchor.top - rect.height - margin;
    if (top < margin) top = anchor.bottom + margin;
  } else {
    left = window.innerWidth / 2 - rect.width / 2;
    top = window.innerHeight / 2 - rect.height / 2;
  }
  left = Math.max(margin, Math.min(left, window.innerWidth - rect.width - margin));
  top = Math.max(margin, Math.min(top, window.innerHeight - rect.height - margin));
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {number} sourceLevel
 * @returns {string}
 */
function buildConfirmIconHtml(sourceLevel, placementCount) {
  const level = clampSuppressionBombLevel(sourceLevel);
  return `
    <div class="auto-suppression-confirm">
      <img src="assets/images/items/suppression_${level}.png" alt="" class="auto-suppression-confirm-bomb" draggable="false" />
      <span class="auto-suppression-confirm-count">x${placementCount}</span>
    </div>
  `;
}

function formationOptionButtonLabel(option, placementCount) {
  return `${option.label} (${placementCount})`;
}

/**
 * @param {HTMLElement} buttonsWrap
 * @param {import('../main.js').GameState} gameState
 * @param {number} sourceLevel
 */
function syncAutoSuppressionFormationButtons(buttonsWrap, gameState, sourceLevel) {
  const level = clampSuppressionBombLevel(sourceLevel);
  buttonsWrap.querySelectorAll('.auto-suppression-option-btn').forEach((btn) => {
    const formation = btn.dataset.formation;
    if (!formation) return;
    const count = countAutoSuppressionFormationPlacements(gameState, formation, useAllBombLevels, level);
    const option = AUTO_SUPPRESSION_OPTIONS.find((o) => o.formation === formation);
    if (!option) return;
    btn.textContent = formationOptionButtonLabel(option, count);
    const disabled = count <= 0;
    btn.classList.toggle('token-voucher-sellback-btn--disabled', disabled);
    btn.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  });
}

function isAutoSuppressionFormationBtnDisabled(btn) {
  return btn?.getAttribute('aria-disabled') === 'true';
}

/**
 * @param {import('../main.js').GameState} gameState
 * @param {number} sourceLevel
 * @param {HTMLElement | null} [anchorEl]
 */
export function showAutoSuppressionModal(gameState, sourceLevel, anchorEl = null) {
  if (isAutoSuppressionPickerBlocked(gameState)) return;

  const level = clampSuppressionBombLevel(sourceLevel);
  const bombs = gameState?.player?.inventory?.purchasedSuppressionBombs;
  if (!Array.isArray(bombs) || bombs.length === 0) {
    gameState.notificationSystem?.showToast?.('No suppression bombs to place.', 3000, 'neutral', { critical: true });
    return;
  }

  if (countEligibleInventoryBombs(gameState, useAllBombLevels, level) === 0) {
    gameState.notificationSystem?.showToast?.('No matching bombs to place.', 3000, 'neutral', { critical: true });
    return;
  }

  const preferredAnchorRect = anchorEl?.getBoundingClientRect?.() ?? null;

  gameState?.inputHandler?.tooltipSystem?.hide?.();
  if (typeof window !== 'undefined' && window.hideMovementTokenSellbackPicker) {
    window.hideMovementTokenSellbackPicker();
  }
  if (typeof window !== 'undefined' && window.hideAutoShieldsPicker) {
    window.hideAutoShieldsPicker();
  }
  hideAutoSuppressionPicker();

  gameState?.inputHandler?.cancelSuppressionBombPlacement?.();

  const overlay = document.createElement('div');
  overlay.id = 'autoSuppressionOverlay';
  overlay.className = 'token-voucher-sellback-overlay auto-suppression-overlay';
  activeOverlay = overlay;

  const panel = document.createElement('div');
  panel.className = 'token-voucher-sellback-panel auto-suppression-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Auto-suppression');

  const title = document.createElement('div');
  title.className = 'token-voucher-sellback-title';
  const titleIcon = document.createElement('img');
  titleIcon.src = `assets/images/items/suppression_${level}.png`;
  titleIcon.alt = '';
  titleIcon.draggable = false;
  titleIcon.className = 'auto-suppression-panel-title-icon';
  title.appendChild(titleIcon);
  title.appendChild(document.createTextNode('Auto-suppression'));
  panel.appendChild(title);

  const buttonsWrap = document.createElement('div');
  buttonsWrap.className = 'token-voucher-sellback-buttons';

  const tooltipSystem = gameState?.inputHandler?.tooltipSystem;

  AUTO_SUPPRESSION_OPTIONS.forEach((option) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'token-voucher-sellback-btn auto-suppression-option-btn';
    btn.dataset.formation = option.formation;
    btn.setAttribute('aria-label', option.label);

    const optionTooltipHtml = `<div style="color: #FFFFFF; font-size: 13px; line-height: 1.4;">${option.tooltip}</div>`;
    btn.addEventListener('mouseenter', (e) => {
      tooltipSystem?.show?.(optionTooltipHtml, e.clientX, e.clientY - 12);
    });
    btn.addEventListener('mousemove', (e) => {
      tooltipSystem?.show?.(optionTooltipHtml, e.clientX, e.clientY - 12);
    });
    btn.addEventListener('mouseleave', () => tooltipSystem?.hide?.());

    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (isAutoSuppressionFormationBtnDisabled(btn)) return;
      tooltipSystem?.hide?.();
      hideAutoSuppressionPicker();

      const placementCount = countAutoSuppressionFormationPlacements(
        gameState,
        option.formation,
        useAllBombLevels,
        level
      );
      if (placementCount <= 0) return;

      const confirmed = await showConfirmModal({
        title: 'Auto-place suppression bombs?',
        message: option.tooltip,
        confirmText: 'Place',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-purple',
        pinDialogRight: true,
        itemIcon: buildConfirmIconHtml(level, placementCount),
      });

      if (!confirmed) return;

      if (countEligibleInventoryBombs(gameState, useAllBombLevels, level) <= 0) {
        gameState.notificationSystem?.showToast?.('No matching bombs to place.', 3000, 'warning', { critical: true });
        return;
      }

      const { placed } = applyAutoSuppressionFormation(gameState, option.formation, useAllBombLevels, level, {
        animate: true,
      });

      if (placed <= 0) {
        gameState.notificationSystem?.showToast?.('No valid hexes to place bombs.', 3000, 'neutral', { critical: true });
      } else {
        gameState.notificationSystem?.showToast?.(
          `Placed ${placed} suppression bomb${placed === 1 ? '' : 's'}.`,
          3500,
          'positive'
        );
      }

      if (window.updateInventory) window.updateInventory();
      if (window.updateUI) window.updateUI();
      gameState.waveSystem?.updateClearAllButtonVisibility?.();
    });

    buttonsWrap.appendChild(btn);
  });

  syncAutoSuppressionFormationButtons(buttonsWrap, gameState, level);

  panel.appendChild(buttonsWrap);

  const toggleRow = createSetAllToggle(AUTO_SUPPRESSION_ACCENT, {
    checked: useAllBombLevels,
    onChange: (on) => {
      useAllBombLevels = !!on;
      syncAutoSuppressionFormationButtons(buttonsWrap, gameState, level);
    },
  });
  const label = toggleRow.el.querySelector('.tower-settings-set-all-label');
  if (label) label.textContent = 'All levels';
  panel.appendChild(toggleRow.el);

  panel.style.position = 'fixed';
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  positionPanelNearAnchor(panel, resolveAnchorRect(preferredAnchorRect));

  const onDocClick = (e) => {
    if (panel.contains(e.target)) return;
    hideAutoSuppressionPicker();
    document.removeEventListener('mousedown', onDocClick, true);
  };
  setTimeout(() => document.addEventListener('mousedown', onDocClick, true), 0);
}

export function initAutoSuppressionUI() {
  if (typeof window !== 'undefined') {
    window.hideAutoSuppressionPicker = hideAutoSuppressionPicker;
  }
}