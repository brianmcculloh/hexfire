import { CONFIG } from '../config.js';
import { setLocalStorageItemWithRetry } from '../utils/localStorageQuota.js';
import { closeModalOverlay, openModalOverlay } from '../utils/modal.js';

const COLLECTION_HUB_MODAL_ID = 'menuCollectionHubModal';
import { mountInfoScreenHero } from '../utils/infoScreenHero.js';
import { BTN_CHEV_BACK_HTML } from '../utils/buttonChevron.js';

const STORAGE_KEY = 'hexfire_achievements_v1';

const COMBO_RANK = { giant: 1, monster: 2, ludicrous: 3, god: 4 };

/**
 * Ids are stable API names (map 1:1 to Steamworks achievement ids later).
 * `goal` + `counter` make an achievement progress-tracked across runs.
 * `icon` is any image path; it's shown in the list and the unlock toast.
 */
export const ACHIEVEMENTS = [
  { id: 'WAVE_GROUP_1', category: 'Progress', name: 'Meadow Warden', desc: 'Complete wave group 1.', icon: 'assets/images/items/award-defender.png' },
  { id: 'WAVE_GROUP_5', category: 'Progress', name: 'Seasoned Defender', desc: 'Complete wave group 5.', icon: 'assets/images/items/award-protector.png' },
  { id: 'WAVE_GROUP_10', category: 'Progress', name: 'Veteran of Hexalon', desc: 'Complete wave group 10.', icon: 'assets/images/items/award-hunter.png' },
  { id: 'CAMPAIGN_VICTORY', category: 'Progress', name: 'Savior of Hexalon', desc: 'Win the campaign.', icon: 'assets/images/items/town.png' },
  { id: 'LAST_REALM', category: 'Progress', name: 'Edge of the World', desc: 'Reach the final survival realm.', icon: 'assets/images/misc/torch.png' },

  { id: 'COMBO_GIANT', category: 'Combos', name: 'Giant Combo', desc: 'Land a giant fire combo.', icon: 'assets/images/misc/combo_fire.png' },
  { id: 'COMBO_MONSTER', category: 'Combos', name: 'Monster Combo', desc: 'Land a monster fire combo.', icon: 'assets/images/misc/fire_orange.png' },
  { id: 'COMBO_LUDICROUS', category: 'Combos', name: 'Ludicrous Combo', desc: 'Land a ludicrous fire combo.', icon: 'assets/images/misc/fire_red.png' },
  { id: 'COMBO_GOD', category: 'Combos', name: 'God Combo', desc: 'Land a god fire combo.', icon: 'assets/images/misc/fire_blue.png' },
  { id: 'VORTEX_MEGA', category: 'Combos', name: 'Vortex Breaker', desc: 'Chain a Mega vortex combo (4+ vortexes).', icon: 'assets/images/misc/combo_vortex.png' },

  { id: 'PERFECT_WAVE', category: 'Mastery', name: 'Flawless', desc: 'Earn a perfect wave.', icon: 'assets/images/misc/perfect.png' },
  { id: 'PERFECT_FIVE', category: 'Mastery', name: 'Perfectionist', desc: 'Earn 5 perfect waves in one run.', icon: 'assets/images/misc/star_perfect.png' },
  { id: 'UNTOUCHED_GROVE', category: 'Mastery', name: 'Untouched Grove', desc: 'Complete a wave in wave group 5 or later without the Ancient Grove taking damage.', icon: 'assets/images/items/shield.png' },
  { id: 'DOUBLE_FLUSH', category: 'Mastery', name: 'Double Flush', desc: 'Flood 2 dungeon entrances in a single wave.', icon: 'assets/images/items/dungeon_1.png' },

  { id: 'FIRES_1K', category: 'Lifetime', name: 'Firefighter', desc: 'Extinguish 1,000 fires across all runs.', icon: 'assets/images/misc/fires_extinguished.png', counter: 'fires', goal: 1000 },
  { id: 'FIRES_10K', category: 'Lifetime', name: 'Fire Marshal', desc: 'Extinguish 10,000 fires across all runs.', icon: 'assets/images/items/water_tank.png', counter: 'fires', goal: 10000 },
  { id: 'FIRES_100K', category: 'Lifetime', name: 'Water Lord', desc: 'Extinguish 100,000 fires across all runs.', icon: 'assets/images/items/water_vat.png', counter: 'fires', goal: 100000 },
];

const BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

let state = null;
let saveTimer = null;

function load() {
  if (state) return state;
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    state = parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    state = null;
  }
  if (!state) state = {};
  if (!state.unlocked || typeof state.unlocked !== 'object') state.unlocked = {};
  if (!state.counters || typeof state.counters !== 'object') state.counters = {};
  return state;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    setLocalStorageItemWithRetry(STORAGE_KEY, JSON.stringify(load()));
  } catch (e) {
    // ignore quota / privacy mode
  }
}

function saveSoon() {
  if (!saveTimer) saveTimer = setTimeout(save, 2000);
}

function isEligible(gameState) {
  if (!gameState || gameState.tutorialMode || gameState.wave?.isScenario) return false;
  if (CONFIG.ACHIEVEMENTS_ALLOW_DEBUG) return true;
  return !CONFIG.DEBUG_MODE && !gameState.runStats?.data?.debugModeUsed;
}

export function isAchievementUnlocked(id) {
  return !!load().unlocked[id];
}

export function getAchievementProgress(def) {
  if (!def?.counter) return null;
  const value = Math.max(0, Math.floor(Number(load().counters[def.counter]) || 0));
  return { value: Math.min(value, def.goal), goal: def.goal };
}

export function getAchievementSummary() {
  const unlocked = ACHIEVEMENTS.filter((a) => isAchievementUnlocked(a.id)).length;
  return { unlocked, total: ACHIEVEMENTS.length };
}

function unlock(id) {
  const s = load();
  if (!BY_ID[id] || s.unlocked[id]) return;
  s.unlocked[id] = Date.now();
  save();
  showAchievementToast(BY_ID[id]);
}

function bumpCounter(name, amount = 1) {
  const s = load();
  s.counters[name] = (Math.floor(Number(s.counters[name])) || 0) + amount;
  for (const def of ACHIEVEMENTS) {
    if (def.counter === name && s.counters[name] >= def.goal) unlock(def.id);
  }
  saveSoon();
}

/** Event hooks, called from RunStatsTracker. */
export const achievementEvents = {
  fireExtinguished(gameState) {
    if (!isEligible(gameState)) return;
    bumpCounter('fires');
  },
  combo(gameState, tierId) {
    if (!isEligible(gameState)) return;
    const rank = COMBO_RANK[String(tierId || '').toLowerCase()] || 0;
    if (rank >= 1) unlock('COMBO_GIANT');
    if (rank >= 2) unlock('COMBO_MONSTER');
    if (rank >= 3) unlock('COMBO_LUDICROUS');
    if (rank >= 4) unlock('COMBO_GOD');
  },
  vortexCombo(gameState, count) {
    if (!isEligible(gameState)) return;
    if (count >= 4) unlock('VORTEX_MEGA');
  },
  waveStars(gameState, row, starsByWave) {
    if (!isEligible(gameState) || !row?.perfect) return;
    unlock('PERFECT_WAVE');
    const perfects = (starsByWave || []).filter((r) => r?.perfect).length;
    if (perfects >= 5) unlock('PERFECT_FIVE');
  },
  dungeonFlooded(gameState, floodedThisWave) {
    if (!isEligible(gameState)) return;
    if (floodedThisWave >= 2) unlock('DOUBLE_FLUSH');
  },
  waveCompleted(gameState, waveGroup, groveDamage) {
    if (!isEligible(gameState)) return;
    if (waveGroup >= 5 && groveDamage <= 0) unlock('UNTOUCHED_GROVE');
  },
  waveGroupCompleted(gameState, waveGroup) {
    if (!isEligible(gameState)) return;
    if (waveGroup >= 1) unlock('WAVE_GROUP_1');
    if (waveGroup >= 5) unlock('WAVE_GROUP_5');
    if (waveGroup >= 10) unlock('WAVE_GROUP_10');
  },
  reachedLastRealm(gameState) {
    if (!isEligible(gameState)) return;
    unlock('LAST_REALM');
  },
  campaignVictory(gameState) {
    if (!isEligible(gameState)) return;
    unlock('CAMPAIGN_VICTORY');
  },
};

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { if (saveTimer) save(); });
}

// ---------------------------------------------------------------------------
// UI: unlock toast + achievements list modal

const toastQueue = [];
let toastActive = false;

function showAchievementToast(def) {
  if (typeof document === 'undefined') return;
  toastQueue.push(def);
  if (!toastActive) nextToast();
}

function nextToast() {
  const def = toastQueue.shift();
  if (!def) {
    toastActive = false;
    return;
  }
  toastActive = true;
  const el = document.createElement('div');
  el.className = 'achievement-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <img class="achievement-toast-icon" src="${def.icon}" alt="">
    <div class="achievement-toast-text">
      <span class="achievement-toast-kicker">Achievement unlocked</span>
      <span class="achievement-toast-name">${def.name}</span>
      <span class="achievement-toast-desc">${def.desc}</span>
    </div>`;
  document.body.appendChild(el);
  if (window.AudioManager) window.AudioManager.playSFX('achievement_unlocked');
  setTimeout(() => el.classList.add('achievement-toast--out'), 4200);
  setTimeout(() => {
    el.remove();
    nextToast();
  }, 4700);
}

function renderAchievementList() {
  const { unlocked, total } = getAchievementSummary();
  const categories = [...new Set(ACHIEVEMENTS.map((a) => a.category))];
  const sections = categories.map((cat) => {
    const cards = ACHIEVEMENTS.filter((a) => a.category === cat).map((a) => {
      const done = isAchievementUnlocked(a.id);
      const progress = !done ? getAchievementProgress(a) : null;
      const bar = progress
        ? `<div class="achievement-progress"><div class="achievement-progress-fill" style="width:${(progress.value / progress.goal) * 100}%"></div><span>${progress.value.toLocaleString()} / ${progress.goal.toLocaleString()}</span></div>`
        : '';
      return `
        <div class="achievement-card${done ? ' achievement-card--unlocked' : ''}">
          <img class="achievement-card-icon" src="${a.icon}" alt="">
          <div class="achievement-card-text">
            <span class="achievement-card-name">${a.name}</span>
            <span class="achievement-card-desc">${a.desc}</span>
            ${bar}
          </div>
        </div>`;
    }).join('');
    return `<div class="achievement-section"><div class="achievement-section-title">${cat}</div><div class="achievement-grid">${cards}</div></div>`;
  }).join('');
  return `
    <div class="framed-game-screen-header">
      <div class="hud-banner hud-banner--yellow" aria-hidden="true"></div>
      <div class="framed-game-screen-header-inner">
        <img src="assets/images/ui/achievements.png" alt="" class="specialty-plans-icon">
        <h2 class="framed-game-screen-title">Achievements</h2>
      </div>
    </div>
    <p class="framed-game-screen-blurb achievements-count">${unlocked} / ${total} unlocked</p>
    <div class="hud-card hud-card--feature framed-game-screen-panel achievements-panel">${sections}</div>
    <div class="modal-choices framed-game-screen-footer">
      <button type="button" class="choice-btn splash-btn cta-button achievements-close-btn">${BTN_CHEV_BACK_HTML}<span>Back</span></button>
    </div>`;
}

function ensureAchievementsModalOverlay() {
  let overlay = document.getElementById('achievementsModal');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'achievementsModal';
    overlay.className = 'modal-overlay achievements-overlay menu-browse-overlay menu-browse-leaf';
    overlay.setAttribute('aria-hidden', 'true');
    document.body.appendChild(overlay);
  }
  return overlay;
}

function handleAchievementsModalBack() {
  const collectionHub = document.getElementById(COLLECTION_HUB_MODAL_ID);
  const reopenCompendium = collectionHub?.classList.contains('active');
  closeAchievementsModal(() => {
    if (reopenCompendium && collectionHub && !collectionHub.classList.contains('active')) {
      openModalOverlay(collectionHub);
    }
  });
}

export function wireAchievementsModal() {
  const overlay = ensureAchievementsModalOverlay();
  if (overlay.dataset.achievementsCloseBound === '1') return;
  overlay.dataset.achievementsCloseBound = '1';
  overlay.addEventListener('click', (e) => {
    const btn = e.target.closest('.achievements-close-btn');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('button1');
    }
    handleAchievementsModalBack();
  });
}

export function openAchievementsModal() {
  const overlay = ensureAchievementsModalOverlay();
  overlay.innerHTML = `<div class="framed-game-screen framed-game-screen--yellow achievements-screen">${renderAchievementList()}</div>`;
  overlay.setAttribute('aria-hidden', 'false');
  openModalOverlay(overlay);
  mountInfoScreenHero(overlay, 'achievements');
}

export function closeAchievementsModal(onDone) {
  const overlay = document.getElementById('achievementsModal');
  if (!overlay) {
    onDone?.();
    return;
  }
  closeModalOverlay(overlay, {
    onDone: () => {
      overlay.setAttribute('aria-hidden', 'true');
      onDone?.();
    },
  });
}

function pickRandomAchievement(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Debug: unlock a random achievement the player has not earned yet (persists and shows the toast).
 * When every achievement is already unlocked, replay the toast for a random one without changing save data.
 * @returns {{ def: object, replayed: boolean } | null}
 */
export function debugUnlockRandomAchievement() {
  if (ACHIEVEMENTS.length === 0) return null;
  const locked = ACHIEVEMENTS.filter((a) => !isAchievementUnlocked(a.id));
  if (locked.length > 0) {
    const def = pickRandomAchievement(locked);
    unlock(def.id);
    return { def, replayed: false };
  }
  const def = pickRandomAchievement(ACHIEVEMENTS);
  showAchievementToast(def);
  return { def, replayed: true };
}

/** Debug: wipe unlocked achievements and lifetime counters from local storage. */
export function resetAchievements() {
  clearTimeout(saveTimer);
  saveTimer = null;
  state = { unlocked: {}, counters: {} };
  try {
    setLocalStorageItemWithRetry(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    // ignore quota / privacy mode
  }
}
