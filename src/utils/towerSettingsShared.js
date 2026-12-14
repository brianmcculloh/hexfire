import {
  CONFIG,
  clampPerimeterRing,
  clampChargeTargetDistance,
  normalizeChargeMode,
  normalizeSentinelMode,
} from '../config.js';
import { axialToPixel } from './hexMath.js';
import { assetUrl } from './assetUrl.js';

/** Accent for the Set all track. Matches each tower's settings panel. */
export const TOWER_SETTINGS_ACCENT = {
  [CONFIG.TOWER_TYPE_PERIMETER]: '#5a7fd4',
  [CONFIG.TOWER_TYPE_SENTINEL]: '#E6B000',
  [CONFIG.TOWER_TYPE_CHARGE]: '#3dcc4a',
};

const hiders = new Set();
/** Placed tower whose settings panel is open, so the map-towers row can stay highlighted. */
let openTowerSettingsId = null;
const SETTINGS_LEAVE_DELAY_MS = 500;
const SETTINGS_FADE_MS = 1000;

export function setOpenTowerSettingsId(towerId) {
  openTowerSettingsId = towerId || null;
  applyOpenTowerSettingsHighlight(openTowerSettingsId);
}

/** Placed-tower id for map-towers highlighting, including when the caller holds a live tower. */
export function placedTowerSettingsId(gameState, tower) {
  if (!tower?.id) return null;
  return gameState?.towerSystem?.getTower?.(tower.id) ? tower.id : null;
}

function applyOpenTowerSettingsHighlight(towerId) {
  const want = towerId == null || towerId === '' ? '' : String(towerId);
  document.querySelectorAll('.tower-status-card').forEach((card) => {
    const open = want !== '' && String(card.dataset.towerId) === want;
    card.classList.toggle('tower-status-card--settings-open', open);
    const row = card.closest('.tower-status-row') || card.parentElement;
    row?.classList.toggle('tower-status-row--settings-open', open);
  });
}

/** Id used to keep the matching Map Towers card and gear active while settings are open. */
export function highlightedTowerSettingsId(gameState, tower, options) {
  if (options?.highlightTowerId) return String(options.highlightTowerId);
  const placed = placedTowerSettingsId(gameState, tower);
  return placed ? String(placed) : null;
}

export function getOpenTowerSettingsId() {
  return openTowerSettingsId;
}

/**
 * Screen rect of a placed tower's hex, for parking the settings panel below it.
 * @returns {{ left: number, top: number, right: number, bottom: number, width: number, height: number } | null}
 */
function getPlacedTowerAnchorRect(gameState, tower) {
  const renderer = gameState?.renderer;
  const canvas = renderer?.canvas;
  if (!renderer || !canvas || tower?.q == null || tower?.r == null) return null;
  if (typeof renderer.worldToScreen !== 'function') return null;
  const { x, y } = axialToPixel(tower.q, tower.r);
  const screen = renderer.worldToScreen(x, y);
  const canvasRect = canvas.getBoundingClientRect();
  const zoom = renderer.getMapZoom?.() || 1;
  const radius = (CONFIG.HEX_RADIUS || 40) * zoom;
  const width = Math.sqrt(3) * radius;
  const height = 2 * radius;
  const left = canvasRect.left + screen.x - width / 2;
  const top = canvasRect.top + screen.y - height / 2;
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

export function registerTowerSettingsHider(fn) {
  hiders.add(fn);
}

export function hideAllTowerSettingsModals() {
  hiders.forEach((fn) => fn());
}

export function towerTypeHasSettings(type) {
  return type === CONFIG.TOWER_TYPE_PERIMETER
    || type === CONFIG.TOWER_TYPE_SENTINEL
    || type === CONFIG.TOWER_TYPE_CHARGE;
}

/**
 * Paint a settings range track so the filled portion ends at the thumb center.
 * @param {HTMLInputElement|null} slider
 */
export function updateSettingSliderFill(slider) {
  if (!slider) return;
  const min = parseFloat(slider.min);
  const max = parseFloat(slider.max);
  const val = parseFloat(slider.value);
  const minV = Number.isFinite(min) ? min : 0;
  const maxV = Number.isFinite(max) ? max : 100;
  const valV = Number.isFinite(val) ? val : minV;
  const span = maxV - minV;
  const t = span <= 0 ? 0 : (valV - minV) / span;

  const trackWidth = slider.getBoundingClientRect().width;
  const thumbW = parseFloat(getComputedStyle(slider).getPropertyValue('--setting-slider-thumb-w')) || 34;
  const thumbRatio = trackWidth > 0 ? Math.min(1, Math.max(0, thumbW / trackWidth)) : 0;
  const thumbCenterRatio = t * (1 - thumbRatio) + thumbRatio / 2;
  slider.style.setProperty('--slider-fill-pct', `${thumbCenterRatio * 100}%`);
}

/**
 * Section label with a live number, plus a settings-style range slider.
 * Max is the farthest value this tower can use; the track always runs min→max.
 * @param {HTMLElement} panel
 * @param {{ titleClass: string, title: string, min: number, max: number, value: number, ariaLabel: string, onInput: (n: number) => void, onCommit: (n: number) => void }} opts
 * @returns {{ setValue: (n: number) => void, getValue: () => number }}
 */
export function appendDistanceSlider(panel, opts) {
  const min = Math.floor(opts.min);
  const max = Math.max(min, Math.floor(opts.max));
  const clamp = (n) => {
    const value = Math.floor(Number(n));
    return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  };

  const title = document.createElement('div');
  title.className = opts.titleClass;

  const titleText = document.createElement('span');
  titleText.textContent = opts.title;

  const valueEl = document.createElement('span');
  valueEl.className = 'tower-distance-slider-value';

  title.appendChild(titleText);
  title.appendChild(valueEl);
  panel.appendChild(title);

  const bounds = document.createElement('div');
  bounds.className = 'tower-distance-slider-bounds';
  const minLabel = document.createElement('span');
  minLabel.textContent = String(min);
  const maxLabel = document.createElement('span');
  maxLabel.textContent = String(max);
  bounds.append(minLabel, maxLabel);
  panel.appendChild(bounds);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'setting-slider tower-distance-slider';
  slider.min = String(min);
  slider.max = String(max);
  slider.step = '1';
  slider.dataset.sliderFillWired = '1';
  slider.setAttribute('aria-label', opts.ariaLabel);
  panel.appendChild(slider);

  let value = clamp(opts.value);
  const paint = () => {
    slider.value = String(value);
    valueEl.textContent = String(value);
    updateSettingSliderFill(slider);
  };

  slider.addEventListener('input', () => {
    value = clamp(slider.value);
    valueEl.textContent = String(value);
    updateSettingSliderFill(slider);
    opts.onInput(value);
  });
  slider.addEventListener('change', () => {
    value = clamp(slider.value);
    valueEl.textContent = String(value);
    updateSettingSliderFill(slider);
    opts.onCommit(value);
  });
  slider.addEventListener('pointerdown', (e) => {
    panel.dataset.sliderDragging = '1';
    try { slider.setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    const clearDrag = () => { delete panel.dataset.sliderDragging; };
    document.addEventListener('pointerup', clearDrag, { capture: true, once: true });
    document.addEventListener('pointercancel', clearDrag, { capture: true, once: true });
  });

  paint();
  requestAnimationFrame(paint);
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => updateSettingSliderFill(slider));
    observer.observe(slider);
  }

  return {
    getValue: () => value,
    setValue: (n) => {
      value = clamp(n);
      paint();
    },
  };
}

export function isTowerSettingsBlocked(gameState) {
  const ih = gameState?.inputHandler;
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

function isPlacedTower(gameState, tower) {
  return !!(tower?.id && gameState?.towerSystem?.getTower?.(tower.id) === tower);
}

export function countOwnedTowersOfType(gameState, type) {
  if (!type) return 0;
  let count = 0;
  const placed = gameState?.towerSystem?.getAllTowers?.() || [];
  for (const tower of placed) {
    if (tower?.type === type) count += 1;
  }
  const inventory = gameState?.player?.inventory;
  for (const tower of inventory?.storedTowers || []) {
    if (tower?.type === type) count += 1;
  }
  for (const tower of inventory?.purchasedTowers || []) {
    if (tower?.type === type) count += 1;
  }
  return count;
}

function forEachOwnedTowerOfType(gameState, type, visit) {
  const placed = gameState?.towerSystem?.getAllTowers?.() || [];
  for (const tower of placed) {
    if (tower?.type === type) visit(tower);
  }
  const inventory = gameState?.player?.inventory;
  for (const tower of inventory?.storedTowers || []) {
    if (tower?.type === type) visit(tower);
  }
  for (const tower of inventory?.purchasedTowers || []) {
    if (tower?.type === type) visit(tower);
  }
}

export function readPerimeterRing(tower) {
  return clampPerimeterRing(tower?.perimeterRing ?? CONFIG.PERIMETER_RING_DEFAULT);
}

export function writePerimeterRing(gameState, tower, ring) {
  const clamped = clampPerimeterRing(ring);
  if (isPlacedTower(gameState, tower)) {
    gameState.towerSystem.setPerimeterRing(tower.id, clamped);
    return;
  }
  if (tower?.type === CONFIG.TOWER_TYPE_PERIMETER) tower.perimeterRing = clamped;
}

export function readSentinelMode(tower) {
  return normalizeSentinelMode(tower?.sentinelMode || CONFIG.SENTINEL_MODE_DEFAULT);
}

export function writeSentinelMode(gameState, tower, modeId) {
  const normalized = normalizeSentinelMode(modeId);
  const valid = (CONFIG.SENTINEL_MODES || []).some((mode) => mode.id === normalized);
  if (!valid) return;
  if (isPlacedTower(gameState, tower)) {
    gameState.towerSystem.setSentinelMode(tower.id, normalized);
    return;
  }
  if (tower?.type === CONFIG.TOWER_TYPE_SENTINEL) tower.sentinelMode = normalized;
}

export function readChargeMode(tower) {
  return normalizeChargeMode(tower?.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT);
}

export function writeChargeMode(gameState, tower, mode) {
  const normalized = normalizeChargeMode(mode);
  if (isPlacedTower(gameState, tower)) {
    gameState.towerSystem.setChargeMode(tower.id, normalized);
    return;
  }
  if (tower?.type === CONFIG.TOWER_TYPE_CHARGE) tower.chargeMode = normalized;
}

export function readChargeDistance(gameState, tower) {
  if (isPlacedTower(gameState, tower)) {
    const maxReach = gameState.towerSystem.getMaxChargeStepsInDirection(
      tower.q,
      tower.r,
      tower.direction
    );
    return clampChargeTargetDistance(
      tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT,
      maxReach
    );
  }
  return clampChargeTargetDistance(tower?.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT);
}

export function writeChargeDistance(gameState, tower, distance) {
  if (isPlacedTower(gameState, tower)) {
    gameState.towerSystem.setChargeTargetDistance(tower.id, distance);
    return;
  }
  if (tower?.type === CONFIG.TOWER_TYPE_CHARGE) {
    tower.chargeTargetDistance = clampChargeTargetDistance(distance);
  }
}

/**
 * Write a setting on the open tower, or on every owned tower of that type when Set all is on.
 * @returns {boolean} true when at least one tower's value changed
 */
export function applySettingToTargets(gameState, { type, tower, setAllOn, getValue, setValue }) {
  let changed = false;
  const visit = (target) => {
    if (!target) return;
    const before = getValue(target);
    setValue(target);
    if (getValue(target) !== before) changed = true;
  };
  if (setAllOn) forEachOwnedTowerOfType(gameState, type, visit);
  else visit(tower);
  return changed;
}

/** Remembered Set all state per tower type. Off until the player turns that type on. */
const setAllEnabledByType = new Map();

export function isSetAllEnabled(type) {
  return setAllEnabledByType.get(type) === true;
}

/** @returns {Record<string, true>|null} Types with Set all on (omit when all off). */
export function serializeSetAllEnabledByType() {
  const out = {};
  for (const [type, on] of setAllEnabledByType) {
    if (on) out[type] = true;
  }
  return Object.keys(out).length ? out : null;
}

/** Restore Set all toggles after load. */
export function restoreSetAllEnabledByType(data) {
  setAllEnabledByType.clear();
  if (!data || typeof data !== 'object') return;
  for (const [type, on] of Object.entries(data)) {
    if (on === true) setAllEnabledByType.set(type, true);
  }
}

/**
 * Smaller on/off switch matching the settings menu toggle.
 * @param {string} color
 * @param {{ checked?: boolean, onChange?: (on: boolean) => void }} [options]
 * @returns {{ el: HTMLElement, isOn: () => boolean }}
 */
export function createSetAllToggle(color, options = {}) {
  const row = document.createElement('div');
  row.className = 'tower-settings-set-all';
  row.style.setProperty('--set-all-color', color);

  const inputId = `tower-set-all-${Math.random().toString(36).slice(2, 9)}`;
  const label = document.createElement('label');
  label.className = 'tower-settings-set-all-label';
  label.htmlFor = inputId;
  label.textContent = 'Set all';

  const toggle = document.createElement('label');
  toggle.className = 'toggle-switch tower-settings-set-all-switch';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = inputId;
  input.checked = !!options.checked;
  const checkVisual = document.createElement('span');
  checkVisual.className = 'hexfire-check';
  checkVisual.setAttribute('aria-hidden', 'true');
  toggle.appendChild(input);
  toggle.appendChild(checkVisual);

  row.appendChild(label);
  row.appendChild(toggle);

  input.addEventListener('change', () => {
    options.onChange?.(input.checked);
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('button1');
    }
  });

  return { el: row, isOn: () => input.checked };
}

/**
 * Append Set all when the player owns more than one tower of this type.
 * The switch starts off, then keeps whatever the player last set for this tower type.
 * @returns {{ isOn: () => boolean }}
 */
export function appendSetAllToggle(panel, gameState, type) {
  if (countOwnedTowersOfType(gameState, type) <= 1) return { isOn: () => false };
  const toggle = createSetAllToggle(TOWER_SETTINGS_ACCENT[type] || '#4CAF50', {
    checked: isSetAllEnabled(type),
    onChange: (on) => setAllEnabledByType.set(type, !!on),
  });
  panel.appendChild(toggle.el);
  return toggle;
}

/**
 * Place a settings panel next to an anchor (or the click). Prefers below; flips above if needed.
 * @param {HTMLElement} panel
 * @param {number} clientX
 * @param {number} clientY
 * @param {{ anchorRect?: DOMRect|null, arrowClearance?: number, forceBelow?: boolean }} [options]
 */
export function placeSettingsPanel(panel, clientX, clientY, options = {}) {
  const margin = 12;
  const anchorRect = options.anchorRect || null;
  const arrowClearance = options.arrowClearance ?? 0;
  const forceBelow = options.forceBelow === true;
  const rect = panel.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left;
  let top;
  if (anchorRect) {
    left = anchorRect.left + anchorRect.width / 2 - rect.width / 2;
    const above = anchorRect.top - rect.height - margin;
    const below = anchorRect.bottom + margin + arrowClearance;
    const fitsBelow = below + rect.height <= vh - margin;
    const fitsAbove = above >= margin;
    if (forceBelow) {
      top = below;
    } else {
      const spaceBelow = vh - anchorRect.bottom - margin - arrowClearance;
      const spaceAbove = anchorRect.top - margin;
      if (fitsBelow || spaceBelow >= spaceAbove || !fitsAbove) {
        top = below;
      } else {
        top = above;
      }
    }
  } else {
    left = clientX - rect.width / 2;
    top = clientY + margin + arrowClearance;
    if (!forceBelow && top + rect.height > vh - margin) {
      top = clientY - rect.height - margin;
    }
  }

  left = Math.max(margin, Math.min(left, vw - rect.width - margin));
  top = Math.max(margin, Math.min(top, vh - rect.height - margin));
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

/**
 * Close when the player clicks outside the panel. Gear buttons handle their own toggle.
 * Stay open while the pointer is on the panel, then delay and fade after it leaves.
 * @param {HTMLElement} panel
 * @param {() => void} hide
 * @param {{ hide?: Function } | null | undefined} tooltipSystem
 * @param {string|null} [towerId]
 * @returns {(e: MouseEvent) => void}
 */
export function bindSettingsDismiss(panel, hide, tooltipSystem, towerId) {
  const onDocMouseDown = (e) => {
    if (panel.contains(e.target)) return;
    if (e.target?.closest?.('.tower-settings-gear')) return;
    hide();
    tooltipSystem?.hide?.();
  };
  if (towerId != null && towerId !== '') {
    const id = String(towerId);
    const refresh = () => setOpenTowerSettingsId(id);
    panel.addEventListener('pointerenter', refresh);
    refresh();
  }

  let leaveTimer = null;
  let fadeTimer = null;

  const cancelScheduledClose = () => {
    if (leaveTimer != null) {
      clearTimeout(leaveTimer);
      leaveTimer = null;
    }
    if (fadeTimer != null) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }
    panel.classList.remove('tower-settings-panel--fading');
  };

  panel.addEventListener('pointerenter', () => {
    if (!panel.isConnected) return;
    cancelScheduledClose();
  });
  panel.addEventListener('pointerleave', () => {
    if (!panel.isConnected) return;
    if (panel.dataset.sliderDragging === '1') return;
    cancelScheduledClose();
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      if (!panel.isConnected) return;
      panel.classList.add('tower-settings-panel--fading');
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        if (!panel.isConnected) return;
        hide();
        tooltipSystem?.hide?.();
      }, SETTINGS_FADE_MS);
    }, SETTINGS_LEAVE_DELAY_MS);
  });

  setTimeout(() => {
    if (panel.isConnected) document.addEventListener('mousedown', onDocMouseDown, true);
  }, 0);
  return onDocMouseDown;
}

function settingsModalGetter(type) {
  if (typeof window === 'undefined') return null;
  if (type === CONFIG.TOWER_TYPE_PERIMETER) return window.getPerimeterModeModalTower;
  if (type === CONFIG.TOWER_TYPE_SENTINEL) return window.getSentinelModeModalTower;
  if (type === CONFIG.TOWER_TYPE_CHARGE) return window.getChargeModeModalTower;
  return null;
}

function settingsModalShow(type) {
  if (typeof window === 'undefined') return null;
  if (type === CONFIG.TOWER_TYPE_PERIMETER) return window.showPerimeterModeModal;
  if (type === CONFIG.TOWER_TYPE_SENTINEL) return window.showSentinelModeModal;
  if (type === CONFIG.TOWER_TYPE_CHARGE) return window.showChargeModeModal;
  return null;
}

function settingsModalHide(type) {
  if (typeof window === 'undefined') return null;
  if (type === CONFIG.TOWER_TYPE_PERIMETER) return window.hidePerimeterModeModal;
  if (type === CONFIG.TOWER_TYPE_SENTINEL) return window.hideSentinelModeModal;
  if (type === CONFIG.TOWER_TYPE_CHARGE) return window.hideChargeModeModal;
  return null;
}

function isOpenSettingsTower(type, tower) {
  const current = settingsModalGetter(type)?.();
  if (!current || !tower) return false;
  if (current === tower) return true;
  return !!(tower.id && current.id === tower.id);
}

/**
 * Open (or keep) the settings panel for a placed map tower, parked below the hex.
 * @returns {boolean} true when this tower has settings and they are showing / already shown
 */
export function openPlacedTowerSettings(gameState, tower, clientX, clientY) {
  if (!tower || !towerTypeHasSettings(tower.type)) return false;
  if (!gameState || gameState.tutorialMode) return false;
  if (isTowerSettingsBlocked(gameState)) return false;

  if (isOpenSettingsTower(tower.type, tower)) return true;

  const show = settingsModalShow(tower.type);
  if (typeof show !== 'function') return false;
  const anchorRect = getPlacedTowerAnchorRect(gameState, tower);
  show(tower, clientX, clientY, {
    anchorRect,
    forceBelow: true,
  });
  return isOpenSettingsTower(tower.type, tower);
}

const GEAR_TOOLTIP_HTML =
  '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.4;">Click to change tower settings</div>';

/**
 * Gear button that opens this tower's settings next to `getAnchorRect`.
 * @param {object} gameState
 * @param {object} tower
 * @param {(button: HTMLButtonElement) => DOMRect} getAnchorRect
 * @returns {HTMLButtonElement|null}
 */
export function makeTowerSettingsGearButton(gameState, tower, getAnchorRect) {
  if (!tower || !towerTypeHasSettings(tower.type)) return null;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tower-settings-gear';
  if (tower.id) btn.dataset.towerId = String(tower.id);
  btn.setAttribute('aria-label', 'Tower settings');
  btn.innerHTML = `<img src="${assetUrl('assets/images/ui/tower-settings.png')}" alt="" draggable="false" />`;

  const tooltipSystemOf = (gs) => gs?.inputHandler?.tooltipSystem;

  const showGearTooltip = (gs, clientX, clientY) => {
    if (gs?.tutorialMode) return;
    tooltipSystemOf(gs)?.show?.(GEAR_TOOLTIP_HTML, clientX, clientY - 12);
  };

  btn.addEventListener('mouseenter', (e) => {
    e.stopPropagation();
    showGearTooltip(gameState || window.gameState, e.clientX, e.clientY);
  });
  btn.addEventListener('mousemove', (e) => {
    e.stopPropagation();
    showGearTooltip(gameState || window.gameState, e.clientX, e.clientY);
  });
  btn.addEventListener('mouseleave', (e) => {
    const gs = gameState || window.gameState;
    tooltipSystemOf(gs)?.hide?.();
    const card = btn.closest?.('.inventory-item');
    if (!card || !e.relatedTarget || !card.contains(e.relatedTarget) || btn.contains(e.relatedTarget)) return;
    const rect = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('mouseenter', {
      bubbles: false,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top,
    }));
  });

  btn.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    e.preventDefault();
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button !== 0) return;
    const gs = gameState || window.gameState;
    if (!gs || gs.tutorialMode || isTowerSettingsBlocked(gs)) return;
    tooltipSystemOf(gs)?.hide?.();

    const getter = settingsModalGetter(tower.type);
    if (getter?.() === tower) {
      settingsModalHide(tower.type)?.();
      return;
    }
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('button1');
    }
    const anchorRect = getAnchorRect(btn);
    const show = settingsModalShow(tower.type);
    const highlightTowerId = btn.closest('.tower-status-row') ? tower.id : null;
    if (highlightTowerId) {
      gs.hintSystem?.noteMapTowerGearUsed?.();
    }
    show?.(tower, anchorRect.left + anchorRect.width / 2, anchorRect.top, {
      anchorRect,
      highlightTowerId,
    });
  });

  return btn;
}

/**
 * Bottom-left gear on an inventory tower card. Shown while the card is hovered.
 * @param {HTMLElement} cardEl
 * @param {object} gameState
 * @param {object} tower
 */
export function attachTowerSettingsGear(cardEl, gameState, tower) {
  if (!cardEl || !towerTypeHasSettings(tower?.type)) return;
  cardEl.querySelector('.tower-settings-gear')?.remove();
  const btn = makeTowerSettingsGearButton(gameState, tower, () => cardEl.getBoundingClientRect());
  if (!btn) return;
  btn.classList.add('tower-settings-gear--inventory');
  cardEl.appendChild(btn);
}
