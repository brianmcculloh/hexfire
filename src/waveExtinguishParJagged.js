/**
 * Sawtooth extinguish par within each wave group: wave 5 anchors on the smooth baseline ×
 * {@link JAGGED_PAR_CEILING_MULTIPLIER}; waves 1–4 step up evenly from the unchanged wave-1 floor.
 * Each new group starts at the previous group's wave 2 (unchained ramp uses unscaled baseline).
 */

export const JAGGED_PAR_WAVES_PER_GROUP = 5;

/** Wave 1 of the first group: scale baseline wave 1 by (1 − this) before fitting the ramp. */
export const JAGGED_PAR_FIRST_WAVE_DROP = 0.14;

/** Scales each group's wave-5 par ceiling; wave-1 floors and group chaining use the unscaled ramp. */
export const JAGGED_PAR_CEILING_MULTIPLIER = 1.25;

/**
 * @param {number} w5
 * @param {number} w1
 * @param {number} wavesPerGroup
 * @returns {{ values: number[], w1: number, step: number }}
 */
function buildGroupRamp(w5, w1, wavesPerGroup) {
  const wpg = wavesPerGroup;
  let step = Math.max(1, Math.round((w5 - w1) / (wpg - 1)));
  let w1Fit = w5 - step * (wpg - 1);
  if (w1Fit < 1) {
    step = Math.max(1, Math.floor((w5 - 1) / (wpg - 1)));
    w1Fit = Math.max(1, w5 - step * (wpg - 1));
  }
  const values = [];
  for (let k = 0; k < wpg - 1; k++) values.push(Math.max(1, w1Fit + k * step));
  values.push(w5);
  return { values, w1: w1Fit, step };
}

/**
 * @param {number[]} baseTable - Smooth {@link CONFIG.WAVE_EXTINGUISH_PAR} baseline (one entry per wave).
 * @param {number} [wavesPerGroup]
 * @param {number} [ceilingMultiplier] - Wave-5 scale ({@link JAGGED_PAR_CEILING_MULTIPLIER}); 1 = legacy curve.
 * @param {Record<number, number>} [groupWave1Overrides] - 1-based wave group → forced effective wave-1 floor (below chain).
 * @returns {number[]}
 */
export function buildJaggedWaveExtinguishPar(
  baseTable,
  wavesPerGroup = JAGGED_PAR_WAVES_PER_GROUP,
  ceilingMultiplier = JAGGED_PAR_CEILING_MULTIPLIER,
  groupWave1Overrides = null,
) {
  const base = Array.isArray(baseTable) ? baseTable : [];
  const wpg = Math.max(1, Math.floor(Number(wavesPerGroup)) || JAGGED_PAR_WAVES_PER_GROUP);
  const ceilMult = Math.max(1, Number(ceilingMultiplier)) || 1;
  const out = [];
  let prev = null;
  const w1Overrides =
    groupWave1Overrides && typeof groupWave1Overrides === 'object' ? groupWave1Overrides : null;

  for (let i = 0; i < base.length; i += wpg) {
    const chunk = base.slice(i, i + wpg);
    while (chunk.length < wpg) chunk.push(0);
    const groupNumber = Math.floor(i / wpg) + 1;

    const w5 = Math.max(0, Math.floor(Number(chunk[wpg - 1]) || 0));
    if (w5 <= 0) {
      for (let k = 0; k < wpg; k++) out.push(0);
      prev = null;
      continue;
    }

    const rawW1 = Math.max(0, Math.floor(Number(chunk[0]) || 0));
    const baselineW1 = Math.round(rawW1 * (1 - JAGGED_PAR_FIRST_WAVE_DROP));
    const maxW1 = Math.max(1, w5 - (wpg - 1));

    let w1Target;
    if (!prev) {
      w1Target = baselineW1;
    } else {
      const chainW1 = prev.w1 + prev.step;
      if (chainW1 <= maxW1) {
        w1Target = chainW1;
      } else {
        w1Target = Math.min(baselineW1, prev.w5 - 1);
      }
    }
    const forcedW1 = w1Overrides ? Math.floor(Number(w1Overrides[groupNumber]) || 0) : 0;
    if (forcedW1 > 0) w1Target = forcedW1;
    w1Target = Math.max(1, Math.min(w1Target, maxW1));

    const ramp = buildGroupRamp(w5, w1Target, wpg);
    if (ceilMult <= 1) {
      for (const v of ramp.values) out.push(v);
    } else {
      const w5Ceiling = Math.round(w5 * ceilMult);
      const step = Math.max(1, Math.round((w5Ceiling - ramp.w1) / (wpg - 1)));
      for (let k = 0; k < wpg - 1; k++) out.push(Math.max(1, ramp.w1 + k * step));
      out.push(w5Ceiling);
    }
    prev = { w1: ramp.w1, w5, step: ramp.step };
  }

  return out;
}
