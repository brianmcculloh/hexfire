// Runtime for gameplay hints: game-time delays, tutorial-style bubbles, one-time seen flags.

import { CONFIG, getArtifactById } from '../config.js';
import { getTowerDisplayName } from '../configHelpers.js';
import { getHintByTrigger } from '../hints.js';
import { axialToPixel } from '../utils/hexMath.js';
import { setLocalStorageItemWithRetry } from '../utils/localStorageQuota.js';
import {
  isItemRevealEventTarget,
  isItemRevealOpen,
  isScreenBlockingPostRevealTips,
} from '../utils/itemReveal.js';
import { fitCheebryCornerWrap } from '../utils/cheebryCorner.js';
import { formatTutorialSpeechHtml } from '../tutorial.js';
import { sortTowersForMapTowersPanel } from '../utils/towerStatusPanel.js';
import { towerTypeHasSettings } from '../utils/towerSettingsShared.js';

const SEEN_STORAGE_KEY = 'hexfire_hints_seen';
const MAP_TOWER_GEAR_USED_KEY = 'hexfire_map_tower_gear_used';
const MAP_TOWER_GEAR_DELAY_SECONDS = 5;
const SHOP_TAB_OPENED_KEY = 'hexfire_shop_tab_opened';
const HINT_FADE_MS = 240;
const HINT_DISABLE_NOTE = 'Turn off tips<br>in Settings';
const HINT_UNSTICK_MS = 800;

function loadSeenIds() {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveSeenIds(seen) {
  setLocalStorageItemWithRetry(SEEN_STORAGE_KEY, JSON.stringify([...seen]));
}

export class HintSystem {
  constructor(gameState) {
    this.gameState = gameState;
    /** @type {Set<string>} */
    this.seen = loadSeenIds();
    /** @type {Array<{ hint: object, context: object, remaining: number }>} */
    this.queue = [];
    this.active = null;
    this.stepIndex = 0;
    this.autoPaused = false;
    this._scrollToken = 0;
    this._presentAt = 0;
    this._ensuring = false;
    /** Wave number when the player first placed a tower with map-gear settings. */
    this._mapTowerGearAnchorWave = null;
    /** Seconds until the map-tower-gear tip may fire; null when not scheduled. */
    this._mapTowerGearCountdown = null;

    document.addEventListener('click', (e) => this._onPointer(e), true);
    document.addEventListener('mousedown', (e) => this._onPointer(e), true);
    this.bindArtifactPreview();
  }

  get isActive() {
    return !!this.active;
  }

  hintsEnabled() {
    return CONFIG.ENABLE_HINTS !== false;
  }

  /** @param {string} id */
  hasSeen(id) {
    return !!id && this.seen.has(id);
  }

  /**
   * @param {string} trigger
   * @param {object} [context]
   */
  notify(trigger, context = {}) {
    if (!this.hintsEnabled()) return;
    if (this.gameState.tutorialMode || this.gameState.gameOver) return;
    if (trigger === 'firstWavePlacement') {
      if (this.hasOpenedShopTab() || !this._isFirstWavePlacement()) return;
    }
    if (trigger === 'firstWaveStart' && !this._isFirstWavePlacement()) return;
    const hint = getHintByTrigger(trigger);
    if (!hint || this.seen.has(hint.id)) return;
    if (this.active?.hint?.id === hint.id) return;
    if (this.queue.some((entry) => entry.hint.id === hint.id)) return;

    this.queue.push({
      hint,
      context: { ...context },
      remaining: Math.max(0, Number(hint.offsetSeconds) || 0),
      waitForPlacement: context.waitForPlacement === true,
      startStepIndex: Math.max(0, Math.floor(Number(context.startStepIndex) || 0)),
    });
    this.tryPresent();
  }

  /**
   * @param {number} deltaSeconds - Unpaused frame time. Pass 0 while paused.
   */
  tick(deltaSeconds) {
    const now = performance.now();
    for (const entry of this.queue) {
      const realTime = entry.hint.countWhilePaused === true;
      if (!this._countdownOpen(entry)) {
        if (realTime) entry._realMark = now;
        continue;
      }
      let dt = Math.max(0, Number(deltaSeconds) || 0);
      if (realTime) {
        if (entry._realMark == null) entry._realMark = now;
        dt = Math.max(0, (now - entry._realMark) / 1000);
        entry._realMark = now;
      } else if (dt <= 0) {
        continue;
      }
      entry.remaining = Math.max(0, entry.remaining - dt);
    }
    this._tickMapTowerGearHint(deltaSeconds);
    this.tryPresent();
  }

  tryPresent() {
    if (this.active || !this.hintsEnabled()) return false;
    if (this.gameState.tutorialMode || this.gameState.gameOver) return false;
    const index = this.queue.findIndex((entry) => entry.remaining <= 0 && this._presentGateOpen(entry));
    if (index < 0) return false;
    const [entry] = this.queue.splice(index, 1);
    this._present(entry);
    return true;
  }

  resetSeen() {
    this.seen = new Set();
    saveSeenIds(this.seen);
    try {
      localStorage.removeItem(SHOP_TAB_OPENED_KEY);
    } catch {
      // ignore
    }
    this.queue = [];
    this._mapTowerGearAnchorWave = null;
    this._mapTowerGearCountdown = null;
    try {
      localStorage.removeItem(MAP_TOWER_GEAR_USED_KEY);
    } catch {
      // ignore
    }
    if (this.active) this._finish();
    if (this._isFirstRealmMapGate()) this.notify('firstRealmMap');
    if (this._isFirstPlacementModal()) this.notify('firstPlacementIntro');
    if (this._isFirstWavePlacement()) {
      this.notify('firstWavePlacement');
      this.notify('firstWaveStart');
    }
  }

  /** Close a tip that is showing, or drop it if it has not appeared yet. */
  dismissOrExpire(id) {
    if (!id) return;
    if (this.active?.hint?.id === id) {
      this._finish();
      return;
    }
    this._expireUnshown(id);
  }

  /** Player opened the Shop tab. This tip never appears after that. */
  noteShopTabOpened() {
    try {
      localStorage.setItem(SHOP_TAB_OPENED_KEY, '1');
    } catch {
      // ignore
    }
    this._expireUnshown('firstWaveShop');
  }

  hasOpenedShopTab() {
    try {
      return localStorage.getItem(SHOP_TAB_OPENED_KEY) === '1';
    } catch {
      return false;
    }
  }

  /** Drop a tip that has not appeared yet and never show it. */
  _expireUnshown(id) {
    if (this.active?.hint?.id === id) return;
    const queued = this.queue.some((entry) => entry.hint.id === id);
    this.queue = this.queue.filter((entry) => entry.hint.id !== id);
    if (!queued && this.seen.has(id)) return;
    this.seen.add(id);
    saveSeenIds(this.seen);
  }

  _isFirstWavePlacement() {
    const wave = this.gameState.wave;
    const group = this.gameState.waveSystem?.currentWaveGroup ?? 1;
    if (!wave || wave.isScenario || wave.number !== 1 || group !== 1) return false;
    return !!wave.isPlacementPhase && !wave.isActive;
  }

  _isOpeningPlacement() {
    if (!this._isFirstWavePlacement()) return false;
    const blocking = ['waveCompleteModal', 'mapProgressionModal', 'settingsModal', 'storyScreenModal'];
    return !blocking.some((id) => document.getElementById(id)?.classList.contains('active'));
  }

  _modalActive(id) {
    return !!document.getElementById(id)?.classList.contains('active');
  }

  /** Realm-map gate for wave group 1, before the player has picked it. */
  _isFirstRealmMapGate() {
    if (!this._isFirstWavePlacement()) return false;
    if (!this._modalActive('mapProgressionModal')) return false;
    const modal = document.getElementById('mapProgressionModal');
    if (!modal?.classList.contains('map-progression-mode-gate')) return false;
    return !!modal.querySelector('.map-progression-cell--gate-target');
  }

  /** Wave-group 1 placement card (map items and fire types), after the realm map closes. */
  _isFirstPlacementModal() {
    return this._isWaveGroupPlacementModal(1) && this._isFirstWavePlacement();
  }

  /** Placement card for the first wave of a wave group, after the realm map closes. */
  _isWaveGroupPlacementModal(waveGroup) {
    const group = Math.floor(Number(waveGroup) || 0);
    if (group < 1) return false;
    if (this.gameState.wave?.isScenario || this.gameState.scenarioMode) return false;
    if (this.gameState.waveSystem?.currentWaveGroup !== group) return false;
    if (this.gameState.waveSystem?.waveInGroup !== 1) return false;
    const modal = document.getElementById('waveCompleteModal');
    if (!modal?.classList.contains('active') || !modal.classList.contains('placement-phase')) return false;
    if (this._modalActive('mapProgressionModal')) return false;
    return true;
  }

  _blockingIntroModalOpen() {
    return this._modalActive('settingsModal') || this._modalActive('storyScreenModal');
  }
  setEnabled(enabled) {
    CONFIG.ENABLE_HINTS = !!enabled;
    if (!enabled) {
      this.queue = [];
      if (this.active) this._finish();
    }
  }

  reposition() {
    if (!this.active) return;
    if (this.active.together) this._positionTogether();
    else this._repositionSingle();
    this._ensureHintReachable();
  }

  _repositionSingle() {
    const arrow = document.getElementById('hintArrow');
    const step = this.active?.steps?.[this.stepIndex];
    if (!arrow || !step || arrow.dataset.hintHiding === '1') return;
    this._positionArrow(arrow, step, this.active.context);
  }

  _countdownOpen(entry) {
    if (entry.hint.onlyOpeningPlacement && !this._isOpeningPlacement()) return false;
    if (entry.hint.onlyRealmMapGate && (!this._isFirstRealmMapGate() || this._blockingIntroModalOpen())) return false;
    if (entry.hint.onlyPlacementModal && (!this._isFirstPlacementModal() || this._blockingIntroModalOpen())) return false;
    if (entry.hint.placementWaveGroup != null && (!this._isWaveGroupPlacementModal(entry.hint.placementWaveGroup) || this._blockingIntroModalOpen())) return false;
    if (entry.hint.afterWaveStarted && !this.gameState.wave?.isActive) return false;
    return true;
  }

  _presentGateOpen(entry) {
    if (!this._countdownOpen(entry)) return false;
    const gs = this.gameState;
    if (entry.waitForPlacement) {
      const wave = gs.wave;
      if (!wave?.isPlacementPhase || wave.isActive) return false;
      const waveModal = document.getElementById('waveCompleteModal');
      const mapModal = document.getElementById('mapProgressionModal');
      if (waveModal?.classList.contains('active') || mapModal?.classList.contains('active')) return false;
    }
    if (gs.isUpgradeSelectionMode || gs.isDungeonRewardMode || gs.isBundleReceiptMode) return false;
    if (gs.isRepairSelectionMode || gs.isPartsRecycleMode) return false;
    if (isItemRevealOpen()) return false;
    if (entry.hint.waitUntilUnblocked && isScreenBlockingPostRevealTips(gs)) return false;
    if (entry.hint.id === 'mapTowerGearSettings') {
      const step = entry.hint.steps?.[0];
      const selector = step ? this._resolveHintSelector(step, entry.context) : null;
      if (!selector || !document.querySelector(selector)) return false;
      if (!this._anyPlacedTowerWithSettings()) return false;
    }
    return true;
  }

  _hasUsedMapTowerGear() {
    try {
      return localStorage.getItem(MAP_TOWER_GEAR_USED_KEY) === '1';
    } catch {
      return false;
    }
  }

  /** Player opened tower settings from a Map Towers gear button. */
  noteMapTowerGearUsed() {
    try {
      localStorage.setItem(MAP_TOWER_GEAR_USED_KEY, '1');
    } catch {
      // ignore
    }
    this._mapTowerGearCountdown = null;
    this._expireUnshown('mapTowerGearSettings');
  }

  /**
   * A tower with map-gear settings was placed or moved on the map.
   * @param {string} towerId
   */
  noteTowerWithSettingsPlaced(towerId) {
    if (!this.hintsEnabled() || this.gameState.tutorialMode || this.gameState.gameOver) return;
    if (this.hasSeen('mapTowerGearSettings') || this._hasUsedMapTowerGear()) return;
    const wave = this.gameState.wave;
    if (!wave || !towerId) return;
    if (this._mapTowerGearAnchorWave == null) {
      this._mapTowerGearAnchorWave = wave.number;
    }
    this._scheduleMapTowerGearHintAfterPlacement();
  }

  /** Active wave just started — begin the post-anchor delay when eligible. */
  onActiveWaveStarted() {
    if (!this.hintsEnabled() || this.gameState.tutorialMode || this.gameState.gameOver) return;
    if (this.hasSeen('mapTowerGearSettings') || this._hasUsedMapTowerGear()) return;
    if (this._mapTowerGearAnchorWave == null) return;
    const waveNum = this.gameState.wave?.number;
    if (!waveNum || waveNum <= this._mapTowerGearAnchorWave) return;
    if (!this._anyPlacedTowerWithSettings()) return;
    this._mapTowerGearCountdown = MAP_TOWER_GEAR_DELAY_SECONDS;
  }

  _anyPlacedTowerWithSettings() {
    const towers = this.gameState.towerSystem?.getAllTowers?.() || [];
    return towers.some((t) => towerTypeHasSettings(t.type));
  }

  _pickMapTowerGearHintTargetId() {
    const towers = sortTowersForMapTowersPanel(this.gameState.towerSystem?.getAllTowers?.() || []);
    for (const t of towers) {
      if (towerTypeHasSettings(t.type)) return t.id;
    }
    return null;
  }

  _scheduleMapTowerGearHintAfterPlacement() {
    const wave = this.gameState.wave;
    if (!wave || this._mapTowerGearAnchorWave == null) return;
    if (wave.number <= this._mapTowerGearAnchorWave) return;
    if (!wave.isActive || !this._anyPlacedTowerWithSettings()) return;
    this._mapTowerGearCountdown = MAP_TOWER_GEAR_DELAY_SECONDS;
  }

  _tickMapTowerGearHint(deltaSeconds) {
    if (this._mapTowerGearCountdown == null) return;
    if (!this.hintsEnabled() || this.gameState.tutorialMode || this.gameState.gameOver) return;
    if (this.hasSeen('mapTowerGearSettings') || this._hasUsedMapTowerGear()) {
      this._mapTowerGearCountdown = null;
      return;
    }
    if (!this.gameState.wave?.isActive) return;
    const waveNum = this.gameState.wave.number;
    if (!waveNum || waveNum <= this._mapTowerGearAnchorWave) return;
    if (!this._anyPlacedTowerWithSettings()) {
      this._mapTowerGearCountdown = null;
      return;
    }
    const dt = Math.max(0, Number(deltaSeconds) || 0);
    if (dt <= 0) return;
    this._mapTowerGearCountdown = Math.max(0, this._mapTowerGearCountdown - dt);
    if (this._mapTowerGearCountdown > 0) return;
    this._mapTowerGearCountdown = null;
    const gearTowerId = this._pickMapTowerGearHintTargetId();
    if (!gearTowerId) return;
    const towerName = this._mapTowerGearHintTowerName(gearTowerId);
    this.notify('mapTowerGearSettings', { gearTowerId, towerName });
  }

  _mapTowerGearHintTowerName(towerId) {
    const tower = this.gameState.towerSystem?.getTower?.(towerId);
    const display = getTowerDisplayName(tower?.type) || 'Tower';
    return display.replace(/\s+Tower$/i, '') || display;
  }

  _present(entry) {
    this.seen.add(entry.hint.id);
    saveSeenIds(this.seen);
    this._presentAt = performance.now();

    const loop = window.gameLoop;
    if (loop && !loop.isPaused) {
      window.pauseGameWithAudio?.({ loop: 'upgrade' });
      this.autoPaused = true;
      window.syncPauseButton?.();
    }

    const together = entry.hint.presentTogether === true;
    if (entry.context) entry.context.uiAtAppear = this._inventoryView();
    this.active = {
      hint: entry.hint,
      steps: entry.hint.steps,
      context: entry.context,
      together,
      dismissed: new Set(),
    };
    this.stepIndex = entry.startStepIndex || 0;
    this._paintedStep = null;
    document.body.classList.add('hint-active');
    if (entry.hint.dismissOnOutsideClick) {
      document.body.classList.add('hint-active-soft');
    }
    if (together) this._showTogether();
    else this._showStep();
  }

  /**
   * What the player can already see.
   * Inventory counts when that tab is selected, even if the sidebar is still collapsed:
   * the "open Inventory" step opens the sidebar itself, so the tab is already the destination.
   * Collection counts the same way, because the later step opens the sidebar.
   */
  _inventoryView() {
    const inventoryButton = document.querySelector('.tabs .tab-button[data-tab="inventory"]');
    const inventoryTabSelected = !!document.getElementById('inventoryTab')?.classList.contains('active')
      || !!inventoryButton?.classList.contains('active');
    const collectionButton = document.querySelector('#inventoryTab .shop-sub-tab-button[data-inventory-sub-tab="artifacts"]');
    const collectionSelected = !!document.getElementById('inventorySubTabArtifacts')?.classList.contains('active')
      || !!collectionButton?.classList.contains('active');
    return {
      inventoryOpen: inventoryTabSelected,
      collectionOpen: collectionSelected && inventoryTabSelected,
    };
  }

  _shouldSkip(step) {
    if (!step?.skip) return false;
    const live = this._inventoryView();
    const snap = this.active?.context?.uiAtAppear;
    const inventoryOpen = !!(live.inventoryOpen || snap?.inventoryOpen);
    const collectionOpen = !!(live.collectionOpen || snap?.collectionOpen);
    if (step.skip === 'inventory') return inventoryOpen || collectionOpen;
    if (step.skip === 'collection') return collectionOpen;
    return false;
  }

  /** Collected artifact to draw on the hinted hex while that step is on screen. */
  hintedMapArtifact() {
    const step = this._paintedStep;
    if (!this.active || !step?.showArtifact || step.point !== 'hex') return null;
    const artifactId = this.active.context?.artifactId;
    if (!artifactId) return null;
    const hex = this._resolveHex(this.active.context);
    if (!hex || hex.q == null || hex.r == null) return null;
    return { q: hex.q, r: hex.r, artifactId };
  }

  _ensureHintArrows(count) {
    const primary = document.getElementById('hintArrow');
    const arrows = [];
    if (!primary) return arrows;
    for (let i = 0; i < count; i++) {
      if (i === 0) {
        arrows.push(primary);
        continue;
      }
      let el = document.getElementById(`hintArrow-${i}`);
      if (!el) {
        el = primary.cloneNode(true);
        el.id = `hintArrow-${i}`;
        el.classList.add('hint-arrow');
        el.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
        primary.after(el);
      }
      arrows.push(el);
    }
    return arrows;
  }

  _hideExtraHintArrows() {
    document.querySelectorAll('.hint-arrow').forEach((el) => {
      this._concealHintArrow(el);
    });
  }

  /** Fade a tip in. A second call while the fade is already queued does not cancel it. */
  _revealHintArrow(arrow) {
    if (!arrow) return;
    arrow.style.display = 'flex';
    arrow.style.opacity = '';
    arrow.style.transition = '';
    delete arrow.dataset.hintHiding;
    if (arrow.classList.contains('hint-visible') || arrow.dataset.hintRevealToken) return;
    const token = (Number(arrow.dataset.hintHideToken) || 0) + 1;
    arrow.dataset.hintHideToken = String(token);
    arrow.dataset.hintRevealToken = String(token);
    void arrow.offsetWidth;
    window.requestAnimationFrame(() => {
      if (arrow.dataset.hintRevealToken !== String(token)) return;
      delete arrow.dataset.hintRevealToken;
      if (arrow.dataset.hintHideToken !== String(token)) return;
      if (arrow.style.display === 'none' || arrow.dataset.hintHiding === '1') return;
      arrow.classList.add('hint-visible');
    });
  }

  /** Fade a tip out, then take it out of the layout. */
  _concealHintArrow(arrow) {
    if (!arrow || arrow.style.display === 'none') return;
    if (arrow.dataset.hintHiding === '1') return;
    arrow.classList.remove('hint-visible');
    arrow.style.opacity = '';
    arrow.style.transition = '';
    delete arrow.dataset.hintRevealToken;
    arrow.dataset.hintHiding = '1';
    const token = (Number(arrow.dataset.hintHideToken) || 0) + 1;
    arrow.dataset.hintHideToken = String(token);
    window.setTimeout(() => {
      if (arrow.dataset.hintHideToken !== String(token)) return;
      delete arrow.dataset.hintHiding;
      if (arrow.classList.contains('hint-visible')) return;
      arrow.style.display = 'none';
      arrow.style.transform = '';
    }, HINT_FADE_MS);
  }

  _activeArrows() {
    if (!this.active?.together) {
      const arrow = document.getElementById('hintArrow');
      return arrow ? [arrow] : [];
    }
    return [...document.querySelectorAll('#hintArrow, .hint-arrow')];
  }

  _rectOnScreen(rect) {
    if (!rect || rect.width < 2 || rect.height < 2) return false;
    const margin = 8;
    const left = Math.max(rect.left, margin);
    const top = Math.max(rect.top, margin);
    const right = Math.min(rect.right, window.innerWidth - margin);
    const bottom = Math.min(rect.bottom, window.innerHeight - margin);
    return right - left >= 20 && bottom - top >= 16;
  }

  /** The Got it button is laid out where the player can click it. */
  _dismissControlOnScreen(arrow) {
    if (!arrow || arrow.style.display === 'none') return false;
    const btn = arrow.querySelector('.tutorial-speech-bubble-btn');
    if (!btn || btn.style.display === 'none') return false;
    return this._rectOnScreen(btn.getBoundingClientRect());
  }

  /** Step moves on by clicking a control, with no button in the bubble. */
  _clickAdvanceStep() {
    if (!this.active || this.active.together) return null;
    const step = this._paintedStep || this.active.steps[this.stepIndex];
    if (!step || step.buttonText || !step.advanceOnClick) return null;
    const selector = this._resolveHintSelector(step, this.active?.context);
    if (!selector && step.point !== 'artifactItem') return null;
    return step;
  }

  _clickTargetOnScreen(step) {
    const selector = this._resolveHintSelector(step, this.active?.context);
    const el = selector ? document.querySelector(selector) : null;
    if (!el) return false;
    return this._rectOnScreen(el.getBoundingClientRect());
  }

  _hideHintDismissButton(arrow) {
    const btn = arrow?.querySelector?.('.tutorial-speech-bubble-btn');
    if (!btn) return;
    btn.style.display = 'none';
    btn.classList.remove('hint-allowed');
  }

  _syncClickTargetPulse(step) {
    document.querySelectorAll('.hint-click-target').forEach((el) => el.classList.remove('hint-click-target'));
    if (!step || step.buttonText || !step.advanceOnClick) return;
    const selector = this._resolveHintSelector(step, this.active?.context);
    if (selector) document.querySelector(selector)?.classList.add('hint-click-target');
  }

  _forceHintPainted(arrow) {
    if (!arrow || arrow.style.display === 'none' || arrow.dataset.hintHiding === '1') return;
    const age = performance.now() - (this._presentAt || performance.now());
    if (!arrow.classList.contains('hint-visible')) {
      if (arrow.dataset.hintRevealToken && age < HINT_FADE_MS + 80) return;
      arrow.classList.add('hint-visible');
    }
    if (age < HINT_FADE_MS) return;
    const opacity = parseFloat(window.getComputedStyle(arrow).opacity || '1');
    if (opacity < 0.2) {
      arrow.style.transition = 'none';
      arrow.style.opacity = '1';
    }
  }

  /** Slide the arrow until Got it sits inside the viewport. */
  _nudgeArrowOnScreen(arrow) {
    const btn = arrow?.querySelector?.('.tutorial-speech-bubble-btn');
    if (!btn || btn.style.display === 'none') return false;
    const left = arrow.style.left || '';
    const top = arrow.style.top || '';
    if (!left.endsWith('px') || !top.endsWith('px')) return false;
    const rect = btn.getBoundingClientRect();
    const margin = 12;
    let dx = 0;
    let dy = 0;
    if (rect.left < margin) dx = margin - rect.left;
    else if (rect.right > window.innerWidth - margin) dx = (window.innerWidth - margin) - rect.right;
    if (rect.top < margin) dy = margin - rect.top;
    else if (rect.bottom > window.innerHeight - margin) dy = (window.innerHeight - margin) - rect.bottom;
    if (dx === 0 && dy === 0) return true;
    arrow.style.left = `${parseFloat(left) + dx}px`;
    arrow.style.top = `${parseFloat(top) + dy}px`;
    return this._rectOnScreen(btn.getBoundingClientRect());
  }

  /** Last resort: a centered bubble so the pause can always be dismissed. */
  _parkHintArrow(arrow) {
    if (!arrow) return;
    arrow.style.display = 'flex';
    arrow.classList.remove('hint-placement-tilt', 'hint-placement-tilt-right', 'hint-placement-tilt-left');
    arrow.style.left = '50%';
    arrow.style.top = '46%';
    arrow.style.transform = 'translate(-50%, -50%)';
    const bubble = arrow.querySelector('.tutorial-speech-bubble');
    if (bubble) {
      bubble.style.transform = '';
      bubble.style.maxWidth = '350px';
    }
    const btn = arrow.querySelector('.tutorial-speech-bubble-btn');
    if (btn) {
      btn.style.display = '';
      if (!btn.textContent) btn.textContent = 'Got it';
      btn.classList.add('hint-allowed');
    }
    this._revealHintArrow(arrow);
  }

  /**
   * A tip must not keep the game paused unless Got it is on screen.
   * Missing or off-screen targets get nudged, then centered. If that still fails, the tip ends.
   */
  _ensureHintReachable() {
    if (!this.active || this._ensuring) return;
    this._ensuring = true;
    try {
      const arrows = this._activeArrows();
      for (const arrow of arrows) {
        if (arrow.dataset.hintHiding === '1' && arrow.classList.contains('hint-visible')) {
          delete arrow.dataset.hintHiding;
        }
      }
      const live = arrows.filter((arrow) => arrow.dataset.hintHiding !== '1');
      if (live.length === 0) return;
      const clickStep = this._clickAdvanceStep();
      let anyOnScreen = false;
      for (const arrow of live) {
        if (arrow.style.display === 'none') continue;
        this._forceHintPainted(arrow);
        if (clickStep && this._clickTargetOnScreen(clickStep)) {
          this._hideHintDismissButton(arrow);
          anyOnScreen = true;
          continue;
        }
        if (this._dismissControlOnScreen(arrow) || (this._nudgeArrowOnScreen(arrow) && this._dismissControlOnScreen(arrow))) {
          anyOnScreen = true;
          continue;
        }
        this._parkHintArrow(arrow);
        if (this._dismissControlOnScreen(arrow)) anyOnScreen = true;
      }
      if (anyOnScreen) return;
      const primary = document.getElementById('hintArrow');
      if (primary && primary.dataset.hintHiding !== '1') {
        this._parkHintArrow(primary);
        if (this._dismissControlOnScreen(primary)) return;
      }
      if (performance.now() - (this._presentAt || 0) > HINT_UNSTICK_MS) this._finish();
    } finally {
      this._ensuring = false;
    }
  }

  /** Clicks pass through once the fade window has passed and Got it still is not on screen. */
  _pointerShouldRelease(e) {
    if (!this.active) return false;
    const arrows = this._activeArrows();
    if (arrows.some((arrow) => arrow.dataset.hintHiding === '1' && !arrow.classList.contains('hint-visible'))) return false;
    const clickStep = this._clickAdvanceStep();
    if (clickStep && this._clickTargetOnScreen(clickStep)) return false;
    if (arrows.some((arrow) => this._dismissControlOnScreen(arrow))) return false;
    if (performance.now() - (this._presentAt || 0) <= HINT_FADE_MS) return false;
    if (e.type === 'click') this._finish();
    return true;
  }

  _showTogether() {
    if (!this.active?.together) return;
    document.querySelectorAll('.hint-allowed').forEach((el) => {
      if (!el.closest?.('#hintArrow, .hint-arrow')) el.classList.remove('hint-allowed');
    });
    const arrows = this._ensureHintArrows(this.active.steps.length);
    let visible = 0;
    this.active.steps.forEach((step, index) => {
      const arrow = arrows[index];
      if (!arrow) return;
      const show = !this.active.dismissed.has(index) && !!this._targetRect(step, this.active.context);
      if (!show) {
        this._concealHintArrow(arrow);
        return;
      }
      visible += 1;
      this._fillHintArrow(arrow, step, index);
      this._positionArrow(arrow, step, this.active.context);
    });
    if (this.active.hint.dismissOn) {
      document.querySelector(this.active.hint.dismissOn)?.classList.add('hint-allowed');
    }
    this._allowPlacementContinue();
    if (visible === 0) this._finish();
    else {
      this._separatePlacementTips();
      this._ensureHintReachable();
    }
  }

  _positionTogether() {
    if (!this.active?.together) return;
    const arrows = this._ensureHintArrows(this.active.steps.length);
    this.active.steps.forEach((step, index) => {
      const arrow = arrows[index];
      if (!arrow || arrow.style.display === 'none' || arrow.dataset.hintHiding === '1' || this.active.dismissed.has(index)) return;
      this._positionArrow(arrow, step, this.active.context);
    });
    this._separatePlacementTips();
  }

  /** Keep stacked placement tips from covering each other. */
  _separatePlacementTips() {
    if (!this.active?.together) return;
    const gap = 16;
    const boxes = this._activeArrows()
      .filter((arrow) => (
        arrow.style.display !== 'none'
        && arrow.dataset.hintHiding !== '1'
        && arrow.classList.contains('hint-placement-tilt')
      ))
      .map((arrow) => ({ arrow, rect: this._tipScreenBounds(arrow) }))
      .filter((box) => box.rect && box.rect.height > 2)
      .sort((a, b) => a.rect.top - b.rect.top);
    for (let i = 1; i < boxes.length; i++) {
      const overlap = boxes[i - 1].rect.bottom + gap - boxes[i].rect.top;
      if (overlap <= 0) continue;
      const top = parseFloat(boxes[i].arrow.style.top);
      if (!Number.isFinite(top)) continue;
      boxes[i].arrow.style.top = `${top + overlap}px`;
      this._clampFixedArrow(boxes[i].arrow);
      boxes[i].rect = this._tipScreenBounds(boxes[i].arrow);
      const still = boxes[i - 1].rect.bottom + gap - boxes[i].rect.top;
      if (still <= 0) continue;
      const upperTop = parseFloat(boxes[i - 1].arrow.style.top);
      if (!Number.isFinite(upperTop)) continue;
      boxes[i - 1].arrow.style.top = `${upperTop - still}px`;
      this._clampFixedArrow(boxes[i - 1].arrow);
      boxes[i - 1].rect = this._tipScreenBounds(boxes[i - 1].arrow);
    }
  }

  _tipScreenBounds(arrow) {
    const rects = [];
    const bubble = arrow.querySelector('.tutorial-speech-bubble');
    const cheebry = arrow.querySelector('.cheebry-helper');
    if (bubble) rects.push(bubble.getBoundingClientRect());
    if (cheebry) rects.push(cheebry.getBoundingClientRect());
    if (rects.length === 0) return null;
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    const right = Math.max(...rects.map((r) => r.right));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  _interpolateHintText(text) {
    if (!text) return '';
    const ctx = this.active?.context;
    if (!ctx) return text;
    return String(text).replace(/\{(\w+)\}/g, (full, key) => (
      ctx[key] == null || ctx[key] === '' ? full : String(ctx[key])
    ));
  }

  _setHintMessage(textEl, step) {
    if (!textEl) return;
    if (step?.messageHtml) textEl.innerHTML = this._interpolateHintText(step.messageHtml);
    else textEl.innerHTML = formatTutorialSpeechHtml(this._interpolateHintText(step.message));
  }

  _fillHintArrow(arrow, step, index) {
    const textEl = arrow.querySelector('.tutorial-speech-bubble-text');
    const btn = arrow.querySelector('.tutorial-speech-bubble-btn');
    const indicator = arrow.querySelector('.tutorial-step-indicator');
    const preview = arrow.querySelector('.hint-artifact-preview');
    this._setHintMessage(textEl, step);
    if (indicator) indicator.innerHTML = HINT_DISABLE_NOTE;
    if (preview) preview.style.display = 'none';
    if (btn) {
      btn.textContent = step.buttonText || 'Got it!';
      btn.style.display = '';
      btn.classList.add('hint-allowed');
      btn.dataset.hintStep = String(index);
    }
  }

  _showStep() {
    if (!this.active) return;
    while (this.stepIndex < this.active.steps.length && this._shouldSkip(this.active.steps[this.stepIndex])) {
      this.stepIndex += 1;
    }
    if (this.stepIndex >= this.active.steps.length) {
      this._finish();
      return;
    }

    const step = this.active.steps[this.stepIndex];
    const arrow = document.getElementById('hintArrow');
    if (!arrow) return;

    const apply = () => {
      if (!this.active || this.active.steps[this.stepIndex] !== step) return;
      this._paintedStep = step;
      this._prepareStep(step);
      this._hideTooltip();
      this._fillSingleHintArrow(arrow, step);
      this._positionArrow(arrow, step, this.active.context);
      this._revealHintArrow(arrow);
      this._ensureHintReachable();
    };

    if (arrow.style.display !== 'none' && arrow.classList.contains('hint-visible')) {
      this._concealHintArrow(arrow);
      const token = arrow.dataset.hintHideToken;
      window.setTimeout(() => {
        if (arrow.dataset.hintHideToken !== token) return;
        apply();
      }, HINT_FADE_MS);
      return;
    }
    apply();
  }

  _fillSingleHintArrow(arrow, step) {
    const textEl = arrow.querySelector('.tutorial-speech-bubble-text');
    const btn = document.getElementById('hintContinueBtn');
    const indicator = arrow.querySelector('.tutorial-step-indicator');
    const preview = document.getElementById('hintArtifactPreview');
    const previewImg = preview?.querySelector('img');

    this._setHintMessage(textEl, step);
    if (indicator) indicator.innerHTML = HINT_DISABLE_NOTE;
    if (btn) {
      if (step.buttonText) {
        btn.textContent = step.buttonText;
        btn.style.display = '';
        btn.classList.add('hint-allowed');
      } else {
        btn.style.display = 'none';
        btn.classList.remove('hint-allowed');
      }
    }

    if (preview && previewImg) {
      if (step.showArtifact && this.active?.context?.artifactId) {
        const def = getArtifactById(this.active.context.artifactId);
        if (def?.sprite) {
          previewImg.src = `assets/images/artifacts/${def.sprite}`;
          previewImg.alt = def.name || 'Artifact';
          preview.dataset.artifactId = this.active.context.artifactId;
          preview.style.display = '';
        } else {
          preview.style.display = 'none';
        }
      } else {
        preview.style.display = 'none';
        delete preview.dataset.artifactId;
      }
    }

    document.querySelectorAll('.hint-allowed').forEach((el) => {
      if (el.id !== 'hintContinueBtn') el.classList.remove('hint-allowed');
    });
    this._syncClickTargetPulse(step);
    const selector = this._resolveHintSelector(step, this.active?.context);
    if (step.advanceOnClick && selector) {
      document.querySelector(selector)?.classList.add('hint-allowed');
    } else if (step.point === 'artifactItem') {
      const item = this._artifactItemElement(this.active?.context);
      item?.classList.add('hint-allowed');
    } else if (this.active?.hint?.dismissOnOutsideClick && selector) {
      document.querySelector(selector)?.classList.add('hint-allowed');
    }
    this._allowPlacementContinue();
    this._scrollHexIntoView(step);
  }

  _resolveHintSelector(step, context) {
    if (step.focusAwardCollection && context?.awardId) {
      return `#collection-award-${context.awardId}`;
    }
    if (context?.gearTowerId) {
      const id = String(context.gearTowerId).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `.tower-settings-gear--status[data-tower-id="${id}"]`;
    }
    return step.target || null;
  }

  _prepareStep(step) {
    const gearTowerId = this.active?.context?.gearTowerId;
    if (gearTowerId) {
      const selector = this._resolveHintSelector(step, { gearTowerId });
      document.querySelector(selector)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
    if (step.openSidebar && window.toggleSidebar) window.toggleSidebar(true);
    if (step.focusInventoryItems) {
      window.switchTab?.('inventory', true);
      window.switchInventorySubTab?.('items');
      if (step.target) {
        document.querySelector(step.target)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
    }
    if (step.focusAwardCollection) {
      window.switchTab?.('inventory', true);
      window.switchInventorySubTab?.('artifacts');
      const selector = this._resolveHintSelector(step, this.active?.context);
      if (selector) {
        document.querySelector(selector)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
      return;
    }
    if (!step.focusCollection) return;
    window.switchTab?.('inventory', true);
    window.switchInventorySubTab?.('artifacts');
    const item = this._artifactItemElement(this.active.context);
    item?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  _artifactItemElement(context) {
    if (!context?.artifactId) return null;
    return document.getElementById(`artifact-inventory-${context.artifactId}`);
  }

  _resolveHex(context) {
    if (!context) return null;
    if (context.vortexId) {
      const item = this.gameState.vortexSystem?.getItem?.(context.vortexId);
      if (item && item.isActive !== false) return { q: item.q, r: item.r };
    }
    if (context.digSiteId) {
      const site = this.gameState.digSiteSystem?.getDigSite?.(context.digSiteId);
      if (site && site.isActive !== false) return { q: site.q, r: site.r };
    }
    if (context.dungeonId) {
      const system = this.gameState.dungeonEntranceSystem;
      const hinted = system?.getItem?.(context.dungeonId);
      const live = hinted && hinted.isActive !== false
        ? hinted
        : (system?.getActiveItems?.() || []).find((item) => item?.isActive !== false);
      if (live) {
        context.dungeonId = live.id;
        context.q = live.q;
        context.r = live.r;
        return { q: live.q, r: live.r };
      }
    }
    if (context.burningVaultId) {
      const item = this.gameState.burningVaultSystem?.getItem?.(context.burningVaultId);
      if (item && item.isActive !== false) return { q: item.q, r: item.r };
    }
    if (context.q == null || context.r == null) return null;
    return { q: context.q, r: context.r };
  }

  _scrollHexIntoView(step) {
    if (step.point !== 'hex') return;
    const hex = this._resolveHex(this.active?.context);
    if (!hex) return;
    const token = ++this._scrollToken;
    const mapScroll = this.gameState.inputHandler?.getMapScrollSystem?.();
    if (!mapScroll) return;
    mapScroll.scrollToShowHex(hex.q, hex.r, { horizontal: 'center', vertical: 'center', animated: true });
    if (token !== this._scrollToken) return;
  }

  _targetRect(step, context) {
    if (step.point === 'hex') {
      const hex = this._resolveHex(context);
      const canvas = document.getElementById('gameCanvas');
      const renderer = this.gameState.renderer;
      if (!hex || !canvas || !renderer) return null;
      const { x, y } = axialToPixel(hex.q, hex.r);
      const canvasRect = canvas.getBoundingClientRect();
      const hexScreen = renderer.worldToScreen
        ? renderer.worldToScreen(x, y)
        : { x: x + renderer.offsetX, y: y + renderer.offsetY };
      const left = canvasRect.left + hexScreen.x;
      const top = canvasRect.top + hexScreen.y;
      return { left, top, width: 0, height: 0, right: left, bottom: top };
    }

    let el = null;
    if (step.point === 'artifactItem') el = this._artifactItemElement(context);
    else {
      const selector = this._resolveHintSelector(step, context);
      if (selector) el = document.querySelector(selector);
    }
    if (!el) return null;
    return el.getBoundingClientRect();
  }

  /**
   * Placement-screen tip: bubble sits above the arrow, which hangs off the
   * outer bottom corner. The assembly rotates about that tip — clockwise from
   * the top-right, mirrored from the top-left.
   */
  _positionPlacementTilt(arrow, step, rect) {
    const side = step.arrowSide === 'left' ? 'left' : 'right';
    arrow.classList.add('hint-placement-tilt', `hint-placement-tilt-${side}`);
    const bubble = arrow.querySelector('.tutorial-speech-bubble');
    if (bubble) {
      bubble.style.transform = '';
      bubble.style.maxWidth = '236px';
    }
    const width = arrow.offsetWidth;
    const height = arrow.offsetHeight;
    if (width < 2 || height < 2) return false;

    const offsetX = step.offsetX ?? 0;
    const offsetY = step.offsetY ?? 0;
    const defaultX = side === 'left' ? 0.34 : 0.66;
    const xRatio = Number.isFinite(step.tiltXRatio) ? step.tiltXRatio : defaultX;
    // Arrow moved from the bubble's center to its outer corner, so slide the
    // whole tip outward to keep the tip on the card.
    const cornerShift = side === 'left' ? -36 : 36;
    const anchorX = rect.left + rect.width * xRatio + cornerShift + offsetX;
    const anchorY = rect.top + Math.min(rect.height * 0.34, 56) + offsetY;
    const tipInset = 24;
    const left = side === 'left'
      ? anchorX - width + tipInset
      : anchorX - tipInset;
    arrow.style.left = `${left}px`;
    arrow.style.top = `${anchorY - height}px`;
    this._clampFixedArrow(arrow);
    return true;
  }

  /** Slide a fixed tip until its bubble and helper sit inside the viewport. */
  _clampFixedArrow(arrow) {
    // Width can settle after the first move (the bubble grows once it clears the edge),
    // so measure again and correct.
    for (let pass = 0; pass < 3; pass++) {
      if (!this._clampFixedArrowOnce(arrow)) break;
    }
  }

  _clampFixedArrowOnce(arrow) {
    const margin = 12;
    const rects = [arrow.getBoundingClientRect()];
    const bubble = arrow.querySelector('.tutorial-speech-bubble');
    const cheebry = arrow.querySelector('.cheebry-helper');
    if (bubble) rects.push(bubble.getBoundingClientRect());
    if (cheebry) rects.push(cheebry.getBoundingClientRect());
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const r of rects) {
      left = Math.min(left, r.left);
      top = Math.min(top, r.top);
      right = Math.max(right, r.right);
      bottom = Math.max(bottom, r.bottom);
    }
    let dx = 0;
    let dy = 0;
    if (left < margin) dx += margin - left;
    if (right + dx > window.innerWidth - margin) dx += (window.innerWidth - margin) - (right + dx);
    if (top < margin) dy += margin - top;
    if (bottom + dy > window.innerHeight - margin) dy += (window.innerHeight - margin) - (bottom + dy);
    if (dx === 0 && dy === 0) return false;
    const curLeft = parseFloat(arrow.style.left);
    const curTop = parseFloat(arrow.style.top);
    if (!Number.isFinite(curLeft) || !Number.isFinite(curTop)) return false;
    arrow.style.left = `${curLeft + dx}px`;
    arrow.style.top = `${curTop + dy}px`;
    return true;
  }

  _positionArrow(arrow, step, context) {
    if (!arrow || !step || arrow.dataset.hintHiding === '1') return false;
    const rect = this._targetRect(step, context);
    if (!rect) return false;
    const wasHidden = arrow.style.display === 'none';
    arrow.style.display = 'flex';
    // Only clear a centered-fallback override. Writing these every frame restarts the fade.
    if (arrow.style.transform) arrow.style.transform = '';
    if (arrow.style.opacity) arrow.style.opacity = '';

    const side = step.arrowSide || 'left';
    const useBubbleBelowArrow = side === 'bottom';
    arrow.classList.remove(
      'tutorial-arrow-from-right',
      'tutorial-arrow-from-top',
      'tutorial-arrow-from-bottom',
      'tutorial-bubble-below-arrow',
      'hint-placement-tilt',
      'hint-placement-tilt-right',
      'hint-placement-tilt-left'
    );
    if (step.placementTilt) {
      const placed = this._positionPlacementTilt(arrow, step, rect);
      if (placed && wasHidden) this._revealHintArrow(arrow);
      return placed;
    }
    if (side !== 'left') arrow.classList.add(`tutorial-arrow-from-${side}`);
    if (useBubbleBelowArrow) arrow.classList.add('tutorial-bubble-below-arrow');

    const VIEWPORT_GAP = 16;
    const ARROW_TARGET_GAP = 30;
    const ARROW_LEFT_EXTRA_SHIFT = 20;
    const stepOffsetX = step.offsetX ?? 0;
    const stepOffsetY = step.offsetY ?? 0;
    const anchorXRatio = Number.isFinite(step.anchorXRatio) ? step.anchorXRatio : null;
    let offsetX = 0;
    let offsetY = 0;
    if (side === 'left') {
      // Default tip sits just outside the target's left edge. A ratio plants the tip
      // on the target instead — needed when that edge is shared with the tab beside it.
      offsetX = (anchorXRatio != null ? rect.width * anchorXRatio : -ARROW_TARGET_GAP - ARROW_LEFT_EXTRA_SHIFT) + stepOffsetX;
      offsetY = stepOffsetY;
    } else if (side === 'right') {
      offsetX = (anchorXRatio != null ? -(rect.width * (1 - anchorXRatio)) : ARROW_TARGET_GAP) + stepOffsetX;
      offsetY = stepOffsetY;
    } else if (side === 'top') {
      offsetX = stepOffsetX;
      offsetY = -ARROW_TARGET_GAP + stepOffsetY;
    } else {
      offsetX = stepOffsetX;
      offsetY = ARROW_TARGET_GAP + stepOffsetY;
    }

    if (side === 'right') {
      arrow.style.left = `${rect.right + offsetX}px`;
      arrow.style.top = `${rect.top + rect.height / 2 + offsetY}px`;
    } else if (side === 'top') {
      arrow.style.left = `${rect.left + rect.width / 2 + offsetX}px`;
      arrow.style.top = `${rect.top + offsetY}px`;
    } else if (side === 'bottom') {
      arrow.style.left = `${rect.left + rect.width / 2 + offsetX}px`;
      arrow.style.top = `${rect.bottom + offsetY}px`;
    } else {
      arrow.style.left = `${rect.left + offsetX}px`;
      arrow.style.top = `${rect.top + rect.height / 2 + offsetY}px`;
    }

    const bubble = arrow.querySelector('.tutorial-speech-bubble');
    if (!bubble) return false;
    bubble.style.transform = '';
    const ARROW_SIZE = 48;
    const GAP = 12;
    if (side === 'right') {
      const spaceRight = window.innerWidth - rect.right - ARROW_SIZE - GAP - VIEWPORT_GAP;
      bubble.style.maxWidth = `${Math.min(350, Math.max(220, spaceRight))}px`;
    } else if (side === 'left') {
      const spaceLeft = rect.left - GAP - VIEWPORT_GAP;
      bubble.style.maxWidth = `${Math.min(350, Math.max(220, spaceLeft))}px`;
    } else {
      // The overflow shift below keeps it on screen and the notch follows the pointer.
      const maxBubble = window.innerWidth - VIEWPORT_GAP * 2;
      bubble.style.maxWidth = `${Math.min(350, Math.max(220, maxBubble))}px`;
    }

    fitCheebryCornerWrap(bubble);
    void bubble.offsetHeight;
    const bubbleRect = bubble.getBoundingClientRect();
    let shiftX = 0;
    let shiftY = 0;
    const cheebryBleedY = 31;
    if (bubbleRect.left < VIEWPORT_GAP) shiftX += VIEWPORT_GAP - bubbleRect.left;
    if (bubbleRect.right > window.innerWidth - VIEWPORT_GAP) {
      shiftX -= bubbleRect.right - (window.innerWidth - VIEWPORT_GAP);
    }
    if (bubbleRect.top < VIEWPORT_GAP) shiftY += VIEWPORT_GAP - bubbleRect.top;
    if (bubbleRect.bottom > window.innerHeight - VIEWPORT_GAP - cheebryBleedY) {
      shiftY -= bubbleRect.bottom - (window.innerHeight - VIEWPORT_GAP - cheebryBleedY);
    }
    if (shiftX !== 0 || shiftY !== 0) {
      bubble.style.transform = `translate(${shiftX}px, ${shiftY}px)`;
    }
    const tailShift = side === 'left' || side === 'right' ? shiftY : shiftX;
    bubble.style.setProperty('--tail-shift', `${tailShift}px`);
    if (wasHidden) this._revealHintArrow(arrow);
    return true;
  }

  _advance() {
    if (!this.active) return;
    this.stepIndex += 1;
    this._showStep();
  }

  _finish() {
    const carryPause = this.autoPaused;
    const onHintFinish = this.active?.context?.onHintFinish;
    this.active = null;
    this._paintedStep = null;
    this.stepIndex = 0;
    this._hideTooltip();
    const arrow = document.getElementById('hintArrow');
    if (arrow) this._concealHintArrow(arrow);
    this._hideExtraHintArrows();
    document.querySelectorAll('.hint-allowed').forEach((el) => el.classList.remove('hint-allowed'));
    document.querySelectorAll('.hint-click-target').forEach((el) => el.classList.remove('hint-click-target'));
    document.body.classList.remove('hint-active', 'hint-active-soft');

    window.setTimeout(() => {
      if (this.active) return;
      if (this.tryPresent()) return;
      this.autoPaused = false;
      if (carryPause) {
        window.resumeGameWithAudio?.();
        window.syncPauseButton?.();
      }
      if (typeof onHintFinish === 'function') onHintFinish();
    }, HINT_FADE_MS);
  }

  _blockedMessage() {
    const step = this.active?.steps?.[this.stepIndex];
    if (step?.buttonText) return `Click ${step.buttonText} to continue`;
    return 'Click the highlighted tab to continue';
  }

  _showBlockedNotice(clientX, clientY) {
    const el = document.createElement('div');
    el.className = 'tutorial-blocked-notification';
    el.textContent = this._blockedMessage();
    document.body.appendChild(el);
    const rect = el.getBoundingClientRect();
    const edgePadding = 8;
    const minCenterX = rect.width / 2 + edgePadding;
    const maxCenterX = window.innerWidth - rect.width / 2 - edgePadding;
    const clampedX = Math.max(minCenterX, Math.min(maxCenterX, clientX));
    const topY = clientY - 80;
    const clampedY = Math.max(edgePadding, Math.min(window.innerHeight - rect.height - edgePadding, topY));
    el.style.left = `${clampedX}px`;
    el.style.top = `${clampedY}px`;
    requestAnimationFrame(() => el.classList.add('tutorial-blocked-notification-visible'));
    setTimeout(() => {
      el.classList.add('tutorial-blocked-notification-fade');
      setTimeout(() => el.remove(), 1500);
    }, 1200);
  }

  /** Placement-screen tips. Start Placement dismisses them the same way Got it does. */
  _isPlacementScreenHint(hint = this.active?.hint) {
    if (!hint) return false;
    if (hint.onlyPlacementModal || hint.placementWaveGroup != null) return true;
    return hint.steps?.some((step) => step.placementTilt) === true;
  }

  _allowPlacementContinue() {
    if (!this._isPlacementScreenHint()) return;
    document.getElementById('continueBtn')?.classList.add('hint-allowed');
  }

  /**
   * Let Start Placement through and dismiss the tip. Returns true when this event is that click.
   */
  _placementContinueClick(e) {
    if (!this._isPlacementScreenHint()) return false;
    if (!e.target?.closest?.('#continueBtn')) return false;
    if (e.type === 'click') this._finish();
    return true;
  }

  _isClickInsideHintUi(target) {
    return !!target?.closest?.('#hintArrow, .hint-arrow');
  }

  /** Backdrop dismiss: close the tip without blocking the click (map, sidebar, etc.). */
  _dismissOnOutsideClick(e, target) {
    if (!this.active?.hint?.dismissOnOutsideClick) return false;
    if (this._isClickInsideHintUi(target)) return false;
    if (e.type !== 'click') return true;
    this._finish();
    return true;
  }

  _onPointer(e) {
    if (!this.active) return;
    if (isItemRevealEventTarget(e.target)) return;
    if (this._pointerShouldRelease(e)) return;
    if (this._placementContinueClick(e)) return;
    if (this.active.together) {
      this._onTogetherPointer(e);
      return;
    }
    const step = this.active.steps[this.stepIndex];
    const target = e.target;

    if (step?.buttonText && target.closest?.('#hintContinueBtn')) {
      if (e.type === 'click') {
        e.preventDefault();
        e.stopPropagation();
        if (window.AudioManager) window.AudioManager.playSFX('button1');
        this._advance();
      }
      return;
    }

    const advanceSelector = step ? this._resolveHintSelector(step, this.active?.context) : null;
    if (step?.advanceOnClick && advanceSelector && (target.matches?.(advanceSelector) || target.closest?.(advanceSelector))) {
      if (e.type === 'click') {
        setTimeout(() => this._advance(), 0);
      }
      return;
    }

    if (target.closest?.('#hintArtifactPreview')) {
      if (e.type === 'click') this._showBlockedNotice(e.clientX, e.clientY);
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (this._dismissOnOutsideClick(e, target)) return;

    if (e.type === 'click') this._showBlockedNotice(e.clientX, e.clientY);
    e.preventDefault();
    e.stopPropagation();
  }

  _onTogetherPointer(e) {
    if (this._pointerShouldRelease(e)) return;
    const target = e.target;
    const dismissSel = this.active?.hint?.dismissOn;
    if (dismissSel && target.closest?.(dismissSel)) {
      if (e.type === 'click') this._finish();
      return;
    }

    const btn = target.closest?.('[data-hint-step]');
    if (btn && (btn.closest?.('#hintArrow') || btn.closest?.('.hint-arrow'))) {
      if (e.type === 'click') {
        e.preventDefault();
        e.stopPropagation();
        if (window.AudioManager) window.AudioManager.playSFX('button1');
        const index = Math.floor(Number(btn.dataset.hintStep));
        if (Number.isFinite(index)) this.active.dismissed.add(index);
        this._showTogether();
      }
      return;
    }

    if (this._dismissOnOutsideClick(e, target)) return;

    if (e.type === 'click') this._showBlockedNotice(e.clientX, e.clientY);
    e.preventDefault();
    e.stopPropagation();
  }

  _hideTooltip() {
    this.gameState.inputHandler?.tooltipSystem?.hide?.();
  }

  bindArtifactPreview() {
    const preview = document.getElementById('hintArtifactPreview');
    if (!preview || preview.dataset.bound === '1') return;
    preview.dataset.bound = '1';
    const show = (e) => {
      const id = preview.dataset.artifactId;
      const tooltip = this.gameState.inputHandler?.tooltipSystem;
      if (!id || !tooltip) return;
      const html = tooltip.getArtifactTooltipContentForInventory(id, this.gameState);
      if (!html) return;
      const rect = preview.getBoundingClientRect();
      tooltip.show(html, e.clientX || rect.left + rect.width / 2, e.clientY || rect.top);
    };
    preview.addEventListener('mouseenter', show);
    preview.addEventListener('mousemove', (e) => {
      const tooltip = this.gameState.inputHandler?.tooltipSystem;
      if (!preview.dataset.artifactId || !tooltip) return;
      tooltip.updateMousePosition(e.clientX, e.clientY - 12);
    });
    preview.addEventListener('mouseleave', () => this._hideTooltip());
  }
}
