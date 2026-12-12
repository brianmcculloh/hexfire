// Hexelixir — map-wide tower heal and shield refill consumable

import { CONFIG } from '../config.js';
import { getTowerBaseHealth, getTowerMaxHealth } from '../configHelpers.js';

let hexelixirIdCounter = 0;

function resolveTowerObjectMaxHealth(gameState, tower) {
  const powerUps = gameState?.player?.powerUps || {};
  const tempPowerUps = gameState?.player?.tempPowerUps || [];
  return getTowerMaxHealth(powerUps, tempPowerUps, getTowerBaseHealth(tower.type));
}

export class HexelixirSystem {
  constructor(gridSystem, gameState) {
    this.gridSystem = gridSystem;
    this.gameState = gameState;
    /** @type {Map<string, object>} */
    this.hexelixirs = new Map();
    /** @type {Map<string, { hexelixir: object, timeRemaining: number }>} */
    this.activatingHexelixirs = new Map();
    /** @type {Array<{ q: number, r: number, towerId: string, towerQ: number, towerR: number, fade: number }>} */
    this._activeHealLinks = [];
    /** @type {null|{ timeRemaining: number, duration: number, targets: object[] }} */
    this._healSession = null;
  }

  /**
   * @param {number} q
   * @param {number} r
   * @returns {string|null}
   */
  placeHexelixir(q, r) {
    if (!this.canPlaceHexelixir(q, r)) return null;

    const id = `hexelixir_${hexelixirIdCounter++}`;
    const hexelixir = {
      id,
      q,
      r,
      isActive: true,
      triggered: false,
    };

    this.hexelixirs.set(id, hexelixir);
    this.gridSystem.placeHexelixir(q, r, id);
    this.triggerActivation(hexelixir);
    return id;
  }

  canPlaceHexelixir(q, r) {
    return this.gridSystem.canPlaceHexelixir(q, r);
  }

  triggerActivation(hexelixir) {
    if (!hexelixir || hexelixir.triggered || !hexelixir.isActive) return;
    hexelixir.triggered = true;
    this.activatingHexelixirs.set(hexelixir.id, {
      hexelixir,
      timeRemaining: Math.max(0, Number(CONFIG.HEXELIXIR_ACTIVATION_DELAY) || 4),
    });
  }

  resetPendingActivations() {
    this.activatingHexelixirs.forEach((entry) => {
      if (entry?.hexelixir) entry.hexelixir.triggered = false;
    });
    this.activatingHexelixirs.clear();
    this._healSession = null;
    this._activeHealLinks.length = 0;
  }

  /**
   * @param {number} deltaTime seconds
   */
  update(deltaTime) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (dt <= 0) return;

    const toActivate = [];
    this.activatingHexelixirs.forEach((entry, id) => {
      entry.timeRemaining -= dt;
      if (entry.timeRemaining <= 0) toActivate.push(id);
    });
    toActivate.forEach((id) => {
      const entry = this.activatingHexelixirs.get(id);
      this.activatingHexelixirs.delete(id);
      if (entry?.hexelixir) this._beginMapHeal(entry.hexelixir);
    });

    if (this._healSession) {
      this._updateHealSession(dt);
    }
  }

  _beginMapHeal(hexelixir) {
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('hexelixir', { volume: 0.85, volumeMultiplier: 1.5, dedupeMs: 80 });
    }

    const duration = Math.max(0.05, Number(CONFIG.HEXELIXIR_HEAL_DURATION) || 3);
    const targets = this._buildHealTargets(hexelixir.q, hexelixir.r);
    this._healSession = {
      timeRemaining: duration,
      duration,
      targets,
      originQ: hexelixir.q,
      originR: hexelixir.r,
      fade: 0,
    };
    this._rebuildHealLinks(hexelixir.q, hexelixir.r);

    hexelixir.triggered = false;
    hexelixir.isActive = false;
    this.removeHexelixir(hexelixir.id);
  }

  _buildHealTargets(originQ, originR) {
    void originQ;
    void originR;
    const targets = [];
    const ts = this.gameState.towerSystem;

    const pushTower = (tower, ref, { mapTowerId = null } = {}) => {
      if (!tower || !tower.type) return;
      const maxHealth = resolveTowerObjectMaxHealth(this.gameState, tower);
      const startHealth = Math.max(0, Number(tower.health) || 0);
      const startBroken = !!tower.broken;
      let startShield = 0;
      let targetShield = 0;
      if (tower.shield && (tower.shield.maxHealth || 0) > 0) {
        startShield = Math.max(0, Number(tower.shield.health) || 0);
        targetShield = Math.max(startShield, Number(tower.shield.maxHealth) || 0);
      }
      targets.push({
        ref,
        mapTowerId,
        startHealth,
        targetHealth: maxHealth,
        startBroken,
        startShield,
        targetShield,
      });
    };

    ts?.towers?.forEach((tower, towerId) => {
      if (!tower?.isActive) return;
      pushTower(tower, tower, { mapTowerId: towerId });
    });

    const inv = this.gameState?.player?.inventory;
    const stored = inv?.storedTowers || [];
    for (let i = 0; i < stored.length; i++) {
      pushTower(stored[i], { kind: 'stored', index: i });
    }
    const purchased = inv?.purchasedTowers || [];
    for (let i = 0; i < purchased.length; i++) {
      pushTower(purchased[i], { kind: 'purchased', index: i });
    }

    return targets;
  }

  _resolveTargetTower(target) {
    const ref = target?.ref;
    if (!ref) return null;
    if (ref.kind === 'stored') {
      return this.gameState.player?.inventory?.storedTowers?.[ref.index] || null;
    }
    if (ref.kind === 'purchased') {
      return this.gameState.player?.inventory?.purchasedTowers?.[ref.index] || null;
    }
    if (target.mapTowerId) {
      return this.gameState.towerSystem?.getTower?.(target.mapTowerId) || null;
    }
    return null;
  }

  _updateHealSession(dt) {
    const session = this._healSession;
    if (!session) return;

    session.timeRemaining = Math.max(0, session.timeRemaining - dt);
    const duration = Math.max(0.001, session.duration);
    const progress = 1 - session.timeRemaining / duration;
    const t = Math.min(1, Math.max(0, progress));

    for (let i = 0; i < session.targets.length; i++) {
      const spec = session.targets[i];
      const tower = this._resolveTargetTower(spec);
      if (!tower) continue;

      if (spec.startBroken) {
        tower.broken = false;
      }
      tower.maxHealth = spec.targetHealth;
      tower.health = spec.startHealth + (spec.targetHealth - spec.startHealth) * t;

      if (tower.shield && spec.targetShield > 0) {
        tower.shield.health = spec.startShield + (spec.targetShield - spec.startShield) * t;
      }
    }

    this._updateLinkFade(session.timeRemaining);

    if (session.timeRemaining <= 0) {
      for (let i = 0; i < session.targets.length; i++) {
        const spec = session.targets[i];
        const tower = this._resolveTargetTower(spec);
        if (!tower) continue;
        if (spec.startBroken) tower.broken = false;
        tower.maxHealth = spec.targetHealth;
        tower.health = spec.targetHealth;
        if (tower.shield && spec.targetShield > 0) {
          tower.shield.health = spec.targetShield;
        }
      }
      this._healSession = null;
      this._activeHealLinks.length = 0;
      if (typeof window !== 'undefined' && window.updateInventory) window.updateInventory();
    }
  }

  _rebuildHealLinks(originQ, originR) {
    const links = this._activeHealLinks;
    links.length = 0;
    const ts = this.gameState.towerSystem;
    if (!ts?.towers) return;

    ts.towers.forEach((tower, towerId) => {
      if (!tower?.isActive) return;
      links.push({
        q: originQ,
        r: originR,
        towerId,
        towerQ: tower.q,
        towerR: tower.r,
        fade: 0,
      });
    });
  }

  _updateLinkFade(timeRemaining) {
    const lingerMax = Math.max(0.05, Number(CONFIG.HEXELIXIR_VINE_LINGER_SECONDS) || 0.65);
    const session = this._healSession;
    /** Tail fade (full until last `lingerMax` seconds, then 0→1 of remaining). */
    const fadeOut = timeRemaining > lingerMax ? 1 : Math.max(0, timeRemaining / lingerMax);
    /** Ramp 0→1 over the first `lingerMax` seconds of the heal, symmetric with fadeOut. */
    let fadeIn = 1;
    if (session) {
      const elapsed = session.duration - timeRemaining;
      fadeIn = Math.min(1, Math.max(0, elapsed / lingerMax));
    }
    const fade = fadeOut * fadeIn;
    const links = this._activeHealLinks;
    for (let i = 0; i < links.length; i++) {
      links[i].fade = fade;
    }
    if (session) {
      session.fade = fade;
    }
  }

  removeHexelixir(hexelixirId) {
    const hexelixir = this.hexelixirs.get(hexelixirId);
    if (!hexelixir) return;
    this.gridSystem.removeHexelixir(hexelixir.q, hexelixir.r);
    this.hexelixirs.delete(hexelixirId);
    this.activatingHexelixirs.delete(hexelixirId);
  }

  storeHexelixirInInventory(hexelixirId) {
    const hexelixir = this.getHexelixir(hexelixirId);
    if (!hexelixir) return false;

    if (hexelixir.triggered) {
      hexelixir.triggered = false;
      this.activatingHexelixirs.delete(hexelixirId);
    }

    this.removeHexelixir(hexelixirId);

    if (!this.gameState?.player?.inventory?.purchasedHexelixirs) {
      this.gameState.player.inventory.purchasedHexelixirs = [];
    }
    this.gameState.player.inventory.purchasedHexelixirs.push({ type: 'hexelixir' });
    return true;
  }

  getHexelixir(hexelixirId) {
    return this.hexelixirs.get(hexelixirId) || null;
  }

  getHexelixirAt(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex?.hasHexelixir) return null;
    return this.hexelixirs.get(hex.hexelixirId) || null;
  }

  getAllHexelixirs() {
    return Array.from(this.hexelixirs.values());
  }

  getAllActivatingHexelixirs() {
    return Array.from(this.activatingHexelixirs.values());
  }

  getActiveHealLinks() {
    return this._activeHealLinks;
  }

  /**
   * Hexelixir bottle stays visible at the activation hex for the heal + vine fade.
   * @returns {{ q: number, r: number, fade: number }|null}
   */
  getActiveHealOrigin() {
    const session = this._healSession;
    if (!session) return null;
    return {
      q: session.originQ,
      r: session.originR,
      fade: session.fade == null ? 1 : session.fade,
    };
  }

  /** Seconds since the current heal began, or null when no heal is running. */
  getHealElapsed() {
    const session = this._healSession;
    return session ? session.duration - session.timeRemaining : null;
  }

  clearAllHexelixirs() {
    this.hexelixirs.forEach((item) => {
      this.gridSystem.removeHexelixir(item.q, item.r);
    });
    this.hexelixirs.clear();
    this.activatingHexelixirs.clear();
    this._healSession = null;
    this._activeHealLinks.length = 0;
  }
}
