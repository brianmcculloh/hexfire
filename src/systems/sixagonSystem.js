// Sixagon — a permanent run seal. Paths ignore it. Fire, vortexes, spawns, and placement cannot.
// Towers whose water lands on one are fed a heal vine (same linger as burning-container zaps).

import { CONFIG, getEffectiveHealthRegrowRate } from '../config.js';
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
    /** @type {Set<string>} towers currently aimed at a sixagon (tooltip + regrow) */
    this._healingTowerIds = new Set();
    /** Towers whose water landed, or whose aim was refreshed, this frame. */
    this._refreshedThisFrame = new Set();
    /** Scratch ids so linger expiry does not allocate. */
    this._expiredTowerIds = [];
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
    this._refreshedThisFrame.add(towerId);
  }

  /**
   * True when this tower's current spray or line still covers the hex.
   * The tower's own cell is not a shot.
   * @param {object} tower
   * @param {number} q
   * @param {number} r
   */
  _towerAimsAt(tower, q, r) {
    const hexes = tower?.affectedHexes;
    if (!hexes) return false;
    for (let i = 0; i < hexes.length; i++) {
      const h = hexes[i];
      if (h.q === q && h.r === r && (h.q !== tower.q || h.r !== tower.r)) return true;
    }
    return false;
  }

  /**
   * While paused, water never lands, so aim itself refreshes the vine.
   * Rotating onto a sixagon attaches it; rotating away does not.
   */
  _refreshLinksFromAim() {
    const towers = this.gameState.towerSystem?.towers;
    if (!towers || this.items.size === 0) return;
    for (const tower of towers.values()) {
      if (!tower?.isActive) continue;
      const hexes = tower.affectedHexes;
      if (!hexes) continue;
      for (let i = 0; i < hexes.length; i++) {
        const h = hexes[i];
        if (h.q === tower.q && h.r === tower.r) continue;
        const hex = this.gridSystem.getHex(h.q, h.r);
        if (hex?.hasSixagon) this.noteTargeted(h.q, h.r, tower.id);
      }
    }
  }

  _rebuildHealingSet() {
    const healing = this._healingTowerIds;
    healing.clear();
    const links = this._activeHealLinks;
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      if (this._refreshedThisFrame.has(link.towerId)) {
        healing.add(link.towerId);
        continue;
      }
      const tower = this.gameState.towerSystem?.getTower?.(link.towerId);
      if (tower && this._towerAimsAt(tower, link.q, link.r)) healing.add(link.towerId);
    }
  }

  /**
   * @param {string} towerId
   * @returns {boolean}
   */
  isTowerReceivingHeal(towerId) {
    return !!towerId && this._healingTowerIds.has(towerId);
  }

  /**
   * True while at least one tower has a live heal vine. Fading vines do not count.
   * @returns {boolean}
   */
  isAnyTowerReceivingHeal() {
    return this._healingTowerIds.size > 0;
  }

  /**
   * 1, or 1 + bonus while a vine is attached. Does not stack across sixagons.
   * @param {string} towerId
   * @returns {number}
   */
  getTowerRegrowMultiplier(towerId) {
    if (!this.isTowerReceivingHeal(towerId)) return 1;
    const bonus = Number(CONFIG.SIXAGON_HEAL_REGROW_BONUS);
    return 1 + (Number.isFinite(bonus) ? Math.max(0, bonus) : 0.25);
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
    this._healingTowerIds.clear();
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
        const refreshed = this._refreshedThisFrame.has(towerId);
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
        link.fade = (aimed || refreshed) ? 1 : Math.max(0, next / lingerMax);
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
    this._healingTowerIds.clear();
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
