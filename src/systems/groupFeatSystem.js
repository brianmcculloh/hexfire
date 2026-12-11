/**
 * Wave-group awards: Defender, Hunter, Protector.
 * Each award earned this group pays wave group × GROUP_FEAT_AWARD_PER_WAVE_GROUP.
 * Streak bonus (same award consecutive groups): escalating total from CONFIG streak marginal settings.
 */

import { CONFIG, applyCurrencyGainBonuses, getDigSiteBaseCashReward, getDigSiteProtectionBonusCurrency, getDungeonLevelForWaveGroup, getTownNoFireSpreadBonusCurrency } from '../config.js';
import { noteAwardRedemptionIntroPending } from '../utils/awardRedemption.js';
import { prefersReducedModalMotion } from '../utils/modal.js';
import { getWaveStarResultsForGroup } from './starSystem.js';

export const GROUP_FEAT_IDS = ['defender', 'hunter', 'protector'];

export const GROUP_FEAT_LABELS = {
  defender: 'Defender',
  hunter: 'Hunter',
  protector: 'Protector',
};

/** UI accent for award names, counts, and borders. */
export const GROUP_FEAT_AWARD_COLORS = {
  defender: '#5CFF4A',
  hunter: '#FF3A3A',
  protector: '#4AF8FF',
};

/**
 * @param {string} id
 * @returns {string}
 */
export function getGroupFeatAwardColor(id) {
  return GROUP_FEAT_AWARD_COLORS[id] || GROUP_FEAT_AWARD_COLORS.defender;
}

export const GROUP_FEAT_SFX_KEYS = {
  defender: 'defender',
  hunter: 'hunter',
  protector: 'protector',
};

/** @type {Record<string, string>} */
export const GROUP_FEAT_SPRITE_FILES = {
  defender: 'award-defender.png',
  hunter: 'award-hunter.png',
  protector: 'award-protector.png',
};

/**
 * @param {string} id
 * @returns {string}
 */
export function getGroupFeatSpriteUrl(id) {
  const file = GROUP_FEAT_SPRITE_FILES[id] || GROUP_FEAT_SPRITE_FILES.defender;
  return `assets/images/items/${file}`;
}

/** Map feature icon for award tooltips / Accolades column headers (not the badge sprites). */
const GROUP_FEAT_THEME_ICON_FILES = {
  defender: 'town.png',
  hunter: 'dungeon_1.png',
  protector: 'dig_site_1.png',
};

/**
 * @param {string} id
 * @returns {string}
 */
export function getGroupFeatThemeIconUrl(id) {
  const file = GROUP_FEAT_THEME_ICON_FILES[id] || GROUP_FEAT_THEME_ICON_FILES.defender;
  return `assets/images/items/${file}`;
}

function escapeGroupFeatTooltipText(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const GROUP_FEAT_REVEAL_STAGGER_MS = 500;
const FEAT_REVEAL_TIMERS = new WeakMap();
const STREAK_TICKER_RUNS = new WeakMap();

/** Detune per streak tick (cents); stars use 100¢ semitone steps — streak ratchets a half-step. */
const STREAK_SFX_DETUNE_CENTS = 50;
const STREAK_TICKER_BASE_MS = 820;
const STREAK_TICKER_STEP_MS = 215;
const STREAK_TICKER_MAX_MS = 3800;
const STREAK_TICKER_START_DELAY_MS = 120;

/** Smoothstep eased toward linear — gentle ramp without a long crawl into the final digit. */
function streakTickerEase(t) {
  const x = Math.max(0, Math.min(1, t));
  const smooth = x * x * (3 - 2 * x);
  return x * 0.5 + smooth * 0.5;
}

/** Rising-pitch tick used for award streak count-up and similar UI (e.g. Accolades reel). */
export function playStreakTickSfx(stepIndex) {
  if (typeof window === 'undefined' || !window.AudioManager?.playSFX) return;
  const idx = Math.max(0, Math.floor(Number(stepIndex) || 0));
  window.AudioManager.playSFX('streak', {
    detune: idx * STREAK_SFX_DETUNE_CENTS,
    maxConcurrent: 12,
    dedupeMs: 0,
    fallbackKey: 'star_show',
  });
}

/** @param {Set<number>} played @param {number} streak */
function playStreakTicksThrough(played, streak, throughStep) {
  const cap = Math.min(streak, Math.max(0, Math.floor(Number(throughStep) || 0)));
  for (let step = 1; step <= cap; step += 1) {
    if (played.has(step)) continue;
    playStreakTickSfx(step - 1);
    played.add(step);
  }
}

function streakTickerDuration(streak) {
  const n = Math.max(2, Math.floor(Number(streak) || 2));
  return Math.min(STREAK_TICKER_MAX_MS, STREAK_TICKER_BASE_MS + (n - 1) * STREAK_TICKER_STEP_MS);
}

function cancelGroupFeatStreakTicker(host) {
  const run = host ? STREAK_TICKER_RUNS.get(host) : null;
  if (!run) return;
  if (run.rafId) window.cancelAnimationFrame(run.rafId);
  if (run.startTimer) window.clearTimeout(run.startTimer);
  STREAK_TICKER_RUNS.delete(host);
}

/**
 * @param {object|null|undefined} pending
 * @param {object|null|undefined} gameState
 * @param {{ streak?: number }|null|undefined} feat
 * @returns {{ base: number, streakBonus: number, combined: number }}
 */
function getPendingGroupFeatAwardCashBreakdown(pending, gameState, feat) {
  const wg = pendingGroupFeatWaveGroup(pending, gameState);
  if (wg <= 0 || !feat) return { base: 0, streakBonus: 0, combined: 0 };
  const awardBase = getGroupFeatAwardCurrency(wg);
  const streakBase = getGroupFeatStreakBonusCurrency(feat.streak);
  const base = applyCurrencyGainBonuses(awardBase, gameState);
  const streakBonus = applyCurrencyGainBonuses(streakBase, gameState);
  return { base, streakBonus, combined: base + streakBonus };
}

function playStreakAppliedSfx() {
  if (typeof window === 'undefined' || !window.AudioManager?.playSFX) return;
  window.AudioManager.playSFX('streak_applied', { maxConcurrent: 2, fallbackKey: 'collect' });
  window.AudioManager.playSFX('streak_applied_2', { maxConcurrent: 2 });
}

/** Smaller, rotated collect-style float for streak bonus cash on the group-feat banner. */
function spawnStreakBonusCashFloat(targetEl, bonusAmount) {
  const n = Math.max(0, Math.round(Number(bonusAmount) || 0));
  if (n <= 0 || !targetEl?.isConnected) return;
  const text = `+$${n.toLocaleString('en-US')}!`;
  const duration = 1.6875;
  const floatDistance = 44;
  const fontSize = 30;
  const fadeStartDelay = duration / 2;
  const fadeDuration = duration / 2;
  const strokePx = Math.max(2, Math.round(fontSize * 0.1));
  const rect = targetEl.getBoundingClientRect();
  const startX = rect.left + rect.width / 2;
  const startY = rect.top - 4;
  const el = document.createElement('div');
  el.textContent = text;
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `
    position: fixed;
    left: ${startX}px;
    top: ${startY}px;
    color: #00FF88;
    font-size: ${fontSize}px;
    font-weight: 400;
    font-family: "Luckiest Guy", Impact, sans-serif;
    line-height: 1;
    letter-spacing: 0.03em;
    -webkit-text-stroke: ${strokePx}px rgba(0, 0, 0, 0.9);
    paint-order: stroke fill;
    text-shadow: 0 2px 0 rgba(0, 0, 0, 0.55);
    pointer-events: none;
    white-space: nowrap;
    z-index: 100500;
    opacity: 1;
    transform: translate(-50%, 0) rotate(-7deg);
    transition: transform ${duration}s ease-out, opacity ${fadeDuration}s ease-out ${fadeStartDelay}s;
  `;
  document.body.appendChild(el);
  requestAnimationFrame(() => {
    el.style.transform = `translate(-50%, -${floatDistance}px) rotate(9deg)`;
    el.style.opacity = '0';
  });
  window.setTimeout(() => el.remove(), duration * 1000 + 120);
}

/**
 * After the streak ticker finishes: pulse combined cash, SFX, and float the streak bonus.
 * @param {HTMLElement|null|undefined} row
 */
function revealGroupFeatStreakCash(row) {
  if (!row?.isConnected) return;
  const cash = row.querySelector('.group-feat-cash');
  if (!cash) return;
  const combined = Math.max(0, Math.round(Number(cash.dataset.featCashCombined) || 0));
  const streakBonus = Math.max(0, Math.round(Number(cash.dataset.featCashStreakBonus) || 0));
  if (combined <= 0) return;

  playStreakAppliedSfx();
  const nextText = formatAwardCash(combined);
  if (nextText) cash.textContent = nextText;
  cash.classList.remove('group-feat-cash--streak-applied-pulse');
  void cash.offsetWidth;
  cash.classList.add('group-feat-cash--streak-applied-pulse');
  if (streakBonus > 0) spawnStreakBonusCashFloat(cash, streakBonus);
}

/**
 * Scroll the streak multiplier 0 → N (departure-board style) with ease-in-out pacing.
 * SFX fires each time the value lands on 1 … N (not on the initial 0).
 * @param {HTMLElement|null|undefined} multRoot `.group-feat-streak-mult`
 * @param {{ onComplete?: () => void }} [opts]
 */
export function runGroupFeatStreakTicker(multRoot, opts = {}) {
  if (!multRoot?.isConnected) return;
  const viewport = multRoot.querySelector('.group-feat-streak-ticker-viewport');
  const rail = multRoot.querySelector('.group-feat-streak-ticker-rail');
  if (!viewport || !rail) return;

  const streak = Math.max(2, Math.floor(Number(multRoot.dataset.streakTarget) || 2));
  const onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;
  cancelGroupFeatStreakTicker(multRoot);

  const reduced = prefersReducedModalMotion();
  const setOffset = (value) => {
    rail.style.transform = `translate3d(0, ${-value}em, 0)`;
  };

  if (reduced) {
    setOffset(streak);
    const played = new Set();
    playStreakTicksThrough(played, streak, streak);
    onComplete?.();
    return;
  }

  setOffset(0);
  const duration = streakTickerDuration(streak);
  const run = { rafId: 0, startTimer: 0, playedSteps: new Set() };
  STREAK_TICKER_RUNS.set(multRoot, run);

  const tick = (startTime) => {
    const frame = (now) => {
      if (!multRoot.isConnected) {
        cancelGroupFeatStreakTicker(multRoot);
        return;
      }
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = streakTickerEase(t);
      const display = eased * streak;
      setOffset(display);

      const step = Math.min(streak, Math.max(0, Math.floor(display + 1e-6)));
      playStreakTicksThrough(run.playedSteps, streak, step);

      if (t < 1) {
        run.rafId = window.requestAnimationFrame(frame);
      } else {
        setOffset(streak);
        playStreakTicksThrough(run.playedSteps, streak, streak);
        STREAK_TICKER_RUNS.delete(multRoot);
        onComplete?.();
      }
    };
    run.rafId = window.requestAnimationFrame(frame);
  };

  run.startTimer = window.setTimeout(() => tick(performance.now()), STREAK_TICKER_START_DELAY_MS);
}

function buildStreakMultElement(streak) {
  const mult = document.createElement('span');
  mult.className = 'group-feat-streak-mult';
  mult.dataset.streakTarget = String(streak);

  const prefix = document.createElement('span');
  prefix.className = 'group-feat-streak-mult-x';
  prefix.textContent = 'x';
  prefix.setAttribute('aria-hidden', 'true');
  mult.appendChild(prefix);

  const ticker = document.createElement('span');
  ticker.className = 'group-feat-streak-ticker';
  ticker.style.minWidth = `${String(streak).length}ch`;

  const viewport = document.createElement('span');
  viewport.className = 'group-feat-streak-ticker-viewport';

  const rail = document.createElement('span');
  rail.className = 'group-feat-streak-ticker-rail';
  for (let n = 0; n <= streak; n += 1) {
    const digit = document.createElement('span');
    digit.className = 'group-feat-streak-ticker-digit';
    digit.textContent = String(n);
    rail.appendChild(digit);
  }
  viewport.appendChild(rail);
  ticker.appendChild(viewport);
  mult.appendChild(ticker);

  mult.setAttribute('aria-label', `streak multiplier x${streak}`);
  return mult;
}

const NO_DAMAGE_EPS = 1e-4;

function maxDungeonEntranceLevel() {
  const levels = CONFIG.DUNGEON_ENTRANCE?.levels || {};
  let max = 1;
  for (const key of Object.keys(levels)) {
    const cfg = levels[key];
    const level = Math.max(1, Math.floor(Number(cfg?.level ?? key) || 1));
    if (level > max) max = level;
  }
  return max;
}

/**
 * Hunter Award flood requirement from {@link CONFIG.HUNTER_AWARD_MIN_FLOODS_BY_DUNGEON_LEVEL} for the group's dungeon level.
 * @param {number} [waveGroup]
 * @returns {number}
 */
export function getHunterMinFloodsForWaveGroup(waveGroup) {
  const wg = Math.max(1, Math.floor(Number(waveGroup) || 1));
  const cap = maxDungeonEntranceLevel();
  const level = Math.min(cap, Math.max(1, Math.floor(Number(getDungeonLevelForWaveGroup(wg)) || 1)));
  const byLevel = CONFIG.HUNTER_AWARD_MIN_FLOODS_BY_DUNGEON_LEVEL || {};
  const raw = byLevel[level] ?? byLevel[String(level)];
  const n = Math.floor(Number(raw));
  if (Number.isFinite(n) && n >= 1) return n;
  const fallback = Math.floor(Number(byLevel[cap] ?? byLevel[String(cap)]));
  return Math.max(1, Number.isFinite(fallback) ? fallback : 1);
}

export const GROUP_FEAT_REQUIREMENTS = {
  defender: 'No fire or vortex spread onto or within the grove this group. (Strikes do not count.)',
  hunter: (waveGroup) => {
    const n = getHunterMinFloodsForWaveGroup(waveGroup);
    return `Flooded ${n} or more dungeon entrance${n === 1 ? '' : 's'} this group.`;
  },
  protector: 'Every dig site in this group survived at full health.',
};

function requirementText(id, waveGroup) {
  const value = GROUP_FEAT_REQUIREMENTS[id];
  if (typeof value === 'function') return value(waveGroup);
  return value || '';
}

function floorStreak(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

function isLegacyGroupFeatJson(json) {
  return !!(json && typeof json === 'object' && json.defender == null && json.archeologist != null);
}

/**
 * @param {object|null} [json]
 * @returns {{ defender: number, hunter: number, protector: number }}
 */
export function emptyGroupFeatStreaks(json = null) {
  const src = json && typeof json === 'object' ? json : {};
  if (isLegacyGroupFeatJson(src)) {
    return {
      defender: floorStreak(src.protector),
      hunter: floorStreak(src.hunter),
      protector: floorStreak(src.archeologist),
    };
  }
  return {
    defender: floorStreak(src.defender),
    hunter: floorStreak(src.hunter),
    protector: floorStreak(src.protector),
  };
}

const GROUP_FEAT_STREAK_LOG_CAP = 40;

/**
 * Finished streaks this run, one length per break. The active streak stays on groupFeatStreaks until it breaks.
 * @param {object|null} [json]
 * @returns {{ defender: number[], hunter: number[], protector: number[] }}
 */
export function emptyGroupFeatStreakLog(json = null) {
  const src = json && typeof json === 'object' ? json : {};
  const out = { defender: [], hunter: [], protector: [] };
  for (const id of GROUP_FEAT_IDS) {
    const list = Array.isArray(src[id]) ? src[id] : [];
    out[id] = list
      .map((n) => floorStreak(n))
      .filter((n) => n > 0)
      .slice(0, GROUP_FEAT_STREAK_LOG_CAP);
  }
  return out;
}

/**
 * Remember a streak when it breaks so later reporting can see every streak, not only the run best.
 * @param {object|null|undefined} gameState
 * @param {object|null|undefined} prev
 * @param {object|null|undefined} next
 */
export function noteBrokenGroupFeatStreaks(gameState, prev, next) {
  if (!gameState) return;
  if (!gameState.groupFeatStreakLog) gameState.groupFeatStreakLog = emptyGroupFeatStreakLog();
  const before = emptyGroupFeatStreaks(prev);
  const after = emptyGroupFeatStreaks(next);
  for (const id of GROUP_FEAT_IDS) {
    if (before[id] > 0 && after[id] === 0) {
      const log = gameState.groupFeatStreakLog[id] || (gameState.groupFeatStreakLog[id] = []);
      if (log.length < GROUP_FEAT_STREAK_LOG_CAP) log.push(before[id]);
    }
  }
}

function migrateFeatEntry(feat, legacy) {
  if (!feat || typeof feat !== 'object') return null;
  let id = feat.id;
  if (id === 'archeologist') id = 'protector';
  else if (legacy && id === 'protector') id = 'defender';
  if (!GROUP_FEAT_IDS.includes(id)) return null;
  return {
    id,
    label: GROUP_FEAT_LABELS[id],
    streak: Math.max(1, floorStreak(feat.streak) || 1),
  };
}

/**
 * Wave group that `pending` rewards belong to (the group just completed, not the upcoming one).
 * @param {object|null|undefined} pending
 * @param {object|null|undefined} [gameState]
 * @returns {number}
 */
export function pendingGroupFeatWaveGroup(pending, gameState = null) {
  const fromPending = Math.max(0, Math.floor(Number(pending?.hexalonSampleWaveGroup) || 0));
  if (fromPending > 0) return fromPending;
  const feats = Array.isArray(pending?.feats) ? pending.feats : [];
  if (feats.length === 0) return 0;
  const cur = Math.max(
    0,
    Math.floor(
      Number(gameState?.wave?.currentGroup ?? gameState?.waveSystem?.currentWaveGroup) || 0,
    ),
  );
  if (cur >= 2) return cur - 1;
  return 0;
}

/**
 * Recompute dig-site protection / no-damage cash on load so pending collects use current config
 * (amounts are stored at group end, not recomputed at collect time).
 * @param {object} pending
 * @param {{ wave?: { currentGroup?: number } }|null} [gameStateHint]
 */
function remigrateDigSitePendingBonuses(pending, gameStateHint = null) {
  const list = pending?.digSiteRewards;
  if (!Array.isArray(list) || list.length === 0) return;
  const wg = pendingGroupFeatWaveGroup(pending, gameStateHint);
  if (wg <= 0) return;
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const siteType = Math.max(0, Math.floor(Number(entry.siteType) || 0));
    if (siteType <= 0) continue;
    const hadProtection =
      typeof entry.protectionBonusCurrency === 'number' && entry.protectionBonusCurrency > 0;
    if (hadProtection) {
      entry.protectionBonusCurrency = getDigSiteProtectionBonusCurrency(siteType, wg);
    }
    if (entry.reward?.type === 'currency') {
      const base = getDigSiteBaseCashReward(siteType);
      if (base > 0) entry.reward.amount = base;
    }
    const earnedNoDamage =
      (typeof entry.noDamageBonusCurrency === 'number' && entry.noDamageBonusCurrency > 0)
      || (entry.noDamageReward && typeof entry.noDamageReward === 'object')
      || Math.max(0, Math.floor(Number(entry.noDamageBonusStreak) || 0)) > 0;
    if (!earnedNoDamage) {
      entry.noDamageBonusCurrency = 0;
      entry.noDamageReward = null;
    }
    delete entry.noDamageBonusStreak;
  }
}

/**
 * Remap old Protector/Archeologist payload keys onto Defender/Hunter/Protector.
 * Backfill flat award cash for saves created before {@link getGroupFeatAwardCurrency} was stored.
 * @param {object|null} pending
 * @param {object|null} [streaksJson]
 * @param {{ currentGroup?: number }|null} [loadedWave]
 * @returns {object|null}
 */
export function migratePendingGroupRewards(pending, streaksJson = null, loadedWave = null) {
  if (!pending || typeof pending !== 'object') return pending;
  const feats = Array.isArray(pending.feats) ? pending.feats : [];
  const legacy = isLegacyGroupFeatJson(streaksJson)
    || feats.some((f) => f?.id === 'archeologist' || f?.label === 'Archeologist');
  delete pending.defenderStreakBonus;
  delete pending.hunterStreakBonus;
  delete pending.protectorStreakBonus;
  pending.feats = feats.map((f) => migrateFeatEntry(f, legacy)).filter(Boolean);
  const storedAward = Math.max(0, Math.round(Number(pending.featAwardCurrency) || 0));
  if (storedAward <= 0 && pending.feats.length > 0) {
    const waveGroup = pendingGroupFeatWaveGroup(pending, loadedWave ? { wave: loadedWave } : null);
    if (waveGroup > 0) {
      pending.featAwardCurrency = getGroupFeatAwardCurrency(waveGroup);
      if (!pending.hexalonSampleWaveGroup) pending.hexalonSampleWaveGroup = waveGroup;
    }
  }
  remigrateDigSitePendingBonuses(pending, loadedWave ? { wave: loadedWave } : null);
  return pending;
}

function waveHadNoGroveSpread(row) {
  if (!row || typeof row !== 'object') return false;
  const criteria = row.criteria;
  if (criteria && typeof criteria === 'object' && Object.prototype.hasOwnProperty.call(criteria, 'noGroveSpread')) {
    return !!criteria.noGroveSpread;
  }
  return Math.max(0, Math.floor(Number(row.stars) || 0)) >= 3;
}

function digSiteIsFullHealth(site, fireDamage) {
  const max = Math.max(1, Math.round(Number(site?.maxHealth) || 0));
  const hp = Number(site?.health);
  if (!Number.isFinite(hp) || Math.round(hp) < max) return false;
  if (Number.isFinite(fireDamage) && fireDamage > NO_DAMAGE_EPS) return false;
  return true;
}

/**
 * @param {object} gameState
 * @param {number} waveGroup
 * @param {{
 *   surviving?: Array<{ id?: string, health?: number, maxHealth?: number }>,
 *   fireDamageBySiteId?: Map<string, number>|Record<string, number>,
 *   dungeonsFlooded?: number,
 * }} [ctx]
 * @returns {{ defender: boolean, hunter: boolean, protector: boolean }}
 */
export function evaluateGroupFeats(gameState, waveGroup, ctx = {}) {
  const wg = Math.max(1, Math.floor(Number(waveGroup) || 1));
  const wavesPerGroup = Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP) || 5));
  const starRows = getWaveStarResultsForGroup(gameState, wg);
  const defender = starRows.length >= wavesPerGroup && starRows.every(waveHadNoGroveSpread);

  const floods = Math.max(
    0,
    Math.floor(Number(ctx.dungeonsFlooded ?? gameState?.wave?.dungeonsFloodedThisGroup) || 0),
  );
  const hunter = floods >= getHunterMinFloodsForWaveGroup(wg);

  const surviving = Array.isArray(ctx.surviving) ? ctx.surviving : [];
  const damageMap = ctx.fireDamageBySiteId;
  const destroyedThisGroup = (gameState?.runStats?.data?.digSiteOutcomes || []).some(
    (row) => row && row.outcome === 'destroyed' && Math.floor(Number(row.waveGroup) || 0) === wg,
  );
  let protector = surviving.length > 0 && !destroyedThisGroup;
  if (protector) {
    for (const site of surviving) {
      const raw = damageMap instanceof Map
        ? damageMap.get(site.id)
        : damageMap?.[site.id];
      const dmg = typeof raw === 'number' && !Number.isNaN(raw) ? raw : 0;
      if (!digSiteIsFullHealth(site, dmg)) {
        protector = false;
        break;
      }
    }
  }

  return { defender, hunter, protector };
}

/**
 * @param {{ defender?: number, hunter?: number, protector?: number }|null} prev
 * @param {{ defender?: boolean, hunter?: boolean, protector?: boolean }} achieved
 * @returns {{
 *   streaks: { defender: number, hunter: number, protector: number },
 *   feats: Array<{ id: string, label: string, streak: number }>, // achieved awards this group
 * }}
 */
/**
 * @param {object} gameState
 * @param {Array<{ id?: string, streak?: number }>} feats
 */
export function recordGroupFeatAwardsEarned(gameState, feats) {
  if (!gameState || !Array.isArray(feats) || feats.length === 0) return;
  noteAwardRedemptionIntroPending(gameState, feats);
  if (!gameState.groupFeatAwardCounts) gameState.groupFeatAwardCounts = emptyGroupFeatStreaks();
  if (!gameState.groupFeatAwardEarnedTotal) gameState.groupFeatAwardEarnedTotal = emptyGroupFeatStreaks();
  if (!gameState.groupFeatStreakPeaks) gameState.groupFeatStreakPeaks = emptyGroupFeatStreaks();
  for (const feat of feats) {
    let id = feat?.id;
    if (id === 'archeologist') id = 'protector';
    if (!GROUP_FEAT_IDS.includes(id)) continue;
    gameState.groupFeatAwardCounts[id] = (gameState.groupFeatAwardCounts[id] || 0) + 1;
    gameState.groupFeatAwardEarnedTotal[id] = (gameState.groupFeatAwardEarnedTotal[id] || 0) + 1;
    const streak = Math.max(1, Math.floor(Number(feat.streak) || 1));
    gameState.groupFeatStreakPeaks[id] = Math.max(gameState.groupFeatStreakPeaks[id] || 0, streak);
  }
}

/**
 * @param {object|null|undefined} gameState
 * @returns {boolean}
 */
export function hasAnyGroupFeatAwardsThisRun(gameState) {
  const counts = emptyGroupFeatStreaks(gameState?.groupFeatAwardCounts);
  const earned = emptyGroupFeatStreaks(gameState?.groupFeatAwardEarnedTotal);
  return GROUP_FEAT_IDS.some((id) => (counts[id] || 0) > 0 || (earned[id] || 0) > 0);
}

/**
 * @param {object|null|undefined} gameState
 * @param {string} id
 * @returns {boolean}
 */
export function hasGroupFeatAwardBeenEarnedThisRun(gameState, id) {
  const counts = emptyGroupFeatStreaks(gameState?.groupFeatAwardCounts);
  const earned = emptyGroupFeatStreaks(gameState?.groupFeatAwardEarnedTotal);
  const n = Math.max(counts[id] || 0, earned[id] || 0);
  return n > 0;
}

/**
 * Award tooltip (collection + Accolades) — theme icon, ribbon, two-line title row; body below.
 * @param {string} id
 * @param {object|null|undefined} gameState
 * @param {{ extraHtml?: string }} [options]
 * @returns {string}
 */
export function groupFeatAwardTooltipHtml(id, gameState, options = {}) {
  const featId = GROUP_FEAT_IDS.includes(id) ? id : 'defender';
  const label = GROUP_FEAT_LABELS[featId] || featId;
  const awardColor = getGroupFeatAwardColor(featId);
  const wg = Math.max(1, Math.floor(Number(gameState?.waveSystem?.currentWaveGroup ?? gameState?.wave?.currentGroup) || 1));
  const requirement = requirementText(featId, wg > 1 ? wg - 1 : wg);
  const per = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_AWARD_PER_WAVE_GROUP) || 0));
  const counts = emptyGroupFeatStreaks(gameState?.groupFeatAwardCounts);
  const peaks = emptyGroupFeatStreaks(gameState?.groupFeatStreakPeaks);
  const current = emptyGroupFeatStreaks(gameState?.groupFeatStreaks);
  const earned = Math.max(0, Math.floor(Number(counts[featId]) || 0));
  const peak = Math.max(0, Math.floor(Number(peaks[featId]) || 0));
  const streakNow = Math.max(0, Math.floor(Number(current[featId]) || 0));
  const esc = escapeGroupFeatTooltipText;
  const bodyParts = [
    `<div style="color:#DDDDDD;font-size:12px;line-height:1.4;">${esc(requirement)}</div>`,
    `<div style="color:#DDDDDD;font-size:12px;line-height:1.35;margin-top:6px;">Earned ${earned} time${earned === 1 ? '' : 's'} this run. Each pays wave group × $${per.toLocaleString('en-US')} at group end.</div>`,
    (() => {
      const first = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_STREAK_BONUS_FIRST_MARGINAL) || 0));
      const growth = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_STREAK_BONUS_STEP_GROWTH) || 0));
      return `<div style="color:#DDDDDD;font-size:12px;line-height:1.35;margin-top:4px;">Consecutive earns add escalating streak cash (from x2: +$${first.toLocaleString('en-US')}, each step grows +$${growth.toLocaleString('en-US')}).</div>`;
    })(),
  ];
  if (peak > 0) {
    bodyParts.push(`<div style="color:#DDDDDD;font-size:12px;line-height:1.35;margin-top:6px;">Run-best streak: x${peak}</div>`);
    if (streakNow > 0) {
      const active = streakNow >= peak
        ? 'Your current streak is active and matches your run best.'
        : `Current streak: x${streakNow} (run best is x${peak}).`;
      bodyParts.push(`<div style="color:#FF67E7;font-size:12px;line-height:1.35;margin-top:4px;">${esc(active)}</div>`);
    } else {
      bodyParts.push('<div style="color:#AAAAAA;font-size:12px;line-height:1.35;margin-top:4px;">No active streak right now.</div>');
    }
  } else if (streakNow > 0) {
    bodyParts.push(`<div style="color:#FF67E7;font-size:12px;line-height:1.35;margin-top:6px;">Current streak: x${streakNow}</div>`);
  }
  const extraHtml = options.extraHtml || '';
  const themeIconUrl = getGroupFeatThemeIconUrl(featId);
  const ribbonUrl = getGroupFeatSpriteUrl(featId);
  const labelUpper = esc(label).toUpperCase();
  return `
    <div class="game-tooltip-group-feat-award" style="max-width:320px;font-size:13px;line-height:1.4;">
      <div class="game-tooltip-group-feat-award-header">
        <img class="game-tooltip-group-feat-award-theme-icon collectible-sprite-smooth" src="${themeIconUrl}" alt="" draggable="false" />
        <img class="game-tooltip-group-feat-award-ribbon collectible-sprite-smooth" src="${ribbonUrl}" alt="" draggable="false" />
        <div class="tooltip-item-name game-tooltip-group-feat-award-title">
          <span class="game-tooltip-group-feat-award-title-line game-tooltip-group-feat-award-title-line--name" style="color:${awardColor};">${labelUpper}</span>
          <span class="game-tooltip-group-feat-award-title-line game-tooltip-group-feat-award-title-line--award">AWARDS</span>
        </div>
      </div>
      <div class="game-tooltip-group-feat-award-body">
        ${bodyParts.join('')}
        ${extraHtml}
      </div>
    </div>`;
}

/**
 * @param {string} id
 * @param {object|null|undefined} gameState
 * @returns {string}
 */
export function groupFeatAwardCollectionTooltipHtml(id, gameState) {
  return groupFeatAwardTooltipHtml(id, gameState);
}

export function applyGroupFeatStreaks(prev, achieved) {
  const prevStreaks = emptyGroupFeatStreaks(prev);
  const streaks = emptyGroupFeatStreaks();
  const feats = [];
  for (const id of GROUP_FEAT_IDS) {
    const hit = !!achieved?.[id];
    streaks[id] = hit ? prevStreaks[id] + 1 : 0;
    if (hit) {
      feats.push({
        id,
        label: GROUP_FEAT_LABELS[id] || id,
        streak: streaks[id],
      });
    }
  }
  return { streaks, feats };
}

/**
 * Sum of no-spread grove cash for every no-spread wave in this group (before XP/currency boosts).
 * @param {object} gameState
 * @param {number} waveGroup
 * @returns {number}
 */
export function getGroupNoSpreadBonusTotal(gameState, waveGroup) {
  const wg = Math.max(1, Math.floor(Number(waveGroup) || 1));
  const rows = getWaveStarResultsForGroup(gameState, wg);
  const perWave = Math.max(0, Math.round(Number(getTownNoFireSpreadBonusCurrency(wg)) || 0));
  let count = 0;
  for (const row of rows) {
    if (waveHadNoGroveSpread(row)) count += 1;
  }
  return perWave * count;
}

/**
 * Flat cash for one Defender, Hunter, or Protector award on this wave group.
 * Streaks do not multiply it.
 * @param {number} waveGroup
 * @returns {number}
 */
export function getGroupFeatAwardCurrency(waveGroup) {
  const wg = Math.max(1, Math.floor(Number(waveGroup) || 1));
  const per = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_AWARD_PER_WAVE_GROUP) || 0));
  return per * wg;
}

/**
 * Cash added when you reach this streak level (marginal step for streak ≥ 2).
 * @param {number} streak
 * @returns {number}
 */
export function getGroupFeatStreakMarginalCurrency(streak) {
  const n = Math.max(0, Math.floor(Number(streak) || 0));
  if (n < 2) return 0;
  const first = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_STREAK_BONUS_FIRST_MARGINAL) || 0));
  const growth = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_STREAK_BONUS_STEP_GROWTH) || 0));
  return first + growth * (n - 2);
}

/**
 * Total streak cash for one earned award this group (0 at x1; escalating from x2).
 * @param {number} streak
 * @returns {number}
 */
export function getGroupFeatStreakBonusCurrency(streak) {
  const n = Math.max(0, Math.floor(Number(streak) || 0));
  if (n <= 1) return 0;
  const first = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_STREAK_BONUS_FIRST_MARGINAL) || 0));
  const growth = Math.max(0, Math.round(Number(CONFIG.GROUP_FEAT_STREAK_BONUS_STEP_GROWTH) || 0));
  const steps = n - 1;
  const triangular = (n - 2) * (n - 1);
  return Math.round(steps * first + (growth / 2) * triangular);
}

/**
 * Sum streak bonuses for every award listed on pending group rewards (before currency boosts).
 * @param {object|null|undefined} pending
 * @returns {number}
 */
export function getPendingGroupFeatStreakBonusBase(pending) {
  const feats = Array.isArray(pending?.feats) ? pending.feats : [];
  let sum = 0;
  for (const feat of feats) {
    sum += getGroupFeatStreakBonusCurrency(feat?.streak);
  }
  return sum;
}

/**
 * Flat award cash per feat (before Money specialty / hero currency bonuses).
 * @param {object|null|undefined} pending
 * @param {object|null|undefined} [gameState]
 * @returns {number}
 */
export function getPendingGroupFeatAwardBase(pending, gameState = null) {
  if (!pending || typeof pending !== 'object') return 0;
  const stored = Math.max(0, Math.round(Number(pending.featAwardCurrency) || 0));
  if (stored > 0) return stored;
  const feats = Array.isArray(pending.feats) ? pending.feats : [];
  if (feats.length === 0) return 0;
  const waveGroup = pendingGroupFeatWaveGroup(pending, gameState);
  if (waveGroup <= 0) return 0;
  return getGroupFeatAwardCurrency(waveGroup);
}

/**
 * Boosted cash shown under an earned award and paid once per award on collect.
 * @param {object|null|undefined} pending
 * @param {object|null|undefined} gameState
 * @returns {number}
 */
export function getPendingGroupFeatAwardCash(pending, gameState) {
  const base = getPendingGroupFeatAwardBase(pending, gameState);
  if (base <= 0) return 0;
  return applyCurrencyGainBonuses(base, gameState);
}

/**
 * Currency shown for one earned award: flat award + streak bonus (each with currency boosts).
 * @param {object|null|undefined} pending
 * @param {object|null|undefined} gameState
 * @param {{ streak?: number }|null|undefined} feat
 * @returns {number}
 */
export function getPendingGroupFeatCombinedAwardCash(pending, gameState, feat) {
  const wg = pendingGroupFeatWaveGroup(pending, gameState);
  if (wg <= 0 || !feat) return 0;
  const awardBase = getGroupFeatAwardCurrency(wg);
  const streakBase = getGroupFeatStreakBonusCurrency(feat.streak);
  return applyCurrencyGainBonuses(awardBase, gameState) + applyCurrencyGainBonuses(streakBase, gameState);
}

function formatAwardCash(amount) {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (n <= 0) return '';
  return `$${n.toLocaleString('en-US')}`;
}

function featTooltipHtml(id, label, waveGroup, awardCash) {
  const title = `${label || GROUP_FEAT_LABELS[id] || id} Award`;
  const body = requirementText(id, waveGroup);
  const cashText = formatAwardCash(awardCash);
  const esc = (value) => String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const reward = cashText
    ? `<div style="color:#00FF88;margin-top:6px;">Pays ${esc(cashText)}</div>`
    : '';
  return `<div style="font-size:13px;line-height:1.4;max-width:260px;">`
    + `<div style="font-weight:bold;color:#FFFFFF;margin-bottom:6px;">${esc(title)}</div>`
    + `<div style="color:#DDDDDD;">${esc(body)}</div>`
    + reward
    + `</div>`;
}

function attachFeatTooltip(el, html) {
  if (!el || !html) return;
  const tooltipOf = () => el.ownerDocument?.defaultView?.gameState?.inputHandler?.tooltipSystem
    || (typeof window !== 'undefined' ? window.gameState?.inputHandler?.tooltipSystem : null);
  el.addEventListener('mouseenter', (e) => {
    tooltipOf()?.show(html, e.clientX, e.clientY);
  });
  el.addEventListener('mousemove', (e) => {
    tooltipOf()?.updateMousePosition(e.clientX, e.clientY);
  });
  el.addEventListener('mouseleave', () => {
    tooltipOf()?.hide();
  });
}

function featByIdMap(feats) {
  const legacy = Array.isArray(feats) && feats.some((f) => f?.id === 'archeologist' || f?.label === 'Archeologist');
  const map = new Map();
  if (!Array.isArray(feats)) return map;
  for (const feat of feats) {
    const row = migrateFeatEntry(feat, legacy);
    if (row) map.set(row.id, row);
  }
  return map;
}

function playGroupFeatSfx(id) {
  const key = GROUP_FEAT_SFX_KEYS[id];
  if (!key || typeof window === 'undefined' || !window.AudioManager?.playSFX) return;
  window.AudioManager.playSFX(key, { maxConcurrent: 3, fallbackKey: 'star_show_perfect' });
}

/**
 * @param {HTMLElement|null|undefined} banner
 */
export function cancelGroupFeatBannerReveal(banner) {
  const timers = banner ? FEAT_REVEAL_TIMERS.get(banner) : null;
  if (timers) timers.forEach((id) => window.clearTimeout(id));
  FEAT_REVEAL_TIMERS.delete(banner);
  banner?.querySelectorAll('.group-feat-streak-mult').forEach((el) => cancelGroupFeatStreakTicker(el));
}

/**
 * Clear any group-feat banners under `root` and cancel in-flight reveals.
 * @param {ParentNode|null|undefined} root
 */
export function removeGroupFeatBanners(root) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll('.group-feat-banner').forEach((el) => {
    cancelGroupFeatBannerReveal(el);
    el.remove();
  });
}

/**
 * Pulse in achieved feat titles (and play their SFX), staggered ~500ms apart.
 * Missed titles become visible immediately at dim opacity.
 * @param {HTMLElement|null|undefined} banner
 * @param {{ delayMs?: number }} [opts]
 */
export function revealGroupFeatBanner(banner, opts = {}) {
  if (!banner?.isConnected) return;
  cancelGroupFeatBannerReveal(banner);
  const delayMs = Math.max(0, Math.floor(Number(opts.delayMs) || 0));
  const timers = [];
  FEAT_REVEAL_TIMERS.set(banner, timers);

  const start = () => {
    if (!banner.isConnected) return;
    banner.classList.remove('is-pending');
    const hits = [...banner.querySelectorAll('.group-feat-row--hit')];
    const reduced = prefersReducedModalMotion();
    hits.forEach((row, index) => {
      const reveal = () => {
        if (!row.isConnected) return;
        row.classList.add('is-in');
        playGroupFeatSfx(row.dataset.featId);
        const mult = row.querySelector('.group-feat-streak-mult');
        if (mult) {
          runGroupFeatStreakTicker(mult, { onComplete: () => revealGroupFeatStreakCash(row) });
        }
      };
      if (reduced || index === 0) {
        reveal();
        return;
      }
      timers.push(window.setTimeout(reveal, index * GROUP_FEAT_REVEAL_STAGGER_MS));
    });
  };

  if (delayMs > 0) {
    timers.push(window.setTimeout(start, delayMs));
    return;
  }
  start();
}

/**
 * @param {Array<{ id?: string, label?: string, streak?: number }>} feats
 * @param {{ waveGroup?: number, pending?: object, gameState?: object, awardCashTooltip?: (id: string, label: string, streak: number) => string }} [opts]
 * @returns {HTMLElement}
 */
export function buildGroupFeatBanner(feats, opts = {}) {
  const byId = featByIdMap(feats);
  const waveGroup = Math.max(1, Math.floor(Number(opts.waveGroup) || 0)) || undefined;
  const pending = opts.pending;
  const gameState = opts.gameState;

  const banner = document.createElement('div');
  banner.className = 'group-feat-banner is-pending';
  const hitLabels = [];

  for (const id of GROUP_FEAT_IDS) {
    const feat = byId.get(id);
    const hit = !!feat;
    const label = feat?.label || GROUP_FEAT_LABELS[id] || id;
    const streak = hit ? Math.max(1, Math.floor(Number(feat.streak) || 1)) : 0;
    const cashBreakdown = hit && pending && gameState && feat
      ? getPendingGroupFeatAwardCashBreakdown(pending, gameState, feat)
      : { base: 0, streakBonus: 0, combined: 0 };
    const rowCash = cashBreakdown.combined;
    const cashText = formatAwardCash(streak > 1 ? cashBreakdown.base : rowCash);

    const row = document.createElement('div');
    row.className = `group-feat-row group-feat-row--${id} ${hit ? 'group-feat-row--hit' : 'group-feat-row--missed'}`;
    if (hit) row.dataset.featId = id;

    const titleRow = document.createElement('div');
    titleRow.className = 'group-feat-title-row';

    const icon = document.createElement('img');
    icon.className = 'group-feat-title-icon';
    icon.src = getGroupFeatSpriteUrl(id);
    icon.alt = '';
    icon.setAttribute('aria-hidden', 'true');
    titleRow.appendChild(icon);

    const title = document.createElement('div');
    title.className = `group-feat-title group-feat-title--${id}`;
    title.textContent = String(label);
    titleRow.appendChild(title);

    titleRow.setAttribute('tabindex', '0');
    attachFeatTooltip(titleRow, featTooltipHtml(id, label, waveGroup, 0));
    row.appendChild(titleRow);

    if (hit && (streak > 1 || rowCash > 0)) {
      const line = document.createElement('div');
      line.className = 'group-feat-streak-line';
      line.setAttribute('aria-hidden', 'true');

      if (streak > 1) {
        const cluster = document.createElement('span');
        cluster.className = 'group-feat-streak-cluster';

        const flourish = document.createElement('span');
        flourish.className = 'group-feat-streaking';
        flourish.textContent = 'streaking!';
        cluster.appendChild(flourish);

        cluster.appendChild(buildStreakMultElement(streak));

        line.appendChild(cluster);
      }

      if (cashText) {
        const cash = document.createElement('span');
        cash.className = 'group-feat-cash';
        if (streak > 1) {
          cash.dataset.featCashCombined = String(cashBreakdown.combined);
          cash.dataset.featCashStreakBonus = String(cashBreakdown.streakBonus);
        }
        cash.textContent = cashText;
        cash.setAttribute('tabindex', '0');
        if (typeof opts.awardCashTooltip === 'function') {
          attachFeatTooltip(cash, opts.awardCashTooltip(id, label, streak));
        }
        line.appendChild(cash);
      }

      row.appendChild(line);
    }

    if (hit && streak > 1) {
      const combinedLabel = formatAwardCash(rowCash);
      hitLabels.push(combinedLabel ? `${label} x${streak} ${combinedLabel}` : `${label} x${streak}`);
    } else if (hit) {
      hitLabels.push(cashText ? `${label} ${cashText}` : label);
    }

    banner.appendChild(row);
  }

  if (hitLabels.length > 0) {
    banner.setAttribute('aria-label', hitLabels.join(', '));
  } else {
    banner.setAttribute('aria-label', 'No group awards this wave group');
  }

  return banner;
}
