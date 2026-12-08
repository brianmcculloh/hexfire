// Global daily, weekly, and campaign leaderboards.
// Local cache is display-only. The live host is used whenever this page is not served from it
// (localhost, file://, and the Steam build).

import { CONFIG } from '../config.js';
import { sumStarsEarned } from '../systems/starSystem.js';
import { setLocalStorageItemWithRetry, HEXFIRE_STORAGE_KEYS } from './localStorageQuota.js';
import { getPlayerIdentity, sanitizeDisplayName, getOrCreatePlayerId } from './platform.js';
import { getPreviousUtcWeekKey, getUtcDateKey, getUtcWeekKey } from './rng.js';

const CACHE_DAILY_KEY = 'hexfire_leaderboard_cache_daily';
const CACHE_WEEKLY_KEY = 'hexfire_leaderboard_cache_weekly';
const CACHE_ALLTIME_KEY = 'hexfire_leaderboard_cache_alltime';
const PENDING_SUBMIT_KEY = 'hexfire_leaderboard_pending_submit';
const FRIEND_CODE_KEY = 'hexfire_friend_code';
const RIVALS_KEY = 'hexfire_rivals';
const MAX_ENTRIES = 100;
const MAX_SCORE = 50000000;
const MAX_RIVALS = 20;

const LIVE_LEADERBOARD_API_URL = 'https://spewnicorn.com/hexfire/api/leaderboard.php';

function pageIsLiveHost() {
  if (typeof location === 'undefined') return false;
  const host = String(location.hostname || '').toLowerCase();
  return host === 'spewnicorn.com' || host === 'www.spewnicorn.com';
}

function apiUrl() {
  const raw = String(CONFIG.LEADERBOARD_API_URL ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (typeof location !== 'undefined') {
    const override = new URLSearchParams(location.search).get('leaderboardApi');
    if (override === 'local') return raw;
  }
  if (!pageIsLiveHost()) return LIVE_LEADERBOARD_API_URL;
  return raw;
}

function contentVersion() {
  return String(CONFIG.CONTENT_VERSION ?? '1');
}

function yesterdayUtcDateKey() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return getUtcDateKey(d);
}

function cacheKeyFor(board, dateKey) {
  if (board === 'alltime') return CACHE_ALLTIME_KEY;
  if (board === 'weekly') return `${CACHE_WEEKLY_KEY}_${dateKey || getUtcWeekKey()}`;
  return `${CACHE_DAILY_KEY}_${dateKey || getUtcDateKey()}`;
}

function readCache(board, dateKey) {
  try {
    const raw = localStorage.getItem(cacheKeyFor(board, dateKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.entries)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(board, dateKey, payload) {
  try {
    setLocalStorageItemWithRetry(cacheKeyFor(board, dateKey), JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

function normalizeStanding(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const score = Math.floor(Number(raw.score) || 0);
  if (score < 0) return null;
  return {
    rank: Math.max(1, Math.floor(Number(raw.rank) || 1)),
    score,
    wave: Math.max(0, Math.floor(Number(raw.wave) || 0)),
    waveGroup: Math.max(0, Math.floor(Number(raw.waveGroup) || 0)),
    name: raw.name ? sanitizeDisplayName(raw.name, 'Player') : '',
  };
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const score = Math.floor(Number(raw.score) || 0);
  if (score < 0) return null;
  return {
    playerId: raw.playerId ? String(raw.playerId) : '',
    name: sanitizeDisplayName(raw.name, 'Player'),
    score,
    wave: Math.max(0, Math.floor(Number(raw.wave) || 0)),
    waveGroup: Math.max(0, Math.floor(Number(raw.waveGroup) || 0)),
    stars: Math.max(0, Math.floor(Number(raw.stars) || 0)),
    platform: raw.platform === 'steam' ? 'steam' : 'web',
    metaWaveGroup: Math.max(0, Math.floor(Number(raw.metaWaveGroup) || 0)),
    timestamp: Number(raw.timestamp) || Date.now(),
    mode: raw.mode === 'daily' || raw.mode === 'weekly' ? raw.mode : (raw.mode || ''),
    rank: Math.max(0, Math.floor(Number(raw.rank) || 0)),
    friendCode: raw.friendCode ? String(raw.friendCode) : '',
  };
}

function rememberFriendCode(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return '';
  try {
    localStorage.setItem(FRIEND_CODE_KEY, clean);
  } catch {
    /* ignore */
  }
  return clean;
}

export function getCachedFriendCode() {
  try {
    return String(localStorage.getItem(FRIEND_CODE_KEY) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function getRivalList() {
  try {
    const raw = localStorage.getItem(RIVALS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((row) => ({
        playerId: row?.playerId ? String(row.playerId) : '',
        name: sanitizeDisplayName(row?.name, 'Player'),
        friendCode: String(row?.friendCode || '').trim().toUpperCase(),
      }))
      .filter((row) => row.playerId)
      .slice(0, MAX_RIVALS);
  } catch {
    return [];
  }
}

function writeRivals(list) {
  try {
    setLocalStorageItemWithRetry(RIVALS_KEY, JSON.stringify(list.slice(0, MAX_RIVALS)));
  } catch {
    /* ignore */
  }
}

export function addRival(player) {
  if (!player?.playerId) return getRivalList();
  const next = getRivalList().filter((row) => row.playerId !== player.playerId);
  next.unshift({
    playerId: String(player.playerId),
    name: sanitizeDisplayName(player.name, 'Player'),
    friendCode: String(player.friendCode || '').trim().toUpperCase(),
  });
  writeRivals(next);
  return next;
}

export function removeRival(playerId) {
  const next = getRivalList().filter((row) => row.playerId !== playerId);
  writeRivals(next);
  return next;
}

async function apiGet(params) {
  const base = apiUrl();
  if (!base) {
    const err = new Error('Leaderboard API is not configured.');
    err.code = 'NO_API';
    throw err;
  }
  const url = new URL(base, window.location.href);
  Object.entries(params).forEach(([k, v]) => {
    if (v != null && v !== '') url.searchParams.set(k, String(v));
  });
  const res = await fetch(url.toString(), { method: 'GET', cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || `Leaderboard request failed (${res.status})`);
    err.code = json.code || 'HTTP';
    throw err;
  }
  return json;
}

async function apiPost(body) {
  const base = apiUrl();
  if (!base) {
    const err = new Error('Leaderboard API is not configured.');
    err.code = 'NO_API';
    throw err;
  }
  const url = new URL(base, window.location.href);
  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || `Leaderboard submit failed (${res.status})`);
    err.code = json.code || 'HTTP';
    err.status = res.status;
    err.body = json;
    throw err;
  }
  if (json.friendCode) rememberFriendCode(json.friendCode);
  return json;
}

/**
 * @param {'daily'|'weekly'|'alltime'} board
 * @param {string} [dateKey] UTC date (daily) or ISO week (weekly)
 */
export async function fetchLeaderboard(board, dateKey) {
  const kind = board === 'alltime' ? 'alltime' : board === 'weekly' ? 'weekly' : 'daily';
  const key = dateKey || (kind === 'weekly' ? getUtcWeekKey() : getUtcDateKey());
  const params = {
    board: kind,
    contentVersion: contentVersion(),
    playerId: getOrCreatePlayerId(),
  };
  if (kind === 'weekly') params.week = key;
  else if (kind === 'daily') params.date = key;
  const json = await apiGet(params);
  if (json.friendCode) rememberFriendCode(json.friendCode);
  const entries = Array.isArray(json.entries)
    ? json.entries.map(normalizeEntry).filter(Boolean).slice(0, MAX_ENTRIES)
    : [];
  const payload = {
    board: kind,
    date: json.date || (kind === 'daily' ? key : ''),
    week: json.week || (kind === 'weekly' ? key : ''),
    seed: json.seed ?? null,
    contentVersion: json.contentVersion || contentVersion(),
    entries,
    you: normalizeStanding(json.you),
    friendCode: json.friendCode ? String(json.friendCode) : getCachedFriendCode(),
    fetchedAt: Date.now(),
  };
  writeCache(kind, kind === 'weekly' ? payload.week : payload.date, payload);
  return payload;
}

export async function registerPlayer(displayName) {
  const identity = getPlayerIdentity({ displayName });
  try {
    const json = await apiPost({
      action: 'hello',
      playerId: identity.id,
      name: sanitizeDisplayName(identity.name),
    });
    return { ok: true, friendCode: json.friendCode || getCachedFriendCode(), name: json.name || identity.name };
  } catch (err) {
    return { ok: false, friendCode: getCachedFriendCode(), error: err?.message || 'register failed' };
  }
}

export async function lookupFriendCode(code) {
  const json = await apiGet({
    lookup: String(code || '').trim(),
    contentVersion: contentVersion(),
  });
  return json.player || null;
}

export async function fetchRivalStandings() {
  const rivals = getRivalList();
  if (!rivals.length) return { players: [] };
  const json = await apiGet({
    standings: '1',
    ids: rivals.map((row) => row.playerId).join(','),
    contentVersion: contentVersion(),
  });
  const byId = new Map((json.players || []).map((player) => [player.playerId, player]));
  return {
    players: rivals.map((rival) => {
      const live = byId.get(rival.playerId) || {};
      return {
        playerId: rival.playerId,
        name: sanitizeDisplayName(live.name || rival.name, 'Player'),
        friendCode: live.friendCode || rival.friendCode || '',
        daily: normalizeStanding(live.daily),
        weekly: normalizeStanding(live.weekly),
        alltime: normalizeStanding(live.alltime),
      };
    }),
  };
}

export function getCachedLeaderboard(board, dateKey) {
  return readCache(board, dateKey);
}

export function formatLeaderboardDate(timestamp) {
  try {
    return new Date(timestamp).toLocaleString(undefined, {
      month: 'numeric',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function buildSubmitBody(gameState, displayName) {
  const identity = getPlayerIdentity({ displayName });
  const score = Math.max(0, Math.floor(Number(gameState?.player?.score) || 0));
  const wave = Math.max(1, Math.floor(Number(gameState?.wave?.number) || 1));
  const waveGroup = Math.max(
    1,
    Math.floor(Number(gameState?.wave?.currentGroup || gameState?.waveSystem?.currentWaveGroup) || 1)
  );
  const stars = Math.max(0, Math.floor(sumStarsEarned(gameState?.runStats?.data?.starsByWave) || 0));
  const metaWaveGroup = Math.max(
    0,
    Math.floor(Number(gameState?.meta?.progression?.bestCompletedWaveGroup) || 0)
  );
  const rng = gameState?.rng || {};
  const mode = rng.mode === 'daily' || rng.mode === 'weekly' ? rng.mode : 'campaign';
  const body = {
    date: rng.dailyDateKey || getUtcDateKey(),
    weeklyKey: rng.weeklyKey || getUtcWeekKey(),
    seed: rng.runSeed ?? null,
    contentVersion: rng.contentVersion || contentVersion(),
    playerId: identity.id,
    name: sanitizeDisplayName(identity.name),
    score,
    wave,
    waveGroup,
    stars,
    platform: identity.platform,
    metaWaveGroup,
    mode,
    ruleset: rng.ruleset || '',
    runId: gameState?.runStats?.data?.runId || '',
  };
  if (CONFIG.DEBUG_MODE || gameState?.runStats?.data?.debugModeUsed) {
    body.debug = true;
  }
  return body;
}

export function getLeaderboardSubmitSkipReason(gameState) {
  if (!gameState) return 'no-state';
  if (gameState.tutorialMode) return 'tutorial';
  if (gameState.wave?.isScenario) return 'scenario';
  if (CONFIG.DEBUG_MODE) return 'debug-mode';
  if (gameState.runStats?.data?.debugModeUsed) return 'debug-used';
  const score = Math.floor(Number(gameState.player?.score) || 0);
  if (score < 0 || score > MAX_SCORE) return 'invalid-score';
  return '';
}

export function canSubmitLeaderboardScore(gameState) {
  return !getLeaderboardSubmitSkipReason(gameState);
}

function challengeStillOpen(gameState) {
  const rng = gameState?.rng;
  if (rng?.mode === 'daily') {
    const key = rng.dailyDateKey;
    return key === getUtcDateKey() || key === yesterdayUtcDateKey();
  }
  if (rng?.mode === 'weekly') {
    const key = rng.weeklyKey;
    return key === getUtcWeekKey() || key === getPreviousUtcWeekKey();
  }
  return true;
}

function storePending(body) {
  try {
    setLocalStorageItemWithRetry(PENDING_SUBMIT_KEY, JSON.stringify(body));
  } catch {
    /* ignore */
  }
}

function takePending() {
  try {
    const raw = localStorage.getItem(PENDING_SUBMIT_KEY);
    if (!raw) return null;
    localStorage.removeItem(PENDING_SUBMIT_KEY);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Submit a finished run to the board that matches its mode.
 * @returns {Promise<{ ok: boolean, skipped?: string, result?: object, error?: string }>}
 */
export async function submitRunScore(gameState, displayName) {
  if (!canSubmitLeaderboardScore(gameState)) {
    return { ok: false, skipped: getLeaderboardSubmitSkipReason(gameState) || 'ineligible' };
  }
  if (!challengeStillOpen(gameState)) {
    return { ok: false, skipped: 'expired' };
  }
  const body = buildSubmitBody(gameState, displayName);
  if (!apiUrl()) {
    storePending(body);
    return { ok: false, skipped: 'no_api' };
  }
  try {
    const result = await apiPost(body);
    return { ok: true, result };
  } catch (err) {
    const permanent = err?.status >= 400 && err?.status < 500 && err?.status !== 429;
    if (!permanent) storePending(body);
    return {
      ok: false,
      skipped: permanent ? 'rejected' : undefined,
      error: err?.message || 'submit failed',
    };
  }
}

export function describeLeaderboardResult(result, gameState) {
  if (!result || result.pending) return 'Posting score…';
  const skipped = result.skipped;
  if (skipped === 'debug-mode' || skipped === 'debug-used') return 'Debug runs are not posted.';
  if (skipped === 'tutorial' || skipped === 'scenario' || skipped === 'ineligible' || skipped === 'no-state') return '';
  if (skipped === 'expired') {
    return gameState?.rng?.mode === 'weekly'
      ? 'This weekly challenge closed before the run finished, so it was not posted.'
      : 'This daily challenge closed before the run finished, so it was not posted.';
  }
  if (!result.ok) {
    if (result.skipped === 'rejected') return result.error || 'This run was not accepted.';
    return 'Could not reach the leaderboard. This score will retry on next launch.';
  }
  const payload = result.result || {};
  const mode = gameState?.rng?.mode === 'daily' || gameState?.rng?.mode === 'weekly'
    ? gameState.rng.mode
    : 'campaign';
  const rank = mode === 'daily' ? payload.rankDaily : mode === 'weekly' ? payload.rankWeekly : payload.rankAlltime;
  const accepted = mode === 'daily' ? payload.acceptedDaily : mode === 'weekly' ? payload.acceptedWeekly : payload.acceptedAlltime;
  const boardName = mode === 'daily' ? "today's board" : mode === 'weekly' ? "this week's board" : 'the campaign board';
  if (payload.duplicate) return `This run is already on ${boardName}.`;
  if (accepted && rank) return `Posted to ${boardName} at #${rank}.`;
  if (accepted) return `Posted to ${boardName}.`;
  if (rank) return `Your better run is already #${rank} on ${boardName}.`;
  return `This run did not beat your score on ${boardName}.`;
}

export async function flushPendingLeaderboardSubmit() {
  const pending = takePending();
  if (!pending || !apiUrl()) {
    if (pending) storePending(pending);
    return;
  }
  try {
    await apiPost(pending);
  } catch (err) {
    const permanent = err?.status >= 400 && err?.status < 500 && err?.status !== 429;
    if (!permanent) storePending(pending);
  }
}

/** @deprecated local-only; kept so quota cleanup still compiles. */
export function addScoreToLeaderboard() {}

export function getLeaderboard() {
  const cached = readCache('alltime');
  return cached?.entries || [];
}

export function clearLeaderboard() {
  try {
    localStorage.removeItem(CACHE_ALLTIME_KEY);
    localStorage.removeItem(PENDING_SUBMIT_KEY);
    if (HEXFIRE_STORAGE_KEYS?.leaderboard) {
      localStorage.removeItem(HEXFIRE_STORAGE_KEYS.leaderboard);
    }
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_DAILY_KEY) || k.startsWith(CACHE_WEEKLY_KEY))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

export async function resetAllLeaderboards() {
  clearLeaderboard();
  const json = await apiPost({
    action: 'reset',
    resetKey: String(CONFIG.LEADERBOARD_RESET_KEY || ''),
  });
  clearLeaderboard();
  return json;
}
