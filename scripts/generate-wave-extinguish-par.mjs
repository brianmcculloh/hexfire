/**
 * Build CONFIG.WAVE_EXTINGUISH_PAR from a run-history firesByWave export.
 *
 * Usage:
 *   node scripts/generate-wave-extinguish-par.mjs path/to/fires-by-wave.json
 *
 * firesByWave: [{ wave, waveGroup?, waveInGroup?, fires }, ...]
 *
 * Method:
 * - 5-wave centered moving average on extinguished counts (smooths wave-to-wave noise)
 * - Baseline par = round(smooth × (1 - discount)), default discount 5%
 * - Timed campaign only through wave 145 (group 29-5). Group 30 is untimed survival (30-1);
 *   no Perfect extinguish par — table slots for group 30 are 0.
 * - {@link getWaveExtinguishPar} jagged-transforms this baseline at runtime (wave 5 anchors).
 */

import fs from 'node:fs';
import { buildJaggedWaveExtinguishPar } from '../src/waveExtinguishParJagged.js';

const WAVES_PER_GROUP = 5;
const GROUP_COUNT = 30;
const WAVE_COUNT = GROUP_COUNT * WAVES_PER_GROUP;
const FINAL_SURVIVAL_WAVE_GROUP = 30;
const FINAL_SURVIVAL_WAVE_IN_GROUP = 1;
const FINAL_SURVIVAL_WAVE_NUMBER =
  (FINAL_SURVIVAL_WAVE_GROUP - 1) * WAVES_PER_GROUP + FINAL_SURVIVAL_WAVE_IN_GROUP;
/** Last timed campaign wave (group 29-5 when survival is 30-1). */
const LAST_PAR_WAVE = FINAL_SURVIVAL_WAVE_NUMBER - 1;
const MA_WINDOW = 5;
const DISCOUNT = 0.05;

function centeredMovingAverage(values, window = MA_WINDOW) {
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let j = i - half; j <= i + half; j++) {
      if (j < 0 || j >= values.length) continue;
      const v = values[j];
      if (v == null || Number.isNaN(v)) continue;
      sum += v;
      count++;
    }
    return count ? sum / count : null;
  });
}

function buildPar(firesByWave) {
  const byWave = new Map();
  for (const row of firesByWave) {
    if (!row) continue;
    const wave = Math.max(1, Math.floor(Number(row.wave)) || 0);
    if (!wave) continue;
    const fires = Math.max(0, Math.floor(Number(row.fires)) || 0);
    byWave.set(wave, fires);
  }
  const lastWave = Math.max(0, ...byWave.keys());
  if (!lastWave) throw new Error('No wave data in input');

  const calibrateThrough = Math.min(lastWave, LAST_PAR_WAVE);
  const rawPlayed = [];
  for (let w = 1; w <= calibrateThrough; w++) rawPlayed.push(byWave.get(w) ?? 0);

  const smooth = centeredMovingAverage(rawPlayed, MA_WINDOW);
  const factor = 1 - DISCOUNT;
  const par = smooth.map((v) => Math.max(1, Math.round((v ?? 0) * factor)));

  while (par.length < WAVE_COUNT) {
    par.push(0);
  }

  return { par: par.slice(0, WAVE_COUNT), lastWave, calibrateThrough, byWave };
}

function formatConfigArray(par) {
  const lines = [];
  for (let g = 0; g < GROUP_COUNT; g++) {
    const chunk = par.slice(g * WAVES_PER_GROUP, g * WAVES_PER_GROUP + WAVES_PER_GROUP);
    lines.push(`    // Wave group ${g + 1}`);
    lines.push(`    ${chunk.join(', ')},`);
  }
  return lines.join('\n');
}

const inputPath = process.argv[2];
if (!inputPath) {
  console.error('Usage: node scripts/generate-wave-extinguish-par.mjs <fires-by-wave.json>');
  process.exit(1);
}

const firesByWave = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const { par, lastWave, calibrateThrough, byWave } = buildPar(firesByWave);

const playedTimed = [];
for (let w = 1; w <= calibrateThrough; w++) {
  if (byWave.has(w)) playedTimed.push(byWave.get(w));
}
const parTimed = par.slice(0, LAST_PAR_WAVE);
const jagged = buildJaggedWaveExtinguishPar(par);
const jaggedTimed = jagged.slice(0, LAST_PAR_WAVE);
const rawAvg = playedTimed.reduce((a, b) => a + b, 0) / playedTimed.length;
const parAvg = parTimed.reduce((a, b) => a + b, 0) / parTimed.length;
const jaggedAvg = jaggedTimed.reduce((a, b) => a + b, 0) / jaggedTimed.length;

console.log(
  `// run through wave ${lastWave}; baseline par on timed waves 1–${calibrateThrough}; baseline avg ${parAvg.toFixed(1)} vs run ${rawAvg.toFixed(1)} (${((parAvg / rawAvg) * 100).toFixed(1)}%); jagged avg ${jaggedAvg.toFixed(1)}`,
);
console.log('WAVE_EXTINGUISH_PAR: [');
console.log(formatConfigArray(par));
console.log('],');
console.log('');
console.log('// Effective par after getWaveExtinguishPar jagged transform (preview):');
for (let g = 0; g < GROUP_COUNT; g++) {
  const chunk = jagged.slice(g * WAVES_PER_GROUP, g * WAVES_PER_GROUP + WAVES_PER_GROUP);
  console.log(`// Wave group ${g + 1}: ${chunk.join(', ')}`);
}
