import { CONFIG, getSentinelModeLabel } from '../config.js';
import { assetUrl } from './assetUrl.js';
import {
  applySettingToTargets,
  appendSetAllToggle,
  bindSettingsDismiss,
  hideAllTowerSettingsModals,
  highlightedTowerSettingsId,
  placeSettingsPanel,
  readSentinelMode,
  registerTowerSettingsHider,
  placedTowerSettingsId,
  setOpenTowerSettingsId,
  writeSentinelMode,
} from './towerSettingsShared.js';

let activeOverlay = null;
/** @type {string|null} Tower id while its mode picker is open (suppresses map tooltip for that tower). */
let activeSentinelModeTowerId = null;
/** @type {object|null} Tower whose mode picker is open (placed or inventory). */
let activeSentinelModeTower = null;
/** @type {((e: MouseEvent) => void)|null} */
let dismissListener = null;

export function getSentinelModeModalTowerId() {
  return activeSentinelModeTowerId;
}

export function getSentinelModeModalTower() {
  return activeSentinelModeTower;
}

/** True when map tooltips should be suppressed for this hex (sentinel mode picker open on a tower here). */
export function isHexUnderSentinelModeModal(q, r, gameState) {
  const towerId = activeSentinelModeTowerId;
  if (!towerId || q == null || r == null) return false;
  const tower = gameState?.towerSystem?.getTower?.(towerId);
  return !!(tower && tower.q === q && tower.r === r);
}

/** True when a tower click should apply shield/upgrade/sellback/etc., not open the mode picker. */
export function isSentinelModePickerBlocked(gameState, inputHandler = null) {
  const ih = inputHandler ?? gameState?.inputHandler;
  return !!(
    gameState?.isUpgradeSelectionMode ||
    gameState?.isTowerSellbackMode ||
    gameState?.isRepairSelectionMode ||
    gameState?.isPartsRecycleMode ||
    gameState?.isMovementTokenMode ||
    ih?.selectedShieldForPlacement ||
    ih?.selectedTowerForPlacement
  );
}

function hideSentinelModeModal() {
  if (dismissListener) {
    document.removeEventListener('mousedown', dismissListener, true);
    dismissListener = null;
  }
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
  activeSentinelModeTowerId = null;
  activeSentinelModeTower = null;
  setOpenTowerSettingsId(null);
}

/**
 * Show the sentinel mode picker near the player's click.
 * @param {Object} gameState
 * @param {Object} tower - Placed sentinel tower data
 * @param {number} clientX
 * @param {number} clientY
 */
export function showSentinelModeModal(gameState, tower, clientX, clientY, options = {}) {
  if (!tower || tower.type !== CONFIG.TOWER_TYPE_SENTINEL) return;
  if (isSentinelModePickerBlocked(gameState, gameState?.inputHandler)) return;

  gameState?.inputHandler?.tooltipSystem?.hide?.();

  hideAllTowerSettingsModals();
  activeSentinelModeTower = tower;
  activeSentinelModeTowerId = placedTowerSettingsId(gameState, tower);
  const highlightId = highlightedTowerSettingsId(gameState, tower, options);
  setOpenTowerSettingsId(highlightId);

  const overlay = document.createElement('div');
  overlay.id = 'sentinelModeOverlay';
  overlay.className = 'sentinel-mode-overlay';
  activeOverlay = overlay;

  const panel = document.createElement('div');
  panel.className = 'sentinel-mode-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Tower mode');

  const title = document.createElement('div');
  title.className = 'sentinel-mode-title';
  title.textContent = 'Sentinel mode:';
  panel.appendChild(title);

  const buttonsWrap = document.createElement('div');
  buttonsWrap.className = 'sentinel-mode-buttons';

  const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
  let selectedMode = readSentinelMode(tower);
  let setAll = { isOn: () => false };
  const modes = CONFIG.SENTINEL_MODES || [];

  const syncModeButtons = () => {
    buttonsWrap.querySelectorAll('.sentinel-mode-btn').forEach((el) => {
      const isActive = el.dataset.mode === selectedMode;
      el.classList.toggle('sentinel-mode-btn--active', isActive);
      el.classList.toggle('sentinel-mode-btn--inactive', !isActive);
    });
  };

  modes.forEach((mode) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sentinel-mode-btn';
    if (mode.id === CONFIG.SENTINEL_MODE_RANDOM) {
      btn.classList.add('sentinel-mode-btn--full-width');
    }
    btn.dataset.mode = mode.id;
    btn.setAttribute('aria-label', mode.label);
    if (mode.id === selectedMode) {
      btn.classList.add('sentinel-mode-btn--active');
    } else {
      btn.classList.add('sentinel-mode-btn--inactive');
    }

    const iconSrcs = Array.isArray(mode.icons) && mode.icons.length > 0
      ? mode.icons
      : (mode.icon ? [mode.icon] : []);
    const makeIcon = (src) => {
      const icon = document.createElement('img');
      icon.src = assetUrl(src);
      icon.alt = '';
      icon.className = 'sentinel-mode-btn-icon';
      if (mode.id === CONFIG.SENTINEL_MODE_VORTEX || mode.id === 'vortex') {
        icon.classList.add('sentinel-mode-btn-icon--vortex');
      }
      icon.draggable = false;
      const iconScale = mode.iconScale || 1;
      if (iconScale !== 1 && iconSrcs.length === 1) {
        const h = Math.round(34 * iconScale);
        icon.style.height = `${h}px`;
        icon.style.maxHeight = `${h}px`;
        icon.style.maxWidth = `${Math.round(43 * iconScale)}px`;
      }
      if (mode.iconRotateDeg && iconSrcs.length === 1) {
        icon.style.transform = `rotate(${mode.iconRotateDeg}deg)`;
      }
      return icon;
    };
    if (iconSrcs.length > 1) {
      const stack = document.createElement('span');
      stack.className = 'sentinel-mode-btn-icon-stack';
      iconSrcs.forEach((src) => stack.appendChild(makeIcon(src)));
      btn.appendChild(stack);
    } else if (iconSrcs.length === 1) {
      btn.appendChild(makeIcon(iconSrcs[0]));
    }

    btn.addEventListener('mouseenter', (e) => {
      if (!tooltipSystem || !mode.tooltip) return;
      tooltipSystem.show(
        `<div style="color:#fff;font-size:13px;line-height:1.35;max-width:220px;">${mode.tooltip}</div>`,
        e.clientX,
        e.clientY - 12
      );
    });
    btn.addEventListener('mouseleave', () => tooltipSystem?.hide?.());
    btn.addEventListener('mousemove', (e) => {
      if (!tooltipSystem || !mode.tooltip) return;
      tooltipSystem.show(
        `<div style="color:#fff;font-size:13px;line-height:1.35;max-width:220px;">${mode.tooltip}</div>`,
        e.clientX,
        e.clientY - 12
      );
    });

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const changed = applySettingToTargets(gameState, {
        type: CONFIG.TOWER_TYPE_SENTINEL,
        tower,
        setAllOn: setAll.isOn(),
        getValue: readSentinelMode,
        setValue: (target) => writeSentinelMode(gameState, target, mode.id),
      });
      selectedMode = readSentinelMode(tower);
      syncModeButtons();
      tooltipSystem?.hide?.();
      if (!changed) return;
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('mode_selected');
      }
      const label = getSentinelModeLabel(selectedMode);
      const toast = setAll.isOn()
        ? `All Sentinel Towers now use ${label}`
        : `Sentinel Tower mode changed to ${label}`;
      gameState.notificationSystem?.showToast?.(toast, 3500, 'neutral');
    });

    buttonsWrap.appendChild(btn);
  });

  panel.appendChild(buttonsWrap);
  setAll = appendSetAllToggle(panel, gameState, CONFIG.TOWER_TYPE_SENTINEL);
  panel.style.position = 'fixed';
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  placeSettingsPanel(panel, clientX, clientY, {
    anchorRect: options.anchorRect || null,
    arrowClearance: options.anchorRect ? 0 : 12,
    forceBelow: options.forceBelow === true,
  });
  dismissListener = bindSettingsDismiss(panel, hideSentinelModeModal, tooltipSystem, highlightId);
}

registerTowerSettingsHider(hideSentinelModeModal);

export function initSentinelModeUI(gameState) {
  if (typeof window !== 'undefined') {
    window.showSentinelModeModal = (tower, clientX, clientY, options) => {
      showSentinelModeModal(gameState, tower, clientX, clientY, options);
    };
    window.hideSentinelModeModal = hideSentinelModeModal;
    window.getSentinelModeModalTower = getSentinelModeModalTower;
  }
}
