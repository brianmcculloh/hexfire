// Tower Status HUD — compact list of placed towers under the top-left overlay (see updateTowerStatusPanel).

import { CONFIG, getShieldItemSpriteFilename } from '../config.js';
import { axialToPixel } from './hexMath.js';
import { isHealthBarDamageSimActive } from './tempPowerUpClock.js';
import { getOpenTowerSettingsId, makeTowerSettingsGearButton, towerTypeHasSettings } from './towerSettingsShared.js';

/**
 * Map Towers panel list order (left → right on map, then top → bottom, then id).
 * Shared with keyboard Tab / ↑ / ↓ tower cycling.
 * @param {Array<{ id: string, q: number, r: number }>} towers
 */
export function sortTowersForMapTowersPanel(towers) {
  return [...towers].sort((a, b) => {
    const pa = axialToPixel(a.q, a.r);
    const pb = axialToPixel(b.q, b.r);
    if (pa.x !== pb.x) return pa.x - pb.x;
    if (pa.y !== pb.y) return pa.y - pb.y;
    return a.id.localeCompare(b.id);
  });
}

let lastTowerSignature = '';
let hoveredTowerId = null;
/** Avoid retoggling the open-settings highlight every frame. */
let lastOpenSettingsId = undefined;
/** Last {@link gameState.lastInteractedTowerId} applied to Map Towers cards. */
let lastKeyboardActiveTowerId = undefined;
let hoverPointer = { x: 0, y: 0 };

function mapTowersViewportBottomInsetPx() {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--map-towers-viewport-bottom-inset')
    .trim();
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : 60;
}

const TOWER_STATUS_SCROLL_FADE_EPS = 3;

/** Top/bottom mask when the list overflows and content is scrolled off-screen. */
export function updateTowerStatusScrollFades() {
  const scroll = document.querySelector('.tower-status-scroll-area');
  if (!scroll) return;

  if (!scroll.classList.contains('tower-status-scroll-area--scrollable')) {
    scroll.classList.remove('tower-status-scroll-area--fade-top', 'tower-status-scroll-area--fade-bottom');
    return;
  }

  const { scrollTop, scrollHeight, clientHeight } = scroll;
  const overflow = scrollHeight > clientHeight + TOWER_STATUS_SCROLL_FADE_EPS;
  const fadeTop = overflow && scrollTop > TOWER_STATUS_SCROLL_FADE_EPS;
  const fadeBottom = overflow && scrollTop + clientHeight < scrollHeight - TOWER_STATUS_SCROLL_FADE_EPS;

  scroll.classList.toggle('tower-status-scroll-area--fade-top', fadeTop);
  scroll.classList.toggle('tower-status-scroll-area--fade-bottom', fadeBottom);
}

function measureMapTowersListHeight(scroll) {
  const list = scroll.querySelector('.tower-status-list');
  if (!list) return 0;
  return Math.ceil(list.getBoundingClientRect().height);
}

/** Cap scroll height so the Map Towers panel bottom stays above bottom controls. */
export function syncMapTowersScrollMaxHeight() {
  if (document.body.classList.contains('left-overlays-collapsed')) {
    return;
  }
  const panel = document.getElementById('towerStatusPanel');
  const scroll = panel?.querySelector('.tower-status-scroll-area');
  if (!scroll) return;

  const root = document.documentElement;
  scroll.classList.remove('tower-status-scroll-area--scrollable');
  root.style.removeProperty('--map-towers-scroll-max-height');

  const inset = mapTowersViewportBottomInsetPx();
  const panelBottomLimit = window.innerHeight - inset;
  const scrollTopPx = scroll.getBoundingClientRect().top;
  const available = Math.max(64, Math.floor(panelBottomLimit - scrollTopPx));
  const contentHeight = measureMapTowersListHeight(scroll);
  const needsScroll = contentHeight > available + TOWER_STATUS_SCROLL_FADE_EPS;

  if (needsScroll) {
    root.style.setProperty('--map-towers-scroll-max-height', `${available}px`);
    scroll.classList.add('tower-status-scroll-area--scrollable');
  } else {
    scroll.scrollTop = 0;
  }
  updateTowerStatusScrollFades();
}

/**
 * Per-card DOM refs cached at rebuild time. Rebuilds are rare (tower list changes);
 * bar updates run every frame — resolving cards with document.querySelector each
 * frame (2+ queries × N towers × 60 Hz) was ~1% of frame time at 28 towers.
 * @type {Map<string, {card: HTMLElement, hpFill: HTMLElement|null, shieldRow: HTMLElement|null, shFill: HTMLElement|null, shieldImg: HTMLElement|null, lastHpWidth: string, lastHpColor: string, lastShWidth: string, lastShieldDisplay: string, lastShieldSrc: string, lastBurning: boolean}>}
 */
const cardRefsByTowerId = new Map();

function healthFillColor(percent) {
  const p = Math.max(0, Math.min(1, percent));
  if (p > 0.5) {
    const ratio = (p - 0.5) / 0.5;
    const r = Math.round(255 * (1 - ratio));
    return `rgb(${r}, 255, 0)`;
  }
  const ratio = p / 0.5;
  const g = Math.round(255 * ratio);
  return `rgb(255, ${g}, 0)`;
}

function buildTowerCardInnerHtml(tower) {
  const rl = tower.rangeLevel || 1;
  const pl = tower.powerLevel || 1;
  const iconHtml =
    typeof window.createTowerIconHTML === 'function'
      ? window.createTowerIconHTML(tower.type, rl, pl, false)
      : '';

  const hpPct =
    Math.max(0, Math.min(1, (tower.health ?? 0) / Math.max(1, tower.maxHealth ?? 1))) * 100;
  const hpColor = healthFillColor(hpPct / 100);

  const sh = tower.shield;
  const hasShield = !!(sh && sh.maxHealth > 0);
  const shPct = hasShield
    ? Math.max(0, Math.min(1, (sh.health ?? 0) / Math.max(1, sh.maxHealth ?? 1))) * 100
    : 0;
  const shieldRowDisplay = hasShield ? 'flex' : 'none';
  const shieldSprite = getShieldItemSpriteFilename();

  const iconSlotClass =
    tower.type === 'rain' || tower.type === 'pulsing' || tower.type === 'sentinel' || tower.type === 'perimeter' || tower.type === 'charge'
      ? 'tower-status-icon-slot tower-status-icon--centered'
      : 'tower-status-icon-slot';

  return `
    <span class="${iconSlotClass}" aria-hidden="true">${iconHtml}</span>
    <span class="tower-status-bars">
      <span class="tower-status-bar-row">
        <img class="tower-status-row-icon" src="assets/images/misc/health.png" width="16" height="16" alt="" />
        <span class="tower-status-bar-track">
          <span class="tower-status-bar-fill tower-status-bar-fill--health" style="width:${hpPct.toFixed(2)}%; background:${hpColor};"></span>
        </span>
      </span>
      <span class="tower-status-bar-row tower-status-shield-row" style="display:${shieldRowDisplay}">
        <img class="tower-status-row-icon" src="assets/images/items/${shieldSprite}" width="16" height="16" alt="" />
        <span class="tower-status-bar-track">
          <span class="tower-status-bar-fill tower-status-bar-fill--shield" style="width:${shPct.toFixed(2)}%; background:${CONFIG.COLOR_SHIELD};"></span>
        </span>
      </span>
    </span>
  `;
}

function wireCard(card, tower, gameState) {
  const tooltip = gameState.inputHandler?.tooltipSystem;
  const showTip = (clientX, clientY) => {
    if (!tooltip?.getTowerTooltipContent) return;
    const live = gameState.towerSystem?.getTower?.(tower.id);
    if (!live) {
      tooltip.hide();
      return;
    }
    const html = tooltip.getTowerTooltipContent(live, gameState);
    tooltip.show(html, clientX, clientY - 16, { allowInTutorial: true });
  };

  card.addEventListener('mouseenter', (e) => {
    hoveredTowerId = tower.id;
    hoverPointer.x = e.clientX;
    hoverPointer.y = e.clientY;
    showTip(e.clientX, e.clientY);
  });
  card.addEventListener('mousemove', (e) => {
    hoveredTowerId = tower.id;
    hoverPointer.x = e.clientX;
    hoverPointer.y = e.clientY;
    tooltip?.updateMousePosition?.(e.clientX, e.clientY);
  });
  card.addEventListener('mouseleave', () => {
    if (hoveredTowerId === tower.id) hoveredTowerId = null;
    tooltip?.hide?.();
  });
}

function rebuildList(towers, gameState) {
  const list = document.getElementById('towerStatusList');
  if (!list) return;

  list.replaceChildren();
  cardRefsByTowerId.clear();
  hoveredTowerId = null;
  lastOpenSettingsId = undefined;
  lastKeyboardActiveTowerId = undefined;
  gameState.inputHandler?.tooltipSystem?.hide?.();

  for (const tower of towers) {
    const row = document.createElement('div');
    row.className = 'tower-status-row';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tower-status-card';
    btn.dataset.towerId = tower.id;
    btn.setAttribute('aria-label', `Tower ${tower.type}`);
    btn.innerHTML = buildTowerCardInnerHtml(tower);
    wireCard(btn, tower, gameState);
    row.appendChild(btn);
    if (towerTypeHasSettings(tower.type)) {
      const gear = makeTowerSettingsGearButton(
        gameState,
        tower,
        (gearBtn) => gearBtn.getBoundingClientRect()
      );
      if (gear) {
        gear.classList.add('tower-settings-gear--status');
        row.appendChild(gear);
      }
    }
    list.appendChild(row);
    cardRefsByTowerId.set(tower.id, {
      card: btn,
      hpFill: btn.querySelector('.tower-status-bar-fill--health'),
      shieldRow: btn.querySelector('.tower-status-shield-row'),
      shFill: btn.querySelector('.tower-status-bar-fill--shield'),
      shieldImg: btn.querySelector('.tower-status-shield-row .tower-status-row-icon'),
      lastHpWidth: '',
      lastHpColor: '',
      lastShWidth: '',
      lastShieldDisplay: '',
      lastShieldSrc: '',
      lastBurning: false,
    });
  }
}

function isTowerHexBurning(gameState, tower) {
  const hex = gameState.gridSystem?.getHex?.(tower.q, tower.r);
  return !!(hex && hex.isBurning);
}

function syncTowerCardBurning(tower, gameState) {
  const refs = cardRefsByTowerId.get(tower.id);
  if (!refs) return;
  const burning = isTowerHexBurning(gameState, tower);
  if (burning === refs.lastBurning) return;
  refs.lastBurning = burning;
  refs.card.classList.toggle('tower-status-card--burning', burning);
}

function updateBarFills(tower, gameState) {
  const refs = cardRefsByTowerId.get(tower.id);
  if (!refs) return;

  const renderer = gameState?.renderer;
  // Match map tower bars so shared hp-* animator keys use the same expectedInterval.
  const tickSec = 0.12;
  const frozen = !isHealthBarDamageSimActive(gameState);
  const healthHintOpts = frozen
    ? { hintVelocity: 0, clampUnitInterval: true }
    : typeof renderer?._towerHealthBarHintOpts === 'function'
      ? { ...renderer._towerHealthBarHintOpts(tower), clampUnitInterval: true }
      : { clampUnitInterval: true };
  const shieldHintOpts = frozen
    ? { hintVelocity: 0, clampUnitInterval: true }
    : typeof renderer?._towerShieldBarHintOpts === 'function'
      ? { ...renderer._towerShieldBarHintOpts(tower), clampUnitInterval: true }
      : { hintVelocity: 0, clampUnitInterval: true };
  const smooth = (key, target, hintOpts) => {
    const clamped = Math.max(0, Math.min(1, target));
    if (!renderer || typeof renderer.getLinearAnimatedValue !== 'function') return clamped;
    return Math.max(
      0,
      Math.min(
        1,
        renderer.getLinearAnimatedValue(
          key,
          clamped,
          renderer.deltaTime || 0.016,
          tickSec,
          hintOpts
        )
      )
    );
  };

  const rawHp =
    Math.max(0, Math.min(1, (tower.health ?? 0) / Math.max(1, tower.maxHealth ?? 1)));
  const hpPct = smooth(`hp-tower-${tower.id}`, rawHp, healthHintOpts) * 100;
  if (refs.hpFill) {
    const hpWidth = `${hpPct.toFixed(2)}%`;
    if (hpWidth !== refs.lastHpWidth) {
      refs.lastHpWidth = hpWidth;
      refs.hpFill.style.width = hpWidth;
      const hpColor = healthFillColor(hpPct / 100);
      if (hpColor !== refs.lastHpColor) {
        refs.lastHpColor = hpColor;
        refs.hpFill.style.background = hpColor;
      }
    }
  }

  const sh = tower.shield;
  const hasShield = !!(sh && sh.maxHealth > 0);
  if (refs.shieldRow) {
    const shieldDisplay = hasShield ? 'flex' : 'none';
    if (shieldDisplay !== refs.lastShieldDisplay) {
      refs.lastShieldDisplay = shieldDisplay;
      refs.shieldRow.style.display = shieldDisplay;
    }
    if (hasShield) {
      const rawSh =
        Math.max(0, Math.min(1, (sh.health ?? 0) / Math.max(1, sh.maxHealth ?? 1)));
      const shPct = smooth(`hp-shield-${tower.id}`, rawSh, shieldHintOpts) * 100;
      if (refs.shFill) {
        const shWidth = `${shPct.toFixed(2)}%`;
        if (shWidth !== refs.lastShWidth) {
          refs.lastShWidth = shWidth;
          refs.shFill.style.width = shWidth;
        }
      }
      if (refs.shieldImg) {
        const src = `assets/images/items/${getShieldItemSpriteFilename()}`;
        if (src !== refs.lastShieldSrc) {
          refs.lastShieldSrc = src;
          refs.shieldImg.src = src;
        }
      }
    }
  }
}

function syncOpenSettingsHighlight() {
  const openId = getOpenTowerSettingsId();
  const want = openId == null || openId === '' ? '' : String(openId);
  if (want === lastOpenSettingsId && want !== '') {
    const stillOn = [...cardRefsByTowerId.values()].some((refs) =>
      refs.card.classList.contains('tower-status-card--settings-open')
    );
    if (stillOn) return;
  }
  lastOpenSettingsId = want;
  for (const [id, refs] of cardRefsByTowerId) {
    const open = want !== '' && String(id) === want;
    refs.card.classList.toggle('tower-status-card--settings-open', open);
    const row = refs.card.closest('.tower-status-row') || refs.card.parentElement;
    row?.classList.toggle('tower-status-row--settings-open', open);
  }
}

function scrollMapTowerCardIntoView(towerId) {
  const refs = cardRefsByTowerId.get(towerId);
  if (!refs?.card) return;
  const scroll = refs.card.closest('.tower-status-scroll-area');
  if (!scroll?.classList.contains('tower-status-scroll-area--scrollable')) return;
  refs.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/**
 * White border on the Map Towers row matching {@link gameState.lastInteractedTowerId}.
 * @param {object} gameState
 */
function syncKeyboardActiveTowerHighlight(gameState) {
  const raw = gameState?.lastInteractedTowerId;
  const want = raw == null || raw === '' ? '' : String(raw);
  const changed = want !== lastKeyboardActiveTowerId;

  if (!changed) {
    if (want === '') return;
    const refs = cardRefsByTowerId.get(want);
    if (refs?.card.classList.contains('tower-status-card--keyboard-active')) return;
  }

  lastKeyboardActiveTowerId = want;
  for (const [id, refs] of cardRefsByTowerId) {
    const active = want !== '' && String(id) === want;
    refs.card.classList.toggle('tower-status-card--keyboard-active', active);
    const row = refs.card.closest('.tower-status-row') || refs.card.parentElement;
    row?.classList.toggle('tower-status-row--keyboard-active', active);
  }

  if (want && changed) {
    scrollMapTowerCardIntoView(want);
  }
}

function refreshHoverTooltip(gameState) {
  if (!hoveredTowerId) return;
  const tooltip = gameState.inputHandler?.tooltipSystem;
  if (!tooltip?.getTowerTooltipContent || !tooltip.isVisible?.()) return;
  const live = gameState.towerSystem?.getTower?.(hoveredTowerId);
  if (!live) {
    tooltip.hide();
    hoveredTowerId = null;
    return;
  }
  const html = tooltip.getTowerTooltipContent(live, gameState);
  tooltip.show(html, hoverPointer.x, hoverPointer.y - 16, { allowInTutorial: true });
}

/** One-time: click delegation does not depend on rebuild (cards recreated when towers change). */
export function initTowerStatusPanel() {
  const stack = document.querySelector('.overlay-top-left-stack');
  if (stack && stack.dataset.mapTowersLayoutWired !== '1') {
    stack.dataset.mapTowersLayoutWired = '1';
    const bumpLayout = () => {
      syncMapTowersScrollMaxHeight();
    };
    window.addEventListener('resize', bumpLayout);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(bumpLayout);
      ro.observe(stack);
      const list = document.getElementById('towerStatusList');
      if (list) ro.observe(list);
    }
    bumpLayout();
    requestAnimationFrame(bumpLayout);
    setTimeout(bumpLayout, 250);
  }

  const scroll = document.querySelector('.tower-status-scroll-area');
  if (scroll && scroll.dataset.scrollFadeWired !== '1') {
    scroll.dataset.scrollFadeWired = '1';
    scroll.addEventListener('scroll', updateTowerStatusScrollFades, { passive: true });
    scroll.addEventListener(
      'wheel',
      (e) => {
        if (scroll.classList.contains('tower-status-scroll-area--scrollable')) return;
        e.preventDefault();
      },
      { passive: false }
    );
    updateTowerStatusScrollFades();
  }

  const list = document.getElementById('towerStatusList');
  if (!list || list.dataset.towerStatusClickWired === '1') return;
  list.dataset.towerStatusClickWired = '1';
  list.addEventListener('click', (e) => {
    const card = e.target.closest?.('.tower-status-card');
    if (!card) return;
    const id = card.dataset.towerId;
    const gs = typeof window !== 'undefined' ? window.gameState : null;
    if (!gs?.towerSystem || !gs.renderer?.startTowerFocusPulse) return;
    const t = gs.towerSystem.getTower(id);
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    gs.inputHandler?.selectTowerForRotationArrows?.(t, { playSound: false });
    const mss = gs.inputHandler?.getMapScrollSystem?.();
    mss?.scrollToShowHex?.(t.q, t.r, { horizontal: 'center', vertical: 'center', animated: true, duration: 500 });
    gs.renderer.startTowerFocusPulse(id);
  });
}

/**
 * Sync DOM with current towers and HP/shield. Called every render frame from the game loop.
 * @param {object} gameState
 */
export function updateTowerStatusPanel(gameState) {
  if (!gameState?.towerSystem) return;

  if (document.body.classList.contains('game-not-started')) {
    lastTowerSignature = '';
    const listClear = document.getElementById('towerStatusList');
    if (listClear?.childNodes?.length) listClear.replaceChildren();
    cardRefsByTowerId.clear();
    hoveredTowerId = null;
    lastOpenSettingsId = undefined;
    lastKeyboardActiveTowerId = undefined;
    gameState.inputHandler?.tooltipSystem?.hide?.();
    return;
  }

  const towers = sortTowersForMapTowersPanel(gameState.towerSystem.getAllTowers());
  const sig = towers
    .map(
      (t) =>
        `${t.id}:${t.type}:${t.rangeLevel ?? 1}:${t.powerLevel ?? 1}:${t.shield ? `${t.shield.level}` : 'ns'}`
    )
    .join('|');

  if (sig !== lastTowerSignature) {
    lastTowerSignature = sig;
    if (towers.length === 0) {
      const list = document.getElementById('towerStatusList');
      if (list) list.replaceChildren();
      cardRefsByTowerId.clear();
      hoveredTowerId = null;
      lastOpenSettingsId = undefined;
      lastKeyboardActiveTowerId = undefined;
      gameState.inputHandler?.tooltipSystem?.hide?.();
    } else {
      rebuildList(towers, gameState);
      for (const t of towers) {
        syncTowerCardBurning(t, gameState);
      }
    }
    syncMapTowersScrollMaxHeight();
    requestAnimationFrame(() => syncMapTowersScrollMaxHeight());
  } else {
    for (const t of towers) {
      updateBarFills(t, gameState);
      syncTowerCardBurning(t, gameState);
    }
  }

  syncOpenSettingsHighlight();
  syncKeyboardActiveTowerHighlight(gameState);
  refreshHoverTooltip(gameState);
}
