// Main Entry Point - Initializes and starts the game

import { CONFIG, getWaveExtinguishPar, getFireTypeConfig, getSuppressionBombCost, getSuppressionBombTotalUses, getSuppressionBombMaxLevel, clampSuppressionBombLevel, normalizePurchasedSuppressionBombs, getEffectiveSuppressionBombPower, getShieldCost, getShieldHealth, getShieldItemSpriteFilename, clampShieldLevel, getSuppressionBundleItemSpritePath, getLevelThreshold, getLevelTierSpritePath, getTowerUnlockStatus, getPlayerLevel, getTowerPower, getPulsingPower, getPulsingAttackInterval, getRainPower, getBomberPower, getBomberAttackInterval, getPowerUpMultiplier, getTowerRange, getSpreadTowerRange, getRainRange, addPlayerScore, getPowerUpGraphicFilename, getPermanentPowerUpShopPurchaseCost, getPermanentPowerUpShopCostIncrease, getPowerUpShopPurchases, getMovementTokenShopCost, getPartsVoucherShopCost, getUpgradePlanShopCost, getTownUpgradeShopCost, getTowerRepairShopCost, getTowerSellbackShopCost, getEscalatingShopBulkCost, getShieldShopCost, getSuppressionBombShopCost, getEmpShopCost, getHexelixirShopCost, getSuppressionBundleShopCost, pickRandomSuppressionBundleLevel, getShieldPurchasesForLevel, getSuppressionBombPurchasesForLevel, getEmpPurchasesForRun, getHexelixirPurchasesForRun, getTimepiecePurchasesForRun, getTimepieceShopCost, getTotalSuppressionBombUnitsPurchased, getTowerShopCost, getTowerPurchasesForType, getTowerBaseShopCost, getArtifactById, isTowerRepairShopUnlocked, getWaveGroupName, formatActiveWaveTimerText, formatClockMinutesSeconds, formatWaveGroupSlotDisplay, formatPowerUpStackEffectSummary, getPermanentPowerUpDescription, getTempPowerUpDescription, resolveWaterTankTypeIdFromPoolRow, getWeightedRewardPoolEntryWeight, isWaterTankTypeAvailable, getSentinelTurretSizeMultiplier, getPerimeterTurretSizeMultiplier, getPerimeterTurretOffsetPx, getChargeTurretHeightMultiplier, getChargeTurretAspectRatio, getChargeTurretOffsetPx, getHealthBarFillColor, applyCurrencyGainBonuses, formatWaterDamageRate, getTowerSuperchargedAttrs, getTowerReachedSuperchargeLevelAttrs, canTowerBeUpgraded, canAffordAnyTowerUpgrade, getHeroBlessingVisualTargets, isItemHeroBlessedVisually, getHeroBlessingEnhancementTooltipHtmlForItem } from './config.js';
import { filterWeightedRewardPool } from './utils/rewardPoolUnlocks.js';
import { setAttrIfChanged, setHiddenIfChanged, setTextIfChanged } from './utils/domWrite.js';
import {
  showConfirmModal,
  showRenameModal,
  createModalFloatingText,
  floatCurrencySpend,
  closeModalOverlay,
  crossfadeModalOverlays,
  openModalOverlay,
  playModalEnterAnimation,
  STORY_PANEL_FADE_IN_MS,
  STORY_PANEL_FADE_OUT_MS,
  prefersReducedModalMotion,
  MODAL_TRANSITION_MS,
} from './utils/modal.js';
import { tutorialPointerArrowOuterHtml } from './utils/tutorialPointerArrow.js';
import { SCENARIOS, getAllScenarioNames, getScenarioByName } from './scenarios.js';
import { TUTORIAL_CONFIG, TUTORIAL_STEPS, TUTORIAL_LIGHTNING_HEX, TUTORIAL_TOWER_PLACEMENT_HEX, TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX, TUTORIAL_STEP9_MOVE_TO_HEX, TUTORIAL_STEP9_PLACEMENT_HEX, TUTORIAL_FIRE_SPAWNER_HEX, TUTORIAL_STEP9_DIRECTION_TOWARD_SPAWNER, TUTORIAL_STEP13_PATH_HEX, TUTORIAL_STEP13_DIRECTION_ALONG_PATH, TUTORIAL_STEP13_SPAWNER_ADJACENT_HEXES, TUTORIAL_STEP13_RIGHT_EDGE_HEXES, TUTORIAL_WATER_TANK_HEX, TUTORIAL_STEP26_DIRECTION_TOWARD_WATER_TANK, TUTORIAL_STEP27_SPAWNER_RING_FIRE_HEXES, TUTORIAL_GROVE_PATH_FIRE_HEX, TUTORIAL_GROVE_FIRE_HEX, TUTORIAL_GROVE_HEX, TUTORIAL_GROVE_LEFT_HEX, TUTORIAL_GROVE_JET_DIRECTION, TUTORIAL_BOMB_CLUSTER_CENTER, TUTORIAL_BOMB_PLACEMENT_HEX, TUTORIAL_BOMB_GIFT_HEX, TUTORIAL_BOMB_FIRE_HEXES, TUTORIAL_BOMB_FIRE_HEXES_IN_BLAST, getTutorialStep, formatTutorialSpeechHtml } from './tutorial.js';
import { GridSystem } from './systems/gridSystem.js';
import { FireSystem } from './systems/fireSystem.js';
import { PathSystem } from './systems/pathSystem.js';
import { TowerSystem } from './systems/towerSystem.js';
import { WaveSystem } from './systems/waveSystem.js';
import {
  emptyGroupFeatStreakLog,
  emptyGroupFeatStreaks,
  GROUP_FEAT_IDS,
  GROUP_FEAT_LABELS,
  getGroupFeatSpriteUrl,
  getHunterMinFloodsForWaveGroup,
  groupFeatAwardCollectionTooltipHtml,
  hasAnyGroupFeatAwardsThisRun,
  hasGroupFeatAwardBeenEarnedThisRun,
} from './systems/groupFeatSystem.js';
import {
  normalizeMaxFiresExtinguishedByWave,
  normalizeMaxVortexesExtinguishedByWave,
  wirePlacementNewMapItemTooltips,
} from './systems/waveGroupStatsBuilder.js';
import { ProgressionSystem } from './systems/progressionSystem.js';
import { SuppressionBombSystem } from './systems/suppressionBombSystem.js';
import { EmpSystem } from './systems/empSystem.js';
import { HexelixirSystem } from './systems/hexelixirSystem.js';
import { ShieldSystem } from './systems/shieldSystem.js';
import { WaterTankSystem } from './systems/waterTankSystem.js';
import { TempPowerUpItemSystem } from './systems/tempPowerUpItemSystem.js';
import { MysteryItemSystem } from './systems/mysteryItemSystem.js';
import { CurrencyItemSystem } from './systems/currencyItemSystem.js';
import { FireSpawnerSystem } from './systems/fireSpawnerSystem.js';
import { DigSiteSystem } from './systems/digSiteSystem.js';
import { BurningVaultSystem } from './systems/burningVaultSystem.js';
import { DungeonEntranceSystem } from './systems/dungeonEntranceSystem.js';
import { forceCloseDungeonRewardOverlay } from './utils/dungeonRewardUI.js';
import { VortexSystem } from './systems/vortexSystem.js';
import { ArtifactSystem } from './systems/artifactSystem.js';
import { SixagonSystem } from './systems/sixagonSystem.js';
import { forceCloseItemReveal, isItemRevealEventTarget, isItemRevealOpen } from './utils/itemReveal.js';
import {
  deferAfterMapPresentation,
  isMapPresentationActive,
  isMapPresentationDeferPending,
  resetMapPresentationUiWaits,
} from './utils/mapPresentationDefer.js';
import { fitCheebryCornerWrap } from './utils/cheebryCorner.js';
import { HexalonSampleSystem, areHexalonSamplesUnlocked, getHexalonSampleStack } from './systems/hexalonSampleSystem.js';
import { HintSystem } from './systems/hintSystem.js';
import { BossSystem } from './systems/bossSystem.js';
import { HeroAbilitySystem } from './systems/heroAbilitySystem.js';
import { SurvivalHeroSystem } from './systems/survivalHeroSystem.js';
import { ComboSystem } from './systems/comboSystem.js';
import { Renderer } from './utils/renderer.js';
import './utils/fireStylesDev.js'; // Dev-only fire style picker — remove with its file + #settingFireStyle row
import { InputHandler, CURSOR_DEFAULT, CURSOR_DRAG, CURSOR_PLUS, CURSOR_X, setBodyCursor } from './utils/inputHandler.js';
import { NotificationSystem, normalizeNotificationLevel, showActionToast } from './utils/notifications.js';
import { getTooltipLevel, normalizeTooltipLevel, shopOriginalCostNote, shopPriceLockedNote, appendShopUnlockedAtLevelNote, createHoverIntentGate } from './utils/tooltip.js';
import { saveGame, loadGame, renameSave, deleteSave, hasSaveData, getSaveInfo, getMostRecentSaveSlot, warmSaveListSummaries, applyLoadedState, repairStoredSave, stripDungeonEntrancesFromStoredSave, saveTutorialState, loadTutorialState, clearTutorialState, formatTimestamp, MAX_MANUAL_SAVE_SLOTS } from './utils/saveLoad.js';
import { setLocalStorageItemWithRetry, trimLeaderboard, trimRunHistory } from './utils/localStorageQuota.js';
import {
  submitFeedbackReport,
  saveFeedbackInboxEntry,
  updateFeedbackInboxEntry,
  loadFeedbackInbox,
  clearFeedbackInbox,
} from './utils/feedbackReport.js';
import { initTowerStatusPanel, syncMapTowersScrollMaxHeight } from './utils/towerStatusPanel.js';
import { initSentinelModeUI } from './utils/sentinelModeUI.js';
import { initPerimeterModeUI } from './utils/perimeterModeUI.js';
import { initChargeModeUI } from './utils/chargeModeUI.js';
import {
  attachMovementTokenSellbackButton,
  initTokenVoucherUI,
  isMovementTokenSellbackPickerBlocked,
  isMovementTokenSellbackPickerOpen,
  showMovementTokenSellbackModal,
} from './utils/tokenVoucherUI.js';
import { attachAutoShieldsButton, initAutoShieldsUI } from './utils/autoShieldsUI.js';
import { attachAutoSuppressionButton, initAutoSuppressionUI } from './utils/autoSuppressionUI.js';
import { fetchLeaderboard, fetchRivalStandings, submitRunScore, flushPendingLeaderboardSubmit, getLeaderboardSubmitSkipReason, resetAllLeaderboards, describeLeaderboardResult, registerPlayer, lookupFriendCode, addRival, removeRival, getRivalList, getCachedFriendCode } from './utils/leaderboard.js';
import { flushPendingBetaSubmit, installBetaPageHide, submitBetaFeedback, submitBetaTelemetry } from './utils/betaTelemetry.js';
import { openBetaAnalysisModal, wireBetaAnalysisModal } from './utils/betaAnalysisUI.js';
import { GameLoop } from './gameLoop.js';
import {
  RunStatsTracker,
  appendRunToHistory,
  getRunHistoryFromStorage,
  getTotalRunFiresExtinguished,
  migrateRunHistoryStorage,
} from './systems/runStatsSystem.js';
import { collectRunHighlights, playRunHighlightsReveal } from './utils/runHighlights.js';
import { buildGameOverScreenHtml } from './utils/gameOverScreen.js';
import { cancelMomentReel, playMomentReel, resetRunMoments } from './utils/runMoments.js';
import {
  debugUnlockRandomAchievement,
  openAchievementsModal,
  resetAchievements,
  wireAchievementsModal,
} from './systems/achievementSystem.js';
import {
  getPerfectWaveCount,
  getStarRatingHudTooltipHtml,
  getTotalStarsEarned,
  normalizeStarsByWave,
} from './systems/starSystem.js';
import { wireRunHistoryModal, openRunHistoryModal, closeRunHistoryModal } from './utils/runHistoryUI.js';
import { wireLoreModal, openLoreModal, closeLoreModal } from './utils/loreUI.js';
import { wireMapProgressionModal, shouldShowMapProgressionGate, openMapProgressionModal, closeMapProgressionModal, isMapProgressionGateActive } from './utils/mapProgressionUI.js';
import {
  wireSpecialtyModal,
  handleSpecialtyPlanInventoryClick,
  openSpecialtyModal,
  closeSpecialtyModal,
} from './utils/specialtyUI.js';
import {
  handleAwardCollectionClick,
  handleOpenAccoladesFromCollection,
  wireAwardRedemptionModal,
} from './utils/awardRedemptionUI.js';
import { ensureSpecialtyMilestoneRewards } from './utils/specialtyRewards.js';
import { wireTowerStatsModal, openTowerStatsModal, closeTowerStatsModal, attachTowerDetailsButton } from './utils/towerStatsUI.js';
import { mountInfoScreenHero } from './utils/infoScreenHero.js';
import {
  wireMenuHubs,
  syncMenuHubSplashButtons,
  closeAllMenuHubModals,
  openMenuNewGameHub,
  closeMenuNewGameHub,
} from './utils/menuHubUI.js';
import { attachTowerSettingsGear, updateSettingSliderFill } from './utils/towerSettingsShared.js';
import { wireSuperchargeModal, handleSuperchargerInventoryClick } from './utils/towerSuperchargeUI.js';
import { grantTreeJuice, handleTreeJuiceInventoryClick, TREE_JUICE_COLOR } from './utils/treeJuiceUI.js';
import { grantTimepiece, getTimepieceIconSrc, handleTimepieceInventoryClick, TIMEPIECE_COLOR } from './utils/timepieceUI.js';
import { AudioManager } from './utils/audioManager.js';
import { initTextEffects, processTextWaveElements } from './utils/textEffects.js';
import { setStoryVortexFxActive } from './utils/storyVortexFx.js';
import { initMenuHexLattice } from './utils/menuHexLattice.js';
import { setStorySpawnerFxActive } from './utils/storySpawnerFx.js';
import { setStoryCollectiblesFxActive } from './utils/storyCollectiblesFx.js';
import { setStoryTowerFxActive } from './utils/storyTowerFx.js';
import { initStoryChronicle, setStoryChronicleChapter } from './utils/storyChronicle.js';
import { axialToPixel, pixelToAxial } from './utils/hexMath.js';
import { assetUrl } from './utils/assetUrl.js';
import { getTempPowerUpTimeReference } from './utils/tempPowerUpClock.js';
import {
  invalidateHeroBlessingDomSync,
  markHeroBlessingTarget,
  purgeAllHeroBlessingHolos,
  repairBottomEdgePowerUpHudHolos,
} from './utils/heroBlessingVisual.js';
import {
  getArtifactMuseumLoanBlockReason,
  getOrRollArtifactMuseumFindersFee,
  isArtifactLoanedToMuseum,
  loanArtifactToMuseum,
} from './utils/artifactMuseum.js';
import {
  artifactTraderWantsAreRevealed,
  isArtifactSoughtByTrader,
  isArtifactTradedToTrader,
} from './utils/artifactTrader.js';
import { getOwnedShopPricePassIds, getShopPricePassDef } from './utils/shopPricePasses.js';
import {
  buildMetaProgressionGalleryHtml,
  endMetaProgressionRunSnapshot,
  ensureMetaProgression,
  isMetaItemUnlocked,
  normalizeMetaProgression,
  resetMetaProgression,
  restoreLoadedSaveMetaProgression,
  snapshotLoadedSaveMetaProgression,
  applyStandardChallengeRules,
  startMetaProgressionRunSnapshot,
  unlockAllMetaProgression,
  unlockMetaProgressionForCompletedWaveGroup,
} from './utils/metaProgression.js';
import {
  countUnseenVisibleShopItemsCategory,
  countUnseenVisibleShopPowerups,
  countUnseenVisibleShopTowers,
  isShopItemHighlightedAsNew,
  markAllVisibleUnlockedShopItemsAsSeen,
  markShopItemSeen,
  migrateSeenShopItems,
  syncNewlyUnlockedFromSeen,
} from './utils/shopSeenItems.js';
import {
  bindWaveRng,
  dailyRunSeed,
  getUtcDateKey,
  getUtcWeekKey,
  initRunRng,
  installLayoutFingerprintDebug,
  isSeededChallenge,
  parseSeedParam,
  syncChallengeModeClass,
  weeklyRunSeed,
} from './utils/rng.js';
import { sanitizeDisplayName, getOrCreatePlayerId } from './utils/platform.js';
import { setChevronButtonLabel } from './utils/buttonChevron.js';

// Align :root --cursor-* and html/body with inputHandler's absolute cursor URLs (CSS-only :root uses stylesheet-relative urls and often falls back to the OS cursor).
(function applyCursorCssVarsFromInputHandler() {
  const root = document.documentElement;
  root.style.setProperty('--cursor-default', CURSOR_DEFAULT);
  root.style.setProperty('--cursor-drag', CURSOR_DRAG);
  root.style.setProperty('--cursor-plus', CURSOR_PLUS);
  root.style.setProperty('--cursor-x', CURSOR_X);
})();

/** Resolved at module load so the update log file lives at repo root next to index.html. */
const UPDATE_LOG_URL = new URL('../update-log.md', import.meta.url).href;

// Story screen state
let currentStoryPanel = 1;
let storyPanelAnimating = false;
/** True after the first story panel 1 reveal (skip story-screen SFX only that once). */
let storyFirstPanelRevealDone = false;

// Step 7: track if user has rotated the tower (advance when rotated and facing east)
let tutorialStep7HasRotated = false;

// Step 3/4: track last step we auto-scrolled for (avoid scroll glitch from running every frame)
let lastTutorialAutoScrollStep = -1;

// Tutorial framework - storage keys
const TUTORIAL_STORAGE_KEYS = {
  HAS_PLAYED_BEFORE: 'hexfire_has_played_before',
  SHOW_TUTORIAL: 'hexfire_show_tutorial',
  PROGRESS: 'hexfire_tutorial_progress',
  LAYOUT_VERSION: 'hexfire_tutorial_layout_version',
  COMPLETED_PREFIX: 'hexfire_tutorial_completed_',
};
/** Bump when a tutorial step is inserted or removed so in-progress sessions remap. */
const TUTORIAL_STEP_LAYOUT_VERSION = 8;

// Global game state
const gameState = {
  gridSystem: null,
  fireSystem: null,
  pathSystem: null,
  towerSystem: null,
  suppressionBombSystem: null,
  empSystem: null,
  hexelixirSystem: null,
  shieldSystem: null,
  waterTankSystem: null,
  digSiteSystem: null,
  burningVaultSystem: null,
  dungeonEntranceSystem: null,
  vortexSystem: null,
  waveSystem: null,
  progressionSystem: null,
  inputHandler: null,
  notificationSystem: null,
  towers: [],
  selectedTowerId: null,
  /** Last map tower the player clicked, dragged, or rotated (persists after hover deselect). */
  lastInteractedTowerId: null,
  placementPreview: null,
  tickCount: 0,
  isPaused: false,
  pauseStartTime: null, // Track when game was paused (for temp power-up timer adjustment)
  /** True when the player clicked Pause; auto-pause tools must not clear this or auto-resume over it. */
  pausedByPlayer: false,
  /** Mid-wave load: stay paused until the player clicks Resume. Tool auto-resume must not clear this. */
  loadedWithActiveWave: false,
  gameOver: false,
  isGameOverMapInspecting: false,
  destroyedTowersThisWave: 0,
  isUpgradeSelectionMode: false, // Flag for upgrade selection mode
  isDungeonRewardMode: false, // Flag while choosing a flooded dungeon reward
  isBundleReceiptMode: false, // Flag while "Your Bundle!" shop receipts are showing
  isTowerSellbackMode: false, // Flag for Tower Sellback target selection mode
  isMovementTokenMode: false, // Flag for movement token mode (reposition towers during wave)
  /** @type {Map<string, {q: number, r: number}>|null} originalTowerId → origin hex at session start */
  movementTokenOrigins: null,
  /** @type {string[]} original tower ids currently stored in inventory this session */
  movementTokenStoredTowerIds: [],
  /** @type {Map<string, string>|null} currentMapTowerId → originalTowerId (survives store→place) */
  movementTokenIdRemap: null,
  /** Tokens owned when the session began (UI “out of Y available”) */
  movementTokenAvailableAtStart: 0,
  isRepairSelectionMode: false, // Flag for Repair Supplies: click broken stored tower to consume one stack unit
  isPartsRecycleMode: false, // Flag for Parts Voucher: click broken stored tower to recycle for currency
  totalFiresExtinguished: 0, // Track total fires extinguished across entire run
  tutorialMode: false, // When true, game is in tutorial mode until user exits
  tutorialModeHadAutosave: false, // True if we autosaved before entering tutorial (so we can restore on exit)
  tutorialJustAdvancedFromCanvas: false, // Set when rotation/placement advances step; suppresses "follow tutorial" on the ensuing click
  tutorialBombClusterStarted: false,
  tutorialBombClusterReady: false,
  tutorialBombClusterEnsured: false,
  tutorialBombResumeClicked: false,
  tutorialBombBlastAdvancing: false,
  tutorialBombPlacementHex: null,
  tutorialStep50ScrolledToBomb: false,
  tutorialWaterPressureScrolled: false,
  
  // Player stats
  player: {
    level: 1,
    xp: 0,
    score: 0,
    currency: CONFIG.DEBUG_MODE ? 99999 : CONFIG.STARTING_CURRENCY, // New currency system (99999 in debug mode)
    upgradePlans: CONFIG.STARTING_UPGRADE_PLANS, // Upgrade plans for multiple level gains
    specialtyPlans: CONFIG.STARTING_SPECIALTY_PLANS, // Specialty plans (every 5 levels)
    superchargers: CONFIG.STARTING_SUPERCHARGERS, // Supercharger tokens (5 spend to boost a tower type)
    towerSupercharges: {}, // { [towerType]: { range?: true, power?: true, speed?: true } }
    specialties: { time: 0, power: 0, money: 0, health: 0 },
    specialtyTimeMilestonePowerUps: null,
    specialtyPowerMilestonePowerUps: null,
    movementTokens: 0, // Movement tokens: reposition towers during wave (1 token per tower moved/stored)
    movementTokensPurchased: 0, // Shop buys this run (drives escalating MOVEMENT_TOKEN_COST)
    partsVouchersPurchased: 0, // Shop Parts Voucher buys this run (same step as movement tokens)
    upgradePlansPurchased: 0, // Shop buys this run (drives escalating UPGRADE_PLAN_COST)
    townHealthUpgradesPurchased: 0, // Shop Tree Juice buys this run (drives escalating TOWN_UPGRADE_COST)
    treeJuice: 0, // Tree Juice (stack); use from inventory to raise grove max HP and restore to 100%
    timepiece: 0, // Timepiece (stack); use during a wave to rewind to wave start
    timepiecePurchases: 0,
    towerRepairsPurchased: 0, // Shop Repair Supplies buys this run (drives escalating TOWER_REPAIR_COST)
    towerSellbacksPurchased: 0, // Shop Tower Sellback buys this run (same step as repair supplies)
    shieldPurchasesByLevel: { 1: 0, 2: 0, 3: 0, 4: 0 },
    suppressionBombPurchasesByLevel: { 1: 0, 2: 0, 3: 0, 4: 0 },
    empPurchases: 0,
    hexelixirPurchases: 0,
    runShopPricePasses: [], // Artifact-trader passes acquired this run (locks shop prices)
    upgradePlanPriceLocked: null,
    townUpgradePriceLocked: null,
    towerRepairPriceLocked: null,
    shieldPriceLockedByLevel: null,
    suppressionBombPriceLockedByLevel: null,
    shieldBundlePriceLocked: null,
    suppressionBundlePriceLocked: null,
    powerUpPriceLockedById: null,
    powerUpPriceLockCountById: null, // Shop buys already made when the Power-Up Pass was acquired
    towerPurchasesByType: {}, // Shop buys this run per tower type (drives escalating tower costs)
    towerPriceLockedByType: null, // Tower Pass: locked shop price per tower type
    powerUpsPurchased: {}, // Shop buys this run (drives escalating POWER_UPS cost)
    towerSellbacks: 0, // Tower Sellback tokens: remove a placed tower and refund spent upgrade plans
    towerRepairs: 0, // Repair Supplies (stack); apply from inventory to clear broken on a stored tower
    partsVouchers: 0, // Parts Vouchers (stack); recycle broken stored towers between waves
    tokenVouchers: 0, // Token Vouchers (stack); sell movement tokens back to the shop
    inventory: {
      towers: 0, // Start with 0, buy with currency
    },
    powerUps: {}, // Power-ups owned: { powerUpId: count }
    tempPowerUps: [], // Temporary power-ups: [{ powerUpId, expiresAt }]
    seenShopItems: new Set(), // Track which shop items the player has seen after unlocking
    newlyUnlockedItems: new Set(), // Track items that just unlocked and need visual highlighting
    announcedUnlocks: new Set(), // Discovery UIs already shown this run (level-up card or unlock modal)
    itemRevealsSeen: new Set(), // Legacy save field; intros now show on every grant
    accoladeTierRewards: null,
  },
  // Town progression
  townLevel: 1,
  
  // Wave stats
  wave: {
    number: 1,
    timeRemaining: CONFIG.WAVE_DURATION,
    untimedSurvival: false,
    survivalElapsed: 0,
    isActive: false, // Start in placement phase
    isPlacementPhase: true, // New: placement phase before wave starts
    isScenario: false, // Whether this is a scenario (single wave, 5 minutes)
    scenarioNumber: null, // Scenario number (if in scenario mode)
    scenarioName: null, // Scenario name (if in scenario mode)
    hexalonSamplesThisGroup: 0,
    hexalonSampleCollectedThisWave: false,
    dungeonsFloodedThisGroup: 0,
  },
  groupFeatStreaks: emptyGroupFeatStreaks(),
  groupFeatAwardCounts: emptyGroupFeatStreaks(),
  groupFeatAwardEarnedTotal: emptyGroupFeatStreaks(),
  groupFeatStreakPeaks: emptyGroupFeatStreaks(),
  groupFeatStreakLog: emptyGroupFeatStreakLog(),
  /** Per dungeon level: 0–1 empty-chance reduction from prior wave-group floods (1% per flood). */
  dungeonEmptyChanceReductionByLevel: {},
  
  // Scenario-specific unlocks (null when not in scenario mode)
  scenarioUnlockedItems: null,

  /** Campaign / endless meta (persisted in settings + save games) */
  meta: {
    endlessMode: false,
    endlessUnlocked: false,
    displayName: '',
    displayNameSet: false,
    progression: normalizeMetaProgression(),
    activeRunProgression: null,
    useRunStartMetaProgression: false,
  },

  /** Mirrors CONFIG.SIMPLIFIED_WATER_VISUALS — "Simple water" performance mode (persisted). */
  simplifiedWaterVisuals: false,
  /** Mirrors CONFIG.SIMPLIFIED_FIRE_VISUALS — "Simple fire" performance mode (persisted). */
  simplifiedFireVisuals: false,

  runStats: null,
  rng: null,
};

/**
 * Global repair-mode toggle for flows outside init() scope (start/load/reset).
 * init() also defines a richer in-scope helper; this keeps top-level callers safe.
 */
function syncGlobalInventoryTargetModeLocks() {
  if (typeof document === 'undefined') return;
  const repairPartsLock = !!(gameState.isRepairSelectionMode || gameState.isPartsRecycleMode);
  const movementLock = !!gameState.isMovementTokenMode;
  const shopTabBtn = document.querySelector('.tab-button[data-tab="shop"]');
  if (shopTabBtn) {
    shopTabBtn.style.cursor = (repairPartsLock || movementLock) ? 'var(--cursor-x)' : '';
    shopTabBtn.setAttribute('aria-disabled', (repairPartsLock || movementLock) ? 'true' : 'false');
  }
  const inventoryTabBtn = document.querySelector('.tab-button[data-tab="inventory"]');
  if (inventoryTabBtn) {
    inventoryTabBtn.style.cursor = movementLock ? 'var(--cursor-x)' : '';
    inventoryTabBtn.setAttribute('aria-disabled', movementLock ? 'true' : 'false');
  }
  const artifactsBtn = document.querySelector('#inventoryTab .shop-sub-tab-button[data-inventory-sub-tab="artifacts"]');
  if (artifactsBtn) {
    artifactsBtn.style.cursor = repairPartsLock ? 'var(--cursor-x)' : '';
    artifactsBtn.setAttribute('aria-disabled', repairPartsLock ? 'true' : 'false');
  }
  document.querySelectorAll('#inventoryTab .shop-sub-tab-button[data-inventory-sub-tab]').forEach((btn) => {
    if (movementLock) {
      btn.style.cursor = 'var(--cursor-x)';
      btn.setAttribute('aria-disabled', 'true');
    } else if (btn.dataset.inventorySubTab !== 'artifacts') {
      btn.style.cursor = '';
      btn.setAttribute('aria-disabled', 'false');
    }
  });
  document.querySelectorAll('#shopTab .shop-sub-tab-button[data-shop-sub-tab]').forEach((btn) => {
    if (movementLock) {
      btn.style.cursor = 'var(--cursor-x)';
      btn.setAttribute('aria-disabled', 'true');
    } else {
      btn.style.cursor = '';
      btn.setAttribute('aria-disabled', 'false');
    }
  });
  const startWaveBtn = document.getElementById('startWaveBtn');
  if (startWaveBtn) {
    if (repairPartsLock || movementLock) {
      startWaveBtn.dataset.repairLocked = '1';
      startWaveBtn.disabled = true;
      startWaveBtn.style.cursor = 'var(--cursor-x)';
    } else if (startWaveBtn.dataset.repairLocked === '1') {
      delete startWaveBtn.dataset.repairLocked;
      startWaveBtn.disabled = false;
      startWaveBtn.style.cursor = 'var(--cursor-default)';
    }
  }
}

function setRepairSelectionMode(active) {
  const lock = !!active;
  gameState.isRepairSelectionMode = lock;
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('repair-selection-mode', lock);
    syncGlobalInventoryTargetModeLocks();
  }
  if (typeof window !== 'undefined') {
    if (lock) {
      window.showRepairInstructions?.();
    } else {
      window.hideRepairInstructions?.();
    }
  }
}

function setPartsRecycleMode(active) {
  const lock = !!active;
  gameState.isPartsRecycleMode = lock;
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('parts-recycle-mode', lock);
    syncGlobalInventoryTargetModeLocks();
  }
  if (typeof window !== 'undefined') {
    if (lock) {
      window.showPartsRecycleInstructions?.();
    } else {
      window.hidePartsRecycleInstructions?.();
    }
  }
}

/**
 * Level-1 Jets granted by {@link CONFIG.STARTING_TOWERS}. Not counted as shop purchases.
 * @returns {Array<{ type: string, rangeLevel: number, powerLevel: number, runStatsInstanceId?: number }>}
 */
function createStartingJetTowers() {
  const count = Math.max(0, Math.floor(Number(CONFIG.STARTING_TOWERS) || 0));
  const towers = [];
  for (let i = 0; i < count; i++) {
    const rid = gameState.runStats?.allocateTowerInstanceId?.();
    towers.push({
      type: 'jet',
      rangeLevel: 1,
      powerLevel: 1,
      ...(rid != null ? { runStatsInstanceId: rid } : {}),
    });
  }
  return towers;
}

/**
 * Initialize debug starting towers and items from config
 */
function initializeDebugStartingTowers() {
  // Ensure inventory object exists
  if (!gameState.player.inventory) {
    gameState.player.inventory = {};
  }
  
  // Initialize purchasedTowers array if it doesn't exist
  if (!gameState.player.inventory.purchasedTowers) {
    gameState.player.inventory.purchasedTowers = [];
  }
  
  // Initialize purchasedSuppressionBombs array if it doesn't exist
  if (!gameState.player.inventory.purchasedSuppressionBombs) {
    gameState.player.inventory.purchasedSuppressionBombs = [];
  }

  if (!gameState.player.inventory.purchasedEmps) {
    gameState.player.inventory.purchasedEmps = [];
  }
  if (!gameState.player.inventory.purchasedHexelixirs) {
    gameState.player.inventory.purchasedHexelixirs = [];
  }
  
  // Initialize purchasedShields array if it doesn't exist
  if (!gameState.player.inventory.purchasedShields) {
    gameState.player.inventory.purchasedShields = [];
  }
  
  // Initialize storedTowers array if it doesn't exist
  if (!gameState.player.inventory.storedTowers) {
    gameState.player.inventory.storedTowers = [];
  }

  if (!Array.isArray(gameState.player.inventory.collectedArtifactIds)) {
    gameState.player.inventory.collectedArtifactIds = [];
  }
  if (!Array.isArray(gameState.player.inventory.seenCollectedArtifactIds)) {
    gameState.player.inventory.seenCollectedArtifactIds = [];
  }
  if (!Array.isArray(gameState.player.inventory.loanedArtifactIds)) {
    gameState.player.inventory.loanedArtifactIds = [];
  }
  
  // Add debug towers if configured
  if (CONFIG.DEBUG_STARTING_TOWERS && CONFIG.DEBUG_STARTING_TOWERS.length > 0) {
    CONFIG.DEBUG_STARTING_TOWERS.forEach(towerConfig => {
      if (towerConfig.count > 0) {
        for (let i = 0; i < towerConfig.count; i++) {
          const rid = gameState.runStats?.allocateTowerInstanceId?.();
          gameState.player.inventory.purchasedTowers.push({
            type: towerConfig.type,
            rangeLevel: towerConfig.rangeLevel || 1,
            powerLevel: towerConfig.powerLevel || 1,
            ...(rid != null ? { runStatsInstanceId: rid } : {}),
          });
        }
      }
    });
  }
  
  // Add debug items if configured
  if (CONFIG.DEBUG_STARTING_ITEMS && CONFIG.DEBUG_STARTING_ITEMS.length > 0) {
    CONFIG.DEBUG_STARTING_ITEMS.forEach(itemConfig => {
      if (itemConfig.type === 'upgrade_plan') {
        // Upgrade plans are stored directly in player.upgradePlans
        const tokenCount = itemConfig.count || 0;
        if (tokenCount > 0) {
          gameState.player.upgradePlans = (gameState.player.upgradePlans || 0) + tokenCount;
        }
      } else if (itemConfig.type === 'suppression_bomb') {
        // Suppression bombs need a level
        if (itemConfig.level && itemConfig.count > 0) {
          for (let i = 0; i < itemConfig.count; i++) {
            gameState.player.inventory.purchasedSuppressionBombs.push({
              type: 'suppression_bomb',
              level: itemConfig.level
            });
          }
        }
      } else if (itemConfig.type === 'shield') {
        const n = Math.max(0, Math.floor(Number(itemConfig.count) || 0));
        if (n > 0) {
          const level = clampShieldLevel(itemConfig.level ?? 1);
          for (let i = 0; i < n; i++) {
            gameState.player.inventory.purchasedShields.push({
              type: 'shield',
              level,
            });
          }
        }
      } else if (itemConfig.type === 'repair_supplies' || itemConfig.type === 'tower_repair') {
        const n = itemConfig.count || 0;
        if (n > 0) {
          gameState.player.towerRepairs = (gameState.player.towerRepairs || 0) + n;
        }
      } else if (itemConfig.type === 'parts_voucher') {
        const n = itemConfig.count || 0;
        if (n > 0) {
          gameState.player.partsVouchers = (gameState.player.partsVouchers || 0) + n;
        }
      } else if (itemConfig.type === 'movement_token') {
        const n = itemConfig.count || 0;
        if (n > 0) {
          gameState.player.movementTokens = (gameState.player.movementTokens || 0) + n;
        }
      } else if (itemConfig.type === 'token_voucher') {
        const n = itemConfig.count || 0;
        if (n > 0) {
          gameState.player.tokenVouchers = (gameState.player.tokenVouchers || 0) + n;
        }
      } else if (itemConfig.type === 'tree_juice' || itemConfig.type === 'town_health') {
        const n = itemConfig.count || 0;
        if (n > 0) {
          grantTreeJuice(gameState, n);
        }
      } else if (itemConfig.type === 'supercharger' || itemConfig.type === 'superchargers') {
        const n = itemConfig.count || 0;
        if (n > 0) {
          gameState.player.superchargers = (gameState.player.superchargers || 0) + n;
        }
      }
    });
  }
}

// Initialize game
function init() {
  gameState.runStats = new RunStatsTracker(gameState);
  if (typeof window !== 'undefined') {
    window.getRunHistoryFromStorage = getRunHistoryFromStorage;
  }

  // Clear tutorial state on every page load - never persist across browser refreshes
  clearTutorialState();
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem(TUTORIAL_STORAGE_KEYS.PROGRESS);
  }

  // Expose fire type colors as CSS variables for story panel (match config)
  const root = document.documentElement;
  root.style.setProperty('--fire-cinder', CONFIG.COLOR_FIRE_CINDER);
  root.style.setProperty('--fire-flame', CONFIG.COLOR_FIRE_FLAME);
  root.style.setProperty('--fire-blaze', CONFIG.COLOR_FIRE_BLAZE);
  root.style.setProperty('--fire-firestorm', CONFIG.COLOR_FIRE_FIRESTORM);
  root.style.setProperty('--fire-inferno', CONFIG.COLOR_FIRE_INFERNO);
  root.style.setProperty('--fire-cataclysm', CONFIG.COLOR_FIRE_CATACLYSM);
  root.style.setProperty('--fire-blackfyre', CONFIG.COLOR_FIRE_BLACKFYRE);

  // Load user settings and apply to CONFIG
  loadUserSettings();
  const historyBytesFreed = migrateRunHistoryStorage();
  if (historyBytesFreed > 0) {
    console.info(
      `Hexfire: compacted run history (~${Math.round(historyBytesFreed / 1024)} KB freed for autosave).`,
    );
  }
  trimLeaderboard(50);
  trimRunHistory(12);
  ensureMetaProgression(gameState);

  // Initialize text effects - processes .text-wave and .text-wave-fast, watches for new content
  initTextEffects();
  
  syncAudioEnabledFlagsFromVolumes();
  // Initialize audio (volumes and enabled from CONFIG; SFX preloaded; context unlocked on first user gesture)
  AudioManager.init({
    sfxEnabled: CONFIG.AUDIO_SFX_ENABLED,
    musicEnabled: CONFIG.AUDIO_MUSIC_ENABLED,
    sfxVolume: CONFIG.AUDIO_SFX_VOLUME ?? 0.8,
    musicVolume: CONFIG.AUDIO_MUSIC_VOLUME ?? 0.2,
    sfxPaths: CONFIG.AUDIO_SFX_PATHS || {},
    musicPaths: CONFIG.AUDIO_MUSIC_PATHS || {},
    sfxMaxConcurrent: CONFIG.AUDIO_SFX_MAX_CONCURRENT ?? 4,
    waveGroupMusicBase: CONFIG.AUDIO_WAVE_GROUP_MUSIC_BASE || 'assets/sounds/music',
    musicUseWebApi: CONFIG.AUDIO_MUSIC_USE_WEB_API !== false,
    bossAbilitySfxVolumeMultiplier: CONFIG.AUDIO_BOSS_ABILITY_SFX_VOLUME_MULTIPLIER ?? 1,
    bossAbilitySfxVolumeByKey: CONFIG.AUDIO_BOSS_ABILITY_SFX_VOLUME_BY_KEY || {},
    sfxVolumeByKey: CONFIG.AUDIO_SFX_VOLUME_BY_KEY || {},
    sfxVolumeMultiplierByKey: CONFIG.AUDIO_SFX_VOLUME_MULTIPLIER_BY_KEY || {},
  });
  window.AudioManager = AudioManager;
  
  // Get canvas
  const canvas = document.getElementById('gameCanvas');
  if (!canvas) {
    console.error('Canvas not found!');
    return;
  }
  
  // Create systems
  gameState.gridSystem = new GridSystem();
  gameState.pathSystem = new PathSystem(gameState.gridSystem);
  gameState.fireSystem = new FireSystem(gameState.gridSystem, gameState.pathSystem, gameState);
  gameState.towerSystem = new TowerSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.suppressionBombSystem = new SuppressionBombSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.empSystem = new EmpSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.hexelixirSystem = new HexelixirSystem(gameState.gridSystem, gameState);
  gameState.shieldSystem = new ShieldSystem(gameState.towerSystem, gameState);
  gameState.waterTankSystem = new WaterTankSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.tempPowerUpItemSystem = new TempPowerUpItemSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.mysteryItemSystem = new MysteryItemSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.currencyItemSystem = new CurrencyItemSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.fireSpawnerSystem = new FireSpawnerSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.digSiteSystem = new DigSiteSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.burningVaultSystem = new BurningVaultSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.dungeonEntranceSystem = new DungeonEntranceSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.vortexSystem = new VortexSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.artifactSystem = new ArtifactSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.sixagonSystem = new SixagonSystem(gameState.gridSystem, gameState);
  gameState.hexalonSampleSystem = new HexalonSampleSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.hintSystem = new HintSystem(gameState);
  gameState.waveSystem = new WaveSystem(gameState);
  gameState.populateScenarioInventoryPlaceholder = populateScenarioInventoryPlaceholder;
  gameState.progressionSystem = new ProgressionSystem(gameState);
  gameState.bossSystem = new BossSystem(gameState.gridSystem, gameState.fireSystem, gameState);
  gameState.heroAbilitySystem = new HeroAbilitySystem(gameState);
  gameState.survivalHeroSystem = new SurvivalHeroSystem(gameState);
  gameState.notificationSystem = new NotificationSystem();
  gameState.comboSystem = new ComboSystem(gameState);

  gameState.renderer = new Renderer(canvas, gameState);
  const gameLoop = new GameLoop(gameState, gameState.renderer);
  gameState.inputHandler = new InputHandler(canvas, gameState.renderer, gameState);
  gameState.tutorialCanvasInteractionAllowed = () => {
    const step = getTutorialProgress();
    // 25 + shield selected: apply shield to tower (canvas was wrongly blocked — document capture prevented mousedown reaching canvas)
    const shieldApplyFromInventory =
      step === 24 && !!gameState.inputHandler?.selectedShieldForPlacement;
    return (
      step === 5 ||
      step === 6 ||
      step === 8 ||
      step === 9 ||
      step === 10 ||
      step === 15 ||
      step === 25 ||
      step === 26 ||
      step === 37 || // click the jet before dragging it
      step === 38 || // drop the jet on the leftmost grove hex
      step === 40 || // rotate the jet toward the burning grove hex
      step === 48 || // click the grove jet to upgrade its range
      shieldApplyFromInventory
    );
  };
  gameState.getTutorialProgress = getTutorialProgress;
  gameState.tutorialTowerPlacementHex = TUTORIAL_TOWER_PLACEMENT_HEX; // Updated by updateTutorialArrow per step
  gameState.tutorialTowerMoveToHex = null;
  gameState.tutorialTowerMoveFromHex = null;
  gameState.tutorialDisableTowerMovement = false;
  gameState.checkTutorialPlacementAdvance = checkTutorialPlacementAdvance;
  gameState.checkTutorialBombPlacementAdvance = checkTutorialBombPlacementAdvance;
  gameState.checkTutorialTowerMoveAdvance = checkTutorialTowerMoveAdvance;
  gameState.checkTutorialRotationAdvance = checkTutorialRotationAdvance;
  gameState.checkTutorialShieldApplyAdvance = checkTutorialShieldApplyAdvance;
  gameState.advanceTutorialAfterInventoryShieldSelect = advanceTutorialAfterInventoryShieldSelect;
  gameState.updateTutorialArrow = updateTutorialArrow;

  // Initialize map scroll system
  gameState.inputHandler.initializeMapScroll();

  initRunRng(gameState, {
    mode: 'campaign',
    contentVersion: CONFIG.CONTENT_VERSION,
    waveNumber: gameState.wave.number || 1,
  });
  installLayoutFingerprintDebug(gameState);
  gameState.submitRunToLeaderboards = submitRunToLeaderboards;
  gameState.paintLeaderboardSubmitStatus = paintLeaderboardSubmitStatus;
  gameState.submitBetaRun = (outcome) => submitBetaTelemetry(gameState, outcome);
  gameState.archiveFinishedRun = (meta) => appendRunToHistory(gameState.runStats, meta || {});
  void flushPendingLeaderboardSubmit();
  void flushPendingBetaSubmit();
  installBetaPageHide(gameState);
  
  // Generate paths based on the current wave number
  gameState.pathSystem.generatePaths(gameState.wave.number);
  // Generate fire spawners for wave group 1 (after paths are generated)
  gameState.fireSpawnerSystem.generateSpawners(1);
  // Generate dig sites for wave group 1 (after paths and spawners)
  gameState.digSiteSystem.generateDigSites(1);
  // Initialize fire system with wave group 1
  gameState.fireSystem.setWaveGroup(1);
  
  // Initialize debug starting towers if configured
  initializeDebugStartingTowers();
  
  // Mark starting unlocked items as seen (since shop tab is open by default)
  markAllUnlockedItemsAsSeen();
  
  // Update inventory UI to show debug towers
  if (window.updateInventory) {
    window.updateInventory();
  }
  if (window.updatePowerUpPanel) {
    window.updatePowerUpPanel();
  }
  if (window.updateTempPowerUpPanel) {
    window.updateTempPowerUpPanel();
  }
  if (window.updateBottomEdgePowerUps) {
    window.updateBottomEdgePowerUps();
  }
  // Start countdown updates for temporary power-ups
  if (window.updateTempPowerUpCountdowns) {
    window.updateTempPowerUpCountdowns();
  }
  if (window.updateShop) {
    window.updateShop();
  }
  
  // Setup tower system to award XP and score on fire extinguished
  const handleFireExtinguished = (fireType, q, r) => {
    // Tutorial step 12 -> 13: advance when first fire is extinguished, point at pause (no auto-pause)
    if (gameState.tutorialMode && getTutorialProgress() === 11 && gameState.totalFiresExtinguished === 0) {
      setTutorialProgress(12);
      saveTutorialState(gameState);
      requestAnimationFrame(() => updateTutorialArrow());
    }
    // Tutorial step 51 -> 52: the jet extinguished the grove fire — short delay, then the upper-left lightning patch (wave keeps running)
    if (
      gameState.tutorialMode &&
      getTutorialProgress() === 51 &&
      q === TUTORIAL_GROVE_FIRE_HEX.q &&
      r === TUTORIAL_GROVE_FIRE_HEX.r
    ) {
      setTimeout(() => {
        if (!gameState.tutorialMode || getTutorialProgress() !== 51) return;
        setTutorialProgress(52);
        saveTutorialState(gameState);
        requestAnimationFrame(() => updateTutorialArrow());
      }, 1000);
    }
    // Tutorial step 60 -> 61: bomb cleared the scripted patch. Ask the player to pause once the gift opens.
    if (
      gameState.tutorialMode &&
      getTutorialProgress() === 60 &&
      !gameState.tutorialBombBlastAdvancing &&
      TUTORIAL_BOMB_FIRE_HEXES_IN_BLAST.some((h) => h.q === q && h.r === r)
    ) {
      gameState.tutorialBombBlastAdvancing = true;
      const showBombLessonFinish = (triesLeft) => {
        if (!gameState.tutorialMode || getTutorialProgress() !== 60) return;
        const giftHex = gameState.gridSystem?.getHex(TUTORIAL_BOMB_GIFT_HEX.q, TUTORIAL_BOMB_GIFT_HEX.r);
        if (giftHex?.hasMysteryItem && triesLeft > 0) {
          setTimeout(() => showBombLessonFinish(triesLeft - 1), 400);
          return;
        }
        setTutorialProgress(61);
        saveTutorialState(gameState);
        requestAnimationFrame(() => updateTutorialArrow());
      };
      setTimeout(() => showBombLessonFinish(4), 1600);
    }
    if (window.AudioManager) { const i = Math.floor(Math.random() * 5) + 1; window.AudioManager.playSFX(`extinguish${i}`, { volume: 0.3, maxConcurrent: 1 }); }
    // Award XP and get the boosted XP amount
    const boostedXP = gameState.progressionSystem.awardXP(fireType) || 0;
    
    // Track total fires extinguished
    gameState.totalFiresExtinguished++;
    
    // Award score: 10 points per fire extinguished
    addPlayerScore(gameState, 10);
    
    // Add XP notification at the hex (show the boosted XP amount)
    gameState.notificationSystem.addXPNotification(q, r, boostedXP, fireType);

    gameState.comboSystem?.recordExtinguished?.(q, r);
  };

  gameState.towerSystem.setOnFireExtinguished(handleFireExtinguished);
  
  // Setup suppression bomb system to award XP and score on fire extinguished
  gameState.suppressionBombSystem.setOnFireExtinguished(handleFireExtinguished);
  gameState.empSystem.setOnFireExtinguished(handleFireExtinguished);
  
  // Setup water tank system to award XP and score on fire extinguished
  gameState.waterTankSystem.setOnFireExtinguished(handleFireExtinguished);

  // After the water tank explodes, lightning hits the shielded tower, then Next starts the grove fire.
  gameState.waterTankSystem.onWaterTankExploded = () => {
    if (gameState.tutorialMode && getTutorialProgress() === 27) {
      setTimeout(() => {
        if (!gameState.tutorialMode || getTutorialProgress() !== 27) return;
        beginTutorialShieldStrikeSequence();
      }, 1000);
    }
  };

  // Water tanks now spawn on a timed basis during waves (like temp power-ups)
  // No need to spawn them here anymore
  
  // Audio: placement phase start (play ambient loop)
  gameState.waveSystem.callbacks.onPlacementPhaseStart = (waveNumber) => {
    if (window.AudioManager) {
      window.AudioManager.playAmbient();
    }
  };
  
  // Audio: wave start (unlock, SFX, stop ambient, play or resume wave group music)
  gameState.waveSystem.callbacks.onWaveStart = (waveNumber) => {
    // Tutorial step 12: center on tower that will extinguish the fire
    if (gameState.tutorialMode && getTutorialProgress() === 11) {
      const mapScroll = gameState.inputHandler?.getMapScrollSystem?.();
      if (mapScroll) {
        mapScroll.scrollToShowHex(TUTORIAL_TOWER_PLACEMENT_HEX.q, TUTORIAL_TOWER_PLACEMENT_HEX.r, { horizontal: 'center', vertical: 'center', animated: true });
      }
    }
    if (window.AudioManager) {
      window.AudioManager.unlockAudio();
      window.AudioManager.playSFX('wave_start');
      // During tutorial, keep ambient music playing (don't switch to wave music)
      if (!gameState.tutorialMode) {
        window.AudioManager.pauseAmbient();
        window.AudioManager.setPauseLoop('ambient_loop');
        const waveInGroup = gameState.waveSystem?.waveInGroup ?? 1;
        const group = gameState.waveSystem?.currentWaveGroup ?? 1;
        if (waveInGroup === 1) {
          window.AudioManager.playMusicForWaveGroup(group);
        } else {
          window.AudioManager.resumeWaveGroupMusic(group);
        }
      }
    }
  };
  
  // Register auto-save callback for wave completion (after every wave)
  gameState.waveSystem.callbacks.onWaveComplete = (waveNumber) => {
    // Wave completion score: 1000 × (1 − cumulative grove damage / max HP this wave)
    const townCenter = gameState.gridSystem?.getTownCenter?.();
    const maxHealth = townCenter?.maxTownHealth ? Math.round(townCenter.maxTownHealth) : 1;
    const damageTaken = gameState.gridSystem?.getTownDamageThisWave?.() ?? 0;
    const damageFraction = maxHealth > 0 ? Math.min(1, Math.max(0, damageTaken / maxHealth)) : 0;
    const waveScore = Math.max(0, Math.round((1 - damageFraction) * 1000));
    addPlayerScore(gameState, waveScore);
    const isGroupComplete = gameState.waveSystem.waveInGroup > gameState.waveSystem.wavesPerGroup;
    if (window.AudioManager) {
      window.AudioManager.playSFX('wave_complete_sfx');
      if (isGroupComplete) {
        window.AudioManager.pauseWaveGroupMusic();
      } else {
        window.AudioManager.playSFXStinger('wave_complete', { reverb: false, volumeMultiplier: 1.925 });
        window.AudioManager.pauseWaveGroupMusic();
        window.AudioManager.playAmbientDelayed({ delayMs: 6000, fadeInSec: 2, volumeMultiplier: 0.8 });
      }
    }
    // Persist per-wave fire/vortex PBs to settings (survives new game / refresh without a save slot)
    saveUserSettings();
    // Auto-save after each wave completion
    void (async () => {
      const saved = await saveGame(gameState, null); // null = autosave
      notifyAutosaveResult(saved);
    })();
  };
  
  // Also auto-save after wave group completion (redundant but ensures save at group boundaries)
  gameState.waveSystem.callbacks.onWaveGroupComplete = (waveGroup) => {
    if (window.AudioManager) {
      window.AudioManager.playSFXStinger('group_complete', { reverb: false, volumeMultiplier: 1.925 });
      window.AudioManager.stopMusic();
      window.AudioManager.playAmbientDelayed({ delayMs: 15000, fadeInSec: 2, volumeMultiplier: 0.8 });
    }
    // Auto-save after wave group completion
    void (async () => {
      const saved = await saveGame(gameState, null); // null = autosave
      notifyAutosaveResult(saved);
    })();
  };
  
  // Register systems to update on each tick
  gameLoop.onTick(() => {
    // Check if game is effectively paused (paused OR in upgrade mode)
    const isEffectivelyPaused = gameLoop.isPaused || gameState.isUpgradeSelectionMode || gameState.isDungeonRewardMode || gameState.isBundleReceiptMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode;
    
    // Check game over condition (town destroyed)
    if (gameState.gridSystem && gameState.gridSystem.isTownDestroyed() && !gameState.gameOver) {
      // Between waves / placement: 0 HP is corrupt save state, not a loss
      if (!gameState.wave?.isActive) {
        gameState.gridSystem.restoreTownHealth?.(gameState.townLevel);
        return;
      }
      // Spawn fire explosion particles at town center
      try {
        const townCenter = gameState.gridSystem.getTownCenter();
        if (townCenter) {
          gameState.renderer?.spawnFireExplosionParticles?.(townCenter.q, townCenter.r, 'town');
        }
      } catch (e) {
        // ignore render side errors
      }
      
      handleGameOver();
      return;
    }
    
    // Only update systems when not paused and not in upgrade mode
    if (!isEffectivelyPaused) {
      // Only update fire system when wave is active (no fires during placement phase)
      // Tutorial: skip fire spreading - fires are explicitly dictated by tutorial steps
      if (gameState.fireSystem && gameState.wave.isActive && !gameState.tutorialMode) {
        gameState.fireSystem.update(1); // 1 second per tick
      }
      
      // Spawn fires from fire spawners (only when wave is active)
      // Tutorial: skip spawner spawning - fires are explicitly dictated by tutorial steps
      if (gameState.fireSpawnerSystem && gameState.wave.isActive && !gameState.tutorialMode) {
        gameState.fireSpawnerSystem.spawnFiresFromSpawners();
      }
      
      // Update suppression bomb system (always active for detection)
      if (gameState.suppressionBombSystem) {
        gameState.suppressionBombSystem.update(1); // 1 second per tick
      }
      
      // Update water tank system (check for fire damage)
      if (gameState.waterTankSystem && gameState.wave.isActive) {
        gameState.waterTankSystem.update(1); // 1 second per tick
      }
      
      // Update temporary power-up item system (spawning and fire damage)
      if (gameState.tempPowerUpItemSystem && gameState.wave.isActive) {
        gameState.tempPowerUpItemSystem.update(1); // 1 second per tick
      }
      
      // Update mystery item system (spawning and fire damage)
      if (gameState.mysteryItemSystem && gameState.wave.isActive) {
        gameState.mysteryItemSystem.update(1); // 1 second per tick
      }

      if (gameState.artifactSystem && gameState.wave.isActive) {
        gameState.artifactSystem.update(1);
      }
      
      // Update currency item system (fire damage)
      if (gameState.currencyItemSystem && gameState.wave.isActive) {
        gameState.currencyItemSystem.update(1); // 1 second per tick
      }
      
      // Update dig site system (water vs fire damage calculation)
      if (gameState.digSiteSystem && gameState.wave.isActive) {
        gameState.digSiteSystem.update(1); // 1 second per tick
      }

      if (gameState.burningVaultSystem && gameState.wave.isActive) {
        gameState.burningVaultSystem.update(1);
      }

      if (gameState.dungeonEntranceSystem && gameState.wave.isActive) {
        gameState.dungeonEntranceSystem.update(1);
      }

      if (gameState.vortexSystem && gameState.wave.isActive) {
        gameState.vortexSystem.update(1);
      }
      
      // Update temporary power-up expiration only during an active wave (not placement / between waves)
      if (
        gameState.wave?.isActive &&
        gameState.player.tempPowerUps &&
        gameState.player.tempPowerUps.length > 0
      ) {
        const now = getTempPowerUpTimeReference(gameState, gameLoop);
        const beforeCount = gameState.player.tempPowerUps.length;
        gameState.player.tempPowerUps = gameState.player.tempPowerUps.filter(temp => temp.expiresAt > now);
        // Only update panel if power-ups actually expired (not just because they exist)
        // The countdown timer handles updating the text, we only need to refresh when they expire
        if (beforeCount !== gameState.player.tempPowerUps.length) {
          // Play power-up expires sound
          if (window.AudioManager) {
            window.AudioManager.playSFX('power_up_expires');
          }
          if (window.updateTempPowerUpPanel) {
            window.updateTempPowerUpPanel();
          }
          if (window.updateBottomEdgePowerUps) {
            window.updateBottomEdgePowerUps();
          }
          gameState.towerSystem?.refreshAllTowerMaxHealth?.();
          gameState.towerSystem?.refreshAllTowerAffectedHexes?.();
        }
      }
    }
    
    // Tower system now updates every frame for smooth extinguishing
    // Wave system timer is now updated in render loop for smooth countdown
    // Only update other wave logic here
    if (gameState.waveSystem && !gameState.wave.isActive) {
      // Only update non-timer wave logic during game ticks
    }
  });
  
  // Global function to sync pause button with game loop state
  function syncPauseButton() {
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn && gameLoop) {
      // Don't show pause button during placement phase (Start Wave button is shown instead)
      if (gameState.wave.isPlacementPhase) {
        pauseBtn.style.display = 'none';
        return;
      }
      // During tutorial: show pause button when wave is active (placement phase handled above)
      
      // Show pause button and update its state
      pauseBtn.style.display = 'block';
      gameState.waveSystem?.updateClearAllButtonVisibility?.();
      if (gameLoop.isPaused || gameState.isDungeonRewardMode || gameState.isBundleReceiptMode) {
        pauseBtn.className = 'control-btn cta-button cta-green resume-pulse';
        pauseBtn.textContent = 'Resume';
        pauseBtn.setAttribute('aria-label', 'Resume');
      } else {
        pauseBtn.classList.remove('resume-pulse'); // Remove pulse when not paused
        pauseBtn.className = 'control-btn cta-button cta-orange';
        pauseBtn.textContent = 'Pause';
        pauseBtn.setAttribute('aria-label', 'Pause');
      }
    }
    // Also sync cancel movement button
    syncCancelMovementButton();
  }

  function syncCancelMovementButton() {
    if (gameState.isMovementTokenMode) {
      showMovementInstructions();
    } else {
      hideMovementInstructions();
    }
    if (gameState.isRepairSelectionMode) {
      showRepairInstructions();
    } else {
      hideRepairInstructions();
    }
    if (gameState.isPartsRecycleMode) {
      showPartsRecycleInstructions();
    } else {
      hidePartsRecycleInstructions();
    }
    syncInventoryTargetModeTabLocks();
    syncMenuButton();
  }

  /** How many towers currently differ from their session-start positions (moved or stored). */
  function getMovementTokenPendingSpend() {
    const origins = gameState.movementTokenOrigins;
    if (!(origins instanceof Map) || origins.size === 0) return 0;
    const stored = new Set(gameState.movementTokenStoredTowerIds || []);
    const remap = gameState.movementTokenIdRemap instanceof Map
      ? gameState.movementTokenIdRemap
      : new Map();
    /** @type {Map<string, string>} originalId → current map tower id */
    const currentByOriginal = new Map();
    for (const [currentId, originalId] of remap) {
      currentByOriginal.set(originalId, currentId);
    }
    let count = 0;
    for (const [originalId, origin] of origins) {
      if (stored.has(originalId)) {
        count += 1;
        continue;
      }
      const currentId = currentByOriginal.get(originalId);
      if (!currentId) continue;
      const tower = gameState.towerSystem?.getTower(currentId);
      if (!tower) continue;
      if (tower.q !== origin.q || tower.r !== origin.r) count += 1;
    }
    return count;
  }

  function resolveMovementTokenOriginalId(towerId) {
    if (!towerId) return null;
    const remap = gameState.movementTokenIdRemap;
    if (remap instanceof Map && remap.has(towerId)) return remap.get(towerId);
    return towerId;
  }

  function isMovementTokenSessionStoredTower(storedTower) {
    if (!gameState.isMovementTokenMode || !storedTower?.movementTokenOriginalId) return false;
    const origins = gameState.movementTokenOrigins;
    if (!(origins instanceof Map)) return false;
    return origins.has(storedTower.movementTokenOriginalId);
  }

  function isMovementTokenTowerDisplaced(towerId) {
    if (!gameState.isMovementTokenMode || !towerId) return false;
    const origins = gameState.movementTokenOrigins;
    if (!(origins instanceof Map)) return false;
    const originalId = resolveMovementTokenOriginalId(towerId);
    if ((gameState.movementTokenStoredTowerIds || []).includes(originalId)) return true;
    const origin = origins.get(originalId);
    if (!origin) return false;
    const tower = gameState.towerSystem?.getTower(towerId);
    if (!tower) return false;
    return tower.q !== origin.q || tower.r !== origin.r;
  }

  /**
   * Whether moving towerId to (toQ, toR) is allowed under the token budget.
   * Moving back to origin is always allowed; new displacements need a free token slot.
   */
  function canMovementTokenAcceptMove(towerId, toQ, toR) {
    if (!gameState.isMovementTokenMode || !towerId) return false;
    const origins = gameState.movementTokenOrigins;
    if (!(origins instanceof Map)) return false;
    const originalId = resolveMovementTokenOriginalId(towerId);
    const origin = origins.get(originalId);
    if (!origin) return false;
    if ((gameState.movementTokenStoredTowerIds || []).includes(originalId)) return false;
    const wouldBeDisplaced = toQ !== origin.q || toR !== origin.r;
    if (!wouldBeDisplaced) return true;
    if (isMovementTokenTowerDisplaced(towerId)) return true;
    const available = Math.max(0, Math.floor(Number(gameState.movementTokenAvailableAtStart) || 0));
    return getMovementTokenPendingSpend() < available;
  }

  /** Whether storing towerId to inventory is allowed under the token budget. */
  function canMovementTokenAcceptStore(towerId) {
    if (!gameState.isMovementTokenMode || !towerId) return false;
    const origins = gameState.movementTokenOrigins;
    if (!(origins instanceof Map)) return false;
    const originalId = resolveMovementTokenOriginalId(towerId);
    if (!origins.has(originalId)) return false;
    if ((gameState.movementTokenStoredTowerIds || []).includes(originalId)) return false;
    if (isMovementTokenTowerDisplaced(towerId)) return true;
    const available = Math.max(0, Math.floor(Number(gameState.movementTokenAvailableAtStart) || 0));
    return getMovementTokenPendingSpend() < available;
  }

  function recordMovementTokenStore(towerId) {
    if (!towerId) return;
    const originalId = resolveMovementTokenOriginalId(towerId);
    if (!originalId) return;
    if (!Array.isArray(gameState.movementTokenStoredTowerIds)) {
      gameState.movementTokenStoredTowerIds = [];
    }
    if (!gameState.movementTokenStoredTowerIds.includes(originalId)) {
      gameState.movementTokenStoredTowerIds.push(originalId);
    }
    if (gameState.movementTokenIdRemap instanceof Map) {
      gameState.movementTokenIdRemap.delete(towerId);
    }
    const origin = gameState.movementTokenOrigins?.get?.(originalId);
    const list = gameState.player?.inventory?.storedTowers;
    const storedTower = Array.isArray(list) ? list[list.length - 1] : null;
    if (storedTower) {
      storedTower.movementTokenOriginalId = originalId;
      if (origin) {
        storedTower.movementTokenOriginQ = origin.q;
        storedTower.movementTokenOriginR = origin.r;
      }
    }
    ensureMovementTokenInventoryVisible();
  }

  /** After placing a session-stored tower back on the map. */
  function recordMovementTokenPlace(originalId, newTowerId) {
    if (!originalId || !newTowerId) return;
    gameState.movementTokenStoredTowerIds = (gameState.movementTokenStoredTowerIds || []).filter(
      (id) => id !== originalId
    );
    if (!(gameState.movementTokenIdRemap instanceof Map)) {
      gameState.movementTokenIdRemap = new Map();
    }
    gameState.movementTokenIdRemap.set(newTowerId, originalId);
  }

  function stripMovementTokenInventoryStamps() {
    const list = gameState.player?.inventory?.storedTowers;
    if (!Array.isArray(list)) return;
    for (const tower of list) {
      if (!tower) continue;
      delete tower.movementTokenOriginalId;
      delete tower.movementTokenOriginQ;
      delete tower.movementTokenOriginR;
    }
  }

  function ensureMovementTokenInventoryVisible() {
    if (typeof switchTab === 'function') switchTab('inventory');
    if (typeof switchInventorySubTab === 'function') switchInventorySubTab('items');
  }

  function snapshotMovementTokenOrigins() {
    const origins = new Map();
    const remap = new Map();
    const towers = gameState.towerSystem?.getAllTowers?.() || [];
    for (const tower of towers) {
      if (!tower?.id) continue;
      origins.set(tower.id, { q: tower.q, r: tower.r });
      remap.set(tower.id, tower.id);
    }
    gameState.movementTokenOrigins = origins;
    gameState.movementTokenIdRemap = remap;
    gameState.movementTokenStoredTowerIds = [];
    gameState.movementTokenAvailableAtStart = Math.max(
      0,
      Math.floor(Number(gameState.player.movementTokens) || 0)
    );
  }

  function clearMovementTokenSession() {
    stripMovementTokenInventoryStamps();
    gameState.movementTokenOrigins = null;
    gameState.movementTokenStoredTowerIds = [];
    gameState.movementTokenIdRemap = null;
    gameState.movementTokenAvailableAtStart = 0;
  }

  function spendMovementTokensForSession() {
    const n = getMovementTokenPendingSpend();
    if (n <= 0) return 0;
    gameState.player.movementTokens = Math.max(
      0,
      (gameState.player.movementTokens || 0) - n
    );
    for (let i = 0; i < n; i++) {
      gameState.runStats?.recordMovementTokenUse?.();
    }
    return n;
  }

  function syncMenuButton() {
    const settingsBtn = document.getElementById('settingsBtn');
    if (!settingsBtn) return;
    const blocked = !!(gameState.isMovementTokenMode || gameState.isTowerSellbackMode);
    settingsBtn.disabled = blocked;
    settingsBtn.setAttribute('aria-disabled', blocked ? 'true' : 'false');
    settingsBtn.classList.toggle('menu-btn-blocked', blocked);
    if (blocked) {
      settingsBtn.style.cursor = 'var(--cursor-x)';
      settingsBtn.style.pointerEvents = 'none';
      settingsBtn.style.opacity = '0.55';
    } else {
      settingsBtn.style.removeProperty('cursor');
      settingsBtn.style.removeProperty('pointer-events');
      settingsBtn.style.removeProperty('opacity');
    }
  }

  function showMovementInstructions() {
    hideMovementInstructions();

    const pending = getMovementTokenPendingSpend();
    const available = Math.max(
      0,
      Math.floor(
        Number(gameState.movementTokenAvailableAtStart ?? gameState.player.movementTokens) || 0
      )
    );
    const hasChanges = pending > 0;
    const tokenWord = pending === 1 ? 'Movement Token' : 'Movement Tokens';
    const spendLine = `Spend <strong style="color:#FFFFFF;">${pending}</strong> ${tokenWord} (out of <strong style="color:#FFFFFF;">${available}</strong> available.)`;

    const instructionDiv = document.createElement('div');
    instructionDiv.id = 'movementInstructions';
    instructionDiv.className = 'hud-panel hud-instruction-panel';
    instructionDiv.style.cssText = `
      position: absolute;
      bottom: 16px;
      left: 16px;
      color: white;
      z-index: 100000 !important;
      font-size: 16px;
      text-align: center;
    `;
    instructionDiv.innerHTML = `
      <div style="margin-bottom: 8px;"><strong>Reposition your towers</strong></div>
      <div style="font-size: 14px; color: #ccc; margin-bottom: 8px;">${spendLine}</div>
      <div style="font-size: 12px; color: #8aa0c8; margin-bottom: 12px;">Click or drag towers to reposition, right-click to store in inventory</div>
      <div style="display: flex; justify-content: center; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 5px;">
        <button id="cancelMovementModalBtn" class="cta-button" style="
          color: white;
          cursor: var(--cursor-default);
        ">Cancel repositioning</button>
        ${hasChanges ? `<button id="doneMovementModalBtn" class="cta-button cta-lime" style="
          color: white;
          cursor: var(--cursor-default);
        "></button>` : ''}
      </div>
    `;

    const cancelBtn = instructionDiv.querySelector('#cancelMovementModalBtn');
    cancelBtn.classList.add('upgrade-modal-btn');
    cancelBtn.style.setProperty('--btn-bg-hover', '#6b6b6b');
    cancelBtn.style.setProperty('--btn-border-hover', '#9a9a9a');
    cancelBtn.onclick = () => {
      handleCancelMovement();
    };

    const confirmBtn = instructionDiv.querySelector('#doneMovementModalBtn');
    if (confirmBtn) {
      // Same layout as upgrade-plan CTAs: label + icon + x{cost}
      const row = document.createElement('div');
      row.style.cssText = 'display: flex; align-items: center; justify-content: center; gap: 8px; white-space: nowrap;';

      const labelSpan = document.createElement('span');
      labelSpan.textContent = 'Confirm';
      labelSpan.style.fontSize = 'inherit';
      row.appendChild(labelSpan);

      const tokenImg = document.createElement('img');
      tokenImg.src = 'assets/images/items/movement_token.png';
      tokenImg.alt = '';
      tokenImg.style.cssText = 'width: 32px; height: auto; object-fit: contain; image-rendering: crisp-edges;';
      row.appendChild(tokenImg);

      const costSpan = document.createElement('span');
      costSpan.textContent = `x${pending}`;
      costSpan.style.color = '#4FC3F7';
      costSpan.style.fontWeight = 'bold';
      costSpan.style.fontSize = '24px';
      costSpan.style.textShadow = '0 0 25px rgba(0,0,0,.3), 0 0 10px rgba(0,0,0,.3), 0 0 5px rgba(0,0,0,.5)';
      costSpan.style.marginLeft = '-6px';
      costSpan.style.textTransform = 'none';
      row.appendChild(costSpan);

      confirmBtn.appendChild(row);
      confirmBtn.onclick = () => {
        handleDoneMovementMode();
      };
    }

    const canvasContainer = document.querySelector('.canvas-container');
    if (canvasContainer) {
      canvasContainer.appendChild(instructionDiv);
    } else {
      document.body.appendChild(instructionDiv);
    }
  }

  function hideMovementInstructions() {
    const instructionDiv = document.getElementById('movementInstructions');
    if (instructionDiv && instructionDiv.parentNode) {
      instructionDiv.parentNode.removeChild(instructionDiv);
    }
  }

  function showRepairInstructions() {
    hideRepairInstructions();
    const instructionDiv = document.createElement('div');
    instructionDiv.id = 'repairInstructions';
    instructionDiv.className = 'hud-panel hud-instruction-panel';
    instructionDiv.style.cssText = `
      position: absolute;
      bottom: 16px;
      left: 16px;
      color: white;
      z-index: 100000 !important;
      font-size: 16px;
      text-align: center;
    `;
    instructionDiv.innerHTML = `
      <div style="margin-bottom: 8px;"><strong>Click on a tower to repair it</strong></div>
      <div style="font-size: 14px; color: #ccc; margin-bottom: 10px;">Click Done if you are done repairing towers</div>
      <div style="display: flex; justify-content: center; margin-top: 5px;">
        <button id="doneRepairModalBtn" class="cta-button cta-yellow" style="
          color: white;
          cursor: var(--cursor-default);
        ">Done</button>
      </div>
    `;

    const doneBtn = instructionDiv.querySelector('#doneRepairModalBtn');
    doneBtn.classList.add('upgrade-modal-btn');
    doneBtn.style.setProperty('--btn-bg-hover', '#6b6b6b');
    doneBtn.style.setProperty('--btn-border-hover', '#9a9a9a');
    doneBtn.onclick = () => {
      handleDoneRepairMode();
    };

    const canvasContainer = document.querySelector('.canvas-container');
    if (canvasContainer) {
      canvasContainer.appendChild(instructionDiv);
    } else {
      document.body.appendChild(instructionDiv);
    }
  }

  function hideRepairInstructions() {
    const instructionDiv = document.getElementById('repairInstructions');
    if (instructionDiv && instructionDiv.parentNode) {
      instructionDiv.parentNode.removeChild(instructionDiv);
    }
  }

  function showPartsRecycleInstructions() {
    hidePartsRecycleInstructions();
    const instructionDiv = document.createElement('div');
    instructionDiv.id = 'partsRecycleInstructions';
    instructionDiv.className = 'hud-panel hud-instruction-panel';
    instructionDiv.style.cssText = `
      position: absolute;
      bottom: 16px;
      left: 16px;
      color: white;
      z-index: 100000 !important;
      font-size: 16px;
      text-align: center;
    `;
    instructionDiv.innerHTML = `
      <div style="margin-bottom: 8px;"><strong>Click on a broken tower to recycle it</strong></div>
      <div style="font-size: 14px; color: #ccc; margin-bottom: 10px;">Click Done if you are done recycling towers</div>
      <div style="display: flex; justify-content: center; margin-top: 5px;">
        <button id="donePartsRecycleModalBtn" class="cta-button cta-yellow" style="
          color: white;
          cursor: var(--cursor-default);
        ">Done</button>
      </div>
    `;

    const doneBtn = instructionDiv.querySelector('#donePartsRecycleModalBtn');
    doneBtn.classList.add('upgrade-modal-btn');
    doneBtn.style.setProperty('--btn-bg-hover', '#6b6b6b');
    doneBtn.style.setProperty('--btn-border-hover', '#9a9a9a');
    doneBtn.onclick = () => {
      handleDonePartsRecycleMode();
    };

    const canvasContainer = document.querySelector('.canvas-container');
    if (canvasContainer) {
      canvasContainer.appendChild(instructionDiv);
    } else {
      document.body.appendChild(instructionDiv);
    }
  }

  function hidePartsRecycleInstructions() {
    const instructionDiv = document.getElementById('partsRecycleInstructions');
    if (instructionDiv && instructionDiv.parentNode) {
      instructionDiv.parentNode.removeChild(instructionDiv);
    }
  }

  function handleDoneRepairMode() {
    if (!gameState.isRepairSelectionMode) return;
    setRepairSelectionMode(false);
    gameState.isUpgradeSelectionMode = false;
    document.body.classList.remove('upgrade-selection-mode');
    resumeUnlessPausedByPlayer({ withAudio: false });
    if (window.syncPauseButton) window.syncPauseButton();
    if (window.updateInventory) window.updateInventory();
    if (window.updateUI) window.updateUI();
  }

  function handleDonePartsRecycleMode() {
    if (!gameState.isPartsRecycleMode) return;
    setPartsRecycleMode(false);
    gameState.isUpgradeSelectionMode = false;
    document.body.classList.remove('upgrade-selection-mode');
    resumeUnlessPausedByPlayer({ withAudio: false });
    if (window.syncPauseButton) window.syncPauseButton();
    if (window.updateInventory) window.updateInventory();
    if (window.updateUI) window.updateUI();
  }

  /** Exit movement mode after spending tokens for net moves; stay paused so the player can chain tokens or Resume. */
  function handleDoneMovementMode() {
    if (!gameState.isMovementTokenMode) return;
    spendMovementTokensForSession();
    setMovementTokenMode(false);
    hideMovementInstructions();
    if (window.syncPauseButton) window.syncPauseButton();
    if (window.updateInventory) window.updateInventory();
    if (window.updateUI) window.updateUI();
    if (gameState.waveSystem) gameState.waveSystem.updateClearAllButtonVisibility();
  }

  function syncInventoryTargetModeTabLocks() {
    const repairPartsLock = !!(gameState.isRepairSelectionMode || gameState.isPartsRecycleMode);
    const movementLock = !!gameState.isMovementTokenMode;
    const shopTabBtn = document.querySelector('.tab-button[data-tab="shop"]');
    if (shopTabBtn) {
      shopTabBtn.style.cursor = (repairPartsLock || movementLock) ? 'var(--cursor-x)' : '';
      shopTabBtn.setAttribute('aria-disabled', (repairPartsLock || movementLock) ? 'true' : 'false');
    }
    const inventoryTabBtn = document.querySelector('.tab-button[data-tab="inventory"]');
    if (inventoryTabBtn) {
      // Inventory stays usable in movement mode so session-stored towers can be re-placed.
      inventoryTabBtn.style.cursor = '';
      inventoryTabBtn.setAttribute('aria-disabled', 'false');
    }
    const artifactsBtn = document.querySelector('#inventoryTab .shop-sub-tab-button[data-inventory-sub-tab="artifacts"]');
    if (artifactsBtn) {
      artifactsBtn.style.cursor = (repairPartsLock || movementLock) ? 'var(--cursor-x)' : '';
      artifactsBtn.setAttribute('aria-disabled', (repairPartsLock || movementLock) ? 'true' : 'false');
    }
    document.querySelectorAll('#inventoryTab .shop-sub-tab-button[data-inventory-sub-tab]').forEach((btn) => {
      if (movementLock && btn.dataset.inventorySubTab !== 'items') {
        btn.style.cursor = 'var(--cursor-x)';
        btn.setAttribute('aria-disabled', 'true');
      } else if (btn.dataset.inventorySubTab !== 'artifacts') {
        btn.style.cursor = '';
        btn.setAttribute('aria-disabled', 'false');
      }
    });
    document.querySelectorAll('#shopTab .shop-sub-tab-button[data-shop-sub-tab]').forEach((btn) => {
      if (movementLock) {
        btn.style.cursor = 'var(--cursor-x)';
        btn.setAttribute('aria-disabled', 'true');
      } else {
        btn.style.cursor = '';
        btn.setAttribute('aria-disabled', 'false');
      }
    });
    const startWaveBtn = document.getElementById('startWaveBtn');
    if (startWaveBtn) {
      if (repairPartsLock || movementLock) {
        startWaveBtn.dataset.repairLocked = '1';
        startWaveBtn.disabled = true;
        startWaveBtn.style.cursor = 'var(--cursor-x)';
      } else if (startWaveBtn.dataset.repairLocked === '1') {
        delete startWaveBtn.dataset.repairLocked;
        startWaveBtn.disabled = false;
        startWaveBtn.style.cursor = 'var(--cursor-default)';
      }
    }
  }

  function setMovementTokenMode(active) {
    const on = !!active;
    if (on) {
      gameState.inputHandler?.releaseHeldInventoryOnGameplayInterrupt?.();
    }
    gameState.isMovementTokenMode = on;
    if (on) {
      snapshotMovementTokenOrigins();
    } else {
      clearMovementTokenSession();
      // Hide rotation arrows when the movement-token action finishes.
      gameState.selectedTowerId = null;
      gameState.inputHandler?.clearTowerPierceDwell?.();
      gameState.renderer?.arrowHoverState?.clear?.();
    }
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('movement-token-mode', on);
      syncInventoryTargetModeTabLocks();
    }
    syncCancelMovementButton();
  }

  function setRepairSelectionMode(active) {
    if (active) {
      gameState.inputHandler?.releaseHeldInventoryOnGameplayInterrupt?.();
    }
    gameState.isRepairSelectionMode = !!active;
    document.body.classList.toggle('repair-selection-mode', !!active);
    if (active) {
      showRepairInstructions();
    } else {
      hideRepairInstructions();
    }
    syncInventoryTargetModeTabLocks();
  }

  function setPartsRecycleMode(active) {
    if (active) {
      gameState.inputHandler?.releaseHeldInventoryOnGameplayInterrupt?.();
    }
    gameState.isPartsRecycleMode = !!active;
    document.body.classList.toggle('parts-recycle-mode', !!active);
    if (active) {
      showPartsRecycleInstructions();
    } else {
      hidePartsRecycleInstructions();
    }
    syncInventoryTargetModeTabLocks();
  }

  function handleCancelMovement() {
    if (!gameState.isMovementTokenMode) return;
    if (getMovementTokenPendingSpend() > 0) {
      revertMovementTokenSession();
    }
    setMovementTokenMode(false);
    hideMovementInstructions();
    if (window.updateInventory) window.updateInventory();
    if (window.updateUI) window.updateUI();
    if (gameState.waveSystem) gameState.waveSystem.updateClearAllButtonVisibility();

    // Only auto-resume if the player did not manually pause first
    resumeUnlessPausedByPlayer({ withAudio: true });
    if (window.syncPauseButton) window.syncPauseButton();
  }

  /**
   * Restore every session tower to its snapshot origin without spending tokens.
   * Removes all session towers from the map/inventory first so swaps can be undone safely.
   */
  function revertMovementTokenSession() {
    const origins = gameState.movementTokenOrigins;
    if (!(origins instanceof Map) || origins.size === 0) return;

    const remap = gameState.movementTokenIdRemap instanceof Map
      ? gameState.movementTokenIdRemap
      : new Map();
    const storedIds = new Set(gameState.movementTokenStoredTowerIds || []);
    /** @type {Map<string, string>} originalId → current map id */
    const currentByOriginal = new Map();
    for (const [currentId, originalId] of remap) {
      currentByOriginal.set(originalId, currentId);
    }

    const restores = [];
    for (const [originalId, origin] of origins) {
      let data = null;
      let direction = 0;

      if (storedIds.has(originalId)) {
        const list = gameState.player?.inventory?.storedTowers;
        if (Array.isArray(list)) {
          const idx = list.findIndex((t) => t?.movementTokenOriginalId === originalId);
          if (idx >= 0) {
            data = { ...list[idx] };
            delete data.movementTokenOriginalId;
            delete data.movementTokenOriginQ;
            delete data.movementTokenOriginR;
            list.splice(idx, 1);
          }
        }
      } else {
        const currentId = currentByOriginal.get(originalId);
        const tower = currentId ? gameState.towerSystem?.getTower(currentId) : null;
        if (tower) {
          direction = tower.direction || 0;
          data = {
            type: tower.type,
            rangeLevel: tower.rangeLevel,
            powerLevel: tower.powerLevel,
            shield: tower.shield ? { ...tower.shield } : null,
            sentinelMode: tower.sentinelMode,
            perimeterRing: tower.perimeterRing,
            chargeTargetDistance: tower.chargeTargetDistance,
            chargeMode: tower.chargeMode,
            runStatsInstanceId: tower.runStatsInstanceId ?? null,
          };
          gameState.towerSystem?.removeTower(currentId);
        }
      }

      if (data) {
        restores.push({
          originalId,
          q: origin.q,
          r: origin.r,
          direction,
          data,
        });
      }
    }

    const newRemap = new Map();
    for (const item of restores) {
      const towerId = gameState.towerSystem?.placeTower(
        item.q,
        item.r,
        item.direction,
        item.data.type,
        true,
        item.data
      );
      if (towerId) {
        newRemap.set(towerId, item.originalId);
        gameState.towerSystem?.updateTowerAffectedHexes?.(towerId);
      }
    }

    gameState.movementTokenStoredTowerIds = [];
    gameState.movementTokenIdRemap = newRemap;
    gameState.selectedTowerId = null;
    gameState.inputHandler?.clearTowerPierceDwell?.();
    gameState.renderer?.arrowHoverState?.clear?.();
  }

  function isMovementTokenAllowedInteraction(target) {
    if (!target?.closest) return false;
    if (target.closest('#pauseBtn')) return true;
    if (target.closest('#movementInstructions')) return true;
    if (target.closest('#cancelMovementModalBtn')) return true;
    if (target.closest('#doneMovementModalBtn')) return true;
    if (target.closest('#gameCanvas')) return true;
    // Session-stored towers (and inventory chrome) stay interactive so they can be re-placed.
    if (target.closest('.tab-button[data-tab="inventory"]')) return true;
    if (target.closest('#inventoryTab')) return true;
    return false;
  }

  function handleMovementTokenBlockedInteraction(e) {
    if (!gameState.isMovementTokenMode) return;
    if (isMovementTokenAllowedInteraction(e.target)) return;
    // Block side-panel / shop / inventory while repositioning (tabs are also locked).
    const sidePanel = e.target.closest?.('.side-panel');
    if (!sidePanel) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  document.addEventListener('click', handleMovementTokenBlockedInteraction, true);
  document.addEventListener('mousedown', handleMovementTokenBlockedInteraction, true);

  /** After a tower is repositioned, stored, or re-placed; refresh Cancel/Confirm panel. */
  function onMovementTokenSessionChanged() {
    if (!gameState.isMovementTokenMode) return;
    if (window.syncCancelMovementButton) window.syncCancelMovementButton();
    if (window.updateInventory) window.updateInventory();
  }

  /** Resume button while in movement mode: spend for net moves (if any), exit mode, continue the wave */
  function finalizeMovementTokenOnResume() {
    if (!gameState.isMovementTokenMode) return;
    if (getMovementTokenPendingSpend() > 0) {
      spendMovementTokensForSession();
    }
    setMovementTokenMode(false);
    hideMovementInstructions();
    if (window.updateInventory) window.updateInventory();
    if (window.updateUI) window.updateUI();
    if (gameState.waveSystem) gameState.waveSystem.updateClearAllButtonVisibility();
    // Explicit Resume click always continues the wave
    if (window.gameLoop?.isPaused && window.resumeGameWithAudio) {
      window.resumeGameWithAudio({ force: true });
      if (window.syncPauseButton) window.syncPauseButton();
    }
  }
  gameState.getMovementTokenPendingSpend = getMovementTokenPendingSpend;
  gameState.isMovementTokenTowerDisplaced = isMovementTokenTowerDisplaced;
  gameState.isMovementTokenSessionStoredTower = isMovementTokenSessionStoredTower;
  gameState.canMovementTokenAcceptMove = canMovementTokenAcceptMove;
  gameState.canMovementTokenAcceptStore = canMovementTokenAcceptStore;
  gameState.recordMovementTokenStore = recordMovementTokenStore;
  gameState.recordMovementTokenPlace = recordMovementTokenPlace;
  gameState.onMovementTokenSessionChanged = onMovementTokenSessionChanged;
  gameState.finalizeMovementTokenOnResume = finalizeMovementTokenOnResume;

  // Store globally for debugging
  window.gameState = gameState;
  initTowerStatusPanel();
  initSentinelModeUI(gameState);
  initPerimeterModeUI(gameState);
  initChargeModeUI(gameState);
  initTokenVoucherUI();
  initAutoShieldsUI();
  initAutoSuppressionUI();
  window.renderer = gameState.renderer;
  window.gameLoop = gameLoop;
  window.applyWaveJumpAfterVictory = applyWaveJumpAfterVictory;
  window.openSplashScreen = openSplashScreen;
  gameState.persistMeta = () => {
    saveUserSettings();
    void saveGame(gameState, null);
  };
  window.updateInventory = updateInventory;
  window.switchTab = switchTab;
  window.switchInventorySubTab = switchInventorySubTab;
  window.buyTower = buyTower;
  window.buySuppressionBomb = buySuppressionBomb;
  window.buyEmp = buyEmp;
  window.buyHexelixir = buyHexelixir;
  window.buyTimepiece = buyTimepiece;
  window.buyTownHealthUpgrade = buyTownHealthUpgrade;
  window.buyUpgradePlan = buyUpgradePlan;
  window.buyMovementToken = buyMovementToken;
  window.applyTowerRepairFromInventory = applyTowerRepairFromInventory;
  window.applyPartsVoucherFromInventory = applyPartsVoucherFromInventory;
  window.promptDestroyBrokenInventoryTower = promptDestroyBrokenInventoryTower;
  window.destroyBrokenTowerFromInventory = destroyBrokenTowerFromInventory;
  window.updateUI = updateUI;
  window.saveUserSettings = saveUserSettings;
  window.handleGameOver = handleGameOver;
  window.repairHexfireAutosave = () => repairStoredSave(null);
  window.repairHexfireSaveSlot = (slot) => repairStoredSave(slot);
  window.stripHexfireDungeonEntrancesFromAutosave = () => stripDungeonEntrancesFromStoredSave(null);
  window.stripHexfireDungeonEntrancesFromSaveSlot = (slot) => stripDungeonEntrancesFromStoredSave(slot);
  // High-frequency callers (e.g. fire ignite/extinguish loops) should call this instead of
  // updateUI() directly: it coalesces N calls per frame down to a single updateUI() pass.
  // Avoids DOM thrash when many fires change state in rapid succession during a wave.
  // Additionally throttled to ~10 Hz: during active waves fires change state nearly every
  // tick, which made the "coalesced" refresh run the full updateUI() DOM pass at 60 Hz.
  // Direct updateUI() calls (user interactions, purchases, etc.) remain immediate.
  let _uiRefreshPending = false;
  let _uiRefreshLastRun = 0;
  const UI_REFRESH_MIN_INTERVAL_MS = 100;
  window.scheduleUIRefresh = () => {
    if (_uiRefreshPending) return;
    _uiRefreshPending = true;
    const run = () => {
      _uiRefreshPending = false;
      _uiRefreshLastRun = performance.now();
      updateUI();
    };
    const elapsed = performance.now() - _uiRefreshLastRun;
    if (elapsed >= UI_REFRESH_MIN_INTERVAL_MS) {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, UI_REFRESH_MIN_INTERVAL_MS - elapsed);
    }
  };
  window.updateShop = updateShop;
  window.updatePowerUpPanel = updatePowerUpPanel;
  window.updateTempPowerUpPanel = updateTempPowerUpPanel;
  window.updateBottomEdgePowerUps = updateBottomEdgePowerUps;
  window.updateTempPowerUpCountdowns = updateTempPowerUpCountdowns;
  window.syncPauseButton = syncPauseButton;
  window.syncCancelMovementButton = syncCancelMovementButton;
  window.syncMenuButton = syncMenuButton;
  window.setMovementTokenMode = setMovementTokenMode;
  window.pauseGameWithAudio = pauseGameWithAudio;
  window.restoreActionPauseLoop = restoreActionPauseLoop;
  window.resumeGameWithAudio = resumeGameWithAudio;
  window.resumeGameSilently = resumeGameSilently;
  window.resumeUnlessPausedByPlayer = resumeUnlessPausedByPlayer;
  window.resumeGameAfterModalClose = resumeGameAfterModalClose;
  window.updateFpsCounterVisibility = updateFpsCounterVisibility;
  window.showMovementInstructions = showMovementInstructions;
  window.hideMovementInstructions = hideMovementInstructions;
  window.showRepairInstructions = showRepairInstructions;
  window.hideRepairInstructions = hideRepairInstructions;
  window.showPartsRecycleInstructions = showPartsRecycleInstructions;
  window.hidePartsRecycleInstructions = hidePartsRecycleInstructions;
  window.createTowerIconHTML = createTowerIconHTML;
  window.alignInventorySpinTurretPivot = alignInventorySpinTurretPivot;
  
  // Debug flag functions
  window.toggleDebugMode = () => {
    CONFIG.DEBUG_MODE = !CONFIG.DEBUG_MODE;
    if (CONFIG.DEBUG_MODE) gameState.runStats?.markDebugModeUsed?.();
    saveUserSettings();
    updateSettingsUI();
    console.log(`Debug mode: ${CONFIG.DEBUG_MODE ? 'ON' : 'OFF'}`);
  };
  window.setDebugMode = (enabled) => {
    CONFIG.DEBUG_MODE = enabled;
    if (CONFIG.DEBUG_MODE) gameState.runStats?.markDebugModeUsed?.();
    updateDebugPanelVisibility();
    console.log(`Debug mode: ${CONFIG.DEBUG_MODE ? 'ON' : 'OFF'}`);
  };
  window.grantTempPowerUp = grantTempPowerUp;
  window.listTempPowerUps = listTempPowerUps;
  
  // Tower movement flag functions
  window.toggleTowerMovement = () => {
    CONFIG.ALLOW_TOWER_MOVEMENT_MID_WAVE = !CONFIG.ALLOW_TOWER_MOVEMENT_MID_WAVE;
    console.log(`Mid-wave tower movement: ${CONFIG.ALLOW_TOWER_MOVEMENT_MID_WAVE ? 'ON' : 'OFF'}`);
  };
  window.setTowerMovement = (enabled) => {
    CONFIG.ALLOW_TOWER_MOVEMENT_MID_WAVE = enabled;
    console.log(`Mid-wave tower movement: ${CONFIG.ALLOW_TOWER_MOVEMENT_MID_WAVE ? 'ON' : 'OFF'}`);
  };
  
  // Map scroll debugging functions
  window.getScrollState = () => {
    const mapScrollSystem = gameState.inputHandler?.getMapScrollSystem();
    return mapScrollSystem ? mapScrollSystem.getScrollState() : null;
  };
  window.toggleScrollDebug = () => {
    const mapScrollSystem = gameState.inputHandler?.getMapScrollSystem();
    if (mapScrollSystem) {
      mapScrollSystem.setDebugMode(!mapScrollSystem.debugMode);
    }
  };
  window.resetScroll = () => {
    const mapScrollSystem = gameState.inputHandler?.getMapScrollSystem();
    if (mapScrollSystem) {
      mapScrollSystem.reset();
    }
  };
  
  
  // Start game loop
  gameLoop.start();
  
  
  // Setup UI
  setupUI();
  
  // Tutorial mode: show floating notification when user clicks a blocked element (red X cursor)
  function showTutorialBlockedNotification(clientX, clientY) {
    const el = document.createElement('div');
    el.className = 'tutorial-blocked-notification';
    el.textContent = 'Please follow the next tutorial step';
    document.body.appendChild(el);
    const rect = el.getBoundingClientRect();
    const edgePadding = 8;
    const minCenterX = rect.width / 2 + edgePadding;
    const maxCenterX = window.innerWidth - rect.width / 2 - edgePadding;
    const clampedX = Math.max(minCenterX, Math.min(maxCenterX, clientX));
    const topY = clientY - 80;
    const clampedY = Math.max(edgePadding, Math.min(window.innerHeight - rect.height - edgePadding, topY));
    el.style.left = `${clampedX}px`;
    el.style.top = `${clampedY}px`;
    requestAnimationFrame(() => el.classList.add('tutorial-blocked-notification-visible'));
    setTimeout(() => {
      el.classList.add('tutorial-blocked-notification-fade');
      setTimeout(() => el.remove(), 1500); // Match fade transition duration
    }, 1200); // Visible 3x longer before fade starts
  }
  gameState.showTutorialBlockedNotification = showTutorialBlockedNotification;

  // Tutorial mode: block all clicks and mousedowns except restart, exit, or current step target
  function jumpToTutorialStep(next) {
    setTutorialProgress(next);
    saveTutorialState(gameState);
    requestAnimationFrame(() => updateTutorialArrow());
  }

  // Repeat purchases after the shield lesson skip the confirm dialog and the inventory-tab step.
  function tutorialQuickBuy(buyFn, nextStep) {
    const before = Number(gameState.player.currency) || 0;
    buyFn();
    if ((Number(gameState.player.currency) || 0) < before) {
      if (window.AudioManager) window.AudioManager.playSFX('purchase');
      jumpToTutorialStep(nextStep);
    }
  }

  function handleTutorialInputBlock(e) {
    if (!gameState.tutorialMode) return;
    const target = e.target;
    if (isItemRevealEventTarget(target)) return;
    // Tower statistics glass is never part of the tutorial, including on an allowed card.
    if (target.closest?.('.tower-details-btn') || target.closest?.('.tower-settings-gear') || target.closest?.('.inventory-tower-upgrade-shortcut')) {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'click') showTutorialBlockedNotification(e.clientX, e.clientY);
      return;
    }
    const stepIndex = getTutorialProgress();
    // Tutorial complete (past last step) - allow all interactions
    if (stepIndex >= TUTORIAL_STEPS.length) return;
    const step = getTutorialStep(stepIndex);
    const dismissBtn = tutorialDismissButtonFromEvent(e);
    if (
      dismissBtn &&
      ((dismissBtn.id === 'tutorialContinueBtn' && step?.centered) ||
        (dismissBtn.id === 'tutorialArrowContinueBtn' && step?.buttonText))
    ) {
      return;
    }
    // Always allow restart and exit tutorial buttons
    if (target.closest('#tutorialStartOverBtn') || target.closest('#exitTutorialBtn')) {
      return; // Allow through
    }
    // Step 23 (confirm button): advance when user clicks confirm (modal is open)
    if (stepIndex === 22 && (target.id === 'confirmOkBtn' || target.closest('#confirmOkBtn'))) {
      if (e.type === 'click') {
        setTimeout(() => {
          setTutorialProgress(23);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
        }, 0);
      }
      return; // Allow through - modal will process purchase
    }
    // Step 33 (movement-token purchase confirm): advance to the inventory tab
    if (stepIndex === 33 && (target.id === 'confirmOkBtn' || target.closest('#confirmOkBtn'))) {
      if (e.type === 'click') {
        setTimeout(() => {
          setTutorialProgress(34);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
        }, 0);
      }
      return; // Allow through - modal will process purchase
    }
    // Step 36 (movement-token Continue): advance to dragging the jet
    if (stepIndex === 36 && (target.id === 'confirmOkBtn' || target.closest('#confirmOkBtn'))) {
      if (e.type === 'click') {
        setTimeout(() => {
          setTutorialProgress(37);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
        }, 0);
      }
      return; // Allow through - modal starts repositioning
    }
    // Step 44 (upgrade-plan confirm): advance to the inventory tab step
    if (stepIndex === 44 && (target.id === 'confirmOkBtn' || target.closest('#confirmOkBtn'))) {
      if (e.type === 'click') {
        setTimeout(() => {
          setTutorialProgress(45);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
        }, 0);
      }
      return; // Allow through - modal will process purchase
    }
    // Step 56 (suppression-bomb confirm): advance to the inventory tab step
    if (stepIndex === 56 && (target.id === 'confirmOkBtn' || target.closest('#confirmOkBtn'))) {
      if (e.type === 'click') {
        setTimeout(() => {
          setTutorialProgress(57);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
        }, 0);
      }
      return; // Allow through - modal will process purchase
    }
    // Step 65 (water-pressure confirm): advance to the bottom-of-screen power-up
    if (stepIndex === 65 && (target.id === 'confirmOkBtn' || target.closest('#confirmOkBtn'))) {
      if (e.type === 'click') {
        setTimeout(() => {
          setTutorialProgress(66);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
        }, 0);
      }
      return; // Allow through - modal will process purchase
    }
    // Steps 47, 49, 50: only the named upgrade control may be clicked
    if (stepIndex === 47 || stepIndex === 49 || stepIndex === 50) {
      const allowedUpgradeClick =
        (stepIndex === 47 && target.closest('#upgradeSelectTowerBtn')) ||
        (stepIndex === 49 && target.closest('#upgrade-choice-range')) ||
        (stepIndex === 50 && target.closest('#upgradeConfirmBtn'));
      const inUpgradeUi =
        target.closest('.modal-overlay') ||
        target.closest('#towerUpgradePopupOverlay') ||
        target.closest('#mapSelectionInstructions') ||
        target.closest('#skipUpgradeBtn');
      if (allowedUpgradeClick) {
        if (e.type === 'click') {
          const next = stepIndex + 1;
          setTimeout(() => {
            if (!gameState.tutorialMode || getTutorialProgress() !== stepIndex) return;
            setTutorialProgress(next);
            saveTutorialState(gameState);
            requestAnimationFrame(() => updateTutorialArrow());
          }, 0);
        }
        return;
      }
      if (inUpgradeUi) {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'click') showTutorialBlockedNotification(e.clientX, e.clientY);
        return;
      }
    }
    // Movement-token purchase and Continue: Cancel and the backdrop stay locked.
    if (
      (stepIndex === 33 || stepIndex === 36) &&
      (target.closest('#confirmCancelBtn') || target.id === 'confirmModal')
    ) {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'click') showTutorialBlockedNotification(e.clientX, e.clientY);
      return;
    }
    // Allow buttons inside modals (e.g. Confirm/Cancel in confirm modal when restarting/exiting tutorial)
    if (target.closest('.modal-overlay.active')) {
      return; // Allow through
    }
    // Step 22: overlay over shield - click opens modal, advance to step 23 (confirm button)
    if (stepIndex === 21 && (target.id === 'tutorialShieldOverlay' || target.closest('#tutorialShieldOverlay'))) {
      if (e.type === 'click') {
        e.preventDefault();
        e.stopPropagation();
        (async () => {
          const cost = getShieldShopCost(1, getShieldPurchasesForLevel(gameState, 1), gameState);
          const confirmPromise = showConfirmModal({
            title: 'Purchase Shield?',
            message: '',
            confirmText: 'Purchase',
            cancelText: 'Cancel',
            itemIcon: `<img src="assets/images/items/${getShieldItemSpriteFilename(1)}" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
            cost: cost,
            maxQuantity: 1,
            lockQuantity: true,
          });
          setTutorialProgress(22);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
          const confirmed = await confirmPromise;
          const qty = shopPurchaseQty(confirmed);
          if (qty) {
            buyShopItemTimes(qty, () => buyShield(1));
          } else {
            setTutorialProgress(21);
            saveTutorialState(gameState);
            requestAnimationFrame(() => updateTutorialArrow());
          }
        })();
      }
      return;
    }
    // Steps 58–59: drag the suppression bomb. Advance off the inventory card once the drag starts.
    if (
      (stepIndex === 58 || stepIndex === 59) &&
      target.closest('#suppression-bomb-to-place-level-1')
    ) {
      if (stepIndex === 58 && e.type === 'mousedown') {
        setTimeout(() => {
          if (!gameState.tutorialMode || getTutorialProgress() !== 58) return;
          setTutorialProgress(59);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
        }, 0);
      }
      return;
    }
    // Allow current step target (arrow-pointing-at-element steps)
    if (step && step.target && (target.matches(step.target) || target.closest(step.target))) {
      if (stepIndex === 52 && !gameState.tutorialBombClusterReady) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (e.type === 'click') {
        // Step 6: don't advance on click - we advance when tower is placed on placement hex
        if (step.placementHex) {
          return; // Allow through (drag/drop), no advance
        }
        // Step 5 (sidebar toggle): defer advance so toggle runs first and opens sidebar, then we save with sidebar expanded
        if (step.target === '#sidePanelToggle' && stepIndex === 4) {
          setTimeout(() => {
            setTutorialProgress(stepIndex + 1);
            saveTutorialState(gameState);
            switchTab('inventory'); // Step 6 needs inventory tab visible for tower placement
            requestAnimationFrame(() => updateTutorialArrow());
          }, 0);
          return; // Allow through - toggle will open sidebar
        }
        // Step 16 (pause button): advance when user clicks Pause
        if (step.target === '#pauseBtn' && stepIndex === 16) {
          setTimeout(() => {
            setTutorialProgress(stepIndex + 1);
            saveTutorialState(gameState);
            requestAnimationFrame(() => updateTutorialArrow());
          }, 0);
          return; // Allow through - pause button will pause the game
        }
        // Step 17 (sidebar toggle): programmatically open sidebar and advance (prevent toggle's handler from running)
        if (step.target === '#sidePanelToggle' && stepIndex === 18) {
          e.preventDefault();
          e.stopPropagation();
          if (window.toggleSidebar) window.toggleSidebar(true);
          setTutorialProgress(stepIndex + 1);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
          return;
        }
        // Step 18 (shop tab): allow click to switch to shop, advance to step 19
        if (step.target === '#shopTabBtn' && stepIndex === 19) {
          setTimeout(() => {
            setTutorialProgress(stepIndex + 1);
            saveTutorialState(gameState);
            requestAnimationFrame(() => updateTutorialArrow());
          }, 0);
          return; // Allow through - tab click will switch to shop
        }
        // Steps 21, 31, 42, and 54 (shop sub-tabs): only Items click advances
        if (step.target === '.shop-sub-tabs' && (stepIndex === 20 || stepIndex === 31 || stepIndex === 42 || stepIndex === 54)) {
          const subTabBtn = target.closest('.shop-sub-tab-button');
          if (subTabBtn && subTabBtn.dataset.shopSubTab === 'items') {
            e.preventDefault();
            e.stopPropagation();
            switchShopSubTab('items');
            setTimeout(() => {
              setTutorialProgress(stepIndex + 1);
              saveTutorialState(gameState);
              const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
              const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
              if (towersBtn) towersBtn.classList.add('tutorial-disabled');
              if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
              requestAnimationFrame(() => updateTutorialArrow());
            }, 0);
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        // Step 22 (shield purchase): advance when clicked, open modal first then advance
        if (step.target === '#shield-1-shop' && stepIndex === 21) {
          const shieldEl = target.closest('#shield-1-shop');
          if (shieldEl) {
            e.preventDefault();
            e.stopPropagation();
            (async () => {
              const cost = getShieldShopCost(1, getShieldPurchasesForLevel(gameState, 1), gameState);
              const confirmPromise = showConfirmModal({
                title: 'Purchase Shield?',
                message: '',
                confirmText: 'Purchase',
                cancelText: 'Cancel',
                itemIcon: `<img src="assets/images/items/${getShieldItemSpriteFilename(1)}" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
                cost: cost,
                maxQuantity: 1,
                lockQuantity: true,
              });
              setTutorialProgress(22);
              saveTutorialState(gameState);
              requestAnimationFrame(() => updateTutorialArrow());
              const confirmed = await confirmPromise;
              const qty = shopPurchaseQty(confirmed);
              if (qty) {
                buyShopItemTimes(qty, () => buyShield(1));
              } else {
                setTutorialProgress(21);
                saveTutorialState(gameState);
                requestAnimationFrame(() => updateTutorialArrow());
              }
            })();
            return;
          }
        }
        // Step 24 (inventory tab): advance when user clicks inventory tab
        if (stepIndex === 23) {
          setTimeout(() => {
            setTutorialProgress(stepIndex + 1);
            saveTutorialState(gameState);
            requestAnimationFrame(() => updateTutorialArrow());
          }, 0);
          return; // Allow through - switchTab will run
        }
        // Step 34 (inventory tab after the movement-token purchase): advance when user clicks inventory
        if (stepIndex === 34) {
          setTimeout(() => {
            setTutorialProgress(35);
            saveTutorialState(gameState);
            requestAnimationFrame(() => updateTutorialArrow());
          }, 0);
          return; // Allow through - switchTab will run
        }
        // Step 25 (shield in inventory): advance when user clicks shield
        if (stepIndex === 24) {
          setTimeout(() => {
            setTutorialProgress(stepIndex + 1);
            saveTutorialState(gameState);
            requestAnimationFrame(() => updateTutorialArrow());
          }, 0);
          return; // Allow through - selectShieldForPlacement will run
        }
        // Step 12 (Start Wave): allow click to start wave; step 13 advances when first fire is extinguished
        if (step.target === '#startWaveBtn' && stepIndex === 11) {
          return; // Allow through - button will start the wave; no advance yet
        }
        // Step 13 (Pause button): advance to step 14 when user clicks Pause; game pauses via button
        if (step.target === '#pauseBtn' && stepIndex === 12) {
          setTutorialProgress(stepIndex + 1);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
          return; // Allow through - button will pause the game
        }
        // Step 15 (Resume button): advance to step 16 when clicked; button's onclick will resume
        if (step.target === '#pauseBtn' && stepIndex === 14) {
          setTutorialProgress(stepIndex + 1);
          saveTutorialState(gameState);
          // Step 16 fire sequence: first ignite all spawner-adjacent hexes, then right-edge path hexes (1s between each)
          // Only ignite when tutorial wave is active and not paused
          const fireSystem = gameState.fireSystem;
          if (fireSystem) {
            for (const h of TUTORIAL_STEP13_SPAWNER_ADJACENT_HEXES) {
              fireSystem.igniteHex(h.q, h.r, CONFIG.FIRE_TYPE_CINDER, true);
            }
            let delay = 1000;
            for (const h of TUTORIAL_STEP13_RIGHT_EDGE_HEXES) {
              setTimeout(() => {
                if (window.gameLoop?.isPaused || gameState.isPaused) return; // Don't ignite when paused
                if (gameState.fireSystem) gameState.fireSystem.igniteHex(h.q, h.r, CONFIG.FIRE_TYPE_CINDER, true);
              }, delay);
              delay += 1000;
            }
          }
          requestAnimationFrame(() => updateTutorialArrow());
          return; // Allow through - button will resume the game
        }
        // Step 28 (Resume button): hide arrow, show water tank bubble; step 29 begins after water tank explodes
        if (step.target === '#pauseBtn' && stepIndex === 27) {
          gameState.tutorialStep28ResumeClicked = true;
          setTimeout(() => {
            const arrow = document.getElementById('tutorialArrow');
            if (arrow) arrow.style.display = 'none';
            showTutorialWaterTankBubble();
          }, 0);
          return; // Allow through - button will resume; grove-fire sequence starts after explosion
        }
        // Step 29 (Pause): advance when user clicks Pause after grove catches fire
        if (step.target === '#pauseBtn' && stepIndex === 29) {
          setTutorialProgress(30);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
          return; // Allow through - button will pause the game
        }
        // Repeat shop lessons (30, 41, 53, 62): open straight onto the sub-tab, skipping its click step
        if (step.target === '#shopTabBtn' && (stepIndex === 30 || stepIndex === 41 || stepIndex === 53 || stepIndex === 62)) {
          setTimeout(() => jumpToTutorialStep(stepIndex + 2), 0);
          return;
        }
        // Step 32 (movement token): lock the purchase to one token, then confirm
        if (step.target === '#movement-token-shop' && stepIndex === 32) {
          const tokenEl = target.closest('#movement-token-shop');
          if (tokenEl) {
            e.preventDefault();
            e.stopPropagation();
            if (e.type !== 'click') return;
            tutorialQuickBuy(() => buyMovementToken(1), 35);
            return;
          }
        }
        // Step 35 (use the token): open the reposition dialog. Cancel stays on this step.
        if (step.target === '#movement-token-inventory' && stepIndex === 35) {
          const tokenInv = target.closest('#movement-token-inventory');
          if (tokenInv && e.type === 'click') {
            e.preventDefault();
            e.stopPropagation();
            (async () => {
              pauseGameWithAudio({ loop: 'upgrade' });
              if (window.syncPauseButton) window.syncPauseButton();
              const confirmPromise = showConfirmModal({
                title: 'Movement Token',
                message:
                  'Reposition towers on the map during a wave.<br><br><span style="color: #8aa0c8; font-size: 13px;">Right-click to store towers in inventory</span>',
                messageIsHtml: true,
                confirmText: 'Continue',
                cancelText: 'Cancel',
              });
              setTutorialProgress(36);
              saveTutorialState(gameState);
              requestAnimationFrame(() => updateTutorialArrow());
              const confirmed = await confirmPromise;
              if (confirmed) {
                setMovementTokenMode(true);
                if (window.syncCancelMovementButton) window.syncCancelMovementButton();
                updateInventory();
                updateUI();
              } else {
                setTutorialProgress(35);
                saveTutorialState(gameState);
                resumeUnlessPausedByPlayer({ withAudio: false });
                if (window.syncPauseButton) window.syncPauseButton();
                requestAnimationFrame(() => updateTutorialArrow());
              }
            })();
            return;
          }
          if (tokenInv) return;
        }
        // Step 43 (upgrade plan): lock the purchase to one plan, then confirm
        if (step.target === '#upgrade-token-shop' && stepIndex === 43) {
          const planEl = target.closest('#upgrade-token-shop');
          if (planEl) {
            e.preventDefault();
            e.stopPropagation();
            tutorialQuickBuy(() => buyUpgradePlan(1), 46);
            return;
          }
        }
        // Step 51 (Resume): allow resume; the grove-fire handler starts the lightning patch
        if (step.target === '#pauseBtn' && stepIndex === 51) {
          gameState.tutorialStep36ResumeClicked = true;
          setTimeout(() => {
            const arrow = document.getElementById('tutorialArrow');
            if (arrow) arrow.style.display = 'none';
          }, 0);
          return; // Allow through - rain extinguish handler advances to the bomb lesson
        }
        // Step 55 (suppression bomb): lock the purchase to one bomb, then confirm
        if (step.target === '#suppression-bomb-1-shop' && stepIndex === 55) {
          const bombEl = target.closest('#suppression-bomb-1-shop');
          if (bombEl) {
            e.preventDefault();
            e.stopPropagation();
            tutorialQuickBuy(() => buyShopItemTimes(1, () => buySuppressionBomb(1)), 58);
            return;
          }
        }
        // Step 64 (Water Pressure): lock the purchase to one stack, then confirm
        if (step.target === '#powerup-water_pressure-shop' && stepIndex === 64) {
          const powerUpEl = target.closest('#powerup-water_pressure-shop');
          if (powerUpEl) {
            e.preventDefault();
            e.stopPropagation();
            tutorialQuickBuy(() => buyPowerUp('water_pressure', 1), 66);
            return;
          }
        }
        // Step 60 (Resume): hide the arrow while the bomb counts down; Finish waits for the blast.
        // After Resume, further pause clicks stay blocked so the countdown can finish.
        if (step.target === '#pauseBtn' && stepIndex === 60) {
          if (!window.gameLoop?.isPaused) {
            e.preventDefault();
            e.stopPropagation();
            showTutorialBlockedNotification(e.clientX, e.clientY);
            return;
          }
          gameState.tutorialBombResumeClicked = true;
          setTimeout(() => {
            const arrow = document.getElementById('tutorialArrow');
            if (arrow) arrow.style.display = 'none';
          }, 0);
          return;
        }
        // Step 61 (Pause): after the bomb blast, wait for the player to pause before the shop
        if (step.target === '#pauseBtn' && stepIndex === 61) {
          setTutorialProgress(62);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
          return; // Allow through - button will pause the game
        }
        setTutorialProgress(stepIndex + 1);
        saveTutorialState(gameState);
        requestAnimationFrame(() => updateTutorialArrow());
      }
      return; // Allow through
    }
    // Step 48: only a click on the grove jet selects it for the range upgrade
    if (stepIndex === 48 && target.id === 'gameCanvas') {
      if (e.type === 'mousedown' && e.button === 0) {
        const hex = tutorialCanvasHexAt(e.clientX, e.clientY);
        const tower = hex ? gameState.towerSystem?.getTowerAt(hex.q, hex.r) : null;
        if (
          hex &&
          hex.q === TUTORIAL_GROVE_LEFT_HEX.q &&
          hex.r === TUTORIAL_GROVE_LEFT_HEX.r &&
          tower?.type === 'jet'
        ) {
          gameState.tutorialJustAdvancedFromCanvas = true;
          setTimeout(() => {
            if (!gameState.tutorialMode || getTutorialProgress() !== 48) return;
            setTutorialProgress(49);
            saveTutorialState(gameState);
            requestAnimationFrame(() => updateTutorialArrow());
          }, 0);
          return;
        }
      }
      if (e.type === 'click' && !gameState.tutorialJustAdvancedFromCanvas) {
        showTutorialBlockedNotification(e.clientX, e.clientY);
      }
      if (e.type === 'click' && gameState.tutorialJustAdvancedFromCanvas) {
        gameState.tutorialJustAdvancedFromCanvas = false;
      }
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // Click the jet only. Dragging starts on the next step.
    if (stepIndex === 37 && target.id === 'gameCanvas') {
      const hex = tutorialCanvasHexAt(e.clientX, e.clientY);
      const tower = hex ? gameState.towerSystem?.getTowerAt(hex.q, hex.r) : null;
      const onJet =
        tower?.type === 'jet' &&
        hex.q === TUTORIAL_TOWER_PLACEMENT_HEX.q &&
        hex.r === TUTORIAL_TOWER_PLACEMENT_HEX.r;
      if (e.type === 'mousedown' && e.button === 0 && onJet) {
        gameState.selectedTowerId = tower.id;
        gameState.tutorialJustAdvancedFromCanvas = true;
        setTimeout(() => {
          if (!gameState.tutorialMode || getTutorialProgress() !== 37) return;
          setTutorialProgress(38);
          saveTutorialState(gameState);
          requestAnimationFrame(() => updateTutorialArrow());
        }, 0);
      } else if (e.type === 'click' && !gameState.tutorialJustAdvancedFromCanvas) {
        showTutorialBlockedNotification(e.clientX, e.clientY);
      }
      if (e.type === 'click' && gameState.tutorialJustAdvancedFromCanvas) {
        gameState.tutorialJustAdvancedFromCanvas = false;
      }
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // Repositioning panel: Cancel is never part of this lesson. Only Confirm (step 39) is allowed.
    if (
      (stepIndex === 37 || stepIndex === 38 || stepIndex === 39) &&
      (target.closest('#cancelMovementModalBtn') ||
        (target.closest('#movementInstructions') && !target.closest('#doneMovementModalBtn')))
    ) {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'click') showTutorialBlockedNotification(e.clientX, e.clientY);
      return;
    }
    // Step 6, 7, 9, 10, 11: allow canvas for tower placement/move/rotation; Step 15: rotation; 25–26 shield/water tank;
    // Steps 38–40: drop and rotate the jet. Step 25 + shield selected: allow canvas for shield apply
    const tutorialCanvasShieldPrep =
      stepIndex === 24 && gameState.inputHandler?.selectedShieldForPlacement;
    if (
      (stepIndex === 5 ||
        stepIndex === 6 ||
        stepIndex === 8 ||
        stepIndex === 9 ||
        stepIndex === 10 ||
        stepIndex === 15 ||
        stepIndex === 25 ||
        stepIndex === 26 ||
        stepIndex === 38 ||
        stepIndex === 40 ||
        tutorialCanvasShieldPrep) &&
      target.id === 'gameCanvas'
    ) {
      gameState.tutorialJustAdvancedFromCanvas = false; // Clear in case it was set by prior rotation/placement
      return; // Allow through - advancement handled by inputHandler
    }
    // Block all other interactions - show notification near click (only on click, not mousedown)
    // Don't show when: (a) step allows canvas, or (b) canvas click just advanced the step (mousedown did rotation/placement,
    // so the ensuing click would wrongly show "follow tutorial" - use flag set by checkTutorial*Advance)
    const canvasAllowedSteps = [5, 6, 8, 9, 10, 15, 25, 26, 37, 38, 40];
    const shieldCanvasPrep = stepIndex === 24 && gameState.inputHandler?.selectedShieldForPlacement;
    const suppressNotification =
      canvasAllowedSteps.includes(stepIndex) ||
      shieldCanvasPrep ||
      (target.id === 'gameCanvas' && gameState.tutorialJustAdvancedFromCanvas);
    if (target.id === 'gameCanvas' && gameState.tutorialJustAdvancedFromCanvas) {
      gameState.tutorialJustAdvancedFromCanvas = false;
    }
    if (e.type === 'click' && !suppressNotification) showTutorialBlockedNotification(e.clientX, e.clientY);
    if (e.type === 'click' || e.type === 'mousedown') {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  let tutorialDismissPointerDownId = null;
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!gameState.tutorialMode || e.button !== 0) return;
      tutorialDismissPointerDownId = tutorialDismissButtonAtPoint(e.clientX, e.clientY)?.id || null;
    },
    true
  );
  document.addEventListener(
    'pointerup',
    (e) => {
      if (!gameState.tutorialMode || e.button !== 0) return;
      const downId = tutorialDismissPointerDownId;
      tutorialDismissPointerDownId = null;
      const upBtn = tutorialDismissButtonAtPoint(e.clientX, e.clientY);
      if (!downId || upBtn?.id !== downId) return;
      advanceTutorialSpeechDismiss(downId);
    },
    true
  );

  document.addEventListener('click', handleTutorialInputBlock, true);
  document.addEventListener('mousedown', handleTutorialInputBlock, true);
  document.addEventListener('keydown', (e) => {
    if (!gameState.tutorialMode || e.key !== 'Escape') return;
    const tutorialStep = getTutorialProgress();
    if (tutorialStep !== 33 && tutorialStep !== 36) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  function handleGameOverMapInspectBlock(e) {
    if (!gameState.isGameOverMapInspecting) return;
    if (isItemRevealEventTarget(e.target)) return;
    if (e.target.closest('#gameOverReturnBtn')) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation?.();
  }
  document.addEventListener('click', handleGameOverMapInspectBlock, true);
  document.addEventListener('mousedown', handleGameOverMapInspectBlock, true);
  document.addEventListener('contextmenu', handleGameOverMapInspectBlock, true);
  
  // Tutorial mode: red X cursor via CSS on blocked clickables only; updateTutorialAllowedElements() adds .tutorial-allowed to current step's allowed elements
  // Map cursor: white when over empty map, red X only when over a clickable map item (tower, bomb, tank, etc.)
  function handleTutorialMapCursor(e) {
    if (!gameState.tutorialMode) return;
    if (getTutorialProgress() >= TUTORIAL_STEPS.length) return;
    if (gameState.inputHandler?.selectedTowerForPlacement) return; // Cursor handled by inputHandler
    if (gameState.inputHandler?.selectedShieldForPlacement) return; // Step 24: cursor handled by inputHandler (plus over path tower)
    if (gameState.inputHandler?.isDragging) return; // Green plus / red X when dragging - handled by inputHandler
    if (e.target.id !== 'gameCanvas') {
      setBodyCursor(CURSOR_DEFAULT);
      return;
    }
    const hex = gameState.inputHandler?.hoveredHex;
    if (!hex || !gameState.gridSystem) {
      setBodyCursor(CURSOR_DEFAULT);
      return;
    }
    const gridHex = gameState.gridSystem.getHex(hex.q, hex.r);
    if (!gridHex) {
      setBodyCursor(CURSOR_DEFAULT);
      return;
    }
    const towerAtHex = gameState.towerSystem?.getTowerAt(hex.q, hex.r);
    const hasClickable = towerAtHex ||
      gameState.suppressionBombSystem?.getSuppressionBombAt(hex.q, hex.r) ||
      gameState.waterTankSystem?.getWaterTankAt(hex.q, hex.r) ||
      gridHex.hasDigSite || gridHex.hasTempPowerUpItem || gridHex.hasHexalonSample || gridHex.hasMysteryItem || gridHex.hasCurrencyItem ||
      gridHex.hasBurningVault || gridHex.hasDungeonEntrance || gridHex.hasArtifactItem;
    const tutorialStep = getTutorialProgress();
    if (tutorialStep === 37 || tutorialStep === 38) {
      const isJet =
        towerAtHex?.type === 'jet' &&
        hex.q === TUTORIAL_TOWER_PLACEMENT_HEX.q &&
        hex.r === TUTORIAL_TOWER_PLACEMENT_HEX.r;
      const isDrop =
        tutorialStep === 38 &&
        hex.q === TUTORIAL_GROVE_LEFT_HEX.q &&
        hex.r === TUTORIAL_GROVE_LEFT_HEX.r;
      setBodyCursor(isJet || isDrop ? CURSOR_DEFAULT : (hasClickable ? CURSOR_X : CURSOR_DEFAULT));
      return;
    }
    if (tutorialStep === 40) {
      const isJetArrow =
        hex.q === TUTORIAL_GROVE_LEFT_HEX.q && hex.r === TUTORIAL_GROVE_LEFT_HEX.r ||
        towerAtHex?.type === 'jet';
      setBodyCursor(isJetArrow || !hasClickable ? CURSOR_DEFAULT : CURSOR_X);
      return;
    }
    if (tutorialStep === 48) {
      const isGroveJet =
        towerAtHex?.type === 'jet' &&
        hex.q === TUTORIAL_GROVE_LEFT_HEX.q &&
        hex.r === TUTORIAL_GROVE_LEFT_HEX.r;
      setBodyCursor(isGroveJet ? CURSOR_DEFAULT : (hasClickable ? CURSOR_X : CURSOR_DEFAULT));
      return;
    }
    setBodyCursor(hasClickable ? CURSOR_X : CURSOR_DEFAULT);
  }
  document.addEventListener('mousemove', handleTutorialMapCursor, false);

  // Button click SFX: play button1.wav on every button-like click (buttons, dropdown options, etc.)
  document.body.addEventListener('click', (e) => {
    const clicked = e.target.closest('button, [role="button"], .scenario-dropdown-option, .scenario-dropdown-selected');
    if (!clicked || !window.AudioManager) return;
    if (clicked.closest('[data-no-click-sfx="1"]')) return;
    // Main settings custom dropdowns use setting-updated.wav (menus may be reparented to body).
    if (e.target.closest('.settings-dropdown-menu')) return;
    if (clicked.closest('#settingsModalInner .setting-row-dropdown')) return;
    window.AudioManager.playSFX('button1');
  }, true);
  
  // Shop purchase click SFX: play button2.wav when clicking an item in the shop (to purchase)
  document.body.addEventListener('click', (e) => {
    const item = e.target.closest('.inventory-item');
    if (!item || !window.AudioManager) return;
    if (!item.closest('#shopGridTowers, #shopGridItems, #shopGridPowerups')) return;
    window.AudioManager.playSFX('button2');
  }, true);
  
  // Button hover SFX: play hover2.wav when hovering over any button
  // (includes dungeon reward frames — whole card is clickable; Claim label is pointer-events: none)
  document.body.addEventListener('mouseover', (e) => {
    const btn = e.target.closest('button, .cta-button, .dungeon-reward-choice-frame');
    if (!btn || !window.AudioManager) return;
    const from = e.relatedTarget?.closest?.('button, .cta-button, .dungeon-reward-choice-frame');
    if (from === btn) return; // moving within same button
    window.AudioManager.playSFX('hover2');
  }, true);
  
  // Shop/inventory hover SFX: play hover1.wav when entering any item in shop or inventory grids
  document.body.addEventListener('mouseover', (e) => {
    const item = e.target.closest('.inventory-item');
    if (!item || !window.AudioManager) return;
    const from = e.relatedTarget?.closest?.('.inventory-item');
    if (from === item) return; // moving within same item
    if (!item.closest('#shopGridTowers, #shopGridItems, #shopGridPowerups, #inventoryGrid, #inventoryGridArtifacts')) return;
    window.AudioManager.playSFX('hover1');
  }, true);
  
  const gameSpeedBtn = document.getElementById('gameSpeedBtn');
  if (gameSpeedBtn) {
    syncGameSpeedButton();
    gameSpeedBtn.addEventListener('click', () => cycleGameSpeedFromUi());
  }

  // Setup pause button - completely simple approach
  const pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) {
    // Hide pause button initially (until wave starts)
    pauseBtn.style.display = 'none';
    
    pauseBtn.onclick = () => {
      // Don't allow pausing/resuming if game is over
      if (gameState.gameOver) {
        return;
      }

      // Dungeon flood reward picker / shop bundle receipts: Resume is visual only until they confirm
      if (gameState.isDungeonRewardMode || gameState.isBundleReceiptMode) {
        return;
      }
      
      // Consider the game "paused" if it's actually paused OR in upgrade mode
      // But if we're not actually paused and not in upgrade mode, ensure upgrade mode is cleared
      const isEffectivelyPaused = gameLoop.isPaused || gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isMovementTokenMode;
      
      if (isEffectivelyPaused) {
        // Resume - hide upgrade notification popup if it exists
        if (gameState.progressionSystem) {
          gameState.progressionSystem.hideMapSelectionInstructions();
        }

        if (gameState.isMovementTokenMode) {
          finalizeMovementTokenOnResume();
          return;
        }

        if (gameState.isRepairSelectionMode) {
          setRepairSelectionMode(false);
          resumeGameWithAudio({ force: true });
          syncPauseButton();
          updateInventory();
          updateUI();
          return;
        }
        if (gameState.isPartsRecycleMode) {
          setPartsRecycleMode(false);
          resumeGameWithAudio({ force: true });
          syncPauseButton();
          updateInventory();
          updateUI();
          return;
        }
        
        // If we're in upgrade mode and have upgrade plans, show skip upgrade confirmation
        if (gameState.isUpgradeSelectionMode) {
          const upgradePlans = gameState.player.upgradePlans || 0;
          if (upgradePlans > 0) {
            // Ensure game is paused before showing skip upgrade confirmation
            pauseGameWithAudio();
            // Sync button to show "Resume" since game is paused
            syncPauseButton();
            // In upgrade mode with plans - show skip upgrade confirmation
            gameState.progressionSystem.showSkipUpgradeConfirmation();
            // The game should stay paused until user confirms skip
            return;
          }
        }
        
        // Resume the game normally (either not in upgrade mode, or no upgrade plans)
        // Clear upgrade mode if it's still set (shouldn't be, but just in case)
        if (gameState.isUpgradeSelectionMode) {
          gameState.isUpgradeSelectionMode = false;
          document.body.classList.remove('upgrade-selection-mode');
        }
        // Don't clear movement token mode when resuming normally — handled above via finalizeMovementTokenOnResume
        resumeGameWithAudio({ force: true });
        syncPauseButton();
      } else {
        // Pause - ensure upgrade mode is cleared when pausing normally
        if (gameState.isUpgradeSelectionMode) {
          gameState.isUpgradeSelectionMode = false;
          document.body.classList.remove('upgrade-selection-mode');
        }
        if (gameState.isRepairSelectionMode) {
          setRepairSelectionMode(false);
        }
        if (gameState.isPartsRecycleMode) {
          setPartsRecycleMode(false);
        }
        window.AudioManager?.playSFX('pause');
        gameState.pausedByPlayer = true;
        pauseGameWithAudio({ loop: 'ambient' });
        syncPauseButton();
      }
    };
  }

  // Cancel movement button is now in the modal, no need to set up here
  
  // Don't start placement phase here - wait until game is triggered (skip/start on story, or load game/scenario)
  // Splash screen is shown by setupScenarioModals; placement phase starts from closeStoryScreenAndStart, load game, or load scenario
  
  // Setup viewport resize handler
  setupViewportResize();
}

/**
 * Setup viewport resize handler to dynamically recalculate canvas size
 */
function setupViewportResize() {
  let resizeTimeout;
  const RESIZE_DEBOUNCE_MS = 150;
  
  window.addEventListener('resize', () => {
    // Clear existing timeout
    if (resizeTimeout) {
      clearTimeout(resizeTimeout);
    }
    
    // Debounce resize events
    resizeTimeout = setTimeout(() => {
      // Recalculate canvas size and hex radius
      if (gameState.renderer) {
        gameState.renderer.setupCanvas();
      }
      if (gameState.tutorialMode && typeof updateTutorialArrow === 'function') {
        updateTutorialArrow();
      }
      
      // Update map scroll boundaries
      const mapScrollSystem = gameState.inputHandler?.getMapScrollSystem();
      if (mapScrollSystem) {
        mapScrollSystem.updateMapBounds();
      }
      
      console.log('🔄 Viewport resized - canvas and map bounds recalculated');
    }, RESIZE_DEBOUNCE_MS);
  });
}

/**
 * Snap a zoom value to the nearest CONFIG.MAP_ZOOM_LEVELS entry.
 * @param {number} zoom
 * @returns {number}
 */
function snapMapZoomLevel(zoom) {
  const levels = CONFIG.MAP_ZOOM_LEVELS || [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < levels.length; i++) {
    const d = Math.abs(levels[i] - zoom);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return levels[bestIdx];
}

let minimapZoomValueHideTimer = null;
let minimapZoomValueFadeTimer = null;

/**
 * Briefly show the minimap zoom percentage (after ± button clicks).
 * @param {string} label
 */
function flashMinimapZoomValue(label) {
  const valueEl = document.getElementById('minimapZoomValue');
  if (!valueEl) return;
  valueEl.textContent = label;
  valueEl.hidden = false;
  valueEl.classList.remove('is-fading');
  valueEl.classList.add('is-visible');
  if (minimapZoomValueHideTimer != null) clearTimeout(minimapZoomValueHideTimer);
  if (minimapZoomValueFadeTimer != null) clearTimeout(minimapZoomValueFadeTimer);
  minimapZoomValueHideTimer = setTimeout(() => {
    valueEl.classList.add('is-fading');
    valueEl.classList.remove('is-visible');
    minimapZoomValueFadeTimer = setTimeout(() => {
      valueEl.hidden = true;
      valueEl.classList.remove('is-fading');
    }, 400);
  }, 2000);
}

/**
 * Sync the on-map zoom controls to CONFIG.MAP_ZOOM.
 */
function updateMapZoomSettingsUI() {
  const levels = CONFIG.MAP_ZOOM_LEVELS || [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const z = snapMapZoomLevel(CONFIG.MAP_ZOOM ?? CONFIG.MAP_ZOOM_DEFAULT ?? 1);
  const idx = Math.max(0, levels.indexOf(z));
  const label = `${Math.round(z * 100)}%`;
  const valueEl = document.getElementById('minimapZoomValue');
  if (valueEl && valueEl.hidden) valueEl.textContent = label;
  const zoomIn = document.getElementById('minimapZoomInBtn');
  const zoomOut = document.getElementById('minimapZoomOutBtn');
  const setZoomBtnDisabled = (btn, disabled) => {
    if (!btn) return;
    btn.classList.toggle('is-disabled', disabled);
    btn.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  };
  setZoomBtnDisabled(zoomIn, idx >= levels.length - 1);
  setZoomBtnDisabled(zoomOut, idx <= 0);
}

/**
 * Apply map zoom from absolute scale and/or ±1 level step. Updates renderer, CONFIG,
 * on-map zoom controls, and optionally persists to localStorage.
 * @param {{ zoom?: number, direction?: number, persist?: boolean }} opts
 * @returns {number} Applied zoom scale
 */
function applyMapZoomSetting(opts = {}) {
  const persist = opts.persist !== false;
  const levels = CONFIG.MAP_ZOOM_LEVELS || [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  let next;
  if (typeof opts.direction === 'number' && opts.direction !== 0 && gameState.renderer?.cycleMapZoom) {
    next = gameState.renderer.cycleMapZoom(opts.direction);
  } else if (typeof opts.zoom === 'number') {
    next = gameState.renderer?.setMapZoom?.(opts.zoom) ?? snapMapZoomLevel(opts.zoom);
  } else if (typeof opts.levelIndex === 'number') {
    const idx = Math.max(0, Math.min(levels.length - 1, Math.round(opts.levelIndex)));
    next = gameState.renderer?.setMapZoom?.(levels[idx]) ?? levels[idx];
  } else {
    next = snapMapZoomLevel(CONFIG.MAP_ZOOM ?? CONFIG.MAP_ZOOM_DEFAULT ?? 1);
    gameState.renderer?.setMapZoom?.(next);
  }
  CONFIG.MAP_ZOOM = typeof next === 'number' ? next : snapMapZoomLevel(CONFIG.MAP_ZOOM ?? 1);
  updateMapZoomSettingsUI();
  if (persist) saveUserSettings();
  return CONFIG.MAP_ZOOM;
}

function isShortcutUiVisible(el) {
  if (!el || el.disabled) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getShortcutStackRank(el) {
  let node = el;
  while (node && node !== document.documentElement) {
    const z = window.getComputedStyle(node).zIndex;
    if (z !== 'auto') {
      const n = parseInt(z, 10);
      if (Number.isFinite(n)) return n;
    }
    node = node.parentElement;
  }
  return 0;
}

function shortcutButtonLabel(btn) {
  const raw = btn.getAttribute?.('aria-label') || btn.textContent || '';
  return raw.replace(/\s+/g, ' ').trim().toLowerCase().replace(/[!?.]+$/g, '').trim();
}

function isTypingShortcutTarget(el) {
  if (!el || el === document.body || el === document.documentElement) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return !!el.isContentEditable;
}

const CONFIRM_BUTTON_IDS = new Set([
  'confirmOkBtn',
  'confirmMaxOkBtn',
  'renameOkBtn',
  'loadScenarioConfirmBtn',
  'sendFeedbackBtn',
  'continueBtn',
  'splashNewGameBtn',
  'levelUpSkipBtn',
  'doneMovementModalBtn',
  'doneRepairModalBtn',
  'donePartsRecycleModalBtn',
  'skipUpgradeBtn',
]);

const CONFIRM_LABELS = new Set([
  'done',
  'confirm',
  'continue',
  'ok',
  'okay',
  'yes',
  "let's go",
  "let's go",
  'purchase',
  'play',
  'send feedback',
  'rename',
  'next',
  'got it',
  'start game',
  'start',
  'new game',
  'new run',
  'start new run',
  'claim',
  'collect',
  'quick save',
  'quick load',
]);

function isConfirmShortcutButton(btn) {
  if (CONFIRM_BUTTON_IDS.has(btn.id)) return true;
  if (btn.classList.contains('story-next-btn')) return true;
  const label = shortcutButtonLabel(btn);
  if (CONFIRM_LABELS.has(label)) return true;
  if (label.startsWith('yes,') || label.startsWith('yes ')) return true;
  if (label.startsWith("let's go") || label.startsWith("let's go")) return true;
  if (label.startsWith('confirm') || label.startsWith('purchase')) return true;
  if (label.startsWith('continue') || label.startsWith('claim')) return true;
  if (label.startsWith('quick save') || label.startsWith('quick load')) return true;
  return false;
}

function cancelShortcutPriority(btn) {
  const label = shortcutButtonLabel(btn);
  if (
    btn.id === 'confirmCancelBtn' ||
    btn.id === 'confirmMaxCancelBtn' ||
    btn.id === 'renameCancelBtn' ||
    btn.id === 'loadScenarioCancelBtn' ||
    btn.id === 'cancelFeedbackModalBtn' ||
    btn.id === 'cancelMovementModalBtn' ||
    label === 'cancel' ||
    label.startsWith('cancel ') ||
    label === 'no'
  ) {
    return 1;
  }
  if (btn.id === 'closeSettingsBtn') return 2;
  if (label === 'close' || label.startsWith('close ')) return 2;
  if (label === 'resume' || label.startsWith('resume ')) return 2;
  if (label === 'back' || label.startsWith('back ') || btn.classList.contains('story-back-btn')) return 3;
  if (label === 'skip' || label.startsWith('skip ')) return 4;
  return 0;
}

function isEscapeDismissButton(btn) {
  if (btn.id === 'levelUpSkipBtn') return true;
  const label = shortcutButtonLabel(btn);
  if (label === 'done' || label === 'got it' || label === 'ok' || label === 'okay' || label === 'later') return true;
  if (label === 'continue' || label.startsWith('continue ')) return true;
  return false;
}

function visibleShortcutButtons(root) {
  return [...root.querySelectorAll('button')].filter((btn) => isShortcutUiVisible(btn));
}

function findConfirmButton(root) {
  if (!root) return null;
  const primaryIds = [
    'confirmOkBtn',
    'confirmMaxOkBtn',
    'renameOkBtn',
    'continueBtn',
    'levelUpSkipBtn',
    'splashNewGameBtn',
    'loadScenarioConfirmBtn',
    'sendFeedbackBtn',
    'doneMovementModalBtn',
  ];
  for (const id of primaryIds) {
    const btn = root.querySelector(`#${CSS.escape(id)}`);
    if (btn && isShortcutUiVisible(btn)) return btn;
  }
  const matches = visibleShortcutButtons(root).filter((btn) => isConfirmShortcutButton(btn));
  if (matches.length) return matches[matches.length - 1];
  const confirmDisabled = [...root.querySelectorAll('button')].some(
    (btn) => btn.disabled && isConfirmShortcutButton(btn)
  );
  if (confirmDisabled) return null;
  const visible = visibleShortcutButtons(root);
  if (visible.length === 1) return visible[0];
  return null;
}

function findEscapeButton(root) {
  if (!root) return null;
  let best = null;
  let bestPri = Infinity;
  for (const btn of visibleShortcutButtons(root)) {
    const pri = cancelShortcutPriority(btn);
    if (pri && pri < bestPri) {
      best = btn;
      bestPri = pri;
    }
  }
  if (best) return best;

  const hiddenCancel = [
    'confirmCancelBtn',
    'confirmMaxCancelBtn',
    'renameCancelBtn',
    'loadScenarioCancelBtn',
    'cancelFeedbackModalBtn',
  ].some((id) => {
    const btn = root.querySelector(`#${CSS.escape(id)}`);
    return btn && !isShortcutUiVisible(btn);
  });
  if (hiddenCancel) {
    const ok = findConfirmButton(root);
    if (ok) return ok;
  }

  const dismisses = visibleShortcutButtons(root).filter((btn) => isEscapeDismissButton(btn));
  if (dismisses.length) return dismisses[dismisses.length - 1];
  const visible = visibleShortcutButtons(root);
  if (visible.length === 1) return visible[0];
  return null;
}

function pickTopmostShortcutPanel(panels) {
  let top = null;
  let topZ = -Infinity;
  for (const panel of panels) {
    if (!isShortcutUiVisible(panel)) continue;
    const z = getShortcutStackRank(panel);
    if (
      !top ||
      z > topZ ||
      (z === topZ && !!(top.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING))
    ) {
      top = panel;
      topZ = z;
    }
  }
  return top;
}

/**
 * Manual save slot written during this page session.
 * Autosave is never a quick-save target and is never overwritten by F6.
 * Cleared on new game, load, and when that slot is deleted.
 */
let sessionManualSaveSlot = null;
/**
 * Save last loaded this session.
 * `undefined` = nothing loaded yet (F9 uses the autosave).
 * `null` = autosave; number = that manual slot index.
 */
let sessionLoadedFromSlot = undefined;
/** When true, closing the save modal should unpause gameplay (opened via F6, not the menu). */
let saveModalResumeOnClose = false;
/** Overlay ids that were already active when the save modal opened (save excluded). */
let saveModalUnderlyingOverlayIds = [];
let quickSlotShortcutBusy = false;

function noteSessionManualSaveSlot(slot) {
  if (Number.isInteger(slot) && slot >= 0 && slot < MAX_MANUAL_SAVE_SLOTS) {
    sessionManualSaveSlot = slot;
  }
}

function forgetSessionManualSaveSlot(slot) {
  if (sessionManualSaveSlot === slot) sessionManualSaveSlot = null;
}

function isQuickSlotShortcutBlockedByUi() {
  const active = document.activeElement;
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
    return true;
  }
  if (
    gameState?.isUpgradeSelectionMode ||
    gameState?.isMovementTokenMode ||
    gameState?.isTowerSellbackMode ||
    gameState?.isRepairSelectionMode ||
    gameState?.isPartsRecycleMode ||
    gameState?.isDungeonRewardMode ||
    gameState?.isBundleReceiptMode
  ) {
    return true;
  }
  for (const el of document.querySelectorAll('[id$="Instructions"]')) {
    if (isShortcutUiVisible(el)) return true;
  }
  return false;
}

/** True when F6 should offer a quick save (active run, no blocking modal or placement mode). */
function canOfferQuickSave() {
  if (quickSlotShortcutBusy) return false;
  if (document.body.classList.contains('game-not-started')) return false;
  if (!gameState || gameState.tutorialMode || gameState.gameOver) return false;
  if (isQuickSlotShortcutBlockedByUi()) return false;
  for (const overlay of document.querySelectorAll('.modal-overlay.active')) {
    // The main menu can stay open; every other overlay blocks quick save.
    if (overlay.id !== 'settingsModal') return false;
  }
  return true;
}

/** True when F9 should offer a quick load. Allowed from the menu and the game-over screen. */
function canOfferQuickLoad() {
  if (quickSlotShortcutBusy) return false;
  if (!gameState || gameState.tutorialMode) return false;
  if (isQuickSlotShortcutBlockedByUi()) return false;
  for (const overlay of document.querySelectorAll('.modal-overlay.active')) {
    if (overlay.id === 'settingsModal' || overlay.id === 'gameOverModal') continue;
    if (overlay.id === 'waveCompleteModal' && overlay.classList.contains('victory-modal--final-stand')) continue;
    return false;
  }
  return true;
}

/**
 * Slot F9 should load. A manual slot loaded earlier this session wins.
 * Otherwise the autosave. `undefined` when neither exists.
 * @returns {number|null|undefined}
 */
function resolveQuickLoadSlot() {
  if (typeof sessionLoadedFromSlot === 'number' && hasSaveData(sessionLoadedFromSlot)) {
    return sessionLoadedFromSlot;
  }
  if (hasSaveData(null)) return null;
  return undefined;
}

function buildQuickSlotConfirmMessage(action, slot, saveInfo) {
  const isAutosave = slot == null;
  const name = escapeTooltipText(saveInfo?.name || (isAutosave ? 'Autosave' : 'Save'));
  const slotLabel = isAutosave ? 'Autosave' : `Slot ${slot + 1}`;
  const waveGroup = saveInfo?.waveGroup ?? 1;
  const waveInGroup = saveInfo?.waveInGroup || 1;
  const level = saveInfo?.level ?? 1;
  const currency = saveInfo?.currency ?? 0;
  return `${action} <strong>${slotLabel}</strong> (“${name}”)?<div class="save-slot-details" style="margin-top: 10px;">Wave ${waveGroup}-${waveInGroup} | <span class="save-slot-level">Level ${level}</span> | <span class="save-slot-currency">$${currency}</span></div>`;
}

function resumeAfterQuickSave(splashOpen) {
  if (splashOpen) return;
  if (gameState?.gameOver) return;
  if (document.getElementById('saveGameModal')?.classList.contains('active')) return;
  if (document.getElementById('confirmModal')?.classList.contains('active')) return;
  if (document.getElementById('gameOverModal')?.classList.contains('active')) return;
  const finalStandModal = document.getElementById('waveCompleteModal');
  if (finalStandModal?.classList.contains('active') && finalStandModal.classList.contains('victory-modal--final-stand')) return;
  resumeUnlessPausedByPlayer({ withAudio: false });
  if (window.syncPauseButton) window.syncPauseButton();
}

/**
 * F6: confirm overwrite of this session's manual save, or open the save modal if none exists yet.
 */
async function handleQuickSaveShortcut() {
  if (!canOfferQuickSave()) return;
  quickSlotShortcutBusy = true;
  const splashOpen = !!document.getElementById('settingsModal')?.classList.contains('active');
  try {
    if (!splashOpen) {
      pauseGameWithAudio();
      if (window.syncPauseButton) window.syncPauseButton();
    }

    const slot = sessionManualSaveSlot;
    const hasSlot = slot != null && hasSaveData(slot);
    if (!hasSlot) {
      if (slot != null) sessionManualSaveSlot = null;
      await openSaveGameModal({ resumeOnClose: !splashOpen });
      return;
    }

    const saveInfo = await getSaveInfo(slot);
    if (!saveInfo) {
      await openSaveGameModal({ resumeOnClose: !splashOpen });
      return;
    }

    const confirmed = await showConfirmModal({
      title: 'Quick Save?',
      message: buildQuickSlotConfirmMessage('Overwrite', slot, saveInfo),
      messageIsHtml: true,
      confirmText: 'Quick Save',
      cancelText: 'Cancel',
      confirmButtonClass: 'cta-lime',
    });
    if (!confirmed) {
      resumeAfterQuickSave(splashOpen);
      return;
    }

    const saved = await saveGame(gameState, slot);
    if (saved) {
      noteSessionManualSaveSlot(slot);
      const recovered = !!gameState._lastSaveRecovered?.actions?.length;
      delete gameState._lastSaveRecovered;
      gameState.notificationSystem?.showToast?.(
        recovered
          ? `Saved over Slot ${slot + 1} (freed browser storage)`
          : `Saved over Slot ${slot + 1}`,
        3000,
        recovered ? 'warning' : 'positive',
        { critical: true }
      );
      if (document.getElementById('saveGameModal')?.classList.contains('active')) {
        await refreshSaveSlotInPlace(slot);
      }
      updateLoadGameButtonState();
    } else {
      delete gameState._lastSaveFailed;
      gameState.notificationSystem?.showToast?.(
        'Quick save failed — browser storage may be full.',
        5000,
        'negative',
        { critical: true }
      );
    }
    resumeAfterQuickSave(splashOpen);
  } finally {
    quickSlotShortcutBusy = false;
  }
}

/**
 * F9: confirm load of the last loaded save, or the autosave if none has been loaded.
 */
async function handleQuickLoadShortcut() {
  if (!canOfferQuickLoad()) return;
  quickSlotShortcutBusy = true;
  const splashOpen = !!document.getElementById('settingsModal')?.classList.contains('active');
  try {
    if (!splashOpen) {
      pauseGameWithAudio();
      if (window.syncPauseButton) window.syncPauseButton();
    }

    const slot = resolveQuickLoadSlot();
    if (slot === undefined) {
      gameState.notificationSystem?.showToast?.(
        'No autosave to load.',
        3000,
        'neutral',
        { critical: true }
      );
      resumeAfterQuickSave(splashOpen);
      return;
    }

    const saveInfo = await getSaveInfo(slot);
    if (!saveInfo) {
      gameState.notificationSystem?.showToast?.(
        'No autosave to load.',
        3000,
        'neutral',
        { critical: true }
      );
      resumeAfterQuickSave(splashOpen);
      return;
    }

    const confirmed = await showConfirmModal({
      title: 'Quick Load?',
      message: buildQuickSlotConfirmMessage('Load', slot, saveInfo),
      messageIsHtml: true,
      confirmText: 'Quick Load',
      cancelText: 'Cancel',
      confirmButtonClass: 'cta-lime',
    });
    if (!confirmed) {
      resumeAfterQuickSave(splashOpen);
      return;
    }

    const loaded = await commitLoadedGame(slot, { closeSplash: splashOpen });
    if (loaded) {
      gameState.notificationSystem?.showToast?.(
        slot == null ? 'Loaded Autosave' : `Loaded Slot ${slot + 1}`,
        3000,
        'positive',
        { critical: true }
      );
    } else {
      resumeAfterQuickSave(splashOpen);
    }
  } finally {
    quickSlotShortcutBusy = false;
  }
}

/** Topmost Cancel/Close/Back/Done on an open overlay or map instruction panel. */
function findTopmostDialogRoot({ preferInstructions = false } = {}) {
  const blocking = pickTopmostShortcutPanel(
    ['confirmModal', 'confirmModalMax', 'renameModal']
      .map((id) => document.getElementById(id))
      .filter((el) => el?.classList.contains('active'))
  );
  if (blocking) return blocking;

  const instruction = pickTopmostShortcutPanel(document.querySelectorAll('[id$="Instructions"]'));
  const overlay = pickTopmostShortcutPanel([
    ...document.querySelectorAll('.modal-overlay.active'),
    ...document.querySelectorAll('.dungeon-empty-overlay:not(.is-out)'),
  ]);
  if (preferInstructions && instruction) return instruction;
  if (overlay) return overlay;
  return instruction;
}

function findGameOverReturnButton() {
  const btn = document.getElementById('gameOverReturnBtn');
  return btn && isShortcutUiVisible(btn) ? btn : null;
}

/**
 * Setup keyboard shortcuts for modals (Enter = confirm/continue, Escape = close/done/cancel)
 */
function syncWaterPowerToggleButton() {
  const btn = document.getElementById('waterPowerToggleBtn');
  if (!btn) return;
  const on = CONFIG.SHOW_WATER_POWER_OVERLAY === true;
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

const WATER_POWER_TOGGLE_TOOLTIP_HTML =
  '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">Show or hide the water power map. Each hex is shaded by how much water is covering it.</div>' +
  '<div style="display:flex; align-items:center; gap:6px; font-size: 11px; color: #AAAAAA; margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">Shortcut <kbd class="hotkey">W</kbd></div>';

const MINIMAP_ZOOM_IN_TOOLTIP_HTML =
  '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">Zoom in on the map</div>' +
  '<div style="display:flex; align-items:center; gap:6px; font-size: 11px; color: #AAAAAA; margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">Shortcut <kbd class="hotkey">=</kbd></div>';

const MINIMAP_ZOOM_OUT_TOOLTIP_HTML =
  '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">Zoom out on the map</div>' +
  '<div style="display:flex; align-items:center; gap:6px; font-size: 11px; color: #AAAAAA; margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">Shortcut <kbd class="hotkey">-</kbd></div>';

function setWaterPowerOverlayEnabled(enabled, options = {}) {
  CONFIG.SHOW_WATER_POWER_OVERLAY = !!enabled;
  syncWaterPowerToggleButton();
  saveUserSettings();
  if (options.toast) {
    showActionToast(
      CONFIG.SHOW_WATER_POWER_OVERLAY ? 'Water power map on' : 'Water power map off',
      'positive'
    );
  }
}

function isSpeechBubbleControlShown(el) {
  if (!el) return false;
  let node = el;
  while (node && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    node = node.parentElement;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/** Next under Cheebry: hit target may not be the button when overlays use pointer-events: none. */
function tutorialDismissButtonAtPoint(clientX, clientY) {
  if (typeof clientX !== 'number' || typeof clientY !== 'number') return null;
  const centeredBtn = document.getElementById('tutorialContinueBtn');
  const arrowBtn = document.getElementById('tutorialArrowContinueBtn');
  if (typeof document.elementsFromPoint === 'function') {
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      if (centeredBtn && el === centeredBtn && isSpeechBubbleControlShown(centeredBtn)) return centeredBtn;
      if (arrowBtn && el === arrowBtn && isSpeechBubbleControlShown(arrowBtn)) return arrowBtn;
      if (centeredBtn && el instanceof Element && el.closest?.('#tutorialContinueBtn') === centeredBtn && isSpeechBubbleControlShown(centeredBtn)) {
        return centeredBtn;
      }
      if (arrowBtn && el instanceof Element && el.closest?.('#tutorialArrowContinueBtn') === arrowBtn && isSpeechBubbleControlShown(arrowBtn)) {
        return arrowBtn;
      }
    }
  }
  for (const btn of [centeredBtn, arrowBtn]) {
    if (!btn || !isSpeechBubbleControlShown(btn)) continue;
    const r = btn.getBoundingClientRect();
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) return btn;
  }
  return null;
}

function tutorialDismissButtonFromEvent(e) {
  const target = e.target;
  if (target instanceof Element) {
    const hit = target.closest?.('#tutorialContinueBtn, #tutorialArrowContinueBtn');
    if (hit && isSpeechBubbleControlShown(hit)) return hit;
  }
  return tutorialDismissButtonAtPoint(e.clientX, e.clientY);
}

function advanceTutorialSpeechDismiss(btnId) {
  if (!gameState.tutorialMode) return;
  const stepIndex = getTutorialProgress();
  if (stepIndex >= TUTORIAL_STEPS.length) return;
  const step = getTutorialStep(stepIndex);
  if (btnId === 'tutorialContinueBtn') {
    if (!step?.centered) return;
    setTutorialProgress(stepIndex + 1);
    saveTutorialState(gameState);
    if (stepIndex + 1 >= TUTORIAL_STEPS.length) {
      setTutorialCompleted();
      void exitTutorialMode();
      return;
    }
    requestAnimationFrame(() => updateTutorialArrow());
    return;
  }
  if (btnId === 'tutorialArrowContinueBtn') {
    if (!step?.buttonText) return;
    if (stepIndex === 1 && gameState.fireSystem && gameState.gridSystem) {
      const hex = gameState.gridSystem.getHex(TUTORIAL_LIGHTNING_HEX.q, TUTORIAL_LIGHTNING_HEX.r);
      if (hex && !hex.isBurning && !hex.hasFireSpawner) {
        gameState.fireSystem.igniteHex(TUTORIAL_LIGHTNING_HEX.q, TUTORIAL_LIGHTNING_HEX.r, CONFIG.FIRE_TYPE_CINDER, true);
      }
    }
    if (stepIndex === 28) {
      beginTutorialGroveFireSequence();
      return;
    }
    setTutorialProgress(stepIndex + 1);
    saveTutorialState(gameState);
    requestAnimationFrame(() => updateTutorialArrow());
  }
}

/** Visible Next / Got it buttons on tutorial and hint speech bubbles, highest on screen first. */
function findTopmostSpeechBubbleDismissButton() {
  const buttons = [
    ...document.querySelectorAll(
      '#tutorialCenteredBubble #tutorialContinueBtn, #tutorialArrow #tutorialArrowContinueBtn, #hintArrow .tutorial-speech-bubble-btn, .hint-arrow .tutorial-speech-bubble-btn'
    ),
  ].filter((btn) => !btn.disabled && isSpeechBubbleControlShown(btn));
  buttons.sort((a, b) => {
    const aBox = (a.closest('.tutorial-speech-bubble, .tutorial-centered-bubble') || a).getBoundingClientRect();
    const bBox = (b.closest('.tutorial-speech-bubble, .tutorial-centered-bubble') || b).getBoundingClientRect();
    return aBox.top - bBox.top || aBox.left - bBox.left;
  });
  return buttons[0] || null;
}

/**
 * Reference-screen shortcuts.
 * Escape opens the main menu when it is not already closing a dialog.
 * F10 is the long-standing PC options key (F5 reloads the browser, and quick save is F6).
 * F1 is the help/codex key. The other screens take the free function keys around those.
 */
const SCREEN_HOTKEYS = [
  { key: 'F10', modalId: 'settingsModalInner', open: () => openSettingsModalInner(), close: () => closeSettingsModalInner() },
  { key: 'F1', modalId: 'loreModal', open: () => openLoreModal(), close: () => closeLoreModal() },
  { key: 'F2', modalId: 'towerStatsModal', open: () => openTowerStatsModal(gameState), close: () => closeTowerStatsModal() },
  { key: 'F3', modalId: 'metaProgressionModal', open: () => openMetaProgressionModal(), close: () => closeMetaProgressionModal() },
  { key: 'F4', modalId: 'runHistoryModal', open: () => openRunHistoryModal(), close: () => closeRunHistoryModal() },
  { key: 'F7', modalId: 'mapProgressionModal', open: () => openMapProgressionModal(gameState, { mode: 'review' }), close: () => closeMapProgressionModal() },
  { key: 'F8', modalId: 'specialtyModal', open: () => openSpecialtyModal(gameState), close: () => closeSpecialtyModal() },
];

const SCREEN_HOTKEY_MODAL_IDS = new Set(SCREEN_HOTKEYS.map((entry) => entry.modalId).concat('settingsModal'));

function screenShortcutBlocked() {
  if (gameState?.tutorialMode || gameState?.gameOver || gameState?.isGameOverMapInspecting) return true;
  if (gameState?.isMovementTokenMode || gameState?.isTowerSellbackMode) return true;
  if (isMapProgressionGateActive()) return true;
  if (document.querySelector('.item-reveal-overlay.is-open, .dungeon-reward-overlay, .dungeon-empty-overlay:not(.is-out)')) return true;
  const instruction = document.querySelector('[id$="Instructions"]');
  if (instruction && isShortcutUiVisible(instruction)) return true;
  for (const overlay of document.querySelectorAll('.modal-overlay.active')) {
    if (!SCREEN_HOTKEY_MODAL_IDS.has(overlay.id)) return true;
  }
  return false;
}

/** Drop keyboard focus so a closed dialog doesn't leave a focus ring on the button that opened it. */
function blurShortcutFocus() {
  const active = document.activeElement;
  if (active && active !== document.body && active !== document.documentElement && typeof active.blur === 'function') {
    active.blur();
  }
}

/** Stop an in-progress wave and leave it paused after the screen closes. */
function pauseActiveWaveForShortcut() {
  if (!gameState?.wave?.isActive || gameState.gameOver) return;
  gameState.pausedByPlayer = true;
  pauseGameWithAudio({ loop: 'ambient' });
  window.syncPauseButton?.();
}

function syncGameSpeedButton() {
  const btn = document.getElementById('gameSpeedBtn');
  const loop = window.gameLoop;
  if (!btn || !loop) return;
  const speed = loop.getGameSpeed();
  btn.dataset.speed = String(speed);
  const label = btn.querySelector('.game-speed-label');
  if (label) label.innerHTML = `${speed}<span class="game-speed-x">x</span>`;
  btn.classList.toggle('cta-blue', speed === 1);
  btn.classList.toggle('cta-yellow', speed > 1);
  btn.setAttribute('aria-label', `Game speed ${speed}x (F)`);
}

function cycleGameSpeedFromUi() {
  const loop = window.gameLoop;
  if (!loop || gameState?.tutorialMode || gameState?.gameOver) return;
  loop.cycleGameSpeed();
  syncGameSpeedButton();
  const btn = document.getElementById('gameSpeedBtn');
  if (btn) {
    btn.classList.remove('is-bumped');
    void btn.offsetWidth;
    btn.classList.add('is-bumped');
  }
  window.AudioManager?.playSFX?.('button1', { dedupeMs: 60 });
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key !== 'f' && e.key !== 'F') return;
    if (isTypingShortcutTarget(e.target) || isTypingShortcutTarget(document.activeElement)) return;
    if (document.body.classList.contains('game-not-started')) return;
    if (document.querySelector('.modal-overlay.active')) return;
    const btn = document.getElementById('gameSpeedBtn');
    if (!btn || window.getComputedStyle(btn).display === 'none') return;
    e.preventDefault();
    cycleGameSpeedFromUi();
  });

  // Build-phase shortcut.
  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key !== 'd' && e.key !== 'D') return;
    if (isTypingShortcutTarget(e.target) || isTypingShortcutTarget(document.activeElement)) return;
    e.preventDefault();
    window.toggleDebugMode?.();
  });

  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key !== 'w' && e.key !== 'W') return;
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
      return;
    }
    if (document.body.classList.contains('game-not-started')) return;
    if (document.querySelector('.modal-overlay.active')) return;
    e.preventDefault();
    setWaterPowerOverlayEnabled(!CONFIG.SHOW_WATER_POWER_OVERLAY, { toast: true });
  });

  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.code !== 'Space' && e.key !== ' ') return;
    if (gameState?.momentReel?.playing) return;
    const active = document.activeElement;
    if (active && (
      active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT' ||
      active.tagName === 'BUTTON' ||
      active.tagName === 'A' ||
      active.isContentEditable ||
      active.getAttribute?.('role') === 'button'
    )) {
      return;
    }
    const pauseBtn = document.getElementById('pauseBtn');
    if (!pauseBtn || pauseBtn.disabled) return;
    const pauseStyle = window.getComputedStyle(pauseBtn);
    if (pauseStyle.display === 'none' || pauseStyle.visibility === 'hidden') return;
    if (document.querySelector('.modal-overlay.active')) return;
    if (gameState?.tutorialMode) {
      const step = getTutorialStep(getTutorialProgress());
      if (step?.target !== '#pauseBtn') return;
    }
    e.preventDefault();
    pauseBtn.click();
  });

  document.addEventListener('keydown', (e) => {
    // F5 is the usual PC quick-save key, but it reloads a browser page. F6 saves; F9 loads.
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key !== 'F6' && e.key !== 'F9') return;
    if (gameState?.momentReel?.playing) return;
    const offer = e.key === 'F6' ? canOfferQuickSave() : canOfferQuickLoad();
    if (!offer) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'F6') void handleQuickSaveShortcut();
    else void handleQuickLoadShortcut();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const entry = SCREEN_HOTKEYS.find((item) => item.key === e.key);
    if (!entry) return;
    if (isTypingShortcutTarget(e.target) || isTypingShortcutTarget(document.activeElement)) return;
    if (screenShortcutBlocked()) return;
    const modal = document.getElementById(entry.modalId);
    if (modal?.classList.contains('active')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const top = pickTopmostShortcutPanel(document.querySelectorAll('.modal-overlay.active'));
      if (top?.id === entry.modalId) {
        blurShortcutFocus();
        entry.close();
      }
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    pauseActiveWaveForShortcut();
    entry.open();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const root = findTopmostDialogRoot();
    const dismissBtn = (root && findEscapeButton(root)) || findGameOverReturnButton();
    if (dismissBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      blurShortcutFocus();
      dismissBtn.click();
      return;
    }
    if (e.repeat || screenShortcutBlocked()) return;
    if (isTypingShortcutTarget(e.target) || isTypingShortcutTarget(document.activeElement)) return;
    const splash = document.getElementById('settingsModal');
    if (splash?.classList.contains('active')) return;
    if (document.body.classList.contains('game-not-started')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    pauseActiveWaveForShortcut();
    openSplashScreen(true);
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isTypingShortcutTarget(e.target) || isTypingShortcutTarget(document.activeElement)) return;

    const speechDismissBtn = findTopmostSpeechBubbleDismissButton();
    const root = speechDismissBtn ? null : findTopmostDialogRoot({ preferInstructions: true });
    const confirmBtn = speechDismissBtn || (root && findConfirmButton(root)) || findGameOverReturnButton();
    if (!confirmBtn) return;
    // Cancel the key before the browser activates whatever button still has focus
    // (the Lore opener stays focused, so Enter would close the screen and open it again).
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    blurShortcutFocus();
    confirmBtn.click();
  }, true);
}

/** Escape plain text for safe use inside tooltip HTML */
function escapeTooltipText(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Plain-text hover tooltip using TooltipSystem (no native `title`).
 * @param {HTMLElement} el
 * @param {string} text
 * @param {{ allowInTutorial?: boolean }} [options] - forwarded to TooltipSystem.show
 */
function splashTooltipDebug(...args) {
  if (CONFIG.DEBUG_MODE || (typeof window !== 'undefined' && window.__hexfireSplashTooltipDebug)) {
    console.log('[splash-tooltip]', ...args);
  }
}

function positionSplashMenuTooltip(clientX, clientY) {
  const el = document.getElementById('splash-menu-tooltip');
  if (!el || el.hidden) return;
  const tooltipWidth = el.offsetWidth || 200;
  const tooltipHeight = el.offsetHeight || 50;
  const offsetY = 50;
  let left = clientX - tooltipWidth / 2;
  let top = clientY - tooltipHeight - offsetY;
  const padding = 10;
  if (left < padding) {
    left = padding;
  } else if (left + tooltipWidth > window.innerWidth - padding) {
    left = window.innerWidth - tooltipWidth - padding;
  }
  if (top < padding) {
    top = clientY + offsetY;
  }
  if (top + tooltipHeight > window.innerHeight - padding) {
    top = window.innerHeight - tooltipHeight - padding;
  }
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

const splashHoverIntent = createHoverIntentGate();
/** @type {{ text: string, clientX: number, clientY: number }|null} */
let splashHoverTip = null;

function paintSplashMenuTooltip(text, clientX, clientY) {
  if (getTooltipLevel() === 'none') return;
  const el = document.getElementById('splash-menu-tooltip');
  if (!el) return;
  gameState?.inputHandler?.tooltipSystem?.hide();
  el.innerHTML = `<div class="splash-menu-tooltip-inner">${escapeTooltipText(text)}</div>`;
  el.hidden = false;
  positionSplashMenuTooltip(clientX, clientY);
  requestAnimationFrame(() => {
    if (!el.hidden) positionSplashMenuTooltip(splashHoverTip?.clientX ?? clientX, splashHoverTip?.clientY ?? clientY);
  });
}

function showSplashMenuTooltip(text, clientX, clientY, intentKey) {
  if (getTooltipLevel() === 'none') return;
  splashHoverTip = { text, clientX, clientY };
  splashHoverIntent.request(intentKey || text, {
    conceal() {
      const el = document.getElementById('splash-menu-tooltip');
      if (!el) return;
      el.hidden = true;
    },
    show() {
      const tip = splashHoverTip;
      if (!tip) return;
      paintSplashMenuTooltip(tip.text, tip.clientX, tip.clientY);
    },
  });
}

function hideSplashMenuTooltip() {
  splashHoverIntent.cancel();
  splashHoverTip = null;
  const el = document.getElementById('splash-menu-tooltip');
  if (!el) return;
  el.hidden = true;
  el.innerHTML = '';
}

function bindTooltipPlainText(el, text, options = {}) {
  if (!el || text == null || text === '') return;
  if (el.dataset.hexfireTooltipBound === '1') return;
  el.dataset.hexfireTooltipBound = '1';
  el.removeAttribute('title');
  const tooltipContent = `<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">${escapeTooltipText(text)}</div>`;
  const splashMenuEl = !!el.closest('#settingsModal');
  el.addEventListener('mouseenter', (e) => {
    const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
    if (splashMenuEl) {
      splashTooltipDebug('mouseenter', el.id || el.className, {
        hasTooltipSystem: !!tooltipSystem,
        tooltipLevel: getTooltipLevel(),
        tutorialMode: !!gameState?.tutorialMode,
      });
    }
    if (splashMenuEl) {
      if (gameState?.tutorialMode && !options.allowInTutorial) return;
      showSplashMenuTooltip(text, e.clientX, e.clientY, el);
      const tip = document.getElementById('splash-menu-tooltip');
      const rect = tip?.getBoundingClientRect?.();
      splashTooltipDebug('after show', {
        target: 'splash-menu-tooltip',
        hidden: tip?.hidden,
        rect: rect
          ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) }
          : null,
      });
    } else if (tooltipSystem) {
      tooltipSystem.show(tooltipContent, e.clientX, e.clientY, options);
    }
  });
  el.addEventListener('mouseleave', (e) => {
    const next = e.relatedTarget;
    if (next?.closest?.('[data-tooltip]')) return;
    if (splashMenuEl) {
      hideSplashMenuTooltip();
      return;
    }
    const ts = gameState?.inputHandler?.tooltipSystem;
    if (ts && !ts.isFromCanvas()) ts.hide();
  });
  el.addEventListener('mousemove', (e) => {
    if (splashMenuEl) {
      if (splashHoverTip) {
        splashHoverTip.clientX = e.clientX;
        splashHoverTip.clientY = e.clientY;
      }
      if (!document.getElementById('splash-menu-tooltip')?.hidden) {
        positionSplashMenuTooltip(e.clientX, e.clientY);
      }
      return;
    }
    const ts = gameState?.inputHandler?.tooltipSystem;
    if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
  });
}

/**
 * Wire every descendant with a data-tooltip attribute (plain text).
 * @param {ParentNode} root
 * @param {{ allowInTutorial?: boolean }} [options]
 */
function bindDataTooltipsIn(root, options = {}) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('[data-tooltip]').forEach((el) => {
    const t = el.getAttribute('data-tooltip');
    if (t) bindTooltipPlainText(el, t, options);
  });
}

const DEBUG_PANEL_COLLAPSED_STORAGE_KEY = 'hexfire_debug_panel_collapsed';

/** Game tooltips on debug panel controls; reads data-tooltip on hover so collapse btn text can update. */
function bindDebugPanelDynamicTooltips(root) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll('[data-tooltip]').forEach((el) => {
    if (el.dataset.debugPanelTooltipBound === '1') return;
    el.dataset.debugPanelTooltipBound = '1';
    el.removeAttribute('title');
    el.addEventListener('mouseenter', (e) => {
      const text = el.getAttribute('data-tooltip');
      if (!text) return;
      const tooltipContent = `<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">${escapeTooltipText(text)}</div>`;
      gameState?.inputHandler?.tooltipSystem?.show(tooltipContent, e.clientX, e.clientY, { allowInTutorial: true });
    });
    el.addEventListener('mouseleave', () => {
      gameState?.inputHandler?.tooltipSystem?.hide();
    });
    el.addEventListener('mousemove', (e) => {
      const ts = gameState?.inputHandler?.tooltipSystem;
      if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
    });
  });
}

function wireDebugPanelChrome() {
  const panel = document.getElementById('debugWaveSelectorPanel');
  if (!panel) return;

  bindDebugPanelDynamicTooltips(panel);

  const collapseBtn = document.getElementById('debugPanelCollapseBtn');
  const applyCollapsed = (collapsed) => {
    panel.classList.toggle('debug-panel--collapsed', collapsed);
    if (collapseBtn) {
      collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      collapseBtn.textContent = collapsed ? '▸' : '▾';
      collapseBtn.setAttribute(
        'data-tooltip',
        collapsed
          ? 'Expand the debug panel to show all cheats and tools.'
          : 'Collapse the debug panel to show only the header.'
      );
    }
  };

  let collapsed = false;
  try {
    collapsed = sessionStorage.getItem(DEBUG_PANEL_COLLAPSED_STORAGE_KEY) === '1';
  } catch (e) {
    collapsed = false;
  }
  applyCollapsed(collapsed);

  if (collapseBtn && !collapseBtn.dataset.debugCollapseWired) {
    collapseBtn.dataset.debugCollapseWired = '1';
    collapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      collapsed = !panel.classList.contains('debug-panel--collapsed');
      applyCollapsed(collapsed);
      try {
        sessionStorage.setItem(DEBUG_PANEL_COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
      } catch (err) {
        // ignore private mode
      }
    });
  }
}

/** @returns {string} */
function buildExperienceOverlayTooltipText() {
  const level = Math.max(1, Math.floor(Number(gameState?.player?.level) || 1));
  const currentXP = Math.max(0, Math.floor(Number(gameState?.player?.xp) || 0));
  const nextLevelXP = getLevelThreshold(level + 1);
  const base =
    'Experience points earned by extinguishing fires. Level up to unlock new towers and upgrades.';
  if (!Number.isFinite(nextLevelXP)) return base;
  const remaining = Math.max(0, nextLevelXP - currentXP);
  const xpLevel = getPlayerLevel(currentXP);
  const pendingSuffix =
    remaining === 0 && xpLevel > level ? ' (threshold reached)' : ` (${remaining} to go)`;
  return `${base} Next level (${level + 1}): ${nextLevelXP} XP${pendingSuffix}.`;
}

/** @returns {string} HTML tooltip for overlay XP row (includes specialty tree footnote). */
function buildExperienceOverlayTooltipHtml() {
  const text = buildExperienceOverlayTooltipText();
  const footnote = 'Click to view your specialty tree';
  return `<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">${escapeTooltipText(text)}</div><div style="font-size: 11px; color: #AAAAAA; margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 8px;">${escapeTooltipText(footnote)}</div>`;
}

/** Live extinguished-vs-par line for the HUD fires tooltip. */
function buildFiresExtinguishedTooltipHtml() {
  const waveNumber = Math.max(1, Math.floor(Number(gameState?.wave?.number)) || 1);
  const par = getWaveExtinguishPar(waveNumber);
  const extinguished = gameState?.wave?.isActive
    ? (gameState.fireSystem?.getTotalFiresExtinguishedThisWave?.() || 0)
    : 0;
  const burning = Math.max(0, Math.floor(Number(gameState?.gridSystem?.getStats?.()?.burningHexes)) || 0);
  const text = `Extinguished — fires extinguished during the current wave: ${extinguished.toLocaleString()}/${par.toLocaleString()} (par). Hexes currently on fire: ${burning.toLocaleString()}. Resets when the next wave starts.`;
  return `<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">${escapeTooltipText(text)}</div>`;
}

/** Dungeon entrances flooded (extinguished) this wave group — HUD stat + Hunter Award requirement. */
function buildDungeonsFloodedThisGroupTooltipHtml() {
  const flooded = Math.max(0, Math.floor(Number(gameState?.wave?.dungeonsFloodedThisGroup) || 0));
  const waveGroup = Math.max(
    1,
    Math.floor(Number(gameState.waveSystem?.currentWaveGroup ?? gameState?.wave?.currentGroup) || 1),
  );
  const hunterMin = getHunterMinFloodsForWaveGroup(waveGroup);
  const hunterLine =
    hunterMin === 1
      ? 'Hunter Award: flood 1 or more dungeon entrances this wave group.'
      : `Hunter Award: flood ${hunterMin} or more dungeon entrances this wave group.`;
  const text = `Current number of dungeon entrances flooded this wave group. ${hunterLine}`;
  return `<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">${escapeTooltipText(text)}</div>`;
}

/** Main menu / splash: bind game tooltips on every data-tooltip control (works during tutorial). */
function wireSplashMenuTooltips() {
  const modal = document.getElementById('settingsModal');
  if (!modal) {
    splashTooltipDebug('wire skipped: #settingsModal missing');
    return;
  }
  const options = { allowInTutorial: true };
  const targets = [...modal.querySelectorAll('[data-tooltip]')];
  let newlyBound = 0;
  targets.forEach((el) => {
    const text = el.getAttribute('data-tooltip');
    if (!text) return;
    const wasBound = el.dataset.hexfireTooltipBound === '1';
    bindTooltipPlainText(el, text, options);
    if (!wasBound && el.dataset.hexfireTooltipBound === '1') newlyBound += 1;
  });
  modal.dataset.splashMenuTooltips = '1';
  splashTooltipDebug('wire complete', {
    targets: targets.map((el) => el.id || el.getAttribute('data-tooltip')?.slice(0, 24)),
    newlyBound,
    tooltipLevel: getTooltipLevel(),
    hasTooltipSystem: !!gameState?.inputHandler?.tooltipSystem,
    hint: 'Set window.__hexfireSplashTooltipDebug = true for logs without debug mode',
  });
}

// Setup tooltips for overlay panel rows (XP, town health, score, currency, etc.)
function setupOverlayTooltips() {
  document.querySelectorAll('.overlay-row-tooltip').forEach((row) => {
    if (row.closest('#settingsModal')) return;
    if (row.id === 'overlayLevelXpRow') {
      row.addEventListener('mouseenter', (e) => {
        const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
        if (!tooltipSystem) return;
        tooltipSystem.show(buildExperienceOverlayTooltipHtml(), e.clientX, e.clientY);
      });
      row.addEventListener('mouseleave', () => {
        gameState?.inputHandler?.tooltipSystem?.hide();
      });
      row.addEventListener('mousemove', (e) => {
        const ts = gameState?.inputHandler?.tooltipSystem;
        if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
      });
      return;
    }
    if (row.id === 'overlayFiresExtinguishedTip') {
      row.addEventListener('mouseenter', (e) => {
        const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
        if (!tooltipSystem) return;
        tooltipSystem.show(buildFiresExtinguishedTooltipHtml(), e.clientX, e.clientY);
      });
      row.addEventListener('mouseleave', () => {
        gameState?.inputHandler?.tooltipSystem?.hide();
      });
      row.addEventListener('mousemove', (e) => {
        const ts = gameState?.inputHandler?.tooltipSystem;
        if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
      });
      return;
    }
    if (row.id === 'overlayDungeonsFloodedThisGroupTip') {
      row.addEventListener('mouseenter', (e) => {
        const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
        if (!tooltipSystem) return;
        tooltipSystem.show(buildDungeonsFloodedThisGroupTooltipHtml(), e.clientX, e.clientY);
      });
      row.addEventListener('mouseleave', () => {
        gameState?.inputHandler?.tooltipSystem?.hide();
      });
      row.addEventListener('mousemove', (e) => {
        const ts = gameState?.inputHandler?.tooltipSystem;
        if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
      });
      return;
    }
    if (row.classList.contains('overlay-row-score')) {
      row.addEventListener('mouseenter', (e) => {
        const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
        if (!tooltipSystem) return;
        tooltipSystem.show(getStarRatingHudTooltipHtml(), e.clientX, e.clientY);
      });
      row.addEventListener('mouseleave', () => {
        gameState?.inputHandler?.tooltipSystem?.hide();
      });
      row.addEventListener('mousemove', (e) => {
        const ts = gameState?.inputHandler?.tooltipSystem;
        if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
      });
      return;
    }
    const tooltipText = row.getAttribute('data-tooltip');
    if (!tooltipText) return;
    bindTooltipPlainText(row, tooltipText);
  });

  const shieldEl = document.getElementById('tutorialShieldOverlay');
  if (shieldEl && shieldEl.getAttribute('data-tooltip')) {
    bindTooltipPlainText(shieldEl, shieldEl.getAttribute('data-tooltip'), { allowInTutorial: true });
  }

  wireSplashMenuTooltips();
}

// Setup UI event listeners
function setupUI() {
  // Update stats display
  updateUI();
  
  // Tab switching
  const tabButtons = document.querySelectorAll('.tab-button');
  tabButtons.forEach(button => {
    button.addEventListener('click', () => {
      // Disable shop tab when in upgrade mode
      const tabName = button.dataset.tab;
      if ((gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.isMovementTokenMode) && tabName === 'shop') {
        return;
      }
      if (tabName === 'shop') {
        gameState.hintSystem?.noteShopTabOpened?.();
      }
      if (gameState.isMovementTokenMode && tabName !== 'inventory') {
        return;
      }
      switchTab(tabName);
    });
  });
  
  // Shop sub-tab switching (scoped to shop tab so inventory can reuse the same button classes)
  const shopSubTabButtons = document.querySelectorAll('#shopTab .shop-sub-tab-button');
  shopSubTabButtons.forEach(button => {
    button.addEventListener('click', () => {
      const subTabName = button.dataset.shopSubTab;
      if (gameState.isMovementTokenMode) {
        return;
      }
      switchShopSubTab(subTabName);
    });
  });

  const inventoryTabRoot = document.getElementById('inventoryTab');
  if (inventoryTabRoot) {
    inventoryTabRoot.querySelectorAll('.shop-sub-tab-button[data-inventory-sub-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        const subTabName = button.dataset.inventorySubTab;
        if ((gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode) && subTabName === 'artifacts') {
          return;
        }
        if (gameState.isMovementTokenMode && subTabName !== 'items') {
          return;
        }
        if (subTabName) switchInventorySubTab(subTabName);
      });
    });
  }
  
  // Pause button handler is set up in init() function, not here
  // (Removed duplicate handler that was causing two-click issue)
  
  // Upgrade plans click handler removed - plans are now clickable in inventory Items tab
  
  // Initialize inventory
  updateInventory();
  
  // Menu button (opens splash screen)
  const settingsBtn = document.getElementById('settingsBtn');
  if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
      if (gameState.isMovementTokenMode || gameState.isTowerSellbackMode) return;
      openSplashScreen(true); // true = from menu button (show save/close)
    });
  }
  window.syncMenuButton?.();
  
  // Setup scenario modals
  setupScenarioModals();
  
  // Setup keyboard shortcuts (Enter for confirm/continue in modals)
  setupKeyboardShortcuts();

  // Map zoom helpers used by keyboard shortcuts + save/load
  window.applyMapZoomSetting = applyMapZoomSetting;
  window.updateMapZoomSettingsUI = updateMapZoomSettingsUI;
  // Ensure renderer matches loaded user setting (constructor already reads CONFIG.MAP_ZOOM)
  applyMapZoomSetting({ zoom: CONFIG.MAP_ZOOM ?? CONFIG.MAP_ZOOM_DEFAULT ?? 1, persist: false });
  
  // Setup overlay row tooltips (XP, town health, score, currency, etc.)
  setupOverlayTooltips();

  // Initialize debug mode toggle to match CONFIG value (in case it's set in config file)
  const debugModeCheckbox = document.getElementById('settingDebugMode');
  if (debugModeCheckbox) {
    debugModeCheckbox.checked = CONFIG.DEBUG_MODE;
  }
  updateDebugPanelVisibility();
  updateFpsCounterVisibility();
  updateHudGlassMode();
  
  // Side panel toggle button
  const sidePanelToggle = document.getElementById('sidePanelToggle');
  const sidePanel = document.getElementById('sidePanel');
  
  // Track if mouse is hovering over sidebar
  window.isMouseOverSidebar = false;
  
  // Helper function to check if mouse is over sidebar
  window.checkMouseOverSidebar = () => {
    return window.isMouseOverSidebar || false;
  };
  
  // Helper function to toggle sidebar programmatically
  window.toggleSidebar = (open) => {
    if (!sidePanel || !sidePanelToggle) return;
    
    const shouldBeOpen = open !== undefined ? open : !sidePanel.classList.contains('collapsed');
    
    if (shouldBeOpen) {
      sidePanel.classList.remove('collapsed');
      sidePanelToggle.style.right = 'var(--side-toggle-open-right)';
    } else {
      // Only close if mouse is not hovering over sidebar
      if (!window.checkMouseOverSidebar()) {
        sidePanel.classList.add('collapsed');
        sidePanelToggle.style.right = '0';
      }
    }
    if (typeof updateTutorialButtonsPosition === 'function') {
      updateTutorialButtonsPosition();
    }
  };
  
  if (sidePanelToggle && sidePanel) {
    // Ensure sidebar starts open (not collapsed)
    sidePanel.classList.remove('collapsed');
    sidePanelToggle.style.right = 'var(--side-toggle-open-right)';
    
    // Track mouse hover over sidebar
    sidePanel.addEventListener('mouseenter', () => {
      window.isMouseOverSidebar = true;
    });
    
    sidePanel.addEventListener('mouseleave', () => {
      window.isMouseOverSidebar = false;
    });
    
    // Also track hover over toggle button
    sidePanelToggle.addEventListener('mouseenter', () => {
      window.isMouseOverSidebar = true;
    });
    
    sidePanelToggle.addEventListener('mouseleave', () => {
      window.isMouseOverSidebar = false;
    });
    
    sidePanelToggle.addEventListener('click', () => {
      const isCollapsed = sidePanel.classList.toggle('collapsed');
      // Update button position
      sidePanelToggle.style.right = isCollapsed ? '0' : 'var(--side-toggle-open-right)';
      if (window.AudioManager) window.AudioManager.playSFX(isCollapsed ? 'close' : 'open');
      if (typeof updateTutorialButtonsPosition === 'function') {
        updateTutorialButtonsPosition();
      }
      if (gameState.tutorialMode && typeof updateTutorialArrow === 'function') {
        updateTutorialArrow();
      }
    });
  }

  // Left overlays toggle — slides the top-left stats stack off-screen, leaving
  // only the toggle button visible and a compact floating stats bar up top.
  const leftOverlayToggle = document.getElementById('leftOverlayToggle');
  if (leftOverlayToggle) {
    leftOverlayToggle.addEventListener('click', () => {
      const collapsed = document.body.classList.toggle('left-overlays-collapsed');
      leftOverlayToggle.setAttribute('aria-label', collapsed ? 'Show stats overlays' : 'Hide stats overlays');
      leftOverlayToggle.dataset.tooltip = collapsed ? 'Show stats panels' : 'Hide stats panels';
      if (!collapsed) {
        syncMapTowersScrollMaxHeight();
        requestAnimationFrame(syncMapTowersScrollMaxHeight);
      }
      if (window.AudioManager) window.AudioManager.playSFX(collapsed ? 'close' : 'open');
      if (collapsed && typeof window.updateFloatingTopStats === 'function') {
        window.updateFloatingTopStats();
      }
    });
  }
  
  // Show splash screen on initial page load
  openSplashScreen(false); // false = initial load (hide save/close)
  void promptDisplayNameIfNeeded();
  installActiveRunLeaveSave();
}

/**
 * Update the compact floating stats bar (level | wave | timer | currency) that
 * appears along the top of the screen while the left overlays are hidden.
 * No-op while the overlays are visible to avoid unnecessary DOM writes.
 */
function updateFloatingTopStats() {
  if (!document.body.classList.contains('left-overlays-collapsed')) return;

  const floatingTimer = document.getElementById('floatingTimer');
  if (floatingTimer) {
    floatingTimer.textContent = formatActiveWaveTimerText(gameState);
    const tr = gameState.wave.timeRemaining;
    const low =
      gameState.wave.isActive &&
      !gameState.wave.untimedSurvival &&
      Number.isFinite(tr) &&
      tr <= 10;
    floatingTimer.style.color = low ? '#ff0065' : '#fff';
  }

  const floatingWave = document.getElementById('floatingWave');
  if (floatingWave) {
    if (gameState.tutorialMode) {
      floatingWave.textContent = 'Tutorial';
    } else if (gameState.wave.isScenario) {
      floatingWave.textContent = gameState.wave.scenarioName || 'Scenario';
    } else {
      const groupNumber = gameState.waveSystem ? (gameState.waveSystem.currentWaveGroup || 1) : 1;
      const waveInGroup = gameState.waveSystem ? (gameState.waveSystem.waveInGroup || 1) : 1;
      floatingWave.textContent = formatWaveGroupSlotDisplay(groupNumber, waveInGroup);
    }
  }

  const floatingLevel = document.getElementById('floatingLevel');
  if (floatingLevel) {
    floatingLevel.textContent = gameState.player.level;
  }
  const floatingLevelHexImg = document.getElementById('floatingLevelHexImg');
  if (floatingLevelHexImg) {
    const tierPath = getLevelTierSpritePath(gameState.player.level);
    if (floatingLevelHexImg.dataset.levelTier !== tierPath) {
      floatingLevelHexImg.src = tierPath;
      floatingLevelHexImg.dataset.levelTier = tierPath;
    }
  }

  const floatingCurrency = document.getElementById('floatingCurrency');
  if (floatingCurrency) {
    floatingCurrency.textContent = `$${gameState.player.currency || 0}`;
  }
}
window.updateFloatingTopStats = updateFloatingTopStats;

/** Selected scenario in the Load Scenario modal (persists between open/close). */
let loadScenarioSelectedName = null;

/**
 * Setup scenario modals and handlers
 */
function setupScenarioModals() {
  // Splash screen / Main menu modal
  const settingsModal = document.getElementById('settingsModal');
  const saveGameBtn = document.getElementById('saveGameBtn');
  const splashNewGameBtn = document.getElementById('splashNewGameBtn');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  
  if (saveGameBtn) {
    saveGameBtn.addEventListener('click', async () => {
      // Don't close splash screen - just open save game modal on top
      // Splash will stay open behind the save game modal
      await openSaveGameModal();
    });
  }
  
  document.getElementById('splashContinueBtn')?.addEventListener('click', async () => {
    const slot = await getMostRecentSaveSlot();
    if (slot === undefined) return;
    if (window.AudioManager) window.AudioManager.playSFX('button1');
    await commitLoadedGame(slot);
  });

  const confirmReplaceContinueRunIfNeeded = async () => {
    const pausedMenu = document.getElementById('settingsModal')?.classList.contains('splash-screen--paused');
    if (pausedMenu) return true;
    const continueBtn = document.getElementById('splashContinueBtn');
    if (!continueBtn || continueBtn.style.display === 'none') return true;
    const slot = await getMostRecentSaveSlot();
    if (slot === undefined) return true;
    return showConfirmModal({
      title: 'Start a new run?',
      message:
        'This ends your current run for Continue Run. Manual save slots are not deleted. After you begin, Continue Run will resume this new run—not the one saved now.',
      confirmText: 'Start New Run',
      cancelText: 'Cancel',
      confirmButtonClass: 'cta-purple',
    });
  };

  const handleSplashNewGameMenu = async () => {
    const isActiveRun = !document.body.classList.contains('game-not-started') && !gameState.gameOver;
    if (isActiveRun) {
      const confirmed = await showConfirmModal({
        title: 'Start New Run?',
        message:
          'This abandons your current run. Manual save slots are kept. Continue Run will point at your next new run once you start it.',
        confirmText: 'Start New Run',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-purple',
      });
      if (!confirmed) return;
    } else if (!(await confirmReplaceContinueRunIfNeeded())) {
      return;
    }
    if (window.AudioManager) window.AudioManager.playSFX('button1');
    openMenuNewGameHub();
  };

  const startCampaignFromNewGameHub = () => {
    if (window.AudioManager) window.AudioManager.playSFX('new_game');
    closeMenuNewGameHub();
    closeSplashScreen();
    startNewGame();
  };

  const openScenarioFromNewGameHub = () => {
    if (window.AudioManager) window.AudioManager.playSFX('button1');
    closeMenuNewGameHub();
    openLoadScenarioModal();
  };

  if (splashNewGameBtn) {
    splashNewGameBtn.addEventListener('click', () => void handleSplashNewGameMenu());
  }
  document.querySelectorAll('[data-splash-new-game]').forEach((btn) => {
    btn.addEventListener('click', () => void handleSplashNewGameMenu());
  });
  document.getElementById('newGameCampaignBtn')?.addEventListener('click', () => startCampaignFromNewGameHub());
  document.getElementById('newGameScenarioBtn')?.addEventListener('click', () => openScenarioFromNewGameHub());

  const startSplashDailyChallenge = () => void startChallengeFromMenu('daily');
  const splashDailyChallengeBtn = document.getElementById('splashDailyChallengeBtn');
  if (splashDailyChallengeBtn) {
    splashDailyChallengeBtn.addEventListener('click', startSplashDailyChallenge);
  }
  document.querySelectorAll('[data-splash-daily-challenge]').forEach((btn) => {
    btn.addEventListener('click', startSplashDailyChallenge);
  });
  
  const openSplashLoadGame = (e, btn) => {
    if (btn.disabled) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    void openLoadGameModal();
  };
  document.querySelectorAll('[data-splash-load-game]').forEach((btn) => {
    btn.addEventListener('click', (e) => openSplashLoadGame(e, btn));
  });

  const openSplashLoadScenario = () => openLoadScenarioModal();
  document.querySelectorAll('[data-splash-load-scenario]').forEach((btn) => {
    btn.addEventListener('click', openSplashLoadScenario);
  });

  const handleSplashTutorial = async () => {
    const isGameStarted = !document.body.classList.contains('game-not-started');
    const confirmed = await showConfirmModal({
      title: isGameStarted ? 'Open Tutorial?' : 'Start Tutorial?',
      message: isGameStarted
        ? 'This saves your current run, then opens the tutorial. Your run comes back when you leave the tutorial.'
        : 'Are you sure you want to load the tutorial? You’ll be guided through the basics in a hands-on lesson.',
      confirmText: 'Start Tutorial',
      cancelText: 'Cancel',
      confirmButtonClass: 'cta-purple',
    });
    if (!confirmed) return;
    if (isGameStarted) {
      closeSplashScreen();
      await enterTutorialMode({ restoreOnExit: true });
    } else {
      closeSplashScreen();
      startNewGame({ skipStoryAndEnterTutorial: true });
    }
  };
  document.querySelectorAll('[data-splash-tutorial]').forEach((btn) => {
    btn.addEventListener('click', () => void handleSplashTutorial());
  });

  const openSplashLeaderboard = () => openLeaderboardModal();
  const splashLeaderboardBtn = document.getElementById('splashLeaderboardBtn');
  if (splashLeaderboardBtn) {
    splashLeaderboardBtn.addEventListener('click', openSplashLeaderboard);
  }
  document.querySelectorAll('[data-splash-leaderboard]').forEach((btn) => {
    btn.addEventListener('click', openSplashLeaderboard);
  });
  document.getElementById('closeControlsBtn')?.addEventListener('click', () => {
    closeControlsModal();
  });
  if (closeSettingsBtn) {
    closeSettingsBtn.addEventListener('click', () => {
      closeSplashScreen();
    });
  }
  
  // Close splash screen on backdrop click (but not on initial load)
  if (settingsModal) {
    settingsModal.addEventListener('click', (e) => {
      if (e.target === settingsModal) {
        // Only allow closing if save/close buttons are visible (not initial load)
        const saveBtn = document.getElementById('saveGameBtn');
        const closeBtn = document.getElementById('closeSettingsBtn');
        if (saveBtn && saveBtn.style.display !== 'none' && closeBtn && closeBtn.style.display !== 'none') {
          closeSplashScreen();
        }
      }
    });
  }
  
  // Settings modal (inner)
  const settingsModalInner = document.getElementById('settingsModalInner');
  const closeSettingsModalBtn = document.getElementById('closeSettingsModalBtn');
  
  if (closeSettingsModalBtn) {
    closeSettingsModalBtn.addEventListener('click', () => {
      closeSettingsModalInner();
    });
  }
  
  // Advanced Settings modal
  const advancedSettingsModal = document.getElementById('advancedSettingsModal');
  const openAdvancedSettingsBtn = document.getElementById('openAdvancedSettingsBtn');
  const closeAdvancedSettingsBtn = document.getElementById('closeAdvancedSettingsBtn');
  
  if (openAdvancedSettingsBtn) {
    openAdvancedSettingsBtn.addEventListener('click', () => {
      openAdvancedSettingsModal();
    });
  }
  
  if (closeAdvancedSettingsBtn) {
    closeAdvancedSettingsBtn.addEventListener('click', () => {
      closeAdvancedSettingsModal();
    });
  }

  const resetHintsBtn = document.getElementById('resetHintsBtn');
  if (resetHintsBtn) {
    resetHintsBtn.addEventListener('click', () => {
      gameState.hintSystem?.resetSeen();
      if (window.AudioManager) window.AudioManager.playSFX('button1');
      showActionToast('Tips reset. They’ll show again the next time you trigger them.', 'positive', 3500);
    });
  }
  
  // Exit tutorial button - with confirmation
  const exitTutorialBtn = document.getElementById('exitTutorialBtn');
  if (exitTutorialBtn) {
    exitTutorialBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmModal({
        title: 'Exit Tutorial?',
        message: 'Are you sure you want to exit the tutorial? You can pick back up where you left off any time using the main menu.',
        confirmText: 'Exit tutorial',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-orange',
        aboveTutorial: true,
      });
      if (confirmed) {
        await exitTutorialMode();
      }
    });
  }

  // Tutorial Restart button - with confirmation
  const tutorialStartOverBtn = document.getElementById('tutorialStartOverBtn');
  if (tutorialStartOverBtn) {
    tutorialStartOverBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmModal({
        title: 'Restart Tutorial?',
        message: 'Are you sure you want to restart the tutorial? Your progress will be reset to the beginning.',
        confirmText: 'Restart tutorial',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-lime',
        aboveTutorial: true,
      });
    if (confirmed) {
      // Clear all tutorial UI elements immediately so no old speech bubbles/arrows remain visible
      const arrow = document.getElementById('tutorialArrow');
      const hexIndicator = document.getElementById('tutorialHexIndicator');
      const centeredBubble = document.getElementById('tutorialCenteredBubble');
      const shieldOverlay = document.getElementById('tutorialShieldOverlay');
      if (arrow) arrow.style.display = 'none';
      if (hexIndicator) hexIndicator.style.display = 'none';
      if (centeredBubble) centeredBubble.style.display = 'none';
      if (shieldOverlay) shieldOverlay.style.display = 'none';
      document.querySelectorAll('.tutorial-allowed').forEach(el => el.classList.remove('tutorial-allowed'));
      document.querySelectorAll('.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
      gameState.tutorialShieldApplyOnlyPathTower = false;
      gameState.tutorialShieldApplyPathTowerHex = null;

      clearTutorialState();
      setTutorialProgress(0);
      resetGameStateForTutorial();
      const pauseBtn = document.getElementById('pauseBtn');
      if (pauseBtn) pauseBtn.style.display = 'none';
      const startWaveBtn = document.getElementById('startWaveBtn');
      if (startWaveBtn) startWaveBtn.remove();
      const backToPlacementBtn = document.getElementById('backToPlacementModalBtn');
      if (backToPlacementBtn) backToPlacementBtn.remove();
      if (gameState.waveSystem) {
        armTutorialMapEntrance();
        gameState.waveSystem.enterPlacementMode();
      }
      const sidePanel = document.getElementById('sidePanel');
      const sidePanelToggle = document.getElementById('sidePanelToggle');
      if (sidePanel) sidePanel.classList.add('collapsed');
      if (sidePanelToggle) sidePanelToggle.style.right = '0';
      centerMapOnScreen();
      if (window.updateUI) window.updateUI();
      if (window.updateInventory) window.updateInventory();
      if (window.updateShop) window.updateShop();
      requestAnimationFrame(() => updateTutorialArrow());
      showActionToast('Tutorial restarted.', 'warning');
    }
    });
  }
  
  const openMetaProgressionBtn = document.getElementById('openMetaProgressionBtn');
  const closeMetaProgressionBtn = document.getElementById('closeMetaProgressionBtn');
  const metaProgressionModal = document.getElementById('metaProgressionModal');
  if (openMetaProgressionBtn) {
    openMetaProgressionBtn.addEventListener('click', () => {
      openMetaProgressionModal();
    });
  }
  if (closeMetaProgressionBtn) {
    closeMetaProgressionBtn.addEventListener('click', () => {
      closeMetaProgressionModal();
    });
  }
  const openBugInboxBtn = document.getElementById('openBugInboxBtn');
  if (openBugInboxBtn) {
    openBugInboxBtn.addEventListener('click', () => {
      openBugInboxModal();
    });
  }
  const closeBugInboxBtn = document.getElementById('closeBugInboxBtn');
  if (closeBugInboxBtn) {
    closeBugInboxBtn.addEventListener('click', () => closeBugInboxModal());
  }
  const clearBugInboxBtn = document.getElementById('clearBugInboxBtn');
  if (clearBugInboxBtn) {
    clearBugInboxBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmModal({
        title: 'Clear bug inbox?',
        message: 'This removes reports saved on this browser. Emails already sent are not affected.',
        confirmText: 'Clear inbox',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-red',
      });
      if (!confirmed) return;
      clearFeedbackInbox();
      renderBugInbox();
    });
  }
  const openUpdateLogBtn = document.getElementById('openUpdateLogBtn');
  const closeUpdateLogBtn = document.getElementById('closeUpdateLogBtn');
  const updateLogModal = document.getElementById('updateLogModal');
  if (openUpdateLogBtn) {
    openUpdateLogBtn.addEventListener('click', () => {
      openUpdateLogModal();
    });
  }
  if (closeUpdateLogBtn) {
    closeUpdateLogBtn.addEventListener('click', () => {
      closeUpdateLogModal();
    });
  }
  wireRunHistoryModal();
  wireAchievementsModal();
  wireLoreModal();
  wireMenuHubs(gameState, {
    openSettingsModalInner,
    openControlsModal,
    openFeedbackModal,
    refreshChallengeMenuStatus,
  });
  wireBetaAnalysisModal();
  wireMapProgressionModal(gameState, bindTooltipPlainText);
  wireSpecialtyModal(gameState);
  wireAwardRedemptionModal(gameState);
  wireTowerStatsModal(gameState, bindTooltipPlainText);
  wireSuperchargeModal(gameState);

  const splashFeedbackBtn = document.getElementById('splashFeedbackBtn');
  const cancelFeedbackModalBtn = document.getElementById('cancelFeedbackModalBtn');
  const sendFeedbackBtn = document.getElementById('sendFeedbackBtn');
  const feedbackModal = document.getElementById('feedbackModal');
  if (splashFeedbackBtn) {
    splashFeedbackBtn.addEventListener('click', () => {
      openFeedbackModal();
    });
  }
  if (cancelFeedbackModalBtn) {
    cancelFeedbackModalBtn.addEventListener('click', () => {
      closeFeedbackModal();
    });
  }
  document.querySelectorAll('.feedback-kind-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.feedback-kind-btn').forEach((other) => {
        const on = other === btn;
        other.classList.toggle('is-selected', on);
        other.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      const textarea = document.getElementById('feedbackMessageInput');
      if (textarea) {
        const kind = btn.dataset.feedbackKind;
        textarea.placeholder = kind === 'idea'
          ? 'What would you like to see?'
          : kind === 'other'
            ? 'Anything else on your mind?'
            : 'What broke, and what were you doing?';
      }
    });
  });
  if (sendFeedbackBtn) {
    sendFeedbackBtn.addEventListener('click', async () => {
      const textarea = document.getElementById('feedbackMessageInput');
      const msg = (textarea?.value || '').trim();
      if (!msg) {
        if (gameState.notificationSystem) {
          gameState.notificationSystem.showToast('Please enter a message.', 3000, 'neutral', { critical: true });
        } else {
          window.alert('Please enter a message.');
        }
        return;
      }
      const kind = document.querySelector('.feedback-kind-btn.is-selected')?.dataset.feedbackKind || 'bug';
      const cancelBtn = document.getElementById('cancelFeedbackModalBtn');
      const prevSendLabel = sendFeedbackBtn.textContent;
      sendFeedbackBtn.disabled = true;
      if (cancelBtn) cancelBtn.disabled = true;
      sendFeedbackBtn.textContent = 'Sending…';
      const inboxId = saveFeedbackInboxEntry({ kind, message: msg, gameState, status: 'sending' });
      try {
        const [email, central] = await Promise.allSettled([
          submitFeedbackReport(gameState, msg, kind),
          submitBetaFeedback(gameState, msg, kind),
        ]);
        if (email.status === 'rejected' && !(central.status === 'fulfilled' && central.value?.ok)) {
          throw email.reason;
        }
        updateFeedbackInboxEntry(inboxId, { status: 'sent' });
        if (textarea) textarea.value = '';
        closeFeedbackModal();
        const showSuccessToast = () => {
          if (gameState.notificationSystem) {
            gameState.notificationSystem.showToast('Sent. A copy is in Bug Inbox under Options → Support.', 4500, 'positive');
          } else {
            window.alert('Feedback sent. A copy is in Bug Inbox.');
          }
        };
        setTimeout(showSuccessToast, 80);
      } catch (err) {
        updateFeedbackInboxEntry(inboxId, { status: 'failed' });
        const m = err && err.message ? err.message : String(err);
        if (gameState.notificationSystem) {
          gameState.notificationSystem.showToast(m, 5000, 'negative', { critical: true });
        } else {
          window.alert(m);
        }
      } finally {
        sendFeedbackBtn.disabled = false;
        sendFeedbackBtn.textContent = prevSendLabel;
        if (cancelBtn) cancelBtn.disabled = false;
      }
    });
  }
  // Setup settings controls and update UI to reflect loaded settings
  setupSettingsControls();
  updateSettingsUI();
  syncSplashGameVersion();
  updateDebugPanelVisibility();
  
  // Setup story screen
  setupStoryScreen();
  
  // Load scenario modal
  const loadScenarioModal = document.getElementById('loadScenarioModal');
  const scenarioDropdown = document.getElementById('scenarioDropdown');
  const scenarioDropdownSelected = document.getElementById('scenarioDropdownSelected');
  const scenarioDropdownMenu = document.getElementById('scenarioDropdownMenu');
  const scenarioDropdownText = document.getElementById('scenarioDropdownText');
  const scenarioDescription = document.getElementById('scenarioDescription');
  const loadScenarioCancelBtn = document.getElementById('loadScenarioCancelBtn');
  const loadScenarioConfirmBtn = document.getElementById('loadScenarioConfirmBtn');
  
  // Populate scenario dropdown
  if (scenarioDropdownMenu) {
    const scenarioNames = getAllScenarioNames();
    scenarioDropdownMenu.innerHTML = '';
    
    scenarioNames.forEach(name => {
      const option = document.createElement('div');
      option.className = 'scenario-dropdown-option';
      option.textContent = name;
      option.addEventListener('click', () => {
        // Update selected option
        scenarioDropdownMenu.querySelectorAll('.scenario-dropdown-option').forEach(opt => {
          opt.classList.remove('selected');
        });
        option.classList.add('selected');
        
        // Update display
        loadScenarioSelectedName = name;
        scenarioDropdownText.textContent = name;
        closeAllCustomDropdowns();
        
        const scenario = getScenarioByName(name);
        if (scenarioDescription) {
          scenarioDescription.textContent = scenario?.description || 'No description available.';
          scenarioDescription.classList.remove('is-placeholder');
        }
        
        // Enable confirm button
        if (loadScenarioConfirmBtn) {
          loadScenarioConfirmBtn.disabled = false;
        }
      });
      scenarioDropdownMenu.appendChild(option);
    });
  }
  
  // Toggle dropdown
  if (scenarioDropdownSelected) {
    scenarioDropdownSelected.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCustomDropdown(scenarioDropdownSelected, scenarioDropdownMenu);
    });
  }
  
  // Close dropdown when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.scenario-dropdown') && !e.target.closest('.scenario-dropdown-menu')) {
      closeAllCustomDropdowns();
    }
  });
  
  // Cancel button
  if (loadScenarioCancelBtn) {
    loadScenarioCancelBtn.addEventListener('click', () => {
      closeLoadScenarioModal();
    });
  }
  
  // Confirm button
  if (loadScenarioConfirmBtn) {
    loadScenarioConfirmBtn.addEventListener('click', async () => {
      if (!loadScenarioSelectedName) return;
      
      // Check if mid-game (including if we're already in a scenario)
      const isMidGame = gameState.wave.isActive || gameState.wave.isScenario || gameState.wave.number > 1 || 
                       (gameState.towerSystem && gameState.towerSystem.getAllTowers().length > 0);
      
      // Close load scenario modal first to prevent modal stacking
      closeLoadScenarioModal();
      
      if (isMidGame) {
        const confirmed = await showConfirmModal({
          title: 'Load Scenario?',
          message: 'This will start a new game and reset your progress. Are you sure?',
          confirmText: 'Yes, Load Scenario',
          cancelText: 'Cancel'
        });
        
        if (!confirmed) {
          // User cancelled - don't load scenario, but don't reopen the modal
          return;
        }
      }
      
      // Load the scenario (splash screen will be closed inside loadScenario function)
      loadScenario(loadScenarioSelectedName);
    });
  }
  
  // Leaderboard modal
  const leaderboardModal = document.getElementById('leaderboardModal');
  const leaderboardCloseBtn = document.getElementById('leaderboardCloseBtn');
  const leaderboardRefreshBtn = document.getElementById('leaderboardRefreshBtn');
  if (leaderboardCloseBtn) {
    leaderboardCloseBtn.addEventListener('click', () => closeLeaderboardModal());
  }
  if (leaderboardRefreshBtn) {
    leaderboardRefreshBtn.addEventListener('click', () => openLeaderboardModal({ forceRefresh: true }));
  }
  document.getElementById('leaderboardPlayBtn')?.addEventListener('click', () => {
    const mode = leaderboardActiveBoard === 'weekly' ? 'weekly' : 'daily';
    void startChallengeFromMenu(mode);
  });
  document.getElementById('leaderboardRivalForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    void submitRivalCode();
  });
  document.getElementById('leaderboardList')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-rival]');
    if (!btn) return;
    removeRival(btn.dataset.removeRival);
    void openLeaderboardModal({ board: 'rivals', forceRefresh: true });
  });
  document.querySelectorAll('.leaderboard-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      openLeaderboardModal({ board: btn.dataset.board, forceRefresh: true });
    });
  });
  // Save game modal
  const saveGameModal = document.getElementById('saveGameModal');
  const closeSaveGameBtn = document.getElementById('closeSaveGameBtn');
  
  if (closeSaveGameBtn) {
    closeSaveGameBtn.addEventListener('click', () => {
      closeSaveGameModal();
    });
  }
  
  // Load game modal
  const loadGameModal = document.getElementById('loadGameModal');
  const closeLoadGameBtn = document.getElementById('closeLoadGameBtn');
  
  if (closeLoadGameBtn) {
    closeLoadGameBtn.addEventListener('click', () => {
      closeLoadGameModal();
    });
  }
  
}

/**
 * Check if there are any saves available
 * @returns {boolean} True if there are saves to load
 */
function hasAnySaves() {
  // Check autosave
  if (hasSaveData(null)) {
    return true;
  }
  
  // Check manual saves
  for (let i = 0; i < 10; i++) {
    if (hasSaveData(i)) {
      return true;
    }
  }
  
  return false;
}

/**
 * Update the Load Game button state based on available saves
 */
function applyLoadGameSplashButtonState(btn, hasSaves) {
  if (!btn) return;
  if (hasSaves) {
    btn.disabled = false;
    btn.classList.remove('disabled');
    btn.style.opacity = '1';
    btn.style.cursor = 'var(--cursor-default)';
  } else {
    btn.disabled = true;
    btn.classList.add('disabled');
    btn.style.opacity = '0.5';
    btn.style.cursor = 'not-allowed';
  }
}

function updateLoadGameButtonState() {
  warmSaveListSummaries();
  void updateContinueRunButton();
  const hasSaves = hasAnySaves();
  document.querySelectorAll('[data-splash-load-game]').forEach((btn) => {
    applyLoadGameSplashButtonState(btn, hasSaves);
  });
}

// Track if game was paused before opening splash (to prevent auto-resume on close)
let wasGamePausedBeforeSplash = false;

/**
 * True while a gameplay action is holding the pause (upgrade, inventory tool, level-up, etc.).
 * Between-waves and the pause button are not action pauses.
 * @returns {boolean}
 */
function gameplayActionPauseActive() {
  const gs = gameState;
  if (!gs) return false;
  return !!(
    gs.isUpgradeSelectionMode ||
    gs.isRepairSelectionMode ||
    gs.isPartsRecycleMode ||
    gs.isMovementTokenMode ||
    gs.isTowerSellbackMode ||
    gs.isDungeonRewardMode ||
    gs.isBundleReceiptMode ||
    gs.progressionSystem?.inLevelUpFlow
  );
}

/**
 * Pick the pause loop for the current pause. Action pauses use upgrade-loop;
 * between waves, manual pause, the realm map, and specialties use ambient.
 */
function restoreActionPauseLoop() {
  if (!window.gameLoop?.isPaused) return;
  const am = window.AudioManager;
  if (!am?.setPauseLoop) return;
  am.setPauseLoop(gameplayActionPauseActive() ? 'upgrade_loop' : 'ambient_loop');
  am.playAmbient();
}

/**
 * Pause the game loop and play the pause-screen loop.
 * `loop: 'upgrade'` is for automatic pauses (level-up, inventory actions).
 * `loop: 'ambient'` is for the pause button, realm map, and specialties.
 * Omit `loop` to keep the current track and only start it when this call pauses the loop.
 * @param {{ loop?: 'upgrade' | 'ambient' }} [options]
 */
function pauseGameWithAudio(options = {}) {
  gameState.inputHandler?.releaseHeldInventoryOnGameplayInterrupt?.();

  const am = window.AudioManager;
  if (options.loop === 'upgrade') am?.setPauseLoop?.('upgrade_loop');
  else if (options.loop === 'ambient') am?.setPauseLoop?.('ambient_loop');

  if (window.gameLoop && !window.gameLoop.isPaused) {
    window.gameLoop.pause();
    gameState.isPaused = true;
    if (am) {
      am.setMusicPaused(true);
      am.playAmbient();
    }
  } else if (options.loop && am?.playAmbient) {
    am.playAmbient();
  }
}

/**
 * Resume after an auto-pause tool finishes, unless the player had manually paused
 * or a mid-wave load has not been resumed yet.
 * @param {{ withAudio?: boolean }} [options]
 * @returns {boolean} true if the game was resumed
 */
function resumeUnlessPausedByPlayer({ withAudio = false } = {}) {
  if (!window.gameLoop?.isPaused) return false;
  if (playerPauseBlocksAutoResume()) {
    restoreActionPauseLoop();
    if (window.syncPauseButton) window.syncPauseButton();
    return false;
  }
  if (!shouldUnpauseAfterModalClose()) {
    restoreActionPauseLoop();
    if (window.syncPauseButton) window.syncPauseButton();
    return false;
  }
  if (withAudio) resumeGameWithAudio();
  else resumeGameSilently();
  if (window.syncPauseButton) window.syncPauseButton();
  return true;
}

/**
 * After load: if rewards were not collected yet, show the same modal again instead of placement.
 * @returns {boolean} true if a reward modal was opened (skip startPlacementPhase)
 */
function resumePendingRewardModalsAfterLoad(waveSystem) {
  if (!waveSystem || !gameState?.wave) return false;
  const w = gameState.wave;
  if (w.pendingGroupRewards?.isVictory) {
    waveSystem.showVictoryModal(w.pendingGroupRewards.digSiteRewards || []);
    return true;
  }
  if (w.pendingGroupRewards) {
    waveSystem.showWaveGroupCompleteModal(w.pendingGroupRewards.digSiteRewards || []);
    return true;
  }
  const pendingTownBonus = (w.townBonusAward || 0) + (w.townNoSpreadBonusAward || 0) + (w.perfectBonusAward || 0) + (w.vortexPersonalBestBonusAward || 0);
  if (w.isScenario && pendingTownBonus > 0 && w.isPlacementPhase && !w.isActive) {
    waveSystem.showScenarioCompleteModal();
    return true;
  }
  if (!w.isScenario && pendingTownBonus > 0 && w.isPlacementPhase && !w.isActive) {
    waveSystem.showWaveCompleteModal();
    return true;
  }
  return false;
}

/**
 * True when an automatic resume must leave the wave paused.
 * Pass `{ force: true }` only for an explicit player Resume (pause button; Start Wave is separate).
 * Blocks when the player clicked Pause, and when a mid-wave load has not been resumed yet.
 * @param {{ force?: boolean }} [options]
 * @returns {boolean}
 */
function playerPauseBlocksAutoResume(options) {
  if (options?.force) return false;
  return !!gameState.pausedByPlayer || !!gameState.loadedWithActiveWave;
}

/**
 * Resume game loop and restore appropriate music: wave music if wave active, else ambient.
 * No-ops when the player manually paused or a mid-wave load has not been resumed, unless `{ force: true }`.
 * @param {{ force?: boolean }} [options]
 */
function midWaveArtifactTradeHoldsPause(options) {
  if (options?.force) return false;
  return !!gameState.waveSystem?._artifactTraderMidWaveSession;
}

function resumeGameWithAudio(options = {}) {
  if (gameState.progressionSystem?.shouldHoldWaveForLevelUpReveal?.() || isMapPresentationDeferPending()) {
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }
  if (midWaveArtifactTradeHoldsPause(options)) {
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }
  if (playerPauseBlocksAutoResume(options)) {
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }
  gameState.pausedByPlayer = false;
  gameState.loadedWithActiveWave = false;
  if (window.gameLoop && window.gameLoop.isPaused) {
    window.gameLoop.resume();
    gameState.isPaused = false;
    if (window.AudioManager) {
      window.AudioManager.playSFX('resume');
      // Never play wave music during tutorial (keep the pause loop).
      // Placement keeps whichever of ambient/upgrade is already playing.
      if (gameState.tutorialMode) {
        window.AudioManager.setPauseLoop('ambient_loop');
        window.AudioManager.playAmbient();
      } else if (gameState.wave?.isActive) {
        window.AudioManager.pauseAmbient();
        window.AudioManager.setPauseLoop('ambient_loop');
        const group = gameState.waveSystem?.currentWaveGroup ?? 1;
        window.AudioManager.resumeWaveGroupMusic(group);
      } else {
        window.AudioManager.setPauseLoop('ambient_loop');
        window.AudioManager.setMusicPaused(false, { resumeWaveMusic: false });
        window.AudioManager.playAmbient();
      }
    }
  }
}

/**
 * Resume game loop/music without playing resume.wav (used when closing non-affirmative modals).
 * No-ops when the player manually paused or a mid-wave load has not been resumed, unless `{ force: true }`.
 * @param {{ force?: boolean }} [options]
 */
function resumeGameSilently(options = {}) {
  if (gameState.progressionSystem?.shouldHoldWaveForLevelUpReveal?.() || isMapPresentationDeferPending()) {
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }
  if (midWaveArtifactTradeHoldsPause(options)) {
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }
  if (playerPauseBlocksAutoResume(options)) {
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }
  gameState.pausedByPlayer = false;
  gameState.loadedWithActiveWave = false;
  if (window.gameLoop && window.gameLoop.isPaused) {
    window.gameLoop.resume();
    gameState.isPaused = false;
    if (window.AudioManager) {
      if (gameState.tutorialMode) {
        window.AudioManager.setPauseLoop('ambient_loop');
        window.AudioManager.playAmbient();
      } else if (gameState.wave?.isActive) {
        window.AudioManager.pauseAmbient();
        window.AudioManager.setPauseLoop('ambient_loop');
        const group = gameState.waveSystem?.currentWaveGroup ?? 1;
        window.AudioManager.resumeWaveGroupMusic(group);
      } else {
        window.AudioManager.setPauseLoop('ambient_loop');
        window.AudioManager.setMusicPaused(false, { resumeWaveMusic: false });
        window.AudioManager.playAmbient();
      }
    }
  }
}

/**
 * Whether closing a sub-modal should unpause the game loop.
 * Placement phase must stay paused until the player clicks Start Wave.
 * @returns {boolean}
 */
function shouldUnpauseAfterModalClose() {
  const wave = gameState.wave;
  if (!wave) return false;
  if (wave.isPlacementPhase && !wave.isActive) return false;
  return true;
}

/**
 * Unpause after a sub-modal only when gameplay should actually resume.
 * Skips placement phase (between waves) so resume.wav does not play and the loop
 * stays paused until Start Wave.
 * @param {{ withAudio?: boolean }} [options]
 */
function resumeGameAfterModalClose({ withAudio = false } = {}) {
  if (!window.gameLoop?.isPaused) return;
  if (isItemRevealOpen()) return;
  if (!shouldUnpauseAfterModalClose()) return;
  // Keep the game paused when the player had clicked Pause, or a mid-wave load has not been resumed yet
  if (playerPauseBlocksAutoResume()) {
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }
  if (withAudio) resumeGameWithAudio();
  else resumeGameSilently();
}

const SPLASH_TAGLINE_MENU = 'A hexagonal tower defense adventure in a distant world';

function setSplashTagline(text) {
  const line = document.getElementById('splashTaglineText');
  if (line) line.textContent = text;
}

function setCloseSettingsLabel(text) {
  const label = document.getElementById('closeSettingsBtnLabel');
  const icon = document.querySelector('#closeSettingsBtn .close-settings-chev');
  if (label) label.textContent = text;
  if (icon) icon.toggleAttribute('hidden', text !== 'Back');
}

function syncSplashMenuCopy(fromMenu) {
  const modal = document.getElementById('settingsModal');
  const runNote = document.getElementById('splashRunNote');
  const continueBtn = document.getElementById('splashContinueBtn');
  modal?.classList.toggle('splash-screen--paused', !!fromMenu);
  if (runNote) runNote.hidden = !!fromMenu;
  if (fromMenu && continueBtn) continueBtn.style.display = 'none';
  syncMenuHubSplashButtons(fromMenu);
  if (!fromMenu) {
    setSplashTagline(SPLASH_TAGLINE_MENU);
    setCloseSettingsLabel('Resume');
    void updateContinueRunButton();
    return;
  }
  const alreadyPaused = !!wasGamePausedBeforeSplash;
  setCloseSettingsLabel(alreadyPaused ? 'Back' : 'Resume');
  setSplashTagline(alreadyPaused
    ? 'This run was already paused. Back closes this menu and leaves the wave paused.'
    : 'This run is paused. Resume returns you to the current wave. Save Game keeps the run.');
}

/** Show Continue Run on the front menu when a save exists. Hidden during a live run. */
async function updateContinueRunButton() {
  const btn = document.getElementById('splashContinueBtn');
  if (!btn) return;
  const pausedMenu = document.getElementById('settingsModal')?.classList.contains('splash-screen--paused');
  if (pausedMenu) {
    btn.style.display = 'none';
    return;
  }
  const slot = await getMostRecentSaveSlot();
  if (document.getElementById('settingsModal')?.classList.contains('splash-screen--paused')) {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = slot === undefined ? 'none' : 'flex';
}

let activeRunLeaveSaveStarted = false;

/** Write the live run on refresh or close, so Continue Run loads where the player left off. */
function installActiveRunLeaveSave() {
  window.addEventListener('pagehide', () => {
    if (document.body.classList.contains('game-not-started')) return;
    if (!gameState || gameState.gameOver || gameState.tutorialMode) return;
    if (activeRunLeaveSaveStarted) return;
    activeRunLeaveSaveStarted = true;
    void saveGame(gameState, null).finally(() => {
      activeRunLeaveSaveStarted = false;
    });
  });
}

/** Remove the boot veil once the menu overlay is covering the map (initial page load). */
function releaseGameBootVeil() {
  const veil = document.getElementById('gameBootVeil');
  if (!veil || veil.hidden) return;
  const backdropMs = prefersReducedModalMotion() ? 0 : MODAL_TRANSITION_MS;
  window.setTimeout(() => {
    veil.hidden = true;
    document.body.classList.remove('game-booting');
  }, backdropMs);
}

function openControlsModal() {
  const modal = document.getElementById('controlsModal');
  if (modal) openModalOverlay(modal);
}

function closeControlsModal() {
  const modal = document.getElementById('controlsModal');
  if (modal) closeModalOverlay(modal);
}

/**
 * Open splash screen / main menu
 * @param {boolean} fromMenu - If true, shows save/close buttons. If false (initial load), hides them.
 */
function openSplashScreen(fromMenu = false) {
  // Track if game was already paused before opening splash
  wasGamePausedBeforeSplash = window.gameLoop?.isPaused || false;
  
  // Pause the game when opening splash (if game is running)
  pauseGameWithAudio();
  if (window.syncPauseButton) {
    window.syncPauseButton();
  }
  
  const settingsModal = document.getElementById('settingsModal');
  const saveGameBtn = document.getElementById('saveGameBtn');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  
  if (settingsModal) {
    openModalOverlay(settingsModal);
    wireSplashMenuTooltips();

    // Show or hide save/close buttons based on context
    if (fromMenu) {
      if (saveGameBtn) {
        saveGameBtn.style.display = 'flex';
      }
      if (closeSettingsBtn) {
        closeSettingsBtn.style.display = 'flex';
      }
    } else {
      if (saveGameBtn) {
        saveGameBtn.style.display = 'none';
      }
      if (closeSettingsBtn) {
        closeSettingsBtn.style.display = 'none';
      }
    }
    syncSplashMenuCopy(fromMenu);
    if (!fromMenu) {
      releaseGameBootVeil();
    }
  } else if (!fromMenu) {
    releaseGameBootVeil();
  }
  
  // Update Load Game button state
  updateLoadGameButtonState();
  void refreshChallengeMenuStatus();
}

/**
 * Close splash screen / main menu
 */
function closeSplashScreen() {
  hideSplashMenuTooltip();
  // Unlock audio on first user gesture (required by browsers)
  if (window.AudioManager) {
    window.AudioManager.unlockAudio();
  }
  const finishCloseSplash = () => {
    closeAllMenuHubModals();
    closeSettingsModalInner();
    const advancedSettingsModal = document.getElementById('advancedSettingsModal');
    if (advancedSettingsModal?.classList.contains('active')) {
      closeModalOverlay(advancedSettingsModal);
    }
    closeControlsModal();
    closeSaveGameModal(true);
    closeLoadGameModal();
    closeLoadScenarioModal();
    closeFeedbackModal();
    syncSplashMenuCopy(false);
    // Mid-wave loads stay paused until Resume. Leave loadedWithActiveWave set so
    // repair and other tools cannot auto-resume a wave the player has not started.
    if (!gameState.loadedWithActiveWave && !wasGamePausedBeforeSplash && !gameState.pausedByPlayer && window.gameLoop?.isPaused) {
      if (shouldUnpauseAfterModalClose()) {
        if (gameState.wave?.isActive) {
          resumeGameWithAudio();
        } else {
          resumeGameSilently();
        }
      }
      if (window.syncPauseButton) {
        window.syncPauseButton();
      }
    }
  };

  const settingsModal = document.getElementById('settingsModal');
  if (settingsModal?.classList.contains('active')) {
    closeModalOverlay(settingsModal, { onDone: finishCloseSplash });
  } else {
    finishCloseSplash();
  }
}

/**
 * Open settings modal (inner)
 */
function openSettingsModalInner() {
  // Pause the game when opening settings
  pauseGameWithAudio();
  if (window.syncPauseButton) {
    window.syncPauseButton();
  }
  updateSettingsUI();
  
  const settingsModalInner = document.getElementById('settingsModalInner');
  if (settingsModalInner) {
    openModalOverlay(settingsModalInner);
    requestAnimationFrame(() => refreshAllSettingSliderFills());
  }
}

/**
 * Close settings modal (inner)
 */
function closeSettingsModalInner() {
  closeAllCustomDropdowns();
  const settingsModalInner = document.getElementById('settingsModalInner');
  if (settingsModalInner) {
    closeModalOverlay(settingsModalInner);
  }
}

/**
 * Open advanced settings modal
 */
function openAdvancedSettingsModal() {
  const settingsModalInner = document.getElementById('settingsModalInner');
  const advancedSettingsModal = document.getElementById('advancedSettingsModal');
  const openAdvanced = () => {
    if (advancedSettingsModal) openModalOverlay(advancedSettingsModal);
  };
  const afterOpen = () => requestAnimationFrame(() => refreshAllSettingSliderFills());
  if (settingsModalInner?.classList.contains('active')) {
    crossfadeModalOverlays(settingsModalInner, () => {
      openAdvanced();
      afterOpen();
    }, { toEl: advancedSettingsModal });
  } else {
    openAdvanced();
    afterOpen();
  }
}

/**
 * Close advanced settings modal and return to primary settings modal
 */
function closeAdvancedSettingsModal() {
  closeMetaProgressionModal();
  closeUpdateLogModal();
  closeTowerStatsModal();
  const advancedSettingsModal = document.getElementById('advancedSettingsModal');
  const settingsModalInner = document.getElementById('settingsModalInner');
  const returnToSettings = () => {
    if (settingsModalInner) openModalOverlay(settingsModalInner);
  };
  if (advancedSettingsModal?.classList.contains('active')) {
    crossfadeModalOverlays(advancedSettingsModal, returnToSettings, { toEl: settingsModalInner });
  } else {
    returnToSettings();
  }
}

function renderMetaProgressionGallery() {
  const grid = document.getElementById('metaProgressionUnlockGrid');
  if (!grid) return;
  grid.innerHTML = buildMetaProgressionGalleryHtml(gameState);
  wirePlacementNewMapItemTooltips(grid);
}

function openMetaProgressionModal() {
  renderMetaProgressionGallery();
  const modal = document.getElementById('metaProgressionModal');
  if (modal) {
    openModalOverlay(modal);
    mountInfoScreenHero(modal, 'unlocks');
  }
}

function closeMetaProgressionModal() {
  const modal = document.getElementById('metaProgressionModal');
  if (modal) closeModalOverlay(modal);
}

function syncSplashGameVersion() {
  const el = document.getElementById('splashGameVersion');
  if (el) {
    el.textContent = `v${CONFIG.GAME_VERSION}`;
  }
  populateSplashEmbers();
  initMenuHexLattice();
}

function populateSplashEmbers() {
  document.querySelectorAll('.splash-embers').forEach(populateEmberHost);
}

function populateEmberHost(host) {
  if (host.childElementCount) return;
  const frag = document.createDocumentFragment();
  const total = 52;
  const bokehCount = 8;
  for (let i = 0; i < total; i++) {
    const bokeh = i < bokehCount;
    const ember = document.createElement('span');
    ember.className = bokeh ? 'splash-ember splash-ember--bokeh' : 'splash-ember';
    const dur = bokeh ? 14 + Math.random() * 10 : 6 + Math.random() * 9;
    const size = bokeh ? 16 + Math.random() * 22 : 2.5 + Math.random() * 4.5;
    ember.style.setProperty('--x', `${(Math.random() * 100).toFixed(1)}%`);
    ember.style.setProperty('--s', `${size.toFixed(1)}px`);
    ember.style.setProperty('--d', `${dur.toFixed(2)}s`);
    ember.style.setProperty('--delay', `${(-Math.random() * dur).toFixed(2)}s`);
    ember.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * (bokeh ? 260 : 180))}px`);
    ember.style.setProperty('--o', (bokeh ? 0.18 + Math.random() * 0.17 : 0.55 + Math.random() * 0.45).toFixed(2));
    frag.appendChild(ember);
  }
  host.appendChild(frag);
}

function escapeUpdateLog(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Headings and bullets from update-log.md. Anything else stays a paragraph. */
function renderUpdateLogMarkdown(markdown) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const parts = [];
  let list = [];
  const flushList = () => {
    if (!list.length) return;
    parts.push(`<ul>${list.map((item) => `<li>${item}</li>`).join('')}</ul>`);
    list = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line.startsWith('### ')) {
      flushList();
      parts.push(`<h4>${escapeUpdateLog(line.slice(4))}</h4>`);
    } else if (line.startsWith('## ')) {
      flushList();
      parts.push(`<h3>${escapeUpdateLog(line.slice(3))}</h3>`);
    } else if (line.startsWith('# ')) {
      flushList();
      parts.push(`<h2>${escapeUpdateLog(line.slice(2))}</h2>`);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      list.push(escapeUpdateLog(line.slice(2)));
    } else {
      flushList();
      parts.push(`<p>${escapeUpdateLog(line)}</p>`);
    }
  }
  flushList();
  return parts.join('');
}

async function loadUpdateLogIntoPanel() {
  const body = document.getElementById('updateLogBody');
  if (!body) return;
  body.classList.remove('is-rich');
  body.textContent = 'Loading…';
  try {
    const res = await fetch(UPDATE_LOG_URL);
    if (!res.ok) throw new Error(res.statusText || String(res.status));
    body.innerHTML = renderUpdateLogMarkdown(await res.text());
    body.classList.add('is-rich');
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    body.classList.remove('is-rich');
    body.textContent =
      `# Hexfire update log\n\n## ${CONFIG.GAME_VERSION}\n\n` +
      `- Could not load update-log.md (${msg}).\n` +
      `- Fallback: initial build and ongoing changes are tracked in update-log.md at the project root.`;
  }
}

function renderBugInbox() {
  const list = document.getElementById('bugInboxList');
  const detail = document.getElementById('bugInboxDetail');
  if (!list || !detail) return;
  const entries = loadFeedbackInbox();
  if (!entries.length) {
    list.innerHTML = '<p class="bug-inbox-empty">No reports from this browser yet.</p>';
    detail.textContent = 'Send feedback and a copy lands here.';
    return;
  }
  list.innerHTML = entries.map((entry) => {
    const when = new Date(entry.at).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
    const where = entry.group ? ` · G${entry.group}` : '';
    const wave = entry.wave ? ` W${entry.wave}` : '';
    return `<button type="button" class="bug-inbox-item" data-inbox-id="${entry.id}">
      <span class="bug-inbox-item-meta">${entry.kind || 'note'} · ${entry.status || 'sent'} · v${entry.version || '?'}${where}${wave}</span>
      <span class="bug-inbox-item-when">${when}</span>
    </button>`;
  }).join('');
  const show = (id) => {
    const entry = loadFeedbackInbox().find((row) => row.id === id);
    list.querySelectorAll('.bug-inbox-item').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.inboxId === id);
    });
    detail.textContent = entry
      ? `${entry.message}\n\n— ${entry.status || 'sent'} · v${entry.version || '?'}`
      : 'Select a report.';
  };
  list.querySelectorAll('.bug-inbox-item').forEach((btn) => {
    btn.addEventListener('click', () => show(btn.dataset.inboxId));
  });
  show(entries[0].id);
}

function openBugInboxModal() {
  const modal = document.getElementById('bugInboxModal');
  if (!modal) return;
  renderBugInbox();
  openModalOverlay(modal);
}

function closeBugInboxModal() {
  const modal = document.getElementById('bugInboxModal');
  if (modal) closeModalOverlay(modal);
}

function openUpdateLogModal() {
  const modal = document.getElementById('updateLogModal');
  if (modal) openModalOverlay(modal);
  loadUpdateLogIntoPanel();
}

function closeUpdateLogModal() {
  const modal = document.getElementById('updateLogModal');
  if (modal) closeModalOverlay(modal);
}

function openFeedbackModal() {
  const modal = document.getElementById('feedbackModal');
  if (modal) openModalOverlay(modal);
}

function closeFeedbackModal() {
  const modal = document.getElementById('feedbackModal');
  if (modal) closeModalOverlay(modal);
}

// Legacy function names for backward compatibility
function openSettingsModal() {
  openSplashScreen(true);
}

function closeSettingsModal() {
  closeSplashScreen();
}

/**
 * Settings Management Functions
 */

const SETTINGS_STORAGE_KEY = 'hexfire_user_settings';

/** Water visibility settings slider UI range (maps onto CONFIG.WATER_VISIBILITY 0–1). */
const WATER_VISIBILITY_UI_MIN = 20;
const WATER_VISIBILITY_UI_MAX = 80;

/**
 * @param {number} t - CONFIG.WATER_VISIBILITY (0–1)
 * @returns {number} slider value in [20, 80]
 */
function waterVisibilityToSliderPct(t) {
  let u = typeof t === 'number' && !Number.isNaN(t) ? t : 1;
  u = Math.max(0, Math.min(1, u));
  const raw = WATER_VISIBILITY_UI_MIN + u * (WATER_VISIBILITY_UI_MAX - WATER_VISIBILITY_UI_MIN);
  const stepped = Math.round(raw / 5) * 5;
  return Math.max(WATER_VISIBILITY_UI_MIN, Math.min(WATER_VISIBILITY_UI_MAX, stepped));
}

/**
 * @param {number} pct - slider value (20–80)
 * @returns {number} CONFIG.WATER_VISIBILITY (0–1)
 */
function sliderPctToWaterVisibility(pct) {
  const p = Math.max(
    WATER_VISIBILITY_UI_MIN,
    Math.min(WATER_VISIBILITY_UI_MAX, Number.isFinite(pct) ? pct : WATER_VISIBILITY_UI_MAX)
  );
  return (p - WATER_VISIBILITY_UI_MIN) / (WATER_VISIBILITY_UI_MAX - WATER_VISIBILITY_UI_MIN);
}

/**
 * @param {number} pct - slider value (20–80)
 * @returns {string}
 */
function formatWaterVisibilityLabel(pct) {
  if (pct <= WATER_VISIBILITY_UI_MIN) return 'Minimum';
  if (pct >= WATER_VISIBILITY_UI_MAX) return 'Maximum';
  return `${pct}%`;
}

function syncAudioEnabledFlagsFromVolumes() {
  const sfxVol = Math.max(0, Math.min(1, Number(CONFIG.AUDIO_SFX_VOLUME) || 0));
  const musicVol = Math.max(0, Math.min(1, Number(CONFIG.AUDIO_MUSIC_VOLUME) || 0));
  CONFIG.AUDIO_SFX_VOLUME = sfxVol;
  CONFIG.AUDIO_MUSIC_VOLUME = musicVol;
  CONFIG.AUDIO_SFX_ENABLED = sfxVol > 0;
  CONFIG.AUDIO_MUSIC_ENABLED = musicVol > 0;
}

function applyAudioVolumesToManager() {
  if (!window.AudioManager) return;
  syncAudioEnabledFlagsFromVolumes();
  window.AudioManager.setSFXEnabled(CONFIG.AUDIO_SFX_ENABLED);
  window.AudioManager.setMusicEnabled(CONFIG.AUDIO_MUSIC_ENABLED);
  window.AudioManager.setSFXVolume(CONFIG.AUDIO_SFX_VOLUME);
  window.AudioManager.setMusicVolume(CONFIG.AUDIO_MUSIC_VOLUME);
}

const DEFAULT_SETTINGS = {
  GAME_DIFFICULTY: CONFIG.GAME_DIFFICULTY,
  TOWER_SELECT_MODE: CONFIG.TOWER_SELECT_MODE,
  ENABLE_CLICK_TO_SCROLL: CONFIG.ENABLE_CLICK_TO_SCROLL,
  ENABLE_EDGE_SCROLLING: CONFIG.ENABLE_EDGE_SCROLLING,
  SCROLL_ZONE_SIZE: CONFIG.SCROLL_ZONE_SIZE,
  SCROLL_MAX_SPEED: CONFIG.SCROLL_MAX_SPEED,
  SCROLL_ACCELERATION: CONFIG.SCROLL_ACCELERATION,
  SCROLL_SMOOTHING: CONFIG.SCROLL_SMOOTHING,
  WHEEL_SCROLL_SPEED: CONFIG.WHEEL_SCROLL_SPEED,
  DEBUG_MODE: CONFIG.DEBUG_MODE,
  SCREEN_SHAKE_ENABLED: CONFIG.SCREEN_SHAKE_ENABLED,
  DANGER_VIGNETTE_ENABLED: CONFIG.DANGER_VIGNETTE_ENABLED,
  HUD_GLASS_BLUR_ENABLED: CONFIG.HUD_GLASS_BLUR_ENABLED,
  HIT_STOP_ENABLED: CONFIG.HIT_STOP_ENABLED,
  ENABLE_HINTS: CONFIG.ENABLE_HINTS,
  SHOW_FPS_COUNTER: CONFIG.SHOW_FPS_COUNTER,
  VERBOSE_INFO: CONFIG.VERBOSE_INFO,
  SHOW_WATER_POWER_OVERLAY: CONFIG.SHOW_WATER_POWER_OVERLAY,
  MAP_ZOOM: CONFIG.MAP_ZOOM,
  TOOLTIP_LEVEL: CONFIG.TOOLTIP_LEVEL,
  NOTIFICATION_LEVEL: CONFIG.NOTIFICATION_LEVEL,
  SIMPLIFIED_WATER_VISUALS: CONFIG.SIMPLIFIED_WATER_VISUALS,
  SIMPLIFIED_FIRE_VISUALS: CONFIG.SIMPLIFIED_FIRE_VISUALS,
  DISABLE_HERO_BLESSING_VISUALS: CONFIG.DISABLE_HERO_BLESSING_VISUALS,
  WATER_VISIBILITY: CONFIG.WATER_VISIBILITY,
  DISABLE_ALL_WATER_EFFECTS: CONFIG.DISABLE_ALL_WATER_EFFECTS,
  AUDIO_SFX_ENABLED: CONFIG.AUDIO_SFX_ENABLED,
  AUDIO_MUSIC_ENABLED: CONFIG.AUDIO_MUSIC_ENABLED,
  AUDIO_SFX_VOLUME: CONFIG.AUDIO_SFX_VOLUME,
  AUDIO_MUSIC_VOLUME: CONFIG.AUDIO_MUSIC_VOLUME,
  AUDIO_ALARM_TOWER_ENABLED: CONFIG.AUDIO_ALARM_TOWER_ENABLED,
  AUDIO_ALARM_DIG_SITE_ENABLED: CONFIG.AUDIO_ALARM_DIG_SITE_ENABLED,
  AUDIO_ALARM_GROVE_ENABLED: CONFIG.AUDIO_ALARM_GROVE_ENABLED,
  AUDIO_ALARM_VORTEX_ENABLED: CONFIG.AUDIO_ALARM_VORTEX_ENABLED,
};

/** Settings checkboxes that silence one looping alarm. On unless explicitly turned off. */
const ALARM_SFX_SETTINGS = [
  { id: 'settingAlarmTower', key: 'AUDIO_ALARM_TOWER_ENABLED' },
  { id: 'settingAlarmDigSite', key: 'AUDIO_ALARM_DIG_SITE_ENABLED' },
  { id: 'settingAlarmGrove', key: 'AUDIO_ALARM_GROVE_ENABLED' },
  { id: 'settingAlarmVortex', key: 'AUDIO_ALARM_VORTEX_ENABLED' },
];

function isAlarmSfxSettingEnabled(value) {
  return value !== false && value !== 0 && value !== 'false';
}

function notificationLevelLabel(level) {
  if (level === 'critical') return 'Critical';
  if (level === 'none') return 'None';
  return 'All';
}

function tooltipLevelLabel(level) {
  if (level === 'hud') return 'HUD only';
  if (level === 'none') return 'None';
  return 'All';
}

/**
 * Load user settings from localStorage and apply to CONFIG
 */
function loadUserSettings() {
  try {
    const savedSettingsStr = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!savedSettingsStr) {
      return;
    }

    const savedSettings = JSON.parse(savedSettingsStr);

    // Apply each setting to CONFIG (modifying properties is allowed even though CONFIG is const)
    Object.keys(DEFAULT_SETTINGS).forEach(key => {
      if (savedSettings.hasOwnProperty(key)) {
        CONFIG[key] = savedSettings[key];
      }
    });
    // Booleans must stay boolean (JSON can rarely deserialize oddly; avoid silent strict-equality misses in renderer)
    if (typeof CONFIG.SIMPLIFIED_WATER_VISUALS !== 'boolean') {
      const v = CONFIG.SIMPLIFIED_WATER_VISUALS;
      CONFIG.SIMPLIFIED_WATER_VISUALS = v === true || v === 1 || v === 'true';
    }
    if (typeof CONFIG.SIMPLIFIED_FIRE_VISUALS !== 'boolean') {
      const v = CONFIG.SIMPLIFIED_FIRE_VISUALS;
      CONFIG.SIMPLIFIED_FIRE_VISUALS = v === true || v === 1 || v === 'true';
    }
    if (typeof CONFIG.DISABLE_ALL_WATER_EFFECTS !== 'boolean') {
      const v = CONFIG.DISABLE_ALL_WATER_EFFECTS;
      CONFIG.DISABLE_ALL_WATER_EFFECTS = v === true || v === 1 || v === 'true';
    }
    if (typeof CONFIG.DISABLE_HERO_BLESSING_VISUALS !== 'boolean') {
      const v = CONFIG.DISABLE_HERO_BLESSING_VISUALS;
      CONFIG.DISABLE_HERO_BLESSING_VISUALS = v === true || v === 1 || v === 'true';
    }
    if (typeof CONFIG.ENABLE_HINTS !== 'boolean') {
      const v = CONFIG.ENABLE_HINTS;
      CONFIG.ENABLE_HINTS = v !== false && v !== 0 && v !== 'false';
    }
    CONFIG.VERBOSE_INFO = CONFIG.VERBOSE_INFO === true
      || CONFIG.VERBOSE_INFO === 1
      || CONFIG.VERBOSE_INFO === 'true';
    CONFIG.SHOW_WATER_POWER_OVERLAY = CONFIG.SHOW_WATER_POWER_OVERLAY === true
      || CONFIG.SHOW_WATER_POWER_OVERLAY === 1
      || CONFIG.SHOW_WATER_POWER_OVERLAY === 'true';
    for (const alarm of ALARM_SFX_SETTINGS) {
      CONFIG[alarm.key] = isAlarmSfxSettingEnabled(CONFIG[alarm.key]);
    }
    if (CONFIG.TOWER_SELECT_MODE !== 'hover' && CONFIG.TOWER_SELECT_MODE !== 'click') {
      CONFIG.TOWER_SELECT_MODE = 'hover';
    }
    CONFIG.NOTIFICATION_LEVEL = normalizeNotificationLevel(
      savedSettings.NOTIFICATION_LEVEL,
      savedSettings.DISABLE_NOTIFICATIONS === true
    );
    CONFIG.TOOLTIP_LEVEL = normalizeTooltipLevel(
      savedSettings.TOOLTIP_LEVEL,
      savedSettings.DISABLE_GAME_TOOLTIPS === true
    );
    if (savedSettings.hasOwnProperty('MAP_ZOOM')) {
      CONFIG.MAP_ZOOM = snapMapZoomLevel(Number(savedSettings.MAP_ZOOM));
    } else {
      CONFIG.MAP_ZOOM = CONFIG.MAP_ZOOM_DEFAULT ?? 1;
    }
    // Migrate pre-split saves: old "Reduced water visuals" bundled opacity + performance.
    // New WATER_VISIBILITY owns opacity; SIMPLIFIED_WATER_VISUALS stays as Simple water (perf).
    if (!savedSettings.hasOwnProperty('WATER_VISIBILITY')) {
      CONFIG.WATER_VISIBILITY = CONFIG.SIMPLIFIED_WATER_VISUALS === true ? 0 : 1;
    } else {
      let t = CONFIG.WATER_VISIBILITY;
      if (typeof t !== 'number' || Number.isNaN(t)) {
        t = t === true || t === 1 || t === 'true' ? 1 : Number(t);
      }
      if (typeof t !== 'number' || Number.isNaN(t)) t = 1;
      CONFIG.WATER_VISIBILITY = Math.max(0, Math.min(1, t));
    }
    if (savedSettings.hasOwnProperty('ENDLESS_MODE')) {
      gameState.meta.endlessMode = !!savedSettings.ENDLESS_MODE;
    }
    if (savedSettings.hasOwnProperty('ENDLESS_UNLOCKED')) {
      gameState.meta.endlessUnlocked = !!savedSettings.ENDLESS_UNLOCKED;
    }
    if (typeof savedSettings.DISPLAY_NAME === 'string') {
      gameState.meta.displayName = sanitizeDisplayName(savedSettings.DISPLAY_NAME, '');
    }
    if (savedSettings.DISPLAY_NAME_SET === true) {
      gameState.meta.displayNameSet = true;
    } else if (gameState.meta.displayName && gameState.meta.displayName !== 'Player') {
      gameState.meta.displayNameSet = true;
    }
    gameState.meta.progression = normalizeMetaProgression(savedSettings.META_PROGRESSION);
    gameState.meta.artifactTraderIntroShown = savedSettings.ARTIFACT_TRADER_INTRO_SHOWN === true;
    snapshotLoadedSaveMetaProgression(gameState);
    if (
      savedSettings.MAX_FIRES_EXTINGUISHED_BY_WAVE &&
      typeof savedSettings.MAX_FIRES_EXTINGUISHED_BY_WAVE === 'object'
    ) {
      gameState.meta.maxFiresExtinguishedByWave = normalizeMaxFiresExtinguishedByWave(
        savedSettings.MAX_FIRES_EXTINGUISHED_BY_WAVE
      );
    }
    if (
      savedSettings.MAX_VORTEXES_EXTINGUISHED_BY_WAVE &&
      typeof savedSettings.MAX_VORTEXES_EXTINGUISHED_BY_WAVE === 'object'
    ) {
      gameState.meta.maxVortexesExtinguishedByWave = normalizeMaxVortexesExtinguishedByWave(
        savedSettings.MAX_VORTEXES_EXTINGUISHED_BY_WAVE
      );
    }
    // Legacy mute toggles → 0% volume; enabled state is derived from volume only.
    if (savedSettings.AUDIO_SFX_ENABLED === false) {
      CONFIG.AUDIO_SFX_VOLUME = 0;
    }
    if (savedSettings.AUDIO_MUSIC_ENABLED === false) {
      CONFIG.AUDIO_MUSIC_VOLUME = 0;
    }
    syncAudioEnabledFlagsFromVolumes();
  } catch (error) {
    console.error('Failed to load user settings:', error);
  } finally {
    gameState.simplifiedWaterVisuals =
      CONFIG.SIMPLIFIED_WATER_VISUALS === true ||
      CONFIG.SIMPLIFIED_WATER_VISUALS === 1 ||
      CONFIG.SIMPLIFIED_WATER_VISUALS === 'true';
    gameState.simplifiedFireVisuals =
      CONFIG.SIMPLIFIED_FIRE_VISUALS === true ||
      CONFIG.SIMPLIFIED_FIRE_VISUALS === 1 ||
      CONFIG.SIMPLIFIED_FIRE_VISUALS === 'true';
  }
}

/**
 * Save user settings to localStorage
 */
function saveUserSettings() {
  syncAudioEnabledFlagsFromVolumes();
  try {
    const settings = {
      ENDLESS_MODE: gameState.meta?.endlessMode ?? false,
      ENDLESS_UNLOCKED: gameState.meta?.endlessUnlocked ?? false,
      DISPLAY_NAME: sanitizeDisplayName(gameState.meta?.displayName || '', ''),
      DISPLAY_NAME_SET: !!gameState.meta?.displayNameSet,
      META_PROGRESSION: normalizeMetaProgression(gameState.meta?.progression),
      ARTIFACT_TRADER_INTRO_SHOWN: gameState.meta?.artifactTraderIntroShown === true,
      MAX_FIRES_EXTINGUISHED_BY_WAVE: normalizeMaxFiresExtinguishedByWave(
        gameState.meta?.maxFiresExtinguishedByWave
      ),
      MAX_VORTEXES_EXTINGUISHED_BY_WAVE: normalizeMaxVortexesExtinguishedByWave(
        gameState.meta?.maxVortexesExtinguishedByWave
      ),
      GAME_DIFFICULTY: CONFIG.GAME_DIFFICULTY,
      TOWER_SELECT_MODE: CONFIG.TOWER_SELECT_MODE === 'click' ? 'click' : 'hover',
      ENABLE_CLICK_TO_SCROLL: CONFIG.ENABLE_CLICK_TO_SCROLL,
      ENABLE_EDGE_SCROLLING: CONFIG.ENABLE_EDGE_SCROLLING,
      SCROLL_ZONE_SIZE: CONFIG.SCROLL_ZONE_SIZE,
      SCROLL_MAX_SPEED: CONFIG.SCROLL_MAX_SPEED,
      SCROLL_ACCELERATION: CONFIG.SCROLL_ACCELERATION,
      SCROLL_SMOOTHING: CONFIG.SCROLL_SMOOTHING,
      WHEEL_SCROLL_SPEED: CONFIG.WHEEL_SCROLL_SPEED,
      DEBUG_MODE: CONFIG.DEBUG_MODE,
      SCREEN_SHAKE_ENABLED: CONFIG.SCREEN_SHAKE_ENABLED,
      DANGER_VIGNETTE_ENABLED: CONFIG.DANGER_VIGNETTE_ENABLED !== false,
      HUD_GLASS_BLUR_ENABLED: CONFIG.HUD_GLASS_BLUR_ENABLED !== false,
      HIT_STOP_ENABLED: CONFIG.HIT_STOP_ENABLED !== false,
      ENABLE_HINTS: CONFIG.ENABLE_HINTS !== false,
      SHOW_FPS_COUNTER: CONFIG.SHOW_FPS_COUNTER === true,
      VERBOSE_INFO: CONFIG.VERBOSE_INFO === true,
      SHOW_WATER_POWER_OVERLAY: CONFIG.SHOW_WATER_POWER_OVERLAY === true,
      MAP_ZOOM: snapMapZoomLevel(CONFIG.MAP_ZOOM ?? CONFIG.MAP_ZOOM_DEFAULT ?? 1),
      TOOLTIP_LEVEL: normalizeTooltipLevel(CONFIG.TOOLTIP_LEVEL),
      NOTIFICATION_LEVEL: normalizeNotificationLevel(CONFIG.NOTIFICATION_LEVEL),
      SIMPLIFIED_WATER_VISUALS: CONFIG.SIMPLIFIED_WATER_VISUALS === true,
      SIMPLIFIED_FIRE_VISUALS: CONFIG.SIMPLIFIED_FIRE_VISUALS === true,
      DISABLE_HERO_BLESSING_VISUALS: CONFIG.DISABLE_HERO_BLESSING_VISUALS === true,
      WATER_VISIBILITY: (() => {
        const t = CONFIG.WATER_VISIBILITY;
        if (typeof t !== 'number' || Number.isNaN(t)) return 1;
        return Math.max(0, Math.min(1, t));
      })(),
      DISABLE_ALL_WATER_EFFECTS: CONFIG.DISABLE_ALL_WATER_EFFECTS === true,
      AUDIO_SFX_ENABLED: CONFIG.AUDIO_SFX_ENABLED,
      AUDIO_MUSIC_ENABLED: CONFIG.AUDIO_MUSIC_ENABLED,
      AUDIO_SFX_VOLUME: CONFIG.AUDIO_SFX_VOLUME,
      AUDIO_MUSIC_VOLUME: CONFIG.AUDIO_MUSIC_VOLUME,
      AUDIO_ALARM_TOWER_ENABLED: CONFIG.AUDIO_ALARM_TOWER_ENABLED !== false,
      AUDIO_ALARM_DIG_SITE_ENABLED: CONFIG.AUDIO_ALARM_DIG_SITE_ENABLED !== false,
      AUDIO_ALARM_GROVE_ENABLED: CONFIG.AUDIO_ALARM_GROVE_ENABLED !== false,
      AUDIO_ALARM_VORTEX_ENABLED: CONFIG.AUDIO_ALARM_VORTEX_ENABLED !== false,
    };
    
    const payload = JSON.stringify(settings);
    const result = setLocalStorageItemWithRetry(SETTINGS_STORAGE_KEY, payload);
    if (!result.ok) {
      console.error('Failed to save user settings: storage quota exceeded after cleanup', result.actions);
    }
  } catch (error) {
    console.error('Failed to save user settings:', error);
  }
}

/**
 * Update settings UI to reflect current CONFIG values
 */
function persistDisplayName(rawName) {
  gameState.meta = gameState.meta || {};
  gameState.meta.displayName = sanitizeDisplayName(rawName, 'Player');
  gameState.meta.displayNameSet = true;
  saveUserSettings();
  const input = document.getElementById('settingDisplayName');
  if (input) input.value = gameState.meta.displayName;
  void registerPlayer(gameState.meta.displayName);
}

function hasChosenDisplayName() {
  if (gameState.meta?.displayNameSet) return true;
  const name = sanitizeDisplayName(gameState.meta?.displayName || '', '');
  return !!(name && name !== 'Player');
}

async function promptDisplayNameIfNeeded() {
  if (hasChosenDisplayName()) return;
  const entered = await showRenameModal('', 'Player Name', {
    subtitle: 'This name is used on leaderboards and friend comparisons. You can change it anytime in Settings.',
    confirmText: 'Save',
    hideCancel: true,
    placeholder: 'Your name',
    maxLength: 24,
  });
  persistDisplayName(entered || 'Player');
}

function refreshAllSettingSliderFills() {
  document.querySelectorAll('input.setting-slider').forEach(updateSettingSliderFill);
}

function wireSettingSliderFills() {
  const resizeObserver =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver((entries) => {
          entries.forEach((entry) => {
            if (entry.target instanceof HTMLInputElement) {
              updateSettingSliderFill(entry.target);
            }
          });
        })
      : null;

  document.querySelectorAll('input.setting-slider').forEach((slider) => {
    if (slider.dataset.sliderFillWired === '1') return;
    slider.dataset.sliderFillWired = '1';
    slider.addEventListener('input', () => updateSettingSliderFill(slider));
    resizeObserver?.observe(slider);
    updateSettingSliderFill(slider);
  });
}

function playSettingUpdatedSFX() {
  window.AudioManager?.playSFX?.('setting_updated', { maxConcurrent: 6 });
}

function wireSettingsRowInteractions() {
  const roots = [
    document.getElementById('settingsModalInner'),
    document.getElementById('advancedSettingsModal'),
  ].filter(Boolean);

  const isDirectToggleClick = (target) =>
    target instanceof Element &&
    (target.closest('label.toggle-switch') ||
      target.closest('.hexfire-check') ||
      (target instanceof HTMLInputElement && target.type === 'checkbox'));

  roots.forEach((root) => {
    // Capture: full dropdown row toggles open/close (before selected's stopPropagation).
    root.addEventListener(
      'click',
      (e) => {
        if (e.target.closest('.settings-dropdown-menu .scenario-dropdown-option')) return;
        const dropdownRow = e.target.closest('.setting-row--dropdown');
        if (!dropdownRow || !root.contains(dropdownRow)) return;
        const selected = dropdownRow.querySelector('.scenario-dropdown-selected');
        const menu = getCustomDropdownMenuForSelected(selected);
        if (!selected || !menu) return;
        e.preventDefault();
        e.stopPropagation();
        toggleCustomDropdown(selected, menu);
      },
      true
    );

    root.addEventListener('click', (e) => {
      const toggleRow = e.target.closest('.setting-row--toggle');
      if (toggleRow && root.contains(toggleRow)) {
        if (toggleRow.classList.contains('endless-toggle-locked')) return;
        if (isDirectToggleClick(e.target)) return;
        const cb = toggleRow.querySelector('.toggle-switch input[type="checkbox"]');
        if (!cb || cb.disabled) return;
        cb.checked = !cb.checked;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }

      const stackedRow = e.target.closest('.setting-row--stacked');
      if (stackedRow && root.contains(stackedRow)) {
        if (e.target.closest('input.rename-input, #settingDisplayName')) return;
        const input = stackedRow.querySelector('#settingDisplayName, input.rename-input');
        input?.focus();
      }
    });

    root.addEventListener(
      'mouseover',
      (e) => {
        const row = e.target.closest('.setting-row');
        if (!row || !root.contains(row)) return;
        const from = e.relatedTarget?.closest?.('.setting-row');
        if (from === row) return;
        window.AudioManager?.playSFX?.('hover2');
      },
      true
    );
  });
}

function wireSettingsPanelChangeSfx() {
  if (document.body.dataset.settingsPanelSfxWired === '1') return;
  document.body.dataset.settingsPanelSfxWired = '1';

  const roots = [
    document.getElementById('settingsModalInner'),
    document.getElementById('advancedSettingsModal'),
  ].filter(Boolean);

  roots.forEach((root) => {
    root.addEventListener(
      'input',
      (e) => {
        if (e.target instanceof HTMLInputElement && e.target.classList.contains('setting-slider')) {
          playSettingUpdatedSFX();
        }
      },
      { passive: true }
    );

    root.addEventListener('change', (e) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement)) return;
      if (t.classList.contains('setting-slider')) return;
      if (t.type === 'checkbox' || t.type === 'text' || t.type === 'number') {
        playSettingUpdatedSFX();
      }
    });
  });

  // Capture: option handlers call stopPropagation(), so bubble never reaches document.
  document.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('.settings-dropdown-menu .scenario-dropdown-option')) {
        playSettingUpdatedSFX();
        return;
      }
      if (e.target.closest('#settingsModalInner .setting-row--dropdown')) {
        playSettingUpdatedSFX();
      }
    },
    true
  );
}

function updateSettingsUI() {
  const displayNameInput = document.getElementById('settingDisplayName');
  if (displayNameInput) {
    displayNameInput.value = sanitizeDisplayName(gameState.meta?.displayName || '', '');
  }
  // Game Difficulty - Update custom dropdown
  const gameDifficultyText = document.getElementById('settingGameDifficultyText');
  const gameDifficultyMenu = document.getElementById('settingGameDifficultyMenu');
  if (gameDifficultyText) {
    const difficultyLabels = {
      'easy': 'Easy',
      'medium': 'Medium',
      'hard': 'Hard',
      'expert': 'Expert',
      'hellfire': 'Hellfire'
    };
    gameDifficultyText.textContent = difficultyLabels[CONFIG.GAME_DIFFICULTY] || CONFIG.GAME_DIFFICULTY;
  }
  if (gameDifficultyMenu) {
    // Update selected state
    gameDifficultyMenu.querySelectorAll('.scenario-dropdown-option').forEach(option => {
      option.classList.remove('selected');
      if (option.dataset.value === CONFIG.GAME_DIFFICULTY) {
        option.classList.add('selected');
      }
    });
  }

  // Tower select mode - Update custom dropdown
  const towerSelectModeText = document.getElementById('settingTowerSelectModeText');
  const towerSelectModeMenu = document.getElementById('settingTowerSelectModeMenu');
  const towerSelectMode = CONFIG.TOWER_SELECT_MODE === 'click' ? 'click' : 'hover';
  if (towerSelectModeText) {
    towerSelectModeText.textContent = towerSelectMode === 'click' ? 'Click' : 'Hover';
  }
  if (towerSelectModeMenu) {
    towerSelectModeMenu.querySelectorAll('.scenario-dropdown-option').forEach(option => {
      option.classList.remove('selected');
      if (option.dataset.value === towerSelectMode) {
        option.classList.add('selected');
      }
    });
  }
  
  // Click to Scroll
  const enableClickToScrollCheckbox = document.getElementById('settingEnableClickToScroll');
  if (enableClickToScrollCheckbox) {
    enableClickToScrollCheckbox.checked = CONFIG.ENABLE_CLICK_TO_SCROLL;
  }

  // Enable Edge Scrolling
  const enableEdgeScrollingCheckbox = document.getElementById('settingEnableEdgeScrolling');
  if (enableEdgeScrollingCheckbox) {
    enableEdgeScrollingCheckbox.checked = CONFIG.ENABLE_EDGE_SCROLLING;
  }
  
  // Scroll Zone Size
  const scrollZoneSizeSlider = document.getElementById('settingScrollZoneSize');
  const scrollZoneSizeValue = document.getElementById('settingScrollZoneSizeValue');
  if (scrollZoneSizeSlider) {
    scrollZoneSizeSlider.value = CONFIG.SCROLL_ZONE_SIZE;
    if (scrollZoneSizeValue) {
      scrollZoneSizeValue.textContent = CONFIG.SCROLL_ZONE_SIZE;
    }
  }
  
  // Scroll Max Speed
  const scrollMaxSpeedSlider = document.getElementById('settingScrollMaxSpeed');
  const scrollMaxSpeedValue = document.getElementById('settingScrollMaxSpeedValue');
  if (scrollMaxSpeedSlider) {
    scrollMaxSpeedSlider.value = CONFIG.SCROLL_MAX_SPEED;
    if (scrollMaxSpeedValue) {
      scrollMaxSpeedValue.textContent = CONFIG.SCROLL_MAX_SPEED;
    }
  }
  
  // Scroll Acceleration
  const scrollAccelerationSlider = document.getElementById('settingScrollAcceleration');
  const scrollAccelerationValue = document.getElementById('settingScrollAccelerationValue');
  if (scrollAccelerationSlider) {
    scrollAccelerationSlider.value = CONFIG.SCROLL_ACCELERATION;
    if (scrollAccelerationValue) {
      scrollAccelerationValue.textContent = CONFIG.SCROLL_ACCELERATION.toFixed(2);
    }
  }
  
  // Scroll Smoothing
  const scrollSmoothingSlider = document.getElementById('settingScrollSmoothing');
  const scrollSmoothingValue = document.getElementById('settingScrollSmoothingValue');
  if (scrollSmoothingSlider) {
    scrollSmoothingSlider.value = CONFIG.SCROLL_SMOOTHING;
    if (scrollSmoothingValue) {
      scrollSmoothingValue.textContent = CONFIG.SCROLL_SMOOTHING.toFixed(2);
    }
  }
  
  // Wheel Scroll Speed
  const wheelScrollSpeedSlider = document.getElementById('settingWheelScrollSpeed');
  const wheelScrollSpeedValue = document.getElementById('settingWheelScrollSpeedValue');
  if (wheelScrollSpeedSlider) {
    wheelScrollSpeedSlider.value = CONFIG.WHEEL_SCROLL_SPEED;
    if (wheelScrollSpeedValue) {
      wheelScrollSpeedValue.textContent = CONFIG.WHEEL_SCROLL_SPEED;
    }
  }
  
  // Sound: 0% volume = SFX/music off
  const sfxVolumeSlider = document.getElementById('settingSfxVolume');
  const sfxVolumeValue = document.getElementById('settingSfxVolumeValue');
  if (sfxVolumeSlider) {
    const sfxPct = Math.round((CONFIG.AUDIO_SFX_VOLUME ?? 0.8) * 100);
    sfxVolumeSlider.value = sfxPct;
    if (sfxVolumeValue) sfxVolumeValue.textContent = sfxPct + '%';
  }

  const musicVolumeSlider = document.getElementById('settingMusicVolume');
  const musicVolumeValue = document.getElementById('settingMusicVolumeValue');
  if (musicVolumeSlider) {
    const musicPct = Math.round((CONFIG.AUDIO_MUSIC_VOLUME ?? 0.2) * 100);
    musicVolumeSlider.value = musicPct;
    if (musicVolumeValue) musicVolumeValue.textContent = musicPct + '%';
  }

  for (const alarm of ALARM_SFX_SETTINGS) {
    const alarmCheckbox = document.getElementById(alarm.id);
    if (alarmCheckbox) alarmCheckbox.checked = CONFIG[alarm.key] !== false;
  }
  
  // Screen Shake
  const enableScreenShakeCheckbox = document.getElementById('settingEnableScreenShake');
  if (enableScreenShakeCheckbox) {
    enableScreenShakeCheckbox.checked = CONFIG.SCREEN_SHAKE_ENABLED !== false;
  }
  const dangerVignetteCheckbox = document.getElementById('settingDangerVignette');
  if (dangerVignetteCheckbox) {
    dangerVignetteCheckbox.checked = CONFIG.DANGER_VIGNETTE_ENABLED !== false;
  }
  const hudGlassBlurCheckbox = document.getElementById('settingHudGlassBlur');
  if (hudGlassBlurCheckbox) {
    hudGlassBlurCheckbox.checked = CONFIG.HUD_GLASS_BLUR_ENABLED !== false;
  }
  const hitStopCheckbox = document.getElementById('settingHitStop');
  if (hitStopCheckbox) {
    hitStopCheckbox.checked = CONFIG.HIT_STOP_ENABLED !== false;
  }

  const showFpsCheckbox = document.getElementById('settingShowFpsCounter');
  if (showFpsCheckbox) {
    showFpsCheckbox.checked = CONFIG.SHOW_FPS_COUNTER === true;
  }

  const enableHintsCheckbox = document.getElementById('settingEnableHints');
  if (enableHintsCheckbox) {
    enableHintsCheckbox.checked = CONFIG.ENABLE_HINTS !== false;
  }

  const verboseInfoCheckbox = document.getElementById('settingVerboseInfo');
  if (verboseInfoCheckbox) {
    verboseInfoCheckbox.checked = CONFIG.VERBOSE_INFO === true;
  }

  syncWaterPowerToggleButton();

  const tooltipLevel = normalizeTooltipLevel(CONFIG.TOOLTIP_LEVEL);
  CONFIG.TOOLTIP_LEVEL = tooltipLevel;
  const tooltipLevelText = document.getElementById('settingTooltipLevelText');
  const tooltipLevelMenu = document.getElementById('settingTooltipLevelMenu');
  if (tooltipLevelText) {
    tooltipLevelText.textContent = tooltipLevelLabel(tooltipLevel);
  }
  if (tooltipLevelMenu) {
    tooltipLevelMenu.querySelectorAll('.scenario-dropdown-option').forEach((option) => {
      option.classList.toggle('selected', option.dataset.value === tooltipLevel);
    });
  }

  const notificationLevel = normalizeNotificationLevel(CONFIG.NOTIFICATION_LEVEL);
  CONFIG.NOTIFICATION_LEVEL = notificationLevel;
  const notificationLevelText = document.getElementById('settingNotificationLevelText');
  const notificationLevelMenu = document.getElementById('settingNotificationLevelMenu');
  if (notificationLevelText) {
    notificationLevelText.textContent = notificationLevelLabel(notificationLevel);
  }
  if (notificationLevelMenu) {
    notificationLevelMenu.querySelectorAll('.scenario-dropdown-option').forEach((option) => {
      option.classList.toggle('selected', option.dataset.value === notificationLevel);
    });
  }

  const simplifiedWaterCheckbox = document.getElementById('settingSimplifiedWaterVisuals');
  if (simplifiedWaterCheckbox) {
    const sw = CONFIG.SIMPLIFIED_WATER_VISUALS;
    simplifiedWaterCheckbox.checked = sw === true || sw === 1 || sw === 'true';
  }

  const simplifiedFireCheckbox = document.getElementById('settingSimplifiedFireVisuals');
  if (simplifiedFireCheckbox) {
    const sf = CONFIG.SIMPLIFIED_FIRE_VISUALS;
    simplifiedFireCheckbox.checked = sf === true || sf === 1 || sf === 'true';
  }

  const heroBlessingVisualsCheckbox = document.getElementById('settingHeroBlessingVisuals');
  if (heroBlessingVisualsCheckbox) {
    heroBlessingVisualsCheckbox.checked = CONFIG.DISABLE_HERO_BLESSING_VISUALS !== true;
  }

  const disableWaterEffectsCheckbox = document.getElementById('settingDisableWaterEffects');
  const showWaterOn = !(
    CONFIG.DISABLE_ALL_WATER_EFFECTS === true ||
    CONFIG.DISABLE_ALL_WATER_EFFECTS === 1 ||
    CONFIG.DISABLE_ALL_WATER_EFFECTS === 'true'
  );
  if (disableWaterEffectsCheckbox) {
    // Toggle ON = Show water enabled
    disableWaterEffectsCheckbox.checked = showWaterOn;
  }

  const waterVisibilitySlider = document.getElementById('settingWaterVisibility');
  const waterVisibilityValue = document.getElementById('settingWaterVisibilityValue');
  if (waterVisibilitySlider) {
    const pct = waterVisibilityToSliderPct(CONFIG.WATER_VISIBILITY);
    waterVisibilitySlider.value = pct;
    if (waterVisibilityValue) waterVisibilityValue.textContent = formatWaterVisibilityLabel(pct);
  }

  updateMapZoomSettingsUI();

  updateDependentWaterSettingsVisibility(showWaterOn);

  // Debug Mode
  const debugModeCheckbox = document.getElementById('settingDebugMode');
  if (debugModeCheckbox) {
    debugModeCheckbox.checked = CONFIG.DEBUG_MODE;
  }
  
  const endlessRow = document.getElementById('settingEndlessModeRow');
  const endlessModeCheckbox = document.getElementById('settingEndlessMode');
  if (endlessRow && endlessModeCheckbox) {
    endlessModeCheckbox.checked = !!gameState.meta?.endlessMode;
    const canInteract = !!gameState.meta?.endlessUnlocked || !!CONFIG.DEBUG_MODE;
    endlessModeCheckbox.disabled = !canInteract;
    endlessRow.classList.toggle('endless-toggle-locked', !canInteract);
  }
  
  // Update debug panel visibility
  updateDebugPanelVisibility();
  updateFpsCounterVisibility();
  updateHudGlassMode();
  refreshAllSettingSliderFills();
}

/**
 * Update debug panel visibility based on debug mode
 */
function updateDebugPanelVisibility() {
  const debugPanel = document.getElementById('debugWaveSelectorPanel');
  if (debugPanel) {
    debugPanel.style.display = CONFIG.DEBUG_MODE ? 'block' : 'none';
  }
  document.body?.classList.toggle('debug-mode', !!CONFIG.DEBUG_MODE);
}

/**
 * Show/hide floating FPS readout (CONFIG.SHOW_FPS_COUNTER). Safe before DOM ready if element missing.
 */
function updateFpsCounterVisibility() {
  const el = document.getElementById('fpsCounterFloating');
  if (!el) return;
  const show = CONFIG.SHOW_FPS_COUNTER === true;
  el.hidden = !show;
}

/** Glass panels setting: without it the HUD panels drop backdrop blur for an opaque tint. */
function updateHudGlassMode() {
  document.body.classList.toggle('hud-glass-lite', CONFIG.HUD_GLASS_BLUR_ENABLED === false);
}

/**
 * Show/hide Water visibility + Simple water rows when "Show water" is toggled.
 * @param {boolean} showWaterOn
 */
function updateDependentWaterSettingsVisibility(showWaterOn) {
  const visibilityRow = document.getElementById('settingWaterVisibilityRow');
  const simpleWaterRow = document.getElementById('settingSimpleWaterRow');
  const display = showWaterOn ? '' : 'none';
  if (visibilityRow) visibilityRow.style.display = display;
  if (simpleWaterRow) simpleWaterRow.style.display = display;
}

/**
 * Jump to a wave group (used after campaign victory "Enable endless" and by debug jump).
 * @param {number} targetWaveGroup - Target wave group (1-indexed)
 * @param {number} targetWaveNumber - Target wave number within group (1-5)
 */
function applyWaveJumpAfterVictory(targetWaveGroup, targetWaveNumber) {
  if (!gameState.waveSystem) {
    console.warn('Wave system not initialized');
    return;
  }
  
  const wavesPerGroup = CONFIG.WAVES_PER_GROUP || 5;
  
  // targetWaveNumber is the wave number within the group (1-5)
  // Calculate absolute wave number from wave group and wave in group
  const absoluteWaveNumber = (targetWaveGroup - 1) * wavesPerGroup + targetWaveNumber;
  
  // Clamp targetWaveNumber to valid range (1-5)
  const waveInGroup = Math.max(1, Math.min(5, targetWaveNumber));
  const finalWaveGroup = Math.max(1, targetWaveGroup);
  
  // Set wave system state FIRST (before any initialization that depends on it)
  gameState.waveSystem.currentWaveGroup = finalWaveGroup;
  gameState.waveSystem.waveInGroup = waveInGroup;
  
  // Reset introduced fire types set - will be re-initialized when modal shows
  gameState.waveSystem.introducedFireTypes = new Set();
  
  // Reset introduced boosters set - will be re-initialized when modals show
  gameState.waveSystem.introducedBoosters = new Set();
  gameState.waveSystem.introducedDigSites = new Set();
  gameState.waveSystem.introducedMysteryItems = new Set();
  gameState.waveSystem.introducedPlacementModalMapCategories = new Set();
  gameState.waveSystem.introducedDungeonLevels = new Set();
  gameState.waveSystem.introducedVortexLevels = new Set();
  gameState.waveSystem.introducedFastVortexLevels = new Set();
  
  // Set game state wave
  if (gameState.wave) {
    gameState.wave.number = absoluteWaveNumber;
    gameState.wave.currentGroup = finalWaveGroup;
    gameState.wave.waveInGroup = waveInGroup;
    gameState.wave.isActive = false;
    gameState.wave.isPlacementPhase = true;
    gameState.wave.dungeonsFloodedThisGroup = 0;
  }
  
  // Generate paths for this wave (use absolute wave number)
  bindWaveRng(gameState, absoluteWaveNumber, { force: true });
  if (gameState.pathSystem) {
    gameState.pathSystem.generatePaths(absoluteWaveNumber);
  }
  
  // Generate fire spawners for this wave group
  if (gameState.fireSpawnerSystem) {
    gameState.fireSpawnerSystem.generateSpawners(finalWaveGroup);
  }
  
  // Clear dig sites if jumping to first wave of a group (new group starts)
  // Note: generateDigSites will be called by startPlacementPhase(), so we don't call it here
  if (gameState.digSiteSystem && waveInGroup === 1) {
    gameState.digSiteSystem.clearAllDigSites();
  }
  
  // Update fire system with wave group
  if (gameState.fireSystem) {
    gameState.fireSystem.setWaveGroup(finalWaveGroup);
  }
  
  // Clear all fires
  if (gameState.fireSystem) {
    gameState.fireSystem.clearAllFires();
  }
  
  // Clear all map items
  if (gameState.waterTankSystem) {
    gameState.waterTankSystem.clearAllWaterTanks();
  }
  if (gameState.tempPowerUpItemSystem) {
    gameState.tempPowerUpItemSystem.clearAllItems();
  }
  if (gameState.mysteryItemSystem) {
    gameState.mysteryItemSystem.clearAllItems();
  }
  if (gameState.currencyItemSystem) {
    gameState.currencyItemSystem.clearAllItems();
  }
  if (gameState.burningVaultSystem) {
    gameState.burningVaultSystem.clearAllItems();
  }
  if (gameState.dungeonEntranceSystem) {
    forceCloseDungeonRewardOverlay(gameState);
    gameState.dungeonEntranceSystem.clearAllItems();
  }
  if (gameState.vortexSystem) {
    gameState.vortexSystem.clearAllItems();
  }
    if (gameState.artifactSystem) {
      gameState.artifactSystem.clearAllItems();
    }
    gameState.hexalonSampleSystem?.resetRun?.();
    if (gameState.suppressionBombSystem) {
    gameState.suppressionBombSystem.clearAllBombs?.();
  }
  
  // Clear boss state
  if (gameState.bossSystem) {
    gameState.bossSystem.resetBossWaveForLoadOrRetry?.();
    gameState.bossSystem.bossPattern = null;
  }
  gameState.heroAbilitySystem?.resetForLoadOrRetry?.();
  
  // Restore all tower health (bombs are cleared by startPlacementPhase)
  if (gameState.towerSystem) {
    gameState.towerSystem.refreshAllTowerMaxHealth?.();
    gameState.towerSystem.getAllTowers().forEach(tower => {
      tower.health = tower.maxHealth;
    });
  }
  
  // Restore town health
  if (gameState.gridSystem) {
    gameState.gridSystem.restoreTownHealth(gameState.townLevel);
  }
  
  // Set wave timer (use scenario duration if in scenario mode, otherwise use normal duration)
  const waveDuration = gameState.wave?.isScenario
    ? (gameState.wave.scenarioWaveDuration ?? CONFIG.SCENARIO_WAVE_DURATION)
    : CONFIG.WAVE_DURATION;
  if (gameState.wave) {
    gameState.wave.timeRemaining = waveDuration;
    gameState.wave.untimedSurvival = false;
    gameState.wave.survivalElapsed = 0;
  }
  
  // Close any open modals first (wave complete modal, etc.)
  const waveCompleteModal = document.getElementById('waveCompleteModal');
  if (waveCompleteModal) {
    closeModalOverlay(waveCompleteModal, {
      skipAnimation: true,
      extraRemove: [
        'upgrade-token-mask',
        'wave-group-complete',
        'victory-modal',
        'placement-phase',
        'artifact-trader-modal',
      ],
      onDone: () => {
        delete waveCompleteModal.dataset.artifactTraderActive;
      },
    });
  }
  
  // Start placement phase (this will show the placement phase modal and generate dig sites)
  gameState.waveSystem.startPlacementPhase();
  
  // Update UI
  if (window.updateUI) {
    window.updateUI();
  }
  
  if (window.gameLoop?.isPaused && window.resumeGameWithAudio) {
    window.resumeGameWithAudio({ force: true });
  }
  
  console.log(`Jumped to Wave ${absoluteWaveNumber} (Group ${finalWaveGroup}, Wave ${waveInGroup} in group)`);
}

/**
 * Jump to a specific wave group and wave number (debug mode only)
 * @param {number} targetWaveGroup - Target wave group (1-indexed)
 * @param {number} targetWaveNumber - Target wave number (1-indexed)
 */
function jumpToWave(targetWaveGroup, targetWaveNumber) {
  if (!CONFIG.DEBUG_MODE) {
    console.warn('Debug mode must be enabled to jump to waves');
    return false;
  }
  if (!gameState.waveSystem) {
    console.warn('Wave system not initialized');
    return false;
  }
  applyWaveJumpAfterVictory(targetWaveGroup, targetWaveNumber);
  return true;
}

/** End the active wave from the debug panel. Returns false when there is nothing to end. */
function debugEndActiveWave(options) {
  if (!CONFIG.DEBUG_MODE) return false;
  if (!gameState.wave?.isActive) {
    showActionToast('No active wave to end.', 'warning');
    return false;
  }
  if (gameState.gridSystem?.isTownDestroyed?.()) {
    showActionToast('The grove is already destroyed.', 'warning');
    return false;
  }
  gameState.waveSystem?.completeWave(options);
  return true;
}

/**
 * Resolve a temp power-up id from console input (id, display name, or spaced name).
 * @param {string} nameOrId
 * @returns {string|null}
 */
function resolveTempPowerUpId(nameOrId) {
  if (nameOrId == null || String(nameOrId).trim() === '') return null;
  const raw = String(nameOrId).trim();
  const lower = raw.toLowerCase();
  if (CONFIG.TEMP_POWER_UP_ITEMS[lower]) return lower;
  if (CONFIG.TEMP_POWER_UP_ITEMS[raw]) return raw;
  const normalized = lower.replace(/\s+/g, '_');
  if (CONFIG.TEMP_POWER_UP_ITEMS[normalized]) return normalized;
  for (const [id, cfg] of Object.entries(CONFIG.TEMP_POWER_UP_ITEMS)) {
    if (cfg.name?.toLowerCase() === lower) return id;
  }
  return null;
}

/**
 * Grant an active temporary power-up (debug console). Uses the same duration clock as in-game pickups.
 * @param {string} nameOrId - e.g. "range_extender", "Range Extender", "range extender"
 * @param {number} [durationSeconds] - optional override; defaults to config duration
 * @returns {boolean}
 */
function grantTempPowerUp(nameOrId, durationSeconds) {
  if (!CONFIG.DEBUG_MODE) {
    console.warn('Debug mode must be enabled. Run setDebugMode(true) first.');
    return false;
  }
  const powerUpId = resolveTempPowerUpId(nameOrId);
  if (!powerUpId) {
    console.warn(
      'Unknown temp power-up:',
      nameOrId,
      '\nValid ids:',
      Object.keys(CONFIG.TEMP_POWER_UP_ITEMS).join(', ')
    );
    return false;
  }
  const cfg = CONFIG.TEMP_POWER_UP_ITEMS[powerUpId];
  const duration =
    durationSeconds != null && Number.isFinite(Number(durationSeconds))
      ? Math.max(1, Number(durationSeconds))
      : cfg.duration ?? 20;
  const clockRef = getTempPowerUpTimeReference(gameState, gameLoop);
  if (!gameState.player.tempPowerUps) gameState.player.tempPowerUps = [];
  gameState.player.tempPowerUps.push({
    powerUpId,
    expiresAt: clockRef + duration * 1000,
  });
  gameState.towerSystem?.refreshAllTowerAffectedHexes?.();
  gameState.towerSystem?.refreshAllTowerMaxHealth?.();
  updateTempPowerUpPanel?.();
  updateBottomEdgePowerUps?.(true);
  console.log(`Granted ${cfg.name} (${powerUpId}) for ${duration}s`);
  return true;
}

/** List temp power-up ids and display names for console debugging. */
function listTempPowerUps() {
  const rows = Object.entries(CONFIG.TEMP_POWER_UP_ITEMS).map(([id, cfg]) => ({
    id,
    name: cfg.name,
    duration: cfg.duration,
  }));
  console.table(rows);
  return rows;
}

/**
 * Custom dropdowns (settings + load-scenario): portal the menu to `document.body`
 * with `position: fixed` so it overlays sibling cards and the settings footer
 * instead of clipping inside overflow:auto / overflow:hidden ancestors.
 */
const customDropdownMenuPlaceholders = new WeakMap();

function restoreCustomDropdownMenu(menu) {
  if (!menu) return;
  const placeholder = customDropdownMenuPlaceholders.get(menu);
  if (placeholder?.parentNode) {
    placeholder.parentNode.insertBefore(menu, placeholder);
    placeholder.remove();
    customDropdownMenuPlaceholders.delete(menu);
  }
  menu.style.position = '';
  menu.style.top = '';
  menu.style.left = '';
  menu.style.width = '';
  menu.style.right = '';
  menu.style.maxHeight = '';
  menu.style.zIndex = '';
}

function closeAllCustomDropdowns() {
  document.querySelectorAll('.scenario-dropdown-menu.active').forEach((menu) => {
    restoreCustomDropdownMenu(menu);
    menu.classList.remove('active');
  });
  document.querySelectorAll('.scenario-dropdown-selected.active').forEach((el) => {
    el.classList.remove('active');
  });
  document.querySelectorAll('.scenario-dropdown-container.is-open').forEach((el) => {
    el.classList.remove('is-open');
  });
}

function positionCustomDropdownMenu(selectedEl, menuEl) {
  if (!selectedEl || !menuEl) return;
  const rect = selectedEl.getBoundingClientRect();
  const gap = 4;
  const viewportH = window.innerHeight;
  menuEl.style.position = 'fixed';
  menuEl.style.left = `${rect.left}px`;
  menuEl.style.width = `${rect.width}px`;
  menuEl.style.right = 'auto';
  menuEl.style.zIndex = '4000';
  menuEl.style.maxHeight = '';
  menuEl.style.top = `${rect.bottom + gap}px`;

  const menuRect = menuEl.getBoundingClientRect();
  if (menuRect.bottom > viewportH - 8) {
    const spaceBelow = viewportH - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    if (spaceAbove > spaceBelow && spaceAbove >= menuRect.height) {
      menuEl.style.top = `${rect.top - menuRect.height - gap}px`;
    } else {
      menuEl.style.maxHeight = `${Math.max(80, spaceBelow)}px`;
    }
  }
}

function openCustomDropdown(selectedEl, menuEl) {
  if (!selectedEl || !menuEl) return;
  closeAllCustomDropdowns();
  selectedEl.classList.add('active');
  menuEl.classList.add('active');
  selectedEl.closest('.scenario-dropdown-container')?.classList.add('is-open');

  if (!customDropdownMenuPlaceholders.has(menuEl) && menuEl.parentNode) {
    const placeholder = document.createComment('custom-dropdown-menu');
    menuEl.parentNode.insertBefore(placeholder, menuEl);
    customDropdownMenuPlaceholders.set(menuEl, placeholder);
    document.body.appendChild(menuEl);
  }
  positionCustomDropdownMenu(selectedEl, menuEl);
}

function toggleCustomDropdown(selectedEl, menuEl) {
  if (!selectedEl || !menuEl) return;
  if (menuEl.classList.contains('active')) {
    closeAllCustomDropdowns();
  } else {
    openCustomDropdown(selectedEl, menuEl);
  }
}

function getCustomDropdownMenuForSelected(selectedEl) {
  if (!selectedEl) return null;
  if (selectedEl.id?.endsWith('Selected')) {
    return document.getElementById(selectedEl.id.replace(/Selected$/, 'Menu'));
  }
  return selectedEl.closest('.scenario-dropdown')?.querySelector('.scenario-dropdown-menu') ?? null;
}

/**
 * Setup settings controls event listeners
 */
function setupSettingsControls() {
  const displayNameInput = document.getElementById('settingDisplayName');
  if (displayNameInput) {
    const commitDisplayName = () => {
      const next = displayNameInput.value.trim();
      if (!next) {
        const kept = sanitizeDisplayName(gameState.meta?.displayName || '', '');
        displayNameInput.value = kept;
        return;
      }
      persistDisplayName(next);
    };
    displayNameInput.addEventListener('change', commitDisplayName);
    displayNameInput.addEventListener('blur', commitDisplayName);
    displayNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        displayNameInput.blur();
      }
    });
  }

  // Game Difficulty - Custom dropdown
  const gameDifficultyDropdown = document.getElementById('settingGameDifficultyDropdown');
  const gameDifficultySelected = document.getElementById('settingGameDifficultySelected');
  const gameDifficultyText = document.getElementById('settingGameDifficultyText');
  const gameDifficultyMenu = document.getElementById('settingGameDifficultyMenu');
  
  if (gameDifficultySelected && gameDifficultyMenu) {
    gameDifficultySelected.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCustomDropdown(gameDifficultySelected, gameDifficultyMenu);
    });
    
    gameDifficultyMenu.querySelectorAll('.scenario-dropdown-option').forEach(option => {
      option.addEventListener('click', (e) => {
        e.stopPropagation();
        const value = option.dataset.value;
        const difficultyLabels = {
          'easy': 'Easy',
          'medium': 'Medium',
          'hard': 'Hard',
          'expert': 'Expert',
          'hellfire': 'Hellfire'
        };
        
        CONFIG.GAME_DIFFICULTY = value;
        if (gameDifficultyText) {
          gameDifficultyText.textContent = difficultyLabels[value] || value;
        }
        
        // Update selected state
        gameDifficultyMenu.querySelectorAll('.scenario-dropdown-option').forEach(opt => {
          opt.classList.remove('selected');
        });
        option.classList.add('selected');
        closeAllCustomDropdowns();
        
        saveUserSettings();
      });
    });
  }

  // Tower select mode - Custom dropdown
  const towerSelectModeSelected = document.getElementById('settingTowerSelectModeSelected');
  const towerSelectModeText = document.getElementById('settingTowerSelectModeText');
  const towerSelectModeMenu = document.getElementById('settingTowerSelectModeMenu');

  if (towerSelectModeSelected && towerSelectModeMenu) {
    towerSelectModeSelected.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCustomDropdown(towerSelectModeSelected, towerSelectModeMenu);
    });

    towerSelectModeMenu.querySelectorAll('.scenario-dropdown-option').forEach(option => {
      option.addEventListener('click', (e) => {
        e.stopPropagation();
        const value = option.dataset.value === 'click' ? 'click' : 'hover';
        CONFIG.TOWER_SELECT_MODE = value;
        if (towerSelectModeText) {
          towerSelectModeText.textContent = value === 'click' ? 'Click' : 'Hover';
        }

        towerSelectModeMenu.querySelectorAll('.scenario-dropdown-option').forEach(opt => {
          opt.classList.remove('selected');
        });
        option.classList.add('selected');
        closeAllCustomDropdowns();

        // Switching to click: drop hover-based selection so arrows don't linger until click.
        if (value === 'click') {
          gameState.selectedTowerId = null;
          gameState.inputHandler?.clearTowerPierceDwell?.();
          gameState.renderer?.arrowHoverState?.clear?.();
        }

        saveUserSettings();
      });
    });
  }
  
  // Close dropdowns when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.scenario-dropdown') && !e.target.closest('.scenario-dropdown-menu')) {
      closeAllCustomDropdowns();
    }
  });

  document.querySelector('#settingsModalInner .settings-scroll-wrap')?.addEventListener('scroll', () => {
    closeAllCustomDropdowns();
  }, { passive: true });
  document.getElementById('settingsModalInner')?.addEventListener('scroll', () => {
    closeAllCustomDropdowns();
  }, { passive: true });

  window.addEventListener('resize', () => {
    const openMenu = document.querySelector('.scenario-dropdown-menu.active');
    const openSelected = document.querySelector('.scenario-dropdown-selected.active');
    if (openMenu && openSelected) positionCustomDropdownMenu(openSelected, openMenu);
    refreshAllSettingSliderFills();
  });
  
  // Click to Scroll
  const enableClickToScrollCheckbox = document.getElementById('settingEnableClickToScroll');
  if (enableClickToScrollCheckbox) {
    enableClickToScrollCheckbox.addEventListener('change', (e) => {
      CONFIG.ENABLE_CLICK_TO_SCROLL = e.target.checked;
      saveUserSettings();
    });
  }

  // Enable Edge Scrolling
  const enableEdgeScrollingCheckbox = document.getElementById('settingEnableEdgeScrolling');
  if (enableEdgeScrollingCheckbox) {
    enableEdgeScrollingCheckbox.addEventListener('change', (e) => {
      CONFIG.ENABLE_EDGE_SCROLLING = e.target.checked;
      saveUserSettings();
    });
  }
  
  // Scroll Zone Size
  const scrollZoneSizeSlider = document.getElementById('settingScrollZoneSize');
  const scrollZoneSizeValue = document.getElementById('settingScrollZoneSizeValue');
  if (scrollZoneSizeSlider) {
    scrollZoneSizeSlider.addEventListener('input', (e) => {
      const value = parseInt(e.target.value);
      CONFIG.SCROLL_ZONE_SIZE = value;
      if (scrollZoneSizeValue) {
        scrollZoneSizeValue.textContent = value;
      }
      saveUserSettings();
    });
  }
  
  // Scroll Max Speed
  const scrollMaxSpeedSlider = document.getElementById('settingScrollMaxSpeed');
  const scrollMaxSpeedValue = document.getElementById('settingScrollMaxSpeedValue');
  if (scrollMaxSpeedSlider) {
    scrollMaxSpeedSlider.addEventListener('input', (e) => {
      const value = parseInt(e.target.value);
      CONFIG.SCROLL_MAX_SPEED = value;
      if (scrollMaxSpeedValue) {
        scrollMaxSpeedValue.textContent = value;
      }
      saveUserSettings();
    });
  }
  
  // Scroll Acceleration
  const scrollAccelerationSlider = document.getElementById('settingScrollAcceleration');
  const scrollAccelerationValue = document.getElementById('settingScrollAccelerationValue');
  if (scrollAccelerationSlider) {
    scrollAccelerationSlider.addEventListener('input', (e) => {
      const value = parseFloat(e.target.value);
      CONFIG.SCROLL_ACCELERATION = value;
      if (scrollAccelerationValue) {
        scrollAccelerationValue.textContent = value.toFixed(2);
      }
      saveUserSettings();
    });
  }
  
  // Scroll Smoothing
  const scrollSmoothingSlider = document.getElementById('settingScrollSmoothing');
  const scrollSmoothingValue = document.getElementById('settingScrollSmoothingValue');
  if (scrollSmoothingSlider) {
    scrollSmoothingSlider.addEventListener('input', (e) => {
      const value = parseFloat(e.target.value);
      CONFIG.SCROLL_SMOOTHING = value;
      if (scrollSmoothingValue) {
        scrollSmoothingValue.textContent = value.toFixed(2);
      }
      saveUserSettings();
    });
  }
  
  // Wheel Scroll Speed
  const wheelScrollSpeedSlider = document.getElementById('settingWheelScrollSpeed');
  const wheelScrollSpeedValue = document.getElementById('settingWheelScrollSpeedValue');
  if (wheelScrollSpeedSlider) {
    wheelScrollSpeedSlider.addEventListener('input', (e) => {
      const value = parseFloat(e.target.value);
      CONFIG.WHEEL_SCROLL_SPEED = value;
      if (wheelScrollSpeedValue) {
        wheelScrollSpeedValue.textContent = value;
      }
      saveUserSettings();
    });
  }
  
  const sfxVolumeSlider = document.getElementById('settingSfxVolume');
  const sfxVolumeValue = document.getElementById('settingSfxVolumeValue');
  if (sfxVolumeSlider) {
    sfxVolumeSlider.addEventListener('input', (e) => {
      const pct = parseInt(e.target.value, 10);
      const value = pct / 100;
      CONFIG.AUDIO_SFX_VOLUME = value;
      if (sfxVolumeValue) sfxVolumeValue.textContent = pct + '%';
      applyAudioVolumesToManager();
      saveUserSettings();
    });
  }

  const musicVolumeSlider = document.getElementById('settingMusicVolume');
  const musicVolumeValue = document.getElementById('settingMusicVolumeValue');
  if (musicVolumeSlider) {
    musicVolumeSlider.addEventListener('input', (e) => {
      const pct = parseInt(e.target.value, 10);
      const value = pct / 100;
      CONFIG.AUDIO_MUSIC_VOLUME = value;
      if (musicVolumeValue) musicVolumeValue.textContent = pct + '%';
      applyAudioVolumesToManager();
      saveUserSettings();
    });
  }

  for (const alarm of ALARM_SFX_SETTINGS) {
    const alarmCheckbox = document.getElementById(alarm.id);
    if (!alarmCheckbox) continue;
    alarmCheckbox.addEventListener('change', (e) => {
      CONFIG[alarm.key] = e.target.checked;
      saveUserSettings();
    });
  }
  
  // Screen Shake
  const enableScreenShakeCheckbox = document.getElementById('settingEnableScreenShake');
  if (enableScreenShakeCheckbox) {
    enableScreenShakeCheckbox.addEventListener('change', (e) => {
      CONFIG.SCREEN_SHAKE_ENABLED = e.target.checked;
      saveUserSettings();
    });
  }
  const dangerVignetteCheckbox = document.getElementById('settingDangerVignette');
  if (dangerVignetteCheckbox) {
    dangerVignetteCheckbox.addEventListener('change', (e) => {
      CONFIG.DANGER_VIGNETTE_ENABLED = e.target.checked;
      saveUserSettings();
    });
  }
  const hudGlassBlurCheckbox = document.getElementById('settingHudGlassBlur');
  if (hudGlassBlurCheckbox) {
    hudGlassBlurCheckbox.addEventListener('change', (e) => {
      CONFIG.HUD_GLASS_BLUR_ENABLED = e.target.checked;
      updateHudGlassMode();
      saveUserSettings();
    });
  }
  const fullscreenCheckbox = document.getElementById('settingFullscreen');
  if (fullscreenCheckbox) {
    const root = document.documentElement;
    const supported = !!(root.requestFullscreen && document.exitFullscreen);
    if (!supported) {
      document.getElementById('settingFullscreenRow')?.remove();
    } else {
      const sync = () => { fullscreenCheckbox.checked = !!document.fullscreenElement; };
      sync();
      document.addEventListener('fullscreenchange', sync);
      fullscreenCheckbox.addEventListener('change', (e) => {
        const want = e.target.checked;
        const op = want
          ? root.requestFullscreen({ navigationUI: 'hide' })
          : (document.fullscreenElement ? document.exitFullscreen() : Promise.resolve());
        Promise.resolve(op).catch(() => {}).finally(sync);
      });
    }
  }

  const hitStopCheckbox = document.getElementById('settingHitStop');
  if (hitStopCheckbox) {
    hitStopCheckbox.addEventListener('change', (e) => {
      CONFIG.HIT_STOP_ENABLED = e.target.checked;
      saveUserSettings();
    });
  }

  const enableHintsCheckboxListener = document.getElementById('settingEnableHints');
  if (enableHintsCheckboxListener) {
    enableHintsCheckboxListener.addEventListener('change', (e) => {
      const enabled = e.target.checked;
      CONFIG.ENABLE_HINTS = enabled;
      gameState.hintSystem?.setEnabled(enabled);
      saveUserSettings();
    });
  }

  const waterPowerToggleBtn = document.getElementById('waterPowerToggleBtn');
  if (waterPowerToggleBtn) {
    const stopWaterToggleEvent = (e) => e.stopPropagation();
    waterPowerToggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setWaterPowerOverlayEnabled(!CONFIG.SHOW_WATER_POWER_OVERLAY, { toast: true });
    });
    waterPowerToggleBtn.addEventListener('mousedown', stopWaterToggleEvent);
    waterPowerToggleBtn.addEventListener('mouseup', stopWaterToggleEvent);
    waterPowerToggleBtn.addEventListener('mouseenter', (e) => {
      const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
      tooltipSystem?.show?.(WATER_POWER_TOGGLE_TOOLTIP_HTML, e.clientX, e.clientY);
    });
    waterPowerToggleBtn.addEventListener('mouseleave', () => {
      gameState?.inputHandler?.tooltipSystem?.hide?.();
    });
    waterPowerToggleBtn.addEventListener('mousemove', (e) => {
      const ts = gameState?.inputHandler?.tooltipSystem;
      if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
    });
  }

  // Map zoom: on-minimap + / − (keyboard - / = / 0 still work). D toggles debug mode.
  const stopZoomEvent = (e) => e.stopPropagation();
  const wireMinimapZoomBtn = (id, direction, tooltipHtml) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.classList.contains('is-disabled') || btn.getAttribute('aria-disabled') === 'true') return;
      const next = applyMapZoomSetting({ direction });
      flashMinimapZoomValue(`${Math.round(next * 100)}%`);
    });
    btn.addEventListener('mousedown', stopZoomEvent);
    btn.addEventListener('mouseup', stopZoomEvent);
    btn.addEventListener('mouseenter', (e) => {
      const tooltipSystem = gameState?.inputHandler?.tooltipSystem;
      tooltipSystem?.show?.(tooltipHtml, e.clientX, e.clientY);
    });
    btn.addEventListener('mouseleave', () => {
      gameState?.inputHandler?.tooltipSystem?.hide?.();
    });
    btn.addEventListener('mousemove', (e) => {
      const ts = gameState?.inputHandler?.tooltipSystem;
      if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
    });
  };
  wireMinimapZoomBtn('minimapZoomInBtn', 1, MINIMAP_ZOOM_IN_TOOLTIP_HTML);
  wireMinimapZoomBtn('minimapZoomOutBtn', -1, MINIMAP_ZOOM_OUT_TOOLTIP_HTML);

  const showFpsCheckbox = document.getElementById('settingShowFpsCounter');
  if (showFpsCheckbox) {
    showFpsCheckbox.addEventListener('change', (e) => {
      CONFIG.SHOW_FPS_COUNTER = e.target.checked;
      saveUserSettings();
      updateFpsCounterVisibility();
    });
  }

  const verboseInfoCheckbox = document.getElementById('settingVerboseInfo');
  if (verboseInfoCheckbox) {
    verboseInfoCheckbox.addEventListener('change', (e) => {
      CONFIG.VERBOSE_INFO = e.target.checked;
      saveUserSettings();
    });
  }
  
  const tooltipLevelSelected = document.getElementById('settingTooltipLevelSelected');
  const tooltipLevelText = document.getElementById('settingTooltipLevelText');
  const tooltipLevelMenu = document.getElementById('settingTooltipLevelMenu');
  if (tooltipLevelSelected && tooltipLevelMenu) {
    tooltipLevelSelected.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCustomDropdown(tooltipLevelSelected, tooltipLevelMenu);
    });
    tooltipLevelMenu.querySelectorAll('.scenario-dropdown-option').forEach((option) => {
      option.addEventListener('click', (e) => {
        e.stopPropagation();
        const value = normalizeTooltipLevel(option.dataset.value);
        CONFIG.TOOLTIP_LEVEL = value;
        if (tooltipLevelText) tooltipLevelText.textContent = tooltipLevelLabel(value);
        tooltipLevelMenu.querySelectorAll('.scenario-dropdown-option').forEach((opt) => {
          opt.classList.toggle('selected', opt === option);
        });
        closeAllCustomDropdowns();
        if (value === 'none' || value === 'hud') {
          gameState?.inputHandler?.tooltipSystem?.hide();
        }
        saveUserSettings();
      });
    });
  }

  const notificationLevelSelected = document.getElementById('settingNotificationLevelSelected');
  const notificationLevelText = document.getElementById('settingNotificationLevelText');
  const notificationLevelMenu = document.getElementById('settingNotificationLevelMenu');
  if (notificationLevelSelected && notificationLevelMenu) {
    notificationLevelSelected.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCustomDropdown(notificationLevelSelected, notificationLevelMenu);
    });
    notificationLevelMenu.querySelectorAll('.scenario-dropdown-option').forEach((option) => {
      option.addEventListener('click', (e) => {
        e.stopPropagation();
        const value = normalizeNotificationLevel(option.dataset.value);
        CONFIG.NOTIFICATION_LEVEL = value;
        if (notificationLevelText) notificationLevelText.textContent = notificationLevelLabel(value);
        notificationLevelMenu.querySelectorAll('.scenario-dropdown-option').forEach((opt) => {
          opt.classList.toggle('selected', opt === option);
        });
        closeAllCustomDropdowns();
        if (value === 'none') {
          gameState?.notificationSystem?.clearToasts?.();
        }
        saveUserSettings();
      });
    });
  }

  const simplifiedWaterCheckbox = document.getElementById('settingSimplifiedWaterVisuals');
  if (simplifiedWaterCheckbox) {
    simplifiedWaterCheckbox.addEventListener('change', (e) => {
      const on = !!e.target.checked;
      CONFIG.SIMPLIFIED_WATER_VISUALS = on;
      gameState.simplifiedWaterVisuals = on;
      saveUserSettings();
    });
  }

  const simplifiedFireCheckbox = document.getElementById('settingSimplifiedFireVisuals');
  if (simplifiedFireCheckbox) {
    simplifiedFireCheckbox.addEventListener('change', (e) => {
      const on = !!e.target.checked;
      CONFIG.SIMPLIFIED_FIRE_VISUALS = on;
      gameState.simplifiedFireVisuals = on;
      saveUserSettings();
    });
  }

  const heroBlessingVisualsCheckbox = document.getElementById('settingHeroBlessingVisuals');
  if (heroBlessingVisualsCheckbox) {
    heroBlessingVisualsCheckbox.addEventListener('change', (e) => {
      const showOn = !!e.target.checked;
      CONFIG.DISABLE_HERO_BLESSING_VISUALS = !showOn;
      if (!showOn) {
        purgeAllHeroBlessingHolos();
      }
      invalidateHeroBlessingDomSync();
      if (typeof window.updateInventory === 'function') window.updateInventory();
      if (typeof window.updateUI === 'function') window.updateUI();
      saveUserSettings();
    });
  }

  const waterVisibilitySlider = document.getElementById('settingWaterVisibility');
  const waterVisibilityValue = document.getElementById('settingWaterVisibilityValue');
  if (waterVisibilitySlider) {
    waterVisibilitySlider.addEventListener('input', (e) => {
      const pct = parseInt(e.target.value, 10);
      const sliderPct = Number.isFinite(pct) ? pct : WATER_VISIBILITY_UI_MAX;
      CONFIG.WATER_VISIBILITY = sliderPctToWaterVisibility(sliderPct);
      if (waterVisibilityValue) {
        waterVisibilityValue.textContent = formatWaterVisibilityLabel(
          waterVisibilityToSliderPct(CONFIG.WATER_VISIBILITY)
        );
      }
      saveUserSettings();
    });
  }

  const disableWaterEffectsCheckbox = document.getElementById('settingDisableWaterEffects');
  if (disableWaterEffectsCheckbox) {
    disableWaterEffectsCheckbox.addEventListener('change', (e) => {
      const showWaterOn = !!e.target.checked;
      CONFIG.DISABLE_ALL_WATER_EFFECTS = !showWaterOn;
      updateDependentWaterSettingsVisibility(showWaterOn);
      saveUserSettings();
    });
  }

  // Endless mode (campaign unlock)
  const endlessModeCheckbox = document.getElementById('settingEndlessMode');
  if (endlessModeCheckbox) {
    endlessModeCheckbox.addEventListener('change', (e) => {
      gameState.meta = gameState.meta || {};
      gameState.meta.endlessMode = e.target.checked;
      saveUserSettings();
      if (window.updateUI) window.updateUI();
    });
  }
  
  // Debug Mode
  const debugModeCheckbox = document.getElementById('settingDebugMode');
  if (debugModeCheckbox) {
    debugModeCheckbox.addEventListener('change', (e) => {
      CONFIG.DEBUG_MODE = e.target.checked;
      if (CONFIG.DEBUG_MODE) gameState.runStats?.markDebugModeUsed?.();
      saveUserSettings();
      updateDebugPanelVisibility();
      updateSettingsUI();
    });
  }
  
  // Debug panel
  wireDebugPanelChrome();

  const debugJumpToWaveBtn = document.getElementById('debugJumpToWaveBtn');
  const debugPlaceAllBtn = document.getElementById('debugPlaceAllBtn');
  const debugGameOverBtn = document.getElementById('debugGameOverBtn');
  const debugWaveGroupInput = document.getElementById('debugWaveGroupInput');
  const waveNumberInput = document.getElementById('debugWaveNumberInput');
  
  // Limit wave number input to maximum of 5
  if (waveNumberInput) {
    waveNumberInput.addEventListener('input', (e) => {
      const value = parseInt(e.target.value) || 1;
      if (value > 5) {
        e.target.value = 5;
      }
    });
    
    waveNumberInput.addEventListener('change', (e) => {
      const value = parseInt(e.target.value) || 1;
      if (value > 5) {
        e.target.value = 5;
      } else if (value < 1) {
        e.target.value = 1;
      }
    });
  }

  const submitDebugWaveJump = () => debugJumpToWaveBtn?.click();
  [debugWaveGroupInput, waveNumberInput].forEach((input) => {
    input?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      submitDebugWaveJump();
    });
  });
  
  if (debugJumpToWaveBtn) {
    debugJumpToWaveBtn.addEventListener('click', () => {
      const waveGroupInput = document.getElementById('debugWaveGroupInput');
      
      if (waveGroupInput && waveNumberInput) {
        const targetWaveGroup = parseInt(waveGroupInput.value) || 1;
        let targetWaveNumber = parseInt(waveNumberInput.value) || 1;
        // Clamp wave number to 1-5 range
        targetWaveNumber = Math.max(1, Math.min(5, targetWaveNumber));
        const jumped = jumpToWave(targetWaveGroup, targetWaveNumber);
        showActionToast(
          jumped
            ? `Jumped to wave ${targetWaveGroup}-${targetWaveNumber}.`
            : 'Could not jump to that wave.',
          jumped ? 'positive' : 'warning'
        );
      }
    });
  }

  if (debugGameOverBtn) {
    debugGameOverBtn.addEventListener('click', () => {
      showActionToast('Game over triggered.', 'warning');
      handleGameOver();
    });
  }

  const debugGroveHealthBtn = document.getElementById('debugGroveHealthBtn');
  if (debugGroveHealthBtn) {
    debugGroveHealthBtn.addEventListener('click', () => {
      if (!CONFIG.DEBUG_MODE || !gameState?.gridSystem) return;
      const townCenter = gameState.gridSystem.getTownCenter();
      if (!townCenter) {
        showActionToast('Ancient Grove is not on the map.', 'warning');
        return;
      }
      const maxHealth = Math.max(
        1,
        townCenter.maxTownHealth ||
          gameState.gridSystem.getCanonicalTownMaxHealth(gameState.townLevel)
      );
      const currentHealth = Math.max(0, townCenter.townHealth ?? 0);
      const newMax = maxHealth + 1000;
      const newCurrent = currentHealth + 1000;
      gameState.gridSystem.setTownHealth(newCurrent, newMax);
      if (window.updateUI) window.updateUI();
      showActionToast(
        `Ancient Grove +1000 HP (${Math.round(newCurrent)} / ${Math.round(newMax)}).`
      );
    });
  }

  const debugCurrencyBtn = document.getElementById('debugCurrencyBtn');
  if (debugCurrencyBtn) {
    debugCurrencyBtn.addEventListener('click', () => {
      if (!CONFIG.DEBUG_MODE || !gameState?.player) return;
      const prev = Math.max(0, Math.floor(Number(gameState.player.currency)) || 0);
      const next = prev + 10000;
      gameState.player.currency = next;
      if (window.updateUI) window.updateUI();
      showActionToast(`Added $10,000 (${next.toLocaleString()}).`);
    });
  }

  const debugSuperchargerBtn = document.getElementById('debugSuperchargerBtn');
  if (debugSuperchargerBtn) {
    const superchargeGrant = Math.max(
      1,
      Math.floor(Number(CONFIG.TOWER_SUPERCHARGE?.tokenCost) || 5)
    );
    debugSuperchargerBtn.textContent = `Supercharger +${superchargeGrant}`;
    debugSuperchargerBtn.setAttribute(
      'data-tooltip',
      `Add ${superchargeGrant} supercharger token${superchargeGrant === 1 ? '' : 's'} `
        + '(one full tower supercharge at the current token cost).'
    );
    debugSuperchargerBtn.addEventListener('click', () => {
      if (!CONFIG.DEBUG_MODE || !gameState?.player) return;
      const prev = Math.max(0, Math.floor(Number(gameState.player.superchargers)) || 0);
      const next = prev + superchargeGrant;
      gameState.player.superchargers = next;
      if (window.updateUI) window.updateUI();
      showActionToast(`Added ${superchargeGrant} supercharger token${superchargeGrant === 1 ? '' : 's'} (${next}).`);
    });
  }
  
  if (debugPlaceAllBtn) {
    debugPlaceAllBtn.addEventListener('click', () => {
      placeAllInventoryTowers();
    });
  }

  const debugPlaceBoxesBtn = document.getElementById('debugPlaceBoxesBtn');
  const debugPlaceItemsBtn = document.getElementById('debugPlaceItemsBtn');
  const debugPlacePowerupsBtn = document.getElementById('debugPlacePowerupsBtn');
  const debugPlaceArtifactsBtn = document.getElementById('debugPlaceArtifactsBtn');
  const debugResetMetaProgressionBtn = document.getElementById('debugResetMetaProgressionBtn');
  const debugMatchMetaProgressionBtn = document.getElementById('debugMatchMetaProgressionBtn');
  const debugMaxMetaProgressionBtn = document.getElementById('debugMaxMetaProgressionBtn');
  const debugResetScoresBtn = document.getElementById('debugResetScoresBtn');
  const debugRandomAchievementBtn = document.getElementById('debugRandomAchievementBtn');
  const debugResetAchievementsBtn = document.getElementById('debugResetAchievementsBtn');
  if (debugPlaceBoxesBtn) {
    debugPlaceBoxesBtn.addEventListener('click', () => {
      placeDebugMysteryBoxes();
    });
  }
  if (debugPlaceItemsBtn) {
    debugPlaceItemsBtn.addEventListener('click', () => {
      placeDebugDropItems();
    });
  }
  if (debugPlacePowerupsBtn) {
    debugPlacePowerupsBtn.addEventListener('click', () => {
      placeDebugTempPowerUps();
    });
  }
  if (debugPlaceArtifactsBtn) {
    debugPlaceArtifactsBtn.addEventListener('click', () => {
      placeDebugArtifacts();
    });
  }
  if (debugResetMetaProgressionBtn) {
    debugResetMetaProgressionBtn.addEventListener('click', () => {
      resetMetaProgression(gameState);
      gameState.digSiteSystem?.clearAllDigSites?.();
      gameState.burningVaultSystem?.clearAllItems?.();
      forceCloseDungeonRewardOverlay(gameState);
      gameState.dungeonEntranceSystem?.clearAllItems?.();
      gameState.vortexSystem?.clearAllItems?.();
      gameState.artifactSystem?.clearAllItems?.();
      gameState.player.tempPowerUps = (gameState.player.tempPowerUps || []).filter((temp) => isMetaItemUnlocked(gameState, temp.powerUpId));
      Object.keys(gameState.player.powerUps || {}).forEach((powerUpId) => {
        if (!isMetaItemUnlocked(gameState, powerUpId)) delete gameState.player.powerUps[powerUpId];
      });
      if (typeof gameState.persistMeta === 'function') {
        gameState.persistMeta();
      } else {
        saveUserSettings();
      }
      if (window.updateShop) window.updateShop();
      if (window.updateInventoryBadge) window.updateInventoryBadge();
      if (window.updateBottomEdgePowerUps) window.updateBottomEdgePowerUps();
      showActionToast('Meta progression reset.', 'warning');
    });
  }
  if (debugMatchMetaProgressionBtn) {
    debugMatchMetaProgressionBtn.addEventListener('click', () => {
      const restored = restoreLoadedSaveMetaProgression(gameState);
      if (!restored) {
        showActionToast('No loaded save meta to match.', 'warning');
        return;
      }
      gameState.player.tempPowerUps = (gameState.player.tempPowerUps || []).filter((temp) => isMetaItemUnlocked(gameState, temp.powerUpId));
      Object.keys(gameState.player.powerUps || {}).forEach((powerUpId) => {
        if (!isMetaItemUnlocked(gameState, powerUpId)) delete gameState.player.powerUps[powerUpId];
      });
      if (typeof gameState.persistMeta === 'function') {
        gameState.persistMeta();
      } else {
        saveUserSettings();
      }
      if (window.updateShop) window.updateShop();
      if (window.updateInventoryBadge) window.updateInventoryBadge();
      if (window.updateBottomEdgePowerUps) window.updateBottomEdgePowerUps();
      showActionToast('Meta progression matched to loaded save.');
    });
  }
  if (debugMaxMetaProgressionBtn) {
    debugMaxMetaProgressionBtn.addEventListener('click', () => {
      if (!gameState.meta?.loadedSaveProgressionSnapshot) {
        snapshotLoadedSaveMetaProgression(gameState);
      }
      unlockAllMetaProgression(gameState);
      if (typeof gameState.persistMeta === 'function') {
        gameState.persistMeta();
      } else {
        saveUserSettings();
      }
      if (window.updateShop) window.updateShop();
      if (window.updateInventoryBadge) window.updateInventoryBadge();
      showActionToast('All meta progression unlocked.');
    });
  }

  const openBetaTestingBtn = document.getElementById('openBetaTestingBtn');
  if (openBetaTestingBtn) {
    openBetaTestingBtn.addEventListener('click', () => {
      openBetaAnalysisModal();
    });
  }

  if (debugResetScoresBtn) {
    debugResetScoresBtn.addEventListener('click', async () => {
      if (!CONFIG.DEBUG_MODE) return;
      const confirmed = await showConfirmModal({
        title: 'Reset All Scores?',
        message: 'This deletes every daily, weekly, and campaign leaderboard score from local storage and the live database. This cannot be undone.',
        confirmText: 'Yes, Reset',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-red',
      });
      if (!confirmed) return;
      try {
        await resetAllLeaderboards();
        showActionToast('All leaderboard scores cleared.', 'warning');
      } catch (err) {
        console.error('Failed to reset leaderboards:', err);
        showActionToast(
          `Could not reset live scores. ${err?.message || ''}`,
          'warning',
          4000
        );
      }
    });
  }

  if (debugRandomAchievementBtn) {
    debugRandomAchievementBtn.addEventListener('click', () => {
      if (!CONFIG.DEBUG_MODE) return;
      const result = debugUnlockRandomAchievement();
      if (!result) return;
      const achievementsModal = document.getElementById('achievementsModal');
      if (achievementsModal?.classList.contains('active')) {
        openAchievementsModal();
      }
      const label = result.replayed ? 'Replay' : 'Unlocked';
      showActionToast(`${label}: ${result.def.name}`);
    });
  }

  if (debugResetAchievementsBtn) {
    debugResetAchievementsBtn.addEventListener('click', async () => {
      if (!CONFIG.DEBUG_MODE) return;
      const confirmed = await showConfirmModal({
        title: 'Reset Achievements?',
        message: 'This clears every unlocked achievement and lifetime progress counter from local storage. This cannot be undone.',
        confirmText: 'Yes, Reset',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-red',
      });
      if (!confirmed) return;
      resetAchievements();
      const achievementsModal = document.getElementById('achievementsModal');
      if (achievementsModal?.classList.contains('active')) {
        openAchievementsModal();
      }
      showActionToast('Achievements reset.', 'warning');
    });
  }

  const debugPlayerLevelInput = document.getElementById('debugPlayerLevelInput');
  const debugSetPlayerLevelBtn = document.getElementById('debugSetPlayerLevelBtn');
  const debugEndWaveBtn = document.getElementById('debugEndWaveBtn');
  if (debugSetPlayerLevelBtn && debugPlayerLevelInput) {
    debugSetPlayerLevelBtn.addEventListener('click', () => {
      if (!CONFIG.DEBUG_MODE) return;
      const targetLevel = Math.max(1, Math.min(99, parseInt(debugPlayerLevelInput.value, 10) || 1));
      debugPlayerLevelInput.value = targetLevel;
      const currentLevel = gameState.player?.level ?? 1;
      const xpForLevel = getLevelThreshold(targetLevel);
      gameState.player.xp = xpForLevel;
      if (targetLevel > currentLevel && gameState.progressionSystem) {
        // One check covers the whole jump: an upgrade plan per level gained,
        // and a specialty plan on every 5th level (5, 10, 15, ...).
        gameState.progressionSystem.checkLevelUp();
      } else {
        gameState.player.level = targetLevel;
        if (gameState.progressionSystem) {
          gameState.progressionSystem.lastLevelShownInModal = Math.min(
            gameState.progressionSystem.lastLevelShownInModal,
            targetLevel
          );
        }
        if (window.updateUI) window.updateUI();
      }
      showActionToast(`Player level set to ${targetLevel}.`);
    });
  }

  if (debugEndWaveBtn) {
    debugEndWaveBtn.addEventListener('click', () => {
      if (!debugEndActiveWave()) return;
      showActionToast('Wave ended.');
    });
  }

  const debugEndWaveWithStars = (stars, perfect = false) => {
    if (!debugEndActiveWave({ forceStars: stars, forcePerfect: perfect })) return;
    const label = perfect ? 'a Perfect rating' : `${stars} star${stars === 1 ? '' : 's'}`;
    showActionToast(`Wave ended with ${label}.`);
  };
  document.getElementById('debugStar1Btn')?.addEventListener('click', () => debugEndWaveWithStars(1));
  document.getElementById('debugStar2Btn')?.addEventListener('click', () => debugEndWaveWithStars(2));
  document.getElementById('debugStar3Btn')?.addEventListener('click', () => debugEndWaveWithStars(3));
  document.getElementById('debugStarPerfectBtn')?.addEventListener('click', () => debugEndWaveWithStars(3, true));

  if (debugPlayerLevelInput) {
    debugPlayerLevelInput.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (!isNaN(v) && (v < 1 || v > 99)) e.target.value = Math.max(1, Math.min(99, v));
    });
    debugPlayerLevelInput.addEventListener('change', (e) => {
      let v = parseInt(e.target.value, 10);
      if (isNaN(v)) v = 1;
      e.target.value = Math.max(1, Math.min(99, v));
    });
    debugPlayerLevelInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      debugSetPlayerLevelBtn?.click();
    });
  }

  wireSettingsPanelChangeSfx();
  wireSettingsRowInteractions();
  wireSettingSliderFills();
  refreshAllSettingSliderFills();
}

function placeAllInventoryTowers() {
  if (!gameState?.towerSystem || !gameState?.gridSystem) return;

  const storedTowers = gameState.player?.inventory?.storedTowers || [];
  const purchasedTowers = gameState.player?.inventory?.purchasedTowers || [];
  const towersToPlace = [...storedTowers, ...purchasedTowers];

  if (towersToPlace.length === 0) {
    showActionToast('No towers in inventory to place.', 'warning');
    return;
  }

  const availableHexes = gameState.gridSystem.getAllHexes().filter(hex => {
    return gameState.gridSystem.canPlaceTower(hex.q, hex.r);
  });

  if (availableHexes.length === 0) {
    showActionToast('No open hexes to place towers.', 'warning');
    return;
  }

  let placedCount = 0;
  const remainingStored = [];
  const remainingPurchased = [];

  const placeTowerData = (towerData) => {
    if (availableHexes.length === 0) {
      return false;
    }
    const index = Math.floor(Math.random() * availableHexes.length);
    const chosenHex = availableHexes.splice(index, 1)[0];
    const direction = Math.floor(Math.random() * 6);
    const placedId = gameState.towerSystem.placeTower(
      chosenHex.q,
      chosenHex.r,
      direction,
      towerData.type,
      true,
      towerData
    );
    if (placedId) {
      placedCount += 1;
      return true;
    }
    return false;
  };

  const keepUnplaced = (list, remaining) => {
    let outOfSpace = false;
    for (const towerData of list) {
      if (outOfSpace || towerData?.broken) {
        remaining.push(towerData);
        continue;
      }
      if (!placeTowerData(towerData)) {
        remaining.push(towerData);
        outOfSpace = true;
      }
    }
  };

  // Place stored towers first, keep broken towers and anything that does not fit
  keepUnplaced(storedTowers, remainingStored);
  keepUnplaced(purchasedTowers, remainingPurchased);

  // Keep unplaced towers in inventory
  gameState.player.inventory.storedTowers = remainingStored;
  gameState.player.inventory.purchasedTowers = remainingPurchased;

  if (placedCount > 0) {
    updateInventory();
    updateUI();
    gameState.waveSystem?.updateClearAllButtonVisibility();
    showActionToast(`Placed ${placedCount} tower${placedCount === 1 ? '' : 's'}.`);
  } else {
    showActionToast('Could not place any towers.', 'warning');
  }
}

/**
 * Debug: place mystery boxes and burning vaults on the map. Callable multiple times.
 */
function placeDebugMysteryBoxes() {
  const sys = gameState?.mysteryItemSystem;
  if (!sys) {
    showActionToast('Could not place boxes.', 'warning');
    return;
  }
  let giftCount = 0;
  const locs = sys.getValidSpawnLocations();
  if (locs.length > 0) {
    const shuffled = [...locs].sort(() => Math.random() - 0.5);
    const toPlace = Math.min(5, shuffled.length);
    for (let i = 0; i < toPlace; i++) {
      const { q, r } = shuffled[i];
      const itemId = sys.getRandomMysteryItemId();
      if (itemId && sys.spawnMysteryItem(q, r, itemId)) giftCount += 1;
    }
  }

    let crateCount = 0;
    let chestCount = 0;
    let vaultCount = 0;
    const bv = gameState?.burningVaultSystem;
    if (bv) {
      const placeKind = (kind, limit) => {
        const vLocs = bv.getValidSpawnLocations();
        if (vLocs.length === 0) return 0;
        const vShuffled = [...vLocs].sort(() => Math.random() - 0.5);
        const n = Math.min(limit, vShuffled.length);
        let placed = 0;
        for (let i = 0; i < n; i++) {
          const { q, r } = vShuffled[i];
          if (bv.spawnBurningVault(q, r, { notifyAppear: false, kind })) placed += 1;
        }
        return placed;
      };
      crateCount = placeKind('crate', 5);
      chestCount = placeKind('chest', 5);
      vaultCount = placeKind('vault', 5);
    }

    if (giftCount === 0 && crateCount === 0 && chestCount === 0 && vaultCount === 0) {
      showActionToast('No open hexes for gifts, burning crates, chests, or vaults.', 'warning');
      return;
    }
    const parts = [];
    if (giftCount > 0) parts.push(`${giftCount} gift${giftCount === 1 ? '' : 's'}`);
    if (crateCount > 0) parts.push(`${crateCount} burning crate${crateCount === 1 ? '' : 's'}`);
    if (chestCount > 0) parts.push(`${chestCount} burning chest${chestCount === 1 ? '' : 's'}`);
    if (vaultCount > 0) parts.push(`${vaultCount} burning vault${vaultCount === 1 ? '' : 's'}`);
  showActionToast(`Placed ${parts.join(' and ')}.`);
}

/**
 * Debug: place up to 5 random temp power-ups available in the current wave group.
 */
function placeDebugTempPowerUps() {
  const sys = gameState?.tempPowerUpItemSystem;
  if (!sys || !sys.getRandomPowerUpId()) {
    showActionToast('No temp power-ups available to place.', 'warning');
    return;
  }

  const locs = [...sys.getValidSpawnLocations()].sort(() => Math.random() - 0.5);
  if (locs.length === 0) {
    showActionToast('No open hexes for power-ups.', 'warning');
    return;
  }

  const toPlace = Math.min(5, locs.length);
  let placedCount = 0;
  for (let i = 0; i < toPlace; i++) {
    const powerUpId = sys.getRandomPowerUpId();
    if (!powerUpId) break;
    const { q, r } = locs[i];
    if (sys.spawnTempPowerUpItem(q, r, powerUpId)) placedCount += 1;
  }

  if (placedCount > 0 && window.AudioManager) {
    window.AudioManager.playSFX('water_tank_spawns');
  }
  if (placedCount > 0) {
    showActionToast(`Placed ${placedCount} temp power-up${placedCount === 1 ? '' : 's'}.`);
  } else {
    showActionToast('Could not place any power-ups.', 'warning');
  }
}

/**
 * Debug: place up to 5 random artifacts spawnable in the current wave group.
 */
function placeDebugArtifacts() {
  const artSys = gameState?.artifactSystem;
  if (!artSys) {
    showActionToast('Could not place artifacts.', 'warning');
    return;
  }

  const waveGroup = gameState.waveSystem?.currentWaveGroup || 1;
  const minArtifactGroup = CONFIG.ARTIFACT_SPAWN?.availableAtWaveGroup ?? 5;
  if (waveGroup < minArtifactGroup || !isMetaItemUnlocked(gameState, 'artifacts')) {
    showActionToast('Artifacts are not available yet.', 'warning');
    return;
  }

  const locs = [...artSys.getValidSpawnLocations()].sort(() => Math.random() - 0.5);
  if (locs.length === 0) {
    showActionToast('No open hexes for artifacts.', 'warning');
    return;
  }

  const toPlace = Math.min(5, locs.length);
  let placedCount = 0;
  for (let i = 0; i < toPlace; i++) {
    const spawnable = artSys.getSpawnableDefinitions();
    if (spawnable.length === 0) break;
    const def = spawnable[Math.floor(Math.random() * spawnable.length)];
    const { q, r } = locs[i];
    if (artSys.spawnArtifact(q, r, def.id)) placedCount += 1;
  }
  if (placedCount > 0) {
    showActionToast(`Placed ${placedCount} artifact${placedCount === 1 ? '' : 's'}.`);
  } else {
    showActionToast('Could not place any artifacts.', 'warning');
  }
}

/**
 * Debug: place 5 items from mystery box drop pools, one of each water item type, and spawnable artifacts. Callable multiple times.
 */
function placeDebugDropItems() {
  const mysterySys = gameState?.mysteryItemSystem;
  const currencySys = gameState?.currencyItemSystem;
  const waterSys = gameState?.waterTankSystem;
  const tempSys = gameState?.tempPowerUpItemSystem;
  let placedCount = 0;

  if (mysterySys && currencySys) {
    const locs = mysterySys.getValidSpawnLocations();
    if (locs.length > 0) {
      const shuffled = [...locs].sort(() => Math.random() - 0.5);
      const toPlace = Math.min(5, shuffled.length);
      const rarityWeights = CONFIG.MYSTERY_ITEM_RARITY_WEIGHTS || { common: 10, uncommon: 3, rare: 1 };
      const mysteryIds = ['mystery_common', 'mystery_uncommon', 'mystery_rare'];
      const totalRarity = mysteryIds.reduce((s, id) => s + (rarityWeights[CONFIG.MYSTERY_ITEMS[id]?.rarity] || 1), 0);
      for (let i = 0; i < toPlace; i++) {
        const { q, r } = shuffled[i];
        let roll = Math.random() * totalRarity;
        let config = null;
        for (const id of mysteryIds) {
          const cfg = CONFIG.MYSTERY_ITEMS[id];
          if (!cfg?.dropPool?.length) continue;
          const w = rarityWeights[cfg.rarity] || 1;
          roll -= w;
          if (roll <= 0) {
            config = cfg;
            break;
          }
        }
        if (!config) config = CONFIG.MYSTERY_ITEMS.mystery_common;
        const pool = filterWeightedRewardPool(gameState, config.dropPool || []);
        if (pool.length === 0) continue;
        const poolWeight = pool.reduce(
          (s, e) => s + getWeightedRewardPoolEntryWeight(e, gameState),
          0
        );
        let pr = Math.random() * poolWeight;
        let entry = null;
        for (const e of pool) {
          pr -= getWeightedRewardPoolEntryWeight(e, gameState);
          if (pr <= 0) {
            entry = e;
            break;
          }
        }
        if (!entry) entry = pool[0];
        let didSpawn = false;
        const waterTypeId = resolveWaterTankTypeIdFromPoolRow(entry);
        if (waterTypeId && waterSys) {
          didSpawn = !!waterSys.spawnWaterTank(q, r, { typeId: waterTypeId });
        } else if (entry.type === 'temp_power_up' && tempSys) {
          const powerUpId = tempSys.getRandomPowerUpId();
          if (powerUpId) didSpawn = !!tempSys.spawnTempPowerUpItem(q, r, powerUpId);
        } else if (entry.type === 'shield') {
          const level = clampShieldLevel(
            entry.level != null && Number.isFinite(Number(entry.level)) ? entry.level : 1
          );
          didSpawn = !!currencySys.spawnCurrencyItem(q, r, 'shield', level);
        } else if (entry.type === 'suppression_bomb') {
          let level;
          if (entry.level != null && Number.isFinite(Number(entry.level))) {
            level = clampSuppressionBombLevel(entry.level);
          } else {
            level = Math.floor(Math.random() * getSuppressionBombMaxLevel()) + 1;
          }
          didSpawn = !!currencySys.spawnCurrencyItem(q, r, 'suppression_bomb', level);
        } else {
          let value = 1;
          if (entry.type === 'currency' || entry.type === 'money' || entry.type === 'xp') {
            const minV = entry.minValue ?? 1;
            const maxV = entry.maxValue ?? 25;
            value = Math.floor(Math.random() * (maxV - minV + 1)) + minV;
          }
          const normalizedType = entry.type === 'money' ? 'currency' : entry.type;
          didSpawn = !!currencySys.spawnCurrencyItem(q, r, normalizedType, value);
        }
        if (didSpawn) placedCount++;
      }
    }
  }

  const artSys = gameState?.artifactSystem;
  if (artSys) {
    const waveGroup = gameState.waveSystem?.currentWaveGroup || 1;
    const minArtifactGroup = CONFIG.ARTIFACT_SPAWN?.availableAtWaveGroup ?? 5;
    if (waveGroup >= minArtifactGroup) {
      const defs = artSys.getSpawnableDefinitions();
      if (defs.length > 0) {
        const artLocs = [...artSys.getValidSpawnLocations()].sort(() => Math.random() - 0.5);
        let li = 0;
        for (const def of defs) {
          let spawnedOne = false;
          while (li < artLocs.length && !spawnedOne) {
            const { q, r } = artLocs[li++];
            spawnedOne = !!artSys.spawnArtifact(q, r, def.id);
          }
          if (spawnedOne) placedCount++;
        }
      }
    }
  }

  if (waterSys) {
    const waterLocs = [...waterSys.getValidSpawnLocations()].sort(() => Math.random() - 0.5);
    const waterTypeIds = Object.keys(CONFIG.WATER_TANK_TYPES || {}).filter((typeId) =>
      isWaterTankTypeAvailable(typeId, gameState),
    );
    let locIndex = 0;
    for (const typeId of waterTypeIds) {
      let spawned = false;
      while (locIndex < waterLocs.length && !spawned) {
        const { q, r } = waterLocs[locIndex++];
        spawned = !!waterSys.spawnWaterTank(q, r, { typeId });
      }
      if (spawned) placedCount++;
    }
  }

  if (placedCount > 0 && window.updateUI) window.updateUI();
  if (placedCount > 0 && window.updateInventory) window.updateInventory();
  if (placedCount > 0) {
    showActionToast(`Placed ${placedCount} item${placedCount === 1 ? '' : 's'}.`);
  } else {
    showActionToast('Nothing available to place.', 'warning');
  }
}

/**
 * Toast the result of an autosave (critical, so it shows on the Critical notification level).
 */
function notifyAutosaveResult(saved) {
  if (saved) {
    if (gameState._lastSaveRecovered?.actions?.length) {
      gameState.notificationSystem?.showToast?.(
        'Autosaved (freed browser storage by clearing old saves/history)',
        4500,
        'warning',
        { critical: true }
      );
      delete gameState._lastSaveRecovered;
    }
    showAutoSavingIndicator();
    return;
  }
  if (gameState._lastSaveFailed) {
    gameState.notificationSystem?.showToast?.(
      'Autosave failed — browser storage is full. Delete old manual saves from the Load menu.',
      6500,
      'negative',
      { critical: true }
    );
    delete gameState._lastSaveFailed;
  }
}

function showAutoSavingIndicator() {
  gameState.notificationSystem?.showToast?.('Game autosaved', 2000, 'neutral', { critical: true });
}

/**
 * Open save game modal.
 * @param {{ resumeOnClose?: boolean }} [options] - Resume gameplay on close when opened from F6 outside the menu.
 */
async function openSaveGameModal({ resumeOnClose = false } = {}) {
  saveModalResumeOnClose = !!resumeOnClose;
  saveModalUnderlyingOverlayIds = [...document.querySelectorAll('.modal-overlay.active')]
    .map((el) => el.id)
    .filter((id) => id && id !== 'saveGameModal');
  // Pause the game when opening save modal
  pauseGameWithAudio();
  if (window.syncPauseButton) {
    window.syncPauseButton();
  }
  
  const saveGameModal = document.getElementById('saveGameModal');
  if (saveGameModal) {
    await updateSaveGameModal();
    openModalOverlay(saveGameModal);
  } else {
    saveModalResumeOnClose = false;
    saveModalUnderlyingOverlayIds = [];
    console.error('Save game modal element not found!');
  }
}

/**
 * Close save game modal.
 * Menu-opened saves stay paused until the main menu closes. F6-opened saves resume
 * gameplay on close, except during placement (the loop stays paused until Start Wave).
 * @param {boolean} [_skipResume] - Deprecated; kept for call-site compatibility.
 */
function closeSaveGameModal(_skipResume = false) {
  const shouldResume = saveModalResumeOnClose;
  saveModalResumeOnClose = false;
  saveModalUnderlyingOverlayIds = [];
  const saveGameModal = document.getElementById('saveGameModal');
  if (saveGameModal?.classList.contains('active')) {
    closeModalOverlay(saveGameModal);
  }
  if (shouldResume) {
    resumeUnlessPausedByPlayer({ withAudio: false });
    if (window.syncPauseButton) window.syncPauseButton();
  }
}

/** Close save UI and return to whatever was showing before the save modal opened. */
function restoreUiAfterSuccessfulSave() {
  const underlying = saveModalUnderlyingOverlayIds;
  saveModalUnderlyingOverlayIds = [];
  closeSaveGameModal();

  const settingsModal = document.getElementById('settingsModal');
  const openedFromPausedGameMenu =
    underlying.includes('settingsModal') &&
    settingsModal?.classList.contains('active') &&
    settingsModal.classList.contains('splash-screen--paused');

  if (openedFromPausedGameMenu) {
    closeSplashScreen();
  }
}

/** Lowest-index manual slot with no save data, or null when all slots are full. */
function findFirstEmptyManualSaveSlot() {
  for (let i = 0; i < MAX_MANUAL_SAVE_SLOTS; i++) {
    if (!hasSaveData(i)) return i;
  }
  return null;
}

/**
 * @returns {Promise<Array<{ index: number, saveInfo: object }>>}
 */
async function listFilledManualSaveSlots() {
  const indices = [];
  for (let i = 0; i < MAX_MANUAL_SAVE_SLOTS; i++) {
    if (hasSaveData(i)) indices.push(i);
  }
  const entries = await Promise.all(
    indices.map(async (index) => ({ index, saveInfo: await getSaveInfo(index) }))
  );
  return entries.filter((entry) => entry.saveInfo);
}

/**
 * HTML for one save-slot row (filled or empty).
 * @param {number} i
 * @param {object|null} saveInfo
 */
function buildSaveSlotInnerHTML(i, saveInfo) {
  if (saveInfo) {
    return `
        <div class="save-slot-info">
          <div class="save-slot-name" id="saveSlotName${i}">${saveInfo.name}</div>
          <div class="save-slot-details">Wave ${saveInfo.waveGroup}-${saveInfo.waveInGroup || 1} | <span class="save-slot-level">Level ${saveInfo.level}</span> | <span class="save-slot-currency">$${saveInfo.currency}</span></div>
        </div>
        <div class="save-slot-actions">
          <button class="save-slot-btn cta-button cta-red delete-btn" data-slot="${i}">Delete</button>
          <button class="save-slot-btn cta-button edit-btn" data-slot="${i}">Rename</button>
          <button class="save-slot-btn cta-button cta-lime save-btn" data-slot="${i}">Save</button>
        </div>
      `;
  }
  return `
        <div class="save-slot-info">
          <div class="save-slot-name">New Save</div>
          <div class="save-slot-details">Choose a name and save here</div>
        </div>
        <div class="save-slot-actions">
          <button class="save-slot-btn cta-button cta-lime save-btn" data-slot="${i}">Save</button>
        </div>
      `;
}

/**
 * Update a single save-slot row in place (no full-list rebuild).
 * Overwriting an existing save only patches name/details text so the list does not flash.
 * @param {number} slot
 */
async function refreshSaveSlotInPlace(slot) {
  const container = document.getElementById('saveSlotsContainer');
  const slotDiv = container?.querySelector(`.save-slot[data-slot-index="${slot}"]`);
  if (!slotDiv) return;

  const saveInfo = await getSaveInfo(slot);
  const wasFilled = !!slotDiv.querySelector('.edit-btn');
  const isFilled = !!saveInfo;

  if (wasFilled && isFilled) {
    const nameEl = slotDiv.querySelector('.save-slot-name');
    const detailsEl = slotDiv.querySelector('.save-slot-details');
    if (nameEl) nameEl.textContent = saveInfo.name;
    if (detailsEl) {
      detailsEl.innerHTML = `Wave ${saveInfo.waveGroup}-${saveInfo.waveInGroup || 1} | <span class="save-slot-level">Level ${saveInfo.level}</span> | <span class="save-slot-currency">$${saveInfo.currency}</span>`;
    }
    return;
  }

  await updateSaveGameModal();
}

function showSaveGameSuccessNotification() {
  gameState.notificationSystem?.showToast?.('Game saved!', 2500, 'positive', { critical: true });
}

function wireSaveSlotsContainerActions(saveSlotsContainer) {
  if (!saveSlotsContainer || saveSlotsContainer.dataset.actionsWired === '1') return;
  saveSlotsContainer.dataset.actionsWired = '1';

  saveSlotsContainer.addEventListener('click', async (e) => {
    const btn = e.target.closest('.save-btn, .edit-btn, .delete-btn');
    if (!btn || !saveSlotsContainer.contains(btn)) return;

    const slot = parseInt(btn.dataset.slot, 10);
    if (!Number.isFinite(slot)) return;

    if (btn.classList.contains('save-btn')) {
      const existingSave = await getSaveInfo(slot);

      const persistSave = async (customName = null) => {
        const saved = await saveGame(gameState, slot, customName);
        if (saved) {
          noteSessionManualSaveSlot(slot);
          await refreshSaveSlotInPlace(slot);
          updateLoadGameButtonState();
          showSaveGameSuccessNotification();
          restoreUiAfterSuccessfulSave();
        }
      };

      if (existingSave) {
        const confirmed = await showConfirmModal({
          title: 'Overwrite Save?',
          message: `This will overwrite "${existingSave.name}". Are you sure?`,
          confirmText: 'Yes, Overwrite',
          cancelText: 'Cancel',
        });
        if (!confirmed) return;
        await persistSave();
        return;
      }

      const defaultName = formatTimestamp(Date.now());
      const newName = await showRenameModal(defaultName, 'Confirm Save Name', {
        subtitle: '',
        confirmText: 'Save',
      });
      if (!newName || !newName.trim()) return;
      await persistSave(newName.trim());
      return;
    }

    if (btn.classList.contains('edit-btn')) {
      const currentName = (await getSaveInfo(slot))?.name || '';
      const newName = await showRenameModal(currentName, 'Rename Save');
      if (newName && newName.trim()) {
        renameSave(slot, newName.trim());
        await refreshSaveSlotInPlace(slot);
        updateLoadGameButtonState();
      }
      return;
    }

    if (btn.classList.contains('delete-btn')) {
      const confirmed = await showConfirmModal({
        title: 'Delete Save?',
        message: 'This will permanently delete this save. Are you sure?',
        confirmText: 'Yes, Delete',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-red',
      });
      if (confirmed) {
        deleteSave(slot);
        forgetSessionManualSaveSlot(slot);
        await refreshSaveSlotInPlace(slot);
        updateLoadGameButtonState();
        showActionToast('Save deleted.', 'warning');
      }
    }
  });
}

/**
 * Update save game modal with current save slots
 */
async function updateSaveGameModal() {
  const saveSlotsContainer = document.getElementById('saveSlotsContainer');
  if (!saveSlotsContainer) return;

  const filled = await listFilledManualSaveSlots();
  const rows = filled.map(
    ({ saveInfo, index }) =>
      `<div class="save-slot" data-slot-index="${index}">${buildSaveSlotInnerHTML(index, saveInfo)}</div>`
  );
  const newSlot = findFirstEmptyManualSaveSlot();
  if (newSlot != null) {
    rows.unshift(
      `<div class="save-slot" data-slot-index="${newSlot}">${buildSaveSlotInnerHTML(newSlot, null)}</div>`
    );
  }
  saveSlotsContainer.innerHTML = rows.join('');

  wireSaveSlotsContainerActions(saveSlotsContainer);
  bindDataTooltipsIn(saveSlotsContainer);
}

/**
 * Open load game modal
 */
async function openLoadGameModal() {
  pauseGameWithAudio();
  const loadGameModal = document.getElementById('loadGameModal');
  if (loadGameModal) {
    await updateLoadGameModal();
    openModalOverlay(loadGameModal);
  } else {
    console.error('Load game modal element not found!');
  }
}

/**
 * Close load game modal
 */
function closeLoadGameModal() {
  const loadGameModal = document.getElementById('loadGameModal');
  if (loadGameModal) closeModalOverlay(loadGameModal);
}

/**
 * HTML for one load-slot row (autosave or a filled manual slot).
 * @param {number|null} slot
 * @param {object|null} saveInfo
 */
function buildLoadSlotRowHTML(slot, saveInfo) {
  const isAutosave = slot === null;
  const slotAttr = isAutosave ? 'autosave' : String(slot);
  const nameId = isAutosave ? '' : ` id="loadSlotName${slot}"`;
  const editDelete = isAutosave ? '' : `
        <button class="save-slot-btn cta-button cta-red delete-btn" data-slot="${slot}">Delete</button>
        <button class="save-slot-btn cta-button edit-btn" data-slot="${slot}">Rename</button>`;
  return `
    <div class="save-slot">
      <div class="save-slot-info">
        <div class="save-slot-name"${nameId}>${saveInfo.name}</div>
        <div class="save-slot-details">Wave ${saveInfo.waveGroup}-${saveInfo.waveInGroup || 1} | <span class="save-slot-level">Level ${saveInfo.level}</span> | <span class="save-slot-currency">$${saveInfo.currency}</span></div>
      </div>
      <div class="save-slot-actions">${editDelete}
        <button class="save-slot-btn cta-button cta-lime load-btn" data-slot="${slotAttr}">Load</button>
      </div>
    </div>`;
}

/**
 * Replace the current run with a save. `slot` null is the autosave.
 * Records that slot as the F9 quick-load target.
 * @param {number|null} slot
 * @param {{ closeSplash?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
async function commitLoadedGame(slot, { closeSplash = true } = {}) {
  try {
    const loadedData = await loadGame(slot);
    if (!loadedData) {
      alert('Failed to load game - save data may be corrupted or missing');
      console.error('Load game returned null for slot:', slot);
      return false;
    }

    sessionManualSaveSlot = null;
    sessionLoadedFromSlot = slot;
    applyLoadedState(gameState, loadedData);
    // Keep account unlocks that arrived via this save, without giving them to the loaded run.
    saveUserSettings();

    // If we're in placement phase, properly initialize it.
    // Also check: if wave is not active and not a scenario, assume placement phase.
    const shouldBePlacementPhase = gameState.wave.isPlacementPhase ||
      (!gameState.wave.isActive && !gameState.wave.isScenario);

    const resumedRewardModal = resumePendingRewardModalsAfterLoad(gameState.waveSystem);
    if (!resumedRewardModal) {
      if (shouldBePlacementPhase && !gameState.wave.isActive && gameState.waveSystem) {
        gameState.wave.isPlacementPhase = true;
        // Dig sites already restored in applyLoadedState — do not roll again (would desync autosave vs reload exploit)
        gameState.waveSystem.startPlacementPhase({ skipDigSiteGeneration: true, skipDungeonGeneration: true });
      } else {
        const startWaveBtn = document.getElementById('startWaveBtn');
        if (startWaveBtn) startWaveBtn.remove();
        const backToPlacementBtn = document.getElementById('backToPlacementModalBtn');
        if (backToPlacementBtn) backToPlacementBtn.remove();
        const clearAllBtn = document.getElementById('clearAllItemsBtn');
        if (clearAllBtn) clearAllBtn.remove();
        const pauseBtn = document.getElementById('pauseBtn');
        if (pauseBtn) pauseBtn.style.display = 'block';
      }
    }
    // Mid-wave loads must never leave Clear Items visible from a prior placement phase.
    gameState.waveSystem?.updateClearAllButtonVisibility?.();

    document.body.classList.remove('game-not-started');
    hideGameOverReturnButton();
    const gameOverModal = document.getElementById('gameOverModal');
    if (gameOverModal?.classList.contains('active')) {
      closeModalOverlay(gameOverModal, { skipAnimation: true });
    }
    gameState.waveSystem?.dismissFinalStandModal?.(null, { skipAnimation: true });
    gameOverScreenIsFinalStand = false;
    closeLoadGameModal();
    if (closeSplash) closeSplashScreen();
    updateLoadGameButtonState();

    if (window.updateInventory) {
      window.updateInventory();
    }

    // Pause after load; mid-wave saves stay paused until the player clicks Resume.
    pauseGameWithAudio();
    if (gameState.loadedWithActiveWave && window.AudioManager) {
      window.AudioManager.setMusicPaused(true);
      window.AudioManager.playAmbient();
    }
    if (window.syncPauseButton) {
      window.syncPauseButton();
    }
    return true;
  } catch (error) {
    console.error('Error loading game:', error);
    alert('Error loading game: ' + error.message);
    return false;
  }
}

/**
 * Update load game modal with available saves
 */
async function updateLoadGameModal() {
  const loadSlotsContainer = document.getElementById('loadSlotsContainer');
  if (!loadSlotsContainer) {
    console.error('Load slots container not found!');
    return;
  }

  const autosaveInfo = await getSaveInfo(null);
  const manualFilled = await listFilledManualSaveSlots();
  const rows = [];
  if (autosaveInfo) rows.push(buildLoadSlotRowHTML(null, autosaveInfo));
  for (const { saveInfo, index } of manualFilled) {
    rows.push(buildLoadSlotRowHTML(index, saveInfo));
  }
  loadSlotsContainer.innerHTML = rows.join('');
  
  // Add event listeners
  loadSlotsContainer.querySelectorAll('.load-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const slotStr = e.currentTarget.dataset.slot;
      const slot = slotStr === 'autosave' ? null : parseInt(slotStr);
      
      // Confirm load
      const confirmed = await showConfirmModal({
        title: 'Load Game?',
        message: 'This will replace your current game. Are you sure?',
        confirmText: 'Yes, Load',
        cancelText: 'Cancel',
      });
      
      if (confirmed) {
        await commitLoadedGame(slot);
      }
    });
  });
  
  loadSlotsContainer.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const slot = parseInt(e.currentTarget.dataset.slot);
      const currentName = (await getSaveInfo(slot))?.name || '';
      const newName = await showRenameModal(currentName, 'Rename Save');
      if (newName && newName.trim()) {
        renameSave(slot, newName.trim());
        await updateLoadGameModal();
        updateLoadGameButtonState(); // Update Load Game button in main menu
      }
    });
  });
  
  loadSlotsContainer.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const slot = parseInt(e.currentTarget.dataset.slot);
      const confirmed = await showConfirmModal({
        title: 'Delete Save?',
        message: 'This will permanently delete this save. Are you sure?',
        confirmText: 'Yes, Delete',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-red',
      });
      
      if (confirmed) {
        deleteSave(slot);
        forgetSessionManualSaveSlot(slot);
        showActionToast('Save deleted.', 'warning');
        updateLoadGameButtonState(); // Update Load Game button in main menu
        
        // Check if there are any saves left
        if (!hasAnySaves()) {
          // No saves left, close load game modal and return to main menu
          closeLoadGameModal();
        } else {
          // Still have saves, update the modal to show remaining saves
          await updateLoadGameModal();
        }
      }
    });
  });

  bindDataTooltipsIn(loadSlotsContainer);
}

/**
 * Open load scenario modal
 */
function openLoadScenarioModal() {
  const loadScenarioModal = document.getElementById('loadScenarioModal');
  if (loadScenarioModal) {
    openModalOverlay(loadScenarioModal);
    
    // Reset selection
    const scenarioDropdownText = document.getElementById('scenarioDropdownText');
    const scenarioDescription = document.getElementById('scenarioDescription');
    const loadScenarioConfirmBtn = document.getElementById('loadScenarioConfirmBtn');
    
    if (scenarioDropdownText) {
      scenarioDropdownText.textContent = 'Select a scenario...';
    }
    if (scenarioDescription) {
      scenarioDescription.textContent = 'Choose a scenario to see its description.';
      scenarioDescription.classList.add('is-placeholder');
    }
    loadScenarioSelectedName = null;
    if (loadScenarioConfirmBtn) {
      loadScenarioConfirmBtn.disabled = true;
    }
    document.querySelectorAll('#scenarioDropdownMenu .scenario-dropdown-option.selected').forEach((opt) => {
      opt.classList.remove('selected');
    });
  }
}

/**
 * Close load scenario modal
 */
function closeLoadScenarioModal() {
  closeAllCustomDropdowns();
  const loadScenarioModal = document.getElementById('loadScenarioModal');
  if (loadScenarioModal) closeModalOverlay(loadScenarioModal);
}

/**
 * Daily, weekly, and campaign leaderboards, plus rival comparisons.
 */
let leaderboardActiveBoard = 'daily';

function yesterdayUtcDateKey() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return getUtcDateKey(d);
}

function escapeLeaderboardText(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;');
}

function formatStanding(standing, emptyLabel) {
  if (!standing || standing.score == null) return emptyLabel;
  const score = Number(standing.score || 0).toLocaleString();
  return standing.rank ? `#${standing.rank} · ${score}` : score;
}

function renderLeaderboardEntries(listEl, entries, emptyMessage) {
  const myId = getOrCreatePlayerId();
  const rivalIds = new Set(getRivalList().map((row) => row.playerId));
  if (!entries.length) {
    listEl.innerHTML = `<p style="color: #aaa; padding: 20px;">${emptyMessage}</p>`;
    return;
  }
  listEl.innerHTML = entries.map((entry, i) => {
    const rank = entry.rank || i + 1;
    const scoreStr = Number(entry.score || 0).toLocaleString();
    const waveLabel = entry.waveGroup ? `G${entry.waveGroup}` : (entry.wave ? `W${entry.wave}` : '');
    const classes = ['leaderboard-entry'];
    if (entry.playerId && entry.playerId === myId) classes.push('is-you');
    else if (entry.playerId && rivalIds.has(entry.playerId)) classes.push('is-rival');
    const name = escapeLeaderboardText(entry.name || 'Player');
    return `<div class="${classes.join(' ')}"><span class="leaderboard-rank">${rank}.</span><span class="leaderboard-name">${name}</span><span class="leaderboard-score">${scoreStr}</span><span class="leaderboard-wave">${waveLabel}</span></div>`;
  }).join('');
}

function renderRivalStandings(listEl, players) {
  if (!players.length) {
    listEl.innerHTML = '<p style="color: #aaa; padding: 20px;">Add a friend code to compare today, this week, and campaign bests.</p>';
    return;
  }
  listEl.innerHTML = players.map((player) => {
    const name = escapeLeaderboardText(player.name || 'Player');
    const code = escapeLeaderboardText(player.friendCode || '');
    return `<div class="leaderboard-rival-card">
      <div class="leaderboard-rival-head">
        <strong>${name}</strong>
        <span>${code}</span>
        <button type="button" class="leaderboard-text-btn" data-remove-rival="${escapeLeaderboardText(player.playerId)}">Remove</button>
      </div>
      <div class="leaderboard-rival-scores">
        <span>Today ${formatStanding(player.daily, '—')}</span>
        <span>Week ${formatStanding(player.weekly, '—')}</span>
        <span>Campaign ${formatStanding(player.alltime, '—')}</span>
      </div>
    </div>`;
  }).join('');
}

function paintLeaderboardChrome(board) {
  const playBtn = document.getElementById('leaderboardPlayBtn');
  const rivalTools = document.getElementById('leaderboardRivalTools');
  const canPlay = board === 'daily' || board === 'weekly';
  if (playBtn) {
    playBtn.hidden = !canPlay;
    if (board === 'weekly') {
      playBtn.textContent = 'Weekly Challenge';
    } else if (board === 'daily') {
      playBtn.textContent = 'Daily Challenge';
    }
  }
  if (rivalTools) rivalTools.hidden = board !== 'rivals';
  const standingEl = document.getElementById('leaderboardYou');
  if (standingEl) standingEl.hidden = board === 'rivals';
  const codeEl = document.getElementById('leaderboardFriendCode');
  if (codeEl) codeEl.textContent = getCachedFriendCode() || '…';
}

function describeYourStanding(board, you) {
  const code = getCachedFriendCode();
  const codeBit = code ? `Your code ${code}` : 'Your code …';
  const label = board === 'weekly' ? 'This week' : board === 'alltime' ? 'Campaign' : board === 'yesterday' ? 'Yesterday' : 'Today';
  if (!you) return `${codeBit} · ${label} not posted`;
  return `${codeBit} · ${label} ${formatStanding(you, 'not posted')}`;
}

async function openLeaderboardModal(options = {}) {
  const modal = document.getElementById('leaderboardModal');
  const listEl = document.getElementById('leaderboardList');
  const subtitleEl = document.getElementById('leaderboardSubtitle');
  const standingEl = document.getElementById('leaderboardYou');
  if (!modal || !listEl) return;

  const allowed = ['daily', 'yesterday', 'weekly', 'alltime', 'rivals'];
  const requested = options.board || leaderboardActiveBoard || 'daily';
  leaderboardActiveBoard = allowed.includes(requested) ? requested : 'daily';
  const board = leaderboardActiveBoard;

  document.querySelectorAll('.leaderboard-tab').forEach((btn) => {
    const isActive = btn.dataset.board === board;
    btn.classList.toggle('is-active', isActive);
    btn.classList.toggle('cta-yellow', isActive);
    btn.classList.remove('cta-red', 'cta-blue');
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
  paintLeaderboardChrome(board);

  if (board === 'alltime') {
    if (subtitleEl) subtitleEl.textContent = 'Best campaign score per player. Daily and weekly runs have their own boards.';
  } else if (board === 'weekly') {
    if (subtitleEl) subtitleEl.textContent = `This week (UTC ${getUtcWeekKey()}) · one shared seed`;
  } else if (board === 'rivals') {
    if (subtitleEl) subtitleEl.textContent = 'Compare friends across today, this week, and campaign.';
  } else {
    const dateKey = board === 'yesterday' ? yesterdayUtcDateKey() : getUtcDateKey();
    const label = board === 'yesterday' ? 'Yesterday' : 'Today';
    if (subtitleEl) subtitleEl.textContent = `${label} (UTC ${dateKey}) · one shared seed`;
  }
  if (standingEl) standingEl.textContent = describeYourStanding(board, null);

  listEl.innerHTML = '<p style="color: #aaa; padding: 20px;">Loading…</p>';
  const alreadyOpen = modal.classList.contains('active');
  openModalOverlay(modal, { skipEnterAnimation: alreadyOpen });

  const displayName = sanitizeDisplayName(gameState.meta?.displayName || '', 'Player');
  try {
    const registration = registerPlayer(displayName);
    if (board === 'rivals') {
      const [payload] = await Promise.all([fetchRivalStandings(), registration]);
      renderRivalStandings(listEl, payload.players || []);
      paintLeaderboardChrome(board);
      if (standingEl) standingEl.textContent = describeYourStanding(board, null);
      return;
    }
    const fetchBoard = board === 'alltime' ? 'alltime' : board === 'weekly' ? 'weekly' : 'daily';
    const dateKey = board === 'yesterday'
      ? yesterdayUtcDateKey()
      : board === 'weekly'
        ? getUtcWeekKey()
        : getUtcDateKey();
    const [payload] = await Promise.all([
      fetchLeaderboard(fetchBoard, fetchBoard === 'alltime' ? undefined : dateKey),
      registration,
    ]);
    const empty = board === 'alltime'
      ? 'No campaign scores yet. Finish a run to post one.'
      : board === 'weekly'
        ? 'No scores this week yet. Play the weekly challenge to post one.'
        : 'No scores for this day yet. Play the daily challenge to post one.';
    renderLeaderboardEntries(listEl, payload.entries || [], empty);
    paintLeaderboardChrome(board);
    if (standingEl) standingEl.textContent = describeYourStanding(board, payload.you);
    if (subtitleEl && board !== 'alltime' && board !== 'rivals') {
      const seed = board === 'weekly'
        ? weeklyRunSeed(payload.week || dateKey, CONFIG.CONTENT_VERSION)
        : dailyRunSeed(payload.date || dateKey, CONFIG.CONTENT_VERSION);
      const label = board === 'weekly' ? `This week (UTC ${payload.week || dateKey})` : `${board === 'yesterday' ? 'Yesterday' : 'Today'} (UTC ${payload.date || dateKey})`;
      subtitleEl.textContent = `${label} · seed ${seed}`;
      if (payload.seed != null && Number(payload.seed) !== seed) {
        subtitleEl.textContent += ' · server seed differs';
      }
    }
  } catch (err) {
    listEl.innerHTML = `<p style="color: #f88; padding: 20px;">Could not reach the leaderboard server. ${escapeLeaderboardText(err?.message || '')}</p>
      <p style="color: #aaa; padding: 0 20px 20px;">Deploy <code>api/leaderboard.php</code> and make <code>api/data</code> writable. This game uses the live board whenever it is not opened from spewnicorn.com.</p>`;
  }
}

async function submitRivalCode() {
  const input = document.getElementById('leaderboardRivalCode');
  const code = String(input?.value || '').trim();
  if (!code) return;
  try {
    const player = await lookupFriendCode(code);
    if (!player?.playerId) throw new Error('No player uses that code.');
    if (player.playerId === getOrCreatePlayerId()) throw new Error('That code is yours.');
    addRival(player);
    if (input) input.value = '';
    await openLeaderboardModal({ board: 'rivals', forceRefresh: true });
  } catch (err) {
    const listEl = document.getElementById('leaderboardList');
    if (listEl) {
      listEl.innerHTML = `<p style="color: #f88; padding: 20px;">${escapeLeaderboardText(err?.message || 'Could not add that code.')}</p>`;
    }
  }
}

async function refreshChallengeMenuStatus() {
  const el = document.getElementById('competeHubChallengeStatus');
  if (!el) return;
  try {
    const [daily, weekly] = await Promise.all([
      fetchLeaderboard('daily', getUtcDateKey()),
      fetchLeaderboard('weekly', getUtcWeekKey()),
    ]);
    const today = daily.you ? `Today ${formatStanding(daily.you, '')}` : 'Today not posted';
    const week = weekly.you ? `This week ${formatStanding(weekly.you, '')}` : 'This week not posted';
    el.hidden = false;
    el.textContent = `${today}  ·  ${week}`;
  } catch {
    el.hidden = true;
  }
}

function paintLeaderboardSubmitStatus() {
  const text = describeLeaderboardResult(gameState.leaderboardSubmitResult, gameState);
  document.querySelectorAll('.leaderboard-submit-status').forEach((el) => {
    el.textContent = text;
    el.hidden = !text;
  });
}

async function submitRunToLeaderboards() {
  const skipReason = getLeaderboardSubmitSkipReason(gameState);
  if (skipReason) {
    gameState.leaderboardSubmitResult = { ok: false, skipped: skipReason };
    paintLeaderboardSubmitStatus();
    console.warn('Leaderboard submit skipped:', skipReason);
    return gameState.leaderboardSubmitResult;
  }
  gameState.leaderboardSubmitResult = { pending: true };
  paintLeaderboardSubmitStatus();
  const name = sanitizeDisplayName(gameState.meta?.displayName || '', 'Player');
  const result = await submitRunScore(gameState, name);
  gameState.leaderboardSubmitResult = result;
  paintLeaderboardSubmitStatus();
  if (!result?.ok) {
    console.warn('Leaderboard submit failed:', result?.error || result?.skipped || result);
  }
  return result;
}

function closeLeaderboardModal() {
  const modal = document.getElementById('leaderboardModal');
  if (modal) closeModalOverlay(modal);
}

async function startChallengeFromMenu(mode) {
  const seeded = mode === 'weekly' ? 'weekly' : 'daily';
  const isActiveRun = !document.body.classList.contains('game-not-started') && !gameState.gameOver;
  if (isActiveRun) {
    const confirmed = await showConfirmModal({
      title: seeded === 'weekly' ? 'Start Weekly Challenge?' : 'Start Daily Challenge?',
      message: seeded === 'weekly'
        ? 'This abandons the current run and starts this week\'s shared challenge. Everyone plays the same maps. Your best score is kept.'
        : 'This abandons the current run and starts today\'s shared challenge. Everyone plays the same maps. Your best score is kept.',
      confirmText: seeded === 'weekly' ? 'Weekly Challenge' : 'Daily Challenge',
      cancelText: 'Cancel',
      confirmButtonClass: 'cta-yellow',
    });
    if (!confirmed) return;
  }
  if (window.AudioManager) window.AudioManager.playSFX('new_game');
  closeLeaderboardModal();
  closeSplashScreen();
  startNewGame({ mode: seeded });
}

/**
 * Start a new game (reset to default starting state)
 */
function startNewGame() {
  forceCloseItemReveal();
  const opts = arguments[0] || {};
  hideGameOverReturnButton();
  if (
    !gameState.gameOver &&
    !gameState.tutorialMode &&
    !opts.skipStoryAndEnterPlacement &&
    !opts.skipStoryAndEnterTutorial
  ) {
    const outcome = gameState.runStats?.data?.campaignVictory ? 'victory' : 'abandon';
    void submitBetaTelemetry(gameState, outcome);
    if (outcome === 'victory') {
      const group = Math.max(
        1,
        Math.floor(Number(gameState.waveSystem?.currentWaveGroup ?? gameState.wave?.currentGroup)) || 1
      );
      appendRunToHistory(gameState.runStats, {
        outcome: 'victory',
        finalScore: gameState.player?.score ?? 0,
        finalWave: gameState.wave?.number,
        finalWaveGroup: group,
      });
    }
  }

  if (window.AudioManager) {
    window.AudioManager.pauseAmbient();
    window.AudioManager.setPauseLoop('ambient_loop');
    window.AudioManager.stopMusic();
  }

  // Pause game
  if (window.gameLoop) {
    window.gameLoop.pause();
  }
  gameState.isPaused = true;
  gameState.pausedByPlayer = false;
  gameState.loadedWithActiveWave = false;

  // Reset game state
  gameState.gameOver = false;
  sessionManualSaveSlot = null;
  sessionLoadedFromSlot = undefined;
  gameState.isUpgradeSelectionMode = false;
  gameState.isBundleReceiptMode = false;
  forceCloseDungeonRewardOverlay(gameState);
  document.body.classList.remove('upgrade-selection-mode');
  gameState.isTowerSellbackMode = false;
  document.body.classList.remove('tower-sellback-selection-mode');
  setRepairSelectionMode(false);
  setPartsRecycleMode(false);
  gameState.destroyedTowersThisWave = 0;
  gameState.totalFiresExtinguished = 0; // Reset fires extinguished counter
  gameState.runStats?.beginNewRun?.();
  cancelMomentReel(gameState);
  resetRunMoments(gameState);
  gameState.survivalHeroSystem?.destroy?.();
  gameState.selectedTowerId = null;
  gameState.placementPreview = null;
  gameState.tickCount = 0;
  gameState.scenarioUnlockedItems = null;
  startMetaProgressionRunSnapshot(gameState);

  const challengeMode = opts.mode === 'weekly' ? 'weekly' : opts.mode === 'daily' ? 'daily' : 'campaign';
  const allowUrlSeed = challengeMode === 'campaign' || CONFIG.DEBUG_MODE;
  const urlSeed = allowUrlSeed && typeof location !== 'undefined'
    ? parseSeedParam(new URLSearchParams(location.search).get('seed'))
    : null;
  initRunRng(gameState, {
    mode: challengeMode,
    runSeed: urlSeed,
    contentVersion: CONFIG.CONTENT_VERSION,
    waveNumber: 1,
  });
  if (challengeMode !== 'campaign' && !CONFIG.DEBUG_MODE) {
    applyStandardChallengeRules(gameState);
  }
  syncChallengeModeClass(gameState);
  
  // Re-enable pause button
  let pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) {
    pauseBtn.disabled = false;
    pauseBtn.style.opacity = '1';
    pauseBtn.style.cursor = 'var(--cursor-default)';
  }
  
  // Re-enable start wave button if it exists
  let startWaveBtn = document.getElementById('startWaveBtn');
  if (startWaveBtn) {
    startWaveBtn.disabled = false;
    startWaveBtn.style.opacity = '1';
    startWaveBtn.style.cursor = 'var(--cursor-default)';
  }
  let backToPlacementBtn = document.getElementById('backToPlacementModalBtn');
  if (backToPlacementBtn) {
    backToPlacementBtn.disabled = false;
    backToPlacementBtn.style.opacity = '1';
    backToPlacementBtn.style.cursor = 'var(--cursor-default)';
  }

  // Reset player state to defaults
  gameState.player.xp = 0;
  gameState.player.level = 1;
  gameState.player.score = 0;
  gameState.player.currency = CONFIG.DEBUG_MODE ? 99999 : CONFIG.STARTING_CURRENCY;
  gameState.player.upgradePlans = CONFIG.STARTING_UPGRADE_PLANS;
  gameState.player.specialtyPlans = CONFIG.STARTING_SPECIALTY_PLANS;
  gameState.player.superchargers = CONFIG.STARTING_SUPERCHARGERS;
  gameState.player.towerSupercharges = {};
  gameState.player.specialties = { time: 0, power: 0, money: 0, health: 0 };
  gameState.player.accoladeTierRewards = null;
  gameState.player.specialtyTimeMilestonePowerUps = null;
  gameState.player.specialtyPowerMilestonePowerUps = null;
  ensureSpecialtyMilestoneRewards(gameState);
  gameState.player.movementTokens = 0;
  gameState.player.movementTokensPurchased = 0;
  gameState.player.partsVouchersPurchased = 0;
  gameState.player.upgradePlansPurchased = 0;
  gameState.player.townHealthUpgradesPurchased = 0;
  gameState.player.treeJuice = 0;
  gameState.player.timepiece = 0;
  gameState.player.towerRepairsPurchased = 0;
  gameState.player.towerSellbacksPurchased = 0;
  gameState.player.shieldPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  gameState.player.suppressionBombPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  gameState.player.empPurchases = 0;
  gameState.player.hexelixirPurchases = 0;
  gameState.player.timepiecePurchases = 0;
  gameState.player.runShopPricePasses = [];
  gameState.player.upgradePlanPriceLocked = null;
  gameState.player.townUpgradePriceLocked = null;
  gameState.player.towerRepairPriceLocked = null;
  gameState.player.shieldPriceLockedByLevel = null;
  gameState.player.suppressionBombPriceLockedByLevel = null;
  gameState.player.shieldBundlePriceLocked = null;
  gameState.player.suppressionBundlePriceLocked = null;
  gameState.player.powerUpPriceLockedById = null;
  gameState.player.powerUpPriceLockCountById = null;
  gameState.player.towerPurchasesByType = {};
  gameState.player.towerPriceLockedByType = null;
  gameState.player.powerUpsPurchased = {};
  gameState.player.towerSellbacks = 0;
  gameState.player.towerRepairs = 0;
  gameState.player.partsVouchers = 0;
  gameState.player.tokenVouchers = 0;
  gameState.player.inventory = {
    purchasedTowers: createStartingJetTowers(),
    purchasedSuppressionBombs: [],
    purchasedEmps: [],
    purchasedHexelixirs: [],
    purchasedShields: [],
    storedTowers: [],
    collectedArtifactIds: [],
    seenCollectedArtifactIds: [],
    loanedArtifactIds: [],
    artifactTraderWants: null,
    artifactTraderWantsRevealed: false,
    artifactTraderAcknowledgedIds: [],
    artifactTraderCompletedTrades: [],
    sixagons: 0,
    hexalonSamples: 0,
  };
  gameState.player.powerUps = {};
  gameState.player.seenShopItems = new Set();
  gameState.player.newlyUnlockedItems = new Set();
  gameState.player.announcedUnlocks = new Set();
  gameState.player.itemRevealsSeen = new Set();
  gameState.isMovementTokenMode = false;
  gameState.movementTokenOrigins = null;
  gameState.movementTokenStoredTowerIds = [];
  gameState.movementTokenIdRemap = null;
  gameState.movementTokenAvailableAtStart = 0;
  if (typeof document !== 'undefined') {
    document.body.classList.remove('movement-token-mode');
  }
  window.hideMovementInstructions?.();
  
  // Reset town
  gameState.townLevel = 1;
  
  // Set town health to default
  if (gameState.gridSystem) {
    gameState.gridSystem.setTownHealth(CONFIG.TOWN_HEALTH_BASE);
  }
  
  // Reset wave state to defaults
  gameState.wave.number = 1;
  gameState.wave.timeRemaining = CONFIG.WAVE_DURATION;
  gameState.wave.untimedSurvival = false;
  gameState.wave.survivalElapsed = 0;
  gameState.wave.isActive = false;
  gameState.wave.isPlacementPhase = true;
  gameState.wave.isScenario = false;
  gameState.wave.scenarioNumber = null;
  gameState.wave.scenarioName = null;
  gameState.wave.forceDungeonEmpty = false;
  gameState.wave.pendingGroupRewards = null;
  gameState.wave.lastStarResult = null;
  gameState.wave.dungeonsFloodedThisGroup = 0;
  gameState.dungeonEmptyChanceReductionByLevel = {};
  gameState.groupFeatStreaks = emptyGroupFeatStreaks();
  gameState.groupFeatAwardCounts = emptyGroupFeatStreaks();
  gameState.groupFeatAwardEarnedTotal = emptyGroupFeatStreaks();
  gameState.groupFeatStreakPeaks = emptyGroupFeatStreaks();
  gameState.groupFeatStreakLog = emptyGroupFeatStreakLog();
  gameState.wave.townBonusAward = 0;
  gameState.wave.townNoSpreadBonusAward = 0;
  gameState.wave.perfectBonusAward = 0;
  gameState.wave.vortexPersonalBestBonusAward = 0;
  gameState.wave.currentGroup = 1;
  gameState.wave.waveInGroup = 1;

  if (gameState.waveSystem) {
    gameState.waveSystem.currentWaveGroup = 1;
    gameState.waveSystem.waveInGroup = 1;
    gameState.waveSystem.pendingGroupTransition = null;
    gameState.waveSystem.introducedFireTypes = new Set();
    gameState.waveSystem.introducedBoosters = new Set();
    gameState.waveSystem.introducedDigSites = new Set();
    gameState.waveSystem.introducedMysteryItems = new Set();
    gameState.waveSystem.introducedPlacementModalMapCategories = new Set();
    gameState.waveSystem.introducedDungeonLevels = new Set();
  gameState.waveSystem.introducedVortexLevels = new Set();
  gameState.waveSystem.introducedFastVortexLevels = new Set();
  }

  // Clear all systems
  if (gameState.gridSystem) {
    gameState.gridSystem.reset();
  }
  
  if (gameState.fireSystem) {
    gameState.fireSystem.clearAllFires();
  }
  
  if (gameState.towerSystem) {
    gameState.towerSystem.clearAllTowers();
  }
  
  if (gameState.suppressionBombSystem) {
    gameState.suppressionBombSystem.clearAllSuppressionBombs();
    gameState.empSystem?.clearAllEmps?.();
    gameState.hexelixirSystem?.clearAllHexelixirs?.();
  }
  if (gameState.sixagonSystem) {
    gameState.sixagonSystem.clearAll();
  }
  
  if (gameState.waterTankSystem) {
    gameState.waterTankSystem.clearAllWaterTanks();
  }
  
  if (gameState.tempPowerUpItemSystem) {
    gameState.tempPowerUpItemSystem.clearAllItems();
  }
  
  if (gameState.mysteryItemSystem) {
    gameState.mysteryItemSystem.clearAllItems();
  }
  
  if (gameState.currencyItemSystem) {
    gameState.currencyItemSystem.clearAllItems();
  }

  if (gameState.burningVaultSystem) {
    gameState.burningVaultSystem.clearAllItems();
  }

  if (gameState.dungeonEntranceSystem) {
    forceCloseDungeonRewardOverlay(gameState);
    gameState.dungeonEntranceSystem.clearAllItems();
  }

  if (gameState.vortexSystem) {
    gameState.vortexSystem.clearAllItems();
  }

  if (gameState.artifactSystem) {
    gameState.artifactSystem.clearAllItems();
  }
  gameState.hexalonSampleSystem?.resetRun?.();
  
  if (gameState.digSiteSystem) {
    gameState.digSiteSystem.clearAllDigSites();
  }
  
  // Clear temporary power-ups
  if (gameState.player.tempPowerUps) {
    gameState.player.tempPowerUps = [];
  }
  
  // Generate paths for wave 1
  if (gameState.pathSystem) {
    gameState.pathSystem.generatePaths(1);
  }
  
  // Generate fire spawners for wave group 1
  if (gameState.fireSpawnerSystem) {
    gameState.fireSpawnerSystem.generateSpawners(1);
  }
  
  // Generate dig sites for wave group 1 (after paths and spawners)
  if (gameState.digSiteSystem) {
    gameState.digSiteSystem.generateDigSites(1);
  }
  
  // Initialize fire system with wave group 1
  if (gameState.fireSystem) {
    gameState.fireSystem.setWaveGroup(1);
  }
  
  // Initialize debug starting towers if configured
  initializeDebugStartingTowers();
  
  // Water tanks now spawn on a timed basis during waves (like temp power-ups)
  // No need to spawn them here anymore
  
  // Mark starting unlocked items as seen
  markAllUnlockedItemsAsSeen();
  
  // Update UI
  if (window.updateUI) {
    window.updateUI();
  }
  
  if (window.updateInventory) {
    window.updateInventory();
  }
  
  if (window.updatePowerUpPanel) {
    window.updatePowerUpPanel();
  }
  
  if (window.updateTempPowerUpPanel) {
    window.updateTempPowerUpPanel();
  }
  
  if (window.updateBottomEdgePowerUps) {
    window.updateBottomEdgePowerUps();
  }
  
  if (window.updateShop) {
    window.updateShop();
  }
  
  // Reset tutorial mode when starting fresh
  gameState.tutorialMode = false;
  document.body.classList.remove('tutorial-mode');
  const tutorialButtonsContainer = document.getElementById('tutorialButtonsContainer');
  if (tutorialButtonsContainer) tutorialButtonsContainer.style.display = 'none';
  
  if (opts.skipStoryAndEnterTutorial) {
    document.body.classList.remove('game-not-started');
    void enterTutorialMode();
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) pauseBtn.style.display = 'none';
  } else if (opts.skipStoryAndEnterPlacement) {
    document.body.classList.remove('game-not-started');
    if (gameState.waveSystem) gameState.waveSystem.startPlacementPhase();
    if (window.updateUI) window.updateUI();
    if (window.updateInventory) window.updateInventory();
    if (window.updateShop) window.updateShop();
    if (window.updatePowerUpPanel) window.updatePowerUpPanel();
    if (window.updateTempPowerUpPanel) window.updateTempPowerUpPanel();
    centerMapOnScreen();
  } else if (opts.openMainMenuOnly) {
    document.body.classList.add('game-not-started');
    const storyScreenModal = document.getElementById('storyScreenModal');
    if (storyScreenModal) closeModalOverlay(storyScreenModal, { skipAnimation: true });
  } else {
    openStoryScreen();
  }
}

/**
 * Tutorial storage helpers
 */
function getHasPlayedBefore() {
  return localStorage.getItem(TUTORIAL_STORAGE_KEYS.HAS_PLAYED_BEFORE) === 'true';
}
function setHasPlayedBefore() {
  localStorage.setItem(TUTORIAL_STORAGE_KEYS.HAS_PLAYED_BEFORE, 'true');
}
function getShowTutorialPreference() {
  const val = localStorage.getItem(TUTORIAL_STORAGE_KEYS.SHOW_TUTORIAL);
  return val === null ? true : val === 'true';
}
function setShowTutorialPreference(show) {
  localStorage.setItem(TUTORIAL_STORAGE_KEYS.SHOW_TUTORIAL, String(show));
}
function migrateTutorialStepLayout() {
  const storedVersion = parseInt(sessionStorage.getItem(TUTORIAL_STORAGE_KEYS.LAYOUT_VERSION) || '0', 10);
  if (storedVersion >= TUTORIAL_STEP_LAYOUT_VERSION) return;
  const raw = sessionStorage.getItem(TUTORIAL_STORAGE_KEYS.PROGRESS);
  let progress = raw === null ? 0 : Math.max(0, parseInt(raw, 10) || 0);
  // Layout v2 removed the Power-ups detour that used to occupy index 21.
  if (storedVersion < 2 && progress >= 21) progress -= 1;
  // Layout v3 inserts the rain-tower upgrade lesson at index 35.
  // Index 35 itself becomes that new shop step, so only later progress moves.
  if (storedVersion < 3 && progress >= 36) progress += 10;
  // Layout v4 inserts the suppression-bomb lesson at index 46.
  // Index 46 itself becomes that lesson, so only progress past the old finish moves.
  if (storedVersion < 4 && progress >= 47) progress += 9;
  // Layout v5 inserts the water-pressure lesson at index 55.
  // Index 55 itself becomes that lesson, so only progress past the old finish moves.
  if (storedVersion < 5 && progress >= 56) progress += 5;
  // Layout v6 inserts a pause prompt after the bomb blast, at index 55.
  // Anyone already on the old shop step or later keeps their place.
  if (storedVersion < 6 && progress >= 55) progress += 1;
  // Layout v7 replaces the rain-tower grove lesson (old indices 29–45) with the
  // movement-token lesson. Players still in that lesson restart it. Everyone
  // past it shifts by the five extra steps.
  if (storedVersion < 7) {
    if (progress >= 46) progress += 5;
    else if (progress >= 29) progress = 29;
  }
  // Layout v8 inserts the shield-lightning beat immediately before the grove strike.
  if (storedVersion < 8 && progress >= 28) progress += 1;
  if (raw !== null) {
    sessionStorage.setItem(TUTORIAL_STORAGE_KEYS.PROGRESS, String(progress));
  }
  sessionStorage.setItem(TUTORIAL_STORAGE_KEYS.LAYOUT_VERSION, String(TUTORIAL_STEP_LAYOUT_VERSION));
}

/** Axial hex under a canvas client point, or null when the event is not on the map. */
function tutorialCanvasHexAt(clientX, clientY) {
  const canvas = document.getElementById('gameCanvas');
  const renderer = gameState.renderer;
  if (!canvas || !renderer) return null;
  const rect = canvas.getBoundingClientRect();
  const mouseX = clientX - rect.left;
  const mouseY = clientY - rect.top;
  const worldPos = renderer.screenToWorld
    ? renderer.screenToWorld(mouseX, mouseY)
    : { x: mouseX - (renderer.offsetX || 0), y: mouseY - (renderer.offsetY || 0) };
  return pixelToAxial(worldPos.x, worldPos.y);
}
function getTutorialProgress() {
  migrateTutorialStepLayout();
  const val = sessionStorage.getItem(TUTORIAL_STORAGE_KEYS.PROGRESS);
  return val === null ? 0 : Math.max(0, parseInt(val, 10) || 0);
}
function hasCompletedTutorial() {
  try {
    return localStorage.getItem(TUTORIAL_STORAGE_KEYS.COMPLETED_PREFIX + getOrCreatePlayerId()) === 'true';
  } catch {
    return false;
  }
}
function setTutorialCompleted() {
  try {
    localStorage.setItem(TUTORIAL_STORAGE_KEYS.COMPLETED_PREFIX + getOrCreatePlayerId(), 'true');
  } catch {
    // Completion is a prompt hint; a full disk should not block leaving the tutorial.
  }
  updateStoryTutorialFlourish();
}
function setTutorialProgress(step) {
  sessionStorage.setItem(TUTORIAL_STORAGE_KEYS.PROGRESS, String(Math.max(0, step)));
}

/** Called from inputHandler when a tower is placed - advance step 6 if placed on tutorial hex; step 9 part 2: show rotate instruction */
function checkTutorialPlacementAdvance(q, r) {
  if (getTutorialProgress() === 5 && q === TUTORIAL_TOWER_PLACEMENT_HEX.q && r === TUTORIAL_TOWER_PLACEMENT_HEX.r) {
    gameState.tutorialJustAdvancedFromCanvas = true;
    tutorialStep7HasRotated = false; // Reset for step 7
    setTutorialProgress(6);
    saveTutorialState(gameState);
    requestAnimationFrame(() => updateTutorialArrow());
    return;
  }
  // Step 9: tower placed at initial hex - advance to step 10 (move)
  if (getTutorialProgress() === 8 && q === TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX.q && r === TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX.r) {
    gameState.tutorialJustAdvancedFromCanvas = true;
    setTutorialProgress(9);
    saveTutorialState(gameState);
    requestAnimationFrame(() => updateTutorialArrow());
    return;
  }
}

/** Called from inputHandler when a suppression bomb is placed on the scripted hex. */
function checkTutorialBombPlacementAdvance(q, r) {
  const progress = getTutorialProgress();
  if (progress !== 58 && progress !== 59) return;
  if (q !== TUTORIAL_BOMB_PLACEMENT_HEX.q || r !== TUTORIAL_BOMB_PLACEMENT_HEX.r) return;
  gameState.tutorialJustAdvancedFromCanvas = true;
  setTutorialProgress(60);
  saveTutorialState(gameState);
  requestAnimationFrame(() => updateTutorialArrow());
}

/** Keep the bomb hex and the gift from catching fire before the player places the bomb. */
function protectTutorialBombLessonHexes() {
  const keepClear = [TUTORIAL_BOMB_PLACEMENT_HEX, TUTORIAL_BOMB_GIFT_HEX];
  for (const h of keepClear) {
    const hex = gameState.gridSystem?.getHex(h.q, h.r);
    if (hex?.isBurning && gameState.fireSystem) {
      gameState.fireSystem.extinguishHex(h.q, h.r, 9999);
    }
  }
}

function spawnTutorialBombGift() {
  const gift = TUTORIAL_BOMB_GIFT_HEX;
  const hex = gameState.gridSystem?.getHex(gift.q, gift.r);
  if (!hex || hex.isBurning || hex.hasMysteryItem) return;
  const spawnedId = gameState.mysteryItemSystem?.spawnMysteryItem(gift.q, gift.r, 'mystery_common');
  if (spawnedId && window.AudioManager) {
    window.AudioManager.playSFX('mystery_box_spawns');
  }
}

/**
 * Step 47: scroll to the upper left, then lightning-strike a fixed scatter of fires
 * and drop a common Gift of the Grove among them. The pause arrow appears after that.
 */
function beginTutorialBombCluster() {
  if (gameState.tutorialBombClusterStarted) return;
  gameState.tutorialBombClusterStarted = true;
  gameState.tutorialBombClusterReady = false;
  const mapScroll = gameState.inputHandler?.getMapScrollSystem?.();
  if (mapScroll) {
    mapScroll.scrollToShowHex(
      TUTORIAL_BOMB_CLUSTER_CENTER.q,
      TUTORIAL_BOMB_CLUSTER_CENTER.r,
      { horizontal: 'center', vertical: 'center', animated: true, duration: 900 }
    );
  }
  const start = 950;
  TUTORIAL_BOMB_FIRE_HEXES.forEach((h, i) => {
    setTimeout(() => {
      if (!gameState.tutorialMode || getTutorialProgress() !== 52) return;
      const hex = gameState.gridSystem?.getHex(h.q, h.r);
      if (!hex || hex.isBurning || hex.hasFireSpawner) return;
      gameState.fireSystem?.igniteHex(h.q, h.r, CONFIG.FIRE_TYPE_CINDER, true);
    }, start + i * 320);
  });
  setTimeout(() => {
    if (!gameState.tutorialMode || getTutorialProgress() !== 52) return;
    protectTutorialBombLessonHexes();
    spawnTutorialBombGift();
    gameState.tutorialBombClusterReady = true;
    requestAnimationFrame(() => updateTutorialArrow());
  }, start + TUTORIAL_BOMB_FIRE_HEXES.length * 320 + 280);
}

/** If the lesson is resumed after the cinematic, put the patch back without replaying the scroll wait. */
function ensureTutorialBombClusterPresent() {
  if (gameState.tutorialBombClusterEnsured || gameState.tutorialBombClusterStarted) return;
  gameState.tutorialBombClusterEnsured = true;
  gameState.tutorialBombClusterStarted = true;
  gameState.tutorialBombClusterReady = true;
  if (gameState.fireSystem && gameState.gridSystem) {
    for (const h of TUTORIAL_BOMB_FIRE_HEXES) {
      const hex = gameState.gridSystem.getHex(h.q, h.r);
      if (!hex || hex.isBurning || hex.hasFireSpawner) continue;
      gameState.fireSystem.igniteHex(h.q, h.r, CONFIG.FIRE_TYPE_CINDER, true);
    }
  }
  protectTutorialBombLessonHexes();
  spawnTutorialBombGift();
  const mapScroll = gameState.inputHandler?.getMapScrollSystem?.();
  if (mapScroll) {
    mapScroll.scrollToShowHex(
      TUTORIAL_BOMB_CLUSTER_CENTER.q,
      TUTORIAL_BOMB_CLUSTER_CENTER.r,
      { horizontal: 'center', vertical: 'center', animated: true, duration: 600 }
    );
  }
}

/**
 * After the water tank demo: bolt the shielded path tower, chip its shield, and
 * show the shield explanation. Next continues into the grove lightning.
 */
function beginTutorialShieldStrikeSequence() {
  const waterTankBubble = document.getElementById('tutorialWaterTankBubble');
  if (waterTankBubble) waterTankBubble.style.display = 'none';
  gameState.tutorialStep28ResumeClicked = false;

  const hex = TUTORIAL_STEP9_PLACEMENT_HEX;
  const mapScroll = gameState.inputHandler?.getMapScrollSystem?.();
  if (mapScroll) {
    mapScroll.scrollToShowHex(hex.q, hex.r, {
      horizontal: 'center',
      vertical: 'center',
      animated: true,
    });
  }
  gameState.fireSystem?.playStrikeVisual?.(hex.q, hex.r, CONFIG.FIRE_TYPE_CINDER);
  const tower = gameState.towerSystem?.getTowerAt(hex.q, hex.r);
  if (tower?.shield?.health > 1) {
    const hit = Math.min(12, tower.shield.health - 1);
    gameState.towerSystem.applyExternalDamage(tower.id, hit);
  }

  setTutorialProgress(28);
  saveTutorialState(gameState);
  requestAnimationFrame(() => updateTutorialArrow());
}

/**
 * After the shield beat: clear other fires, ignite path east of grove (lightning),
 * then script "spread" into the grove 1s later. Advances to the grove pause step.
 */
function beginTutorialGroveFireSequence() {
  gameState.tutorialStep28ResumeClicked = false;
  gameState.tutorialStep36ResumeClicked = false;
  const waterTankBubble = document.getElementById('tutorialWaterTankBubble');
  if (waterTankBubble) waterTankBubble.style.display = 'none';

  // Only the scripted path + grove fires should remain for this beat
  if (gameState.fireSystem && gameState.gridSystem) {
    gameState.fireSystem.clearAllFires();
    gameState.fireSystem.igniteHex(
      TUTORIAL_GROVE_PATH_FIRE_HEX.q,
      TUTORIAL_GROVE_PATH_FIRE_HEX.r,
      CONFIG.FIRE_TYPE_CINDER,
      true // lightning spawn FX
    );
    setTimeout(() => {
      // Ignite even if the player already paused — they still need the grove fire for the rain beat
      if (!gameState.tutorialMode || getTutorialProgress() !== 29) return;
      gameState.fireSystem?.igniteHex(
        TUTORIAL_GROVE_FIRE_HEX.q,
        TUTORIAL_GROVE_FIRE_HEX.r,
        CONFIG.FIRE_TYPE_CINDER,
        false // spread (no lightning)
      );
    }, 1000);
  }

  const mapScroll = gameState.inputHandler?.getMapScrollSystem?.();
  if (mapScroll) {
    mapScroll.scrollToShowHex(TUTORIAL_GROVE_HEX.q, TUTORIAL_GROVE_HEX.r, {
      horizontal: 'center',
      vertical: 'center',
      animated: true,
    });
  }

  setTutorialProgress(29);
  saveTutorialState(gameState);
  requestAnimationFrame(() => updateTutorialArrow());
}

/** Called from inputHandler when a tower is moved - step 10: moved to (7,0) advances to step 11 (rotate) */
function checkTutorialTowerMoveAdvance(fromQ, fromR, toQ, toR) {
  const progress = getTutorialProgress();
  if (progress === 9) {
    if (fromQ !== TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX.q || fromR !== TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX.r) return;
    if (toQ !== TUTORIAL_STEP9_MOVE_TO_HEX.q || toR !== TUTORIAL_STEP9_MOVE_TO_HEX.r) return;
    gameState.tutorialJustAdvancedFromCanvas = true;
    setTutorialProgress(10);
    saveTutorialState(gameState);
    requestAnimationFrame(() => updateTutorialArrow());
    return;
  }
  // Drop the jet on the leftmost grove hex, then confirm the token spend.
  if (progress === 38) {
    if (fromQ !== TUTORIAL_TOWER_PLACEMENT_HEX.q || fromR !== TUTORIAL_TOWER_PLACEMENT_HEX.r) return;
    if (toQ !== TUTORIAL_GROVE_LEFT_HEX.q || toR !== TUTORIAL_GROVE_LEFT_HEX.r) return;
    gameState.tutorialJustAdvancedFromCanvas = true;
    setTutorialProgress(39);
    saveTutorialState(gameState);
    requestAnimationFrame(() => updateTutorialArrow());
  }
}

/** Called from inputHandler when a tower is rotated - advance step 8 when tower at placement hex faces SW toward burning hex */
const TUTORIAL_TOWER_DIRECTION_TOWARD_FIRE = 4; // SW: from (-6,6) to (-7,7) burning hex
function checkTutorialRotationAdvance(towerId) {
  const progress = getTutorialProgress();
  const tower = gameState.towerSystem?.getTower(towerId);
  if (!tower) return;

  // Step 7: first tower at placement hex faces SW toward burning hex
  if (progress === 6) {
    if (tower.q !== TUTORIAL_TOWER_PLACEMENT_HEX.q || tower.r !== TUTORIAL_TOWER_PLACEMENT_HEX.r) return;
    tutorialStep7HasRotated = true;
    if (tower.direction === TUTORIAL_TOWER_DIRECTION_TOWARD_FIRE) {
      gameState.tutorialJustAdvancedFromCanvas = true;
      setTutorialProgress(7);
      saveTutorialState(gameState);
      requestAnimationFrame(() => updateTutorialArrow());
    }
    return;
  }

  // Step 11: second tower at (7,0) faces NE toward fire spawner
  if (progress === 10) {
    if (tower.q !== TUTORIAL_STEP9_PLACEMENT_HEX.q || tower.r !== TUTORIAL_STEP9_PLACEMENT_HEX.r) return;
    if (tower.direction === TUTORIAL_STEP9_DIRECTION_TOWARD_SPAWNER) {
      gameState.tutorialJustAdvancedFromCanvas = true;
      setTutorialProgress(11);
      saveTutorialState(gameState);
      requestAnimationFrame(() => updateTutorialArrow());
    }
    return;
  }

  // Step 16: tower at (7,0) faces E along the path
  if (progress === 15) {
    if (tower.q !== TUTORIAL_STEP9_PLACEMENT_HEX.q || tower.r !== TUTORIAL_STEP9_PLACEMENT_HEX.r) return;
    if (tower.direction === TUTORIAL_STEP13_DIRECTION_ALONG_PATH) {
      gameState.tutorialJustAdvancedFromCanvas = true;
      setTutorialProgress(16);
      saveTutorialState(gameState);
      requestAnimationFrame(() => updateTutorialArrow());
    }
    return;
  }

  // Grove lesson: jet on the leftmost grove hex faces east toward the burning hex
  if (progress === 40) {
    if (tower.q !== TUTORIAL_GROVE_LEFT_HEX.q || tower.r !== TUTORIAL_GROVE_LEFT_HEX.r) return;
    if (tower.type !== 'jet') return;
    if (tower.direction === TUTORIAL_GROVE_JET_DIRECTION) {
      gameState.tutorialJustAdvancedFromCanvas = true;
      setTutorialProgress(41);
      saveTutorialState(gameState);
      requestAnimationFrame(() => updateTutorialArrow());
    }
    return;
  }

  // Step 27 (index 26): tower faces NE toward water tank — advance to step 28 (Resume), pause game
  if (progress === 26) {
    if (tower.q !== TUTORIAL_STEP9_PLACEMENT_HEX.q || tower.r !== TUTORIAL_STEP9_PLACEMENT_HEX.r) return;
    if (tower.direction === TUTORIAL_STEP26_DIRECTION_TOWARD_WATER_TANK) {
      gameState.tutorialJustAdvancedFromCanvas = true;
      if (window.gameLoop && !window.gameLoop.isPaused) {
        window.gameLoop.pause();
      }
      if (window.syncPauseButton) window.syncPauseButton();
      setTutorialProgress(27);
      saveTutorialState(gameState);
      requestAnimationFrame(() => updateTutorialArrow());
    }
  }
}

/**
 * "Click shield in inventory" tutorial step: inventory uses mousedown + preventDefault on shield cards,
 * so the click event often never fires and handleTutorialInputBlock never advanced. Advance when selection succeeds.
 */
function advanceTutorialAfterInventoryShieldSelect() {
  if (!gameState.tutorialMode) return;
  if (getTutorialProgress() !== 24) return;
  setTutorialProgress(25);
  saveTutorialState(gameState);
  requestAnimationFrame(() => updateTutorialArrow());
}

/** Called from inputHandler when shield is applied to tower — advance index 25 (apply) → 26 (water tank) */
function checkTutorialShieldApplyAdvance() {
  if (!gameState.tutorialMode) return;
  const progress = getTutorialProgress();
  if (progress === 25) {
    gameState.tutorialJustAdvancedFromCanvas = true;
    gameState.tutorialShieldApplyOnlyPathTower = false;
    gameState.tutorialShieldApplyPathTowerHex = null;
    setTutorialProgress(26);
    saveTutorialState(gameState);
    requestAnimationFrame(() => updateTutorialArrow());
  }
}

/** Sidebar width when open - used to position exit tutorial button */
const SIDEBAR_WIDTH_OPEN = 350;
/** When sidebar is open, shift button 50px to the right (toward sidebar) for better positioning */
const EXIT_TUTORIAL_SIDEBAR_OPEN_SHIFT = 50;

/**
 * Center the map on screen and reset scroll state (call when exiting tutorial or starting fresh)
 */
function centerMapOnScreen() {
  const canvas = document.getElementById('gameCanvas');
  const renderer = gameState.renderer;
  if (!canvas || !renderer) return;
  const cssWidth = renderer.canvasCssWidth ?? canvas.clientWidth ?? canvas.width;
  const cssHeight = renderer.canvasCssHeight ?? canvas.clientHeight ?? canvas.height;
  renderer.offsetX = cssWidth / 2;
  renderer.offsetY = cssHeight / 2;
  const mapScrollSystem = gameState.inputHandler?.getMapScrollSystem?.();
  if (mapScrollSystem) {
    mapScrollSystem.updateMapBounds();
    mapScrollSystem.reset();
  }
}

/**
 * Update tutorial buttons container position based on sidebar open/closed state
 */
function updateTutorialButtonsPosition() {
  const container = document.getElementById('tutorialButtonsContainer');
  if (!container || container.style.display === 'none') return;
  const sidePanel = document.getElementById('sidePanel');
  const isSidebarOpen = sidePanel && !sidePanel.classList.contains('collapsed');
  const baseRight = 24;
  const rightWhenOpen = SIDEBAR_WIDTH_OPEN + baseRight - EXIT_TUTORIAL_SIDEBAR_OPEN_SHIFT;
  container.style.right = isSidebarOpen ? `${rightWhenOpen}px` : `${baseRight}px`;
}

/**
 * Reset game state to brand new game (for tutorial mode)
 */
/** The tutorial enters placement without startPlacementPhase, so arm the map-load entrance itself. */
function armTutorialMapEntrance() {
  if (gameState.wave?.isActive) return;
  gameState.renderer?.hideMapUntilReveal?.();
  gameState.renderer?.armMapPathIntro?.();
}

function resetGameStateForTutorial() {
  forceCloseItemReveal();
  resetMapPresentationUiWaits(gameState);
  hideGameOverReturnButton();

  gameState.gameOver = false;
  gameState.pausedByPlayer = false;
  gameState.loadedWithActiveWave = false;
  gameState.isUpgradeSelectionMode = false;
  gameState.isBundleReceiptMode = false;
  forceCloseDungeonRewardOverlay(gameState);
  document.body.classList.remove('upgrade-selection-mode');
  gameState.isTowerSellbackMode = false;
  document.body.classList.remove('tower-sellback-selection-mode');
  gameState.destroyedTowersThisWave = 0;
  gameState.totalFiresExtinguished = 0;
  gameState.selectedTowerId = null;
  gameState.placementPreview = null;
  gameState.tickCount = 0;
  gameState.scenarioUnlockedItems = TUTORIAL_CONFIG.unlockedItems || null;
  startMetaProgressionRunSnapshot(gameState);

  gameState.player.xp = 0;
  gameState.player.level = 1;
  gameState.player.score = 0;
  gameState.player.currency = TUTORIAL_CONFIG.currency ?? CONFIG.STARTING_CURRENCY;
  gameState.player.upgradePlans = CONFIG.STARTING_UPGRADE_PLANS;
  gameState.player.specialtyPlans = CONFIG.STARTING_SPECIALTY_PLANS;
  gameState.player.superchargers = CONFIG.STARTING_SUPERCHARGERS;
  gameState.player.towerSupercharges = {};
  gameState.player.specialties = { time: 0, power: 0, money: 0, health: 0 };
  gameState.player.accoladeTierRewards = null;
  gameState.player.specialtyTimeMilestonePowerUps = null;
  gameState.player.specialtyPowerMilestonePowerUps = null;
  ensureSpecialtyMilestoneRewards(gameState);
  gameState.player.movementTokens = 0;
  gameState.player.movementTokensPurchased = 0;
  gameState.player.partsVouchersPurchased = 0;
  gameState.player.upgradePlansPurchased = 0;
  gameState.player.townHealthUpgradesPurchased = 0;
  gameState.player.treeJuice = 0;
  gameState.player.timepiece = 0;
  gameState.player.towerRepairsPurchased = 0;
  gameState.player.towerSellbacksPurchased = 0;
  gameState.player.shieldPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  gameState.player.suppressionBombPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  gameState.player.empPurchases = 0;
  gameState.player.hexelixirPurchases = 0;
  gameState.player.timepiecePurchases = 0;
  gameState.player.runShopPricePasses = [];
  gameState.player.upgradePlanPriceLocked = null;
  gameState.player.townUpgradePriceLocked = null;
  gameState.player.towerRepairPriceLocked = null;
  gameState.player.shieldPriceLockedByLevel = null;
  gameState.player.suppressionBombPriceLockedByLevel = null;
  gameState.player.shieldBundlePriceLocked = null;
  gameState.player.suppressionBundlePriceLocked = null;
  gameState.player.powerUpPriceLockedById = null;
  gameState.player.powerUpPriceLockCountById = null;
  gameState.player.towerPurchasesByType = {};
  gameState.player.towerPriceLockedByType = null;
  gameState.player.powerUpsPurchased = {};
  gameState.player.towerSellbacks = 0;
  gameState.player.towerRepairs = 0;
  gameState.player.partsVouchers = 0;
  gameState.player.tokenVouchers = 0;
  gameState.player.inventory = {
    purchasedTowers: [...(TUTORIAL_CONFIG.inventory?.towers || [])],
    purchasedSuppressionBombs: [...(TUTORIAL_CONFIG.inventory?.suppressionBombs || [])],
    purchasedShields: [...(TUTORIAL_CONFIG.inventory?.shields || [])],
    storedTowers: [...(TUTORIAL_CONFIG.inventory?.storedTowers || [])],
    collectedArtifactIds: [...(TUTORIAL_CONFIG.inventory?.collectedArtifactIds || [])],
    seenCollectedArtifactIds: [...(TUTORIAL_CONFIG.inventory?.collectedArtifactIds || [])],
    loanedArtifactIds: [],
    artifactTraderWants: null,
    artifactTraderWantsRevealed: false,
    artifactTraderAcknowledgedIds: [],
    artifactTraderCompletedTrades: [],
    sixagons: 0,
    hexalonSamples: 0,
  };
  gameState.player.powerUps = {};
  gameState.player.seenShopItems = new Set();
  gameState.player.newlyUnlockedItems = new Set();
  gameState.player.announcedUnlocks = new Set();
  gameState.player.itemRevealsSeen = new Set();
  gameState.isMovementTokenMode = false;
  gameState.movementTokenOrigins = null;
  gameState.movementTokenStoredTowerIds = [];
  gameState.movementTokenIdRemap = null;
  gameState.movementTokenAvailableAtStart = 0;
  if (typeof document !== 'undefined') {
    document.body.classList.remove('movement-token-mode');
  }
  window.hideMovementInstructions?.();

  gameState.townLevel = 1;
  if (gameState.gridSystem) {
    gameState.gridSystem.setTownHealth(TUTORIAL_CONFIG.townHealth ?? CONFIG.TOWN_HEALTH_BASE);
  }

  gameState.wave.number = 1;
  gameState.wave.timeRemaining = CONFIG.WAVE_DURATION;
  gameState.wave.untimedSurvival = false;
  gameState.wave.survivalElapsed = 0;
  gameState.wave.isActive = false;
  gameState.wave.isPlacementPhase = true;
  gameState.wave.isScenario = false;
  gameState.wave.scenarioNumber = null;
  gameState.wave.scenarioName = null;
  gameState.wave.forceDungeonEmpty = false;
  gameState.wave.lastStarResult = null;
  gameState.wave.dungeonsFloodedThisGroup = 0;
  gameState.dungeonEmptyChanceReductionByLevel = {};
  gameState.groupFeatStreaks = emptyGroupFeatStreaks();
  gameState.groupFeatAwardCounts = emptyGroupFeatStreaks();
  gameState.groupFeatAwardEarnedTotal = emptyGroupFeatStreaks();
  gameState.groupFeatStreakPeaks = emptyGroupFeatStreaks();
  gameState.groupFeatStreakLog = emptyGroupFeatStreakLog();
  if (gameState.waveSystem) {
    gameState.waveSystem.currentWaveGroup = 1;
    gameState.waveSystem.waveInGroup = 1;
    gameState.waveSystem.introducedFireTypes = new Set();
    gameState.waveSystem.introducedBoosters = new Set();
    gameState.waveSystem.introducedDigSites = new Set();
    gameState.waveSystem.introducedMysteryItems = new Set();
    gameState.waveSystem.introducedPlacementModalMapCategories = new Set();
    gameState.waveSystem.introducedDungeonLevels = new Set();
  gameState.waveSystem.introducedVortexLevels = new Set();
  gameState.waveSystem.introducedFastVortexLevels = new Set();
  }
  if (gameState.wave) {
    gameState.wave.currentGroup = 1;
    gameState.wave.waveInGroup = 1;
  }

  const waterTankBubble = document.getElementById('tutorialWaterTankBubble');
  if (waterTankBubble) waterTankBubble.style.display = 'none';
  gameState.tutorialStep28ResumeClicked = false;
  gameState.tutorialStep36ResumeClicked = false;

  if (gameState.gridSystem) gameState.gridSystem.reset();
  if (gameState.fireSystem) gameState.fireSystem.clearAllFires();
  if (gameState.towerSystem) gameState.towerSystem.clearAllTowers();
  if (gameState.suppressionBombSystem) gameState.suppressionBombSystem.clearAllSuppressionBombs();
  if (gameState.empSystem) gameState.empSystem.clearAllEmps();
  if (gameState.hexelixirSystem) gameState.hexelixirSystem.clearAllHexelixirs();
  if (gameState.sixagonSystem) gameState.sixagonSystem.clearAll();
  if (gameState.waterTankSystem) gameState.waterTankSystem.clearAllWaterTanks();
  if (gameState.tempPowerUpItemSystem) gameState.tempPowerUpItemSystem.clearAllItems();
  if (gameState.mysteryItemSystem) gameState.mysteryItemSystem.clearAllItems();
  if (gameState.currencyItemSystem) gameState.currencyItemSystem.clearAllItems();
  if (gameState.burningVaultSystem) gameState.burningVaultSystem.clearAllItems();
  if (gameState.dungeonEntranceSystem) {
    forceCloseDungeonRewardOverlay(gameState);
    gameState.dungeonEntranceSystem.clearAllItems();
  }
  if (gameState.vortexSystem) {
    gameState.vortexSystem.clearAllItems();
  }
  if (gameState.artifactSystem) gameState.artifactSystem.clearAllItems();
  gameState.hexalonSampleSystem?.resetRun?.();
  if (gameState.digSiteSystem) gameState.digSiteSystem.clearAllDigSites();
  if (gameState.player.tempPowerUps) gameState.player.tempPowerUps = [];

  // Use fixed tutorial paths (same layout every time)
  if (gameState.pathSystem && TUTORIAL_CONFIG.paths) {
    const pathsWithColors = TUTORIAL_CONFIG.paths.map((path, index) => {
      return path.map(hex => ({
        ...hex,
        pathColor: gameState.pathSystem.getPathColor(index)
      }));
    });
    gameState.pathSystem.currentPaths = pathsWithColors;
    gameState.gridSystem.setPathHexes(pathsWithColors);
  }
  // Place tutorial fire spawners (e.g. cinder spawner above path)
  if (gameState.fireSpawnerSystem) {
    gameState.fireSpawnerSystem.clearSpawners();
    if (TUTORIAL_CONFIG.fireSpawners && TUTORIAL_CONFIG.fireSpawners.length > 0) {
      TUTORIAL_CONFIG.fireSpawners.forEach(spawner => {
        gameState.fireSpawnerSystem.placeSpawner(spawner.q, spawner.r, spawner.spawnerType);
      });
      gameState.fireSpawnerSystem.currentSpawners = TUTORIAL_CONFIG.fireSpawners.map(sp => ({
        q: sp.q,
        r: sp.r,
        spawnerType: sp.spawnerType
      }));
    }
  }
  if (gameState.digSiteSystem) gameState.digSiteSystem.generateDigSites(1);
  if (gameState.fireSystem) gameState.fireSystem.setWaveGroup(1);

  // Use tutorial inventory (no debug towers)
  markAllUnlockedItemsAsSeen();

  if (window.updateUI) window.updateUI();
  if (window.updateInventory) window.updateInventory();
  if (window.updatePowerUpPanel) window.updatePowerUpPanel();
  if (window.updateTempPowerUpPanel) window.updateTempPowerUpPanel();
  if (window.updateBottomEdgePowerUps) window.updateBottomEdgePowerUps();
  if (window.updateShop) window.updateShop();
}

/**
 * Enter tutorial mode (game must be started)
 * @param {Object} opts - Options
 * @param {boolean} opts.restoreOnExit - If true, autosave now so we can restore on exit (use when entering from menu with game in progress)
 * @param {boolean} opts.startOver - If true, clear saved tutorial state and start fresh
 */
async function enterTutorialMode(opts = {}) {
  if (opts.restoreOnExit && !document.body.classList.contains('game-not-started')) {
    await saveGame(gameState, null);
    gameState.tutorialModeHadAutosave = true;
  } else {
    gameState.tutorialModeHadAutosave = false;
  }

  let savedTutorialState = opts.startOver ? null : loadTutorialState();
  // If tutorial was completed (re-entering after finishing), start over instead of loading stuck state
  if (savedTutorialState && getTutorialProgress() >= TUTORIAL_STEPS.length) {
    clearTutorialState();
    setTutorialProgress(0);
    savedTutorialState = null;
  }
  if (savedTutorialState) {
    applyLoadedState(gameState, savedTutorialState);
    if (gameState.waveSystem) {
      gameState.waveSystem.currentWaveGroup = savedTutorialState.wave?.currentGroup || 1;
      gameState.waveSystem.waveInGroup = savedTutorialState.wave?.waveInGroup || 1;
    }
    // Ensure tutorial lightning hex is burning when resuming past step 2 (step 3+)
    const progress = parseInt(sessionStorage.getItem(TUTORIAL_STORAGE_KEYS.PROGRESS) || '0', 10);
    if (progress >= 2 && progress < 29 && gameState.fireSystem && gameState.gridSystem) {
      const hex = gameState.gridSystem.getHex(TUTORIAL_LIGHTNING_HEX.q, TUTORIAL_LIGHTNING_HEX.r);
      if (hex && !hex.isBurning && !hex.hasFireSpawner) {
        gameState.fireSystem.igniteHex(TUTORIAL_LIGHTNING_HEX.q, TUTORIAL_LIGHTNING_HEX.r, CONFIG.FIRE_TYPE_CINDER, false);
      }
    }
    // Grove-fire sequence through the jet move, range upgrade, and resume: keep path + grove fires lit
    if (progress >= 29 && progress <= 51 && gameState.fireSystem && gameState.gridSystem) {
      const pathHex = gameState.gridSystem.getHex(TUTORIAL_GROVE_PATH_FIRE_HEX.q, TUTORIAL_GROVE_PATH_FIRE_HEX.r);
      if (pathHex && !pathHex.isBurning) {
        gameState.fireSystem.igniteHex(TUTORIAL_GROVE_PATH_FIRE_HEX.q, TUTORIAL_GROVE_PATH_FIRE_HEX.r, CONFIG.FIRE_TYPE_CINDER, false);
      }
      const groveHex = gameState.gridSystem.getHex(TUTORIAL_GROVE_FIRE_HEX.q, TUTORIAL_GROVE_FIRE_HEX.r);
      if (groveHex && !groveHex.isBurning) {
        gameState.fireSystem.igniteHex(TUTORIAL_GROVE_FIRE_HEX.q, TUTORIAL_GROVE_FIRE_HEX.r, CONFIG.FIRE_TYPE_CINDER, false);
      }
    }
  } else {
    if (opts.startOver) {
      // Clear all tutorial UI elements so no old speech bubbles/arrows remain visible
      const arrow = document.getElementById('tutorialArrow');
      const hexIndicator = document.getElementById('tutorialHexIndicator');
      const centeredBubble = document.getElementById('tutorialCenteredBubble');
      if (arrow) arrow.style.display = 'none';
      if (hexIndicator) hexIndicator.style.display = 'none';
      if (centeredBubble) centeredBubble.style.display = 'none';
      document.querySelectorAll('.tutorial-allowed').forEach(el => el.classList.remove('tutorial-allowed'));
      document.querySelectorAll('.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
      gameState.tutorialShieldApplyOnlyPathTower = false;
      gameState.tutorialShieldApplyPathTowerHex = null;

      clearTutorialState();
      setTutorialProgress(0);
      lastTutorialAutoScrollStep = -1;
    }
    resetGameStateForTutorial();
  }

  gameState.tutorialMode = true;
  document.body.classList.add('tutorial-mode');
  window.AudioManager?.stopMusic?.();
  window.AudioManager?.stopAmbient?.();
  // Hide any visible tooltip when entering tutorial
  gameState.inputHandler?.tooltipSystem?.hide();

  // Center map at tutorial start (steps 1-5) and when advancing to steps that need it
  centerMapOnScreen();

  // Sidebar: restore from saved state, or default based on progress (expanded for step 6+)
  const sidePanel = document.getElementById('sidePanel');
  const sidePanelToggle = document.getElementById('sidePanelToggle');
  const progress = parseInt(sessionStorage.getItem(TUTORIAL_STORAGE_KEYS.PROGRESS) || '0', 10);
  const sidebarExpanded = savedTutorialState?.sidebarExpanded ?? (progress >= 5);
  if (sidePanel && sidePanelToggle) {
    if (sidebarExpanded) {
      sidePanel.classList.remove('collapsed');
      sidePanelToggle.style.right = 'var(--side-toggle-open-right)';
    } else {
      sidePanel.classList.add('collapsed');
      sidePanelToggle.style.right = '0';
    }
  }

  // Reset start/pause/resume buttons - show Start Wave button like when a normal game first starts
  const pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) pauseBtn.style.display = 'none';
  const startWaveBtn = document.getElementById('startWaveBtn');
  if (startWaveBtn) startWaveBtn.remove();
  const backToPlacementBtn = document.getElementById('backToPlacementModalBtn');
  if (backToPlacementBtn) backToPlacementBtn.remove();
  if (gameState.waveSystem) {
    armTutorialMapEntrance();
    gameState.waveSystem.enterPlacementMode();
  }

  const container = document.getElementById('tutorialButtonsContainer');
  if (container) {
    container.style.display = 'flex';
    updateTutorialButtonsPosition();
  }

  // Shop unlocks follow the current tutorial list, even when an older save is restored.
  gameState.scenarioUnlockedItems = TUTORIAL_CONFIG.unlockedItems || null;
  updateInventoryBadge();
  gameState.tutorialBombClusterStarted = false;
  gameState.tutorialBombClusterReady = false;
  gameState.tutorialBombClusterEnsured = false;
  gameState.tutorialBombResumeClicked = false;
  gameState.tutorialBombBlastAdvancing = false;
  gameState.tutorialBombPlacementHex = null;
  gameState.tutorialStep50ScrolledToBomb = false;
  gameState.tutorialWaterPressureScrolled = false;

  // Upgrade modals and the movement-token session are not saved. Drop back to a stable click.
  const resumedProgress = getTutorialProgress();
  if (resumedProgress >= 36 && resumedProgress <= 39) {
    const jetOnGrove = gameState.towerSystem?.getTowerAt(TUTORIAL_GROVE_LEFT_HEX.q, TUTORIAL_GROVE_LEFT_HEX.r);
    if (gameState.isMovementTokenMode && jetOnGrove?.type !== 'jet') {
      setTutorialProgress(37);
    } else if (jetOnGrove?.type === 'jet') {
      if (gameState.isMovementTokenMode) setMovementTokenMode(false);
      setTutorialProgress(40);
    } else {
      if (gameState.isMovementTokenMode) setMovementTokenMode(false);
      setTutorialProgress(35);
    }
  }
  if (getTutorialProgress() === 40) {
    const aimedJet = gameState.towerSystem?.getTowerAt(TUTORIAL_GROVE_LEFT_HEX.q, TUTORIAL_GROVE_LEFT_HEX.r);
    if (aimedJet?.type === 'jet' && aimedJet.direction === TUTORIAL_GROVE_JET_DIRECTION) {
      setTutorialProgress(41);
    }
  }
  const progressAfterMove = getTutorialProgress();
  if (progressAfterMove === 44) {
    setTutorialProgress((gameState.player?.upgradePlans || 0) > 0 ? 46 : 43);
  } else if (progressAfterMove >= 47 && progressAfterMove <= 50) {
    const groveJet = gameState.towerSystem?.getTowerAt(TUTORIAL_GROVE_LEFT_HEX.q, TUTORIAL_GROVE_LEFT_HEX.r);
    const rangeUpgraded = groveJet?.type === 'jet' && (groveJet.rangeLevel || 1) > 1;
    if (rangeUpgraded) setTutorialProgress(51);
    else if ((gameState.player?.upgradePlans || 0) > 0) setTutorialProgress(46);
    else setTutorialProgress(43);
  }
  if (getTutorialProgress() === 65 || getTutorialProgress() === 66) {
    const ownsWaterPressure = (gameState.player?.powerUps?.water_pressure || 0) > 0;
    setTutorialProgress(ownsWaterPressure ? 66 : 64);
  }

  // Show tutorial arrow pointing at current step target (defer so Start Wave button exists)
  requestAnimationFrame(() => {
    updateTutorialArrow();
  });
}

/**
 * Update which elements get .tutorial-allowed (default cursor) vs red X during tutorial
 */
function updateTutorialAllowedElements(stepIndex, step) {
  document.querySelectorAll('.tutorial-allowed').forEach(el => el.classList.remove('tutorial-allowed'));
  document.body.classList.remove(
    'tutorial-steps-complete',
    'tutorial-step-20',
    'tutorial-step-21',
    'tutorial-step-powerups',
    'tutorial-step-bottom-powerup',
    'tutorial-upgrade-select',
    'tutorial-upgrade-power',
    'tutorial-upgrade-range',
    'tutorial-upgrade-confirm',
    'tutorial-movement-continue'
  );
  if (stepIndex >= TUTORIAL_STEPS.length) {
    document.body.classList.add('tutorial-steps-complete');
    return;
  }
  const addAllowed = (el) => { if (el) el.classList.add('tutorial-allowed'); };
  addAllowed(document.getElementById('tutorialStartOverBtn'));
  addAllowed(document.getElementById('exitTutorialBtn'));
  if (step?.centered) addAllowed(document.getElementById('tutorialContinueBtn'));
  if (step?.buttonText) addAllowed(document.getElementById('tutorialArrowContinueBtn'));
  // Steps 13, 15, 17, 29: allow pause. Step 52: pause only after the patch spawns.
  // Step 61: pause after the bomb blast.
  // Steps 28, 51, and 60: only when paused (block after Resume while waiting)
  if (stepIndex === 12 || stepIndex === 14 || stepIndex === 16 || stepIndex === 29 || stepIndex === 61 || (stepIndex === 52 && gameState.tutorialBombClusterReady)) {
    addAllowed(document.getElementById('pauseBtn'));
  } else if ((stepIndex === 27 || stepIndex === 51 || stepIndex === 60) && window.gameLoop?.isPaused) {
    addAllowed(document.getElementById('pauseBtn')); // Allow only when paused (before Resume click)
  }
  if (stepIndex === 63) document.body.classList.add('tutorial-step-powerups');
  if (stepIndex === 66) document.body.classList.add('tutorial-step-bottom-powerup');
  if (stepIndex === 33 || stepIndex === 36) document.body.classList.add('tutorial-movement-continue');
  if (stepIndex === 47) document.body.classList.add('tutorial-upgrade-select');
  if (stepIndex === 49) document.body.classList.add('tutorial-upgrade-range');
  if (stepIndex === 50) document.body.classList.add('tutorial-upgrade-confirm');
  if (step?.target) {
    // Items-tab steps: only the Items button is clickable
    if (stepIndex === 20 || stepIndex === 31 || stepIndex === 42 || stepIndex === 54) {
      document.body.classList.add('tutorial-step-20');
      const itemsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="items"]');
      if (itemsBtn) itemsBtn.classList.add('tutorial-allowed');
    } else if (stepIndex === 21) {
      // Step 22: overlay over shield is clickable; shield and overlay get default cursor
      document.body.classList.add('tutorial-step-21');
      const shieldOverlayEl = document.getElementById('tutorialShieldOverlay');
      if (shieldOverlayEl) shieldOverlayEl.classList.add('tutorial-allowed');
      const shieldBtn = document.getElementById('shield-1-shop');
      if (shieldBtn) shieldBtn.classList.add('tutorial-allowed');
    } else {
      const target = document.querySelector(step.target);
      if (target) target.classList.add('tutorial-allowed');
    }
  }
  if (stepIndex === 58 || stepIndex === 59) {
    addAllowed(document.getElementById('suppression-bomb-to-place-level-1'));
  }
  if (stepIndex === 39) {
    addAllowed(document.getElementById('doneMovementModalBtn'));
  }
  // Step 6, 7, 9, 10, 11: allow canvas for tower placement/move/rotation; Step 16: rotate; 25-26 shield/water tank;
  // Steps 37–38 and 40: drag, drop, and rotate the jet. Step 25 + shield selected: canvas for shield apply
  const allowCanvasShieldPrep = stepIndex === 24 && gameState.inputHandler?.selectedShieldForPlacement;
  if (
    stepIndex === 5 ||
    stepIndex === 6 ||
    stepIndex === 8 ||
    stepIndex === 9 ||
    stepIndex === 10 ||
    stepIndex === 15 ||
    stepIndex === 25 ||
    stepIndex === 26 ||
    stepIndex === 37 ||
    stepIndex === 38 ||
    stepIndex === 40 ||
    allowCanvasShieldPrep
  ) {
    const canvas = document.getElementById('gameCanvas');
    if (canvas) canvas.classList.add('tutorial-allowed');
  }
}

/**
 * Scroll the shop Items panel so the shield purchase card is in view (step 23 on short screens).
 * No-ops when already fully visible inside its scroll container.
 */
function ensureTutorialShieldShopItemVisible(itemEl = document.getElementById('shield-1-shop')) {
  const shieldEl = itemEl;
  if (!shieldEl) return;

  /** @param {HTMLElement} el */
  const findScrollParent = (el) => {
    let node = el.parentElement;
    while (node && node !== document.body) {
      const style = window.getComputedStyle(node);
      const oy = style.overflowY;
      if (
        (oy === 'auto' || oy === 'scroll' || oy === 'overlay') &&
        node.scrollHeight > node.clientHeight + 1
      ) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  };

  const scrollParent = findScrollParent(shieldEl);
  if (!scrollParent) {
    shieldEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    return;
  }

  const parentRect = scrollParent.getBoundingClientRect();
  const itemRect = shieldEl.getBoundingClientRect();
  const margin = 12;
  const fullyVisible =
    itemRect.top >= parentRect.top + margin &&
    itemRect.bottom <= parentRect.bottom - margin;

  if (fullyVisible) return;

  // Center the card in the scroller so sticky shop sub-tabs don't cover it.
  const itemOffsetTop = itemRect.top - parentRect.top + scrollParent.scrollTop;
  const targetTop = itemOffsetTop - parentRect.height / 2 + itemRect.height / 2;
  scrollParent.scrollTop = Math.max(0, targetTop);
}

/** Bold, colored item names and all-caps labels inside a tutorial speech bubble. */
function setTutorialSpeechText(el, message) {
  if (!el) return;
  const html = formatTutorialSpeechHtml(message || '');
  if (el.dataset.speechHtml === html) return;
  el.dataset.speechHtml = html;
  el.innerHTML = html;
}

/**
 * Show speech bubble near water tank (step 27 post-Resume) - no arrow
 */
function showTutorialWaterTankBubble() {
  const bubble = document.getElementById('tutorialWaterTankBubble');
  if (!bubble) return;
  const canvas = document.getElementById('gameCanvas');
  const renderer = gameState.renderer;
  if (!canvas || !renderer) return;
  const { x: worldX, y: worldY } = axialToPixel(TUTORIAL_WATER_TANK_HEX.q, TUTORIAL_WATER_TANK_HEX.r);
  const canvasRect = canvas.getBoundingClientRect();
  // worldToScreen accounts for camera zoom
  const tankScreen = renderer.worldToScreen
    ? renderer.worldToScreen(worldX, worldY)
    : { x: worldX + renderer.offsetX, y: worldY + renderer.offsetY };
  const tankScreenX = canvasRect.left + tankScreen.x;
  const tankScreenY = canvasRect.top + tankScreen.y;
  const BUBBLE_OFFSET_LEFT = 400; // Bubble to the left of water tank (100px more than before to avoid covering it)
  bubble.style.left = `${tankScreenX - BUBBLE_OFFSET_LEFT}px`;
  bubble.style.top = `${tankScreenY - 60}px`;
  const textEl = bubble.querySelector('.tutorial-speech-bubble-text');
  if (textEl) setTutorialSpeechText(textEl, "Check it out! Your tower is hitting the WATER BUCKET and it will soon explode to extinguish nearby fires.");
  bubble.style.display = 'block';
  fitCheebryCornerWrap(bubble);
}

/**
 * Update tutorial UI - shows either centered bubble (intro steps) or arrow+target
 */
function updateTutorialArrow() {
  const arrow = document.getElementById('tutorialArrow');
  const centeredBubble = document.getElementById('tutorialCenteredBubble');
  const waterTankBubble = document.getElementById('tutorialWaterTankBubble');
  if (!arrow || !centeredBubble) return;

  if (!gameState.tutorialMode) {
    arrow.style.display = 'none';
    centeredBubble.style.display = 'none';
    if (waterTankBubble) waterTankBubble.style.display = 'none';
    return;
  }

  const stepIndex = getTutorialProgress();
  if (stepIndex === 48) {
    gameState.tutorialUpgradeOnlyHex = TUTORIAL_GROVE_LEFT_HEX;
    gameState.tutorialUpgradeOnlyTowerType = 'jet';
  } else {
    gameState.tutorialUpgradeOnlyHex = null;
    gameState.tutorialUpgradeOnlyTowerType = null;
  }
  if (stepIndex === 58 || stepIndex === 59) {
    gameState.tutorialBombPlacementHex = TUTORIAL_BOMB_PLACEMENT_HEX;
  } else {
    gameState.tutorialBombPlacementHex = null;
  }
  if (stepIndex >= 52 && stepIndex <= 59) {
    protectTutorialBombLessonHexes();
  }
  // Hide water tank bubble unless we're in step 28 post-Resume (stepIndex 27, bubble shown after click)
  if (waterTankBubble && stepIndex !== 27) {
    waterTankBubble.style.display = 'none';
  }
  // Step 28 part 2: after Resume clicked, hide arrow and show water tank bubble (don't re-show arrow)
  if (stepIndex === 27 && gameState.tutorialStep28ResumeClicked) {
    if (arrow) arrow.style.display = 'none';
    showTutorialWaterTankBubble();
    return;
  }
  // Step 51 part 2: after Resume clicked, hide arrow while the jet extinguishes the grove
  if (stepIndex === 51 && gameState.tutorialStep36ResumeClicked) {
    if (arrow) arrow.style.display = 'none';
    centeredBubble.style.display = 'none';
    updateTutorialAllowedElements(stepIndex, getTutorialStep(stepIndex));
    return;
  }
  // Step 52: hide the pause arrow until the lightning patch and gift have spawned
  if (stepIndex === 52 && !gameState.tutorialBombClusterReady) {
    beginTutorialBombCluster();
    if (arrow) arrow.style.display = 'none';
    centeredBubble.style.display = 'none';
    updateTutorialAllowedElements(stepIndex, getTutorialStep(stepIndex));
    return;
  }
  // Step 60: hide the arrow while the bomb counts down and the gift opens
  if (stepIndex === 60 && gameState.tutorialBombResumeClicked) {
    if (arrow) arrow.style.display = 'none';
    centeredBubble.style.display = 'none';
    updateTutorialAllowedElements(stepIndex, getTutorialStep(stepIndex));
    return;
  }
  if (stepIndex > 52 && stepIndex <= 59 && !gameState.tutorialBombClusterStarted) {
    ensureTutorialBombClusterPresent();
  }
  const step = getTutorialStep(stepIndex);
  updateTutorialAllowedElements(stepIndex, step);

  // Step 19: ensure sidebar is closed when entering (user will click toggle to open; game already paused from step 18)
  if (stepIndex === 18) {
    const sidePanel = document.getElementById('sidePanel');
    const sidePanelToggle = document.getElementById('sidePanelToggle');
    if (sidePanel && sidePanelToggle) {
      sidePanel.classList.add('collapsed');
      sidePanelToggle.style.right = '0';
      updateTutorialButtonsPosition();
    }
  }

  // Step 20: show inventory tab (user clicks Shop tab to advance and switch to shop view)
  if (stepIndex === 19) {
    switchTab('inventory', true);
  }
  // Steps 21-22: ensure shop tab is active (when resuming mid-tutorial, inventory may be shown)
  if (stepIndex >= 20 && stepIndex <= 21) {
    switchTab('shop', true);  // skipIfAlreadyActive: avoid rebuilding shop every frame (causes glitchy hover sounds)
  }
  // Step 21: Towers stays the visible tab, but only Items is clickable (bright + pulsing)
  if (stepIndex === 20) {
    document.body.classList.add('tutorial-step-20');  // CSS: Towers stays full opacity; Items pulses bright
    switchShopSubTab('towers', true);  // skipIfAlreadyActive: avoid rebuilding shop every frame
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
  }
  // Step 22: ensure Items is active (shield purchase) - show clickable overlay over shield
  const shieldOverlay = document.getElementById('tutorialShieldOverlay');
  if (stepIndex === 21) {
    switchShopSubTab('items', true);  // skipIfAlreadyActive: avoid rebuilding shop every frame
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
    // Short screens: shield can sit below the fold — scroll once when the card exists
    if (!gameState.tutorialStep23ScrolledToShield) {
      const shieldForScroll = document.getElementById('shield-1-shop');
      if (shieldForScroll) {
        ensureTutorialShieldShopItemVisible();
        gameState.tutorialStep23ScrolledToShield = true;
      }
    }
    // Position overlay over shield so click is guaranteed to work
    const shieldEl = document.getElementById('shield-1-shop');
    if (shieldOverlay && shieldEl) {
      const rect = shieldEl.getBoundingClientRect();
      shieldOverlay.style.left = `${rect.left}px`;
      shieldOverlay.style.top = `${rect.top}px`;
      shieldOverlay.style.width = `${rect.width}px`;
      shieldOverlay.style.height = `${rect.height}px`;
      shieldOverlay.style.display = 'block';
    }
  } else {
    gameState.tutorialStep23ScrolledToShield = false;
    if (shieldOverlay) {
      shieldOverlay.style.display = 'none';
    }
  }

  // Shop-tab steps: inventory is showing so the Shop tab can be clicked
  if (stepIndex === 30 || stepIndex === 41 || stepIndex === 53 || stepIndex === 62) {
    // Ensure sidebar is open so Shop tab is reachable
    if (window.toggleSidebar) window.toggleSidebar(true);
    switchTab('inventory', true);
    updateTutorialButtonsPosition();
  }
  // Steps 31-33: buy one movement token from Items
  if (stepIndex >= 31 && stepIndex <= 33) {
    if (window.toggleSidebar) window.toggleSidebar(true);
    switchTab('shop', true);
    updateTutorialButtonsPosition();
  }
  if (stepIndex === 31) {
    document.body.classList.add('tutorial-step-20');
    switchShopSubTab('towers', true);
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
  }
  if (stepIndex === 32 || stepIndex === 33) {
    switchShopSubTab('items', true);
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
    const tokenEl = document.getElementById('movement-token-shop');
    if (tokenEl) tokenEl.classList.add('tutorial-allowed');
  }
  if (stepIndex === 34 || stepIndex === 35) {
    if (window.toggleSidebar) window.toggleSidebar(true);
    switchTab('inventory', true);
    updateTutorialButtonsPosition();
    const tokenInv = document.getElementById('movement-token-inventory');
    if (tokenInv) tokenInv.classList.add('tutorial-allowed');
  }

  // Steps 42-46: upgrade-plan purchase for the jet's range
  if (stepIndex === 42 || stepIndex === 43 || stepIndex === 45) {
    if (window.toggleSidebar) window.toggleSidebar(true);
    switchTab('shop', true);
    updateTutorialButtonsPosition();
  }
  if (stepIndex === 42) {
    document.body.classList.add('tutorial-step-20');
    switchShopSubTab('towers', true);
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
  }
  if (stepIndex === 43) {
    switchShopSubTab('items', true);
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
    const planEl = document.getElementById('upgrade-token-shop');
    if (planEl) planEl.classList.add('tutorial-allowed');
    if (!gameState.tutorialStep38ScrolledToPlan && planEl) {
      ensureTutorialShieldShopItemVisible(planEl);
      gameState.tutorialStep38ScrolledToPlan = true;
    }
  } else {
    gameState.tutorialStep38ScrolledToPlan = false;
  }
  if (stepIndex === 46) {
    if (window.toggleSidebar) window.toggleSidebar(true);
    switchTab('inventory', true);
    updateTutorialButtonsPosition();
    const planInv = document.getElementById('upgrade-plan-inventory');
    if (planInv) planInv.classList.add('tutorial-allowed');
  }

  // Steps 53-59: suppression bomb purchase and placement
  if (stepIndex === 54 || stepIndex === 55 || stepIndex === 57) {
    if (window.toggleSidebar) window.toggleSidebar(true);
    switchTab('shop', true);
    updateTutorialButtonsPosition();
  }
  if (stepIndex === 54) {
    document.body.classList.add('tutorial-step-20');
    switchShopSubTab('towers', true);
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
  }
  if (stepIndex === 55) {
    switchShopSubTab('items', true);
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const powerupsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (powerupsBtn) powerupsBtn.classList.add('tutorial-disabled');
    const bombEl = document.getElementById('suppression-bomb-1-shop');
    if (bombEl) bombEl.classList.add('tutorial-allowed');
    if (!gameState.tutorialStep50ScrolledToBomb && bombEl) {
      ensureTutorialShieldShopItemVisible(bombEl);
      gameState.tutorialStep50ScrolledToBomb = true;
    }
  } else {
    gameState.tutorialStep50ScrolledToBomb = false;
  }
  if (stepIndex === 58 || stepIndex === 59) {
    if (window.toggleSidebar) window.toggleSidebar(true);
    switchTab('inventory', true);
    updateTutorialButtonsPosition();
    const bombInv = document.getElementById('suppression-bomb-to-place-level-1');
    if (bombInv) bombInv.classList.add('tutorial-allowed');
  }
  if (stepIndex === 59 || stepIndex === 60) {
    if (lastTutorialAutoScrollStep !== stepIndex) {
      lastTutorialAutoScrollStep = stepIndex;
      const mapScrollBomb = gameState.inputHandler?.getMapScrollSystem?.();
      if (mapScrollBomb) {
        mapScrollBomb.scrollToShowHex(TUTORIAL_BOMB_PLACEMENT_HEX.q, TUTORIAL_BOMB_PLACEMENT_HEX.r, { horizontal: 'center', vertical: 'center', animated: true });
      }
    }
  }
  // Steps 63–64: Water Pressure is the only purchasable power-up
  if (stepIndex === 63 || stepIndex === 64) {
    if (window.toggleSidebar) window.toggleSidebar(true);
    switchTab('shop', true);
    updateTutorialButtonsPosition();
  }
  if (stepIndex === 63) {
    document.body.classList.add('tutorial-step-powerups');
    switchShopSubTab('towers', true);
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const itemsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="items"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (itemsBtn) itemsBtn.classList.add('tutorial-disabled');
  }
  if (stepIndex === 64) {
    switchShopSubTab('powerups', true);
    document.querySelectorAll('#shopTab .shop-sub-tab-button.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
    const towersBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="towers"]');
    const itemsBtn = document.querySelector('#shopTab .shop-sub-tab-button[data-shop-sub-tab="items"]');
    if (towersBtn) towersBtn.classList.add('tutorial-disabled');
    if (itemsBtn) itemsBtn.classList.add('tutorial-disabled');
    const powerUpEl = document.getElementById('powerup-water_pressure-shop');
    if (powerUpEl) powerUpEl.classList.add('tutorial-allowed');
    if (!gameState.tutorialWaterPressureScrolled && powerUpEl) {
      ensureTutorialShieldShopItemVisible(powerUpEl);
      gameState.tutorialWaterPressureScrolled = true;
    }
  } else if (stepIndex !== 65) {
    gameState.tutorialWaterPressureScrolled = false;
  }
  if (
    stepIndex === 66 &&
    (gameState.player?.powerUps?.water_pressure || 0) > 0 &&
    !document.getElementById('power-up-indicator-water_pressure')
  ) {
    updateBottomEdgePowerUps();
  }
  if (stepIndex === 66) {
    const sidePanel = document.getElementById('sidePanel');
    const sidePanelToggle = document.getElementById('sidePanelToggle');
    if (sidePanel && !sidePanel.classList.contains('collapsed')) {
      sidePanel.classList.add('collapsed');
      if (sidePanelToggle) sidePanelToggle.style.right = '0';
      updateTutorialButtonsPosition();
    }
  }
  if (stepIndex === 37) {
    if (lastTutorialAutoScrollStep !== 37) {
      lastTutorialAutoScrollStep = 37;
      const mapScrollJet = gameState.inputHandler?.getMapScrollSystem?.();
      if (mapScrollJet) {
        mapScrollJet.scrollToShowHex(TUTORIAL_TOWER_PLACEMENT_HEX.q, TUTORIAL_TOWER_PLACEMENT_HEX.r, { horizontal: 'center', vertical: 'center', animated: true });
      }
    }
  }
  if (stepIndex === 38 || stepIndex === 40 || stepIndex === 48) {
    if (lastTutorialAutoScrollStep !== stepIndex) {
      lastTutorialAutoScrollStep = stepIndex;
      const mapScrollGrove = gameState.inputHandler?.getMapScrollSystem?.();
      const focus = stepIndex === 40 ? TUTORIAL_GROVE_FIRE_HEX : TUTORIAL_GROVE_LEFT_HEX;
      if (mapScrollGrove) {
        mapScrollGrove.scrollToShowHex(focus.q, focus.r, { horizontal: 'center', vertical: 'center', animated: true });
      }
    }
  }

  // Set placement hex for tutorial steps that restrict tower placement (6, 9, and 35)
  if (stepIndex === 5) {
    gameState.tutorialTowerPlacementHex = TUTORIAL_TOWER_PLACEMENT_HEX;
    // skipIfAlreadyActive: updateTutorialArrow runs every frame — avoid full inventory rebuild / hover SFX spam
    switchTab('inventory', true);
    // Step 6: center on placement hex (avoid off-center; scrolling is locked during tutorial)
    const mapScroll6 = gameState.inputHandler?.getMapScrollSystem?.();
    if (mapScroll6) {
      mapScroll6.scrollToShowHex(TUTORIAL_TOWER_PLACEMENT_HEX.q, TUTORIAL_TOWER_PLACEMENT_HEX.r, { horizontal: 'center', vertical: 'center', animated: true });
    }
  } else if (stepIndex === 8) {
    // Step 9: place at (5,0) only; disable movement until step 10 (move 2 right)
    gameState.tutorialTowerPlacementHex = TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX;
    gameState.tutorialTowerMoveToHex = null;
    gameState.tutorialTowerMoveFromHex = null;
    gameState.tutorialDisableTowerMovement = true;  // No moving until step 10
    const mapScroll9a = gameState.inputHandler?.getMapScrollSystem?.();
    if (mapScroll9a) {
      // Use same scroll as step 10 - center on move-to hex (7,0) so we see more of right area, 100px padding before sidebar
      mapScroll9a.scrollToShowHex(TUTORIAL_STEP9_MOVE_TO_HEX.q, TUTORIAL_STEP9_MOVE_TO_HEX.r, { horizontal: 'center', vertical: 'center', rightPadding: 100, animated: true });
    }
  } else if (stepIndex === 9) {
    // Step 10: move to (7,0) only
    gameState.tutorialTowerPlacementHex = null;
    gameState.tutorialTowerMoveToHex = TUTORIAL_STEP9_MOVE_TO_HEX;
    gameState.tutorialTowerMoveFromHex = TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX;
    gameState.tutorialDisableTowerMovement = false;
    const mapScroll10 = gameState.inputHandler?.getMapScrollSystem?.();
    if (mapScroll10) {
      mapScroll10.scrollToShowHex(TUTORIAL_STEP9_MOVE_TO_HEX.q, TUTORIAL_STEP9_MOVE_TO_HEX.r, { horizontal: 'center', vertical: 'center', animated: true });
    }
  } else if (stepIndex === 10) {
    // Step 11: rotate - disable tower movement (no repositioning)
    gameState.tutorialTowerPlacementHex = null;
    gameState.tutorialTowerMoveToHex = null;
    gameState.tutorialTowerMoveFromHex = null;
    gameState.tutorialDisableTowerMovement = true;
    const mapScroll11 = gameState.inputHandler?.getMapScrollSystem?.();
    if (mapScroll11) {
      mapScroll11.scrollToShowHex(TUTORIAL_FIRE_SPAWNER_HEX.q, TUTORIAL_FIRE_SPAWNER_HEX.r, { horizontal: 'right', vertical: 'top', extraOffsetY: 100, animated: true });
    }
  } else if (stepIndex === 25 || (stepIndex === 24 && gameState.inputHandler?.selectedShieldForPlacement)) {
    // Restrict shield apply to path tower: as soon as shield is selected on step 25 (before progress advances on click), or on step 26 after click
    gameState.tutorialShieldApplyOnlyPathTower = true;
    gameState.tutorialShieldApplyPathTowerHex = TUTORIAL_STEP9_PLACEMENT_HEX;
    // Scroll only once we've advanced to step 26 (avoid re-triggering scroll every frame while still on 25 with shield selected)
    if (stepIndex === 25) {
      const mapScrollShieldApply = gameState.inputHandler?.getMapScrollSystem?.();
      if (mapScrollShieldApply) {
        mapScrollShieldApply.scrollToShowHex(TUTORIAL_STEP9_PLACEMENT_HEX.q, TUTORIAL_STEP9_PLACEMENT_HEX.r, { horizontal: 'center', vertical: 'center', animated: true });
      }
    }
  } else if (stepIndex === 26) {
    // Index 26 = rotate toward water tank — prep tank, ignite spawner rings 1–2 (except bucket), scroll
    const hex = gameState.gridSystem?.getHex(TUTORIAL_WATER_TANK_HEX.q, TUTORIAL_WATER_TANK_HEX.r);
    if (hex?.isBurning && gameState.fireSystem) {
      gameState.fireSystem.extinguishHex(TUTORIAL_WATER_TANK_HEX.q, TUTORIAL_WATER_TANK_HEX.r, 999);
    }
    const existingTank = gameState.waterTankSystem?.getWaterTankAt(TUTORIAL_WATER_TANK_HEX.q, TUTORIAL_WATER_TANK_HEX.r);
    if (!existingTank && gameState.waterTankSystem?.spawnWaterTank) {
      gameState.waterTankSystem.spawnWaterTank(TUTORIAL_WATER_TANK_HEX.q, TUTORIAL_WATER_TANK_HEX.r);
    }
    // Ignite nearest two rings around the spawner (skip bucket hex) so the blast clears a big cluster
    if (gameState.fireSystem && gameState.gridSystem) {
      for (const h of TUTORIAL_STEP27_SPAWNER_RING_FIRE_HEXES) {
        const ringHex = gameState.gridSystem.getHex(h.q, h.r);
        if (!ringHex || ringHex.hasFireSpawner || ringHex.isBurning) continue;
        gameState.fireSystem.igniteHex(h.q, h.r, CONFIG.FIRE_TYPE_CINDER, false);
      }
    }
    const mapScrollWaterTank = gameState.inputHandler?.getMapScrollSystem?.();
    if (mapScrollWaterTank) {
      mapScrollWaterTank.scrollToShowHex(TUTORIAL_WATER_TANK_HEX.q, TUTORIAL_WATER_TANK_HEX.r, { horizontal: 'center', vertical: 'center', animated: true });
    }
  } else if (stepIndex === 37) {
    // Click the jet first. Dragging is the next step.
    gameState.tutorialTowerPlacementHex = null;
    gameState.tutorialTowerMoveToHex = null;
    gameState.tutorialTowerMoveFromHex = null;
    gameState.tutorialDisableTowerMovement = true;
    const homeJet = gameState.towerSystem?.getTowerAt(TUTORIAL_TOWER_PLACEMENT_HEX.q, TUTORIAL_TOWER_PLACEMENT_HEX.r);
    if (homeJet?.type === 'jet') gameState.selectedTowerId = homeJet.id;
  } else if (stepIndex === 38) {
    // Drag only the original jet onto the leftmost grove hex
    gameState.tutorialTowerPlacementHex = null;
    gameState.tutorialTowerMoveToHex = TUTORIAL_GROVE_LEFT_HEX;
    gameState.tutorialTowerMoveFromHex = TUTORIAL_TOWER_PLACEMENT_HEX;
    gameState.tutorialDisableTowerMovement = false;
  } else if (stepIndex === 40) {
    gameState.tutorialTowerPlacementHex = null;
    gameState.tutorialTowerMoveToHex = null;
    gameState.tutorialTowerMoveFromHex = null;
    gameState.tutorialDisableTowerMovement = true;
    const groveJet = gameState.towerSystem?.getTowerAt(TUTORIAL_GROVE_LEFT_HEX.q, TUTORIAL_GROVE_LEFT_HEX.r);
    if (groveJet?.type === 'jet') gameState.selectedTowerId = groveJet.id;
  } else {
    // Don't clear apply-only guard while on step 25 with shield selected (that state is set in the branch above)
    if (!(stepIndex === 24 && gameState.inputHandler?.selectedShieldForPlacement)) {
      gameState.tutorialShieldApplyOnlyPathTower = false;
    }
  }
  if (stepIndex === 15) {
    // Step 16: scroll up and right when resuming so tower + path hexes are visible
    const mapScroll13 = gameState.inputHandler?.getMapScrollSystem?.();
    if (mapScroll13) {
      mapScroll13.scrollToShowHex(TUTORIAL_STEP13_PATH_HEX.q, TUTORIAL_STEP13_PATH_HEX.r, { horizontal: 'right', vertical: 'top', extraOffsetY: 120, animated: true });
    }
  } else if (stepIndex !== 5 && stepIndex !== 6 && stepIndex !== 7 && stepIndex !== 8 && stepIndex !== 9 && stepIndex !== 10 && stepIndex !== 15 && stepIndex !== 24 && stepIndex !== 25 && stepIndex !== 26 && stepIndex !== 37 && stepIndex !== 38 && stepIndex !== 40) {
    gameState.tutorialTowerPlacementHex = null;
    gameState.tutorialTowerMoveToHex = null;
    gameState.tutorialTowerMoveFromHex = null;
    gameState.tutorialDisableTowerMovement = false;
  }

  if (stepIndex >= TUTORIAL_STEPS.length) {
    arrow.style.display = 'none';
    centeredBubble.style.display = 'none';
    return;
  }

  if (!step) {
    arrow.style.display = 'none';
    centeredBubble.style.display = 'none';
    return;
  }

  // Centered step: show bubble with message + Continue button, hide arrow
  if (step.centered) {
    if (step.buttonText === 'Finish' && lastTutorialAutoScrollStep !== stepIndex) {
      lastTutorialAutoScrollStep = stepIndex;
      const mapScrollFinish = gameState.inputHandler?.getMapScrollSystem?.();
      if (mapScrollFinish) {
        mapScrollFinish.scrollToShowHex(TUTORIAL_GROVE_HEX.q, TUTORIAL_GROVE_HEX.r, { horizontal: 'center', vertical: 'center', animated: true });
      }
    }
    arrow.style.display = 'none';
    arrow.setAttribute('aria-hidden', 'true');
    const textEl = centeredBubble.querySelector('.tutorial-centered-bubble-text');
    const btnEl = centeredBubble.querySelector('#tutorialContinueBtn');
    const stepIndicator = centeredBubble.querySelector('.tutorial-step-indicator');
    if (textEl) setTutorialSpeechText(textEl, step.message || '');
    if (btnEl) setChevronButtonLabel(btnEl, step.buttonText || 'Next');
    if (stepIndicator) stepIndicator.textContent = `STEP ${stepIndex + 1}/${TUTORIAL_STEPS.length}`;
    centeredBubble.style.display = 'flex';
    centeredBubble.setAttribute('aria-hidden', 'false');
    return;
  }

  // Target step: show arrow, hide centered bubble
  centeredBubble.style.display = 'none';
  centeredBubble.setAttribute('aria-hidden', 'true');

  // When Purchase Shield / Rain modal is open, keep tutorial arrow (confirm step targets #confirmOkBtn).
  // Hide tutorial arrow when Restart/Exit Tutorial modals are shown (same confirmModal, different title)
  const confirmModal = document.getElementById('confirmModal');
  const confirmTitle = confirmModal?.querySelector('#confirmTitle')?.textContent || '';
  const isTutorialPurchaseModal =
    confirmTitle === 'Purchase Shield?' ||
    confirmTitle === 'Purchase Rain Tower?' ||
    confirmTitle === 'Purchase Upgrade Plans?' ||
    confirmTitle === 'Purchase Suppression Bomb?' ||
    confirmTitle === 'Purchase Power-Up?' ||
    confirmTitle === 'Purchase Movement Token?' ||
    confirmTitle === 'Movement Token';
  const useModalOverlay = step.modalOverlayTarget && confirmModal?.classList.contains('active') && isTutorialPurchaseModal;
  if (confirmModal?.classList.contains('active') && !isTutorialPurchaseModal) {
    arrow.style.display = 'none';
    return;
  }
  const effectiveTarget = useModalOverlay ? step.modalOverlayTarget : step.target;
  const effectiveMessage = useModalOverlay ? step.modalOverlayMessage : step.message;
  const effectiveArrowSide = useModalOverlay ? step.modalOverlayArrowSide : step.arrowSide;

  let rect;
  if (step.targetHex && !useModalOverlay) {
    // Point at hex on canvas (e.g. grove at 0,0)
    const canvas = document.getElementById('gameCanvas');
    const renderer = gameState.renderer;
    if (!canvas || !renderer) {
      arrow.style.display = 'none';
      return;
    }
    const { x, y } = axialToPixel(step.targetHex.q, step.targetHex.r);
    const canvasRect = canvas.getBoundingClientRect();
    // worldToScreen accounts for camera zoom
    const hexScreen = renderer.worldToScreen
      ? renderer.worldToScreen(x, y)
      : { x: x + renderer.offsetX, y: y + renderer.offsetY };
    rect = {
      left: canvasRect.left + hexScreen.x,
      top: canvasRect.top + hexScreen.y,
      width: 0,
      height: 0,
      right: canvasRect.left + hexScreen.x,
      bottom: canvasRect.top + hexScreen.y
    };

    // Step 3 & 4: auto-scroll once per step if target + speech bubble would be off-screen (not every frame - avoids glitch)
    const mapScroll = gameState.inputHandler?.getMapScrollSystem?.();
    if (mapScroll && (stepIndex === 2 || stepIndex === 3) && lastTutorialAutoScrollStep !== stepIndex) {
      const BUBBLE_PAD = 220;
      const VIEWPORT_PAD = 20;
      const side = step.arrowSide || 'left';
      const bubbleLeft = side === 'right' ? rect.left : rect.left - BUBBLE_PAD;
      const bubbleRight = side === 'left' ? rect.right : rect.right + BUBBLE_PAD;
      const bubbleTop = Math.min(rect.top, rect.top - 20);
      const bubbleBottom = rect.bottom + 120;
      const inView = bubbleLeft >= VIEWPORT_PAD && bubbleRight <= window.innerWidth - VIEWPORT_PAD &&
        bubbleTop >= VIEWPORT_PAD && bubbleBottom <= window.innerHeight - VIEWPORT_PAD;
      if (!inView) {
        lastTutorialAutoScrollStep = stepIndex;
        // Center on target hex to keep view balanced (scrolling is locked during tutorial)
        mapScroll.scrollToShowHex(step.targetHex?.q ?? 0, step.targetHex?.r ?? 0, { horizontal: 'center', vertical: 'center', animated: true });
        const hexScreenAfter = renderer.worldToScreen
          ? renderer.worldToScreen(x, y)
          : { x: x + renderer.offsetX, y: y + renderer.offsetY };
        rect = {
          left: canvasRect.left + hexScreenAfter.x,
          top: canvasRect.top + hexScreenAfter.y,
          width: 0,
          height: 0,
          right: canvasRect.left + hexScreenAfter.x,
          bottom: canvasRect.top + hexScreenAfter.y
        };
      }
    }
  } else {
    const target = document.querySelector(effectiveTarget);
    if (!target) {
      arrow.style.display = 'none';
      return;
    }
    rect = target.getBoundingClientRect();
  }

  const side = (useModalOverlay ? effectiveArrowSide : step.arrowSide) || 'left';
  // Arrow opposite of bubble's pointing direction: pointing up (bottom) → arrow above bubble; pointing down (top) → arrow below bubble
  const useBubbleBelowArrow = (side === 'bottom');
  const VIEWPORT_GAP = 16; // Min gap from viewport edges so bubbles are never cut off
  const ARROW_TARGET_GAP = 30; // 30px gap between arrow and target for all layouts
  const ARROW_LEFT_EXTRA_SHIFT = 20; // Extra 20px shift left when arrow points from left to right

  {
    // Remove all placement classes, add current
    arrow.classList.remove('tutorial-arrow-from-right', 'tutorial-arrow-from-top', 'tutorial-arrow-from-bottom', 'tutorial-bubble-below-arrow');
    if (side !== 'left') arrow.classList.add(`tutorial-arrow-from-${side}`);
    if (useBubbleBelowArrow) arrow.classList.add('tutorial-bubble-below-arrow');

    // Position arrow anchor at target with 30px gap; step.offsetX/offsetY add to the base gap; modalOverlayOffsetY for step 22 (confirm modal)
    const stepOffsetY = (useModalOverlay && step.modalOverlayOffsetY !== undefined) ? step.modalOverlayOffsetY : (step.offsetY ?? 0);
    const stepOffsetX = (useModalOverlay && step.modalOverlayOffsetX !== undefined) ? step.modalOverlayOffsetX : (step.offsetX ?? 0);
    let offsetX, offsetY;
    if (side === 'left') {
      offsetX = -ARROW_TARGET_GAP - ARROW_LEFT_EXTRA_SHIFT + stepOffsetX;
      offsetY = stepOffsetY;
    } else if (side === 'right') {
      offsetX = ARROW_TARGET_GAP + stepOffsetX;
      offsetY = stepOffsetY;
    } else if (side === 'top') {
      offsetX = stepOffsetX;
      offsetY = -ARROW_TARGET_GAP + stepOffsetY;
    } else {
      offsetX = stepOffsetX;
      offsetY = ARROW_TARGET_GAP + stepOffsetY;
    }
    if (side === 'right') {
      arrow.style.left = `${rect.right + offsetX}px`;
      arrow.style.top = `${rect.top + rect.height / 2 + offsetY}px`;
    } else if (side === 'top') {
      arrow.style.left = `${rect.left + rect.width / 2 + offsetX}px`;
      arrow.style.top = `${rect.top + offsetY}px`;
    } else if (side === 'bottom') {
      arrow.style.left = `${rect.left + rect.width / 2 + offsetX}px`;
      arrow.style.top = `${rect.bottom + offsetY}px`;
    } else {
      arrow.style.left = `${rect.left + offsetX}px`;
      arrow.style.top = `${rect.top + rect.height / 2 + offsetY}px`;
    }
    arrow.style.display = 'flex';
    arrow.setAttribute('aria-hidden', 'false');
  }

  let displayMessage = (useModalOverlay ? effectiveMessage : step.message) || '';
  // Hover vs click tower-select wording (e.g. steps 7 and 11)
  if (!useModalOverlay && step.messageClickMode) {
    displayMessage =
      CONFIG.TOWER_SELECT_MODE === 'click' ? step.messageClickMode : step.message;
  }
  const displayStepNumber = useModalOverlay ? stepIndex + 2 : stepIndex + 1;  // Step 22 when modal overlay (step 21 = click shield, step 22 = confirm)
  {
    const bubble = arrow.querySelector('.tutorial-speech-bubble');
    const bubbleText = bubble?.querySelector('.tutorial-speech-bubble-text');
    const bubbleBtn = bubble?.querySelector('#tutorialArrowContinueBtn');
    const stepIndicatorEl = bubble?.querySelector('.tutorial-step-indicator');
    if (bubbleText) setTutorialSpeechText(bubbleText, displayMessage);
    if (stepIndicatorEl) stepIndicatorEl.textContent = `STEP ${displayStepNumber}/${TUTORIAL_STEPS.length}`;
    if (bubbleBtn) {
      if (step.buttonText) {
        setChevronButtonLabel(bubbleBtn, step.buttonText);
        bubbleBtn.style.display = '';
      } else {
        bubbleBtn.style.display = 'none';
      }
    }
    if (bubble && rect) {
      bubble.style.display = (displayMessage || step.buttonText) ? '' : 'none';
      bubble.style.transform = '';
      // Constrain bubble to viewport so it never gets cut off (min 10px gap)
      const ARROW_SIZE = 48;
      const GAP = 12;
      if (side === 'right') {
        const spaceRight = window.innerWidth - rect.right - ARROW_SIZE - GAP - VIEWPORT_GAP;
        bubble.style.maxWidth = `${Math.min(350, Math.max(220, spaceRight))}px`;
      } else if (side === 'left') {
        const spaceLeft = rect.left - GAP - VIEWPORT_GAP;
        bubble.style.maxWidth = `${Math.min(350, Math.max(220, spaceLeft))}px`;
      } else {
        /* top/bottom: the overflow shift below keeps it on screen and the notch follows the pointer */
        const maxBubble = window.innerWidth - VIEWPORT_GAP * 2;
        bubble.style.maxWidth = `${Math.min(350, Math.max(220, maxBubble))}px`;
      }
    }
    // Shift bubble synchronously when it would overflow viewport (must run same frame so not overwritten)
    if (bubble && (displayMessage || step.buttonText)) {
      fitCheebryCornerWrap(bubble);
      void bubble.offsetHeight; // Force reflow so getBoundingClientRect is accurate
      const bubbleRect = bubble.getBoundingClientRect();
      let shiftX = 0;
      let shiftY = 0;
      const cheebryBleedX = 12;
      const cheebryBleedY = 28;
      if (bubbleRect.left < VIEWPORT_GAP) {
        shiftX += VIEWPORT_GAP - bubbleRect.left;
      }
      if (bubbleRect.right > window.innerWidth - VIEWPORT_GAP - cheebryBleedX) {
        shiftX -= bubbleRect.right - (window.innerWidth - VIEWPORT_GAP - cheebryBleedX);
      }
      if (bubbleRect.top < VIEWPORT_GAP) {
        shiftY += VIEWPORT_GAP - bubbleRect.top;
      }
      if (bubbleRect.bottom > window.innerHeight - VIEWPORT_GAP - cheebryBleedY) {
        shiftY -= bubbleRect.bottom - (window.innerHeight - VIEWPORT_GAP - cheebryBleedY);
      }
      if (shiftX !== 0 || shiftY !== 0) {
        bubble.style.transform = `translate(${shiftX}px, ${shiftY}px)`;
      }
      const tailShift = side === 'left' || side === 'right' ? shiftY : shiftX;
      bubble.style.setProperty('--tail-shift', `${tailShift}px`);
    }
    // Replay the entrance whenever the step (or its modal-overlay variant) changes.
    const enterKey = `${stepIndex}|${useModalOverlay ? 1 : 0}`;
    if (arrow.dataset.enterKey !== enterKey) {
      arrow.dataset.enterKey = enterKey;
      arrow.classList.remove('tutorial-enter');
      void arrow.offsetWidth;
      arrow.classList.add('tutorial-enter');
    }
  }

  // Step 6 & 9: show hex indicator at placement hex (step 10 has targetHex only, no hex indicator)
  const hexIndicator = document.getElementById('tutorialHexIndicator');
  if (hexIndicator) {
    const hexForIndicator = step.placementHex;
    if (hexForIndicator) {
      const canvas = document.getElementById('gameCanvas');
      const renderer = gameState.renderer;
      if (canvas && renderer) {
        const { x, y } = axialToPixel(hexForIndicator.q, hexForIndicator.r);
        const canvasRect = canvas.getBoundingClientRect();
        // worldToScreen accounts for camera zoom
        const hexScreen = renderer.worldToScreen
          ? renderer.worldToScreen(x, y)
          : { x: x + renderer.offsetX, y: y + renderer.offsetY };
        const hexRect = {
          left: canvasRect.left + hexScreen.x,
          top: canvasRect.top + hexScreen.y,
          width: 0,
          height: 0,
          right: canvasRect.left + hexScreen.x,
          bottom: canvasRect.top + hexScreen.y
        };
        const hexSide = 'bottom'; // Arrow from bottom, pointing up at hex
        hexIndicator.classList.remove('tutorial-arrow-from-right', 'tutorial-arrow-from-top', 'tutorial-arrow-from-bottom');
        hexIndicator.classList.add(`tutorial-arrow-from-${hexSide}`);
        const hOffsetX = 0;
        const hOffsetY = ARROW_TARGET_GAP;
        hexIndicator.style.left = `${hexRect.left + hexRect.width / 2 + hOffsetX}px`;
        hexIndicator.style.top = `${hexRect.bottom + hOffsetY}px`;
        hexIndicator.style.display = 'flex';
        hexIndicator.classList.remove('tutorial-hex-indicator-with-bubble');
      } else {
        hexIndicator.style.display = 'none';
      }
    } else {
      hexIndicator.style.display = 'none';
    }
  }
}

/**
 * Exit tutorial mode - restore autosave if we had one, otherwise go to wave 1-1 placement.
 * Unlocks map scrolling (tutorialMode = false) and re-centers the map.
 */
async function exitTutorialMode() {
  gameState.tutorialMode = false; // Unlock map scrolling (wheel + edge scroll)
  lastTutorialAutoScrollStep = -1;
  document.body.classList.remove(
    'tutorial-mode',
    'tutorial-steps-complete',
    'tutorial-step-20',
    'tutorial-step-21',
    'tutorial-step-powerups',
    'tutorial-step-bottom-powerup',
    'tutorial-upgrade-select',
    'tutorial-upgrade-power',
    'tutorial-upgrade-range',
    'tutorial-upgrade-confirm',
    'tutorial-movement-continue'
  );
  document.querySelectorAll('.tutorial-allowed').forEach(el => el.classList.remove('tutorial-allowed'));
  document.querySelectorAll('.tutorial-disabled').forEach(el => el.classList.remove('tutorial-disabled'));
  gameState.tutorialShieldApplyOnlyPathTower = false;
  gameState.tutorialShieldApplyPathTowerHex = null;
  setTutorialProgress(getTutorialProgress());
  saveTutorialState(gameState);
  const container = document.getElementById('tutorialButtonsContainer');
  if (container) container.style.display = 'none';
  const arrow = document.getElementById('tutorialArrow');
  if (arrow) arrow.style.display = 'none';
  const hexIndicator = document.getElementById('tutorialHexIndicator');
  if (hexIndicator) hexIndicator.style.display = 'none';
  const centeredBubble = document.getElementById('tutorialCenteredBubble');
  if (centeredBubble) centeredBubble.style.display = 'none';
  const shieldOverlay = document.getElementById('tutorialShieldOverlay');
  if (shieldOverlay) shieldOverlay.style.display = 'none';
  const waterTankBubble = document.getElementById('tutorialWaterTankBubble');
  if (waterTankBubble) waterTankBubble.style.display = 'none';
  gameState.tutorialStep28ResumeClicked = false;
  gameState.tutorialStep36ResumeClicked = false;
  gameState.tutorialBombClusterStarted = false;
  gameState.tutorialBombClusterReady = false;
  gameState.tutorialBombClusterEnsured = false;
  gameState.tutorialBombResumeClicked = false;
  gameState.tutorialBombBlastAdvancing = false;
  gameState.tutorialBombPlacementHex = null;
  gameState.tutorialStep50ScrolledToBomb = false;
  gameState.tutorialWaterPressureScrolled = false;

  if (gameState.tutorialModeHadAutosave) {
    const loadedData = await loadGame(null);
    if (loadedData) {
      applyLoadedState(gameState, loadedData);
      saveUserSettings();
      gameState.tutorialModeHadAutosave = false;

      const shouldBePlacementPhase = gameState.wave.isPlacementPhase ||
        (!gameState.wave.isActive && !gameState.wave.isScenario);

      const resumedRewardModal = resumePendingRewardModalsAfterLoad(gameState.waveSystem);
      if (!resumedRewardModal) {
        if (shouldBePlacementPhase && !gameState.wave.isActive && gameState.waveSystem) {
          gameState.wave.isPlacementPhase = true;
          gameState.waveSystem.startPlacementPhase({ skipDigSiteGeneration: true, skipDungeonGeneration: true });
        } else {
          const startWaveBtn = document.getElementById('startWaveBtn');
          if (startWaveBtn) startWaveBtn.remove();
          const backToPlacementBtn = document.getElementById('backToPlacementModalBtn');
          if (backToPlacementBtn) backToPlacementBtn.remove();
          const clearAllBtn = document.getElementById('clearAllItemsBtn');
          if (clearAllBtn) clearAllBtn.remove();
          const pauseBtn = document.getElementById('pauseBtn');
          if (pauseBtn) pauseBtn.style.display = 'block';
        }
      }
      gameState.waveSystem?.updateClearAllButtonVisibility?.();

      if (window.updateUI) window.updateUI();
      if (window.updateInventory) window.updateInventory();
      if (window.updateShop) window.updateShop();
      if (window.updatePowerUpPanel) window.updatePowerUpPanel();
      if (window.updateTempPowerUpPanel) window.updateTempPowerUpPanel();
      pauseGameWithAudio();
      if (gameState.loadedWithActiveWave && window.AudioManager) {
        window.AudioManager.setMusicPaused(true);
        window.AudioManager.playAmbient();
      }
      if (window.syncPauseButton) window.syncPauseButton();
      centerMapOnScreen();
    } else {
      gameState.tutorialModeHadAutosave = false;
      if (gameState.waveSystem) gameState.waveSystem.startPlacementPhase();
      if (window.updateUI) window.updateUI();
      if (window.updateInventory) window.updateInventory();
      if (window.updateShop) window.updateShop();
      if (window.updatePowerUpPanel) window.updatePowerUpPanel();
      if (window.updateTempPowerUpPanel) window.updateTempPowerUpPanel();
      centerMapOnScreen();
    }
  } else {
    // No autosave: start fresh game (clear tutorial map) and center camera
    startNewGame({ skipStoryAndEnterPlacement: true });
  }
}

/**
 * Open story screen
 */
function openStoryScreen() {
  const storyScreenModal = document.getElementById('storyScreenModal');
  if (storyScreenModal) {
    storyPanelAnimating = false;
    currentStoryPanel = 1; // Reset to first panel
    openModalOverlay(storyScreenModal);
    showStoryPanel(1);
    updateStoryScreenUI();
    // Re-process text-wave elements after modal is visible (defer so layout is computed; animations may not start when parent was display:none during init)
    requestAnimationFrame(() => {
      processTextWaveElements(storyScreenModal, true);
    });
  }
}

/**
 * Update story screen UI (skip button visibility, show tutorial toggle state)
 */
function updateStoryScreenUI() {
  const storySkipBtn = document.getElementById('storySkipBtn');
  if (storySkipBtn) {
    storySkipBtn.style.display = getHasPlayedBefore() ? '' : 'none';
  }
  const showTutorialToggle = document.getElementById('storyShowTutorialToggle');
  if (showTutorialToggle) {
    showTutorialToggle.checked = getShowTutorialPreference();
  }
  updateStoryTutorialFlourish();
}

/** "Try it" callout: only when the tutorial toggle is off and this player has never finished it. */
function updateStoryTutorialFlourish() {
  const panel = document.getElementById('storyPanel5');
  const toggle = document.getElementById('storyShowTutorialToggle');
  if (!panel) return;
  const tutorialOn = toggle ? toggle.checked : getShowTutorialPreference();
  panel.classList.toggle('story-tutorial-callout-visible', !tutorialOn && !hasCompletedTutorial());
}

/**
 * Close story screen and start game (either tutorial mode or placement phase)
 * @param {Object} opts - Options
 * @param {boolean} opts.skipTutorial - If true (e.g. when user clicked Skip), go straight to placement
 */
function closeStoryScreenAndStart(opts = {}) {
  setStoryVortexFxActive(false);
  setStorySpawnerFxActive(false);
  setStoryCollectiblesFxActive(false);
  setStoryTowerFxActive(false);
  const storyScreenModal = document.getElementById('storyScreenModal');
  const mapProgressionModal = document.getElementById('mapProgressionModal');
  const showTutorial = opts.skipTutorial ? false : getShowTutorialPreference();
  const storyActive = storyScreenModal?.classList.contains('active');

  const hidePauseBtn = () => {
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) pauseBtn.style.display = 'none';
  };

  const beginGameAfterStory = () => {
    setHasPlayedBefore();
    document.body.classList.remove('game-not-started');
    if (showTutorial) {
      void enterTutorialMode();
      hidePauseBtn();
    } else if (gameState.waveSystem) {
      gameState.waveSystem.startPlacementPhase();
      hidePauseBtn();
    }
  };

  const useMapProgressionCrossfade =
    storyActive &&
    !showTutorial &&
    shouldShowMapProgressionGate(gameState) &&
    gameState.waveSystem;

  if (useMapProgressionCrossfade) {
    setHasPlayedBefore();
    document.body.classList.remove('game-not-started');
    gameState.waveSystem.startPlacementPhase({ deferPlacementUI: true });
    hidePauseBtn();

    crossfadeModalOverlays(storyScreenModal, () => {
      gameState.waveSystem.openPlacementPhaseUI();
    }, {
      toEl: mapProgressionModal,
      onDone: () => {
        storyScreenModal?.setAttribute('aria-hidden', 'true');
      },
    });
    return;
  }

  if (storyActive) {
    closeModalOverlay(storyScreenModal, { onDone: beginGameAfterStory });
  } else {
    beginGameAfterStory();
  }
}

/**
 * Show a specific story panel with fade transition (matches game modal content fades).
 * @param {number} panelNumber
 */
function showStoryPanel(panelNumber) {
  if (panelNumber < 1 || panelNumber > 5) return;
  if (storyPanelAnimating) return;

  const nextPanel = document.getElementById(`storyPanel${panelNumber}`);
  if (!nextPanel) return;

  const prevNum = currentStoryPanel;
  const prevPanel =
    prevNum >= 1 && prevNum <= 5 ? document.getElementById(`storyPanel${prevNum}`) : null;
  const prevVisible =
    prevPanel &&
    prevPanel !== nextPanel &&
    (prevPanel.classList.contains('story-panel-visible') ||
      prevPanel.classList.contains('story-panel-fade-in'));

  const reducedMotion = prefersReducedModalMotion();
  const crossfadeMs = Math.max(STORY_PANEL_FADE_IN_MS, STORY_PANEL_FADE_OUT_MS);

  const finishReveal = ({ releaseAnimating = true } = {}) => {
    nextPanel.classList.remove('story-panel-fade-in');
    nextPanel.classList.add('story-panel-visible');
    nextPanel.style.removeProperty('display');
    nextPanel.style.removeProperty('z-index');
    currentStoryPanel = panelNumber;
    setStoryVortexFxActive(panelNumber === 2);
    setStorySpawnerFxActive(panelNumber === 2);
    setStoryCollectiblesFxActive(panelNumber === 4);
    setStoryTowerFxActive(panelNumber === 3);
    if (panelNumber === 3) {
      nextPanel.querySelectorAll('.story-tower-icon--spin').forEach((img) => {
        if (typeof window.alignInventorySpinTurretPivot === 'function') {
          delete img.dataset.pivotAligned;
          window.alignInventorySpinTurretPivot(img);
        }
      });
    }
    if (releaseAnimating) storyPanelAnimating = false;
    const storyScreenModal = document.getElementById('storyScreenModal');
    if (storyScreenModal?.classList.contains('active')) {
      requestAnimationFrame(() => {
        processTextWaveElements(nextPanel, true);
      });
    }
  };

  const revealNext = (onRevealDone) => {
    const done = onRevealDone ?? (() => finishReveal());
    nextPanel.style.removeProperty('display');
    nextPanel.classList.remove('story-panel-fade-out', 'story-panel-visible');
    // Start panel FX as soon as the panel is shown (incl. during fade-in)
    setStoryVortexFxActive(panelNumber === 2);
    setStorySpawnerFxActive(panelNumber === 2);
    setStoryCollectiblesFxActive(panelNumber === 4);
    setStoryTowerFxActive(panelNumber === 3);
    setStoryChronicleChapter(panelNumber);
    const skipInauguralPanelOneSfx =
      !storyFirstPanelRevealDone && panelNumber === 1;
    if (skipInauguralPanelOneSfx) {
      storyFirstPanelRevealDone = true;
    } else if (typeof window !== 'undefined' && window.AudioManager) {
      window.AudioManager.playSFX('story_screen');
    }
    if (reducedMotion) {
      nextPanel.classList.remove('story-panel-fade-in');
      done();
      return;
    }
    nextPanel.classList.add('story-panel-fade-in');
    void nextPanel.offsetWidth;
    window.setTimeout(done, STORY_PANEL_FADE_IN_MS);
  };

  if (prevNum === panelNumber && nextPanel.classList.contains('story-panel-visible')) {
    return;
  }

  storyPanelAnimating = true;

  if (prevVisible) {
    if (reducedMotion) {
      prevPanel.classList.remove('story-panel-visible', 'story-panel-fade-in', 'story-panel-fade-out');
      prevPanel.style.display = 'none';
      revealNext();
      storyPanelAnimating = false;
      return;
    }
    prevPanel.classList.remove('story-panel-fade-in');
    prevPanel.classList.add('story-panel-fade-out');
    revealNext(() => finishReveal({ releaseAnimating: false }));
    window.setTimeout(() => {
      prevPanel.classList.remove('story-panel-visible', 'story-panel-fade-out');
      prevPanel.style.display = 'none';
      prevPanel.style.removeProperty('z-index');
    }, STORY_PANEL_FADE_OUT_MS);
    window.setTimeout(() => {
      storyPanelAnimating = false;
    }, crossfadeMs);
    return;
  }

  for (let i = 1; i <= 5; i++) {
    if (i === panelNumber) continue;
    const panel = document.getElementById(`storyPanel${i}`);
    if (!panel) continue;
    panel.style.display = 'none';
    panel.classList.remove('story-panel-visible', 'story-panel-fade-in', 'story-panel-fade-out');
    panel.style.removeProperty('z-index');
  }
  revealNext();
}

/**
 * Setup story screen controls
 */
function setupStoryScreen() {
  initStoryChronicle();
  const storyScreenModal = document.getElementById('storyScreenModal');
  const storyScreenContainer = storyScreenModal?.querySelector('.story-screen-container');
  const storySkipBtn = document.getElementById('storySkipBtn');
  const storyShowTutorialToggle = document.getElementById('storyShowTutorialToggle');
  
  // Show tutorial toggle - persist preference
  if (storyShowTutorialToggle) {
    storyShowTutorialToggle.addEventListener('change', (e) => {
      setShowTutorialPreference(e.target.checked);
      updateStoryTutorialFlourish();
    });
  }
  
  // Click anywhere on the container to advance
  if (storyScreenContainer) {
    storyScreenContainer.addEventListener('click', (e) => {
      // Don't advance if clicking skip, next, back, or toggle
      if (e.target === storySkipBtn || e.target.closest('.story-skip-btn') ||
          e.target.classList.contains('story-next-btn') || e.target.closest('.story-next-btn') ||
          e.target.classList.contains('story-back-btn') || e.target.closest('.story-back-btn') ||
          e.target.closest('.story-tutorial-toggle') || e.target.closest('.toggle-switch')) {
        return;
      }
      
      // Advance to next panel
      if (currentStoryPanel < 5) {
        currentStoryPanel++;
        showStoryPanel(currentStoryPanel);
      } else {
        // Last panel - close and start game
        closeStoryScreenAndStart();
      }
    });
  }
  
  // Back button handlers (panels 2 and 3)
  document.querySelectorAll('.story-back-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentStoryPanel > 1) {
        currentStoryPanel--;
        showStoryPanel(currentStoryPanel);
      }
    });
  });
  
  // Next button handlers for each panel
  document.querySelectorAll('.story-next-btn').forEach((btn, index) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (index < 4) {
        // Panels 1–4 - go to next panel
        currentStoryPanel = index + 2;
        showStoryPanel(currentStoryPanel);
      } else {
        // Panel 5 - start game
        closeStoryScreenAndStart();
      }
    });
  });
  
  // Skip button (goes straight to placement, bypassing tutorial)
  if (storySkipBtn) {
    storySkipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeStoryScreenAndStart({ skipTutorial: true });
    });
  }
}

/**
 * Load a scenario
 * @param {string} scenarioName - Name of the scenario to load
 */
function loadScenario(scenarioName) {
  forceCloseItemReveal();
  hideGameOverReturnButton();

  const scenario = getScenarioByName(scenarioName);
  if (!scenario) {
    console.error('Scenario not found:', scenarioName);
    return;
  }
  
  // Pause game
  if (window.gameLoop) {
    window.gameLoop.pause();
  }
  gameState.isPaused = true;
  gameState.pausedByPlayer = false;
  gameState.loadedWithActiveWave = false;
  
  // Reset game state
  gameState.gameOver = false;
  sessionManualSaveSlot = null;
  sessionLoadedFromSlot = undefined;
  gameState.isUpgradeSelectionMode = false;
  gameState.isBundleReceiptMode = false;
  forceCloseDungeonRewardOverlay(gameState);
  document.body.classList.remove('upgrade-selection-mode');
  gameState.isTowerSellbackMode = false;
  document.body.classList.remove('tower-sellback-selection-mode');
  setRepairSelectionMode(false);
  setPartsRecycleMode(false);
  gameState.destroyedTowersThisWave = 0;
  gameState.totalFiresExtinguished = 0; // Reset fires extinguished counter
  gameState.selectedTowerId = null;
  gameState.placementPreview = null;
  gameState.tickCount = 0;
  gameState.scenarioUnlockedItems = null; // Clear scenario unlocks when not in scenario
  startMetaProgressionRunSnapshot(gameState);
  
  // Re-enable pause button
  let pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) {
    pauseBtn.disabled = false;
    pauseBtn.style.opacity = '1';
    pauseBtn.style.cursor = 'var(--cursor-default)';
  }
  
  // Re-enable start wave button if it exists
  let startWaveBtn = document.getElementById('startWaveBtn');
  if (startWaveBtn) {
    startWaveBtn.disabled = false;
    startWaveBtn.style.opacity = '1';
    startWaveBtn.style.cursor = 'var(--cursor-default)';
  }
  let backToPlacementBtn = document.getElementById('backToPlacementModalBtn');
  if (backToPlacementBtn) {
    backToPlacementBtn.disabled = false;
    backToPlacementBtn.style.opacity = '1';
    backToPlacementBtn.style.cursor = 'var(--cursor-default)';
  }

  // Reset player state
  // Set XP based on startingLevel if specified, otherwise use xp field (for backwards compatibility)
  if (scenario.startingLevel !== undefined) {
    // Calculate XP required to reach the specified starting level
    gameState.player.xp = getLevelThreshold(scenario.startingLevel);
    gameState.player.level = getPlayerLevel(gameState.player.xp);
  } else {
    // Use legacy xp field for backwards compatibility
    gameState.player.xp = scenario.xp !== undefined ? scenario.xp : 0;
    gameState.player.level = getPlayerLevel(gameState.player.xp);
  }
  gameState.player.currency = CONFIG.DEBUG_MODE ? 99999 : (scenario.currency !== undefined ? scenario.currency : CONFIG.STARTING_CURRENCY);
  gameState.player.upgradePlans = 0;
  gameState.player.specialtyPlans = 0;
  gameState.player.superchargers = 0;
  gameState.player.towerSupercharges = {};
  gameState.player.specialties = { time: 0, power: 0, money: 0, health: 0 };
  gameState.player.accoladeTierRewards = null;
  gameState.player.specialtyTimeMilestonePowerUps = null;
  gameState.player.specialtyPowerMilestonePowerUps = null;
  ensureSpecialtyMilestoneRewards(gameState);
  gameState.player.movementTokens = 0;
  gameState.player.movementTokensPurchased = 0;
  gameState.player.partsVouchersPurchased = 0;
  gameState.player.upgradePlansPurchased = 0;
  gameState.player.townHealthUpgradesPurchased = 0;
  gameState.player.treeJuice = 0;
  gameState.player.timepiece = 0;
  gameState.player.towerRepairsPurchased = 0;
  gameState.player.towerSellbacksPurchased = 0;
  gameState.player.shieldPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  gameState.player.suppressionBombPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  gameState.player.empPurchases = 0;
  gameState.player.hexelixirPurchases = 0;
  gameState.player.timepiecePurchases = 0;
  gameState.player.runShopPricePasses = [];
  gameState.player.upgradePlanPriceLocked = null;
  gameState.player.townUpgradePriceLocked = null;
  gameState.player.towerRepairPriceLocked = null;
  gameState.player.shieldPriceLockedByLevel = null;
  gameState.player.suppressionBombPriceLockedByLevel = null;
  gameState.player.shieldBundlePriceLocked = null;
  gameState.player.suppressionBundlePriceLocked = null;
  gameState.player.powerUpPriceLockedById = null;
  gameState.player.powerUpPriceLockCountById = null;
  gameState.player.towerPurchasesByType = {};
  gameState.player.towerPriceLockedByType = null;
  gameState.player.powerUpsPurchased = {};
  gameState.player.towerSellbacks = 0;
  gameState.player.towerRepairs = 0;
  gameState.player.partsVouchers = 0;
  gameState.player.tokenVouchers = 0;
  gameState.player.inventory = {
    purchasedTowers: scenario.inventory.towers || [],
    purchasedSuppressionBombs: scenario.inventory.suppressionBombs || [],
    purchasedShields: scenario.inventory.shields || [],
    storedTowers: [],
    collectedArtifactIds: scenario.inventory.collectedArtifactIds || [],
    seenCollectedArtifactIds: [...(scenario.inventory.collectedArtifactIds || [])],
    loanedArtifactIds: [],
    artifactTraderWants: null,
    artifactTraderWantsRevealed: false,
    artifactTraderAcknowledgedIds: [],
    artifactTraderCompletedTrades: [],
    sixagons: 0,
    hexalonSamples: 0,
  };
  gameState.player.seenShopItems = new Set();
  gameState.player.newlyUnlockedItems = new Set();
  gameState.player.announcedUnlocks = new Set();
  gameState.player.itemRevealsSeen = new Set();
  gameState.isMovementTokenMode = false;
  gameState.movementTokenOrigins = null;
  gameState.movementTokenStoredTowerIds = [];
  gameState.movementTokenIdRemap = null;
  gameState.movementTokenAvailableAtStart = 0;
  if (typeof document !== 'undefined') {
    document.body.classList.remove('movement-token-mode');
  }
  window.hideMovementInstructions?.();
  
  // Reset town
  gameState.townLevel = 1;
  
  // Set town health from scenario (or use default)
  if (gameState.gridSystem && scenario.townHealth !== undefined) {
    gameState.gridSystem.setTownHealth(scenario.townHealth);
  } else if (gameState.gridSystem) {
    // Use default town health if not specified
    gameState.gridSystem.setTownHealth(CONFIG.TOWN_HEALTH_BASE);
  }
  
  // Reset wave state (scenarios are single wave; duration per scenario)
  const scenarioWaveDuration = scenario.waveDuration ?? CONFIG.SCENARIO_WAVE_DURATION;
  gameState.wave.number = 1;
  gameState.wave.timeRemaining = scenarioWaveDuration;
  gameState.wave.untimedSurvival = false;
  gameState.wave.survivalElapsed = 0;
  gameState.wave.scenarioWaveDuration = scenarioWaveDuration;
  gameState.wave.isActive = false;
  gameState.wave.isPlacementPhase = true;
  gameState.wave.isScenario = true; // Mark as scenario mode
  gameState.wave.scenarioNumber = scenario.number; // Store scenario number
  gameState.wave.scenarioName = scenario.name; // Store scenario name
  gameState.wave.forceDungeonEmpty = !!scenario.forceDungeonEmpty;
  gameState.wave.lastStarResult = null;
  gameState.wave.dungeonsFloodedThisGroup = 0;
  gameState.dungeonEmptyChanceReductionByLevel = {};
  gameState.groupFeatStreaks = emptyGroupFeatStreaks();
  gameState.groupFeatAwardCounts = emptyGroupFeatStreaks();
  gameState.groupFeatAwardEarnedTotal = emptyGroupFeatStreaks();
  gameState.groupFeatStreakPeaks = emptyGroupFeatStreaks();
  gameState.groupFeatStreakLog = emptyGroupFeatStreakLog();
  gameState.wave.currentGroup = 1;
  gameState.wave.waveInGroup = 1;
  if (gameState.waveSystem) {
    gameState.waveSystem.currentWaveGroup = 1;
    gameState.waveSystem.waveInGroup = 1;
  }
  
  // Set unlocked items for this scenario
  gameState.scenarioUnlockedItems = scenario.unlockedItems || [];
  
  // Clear all systems
  if (gameState.gridSystem) {
    gameState.gridSystem.reset();
  }
  
  if (gameState.fireSystem) {
    gameState.fireSystem.clearAllFires();
  }
  
  if (gameState.towerSystem) {
    gameState.towerSystem.clearAllTowers();
  }
  
  if (gameState.suppressionBombSystem) {
    gameState.suppressionBombSystem.clearAllSuppressionBombs();
    gameState.empSystem?.clearAllEmps?.();
    gameState.hexelixirSystem?.clearAllHexelixirs?.();
  }
  if (gameState.sixagonSystem) {
    gameState.sixagonSystem.clearAll();
  }
  
  if (gameState.waterTankSystem) {
    gameState.waterTankSystem.clearAllWaterTanks();
  }
  
  if (gameState.tempPowerUpItemSystem) {
    gameState.tempPowerUpItemSystem.clearAllItems();
  }
  
  if (gameState.mysteryItemSystem) {
    gameState.mysteryItemSystem.clearAllItems();
  }
  
  if (gameState.currencyItemSystem) {
    gameState.currencyItemSystem.clearAllItems();
  }

  if (gameState.burningVaultSystem) {
    gameState.burningVaultSystem.clearAllItems();
  }

  if (gameState.dungeonEntranceSystem) {
    forceCloseDungeonRewardOverlay(gameState);
    gameState.dungeonEntranceSystem.clearAllItems();
  }

  if (gameState.vortexSystem) {
    gameState.vortexSystem.clearAllItems();
  }

  if (gameState.artifactSystem) {
    gameState.artifactSystem.clearAllItems();
  }
  gameState.hexalonSampleSystem?.resetRun?.();
  
  if (gameState.digSiteSystem) {
    gameState.digSiteSystem.clearAllDigSites();
  }
  
  // Clear fire spawners (scenarios use explicit spawners, not random generation)
  if (gameState.fireSpawnerSystem) {
    gameState.fireSpawnerSystem.clearSpawners();
  }
  
  // Clear temporary power-ups
  if (gameState.player.tempPowerUps) {
    gameState.player.tempPowerUps = [];
  }
  
  // Load paths
  if (gameState.pathSystem && scenario.paths) {
    // Convert scenario paths to format expected by setPathHexes
    const pathsWithColors = scenario.paths.map((path, index) => {
      return path.map(hex => ({
        ...hex,
        pathColor: gameState.pathSystem.getPathColor(index)
      }));
    });
    gameState.pathSystem.currentPaths = pathsWithColors;
    gameState.gridSystem.setPathHexes(pathsWithColors);
  }
  
  // Load water tanks (optional type: water_bucket | water_tank | water_vat)
  if (gameState.waterTankSystem && scenario.waterTanks) {
    scenario.waterTanks.forEach(tank => {
      const typeId = tank.type || tank.typeId;
      gameState.waterTankSystem.spawnWaterTank(tank.q, tank.r, typeId ? { typeId } : {});
    });
  }

  // Level 1 entrance (or any scripted entrance) before placement, so the wave's
  // random opener sees an active dungeon and leaves it in place.
  if (gameState.dungeonEntranceSystem && scenario.dungeonEntrances) {
    scenario.dungeonEntrances.forEach(dungeon => {
      gameState.dungeonEntranceSystem.spawnDungeonEntrance(dungeon.q, dungeon.r, {
        level: dungeon.level ?? 1,
        health: dungeon.health,
        maxHealth: dungeon.maxHealth,
        skipSpawnBounce: true,
        playSpawnSfx: false,
        notifyAppear: false,
      });
    });
  }

  // Load vortexes after paths so path position resolves
  if (gameState.vortexSystem && scenario.vortexes) {
    scenario.vortexes.forEach(vortex => {
      gameState.vortexSystem.spawnVortex(vortex.q, vortex.r, {
        level: vortex.level,
        isFast: vortex.isFast === true,
      });
    });
  }

  // Towers already on the map (useStoredTower so range/power come from the scenario, not defaults)
  if (gameState.towerSystem && scenario.placedTowers) {
    scenario.placedTowers.forEach(tower => {
      gameState.towerSystem.placeTower(
        tower.q,
        tower.r,
        tower.direction ?? 0,
        tower.type || 'jet',
        true,
        {
          rangeLevel: tower.rangeLevel ?? 1,
          powerLevel: tower.powerLevel ?? 1,
        }
      );
    });
  }

  if (gameState.comboSystem) {
    gameState.comboSystem.pending = [];
    gameState.comboSystem.vortexPending = [];
    gameState.comboSystem.lastEventTime = 0;
    gameState.comboSystem.batchStartTime = 0;
    gameState.comboSystem.vortexLastEventTime = 0;
  }
  
  // Load fires
  if (gameState.fireSystem && scenario.fires) {
    scenario.fires.forEach(fire => {
      gameState.fireSystem.igniteHex(fire.q, fire.r, fire.fireType, true); // isSpawn: true for scenario fires
    });
  }
  
  // Load fire spawners (scenarios use explicit spawners, not random generation)
  if (gameState.fireSpawnerSystem && scenario.fireSpawners) {
    scenario.fireSpawners.forEach(spawner => {
      gameState.fireSpawnerSystem.placeSpawner(spawner.q, spawner.r, spawner.spawnerType);
    });
    // Update currentSpawners array to match the placed spawners
    gameState.fireSpawnerSystem.currentSpawners = scenario.fireSpawners.map(sp => ({
      q: sp.q,
      r: sp.r,
      spawnerType: sp.spawnerType
    }));
  }
  
  // Close game over modal if it's open
  const gameOverModal = document.getElementById('gameOverModal');
  if (gameOverModal) {
    closeModalOverlay(gameOverModal, { skipAnimation: true });
  }
  gameState.waveSystem?.dismissFinalStandModal?.(null, { skipAnimation: true });
  gameOverScreenIsFinalStand = false;
  
  document.body.classList.remove('game-not-started'); // Show game UI
  // Close splash screen when scenario is loaded
  closeSplashScreen();

  // Update UI
  if (window.updateUI) {
    window.updateUI();
  }

  if (window.updateInventory) {
    window.updateInventory();
  }

  // Start placement phase
  if (gameState.waveSystem) {
    gameState.waveSystem.startPlacementPhase();
  }
  
  // Hide pause button during placement phase (Start Wave button will be shown instead)
  pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) {
    pauseBtn.style.display = 'none';
  }
}

  // Switch between tabs
function switchTab(tabName, skipIfAlreadyActive = false) {
  // Disable shop tab when in upgrade mode
  if ((gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode) && tabName === 'shop') {
    return;
  }
  if (skipIfAlreadyActive) {
    const activeTab = document.querySelector('.tab-button.active');
    if (activeTab && activeTab.dataset.tab === tabName) return;
  }

  // Update tab buttons
  document.querySelectorAll('.tab-button').forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.tab === tabName) {
      btn.classList.add('active');
    }
  });
  
  // Update tab content
  document.querySelectorAll('.tab-content').forEach(content => {
    content.classList.remove('active');
  });
  
  const targetTab = tabName === 'shop' ? 'shopTab' : 'inventoryTab';
  const tabElement = document.getElementById(targetTab);
  if (tabElement) {
    tabElement.classList.add('active');
  }
  
  // If switching to shop, update shop and mark all unlocked items as seen
  if (tabName === 'shop') {
    updateShop();
  }

  if (tabName === 'inventory') {
    updateInventory();
  }
  
  // If switching to shop, mark all unlocked items as seen
}

function switchShopSubTab(subTabName, skipIfAlreadyActive = false) {
  const shopRoot = document.getElementById('shopTab');
  if (!shopRoot) return;

  if (skipIfAlreadyActive) {
    const activeBtn = shopRoot.querySelector('.shop-sub-tab-button.active');
    if (activeBtn && activeBtn.dataset.shopSubTab === subTabName) return;
  }

  // Update sub-tab buttons
  shopRoot.querySelectorAll('.shop-sub-tab-button').forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.shopSubTab === subTabName) {
      btn.classList.add('active');
    }
  });
  
  // Update sub-tab content
  shopRoot.querySelectorAll('.shop-sub-tab-content').forEach(content => {
    content.classList.remove('active');
  });
  
  const targetSubTab = `shopSubTab${subTabName.charAt(0).toUpperCase() + subTabName.slice(1)}`;
  const subTabElement = document.getElementById(targetSubTab);
  if (subTabElement) {
    subTabElement.classList.add('active');
  }
  
  // Update the shop content for the selected sub-tab
  updateShop();
}

function switchInventorySubTab(subTabName, skipIfAlreadyActive = false) {
  const root = document.getElementById('inventoryTab');
  if (!root) return;
  if ((gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode) && subTabName === 'artifacts') return;

  if (skipIfAlreadyActive) {
    const activeBtn = root.querySelector('.shop-sub-tab-button.active[data-inventory-sub-tab]');
    if (activeBtn && activeBtn.dataset.inventorySubTab === subTabName) return;
  }

  root.querySelectorAll('.shop-sub-tab-button[data-inventory-sub-tab]').forEach((btn) => {
    btn.classList.remove('active');
    if (btn.dataset.inventorySubTab === subTabName) {
      btn.classList.add('active');
    }
  });

  root.querySelectorAll('.shop-sub-tab-content').forEach((content) => {
    content.classList.remove('active');
  });

  const cap = subTabName.charAt(0).toUpperCase() + subTabName.slice(1);
  const subTabElement = document.getElementById(`inventorySubTab${cap}`);
  if (subTabElement) {
    subTabElement.classList.add('active');
  }

  if (subTabName === 'artifacts') {
    markCollectedArtifactsAsSeen();
  }

  updateInventory();
}

// Mark all currently visible unlocked shop items as seen
function markAllUnlockedItemsAsSeen() {
  markAllVisibleUnlockedShopItemsAsSeen(gameState);
  updateInventoryBadge();
}

// Clear newly unlocked status for an item (called on hover, purchase, or tab switch)
function clearNewlyUnlockedStatus(itemType) {
  if (gameState.player.newlyUnlockedItems && gameState.player.newlyUnlockedItems.has(itemType)) {
    gameState.player.newlyUnlockedItems.delete(itemType);
    // Update shop to remove visual effects
    updateShop();
  }
}

// Clear all newly unlocked statuses (called when switching to inventory tab)
function clearAllNewlyUnlockedStatuses() {
  if (gameState.player.newlyUnlockedItems) {
    gameState.player.newlyUnlockedItems.clear();
    // Update shop to remove visual effects
    updateShop();
  }
}

// Toggle pause
function togglePause() {
  if (gameState.momentReel?.playing) return;
  if (gameState.isPaused) {
    resumeGameWithAudio({ force: true });
    gameState.isPaused = false;
  } else {
    window.AudioManager?.playSFX('pause');
    gameState.pausedByPlayer = true;
    pauseGameWithAudio({ loop: 'ambient' });
    gameState.isPaused = true;
  }
  if (window.syncPauseButton) window.syncPauseButton();
}

/**
 * Check if there are any towers that can be upgraded
 * @returns {boolean} True if any tower has upgrade slots available
 */
function checkIfUpgradesAvailable() {
  if (!gameState.towerSystem) return false;
  
  const towers = Array.from(gameState.towerSystem.towers.values());
  return towers.some(tower => canTowerBeUpgraded(gameState, tower));
}

/**
 * Handle upgrade plan click
 */
function handleUpgradePlanClick() {
  if (gameState.isTowerSellbackMode || gameState.isMovementTokenMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode) return;

  const hasPlans = (gameState.player.upgradePlans || 0) > 0;
  
  if (!hasPlans) {
    return; // Should not be clickable, but just in case
  }
  
  // Play upgrade plans sound
  AudioManager.playSFX('upgrade_plans');

  pauseGameWithAudio({ loop: 'upgrade' });
  
  // Trigger upgrade phase manually (will pause if not already paused and show upgrade modal)
  if (gameState.progressionSystem) {
    gameState.progressionSystem.triggerManualUpgradePhase();
  }
}

/**
 * Handle movement token click — enter movement mode to reposition towers during a wave.
 */
async function handleMovementTokenClick() {
  if (gameState.isUpgradeSelectionMode || gameState.isTowerSellbackMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode) return;
  if (isMovementTokenSellbackPickerBlocked(gameState)) return;

  const hasTokens = (gameState.player.movementTokens || 0) > 0;
  if (!hasTokens) return;

  if (window.AudioManager) window.AudioManager.playSFX('button1');

  // Only usable during an active wave
  if (!gameState.wave.isActive) {
    if (gameState.notificationSystem) {
      gameState.notificationSystem.showToast('Movement tokens can only be used during a wave.', 3000, 'neutral', { critical: true });
    }
    return;
  }

  // Check if there are any items placed on the map
  const towers = gameState.towerSystem?.getAllTowers() || [];
  const suppressionBombs = gameState.suppressionBombSystem?.getAllSuppressionBombs() || [];
  const waterTanks = gameState.waterTankSystem?.getAllWaterTanks() || [];
  
  if (towers.length === 0 && suppressionBombs.length === 0 && waterTanks.length === 0) {
    if (gameState.notificationSystem) {
      gameState.notificationSystem.showToast('There are no items currently placed on the map.', 3000, 'neutral', { critical: true });
    }
    return;
  }

  pauseGameWithAudio({ loop: 'upgrade' });
  
  // Sync pause button to show "Resume" since game is paused
  if (window.syncPauseButton) {
    window.syncPauseButton();
  }

  const confirmed = await showConfirmModal({
    title: 'Movement Token',
    message:
      'Reposition towers on the map during a wave.<br><br><span style="color: #8aa0c8; font-size: 13px;">Right-click to store towers in inventory</span>',
    messageIsHtml: true,
    confirmText: 'Continue',
    cancelText: 'Cancel',
  });

  if (confirmed) {
    window.setMovementTokenMode?.(true);
    window.syncCancelMovementButton?.();
    updateInventory();
    updateUI();
    return;
  }

  // Cancelled confirm: only auto-resume if the player had not already paused manually
  resumeUnlessPausedByPlayer({ withAudio: false });
  if (window.syncPauseButton) window.syncPauseButton();
}

function getBrokenInventoryTowers() {
  const broken = [];
  (gameState.player.inventory.storedTowers || []).forEach((tower) => {
    if (tower?.broken) broken.push(tower);
  });
  (gameState.player.inventory.purchasedTowers || []).forEach((tower) => {
    if (tower?.broken) broken.push(tower);
  });
  return broken;
}

function buildRepairAllButtonContent(spend) {
  const wrap = document.createElement('span');
  wrap.className = 'repair-all-btn-content';
  wrap.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;';

  const label = document.createElement('span');
  label.textContent = 'Repair All';
  label.style.whiteSpace = 'nowrap';

  const supplies = document.createElement('img');
  supplies.src = 'assets/images/items/repair.png';
  supplies.alt = '';
  supplies.style.cssText = 'width:28px;height:auto;image-rendering:pixelated;flex:0 0 auto;';

  const count = document.createElement('span');
  count.className = 'modal-luckiest-figure';
  count.textContent = `x${spend}`;
  count.style.color = '#9ae6b4';

  wrap.append(label, supplies, count);
  return wrap;
}

/** Supplies → trade arrow → grid of the towers a Repair All confirm will restore. */
function buildRepairAllTowersIconHtml(towers) {
  const n = towers.length;
  if (n <= 0) return '';
  const cols = Math.min(3, n);
  const gap = 20;
  const slot = 64;
  // Icon box is 48px; turrets spill past it. Scale so that spill stays inside the slot.
  const scale = 0.9;
  const icons = towers.map((tower) => {
    const html = createTowerIconHTML(
      tower.type || 'jet',
      tower.rangeLevel || 1,
      tower.powerLevel || 1,
      false,
      true,
      { playerInventory: true }
    );
    return `<div class="repair-all-tower" style="width:${slot}px;height:${slot}px"><div class="repair-all-tower-art" style="transform:scale(${scale})">${html}</div></div>`;
  }).join('');
  return `<div class="repair-all-exchange">
      <img class="repair-all-exchange-supplies" src="assets/images/items/repair.png" alt="" />
      ${tutorialPointerArrowOuterHtml({ direction: 'right', className: 'repair-all-exchange-arrow', sizePx: 60 })}
      <div class="repair-all-tower-grid" style="grid-template-columns:repeat(${cols}, ${slot}px);gap:${gap}px;">${icons}</div>
    </div>`;
}

function repairBrokenTowersWithSupplies(towers, count) {
  const kits = gameState.player.towerRepairs || 0;
  const spend = Math.min(Math.max(0, Math.floor(Number(count) || 0)), kits, towers.length);
  if (spend <= 0) return 0;

  for (let i = 0; i < spend; i++) {
    towers[i].broken = false;
  }
  gameState.player.towerRepairs = kits - spend;
  setRepairSelectionMode(false);
  gameState.runStats?.recordShopPurchase?.('tower_repair', { consumedInventoryKits: spend });

  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('repair1');
    window.AudioManager.playSFX('repair2');
  }

  gameState.notificationSystem?.showToast(
    spend === 1 ? 'Tower repaired!' : `${spend} towers repaired!`,
    3500,
    'positive'
  );

  resumeUnlessPausedByPlayer({ withAudio: false });
  if (window.syncPauseButton) window.syncPauseButton();
  updateInventory();
  updateUI();
  return spend;
}

async function handleRepairKitClick() {
  if (gameState.isUpgradeSelectionMode || gameState.isMovementTokenMode || gameState.isTowerSellbackMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode) return;

  const kits = gameState.player.towerRepairs || 0;
  if (kits <= 0) return;

  const brokenTowers = getBrokenInventoryTowers();
  if (brokenTowers.length <= 0) {
    gameState.notificationSystem?.showToast('You have no broken towers in inventory.', 3500, 'neutral', { critical: true });
    return;
  }

  const repairAllSpend = Math.min(kits, brokenTowers.length);
  const offerRepairAll = brokenTowers.length > 1 && kits > 1;

  if (window.AudioManager) window.AudioManager.playSFX('button1');

  pauseGameWithAudio({ loop: 'upgrade' });
  if (window.syncPauseButton) window.syncPauseButton();

  const confirmed = await showConfirmModal({
    title: 'Repair a tower?',
    message: 'Click a broken tower in your inventory to restore it.',
    confirmText: 'Select tower',
    cancelText: 'Cancel',
    extraConfirmText: offerRepairAll ? 'Repair All' : null,
    extraConfirmButtonClass: 'cta-green',
    extraConfirmButtonContent: offerRepairAll ? buildRepairAllButtonContent(repairAllSpend) : null,
    extraConfirmValue: 'repair-all',
    cancelBelowActions: offerRepairAll,
    itemIcon: `<img src="assets/images/items/repair.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
    pinDialogRight: true,
  });

  if (confirmed === 'repair-all') {
    const latestBroken = getBrokenInventoryTowers();
    const spend = Math.min(gameState.player.towerRepairs || 0, latestBroken.length);
    if (spend <= 0) {
      resumeUnlessPausedByPlayer({ withAudio: false });
      if (window.syncPauseButton) window.syncPauseButton();
      return;
    }
    const kitsNow = gameState.player.towerRepairs || 0;
    const supplyWord = spend === 1 ? 'Repair Supply' : 'Repair Supplies';
    const reallyRepairAll = await showConfirmModal({
      title: 'Spend all repair supplies?',
      message: kitsNow > spend
        ? `Spend ${spend} ${supplyWord} to repair every broken tower.`
        : `Spend all ${spend} ${supplyWord} to repair as many broken towers as possible.`,
      confirmText: 'Repair All',
      confirmButtonClass: 'cta-green repair-all-confirm-btn',
      confirmButtonContent: buildRepairAllButtonContent(spend),
      cancelText: 'Cancel',
      itemIcon: buildRepairAllTowersIconHtml(latestBroken.slice(0, spend)),
      pinDialogRight: true,
    });
    if (!reallyRepairAll) {
      resumeUnlessPausedByPlayer({ withAudio: false });
      if (window.syncPauseButton) window.syncPauseButton();
      return;
    }
    repairBrokenTowersWithSupplies(latestBroken, spend);
    return;
  }

  if (!confirmed) {
    resumeUnlessPausedByPlayer({ withAudio: false });
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }

  setRepairSelectionMode(true);
  if (window.syncPauseButton) window.syncPauseButton();
  updateInventory();
  updateUI();
}

/**
 * @param {'stored'|'purchased'} kind
 * @param {number} index
 */
function destroyBrokenTowerFromInventory(kind, index) {
  const list =
    kind === 'stored'
      ? gameState.player.inventory.storedTowers
      : gameState.player.inventory.purchasedTowers;
  const tower = list?.[index];
  if (!tower?.broken) return;

  list.splice(index, 1);

  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('destroyed_dig_site');
  }

  gameState.notificationSystem?.showToast('Tower permanently destroyed', 3500, 'warning', { critical: true });

  if (window.updateInventory) window.updateInventory();
  if (window.updateUI) window.updateUI();
}

/**
 * Broken inventory tower click: keep repair toast, then offer permanent destroy.
 * @param {'stored'|'purchased'} kind
 * @param {number} index
 */
async function promptDestroyBrokenInventoryTower(kind, index) {
  const list =
    kind === 'stored'
      ? gameState.player.inventory.storedTowers
      : gameState.player.inventory.purchasedTowers;
  const tower = list?.[index];
  if (!tower?.broken) return;

  const hasRepairSupplies = (gameState.player.towerRepairs || 0) > 0;
  if (!hasRepairSupplies) {
    gameState.notificationSystem?.showToast?.('Tower needs repaired!', 3000, 'neutral', { critical: true });
  }

  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('button1');
  }

  const towerIconHtml =
    typeof window.createTowerIconHTML === 'function'
      ? window.createTowerIconHTML(
          tower.type || 'jet',
          tower.rangeLevel || 1,
          tower.powerLevel || 1,
        )
      : '';

  const hasPartsVoucherRecycleHint =
    kind === 'stored' && (gameState.player.partsVouchers || 0) > 0;
  const destroyLead = hasRepairSupplies
    ? 'Repair this tower with Repair Supplies, or permanently destroy it and remove it from your inventory.'
    : 'Permanently destroy this tower and remove it from your inventory.';
  const destroyMessage = hasPartsVoucherRecycleHint
    ? `${destroyLead}<div style="color:#ff4444;font-size:14px;line-height:1.45;margin-top:12px;">You're about to destroy this tower. To recycle it for currency instead, click your Parts Voucher in inventory.</div>`
    : destroyLead;

  const brokenTowerIconHtml = `<div style="display:flex;align-items:center;justify-content:center;transform:scale(1.05);filter:grayscale(0.8);position:relative;">
      ${towerIconHtml}
      <img src="assets/images/misc/hammer.png" style="position:absolute;right:-8px;bottom:-4px;width:28px;height:auto;image-rendering:pixelated;" alt="" />
    </div>`;
  const repairExchangeIconHtml = `<div style="display:flex;align-items:center;justify-content:center;gap:10px;">
      <img src="assets/images/items/repair.png" style="width: 64px; height: auto; image-rendering: pixelated;" alt="" />
      ${tutorialPointerArrowOuterHtml({ direction: 'right', sizePx: 60 })}
      <div style="display:flex;align-items:center;justify-content:center;transform:scale(1.05);margin-left:15px;position:relative;filter:grayscale(0.8);">
        ${towerIconHtml}
        <img src="assets/images/misc/hammer.png" style="position:absolute;right:-8px;bottom:-4px;width:28px;height:auto;image-rendering:pixelated;" alt="" />
      </div>
    </div>`;

  const result = await showConfirmModal({
    title: hasRepairSupplies ? 'Repair Tower?' : 'Destroy tower?',
    message: destroyMessage,
    messageIsHtml: hasPartsVoucherRecycleHint,
    confirmText: 'Destroy',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-red',
    extraConfirmText: hasRepairSupplies ? 'Repair' : null,
    extraConfirmButtonClass: 'cta-green',
    extraConfirmValue: 'repair',
    extraConfirmBeforePrimary: true,
    cancelBelowActions: hasRepairSupplies,
    pinDialogRight: true,
    itemIcon: hasRepairSupplies ? repairExchangeIconHtml : brokenTowerIconHtml,
  });

  if (result === 'repair') {
    applyTowerRepairFromInventory(kind, index);
    return;
  }
  if (!result) return;

  const stillThere = list?.[index];
  if (!stillThere?.broken) return;

  const reallyDestroy = await showConfirmModal({
    title: 'Destroy this tower?',
    message: 'This cannot be undone. The tower will be permanently removed from your inventory.',
    confirmText: 'Destroy',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-red',
    pinDialogRight: true,
    stackChoicesVertical: true,
    itemIcon: `<div style="display:flex;align-items:center;justify-content:center;transform:scale(1.05);filter:grayscale(0.8);position:relative;">
      ${towerIconHtml}
      <img src="assets/images/misc/hammer.png" style="position:absolute;right:-8px;bottom:-4px;width:28px;height:auto;image-rendering:pixelated;" alt="" />
    </div>`,
  });

  if (reallyDestroy) {
    destroyBrokenTowerFromInventory(kind, index);
  }
}

function applyTowerRepairFromInventory(kindOrIndex, maybeIndex) {
  const kind = kindOrIndex === 'purchased' || kindOrIndex === 'stored' ? kindOrIndex : 'stored';
  const index = kindOrIndex === 'purchased' || kindOrIndex === 'stored' ? maybeIndex : kindOrIndex;
  const list =
    kind === 'purchased'
      ? gameState.player.inventory.purchasedTowers
      : gameState.player.inventory.storedTowers;
  const tower = list?.[index];
  if (!tower?.broken) return;
  const kits = gameState.player.towerRepairs || 0;
  if (kits <= 0) return;

  gameState.player.towerRepairs = kits - 1;
  tower.broken = false;
  setRepairSelectionMode(false);

  gameState.runStats?.recordShopPurchase?.('tower_repair', { consumedInventoryKits: 1 });

  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('repair1');
    window.AudioManager.playSFX('repair2');
  }

  gameState.notificationSystem?.showToast('Tower repaired!', 3500, 'positive');

  resumeUnlessPausedByPlayer({ withAudio: false });
  if (window.syncPauseButton) window.syncPauseButton();
  updateInventory();
  updateUI();
}

async function handlePartsVoucherClick() {
  if (gameState.isUpgradeSelectionMode || gameState.isMovementTokenMode || gameState.isTowerSellbackMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode) return;

  const vouchers = gameState.player.partsVouchers || 0;
  if (vouchers <= 0) return;

  if (gameState.wave.isActive) {
    gameState.notificationSystem?.showToast('You can only recycle towers between waves', 3500, 'warning', { critical: true });
    return;
  }

  if (getBrokenInventoryTowers().length <= 0) {
    gameState.notificationSystem?.showToast('No broken towers to recycle', 3500, 'warning', { critical: true });
    return;
  }

  if (window.AudioManager) window.AudioManager.playSFX('button1');

  pauseGameWithAudio({ loop: 'upgrade' });
  if (window.syncPauseButton) window.syncPauseButton();

  const confirmed = await showConfirmModal({
    title: 'Recycle a tower?',
    message: 'Click a broken tower in your inventory to recycle it for parts value.',
    confirmText: 'Select tower',
    cancelText: 'Cancel',
    itemIcon: `<img src="assets/images/items/parts_voucher.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
  });

  if (!confirmed) {
    resumeUnlessPausedByPlayer({ withAudio: false });
    if (window.syncPauseButton) window.syncPauseButton();
    return;
  }

  setPartsRecycleMode(true);
  if (window.syncPauseButton) window.syncPauseButton();
  updateInventory();
  updateUI();
}

function ensureBrokenTowerPartsValue(tower) {
  if (!tower) return 100;
  const existing = Math.floor(Number(tower.partsValue));
  if (Number.isFinite(existing) && existing > 0) return existing;
  const value = gameState.towerSystem?.rollBrokenTowerPartsValue?.() ?? 100;
  tower.partsValue = value;
  return value;
}

function applyPartsVoucherFromInventory(kindOrIndex, maybeIndex, maybeFloatingTarget = null) {
  const kind = kindOrIndex === 'purchased' || kindOrIndex === 'stored' ? kindOrIndex : 'stored';
  const index = kindOrIndex === 'purchased' || kindOrIndex === 'stored' ? maybeIndex : kindOrIndex;
  const floatingTarget = kindOrIndex === 'purchased' || kindOrIndex === 'stored'
    ? maybeFloatingTarget
    : maybeIndex;

  if (gameState.wave.isActive) {
    gameState.notificationSystem?.showToast('You can only recycle towers between waves', 3500, 'warning', { critical: true });
    return;
  }
  const list =
    kind === 'purchased'
      ? gameState.player.inventory.purchasedTowers
      : gameState.player.inventory.storedTowers;
  const tower = list?.[index];
  if (!tower?.broken) return;
  const vouchers = gameState.player.partsVouchers || 0;
  if (vouchers <= 0) return;

  const partsValueBase = ensureBrokenTowerPartsValue(tower);
  const partsValue = applyCurrencyGainBonuses(partsValueBase, gameState);
  gameState.player.partsVouchers = vouchers - 1;
  list.splice(index, 1);
  gameState.player.currency = (gameState.player.currency || 0) + partsValue;
  setPartsRecycleMode(false);

  gameState.runStats?.recordShopPurchase?.('parts_voucher', { consumedInventoryVouchers: 1, partsValue });

  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('earn');
  }
  if (floatingTarget) {
    createModalFloatingText(floatingTarget, `+$${partsValue}`, '#00FF88', 48, 1.6875, 40, -45);
  }
  gameState.notificationSystem?.showToast(`Recycled tower for $${partsValue}.`, 3500, 'positive');

  resumeUnlessPausedByPlayer({ withAudio: false });
  if (window.syncPauseButton) window.syncPauseButton();
  updateInventory();
  updateUI();
}

function getTotalTowerCountForSellback() {
  const placed = gameState.towerSystem?.getAllTowers()?.length || 0;
  const stored = gameState.player.inventory?.storedTowers?.length || 0;
  const purchased = gameState.player.inventory?.purchasedTowers?.length || 0;
  return placed + stored + purchased;
}

async function handleTowerSellbackClick() {
  if (gameState.isUpgradeSelectionMode || gameState.isMovementTokenMode || gameState.isTowerSellbackMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode) return;

  const hasSellbacks = (gameState.player.towerSellbacks || 0) > 0;
  if (!hasSellbacks) return;

  if (window.AudioManager) window.AudioManager.playSFX('button1');

  if (getTotalTowerCountForSellback() === 0) {
    gameState.notificationSystem?.showToast?.('No towers available', 3000, 'neutral', { critical: true });
    return;
  }

  pauseGameWithAudio({ loop: 'upgrade' });
  if (window.syncPauseButton) {
    window.syncPauseButton();
  }

  gameState.inputHandler?.enterTowerSellbackMode?.();
  updateInventory();
  updateUI();
}

// Tracks whether a rAF is already queued for the per-frame updateUI chain so direct
// callers (there are ~80 across the codebase) don't each spawn their own perpetuating
// chain. Without this guard, every direct updateUI() call added a fresh rAF that also
// reschedules itself — N direct calls → N concurrent updateUI loops running every
// frame, with each loop replicating to the next frame. That's why opening/closing the
// sidebar (or any small interaction) was progressively tanking FPS: each interaction
// compounded one more concurrent UI-refresh pipeline.
let _updateUIRafScheduled = false;

// The self-perpetuating rAF chain used to run the FULL updateUI DOM pass at 60 Hz.
// Only the smoothed meters (XP / grove HP fills) and the score count-up actually
// need per-frame animation; everything else (counters, classList toggles, dozens of
// textContent writes) is visually identical at 10 Hz. Direct updateUI() calls still
// do a full pass instantly.
const UPDATE_UI_FULL_PASS_INTERVAL_MS = 100;
let _updateUILastFullPassAt = 0;

/** rAF chain body: full HUD pass at ~10 Hz, smoothed bars every frame in between. */
function _updateUIChainFrame() {
  _updateUIRafScheduled = false;
  if (performance.now() - _updateUILastFullPassAt >= UPDATE_UI_FULL_PASS_INTERVAL_MS) {
    updateUI(); // full pass; reschedules the chain itself
    return;
  }
  updateSmoothedUiBars();
  if (!gameState.isPaused && !_updateUIRafScheduled) {
    _updateUIRafScheduled = true;
    requestAnimationFrame(_updateUIChainFrame);
  }
}

/** Smooth a 0–1 UI meter. XP uses simple lerp (no coasting); HP can use rate-tracking. */
function smoothUiRatio(key, targetRatio, hintVelocity) {
  const renderer = gameState?.renderer;
  const clamped = Math.max(0, Math.min(1, Number(targetRatio) || 0));
  if (!renderer) return clamped;

  // XP fills in discrete chunks and wraps on level-up — coasting invents progress and can
  // stick the bar at 100% while the player is still on the previous level.
  const isXpMeter = key === 'ui-xp-bar' || key === 'ui-overlay-xp';
  if (isXpMeter) {
    if (typeof renderer.getAnimatedValue === 'function') {
      const smoothed = renderer.getAnimatedValue(key, clamped, renderer.deltaTime || 0.016);
      return Math.max(0, Math.min(1, smoothed));
    }
    return clamped;
  }

  if (typeof renderer.getLinearAnimatedValue !== 'function') return clamped;
  // Same settle window and clamp as the map grove bar (shared `hp-grove` key).
  const tickSec = 0.12;
  const opts = { clampUnitInterval: true };
  if (Number.isFinite(hintVelocity)) opts.hintVelocity = hintVelocity;
  const smoothed = renderer.getLinearAnimatedValue(
    key,
    clamped,
    renderer.deltaTime || 0.016,
    tickSec,
    opts
  );
  return Math.max(0, Math.min(1, smoothed));
}

/** Snap XP bar animators when the player levels (ratio wraps from ~1 → ~0). */
function resetXpBarAnimation(level) {
  const renderer = gameState?.renderer;
  if (!renderer) return;
  const prev = resetXpBarAnimation._lastLevel;
  resetXpBarAnimation._lastLevel = level;
  if (prev == null || prev === level) return;
  renderer.animatedValues?.delete?.('ui-xp-bar');
  renderer.animatedValues?.delete?.('ui-overlay-xp');
  renderer.linearAnimatedValues?.delete?.('ui-xp-bar');
  renderer.linearAnimatedValues?.delete?.('ui-overlay-xp');
}

/** Visual-only score readout for the top-left HUD. Actual `player.score` is unchanged. */
let _overlayScoreDisplay = 0;
let _overlayScoreReady = false;
let _overlayScoreLastMs = 0;

function updateOverlayScoreDisplay() {
  const overlayScore = document.getElementById('overlayScore');
  if (!overlayScore) return;

  const target = Math.max(0, Math.floor(Number(gameState.player?.score) || 0));
  const now = performance.now();

  if (!_overlayScoreReady) {
    _overlayScoreDisplay = target;
    _overlayScoreReady = true;
    _overlayScoreLastMs = now;
  } else if (target < Math.floor(_overlayScoreDisplay)) {
    _overlayScoreDisplay = target;
    _overlayScoreLastMs = now;
  } else if (target > _overlayScoreDisplay) {
    let dt = (now - _overlayScoreLastMs) / 1000;
    if (!(dt > 0) || dt > 0.25) dt = 1 / 60;
    _overlayScoreLastMs = now;
    const remaining = target - _overlayScoreDisplay;
    // Ease toward the real score (~0.4s to close most of a gap) with a floor rate so
    // small awards still tick through intermediate numbers instead of snapping.
    const step = Math.max(remaining * 6 * dt, Math.min(remaining, 36 * dt));
    _overlayScoreDisplay = Math.min(target, _overlayScoreDisplay + step);
    if (target - _overlayScoreDisplay < 0.5) _overlayScoreDisplay = target;
  } else {
    _overlayScoreLastMs = now;
  }

  const shown = Math.floor(_overlayScoreDisplay);
  setTextIfChanged(overlayScore, shown);
  overlayScore.classList.toggle('is-compact', String(shown).length > 6);
}

/**
 * Per-frame animated meters only: legacy XP bar, overlay XP bar, grove HP bar, score ticker.
 * These use smoothUiRatio / count-up and must run every frame for fluid fills; the rest of
 * the HUD is refreshed by the throttled full updateUI() pass.
 */
function updateSmoothedUiBars() {
  // Legacy XP bar
  const playerXP = document.getElementById('playerXP');
  const xpProgress = document.getElementById('xpProgress');
  if (playerXP && xpProgress) {
    const currentXP = gameState.player.xp;
    const level = gameState.player.level;
    resetXpBarAnimation(level);
    const nextLevelXP = getLevelThreshold(level + 1) || 999999;
    const prevLevelXP = getLevelThreshold(level) || 0;
    const progressXP = currentXP - prevLevelXP;
    const requiredXP = nextLevelXP - prevLevelXP;
    const rawPct = Math.max(0, Math.min(1, requiredXP > 0 ? progressXP / requiredXP : 0));
    const smoothPct = smoothUiRatio('ui-xp-bar', rawPct);

    setTextIfChanged(playerXP, currentXP);
    xpProgress.style.width = `${smoothPct * 100}%`;
  }

  // Overlay XP bar
  const overlayPlayerXP = document.getElementById('overlayPlayerXP');
  const overlayXpProgress = document.getElementById('overlayXpProgress');
  if (overlayPlayerXP && overlayXpProgress) {
    gameState.progressionSystem?.reconcilePlayerLevelFromXP?.();
    const currentXP = gameState.player.xp;
    const level = gameState.player.level;
    resetXpBarAnimation(level);
    const nextLevelXP = getLevelThreshold(level + 1) || 999999;
    const prevLevelXP = getLevelThreshold(level) || 0;
    const progressXP = currentXP - prevLevelXP;
    const requiredXP = nextLevelXP - prevLevelXP;
    const rawPct = Math.max(0, Math.min(1, requiredXP > 0 ? progressXP / requiredXP : 0));
    const smoothPct = smoothUiRatio('ui-overlay-xp', rawPct);

    setTextIfChanged(overlayPlayerXP, currentXP);
    overlayXpProgress.style.width = `${smoothPct * 100}%`;
  }

  // Grove HP bar
  const overlayTownHealth = document.getElementById('overlayTownHealth');
  const overlayHpProgress = document.getElementById('overlayHpProgress');
  const overlayHpContainer = overlayHpProgress?.closest?.('.overlay-hp-container');
  if (overlayTownHealth && overlayHpProgress && gameState.gridSystem) {
    const townCenter = gameState.gridSystem.getTownCenter();
    if (townCenter) {
      const maxHealth = Math.round(
        gameState.gridSystem.getCanonicalTownMaxHealth?.(gameState.townLevel) ??
          (townCenter.maxTownHealth || 1),
      );
      const rawHealth = Math.min(maxHealth, townCenter.townHealth || 0);
      const rawPct = maxHealth > 0 ? Math.min(1, Math.max(0, rawHealth / maxHealth)) : 0;
      const healthPercent = smoothUiRatio('hp-grove', rawPct);
      const currentHealth = Math.round(healthPercent * maxHealth);
      const groveHpColor = getHealthBarFillColor(healthPercent);

      setTextIfChanged(overlayTownHealth, `${currentHealth} / ${maxHealth}`);
      overlayHpProgress.style.width = `${healthPercent * 100}%`;
      overlayHpContainer?.style.setProperty('--grove-hp-color', groveHpColor);
      overlayHpContainer?.classList.toggle(
        'grove-on-fire',
        gameState.gridSystem.isAnyTownHexBurning?.(gameState.vortexSystem) ?? false,
      );
    } else if (overlayHpContainer) {
      overlayHpContainer.classList.remove('grove-on-fire');
    }
  } else if (overlayHpContainer) {
    overlayHpContainer.classList.remove('grove-on-fire');
  }

  updateOverlayScoreDisplay();
}

// Update UI with current game state
function updateUI() {
  _updateUILastFullPassAt = performance.now();

  // Wave number (for backwards compatibility)
  const waveNumber = document.getElementById('waveNumber');
  if (waveNumber) {
    setTextIfChanged(waveNumber, gameState.wave.number);
  }
  
  // Wave timer (for backwards compatibility)
  const waveTimer = document.getElementById('waveTimer');
  if (waveTimer) {
    setTextIfChanged(waveTimer, formatActiveWaveTimerText(gameState));
  }
  
  // Player level (for backwards compatibility)
  const playerLevel = document.getElementById('playerLevel');
  if (playerLevel) {
    setTextIfChanged(playerLevel, gameState.player.level);
  }
  
  // Smoothed meters (legacy XP, overlay XP, grove HP) — shared with the per-frame
  // rAF chain; see updateSmoothedUiBars.
  updateSmoothedUiBars();

  // Player Currency (for backwards compatibility)
  const playerCurrency = document.getElementById('playerCurrency');
  if (playerCurrency) {
    setTextIfChanged(playerCurrency, `$${gameState.player.currency || 0}`);
  }
  
  // Upgrade Plans (for backwards compatibility)
  const upgradePlans = document.getElementById('upgradeTokens');
  if (upgradePlans) {
    setTextIfChanged(upgradePlans, gameState.player.upgradePlans || 0);
    
    // Make clickable if player has at least 1 upgrade plan
    const hasPlans = (gameState.player.upgradePlans || 0) > 0;
    
    upgradePlans.classList.toggle('disabled', !hasPlans);
    upgradePlans.classList.toggle('clickable', hasPlans);
    if (hasPlans) upgradePlans.onclick = handleUpgradePlanClick;
  }
  
  // Fire count (for backwards compatibility)
  const fireCount = document.getElementById('fireCount');
  if (fireCount && gameState.gridSystem) {
    const stats = gameState.gridSystem.getStats();
    setTextIfChanged(fireCount, stats.burningHexes);
  }
  
  // Town status (for backwards compatibility)
  const homeStatus = document.getElementById('homeStatus');
  if (homeStatus && gameState.gridSystem) {
    const townCenter = gameState.gridSystem.getTownCenter();
    if (townCenter) {
      const healthPercent = Math.round(((townCenter.townHealth || 0) / (townCenter.maxTownHealth || 1)) * 100);
      
      if (gameState.gridSystem.isTownOnFire()) {
        setTextIfChanged(homeStatus, `${healthPercent}%`);
        homeStatus.style.color = healthPercent > 50 ? '#FFA500' : '#ff4500';
      } else {
        setTextIfChanged(homeStatus, `${healthPercent}%`);
        homeStatus.style.color = '#4CAF50';
      }
    }
  }
  
  // === OVERLAY PANELS ===

  // Wave group name pill above the minimap. Scenarios use the scenario name
  // so the pill still occupies the same slot as a campaign map name.
  const waveGroupNamePill = document.getElementById('waveGroupNamePill');
  if (waveGroupNamePill) {
    waveGroupNamePill.style.display = '';
    if (gameState.wave.isScenario) {
      setTextIfChanged(waveGroupNamePill, gameState.wave.scenarioName || 'Scenario');
    } else {
      const ws = gameState.waveSystem;
      const groupNumber =
        ws && typeof ws.getDisplayWaveGroupForEnvironment === 'function'
          ? ws.getDisplayWaveGroupForEnvironment()
          : ws
            ? ws.currentWaveGroup || 1
            : 1;
      setTextIfChanged(waveGroupNamePill, getWaveGroupName(groupNumber));
    }
  }
  
  // Top Left Overlay - Wave and Player Info
  // Combined Wave/Group display
  const overlayWaveGroupCombined = document.getElementById('overlayWaveGroupCombined');
  if (overlayWaveGroupCombined) {
    const labelText = overlayWaveGroupCombined.querySelector('.label-text');
    if (labelText) {
      if (gameState.tutorialMode) {
        setTextIfChanged(labelText, 'Tutorial');
      } else if (gameState.wave.isScenario) {
        const scenarioName = gameState.wave.scenarioName || 'Scenario';
        setTextIfChanged(labelText, scenarioName);
      } else {
        const groupNumber = gameState.waveSystem ? (gameState.waveSystem.currentWaveGroup || 1) : 1;
        const waveInGroup = gameState.waveSystem ? (gameState.waveSystem.waveInGroup || 1) : 1;
        const challengePrefix = gameState.rng?.mode === 'daily'
          ? 'Daily · '
          : gameState.rng?.mode === 'weekly'
            ? 'Weekly · '
            : '';
        setTextIfChanged(labelText, `${challengePrefix}Wave ${formatWaveGroupSlotDisplay(groupNumber, waveInGroup)}`);
      }
    }
  }

  const endlessBadge = document.getElementById('overlayEndlessModeBadge');
  if (endlessBadge) {
    const showEndless =
      !gameState.tutorialMode &&
      !gameState.wave.isScenario &&
      !!gameState.meta?.endlessMode &&
      !isSeededChallenge(gameState);
    setHiddenIfChanged(endlessBadge, !showEndless);
    setAttrIfChanged(endlessBadge, 'aria-hidden', showEndless ? 'false' : 'true');
  }

  const overlayWaveTimer = document.getElementById('overlayWaveTimer');
  if (overlayWaveTimer) {
    setTextIfChanged(overlayWaveTimer, formatActiveWaveTimerText(gameState));
    const tr = gameState.wave.timeRemaining;
    const low =
      gameState.wave.isActive &&
      !gameState.wave.untimedSurvival &&
      Number.isFinite(tr) &&
      tr <= 10;
    overlayWaveTimer.style.color = low ? '#ff0065' : 'white';
    overlayWaveTimer.classList.toggle('is-low', low);
  }
  
  const overlayPlayerLevel = document.getElementById('overlayPlayerLevel');
  if (overlayPlayerLevel) {
    setTextIfChanged(overlayPlayerLevel, gameState.player.level);
  }
  const overlayLevelHexImg = document.getElementById('overlayLevelHexImg');
  if (overlayLevelHexImg) {
    const tierPath = getLevelTierSpritePath(gameState.player.level);
    if (overlayLevelHexImg.dataset.levelTier !== tierPath) {
      overlayLevelHexImg.src = tierPath;
      overlayLevelHexImg.dataset.levelTier = tierPath;
    }
  }
  
  // (Overlay XP bar handled by updateSmoothedUiBars above.)

  // Top Right Overlay - Currency, Tokens, Fires, Town
  const overlayCurrency = document.getElementById('overlayCurrency');
  if (overlayCurrency) {
    setTextIfChanged(overlayCurrency, `$${gameState.player.currency || 0}`);
  }

  // Keep the compact floating top stats in sync (only writes when collapsed)
  updateFloatingTopStats();
  
  const overlayUpgradePlans = document.getElementById('overlayUpgradeTokens');
  if (overlayUpgradePlans) {
    setTextIfChanged(overlayUpgradePlans, gameState.player.upgradePlans || 0);
    
    // Remove clickability - plans are now clickable in inventory Items tab
    overlayUpgradePlans.classList.toggle('clickable', false);
    overlayUpgradePlans.onclick = null;
    overlayUpgradePlans.style.cursor = 'var(--cursor-default)';
    
    // Keep disabled styling when no plans (visual only, no interaction)
    const hasPlans = (gameState.player.upgradePlans || 0) > 0;
    overlayUpgradePlans.classList.toggle('disabled', !hasPlans);
  }

  const overlayMovementTokens = document.getElementById('overlayMovementTokens');
  if (overlayMovementTokens) {
    setTextIfChanged(overlayMovementTokens, gameState.player.movementTokens || 0);
    const hasMovementTokens = (gameState.player.movementTokens || 0) > 0;
    overlayMovementTokens.classList.toggle('disabled', !hasMovementTokens);
  }
  
  const overlayVortexCount = document.getElementById('overlayVortexCount');
  if (overlayVortexCount) {
    const vortexCount = gameState.vortexSystem?.getAllItems?.().length || 0;
    setTextIfChanged(overlayVortexCount, vortexCount);
    overlayVortexCount.style.color = vortexCount === 0 ? '#FFFFFF' : '#FFD700';
  }
  
  const overlayScore = document.getElementById('overlayScore');
  if (overlayScore) {
    updateOverlayScoreDisplay();
  }
  const overlayStarScore = document.getElementById('overlayStarScore');
  if (overlayStarScore) {
    const stars = getTotalStarsEarned(gameState);
    setTextIfChanged(overlayStarScore, stars);
    overlayStarScore.style.fontSize = stars >= 1000 ? '10px' : stars >= 100 ? '12px' : '13px';
  }

  // (Grove HP bar handled by updateSmoothedUiBars above.)

  const overlayFiresExtinguishedThisWave = document.getElementById('overlayFiresExtinguishedThisWave');
  if (overlayFiresExtinguishedThisWave && gameState.fireSystem) {
    const waveActive = !!gameState.wave?.isActive;
    const extinguishedCount = waveActive
      ? gameState.fireSystem.getTotalFiresExtinguishedThisWave?.() || 0
      : 0;
    setTextIfChanged(overlayFiresExtinguishedThisWave, extinguishedCount);
    overlayFiresExtinguishedThisWave.style.color =
      extinguishedCount === 0 ? '#FFFFFF' : '#FFD700';
  }

  const overlayWaveExtinguishPar = document.getElementById('overlayWaveExtinguishPar');
  if (overlayWaveExtinguishPar) {
    const waveNumber = Math.max(1, Math.floor(Number(gameState.wave?.number)) || 1);
    const par = getWaveExtinguishPar(waveNumber);
    setTextIfChanged(overlayWaveExtinguishPar, par.toLocaleString());
    const parMeter = document.getElementById('overlayParMeter');
    if (parMeter) {
      const done = gameState.wave?.isActive ? gameState.fireSystem?.getTotalFiresExtinguishedThisWave?.() || 0 : 0;
      const pct = par > 0 ? Math.min(1, done / par) : 0;
      const pctText = `${(pct * 100).toFixed(1)}%`;
      if (parMeter.dataset.pct !== pctText) {
        parMeter.dataset.pct = pctText;
        parMeter.style.setProperty('--par-pct', pctText);
      }
      parMeter.classList.toggle('is-met', par > 0 && done >= par);
    }
  }

  const overlayDungeonsFloodedThisGroup = document.getElementById('overlayDungeonsFloodedThisGroup');
  const overlayDigSiteCount = document.getElementById('overlayDigSiteCount');
  const overlayPlacedItems = document.getElementById('overlayPlacedItems');
  const mapTowersHeaderLabel = document.getElementById('mapTowersHeaderLabel');
  const towersCount = gameState.towerSystem?.getAllTowers?.().length || 0;
  if (overlayDungeonsFloodedThisGroup || overlayDigSiteCount || overlayPlacedItems || mapTowersHeaderLabel) {
    const waterTanksCount = gameState.waterTankSystem?.getAllWaterTanks?.().length || 0;
    const suppressionBombsCount = gameState.suppressionBombSystem?.getAllSuppressionBombs?.().length || 0;
    const tempItemsCount = gameState.tempPowerUpItemSystem?.getAllItems?.().length || 0;
    const itemsCount = waterTanksCount + suppressionBombsCount + tempItemsCount;
    const dungeonsFlooded = Math.max(0, Math.floor(Number(gameState.wave?.dungeonsFloodedThisGroup) || 0));
    if (overlayDungeonsFloodedThisGroup) {
      setTextIfChanged(overlayDungeonsFloodedThisGroup, dungeonsFlooded);
      overlayDungeonsFloodedThisGroup.style.color = dungeonsFlooded === 0 ? '#FFFFFF' : '#FFD700';
    }
    if (overlayDigSiteCount) {
      const digSiteCount = gameState.digSiteSystem?.getAllDigSites?.().filter((site) => site.isActive !== false).length || 0;
      setTextIfChanged(overlayDigSiteCount, digSiteCount);
      overlayDigSiteCount.style.color = digSiteCount === 0 ? '#FFFFFF' : '#FFD700';
    }
    if (mapTowersHeaderLabel) {
      setTextIfChanged(mapTowersHeaderLabel, String(towersCount));
    }
    const towerStatsHeaderBtn = document.getElementById('towerStatsHeaderBtn');
    if (towerStatsHeaderBtn) {
      setAttrIfChanged(towerStatsHeaderBtn, 'aria-label', `Map Towers (${towersCount})`);
    }
    if (overlayPlacedItems) {
      setTextIfChanged(overlayPlacedItems, itemsCount);
      // Set color to white if 0, yellow if > 0
      overlayPlacedItems.style.color = itemsCount === 0 ? '#FFFFFF' : '#FFD700';
    }
  }
  
  
  // Request next update — gated on _updateUIRafScheduled so we never have more than
  // one rAF chain alive at a time, even though many call sites invoke updateUI()
  // directly. The chain frame throttles full passes to ~10 Hz and only animates the
  // smoothed meters on in-between frames. See _updateUIChainFrame.
  if (!gameState.isPaused && !_updateUIRafScheduled) {
    _updateUIRafScheduled = true;
    requestAnimationFrame(_updateUIChainFrame);
  }
}

// Update shop and inventory displays
function updateInventory() {
  updateShop();
  updateInventoryTab();
  updateInventoryBadge();
}

// Helper function to create tower icon HTML (base + turret sprites for jet, spread, and bomber towers)
// Matches the exact rendering logic from the map
/**
 * Shift a spinning rain/pulsing inventory turret so CSS rotation matches the map:
 * pivot on the opaque-pixel center, not the PNG box. Does not modify image files.
 * @param {HTMLImageElement} img
 */
function alignInventorySpinTurretPivot(img) {
  if (!img || img.dataset.pivotAligned === '1') return;
  const renderer = (typeof gameState !== 'undefined' && gameState?.renderer) || window.gameState?.renderer;
  if (!renderer?.getSpriteOpaqueCenterOffset) return;
  if (!img.naturalWidth || !img.naturalHeight) return;
  const vis = renderer.getSpriteOpaqueCenterOffset(img);
  const size = Number(img.dataset.displaySize) || img.naturalWidth;
  const dx = vis.dx * (size / img.naturalWidth);
  const dy = vis.dy * (size / img.naturalHeight);
  img.style.left = `${-size / 2 - dx}px`;
  img.style.top = `${-size / 2 - dy}px`;
  img.dataset.pivotAligned = '1';
}

/** Shop purchase confirm modal — 2× tower preview (not the shop tile). */
function createTowerPurchaseConfirmIconHTML(towerType, rangeLevel = 1, powerLevel = 1) {
  return `<div class="modal-purchase-tower-icon">${createTowerIconHTML(
    towerType,
    rangeLevel,
    powerLevel,
    true,
    false,
    { isPurchaseConfirm: true }
  )}</div>`;
}

function createTowerIconHTML(towerType, rangeLevel = 1, powerLevel = 1, isShop = false, freezeTurretAnimation = false, options = {}) {
  const isPlayerInventory = options?.playerInventory === true;
  const isPurchaseConfirm = options?.isPurchaseConfirm === true;
  if (towerType === 'jet' || towerType === 'spread' || towerType === 'bomber' || towerType === 'charge' || towerType === 'rain' || towerType === 'pulsing' || towerType === 'sentinel' || towerType === 'perimeter') {
    const safePowerLevel = Math.min(4, Math.max(1, Math.floor(Number(powerLevel) || 1)));
    const safeRangeLevel = Math.min(4, Math.max(1, Math.floor(Number(rangeLevel) || 1)));
    const baseFilename = `${towerType}_power_${safePowerLevel}.png`;
    const turretFilename = `${towerType}_range_${safeRangeLevel}.png`;
    
    // Map rendering values (from renderer.js)
    const HEX_RADIUS = 40; // CONFIG.HEX_RADIUS
    // Base size: equal for all tower types, adjusted by power level
    let baseSizeMultiplier = 3.8709 * 0.5 * 0.9; // Base: 45% of original
    if (safePowerLevel === 2) {
      baseSizeMultiplier *= 0.85; // Reduce by 15%
    } else if (safePowerLevel === 3) {
      baseSizeMultiplier *= 0.9; // Reduce by 10%
    } else if (safePowerLevel === 4) {
      baseSizeMultiplier *= 1.2; // Increase by 20%
    }
    
    // Power level 1 sprites are 1×1 transparent placeholders — no visible base art
    const showBaseLayer = safePowerLevel > 1;
    
    const baseSizeMap = HEX_RADIUS * baseSizeMultiplier;
    
    // Inventory container size (card stays at 48px); purchase confirm modal uses 2×
    const containerSize = isShop && isPurchaseConfirm ? 96 : 48;
    
    // Graphics scale (reset to baseline, increased by 20% for inventory/shop)
    const graphicsScale = 2.52 * 1.2;
    
    // Scale factor: how much smaller the inventory is compared to map
    const scaleFactor = (containerSize / baseSizeMap) * graphicsScale;
    
    // Base size in inventory/shop (scaled proportionally)
    let baseSize = containerSize * graphicsScale * (baseSizeMultiplier / 3.8709);
    // Inventory (not shop): 25% larger bases + turrets
    if (!isShop) {
      baseSize *= 1.25;
    }
    
    // Check if tower is rotatable (jet, spread, bomber) or non-rotatable (rain, pulsing)
    const isRotatable = towerType === 'jet' || towerType === 'spread' || towerType === 'bomber' || towerType === 'charge';
    const isRainPulsingOrSentinel = towerType === 'rain' || towerType === 'pulsing' || towerType === 'sentinel';
    const isPerimeterCannon = towerType === 'perimeter';
    
    // Turret size multipliers: equal for all tower types (100% scale, reset to baseline)
    let baseTurretMultiplier = 1.84797223453125;
    
    // Spread towers: reduce by 20%, then increase by 5% (net: 16% smaller than baseline)
    if (towerType === 'spread') {
      baseTurretMultiplier *= 0.8; // Reduce by 20%
      baseTurretMultiplier *= 1.05; // Increase by 5% from current size
      
      // Spread range level 1: reduce by additional 20%
      if (rangeLevel === 1) {
        baseTurretMultiplier *= 0.8; // Reduce by 20%
      }
      // Spread range level 2: increase by 20%, then decrease by 5%, then decrease by 10%
      else if (rangeLevel === 2) {
        baseTurretMultiplier *= 1.2; // Increase by 20%
        baseTurretMultiplier *= 0.95; // Decrease by 5%
        baseTurretMultiplier *= 0.9; // Decrease by 10%
      }
      // Spread range level 3: increase by 10%, then increase by 5%, then decrease by 25%, then increase by 10%
      else if (rangeLevel === 3) {
        baseTurretMultiplier *= 1.1; // Increase by 10%
        baseTurretMultiplier *= 1.05; // Increase by 5%
        baseTurretMultiplier *= 0.75; // Decrease by 25%
        baseTurretMultiplier *= 1.1; // Increase by 10%
      }
      // Spread range level 4: increase by 3%, then increase by 25%
      else if (rangeLevel === 4) {
        baseTurretMultiplier *= 1.03; // Increase by 3%
        baseTurretMultiplier *= 1.25; // Increase by 25%
      }
    }
    
    // Jet range level 1: reduce by 15%
    if (towerType === 'jet' && rangeLevel === 1) {
      baseTurretMultiplier *= 0.85; // Reduce by 15%
    }
    
    // Jet range level 4: increase by 10%
    if (towerType === 'jet' && rangeLevel === 4) {
      baseTurretMultiplier *= 1.1; // Increase by 10%
    }
    
    // Bomber range level 1: reduce by 30%
    if (towerType === 'bomber' && rangeLevel === 1) {
      baseTurretMultiplier *= 0.7; // Reduce by 30%
    }
    // Bomber range level 2: reduce by 10%, then increase by 5% (net: 5.5% smaller)
    else if (towerType === 'bomber' && rangeLevel === 2) {
      baseTurretMultiplier *= 0.9; // Reduce by 10%
      baseTurretMultiplier *= 1.05; // Increase by 5% from current size
    }
    if (towerType === 'bomber' && (rangeLevel === 1 || rangeLevel === 2)) {
      baseTurretMultiplier *= 1.1; // Bomber levels 1–2: increase by 10%
    }
    if (towerType === 'bomber' && rangeLevel === 1) {
      baseTurretMultiplier *= 1.05; // Bomber level 1: another 5%
    }
    // Bomber range levels 3 and 4: keep as is (no change)

    // Rain and pulsing towers: reduce size by 15%, then increase by 10% (net: 6.5% smaller)
    if (towerType === 'charge') {
      baseTurretMultiplier = getChargeTurretHeightMultiplier(safeRangeLevel);
    } else if (towerType === 'sentinel') {
      baseTurretMultiplier = getSentinelTurretSizeMultiplier(safeRangeLevel);
    } else if (towerType === 'perimeter') {
      baseTurretMultiplier = getPerimeterTurretSizeMultiplier(safeRangeLevel);
    } else if (towerType === 'rain' || towerType === 'pulsing') {
      baseTurretMultiplier *= 0.85; // Reduce by 15%
      baseTurretMultiplier *= 1.1; // Increase by 10%
      
      // Range level 1: reduce by additional 20%
      if (safeRangeLevel === 1) {
        baseTurretMultiplier *= 0.8; // Reduce by 20%
      }
      // Range level 3: increase by 15%, then decrease by 10%, then increase by 8%
      else if (safeRangeLevel === 3) {
        baseTurretMultiplier *= 1.15; // Increase by 15%
        baseTurretMultiplier *= 0.9; // Decrease by 10%
        baseTurretMultiplier *= 1.08; // Increase by 8%
      }
      // Range level 4: increase by 25%, then another 10%, then decrease by 10%, then increase by 12%, then decrease by 5%
      else if (safeRangeLevel === 4) {
        baseTurretMultiplier *= 1.25; // Increase by 25%
        baseTurretMultiplier *= 1.1; // Increase by another 10%
        baseTurretMultiplier *= 0.9; // Decrease by 10%
        baseTurretMultiplier *= 1.12; // Increase by 12%
        baseTurretMultiplier *= 0.95; // Decrease by 5%
      }
      if (towerType === 'rain' && safeRangeLevel >= 1 && safeRangeLevel <= 3) {
        baseTurretMultiplier *= 1.1; // Rain levels 1–3: increase by 10%
        if (safeRangeLevel === 1) {
          baseTurretMultiplier *= 1.1; // Rain level 1: another 10%
        }
      }
      if (towerType === 'pulsing') {
        if (safeRangeLevel === 1 || safeRangeLevel === 2) {
          baseTurretMultiplier *= 1.1; // Pulsing levels 1–2: increase by 10%
          baseTurretMultiplier *= 1.1; // Pulsing levels 1–2: another 10%
        } else if (safeRangeLevel === 3) {
          baseTurretMultiplier *= 1.05; // Pulsing level 3: increase by 5%
        }
      }
    }
    
    const turretHeightMultiplier = baseTurretMultiplier;
    
    // Turret size on map
    const turretHeightMap = HEX_RADIUS * turretHeightMultiplier;
    
    // Turret size in inventory (scaled proportionally)
    const turretHeight = turretHeightMap * scaleFactor;
    
    // Base is centered, turret is shifted to the right for all towers
    // Use the same relative sizing as map: turret height is relative to base size
    let turretHeightRelative = (turretHeightMap / baseSizeMap) * baseSize;
    // Increase turret size by 25% in shop (not inventory), then per-type shop tweaks
    if (isShop) {
      turretHeightRelative *= 1.25;
      if (towerType === 'spread') {
        turretHeightRelative *= 1.32;
        turretHeightRelative *= 1.15; // Shop spread: 15% larger
      } else if (towerType === 'rain' || towerType === 'pulsing') {
        turretHeightRelative *= 1.26;
      } else if (towerType === 'perimeter' || towerType === 'bomber' || towerType === 'charge') {
        turretHeightRelative *= 1.21;
      }
    }
    if (isPlayerInventory) {
      if (towerType === 'spread' && safeRangeLevel >= 1 && safeRangeLevel <= 3) {
        turretHeightRelative *= 1.5; // Inventory spread levels 1–3: 50% larger turrets
      }
      if (towerType === 'bomber' && (safeRangeLevel === 1 || safeRangeLevel === 2)) {
        turretHeightRelative *= 1.1; // Inventory bomber levels 1–2: 10% larger turrets
      }
      if ((towerType === 'rain' || towerType === 'pulsing') && safeRangeLevel >= 1 && safeRangeLevel <= 3) {
        turretHeightRelative *= 1.1; // Inventory rain/pulsing levels 1–3: 10% larger turrets
      }
    }
    let shopShiftX = 0;
    if (isShop) {
      if (towerType === 'spread') {
        shopShiftX = -12; // -15, then 3px right
      } else if (towerType === 'perimeter' || towerType === 'charge') {
        shopShiftX = -17;
      } else if (towerType === 'bomber') {
        shopShiftX = -10;
      } else if (towerType === 'jet') {
        shopShiftX = -10;
      }
      if (isPurchaseConfirm) {
        if (towerType === 'spread') shopShiftX -= 14;
        else if (towerType === 'perimeter' || towerType === 'charge') shopShiftX -= 16;
        else if (towerType === 'bomber') shopShiftX -= 12;
        else if (towerType === 'jet') shopShiftX -= 10;
      }
    }
    let inventoryShiftX = 0;
    if (!isShop && (towerType === 'spread' || towerType === 'jet' || towerType === 'bomber')) {
      inventoryShiftX = -5;
    }
    if (isPlayerInventory && (towerType === 'jet' || towerType === 'spread' || towerType === 'bomber')) {
      inventoryShiftX += 5; // Inventory: 5px right
    }
    const turretAlignShiftX = 0;
    const turretAlignShiftY =
      towerType === 'bomber' || towerType === 'jet' || towerType === 'pulsing' ? -2 : -1;
    
    // Rain and pulsing power level 1: shift up 3px (scaled for inventory)
    let baseOffsetY = ((isRainPulsingOrSentinel || isPerimeterCannon) && safePowerLevel === 1) ? -3 * scaleFactor : 0;
    if ((towerType === 'charge' || towerType === 'perimeter') && safePowerLevel === 4) {
      baseOffsetY = 1; // Charge / perimeter power 4: shift base down 1px
    }
    const baseTopOffset = baseOffsetY !== 0 ? `calc(50% + ${baseOffsetY}px)` : '50%';
    
    // Shift turret to the right (scaled for inventory)
    // Jet range level 2: 18px (15px + 3px more)
    // Spread towers: 10px (15px - 5px left: 3px + 2px)
    // Bomber range level 1: 5px (15px - 10px left)
    // Bomber range level 2: 10px (15px - 5px left)
    // Others: 15px
    let turretShiftDistance = 15; // Default 15px shift
    if (towerType === 'jet' && rangeLevel === 2) {
      turretShiftDistance = 18; // Jet level 2: 3px more
    } else if (towerType === 'spread') {
      if (rangeLevel === 1) {
        turretShiftDistance = 11; // Spread level 1: shift left by 2px more (13px - 2px)
      } else if (rangeLevel === 2) {
        turretShiftDistance = 15; // Spread level 2: 3px right + 2px more (13px + 2px)
      } else if (rangeLevel === 3) {
        turretShiftDistance = 14; // Spread level 3: 2px right + 2px more (12px + 2px)
      } else if (rangeLevel === 4) {
        turretShiftDistance = 14; // Spread level 4: 2px right + 2px more (12px + 2px)
      }
    } else if (towerType === 'bomber' && rangeLevel === 1) {
      turretShiftDistance = 5; // Bomber level 1: 10px left (15px - 10px)
    } else if (towerType === 'bomber' && rangeLevel === 2) {
      turretShiftDistance = 10; // Bomber level 2: 5px left (15px - 5px)
    } else if (towerType === 'charge') {
      turretShiftDistance = getChargeTurretOffsetPx(safeRangeLevel);
    } else if (isPerimeterCannon) {
      turretShiftDistance = getPerimeterTurretOffsetPx(safeRangeLevel);
    } else if (isRainPulsingOrSentinel) {
      turretShiftDistance = 0; // Rain and pulsing towers: no shift (centered)
    }
    // Scale the shift distance for inventory (match map rendering)
    // On map, for east-facing (0 direction), offsetX = offsetDistance, offsetY = 0
    // In inventory, we display towers facing east, so use the same shift scaled
    const turretShiftX = turretShiftDistance * scaleFactor;

    const baseSizeRounded = Math.round(baseSize);
    const isChargeTurret = towerType === 'charge';
    const turretSizeRounded = Math.round(turretHeightRelative);
    // Charge turrets rotate 90° in inventory: CSS width → visual height, CSS height → visual width.
    // Shop/inventory charge art is a fixed 52×68 CSS box (sprite aspect; ~68×52 after rotate).
    const chargeSizeBoost = isChargeTurret
      ? (safeRangeLevel === 1 ? 0.9 : safeRangeLevel === 2 ? 0.95 : safeRangeLevel === 4 ? 1.1 : 1)
      : 1;
    const purchaseConfirmChargeMul = isShop && isPurchaseConfirm ? 2.4 : 1; // 2× confirm scale + 20%
    const turretWidthRounded = isChargeTurret
      ? Math.round(52 * (isShop ? 1.21 : 1.25) * chargeSizeBoost * purchaseConfirmChargeMul)
      : turretSizeRounded;
    const turretHeightRounded = isChargeTurret
      ? Math.round(68 * (isShop ? 1.21 : 1.25) * chargeSizeBoost * purchaseConfirmChargeMul)
      : turretSizeRounded;
    // High-res illustrated art (not pixel art): same bilinear downscale as map/dungeon.
    // CSS brightness filters rasterize at 1× CSS px and look soft on Retina — omit them.
    const layerFit = 'object-fit: contain; object-position: center;';
    const crispSprite = 'image-rendering: -webkit-optimize-contrast; image-rendering: auto;';
    const baseImgHtml = showBaseLayer
      ? `<img src="${assetUrl(`assets/images/towers/${baseFilename}`)}" alt="" style="position: absolute; width: ${baseSizeRounded}px; height: ${baseSizeRounded}px; ${layerFit} top: ${baseTopOffset}; left: 50%; transform: translate(-50%, -50%); ${crispSprite}" />`
      : '';
    
    if (isPerimeterCannon) {
      // Shop / power-1 inventory: turret-only — spin on cannon hub (centered). Power 2+ in player
      // inventory: match map transform order — rotate around hex/base center, turret offset orbits.
      const useMapStylePivot = showBaseLayer && isPlayerInventory;
      const pivotSpinStyle = freezeTurretAnimation
        ? ''
        : ' animation: turretRotatePivot 8s linear infinite;';
      const halfW = turretSizeRounded / 2;
      const halfH = turretHeightRounded / 2;
      const pivotTop = `calc(50% + ${turretAlignShiftY + (useMapStylePivot ? baseOffsetY : 0)}px)`;
      const turretImgStyle = `position: absolute; width: ${turretSizeRounded}px; height: ${turretHeightRounded}px; ${layerFit} left: ${-halfW}px; top: ${-halfH}px; transform: rotate(90deg); ${crispSprite} pointer-events: none;`;
      const turretSrc = assetUrl(`assets/images/towers/${turretFilename}`);
      // Map: translate(hex center) → nudge → translate(offset along aim) → rotate(aim + 90°).
      // Inventory spin: rotate at base center; inner translate is the east-facing offset (θ = 0).
      const mapStyleOrbitRadiusPx = useMapStylePivot
        ? turretShiftX / 2 - 1 + shopShiftX + inventoryShiftX + turretAlignShiftX
        : 0;
      const turretMountHtml = useMapStylePivot
        ? `<div style="position: absolute; left: 0; top: 0; width: 0; height: 0; transform: translateX(${mapStyleOrbitRadiusPx}px);">
            <img src="${turretSrc}" alt="" style="${turretImgStyle}" />
          </div>`
        : `<img src="${turretSrc}" alt="" style="${turretImgStyle}" />`;
      return `
        <div style="position: relative; width: ${containerSize}px; height: ${containerSize}px; margin: 0 auto; overflow: visible;">
          ${baseImgHtml}
          <div style="position: absolute; left: 50%; top: ${pivotTop}; width: 0; height: 0;${pivotSpinStyle}">
            ${turretMountHtml}
          </div>
        </div>
      `;
    }
    if (isRotatable) {
      // Jet / spread / bomber / charge: east-facing in inventory, no spin
      return `
        <div style="position: relative; width: ${containerSize}px; height: ${containerSize}px; margin: 0 auto; overflow: visible;">
          ${baseImgHtml}
          <img src="${assetUrl(`assets/images/towers/${turretFilename}`)}" alt="" style="position: absolute; width: ${isChargeTurret ? turretWidthRounded : turretSizeRounded}px; height: ${turretHeightRounded}px; ${layerFit} top: calc(50% + ${turretAlignShiftY}px); left: calc(50% + ${turretShiftX / 2 - 1 + shopShiftX + inventoryShiftX + turretAlignShiftX}px); transform: translate(-50%, -50%) rotate(90deg); ${crispSprite} pointer-events: none;" />
        </div>
      `;
    } else {
      // Non-rotatable towers (rain, pulsing, sentinel): centered, slow continuous rotation, no shift
      const isRainOrPulsing = towerType === 'rain' || towerType === 'pulsing';
      if (isRainOrPulsing) {
        // Rotate a 0×0 pivot (same as the map): offset the img so the opaque hub sits on the axis.
        const half = turretSizeRounded / 2;
        const pivotSpinStyle = freezeTurretAnimation
          ? ''
          : ' animation: turretRotatePivot 8s linear infinite;';
        return `
        <div style="position: relative; width: ${containerSize}px; height: ${containerSize}px; margin: 0 auto; overflow: visible;">
          ${baseImgHtml}
          <div style="position: absolute; left: 50%; top: calc(50% + ${turretAlignShiftY}px); width: 0; height: 0;${pivotSpinStyle}">
            <img src="${assetUrl(`assets/images/towers/${turretFilename}`)}" alt="" class="inventory-spin-turret" data-display-size="${turretSizeRounded}" onload="window.alignInventorySpinTurretPivot&&window.alignInventorySpinTurretPivot(this)" style="position: absolute; width: ${turretSizeRounded}px; height: ${turretSizeRounded}px; left: ${-half}px; top: ${-half}px; ${layerFit} ${crispSprite} pointer-events: none;" />
          </div>
        </div>
      `;
      }
      const turretSpinStyle = freezeTurretAnimation
        ? ''
        : ' animation: turretRotate 8s linear infinite;';
      return `
        <div style="position: relative; width: ${containerSize}px; height: ${containerSize}px; margin: 0 auto; overflow: visible;">
          ${baseImgHtml}
          <img src="${assetUrl(`assets/images/towers/${turretFilename}`)}" alt="" style="position: absolute; width: ${turretSizeRounded}px; height: ${turretSizeRounded}px; ${layerFit} top: calc(50% + ${turretAlignShiftY}px); left: 50%; transform: translate(-50%, -50%); ${crispSprite} pointer-events: none;${turretSpinStyle}" />
        </div>
      `;
    }
  }
  // Defensive fallback for unknown tower types — render an empty placeholder rather than an emoji.
  // All real tower types are handled by the image-based branches above; this should never trigger
  // in normal play, but emojis are no longer used anywhere in the UI.
  return '';
}

function getSuperchargerSpriteUrl() {
  return assetUrl(`assets/images/items/${CONFIG.TOWER_SUPERCHARGE?.sprite || 'supercharger.png'}`);
}

function getSuperchargedOverlayUrl() {
  return assetUrl(`assets/images/items/${CONFIG.TOWER_SUPERCHARGE?.overlaySprite || 'supercharged.png'}`);
}

/** Supercharger tokens at the bottom-right of a shop/inventory frame — one per applied supercharge. */
function appendTowerTypeSuperchargerBadge(itemEl, towerType) {
  if (!itemEl || !towerType) return;
  const chargedAttrs = getTowerSuperchargedAttrs(gameState, towerType);
  if (!chargedAttrs.length) return;
  if (itemEl.querySelector('.tower-frame-supercharger-tokens')) return;
  const wrap = document.createElement('div');
  wrap.className = 'tower-frame-supercharger-tokens';
  wrap.setAttribute('aria-hidden', 'true');
  chargedAttrs.forEach(() => {
    const img = document.createElement('img');
    img.src = getSuperchargerSpriteUrl();
    img.className = 'tower-frame-supercharger-token';
    img.alt = '';
    wrap.appendChild(img);
  });
  itemEl.appendChild(wrap);
}

/** White bolts on an inventory tower frame only for tracks actually upgraded to level 5. */
function appendInventorySuperchargeLevelBadges(itemEl, tower) {
  if (!itemEl || !tower) return;
  const attrs = getTowerReachedSuperchargeLevelAttrs(gameState, tower);
  if (!attrs.length) return;
  if (itemEl.querySelector('.tower-frame-supercharge-badges')) return;
  const wrap = document.createElement('div');
  wrap.className = 'tower-frame-supercharge-badges';
  wrap.setAttribute('aria-hidden', 'true');
  attrs.forEach(() => {
    const img = document.createElement('img');
    img.src = getSuperchargedOverlayUrl();
    img.className = 'tower-frame-supercharge-badge';
    img.alt = '';
    wrap.appendChild(img);
  });
  itemEl.appendChild(wrap);
}

// Helper function to create shop item with tooltip
function createShopItemWithTooltip(icon, name, cost, description, isUnlocked, unlockLevel, onClick, canAfford = false, itemType = null, fullTooltipContent = null, lockedDetailHtml = null, showDiscountBadge = false, soldOut = false) {
  const item = document.createElement('div');
  item.className = 'inventory-item';
  
  // Add frame class based on item type
  const isPowerUp = itemType && itemType.startsWith('powerup_');
  const isTower = itemType && ['jet', 'spread', 'rain', 'pulsing', 'bomber', 'charge', 'sentinel', 'perimeter'].includes(itemType);
  if (isTower) {
    item.classList.add('tower');
  } else if (isPowerUp) {
    item.classList.add('powerup');
  } else {
    // Everything else is an item (suppression_bomb, shield, town_health, upgrade_plan, etc.)
    item.classList.add('item');
  }
  
  // Add unlocked class for all unlocked items (for yellow frame styling)
  if (isUnlocked) {
    item.classList.add('unlocked');
  }
  
  // Tutorial unlocks shop items up front, so skip the new-unlock frame and UNLOCKED tag.
  if (isShopItemHighlightedAsNew(gameState, itemType, isUnlocked) && !soldOut && !gameState.tutorialMode) {
    item.classList.add('newly-unlocked');
  }

  if (soldOut) {
    item.classList.add('shop-sold-out');
  }
  
  // Determine cost color based on affordability (only if unlocked)
  const costColor = isUnlocked
    ? (soldOut ? '#888' : (canAfford ? '#00FF88' : '#FF6B6B'))
    : '#666';
  
  // Visible content: icon and cost (or locked status)
  if (!isUnlocked) {
    item.innerHTML = `
      <div class="icon"><div class="icon-inner"><img src="assets/images/misc/lock.png" style="width: 64px; height: auto; image-rendering: crisp-edges;" alt="Locked" /></div></div>
      <div style="font-size: 11px; color: #666; margin-top: 8px; font-weight: bold;">Locked</div>
    `;
  } else {
    const iconHtml = (typeof icon === 'string' && icon.includes('<'))
      ? icon
      : `<span class="emoji-icon">${icon}</span>`;
    item.innerHTML = `
      <div class="icon"><div class="icon-inner">${iconHtml}</div></div>
      <div class="shop-item-cost" style="margin-top: 4px; position: relative; z-index: 1000;"><span style="color: ${costColor};">$${cost}</span></div>
    `;
  }

  if (isTower && isUnlocked) {
    appendTowerTypeSuperchargerBadge(item, itemType);
  }

  if (showDiscountBadge) {
    item.classList.add('shop-bundle-discount');
    const badge = document.createElement('img');
    badge.src = 'assets/images/misc/discount.png';
    badge.className = 'shop-discount-badge';
    badge.alt = '';
    item.appendChild(badge);
  }
  
  // Tooltip content varies based on locked state and item type
  let tooltipContent;
  // isPowerUp is already declared above for frame class assignment
  
  if (!isUnlocked) {
    const lockMsg = lockedDetailHtml != null
      ? lockedDetailHtml
      : `Locked - Unlocks at Level ${unlockLevel}`;
    tooltipContent = `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">Undiscovered</div>
      <div style="color: #FFFFFF; font-size: 12px; font-weight: bold; display: flex; align-items: center; gap: 6px;"><img src="assets/images/misc/lock.png" style="width: 32px; height: 32px; image-rendering: crisp-edges;" alt="" /> ${lockMsg}</div>
    `;
  } else if (isPowerUp) {
    const powerUpId = itemType.replace('powerup_', '');
    const graphicFilename = getPowerUpGraphicFilename(powerUpId);
    const powerUpDef = CONFIG.POWER_UPS[powerUpId];
    const baseCost = Math.max(0, Math.floor(Number(powerUpDef?.cost) || 0));
    const lockedPrice = Number(gameState?.player?.powerUpPriceLockedById?.[powerUpId]);
    const priceLocked = Number.isFinite(lockedPrice) && lockedPrice > 0;
    const increase = getPermanentPowerUpShopCostIncrease(powerUpId, gameState);
    const originalCostNote = priceLocked
      ? shopPriceLockedNote(baseCost)
      : (increase > 0 ? shopOriginalCostNote(baseCost, `Cost increases by $${increase} each purchase`) : '');
    
    if (graphicFilename) {
      tooltipContent = `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <img src="assets/images/power_ups/${graphicFilename}" style="width: 32px; height: auto; image-rendering: crisp-edges;" />
          <div style="flex: 1;">
            <div style="font-weight: bold; margin-bottom: 2px; color: #FFFFFF; font-size: 14px;">${name}</div>
          </div>
        </div>
        <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4;">${description}</div>
        ${originalCostNote}
      `;
    } else {
      const isHtmlIcon = (typeof icon === 'string' && icon.includes('<'));
      const tooltipIconLine = isHtmlIcon
        ? `<div style="display: flex; align-items: center; justify-content: center; margin-bottom: 12px; padding: 8px 0;">${icon}</div>`
        : `<div style="font-size: 32px; margin-bottom: 12px; padding: 8px 0;">${icon}</div>`;
      tooltipContent = `
        <div style="text-align: center; margin-bottom: 8px;">
          ${tooltipIconLine}
          <div style="font-weight: bold; color: #FFFFFF; font-size: 14px;">${name}</div>
        </div>
        <div style="color: #FFFFFF; font-size: 14px; line-height: 1.4;">${description}</div>
        ${originalCostNote}
      `;
    }
  } else if (fullTooltipContent != null && isUnlocked) {
    tooltipContent = fullTooltipContent;
  } else {
    let originalCostNote = '';
    if (itemType === 'town_health' || itemType === 'upgrade_token' || itemType === 'upgrade_plan') {
      const isJuice = itemType === 'town_health';
      const baseCost = isJuice ? CONFIG.TOWN_UPGRADE_COST : CONFIG.UPGRADE_PLAN_COST;
      const costStep = isJuice
        ? CONFIG.TOWN_UPGRADE_COST_INCREASE_PER_PURCHASE
        : CONFIG.UPGRADE_PLAN_COST_INCREASE_PER_PURCHASE;
      const lockedPrice = isJuice
        ? gameState?.player?.townUpgradePriceLocked
        : gameState?.player?.upgradePlanPriceLocked;
      const priceLocked = Number.isFinite(lockedPrice) && lockedPrice > 0;
      const step = Math.max(0, Math.floor(Number(costStep) || 0));
      if (priceLocked) {
        originalCostNote = shopPriceLockedNote(baseCost);
      } else if (step > 0) {
        originalCostNote = shopOriginalCostNote(baseCost, `Cost increases by $${step} each purchase`);
      }
    } else if (itemType === 'tower_sellback') {
      const step = Math.max(0, Math.floor(Number(CONFIG.TOWER_REPAIR_COST_INCREASE_PER_PURCHASE) || 0));
      if (step > 0) {
        originalCostNote = shopOriginalCostNote(CONFIG.TOWER_SELLBACK_COST, `Cost increases by $${step} each purchase`);
      }
    } else if (itemType === 'timepiece') {
      const step = Math.max(0, Math.floor(Number(CONFIG.TIMEPIECE_COST_INCREASE_PER_PURCHASE) || 0));
      if (step > 0) {
        originalCostNote = shopOriginalCostNote(
          CONFIG.TIMEPIECE_COST,
          `Cost increases by $${step.toLocaleString()} each purchase`
        );
      }
    }
    tooltipContent = `
      <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${name}</div>
      <div style="color: #FFFFFF; font-size: 15px; line-height: 1.5;">${description}</div>
      ${originalCostNote}
    `;
  }

  if (isUnlocked && unlockLevel > 0) {
    tooltipContent = appendShopUnlockedAtLevelNote(tooltipContent, unlockLevel);
  }
  
  // Add tooltip on hover
  item.addEventListener('mouseenter', (e) => {
    const rect = item.getBoundingClientRect();
    const mouseX = rect.left + rect.width / 2;
    const mouseY = rect.top - 20; // Show above the item
    if (window.gameState?.inputHandler?.tooltipSystem) {
      window.gameState.inputHandler.tooltipSystem.show(tooltipContent, mouseX, mouseY);
    }
    
    if (itemType) {
      if (gameState.player.newlyUnlockedItems?.has(itemType)) {
        gameState.player.newlyUnlockedItems.delete(itemType);
        item.classList.remove('newly-unlocked');
      }
      if (markShopItemSeen(gameState, itemType)) {
        updateInventoryBadge();
      }
    }
  });
  
  item.addEventListener('mouseleave', () => {
    if (window.gameState?.inputHandler?.tooltipSystem) {
      window.gameState.inputHandler.tooltipSystem.hide();
    }
  });
  
  // Move tooltip with mouse
  item.addEventListener('mousemove', (e) => {
    const rect = item.getBoundingClientRect();
    const mouseX = rect.left + rect.width / 2;
    const mouseY = e.clientY - 20;
    if (window.gameState?.inputHandler?.tooltipSystem) {
      window.gameState.inputHandler.tooltipSystem.updateMousePosition(mouseX, mouseY);
    }
  });
  
  const isShopTargetingActive = () =>
    gameState.isUpgradeSelectionMode ||
    gameState.isTowerSellbackMode ||
    gameState.isMovementTokenMode ||
    gameState.isRepairSelectionMode ||
    gameState.isPartsRecycleMode ||
    !!gameState.inputHandler?.selectedShieldForPlacement;

  if (isUnlocked) {
    item.onclick = () => {
      if (soldOut || isShopTargetingActive()) return;

      if (itemType) {
        if (gameState.player.newlyUnlockedItems?.has(itemType)) {
          gameState.player.newlyUnlockedItems.delete(itemType);
          item.classList.remove('newly-unlocked');
        }
        if (markShopItemSeen(gameState, itemType)) {
          updateInventoryBadge();
        }
      }

      if (onClick) {
        onClick();
      } else if (!canAfford) {
        gameState.notificationSystem?.showToast?.("You can't afford that", 3000, 'negative', { critical: true });
      }
    };
    item.style.cursor = soldOut
      ? 'var(--cursor-x)'
      : (isShopTargetingActive() ? 'not-allowed' : 'var(--cursor-default)');
  }

  if (isTower) {
    attachTowerDetailsButton(item, gameState);
  }
  
  return item;
}

// Helper function to create inventory item with tooltip
// tooltipStats: optional HTML for the quantity line in the default tooltip only (when fullTooltipContent is null). Omit to reuse `stats`.
// getLiveTooltipContent: when set, called on each hover to refresh tooltip HTML (e.g. artifact collection).
function createInventoryItemWithTooltip(icon, name, stats, extraInfo, borderColor, onClick, itemType = null, fullTooltipContent = null, tooltipStats = undefined, getLiveTooltipContent = null) {
  const item = document.createElement('div');
  item.className = 'inventory-item';
  item.style.cursor = 'var(--cursor-default)';
  
  // Add frame class based on item type (tower, item, powerup, or artifact)
  if (itemType) {
    item.classList.add(itemType);
  }
  // Border color handled by CSS (.inventory-item), matching shop items
  
  // Visible content: just icon and stats
  const iconHtml = (typeof icon === 'string' && icon.includes('<'))
    ? icon
    : `<span class="emoji-icon">${icon}</span>`;
  item.innerHTML = `
    <div class="icon"><div class="icon-inner">${iconHtml}</div></div>
    ${stats}
  `;
  
  // Tooltip content: use fullTooltipContent (map-style) when provided; otherwise name + extra info
  const hasFullWordUpgrades = !fullTooltipContent && (extraInfo.includes('Range:') || extraInfo.includes('Speed:') || extraInfo.includes('Power:') || extraInfo.includes('Range Level:') || extraInfo.includes('Speed Level:') || extraInfo.includes('Impact Zone Level:'));
  const statsForTooltip = tooltipStats !== undefined ? tooltipStats : stats;
  const tooltipContent = fullTooltipContent != null ? fullTooltipContent : `
    <div style="font-weight: bold; color: #FFFFFF; margin-bottom: 8px; font-size: 14px;">${name}</div>
    ${hasFullWordUpgrades ? '' : statsForTooltip}
    ${extraInfo}
  `;
  
  // Add tooltip on hover
  item.addEventListener('mouseenter', (e) => {
    if (typeof getLiveTooltipContent === 'function' && getLiveTooltipContent() == null) return;
    const rect = item.getBoundingClientRect();
    const mouseX = rect.left + rect.width / 2;
    const mouseY = rect.top - 20;
    if (window.gameState?.inputHandler?.tooltipSystem) {
      const html =
        typeof getLiveTooltipContent === 'function' ? getLiveTooltipContent() : tooltipContent;
      if (html) window.gameState.inputHandler.tooltipSystem.show(html, mouseX, mouseY);
    }
  });
  
  item.addEventListener('mouseleave', () => {
    if (window.gameState?.inputHandler?.tooltipSystem) {
      window.gameState.inputHandler.tooltipSystem.hide();
    }
  });
  
  // Move tooltip with mouse
  item.addEventListener('mousemove', (e) => {
    const rect = item.getBoundingClientRect();
    const mouseX = rect.left + rect.width / 2;
    const mouseY = e.clientY - 20;
    if (window.gameState?.inputHandler?.tooltipSystem) {
      window.gameState.inputHandler.tooltipSystem.updateMousePosition(mouseX, mouseY);
    }
  });
  
  if (onClick) {
    item.onclick = () => {
      if (gameState.isRepairSelectionMode || gameState.isPartsRecycleMode) {
        return;
      }
      // In upgrade mode, only allow clicking on upgradeable towers
      // Non-upgradeable items (upgrade plans, items, etc.) should be disabled
      if (gameState.isUpgradeSelectionMode) {
        // Check if this is an upgradeable tower (has upgradeable-pulse class or is a tower that can be upgraded)
        // Towers at max level don't have upgradeable-pulse class, so they won't be clickable
        if (!item.classList.contains('upgradeable-pulse')) {
          return;
        }
      }
      
      onClick();
    };
    // Update cursor based on upgrade mode and upgradeability
    if (gameState.isUpgradeSelectionMode && !item.classList.contains('upgradeable-pulse')) {
      item.style.cursor = 'not-allowed';
    }
    if (gameState.isRepairSelectionMode || gameState.isPartsRecycleMode) {
      item.style.cursor = 'not-allowed';
    }
  }
  
  return item;
}

/** Normalize showConfirmModal result for shop multi-buy (quantity number, or legacy `true`). */
function shopPurchaseQty(confirmed) {
  if (!confirmed) return 0;
  if (typeof confirmed === 'number') return Math.max(0, Math.floor(confirmed));
  return 1;
}

/** showConfirmModal extra value: keep showing remaining bundle receipts. */
const BUNDLE_RECEIPT_NEXT = 'next';

function unwrapBundlePurchaseOutcome(outcome) {
  if (outcome && typeof outcome === 'object' && 'ok' in outcome) return outcome;
  if (outcome === false) return { ok: false, cost: 0, result: false };
  return { ok: true, cost: 0, result: outcome };
}

/**
 * Buy one or more shop bundles, pausing an active wave until receipts are closed.
 * Done on a "Next Bundle" receipt skips remaining dialogs but still grants those bundles.
 * @param {number} qty
 * @param {(opts: { hasMoreReceipts?: boolean, skipReceipt?: boolean }) => Promise<{ok: boolean, cost?: number, result?: boolean|string}|boolean|string|void>} buyOne
 */
async function runShopBundlePurchases(qty, buyOne) {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  if (!n) return;

  const waveActive = !!gameState.wave?.isActive && !gameState.gameOver;
  if (waveActive && isMapPresentationActive(gameState)) {
    await new Promise((resolve) => deferAfterMapPresentation(gameState, resolve));
  }
  if (waveActive) {
    gameState.isBundleReceiptMode = true;
    pauseGameWithAudio({ loop: 'upgrade' });
    if (window.syncPauseButton) window.syncPauseButton();
  }
  try {
    for (let i = 0; i < n; i++) {
      const hasMoreReceipts = i < n - 1;
      const outcome = unwrapBundlePurchaseOutcome(await buyOne({ hasMoreReceipts, skipReceipt: false }));
      if (!outcome.ok) break;
      if (hasMoreReceipts && outcome.result !== BUNDLE_RECEIPT_NEXT) {
        let totalSpent = outcome.cost || 0;
        for (let j = i + 1; j < n; j++) {
          const skipped = unwrapBundlePurchaseOutcome(await buyOne({ skipReceipt: true }));
          if (!skipped.ok) break;
          totalSpent += skipped.cost || 0;
        }
        floatCurrencySpend(totalSpent);
        break;
      }
      floatCurrencySpend(outcome.cost);
    }
  } finally {
    if (gameState.isBundleReceiptMode) {
      gameState.isBundleReceiptMode = false;
      if (waveActive) {
        resumeUnlessPausedByPlayer({ withAudio: true });
        if (window.syncPauseButton) window.syncPauseButton();
      }
    }
  }
}

/** Run a single-item buy function `qty` times (for flat-priced shop items). */
function buyShopItemTimes(qty, buyFn) {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  for (let i = 0; i < n; i++) buyFn();
}

/** Cumulative shop cost when buying `qty` movement tokens starting from current purchased count. */
function getMovementTokenBulkShopCost(startPurchased, qty) {
  return getEscalatingShopBulkCost(getMovementTokenShopCost, startPurchased, qty);
}

/** Cumulative shop cost when buying `qty` stacks of a permanent power-up. */
function getPowerUpBulkShopCost(powerUpId, purchasedCount, qty) {
  let total = 0;
  const purchased = Math.max(0, Math.floor(Number(purchasedCount) || 0));
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  for (let i = 0; i < n; i++) {
    total += getPermanentPowerUpShopPurchaseCost(powerUpId, purchased + i);
  }
  return total;
}

// Update shop tab (purchasable items)
function updateShop() {
  const currency = gameState.player.currency || 0;
  const playerLevel = gameState.player.level;
  
  // Get active sub-tab
  const activeSubTabButton = document.querySelector('#shopTab .shop-sub-tab-button.active');
  const activeSubTab = activeSubTabButton ? activeSubTabButton.dataset.shopSubTab : 'towers';
  
  // Update towers sub-tab
  updateShopTowers(currency, playerLevel);
  
  // Update items sub-tab
  updateShopItems(currency, playerLevel);
  
  // Update power-ups sub-tab
  updateShopPowerUps(currency, playerLevel);
}

// Update towers sub-tab
function updateShopTowers(currency, playerLevel) {
  const shopGrid = document.getElementById('shopGridTowers');
  if (!shopGrid) return;
  
  shopGrid.innerHTML = '';
  const tooltipSystem = gameState.inputHandler?.tooltipSystem;
  const shopTowerCost = (type) => getTowerShopCost(type, getTowerPurchasesForType(gameState, type), gameState);
  const towerPurchaseCostOptions = (type) => {
    const purchasedCount = getTowerPurchasesForType(gameState, type);
    return {
      cost: getTowerShopCost(type, purchasedCount, gameState),
      getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(
        (n) => getTowerShopCost(type, n, gameState),
        purchasedCount,
        qty
      ),
    };
  };
  
  // Jet Tower
  // Always check unlock status with isWaveActive = false so items are immediately available when unlocked
  const jetStatus = getTowerUnlockStatus('jet', playerLevel, null, false);
  const canAffordWater = currency >= shopTowerCost('jet');
  const jetTooltip = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory({ type: 'jet', rangeLevel: 1, powerLevel: 1 }, gameState, { cost: shopTowerCost('jet') }) : null;
  const waterTowerItem = createShopItemWithTooltip(
    createTowerIconHTML('jet', 1, 1, true),
    'Jet Tower',
    shopTowerCost('jet'),
    'Short-range jet with high durability',
    jetStatus.unlocked,
    jetStatus.unlockLevel,
    jetStatus.unlocked && canAffordWater ? async () => {
      const confirmed = await showConfirmModal({
        title: 'Purchase Jet Tower?',
        message: '',
        confirmText: 'Purchase',
        cancelText: 'Cancel',
        itemIcon: createTowerPurchaseConfirmIconHTML('jet', 1, 1),
        ...towerPurchaseCostOptions('jet'),
      });
      const qty = shopPurchaseQty(confirmed);
      if (qty) buyShopItemTimes(qty, () => buyTower('jet'));
    } : null,
    canAffordWater,
    'jet',
    jetTooltip
  );
  waterTowerItem.id = 'water-tower-shop';
  if (!jetStatus.unlocked) {
    waterTowerItem.classList.add('locked');
  }
  shopGrid.appendChild(waterTowerItem);
  
  // Spread Tower
  // Always check unlock status with isWaveActive = false so items are immediately available when unlocked
  const spreadStatus = getTowerUnlockStatus('spread', playerLevel, null, false);
  const canAffordSpread = currency >= shopTowerCost('spread');
  const spreadTooltip = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory({ type: 'spread', rangeLevel: 1, powerLevel: 1 }, gameState, { cost: shopTowerCost('spread') }) : null;
  const spreadTowerItem = createShopItemWithTooltip(
    createTowerIconHTML('spread', 1, 1, true),
    'Spread Tower',
    shopTowerCost('spread'),
    '3 jets, upgradable range',
    spreadStatus.unlocked,
    spreadStatus.unlockLevel,
    spreadStatus.unlocked && canAffordSpread ? async () => {
      const confirmed = await showConfirmModal({
        title: 'Purchase Spread Tower?',
        message: '',
        confirmText: 'Purchase',
        cancelText: 'Cancel',
        itemIcon: createTowerPurchaseConfirmIconHTML('spread', 1, 1),
        ...towerPurchaseCostOptions('spread'),
      });
      const qty = shopPurchaseQty(confirmed);
      if (qty) buyShopItemTimes(qty, () => buyTower('spread'));
    } : null,
    canAffordSpread,
    'spread',
    spreadTooltip
  );
  spreadTowerItem.id = 'spread-tower-shop';
  if (!spreadStatus.unlocked) {
    spreadTowerItem.classList.add('locked');
  }
  shopGrid.appendChild(spreadTowerItem);
  
  // Rain Tower
  // Always check unlock status with isWaveActive = false so items are immediately available when unlocked
  const rainStatus = getTowerUnlockStatus('rain', playerLevel, null, false);
  const canAffordRain = currency >= shopTowerCost('rain');
  const rainTooltip = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory({ type: 'rain', rangeLevel: 1, powerLevel: 1 }, gameState, { cost: shopTowerCost('rain') }) : null;
  const rainTowerItem = createShopItemWithTooltip(
    createTowerIconHTML('rain', 1, 1, true),
    'Rain Tower',
    shopTowerCost('rain'),
    'Constant AOE',
    rainStatus.unlocked,
    rainStatus.unlockLevel,
    rainStatus.unlocked && canAffordRain ? async () => {
      const confirmed = await showConfirmModal({
        title: 'Purchase Rain Tower?',
        message: '',
        confirmText: 'Purchase',
        cancelText: 'Cancel',
        itemIcon: createTowerPurchaseConfirmIconHTML('rain', 1, 1),
        ...towerPurchaseCostOptions('rain'),
      });
      const qty = shopPurchaseQty(confirmed);
      if (qty) buyShopItemTimes(qty, () => buyTower('rain'));
    } : null,
    canAffordRain,
    'rain',
    rainTooltip
  );
  rainTowerItem.id = 'rain-tower-shop';
  if (!rainStatus.unlocked) {
    rainTowerItem.classList.add('locked');
  }
  shopGrid.appendChild(rainTowerItem);
  
  // Pulsing Tower
  // Always check unlock status with isWaveActive = false so items are immediately available when unlocked
  const pulsingStatus = getTowerUnlockStatus('pulsing', playerLevel, null, false);
  const canAffordPulsing = currency >= shopTowerCost('pulsing');
  const pulsingTooltip = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory({ type: 'pulsing', rangeLevel: 1, powerLevel: 1 }, gameState, { cost: shopTowerCost('pulsing') }) : null;
  const pulsingTowerItem = createShopItemWithTooltip(
    createTowerIconHTML('pulsing', 1, 1, true),
    'Pulsing Tower',
    shopTowerCost('pulsing'),
    'Periodic AOE',
    pulsingStatus.unlocked,
    pulsingStatus.unlockLevel,
    pulsingStatus.unlocked && canAffordPulsing ? async () => {
      const confirmed = await showConfirmModal({
        title: 'Purchase Pulsing Tower?',
        message: '',
        confirmText: 'Purchase',
        cancelText: 'Cancel',
        itemIcon: createTowerPurchaseConfirmIconHTML('pulsing', 1, 1),
        ...towerPurchaseCostOptions('pulsing'),
      });
      const qty = shopPurchaseQty(confirmed);
      if (qty) buyShopItemTimes(qty, () => buyTower('pulsing'));
    } : null,
    canAffordPulsing,
    'pulsing',
    pulsingTooltip
  );
  pulsingTowerItem.id = 'pulsing-tower-shop';
  if (!pulsingStatus.unlocked) {
    pulsingTowerItem.classList.add('locked');
  }
  shopGrid.appendChild(pulsingTowerItem);

  // Perimeter Tower (account meta progression — hidden until unlocked)
  if (isMetaItemUnlocked(gameState, 'perimeter')) {
    const perimeterStatus = getTowerUnlockStatus('perimeter', playerLevel, null, false);
    const canAffordPerimeter = currency >= shopTowerCost('perimeter');
    const perimeterTooltip = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory({ type: 'perimeter', rangeLevel: 1, powerLevel: 1 }, gameState, { cost: shopTowerCost('perimeter') }) : null;
    const perimeterTowerItem = createShopItemWithTooltip(
      createTowerIconHTML('perimeter', 1, 1, true),
      'Perimeter Tower',
      shopTowerCost('perimeter'),
      'Shoots water bombs clockwise around a selected hex ring',
      perimeterStatus.unlocked,
      perimeterStatus.unlockLevel,
      perimeterStatus.unlocked && canAffordPerimeter ? async () => {
        const confirmed = await showConfirmModal({
          title: 'Purchase Perimeter Tower?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: createTowerPurchaseConfirmIconHTML('perimeter', 1, 1),
          ...towerPurchaseCostOptions('perimeter'),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buyTower('perimeter'));
      } : null,
      canAffordPerimeter,
      'perimeter',
      perimeterTooltip
    );
    perimeterTowerItem.id = 'perimeter-tower-shop';
    if (!perimeterStatus.unlocked) {
      perimeterTowerItem.classList.add('locked');
    }
    shopGrid.appendChild(perimeterTowerItem);
  }

  // Bomber Tower (account meta progression — hidden until unlocked)
  if (isMetaItemUnlocked(gameState, 'bomber')) {
    const bomberStatus = getTowerUnlockStatus('bomber', playerLevel, null, false);
    const canAffordBomber = currency >= shopTowerCost('bomber');
    const bomberTooltip = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory({ type: 'bomber', rangeLevel: 1, powerLevel: 1 }, gameState, { cost: shopTowerCost('bomber') }) : null;
    const bomberTowerItem = createShopItemWithTooltip(
      createTowerIconHTML('bomber', 1, 1, true),
      'Bomber Tower',
      shopTowerCost('bomber'),
      'Water bombs',
      bomberStatus.unlocked,
      bomberStatus.unlockLevel,
      bomberStatus.unlocked && canAffordBomber ? async () => {
        const confirmed = await showConfirmModal({
          title: 'Purchase Bomber Tower?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: createTowerPurchaseConfirmIconHTML('bomber', 1, 1),
          ...towerPurchaseCostOptions('bomber'),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buyTower('bomber'));
      } : null,
      canAffordBomber,
      'bomber',
      bomberTooltip
    );
    bomberTowerItem.id = 'bomber-tower-shop';
    if (!bomberStatus.unlocked) {
      bomberTowerItem.classList.add('locked');
    }
    shopGrid.appendChild(bomberTowerItem);
  }

  // Charge Tower (account meta progression — hidden until unlocked)
  if (isMetaItemUnlocked(gameState, 'charge')) {
    const chargeStatus = getTowerUnlockStatus('charge', playerLevel, null, false);
    const canAffordCharge = currency >= shopTowerCost('charge');
    const chargeTooltip = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory({ type: 'charge', rangeLevel: 1, powerLevel: 1 }, gameState, { cost: shopTowerCost('charge') }) : null;
    const chargeTowerItem = createShopItemWithTooltip(
      createTowerIconHTML('charge', 1, 1, true),
      'Charge Tower',
      shopTowerCost('charge'),
      'Directional charge shots with a fixed 7-hex impact cluster',
      chargeStatus.unlocked,
      chargeStatus.unlockLevel,
      chargeStatus.unlocked && canAffordCharge ? async () => {
        const confirmed = await showConfirmModal({
          title: 'Purchase Charge Tower?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: createTowerPurchaseConfirmIconHTML('charge', 1, 1),
          ...towerPurchaseCostOptions('charge'),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buyTower('charge'));
      } : null,
      canAffordCharge,
      'charge',
      chargeTooltip
    );
    chargeTowerItem.id = 'charge-tower-shop';
    if (!chargeStatus.unlocked) {
      chargeTowerItem.classList.add('locked');
    }
    shopGrid.appendChild(chargeTowerItem);
  }

  if (isMetaItemUnlocked(gameState, 'sentinel')) {
    const sentinelStatus = getTowerUnlockStatus('sentinel', playerLevel, null, false);
    const canAffordSentinel = currency >= shopTowerCost('sentinel');
    const sentinelTooltip = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory({ type: 'sentinel', rangeLevel: 1, powerLevel: 1 }, gameState, { cost: shopTowerCost('sentinel') }) : null;
    const sentinelTowerItem = createShopItemWithTooltip(
      createTowerIconHTML('sentinel', 1, 1, true),
      'Sentinel Tower',
      shopTowerCost('sentinel'),
      'Targeted water bombs',
      sentinelStatus.unlocked,
      sentinelStatus.unlockLevel,
      sentinelStatus.unlocked && canAffordSentinel ? async () => {
        const confirmed = await showConfirmModal({
          title: 'Purchase Sentinel Tower?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: createTowerPurchaseConfirmIconHTML('sentinel', 1, 1),
          ...towerPurchaseCostOptions('sentinel'),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buyTower('sentinel'));
      } : null,
      canAffordSentinel,
      'sentinel',
      sentinelTooltip
    );
    sentinelTowerItem.id = 'sentinel-tower-shop';
    if (!sentinelStatus.unlocked) {
      sentinelTowerItem.classList.add('locked');
    }
    shopGrid.appendChild(sentinelTowerItem);
  }
}

// Update items sub-tab
function updateShopItems(currency, playerLevel) {
  const shopGrid = document.getElementById('shopGridItems');
  if (!shopGrid) return;
  
  shopGrid.innerHTML = '';
  const tooltipSystem = gameState.inputHandler?.tooltipSystem;
  
  // Town Health Upgrade - always check with isWaveActive = false so items are immediately available
  const townHealthStatus = getTowerUnlockStatus('town_health', playerLevel, null, false);
  const townHealthPurchased = gameState.player.townHealthUpgradesPurchased || 0;
  const townUpgradeCost = getTownUpgradeShopCost(townHealthPurchased, gameState);
  const canAffordTownUpgrade = currency >= townUpgradeCost;
  const townUpgradeTooltip = tooltipSystem
    ? tooltipSystem.getLevelUpRewardTooltipContent({ towerType: 'town_health' }, gameState)
    : null;
  const townUpgradeItem = createShopItemWithTooltip(
    `<img src="assets/images/items/town_defense.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
    'Tree Juice',
    townUpgradeCost,
    'Adds Tree Juice to your inventory. Use it to raise grove max HP and restore grove health to 100%',
    townHealthStatus.unlocked,
    townHealthStatus.unlockLevel,
    townHealthStatus.unlocked && canAffordTownUpgrade ? async () => {
      const purchasedCount = gameState.player.townHealthUpgradesPurchased || 0;
      const cost = getTownUpgradeShopCost(purchasedCount, gameState);
      const confirmed = await showConfirmModal({
        title: 'Purchase Tree Juice?',
        message: `Add Tree Juice to your inventory. Use it to add ${CONFIG.TOWN_HEALTH_PER_UPGRADE} max HP and restore the grove to 100%.`,
        confirmText: 'Purchase',
        cancelText: 'Cancel',
        itemIcon: `<img src="assets/images/items/town_defense.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
        cost,
        allowQuantity: true,
        getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(getTownUpgradeShopCost, purchasedCount, qty),
      });
      const qty = shopPurchaseQty(confirmed);
      if (qty) buyTownHealthUpgrade(qty);
    } : null,
    canAffordTownUpgrade,
    'town_health',
    townUpgradeTooltip
  );
  townUpgradeItem.id = 'town-upgrade-shop';
  if (!townHealthStatus.unlocked) {
    townUpgradeItem.classList.add('locked');
  }
  shopGrid.appendChild(townUpgradeItem);

  {
    const hexStatus = getTowerUnlockStatus('hexelixir', playerLevel, null, false);
    const hexCost = getHexelixirShopCost(gameState);
    const canAffordHex = currency >= hexCost;
    const hexDesc = 'Placed on any empty hex. Counts down 3-2-1, then sends healing vines to every tower on the map and fully restores all tower HP and shields (including inventory) over 3 seconds.';
    const hexTooltip = tooltipSystem
      ? tooltipSystem.getHexelixirTooltipContentForInventory(gameState, { cost: hexCost })
      : null;
    const hexItem = createShopItemWithTooltip(
      `<img src="assets/images/items/hexelixir.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
      'Hexelixir',
      hexCost,
      hexDesc,
      hexStatus.unlocked,
      hexStatus.unlockLevel,
      hexStatus.unlocked && canAffordHex ? async () => {
        const purchasedCount = getHexelixirPurchasesForRun(gameState);
        const confirmed = await showConfirmModal({
          title: 'Purchase Hexelixir?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="assets/images/items/hexelixir.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
          cost: getHexelixirShopCost(gameState),
          allowQuantity: true,
          getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(
            (count) => {
              const base = Math.max(0, Math.floor(Number(CONFIG.HEXELIXIR_COST) || 0));
              const step = Math.max(0, Math.floor(Number(CONFIG.HEXELIXIR_COST_INCREASE_PER_PURCHASE) || 0));
              return base + Math.max(0, Math.floor(Number(count) || 0)) * step;
            },
            purchasedCount,
            qty
          ),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buyHexelixir());
      } : null,
      canAffordHex,
      'hexelixir',
      hexTooltip
    );
    hexItem.id = 'hexelixir-shop';
    if (!hexStatus.unlocked) hexItem.classList.add('locked');
    shopGrid.appendChild(hexItem);
  }

  {
    const timepieceStatus = getTowerUnlockStatus('timepiece', playerLevel, null, false);
    const timepieceCost = getTimepieceShopCost(gameState);
    const canAffordTimepiece = currency >= timepieceCost;
    const timepieceDesc = 'Use during a wave to restart that wave from the beginning with no star penalty. Tower damage, dungeon flood progress, and items collected during the wave are kept. The grove is fully healed.';
    const timepieceTooltip = tooltipSystem
      ? tooltipSystem.getTimepieceTooltipContentForInventory(gameState, { cost: timepieceCost })
      : null;
    const timepieceItem = createShopItemWithTooltip(
      `<img src="${getTimepieceIconSrc()}" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
      'Timepiece',
      timepieceCost,
      timepieceDesc,
      timepieceStatus.unlocked,
      timepieceStatus.unlockLevel,
      timepieceStatus.unlocked && canAffordTimepiece ? async () => {
        const purchasedCount = getTimepiecePurchasesForRun(gameState);
        const confirmed = await showConfirmModal({
          title: 'Purchase Timepiece?',
          message: timepieceDesc,
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="${getTimepieceIconSrc()}" style="width: 72px; height: auto; image-rendering: pixelated;" />`,
          cost: getTimepieceShopCost(gameState),
          allowQuantity: true,
          getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(
            (count) => {
              const base = Math.max(0, Math.floor(Number(CONFIG.TIMEPIECE_COST) || 0));
              const step = Math.max(0, Math.floor(Number(CONFIG.TIMEPIECE_COST_INCREASE_PER_PURCHASE) || 0));
              return base + Math.max(0, Math.floor(Number(count) || 0)) * step;
            },
            purchasedCount,
            qty
          ),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buyTimepiece());
      } : null,
      canAffordTimepiece,
      'timepiece',
      timepieceTooltip
    );
    timepieceItem.id = 'timepiece-shop';
    if (!timepieceStatus.unlocked) timepieceItem.classList.add('locked');
    shopGrid.appendChild(timepieceItem);
  }
  
  // Upgrade Plan Purchase - always check with isWaveActive = false so items are immediately available
  const upgradeTokenStatus = getTowerUnlockStatus('upgrade_token', playerLevel, null, false);
  const upgradePlansPurchased = gameState.player.upgradePlansPurchased || 0;
  const upgradePlanCost = getUpgradePlanShopCost(upgradePlansPurchased, gameState);
  const canAffordUpgradeToken = currency >= upgradePlanCost;
  const upgradeTokenCount = gameState.player.upgradePlans || 0;
  const upgradePlanTooltip = tooltipSystem
    ? tooltipSystem.getLevelUpRewardTooltipContent({ towerType: 'upgrade_plan' }, gameState)
    : null;
  const upgradeTokenItem = createShopItemWithTooltip(
    `<img src="assets/images/items/upgrade_token.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
    'Upgrade Plans',
    upgradePlanCost,
    'Upgrade one tower at any time',
    upgradeTokenStatus.unlocked,
    upgradeTokenStatus.unlockLevel,
    upgradeTokenStatus.unlocked && canAffordUpgradeToken ? async () => {
      const purchasedCount = gameState.player.upgradePlansPurchased || 0;
      const cost = getUpgradePlanShopCost(purchasedCount, gameState);
      const confirmed = await showConfirmModal({
        title: 'Purchase Upgrade Plans?',
        message: '',
        confirmText: 'Purchase',
        cancelText: 'Cancel',
        itemIcon: `<img src="assets/images/items/upgrade_token.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
        cost,
        allowQuantity: true,
        getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(getUpgradePlanShopCost, purchasedCount, qty),
      });
      const qty = shopPurchaseQty(confirmed);
      if (qty) buyUpgradePlan(qty);
    } : null,
    canAffordUpgradeToken,
    'upgrade_token',
    upgradePlanTooltip
  );
  upgradeTokenItem.id = 'upgrade-token-shop';
  if (!upgradeTokenStatus.unlocked) {
    upgradeTokenItem.classList.add('locked');
  }
  if (gameState.tutorialMode && getTutorialProgress() === 43) {
    upgradeTokenItem.classList.add('tutorial-allowed');
  }
  
  // Always show cost in shop, never show count (count is only shown in inventory tab)
  
  shopGrid.appendChild(upgradeTokenItem);

  // Movement Token Purchase — unlock status from progression (locked during tutorial unless in scenarioUnlockedItems)
  const movementTokenStatus = getTowerUnlockStatus('movement_token', playerLevel, null, false);
  const movementTokenCost = getMovementTokenShopCost(gameState.player.movementTokensPurchased || 0);
  const canAffordMovementToken = currency >= movementTokenCost;
  const movementTokenTooltip = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent?.(
    { towerType: 'movement_token' },
    gameState
  ) || null;
  const movementTokenItem = createShopItemWithTooltip(
    `<img src="assets/images/items/movement_token.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
    'Movement Token',
    movementTokenCost,
    'Reposition towers during a wave (1 token each)',
    movementTokenStatus.unlocked,
    movementTokenStatus.unlockLevel,
    movementTokenStatus.unlocked && canAffordMovementToken ? async () => {
      const purchasedCount = gameState.player.movementTokensPurchased || 0;
      const cost = getMovementTokenShopCost(purchasedCount);
      const confirmed = await showConfirmModal({
        title: 'Purchase Movement Token?',
        message: '',
        confirmText: 'Purchase',
        cancelText: 'Cancel',
        itemIcon: `<img src="assets/images/items/movement_token.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
        cost,
        getPurchaseTotalCost: (qty) => getMovementTokenBulkShopCost(purchasedCount, qty),
      });
      const qty = shopPurchaseQty(confirmed);
      if (qty) buyMovementToken(qty);
    } : null,
    canAffordMovementToken,
    'movement_token',
    movementTokenTooltip
  );
  movementTokenItem.id = 'movement-token-shop';
  if (!movementTokenStatus.unlocked) {
    movementTokenItem.classList.add('locked');
  }
  if (gameState.tutorialMode && getTutorialProgress() === 32) {
    movementTokenItem.classList.add('tutorial-allowed');
  }
  shopGrid.appendChild(movementTokenItem);

  if (isMetaItemUnlocked(gameState, 'tower_sellback') && isMetaItemUnlocked(gameState, 'parts_voucher')) {
    const partsVoucherStatus = getTowerUnlockStatus('parts_voucher', playerLevel, null, false);
    const partsVouchersPurchased = gameState.player.partsVouchersPurchased || 0;
    const partsVoucherCost = getPartsVoucherShopCost(partsVouchersPurchased);
    const canAffordPartsVoucher = currency >= partsVoucherCost;
    const partsVoucherTooltip = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'parts_voucher' },
      gameState,
      { omitShopCost: false }
    );
    const partsVoucherItem = createShopItemWithTooltip(
      `<img src="assets/images/items/parts_voucher.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
      'Parts Voucher',
      partsVoucherCost,
      'Recycle one broken tower between waves for its parts value.',
      partsVoucherStatus.unlocked,
      partsVoucherStatus.unlockLevel,
      partsVoucherStatus.unlocked && canAffordPartsVoucher ? async () => {
        const purchasedCount = gameState.player.partsVouchersPurchased || 0;
        const cost = getPartsVoucherShopCost(purchasedCount);
        const confirmed = await showConfirmModal({
          title: 'Purchase Parts Voucher?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="assets/images/items/parts_voucher.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
          cost,
          allowQuantity: true,
          getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(getPartsVoucherShopCost, purchasedCount, qty),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyPartsVoucher(qty);
      } : null,
      canAffordPartsVoucher,
      'parts_voucher',
      partsVoucherTooltip
    );
    partsVoucherItem.id = 'parts-voucher-shop';
    if (!partsVoucherStatus.unlocked) {
      partsVoucherItem.classList.add('locked');
    }
    shopGrid.appendChild(partsVoucherItem);
  }

  if (isMetaItemUnlocked(gameState, 'token_voucher')) {
    const tokenVoucherStatus = getTowerUnlockStatus('token_voucher', playerLevel, null, false);
    const tokenVoucherOwned = (gameState.player.tokenVouchers || 0) > 0;
    const canAffordTokenVoucher = currency >= CONFIG.TOKEN_VOUCHER_COST;
    const canPurchaseTokenVoucher = tokenVoucherStatus.unlocked && !tokenVoucherOwned && canAffordTokenVoucher;
    const tokenVoucherTooltip = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'token_voucher' },
      gameState,
      { omitShopCost: tokenVoucherOwned }
    );
    const tokenVoucherItem = createShopItemWithTooltip(
      `<img src="assets/images/items/token_voucher.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
      'Token Voucher',
      CONFIG.TOKEN_VOUCHER_COST,
      'Sell movement tokens back to the shop for currency.',
      tokenVoucherStatus.unlocked,
      tokenVoucherStatus.unlockLevel,
      canPurchaseTokenVoucher ? async () => {
        const confirmed = await showConfirmModal({
          title: 'Purchase Token Voucher?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="assets/images/items/token_voucher.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
          cost: CONFIG.TOKEN_VOUCHER_COST,
          allowQuantity: false,
        });
        if (confirmed) {
          buyTokenVoucher();
        }
      } : null,
      canPurchaseTokenVoucher,
      'token_voucher',
      tokenVoucherTooltip,
      null,
      false,
      tokenVoucherOwned
    );
    tokenVoucherItem.id = 'token-voucher-shop';
    if (!tokenVoucherStatus.unlocked) {
      tokenVoucherItem.classList.add('locked');
    }
    shopGrid.appendChild(tokenVoucherItem);
  }

  if (isMetaItemUnlocked(gameState, 'tower_sellback')) {
    const sellbackStatus = getTowerUnlockStatus('tower_sellback', playerLevel, null, false);
    const towerSellbacksPurchased = gameState.player.towerSellbacksPurchased || 0;
    const towerSellbackCost = getTowerSellbackShopCost(towerSellbacksPurchased);
    const canAffordSellback = currency >= towerSellbackCost;
    const sellbackTooltip = tooltipSystem
      ? tooltipSystem.getLevelUpRewardTooltipContent({ towerType: 'tower_sellback' }, gameState)
      : null;
    const sellbackIcon = `<img src="assets/images/items/sellback.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`;
    const sellbackItem = createShopItemWithTooltip(
      sellbackIcon,
      'Tower Sellback',
      towerSellbackCost,
      'Sell a tower back to the shop and recieve all upgrade plans spent on it',
      sellbackStatus.unlocked,
      sellbackStatus.unlockLevel,
      sellbackStatus.unlocked && canAffordSellback ? async () => {
        const purchasedCount = gameState.player.towerSellbacksPurchased || 0;
        const cost = getTowerSellbackShopCost(purchasedCount);
        const confirmed = await showConfirmModal({
          title: 'Purchase Tower Sellback?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="assets/images/items/sellback.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
          cost,
          allowQuantity: true,
          getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(getTowerSellbackShopCost, purchasedCount, qty),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyTowerSellback(qty);
      } : null,
      canAffordSellback,
      'tower_sellback',
      sellbackTooltip
    );
    sellbackItem.id = 'tower-sellback-shop';
    if (!sellbackStatus.unlocked) {
      sellbackItem.classList.add('locked');
    }
    shopGrid.appendChild(sellbackItem);
  }

  const repairShopUnlocked = isTowerRepairShopUnlocked(gameState);
  const towerRepairsPurchased = gameState.player.towerRepairsPurchased || 0;
  const towerRepairCost = getTowerRepairShopCost(towerRepairsPurchased, gameState);
  const canAffordRepair = currency >= towerRepairCost;
  const repairTooltip = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
    { towerType: 'tower_repair' },
    gameState,
    { omitShopCost: false }
  );
  const repairShopItem = createShopItemWithTooltip(
    `<img src="assets/images/items/repair.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
    'Repair Supplies',
    towerRepairCost,
    'Restore one broken tower so it can be placed again.',
    repairShopUnlocked,
    999,
    repairShopUnlocked && canAffordRepair ? async () => {
      const purchasedCount = gameState.player.towerRepairsPurchased || 0;
      const cost = getTowerRepairShopCost(purchasedCount, gameState);
      const confirmed = await showConfirmModal({
        title: 'Purchase Repair Supplies?',
        message: '',
        confirmText: 'Purchase',
        cancelText: 'Cancel',
        itemIcon: `<img src="assets/images/items/repair.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
        cost,
        allowQuantity: true,
        getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(getTowerRepairShopCost, purchasedCount, qty),
      });
      const qty = shopPurchaseQty(confirmed);
      if (qty) buyTowerRepairKit(qty);
    } : null,
    canAffordRepair,
    'tower_repair',
    repairTooltip,
    'Locked — Available after Wave Group 9'
  );
  repairShopItem.id = 'tower-repair-shop';
  if (!repairShopUnlocked) {
    repairShopItem.classList.add('locked');
  }
  shopGrid.appendChild(repairShopItem);

  // Shields
  {
    const level = 1;
    const shieldSprite = getShieldItemSpriteFilename(level);
    const shieldStatus = getTowerUnlockStatus('shield', playerLevel, level, false);
    const shieldPurchased = getShieldPurchasesForLevel(gameState, level);
    const shieldCost = getShieldShopCost(level, shieldPurchased, gameState);
    const canAfford = currency >= shieldCost;
    const hp = getShieldHealth(level);
    const shieldTooltip = tooltipSystem
      ? tooltipSystem.getLevelUpRewardTooltipContent({ towerType: 'shield', level }, gameState)
      : null;
    const item = createShopItemWithTooltip(
      `<img src="assets/images/items/${shieldSprite}" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
      'Shield',
      shieldCost,
      `Apply to any tower for +${hp} HP of fire protection`,
      shieldStatus.unlocked,
      shieldStatus.unlockLevel,
      shieldStatus.unlocked && canAfford ? async () => {
        const purchasedCount = getShieldPurchasesForLevel(gameState, level);
        const confirmed = await showConfirmModal({
          title: 'Purchase Shield?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="assets/images/items/${shieldSprite}" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
          cost: getShieldShopCost(level, purchasedCount, gameState),
          allowQuantity: true,
          getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(
            (count) => getShieldShopCost(level, count, gameState),
            purchasedCount,
            qty
          ),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buyShield(level));
      } : null,
      canAfford,
      `shield_${level}`,
      shieldTooltip
    );
    item.id = `shield-${level}-shop`;
    if (!shieldStatus.unlocked) {
      item.classList.add('locked');
    }
    // Tutorial step 23: shield must be clickable with default cursor
    if (gameState.tutorialMode && getTutorialProgress() === 21) {
      item.classList.add('tutorial-allowed');
    }
    shopGrid.appendChild(item);
  }
  
  // Suppression Bombs (individual levels unlock separately)
  const maxSuppressionLevel = getSuppressionBombMaxLevel();
  for (let level = 1; level <= maxSuppressionLevel; level++) {
    // Meta gate for levels that have a META_PROGRESSION_UNLOCKS entry (e.g. suppression_bomb_4)
    if (!isMetaItemUnlocked(gameState, `suppression_bomb_${level}`)) continue;
    // Always check unlock status with isWaveActive = false so items are immediately available when unlocked
    const suppressionBombStatus = getTowerUnlockStatus('suppression_bomb', playerLevel, level, false);
    const bombPurchased = getSuppressionBombPurchasesForLevel(gameState, level);
    const bombCost = getSuppressionBombShopCost(level, bombPurchased, gameState);
    const canAfford = currency >= bombCost;
    const bombTooltip = tooltipSystem ? tooltipSystem.getSuppressionBombTooltipContentForInventory({ level }, { cost: bombCost, gameState }) : null;
    const uses = getSuppressionBombTotalUses(level);
    const bombPower = formatWaterDamageRate(getEffectiveSuppressionBombPower(gameState, level));
    const item = createShopItemWithTooltip(
      `<img src="assets/images/items/suppression_${level}.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`,
      `Suppression Bomb Level ${level}`,
      bombCost,
      `Triggered when adjacent to a burning hex. Explodes in a fixed 3-ring area (37 hexes) with ${bombPower} HP. Uses: ${uses}.`,
      suppressionBombStatus.unlocked,
      suppressionBombStatus.unlockLevel,
      suppressionBombStatus.unlocked && canAfford ? async () => {
        const purchasedCount = getSuppressionBombPurchasesForLevel(gameState, level);
        const confirmed = await showConfirmModal({
          title: 'Purchase Suppression Bomb?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="assets/images/items/suppression_${level}.png" style="width: 64px; height: auto; image-rendering: pixelated;" />`,
          cost: getSuppressionBombShopCost(level, purchasedCount, gameState),
          allowQuantity: true,
          getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(
            (count) => getSuppressionBombShopCost(level, count, gameState),
            purchasedCount,
            qty
          ),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buySuppressionBomb(level));
      } : null,
      canAfford,
      `suppression_bomb_${level}`,
      bombTooltip
    );
    item.id = `suppression-bomb-${level}-shop`;
    if (!suppressionBombStatus.unlocked) {
      item.classList.add('locked');
    }
    if (gameState.tutorialMode && getTutorialProgress() === 55 && level === 1) {
      item.classList.add('tutorial-allowed');
    }
    shopGrid.appendChild(item);
  }

  if (isMetaItemUnlocked(gameState, 'suppression_bundle')) {
    const bundleStatus = getTowerUnlockStatus('suppression_bundle', playerLevel, null, false);
    const bundleCost = getSuppressionBundleShopCost(getTotalSuppressionBombUnitsPurchased(gameState), gameState);
    const canAffordBundle = currency >= bundleCost;
    const bundleIcon = `<img src="${assetUrl(getSuppressionBundleItemSpritePath())}" style="width: 77px; height: auto; image-rendering: pixelated;" />`;
    const bundleDescription =
      'Buy in bulk and save! 10 random Suppression Bombs.';
    const bundleItem = createShopItemWithTooltip(
      bundleIcon,
      'Suppression Bundle',
      bundleCost,
      bundleDescription,
      bundleStatus.unlocked,
      bundleStatus.unlockLevel,
      bundleStatus.unlocked && canAffordBundle ? async () => {
        const confirmed = await showConfirmModal({
          title: 'Purchase Suppression Bundle?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="${assetUrl(getSuppressionBundleItemSpritePath())}" style="width: 88px; height: auto; image-rendering: pixelated;" />`,
          cost: getSuppressionBundleShopCost(getTotalSuppressionBombUnitsPurchased(gameState), gameState),
          skipCurrencyFloat: true,
        });
        const qty = shopPurchaseQty(confirmed);
        await runShopBundlePurchases(qty, buySuppressionBombBundle);
      } : null,
      canAffordBundle,
      'suppression_bundle',
      tooltipSystem
        ? tooltipSystem.getLevelUpRewardTooltipContent({ towerType: 'suppression_bundle' }, gameState)
        : null,
      null,
      true
    );
    bundleItem.id = 'suppression-bundle-shop';
    if (!bundleStatus.unlocked) {
      bundleItem.classList.add('locked');
    }
    shopGrid.appendChild(bundleItem);
  }

  {
    const empStatus = getTowerUnlockStatus('emp', playerLevel, null, false);
    const empPurchased = getEmpPurchasesForRun(gameState);
    const empCost = getEmpShopCost(gameState);
    const canAffordEmp = currency >= empCost;
    const empDesc = 'Placed on any empty hex. Counts down 3-2-1, then detonates a map-wide shockwave that extinguishes every fire and vortex.';
    const empTooltip = tooltipSystem
      ? tooltipSystem.getEmpTooltipContentForInventory(gameState, { cost: empCost })
      : null;
    const empItem = createShopItemWithTooltip(
      `<img src="assets/images/items/emp.png" style="width: 84px; height: auto; image-rendering: pixelated;" />`,
      'E.M.P.',
      empCost,
      empDesc,
      empStatus.unlocked,
      empStatus.unlockLevel,
      empStatus.unlocked && canAffordEmp ? async () => {
        const purchasedCount = getEmpPurchasesForRun(gameState);
        const confirmed = await showConfirmModal({
          title: 'Purchase E.M.P.?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: `<img src="assets/images/items/emp.png" style="width: 96px; height: auto; image-rendering: pixelated;" />`,
          cost: getEmpShopCost(gameState),
          allowQuantity: true,
          getPurchaseTotalCost: (qty) => getEscalatingShopBulkCost(
            (count) => {
              const base = Math.max(0, Math.floor(Number(CONFIG.EMP_COST) || 0));
              const step = Math.max(0, Math.floor(Number(CONFIG.EMP_COST_INCREASE_PER_PURCHASE) || 0));
              return base + Math.max(0, Math.floor(Number(count) || 0)) * step;
            },
            purchasedCount,
            qty
          ),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyShopItemTimes(qty, () => buyEmp());
      } : null,
      canAffordEmp,
      'emp',
      empTooltip
    );
    empItem.id = 'emp-shop';
    if (!empStatus.unlocked) empItem.classList.add('locked');
    shopGrid.appendChild(empItem);
  }
}

// Update power-ups sub-tab
function updateShopPowerUps(currency, playerLevel) {
  const shopGrid = document.getElementById('shopGridPowerups');
  if (!shopGrid) return;
  
  shopGrid.innerHTML = '';
  
  // Add each power-up
  Object.values(CONFIG.POWER_UPS).forEach(powerUp => {
    if (!isMetaItemUnlocked(gameState, powerUp.id)) return;

    // In debug mode, all power-ups are unlocked. The tutorial unlock list overrides that.
    const tutorialUnlockList = gameState.tutorialMode && Array.isArray(gameState.scenarioUnlockedItems)
      ? gameState.scenarioUnlockedItems
      : null;
    const unlockStatus = getTowerUnlockStatus(powerUp.id, playerLevel, null, false);
    const isUnlocked = tutorialUnlockList
      ? tutorialUnlockList.includes(powerUp.id)
      : (CONFIG.DEBUG_MODE ? true : unlockStatus.unlocked);
    const currentCount = gameState.player.powerUps[powerUp.id] || 0;
    const purchasedCount = getPowerUpShopPurchases(gameState, powerUp.id);
    const nextPurchaseCost = getPermanentPowerUpShopPurchaseCost(powerUp.id, purchasedCount);
    const canAfford = currency >= nextPurchaseCost;
    
    const description = getPermanentPowerUpDescription(powerUp) || 'Permanent power-up';
    
    // Get power-up graphic filename
    let powerUpIcon;
    const graphicFilename = getPowerUpGraphicFilename(powerUp.id);
    if (graphicFilename) {
      powerUpIcon = `<img src="assets/images/power_ups/${graphicFilename}" style="width: 50px; height: auto; image-rendering: crisp-edges;" />`;
    } else {
      powerUpIcon = powerUp.name?.charAt(0) || '?';
    }
    
    const item = createShopItemWithTooltip(
      powerUpIcon,
      powerUp.name,
      nextPurchaseCost,
      description,
      isUnlocked,
      unlockStatus.unlockLevel,
      isUnlocked && canAfford ? async () => {
        // Use the same icon format for modal (convert to 64px if it's an img tag)
        let modalIcon = powerUpIcon;
        if (typeof powerUpIcon === 'string' && powerUpIcon.includes('<img')) {
          // Replace width in img tag to make it larger for modal
          modalIcon = powerUpIcon.replace(/width:\s*\d+px/, 'width: 64px');
        }
        const purchasedNow = getPowerUpShopPurchases(gameState, powerUp.id);
        const confirmed = await showConfirmModal({
          title: 'Purchase Power-Up?',
          message: '',
          confirmText: 'Purchase',
          cancelText: 'Cancel',
          itemIcon: modalIcon,
          cost: getPermanentPowerUpShopPurchaseCost(powerUp.id, purchasedNow),
          getPurchaseTotalCost: (qty) => getPowerUpBulkShopCost(powerUp.id, purchasedNow, qty),
        });
        const qty = shopPurchaseQty(confirmed);
        if (qty) buyPowerUp(powerUp.id, qty);
      } : null,
      canAfford,
      `powerup_${powerUp.id}`
    );
    item.id = `powerup-${powerUp.id}-shop`;
    if (!isUnlocked) {
      item.classList.add('locked');
    }
    if (gameState.tutorialMode && getTutorialProgress() === 64 && powerUp.id === 'water_pressure') {
      item.classList.add('tutorial-allowed');
    }
    if (currentCount > 0) {
      // Show count badge
      const countBadge = document.createElement('div');
      countBadge.className = 'shop-owned-count';
      countBadge.style.cssText = 'position: absolute; top: 4px; right: 4px; background: white; color: black; border-radius: 10px; padding: 2px 6px; font-family: "Exo 2", sans-serif; font-size: 12px; font-weight: bold; box-shadow: 2px 2px 4px rgba(0, 0, 0, 0.3);';
      countBadge.textContent = `x${currentCount}`;
      item.style.position = 'relative';
      item.appendChild(countBadge);
    }
    shopGrid.appendChild(item);
  });
}

/** Group stackable inventory items (bombs, shields) by level → count. */
function groupInventoryItemsByLevel(items) {
  const map = new Map();
  if (!items) return map;
  for (const it of items) {
    const lv = it?.type === 'shield' ? clampShieldLevel(it.level) : it.level;
    map.set(lv, (map.get(lv) || 0) + 1);
  }
  return map;
}

/** Least → most powerful (matches CONFIG base tower costs). */
const TOWER_INVENTORY_TYPE_ORDER = ['jet', 'spread', 'rain', 'pulsing', 'bomber', 'sentinel', 'perimeter', 'charge'];

function compareTowerInventoryOrder(a, b) {
  const rank = (t) => {
    const idx = TOWER_INVENTORY_TYPE_ORDER.indexOf(t?.type);
    return idx === -1 ? 999 : idx;
  };
  const tr = rank(a) - rank(b);
  if (tr !== 0) return tr;
  const rr = (a?.rangeLevel || 1) - (b?.rangeLevel || 1);
  if (rr !== 0) return rr;
  return (a?.powerLevel || 1) - (b?.powerLevel || 1);
}

/**
 * Stored + purchased towers merged and sorted for a single stable inventory row order.
 * `index` is the real index into storedTowers or purchasedTowers (for DOM ids / inputHandler).
 */
function getSortedInventoryTowerEntries(inventory) {
  const stored = inventory?.storedTowers || [];
  const purchased = inventory?.purchasedTowers || [];
  const entries = [
    ...stored.map((tower, index) => ({ kind: 'stored', tower, index })),
    ...purchased.map((tower, index) => ({ kind: 'purchased', tower, index })),
  ];
  entries.sort((x, y) => compareTowerInventoryOrder(x.tower, y.tower));
  return entries;
}

/** Bottom-right stack count on suppression bomb inventory cards; matches Uses line in bomb tooltips. */
const SUPPRESSION_BOMB_INVENTORY_COUNT_COLOR = '#00D9FF';
const SIXAGON_UI_COLOR = '#7AD7FF';

/** Shield UI accent (inventory stack counts, borders, tooltips). */
const SHIELD_UI_COLOR = CONFIG.COLOR_SHIELD;

function stackCountLine(count, color) {
  if (count < 1) return '';
  return `<div class="inventory-stack-count" style="color: ${color};">x${count}</div>`;
}

/**
 * Unplaced Sixagons. Drag the Items-tab card onto an open hex.
 * @param {object} gameState
 * @param {{ id: string, borderColor: string, dimWhenBusy?: boolean }} options
 * @returns {HTMLElement|null}
 */
function createSixagonInventoryCard(gameState, options) {
  const count = Math.max(0, Math.floor(Number(gameState?.player?.inventory?.sixagons) || 0));
  if (count <= 0) return null;
  const stats = stackCountLine(count, SIXAGON_UI_COLOR);
  const tip = gameState.inputHandler?.tooltipSystem?.getSixagonTooltipContent?.({ placed: false }) || '';
  const icon = `<img src="${assetUrl('assets/images/items/sixagon.png')}" style="height: 80px; width: auto;" />`;
  const card = createInventoryItemWithTooltip(
    icon,
    'Sixagon',
    stats,
    tip,
    options.borderColor,
    null,
    'item',
    tip
  );
  card.id = options.id;
  card.classList.add('sixagon-inventory-card');
  if (options.dimWhenBusy && (
    gameState.isUpgradeSelectionMode ||
    gameState.isRepairSelectionMode ||
    gameState.isPartsRecycleMode ||
    gameState.isTowerSellbackMode ||
    gameState.inputHandler?.selectedShieldForPlacement
  )) {
    card.classList.add('upgrade-mode-dimmed');
    if (gameState.isTowerSellbackMode) card.classList.add('sellback-mode-blocked');
    else if (gameState.inputHandler?.selectedShieldForPlacement) card.classList.add('shield-mode-blocked');
    card.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
    card.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
  }
  return card;
}

/**
 * Populate the scenario placement modal's inventory placeholder with current inventory items.
 * Called by waveSystem when showing placement phase for a scenario.
 */
function populateScenarioInventoryPlaceholder() {
  const placeholder = document.getElementById('scenario-inventory-placeholder');
  if (!placeholder) return;
  
  placeholder.innerHTML = '';
  invalidateHeroBlessingDomSync();
  const blessingTargets = getHeroBlessingVisualTargets(gameState);
  const borderColor = '#2a2a4a';
  
  const towerEntries = getSortedInventoryTowerEntries(gameState.player.inventory);
  towerEntries.forEach(({ kind, tower, index }) => {
    const { towerIcon, towerName, fullTooltipContent, getTooltip } = getTowerDisplayData(tower);
    const div = createInventoryItemWithTooltip(towerIcon, towerName, '', fullTooltipContent || '', borderColor, null, 'tower', fullTooltipContent, undefined, getTooltip);
    attachTowerSettingsGear(div, gameState, tower);
    appendTowerTypeSuperchargerBadge(div, tower.type);
    appendInventorySuperchargeLevelBadges(div, tower);
    applyHeroBlessingInventoryMark(div, `tower:${tower.type}`, blessingTargets);
    div.id = kind === 'stored' ? `scenario-stored-tower-${index}` : `scenario-tower-${index}`;
    if (tower.broken) {
      decorateBrokenInventoryTowerCard(div);
    }
    placeholder.appendChild(div);
  });
  
  // Suppression bombs (stack identical levels)
  if (gameState.player.inventory.purchasedSuppressionBombs?.length) {
    const bombGroups = groupInventoryItemsByLevel(gameState.player.inventory.purchasedSuppressionBombs);
    const levels = [...bombGroups.keys()].sort((a, b) => a - b);
    levels.forEach((level) => {
      const count = bombGroups.get(level);
      const sampleBomb = (gameState.player.inventory.purchasedSuppressionBombs || []).find((b) => b.level === level) || { level };
      const lvlLine = `<div class="inventory-card-level" style="font-size: 14px; color: #FFFFFF; margin-top: 8px; z-index: 1000; position: relative; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);">L${level}</div>`;
      const stats = `${lvlLine}${stackCountLine(count, SUPPRESSION_BOMB_INVENTORY_COUNT_COLOR)}`;
      const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getSuppressionBombTooltipContentForInventory(sampleBomb);
      const icon = `<img src="assets/images/items/suppression_${level}.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
      const div = createInventoryItemWithTooltip(icon, `Suppression Bomb Level ${level}`, stats, fullTooltipContent || '', borderColor, null, 'item', fullTooltipContent);
      applyHeroBlessingInventoryMark(div, 'item:suppression-bomb', blessingTargets);
      div.id = `scenario-bomb-level-${level}`;
      placeholder.appendChild(div);
    });
  }

  const scenarioSixagon = createSixagonInventoryCard(gameState, {
    id: 'scenario-sixagon',
    borderColor,
  });
  if (scenarioSixagon) placeholder.appendChild(scenarioSixagon);
  
  // Shields (stack identical levels)
  if (gameState.player.inventory.purchasedShields?.length) {
    const shieldGroups = groupInventoryItemsByLevel(gameState.player.inventory.purchasedShields);
    const levels = [...shieldGroups.keys()].sort((a, b) => a - b);
    levels.forEach((level) => {
      const count = shieldGroups.get(level);
      const shieldHP = getShieldHealth(level);
      const hpLine = `<div class="inventory-card-level" style="font-size: 14px; color: #FFFFFF; margin-top: 8px; z-index: 1000; position: relative; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);">${shieldHP} HP</div>`;
      const stats = `${hpLine}${stackCountLine(count, SHIELD_UI_COLOR)}`;
      const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
        { towerType: 'shield', level },
        gameState,
        { omitShopCost: true }
      );
      const shieldSprite = getShieldItemSpriteFilename(level);
      const icon = `<img src="assets/images/items/${shieldSprite}" style="width: 64px; height: 64px; image-rendering: pixelated;" />`;
      const div = createInventoryItemWithTooltip(icon, 'Shield', stats, fullTooltipContent || '', SHIELD_UI_COLOR, null, 'item', fullTooltipContent);
      applyHeroBlessingInventoryMark(div, 'item:shield', blessingTargets);
      div.id = `scenario-shield-level-${level}`;
      placeholder.appendChild(div);
    });
  }
  
  // Upgrade plans
  const upgradePlanCount = gameState.player.upgradePlans || 0;
  if (upgradePlanCount > 0) {
    const stats = stackCountLine(upgradePlanCount, '#ff67e7');
    const extraInfo = `<div style="font-size: 11px; color: #FFFFFF; margin-top: 8px;">Click to upgrade towers</div>`;
    const icon = `<img src="assets/images/items/upgrade_token.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const div = createInventoryItemWithTooltip(icon, 'Upgrade Plans', stats, extraInfo, borderColor, null, 'item');
    div.id = 'scenario-upgrade-plan';
    placeholder.appendChild(div);
  }

  const treeJuiceCount = gameState.player.treeJuice || 0;
  if (treeJuiceCount > 0) {
    const stats = stackCountLine(treeJuiceCount, TREE_JUICE_COLOR);
    const extraInfo = `<div style="font-size: 11px; color: #FFFFFF; margin-top: 8px;">Click to restore grove health</div>`;
    const icon = `<img src="assets/images/items/town_defense.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`;
    const div = createInventoryItemWithTooltip(icon, 'Tree Juice', stats, extraInfo, borderColor, null, 'item');
    div.id = 'scenario-tree-juice';
    placeholder.appendChild(div);
  }

  const superchargerCount = gameState.player.superchargers || 0;
  if (superchargerCount > 0) {
    const stats = stackCountLine(superchargerCount, '#FFD24A');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'supercharger' },
      gameState,
      { omitShopCost: true }
    );
    const icon = `<img src="${getSuperchargerSpriteUrl()}" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const div = createInventoryItemWithTooltip(icon, 'Superchargers', stats, fullTooltipContent || '', borderColor, null, 'item', fullTooltipContent);
    div.id = 'scenario-supercharger';
    placeholder.appendChild(div);
  }
  
  // Movement tokens
  const movementTokenCount = gameState.player.movementTokens || 0;
  if (movementTokenCount > 0) {
    const stats = stackCountLine(movementTokenCount, '#4FC3F7');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'movement_token' },
      gameState,
      { omitShopCost: true }
    );
    const icon = `<img src="assets/images/items/movement_token.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const div = createInventoryItemWithTooltip(icon, 'Movement Token', stats, fullTooltipContent || '', borderColor, null, 'item', fullTooltipContent);
    div.id = 'scenario-movement-token';
    placeholder.appendChild(div);
  }
  
  // Empty state
  if (placeholder.children.length === 0) {
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'panel-empty';
    emptyDiv.textContent = 'No items in inventory';
    placeholder.appendChild(emptyDiv);
  }
}

function getTowerDisplayData(tower) {
  const broken = !!tower.broken;
  const rl = tower.rangeLevel || 1;
  const pl = tower.powerLevel || 1;
  let towerIcon, towerName;
  const inv = { playerInventory: true };
  switch (tower.type) {
    case 'jet': towerIcon = createTowerIconHTML('jet', rl, pl, false, broken, inv); towerName = 'Jet Tower'; break;
    case 'spread': towerIcon = createTowerIconHTML('spread', rl, pl, false, broken, inv); towerName = 'Spread Tower'; break;
    case 'pulsing': towerIcon = createTowerIconHTML('pulsing', rl, pl, false, broken, inv); towerName = 'Pulsing Tower'; break;
    case 'rain': towerIcon = createTowerIconHTML('rain', rl, pl, false, broken, inv); towerName = 'Rain Tower'; break;
    case 'bomber': towerIcon = createTowerIconHTML('bomber', rl, pl, false, broken, inv); towerName = 'Bomber Tower'; break;
    case 'sentinel': towerIcon = createTowerIconHTML('sentinel', rl, pl, false, broken, inv); towerName = 'Sentinel Tower'; break;
    case 'perimeter': towerIcon = createTowerIconHTML('perimeter', rl, pl, false, broken, inv); towerName = 'Perimeter Tower'; break;
    case 'charge': towerIcon = createTowerIconHTML('charge', rl, pl, false, broken, inv); towerName = 'Charge Tower'; break;
    default: towerIcon = createTowerIconHTML('jet', 1, 1, false, broken, inv); towerName = 'Jet Tower';
  }
  const getTooltip = () => {
    const tooltipSystem = gameState.inputHandler?.tooltipSystem;
    const towerData = {
      type: tower.type,
      rangeLevel: tower.rangeLevel || 1,
      powerLevel: tower.powerLevel || 1,
      shield: tower.shield,
      broken: tower.broken,
      sentinelMode: tower.sentinelMode,
      perimeterRing: tower.perimeterRing,
      chargeTargetDistance: tower.chargeTargetDistance,
      chargeMode: tower.chargeMode,
    };
    let fullTooltipContent = tooltipSystem ? tooltipSystem.getTowerTooltipContentForInventory(towerData, gameState) : '';
    if (tower.broken) {
      const hasRepairSupplies = (gameState.player.towerRepairs || 0) > 0;
      const clickHint = hasRepairSupplies
        ? 'click to repair or permanently destroy'
        : 'click to permanently destroy';
      const brokenLine = `<div style="margin-top:10px;"><div style="color:#ff2d2d;font-size:13px;font-weight:700;display:flex;align-items:center;gap:6px;"><img src="assets/images/misc/hammer.png" style="width:16px;height:16px;image-rendering:pixelated;" alt="" />Broken - cannot place until repaired</div><div style="color:#ff2d2d;font-size:11px;margin-top:0;margin-left:22px;transform:translateY(-4px);">${clickHint}</div></div>`;
      fullTooltipContent = (fullTooltipContent || '') + brokenLine;
    }
    return fullTooltipContent || '';
  };
  return { towerIcon, towerName, fullTooltipContent: getTooltip(), getTooltip };
}

/**
 * Double green-arrow shortcut on an inventory tower card.
 * Shown only when the player can afford at least one upgrade step on that tower.
 * Clicking it opens Choose an upgrade for that tower.
 * @param {HTMLElement} cardEl
 * @param {object} gameState
 * @param {object} tower
 * @param {'stored'|'purchased'} kind
 * @param {number} index
 */
function attachInventoryTowerUpgradeShortcut(cardEl, gameState, tower, kind, index) {
  if (!cardEl || !tower || tower.broken || gameState?.tutorialMode) return;
  if (
    gameState.isUpgradeSelectionMode ||
    gameState.isTowerSellbackMode ||
    gameState.isMovementTokenMode ||
    gameState.isRepairSelectionMode ||
    gameState.isPartsRecycleMode ||
    gameState.inputHandler?.selectedShieldForPlacement
  ) {
    return;
  }
  if (!canAffordAnyTowerUpgrade(gameState, tower)) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'inventory-tower-upgrade-shortcut';
  btn.setAttribute('aria-label', 'Upgrade tower');
  btn.innerHTML = `<span class="inventory-tower-upgrade-shortcut-arrows" aria-hidden="true"><img src="assets/images/ui/green-arrow.png" alt="" draggable="false" /><img src="assets/images/ui/green-arrow.png" alt="" draggable="false" /></span>`;

  const tooltipSystem = gameState.inputHandler?.tooltipSystem;
  const tip = '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.4;">Click to upgrade this tower</div>';
  const showTip = (clientX, clientY) => {
    tooltipSystem?.show?.(tip, clientX, clientY - 12);
  };
  const restoreCardTooltipIfNeeded = (relatedTarget) => {
    if (!tooltipSystem || !relatedTarget || !cardEl.contains(relatedTarget) || btn.contains(relatedTarget)) return;
    const rect = cardEl.getBoundingClientRect();
    cardEl.dispatchEvent(new MouseEvent('mouseenter', {
      bubbles: false,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top,
    }));
  };

  btn.addEventListener('mouseenter', (e) => {
    e.stopPropagation();
    showTip(e.clientX, e.clientY);
  });
  btn.addEventListener('mousemove', (e) => {
    e.stopPropagation();
    showTip(e.clientX, e.clientY);
  });
  btn.addEventListener('mouseleave', (e) => {
    tooltipSystem?.hide?.();
    restoreCardTooltipIfNeeded(e.relatedTarget);
  });
  btn.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    e.preventDefault();
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    tooltipSystem?.hide?.();
    gameState.progressionSystem?.openInventoryTowerUpgradeShortcut(kind, index);
  });

  cardEl.appendChild(btn);
}

/** Gray frame, hammer overlay, and tower desaturation are styled via `.inventory-tower-broken` in CSS. */
function decorateBrokenInventoryTowerCard(cardEl) {
  if (!cardEl) return;
  cardEl.classList.add('inventory-tower-broken');
  const hammer = document.createElement('div');
  hammer.className = 'inventory-tower-broken-hammer';
  hammer.setAttribute('aria-hidden', 'true');
  cardEl.appendChild(hammer);
}

/**
 * Tag inventory/HUD nodes so the cheap blessing sync can toggle `.hero-blessed`.
 * @param {HTMLElement|null|undefined} el
 * @param {string} targetKey
 * @param {{ towers?: ReadonlySet<string>, items?: ReadonlySet<string> }} targets
 */
function applyHeroBlessingInventoryMark(el, targetKey, targets) {
  if (!el || !targetKey) return;
  let blessed = false;
  if (targetKey.startsWith('tower:')) {
    blessed = !!targets?.towers?.has(targetKey.slice(6));
  } else if (targetKey.startsWith('item:')) {
    blessed = isItemHeroBlessedVisually(gameState, targetKey.slice(5), targets);
  }
  markHeroBlessingTarget(el, targetKey, blessed);
}

// Update inventory "Items" sub-tab (towers and placeable items)
function updateInventoryItemsSubTab() {
  const inventoryGrid = document.getElementById('inventoryGrid');
  if (!inventoryGrid) return;
  
  inventoryGrid.innerHTML = '';
  invalidateHeroBlessingDomSync();
  const blessingTargets = getHeroBlessingVisualTargets(gameState);
  
  const borderColor = '#2a2a4a'; // Match shop border color (CSS default for .inventory-item)
  
  // Towers (stored + purchased): single merged order — type (weak→strong), then range, then power
  const towerEntries = getSortedInventoryTowerEntries(gameState.player.inventory);
  towerEntries.forEach(({ kind, tower, index }) => {
    const { towerIcon, towerName, fullTooltipContent, getTooltip } = getTowerDisplayData(tower);
    const stats = ``;
    const towerDiv = createInventoryItemWithTooltip(towerIcon, towerName, stats, fullTooltipContent || '', borderColor, null, 'tower', fullTooltipContent, undefined, getTooltip);
    appendTowerTypeSuperchargerBadge(towerDiv, tower.type);
    appendInventorySuperchargeLevelBadges(towerDiv, tower);
    applyHeroBlessingInventoryMark(towerDiv, `tower:${tower.type}`, blessingTargets);
    towerDiv.id = kind === 'stored' ? `stored-tower-${index}` : `tower-to-place-${index}`;
    attachTowerDetailsButton(towerDiv, gameState);
    attachTowerSettingsGear(towerDiv, gameState, tower);
    attachInventoryTowerUpgradeShortcut(towerDiv, gameState, tower, kind, index);
    if (tower.broken) {
      decorateBrokenInventoryTowerCard(towerDiv);
    }
    if (gameState.isRepairSelectionMode) {
      const isBrokenTarget = !!tower.broken;
      if (isBrokenTarget) {
        towerDiv.classList.add('upgradeable-size-pulse');
        towerDiv.classList.add('repair-mode-repairable');
        towerDiv.addEventListener('mouseenter', () => {
          setBodyCursor(CURSOR_PLUS);
          gameState.inputHandler?.setCursorForInventoryHover(true);
        });
        towerDiv.addEventListener('mouseleave', () => {
          gameState.inputHandler?.resetCursorToDefault();
        });
      } else {
        towerDiv.classList.add('upgrade-mode-dimmed');
        towerDiv.classList.add('repair-mode-blocked');
        towerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
        towerDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
      }
    } else if (gameState.isPartsRecycleMode) {
      const isBrokenTarget = !!tower.broken;
      if (isBrokenTarget) {
        towerDiv.classList.add('upgradeable-size-pulse');
        towerDiv.classList.add('repair-mode-repairable');
        towerDiv.addEventListener('mouseenter', () => {
          setBodyCursor(CURSOR_PLUS);
          gameState.inputHandler?.setCursorForInventoryHover(true);
        });
        towerDiv.addEventListener('mouseleave', () => {
          gameState.inputHandler?.resetCursorToDefault();
        });
      } else {
        towerDiv.classList.add('upgrade-mode-dimmed');
        towerDiv.classList.add('repair-mode-blocked');
        towerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
        towerDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
      }
    } else if (gameState.isTowerSellbackMode) {
      towerDiv.classList.add('upgradeable-size-pulse');
      towerDiv.classList.add('sellback-mode-target');
      towerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(true));
      towerDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    } else if (gameState.inputHandler?.selectedShieldForPlacement) {
      const canReceiveShield = !tower.broken;
      if (canReceiveShield) {
        towerDiv.classList.add('upgradeable-size-pulse');
        towerDiv.classList.add('shield-mode-target');
        towerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(true));
      } else {
        towerDiv.classList.add('upgrade-mode-dimmed');
        towerDiv.classList.add('shield-mode-blocked');
        towerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      }
      towerDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    } else if (gameState.isUpgradeSelectionMode) {
      const canBeUpgraded = !tower.broken && canTowerBeUpgraded(gameState, tower);
      if (canBeUpgraded) {
        towerDiv.classList.add('upgradeable-size-pulse');
      } else {
        towerDiv.classList.add('upgrade-mode-dimmed');
      }
      towerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(canBeUpgraded));
      towerDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    } else if (gameState.isMovementTokenMode) {
      const isSessionStored =
        kind === 'stored' &&
        !tower.broken &&
        !!gameState.isMovementTokenSessionStoredTower?.(tower);
      if (isSessionStored) {
        towerDiv.classList.add('movement-mode-stored-target');
        towerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(true));
        towerDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
      } else {
        towerDiv.classList.add('upgrade-mode-dimmed');
        towerDiv.classList.add('movement-mode-blocked');
        towerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
        towerDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
      }
    }
    inventoryGrid.appendChild(towerDiv);
  });
  
  // Show available suppression bombs for placement (stack identical levels)
  if (gameState.player.inventory.purchasedSuppressionBombs && gameState.player.inventory.purchasedSuppressionBombs.length > 0) {
    const borderColor = '#4CAF50';
    const bombGroups = groupInventoryItemsByLevel(gameState.player.inventory.purchasedSuppressionBombs);
    const levels = [...bombGroups.keys()].sort((a, b) => a - b);
    levels.forEach((level) => {
      const count = bombGroups.get(level);
      const sampleBomb = (gameState.player.inventory.purchasedSuppressionBombs || []).find((b) => b.level === level) || { level };
      const lvlLine = `<div class="inventory-card-level" style="font-size: 14px; color: #FFFFFF; margin-top: 8px; z-index: 1000; position: relative; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8), -1px -1px 2px rgba(0, 0, 0, 0.8), 1px -1px 2px rgba(0, 0, 0, 0.8), -1px 1px 2px rgba(0, 0, 0, 0.8);">L${level}</div>`;
      const stats = `${lvlLine}${stackCountLine(count, SUPPRESSION_BOMB_INVENTORY_COUNT_COLOR)}`;
      
      const tooltipSystem = gameState.inputHandler?.tooltipSystem;
      const fullTooltipContent = tooltipSystem
        ? tooltipSystem.getSuppressionBombTooltipContentForInventory(sampleBomb, { placementDragHint: true })
        : null;
      
      const suppressionBombIcon = `<img src="assets/images/items/suppression_${level}.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
      
      const bombDiv = createInventoryItemWithTooltip(suppressionBombIcon, `Suppression Bomb Level ${level}`, stats, fullTooltipContent || '', borderColor, null, 'item', fullTooltipContent);
      applyHeroBlessingInventoryMark(bombDiv, 'item:suppression-bomb', blessingTargets);
      bombDiv.id = `suppression-bomb-to-place-level-${level}`;
      attachAutoSuppressionButton(bombDiv, gameState, level);
      
      if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
        bombDiv.classList.add('upgrade-mode-dimmed');
        if (gameState.isTowerSellbackMode) bombDiv.classList.add('sellback-mode-blocked');
        else if (gameState.inputHandler?.selectedShieldForPlacement) bombDiv.classList.add('shield-mode-blocked');
        bombDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
        bombDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
      }
      
      inventoryGrid.appendChild(bombDiv);
    });
  }

  const empCount = gameState.player.inventory.purchasedEmps?.length || 0;
  if (empCount > 0) {
    const borderColor = '#4CAF50';
    const stats = stackCountLine(empCount, '#00E5FF');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getEmpTooltipContentForInventory(gameState, {
      placementDragHint: true,
    });
    const empIcon = `<img src="assets/images/items/emp.png" style="height: 96px; width: auto; image-rendering: pixelated; transform: translateY(5px);" />`;
    const empDiv = createInventoryItemWithTooltip(empIcon, 'E.M.P.', stats, fullTooltipContent || '', borderColor, null, 'item', fullTooltipContent);
    empDiv.id = 'emp-to-place';
    if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
      empDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) empDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) empDiv.classList.add('shield-mode-blocked');
      empDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      empDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    inventoryGrid.appendChild(empDiv);
  }

  const hexelixirCount = gameState.player.inventory.purchasedHexelixirs?.length || 0;
  if (hexelixirCount > 0) {
    const borderColor = '#4CAF50';
    const stats = stackCountLine(hexelixirCount, '#FF5CC8');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getHexelixirTooltipContentForInventory(gameState, {
      placementDragHint: true,
    });
    const hexIcon = `<img src="assets/images/items/hexelixir.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`;
    const hexDiv = createInventoryItemWithTooltip(hexIcon, 'Hexelixir', stats, fullTooltipContent || '', borderColor, null, 'item', fullTooltipContent);
    hexDiv.id = 'hexelixir-to-place';
    if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
      hexDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) hexDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) hexDiv.classList.add('shield-mode-blocked');
      hexDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      hexDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    inventoryGrid.appendChild(hexDiv);
  }

  const sixagonCard = createSixagonInventoryCard(gameState, {
    id: 'sixagon-to-place',
    borderColor: SIXAGON_UI_COLOR,
    dimWhenBusy: true,
  });
  if (sixagonCard) inventoryGrid.appendChild(sixagonCard);
  
  // Show purchased shields (stack identical levels)
  if (gameState.player.inventory.purchasedShields && gameState.player.inventory.purchasedShields.length > 0) {
    const borderColor = SHIELD_UI_COLOR;
    const shieldGroups = groupInventoryItemsByLevel(gameState.player.inventory.purchasedShields);
    const levels = [...shieldGroups.keys()].sort((a, b) => a - b);
    levels.forEach((level) => {
      const count = shieldGroups.get(level);
      const shieldHP = getShieldHealth(level);
      const hpLine = `<div class="inventory-card-level" style="font-size: 14px; color: #FFFFFF; margin-top: 8px; z-index: 1000; position: relative; text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8), -1px -1px 2px rgba(0, 0, 0, 0.8), 1px -1px 2px rgba(0, 0, 0, 0.8), -1px 1px 2px rgba(0, 0, 0, 0.8);">${shieldHP} HP</div>`;
      const stats = `${hpLine}${stackCountLine(count, SHIELD_UI_COLOR)}`;
      const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
        { towerType: 'shield', level },
        gameState,
        { omitShopCost: true }
      );
      
      const shieldSprite = getShieldItemSpriteFilename(level);
      const shieldIcon = `<img src="assets/images/items/${shieldSprite}" style="width: 64px; height: 64px; image-rendering: pixelated;" />`;
      
      const shieldDiv = createInventoryItemWithTooltip(shieldIcon, 'Shield', stats, fullTooltipContent || '', borderColor, null, 'item', fullTooltipContent);
      applyHeroBlessingInventoryMark(shieldDiv, 'item:shield', blessingTargets);
      shieldDiv.id = `shield-to-place-level-${level}`;
      attachAutoShieldsButton(shieldDiv, gameState);
      
      if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
        shieldDiv.classList.add('upgrade-mode-dimmed');
        if (gameState.isTowerSellbackMode) shieldDiv.classList.add('sellback-mode-blocked');
        else if (gameState.inputHandler?.selectedShieldForPlacement) shieldDiv.classList.add('shield-mode-blocked');
        shieldDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
        shieldDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
      }
      
      inventoryGrid.appendChild(shieldDiv);
    });
  }
  
  // Show upgrade plans (if player has any)
  const upgradePlanCount = gameState.player.upgradePlans || 0;
  // Always check upgrade plans regardless of how they were obtained (purchased or loaded)
  if (upgradePlanCount > 0) {
    const stats = stackCountLine(upgradePlanCount, '#ff67e7');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'upgrade_plan' },
      gameState,
      { omitShopCost: true }
    );
    
    const upgradePlanIcon = `<img src="assets/images/items/upgrade_token.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    
    const upgradePlanDiv = createInventoryItemWithTooltip(upgradePlanIcon, 'Upgrade Plans', stats, fullTooltipContent || '', borderColor, handleUpgradePlanClick, 'item', fullTooltipContent);
    upgradePlanDiv.id = 'upgrade-plan-inventory';
    upgradePlanDiv.style.cursor = 'var(--cursor-default)'; // Override default
    
    // Dim non-tower items in upgrade mode
    if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
      upgradePlanDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) upgradePlanDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) upgradePlanDiv.classList.add('shield-mode-blocked');
      upgradePlanDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      upgradePlanDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    
    inventoryGrid.appendChild(upgradePlanDiv);
  }

  const treeJuiceCount = gameState.player.treeJuice || 0;
  if (treeJuiceCount > 0) {
    const stats = stackCountLine(treeJuiceCount, TREE_JUICE_COLOR);
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'town_health' },
      gameState,
      { omitShopCost: true }
    );
    const treeJuiceIcon = `<img src="assets/images/items/town_defense.png" style="width: 56px; height: auto; image-rendering: pixelated;" />`;
    const treeJuiceDiv = createInventoryItemWithTooltip(
      treeJuiceIcon,
      'Tree Juice',
      stats,
      fullTooltipContent || '',
      borderColor,
      () => handleTreeJuiceInventoryClick(gameState),
      'item',
      fullTooltipContent
    );
    treeJuiceDiv.id = 'tree-juice-inventory';
    treeJuiceDiv.style.cursor = 'var(--cursor-default)';
    if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
      treeJuiceDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) treeJuiceDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) treeJuiceDiv.classList.add('shield-mode-blocked');
      treeJuiceDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      treeJuiceDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    inventoryGrid.appendChild(treeJuiceDiv);
  }

  const timepieceCount = gameState.player.timepiece || 0;
  if (timepieceCount > 0) {
    const stats = stackCountLine(timepieceCount, TIMEPIECE_COLOR);
    const timepieceIcon = `<img src="${getTimepieceIconSrc()}" class="timepiece-inventory-sprite" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const timepieceDiv = createInventoryItemWithTooltip(
      timepieceIcon,
      'Timepiece',
      stats,
      'Start the current wave over with no penalty.',
      borderColor,
      () => handleTimepieceInventoryClick(gameState),
      'item',
      null,
      ''
    );
    timepieceDiv.id = 'timepiece-inventory';
    timepieceDiv.style.cursor = 'var(--cursor-default)';
    if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
      timepieceDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) timepieceDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) timepieceDiv.classList.add('shield-mode-blocked');
      timepieceDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      timepieceDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    inventoryGrid.appendChild(timepieceDiv);
  }

  const specialtyPlanCount = gameState.player.specialtyPlans || 0;
  if (specialtyPlanCount > 0) {
    const stats = stackCountLine(specialtyPlanCount, '#FDA801');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'specialty_plan' },
      gameState,
      { omitShopCost: true }
    );
    const specialtyPlanIcon = `<img src="assets/images/items/special.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const specialtyPlanDiv = createInventoryItemWithTooltip(
      specialtyPlanIcon,
      'Specialty Plans',
      stats,
      fullTooltipContent || '',
      borderColor,
      () => handleSpecialtyPlanInventoryClick(gameState),
      'item',
      fullTooltipContent
    );
    specialtyPlanDiv.id = 'specialty-plan-inventory';
    specialtyPlanDiv.style.cursor = 'var(--cursor-default)';
    if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
      specialtyPlanDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) specialtyPlanDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) specialtyPlanDiv.classList.add('shield-mode-blocked');
      specialtyPlanDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      specialtyPlanDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    inventoryGrid.appendChild(specialtyPlanDiv);
  }

  const superchargerCount = gameState.player.superchargers || 0;
  if (superchargerCount > 0) {
    const stats = stackCountLine(superchargerCount, '#FFD24A');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'supercharger' },
      gameState,
      { omitShopCost: true }
    );
    const superchargerIcon = `<img src="${getSuperchargerSpriteUrl()}" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const tokenCost = CONFIG.TOWER_SUPERCHARGE?.tokenCost ?? 5;
    const blockedByMode = !!(gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement);
    const canOpen = superchargerCount >= tokenCost && !blockedByMode;
    const superchargerDiv = createInventoryItemWithTooltip(
      superchargerIcon,
      'Superchargers',
      stats,
      fullTooltipContent || '',
      borderColor,
      canOpen ? () => handleSuperchargerInventoryClick(gameState) : null,
      'item',
      fullTooltipContent
    );
    superchargerDiv.id = 'supercharger-inventory';
    superchargerDiv.style.cursor = 'var(--cursor-default)';
    if (blockedByMode) {
      superchargerDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) superchargerDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) superchargerDiv.classList.add('shield-mode-blocked');
      superchargerDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      superchargerDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    inventoryGrid.appendChild(superchargerDiv);
  }

  // Show movement tokens (if player has any)
  const movementTokenCount = gameState.player.movementTokens || 0;
  if (movementTokenCount > 0) {
    const stats = stackCountLine(movementTokenCount, '#4FC3F7');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'movement_token' },
      gameState,
      { omitShopCost: true }
    );
    const movementTokenIcon = `<img src="assets/images/items/movement_token.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const movementTokenDiv = createInventoryItemWithTooltip(
      movementTokenIcon,
      'Movement Token',
      stats,
      fullTooltipContent || '',
      borderColor,
      handleMovementTokenClick,
      'item',
      fullTooltipContent,
      undefined,
      () => (isMovementTokenSellbackPickerOpen() ? null : fullTooltipContent)
    );
    movementTokenDiv.id = 'movement-token-inventory';
    movementTokenDiv.style.cursor = 'var(--cursor-default)';
    attachMovementTokenSellbackButton(movementTokenDiv, gameState);
    if (gameState.isUpgradeSelectionMode || gameState.isMovementTokenMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
      movementTokenDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) movementTokenDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) movementTokenDiv.classList.add('shield-mode-blocked');
      if (gameState.isUpgradeSelectionMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.isTowerSellbackMode || gameState.inputHandler?.selectedShieldForPlacement) {
        movementTokenDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
        movementTokenDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
      }
    }
    inventoryGrid.appendChild(movementTokenDiv);
  }

  const towerSellbackCount = gameState.player.towerSellbacks || 0;
  if (towerSellbackCount > 0) {
    const stats = stackCountLine(towerSellbackCount, '#ff2d2d');
    const extraInfo = `<div style="font-size: 11px; color: #FFFFFF; margin-top: 8px;">Sell a tower back to the shop and recieve all upgrade plans spent on it</div>`;
    const sellbackIcon = `<img src="assets/images/items/sellback.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const sellbackDiv = createInventoryItemWithTooltip(
      sellbackIcon,
      'Tower Sellback',
      stats,
      extraInfo,
      borderColor,
      handleTowerSellbackClick,
      'item',
      null,
      ''
    );
    sellbackDiv.id = 'tower-sellback-inventory';
    sellbackDiv.style.cursor = 'var(--cursor-default)';
    if (gameState.isUpgradeSelectionMode || gameState.isMovementTokenMode || gameState.isTowerSellbackMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.inputHandler?.selectedShieldForPlacement) {
      sellbackDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) sellbackDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) sellbackDiv.classList.add('shield-mode-blocked');
      if (gameState.isUpgradeSelectionMode || gameState.isTowerSellbackMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.inputHandler?.selectedShieldForPlacement) {
        sellbackDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
        sellbackDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
      }
    }
    inventoryGrid.appendChild(sellbackDiv);
  }

  const partsVoucherCount = gameState.player.partsVouchers || 0;
  if (partsVoucherCount > 0) {
    const stats = stackCountLine(partsVoucherCount, '#f7d154');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'parts_voucher' },
      gameState,
      { omitShopCost: true }
    );
    const partsVoucherIcon = `<img src="assets/images/items/parts_voucher.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const partsVoucherDiv = createInventoryItemWithTooltip(partsVoucherIcon, 'Parts Voucher', stats, fullTooltipContent || '', borderColor, handlePartsVoucherClick, 'item', fullTooltipContent);
    partsVoucherDiv.id = 'parts-voucher-inventory';
    partsVoucherDiv.style.cursor = 'var(--cursor-default)';
    if (gameState.isUpgradeSelectionMode || gameState.isMovementTokenMode || gameState.isTowerSellbackMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.inputHandler?.selectedShieldForPlacement) {
      partsVoucherDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) partsVoucherDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) partsVoucherDiv.classList.add('shield-mode-blocked');
      partsVoucherDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      partsVoucherDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    inventoryGrid.appendChild(partsVoucherDiv);
  }

  const towerRepairCount = gameState.player.towerRepairs || 0;
  if (towerRepairCount > 0) {
    const stats = stackCountLine(towerRepairCount, '#9ae6b4');
    const fullTooltipContent = gameState.inputHandler?.tooltipSystem?.getLevelUpRewardTooltipContent(
      { towerType: 'tower_repair' },
      gameState,
      { omitShopCost: true }
    );
    const repairIcon = `<img src="assets/images/items/repair.png" style="height: 64px; width: auto; image-rendering: pixelated;" />`;
    const repairDiv = createInventoryItemWithTooltip(repairIcon, 'Repair Supplies', stats, fullTooltipContent || '', borderColor, handleRepairKitClick, 'item', fullTooltipContent);
    repairDiv.id = 'tower-repair-inventory';
    repairDiv.style.cursor = 'var(--cursor-default)';
    if (gameState.isUpgradeSelectionMode || gameState.isMovementTokenMode || gameState.isTowerSellbackMode || gameState.isRepairSelectionMode || gameState.isPartsRecycleMode || gameState.inputHandler?.selectedShieldForPlacement) {
      repairDiv.classList.add('upgrade-mode-dimmed');
      if (gameState.isTowerSellbackMode) repairDiv.classList.add('sellback-mode-blocked');
      else if (gameState.inputHandler?.selectedShieldForPlacement) repairDiv.classList.add('shield-mode-blocked');
      repairDiv.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      repairDiv.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    inventoryGrid.appendChild(repairDiv);
  }

  // Movement-token phase: dim everything except towers stored during this session.
  if (gameState.isMovementTokenMode) {
    inventoryGrid.querySelectorAll('.inventory-item:not(.movement-mode-stored-target)').forEach((el) => {
      el.classList.add('upgrade-mode-dimmed', 'movement-mode-blocked');
      el.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      el.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    });
  }
  
  // Show message if no towers, suppression bombs, shields, upgrade plans, movement tokens, sellbacks, parts vouchers, or repairs in inventory
  if ((!gameState.player.inventory.storedTowers || gameState.player.inventory.storedTowers.length === 0) && 
      (!gameState.player.inventory.purchasedTowers || gameState.player.inventory.purchasedTowers.length === 0) &&
      (!gameState.player.inventory.purchasedSuppressionBombs || gameState.player.inventory.purchasedSuppressionBombs.length === 0) &&
      (!gameState.player.inventory.purchasedShields || gameState.player.inventory.purchasedShields.length === 0) &&
      upgradePlanCount === 0 &&
      treeJuiceCount === 0 &&
      timepieceCount === 0 &&
      specialtyPlanCount === 0 &&
      superchargerCount === 0 &&
      movementTokenCount === 0 &&
      towerSellbackCount === 0 &&
      partsVoucherCount === 0 &&
      towerRepairCount === 0 &&
      Math.max(0, Math.floor(Number(gameState.player.inventory.sixagons) || 0)) === 0) {
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'panel-empty';
    emptyDiv.innerHTML = `
      <p>No items in inventory</p>
      <p class="panel-empty-hint">Buy items from the shop tab</p>
    `;
    inventoryGrid.appendChild(emptyDiv);
  }

  gameState.inputHandler?.syncHeldInventorySourceFrame?.();
}

async function promptLoanArtifactToMuseum(artifactId) {
  if (
    gameState.isUpgradeSelectionMode ||
    gameState.isRepairSelectionMode ||
    gameState.isPartsRecycleMode
  ) {
    return;
  }

  const block = getArtifactMuseumLoanBlockReason(gameState, artifactId);
  if (block) {
    gameState.notificationSystem?.showToast?.(block, 3500, 'warning', { critical: true });
    return;
  }

  const def = getArtifactById(artifactId);
  if (!def) return;

  if (typeof window !== 'undefined' && window.AudioManager) {
    window.AudioManager.playSFX('button1');
  }

  const findersFee = getOrRollArtifactMuseumFindersFee(gameState, artifactId);
  const displayFindersFee = applyCurrencyGainBonuses(findersFee, gameState);
  const displayName =
    typeof def.name === 'string' && def.name === def.name.toUpperCase()
      ? def.name
          .split(' ')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ')
      : def.name || 'Artifact';

  const traderSeeks =
    artifactTraderWantsAreRevealed(gameState) && isArtifactSoughtByTrader(gameState, artifactId);
  let loanMessage = `<div style="font-size: 14px; color: #FFFFFF; line-height: 1.45; text-align: center;">Permanently loan this artifact to the museum to receive a finder's fee.</div>`;
  if (traderSeeks) {
    loanMessage +=
      '<div style="font-size: 14px; color: #FF3333; font-weight: bold; line-height: 1.45; text-align: center; margin-top: 10px;">The Artifact Trader seeks this item! You cannot trade it if you loan it out.</div>';
  }

  const confirmed = await showConfirmModal({
    title: 'Loan this artifact?',
    message: loanMessage,
    messageIsHtml: true,
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-lime',
    cost: displayFindersFee,
    costLabel: "Finder's Fee",
    currencyFloatDirection: 'gain',
    itemIcon: `<img src="assets/images/artifacts/${def.sprite}" alt="" class="artifact-sprite-smooth" style="width: 72px; height: auto;" />`,
  });

  if (!confirmed) return;

  if (!loanArtifactToMuseum(gameState, artifactId, findersFee)) {
    const again = getArtifactMuseumLoanBlockReason(gameState, artifactId);
    gameState.notificationSystem?.showToast?.(again || 'Could not loan artifact.', 3500, 'warning', { critical: true });
    return;
  }

  if (window.AudioManager) {
    window.AudioManager.playSFX('loan');
  }
  gameState.notificationSystem?.showToast?.(
    `${displayName} loaned out`,
    3500,
    'positive'
  );
  updateUI();
  updateInventory();
  updateInventoryBadge();
}

function updateInventoryArtifactsSubTab() {
  const grid = document.getElementById('inventoryGridArtifacts');
  if (!grid) return;
  grid.innerHTML = '';
  const borderColor = '#2a2a4a';
  const passIds = getOwnedShopPricePassIds(gameState);
  const hexalonSampleCount = areHexalonSamplesUnlocked(gameState) ? getHexalonSampleStack(gameState) : 0;
  const tokenVoucherCount = Math.max(0, Math.floor(Number(gameState.player.tokenVouchers) || 0));
  const hasTokenVoucher = tokenVoucherCount > 0;
  const ids = gameState.player.inventory?.collectedArtifactIds;
  const list = Array.isArray(ids) ? [...ids] : [];
  const tooltipSystem = gameState.inputHandler?.tooltipSystem;
  const selectionMode =
    gameState.isUpgradeSelectionMode ||
    gameState.isRepairSelectionMode ||
    gameState.isPartsRecycleMode;

  if (passIds.length > 0 || hexalonSampleCount > 0 || hasTokenVoucher) {
    const passesHeader = document.createElement('div');
    passesHeader.className = 'collection-passes-header';
    passesHeader.style.cssText = 'grid-column: 1 / -1; margin: 0 0 4px 2px;';
    passesHeader.textContent = 'Run Unlocks';
    grid.appendChild(passesHeader);

    if (hexalonSampleCount > 0) {
      const sprite = 'assets/images/items/hexalon_sample.png';
      const icon = `<img src="${sprite}" alt="" class="collectible-sprite-smooth" />`;
      const stackLine = stackCountLine(hexalonSampleCount, '#4FC3F7');
      const getLiveTooltip = tooltipSystem
        ? () => tooltipSystem.getHexalonSampleCollectionTooltipContent(gameState)
        : null;
      const sampleCard = createInventoryItemWithTooltip(
        icon,
        'Hexalon Sample',
        stackLine,
        '',
        borderColor,
        null,
        'artifact',
        null,
        undefined,
        getLiveTooltip
      );
      sampleCard.id = 'hexalon-sample-stack';
      sampleCard.classList.add('collection-pass-item');
      if (selectionMode) sampleCard.classList.add('upgrade-mode-dimmed');
      grid.appendChild(sampleCard);
    }

    passIds.forEach((passId) => {
      const def = getShopPricePassDef(passId);
      if (!def) return;
      const icon = `<img src="assets/images/items/${def.sprite}" alt="" class="collectible-sprite-smooth" />`;
      const getLiveTooltip = tooltipSystem
        ? () => tooltipSystem.getShopPricePassTooltipContent(passId, gameState)
        : null;
      const div = createInventoryItemWithTooltip(
        icon,
        def.name,
        '',
        '',
        borderColor,
        null,
        'artifact',
        null,
        undefined,
        getLiveTooltip
      );
      div.id = `shop-price-pass-${passId}`;
      div.classList.add('collection-pass-item');
      if (selectionMode) {
        div.classList.add('upgrade-mode-dimmed');
      }
      grid.appendChild(div);
    });

    if (hasTokenVoucher) {
      const icon = `<img src="assets/images/items/token_voucher.png" alt="" class="collectible-sprite-smooth" />`;
      const stackLine = tokenVoucherCount > 1 ? stackCountLine(tokenVoucherCount, '#4FC3F7') : '';
      const getLiveTooltip = tooltipSystem
        ? () => tooltipSystem.getLevelUpRewardTooltipContent(
          { towerType: 'token_voucher' },
          gameState,
          { omitShopCost: true },
        )
        : null;
      const voucherCard = createInventoryItemWithTooltip(
        icon,
        'Token Voucher',
        stackLine,
        '',
        borderColor,
        null,
        'artifact',
        null,
        undefined,
        getLiveTooltip,
      );
      voucherCard.id = 'token-voucher-collection';
      voucherCard.classList.add('collection-pass-item');
      if (selectionMode) voucherCard.classList.add('upgrade-mode-dimmed');
      grid.appendChild(voucherCard);
    }
  }

  const awardCounts = emptyGroupFeatStreaks(gameState.groupFeatAwardCounts);
  const awardStreaks = emptyGroupFeatStreaks(gameState.groupFeatStreaks);
  const visibleAwardIds = GROUP_FEAT_IDS.filter((id) => hasGroupFeatAwardBeenEarnedThisRun(gameState, id));
  const hasRunUnlocksSection = passIds.length > 0 || hexalonSampleCount > 0 || hasTokenVoucher;
  if (visibleAwardIds.length > 0) {
    const awardsHeader = document.createElement('div');
    awardsHeader.className = 'collection-awards-header';
    awardsHeader.style.cssText = `grid-column: 1 / -1; margin: ${hasRunUnlocksSection ? '12px' : '0'} 0 4px 2px;`;
    awardsHeader.textContent = 'Awards';
    grid.appendChild(awardsHeader);

    const accoladesBtn = document.createElement('button');
    accoladesBtn.type = 'button';
    accoladesBtn.id = 'collectionAccoladesBtn';
    accoladesBtn.className = 'choice-btn cta-button cta-purple cta-small collection-accolades-btn';
    accoladesBtn.textContent = 'War Council';
    accoladesBtn.style.cssText = 'grid-column: 1 / -1; width: 100%; margin: 4px 0 8px; box-sizing: border-box;';
    if (selectionMode) {
      accoladesBtn.disabled = true;
      accoladesBtn.classList.add('upgrade-mode-dimmed');
    } else {
      accoladesBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleOpenAccoladesFromCollection(gameState);
      });
    }
    grid.appendChild(accoladesBtn);

    const awardCountColors = {
      defender: '#5CFF4A',
      hunter: '#FF3A3A',
      protector: '#4AF8FF',
    };

    for (const awardId of visibleAwardIds) {
      const count = Math.max(0, Math.floor(Number(awardCounts[awardId]) || 0));
      const streakNow = Math.max(0, Math.floor(Number(awardStreaks[awardId]) || 0));
      const label = GROUP_FEAT_LABELS[awardId] || awardId;
      const icon = `<img src="${getGroupFeatSpriteUrl(awardId)}" alt="" class="collectible-sprite-smooth" />`;
      const stats = count > 0 ? stackCountLine(count, awardCountColors[awardId] || '#FFFFFF') : '';
      const tooltipHtml = groupFeatAwardCollectionTooltipHtml(awardId, gameState);
      const card = createInventoryItemWithTooltip(
        icon,
        `${label} Award`,
        stats,
        '',
        borderColor,
        null,
        'artifact',
        tooltipHtml,
      );
      card.id = `collection-award-${awardId}`;
      card.classList.add('collection-award-item', `collection-award-item--${awardId}`);
      if (!selectionMode) {
        card.classList.add('collection-award-item--clickable');
        card.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          handleAwardCollectionClick(gameState, awardId);
        });
      }
      if (streakNow > 0) {
        const streakEl = document.createElement('div');
        streakEl.className = 'collection-award-streak-peak collection-award-streak-current';
        streakEl.textContent = String(streakNow);
        streakEl.setAttribute('aria-hidden', 'true');
        card.appendChild(streakEl);
      }
      if (selectionMode) card.classList.add('upgrade-mode-dimmed');
      grid.appendChild(card);
    }
  }

  if (list.length > 0) {
    const artifactsHeader = document.createElement('div');
    artifactsHeader.className = 'collection-artifacts-header';
    const marginTop = hasRunUnlocksSection || visibleAwardIds.length > 0;
    artifactsHeader.style.cssText = `grid-column: 1 / -1; margin: ${marginTop ? '12px' : '0'} 0 4px 2px;`;
    artifactsHeader.textContent = 'Artifacts';
    grid.appendChild(artifactsHeader);

    // Shortcut only after this run's post-wave trader screen has been shown.
    if (artifactTraderWantsAreRevealed(gameState)) {
      const traderBtn = document.createElement('button');
      traderBtn.type = 'button';
      traderBtn.id = 'collectionArtifactTraderBtn';
      traderBtn.className = 'choice-btn cta-button cta-orange cta-small collection-artifact-trader-btn';
      traderBtn.textContent = 'Artifact Trader';
      traderBtn.style.cssText = 'grid-column: 1 / -1; width: 100%; margin: 4px 0 8px; box-sizing: border-box;';
      if (selectionMode) {
        traderBtn.disabled = true;
        traderBtn.classList.add('upgrade-mode-dimmed');
      } else {
        traderBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (window.AudioManager) window.AudioManager.playSFX('button1');
          const opened = gameState.waveSystem?.showArtifactTraderReviewModal?.();
          if (!opened) {
            gameState.notificationSystem?.showToast?.(
              'Artifact Trader is unavailable right now.',
              3000,
              'warning',
              { critical: true }
            );
          }
        });
      }
      grid.appendChild(traderBtn);
    }
  }

  list.forEach((artifactId) => {
    const def = getArtifactById(artifactId);
    if (!def) return;
    const onLoan = isArtifactLoanedToMuseum(gameState, artifactId);
    const traded = isArtifactTradedToTrader(gameState, artifactId);
    const icon = `<img src="assets/images/artifacts/${def.sprite}" alt="" class="artifact-sprite-smooth" />`;
    const canLoan = !onLoan && !traded && !selectionMode;
    const onClick = canLoan ? () => promptLoanArtifactToMuseum(artifactId) : null;
    const getLiveTooltip = tooltipSystem
      ? () => tooltipSystem.getArtifactTooltipContentForInventory(artifactId, gameState)
      : null;

    const div = createInventoryItemWithTooltip(
      icon,
      def.name,
      '',
      '',
      borderColor,
      onClick,
      'artifact',
      null,
      undefined,
      getLiveTooltip
    );
    div.id = `artifact-inventory-${artifactId}`;
    if (traded) {
      div.classList.add('museum-traded');
    } else if (onLoan) {
      div.classList.add('museum-on-loan');
    } else if (canLoan) {
      div.classList.add('artifact-loanable');
    }
    if (selectionMode) {
      div.classList.add('upgrade-mode-dimmed');
      div.addEventListener('mouseenter', () => gameState.inputHandler?.setCursorForInventoryHover(false));
      div.addEventListener('mouseleave', () => gameState.inputHandler?.resetCursorToDefault());
    }
    grid.appendChild(div);
  });
  if (list.length === 0 && passIds.length === 0 && hexalonSampleCount === 0 && !hasTokenVoucher && !hasAnyGroupFeatAwardsThisRun(gameState)) {
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'panel-empty';
    emptyDiv.innerHTML = `
      <p>Your collection is empty</p>
      <p class="panel-empty-hint">Rare artifacts found on the map and collected by water will appear here.</p>
    `;
    grid.appendChild(emptyDiv);
  }
}

function updateInventoryTab() {
  normalizePurchasedSuppressionBombs(gameState.player?.inventory);
  const invRoot = document.getElementById('inventoryTab');
  if (!invRoot) {
    updateInventoryItemsSubTab();
    return;
  }
  const activeBtn = invRoot.querySelector('.shop-sub-tab-button.active[data-inventory-sub-tab]');
  const sub = activeBtn?.dataset?.inventorySubTab || 'items';
  if (sub === 'artifacts') {
    updateInventoryArtifactsSubTab();
  } else {
    updateInventoryItemsSubTab();
  }
}

function countUnseenCollectedArtifacts() {
  const inv = gameState.player.inventory;
  if (!inv || !Array.isArray(inv.collectedArtifactIds)) return 0;
  const seen = new Set(Array.isArray(inv.seenCollectedArtifactIds) ? inv.seenCollectedArtifactIds : []);
  return inv.collectedArtifactIds.filter((id) => id && !seen.has(id)).length;
}

function markCollectedArtifactsAsSeen() {
  const inv = gameState.player.inventory;
  if (!inv || !Array.isArray(inv.collectedArtifactIds)) return;
  if (!Array.isArray(inv.seenCollectedArtifactIds)) inv.seenCollectedArtifactIds = [];
  inv.seenCollectedArtifactIds = [...new Set([...inv.seenCollectedArtifactIds, ...inv.collectedArtifactIds])];
}

// Update inventory badge
function updateInventoryBadge() {
  migrateSeenShopItems(gameState);
  syncNewlyUnlockedFromSeen(gameState);

  const inventoryBadge = document.getElementById('inventoryBadge');
  const shopBadge = document.getElementById('shopBadge');
  
  // Update inventory badge: show count of distinct frames in Inventory > Items only
  // (stacked items like upgrade plans / movement tokens count as 1; Collection artifacts are excluded).
  if (inventoryBadge) {
    const purchasedTowers = gameState.player.inventory.purchasedTowers ? gameState.player.inventory.purchasedTowers.length : 0;
    const storedTowers = gameState.player.inventory.storedTowers ? gameState.player.inventory.storedTowers.length : 0;
    const bombs = gameState.player.inventory.purchasedSuppressionBombs || [];
    const shields = gameState.player.inventory.purchasedShields || [];
    const bombStackSlots = bombs.length ? groupInventoryItemsByLevel(bombs).size : 0;
    const shieldStackSlots = shields.length ? groupInventoryItemsByLevel(shields).size : 0;
    const hasUpgradePlans = (gameState.player.upgradePlans || 0) > 0;
    const hasTreeJuice = (gameState.player.treeJuice || 0) > 0;
    const hasSpecialtyPlans = (gameState.player.specialtyPlans || 0) > 0;
    const hasSuperchargers = (gameState.player.superchargers || 0) > 0;
    const hasMovementTokens = (gameState.player.movementTokens || 0) > 0;
    const hasTowerSellbacks = (gameState.player.towerSellbacks || 0) > 0;
    const hasPartsVouchers = (gameState.player.partsVouchers || 0) > 0;
    const hasTowerRepairs = (gameState.player.towerRepairs || 0) > 0;
    const hasSixagons = Math.max(0, Math.floor(Number(gameState.player.inventory?.sixagons) || 0)) > 0;
    const distinctFrameCount = purchasedTowers + storedTowers + bombStackSlots + shieldStackSlots
      + (hasUpgradePlans ? 1 : 0)
      + (hasTreeJuice ? 1 : 0)
      + (hasSpecialtyPlans ? 1 : 0)
      + (hasSuperchargers ? 1 : 0)
      + (hasMovementTokens ? 1 : 0)
      + (hasTowerSellbacks ? 1 : 0)
      + (hasPartsVouchers ? 1 : 0)
      + (hasTowerRepairs ? 1 : 0)
      + (hasSixagons ? 1 : 0);
    
    if (distinctFrameCount > 0) {
      inventoryBadge.textContent = distinctFrameCount;
      inventoryBadge.style.display = 'flex';
      
      // Skip initial bounce animation if flag is set (e.g., for town health purchases that don't add items)
      if (!gameState.skipInventoryBadgeAnimation) {
        // Add dramatic bounce animation initially
        inventoryBadge.style.animation = 'none'; // Reset animation
        setTimeout(() => {
          inventoryBadge.style.animation = 'inventoryBounce 0.8s ease-out';
          
          // After bounce completes, start steady pulsing
          setTimeout(() => {
            inventoryBadge.style.animation = 'inventoryPulse 1.2s ease-in-out infinite';
          }, 800);
        }, 10);
      } else {
        // Clear the flag after checking it
        gameState.skipInventoryBadgeAnimation = false;
        // Skip the bounce but still apply the continuous pulse
        inventoryBadge.style.animation = 'inventoryPulse 1.2s ease-in-out infinite';
      }
    } else {
      inventoryBadge.style.display = 'none';
      inventoryBadge.style.animation = 'none'; // Stop any ongoing animation
    }
  }
  
  // Update sub-tab badges first (we'll use these for the main badge).
  // Tutorial unlocks several shop items at once, so hide the gold "new" badges.
  const playerLevel = gameState.player.level;
  const suppressShopNewBadges = !!gameState.tutorialMode;
  
  // Towers sub-tab badge
  const towersBadge = document.getElementById('shopSubTabBadgeTowers');
  let unseenTowers = 0;
  if (towersBadge) {
    unseenTowers = suppressShopNewBadges ? 0 : countUnseenVisibleShopTowers(gameState, playerLevel);
    if (unseenTowers > 0) {
      towersBadge.textContent = unseenTowers;
      towersBadge.style.display = 'flex';
      towersBadge.style.animation = 'inventoryPulse 1.2s ease-in-out infinite';
    } else {
      towersBadge.style.display = 'none';
      towersBadge.style.animation = 'none';
    }
  }
  
  // Items sub-tab badge
  const itemsBadge = document.getElementById('shopSubTabBadgeItems');
  let unseenItems = 0;
  if (itemsBadge) {
    unseenItems = suppressShopNewBadges ? 0 : countUnseenVisibleShopItemsCategory(gameState, playerLevel);
    if (unseenItems > 0) {
      itemsBadge.textContent = unseenItems;
      itemsBadge.style.display = 'flex';
      itemsBadge.style.animation = 'inventoryPulse 1.2s ease-in-out infinite';
    } else {
      itemsBadge.style.display = 'none';
      itemsBadge.style.animation = 'none';
    }
  }
  
  // Power-ups sub-tab badge
  const powerupsBadge = document.getElementById('shopSubTabBadgePowerups');
  let unseenPowerups = 0;
  if (powerupsBadge) {
    unseenPowerups = suppressShopNewBadges ? 0 : countUnseenVisibleShopPowerups(gameState, playerLevel);
    if (unseenPowerups > 0) {
      powerupsBadge.textContent = unseenPowerups;
      powerupsBadge.style.display = 'flex';
      powerupsBadge.style.animation = 'inventoryPulse 1.2s ease-in-out infinite';
    } else {
      powerupsBadge.style.display = 'none';
      powerupsBadge.style.animation = 'none';
    }
  }

  const inventoryArtifactsBadge = document.getElementById('inventorySubTabBadgeArtifacts');
  if (inventoryArtifactsBadge) {
    const unseenArtifacts = countUnseenCollectedArtifacts();
    if (unseenArtifacts > 0) {
      inventoryArtifactsBadge.textContent = unseenArtifacts;
      inventoryArtifactsBadge.style.display = 'flex';
      inventoryArtifactsBadge.style.animation = 'inventoryPulse 1.2s ease-in-out infinite';
    } else {
      inventoryArtifactsBadge.style.display = 'none';
      inventoryArtifactsBadge.style.animation = 'none';
    }
  }
  
  // Update main shop badge with cumulative count (towers + items + power-ups)
  if (shopBadge) {
    const totalUnseen = unseenTowers + unseenItems + unseenPowerups;
    
    if (totalUnseen > 0) {
      shopBadge.textContent = totalUnseen;
      shopBadge.style.display = 'flex';
      
      // Add pulse animation
      shopBadge.style.animation = 'inventoryPulse 1.2s ease-in-out infinite';
    } else {
      shopBadge.style.display = 'none';
      shopBadge.style.animation = 'none';
    }
  }
}

// Trigger tower purchase animation
function triggerTowerPurchaseAnimation(towerType) {
  // Find the newly added tower item in the inventory
  setTimeout(() => {
    const inventoryItems = document.querySelectorAll('.inventory-item');
    const lastItem = inventoryItems[inventoryItems.length - 1];
    
    if (lastItem) {
      // Add purchase animation to the new tower item
      lastItem.style.animation = 'towerPurchase 0.5s ease-out';
      
      // Remove animation after it completes
      setTimeout(() => {
        lastItem.style.animation = '';
      }, 500);
    }
  }, 50); // Small delay to ensure DOM is updated
}

// Trigger suppression bomb purchase animation
function triggerSuppressionBombPurchaseAnimation(level) {
  // Find the newly added suppression bomb item in the inventory
  setTimeout(() => {
    const inventoryItems = document.querySelectorAll('.inventory-item');
    const lastItem = inventoryItems[inventoryItems.length - 1];
    
    if (lastItem) {
      // Add purchase animation to the new suppression bomb item
      lastItem.style.animation = 'towerPurchase 0.5s ease-out';
      
      // Remove animation after it completes
      setTimeout(() => {
        lastItem.style.animation = '';
      }, 500);
    }
  }, 50); // Small delay to ensure DOM is updated
}

// Buy a tower with currency
function buyTower(towerType) {
  if (!isMetaItemUnlocked(gameState, towerType)) return;
  if (getTowerBaseShopCost(towerType) <= 0) return;

  const purchasedCount = getTowerPurchasesForType(gameState, towerType);
  const cost = getTowerShopCost(towerType, purchasedCount, gameState);

  if (gameState.player.currency >= cost) {
    gameState.player.currency -= cost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(cost);
    rs?.recordShopPurchase?.('tower', { towerType, currency: cost });
    const rid = rs?.allocateTowerInstanceId?.();
    rs?.recordTowerShopPurchase?.({
      towerType,
      rangeLevel: 1,
      powerLevel: 1,
      runStatsInstanceId: rid ?? null,
    });
    
    // Initialize purchasedTowers array if it doesn't exist
    if (!gameState.player.inventory.purchasedTowers) {
      gameState.player.inventory.purchasedTowers = [];
    }
    
    // Add the new tower to the purchased towers array
    gameState.player.inventory.purchasedTowers.push({
      type: towerType,
      rangeLevel: 1,
      powerLevel: 1,
      ...(rid != null ? { runStatsInstanceId: rid } : {}),
    });

    if (!gameState.player.towerPurchasesByType || typeof gameState.player.towerPurchasesByType !== 'object') {
      gameState.player.towerPurchasesByType = {};
    }
    gameState.player.towerPurchasesByType[towerType] = purchasedCount + 1;
    
    // Trigger purchase animation
    triggerTowerPurchaseAnimation(towerType);
    
    // Update UI
    updateInventory();
    updateUI(); // Update currency display
  }
}

function buySuppressionBomb(level) {
  const safeLevel = clampSuppressionBombLevel(level);
  const purchasedCount = getSuppressionBombPurchasesForLevel(gameState, safeLevel);
  const cost = getSuppressionBombShopCost(safeLevel, purchasedCount, gameState);
  
  if (gameState.player.currency >= cost) {
    gameState.player.currency -= cost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(cost);
    rs?.recordShopPurchase?.('suppression_bomb', { level: safeLevel, currency: cost });
    
    // Initialize purchasedSuppressionBombs array if it doesn't exist
    if (!gameState.player.inventory.purchasedSuppressionBombs) {
      gameState.player.inventory.purchasedSuppressionBombs = [];
    }
    
    // Add the new suppression bomb to the purchased suppression bombs array
    const totalUses = getSuppressionBombTotalUses(safeLevel);
    gameState.player.inventory.purchasedSuppressionBombs.push({
      type: 'suppression_bomb',
      level: safeLevel,
      totalUses,
      usesRemaining: totalUses,
    });

    if (!gameState.player.suppressionBombPurchasesByLevel || typeof gameState.player.suppressionBombPurchasesByLevel !== 'object') {
      gameState.player.suppressionBombPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
    }
    gameState.player.suppressionBombPurchasesByLevel[safeLevel] = purchasedCount + 1;
    
    // Trigger purchase animation
    triggerSuppressionBombPurchaseAnimation(safeLevel);
    
    // Update UI
    updateInventory();
    updateUI(); // Update currency display
  }
}

function buyEmp() {
  const cost = getEmpShopCost(gameState);
  if (gameState.player.currency < cost) return;

  gameState.player.currency -= cost;
  const rs = gameState.runStats;
  rs?.recordShopSpend?.(cost);
  rs?.recordShopPurchase?.('emp', { currency: cost });

  if (!gameState.player.inventory.purchasedEmps) {
    gameState.player.inventory.purchasedEmps = [];
  }
  gameState.player.inventory.purchasedEmps.push({ type: 'emp' });
  gameState.player.empPurchases = getEmpPurchasesForRun(gameState) + 1;

  updateInventory();
  updateUI();
}

function buyHexelixir() {
  const cost = getHexelixirShopCost(gameState);
  if (gameState.player.currency < cost) return;

  gameState.player.currency -= cost;
  const rs = gameState.runStats;
  rs?.recordShopSpend?.(cost);
  rs?.recordShopPurchase?.('hexelixir', { currency: cost });

  if (!gameState.player.inventory.purchasedHexelixirs) {
    gameState.player.inventory.purchasedHexelixirs = [];
  }
  gameState.player.inventory.purchasedHexelixirs.push({ type: 'hexelixir' });
  gameState.player.hexelixirPurchases = getHexelixirPurchasesForRun(gameState) + 1;

  updateInventory();
  updateUI();
}

function buyTimepiece() {
  const cost = getTimepieceShopCost(gameState);
  if (gameState.player.currency < cost) return;

  gameState.player.currency -= cost;
  const rs = gameState.runStats;
  rs?.recordShopSpend?.(cost);
  rs?.recordShopPurchase?.('timepiece', { currency: cost });

  grantTimepiece(gameState, 1);
  gameState.player.timepiecePurchases = getTimepiecePurchasesForRun(gameState) + 1;

  updateInventory();
  updateUI();
}

/** Pricing row HTML for suppression/shield bundle receipt modals. */
function buildBundleReceiptValueHtml(retailTotal, cost) {
  const retailStr = `$${retailTotal.toLocaleString()}`;
  const paidStr = `$${cost.toLocaleString()}`;
  const mutedColor = retailTotal < cost ? '#ff4466' : 'rgba(0,255,136,0.58)';
  const highlightColor = retailTotal < cost ? '#ff4466' : '#00FF88';
  return `
<span style="display:flex;align-items:baseline;justify-content:center;flex-wrap:wrap;margin-top:16px;text-align:center;">
  <span style="color:${mutedColor};font-size:26px;font-weight:400;">A&nbsp;</span>
  <span class="modal-luckiest-figure" style="color:${highlightColor};font-size:26px;">${retailStr}</span>
  <span style="color:${mutedColor};font-size:26px;font-weight:400;">&nbsp;value for&nbsp;</span>
  <span class="modal-luckiest-figure" style="color:${mutedColor};font-size:26px;">${paidStr}</span>
  <span style="color:${mutedColor};font-size:26px;font-weight:400;">!</span>
</span>`;
}

/**
 * @param {string} receiptHtml
 * @param {{ hasMoreReceipts?: boolean }} [opts]
 * @returns {Promise<boolean|string>}
 */
function showBundleReceiptModal(receiptHtml, { hasMoreReceipts = false } = {}) {
  return showConfirmModal({
    title: 'Your Bundle!',
    message: receiptHtml,
    messageIsHtml: true,
    hideCancel: true,
    confirmText: 'Done',
    confirmButtonClass: 'cta-blue',
    pinDialogRight: true,
    cost: null,
    extraConfirmText: hasMoreReceipts ? 'Next Bundle' : null,
    extraConfirmButtonClass: 'cta-purple',
    extraConfirmBeforePrimary: true,
    extraConfirmValue: BUNDLE_RECEIPT_NEXT,
  });
}

async function buySuppressionBombBundle({ hasMoreReceipts = false, skipReceipt = false } = {}) {
  const cost = getSuppressionBundleShopCost(getTotalSuppressionBombUnitsPurchased(gameState), gameState);
  if (gameState.player.currency < cost) return { ok: false, cost: 0, result: false };

  gameState.player.currency -= cost;
  const rs = gameState.runStats;
  rs?.recordShopSpend?.(cost);

  if (!gameState.player.inventory.purchasedSuppressionBombs) {
    gameState.player.inventory.purchasedSuppressionBombs = [];
  }
  if (!gameState.player.suppressionBombPurchasesByLevel || typeof gameState.player.suppressionBombPurchasesByLevel !== 'object') {
    gameState.player.suppressionBombPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
  }

  const counts = {};
  for (let lv = 1; lv <= getSuppressionBombMaxLevel(); lv++) counts[lv] = 0;
  let retailTotal = 0;
  const playerLevel = gameState.player?.level ?? 1;
  const unlockedLevels = [];
  for (let lv = 1; lv <= getSuppressionBombMaxLevel(); lv++) {
    if (!isMetaItemUnlocked(gameState, `suppression_bomb_${lv}`)) continue;
    if (!getTowerUnlockStatus('suppression_bomb', playerLevel, lv, false).unlocked) continue;
    unlockedLevels.push(lv);
  }
  const pool = unlockedLevels.length > 0 ? unlockedLevels : [1];
  const purchaseTracker = { ...gameState.player.suppressionBombPurchasesByLevel };
  for (let i = 0; i < 10; i++) {
    const level = pickRandomSuppressionBundleLevel(pool);
    counts[level] = (counts[level] || 0) + 1;
    const bought = Math.max(0, Math.floor(Number(purchaseTracker[level]) || 0));
    retailTotal += getSuppressionBombShopCost(level, bought, gameState);
    purchaseTracker[level] = bought + 1;
    const totalUses = getSuppressionBombTotalUses(level);
    gameState.player.inventory.purchasedSuppressionBombs.push({
      type: 'suppression_bomb',
      level,
      totalUses,
      usesRemaining: totalUses,
    });
  }
  gameState.player.suppressionBombPurchasesByLevel = purchaseTracker;

  rs?.recordShopPurchase?.('suppression_bundle', {
    currency: cost,
    retailValue: retailTotal,
    counts: { ...counts },
  });

  updateInventory();
  updateUI();

  const cUse = SUPPRESSION_BOMB_INVENTORY_COUNT_COLOR;
  const iconColumns = Object.keys(counts)
    .map(Number)
    .filter((lv) => counts[lv] > 0)
    .sort((a, b) => a - b)
    .map(
      (lv) => `
<span style="display:inline-flex;flex-direction:column;align-items:center;justify-content:flex-start;margin:0 10px;">
  <img src="assets/images/items/suppression_${lv}.png" style="width:56px;height:auto;image-rendering:pixelated;" alt="Level ${lv}" />
  <span class="modal-luckiest-figure" style="margin-top:8px;font-size:17px;color:${cUse};">x${counts[lv]}</span>
</span>`
    )
    .join('');
  const receiptHtml = `
<span style="display:flex;flex-direction:row;flex-wrap:wrap;justify-content:center;align-items:flex-start;text-align:center;margin-bottom:6px;">${iconColumns}</span>
${buildBundleReceiptValueHtml(retailTotal, cost)}
`.trim();

  if (skipReceipt) return { ok: true, cost, result: true };
  const result = await showBundleReceiptModal(receiptHtml, { hasMoreReceipts });
  return { ok: true, cost, result };
}

function buyShield(level) {
  const safeLevel = clampShieldLevel(level);
  const purchasedCount = getShieldPurchasesForLevel(gameState, safeLevel);
  const cost = getShieldShopCost(safeLevel, purchasedCount, gameState);
  
  if (gameState.player.currency >= cost) {
    gameState.player.currency -= cost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(cost);
    rs?.recordShopPurchase?.('shield', { level: safeLevel, currency: cost });
    
    // Initialize purchasedShields array if it doesn't exist
    if (!gameState.player.inventory.purchasedShields) {
      gameState.player.inventory.purchasedShields = [];
    }
    
    // Add the new shield to the purchased shields array
    gameState.player.inventory.purchasedShields.push({
      type: 'shield',
      level: safeLevel
    });

    if (!gameState.player.shieldPurchasesByLevel || typeof gameState.player.shieldPurchasesByLevel !== 'object') {
      gameState.player.shieldPurchasesByLevel = { 1: 0, 2: 0, 3: 0, 4: 0 };
    }
    gameState.player.shieldPurchasesByLevel[1] = purchasedCount + 1;
    gameState.player.shieldPurchasesByLevel[2] = 0;
    gameState.player.shieldPurchasesByLevel[3] = 0;
    gameState.player.shieldPurchasesByLevel[4] = 0;
    
    // Tutorial step 24: advance happens in confirm click handler; no advance needed here
    
    // Update UI
    updateInventory();
    updateUI(); // Update currency display
  }
}

// Buy Tree Juice with currency (goes to inventory; spend later to raise grove HP)
function buyTownHealthUpgrade(quantity = 1) {
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  if (qty <= 0) return;
  const startPurchased = gameState.player.townHealthUpgradesPurchased || 0;
  const totalCost = getEscalatingShopBulkCost(getTownUpgradeShopCost, startPurchased, qty);
  if ((gameState.player.currency || 0) >= totalCost) {
    gameState.player.currency -= totalCost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(totalCost);
    for (let i = 0; i < qty; i++) {
      const cost = getTownUpgradeShopCost(startPurchased + i, gameState);
      rs?.recordShopPurchase?.('town_health', { currency: cost });
    }
    gameState.player.townHealthUpgradesPurchased = startPurchased + qty;
    grantTreeJuice(gameState, qty);

    if (gameState.notificationSystem) {
      gameState.notificationSystem.showToast(
        qty === 1 ? 'Tree Juice purchased!' : `${qty} Tree Juice purchased!`,
        3000,
        'positive'
      );
    }

    updateInventory();
    updateUI();
  }
}

// Buy an upgrade token with currency
function buyUpgradePlan(quantity = 1) {
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  if (qty <= 0) return;
  const startPurchased = gameState.player.upgradePlansPurchased || 0;
  const totalCost = getEscalatingShopBulkCost(getUpgradePlanShopCost, startPurchased, qty);
  if ((gameState.player.currency || 0) >= totalCost) {
    gameState.player.currency -= totalCost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(totalCost);
    for (let i = 0; i < qty; i++) {
      const unitCost = getUpgradePlanShopCost(startPurchased + i, gameState);
      rs?.recordShopPurchase?.('upgrade_plan', { currency: unitCost });
      rs?.recordUpgradePlanFromShop?.();
    }
    if (!gameState.player.upgradePlans) {
      gameState.player.upgradePlans = 0;
    }
    gameState.player.upgradePlans += qty;
    gameState.player.upgradePlansPurchased = startPurchased + qty;
    
    if (gameState.notificationSystem) {
      gameState.notificationSystem.showToast(
        qty === 1 ? 'Upgrade plan purchased!' : `${qty} upgrade plans purchased!`,
        3000,
        'positive'
      );
    }
    
    updateInventory();
    updateUI();
  }
}

// Buy a movement token with currency (cost rises after each shop purchase this run)
function buyMovementToken(quantity = 1) {
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  if (qty <= 0) return;
  const startPurchased = gameState.player.movementTokensPurchased || 0;
  const totalCost = getMovementTokenBulkShopCost(startPurchased, qty);
  if ((gameState.player.currency || 0) >= totalCost) {
    gameState.player.currency -= totalCost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(totalCost);
    for (let i = 0; i < qty; i++) {
      const cost = getMovementTokenShopCost(startPurchased + i);
      rs?.recordShopPurchase?.('movement_token', { currency: cost });
      rs?.recordMovementTokenFromShop?.();
    }
    if (!gameState.player.movementTokens) {
      gameState.player.movementTokens = 0;
    }
    gameState.player.movementTokens += qty;
    gameState.player.movementTokensPurchased = startPurchased + qty;
    if (gameState.notificationSystem) {
      gameState.notificationSystem.showToast(
        qty === 1 ? 'Movement token purchased!' : `${qty} movement tokens purchased!`,
        3000,
        'positive'
      );
    }
    updateInventory();
    updateUI();
  }
}

function buyTowerSellback(quantity = 1) {
  if (!isMetaItemUnlocked(gameState, 'tower_sellback')) return;
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  if (qty <= 0) return;

  const startPurchased = gameState.player.towerSellbacksPurchased || 0;
  const totalCost = getEscalatingShopBulkCost(getTowerSellbackShopCost, startPurchased, qty);
  if ((gameState.player.currency || 0) >= totalCost) {
    gameState.player.currency -= totalCost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(totalCost);
    for (let i = 0; i < qty; i++) {
      const unitCost = getTowerSellbackShopCost(startPurchased + i);
      rs?.recordShopPurchase?.('tower_sellback', { currency: unitCost });
    }

    gameState.player.towerSellbacks = (gameState.player.towerSellbacks || 0) + qty;
    gameState.player.towerSellbacksPurchased = startPurchased + qty;
    gameState.notificationSystem?.showToast(
      qty === 1 ? 'Tower Sellback purchased!' : `${qty} Tower Sellbacks purchased!`,
      3000,
      'positive'
    );

    updateInventory();
    updateUI();
  }
}

function buyPartsVoucher(quantity = 1) {
  if (!isMetaItemUnlocked(gameState, 'parts_voucher')) return;
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  if (qty <= 0) return;

  const startPurchased = gameState.player.partsVouchersPurchased || 0;
  const totalCost = getEscalatingShopBulkCost(getPartsVoucherShopCost, startPurchased, qty);
  if ((gameState.player.currency || 0) >= totalCost) {
    gameState.player.currency -= totalCost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(totalCost);
    for (let i = 0; i < qty; i++) {
      const unitCost = getPartsVoucherShopCost(startPurchased + i);
      rs?.recordShopPurchase?.('parts_voucher', { currency: unitCost });
    }

    gameState.player.partsVouchers = (gameState.player.partsVouchers || 0) + qty;
    gameState.player.partsVouchersPurchased = startPurchased + qty;
    gameState.notificationSystem?.showToast(
      qty === 1 ? 'Parts Voucher purchased!' : `${qty} Parts Vouchers purchased!`,
      3000,
      'positive'
    );

    updateInventory();
    updateUI();
  }
}

function buyTokenVoucher() {
  if (!isMetaItemUnlocked(gameState, 'token_voucher')) return;
  if ((gameState.player.tokenVouchers || 0) > 0) return;

  const cost = CONFIG.TOKEN_VOUCHER_COST;
  if ((gameState.player.currency || 0) >= cost) {
    gameState.player.currency -= cost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(cost);
    rs?.recordShopPurchase?.('token_voucher', { currency: cost });

    gameState.player.tokenVouchers = (gameState.player.tokenVouchers || 0) + 1;
    gameState.notificationSystem?.showToast('Token Voucher purchased!', 3000, 'positive');

    updateShop();
    updateInventory();
    updateUI();
  }
}

function buyTowerRepairKit(quantity = 1) {
  if (!isTowerRepairShopUnlocked(gameState)) return;
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  if (qty <= 0) return;

  const startPurchased = gameState.player.towerRepairsPurchased || 0;
  const totalCost = getEscalatingShopBulkCost(getTowerRepairShopCost, startPurchased, qty);
  if ((gameState.player.currency || 0) >= totalCost) {
    gameState.player.currency -= totalCost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(totalCost);
    for (let i = 0; i < qty; i++) {
      const unitCost = getTowerRepairShopCost(startPurchased + i, gameState);
      rs?.recordShopPurchase?.('tower_repair', { currency: unitCost });
    }

    gameState.player.towerRepairs = (gameState.player.towerRepairs || 0) + qty;
    gameState.player.towerRepairsPurchased = startPurchased + qty;
    gameState.notificationSystem?.showToast(
      qty === 1 ? 'Repair Supplies purchased!' : `${qty} Repair Supplies purchased!`,
      3000,
      'positive'
    );

    updateInventory();
    updateUI();
  }
}

function buyPowerUp(powerUpId, quantity = 1) {
  const powerUp = CONFIG.POWER_UPS[powerUpId];
  if (!powerUp) return;
  if (!isMetaItemUnlocked(gameState, powerUpId)) return;

  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  if (qty <= 0) return;

  const purchasedBefore = getPowerUpShopPurchases(gameState, powerUpId);
  const totalCost = getPowerUpBulkShopCost(powerUpId, purchasedBefore, qty);
  if ((gameState.player.currency || 0) >= totalCost) {
    gameState.player.currency -= totalCost;
    const rs = gameState.runStats;
    rs?.recordShopSpend?.(totalCost);
    for (let i = 0; i < qty; i++) {
      const cost = getPermanentPowerUpShopPurchaseCost(powerUpId, purchasedBefore + i);
      rs?.recordShopPurchase?.('power_up', { powerUpId, currency: cost });
      rs?.recordPowerUpPurchased?.(powerUpId);
    }
    
    if (!gameState.player.powerUps) {
      gameState.player.powerUps = {};
    }
    
    if (!gameState.player.powerUps[powerUpId]) {
      gameState.player.powerUps[powerUpId] = 0;
    }
    gameState.player.powerUps[powerUpId] += qty;

    if (!gameState.player.powerUpsPurchased) {
      gameState.player.powerUpsPurchased = {};
    }
    gameState.player.powerUpsPurchased[powerUpId] = purchasedBefore + qty;

    if (powerUpId === 'tower_health') {
      gameState.towerSystem?.refreshAllTowerMaxHealth?.();
    }
    
    if (window.AudioManager) {
      window.AudioManager.playSFX('power_up_active');
    }
    
    if (gameState.notificationSystem) {
      const count = gameState.player.powerUps[powerUpId];
      gameState.notificationSystem.showToast(`${powerUp.name} purchased! (x${count})`, 3000, 'positive');
    }
    
    updateShop();
    updatePowerUpPanel();
    updateTempPowerUpPanel();
    updateBottomEdgePowerUps();
    updateUI();
  }
}

// Update permanent power-up panel
function updatePowerUpPanel() {
  const powerupList = document.getElementById('powerupList');
  if (!powerupList) return;
  
  powerupList.innerHTML = '';
  
  const powerUps = gameState.player.powerUps || {};
  const ownedPowerUps = Object.entries(powerUps).filter(([id, count]) => count > 0 && isMetaItemUnlocked(gameState, id));
  
  if (ownedPowerUps.length === 0) {
    powerupList.innerHTML = '<div class="panel-empty">No power-ups owned</div>';
    return;
  }
  
  const blessingTargets = getHeroBlessingVisualTargets(gameState);

  // Show permanent power-ups
  ownedPowerUps.forEach(([powerUpId, count]) => {
    const powerUp = CONFIG.POWER_UPS[powerUpId];
    if (!powerUp) return;
    
    const effectPercent = formatPowerUpStackEffectSummary(powerUp, count);
    
    // Get power-up graphic filename
    const graphicFilename = getPowerUpGraphicFilename(powerUpId);
    let iconHtml;
    if (graphicFilename) {
      iconHtml = `<img src="assets/images/power_ups/${graphicFilename}" style="width: 24px; height: auto; image-rendering: crisp-edges;" />`;
    } else {
      const powerUp = CONFIG.POWER_UPS[powerUpId];
      iconHtml = `<span style="font-size: 18px;">${powerUp?.name?.charAt(0) || '?'}</span>`;
    }
    
    const powerUpItem = document.createElement('div');
    powerUpItem.style.cssText = 'display: flex; align-items: center; justify-content: space-between; padding: 6px 8px; margin-bottom: 4px; background: rgba(255, 255, 255, 0.05); border-radius: 4px; border: 1px solid rgba(255, 107, 53, 0.3);';
    
    powerUpItem.innerHTML = `
      <div style="display: flex; align-items: center; gap: 8px; flex: 1;">
        ${iconHtml}
        <div style="flex: 1; min-width: 0;">
          <div style="font-size: 11px; font-weight: bold; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${powerUp.name}</div>
        </div>
      </div>
      <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 2px;">
        <div style="font-size: 12px; font-weight: bold; color: #FFAA00;">x${count}</div>
        ${effectPercent ? `<div style="font-size: 9px; color: #FFAA00;">${effectPercent}</div>` : ''}
      </div>
    `;
    applyHeroBlessingInventoryMark(powerUpItem, 'item:permanent-powerup', blessingTargets);
    
    powerupList.appendChild(powerUpItem);
  });
}

// Update bottom edge power-up indicators
let isUpdatingBottomEdgePowerUps = false; // Prevent concurrent updates
let tempPowerUpOrder = []; // Track order of temp power-ups to keep them stable

function updateBottomEdgePowerUps(onlyUpdateTemp = false) {
  // Prevent concurrent calls
  if (isUpdatingBottomEdgePowerUps) return;
  isUpdatingBottomEdgePowerUps = true;
  
  const container = document.getElementById('bottomEdgePowerUps');
  if (!container) {
    isUpdatingBottomEdgePowerUps = false;
    return;
  }
  repairBottomEdgePowerUpHudHolos();

  // If only updating temp power-ups, preserve permanent ones
  if (onlyUpdateTemp) {
    // Store references to permanent power-up elements to ensure they're not affected
    const permanentIndicators = container.querySelectorAll('.power-up-indicator:not(.temp)');
    
    // Remove only temporary power-ups and separator
    const tempIndicators = container.querySelectorAll('.power-up-indicator.temp');
    const separator = container.querySelector('.power-up-separator');
    
    // Remove temp indicators and separator without affecting permanent ones
    // Use a document fragment to batch removals and minimize reflows
    tempIndicators.forEach(el => {
      // Remove from DOM without triggering reflow that affects siblings
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    });
    if (separator && separator.parentNode) {
      separator.parentNode.removeChild(separator);
    }
    
    // Verify permanent indicators are still in the DOM (defensive check)
    permanentIndicators.forEach(permanent => {
      if (!permanent.parentNode) {
        console.warn('Permanent power-up indicator was accidentally removed!');
      }
    });
  } else {
    // Full refresh - clear everything
    container.innerHTML = '';
    tempPowerUpOrder = []; // Reset order on full refresh
  }
  
  // Get permanent power-ups (needed for separator logic even when only updating temp)
  const powerUps = gameState.player.powerUps || {};
  const ownedPowerUps = Object.entries(powerUps).filter(([id, count]) => count > 0 && isMetaItemUnlocked(gameState, id));
  
  // Permanent power-ups - only recreate if not doing temp-only update
  if (!onlyUpdateTemp) {
    const blessingTargets = getHeroBlessingVisualTargets(gameState);
    // Create indicator for each permanent power-up
    ownedPowerUps.forEach(([powerUpId, count], index) => {
    const powerUp = CONFIG.POWER_UPS[powerUpId];
    if (!powerUp) return;
    
    const graphicFilename = getPowerUpGraphicFilename(powerUpId);
    if (!graphicFilename) return;
    
    const effectPercent = formatPowerUpStackEffectSummary(powerUp, count);
    
    const indicator = document.createElement('div');
    indicator.className = 'power-up-indicator';
    indicator.id = `power-up-indicator-${powerUpId}`;
    indicator.setAttribute('data-index', index); // Add index for staggered animation
    
    const img = document.createElement('img');
    img.src = `assets/images/power_ups/${graphicFilename}`;
    img.alt = powerUp.name;
    
    indicator.appendChild(img);
    
    // Add level text overlay
    const levelText = document.createElement('div');
    levelText.className = 'level-text';
    levelText.textContent = `x${count}`;
    indicator.appendChild(levelText);
    
    const description = getPermanentPowerUpDescription(powerUp) || 'Permanent power-up';
    
    // Format level line: "+30% (3 stacks)" instead of "Level: 3 • +30%"
    const levelLine = effectPercent ? `${effectPercent} (${count} stack${count > 1 ? 's' : ''})` : '';
    
    // Create tooltip HTML content with bright electric neon orange (#FFAA00 - brighter, closer to yellow) for permanent power-ups
    const tooltipContent = `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="assets/images/power_ups/${graphicFilename}" style="width: 32px; height: auto; image-rendering: crisp-edges;" />
        <div style="flex: 1;">
          <div style="font-weight: bold; margin-bottom: 0; line-height: 1.15; color: #ffffff; font-size: 14px;">${powerUp.name}</div>
          <div style="font-size: 14px; color: #FFAA00; margin-top: 1px;">${levelLine || ''}</div>
        </div>
      </div>
      <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">${description}</div>
      <div style="font-size: 14px; color: #FFAA00; font-weight: bold;">Permanent</div>
      ${getHeroBlessingEnhancementTooltipHtmlForItem(gameState, 'permanent-powerup')}
    `;
    
    // Add hover handlers using centralized tooltip system
    indicator.addEventListener('mouseenter', (e) => {
      const tooltipSystem = gameState.inputHandler?.tooltipSystem;
      if (tooltipSystem) {
        const rect = indicator.getBoundingClientRect();
        const mouseX = rect.left + rect.width / 2;
        const mouseY = rect.top;
        tooltipSystem.show(tooltipContent, mouseX, mouseY);
      }
    });
    indicator.addEventListener('mouseleave', () => {
      const tooltipSystem = gameState.inputHandler?.tooltipSystem;
      if (tooltipSystem) {
        tooltipSystem.hide();
      }
    });
    indicator.addEventListener('mousemove', (e) => {
      const tooltipSystem = gameState.inputHandler?.tooltipSystem;
      if (tooltipSystem) {
        tooltipSystem.updateMousePosition(e.clientX, e.clientY);
      }
    });

    container.appendChild(indicator);
    // After append so blessing sync sees `.bottom-edge-power-ups` and skips holo canvases.
    applyHeroBlessingInventoryMark(indicator, 'item:permanent-powerup', blessingTargets);
    });
  }
  
  // Add separator if we have both permanent and temporary power-ups
  const tempPowerUps = gameState.player.tempPowerUps || [];
  const timeReference = getTempPowerUpTimeReference(gameState, window.gameLoop);
  const activeTempPowerUps = tempPowerUps.filter(temp => temp.expiresAt > timeReference && isMetaItemUnlocked(gameState, temp.powerUpId));
  
  // Only add separator if doing full update (not just temp update)
  if (!onlyUpdateTemp && ownedPowerUps.length > 0 && activeTempPowerUps.length > 0) {
    const separator = document.createElement('div');
    separator.className = 'power-up-separator';
    container.appendChild(separator);
  } else if (onlyUpdateTemp && ownedPowerUps.length > 0 && activeTempPowerUps.length > 0) {
    // When only updating temp, check if separator exists, add if not
    const existingSeparator = container.querySelector('.power-up-separator');
    if (!existingSeparator) {
      const separator = document.createElement('div');
      separator.className = 'power-up-separator';
      // Insert separator before first temp power-up
      const firstTemp = container.querySelector('.power-up-indicator.temp');
      if (firstTemp) {
        container.insertBefore(separator, firstTemp);
      } else {
        container.appendChild(separator);
      }
    }
  }
  
  // Group temporary power-ups by ID and count them, maintaining stable order
  const tempPowerUpCounts = {};
  activeTempPowerUps.forEach(temp => {
    if (!tempPowerUpCounts[temp.powerUpId]) {
      tempPowerUpCounts[temp.powerUpId] = [];
    }
    tempPowerUpCounts[temp.powerUpId].push(temp);
  });
  
  // Maintain stable order: use existing order if available, otherwise use current order
  const tempPowerUpIds = Object.keys(tempPowerUpCounts);
  if (tempPowerUpOrder.length === 0) {
    // First time - establish order
    tempPowerUpOrder = [...tempPowerUpIds];
  } else {
    // Preserve existing order, add new ones at the end
    const existingOrder = tempPowerUpOrder.filter(id => tempPowerUpIds.includes(id));
    const newIds = tempPowerUpIds.filter(id => !tempPowerUpOrder.includes(id));
    tempPowerUpOrder = [...existingOrder, ...newIds];
  }
  
  // Create indicator for each temporary power-up in stable order
  tempPowerUpOrder.forEach((powerUpId, tempIndex) => {
    if (!tempPowerUpCounts[powerUpId]) return; // Skip if no longer active
    
    const tempList = tempPowerUpCounts[powerUpId];
    // Check temp power-up items config first, then fall back to permanent power-ups config
    const tempPowerUp = CONFIG.TEMP_POWER_UP_ITEMS[powerUpId];
    const powerUp = tempPowerUp || CONFIG.POWER_UPS[powerUpId];
    if (!powerUp) return;
    
    // Use the same graphic mapping - temp power-ups use the same IDs as permanent ones
    const graphicFilename = getPowerUpGraphicFilename(powerUpId);
    if (!graphicFilename) return;
    
    const tempCount = tempList.length;
    
    const effectPercent = formatPowerUpStackEffectSummary(powerUp, tempCount);
    
    // Find minimum time remaining
    const minExpiresAt = Math.min(...tempList.map(t => t.expiresAt));
    const timeRemainingSec = Math.max(0, (minExpiresAt - timeReference) / 1000);
    // Tenths for a smooth countdown (was whole seconds via Math.floor).
    const timeText = timeRemainingSec <= 0 ? '0.0' : timeRemainingSec.toFixed(1);
    
    // Create indicator for temporary power-up (no animation)
    const indicator = document.createElement('div');
    indicator.className = 'power-up-indicator temp';
    // Don't set data-index for temp power-ups since they don't animate
    
    const img = document.createElement('img');
    img.src = `assets/images/power_ups/${graphicFilename}`;
    img.alt = powerUp.name;
    
    indicator.appendChild(img);
    
    // Add level text overlay (will be bright teal/aqua due to .temp class)
    const levelText = document.createElement('div');
    levelText.className = 'level-text';
    levelText.textContent = `x${tempCount}`;
    indicator.appendChild(levelText);
    
    // Add countdown circle above the graphic
    const countdownCircle = document.createElement('div');
    countdownCircle.className = 'temp-countdown-circle';
    countdownCircle.setAttribute('data-power-up-id', powerUpId);
    countdownCircle.setAttribute('data-expires-at', minExpiresAt.toString());
    countdownCircle.textContent = timeText;
    indicator.appendChild(countdownCircle);
    
    const description = tempPowerUp
      ? getTempPowerUpDescription(tempPowerUp)
      : getPermanentPowerUpDescription(CONFIG.POWER_UPS[powerUpId]) || 'Booster';
    
    // Format level line: "+950% (19 stacks)" instead of "Level: 19 • +950%"
    const levelLine = effectPercent ? `${effectPercent} (${tempCount} stack${tempCount > 1 ? 's' : ''})` : '';
    
    const tooltipContent = `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
        <img src="assets/images/power_ups/${graphicFilename}" style="width: 32px; height: auto; image-rendering: crisp-edges;" />
        <div style="flex: 1;">
          <div style="font-weight: bold; margin-bottom: 0; line-height: 1.15; color: #ffffff; font-size: 14px;">${powerUp.name}</div>
          <div style="font-size: 14px; color: #00E6CC; margin-top: 1px;">${levelLine || ''}</div>
        </div>
      </div>
      <div style="font-size: 14px; color: #FFFFFF; line-height: 1.4; margin-bottom: 6px;">${description}</div>
      <div style="font-size: 14px; color: #00E6CC; font-weight: bold; display: flex; align-items: center; gap: 6px;"><img src="assets/images/misc/clock.png" style="width: 16px; height: 16px; image-rendering: crisp-edges;" /><span>Time Remaining: <span class="temp-power-up-time">${timeText}s</span></span></div>
    `;
    
    // Store tooltip content on indicator for countdown updates
    indicator.setAttribute('data-tooltip-power-up-id', powerUpId);
    
    // Add hover handlers using centralized tooltip system
    indicator.addEventListener('mouseenter', (e) => {
      const tooltipSystem = gameState.inputHandler?.tooltipSystem;
      if (tooltipSystem) {
        const rect = indicator.getBoundingClientRect();
        const mouseX = rect.left + rect.width / 2;
        const mouseY = rect.top;
        tooltipSystem.show(tooltipContent, mouseX, mouseY);
      }
    });
    indicator.addEventListener('mouseleave', () => {
      const tooltipSystem = gameState.inputHandler?.tooltipSystem;
      if (tooltipSystem) {
        tooltipSystem.hide();
      }
    });
    indicator.addEventListener('mousemove', (e) => {
      const tooltipSystem = gameState.inputHandler?.tooltipSystem;
      if (tooltipSystem) {
        tooltipSystem.updateMousePosition(e.clientX, e.clientY);
      }
    });
    
    container.appendChild(indicator);
  });
  
  // Clean up tempPowerUpOrder - remove IDs that no longer exist
  tempPowerUpOrder = tempPowerUpOrder.filter(id => {
    const tempPowerUps = gameState.player.tempPowerUps || [];
    const timeReference = getTempPowerUpTimeReference(gameState, window.gameLoop);
    return tempPowerUps.some(temp => temp.powerUpId === id && temp.expiresAt > timeReference);
  });
  
  // Reset the update flag
  isUpdatingBottomEdgePowerUps = false;
  
  // Only start countdown timer if we have temporary power-ups and timer isn't already running
  // (Reuse variables already declared earlier in this function)
  if (activeTempPowerUps.length > 0) {
    // Only start timer if it's not already running (to avoid resetting animations)
    if (!countdownUpdateTimer) {
      // Schedule countdown update after a short delay to avoid immediate recursion
      setTimeout(() => {
        if (!countdownUpdateTimer) {
          updateTempPowerUpCountdowns();
        }
      }, 100);
    }
    // If timer is already running, don't restart it - just let it continue
  } else {
    // No active temp power-ups, clear timer and order
    if (countdownUpdateTimer) {
      clearTimeout(countdownUpdateTimer);
      countdownUpdateTimer = null;
    }
    tempPowerUpOrder = [];
  }
}

// Update countdown circles for temporary power-ups
let countdownUpdateTimer = null;
function updateTempPowerUpCountdowns() {
  // Clear any existing timer to prevent multiple timers
  if (countdownUpdateTimer) {
    clearTimeout(countdownUpdateTimer);
    countdownUpdateTimer = null;
  }
  
  const countdownCircles = document.querySelectorAll('.temp-countdown-circle');
  if (countdownCircles.length === 0) {
    // No countdown circles - check if we need to refresh due to expired power-ups
    // But only do this check once, not every second
    const tempPowerUps = gameState.player.tempPowerUps || [];
    if (tempPowerUps.length > 0) {
      const timeReference = getTempPowerUpTimeReference(gameState, window.gameLoop);
      const activeTempPowerUps = tempPowerUps.filter(temp => temp.expiresAt > timeReference);
      
      // Only refresh if we have temp power-ups in state but none are active (all expired)
      // This should only happen once when they all expire, not every second
      if (activeTempPowerUps.length === 0 && window.updateBottomEdgePowerUps) {
        window.updateBottomEdgePowerUps();
        return; // Exit early, don't schedule another update
      }
    }
    // If we get here, either no temp power-ups or they're all active but no circles exist
    // This shouldn't happen normally, but if it does, just stop the timer
    if (countdownUpdateTimer) {
      clearTimeout(countdownUpdateTimer);
      countdownUpdateTimer = null;
    }
    return;
  }
  
  const timeReference = getTempPowerUpTimeReference(gameState, window.gameLoop);
  
  let needsRefresh = false;
  const expiredPowerUpIds = new Set();
  
  countdownCircles.forEach(circle => {
    const expiresAt = parseInt(circle.getAttribute('data-expires-at'));
    if (isNaN(expiresAt)) return; // Skip invalid data
    
    const timeRemainingSec = Math.max(0, (expiresAt - timeReference) / 1000);
    
    if (timeRemainingSec <= 0) {
      // If expired, mark for refresh
      needsRefresh = true;
      const powerUpId = circle.getAttribute('data-power-up-id');
      if (powerUpId) {
        expiredPowerUpIds.add(powerUpId);
      }
      return;
    }
    
    // Tenths — refresh ~10×/sec so the circle coasts instead of jumping whole seconds.
    const timeText = timeRemainingSec.toFixed(1);
    // Only update if the text has changed to avoid unnecessary DOM updates
    if (circle.textContent !== timeText) {
      circle.textContent = timeText;
    }
    
    // Update tooltip time if tooltip is currently showing
    const indicator = circle.closest('.power-up-indicator');
    if (indicator) {
      const tooltipSystem = gameState.inputHandler?.tooltipSystem;
      if (tooltipSystem && tooltipSystem.tooltip && tooltipSystem.tooltip.style.display === 'block') {
        // Check if this indicator's tooltip is currently showing
        const tooltipTimeElement = tooltipSystem.tooltip.querySelector('.temp-power-up-time');
        const timeWithUnit = `${timeText}s`;
        if (tooltipTimeElement && tooltipTimeElement.textContent !== timeWithUnit) {
          tooltipTimeElement.textContent = timeWithUnit;
        }
      }
    }
  });
  
  // Only refresh if power-ups actually expired (not just updating the countdown)
  if (needsRefresh && window.updateBottomEdgePowerUps) {
    // Clear timer before calling to prevent recursion
    if (countdownUpdateTimer) {
      clearTimeout(countdownUpdateTimer);
      countdownUpdateTimer = null;
    }
    // Only update temp power-ups, not permanent ones (to preserve their animations)
    window.updateBottomEdgePowerUps(true); // Pass true to only update temp power-ups
    return; // Don't schedule another update here - updateBottomEdgePowerUps will handle it
  }
  
  // Schedule next update only if we didn't need a refresh (~10 Hz for smooth tenths)
  countdownUpdateTimer = setTimeout(updateTempPowerUpCountdowns, 100);
}

// Update temporary power-up panel (no longer used - panel removed, power-ups now show at bottom edge)
function updateTempPowerUpPanel() {
  // No-op: temporary power-ups are now displayed at the bottom edge with permanent ones
  return;
}

// Update bottom edge power-up indicators
// Start the game when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

function getCompletedWaveGroupForRunEnd() {
  const statCompleted = Math.max(0, Math.floor(Number(gameState.runStats?.data?.waveGroupsCompleted) || 0));
  const currentGroup = Math.max(1, Math.floor(Number(gameState.waveSystem?.currentWaveGroup ?? gameState.wave?.currentGroup) || 1));
  const currentWaveInGroup = Math.max(0, Math.floor(Number(gameState.waveSystem?.waveInGroup ?? gameState.wave?.waveInGroup) || 0));
  const derivedCompleted = currentWaveInGroup > CONFIG.WAVES_PER_GROUP ? currentGroup : Math.max(0, currentGroup - 1);
  return Math.max(statCompleted, derivedCompleted);
}

function getCurrentWaveGroupAndWaveInGroup() {
  const currentGroup = Math.max(1, Math.floor(Number(gameState.waveSystem?.currentWaveGroup ?? gameState.wave?.currentGroup) || 1));
  let currentWaveInGroup = Math.max(1, Math.floor(Number(gameState.waveSystem?.waveInGroup ?? gameState.wave?.waveInGroup) || 1));
  currentWaveInGroup = Math.min(CONFIG.WAVES_PER_GROUP || 5, currentWaveInGroup);
  return { currentGroup, currentWaveInGroup };
}

function getGameOverReturnButton() {
  let btn = document.getElementById('gameOverReturnBtn');
  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'gameOverReturnBtn';
    btn.type = 'button';
    btn.className = 'game-over-return-btn cta-button cta-yellow';
    btn.textContent = 'BACK TO GAME STATS';
    btn.onclick = () => {
      hideGameOverReturnButton();
      reopenGameOverModal();
    };
    document.body.appendChild(btn);
  }
  return btn;
}

function showGameOverReturnButton() {
  const btn = getGameOverReturnButton();
  btn.style.display = 'block';
}

function hideGameOverReturnButton() {
  const btn = document.getElementById('gameOverReturnBtn');
  if (btn) btn.style.display = 'none';
  gameState.isGameOverMapInspecting = false;
  document.body.classList.remove('game-over-map-locked');
}

let gameOverScreenIsFinalStand = false;

function reopenGameOverModal() {
  gameState.isGameOverMapInspecting = false;
  document.body.classList.remove('game-over-map-locked');
  if (gameOverScreenIsFinalStand) {
    const modal = document.getElementById('waveCompleteModal');
    if (!modal) return;
    const modalInner = modal.querySelector('.modal');
    modal.classList.remove('final-stand-slow-enter');
    openModalOverlay(modal, {
      extraAdd: ['upgrade-token-mask', 'wave-group-complete', 'victory-modal', 'victory-modal--final-stand'],
    });
    modal.style.pointerEvents = 'auto';
    if (modalInner) {
      modalInner.style.pointerEvents = 'auto';
      modalInner.classList.add('modal-upgrade-token', 'modal-no-frame');
    }
    playRunHighlightsReveal(modal, 0, { countUp: false });
    return;
  }
  const modal = document.getElementById('gameOverModal');
  if (!modal) return;
  const modalInner = modal.querySelector('.modal');
  modal.classList.remove('game-over-slow-enter');
  openModalOverlay(modal, { extraAdd: ['upgrade-token-mask'] });
  playRunHighlightsReveal(modal, 0, { countUp: false });
  if (modalInner) {
    modalInner.classList.add('modal-upgrade-token', 'modal-no-frame');
  }
}

function hideGameOverModalToMap() {
  const modal = gameOverScreenIsFinalStand
    ? document.getElementById('waveCompleteModal')
    : document.getElementById('gameOverModal');
  if (!modal) return;
  const modalInner = modal.querySelector('.modal');
  const showMap = () => {
    if (modalInner && !gameOverScreenIsFinalStand) {
      modalInner.classList.remove('modal-upgrade-token', 'modal-no-frame');
    }
    gameState.isGameOverMapInspecting = true;
    document.body.classList.add('game-over-map-locked');
    const sidePanel = document.getElementById('sidePanel');
    const sidePanelToggle = document.getElementById('sidePanelToggle');
    if (sidePanel) sidePanel.classList.add('collapsed');
    if (sidePanelToggle) sidePanelToggle.style.right = '0';
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) pauseBtn.style.display = 'none';
    window.isMouseOverSidebar = false;
    setBodyCursor(CURSOR_X);
    showGameOverReturnButton();
  };
  closeModalOverlay(modal, {
    extraRemove: gameOverScreenIsFinalStand ? [] : ['upgrade-token-mask'],
    onDone: showMap,
  });
}

// Handle game over
function handleGameOver() {
  gameState.gameOver = true;
  gameState.inputHandler?.releaseHeldInventoryOnGameplayInterrupt?.();
  window.gameLoop?.pause();
  
  // Audio: loop the game over track, stop wave music/ambient, stop alarm loop
  if (window.AudioManager) {
    window.AudioManager.stopMusic();
    window.AudioManager.stopAmbient();
    window.AudioManager.setMusicPaused(false, { resumeWaveMusic: false });
  }
  
  // Stop alarm loops if playing
  if (window.gameLoop?.alarmLoopHandle) {
    window.gameLoop.alarmLoopHandle.stop();
    window.gameLoop.alarmLoopHandle = null;
  }
  if (window.gameLoop?.towerAlarmLoopHandle) {
    window.gameLoop.towerAlarmLoopHandle.stop();
    window.gameLoop.towerAlarmLoopHandle = null;
  }
  if (window.gameLoop?.digSiteAlarmLoopHandle) {
    window.gameLoop.digSiteAlarmLoopHandle.stop();
    window.gameLoop.digSiteAlarmLoopHandle = null;
  }
  
  // Disable pause button and start wave button
  const pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) {
    pauseBtn.disabled = true;
    pauseBtn.style.opacity = '0.5';
    pauseBtn.style.cursor = 'not-allowed';
  }
  
  const startWaveBtn = document.getElementById('startWaveBtn');
  if (startWaveBtn) {
    startWaveBtn.disabled = true;
    startWaveBtn.style.opacity = '0.5';
    startWaveBtn.style.cursor = 'not-allowed';
  }
  const backToPlacementBtn = document.getElementById('backToPlacementModalBtn');
  if (backToPlacementBtn) {
    backToPlacementBtn.disabled = true;
    backToPlacementBtn.style.opacity = '0.5';
    backToPlacementBtn.style.cursor = 'not-allowed';
  }

  const isScenario = gameState.wave.isScenario;
  const { currentGroup, currentWaveInGroup } = getCurrentWaveGroupAndWaveInGroup();
  const survivalGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
  gameOverScreenIsFinalStand = !isScenario
    && !gameState.tutorialMode
    && currentGroup === survivalGroup
    && typeof gameState.waveSystem?.showFinalStandModal === 'function';

  const modal = gameOverScreenIsFinalStand
    ? document.getElementById('waveCompleteModal')
    : document.getElementById('gameOverModal');
  const statsDiv = gameOverScreenIsFinalStand
    ? document.getElementById('waveStats')
    : document.getElementById('gameOverStats');

  const finalScore = gameState.player.score ?? 0;
  void submitRunToLeaderboards();
  gameState.runStats?.finalizeWaveGroup30Outcome?.(gameState);
  gameState.runStats?.noteDebugModeIfOn?.();
  const runHighlights = collectRunHighlights(gameState, {
    finalScore,
    finalWave: gameState.wave?.number,
  });
  appendRunToHistory(gameState.runStats, {
    outcome: 'game_over',
    finalScore,
    finalWave: gameState.wave?.number,
    finalWaveGroup: currentGroup,
  });
  void submitBetaTelemetry(gameState, 'game_over');
  const metaUnlocks = isScenario
    ? []
    : unlockMetaProgressionForCompletedWaveGroup(gameState, getCompletedWaveGroupForRunEnd());
  endMetaProgressionRunSnapshot(gameState);
  // Persist meta-progression unlocks/settings only — do NOT autosave the run on death.
  // Autosaving here would overwrite the prior wave-complete autosave (which represents
  // a clean placement-phase resume point) with a dead game state.
  saveUserSettings();
  
  if (modal && statsDiv) {
    const modalInner = modal.querySelector('.modal');
    const starRows = normalizeStarsByWave(gameState.runStats?.data?.starsByWave);
    const statsHtml = buildGameOverScreenHtml({
      currentGroup,
      waveSlotLabel: formatWaveGroupSlotDisplay(currentGroup, currentWaveInGroup),
      overallWave: Math.max(1, Math.floor(Number(gameState.wave?.number)) || 1),
      isFinalStand: gameOverScreenIsFinalStand,
      survivalSeconds: gameState.runStats?.data?.reachedWaveGroup30
        ? gameState.runStats?.data?.waveGroup30SurvivalSeconds
        : null,
      formatClock: formatClockMinutesSeconds,
      finalScore,
      highlights: runHighlights,
      record: {
        level: Math.max(1, Math.floor(Number(gameState.player.level)) || 1),
        groveLevel: Math.max(1, Math.floor(Number(gameState.townLevel)) || 1),
        stars: getTotalStarsEarned(gameState),
        starsPossible: starRows.length * 3,
        perfects: getPerfectWaveCount(gameState),
        wavesRated: starRows.length,
        fires: getTotalRunFiresExtinguished(gameState),
      },
      starRows,
      unlocks: metaUnlocks,
      completedWaveGroups: getCompletedWaveGroupForRunEnd(),
    });

    const presentGameOverModal = () => {
    window.AudioManager?.playMusic?.('game_over', { loop: true });
    hideGameOverReturnButton();
    if (gameOverScreenIsFinalStand) {
      gameState.waveSystem.showFinalStandModal(statsHtml);
    } else {
      modal.classList.add('upgrade-token-mask');
      if (modalInner) {
        modalInner.classList.add('modal-upgrade-token', 'modal-no-frame');
      }
      statsDiv.innerHTML = statsHtml;
      wirePlacementNewMapItemTooltips(statsDiv);
      modal.classList.add('game-over-slow-enter');
      openModalOverlay(modal, { extraAdd: ['upgrade-token-mask'] });
    }
    paintLeaderboardSubmitStatus();
    playRunHighlightsReveal(statsDiv, 3800);

    // Setup overlay click handler - clicking outside modal closes it
    if (modal._gameOverOverlayClick) {
      modal.removeEventListener('click', modal._gameOverOverlayClick);
    }
    const onOverlayClick = (e) => {
      if (e.target === modal) {
        hideGameOverModalToMap();
      }
    };
    modal._gameOverOverlayClick = onOverlayClick;
    modal.addEventListener('click', onOverlayClick);

    const leaveGameOverScreen = (after) => {
      const done = () => {
        gameOverScreenIsFinalStand = false;
        after();
      };
      if (gameOverScreenIsFinalStand) {
        gameState.waveSystem.dismissFinalStandModal(done);
        return;
      }
      closeModalOverlay(modal, {
        extraRemove: ['upgrade-token-mask'],
        onDone: () => {
          modal.removeEventListener('click', onOverlayClick);
          modal._gameOverOverlayClick = null;
          if (modalInner) {
            modalInner.classList.remove('modal-upgrade-token', 'modal-no-frame');
          }
          done();
        },
      });
    };

    const stopGameOverAudio = () => {
      if (!window.AudioManager) return;
      window.AudioManager.stopSFXKey('game_over');
      window.AudioManager.stopMusic();
      window.AudioManager.stopAmbient();
      window.AudioManager.playSFX('button1');
    };
    
    const viewMapBtn = document.getElementById('gameOverViewMapBtn');
    if (viewMapBtn) {
      viewMapBtn.onclick = () => {
        hideGameOverModalToMap();
      };
    }

    const runHistoryBtn = document.getElementById('gameOverRunHistoryBtn');
    if (runHistoryBtn) {
      runHistoryBtn.onclick = () => {
        stopGameOverAudio();
        hideGameOverReturnButton();
        leaveGameOverScreen(() => {
          startNewGame({ openMainMenuOnly: true });
          openSplashScreen(false);
          openRunHistoryModal();
        });
      };
    }

    const mainMenuBtn = document.getElementById('gameOverMainMenuBtn');
    if (mainMenuBtn) {
      mainMenuBtn.onclick = () => {
        stopGameOverAudio();
        hideGameOverReturnButton();
        leaveGameOverScreen(() => {
          startNewGame({ openMainMenuOnly: true });
          openSplashScreen(false);
        });
      };
    }
    };
    playMomentReel(gameState, presentGameOverModal);
  } else {
    window.AudioManager?.playMusic?.('game_over', { loop: true });
  }
}

// Export for debugging
export { gameState, updateUI, updateInventory };


