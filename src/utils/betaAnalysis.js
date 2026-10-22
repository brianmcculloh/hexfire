/**
 * Pure aggregations for the debug beta dashboard.
 * Thresholds match the "How to read this" copy in betaAnalysisUI.js.
 */

export const BETA_MIN_SAMPLE = 8;
export const BETA_WALL_DEATH_RATE = 0.25;
export const BETA_EASY_GROUP_PERFECT = 0.4;
export const BETA_EASY_WAVE_PERFECT = 0.55;
export const BETA_WAVE_DEATH_SPIKE = 0.2;
export const BETA_PLAYER_SKEW = 0.4;
export const BETA_NEW_PLAYER_META = 3;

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

function pct(part, whole) {
  if (!whole) return null;
  return part / whole;
}

function waveRows(run) {
  const rows = run?.analysis?.waves;
  return Array.isArray(rows) ? rows : [];
}

function reachedGroup(run, group) {
  return (Math.floor(Number(run?.finalWaveGroup)) || 1) >= group;
}

function diedInGroup(run, group) {
  return run?.outcome === 'game_over' && (Math.floor(Number(run.finalWaveGroup)) || 0) === group;
}

function clearedGroup(run, group, wavesPerGroup) {
  if ((Math.floor(Number(run?.waveGroupsCompleted)) || 0) >= group) return true;
  const rows = waveRows(run).filter((row) => Math.floor(Number(row?.g)) === group);
  return rows.length >= wavesPerGroup;
}

/**
 * @param {object[]} runs already filtered
 * @param {{ wavesPerGroup?: number }} [options]
 */
export function buildBalanceReport(runs, options = {}) {
  const wavesPerGroup = Math.max(1, Math.floor(Number(options.wavesPerGroup)) || 5);
  const list = Array.isArray(runs) ? runs : [];
  const n = list.length;

  const endSlots = list.map((run) => waveSlot(run.finalWaveGroup, run.finalWaveInGroup, wavesPerGroup));
  const deaths = list.filter((run) => run.outcome === 'game_over').length;
  const victories = list.filter((run) => run.campaignVictory || run.outcome === 'victory').length;
  const abandons = list.filter((run) => run.outcome === 'abandon').length;

  const byPlayer = new Map();
  for (const run of list) {
    const id = run.playerId || run.playerName || 'unknown';
    const bucket = byPlayer.get(id) || { id, name: run.playerName || 'Player', count: 0 };
    bucket.count += 1;
    if (run.playerName) bucket.name = run.playerName;
    byPlayer.set(id, bucket);
  }
  const playerRows = [...byPlayer.values()].sort((a, b) => b.count - a.count);
  const top = playerRows[0] || null;

  const newRuns = list.filter((run) => (Math.floor(Number(run.metaAtStart)) || 0) < BETA_NEW_PLAYER_META);
  const vetRuns = list.filter((run) => (Math.floor(Number(run.metaAtStart)) || 0) >= BETA_NEW_PLAYER_META);

  let maxGroup = 1;
  for (const run of list) {
    maxGroup = Math.max(maxGroup, Math.floor(Number(run.finalWaveGroup)) || 1);
    for (const row of waveRows(run)) {
      maxGroup = Math.max(maxGroup, Math.floor(Number(row?.g)) || 1);
    }
  }
  maxGroup = Math.min(maxGroup, 40);

  const groups = [];
  const waveCells = [];
  for (let g = 1; g <= maxGroup; g++) {
    const reached = list.filter((run) => reachedGroup(run, g));
    const died = list.filter((run) => diedInGroup(run, g));
    const cleared = list.filter((run) => clearedGroup(run, g, wavesPerGroup));
    const perfectGroups = cleared.filter((run) => groupIsFullyPerfect(run, g, wavesPerGroup));
    const groveValues = [];
    const towersLost = [];
    for (const run of reached) {
      const rows = waveRows(run).filter((row) => Math.floor(Number(row?.g)) === g);
      for (const row of rows) {
        if (Number.isFinite(Number(row.grove))) groveValues.push(Number(row.grove));
      }
      const lost = Math.floor(Number(run.analysis?.towersLostByGroup?.[g] ?? run.analysis?.towersLostByGroup?.[String(g)])) || 0;
      if (rows.length || lost) towersLost.push(lost);
    }
    groups.push({
      group: g,
      reached: reached.length,
      died: died.length,
      deathPct: pct(died.length, reached.length),
      cleared: cleared.length,
      perfectGroups: perfectGroups.length,
      perfectPct: pct(perfectGroups.length, cleared.length),
      medianGrove: median(groveValues),
      avgTowersLost: towersLost.length
        ? towersLost.reduce((sum, n) => sum + n, 0) / towersLost.length
        : null,
    });

    const maxWave = wavesPerGroup;
    for (let w = 1; w <= maxWave; w++) {
      const reachedWave = list.filter((run) => {
        const end = waveSlot(run.finalWaveGroup, run.finalWaveInGroup, wavesPerGroup);
        return end >= waveSlot(g, w, wavesPerGroup);
      });
      const diedWave = list.filter(
        (run) =>
          run.outcome === 'game_over' &&
          (Math.floor(Number(run.finalWaveGroup)) || 0) === g &&
          (Math.floor(Number(run.finalWaveInGroup)) || 0) === w,
      );
      const clearedRows = [];
      for (const run of list) {
        const row = waveRows(run).find(
          (item) => Math.floor(Number(item?.g)) === g && Math.floor(Number(item?.w)) === w,
        );
        if (row) clearedRows.push(row);
      }
      const rated = clearedRows.filter((row) => row.stars != null || row.perfect);
      const perfect = rated.filter((row) => row.perfect).length;
      waveCells.push({
        group: g,
        wave: w,
        reached: reachedWave.length,
        died: diedWave.length,
        deathPct: pct(diedWave.length, reachedWave.length),
        cleared: clearedRows.length,
        perfect,
        perfectPct: pct(perfect, rated.length),
        rated: rated.length,
        medianGrove: median(clearedRows.map((row) => Number(row.grove)).filter((n) => Number.isFinite(n))),
      });
    }
  }

  const callouts = buildCallouts(list, groups, waveCells, {
    n,
    top,
    newRuns,
    vetRuns,
    wavesPerGroup,
  });

  return {
    n,
    uniquePlayers: byPlayer.size,
    deaths,
    victories,
    abandons,
    deathPct: pct(deaths, n),
    victoryPct: pct(victories, n),
    abandonPct: pct(abandons, n),
    medianFurthest: median(endSlots),
    medianFurthestLabel: median(endSlots) == null ? '—' : slotLabel(median(endSlots), wavesPerGroup),
    medianWavesCleared: median(list.map((run) => Math.floor(Number(run.wavesCompleted)) || 0)),
    medianStars: median(list.map((run) => Math.floor(Number(run.stars)) || 0)),
    medianDurationMs: median(list.map((run) => Math.floor(Number(run.durationMs)) || 0)),
    medianScore: median(list.map((run) => Math.floor(Number(run.score)) || 0)),
    groups,
    waves: waveCells,
    callouts,
    topPlayer: top
      ? { name: top.name, count: top.count, share: n ? top.count / n : 0 }
      : null,
    experience: {
      newN: newRuns.length,
      vetN: vetRuns.length,
      newMedian: medianLabel(newRuns, wavesPerGroup),
      vetMedian: medianLabel(vetRuns, wavesPerGroup),
    },
  };
}

function medianLabel(runs, wavesPerGroup) {
  const slot = median(runs.map((run) => waveSlot(run.finalWaveGroup, run.finalWaveInGroup, wavesPerGroup)));
  return slot == null ? '—' : slotLabel(slot, wavesPerGroup);
}

function groupIsFullyPerfect(run, group, wavesPerGroup) {
  const rows = waveRows(run).filter((row) => Math.floor(Number(row?.g)) === group);
  if (rows.length < wavesPerGroup) return false;
  return rows.every((row) => row.perfect);
}

function buildCallouts(list, groups, waveCells, ctx) {
  const notes = [];
  if (ctx.n === 0) {
    notes.push({
      level: 'info',
      text: 'No runs in this slice yet. Deaths, victories, and quits upload when a run ends. Debug runs stay hidden until you include them.',
    });
    return notes;
  }
  if (ctx.n < BETA_MIN_SAMPLE) {
    notes.push({
      level: 'warn',
      text: `Only ${ctx.n} run${ctx.n === 1 ? '' : 's'} in this slice. Treat every pattern as a hint until you have at least ${BETA_MIN_SAMPLE} on the same version and difficulty.`,
    });
  }
  if (ctx.top && ctx.top.count / ctx.n >= BETA_PLAYER_SKEW && ctx.n >= 3) {
    const share = Math.round((ctx.top.count / ctx.n) * 100);
    notes.push({
      level: 'warn',
      text: `${ctx.top.name} played ${share}% of these runs. One person's habits can look like a balance problem. Check a few other players before you change numbers.`,
    });
  }

  const sampleOk = ctx.n >= BETA_MIN_SAMPLE;
  const wallGroups = new Set();
  const easyGroups = new Set();
  for (const group of groups) {
    if (!sampleOk || group.reached < BETA_MIN_SAMPLE) continue;
    if (group.deathPct != null && group.deathPct >= BETA_WALL_DEATH_RATE) {
      wallGroups.add(group.group);
      const peak = waveCells
        .filter((cell) => cell.group === group.group && cell.died > 0)
        .sort((a, b) => b.died - a.died)[0];
      const peakText = peak && group.died > 0 && peak.died / group.died >= 0.5
        ? ` Most of those deaths are on wave ${peak.group}-${peak.wave}.`
        : '';
      notes.push({
        level: 'wall',
        text: `Group ${group.group} is a wall: ${group.died} of ${group.reached} runs that reached it died there (${Math.round(group.deathPct * 100)}%).${peakText}`,
      });
    }
    if (group.cleared >= BETA_MIN_SAMPLE && group.perfectPct != null && group.perfectPct >= BETA_EASY_GROUP_PERFECT) {
      easyGroups.add(group.group);
      notes.push({
        level: 'easy',
        text: `Group ${group.group} may be too easy: ${group.perfectGroups} of ${group.cleared} clears were perfect on every wave (${Math.round(group.perfectPct * 100)}%).`,
      });
    }
  }
  const spikes = [];
  for (const cell of waveCells) {
    if (!sampleOk || cell.reached < BETA_MIN_SAMPLE) continue;
    if (
      !wallGroups.has(cell.group) &&
      cell.deathPct != null &&
      cell.deathPct >= BETA_WAVE_DEATH_SPIKE &&
      cell.died >= 3
    ) {
      spikes.push(cell);
    }
    if (
      !easyGroups.has(cell.group) &&
      cell.rated >= BETA_MIN_SAMPLE &&
      cell.perfectPct != null &&
      cell.perfectPct >= BETA_EASY_WAVE_PERFECT
    ) {
      notes.push({
        level: 'easy',
        text: `Wave ${cell.group}-${cell.wave} is often free: ${cell.perfect} of ${cell.rated} clears were Perfect (${Math.round(cell.perfectPct * 100)}%).`,
      });
    }
  }
  spikes.sort((a, b) => b.deathPct - a.deathPct);
  for (const cell of spikes.slice(0, 4)) {
    notes.push({
      level: 'wall',
      text: `Wave ${cell.group}-${cell.wave} is a spike: ${cell.died} of ${cell.reached} runs that got there died on that wave (${Math.round(cell.deathPct * 100)}%).`,
    });
  }

  if (ctx.newRuns.length >= 4 && ctx.vetRuns.length >= 4) {
    const newSlot = median(ctx.newRuns.map((run) => waveSlot(run.finalWaveGroup, run.finalWaveInGroup, ctx.wavesPerGroup)));
    const vetSlot = median(ctx.vetRuns.map((run) => waveSlot(run.finalWaveGroup, run.finalWaveInGroup, ctx.wavesPerGroup)));
    if (newSlot != null && vetSlot != null && vetSlot - newSlot >= ctx.wavesPerGroup * 2) {
      notes.push({
        level: 'info',
        text: `Newer players (meta under group ${BETA_NEW_PLAYER_META} at run start) tend to stop around ${slotLabel(newSlot, ctx.wavesPerGroup)}, while more experienced players reach ${slotLabel(vetSlot, ctx.wavesPerGroup)}. Look at the early groups before you nerf a late wall.`,
      });
    }
  }

  const earlyQuits = list.filter(
    (run) => run.outcome === 'abandon' && (Math.floor(Number(run.finalWaveGroup)) || 1) <= 2,
  ).length;
  if (sampleOk && earlyQuits / ctx.n >= 0.3) {
    notes.push({
      level: 'info',
      text: `${earlyQuits} runs quit in group 1 or 2 without a grove death. That often means confusion or boredom, not a difficulty spike.`,
    });
  }

  if (sampleOk && !notes.some((note) => note.level === 'wall' || note.level === 'easy')) {
    notes.push({
      level: 'info',
      text: 'No sharp walls or free perfects in this slice. Use the heatmap for smaller spikes, then open individual runs before you change a number.',
    });
  }
  return notes;
}

/**
 * @param {object[]} runs
 * @param {string[]} versions
 * @param {{ wavesPerGroup?: number }} [options]
 */
export function buildCompareReport(runs, versions, options = {}) {
  const list = Array.isArray(versions) ? versions : [];
  return list.map((version) => ({
    version,
    report: buildBalanceReport(
      (runs || []).filter((run) => run.gameVersion === version),
      options,
    ),
  }));
}
