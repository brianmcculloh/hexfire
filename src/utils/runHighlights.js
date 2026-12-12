import { CONFIG, getLevelTierSpritePath } from '../config.js';
import { getRunHistoryFromStorage } from '../systems/runStatsSystem.js';
import { PERFECT_MEDAL_SRC, STAR_FULL_SRC } from '../systems/starSystem.js';
import { assetUrl } from './assetUrl.js';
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
 * @returns {{ beaten: Set<string>, previous: Record<string, number> }} keys from BEST_KEYS
 *   that this run beat, and the bests as they stood before it
 */
function recordPersonalBests(values, { eligible }) {
  const beaten = new Set();
  const bests = loadBests();
  const previous = Object.fromEntries(BEST_KEYS.map((key) => [key, toCount(bests[key])]));
  if (!eligible) return { beaten, previous };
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
  return { beaten, previous };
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
  const { beaten: newBests, previous: previousBests } = recordPersonalBests(values, { eligible });
  return {
    values,
    newBests,
    previousBests,
    comboTier: comboTier ? { name: tierShortName(comboTier.text), color: comboTier.color } : null,
    vortexTier: vortexTier ? { name: tierShortName(vortexTier.text), color: vortexTier.color } : null,
  };
}

function card({ key, label, value, unit = '', sub = '', color = '', icon = '', meter = null, newBest = false, empty = false }) {
  const style = color ? ` style="--hl-color:${color}"` : '';
  const valueHtml = empty
    ? '<span class="run-highlight-value run-highlight-value--empty">—</span>'
    : `<span class="run-highlight-value"><span class="run-highlight-count" data-count="${value}">${value.toLocaleString()}</span>${unit}</span>`;
  const iconHtml = icon
    ? `<span class="run-highlight-icon"><img src="${assetUrl(icon)}" alt="" /></span>`
    : '';
  const meterHtml = meter != null
    ? `<span class="run-highlight-meter"><span style="--hl-fill:${Math.round(Math.max(0, Math.min(1, meter)) * 1000) / 10}%"></span></span>`
    : '';
  return `
    <div class="run-highlight-card${icon ? ' run-highlight-card--icon' : ''}${newBest ? ' run-highlight-card--best' : ''}${empty ? ' run-highlight-card--empty' : ''}" data-key="${key}"${style}>
      ${newBest ? '<span class="run-highlight-best">New best!</span>' : ''}
      ${iconHtml}
      <span class="run-highlight-label">${label}</span>
      ${valueHtml}
      <span class="run-highlight-sub">${sub}</span>
      ${meterHtml}
    </div>`;
}

/**
 * Highlight cards for the ending screens: the run's record (level, grove, stars, perfects)
 * on the first row, its feats (fires, combo, vortex, towers) on the second. The final
 * score has its own plaque on the screen, so it isn't repeated here.
 * @param {ReturnType<typeof collectRunHighlights>} highlights
 * @param {{ level: number, groveLevel: number, stars: number, starsPossible: number,
 *   perfects: number, wavesRated: number, fires: number }} record
 */
export function buildRunHighlightsHtml(highlights, record) {
  if (!highlights || !record) return '';
  const { values, newBests, comboTier, vortexTier } = highlights;
  const starsPossible = Math.max(0, record.starsPossible);
  const wavesRated = Math.max(0, record.wavesRated);
  const cards = [
    card({
      key: 'level',
      label: 'Level',
      value: record.level,
      sub: 'reached',
      color: '#b48bff',
      icon: getLevelTierSpritePath(record.level),
    }),
    card({
      key: 'groveLevel',
      label: 'Grove',
      value: record.groveLevel,
      unit: '<small>lv</small>',
      sub: 'Ancient Grove',
      color: '#5ff2a0',
      icon: 'assets/images/items/town.png',
    }),
    card({
      key: 'stars',
      label: 'Stars',
      value: record.stars,
      sub: starsPossible > 0 ? `of ${starsPossible.toLocaleString()}` : 'no waves rated',
      color: '#ffd34d',
      icon: STAR_FULL_SRC,
      meter: starsPossible > 0 ? record.stars / starsPossible : 0,
      empty: record.stars <= 0,
    }),
    card({
      key: 'perfects',
      label: 'Perfects',
      value: record.perfects,
      unit: '<small>×</small>',
      sub: wavesRated > 0 ? `of ${wavesRated.toLocaleString()} waves` : 'no waves rated',
      color: '#ff9f43',
      icon: PERFECT_MEDAL_SRC,
      meter: wavesRated > 0 ? record.perfects / wavesRated : 0,
      empty: record.perfects <= 0,
    }),
    card({
      key: 'fires',
      label: 'Fires',
      value: record.fires,
      sub: 'extinguished',
      color: '#28dfff',
      icon: 'assets/images/misc/fires_extinguished.png',
      empty: record.fires <= 0,
    }),
    card({
      key: 'bestCombo',
      label: 'Combo',
      value: values.bestCombo,
      unit: '<small>hexes</small>',
      sub: comboTier ? comboTier.name : '61+ linked fires',
      color: comboTier?.color || '#ff7a30',
      icon: 'assets/images/misc/combo_fire.png',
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
      icon: 'assets/images/misc/combo_vortex.png',
      newBest: newBests.has('bestVortex'),
      empty: values.bestVortex <= 0,
    }),
    card({
      key: 'towersBuilt',
      label: 'Towers',
      value: values.towersBuilt,
      sub: values.towersBuilt > 0 ? 'built' : 'none placed',
      color: '#8fb3ff',
      icon: 'assets/images/misc/hammer.png',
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
 * Stagger the ending screen in and count its numbers up once the modal has faded in.
 * @param {HTMLElement|null} root - element containing `.go-screen` (or a bare `.run-highlights`)
 * @param {number} delayMs
 * @param {{ countUp?: boolean }} [options]
 */
export function playRunHighlightsReveal(root, delayMs = 0, { countUp = true } = {}) {
  const wrap = root?.querySelector?.('.go-screen') || root?.querySelector?.('.run-highlights');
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
