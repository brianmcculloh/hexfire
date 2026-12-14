import { CONFIG, clampChargeTargetDistance, normalizeChargeMode, getChargeModeLabel } from '../config.js';
import {
  applySettingToTargets,
  appendSetAllToggle,
  bindSettingsDismiss,
  hideAllTowerSettingsModals,
  highlightedTowerSettingsId,
  appendDistanceSlider,
  placeSettingsPanel,
  readChargeDistance,
  readChargeMode,
  registerTowerSettingsHider,
  placedTowerSettingsId,
  setOpenTowerSettingsId,
  writeChargeDistance,
  writeChargeMode,
} from './towerSettingsShared.js';

let activeOverlay = null;
/** @type {string|null} Tower id while its picker is open. */
let activeChargeModeTowerId = null;
/** @type {object|null} Tower whose picker is open (placed or inventory). */
let activeChargeModeTower = null;
/** @type {((e: MouseEvent) => void)|null} */
let dismissListener = null;
/** @type {number|null} Target distance highlighted on the map while hovering a picker button. */
let activeChargeModePreviewDistance = null;
/** @type {string|null} Impact mode highlighted on the map while hovering a mode button. */
let activeChargeModePreviewImpactMode = null;

export function getChargeModeModalTowerId() {
  return activeChargeModeTowerId;
}

export function getChargeModeModalTower() {
  return activeChargeModeTower;
}

/** Target distance hovered in the picker (null = show the tower's current target on the map). */
export function getChargeModePreviewDistance() {
  return activeChargeModePreviewDistance;
}

/** Impact mode hovered in the picker (null = show the tower's current mode on the map). */
export function getChargeModePreviewImpactMode() {
  return activeChargeModePreviewImpactMode;
}

function setChargeModePreviewDistance(distance) {
  activeChargeModePreviewDistance = distance == null ? null : clampChargeTargetDistance(distance);
}

function setChargeModePreviewImpactMode(mode) {
  activeChargeModePreviewImpactMode = mode == null ? null : normalizeChargeMode(mode);
}

/** True when map tooltips should be suppressed for this hex (charge picker open on a tower here). */
export function isHexUnderChargeModeModal(q, r, gameState) {
  const towerId = activeChargeModeTowerId;
  if (!towerId || q == null || r == null) return false;
  const tower = gameState?.towerSystem?.getTower?.(towerId);
  return !!(tower && tower.q === q && tower.r === r);
}

/** True when a tower click should apply shield/upgrade/sellback/etc., not open the picker. */
export function isChargeModePickerBlocked(gameState, inputHandler = null) {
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

function hideChargeModeModal() {
  if (dismissListener) {
    document.removeEventListener('mousedown', dismissListener, true);
    dismissListener = null;
  }
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
  activeChargeModeTowerId = null;
  activeChargeModeTower = null;
  activeChargeModePreviewDistance = null;
  activeChargeModePreviewImpactMode = null;
  setOpenTowerSettingsId(null);
}

function getChargeImpactModeTooltipHtml(mode) {
  const title = `${String(mode?.label || mode?.id || 'Mode').toUpperCase()} MODE`;
  const body = mode?.tooltip || '';
  return `<div style="color:#fff;font-size:13px;line-height:1.45;max-width:220px;"><div style="font-weight:bold;margin-bottom:6px;">${title}</div>${body}</div>`;
}

/**
 * @param {Object} gameState
 * @param {Object} tower - Placed charge tower data
 * @param {number} clientX
 * @param {number} clientY
 */
export function showChargeModeModal(gameState, tower, clientX, clientY, options = {}) {
  if (!tower || tower.type !== CONFIG.TOWER_TYPE_CHARGE) return;
  if (isChargeModePickerBlocked(gameState, gameState?.inputHandler)) return;

  gameState?.inputHandler?.tooltipSystem?.hide?.();

  hideAllTowerSettingsModals();
  activeChargeModeTower = tower;
  const placedTower = placedTowerSettingsId(gameState, tower)
    ? gameState.towerSystem.getTower(tower.id)
    : null;
  activeChargeModeTowerId = placedTower ? tower.id : null;
  const highlightId = highlightedTowerSettingsId(gameState, tower, options);
  setOpenTowerSettingsId(highlightId);

  const maxReach = placedTower
    ? (gameState.towerSystem?.getMaxChargeStepsInDirection?.(
      tower.q,
      tower.r,
      tower.direction
    ) ?? CONFIG.CHARGE_TARGET_MAX)
    : (CONFIG.CHARGE_TARGET_MAX ?? 20);

  const overlay = document.createElement('div');
  overlay.id = 'chargeModeOverlay';
  overlay.className = 'charge-mode-overlay';
  activeOverlay = overlay;

  const panel = document.createElement('div');
  panel.className = 'charge-mode-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Charge tower settings');

  const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
  let selectedMode = readChargeMode(tower);
  let selectedDistance = readChargeDistance(gameState, tower);
  let setAll = { isOn: () => false };

  const syncImpactButtons = () => {
    impactButtonsWrap.querySelectorAll('.charge-mode-impact-btn').forEach((el) => {
      const isActive = el.dataset.mode === selectedMode;
      el.classList.toggle('charge-mode-impact-btn--active', isActive);
      el.classList.toggle('charge-mode-impact-btn--inactive', !isActive);
    });
  };

  const impactTitle = document.createElement('div');
  impactTitle.className = 'charge-mode-title';
  impactTitle.textContent = 'Impact mode';
  panel.appendChild(impactTitle);

  const impactButtonsWrap = document.createElement('div');
  impactButtonsWrap.className = 'charge-mode-impact-buttons';

  (CONFIG.CHARGE_MODES || []).forEach((mode) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'charge-mode-impact-btn';
    btn.classList.add(`charge-mode-impact-btn--${mode.id}`);
    btn.dataset.mode = mode.id;
    btn.setAttribute('aria-label', mode.label);
    if (mode.id === selectedMode) {
      btn.classList.add('charge-mode-impact-btn--active');
    } else {
      btn.classList.add('charge-mode-impact-btn--inactive');
    }

    const icon = document.createElement('img');
    icon.src = mode.icon;
    icon.alt = '';
    icon.className = 'charge-mode-impact-btn-icon';
    icon.draggable = false;
    btn.appendChild(icon);

    btn.addEventListener('mouseenter', (e) => {
      if (!tooltipSystem || !mode.tooltip) return;
      tooltipSystem.show(getChargeImpactModeTooltipHtml(mode), e.clientX, e.clientY - 12);
    });
    btn.addEventListener('mouseleave', () => tooltipSystem?.hide?.());
    btn.addEventListener('mousemove', (e) => {
      if (!tooltipSystem || !mode.tooltip) return;
      tooltipSystem.show(getChargeImpactModeTooltipHtml(mode), e.clientX, e.clientY - 12);
    });

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const changed = applySettingToTargets(gameState, {
        type: CONFIG.TOWER_TYPE_CHARGE,
        tower,
        setAllOn: setAll.isOn(),
        getValue: readChargeMode,
        setValue: (target) => writeChargeMode(gameState, target, mode.id),
      });
      selectedMode = readChargeMode(tower);
      syncImpactButtons();
      tooltipSystem?.hide?.();
      if (!changed) return;
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('mode_selected');
      }
      const label = getChargeModeLabel(selectedMode);
      const toast = setAll.isOn()
        ? `All Charge Towers now use ${label} impact`
        : `Charge Tower now uses ${label} impact`;
      gameState.notificationSystem?.showToast?.(toast, 3500, 'neutral');
    });

    impactButtonsWrap.appendChild(btn);
  });

  impactButtonsWrap.addEventListener('mouseover', (e) => {
    const btn = e.target.closest?.('.charge-mode-impact-btn');
    if (!btn) return;
    setChargeModePreviewImpactMode(btn.dataset.mode);
  });
  impactButtonsWrap.addEventListener('mouseleave', () => {
    setChargeModePreviewImpactMode(null);
  });

  panel.appendChild(impactButtonsWrap);

  const minDistance = CONFIG.CHARGE_TARGET_MIN ?? 1;
  const absoluteMax = CONFIG.CHARGE_TARGET_MAX ?? 20;
  const sliderMax = Math.max(minDistance, Math.min(absoluteMax, Math.floor(maxReach) || minDistance));
  let committedDistance = selectedDistance;
  let soundedDistance = selectedDistance;

  const applyDistance = (distance) => {
    applySettingToTargets(gameState, {
      type: CONFIG.TOWER_TYPE_CHARGE,
      tower,
      setAllOn: setAll.isOn(),
      getValue: (target) => readChargeDistance(gameState, target),
      setValue: (target) => writeChargeDistance(gameState, target, distance),
    });
    selectedDistance = readChargeDistance(gameState, tower);
    setChargeModePreviewDistance(selectedDistance);
    if (selectedDistance !== soundedDistance) {
      soundedDistance = selectedDistance;
      window.AudioManager?.playSFX?.('setting_updated', { maxConcurrent: 6 });
    }
    if (selectedDistance !== distance) distanceControl.setValue(selectedDistance);
  };

  const distanceControl = appendDistanceSlider(panel, {
    titleClass: 'charge-mode-title charge-mode-title--spaced',
    title: 'Target hex',
    min: minDistance,
    max: sliderMax,
    value: selectedDistance,
    ariaLabel: 'Target hex',
    onInput: applyDistance,
    onCommit: (distance) => {
      applyDistance(distance);
      setChargeModePreviewDistance(null);
      if (selectedDistance === committedDistance) return;
      committedDistance = selectedDistance;
      tooltipSystem?.hide?.();
      const toast = setAll.isOn()
        ? `All Charge Towers now target hex ${selectedDistance}`
        : `Charge Tower now targets hex ${selectedDistance}`;
      gameState.notificationSystem?.showToast?.(toast, 3500, 'neutral');
    },
  });
  setAll = appendSetAllToggle(panel, gameState, CONFIG.TOWER_TYPE_CHARGE);
  panel.style.position = 'fixed';
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  placeSettingsPanel(panel, clientX, clientY, {
    anchorRect: options.anchorRect || null,
    arrowClearance: options.anchorRect ? 0 : 12,
    forceBelow: options.forceBelow === true,
  });
  dismissListener = bindSettingsDismiss(panel, hideChargeModeModal, tooltipSystem, highlightId);
}

registerTowerSettingsHider(hideChargeModeModal);

export function initChargeModeUI(gameState) {
  if (typeof window !== 'undefined') {
    window.showChargeModeModal = (tower, clientX, clientY, options) => {
      showChargeModeModal(gameState, tower, clientX, clientY, options);
    };
    window.hideChargeModeModal = hideChargeModeModal;
    window.getChargeModeModalTower = getChargeModeModalTower;
  }
}
