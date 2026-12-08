// Wave System - Manages wave timing and progression

import { CONFIG, getPulsingPower, getPulsingAttackInterval, getPathCountForWave, getFireSpawnProbabilities, getFireTypeConfig, getPowerUpMultiplier, getEffectiveDurationTowerAttackInterval, getPowerUpGraphicFilename, formatDisplayHundredths, formatWaterDamageRate, getSuppressionBombTotalUses, clampSuppressionBombLevel, clampShieldLevel, getBossPatternForWaveGroup, getBossPatternForSpeech, getHeroPatternForWaveGroup, getHeroBossWaveSpeech, isGroveAncientBlessingWaveGroup, getSpeechBubblePatternGroup, getCampaignEndWaveGroup, getWaveGroupName, formatActiveWaveTimerText, isFinalSurvivalBossWave, isFinalSurvivalBossWaveGroup, getWaterTankTypeConfig, getWaterTankModalIconWidthPx, normalizeWaveGroupIndex, getHeroPortraitSpriteGroup, getPlacementBossAbilityDescription, getEffectiveIgnitionChance, applyCurrencyGainBonuses, getDungeonLevelConfig, getVortexLevelConfig, getVortexLevelForWaveGroup, getVortexSpawnChancePerTick, getRareVortexLevelForWaveGroup, getRareVortexSpawnChancePerTick, getHeroPowerVortexSpawnChanceMultiplier, getHeroPowerRareSpawnMultiplier, getTownNoFireSpreadBonusCurrency, getTownProtectionBonusFull, getPerfectWaveBonusCurrency, getArtifactById, getDigSiteNoDamageBonusCurrency, getDigSiteProtectionBonusCurrency, isMapItemPlacementIntroMoment, getWaterTankUnlockWaveInGroup, getMysteryItemUnlockWaveInGroup, getDigSiteUnlockWaveInGroup, isVerboseInfoEnabled } from '../config.js';
import { GROVE_INCARNATE_ANCIENT_BLESSING_POWER } from '../patterns.js';
import { assetUrl } from '../utils/assetUrl.js';
import { captureWaveRewindSnapshot } from '../utils/waveRewindSnapshot.js';
import { noteBestiaryGroupCompleted, noteBestiaryReached, noteBestiarySpeech } from '../utils/bestiaryUnlocks.js';
import { areHexalonSamplesUnlocked, getHexalonSampleGroupBonus } from './hexalonSampleSystem.js';
import {
  applyGroupFeatStreaks,
  buildGroupFeatBanner,
  evaluateGroupFeats,
  getGroupFeatAwardCurrency,
  getGroupFeatStreakBonusCurrency,
  getPendingGroupFeatAwardCash,
  pendingGroupFeatWaveGroup,
  noteBrokenGroupFeatStreaks,
  recordGroupFeatAwardsEarned,
  removeGroupFeatBanners,
  revealGroupFeatBanner,
} from './groupFeatSystem.js';
import { maybeBeginAwardRedemptionIntroFlow } from '../utils/awardRedemptionUI.js';

/**
 * Regular and fast vortexes that {@link VortexSystem.trySpawnRandomItem} can roll this wave group.
 * Chances are the per-second spawn probability (same rolls as gameplay), including the active hero modifier.
 * @param {number} waveGroup
 * @param {object} gameState
 * @returns {Array<{ name: string, sprite: string, color: string, maxHealth: number, dps: number, chance: number, spinRps: number }>}
 */
function placementVortexTypesForWaveGroup(waveGroup, gameState) {
  const wg = Math.max(1, Math.floor(Number(waveGroup) || 1));
  const level = getVortexLevelForWaveGroup(wg);
  const levelCfg = getVortexLevelConfig(level);
  if (!levelCfg) return [];

  const heroSpawnMult = getHeroPowerVortexSpawnChanceMultiplier(gameState);
  const chance = getVortexSpawnChancePerTick(wg) * heroSpawnMult;
  if (!(chance > 0)) return [];

  const rowFrom = (cfg, spawnChance, isFast) => ({
    name: cfg.name || (isFast ? `Fast Fire Vortex ${level}` : `Fire Vortex ${level}`),
    sprite: cfg.sprite || 'vortex_squall.png',
    color: cfg.color || '#FF8C00',
    maxHealth: Math.max(1, Number(cfg.maxHealth) || 1),
    dps: Math.max(0, Number(cfg.damagePerSecond) || 0),
    chance: spawnChance,
    spinRps: Math.max(0.05, Number(cfg.spinRevolutionsPerSecond) || 0.35),
    isFast,
    rare: cfg.rare === true,
    blackfyreVisuals: cfg.blackfyreVisuals === true,
    heroMult: heroSpawnMult,
  });

  const rows = [rowFrom(levelCfg, chance, false)];
  const fastMult = Number(CONFIG.VORTEX?.fastSpawnChanceMultiplier);
  const fastChance = chance * (Number.isFinite(fastMult) ? fastMult : 0.1);
  const fastCfg = getVortexLevelConfig(level, { isFast: true });
  const fastMin = Math.max(1, Math.floor(Number(fastCfg?.waveGroupMin) || 1));
  const fastMax = Math.floor(Number(fastCfg?.waveGroupMax) || 9999);
  if (fastCfg && wg >= fastMin && wg <= fastMax && fastChance > 0) {
    rows.push(rowFrom(fastCfg, fastChance, true));
  }

  const rareLevel = getRareVortexLevelForWaveGroup(wg);
  if (rareLevel != null) {
    const rareChance =
      getRareVortexSpawnChancePerTick() * heroSpawnMult * getHeroPowerRareSpawnMultiplier(gameState);
    const rareCfg = getVortexLevelConfig(rareLevel);
    if (rareCfg && rareChance > 0) {
      rows.push(rowFrom(rareCfg, rareChance, false));
    }
    const rareFastCfg = getVortexLevelConfig(rareLevel, { isFast: true });
    const rareFastMin = Math.max(1, Math.floor(Number(rareFastCfg?.waveGroupMin) || 1));
    const rareFastMax = Math.floor(Number(rareFastCfg?.waveGroupMax) || 9999);
    const rareFastChance = rareChance * (Number.isFinite(fastMult) ? fastMult : 0.1);
    if (rareFastCfg && wg >= rareFastMin && wg <= rareFastMax && rareFastChance > 0) {
      rows.push(rowFrom(rareFastCfg, rareFastChance, true));
    }
  }
  return rows;
}

function escapePlacementTip(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Same tooltip chrome as wave-complete currency amounts.
 * @param {{ kind: string, name: string, percentLabel: string, isFast?: boolean, rare?: boolean, heroMult?: number }} info
 */
function placementSpawnPercentTooltipHtml(info) {
  const title = escapePlacementTip(info.name);
  const pct = escapePlacementTip(info.percentLabel);
  const lines = [];
  if (info.kind === 'vortex') {
    lines.push('Chance this vortex spawns each second during the wave.');
    lines.push('One roll per second for the whole map. This is separate from the fire chances.');
    if (!info.rare && info.kind === 'vortex') {
      const capSec = Math.max(0, Number(CONFIG.VORTEX?.vortexSpawnSurvivalCapSeconds) || 0);
      if (capSec > 0) {
        const capMin = Math.max(1, Math.round(capSec / 60));
        lines.push(
          `On the survival wave, spawn chance ramps up to this rate over ${capMin} minutes, then stays capped.`
        );
      }
    }
    if (info.rare) {
      lines.push('Separate roll from the vortexes above. Only during wave group 30.');
      const delaySec = Math.max(0, Number(CONFIG.VORTEX?.rareSpawnDelaySeconds) || 0);
      if (delaySec > 0) {
        const delayMin = Math.max(1, Math.round(delaySec / 60));
        lines.push(`Cannot appear for the first ${delayMin} minutes of the survival wave.`);
      }
      const rampEnd = Math.max(1, Number(CONFIG.VORTEX?.rareSpawnRampEndMultiplier) || 1);
      const rampMin = Math.max(
        1,
        Math.round((Number(CONFIG.VORTEX?.rareSpawnRampDurationSeconds) || 0) / 60)
      );
      if (rampEnd > 1 && rampMin > 0) {
        lines.push(
          `Spawn chance rises over the next ${rampMin} minutes (up to ${formatDisplayHundredths(rampEnd)}× the starting rate).`
        );
      }
    }
    if (info.isFast) {
      const mult = Number(CONFIG.VORTEX?.fastSpawnChanceMultiplier);
      const shown = formatDisplayHundredths((Number.isFinite(mult) ? mult : 0.1) * 100);
      const ofWhat = info.rare ? 'the Fire Abyss chance' : 'the regular vortex chance';
      lines.push(`Fast vortexes roll on their own, at ${shown}% of ${ofWhat}.`);
    }
    if (Number.isFinite(info.heroMult) && Math.abs(info.heroMult - 1) > 0.001) {
      lines.push(`Your hero power multiplies vortex spawn chances by ${formatDisplayHundredths(info.heroMult)}.`);
    }
  } else if (info.kind === 'scenario') {
    lines.push('Share of the fire spawners placed in this scenario.');
  } else {
    lines.push('Share of the fires that spawn this wave.');
    lines.push('Each new fire uses these chances. The fire types listed here add up to 100%.');
  }
  const body = lines
    .map((line) => `<div style="color:#DDDDDD;font-size:12px;line-height:1.4;">${line}</div>`)
    .join('');
  return `<div style="font-size:13px;line-height:1.4;max-width:280px;"><div style="font-weight:bold;color:#FFFFFF;margin-bottom:6px;">${title}</div>${body}<div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.15);color:#FFFFFF;font-weight:bold;">${pct}</div></div>`;
}

function wirePlacementSpawnPercentTooltips(root) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll('.placement-fire-type-percent[data-spawn-kind]').forEach((el) => {
    const heroMult = Number(el.getAttribute('data-hero-mult'));
    attachCurrencyRewardTooltip(el, placementSpawnPercentTooltipHtml({
      kind: el.getAttribute('data-spawn-kind'),
      name: el.getAttribute('data-spawn-name') || '',
      percentLabel: el.getAttribute('data-spawn-percent') || '',
      isFast: el.getAttribute('data-spawn-fast') === '1',
      rare: el.getAttribute('data-spawn-rare') === '1',
      heroMult,
    }));
  });
}

/** Parenthetical spawn percent, matching the fire-type list (hundredths when it isn't a whole number). */
function formatPlacementSpawnPercent(prob) {
  const percentFloat = prob * 100;
  const hasFraction = Math.abs(percentFloat - Math.round(percentFloat)) > 0.001;
  return (percentFloat < 1 || hasFraction)
    ? `${formatDisplayHundredths(percentFloat)}%`
    : `${Math.round(percentFloat)}%`;
}

function placementSpawnPercentSpanHtml(percentDisplay, attrs) {
  if (!isVerboseInfoEnabled()) return '';
  return `<span class="placement-fire-type-percent"${attrs}>(${percentDisplay})</span>`;
}

/** Grid has a spawn-% column only when verbose info is on (see `.placement-fire-types-frame--no-spawn-percent`). */
function placementFireTypesFrameClass() {
  return isVerboseInfoEnabled()
    ? 'placement-fire-types-frame'
    : 'placement-fire-types-frame placement-fire-types-frame--no-spawn-percent';
}

function placementVortexTypeRowsHtml(rows) {
  return rows.map((row) => {
    const spinDurationSec = (1 / row.spinRps).toFixed(3);
    const src = assetUrl(`assets/images/items/${row.sprite}`);
    const percentDisplay = formatPlacementSpawnPercent(row.chance);
    const fastAttr = row.isFast ? ' data-spawn-fast="1"' : '';
    const rareAttr = row.rare ? ' data-spawn-rare="1"' : '';
    const heroAttr = Number.isFinite(row.heroMult) ? ` data-hero-mult="${row.heroMult}"` : '';
    const entryClass = row.blackfyreVisuals
      ? 'placement-fire-type-entry placement-vortex-type-entry placement-fire-type-entry--dark-fire'
      : 'placement-fire-type-entry placement-vortex-type-entry';
    const nameClass = row.blackfyreVisuals
      ? 'placement-fire-type-name placement-blackfyre-name-color-anim'
      : 'placement-fire-type-name';
    const nameStyle = row.blackfyreVisuals ? '' : ` style="color: ${row.color};"`;
    return (
      `<div class="${entryClass}">` +
      `<img src="${src}" alt="" class="placement-fire-type-vortex-sprite" style="--vortex-spin-duration: ${spinDurationSec}s;" />` +
      `<span class="${nameClass}"${nameStyle}>${row.name}</span>` +
      `<span class="placement-fire-type-stat placement-fire-type-stat-hp"><img src="assets/images/misc/health.png" alt="" /> ${formatDisplayHundredths(row.maxHealth)}HP</span>` +
      `<span class="placement-fire-type-stat placement-fire-type-stat-dps"><img src="assets/images/misc/damage.png" alt="" /> ${formatDisplayHundredths(row.dps)}HP/s</span>` +
      `${placementSpawnPercentSpanHtml(percentDisplay, ` data-spawn-kind="vortex" data-spawn-name="${escapePlacementTip(row.name)}" data-spawn-percent="${escapePlacementTip(percentDisplay)}"${fastAttr}${rareAttr}${heroAttr}`)}` +
      `</div>`
    );
  }).join('');
}
import { showActionToast } from '../utils/notifications.js';
import { achievementEvents } from './achievementSystem.js';
import { lockSpeechBubbleWidth } from '../utils/textEffects.js';
import { FINAL_STAND_SPEECH, VICTORY_SPEECH_PLACEHOLDERS } from '../patterns.js';
import { getScenarioByName } from '../scenarios.js';
import {
  appendCurrencyAmountWithOptionalNoDamageBonus,
  appendExtinguishedPersonalBestLine,
  attachCurrencyRewardTooltip,
  escapeHtmlAttribute,
  wirePlacementNewMapItemTooltips,
  buildWaveGroupCompleteStatsContainer,
  playAllHexalonSamplesCollectedFlourish,
  fillFiresExtinguishedCountEl,
  createVortexesExtinguishedStatItem,
  createPerfectWaveBonusStatItem,
  createWaveHexalonSampleStatus,
  getVortexPersonalBestBonusCurrency,
  groveProtectionRewardTooltip,
  groupFeatCombinedAwardRewardTooltip,
  noFireSpreadRewardTooltip,
  perfectWaveRewardTooltip,
  scenarioCurrencyRewardTooltip,
  totalEarnedRewardTooltip,
  normalizeMaxFiresExtinguishedByWave,
  normalizeMaxVortexesExtinguishedByWave,
} from './waveGroupStatsBuilder.js';
import { attachStarRatingToHeader, evaluateAndRecordWaveStars, getLastStarResult, teardownStarCinematic } from './starSystem.js';
import { notePerfectWaveMoment, playMomentReel, hasRunMomentClips } from '../utils/runMoments.js';
import {
  showConfirmModal,
  createModalFloatingText,
  stampModalCurrencyFigure,
  playModalEnterAnimation,
  prefersReducedModalMotion,
  closeModalOverlay,
  crossfadeModalOverlays,
  crossfadeModalShellContent,
  clearModalShellSwapAnimationState,
  MODAL_CONTENT_FADE_IN_MS,
} from '../utils/modal.js';
import {
  artifactTraderShouldOffer,
  ensureArtifactTraderWantsForRun,
  isArtifactSoughtByTrader,
  markArtifactTraderIntroShown,
  mountArtifactTraderModalBody,
  artifactTraderAcknowledgeAllCollected,
  revealArtifactTraderWants,
  artifactTraderWantsAreRevealed,
} from '../utils/artifactTrader.js';
import {
  CLEAR_ITEMS_SCOPES,
  hideClearItemsPicker,
  isClearItemsPickerOpen,
  showClearItemsPicker,
} from '../utils/clearItemsUI.js';
import {
  buildMetaProgressionUnlocksHtml,
  isMetaItemUnlocked,
  unlockMetaProgressionForCompletedWaveGroup,
} from '../utils/metaProgression.js';
import { filterWeightedRewardPool } from '../utils/rewardPoolUnlocks.js';
import { grantTreeJuice } from '../utils/treeJuiceUI.js';
import {
  openMapProgressionGateBeforePlacement,
  shouldShowMapProgressionGate,
} from '../utils/mapProgressionUI.js';
import { rngLayout, rngLoot, bindWaveRng, isSeededChallenge } from '../utils/rng.js';

const HERO_PORTRAIT_SIZE_CLASS = {
  1: 'hero-size-110',
  5: 'hero-size-90', // Starseed — 10% smaller than default
  3: 'hero-size-78.75',
  6: 'hero-size-120',
  7: 'hero-size-140.6',
  11: 'hero-size-135',
  12: 'hero-size-90',
  14: 'hero-size-125',
  15: 'hero-size-90',
  17: 'hero-size-125',
  18: 'hero-size-125',
  19: 'hero-size-127.5',
  20: 'hero-size-144',
  21: 'hero-size-170',
  22: 'hero-size-170',
};

const HERO_PORTRAIT_SHIFT_CLASS = {
  1: 'hero-shift-100',
  11: 'hero-shift-150',
  14: 'hero-shift-100',
  16: 'hero-shift-100',
  17: 'hero-shift-100',
  18: 'hero-shift-100',
  19: 'hero-shift-280',
  20: 'hero-shift-150',
  21: 'hero-shift-300',
  22: 'hero-shift-200',
};

const HERO_PORTRAIT_SHIFT_UP_CLASS = { 3: 'hero-shift-up-100', 12: 'hero-shift-up-100', 15: 'hero-shift-up-100' };
const HERO_PORTRAIT_SHIFT_DOWN_CLASS = {
  4: 'hero-shift-down-75',
  6: 'hero-shift-down-80',
  7: 'hero-shift-down-200',
  8: 'hero-shift-down-25',
  13: 'hero-shift-down-25',
};
const HERO_PORTRAIT_SHIFT_LEFT_CLASS = {
  6: 'hero-shift-left-50',
  7: 'hero-shift-left-200',
  11: 'hero-shift-left-50',
  18: 'hero-shift-left-40',
  19: 'hero-shift-left-250',
  20: 'hero-shift-left-50',
  21: 'hero-shift-left-100',
  22: 'hero-shift-left-100',
};

const HERO_PORTRAIT_LAYOUT_CLASSES = [
  ...Object.values(HERO_PORTRAIT_SIZE_CLASS),
  ...Object.values(HERO_PORTRAIT_SHIFT_CLASS),
  ...Object.values(HERO_PORTRAIT_SHIFT_UP_CLASS),
  ...Object.values(HERO_PORTRAIT_SHIFT_DOWN_CLASS),
  ...Object.values(HERO_PORTRAIT_SHIFT_LEFT_CLASS),
];

const ARTIFACT_TRADER_HERO_SRC = 'assets/images/creatures/artifact-trader.png?v=3';
const ARTIFACT_TRADER_SPEECH_TEXT =
  "I see you\'ve procured some shiny baubles. Mind if I have a look? I\'ve got some valuable items to trade if your artifacts are of interest to me...";
/** After morph runs, wait for shell swap-in to finish before showing speech bubbles. */
const PANEL_SWAP_SPEECH_REVEAL_MS = MODAL_CONTENT_FADE_IN_MS + 48;
/** Matches .wave-complete-hero-graphic img { top: 50px } */
const HERO_PORTRAIT_IMG_TOP_PX = 50;
/** Wrapper class — trader portrait sizing is CSS-only under .artifact-trader-modal (never inline). */
const ARTIFACT_TRADER_PORTRAIT_CLASS = 'artifact-trader-portrait';

/** Extra speech-bubble vertical offset by wave group (negative = higher). */
const HERO_SPEECH_BUBBLE_TOP_OFFSET_PX = {
  3: -150, // Rashka — portrait sits high; lift bubble so it doesn't cover his face
  5: -20, // Starseed — 20px higher than default
  7: 200, // Rendwhisp — matches hero-shift-down-200 portrait layout
  12: -150, // Ael — portrait is taller; lift bubble so it doesn't cover his face
};

/**
 * True if `type` has spawn weight on `waveNumber` but never on any earlier wave.
 */
function isFireTypeFirstAppearanceAtWave(type, waveNumber, probsAtWave) {
  const cur = probsAtWave || getFireSpawnProbabilities(waveNumber);
  if ((cur[type] || 0) <= 0) return false;
  for (let w = 1; w < waveNumber; w++) {
    const p = getFireSpawnProbabilities(w);
    if ((p[type] || 0) > 0) return false;
  }
  return true;
}

function reservedArtifactIdSet(reservedArtifactIds) {
  return reservedArtifactIds instanceof Set ? reservedArtifactIds : new Set(reservedArtifactIds || []);
}

function getAvailableDigSiteArtifactDefs(gameState, reservedArtifactIds) {
  const reserved = reservedArtifactIdSet(reservedArtifactIds);
  const defs = gameState?.artifactSystem?.getSpawnableDefinitions?.() || [];
  return defs.filter((d) => d?.id && !reserved.has(d.id));
}

function pickRandomDigSiteArtifactId(gameState, reservedArtifactIds) {
  const available = getAvailableDigSiteArtifactDefs(gameState, reservedArtifactIds);
  if (!available.length) return null;
  return rngLoot().pick(available).id;
}

/**
 * Turn a weighted dig-site pool row into a rolled reward (supports optional `count`, default 1).
 * Currency `amount` is multiplied by `count` so the returned object stays a single currency line.
 * @param {object} e
 * @param {object|null} [gameState]
 * @param {Set<string>|string[]|null} [reservedArtifactIds]
 * @returns {{ type: string, amount?: number, level?: number, count?: number, artifactId?: string }|null}
 */
function digSitePoolEntryToReward(e, gameState = null, reservedArtifactIds = null) {
  if (!e || !e.type) return null;
  const count = Math.max(1, Math.floor(Number(e.count) || 1));
  switch (e.type) {
    case 'currency':
      return { type: 'currency', amount: Math.round((Number(e.amount) || 0) * count) };
    case 'shield':
      return { type: 'shield', level: clampShieldLevel(e.level ?? 1), count };
    case 'suppression_bomb':
      return typeof e.level === 'number' ? { type: 'suppression_bomb', level: e.level, count } : null;
    case 'upgrade_plan':
      return { type: 'upgrade_plan', count };
    case 'movement_token':
      return { type: 'movement_token', count };
    case 'tree_juice':
      return { type: 'tree_juice', count };
    case 'artifact_random': {
      const artifactId = pickRandomDigSiteArtifactId(gameState, reservedArtifactIds);
      return artifactId ? { type: 'artifact', artifactId } : null;
    }
    default:
      return null;
  }
}

/** Boss defeat RAF duration (must match addBossDefeatGraphic). */
const BOSS_DEFEAT_TOTAL_MS = 6000;

/** Shared fade for game over, campaign victory, and the wave-group 30 ending. */
const ENDING_SCREEN_ENTER_MS = 5000;

/** After Collect on wave / wave-group complete, close modal quickly; reward float text lives on `document.body`. */
const WAVE_COLLECT_MODAL_DISMISS_MS = 100;

/**
 * Placement card title. Glues "ENTRANCE" to a trailing roman numeral so I / II / III
 * cannot wrap onto a line by themselves. A normal space before ENTRANCE stays a
 * wrap point, so the pair drops together only when the full title does not fit.
 * @param {string} name
 * @returns {string} HTML
 */
function formatPlacementDungeonName(name) {
  const upper = String(name || 'Dungeon Entrance').toUpperCase();
  return upper.replace(/\b(ENTRANCE)\s+([IVXLCDM]+)\s*$/, '$1&nbsp;$2');
}

export class WaveSystem {
  constructor(gameState) {
    this.gameState = gameState;
    this.callbacks = {
      onWaveComplete: null,
      onWaveStart: null,
      onPlacementPhaseStart: null,
      onWaveGroupComplete: null,
    };
    
    // Wave group tracking
    this.wavesPerGroup = CONFIG.WAVES_PER_GROUP || 5;
    this.currentWaveGroup = 1;
    this.waveInGroup = 1;
    if (this.gameState?.wave) {
      this.gameState.wave.currentGroup = this.currentWaveGroup;
      this.gameState.wave.waveInGroup = this.waveInGroup;
    }
    
    // Track which fire types have been introduced
    this.introducedFireTypes = new Set();
    
    // Track which boosters have been introduced (by booster ID)
    this.introducedBoosters = new Set();
    
    // Track which dig site types have been introduced (by dig site type number)
    this.introducedDigSites = new Set();
    
    // Track which mystery items have been introduced (by mystery item ID)
    this.introducedMysteryItems = new Set();

    /** Placement modal: one-shot keys e.g. 'artifacts', 'burning_vault' for map pickup categories */
    this.introducedPlacementModalMapCategories = new Set();

    /** Placement modal: dungeon entrance levels already introduced (1–5) */
    this.introducedDungeonLevels = new Set();

    /** Placement modal: vortex levels already introduced (1–6, including rare) */
    this.introducedVortexLevels = new Set();

    /** Placement modal: fast vortex levels already introduced (1–6, including rare) */
    this.introducedFastVortexLevels = new Set();

    /** Placement modal: water_bucket, water_tank, water_vat when each minWaveGroup unlocks */
    this.introducedWaterTankTypes = new Set();

    this._onPlacementViewportResize = () => {
      this.fitPlacementNewItemRow();
    };
    window.addEventListener('resize', this._onPlacementViewportResize);

    /** Deferred map/theme transition applied when entering next group's placement phase. */
    this.pendingGroupTransition = null;

    /**
     * Set when the player leaves the artifact trader for placement this cycle; enables Back on the
     * placement modal until the wave starts.
     * @type {{ placementPhaseOptions: Object } | null}
     */
    this._pendingArtifactTraderReturn = null;
  }

  /**
   * Wave group index for environment visuals (background parallax, map name pill) while the group-complete
   * modal is open. Logical {@link #currentWaveGroup} is already the next group; art/name stay on the
   * completed group until Collect runs {@link #applyPendingGroupTransition}.
   * @returns {number}
   */
  getDisplayWaveGroupForEnvironment() {
    const pending = this.pendingGroupTransition;
    const wig = this.waveInGroup ?? this.gameState?.wave?.waveInGroup ?? 1;
    if (pending != null && pending.waveGroup != null) {
      const nextGroup = Math.max(1, Math.floor(Number(pending.waveGroup)) || 1);
      return normalizeWaveGroupIndex(Math.max(1, nextGroup - 1), wig);
    }
    return normalizeWaveGroupIndex(this.currentWaveGroup || 1, wig);
  }

  /**
   * Start placement phase (before wave begins)
   * @param {Object} [options]
   * @param {boolean} [options.skipDigSiteGeneration] - If true, do not roll new dig sites (used after loadGame: sites already restored or generated in applyLoadedState)
   * @param {boolean} [options.skipDungeonGeneration] - If true, do not spawn dungeon entrances (restored from save)
   * @param {boolean} [options.deferPlacementUI] - If true, skip opening map progression / placement modals (caller opens via openPlacementPhaseUI)
   */
  startPlacementPhase(options = {}) {
    const skipDigSiteGeneration = options.skipDigSiteGeneration === true;

    this.gameState.waveRewindSnapshot = null;

    bindWaveRng(this.gameState, this.gameState.wave?.number || 1);

    this.gameState.wave.isPlacementPhase = true;
    this.gameState.wave.isActive = false;
    noteBestiaryReached(this.currentWaveGroup, this.waveInGroup);

    if (this.waveInGroup === 1) {
      this.gameState.renderer?.hideMapUntilReveal?.();
    } else {
      this.gameState.renderer?.resetMapReveal?.();
    }

    // If already paused (e.g. main menu → load game), resume first so pause timers extend temp power-up
    // expiries and the next pause() refreshes pauseStartTime. Otherwise pause() is a no-op and timers stay stale.
    if (window.gameLoop?.isPaused) {
      window.gameLoop.resume();
    }
    
    // Clear any in-flight tower projectiles (bomber water bombs) so none animate during placement
    if (this.gameState.towerSystem) {
      this.gameState.towerSystem.getAllTowers().forEach(tower => {
        if (tower.bombs) tower.bombs.length = 0;
      });
    }
    this.gameState.renderer?.clearTransientCombatVisuals?.();

    // Dungeon first: live entrances own their hex until flooded or the wave group ends.
    // Dig sites / other ambient rolls must yield to those hexes — never steal or relocate them.
    // Skip when restoring a save (dungeons restored from file) or during tutorial.
    if (
      this.gameState.dungeonEntranceSystem &&
      !this.gameState.tutorialMode &&
      !options.skipDungeonGeneration
    ) {
      this.gameState.dungeonEntranceSystem.ensureDungeonForWave(this.currentWaveGroup);
    }

    // Dig sites for this wave (persist through the group). Wave 1 of each group spawns at least
    // one site; wave 1 of a type's start group also introduces that type; later waves roll spawnChance.
    // Skip during tutorial / after save restore.
    if (this.gameState.digSiteSystem && !this.gameState.tutorialMode && !skipDigSiteGeneration) {
      this.gameState.digSiteSystem.generateDigSites(this.currentWaveGroup);
    }
    
    // FORCE pause game (fires frozen during placement)
    this.gameState.isPaused = true;
    if (window.gameLoop) {
      window.gameLoop.pause();
    }
    
    // Clear stale isBeingSprayed flags — towerSystem.update doesn't run while paused, so the last
    // wave's spray state could remain on dig sites, water tanks, and map items. Mutate in place
    // (non-structural field) to avoid a full setHex spread + cache rewrite per hex.
    if (this.gameState.gridSystem?.getAllHexes) {
      const hexes = this.gameState.gridSystem.getAllHexes();
      for (let i = 0; i < hexes.length; i++) {
        const hex = hexes[i];
        if (hex.isBeingSprayed) hex.isBeingSprayed = false;
      }
    }
    
    // Hide pause button during placement phase (Start Wave button will be shown instead)
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) {
      pauseBtn.style.display = 'none';
    }
    
    // Open sidebar when placement phase starts
    if (window.toggleSidebar) {
      window.toggleSidebar(true);
    }
    
    // Update inventory to show shop
    if (window.updateInventory) {
      window.updateInventory();
    }
    
    if (!options.deferPlacementUI) {
      this.openPlacementPhaseUI();
    }

    this.gameState.hintSystem?.notify?.('firstWavePlacement');
    this.gameState.hintSystem?.notify?.('firstWaveStart');
    
    if (this.callbacks.onPlacementPhaseStart) {
      this.callbacks.onPlacementPhaseStart(this.gameState.wave.number);
    }
  }

  /** Map progression gate (when applicable) then placement modal. */
  openPlacementPhaseUI() {
    if (shouldShowMapProgressionGate(this.gameState)) {
      openMapProgressionGateBeforePlacement(this.gameState, () => {
        this.showPlacementPhaseModal();
      });
    } else {
      this.showPlacementPhaseModal();
    }
  }

  /**
   * Check if there are any items (towers or bombs) on the map
   * @returns {boolean} True if there are items on the map
   */
  hasItemsOnMap() {
    const towers = this.gameState.towerSystem?.getAllTowers() || [];
    const bombs = this.gameState.suppressionBombSystem?.getAllSuppressionBombs() || [];
    return towers.length > 0 || bombs.length > 0;
  }

  /**
   * Enforce placement control order: [Start Wave] [Clear All Items] [Back] [Pause]
   */
  reorderPlacementControls() {
    const controlsDiv = document.querySelector('.controls');
    if (!controlsDiv) return;

    const pauseBtn = document.getElementById('pauseBtn');
    const anchor = pauseBtn && pauseBtn.parentNode === controlsDiv ? pauseBtn : null;
    const ordered = [
      document.getElementById('startWaveBtn'),
      document.getElementById('clearAllItemsBtn'),
      document.getElementById('backToPlacementModalBtn'),
    ].filter((btn) => btn && btn.parentNode === controlsDiv);

    ordered.forEach((btn) => {
      if (anchor) {
        controlsDiv.insertBefore(btn, anchor);
      } else {
        controlsDiv.appendChild(btn);
      }
    });
  }

  /**
   * Insert a placement-mode control button into `.controls` in the standard order:
   * [Start Wave] [Clear All Items] [Back] [Pause]
   * @param {HTMLButtonElement} btn
   * @param {'startWave'|'clearAll'|'back'} slot
   * @returns {boolean}
   */
  insertPlacementControlButton(btn, slot) {
    const controlsDiv = document.querySelector('.controls');
    if (!controlsDiv) return false;

    const pauseBtn = document.getElementById('pauseBtn');
    const backBtn = document.getElementById('backToPlacementModalBtn');
    const clearAllBtn = document.getElementById('clearAllItemsBtn');
    const startWaveBtn = document.getElementById('startWaveBtn');

    if (slot === 'startWave') {
      if (clearAllBtn && clearAllBtn.parentNode === controlsDiv) {
        controlsDiv.insertBefore(btn, clearAllBtn);
      } else if (backBtn && backBtn.parentNode === controlsDiv) {
        controlsDiv.insertBefore(btn, backBtn);
      } else if (pauseBtn && pauseBtn.parentNode === controlsDiv) {
        controlsDiv.insertBefore(btn, pauseBtn);
      } else {
        controlsDiv.appendChild(btn);
      }
      return true;
    }

    if (slot === 'clearAll') {
      if (backBtn && backBtn.parentNode === controlsDiv) {
        controlsDiv.insertBefore(btn, backBtn);
      } else if (startWaveBtn && startWaveBtn.parentNode === controlsDiv) {
        startWaveBtn.insertAdjacentElement('afterend', btn);
      } else if (pauseBtn && pauseBtn.parentNode === controlsDiv) {
        controlsDiv.insertBefore(btn, pauseBtn);
      } else {
        controlsDiv.appendChild(btn);
      }
      return true;
    }

    // Back — after Clear All / Start Wave, before Pause
    if (pauseBtn && pauseBtn.parentNode === controlsDiv) {
      controlsDiv.insertBefore(btn, pauseBtn);
    } else if (clearAllBtn && clearAllBtn.parentNode === controlsDiv) {
      clearAllBtn.insertAdjacentElement('afterend', btn);
    } else if (startWaveBtn && startWaveBtn.parentNode === controlsDiv) {
      startWaveBtn.insertAdjacentElement('afterend', btn);
    } else {
      controlsDiv.appendChild(btn);
    }
    return true;
  }

  /**
   * Update the visibility of the clear all items button.
   * Only during placement phase when towers/bombs are on the map — never mid-wave
   * (paused or not), and never while the upgrade-towers flow is open.
   */
  updateClearAllButtonVisibility() {
    const hasItems = this.hasItemsOnMap();
    const isPlacementPhase = !!this.gameState.wave.isPlacementPhase;
    const waveActive = !!this.gameState.wave.isActive;
    const upgrading = !!this.gameState.isUpgradeSelectionMode;

    // Placement only. Mid-wave (including pause / level-up / upgrade modal) must never show Clear All.
    const shouldShow = hasItems && isPlacementPhase && !waveActive && !upgrading;
    
    const clearAllBtn = document.getElementById('clearAllItemsBtn');
    
    if (shouldShow && !clearAllBtn) {
      const newClearAllBtn = document.createElement('button');
      newClearAllBtn.id = 'clearAllItemsBtn';
      newClearAllBtn.className = 'control-btn clear-all-items-btn cta-button cta-yellow';
      newClearAllBtn.innerHTML = '<img src="assets/images/ui/clear.png" alt="" class="clear-all-items-icon" /> Clear Items';
      newClearAllBtn.onclick = async (e) => {
        e.stopPropagation();
        if (isClearItemsPickerOpen()) {
          hideClearItemsPicker();
          return;
        }
        showClearItemsPicker({
          anchorEl: newClearAllBtn,
          counts: this.getClearableItemCounts(),
          onSelect: async (scopeId) => {
            const copy = CLEAR_ITEMS_SCOPES[scopeId];
            if (!copy) return;
            const confirmed = await showConfirmModal({
              title: copy.title,
              message: copy.message,
              confirmText: copy.confirmText,
              cancelText: 'Cancel',
              confirmButtonClass: 'cta-yellow',
            });
            if (confirmed) {
              this.clearPlacedItems(scopeId);
              const clearedLabel = {
                all: 'All placed items cleared.',
                towers: 'All towers cleared.',
                jet: 'Jet towers cleared.',
                nonJet: 'Non-Jet towers cleared.',
                bombs: 'Suppression bombs cleared.',
              }[scopeId];
              if (clearedLabel) showActionToast(clearedLabel, 'warning');
            }
          },
        });
      };

      this.insertPlacementControlButton(newClearAllBtn, 'clearAll');
    } else if (!shouldShow && clearAllBtn) {
      hideClearItemsPicker();
      clearAllBtn.remove();
    }

    if (shouldShow) {
      this.reorderPlacementControls();
    }
  }

  /**
   * Counts of placed towers/bombs for the clear-items picker (0 = option disabled).
   * @returns {{ all: number, towers: number, jet: number, nonJet: number, bombs: number }}
   */
  getClearableItemCounts() {
    const towers = this.gameState.towerSystem?.getAllTowers() || [];
    const bombs = this.gameState.suppressionBombSystem?.getAllSuppressionBombs() || [];
    const jetCount = towers.filter((tower) => tower.type === CONFIG.TOWER_TYPE_JET).length;
    return {
      all: towers.length + bombs.length,
      towers: towers.length,
      jet: jetCount,
      nonJet: towers.length - jetCount,
      bombs: bombs.length,
    };
  }

  /**
   * Move placed towers and/or bombs back to inventory.
   * @param {'all'|'towers'|'jet'|'nonJet'|'bombs'} [scope='all']
   */
  clearPlacedItems(scope = 'all') {
    const clearTowers = scope === 'all' || scope === 'towers' || scope === 'jet' || scope === 'nonJet';
    const clearBombs = scope === 'all' || scope === 'bombs';

    if (clearTowers) {
      const towers = this.gameState.towerSystem?.getAllTowers() || [];
      towers.forEach((tower) => {
        if (scope === 'jet' && tower.type !== CONFIG.TOWER_TYPE_JET) return;
        if (scope === 'nonJet' && tower.type === CONFIG.TOWER_TYPE_JET) return;
        this.gameState.towerSystem?.storeTowerInInventory(tower.id);
      });
    }

    if (clearBombs) {
      const bombs = this.gameState.suppressionBombSystem?.getAllSuppressionBombs() || [];
      if (!this.gameState.player.inventory.purchasedSuppressionBombs) {
        this.gameState.player.inventory.purchasedSuppressionBombs = [];
      }
      bombs.forEach((bomb) => {
        this.gameState.player.inventory.purchasedSuppressionBombs.push({
          level: bomb.level
        });
        this.gameState.suppressionBombSystem?.removeSuppressionBomb(bomb.id);
      });
    }

    if (window.updateInventory) {
      window.updateInventory();
    }

    this.updateClearAllButtonVisibility();
  }

  /**
   * Clear all towers and bombs from map and store them in inventory
   */
  clearAllItems() {
    this.clearPlacedItems('all');
  }

  /**
   * Boss + hero intro speech bubbles on the 5th wave of a group (canvas portraits).
   */
  showBossWaveStartSpeechBubbles() {
    const isBossWave = this.waveInGroup === this.wavesPerGroup;
    if (!isBossWave) return;

    const bossPattern = getBossPatternForSpeech(this.currentWaveGroup);
    const speechBubbles = bossPattern?.speechBubbles || [];
    const speechText = (speechBubbles[0] ?? speechBubbles) || '';
    if (speechText) {
      this.showBossSpeechBubbleForWave(speechText);
    }

    if (!isFinalSurvivalBossWaveGroup(this.gameState)) {
      const heroPattern = getHeroPatternForWaveGroup(this.currentWaveGroup);
      const heroSpeech = getHeroBossWaveSpeech(heroPattern, this.gameState);
      if (heroSpeech) {
        if (isGroveAncientBlessingWaveGroup(this.currentWaveGroup)) {
          const activationLines = GROVE_INCARNATE_ANCIENT_BLESSING_POWER.activationSpeech;
          const flavor = Array.isArray(activationLines) ? activationLines[0] : activationLines;
          const combined = flavor ? `${heroSpeech}<br><br>${flavor}` : heroSpeech;
          this.showHeroSpeechBubbleForWave(combined);
          const heroAbilities = this.gameState?.heroAbilitySystem;
          if (heroAbilities) heroAbilities.skipNextActivationSpeechBubble = true;
        } else {
          this.showHeroSpeechBubbleForWave(heroSpeech);
        }
      }
    }
  }

  /**
   * Show countdown timer and then start the wave
   */
  showCountdownAndStartWave() {
    this._pendingArtifactTraderReturn = null;
    try {
      this.gameState.waveRewindSnapshot = captureWaveRewindSnapshot(this.gameState);
    } catch (e) {
      this.gameState.waveRewindSnapshot = null;
    }
    this.gameState.renderer?.resetMapReveal?.();

    // Remove clear all button if it exists
    hideClearItemsPicker();
    const clearAllBtn = document.getElementById('clearAllItemsBtn');
    if (clearAllBtn) {
      clearAllBtn.remove();
    }

    // Boss/hero speech during countdown (not after GO) so lines appear as soon as Start is clicked
    this.gameState.renderer?.startHeroNameplateFadeIn?.();
    this.showBossWaveStartSpeechBubbles();
    if (isFinalSurvivalBossWaveGroup(this.gameState)) {
      this.gameState.survivalHeroSystem?.showIntroSpeechOnStartWave?.();
    }
    
    // Get or create countdown container
    let countdownContainer = document.getElementById('wave-countdown-container');
    if (!countdownContainer) {
      const canvasContainer = document.querySelector('.canvas-container');
      if (!canvasContainer) return;
      
      countdownContainer = document.createElement('div');
      countdownContainer.id = 'wave-countdown-container';
      countdownContainer.className = 'wave-countdown-container';
      canvasContainer.appendChild(countdownContainer);
    }
    
    // Clear any existing display
    countdownContainer.innerHTML = '';
    
    const countdownDisplay = document.createElement('div');
    countdownDisplay.className = 'wave-countdown-display';
    countdownContainer.appendChild(countdownDisplay);
    
    // Create arrow element for GO (will be added when GO is shown)
    const arrowElement = document.createElement('img');
    arrowElement.className = 'countdown-arrow';
    arrowElement.src = 'assets/images/ui/countdown-arrow.png';
    arrowElement.alt = '';
    arrowElement.style.display = 'none';
    countdownContainer.appendChild(arrowElement);
    
    // Show countdown: 3, 2, 1, GO
    const countdown = [3, 2, 1, 'GO'];
    let index = 0;
    
    const showNext = () => {
      if (index >= countdown.length) {
        // Countdown complete, start the wave
        countdownContainer.remove();
        this.startActiveWave();
        return;
      }
      
      const isGo = countdown[index] === 'GO';
      
      // Show/hide arrow based on whether it's GO
      if (isGo) {
        if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('start_wave');
        arrowElement.style.display = 'block';
        arrowElement.classList.remove('countdown-arrow-fade');
        arrowElement.classList.add('countdown-arrow-visible');
      } else {
        arrowElement.style.display = 'none';
        arrowElement.classList.remove('countdown-arrow-visible', 'countdown-arrow-fade');
      }
      
      countdownDisplay.textContent = countdown[index];
      countdownDisplay.classList.remove('countdown-fade');
      countdownDisplay.classList.add('countdown-visible');
      
      // Show each number for ~0.45s (3, 2, 1) or ~0.3s (GO); GO 50% faster
      const displayDuration = isGo ? 300 : 450;
      const fadeOutDuration = 300; // Fade out duration (300ms for smooth transition)
      
      setTimeout(() => {
        countdownDisplay.classList.remove('countdown-visible');
        countdownDisplay.classList.add('countdown-fade');
        
        // Fade out arrow at the same time as GO text
        if (isGo) {
          arrowElement.classList.remove('countdown-arrow-visible');
          arrowElement.classList.add('countdown-arrow-fade');
        }
        
        setTimeout(() => {
          index++;
          showNext();
        }, fadeOutDuration); // Wait for fade out to complete before showing next
      }, displayDuration);
    };
    
    showNext();
  }

  /**
   * Start the active wave (after placement phase)
   */
  startActiveWave() {
    this.gameState.hintSystem?._expireUnshown?.('firstWaveShop');
    this.gameState.hintSystem?._expireUnshown?.('firstWaveStart');
    this.gameState.wave.isPlacementPhase = false;
    this.gameState.wave.isActive = true;
    this.updateClearAllButtonVisibility();
    // Use scenario duration if in scenario mode, otherwise use normal duration (final survival wave: untimed)
    const waveDuration = this.gameState.wave.isScenario
      ? (this.gameState.wave.scenarioWaveDuration ?? CONFIG.SCENARIO_WAVE_DURATION)
      : CONFIG.WAVE_DURATION;
    const isSurvivalFinal = isFinalSurvivalBossWaveGroup(this.gameState);
    if (isSurvivalFinal) {
      this.gameState.wave.untimedSurvival = true;
      this.gameState.wave.survivalElapsed = 0;
      this.gameState.wave.timeRemaining = Number.POSITIVE_INFINITY;
      this.gameState.survivalHeroSystem?.onWaveStart?.();
    } else {
      this.gameState.wave.untimedSurvival = false;
      this.gameState.wave.survivalElapsed = 0;
      this.gameState.wave.timeRemaining = waveDuration;
    }
    this.gameState.hexalonSampleSystem?.beginWave?.();
    
    // Close sidebar when wave starts (only if mouse is not hovering over it)
    if (window.toggleSidebar && window.checkMouseOverSidebar) {
      if (!window.checkMouseOverSidebar()) {
        window.toggleSidebar(false);
      }
    }
    
    // Track player level at wave start (for unlock checking at wave end)
    this.gameState.wave.levelAtStart = this.gameState.player.level;
    
    // Reset fire / vortex extinguishing tracking for this wave
    this.gameState.fireSystem?.resetWaveTracking();
    this.gameState.vortexSystem?.resetWaveTracking?.();

    // Reset cumulative grove damage tracking and initialize protection bonus placeholder
    if (this.gameState.gridSystem?.resetTownDamageThisWave) {
      this.gameState.gridSystem.resetTownDamageThisWave();
    }
    this.gameState.runStats?.resetTowerDamageForNewWave?.();
    this.gameState.runStats?.resetWaveStarTracking?.();
    const townCenter = this.gameState.gridSystem?.getTownCenter?.();
    // townBonusStart kept for compatibility; award is now percentage-based (see wave complete)
    this.gameState.wave.townBonusStart = townCenter ? Math.round(townCenter.maxTownHealth || CONFIG.TOWN_HEALTH_BASE) : CONFIG.TOWN_HEALTH_BASE;
    this.gameState.wave.townBonusAward = getTownProtectionBonusFull(this.currentWaveGroup);
    this.gameState.wave.townNoSpreadBonusAward = 0;
    this.gameState.wave.perfectBonusAward = 0;
    this.gameState.wave.vortexPersonalBestBonusAward = 0;
    this.gameState.wave.baseWaveReward = 0; // No base wave reward - only grove protection bonus

    // Set dynamic ignition chance based on wave-in-group scaling (survival ramps every 2 min via fireSystem)
    try {
      const effectiveChance = getEffectiveIgnitionChance(this.gameState);
      this.gameState.fireSystem?.setDynamicIgnitionChance?.(effectiveChance);
    } catch (e) {
      // ignore
    }
    
    // Fire spread rates are now per-fire-type from FIRE_SPAWN_PROBABILITIES; per-wave increment
    // is applied in fireSystem.spreadFires via getSpawnerSpreadMultiplier()

    
    // Update inventory to show placed towers (not shop)
    if (window.updateInventory) {
      window.updateInventory();
    }
    
    // Force update the timer display immediately (both old and overlay)
    const timerText = formatActiveWaveTimerText(this.gameState);
    
    const waveTimer = document.getElementById('waveTimer');
    if (waveTimer) {
      waveTimer.textContent = timerText;
    }
    
    // Update overlay timer
    const overlayWaveTimer = document.getElementById('overlayWaveTimer');
    if (overlayWaveTimer) {
      overlayWaveTimer.textContent = timerText;
    }
    
    // Update UI to show timer starting
    if (window.updateUI) {
      window.updateUI();
    }
    
    // Boss wave: reset ability timers when the wave actually begins (speech shows during countdown)
    const isBossWave = this.waveInGroup === this.wavesPerGroup;
    if (isBossWave) {
      this.gameState.bossSystem?.resetActivationCounters?.();
    }

    // Recompute spray/AOE hexes (Range Extender may be active from placement or a prior pickup)
    this.gameState.towerSystem?.refreshAllTowerAffectedHexes?.();

    // Spawn immediate starting fires when wave starts
    this.spawnImmediateFire();
    
    // Try to spawn temporary power-up items at wave start (they can also spawn during the wave)
    if (this.gameState.tempPowerUpItemSystem && !this.gameState.tutorialMode) {
      this.gameState.tempPowerUpItemSystem.trySpawnRandomItem();
    }
    
    // Trigger immediate bomber shots at wave start
    try {
      const towers = this.gameState.towerSystem?.getAllTowers?.() || [];
      towers.forEach(tower => {
        if (tower.type === CONFIG.TOWER_TYPE_BOMBER) {
          // Only fire if no active bombs and not fired very recently
          const hasActiveBombs = Array.isArray(tower.bombs) && tower.bombs.length > 0;
          const now = Date.now();
          const recent = tower.lastBombFiredAt && (now - tower.lastBombFiredAt) < 250;
          if (!hasActiveBombs && !recent) {
            this.gameState.towerSystem.createWaterBomb(tower);
            tower.timeSinceLastAttack = 0; // reset timer so regular cadence continues
          }
        } else if (tower.type === CONFIG.TOWER_TYPE_SENTINEL) {
          const hasActiveBombs = Array.isArray(tower.bombs) && tower.bombs.length > 0;
          const now = Date.now();
          const recent = tower.lastBombFiredAt && (now - tower.lastBombFiredAt) < 250;
          if (!hasActiveBombs && !recent) {
            this.gameState.towerSystem.createSentinelVolley(tower);
            tower.timeSinceLastAttack = 0;
          }
        } else if (tower.type === CONFIG.TOWER_TYPE_PERIMETER) {
          const hasActiveBombs = Array.isArray(tower.bombs) && tower.bombs.length > 0;
          const now = Date.now();
          const recent = tower.lastBombFiredAt && (now - tower.lastBombFiredAt) < 250;
          if (!hasActiveBombs && !recent) {
            this.gameState.towerSystem.createPerimeterShot(tower);
            tower.timeSinceLastAttack = 0;
          }
        } else if (tower.type === CONFIG.TOWER_TYPE_CHARGE) {
          const hasActiveBombs = Array.isArray(tower.bombs) && tower.bombs.length > 0;
          const now = Date.now();
          const recent = tower.lastBombFiredAt && (now - tower.lastBombFiredAt) < 250;
          if (!hasActiveBombs && !recent) {
            this.gameState.towerSystem.createChargeShot(tower);
            tower.timeSinceLastAttack = 0;
          }
        }
      });
    } catch (e) {
      // ignore
    }
    
    // Trigger immediate pulsing tower attacks at wave start
    try {
      this.gameState.towerSystem?.towers?.forEach?.(tower => {
        if (tower.type === CONFIG.TOWER_TYPE_PULSING) {
          const powerPerSecond = getPulsingPower(tower.powerLevel);
          const powerUps = this.gameState?.player?.powerUps || {};
          const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
          const attackInterval = getEffectiveDurationTowerAttackInterval(
            getPulsingAttackInterval(tower.rangeLevel),
            powerUps,
            tempPowerUps
          );
          const waterM = getPowerUpMultiplier('waterTowerPower', powerUps, tempPowerUps);
          const attackPower = powerPerSecond * attackInterval * waterM;
          tower.flashTime = 0.45;
          tower.pulseBurstId = (tower.pulseBurstId || 0) + 1;
          tower.pendingPulseBurst = true;
          
          // Attack the tower hex and surrounding rings immediately
          tower.affectedHexes.forEach(hexCoord => {
            const hex = this.gameState.gridSystem.getHex(hexCoord.q, hexCoord.r);
            if (hex && hex.isBurning) {
              hex.isBeingSprayed = true;
              
              const extinguished = this.gameState.fireSystem.extinguishHex(
                hexCoord.q,
                hexCoord.r,
                attackPower
              );
              
              if (extinguished && this.gameState.towerSystem.onFireExtinguished) {
                this.gameState.towerSystem.onFireExtinguished(hex.fireType, hexCoord.q, hexCoord.r);
              }
            }
          });
          
          tower.timeSinceLastAttack = 0; // Reset timer so regular cadence continues
        }
      });
    } catch (e) {
      // ignore
    }
    
    // Resume game ONLY if we're not actively in a level up state
    // Only check if upgrade selection mode is active or if the level up modal is showing
    // We ignore existing upgrade plans when starting a wave - player can use them later
    const isInUpgradeMode = this.gameState.isUpgradeSelectionMode;
    const modalOverlay = document.getElementById('modalOverlay');
    const isModalShowing = modalOverlay && modalOverlay.classList.contains('active');
    
    // If we're in upgrade mode OR modal is showing, don't resume (even if not paused yet)
    // This handles the case where level up happened during wave start
    if (isInUpgradeMode || isModalShowing) {
      // Ensure game is paused for level up
      if (!window.gameLoop?.isPaused) {
        window.gameLoop?.pause();
      }
    } else {
      // Start Wave is an explicit play action, so a leftover manual pause or mid-wave load pause must not stick.
      this.gameState.pausedByPlayer = false;
      this.gameState.loadedWithActiveWave = false;
      window.gameLoop?.resume();
      this.gameState.isPaused = false;
    }
    if (window.syncPauseButton) window.syncPauseButton();
    
    if (this.callbacks.onWaveStart) {
      this.callbacks.onWaveStart(this.gameState.wave.number);
    }

    this.gameState.hintSystem?.onActiveWaveStarted?.();
  }

  /**
   * After Timepiece rewind: return to pre–Start Wave placement (paused, Start Wave control).
   */
  finishTimepieceRewindToPlacement() {
    this.gameState.wave.isActive = false;
    this.gameState.wave.isPlacementPhase = true;
    this.gameState.loadedWithActiveWave = false;
    this.gameState.pausedByPlayer = false;
    this.gameState.isPaused = true;
    if (typeof window !== 'undefined' && window.gameLoop?.pause) {
      window.gameLoop.pause();
    }

    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) pauseBtn.style.display = 'none';

    this.enterPlacementMode({ skipMapReveal: true });

    if (typeof window !== 'undefined' && window.updateUI) window.updateUI();
    if (typeof window !== 'undefined' && window.updateInventory) window.updateInventory();
    if (typeof window !== 'undefined' && window.syncPauseButton) window.syncPauseButton();
  }

  /**
   * Initialize introduced fire types based on previous wave groups
   * This ensures we track which fire types have been seen before
   */
  initializeIntroducedFireTypes() {
    const firstWaveOfCurrentGroup = (this.currentWaveGroup - 1) * this.wavesPerGroup + 1;
    for (let w = 1; w < firstWaveOfCurrentGroup; w++) {
      const probs = getFireSpawnProbabilities(w);
      Object.entries(probs).forEach(([type, prob]) => {
        if (prob > 0) {
          this.introducedFireTypes.add(type);
        }
      });
    }
  }

  /**
   * Show placement phase modal
   * @param {{ skipEnterAnimation?: boolean }} [options]
   */
  showPlacementPhaseModal(options = {}) {
    if (maybeBeginAwardRedemptionIntroFlow(this.gameState, () => {
      this.showPlacementPhaseModal(options);
    })) {
      return;
    }

    const modal = document.getElementById('waveCompleteModal');
    
    // Prevent double-processing: if modal is already active and showing placement phase content, skip
    if (modal && modal.classList.contains('active')) {
      const existingPlacementHeader = modal.querySelector('.placement-header-container');
      if (existingPlacementHeader) {
        // First placement modal was built during init (before audio unlock); play sound when user sees it (e.g. after closing story)
        if (typeof window !== 'undefined' && window.AudioManager) {
          const isBossWave = this.waveInGroup === this.wavesPerGroup;
          window.AudioManager.playSFX(isBossWave ? 'start_boss_placement' : 'start_placement', isBossWave ? { volume: 0.35 } : {});
        }
        return;
      }
    }
    
    // Initialize introduced fire types - this must be called before detecting new types
    // It populates the set with fire types from all previous wave groups
    this.initializeIntroducedFireTypes();
    let modalTitle = modal?.querySelector('h2');
    const statsDiv = document.getElementById('waveStats');
    let continueBtn = document.getElementById('continueBtn');

    if (!continueBtn && modal) {
      continueBtn = document.createElement('button');
      continueBtn.id = 'continueBtn';
      const frame = modal.querySelector('.modal-frame-content');
      if (frame) frame.appendChild(continueBtn);
    }
    
    // If h2 doesn't exist (removed by wave complete modal), recreate it
    if (modal && !modalTitle) {
      const modalFrameContent = modal.querySelector('.modal-frame-content');
      if (modalFrameContent) {
        modalTitle = document.createElement('h2');
        modalFrameContent.insertBefore(modalTitle, modalFrameContent.firstChild);
      }
    }
    
    // Also remove any wave complete header container if it exists
    const existingHeaderContainer = modal?.querySelector('.wave-complete-header-container');
    if (existingHeaderContainer) {
      existingHeaderContainer.remove();
    }

    if (!modal || !statsDiv || !continueBtn) {
      console.warn('[Hexfire] showPlacementPhaseModal skipped — missing shell elements', {
        modal: !!modal,
        statsDiv: !!statsDiv,
        continueBtn: !!continueBtn,
      });
      return;
    }
    
    if (modal && statsDiv && continueBtn) {
      // Check if this is a boss wave (last wave in group)
      const isBossWave = this.waveInGroup === this.wavesPerGroup;
      
      const modalFrameContent = modal?.querySelector('.modal-frame-content');
      
      if (modal && modalFrameContent) {
        // Clear all old content first to prevent stale data
        statsDiv.innerHTML = '';
        
        // Within-group (waveInGroup > 1): keep hero, only update speech bubble. New group: remove and re-add hero.
        // When jumping via debug, existing hero may be from a different group - always replace in that case.
        const morphFromTrader = options.morphHeroFromArtifactTrader === true;
        const shouldKeepHero = morphFromTrader || this.shouldKeepHeroGraphicForPlacement(modal);
        if (shouldKeepHero) {
          this.removeHeroSpeechBubbleOnly(modal);
        } else {
          this.removeWaveCompleteHeroGraphic(modal);
        }
        const existingPlacementHeader = modal.querySelector('.placement-header-container');
        if (existingPlacementHeader) {
          existingPlacementHeader.remove();
        }
        const existingPlacementBossLabel = modal.querySelector('.placement-boss-header-label');
        if (existingPlacementBossLabel) {
          existingPlacementBossLabel.remove();
        }
        const existingPlacementContent = modal.querySelector('.placement-content-layout');
        if (existingPlacementContent) {
          existingPlacementContent.remove();
        }
        
        // Use same structure as wave complete modal - no frames, dark background
        modal.classList.add('active');
        modal.classList.add('upgrade-token-mask');
        modal.classList.add('placement-phase');
        if (!options.skipEnterAnimation) {
          playModalEnterAnimation(modal);
        }
        modal.style.pointerEvents = 'auto';
        
        const modalInner = modal.querySelector('.modal');
        if (modalInner) {
          modalInner.style.pointerEvents = 'auto';
          modalInner.classList.add('modal-upgrade-token');
          modalInner.classList.add('modal-no-frame'); // Remove frames and backgrounds
          // Remove old wave modal classes
          modalInner.classList.remove('wave-complete-modal', 'boss-wave-modal', 'modal-frame-9patch');
        }
        
        // Remove wave-group-complete class
        modal.classList.remove('wave-group-complete');
        
        // Remove h2 title if it exists
        if (modalTitle) {
          modalTitle.remove();
        }
        
        // Remove any existing header container to prevent duplicates
        const existingHeaderContainer = modal.querySelector('.wave-complete-header-container');
        if (existingHeaderContainer) {
          existingHeaderContainer.remove();
        }
      
      // Check if this is a wave group start (every 5 waves)
      const waveNumber = this.gameState.wave.number;
      const isWaveGroupStart = waveNumber % 5 === 1;
      
      const nextWaveNumber = (this.gameState.wave.number || 0) + 1;
      const currentWaveNumber = this.gameState.wave?.number || Math.max(1, nextWaveNumber - 1);
      const currentPathCount = getPathCountForWave(currentWaveNumber);
      const nextPathCount = getPathCountForWave(nextWaveNumber);
      const nextPathsLabel = nextPathCount === 1 ? '1 path' : `${nextPathCount} paths`;
      
      // Use the actual wave we're placing for so the modal shows correct per-wave probabilities
      // (waveInGroup can be 0 when transitioning between groups; treat as 1 for first wave of new group)
      const waveWeArePlacingFor = (this.currentWaveGroup - 1) * this.wavesPerGroup + Math.max(1, this.waveInGroup);
      let fireProbs = getFireSpawnProbabilities(waveWeArePlacingFor);
      
      // For scenarios: derive fire types from scenario's fireSpawners (not wave progression)
      const isScenario = this.gameState.wave?.isScenario === true;
      let scenarioInventoryHtml = '';
      if (isScenario && this.gameState.wave?.scenarioName) {
        const scenario = getScenarioByName(this.gameState.wave.scenarioName);
        if (scenario?.fireSpawners?.length) {
          const counts = {};
          scenario.fireSpawners.forEach(sp => {
            const t = sp.spawnerType || 'cinder';
            counts[t] = (counts[t] || 0) + 1;
          });
          const total = scenario.fireSpawners.length;
          fireProbs = {};
          Object.entries(counts).forEach(([type, count]) => {
            fireProbs[type] = count / total;
          });
        }
        // Placeholder for scenario inventory - will be populated by main.js
        const scenarioCurrency = scenario?.currency ?? CONFIG.STARTING_CURRENCY;
        scenarioInventoryHtml = `
          <div class="placement-new-item">
            <div class="placement-new-item-header">
              <label class="label label-blue">
                <span class="label-middle-bg"></span>
                <span class="label-text">YOUR INVENTORY</span>
              </label>
            </div>
            <div class="placement-scenario-currency">
              <img src="assets/images/misc/total_earned.png" alt="" class="placement-scenario-currency-icon" />
              <span>Starting currency: <span class="placement-scenario-currency-amount">$${scenarioCurrency}</span></span>
            </div>
            <div id="scenario-inventory-placeholder" class="placement-scenario-inventory inventory-grid"></div>
          </div>
        `;
      }
      
      // Format fire type names
      const fireTypeNames = {
        cinder: 'Cinder',
        flame: 'Flame',
        blaze: 'Blaze',
        firestorm: 'Firestorm',
        inferno: 'Inferno',
        cataclysm: 'Cataclysm',
        blackfyre: 'Blackfyre',
      };
      
      // Detect new fire types: first wave in the entire run where this type has >0 spawn probability.
      // Runs for every placement (e.g. boss 22-5), not only wave 1 of the group.
      // Scenarios: skip "new fire type" box - only list fire types with probabilities
      const newFireTypes = [];
      if (!isScenario) {
        if (this.currentWaveGroup === 1 && waveWeArePlacingFor === 1) {
          if (fireProbs.cinder > 0) {
            newFireTypes.push('cinder');
            this.introducedFireTypes.add('cinder');
          }
        } else {
          Object.entries(fireProbs).forEach(([type, prob]) => {
            if (prob > 0 && isFireTypeFirstAppearanceAtWave(type, waveWeArePlacingFor, fireProbs)) {
              newFireTypes.push(type);
              this.introducedFireTypes.add(type);
            }
          });
        }
      }
      
      // Detect new items (water tank on wave 1, boosters becoming available, or dig sites becoming available)
      // Scenarios: skip - items are scenario-specific, show inventory instead
      let hasNewItem = false;
      let newItemHtml = '';
      const newItems = []; // Array to collect all new items
      
      if (!isScenario) {
      Object.keys(CONFIG.WATER_TANK_TYPES || {}).forEach((typeId) => {
        if (this.introducedWaterTankTypes.has(typeId)) return;
        const typeConfig = getWaterTankTypeConfig(typeId);
        const minWaveGroup = typeConfig.minWaveGroup ?? 1;
        const unlockWaveInGroup = getWaterTankUnlockWaveInGroup(typeConfig);
        if (
          !isMapItemPlacementIntroMoment(
            this.currentWaveGroup,
            this.waveInGroup,
            minWaveGroup,
            unlockWaveInGroup,
          )
        ) {
          return;
        }

        const blastHexCount = 1 + 3 * typeConfig.explosionRings * (typeConfig.explosionRings + 1);
        const power = formatWaterDamageRate(typeConfig.explosionDamage);
        const spriteUrl = assetUrl(`assets/images/items/${typeConfig.sprite}`);
        const waterIconWidth = getWaterTankModalIconWidthPx();
        hasNewItem = true;
        newItems.push({
          type: 'water_tank_type',
          waterTankTypeId: typeId,
          html: `
            <div class="placement-new-item-frame" data-map-item-tooltip="${escapeHtmlAttribute(`Hit with water to trigger a ${typeConfig.explosionRings}-ring blast (~${blastHexCount} hexes) that extinguishes nearby fires.`)}">
              <img src="${spriteUrl}" alt="${typeConfig.name}" class="placement-new-item-icon placement-new-item-icon-water" style="width: ${waterIconWidth}px;" />
              <div class="placement-new-item-content">
                <div class="placement-new-item-name">${typeConfig.name.toUpperCase()}</div>
              </div>
            </div>
          `,
        });
      });

      // Check for boosters becoming available
      Object.values(CONFIG.TEMP_POWER_UP_ITEMS).forEach(booster => {
        if (!isMetaItemUnlocked(this.gameState, booster.id)) return;

        const availableAtWaveGroup = booster.availableAtWaveGroup || 999;
        const isFirstWaveOfGroup = this.waveInGroup === 1;
        const isBecomingAvailable = this.currentWaveGroup === availableAtWaveGroup && isFirstWaveOfGroup;
        
        if (isBecomingAvailable) {
          hasNewItem = true;
          const graphicFilename = getPowerUpGraphicFilename(booster.id);
          
          newItems.push({
            type: 'powerup',
            boosterId: booster.id, // Store boosterId so we can mark it as introduced later
            html: `
              <div class="placement-new-item-frame" data-map-item-tooltip="${escapeHtmlAttribute(`${booster.description}. Extinguish them with water to collect temporary bonuses.`)}">
                <img src="assets/images/power_ups/${graphicFilename}" alt="${booster.name}" class="placement-new-item-icon" />
                <div class="placement-new-item-content">
                  <div class="placement-new-item-name">${booster.name.toUpperCase()}</div>
                </div>
              </div>
            `
          });
          
          // Don't mark as introduced here - do it after HTML is inserted
        }
      });
      
      // Check for dig sites becoming available
      Object.keys(CONFIG.DIG_SITE_TYPES).forEach(siteTypeKey => {
        const siteType = parseInt(siteTypeKey);
        const siteConfig = CONFIG.DIG_SITE_TYPES[siteType];
        if (this.introducedDigSites.has(siteType)) return;
        const startWaveGroup = siteConfig.startWaveGroup ?? 999;
        const unlockWaveInGroup = getDigSiteUnlockWaveInGroup(siteConfig);
        if (
          !isMapItemPlacementIntroMoment(
            this.currentWaveGroup,
            this.waveInGroup,
            startWaveGroup,
            unlockWaveInGroup,
          )
        ) {
          return;
        }

        hasNewItem = true;
        newItems.push({
          type: 'dig_site',
          siteType: siteType, // Store siteType so we can mark it as introduced later
          html: `
            <div class="placement-new-item-frame" data-map-item-tooltip="${escapeHtmlAttribute('Protect dig sites from burning down to receive a bonus at the end of the wave group.')}">
              <img src="assets/images/items/${siteConfig.sprite}" alt="${siteConfig.name}" class="placement-new-item-icon placement-new-item-icon-dig-site" />
              <div class="placement-new-item-content">
                <div class="placement-new-item-name">${siteConfig.name.toUpperCase()}</div>
              </div>
            </div>
          `,
        });

        // Don't mark as introduced here - do it after HTML is inserted
      });
      
      // Check for mystery items becoming available
      Object.values(CONFIG.MYSTERY_ITEMS).forEach(mysteryItem => {
        if (this.introducedMysteryItems.has(mysteryItem.id)) return;
        const availableAtWaveGroup = mysteryItem.availableAtWaveGroup || 999;
        const unlockWaveInGroup = getMysteryItemUnlockWaveInGroup(mysteryItem);
        if (
          !isMapItemPlacementIntroMoment(
            this.currentWaveGroup,
            this.waveInGroup,
            availableAtWaveGroup,
            unlockWaveInGroup,
          )
        ) {
          return;
        }

        hasNewItem = true;
        newItems.push({
          type: 'mystery_item',
          mysteryItemId: mysteryItem.id, // Store mysteryItemId so we can mark it as introduced later
          html: `
            <div class="placement-new-item-frame" data-map-item-tooltip="${escapeHtmlAttribute(mysteryItem.description)}">
              <img src="assets/images/items/${mysteryItem.sprite}" alt="${mysteryItem.name}" class="placement-new-item-icon" style="width: 90px;" />
              <div class="placement-new-item-content">
                <div class="placement-new-item-name">${mysteryItem.name.toUpperCase()}</div>
              </div>
            </div>
          `
        });

        // Don't mark as introduced here - do it after HTML is inserted
      });

      // Artifacts (map pickups): show on placement when the category unlocks (first wave of that wave group)
      const artifactUnlockWg = CONFIG.ARTIFACT_SPAWN?.availableAtWaveGroup ?? 5;
      const isFirstWaveOfGroupArtifacts = this.waveInGroup === 1;
      if (
        isMetaItemUnlocked(this.gameState, 'artifacts') &&
        this.currentWaveGroup === artifactUnlockWg &&
        isFirstWaveOfGroupArtifacts
      ) {
        const modalSprite = CONFIG.ARTIFACT_PLACEMENT_MODAL_SPRITE || 'artifact.png';
        hasNewItem = true;
        newItems.push({
          type: 'artifact_map',
          html: `
            <div class="placement-new-item-frame" data-map-item-tooltip="${escapeHtmlAttribute(`These weird, unique trinkets don't seem very important. But they could be, to the right person.`)}">
              <img src="assets/images/artifacts/${modalSprite}" alt="Artifacts" class="placement-new-item-icon" style="width: 90px;" />
              <div class="placement-new-item-content">
                <div class="placement-new-item-name">ARTIFACTS</div>
              </div>
            </div>
          `,
        });
      }

      // Burning Crate: show on placement when it unlocks (first wave of that wave group, before chests)
      const crateCfg = CONFIG.BURNING_CRATE;
      const burningCrateUnlockWg = crateCfg?.availableAtWaveGroup ?? 6;
      if (
        isMetaItemUnlocked(this.gameState, 'burning_vaults') &&
        this.currentWaveGroup === burningCrateUnlockWg &&
        isFirstWaveOfGroupArtifacts
      ) {
        const crateSprite = crateCfg?.sprite || 'burning_crate.png';
        hasNewItem = true;
        newItems.push({
          type: 'burning_crate_map',
          html: `
            <div class="placement-new-item-frame" data-map-item-intro="burning-crate" data-map-item-tooltip="${escapeHtmlAttribute('Water drains its power while fire restores it. Lasts only one wave group. Careful, it fights back!')}">
              <img src="assets/images/items/${crateSprite}" alt="${crateCfg?.name || 'Burning Crate'}" class="placement-new-item-icon" style="width: 90px;" />
              <div class="placement-new-item-content">
                <div class="placement-new-item-name">${(crateCfg?.name || 'Burning Crate').toUpperCase()}</div>
              </div>
            </div>
          `,
        });
      }

      // Burning Chest: show on placement when it unlocks (first wave of that wave group, before vaults)
      const bcCfg = CONFIG.BURNING_CHEST;
      const burningChestUnlockWg = bcCfg?.availableAtWaveGroup ?? 8;
      if (
        isMetaItemUnlocked(this.gameState, 'burning_chests') &&
        this.currentWaveGroup === burningChestUnlockWg &&
        isFirstWaveOfGroupArtifacts
      ) {
        const bcSprite = bcCfg?.sprite || 'burning_chest.png';
        hasNewItem = true;
        newItems.push({
          type: 'burning_chest_map',
          html: `
            <div class="placement-new-item-frame" data-map-item-intro="burning-chest" data-map-item-tooltip="${escapeHtmlAttribute('Water drains its power while fire restores it. Lasts only one wave group. Careful, it fights back!')}">
              <img src="assets/images/items/${bcSprite}" alt="${bcCfg?.name || 'Burning Chest'}" class="placement-new-item-icon" style="width: 90px;" />
              <div class="placement-new-item-content">
                <div class="placement-new-item-name">${(bcCfg?.name || 'Burning Chest').toUpperCase()}</div>
              </div>
            </div>
          `,
        });
      }

      // Burning Vault: show on placement when it unlocks (first wave of that wave group)
      const bvCfg = CONFIG.BURNING_VAULT;
      const burningVaultUnlockWg = bvCfg?.availableAtWaveGroup ?? 10;
      if (
        isMetaItemUnlocked(this.gameState, 'burning_vaults') &&
        this.currentWaveGroup === burningVaultUnlockWg &&
        isFirstWaveOfGroupArtifacts
      ) {
        const bvSprite = bvCfg?.sprite || 'burning_vault.png';
        hasNewItem = true;
        newItems.push({
          type: 'burning_vault_map',
          html: `
            <div class="placement-new-item-frame" data-map-item-intro="burning-vault" data-map-item-tooltip="${escapeHtmlAttribute('Water drains its power while fire restores it. Lasts only one wave group. Careful, it fights back!')}">
              <img src="assets/images/items/${bvSprite}" alt="${bvCfg.name || 'Burning Vault'}" class="placement-new-item-icon" style="width: 90px;" />
              <div class="placement-new-item-content">
                <div class="placement-new-item-name">${(bvCfg.name || 'Burning Vault').toUpperCase()}</div>
              </div>
            </div>
          `,
        });
      }

      // Dungeon Entrances: one card per level when that level's wave-group band begins
      const isFirstWaveOfGroupDungeon = this.waveInGroup === 1 || (waveNumber % this.wavesPerGroup === 1 || waveNumber === 1);
      Object.keys(CONFIG.DUNGEON_ENTRANCE?.levels || {}).forEach((levelKey) => {
        const level = Math.max(1, Math.floor(Number(levelKey) || 1));
        const levelCfg = getDungeonLevelConfig(level);
        if (!levelCfg) return;
        if (this.introducedDungeonLevels.has(level)) return;

        const minGroup = Math.max(1, Math.floor(Number(levelCfg.waveGroupMin) || 1));
        const wave1Check = waveWeArePlacingFor === 1 && minGroup === 1;
        const groupCheck = this.currentWaveGroup === minGroup && isFirstWaveOfGroupDungeon;
        if (!wave1Check && !groupCheck) return;

        const dungeonSprite = levelCfg.sprite || `dungeon_${level}.png`;
        const dungeonName = levelCfg.name || `Dungeon Entrance ${level}`;
        const dungeonNameHtml = formatPlacementDungeonName(dungeonName);
        hasNewItem = true;
        newItems.push({
          type: 'dungeon_entrance_map',
          dungeonLevel: level,
          html: `
            <div class="placement-new-item-frame" data-map-item-tooltip="${escapeHtmlAttribute('Flood with water to discover the submerged treasures within. Each flood spawns two new entrances, treasure or not.')}">
              <img src="assets/images/items/${dungeonSprite}" alt="${dungeonName}" class="placement-new-item-icon placement-new-item-icon-dungeon" style="width: 72px;" />
              <div class="placement-new-item-content">
                <div class="placement-new-item-name">${dungeonNameHtml}</div>
              </div>
            </div>
          `,
        });
      });
      
      // Build the new items HTML with header and container
      if (hasNewItem && newItems.length > 0) {
        const itemsHtml = newItems.map(item => item.html).join('');
        const isVeryFirstWave = waveWeArePlacingFor === 1;
        let labelText;
        if (isVeryFirstWave) {
          labelText = newItems.length > 1 ? 'MAP ITEMS!' : 'MAP ITEM!';
        } else {
          labelText = newItems.length > 1 ? 'NEW MAP ITEMS!' : 'NEW MAP ITEM!';
        }
        newItemHtml = `
          <div class="placement-new-item">
            <div class="placement-new-item-header">
              <label class="label label-blue">
                <span class="label-middle-bg"></span>
                <span class="label-text">${labelText}</span>
              </label>
            </div>
            <div class="placement-new-items-container">
              ${itemsHtml}
            </div>
          </div>
        `;
      }
      }
      
      // Build boss reward section (only for boss waves) - define early so it's always available
      let bossRewardHtml = '';
      if (isBossWave) {
        const groupBonusCurrency = applyCurrencyGainBonuses(CONFIG.WAVE_GROUP_BONUS_REWARD, this.gameState);
        
        bossRewardHtml = '<div class="placement-boss-reward">';
        bossRewardHtml += '<div class="placement-boss-reward-header">';
        bossRewardHtml += '<label class="label label-green">';
        bossRewardHtml += '<span class="label-middle-bg"></span>';
        bossRewardHtml += '<span class="label-text">BOSS REWARDS</span>';
        bossRewardHtml += '</label>';
        bossRewardHtml += '</div>';
        bossRewardHtml += '<div class="placement-boss-reward-content">';
        
        // Upgrade Token
        bossRewardHtml += '<div class="placement-boss-reward-item">';
        bossRewardHtml += '<div class="placement-boss-reward-frame">';
        bossRewardHtml += '<img src="assets/images/items/upgrade_token.png" alt="Upgrade Plans" class="placement-boss-reward-icon" />';
        bossRewardHtml += '</div>';
        bossRewardHtml += '<div class="placement-boss-reward-text">';
        bossRewardHtml += '<div class="placement-boss-reward-amount modal-luckiest-figure" style="color: #ff67e7;">+1</div>';
        bossRewardHtml += '<div class="placement-boss-reward-label-text">UPGRADE<br>PLANS</div>';
        bossRewardHtml += '</div>';
        bossRewardHtml += '</div>';
        
        // Group Bonus
        bossRewardHtml += '<div class="placement-boss-reward-item">';
        bossRewardHtml += '<div class="placement-boss-reward-frame">';
        bossRewardHtml += '<img src="assets/images/misc/group_bonus.png" alt="Group Bonus" class="placement-boss-reward-icon" />';
        bossRewardHtml += '</div>';
        bossRewardHtml += '<div class="placement-boss-reward-text">';
        bossRewardHtml += `<div class="placement-boss-reward-amount modal-luckiest-figure" style="color: #00FF88;">$${groupBonusCurrency}</div>`;
        bossRewardHtml += '<div class="placement-boss-reward-label-text">BOSS<br>BONUS</div>';
        bossRewardHtml += '</div>';
        bossRewardHtml += '</div>';
        
        bossRewardHtml += '</div>';
        bossRewardHtml += '</div>';
      }
      
      // Vortex intros go in the FIRE TYPES row (red frames), not MAP ITEMS
      const newVortexIntros = [];
      if (!isScenario) {
        const isFirstWaveOfGroupVortex =
          this.waveInGroup === 1 || waveNumber % this.wavesPerGroup === 1 || waveNumber === 1;

        const maybeIntroduceVortexLevel = (levelKey, isFast) => {
          const level = Math.max(1, Math.floor(Number(levelKey) || 1));
          const levelCfg = getVortexLevelConfig(level, { isFast });
          if (!levelCfg) return;
          const introducedSet = isFast
            ? this.introducedFastVortexLevels
            : this.introducedVortexLevels;
          if (introducedSet.has(level)) return;

          const minGroup = Math.max(1, Math.floor(Number(levelCfg.waveGroupMin) || 1));
          const wave1Check = waveWeArePlacingFor === 1 && minGroup === 1;
          const groupCheck = this.currentWaveGroup === minGroup && isFirstWaveOfGroupVortex;
          if (!wave1Check && !groupCheck) return;

          newVortexIntros.push({ level, isFast });
          introducedSet.add(level);
        };

        Object.keys(CONFIG.VORTEX?.levels || {}).forEach((levelKey) => {
          maybeIntroduceVortexLevel(levelKey, false);
        });
        Object.keys(CONFIG.VORTEX?.fastLevels || {}).forEach((levelKey) => {
          maybeIntroduceVortexLevel(levelKey, true);
        });
      }

      // Build fire types section
      let fireTypesHtml = '';
      const fireTypeStrength = {
        'cinder': 1,
        'flame': 2,
        'blaze': 3,
        'firestorm': 4,
        'inferno': 5,
        'cataclysm': 6,
        'blackfyre': 7,
      };
      
      const fireTypes = Object.entries(fireProbs)
        .filter(([type, prob]) => prob > 0)
        .map(([type, prob]) => ({
          type: type,
          name: fireTypeNames[type] || type.charAt(0).toUpperCase() + type.slice(1),
          prob: prob,
          strength: fireTypeStrength[type] || 999
        }))
        .sort((a, b) => a.strength - b.strength);
      
      const vortexTypeRows = this.gameState?.tutorialMode
        ? []
        : placementVortexTypesForWaveGroup(this.currentWaveGroup, this.gameState);

      if (fireTypes.length > 0 || newVortexIntros.length > 0 || vortexTypeRows.length > 0) {
        // Calculate rounded percentages
        const percentages = fireTypes.map(({ type, name, prob, strength }) => ({
          type,
          name,
          prob,
          strength,
          percentFloat: prob * 100,
          percentRounded: Math.floor(prob * 100),
          remainder: (prob * 100) - Math.floor(prob * 100)
        }));
        
        let totalRounded = percentages.reduce((sum, p) => sum + p.percentRounded, 0);
        const difference = 100 - totalRounded;
        
        if (difference > 0 && percentages.length > 0) {
          percentages.sort((a, b) => b.remainder - a.remainder);
          for (let i = 0; i < difference && i < percentages.length; i++) {
            percentages[i].percentRounded += 1;
          }
          percentages.sort((a, b) => a.strength - b.strength);
        }
        
        // Build new fire type display (if any)
        let newFireTypeHtml = '';
        if (newFireTypes.length > 0) {
          newFireTypes.forEach(fireType => {
            const fireConfig = getFireTypeConfig(fireType);
            const fireName = fireTypeNames[fireType] || fireType.charAt(0).toUpperCase() + fireType.slice(1);
            const fireColor = fireConfig ? fireConfig.color : '#FFD700';
            const extinguishTime = fireConfig ? fireConfig.extinguishTime : 0;
            const damagePerSecond = fireConfig ? fireConfig.damagePerSecond : 0;
            
            // Format fire type name for display (wrap firestorm and cataclysm)
            let displayName = fireName.toUpperCase();
            let nameClass = 'placement-new-fire-type-name';
            let nameStyle = '';
            if (fireType === 'firestorm') {
              displayName = 'FIRE<br>STORM';
              nameClass += ' placement-new-fire-type-name-wrapped';
            } else if (fireType === 'cataclysm') {
              displayName = 'CATA-<br>CLYSM';
              nameClass += ' placement-new-fire-type-name-wrapped';
            } else if (fireType === 'blackfyre') {
              displayName = 'BLACK<br>FYRE';
              nameClass += ' placement-new-fire-type-name-wrapped placement-blackfyre-name-color-anim';
            } else if (fireType === 'cinder') {
              // Cinder fire type uses black text instead of white
              nameStyle = ' style="color: black;"';
            }
            
            const newTypeRowClass = fireType === CONFIG.FIRE_TYPE_BLACKFYRE ? ' placement-new-fire-type--dark-fire' : '';
            const fireTypeHeaderLabel = this.currentWaveGroup === 1 ? 'FIRE TYPE' : 'NEW FIRE TYPE';
            newFireTypeHtml += `<div class="placement-new-fire-type${newTypeRowClass}">`;
            newFireTypeHtml += '<div class="placement-new-fire-type-frame">';
            newFireTypeHtml += '<div class="placement-new-fire-type-header">';
            newFireTypeHtml += '<img src="assets/images/ui/icon-fire-type.png" alt="Fire" class="placement-new-fire-type-icon" />';
            newFireTypeHtml += `<div class="placement-new-fire-type-label">${fireTypeHeaderLabel}</div>`;
            newFireTypeHtml += '</div>';
            newFireTypeHtml += '<div class="placement-new-fire-type-content">';
            newFireTypeHtml += '<div class="placement-new-fire-type-left">';
            newFireTypeHtml += `<div class="placement-new-fire-type-hex-wrapper">`;
            newFireTypeHtml += `<div class="placement-new-fire-type-hex-border"></div>`;
            if (fireType === CONFIG.FIRE_TYPE_BLACKFYRE) {
              newFireTypeHtml += `<div class="placement-new-fire-type-hex placement-new-fire-type-hex--rim" aria-hidden="true"></div>`;
            }
            const newTypeHexClass =
              fireType === CONFIG.FIRE_TYPE_BLACKFYRE
                ? 'placement-new-fire-type-hex placement-blackfyre-color-anim'
                : 'placement-new-fire-type-hex';
            const newTypeHexStyle =
              fireType === CONFIG.FIRE_TYPE_BLACKFYRE ? '' : ` style="background: ${fireColor};"`;
            newFireTypeHtml += `<div class="${newTypeHexClass}"${newTypeHexStyle}></div>`;
            newFireTypeHtml += `<div class="${nameClass}"${nameStyle}>${displayName}</div>`;
            newFireTypeHtml += `</div>`;
            newFireTypeHtml += '</div>';
            newFireTypeHtml += '<div class="placement-new-fire-type-right">';
            newFireTypeHtml += `<div class="placement-new-fire-type-stat"><img src="assets/images/misc/health.png" alt="HP" /> ${formatDisplayHundredths(extinguishTime)}HP</div>`;
            newFireTypeHtml += `<div class="placement-new-fire-type-stat"><img src="assets/images/misc/damage.png" alt="Damage" /> ${formatDisplayHundredths(damagePerSecond)}HP/s</div>`;
            newFireTypeHtml += '</div>';
            newFireTypeHtml += '</div>';
            newFireTypeHtml += '</div>';
            newFireTypeHtml += '</div>';
          });
        }

        // New vortex cards — same red frame as new fire types, shown in the same row
        let newVortexHtml = '';
        newVortexIntros.forEach(({ level, isFast }) => {
          const levelCfg = getVortexLevelConfig(level, { isFast }) || {};
          const vortexName = levelCfg.name || (isFast ? `Fast Fire Vortex ${level}` : `Fire Vortex ${level}`);
          const vortexSprite = levelCfg.sprite || 'vortex_squall.png';
          const vortexColor = levelCfg.color || '#FF8C00';
          const maxHealth = Math.max(1, Number(levelCfg.maxHealth) || 1);
          const dps = Math.max(0, Number(levelCfg.damagePerSecond) || 0);
          const moveSecs = Math.max(0.5, Number(levelCfg.moveIntervalSeconds) || (isFast ? 5 : 10));
          const spinRps = Math.max(0.05, Number(levelCfg.spinRevolutionsPerSecond) || 0.35);
          const spinDurationSec = (1 / spinRps).toFixed(3);
          const vortexHeaderLabel = isFast
            ? (this.currentWaveGroup === 1 ? 'FAST VORTEX TYPE' : 'NEW FAST VORTEX TYPE')
            : (this.currentWaveGroup === 1 ? 'VORTEX TYPE' : 'NEW VORTEX TYPE');
          // Split "Fire Squall" / "Fast Fire Squall" → multi-line under the icon
          const nameParts = String(vortexName).trim().split(/\s+/);
          let displayVortexName;
          if (isFast && nameParts.length >= 3 && nameParts[0].toLowerCase() === 'fast') {
            displayVortexName = `FAST ${nameParts[1].toUpperCase()}<br>${nameParts.slice(2).join(' ').toUpperCase()}`;
          } else if (nameParts.length >= 2) {
            displayVortexName = `${nameParts[0].toUpperCase()}<br>${nameParts.slice(1).join(' ').toUpperCase()}`;
          } else {
            displayVortexName = vortexName.toUpperCase();
          }

          const vortexCardClass = levelCfg.blackfyreVisuals
            ? 'placement-new-fire-type placement-new-vortex placement-new-fire-type--dark-fire'
            : 'placement-new-fire-type placement-new-vortex';
          const vortexIntroKey = `${isFast ? 'fast' : 'standard'}-${level}`;
          const vortexNameClass = levelCfg.blackfyreVisuals
            ? 'placement-new-vortex-name placement-blackfyre-name-color-anim'
            : 'placement-new-vortex-name';
          const vortexNameStyle = levelCfg.blackfyreVisuals ? '' : ` style="color: ${vortexColor};"`;
          newVortexHtml += `<div class="${vortexCardClass}" data-vortex-intro="${vortexIntroKey}">`;
          newVortexHtml += '<div class="placement-new-fire-type-frame">';
          newVortexHtml += '<div class="placement-new-fire-type-header">';
          newVortexHtml += `<div class="placement-new-fire-type-label">${vortexHeaderLabel}</div>`;
          newVortexHtml += '</div>';
          newVortexHtml += '<div class="placement-new-fire-type-content">';
          newVortexHtml += '<div class="placement-new-fire-type-left placement-new-vortex-left">';
          newVortexHtml += `<img src="${assetUrl(`assets/images/items/${vortexSprite}`)}" alt="${vortexName}" class="placement-new-vortex-sprite" style="--vortex-spin-duration: ${spinDurationSec}s;" />`;
          newVortexHtml += `<div class="${vortexNameClass}"${vortexNameStyle}>${displayVortexName}</div>`;
          newVortexHtml += '</div>';
          newVortexHtml += '<div class="placement-new-fire-type-right">';
          newVortexHtml += `<div class="placement-new-fire-type-stat"><img src="assets/images/misc/health.png" alt="HP" /> ${formatDisplayHundredths(maxHealth)}HP</div>`;
          newVortexHtml += `<div class="placement-new-fire-type-stat"><img src="assets/images/misc/damage.png" alt="Damage" /> ${formatDisplayHundredths(dps)}HP/s</div>`;
          newVortexHtml += `<div class="placement-new-fire-type-stat"><img src="assets/images/misc/clock.png" alt="Move" /> Moves every ${formatDisplayHundredths(moveSecs)}s</div>`;
          newVortexHtml += '</div>';
          newVortexHtml += '</div>';
          newVortexHtml += '</div>';
          newVortexHtml += '</div>';
        });
        
        fireTypesHtml = '<div class="placement-fire-types">';
        fireTypesHtml += '<div class="placement-fire-types-header">';
        fireTypesHtml += '<label class="label label-red">';
        fireTypesHtml += '<span class="label-middle-bg"></span>';
        fireTypesHtml += '<span class="label-text">FIRE TYPES THIS WAVE</span>';
        fireTypesHtml += '</label>';
        fireTypesHtml += '</div>';
        if (newFireTypeHtml || newVortexHtml) {
          fireTypesHtml += `<div class="placement-new-fire-type-row">${newFireTypeHtml}${newVortexHtml}</div>`;
        }
        fireTypesHtml += `<div class="${placementFireTypesFrameClass()}">`;
        
        percentages.forEach(({ type, name, percentFloat, prob }) => {
          if (prob <= 0) return;
          
          // Format: use hundredths when needed (value < 1% or has fractional part beyond whole)
          const hasFraction = Math.abs(percentFloat - Math.round(percentFloat)) > 0.001;
          const percentDisplay = (percentFloat < 1 || hasFraction)
            ? formatDisplayHundredths(percentFloat) + '%'
            : Math.round(percentFloat) + '%';
          const fireConfig = getFireTypeConfig(type);
          const fireColor = fireConfig ? fireConfig.color : '#FFD700';
          const extinguishTime = fireConfig ? fireConfig.extinguishTime : 0;
          const damagePerSecond = fireConfig ? fireConfig.damagePerSecond : 0;
          
          const darkFire = type === CONFIG.FIRE_TYPE_BLACKFYRE;
          const entryMod = darkFire ? ' placement-fire-type-entry--dark-fire' : '';
          const hexCell = darkFire
            ? `<span class="placement-fire-type-hex-stack"><span class="placement-fire-type-hex placement-fire-type-hex--rim" aria-hidden="true"></span><span class="placement-fire-type-hex placement-fire-type-hex--fill placement-blackfyre-color-anim"></span></span>`
            : `<span class="placement-fire-type-hex" style="background: ${fireColor};"></span>`;
          const nameClass = darkFire
            ? 'placement-fire-type-name placement-blackfyre-name-color-anim'
            : 'placement-fire-type-name';
          const nameStyle = darkFire ? '' : ` style="color: ${fireColor};"`;
          fireTypesHtml += `<div class="placement-fire-type-entry${entryMod}">`;
          fireTypesHtml += hexCell;
          fireTypesHtml += `<span class="${nameClass}"${nameStyle}>${name}</span>`;
          fireTypesHtml += `<span class="placement-fire-type-stat placement-fire-type-stat-hp"><img src="assets/images/misc/health.png" alt="" /> ${formatDisplayHundredths(extinguishTime)}HP</span>`;
          fireTypesHtml += `<span class="placement-fire-type-stat placement-fire-type-stat-dps"><img src="assets/images/misc/damage.png" alt="" /> ${formatDisplayHundredths(damagePerSecond)}HP/s</span>`;
          const spawnKind = isScenario ? 'scenario' : 'fire';
          fireTypesHtml += placementSpawnPercentSpanHtml(
            percentDisplay,
            ` data-spawn-kind="${spawnKind}" data-spawn-name="${escapePlacementTip(name)}" data-spawn-percent="${escapePlacementTip(percentDisplay)}"`,
          );
          fireTypesHtml += `</div>`;
        });

        if (vortexTypeRows.length > 0) {
          if (percentages.some((row) => row.prob > 0)) {
            fireTypesHtml += '<div class="placement-vortex-type-gap"></div>';
          }
          fireTypesHtml += placementVortexTypeRowsHtml(vortexTypeRows);
        }
        
        fireTypesHtml += '</div>';
        fireTypesHtml += '<div class="placement-start-button-container"></div>';
        fireTypesHtml += '</div>';
      } else if (!isScenario) {
        // No positive spawn probabilities (edge case) — still need START PLACEMENT mount point
        fireTypesHtml = '<div class="placement-fire-types">';
        fireTypesHtml += '<div class="placement-fire-types-header">';
        fireTypesHtml += '<label class="label label-red">';
        fireTypesHtml += '<span class="label-middle-bg"></span>';
        fireTypesHtml += '<span class="label-text">FIRE TYPES THIS WAVE</span>';
        fireTypesHtml += '</label></div>';
        fireTypesHtml += `<div class="${placementFireTypesFrameClass()}"></div>`;
        fireTypesHtml += '<div class="placement-start-button-container"></div>';
        fireTypesHtml += '</div>';
      }
      
      // Build boss section
      let bossHtml = '';
      if (isBossWave && this.gameState?.renderer) {
        // Endless: only group1–group22 portraits exist; reuse group22 for higher groups (no group23.png request).
        const bossPortraitGroup = Math.min(
          this.currentWaveGroup,
          Math.max(1, Math.floor(Number(CONFIG.FINAL_WAVE_GROUP)) || 22)
        );
        const currentBossKey = `group${bossPortraitGroup}`;
        const imagePath = `assets/images/creatures/${currentBossKey}.png`;
        const effectiveBossKey = this.gameState.renderer.getEffectiveBossGroupKey(this.currentWaveGroup);
        const fallbackPath = `assets/images/creatures/${effectiveBossKey}.png`;
        const bossPattern = getBossPatternForWaveGroup(this.currentWaveGroup);
        
        if (bossPattern) {
          const bossName = bossPattern.name || 'Unknown';
          const bossTitle = bossPattern.title || '';
          const abilities = bossPattern.abilities || [];
          const abilitiesHtml = abilities.map(a => {
            const name = (a.name || a.type).toUpperCase();
            const desc = getPlacementBossAbilityDescription(a);
            return `<div class="placement-boss-ability"><div class="placement-boss-power">${name}</div>${desc ? `<div class="placement-boss-description">${desc}</div>` : ''}</div>`;
          }).join('');
          const titleHtml = bossTitle ? `<div class="placement-boss-title">${bossTitle}</div>` : '';
          bossHtml = `
              <div class="placement-boss-section">
                <div class="placement-boss-frame">
                  <img src="${imagePath}" alt="${bossName}" class="placement-boss-image" onerror="this.onerror=null;this.src='${fallbackPath}'" />
                </div>
                <div class="placement-boss-info-frame">
                  <div class="placement-boss-info-row">
                    <img src="assets/images/ui/icon-boss.png" alt="Boss" class="placement-boss-icon" />
                    <div class="placement-boss-text-group">
                      <div class="placement-boss-label">BOSS:</div>
                      <div class="placement-boss-name">${bossName.toUpperCase()}</div>
                      ${titleHtml}
                    </div>
                  </div>
                  <div class="placement-boss-info-row">
                    <img src="assets/images/ui/icon-power.png" alt="Power" class="placement-boss-icon" />
                    <div class="placement-boss-text-group placement-boss-abilities-group">
                      <div class="placement-boss-power-label">POWER:</div>
                      ${abilitiesHtml}
                    </div>
                  </div>
                </div>
              </div>
            `;
        }
      }
      
        // Create header container with header-bg-red.png
        const headerContainer = document.createElement('div');
        headerContainer.className = 'placement-header-container';
        headerContainer.style.cssText = 'position: relative; display: flex; justify-content: center; align-items: center; width: 100%; margin-bottom: 5px!important;';
        
        const headerImage = document.createElement('img');
        headerImage.src = 'assets/images/ui/header-bg-red.png';
        headerImage.style.cssText = 'width: 800px; height: auto; image-rendering: crisp-edges; position: relative; z-index: 1;';
        headerContainer.appendChild(headerImage);
        
        // Add "Wave [x-y] Placement Phase" or "[Scenario Name] Placement Phase" text overlay
        // Include wave group name pill to the left (regular and boss waves only, not scenarios)
        const scenarioName = this.gameState.wave?.scenarioName;
        const headerContentWrapper = document.createElement('div');
        headerContentWrapper.style.cssText = 'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; display: flex; align-items: center; gap: 12px; pointer-events: none;';
        
        if (!isScenario) {
          const waveGroupPill = document.createElement('div');
          waveGroupPill.className = 'placement-wave-group-pill';
          waveGroupPill.textContent = getWaveGroupName(this.currentWaveGroup);
          headerContentWrapper.appendChild(waveGroupPill);
        }
        
        const headerText = document.createElement('div');
        headerText.textContent = isScenario && scenarioName
          ? `${scenarioName} Placement Phase`
          : `WAVE ${this.currentWaveGroup}-${this.waveInGroup} PLACEMENT PHASE`;
        headerText.style.cssText = 'color: #FFFFFF; font-size: 32px; font-weight: bold; font-family: "Exo 2", sans-serif; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8); white-space: nowrap;';
        headerContentWrapper.appendChild(headerText);
        headerContainer.appendChild(headerContentWrapper);
        
        // Add BOSS label for boss waves
        if (isBossWave) {
          const bossLabel = document.createElement('div');
          bossLabel.className = 'placement-boss-header-label';
          bossLabel.innerHTML = `
            <img src="assets/images/ui/icon-boss-fire.png" alt="Boss" class="placement-boss-header-icon" />
            <span class="placement-boss-header-text">BOSS</span>
          `;
          headerContainer.appendChild(bossLabel);
        }
        
        // Insert header at the beginning of modal content
        modalFrameContent.insertBefore(headerContainer, modalFrameContent.firstChild);
        
        // Shop / inventory hint: only on the first campaign placement (wave 1, group 1)
        const showShopPlacementInstructions =
          !isScenario &&
          this.currentWaveGroup === 1 &&
          this.waveInGroup === 1;
        const instructionText = showShopPlacementInstructions
          ? '<p class="placement-instructions">Purchase items from the shop. Drag and drop them from your inventory to place on the map. Items cannot be repositioned while a wave is active.</p>'
          : '';
        
        // Build main content layout
        let mainContentHtml = '';
        if (isBossWave && bossHtml) {
          // Boss wave: two-column layout
          const middleSection = isScenario ? scenarioInventoryHtml : (hasNewItem ? newItemHtml : '');
          mainContentHtml = `
            <div class="placement-content-layout placement-content-boss">
              <div class="placement-left-column">
                ${bossHtml}
              </div>
              <div class="placement-right-column">
                ${middleSection}
                ${bossRewardHtml}
                ${fireTypesHtml}
              </div>
            </div>
          `;
        } else {
          // Non-boss wave: center the right column content
          const middleSection = isScenario ? scenarioInventoryHtml : (hasNewItem ? newItemHtml : '');
          mainContentHtml = `
            <div class="placement-content-layout placement-content-centered">
              <div class="placement-center-column">
                ${middleSection}
                ${fireTypesHtml}
              </div>
            </div>
          `;
        }
        
        statsDiv.innerHTML = `
          ${instructionText}
          ${mainContentHtml}
        `;
        wirePlacementSpawnPercentTooltips(statsDiv);
        wirePlacementNewMapItemTooltips(modal);
        
        // Populate scenario inventory placeholder (main.js provides this)
        if (isScenario && typeof this.gameState.populateScenarioInventoryPlaceholder === 'function') {
          this.gameState.populateScenarioInventoryPlaceholder();
        }
        
        // Play placement modal sound (standard vs boss)
        if (typeof window !== 'undefined' && window.AudioManager) {
          window.AudioManager.playSFX(isBossWave ? 'start_boss_placement' : 'start_placement', isBossWave ? { volume: 0.35 } : {});
        }

        // Hero graphic: skip entirely for scenarios; within-group keeps existing hero and just updates speech bubble; new group adds fresh hero
        if (!this.gameState.wave?.isScenario) {
          if (options.morphHeroFromArtifactTrader && modal.querySelector('.wave-complete-hero-graphic')) {
            this.morphHeroGraphicForPlacement(modal, this.currentWaveGroup, this.waveInGroup, 'placement');
          } else if (shouldKeepHero) {
            this.addHeroSpeechBubbleOnly(modal, this.currentWaveGroup, this.waveInGroup, 'placement', 100);
          } else {
            this.addHeroGraphic(modal, this.currentWaveGroup, this.waveInGroup, 'placement');
          }
        }

        
        // Mark all new items as introduced AFTER HTML is inserted into DOM
        newItems.forEach(item => {
          if (item.type === 'dig_site' && item.siteType) {
            this.introducedDigSites.add(item.siteType);
          } else if (item.type === 'powerup' && item.boosterId) {
            this.introducedBoosters.add(item.boosterId);
          } else if (item.type === 'mystery_item' && item.mysteryItemId) {
            this.introducedMysteryItems.add(item.mysteryItemId);
          } else if (item.type === 'artifact_map') {
            this.introducedPlacementModalMapCategories.add('artifacts');
          } else if (item.type === 'burning_crate_map') {
            this.introducedPlacementModalMapCategories.add('burning_crate');
          } else if (item.type === 'burning_chest_map') {
            this.introducedPlacementModalMapCategories.add('burning_chest');
          } else if (item.type === 'burning_vault_map') {
            this.introducedPlacementModalMapCategories.add('burning_vault');
          } else if (item.type === 'dungeon_entrance_map' && item.dungeonLevel) {
            this.introducedDungeonLevels.add(item.dungeonLevel);
          } else if (item.type === 'water_tank_type' && item.waterTankTypeId) {
            this.introducedWaterTankTypes.add(item.waterTankTypeId);
          }
        });
      
        // Setup continue button — in flow under fire types (same idea as Collect on wave complete modals)
        modal.querySelector('.placement-start-button-fixed')?.remove();
        const buttonContainer = modalFrameContent.querySelector('.placement-start-button-container');
        if (continueBtn && buttonContainer) {
          buttonContainer.innerHTML = '';
          buttonContainer.style.marginTop = '6px';

          if (this._pendingArtifactTraderReturn) {
            const backToTraderBtn = document.createElement('button');
            backToTraderBtn.id = 'backToArtifactTraderBtn';
            backToTraderBtn.type = 'button';
            backToTraderBtn.className =
              'choice-btn cta-button cta-orange placement-start-button placement-modal-back-btn';
            backToTraderBtn.innerHTML =
              '<img src="assets/images/ui/arrow.png" alt="" class="control-btn-icon placement-back-arrow" /> Back';
            backToTraderBtn.setAttribute('aria-label', 'Back to artifact trader');
            backToTraderBtn.onclick = () => {
              if (typeof window !== 'undefined' && window.AudioManager) {
                window.AudioManager.playSFX('button2');
              }
              this.returnToArtifactTraderFromPlacement();
            };
            buttonContainer.appendChild(backToTraderBtn);
          }

          if (continueBtn.parentElement) {
            continueBtn.parentElement.removeChild(continueBtn);
          }
          continueBtn.textContent = 'START PLACEMENT';
          continueBtn.className = 'choice-btn cta-button cta-purple placement-start-button';
          continueBtn.style.width = 'auto';
          continueBtn.style.minWidth = 'auto';
          continueBtn.style.maxWidth = 'none';
          continueBtn.style.margin = '0';
          continueBtn.style.display = 'block';
          continueBtn.style.visibility = 'visible';
          continueBtn.onclick = null;
          continueBtn.onclick = () => {
            this.gameState.hintSystem?.dismissOrExpire?.('firstPlacementIntro');
            closeModalOverlay(modal, {
              extraRemove: ['upgrade-token-mask', 'placement-phase'],
              onDone: () => {
                const modalInner = modal.querySelector('.modal');
                if (modalInner) {
                  modalInner.classList.remove('modal-upgrade-token', 'modal-no-frame');
                  modalInner.style.pointerEvents = '';
                }
                this.enterPlacementMode();
              },
            });
          };
          buttonContainer.appendChild(continueBtn);
          if (
            this.currentWaveGroup === 1 &&
            this.waveInGroup === 1 &&
            !this.gameState.wave?.isScenario &&
            !this.gameState.scenarioMode
          ) {
            this.gameState.hintSystem?.notify?.('firstPlacementIntro');
          }
          if (statsDiv.querySelector('[data-vortex-intro="fast-1"]')) {
            this.gameState.hintSystem?.notify?.('placementFastFireSquall');
          }
          if (statsDiv.querySelector('[data-map-item-intro="burning-crate"]')) {
            this.gameState.hintSystem?.notify?.('placementBurningCrate');
          }
          if (statsDiv.querySelector('[data-map-item-intro="burning-chest"]')) {
            this.gameState.hintSystem?.notify?.('placementBurningChest');
          }
          if (statsDiv.querySelector('[data-map-item-intro="burning-vault"]')) {
            this.gameState.hintSystem?.notify?.('placementBurningVault');
          }
        }
        this.fitPlacementNewItemRow(modal);
      }
    }
  }

  /**
   * Keep the new-item row on one line when it fits. When four or more cards
   * would cross the right edge, wrap — four items use a 2×2 grid; larger counts
   * start wider and step down until they fit.
   * @param {HTMLElement} [modal]
   */
  fitPlacementNewItemRow(modal = document.getElementById('waveCompleteModal')) {
    if (!modal?.classList.contains('active') || !modal.classList.contains('placement-phase')) return;
    const container = modal.querySelector('.placement-new-items-container');
    if (!container) return;
    const frames = [...container.querySelectorAll(':scope > .placement-new-item-frame')];
    const clearWrap = () => {
      container.classList.remove('placement-new-items-wrapped');
      container.style.maxWidth = '';
      container.style.width = '';
    };
    if (frames.length < 4) {
      clearWrap();
      return;
    }

    const gutter = 20;
    const limit = window.innerWidth - gutter;
    const gap = parseFloat(getComputedStyle(container).columnGap) || 15;
    const cardW = frames[0].offsetWidth || 297;
    const rowWidth = (cols) => cols * cardW + Math.max(0, cols - 1) * gap;

    const rightEdge = () => Math.max(...frames.map((el) => el.getBoundingClientRect().right));

    clearWrap();
    if (rightEdge() <= limit + 0.5) return;

    // Explicit width, not just max-width: the item row's parent is narrower than
    // three cards, so a max-width alone still wraps at the parent and drops to two.
    const applyCols = (cols) => {
      const size = `${Math.ceil(rowWidth(cols)) + 2}px`;
      container.classList.add('placement-new-items-wrapped');
      container.style.width = size;
      container.style.maxWidth = size;
    };

    let cols = frames.length === 4 ? 2 : frames.length - 1;
    applyCols(cols);
    const minCols = frames.length === 4 ? 2 : 1;
    while (cols > minCols && rightEdge() > limit + 0.5) {
      cols -= 1;
      applyCols(cols);
    }
  }

  /**
   * Generate tooltip content for boss pattern
   * @param {Object} bossPattern - Boss pattern object from CONFIG
   * @returns {string} HTML tooltip content
   */
  generateBossTooltipContent(bossPattern) {
    if (!bossPattern) return '';
    
    const bossName = bossPattern.name || 'Unknown';
    const abilities = bossPattern.abilities || [];
    const abilitiesContent = abilities.map(a => {
      const name = a.name || a.type;
      const desc = getPlacementBossAbilityDescription(a);
      return `<div style="margin-bottom: 6px;"><span style="font-weight: bold;">${name}</span>${desc ? `: ${desc}` : ''}</div>`;
    }).join('');
    
    return `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 4px; font-size: 16px;">${bossName}</div>
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 6px; font-size: 14px;">Power:</div>
      <div style="color: #FFFFFF; font-size: 13px; line-height: 1.6;">${abilitiesContent}</div>
    `;
  }

  /**
   * Enter actual placement mode (after modal)
   */
  enterPlacementMode(options = {}) {
    // Discoveries deferred under wave-complete / placement overlays can present now.
    this.gameState.progressionSystem?.flushDeferredUnlockModals?.();

    if (!options.skipMapReveal) {
      if (this.waveInGroup === 1) {
        // Already faded in for the first-award tip — don't restart that fade.
        if (this.gameState.renderer?.mapAwaitingReveal) {
          this.gameState.renderer.startMapReveal?.();
        }
      } else {
        this.gameState.renderer?.resetMapReveal?.();
      }
    }

    if (isFinalSurvivalBossWaveGroup(this.gameState)) {
      if (!this.gameState.survivalHeroSystem?.started) {
        this.gameState.survivalHeroSystem?.onEnterPlacement?.();
      }
      this.gameState.renderer?.startHeroPlacementReveal?.();
    } else if (this.waveInGroup === this.wavesPerGroup) {
      this.gameState.renderer?.startBossPlacementReveal?.();
      this.gameState.renderer?.startHeroPlacementReveal?.();
    }

    // Hide pause button during placement phase (Start Wave button will be shown instead)
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) {
      pauseBtn.style.display = 'none';
    }

    // Set up "Start Wave" button in controls area
    const controlsDiv = document.querySelector('.controls');
    if (controlsDiv) {
      // Remove any existing Start Wave + Back buttons first
      const existingBtn = document.getElementById('startWaveBtn');
      if (existingBtn) {
        existingBtn.remove();
      }
      const existingBackBtn = document.getElementById('backToPlacementModalBtn');
      if (existingBackBtn) {
        existingBackBtn.remove();
      }

      // Create a new Start Wave button
      const startWaveBtn = document.createElement('button');
      startWaveBtn.id = 'startWaveBtn';
      startWaveBtn.className = 'control-btn cta-button cta-green';
      if (this.currentWaveGroup <= 1 && !this.gameState.tutorialMode) {
        startWaveBtn.classList.add('start-wave-btn--nudge');
      }
      startWaveBtn.innerHTML = '<img src="assets/images/ui/resume.png" alt="Start Wave" class="control-btn-icon" /> Start Wave';
      startWaveBtn.setAttribute('aria-label', 'Start Wave');

      // Disable if game is over
      if (this.gameState.gameOver) {
        startWaveBtn.disabled = true;
        startWaveBtn.style.opacity = '0.5';
        startWaveBtn.style.cursor = 'not-allowed';
      } else {
        startWaveBtn.onclick = () => {
          if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('resume');
          this.gameState.hintSystem?._expireUnshown?.('firstWaveStart');
          // Clean up both the Start Wave button and (if present) the Back button.
          const backBtn = document.getElementById('backToPlacementModalBtn');
          if (backBtn) backBtn.remove();
          startWaveBtn.remove();
          this.showCountdownAndStartWave();
        };
      }

      // Add it where the pause button would be (or append if pause button doesn't exist)
      this.insertPlacementControlButton(startWaveBtn, 'startWave');
    }

    // Update clear all button visibility (will only show if items exist)
    this.updateClearAllButtonVisibility();

    // Back button lives in `.controls` so flex layout pushes it right when Clear All appears.
    const placementModal = document.getElementById('waveCompleteModal');
    const placementModalHasContent = !!placementModal?.querySelector('.placement-header-container');
    if (
      placementModalHasContent &&
      !this.gameState.gameOver &&
      !isFinalSurvivalBossWaveGroup(this.gameState)
    ) {
      const backBtn = document.createElement('button');
      backBtn.id = 'backToPlacementModalBtn';
      backBtn.className = 'control-btn cta-button cta-orange placement-back-btn';
      backBtn.innerHTML = '<img src="assets/images/ui/arrow.png" alt="" class="control-btn-icon placement-back-arrow" /> Back';
      backBtn.setAttribute('aria-label', 'Back to placement screen');
      backBtn.onclick = () => {
        if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('button2');
        const swBtn = document.getElementById('startWaveBtn');
        if (swBtn) swBtn.remove();
        backBtn.remove();
        this.reopenPlacementPhaseModal();
      };
      this.insertPlacementControlButton(backBtn, 'back');
    }

    this.reorderPlacementControls();
    this.gameState.hintSystem?.notify?.('firstWavePlacement');
    this.gameState.hintSystem?.notify?.('firstWaveStart');
  }

  /**
   * Re-open the placement phase modal that was hidden when the player clicked
   * Continue / START PLACEMENT. The modal's DOM contents (hero graphic, speech bubble,
   * new-item callouts, continue button with its existing onclick handler, etc.) are still
   * intact — we just toggle the visibility classes that were removed.
   *
   * Called by the Back button in `.controls` during placement mode.
   */
  reopenPlacementPhaseModal() {
    const modal = document.getElementById('waveCompleteModal');
    if (!modal) return;
    // Bail out gracefully if the modal no longer holds placement content (e.g. it was repurposed
    // for a wave-complete view in the meantime). Without content, re-showing it would just be a
    // blank overlay.
    if (!modal.querySelector('.placement-header-container')) return;

    if (this.waveInGroup === 1) {
      this.gameState.renderer?.hideMapUntilReveal?.();
    }

    modal.classList.add('active', 'upgrade-token-mask', 'placement-phase');
    this.fitPlacementNewItemRow(modal);
    playModalEnterAnimation(modal);
    modal.style.pointerEvents = '';
    const modalInner = modal.querySelector('.modal');
    if (modalInner) {
      modalInner.classList.add('modal-upgrade-token', 'modal-no-frame');
      modalInner.style.pointerEvents = '';
    }
  }

  /**
   * Spawn an immediate fire when wave starts
   */
  spawnImmediateFire() {
    if (!this.gameState.fireSystem) return;
    
    // Scenarios don't spawn random starting fires - only the fires specified in the scenario
    if (this.gameState.wave.isScenario) {
      return;
    }
    
    // Tutorial: no random fires at wave start (fires come from spawners only)
    if (this.gameState.tutorialMode) {
      return;
    }
    
    // Check debug flag for all-hexes-on-fire mode
    if (CONFIG.DEBUG_ALL_HEXES_ON_FIRE) {
      // Set all hexes on fire (except town hexes and town ring hexes)
      const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
      
      // If DEBUG_ALL_FIRE_TYPES is also enabled, use random fire types, otherwise all cinder
      const useRandomTypes = CONFIG.DEBUG_ALL_FIRE_TYPES;
      
      for (let q = -halfSize; q <= halfSize; q++) {
        for (let r = -halfSize; r <= halfSize; r++) {
          const hex = this.gameState.gridSystem.getHex(q, r);
          if (hex && !hex.isTown && !hex.hasSixagon && !this.gameState.gridSystem.isTownRingHex(q, r)) {
            // If DEBUG_ALL_FIRE_TYPES is enabled, update all fires (including existing ones) with random types
            // Otherwise, only set new fires to cinder (or update existing ones to cinder)
            if (!hex.isBurning || useRandomTypes) {
              // Get fire type: random if DEBUG_ALL_FIRE_TYPES is true, otherwise cinder
              const fireType = useRandomTypes 
                ? this.gameState.fireSystem.getRandomFireType()
                : CONFIG.FIRE_TYPE_CINDER;
              
              // Set hex on fire with some extinguish time for testing
              this.gameState.gridSystem.setHex(q, r, {
                isBurning: true,
                fireType: fireType,
                burnDuration: 0,
                extinguishProgress: 10, // Give fires some extinguish time for testing
                maxExtinguishTime: 10,
              });
            }
          }
        }
      }
      
      // Update UI to show all the fires
      if (window.updateUI) {
        window.updateUI();
      }
      
      return; // Skip normal fire spawning
    }
    
    // Normal behavior: Get all non-town, non-tower, non-path hexes (excluding town ring and fire spawners)
    const availableHexes = [];
    const halfSize = Math.floor(CONFIG.MAP_SIZE / 2);
    
    for (let q = -halfSize; q <= halfSize; q++) {
      for (let r = -halfSize; r <= halfSize; r++) {
        const hex = this.gameState.gridSystem.getHex(q, r);
        if (hex && !hex.isTown && !hex.hasTower && !hex.isPath && !hex.hasFireSpawner && !hex.hasSixagon && !this.gameState.gridSystem.isTownRingHex(q, r)) {
          availableHexes.push({ q, r });
        }
      }
    }
    
    // Determine how many starting fires for this wave-in-group
    const baseFires = CONFIG.DIFFICULTY_BASE_STARTING_FIRES;
    const incPerWave = CONFIG.DIFFICULTY_STARTING_FIRES_INCREMENT_PER_WAVE;
    const waveIndex = Math.max(1, this.waveInGroup);
    const startingFires = Math.max(0, baseFires + (waveIndex - 1) * incPerWave);

    // Spawn up to `startingFires` unique hexes
    const pool = [...availableHexes];
    let toSpawn = Math.min(startingFires, pool.length);
    while (toSpawn > 0 && pool.length > 0) {
      const idx = rngLayout().int(pool.length);
      const { q, r } = pool.splice(idx, 1)[0];
      // Use getRandomFireType() to get appropriate fire type for current wave group
      const fireType = this.gameState.fireSystem.getRandomFireType();
      this.gameState.fireSystem.igniteHex(q, r, fireType, true); // isSpawn: true for wave spawns
      toSpawn--;
    }
  }

  /**
   * Update wave timer (called each game tick)
   * @param {number} deltaTime - Time elapsed in seconds
   */
  update(deltaTime) {
    if (!this.gameState.wave.isActive) return;

    if (this.gameState.wave.untimedSurvival) {
      this.gameState.wave.survivalElapsed = (this.gameState.wave.survivalElapsed || 0) + deltaTime;
      this.gameState.runStats?.syncWaveGroup30SurvivalSeconds?.(this.gameState.wave.survivalElapsed);
      return;
    }

    // Decrement timer
    this.gameState.wave.timeRemaining = Math.max(0, this.gameState.wave.timeRemaining - deltaTime);
    
    // Check wave completion: only when timer expires (skip in tutorial - leave state as is)
    const timerExpired = this.gameState.wave.timeRemaining <= 0;
    
    if (timerExpired) {
      if (this.gameState.tutorialMode) return; // Don't trigger wave complete modal during tutorial
      // Grove destroyed should trigger game over; don't award wave complete at 0 HP
      if (this.gameState.gridSystem?.isTownDestroyed?.()) return;
      this.completeWave();
    }
  }

  /**
   * Persist per-wave best fires extinguished (once per completed wave, keyed by that wave number).
   * Sets wave.firesExtinguishedHighScoreBanner only when this run strictly exceeds the prior stored best.
   * Sets wave.firesExtinguishedSubtext for the wave-complete modal (PB line / matched / new).
   * @param {number} completedWave - 1-based wave index that just ended (before wave.number++)
   * @param {number} count - fires extinguished this wave
   */
  recordFiresExtinguishedHighScore(completedWave, count) {
    const waveKey = String(Math.max(1, completedWave));
    const safeCount = Math.max(0, Math.round(Number(count)) || 0);
    this.gameState.meta = this.gameState.meta || {};
    const map = normalizeMaxFiresExtinguishedByWave(this.gameState.meta.maxFiresExtinguishedByWave);
    const prevBest = map[waveKey];
    const hadPrior = typeof prevBest === 'number' && !Number.isNaN(prevBest);
    const isStrictNewHigh = hadPrior && safeCount > prevBest;
    const equaledBest = hadPrior && safeCount === prevBest && safeCount > 0;
    const firstRecord = !hadPrior && safeCount > 0;
    map[waveKey] = hadPrior ? Math.max(prevBest, safeCount) : safeCount;
    this.gameState.meta.maxFiresExtinguishedByWave = map;
    const personalBestAfter = map[waveKey];
    if (this.gameState.wave) {
      this.gameState.wave.firesExtinguishedHighScoreBanner = !!isStrictNewHigh;
      this.gameState.wave.firesExtinguishedSubtext = {
        isNewHigh: !!isStrictNewHigh,
        equaledBest: !!equaledBest,
        firstRecord: !!firstRecord,
        hadPrior,
        previousBest: hadPrior ? prevBest : null,
        personalBestAfter,
        thisRunCount: safeCount,
      };
    }
  }

  /**
   * Persist per-wave best vortexes extinguished (same shape as fires personal bests).
   * @param {number} completedWave - 1-based wave index that just ended (before wave.number++)
   * @param {number} count - vortexes extinguished this wave
   */
  recordVortexesExtinguishedHighScore(completedWave, count) {
    const waveKey = String(Math.max(1, completedWave));
    const safeCount = Math.max(0, Math.round(Number(count)) || 0);
    this.gameState.meta = this.gameState.meta || {};
    const map = normalizeMaxVortexesExtinguishedByWave(this.gameState.meta.maxVortexesExtinguishedByWave);
    const prevBest = map[waveKey];
    const hadPrior = typeof prevBest === 'number' && !Number.isNaN(prevBest);
    const isStrictNewHigh = hadPrior && safeCount > prevBest;
    const equaledBest = hadPrior && safeCount === prevBest && safeCount > 0;
    const firstRecord = !hadPrior && safeCount > 0;
    map[waveKey] = hadPrior ? Math.max(prevBest, safeCount) : safeCount;
    this.gameState.meta.maxVortexesExtinguishedByWave = map;
    const personalBestAfter = map[waveKey];
    const perVortex = Math.max(0, Math.round(Number(CONFIG.VORTEX_PERSONAL_BEST_BONUS_PER) || 0));
    if (this.gameState.wave) {
      this.gameState.wave.vortexesExtinguishedHighScoreBanner = !!isStrictNewHigh;
      this.gameState.wave.vortexPersonalBestBonusAward = isStrictNewHigh ? safeCount * perVortex : 0;
      this.gameState.wave.vortexesExtinguishedSubtext = {
        isNewHigh: !!isStrictNewHigh,
        equaledBest: !!equaledBest,
        firstRecord: !!firstRecord,
        hadPrior,
        previousBest: hadPrior ? prevBest : null,
        personalBestAfter,
        thisRunCount: safeCount,
      };
    }
  }

  /**
   * Complete the current wave
   * @param {{ forceStars?: number, forcePerfect?: boolean }} [options]
   */
  completeWave(options = {}) {
    const completedWave = this.gameState.wave?.number ?? 1;
    const completedWaveGroup = this.currentWaveGroup;
    const completedWaveInGroup = this.waveInGroup;
    const groveDamage = this.gameState.gridSystem?.getTownDamageThisWave?.() ?? 0;
    const firesExtinguished = this.gameState.fireSystem?.getTotalFiresExtinguishedThisWave?.() || 0;
    if (this.gameState.wave) {
      // Wave group used for vortex icon/color on complete modals (before group may increment).
      this.gameState.wave.statsWaveGroup = completedWaveGroup;
      this.gameState.wave.statsCompletedWave = completedWave;
    }

    // Ancient grove protection bonus: full reward minus share lost to cumulative damage this wave
    // (total HP lost while burning / max grove HP), not end-of-wave HP or lowest-HP snapshot
    const townCenter = this.gameState.gridSystem?.getTownCenter?.();
    const maxHealth = townCenter?.maxTownHealth ? Math.round(townCenter.maxTownHealth) : 1;
    const damageTaken = groveDamage;
    const damageFraction = maxHealth > 0 ? Math.min(1, Math.max(0, damageTaken / maxHealth)) : 0;
    const fullBonus = getTownProtectionBonusFull(completedWaveGroup);
    const protectionBonus = Math.round((1 - damageFraction) * fullBonus);
    // Extra bonus when no fire or vortex spread onto/within the grove (lightning/random strikes OK)
    const noSpreadBonus = this.gameState.gridSystem?.hadTownSpreadFireThisWave?.()
      ? 0
      : getTownNoFireSpreadBonusCurrency(completedWaveGroup);
    const vortexesExtinguishedNow =
      this.gameState.vortexSystem?.getTotalVortexesExtinguishedThisWave?.() || 0;
    let starResult = null;
    if (!this.gameState.tutorialMode || options.forceStars != null) {
      starResult = evaluateAndRecordWaveStars(this.gameState, {
        completedWave,
        completedWaveGroup,
        completedWaveInGroup,
        groveDamage,
        vortexesExtinguished: vortexesExtinguishedNow,
        firesExtinguished,
        forceStars: options.forceStars,
        forcePerfect: options.forcePerfect,
      });
      if (starResult?.perfect && !this.gameState.tutorialMode) {
        notePerfectWaveMoment(this.gameState, {
          wave: completedWave,
          waveGroup: completedWaveGroup,
          waveInGroup: completedWaveInGroup,
        });
      }
    }
    const perfectBonus = starResult?.perfect
      ? getPerfectWaveBonusCurrency(completedWave, completedWaveInGroup)
      : 0;
    this.gameState.wave.townBonusAward = protectionBonus;
    this.gameState.wave.townNoSpreadBonusAward = noSpreadBonus;
    this.gameState.wave.perfectBonusAward = perfectBonus;
    this.recordFiresExtinguishedHighScore(completedWave, firesExtinguished);
    this.recordVortexesExtinguishedHighScore(completedWave, vortexesExtinguishedNow);
    // Currency + earn SFX applied when player taps Collect on the wave / group / victory modal

    const vortexPersonalBestBonus = Math.max(
      0,
      Math.round(this.gameState.wave.vortexPersonalBestBonusAward || 0),
    );
    const townBonusCurrency = protectionBonus + noSpreadBonus + perfectBonus + vortexPersonalBestBonus;
    this.gameState.runStats?.flushWaveSegment?.(
      completedWave,
      completedWaveGroup,
      completedWaveInGroup,
      groveDamage,
      {
        firesExtinguished,
        townBonusCurrency,
        runTotalFiresExtinguished: this.gameState.totalFiresExtinguished ?? 0,
      }
    );

    this.gameState.wave.isActive = false;
    this.gameState.inputHandler?.releaseHeldInventoryOnGameplayInterrupt?.();
    this.gameState.wave.untimedSurvival = false;
    this.gameState.wave.survivalElapsed = 0;
    this.gameState.bossSystem?.onWaveCompleteCleanup?.();
    this.gameState.suppressionBombSystem?.resetPendingExplosions?.();
    this.gameState.empSystem?.resetPendingExplosions?.();
    this.gameState.empSystem?.flushRingJobs?.();
    this.gameState.hexelixirSystem?.resetPendingActivations?.();
    
    // Open sidebar when wave completes
    if (window.toggleSidebar) {
      window.toggleSidebar(true);
    }
    
    // Trigger extinguish animations for all fires before clearing them
    if (this.gameState.gridSystem && this.gameState.renderer) {
      const burningHexes = this.gameState.gridSystem.getBurningHexes();
      this.gameState.renderer.impactFx?.beginMassDouse();
      burningHexes.forEach(hex => {
        // Spawn extinguish effect for each fire (same animation as when extinguished by water)
        if (this.gameState.renderer.spawnExtinguishEffect) {
          this.gameState.renderer.spawnExtinguishEffect(hex.q, hex.r, hex.fireType);
        }
      });
    }
    
    // Snapshot extinguish totals before map cleanup (fires keep their counter until next wave
    // start; vortex clearAllItems must not wipe the count — see vortexSystem.clearAllItems).
    const totalExtinguishedThisWave = this.gameState.fireSystem?.getTotalFiresExtinguishedThisWave() || 0;
    const totalVortexesThisWave =
      this.gameState.vortexSystem?.getTotalVortexesExtinguishedThisWave?.() || 0;
    if (this.gameState.wave) {
      this.gameState.wave.vortexesExtinguishedCount = totalVortexesThisWave;
      this.gameState.wave.firesExtinguishedCount = totalExtinguishedThisWave;
    }

    // Clear all fires at the end of the wave
    this.gameState.hexalonSampleSystem?.flushIgnitions?.();
    if (this.gameState.gridSystem) {
      this.gameState.gridSystem.clearAllFires();
    }

    // Vortexes are wave-only — never persist into placement / the next wave.
    // Hexalon samples stay until collected or the wave group ends.
    this.gameState.vortexSystem?.clearAllItems();
    this.gameState.hexalonSampleSystem?.endWave?.();
    
    // Clear all water bombs at the end of the wave
    if (this.gameState.towerSystem) {
      this.gameState.towerSystem.clearAllWaterBombs();
    }
    
    // Pause game
    if (this.gameState.isPaused === false) {
      window.gameLoop?.pause();
      this.gameState.isPaused = true;
    }
    
    // Hide pause button between waves
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) {
      pauseBtn.style.display = 'none';
    }
    
    // No base wave reward - only ancient grove protection bonus is awarded
    this.gameState.wave.baseWaveReward = 0;
    
    // Check for unlocks now that wave has ended
    // NOTE: If player leveled up during the wave, unlocks were already checked and queued
    // This check is for any unlocks that might have been missed (e.g., if level was tracked incorrectly)
    // But we don't want to show unlock modals here if they're already queued from level up
    if (this.gameState.progressionSystem && 
        !this.gameState.progressionSystem.pendingUnlockCheck &&
        !this.gameState.progressionSystem.unlocksCheckedDuringLevelUp) {
      const currentLevel = this.gameState.player.level;
      // Only trust an explicit wave-start level. The old fallback (currentLevel - 1) invented a
      // fake level-up after mid-wave loads / missing levelAtStart and re-fired discovery modals
      // for items the player had already unlocked (e.g. Suppression Bombs L3 at level 27).
      const previousLevel = Number.isFinite(this.gameState.wave.levelAtStart)
        ? this.gameState.wave.levelAtStart
        : currentLevel;
      // Only check unlocks if there's no pending unlock check from level up
      // and unlocks weren't already checked during level up
      // This prevents duplicate unlock modals
      if (previousLevel < currentLevel) {
        this.gameState.progressionSystem.checkAndShowUnlocks(previousLevel, currentLevel);
      }
    }
    
    // Reset the unlock check flag after wave ends (for next wave)
    if (this.gameState.progressionSystem) {
      this.gameState.progressionSystem.unlocksCheckedDuringLevelUp = false;
    }
    
    // Update currency display immediately
    if (window.updateUI) {
      window.updateUI();
    }

    // Refill grove HP before autosave / placement (damage stats already recorded above)
    this.gameState.gridSystem?.restoreTownHealth?.(this.gameState.townLevel);
    
    // Increment wave number and waveInGroup BEFORE callbacks (so autosave has correct state)
    // This ensures the saved state reflects the next wave, not the completed wave
    this.gameState.wave.number++;
    this.waveInGroup++;
    if (this.gameState.wave) {
      this.gameState.wave.waveInGroup = this.waveInGroup;
      this.gameState.wave.currentGroup = this.currentWaveGroup;
    }
    
    // Call callback (autosave will now have the correct updated wave number)
    if (this.callbacks.onWaveComplete) {
      this.callbacks.onWaveComplete(this.gameState.wave.number);
    }
    
    // Scenarios only last 1 wave - end the game
    if (this.gameState.wave.isScenario) {
      // Show scenario complete modal
      this.showScenarioCompleteModal();
      return;
    }
    
    // Check if wave group is complete
    if (this.waveInGroup > this.wavesPerGroup) {
      // Wave group is complete (waveInGroup was just incremented, so check > instead of >=)
      this.completeWaveGroup();
    } else {
      // Show wave complete modal (will be handled by UI)
      this.showWaveCompleteModal();
    }
  }

  /**
   * Roll one reward from a dig site reward pool (weighted random).
   * @param {number} siteType - Dig site type (1, 2, or 3)
   * @param {{ reservedArtifactIds?: Set<string>|string[] }} [options]
   * @returns {{ type: string, amount?: number, level?: number, count?: number, artifactId?: string }|null}
   */
  rollDigSiteReward(siteType, options = {}) {
    const reservedArtifactIds = options.reservedArtifactIds;
    const raw = CONFIG.DIG_SITE_REWARD_POOLS?.[siteType];
    let pool = filterWeightedRewardPool(this.gameState, raw || []);
    pool = pool.filter((e) => {
      if (e.type !== 'artifact_random') return true;
      return getAvailableDigSiteArtifactDefs(this.gameState, reservedArtifactIds).length > 0;
    });
    if (!pool.length) {
      return { type: 'currency', amount: 100 };
    }
    const total = pool.reduce((s, e) => s + (e.weight || 0), 0);
    if (total <= 0) return null;
    let r = rngLoot().nextFloat() * total;
    for (const e of pool) {
      r -= e.weight || 0;
      if (r <= 0) {
        const out = digSitePoolEntryToReward(e, this.gameState, reservedArtifactIds);
        if (out) return out;
        break;
      }
    }
    const last = pool[pool.length - 1];
    return digSitePoolEntryToReward(last, this.gameState, reservedArtifactIds) || { type: 'currency', amount: 100 };
  }

  /**
   * Apply a dig site reward to the player (currency or inventory).
   * @param {{ type: string, amount?: number, level?: number, count?: number }} reward
   */
  applyDigSiteReward(reward) {
    if (!reward) return;
    const count = Math.max(1, Math.floor(Number(reward.count) || 1));
    if (reward.type === 'currency' && typeof reward.amount === 'number') {
      const amount = applyCurrencyGainBonuses(reward.amount, this.gameState);
      this.gameState.player.currency = (this.gameState.player.currency || 0) + amount;
      if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('earn');
      return;
    }
    if (reward.type === 'shield') {
      if (!this.gameState.player.inventory.purchasedShields) {
        this.gameState.player.inventory.purchasedShields = [];
      }
      const level = clampShieldLevel(reward.level ?? 1);
      for (let i = 0; i < count; i++) {
        this.gameState.player.inventory.purchasedShields.push({
          type: 'shield',
          level,
        });
      }
      return;
    }
    if (reward.type === 'suppression_bomb' && typeof reward.level === 'number') {
      if (!this.gameState.player.inventory.purchasedSuppressionBombs) {
        this.gameState.player.inventory.purchasedSuppressionBombs = [];
      }
      const level = clampSuppressionBombLevel(reward.level);
      for (let i = 0; i < count; i++) {
        const totalUses = getSuppressionBombTotalUses(level);
        this.gameState.player.inventory.purchasedSuppressionBombs.push({
          type: 'suppression_bomb',
          level,
          totalUses,
          usesRemaining: totalUses,
        });
      }
      return;
    }
    if (reward.type === 'upgrade_plan') {
      this.gameState.player.upgradePlans = (this.gameState.player.upgradePlans || 0) + count;
      for (let i = 0; i < count; i++) {
        this.gameState.runStats?.recordUpgradePlanFromDigOrGroup?.();
      }
      if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('earn');
      return;
    }
    if (reward.type === 'movement_token') {
      this.gameState.player.movementTokens = (this.gameState.player.movementTokens || 0) + count;
      for (let i = 0; i < count; i++) {
        this.gameState.runStats?.recordMovementTokenFromDig?.();
      }
      if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('earn');
      return;
    }
    if (reward.type === 'tree_juice') {
      grantTreeJuice(this.gameState, count);
      if (typeof window !== 'undefined' && window.updateInventory) window.updateInventory();
      return;
    }
    if (reward.type === 'artifact' && reward.artifactId) {
      const def = getArtifactById(reward.artifactId);
      if (!def) return;
      if (!this.gameState.player.inventory) this.gameState.player.inventory = {};
      if (!Array.isArray(this.gameState.player.inventory.collectedArtifactIds)) {
        this.gameState.player.inventory.collectedArtifactIds = [];
      }
      if (!this.gameState.player.inventory.collectedArtifactIds.includes(reward.artifactId)) {
        this.gameState.player.inventory.collectedArtifactIds.push(reward.artifactId);
      }
      this.gameState.runStats?.recordMapItemCollection?.('artifact', {
        artifactId: reward.artifactId,
        fromDigSite: true,
      });
      if (typeof window !== 'undefined' && window.AudioManager) {
        window.AudioManager.playSFX('artifact_collected', { dedupeMs: 100 });
      }
      if (typeof window !== 'undefined' && window.updateInventory) window.updateInventory();
      this.gameState.hintSystem?.notify?.('artifactCollected', {
        artifactId: reward.artifactId,
        fromDigSite: true,
        waitForPlacement: true,
        startStepIndex: 1,
      });
    }
  }

  /**
   * Apply grove protection, no-spread, Perfect, and vortex personal-best bonuses (currency + SFX).
   * Clears townBonusAward / townNoSpreadBonusAward / perfectBonusAward / vortexPersonalBestBonusAward.
   */
  applyPendingTownBonus() {
    const bonus = Math.max(0, Math.round(this.gameState.wave.townBonusAward || 0));
    const noSpread = Math.max(0, Math.round(this.gameState.wave.townNoSpreadBonusAward || 0));
    const perfect = Math.max(0, Math.round(this.gameState.wave.perfectBonusAward || 0));
    const vortexPersonalBest = Math.max(0, Math.round(this.gameState.wave.vortexPersonalBestBonusAward || 0));
    const total = bonus + noSpread + perfect + vortexPersonalBest;
    if (total > 0) {
      const adjusted = applyCurrencyGainBonuses(total, this.gameState);
      this.gameState.player.currency = (this.gameState.player.currency || 0) + adjusted;
      if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('earn');
    }
    this.gameState.wave.townBonusAward = 0;
    this.gameState.wave.townNoSpreadBonusAward = 0;
    this.gameState.wave.perfectBonusAward = 0;
    this.gameState.wave.vortexPersonalBestBonusAward = 0;
  }

  /**
   * Apply wave-group rewards (dig sites, group $ bonus, upgrade plans). Clears pendingGroupRewards.
   */
  applyPendingGroupRewards() {
    const p = this.gameState.wave.pendingGroupRewards;
    if (!p) return;
    const list = p.digSiteRewards || [];
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      if (entry?.reward) this.applyDigSiteReward(entry.reward);
      const prot = entry?.protectionBonusCurrency;
      if (typeof prot === 'number' && prot > 0) {
        this.gameState.player.currency = (this.gameState.player.currency || 0) + applyCurrencyGainBonuses(prot, this.gameState);
      }
      const nd = entry?.noDamageBonusCurrency;
      if (typeof nd === 'number' && nd > 0) {
        this.gameState.player.currency = (this.gameState.player.currency || 0) + applyCurrencyGainBonuses(nd, this.gameState);
      }
    }
    if (typeof p.groupBonus === 'number' && p.groupBonus > 0) {
      this.gameState.player.currency = (this.gameState.player.currency || 0) + applyCurrencyGainBonuses(p.groupBonus, this.gameState);
    }
    if (
      areHexalonSamplesUnlocked(this.gameState) &&
      typeof p.hexalonSampleBonus === 'number' &&
      p.hexalonSampleBonus > 0
    ) {
      this.gameState.player.currency = (this.gameState.player.currency || 0) + applyCurrencyGainBonuses(p.hexalonSampleBonus, this.gameState);
    }
    const featAwardEach = getPendingGroupFeatAwardCash(p, this.gameState);
    const featCount = Array.isArray(p.feats) ? p.feats.length : 0;
    if (featAwardEach > 0 && featCount > 0) {
      this.gameState.player.currency = (this.gameState.player.currency || 0) + featAwardEach * featCount;
    }
    const feats = Array.isArray(p.feats) ? p.feats : [];
    for (let i = 0; i < feats.length; i++) {
      const streakBase = getGroupFeatStreakBonusCurrency(feats[i]?.streak);
      if (streakBase > 0) {
        this.gameState.player.currency = (this.gameState.player.currency || 0)
          + applyCurrencyGainBonuses(streakBase, this.gameState);
      }
    }
    if (typeof p.upgradePlanDelta === 'number' && p.upgradePlanDelta > 0) {
      this.gameState.player.upgradePlans = (this.gameState.player.upgradePlans || 0) + p.upgradePlanDelta;
      for (let i = 0; i < p.upgradePlanDelta; i++) {
        this.gameState.runStats?.recordUpgradePlanFromDigOrGroup?.();
      }
    }
    if (typeof window !== 'undefined' && window.AudioManager) window.AudioManager.playSFX('earn');
    this.gameState.wave.pendingGroupRewards = null;
  }

  /**
   * Complete the current wave group
   */
  completeWaveGroup() {
    // Don't generate spawners for scenarios (scenarios use explicit spawners)
    if (this.gameState.wave?.isScenario) {
      return;
    }

    // Collect surviving dig sites and award rewards BEFORE we clear/respawn dig sites.
    // Dig sites persist for the entire group; we only clear and respawn at group boundaries.
    const digSiteRewards = [];
    const surviving = this.gameState.digSiteSystem?.getSurvivingDigSites() ?? [];
    const completedGroupForDigStats = this.currentWaveGroup;
    achievementEvents.waveGroupCompleted(this.gameState, completedGroupForDigStats);
    const noDamageEps = 1e-4;
    const fireDamageBySiteId = new Map();
    const reservedArtifactIds = new Set();
    for (const site of surviving) {
      const raw = this.gameState.runStats?.getDigSiteDamageTotal?.(site.id);
      const dmg = typeof raw === 'number' && !Number.isNaN(raw) ? raw : Number.NaN;
      fireDamageBySiteId.set(site.id, dmg);
    }
    const dungeonsFloodedThisGroup = Math.max(
      0,
      Math.floor(Number(this.gameState.wave?.dungeonsFloodedThisGroup) || 0),
    );
    const achievedFeats = evaluateGroupFeats(this.gameState, completedGroupForDigStats, {
      surviving,
      fireDamageBySiteId,
      dungeonsFlooded: dungeonsFloodedThisGroup,
    });
    const prevFeatStreaks = this.gameState.groupFeatStreaks;
    const featStreaks = applyGroupFeatStreaks(prevFeatStreaks, achievedFeats);
    noteBrokenGroupFeatStreaks(this.gameState, prevFeatStreaks, featStreaks.streaks);
    this.gameState.groupFeatStreaks = featStreaks.streaks;
    recordGroupFeatAwardsEarned(this.gameState, featStreaks.feats);
    for (const site of surviving) {
      this.gameState.runStats?.recordDigSiteSurvivedGroup?.(
        site.id,
        site.type,
        site.q,
        site.r,
        completedGroupForDigStats
      );
    }
    for (const site of surviving) {
      const reward = this.rollDigSiteReward(site.type, { reservedArtifactIds });
      if (reward?.type === 'artifact' && reward.artifactId) {
        reservedArtifactIds.add(reward.artifactId);
      }
      if (!reward) continue;
      const siteConfig = CONFIG.DIG_SITE_TYPES?.[site.type];
      const fireDamage = fireDamageBySiteId.get(site.id);
      const tookNoFireDamage = Number.isFinite(fireDamage) && fireDamage <= noDamageEps;
      const protectionBonusAmt = getDigSiteProtectionBonusCurrency(site.type, completedGroupForDigStats);
      const protectionBonusCurrency = protectionBonusAmt > 0 ? protectionBonusAmt : 0;
      const noDamageBonusAmt = getDigSiteNoDamageBonusCurrency(site.type, completedGroupForDigStats);
      const noDamageBonusCurrency = tookNoFireDamage && noDamageBonusAmt > 0
        ? noDamageBonusAmt
        : 0;
      digSiteRewards.push({
        siteName: siteConfig?.name ?? `Dig Site ${site.type}`,
        siteType: site.type,
        reward,
        protectionBonusCurrency,
        noDamageBonusCurrency,
      });
    }
    if (this.gameState.wave) this.gameState.wave.dungeonsFloodedThisGroup = 0;

    const groupBonus = CONFIG.WAVE_GROUP_BONUS_REWARD;
    const samplesUnlocked = areHexalonSamplesUnlocked(this.gameState);
    const hexalonCollected = samplesUnlocked
      ? Math.max(0, Math.floor(Number(this.gameState.wave?.hexalonSamplesThisGroup) || 0))
      : 0;
    const hexalonSampleBonus = samplesUnlocked
      ? getHexalonSampleGroupBonus(hexalonCollected, this.currentWaveGroup)
      : 0;
    const finalGroup = CONFIG.FINAL_WAVE_GROUP ?? 22;
    this.gameState.meta = this.gameState.meta || {};
    const seededChallenge = isSeededChallenge(this.gameState);
    // Campaign victory always plays at the finale. Endless is a choice on that screen,
    // not a skip past the win. A seeded challenge never continues.
    const isVictoryPath = this.currentWaveGroup === finalGroup;
    this.gameState.wave.pendingGroupRewards = {
      digSiteRewards: digSiteRewards.map((e) => ({ ...e, reward: e.reward ? { ...e.reward } : e.reward })),
      groupBonus,
      upgradePlanDelta: 1,
      isVictory: !!isVictoryPath,
      hexalonSamplesCollected: hexalonCollected,
      hexalonSampleBonus,
      hexalonSampleWaveGroup: this.currentWaveGroup,
      feats: featStreaks.feats.map((f) => ({ ...f })),
      featAwardCurrency: getGroupFeatAwardCurrency(completedGroupForDigStats),
    };
    if (this.gameState.wave) this.gameState.wave.hexalonSamplesThisGroup = 0;

    // Group boundary reset: return all player-placed map items to inventory
    // so each new wave group starts with a clean map.
    this.gameState.towerSystem?.storeAllTowersInInventory?.();
    this.gameState.suppressionBombSystem?.storeAllSuppressionBombsInInventory?.();

    if (this.currentWaveGroup === finalGroup) {
      this.clearAmbientWaveSpawnsForGroupBoundary();
      // Campaign complete: stay on final group, snap wave index to last wave of that group
      this.gameState.meta.endlessUnlocked = true;
      const lastWaveInGroup = (finalGroup - 1) * this.wavesPerGroup + this.wavesPerGroup;
      this.gameState.wave.number = lastWaveInGroup;
      this.waveInGroup = 5;
      this.gameState.wave.waveInGroup = 5;
      this.gameState.wave.currentGroup = finalGroup;
      this.currentWaveGroup = finalGroup;
      if (this.callbacks.onWaveGroupComplete) {
        this.callbacks.onWaveGroupComplete(this.currentWaveGroup);
      }
      this.gameState.runStats?.recordWaveGroupCompleted?.();
      this.gameState.runStats?.recordCampaignVictory?.();
      const metaUnlocks = unlockMetaProgressionForCompletedWaveGroup(this.gameState, finalGroup);
      if (typeof this.gameState.persistMeta === 'function') {
        this.gameState.persistMeta();
      }
      this.showVictoryModal(digSiteRewards, metaUnlocks);
      void this.gameState.submitRunToLeaderboards?.();
      void this.gameState.submitBetaRun?.('victory');
      return;
    }
    
    // Increment wave group BEFORE callbacks (so autosave has correct state)
    this.currentWaveGroup++;
    this.waveInGroup = 0; // Reset to 0, will be incremented to 1 when next wave starts
    if (this.gameState.wave) {
      this.gameState.wave.currentGroup = this.currentWaveGroup;
      this.gameState.wave.waveInGroup = this.waveInGroup;
    }
    const survivalGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
    if (this.currentWaveGroup === survivalGroup) {
      this.gameState.runStats?.recordReachedWaveGroup30?.();
    }

    // Defer map/theme transition to startNextWaveGroup so the group-complete modal
    // still shows the previous group's map in the background.
    this.pendingGroupTransition = {
      waveGroup: this.currentWaveGroup,
      waveNumber: this.gameState.wave?.number || 1,
    };
    
    // Update currency display immediately
    if (window.updateUI) {
      window.updateUI();
    }
    
    // Call callback (autosave will now have the correct updated wave group and paths)
    if (this.callbacks.onWaveGroupComplete) {
      this.callbacks.onWaveGroupComplete(this.currentWaveGroup);
    }
    
    this.gameState.runStats?.recordWaveGroupCompleted?.();

    // Show wave group complete modal (include dig site rewards for display)
    this.showWaveGroupCompleteModal(digSiteRewards);
  }

  /**
   * Remove ambient map spawns from the prior wave group: water tanks, temp power-ups, mystery items,
   * currency pickups, artifacts, dig sites, burning vaults, dungeon entrances, vortexes, and any
   * Hexalon samples still on the map. Player towers and suppression bombs are handled separately
   * (returned to inventory in {@link #completeWaveGroup} before this runs).
   */
  clearAmbientWaveSpawnsForGroupBoundary() {
    this.gameState.waterTankSystem?.clearAllWaterTanks();
    this.gameState.tempPowerUpItemSystem?.clearAllItems();
    this.gameState.mysteryItemSystem?.clearAllItems();
    this.gameState.currencyItemSystem?.clearAllItems();
    this.gameState.artifactSystem?.clearAllItems();
    this.gameState.digSiteSystem?.clearAllDigSites();
    this.gameState.burningVaultSystem?.clearAllItems();
    this.gameState.dungeonEntranceSystem?.clearAllItems();
    this.gameState.vortexSystem?.clearAllItems();
    this.gameState.hexalonSampleSystem?.clearAllItems?.();
  }

  /**
   * Apply deferred map/theme transition for the upcoming wave group.
   * Called right before the next placement phase begins.
   */
  applyPendingGroupTransition() {
    const pending = this.pendingGroupTransition;
    if (!pending) return;

    const waveGroup = Math.max(1, Math.floor(Number(pending.waveGroup) || this.currentWaveGroup || 1));
    const waveNumber = Math.max(1, Math.floor(Number(pending.waveNumber) || this.gameState.wave?.number || 1));

    this.clearAmbientWaveSpawnsForGroupBoundary();

    bindWaveRng(this.gameState, waveNumber, { force: true });

    // Place the new group's opening dungeon before paths & spawners so they plan around its hex.
    if (this.gameState.dungeonEntranceSystem && !this.gameState.tutorialMode) {
      this.gameState.dungeonEntranceSystem.ensureDungeonForWave(waveGroup);
    }

    this.gameState.pathSystem?.generatePaths(waveNumber);
    this.gameState.fireSpawnerSystem?.generateSpawners(waveGroup);

    // Advance fire progression to the new group only when we enter placement.
    this.gameState.fireSystem?.setWaveGroup(waveGroup);

    this.pendingGroupTransition = null;
  }

  /**
   * Shuffle and mount the victory hero cast (4 speaking heroes + four background rows).
   * @param {Record<number, string>} speechByGroup
   */
  buildVictoryHeroCast(speechByGroup) {
    const heroDock = document.createElement('div');
    heroDock.className = 'victory-hero-dock victory-hero-dock--fixed';
    const indices = Array.from({ length: 22 }, (_, i) => i + 1);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const pick = indices.slice(0, 4);
    const pickSet = new Set(pick);
    const peekPool = [];
    for (let g = 1; g <= 22; g++) {
      if (!pickSet.has(g)) peekPool.push(g);
    }
    for (let i = peekPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [peekPool[i], peekPool[j]] = [peekPool[j], peekPool[i]];
    }
    const peekPick = peekPool.slice(0, 4);
    const peekSet = new Set(peekPick);
    const deepPool = [];
    for (let g = 1; g <= 22; g++) {
      if (!pickSet.has(g) && !peekSet.has(g)) deepPool.push(g);
    }
    for (let i = deepPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deepPool[i], deepPool[j]] = [deepPool[j], deepPool[i]];
    }
    const deepPick = deepPool.slice(0, 4);
    const deepSet = new Set(deepPick);
    const farPool = [];
    for (let g = 1; g <= 22; g++) {
      if (!pickSet.has(g) && !peekSet.has(g) && !deepSet.has(g)) farPool.push(g);
    }
    for (let i = farPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [farPool[i], farPool[j]] = [farPool[j], farPool[i]];
    }
    const farPick = farPool.slice(0, 4);
    const farSet = new Set(farPick);
    const fifthPool = [];
    for (let g = 1; g <= 22; g++) {
      if (!pickSet.has(g) && !peekSet.has(g) && !deepSet.has(g) && !farSet.has(g)) fifthPool.push(g);
    }
    for (let i = fifthPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [fifthPool[i], fifthPool[j]] = [fifthPool[j], fifthPool[i]];
    }
    const fifthPick = fifthPool.slice(0, 4);

    const colLeft = document.createElement('div');
    colLeft.className = 'victory-hero-col victory-hero-col--left';
    const colRight = document.createElement('div');
    colRight.className = 'victory-hero-col victory-hero-col--right';
    heroDock.appendChild(colLeft);
    heroDock.appendChild(colRight);

    /** @param {'peek' | 'deep' | 'far' | 'fifth'} tier @param {number} rowRisePx — extra translateY before fade-in (shift-up reveal) */
    const buildBackgroundHeroCard = (heroGroup, side, slot, tier, rowRisePx) => {
      const tierClass = tier === 'fifth'
        ? 'victory-hero-card--peek-fifth'
        : tier === 'far'
          ? 'victory-hero-card--peek-far'
          : tier === 'deep'
            ? 'victory-hero-card--peek-deep'
            : 'victory-hero-card--peek';
      const card = document.createElement('div');
      card.className = `victory-hero-card ${tierClass} victory-hero-peek-${slot}`;
      const wrap = document.createElement('div');
      wrap.className = 'victory-hero-bob';
      const img = document.createElement('img');
      img.src = `assets/images/creatures/hero${heroGroup}.png?v=6`;
      img.alt = '';
      img.onerror = () => { img.src = 'assets/images/creatures/hero1.png?v=6'; };
      // Opposite of row 1 mains: left column flip-wrap (face right toward center), right column unflipped (face left toward center) for these background rows.
      if (side === 'left') {
        const imgHost = document.createElement('div');
        imgHost.className = 'victory-hero-flip-wrap';
        imgHost.appendChild(img);
        wrap.appendChild(imgHost);
      } else {
        wrap.appendChild(img);
      }
      card.appendChild(wrap);
      card.style.setProperty('--victory-rise', `${rowRisePx}px`);
      card.style.setProperty('--victory-from', side === 'left' ? '-42px' : '42px');
      card.style.opacity = '0';
      card.style.transition = 'opacity 0.5s ease-out, transform 0.5s ease-out';
      return card;
    };

    const leftFifthLayer = document.createElement('div');
    leftFifthLayer.className = 'victory-hero-fifth-layer victory-hero-fifth-layer--left';
    leftFifthLayer.appendChild(buildBackgroundHeroCard(fifthPick[0], 'left', 'a', 'fifth', 20));
    leftFifthLayer.appendChild(buildBackgroundHeroCard(fifthPick[1], 'left', 'b', 'fifth', 20));
    colLeft.appendChild(leftFifthLayer);

    const rightFifthLayer = document.createElement('div');
    rightFifthLayer.className = 'victory-hero-fifth-layer victory-hero-fifth-layer--right';
    rightFifthLayer.appendChild(buildBackgroundHeroCard(fifthPick[2], 'right', 'a', 'fifth', 20));
    rightFifthLayer.appendChild(buildBackgroundHeroCard(fifthPick[3], 'right', 'b', 'fifth', 20));
    colRight.appendChild(rightFifthLayer);

    const leftFarLayer = document.createElement('div');
    leftFarLayer.className = 'victory-hero-far-layer victory-hero-far-layer--left';
    leftFarLayer.appendChild(buildBackgroundHeroCard(farPick[0], 'left', 'a', 'far', 40));
    leftFarLayer.appendChild(buildBackgroundHeroCard(farPick[1], 'left', 'b', 'far', 40));
    colLeft.appendChild(leftFarLayer);

    const rightFarLayer = document.createElement('div');
    rightFarLayer.className = 'victory-hero-far-layer victory-hero-far-layer--right';
    rightFarLayer.appendChild(buildBackgroundHeroCard(farPick[2], 'right', 'a', 'far', 40));
    rightFarLayer.appendChild(buildBackgroundHeroCard(farPick[3], 'right', 'b', 'far', 40));
    colRight.appendChild(rightFarLayer);

    const leftDeepLayer = document.createElement('div');
    leftDeepLayer.className = 'victory-hero-deep-layer victory-hero-deep-layer--left';
    leftDeepLayer.appendChild(buildBackgroundHeroCard(deepPick[0], 'left', 'a', 'deep', 60));
    leftDeepLayer.appendChild(buildBackgroundHeroCard(deepPick[1], 'left', 'b', 'deep', 60));
    colLeft.appendChild(leftDeepLayer);

    const rightDeepLayer = document.createElement('div');
    rightDeepLayer.className = 'victory-hero-deep-layer victory-hero-deep-layer--right';
    rightDeepLayer.appendChild(buildBackgroundHeroCard(deepPick[2], 'right', 'a', 'deep', 60));
    rightDeepLayer.appendChild(buildBackgroundHeroCard(deepPick[3], 'right', 'b', 'deep', 60));
    colRight.appendChild(rightDeepLayer);

    const leftPeekLayer = document.createElement('div');
    leftPeekLayer.className = 'victory-hero-peek-layer victory-hero-peek-layer--left';
    leftPeekLayer.appendChild(buildBackgroundHeroCard(peekPick[0], 'left', 'a', 'peek', 80));
    leftPeekLayer.appendChild(buildBackgroundHeroCard(peekPick[1], 'left', 'b', 'peek', 80));
    colLeft.appendChild(leftPeekLayer);

    const rightPeekLayer = document.createElement('div');
    rightPeekLayer.className = 'victory-hero-peek-layer victory-hero-peek-layer--right';
    rightPeekLayer.appendChild(buildBackgroundHeroCard(peekPick[2], 'right', 'a', 'peek', 80));
    rightPeekLayer.appendChild(buildBackgroundHeroCard(peekPick[3], 'right', 'b', 'peek', 80));
    colRight.appendChild(rightPeekLayer);

    const wraps = [];
    const speechTexts = [];
    const mainCards = [];
    pick.forEach((heroGroup, idx) => {
      const card = document.createElement('div');
      card.className = 'victory-hero-card victory-hero-card--main';
      const wrap = document.createElement('div');
      wrap.className = 'victory-hero-bob';
      const img = document.createElement('img');
      img.src = `assets/images/creatures/hero${heroGroup}.png?v=6`;
      img.alt = '';
      img.className = 'pulsing';
      img.onerror = () => { img.src = 'assets/images/creatures/hero1.png?v=6'; };
      // Right column: mirror sprites like gameplay when heroes appear on the right
      if (idx >= 2) {
        const imgHost = document.createElement('div');
        imgHost.className = 'victory-hero-flip-wrap';
        imgHost.appendChild(img);
        wrap.appendChild(imgHost);
      } else {
        wrap.appendChild(img);
      }
      card.appendChild(wrap);
      if (idx < 2) colLeft.appendChild(card);
      else colRight.appendChild(card);
      card.style.setProperty('--victory-rise', '100px');
      card.style.setProperty('--victory-from', idx < 2 ? '-64px' : '64px');
      card.style.opacity = '0';
      card.style.transition = 'opacity 0.5s ease-out, transform 0.5s ease-out';
      wraps.push(wrap);
      mainCards.push(card);
      speechTexts.push(speechByGroup[heroGroup] || 'You went as far as the world goes.');
    });

    const row2PeekCards = [
      leftPeekLayer.querySelector('.victory-hero-card--peek.victory-hero-peek-a'),
      leftPeekLayer.querySelector('.victory-hero-card--peek.victory-hero-peek-b'),
      rightPeekLayer.querySelector('.victory-hero-card--peek.victory-hero-peek-a'),
      rightPeekLayer.querySelector('.victory-hero-card--peek.victory-hero-peek-b'),
    ];
    const row3DeepCards = [
      leftDeepLayer.querySelector('.victory-hero-card--peek-deep.victory-hero-peek-a'),
      leftDeepLayer.querySelector('.victory-hero-card--peek-deep.victory-hero-peek-b'),
      rightDeepLayer.querySelector('.victory-hero-card--peek-deep.victory-hero-peek-a'),
      rightDeepLayer.querySelector('.victory-hero-card--peek-deep.victory-hero-peek-b'),
    ];
    const row4FarCards = [
      leftFarLayer.querySelector('.victory-hero-card--peek-far.victory-hero-peek-a'),
      leftFarLayer.querySelector('.victory-hero-card--peek-far.victory-hero-peek-b'),
      rightFarLayer.querySelector('.victory-hero-card--peek-far.victory-hero-peek-a'),
      rightFarLayer.querySelector('.victory-hero-card--peek-far.victory-hero-peek-b'),
    ];
    const row5FifthCards = [
      leftFifthLayer.querySelector('.victory-hero-card--peek-fifth.victory-hero-peek-a'),
      leftFifthLayer.querySelector('.victory-hero-card--peek-fifth.victory-hero-peek-b'),
      rightFifthLayer.querySelector('.victory-hero-card--peek-fifth.victory-hero-peek-a'),
      rightFifthLayer.querySelector('.victory-hero-card--peek-fifth.victory-hero-peek-b'),
    ];

    return {
      heroDock,
      wraps,
      speechTexts,
      mainCards,
      row2PeekCards,
      row3DeepCards,
      row4FarCards,
      row5FifthCards,
    };
  }

  /**
   * Fade the victory cast in: mains left to right, then each background row.
   * @param {HTMLElement} modal
   * @param {{ mainCards: HTMLElement[], row2PeekCards: HTMLElement[], row3DeepCards: HTMLElement[], row4FarCards: HTMLElement[], row5FifthCards: HTMLElement[] }} cast
   * @param {number} firstDelayMs
   * @param {number} [staggerMs]
   */
  revealVictoryHeroCast(modal, cast, firstDelayMs, staggerMs = 500) {
    const heroFadeTimeouts = [];
    cast.mainCards.forEach((card, idx) => {
      if (!card) return;
      const tid = setTimeout(() => {
        card.style.opacity = '1';
        card.style.setProperty('--victory-rise', '0px');
        card.classList.add('is-in');
      }, firstDelayMs + idx * staggerMs);
      heroFadeTimeouts.push(tid);
    });
    const row2Delay = firstDelayMs + 4 * staggerMs;
    const row3Delay = row2Delay + staggerMs;
    const row4Delay = row3Delay + staggerMs;
    const row5Delay = row4Delay + staggerMs;
    const fadeRow = (cards, delay) => {
      const tid = setTimeout(() => {
        cards.forEach((card) => {
          if (card) {
            card.style.opacity = '1';
            card.style.setProperty('--victory-rise', '0px');
            card.classList.add('is-in');
          }
        });
      }, delay);
      heroFadeTimeouts.push(tid);
    };
    fadeRow(cast.row2PeekCards, row2Delay);
    fadeRow(cast.row3DeepCards, row3Delay);
    fadeRow(cast.row4FarCards, row4Delay);
    fadeRow(cast.row5FifthCards, row5Delay);
    modal._victoryHeroFadeTimeouts = heroFadeTimeouts;
  }

  /**
   * Campaign victory modal (completed final wave group with Endless mode off).
   * @param {Array} digSiteRewards
   */
  showVictoryModal(digSiteRewards = [], metaUnlocks = []) {
    const modal = document.getElementById('waveCompleteModal');
    const statsDiv = document.getElementById('waveStats');
    const modalFrameContent = modal?.querySelector('.modal-frame-content');
    if (!modal || !modalFrameContent) return;

    if (!this._openingVictoryAfterReel && hasRunMomentClips(this.gameState)) {
      if (window.gameLoop && !window.gameLoop.isPaused) {
        window.gameLoop.pause();
        this.gameState.isPaused = true;
      }
      playMomentReel(this.gameState, () => {
        this._openingVictoryAfterReel = true;
        try {
          this.showVictoryModal(digSiteRewards, metaUnlocks);
        } finally {
          this._openingVictoryAfterReel = false;
        }
      });
      return;
    }

    delete modal._victoryRewardsCollected;

    modal.querySelector('.victory-modal-buttons')?.remove();
    this.removeWaveCompleteHeroGraphic(modal);

    if (window.gameLoop && !window.gameLoop.isPaused) {
      window.gameLoop.pause();
      this.gameState.isPaused = true;
    }

    modal.classList.remove('victory-modal--final-stand', 'final-stand-slow-enter');
    modal.classList.add('active', 'upgrade-token-mask', 'wave-group-complete', 'victory-modal', 'victory-slow-enter');
    playModalEnterAnimation(modal);
    modal.style.pointerEvents = 'auto';
    const modalInner = modal.querySelector('.modal');
    if (modalInner) {
      modalInner.style.pointerEvents = 'auto';
      modalInner.classList.add('modal-upgrade-token', 'modal-no-frame');
      modalInner.classList.remove('wave-complete-modal', 'boss-wave-modal');
    }

    const modalTitle = modal.querySelector('h2');
    if (modalTitle) modalTitle.remove();
    modal.querySelector('.wave-complete-header-container')?.remove();
    modal.querySelector('.placement-boss-header-label')?.remove();
    modal.querySelector('.placement-header-container')?.remove();
    modal.querySelector('.victory-subtitle-block')?.remove();
    modal.querySelector('.victory-hero-dock')?.remove();

    const headerContainer = document.createElement('div');
    headerContainer.className = 'wave-complete-header-container';
    headerContainer.style.cssText = 'position: relative; display: flex; justify-content: center; align-items: center; width: 100%;';
    const headerImage = document.createElement('img');
    headerImage.src = 'assets/images/ui/header-bg-blue.png';
    headerImage.style.cssText = 'width: 800px; height: auto; image-rendering: crisp-edges; position: relative; z-index: 1;';
    headerContainer.appendChild(headerImage);
    const headerText = document.createElement('div');
    const seededChallenge = isSeededChallenge(this.gameState);
    headerText.textContent = seededChallenge
      ? (this.gameState.rng?.mode === 'weekly' ? 'Weekly Complete' : 'Daily Complete')
      : 'Victory!';
    headerText.style.cssText = 'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; color: #FFFFFF; font-size: 32px; font-weight: bold; font-family: "Exo 2", sans-serif; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8); pointer-events: none; white-space: nowrap;';
    headerContainer.appendChild(headerText);
    modalFrameContent.insertBefore(headerContainer, modalFrameContent.firstChild);
    removeGroupFeatBanners(modalFrameContent);
    const victoryPending = this.gameState.wave?.pendingGroupRewards;
    const victoryAwardWaveGroup = pendingGroupFeatWaveGroup(victoryPending, this.gameState);
    const victoryFeatBanner = buildGroupFeatBanner(victoryPending?.feats, {
      waveGroup: victoryAwardWaveGroup || victoryPending?.hexalonSampleWaveGroup,
      pending: victoryPending,
      gameState: this.gameState,
      awardCashTooltip: (id, label, streak) => groupFeatCombinedAwardRewardTooltip(
        this.gameState,
        label,
        victoryAwardWaveGroup || victoryPending?.hexalonSampleWaveGroup,
        streak,
      ),
    });
    headerContainer.insertAdjacentElement('afterend', victoryFeatBanner);
    revealGroupFeatBanner(victoryFeatBanner, { delayMs: 400 });

    const sub = document.createElement('div');
    sub.className = 'victory-subtitle-block';
    sub.innerHTML = '<p class="victory-subtitle-lead">You have extinguished the fires of Eternalfire and saved Hexalon.</p><p class="victory-subtitle-sub">The Ancient Grove and every ally along the way celebrate you—true <span class="text-gradient-water">Water Wielder</span> of legend.</p><p class="leaderboard-submit-status" hidden></p>';
    const statsDivEl = document.getElementById('waveStats');
    if (statsDivEl) {
      modalFrameContent.insertBefore(sub, statsDivEl);
    } else {
      modalFrameContent.appendChild(sub);
    }
    this.gameState.paintLeaderboardSubmitStatus?.();

    const { statsContainer, tokenAmountRef, totalAmount, totalEarned } = buildWaveGroupCompleteStatsContainer(this, digSiteRewards);

    const continueBtnEl = document.getElementById('continueBtn');
    if (continueBtnEl) {
      continueBtnEl.style.display = 'none';
      // Wave group complete puts Continue inside #waveStats; clearing innerHTML would destroy it and
      // break the next placement modal (no START PLACEMENT / Start Wave after endless victory jump).
      if (modalFrameContent && continueBtnEl.parentElement !== modalFrameContent) {
        modalFrameContent.appendChild(continueBtnEl);
      }
    }

    if (statsDiv) {
      statsDiv.innerHTML = '';
      statsDiv.appendChild(statsContainer);
      const metaUnlocksHtml = buildMetaProgressionUnlocksHtml(metaUnlocks);
      if (metaUnlocksHtml) {
        statsDiv.insertAdjacentHTML('beforeend', metaUnlocksHtml);
      }
      wirePlacementNewMapItemTooltips(statsDiv);
    }

    const {
      heroDock,
      wraps,
      speechTexts,
      mainCards,
      row2PeekCards,
      row3DeepCards,
      row4FarCards,
      row5FifthCards,
    } = this.buildVictoryHeroCast(VICTORY_SPEECH_PLACEHOLDERS);
    modal.insertBefore(heroDock, modal.firstChild);


    const btnRow = document.createElement('div');
    btnRow.className = 'victory-modal-buttons modal-choices';
    btnRow.style.cssText = 'display: flex; flex-direction: row; flex-wrap: nowrap; justify-content: center; align-items: center; gap: 12px; margin-top: 12px; width: 100%;';

    const closeVictory = () => {
      if (modal._victoryBossDelayTimeout) {
        clearTimeout(modal._victoryBossDelayTimeout);
        delete modal._victoryBossDelayTimeout;
      }
      (modal._victoryHeroFadeTimeouts || []).forEach((id) => clearTimeout(id));
      delete modal._victoryHeroFadeTimeouts;
      (modal._victorySpeechRevealTimeouts || []).forEach((id) => clearTimeout(id));
      delete modal._victorySpeechRevealTimeouts;
      this.gameState?.inputHandler?.tooltipSystem?.hide();
      if (modal._victorySpeechCleanup) {
        window.removeEventListener('resize', modal._victorySpeechCleanup.onResize);
        modal._victorySpeechCleanup.bubbles.forEach((b) => b.remove());
        delete modal._victorySpeechCleanup;
      }
      this.removeBossDefeatGraphic(modal);
      modal.querySelectorAll('.character-speech-bubble').forEach((b) => b.remove());
      closeModalOverlay(modal, {
        extraRemove: ['upgrade-token-mask', 'wave-group-complete', 'victory-modal', 'victory-modal--final-stand', 'victory-slow-enter'],
        onDone: () => {
          if (modalInner) {
            modalInner.classList.remove('modal-upgrade-token', 'modal-no-frame');
            modalInner.style.pointerEvents = '';
          }
          sub.remove();
          heroDock.remove();
          btnRow.remove();
          headerContainer.remove();
        },
      });
      if (statsDiv) {
        const cb = document.getElementById('continueBtn');
        if (cb && statsDiv.contains(cb) && modalFrameContent) {
          modalFrameContent.appendChild(cb);
        }
        statsDiv.innerHTML = '';
      }
      const cbAfter = document.getElementById('continueBtn');
      if (cbAfter) cbAfter.style.display = '';
    };

    const endlessAlready = !!this.gameState.meta?.endlessMode && !seededChallenge;
    const canContinueEndless = !seededChallenge;
    const endlessModeTooltipHtml = '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">Keep this run going past the campaign. Your towers, grove, and currency stay with you through the outer realms, until the grove falls.</div>';
    if (!seededChallenge) {
      const extra = document.createElement('p');
      extra.className = 'victory-subtitle-sub';
      extra.textContent = endlessAlready
        ? 'Endless mode is on. Continue to carry this run into the outer realms, or end it here as a campaign victory.'
        : 'Endless mode carries this same run past the campaign, into the outer realms, until the grove falls.';
      sub.appendChild(extra);
    }

    const endRun = () => {
      this.gameState?.inputHandler?.tooltipSystem?.hide();
      this.gameState.archiveFinishedRun?.({
        outcome: 'victory',
        finalScore: this.gameState.player?.score ?? 0,
        finalWave: this.gameState.wave?.number,
        finalWaveGroup: this.currentWaveGroup,
      });
      this.gameState.meta.useRunStartMetaProgression = false;
      this.gameState.meta.activeRunProgression = null;
      closeVictory();
      if (typeof window.openSplashScreen === 'function') {
        window.openSplashScreen(false);
      }
    };

    const continueEndless = () => {
      this.gameState?.inputHandler?.tooltipSystem?.hide();
      this.gameState.meta = this.gameState.meta || {};
      this.gameState.meta.endlessMode = true;
      this.gameState.meta.endlessUnlocked = true;
      if (typeof this.gameState.persistMeta === 'function') this.gameState.persistMeta();
      closeVictory();
      const nextGroup = (CONFIG.FINAL_WAVE_GROUP ?? 22) + 1;
      if (typeof window.applyWaveJumpAfterVictory === 'function') {
        window.applyWaveJumpAfterVictory(nextGroup, 1);
      }
    };

    let enableBtn = null;
    if (canContinueEndless) {
      enableBtn = document.createElement('button');
      enableBtn.type = 'button';
      enableBtn.className = 'choice-btn cta-button cta-special';
      enableBtn.textContent = endlessAlready ? 'Continue' : 'Enable endless mode';
      enableBtn.removeAttribute('title');
      enableBtn.addEventListener('mouseenter', (e) => {
        const tooltipSystem = this.gameState?.inputHandler?.tooltipSystem;
        if (tooltipSystem) tooltipSystem.show(endlessModeTooltipHtml, e.clientX, e.clientY);
      });
      enableBtn.addEventListener('mouseleave', () => {
        this.gameState?.inputHandler?.tooltipSystem?.hide();
      });
      enableBtn.addEventListener('mousemove', (e) => {
        const ts = this.gameState?.inputHandler?.tooltipSystem;
        if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
      });
      enableBtn.onclick = continueEndless;
    }

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'choice-btn cta-button';
    dismissBtn.removeAttribute('title');
    dismissBtn.textContent = seededChallenge ? 'Main menu' : 'End run';
    dismissBtn.onclick = endRun;
    btnRow.appendChild(dismissBtn);
    if (enableBtn) btnRow.appendChild(enableBtn);

    const WAVE_REWARD_TRANSITION_MS = 2000;
    const collectRow = document.createElement('div');
    collectRow.className = 'victory-collect-row';
    collectRow.style.cssText = 'display: flex; justify-content: center; margin-top: 16px; width: 100%;';
    const collectVictoryBtn = document.createElement('button');
    collectVictoryBtn.type = 'button';
    collectVictoryBtn.className = 'choice-btn cta-button';
    collectVictoryBtn.style.cssText =
      'width: auto; min-width: auto; max-width: none; margin: 16px auto 0 auto; display: block; visibility: visible;';
    collectVictoryBtn.textContent = 'Collect';
    collectRow.appendChild(collectVictoryBtn);
    statsContainer.appendChild(collectRow);
    collectVictoryBtn.onclick = () => {
      if (modal._victoryRewardsCollected) return;
      modal._victoryRewardsCollected = true;
      collectVictoryBtn.disabled = true;
      statsContainer.querySelector('.wave-group-total-earned-section')?.setAttribute('aria-disabled', 'true');
      this.applyPendingTownBonus();
      this.applyPendingGroupRewards();
      if (window.updateUI) window.updateUI();
      setTimeout(() => {
        if (tokenAmountRef && tokenAmountRef.offsetParent !== null) {
          createModalFloatingText(tokenAmountRef, '+1', '#ff67e7', 39, 1.6875, 40, 55);
        }
        if (totalAmount && totalAmount.offsetParent !== null) {
          createModalFloatingText(totalAmount, `$${totalEarned}`, '#00FF88', 63, 1.6875, 40, -45);
        }
      }, 50);
      setTimeout(() => {
        collectVictoryBtn.disabled = false;
        collectRow.style.display = 'none';
        btnRow.style.display = 'flex';
      }, WAVE_REWARD_TRANSITION_MS);
    };
    btnRow.style.display = 'none';
    const victoryTotalEarned = statsContainer.querySelector('.wave-group-total-earned-section');
    this._armTotalEarnedCollect(victoryTotalEarned, () => collectVictoryBtn.click());

    modalFrameContent.appendChild(btnRow);

    modal.classList.add('active');
    playModalEnterAnimation(modal);
    const finalGroup = CONFIG.FINAL_WAVE_GROUP ?? 22;
    const enterMs = prefersReducedModalMotion() ? 0 : ENDING_SCREEN_ENTER_MS;
    const HERO_FIRST_DELAY_MS = enterMs;
    const HERO_STAGGER_MS = 500;
    modal._victoryBossDelayTimeout = setTimeout(() => {
      delete modal._victoryBossDelayTimeout;
      if (!modal.classList.contains('victory-modal') || modal.classList.contains('victory-modal--final-stand')) return;
      this.addBossDefeatGraphic(modal, finalGroup);
    }, enterMs);

    this.revealVictoryHeroCast(modal, {
      mainCards,
      row2PeekCards,
      row3DeepCards,
      row4FarCards,
      row5FifthCards,
    }, HERO_FIRST_DELAY_MS, HERO_STAGGER_MS);


    this.showVictorySpeechBubbles(modal, wraps, speechTexts, {
      firstRevealDelayMs: HERO_FIRST_DELAY_MS,
      staggerMs: HERO_STAGGER_MS,
    });
  }

  /**
   * Death on the final survival wave: the victory cast and banner, with game-over stats
   * in place of campaign rewards. Hexalon is already gone; this is as far as the map goes.
   * @param {string} statsHtml
   */
  showFinalStandModal(statsHtml) {
    const modal = document.getElementById('waveCompleteModal');
    const statsDiv = document.getElementById('waveStats');
    const modalFrameContent = modal?.querySelector('.modal-frame-content');
    if (!modal || !modalFrameContent || !statsDiv) return;

    this.removeWaveCompleteHeroGraphic(modal);
    modal.querySelector('.victory-modal-buttons')?.remove();

    if (window.gameLoop && !window.gameLoop.isPaused) {
      window.gameLoop.pause();
      this.gameState.isPaused = true;
    }

    modal.classList.remove('victory-slow-enter');
    modal.classList.add('active', 'upgrade-token-mask', 'wave-group-complete', 'victory-modal', 'victory-modal--final-stand', 'final-stand-slow-enter');
    playModalEnterAnimation(modal);
    modal.style.pointerEvents = 'auto';
    const modalInner = modal.querySelector('.modal');
    if (modalInner) {
      modalInner.style.pointerEvents = 'auto';
      modalInner.classList.add('modal-upgrade-token', 'modal-no-frame');
      modalInner.classList.remove('wave-complete-modal', 'boss-wave-modal');
    }

    const modalTitle = modal.querySelector('h2');
    if (modalTitle) modalTitle.remove();
    modal.querySelector('.wave-complete-header-container')?.remove();
    modal.querySelector('.placement-boss-header-label')?.remove();
    modal.querySelector('.placement-header-container')?.remove();
    modal.querySelector('.victory-subtitle-block')?.remove();
    modal.querySelector('.victory-hero-dock')?.remove();

    const headerContainer = document.createElement('div');
    headerContainer.className = 'wave-complete-header-container';
    headerContainer.style.cssText = 'position: relative; display: flex; justify-content: center; align-items: center; width: 100%;';
    const headerImage = document.createElement('img');
    headerImage.src = 'assets/images/ui/header-bg-blue.png';
    headerImage.alt = '';
    headerImage.style.cssText = 'width: 800px; height: auto; image-rendering: crisp-edges; position: relative; z-index: 1;';
    headerContainer.appendChild(headerImage);
    const headerText = document.createElement('div');
    headerText.textContent = 'No Further';
    headerText.style.cssText = 'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; color: #FFFFFF; font-size: 32px; font-weight: bold; font-family: "Exo 2", sans-serif; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8); pointer-events: none; white-space: nowrap;';
    headerContainer.appendChild(headerText);
    modalFrameContent.insertBefore(headerContainer, modalFrameContent.firstChild);

    const sub = document.createElement('div');
    sub.className = 'victory-subtitle-block';
    sub.innerHTML = '<p class="victory-subtitle-lead">You held the <span class="text-gradient-hexalon">Shards of Hexalon</span> until there was no Hexalon left to hold.</p><p class="victory-subtitle-sub">The <span class="text-grove">Ancient Grove</span> did not fall short of the <span class="text-fire">fire</span>. The world ran out from under it. There is no realm past this, no grove beyond the ash, and no kingdom left to save. You went as far as it goes.</p>';
    modalFrameContent.insertBefore(sub, statsDiv);

    const continueBtnEl = document.getElementById('continueBtn');
    if (continueBtnEl) {
      continueBtnEl.style.display = 'none';
      if (continueBtnEl.parentElement !== modalFrameContent) {
        modalFrameContent.appendChild(continueBtnEl);
      }
    }

    statsDiv.innerHTML = statsHtml || '';
    wirePlacementNewMapItemTooltips(statsDiv);

    const cast = this.buildVictoryHeroCast(FINAL_STAND_SPEECH);
    modal.insertBefore(cast.heroDock, modal.firstChild);

    const HERO_FIRST_DELAY_MS = prefersReducedModalMotion() ? 0 : ENDING_SCREEN_ENTER_MS;
    const HERO_STAGGER_MS = 500;
    this.revealVictoryHeroCast(modal, cast, HERO_FIRST_DELAY_MS, HERO_STAGGER_MS);
    this.showVictorySpeechBubbles(modal, cast.wraps, cast.speechTexts, {
      firstRevealDelayMs: HERO_FIRST_DELAY_MS,
      staggerMs: HERO_STAGGER_MS,
    });
  }

  /**
   * Close the wave-group-30 ending and restore the wave-complete modal shell.
   * @param {(() => void) | null | undefined} onDone
   * @param {{ skipAnimation?: boolean }} [options]
   */
  dismissFinalStandModal(onDone, options = {}) {
    const modal = document.getElementById('waveCompleteModal');
    if (!modal?.classList.contains('victory-modal--final-stand')) {
      onDone?.();
      return;
    }
    if (modal._finalStandDismissing) return;
    modal._finalStandDismissing = true;

    if (modal._gameOverOverlayClick) {
      modal.removeEventListener('click', modal._gameOverOverlayClick);
      modal._gameOverOverlayClick = null;
    }

    const modalInner = modal.querySelector('.modal');
    const modalFrameContent = modal.querySelector('.modal-frame-content');
    closeModalOverlay(modal, {
      skipAnimation: !!options.skipAnimation,
      extraRemove: ['upgrade-token-mask', 'wave-group-complete', 'victory-modal', 'victory-modal--final-stand', 'final-stand-slow-enter'],
      onDone: () => {
        modal._finalStandDismissing = false;
        this.removeWaveCompleteHeroGraphic(modal);
        modal.querySelector('.victory-subtitle-block')?.remove();
        modal.querySelector('.wave-complete-header-container')?.remove();
        modal.querySelector('.victory-modal-buttons')?.remove();
        if (modalInner) {
          modalInner.classList.remove('modal-upgrade-token', 'modal-no-frame');
          modalInner.style.pointerEvents = '';
        }
        const statsDiv = document.getElementById('waveStats');
        const cb = document.getElementById('continueBtn');
        if (cb && statsDiv?.contains(cb) && modalFrameContent) {
          modalFrameContent.appendChild(cb);
        }
        if (statsDiv) statsDiv.innerHTML = '';
        if (cb) cb.style.display = '';
        onDone?.();
      },
    });
  }

  /**
   * Show wave group complete modal
   * @param {Array<{ siteName: string, siteType: number, reward: { type: string, amount?: number, level?: number, count?: number }, protectionBonusCurrency?: number, noDamageBonusCurrency?: number }>} [digSiteRewards] - Rewards from surviving dig sites
   */
  showWaveGroupCompleteModal(digSiteRewards = []) {
    const modal = document.getElementById('waveCompleteModal');
    const statsDiv = document.getElementById('waveStats');
    const modalFrameContent = modal?.querySelector('.modal-frame-content');
    
    if (modal && modalFrameContent) {
      delete modal._groupRewardsCollected;
      (modal._victoryHeroFadeTimeouts || []).forEach((id) => clearTimeout(id));
      delete modal._victoryHeroFadeTimeouts;
      (modal._victorySpeechRevealTimeouts || []).forEach((id) => clearTimeout(id));
      delete modal._victorySpeechRevealTimeouts;
      if (modal._victorySpeechCleanup) {
        window.removeEventListener('resize', modal._victorySpeechCleanup.onResize);
        modal._victorySpeechCleanup.bubbles.forEach((b) => b.remove());
        delete modal._victorySpeechCleanup;
      }
      // Use level up modal structure - remove frames and backgrounds
      modal.classList.remove('victory-modal', 'victory-modal--final-stand', 'final-stand-slow-enter', 'victory-slow-enter');
      modal.querySelector('.victory-subtitle-block')?.remove();
      modal.querySelector('.victory-hero-dock')?.remove();
      modal.querySelector('.victory-modal-buttons')?.remove();
      modal.classList.add('active');
      modal.classList.add('upgrade-token-mask');
      playModalEnterAnimation(modal);
      modal.style.pointerEvents = 'auto';
      
      const modalInner = modal.querySelector('.modal');
      if (modalInner) {
        modalInner.style.pointerEvents = 'auto';
        modalInner.classList.add('modal-upgrade-token');
        modalInner.classList.add('modal-no-frame'); // Remove frames and backgrounds
        // Remove old wave modal classes
        modalInner.classList.remove('wave-complete-modal', 'boss-wave-modal');
      }
      
      // Add wave-group-complete class for styling if needed
      modal.classList.add('wave-group-complete');
      
      // Remove h2 title if it exists
      const modalTitle = modal.querySelector('h2');
      if (modalTitle) {
        modalTitle.remove();
      }
      
      // Remove any existing header container to prevent duplicates
      const existingHeaderContainer = modal.querySelector('.wave-complete-header-container');
      if (existingHeaderContainer) {
        existingHeaderContainer.remove();
      }
      
      // Remove any placement phase header elements (boss header label, placement header container)
      // Check both modal and modal overlay for these elements
      const placementBossHeaderLabel = modal.querySelector('.placement-boss-header-label');
      if (placementBossHeaderLabel) {
        placementBossHeaderLabel.remove();
      }
      const placementHeaderContainer = modal.querySelector('.placement-header-container');
      if (placementHeaderContainer) {
        placementHeaderContainer.remove();
      }
      // Also check the modal overlay parent
      const modalOverlay = modal.closest('.modal-overlay');
      if (modalOverlay) {
        const overlayBossLabel = modalOverlay.querySelector('.placement-boss-header-label');
        if (overlayBossLabel) {
          overlayBossLabel.remove();
        }
        const overlayHeaderContainer = modalOverlay.querySelector('.placement-header-container');
        if (overlayHeaderContainer) {
          overlayHeaderContainer.remove();
        }
      }
      
      // Get completed wave group number (wave group was already incremented in completeWaveGroup())
      const completedWaveGroupNumber = Math.max(1, (this.currentWaveGroup || 2) - 1);
      
      // Create header container with header-bg-blue.png (no animation) — complete modals use blue; orange is artifact trader only
      const headerContainer = document.createElement('div');
      headerContainer.className = 'wave-complete-header-container';
      headerContainer.style.cssText = 'position: relative; display: flex; justify-content: center; align-items: center; width: 100%;';
      
      const headerImage = document.createElement('img');
      headerImage.src = 'assets/images/ui/header-bg-blue.png';
      headerImage.style.cssText = 'width: 800px; height: auto; image-rendering: crisp-edges; position: relative; z-index: 1;';
      headerContainer.appendChild(headerImage);
      
      // Add "Wave Group [x] Complete!" text overlay
      const headerText = document.createElement('div');
      headerText.textContent = `Wave Group ${completedWaveGroupNumber} Complete!`;
      headerText.style.cssText = 'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; color: #FFFFFF; font-size: 32px; font-weight: bold; font-family: "Exo 2", sans-serif; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8); pointer-events: none; white-space: nowrap;';
      headerContainer.appendChild(headerText);

      // Insert header at the beginning of modal content
      modalFrameContent.insertBefore(headerContainer, modalFrameContent.firstChild);
      removeGroupFeatBanners(modalFrameContent);
      const groupPending = this.gameState.wave?.pendingGroupRewards;
      const awardWaveGroup = pendingGroupFeatWaveGroup(groupPending, this.gameState);
      const featBanner = buildGroupFeatBanner(groupPending?.feats, {
        waveGroup: awardWaveGroup || groupPending?.hexalonSampleWaveGroup,
        pending: groupPending,
        gameState: this.gameState,
        awardCashTooltip: (id, label, streak) => groupFeatCombinedAwardRewardTooltip(
          this.gameState,
          label,
          awardWaveGroup || groupPending?.hexalonSampleWaveGroup,
          streak,
        ),
      });
      const statsHost = document.getElementById('waveStats');
      if (statsHost && statsHost.parentElement === modalFrameContent) {
        modalFrameContent.insertBefore(featBanner, statsHost);
      } else {
        headerContainer.insertAdjacentElement('afterend', featBanner);
      }
      
      const { statsContainer, tokenAmountRef, totalAmount, totalEarned, hexalonAllCollected } = buildWaveGroupCompleteStatsContainer(this, digSiteRewards);

      attachStarRatingToHeader(headerContainer, getLastStarResult(this.gameState), {
        animate: true,
        onFlyMostlyDone: () => {
          revealGroupFeatBanner(featBanner);
          if (hexalonAllCollected) playAllHexalonSamplesCollectedFlourish(statsContainer);
        },
      });

      const finishGroupModal = () => {
        this.proceedAfterWaveCompleteModal(modal, () => {
          this.startNextWaveGroup({ deferNextUI: true });
        });
      };

      // Setup collect button and append to stats container BEFORE updating statsDiv
      const continueBtn = document.getElementById('continueBtn');
      if (continueBtn) {
        // Remove button from its current parent if it exists
        if (continueBtn.parentElement) {
          continueBtn.parentElement.removeChild(continueBtn);
        }
        continueBtn.textContent = 'Collect';
        continueBtn.className = 'choice-btn cta-button';
        continueBtn.style.width = 'auto';
        continueBtn.style.minWidth = 'auto';
        continueBtn.style.maxWidth = 'none';
        continueBtn.style.margin = '16px auto 0 auto';
        continueBtn.style.display = 'block';
        continueBtn.style.visibility = 'visible';
        continueBtn.disabled = false;
        continueBtn.onclick = null;
        continueBtn.onclick = () => {
          if (modal._groupRewardsCollected) return;
          modal._groupRewardsCollected = true;
          continueBtn.disabled = true;
          statsContainer.querySelector('.wave-group-total-earned-section')?.setAttribute('aria-disabled', 'true');
          this.applyPendingTownBonus();
          this.applyPendingGroupRewards();
          if (window.updateUI) window.updateUI();
          requestAnimationFrame(() => {
            if (tokenAmountRef && tokenAmountRef.offsetParent !== null) {
              createModalFloatingText(tokenAmountRef, '+1', '#ff67e7', 39, 1.6875, 40, 55);
            }
            if (totalAmount && totalAmount.offsetParent !== null) {
              createModalFloatingText(totalAmount, `$${totalEarned}`, '#00FF88', 63, 1.6875, 40, -45);
            }
          });
          setTimeout(() => {
            continueBtn.disabled = false;
            finishGroupModal();
          }, WAVE_COLLECT_MODAL_DISMISS_MS);
        };
        statsContainer.appendChild(continueBtn);
      } else {
        const newContinueBtn = document.createElement('button');
        newContinueBtn.id = 'continueBtn';
        newContinueBtn.textContent = 'Collect';
        newContinueBtn.className = 'choice-btn cta-button';
        newContinueBtn.style.cssText = 'width: auto; min-width: auto; max-width: none; margin: 16px auto 0 auto; display: block; visibility: visible;';
        newContinueBtn.onclick = () => {
          if (modal._groupRewardsCollected) return;
          modal._groupRewardsCollected = true;
          newContinueBtn.disabled = true;
          statsContainer.querySelector('.wave-group-total-earned-section')?.setAttribute('aria-disabled', 'true');
          this.applyPendingTownBonus();
          this.applyPendingGroupRewards();
          if (window.updateUI) window.updateUI();
          requestAnimationFrame(() => {
            if (tokenAmountRef && tokenAmountRef.offsetParent !== null) {
              createModalFloatingText(tokenAmountRef, '+1', '#ff67e7', 39, 1.6875, 40, 55);
            }
            if (totalAmount && totalAmount.offsetParent !== null) {
              createModalFloatingText(totalAmount, `$${totalEarned}`, '#00FF88', 63, 1.6875, 40, -45);
            }
          });
          setTimeout(() => {
            newContinueBtn.disabled = false;
            finishGroupModal();
          }, WAVE_COLLECT_MODAL_DISMISS_MS);
        };
        statsContainer.appendChild(newContinueBtn);
      }

      const groupCollectBtn = document.getElementById('continueBtn');
      const groupTotalEarned = statsContainer.querySelector('.wave-group-total-earned-section');
      if (groupCollectBtn && groupTotalEarned) {
        this._armTotalEarnedCollect(groupTotalEarned, () => groupCollectBtn.click());
      }
      
      // Update stats div AFTER button is added to container
      if (statsDiv) {
        statsDiv.innerHTML = '';
        statsDiv.appendChild(statsContainer);
      }
      
      modal.classList.add('active');
      playModalEnterAnimation(modal);

      this.addWaveCompleteHeroGraphic(modal, completedWaveGroupNumber, 5);
      this.addBossDefeatGraphic(modal, completedWaveGroupNumber);
    }
  }

  /**
   * Start the next wave group
   * @param {{ deferNextUI?: boolean }} [options]
   */
  startNextWaveGroup(options = {}) {
    // Wave group is already incremented in completeWaveGroup() before autosave
    // Paths are already generated in completeWaveGroup() before autosave
    // Just ensure waveInGroup is set correctly (should already be 0 from completeWaveGroup)
    if (this.waveInGroup === 0) {
      // This is fine, it will be set to 1 in startNextWave
    }
    if (this.gameState.wave) {
      this.gameState.wave.currentGroup = this.currentWaveGroup;
      this.gameState.wave.waveInGroup = this.waveInGroup;
    }

    // Apply map/theme transition now, immediately before the next placement modal.
    this.applyPendingGroupTransition();
    
    this.startNextWave(options);
  }

  /**
   * Start the next wave (go to placement phase)
   * @param {{ deferNextUI?: boolean }} [options]
   */
  startNextWave(options = {}) {
    // Wave number is already incremented in completeWave()
    // waveInGroup is also already incremented in completeWave(), OR reset to 0 in completeWaveGroup()
    // If it's 0 (from wave group completion), set it to 1 for the first wave of the new group
    if (this.waveInGroup === 0) {
      this.waveInGroup = 1;
    }
    // Ensure gameState.wave reflects current state
    if (this.gameState.wave) {
      this.gameState.wave.waveInGroup = this.waveInGroup;
      this.gameState.wave.currentGroup = this.currentWaveGroup;
    }
    
    // Water tanks now spawn on a timed basis during waves (like temp power-ups)
    // No need to spawn them here anymore
    
    // Clear all fires when wave ends (fires only extinguished by towers/water during wave)
    // First, trigger extinguish animations for all fires
    if (this.gameState.fireSystem && this.gameState.renderer) {
      const burningHexes = this.gameState.gridSystem.getBurningHexes();
      this.gameState.renderer.impactFx?.beginMassDouse();
      burningHexes.forEach(hex => {
        // Spawn extinguish effect for each fire
        if (this.gameState.renderer.spawnExtinguishEffect) {
          this.gameState.renderer.spawnExtinguishEffect(hex.q, hex.r, hex.fireType);
        }
      });
    }
    
    // Then clear all fires
    if (this.gameState.fireSystem) {
      this.gameState.fireSystem.clearAllFires();
    }
    
    // Restore all tower health to 100%
    if (this.gameState.towerSystem) {
      this.gameState.towerSystem.refreshAllTowerMaxHealth?.();
      const towers = this.gameState.towerSystem.getAllTowers();
      towers.forEach(tower => {
        tower.health = tower.maxHealth;
      });
    }
    
    // Restore town health to 100%
    if (this.gameState.gridSystem) {
      this.gameState.gridSystem.restoreTownHealth(this.gameState.townLevel);
    }
    
    // Destroyed towers are permanently lost (no currency refund)
    if (this.gameState.destroyedTowersThisWave) {
      this.gameState.destroyedTowersThisWave = 0;
    }
    
    // Start placement phase
    if (window.updateUI && !options.deferNextUI) {
      window.updateUI();
    }
    if (!options.deferNextUI) {
      this.maybeArtifactTraderThenPlacement(options);
    }
  }

  /**
   * After a wave completes, either show the artifact trader (same modal shell as wave complete) or go to placement.
   * @param {Object} [options] - forwarded to {@link startPlacementPhase}
   * @param {{ skipEnterAnimation?: boolean }} [uiOptions]
   */
  openPostWaveCompleteUI(options = {}, uiOptions = {}) {
    const modal = document.getElementById('waveCompleteModal');
    if (artifactTraderShouldOffer(this.gameState, this)) {
      ensureArtifactTraderWantsForRun(this.gameState);
      this.showArtifactTraderModal(options, uiOptions);
      return;
    }

    this.startPlacementPhase({ ...options, deferPlacementUI: true });

    const mapProgressionModal = document.getElementById('mapProgressionModal');
    if (shouldShowMapProgressionGate(this.gameState) && mapProgressionModal) {
      crossfadeModalOverlays(modal, () => {
        openMapProgressionGateBeforePlacement(this.gameState, () => {
          this.showPlacementPhaseModal();
        });
      }, {
        toEl: mapProgressionModal,
        extraRemoveFrom: ['upgrade-token-mask'],
      });
      return;
    }

    this.showPlacementPhaseModal({
      skipEnterAnimation:
        uiOptions.skipEnterAnimation === true ||
        this.shouldKeepHeroGraphicForPlacement(modal),
    });
  }

  /**
   * Crossfade wave / group complete into artifact trader or placement (no map flash).
   * @param {HTMLElement | null | undefined} modal
   * @param {() => void} advanceGameState
   * @param {Object} [placementPhaseOptions]
   */
  proceedAfterWaveCompleteModal(modal, advanceGameState, placementPhaseOptions = {}) {
    this.gameState?.inputHandler?.tooltipSystem?.hide();
    // Same-overlay swap crossfade left .modal at opacity: 0 after Collect; rebuild in place instead.
    clearModalShellSwapAnimationState(modal);
    const keepHero = this.shouldKeepHeroGraphicForPlacement(modal);
    this.teardownWaveCompleteModal(modal);
    advanceGameState?.();
    this.openPostWaveCompleteUI(placementPhaseOptions, {
      skipEnterAnimation: keepHero,
    });
    if (window.updateUI) window.updateUI();
  }

  /**
   * Keep the bottom-left hero portrait between wave-complete and placement when still in the same wave group.
   * @param {HTMLElement | null | undefined} modal
   * @returns {boolean}
   */
  shouldKeepHeroGraphicForPlacement(modal) {
    if (this.gameState.wave?.isScenario) return false;
    const existingHero = modal?.querySelector('.wave-complete-hero-graphic');
    if (!existingHero) return false;
    const placementWaveInGroup = this.waveInGroup;
    if (!placementWaveInGroup || placementWaveInGroup <= 1) return false;
    const existingHeroWaveGroup = existingHero.dataset?.heroWaveGroup
      ? parseInt(existingHero.dataset.heroWaveGroup, 10)
      : null;
    return existingHeroWaveGroup === this.currentWaveGroup;
  }

  /**
   * Clear wave / group complete DOM from the shared modal shell before the next panel.
   * @param {HTMLElement | null | undefined} modal
   */
  teardownWaveCompleteModal(modal) {
    teardownStarCinematic();
    if (!modal) return;
    delete modal._waveRewardsCollected;
    delete modal._groupRewardsCollected;
    modal.classList.remove('wave-group-complete', 'victory-modal', 'placement-phase', 'artifact-trader-modal');

    const keepHero = this.shouldKeepHeroGraphicForPlacement(modal);
    if (keepHero) {
      this.removeHeroSpeechBubbleOnly(modal);
    } else {
      this.removeWaveCompleteHeroGraphic(modal);
    }
    modal.querySelector('.wave-complete-header-container')?.remove();
    removeGroupFeatBanners(modal);
    modal.querySelector('.placement-header-container')?.remove();
    modal.querySelector('.placement-boss-header-label')?.remove();
    modal.querySelector('.placement-content-layout')?.remove();
    modal.querySelector('.placement-start-button-fixed')?.remove();
    modal.querySelector('.placement-start-button-container')?.remove();

    const statsDiv = document.getElementById('waveStats');
    const frame = modal.querySelector('.modal-frame-content');
    const continueBtn = document.getElementById('continueBtn');

    // Wave / group complete UIs move #continueBtn inside #waveStats — detach before clear.
    if (continueBtn && statsDiv?.contains(continueBtn)) {
      continueBtn.onclick = null;
      continueBtn.style.display = '';
      if (frame) {
        if (statsDiv.nextSibling) frame.insertBefore(continueBtn, statsDiv.nextSibling);
        else frame.appendChild(continueBtn);
      }
    } else if (continueBtn) {
      continueBtn.onclick = null;
      continueBtn.style.display = '';
    }

    if (statsDiv) statsDiv.innerHTML = '';
  }

  /**
   * After a wave completes, either show the artifact trader (same modal shell as wave complete) or go to placement.
   * @param {Object} [options] - forwarded to {@link startPlacementPhase}
   */
  maybeArtifactTraderThenPlacement(options = {}) {
    this.openPostWaveCompleteUI(options);
  }

  /**
   * Keep hero/speech-bubble DOM out of shell-swap fade animations (artifact trader ↔ placement).
   * @param {HTMLElement | null | undefined} modal
   * @param {boolean} persist
   */
  setModalShellPersistForHero(modal, persist) {
    if (!modal) return;
    modal.querySelectorAll('.wave-complete-hero-graphic, .character-speech-bubble').forEach((el) => {
      if (persist) el.classList.add('modal-shell-persist');
      else el.classList.remove('modal-shell-persist');
    });
  }

  /**
   * @param {HTMLElement} wrapper
   * @param {number} portraitGroup
   */
  _applyHeroPortraitLayoutClasses(wrapper, portraitGroup) {
    HERO_PORTRAIT_LAYOUT_CLASSES.forEach((cls) => wrapper.classList.remove(cls));
    const sizeClass = HERO_PORTRAIT_SIZE_CLASS[portraitGroup];
    const shiftClass = HERO_PORTRAIT_SHIFT_CLASS[portraitGroup];
    const shiftUpClass = HERO_PORTRAIT_SHIFT_UP_CLASS[portraitGroup];
    const shiftDownClass = HERO_PORTRAIT_SHIFT_DOWN_CLASS[portraitGroup];
    const shiftLeftClass = HERO_PORTRAIT_SHIFT_LEFT_CLASS[portraitGroup];
    if (sizeClass) wrapper.classList.add(sizeClass);
    if (shiftClass) wrapper.classList.add(shiftClass);
    if (shiftUpClass) wrapper.classList.add(shiftUpClass);
    if (shiftDownClass) wrapper.classList.add(shiftDownClass);
    if (shiftLeftClass) wrapper.classList.add(shiftLeftClass);
  }

  /**
   * @param {HTMLImageElement | null | undefined} img
   * @param {string} newSrc
   * @param {string} [fallbackSrc]
   */
  _crossfadeHeroPortraitImage(img, newSrc, fallbackSrc = 'assets/images/creatures/hero1.png?v=6') {
    if (!img) return;
    if (img.src.includes(newSrc.split('?')[0])) {
      img.style.opacity = '1';
      return;
    }
    img.style.opacity = '0';
    const finish = () => {
      img.style.opacity = '1';
    };
    img.onload = () => {
      img.onload = null;
      finish();
    };
    img.onerror = () => {
      img.onerror = null;
      if (fallbackSrc) img.src = fallbackSrc;
      finish();
    };
    img.src = newSrc;
    if (img.complete) finish();
  }

  /**
   * Instant portrait swap for artifact trader ↔ placement (no opacity/size animation).
   * @param {HTMLImageElement | null | undefined} img
   * @param {string} newSrc
   * @param {string} [fallbackSrc]
   */
  _swapHeroPortraitImage(img, newSrc, fallbackSrc = 'assets/images/creatures/hero1.png?v=6') {
    if (!img) return;
    if (img.src.includes(newSrc.split('?')[0])) {
      img.style.opacity = '1';
      return;
    }
    img.style.opacity = '1';
    img.onload = null;
    img.onerror = () => {
      img.onerror = null;
      if (fallbackSrc) img.src = fallbackSrc;
    };
    img.src = newSrc;
  }

  /**
   * Strip inline layout overrides left over from older trader morph logic.
   * Campaign heroes rely on hero-size-* CSS classes only.
   * @param {HTMLElement | null | undefined} wrapper
   */
  _clearHeroPortraitInlineLayout(wrapper) {
    if (!wrapper) return;
    delete wrapper.dataset.heroPanelLayoutFrozen;
    wrapper.style.width = '';
    wrapper.style.height = '';
    wrapper.style.removeProperty('opacity');
    wrapper.style.removeProperty('transform');
    const img = wrapper.querySelector('img');
    if (img) {
      delete img.dataset.heroPortraitFullWidth;
      img.style.width = '';
      img.style.removeProperty('left');
      img.style.removeProperty('top');
    }
  }

  /**
   * Toggle artifact-trader portrait mode. Sizing lives in CSS under .artifact-trader-modal only.
   * Campaign hero-size/shift classes must not remain on the wrapper — they override img position
   * (e.g. hero-shift-left-250) and push the trader off-screen after wave-group complete.
   * @param {HTMLElement | null | undefined} wrapper
   * @param {boolean} enabled
   */
  _setArtifactTraderPortraitMode(wrapper, enabled) {
    if (!wrapper) return;
    if (enabled) {
      HERO_PORTRAIT_LAYOUT_CLASSES.forEach((cls) => wrapper.classList.remove(cls));
      wrapper.classList.add(ARTIFACT_TRADER_PORTRAIT_CLASS);
    } else {
      wrapper.classList.remove(ARTIFACT_TRADER_PORTRAIT_CLASS);
      this._clearHeroPortraitInlineLayout(wrapper);
    }
  }

  /**
   * Suppress width/height/transform CSS transitions during trader ↔ placement portrait swaps.
   * @param {HTMLElement | null | undefined} wrapper
   * @param {boolean} instant
   */
  _setHeroPortraitInstantSwap(wrapper, instant) {
    if (!wrapper) return;
    if (instant) wrapper.classList.add('hero-portrait-instant-swap');
    else wrapper.classList.remove('hero-portrait-instant-swap');
  }

  /**
   * @param {HTMLElement} wrapper
   * @param {string} name
   * @param {string} [title]
   */
  _updateHeroPill(wrapper, name, title = '') {
    let pill = wrapper.querySelector('.wave-complete-hero-pill');
    if (!pill) {
      pill = document.createElement('div');
      pill.className = 'wave-complete-hero-pill';
      wrapper.appendChild(pill);
    }
    let nameEl = pill.querySelector('.wave-complete-hero-pill-name');
    if (!nameEl) {
      nameEl = document.createElement('div');
      nameEl.className = 'wave-complete-hero-pill-name';
      pill.appendChild(nameEl);
    }
    nameEl.textContent = name.toUpperCase();
    let titleEl = pill.querySelector('.wave-complete-hero-pill-title');
    if (title) {
      if (!titleEl) {
        titleEl = document.createElement('div');
        titleEl.className = 'wave-complete-hero-pill-title';
        pill.appendChild(titleEl);
      }
      titleEl.textContent = title;
      titleEl.style.display = '';
    } else if (titleEl) {
      titleEl.remove();
    }
  }

  /**
   * Morph the existing bottom-left portrait into the campaign hero (artifact trader → placement).
   */
  morphHeroGraphicForPlacement(modal, waveGroup, waveInGroup, speechContext) {
    const wrapper = modal?.querySelector('.wave-complete-hero-graphic');
    if (!wrapper) {
      this.addHeroGraphic(modal, waveGroup, waveInGroup, speechContext);
      return;
    }

    this._setHeroPortraitInstantSwap(wrapper, true);
    wrapper.classList.add('shifted-in', 'modal-shell-persist');
    wrapper.style.removeProperty('opacity');
    wrapper.style.removeProperty('transform');
    this._setArtifactTraderPortraitMode(wrapper, false);

    const portraitGroup = getHeroPortraitSpriteGroup(waveGroup);
    const heroPattern = getHeroPatternForWaveGroup(waveGroup) || { name: 'Hero', title: '' };
    wrapper.dataset.heroGroup = String(portraitGroup);
    wrapper.dataset.heroWaveGroup = String(Math.max(1, waveGroup || 1));
    this._applyHeroPortraitLayoutClasses(wrapper, portraitGroup);

    const img = wrapper.querySelector('img');
    if (img) {
      img.classList.add('pulsing');
      this._swapHeroPortraitImage(
        img,
        `assets/images/creatures/hero${portraitGroup}.png?v=6`
      );
    }
    this._updateHeroPill(wrapper, heroPattern.name || 'Hero', heroPattern.title || '');

    this.removeHeroSpeechBubbleOnly(modal);
    const speechBubbles = heroPattern.speechBubbles || [];
    const maxIndex = Math.max(0, speechBubbles.length - 1);
    const waveIndex = Math.max(0, Math.min((waveInGroup || 1) - 1, maxIndex));
    const waveSpeech = speechBubbles[waveIndex];
    const speechText = (waveSpeech && typeof waveSpeech === 'object') ? (waveSpeech[speechContext] || '') : '';
    if (speechText) {
      this._scheduleSpeechBubbleAfterHeroMorph(modal, wrapper, speechText);
    }
    requestAnimationFrame(() => this._setHeroPortraitInstantSwap(wrapper, false));
  }

  /**
   * Morph the existing bottom-left portrait back into the artifact trader (placement → trader).
   */
  morphHeroGraphicForArtifactTrader(modal) {
    const wrapper = modal?.querySelector('.wave-complete-hero-graphic');
    if (!wrapper) {
      this.addArtifactTraderHeroGraphic(modal);
      return;
    }

    this._setHeroPortraitInstantSwap(wrapper, true);
    wrapper.classList.add('shifted-in', 'modal-shell-persist');
    wrapper.style.removeProperty('opacity');
    wrapper.style.removeProperty('transform');
    this._setArtifactTraderPortraitMode(wrapper, true);
    delete wrapper.dataset.heroGroup;
    delete wrapper.dataset.heroWaveGroup;

    const img = wrapper.querySelector('img');
    if (img) {
      img.classList.add('pulsing');
      this._swapHeroPortraitImage(img, ARTIFACT_TRADER_HERO_SRC);
    }
    this._updateHeroPill(wrapper, 'WIMBLESMYTHE', 'The Merchant');

    this.removeHeroSpeechBubbleOnly(modal);
    if (img) {
      this._scheduleSpeechBubbleAfterHeroMorph(modal, img, ARTIFACT_TRADER_SPEECH_TEXT, {
        hideAfterMs: 6000,
      });
    }
    requestAnimationFrame(() => this._setHeroPortraitInstantSwap(wrapper, false));
  }

  /**
   * Defer hero speech bubble until panel shell crossfade finishes (trader ↔ placement).
   * @param {HTMLElement | null | undefined} modal
   * @param {HTMLElement | null | undefined} anchorEl - portrait wrapper (preferred) or img
   */
  _scheduleSpeechBubbleAfterHeroMorph(modal, anchorEl, text, options = {}) {
    if (!modal || !anchorEl || !text) return;
    const isImgAnchor = anchorEl.tagName === 'IMG';
    const wrapper = isImgAnchor
      ? anchorEl.closest?.('.wave-complete-hero-graphic')
      : anchorEl.classList?.contains('wave-complete-hero-graphic')
        ? anchorEl
        : anchorEl.closest?.('.wave-complete-hero-graphic');
    const token = (this._heroMorphSpeechToken = (this._heroMorphSpeechToken || 0) + 1);
    setTimeout(() => {
      if (token !== this._heroMorphSpeechToken) return;
      if (!anchorEl.isConnected || !modal.contains(anchorEl)) return;
      this.showCharacterSpeechBubble(modal, wrapper || anchorEl, text, 'hero', '', {
        revealDelayMs: 0,
        positionAnchor: isImgAnchor ? anchorEl : (wrapper || anchorEl),
        ...options,
      });
    }, PANEL_SWAP_SPEECH_REVEAL_MS);
  }

  /**
   * Modal listing what the artifact trader seeks this run; only Continue advances to placement.
   * @param {Object} [placementPhaseOptions] - forwarded to {@link startPlacementPhase}
   * @param {{ skipEnterAnimation?: boolean, morphHeroFromPlacement?: boolean }} [uiOptions]
   */
  showArtifactTraderModal(placementPhaseOptions = {}, uiOptions = {}) {
    const modal = document.getElementById('waveCompleteModal');
    const statsDiv = document.getElementById('waveStats');
    const modalFrameContent = modal?.querySelector('.modal-frame-content');
    const wants = ensureArtifactTraderWantsForRun(this.gameState);
    if (!modal || !statsDiv || !modalFrameContent || !wants) {
      this.startPlacementPhase(placementPhaseOptions);
      return;
    }

    markArtifactTraderIntroShown(this.gameState);
    revealArtifactTraderWants(this.gameState);

    modal.dataset.artifactTraderActive = '1';
    delete modal._waveRewardsCollected;
    delete modal._groupRewardsCollected;

    modal.classList.remove('wave-group-complete', 'victory-modal', 'placement-phase');
    modal.classList.add('active', 'upgrade-token-mask', 'artifact-trader-modal');
    if (!uiOptions.skipEnterAnimation) {
      playModalEnterAnimation(modal);
    }
    modal.style.pointerEvents = 'auto';

    const modalInner = modal.querySelector('.modal');
    if (modalInner) {
      modalInner.style.pointerEvents = 'auto';
      modalInner.classList.add('modal-upgrade-token', 'modal-no-frame');
      modalInner.classList.remove('wave-complete-modal', 'boss-wave-modal', 'modal-frame-9patch');
    }

    modal.querySelector('h2')?.remove();
    modal.querySelector('.wave-complete-header-container')?.remove();
    modal.querySelector('.placement-header-container')?.remove();
    modal.querySelector('.placement-boss-header-label')?.remove();
    modal.querySelector('.placement-content-layout')?.remove();
    modal.querySelector('.artifact-trader-header-container')?.remove();

    if (!uiOptions.morphHeroFromPlacement) {
      this.removeWaveCompleteHeroGraphic(modal);
    } else {
      this.removeHeroSpeechBubbleOnly(modal);
    }

    // Orange header is only used here; placement = red, all complete modals = blue
    const headerContainer = document.createElement('div');
    headerContainer.className = 'placement-header-container';
    headerContainer.style.cssText =
      'position: relative; display: flex; justify-content: center; align-items: center; width: 100%; margin-bottom: 5px!important;';
    const headerImage = document.createElement('img');
    headerImage.src = 'assets/images/ui/header-bg-orange.png';
    headerImage.style.cssText =
      'width: 800px; height: auto; image-rendering: crisp-edges; position: relative; z-index: 1;';
    headerContainer.appendChild(headerImage);
    const headerContentWrapper = document.createElement('div');
    headerContentWrapper.style.cssText =
      'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; display: flex; align-items: center; pointer-events: none;';
    const headerText = document.createElement('div');
    headerText.textContent = 'Artifact Trader';
    headerText.style.cssText =
      'color: #FFFFFF; font-size: 32px; font-weight: bold; font-family: "Exo 2", sans-serif; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8); white-space: nowrap;';
    headerContentWrapper.appendChild(headerText);
    headerContainer.appendChild(headerContentWrapper);
    modalFrameContent.insertBefore(headerContainer, modalFrameContent.firstChild);

    let continueBtn = document.getElementById('continueBtn');
    if (!continueBtn) {
      continueBtn = document.createElement('button');
      continueBtn.id = 'continueBtn';
    } else if (continueBtn.parentElement) {
      continueBtn.parentElement.removeChild(continueBtn);
    }

    statsDiv.innerHTML = '';
    const statsContainer = document.createElement('div');
    statsContainer.style.cssText =
      'display: flex; flex-direction: column; align-items: center; justify-content: flex-start; width: 100%; margin-top: 8px; padding-bottom: 4px;';
    continueBtn.textContent = 'Continue to next wave';
    continueBtn.className = 'choice-btn cta-button';
    continueBtn.style.cssText =
      'width: auto; min-width: auto; max-width: none; margin: 0; display: block; visibility: visible; position: relative; z-index: 5;';
    continueBtn.disabled = false;
    continueBtn.onclick = null;

    mountArtifactTraderModalBody(statsContainer, wants, this.gameState, { continueButton: continueBtn });
    statsDiv.appendChild(statsContainer);

    continueBtn.onclick = () => {
      artifactTraderAcknowledgeAllCollected(this.gameState);
      continueBtn.onclick = null;
      this.removeHeroSpeechBubbleOnly(modal);
      this.transitionFromArtifactTrader(modal, placementPhaseOptions);
    };

    if (uiOptions.morphHeroFromPlacement) {
      this.morphHeroGraphicForArtifactTrader(modal);
    } else {
      this.addArtifactTraderHeroGraphic(modal);
    }

    if (window.updateUI) window.updateUI();
  }

  /**
   * Wave group 30 never reaches a between-wave trader. Pause and open a claimable board
   * when a sought artifact is picked up during the survival wave.
   * @param {string} artifactId
   */
  offerMidWaveArtifactTrade(artifactId) {
    if (!this._canOfferMidWaveArtifactTrade(artifactId)) return;
    this._midWaveTradePending = true;
    if (this._midWaveTradeScheduled) return;
    this._midWaveTradeScheduled = true;
    queueMicrotask(() => {
      this._midWaveTradeScheduled = false;
      if (!this._midWaveTradePending) return;
      this._midWaveTradePending = false;
      if (this.gameState?.gameOver) return;
      this.showArtifactTraderReviewModal({
        forceOpen: true,
        resumeWithAudio: true,
      });
    });
  }

  /**
   * @param {string} artifactId
   * @returns {boolean}
   */
  _canOfferMidWaveArtifactTrade(artifactId) {
    if (!artifactId) return false;
    const gs = this.gameState;
    if (!gs || gs.tutorialMode || gs.wave?.isScenario || gs.gameOver) return false;
    if (gs.isUpgradeSelectionMode || gs.isDungeonRewardMode || gs.isBundleReceiptMode
      || gs.isRepairSelectionMode || gs.isPartsRecycleMode) {
      return false;
    }
    if (!isFinalSurvivalBossWave(gs)) return false;
    ensureArtifactTraderWantsForRun(gs);
    if (!isArtifactSoughtByTrader(gs, artifactId)) return false;
    const review = document.getElementById('artifactTraderReviewModal');
    if (review?.classList.contains('active')) return false;
    const liveTrader = document.getElementById('waveCompleteModal');
    if (liveTrader?.dataset?.artifactTraderActive === '1') return false;
    return true;
  }

  /**
   * After a mid-wave claim, resume once nothing else on the board can be claimed.
   * Continue still resumes immediately when the player is done early.
   */
  _scheduleMidWaveResumeAfterLastClaim() {
    if (!this._artifactTraderMidWaveSession) return;
    const root = document.getElementById('artifactTraderReviewStats');
    const claimable = !!root && [...root.querySelectorAll('.artifact-trader-trade-btn')].some((btn) => (
      !btn.disabled && btn.style.display !== 'none'
    ));
    if (claimable) return;
    const token = (this._midWaveTradeResumeToken = (this._midWaveTradeResumeToken || 0) + 1);
    setTimeout(() => {
      if (token !== this._midWaveTradeResumeToken) return;
      const modal = document.getElementById('artifactTraderReviewModal');
      if (!modal?.classList.contains('active')) return;
      this.closeArtifactTraderReviewModal();
    }, 1100);
  }

  /**
   * Artifact Trader board from Collection, or mid-wave on the final survival wave (claims enabled).
   * @param {{ forceOpen?: boolean, resumeWithAudio?: boolean }} [options]
   * @returns {boolean} true if the review modal was opened
   */
  showArtifactTraderReviewModal(options = {}) {
    const forceOpen = options.forceOpen === true;
    if (!forceOpen && !artifactTraderWantsAreRevealed(this.gameState)) return false;
    const collected = this.gameState?.player?.inventory?.collectedArtifactIds;
    if (!Array.isArray(collected) || collected.length === 0) return false;

    const liveTrader = document.getElementById('waveCompleteModal');
    if (liveTrader?.dataset?.artifactTraderActive === '1') {
      this.gameState?.notificationSystem?.showToast?.(
        'The Artifact Trader is already here — claim bounties on this screen.',
        3500,
        'neutral',
        { critical: true }
      );
      return false;
    }

    const modal = document.getElementById('artifactTraderReviewModal');
    const statsDiv = document.getElementById('artifactTraderReviewStats');
    const modalFrameContent = modal?.querySelector('.modal-frame-content');
    const wants = ensureArtifactTraderWantsForRun(this.gameState);
    if (!modal || !statsDiv || !modalFrameContent || !wants) return false;
    if (modal.classList.contains('active') && modal.dataset.artifactTraderReview === '1') return true;

    revealArtifactTraderWants(this.gameState);

    const midWaveTrade = isFinalSurvivalBossWave(this.gameState);
    this._artifactTraderMidWaveSession = midWaveTrade;
    this._artifactTraderReviewAcknowledgeOnClose = midWaveTrade;
    this._artifactTraderReviewResumeWithAudio = midWaveTrade && options.resumeWithAudio === true;
    this._artifactTraderReviewClosing = false;

    this._artifactTraderReviewWasPaused = !!(typeof window !== 'undefined' && window.gameLoop?.isPaused);
    if (typeof window !== 'undefined' && window.pauseGameWithAudio) {
      window.pauseGameWithAudio({ loop: 'upgrade' });
    }
    if (typeof window !== 'undefined' && window.syncPauseButton) {
      window.syncPauseButton();
    }

    modal.dataset.artifactTraderReview = '1';
    modal.classList.add('active', 'upgrade-token-mask', 'artifact-trader-modal');
    playModalEnterAnimation(modal);
    modal.style.pointerEvents = 'auto';

    const modalInner = modal.querySelector('.modal');
    if (modalInner) {
      modalInner.style.pointerEvents = 'auto';
      modalInner.classList.add('modal-upgrade-token', 'modal-no-frame');
      modalInner.classList.remove('modal-frame-9patch');
    }

    modal.querySelector('.placement-header-container')?.remove();
    this.removeWaveCompleteHeroGraphic(modal);

    const headerContainer = document.createElement('div');
    headerContainer.className = 'placement-header-container';
    headerContainer.style.cssText =
      'position: relative; display: flex; justify-content: center; align-items: center; width: 100%; margin-bottom: 5px!important;';
    const headerImage = document.createElement('img');
    headerImage.src = 'assets/images/ui/header-bg-orange.png';
    headerImage.style.cssText =
      'width: 800px; height: auto; image-rendering: crisp-edges; position: relative; z-index: 1;';
    headerContainer.appendChild(headerImage);
    const headerContentWrapper = document.createElement('div');
    headerContentWrapper.style.cssText =
      'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; display: flex; align-items: center; pointer-events: none;';
    const headerText = document.createElement('div');
    headerText.textContent = 'Artifact Trader';
    headerText.style.cssText =
      'color: #FFFFFF; font-size: 32px; font-weight: bold; font-family: "Exo 2", sans-serif; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8); white-space: nowrap;';
    headerContentWrapper.appendChild(headerText);
    headerContainer.appendChild(headerContentWrapper);
    modalFrameContent.insertBefore(headerContainer, modalFrameContent.firstChild);

    statsDiv.innerHTML = '';
    const statsContainer = document.createElement('div');
    statsContainer.style.cssText =
      'display: flex; flex-direction: column; align-items: center; justify-content: flex-start; width: 100%; margin-top: 8px; padding-bottom: 4px;';

    const willResumeWave = midWaveTrade && !this._artifactTraderReviewWasPaused;
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.id = 'artifactTraderReviewDoneBtn';
    doneBtn.textContent = willResumeWave ? 'Continue' : 'Done';
    doneBtn.className = midWaveTrade ? 'choice-btn cta-button' : 'choice-btn cta-button cta-blue';
    doneBtn.style.cssText =
      'width: auto; min-width: auto; max-width: none; margin: 0; display: block; visibility: visible; position: relative; z-index: 5;';
    doneBtn.onclick = () => this.closeArtifactTraderReviewModal();

    mountArtifactTraderModalBody(statsContainer, wants, this.gameState, {
      continueButton: doneBtn,
      viewOnly: !midWaveTrade,
      blurb: midWaveTrade
        ? 'Wimblesmythe stops you mid-wave. Claim a bounty and the wave resumes. Continue whenever you are ready.'
        : undefined,
      onClaim: midWaveTrade ? () => this._scheduleMidWaveResumeAfterLastClaim() : undefined,
    });
    statsDiv.appendChild(statsContainer);

    this.addArtifactTraderHeroGraphic(modal);

    if (!modal.dataset.artifactTraderReviewOverlayBound) {
      modal.dataset.artifactTraderReviewOverlayBound = '1';
      modal.addEventListener('click', (e) => {
        if (e.target !== modal) return;
        this.closeArtifactTraderReviewModal();
      });
    }

    if (window.updateUI) window.updateUI();
    return true;
  }

  /**
   * Close the Artifact Trader review modal. Mid-wave survival claims resume the active wave.
   * @param {(() => void) | null | undefined} [onDone]
   */
  closeArtifactTraderReviewModal(onDone) {
    this._midWaveTradeResumeToken = (this._midWaveTradeResumeToken || 0) + 1;
    const acknowledge = this._artifactTraderReviewAcknowledgeOnClose === true;
    const withAudio = this._artifactTraderReviewResumeWithAudio === true;
    this._artifactTraderReviewAcknowledgeOnClose = false;
    this._artifactTraderReviewResumeWithAudio = false;

    const modal = document.getElementById('artifactTraderReviewModal');
    const resumeIfNeeded = () => {
      this._artifactTraderMidWaveSession = false;
      if (acknowledge) artifactTraderAcknowledgeAllCollected(this.gameState);
      if (!this._artifactTraderReviewWasPaused) {
        if (typeof window !== 'undefined' && window.resumeGameAfterModalClose) {
          window.resumeGameAfterModalClose({ withAudio });
        }
        if (typeof window !== 'undefined' && window.syncPauseButton) {
          window.syncPauseButton();
        }
      } else {
        window.restoreActionPauseLoop?.();
      }
      this._artifactTraderReviewWasPaused = false;
      this._artifactTraderReviewClosing = false;
      onDone?.();
    };

    if (this._artifactTraderReviewClosing) return;
    this._artifactTraderReviewClosing = true;

    if (!modal) {
      resumeIfNeeded();
      return;
    }

    this.gameState?.inputHandler?.tooltipSystem?.hide?.();
    closeModalOverlay(modal, {
      extraRemove: ['upgrade-token-mask', 'artifact-trader-modal'],
      onDone: () => {
        delete modal.dataset.artifactTraderReview;
        modal.setAttribute('aria-hidden', 'true');
        this.removeWaveCompleteHeroGraphic(modal);
        modal.querySelector('.placement-header-container')?.remove();
        const statsDiv = document.getElementById('artifactTraderReviewStats');
        if (statsDiv) statsDiv.innerHTML = '';
        resumeIfNeeded();
      },
    });
  }

  /**
   * Remove artifact trader DOM from the shared wave modal shell.
   * @param {HTMLElement | null | undefined} modal
   * @param {{ keepHero?: boolean }} [options]
   */
  teardownArtifactTraderModal(modal, options = {}) {
    if (!modal) return;
    delete modal.dataset.artifactTraderActive;
    modal.classList.remove('artifact-trader-modal');
    if (options.keepHero) {
      this.removeHeroSpeechBubbleOnly(modal);
    } else {
      this.removeWaveCompleteHeroGraphic(modal);
    }

    modal.querySelector('.placement-header-container')?.remove();
    modal.querySelector('.artifact-trader-header-container')?.remove();

    const statsDiv = document.getElementById('waveStats');
    const continueBtn = document.getElementById('continueBtn');
    continueBtn?.remove();
    if (statsDiv) statsDiv.innerHTML = '';

    const frame = modal.querySelector('.modal-frame-content');
    if (frame && continueBtn && statsDiv?.parentElement === frame) {
      if (statsDiv.nextSibling) frame.insertBefore(continueBtn, statsDiv.nextSibling);
      else frame.appendChild(continueBtn);
    }
  }

  /**
   * Crossfade artifact trader into map progression gate or placement (no map flash between panels).
   * @param {HTMLElement | null | undefined} modal
   * @param {Object} [placementPhaseOptions]
   */
  transitionFromArtifactTrader(modal, placementPhaseOptions = {}) {
    this.gameState?.inputHandler?.tooltipSystem?.hide();
    this.removeHeroSpeechBubbleOnly(modal);
    this._pendingArtifactTraderReturn = { placementPhaseOptions: { ...placementPhaseOptions } };
    this.setModalShellPersistForHero(modal, true);

    const mapProgressionModal = document.getElementById('mapProgressionModal');
    const showGate = shouldShowMapProgressionGate(this.gameState);

    const finishTraderToPlacement = () => {
      this.setModalShellPersistForHero(modal, false);
      if (window.updateUI) window.updateUI();
    };

    if (showGate && mapProgressionModal) {
      crossfadeModalOverlays(modal, () => {
        this.teardownArtifactTraderModal(modal, { keepHero: true });
        this.startPlacementPhase({ ...placementPhaseOptions, deferPlacementUI: true });
        openMapProgressionGateBeforePlacement(this.gameState, () => {
          this.showPlacementPhaseModal({ morphHeroFromArtifactTrader: true });
        });
      }, {
        toEl: mapProgressionModal,
        extraRemoveFrom: ['upgrade-token-mask', 'artifact-trader-modal'],
        onDone: finishTraderToPlacement,
      });
      return;
    }

    crossfadeModalShellContent(modal, () => {
      this.teardownArtifactTraderModal(modal, { keepHero: true });
      this.startPlacementPhase({ ...placementPhaseOptions, deferPlacementUI: true });
      this.showPlacementPhaseModal({ skipEnterAnimation: true, morphHeroFromArtifactTrader: true });
    }, {
      onDone: finishTraderToPlacement,
    });
  }

  /**
   * Strip placement-phase DOM from the shared wave modal shell (keeps overlay active).
   * @param {HTMLElement | null | undefined} modal
   * @param {{ keepHero?: boolean }} [options]
   */
  teardownPlacementPhaseModal(modal, options = {}) {
    if (!modal) return;
    modal.classList.remove('placement-phase');

    const keepHero = options.keepHero || this.shouldKeepHeroGraphicForPlacement(modal);
    if (keepHero) {
      this.removeHeroSpeechBubbleOnly(modal);
    } else {
      this.removeWaveCompleteHeroGraphic(modal);
    }
    modal.querySelector('.placement-header-container')?.remove();
    modal.querySelector('.placement-boss-header-label')?.remove();
    modal.querySelector('.placement-content-layout')?.remove();
    modal.querySelector('.placement-start-button-fixed')?.remove();
    modal.querySelector('.placement-start-button-container')?.remove();

    const statsDiv = document.getElementById('waveStats');
    const frame = modal.querySelector('.modal-frame-content');
    const continueBtn = document.getElementById('continueBtn');
    if (continueBtn && statsDiv?.contains(continueBtn)) {
      continueBtn.onclick = null;
      continueBtn.style.display = '';
      if (frame) {
        if (statsDiv.nextSibling) frame.insertBefore(continueBtn, statsDiv.nextSibling);
        else frame.appendChild(continueBtn);
      }
    } else if (continueBtn) {
      continueBtn.onclick = null;
      continueBtn.style.display = '';
    }
    if (statsDiv) statsDiv.innerHTML = '';
  }

  /**
   * Placement modal Back — re-open the artifact trader the player just left without trading.
   */
  returnToArtifactTraderFromPlacement() {
    const modal = document.getElementById('waveCompleteModal');
    const pending = this._pendingArtifactTraderReturn;
    if (!modal || !pending) return;

    const placementPhaseOptions = pending.placementPhaseOptions || {};
    this.gameState?.inputHandler?.tooltipSystem?.hide();
    this.removeHeroSpeechBubbleOnly(modal);
    this.setModalShellPersistForHero(modal, true);

    crossfadeModalShellContent(
      modal,
      () => {
        this.teardownPlacementPhaseModal(modal, { keepHero: true });
        this.showArtifactTraderModal(placementPhaseOptions, {
          skipEnterAnimation: true,
          morphHeroFromPlacement: true,
        });
      },
      {
        onDone: () => {
          this.setModalShellPersistForHero(modal, false);
          if (window.updateUI) window.updateUI();
        },
      },
    );
  }

  /**
   * Bottom-left character graphic for the artifact trader modal — matches current wave group portrait layout.
   */
  addArtifactTraderHeroGraphic(modal) {
    this.removeWaveCompleteHeroGraphic(modal);

    const wrapper = document.createElement('div');
    wrapper.className = `wave-complete-hero-graphic ${ARTIFACT_TRADER_PORTRAIT_CLASS}`;
    wrapper.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.src = ARTIFACT_TRADER_HERO_SRC;
    img.alt = '';
    img.onerror = () => {
      img.src = 'assets/images/creatures/hero1.png?v=6';
    };
    wrapper.appendChild(img);

    const pill = document.createElement('div');
    pill.className = 'wave-complete-hero-pill';
    const nameEl = document.createElement('div');
    nameEl.className = 'wave-complete-hero-pill-name';
    nameEl.textContent = 'WIMBLESMYTHE';
    pill.appendChild(nameEl);
    const titleEl = document.createElement('div');
    titleEl.className = 'wave-complete-hero-pill-title';
    titleEl.textContent = 'The Merchant';
    pill.appendChild(titleEl);
    wrapper.appendChild(pill);

    modal.appendChild(wrapper);
    this._setHeroPortraitInstantSwap(wrapper, true);

    const revealPortrait = () => {
      wrapper.classList.add('shifted-in');
      requestAnimationFrame(() => this._setHeroPortraitInstantSwap(wrapper, false));
      setTimeout(() => {
        if (img.parentElement) img.classList.add('pulsing');
      }, 450);
      // Anchor bubble to the img (not the wrapper) so it stays above Wimblesmythe's head.
      this.showCharacterSpeechBubble(modal, img, ARTIFACT_TRADER_SPEECH_TEXT, 'hero', '', {
        hideAfterMs: 6000,
      });
    };

    if (img.complete && img.naturalHeight > 0) {
      revealPortrait();
    } else {
      img.onload = () => {
        img.onload = null;
        revealPortrait();
      };
    }
  }

  /**
   * Show boss speech bubble when wave starts (boss drawn on canvas, no DOM wrapper).
   * Positions above boss center to match hero speech bubble positioning.
   * Continuously updates position so bubble stays attached to boss as sidebar opens/closes.
   */
  showBossSpeechBubbleForWave(text) {
    noteBestiarySpeech(text);
    const canvas = document.getElementById('gameCanvas');
    if (!canvas) return;

    const bubble = document.createElement('div');
    bubble.className = 'character-speech-bubble character-speech-bubble-boss';
    bubble.innerHTML = text;
    bubble.style.cssText = 'position: fixed; opacity: 0; transition: opacity 0.3s ease-in-out;';
    document.body.appendChild(bubble);

    const positionBubble = () => {
      const padding = 12;
      const bubbleWidth = bubble.offsetWidth || 340;
      const halfWidth = bubbleWidth / 2;
      const minCenterX = halfWidth + padding;
      const maxCenterX = window.innerWidth - halfWidth - padding;
      let centerX, top;
      const pos = this.gameState?.renderer?.getBossViewportPosition?.();
      if (pos) {
        centerX = Math.max(minCenterX, Math.min(maxCenterX, pos.centerX - 30));
        top = pos.top - 10;
      } else {
        const rect = canvas.getBoundingClientRect();
        centerX = Math.max(minCenterX, Math.min(maxCenterX, rect.right - 160));
        top = rect.bottom - 200;
      }
      bubble.style.left = `${centerX}px`;
      bubble.style.top = `${top}px`;
      bubble.style.transform = 'translate(-50%, -100%)';
    };

    let rafId = null;
    const updateLoop = () => {
      if (!bubble.parentElement) return;
      positionBubble();
      rafId = requestAnimationFrame(updateLoop);
    };

    requestAnimationFrame(() => {
      positionBubble();
      bubble.style.opacity = '1';
      requestAnimationFrame(() => {
        if (!bubble.parentElement) return;
        lockSpeechBubbleWidth(bubble, 280);
        positionBubble();
        rafId = requestAnimationFrame(updateLoop);
      });
    });

    setTimeout(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (bubble.parentElement) {
        bubble.style.opacity = '0';
        setTimeout(() => bubble.remove(), 300);
      }
    }, 6300);
  }

  /**
   * Show hero speech bubble when boss wave starts (hero drawn on canvas bottom-left).
   * @param {string} text
   */
  showHeroSpeechBubbleForWave(text) {
    noteBestiarySpeech(text);
    const canvas = document.getElementById('gameCanvas');
    if (!canvas) return;

    const bubble = document.createElement('div');
    bubble.className = 'character-speech-bubble character-speech-bubble-hero hero-power-speech-bubble';
    bubble.innerHTML = text;
    bubble.style.cssText = 'position: fixed; opacity: 0; transition: opacity 0.3s ease-in-out;';
    document.body.appendChild(bubble);

    const positionBubble = () => {
      const padding = 12;
      const bubbleWidth = bubble.offsetWidth || 340;
      const halfWidth = bubbleWidth / 2;
      const minCenterX = halfWidth + padding;
      const maxCenterX = window.innerWidth - halfWidth - padding;
      let centerX, top;
      const pos = this.gameState?.renderer?.getHeroViewportPosition?.();
      if (pos) {
        centerX = Math.max(minCenterX, Math.min(maxCenterX, pos.centerX + 30));
        top = pos.top - 10;
      } else {
        const rect = canvas.getBoundingClientRect();
        centerX = Math.max(minCenterX, Math.min(maxCenterX, rect.left + 160));
        top = rect.bottom - 200;
      }
      bubble.style.left = `${centerX}px`;
      bubble.style.top = `${top}px`;
      bubble.style.transform = 'translate(-50%, -100%)';
    };

    let rafId = null;
    const updateLoop = () => {
      if (!bubble.parentElement) return;
      positionBubble();
      rafId = requestAnimationFrame(updateLoop);
    };

    requestAnimationFrame(() => {
      positionBubble();
      bubble.style.opacity = '1';
      requestAnimationFrame(() => {
        if (!bubble.parentElement) return;
        lockSpeechBubbleWidth(bubble, 280);
        positionBubble();
        rafId = requestAnimationFrame(updateLoop);
      });
    });

    setTimeout(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (bubble.parentElement) {
        bubble.style.opacity = '0';
        setTimeout(() => bubble.remove(), 300);
      }
    }, 6300);
  }

  /**
   * Show a speech bubble above a character (hero). Fades in after ~450ms; stays visible unless hideAfterMs is set.
   * Boss speech bubbles use showBossSpeechBubbleForWave and fade out after 6 seconds.
   * @param {HTMLElement} modal - The modal overlay element
   * @param {HTMLElement} characterWrapper - The hero wrapper element to position above
   * @param {string} text - The speech bubble text (plain text or HTML; use text-* classes for effects, e.g. <span class="text-fire text-glow">FIRE</span>)
   * @param {'hero'|'boss'} type - 'hero' for left-side character
   * @param {string} [extraBubbleClass] - Optional extra class(es) for bubble styling (e.g. victory mini heroes)
   * @param {{ hideAfterMs?: number, revealDelayMs?: number, positionAnchor?: HTMLElement, portraitTopOffsetPx?: number }} [options]
   */
  showCharacterSpeechBubble(modal, characterWrapper, text, type, extraBubbleClass = '', options = {}) {
    noteBestiarySpeech(text);
    const revealDelayMs = options.revealDelayMs ?? 450;
    const positionAnchor = options.positionAnchor || characterWrapper;
    const anchorToHeroWrapper = positionAnchor.classList?.contains('wave-complete-hero-graphic');
    let portraitTopOffsetPx = options.portraitTopOffsetPx;
    if (portraitTopOffsetPx == null) {
      const heroWrapper = anchorToHeroWrapper
        ? positionAnchor
        : characterWrapper?.closest?.('.wave-complete-hero-graphic');
      const waveGroup = Number(heroWrapper?.dataset?.heroWaveGroup);
      portraitTopOffsetPx = HERO_SPEECH_BUBBLE_TOP_OFFSET_PX[waveGroup] ?? 0;
    }
    const bubble = document.createElement('div');
    bubble.className = `character-speech-bubble character-speech-bubble-${type}${extraBubbleClass ? ` ${extraBubbleClass}` : ''}`.trim();
    bubble.innerHTML = text;
    bubble.style.cssText = 'position: fixed; opacity: 0; transition: opacity 0.3s ease-in-out;';
    modal.appendChild(bubble);

    const positionBubble = () => {
      const rect = positionAnchor.getBoundingClientRect();
      let centerX = rect.left + rect.width / 2;
      let top = anchorToHeroWrapper
        ? rect.top + HERO_PORTRAIT_IMG_TOP_PX + portraitTopOffsetPx - 10
        : rect.top - 10;
      const padding = 12;
      const bubbleWidth = bubble.offsetWidth || 340;
      const bubbleHeight = bubble.offsetHeight || 80;
      const halfWidth = bubbleWidth / 2;
      const minCenterX = halfWidth + padding;
      const maxCenterX = window.innerWidth - halfWidth - padding;
      const minTop = padding + bubbleHeight;
      const maxTop = window.innerHeight - padding;
      centerX = Math.max(minCenterX, Math.min(maxCenterX, centerX));
      top = Math.max(minTop, Math.min(maxTop, top));
      bubble.style.left = `${centerX}px`;
      bubble.style.top = `${top}px`;
      bubble.style.transform = 'translate(-50%, -100%)';
    };

    let rafId = null;
    let revealed = false;

    const stopTracking = () => {
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      bubble._speechBubbleRaf = null;
    };

    const scheduleHideAfterReveal = () => {
      const hideAfterMs = options.hideAfterMs;
      if (typeof hideAfterMs !== 'number' || hideAfterMs <= 0) return;
      setTimeout(() => {
        if (bubble.parentElement) {
          stopTracking();
          bubble.style.opacity = '0';
          setTimeout(() => bubble.remove(), 300);
        }
      }, hideAfterMs);
    };

    const revealBubble = () => {
      if (revealed || !bubble.parentElement) return;
      revealed = true;
      positionBubble();
      bubble.style.opacity = '1';
      scheduleHideAfterReveal();
    };

    const updateLoop = () => {
      if (!bubble.parentElement) {
        stopTracking();
        return;
      }
      // Only do the layout read/write while the host modal is actually visible.
      // Hero bubbles stay attached to the DOM across gameplay, and an unconditional
      // getBoundingClientRect + style write here forced a layout pass every rAF
      // during active waves (profiled at ~2% of frame time at wave 25).
      if (modal.classList.contains('active')) {
        positionBubble();
      }
      rafId = requestAnimationFrame(updateLoop);
      bubble._speechBubbleRaf = rafId;
    };

    requestAnimationFrame(() => {
      positionBubble();
      if (revealDelayMs <= 0) {
        revealBubble();
      }
      rafId = requestAnimationFrame(updateLoop);
      bubble._speechBubbleRaf = rafId;
    });

    if (revealDelayMs > 0) {
      setTimeout(() => {
        if (!bubble.parentElement) return;
        revealBubble();
      }, revealDelayMs);
    }

    // Hero speech bubbles without hideAfterMs stay visible until removeWaveCompleteHeroGraphic
  }

  /**
   * Victory modal: fixed-edge heroes with narrow bubbles; resolves vertical overlap per column.
   * @param {{ firstRevealDelayMs?: number, staggerMs?: number, staggerStepByHeroIndex?: number[] }} [revealOptions] - Stagger bubble fades with heroes (default 0 / 500). Use staggerStepByHeroIndex when hero fade order is interleaved with peek cards.
   * @returns {{ bubbles: HTMLElement[], onResize: function }}
   */
  showVictorySpeechBubbles(modal, wraps, texts, revealOptions = {}) {
    (texts || []).forEach((text) => noteBestiarySpeech(text));
    const firstRevealDelayMs = revealOptions.firstRevealDelayMs ?? 0;
    const staggerMs = revealOptions.staggerMs ?? 500;
    const staggerStepByHeroIndex = revealOptions.staggerStepByHeroIndex;
    const tailClassByIndex = [
      'victory-bubble-tail-outer-left',
      'victory-bubble-tail-inner-left',
      'victory-bubble-tail-inner-right',
      'victory-bubble-tail-outer-right',
    ];
    const anchorXByIndex = [0.4, 0.52, 0.48, 0.6];
    const OUTER_TOP_LIFT = 30;
    const OUTER_DOWN_NUDGE = 30; /* outer bubbles (i 0 & 3) lower vs prior */
    const INNER_TOP_DROP = 28;
    const PAIR_PULL_PX = 22;
    const bubbles = texts.map((text, i) => {
      const bubble = document.createElement('div');
      bubble.className = `character-speech-bubble character-speech-bubble-hero character-speech-bubble-victory-mini ${tailClassByIndex[i] || ''}`;
      bubble.innerHTML = text;
      bubble.style.cssText = 'position: fixed; opacity: 0; transition: opacity 0.45s ease-out;';
      modal.appendChild(bubble);
      return bubble;
    });
    const padding = 10;
    const layout = () => {
      if (!wraps[0] || !wraps[0].isConnected) return;
      const vw = window.innerWidth;
      bubbles.forEach((bubble, i) => {
        const rect = wraps[i].getBoundingClientRect();
        if (rect.width < 2 && rect.height < 2) return;
        /* Row 1 mains use --victory-rise before fade; rect includes that translateY — subtract so bubbles align to final pose */
        const mainCard = wraps[i].closest?.('.victory-hero-card--main');
        let riseComp = 0;
        if (mainCard) {
          const raw = getComputedStyle(mainCard).getPropertyValue('--victory-rise').trim();
          if (raw.endsWith('px')) riseComp = parseFloat(raw) || 0;
        }
        const baseTop = rect.top - 2 - riseComp;
        let top = baseTop;
        if (i === 0 || i === 3) top = baseTop - OUTER_TOP_LIFT + OUTER_DOWN_NUDGE;
        if (i === 1 || i === 2) top = baseTop + INNER_TOP_DROP;
        if (i === 3) {
          let anchorRight = Math.min(rect.right, vw - padding) - PAIR_PULL_PX + 20;
          bubble.style.left = `${anchorRight}px`;
          bubble.style.top = `${top}px`;
          bubble.style.transform = 'translate(-100%, -100%)';
          return;
        }
        const ax = anchorXByIndex[i] ?? 0.5;
        let centerX = rect.left + rect.width * ax;
        if (i === 0) centerX += PAIR_PULL_PX;
        if (i === 1) centerX -= PAIR_PULL_PX;
        if (i === 2) centerX += PAIR_PULL_PX;
        const halfW = (bubble.offsetWidth || 200) / 2 + 2;
        centerX = Math.max(padding + halfW, Math.min(vw - padding - halfW, centerX));
        bubble.style.left = `${centerX}px`;
        bubble.style.top = `${top}px`;
        bubble.style.transform = 'translate(-50%, -100%)';
      });
      const bOuterRight = bubbles[3];
      if (bOuterRight) {
        let r3 = bOuterRight.getBoundingClientRect();
        if (r3.left < padding) {
          const curLeft = parseFloat(bOuterRight.style.left) || 0;
          bOuterRight.style.left = `${curLeft + (padding - r3.left)}px`;
        }
        r3 = bOuterRight.getBoundingClientRect();
        if (r3.right > vw - padding) {
          const curLeft = parseFloat(bOuterRight.style.left) || 0;
          bOuterRight.style.left = `${curLeft - (r3.right - (vw - padding))}px`;
        }
        r3 = bOuterRight.getBoundingClientRect();
        if (r3.left < padding) {
          const curLeft = parseFloat(bOuterRight.style.left) || 0;
          bOuterRight.style.left = `${curLeft + (padding - r3.left)}px`;
        }
      }
      bubbles.forEach((bubble) => {
        const r = bubble.getBoundingClientRect();
        if (r.top < padding) {
          const cur = parseFloat(bubble.style.top) || 0;
          bubble.style.top = `${cur + (padding - r.top)}px`;
        }
      });
    };
    const onResize = () => layout();
    window.addEventListener('resize', onResize);
    const revealTimeouts = [];
    const run = () => {
      layout();
      bubbles.forEach((b, i) => {
        const step = staggerStepByHeroIndex?.[i] ?? i;
        const tid = setTimeout(() => {
          b.style.opacity = '1';
        }, firstRevealDelayMs + step * staggerMs);
        revealTimeouts.push(tid);
      });
    };
    requestAnimationFrame(() => {
      run();
      modal._victorySpeechRevealTimeouts = revealTimeouts;
      requestAnimationFrame(() => layout());
    });
    setTimeout(() => layout(), 120);
    modal._victorySpeechCleanup = { onResize, bubbles };
    return { bubbles, onResize };
  }

  /**
   * Move upper bubble higher until vertical rects no longer overlap (same side column).
   */
  resolveVictoryBubbleColumnOverlap(bubbles, indices, gap) {
    for (let iter = 0; iter < 24; iter++) {
      let changed = false;
      const sorted = [...indices].sort((a, b) =>
        bubbles[a].getBoundingClientRect().top - bubbles[b].getBoundingClientRect().top
      );
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        const ra = bubbles[a].getBoundingClientRect();
        const rb = bubbles[b].getBoundingClientRect();
        if (ra.bottom > rb.top - gap) {
          const delta = ra.bottom - rb.top + gap;
          const cur = parseFloat(bubbles[a].style.top) || 0;
          bubbles[a].style.top = `${cur - delta}px`;
          changed = true;
        }
      }
      if (!changed) break;
    }
  }

  /**
   * If two bubbles still intersect (horizontal + vertical), nudge the upper one higher.
   */
  resolveVictoryBubbleOverlap2D(bubbles, indices, gap) {
    const minTextOverlapY = 26;
    for (let iter = 0; iter < 12; iter++) {
      let changed = false;
      for (let i = 0; i < indices.length; i++) {
        for (let j = i + 1; j < indices.length; j++) {
          const ai = indices[i];
          const bi = indices[j];
          const ra = bubbles[ai].getBoundingClientRect();
          const rb = bubbles[bi].getBoundingClientRect();
          const overlapX = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const overlapY = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (overlapX <= 0 || overlapY <= 0) continue;
          if (overlapY < minTextOverlapY) continue;
          const higher = ra.top <= rb.top ? ai : bi;
          const cur = parseFloat(bubbles[higher].style.top) || 0;
          bubbles[higher].style.top = `${cur - (overlapY + gap)}px`;
          changed = true;
        }
      }
      if (!changed) break;
    }
  }

  /**
   * Remove the hero graphic from the wave complete modal
   */
  removeWaveCompleteHeroGraphic(modal) {
    const hero = modal?.querySelector('.wave-complete-hero-graphic');
    if (hero) hero.remove();
    modal?.querySelector('.victory-hero-dock')?.remove();
    (modal?._victoryHeroFadeTimeouts || []).forEach((id) => clearTimeout(id));
    delete modal?._victoryHeroFadeTimeouts;
    (modal?._victorySpeechRevealTimeouts || []).forEach((id) => clearTimeout(id));
    delete modal?._victorySpeechRevealTimeouts;
    if (modal?._victorySpeechCleanup) {
      window.removeEventListener('resize', modal._victorySpeechCleanup.onResize);
      modal._victorySpeechCleanup.bubbles.forEach((b) => b.remove());
      delete modal._victorySpeechCleanup;
    }
    modal?.querySelectorAll('.character-speech-bubble').forEach((b) => {
      this._cancelSpeechBubbleTracking(b);
      b.remove();
    });
    this.removeBossDefeatGraphic(modal);
  }

  /**
   * Remove the boss defeat graphic (appended to body, not modal)
   */
  removeBossDefeatGraphic(modal) {
    const container = document.querySelector('.boss-defeat-graphic-container');
    if (container) container.remove();
  }

  /**
   * Add boss defeat graphic to wave group complete modal (bottom right).
   * Shows boss at full size with defeat speech bubble, then fades out after 3 seconds.
   */
  addBossDefeatGraphic(modal, completedWaveGroupNumber) {
    const bossPatternSpeech = getBossPatternForSpeech(completedWaveGroupNumber);
    const bossPattern = getBossPatternForWaveGroup(completedWaveGroupNumber);
    if (!bossPatternSpeech || !bossPattern) return;

    const bossName = bossPattern.name || 'Unknown';
    const bossTitle = bossPattern.title || '';
    const speechBubbles = bossPatternSpeech.speechBubbles || [];
    const defeatSpeech = (speechBubbles[1] ?? speechBubbles[0] ?? '[Defeat placeholder]');
    const defeatedGroup = Math.max(1, completedWaveGroupNumber);
    noteBestiarySpeech(defeatSpeech);
    noteBestiaryGroupCompleted(defeatedGroup);
    const portraitGroup = Math.min(defeatedGroup, Math.max(1, Math.floor(Number(CONFIG.FINAL_WAVE_GROUP)) || 22));
    this.gameState?.renderer?.ensureBossSpriteForGroup?.(defeatedGroup);
    const imagePath = `assets/images/creatures/group${portraitGroup}.png`;
    const fallbackPath = 'assets/images/creatures/group1.png';

    const container = document.createElement('div');
    container.className = 'boss-defeat-graphic-container';
    container.style.cssText = 'position: fixed; bottom: 20px; right: 20px; z-index: 100000; display: flex; flex-direction: column; align-items: flex-end; opacity: 0; transition: opacity 0.4s ease-in-out; pointer-events: none; transform: translateY(150px);';

    const imgWrapper = document.createElement('div');
    imgWrapper.className = 'boss-defeat-image-wrapper';
    imgWrapper.style.cssText = 'position: relative;';

    const bubble = document.createElement('div');
    bubble.className = 'character-speech-bubble character-speech-bubble-boss boss-defeat-speech-bubble';
    bubble.innerHTML = defeatSpeech;
    imgWrapper.appendChild(bubble);
    const img = document.createElement('img');
    img.src = imagePath;
    img.alt = '';
    img.onerror = function () { this.onerror = null; this.src = fallbackPath; };
    img.style.cssText = 'width: 100%; height: auto; image-rendering: pixelated; display: block; object-fit: contain; object-position: bottom right; transform: scaleX(-1);';
    imgWrapper.appendChild(img);

    const pill = document.createElement('div');
    pill.className = 'boss-defeat-pill';
    const nameEl = document.createElement('div');
    nameEl.className = 'boss-defeat-pill-name';
    nameEl.textContent = bossName.toUpperCase();
    pill.appendChild(nameEl);
    if (bossTitle) {
      const titleEl = document.createElement('div');
      titleEl.className = 'boss-defeat-pill-title';
      titleEl.textContent = bossTitle;
      pill.appendChild(titleEl);
    }
    imgWrapper.appendChild(pill);

    container.appendChild(imgWrapper);

    // Append to body so it's not clipped by modal overlay (which can have overflow/stacking issues)
    document.body.appendChild(container);

    requestAnimationFrame(() => {
      container.style.opacity = '1';
    });

    const TOTAL_MS = BOSS_DEFEAT_TOTAL_MS; // entire boss display duration
    const startTime = performance.now();
    let rafId = null;

    const runDeathAnimation = (now) => {
      if (!container.parentElement) {
        if (rafId) cancelAnimationFrame(rafId);
        return;
      }
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / TOTAL_MS, 1);

      // Ease-in: start slow, accelerate toward end (cubic: progress³)
      const eased = progress * progress * progress;

      // Gradual intensity: gentler curve, starts very subtle
      const intensity = eased;
      const maxJitter = 1 + intensity * 12; // 1px → 13px (much more gradual)
      const jitterX = (Math.random() - 0.5) * 2 * maxJitter;
      const jitterY = (Math.random() - 0.5) * 2 * maxJitter;
      const jitterRotate = (Math.random() - 0.5) * intensity * 3; // subtle rotation

      // Shrink and fade: slow at start, faster and faster toward end
      const scale = 1 - eased;
      const opacity = 1 - eased;

      // Shimmer: subtle brightness flicker
      const shimmer = 0.85 + Math.random() * 0.3;

      // Graphic (including bubble) shifted up 100px; bubble fades with graphic
      imgWrapper.style.transform = `translate(${jitterX}px, ${jitterY - 100}px) rotate(${jitterRotate}deg) scale(${scale})`;
      imgWrapper.style.opacity = String(opacity);
      img.style.filter = `brightness(${shimmer})`;

      container.style.transition = 'none';

      if (progress < 1) {
        rafId = requestAnimationFrame(runDeathAnimation);
      } else {
        if (container.parentElement) container.remove();
      }
    };

    rafId = requestAnimationFrame(runDeathAnimation);
  }

  /**
   * @param {HTMLElement} bubble
   */
  _cancelSpeechBubbleTracking(bubble) {
    if (!bubble) return;
    if (bubble._speechBubbleRaf != null) {
      cancelAnimationFrame(bubble._speechBubbleRaf);
      bubble._speechBubbleRaf = null;
    }
  }

  /**
   * Remove only the hero speech bubble(s), not the hero graphic
   */
  removeHeroSpeechBubbleOnly(modal) {
    this._heroMorphSpeechToken = (this._heroMorphSpeechToken || 0) + 1;
    modal?.querySelectorAll('.character-speech-bubble').forEach((b) => {
      this._cancelSpeechBubbleTracking(b);
      b.remove();
    });
  }

  /**
   * Fade out hero speech bubble, then run callback. Used for within-group Continue transition.
   */
  fadeOutHeroSpeechBubbleAndContinue(modal, callback, bubbleCleanupDelayMs = 280) {
    const bubbles = modal?.querySelectorAll('.character-speech-bubble') || [];
    bubbles.forEach(b => {
      b.style.transition = 'opacity 0.25s ease-out';
      b.style.opacity = '0';
    });
    setTimeout(() => {
      this.removeHeroSpeechBubbleOnly(modal);
      if (callback) callback();
    }, bubbleCleanupDelayMs);
  }

  /**
   * Add speech bubble only (hero graphic already present). Used when transitioning within group.
   * @param {number} delayMs - Delay before fade-in
   */
  addHeroSpeechBubbleOnly(modal, waveGroup, waveInGroup, speechContext, delayMs = 350) {
    const heroImg = modal?.querySelector('.wave-complete-hero-graphic img');
    if (!heroImg) return;
    const heroPattern = getHeroPatternForWaveGroup(waveGroup) || { name: 'Hero', title: '' };
    const speechBubbles = heroPattern.speechBubbles || [];
    const maxIndex = Math.max(0, speechBubbles.length - 1);
    const waveIndex = Math.max(0, Math.min((waveInGroup || 1) - 1, maxIndex));
    const waveSpeech = speechBubbles[waveIndex];
    const speechText = (waveSpeech && typeof waveSpeech === 'object') ? (waveSpeech[speechContext] || '') : '';
    if (!speechText) return;
    setTimeout(() => {
      this.showCharacterSpeechBubble(modal, heroImg, speechText, 'hero');
    }, delayMs);
  }

  /**
   * Add hero graphic to modal (bottom left). Used for both placement phase and wave complete.
   * @param {HTMLElement} modal - The modal overlay element
   * @param {number} waveGroup - Wave group (1-indexed)
   * @param {number} waveInGroup - Wave number within group (1-5)
   * @param {'placement'|'complete'} speechContext - Which speech text to show ('placement' or 'complete')
   */
  addHeroGraphic(modal, waveGroup, waveInGroup, speechContext) {
    this.removeWaveCompleteHeroGraphic(modal);
    const portraitGroup = getHeroPortraitSpriteGroup(waveGroup);
    const heroPattern = getHeroPatternForWaveGroup(waveGroup) || { name: 'Hero', title: '' };
    const heroSrc = `assets/images/creatures/hero${portraitGroup}.png?v=6`;
    const heroName = heroPattern.name || 'Hero';
    const heroTitle = heroPattern.title || '';

    const wrapper = document.createElement('div');
    wrapper.className = 'wave-complete-hero-graphic';
    wrapper.dataset.heroGroup = String(portraitGroup);
    wrapper.dataset.heroWaveGroup = String(Math.max(1, waveGroup || 1));
    this._applyHeroPortraitLayoutClasses(wrapper, portraitGroup);
    wrapper.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.src = heroSrc;
    img.alt = '';
    img.onerror = () => { img.src = 'assets/images/creatures/hero1.png?v=6'; };
    wrapper.appendChild(img);

    const pill = document.createElement('div');
    pill.className = 'wave-complete-hero-pill';
    const nameEl = document.createElement('div');
    nameEl.className = 'wave-complete-hero-pill-name';
    nameEl.textContent = heroName.toUpperCase();
    pill.appendChild(nameEl);
    if (heroTitle) {
      const titleEl = document.createElement('div');
      titleEl.className = 'wave-complete-hero-pill-title';
      titleEl.textContent = heroTitle;
      pill.appendChild(titleEl);
    }
    wrapper.appendChild(pill);

    modal.appendChild(wrapper);
    requestAnimationFrame(() => {
      wrapper.classList.add('shifted-in');
    });
    setTimeout(() => {
      if (img.parentElement) img.classList.add('pulsing');
    }, 450);

    // Speech bubble: placement vs complete text, fade in after 500ms, disappear after 5 seconds
    const speechBubbles = heroPattern.speechBubbles || [];
    const maxIndex = Math.max(0, speechBubbles.length - 1);
    const waveIndex = Math.max(0, Math.min((waveInGroup || 1) - 1, maxIndex));
    const waveSpeech = speechBubbles[waveIndex];
    const speechText = (waveSpeech && typeof waveSpeech === 'object') ? (waveSpeech[speechContext] || '') : '';
    if (speechText) {
      this.showCharacterSpeechBubble(modal, img, speechText, 'hero');
    }
  }

  /**
   * Add hero graphic to wave complete modal (uses 'complete' speech).
   */
  addWaveCompleteHeroGraphic(modal, completedWaveGroup, completedWaveInGroup) {
    this.addHeroGraphic(modal, completedWaveGroup, completedWaveInGroup, 'complete');
  }

  /**
   * The green total-earned banner collects the same way as the Collect button.
   * @param {HTMLElement|null} section
   * @param {() => void} onCollect
   */
  _armTotalEarnedCollect(section, onCollect) {
    if (!section || typeof onCollect !== 'function') return;
    section.classList.add('wave-complete-total-earned--clickable');
    section.setAttribute('role', 'button');
    section.tabIndex = 0;
    section.setAttribute('aria-label', 'Collect');
    const run = (event) => {
      if (event?.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
      if (event?.type === 'keydown') event.preventDefault();
      onCollect();
    };
    section.addEventListener('click', run);
    section.addEventListener('keydown', run);
  }

  /**
   * Show wave complete modal
   */
  showWaveCompleteModal() {
    const modal = document.getElementById('waveCompleteModal');
    const statsDiv = document.getElementById('waveStats');
    const modalFrameContent = modal?.querySelector('.modal-frame-content');
    
    if (modal && modalFrameContent) {
      delete modal._waveRewardsCollected;
      // Use level up modal structure - remove frames and backgrounds
      modal.classList.add('active');
      modal.classList.add('upgrade-token-mask');
      playModalEnterAnimation(modal);
      modal.style.pointerEvents = 'auto';
      
      const modalInner = modal.querySelector('.modal');
      if (modalInner) {
        modalInner.style.pointerEvents = 'auto';
        modalInner.classList.add('modal-upgrade-token');
        modalInner.classList.add('modal-no-frame'); // Remove frames and backgrounds
        // Remove old wave modal classes
        modalInner.classList.remove('wave-complete-modal', 'boss-wave-modal');
      }
      
      // Remove wave-group-complete class for regular wave completion
      modal.classList.remove('wave-group-complete');
      
      // Remove h2 title if it exists
      const modalTitle = modal.querySelector('h2');
      if (modalTitle) {
        modalTitle.remove();
      }
      
      // Remove any existing header container to prevent duplicates
      const existingHeaderContainer = modal.querySelector('.wave-complete-header-container');
      if (existingHeaderContainer) {
        existingHeaderContainer.remove();
      }
      
      // Remove any placement phase header elements (boss header label, placement header container)
      // Check both modal and modal overlay for these elements
      const placementBossHeaderLabel = modal.querySelector('.placement-boss-header-label');
      if (placementBossHeaderLabel) {
        placementBossHeaderLabel.remove();
      }
      const placementHeaderContainer = modal.querySelector('.placement-header-container');
      if (placementHeaderContainer) {
        placementHeaderContainer.remove();
      }
      // Also check the modal overlay parent
      const modalOverlay = modal.closest('.modal-overlay');
      if (modalOverlay) {
        const overlayBossLabel = modalOverlay.querySelector('.placement-boss-header-label');
        if (overlayBossLabel) {
          overlayBossLabel.remove();
        }
        const overlayHeaderContainer = modalOverlay.querySelector('.placement-header-container');
        if (overlayHeaderContainer) {
          overlayHeaderContainer.remove();
        }
      }
      
      // Get completed wave group and wave in group (wave number was already incremented in completeWave())
      // waveInGroup was also incremented, so we need to get the previous values
      const completedWaveGroup = this.currentWaveGroup || 1;
      const completedWaveInGroup = Math.max(1, (this.waveInGroup || 2) - 1);
      
      // Create header container with header-bg-blue.png (no animation)
      const headerContainer = document.createElement('div');
      headerContainer.className = 'wave-complete-header-container';
      headerContainer.style.cssText = 'position: relative; display: flex; justify-content: center; align-items: center; width: 100%;';
      
      const headerImage = document.createElement('img');
      headerImage.src = 'assets/images/ui/header-bg-blue.png';
      headerImage.style.cssText = 'width: 800px; height: auto; image-rendering: crisp-edges; position: relative; z-index: 1;';
      headerContainer.appendChild(headerImage);
      
      // Add "Wave [x-y] Complete!" text overlay
      const headerText = document.createElement('div');
      headerText.textContent = `Wave ${completedWaveGroup}-${completedWaveInGroup} Complete!`;
      headerText.style.cssText = 'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 2; color: #FFFFFF; font-size: 32px; font-weight: bold; font-family: "Exo 2", sans-serif; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8); pointer-events: none; white-space: nowrap;';
      headerContainer.appendChild(headerText);

      attachStarRatingToHeader(headerContainer, getLastStarResult(this.gameState), { animate: true });
      
      // Insert header at the beginning of modal content
      modalFrameContent.insertBefore(headerContainer, modalFrameContent.firstChild);
      
      // Get data for stats
      const townBonus = applyCurrencyGainBonuses(
        Math.max(0, Math.round(this.gameState.wave.townBonusAward || 0)),
        this.gameState,
      );
      const townNoSpreadBonus = applyCurrencyGainBonuses(
        Math.max(0, Math.round(this.gameState.wave.townNoSpreadBonusAward || 0)),
        this.gameState,
      );
      const perfectBonus = applyCurrencyGainBonuses(
        Math.max(0, Math.round(this.gameState.wave.perfectBonusAward || 0)),
        this.gameState,
      );
      const totalExtinguished = Math.max(
        this.gameState.fireSystem?.getTotalFiresExtinguishedThisWave() || 0,
        Math.max(0, Math.floor(Number(this.gameState.wave?.firesExtinguishedCount)) || 0),
      );
      const vortexPersonalBestBonus = getVortexPersonalBestBonusCurrency(this.gameState);
      const totalEarned = townBonus + townNoSpreadBonus + perfectBonus + vortexPersonalBestBonus;
      
      // Create stats container
      const statsContainer = document.createElement('div');
      statsContainer.style.cssText = 'display: flex; flex-direction: column; align-items: center; gap: 0; width: 100%; margin-top: 16px;';
      
      // Create two stat items container
      const statItemsContainer = document.createElement('div');
      statItemsContainer.style.cssText = 'display: flex; flex-direction: column; align-items: center; gap: 0; width: 100%;';
      
      // First stat item: Fires Extinguished
      const firesStatItem = document.createElement('div');
      firesStatItem.style.cssText = 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 100%; max-width: 270px;';
      
      // Circular frame with icon
      const firesFrame = document.createElement('div');
      firesFrame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; background-image: url(assets/images/ui/frame-round-blue.png); background-size: 100% 100%; background-position: center; background-repeat: no-repeat; display: flex; align-items: center; justify-content: center;';
      
      const firesIcon = document.createElement('img');
      firesIcon.src = 'assets/images/misc/fires_extinguished.png';
      firesIcon.style.cssText = 'width: 64px; height: auto; image-rendering: crisp-edges;';
      firesFrame.appendChild(firesIcon);
      firesStatItem.appendChild(firesFrame);
      
      // Text content container (relative so PB celebration can sit top-right)
      const firesTextContainer = document.createElement('div');
      firesTextContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1; position: relative;';
      
      const showFiresHighScore = !!this.gameState.wave?.firesExtinguishedHighScoreBanner;
      const firesNumberWrap = document.createElement('div');
      firesNumberWrap.style.cssText = 'position: relative; display: inline-block; align-self: flex-start; margin-bottom: 5px;';
      const firesNumber = document.createElement('div');
      fillFiresExtinguishedCountEl(firesNumber, this.gameState, totalExtinguished);
      firesNumberWrap.appendChild(firesNumber);
      if (showFiresHighScore) {
        const hs = document.createElement('div');
        hs.className = 'wave-complete-stat-celebrate wave-complete-high-score';
        hs.innerHTML = 'new high<br>score!';
        firesFrame.appendChild(hs);
      }
      firesTextContainer.appendChild(firesNumberWrap);
      
      // Label in white (wrapped to two lines)
      const firesLabel = document.createElement('div');
      firesLabel.innerHTML = 'FIRES<br>EXTINGUISHED';
      firesLabel.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
      firesTextContainer.appendChild(firesLabel);

      appendExtinguishedPersonalBestLine(
        firesTextContainer,
        this.gameState.wave?.firesExtinguishedSubtext,
        showFiresHighScore
      );
      
      firesStatItem.appendChild(firesTextContainer);
      
      statItemsContainer.appendChild(firesStatItem);

      statItemsContainer.appendChild(
        createVortexesExtinguishedStatItem(this.gameState, {
          itemCss:
            'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 100%; max-width: 270px;',
        })
      );
      
      // Next: Ancient grove protection bonus
      const townStatItem = document.createElement('div');
      townStatItem.style.cssText = 'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 100%; max-width: 270px;';
      
      // Circular frame with icon
      const townFrame = document.createElement('div');
      townFrame.style.cssText = 'position: relative; width: 120px; height: 120px; flex-shrink: 0; background-image: url(assets/images/ui/frame-round-blue.png); background-size: 100% 100%; background-position: center; background-repeat: no-repeat; display: flex; align-items: center; justify-content: center;';
      
      const townIcon = document.createElement('img');
      townIcon.src = 'assets/images/items/town.png';
      townIcon.style.cssText = 'width: 64px; height: auto; image-rendering: crisp-edges;';
      townFrame.appendChild(townIcon);
      townStatItem.appendChild(townFrame);
      
      // Text content container
      const townTextContainer = document.createElement('div');
      townTextContainer.style.cssText = 'display: flex; flex-direction: column; gap: 2px; flex: 1;';

      appendCurrencyAmountWithOptionalNoDamageBonus(
        townTextContainer,
        townBonus,
        townNoSpreadBonus,
        'No fire spread bonus!',
        {
          baseTooltip: groveProtectionRewardTooltip(this.gameState),
          bonusTooltip: noFireSpreadRewardTooltip(this.gameState),
        },
      );
      
      // Label in white (wrapped to two lines)
      const townLabel = document.createElement('div');
      townLabel.innerHTML = 'ANCIENT GROVE<br>PROTECTION BONUS';
      townLabel.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1.2;';
      townTextContainer.appendChild(townLabel);
      
      townStatItem.appendChild(townTextContainer);
      
      statItemsContainer.appendChild(townStatItem);

      const perfectStatItem = createPerfectWaveBonusStatItem(perfectBonus, {
        itemCss:
          'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 100%; max-width: 270px;',
        tooltipHtml: perfectWaveRewardTooltip(this.gameState),
      });
      if (perfectStatItem) statItemsContainer.appendChild(perfectStatItem);

      if (areHexalonSamplesUnlocked(this.gameState)) {
        statItemsContainer.appendChild(
          createWaveHexalonSampleStatus(!!this.gameState.wave?.hexalonSampleCollectedThisWave, {
            itemCss:
              'display: flex; flex-direction: row; align-items: center; gap: 16px; width: 100%; max-width: 270px;',
          }),
        );
      }
      
      statsContainer.appendChild(statItemsContainer);
      
      // Total earned section at bottom
      // Aspect ratio: 721px width / 337px height ≈ 2.14:1
      const totalEarnedSection = document.createElement('div');
      totalEarnedSection.className = 'wave-complete-total-earned';
      totalEarnedSection.style.cssText = 'position: relative; width: 100%; max-width: 365px;';
      
      // Background image - maintain aspect ratio (721:337)
      const totalEarnedBg = document.createElement('div');
      totalEarnedBg.style.cssText = 'position: relative; width: 100%; padding: 0; box-sizing: border-box; background-image: url(assets/images/ui/total_earned.png); background-size: contain; background-position: center; background-repeat: no-repeat; display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 12px; aspect-ratio: 721 / 337;';
      
      // Money icon
      const totalEarnedIcon = document.createElement('img');
      totalEarnedIcon.src = 'assets/images/misc/total_earned.png';
      totalEarnedIcon.style.cssText = 'width: 75px; height: auto; image-rendering: crisp-edges; flex-shrink: 0;';
      totalEarnedBg.appendChild(totalEarnedIcon);
      
      // Text content container
      const totalTextContainer = document.createElement('div');
      totalTextContainer.style.cssText = 'display: flex; flex-direction: column; align-items: flex-start; gap: 0;';
      
      // "TOTAL EARNED" label in white
      const totalLabel = document.createElement('div');
      totalLabel.textContent = 'TOTAL EARNED';
      totalLabel.style.cssText = 'color: #FFFFFF; font-size: 14px; font-weight: normal; font-family: "Exo 2", sans-serif; text-transform: uppercase; line-height: 1;';
      totalTextContainer.appendChild(totalLabel);
      
      // Amount in bright green
      const totalAmount = document.createElement('div');
      totalAmount.textContent = `$${totalEarned}`;
      stampModalCurrencyFigure(totalAmount, 42);
      attachCurrencyRewardTooltip(totalAmount, totalEarnedRewardTooltip([
        { label: 'Grove protection', amount: townBonus },
        { label: 'No fire spread', amount: townNoSpreadBonus },
        { label: 'Perfect wave', amount: perfectBonus },
        { label: 'Vortex personal best', amount: vortexPersonalBestBonus },
      ]));
      totalTextContainer.appendChild(totalAmount);
      
      totalEarnedBg.appendChild(totalTextContainer);
      
      totalEarnedSection.appendChild(totalEarnedBg);
      statsContainer.appendChild(totalEarnedSection);
      
      // Setup continue button and append to stats container BEFORE updating statsDiv
      let continueBtn = document.getElementById('continueBtn');
      if (continueBtn) {
        if (continueBtn.parentElement) {
          continueBtn.parentElement.removeChild(continueBtn);
        }
      } else {
        continueBtn = document.createElement('button');
        continueBtn.id = 'continueBtn';
      }
      continueBtn.textContent = 'Collect';
      continueBtn.className = 'choice-btn cta-button';
      continueBtn.style.width = 'auto';
      continueBtn.style.minWidth = 'auto';
      continueBtn.style.maxWidth = 'none';
      continueBtn.style.margin = '16px auto 0 auto';
      continueBtn.style.display = 'block';
      continueBtn.style.visibility = 'visible';
      continueBtn.disabled = false;
      continueBtn.onclick = null;
      const collectWaveRewards = () => {
        if (modal._waveRewardsCollected) return;
        modal._waveRewardsCollected = true;
        continueBtn.disabled = true;
        totalEarnedSection.setAttribute('aria-disabled', 'true');
        if (this.gameState.wave) {
          delete this.gameState.wave.firesExtinguishedHighScoreBanner;
          delete this.gameState.wave.firesExtinguishedSubtext;
          delete this.gameState.wave.vortexesExtinguishedHighScoreBanner;
          delete this.gameState.wave.vortexesExtinguishedSubtext;
        }
        this.applyPendingTownBonus();
        if (window.updateUI) window.updateUI();
        requestAnimationFrame(() => {
          if (totalAmount && totalAmount.offsetParent !== null) {
            createModalFloatingText(totalAmount, `$${totalEarned}`, '#00FF88', 63, 1.6875, 40, -45);
          }
        });
        setTimeout(() => {
          continueBtn.disabled = false;
          this.fadeOutHeroSpeechBubbleAndContinue(modal, () => {
            this.proceedAfterWaveCompleteModal(modal, () => {
              this.startNextWave({ deferNextUI: true });
            });
          }, 60);
        }, WAVE_COLLECT_MODAL_DISMISS_MS);
      };
      continueBtn.onclick = collectWaveRewards;
      this._armTotalEarnedCollect(totalEarnedSection, collectWaveRewards);
      statsContainer.appendChild(continueBtn);
      
      // Update stats div AFTER button is added to container
      if (statsDiv) {
        statsDiv.innerHTML = '';
        statsDiv.appendChild(statsContainer);
      }
      
      modal.classList.add('active');
      playModalEnterAnimation(modal);

      this.addWaveCompleteHeroGraphic(modal, completedWaveGroup, completedWaveInGroup);
    }
  }

  /**
   * Show scenario complete modal
   */
  showScenarioCompleteModal() {
    this.gameState.runStats?.recordScenarioCompleted?.();
    const modal = document.getElementById('waveCompleteModal');
    const statsDiv = document.getElementById('waveStats');
    const modalTitle = modal?.querySelector('h2');
    
    if (modal && statsDiv) {
      if (modalTitle) {
        modalTitle.textContent = 'Scenario Complete!';
      }
      
      const townBonusBase = Math.max(0, Math.round(this.gameState.wave.townBonusAward || 0))
        + Math.max(0, Math.round(this.gameState.wave.townNoSpreadBonusAward || 0))
        + Math.max(0, Math.round(this.gameState.wave.perfectBonusAward || 0))
        + Math.max(0, Math.round(this.gameState.wave.vortexPersonalBestBonusAward || 0));
      const totalCurrencyEarned = applyCurrencyGainBonuses(townBonusBase, this.gameState);
      const firesExtinguished = this.gameState.fireSystem?.getFiresExtinguishedThisWave() || {};
      const totalExtinguished = this.gameState.fireSystem?.getTotalFiresExtinguishedThisWave() || 0;
      
      // Build fires extinguished breakdown
      let firesBreakdown = '';
      if (totalExtinguished > 0) {
        firesBreakdown = '<p style="margin: 0; display: flex; align-items: center; gap: 6px;"><img src="assets/images/misc/fires_extinguished.png" style="width: 30px; height: auto; image-rendering: crisp-edges;" /> Fires extinguished:</p><ul style="margin: 0; padding-left: 20px; font-size: 12px;">';
        
        const fireTypes = [
          { key: 'cinder', name: 'Cinder', emoji: '🟡' },
          { key: 'flame', name: 'Flame', emoji: '🟠' },
          { key: 'blaze', name: 'Blaze', emoji: '🔴' },
          { key: 'firestorm', name: 'Firestorm', emoji: '🟣' },
          { key: 'inferno', name: 'Inferno', emoji: '⚫' },
          { key: 'cataclysm', name: 'Cataclysm', emoji: '💀' },
          { key: 'blackfyre', name: 'Blackfyre', emoji: '🖤' }
        ];
        
        fireTypes.forEach(fireType => {
          const count = firesExtinguished[fireType.key] || 0;
          if (count > 0) {
            firesBreakdown += `<li style="text-shadow: 0.5px 0.5px 1px rgba(0, 0, 0, 0.25), -0.5px -0.5px 1px rgba(0, 0, 0, 0.25), 0.5px -0.5px 1px rgba(0, 0, 0, 0.25), -0.5px 0.5px 1px rgba(0, 0, 0, 0.25);">${fireType.emoji} ${fireType.name}: ${count}</li>`;
          }
        });
        
        firesBreakdown += '</ul>';
      }
      
      // Scenarios are not ranked on the global boards

      statsDiv.innerHTML = `
        <p style="text-shadow: 0.5px 0.5px 1px rgba(0, 0, 0, 0.25), -0.5px -0.5px 1px rgba(0, 0, 0, 0.25), 0.5px -0.5px 1px rgba(0, 0, 0, 0.25), -0.5px 0.5px 1px rgba(0, 0, 0, 0.25);"><strong>Scenario Complete!</strong></p>
        <p style="display: flex; align-items: center; gap: 6px; text-shadow: 0.5px 0.5px 1px rgba(0, 0, 0, 0.25), -0.5px -0.5px 1px rgba(0, 0, 0, 0.25), 0.5px -0.5px 1px rgba(0, 0, 0, 0.25), -0.5px 0.5px 1px rgba(0, 0, 0, 0.25);"><img src="assets/images/misc/currency.png" style="width: 30px; height: auto; image-rendering: crisp-edges;" /> Currency earned: <span class="scenario-currency-earned" style="color: #00FF88;">$${totalCurrencyEarned}</span></p>
        ${firesBreakdown}
        <p style="margin-top: 12px; color: #00FF88; font-weight: bold; text-shadow: 0.5px 0.5px 1px rgba(0, 0, 0, 0.25), -0.5px -0.5px 1px rgba(0, 0, 0, 0.25), 0.5px -0.5px 1px rgba(0, 0, 0, 0.25), -0.5px 0.5px 1px rgba(0, 0, 0, 0.25);">Great job! The scenario has been completed.</p>
      `;
      
      attachCurrencyRewardTooltip(
        statsDiv.querySelector('.scenario-currency-earned'),
        scenarioCurrencyRewardTooltip(this.gameState),
      );

      modal.classList.add('active');
      playModalEnterAnimation(modal);

      const continueBtn = document.getElementById('continueBtn');
      if (continueBtn) {
        continueBtn.textContent = 'Collect';
        continueBtn.onclick = () => {
          this.applyPendingTownBonus();
          if (window.updateUI) window.updateUI();
          // Always drain hero/speech/timeout state before dismissing the modal.
          // Without this, any speech bubbles + their `window` resize listener
          // attached during an earlier wave-complete flow would be orphaned because
          // closing this modal via `.classList.remove('active')` does not by itself
          // tear down those decorations. `removeWaveCompleteHeroGraphic` is
          // idempotent / no-op when nothing is attached, so it's safe to always call.
          this.removeWaveCompleteHeroGraphic(modal);
          closeModalOverlay(modal, { extraRemove: ['upgrade-token-mask'] });
        };
      }
    }
  }

  /**
   * Register callbacks
   * @param {string} event - Event name
   * @param {Function} callback - Callback function
   */
  on(event, callback) {
    this.callbacks[event] = callback;
  }

  /**
   * Get wave statistics
   * @returns {Object} Wave stats
   */
  getStats() {
    return {
      number: this.gameState.wave.number,
      timeRemaining: this.gameState.wave.timeRemaining,
      isActive: this.gameState.wave.isActive,
      currentWaveGroup: this.currentWaveGroup,
      waveInGroup: this.waveInGroup,
      wavesPerGroup: this.wavesPerGroup,
    };
  }
}

