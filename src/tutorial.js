// Tutorial - Fixed configuration and step definitions
// The tutorial uses a scenario-like fixed map (same paths every time) and explicit step sequence.

import { CONFIG } from './config.js';
import { getNeighbors, getHexesInRing } from './utils/hexMath.js';

/**
 * Tutorial map configuration - fixed paths, always the same layout.
 * Path format matches scenarios: Array<Array<{q, r}>>
 */
export const TUTORIAL_CONFIG = {
  paths: [
    // Single path going east from town ring to map edge (MAP_SIZE 21 -> halfSize 10, so q up to 10)
    [
      { q: 2, r: 0 },
      { q: 3, r: 0 },
      { q: 4, r: 0 },
      { q: 5, r: 0 },
      { q: 6, r: 0 },
      { q: 7, r: 0 },
      { q: 8, r: 0 },
      { q: 9, r: 0 },
      { q: 10, r: 0 }
    ]
  ],
  fireSpawners: [
    // Cinder spawner 3 hexes above rightmost path hex (q:10, r:0)
    { q: 10, r: -3, spawnerType: 'cinder' }
  ],
  inventory: {
    towers: [
      { type: 'jet', rangeLevel: 1, powerLevel: 1 },
      { type: 'spread', rangeLevel: 1, powerLevel: 1 }
    ],
    suppressionBombs: [],
    shields: [],
    storedTowers: []
  },
  currency: CONFIG.DEBUG_MODE ? 99999 : CONFIG.STARTING_CURRENCY,
  unlockedItems: ['jet', 'spread', 'shield_1', 'movement_token', 'suppression_bomb_1', 'upgrade_plan', 'water_pressure'],
  townHealth: CONFIG.TOWN_HEALTH_BASE
};

/** Hex where lightning strikes when advancing from step 2 (bottom left, ~3 hexes from edge) */
export const TUTORIAL_LIGHTNING_HEX = { q: -7, r: 7 };

/** Fire spawner hex (cinder spawner above rightmost path) */
export const TUTORIAL_FIRE_SPAWNER_HEX = { q: 10, r: -3 };

/** Hex where user must place the first jet tower (adjacent to burning hex; L1 jet range is 1) */
export const TUTORIAL_TOWER_PLACEMENT_HEX = { q: -6, r: 6 };

/** Step 9 part 1: initial placement hex (two left of final) - place tower here first; step 10 drags 2 hexes right */
export const TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX = { q: 5, r: 0 };
/** Step 9 part 2: move-to hex - drag tower from initial to here (2 hexes right); part 3: rotate tower at this hex */
export const TUTORIAL_STEP9_MOVE_TO_HEX = { q: 7, r: 0 };
/** Step 9/13: final tower position (same as move-to); used for rotation check and step 13 */
export const TUTORIAL_STEP9_PLACEMENT_HEX = { q: 7, r: 0 };
/** Step 9: direction from placement hex toward fire spawner (10,-3) - NE = 1 */
export const TUTORIAL_STEP9_DIRECTION_TOWARD_SPAWNER = 1;

/** Step 13: path hex to point at (middle-right of path) */
export const TUTORIAL_STEP13_PATH_HEX = { q: 8, r: 0 };

/** Step 13: fire spawn sequence - first all spawner-adjacent hexes, then right-edge path hexes (stopping at tower at 7,0) */
const _spawnerAdjacent = getNeighbors(TUTORIAL_FIRE_SPAWNER_HEX.q, TUTORIAL_FIRE_SPAWNER_HEX.r);
export const TUTORIAL_STEP13_SPAWNER_ADJACENT_HEXES = _spawnerAdjacent;
/** Hex between path and spawner (right above path end), then path hexes from (10,0) toward grove, stopping before tower at (7,0) */
export const TUTORIAL_STEP13_RIGHT_EDGE_HEXES = [
  { q: 10, r: -1 },  // Between spawner and path, right above path end
  { q: 10, r: 0 },
  { q: 9, r: 0 },
  { q: 8, r: 0 }
];

/** Step 13: direction from tower at (7,0) along the path toward (8,0) - East = 0 */
export const TUTORIAL_STEP13_DIRECTION_ALONG_PATH = 0;

/** Step 27+: water bucket hex — SW of old spawner-adjacent spot so L1 jet at (7,0) can reach it */
export const TUTORIAL_WATER_TANK_HEX = { q: 8, r: -1 };
/** Step 27: direction from tower at (7,0) toward water tank (8,-1) - NE = 1 */
export const TUTORIAL_STEP26_DIRECTION_TOWARD_WATER_TANK = 1;

/** Step 27: rings 1–2 around the fire spawner, excluding the water bucket hex — ignited to show blast AoE */
export const TUTORIAL_STEP27_SPAWNER_RING_FIRE_HEXES = [
  ...getHexesInRing(TUTORIAL_FIRE_SPAWNER_HEX.q, TUTORIAL_FIRE_SPAWNER_HEX.r, 1),
  ...getHexesInRing(TUTORIAL_FIRE_SPAWNER_HEX.q, TUTORIAL_FIRE_SPAWNER_HEX.r, 2),
].filter(
  (h) => !(h.q === TUTORIAL_WATER_TANK_HEX.q && h.r === TUTORIAL_WATER_TANK_HEX.r)
);

/** Step 30: path hex immediately east of the grove (first tutorial path hex) — lightning strike target */
export const TUTORIAL_GROVE_PATH_FIRE_HEX = { q: 2, r: 0 };
/** Step 30: eastern grove hex — fire spreads here from the path (not the center) */
export const TUTORIAL_GROVE_FIRE_HEX = { q: 1, r: 0 };
/** Ancient Grove center */
export const TUTORIAL_GROVE_HEX = { q: 0, r: 0 };
/** Leftmost Ancient Grove hex — the jet is moved here */
export const TUTORIAL_GROVE_LEFT_HEX = { q: -1, r: 0 };
/** Direction 0 is east: from the leftmost grove hex, range 2 reaches the burning grove hex */
export const TUTORIAL_GROVE_JET_DIRECTION = 0;

/**
 * Step 47: upper-left patch. Positions are fixed (scattered on purpose) so the
 * scripted bomb hex always hits the gift and leaves two fires outside the blast.
 * Level-1 bombs use a radius of 3. All of these sit within 5 rings of the center.
 */
export const TUTORIAL_BOMB_CLUSTER_CENTER = { q: -5, r: -4 };
/** Only valid drop. Adjacent to a fire, and one hex from the gift. */
export const TUTORIAL_BOMB_PLACEMENT_HEX = { q: -5, r: -3 };
/** Common Gift of the Grove. Not a burning hex. */
export const TUTORIAL_BOMB_GIFT_HEX = { q: -4, r: -3 };
/** First four are inside the blast; the last two are outside it. */
export const TUTORIAL_BOMB_FIRE_HEXES = [
  { q: -5, r: -4 },
  { q: -4, r: -5 },
  { q: -6, r: -2 },
  { q: -3, r: -5 },
  { q: -9, r: -1 },
  { q: -2, r: -7 },
];
export const TUTORIAL_BOMB_FIRE_HEXES_IN_BLAST = TUTORIAL_BOMB_FIRE_HEXES.slice(0, 4);

/**
 * Tutorial step definition.
 * Two step types:
 * 1) Centered: speech bubble in center of map with a button (e.g. Continue) - clicking the button advances
 * 2) Target: arrow points at an element - clicking that element advances
 * @typedef {Object} TutorialStep
 * @property {boolean} [centered] - If true, show centered bubble with button instead of arrow+target
 * @property {string} [message] - Message text for the speech bubble
 * @property {string} [buttonText] - Button label when centered (e.g. 'Continue')
 * @property {string} [target] - CSS selector for the element to point at (when not centered)
 * @property {{q: number, r: number}} [targetHex] - Hex coordinates to point at (e.g. grove at 0,0) - used when target is on canvas
 * @property {string} [arrowSide] - 'left' (default), 'right', 'top', or 'bottom' - which side of the target the arrow points from
 * @property {string} [buttonText] - When set, show a Continue button in the speech bubble; clicking it advances (instead of clicking the target)
 * @property {boolean} [bubbleBelowArrow] - When true with arrowSide 'bottom', puts arrow above the speech bubble (arrow points up at target)
 * @property {string} [modalOverlayTarget] - When a modal is open, point at this element instead (e.g. #confirmOkBtn)
 * @property {string} [modalOverlayMessage] - Message when modal overlay target is shown
 * @property {string} [modalOverlayArrowSide] - Arrow side when modal overlay target is shown
 */

/**
 * Tutorial steps - explicit sequence.
 */
export const TUTORIAL_STEPS = [
  // Step 1: Centered intro bubble with "let's go!" button
  {
    centered: true,
    message: 'Hi, I\'m Cheebry, and welcome to Hexalon! I\'m here to show you the ropes. Exit anytime and resume from the main menu.',
    buttonText: "let's go!"
  },
  // Step 2: Arrow points at the Ancient Grove from above, with Next button (arrow under bubble)
  {
    targetHex: { q: 0, r: 0 },
    message: 'The Ancient Grove—every realm has one in the center. It\'s of utmost importance. Protect it with water at all costs!',
    buttonText: 'Next',
    arrowSide: 'top'
  },
  // Step 3: Arrow points at burning hex from right (lightning strikes on step 2 Next)
  {
    targetHex: TUTORIAL_LIGHTNING_HEX,
    message: 'This hex is burning! Fires spawn randomly and can spread.',
    buttonText: 'Next',
    arrowSide: 'right'
  },
  // Step 4: Arrow points at fire spawner from left
  {
    targetHex: TUTORIAL_FIRE_SPAWNER_HEX,
    message: 'A FIRE SPAWNER! These are indestructible, infinite sources of fire. Keep an eye on these!',
    buttonText: 'Next',
    arrowSide: 'left',
    offsetX: 0  // One hex closer than the old -60, so the arrow sits just left of the spawner
  },
  // Step 5: Arrow points at sidebar toggle (clicking it advances to step 6)
  {
    target: '#sidePanelToggle',
    message: 'Open the sidebar to access your INVENTORY.',
    arrowSide: 'left',
    offsetX: 20 // Nudge right so the bubble sits just left of the toggle (not mid-screen)
  },
  // Step 6: Arrow + bubble at first jet tower in inventory, second arrow (no bubble) at placement hex
  {
    target: '#tower-to-place-0',
    placementHex: TUTORIAL_TOWER_PLACEMENT_HEX,
    message: 'This is everything you own. Click or drag this Jet Tower onto the map tile marked with an arrow.',
    arrowSide: 'left',
    offsetX: 35 // Sit closer to the jet tower slot in the open sidebar
  },
  // Step 7: Arrow + bubble at newly placed tower - rotate it, then rotate back to face the burning hex.
  // Message is resolved at display time for hover vs click tower-select mode (see updateTutorialArrow).
  {
    targetHex: TUTORIAL_TOWER_PLACEMENT_HEX,
    message: 'Rotate this tower toward the burning hex. Hover over the tower to rotate.',
    messageClickMode: 'Rotate this tower toward the burning hex. Click the tower to rotate.',
    arrowSide: 'left'
  },
  // Step 8: Placement phase explanation
  {
    targetHex: TUTORIAL_TOWER_PLACEMENT_HEX,
    message: 'Great job! We\'re currently in the placement phase. Once the wave starts, this tower will start extinguishing this fire.',
    buttonText: 'Next',
    arrowSide: 'right'
  },
  // Step 9: Place spread tower on path at (5,0)
  {
    target: '#tower-to-place-0',
    placementHex: TUTORIAL_STEP9_INITIAL_PLACEMENT_HEX,
    message: 'You have another tower. Place it on the path tile marked with an arrow.',
    arrowSide: 'left',
    offsetX: 38 // Snug to the tower card in ITEMS (was -10)
  },
  // Step 10: Move tower to (7,0) - drag and drop two hexes to the right
  {
    targetHex: TUTORIAL_STEP9_MOVE_TO_HEX,
    message: "Whoops, we don\'t like where we placed it. That\'s okay, we can move it since the wave hasn\'t started yet. Click and drag it two hexes to the right.",
    arrowSide: 'bottom',
    bubbleBelowArrow: true,
    offsetX: 5  // Shift right ~30px from default to center on destination hex (matches step 11 alignment)
  },
  // Step 11: Rotate tower at (7,0) toward fire spawner
  // Message is resolved at display time for hover vs click tower-select mode (see updateTutorialArrow).
  {
    targetHex: TUTORIAL_STEP9_PLACEMENT_HEX,
    message: "Rotate it toward the Fire Spawner. Hover to see rotation arrows.",
    messageClickMode: "Rotate it toward the Fire Spawner. Click to see rotation arrows.",
    arrowSide: 'bottom',
    bubbleBelowArrow: true
  },
  // Step 12: Point at Start Wave button - explain and advance when clicked (starts tutorial wave)
  {
    target: '#startWaveBtn',
    message: "Perfect! Now click START WAVE. Towers lock in place until the next wave (you can always rotate them).",
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 13: Point at pause button - tell user to pause (advance when they click Pause; no auto-pause on first fire)
  {
    target: '#pauseBtn',
    message: "Notice the wave countdown timer in the top left panel? We can pause the wave at any time. Click PAUSE.",
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 14: XP bar - explain leveling up (shown after user pauses)
  {
    target: '#overlayLevelXpRow',
    message: "Nice! You gained +2XP for extinguishing that fire. Level up to unlock towers and upgrades.",
    buttonText: 'Next',
    arrowSide: 'right'
  },
  // Step 15: Resume button - pause/resume at any time (require click Resume to advance)
  {
    target: '#pauseBtn',
    message: "Let's continue this wave. Click RESUME.",
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 16: Path - fires travel faster on path; rotate tower at (7,0) to point along path (advance on rotation)
  {
    targetHex: TUTORIAL_STEP9_PLACEMENT_HEX, // Point at tower hex, not path hex to the right
    message: "Fires move faster on path hexes. Rotate this tower to point along the path.",
    arrowSide: 'bottom',
    bubbleBelowArrow: true
  },
  // Step 17: Point at pause button - tell user to pause (advance when they click Pause)
  {
    target: '#pauseBtn',
    message: "Perfect! Click PAUSE again.",
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 18: Point at currency - explain starting money and earning (Next button to advance)
  {
    target: '#overlayCurrencyRow',
    message: `You start the game with $${Number(CONFIG.STARTING_CURRENCY).toLocaleString('en-US')}, which you can spend at any time. Earn more by completing waves.`,
    buttonText: 'Next',
    arrowSide: 'right'
  },
  // Step 19: Point at sidebar toggle - open to access shop and spend currency (advance on click)
  {
    target: '#sidePanelToggle',
    message: "Now let\'s take a look at the SHOP. Open the sidebar again.",
    arrowSide: 'left',
    offsetX: 20 // Same as step 5 — 80 clipped the chevrons into the toggle
  },
  // Step 20: Point at shop button - describe shop purpose (advance on click)
  {
    target: '#shopTabBtn',
    message: "Let\'s spend some of our money! Looks like we have a new item unlocked for purchase. Click SHOP to explore.",
    arrowSide: 'left',
    offsetX: 58 // Anchor on SHOP tab (negative offset pulled the pointer onto INVENTORY)
  },
  // Step 21: Point at shop sub-tabs - click Items (advance on Items click; then disable Towers and Power-ups)
  {
    target: '.shop-sub-tabs',
    message: "The SHOP has three sections: TOWERS, ITEMS, and POWER-UPS. First, click ITEMS.",
    arrowSide: 'left',
    offsetX: 132 // Nudge right onto ITEMS tab (was 120)
  },
  // Step 22: Point at shield level 1 - tell user to purchase it (advance when clicked; modal opens)
  {
    target: '#shield-1-shop',
    message: "Woot! We can easily afford this Shield! Shields protect towers from fire damage. Click to purchase.",
    arrowSide: 'left',
    offsetX: 45 // Negative offset aimed at the locked slot to the left of the shield card
  },
  // Step 23: Point at confirm button - centered under Purchase button (modal is open)
  {
    target: '#confirmOkBtn',
    message: 'Click PURCHASE to confirm.',
    arrowSide: 'bottom',
    offsetX: 0,
    offsetY: -30
  },
  // Step 24: Point at inventory tab - shield is now in inventory
  {
    target: '.tab-button[data-tab="inventory"]',
    message: "You're the owner of a shiny new Shield! Click INVENTORY to see it.",
    arrowSide: 'left',
    offsetX: 36 // Tiny nudge toward INVENTORY tab (was 28)
  },
  // Step 25: Point at shield in inventory - tell user to click it
  {
    target: '#shield-to-place-level-1',
    message: "Click the Shield to select it.",
    arrowSide: 'left',
    offsetX: 10
  },
  // Step 26: Point at tower on path - apply shield to it
  {
    targetHex: TUTORIAL_STEP9_PLACEMENT_HEX,
    message: "Click this tower to apply the Shield.",
    arrowSide: 'bottom',
    bubbleBelowArrow: true,
    offsetX: 5
  },
  // Step 27: Water bucket adjacent to path tower - rotate tower to hit it (advance when facing the bucket)
  {
    targetHex: TUTORIAL_WATER_TANK_HEX,
    message: "Nice job! Hey look, a WATER BUCKET randomly spawned! Rotate the tower on the path to target it.",
    arrowSide: 'left',
    offsetX: -6,
    offsetY: -4
  },
  // Step 28: Point at Resume button - tell user to resume (water tank bubble; then grove-fire sequence)
  {
    target: '#pauseBtn',
    message: "Click RESUME to see what happens when the tower hits the Water Bucket!",
    arrowSide: 'top',
    offsetY: 22
  },
  // Lightning strikes the shielded path tower, then the grove sequence
  {
    targetHex: TUTORIAL_STEP9_PLACEMENT_HEX,
    message: 'Your tower caught fire and it extinguished itself! No worries, towers lose shields before they lose health. Stack as many Shields on a tower as you want.',
    buttonText: 'Next',
    arrowSide: 'bottom',
    bubbleBelowArrow: true,
    offsetX: 5
  },
  // Lightning hits path east of grove, spreads into grove; click Pause
  {
    target: '#pauseBtn',
    message: 'Uh oh, The Ancient Grove burns! We must put it out! Click PAUSE.',
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 30: Open shop for a movement token
  {
    target: '#shopTabBtn',
    message: "Your Jet Tower can't reach the Grove from over there. Open the SHOP.",
    arrowSide: 'left',
    offsetX: 58 // Anchor on SHOP tab (negative offset pulled the pointer onto INVENTORY)
  },
  // Step 31: Items sub-tab
  {
    target: '.shop-sub-tabs',
    message: 'Click ITEMS.',
    arrowSide: 'left',
    offsetX: 120
  },
  // Step 32: Purchase one movement token
  {
    target: '#movement-token-shop',
    message: 'A Movement Token lets you reposition a tower during a wave. Click to purchase one.',
    arrowSide: 'left',
    offsetX: 32
  },
  // Step 33: Confirm the token purchase
  {
    target: '#confirmOkBtn',
    message: 'Click PURCHASE to confirm.',
    arrowSide: 'bottom',
    offsetX: 0,
    offsetY: -30
  },
  // Step 34: Inventory
  {
    target: '.tab-button[data-tab="inventory"]',
    message: 'Your Movement Token is in INVENTORY. Click INVENTORY.',
    arrowSide: 'left',
    offsetX: 5
  },
  // Step 35: Use the movement token
  {
    target: '#movement-token-inventory',
    message: 'Bought! It went straight into your INVENTORY. Click the Movement Token.',
    arrowSide: 'left',
    offsetX: 30
  },
  // Step 36: Continue on the movement-token dialog
  {
    target: '#confirmOkBtn',
    message: 'This pauses the wave so you can drag towers. Click CONTINUE.',
    arrowSide: 'bottom',
    offsetX: 0,
    offsetY: -30
  },
  // Step 37: Drag the jet
  {
    targetHex: TUTORIAL_TOWER_PLACEMENT_HEX,
    message: 'Click your Jet Tower.',
    arrowSide: 'bottom',
    bubbleBelowArrow: true,
    offsetX: 5
  },
  // Step 38: Drop it on the leftmost grove hex
  {
    targetHex: TUTORIAL_GROVE_LEFT_HEX,
    message: 'Click and drag it onto the hex.',
    arrowSide: 'bottom',
    bubbleBelowArrow: true,
    offsetX: 5
  },
  // Step 39: Confirm the reposition and spend the token
  {
    target: '#doneMovementModalBtn',
    message: 'Click CONFIRM to spend the Movement Token and lock the Jet Tower in place.',
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 40: Aim the jet east at the burning grove hex
  {
    targetHex: TUTORIAL_GROVE_FIRE_HEX,
    message: 'The Jet Tower still faces the old fire. Rotate it so it points at the burning Grove hex.',
    arrowSide: 'bottom',
    bubbleBelowArrow: true,
    offsetX: 5
  },
  // Step 41: Open the shop to extend the jet's range
  {
    target: '#shopTabBtn',
    message: "It's still one hex short of the fire. Open the SHOP to extend its range.",
    arrowSide: 'left',
    offsetX: 58 // Extra nudge vs other shop steps — longer copy was leaving the notch on INVENTORY
  },
  // Step 42: Items tab
  {
    target: '.shop-sub-tabs',
    message: 'Click ITEMS.',
    arrowSide: 'left',
    offsetX: 120
  },
  // Step 43: Purchase one upgrade plan
  {
    target: '#upgrade-token-shop',
    message: 'Upgrade Plans boost a tower. Click to purchase one.',
    arrowSide: 'left',
    offsetX: 45 // Negative offset aimed at the locked slot left of the plan card
  },
  // Step 44: Confirm upgrade-plan purchase
  {
    target: '#confirmOkBtn',
    message: 'Click PURCHASE to confirm.',
    arrowSide: 'bottom',
    offsetX: 0,
    offsetY: -30
  },
  // Step 45: Inventory
  {
    target: '.tab-button[data-tab="inventory"]',
    message: 'Your Upgrade Plan is in INVENTORY. Click INVENTORY.',
    arrowSide: 'left',
    offsetX: 5
  },
  // Step 46: Click the upgrade plan
  {
    target: '#upgrade-plan-inventory',
    message: 'Bought! Now click the Upgrade Plan in your INVENTORY.',
    arrowSide: 'left',
    offsetX: 38 // Snug to the scroll card in ITEMS (was 0 — gap before the slot)
  },
  // Step 47: Select tower
  {
    target: '#upgradeSelectTowerBtn',
    message: 'Click SELECT TOWER.',
    arrowSide: 'bottom',
    offsetY: -20
  },
  // Step 48: Click the jet on the leftmost grove hex
  {
    targetHex: TUTORIAL_GROVE_LEFT_HEX,
    message: 'Click the Jet Tower on the Ancient Grove.',
    arrowSide: 'bottom',
    bubbleBelowArrow: true,
    offsetX: 5
  },
  // Step 49: Range only
  {
    target: '#upgrade-choice-range',
    message: 'Upgrade its RANGE so the Jet Tower reaches the burning hex.',
    arrowSide: 'right',
    offsetX: -60
  },
  // Step 50: Confirm the range upgrade
  {
    target: '#upgradeConfirmBtn',
    message: 'Click UPGRADE to confirm.',
    arrowSide: 'bottom',
    offsetY: -20
  },
  // Step 51: Resume to extinguish grove fire
  {
    target: '#pauseBtn',
    message: 'Click RESUME and watch the Jet Tower put out that Grove fire!',
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 47: Upper-left lightning patch, then pause
  {
    target: '#pauseBtn',
    message: 'Lightning struck a patch of fires, and a Gift of the Grove is among them. Click PAUSE.',
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 48: Open the shop for a suppression bomb
  {
    target: '#shopTabBtn',
    message: 'A Suppression Bomb can clear a big patch of fire. Open the SHOP.',
    arrowSide: 'left',
    offsetX: 58
  },
  // Step 49: Items tab
  {
    target: '.shop-sub-tabs',
    message: 'Click ITEMS.',
    arrowSide: 'left',
    offsetX: 120
  },
  // Step 50: Purchase one level-1 suppression bomb
  {
    target: '#suppression-bomb-1-shop',
    message: 'Suppression Bombs explode when fire is next to them. Click to purchase one.',
    arrowSide: 'left',
    offsetX: 40
  },
  // Step 51: Confirm suppression-bomb purchase
  {
    target: '#confirmOkBtn',
    message: 'Click PURCHASE to confirm.',
    arrowSide: 'bottom',
    offsetX: 0,
    offsetY: -30
  },
  // Step 52: Inventory
  {
    target: '.tab-button[data-tab="inventory"]',
    message: 'Your Suppression Bomb is in INVENTORY. Click INVENTORY.',
    arrowSide: 'left',
    offsetX: 5
  },
  // Step 53: Pick up the bomb (drag starts here)
  {
    target: '#suppression-bomb-to-place-level-1',
    message: 'Bought! Now click the Suppression Bomb in your INVENTORY.',
    arrowSide: 'left',
    offsetX: 38
  },
  // Step 54: Place it beside a fire so the blast also hits the gift
  {
    targetHex: TUTORIAL_BOMB_PLACEMENT_HEX,
    message: 'Place it on this hex, next to the fire. The blast will hit the Gift of the Grove.',
    arrowSide: 'bottom',
    bubbleBelowArrow: true,
    offsetX: 5
  },
  // Step 55: Resume and watch the bomb
  {
    target: '#pauseBtn',
    message: 'Click RESUME and watch the Suppression Bomb explode!',
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 56: Pause after the blast, before the power-up shop
  {
    target: '#pauseBtn',
    message: 'The Suppression Bomb cleared the fire and opened the Gift of the Grove. Click PAUSE.',
    arrowSide: 'top',
    offsetY: 22
  },
  // Step 57: Open the shop for a power-up
  {
    target: '#shopTabBtn',
    message: 'The Jet Tower can reach farther now, but let\'s buy a Power Up that will make ALL of our towers more powerful! Click SHOP.',
    arrowSide: 'left',
    offsetX: 58
  },
  // Step 58: Power-ups tab
  {
    target: '#shopTab .shop-sub-tab-button[data-shop-sub-tab="powerups"]',
    message: 'Click POWER-UPS.',
    arrowSide: 'left',
    offsetX: 0
  },
  // Step 59: Purchase Water Pressure
  {
    target: '#powerup-water_pressure-shop',
    message: 'Water Pressure powers up every tower. Click to purchase it.',
    arrowSide: 'left',
    offsetX: 32
  },
  // Step 60: Confirm the power-up purchase
  {
    target: '#confirmOkBtn',
    message: 'Click PURCHASE to confirm.',
    arrowSide: 'bottom',
    offsetX: 0,
    offsetY: -30
  },
  // Step 61: The owned power-up at the bottom of the screen
  {
    target: '#power-up-indicator-water_pressure',
    message: 'Your POWER UPS will appear down here. Stack as many as you want!',
    buttonText: 'Next',
    arrowSide: 'top',
    offsetY: 8
  },
  // Step 62: Tutorial complete (map recenters on the grove)
  {
    centered: true,
    message: 'You\'re ready to defend the Ancient Grove. There\'s so much more to discover. Good luck, water wielder!',
    buttonText: 'Finish'
  }
];

/**
 * Get the current tutorial step by index
 * @param {number} stepIndex - 0-based step index
 * @returns {TutorialStep|null}
 */
/** Dark, saturated fills so bold terms stay readable on the white speech bubble. */
const TUTORIAL_SPEECH_TERMS = [
  ['Gift of the Grove', 'gift'],
  ['Ancient Grove', 'grove'],
  ['Fire Spawner', 'fire'],
  ['FIRE SPAWNER', 'fire'],
  ['Water Pressure', 'water'],
  ['Water Bucket', 'water'],
  ['WATER BUCKET', 'water'],
  ['Water Tank', 'water'],
  ['Movement Token', 'token'],
  ['Suppression Bombs', 'bomb'],
  ['Suppression Bomb', 'bomb'],
  ['Upgrade Plans', 'upgrade'],
  ['Upgrade Plan', 'upgrade'],
  ['Jet Tower', 'jet'],
  ['Power-Ups', 'power'],
  ['POWER-UPS', 'power'],
  ['POWER UPS', 'power'],
  ['Power Up', 'power'],
  ['+2XP', 'xp'],
  ['START WAVE', 'wave'],
  ['SELECT TOWER', 'towers'],
  ['Hexalon', 'place'],
  ['Cheebry', 'cheebry'],
  ['Shields', 'shield'],
  ['Shield', 'shield'],
  ['Grove', 'grove'],
  ['PAUSE', 'pause'],
  ['RESUME', 'resume'],
  ['INVENTORY', 'inventory'],
  ['SHOP', 'shop'],
  ['TOWERS', 'towers'],
  ['ITEMS', 'items'],
  ['PURCHASE', 'confirm'],
  ['CONTINUE', 'confirm'],
  ['CONFIRM', 'confirm'],
  ['UPGRADE', 'upgrade'],
  ['RANGE', 'range'],
];

function escapeTutorialHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeTutorialRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Bold and color item names and all-caps labels in a tutorial speech bubble.
 * @param {string} text
 * @returns {string} HTML safe to assign to a bubble's innerHTML
 */
export function formatTutorialSpeechHtml(text) {
  if (!text) return '';
  const terms = [...TUTORIAL_SPEECH_TERMS].sort((a, b) => b[0].length - a[0].length);
  const tokens = [];
  let working = escapeTutorialHtml(text);
  for (const [phrase, kind] of terms) {
    const safe = escapeTutorialHtml(phrase);
    const re = new RegExp(escapeTutorialRegExp(safe), 'g');
    working = working.replace(re, () => {
      const id = tokens.length;
      tokens.push(`<strong class="tutorial-term tutorial-term-${kind}">${safe}</strong>`);
      return `\u0000${id}\u0000`;
    });
  }
  working = working.replace(/\$\d{1,3}(?:,\d{3})*(?:\.\d+)?/g, (money) => {
    const id = tokens.length;
    tokens.push(`<strong class="tutorial-term tutorial-term-currency">${money}</strong>`);
    return `\u0000${id}\u0000`;
  });
  working = working.replace(/\b[A-Z]{2,}(?:-[A-Z]{2,})?\b/g, (word) => {
    const id = tokens.length;
    tokens.push(`<strong class="tutorial-term tutorial-term-emphasis">${word}</strong>`);
    return `\u0000${id}\u0000`;
  });
  return working.replace(/\u0000(\d+)\u0000/g, (_, id) => tokens[Number(id)]);
}

export function getTutorialStep(stepIndex) {
  if (stepIndex < 0 || stepIndex >= TUTORIAL_STEPS.length) {
    return null;
  }
  return TUTORIAL_STEPS[stepIndex];
}

/**
 * Check if an element matches the current tutorial step target
 * @param {Element} element - The clicked element
 * @param {string} targetSelector - CSS selector for the step target
 * @returns {boolean}
 */
export function isTutorialStepTarget(element, targetSelector) {
  if (!element || !targetSelector) return false;
  try {
    return element.matches(targetSelector) || element.closest(targetSelector) !== null;
  } catch (_) {
    return false;
  }
}
