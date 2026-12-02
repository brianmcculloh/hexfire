/**
 * Defer full-screen / pause takeover UIs until map-wide E.M.P. presentation finishes
 * (countdown, shockwave rings, trailing arc FX).
 */

import { CONFIG } from '../config.js';

const POLL_MS = 40;

/** @type {Set<ReturnType<typeof setTimeout>>} */
const trackedTimers = new Set();

let pendingDeferCount = 0;

function trackTimeout(fn, ms) {
  const id = setTimeout(() => {
    trackedTimers.delete(id);
    fn();
  }, ms);
  trackedTimers.add(id);
  return id;
}

function defaultPostDelayMs() {
  const sec = Number(CONFIG.MAP_PRESENTATION_POST_DELAY_SEC);
  return Number.isFinite(sec) && sec > 0 ? sec * 1000 : 1000;
}

/**
 * @param {import('../systems/empSystem.js').EmpSystem | null | undefined} empSystem
 * @returns {boolean}
 */
export function isEmpSimulationActive(empSystem) {
  if (!empSystem) return false;
  if (empSystem.explodingEmps?.size > 0) return true;
  if (empSystem.pendingRingJobs?.length > 0) return true;
  return false;
}

/**
 * @param {object | null | undefined} renderer
 * @returns {boolean}
 */
export function isEmpRendererFxActive(renderer) {
  if (!renderer) return false;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const arcs = renderer.empExtinguishArcs;
  if (arcs?.length) {
    for (let i = 0; i < arcs.length; i++) {
      const arc = arcs[i];
      if (now - arc.startMs < arc.duration) return true;
    }
  }
  const rings = renderer.empShockwaveRings;
  if (rings?.length) {
    for (let i = 0; i < rings.length; i++) {
      const fx = rings[i];
      if (now - fx.startMs < fx.duration) return true;
    }
  }
  return false;
}

/**
 * @param {object | null | undefined} gameState
 * @returns {boolean}
 */
export function isMapPresentationActive(gameState) {
  if (!gameState) return false;
  const emp = gameState.empSystem;
  if (isEmpSimulationActive(emp)) return true;
  return isEmpRendererFxActive(gameState.renderer);
}

/**
 * @returns {boolean}
 */
export function isMapPresentationDeferPending() {
  return pendingDeferCount > 0;
}

/** Drop pending presentation waits (run abandon / rewind). Does not invoke queued callbacks. */
export function cancelMapPresentationDefers() {
  trackedTimers.forEach((id) => clearTimeout(id));
  trackedTimers.clear();
  pendingDeferCount = 0;
}

/** Cancel global defers and any in-flight level-up modal hold. */
export function resetMapPresentationUiWaits(gameState) {
  cancelMapPresentationDefers();
  gameState?.progressionSystem?.cancelLevelUpPresentationDefer?.();
}

/**
 * Run `callback` once the E.M.P. presentation is idle, then after optional post beat.
 * If nothing is presenting, runs `callback` immediately (no post beat).
 * @param {object | null | undefined} gameState
 * @param {() => void} callback
 * @param {{ postDelayMs?: number }} [options]
 */
export function deferAfterMapPresentation(gameState, callback, options = {}) {
  if (typeof callback !== 'function') return;

  const postDelayMs =
    options.postDelayMs != null && Number.isFinite(options.postDelayMs)
      ? Math.max(0, options.postDelayMs)
      : defaultPostDelayMs();

  const finish = () => {
    pendingDeferCount = Math.max(0, pendingDeferCount - 1);
    callback();
  };

  if (!isMapPresentationActive(gameState)) {
    callback();
    return;
  }

  pendingDeferCount++;

  const tryAfterPresentation = () => {
    if (isMapPresentationActive(gameState)) {
      trackTimeout(tryAfterPresentation, POLL_MS);
      return;
    }
    if (postDelayMs > 0) {
      trackTimeout(finish, postDelayMs);
    } else {
      finish();
    }
  };

  tryAfterPresentation();
}