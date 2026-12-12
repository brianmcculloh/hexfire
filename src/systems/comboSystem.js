// Combo System — contiguous fire extinguishes + timed vortex extinguish chains

import {
  CONFIG,
  getComboTierForHexCount,
  getComboXpForWaveGroup,
  getVortexComboXpForWaveGroup,
  getComboDisplayText,
  getVortexComboTierForCount,
  getVortexComboDisplayText,
} from '../config.js';
import { getNeighbors, hexKey } from '../utils/hexMath.js';
import { noteFireComboMoment, noteVortexComboMoment } from '../utils/runMoments.js';
import { prewarmComboFlourishes } from '../utils/comboFloatFx.js';

/**
 * @param {Array<{ q: number, r: number }>} hexes
 * @returns {Array<Array<{ q: number, r: number }>>}
 */
function findContiguousComponents(hexes) {
  if (!hexes.length) return [];

  const keySet = new Set(hexes.map((h) => hexKey(h.q, h.r)));
  const components = [];
  const visited = new Set();

  for (const start of hexes) {
    const startKey = hexKey(start.q, start.r);
    if (visited.has(startKey)) continue;

    const component = [];
    const queue = [start];
    visited.add(startKey);

    while (queue.length > 0) {
      const current = queue.pop();
      component.push(current);

      for (const neighbor of getNeighbors(current.q, current.r)) {
        const nKey = hexKey(neighbor.q, neighbor.r);
        if (!keySet.has(nKey) || visited.has(nKey)) continue;
        visited.add(nKey);
        queue.push(neighbor);
      }
    }

    components.push(component);
  }

  return components;
}

/**
 * @param {Array<{ q: number, r: number }>} hexes
 * @returns {{ q: number, r: number }}
 */
function getComponentCenter(hexes) {
  let sumQ = 0;
  let sumR = 0;
  for (let i = 0; i < hexes.length; i++) {
    sumQ += hexes[i].q;
    sumR += hexes[i].r;
  }
  return { q: sumQ / hexes.length, r: sumR / hexes.length };
}

/** 0 for the weakest tier, 1 for the strongest (tier lists are ordered strongest first). */
function tierRank(tiers, tier) {
  const idx = Array.isArray(tiers) ? tiers.findIndex((t) => t.id === tier.id) : -1;
  if (idx < 0 || tiers.length < 2) return 0.5;
  return 1 - idx / (tiers.length - 1);
}

/** 0–1 presentation strength shared by the combo flourish text and the map burst. */
function fireComboPower(tier) {
  return 0.3 + 0.7 * tierRank(CONFIG.COMBO_TIERS, tier);
}

function vortexComboPower(tier) {
  return 0.15 + 0.85 * tierRank(CONFIG.VORTEX_COMBO_TIERS, tier);
}

export class ComboSystem {
  constructor(gameState) {
    this.gameState = gameState;
    /** @type {Array<{ q: number, r: number, time: number }>} */
    this.pending = [];
    this.lastEventTime = 0;
    this.batchStartTime = 0;

    /** @type {Array<{ q: number, r: number, time: number }>} */
    this.vortexPending = [];
    this.vortexLastEventTime = 0;
    /** performance.now() bound — fires/XP before vortex extinguishs settle must not open the modal. */
    this._vortexResolutionHoldUntil = 0;

    prewarmComboFlourishes([
      ...(CONFIG.COMBO_TIERS || []).map((tier) => ({
        text: getComboDisplayText(tier, tier.minHexes),
        color: tier.color,
        power: fireComboPower(tier),
      })),
      ...(CONFIG.VORTEX_COMBO_TIERS || []).map((tier) => ({
        text: getVortexComboDisplayText(tier, tier.minCount),
        color: tier.color,
        power: vortexComboPower(tier),
      })),
    ]);
  }

  /**
   * Bomb/tower water can extinguish fires (sync XP) before vortex HP resolves (next regrowth tick).
   * Keep level-up presentation paused until the vortex combo window can finish.
   */
  beginVortexResolutionHold() {
    const idleMs = CONFIG.VORTEX_COMBO_WINDOW_MS ?? 250;
    const bufferMs = 150;
    const until = performance.now() + idleMs + bufferMs;
    this._vortexResolutionHoldUntil = Math.max(this._vortexResolutionHoldUntil || 0, until);
  }

  /**
   * Record a fully extinguished hex for combo evaluation.
   * @param {number} q
   * @param {number} r
   */
  recordExtinguished(q, r) {
    const now = performance.now();
    if (this.pending.length === 0) {
      this.batchStartTime = now;
    }
    this.pending.push({ q, r, time: now });
    this.lastEventTime = now;
  }

  /**
   * Record a vortex extinguish for timed vortex-combo chaining.
   * @param {number} q
   * @param {number} r
   */
  recordVortexExtinguished(q, r) {
    const now = performance.now();
    this.vortexPending.push({ q, r, time: now });
    this.vortexLastEventTime = now;
  }

  /**
   * True while vortex extinguishes are still batching into a combo (per-extinguish XP must not
   * open the level-up modal until the batch resolves).
   * @returns {boolean}
   */
  isVortexComboBatchInProgress() {
    if (this.vortexPending.length > 0) return true;
    return (this._vortexResolutionHoldUntil || 0) > performance.now();
  }

  /**
   * Called each render frame; flushes batches once idle (or fire max-span) is reached.
   * @param {number} _deltaTime - Unused; timing uses performance.now()
   */
  updateFrame(_deltaTime) {
    this.updateFireCombos();
    this.updateVortexCombos();
    this._maybeFinalizeLevelUpAfterVortexHold();
  }

  /**
   * Vortexes never landed in vortexPending (e.g. survived the blast) — release a deferred level-up.
   */
  _maybeFinalizeLevelUpAfterVortexHold() {
    if (this.vortexPending.length > 0) return;
    if ((this._vortexResolutionHoldUntil || 0) > performance.now()) return;
    this._vortexResolutionHoldUntil = 0;
    const ps = this.gameState?.progressionSystem;
    if (!ps?._vortexLevelUpPresentationDeferred) return;
    if (ps.inLevelUpFlow || ps._isComboLevelUpRevealActive?.()) return;
    ps.finalizeVortexComboLevelUpPresentation({ fromCombo: false });
  }

  updateFireCombos() {
    if (this.pending.length === 0) return;

    const idleMs = CONFIG.COMBO_BATCH_WINDOW_MS ?? 150;
    const maxSpanMs = CONFIG.COMBO_BATCH_MAX_SPAN_MS ?? 300;
    const now = performance.now();

    const spanExceeded = now - this.batchStartTime >= maxSpanMs;
    const idleElapsed = now - this.lastEventTime >= idleMs;

    if (spanExceeded) {
      this.flushUpTo(this.batchStartTime + maxSpanMs);
      return;
    }
    if (idleElapsed) {
      this.flush();
    }
  }

  updateVortexCombos() {
    if (this.vortexPending.length === 0) return;

    const idleMs = CONFIG.VORTEX_COMBO_WINDOW_MS ?? 250;
    const now = performance.now();
    if (now - this.vortexLastEventTime >= idleMs) {
      this.flushVortexCombo();
    }
  }

  /**
   * Process pending events with time <= cutoff; leave newer events for the next batch.
   * @param {number} cutoffTime - performance.now() upper bound (inclusive)
   */
  flushUpTo(cutoffTime) {
    if (this.pending.length === 0) return;

    const toProcess = [];
    const remaining = [];
    for (const evt of this.pending) {
      if (evt.time <= cutoffTime) toProcess.push(evt);
      else remaining.push(evt);
    }
    this.pending = remaining;

    if (remaining.length > 0) {
      this.batchStartTime = remaining[0].time;
      this.lastEventTime = remaining[remaining.length - 1].time;
    } else {
      this.batchStartTime = 0;
      this.lastEventTime = 0;
    }

    if (toProcess.length > 0) {
      this.evaluateBatch(toProcess);
    }
  }

  flush() {
    if (this.pending.length === 0) return;
    const events = this.pending;
    this.pending = [];
    this.batchStartTime = 0;
    this.lastEventTime = 0;
    this.evaluateBatch(events);
  }

  flushVortexCombo() {
    if (this.vortexPending.length === 0) return;
    const events = this.vortexPending;
    this.vortexPending = [];
    this.vortexLastEventTime = 0;

    this._vortexResolutionHoldUntil = 0;
    const count = events.length;
    const tier = getVortexComboTierForCount(count);
    const center = getComponentCenter(events);
    if (tier) {
      this.triggerVortexCombo(tier, events);
    }
    // Per-vortex XP may have leveled the player while the modal was held for the combo window.
    this.gameState?.progressionSystem?.finalizeVortexComboLevelUpPresentation?.({
      fromCombo: !!tier,
      focusHex: tier ? center : null,
    });
  }

  /**
   * @param {Array<{ q: number, r: number, time: number }>} events
   */
  evaluateBatch(events) {
    if (!events.length) return;

    const uniqueHexes = [];
    const seen = new Set();
    for (const evt of events) {
      const key = hexKey(evt.q, evt.r);
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueHexes.push({ q: evt.q, r: evt.r });
    }

    const components = findContiguousComponents(uniqueHexes);
    for (const component of components) {
      const tier = getComboTierForHexCount(component.length);
      if (!tier) continue;
      this.triggerCombo(tier, component);
    }
  }

  /**
   * @param {{ minHexes: number, text: string, color: string, sfxKey: string }} tier
   * @param {Array<{ q: number, r: number }>} component
   */
  triggerCombo(tier, component) {
    const center = getComponentCenter(component);
    const waveGroup = Math.max(
      1,
      Math.floor(
        Number(this.gameState?.waveSystem?.currentWaveGroup ?? this.gameState?.wave?.currentGroup) || 1,
      ),
    );
    const baseXp = getComboXpForWaveGroup(tier.xp, waveGroup);
    const boostedXp =
      this.gameState?.progressionSystem?.awardComboXP?.(baseXp) ?? baseXp;

    const hexCount = component.length;
    const displayText = getComboDisplayText(tier, hexCount);
    const power = fireComboPower(tier);

    this.gameState?.notificationSystem?.addComboNotification?.(
      center.q,
      center.r,
      displayText,
      tier.color,
      boostedXp,
      'fire',
      power,
    );
    this.gameState?.renderer?.impactFx?.comboBurst(center.q, center.r, {
      color: tier.color,
      power,
      cells: component,
      kind: 'fire',
    });

    this.gameState?.runStats?.recordCombo?.(
      tier.id,
      displayText,
      hexCount,
      boostedXp,
      baseXp,
    );
    noteFireComboMoment(this.gameState, {
      score: hexCount,
      title: displayText,
      detail: `${hexCount} hex${hexCount === 1 ? '' : 'es'}`,
      color: tier.color,
      sfxKey: tier.sfxKey,
      cells: component,
      center,
    });

    if (typeof window !== 'undefined' && window.AudioManager && tier.sfxKey) {
      window.AudioManager.playSFX(tier.sfxKey, { dedupeMs: 150 });
    }
  }

  /**
   * @param {{ minCount: number, text: string, color: string, sfxKey: string, id: string, xp: number }} tier
   * @param {Array<{ q: number, r: number, time: number }>} events
   */
  triggerVortexCombo(tier, events) {
    const center = getComponentCenter(events);
    const waveGroup = Math.max(
      1,
      Math.floor(
        Number(this.gameState?.waveSystem?.currentWaveGroup ?? this.gameState?.wave?.currentGroup) || 1,
      ),
    );
    const baseXp = getVortexComboXpForWaveGroup(tier.xp, waveGroup);
    const boostedXp =
      this.gameState?.progressionSystem?.awardComboXP?.(baseXp, {
        maxLevelSpans: CONFIG.VORTEX_COMBO_XP_MAX_LEVEL_SPANS,
        focusHex: center,
      }) ?? baseXp;

    const count = events.length;
    const displayText = getVortexComboDisplayText(tier, count);
    const power = vortexComboPower(tier);

    this.gameState?.notificationSystem?.addComboNotification?.(
      center.q,
      center.r,
      displayText,
      tier.color,
      boostedXp,
      'vortex',
      power,
    );
    this.gameState?.renderer?.impactFx?.comboBurst(center.q, center.r, {
      color: tier.color,
      power,
      cells: events,
      kind: 'vortex',
    });

    this.gameState?.runStats?.recordVortexCombo?.(
      tier.id,
      displayText,
      count,
      boostedXp,
      baseXp,
    );
    noteVortexComboMoment(this.gameState, {
      score: count,
      title: displayText,
      detail: `${count} vortex${count === 1 ? '' : 'es'}`,
      color: tier.color,
      sfxKey: tier.sfxKey,
      cells: events,
      center,
    });

    if (typeof window !== 'undefined' && window.AudioManager && tier.sfxKey) {
      window.AudioManager.playSFX(tier.sfxKey, {
        dedupeMs: 150,
        volumeMultiplier: CONFIG.AUDIO_VORTEX_COMBO_SFX_VOLUME_MULTIPLIER ?? 1.5,
      });
    }
  }

  reset() {
    this.pending = [];
    this.lastEventTime = 0;
    this.batchStartTime = 0;
    this.vortexPending = [];
    this.vortexLastEventTime = 0;
    this._vortexResolutionHoldUntil = 0;
  }
}
