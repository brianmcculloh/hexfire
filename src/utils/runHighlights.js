import { CONFIG } from '../config.js';
import { getRunHistoryFromStorage } from '../systems/runStatsSystem.js';
import { setLocalStorageItemWithRetry } from './localStorageQuota.js';

const BESTS_KEY = 'hexfire_personal_bests_v1';
const BEST_KEYS = ['finalScore', 'finalWave', 'bestCombo', 'bestVortex'];

function toCount(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

function seedBestsFromHistory() {
  const bests = { finalScore: 0, finalWave: 0, bestCombo: 0, bestVortex: 0 };
  for (const entry of getRunHistoryFromStorage()) {
    const s = entry?.summary;
    if (!s || s.debugModeUsed) continue;
    bests.finalScore = Math.max(bests.finalScore, toCount(s.finalScore));
    bests.finalWave = Math.max(bests.finalWave, toCount(s.finalWave));
    bests.bestCombo = Math.max(bests.bestCombo, toCount(s.highestComboHexCount));
    bests.bestVortex = Math.max(bests.bestVortex, toCount(s.highestVortexComboCount));
  }
  return bests;
}

function loadBests() {
  try {
    const raw = localStorage.getItem(BESTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (e) {
    // fall through to seeding
  }
  return seedBestsFromHistory();
}

/**
 * Compare this run against stored personal bests and persist any improvements.
 * Must run before the finished run is appended to run history (history seeds the first read).
 * @returns {Set<string>} keys from BEST_KEYS that this run beat
 */
function recordPersonalBests(values, { eligible }) {
  const beaten = new Set();
  if (!eligible) return beaten;
  const bests = loadBests();
  for (const key of BEST_KEYS) {
    const v = toCount(values[key]);
    if (v > 0 && v > toCount(bests[key])) {
      beaten.add(key);
      bests[key] = v;
    }
  }
  try {
    setLocalStorageItemWithRetry(BESTS_KEY, JSON.stringify(bests));
  } catch (e) {
    // ignore quota / privacy mode
  }
  return beaten;
}

function tierShortName(text) {
  const name = String(text || '').replace(/vortex/i, '').replace(/combo!?/i, '').trim();
  return name ? name.replace(/\b\w/g, (c) => c.toUpperCase()) : '';
}

/**
 * Snapshot the run's highlight numbers and record personal bests.
 * @param {object} gameState
 * @param {{ finalScore: number, finalWave: number }} meta
 */
export function collectRunHighlights(gameState, meta) {
  const data = gameState?.runStats?.data || {};
  const comboTier = (CONFIG.COMBO_TIERS || []).find((t) => t.id === data.highestComboTierId);
  const vortexTier = (CONFIG.VORTEX_COMBO_TIERS || []).find((t) => t.id === data.highestVortexComboTierId);
  const values = {
    finalScore: toCount(meta.finalScore),
    finalWave: toCount(meta.finalWave),
    bestCombo: toCount(data.highestComboHexCount),
    bestVortex: toCount(data.highestVortexComboCount),
    towersBuilt: Array.isArray(data.towerPlacements) ? data.towerPlacements.length : 0,
  };
  const eligible = !gameState?.wave?.isScenario && !gameState?.tutorialMode && !data.debugModeUsed;
  const newBests = recordPersonalBests(values, { eligible });
  return {
    values,
    newBests,
    comboTier: comboTier ? { name: tierShortName(comboTier.text), color: comboTier.color } : null,
    vortexTier: vortexTier ? { name: tierShortName(vortexTier.text), color: vortexTier.color } : null,
  };
}

function card({ key, label, value, unit = '', sub = '', color = '', newBest = false, empty = false }) {
  const style = color ? ` style="--hl-color:${color}"` : '';
  const valueHtml = empty
    ? '<span class="run-highlight-value run-highlight-value--empty">—</span>'
    : `<span class="run-highlight-value"><span class="run-highlight-count" data-count="${value}">${value.toLocaleString()}</span>${unit}</span>`;
  return `
    <div class="run-highlight-card${newBest ? ' run-highlight-card--best' : ''}${empty ? ' run-highlight-card--empty' : ''}" data-key="${key}"${style}>
      ${newBest ? '<span class="run-highlight-best">New best!</span>' : ''}
      <span class="run-highlight-label">${label}</span>
      ${valueHtml}
      <span class="run-highlight-sub">${sub}</span>
    </div>`;
}

export function buildRunHighlightsHtml(highlights) {
  if (!highlights) return '';
  const { values, newBests, comboTier, vortexTier } = highlights;
  const cards = [
    card({
      key: 'finalScore',
      label: 'Score',
      value: values.finalScore,
      sub: `Wave ${values.finalWave.toLocaleString()}`,
      color: '#ffd166',
      newBest: newBests.has('finalScore') || newBests.has('finalWave'),
    }),
    card({
      key: 'bestCombo',
      label: 'Combo',
      value: values.bestCombo,
      unit: '<small>hexes</small>',
      sub: comboTier ? comboTier.name : '61+ linked fires',
      color: comboTier?.color || '#28DFFF',
      newBest: newBests.has('bestCombo'),
      empty: values.bestCombo <= 0,
    }),
    card({
      key: 'bestVortex',
      label: 'Vortex',
      value: values.bestVortex,
      unit: '<small>×</small>',
      sub: vortexTier ? `${vortexTier.name} chain` : 'Chain vortex kills',
      color: vortexTier?.color || '#c77dff',
      newBest: newBests.has('bestVortex'),
      empty: values.bestVortex <= 0,
    }),
    card({
      key: 'towersBuilt',
      label: 'Towers',
      value: values.towersBuilt,
      sub: values.towersBuilt > 0 ? 'built' : 'none placed',
      color: '#00ff88',
      empty: values.towersBuilt <= 0,
    }),
  ];
  return `
    <div class="run-highlights">
      <div class="run-highlights-title">Run highlights</div>
      <div class="run-highlights-grid">${cards.join('')}</div>
    </div>`;
}

/**
 * Stagger the cards in and count their numbers up once the ending modal has faded in.
 * @param {HTMLElement|null} root - element containing `.run-highlights`
 * @param {number} delayMs
 * @param {{ countUp?: boolean }} [options]
 */
export function playRunHighlightsReveal(root, delayMs = 0, { countUp = true } = {}) {
  const wrap = root?.querySelector?.('.run-highlights');
  if (!wrap) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  wrap.style.setProperty('--hl-delay', `${reduce ? 0 : delayMs}ms`);
  wrap.classList.remove('run-highlights--reveal');
  void wrap.offsetWidth;
  wrap.classList.add('run-highlights--reveal');
  if (reduce || !countUp) return;

  const counters = [...wrap.querySelectorAll('.run-highlight-count')];
  counters.forEach((el) => { el.textContent = '0'; });
  const start = () => {
    const t0 = performance.now();
    const dur = 1100;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      for (const el of counters) {
        const target = Number(el.dataset.count) || 0;
        el.textContent = Math.round(target * eased).toLocaleString();
      }
      if (t < 1 && wrap.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  setTimeout(start, delayMs + 250);
}
