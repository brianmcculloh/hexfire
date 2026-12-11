// Made-up runs for previewing Player Insights before real players arrive.
// Nothing here is uploaded. Patterns are planted on purpose so every panel has something to show.

import { CONFIG } from '../config.js';
import { AWARD_REDEMPTION_THRESHOLDS } from './awardRedemption.js';

function rng(seed) {
  let s = seed >>> 0;
  const splitmix = () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = splitmix();
  let b = splitmix();
  let c = splitmix();
  let d = splitmix();
  return () => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    return t / 4294967296;
  };
}

function previousVersion(version) {
  const parts = String(version).split('.').map((part) => parseInt(part, 10));
  if (parts.length === 3 && parts.every(Number.isFinite)) {
    if (parts[2] > 0) return `${parts[0]}.${parts[1]}.${parts[2] - 1}`;
    if (parts[1] > 0) return `${parts[0]}.${parts[1] - 1}.9`;
  }
  return '0.0.9';
}

const PLAYERS = [
  ['Brian', 'Austin', 'Texas', 'United States', 'Chrome 131', 'macOS', 'Desktop'],
  ['Mara', 'Portland', 'Oregon', 'United States', 'Firefox 133', 'Windows', 'Desktop'],
  ['Theo', 'Leeds', 'England', 'United Kingdom', 'Chrome 131', 'Windows', 'Desktop'],
  ['Juniper', 'Denver', 'Colorado', 'United States', 'Safari 18', 'iPadOS', 'Tablet'],
  ['Kofi', 'Toronto', 'Ontario', 'Canada', 'Edge 131', 'Windows', 'Desktop'],
  ['Sasha', 'Berlin', 'Berlin', 'Germany', 'Chrome 131', 'Linux', 'Desktop'],
  ['Wren', 'Seattle', 'Washington', 'United States', 'Chrome 131', 'ChromeOS', 'Desktop'],
  ['Ivo', 'Lisbon', 'Lisbon', 'Portugal', 'Firefox 133', 'macOS', 'Desktop'],
  ['Pip', 'Melbourne', 'Victoria', 'Australia', 'Safari 18', 'macOS', 'Desktop'],
  ['Rosa', 'Chicago', 'Illinois', 'United States', 'Chrome 131', 'Windows', 'Desktop'],
  ['Hal', 'Dublin', 'Leinster', 'Ireland', 'Chrome 131', 'Windows', 'Desktop'],
  ['Nell', 'Atlanta', 'Georgia', 'United States', 'Safari 18', 'iOS', 'Phone'],
  ['Oskar', 'Oslo', 'Oslo', 'Norway', 'Firefox 133', 'Linux', 'Desktop'],
  ['Yui', 'Osaka', 'Osaka', 'Japan', 'Chrome 131', 'Windows', 'Desktop'],
];

const TOWER_UNLOCKS = [
  ['jet', 0, 3],
  ['rain', 0, 9],
  ['spread', 0, 3],
  ['pulsing', 10, 2.5],
  ['bomber', 15, 2],
  ['perimeter', 20, 1.2],
  ['sentinel', 25, 1],
  ['charge', 30, 0.15],
];

const POWER_UP_ODDS = {
  water_pressure: [12, 0.92],
  xp_boost: [17, 0.45],
  tower_health: [28, 0.35],
  tower_speed: [31, 0.6],
  water_tanks: [32, 0.25],
  fire_resistance: [33, 0],
  increased_rares: [35, 0.04],
};

const SHOP_ODDS = [
  ['suppression_bomb', 0, 0.8, 2500],
  ['shield', 10, 0.55, 4000],
  ['town_health', 24, 0.5, 6000],
  ['upgrade_plan', 40, 0.4, 9000],
  ['movement_token', 0, 0.3, 2000],
  ['tower_repair', 18, 0.35, 3000],
  ['emp', 65, 0.06, 15000],
  ['hexelixir', 60, 0.2, 12000],
  ['timepiece', 70, 0.08, 20000],
  ['token_voucher', 45, 0.03, 5000],
];

const FIRE_TYPES = ['cinder', 'flame', 'blaze', 'firestorm', 'inferno', 'cataclysm'];

function deathOdds(g, w, isNew, prev) {
  let p = 0.003 + g * 0.0012;
  if (g === 4 && w === 3) p += 0.075;
  if (g === 7 && w === 5) p += prev ? 0.3 : 0.12;
  if (g === 7 && w !== 5) p += 0.01;
  if (g === 11) p += 0.04;
  if (g >= 14) p += 0.02 + (g - 14) * 0.008;
  if (g === 18 && w >= 4) p += 0.1;
  if (isNew && g <= 3) p += 0.01;
  return p;
}

function quitOdds(g, w) {
  if (g === 2 && w >= 3) return 0.08;
  if (g === 9) return 0.02;
  return 0.0035;
}

function pickWeighted(rand, entries) {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rand() * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return key;
  }
  return entries[entries.length - 1][0];
}

function bump(obj, key, group, spend = null) {
  const entry = obj[key] || (spend == null ? [0, group] : [0, group, 0]);
  entry[0] += 1;
  entry[1] = Math.min(entry[1], group);
  if (spend != null) entry[2] += spend;
  obj[key] = entry;
}

function simulateRun(rand, index, player, version, prev, metaAtStart, now) {
  const per = Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);
  const finalGroupCap = Math.max(1, Math.floor(Number(CONFIG.FINAL_WAVE_GROUP)) || 22);
  const isNew = metaAtStart < 3;
  const skill = 0.75 + rand() * 0.5 + (isNew ? 0 : 0.15);
  const debug = rand() < 0.06;
  const resumed = rand() < 0.08;
  const difficulty = pickWeighted(rand, [['easy', 70], ['medium', 25], ['hard', 5]]);
  const mode = pickWeighted(rand, [['campaign', 86], ['daily', 9], ['weekly', 5]]);
  const diffMult = difficulty === 'medium' ? 1.35 : difficulty === 'hard' ? 1.8 : 1;
  const shieldUser = rand() < 0.45;
  const tokenUser = rand() < 0.35;

  const waves = [];
  let outcome = 'victory';
  let endG = finalGroupCap;
  let endW = per;
  let done = false;
  for (let g = 1; g <= finalGroupCap && !done; g++) {
    for (let w = 1; w <= per; w++) {
      let death = (deathOdds(g, w, isNew, prev) * diffMult) / skill;
      if (g >= 4 && shieldUser) death *= 0.15;
      if (g >= 3 && tokenUser) death *= 3;
      if (rand() < death) {
        outcome = 'game_over';
        endG = g;
        endW = w;
        done = true;
        break;
      }
      if (rand() < quitOdds(g, w)) {
        outcome = 'abandon';
        endG = g;
        endW = w;
        done = true;
        break;
      }
      const ramp = g >= 9 ? 3.2 : 1;
      const grove = Math.round((12 * Math.pow(g, 1.35) * ramp * (0.4 + rand() * 1.2) * diffMult) / skill);
      const easy = g === 3 ? 0.9 : g <= 2 ? 0.45 : Math.max(0.05, 0.4 - g * 0.02);
      const perfect = rand() < easy * skill;
      const stars = perfect ? 3 : Math.max(0, Math.min(3, Math.round(3 - g / 9 - rand() * 1.6 + skill - 1)));
      const lost = rand() < 0.02 + g * 0.004 ? 1 + (g > 12 && rand() < 0.3 ? 1 : 0) : 0;
      waves.push({
        wave: (g - 1) * per + w,
        g,
        w,
        grove: perfect ? 0 : grove,
        fires: Math.round(20 + g * 9 + rand() * 30),
        towers: Math.round(grove * (0.6 + rand())),
        lost,
        stars,
        perfect,
      });
    }
  }
  if (outcome === 'victory') {
    endG = finalGroupCap;
    endW = per;
  }

  const groupsCleared = waves.filter((row) => row.w === per).length;
  const playerLevel = Math.max(1, Math.round(1 + waves.length * 0.72 + rand() * 3));
  const usage = {
    towersBought: {},
    towersPlaced: {},
    towerUpgrades: {},
    upgradeKinds: {},
    shop: {},
    powerUps: {},
    itemsPlaced: {},
    pickups: {},
    digSites: { protected: 0, destroyed: 0 },
    mechanics: {},
  };
  const towersLostByType = {};
  const towersLostByGroup = {};
  const loadoutTowers = [];
  const towerCounts = {};
  const levelAtGroup = (g) => Math.round(1 + ((g - 1) * per) * 0.72);
  for (let g = 1; g <= endG; g++) {
    const available = TOWER_UNLOCKS.filter(([, unlock]) => levelAtGroup(g) >= unlock);
    const placements = g === 1 ? 2 : (rand() < 0.75 ? 1 : 0) + (rand() < 0.25 ? 1 : 0);
    for (let i = 0; i < placements; i++) {
      const type = pickWeighted(rand, available.map(([key, , weight]) => [key, weight]));
      bump(usage.towersBought, type, g);
      bump(usage.towersPlaced, type, g);
      towerCounts[type] = (towerCounts[type] || 0) + 1;
      loadoutTowers.push([type, 1 + Math.min(3, Math.floor(rand() * g / 4)), 1 + Math.min(3, Math.floor(rand() * g / 3))]);
      if (rand() < 0.6) {
        bump(usage.towerUpgrades, type, g);
        const kind = rand() < 0.55 ? 'power' : 'range';
        usage.upgradeKinds[kind] = (usage.upgradeKinds[kind] || 0) + 1;
      }
    }
    for (const [key, unlock, odds, cost] of SHOP_ODDS) {
      if (key === 'movement_token') {
        if (tokenUser && (g === 2 || (g > 2 && rand() < 0.5))) bump(usage.shop, key, g, cost);
        continue;
      }
      if (levelAtGroup(g) >= unlock && rand() < odds / 2.2) bump(usage.shop, key, g, cost);
    }
    if (levelAtGroup(g) >= 0 && rand() < 0.35) bump(usage.itemsPlaced, 'suppression_bomb', g);
    if (shieldUser && g >= 3 && rand() < 0.9) bump(usage.itemsPlaced, 'shield', g);
    if (levelAtGroup(g) >= 60 && rand() < 0.15) bump(usage.itemsPlaced, 'hexelixir', g);
    if (rand() < 0.8) bump(usage.pickups, 'currency_item', g);
    if (rand() < 0.4) bump(usage.pickups, 'mystery_box', g);
    if (rand() < 0.3) bump(usage.pickups, 'temp_power_up', g);
    if (metaAtStart >= 11 && rand() < 0.2) bump(usage.pickups, 'artifact', g);
    if (rand() < 0.25) usage.digSites.protected += 1;
    if (rand() < 0.08) usage.digSites.destroyed += 1;
  }
  for (const [id, [unlock, odds]] of Object.entries(POWER_UP_ODDS)) {
    if (playerLevel >= unlock && rand() < odds) {
      const group = Math.min(endG, Math.max(1, Math.ceil(unlock / (per * 0.72)) + 1));
      const stacks = 1 + Math.floor(rand() * 3);
      for (let i = 0; i < stacks; i++) bump(usage.powerUps, id, group, 5000 + i * 2500);
    }
  }
  for (const row of waves) {
    if (!row.lost) continue;
    let lostHere = 0;
    for (let i = 0; i < row.lost; i++) {
      const standing = Object.entries(towerCounts)
        .map(([key, n]) => [key, (n - (towersLostByType[key] || 0)) * (key === 'spread' ? 9 : 0.5)])
        .filter(([, weight]) => weight > 0);
      if (!standing.length) break;
      const type = pickWeighted(rand, standing);
      towersLostByType[type] = (towersLostByType[type] || 0) + 1;
      lostHere += 1;
    }
    row.lost = lostHere;
    if (lostHere) towersLostByGroup[row.g] = (towersLostByGroup[row.g] || 0) + lostHere;
  }
  usage.mechanics = {
    rotations: Math.round(rand() * waves.length * 0.8),
    movementTokensUsed: rand() < 0.35 ? Math.round(rand() * 6) : 0,
    suppressionBombsDetonated: usage.itemsPlaced.suppression_bomb?.[0] || 0,
    waterTanksCollected: Math.round(rand() * waves.length * 0.3),
    waterTanksLostToFire: rand() < 0.3 ? Math.round(rand() * 3) : 0,
    upgradePlansUsed: Object.values(usage.upgradeKinds).reduce((sum, n) => sum + n, 0),
    combos: Math.round(rand() * waves.length * 0.5),
    vortexCombos: rand() < 0.4 ? Math.round(rand() * 5) : 0,
  };

  const died = outcome === 'game_over';
  const burning = {};
  let burningTotal = 0;
  const fireCount = died ? 40 + Math.round(rand() * 80) : Math.round(rand() * 20);
  const maxFire = Math.min(FIRE_TYPES.length - 1, Math.floor(endG / 4) + 1);
  for (let i = 0; i < fireCount; i++) {
    const type = rand() < 0.45 && maxFire >= 2 ? 'blaze' : FIRE_TYPES[Math.floor(rand() * (maxFire + 1))];
    burning[type] = (burning[type] || 0) + 1;
    burningTotal += 1;
  }
  const specialties = { time: 0, power: 0, money: 0, health: 0 };
  const specialtyPicks = Math.floor(playerLevel / 5);
  for (let i = 0; i < specialtyPicks; i++) {
    const key = pickWeighted(rand, [['money', 5], ['power', 3], ['health', 2], ['time', 0.6]]);
    specialties[key] = Math.min(7, specialties[key] + 1);
  }
  const accoladeChance = { defender: 0.46, hunter: 0.3, protector: 0.14 };
  const accoladeRedeem = { defender: 0.28, hunter: 0.7, protector: 0.55 };
  const accolades = {};
  for (const id of ['defender', 'hunter', 'protector']) {
    let earned = 0;
    let streak = 0;
    let peak = 0;
    const streaks = [];
    for (let g = 1; g <= groupsCleared; g++) {
      if (rand() < accoladeChance[id]) {
        earned += 1;
        streak += 1;
        peak = Math.max(peak, streak);
      } else if (streak > 0) {
        streaks.push(streak);
        streak = 0;
      }
    }
    if (streak > 0) streaks.push(streak);
    let held = earned;
    const tiers = AWARD_REDEMPTION_THRESHOLDS;
    while (held > 0 && rand() < accoladeRedeem[id]) {
      const affordable = tiers.filter((tier) => tier <= held);
      if (!affordable.length) break;
      held -= affordable[Math.floor(rand() * Math.min(affordable.length, id === 'hunter' ? 3 : 2))];
    }
    accolades[id] = { earned, held, streak, best: peak, streaks };
  }
  const loadout = {
    towers: loadoutTowers.slice(0, 80),
    towerCounts,
    powerUps: Object.fromEntries(Object.entries(usage.powerUps).map(([key, entry]) => [key, entry[0]])),
    specialties,
    accolades,
    supercharges: endG >= 12 && rand() < 0.4 ? { rain: ['power'] } : {},
    artifacts: metaAtStart >= 11 ? Math.floor(rand() * 4) : 0,
    unspent: {
      currency: Math.round((died ? 6000 + rand() * 18000 : rand() * 8000) * (endG / 6 + 0.5)),
      upgradePlans: died && rand() < 0.4 ? 1 + Math.floor(rand() * 4) : 0,
      specialtyPlans: rand() < 0.15 ? 1 : 0,
      superchargers: rand() < 0.1 ? 1 : 0,
      movementTokens: rand() < 0.3 ? 1 + Math.floor(rand() * 3) : 0,
      storedTowers: rand() < 0.3 ? 1 : 0,
      suppressionBombs: died && rand() < 0.62 ? 1 + Math.floor(rand() * 4) : 0,
      shields: died && rand() < 0.3 ? 1 + Math.floor(rand() * 2) : 0,
      emps: 0,
      hexelixirs: rand() < 0.05 ? 1 : 0,
      treeJuice: died && rand() < 0.22 ? 1 : 0,
      timepiece: 0,
      towerRepairs: rand() < 0.15 ? 1 : 0,
      towerSellbacks: 0,
      partsVouchers: 0,
      tokenVouchers: 0,
    },
  };
  const lostCount = Object.values(towersLostByType).reduce((sum, n) => sum + n, 0);
  const endedAt = now - Math.round((prev ? 9 + rand() * 12 : rand() * 9) * 86400000);
  const durationMs = Math.round(waves.length * (60000 + rand() * 40000) + 90000);
  const [name, city, region, country, browser, os, device] = player;
  return {
    runId: `sample_${index.toString(36)}_${Math.floor(rand() * 1e6).toString(36)}`,
    playerId: `sample_${name.toLowerCase()}`,
    playerName: name,
    gameVersion: version,
    contentVersion: CONFIG.CONTENT_VERSION || '',
    difficulty,
    platform: 'web',
    mode,
    outcome,
    campaignVictory: outcome === 'victory',
    finalWave: (endG - 1) * per + endW,
    finalWaveGroup: endG,
    finalWaveInGroup: endW,
    wavesCompleted: waves.length,
    waveGroupsCompleted: groupsCleared,
    stars: waves.reduce((sum, row) => sum + (row.stars || 0), 0),
    perfectWaves: waves.filter((row) => row.perfect).length,
    score: Math.round(waves.length * (800 + rand() * 500) * skill),
    durationMs,
    startedAt: endedAt - durationMs,
    endedAt,
    debugModeUsed: debug,
    loadedAfterDeath: resumed,
    metaWaveGroup: Math.max(metaAtStart, groupsCleared),
    metaAtStart,
    playerLevel,
    groveHp: died ? 0 : Math.round(400 + rand() * 600),
    groveMaxHp: 1000,
    scenarioId: '',
    seed: String(Math.floor(rand() * 1e9)),
    dailyDate: '',
    endlessMode: false,
    cause: died ? 'grove_destroyed' : '',
    clientIp: '203.0.113.' + (index % 250),
    geoCountry: country,
    geoRegion: region,
    geoCity: city,
    clientBrowser: browser,
    clientOs: os,
    clientDevice: device,
    sample: true,
    analysis: {
      schema: 2,
      waves,
      towersLostByGroup,
      towersLostByType,
      spendByCategory: {},
      firesByType: {},
      combosByTier: {},
      currencySpent: Object.values(usage.shop).reduce((sum, entry) => sum + (entry[2] || 0), 0),
      upgradePlansUsed: usage.mechanics.upgradePlansUsed,
      usage,
      loadout,
      end: { burning, burningTotal, waveActive: died, towersOnMap: Math.max(0, loadoutTowers.length - lostCount) },
    },
  };
}

const FEEDBACK = [
  ['bug', 7, 5, 'Boss fire nova wiped every tower in one hit and I could not even see it coming. No warning at all.'],
  ['bug', 7, 5, 'Died on the Cloudband boss three times in a row. The scatter strikes land right on my rain towers.'],
  ['idea', 7, 4, 'Could the boss telegraph its big attack a second earlier? Would make the fight feel fair.'],
  ['bug', 2, 3, 'The shop tab did not update after I bought a tower, had to close and reopen.'],
  ['other', 2, 4, 'Not sure what suppression bombs are for. I have five and never used one.'],
  ['idea', 11, 2, 'Love the Saboteur stuff. More maps like this please!'],
  ['bug', 4, 3, 'Wave 4-3 spawns a vortex right next to the grove sometimes. Feels random.'],
  ['other', 9, 1, 'Groups 9 and 10 drag a bit. Same fires for a long time.'],
  ['idea', 0, 0, 'A speed-up button for the early waves would help replays.'],
];

/**
 * @param {{ count?: number, seed?: number }} [options]
 * @returns {{ runs: object[], feedback: object[] }}
 */
export function buildSampleBetaData({ count = 320, seed = 1337 } = {}) {
  const rand = rng(seed);
  const latest = String(CONFIG.GAME_VERSION || '0.1.0');
  const older = previousVersion(latest);
  const now = Date.now();
  const meta = new Map();
  const runs = [];
  for (let i = 0; i < count; i++) {
    const player = PLAYERS[Math.floor(Math.pow(rand(), 1.6) * PLAYERS.length)];
    const prev = rand() < 0.42;
    const metaAtStart = meta.get(player[0]) || 0;
    const run = simulateRun(rand, i, player, prev ? older : latest, prev, metaAtStart, now);
    meta.set(player[0], Math.max(metaAtStart, run.waveGroupsCompleted));
    runs.push(run);
  }
  runs.sort((a, b) => b.endedAt - a.endedAt);

  const feedback = FEEDBACK.map(([kind, g, w, message], i) => {
    const player = PLAYERS[(i * 5) % PLAYERS.length];
    return {
      feedbackId: `sample_fb_${i}`,
      playerId: `sample_${player[0].toLowerCase()}`,
      playerName: player[0],
      kind,
      message,
      status: i === 3 ? 'resolved' : 'open',
      gameVersion: i < 2 ? older : latest,
      difficulty: 'easy',
      mode: g ? 'campaign' : '',
      runId: '',
      wave: g ? (g - 1) * 5 + w : 0,
      waveGroup: g,
      waveInGroup: w,
      waveActive: !!g,
      debugMode: false,
      geoCity: player[1],
      geoRegion: player[2],
      geoCountry: player[3],
      clientBrowser: player[4],
      clientOs: player[5],
      clientDevice: player[6],
      context: { inRun: !!g, playerLevel: g * 4, currency: 4200 + i * 900 },
      hasSnapshot: false,
      createdAt: now - i * 3.7 * 3600000,
      sample: true,
    };
  });
  return { runs, feedback };
}

/** Rebuild a plausible full payload for one sample run so the detail view has something to show. */
export function buildSampleRunDetail(run) {
  if (!run) return null;
  const rows = run.analysis?.waves || [];
  const towersDestroyed = [];
  for (const row of rows) {
    for (let i = 0; i < (row.lost || 0); i++) {
      const types = Object.keys(run.analysis.towersLostByType || {});
      towersDestroyed.push({ towerType: types[(row.wave + i) % Math.max(1, types.length)] || 'jet', waveGroup: row.g, waveInGroup: row.w, cause: 'fire' });
    }
  }
  return {
    ...run,
    payload: {
      stats: {
        groveDamageByWave: rows.map((row) => ({ wave: row.wave, waveGroup: row.g, waveInGroup: row.w, damage: row.grove, firesExtinguished: row.fires })),
        towersDestroyed,
        currencySpentTotal: run.analysis?.currencySpent || 0,
      },
      context: {
        playerLevel: run.playerLevel,
        timezone: 'America/Chicago',
        language: 'en-US',
        screen: '2560x1440',
        viewport: '1720x1080',
        userAgent: `Sample ${run.clientBrowser} on ${run.clientOs}`,
      },
    },
  };
}
