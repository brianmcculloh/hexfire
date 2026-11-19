// Sixagon — a permanent run seal. Paths ignore it. Fire, vortexes, spawns, and placement cannot.
// Towers whose water lands on one are fed a heal vine (same linger as burning-container zaps).

import {
  CONFIG,
  getEffectiveHealthRegrowRate,
  getChargeImpactZone,
  getBomberImpactZone,
  getBomberMinDistance,
  getBomberMaxDistance,
  getSentinelImpactZone,
  getPerimeterImpactZone,
  normalizeChargeMode,
  normalizeSentinelMode,
} from '../config.js';
import { getHexInDirection } from '../utils/hexMath.js';
import { maybeRevealItem } from '../utils/itemReveal.js';

let sixagonIdCounter = 0;

/** Unplaced Sixagons sitting in inventory. */
export function getSixagonCount(gameState) {
  return Math.max(0, Math.floor(Number(gameState?.player?.inventory?.sixagons) || 0));
}

/**
 * Add Sixagons to inventory. Not meta-gated — available as soon as a reward grants one.
 * @param {object|null|undefined} gameState
 * @param {number} [count]
 */
export function grantSixagons(gameState, count = 1) {
  if (!gameState?.player) return;
  if (!gameState.player.inventory || typeof gameState.player.inventory !== 'object') {
    gameState.player.inventory = {};
  }
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n <= 0) return;
  gameState.player.inventory.sixagons = getSixagonCount(gameState) + n;
  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('sixagon_obtained');
  }
  maybeRevealItem(gameState, 'sixagon');
}

export class SixagonSystem {
  /**
   * @param {import('./gridSystem.js').GridSystem} gridSystem
   * @param {object} gameState
   */
  constructor(gridSystem, gameState) {
    this.gridSystem = gridSystem;
    this.gameState = gameState;
    /** @type {Map<string, { id: string, q: number, r: number }>} */
    this.items = new Map();
    /** sixagonId → (towerId → remaining linger seconds). Refreshed when water lands. */
    this.targetingTowers = new Map();
    /** @type {Array<{ sixagonId: string, q: number, r: number, towerId: string, towerQ: number, towerR: number }>} */
    this._activeHealLinks = [];
    /** Reused link records so the renderer list does not allocate every frame. */
    this._linkPool = [];
    /** @type {Map<string, number>} towerId → unique sixagons currently granting a heal */
    this._healStacks = new Map();
    /** `${towerId}\0${sixagonId}` pairs whose water landed, or whose aim was refreshed, this frame. */
    this._refreshedThisFrame = new Set();
    /** Scratch ids so linger expiry does not allocate. */
    this._expiredTowerIds = [];
    /** True while paused or in placement, when aim previews the vine without shots. */
    this._holdAimed = false;
  }

  getAll() {
    return Array.from(this.items.values());
  }

  /**
   * @param {number} q
   * @param {number} r
   */
  getAt(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex?.hasSixagon || !hex.sixagonId) return null;
    return this.items.get(hex.sixagonId) || null;
  }

  /**
   * @param {number} q
   * @param {number} r
   */
  canPlace(q, r) {
    return this.gridSystem.canPlaceSixagon(q, r);
  }

  /**
   * A tower's water just landed on this hex. Refreshes the heal-vine linger,
   * including the gap after a pulse or a bomb that had to travel.
   * @param {number} q
   * @param {number} r
   * @param {string} towerId
   */
  noteTargeted(q, r, towerId) {
    if (!towerId) return;
    const hex = this.gridSystem.getHex(q, r);
    if (!hex?.hasSixagon || !hex.sixagonId) return;
    const tower = this.gameState.towerSystem?.getTower?.(towerId);
    if (!tower?.isActive) return;

    let map = this.targetingTowers.get(hex.sixagonId);
    if (!map) {
      map = new Map();
      this.targetingTowers.set(hex.sixagonId, map);
    }
    const linger = Math.max(0.05, Number(CONFIG.SIXAGON_HEAL_LINGER_SECONDS) || 0.65);
    map.set(towerId, linger);
    this._refreshedThisFrame.add(this._healRefreshKey(towerId, hex.sixagonId));
  }

  /**
   * @param {string} towerId
   * @param {string} sixagonId
   * @returns {string}
   */
  _healRefreshKey(towerId, sixagonId) {
    return `${towerId}\0${sixagonId}`;
  }

  /**
   * Continuous or pulsed water on every hex in `affectedHexes`.
   * Charge, bomber, sentinel, and perimeter only connect when a shot lands.
   * @param {object} tower
   */
  _towerSpraysAffectedHexes(tower) {
    const t = tower?.type;
    return t === CONFIG.TOWER_TYPE_JET
      || t === CONFIG.TOWER_TYPE_SPREAD
      || t === CONFIG.TOWER_TYPE_RAIN
      || t === CONFIG.TOWER_TYPE_PULSING;
  }

  /**
   * @param {Array<{q: number, r: number}>|null|undefined} zone
   * @param {number} q
   * @param {number} r
   */
  _zoneCovers(zone, q, r) {
    if (!zone) return false;
    for (let i = 0; i < zone.length; i++) {
      const h = zone[i];
      if (h.q === q && h.r === r) return true;
    }
    return false;
  }

  /**
   * True when this periodic tower's impact area covers the hex.
   * Flight lines do not count — a charge or bomber path can cross a sixagon
   * without the splash ever landing on it.
   * @param {object} tower
   * @param {number} q
   * @param {number} r
   */
  _periodicImpactCovers(tower, q, r) {
    const ts = this.gameState?.towerSystem;
    const type = tower?.type;
    if (type === CONFIG.TOWER_TYPE_CHARGE) {
      const target = ts?.getChargeTargetHex?.(tower);
      if (!target) return false;
      const mode = normalizeChargeMode(tower.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT);
      return this._zoneCovers(getChargeImpactZone(target.q, target.r, mode), q, r);
    }
    if (type === CONFIG.TOWER_TYPE_BOMBER) {
      const maxReach = ts?.getMaxBomberStepsInDirection?.(tower.q, tower.r, tower.direction) || 0;
      if (maxReach <= 0) return false;
      const maxD = Math.min(getBomberMaxDistance(), maxReach);
      const rangeBonus = ts?._getRangeHexBonus?.(tower.type) || 0;
      const level = tower.powerLevel || 1;
      let last = -1;
      for (let d = getBomberMinDistance(); d <= maxD; d++) {
        const actual = Math.min(d, maxReach);
        if (actual < 1 || actual === last) continue;
        last = actual;
        const target = getHexInDirection(tower.q, tower.r, tower.direction, actual);
        if (this._zoneCovers(getBomberImpactZone(target.q, target.r, level, rangeBonus), q, r)) {
          return true;
        }
      }
      return false;
    }
    if (type === CONFIG.TOWER_TYPE_SENTINEL) {
      if (!ts?.getSentinelTargets) return false;
      const mode = normalizeSentinelMode(tower.sentinelMode || CONFIG.SENTINEL_MODE_DEFAULT);
      const modes = mode === CONFIG.SENTINEL_MODE_RANDOM
        ? (ts.getSentinelModesWithTargets?.(tower) || [])
        : [mode];
      for (let i = 0; i < modes.length; i++) {
        const targets = ts.getSentinelTargets(tower, modes[i]);
        for (let j = 0; j < targets.length; j++) {
          const target = targets[j];
          if (this._zoneCovers(getSentinelImpactZone(target.q, target.r), q, r)) return true;
        }
      }
      return false;
    }
    if (type === CONFIG.TOWER_TYPE_PERIMETER) {
      const ring = ts?.getPerimeterRingHexes?.(tower) || [];
      for (let i = 0; i < ring.length; i++) {
        const target = ring[i];
        if (this._zoneCovers(getPerimeterImpactZone(target.q, target.r), q, r)) return true;
      }
      return false;
    }
    return false;
  }

  /**
   * Spray towers cover `affectedHexes`. Periodic towers cover their impact
   * area only — never the flight line out to the target.
   * @param {object} tower
   * @param {number} q
   * @param {number} r
   */
  _towerAimsAt(tower, q, r) {
    if (!tower || (tower.q === q && tower.r === r)) return false;
    if (this._towerSpraysAffectedHexes(tower)) {
      const hexes = tower.affectedHexes;
      if (!hexes) return false;
      for (let i = 0; i < hexes.length; i++) {
        const h = hexes[i];
        if (h.q === q && h.r === r) return true;
      }
      return false;
    }
    return this._periodicImpactCovers(tower, q, r);
  }

  /**
   * While paused, water never lands, so current aim refreshes the vine.
   * Spray uses the live stream. Periodic towers use the impact area, so a
   * charge or bomber aimed past a sixagon does not attach a vine.
   */
  _refreshLinksFromAim() {
    const towers = this.gameState.towerSystem?.towers;
    if (!towers || this.items.size === 0) return;
    for (const tower of towers.values()) {
      if (!tower?.isActive) continue;
      if (this._towerSpraysAffectedHexes(tower)) {
        const hexes = tower.affectedHexes;
        if (!hexes) continue;
        for (let i = 0; i < hexes.length; i++) {
          const h = hexes[i];
          if (h.q === tower.q && h.r === tower.r) continue;
          const hex = this.gridSystem.getHex(h.q, h.r);
          if (hex?.hasSixagon) this.noteTargeted(h.q, h.r, tower.id);
        }
        continue;
      }
      for (const item of this.items.values()) {
        if (item.q === tower.q && item.r === tower.r) continue;
        if (this._periodicImpactCovers(tower, item.q, item.r)) {
          this.noteTargeted(item.q, item.r, tower.id);
        }
      }
    }
  }

  _rebuildHealingSet() {
    const stacks = this._healStacks;
    stacks.clear();
    const links = this._activeHealLinks;
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const tower = this.gameState.towerSystem?.getTower?.(link.towerId);
      if (!tower?.isActive) continue;
      const refreshed = this._refreshedThisFrame.has(this._healRefreshKey(link.towerId, link.sixagonId));
      const covering = refreshed || this._towerAimsAt(tower, link.q, link.r);
      if (this._towerSpraysAffectedHexes(tower) || this._holdAimed) {
        // Streams, and the placement preview, drop as soon as aim leaves the sixagon.
        if (covering) stacks.set(link.towerId, (stacks.get(link.towerId) || 0) + 1);
        continue;
      }
      // During a wave, a landed charge/bomber/sentinel/perimeter shot keeps healing
      // for the linger, including the delay after the tower rotates away.
      stacks.set(link.towerId, (stacks.get(link.towerId) || 0) + 1);
    }
  }

  /**
   * @param {string} towerId
   * @returns {boolean}
   */
  isTowerReceivingHeal(towerId) {
    return this.getHealStackCount(towerId) > 0;
  }

  /**
   * How many Sixagons are currently granting this tower a heal vine.
   * Fading vines do not count.
   * @param {string} towerId
   * @returns {number}
   */
  getHealStackCount(towerId) {
    if (!towerId) return 0;
    return this._healStacks.get(towerId) || 0;
  }

  /**
   * True while at least one tower has a live heal vine. Fading vines do not count.
   * @returns {boolean}
   */
  isAnyTowerReceivingHeal() {
    return this._healStacks.size > 0;
  }

  /**
   * 1, or (1 + bonus)^stacks. Each extra Sixagon multiplies the already-boosted rate.
   * @param {string} towerId
   * @returns {number}
   */
  getTowerRegrowMultiplier(towerId) {
    const stacks = this.getHealStackCount(towerId);
    if (stacks <= 0) return 1;
    const bonus = Number(CONFIG.SIXAGON_HEAL_REGROW_BONUS);
    const per = Number.isFinite(bonus) ? Math.max(0, bonus) : 0.25;
    return (1 + per) ** stacks;
  }

  /**
   * Boosted HP/s for health-bar coasting while a vine is attached. 0 otherwise,
   * so idle towers keep their existing bar behavior.
   * @param {string} towerId
   * @returns {number}
   */
  getActiveHealRegrowRate(towerId) {
    if (!this.isTowerReceivingHeal(towerId)) return 0;
    return getEffectiveHealthRegrowRate(this.gameState) * this.getTowerRegrowMultiplier(towerId);
  }

  /**
   * Sixagon → tower vines currently live (for the renderer).
   * @returns {Array<{ sixagonId: string, q: number, r: number, towerId: string, towerQ: number, towerR: number }>}
   */
  getActiveHealLinks() {
    return this._activeHealLinks;
  }

  /** Drop vines and the regrow bonus when the wave is no longer running. */
  clearHealLinks() {
    if (this.targetingTowers.size === 0 && this._activeHealLinks.length === 0) return;
    this.targetingTowers.clear();
    this._healStacks.clear();
    this._refreshedThisFrame.clear();
    this._activeHealLinks.length = 0;
  }

  /**
   * Decay linger and rebuild the vine list. Call after towers have applied water
   * this frame, same slot as burning-container zap upkeep.
   * While paused, pass holdAimed so a tower still pointing at a sixagon keeps
   * its vine, and one that turned away fades out without waiting for unpause.
   * @param {number} deltaTime
   * @param {boolean} [holdAimed]
   */
  update(deltaTime, holdAimed = false) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (dt <= 0) return;
    this._holdAimed = !!holdAimed;
    if (holdAimed) this._refreshLinksFromAim();

    const lingerMax = Math.max(0.05, Number(CONFIG.SIXAGON_HEAL_LINGER_SECONDS) || 0.65);
    const links = this._activeHealLinks;
    const pool = this._linkPool;
    const expired = this._expiredTowerIds;
    let n = 0;

    for (const [sixagonId, tmap] of this.targetingTowers) {
      const item = this.items.get(sixagonId);
      if (!item) {
        this.targetingTowers.delete(sixagonId);
        continue;
      }
      expired.length = 0;
      for (const [towerId, remaining] of tmap) {
        const tower = this.gameState.towerSystem?.getTower?.(towerId);
        if (!tower?.isActive) {
          expired.push(towerId);
          continue;
        }
        const next = remaining - dt;
        if (next <= 0) {
          expired.push(towerId);
          continue;
        }
        const aimed = this._towerAimsAt(tower, item.q, item.r);
        const refreshed = this._refreshedThisFrame.has(this._healRefreshKey(towerId, sixagonId));
        const periodicHit = !this._towerSpraysAffectedHexes(tower) && !this._holdAimed;
        tmap.set(towerId, next);
        let link = pool[n];
        if (!link) {
          link = { sixagonId: '', q: 0, r: 0, towerId: '', towerQ: 0, towerR: 0, fade: 1 };
          pool[n] = link;
        }
        link.sixagonId = sixagonId;
        link.q = item.q;
        link.r = item.r;
        link.towerId = towerId;
        link.towerQ = tower.q;
        link.towerR = tower.r;
        // Placement preview fades as soon as the impact turns away. A shot that
        // already landed during a wave stays solid for the linger, then drops.
        link.fade = (periodicHit || aimed || refreshed) ? 1 : Math.max(0, next / lingerMax);
        links[n] = link;
        n++;
      }
      for (let i = 0; i < expired.length; i++) tmap.delete(expired[i]);
      if (tmap.size === 0) this.targetingTowers.delete(sixagonId);
    }
    links.length = n;
    this._rebuildHealingSet();
    this._refreshedThisFrame.clear();
  }

  /**
   * Place from inventory. Permanent for the rest of the run.
   * @param {number} q
   * @param {number} r
   * @returns {string|null}
   */
  place(q, r) {
    if (!this.canPlace(q, r)) return null;
    return this._commit(q, r);
  }

  /**
   * Save restore. Clears fire on the hex — a Sixagon can never burn.
   * @param {number} q
   * @param {number} r
   * @returns {string|null}
   */
  restore(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex || hex.isTown || hex.hasSixagon) return null;
    if (hex.isBurning) {
      this.gridSystem.setHex(q, r, {
        isBurning: false,
        fireType: CONFIG.FIRE_TYPE_NONE,
        burnDuration: 0,
        extinguishProgress: 0,
        maxExtinguishTime: 0,
        fireIgnitedBySpawn: false,
      });
    }
    if (!this.canPlace(q, r)) return null;
    return this._commit(q, r);
  }

  clearAll() {
    for (const item of this.items.values()) {
      this.gridSystem.clearSixagon(item.q, item.r);
    }
    this.items.clear();
    this.targetingTowers.clear();
    this._healStacks.clear();
    this._refreshedThisFrame.clear();
    this._activeHealLinks.length = 0;
  }

  /**
   * @param {number} q
   * @param {number} r
   * @returns {string}
   */
  _commit(q, r) {
    const id = `sixagon_${sixagonIdCounter++}`;
    const item = { id, q, r };
    this.items.set(id, item);
    this.gridSystem.placeSixagon(q, r, id);
    return id;
  }
}
