// Scenarios - Pre-defined game scenarios with custom configurations

import { CONFIG } from './config.js';

/**
 * Scenario definition structure:
 * {
 *   number: number,                  // Scenario number (for display)
 *   name: string,                    // Display name
 *   description: string,              // Scenario description
 *   paths: Array<Array<{q, r}>>,    // Array of path arrays (each path is array of hex coords)
 *   waterTanks: Array<{q, r, type?}>, // Map water items. type: 'water_bucket' | 'water_tank' | 'water_vat' (default bucket)
 *   vortexes: Array<{q, r, level?}>, // Starting vortexes (level defaults to the current wave group's vortex)
 *   placedTowers: Array<{q, r, direction?, type?, rangeLevel?, powerLevel?}>, // Towers already on the map
 *   fires: Array<{q, r, fireType}>, // Array of starting fires with types
 *   fireSpawners: Array<{q, r, spawnerType}>, // Array of fire spawner positions with types (e.g., 'cinder', 'flame', 'blaze')
 *   inventory: {                     // Player starting inventory
 *     towers: Array<{type, rangeLevel, powerLevel}>,
 *     suppressionBombs: Array<{level}>,
 *     shields: Array<{level}>
 *   },
 *   currency: number,                // Starting currency
 *   waveDuration: number,            // Optional: Wave duration in seconds (defaults to CONFIG.SCENARIO_WAVE_DURATION, e.g. 300 = 5 min)
 *   xp: number,                      // Starting XP (defaults to 0) - DEPRECATED: use startingLevel instead
 *   startingLevel: number,           // Optional: Starting player level (XP will be set to the amount required for this level)
 *   unlockedItems: Array<string>,    // Array of item types to unlock (e.g., ['jet', 'rain', 'spread'])
 *                                     // For suppression_bomb and shield, use level-specific format:
 *                                     // 'suppression_bomb_1', 'suppression_bomb_2', … 'suppression_bomb_4'
 *                                     // 'shield_1' (shop unlock key, not asset filename)
 *                                     // Or use 'suppression_bomb'/'shield' to unlock all levels (backward compatibility)
 *   townHealth: number,               // Optional: Starting town health (defaults to CONFIG.TOWN_HEALTH_BASE)
 *   dungeonEntrances: Array<{q, r, level?, health?, maxHealth?}>, // Entrances already on the map
 *   forceDungeonEmpty: boolean       // Optional: every flood in this scenario returns no treasure
 * }
 */

export const SCENARIOS = [
  {
    number: 1,
    name: "First Steps",
    description: "A simple introduction scenario with basic fires and minimal resources.",
    paths: [
      // Single path going east
      [
        { q: 2, r: 0 },
        { q: 3, r: 0 },
        { q: 4, r: 0 },
        { q: 5, r: 0 },
        { q: 6, r: 0 },
        { q: 7, r: 0 },
        { q: 8, r: 0 }
      ]
    ],
    waterTanks: [
      { q: 4, r: 0 }
    ],
    fires: [
      { q: 5, r: 0, fireType: CONFIG.FIRE_TYPE_CINDER },
      { q: 6, r: 0, fireType: CONFIG.FIRE_TYPE_CINDER },
      { q: 7, r: 0, fireType: CONFIG.FIRE_TYPE_FLAME }
    ],
    fireSpawners: [
      { q: 8, r: 0, spawnerType: 'cinder' }
    ],
    inventory: {
      towers: [
        { type: 'jet', rangeLevel: 1, powerLevel: 1 },
        { type: 'jet', rangeLevel: 1, powerLevel: 1 }
      ],
      suppressionBombs: [],
      shields: []
    },
    currency: 500,
    waveDuration: 120, // 2 minutes (optional; defaults to CONFIG.SCENARIO_WAVE_DURATION if omitted)
    startingLevel: 1, // Player starts at level 1
    unlockedItems: ['jet', 'rain'], // Only basic towers unlocked
    townHealth: CONFIG.TOWN_HEALTH_BASE // Default town health
  },
  {
    number: 2,
    name: "Dual Threat",
    description: "Two paths with mixed fire types. Test your multi-directional strategy.",
    paths: [
      // Path 1 going northeast
      [
        { q: 1, r: -1 },
        { q: 2, r: -2 },
        { q: 3, r: -3 },
        { q: 4, r: -4 },
        { q: 5, r: -5 },
        { q: 6, r: -6 }
      ],
      // Path 2 going southeast (using valid adjacent hexes: direction (0, 1) for southeast)
      [
        { q: 0, r: 1 },   // Southeast from center
        { q: 0, r: 2 },   // Continue southeast
        { q: 0, r: 3 },   // Continue southeast
        { q: 0, r: 4 },   // Continue southeast
        { q: 0, r: 5 },   // Continue southeast
        { q: 0, r: 6 },   // Continue southeast
        { q: 0, r: 7 }    // Continue southeast
      ]
    ],
    waterTanks: [
      { q: 3, r: -3 },
      { q: 0, r: 3 }
    ],
    fires: [
      { q: 4, r: -4, fireType: CONFIG.FIRE_TYPE_FLAME },
      { q: 5, r: -5, fireType: CONFIG.FIRE_TYPE_BLAZE },
      { q: 0, r: 4, fireType: CONFIG.FIRE_TYPE_FLAME },
      { q: 0, r: 5, fireType: CONFIG.FIRE_TYPE_BLAZE },
      { q: 6, r: -6, fireType: CONFIG.FIRE_TYPE_CINDER }
    ],
    fireSpawners: [
      { q: 0, r: -7, spawnerType: 'flame' },
      { q: -6, r: 6, spawnerType: 'cinder' }
    ],
    inventory: {
      towers: [
        { type: 'jet', rangeLevel: 2, powerLevel: 2 },
        { type: 'spread', rangeLevel: 1, powerLevel: 1 },
        { type: 'rain', rangeLevel: 1, powerLevel: 1 }
      ],
      suppressionBombs: [
        { level: 1 }
      ],
      shields: []
    },
    currency: 800,
    waveDuration: 300, // 5 minutes (optional; defaults to CONFIG.SCENARIO_WAVE_DURATION if omitted)
    startingLevel: 5, // Player starts at level 3
    unlockedItems: ['jet', 'rain', 'spread', 'suppression_bomb_1'], // More items unlocked (level 1 suppression bomb only)
    townHealth: CONFIG.TOWN_HEALTH_BASE * 2 // Default town health
  },
  {
    number: 3,
    name: "Vortex Combo",
    description: "Debug simultaneous vortex combos. Paths run east, west, north, and south with 3, 2, 4, and 5 vortexes. Each cluster has a water vat and a max-power jet, so all four vats pop together. You start at level 33 so the combined extinguish XP stays in-level and a combo is what levels you up.",
    paths: [
      // East. Grove includes q:1; path starts on the ring outside it.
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
      ],
      // West
      [
        { q: -2, r: 0 },
        { q: -3, r: 0 },
        { q: -4, r: 0 },
        { q: -5, r: 0 },
        { q: -6, r: 0 },
        { q: -7, r: 0 },
        { q: -8, r: 0 },
        { q: -9, r: 0 },
        { q: -10, r: 0 }
      ],
      // North (straight hex line; pointy-top, so this is the northward column)
      [
        { q: 0, r: -2 },
        { q: 0, r: -3 },
        { q: 0, r: -4 },
        { q: 0, r: -5 },
        { q: 0, r: -6 },
        { q: 0, r: -7 },
        { q: 0, r: -8 },
        { q: 0, r: -9 },
        { q: 0, r: -10 }
      ],
      // South
      [
        { q: 0, r: 2 },
        { q: 0, r: 3 },
        { q: 0, r: 4 },
        { q: 0, r: 5 },
        { q: 0, r: 6 },
        { q: 0, r: 7 },
        { q: 0, r: 8 },
        { q: 0, r: 9 },
        { q: 0, r: 10 }
      ]
    ],
    // Vats sit beside each cluster. A 5-ring blast covers every vortex on that path.
    waterTanks: [
      { q: 9, r: 1, type: 'water_vat' },
      { q: -10, r: 1, type: 'water_vat' },
      { q: 1, r: -9, type: 'water_vat' },
      { q: 1, r: 9, type: 'water_vat' }
    ],
    vortexes: [
      // East — 3 vortexes
      { q: 8, r: 0, level: 1 },
      { q: 9, r: 0, level: 1 },
      { q: 10, r: 0, level: 1 },
      // West — 2 vortexes
      { q: -9, r: 0, level: 1 },
      { q: -10, r: 0, level: 1 },
      // North — 4 vortexes
      { q: 0, r: -7, level: 1 },
      { q: 0, r: -8, level: 1 },
      { q: 0, r: -9, level: 1 },
      { q: 0, r: -10, level: 1 },
      // South — 5 vortexes
      { q: 0, r: 6, level: 1 },
      { q: 0, r: 7, level: 1 },
      { q: 0, r: 8, level: 1 },
      { q: 0, r: 9, level: 1 },
      { q: 0, r: 10, level: 1 }
    ],
    // Each jet's line reaches its vat and misses the vortex hexes.
    placedTowers: [
      { q: 5, r: 1, direction: 0, type: 'jet', rangeLevel: 4, powerLevel: 4 },
      { q: -6, r: 1, direction: 3, type: 'jet', rangeLevel: 4, powerLevel: 4 },
      { q: 1, r: -5, direction: 2, type: 'jet', rangeLevel: 4, powerLevel: 4 },
      { q: 1, r: 5, direction: 5, type: 'jet', rangeLevel: 4, powerLevel: 4 }
    ],
    fires: [],
    fireSpawners: [],
    inventory: {
      towers: [],
      suppressionBombs: [],
      shields: []
    },
    currency: 500,
    waveDuration: 180,
    // Level 33's gap (34182) stays above the 31500 XP from extinguishing all 14
    // vortexes in one moment. A combo award is still what crosses the next level.
    startingLevel: 33,
    unlockedItems: ['jet'],
    townHealth: CONFIG.TOWN_HEALTH_BASE
  },
  {
    number: 4,
    name: "Empty Dungeon",
    description: "Visual test for a dungeon that comes up empty. A level 1 entrance sits just north of the east path with 1% health. Place the max jet on the path hex beside it, aim at the entrance, and start the wave. Every flood in this scenario returns no treasure, and two new entrances still appear.",
    paths: [
      [
        { q: 2, r: 0 },
        { q: 3, r: 0 },
        { q: 4, r: 0 },
        { q: 5, r: 0 },
        { q: 6, r: 0 },
        { q: 7, r: 0 },
        { q: 8, r: 0 }
      ]
    ],
    waterTanks: [],
    fires: [],
    fireSpawners: [],
    dungeonEntrances: [
      {
        q: 5,
        r: -1,
        level: 1,
        maxHealth: CONFIG.DUNGEON_ENTRANCE.levels[1].maxHealth,
        health: Math.max(1, Math.round(CONFIG.DUNGEON_ENTRANCE.levels[1].maxHealth * 0.01)),
      }
    ],
    forceDungeonEmpty: true,
    inventory: {
      towers: [
        { type: 'jet', rangeLevel: 4, powerLevel: 4 }
      ],
      suppressionBombs: [],
      shields: []
    },
    currency: 0,
    waveDuration: 180,
    startingLevel: 1,
    unlockedItems: ['jet'],
    townHealth: CONFIG.TOWN_HEALTH_BASE
  }
];

/**
 * Get a scenario by name
 * @param {string} name - Scenario name
 * @returns {Object|null} Scenario object or null if not found
 */
export function getScenarioByName(name) {
  return SCENARIOS.find(s => s.name === name) || null;
}

/**
 * Get all scenario names
 * @returns {Array<string>} Array of scenario names
 */
export function getAllScenarioNames() {
  return SCENARIOS.map(s => s.name);
}

