// What this player has already seen in the bestiary. Unlocks are permanent.

import { CONFIG } from '../config.js';
import { setLocalStorageItemWithRetry } from './localStorageQuota.js';

const STORAGE_KEY = 'hexfire_bestiary_seen_v1';
const RUN_HISTORY_KEY = 'hexfire_run_stats_history_v1';
const WAVES_PER_GROUP = Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);

/**
 * @typedef {Object} BestiaryProgress
 * @property {number} reachedGroup Furthest wave group started.
 * @property {number} reachedWave Wave within that group (1–5).
 * @property {number} completedGroup Furthest wave group finished.
 * @property {Set<string>} speeches Exact lines that have been on screen.
 */

/** @type {BestiaryProgress | null} */
let cache = null;
let saveQueued = false;

function emptyProgress() {
  return {
    reachedGroup: 0,
    reachedWave: 0,
    completedGroup: 0,
    speeches: new Set(),
  };
}

function load() {
  if (cache) return cache;
  cache = emptyProgress();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cache;
    const parsed = JSON.parse(raw);
    cache.reachedGroup = Math.max(0, Math.floor(Number(parsed?.reachedGroup) || 0));
    cache.reachedWave = Math.max(0, Math.min(WAVES_PER_GROUP, Math.floor(Number(parsed?.reachedWave) || 0)));
    cache.completedGroup = Math.max(0, Math.floor(Number(parsed?.completedGroup) || 0));
    const lines = Array.isArray(parsed?.speeches) ? parsed.speeches : [];
    for (const line of lines) {
      if (typeof line === 'string' && line.trim()) cache.speeches.add(line.trim());
    }
  } catch {
    cache = emptyProgress();
  }
  return cache;
}

function persist() {
  const progress = load();
  const payload = JSON.stringify({
    reachedGroup: progress.reachedGroup,
    reachedWave: progress.reachedWave,
    completedGroup: progress.completedGroup,
    speeches: [...progress.speeches],
  });
  try {
    setLocalStorageItemWithRetry(STORAGE_KEY, payload, { protectKeys: [STORAGE_KEY] });
  } catch {
    // Private mode or a full disk. The in-memory set still covers this session.
  }
}

function scheduleSave() {
  if (saveQueued) return;
  saveQueued = true;
  queueMicrotask(() => {
    saveQueued = false;
    persist();
  });
}

function recordingAllowed() {
  const gs = typeof window !== 'undefined' ? window.gameState : null;
  if (!gs) return true;
  if (gs.tutorialMode) return false;
  if (gs.wave?.isScenario || gs.scenarioMode) return false;
  return true;
}

/**
 * @param {number} group
 * @param {number} wave
 * @param {number} otherGroup
 * @param {number} otherWave
 * @returns {boolean}
 */
function isAtLeast(group, wave, otherGroup, otherWave) {
  if (group > otherGroup) return true;
  if (group < otherGroup) return false;
  return wave >= otherWave;
}

/**
 * @param {number} group
 * @param {number} wave
 * @returns {boolean}
 */
function bumpReached(group, wave) {
  const g = Math.floor(Number(group) || 0);
  const w = Math.floor(Number(wave) || 0);
  if (g < 1 || w < 1) return false;
  const progress = load();
  const clamped = Math.min(WAVES_PER_GROUP, w);
  if (isAtLeast(progress.reachedGroup, progress.reachedWave, g, clamped)) return false;
  progress.reachedGroup = g;
  progress.reachedWave = clamped;
  return true;
}

/**
 * @param {number} group
 * @returns {boolean}
 */
function bumpCompleted(group) {
  const g = Math.floor(Number(group) || 0);
  if (g < 1) return false;
  const progress = load();
  let changed = false;
  if (g > progress.completedGroup) {
    progress.completedGroup = g;
    changed = true;
  }
  if (bumpReached(g, WAVES_PER_GROUP)) changed = true;
  return changed;
}

/**
 * @param {unknown} text
 * @returns {boolean}
 */
function rememberSpeech(text) {
  if (typeof text !== 'string') return false;
  const html = text.trim();
  if (!html) return false;
  const progress = load();
  if (progress.speeches.has(html)) return false;
  progress.speeches.add(html);
  return true;
}

/**
 * @param {number} group
 * @param {number} wave
 */
export function noteBestiaryReached(group, wave) {
  if (!recordingAllowed()) return;
  if (bumpReached(group, wave)) scheduleSave();
}

/**
 * @param {number} group
 */
export function noteBestiaryGroupCompleted(group) {
  if (!recordingAllowed()) return;
  if (bumpCompleted(group)) scheduleSave();
}

/**
 * Remember one line the moment it is shown. Later runs keep it readable.
 * @param {unknown} text
 */
export function noteBestiarySpeech(text) {
  if (!recordingAllowed()) return;
  if (rememberSpeech(text)) scheduleSave();
}

/**
 * @param {number} absoluteWave
 * @param {number} group
 * @returns {{ group: number, wave: number } | null}
 */
function readRunHistory() {
  try {
    const raw = localStorage.getItem(RUN_HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function historyWave(absoluteWave, group) {
  const g = Math.floor(Number(group) || 0);
  if (g < 1) return null;
  const n = Math.floor(Number(absoluteWave) || 0);
  if (n < 1) return { group: g, wave: 1 };
  const inGroup = n - (g - 1) * WAVES_PER_GROUP;
  if (inGroup >= 1 && inGroup <= WAVES_PER_GROUP) return { group: g, wave: inGroup };
  const derivedGroup = Math.floor((n - 1) / WAVES_PER_GROUP) + 1;
  const derivedWave = ((n - 1) % WAVES_PER_GROUP) + 1;
  return { group: derivedGroup, wave: derivedWave };
}

/**
 * The boot state sits in placement on wave 1 before any run exists.
 * That shell is not progress. A run counts once the player has started or loaded one.
 * @param {object | null | undefined} gs
 * @returns {boolean}
 */
function liveRunCountsAsProgress(gs) {
  if (!gs || gs.tutorialMode || gs.gameOver || gs.wave?.isScenario || gs.scenarioMode) return false;
  if (typeof document !== 'undefined' && document.body?.classList.contains('game-not-started')) return false;
  return !!(gs.wave?.isPlacementPhase || gs.wave?.isActive);
}

/**
 * Fold the furthest career progress into the permanent unlock record.
 * A new run never shrinks this. The pre-run menu shell is ignored.
 * @param {object | null | undefined} [gameState]
 * @returns {BestiaryProgress}
 */
export function prepareBestiaryProgress(gameState) {
  const progress = load();
  const gs = gameState || (typeof window !== 'undefined' ? window.gameState : null);
  let changed = false;
  const completed = Math.max(0, Math.floor(Number(gs?.meta?.progression?.bestCompletedWaveGroup) || 0));
  if (completed > 0 && bumpCompleted(completed)) changed = true;

  if (liveRunCountsAsProgress(gs)) {
    if (bumpReached(gs.waveSystem?.currentWaveGroup, gs.waveSystem?.waveInGroup)) changed = true;
  }

  for (const entry of readRunHistory()) {
    const summary = entry?.summary || {};
    const spot = historyWave(summary.finalWave, summary.finalWaveGroup);
    if (spot && bumpReached(spot.group, spot.wave)) changed = true;
    const groupsDone = Math.max(0, Math.floor(Number(summary.waveGroupsCompleted) || 0));
    if (groupsDone > 0 && bumpCompleted(groupsDone)) changed = true;
  }
  if (changed) scheduleSave();
  return load();
}

/**
 * @param {number[]} groups
 * @param {BestiaryProgress} progress
 * @returns {boolean}
 */
export function isBestiaryHeroUnlocked(groups, progress) {
  return groups.some((group) => isAtLeast(progress.reachedGroup, progress.reachedWave, group, 1));
}

/**
 * @param {number[]} groups
 * @param {BestiaryProgress} progress
 * @returns {boolean}
 */
export function isBestiaryBossUnlocked(groups, progress) {
  return groups.some((group) => isAtLeast(
    progress.reachedGroup,
    progress.reachedWave,
    group,
    WAVES_PER_GROUP
  ));
}

/**
 * @param {{ html: string, group: number, wave: number | null, kind: string }} entry
 * @param {BestiaryProgress} progress
 * @returns {boolean}
 */
export function isBestiarySpeechUnlocked(entry, progress) {
  const html = typeof entry?.html === 'string' ? entry.html.trim() : '';
  if (html && progress.speeches.has(html)) return true;
  const group = Math.floor(Number(entry?.group) || 0);
  if (group < 1) return false;
  // Once the next character is visible, every line from this group is open.
  // Dialogue is linear, so a finished group cannot leave an earlier reply hidden.
  if (progress.completedGroup >= group || progress.reachedGroup > group) return true;
  if (entry?.kind === 'boss-defeat') return false;
  if (entry?.kind === 'wave-complete') {
    const wave = Math.floor(Number(entry.wave) || 0);
    if (wave < 1) return false;
    // The reply plays at the end of this wave, before the next wave's placement.
    return isAtLeast(progress.reachedGroup, progress.reachedWave, group, wave + 1);
  }
  if (entry?.kind === 'story' || entry?.kind === 'boss-intro' || entry?.kind === 'boss-wave') {
    const wave = Math.floor(Number(entry.wave) || 0);
    if (wave < 1) return false;
    return isAtLeast(progress.reachedGroup, progress.reachedWave, group, wave);
  }
  return false;
}
