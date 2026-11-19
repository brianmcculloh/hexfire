// E.M.P. System — map-wide electro-magnetic pulse consumable

import { CONFIG } from '../config.js';
import { getHexesInRing, hexDistance } from '../utils/hexMath.js';
import { beginWaterHitPass, endWaterHitPass } from '../utils/waterHitPass.js';

let empIdCounter = 0;

export class EmpSystem {
  constructor(gridSystem, fireSystem, gameState) {
    this.gridSystem = gridSystem;
    this.fireSystem = fireSystem;
    this.gameState = gameState;
    /** @type {Map<string, object>} */
    this.emps = new Map();
    /** @type {Map<string, { emp: object, timeRemaining: number }>} */
    this.explodingEmps = new Map();
    /** @type {Array<{ dueAt: number, q: number, r: number, ring: number, fromQ: number, fromR: number }>} */
    this.pendingRingJobs = [];
    this.onFireExtinguished = null;
  }

  /**
   * @param {number} q
   * @param {number} r
   * @returns {string|null}
   */
  placeEmp(q, r) {
    if (!this.canPlaceEmp(q, r)) return null;

    const empId = `emp_${empIdCounter++}`;
    const emp = {
      id: empId,
      q,
      r,
      isActive: true,
      triggered: false,
    };

    this.emps.set(empId, emp);
    this.gridSystem.placeEmp(q, r, empId);
    this.triggerExplosion(emp);
    return empId;
  }

  canPlaceEmp(q, r) {
    return this.gridSystem.canPlaceEmp(q, r);
  }

  triggerExplosion(emp) {
    if (!emp || emp.triggered || !emp.isActive) return;
    emp.triggered = true;
    this.explodingEmps.set(emp.id, {
      emp,
      timeRemaining: Math.max(0, Number(CONFIG.EMP_EXPLOSION_DELAY) || 4),
    });
  }

  resetPendingExplosions() {
    this.explodingEmps.forEach((entry) => {
      if (entry?.emp) entry.emp.triggered = false;
    });
    this.explodingEmps.clear();
    this.pendingRingJobs = [];
  }

  flushRingJobs() {
    if (!this.pendingRingJobs.length) return;
    const jobs = this.pendingRingJobs;
    this.pendingRingJobs = [];
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    for (const job of jobs) {
      job.dueAt = now;
      this._executeRingJob(job);
    }
  }

  /**
   * @param {number} deltaTime seconds
   */
  update(deltaTime) {
    const dt = Math.max(0, Number(deltaTime) || 0);
    if (dt <= 0) return;

    const bombsToDetonate = [];
    this.explodingEmps.forEach((entry, empId) => {
      entry.timeRemaining -= dt;
      if (entry.timeRemaining <= 0) bombsToDetonate.push(empId);
    });
    bombsToDetonate.forEach((empId) => {
      const entry = this.explodingEmps.get(empId);
      this.explodingEmps.delete(empId);
      if (entry?.emp) this._beginMapBlast(entry.emp);
    });

    if (!this.pendingRingJobs.length) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const waiting = [];
    for (const job of this.pendingRingJobs) {
      if (now < job.dueAt) {
        waiting.push(job);
        continue;
      }
      this._executeRingJob(job);
    }
    this.pendingRingJobs = waiting;
  }

  _getMaxRingFrom(q, r) {
    let max = 0;
    for (const hex of this.gridSystem.getAllHexes()) {
      max = Math.max(max, hexDistance(q, r, hex.q, hex.r));
    }
    return max;
  }

  _beginMapBlast(emp) {
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('emp', { volume: 0.85, volumeMultiplier: 1.5, dedupeMs: 80 });
    }
    try {
      this.gameState.renderer?.spawnEmpBlastOriginFlash?.(emp.q, emp.r);
    } catch (e) {
      // ignore render side errors
    }

    const maxRing = this._getMaxRingFrom(emp.q, emp.r);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const stepMs = Math.max(12, Math.floor(Number(CONFIG.EMP_RING_STEP_MS) || 38));

    for (let ring = 0; ring <= maxRing; ring++) {
      this.pendingRingJobs.push({
        dueAt: now + ring * stepMs,
        q: emp.q,
        r: emp.r,
        ring,
        fromQ: emp.q,
        fromR: emp.r,
        empId: emp.id,
      });
    }

    emp.triggered = false;
    emp.isActive = false;
    this.removeEmp(emp.id);
  }

  _executeRingJob(job) {
    beginWaterHitPass(this.gameState);
    try {
      this._executeRingJobInner(job);
    } finally {
      endWaterHitPass(this.gameState);
    }
  }

  _executeRingJobInner(job) {
    const { q, r, ring, fromQ, fromR } = job;
    const hexes = getHexesInRing(q, r, ring).filter((hex) => this.gridSystem.getHex(hex.q, hex.r));
    try {
      this.gameState.renderer?.spawnEmpShockwaveRing?.(fromQ, fromR, ring);
    } catch (e) {
      // ignore render side errors
    }

    const power = Math.max(1, Number(CONFIG.EMP_EXTINGUISH_POWER) || 999999);

    hexes.forEach((hexCoord) => {
      const hex = this.gridSystem.getHex(hexCoord.q, hexCoord.r);
      if (!hex) return;

      if (ring > 0) {
        try {
          this.gameState.renderer?.spawnEmpExtinguishArc?.(fromQ, fromR, hexCoord.q, hexCoord.r);
        } catch (e) {
          // ignore render side errors
        }
      }

      if (hex.isBurning) {
        const fireType = hex.fireType;
        hex.isBeingSprayed = true;
        const extinguished = this.fireSystem.extinguishHex(hexCoord.q, hexCoord.r, power);
        if (extinguished && this.onFireExtinguished) {
          this.onFireExtinguished(fireType, hexCoord.q, hexCoord.r);
        }
      }

      if (hex.hasVortex) {
        const vortex = this.gameState.vortexSystem?.getItemAt?.(hexCoord.q, hexCoord.r);
        if (vortex?.isActive) {
          hex.isBeingSprayed = true;
          this.gameState.vortexSystem.extinguishVortex(vortex);
        }
      }
    });
  }

  removeEmp(empId) {
    const emp = this.emps.get(empId);
    if (!emp) return;
    this.gridSystem.removeEmp(emp.q, emp.r);
    this.emps.delete(empId);
    this.explodingEmps.delete(empId);
  }

  /**
   * Return a placed E.M.P. to inventory (e.g. placement phase right-click).
   * @param {string} empId
   * @returns {boolean}
   */
  storeEmpInInventory(empId) {
    const emp = this.getEmp(empId);
    if (!emp) return false;

    if (emp.triggered) {
      emp.triggered = false;
      this.explodingEmps.delete(empId);
    }

    this.removeEmp(empId);

    if (!this.gameState?.player?.inventory?.purchasedEmps) {
      this.gameState.player.inventory.purchasedEmps = [];
    }
    this.gameState.player.inventory.purchasedEmps.push({ type: 'emp' });
    return true;
  }

  getEmp(empId) {
    return this.emps.get(empId) || null;
  }

  getEmpAt(q, r) {
    const hex = this.gridSystem.getHex(q, r);
    if (!hex?.hasEmp) return null;
    return this.emps.get(hex.empId) || null;
  }

  getAllEmps() {
    return Array.from(this.emps.values());
  }

  getAllExplodingEmps() {
    return Array.from(this.explodingEmps.values());
  }

  clearAllEmps() {
    this.emps.forEach((emp) => {
      this.gridSystem.removeEmp(emp.q, emp.r);
    });
    this.emps.clear();
    this.explodingEmps.clear();
    this.pendingRingJobs = [];
  }

  setOnFireExtinguished(callback) {
    this.onFireExtinguished = callback;
  }
}
