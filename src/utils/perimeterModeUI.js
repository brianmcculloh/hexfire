import { CONFIG, clampPerimeterRing } from '../config.js';
import {
  applySettingToTargets,
  appendSetAllToggle,
  bindSettingsDismiss,
  hideAllTowerSettingsModals,
  highlightedTowerSettingsId,
  appendDistanceSlider,
  placeSettingsPanel,
  readPerimeterRing,
  registerTowerSettingsHider,
  placedTowerSettingsId,
  setOpenTowerSettingsId,
  writePerimeterRing,
} from './towerSettingsShared.js';

let activeOverlay = null;
/** @type {string|null} Tower id while its ring picker is open (suppresses map tooltip for that tower). */
let activePerimeterModeTowerId = null;
/** @type {object|null} Tower whose ring picker is open (placed or inventory). */
let activePerimeterModeTower = null;
/** @type {number|null} Ring number highlighted on the map while hovering a picker button. */
let activePerimeterModePreviewRing = null;
/** @type {((e: MouseEvent) => void)|null} */
let dismissListener = null;

export function getPerimeterModeModalTowerId() {
  return activePerimeterModeTowerId;
}

export function getPerimeterModeModalTower() {
  return activePerimeterModeTower;
}

/** Ring hovered in the picker (null = show the tower's current ring on the map). */
export function getPerimeterModePreviewRing() {
  return activePerimeterModePreviewRing;
}

function setPerimeterModePreviewRing(ring) {
  activePerimeterModePreviewRing = ring == null ? null : clampPerimeterRing(ring);
}

/** True when map tooltips should be suppressed for this hex (perimeter ring picker open on a tower here). */
export function isHexUnderPerimeterModeModal(q, r, gameState) {
  const towerId = activePerimeterModeTowerId;
  if (!towerId || q == null || r == null) return false;
  const tower = gameState?.towerSystem?.getTower?.(towerId);
  return !!(tower && tower.q === q && tower.r === r);
}

/** True when a tower click should apply shield/upgrade/sellback/etc., not open the ring picker. */
export function isPerimeterModePickerBlocked(gameState, inputHandler = null) {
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

function hidePerimeterModeModal() {
  if (dismissListener) {
    document.removeEventListener('mousedown', dismissListener, true);
    dismissListener = null;
  }
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
  activePerimeterModeTowerId = null;
  activePerimeterModeTower = null;
  activePerimeterModePreviewRing = null;
  setOpenTowerSettingsId(null);
}

/**
 * Show the perimeter ring picker near the player's click.
 * @param {Object} gameState
 * @param {Object} tower - Placed perimeter tower data
 * @param {number} clientX
 * @param {number} clientY
 */
export function showPerimeterModeModal(gameState, tower, clientX, clientY, options = {}) {
  if (!tower || tower.type !== CONFIG.TOWER_TYPE_PERIMETER) return;
  if (isPerimeterModePickerBlocked(gameState, gameState?.inputHandler)) return;

  gameState?.inputHandler?.tooltipSystem?.hide?.();

  hideAllTowerSettingsModals();
  activePerimeterModeTower = tower;
  activePerimeterModeTowerId = placedTowerSettingsId(gameState, tower);
  const highlightId = highlightedTowerSettingsId(gameState, tower, options);
  setOpenTowerSettingsId(highlightId);

  const overlay = document.createElement('div');
  overlay.id = 'perimeterModeOverlay';
  overlay.className = 'perimeter-mode-overlay';
  activeOverlay = overlay;

  const panel = document.createElement('div');
  panel.className = 'perimeter-mode-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Target ring');

  const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
  let selectedRing = readPerimeterRing(tower);
  let setAll = { isOn: () => false };
  const minRing = CONFIG.PERIMETER_RING_MIN ?? 1;
  const maxRing = CONFIG.PERIMETER_RING_MAX ?? 10;
  let committedRing = selectedRing;
  let soundedRing = selectedRing;

  const applyRing = (ring) => {
    applySettingToTargets(gameState, {
      type: CONFIG.TOWER_TYPE_PERIMETER,
      tower,
      setAllOn: setAll.isOn(),
      getValue: readPerimeterRing,
      setValue: (target) => writePerimeterRing(gameState, target, ring),
    });
    selectedRing = readPerimeterRing(tower);
    setPerimeterModePreviewRing(selectedRing);
    if (selectedRing !== soundedRing) {
      soundedRing = selectedRing;
      window.AudioManager?.playSFX?.('setting_updated', { maxConcurrent: 6 });
    }
    if (selectedRing !== ring) ringControl.setValue(selectedRing);
  };

  const ringControl = appendDistanceSlider(panel, {
    titleClass: 'perimeter-mode-title',
    title: 'Target ring',
    min: minRing,
    max: maxRing,
    value: selectedRing,
    ariaLabel: 'Target ring',
    onInput: applyRing,
    onCommit: (ring) => {
      applyRing(ring);
      setPerimeterModePreviewRing(null);
      if (selectedRing === committedRing) return;
      committedRing = selectedRing;
      tooltipSystem?.hide?.();
      const toast = setAll.isOn()
        ? `All Perimeter Towers now target ring ${selectedRing}`
        : `Perimeter Tower now targets ring ${selectedRing}`;
      gameState.notificationSystem?.showToast?.(toast, 3500, 'neutral');
    },
  });
  setAll = appendSetAllToggle(panel, gameState, CONFIG.TOWER_TYPE_PERIMETER);
  panel.style.position = 'fixed';
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  placeSettingsPanel(panel, clientX, clientY, {
    anchorRect: options.anchorRect || null,
    arrowClearance: options.anchorRect ? 0 : 12,
    forceBelow: options.forceBelow === true,
  });
  dismissListener = bindSettingsDismiss(panel, hidePerimeterModeModal, tooltipSystem, highlightId);
}

registerTowerSettingsHider(hidePerimeterModeModal);

export function initPerimeterModeUI(gameState) {
  if (typeof window !== 'undefined') {
    window.showPerimeterModeModal = (tower, clientX, clientY, options) => {
      showPerimeterModeModal(gameState, tower, clientX, clientY, options);
    };
    window.hidePerimeterModeModal = hidePerimeterModeModal;
    window.getPerimeterModeModalTower = getPerimeterModeModalTower;
  }
}
