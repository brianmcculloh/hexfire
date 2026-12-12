// Notification System - Floating XP text and visual effects

import { CONFIG, getFireTypeDisplayColor } from '../config.js';
import { createComboBurst } from './comboFloatFx.js';

const MAP_FLOAT_FONT = '"Luckiest Guy", Impact, sans-serif';
if (typeof document !== 'undefined' && document.fonts?.load) {
  document.fonts.load(`400 26px ${MAP_FLOAT_FONT}`).catch(() => {});
  document.fonts.load(`400 20px ${MAP_FLOAT_FONT}`).catch(() => {});
}

/**
 * @param {unknown} value
 * @param {boolean} [legacyDisabled]
 * @returns {'all'|'critical'|'none'}
 */
export function normalizeNotificationLevel(value, legacyDisabled = false) {
  if (value === 'all' || value === 'critical' || value === 'none') return value;
  return legacyDisabled === true ? 'none' : 'all';
}

/**
 * @returns {'all'|'critical'|'none'}
 */
export function getNotificationLevel() {
  return normalizeNotificationLevel(CONFIG.NOTIFICATION_LEVEL, CONFIG.DISABLE_NOTIFICATIONS === true);
}

/**
 * Confirm a debug, reset, or clear action. Marked critical so it still shows
 * when notifications are set to Critical.
 * @param {string} message
 * @param {'negative'|'positive'|'neutral'|'warning'} [tone='positive']
 * @param {number} [displayDurationMs=2500]
 */
export function showActionToast(message, tone = 'positive', displayDurationMs = 2500) {
  const ns = typeof window !== 'undefined' ? window.gameState?.notificationSystem : null;
  ns?.showToast?.(message, displayDurationMs, tone, { critical: true });
}

export class NotificationSystem {
  constructor() {
    this.notifications = [];
    this.nextId = 0;
    
    // Toast notification queue
    this.toastQueue = [];
    this.activeToasts = [];
    this.toastContainer = null;
    // Initialize container when DOM is ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.initializeToastContainer());
    } else {
      this.initializeToastContainer();
    }
  }

  /**
   * Initialize the toast notification container
   */
  initializeToastContainer() {
    let el = document.getElementById('toast-notification-container');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast-notification-container';
      el.className = 'toast-notification-container';
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    } else if (el.parentNode !== document.body) {
      document.body.appendChild(el);
    }
    this.toastContainer = el;
  }

  /**
   * Show a toast notification message
   * @param {string} message - The message to display
   * @param {number} [displayDurationMs=3000] - How long the toast stays visible before fading
   * @param {'negative'|'positive'|'neutral'|'warning'} [tone='neutral'] - Visual theme: bad / good / info / caution (yellow)
   * @param {{ critical?: boolean }|boolean} [options] - `{ critical: true }` keeps the toast on the Critical setting
   */
  showToast(message, displayDurationMs = 3000, tone = 'neutral', options = {}) {
    const level = getNotificationLevel();
    if (level === 'none') return;
    const critical = options === true || options?.critical === true;
    if (level === 'critical' && !critical) return;

    if (!this.toastContainer) {
      this.initializeToastContainer();
    }

    const safeTone =
      tone === 'negative' || tone === 'positive' || tone === 'neutral' || tone === 'warning'
        ? tone
        : 'neutral';
    
    const toastId = this.nextId++;
    const toast = {
      id: toastId,
      message,
      startTime: Date.now(),
      displayDuration: displayDurationMs,
      fadeInDuration: 300, // 300ms fade in
      fadeOutDuration: 300, // 300ms fade out
      tone: safeTone,
    };
    
    // Create toast element
    const toastElement = document.createElement('div');
    toastElement.className = `toast-notification toast-tone-${safeTone}`;
    toastElement.id = `toast-${toastId}`;
    toastElement.textContent = message;
    
    // Keep the stack short: drop the oldest when spammed (e.g. repeated debug actions).
    const MAX_TOASTS = 5;
    while (this.activeToasts.length >= MAX_TOASTS) {
      const oldest = this.activeToasts.shift();
      oldest.element?.remove();
    }

    // Add to container
    this.toastContainer.appendChild(toastElement);
    this.activeToasts.push({ ...toast, element: toastElement });
    
    // Trigger fade-in animation
    requestAnimationFrame(() => {
      toastElement.classList.add('toast-visible');
    });
    
    // Schedule removal
    setTimeout(() => {
      this.removeToast(toastId);
    }, toast.displayDuration + toast.fadeInDuration);
  }

  /**
   * Remove all active toast notifications immediately.
   */
  clearToasts() {
    const toasts = [...this.activeToasts];
    for (const toast of toasts) {
      if (toast.element && toast.element.parentNode) {
        toast.element.parentNode.removeChild(toast.element);
      }
    }
    this.activeToasts = [];
    if (this.toastContainer) {
      this.toastContainer.innerHTML = '';
    }
  }

  /**
   * Immediately remove any active toast whose message matches (no fade).
   * Used to overwrite a prior alert with a more urgent one.
   * @param {string} message
   */
  dismissToastsWithMessage(message) {
    if (!message) return;
    const toasts = [...this.activeToasts];
    for (const toast of toasts) {
      if (toast.message !== message) continue;
      if (toast.element && toast.element.parentNode) {
        toast.element.parentNode.removeChild(toast.element);
      }
      this.activeToasts = this.activeToasts.filter((t) => t.id !== toast.id);
    }
  }

  /**
   * Remove a toast notification
   * @param {number} toastId - ID of the toast to remove
   */
  removeToast(toastId) {
    const index = this.activeToasts.findIndex(t => t.id === toastId);
    if (index === -1) return;
    
    const toast = this.activeToasts[index];
    toast.element.classList.remove('toast-visible');
    toast.element.classList.add('toast-fading');
    
    // Remove from DOM after fade out
    setTimeout(() => {
      if (toast.element && toast.element.parentNode) {
        toast.element.parentNode.removeChild(toast.element);
      }
      this.activeToasts = this.activeToasts.filter(t => t.id !== toastId);
    }, 300); // Match fadeOutDuration
  }

  /**
   * Create a floating XP notification
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {number} xp - XP amount
   * @param {string} fireType - Fire type that was extinguished (for color matching)
   */
  addXPNotification(q, r, xp, fireType) {
    // Get fire color based on fire type
    const color = getFireTypeDisplayColor(fireType) || '#FF00FF';
    
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: `+${xp} XP`,
      color: color, // Color matches the fire type that was extinguished
      life: 0, // Time alive in seconds
      maxLife: 1.5, // Total duration
    });
  }

  /**
   * Floating combo flourish (same motion as XP text, larger type).
   * @param {number} q - Hex q (may be fractional for group centroid)
   * @param {number} r - Hex r (may be fractional for group centroid)
   * @param {string} text - Combo phrase
   * @param {string} color - Hex color for the phrase and bonus XP line
   * @param {number} [xp] - Boosted combo XP awarded (shown under the phrase)
   * @param {'fire'|'vortex'} [comboKind] - Which combo icon floats above the phrase
   * @param {number} [power] - 0–1 tier strength; bigger combos get a bigger flourish and stay up longer
   */
  addComboNotification(q, r, text, color, xp = 0, comboKind = 'fire', power = 0.5) {
    const displayText = String(text || '').toUpperCase();
    const xpAmount = Math.max(0, Math.round(Number(xp)) || 0);
    const tint = color || '#00F0FF';
    const kind = comboKind === 'vortex' ? 'vortex' : 'fire';
    const comboPower = Math.max(0, Math.min(1, Number(power) || 0));
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: displayText,
      color: tint,
      life: 0,
      maxLife: (CONFIG.COMBO_FLOAT_DURATION_SEC ?? 2.0) + comboPower,
      isCombo: true,
      comboKind: kind,
      comboPower,
      comboXp: xpAmount,
      comboXpText: xpAmount > 0 ? `+${xpAmount.toLocaleString()} XP` : '',
      comboBurst: createComboBurst(this.nextId, tint),
    });
  }

  /**
   * First fire spread onto the grove this wave. Same motion as XP text; short hold then fade.
   * @param {number} q
   * @param {number} r
   * @param {string} [color]
   */
  addGroveSealBrokenNotification(q, r, color = '#FF7373') {
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: 'SEAL BROKEN',
      lines: ['SEAL', 'BROKEN'],
      color,
      life: 0,
      maxLife: 1.7,
      isGroveSeal: true,
    });
  }

  /**
   * Create a floating currency notification
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {number} amount - Currency amount
   */
  addCurrencyNotification(q, r, amount) {
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: `+$${amount}`,
      color: '#00FF88', // Green color for currency
      life: 0, // Time alive in seconds
      maxLife: 1.5, // Total duration
    });
  }

  /**
   * Floating text for XP picked up from the map (mystery box drops)
   * @param {number} q - Hex q
   * @param {number} r - Hex r
   * @param {number} amount - Boosted XP shown (should match what was added)
   */
  addMapBonusXpNotification(q, r, amount) {
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: `+${amount} XP`,
      color: '#7DD3FC',
      life: 0,
      maxLife: 1.5,
    });
  }

  /**
   * Create a floating movement token notification
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   */
  addMovementTokenNotification(q, r) {
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: '+1 token',
      color: '#3FF0D9', // Cyan color for movement tokens
      life: 0, // Time alive in seconds
      maxLife: 1.5, // Total duration
    });
  }

  /**
   * Create a floating shield notification
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {number} level - Shield level (1-4)
   */
  addShieldNotification(q, r, level) {
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: `Shield Lv${level}`,
      color: CONFIG.COLOR_SHIELD,
      life: 0,
      maxLife: 1.5,
    });
  }

  /**
   * Create a floating upgrade plan notification
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   */
  addUpgradePlanNotification(q, r) {
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: '+1 upgrade',
      color: '#ff67e7', // Pink color for upgrade plans
      life: 0,
      maxLife: 1.5,
    });
  }

  /**
   * Floating item graphic at a hex when a Burning Vault reward appears (spawn only; not used for other drops or collection).
   * @param {number} q
   * @param {number} r
   * @param {{ spriteCategory: 'items' | 'power_ups', spriteFilename: string }} spec
   */
  addBurningVaultRewardSpawnPreview(q, r, spec) {
    if (!spec?.spriteFilename) return;
    const cat = spec.spriteCategory === 'power_ups' ? 'power_ups' : 'items';
    this.notifications.push({
      id: this.nextId++,
      q,
      r,
      text: '',
      color: '#ffffff',
      life: 0,
      maxLife: 1.5,
      isBurningVaultSpawnPreview: true,
      spriteCategory: cat,
      spriteFilename: spec.spriteFilename,
    });
  }

  /**
   * Floating pickup sprite when a map item is collected (same motion as burning vault preview / XP text).
   * @param {number} q
   * @param {number} r
   * @param {{ spriteCategory: 'items' | 'power_ups' | 'artifacts', spriteFilename: string, valueText?: string, valueColor?: string }} spec
   */
  addMapCollectedSpriteFloat(q, r, spec) {
    if (!spec?.spriteFilename) return;
    const cat =
      spec.spriteCategory === 'power_ups'
        ? 'power_ups'
        : spec.spriteCategory === 'artifacts'
          ? 'artifacts'
          : spec.spriteCategory === 'towers'
            ? 'towers'
            : 'items';
    const notif = {
      id: this.nextId++,
      q,
      r,
      text: '',
      color: '#ffffff',
      life: 0,
      maxLife: 1.5,
      isMapCollectSpriteFloat: true,
      spriteCategory: cat,
      spriteFilename: spec.spriteFilename,
    };
    if (spec.valueText) {
      notif.valueText = String(spec.valueText);
      notif.valueColor = spec.valueColor || '#ffffff';
    }
    this.notifications.push(notif);
  }

  /**
   * Update notifications per frame (for smooth 60fps animation)
   * @param {number} deltaTime - Time elapsed in seconds
   */
  updateFrame(deltaTime) {
    // Update life and remove expired notifications
    this.notifications = this.notifications.filter(notif => {
      notif.life += deltaTime;
      return notif.life < notif.maxLife;
    });
  }

  /**
   * Create a floating boss ability notification (from screen position, not hex)
   * @param {string} abilityName - Name of the boss ability (e.g., "SCATTER STRIKE")
   * @param {number} screenX - Screen X coordinate (null for bottom right)
   * @param {number} screenY - Screen Y coordinate (null for bottom right)
   */
  addBossAbilityNotification(abilityName, screenX = null, screenY = null) {
    // Default to bottom right corner of canvas if coordinates not provided
    // This is where the boss sprite will appear later
    let finalX, finalY;
    
    if (screenX !== null && screenY !== null) {
      finalX = screenX;
      finalY = screenY;
    } else {
      // Calculate bottom right corner of canvas (use CSS dimensions, not actual pixel dimensions)
      const canvas = document.getElementById('gameCanvas');
      if (canvas) {
        // Canvas has DPR scaling, so use CSS dimensions
        const cssWidth = canvas.clientWidth || (window.innerWidth - 340);
        const cssHeight = canvas.clientHeight || window.innerHeight;
        finalX = cssWidth - 150; // 150px from right edge (CSS pixels)
        finalY = cssHeight - 150; // 150px from bottom edge (CSS pixels)
      } else {
        // Fallback to window dimensions if canvas not found
        finalX = (window.innerWidth - 340) - 150; // Account for side panel
        finalY = window.innerHeight - 150;
      }
    }
    
    this.notifications.push({
      id: this.nextId++,
      q: null, // Use screen coordinates instead
      r: null,
      screenX: finalX, // Screen X coordinate (CSS pixels)
      screenY: finalY, // Screen Y coordinate (CSS pixels)
      text: abilityName,
      color: '#FF4444', // Red/orange color for boss abilities
      life: 0, // Time alive in seconds
      maxLife: 3.0, // Longer duration than XP notifications (3 seconds)
      isBossAbility: true, // Flag to indicate this is a boss ability notification
    });
  }

  /**
   * Get all active notifications
   * @returns {Array} Active notifications
   */
  getNotifications() {
    return this.notifications;
  }

  /**
   * Clear all notifications
   */
  clear() {
    this.notifications = [];
  }
}

