// Item-intro reveal for rare run items. Core gameplay, not a tip: it cannot be turned off.
// Shows every time the item is granted. Simultaneous grants queue as separate screens.

import { assetUrl } from './assetUrl.js';
import {
  cancelMapPresentationDefers,
  deferAfterMapPresentation,
  isMapPresentationActive,
  isMapPresentationDeferPending,
} from './mapPresentationDefer.js';
import { openSpecialtyModal } from './specialtyUI.js';

/** @typedef {{ name: string, description: string, image: string, glow: string, ray: string, sparks: string[] }} ItemRevealDef */

/** @type {Record<string, ItemRevealDef>} */
export const ITEM_REVEALS = {
  sixagon: {
    name: 'Sixagon',
    description: 'A permanent seal. Fire and vortexes cannot cross it, and towers that spray it regrow faster.',
    image: 'assets/images/items/sixagon.png',
    glow: 'rgba(90, 230, 255, 0.95)',
    ray: 'rgba(140, 255, 220, 0.7)',
    sparks: ['#F4FFFE', '#9AEEFF', '#7CFFB2', '#FFFFFF', '#3DDCFF'],
  },
  specialty_plans: {
    name: 'Specialty Plans',
    description: 'Unlock one level in your specialty research tree.',
    image: 'assets/images/items/special.png',
    glow: 'rgba(255, 196, 60, 0.95)',
    ray: 'rgba(255, 220, 130, 0.75)',
    sparks: ['#FFF8E4', '#FFE38A', '#FFB703', '#FFFFFF', '#FF9F1C'],
  },
  repairs_pass: {
    name: 'Repairs Pass',
    description: 'Locks Repair Supplies shop price at the current rate for the rest of this run.',
    image: 'assets/images/items/repairs_pass.png',
    glow: 'rgba(255, 140, 40, 0.95)',
    ray: 'rgba(255, 180, 70, 0.75)',
    sparks: ['#FFF6E4', '#FFD56A', '#FF8A1E', '#FFFFFF', '#FF5A1F'],
  },
  juice_pass: {
    name: 'Tree Juice Pass',
    description: 'Locks Tree Juice shop price at the current rate for the rest of this run.',
    image: 'assets/images/items/juice_pass.png',
    glow: 'rgba(80, 220, 90, 0.95)',
    ray: 'rgba(170, 255, 120, 0.75)',
    sparks: ['#F4FFE8', '#D4FF6A', '#3DDC55', '#FFFFFF', '#7CFF4A'],
  },
  upgrade_pass: {
    name: 'Upgrade Pass',
    description: 'Locks Upgrade Plans shop price at the current rate for the rest of this run.',
    image: 'assets/images/items/upgrade_pass.png',
    glow: 'rgba(210, 140, 50, 0.95)',
    ray: 'rgba(255, 196, 80, 0.75)',
    sparks: ['#FFF8E4', '#FFE38A', '#E8A040', '#FFFFFF', '#FFB703'],
  },
  item_pass: {
    name: 'Item Pass',
    description: 'Locks Suppression Bomb and Shield shop prices at their current rates for the rest of this run.',
    image: 'assets/images/items/item_pass.png',
    glow: 'rgba(170, 80, 255, 0.95)',
    ray: 'rgba(210, 150, 255, 0.75)',
    sparks: ['#F6E8FF', '#E0B0FF', '#A855F7', '#FFFFFF', '#7C3AED'],
  },
  powerup_pass: {
    name: 'Power-Up Pass',
    description: 'Locks all permanent power-up shop prices at their current rates for the rest of this run.',
    image: 'assets/images/items/powerup_pass.png',
    glow: 'rgba(255, 70, 160, 0.95)',
    ray: 'rgba(255, 140, 200, 0.75)',
    sparks: ['#FFE8F4', '#FF8AC8', '#FF2D8A', '#FFFFFF', '#FF5CAD'],
  },
  tower_pass: {
    name: 'Tower Pass',
    description: 'Locks all tower shop prices at their current rates for the rest of this run.',
    image: 'assets/images/items/tower_pass.png',
    glow: 'rgba(60, 170, 255, 0.95)',
    ray: 'rgba(140, 210, 255, 0.75)',
    sparks: ['#E8F6FF', '#8FD4FF', '#2E9BFF', '#FFFFFF', '#5CC8FF'],
  },
};

const TITLE = 'A Powerful Boon...';

/** @type {Array<{ id: string, count?: number }>} */
const queue = [];
/** @type {string|null} */
let openId = null;
/** @type {object|null} */
let gameStateRef = null;
let pausedByReveal = false;
/** @type {(() => void)|null} */
let stopFx = null;

/** @type {HTMLElement|null} */
let overlay = null;
/** @type {HTMLElement|null} */
let column = null;
/** @type {HTMLImageElement|null} */
let sprite = null;
/** @type {HTMLElement|null} */
let shimmer = null;
/** @type {HTMLElement|null} */
let nameEl = null;
/** @type {HTMLElement|null} */
let descEl = null;
/** @type {HTMLElement|null} */
let actionsRow = null;
/** @type {HTMLButtonElement|null} */
let dismissBtn = null;
/** @type {HTMLButtonElement|null} */
let specialtyBtn = null;
/** @type {HTMLCanvasElement|null} */
let fxCanvas = null;

/**
 * @param {object|null|undefined} gameState
 * @returns {Set<string>}
 */
function ensureSeen(gameState) {
  if (!gameState.player.itemRevealsSeen || typeof gameState.player.itemRevealsSeen.has !== 'function') {
    const prior = gameState.player.itemRevealsSeen;
    const seen = new Set();
    if (Array.isArray(prior)) {
      for (const id of prior) {
        if (ITEM_REVEALS[id]) seen.add(id);
      }
    }
    gameState.player.itemRevealsSeen = seen;
  }
  return gameState.player.itemRevealsSeen;
}

/**
 * @param {EventTarget|null|undefined} target
 * @returns {boolean}
 */
export function isItemRevealEventTarget(target) {
  return !!target && typeof target.closest === 'function' && !!target.closest('#itemRevealOverlay.is-open');
}

export function isItemRevealOpen() {
  return !!openId;
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
}

/**
 * Modals and gameplay flows that should stay in front of post–item-reveal inventory tips.
 * @param {object|null|undefined} gameState
 * @returns {boolean}
 */
export function isScreenBlockingPostRevealTips(gameState) {
  if (isItemRevealOpen()) return true;
  if (document.querySelector('.modal-overlay.active')) return true;
  if (document.querySelector('.dungeon-reward-overlay, .dungeon-empty-overlay')) return true;
  if (!gameState) return false;
  if (
    gameState.isDungeonRewardMode ||
    gameState.isUpgradeSelectionMode ||
    gameState.isBundleReceiptMode ||
    gameState.isRepairSelectionMode ||
    gameState.isPartsRecycleMode
  ) {
    return true;
  }
  if (gameState.progressionSystem?.isComboLevelUpRevealPending?.()) return true;
  if (isMapPresentationDeferPending()) return true;
  if (gameState.progressionSystem?.inLevelUpFlow) return true;
  if (gameState.waveSystem?._artifactTraderMidWaveSession) return true;
  return false;
}

function anotherScreenHoldsPause() {
  return isScreenBlockingPostRevealTips(gameStateRef) || !gameStateRef;
}

function holdGameForReveal() {
  const loop = window.gameLoop;
  if (!loop) return;
  pausedByReveal = true;
  if (!loop.isPaused) {
    window.pauseGameWithAudio?.({ loop: 'upgrade' });
  }
}

function releaseGameAfterReveal() {
  const shouldResume = pausedByReveal && !anotherScreenHoldsPause();
  pausedByReveal = false;
  if (!shouldResume) return;
  window.resumeUnlessPausedByPlayer?.({ withAudio: false });
}

/**
 * @param {string[]} colors
 * @returns {() => void}
 */
function startRevealFx(colors) {
  const canvas = fxCanvas;
  if (!canvas) return () => {};
  const reduced = prefersReducedMotion();
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let raf = 0;
  let alive = true;
  /** @type {Array<{ kind: string, x: number, y: number, vx: number, vy: number, life: number, max: number, size: number, color: string, rot: number, spin: number }>} */
  const parts = [];
  let last = performance.now();
  let spawnAcc = 0;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  };

  const pick = () => colors[Math.floor(Math.random() * colors.length)] || '#FFFFFF';
  const px = () => Math.min(2, window.devicePixelRatio || 1);

  const burst = (count, speed, life, kind) => {
    const w = canvas.width;
    const h = canvas.height;
    const unit = px();
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random());
      parts.push({
        kind,
        x: w * 0.5,
        y: h * 0.5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: life * (0.65 + Math.random() * 0.5),
        max: life,
        size: (kind === 'glint' ? 2.4 + Math.random() * 2.2 : 1.8 + Math.random() * 2.4) * unit,
        color: pick(),
        rot: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.08,
      });
    }
  };

  /** Uneven placement around the circle so the burst is not a rubber stamp. */
  const LONG_SPOKES = [0, 0.06, 0.15, 0.27, 0.36, 0.5, 0.57, 0.7, 0.78, 0.89, 0.96];
  const SHORT_SPOKES = [0.03, 0.11, 0.2, 0.24, 0.33, 0.42, 0.46, 0.54, 0.63, 0.68, 0.75, 0.83, 0.92, 0.98];

  const drawBeam = (cx, cy, ang, len, width, alpha, hot) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const grad = ctx.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, `rgba(255, 255, 245, ${alpha})`);
    grad.addColorStop(hot ? 0.08 : 0.18, `rgba(255, 214, 90, ${alpha * 0.85})`);
    grad.addColorStop(0.62, `rgba(255, 160, 40, ${alpha * 0.35})`);
    grad.addColorStop(1, 'rgba(255, 140, 30, 0)');
    ctx.fillStyle = grad;
    ctx.shadowColor = hot ? 'rgba(255, 244, 200, 0.45)' : 'rgba(255, 186, 60, 0.32)';
    ctx.shadowBlur = (hot ? 10 : 6) * px();
    ctx.beginPath();
    ctx.moveTo(len * 0.04, 0);
    ctx.quadraticCurveTo(len * 0.45, -width * 1.15, len, -width * 0.15);
    ctx.lineTo(len, width * 0.15);
    ctx.quadraticCurveTo(len * 0.45, width * 1.15, len * 0.04, 0);
    ctx.fill();
    ctx.restore();
  };

  const drawSunburst = (now) => {
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.min(w, h) * 0.46;
    const unit = px();
    const spin = now * 0.00028;
    const counter = -now * 0.00046;

    for (let i = 0; i < LONG_SPOKES.length; i++) {
      const flicker = 0.55 + 0.45 * Math.sin(now * 0.0021 + i * 1.4);
      const len = maxR * (0.62 + 0.38 * Math.sin(i * 1.7 + 0.4)) * (0.82 + 0.18 * flicker);
      const hot = i % 3 === 0;
      drawBeam(
        cx,
        cy,
        spin + LONG_SPOKES[i] * Math.PI * 2 + Math.sin(now * 0.0004 + i) * 0.03,
        len,
        (hot ? 7.5 : 3.4) * unit,
        (hot ? 0.42 : 0.22) * flicker,
        hot
      );
    }

    for (let i = 0; i < SHORT_SPOKES.length; i++) {
      const flicker = 0.4 + 0.6 * Math.sin(now * 0.0034 + i * 0.9);
      drawBeam(
        cx,
        cy,
        counter + SHORT_SPOKES[i] * Math.PI * 2,
        maxR * (0.28 + 0.22 * (i % 3) / 2) * flicker,
        1.6 * unit,
        0.32 * flicker,
        true
      );
    }
  };

  const drawGlow = () => {
    const w = canvas.width;
    const h = canvas.height;
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.02, w * 0.5, h * 0.5, w * 0.28);
    g.addColorStop(0, 'rgba(255, 248, 220, 0.32)');
    g.addColorStop(0.45, colors[1] || 'rgba(255, 210, 90, 0.12)');
    g.addColorStop(1, 'rgba(255, 180, 40, 0)');
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, w * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  const frame = (now) => {
    if (!alive) return;
    resize();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!reduced) drawSunburst(now);
    drawGlow();

    if (!reduced) {
      spawnAcc += dt;
      const spawnEvery = 0.038;
      while (spawnAcc >= spawnEvery && parts.length < 110) {
        spawnAcc -= spawnEvery;
        const alongRay = Math.random() < 0.62;
        const spoke = alongRay
          ? LONG_SPOKES[Math.floor(Math.random() * LONG_SPOKES.length)]
          : Math.random();
        const spin = now * (alongRay ? 0.00028 : 0.0002);
        const ang = spin + spoke * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
        const unit = px();
        const start = alongRay ? 0.08 + Math.random() * 0.22 : 0.04;
        const speed = (alongRay ? 38 + Math.random() * 42 : 14 + Math.random() * 16) * unit;
        const life = alongRay ? 0.7 : 1.35;
        const kind = alongRay ? (Math.random() < 0.35 ? 'glint' : 'streak') : 'mote';
        parts.push({
          kind,
          x: w * 0.5 + Math.cos(ang) * w * start,
          y: h * 0.5 + Math.sin(ang) * h * start,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          life,
          max: life,
          size: (kind === 'glint' ? 2.4 : kind === 'streak' ? 1.8 : 2.6 + Math.random() * 2.8) * unit,
          color: pick(),
          rot: ang,
          spin: 0,
        });
      }

      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt;
        if (p.life <= 0) {
          parts.splice(i, 1);
          continue;
        }
        if (p.kind === 'ring') {
          p.size += p.vx * dt;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.rot += p.spin;
        const t = p.life / p.max;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, t)) * 0.62;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8 * px();
        if (p.kind === 'glint') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 4);
          ctx.lineTo(p.size, 0);
          ctx.lineTo(0, p.size * 4);
          ctx.lineTo(-p.size, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.kind === 'streak') {
          ctx.fillRect(-p.size * 5, -p.size * 0.45, p.size * 10, p.size * 0.9);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Soft expanding rings, occasional.
      if (Math.random() < dt * 1.4) {
        parts.push({
          kind: 'ring',
          x: w * 0.5,
          y: h * 0.5,
          vx: 36 * (window.devicePixelRatio || 1),
          vy: 0,
          life: 0.85,
          max: 0.85,
          size: w * 0.08,
          color: colors[0] || '#FFFFFF',
          rot: 0,
          spin: 0,
        });
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        if (p.kind !== 'ring') continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.32;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, (window.devicePixelRatio || 1));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    raf = requestAnimationFrame(frame);
  };

  resize();
  if (!reduced) burst(28, 72 * (window.devicePixelRatio || 1), 0.55, 'streak');
  burst(16, 22 * (window.devicePixelRatio || 1), 1.0, 'mote');
  raf = requestAnimationFrame(frame);
  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
}

function ensureOverlay() {
  if (overlay) return;

  overlay = document.createElement('div');
  overlay.id = 'itemRevealOverlay';
  overlay.className = 'item-reveal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.setAttribute('aria-labelledby', 'itemRevealTitle');

  column = document.createElement('div');
  column.className = 'item-reveal-column';

  const title = document.createElement('div');
  title.id = 'itemRevealTitle';
  title.className = 'item-reveal-kicker';
  title.textContent = TITLE;

  const frame = document.createElement('div');
  frame.className = 'hud-card hud-card--gold hud-card--feature item-reveal-frame';

  const raysWash = document.createElement('div');
  raysWash.className = 'item-reveal-rays item-reveal-rays-wash';
  raysWash.setAttribute('aria-hidden', 'true');

  const rays = document.createElement('div');
  rays.className = 'item-reveal-rays';
  rays.setAttribute('aria-hidden', 'true');

  const raysFine = document.createElement('div');
  raysFine.className = 'item-reveal-rays item-reveal-rays-fine';
  raysFine.setAttribute('aria-hidden', 'true');

  const halo = document.createElement('div');
  halo.className = 'item-reveal-halo';
  halo.setAttribute('aria-hidden', 'true');

  fxCanvas = document.createElement('canvas');
  fxCanvas.className = 'item-reveal-fx';
  fxCanvas.setAttribute('aria-hidden', 'true');

  const spriteWrap = document.createElement('div');
  spriteWrap.className = 'item-reveal-sprite-wrap';

  sprite = document.createElement('img');
  sprite.className = 'item-reveal-sprite collectible-sprite-smooth';
  sprite.alt = '';
  sprite.draggable = false;

  shimmer = document.createElement('div');
  shimmer.className = 'item-reveal-shimmer';
  shimmer.setAttribute('aria-hidden', 'true');
  spriteWrap.append(sprite, shimmer);

  nameEl = document.createElement('div');
  nameEl.className = 'item-reveal-name';

  descEl = document.createElement('p');
  descEl.className = 'item-reveal-desc';

  actionsRow = document.createElement('div');
  actionsRow.className = 'item-reveal-actions modal-choices';

  dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'item-reveal-dismiss item-reveal-primary choice-btn cta-button cta-yellow';
  dismissBtn.textContent = 'Let\'s go!';

  specialtyBtn = document.createElement('button');
  specialtyBtn.type = 'button';
  specialtyBtn.className = 'item-reveal-use-specialty item-reveal-primary choice-btn cta-button cta-purple';
  specialtyBtn.textContent = 'Use Specialty Plans';
  specialtyBtn.hidden = true;

  actionsRow.append(dismissBtn, specialtyBtn);

  frame.append(raysWash, rays, raysFine, halo, fxCanvas, spriteWrap);
  column.append(title, frame, nameEl, descEl, actionsRow);
  overlay.appendChild(column);
  document.body.appendChild(overlay);

  overlay.addEventListener('click', (e) => {
    if (e.target?.closest?.('.item-reveal-dismiss')) {
      // The global button handler already plays the click sound.
      dismissItemReveal({ playSound: false });
      return;
    }
    if (e.target?.closest?.('.item-reveal-use-specialty')) {
      dismissItemRevealAndOpenSpecialty({ playSound: false });
    }
  });
}

/**
 * @param {string} itemId
 */
function configureRevealActions(itemId) {
  if (!dismissBtn || !specialtyBtn) return;
  const isSpecialty = itemId === 'specialty_plans';
  specialtyBtn.hidden = !isSpecialty;
  if (isSpecialty) {
    dismissBtn.textContent = 'Not now';
    dismissBtn.className = 'item-reveal-dismiss choice-btn cta-button';
    specialtyBtn.className = 'item-reveal-use-specialty item-reveal-primary choice-btn cta-button cta-purple';
  } else {
    dismissBtn.textContent = 'Let\'s go!';
    dismissBtn.className = 'item-reveal-dismiss item-reveal-primary choice-btn cta-button cta-yellow';
    specialtyBtn.className = 'item-reveal-use-specialty choice-btn cta-button cta-purple';
  }
}

/**
 * @param {string} name
 * @param {number} [quantity]
 */
function setItemRevealName(name, quantity = 1) {
  if (!nameEl) return;
  const qty = Math.max(1, Math.floor(Number(quantity)) || 1);
  nameEl.textContent = name;
  if (qty > 1) {
    const badge = document.createElement('span');
    badge.className = 'item-reveal-name-qty';
    badge.textContent = ` x${qty}`;
    nameEl.appendChild(badge);
  }
}

/**
 * @param {object} gameState
 * @param {string} itemId
 * @param {{ count?: number }} [options]
 */
function presentItemReveal(gameState, itemId, options = {}) {
  const def = ITEM_REVEALS[itemId];
  if (!def) return;
  ensureOverlay();
  gameStateRef = gameState;
  openId = itemId;

  const src = assetUrl(def.image);
  column.style.setProperty('--reveal-glow', def.glow);
  column.style.setProperty('--reveal-ray', def.ray);
  sprite.src = src;
  sprite.alt = def.name;
  shimmer.style.webkitMaskImage = `url("${src}")`;
  shimmer.style.maskImage = `url("${src}")`;
  const count =
    itemId === 'specialty_plans'
      ? Math.max(1, Math.floor(Number(options.count)) || 1)
      : 1;
  setItemRevealName(def.name, count);
  descEl.textContent = def.description;
  configureRevealActions(itemId);

  document.body.appendChild(overlay);
  overlay.classList.remove('is-open');
  overlay.setAttribute('aria-hidden', 'false');
  overlay.style.display = 'flex';
  if (column) column.style.animation = 'none';
  void overlay.offsetWidth;
  if (column) column.style.animation = '';
  overlay.classList.add('is-open');

  stopFx?.();
  stopFx = startRevealFx(def.sparks);

  gameState?.inputHandler?.tooltipSystem?.hide?.();
  holdGameForReveal();
  window.AudioManager?.playSFX?.('item_reveal');

  overlay.querySelector('.item-reveal-primary')?.focus?.({ preventScroll: true });
}

/**
 * Show the item intro whenever this item is granted.
 * If another intro is already open, this one waits until that one closes.
 * @param {object|null|undefined} gameState
 * @param {string} itemId
 * @param {{ count?: number }} [options]
 */
export function maybeRevealItem(gameState, itemId, options = {}) {
  if (!gameState?.player || !ITEM_REVEALS[itemId]) return;
  const entry = { id: itemId, count: options.count };
  const tryPresent = () => {
    if (openId) {
      queue.push(entry);
      return;
    }
    presentItemReveal(gameState, itemId, options);
  };
  if (isMapPresentationActive(gameState)) {
    deferAfterMapPresentation(gameState, tryPresent);
    return;
  }
  tryPresent();
}

function notifyInventoryHintAfterReveal(itemId) {
  const hints = gameStateRef?.hintSystem;
  if (!hints) return;
  if (itemId === 'specialty_plans') hints.notify?.('firstSpecialtyPlanInventory');
  else if (itemId === 'sixagon') hints.notify?.('firstSixagonInventory');
}

function dismissItemReveal({ playSound = true } = {}) {
  if (!openId) return;
  if (playSound) window.AudioManager?.playSFX?.('button1');
  const dismissedId = openId;
  const next = queue.shift();
  if (next && gameStateRef) {
    notifyInventoryHintAfterReveal(dismissedId);
    presentItemReveal(gameStateRef, next.id, { count: next.count });
    return;
  }
  hideItemReveal(true);
  notifyInventoryHintAfterReveal(dismissedId);
}

function dismissItemRevealAndOpenSpecialty({ playSound = true } = {}) {
  if (!openId || openId !== 'specialty_plans') return;
  if (playSound) window.AudioManager?.playSFX?.('button1');
  const dismissedId = openId;
  const next = queue.shift();
  if (next && gameStateRef) {
    notifyInventoryHintAfterReveal(dismissedId);
    presentItemReveal(gameStateRef, next.id, { count: next.count });
    return;
  }
  const gs = gameStateRef;
  const forceResumeOnClose = !gs?.pausedByPlayer;
  hideItemReveal(false);
  notifyInventoryHintAfterReveal(dismissedId);
  if (gs) openSpecialtyModal(gs, { forceResumeOnClose });
}

/**
 * @param {boolean} resumeIfHeld
 */
function hideItemReveal(resumeIfHeld) {
  openId = null;
  stopFx?.();
  stopFx = null;
  if (overlay) {
    overlay.classList.remove('is-open');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.display = 'none';
  }
  if (resumeIfHeld) releaseGameAfterReveal();
  else pausedByReveal = false;
}

/** Drop any open or queued reveal without resuming. Used when a run is replaced. */
export function forceCloseItemReveal() {
  queue.length = 0;
  hideItemReveal(false);
  cancelMapPresentationDefers();
}

/**
 * Old saves have no seen list. If the run already owns the item, don't reveal it on the next copy.
 * @param {object|null|undefined} gameState
 */
export function seedLegacyItemReveals(gameState) {
  if (!gameState?._itemRevealsLegacySeed || !gameState.player) return;
  delete gameState._itemRevealsLegacySeed;
  const seen = ensureSeen(gameState);

  const plans = Math.max(0, Math.floor(Number(gameState.player.specialtyPlans) || 0));
  const specs = gameState.player.specialties;
  const anySpecialty =
    specs && typeof specs === 'object'
      ? Object.values(specs).some((v) => (Number(v) || 0) > 0)
      : false;
  if (plans > 0 || anySpecialty) {
    seen.add('specialty_plans');
    gameState.hintSystem?.dismissOrExpire?.('firstSpecialtyPlanInventory');
  }

  const inv = Math.max(0, Math.floor(Number(gameState.player.inventory?.sixagons) || 0));
  const placed = gameState.sixagonSystem?.getAll?.()?.length || 0;
  if (inv > 0 || placed > 0) {
    seen.add('sixagon');
    gameState.hintSystem?.dismissOrExpire?.('firstSixagonInventory');
  }

  const ownedPasses = gameState.player.runShopPricePasses;
  if (Array.isArray(ownedPasses)) {
    for (const id of ownedPasses) {
      if (ITEM_REVEALS[id]) seen.add(id);
    }
  }
}

document.addEventListener(
  'keydown',
  (e) => {
    if (!openId) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      dismissItemReveal();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) overlay?.querySelector('.item-reveal-primary')?.click();
    }
  },
  true
);
