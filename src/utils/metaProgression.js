import { CONFIG, getPowerUpGraphicFilename } from '../config.js';
import { escapeHtmlAttribute } from '../systems/waveGroupStatsBuilder.js';
import { assetUrl } from './assetUrl.js';

const META_ITEM_ALIASES = {
  bomber: 'bomber_tower',
  bomber_tower: 'bomber_tower',
  sentinel: 'sentinel_tower',
  sentinel_tower: 'sentinel_tower',
  perimeter: 'perimeter_tower',
  perimeter_tower: 'perimeter_tower',
  charge: 'charge_tower',
  charge_tower: 'charge_tower',
  hexalon_sample: 'hexalon_samples',
  hexalon_samples: 'hexalon_samples',
  burning_vault: 'burning_vaults',
  burning_vaults: 'burning_vaults',
  burning_chest: 'burning_vaults',
  burning_chests: 'burning_vaults',
  burning_crate: 'burning_vaults',
  burning_crates: 'burning_vaults',
  artifact: 'artifacts',
  artifacts: 'artifacts',
  sellback: 'tower_sellback',
  tower_sellback: 'tower_sellback',
  parts_voucher: 'parts_voucher',
  token_voucher: 'token_voucher',
  temp_power_up_spawn_boost: 'power_up_magnet',
  power_up_magnet: 'power_up_magnet',
  increased_rares: 'increased_rares',
  spread_resistance: 'water_tanks',
  water_tanks: 'water_tanks',
  fire_resistance: 'fire_resistance',
  supercharger: 'superchargers',
  superchargers: 'superchargers',
};

export function getMetaProgressionUnlockDefinitions() {
  return Object.entries(CONFIG.META_PROGRESSION_UNLOCKS || {})
    .map(([id, def]) => ({ id, ...def }))
    .sort((a, b) => {
      const wa = a.requiredCompletedWaveGroup || 0;
      const wb = b.requiredCompletedWaveGroup || 0;
      if (wa !== wb) return wa - wb;
      return String(a.id).localeCompare(String(b.id));
    });
}

export function getMetaUnlockIdForItem(itemId) {
  if (!itemId) return null;
  const s = String(itemId);
  if (META_ITEM_ALIASES[s]) return META_ITEM_ALIASES[s];
  if (CONFIG.META_PROGRESSION_UNLOCKS?.[s]) return s;
  return null;
}

/**
 * Normalize persisted meta progression. Does NOT auto-grant unlocks from
 * bestCompletedWaveGroup — unlocks are only added via
 * {@link unlockMetaProgressionForCompletedWaveGroup} (max N per run).
 */
export function normalizeMetaProgression(raw = {}) {
  const bestCompletedWaveGroup = Math.max(0, Math.floor(Number(raw.bestCompletedWaveGroup) || 0));
  const rawIds = Array.isArray(raw.unlockedIds) ? raw.unlockedIds.map(String) : [];
  const unlockedSet = new Set(
    rawIds.map((id) => {
      if (id === 'pulsing_tower') return 'bomber_tower';
      if (id === 'burning_chest' || id === 'burning_chests' || id === 'burning_crate' || id === 'burning_crates') return 'burning_vaults';
      if (id === 'suppression_bomb_5') return 'suppression_bomb_4';
      if (id === 'spread_resistance') return 'water_tanks';
      return id;
    })
  );

  return {
    version: 1,
    bestCompletedWaveGroup,
    unlockedIds: [...unlockedSet].filter((id) => CONFIG.META_PROGRESSION_UNLOCKS?.[id]),
  };
}

export function ensureMetaProgression(gameState) {
  if (!gameState) return normalizeMetaProgression();
  gameState.meta = gameState.meta || {};
  gameState.meta.progression = normalizeMetaProgression(gameState.meta.progression);
  return gameState.meta.progression;
}

/**
 * Account unlocks only move forward. Loading an older save must not drop
 * unlocks already earned, and must not grant them to that save's run.
 */
export function mergeMetaProgression(a, b) {
  const left = normalizeMetaProgression(a || {});
  if (b == null) return left;
  const right = normalizeMetaProgression(b);
  return normalizeMetaProgression({
    bestCompletedWaveGroup: Math.max(left.bestCompletedWaveGroup, right.bestCompletedWaveGroup),
    unlockedIds: [...new Set([...left.unlockedIds, ...right.unlockedIds])],
  });
}

export function startMetaProgressionRunSnapshot(gameState) {
  if (!gameState) return;
  gameState.meta = gameState.meta || {};
  gameState.meta.progression = normalizeMetaProgression(gameState.meta.progression);
  gameState.meta.activeRunProgression = normalizeMetaProgression(gameState.meta.progression);
  gameState.meta.useRunStartMetaProgression = true;
  snapshotLoadedSaveMetaProgression(gameState);
}

/**
 * Remember meta from the current save / run start so debug Max Meta can be undone
 * without wiping unlocks to 0. Not written into save files.
 */
export function snapshotLoadedSaveMetaProgression(gameState) {
  if (!gameState) return;
  gameState.meta = gameState.meta || {};
  const progression = normalizeMetaProgression(gameState.meta.progression);
  const useRunStart = gameState.meta.useRunStartMetaProgression === true;
  gameState.meta.loadedSaveProgressionSnapshot = {
    progression,
    activeRunProgression: useRunStart
      ? normalizeMetaProgression(gameState.meta.activeRunProgression || { unlockedIds: [] })
      : null,
    useRunStartMetaProgression: useRunStart,
  };
}

/**
 * Restore {@link snapshotLoadedSaveMetaProgression} onto live meta.
 * @returns {boolean} false if there is no snapshot
 */
export function restoreLoadedSaveMetaProgression(gameState) {
  if (!gameState?.meta?.loadedSaveProgressionSnapshot) return false;
  const snap = gameState.meta.loadedSaveProgressionSnapshot;
  gameState.meta.progression = normalizeMetaProgression(snap.progression);
  gameState.meta.useRunStartMetaProgression = snap.useRunStartMetaProgression === true;
  gameState.meta.activeRunProgression = gameState.meta.useRunStartMetaProgression
    ? normalizeMetaProgression(snap.activeRunProgression || { unlockedIds: [] })
    : null;
  return true;
}

/**
 * End of a run grants account unlocks only. The run's frozen set stays in place
 * so this run — including a reload of its save — does not gain those items.
 */
export function endMetaProgressionRunSnapshot(gameState) {
  if (!gameState?.meta) return;
  if (gameState.meta.activeRunProgression) {
    gameState.meta.useRunStartMetaProgression = true;
    gameState.meta.activeRunProgression = normalizeMetaProgression(gameState.meta.activeRunProgression);
  }
}

/** Unlock set this run is allowed to use. A live or loaded run never consults later account unlocks. */
export function getRunMetaProgression(gameState) {
  if (gameState?.meta?.useRunStartMetaProgression && gameState.meta.activeRunProgression) {
    return normalizeMetaProgression(gameState.meta.activeRunProgression);
  }
  return ensureMetaProgression(gameState);
}

export function isMetaProgressionUnlocked(gameState, unlockId) {
  if (!unlockId || !CONFIG.META_PROGRESSION_UNLOCKS?.[unlockId]) return true;
  return getRunMetaProgression(gameState).unlockedIds.includes(unlockId);
}

/** Account collection (unlocks compendium). Includes items earned for future new runs. */
export function isAccountMetaProgressionUnlocked(gameState, unlockId) {
  if (!unlockId || !CONFIG.META_PROGRESSION_UNLOCKS?.[unlockId]) return true;
  return ensureMetaProgression(gameState).unlockedIds.includes(unlockId);
}

export function isMetaItemUnlocked(gameState, itemId) {
  const unlockId = getMetaUnlockIdForItem(itemId);
  return isMetaProgressionUnlocked(gameState, unlockId);
}

/**
 * Grant meta unlocks for a finished run. Eligibility uses THIS run's completed
 * wave group (not all-time best). Among locked defs with
 * requiredCompletedWaveGroup <= completed, unlock the lowest-threshold ones first,
 * up to {@link CONFIG.META_PROGRESSION_MAX_UNLOCKS_PER_RUN} (default 2).
 * @returns {Array<object>} newly unlocked definition objects (0–2)
 */
/**
 * Daily and weekly challenges play with a fresh unlock set so every score
 * on those boards comes from the same rules. Campaign meta is left untouched.
 */
export function applyStandardChallengeRules(gameState) {
  if (!gameState) return;
  gameState.meta = gameState.meta || {};
  gameState.meta.useRunStartMetaProgression = true;
  gameState.meta.activeRunProgression = normalizeMetaProgression({
    bestCompletedWaveGroup: 0,
    unlockedIds: [],
  });
  if (gameState.rng) gameState.rng.ruleset = 'standard';
}

export function unlockMetaProgressionForCompletedWaveGroup(gameState, completedWaveGroup) {
  if (gameState?.rng?.mode === 'daily' || gameState?.rng?.mode === 'weekly') return [];
  const progression = ensureMetaProgression(gameState);
  const completed = Math.max(0, Math.floor(Number(completedWaveGroup) || 0));
  progression.bestCompletedWaveGroup = Math.max(progression.bestCompletedWaveGroup || 0, completed);

  const unlocked = new Set(progression.unlockedIds || []);
  const maxPerRun = Math.max(
    0,
    Math.floor(Number(CONFIG.META_PROGRESSION_MAX_UNLOCKS_PER_RUN) ?? 2)
  );
  const newlyUnlocked = [];

  // Definitions are sorted lowest requiredCompletedWaveGroup first.
  for (const def of getMetaProgressionUnlockDefinitions()) {
    if (newlyUnlocked.length >= maxPerRun) break;
    if (completed < (def.requiredCompletedWaveGroup || 0)) continue;
    if (unlocked.has(def.id)) continue;
    unlocked.add(def.id);
    newlyUnlocked.push(def);
  }

  progression.unlockedIds = [...unlocked].filter((id) => CONFIG.META_PROGRESSION_UNLOCKS?.[id]);
  if (gameState?.meta) gameState.meta.progression = normalizeMetaProgression(progression);
  return newlyUnlocked;
}

export function resetMetaProgression(gameState) {
  if (!gameState) return;
  gameState.meta = gameState.meta || {};
  gameState.meta.progression = normalizeMetaProgression({
    bestCompletedWaveGroup: 0,
    unlockedIds: [],
  });
  if (gameState.meta.useRunStartMetaProgression) {
    gameState.meta.activeRunProgression = normalizeMetaProgression(gameState.meta.progression);
  }
}

export function unlockAllMetaProgression(gameState) {
  if (!gameState) return;
  const definitions = getMetaProgressionUnlockDefinitions();
  const maxRequired = definitions.reduce((max, def) => Math.max(max, def.requiredCompletedWaveGroup || 0), 0);
  gameState.meta = gameState.meta || {};
  gameState.meta.progression = normalizeMetaProgression({
    bestCompletedWaveGroup: maxRequired,
    unlockedIds: definitions.map((def) => def.id),
  });
  if (gameState.meta.useRunStartMetaProgression) {
    gameState.meta.activeRunProgression = normalizeMetaProgression(gameState.meta.progression);
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const META_GALLERY_LARGE_TOWER_TYPES = new Set(['perimeter', 'sentinel', 'charge']);

export function getMetaUnlockIconHtml(def) {
  if (def.iconType === 'tower' && def.towerType) {
    const towerTypeClass = META_GALLERY_LARGE_TOWER_TYPES.has(def.towerType)
      ? ` meta-progression-tower-icon--${def.towerType}`
      : '';
    if (typeof window !== 'undefined' && typeof window.createTowerIconHTML === 'function') {
      return `<div class="meta-progression-tower-icon${towerTypeClass}">${window.createTowerIconHTML(def.towerType, 1, 1, true)}</div>`;
    }
    return `<img src="${assetUrl(`assets/images/towers/${def.towerType}_power_1.png`)}" alt="${escapeHtml(def.name)}" class="placement-new-item-icon" />`;
  }

  if (def.iconType === 'power_up') {
    const graphicFilename = getPowerUpGraphicFilename(def.powerUpId || def.id);
    if (graphicFilename) {
      return `<img src="assets/images/power_ups/${escapeHtml(graphicFilename)}" alt="${escapeHtml(def.name)}" class="placement-new-item-icon" />`;
    }
  }

  if (def.iconType === 'artifact') {
    const sprite = CONFIG.ARTIFACT_PLACEMENT_MODAL_SPRITE || 'artifact.png';
    return `<img src="assets/images/artifacts/${escapeHtml(sprite)}" alt="${escapeHtml(def.name)}" class="placement-new-item-icon artifact-sprite-smooth" style="width: 90px;" />`;
  }

  const category = def.iconCategory || 'items';
  const sprites = Array.isArray(def.iconSprites) ? def.iconSprites.filter(Boolean) : [];
  if (sprites.length >= 3) {
    const alt = escapeHtml(def.name);
    const src = (file) => `assets/images/${escapeHtml(category)}/${escapeHtml(file)}`;
    return `
      <div class="meta-burning-stack" role="img" aria-label="${alt}">
        <img src="${src(sprites[0])}" alt="" class="meta-burning-stack-back" />
        <img src="${src(sprites[1])}" alt="" class="meta-burning-stack-mid" />
        <img src="${src(sprites[2])}" alt="" class="meta-burning-stack-front" />
      </div>
    `;
  }
  if (sprites.length >= 2) {
    const back = escapeHtml(sprites[0]);
    const front = escapeHtml(sprites[1]);
    const alt = escapeHtml(def.name);
    return `
      <div class="meta-burning-pair" role="img" aria-label="${alt}">
        <img src="assets/images/${escapeHtml(category)}/${back}" alt="" class="meta-burning-pair-back" />
        <img src="assets/images/${escapeHtml(category)}/${front}" alt="" class="meta-burning-pair-front" />
      </div>
    `;
  }
  const sprite = def.iconSprite || 'upgrade_token.png';
  return `<img src="assets/images/${escapeHtml(category)}/${escapeHtml(sprite)}" alt="${escapeHtml(def.name)}" class="placement-new-item-icon" style="width: 90px;" />`;
}

/** @param {number} requiredCompletedWaveGroup */
function formatMetaUnlockWaveGroupRequirement(requiredCompletedWaveGroup) {
  const n = Math.max(0, Math.floor(Number(requiredCompletedWaveGroup) || 0));
  if (n <= 0) return '';
  return `Complete wave group ${n}`;
}

export function buildMetaProgressionUnlocksHtml(unlocks = [], options = {}) {
  if (!Array.isArray(unlocks) || unlocks.length === 0) return '';
  const labelText = options.labelText || 'NEW ITEM UNLOCKS!';
  const introText = options.introText || 'These items and mechanics have been unlocked and will become available for future runs.';

  const itemsHtml = unlocks.map((def) => `
    <div class="placement-new-item-frame" data-map-item-tooltip="${escapeHtmlAttribute(def.description || '')}">
      ${getMetaUnlockIconHtml(def)}
      <div class="placement-new-item-content">
        <div class="placement-new-item-name">${escapeHtml(def.name).toUpperCase()}</div>
      </div>
    </div>
  `).join('');

  return `
    <div class="placement-new-item meta-progression-unlocks">
      <div class="placement-new-item-header">
        <label class="label label-blue">
          <span class="label-middle-bg"></span>
          <span class="label-text">${escapeHtml(labelText)}</span>
        </label>
      </div>
      <p class="meta-progression-unlock-copy">${escapeHtml(introText)}</p>
      <div class="placement-new-items-container">
        ${itemsHtml}
      </div>
    </div>
  `;
}

export function buildMetaProgressionGalleryHtml(gameState) {
  const unlocks = getMetaProgressionUnlockDefinitions();
  if (unlocks.length === 0) {
    return '<div class="meta-progression-gallery-empty">No meta progression unlocks configured yet.</div>';
  }

  const unlocked = [];
  const locked = [];
  for (const def of unlocks) {
    if (isAccountMetaProgressionUnlocked(gameState, def.id)) unlocked.push(def);
    else locked.push(def);
  }
  // Unlocked first (wave-group order), then remaining locks, so the list always
  // fills top-to-bottom instead of leaving locked rows between unlocked ones.
  const ordered = unlocked.concat(locked);

  return ordered.map((def) => {
    const isUnlocked = isAccountMetaProgressionUnlocked(gameState, def.id);
    const required = Math.max(0, Math.floor(Number(def.requiredCompletedWaveGroup) || 0));
    const displayName = isUnlocked ? escapeHtml(def.name).toUpperCase() : '???';
    const lockedClass = isUnlocked ? '' : ' is-locked';

    const waveGroupLabel = formatMetaUnlockWaveGroupRequirement(required);
    const tooltip = isUnlocked
      ? (def.description || '')
      : `Complete wave group ${required} to unlock.`;
    return `
      <div class="placement-new-item-frame meta-progression-gallery-card${lockedClass}" data-map-item-tooltip="${escapeHtmlAttribute(tooltip)}">
        <div class="meta-progression-gallery-icon-wrap">
          ${getMetaUnlockIconHtml(def)}
          ${isUnlocked ? '' : '<img src="assets/images/misc/lock.png" alt="Locked" class="meta-progression-gallery-lock" />'}
        </div>
        <div class="placement-new-item-content">
          <div class="placement-new-item-name">${displayName}</div>
          ${waveGroupLabel ? `<div class="meta-progression-gallery-wave-group">${escapeHtml(waveGroupLabel)}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');
}
