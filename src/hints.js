// Gameplay tips — one-time speech bubbles triggered by in-game events.
// Offset is seconds of unpaused wave time. Steps match tutorial speech-bubble behavior.

import { CONFIG, getDungeonEmptyChancePercent, formatWaterDamageRate } from './config.js';

const FIRST_DUNGEON_EMPTY_PCT = getDungeonEmptyChancePercent(1);
const HEXALON_SAMPLE_LEAD_SECONDS = Math.max(0, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.previewLeadSeconds) || 30));
const HEXALON_SAMPLES_PER_GROUP = Math.max(1, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.samplesPerGroup) || CONFIG.WAVES_PER_GROUP || 5));
const HEXALON_SAMPLE_BONUS = Math.max(0, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.bonusPerSample) || 50));

/** Plain + HTML copy for placement tips about burning-container return fire (fixed HP/s, not % of water). */
function burningContainerReturnFireHint(configKey) {
  const dps = Math.max(0, Number(CONFIG[configKey]?.targetingTowerDamagePerSecond) || 0);
  const rate = formatWaterDamageRate(dps);
  return {
    message: `These return fire at targeting towers with a steady ${rate} HP/s each.`,
    messageHtml: `These return fire at targeting towers with a steady <span class="hint-return-percent">${rate} HP/s</span> each.`,
  };
}

const BURNING_CRATE_RETURN_FIRE_HINT = burningContainerReturnFireHint('BURNING_CRATE');
const BURNING_CHEST_RETURN_FIRE_HINT = burningContainerReturnFireHint('BURNING_CHEST');
const BURNING_VAULT_RETURN_FIRE_HINT = burningContainerReturnFireHint('BURNING_VAULT');

/**
 * @typedef {Object} HintStep
 * @property {'hex'|'selector'|'artifactItem'} point
 * @property {string} [target] - CSS selector when point is 'selector'
 * @property {string} message
 * @property {string} [messageHtml] - Trusted HTML shown in place of message when set
 * @property {string} [buttonText] - When set, this button is the only way forward
 * @property {boolean} [advanceOnClick] - Clicking the target advances (no button)
 * @property {boolean} [showArtifact] - Render the collected artifact image in the bubble
 * @property {'inventory'|'collection'} [skip] - Skip this step when that tab was already selected as the hint appeared
 * @property {boolean} [openSidebar]
 * @property {boolean} [focusCollection] - Open Inventory → Collection and scroll to the artifact
 * @property {boolean} [focusAwardCollection] - Open Collection and scroll to context.awardId award card
 * @property {boolean} [focusInventoryItems] - Open Inventory → Items and scroll to step.target
 * @property {'left'|'right'|'top'|'bottom'} [arrowSide]
 * @property {number} [offsetX]
 * @property {number} [offsetY]
 * @property {number} [anchorXRatio] - Where a left/right arrow tip lands across the target, 0–1. Use this when the target sits in a row and the outside edge would point at the neighbor.
 * @property {boolean} [placementTilt] - Compact placement-screen tip. Right side tilts clockwise ~10° from the top-right, arrow on the bubble's left corner; left side mirrors from the top-left.
 * @property {number} [tiltXRatio] - Horizontal anchor on the target, 0–1. Defaults to the right-hand side of a card.
 */

/**
 * @typedef {Object} HintDef
 * @property {string} id
 * @property {string} trigger
 * @property {number} [offsetSeconds] - Game-time delay after the trigger (pauses when the game pauses)
 * @property {boolean} [afterWaveStarted] - Countdown waits until the wave is running
 * @property {boolean} [onlyRealmMapGate] - Wait until the wave-group 1 realm-map gate is on screen
 * @property {boolean} [onlyPlacementModal] - Wait until the wave-group 1 placement modal is on screen
 * @property {number} [placementWaveGroup] - Wait until that wave group's placement modal is on screen
 * @property {boolean} [presentTogether] - Show every step at once, each with its own dismiss button
 * @property {string} [dismissOn] - CSS selector; clicking it dismisses the whole tip and the click still happens
 * @property {boolean} [waitUntilUnblocked] - Wait until no modal/flow is holding the screen (e.g. level-up under item reveal)
 * @property {boolean} [dismissOnOutsideClick] - Got it still works; a click outside the tip bubble also dismisses
 * @property {HintStep[]} steps
 */

/** @type {HintDef[]} */
export const HINTS = [
  {
    id: 'firstAwardRedemption',
    trigger: 'firstAwardRedemption',
    offsetSeconds: 0,
    waitUntilUnblocked: true,
    dismissOnOutsideClick: true,
    steps: [
      {
        point: 'selector',
        target: '.tab-button[data-tab="inventory"]',
        message: 'Open your Inventory to see the award you earned.',
        advanceOnClick: true,
        skip: 'inventory',
        openSidebar: true,
        arrowSide: 'left',
        offsetX: -20,
      },
      {
        point: 'selector',
        target: '#inventoryTab .shop-sub-tab-button[data-inventory-sub-tab="artifacts"]',
        message: 'Your Awards live in the Collection tab. Open it to find them.',
        advanceOnClick: true,
        skip: 'collection',
        openSidebar: true,
        arrowSide: 'left',
        // Left edge of this tab is the Items/Collection split, so an outside-left tip reads as Items.
        anchorXRatio: 0.42,
      },
      {
        point: 'selector',
        message: 'Click your award to open War Council Awards and spend awards on one-time rewards. You choose when to cash them in.',
        advanceOnClick: true,
        openSidebar: true,
        focusAwardCollection: true,
        arrowSide: 'left',
        // Default left gap lands well outside the card. This sits the tip on the card, beside the sprite.
        offsetX: 56,
      },
    ],
  },
  {
    id: 'firstSpecialtyPlanInventory',
    trigger: 'firstSpecialtyPlanInventory',
    offsetSeconds: 0,
    waitUntilUnblocked: true,
    dismissOnOutsideClick: true,
    steps: [
      {
        point: 'selector',
        target: '#specialty-plan-inventory',
        message: 'Click the Specialty Plan to research a specialty when you\'re ready',
        buttonText: 'Got it',
        openSidebar: true,
        focusInventoryItems: true,
        arrowSide: 'left',
        offsetX: -20,
      },
    ],
  },
  {
    id: 'firstSixagonInventory',
    trigger: 'firstSixagonInventory',
    offsetSeconds: 0,
    waitUntilUnblocked: true,
    dismissOnOutsideClick: true,
    steps: [
      {
        point: 'selector',
        target: '#sixagon-to-place',
        message: 'Click the Sixagon to place it on the map when you\'re ready',
        buttonText: 'Got it',
        openSidebar: true,
        focusInventoryItems: true,
        arrowSide: 'left',
        offsetX: 0,
      },
    ],
  },
  {
    id: 'firstArtifact',
    trigger: 'artifactCollected',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: 'An artifact! You doused it with water and claimed it, nice work! Hover over it to see details.',
        buttonText: 'Next',
        showArtifact: true,
        arrowSide: 'top',
      },
      {
        point: 'selector',
        target: '.tab-button[data-tab="inventory"]',
        message: 'Open your Inventory — that\'s where recovered artifacts are kept.',
        advanceOnClick: true,
        skip: 'inventory',
        openSidebar: true,
        arrowSide: 'left',
        offsetX: -20,
      },
      {
        point: 'selector',
        target: '#inventoryTab .shop-sub-tab-button[data-inventory-sub-tab="artifacts"]',
        message: 'The Collection tab holds every artifact you\'ve collected this run. Click it to see your collection.',
        advanceOnClick: true,
        skip: 'collection',
        openSidebar: true,
        arrowSide: 'left',
        // Left edge of this tab is the Items/Collection split, so an outside-left tip reads as Items.
        anchorXRatio: 0.42,
      },
      {
        point: 'artifactItem',
        message: 'Here it is in your collection. At the end of this wave you\'ll find out if the Artifact Trader is seeking this special treasure!',
        buttonText: 'Got it',
        openSidebar: true,
        focusCollection: true,
        arrowSide: 'left',
        // Default left gap lands well outside the card. This sits the tip on the card, beside the sprite.
        offsetX: 56,
      },
    ],
  },
  {
    id: 'firstVortex',
    trigger: 'vortexSpawned',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: 'A fire vortex appears! It\'s headed for the Ancient Grove. Don\'t let it reach the center!',
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'mapTowerGearSettings',
    trigger: 'mapTowerGearSettings',
    offsetSeconds: 0,
    afterWaveStarted: true,
    dismissOnOutsideClick: true,
    steps: [
      {
        point: 'selector',
        message:
          'You can change your {towerName} Tower settings by clicking the tower on the map, or by clicking the target over here.',
        buttonText: 'Got it',
        advanceOnClick: true,
        arrowSide: 'right',
        offsetX: -37,
        offsetY: 0,
      },
    ],
  },
  {
    id: 'firstDigSite',
    trigger: 'digSiteSpawned',
    offsetSeconds: 3,
    afterWaveStarted: true,
    steps: [
      {
        point: 'hex',
        message: 'A dig site! Spray it with water to protect it from fire. Keep it safe until the end of this wave group and you\'ll be rewarded.',
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstDigSiteDamaged',
    trigger: 'digSiteDamaged',
    offsetSeconds: 0,
    afterWaveStarted: true,
    steps: [
      {
        point: 'hex',
        message: 'This Dig Site just took some damage. Dig Sites that take no damage during a wave group will pay an extra reward!',
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstDungeonEntrance',
    trigger: 'dungeonEntranceSpawned',
    offsetSeconds: 3,
    afterWaveStarted: true,
    steps: [
      {
        point: 'hex',
        message: `A dungeon entrance! Flood it with water to flush out rewards from the depths of Hexalon. There's a ${FIRST_DUNGEON_EMPTY_PCT}% chance it comes up empty, but two more entrances still appear. Be persistent, and use multiple water towers to flood it more quickly.`,
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstGiftOfTheGrove',
    trigger: 'giftOfTheGroveSpawned',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: 'A Gift of the Grove! Explode it with water to reveal treasures.',
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstTempPowerUp',
    trigger: 'tempPowerUpSpawned',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: 'A temporary power-up! Collect it with water for a temporary boost.',
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstBurningVault',
    trigger: 'burningVaultSpawned',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: 'A Burning Vault! Water drains its power while fire restores it. Lasts only one wave group. Careful, it fights back!',
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstBurningCrate',
    trigger: 'burningCrateSpawned',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: 'A Burning Crate! Water drains its power while fire restores it. Lasts only one wave group. Careful, it fights back!',
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstBurningChest',
    trigger: 'burningChestSpawned',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: 'A Burning Chest! Water drains its power while fire restores it. Lasts only one wave group. Careful, it fights back!',
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstHexalonSampleRumble',
    trigger: 'hexalonSampleRumble',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: `The ground is stirring! A Hexalon Sample is being unearthed here. It will surface in ${HEXALON_SAMPLE_LEAD_SECONDS} seconds.`,
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstHexalonSample',
    trigger: 'hexalonSampleSpawned',
    offsetSeconds: 0,
    steps: [
      {
        point: 'hex',
        message: `A Hexalon Sample! Collect it with water before the wave group ends. Careful though, doing so angers the fire gods...`,
        buttonText: 'Got it',
        arrowSide: 'top',
      },
    ],
  },
  {
    id: 'firstWaveShop',
    trigger: 'firstWavePlacement',
    offsetSeconds: 5,
    countWhilePaused: true,
    onlyOpeningPlacement: true,
    steps: [
      {
        point: 'selector',
        target: '#shopTabBtn',
        message: 'Before you start the wave, buy some towers from the Shop. You\'ll want them on the map.',
        buttonText: 'Got it',
        advanceOnClick: true,
        openSidebar: true,
        arrowSide: 'left',
        offsetX: -50,
      },
    ],
  },
  {
    id: 'firstWaveStart',
    trigger: 'firstWaveStart',
    offsetSeconds: 60,
    countWhilePaused: true,
    onlyOpeningPlacement: true,
    steps: [
      {
        point: 'selector',
        target: '#startWaveBtn',
        message: 'Click Start Wave once you\'re ready to begin.',
        buttonText: 'Got it',
        advanceOnClick: true,
        arrowSide: 'top',
        offsetY: 22,
      },
    ],
  },
  {
    id: 'firstRealmMap',
    trigger: 'firstRealmMap',
    offsetSeconds: 0,
    onlyRealmMapGate: true,
    steps: [
      {
        point: 'selector',
        target: '.map-progression-cell--gate-target',
        message: 'These are the realms, which show all wave groups in the game. Click the first wave group to begin.',
        buttonText: 'Got it!',
        advanceOnClick: true,
        arrowSide: 'bottom',
      },
    ],
  },
  {
    id: 'firstPlacementIntro',
    trigger: 'firstPlacementIntro',
    offsetSeconds: 0,
    onlyPlacementModal: true,
    presentTogether: true,
    dismissOn: '#continueBtn',
    steps: [
      {
        point: 'selector',
        target: '.placement-new-item:has(.placement-new-items-container) .placement-new-item-header .label',
        message: 'New map items that can spawn this wave group will appear here.',
        buttonText: 'Got it!',
        arrowSide: 'right',
        placementTilt: true,
        tiltXRatio: 1,
        offsetX: -96,
        offsetY: -12,
      },
      {
        point: 'selector',
        target: '.placement-fire-types-header .label',
        message: 'New fire types that can spawn this wave group will appear here.',
        buttonText: 'Got it!',
        arrowSide: 'right',
        placementTilt: true,
        tiltXRatio: 1,
        offsetX: -96,
        offsetY: -12,
      },
    ],
  },
  {
    id: 'fastFireSquallPlacement',
    trigger: 'placementFastFireSquall',
    offsetSeconds: 0,
    placementWaveGroup: 2,
    steps: [
      {
        point: 'selector',
        target: '.placement-new-vortex[data-vortex-intro="fast-1"]',
        message: 'Careful, fast vortexes move twice as fast as regular vortexes and can leap over them!',
        messageHtml: 'Careful, fast vortexes move <strong>twice as fast</strong> as regular vortexes and can leap over them!',
        buttonText: 'Got it',
        arrowSide: 'right',
        placementTilt: true,
        offsetX: -165,
        offsetY: -24,
      },
    ],
  },
  {
    id: 'burningCratePlacement',
    trigger: 'placementBurningCrate',
    offsetSeconds: 0,
    placementWaveGroup: 6,
    steps: [
      {
        point: 'selector',
        target: '.placement-new-item-frame[data-map-item-intro="burning-crate"] .placement-new-item-icon',
        message: BURNING_CRATE_RETURN_FIRE_HINT.message,
        messageHtml: BURNING_CRATE_RETURN_FIRE_HINT.messageHtml,
        buttonText: 'Got it',
        arrowSide: 'right',
        placementTilt: true,
        tiltXRatio: 0.5,
        offsetX: -36,
        offsetY: -32,
      },
    ],
  },
  {
    id: 'burningChestPlacement',
    trigger: 'placementBurningChest',
    offsetSeconds: 0,
    placementWaveGroup: 10,
    steps: [
      {
        point: 'selector',
        target: '.placement-new-item-frame[data-map-item-intro="burning-chest"] .placement-new-item-icon',
        message: BURNING_CHEST_RETURN_FIRE_HINT.message,
        messageHtml: BURNING_CHEST_RETURN_FIRE_HINT.messageHtml,
        buttonText: 'Got it',
        arrowSide: 'right',
        placementTilt: true,
        tiltXRatio: 0.5,
        offsetX: -36,
        offsetY: -32,
      },
    ],
  },
  {
    id: 'burningVaultPlacement',
    trigger: 'placementBurningVault',
    offsetSeconds: 0,
    placementWaveGroup: 14,
    steps: [
      {
        point: 'selector',
        target: '.placement-new-item-frame[data-map-item-intro="burning-vault"] .placement-new-item-icon',
        message: BURNING_VAULT_RETURN_FIRE_HINT.message,
        messageHtml: BURNING_VAULT_RETURN_FIRE_HINT.messageHtml,
        buttonText: 'Got it',
        arrowSide: 'right',
        placementTilt: true,
        tiltXRatio: 0.5,
        offsetX: -36,
        offsetY: -32,
      },
    ],
  },
];

export function getHintByTrigger(trigger) {
  return HINTS.find((hint) => hint.trigger === trigger) || null;
}
