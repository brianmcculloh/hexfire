/**
 * Pure aggregations for the debug beta dashboard.
 * Thresholds match the guide copy in betaAnalysisUI.js.
 */

export const BETA_MIN_SAMPLE = 8;
export const BETA_WALL_DEATH_RATE = 0.25;
export const BETA_EASY_GROUP_PERFECT = 0.4;
export const BETA_EASY_WAVE_PERFECT = 0.55;
export const BETA_WAVE_DEATH_SPIKE = 0.2;
export const BETA_PLAYER_SKEW = 0.4;
export const BETA_NEW_PLAYER_META = 3;
export const BETA_QUIT_HOTSPOT = 0.15;
export const BETA_RARE_ADOPTION = 0.1;
export const BETA_DOMINANT_SHARE = 0.4;
export const BETA_UNIVERSAL_ADOPTION = 0.85;
export const BETA_FRAGILE_LOSS_RATE = 0.5;
export const BETA_HOARD_RATE = 0.5;
export const BETA_RAMP_JUMP = 2.5;
export const BETA_HEALTHY_DEATH_MIN = 0.02;
export const BETA_HEALTHY_DEATH_MAX = 0.15;
/** Stricter than the usual 1.96 because dozens of features are tested at once. */
export const BETA_LIFT_Z = 2.6;

const DIFFICULTY_LABELS = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
  hellfire: 'Hellfire',
};

export function difficultyLabel(id) {
  return DIFFICULTY_LABELS[id] || id || '—';
}

export function compareVersions(a, b) {
  const pa = String(a || '').split(/[.+-]/).map((part) => {
    const n = parseInt(part, 10);
    return Number.isFinite(n) && String(n) === part ? n : part;
  });
  const pb = String(b || '').split(/[.+-]/).map((part) => {
    const n = parseInt(part, 10);
    return Number.isFinite(n) && String(n) === part ? n : part;
  });
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const av = pa[i] ?? 0;
    const bv = pb[i] ?? 0;
    if (typeof av === 'number' && typeof bv === 'number') {
      if (av !== bv) return av - bv;
    } else {
      const cmp = String(av).localeCompare(String(bv));
      if (cmp !== 0) return cmp;
    }
  }
  return 0;
}

export function median(values) {
  const nums = (values || []).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

/**
 * Mann-Whitney U as a z-score (normal approximation, tie-corrected ranks).
 * Positive when values in `a` tend to be larger than in `b`.
 */
export function mannWhitneyZ(a, b) {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) return null;
  const all = [...a.map((v) => [v, 0]), ...b.map((v) => [v, 1])].sort((x, y) => x[0] - y[0]);
  let rankSumA = 0;
  let tieTerm = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j + 1 < all.length && all[j + 1][0] === all[i][0]) j++;
    const rank = (i + j) / 2 + 1;
    const size = j - i + 1;
    tieTerm += size ** 3 - size;
    for (let k = i; k <= j; k++) if (all[k][1] === 0) rankSumA += rank;
    i = j + 1;
  }
  const u = rankSumA - (n1 * (n1 + 1)) / 2;
  const n = n1 + n2;
  const variance = ((n1 * n2) / 12) * ((n + 1) - tieTerm / (n * (n - 1)));
  if (variance <= 0) return null;
  return (u - (n1 * n2) / 2) / Math.sqrt(variance);
}

function mean(values) {
  const nums = (values || []).filter((n) => Number.isFinite(n));
  if (!nums.length) return null;
  return nums.reduce((sum, n) => sum + n, 0) / nums.length;
}

export function waveSlot(group, waveInGroup, wavesPerGroup) {
  const g = Math.max(1, Math.floor(Number(group)) || 1);
  const w = Math.max(1, Math.floor(Number(waveInGroup)) || 1);
  const per = Math.max(1, Math.floor(Number(wavesPerGroup)) || 5);
  return (g - 1) * per + (w - 1);
}

export function slotLabel(slot, wavesPerGroup) {
  const per = Math.max(1, Math.floor(Number(wavesPerGroup)) || 5);
  const s = Math.max(0, Math.floor(Number(slot)) || 0);
  const g = Math.floor(s / per) + 1;
  const w = (s % per) + 1;
  return `${g}-${w}`;
}

export function runEndSlot(run, wavesPerGroup) {
  return waveSlot(run?.finalWaveGroup, run?.finalWaveInGroup, wavesPerGroup);
}

function pct(part, whole) {
  if (!whole) return null;
  return part / whole;
}

function int(value) {
  return Math.max(0, Math.floor(Number(value)) || 0);
}

function waveRows(run) {
  const rows = run?.analysis?.waves;
  return Array.isArray(rows) ? rows : [];
}

function finalGroup(run) {
  return Math.floor(Number(run?.finalWaveGroup)) || 1;
}

function isWin(run) {
  return !!run?.campaignVictory || run?.outcome === 'victory';
}

function clearedGroup(run, group, wavesPerGroup) {
  if (int(run?.waveGroupsCompleted) >= group) return true;
  const rows = waveRows(run).filter((row) => Math.floor(Number(row?.g)) === group);
  return rows.length >= wavesPerGroup;
}

function groupIsFullyPerfect(run, group, wavesPerGroup) {
  const rows = waveRows(run).filter((row) => Math.floor(Number(row?.g)) === group);
  if (rows.length < wavesPerGroup) return false;
  return rows.every((row) => row.perfect);
}

function defaultGroupLabel(g) {
  return `Group ${g}`;
}

/**
 * Where runs end, group by group and wave by wave.
 * @param {object[]} runs already filtered
 * @param {{ wavesPerGroup?: number }} [options]
 */
export function buildBalanceReport(runs, options = {}) {
  const wavesPerGroup = Math.max(1, Math.floor(Number(options.wavesPerGroup)) || 5);
  const list = Array.isArray(runs) ? runs : [];
  const n = list.length;

  const endSlots = list.map((run) => runEndSlot(run, wavesPerGroup));
  const deaths = list.filter((run) => run.outcome === 'game_over').length;
  const victories = list.filter(isWin).length;
  const abandons = list.filter((run) => run.outcome === 'abandon').length;

  const byPlayer = new Map();
  for (const run of list) {
    const id = run.playerId || run.playerName || 'unknown';
    const bucket = byPlayer.get(id) || { id, name: run.playerName || 'Player', count: 0 };
    bucket.count += 1;
    if (run.playerName) bucket.name = run.playerName;
    byPlayer.set(id, bucket);
  }
  const top = [...byPlayer.values()].sort((a, b) => b.count - a.count)[0] || null;

  const newRuns = list.filter((run) => int(run.metaAtStart) < BETA_NEW_PLAYER_META);
  const vetRuns = list.filter((run) => int(run.metaAtStart) >= BETA_NEW_PLAYER_META);

  let maxGroup = 1;
  for (const run of list) {
    maxGroup = Math.max(maxGroup, finalGroup(run));
    for (const row of waveRows(run)) maxGroup = Math.max(maxGroup, Math.floor(Number(row?.g)) || 1);
  }
  maxGroup = Math.min(maxGroup, 40);

  const rowIndex = list.map((run) => {
    const map = new Map();
    for (const row of waveRows(run)) map.set(`${Math.floor(Number(row?.g))}-${Math.floor(Number(row?.w))}`, row);
    return map;
  });
  const groups = [];
  const waveCells = [];
  for (let g = 1; g <= maxGroup; g++) {
    const reached = list.filter((run) => finalGroup(run) >= g);
    const endedHere = reached.filter((run) => finalGroup(run) === g);
    const died = endedHere.filter((run) => run.outcome === 'game_over');
    const quit = endedHere.filter((run) => run.outcome === 'abandon');
    const cleared = list.filter((run) => clearedGroup(run, g, wavesPerGroup));
    const perfectGroups = cleared.filter((run) => groupIsFullyPerfect(run, g, wavesPerGroup));
    const groveValues = [];
    const towersLost = [];
    const starValues = [];
    for (const run of reached) {
      const rows = waveRows(run).filter((row) => Math.floor(Number(row?.g)) === g);
      let groveSum = 0;
      for (const row of rows) {
        groveSum += Number(row.grove) || 0;
        if (row.stars != null) starValues.push(Number(row.stars));
      }
      if (rows.length) groveValues.push(groveSum);
      const lost = int(run.analysis?.towersLostByGroup?.[g] ?? run.analysis?.towersLostByGroup?.[String(g)]);
      if (rows.length || lost) towersLost.push(lost);
    }
    groups.push({
      group: g,
      reached: reached.length,
      reachedPct: pct(reached.length, n),
      died: died.length,
      quit: quit.length,
      deathPct: pct(died.length, reached.length),
      quitPct: pct(quit.length, reached.length),
      cleared: cleared.length,
      perfectGroups: perfectGroups.length,
      perfectPct: pct(perfectGroups.length, cleared.length),
      medianGrove: median(groveValues),
      avgTowersLost: mean(towersLost),
      avgStars: mean(starValues),
    });

    for (let w = 1; w <= wavesPerGroup; w++) {
      const slot = waveSlot(g, w, wavesPerGroup);
      const reachedWave = list.filter((run) => runEndSlot(run, wavesPerGroup) >= slot);
      const endedWave = list.filter(
        (run) => finalGroup(run) === g && (Math.floor(Number(run.finalWaveInGroup)) || 0) === w,
      );
      const diedWave = endedWave.filter((run) => run.outcome === 'game_over');
      const quitWave = endedWave.filter((run) => run.outcome === 'abandon');
      const clearedRows = [];
      for (const map of rowIndex) {
        const row = map.get(`${g}-${w}`);
        if (row) clearedRows.push(row);
      }
      const rated = clearedRows.filter((row) => row.stars != null || row.perfect);
      const perfect = rated.filter((row) => row.perfect).length;
      waveCells.push({
        group: g,
        wave: w,
        reached: reachedWave.length,
        died: diedWave.length,
        quit: quitWave.length,
        deathPct: pct(diedWave.length, reachedWave.length),
        quitPct: pct(quitWave.length, reachedWave.length),
        cleared: clearedRows.length,
        perfect,
        perfectPct: pct(perfect, rated.length),
        rated: rated.length,
        avgStars: mean(rated.map((row) => Number(row.stars))),
        medianGrove: median(clearedRows.map((row) => Number(row.grove)).filter((v) => Number.isFinite(v))),
        avgLost: mean(clearedRows.map((row) => Number(row.lost)).filter((v) => Number.isFinite(v))),
      });
    }
  }

  const medianSlot = median(endSlots);
  return {
    n,
    wavesPerGroup,
    uniquePlayers: byPlayer.size,
    deaths,
    victories,
    abandons,
    deathPct: pct(deaths, n),
    victoryPct: pct(victories, n),
    abandonPct: pct(abandons, n),
    medianFurthest: medianSlot,
    medianFurthestLabel: medianSlot == null ? '—' : slotLabel(medianSlot, wavesPerGroup),
    medianWavesCleared: median(list.map((run) => int(run.wavesCompleted))),
    medianStars: median(list.map((run) => int(run.stars))),
    medianDurationMs: median(list.map((run) => int(run.durationMs))),
    medianScore: median(list.map((run) => int(run.score))),
    groups,
    waves: waveCells,
    topPlayer: top ? { name: top.name, count: top.count, share: n ? top.count / n : 0 } : null,
    experience: {
      newN: newRuns.length,
      vetN: vetRuns.length,
      newMedian: medianSlotOf(newRuns, wavesPerGroup),
      vetMedian: medianSlotOf(vetRuns, wavesPerGroup),
    },
  };
}

function medianSlotOf(runs, wavesPerGroup) {
  return median(runs.map((run) => runEndSlot(run, wavesPerGroup)));
}

/* ------------------------------------------------------------------ */
/* Feature usage                                                        */
/* ------------------------------------------------------------------ */

const USAGE_SECTIONS = ['towersPlaced', 'powerUps', 'shop', 'itemsPlaced', 'pickups'];

function usageEntry(run, section, key) {
  const raw = run?.analysis?.usage?.[section]?.[key];
  if (!Array.isArray(raw)) return null;
  const count = int(raw[0]);
  if (!count) return null;
  return { count, firstGroup: int(raw[1]) || 1, spend: int(raw[2]) };
}

function hasUsage(run) {
  return !!run?.analysis?.usage;
}

function eligibleFor(run, item) {
  if (item.unlockLevel != null && int(run.playerLevel) < item.unlockLevel) return false;
  if (item.metaGroup != null && int(run.metaAtStart) < item.metaGroup) return false;
  return true;
}

/**
 * Adoption and outcome numbers for one usage section.
 * @param {object[]} runs with usage
 * @param {string} section
 * @param {{ key: string, label?: string, unlockLevel?: number, metaGroup?: number }[]} catalog
 */
function featureRows(runs, section, catalog, wavesPerGroup) {
  const keys = new Map();
  for (const item of catalog || []) keys.set(item.key, { ...item });
  for (const run of runs) {
    for (const key of Object.keys(run.analysis.usage?.[section] || {})) {
      if (!keys.has(key)) keys.set(key, { key });
    }
  }
  let sectionTotal = 0;
  const rows = [];
  for (const item of keys.values()) {
    const users = [];
    let total = 0;
    let spend = 0;
    const firstGroups = [];
    for (const run of runs) {
      const entry = usageEntry(run, section, item.key);
      if (!entry) continue;
      users.push(run);
      total += entry.count;
      spend += entry.spend;
      firstGroups.push(entry.firstGroup);
    }
    const hasRule = item.unlockLevel != null || item.metaGroup != null;
    const earliest = firstGroups.length ? Math.min(...firstGroups) : null;
    const userSet = new Set(users);
    const eligible = runs.filter((run) => {
      if (hasRule) return eligibleFor(run, item) || userSet.has(run);
      if (earliest != null) return finalGroup(run) >= earliest;
      return true;
    });
    const nonUsers = eligible.filter((run) => !userSet.has(run));
    // Landmark comparison: only runs alive at the usual first-use group, split by
    // whether they had used it by then. Comparing all users to all non-users would
    // reward anything bought late, since only long runs get the chance.
    const landmark = firstGroups.length ? Math.max(1, Math.round(median(firstGroups))) : null;
    let reachWith = null;
    let reachWithout = null;
    let lift = null;
    let liftZ = null;
    if (landmark != null) {
      const cohort = eligible.filter((run) => finalGroup(run) >= landmark);
      const early = [];
      const late = [];
      for (const run of cohort) {
        const entry = usageEntry(run, section, item.key);
        if (entry && entry.firstGroup <= landmark) early.push(run);
        else late.push(run);
      }
      reachWith = medianSlotOf(early, wavesPerGroup);
      reachWithout = medianSlotOf(late, wavesPerGroup);
      if (early.length >= 5 && late.length >= 5 && reachWith != null && reachWithout != null) {
        lift = reachWith - reachWithout;
        liftZ = mannWhitneyZ(
          early.map((run) => runEndSlot(run, wavesPerGroup)),
          late.map((run) => runEndSlot(run, wavesPerGroup)),
        );
      }
    }
    sectionTotal += total;
    rows.push({
      key: item.key,
      label: item.label || item.key,
      users: users.length,
      eligible: eligible.length,
      adoption: pct(users.length, eligible.length),
      total,
      perUser: users.length ? total / users.length : null,
      spend,
      medianFirstGroup: median(firstGroups),
      landmark,
      reachWith,
      reachWithout,
      lift,
      liftZ,
      liftSignificant: liftZ != null && Math.abs(liftZ) >= BETA_LIFT_Z,
      deathWith: pct(users.filter((run) => run.outcome === 'game_over').length, users.length),
      deathWithout: pct(nonUsers.filter((run) => run.outcome === 'game_over').length, nonUsers.length),
    });
  }
  for (const row of rows) row.share = pct(row.total, sectionTotal);
  rows.sort((a, b) => (b.adoption ?? -1) - (a.adoption ?? -1) || b.total - a.total);
  return rows;
}

/**
 * @param {object[]} runs already filtered
 * @param {{ wavesPerGroup?: number, catalog?: Record<string, object[]>, specialties?: string[] }} [options]
 */
export function buildFeatureReport(runs, options = {}) {
  const wavesPerGroup = Math.max(1, Math.floor(Number(options.wavesPerGroup)) || 5);
  const catalog = options.catalog || {};
  const withUsage = (runs || []).filter(hasUsage);
  const sections = {};
  for (const section of USAGE_SECTIONS) {
    sections[section] = featureRows(withUsage, section, catalog[section], wavesPerGroup);
  }

  for (const row of sections.towersPlaced) {
    let lost = 0;
    let upgrades = 0;
    let bought = 0;
    for (const run of withUsage) {
      lost += int(run.analysis.towersLostByType?.[row.key]);
      upgrades += int(run.analysis.usage?.towerUpgrades?.[row.key]?.[0]);
      bought += int(run.analysis.usage?.towersBought?.[row.key]?.[0]);
    }
    row.lost = lost;
    row.bought = bought;
    row.upgrades = upgrades;
    row.lossRate = pct(lost, row.total);
    row.upgradesPerTower = row.total ? upgrades / row.total : null;
  }

  const specialtyIds = options.specialties || ['time', 'power', 'money', 'health'];
  const withLoadout = withUsage.filter((run) => run.analysis.loadout);
  const specialties = specialtyIds.map((id) => {
    const levels = withLoadout.map((run) => int(run.analysis.loadout.specialties?.[id]));
    const picked = levels.filter((lv) => lv > 0).length;
    return {
      key: id,
      adoption: pct(picked, withLoadout.length),
      avgLevel: mean(levels),
      avgLevelWhenPicked: mean(levels.filter((lv) => lv > 0)),
    };
  });

  const accoladeIds = ['defender', 'hunter', 'protector'];
  const withAccolades = withLoadout.filter((run) => run.analysis.loadout.accolades && typeof run.analysis.loadout.accolades === 'object');
  const accolades = accoladeIds.map((id) => {
    const rows = withAccolades.map((run) => {
      const cell = run.analysis.loadout.accolades[id] || {};
      const earned = int(cell.earned);
      const held = Math.min(earned, int(cell.held));
      const listed = (Array.isArray(cell.streaks) ? cell.streaks : []).map((n) => int(n)).filter((n) => n > 0);
      const best = Math.max(int(cell.best), int(cell.streak), ...listed, 0);
      const streaks = listed.length ? listed : (best > 0 ? [best] : []);
      return { earned, held, spent: earned - held, best, streaks };
    });
    const earnedRows = rows.filter((row) => row.earned > 0);
    const spentRows = rows.filter((row) => row.spent > 0);
    const heldRows = rows.filter((row) => row.held > 0);
    const streakRows = rows.filter((row) => row.streaks.length > 0);
    const allStreaks = streakRows.flatMap((row) => row.streaks);
    const bests = streakRows.map((row) => row.best);
    return {
      key: id,
      runs: rows.length,
      adoption: pct(earnedRows.length, rows.length),
      avgEarned: mean(earnedRows.map((row) => row.earned)),
      redeemed: pct(spentRows.length, rows.length),
      avgSpent: mean(spentRows.map((row) => row.spent)),
      holding: pct(heldRows.length, rows.length),
      avgHeld: mean(heldRows.map((row) => row.held)),
      avgStreaks: mean(streakRows.map((row) => row.streaks.length)),
      avgStreak: mean(allStreaks),
      avgBest: mean(bests),
      maxStreak: bests.length ? Math.max(...bests) : null,
    };
  });

  const mechanicKeys = new Set();
  for (const run of withUsage) {
    for (const key of Object.keys(run.analysis.usage?.mechanics || {})) mechanicKeys.add(key);
  }
  const mechanics = [...mechanicKeys].map((key) => {
    const values = withUsage.map((run) => int(run.analysis.usage.mechanics?.[key]));
    return {
      key,
      adoption: pct(values.filter((v) => v > 0).length, values.length),
      avg: mean(values),
      median: median(values),
    };
  });

  const upgradeKinds = {};
  for (const run of withUsage) {
    for (const [kind, count] of Object.entries(run.analysis.usage?.upgradeKinds || {})) {
      upgradeKinds[kind] = (upgradeKinds[kind] || 0) + int(count);
    }
  }

  const deaths = withLoadout.filter((run) => run.outcome === 'game_over');
  const unspentKeys = new Set();
  for (const run of deaths) {
    for (const key of Object.keys(run.analysis.loadout.unspent || {})) unspentKeys.add(key);
  }
  const unspent = [...unspentKeys].map((key) => {
    const values = deaths.map((run) => int(run.analysis.loadout.unspent?.[key]));
    return {
      key,
      holding: pct(values.filter((v) => v > 0).length, values.length),
      median: median(values),
      avgWhenHolding: mean(values.filter((v) => v > 0)),
    };
  });

  const burning = {};
  let burningTotal = 0;
  let deathsWithEnd = 0;
  for (const run of withUsage) {
    if (run.outcome !== 'game_over' || !run.analysis.end) continue;
    deathsWithEnd += 1;
    for (const [type, count] of Object.entries(run.analysis.end.burning || {})) {
      burning[type] = (burning[type] || 0) + int(count);
      burningTotal += int(count);
    }
  }
  const killers = Object.entries(burning)
    .map(([key, count]) => ({ key, count, share: pct(count, burningTotal) }))
    .sort((a, b) => b.count - a.count);

  return {
    runsWithUsage: withUsage.length,
    runsWithoutUsage: (runs || []).length - withUsage.length,
    deathsWithLoadout: deaths.length,
    deathsWithEnd,
    towers: sections.towersPlaced,
    powerUps: sections.powerUps,
    shop: sections.shop,
    itemsPlaced: sections.itemsPlaced,
    pickups: sections.pickups,
    specialties,
    accolades,
    mechanics,
    upgradeKinds,
    unspent,
    killers,
  };
}

/* ------------------------------------------------------------------ */
/* Players                                                              */
/* ------------------------------------------------------------------ */

export function buildPlayerRoster(runs, options = {}) {
  const wavesPerGroup = Math.max(1, Math.floor(Number(options.wavesPerGroup)) || 5);
  const map = new Map();
  for (const run of runs || []) {
    const id = run.playerId || run.playerName || 'unknown';
    let row = map.get(id);
    if (!row) {
      row = {
        id,
        name: run.playerName || 'Player',
        runs: [],
        died: 0,
        won: 0,
        quit: 0,
        bestSlot: -1,
        playMs: 0,
        lastAt: 0,
        firstAt: Infinity,
        versions: new Set(),
        place: '',
        device: '',
        debugRuns: 0,
      };
      map.set(id, row);
    }
    row.runs.push(run);
    if (run.outcome === 'game_over') row.died += 1;
    if (isWin(run)) row.won += 1;
    if (run.outcome === 'abandon') row.quit += 1;
    if (run.debugModeUsed) row.debugRuns += 1;
    row.bestSlot = Math.max(row.bestSlot, runEndSlot(run, wavesPerGroup));
    row.playMs += int(run.durationMs);
    row.versions.add(run.gameVersion);
    const at = Number(run.endedAt) || 0;
    row.firstAt = Math.min(row.firstAt, at);
    if (at >= row.lastAt) {
      row.lastAt = at;
      if (run.playerName) row.name = run.playerName;
      const place = [run.geoCity, run.geoRegion, run.geoCountry].filter(Boolean);
      if (place.length) row.place = [...new Set(place)].join(', ');
      const device = [run.clientBrowser, run.clientOs, run.clientDevice].filter(Boolean).join(' · ');
      if (device) row.device = device;
    }
  }
  return [...map.values()].map((row) => ({
    ...row,
    count: row.runs.length,
    best: row.bestSlot < 0 ? '—' : slotLabel(row.bestSlot, wavesPerGroup),
    medianSlot: medianSlotOf(row.runs, wavesPerGroup),
    versions: [...row.versions].sort(compareVersions),
  })).sort((a, b) => b.lastAt - a.lastAt);
}

/* ------------------------------------------------------------------ */
/* Insights                                                             */
/* ------------------------------------------------------------------ */

function pctText(ratio) {
  return ratio == null ? '—' : `${Math.round(ratio * 100)}%`;
}

function listText(items, max = 4) {
  if (items.length <= max) {
    if (items.length <= 1) return items.join('');
    return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
  }
  return `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
}

/**
 * Ranked, plain-language findings for the overview.
 * Each insight has a tone (bad, warn, good, info), a short title, a detail line,
 * a headline metric, and a target the UI can jump to.
 * @param {{
 *   report: ReturnType<typeof buildBalanceReport>,
 *   features?: ReturnType<typeof buildFeatureReport> | null,
 *   runs: object[],
 *   feedback?: object[],
 *   compare?: { version: string, report: ReturnType<typeof buildBalanceReport> } | null,
 *   mixedDifficulty?: boolean,
 * }} input
 * @param {{ labelGroup?: (g: number) => string, labelFeature?: (section: string, key: string) => string, cheapTowerCost?: number }} [options]
 */
export function buildInsights(input, options = {}) {
  const { report, features, runs = [], feedback = [], compare = null, mixedDifficulty = false } = input;
  const labelGroup = options.labelGroup || defaultGroupLabel;
  const labelFeature = options.labelFeature || ((section, key) => key);
  const per = report.wavesPerGroup || 5;
  const out = [];
  const add = (insight) => out.push({ score: 0, ...insight });
  const n = report.n;
  const sampleOk = n >= BETA_MIN_SAMPLE;

  if (n === 0) {
    add({
      id: 'empty',
      tone: 'info',
      category: 'Data',
      title: 'No runs in this view yet',
      detail: 'Runs upload when a player dies, wins, or quits after real progress. Loosen the filters or wait for testers.',
    });
    return out;
  }
  if (!sampleOk) {
    add({
      id: 'thin',
      tone: 'warn',
      category: 'Data',
      title: `Only ${n} run${n === 1 ? '' : 's'} in this view`,
      detail: `Treat every pattern as a hint until there are at least ${BETA_MIN_SAMPLE} runs on one version and difficulty.`,
      metric: String(n),
      score: 5,
    });
  }
  if (report.topPlayer && report.topPlayer.share >= BETA_PLAYER_SKEW && n >= 3 && report.uniquePlayers > 1) {
    add({
      id: 'skew',
      tone: 'warn',
      category: 'Data',
      title: `${report.topPlayer.name} played ${pctText(report.topPlayer.share)} of these runs`,
      detail: 'One person\'s habits can look like a balance problem. Check how other players did before changing numbers.',
      metric: pctText(report.topPlayer.share),
      target: { tab: 'players' },
      score: 4,
    });
  }
  if (mixedDifficulty) {
    add({
      id: 'mixed',
      tone: 'warn',
      category: 'Data',
      title: 'Difficulties are mixed',
      detail: 'Pick one difficulty before tuning damage, health, or star goals.',
      score: 3,
    });
  }

  const wallGroups = new Set();
  const easyGroups = new Set();
  const healthy = [];
  for (const group of report.groups) {
    if (group.reached < BETA_MIN_SAMPLE) continue;
    if (group.deathPct != null && group.deathPct >= BETA_WALL_DEATH_RATE) {
      wallGroups.add(group.group);
      const peak = report.waves
        .filter((cell) => cell.group === group.group && cell.died > 0)
        .sort((a, b) => b.died - a.died)[0];
      const peakText = peak && group.died > 0 && peak.died / group.died >= 0.5
        ? ` Most die on wave ${peak.group}-${peak.wave}.`
        : '';
      add({
        id: `wall-${group.group}`,
        tone: 'bad',
        category: 'Difficulty',
        title: `${labelGroup(group.group)} is a wall`,
        detail: `${group.died} of ${group.reached} runs that reached it died there.${peakText}`,
        metric: pctText(group.deathPct),
        metricLabel: 'died here',
        target: { tab: 'waves', group: group.group },
        score: 100 + group.deathPct * 100,
      });
    } else if (group.deathPct != null && group.deathPct >= BETA_HEALTHY_DEATH_MIN && group.deathPct <= BETA_HEALTHY_DEATH_MAX
      && (group.perfectPct == null || group.perfectPct < BETA_EASY_GROUP_PERFECT)) {
      healthy.push(group.group);
    }
    if (group.cleared >= BETA_MIN_SAMPLE && group.perfectPct != null && group.perfectPct >= BETA_EASY_GROUP_PERFECT) {
      easyGroups.add(group.group);
      add({
        id: `easy-${group.group}`,
        tone: 'warn',
        category: 'Difficulty',
        title: `${labelGroup(group.group)} may be too easy`,
        detail: `${group.perfectGroups} of ${group.cleared} clears were Perfect on every wave.`,
        metric: pctText(group.perfectPct),
        metricLabel: 'all Perfect',
        target: { tab: 'waves', group: group.group },
        score: 40 + group.perfectPct * 40,
      });
    }
    if (group.quit >= 3 && group.quitPct != null && group.quitPct >= BETA_QUIT_HOTSPOT) {
      add({
        id: `quit-${group.group}`,
        tone: 'warn',
        category: 'Churn',
        title: `Players quit in ${labelGroup(group.group)}`,
        detail: `${group.quit} of ${group.reached} runs that got there quit without a grove death. That usually means confusion, a slow stretch, or a frustrating mechanic.`,
        metric: pctText(group.quitPct),
        metricLabel: 'quit here',
        target: { tab: 'waves', group: group.group },
        score: 60 + group.quitPct * 100,
      });
    }
  }

  const spikes = report.waves.filter((cell) => cell.reached >= BETA_MIN_SAMPLE
    && !wallGroups.has(cell.group)
    && cell.deathPct != null
    && cell.deathPct >= BETA_WAVE_DEATH_SPIKE
    && cell.died >= 3);
  spikes.sort((a, b) => b.deathPct - a.deathPct);
  for (const cell of spikes.slice(0, 4)) {
    add({
      id: `spike-${cell.group}-${cell.wave}`,
      tone: 'bad',
      category: 'Difficulty',
      title: `Wave ${cell.group}-${cell.wave} is a spike`,
      detail: `${cell.died} of ${cell.reached} runs that got there died on that one wave.`,
      metric: pctText(cell.deathPct),
      metricLabel: 'died here',
      target: { tab: 'waves', group: cell.group, wave: cell.wave },
      score: 80 + cell.deathPct * 100,
    });
  }

  const freeWaves = report.waves.filter((cell) => !easyGroups.has(cell.group)
    && cell.rated >= BETA_MIN_SAMPLE
    && cell.perfectPct != null
    && cell.perfectPct >= BETA_EASY_WAVE_PERFECT);
  freeWaves.sort((a, b) => b.perfectPct - a.perfectPct);
  if (freeWaves.length) {
    const top = freeWaves[0];
    add({
      id: 'free-waves',
      tone: 'info',
      category: 'Difficulty',
      title: freeWaves.length === 1
        ? `Wave ${top.group}-${top.wave} is often free`
        : `${freeWaves.length} waves are often free`,
      detail: `Perfect on at least ${pctText(BETA_EASY_WAVE_PERFECT)} of clears: ${listText(freeWaves.map((cell) => `${cell.group}-${cell.wave}`), 6)}.`,
      metric: pctText(top.perfectPct),
      metricLabel: 'Perfect',
      target: { tab: 'waves', group: top.group, wave: top.wave },
      score: 20,
    });
  }

  for (let i = 1; i < report.groups.length; i++) {
    const prev = report.groups[i - 1];
    const cur = report.groups[i];
    if (cur.reached < BETA_MIN_SAMPLE || prev.reached < BETA_MIN_SAMPLE) continue;
    if (!prev.medianGrove || cur.medianGrove == null) continue;
    if (wallGroups.has(cur.group)) continue;
    const ratio = cur.medianGrove / prev.medianGrove;
    if (ratio >= BETA_RAMP_JUMP && cur.medianGrove >= 50) {
      add({
        id: `ramp-${cur.group}`,
        tone: 'warn',
        category: 'Difficulty',
        title: `Grove damage jumps in ${labelGroup(cur.group)}`,
        detail: `Median grove damage goes from ${Math.round(prev.medianGrove).toLocaleString()} to ${Math.round(cur.medianGrove).toLocaleString()} (${ratio.toFixed(1)}×). Deaths are not high yet, but the ramp is steep.`,
        metric: `${ratio.toFixed(1)}×`,
        metricLabel: 'grove damage',
        target: { tab: 'waves', group: cur.group },
        score: 35 + ratio * 5,
      });
    }
  }

  const earlyQuits = runs.filter((run) => run.outcome === 'abandon' && finalGroup(run) <= 2).length;
  if (sampleOk && earlyQuits / n >= 0.3) {
    add({
      id: 'early-quit',
      tone: 'warn',
      category: 'Churn',
      title: 'Lots of early quits',
      detail: `${earlyQuits} runs quit in group 1 or 2 without a grove death. Look at onboarding, pacing, and the first shop visit.`,
      metric: pctText(earlyQuits / n),
      metricLabel: 'quit early',
      target: { tab: 'runs', outcome: 'abandon' },
      score: 70,
    });
  }

  if (report.experience.newN >= 4 && report.experience.vetN >= 4) {
    const gap = (report.experience.vetMedian ?? 0) - (report.experience.newMedian ?? 0);
    if (report.experience.newMedian != null && report.experience.vetMedian != null && gap >= per * 2) {
      add({
        id: 'new-vs-vet',
        tone: 'info',
        category: 'Difficulty',
        title: 'New players stall much earlier',
        detail: `New players stop around ${slotLabel(report.experience.newMedian, per)}, experienced players reach ${slotLabel(report.experience.vetMedian, per)}. Check the early ramp before nerfing a late wall.`,
        metric: `${Math.round(gap / per)} groups`,
        metricLabel: 'gap',
        score: 25,
      });
    }
  }

  if (healthy.length >= 2 && sampleOk) {
    add({
      id: 'healthy',
      tone: 'good',
      category: 'Difficulty',
      title: `${healthy.length} groups feel fair`,
      detail: `Some deaths, few free Perfects: ${listText(healthy.map((g) => labelGroup(g)), 5)}. Use these as the target feel for the rest.`,
      metric: String(healthy.length),
      metricLabel: 'groups',
      target: { tab: 'waves', group: healthy[0] },
      score: 30,
    });
  }
  if (sampleOk && report.abandonPct != null && report.abandonPct < 0.1) {
    add({
      id: 'low-quit',
      tone: 'good',
      category: 'Churn',
      title: 'Players stick with their runs',
      detail: `Only ${report.abandons} of ${n} runs ended in a quit. People either push through or die trying.`,
      metric: pctText(report.abandonPct),
      metricLabel: 'quit',
      score: 15,
    });
  }

  if (features && features.runsWithUsage >= BETA_MIN_SAMPLE) {
    addFeatureInsights(add, features, { labelFeature, per, cheapTowerCost: options.cheapTowerCost });
  }

  if (compare && compare.report?.n) {
    addCompareInsights(add, report, compare, labelGroup);
  }

  const open = feedback.filter((item) => item.status === 'open');
  const openBugs = open.filter((item) => item.kind === 'bug');
  if (openBugs.length) {
    add({
      id: 'open-bugs',
      tone: openBugs.length >= 5 ? 'bad' : 'warn',
      category: 'Feedback',
      title: `${openBugs.length} open bug report${openBugs.length === 1 ? '' : 's'}`,
      detail: `Newest: "${clip(openBugs[0].message, 90)}"`,
      metric: String(openBugs.length),
      metricLabel: 'open bugs',
      target: { tab: 'feedback' },
      score: 50 + openBugs.length * 3,
    });
  }
  const byGroup = new Map();
  for (const item of open) {
    const g = int(item.waveGroup);
    if (!g) continue;
    byGroup.set(g, (byGroup.get(g) || 0) + 1);
  }
  for (const [g, count] of byGroup) {
    if (count < 3) continue;
    add({
      id: `feedback-group-${g}`,
      tone: 'warn',
      category: 'Feedback',
      title: `${count} reports came from ${labelGroup(g)}`,
      detail: 'Several players wrote in from the same stretch. Read them together.',
      metric: String(count),
      metricLabel: 'reports',
      target: { tab: 'feedback', group: g },
      score: 45 + count,
    });
  }
  const ideas = open.filter((item) => item.kind === 'idea');
  if (ideas.length) {
    add({
      id: 'ideas',
      tone: 'info',
      category: 'Feedback',
      title: `${ideas.length} unread idea${ideas.length === 1 ? '' : 's'}`,
      detail: `Newest: "${clip(ideas[0].message, 90)}"`,
      metric: String(ideas.length),
      target: { tab: 'feedback' },
      score: 10,
    });
  }

  if (!out.some((item) => item.tone === 'bad' || item.tone === 'warn') && sampleOk) {
    add({
      id: 'calm',
      tone: 'good',
      category: 'Difficulty',
      title: 'No sharp walls or free stretches',
      detail: 'Use the Waves heatmap for smaller spikes, then open a few runs before changing numbers.',
      score: 1,
    });
  }

  const toneRank = { bad: 0, warn: 1, good: 2, info: 3 };
  out.sort((a, b) => toneRank[a.tone] - toneRank[b.tone] || b.score - a.score);
  return out;
}

function clip(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function addFeatureInsights(add, features, { labelFeature, per, cheapTowerCost = 5000 }) {
  const sectionNames = {
    towers: ['towersPlaced', 'Towers'],
    powerUps: ['powerUps', 'Power-ups'],
    shop: ['shop', 'Shop items'],
    itemsPlaced: ['itemsPlaced', 'Placed items'],
  };
  for (const [prop, [section, title]] of Object.entries(sectionNames)) {
    const rows = features[prop] || [];
    const rare = rows.filter((row) => row.eligible >= BETA_MIN_SAMPLE && (row.adoption ?? 0) < BETA_RARE_ADOPTION);
    if (rare.length) {
      const never = rare.filter((row) => row.users === 0);
      const names = rare.map((row) => labelFeature(section, row.key));
      add({
        id: `rare-${prop}`,
        tone: 'warn',
        category: 'Features',
        title: never.length === rare.length
          ? `${title} nobody uses`
          : `${title} almost nobody uses`,
        detail: `Under ${pctText(BETA_RARE_ADOPTION)} of runs that had them unlocked: ${listText(names, 5)}. Too weak, too pricey, or not explained?`,
        metric: String(rare.length),
        metricLabel: 'ignored',
        target: { tab: 'features', section: prop },
        score: 55 + rare.length * 2,
      });
    }
    const liftRows = rows.filter((row) => row.lift != null && row.liftSignificant && row.users >= BETA_MIN_SAMPLE
      && (row.adoption ?? 0) >= 0.15 && (row.adoption ?? 0) <= BETA_UNIVERSAL_ADOPTION);
    const best = liftRows.filter((row) => row.lift >= per).sort((a, b) => b.lift - a.lift)[0];
    if (best) {
      add({
        id: `lift-${prop}-${best.key}`,
        tone: 'good',
        category: 'Features',
        title: `${labelFeature(section, best.key)} players go further`,
        detail: `Of runs still alive at group ${best.landmark}, the ones that had used it by then ended around ${slotLabel(best.reachWith, per)} vs ${slotLabel(best.reachWithout, per)}. Correlation, not proof, but it is pulling its weight.`,
        metric: `+${(best.lift / per).toFixed(1)}`,
        metricLabel: 'groups',
        target: { tab: 'features', section: prop, key: best.key },
        score: 25 + best.lift,
      });
    }
    const worst = liftRows.filter((row) => row.lift <= -per).sort((a, b) => a.lift - b.lift)[0];
    if (worst) {
      add({
        id: `trap-${prop}-${worst.key}`,
        tone: 'warn',
        category: 'Features',
        title: `${labelFeature(section, worst.key)} may be a trap`,
        detail: `Of runs still alive at group ${worst.landmark}, the ones that had used it by then ended around ${slotLabel(worst.reachWith, per)} vs ${slotLabel(worst.reachWithout, per)}. Struggling players may reach for it, or it costs more than it gives.`,
        metric: `${(worst.lift / per).toFixed(1)}`,
        metricLabel: 'groups',
        target: { tab: 'features', section: prop, key: worst.key },
        score: 45 - worst.lift,
      });
    }
  }

  const dominant = (features.towers || []).filter((row) => row.share != null && row.share >= BETA_DOMINANT_SHARE && row.total >= 20)[0];
  if (dominant) {
    add({
      id: `dominant-${dominant.key}`,
      tone: 'warn',
      category: 'Features',
      title: `${labelFeature('towersPlaced', dominant.key)} dominates`,
      detail: `${pctText(dominant.share)} of every tower placed. Either it is the best answer or the others are not pulling their weight.`,
      metric: pctText(dominant.share),
      metricLabel: 'of towers',
      target: { tab: 'features', section: 'towers', key: dominant.key },
      score: 50 + dominant.share * 30,
    });
  }
  const universal = (features.powerUps || []).filter((row) => row.eligible >= BETA_MIN_SAMPLE && (row.adoption ?? 0) >= BETA_UNIVERSAL_ADOPTION);
  if (universal.length) {
    add({
      id: 'universal-powerups',
      tone: 'info',
      category: 'Features',
      title: universal.length === 1
        ? `${labelFeature('powerUps', universal[0].key)} is a must-buy`
        : `${universal.length} power-ups are must-buys`,
      detail: `Bought in at least ${pctText(BETA_UNIVERSAL_ADOPTION)} of runs: ${listText(universal.map((row) => labelFeature('powerUps', row.key)))}. Fine if intended; a problem if it crowds out choices.`,
      metric: pctText(universal[0].adoption),
      metricLabel: 'bought it',
      target: { tab: 'features', section: 'powerUps' },
      score: 18,
    });
  }
  const fragile = (features.towers || [])
    .filter((row) => row.total >= 10 && row.lossRate != null && row.lossRate >= BETA_FRAGILE_LOSS_RATE)
    .sort((a, b) => b.lossRate - a.lossRate)[0];
  if (fragile) {
    add({
      id: `fragile-${fragile.key}`,
      tone: 'warn',
      category: 'Features',
      title: `${labelFeature('towersPlaced', fragile.key)} towers keep getting destroyed`,
      detail: `${fragile.lost} lost for ${fragile.total} placed. Check its health, or whether players put it too close to the fire.`,
      metric: pctText(fragile.lossRate),
      metricLabel: 'lost',
      target: { tab: 'features', section: 'towers', key: fragile.key },
      score: 40 + fragile.lossRate * 20,
    });
  }

  if (features.deathsWithLoadout >= BETA_MIN_SAMPLE) {
    const consumables = ['suppressionBombs', 'shields', 'emps', 'hexelixirs', 'treeJuice', 'timepiece'];
    const held = (features.unspent || [])
      .filter((row) => consumables.includes(row.key) && row.holding != null && row.holding >= 0.3)
      .sort((a, b) => b.holding - a.holding);
    if (held.length && held[0].holding >= BETA_HOARD_RATE) {
      add({
        id: 'hoarding',
        tone: 'warn',
        category: 'Economy',
        title: 'Players die holding items',
        detail: `Unused at death: ${listText(held.map((row) => `${labelFeature('unspent', row.key)} (${pctText(row.holding)})`), 4)}. They may not know when to use them.`,
        metric: pctText(held[0].holding),
        metricLabel: 'of deaths',
        target: { tab: 'features', section: 'economy' },
        score: 58 + held[0].holding * 20,
      });
    }
    const cash = (features.unspent || []).find((row) => row.key === 'currency');
    if (cash?.median != null && cash.median >= cheapTowerCost) {
      add({
        id: 'cash-at-death',
        tone: 'warn',
        category: 'Economy',
        title: 'Players die sitting on cash',
        detail: `Median unspent at death is $${Math.round(cash.median).toLocaleString()}, more than the cheapest tower. The shop may not be offering what they need when they need it.`,
        metric: `$${compactNumber(cash.median)}`,
        metricLabel: 'median',
        target: { tab: 'features', section: 'economy' },
        score: 48,
      });
    }
    const plans = (features.unspent || []).find((row) => row.key === 'upgradePlans');
    const hoardedAward = (features.accolades || [])
      .filter((row) => row.runs >= BETA_MIN_SAMPLE && row.adoption != null && row.adoption >= 0.4 && row.holding != null && row.holding >= BETA_HOARD_RATE && (row.redeemed == null || row.holding > row.redeemed))
      .sort((a, b) => b.holding - a.holding)[0];
    if (hoardedAward) {
      add({
        id: `accolade-held-${hoardedAward.key}`,
        tone: 'warn',
        category: 'Features',
        title: `${labelFeature('accolades', hoardedAward.key)} awards go unspent`,
        detail: `Earned in ${pctText(hoardedAward.adoption)} of runs, but ${pctText(hoardedAward.holding)} still had some left. Players may not be opening War Council Awards.`,
        metric: pctText(hoardedAward.holding),
        metricLabel: 'left over',
        target: { tab: 'features', section: 'accolades', key: hoardedAward.key },
        score: 46,
      });
    }
    if (plans?.median != null && plans.median >= 2) {
      add({
        id: 'plans-at-death',
        tone: 'warn',
        category: 'Economy',
        title: 'Upgrade plans go unspent',
        detail: `The median death still has ${Math.round(plans.median)} upgrade plans. Upgrading may be hard to find or not feel worth it.`,
        metric: String(Math.round(plans.median)),
        metricLabel: 'plans left',
        target: { tab: 'features', section: 'economy' },
        score: 44,
      });
    }
  }

  const killer = features.killers?.[0];
  if (killer && features.deathsWithEnd >= BETA_MIN_SAMPLE && killer.share >= 0.35) {
    add({
      id: 'killer-fire',
      tone: 'info',
      category: 'Difficulty',
      title: `${labelFeature('fire', killer.key)} is what's burning when runs die`,
      detail: `${pctText(killer.share)} of burning hexes at the moment of death. If it is not meant to be the run-ender, look at its spread or health.`,
      metric: pctText(killer.share),
      metricLabel: 'of fire',
      target: { tab: 'features', section: 'economy' },
      score: 22,
    });
  }
}

function addCompareInsights(add, report, compare, labelGroup) {
  const prev = compare.report;
  const deltaFurthest = report.medianFurthest != null && prev.medianFurthest != null
    ? report.medianFurthest - prev.medianFurthest
    : null;
  if (deltaFurthest != null && deltaFurthest !== 0 && report.n >= BETA_MIN_SAMPLE && prev.n >= BETA_MIN_SAMPLE) {
    add({
      id: 'compare-furthest',
      tone: deltaFurthest > 0 ? 'good' : 'warn',
      category: 'Versions',
      title: deltaFurthest > 0
        ? `Runs go further than v${compare.version}`
        : `Runs end sooner than v${compare.version}`,
      detail: `Median run end moved from ${prev.medianFurthestLabel} to ${report.medianFurthestLabel}.`,
      metric: `${deltaFurthest > 0 ? '+' : ''}${deltaFurthest}`,
      metricLabel: 'waves',
      score: 30,
    });
  }
  const moves = [];
  for (const group of report.groups) {
    const before = prev.groups.find((item) => item.group === group.group);
    if (!before || group.reached < BETA_MIN_SAMPLE || before.reached < BETA_MIN_SAMPLE) continue;
    if (group.deathPct == null || before.deathPct == null) continue;
    const delta = group.deathPct - before.deathPct;
    if (Math.abs(delta) >= 0.1) moves.push({ group: group.group, delta, before: before.deathPct, after: group.deathPct });
  }
  moves.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  for (const move of moves.slice(0, 3)) {
    add({
      id: `compare-group-${move.group}`,
      tone: move.delta < 0 ? 'good' : 'warn',
      category: 'Versions',
      title: `${labelGroup(move.group)} ${move.delta < 0 ? 'got easier' : 'got harder'} since v${compare.version}`,
      detail: `Deaths there went from ${pctText(move.before)} to ${pctText(move.after)}.`,
      metric: `${move.delta > 0 ? '+' : ''}${Math.round(move.delta * 100)}`,
      metricLabel: 'pts',
      target: { tab: 'waves', group: move.group },
      score: 28 + Math.abs(move.delta) * 50,
    });
  }
}

export function compactNumber(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
  return String(Math.round(n));
}

/* ------------------------------------------------------------------ */
/* Export                                                               */
/* ------------------------------------------------------------------ */

const CSV_COLUMNS = [
  ['runId', (run) => run.runId],
  ['endedAt', (run) => (run.endedAt ? new Date(run.endedAt).toISOString() : '')],
  ['player', (run) => run.playerName],
  ['playerId', (run) => run.playerId],
  ['version', (run) => run.gameVersion],
  ['difficulty', (run) => run.difficulty],
  ['mode', (run) => run.mode],
  ['outcome', (run) => run.outcome],
  ['finalGroup', (run) => run.finalWaveGroup],
  ['finalWave', (run) => run.finalWaveInGroup],
  ['wavesCompleted', (run) => run.wavesCompleted],
  ['stars', (run) => run.stars],
  ['perfectWaves', (run) => run.perfectWaves],
  ['score', (run) => run.score],
  ['durationMin', (run) => Math.round((Number(run.durationMs) || 0) / 6000) / 10],
  ['playerLevel', (run) => run.playerLevel],
  ['metaAtStart', (run) => run.metaAtStart],
  ['groveHp', (run) => run.groveHp],
  ['groveMaxHp', (run) => run.groveMaxHp],
  ['seed', (run) => run.seed],
  ['debug', (run) => (run.debugModeUsed ? 1 : 0)],
  ['resumed', (run) => (run.loadedAfterDeath ? 1 : 0)],
  ['unspentCurrency', (run) => run.analysis?.loadout?.unspent?.currency ?? ''],
  ['towersOnMap', (run) => run.analysis?.end?.towersOnMap ?? ''],
  ['country', (run) => run.geoCountry],
  ['browser', (run) => run.clientBrowser],
  ['os', (run) => run.clientOs],
  ['device', (run) => run.clientDevice],
];

export function runsToCsv(runs) {
  const escape = (value) => {
    const s = value == null ? '' : String(value);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [CSV_COLUMNS.map(([name]) => name).join(',')];
  for (const run of runs || []) {
    lines.push(CSV_COLUMNS.map(([, pick]) => escape(pick(run))).join(','));
  }
  return lines.join('\n');
}

/**
 * Markdown summary for pasting into a chat or a design doc.
 */
export function buildMarkdownReport({ report, features, insights, filters, feedback = [] }, options = {}) {
  const labelGroup = options.labelGroup || defaultGroupLabel;
  const labelFeature = options.labelFeature || ((section, key) => key);
  const per = report.wavesPerGroup || 5;
  const lines = [];
  lines.push('# Hexfire insights report');
  lines.push('');
  lines.push(`Filters: ${filters}`);
  lines.push('');
  lines.push(`- Runs: ${report.n} from ${report.uniquePlayers} players`);
  lines.push(`- Median run end: wave ${report.medianFurthestLabel}`);
  lines.push(`- Died ${pctText(report.deathPct)}, beat the campaign ${pctText(report.victoryPct)}, quit ${pctText(report.abandonPct)}`);
  if (report.medianDurationMs != null) lines.push(`- Median run length: ${Math.round(report.medianDurationMs / 60000)} min`);
  lines.push('');
  lines.push('## Findings');
  for (const item of insights) {
    const tag = { bad: 'PROBLEM', warn: 'WATCH', good: 'WORKING', info: 'NOTE' }[item.tone] || 'NOTE';
    lines.push(`- **${tag}** ${item.title}${item.metric ? ` (${item.metric}${item.metricLabel ? ` ${item.metricLabel}` : ''})` : ''}. ${item.detail}`);
  }
  lines.push('');
  lines.push('## By wave group');
  lines.push('| Group | Reached | Died | Death % | Quit % | All-Perfect % | Median grove dmg | Avg towers lost |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const group of report.groups) {
    lines.push(`| ${labelGroup(group.group)} | ${group.reached} | ${group.died} | ${pctText(group.deathPct)} | ${pctText(group.quitPct)} | ${pctText(group.perfectPct)} | ${group.medianGrove == null ? '—' : Math.round(group.medianGrove)} | ${group.avgTowersLost == null ? '—' : group.avgTowersLost.toFixed(1)} |`);
  }
  if (features?.runsWithUsage) {
    lines.push('');
    lines.push(`## Towers (${features.runsWithUsage} runs with usage data)`);
    lines.push('| Tower | Used in | Share of placements | Lost per placed | Reach with / without |');
    lines.push('|---|---|---|---|---|');
    for (const row of features.towers) {
      const reach = row.reachWith != null && row.reachWithout != null
        ? `${slotLabel(row.reachWith, per)} / ${slotLabel(row.reachWithout, per)}`
        : '—';
      lines.push(`| ${labelFeature('towersPlaced', row.key)} | ${pctText(row.adoption)} | ${pctText(row.share)} | ${pctText(row.lossRate)} | ${reach} |`);
    }
    lines.push('');
    lines.push('## Power-ups');
    for (const row of features.powerUps) {
      lines.push(`- ${labelFeature('powerUps', row.key)}: bought in ${pctText(row.adoption)} of eligible runs (${row.eligible}), ${row.total} total`);
    }
    if (features.accolades?.some((row) => row.runs)) {
      lines.push('');
      lines.push(`## War Council Awards (${features.accolades[0].runs} runs)`);
      for (const row of features.accolades) {
        lines.push(`- ${labelFeature('accolades', row.key)}: earned in ${pctText(row.adoption)} (avg ${row.avgEarned == null ? 0 : row.avgEarned.toFixed(1)}), redeemed in ${pctText(row.redeemed)} (avg spent ${row.avgSpent == null ? 0 : row.avgSpent.toFixed(1)}), left over in ${pctText(row.holding)}, streaks avg ${row.avgStreaks == null ? 0 : row.avgStreaks.toFixed(1)} per run (length ${row.avgStreak == null ? 0 : row.avgStreak.toFixed(1)}, avg best x${row.avgBest == null ? 0 : row.avgBest.toFixed(1)}, highest x${row.maxStreak == null ? 0 : row.maxStreak})`);
      }
    }
    if (features.unspent?.length) {
      lines.push('');
      lines.push(`## Unspent at death (${features.deathsWithLoadout} deaths)`);
      for (const row of features.unspent.filter((item) => item.holding)) {
        lines.push(`- ${labelFeature('unspent', row.key)}: ${pctText(row.holding)} of deaths still had some (median ${row.median == null ? 0 : Math.round(row.median)})`);
      }
    }
  }
  const open = feedback.filter((item) => item.status === 'open');
  if (open.length) {
    lines.push('');
    lines.push(`## Open feedback (${open.length})`);
    for (const item of open.slice(0, 15)) {
      const where = item.waveGroup ? ` at ${item.waveGroup}-${item.waveInGroup || 1}` : '';
      lines.push(`- [${item.kind}] v${item.gameVersion}${where}, ${item.playerName}: ${clip(item.message, 220)}`);
    }
  }
  return lines.join('\n');
}
