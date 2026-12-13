// Renderer - Handles all canvas drawing operations

import { CONFIG, formatWaterDamageRate, getFireTypeConfig, getFireTypeDisplayColor, getFireTypeStrengthRank, BLACKFYRE_DISPLAY_COLOR_PERIOD_MS, getShieldColorRgba, getHealthBarFillColor, getTowerRange, getSpreadTowerRange, getSuppressionBombImpactZone, getRainRange, getPowerUpGraphicFilename, getArtifactById, getBomberMinDistance, getBomberImpactZone, getBossPatternForWaveGroup, getBossPatternForSpeech, getHeroPatternForWaveGroup, getWaterTankTypeConfig, getWaterTankExplosionHexes, getWaterTankMapSpriteSize, getArtifactMapSpriteSize, getBurningVaultMapSpriteSize, getBurningContainerMapSpriteSize, getMapCollectibleSpriteBaseSize, isWaterTankSpriteFilename, isArtifactSpriteFilename, getCampaignEndWaveGroup, getGroveIncarnateHeroSpriteGroup, getGroveIncarnateHeroPatternGroup, isGroveIncarnateHeroPatternGroup, getBackgroundWaveGroupIndex, getSentinelTurretSizeMultiplier, getPerimeterTurretSizeMultiplier, getPerimeterTurretOffsetPx, getChargeTurretHeightMultiplier, getChargeTurretOffsetPx, clampPerimeterRing, getChargeImpactZone, clampChargeTargetDistance, normalizeChargeMode, clampSuppressionBombLevel, getShieldItemSpriteFilename, clampShieldLevel, getTowerBaseHealth, getVortexLevelConfig, getPowerUpMultiplier, getHeroPowerFireDamageResistanceMultiplier, getTowerReachedSuperchargeLevelAttrs, getTowerSuperchargeRangeBonus, canTowerBeUpgraded, getTowerSpriteUpgradeLevel, isFinalSurvivalBossWaveGroup, isTowerHeroBlessedVisually, isItemHeroBlessedVisually, getHeroBlessingVisualTargets, areHeroBlessingVisualsEnabled, isPreWavePlacementIdle } from '../config.js';
import { getTowerRangeHexBonusForGameState, isHealthBarDamageSimActive } from './tempPowerUpClock.js';
import { drawTempPowerUpBorderGlow, prepareTempPowerUpBorderGlow } from './powerUpBorderGlow.js';
import { getPerimeterModeModalTowerId, getPerimeterModePreviewRing } from './perimeterModeUI.js';
import { getChargeModeModalTowerId, getChargeModePreviewDistance, getChargeModePreviewImpactMode } from './chargeModeUI.js';
import { assetUrl, assetCacheKey } from './assetUrl.js';
import { drawTreasureShimmerAura as paintTreasureShimmerAura } from './treasureShimmerAura.js';
import {
  drawHeroBlessingVisuals,
  drawSpriteWithHeroBlessingHolo,
  heroBlessingPhaseFromSeed,
  purgeMapHoloBlitCache,
} from './heroBlessingVisual.js';
import { lockSpeechBubbleWidth } from './textEffects.js';
import { createSpeechBubble, placeSpeechBubble, revealSpeechBubble, dismissSpeechBubble, SPEECH_BUBBLE_OUT_MS } from './speechBubble.js';
import { noteBestiarySpeech } from './bestiaryUnlocks.js';
import { drawComboFloatNotification } from './comboFloatFx.js';
import { createBossAbilityFloatElement, getBossAbilityFontSize, ABILITY_TITLE_DURATION } from './bossAbilityFloatFx.js';
import { axialToPixel, pixelToAxial, getHexVertices, getDirectionAngle, getDirectionAngle12, getHexInDirection, getHexLineFromAngle, getSpreadTowerTargets, getSpreadTowerSprayEndpoints, getNeighbors, getHexesInRadius, getHexesInRing, isInBounds, parseHexKey, hexDistance, axialRound } from './hexMath.js';
import { getAutoShieldTossQueue, getShieldTossSpriteFilename } from './autoShieldToss.js';
import { GlSpriteLayer } from './glSpriteLayer.js';
import { ImpactFx } from './impactFx.js';
import { MapAmbientFx } from './mapAmbientFx.js';
import { paintAshFireballSigils, paintAshFireballSigilGround, clearAshFireballSigils, ashFireballSigilsActive } from './ashFireballSigil.js';
import { paintBossSigils, paintBossSigilGround, clearBossSigils, bossSigilsActive } from './bossSigils.js';
import {
  buildMapBoardGeometry,
  drawIslandShadow,
  drawTerrainPatches,
  drawCutStoneBevel,
  drawRecessedRegion,
  strokeGlowRim,
  groveRimColor,
  drawPathCurrents,
  drawGroveAura,
  drawCloudShadows,
  drawGroveBreath,
  drawDigSiteDust,
  drawDungeonIris,
  readMapPolishMotion,
} from './mapBoardPolish.js';
import { drawSpawnerAltarBase, drawSpawnerAltarFront } from './spawnerAltar.js';
import { drawSampleDig } from './sampleDigFx.js';
import { drawBlessingCrown, drawBlessingGround, prewarmBlessingFx } from './blessingFx.js';
import { drawVortexCollapse, drawVortexOver, drawVortexUnder, prewarmVortexFx, vortexPalette } from './vortexFx.js';
import { drawTowerGround, silhouetteOf, drawSpriteSheen, sheenPhase, recoilAt, drawMuzzleSplash, towerTypeRgb, prewarmTowerFx } from './towerFx.js';
import { drawWaterStream, drawWaterOrb, orbSprite, beadSprite, rainStreakSprite, ringSprite, splatSprite, glowSprite as waterGlowSprite, shadowSprite as waterShadowSprite, prewarmWaterFx } from './waterFx.js';
import { cssToRgb, drawSampleAnger, drawSampleCollect, drawSampleStrikes } from './sampleAngerFx.js';
import {
  drawEmpBlast,
  drawEmpCharge,
  drawEmpCountdownBadge,
  drawEmpHopArcs,
  drawEmpRingHexes,
  drawHexelixirBrew,
  drawHexelixirBurst,
  drawHexelixirTowerRenewal,
  drawHexelixirVineLeaf,
  drawHexelixirVineTip,
  hexelixirVineArrival,
  hexelixirVineGrowth,
} from './consumableFx.js';

function getSpawnerDrawColor(hex) {
  if (hex.fireSpawnerType === CONFIG.FIRE_TYPE_BLACKFYRE) {
    return getFireTypeDisplayColor(hex.fireSpawnerType);
  }
  return hex.fireSpawnerColor || CONFIG.COLOR_FIRE_CINDER;
}

/** Particle density / violence scale by spawner fire type (cinder = 1). */
const SPAWNER_FX_RANK = {
  [CONFIG.FIRE_TYPE_CINDER]: 0,
  [CONFIG.FIRE_TYPE_FLAME]: 1,
  [CONFIG.FIRE_TYPE_BLAZE]: 2,
  [CONFIG.FIRE_TYPE_FIRESTORM]: 3,
  [CONFIG.FIRE_TYPE_INFERNO]: 4,
  [CONFIG.FIRE_TYPE_CATACLYSM]: 5,
  [CONFIG.FIRE_TYPE_BLACKFYRE]: 6,
};

function spawnerFxIntensity(spawnerType) {
  return 1 + (SPAWNER_FX_RANK[spawnerType] ?? 0) * 0.14;
}

/** Ancient Grove map HP bar corner radius; tower map bars use one pixel less. */
const GROVE_MAP_HEALTH_BAR_CORNER_RADIUS = 3;
const TOWER_MAP_STATUS_BAR_CORNER_RADIUS = GROVE_MAP_HEALTH_BAR_CORNER_RADIUS - 1;

/** Bomber projectile + explosion palette: scale chroma to this fraction of boosted color (lower = closer to white). */
const BOMBER_WATER_CHROMA_SCALE = 0.28;
/** After desaturation, lerp RGB toward white for luminance without adding much hue. */
const BOMBER_WATER_BRIGHTNESS_LIFT = 0.26;

/** Crate shock bolts: yellow lightsaber. Core stays white with a faint warm tint. */
const CRATE_ZAP_RIBBON = 'rgba(245, 200, 40, 0.16)';
const CRATE_ZAP_GLOW = 'rgba(230, 185, 28, 0.28)';
const CRATE_ZAP_MID = 'rgba(255, 215, 70, 0.78)';
const CRATE_ZAP_HOT = 'rgba(255, 236, 150, 1)';
const CRATE_ZAP_CORE = 'rgba(255, 252, 236, 1)';
const CRATE_ZAP_FORK = 'rgba(245, 220, 110, 0.85)';

/** Chest shock bolts: same lightsaber, glow shifted to teal-green. Core is barely mint. */
const CHEST_ZAP_RIBBON = 'rgba(32, 210, 145, 0.16)';
const CHEST_ZAP_GLOW = 'rgba(24, 190, 125, 0.28)';
const CHEST_ZAP_MID = 'rgba(70, 220, 165, 0.78)';
const CHEST_ZAP_HOT = 'rgba(155, 240, 205, 1)';
const CHEST_ZAP_CORE = 'rgba(244, 255, 250, 1)';
const CHEST_ZAP_FORK = 'rgba(150, 230, 195, 0.85)';

/** Burning-vault shock bolts: the former crate pink. Core stays white with a faint pink tint. */
const BURNING_VAULT_ZAP_RIBBON = 'rgba(255, 36, 92, 0.16)';
const BURNING_VAULT_ZAP_GLOW = 'rgba(255, 28, 78, 0.28)';
const BURNING_VAULT_ZAP_MID = 'rgba(255, 70, 140, 0.78)';
const BURNING_VAULT_ZAP_HOT = 'rgba(255, 118, 186, 1)';
const BURNING_VAULT_ZAP_CORE = 'rgba(255, 244, 250, 1)';
const BURNING_VAULT_ZAP_FORK = 'rgba(255, 160, 210, 0.85)';

/** Hexalon ignition arcs: orange-gold electric, independent of burning-container beams. */
const VAULT_ZAP_RIBBON = 'rgba(230, 120, 55, 0.16)';
const VAULT_ZAP_GLOW = 'rgba(220, 130, 45, 0.28)';
const VAULT_ZAP_MID = 'rgba(235, 175, 75, 0.78)';
const VAULT_ZAP_HOT = 'rgba(245, 200, 120, 1)';
const VAULT_ZAP_CORE = 'rgba(255, 250, 235, 1)';
const VAULT_ZAP_FORK = 'rgba(220, 215, 100, 0.85)';

/** Evenly spaced so five thin heal-vine cords weave and still meet at both ends. */
const VINE_CORD_PHASE = [0, 1.2566370614, 2.5132741229, 3.7699111843, 5.0265482457];
const VINE_CORD_WIDTH = [3.55, 4.45, 3.35, 4.05, 3.65];
const VINE_CORD_ALPHA = [0.51, 0.65, 0.47, 0.6, 0.53];
const VINE_CORD_COLOR = [
  'rgba(168, 255, 64, 0.85)',
  'rgba(240, 255, 130, 0.9)',
  'rgba(154, 255, 78, 0.82)',
  'rgba(255, 236, 110, 0.88)',
  'rgba(198, 255, 72, 0.84)',
];
/**
 * Sparkle positions along a heal vine (0 = sixagon, 1 = tower).
 * Clustered at both ends, with a few along the middle. Fixed so the
 * aura does not allocate or reshuffle each frame.
 */
const VINE_SPARK_T = new Float32Array([
  0.03, 0.08, 0.16, 0.42, 0.58, 0.84, 0.92, 0.97,
]);

function burningZapKind(kind) {
  return kind === 'crate' || kind === 'chest' ? kind : 'vault';
}

function parseMinimapHslCss(css) {
  const m = String(css).trim().match(
    /^hsla?\(\s*([\d.]+)(?:deg)?\s*[,/\s]\s*([\d.]+)%\s*[,/\s]\s*([\d.]+)%/i
  );
  if (!m) return { h: 0, s: 0, l: 50 };
  return { h: Number(m[1]), s: Number(m[2]), l: Number(m[3]) };
}

function formatMinimapHsl(h, s, l) {
  return `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

function lerpMinimapHslColor(fromCss, toCss, t) {
  const a = parseMinimapHslCss(fromCss);
  const b = parseMinimapHslCss(toCss);
  const u = Math.max(0, Math.min(1, t));
  let dh = b.h - a.h;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  return formatMinimapHsl(
    a.h + dh * u,
    a.s + (b.s - a.s) * u,
    a.l + (b.l - a.l) * u
  );
}

/** Triangle wave 0↔1 between base HSL and white (`changesPerSec` = endpoint crossings per second). */
function getMinimapWhitePulseColor(baseColor, timeMs, changesPerSec) {
  const cps = Math.max(1, Number(changesPerSec) || 4);
  const periodMs = 2000 / cps;
  const phase = periodMs > 0 ? (timeMs % periodMs) / periodMs : 0;
  const blend = phase < 0.5 ? phase * 2 : 2 - phase * 2;
  return lerpMinimapHslColor(baseColor, 'hsl(0, 0%, 100%)', blend);
}

/** Vault bolts are the thickest. Chests stay in the middle, crates the thinnest. Opacity is unchanged. */
function burningZapBeamScale(kind) {
  const cfg = kind === 'crate'
    ? CONFIG.BURNING_CRATE
    : kind === 'chest'
      ? CONFIG.BURNING_CHEST
      : CONFIG.BURNING_VAULT;
  const scale = Number(cfg?.zapBeamScale);
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

/** Mix ints into a stable seed for tesla jitter (FNV-ish, no allocations). */
function zapMix(a, b = 0, c = 0) {
  let h = 2166136261 >>> 0;
  h = Math.imul(h ^ (a >>> 0), 16777619) >>> 0;
  h = Math.imul(h ^ (b >>> 0), 16777619) >>> 0;
  h = Math.imul(h ^ (c >>> 0), 16777619) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

/** Mulberry32 — tiny deterministic RNG for bolt displacement. */
function zapMulberry(seed) {
  let a = seed >>> 0;
  return function zapRand() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const BOMBER_WATER_CORE_BRIGHTNESS_LIFT = 0.4;

/** Burning hexes with a tower or map pickup get a late-pass draining fire border (see drawBurningOccupiedHexBorders). */
function hexQualifiesForDrainingFireBorder(hex) {
  if (!hex?.isBurning) return false;
  return !!(
    hex.hasTower ||
    hex.hasSuppressionBomb ||
    hex.hasEmp ||
    hex.hasHexelixir ||
    hex.hasWaterTank ||
    hex.hasTempPowerUpItem ||
    hex.hasHexalonSample ||
    hex.hasMysteryItem ||
    hex.hasCurrencyItem ||
    hex.hasArtifactItem ||
    hex.hasDigSite ||
    hex.hasBurningVault
  );
}

// Flat-top hex unit offsets (same as hexMath) — used by organic fire path without allocations.
const _FIRE_HEX_COS = new Float32Array(6);
const _FIRE_HEX_SIN = new Float32Array(6);
for (let i = 0; i < 6; i++) {
  const a = (Math.PI / 180) * (60 * i - 30);
  _FIRE_HEX_COS[i] = Math.cos(a);
  _FIRE_HEX_SIN[i] = Math.sin(a);
}
// Same trig as hexMath.getHexVertices, for batched outlines without per-hex arrays.
const _HEX_OUTLINE_COS = new Float64Array(6);
const _HEX_OUTLINE_SIN = new Float64Array(6);
for (let i = 0; i < 6; i++) {
  const a = (Math.PI / 180) * (60 * i - 30);
  _HEX_OUTLINE_COS[i] = Math.cos(a);
  _HEX_OUTLINE_SIN[i] = Math.sin(a);
}
/** Line segments per curved fire-hex edge when the outline is flattened for JS clipping. */
const FIRE_HEX_FLATTEN_SEGS = 6;

// Draining-fire top edge, in hex-radius units. Amplitude is tallest at the center
// and falls off toward the sides. Each tongue has two fast clocks plus a slow gust
// so the licks don't share a beat. Forked tongues can split into a second tip.
// Centers stay inside a pointy-top hex (±0.866) with a gap between neighbors.
const _LICK_X = new Float32Array([-0.68, -0.36, 0.02, 0.38, 0.66]);
const _LICK_W = new Float32Array([0.072, 0.105, 0.125, 0.10, 0.07]);
const _LICK_AMP = new Float32Array([0.12, 0.32, 0.72, 0.28, 0.11]);
const _LICK_FLOOR = new Float32Array([0.06, 0.12, 0.30, 0.11, 0.05]);
const _LICK_LEAN = new Float32Array([0.75, 0.9, 0.35, -0.8, -0.55]);
const _LICK_SPD = new Float32Array([0.71, 1.27, 0.93, 1.63, 0.84]);
const _LICK_SPD2 = new Float32Array([1.91, 0.67, 2.23, 1.14, 1.77]);
const _LICK_GUST = new Float32Array([0.19, 0.37, 0.15, 0.29, 0.23]);
const _LICK_PH = new Float32Array([0.6, 2.4, 4.7, 1.3, 3.5]);
const _LICK_FORK = new Uint8Array([0, 1, 1, 1, 0]);

// Per-type full-fire look, cinder (0) → blackfyre (6), as multipliers on the base
// motion / core / rim. Edge mix lifts the hex outline toward white so higher tiers
// read at a glance; blackfyre gets a dim core and the brightest edge on its dark body.
const _FIRE_TIER_SPEED = [0.8, 0.88, 0.96, 1.04, 1.12, 1.2, 1.26];
const _FIRE_TIER_WARBLE = [0.7, 0.82, 0.95, 1.08, 1.22, 1.36, 1.5];
const _FIRE_TIER_LICK = [0.85, 0.9, 0.96, 1.02, 1.08, 1.14, 1.2];
const _FIRE_TIER_CORE_SCALE = [0.8, 0.86, 0.92, 0.97, 1, 1, 0.9];
const _FIRE_TIER_CORE_ALPHA = [0.85, 0.9, 0.95, 1, 1, 1, 0.5];
const _FIRE_TIER_EDGE_MIX = [0, 0.06, 0.12, 0.2, 0.28, 0.36, 0.55];
const _FIRE_TIER_RIM = [0.8, 0.88, 0.95, 1.05, 1.12, 1.2, 1.3];
const _FIRE_LOOK_NEUTRAL = Object.freeze({ speed: 1, warble: 1, lick: 1, coreScale: 1, coreAlpha: 1, edgeMix: 0, rim: 1 });
// Blackfyre's display color is quantized to this many steps per cycle so the color-keyed
// caches (opacity strings, hot-core sprites, rim colors) see a bounded set of strings.
const FIRE_BLACKFYRE_COLOR_STEPS = 48;

// Fire interior styles (CONFIG.FIRE_VISUAL_STYLE). Masks are white-with-alpha, baked once,
// then tinted per fire color and drawn as pattern fills through the hex path — no per-frame
// allocations, and nothing paints outside the hex.
const _TONGUE_X = [0.27, 0.5, 0.73];
const _TONGUE_W = [0.34, 0.42, 0.32];
const _TONGUE_H = [0.6, 0.92, 0.68];
const _TONGUE_LEAN = [-0.04, 0.03, 0.05];

/**
 * Extra fire interior styles keyed by CONFIG.FIRE_VISUAL_STYLE name, registered by optional
 * modules (see fireStylesDev.js). Each value: (renderer, x, y, radius, animationKey, color,
 * opacity, hotCoreAlphaMult) => void, filling through the current path. Unknown → classic.
 * Optional properties on the function: `vortexFills` (also used for vortex hex fills) and
 * `groundGlow(renderer, x, y, radius, color, strength, phase)` (see _drawFireGroundGlow).
 */
export const FIRE_STYLE_EXTRAS = {};

/** Axial neighbor offsets, for the ground-glow exposure count. */
const _GLOW_NEIGHBOR_DQ = [1, 1, 0, -1, -1, 0];
const _GLOW_NEIGHBOR_DR = [0, -1, -1, 0, 1, 1];

/** Three flame tongues on a shared bed; the inner (white-hot) set is narrower and shorter. */
function _bakeFireTongueMask(c, inner) {
  const S = 128;
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const k = inner ? 0.55 : 1;
  const B = S - 2;
  const grad = g.createLinearGradient(0, B, 0, 0);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(inner ? 0.45 : 0.6, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0.2)');
  g.fillStyle = grad;
  g.shadowColor = '#fff';
  g.shadowBlur = inner ? 6 : 10;
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const cx = S * _TONGUE_X[i];
    const w = S * _TONGUE_W[i] * (inner ? 0.62 : 1);
    const h = S * _TONGUE_H[i] * k;
    const lean = S * _TONGUE_LEAN[i];
    g.moveTo(cx - w * 0.5, B);
    g.bezierCurveTo(cx - w * 0.55, B - h * 0.45, cx - w * 0.12 + lean * 0.5, B - h * 0.72, cx + lean, B - h);
    g.bezierCurveTo(cx + w * 0.18 + lean * 0.5, B - h * 0.66, cx + w * 0.55, B - h * 0.42, cx + w * 0.5, B);
    g.closePath();
  }
  const bedH = S * (inner ? 0.12 : 0.24);
  const bedInset = S * (inner ? 0.24 : 0.08);
  g.rect(bedInset, B - bedH, S - bedInset * 2, bedH);
  g.fill();
}

// Status-rim palettes (burning vs extinguishing). Baked once — the rim never
// allocates a color string or gradient while it spins.
const _FIRE_STATUS_RGB = [
  [255, 18, 28],
  [255, 0, 128],
  [255, 40, 190],
  [230, 0, 64],
  [255, 0, 86],
  [255, 48, 16],
  [255, 16, 214],
  [255, 72, 150],
];
const _WATER_STATUS_RGB = [
  [0, 190, 255],
  [0, 230, 255],
  [196, 240, 255],
  [232, 250, 255],
  [0, 210, 226],
  [0, 206, 255],
  [48, 228, 255],
  [214, 244, 255],
];

function _bakeStatusPalette(rgb, alpha) {
  const out = new Array(rgb.length);
  for (let i = 0; i < rgb.length; i++) {
    const c = rgb[i];
    out[i] = `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
  }
  return out;
}

/** Channel 0–255 → glow-sprite quantization step 0–16 (16-unit steps). */
function _fxGlowQuantStep(c) {
  const s = Math.round(Number(c) / 16);
  return s < 0 ? 0 : s > 16 ? 16 : s;
}

/**
 * Make room in a sprite cache by dropping its oldest entry. Clearing the whole cache
 * instead forces every live hue to rebake (and re-upload to the GPU) on the next frame.
 * @param {Map<any, any>} cache
 * @param {number} max
 */
function _evictOldestSprite(cache, max) {
  while (cache.size >= max) {
    const oldest = cache.keys().next();
    if (oldest.done) return;
    cache.delete(oldest.value);
  }
}

/** Samples around one lap of a status rim. Baked once so the swirl never builds strings. */
const STATUS_RIM_STOPS = 96;
/** Line samples along each edge half. Short enough that neighboring hues melt together. */
const STATUS_RIM_STEPS = 4;

function _bakeStatusRing(rgb, alpha) {
  const n = rgb.length;
  const out = new Array(STATUS_RIM_STOPS);
  for (let i = 0; i < STATUS_RIM_STOPS; i++) {
    const u = (i / STATUS_RIM_STOPS) * n;
    const i0 = Math.floor(u) % n;
    const i1 = (i0 + 1) % n;
    let f = u - Math.floor(u);
    // Smoothstep so the hue eases through each stop instead of kinking.
    f = f * f * (3 - 2 * f);
    const a = rgb[i0];
    const b = rgb[i1];
    const r = Math.round(a[0] + (b[0] - a[0]) * f);
    const g = Math.round(a[1] + (b[1] - a[1]) * f);
    const bl = Math.round(a[2] + (b[2] - a[2]) * f);
    out[i] = `rgba(${r},${g},${bl},${alpha})`;
  }
  return out;
}

const FIRE_STATUS_SOFT = _bakeStatusPalette(_FIRE_STATUS_RGB, 0.16);
const WATER_STATUS_SOFT = _bakeStatusPalette(_WATER_STATUS_RGB, 0.16);
const FIRE_STATUS_BODY = _bakeStatusRing(_FIRE_STATUS_RGB, 0.7);
const FIRE_STATUS_CORE = _bakeStatusRing(_FIRE_STATUS_RGB, 0.88);
const WATER_STATUS_BODY = _bakeStatusRing(_WATER_STATUS_RGB, 0.68);
const WATER_STATUS_CORE = _bakeStatusRing(_WATER_STATUS_RGB, 0.9);
const FIRE_STATUS_GLEAM = 'rgba(255, 64, 196, 0.78)';
const WATER_STATUS_GLEAM = 'rgba(214, 248, 255, 0.86)';
/** Share of each hex edge given to the corner fillet so the rim doesn't kink. */
const STATUS_RIM_CORNER = 0.22;
/**
 * Edge i (vertex i → i+1) faces this {@link getNeighbors} index.
 * Pointy-top, vertex 0 at -30°: E, SE, SW, W, NW, NE.
 */
const STATUS_EDGE_TO_NEIGHBOR = [0, 5, 4, 3, 2, 1];

/** Ballistic point along a burning-vault water throw. `u` is 0 at the vault and 1 at the hex. */
function vaultThrowPoint(u, fromX, fromY, dx, dy, dist, spin) {
  const eased = 1 - Math.pow(1 - u, 1.7);
  const arc = Math.sin(Math.PI * u) * Math.max(20, Math.min(92, 14 + dist * 0.36));
  return {
    x: fromX + dx * eased,
    y: fromY + dy * eased - arc,
    scale: 0.62 + 0.38 * u,
    rotation: spin * u * 2.4,
  };
}

/**
 * Coverage colors, weakest to strongest. No green: aqua, blue, purple, magenta, red, red-orange.
 * The legend draws these in an even line. The map eases through them with WATER_RADAR_CURVE.
 */
const WATER_RADAR_STOPS = [
  { t: 0, r: 56, g: 214, b: 204 },
  { t: 0.2, r: 48, g: 104, b: 255 },
  { t: 0.4, r: 140, g: 56, b: 255 },
  { t: 0.6, r: 232, g: 40, b: 188 },
  { t: 0.8, r: 230, g: 42, b: 54 },
  { t: 1, r: 255, g: 78, b: 46 },
];
/**
 * Coverage fraction is eased before it picks a stop. An exponent below 1
 * climbs the scale quickly, then flattens so the strongest hexes sit close together.
 */
const WATER_RADAR_CURVE = 0.5;

/** Screen-space blur that melts hex edges into a continuous precip field. */
const WATER_RADAR_BLUR_PX = 12;
/** Veil strength when the blurred field is drawn over the map (85% of the original 0.9). */
const WATER_RADAR_VEIL = 0.765;
/** HP/s label size vs on-screen hex overlay radius (CSS px; DOM layer). */
const WATER_RADAR_LABEL_HEX_RADIUS_FACTOR = 0.294;
const WATER_RADAR_LABEL_FONT_MIN_PX = 10.1;
/** Outline + canvas shadow on HP/s labels (1 = prior look; lower = subtler). */
const WATER_RADAR_LABEL_HALO_STRENGTH = 0.2;

/**
 * @param {number} t 0 at the weakest covered hex, 1 at the strongest
 * @param {boolean} [curve=false] Ease t before picking a stop. Legend stays linear.
 * @returns {{ r: number, g: number, b: number }}
 */
function waterRadarRgb(t, curve = false) {
  const linear = Math.max(0, Math.min(1, t));
  const u = curve ? Math.pow(linear, WATER_RADAR_CURVE) : linear;
  let i = 1;
  const last = WATER_RADAR_STOPS.length - 1;
  while (i < last && WATER_RADAR_STOPS[i].t < u) i++;
  const a = WATER_RADAR_STOPS[i - 1];
  const b = WATER_RADAR_STOPS[i];
  const span = b.t - a.t || 1;
  const f = Math.max(0, Math.min(1, (u - a.t) / span));
  return {
    r: Math.round(a.r + (b.r - a.r) * f),
    g: Math.round(a.g + (b.g - a.g) * f),
    b: Math.round(a.b + (b.b - a.b) * f),
  };
}

/**
 * Even legend color. `t` is 0 at the weakest coverage and 1 at the strongest.
 * Map fills use the same stops, eased, so this bar is not a match for the hexes.
 * No power is drawn as nothing (callers skip rate &lt;= 0).
 * @param {number} t
 * @returns {string} css rgba()
 */
export function waterPowerOverlayRgba(t) {
  const { r, g, b } = waterRadarRgb(t);
  return `rgba(${r}, ${g}, ${b}, 1)`;
}

/**
 * Wave-group map intro timing (seconds from START PLACEMENT). Paths hinge-flip out of the
 * grove one hex at a time, each lane starting before the previous one lands; fire spawners
 * ignite once every lane has reached its terminus.
 */
/** Grove awakening that opens each wave group's map intro (seconds from intro start). */
const GROVE_INTRO = {
  seedStartSec: 0.05,
  landSec: 0.62,
  seedHeight: 260,
  rootsSec: 0.42,
  centerPopAt: 0.64,
  ringPopAt: 0.8,
  ringGapSec: 0.07,
  popSec: 0.46,
  treeAt: 1.02,
  treeSec: 0.62,
  traceAt: 1.5,
  traceSec: 0.5,
  bloomSec: 0.95,
  pollenSec: 1.6,
  pathLeadSec: 0.12,
  color: '#58ff8a',
  gold: '#ffe28a',
};

const PATH_INTRO = {
  firstPathDelaySec: 0.45,
  pathBaseSec: 0.7,
  pathPerHexSec: 0.05,
  pathMinSec: 1.0,
  pathMaxSec: 2.3,
  /** Next lane starts this far into the previous lane's duration. */
  nextPathAtFrac: 0.38,
  /** Last hex interval ÷ first hex interval: the build decelerates into each terminus. */
  slowdown: 6,
  flipSec: 0.3,
  settleSec: 0.32,
  landFxSec: 0.5,
  spineFadeSec: 0.7,
  terminusFxSec: 0.85,
  spawnerLeadSec: 0.25,
  spawnerGapSec: 0.2,
  /** Converging rift before the spawner pops in. */
  spawnerRiftSec: 0.42,
  spawnerPopSec: 0.5,
  spawnerFxSec: 0.85,
  /** Dungeon entrances, then dig sites, follow the last spawner pop (same rift/pop/fx timing). */
  itemLeadSec: 0.3,
  itemGapSec: 0.22,
  /** Delay before a live (mid-wave / mid-group) spawn starts its entrance. */
  itemLiveLeadSec: 0.05,
};

/** Entrance look + sound per map item kind (see Renderer#_drawMapEntranceFx). */
const MAP_ITEM_ENTRANCE_STYLE = {
  dungeon: { color: '#5cc8ff', fx: 'portal', sfx: 'dungeon_spawns', twist: 0.35, drop: 0 },
  dig: { color: '#ffb347', fx: 'unearth', sfx: 'dig_build', twist: 0, drop: 16 },
};

/** Fire-spawn / boss-strike lightning (ms unless noted). Blue-white bolt, fire-type aura. */
const LIGHTNING_STRIKE = {
  leaderMs: 45,
  boltMs: 400,
  impactMs: 620,
  levels: 6,
  simpleLevels: 5,
  sparkCount: 9,
  sparkGravity: 620,
  glowRgb: '110,150,255',
  midRgb: '175,210,255',
};

/** Boss-vortex strike: same channel restrikes in place, then the debris from _buildSuperLightningFx lingers. */
const VORTEX_STRIKE = {
  leaderMs: 60,
  residualMs: 380,
  durationMs: 2200,
  auraRgb: '120,50,220',
  glowRgb: '162,98,255',
  midRgb: '215,190,255',
  shadowRgb: '24,6,46',
};

/** Story-panel flicker: strike, blink, restrike, then fade. `t` is 0..1 over the bolt's life. */
function lightningFlicker(t) {
  if (t < 0.1) return 1;
  if (t < 0.18) return 0.28;
  if (t < 0.3) return 0.95;
  const u = (t - 0.3) / 0.7;
  return 0.95 * (1 - u) * (1 - u * 0.5);
}

/** Midpoint-displaced polyline from (x0,y0) to (x1,y1) as a flat [x,y,...] array. */
function buildFractalBolt(x0, y0, x1, y1, levels, roughness) {
  let pts = [x0, y0, x1, y1];
  let off = Math.hypot(x1 - x0, y1 - y0) * roughness;
  for (let level = 0; level < levels; level++) {
    const next = [pts[0], pts[1]];
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2];
      const ay = pts[i - 1];
      const bx = pts[i];
      const by = pts[i + 1];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const o = (Math.random() * 2 - 1) * off;
      next.push((ax + bx) / 2 - ((by - ay) / len) * o, (ay + by) / 2 + ((bx - ax) / len) * o, bx, by);
    }
    pts = next;
    off *= 0.52;
  }
  return new Float32Array(pts);
}

const INTRO_HEX_COS = [];
const INTRO_HEX_SIN = [];
for (let i = 0; i < 6; i++) {
  const a = (Math.PI / 180) * (60 * i - 30);
  INTRO_HEX_COS.push(Math.cos(a));
  INTRO_HEX_SIN.push(Math.sin(a));
}

const introClamp01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t);
const introEaseOutCubic = (t) => 1 - (1 - t) ** 3;
const introEaseInCubic = (t) => t * t * t;
const introEaseInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
const introEaseOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

/** Canvas nameplate colours — same palettes as the CSS card frames (hero blue, boss red, power green). */
const NAMEPLATE_PALETTES = {
  nameplate: { edge: '#33689f', glint: '#5cb8ff', fillTop: '#15203a', fill: '#0d1220', tint: 'rgba(70, 160, 255, 0.26)' },
  'boss-nameplate': { edge: '#8a3549', glint: '#ff6b7d', fillTop: '#25111a', fill: '#110a0e', tint: 'rgba(255, 70, 90, 0.28)' },
  'hero-power': { edge: '#2f7a4c', glint: '#5ff2a0', fillTop: '#0f2019', fill: '#0a120f', tint: 'rgba(70, 230, 140, 0.22)' },
};

/** Plate inset inside its layout box [left, top, right, bottom] as fractions (the old art's transparent margin). */
const NAMEPLATE_INSETS = {
  nameplate: [24 / 398, 24 / 186, 24 / 398, 24 / 186],
  'boss-nameplate': [24 / 398, 24 / 186, 24 / 398, 24 / 186],
  'hero-power': [10 / 413, 6 / 138, 10 / 413, 14 / 138],
};

export class Renderer {
  constructor(canvas, gameState = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.gameState = gameState;
    this.offsetX = 0;
    this.offsetY = 0;
    // Camera zoom (1 = default / 100%). Driven by CONFIG.MAP_ZOOM + setMapZoom.
    const levels = CONFIG.MAP_ZOOM_LEVELS || [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    let initialZoom = CONFIG.MAP_ZOOM ?? CONFIG.MAP_ZOOM_DEFAULT ?? 1;
    let zoomIdx = levels.indexOf(initialZoom);
    if (zoomIdx < 0) {
      zoomIdx = levels.indexOf(CONFIG.MAP_ZOOM_DEFAULT ?? 1);
      if (zoomIdx < 0) zoomIdx = Math.max(0, levels.indexOf(1));
      if (zoomIdx < 0) zoomIdx = 0;
      initialZoom = levels[zoomIdx];
    }
    this.scale = initialZoom;
    /** @type {number} Index into CONFIG.MAP_ZOOM_LEVELS */
    this._mapZoomLevelIndex = zoomIdx;
    
    // Smooth animation properties
    this.animatedValues = new Map(); // Store animated values for smooth transitions
    /**
     * Rate-tracking display values (HP bars, overlays, tooltips).
     * Coasts at last observed velocity between discrete sim updates so meters stay smooth.
     * @type {Map<string, {
     *   display: number,
     *   target: number,
     *   velocity: number,
     *   lastTargetMs: number,
     *   lastIntegrateMs: number,
     *   lastAccessMs: number,
     *   expectedInterval: number,
     * }>}
     */
    this.linearAnimatedValues = new Map();
    this.animationSpeed = 3.0; // How fast animations interpolate (higher = faster)

    // Scratch buffers for organic fire hex paths (no per-hex allocations)
    this._fireVertX = new Float32Array(6);
    this._fireVertY = new Float32Array(6);
    this._fireMidX = new Float32Array(6);
    this._fireMidY = new Float32Array(6);
    // Draining-fire lick polyline. Rebuilt per partial hex, then reused for the hot rim.
    this._fireLickX = new Float32Array(64);
    this._fireLickY = new Float32Array(64);
    this._fireLickSpan = new Uint8Array(16); // (start, end) pairs into the polyline
    this._fireLickCount = 0;
    this._fireLickSpanCount = 0;
    this._fireLickKey = '';
    // Draining fires are cut to the lick edge in JS, not with ctx.clip(): every clip on a
    // curved path makes the GPU process rasterize a mask, and that was the top fire cost.
    this._fireHexPolyX = new Float64Array(6 * FIRE_HEX_FLATTEN_SEGS);
    this._fireHexPolyY = new Float64Array(6 * FIRE_HEX_FLATTEN_SEGS);
    this._fireClipQX = new Float64Array(256);
    this._fireClipQY = new Float64Array(256);
    this._fireClipQG = new Float64Array(256);
    this._fireClipQSplit = new Uint8Array(256); // 1 = point only splits a straight hex segment
    this._fireClipOX = new Float64Array(512);
    this._fireClipOY = new Float64Array(512);
    this._fireClipOnHex = new Uint8Array(512); // 1 = segment k→k+1 lies on the hex outline
    this._fireCorePatternMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    
    // Arrow hover state tracking (keyed by "q,r,dir")
    this.arrowHoverState = new Map(); // Map<"q,r,dir", boolean>
    
    // Grid render cache (precomputed world positions + sort order)
    this.gridRenderCache = null;
    // Cache for smooth (bilinear) downscaled tower sprites (bases + turrets).
    // High-quality downscaling of the large source PNGs every frame for every tower was
    // the single biggest cost with many towers on the map; pre-render once and blit after.
    this.smoothScaledTowerSpriteCache = new Map();
    /** Opaque-pixel bbox center vs PNG center, in source pixels. Used to pivot auto-rotating turrets. */
    this._spriteOpaqueCenterCache = new Map();
    // Static grid cache (offscreen canvas)
    this.gridStaticCache = null;
    this.isBuildingGridCache = false;
    this.lastTownBorderFailsafeCheck = 0; // unused legacy; burning→clear invalidates static cache instead
    /** True when the last drawGrid saw the grove burning (used to drop baked-red static caches). */
    this._staticCacheHadTownBurning = false;
    // Background cache (offscreen canvas)
    this.backgroundCache = null;
    
    // Water particle system
    this.waterParticles = new Map(); // Map<towerId, Array<Particle>>
    /** Last tower.flashTime seen per tower — pulsing bursts spawn particles once when flashTime jumps up. */
    this._pulsingLastFlashTimeByTower = new Map();
    this.particlePool = []; // Reusable particle objects
    this.glowFrameSkip = 0; // Frame counter for glow rendering optimization
    // Pre-rendered water particle sprites keyed by cachedColorBase. Each entry is an
    // offscreen canvas that bakes in main-blob + glow at sizeMult=1 / alpha=1, so the
    // hot draw loop becomes a single drawImage + globalAlpha set per particle instead
    // of two arc()+fill() ops + two rgba-string allocations. Built lazily on first use
    // since cachedColorBase strings come from getRandomWaterColor / suppression gas /
    // boss FX — generating on demand keeps startup cheap and bounds memory by the
    // number of distinct base colors actually used in play (~12-15 entries).
    this._waterParticleSpriteCache = new Map(); // Map<colorBase, { canvas, refRadiusPx }>
    // Hard cap on distinct cached particle-color sprites. With quantized colors the real
    // count is a few dozen; this is a safety valve against any unbounded color source.
    this._waterParticleSpriteCacheMax = 256;
    // Explosion particles (keyed by explosion id)
    this.explosionParticles = new Map(); // Map<explosionId, Array<Particle>>
    // Fire particle system (for fire/smoke explosions)
    this.fireParticles = new Map(); // Map<explosionId, Array<FireParticle>>
    this.fireParticlePool = []; // Reusable fire particle objects
    /** Continuous sparks / embers / flame wisps rising from active vortexes */
    this.vortexEmbers = [];
    this.vortexEmberPool = [];
    /** @type {Map<string, number>} fractional spawn credit per vortex id */
    this._vortexEmberSpawnAcc = new Map();
    /** Expanding fade-out copies of the vortex icon at spawn hexes. */
    this.vortexSpawnGhosts = [];
    this.vortexCollapses = [];
    const prewarmFx = () => {
      prewarmVortexFx();
      prewarmBlessingFx();
      prewarmWaterFx();
    prewarmTowerFx();
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(prewarmFx, { timeout: 4000 });
    else setTimeout(prewarmFx, 1500);
    /** Light upward sparks from ordinary burning hexes (full fire visuals only) */
    this.fireHexSparks = [];
    this.fireHexSparkPool = [];
    /** @type {Map<string, number>} fractional spawn credit per burning hex id */
    this._fireHexSparkSpawnAcc = new Map();
    /** Simmering orange/red smoulder FX for burning vaults + dungeon entrances */
    this.smoulderSparks = [];
    this.smoulderSparkPool = [];
    /** @type {Map<string, number>} fractional spawn credit per source id */
    this._smoulderSparkSpawnAcc = new Map();
    /** Scratch polylines for burning-vault tesla zaps (reused every bolt/filament). */
    this._zapPtX = new Float32Array(20);
    this._zapPtY = new Float32Array(20);
    this._zapForkX = new Float32Array(8);
    this._zapForkY = new Float32Array(8);
    /** Scratch polyline for sixagon heal vines (one cord at a time). */
    this._vinePtX = new Float32Array(22);
    this._vinePtY = new Float32Array(22);
    /** Volatile 6-axis vent / tongue / crack FX for fire spawners */
    this.spawnerEmbers = [];
    this.spawnerEmberPool = [];
    /** @type {Map<string, number>} fractional spawn credit per spawner id */
    this._spawnerEmberSpawnAcc = new Map();
    /** @type {Map<string, { dir: number, hold: number }>} rotating vent-jet direction */
    this._spawnerVentState = new Map();
    /** Soft rising bubbles from water buckets / tanks / vats */
    this.waterBubbles = [];
    this.waterBubblePool = [];
    /** @type {Map<string, number>} fractional spawn credit per water tank id */
    this._waterBubbleSpawnAcc = new Map();
    /**
     * Soft mist / shear spray peeling off jet & spread water streams.
     * Full-visuals only — cleared and skipped when "Simple water" is on.
     */
    this.jetMist = [];
    this.jetMistPool = [];
    this.rainDrops = [];
    this.rainDropPool = [];
    /** @type {Map<string, number>} fractional spawn credit per stream segment id */
    this._jetMistSpawnAcc = new Map();
    /**
     * Dedicated pulsing-tower blast FX (independent of the shared water-particle budget).
     * Short outward water bursts: flash + expanding spray arcs + droplet particles.
     */
    this.pulseBurstFlashes = [];
    this.pulseBurstShells = [];
    this.pulseMists = [];
    this.pulseMistPool = [];
    /**
     * Bomber / sentinel / perimeter / charge impact FX: hex-sheet wash + a few
     * expanding rings + a handful of large mist blobs (not a per-hex particle storm).
     */
    this.bombBlastWashes = [];
    this.bombBlastShells = [];
    this.bombBlastDroplets = [];
    this.bombBlastDropletPool = [];
    this.bombBlastWashPool = [];
    /**
     * Dungeon-flood geyser: rising water column + crown spray (hex-relative).
     * @type {Array<{ hexQ: number, hexR: number, age: number, duration: number, emitUntil: number, particleId: string, emitAcc: number }>}
     */
    this.dungeonGeysers = [];
    /** Flood geyser particle counts + visual size (game is paused during this FX). */
    this.dungeonGeyserFxScale = 1.25;
    /** Shared impact layer: camera kick, shockwaves, god rays, hex aftermath decals. */
    this.impactFx = new ImpactFx(this);
    /** @type {Map<string|number, number>} last consumed pulseBurstId per tower */
    this._pulsingLastBurstIdByTower = new Map();
    // Hex flash effects (keyed by hex coord string)
    this.hexFlashes = new Map(); // Map<"q,r", {startTime, duration, color}>
    /** One-shot scale pulse when a Sixagon is permanently placed (key `${q},${r}` → startTime ms). */
    this.sixagonPlacePulses = new Map();
    
    // Animation time tracking for flashing effects
    this.flashAnimationTime = 0; // Total time for flashing animation
    // Rotation time tracking for rain/pulsing turrets
    this.turretRotationTime = 0; // Total time for turret rotation animation
    /** Visual-only facing tween for jet/spread/bomber/charge. Logical `tower.direction` still snaps. */
    this._rotatableTurretVisual = new Map();
    
    // Expanding ring animations for upgradeable towers (keyed by tower ID)
    this.upgradeRings = new Map(); // Map<towerId, {rings: Array<{startTime, scale, alpha}>, lastSpawnTime: number}>
    /** One-shot red ping when fire first spreads onto the grove this wave. */
    this.groveSealPulse = null;
    
    /** Tower Status panel focus pulse — same hex rings as upgrade mode, white, finite duration */
    this.towerFocusPulseRings = new Map();
    /** Hover-intent pierce hint — expanding rings on the buried tower (from 500ms dwell) */
    this.towerPierceHint = null;
    
    // Expanding ring animations for fire spawners (keyed by hex coord string)
    
    // Power-up activation animations
    this.powerUpActivations = []; // Array of {q, r, powerUpId, startTime, duration}
    this.backgroundPulseTime = 0; // Continuous time for background pulse (increments each frame)

    /**
     * Transient full-canvas FX drawn over wave-group background art, under map hexes/GUI.
     * @type {{ type: string, mode?: string, phase?: string, startTime: number, fadeOutStart?: number|null, fadeInMs: number, holdMs: number, fadeOutMs: number, washAlpha: number, washRgb: {r:number,g:number,b:number}, streaks: object[] }|null}
     */
    this.mapBackgroundFx = null;
    /** Persistent menu-style firelight + embers over every map background. */
    this.mapAmbientFx = new MapAmbientFx();
    /** @type {Map<string, { canvas: HTMLCanvasElement, halfW: number, halfH: number, w: number, h: number }>} */
    this._mapFxStreakSpriteCache = new Map();
    /** @type {Map<string, { canvas: HTMLCanvasElement, half: number, size: number }>} */
    this._mapFxSparkSpriteCache = new Map();
    /**
     * Soft radial glow sprites for continuous FX (vortex wisps/embers, smoulder, jet mist).
     * Baked once per quantized color trio — draw path is drawImage + globalAlpha.
     * @type {Map<number, { canvas: HTMLCanvasElement, half: number, size: number, refRadius: number }>}
     */
    this._fxGlowSpriteCache = new Map();
    // Jet mist alone cycles ~230 blue tints per wave; 64×64 sprites, so 1024 is ~16 MB at most.
    this._fxGlowSpriteCacheMax = 1024;
    /** @type {Map<string, { canvas: HTMLCanvasElement, half: number, size: number, refRadius: number }>} */
    this._fireParticleSpriteCache = new Map();
    /** @type {Map<string, { canvas: HTMLCanvasElement, half: number, size: number }>} */
    this._fireHotCoreSpriteCache = new Map();
    // Continuous FX + map FX share many hues; keep headroom so we don't thrash-clear mid-wave.
    this._mapFxSpriteCacheMax = 192;
    this._fxSpriteCacheMax = 256;
    /** Reused Set for active-id tracking in continuous FX updaters (avoids new Set() every frame). */
    this._scratchActiveIds = new Set();
    /** Frame-local smoulder source list (vaults + dungeons) — rebuilt at most once per render(). */
    this._smoulderSourcesScratch = [];
    this._smoulderSourcesFrame = -1;
    this._fxFrameId = 0;
    /** Reused axial→screen cache for continuous particle draws. */
    this._particleHexScreenCache = new Map();
    
    // Large center-screen power-up notifications
    this.largePowerUpNotifications = []; // Array of active notification {powerUpId, name, icon, duration, startTime, totalDuration}
    this.largePowerUpNotificationQueue = []; // Array of queued notifications {powerUpId, name, icon, duration}
    
    // Lightning strike effects (keyed by hex coord string)
    this.lightningStrikes = new Map(); // Map<"q,r", {startTime, duration, segments, targetX, targetY}>
    /** Short-lived arcs from a collected Hexalon Sample to the hexes it ignites. */
    this.hexalonIgnitionArcs = [];
    
    // Tower sprite images cache (keyed by filename)
    this.towerSprites = new Map(); // Map<filename, Image>
    this.towerSpritesLoaded = false;
    
    // Item sprite images cache (keyed by filename)
    this.itemSprites = new Map(); // Map<filename, Image>
    this.powerUpSprites = new Map(); // Map<filename, Image>
    
    // Fire spawner sprite images cache (keyed by spawner type)
    this.spawnerSprites = new Map(); // Map<spawnerType, Image>
    
    // Hex background sprite images cache (keyed by "type_variation", e.g., "path_1", "normal_2", "town_ring_1")
    this.hexBackgroundSprites = new Map(); // Map<"type_variation", Image>
    
    // Background images for the map area (keyed by wave group)
    this.backgroundImages = new Map(); // Map<"groupN", Image>
    this.currentBackgroundImage = null; // Currently active background image
    
    // Boss creature images cache (keyed by group number, e.g., "group1")
    this.bossSprites = new Map(); // Map<"groupN", Image>

    // Hero creature images for map portraits (keyed by "heroN")
    this.heroSprites = new Map();
    
    // Boss pulse animation time
    this.bossPulseTime = 0;
    
    // Boss ability text animations (array of {text, startTime, duration, startY, element})
    this.bossAbilityTexts = [];
    this.bossTextContainer = null; // DOM container for boss ability text
    this.bossPowerSpeechBubble = null; // DOM element for power activation speech
    this.bossPowerSpeechBubbleFadeOutStart = null; // When fade-out started (for removal after transition)
    this.summonedBossPowerSpeechBubble = null;
    this.summonedBossPowerSpeechBubbleFadeOutStart = null;
    this.heroPowerSpeechBubble = null;
    this.heroPowerSpeechBubbleFadeOutStart = null;
    
    // Summoned boss portrait offset (behind main boss: up and slightly right on screen)
    this.summonedBossOffsetX = 42;
    this.summonedBossOffsetY = -208;
    this.summonedBossScale = 0.88;
    this.summonedBossPulsePhaseOffsetSec = 0.3; // Stagger idle pulse vs main boss
    this.bossSpeechBubbleMinWidth = 280;
    this.bossSidebarOffset = 0; // Current animated offset
    this.bossSidebarTargetOffset = 0; // Target offset
    this.bossSidebarAnimationStart = null; // Animation start time
    this.bossSidebarAnimationStartOffset = undefined; // Starting offset for interpolation
    this.bossSidebarAnimationDuration = 0.4; // Animation duration in seconds
    this.bossSidebarLastState = null; // Track previous sidebar state
    /** Creep-up from bottom of viewport when boss first appears after START PLACEMENT */
    this.bossPlacementRevealStartMs = null;
    this.bossPlacementRevealDuration = 0.9;
    this._bossPlacementRevealOffsetY = 0;

    /** Boss-wave hero power portrait (bottom-left, mirrors boss on the right). */
    this.heroPowerLeftViewportPx = 140;
    this.heroNameplateLeftViewportPx = 130;
    this.nameplateBottomInsetPx = 0;
    this.nameplateVerticalOffsetPx = 5;
    this.bossNameplateRightShiftPx = 15;
    this.bossNameplateSidebarOpenExtraShiftPx = 40;
    this.heroPowerNameplateExtraOffsetPx = -2;
    this.standardNameplateWidthPx = 168;
    this.nameplatePillGapPx = -11;
    this.heroPowerPlateHeightReductionPx = 15;
    this.heroNameplateRevealStartMs = null;
    this.heroNameplateRevealDuration = 0.6;
    this._heroNameplatesAwaitStart = false;
    /** WG30 placement only: keep name/power plates clear of Start Wave. */
    this.heroNameplateFinalSurvivalPlacementShiftPx = 30;
    this._heroPowerNameplateBounds = null;
    this._bossNameplateBounds = null;
    /** Boss ability + hero blessing title cards (DOM overlay in drawBossAbilityTexts). */
    this.bossAbilityFloatEdgeInsetPx = 4;
    this.bossAbilityFloatBottomInsetPx = 72;
    this.bossAbilityFloatSummonedStackPx = 118;
    this.bossAbilityFloatRisePx = 12;
    this.heroPowerSizeScale = 0.81; // Midpoint between 1.08 (original) and 0.54 (50% reduction)
    this.survivalHeroSizeScale = 0.81; // Group 30 allies — 25% larger than prior 0.648
    this.survivalHeroVerticalOffsetPx = -100; // Shift survival portraits up (negative = up)
    this.heroPowerVerticalOffsetPx = 50;
    /** All boss-wave hero portraits: shift left (px, viewport). */
    this.heroPowerGlobalOffsetXPx = -40;
    this.heroPlacementRevealStartMs = null;
    this.heroPlacementRevealDuration = 0.9;
    this._heroPlacementRevealOffsetY = 0;

    /** Hex map fade-in after START PLACEMENT (background art stays visible underneath). */
    this.mapAwaitingReveal = false;
    this.mapRevealStartMs = null;
    this.mapRevealDurationSec = 3;
    /** Path build-out + spawner entrance that rides on the wave-group map reveal. */
    this.pathIntro = null;
    this._pathIntroArmed = false;

    // Minimap sidebar transition animation
    this.minimapSidebarOffset = 0; // Current animated offset
    this.minimapSidebarTargetOffset = 0; // Target offset
    this.minimapSidebarAnimationStart = null; // Animation start time
    this.minimapSidebarAnimationStartOffset = undefined; // Starting offset for interpolation
    this.minimapSidebarAnimationDuration = 0.2; // Animation duration in seconds (faster)
    this.minimapSidebarLastState = null; // Track previous sidebar state
    
    // Throttle particle generation to prevent memory leaks
    this.lastParticleGenTime = new Map(); // Map<`${towerId}:${beamIndex}`, timestamp>
    
    this.setupCanvas();
    this.loadTowerSprites();
    this.loadSpawnerSprites();
    this.loadHexBackgrounds();
    this.loadBackgroundImages();
    this.loadBossSprites();
    this.loadHeroSprites();
    this.loadNameplateFrames();
    this.setupContextLossRecovery();
  }

  /**
   * Recover gracefully if the browser loses the 2D canvas context (e.g. GPU memory
   * pressure or a tab-switch reset). Without this, a lost context leaves the map blank
   * or garbled and the only fix is a manual refresh. We acknowledge the loss (so the
   * browser will fire a restore), then on restore we re-run setupCanvas and drop every
   * offscreen-canvas-backed cache so they rebuild against the fresh context.
   */
  setupContextLossRecovery() {
    if (!this.canvas?.addEventListener) return;

    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.canvas.addEventListener('contextlost', (e) => {
      // preventDefault tells the UA we intend to restore, which makes it fire contextrestored.
      e.preventDefault();
      this._contextLost = true;
      console.warn('🛑 Canvas 2D context lost — pausing draws until restored.');
    });

    this.canvas.addEventListener('contextrestored', () => {
      this._contextLost = false;
      try {
        this.ctx = this.canvas.getContext('2d');
        this._invalidateCanvasBackedCaches();
        this.setupCanvas();
        console.warn('✅ Canvas 2D context restored — caches rebuilt.');
      } catch (err) {
        console.error('Failed to recover from canvas context restore:', err);
      }
    });
  }

  /**
   * Drop every cache that stores an offscreen <canvas>. After a context loss those
   * backing surfaces are invalid, so they must be regenerated lazily against the new
   * context. Position-only caches are also reset so the next frame rebuilds cleanly.
   */
  _invalidateCanvasBackedCaches() {
    this.smoothScaledTowerSpriteCache?.clear?.();
    this._waterParticleSpriteCache?.clear?.();
    this._mapFxStreakSpriteCache?.clear?.();
    this._mapFxSparkSpriteCache?.clear?.();
    this._fxGlowSpriteCache?.clear?.();
    this._fireParticleSpriteCache?.clear?.();
    this._fireHotCoreSpriteCache?.clear?.();
    this.backgroundCache = null;
    this.gridStaticCache = null;
    this.gridRenderCache = null;
  }

  /**
   * O(1) particle removal: swap with last element then pop (avoids Array.splice shifts).
   * Safe when iterating backwards. Optionally returns the particle to a pool.
   * @param {object[]} arr
   * @param {number} i
   * @param {object[]} [pool]
   */
  _swapRemoveParticle(arr, i, pool) {
    const p = arr[i];
    const last = arr.length - 1;
    if (i !== last) arr[i] = arr[last];
    arr.pop();
    if (pool) pool.push(p);
  }

  /**
   * Resolve (and cache for this frame) screen position of a hex center.
   * @param {number} q
   * @param {number} r
   * @param {Map<number, {x:number,y:number}>} cache
   * @returns {{x:number,y:number}}
   */
  _hexScreenCached(q, r, cache) {
    const key = q * 1000 + r;
    let base = cache.get(key);
    if (base === undefined) {
      const { x, y } = axialToPixel(q, r);
      base = { x: x + this.offsetX, y: y + this.offsetY };
      cache.set(key, base);
    }
    return base;
  }

  /**
   * Flashing "being hit by water" borders use hex.isBeingSprayed, which is only updated while
   * towerSystem runs. During placement phase the game is paused so flags can go stale — only
   * show spray-hit visuals when the wave is actively running.
   */
  isWaveActiveForSprayHitVisuals() {
    return this.gameState?.wave?.isActive === true;
  }

  /**
   * Whether "Simple water" (performance mode) is on — checks `gameState.simplifiedWaterVisuals`
   * first, then CONFIG. Handles strict booleans and occasional localStorage string quirks.
   * Opacity is controlled separately via {@link getWaterVisualAlphaScale} / WATER_VISIBILITY.
   * @returns {boolean}
   */
  isSimplifiedWaterVisualsEnabled() {
    if (this.gameState?.simplifiedWaterVisuals === true) return true;
    const v = CONFIG.SIMPLIFIED_WATER_VISUALS;
    return v === true || v === 1 || v === 'true';
  }

  /**
   * Whether "Simple fire" is on — solid draining hexes, no edge warble / hot core.
   * @returns {boolean}
   */
  isSimplifiedFireVisualsEnabled() {
    if (this.gameState?.simplifiedFireVisuals === true) return true;
    const v = CONFIG.SIMPLIFIED_FIRE_VISUALS;
    return v === true || v === 1 || v === 'true';
  }

  /**
   * Canvas alpha multiplier for tower water streams/beams/bombs/particles.
   * Lerps between the see-through floor (base × SIMPLIFIED_WATER_VISUALS_ALPHA_SCALE) and the
   * default look (base × WATER_VISUAL_FULL_OPACITY_BOOST) using CONFIG.WATER_VISIBILITY (0–1).
   * Independent of "Simple water" — that setting only thins/skips effects for performance.
   * @returns {number}
   */
  getWaterVisualAlphaScale() {
    const b = CONFIG.WATER_VISUAL_BASE_ALPHA_SCALE;
    const base = typeof b === 'number' && b >= 0 && b <= 1 ? b : 0.5625;
    const s = CONFIG.SIMPLIFIED_WATER_VISUALS_ALPHA_SCALE;
    const floorMult = typeof s === 'number' && s >= 0 && s <= 1 ? s : 0.25;
    const boost = CONFIG.WATER_VISUAL_FULL_OPACITY_BOOST;
    const topMult = typeof boost === 'number' && boost > 0 ? boost : 1.25;
    const minAlpha = base * floorMult;
    const maxAlpha = base * topMult;
    let t = CONFIG.WATER_VISIBILITY;
    if (typeof t !== 'number' || Number.isNaN(t)) t = 1;
    t = Math.max(0, Math.min(1, t));
    return Math.min(1, minAlpha + (maxAlpha - minAlpha) * t);
  }

  /**
   * Extra dimming for tower explosion FX (bomber/sentinel/perimeter/charge/pulsing bursts).
   * At min Water visibility these are scaled down further; at max they match the current look.
   * @returns {number} Multiplier in [WATER_EXPLOSION_VISIBILITY_DIM_AT_MIN, 1]
   */
  _getWaterExplosionDimScale() {
    let t = CONFIG.WATER_VISIBILITY;
    if (typeof t !== 'number' || Number.isNaN(t)) t = 1;
    t = Math.max(0, Math.min(1, t));
    const floor = CONFIG.WATER_EXPLOSION_VISIBILITY_DIM_AT_MIN;
    const minDim = typeof floor === 'number' && floor >= 0 && floor <= 1 ? floor : 0.5;
    return minDim + (1 - minDim) * t;
  }

  /**
   * Alpha multiplier for tower explosion water FX — same slider as {@link getWaterVisualAlphaScale}
   * but with extra dimming at low visibility so large blast sheets stay readable.
   * @returns {number}
   */
  getWaterExplosionVisualAlphaScale() {
    return this.getWaterVisualAlphaScale() * this._getWaterExplosionDimScale();
  }

  /**
   * Water-visibility slider as 0–1 (0 = minimum / most see-through).
   * @returns {number}
   */
  _waterVisibilityUnit() {
    let t = CONFIG.WATER_VISIBILITY;
    if (typeof t !== 'number' || Number.isNaN(t)) t = 1;
    return Math.max(0, Math.min(1, t));
  }

  /**
   * Jet and spread streams drop off less as Water visibility goes to minimum.
   * 1 at slider max. {@link CONFIG.WATER_JET_STREAM_VISIBILITY_LIFT_AT_MIN} at slider min.
   * @returns {number}
   */
  getJetStreamVisibilityLift() {
    const liftCfg = CONFIG.WATER_JET_STREAM_VISIBILITY_LIFT_AT_MIN;
    const atMin = typeof liftCfg === 'number' && liftCfg > 0 ? liftCfg : 1.25;
    const t = this._waterVisibilityUnit();
    return atMin + (1 - atMin) * t;
  }

  /**
   * Bomber, sentinel, and charge water dims as Water visibility goes to minimum,
   * by the reciprocal of {@link getJetStreamVisibilityLift} (same factor, opposite direction).
   * 1 at slider max.
   * @returns {number}
   */
  getBombTowerVisibilityDim() {
    const lift = this.getJetStreamVisibilityLift();
    return lift > 0 ? 1 / lift : 1;
  }

  /**
   * Sentinel in-flight bombs only: extra transparency as Water visibility rises
   * (slider min leaves multiplier at 1 so the low-visibility look is unchanged).
   * @returns {number}
   */
  /**
   * Lerp one sentinel projectile visual between Water-visibility slider endpoints.
   * @param {object|undefined|null} vis CONFIG.SENTINEL_PROJECTILE_VISUAL
   * @param {string} key within `waterVisibility`
   * @param {number} t 0 = slider min, 1 = slider max
   * @param {number} [fallback]
   * @returns {number}
   */
  _sentinelWaterVisLerp(vis, key, t, fallback = 1) {
    const wv = vis?.waterVisibility;
    const pair = wv?.[key];
    if (pair && typeof pair.min === 'number' && typeof pair.max === 'number') {
      return pair.min + (pair.max - pair.min) * t;
    }
    if (key === 'globalCtxAlpha') {
      const atMin = typeof vis?.alphaAtMinVisibility === 'number' ? vis.alphaAtMinVisibility : 1;
      const atMax = typeof vis?.alphaAtMaxVisibility === 'number' ? vis.alphaAtMaxVisibility : 0.88;
      return atMin + (atMax - atMin) * t;
    }
    return fallback;
  }

  getSentinelProjectileVisibilityAlphaScale() {
    const vis = CONFIG.SENTINEL_PROJECTILE_VISUAL || {};
    const t = this._waterVisibilityUnit();
    return Math.min(1, this._sentinelWaterVisLerp(vis, 'globalCtxAlpha', t, 1));
  }

  /**
   * Multiplier for how MANY water particles to spawn. 1.0 with full visuals; when
   * "Simple water" is on, returns CONFIG.SIMPLIFIED_WATER_VISUALS_PARTICLE_SCALE
   * so the performance setting actually thins particle counts (purely cosmetic — damage is
   * handled separately in towerSystem). Set the config to 1.0 to restore legacy counts.
   * @returns {number}
   */
  getWaterParticleCountScale() {
    if (!this.isSimplifiedWaterVisualsEnabled()) return 1;
    const s = CONFIG.SIMPLIFIED_WATER_VISUALS_PARTICLE_SCALE;
    return typeof s === 'number' && s > 0 && s <= 1 ? s : 1;
  }

  /**
   * Scale a base particle count by the Simple water factor, keeping at least 1 particle
   * for any effect that would otherwise spawn some.
   * @param {number} baseCount
   * @param {{ stream?: boolean }} [opts] - stream:true keeps a spawn floor under budget pressure
   * @returns {number}
   */
  scaledParticleCount(baseCount, opts = undefined) {
    if (baseCount <= 0) return 0;
    const budget = this._particleBudgetScale(opts);
    if (budget <= 0) return 0; // At/over the hard cap: suppress new spawns entirely.
    const scale = this.getWaterParticleCountScale() * budget;
    if (scale >= 1) return baseCount;
    return Math.max(1, Math.round(baseCount * scale));
  }

  /**
   * Like {@link scaledParticleCount} but WITHOUT the min-1 floor, using probabilistic
   * rounding instead. Required for continuous per-frame emitters (beam filler, rain
   * droplets): those run 60×/s across every tower/hex, so a min-1 floor would let
   * dozens of towers blow straight through MAX_WATER_PARTICLES (observed ~9k live
   * particles at wave 25 with 28 towers — ~10× the configured hard cap, which is
   * exactly the FPS collapse the budget exists to prevent).
   * @param {number} baseCount
   * @param {{ stream?: boolean }} [opts] - stream:true keeps a spawn floor under budget pressure
   * @returns {number}
   */
  scaledParticleCountStochastic(baseCount, opts = undefined) {
    if (baseCount <= 0) return 0;
    const budget = this._particleBudgetScale(opts);
    if (budget <= 0) return 0;
    const scale = this.getWaterParticleCountScale() * budget;
    if (scale >= 1) return baseCount;
    const scaled = baseCount * scale;
    const whole = Math.floor(scaled);
    return whole + (Math.random() < scaled - whole ? 1 : 0);
  }

  /**
   * Global live-particle budget multiplier (0..1). Returns 1 below WATER_PARTICLE_SOFT_CAP,
   * ramps linearly toward the floor between soft and hard cap.
   * Burst/splash emitters use floor 0 (hard stop at MAX). Continuous jet/spread/rain
   * emitters pass `{ stream: true }` so they keep
   * {@link CONFIG.WATER_PARTICLE_STREAM_MIN_BUDGET_SCALE} and don't pulse on/off when busy.
   * Jet/spread also pass `{ jetStream: true }` so their density is scored only against
   * other jet/spread droplets. Rain, blasts, and pickups must not thin the beam the
   * player just previewed during placement.
   * @param {{ stream?: boolean, jetStream?: boolean }} [opts]
   * @returns {number}
   */
  _particleBudgetScale(opts = undefined) {
    const hardMax = CONFIG.MAX_WATER_PARTICLES;
    if (!(hardMax > 0)) return 1; // Budget disabled.
    const count = opts?.jetStream
      ? (this._liveJetStreamParticleCount || 0)
      : (this._liveWaterParticleCount || 0);
    const softCfg = CONFIG.WATER_PARTICLE_SOFT_CAP;
    const soft = softCfg > 0 && softCfg < hardMax ? softCfg : hardMax * 0.7;
    const streamFloor = opts?.stream
      ? Math.max(0, Math.min(1, Number(CONFIG.WATER_PARTICLE_STREAM_MIN_BUDGET_SCALE) || 0))
      : 0;
    if (count <= soft) return 1;
    if (count >= hardMax) return streamFloor;
    const linear = 1 - (count - soft) / (hardMax - soft);
    return Math.max(streamFloor, linear);
  }

  /**
   * Generate a random water particle color (blue to white spectrum)
   * @returns {string} RGBA color string
   */
  getRandomWaterColor() {
    const colors = [
      'rgba(100, 200, 255, 0.8)', // Original blue (most common)
      'rgba(100, 200, 255, 0.8)', // Duplicate for higher probability
      'rgba(100, 200, 255, 0.8)', // Duplicate for higher probability
      'rgba(120, 220, 255, 0.8)', // Lighter blue
      'rgba(140, 240, 255, 0.8)', // Even lighter blue
      'rgba(160, 250, 255, 0.8)', // Very light blue
      'rgba(180, 255, 255, 0.8)', // Almost white blue
      'rgba(200, 255, 255, 0.8)', // White-blue
      'rgba(220, 255, 255, 0.8)', // Very white-blue
      'rgba(240, 255, 255, 0.8)', // Nearly white
      'rgba(80, 180, 255, 0.8)',  // Darker blue
      'rgba(60, 160, 255, 0.8)',  // Even darker blue
    ];
    
    return colors[Math.floor(Math.random() * colors.length)];
  }

  /**
   * Snap a color channel to a coarse step and clamp to [0,255].
   *
   * CRITICAL: water-particle draw caches one offscreen canvas per distinct color base
   * (see _getWaterParticleSprite / _waterParticleSpriteCache). The explosion color
   * generators below jitter RGB continuously, so without quantization every droplet
   * would mint a unique color base and a new never-evicted offscreen canvas — an
   * unbounded GPU-memory leak that eventually loses the canvas context (blank/garbled
   * map, FPS → 0). Snapping to a 16-step grid bounds the distinct colors to a few dozen
   * per generator while preserving the organic color spread.
   * @param {number} value
   * @param {number} [step]
   * @returns {number}
   */
  _quantizeColorChannel(value, step = 16) {
    const snapped = Math.round(value / step) * step;
    return snapped < 0 ? 0 : snapped > 255 ? 255 : snapped;
  }

  /**
   * Nudge RGB toward its hue (higher saturation) without large luminance shifts.
   * @param {number} r
   * @param {number} g
   * @param {number} b
   * @param {number} [factor=1.24]
   * @param {number} [chromaScale=1] - Post-boost chroma multiplier (e.g. 0.5 halves saturation).
   * @returns {[number, number, number]}
   */
  _boostWaterBombSaturation(r, g, b, factor = 1.24, chromaScale = 1) {
    const avg = (r + g + b) / 3;
    const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
    let cr = avg + (r - avg) * factor;
    let cg = avg + (g - avg) * factor;
    let cb = avg + (b - avg) * factor;
    if (chromaScale !== 1) {
      const avg2 = (cr + cg + cb) / 3;
      cr = avg2 + (cr - avg2) * chromaScale;
      cg = avg2 + (cg - avg2) * chromaScale;
      cb = avg2 + (cb - avg2) * chromaScale;
    }
    return [
      Math.round(clamp(cr)),
      Math.round(clamp(cg)),
      Math.round(clamp(cb)),
    ];
  }

  /**
   * Desaturated bomber water tone with optional lift toward white (brightness without extra saturation).
   * @param {number} r
   * @param {number} g
   * @param {number} b
   * @param {number} [factor=1.35]
   * @param {number} [brightnessLift=BOMBER_WATER_BRIGHTNESS_LIFT]
   * @returns {[number, number, number]}
   */
  _toneBomberWaterColor(r, g, b, factor = 1.35, brightnessLift = BOMBER_WATER_BRIGHTNESS_LIFT) {
    const [cr, cg, cb] = this._boostWaterBombSaturation(r, g, b, factor, BOMBER_WATER_CHROMA_SCALE);
    if (brightnessLift <= 0) return [cr, cg, cb];
    const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
    return [
      Math.round(clamp(cr + (255 - cr) * brightnessLift)),
      Math.round(clamp(cg + (255 - cg) * brightnessLift)),
      Math.round(clamp(cb + (255 - cb) * brightnessLift)),
    ];
  }

  /**
   * Random explosion droplet color matching bomber in-flight bomb hue (electric pink/fuchsia).
   * RGB is quantized so the particle-sprite cache stays bounded (see _quantizeColorChannel).
   * @returns {string} RGBA color string
   */
  getRandomBomberExplosionColor() {
    const phase = Math.random();
    const jitter = () => (Math.random() - 0.5) * 18;
    const [r, g, b] = this._toneBomberWaterColor(
      255,
      35 + phase * 55 + jitter(),
      185 + phase * 70 + jitter() * 0.5,
      1.35,
    );
    const qr = this._quantizeColorChannel(r);
    const qg = this._quantizeColorChannel(g);
    const qb = this._quantizeColorChannel(b);
    const a = (0.86 + Math.random() * 0.12).toFixed(2);
    return `rgba(${qr}, ${qg}, ${qb}, ${a})`;
  }

  /**
   * Random explosion droplet color matching sentinel in-flight bomb hue (cool lemon/chartreuse).
   * RGB is quantized so the particle-sprite cache stays bounded (see _quantizeColorChannel).
   * @returns {string} RGBA color string
   */
  getRandomSentinelExplosionColor() {
    const phase = Math.random();
    const jitter = () => (Math.random() - 0.5) * 20;
    const [r, g, b] = this._boostWaterBombSaturation(
      200 + phase * 45 + jitter(),
      238 + phase * 17 + jitter() * 0.75,
      145 + phase * 95 + jitter(),
    );
    const qr = this._quantizeColorChannel(r);
    const qg = this._quantizeColorChannel(g);
    const qb = this._quantizeColorChannel(b);
    const a = (0.72 + Math.random() * 0.18).toFixed(2);
    return `rgba(${qr}, ${qg}, ${qb}, ${a})`;
  }

  /**
   * Random explosion droplet color matching perimeter in-flight bomb hue (electric neon blue).
   * RGB is quantized so the particle-sprite cache stays bounded (see _quantizeColorChannel).
   * @returns {string} RGBA color string
   */
  getRandomPerimeterExplosionColor() {
    const phase = Math.random();
    const jitter = () => (Math.random() - 0.5) * 16;
    const [r, g, b] = this._boostWaterBombSaturation(
      20 + phase * 40 + jitter(),
      195 + phase * 60 + jitter() * 0.7,
      255,
      1.35,
    );
    const qr = this._quantizeColorChannel(r);
    const qg = this._quantizeColorChannel(g);
    const qb = this._quantizeColorChannel(b);
    const a = (0.78 + Math.random() * 0.18).toFixed(2);
    return `rgba(${qr}, ${qg}, ${qb}, ${a})`;
  }

  /**
   * Random explosion droplet color matching charge in-flight bomb hue (electric neon green).
   * @returns {string} RGBA color string
   */
  getRandomChargeExplosionColor() {
    const phase = Math.random();
    const jitter = () => (Math.random() - 0.5) * 20;
    const [r, g, b] = this._boostWaterBombSaturation(
      55 + phase * 45 + jitter(),
      255,
      70 + phase * 50 + jitter(),
      1.35,
    );
    const qr = this._quantizeColorChannel(r);
    const qg = this._quantizeColorChannel(g);
    const qb = this._quantizeColorChannel(b);
    const a = (0.78 + Math.random() * 0.18).toFixed(2);
    return `rgba(${qr}, ${qg}, ${qb}, ${a})`;
  }

  /**
   * Pulsing tower burst particles — bright water white (optional cool tint).
   * RGB is quantized so the particle-sprite cache stays bounded (see _quantizeColorChannel).
   * @returns {string} RGBA color string
   */
  getRandomPulsingBurstColor() {
    const [r, g, b] = this._getPulsingBurstRgb();
    const a = (0.88 + Math.random() * 0.1).toFixed(2);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  /**
   * Bright white / cool-white body color for pulsing water-burst FX.
   * @returns {[number, number, number]}
   */
  _getPulsingBurstRgb() {
    const roll = Math.random();
    if (roll < 0.55) {
      // Pure / near-pure white
      const v = 250 + Math.floor(Math.random() * 6);
      return [this._quantizeColorChannel(v), this._quantizeColorChannel(v), this._quantizeColorChannel(v)];
    }
    if (roll < 0.85) {
      // Cool water white-blue
      return [
        this._quantizeColorChannel(235 + Math.random() * 20),
        this._quantizeColorChannel(245 + Math.random() * 10),
        255,
      ];
    }
    // Soft cream (minor warm body, not orange fog)
    return [
      255,
      this._quantizeColorChannel(248 + Math.random() * 7),
      this._quantizeColorChannel(240 + Math.random() * 12),
    ];
  }

  /**
   * Orange highlight accent for pulsing water bursts (sparks/rims only — not the main body).
   * @returns {[number, number, number]}
   */
  _getPulsingBurstGlowRgb() {
    const warm = Math.random();
    return [
      255,
      this._quantizeColorChannel(165 + warm * 55),
      this._quantizeColorChannel(70 + warm * 60),
    ];
  }

  /**
   * Generate a brighter random water particle color for filler particles
   * @returns {string} RGBA color string
   */
  getRandomBrightWaterColor() {
    const colors = [
      'rgba(120, 220, 255, 0.9)', // Brighter blue (most common)
      'rgba(120, 220, 255, 0.9)', // Duplicate for higher probability
      'rgba(120, 220, 255, 0.9)', // Duplicate for higher probability
      'rgba(140, 240, 255, 0.9)', // Brighter lighter blue
      'rgba(160, 250, 255, 0.9)', // Brighter very light blue
      'rgba(180, 255, 255, 0.9)', // Brighter almost white blue
      'rgba(200, 255, 255, 0.9)', // Brighter white-blue
      'rgba(220, 255, 255, 0.9)', // Brighter very white-blue
      'rgba(240, 255, 255, 0.9)', // Brighter nearly white
      'rgba(100, 200, 255, 0.9)', // Brighter original blue
      'rgba(80, 180, 255, 0.9)',  // Brighter darker blue
      'rgba(60, 160, 255, 0.9)',  // Brighter even darker blue
    ];
    
    return colors[Math.floor(Math.random() * colors.length)];
  }

  /**
   * Get sprite key based on naming convention: [type]_[upgrade]_[level].png
   * @param {string} type - Tower type (e.g., 'jet', 'spread')
   * @param {string} upgradeType - Upgrade type ('range' or 'power')
   * @param {number} level - Level (1-4)
   * @returns {string} Sprite key
   */
  getTowerSpriteKey(type, upgradeType, level) {
    return `${type}_${upgradeType}_${getTowerSpriteUpgradeLevel(level)}`;
  }

  /**
   * Get sprite filename based on naming convention: [type]_[upgrade]_[level].png
   * Power always maps to base, range always maps to turret
   * @param {string} type - Tower type (e.g., 'jet', 'spread')
   * @param {string} upgradeType - Upgrade type ('range' or 'power')
   * @param {number} level - Level (1-4)
   * @returns {string} Sprite filename
   */
  getTowerSpriteFilename(type, upgradeType, level) {
    return `${type}_${upgradeType}_${getTowerSpriteUpgradeLevel(level)}.png`;
  }

  /**
   * Load a tower sprite image (loads on-demand and caches)
   * Power always maps to base, range always maps to turret
   * @param {string} type - Tower type (e.g., 'jet', 'spread')
   * @param {string} upgradeType - Upgrade type ('range' for turret, 'power' for base)
   * @param {number} level - Level (1-4)
   * @returns {Image|null} Image object or null if not loaded yet
   */
  loadTowerSprite(type, upgradeType, level) {
    const key = this.getTowerSpriteKey(type, upgradeType, level);
    
    // Return cached image if already loaded
    if (this.towerSprites.has(key)) {
      return this.towerSprites.get(key);
    }
    
    // Create and load new image
    const filename = this.getTowerSpriteFilename(type, upgradeType, level);
    const img = new Image();
    
    img.onload = () => {
      // Image loaded successfully
    };
    
    img.onerror = () => {
      // Silently fail - sprite might not exist yet
      console.warn(`Tower sprite not found: ${filename}`);
    };
    
    img.src = assetUrl(`assets/images/towers/${filename}`);
    this.towerSprites.set(key, img);
    
    return img;
  }

  /**
   * Load tower sprite images (placeholder - now uses on-demand loading)
   */
  loadTowerSprites() {
    // Sprites are now loaded on-demand via loadTowerSprite()
    // This method remains for compatibility but doesn't preload anything
    this.towerSpritesLoaded = true;
  }

  /**
   * Load fire spawner sprite images
   */
  loadSpawnerSprites() {
    const spawnerTypes = [
      CONFIG.FIRE_TYPE_CINDER,
      CONFIG.FIRE_TYPE_FLAME,
      CONFIG.FIRE_TYPE_BLAZE,
      CONFIG.FIRE_TYPE_FIRESTORM,
      CONFIG.FIRE_TYPE_INFERNO,
      CONFIG.FIRE_TYPE_CATACLYSM,
      CONFIG.FIRE_TYPE_BLACKFYRE,
    ];
    
    spawnerTypes.forEach(spawnerType => {
      const filename = `${spawnerType}_spawner.png`;
      const img = new Image();
      
      img.onload = () => {
        // Image loaded successfully
      };
      
      img.onerror = () => {
        // Silently fail - sprite might not exist yet
        console.warn(`Spawner sprite not found: ${filename}`);
      };
      
      img.src = assetUrl(`assets/images/items/${filename}`);
      this.spawnerSprites.set(spawnerType, img);
    });
  }

  /**
   * @param {Map<string, HTMLImageElement>} imageMap
   * @param {string} cacheStem
   * @param {string} urlPath - path under project root, e.g. `assets/images/items/foo.png`
   */
  _getCachedImage(imageMap, cacheStem, urlPath) {
    const cacheKey = assetCacheKey(cacheStem);
    let img = imageMap.get(cacheKey);
    if (!img) {
      img = new Image();
      img.onerror = () => {
        console.warn(`Asset not found: ${urlPath}`);
      };
      img.src = assetUrl(urlPath);
      imageMap.set(cacheKey, img);
    }
    return img;
  }

  /**
   * Cached `assets/images/items/` sprite. Bump CONFIG.ASSET_CACHE_BUST after art changes.
   * @param {string} filename - e.g. `water_bucket.png`
   * @returns {HTMLImageElement}
   */
  getItemSprite(filename) {
    return this._getCachedImage(this.itemSprites, filename, `assets/images/items/${filename}`);
  }

  /**
   * Get fire spawner sprite image
   * @param {string} spawnerType - Spawner type (e.g., 'cinder', 'flame', etc.)
   * @returns {Image} Spawner sprite image
   */
  getSpawnerSprite(spawnerType) {
    return this.spawnerSprites.get(spawnerType) || null;
  }

  /**
   * Load hex background sprite images
   * Images should be placed in assets/images/hexes/ with naming:
   * - hex_path_1.png, hex_path_2.png, ... (for path hexes - up to 10 variations)
   * - hex_normal_1.png, hex_normal_2.png, ... (for normal/non-path hexes - up to 13 variations)
   * - hex_town_ring_1.png, hex_town_ring_2.png, ... (for grove hexes: the center plus the 6 surrounding ring hexes - up to 5 variations)
   */
  loadHexBackgrounds() {
    const hexTypeVariations = {
      'path': 10,       // 10 variations for path hexes
      'normal': 13,     // 13 variations for normal hexes
      'town_ring': 5    // 5 variations for town ring hexes
    };
    
    Object.entries(hexTypeVariations).forEach(([type, maxVariations]) => {
      for (let variation = 1; variation <= maxVariations; variation++) {
        const key = `${type}_${variation}`;
        const filename = `hex_${type}_${variation}.png`;
        const img = new Image();
        
        img.onload = () => {
          // Image loaded successfully - store it
          this.hexBackgroundSprites.set(key, img);
        };
        
        img.onerror = () => {
          // Silently fail - variations might not all exist
          // Only warn if variation 1 is missing (expected to exist)
          if (variation === 1) {
            console.warn(`Hex background sprite not found: ${filename} (this is expected if you haven't added graphics yet)`);
          }
        };
        
        img.src = `assets/images/hexes/${filename}`;
        // Don't set in map until onload - wait for image to actually load
      }
    });
  }

  /**
   * Load background images for all wave groups.
   * Naming convention: groupN.png in assets/images/backgrounds/ maps to wave group N.
   * Preloads group1 (fallback) and group2–10. Any group number (e.g. group14.png) is
   * loaded on-demand when that wave group is reached, so adding new images requires no code changes.
   */
  loadBackgroundImages() {
    const basePath = 'assets/images/backgrounds/';
    const preloadMax = 10; // Preload group1–10 at startup; higher groups load on-demand

    for (let n = 1; n <= preloadMax; n++) {
      const groupKey = `group${n}`;
      const img = new Image();
      img.onload = () => {
        this.backgroundImages.set(groupKey, img);
        if (n === 1 && !this.currentBackgroundImage) {
          this.currentBackgroundImage = img;
        }
      };
      img.onerror = () => {
        if (n === 1) {
          // group1 is fallback; missing others are fine (on-demand or group1)
        }
      };
      img.src = `${basePath}${groupKey}.png`;
    }
  }

  /**
   * Ensure a background image for the given wave group is loaded (by name: groupN.png → wave group N).
   * Starts an on-demand load if the image isn't cached yet, so adding e.g. group14.png later will work automatically.
   * @param {number} groupNum - Wave group number (1-indexed)
   */
  ensureBackgroundForGroup(groupNum) {
    const maxBg = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
    const g = Math.min(maxBg, Math.max(1, Math.floor(Number(groupNum)) || 1));
    if (g < 1) return;
    const groupKey = `group${g}`;
    if (this.backgroundImages.has(groupKey)) return;

    const img = new Image();
    img.onload = () => {
      this.backgroundImages.set(groupKey, img);
      const currentGroup = this.gameState?.waveSystem?.currentWaveGroup || 1;
      if (currentGroup === groupNum && img.complete && img.naturalWidth > 0) {
        this.currentBackgroundImage = img;
      }
    };
    img.onerror = () => { /* use group1 fallback */ };
    img.src = `assets/images/backgrounds/${groupKey}.png`;
    this.backgroundImages.set(groupKey, img); // reserve slot so we don't start duplicate loads
  }

  /**
   * Get the effective background group key for a wave group: the highest loaded group number <= waveGroup.
   * When beyond available backgrounds (e.g. group 14 but only 1–10 exist), use the highest available instead of group1.
   * @param {number} waveGroup - Current wave group (1-indexed)
   * @returns {string} Key e.g. "group10"
   */
  getEffectiveBackgroundGroupKey(waveGroup) {
    let maxN = 0;
    this.backgroundImages.forEach((img, key) => {
      const m = key.match(/^group(\d+)$/);
      if (m && img.complete && img.naturalWidth > 0) {
        const n = parseInt(m[1], 10);
        if (n <= waveGroup && n > maxN) maxN = n;
      }
    });
    return maxN > 0 ? `group${maxN}` : 'group1';
  }

  /**
   * Update background image based on current wave group.
   * Uses highest available group <= current wave group (no revert to group1 when past last background).
   */
  updateBackgroundImage() {
    if (!this.gameState?.waveSystem) return;

    const currentWaveGroup = getBackgroundWaveGroupIndex(this.gameState);
    this.ensureBackgroundForGroup(currentWaveGroup);

    const groupKey = this.getEffectiveBackgroundGroupKey(currentWaveGroup);
    const backgroundImg = this.backgroundImages.get(groupKey);

    if (backgroundImg && backgroundImg.complete && backgroundImg.naturalWidth > 0) {
      this.currentBackgroundImage = backgroundImg;
    }
  }

  /**
   * Load boss creature sprite images.
   * Naming convention: groupN.png in assets/images/creatures/ maps to wave group N.
   * Preloads group1–10; any group number is loaded on-demand when needed. Missing images fall back to group1.
   */
  loadBossSprites() {
    const basePath = 'assets/images/creatures/';
    const preloadMax = 10;

    for (let n = 1; n <= preloadMax; n++) {
      const groupKey = `group${n}`;
      const img = new Image();
      img.onload = () => {
        this.bossSprites.set(groupKey, img);
      };
      img.onerror = () => { /* use group1 fallback */ };
      img.src = `${basePath}${groupKey}.png`;
    }
  }

  /**
   * Load hero creature sprites for map portraits (heroN.png).
   */
  loadHeroSprites() {
    const cap = Math.max(10, getCampaignEndWaveGroup());
    for (let n = 1; n <= cap; n++) {
      this.ensureHeroSpriteForGroup(n);
    }
  }

  clampHeroPortraitGroup(waveGroup) {
    const campaignEnd = getCampaignEndWaveGroup();
    const g = Math.max(1, Math.floor(Number(waveGroup)) || 1);
    return Math.min(g, campaignEnd);
  }

  ensureHeroSpriteForGroup(groupNum) {
    if (groupNum < 1) return;
    const g = this.clampHeroPortraitGroup(groupNum);
    const heroKey = `hero${g}`;
    if (this.heroSprites.has(heroKey)) return;

    const img = new Image();
    img.onload = () => {
      this.heroSprites.set(heroKey, img);
    };
    img.onerror = () => { /* fall back to hero1 when drawing */ };
    img.src = assetUrl(`assets/images/creatures/hero${g}.png`);
    this.heroSprites.set(heroKey, img);
  }

  /** Nameplates are drawn procedurally (see _drawNameplateFrameAt); nothing to preload. */
  loadNameplateFrames() {}

  /**
   * Layout aspect of each nameplate box (matches the original frame art, so typography fits unchanged).
   * @param {'nameplate'|'boss-nameplate'|'hero-power'} frameKey
   * @returns {number}
   */
  _getNameplateFrameAspect(frameKey = 'nameplate') {
    if (frameKey === 'hero-power') return 413 / 138;
    return 398 / 186;
  }

  /**
   * Size a nameplate frame to fit content while preserving the layout aspect ratio.
   * @param {number} contentWidth
   * @param {number} contentHeight
   * @param {'nameplate'|'boss-nameplate'|'hero-power'} frameKey
   */
  _fitNameplateFrameSize(contentWidth, contentHeight, frameKey = 'nameplate') {
    const aspect = this._getNameplateFrameAspect(frameKey);
    let frameWidth = contentWidth;
    let frameHeight = frameWidth / aspect;
    if (frameHeight < contentHeight) {
      frameHeight = contentHeight;
      frameWidth = frameHeight * aspect;
    }
    return { frameWidth, frameHeight };
  }

  /**
   * Chamfered HUD plate (TL + BR cuts, lit chamfers, accent tick) — canvas twin of the CSS .hud-card.
   * The plate sits inside the layout box by the old art's transparent margin.
   * @param {number} x
   * @param {number} y
   * @param {number} width
   * @param {number} height
   * @param {'nameplate'|'boss-nameplate'|'hero-power'} frameKey
   * @returns {boolean}
   */
  _drawNameplateFrameAt(x, y, width, height, frameKey = 'nameplate') {
    const pal = NAMEPLATE_PALETTES[frameKey] || NAMEPLATE_PALETTES.nameplate;
    const ins = NAMEPLATE_INSETS[frameKey] || NAMEPLATE_INSETS.nameplate;
    const l = x + width * ins[0];
    const t = y + height * ins[1];
    const r = x + width * (1 - ins[2]);
    const b = y + height * (1 - ins[3]);
    const c = Math.max(6, Math.min(16, (b - t) * 0.24));
    const ctx = this.ctx;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(l + c, t);
    ctx.lineTo(r, t);
    ctx.lineTo(r, b - c);
    ctx.lineTo(r - c, b);
    ctx.lineTo(l, b);
    ctx.lineTo(l, t + c);
    ctx.closePath();

    const fill = ctx.createLinearGradient(0, t, 0, b);
    fill.addColorStop(0, pal.fillTop);
    fill.addColorStop(1, pal.fill);
    ctx.fillStyle = fill;
    ctx.fill();

    const cx = (l + r) / 2;
    const tint = ctx.createRadialGradient(cx, b, 0, cx, b, (r - l) * 0.46);
    tint.addColorStop(0, pal.tint);
    tint.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = tint;
    ctx.fill();

    ctx.lineWidth = 1.25;
    ctx.strokeStyle = pal.edge;
    ctx.stroke();

    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.glint;
    ctx.beginPath();
    ctx.moveTo(l, t + c);
    ctx.lineTo(l + c, t);
    ctx.moveTo(r, b - c);
    ctx.lineTo(r - c, b);
    ctx.stroke();

    const tickX = l + c + 8;
    const tick = ctx.createLinearGradient(tickX, 0, tickX + 64, 0);
    tick.addColorStop(0, pal.glint);
    tick.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = tick;
    ctx.fillRect(tickX, t - 0.75, 64, 2);
    ctx.restore();
    return true;
  }

  /**
   * Sprite key for a hero portrait; Grove Incarnate (pattern group 30) uses hero22.png.
   * @param {number} heroGroup
   * @returns {string}
   */
  getHeroSpriteKeyForPortraitGroup(heroGroup) {
    if (isGroveIncarnateHeroPatternGroup(heroGroup)) {
      const spriteG = getGroveIncarnateHeroSpriteGroup();
      this.ensureHeroSpriteForGroup(spriteG);
      return this.getEffectiveHeroSpriteKey(spriteG);
    }
    return this.getEffectiveHeroSpriteKey(heroGroup);
  }

  getEffectiveHeroSpriteKey(waveGroup) {
    const g = this.clampHeroPortraitGroup(waveGroup);
    this.ensureHeroSpriteForGroup(g);
    const exactKey = `hero${g}`;
    const exactImg = this.heroSprites.get(exactKey);
    if (exactImg?.complete && exactImg.naturalWidth > 0) return exactKey;
    if (exactImg && !exactImg.complete) return exactKey;

    let maxN = 0;
    this.heroSprites.forEach((img, key) => {
      const m = key.match(/^hero(\d+)$/);
      if (m && img.complete && img.naturalWidth > 0) {
        const n = parseInt(m[1], 10);
        if (n <= g && n > maxN) maxN = n;
      }
    });
    return maxN > 0 ? `hero${maxN}` : 'hero1';
  }

  /**
   * Per wave-group tuning for boss-wave (5th wave) hero portraits on the map.
   * offsetY negative = shift up; scaleMult multiplies base heroPowerSizeScale.
   * @param {number} waveGroup
   * @returns {{ scaleMult: number, offsetX: number, offsetY: number }}
   */
  _getBossWaveHeroPortraitTuning(waveGroup) {
    const g = Math.max(1, Math.floor(Number(waveGroup)) || 1);
    /** Groups that skip the global +50px upward shift. */
    const skipGlobalUp = new Set([4, 8, 12, 13, 17, 18, 19, 22]);
    /** @type {Record<number, { scaleMult?: number, offsetY?: number }>} */
    const byGroup = {
      3: { scaleMult: 0.6 },
      5: { scaleMult: 0.9 }, // Starseed — 10% smaller
      7: { offsetY: -80 },
      9: { offsetY: -40 },
      11: { scaleMult: 1.2, offsetY: -50 },
      12: { scaleMult: 0.75 },
      14: { offsetY: -50 },
      15: { scaleMult: 0.75 },
      16: { offsetY: -100 },
      17: { offsetY: -80 },
      18: { offsetY: -80 },
      19: { offsetY: -50 },
      20: { offsetY: -80 },
      21: { offsetY: -120 },
    };
    const entry = byGroup[g] || {};
    let offsetY = entry.offsetY ?? 0;
    if (g >= 22 && g <= 29) offsetY -= 150;
    if (!skipGlobalUp.has(g)) offsetY -= 50;
    if (g === 16) offsetY -= 40;
    return {
      scaleMult: entry.scaleMult ?? 1,
      offsetX: this.heroPowerGlobalOffsetXPx ?? -40,
      offsetY,
    };
  }

  /**
   * Layout for the boss-wave hero power portrait (bottom-left). Shared by draw, hit-test, and speech bubbles.
   * @returns {{ canvasWidth: number, canvasHeight: number, imageWidth: number, imageHeight: number, visibleHeight: number, x: number, y: number, pulseOffset: number, scale: number } | null}
   */
  _getHeroPowerPortraitLayout() {
    if (!this.gameState?.waveSystem) return null;

    const waveInGroup = this.gameState.waveSystem.waveInGroup || 1;
    if (waveInGroup !== CONFIG.WAVES_PER_GROUP) return null;

    const waveCompleteModal = document.getElementById('waveCompleteModal');
    if (waveCompleteModal?.classList.contains('active')) return null;

    const currentWaveGroup = this.gameState.waveSystem.currentWaveGroup || 1;
    this.ensureHeroSpriteForGroup(currentWaveGroup);
    const heroSpriteKey = this.getEffectiveHeroSpriteKey(currentWaveGroup);
    const heroSprite = this.heroSprites.get(heroSpriteKey);
    if (!heroSprite?.complete || heroSprite.naturalWidth === 0) return null;

    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const tuning = this._getBossWaveHeroPortraitTuning(currentWaveGroup);
    const imageAspectRatio = heroSprite.naturalWidth / heroSprite.naturalHeight;
    const imageWidth = canvasWidth * 0.3 * (this.heroPowerSizeScale || 1) * tuning.scaleMult;
    const imageHeight = imageWidth / imageAspectRatio;
    const casting = this._getHeroCastingAnimationValues();
    const visibleHeight = imageHeight * casting.visibleFraction;
    const pulseOffset = casting.suppressPulse
      ? 0
      : Math.sin((this.bossPulseTime || 0) * Math.PI * 2 * 0.5) * 10;
    const revealOffsetY = this._getHeroPlacementRevealOffsetY(imageHeight);
    const overflowX = imageWidth * 0.2;
    const canvasRect = this.canvas.getBoundingClientRect();
    const x = Math.max(0, (this.heroPowerLeftViewportPx || 140) + tuning.offsetX - canvasRect.left) - overflowX + casting.xOffset;
    const y = canvasHeight - visibleHeight + pulseOffset + revealOffsetY + (this.heroPowerVerticalOffsetPx || 0) + tuning.offsetY;

    return {
      canvasWidth,
      canvasHeight,
      imageWidth,
      imageHeight,
      visibleHeight,
      x,
      y,
      pulseOffset,
      scale: casting.scale,
    };
  }

  startHeroPlacementReveal() {
    this.heroPlacementRevealStartMs = Date.now();
    this._heroPlacementRevealOffsetY = 0;
    this.heroNameplateRevealStartMs = null;
    this._heroNameplatesAwaitStart = true;
  }

  resetHeroPlacementReveal() {
    this.heroPlacementRevealStartMs = null;
    this._heroPlacementRevealOffsetY = 0;
    this.heroNameplateRevealStartMs = null;
    this._heroNameplatesAwaitStart = false;
  }

  /** Hide hex map until {@link startMapReveal} (wave 1 of a group, before START PLACEMENT). */
  hideMapUntilReveal() {
    this.mapAwaitingReveal = true;
    this.mapRevealStartMs = null;
    this._endMapPathIntro();
  }

  /** The next {@link startMapReveal} also builds the paths out and ignites the spawners. */
  armMapPathIntro() {
    this._pathIntroArmed = true;
  }

  /** Begin hex-map fade-in (background art remains at full opacity). */
  startMapReveal() {
    this.mapAwaitingReveal = true;
    this.mapRevealStartMs = Date.now();
    if (this._pathIntroArmed) this._startMapPathIntro();
  }

  resetMapReveal() {
    this.mapAwaitingReveal = false;
    this.mapRevealStartMs = null;
    this._pathIntroArmed = false;
    this._endMapPathIntro();
  }

  /** Hide map for Timepiece rewind until {@link startMapReveal}. */
  beginTimepieceRewindCinematic() {
    this.hideMapUntilReveal();
  }

  endTimepieceRewindCinematic() {
    this.resetMapReveal();
  }

  /**
   * @returns {number} 0–1 alpha for map-layer draws (grid, towers, items, map FX).
   */
  getMapRevealAlpha() {
    if (this.mapAwaitingReveal && this.mapRevealStartMs == null) return 0;
    if (this.mapRevealStartMs == null) return 1;

    const elapsed = (Date.now() - this.mapRevealStartMs) / 1000;
    const duration = this.mapRevealDurationSec ?? 3;
    const t = Math.min(elapsed / duration, 1);
    if (t >= 1) {
      this.mapAwaitingReveal = false;
      this.mapRevealStartMs = null;
      return 1;
    }
    return 1 - (1 - t) ** 2;
  }

  /**
   * Hex-shaped reveal sweep expanding from the Ancient Grove while the map fades in.
   * Screen-space (zoom-aware) so it can clip the map layer before the world transform.
   * @returns {{ cx: number, cy: number, radius: number, frontierAlpha: number } | null}
   */
  getMapRevealSweep() {
    if (this.mapRevealStartMs == null) return null;
    const duration = this.mapRevealDurationSec ?? 3;
    const t = Math.min((Date.now() - this.mapRevealStartMs) / 1000 / duration, 1);
    const sweepT = Math.min(t / 0.7, 1);
    if (sweepT >= 1) return null;
    const eased = 1 - (1 - sweepT) ** 3;
    const hexR = CONFIG.HEX_RADIUS;
    const ringCount = Math.floor((CONFIG.MAP_SIZE ?? 21) / 2);
    const maxRadius = Math.sqrt(3) * ringCount * hexR + hexR * 2.5;
    const z = this.getMapZoom();
    const { x: cx, y: cy } = this.worldToScreen(0, 0);
    return {
      cx,
      cy,
      radius: Math.max(1, eased * maxRadius * z),
      frontierAlpha: Math.min(1, sweepT * 6) * (1 - sweepT ** 2),
    };
  }

  /** @param {{ cx: number, cy: number, radius: number }} sweep */
  _traceMapRevealHex(sweep) {
    const { cx, cy, radius } = sweep;
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const x = cx + radius * Math.cos(a);
      const y = cy + radius * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /** Clip subsequent map-layer draws to the reveal hex (call inside a save/restore). */
  clipMapRevealSweep(sweep) {
    this._traceMapRevealHex(sweep);
    this.ctx.clip();
  }

  /** Glowing water-blue frontier on the reveal hex edge. */
  drawMapRevealFrontier(sweep) {
    if (!sweep || sweep.frontierAlpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = sweep.frontierAlpha;
    ctx.lineJoin = 'round';
    this._traceMapRevealHex(sweep);
    ctx.strokeStyle = 'rgba(92, 184, 255, 0.22)';
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 205, 255, 0.55)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(235, 250, 255, 0.95)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  /** Snapshot the planned paths and spawners into a timed build-out (see {@link PATH_INTRO}). */
  _startMapPathIntro() {
    this._pathIntroArmed = false;
    this._endMapPathIntro();
    const gs = this.gameState;
    const gridSystem = gs?.gridSystem;
    const pathSystem = gs?.pathSystem;
    const paths = pathSystem?.currentPaths;
    if (!gridSystem || !Array.isArray(paths)) return;

    const T = PATH_INTRO;
    const hiddenKeys = new Set();
    const lanes = [];
    const grove = this._buildGroveIntro(gridSystem);
    let laneStart = grove ? grove.outlineSec + GROVE_INTRO.pathLeadSec : T.firstPathDelaySec;
    let pathsEnd = 0;
    for (let p = 0; p < paths.length; p++) {
      const path = paths[p];
      const n = Array.isArray(path) ? path.length : 0;
      if (!n) continue;
      const dur = Math.min(T.pathMaxSec, Math.max(T.pathMinSec, T.pathBaseSec + n * T.pathPerHexSec));
      const weights = new Array(n);
      let total = 0;
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) : 1;
        weights[i] = 1 + (T.slowdown - 1) * u * u;
        total += weights[i];
      }
      const span = total - weights[0] || 1;
      const hexes = new Array(n);
      let acc = 0;
      for (let i = 0; i < n; i++) {
        const { q, r } = path[i];
        const key = `${q},${r}`;
        hiddenKeys.add(key);
        const { x, y } = axialToPixel(q, r);
        hexes[i] = { q, r, key, x, y, t: laneStart + (dur * acc) / span, played: false };
        acc += weights[i + 1] || 0;
      }

      let parent = null;
      const neighbors = getNeighbors(path[0].q, path[0].r);
      for (let k = 0; k < neighbors.length; k++) {
        if (gridSystem.getHex(neighbors[k].q, neighbors[k].r)?.isTown) {
          parent = axialToPixel(neighbors[k].q, neighbors[k].r);
          break;
        }
      }
      if (!parent) parent = axialToPixel(0, 0);

      const color = pathSystem.getPathColor?.(p) || CONFIG.COLOR_PATH;
      const end = hexes[n - 1].t + T.flipSec;
      lanes.push({
        color,
        glow: this._makePathIntroGlowSprite(color),
        hexes,
        parent,
        end,
        landedSet: new Set(),
        outline: null,
        outlineCount: 0,
      });
      pathsEnd = Math.max(pathsEnd, end);
      laneStart += dur * T.nextPathAtFrac;
    }

    // Spawners ignite clockwise from north once every lane has landed.
    const center = axialToPixel(0, 0);
    const TAU = Math.PI * 2;
    const spawnerList = (gs.fireSpawnerSystem?.getAllSpawners?.() || []).map((sp) => {
      const { x, y } = axialToPixel(sp.q, sp.r);
      const ang = (Math.atan2(y - center.y, x - center.x) + Math.PI / 2 + TAU) % TAU;
      return { q: sp.q, r: sp.r, x, y, ang, t: 0, played: false, glow: null };
    });
    spawnerList.sort((a, b) => a.ang - b.ang);
    const spawners = new Map();
    let end = pathsEnd;
    spawnerList.forEach((sp, i) => {
      sp.t = pathsEnd + T.spawnerLeadSec + i * T.spawnerGapSec;
      const hex = gridSystem.getHex(sp.q, sp.r);
      sp.glow = this._makePathIntroGlowSprite(hex ? getSpawnerDrawColor(hex) : CONFIG.COLOR_FIRE_CINDER);
      spawners.set(`${sp.q},${sp.r}`, sp);
      end = Math.max(end, sp.t + T.spawnerRiftSec + T.spawnerFxSec);
    });

    if (!lanes.length && !spawners.size) return;
    if (grove) end = Math.max(end, grove.fxEnd);

    // Same grove silhouette the map keeps after the intro, including the open edge where a path leaves.
    const groveOutline = this._getPathSilhouetteOutlines(gridSystem).find((outline) => outline.pathIndex < 0)?.path || null;

    const lastSpawner = spawnerList[spawnerList.length - 1];
    const itemsAtSec = (lastSpawner ? lastSpawner.t + T.spawnerRiftSec : pathsEnd) + T.itemLeadSec;

    this.pathIntro = {
      startMs: Date.now(),
      end,
      itemsAtSec,
      lanes,
      hiddenKeys,
      spawners,
      groveOutline,
      grove,
      sequential: this._getPathSequentialNeighborKeys(),
    };
  }

  /** Seed, roots, sprouting tiles, tree, leaves and pollen for the grove awakening (see {@link GROVE_INTRO}). */
  _buildGroveIntro(gridSystem) {
    const G = GROVE_INTRO;
    const towns = gridSystem.getAllTownHexes?.() || [];
    if (!towns.length) return null;
    const R = CONFIG.HEX_RADIUS;
    const TAU = Math.PI * 2;
    const c = axialToPixel(0, 0);
    let center = null;
    const ring = [];
    for (const hex of towns) {
      const { x, y } = axialToPixel(hex.q, hex.r);
      const tile = { q: hex.q, r: hex.r, x, y, at: 0, dir: 1, variation: this.getHexVariation(hex.q, hex.r, 5) };
      if (hex.q === 0 && hex.r === 0) {
        tile.at = G.centerPopAt;
        center = tile;
      } else {
        tile.ang = (Math.atan2(y - c.y, x - c.x) + Math.PI / 2 + TAU) % TAU;
        ring.push(tile);
      }
    }
    ring.sort((a, b) => a.ang - b.ang);
    ring.forEach((tile, i) => {
      tile.at = G.ringPopAt + i * G.ringGapSec;
      tile.dir = i % 2 ? -1 : 1;
    });
    const tiles = center ? [center, ...ring] : ring;

    const roots = [];
    for (const tile of ring) {
      const dx = tile.x - c.x;
      const dy = tile.y - c.y;
      const main = buildFractalBolt(0, 0, dx * 1.3, dy * 1.3, 4, 0.14);
      roots.push(main);
      const m = Math.floor(main.length / 4);
      const bx = main[m * 2];
      const by = main[m * 2 + 1];
      const side = Math.atan2(dy, dx) + (Math.random() < 0.5 ? -0.8 : 0.8);
      roots.push(buildFractalBolt(bx, by, bx + Math.cos(side) * R * 0.75, by + Math.sin(side) * R * 0.75, 3, 0.2));
    }

    const leaves = [];
    for (const tile of tiles) {
      const count = tile === center ? 12 : 7;
      for (let i = 0; i < count; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
        const v = 60 + Math.random() * 110;
        leaves.push({
          x: tile.x,
          y: tile.y,
          at: tile.at + Math.random() * 0.06,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          spin: (Math.random() - 0.5) * 14,
          rot: Math.random() * TAU,
          size: 3 + Math.random() * 3.5,
          life: 0.8 + Math.random() * 0.5,
          color: ['#3fdc6a', '#7cf27a', '#b8f56b', '#2fb85a'][i % 4],
        });
      }
    }

    const outlineSec = G.traceAt + G.traceSec;
    const pollen = [];
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * TAU;
      const d = Math.sqrt(Math.random()) * R * 2;
      pollen.push({
        x: c.x + Math.cos(a) * d,
        y: c.y + Math.sin(a) * d * 0.85,
        at: outlineSec - 0.25 + Math.random() * 0.7,
        rise: 28 + Math.random() * 46,
        sway: Math.random() * TAU,
        size: 5 + Math.random() * 7,
        life: 0.9 + Math.random() * 0.7,
        gold: i % 3 === 0,
      });
    }

    const lastRing = ring[ring.length - 1];
    const doneSec = Math.max(G.treeAt + G.treeSec, (lastRing ? lastRing.at : G.centerPopAt) + G.popSec);
    return {
      x: c.x,
      y: c.y,
      center,
      tiles,
      roots,
      leaves,
      pollen,
      doneSec,
      outlineSec,
      fxEnd: outlineSec + G.pollenSec + 0.8,
      perimeter: R * 18,
      glow: this._makePathIntroGlowSprite(G.color),
      goldGlow: this._makePathIntroGlowSprite(G.gold),
    };
  }

  _strokeGroveIntroLayers(layers, baseAlpha, fade) {
    const ctx = this.ctx;
    for (const [w, color, a] of layers) {
      ctx.globalAlpha = baseAlpha * a * fade;
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }

  _drawGroveIntroTile(tile, t, baseAlpha) {
    const G = GROVE_INTRO;
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    const k = introClamp01((t - tile.at) / G.popSec);
    const out = introEaseOutCubic(k);
    const s = Math.max(0.001, introEaseOutBack(k));
    const sx = tile.x + this.offsetX;
    const sy = tile.y + this.offsetY;
    const bg = this.getHexBackgroundSprite('town_ring', tile.variation);

    ctx.save();
    ctx.globalAlpha = baseAlpha * Math.min(1, k * 4);
    ctx.translate(sx, sy + (1 - out) * 16);
    ctx.rotate((1 - out) * 0.55 * tile.dir);
    ctx.scale(s, s);
    ctx.translate(-sx, -sy);
    if (tile.q === 0 && tile.r === 0) this.drawHex(sx, sy, CONFIG.COLOR_TOWN, null, 0);
    this.drawHex(sx, sy, CONFIG.COLOR_TOWN, null, 0, bg);
    if (k < 1) {
      ctx.globalCompositeOperation = 'lighter';
      this._tracePathIntroHex(sx, sy, R - 1);
      this._strokeGroveIntroLayers([[8, GROVE_INTRO.color, 0.45], [2, '#ffffff', 0.9]], baseAlpha, (1 - k) * (1 - k));
    }
    ctx.restore();
  }

  _drawGroveIntroTree(grove, t, baseAlpha) {
    const G = GROVE_INTRO;
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    const sprite = this.getItemSprite('town.png');
    if (!grove.center || !sprite.complete || !sprite.naturalWidth) return;
    const k = introClamp01((t - G.treeAt) / G.treeSec);
    const sx = grove.center.x + this.offsetX;
    const sy = grove.center.y + this.offsetY;
    const h = (sprite.naturalHeight / sprite.naturalWidth) * R * 1.5 * 1.1 * 1.05;
    const baseY = sy - 3 + h / 2;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gs = R * 2.6 * (0.6 + 0.6 * k);
    ctx.globalAlpha = baseAlpha * 0.7 * Math.sin(Math.PI * k);
    ctx.drawImage(grove.goldGlow, sx - gs / 2, baseY - gs * 0.6, gs, gs);
    ctx.restore();

    const sY = Math.max(0.001, introEaseOutBack(k));
    const sX = 1 - 0.38 * (1 - introEaseOutCubic(k)) + 0.07 * Math.sin(k * Math.PI * 3) * (1 - k);
    ctx.save();
    ctx.globalAlpha = baseAlpha;
    ctx.translate(sx, baseY);
    ctx.scale(sX, sY);
    ctx.translate(-sx, -baseY);
    this.drawTownCenterGraphic(grove.center, sx, sy);
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) {
      const u = k * 1.4 - i * 0.04;
      if (u <= 0 || u >= 1) continue;
      const a = i * 2.4 + u * 7;
      const rad = R * (0.75 - 0.35 * u);
      const px = sx + Math.cos(a) * rad;
      const py = baseY - u * h * 1.1 + Math.sin(a) * rad * 0.3;
      const size = 9 * (1 - u * 0.5);
      ctx.globalAlpha = baseAlpha * Math.sin(Math.PI * u);
      ctx.drawImage(i % 2 ? grove.goldGlow : grove.glow, px - size / 2, py - size / 2, size, size);
    }
    ctx.restore();
  }

  /** Seed falls, roots race out, tiles sprout clockwise, the tree grows, the rim is traced, then a bloom. */
  _drawGroveIntro(intro, t, revealAlpha) {
    const G = GROVE_INTRO;
    const grove = intro.grove;
    if (t > grove.fxEnd) return;
    // The map fades in around the grove: its light outshines the reveal, and the grown
    // tiles settle to the reveal alpha before the normal grove draw takes over.
    const baseAlpha = Math.min(1, revealAlpha * 3);
    const handoff = introEaseInOutCubic(introClamp01((t - (grove.doneSec - 0.4)) / 0.4));
    const tileAlpha = baseAlpha + (revealAlpha - baseAlpha) * handoff;
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    const cx = grove.x + this.offsetX;
    const cy = grove.y + this.offsetY;
    const white = this._getPathIntroWhiteGlow();
    const hidden = t < grove.doneSec;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (t < G.landSec) {
      const k = introClamp01((t - G.seedStartSec) / (G.landSec - G.seedStartSec));
      const sigil = introEaseInCubic(k);
      this._tracePathIntroHex(cx, cy, R * (1.25 - 0.3 * sigil));
      this._strokeGroveIntroLayers([[6, G.color, 0.25], [1.4, G.gold, 0.7]], baseAlpha, sigil);
      const pool = R * 2.4 * (0.5 + 0.5 * sigil);
      ctx.globalAlpha = baseAlpha * 0.45 * sigil;
      ctx.drawImage(grove.glow, cx - pool / 2, cy - pool / 2, pool, pool);

      const sy = cy - G.seedHeight * (1 - introEaseInCubic(k));
      const trail = Math.min(140, 30 + 160 * k);
      const grad = ctx.createLinearGradient(cx, sy - trail, cx, sy);
      grad.addColorStop(0, 'rgba(88,255,138,0)');
      grad.addColorStop(1, 'rgba(225,255,215,1)');
      ctx.beginPath();
      ctx.moveTo(cx, sy - trail);
      ctx.lineTo(cx, sy);
      ctx.strokeStyle = grad;
      ctx.globalAlpha = baseAlpha * 0.35 * Math.min(1, k * 3);
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.globalAlpha = baseAlpha * Math.min(1, k * 3);
      ctx.lineWidth = 2.2;
      ctx.stroke();
      for (let j = 1; j <= 6; j++) {
        const my = sy - j * 20;
        const mx = cx + Math.sin(t * 13 + j * 1.9) * (4 + j * 1.6);
        const ms = 8 - j * 0.8;
        ctx.globalAlpha = baseAlpha * (1 - j / 7) * Math.min(1, k * 3);
        ctx.drawImage(j % 2 ? grove.goldGlow : grove.glow, mx - ms / 2, my - ms / 2, ms, ms);
      }
      const seed = 34 + 14 * k;
      const pulse = 1 + 0.12 * Math.sin(t * 40);
      ctx.globalAlpha = baseAlpha * 0.35 * Math.min(1, k * 4);
      ctx.drawImage(grove.goldGlow, cx - seed * 2, sy - seed * 2, seed * 4, seed * 4);
      ctx.globalAlpha = baseAlpha * Math.min(1, k * 4);
      ctx.drawImage(grove.glow, cx - seed * pulse, sy - seed * pulse, seed * 2 * pulse, seed * 2 * pulse);
      ctx.drawImage(white, cx - seed * 0.45, sy - seed * 0.45, seed * 0.9, seed * 0.9);
    }

    const landAge = t - G.landSec;
    if (landAge >= 0 && landAge < 0.75) {
      const u = landAge / 0.75;
      const flash = R * 3.4 * (0.7 + 0.5 * u);
      ctx.globalAlpha = baseAlpha * (1 - u) * (1 - u);
      ctx.drawImage(white, cx - flash / 2, cy - flash / 2, flash, flash);
      for (let i = 0; i < 2; i++) {
        const ru = introClamp01((landAge - i * 0.12) / 0.6);
        if (ru <= 0 || ru >= 1) continue;
        this._tracePathIntroHex(cx, cy, R * (0.5 + 2.9 * introEaseOutCubic(ru)));
        this._strokeGroveIntroLayers([[7, G.color, 0.4], [1.8, '#ffffff', 0.9]], baseAlpha, (1 - ru) * (1 - ru));
      }
    }

    if (landAge >= 0 && t < G.treeAt + G.treeSec) {
      const grow = introEaseOutCubic(introClamp01(landAge / G.rootsSec));
      const fade = 1 - introClamp01((t - (G.landSec + G.rootsSec)) / (G.treeAt + G.treeSec - G.landSec - G.rootsSec));
      ctx.beginPath();
      for (const root of grove.roots) {
        const n = root.length / 2;
        const shown = Math.max(2, Math.ceil(n * grow));
        this._strokeLightningPolyline(root, shown, cx, cy);
      }
      this._strokeGroveIntroLayers([[7, G.color, 0.35], [2.6, G.gold, 0.75], [1, '#ffffff', 0.9]], baseAlpha, fade);
    }
    ctx.restore();

    if (hidden) {
      ctx.save();
      for (const tile of grove.tiles) {
        if (t >= tile.at) this._drawGroveIntroTile(tile, t, tileAlpha);
      }
      ctx.restore();
      if (t >= G.treeAt) this._drawGroveIntroTree(grove, t, tileAlpha);
    }

    ctx.save();
    for (const leaf of grove.leaves) {
      const age = t - leaf.at;
      if (age <= 0 || age >= leaf.life) continue;
      const u = age / leaf.life;
      const px = leaf.x + this.offsetX + leaf.vx * age * (1 - age * 0.45) + Math.sin(age * 6 + leaf.rot) * 5;
      const py = leaf.y + this.offsetY + leaf.vy * age + 120 * age * age;
      ctx.globalAlpha = baseAlpha * (1 - u * u);
      ctx.fillStyle = leaf.color;
      ctx.beginPath();
      ctx.ellipse(px, py, leaf.size, leaf.size * 0.45, leaf.rot + leaf.spin * age, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const outline = intro.groveOutline;
    const traceK = (t - G.traceAt) / G.traceSec;
    if (outline && traceK > 0) {
      ctx.save();
      ctx.translate(this.offsetX, this.offsetY);
      if (traceK < 1) {
        const L = grove.perimeter * 1.02;
        ctx.setLineDash([L * introEaseInOutCubic(traceK), L]);
        for (const [w, color, a] of [[12, G.color, 0.35], [4, G.color, 0.85], [1.6, '#ffffff', 1]]) {
          ctx.globalAlpha = baseAlpha * a;
          ctx.strokeStyle = color;
          ctx.lineWidth = w;
          ctx.stroke(outline);
        }
      } else {
        const u = introClamp01((t - grove.outlineSec) / G.bloomSec);
        const f = (1 - u) * (1 - u);
        for (const [w, color, a] of [[16, G.color, 0.4], [5, G.gold, 0.6], [1.8, '#ffffff', 0.9]]) {
          ctx.globalAlpha = baseAlpha * a * f;
          ctx.strokeStyle = color;
          ctx.lineWidth = w;
          ctx.stroke(outline);
        }
      }
      ctx.restore();
    }

    const bloomAge = t - grove.outlineSec;
    if (bloomAge >= 0 && bloomAge < G.bloomSec) {
      const u = bloomAge / G.bloomSec;
      const big = R * 7 * (0.7 + 0.4 * u);
      ctx.globalAlpha = baseAlpha * 0.5 * (1 - u) * (1 - u);
      ctx.drawImage(grove.glow, cx - big / 2, cy - big / 2, big, big);
      ctx.globalAlpha = baseAlpha * 0.35 * (1 - u) * (1 - u);
      ctx.drawImage(grove.goldGlow, cx - big / 4, cy - big / 4, big / 2, big / 2);
      for (let i = 0; i < 2; i++) {
        const ru = introClamp01((bloomAge - i * 0.14) / (G.bloomSec * 0.8));
        if (ru <= 0 || ru >= 1) continue;
        this._tracePathIntroHex(cx, cy, R * (2.4 + 3.4 * introEaseOutCubic(ru)));
        this._strokeGroveIntroLayers([[8, G.color, 0.32], [2, G.gold, 0.8], [1, '#ffffff', 0.7]], baseAlpha, (1 - ru) * (1 - ru));
      }
    }

    for (const p of grove.pollen) {
      const age = t - p.at;
      if (age <= 0 || age >= p.life) continue;
      const u = age / p.life;
      const px = p.x + this.offsetX + Math.sin(p.sway + age * 2.6) * 7;
      const py = p.y + this.offsetY - age * p.rise;
      const size = p.size * (1 - u * 0.4);
      ctx.globalAlpha = baseAlpha * Math.sin(Math.PI * u) * 0.9;
      ctx.drawImage(p.gold ? grove.goldGlow : grove.glow, px - size / 2, py - size / 2, size, size);
    }
    ctx.restore();
  }

  _getGroveIntroTime() {
    const intro = this.pathIntro;
    return intro?.grove ? (Date.now() - intro.startMs) / 1000 : -1;
  }

  /** Grove tiles, tree and HP bar stay off the map until the awakening has grown them. */
  _isGroveIntroHidden() {
    const grove = this.pathIntro?.grove;
    return !!grove && this._getGroveIntroTime() < grove.doneSec;
  }

  /** The grove's green silhouette waits for the traced outline to close. */
  _isGroveOutlineHeld() {
    const grove = this.pathIntro?.grove;
    return !!grove && this._getGroveIntroTime() < grove.outlineSec;
  }

  _endMapPathIntro() {
    this.pathIntro = null;
  }

  /** Drop a finished intro before the grid draws, so the settled paths take over on the same frame. */
  _expireMapPathIntro() {
    const intro = this.pathIntro;
    if (!intro) return;
    if ((Date.now() - intro.startMs) / 1000 >= intro.end) this._endMapPathIntro();
  }

  /** Seconds into the live intro, or -1 (and the intro is cleared) once it has played out. */
  _getPathIntroTime() {
    const intro = this.pathIntro;
    if (!intro) return -1;
    const t = (Date.now() - intro.startMs) / 1000;
    if (t >= intro.end) {
      this._endMapPathIntro();
      return -1;
    }
    return t;
  }

  /** Seconds since this spawner's entrance began, or null when no intro is holding it. */
  _getSpawnerIntroAge(q, r) {
    const intro = this.pathIntro;
    if (!intro || !intro.spawners.size) return null;
    const sp = intro.spawners.get(`${q},${r}`);
    if (!sp) return null;
    return (Date.now() - intro.startMs) / 1000 - sp.t;
  }

  /** Vents, rings and embers stay off until the spawner sprite is most of the way in. */
  _isSpawnerIntroPending(q, r) {
    const age = this._getSpawnerIntroAge(q, r);
    return age !== null && age < PATH_INTRO.spawnerRiftSec + PATH_INTRO.spawnerPopSec * 0.5;
  }

  /** Radial glow in `color` with a white-hot core (alpha falloff baked in, tinted via source-in). */
  _makePathIntroGlowSprite(color) {
    const size = 128;
    const half = size / 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    if (!g) return canvas;
    const falloff = g.createRadialGradient(half, half, 0, half, half, half);
    falloff.addColorStop(0, 'rgba(255,255,255,1)');
    falloff.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    falloff.addColorStop(0.7, 'rgba(255,255,255,0.14)');
    falloff.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = falloff;
    g.fillRect(0, 0, size, size);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, size, size);
    g.globalCompositeOperation = 'lighter';
    const core = g.createRadialGradient(half, half, 0, half, half, half * 0.32);
    core.addColorStop(0, 'rgba(255,255,255,0.95)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = core;
    g.fillRect(0, 0, size, size);
    return canvas;
  }

  _getPathIntroWhiteGlow() {
    if (!this._pathIntroWhiteGlow) this._pathIntroWhiteGlow = this._makePathIntroGlowSprite('#ffffff');
    return this._pathIntroWhiteGlow;
  }

  _tracePathIntroHex(cx, cy, radius) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(cx + radius * INTRO_HEX_COS[0], cy + radius * INTRO_HEX_SIN[0]);
    for (let i = 1; i < 6; i++) ctx.lineTo(cx + radius * INTRO_HEX_COS[i], cy + radius * INTRO_HEX_SIN[i]);
    ctx.closePath();
  }

  _drawPathIntroTile(h, cx, cy, color) {
    const sprite = this.getHexBackgroundSprite('path', this.getHexVariation(h.q, h.r, 10));
    this.drawHex(cx, cy, color, null, 0, sprite, color);
  }

  _getPathIntroLaneOutline(gridSystem, lane, landed) {
    if (lane.outline && lane.outlineCount === landed) return lane.outline;
    const set = lane.landedSet;
    for (let i = lane.outlineCount; i < landed; i++) set.add(lane.hexes[i].key);
    const sequential = this.pathIntro.sequential;
    lane.outline = this._buildHexClusterOutlinePath(
      gridSystem,
      Array.from(set),
      (nq, nr, q, r) => {
        const nKey = `${nq},${nr}`;
        if (set.has(nKey)) return sequential.get(`${q},${r}`)?.has(nKey) === true;
        return !!gridSystem.getHex(nq, nr)?.isTown;
      },
      0,
      0
    );
    lane.outlineCount = landed;
    return lane.outline;
  }

  _playPathIntroSfx(key, options) {
    if (typeof window === 'undefined') return;
    window.AudioManager?.playSFX?.(key, options);
  }

  /**
   * Path build-out, drawn right after the grid: each hex hinge-flips out of its parent
   * (the previous path hex, or the grove), lands with a flash + ripple, and a glowing
   * spine/head leads each lane until it settles into the regular path silhouette.
   */
  drawMapPathIntro(gridSystem) {
    const t = this._getPathIntroTime();
    if (t < 0 || !gridSystem) return;
    const intro = this.pathIntro;
    const T = PATH_INTRO;
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    const ox = this.offsetX;
    const oy = this.offsetY;
    const baseAlpha = ctx.globalAlpha;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (intro.grove) {
      const tiles = intro.grove.tiles;
      for (let i = 0; i < tiles.length; i++) {
        const tile = tiles[i];
        if (tile.played || t < tile.at) continue;
        tile.played = true;
        if (t - tile.at < 0.15) {
          this._playPathIntroSfx('path_build', {
            playbackRate: 0.82 + 0.3 * (tiles.length > 1 ? i / (tiles.length - 1) : 0),
            maxConcurrent: 6,
            dedupeMs: 22,
          });
        }
      }
      this._drawGroveIntro(intro, t, baseAlpha);
    }

    for (let li = 0; li < intro.lanes.length; li++) {
      const lane = intro.lanes[li];
      const hexes = lane.hexes;
      const n = hexes.length;

      let shown = 0;
      while (shown < n && t >= hexes[shown].t) {
        const h = hexes[shown];
        if (!h.played) {
          h.played = true;
          // Skip the backlog after a hidden tab instead of firing every tick at once.
          if (t - h.t < 0.15) {
            this._playPathIntroSfx('path_build', {
              playbackRate: 0.92 + 0.26 * (n > 1 ? shown / (n - 1) : 1),
              maxConcurrent: 6,
              dedupeMs: 22,
            });
          }
        }
        shown++;
      }
      if (!shown) continue;
      let landed = 0;
      while (landed < shown && t >= hexes[landed].t + T.flipSec) landed++;

      for (let i = 0; i < landed; i++) {
        const h = hexes[i];
        const cx = h.x + ox;
        const cy = h.y + oy;
        const b = (t - h.t - T.flipSec) / T.settleSec;
        if (b < 1) {
          const s = 1 + 0.07 * Math.sin(Math.PI * b) * (1 - 0.5 * b);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(s, s);
          ctx.translate(-cx, -cy);
          this._drawPathIntroTile(h, cx, cy, lane.color);
          ctx.restore();
        } else {
          this._drawPathIntroTile(h, cx, cy, lane.color);
        }
      }

      const glowFade = 1 - introClamp01((t - lane.end) / T.spineFadeSec);
      if (landed) {
        const outline = this._getPathIntroLaneOutline(gridSystem, lane, landed);
        ctx.save();
        ctx.translate(ox, oy);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = baseAlpha;
        strokeGlowRim(ctx, outline, lane.color, 0.16 + 0.3 * glowFade);
        ctx.restore();
      }

      for (let i = landed; i < shown; i++) {
        const h = hexes[i];
        const a = introClamp01((t - h.t) / T.flipSec);
        const sx = -1 + 2 * introEaseInOutCubic(a);
        const p = i === 0 ? lane.parent : hexes[i - 1];
        const cx = h.x + ox;
        const cy = h.y + oy;
        const mx = (cx + p.x + ox) / 2;
        const my = (cy + p.y + oy) / 2;
        const ang = Math.atan2(h.y - p.y, h.x - p.x);
        const lift = 1 + 0.16 * Math.sin(Math.PI * a);
        const edgeShade = 1 - Math.abs(sx);

        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.scale(Math.abs(sx) < 0.001 ? 0.001 : sx, lift);
        ctx.rotate(-ang);
        ctx.translate(-mx, -my);
        if (sx < 0) {
          this._tracePathIntroHex(cx, cy, R);
          ctx.globalAlpha = baseAlpha * 0.92;
          ctx.fillStyle = lane.color;
          ctx.fill();
          ctx.globalAlpha = baseAlpha * (0.2 + 0.4 * edgeShade);
          ctx.fillStyle = '#000';
          ctx.fill();
          ctx.globalAlpha = baseAlpha;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          this._drawPathIntroTile(h, cx, cy, lane.color);
          this._tracePathIntroHex(cx, cy, R);
          if (edgeShade > 0.02) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = baseAlpha * 0.6 * edgeShade;
            ctx.fillStyle = lane.color;
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
          }
          ctx.globalAlpha = baseAlpha;
          ctx.strokeStyle = lane.color;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = lane.color;
      ctx.fillStyle = lane.color;
      for (let i = 0; i < landed; i++) {
        const h = hexes[i];
        const k = (t - h.t - T.flipSec) / T.landFxSec;
        if (k >= 1) continue;
        const fade = 1 - k;
        const cx = h.x + ox;
        const cy = h.y + oy;
        this._tracePathIntroHex(cx, cy, R);
        ctx.globalAlpha = baseAlpha * 0.5 * fade * fade;
        ctx.fill();
        this._tracePathIntroHex(cx, cy, R * (1 + 0.4 * introEaseOutCubic(k)));
        ctx.globalAlpha = baseAlpha * 0.8 * fade;
        ctx.lineWidth = 2.5 * fade + 0.5;
        ctx.stroke();
      }

      if (glowFade > 0) {
        let headX;
        let headY;
        ctx.beginPath();
        ctx.moveTo(lane.parent.x + ox, lane.parent.y + oy);
        for (let i = 0; i < shown - 1; i++) ctx.lineTo(hexes[i].x + ox, hexes[i].y + oy);
        {
          const h = hexes[shown - 1];
          const p = shown === 1 ? lane.parent : hexes[shown - 2];
          const e = introEaseInOutCubic(introClamp01((t - h.t) / T.flipSec));
          headX = p.x + (h.x - p.x) * e + ox;
          headY = p.y + (h.y - p.y) * e + oy;
          ctx.lineTo(headX, headY);
        }
        ctx.globalAlpha = baseAlpha * 0.32 * glowFade;
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.globalAlpha = baseAlpha * 0.65 * glowFade;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        const size = R * (2.3 + 0.3 * Math.sin(t * 17 + li));
        ctx.globalAlpha = baseAlpha * glowFade;
        ctx.drawImage(lane.glow, headX - size / 2, headY - size / 2, size, size);
      }

      const tk = (t - lane.end) / T.terminusFxSec;
      if (tk >= 0 && tk < 1) {
        const h = hexes[n - 1];
        const cx = h.x + ox;
        const cy = h.y + oy;
        const fade = 1 - tk;
        const size = R * 3.4 * (0.55 + 0.45 * introEaseOutCubic(tk));
        ctx.globalAlpha = baseAlpha * fade * fade;
        ctx.drawImage(lane.glow, cx - size / 2, cy - size / 2, size, size);
        ctx.strokeStyle = lane.color;
        for (let ring = 0; ring < 2; ring++) {
          const delay = ring * 0.2;
          const kk = (tk - delay) / (1 - delay);
          if (kk <= 0) continue;
          this._tracePathIntroHex(cx, cy, R * (1 + 1.5 * introEaseOutCubic(kk)));
          ctx.globalAlpha = baseAlpha * (1 - kk) * (ring ? 0.55 : 0.95);
          ctx.lineWidth = 3.5 * (1 - kk) + 0.5;
          ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = baseAlpha;
    }

    ctx.restore();
  }

  /**
   * Spawner entrance FX, drawn after the spawners: a counter-rotating rift collapses onto
   * the hex, then the spawner pops in (see {@link redrawAllSpawners}) behind a white-hot
   * flash, double shockwave and vertex rays.
   */
  drawMapPathIntroSpawnerFx(gridSystem) {
    const intro = this.pathIntro;
    if (!intro || !intro.spawners.size || !gridSystem) return;
    const t = (Date.now() - intro.startMs) / 1000;
    const T = PATH_INTRO;
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    const baseAlpha = ctx.globalAlpha;
    let index = 0;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    intro.spawners.forEach((sp) => {
      const i = index++;
      const age = t - sp.t;
      if (age < 0 || age > T.spawnerRiftSec + T.spawnerFxSec) return;
      const hex = gridSystem.getHex(sp.q, sp.r);
      if (!hex?.hasFireSpawner) return;

      if (age >= T.spawnerRiftSec && !sp.played) {
        sp.played = true;
        if (age - T.spawnerRiftSec < 0.15) {
          this._playPathIntroSfx(`spawner_build_${Math.floor(Math.random() * 3) + 1}`, {
            playbackRate: 0.97 + 0.03 * (i % 3),
            maxConcurrent: 4,
          });
        }
      }

      this._drawMapEntranceFx(
        sp.x + this.offsetX,
        sp.y + this.offsetY,
        age,
        getSpawnerDrawColor(hex),
        sp.glow,
        'rift',
        baseAlpha
      );
    });
    ctx.restore();
  }

  /**
   * One entrance burst (ctx already in 'lighter'). Every style gathers for
   * {@link PATH_INTRO.spawnerRiftSec}, then pops with a white-hot flash and double shockwave:
   * - rift (fire spawner): counter-rotating hexes collapse, embers spiral in, vertex rays.
   * - portal (dungeon entrance): spinning arcs + hex iris close in, droplets splash out.
   * - unearth (dig site): ground pulses ripple out, dust rises, debris arcs out and falls.
   */
  _drawMapEntranceFx(cx, cy, age, color, glow, style, baseAlpha) {
    const T = PATH_INTRO;
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    const TAU = Math.PI * 2;

    const strokeBloom = (alpha, width) => {
      ctx.globalAlpha = alpha * 0.3;
      ctx.lineWidth = width * 4;
      ctx.stroke();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.stroke();
    };

    if (age < T.spawnerRiftSec) {
      const u = age / T.spawnerRiftSec;
      const e = introEaseInCubic(u);
      const size = R * (0.7 + 2.1 * e);
      ctx.globalAlpha = baseAlpha * (0.2 + 0.8 * u);
      ctx.drawImage(glow, cx - size / 2, cy - size / 2, size, size);
      ctx.strokeStyle = color;

      if (style === 'unearth') {
        // Three quick ground pulses push outward from the hex centre.
        for (let p = 0; p < 3; p++) {
          const pu = u * 1.6 - p * 0.3;
          if (pu <= 0 || pu >= 1) continue;
          this._tracePathIntroHex(cx, cy, R * (0.25 + 1.05 * introEaseOutCubic(pu)));
          strokeBloom(baseAlpha * (1 - pu) * 0.9, 1.5 + 2 * (1 - pu));
        }
        const mote = R * 0.26;
        for (let m = 0; m < 9; m++) {
          const phase = (u * 1.4 + m * 0.37) % 1;
          const mx = cx + Math.sin(m * 2.3) * R * 0.75;
          const my = cy + R * 0.45 - phase * R * 1.5;
          ctx.globalAlpha = baseAlpha * Math.sin(Math.PI * phase) * Math.min(1, u * 2);
          ctx.drawImage(glow, mx - mote / 2, my - mote / 2, mote, mote);
        }
        return;
      }

      for (let ring = 0; ring < 2; ring++) {
        const from = ring ? 1.9 : 2.8;
        const radius = R * (from + (1 - from) * e);
        const rot = (ring ? -1 : 1) * (1 - e) * Math.PI * 0.7;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        if (style === 'portal' && ring === 0) {
          ctx.beginPath();
          for (let s = 0; s < 3; s++) {
            const a0 = s * (TAU / 3) + u * 5;
            ctx.moveTo(Math.cos(a0) * radius, Math.sin(a0) * radius);
            ctx.arc(0, 0, radius, a0, a0 + 1.25);
          }
        } else {
          this._tracePathIntroHex(0, 0, radius);
        }
        ctx.restore();
        strokeBloom(baseAlpha * u * (ring ? 0.65 : 1), 1.5 + 2.5 * e);
      }

      const mote = R * (0.32 + 0.2 * e);
      const spin = style === 'portal' ? -1 : 1;
      ctx.globalAlpha = baseAlpha * Math.min(1, u * 1.6);
      for (let m = 0; m < 10; m++) {
        const a = spin * ((m / 10) * TAU + (1 - e) * 2.4) + (m % 2) * 0.3;
        const rad = R * (0.15 + (2.6 + (m % 3) * 0.25) * (1 - e));
        ctx.drawImage(glow, cx + Math.cos(a) * rad - mote / 2, cy + Math.sin(a) * rad - mote / 2, mote, mote);
      }
      return;
    }

    const k = (age - T.spawnerRiftSec) / T.spawnerFxSec;
    if (k >= 1) return;
    const fade = 1 - k;
    const e = introEaseOutCubic(k);

    const flash = R * (1.6 + 2.8 * e);
    ctx.globalAlpha = baseAlpha * fade * fade;
    ctx.drawImage(this._getPathIntroWhiteGlow(), cx - flash / 2, cy - flash / 2, flash, flash);
    const glowSize = R * (2.6 + 2.4 * e);
    ctx.globalAlpha = baseAlpha * fade;
    ctx.drawImage(glow, cx - glowSize / 2, cy - glowSize / 2, glowSize, glowSize);

    for (let ring = 0; ring < 2; ring++) {
      const delay = ring * 0.14;
      const kk = (k - delay) / (1 - delay);
      if (kk <= 0) continue;
      this._tracePathIntroHex(cx, cy, R * (1 + 2.1 * introEaseOutCubic(kk)));
      ctx.strokeStyle = ring ? '#ffffff' : color;
      strokeBloom(baseAlpha * (1 - kk) * (ring ? 0.55 : 1), 4 * (1 - kk) + 0.6);
    }

    if (style === 'rift') {
      if (k < 0.7) {
        const rk = k / 0.7;
        const re = introEaseOutCubic(rk);
        ctx.beginPath();
        for (let v = 0; v < 6; v++) {
          const r0 = R * (0.75 + 1.1 * re);
          const r1 = R * (1.05 + 2.3 * re);
          ctx.moveTo(cx + r0 * INTRO_HEX_COS[v], cy + r0 * INTRO_HEX_SIN[v]);
          ctx.lineTo(cx + r1 * INTRO_HEX_COS[v], cy + r1 * INTRO_HEX_SIN[v]);
        }
        const rayWidth = 3 * (1 - rk) + 0.5;
        ctx.strokeStyle = color;
        ctx.globalAlpha = baseAlpha * (1 - rk) * 0.35;
        ctx.lineWidth = rayWidth * 3.5;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = baseAlpha * (1 - rk);
        ctx.lineWidth = rayWidth;
        ctx.stroke();
      }
      return;
    }

    // Splash droplets (portal) or debris (unearth): up-and-out arcs that fall away.
    const count = style === 'portal' ? 12 : 10;
    const lift = style === 'portal' ? 1.3 : 0.9;
    const reach = style === 'portal' ? 2.3 : 1.9;
    for (let m = 0; m < count; m++) {
      const a = (m / count) * TAU + (m % 3) * 0.21;
      const dist = R * (reach + (m % 3) * 0.35) * e;
      const px = cx + Math.cos(a) * dist;
      const py = cy + Math.sin(a) * dist * 0.62 + R * (1.7 * k * k - lift * k);
      const size = R * (style === 'portal' ? 0.3 : 0.36) * (1 - 0.6 * k);
      ctx.globalAlpha = baseAlpha * fade;
      ctx.drawImage(m % 4 === 0 ? this._getPathIntroWhiteGlow() : glow, px - size / 2, py - size / 2, size, size);
    }
  }

  /**
   * Overshoot scale-in for a sprite once its entrance gathers. Pushes a ctx state that the
   * caller must pop with ctx.restore() when this returns true.
   * @param {number} age seconds since the entrance began
   * @param {{ twist?: number, drop?: number }} [opts]
   */
  _pushMapEntrancePop(cx, cy, age, opts = {}) {
    const popT = (age - PATH_INTRO.spawnerRiftSec) / PATH_INTRO.spawnerPopSec;
    if (!(popT < 1)) return false;
    const ctx = this.ctx;
    const s = Math.max(0.001, introEaseOutBack(introClamp01(popT)));
    const settle = 1 - introEaseOutCubic(introClamp01(popT));
    ctx.save();
    ctx.globalAlpha *= introClamp01(popT * 4);
    ctx.translate(cx, cy - (opts.drop || 0) * settle);
    ctx.rotate((opts.twist || 0) * settle);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
    return true;
  }

  // ── Dungeon entrance / dig site entrances ─────────────────────────────

  /** Live spawns made while a placement screen covers the map wait for {@link releaseMapItemEntrances}. */
  holdMapItemEntrances() {
    this._mapItemEntranceHold = true;
  }

  /**
   * Map is on stage: queue every waiting entrance — after the fire spawners during the
   * wave-group intro, otherwise right away. Dungeon entrances go first, then dig sites.
   */
  releaseMapItemEntrances() {
    this._mapItemEntranceHold = false;
    const entries = this._mapItemEntrances;
    if (!entries || !entries.size) return;
    const pending = [];
    entries.forEach((entry) => {
      if (entry.startMs == null && entry.introSec == null) pending.push(entry);
    });
    if (!pending.length) return;
    pending.sort((a, b) => (a.kind === b.kind ? a.seq - b.seq : a.kind === 'dungeon' ? -1 : 1));

    const T = PATH_INTRO;
    const intro = this.pathIntro;
    if (intro) {
      const introNow = (Date.now() - intro.startMs) / 1000;
      const base = Math.max(intro.itemsAtSec ?? 0, introNow + T.itemLiveLeadSec);
      pending.forEach((entry, i) => {
        entry.introSec = base + i * T.itemGapSec;
        entry.startMs = intro.startMs + entry.introSec * 1000;
      });
      intro.end = Math.max(intro.end, base + (pending.length - 1) * T.itemGapSec + T.spawnerRiftSec + T.spawnerFxSec);
      return;
    }
    const now = Date.now();
    pending.forEach((entry, i) => {
      entry.startMs = now + (T.itemLiveLeadSec + i * T.itemGapSec) * 1000;
    });
  }

  /**
   * A dungeon entrance or dig site just spawned live (not from a save or rewind).
   * @param {'dungeon'|'dig'} kind
   * @param {{ id: string, q: number, r: number }} item
   */
  noteMapItemSpawn(kind, item) {
    if (!item?.id) return;
    if (!this._mapItemEntrances) this._mapItemEntrances = new Map();
    const { x, y } = axialToPixel(item.q, item.r);
    this._mapItemEntranceSeq = (this._mapItemEntranceSeq || 0) + 1;
    this._mapItemEntrances.set(item.id, {
      kind,
      id: item.id,
      x,
      y,
      seq: this._mapItemEntranceSeq,
      startMs: null,
      introSec: null,
      played: false,
    });
    const onStage = !this._mapItemEntranceHold || !!this.gameState?.wave?.isActive;
    if (onStage) this.releaseMapItemEntrances();
  }

  _getMapItemEntranceGlow(kind) {
    if (!this._mapItemEntranceGlows) this._mapItemEntranceGlows = {};
    if (!this._mapItemEntranceGlows[kind]) {
      this._mapItemEntranceGlows[kind] = this._makePathIntroGlowSprite(MAP_ITEM_ENTRANCE_STYLE[kind].color);
    }
    return this._mapItemEntranceGlows[kind];
  }

  /**
   * Seconds since this item's entrance began; -Infinity while it is still waiting to start;
   * null when no entrance is holding it.
   */
  _getMapItemEntranceAge(id) {
    const entry = this._mapItemEntrances?.get(id);
    if (!entry) return null;
    const intro = this.pathIntro;
    const startMs = entry.introSec != null && intro ? intro.startMs + entry.introSec * 1000 : entry.startMs;
    if (startMs == null) return -Infinity;
    return (Date.now() - startMs) / 1000;
  }

  /** Sprite, border and bars stay off until the entrance has gathered. */
  _isMapItemEntranceHidden(id) {
    const age = this._getMapItemEntranceAge(id);
    return age !== null && age < PATH_INTRO.spawnerRiftSec;
  }

  /** Entrance bursts for dungeon entrances and dig sites, drawn after both item layers. */
  drawMapItemEntranceFx() {
    const entries = this._mapItemEntrances;
    if (!entries || !entries.size) return;
    if (this._mapItemEntranceHold && this.gameState?.wave?.isActive) this.releaseMapItemEntrances();

    const T = PATH_INTRO;
    const gs = this.gameState;
    const ctx = this.ctx;
    const baseAlpha = ctx.globalAlpha;
    let drawing = false;

    entries.forEach((entry, id) => {
      const item = entry.kind === 'dungeon'
        ? gs?.dungeonEntranceSystem?.getItem?.(id)
        : gs?.digSiteSystem?.getDigSite?.(id);
      if (!item || item.isActive === false) {
        entries.delete(id);
        return;
      }
      const age = this._getMapItemEntranceAge(id);
      if (age === null || age < 0) return;
      if (age > T.spawnerRiftSec + T.spawnerFxSec) {
        entries.delete(id);
        return;
      }

      const style = MAP_ITEM_ENTRANCE_STYLE[entry.kind];
      if (age >= T.spawnerRiftSec && !entry.played) {
        entry.played = true;
        if (age - T.spawnerRiftSec < T.spawnerFxSec * 0.6) {
          const sfxOpts =
            entry.kind === 'dungeon'
              ? { volume: 0.72, maxConcurrent: 4, dedupeMs: 200 }
              : { maxConcurrent: 4 };
          this._playPathIntroSfx(style.sfx, sfxOpts);
        }
      }

      const cx = entry.x + this.offsetX;
      const cy = entry.y + this.offsetY;
      if (!this.isHexInViewport(cx, cy)) return;
      if (!drawing) {
        drawing = true;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
      }
      this._drawMapEntranceFx(cx, cy, age, style.color, this._getMapItemEntranceGlow(entry.kind), style.fx, baseAlpha);
    });
    if (drawing) ctx.restore();
  }

  /** Begin fading in hero name + power plates after Start Wave is clicked. */
  startHeroNameplateFadeIn() {
    if (!this._heroNameplatesAwaitStart) return;
    this.heroNameplateRevealStartMs = Date.now();
  }

  /**
   * @returns {number} 0–1 alpha for hero/power nameplates during placement → wave start fade-in.
   */
  _getHeroNameplateRevealAlpha() {
    if (!this._heroNameplatesAwaitStart) return 1;
    if (!this.heroNameplateRevealStartMs) return 0;
    const elapsed = (Date.now() - this.heroNameplateRevealStartMs) / 1000;
    const duration = this.heroNameplateRevealDuration ?? 0.6;
    const progress = Math.min(elapsed / duration, 1);
    if (progress >= 1) {
      this._heroNameplatesAwaitStart = false;
      this.heroNameplateRevealStartMs = null;
      return 1;
    }
    return 1 - (1 - progress) ** 2;
  }

  /**
   * @param {number} imageHeight
   * @returns {number}
   */
  _getHeroPlacementRevealOffsetY(imageHeight) {
    if (!this.heroPlacementRevealStartMs) return 0;

    const elapsed = (Date.now() - this.heroPlacementRevealStartMs) / 1000;
    const progress = Math.min(elapsed / (this.heroPlacementRevealDuration || 0.9), 1);
    if (progress >= 1) {
      this.heroPlacementRevealStartMs = null;
      return 0;
    }
    const eased = 1 - (1 - progress) ** 3;
    const startBelow = imageHeight * 0.55;
    return startBelow * (1 - eased);
  }

  /**
   * Boss-style cast pose for the hero portrait: rise, grow, and lean into the map.
   * Mirrored from the boss (which leans left from the right edge).
   * @returns {{ visibleFraction: number, xOffset: number, scale: number, suppressPulse: boolean }}
   */
  _getHeroCastingAnimationValues() {
    const sys = this.gameState?.heroAbilitySystem;
    const castingState = sys?.castingState || 'idle';
    const animationStart = sys?.castingAnimationStart || 0;
    const entryDuration = 0.4;
    const exitDuration = 0.2;
    const leanPx = 25;

    let visibleFraction = 0.5;
    let xOffset = 0;
    let scale = 1;

    if (castingState === 'entering') {
      const elapsed = (Date.now() - animationStart) / 1000;
      const progress = Math.min(elapsed / entryDuration, 1);
      const easedProgress = progress * progress;
      visibleFraction = 0.5 + 0.25 * easedProgress;
      xOffset = leanPx * easedProgress;
      scale = 1 + 0.2 * easedProgress;
    } else if (castingState === 'active') {
      visibleFraction = 0.75;
      xOffset = leanPx;
      scale = 1.2;
    } else if (castingState === 'exiting') {
      const elapsed = (Date.now() - animationStart) / 1000;
      const progress = Math.min(elapsed / exitDuration, 1);
      const easedProgress = 1 - (1 - progress) * (1 - progress);
      visibleFraction = 0.75 - 0.25 * easedProgress;
      xOffset = leanPx * (1 - easedProgress);
      scale = 1.2 - 0.2 * easedProgress;
    }

    return {
      visibleFraction,
      xOffset,
      scale,
      suppressPulse: castingState !== 'idle',
    };
  }

  /**
   * Draw hero portrait on boss waves (bottom-left) with name + power pills.
   */
  drawHeroPowerPortrait() {
    if (this.gameState?.survivalHeroSystem?.shouldDraw?.()) return;

    const layout = this._getHeroPowerPortraitLayout();
    if (!layout) {
      this.resetHeroPlacementReveal();
      return;
    }

    const currentWaveGroup = this.gameState.waveSystem.currentWaveGroup || 1;
    const heroSpriteKey = this.getEffectiveHeroSpriteKey(currentWaveGroup);
    const heroSprite = this.heroSprites.get(heroSpriteKey);
    if (!heroSprite?.complete || heroSprite.naturalWidth === 0) return;

    const { imageWidth, imageHeight, x, y, scale } = layout;
    this.ctx.save();
    this.ctx.imageSmoothingEnabled = true;
    const scaledWidth = imageWidth * scale;
    const scaledHeight = imageHeight * scale;
    const scaleOffsetX = (scaledWidth - imageWidth) / 2;
    const scaleOffsetY = (scaledHeight - imageHeight) / 2;
    this.ctx.translate(x + imageWidth + scaleOffsetX, y - scaleOffsetY);
    this.ctx.scale(-scale, scale);
    this.ctx.drawImage(heroSprite, 0, 0, imageWidth, imageHeight);
    this.ctx.restore();

    this.drawHeroNameLabel();
  }

  /**
   * Per-hero tuning for group 30 survival portraits (sprite / pattern group key).
   * offsetY negative = shift up; scaleMult multiplies survivalHeroSizeScale.
   * @param {number} heroGroup
   * @returns {{ scaleMult: number, offsetX: number, offsetY: number }}
   */
  _getSurvivalHeroPortraitTuning(heroGroup) {
    const g = Math.max(1, Math.floor(Number(heroGroup)) || 1);
    /** @type {Record<number, { scaleMult?: number, offsetX?: number, offsetY?: number }>} */
    const byHero = {
      2: { scaleMult: 0.95 }, // Shylen — 5% smaller
      3: { scaleMult: 0.6 }, // Rashka — 40% smaller
      4: { scaleMult: 0.9 }, // Jawn Jarly — 10% smaller
      6: { scaleMult: 1.05 }, // Leelia — 5% larger
      7: { scaleMult: 1.15, offsetY: -20 }, // Rendwhisp — 15% larger, 20px up
      8: { scaleMult: 0.85 }, // Hothymar — 15% smaller
      11: { scaleMult: 1.2 }, // Lord Finstable — 20% larger
      12: { scaleMult: 0.75 }, // Ael — 25% smaller
      13: { scaleMult: 0.85 }, // Dornthyr — 15% smaller
      15: { scaleMult: 0.7 }, // Jazel — 30% smaller
      16: { scaleMult: 0.85, offsetY: -40 }, // Sprigget — 15% smaller, 40px up
      18: { scaleMult: 1.1 }, // Calistys — 10% larger
      20: { scaleMult: 1.25 }, // Queen Ardent — 25% larger
      21: { scaleMult: 1.15 }, // Frostwing — 15% larger
      30: { scaleMult: 1.15 }, // Grove Incarnate (pattern group) — 15% larger
    };
    const entry = byHero[g] || {};
    return {
      scaleMult: entry.scaleMult ?? 1,
      offsetX: entry.offsetX ?? 0,
      offsetY: entry.offsetY ?? 0,
    };
  }

  /**
   * Layout shared by survival rotating hero (group 30) — bottom-left portrait slot.
   * @param {number} heroGroup
   * @param {number} revealOffsetY
   * @returns {{ canvasWidth: number, canvasHeight: number, imageWidth: number, imageHeight: number, visibleHeight: number, x: number, y: number, pulseOffset: number, scale: number } | null}
   */
  _getBottomLeftHeroPortraitLayout(heroGroup, revealOffsetY = 0) {
    if (!heroGroup) return null;

    const heroSpriteKey = this.getHeroSpriteKeyForPortraitGroup(heroGroup);
    const heroSprite = this.heroSprites.get(heroSpriteKey);
    if (!heroSprite?.complete || heroSprite.naturalWidth === 0) return null;

    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const tuning = this._getSurvivalHeroPortraitTuning(heroGroup);
    const imageAspectRatio = heroSprite.naturalWidth / heroSprite.naturalHeight;
    const imageWidth = canvasWidth * 0.3 * (this.survivalHeroSizeScale || 1) * tuning.scaleMult;
    const imageHeight = imageWidth / imageAspectRatio;
    const casting = this._getHeroCastingAnimationValues();
    const visibleHeight = imageHeight * casting.visibleFraction;
    const pulseOffset = casting.suppressPulse
      ? 0
      : Math.sin((this.bossPulseTime || 0) * Math.PI * 2 * 0.5) * 10;
    const overflowX = imageWidth * 0.2;
    const canvasRect = this.canvas.getBoundingClientRect();
    const x = Math.max(0, (this.heroPowerLeftViewportPx || 140) + tuning.offsetX - canvasRect.left) - overflowX + casting.xOffset;
    const y = canvasHeight - visibleHeight + pulseOffset + revealOffsetY
      + (this.heroPowerVerticalOffsetPx || 0)
      + (this.survivalHeroVerticalOffsetPx || 0)
      + tuning.offsetY;

    return {
      canvasWidth,
      canvasHeight,
      imageWidth,
      imageHeight,
      visibleHeight,
      x,
      y,
      pulseOffset,
      scale: casting.scale,
    };
  }

  /**
   * Draw rotating hero ally on the final survival wave (group 30). Replaces Grove Incarnate.
   */
  drawSurvivalRotatingHero() {
    const sys = this.gameState?.survivalHeroSystem;
    if (!sys?.shouldDraw?.()) return;

    const heroGroup = sys.getDisplayHeroGroup();
    if (!heroGroup) return;

    const heroSpriteKey = this.getHeroSpriteKeyForPortraitGroup(heroGroup);
    const heroSprite = this.heroSprites.get(heroSpriteKey);
    if (!heroSprite?.complete || heroSprite.naturalWidth === 0) return;

    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const imageWidth = canvasWidth * 0.3 * (this.survivalHeroSizeScale || 1);
    const imageHeight = imageWidth / (heroSprite.naturalWidth / heroSprite.naturalHeight);
    const revealOffsetY = sys.getRevealOffsetY?.(imageHeight) ?? 0;
    const layout = this._getBottomLeftHeroPortraitLayout(heroGroup, revealOffsetY);
    if (!layout) return;

    const { x, y, scale } = layout;
    this.ctx.save();
    this.ctx.imageSmoothingEnabled = true;
    const scaledWidth = layout.imageWidth * scale;
    const scaledHeight = layout.imageHeight * scale;
    const scaleOffsetX = (scaledWidth - layout.imageWidth) / 2;
    const scaleOffsetY = (scaledHeight - layout.imageHeight) / 2;
    this.ctx.translate(x + layout.imageWidth + scaleOffsetX, y - scaleOffsetY);
    this.ctx.scale(-scale, scale);
    this.ctx.drawImage(heroSprite, 0, 0, layout.imageWidth, layout.imageHeight);
    this.ctx.restore();

    this.drawHeroNameLabel(heroGroup);
  }

  /**
   * Fixed bottom-left slot for survival hero tooltips — same size/position for every ally
   * regardless of per-hero draw tuning (scaleMult, offsetX, offsetY).
   * @param {number} [revealOffsetY]
   * @returns {{ imageWidth: number, imageHeight: number, x: number, y: number, scale: number } | null}
   */
  _getSurvivalHeroTooltipHitLayout(revealOffsetY = 0) {
    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const imageWidth = canvasWidth * 0.3 * (this.survivalHeroSizeScale || 1);
    const refKey = this.getHeroSpriteKeyForPortraitGroup(1);
    const refSprite = this.heroSprites.get(refKey);
    const aspect = refSprite?.complete && refSprite.naturalWidth > 0
      ? refSprite.naturalWidth / refSprite.naturalHeight
      : 0.72;
    const imageHeight = imageWidth / aspect;
    const visibleHeight = imageHeight * 0.5;
    const pulseOffset = Math.sin((this.bossPulseTime || 0) * Math.PI * 2 * 0.5) * 10;
    const overflowX = imageWidth * 0.2;
    const canvasRect = this.canvas.getBoundingClientRect();
    const x = Math.max(0, (this.heroPowerLeftViewportPx || 140) - canvasRect.left) - overflowX;
    const y = canvasHeight - visibleHeight + pulseOffset + revealOffsetY
      + (this.heroPowerVerticalOffsetPx || 0)
      + (this.survivalHeroVerticalOffsetPx || 0);

    return { imageWidth, imageHeight, x, y, scale: 1 };
  }

  /**
   * Viewport position for survival rotating hero (speech bubble, hit tests).
   * @returns {{ centerX: number, top: number } | null}
   */
  getSurvivalHeroViewportPosition() {
    const sys = this.gameState?.survivalHeroSystem;
    if (!sys?.shouldDraw?.()) return null;

    const heroGroup = sys.getDisplayHeroGroup();
    if (!heroGroup) return null;

    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const heroSpriteKey = this.getHeroSpriteKeyForPortraitGroup(heroGroup);
    const heroSprite = this.heroSprites.get(heroSpriteKey);
    const imageHeight = heroSprite?.complete && heroSprite.naturalWidth > 0
      ? (canvasWidth * 0.3 * (this.survivalHeroSizeScale || 1)) / (heroSprite.naturalWidth / heroSprite.naturalHeight)
      : 400;
    const revealOffsetY = sys.getRevealOffsetY?.(imageHeight) ?? 0;
    const layout = this._getBottomLeftHeroPortraitLayout(heroGroup, revealOffsetY);
    if (!layout) return null;

    const rect = this.canvas.getBoundingClientRect();
    const scale = layout.scale || 1;
    const scaleOffsetY = layout.imageHeight * (scale - 1) / 2;
    return {
      centerX: rect.left + layout.x + layout.imageWidth / 2,
      top: rect.top + layout.y - scaleOffsetY,
      castingScale: scale,
    };
  }

  /**
   * Hit-test for bottom-left hero portrait layouts (boss-wave + survival).
   * Uses full sprite height and extra top padding so tooltips work over the upper portion of the art.
   * @param {{ imageWidth: number, imageHeight: number, visibleHeight?: number, x: number, y: number, scale?: number }} layout
   * @param {number} canvasMouseX
   * @param {number} canvasMouseY
   * @param {{ left?: number, right?: number, top?: number, bottom?: number }} [hitPadding]
   * @returns {boolean}
   */
  _isCanvasPointOverBottomLeftHeroLayout(layout, canvasMouseX, canvasMouseY, hitPadding = null) {
    const { x, y, imageWidth, imageHeight, scale = 1 } = layout;
    const scaledWidth = imageWidth * scale;
    const scaledHeight = imageHeight * scale;
    const scaleOffsetX = (scaledWidth - imageWidth) / 2;
    const scaleOffsetY = (scaledHeight - imageHeight) / 2;
    const translateX = x + imageWidth + scaleOffsetX;
    const translateY = y - scaleOffsetY;
    const heroLeft = translateX - scaledWidth;
    const heroRight = translateX;
    const heroTop = translateY;
    const heroBottom = translateY + scaledHeight;

    // Cover the entire drawn hero graphic. The portrait is anchored so its lower half sits
    // below the visible canvas, so extend the hit area down to the canvas bottom edge.
    const paddingLeft = hitPadding?.left ?? 16;
    const paddingRight = hitPadding?.right ?? 16;
    const paddingTop = hitPadding?.top ?? 24;
    const paddingBottom = hitPadding?.bottom ?? 0;

    const canvasHeight = layout.canvasHeight
      ?? this.canvasCssHeight
      ?? (this.canvas.height / (this.dpr || 1));

    const left = heroLeft - paddingLeft;
    const right = heroRight + paddingRight;
    const top = heroTop - paddingTop;
    const bottom = Math.max(heroBottom + paddingBottom, canvasHeight);

    return canvasMouseX >= left
      && canvasMouseX <= right
      && canvasMouseY >= top
      && canvasMouseY <= bottom;
  }

  /**
   * @param {number} canvasMouseX
   * @param {number} canvasMouseY
   * @returns {boolean}
   */
  isCanvasPointOverSurvivalHeroPortrait(canvasMouseX, canvasMouseY) {
    const sys = this.gameState?.survivalHeroSystem;
    if (!sys?.isPortraitInteractive?.()) return false;

    if (!sys.getDisplayHeroGroup()) return false;

    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const nominalWidth = canvasWidth * 0.3 * (this.survivalHeroSizeScale || 1);
    const refKey = this.getHeroSpriteKeyForPortraitGroup(1);
    const refSprite = this.heroSprites.get(refKey);
    const aspect = refSprite?.complete && refSprite.naturalWidth > 0
      ? refSprite.naturalWidth / refSprite.naturalHeight
      : 0.72;
    const nominalHeight = nominalWidth / aspect;
    const revealOffsetY = sys.getRevealOffsetY?.(nominalHeight) ?? 0;
    const layout = this._getSurvivalHeroTooltipHitLayout(revealOffsetY);
    if (!layout) return false;

    return this._isCanvasPointOverBottomLeftHeroLayout(layout, canvasMouseX, canvasMouseY);
  }

  /**
   * Viewport position for hero power portrait UI (speech bubble, hit tests).
   * @returns {{ centerX: number, top: number } | null}
   */
  getHeroViewportPosition() {
    const layout = this._getHeroPowerPortraitLayout();
    if (!layout) return null;

    const rect = this.canvas.getBoundingClientRect();
    const { x, y, imageWidth, imageHeight, scale = 1 } = layout;
    const scaleOffsetY = imageHeight * (scale - 1) / 2;
    return {
      centerX: rect.left + x + imageWidth / 2,
      top: rect.top + y - scaleOffsetY,
      castingScale: scale,
    };
  }

  /**
   * @param {number} canvasMouseX
   * @param {number} canvasMouseY
   * @returns {boolean}
   */
  isCanvasPointOverHeroPortrait(canvasMouseX, canvasMouseY) {
    const layout = this._getHeroPowerPortraitLayout();
    if (!layout) return false;
    return this._isCanvasPointOverBottomLeftHeroLayout(layout, canvasMouseX, canvasMouseY);
  }

  /**
   * Shipped boss portraits are group1 … group{CONFIG.FINAL_WAVE_GROUP}; endless runs reuse the last file.
   * @param {number} waveGroup
   * @returns {number}
   */
  clampBossPortraitGroup(waveGroup) {
    const cap = Math.max(1, Math.floor(Number(CONFIG.FINAL_WAVE_GROUP)) || 22);
    const g = Math.max(1, Math.floor(Number(waveGroup)) || 1);
    return Math.min(g, cap);
  }

  /**
   * Resolve which creatures/groupN.png boss art to use for a wave group.
   * Prefer the exact group once its image has decoded; while that image is still loading, keep the exact
   * key so callers skip drawing or load the correct URL — never substitute another boss's sprite (e.g. vuul)
   * just because group13 hasn't finished loading yet (fixes autosave / refresh races vs CONFIG boss names).
   * If the exact file is missing or broken after load, fall back to the highest fully loaded group ≤ waveGroup.
   * @param {number} waveGroup - Current wave group (1-indexed)
   * @returns {string} Key e.g. "group13"
   */
  getEffectiveBossGroupKey(waveGroup) {
    const g = this.clampBossPortraitGroup(waveGroup);
    this.ensureBossSpriteForGroup(waveGroup);
    const exactKey = `group${g}`;
    const exactImg = this.bossSprites.get(exactKey);
    if (exactImg) {
      if (exactImg.complete && exactImg.naturalWidth > 0) {
        return exactKey;
      }
      if (!exactImg.complete) {
        return exactKey;
      }
    }
    let maxN = 0;
    this.bossSprites.forEach((img, key) => {
      const m = key.match(/^group(\d+)$/);
      if (m && img.complete && img.naturalWidth > 0) {
        const n = parseInt(m[1], 10);
        if (n <= g && n > maxN) maxN = n;
      }
    });
    return maxN > 0 ? `group${maxN}` : 'group1';
  }

  /**
   * Ensure a boss sprite for the given wave group is loaded (groupN.png in creatures folder).
   * On-demand for groups beyond the startup preload; {@link getEffectiveBossGroupKey} prefers this file, then lower groups if missing.
   * @param {number} groupNum - Wave group number (1-indexed)
   */
  ensureBossSpriteForGroup(groupNum) {
    if (groupNum < 1) return;
    const g = this.clampBossPortraitGroup(groupNum);
    const groupKey = `group${g}`;
    if (this.bossSprites.has(groupKey)) return;

    const img = new Image();
    img.onload = () => {
      this.bossSprites.set(groupKey, img);
    };
    img.onerror = () => { /* use group1 fallback */ };
    img.src = `assets/images/creatures/${groupKey}.png`;
    this.bossSprites.set(groupKey, img); // reserve slot to avoid duplicate loads
  }

  /**
   * Draw boss image in bottom right corner when it's a boss wave (5th wave)
   */
  drawBossImage() {
    // Check if it's a boss wave (5th wave of group)
    if (!this.gameState?.waveSystem) {
      this.clearBossVisualRelics();
      return;
    }
    
    const waveInGroup = this.gameState.waveSystem.waveInGroup || 1;
    const isBossWave = waveInGroup === CONFIG.WAVES_PER_GROUP;
    
    if (!isBossWave) {
      // Group 30 is wave 30-1, so the boss portrait is hidden, but rotating heroes
      // still announce their ability with the same green float.
      if (this.gameState?.survivalHeroSystem?.shouldDraw?.()) {
        this._clearBossOnlyVisualRelics();
        this.updateBossPowerSpeechBubble(null);
        this.updateSummonedBossPowerSpeechBubble(null);
        this.drawBossAbilityTexts();
        return;
      }
      this.clearBossVisualRelics();
      this.updateBossPowerSpeechBubble(null);
      this.updateSummonedBossPowerSpeechBubble(null);
      return;
    }
    
    // Don't show boss until placement phase for wave 5 - hide during wave complete modal (e.g. "Wave 2-4 Complete!")
    const waveCompleteModal = document.getElementById('waveCompleteModal');
    if (waveCompleteModal?.classList.contains('active')) {
      this.clearBossVisualRelics();
      this.updateBossPowerSpeechBubble(null);
      this.updateSummonedBossPowerSpeechBubble(null);
      return;
    }
    
    const currentWaveGroup = this.gameState.waveSystem.currentWaveGroup || 1;
    this.ensureBossSpriteForGroup(currentWaveGroup);

    const bossSpriteKey = this.getEffectiveBossGroupKey(currentWaveGroup);
    const bossSprite = this.bossSprites.get(bossSpriteKey);

    if (!bossSprite || !bossSprite.complete || bossSprite.naturalWidth === 0) {
      // Still a boss wave: tick ability text animations so they can finish while sprite loads
      this._updateBossSidebarOffset();
      this.drawBossAbilityTexts();
      return; // No boss sprite loaded yet
    }
    
    const bossSystem = this.gameState?.bossSystem;
    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    this._updateBossSidebarOffset();

    const summonedBoss = bossSystem?.summonedBoss;
    if (summonedBoss?.waveGroup) {
      this.ensureBossSpriteForGroup(summonedBoss.waveGroup);
      const summonedSpriteKey = this.getEffectiveBossGroupKey(summonedBoss.waveGroup);
      const summonedSprite = this.bossSprites.get(summonedSpriteKey);
      if (summonedSprite?.complete && summonedSprite.naturalWidth > 0) {
        this._drawBossPortraitLayer({
          bossSprite: summonedSprite,
          canvasWidth,
          canvasHeight,
          castingState: summonedBoss.castingState || 'idle',
          animationStart: summonedBoss.castingAnimationStart || 0,
          positionOffsetX: this.summonedBossOffsetX,
          positionOffsetY: this.summonedBossOffsetY,
          sizeScale: this.summonedBossScale,
          enablePulse: true,
          pulsePhaseOffsetSec: this.summonedBossPulsePhaseOffsetSec,
        });
      }
      this.updateSummonedBossPowerSpeechBubble(summonedBoss.castingState || 'idle');
    } else {
      this.updateSummonedBossPowerSpeechBubble(null);
    }

    const castingState = bossSystem?.castingState || 'idle';
    const mainRevealOffsetY = this._getBossPlacementRevealOffsetY(
      (canvasWidth * 0.3) / (bossSprite.naturalWidth / bossSprite.naturalHeight),
      castingState
    );
    this._bossPlacementRevealOffsetY = mainRevealOffsetY;
    this._drawBossPortraitLayer({
      bossSprite,
      canvasWidth,
      canvasHeight,
      castingState,
      animationStart: bossSystem?.castingAnimationStart || 0,
      positionOffsetX: 0,
      positionOffsetY: mainRevealOffsetY,
      sizeScale: 1,
      enablePulse: true,
    });
    
    this.drawBossNameLabel();
    this.drawBossAbilityTexts();
    this.updateBossPowerSpeechBubble(castingState);
  }

  startBossPlacementReveal() {
    this.bossPlacementRevealStartMs = Date.now();
    this._bossPlacementRevealOffsetY = 0;
  }

  resetBossPlacementReveal() {
    this.bossPlacementRevealStartMs = null;
    this._bossPlacementRevealOffsetY = 0;
  }

  /**
   * Vertical offset while boss creeps up from below the viewport (placement phase entry).
   * @param {number} imageHeight - Boss sprite draw height in CSS px
   * @param {string} castingState - idle | entering | active | exiting
   * @returns {number} Extra Y offset (positive = lower on screen)
   */
  _getBossPlacementRevealOffsetY(imageHeight, castingState) {
    if (!this.bossPlacementRevealStartMs) return 0;
    if (castingState && castingState !== 'idle') return 0;

    const elapsed = (Date.now() - this.bossPlacementRevealStartMs) / 1000;
    const progress = Math.min(elapsed / this.bossPlacementRevealDuration, 1);
    if (progress >= 1) {
      this.bossPlacementRevealStartMs = null;
      return 0;
    }
    const eased = 1 - (1 - progress) ** 3;
    const startBelow = imageHeight * 0.55;
    return startBelow * (1 - eased);
  }

  _updateBossSidebarOffset() {
    const sidePanel = document.getElementById('sidePanel');
    const isSidebarOpen = sidePanel && !sidePanel.classList.contains('collapsed');
    const targetOffset = isSidebarOpen ? -340 : 0;

    if (this.bossSidebarLastState !== isSidebarOpen) {
      const animationStartOffset = this.bossSidebarOffset;
      this.bossSidebarAnimationStart = Date.now();
      this.bossSidebarTargetOffset = targetOffset;
      this.bossSidebarLastState = isSidebarOpen;
      this.bossSidebarAnimationStartOffset = animationStartOffset;
    }

    if (this.bossSidebarAnimationStart !== null && this.bossSidebarAnimationStartOffset !== undefined) {
      const elapsed = (Date.now() - this.bossSidebarAnimationStart) / 1000;
      const progress = Math.min(elapsed / this.bossSidebarAnimationDuration, 1);
      const easedProgress = progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      this.bossSidebarOffset = this.bossSidebarAnimationStartOffset +
        (this.bossSidebarTargetOffset - this.bossSidebarAnimationStartOffset) * easedProgress;
      if (progress >= 1) {
        this.bossSidebarOffset = this.bossSidebarTargetOffset;
        this.bossSidebarAnimationStart = null;
        this.bossSidebarAnimationStartOffset = undefined;
      }
    } else if (this.bossSidebarAnimationStart === null) {
      this.bossSidebarOffset = targetOffset;
    }
  }

  /** Extra right shift for boss nameplate when sidebar is open (portrait uses full -340px left shift). */
  _getBossNameplateSidebarCompensation() {
    const portraitOpenOffset = -340;
    const extra = this.bossNameplateSidebarOpenExtraShiftPx ?? 40;
    const offset = this.bossSidebarOffset ?? 0;
    if (portraitOpenOffset >= 0) return 0;
    const t = Math.max(0, Math.min(1, offset / portraitOpenOffset));
    return extra * t;
  }

  _computeBossPortraitLayout({
    bossSprite,
    canvasWidth,
    canvasHeight,
    castingState,
    animationStart,
    positionOffsetX = 0,
    positionOffsetY = 0,
    sizeScale = 1,
    enablePulse = true,
    pulsePhaseOffsetSec = 0,
  }) {
    const imageAspectRatio = bossSprite.naturalWidth / bossSprite.naturalHeight;
    const imageWidth = canvasWidth * 0.3 * sizeScale;
    const imageHeight = imageWidth / imageAspectRatio;
    const entryDuration = 0.4;
    const exitDuration = 0.2;

    let visibleHeight = imageHeight * 0.5;
    let xOffset = 0;
    let scale = 1.0;
    let pulseOffset = enablePulse
      ? Math.sin((this.bossPulseTime - pulsePhaseOffsetSec) * Math.PI * 2 * 0.5) * 10
      : 0;

    if (castingState === 'entering') {
      const elapsed = (Date.now() - animationStart) / 1000;
      const progress = Math.min(elapsed / entryDuration, 1);
      const easedProgress = progress * progress;
      visibleHeight = imageHeight * 0.5 + (imageHeight * 0.25) * easedProgress;
      xOffset = -25 * easedProgress;
      scale = 1.0 + 0.2 * easedProgress;
      pulseOffset = 0;
    } else if (castingState === 'active') {
      visibleHeight = imageHeight * 0.75;
      xOffset = -25;
      scale = 1.2;
      pulseOffset = 0;
    } else if (castingState === 'exiting') {
      const elapsed = (Date.now() - animationStart) / 1000;
      const progress = Math.min(elapsed / exitDuration, 1);
      const easedProgress = 1 - (1 - progress) * (1 - progress);
      visibleHeight = imageHeight * 0.75 - (imageHeight * 0.25) * easedProgress;
      xOffset = -25 * (1 - easedProgress);
      scale = 1.2 - 0.2 * easedProgress;
      pulseOffset = 0;
    }

    const overflowX = imageWidth * 0.2;
    const x = canvasWidth - imageWidth + overflowX + xOffset + this.bossSidebarOffset + positionOffsetX;
    const y = canvasHeight - visibleHeight + pulseOffset + positionOffsetY;

    const scaledWidth = imageWidth * scale;
    const scaledHeight = imageHeight * scale;
    const scaleOffsetX = (scaledWidth - imageWidth) / 2;
    const scaleOffsetY = (scaledHeight - imageHeight) / 2;
    const translateX = x + imageWidth + scaleOffsetX;
    const translateY = y - scaleOffsetY;

    return {
      imageWidth,
      imageHeight,
      visibleHeight,
      scale,
      translateX,
      translateY,
      scaledWidth,
      scaledHeight,
      bossLeft: translateX - scaledWidth,
      bossRight: translateX,
      bossTop: translateY,
      bossBottom: translateY + (visibleHeight * scale),
    };
  }

  _getBossPortraitHitPadding() {
    return {
      paddingRight: 10,
      paddingBottom: 10,
      paddingTop: -70,
      paddingLeft: -120,
    };
  }

  /**
   * Hit-test boss portrait (main or summoned) — matches `_drawBossPortraitLayer` bounds.
   * @param {number} canvasMouseX
   * @param {number} canvasMouseY
   * @param {'main'|'summoned'} [layer]
   * @returns {boolean}
   */
  isCanvasPointOverBossPortrait(canvasMouseX, canvasMouseY, layer = 'main') {
    if (!this.gameState?.waveSystem) return false;
    const waveInGroup = this.gameState.waveSystem.waveInGroup || 1;
    const isBossWave = waveInGroup === CONFIG.WAVES_PER_GROUP;
    if (!isBossWave) return false;
    const waveCompleteModal = document.getElementById('waveCompleteModal');
    if (waveCompleteModal?.classList.contains('active')) return false;

    const isSummoned = layer === 'summoned';
    const summonedBoss = this.gameState?.bossSystem?.summonedBoss;
    if (isSummoned && !summonedBoss?.waveGroup) return false;

    const portraitGroup = isSummoned
      ? summonedBoss.waveGroup
      : (this.gameState.waveSystem.currentWaveGroup || 1);
    const sizeScale = isSummoned ? this.summonedBossScale : 1;
    const bossSpriteKey = this.getEffectiveBossGroupKey(portraitGroup);
    const bossSprite = this.bossSprites.get(bossSpriteKey);
    if (!bossSprite?.complete || bossSprite.naturalWidth === 0) return false;

    const bossSystem = this.gameState?.bossSystem;
    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const castingState = isSummoned
      ? (summonedBoss.castingState || 'idle')
      : (bossSystem?.castingState || 'idle');
    const animationStart = isSummoned
      ? (summonedBoss.castingAnimationStart || 0)
      : (bossSystem?.castingAnimationStart || 0);

    let positionOffsetY = isSummoned ? this.summonedBossOffsetY : 0;
    if (!isSummoned) {
      const imageHeight = (canvasWidth * 0.3) / (bossSprite.naturalWidth / bossSprite.naturalHeight);
      positionOffsetY += this._getBossPlacementRevealOffsetY(imageHeight, castingState);
    }

    const layout = this._computeBossPortraitLayout({
      bossSprite,
      canvasWidth,
      canvasHeight,
      castingState,
      animationStart,
      positionOffsetX: isSummoned ? this.summonedBossOffsetX : 0,
      positionOffsetY,
      sizeScale,
      enablePulse: true,
      pulsePhaseOffsetSec: isSummoned ? this.summonedBossPulsePhaseOffsetSec : 0,
    });

    const { paddingLeft, paddingRight, paddingTop, paddingBottom } = this._getBossPortraitHitPadding();
    return canvasMouseX >= (layout.bossLeft - paddingLeft)
      && canvasMouseX <= (layout.bossRight + paddingRight)
      && canvasMouseY >= (layout.bossTop - paddingTop)
      && canvasMouseY <= (layout.bossBottom + paddingBottom);
  }

  _drawBossPortraitLayer({
    bossSprite,
    canvasWidth,
    canvasHeight,
    castingState,
    animationStart,
    positionOffsetX = 0,
    positionOffsetY = 0,
    sizeScale = 1,
    enablePulse = true,
    pulsePhaseOffsetSec = 0,
  }) {
    const layout = this._computeBossPortraitLayout({
      bossSprite,
      canvasWidth,
      canvasHeight,
      castingState,
      animationStart,
      positionOffsetX,
      positionOffsetY,
      sizeScale,
      enablePulse,
      pulsePhaseOffsetSec,
    });

    this.ctx.save();
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.translate(layout.translateX, layout.translateY);
    this.ctx.scale(-layout.scale, layout.scale);
    this.ctx.drawImage(bossSprite, 0, 0, layout.imageWidth, layout.imageHeight);
    this.ctx.restore();
  }

  updateSummonedBossPowerSpeechBubble(castingState) {
    const summonedPattern = this.gameState?.bossSystem?.summonedBoss?.bossPattern ?? null;
    this._updateBossPowerSpeechBubbleForLayer({
      castingState,
      speechPattern: summonedPattern,
      bubbleRef: 'summonedBossPowerSpeechBubble',
      fadeRef: 'summonedBossPowerSpeechBubbleFadeOutStart',
      viewportOptions: { syncCasting: true, layer: 'summoned' },
      extraClass: 'boss-power-speech-bubble boss-power-speech-bubble-summoned',
    });
  }

  /** Minimum `right` inset (px) so ability labels stay left of the shop sidebar when it is open. */
  _getBossAbilityTextMinRightInset(canvasWidthPx) {
    const padding = 16;
    let minRight = padding;
    const sidePanel = document.getElementById('sidePanel');
    if (sidePanel && !sidePanel.classList.contains('collapsed')) {
      const canvasRect = this.canvas?.getBoundingClientRect?.();
      const panelRect = sidePanel.getBoundingClientRect();
      if (canvasRect) {
        const overlapPx = canvasRect.right - panelRect.left;
        if (overlapPx > 0) {
          minRight = Math.max(minRight, overlapPx + padding);
        }
      } else {
        minRight = Math.max(minRight, (sidePanel.offsetWidth || 350) + padding);
      }
    }
    return minRight;
  }

  /**
   * Clamp boss ability float text `right` offset so the full label stays inside the canvas
   * (and clears the sidebar when it is open).
   */
  _clampBossAbilityTextRight(preferredRightPx, textWidthPx, canvasWidthPx) {
    const edge = this.bossAbilityFloatEdgeInsetPx ?? 4;
    const minRight = this._getBossAbilityTextMinRightInset(canvasWidthPx);
    const safeWidth = Math.max(0, Number(textWidthPx) || 0);
    const maxRight = Math.max(minRight, canvasWidthPx - safeWidth - edge);
    const preferred = Number(preferredRightPx);
    const baseRight = Number.isFinite(preferred) ? preferred : minRight;
    return Math.max(minRight, Math.min(maxRight, baseRight));
  }

  _resolvePowerActivationSpeeches(speechPattern, viewportOptions = {}) {
    const castingAbility = this.gameState?.bossSystem?.currentCastingAbility;
    if (viewportOptions.layer !== 'summoned' && castingAbility?.activationSpeech != null) {
      const custom = castingAbility.activationSpeech;
      return Array.isArray(custom) ? custom : [custom];
    }
    return speechPattern?.powerActivationSpeech;
  }

  _updateBossPowerSpeechBubbleForLayer({
    castingState,
    speechPattern,
    bubbleRef,
    fadeRef,
    viewportOptions,
    extraClass,
  }) {
    const speeches = this._resolvePowerActivationSpeeches(speechPattern, viewportOptions);
    const hasSpeeches = Array.isArray(speeches) && speeches.length > 0;
    const FADE_OUT_DURATION = SPEECH_BUBBLE_OUT_MS;

    const fadeOutStart = this[fadeRef];
    if (fadeOutStart !== null && fadeOutStart !== undefined) {
      const elapsed = Date.now() - fadeOutStart;
      const bubble = this[bubbleRef];
      if (elapsed >= FADE_OUT_DURATION && bubble?.parentElement) {
        bubble.remove();
        this[bubbleRef] = null;
        this[fadeRef] = null;
      }
    }

    if (!castingState || castingState === 'idle' || !hasSpeeches) {
      const bubble = this[bubbleRef];
      if (bubble && (this[fadeRef] === null || this[fadeRef] === undefined)) {
        this[fadeRef] = Date.now();
        dismissSpeechBubble(bubble, { remove: false });
      }
      return;
    }

    if (castingState === 'entering' && !this[bubbleRef]) {
      const text = speeches.length === 1
        ? speeches[0]
        : speeches[Math.floor(Math.random() * speeches.length)];
      noteBestiarySpeech(text);
      this[bubbleRef] = this._createPowerSpeechBubble(`character-speech-bubble character-speech-bubble-boss ${extraClass}`, text);
      this[fadeRef] = null;
    }

    const activeBubble = this[bubbleRef];
    if (
      (castingState === 'entering' || castingState === 'active' || castingState === 'exiting') &&
      activeBubble
    ) {
      const pos = this.getBossViewportPosition(0.5, viewportOptions);
      if (pos) this._placePowerSpeechBubble(activeBubble, pos);
    }

    if (castingState === 'exiting' && this[bubbleRef] && (this[fadeRef] === null || this[fadeRef] === undefined)) {
      this[fadeRef] = Date.now();
      dismissSpeechBubble(this[bubbleRef], { remove: false });
    }
  }

  /** Ability-cast shout: measured and placed before the pop so the first frame lands on the speaker. */
  _createPowerSpeechBubble(className, text) {
    const bubble = createSpeechBubble(className, text);
    requestAnimationFrame(() => {
      if (!bubble.parentElement) return;
      lockSpeechBubbleWidth(bubble, this.bossSpeechBubbleMinWidth, { unconstrained: true });
      bubble._csbPlaceKey = null;
      if (bubble._csbPos) this._placePowerSpeechBubble(bubble, bubble._csbPos);
      revealSpeechBubble(bubble);
    });
    return bubble;
  }

  _placePowerSpeechBubble(bubble, pos) {
    bubble._csbPos = pos;
    placeSpeechBubble(bubble, pos.centerX, pos.top - 20, { scale: pos.castingScale ?? 1 });
  }

  /**
   * Update boss power activation speech bubble. Show when entering/active, fade out when exiting.
   * @param {string|null} castingState - 'entering'|'active'|'exiting'|'idle', or null to hide
   */
  updateBossPowerSpeechBubble(castingState) {
    this._updateBossPowerSpeechBubbleForLayer({
      castingState,
      speechPattern: getBossPatternForSpeech(this.gameState?.waveSystem?.currentWaveGroup ?? 1),
      bubbleRef: 'bossPowerSpeechBubble',
      fadeRef: 'bossPowerSpeechBubbleFadeOutStart',
      viewportOptions: { syncCasting: true, layer: 'main' },
      extraClass: 'boss-power-speech-bubble',
    });
  }

  _heroSpeechAnchor() {
    if (this.gameState?.survivalHeroSystem?.shouldDraw?.()) {
      return this.getSurvivalHeroViewportPosition();
    }
    return this.getHeroViewportPosition();
  }

  _resolveHeroPowerActivationSpeeches() {
    const heroAbilities = this.gameState?.heroAbilitySystem;
    const ability = heroAbilities?.currentCastingAbility;
    if (
      heroAbilities?.skipNextActivationSpeechBubble &&
      ability?.type === 'ancient-blessing'
    ) {
      heroAbilities.skipNextActivationSpeechBubble = false;
      return [];
    }
    if (ability?.activationSpeech == null) return [];
    const custom = ability.activationSpeech;
    return Array.isArray(custom) ? custom : [custom];
  }

  clearHeroPowerSpeechBubble() {
    if (this.heroPowerSpeechBubble?.parentElement) {
      this.heroPowerSpeechBubble.remove();
    }
    this.heroPowerSpeechBubble = null;
    this.heroPowerSpeechBubbleFadeOutStart = null;
  }

  /**
   * Hero power speech, same lifecycle as boss activation speech:
   * appear on windup, track the portrait (including the grow), fade on the way out.
   */
  updateHeroPowerSpeechBubble() {
    const castingState = this.gameState?.heroAbilitySystem?.castingState || 'idle';
    const speeches = this._resolveHeroPowerActivationSpeeches();
    const hasSpeeches = speeches.length > 0;
    const FADE_OUT_DURATION = SPEECH_BUBBLE_OUT_MS;
    const bubbleRef = 'heroPowerSpeechBubble';
    const fadeRef = 'heroPowerSpeechBubbleFadeOutStart';

    const fadeOutStart = this[fadeRef];
    if (fadeOutStart != null) {
      const elapsed = Date.now() - fadeOutStart;
      const bubble = this[bubbleRef];
      if (elapsed >= FADE_OUT_DURATION && bubble?.parentElement) {
        bubble.remove();
        this[bubbleRef] = null;
        this[fadeRef] = null;
      }
    }

    const pos = this._heroSpeechAnchor();
    if (!pos || !castingState || castingState === 'idle' || !hasSpeeches) {
      const bubble = this[bubbleRef];
      if (bubble && this[fadeRef] == null) {
        this[fadeRef] = Date.now();
        dismissSpeechBubble(bubble, { remove: false });
      }
      return;
    }

    if (castingState === 'entering' && !this[bubbleRef]) {
      const text = speeches.length === 1
        ? speeches[0]
        : speeches[Math.floor(Math.random() * speeches.length)];
      noteBestiarySpeech(text);
      this[bubbleRef] = this._createPowerSpeechBubble('character-speech-bubble character-speech-bubble-hero hero-ability-speech-bubble', text);
      this[fadeRef] = null;
    }

    const activeBubble = this[bubbleRef];
    if (
      (castingState === 'entering' || castingState === 'active' || castingState === 'exiting') &&
      activeBubble
    ) {
      this._placePowerSpeechBubble(activeBubble, pos);
    }

    if (castingState === 'exiting' && this[bubbleRef] && this[fadeRef] == null) {
      this[fadeRef] = Date.now();
      dismissSpeechBubble(this[bubbleRef], { remove: false });
    }
  }

  /**
   * Same interpolation as drawBossImage() for casting — keeps DOM overlays aligned with the canvas boss.
   * @param {number} imageHeight - Boss sprite draw height in CSS pixels
   */
  _getBossCastingAnimationValues(imageHeight, layer = 'main') {
    const bossSystem = this.gameState?.bossSystem;
    const isSummoned = layer === 'summoned';
    const summonedBoss = bossSystem?.summonedBoss;
    const castingState = isSummoned
      ? (summonedBoss?.castingState || 'idle')
      : (bossSystem?.castingState || 'idle');
    const animationStart = isSummoned
      ? (summonedBoss?.castingAnimationStart || 0)
      : (bossSystem?.castingAnimationStart || 0);
    const entryDuration = 0.4;
    const exitDuration = 0.2;

    let visibleHeight = imageHeight * 0.5;
    let xOffset = 0;
    let scale = 1.0;

    if (castingState === 'entering') {
      const elapsed = (Date.now() - animationStart) / 1000;
      const progress = Math.min(elapsed / entryDuration, 1);
      const easedProgress = progress * progress;
      visibleHeight = imageHeight * 0.5 + (imageHeight * 0.25) * easedProgress;
      xOffset = -25 * easedProgress;
      scale = 1.0 + 0.2 * easedProgress;
    } else if (castingState === 'active') {
      visibleHeight = imageHeight * 0.75;
      xOffset = -25;
      scale = 1.2;
    } else if (castingState === 'exiting') {
      const elapsed = (Date.now() - animationStart) / 1000;
      const progress = Math.min(elapsed / exitDuration, 1);
      const easedProgress = 1 - (1 - progress) * (1 - progress);
      visibleHeight = imageHeight * 0.75 - (imageHeight * 0.25) * easedProgress;
      xOffset = -25 * (1 - easedProgress);
      scale = 1.2 - 0.2 * easedProgress;
    }

    return { visibleHeight, xOffset, scale };
  }

  /**
   * Get boss viewport position for positioning UI (e.g. speech bubble) above the boss.
   * Returns { centerX, top } in viewport pixels, or null if not a boss wave or boss not ready.
   * @param {number} [visibleFraction=0.5] - Fraction of image height visible (ignored when options.syncCasting)
   * @param {{ syncCasting?: boolean, layer?: 'main'|'summoned' }} [options]
   */
  getBossViewportPosition(visibleFraction = 0.5, options = {}) {
    if (!this.gameState?.waveSystem) return null;
    const waveInGroup = this.gameState.waveSystem.waveInGroup || 1;
    const isBossWave = waveInGroup === CONFIG.WAVES_PER_GROUP;
    if (!isBossWave) return null;
    const waveCompleteModal = document.getElementById('waveCompleteModal');
    if (waveCompleteModal?.classList.contains('active')) return null;

    const layer = options.layer ?? 'main';
    const isSummoned = layer === 'summoned';
    const summonedBoss = this.gameState?.bossSystem?.summonedBoss;
    if (isSummoned && !summonedBoss?.waveGroup) return null;

    const portraitGroup = isSummoned ? summonedBoss.waveGroup : (this.gameState.waveSystem.currentWaveGroup || 1);
    const sizeScale = isSummoned ? this.summonedBossScale : 1;
    const bossSpriteKey = this.getEffectiveBossGroupKey(portraitGroup);
    const bossSprite = this.bossSprites.get(bossSpriteKey);
    if (!bossSprite || !bossSprite.complete || bossSprite.naturalWidth === 0) return null;

    const rect = this.canvas.getBoundingClientRect();
    const canvasWidth = this.canvasCssWidth ?? this.canvas.clientWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? this.canvas.clientHeight ?? (this.canvas.height / (this.dpr || 1));
    const imageAspectRatio = bossSprite.naturalWidth / bossSprite.naturalHeight;
    const imageWidth = canvasWidth * 0.3 * sizeScale;
    const imageHeight = imageWidth / imageAspectRatio;

    let visibleHeight;
    let xOffset = 0;
    let castingScale = 1;
    if (options.syncCasting) {
      const anim = this._getBossCastingAnimationValues(imageHeight, layer);
      visibleHeight = anim.visibleHeight;
      xOffset = anim.xOffset;
      castingScale = anim.scale;
    } else {
      visibleHeight = imageHeight * visibleFraction;
    }

    const positionOffsetX = isSummoned ? this.summonedBossOffsetX : 0;
    let positionOffsetY = isSummoned ? this.summonedBossOffsetY : 0;
    if (!isSummoned && options.syncCasting) {
      const castingState = this.gameState?.bossSystem?.castingState || 'idle';
      positionOffsetY += this._getBossPlacementRevealOffsetY(imageHeight, castingState);
    }
    const overflowX = imageWidth * 0.2;
    const sidebarOffset = this.bossSidebarOffset ?? 0;
    const x = canvasWidth - imageWidth + overflowX + sidebarOffset + xOffset + positionOffsetX;
    const y = canvasHeight - visibleHeight + positionOffsetY;
    const bossCenterX = x + imageWidth / 2;
    const bossTopY = y;
    const out = {
      centerX: rect.left + bossCenterX,
      top: rect.top + bossTopY,
    };
    if (options.syncCasting) {
      out.castingScale = castingScale;
    }
    return out;
  }
  
  /** Fixed nameplate dimensions (hero and boss share width; aspect from frame art). */
  _getStandardNameplateDimensions(frameKey = 'nameplate') {
    const frameWidth = this.standardNameplateWidthPx ?? 168;
    const aspect = this._getNameplateFrameAspect(frameKey);
    return { frameWidth, frameHeight: frameWidth / aspect };
  }

  /** Hero power plate: shorter than standard nameplate, aspect-locked width. */
  _getPowerPlateBaseDimensions() {
    const { frameHeight: standardHeight } = this._getStandardNameplateDimensions();
    const reduction = this.heroPowerPlateHeightReductionPx ?? 20;
    const frameHeight = Math.max(48, standardHeight - reduction);
    const aspect = this._getNameplateFrameAspect('hero-power');
    return { frameHeight, minFrameWidth: frameHeight * aspect };
  }

  /**
   * Canvas Y of the bottom edge of `.controls` (matches DOM control button bar).
   * @returns {number|null}
   */
  _getControlsBottomCanvasY() {
    const controlsDiv = document.querySelector('.controls');
    const canvasRect = this.canvas?.getBoundingClientRect?.();
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.width / (this.dpr || 1));
    if (!controlsDiv || !canvasRect || canvasRect.height <= 0) return null;
    const controlsRect = controlsDiv.getBoundingClientRect();
    const canvasScaleY = canvasHeight / canvasRect.height;
    return (controlsRect.bottom - canvasRect.top) * canvasScaleY;
  }

  /**
   * Y coordinate so nameplate bottom aligns with the bottom of `.controls`.
   * @param {number} frameHeight
   * @param {number} [extraOffsetPx] - Additional Y offset (negative = up)
   * @returns {number}
   */
  _getNameplateY(frameHeight, extraOffsetPx = 0) {
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.width / (this.dpr || 1));
    const verticalOffset = (this.nameplateVerticalOffsetPx ?? 0) + extraOffsetPx;
    const controlsBottom = this._getControlsBottomCanvasY();
    if (controlsBottom != null) {
      // Drop by the plate's bottom inset so the drawn frame (not its layout box) meets the buttons' bottom.
      return controlsBottom - frameHeight * (1 - NAMEPLATE_INSETS.nameplate[3]) + verticalOffset;
    }
    const bottomInset = this.nameplateBottomInsetPx ?? 0;
    return canvasHeight - frameHeight - bottomInset + verticalOffset;
  }

  _getNameplateTypography() {
    return {
      primaryFontMax: 14,
      primaryFontMin: 10,
      secondaryFontMax: 10,
      secondaryFontMin: 8,
      tertiaryFontMax: 16,
      tertiaryFontMin: 11,
      labelPaddingX: 20,
      labelPaddingY: 6,
      lineGap: 3,
      nameTitleLineGap: 0,
      titleTertiaryLineGap: 1,
    };
  }

  _getPowerPlateTypography() {
    return {
      primaryFontMax: 18,
      primaryFontMin: 14,
      secondaryFontMax: 14,
      secondaryFontMin: 9,
      labelPaddingX: 18,
      labelPaddingY: 6,
      lineGap: 3,
    };
  }

  /**
   * @param {string} text
   * @param {number} maxSize
   * @param {number} minSize
   * @param {number} maxWidth
   * @param {boolean} [bold]
   * @returns {number}
   */
  _fitFontSizeForWidth(text, maxSize, minSize, maxWidth, bold = true) {
    const weight = bold ? 'bold ' : '';
    let size = maxSize;
    this.ctx.save();
    while (size >= minSize) {
      this.ctx.font = `${weight}${size}px "Exo 2", sans-serif`;
      if (this.ctx.measureText(text).width <= maxWidth) break;
      size--;
    }
    this.ctx.restore();
    return Math.max(minSize, size);
  }

  /**
   * Animated light-blue → grove-green gradient across power name text.
   * @param {string} text
   * @param {number} centerX
   * @param {number} centerY
   * @param {number} fontSize
   */
  _drawAnimatedPowerGradientText(text, centerX, centerY, fontSize) {
    this.ctx.font = `bold ${fontSize}px "Exo 2", sans-serif`;
    const textWidth = this.ctx.measureText(text).width;
    const timeSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const cycleSec = 2.4;
    const phase = (timeSec % cycleSec) / cycleSec;
    const span = textWidth * 1.6;
    const offset = (phase * 2 - 0.5) * span;
    const gradStart = centerX - textWidth / 2 + offset - span / 2;
    const gradEnd = centerX + textWidth / 2 + offset + span / 2;
    const gradient = this.ctx.createLinearGradient(gradStart, centerY, gradEnd, centerY);
    gradient.addColorStop(0, '#00EEFF');
    gradient.addColorStop(0.35, '#00FFAA');
    gradient.addColorStop(0.5, '#16fb16');
    gradient.addColorStop(0.65, '#00FFAA');
    gradient.addColorStop(1, '#00EEFF');
    this.ctx.fillStyle = gradient;
    this.ctx.fillText(text, centerX, centerY);
  }

  /**
   * Animated red/orange fire gradient across boss ability name (matches text-gradient-fire).
   * @param {string} text
   * @param {number} centerX
   * @param {number} centerY
   * @param {number} fontSize
   */
  _drawAnimatedBossFireGradientText(text, centerX, centerY, fontSize) {
    const display = String(text || '').toUpperCase();
    this.ctx.font = `bold ${fontSize}px "Exo 2", sans-serif`;
    const textWidth = this.ctx.measureText(display).width;
    const timeSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const cycleSec = 2.4;
    const phase = (timeSec % cycleSec) / cycleSec;
    const period = Math.max(textWidth * 1.35, 56);
    const shift = phase * period;
    const textLeft = centerX - textWidth / 2;
    const gradStart = textLeft - shift;
    const gradEnd = gradStart + period;
    const gradient = this.ctx.createLinearGradient(gradStart, centerY, gradEnd, centerY);
    gradient.addColorStop(0, '#ff8453');
    gradient.addColorStop(0.35, '#ff1616');
    gradient.addColorStop(0.5, '#ffb701');
    gradient.addColorStop(0.65, '#ff1616');
    gradient.addColorStop(1, '#ff8453');
    this.ctx.fillStyle = gradient;
    this.ctx.fillText(display, centerX, centerY);
  }

  /**
   * Measure a name/title pill (matches boss nameplate typography).
   * @param {string} primaryLine - Large bold line (typically uppercase name)
   * @param {string} [secondaryLine] - Smaller subtitle line
   * @param {{ frame?: 'nameplate'|'boss-nameplate'|'hero-power', fixedSize?: 'standard'|'power', tertiaryLine?: string }} [options]
   */
  _measureNameTitlePill(primaryLine, secondaryLine = '', options = {}) {
    const frameKey = options.frame === 'hero-power'
      ? 'hero-power'
      : options.frame === 'boss-nameplate'
        ? 'boss-nameplate'
        : 'nameplate';
    const isPowerFrame = frameKey === 'hero-power';
    const typography = isPowerFrame ? this._getPowerPlateTypography() : this._getNameplateTypography();
    const {
      primaryFontMax,
      primaryFontMin,
      secondaryFontMax,
      secondaryFontMin,
      tertiaryFontMax,
      tertiaryFontMin,
      labelPaddingX,
      labelPaddingY,
      lineGap,
      nameTitleLineGap,
      titleTertiaryLineGap,
    } = typography;
    const hasSecondary = Boolean(secondaryLine && secondaryLine.length > 0);
    const tertiaryLine = options.tertiaryLine ?? '';
    const hasTertiary = Boolean(tertiaryLine && tertiaryLine.length > 0);
    const displayPrimary = String(primaryLine || '').toUpperCase();
    const displayTertiary = hasTertiary ? String(tertiaryLine).toUpperCase() : '';

    if (options.fixedSize === 'standard') {
      const standard = this._getStandardNameplateDimensions(frameKey);
      const { frameHeight } = standard;
      let frameWidth = standard.frameWidth;
      if (options.growToFitTertiary && hasTertiary) {
        this.ctx.save();
        this.ctx.font = `bold ${tertiaryFontMax}px "Exo 2", sans-serif`;
        const tertiaryWidth = this.ctx.measureText(displayTertiary).width;
        this.ctx.restore();
        frameWidth = Math.max(frameWidth, Math.ceil(tertiaryWidth + labelPaddingX * 2));
      }
      const maxTextWidth = frameWidth - labelPaddingX * 2;
      const primaryFontSize = this._fitFontSizeForWidth(displayPrimary, primaryFontMax, primaryFontMin, maxTextWidth, true);
      let secondaryFontSize = secondaryFontMax;
      if (hasSecondary) {
        secondaryFontSize = this._fitFontSizeForWidth(secondaryLine, secondaryFontMax, secondaryFontMin, maxTextWidth, false);
      }
      let tertiaryFontSize = tertiaryFontMax;
      if (hasTertiary) {
        tertiaryFontSize = this._fitFontSizeForWidth(displayTertiary, tertiaryFontMax, tertiaryFontMin, maxTextWidth, true);
      }
      const lineHeight = primaryFontSize + 2;
      const tertiaryLineHeight = tertiaryFontSize + 2;
      return {
        frameWidth,
        frameHeight,
        labelWidth: frameWidth,
        labelHeight: frameHeight,
        hasSecondary,
        hasTertiary,
        primaryFontSize,
        secondaryFontSize,
        tertiaryFontSize,
        lineGap,
        nameTitleLineGap,
        titleTertiaryLineGap,
        lineHeight,
        tertiaryLineHeight,
        displayPrimary,
        displayTertiary,
      };
    }

    if (options.fixedSize === 'power') {
      const { frameHeight, minFrameWidth } = this._getPowerPlateBaseDimensions();

      const fitPowerFonts = (frameWidth) => {
        const maxTextWidth = frameWidth - labelPaddingX * 2;
        const primaryFontSize = this._fitFontSizeForWidth(displayPrimary, primaryFontMax, primaryFontMin, maxTextWidth, true);
        let secondaryFontSize = secondaryFontMax;
        if (hasSecondary) {
          secondaryFontSize = this._fitFontSizeForWidth(secondaryLine, secondaryFontMax, secondaryFontMin, maxTextWidth, false);
        }
        this.ctx.save();
        this.ctx.font = `bold ${primaryFontSize}px "Exo 2", sans-serif`;
        const primaryWidth = this.ctx.measureText(displayPrimary).width;
        let secondaryWidth = 0;
        if (hasSecondary) {
          this.ctx.font = `${secondaryFontSize}px "Exo 2", sans-serif`;
          secondaryWidth = this.ctx.measureText(secondaryLine).width;
        }
        this.ctx.restore();
        return { primaryFontSize, secondaryFontSize, primaryWidth, secondaryWidth };
      };

      let frameWidth = minFrameWidth;
      let { primaryFontSize, secondaryFontSize } = fitPowerFonts(frameWidth);
      const lineHeight = primaryFontSize + 2;
      return {
        frameWidth,
        frameHeight,
        labelWidth: frameWidth,
        labelHeight: frameHeight,
        hasSecondary,
        primaryFontSize,
        secondaryFontSize,
        lineGap,
        lineHeight,
        displayPrimary,
      };
    }

    const primaryFontSize = primaryFontMax;
    const secondaryFontSize = secondaryFontMax;

    this.ctx.save();
    this.ctx.font = `bold ${primaryFontSize}px "Exo 2", sans-serif`;
    const primaryWidth = this.ctx.measureText(displayPrimary).width;
    let secondaryWidth = 0;
    if (hasSecondary) {
      this.ctx.font = `${secondaryFontSize}px "Exo 2", sans-serif`;
      secondaryWidth = this.ctx.measureText(secondaryLine).width;
    }
    this.ctx.restore();

    const textWidth = Math.max(primaryWidth, secondaryWidth);
    const contentWidth = textWidth + (labelPaddingX * 2);
    const lineHeight = primaryFontSize + 2;
    const contentHeight = hasSecondary
      ? (labelPaddingY * 2) + lineHeight + lineGap + secondaryFontSize
      : (labelPaddingY * 2) + lineHeight;
    const { frameWidth, frameHeight } = this._fitNameplateFrameSize(contentWidth, contentHeight, frameKey);

    return {
      frameWidth,
      frameHeight,
      labelWidth: frameWidth,
      labelHeight: frameHeight,
      hasSecondary,
      primaryFontSize,
      secondaryFontSize,
      lineGap,
      lineHeight,
      displayPrimary,
    };
  }

  /**
   * Draw a name/title pill at canvas coordinates.
   * @param {number} x
   * @param {number} y
   * @param {string} primaryLine - Large bold line
   * @param {string} [secondaryLine] - Smaller line
   * @param {{ titleFirst?: boolean, frame?: 'nameplate'|'boss-nameplate'|'hero-power', fixedSize?: 'standard'|'power', animatedPrimaryGradient?: boolean, tertiaryLine?: string, animatedTertiaryGradient?: 'hero'|'boss' }} [options]
   */
  _drawNameTitlePillAt(x, y, primaryLine, secondaryLine = '', options = {}) {
    const frameKey = options.frame === 'hero-power'
      ? 'hero-power'
      : options.frame === 'boss-nameplate'
        ? 'boss-nameplate'
        : 'nameplate';
    const measureOptions = { frame: frameKey };
    if (options.fixedSize) measureOptions.fixedSize = options.fixedSize;
    if (options.growToFitTertiary) measureOptions.growToFitTertiary = true;
    if (options.tertiaryLine) measureOptions.tertiaryLine = options.tertiaryLine;
    const metrics = this._measureNameTitlePill(primaryLine, secondaryLine, measureOptions);
    const {
      frameWidth,
      frameHeight,
      hasSecondary,
      hasTertiary,
      primaryFontSize,
      secondaryFontSize,
      tertiaryFontSize,
      lineGap,
      nameTitleLineGap,
      titleTertiaryLineGap,
      lineHeight,
      tertiaryLineHeight,
      displayPrimary,
      displayTertiary,
    } = metrics;
    const titleFirst = options.titleFirst === true;
    const animatePrimary = options.animatedPrimaryGradient === true;
    const animateTertiary = options.animatedTertiaryGradient;

    this.ctx.save();
    this._drawNameplateFrameAt(x, y, frameWidth, frameHeight, frameKey);

    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    const centerX = x + frameWidth / 2;
    const centerY = y + frameHeight / 2;

    if (titleFirst && hasSecondary) {
      const blockHeight = secondaryFontSize + lineGap + lineHeight;
      const blockTop = centerY - blockHeight / 2;
      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.font = `${secondaryFontSize}px "Exo 2", sans-serif`;
      this.ctx.fillText(secondaryLine, centerX, blockTop + secondaryFontSize / 2);
      const primaryY = blockTop + secondaryFontSize + lineGap + lineHeight / 2;
      if (animatePrimary) {
        this._drawAnimatedPowerGradientText(displayPrimary, centerX, primaryY, primaryFontSize);
      } else {
        this.ctx.font = `bold ${primaryFontSize}px "Exo 2", sans-serif`;
        this.ctx.fillText(displayPrimary, centerX, primaryY);
      }
    } else if (hasTertiary && !titleFirst) {
      const nameTitleGap = nameTitleLineGap ?? Math.max(0, lineGap - 2);
      const titlePowerGap = titleTertiaryLineGap ?? lineGap;
      let blockHeight = lineHeight;
      if (hasSecondary) {
        blockHeight += nameTitleGap + secondaryFontSize;
        blockHeight += titlePowerGap + tertiaryLineHeight;
      } else {
        blockHeight += nameTitleGap + tertiaryLineHeight;
      }
      let cursorY = centerY - blockHeight / 2;
      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.font = `bold ${primaryFontSize}px "Exo 2", sans-serif`;
      this.ctx.fillText(displayPrimary, centerX, cursorY + lineHeight / 2);
      cursorY += lineHeight;
      if (hasSecondary) {
        cursorY += nameTitleGap;
        this.ctx.font = `${secondaryFontSize}px "Exo 2", sans-serif`;
        this.ctx.fillText(secondaryLine, centerX, cursorY + secondaryFontSize / 2);
        cursorY += secondaryFontSize + titlePowerGap;
      } else {
        cursorY += nameTitleGap;
      }
      const tertiaryY = cursorY + tertiaryLineHeight / 2;
      if (animateTertiary === 'hero') {
        this._drawAnimatedPowerGradientText(displayTertiary, centerX, tertiaryY, tertiaryFontSize);
      } else if (animateTertiary === 'boss') {
        this._drawAnimatedBossFireGradientText(displayTertiary, centerX, tertiaryY, tertiaryFontSize);
      } else {
        this.ctx.font = `bold ${tertiaryFontSize}px "Exo 2", sans-serif`;
        this.ctx.fillText(displayTertiary, centerX, tertiaryY);
      }
    } else if (hasSecondary) {
      const nameTitleGap = nameTitleLineGap ?? Math.max(0, lineGap - 2);
      const blockHeight = lineHeight + nameTitleGap + secondaryFontSize;
      const blockTop = centerY - blockHeight / 2;
      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.font = `bold ${primaryFontSize}px "Exo 2", sans-serif`;
      this.ctx.fillText(displayPrimary, centerX, blockTop + lineHeight / 2);
      this.ctx.font = `${secondaryFontSize}px "Exo 2", sans-serif`;
      this.ctx.fillText(secondaryLine, centerX, blockTop + lineHeight + nameTitleGap + secondaryFontSize / 2);
    } else {
      if (animatePrimary) {
        this._drawAnimatedPowerGradientText(displayPrimary, centerX, centerY, primaryFontSize);
      } else {
        this.ctx.fillStyle = '#FFFFFF';
        this.ctx.font = `bold ${primaryFontSize}px "Exo 2", sans-serif`;
        this.ctx.fillText(displayPrimary, centerX, centerY);
      }
    }

    this.ctx.restore();
    return metrics;
  }

  /**
   * @param {number} canvasMouseX
   * @param {number} canvasMouseY
   * @returns {boolean}
   */
  isCanvasPointOverHeroPowerNameplate(canvasMouseX, canvasMouseY) {
    const b = this._heroPowerNameplateBounds;
    if (!b) return false;
    return canvasMouseX >= b.x && canvasMouseX <= b.x + b.width
      && canvasMouseY >= b.y && canvasMouseY <= b.y + b.height;
  }

  /**
   * Left viewport inset for hero name / power nameplates — clears Pause + speed controls.
   * @returns {number}
   */
  _getHeroNameplateLeftViewportPx() {
    const fallback = this.heroNameplateLeftViewportPx ?? 130;
    if (typeof document === 'undefined') return fallback;
    const controls = document.querySelector('.canvas-container .controls')
      || document.querySelector('.controls');
    if (!controls) return fallback;
    const rect = controls.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return fallback;
    const gapAfterControlsPx = -8; /* was 12px; tuck 20px closer to speed button */
    return Math.max(fallback, Math.ceil(rect.right + gapAfterControlsPx));
  }

  /**
   * Draw hero name + power pills on boss waves (bottom-left, offset from viewport edge).
   * @param {number} [heroSpriteGroupOverride] - Survival rotation sprite group (1–campaignEnd)
   */
  drawHeroNameLabel(heroSpriteGroupOverride = null) {
    this._heroPowerNameplateBounds = null;

    const isSurvivalHero = heroSpriteGroupOverride != null
      || this.gameState?.survivalHeroSystem?.shouldDraw?.();

    if (!isSurvivalHero) {
      const layout = this._getHeroPowerPortraitLayout();
      if (!layout) return;
    }

    let spriteGroup = heroSpriteGroupOverride;
    if (spriteGroup == null && isSurvivalHero) {
      spriteGroup = this.gameState?.survivalHeroSystem?.getDisplayHeroGroup?.();
    }

    let heroPattern;
    if (spriteGroup != null) {
      const patternGroup = isGroveIncarnateHeroPatternGroup(spriteGroup)
        ? getGroveIncarnateHeroPatternGroup()
        : spriteGroup;
      heroPattern = getHeroPatternForWaveGroup(patternGroup);
    } else {
      const currentWaveGroup = this.gameState.waveSystem?.currentWaveGroup || 1;
      heroPattern = getHeroPatternForWaveGroup(currentWaveGroup);
    }
    if (!heroPattern) return;

    const heroName = heroPattern.name || 'Hero';
    const heroTitle = heroPattern.title || '';
    const powerName = heroPattern.powers?.[0]?.name || "The Knight's Blessing";

    const alpha = this._getHeroNameplateRevealAlpha();
    if (alpha <= 0) return;

    const canvasRect = this.canvas.getBoundingClientRect();
    const wave = this.gameState?.wave;
    const placementShiftX =
      isFinalSurvivalBossWaveGroup(this.gameState) && !!wave?.isPlacementPhase && !wave?.isActive
        ? (this.heroNameplateFinalSurvivalPlacementShiftPx ?? 30)
        : 0;
    const leftX = Math.max(0, this._getHeroNameplateLeftViewportPx() - canvasRect.left) + placementShiftX;
    const { frameHeight } = this._getStandardNameplateDimensions();
    const y = this._getNameplateY(frameHeight);

    this.ctx.save();
    this.ctx.globalAlpha = alpha;

    const metrics = this._drawNameTitlePillAt(leftX, y, heroName, heroTitle, {
      fixedSize: 'standard',
      growToFitTertiary: true,
      tertiaryLine: powerName,
      animatedTertiaryGradient: 'hero',
    });

    this.ctx.restore();

    this._heroPowerNameplateBounds = {
      x: leftX,
      y,
      width: metrics.frameWidth,
      height: metrics.frameHeight,
    };
  }

  /**
   * Draw boss name label at bottom right corner
   * Shows whenever boss graphic is displayed (including placement phase)
   * Name on first line (40% smaller font), title on second line in smaller font
   */
  drawBossNameLabel() {
    this._bossNameplateBounds = null;
    // Get boss pattern from bossSystem or CONFIG (bossSystem may not have it during placement)
    const bossPattern = (this.gameState?.bossSystem?.bossPattern ??
      (this.gameState?.waveSystem && getBossPatternForWaveGroup(this.gameState.waveSystem.currentWaveGroup))) ?? null;
    if (!bossPattern) return;
    const bossName = bossPattern.name || 'Unknown';
    const bossTitle = bossPattern.title || '';
    const abilityName = bossPattern.abilities?.[0]?.name || '';

    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const labelPadding = 20;
    const { frameWidth, frameHeight } = this._getStandardNameplateDimensions('boss-nameplate');
    const x = canvasWidth - frameWidth - labelPadding + (this.bossNameplateRightShiftPx ?? 0)
      + this.bossSidebarOffset + this._getBossNameplateSidebarCompensation();
    const y = this._getNameplateY(frameHeight);

    const drawOptions = { fixedSize: 'standard', frame: 'boss-nameplate' };
    if (abilityName) {
      drawOptions.tertiaryLine = abilityName;
      drawOptions.animatedTertiaryGradient = 'boss';
    }
    const metrics = this._drawNameTitlePillAt(x, y, bossName, bossTitle, drawOptions);
    this._bossNameplateBounds = { x, y, width: metrics.frameWidth, height: metrics.frameHeight };
  }

  /**
   * Draw boss ability text that floats up and fades away
   * Using DOM overlay instead of canvas for reliable font sizing
   */
  drawBossAbilityTexts() {
    // Fallback: recreate container if missing
    if (!this.bossTextContainer) {
      // Try to find existing container first
      const existing = document.getElementById('bossAbilityTextContainer');
      if (existing) {
        this.bossTextContainer = existing;
      } else {
        // Recreate it
        this.setupBossTextContainer();
        if (!this.bossTextContainer) {
          console.error('Failed to create container, aborting text draw');
          return;
        }
      }
    }
    if (this.bossAbilityTexts.length === 0) {
      return;
    }
    
    const now = Date.now();
    this._updateBossSidebarOffset();
    // Use CSS dimensions directly (container matches canvas size)
    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    
    const edge = this.bossAbilityFloatEdgeInsetPx ?? 4;
    const bottomInset = this.bossAbilityFloatBottomInsetPx ?? 72;
    const summonedStack = this.bossAbilityFloatSummonedStackPx ?? 118;
    const risePx = this.bossAbilityFloatRisePx ?? 12;
    // Hug the bottom-right corner; sidebar offset shifts with the boss portrait.
    const fixedX = canvasWidth - edge + this.bossSidebarOffset;
    const fixedStartY = canvasHeight - bottomInset;
    const summonedFixedX = fixedX - 18;
    const summonedFixedStartY = fixedStartY - summonedStack;
    
    this.bossAbilityTexts = this.bossAbilityTexts.filter(textAnim => {
      const elapsed = (now - textAnim.startTime) / 1000; // Convert to seconds
      const progress = elapsed / textAnim.duration;
      
      if (progress >= 1) {
        // Remove completed animation
        if (textAnim.element && textAnim.element.parentNode) {
          textAnim.element.parentNode.removeChild(textAnim.element);
        }
        return false;
      }

      // Don't show yet if startTime was staggered into the future
      if (elapsed < 0) return true;

      const layer = textAnim.layer ?? 'main';
      if (!textAnim.element) {
        const fontSize = getBossAbilityFontSize(textAnim.text, layer);
        const created = createBossAbilityFloatElement(textAnim.text, {
          fontSize,
          layer,
          tone: textAnim.tone,
          caster: textAnim.caster,
          duration: textAnim.duration,
        });
        textAnim.element = created.root;
        textAnim.wordEl = created.word;
        this.bossTextContainer.appendChild(textAnim.element);
      }

      // A slow lift; the card's own outro does the fading.
      const floatDistance = progress * risePx;
      const isHero = layer === 'hero';
      const baseX = isHero
        ? edge
        : (layer === 'summoned' ? summonedFixedX : fixedX);
      const baseStartY = isHero
        ? (canvasHeight - bottomInset)
        : (layer === 'summoned' ? summonedFixedStartY : fixedStartY);
      const y = baseStartY - floatDistance;
      const fadeStart = 0.94;
      const opacity = progress < fadeStart ? 1 : 1 - (progress - fadeStart) / (1 - fadeStart);
      const zIndex = layer === 'summoned' ? 100000 : 100001;

      // Measure untransformed word width so long names clamp correctly (pop scale is CSS).
      const layoutWidth = textAnim.wordEl?.offsetWidth
        || textAnim.element.offsetWidth
        || 0;
      const textWidth = layoutWidth * 1.12;
      const bottomPos = canvasHeight - y;

      const el = textAnim.element;
      el.style.position = 'absolute';
      el.style.pointerEvents = 'none';
      el.style.zIndex = String(zIndex);
      el.style.bottom = `${bottomPos}px`;
      el.style.opacity = String(opacity);
      if (isHero) {
        const maxLeft = Math.max(edge, canvasWidth - textWidth - edge);
        const leftPos = Math.max(edge, Math.min(maxLeft, baseX));
        el.style.left = `${leftPos}px`;
        el.style.right = 'auto';
      } else {
        const preferredRight = canvasWidth - baseX;
        const rightPos = this._clampBossAbilityTextRight(preferredRight, textWidth, canvasWidth);
        el.style.right = `${rightPos}px`;
        el.style.left = 'auto';
      }

      return true; // Keep active animations
    });
  }

  /**
   * Trigger boss ability text animation.
   * If another ability text started within the last second, stagger this one by 1 second so they don't overlap.
   *
   * Defensive hygiene: sweep expired entries (and orphan DOM nodes) on every push,
   * and hard-cap the queue. Normally `drawBossAbilityTexts` (which runs from
   * `drawBossImage` every frame) handles cleanup, and `clearBossVisualRelics` drains
   * the queue whenever the boss isn't visible. But if the draw path ever stops
   * running mid-cast (e.g. an exotic UI state where neither boss-visible nor
   * boss-hidden conditions fully resolve), entries could otherwise linger. The sweep
   * + cap means nothing ever accumulates beyond a tight bound regardless.
   * @param {string} abilityName - Name of the ability (e.g., "SCATTER STRIKE")
   * @param {{ layer?: 'main'|'summoned'|'hero', tone?: 'fire'|'grove', caster?: string }} [options]
   *   caster: boss or hero name for the line over the title.
   */
  triggerBossAbilityText(abilityName, options = {}) {
    const now = Date.now();
    const staggerDelay = 1000; // 1 second between overlapping ability texts

    // Sweep expired entries first so they don't influence stagger calc and don't pile up
    // if the draw path has been stalled. duration is in seconds; allow a small grace
    // window so we don't fight the draw-path's natural removal.
    const list = this.bossAbilityTexts;
    let writeIdx = 0;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const elapsedMs = now - t.startTime;
      const lifetimeMs = (t.duration || 3.75) * 1000 + 500; // 500ms grace
      if (elapsedMs >= lifetimeMs) {
        // Drop expired entry; also drop any orphan DOM node
        if (t.element?.parentNode) {
          t.element.parentNode.removeChild(t.element);
        }
        continue;
      }
      if (writeIdx !== i) list[writeIdx] = t;
      writeIdx++;
    }
    list.length = writeIdx;

    // Hard cap on queue size — boss casts in flight rarely exceed 4-6, so 16 is well
    // above any legitimate need but well below "something is broken".
    const MAX_QUEUE = 16;
    while (list.length >= MAX_QUEUE) {
      const oldest = list.shift();
      if (oldest?.element?.parentNode) {
        oldest.element.parentNode.removeChild(oldest.element);
      }
    }

    let startTime = now;
    // If another text started very recently (within 1 second), stagger this one
    let latestRecentStart = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if ((now - t.startTime) < staggerDelay && t.startTime > latestRecentStart) {
        latestRecentStart = t.startTime;
      }
    }
    if (latestRecentStart !== -Infinity) {
      startTime = latestRecentStart + staggerDelay;
    }

    list.push({
      text: abilityName.toUpperCase(),
      startTime,
      duration: ABILITY_TITLE_DURATION,
      startY: 0,
      layer: options.layer ?? 'main',
      tone: options.tone === 'grove' ? 'grove' : 'fire',
      caster: options.caster || '',
    });
  }

  clearSummonedBossVisualRelics() {
    this.bossAbilityTexts = this.bossAbilityTexts.filter((t) => {
      if (t.layer === 'summoned') {
        if (t.element?.parentNode) t.element.parentNode.removeChild(t.element);
        return false;
      }
      return true;
    });
    if (this.summonedBossPowerSpeechBubble?.parentElement) {
      this.summonedBossPowerSpeechBubble.remove();
      this.summonedBossPowerSpeechBubble = null;
      this.summonedBossPowerSpeechBubbleFadeOutStart = null;
    }
  }

  /**
   * Drop boss-portrait chrome while keeping hero ability floats (wave group 30).
   */
  _clearBossOnlyVisualRelics() {
    this.resetBossPlacementReveal();
    this.bossAbilityTexts = this.bossAbilityTexts.filter((t) => {
      if (t.layer === 'hero') return true;
      if (t.element?.parentNode) t.element.parentNode.removeChild(t.element);
      return false;
    });
    if (this.bossPowerSpeechBubble?.parentElement) {
      this.bossPowerSpeechBubble.remove();
      this.bossPowerSpeechBubble = null;
      this.bossPowerSpeechBubbleFadeOutStart = null;
    }
    this.clearSummonedBossVisualRelics();
  }

  /**
   * Remove boss ability name overlays and power speech (DOM). Used when the boss portrait is hidden:
   * `drawBossAbilityTexts()` only runs inside `drawBossImage()`, so otherwise queued labels never expire.
   */
  clearBossVisualRelics() {
    this.resetBossPlacementReveal();
    this.resetHeroPlacementReveal();
    this.bossAbilityTexts.forEach((t) => {
      if (t.element?.parentNode) {
        t.element.parentNode.removeChild(t.element);
      }
    });
    this.bossAbilityTexts = [];
    if (this.bossPowerSpeechBubble?.parentElement) {
      this.bossPowerSpeechBubble.remove();
      this.bossPowerSpeechBubble = null;
      this.bossPowerSpeechBubbleFadeOutStart = null;
    }
    this.clearSummonedBossVisualRelics();
    this.clearHeroPowerSpeechBubble();
    clearAshFireballSigils();
    clearBossSigils();
  }

  /**
   * Boss targeting sigils (Ash's Fireball and the rest), clipped hard to the island so nothing
   * spills past the map hexes. `ground` (washes, Purify's pentagram) goes under the fires;
   * `overlay` (the circles) goes over them.
   * @param {'ground' | 'overlay'} [layer]
   */
  drawBossSigils(gridSystem, layer = 'ground') {
    const ash = ashFireballSigilsActive();
    const boss = bossSigilsActive();
    if (!ash && !boss) return;
    const ctx = this.ctx;
    ctx.save();
    const geo = gridSystem ? this._mapBoardGeometry(gridSystem) : null;
    if (geo?.shadow) {
      ctx.translate(this.offsetX, this.offsetY);
      ctx.clip(geo.shadow);
      ctx.translate(-this.offsetX, -this.offsetY);
    }
    if (layer === 'overlay') {
      if (boss) paintBossSigils(this);
      if (ash) paintAshFireballSigils(this);
    } else {
      if (boss) paintBossSigilGround(this);
      if (ash) paintAshFireballSigilGround(this);
    }
    ctx.restore();
  }

  /**
   * Get hex background sprite image based on hex type and variation
   * @param {string} hexType - Hex type ('path', 'normal', or 'town_ring')
   * @param {number} variation - Variation number (1-based)
   * @returns {Image|null} Hex background sprite image or null if not loaded
   */
  getHexBackgroundSprite(hexType, variation) {
    const key = `${hexType}_${variation}`;
    const img = this.hexBackgroundSprites.get(key);
    // Return null if image doesn't exist or hasn't loaded yet
    // Check if image is loaded (complete and has dimensions)
    if (!img) {
      return null;
    }
    // Image might be loading - check if it's complete
    if (!img.complete) {
      return null; // Still loading
    }
    // Image might have errored - check if it has dimensions
    if (img.naturalWidth === 0 || img.naturalHeight === 0) {
      return null; // Failed to load
    }
    return img;
  }

  /**
   * Get deterministic variation number for a hex based on its coordinates
   * This ensures each hex always uses the same variation
   * Weighted so variation 1 is most common, followed by 2 (90% as likely), 3 (81% as likely), etc.
   * Each variation has 10% less chance than the previous one (0.9 multiplier)
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {number} maxVariations - Maximum number of variations available
   * @returns {number} Variation number (1-based)
   */
  getHexVariation(q, r, maxVariations = 13) {
    // Simple hash function for deterministic but natural-looking distribution
    // Use a combination that produces good distribution without visible patterns
    const hash = Math.abs((q * 73856093) ^ (r * 19349663)) % 1000000;
    
    // Calculate weights with 10% decrease per variation
    // Variation 1: weight = 1.0 (100%)
    // Variation 2: weight = 0.9 (90%)
    // Variation 3: weight = 0.9^2 = 0.81 (81%)
    // Variation 4: weight = 0.9^3 = 0.729 (72.9%)
    // etc.
    const weights = [];
    let totalWeight = 0;
    
    for (let i = 0; i < maxVariations; i++) {
      const weight = Math.pow(0.9, i); // Each variation is 90% as likely as the previous
      weights.push(weight);
      totalWeight += weight;
    }
    
    // Normalize weights to create cumulative distribution (0-1000000 range for precision)
    const cumulativeWeights = [];
    let cumulative = 0;
    for (let i = 0; i < weights.length; i++) {
      cumulative += (weights[i] / totalWeight) * 1000000;
      cumulativeWeights.push(Math.round(cumulative));
    }
    // Ensure last weight is exactly 1000000 to cover all hash values
    cumulativeWeights[cumulativeWeights.length - 1] = 1000000;
    
    // Find which variation the hash value falls into
    for (let i = 0; i < cumulativeWeights.length; i++) {
      if (hash < cumulativeWeights[i]) {
        return i + 1; // Return 1-based variation number
      }
    }
    
    // Fallback to last variation (shouldn't happen, but just in case)
    return maxVariations;
  }

  /**
   * Generate rain particles for rain towers
   * @param {Object} tower - Rain tower data
   * @param {Array} affectedHexes - Array of hex coordinates the tower affects
   */
  generateRainParticles(tower, affectedHexes) {
    if (!CONFIG.USE_WATER_PARTICLES) return;
    const powerLevel = tower.powerLevel || 1;

    // Continuous emitter: honor Simple water thinning + the global live-particle
    // budget. Stream floor keeps rain from hard-stopping under load (same heartbeat
    // fix as jet/spread). Without any budget, one lvl-4 rain tower alone can hold
    // ~900 live droplets.
    const emitScale =
      this.getWaterParticleCountScale() * this._particleBudgetScale({ stream: true });
    if (emitScale <= 0) return;
    
    // Spawn chance per hex — denser L1 so it reads on the map; still stepped up through L4
    // (gaps between 2→3 and 3→4 tightened after lifting L1 toward L2)
    let spawnChance;
    switch (powerLevel) {
      case 1: spawnChance = 0.072; break;   // was ~3.9% — closer to L2, still clearly lighter
      case 2: spawnChance = 0.100; break;   // was ~9.4%
      case 3: spawnChance = 0.155; break;   // was ~18.8%
      case 4: spawnChance = 0.255; break;   // was ~39.1%
      case 5: spawnChance = 0.355; break;   // supercharged power: same L3→L4 step
      default: spawnChance = 0.072; break;
    }
    spawnChance *= emitScale;
    
    // Short-lived drops (fall + splash ≈ 0.55s) instead of 2s drifting blobs, so a
    // denser-looking shower still holds fewer live objects.
    spawnChance *= 1.6;
    const drops = this.rainDrops;
    if (drops.length >= 1200) return;
    const hexR = CONFIG.HEX_RADIUS;
    const levelScale = 0.9 + (powerLevel - 1) * 0.1;
    for (let h = 0; h < affectedHexes.length; h++) {
      if (Math.random() >= spawnChance) continue;
      const hexCoord = affectedHexes[h];
      const d = this.rainDropPool.pop() || {};
      // Landing point inside the hex (pointy-top: wider than tall)
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * hexR * 0.72;
      d.towerId = tower.id;
      d.hexQ = hexCoord.q;
      d.hexR = hexCoord.r;
      d.gx = Math.cos(ang) * rad;
      d.gy = Math.sin(ang) * rad * 0.86;
      // Low start so streaks overlap at most about half a hex above the rain area.
      d.z = 22 + Math.random() * 22;
      d.z0 = d.z;
      d.vz = 220 + Math.random() * 70;
      d.splash = -1;
      d.size = levelScale * (0.85 + Math.random() * 0.4);
      d.seed = Math.random() * 6.283;
      drops.push(d);
    }
  }

  /**
   * Extra size/alpha on jet + spread streams so power 2–5 read thicker than power 1.
   * Power 1 is left at 1× (locked). Compensates for existing L2 size being slightly under L1.
   * L3 +10% / L4 +20% / L5 +30% vs prior look (thickness + brightness).
   * @param {number} powerLevel
   * @returns {{ size: number, alpha: number }}
   */
  _getJetSpreadStreamPowerLook(powerLevel) {
    switch (powerLevel) {
      case 2: return { size: 1.22, alpha: 1.12 };
      case 3: return { size: 1.276, alpha: 1.342 };
      case 4: return { size: 1.488, alpha: 1.608 };
      case 5: return { size: 1.70, alpha: 1.874 };
      default: return { size: 1, alpha: 1 };
    }
  }

  /**
   * Extra beam ribbon / bloom scale for jet + spread (L1–L2 unchanged).
   * @param {number} powerLevel
   * @returns {number}
   */
  _getJetSpreadPowerVisualBoost(powerLevel) {
    if (powerLevel >= 5) return 1.3;
    if (powerLevel === 4) return 1.2;
    if (powerLevel === 3) return 1.1;
    return 1;
  }

  /**
   * Generate tiny filler particles to ensure visual coverage
   * @param {Object} tower - Tower object
   * @param {number} screenStartX - Starting X position
   * @param {number} screenStartY - Starting Y position
   * @param {number} screenTargetX - Target X position
   * @param {number} screenTargetY - Target Y position
   */
  generateFillerParticles(tower, screenStartX, screenStartY, screenTargetX, screenTargetY, beamIndex = -1) {
    const deltaX = screenTargetX - screenStartX;
    const deltaY = screenTargetY - screenStartY;
    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
    
    const rangeLevel = tower.rangeLevel || 1;
    const powerLevel = tower.powerLevel || 1;
    const isSpreadTower = tower.type === CONFIG.TOWER_TYPE_SPREAD;
    const isJetTower = tower.type === CONFIG.TOWER_TYPE_JET;
    const organic = !!CONFIG.ORGANIC_WATER_STREAMS && (isJetTower || isSpreadTower);
    
    
    // Calculate how many filler particles we need based on distance and power level
    // Use range-based density to ensure shorter ranges still look dense
    
    // Adjust filler particle density based on range level (shorter ranges need more)
    // Use same density for jet and spread towers
    let fillerDensityDivisor;
      switch (rangeLevel) {
        case 1: fillerDensityDivisor = 15; break; // Range 1: higher density
        case 2: fillerDensityDivisor = 20; break; // Range 2: medium-high density
        case 3: fillerDensityDivisor = 25; break; // Range 3: medium density
        case 4: fillerDensityDivisor = 30; break; // Range 4: current density
        default: fillerDensityDivisor = 30; break;
    }
    // Organic: the stream rope fills the corridor; fillers are just a light aerosol
    if (organic) fillerDensityDivisor *= 5;
    
    const baseFillerCount = Math.max(2, Math.floor(distance / fillerDensityDivisor));
    // Continuous 60 Hz stream emitter — stochastic scale (no min-1 floor) + stream
    // budget floor so beams stay visibly spraying under heavy particle load.
    const fillerCount = this.scaledParticleCountStochastic(
      Math.floor(baseFillerCount * (0.7 + powerLevel * 0.3)),
      { stream: true, jetStream: true }
    );
    if (fillerCount <= 0) return;
    
    for (let i = 0; i < fillerCount; i++) {
      // Distribute particles along the path
      const progress = (i + 0.5) / fillerCount; // Offset to avoid edge particles
      const particleX = screenStartX + deltaX * progress;
      const particleY = screenStartY + deltaY * progress;
      
      // Tight lateral jitter — stay on the hit-hex corridor (not neighboring columns)
      const lateral = organic ? 2.2 : 3;
      const randomOffsetX = (Math.random() - 0.5) * lateral;
      const randomOffsetY = (Math.random() - 0.5) * lateral;
      
      // Very slow movement in the spray direction with minimal randomness
      const sprayDirectionX = deltaX / distance;
      const sprayDirectionY = deltaY / distance;
      const baseSpeed = 5 + Math.random() * 10; // Very slow: 5-15 pixels/second
      const velocityX = sprayDirectionX * baseSpeed + (Math.random() - 0.5) * 3; // Minimal randomness
      const velocityY = sprayDirectionY * baseSpeed + (Math.random() - 0.5) * 3;
      
      // Create tiny particle with same life as main stream particles
      const particle = this.createWaterParticle(
        particleX + randomOffsetX,
        particleY + randomOffsetY,
        velocityX,
        velocityY,
        0.55 + Math.random() * 0.35,
        this.getRandomBrightWaterColor(), // Use brighter colors for better visibility
        tower.q, // Pass tower hex coordinates
        tower.r
      );
      
      if (organic) {
        // Micro mist flecks dominate; a few mid droplets for sparkle. Soft sprite baked once.
        const roll = Math.random();
        if (roll < 0.62) {
          particle.size = 0.28 + Math.random() * 0.55; // micro 0.28–0.83
        } else if (roll < 0.9) {
          particle.size = 0.85 + Math.random() * 1.1; // small 0.85–1.95
        } else {
          particle.size = 1.8 + Math.random() * (0.8 + powerLevel * 0.45); // rare mid
        }
        if (isSpreadTower) particle.size *= powerLevel === 1 ? 1.1 : 1.18;
        particle.sizeMultiplier = 0.75 + Math.random() * 0.45;
        particle.spriteVariant = roll < 0.9 ? 'soft' : 'bead';
        particle.alphaScale = 0.55 + Math.random() * 0.3;
      } else {
        // Progressive size range based on power level (same for jet and spread towers)
        let sizeRange;
        switch (powerLevel) {
          case 1: sizeRange = 1.0; break; // Level 1: 1.0-2.0 pixels (smallest range - unchanged)
          case 2: sizeRange = 2.5; break; // Level 2: 1.0-3.5 pixels (much larger range)
          case 3: sizeRange = 4.0; break; // Level 3: 1.0-5.0 pixels (even larger range)
          case 4: sizeRange = 5.5; break; // Level 4: 1.0-6.5 pixels
          case 5: sizeRange = 7.0; break; // Level 5: 1.0-8.0 pixels (supercharged power)
          default: sizeRange = 1.0; break;
        }
        particle.size = 1.0 + Math.random() * sizeRange; // Progressive size range
        // Spread towers: 25% larger particles (applies to ALL 5 beams, not just center)
        if (isSpreadTower) {
          // SPECIAL FIX: For power level 1, reduce center beam (index 0) filler particle size
          // to match the main particle adjustment and compensate for visual density
          // Then increase all power level 1 filler particles by 50%, then reduce by 25%
          if (powerLevel === 1 && beamIndex === 0) {
            particle.size *= 1.125; // 1.5 * 0.75 = 25% reduction for center beam filler particles at power 1
          } else if (powerLevel === 1) {
            particle.size *= 1.40625; // 1.875 * 0.75 = 25% reduction for flanking beam filler particles at power 1
          } else {
            particle.size *= 1.25; // Normal 25% increase for other beams
          }
        }
        particle.sizeMultiplier = 0.8 + Math.random() * 0.4; // 0.8-1.2 multiplier for size variation
      }
      if (isJetTower || isSpreadTower) {
        const look = this._getJetSpreadStreamPowerLook(powerLevel);
        particle.size *= look.size;
        particle.alphaScale = (particle.alphaScale ?? 1) * look.alpha;
      }
      particle.maxDistance = distance * 0.08; // 8% for all towers
      particle.startOffsetX = particle.offsetX;
      particle.startOffsetY = particle.offsetY;
      particle.jetStream = true;
      
      // Add to tower's particle array
      if (!this.waterParticles.has(tower.id)) {
        this.waterParticles.set(tower.id, []);
      }
      this.waterParticles.get(tower.id).push(particle);
    }
  }

  /**
   * Power-tier look for pulsing water bursts. Short-lived so map tiles show between pulses;
   * higher power adds denser / faster spray more than linger time.
   * @param {number} powerLevel
   */
  _getPulseBurstTier(powerLevel) {
    const level = Math.min(5, Math.max(1, Math.floor(Number(powerLevel) || 1)));
    // reachMult is vs first-ring neighbor distance — cover the tower hex plus the
    // adjacent ring, with only a slight spill into the next ring. Coverage is nearly
    // level-matched; power reads as thickness/density (droplets, shellWidth, size, alpha).
    // L1 baseline density; L2/L3/L4 bumped +10% / +20% / +30% for clearer power read.
    switch (level) {
      case 1:
        return {
          droplets: 36, arcs: 9, reachMult: 1.48, drift: 220, grow: 8,
          size: 5.5, flash: 1.15, shellWidth: 7, life: 0.38, alpha: 1.0,
        };
      case 2:
        return {
          droplets: 51, arcs: 12, reachMult: 1.51, drift: 270, grow: 11,
          size: 7.2, flash: 1.38, shellWidth: 8.8, life: 0.46, alpha: 1.16,
        };
      case 3:
        return {
          droplets: 70, arcs: 17, reachMult: 1.54, drift: 324, grow: 14,
          size: 9.0, flash: 1.62, shellWidth: 10.8, life: 0.55, alpha: 1.32,
        };
      case 5:
        return {
          droplets: 122, arcs: 28, reachMult: 1.58, drift: 444, grow: 22,
          size: 13.2, flash: 2.28, shellWidth: 15.2, life: 0.75, alpha: 1.68,
        };
      case 4:
      default:
        return {
          droplets: 94, arcs: 22, reachMult: 1.56, drift: 384, grow: 18,
          size: 11.1, flash: 1.95, shellWidth: 13, life: 0.65, alpha: 1.5,
        };
    }
  }

  /**
   * Spawn a sharp outward water burst from a pulsing tower center
   * (flash + expanding spray arcs + fast droplets — not lingering mist).
   * @param {Object} tower
   * @returns {boolean} whether FX were spawned
   */
  spawnPulseBurst(tower) {
    if (!tower || CONFIG.DISABLE_ALL_WATER_EFFECTS || !CONFIG.USE_WATER_PARTICLES) return false;

    const powerLevel = Math.min(5, Math.max(1, Math.floor(Number(tower.powerLevel) || 1)));
    const tier = this._getPulseBurstTier(powerLevel);
    const simplified = this.isSimplifiedWaterVisualsEnabled();
    const countScale = simplified ? 0.55 : 1;
    // Opacity comes from getWaterVisualAlphaScale() at draw time — Simple water only thins counts.
    const alphaScale = (CONFIG.PULSING_WATER_BURST_ALPHA_SCALE ?? 0.95) * tier.alpha;

    const hexRadius = CONFIG.HEX_RADIUS;
    // Visuals cover the tower hex plus the first ring of adjacent hexes (neighbor
    // center distance), with a slight spill into the next ring — do not follow Range Extender AoE.
    const firstRingDist = hexRadius * Math.sqrt(3);
    const maxReach = firstRingDist * tier.reachMult;
    const TAU = Math.PI * 2;
    const [glowR, glowG, glowB] = this._getPulsingBurstGlowRgb();
    const [coreR, coreG, coreB] = this._getPulsingBurstRgb();

    (this._pulsePopAt || (this._pulsePopAt = new Map())).set(tower.id, performance.now());

    // Fill the tower hex, then a brief splash; dies fast so tiles show between pulses
    const flashLife = 0.14 + powerLevel * 0.02;
    this.pulseBurstFlashes.push({
      hexQ: tower.q,
      hexR: tower.r,
      life: flashLife,
      maxLife: flashLife,
      radius: hexRadius * (0.42 + powerLevel * 0.06),
      hexFill: true,
      alpha: tier.flash * alphaScale,
      r: coreR,
      g: coreG,
      b: coreB,
      glowR,
      glowG,
      glowB,
    });

    this.pulseBurstShells.push({
      kind: 'ring',
      hexQ: tower.q,
      hexR: tower.r,
      age: 0,
      duration: 0.34 + powerLevel * 0.02,
      maxRadius: maxReach * 0.92,
      alpha: Math.min(1, 0.85 * alphaScale),
    });

    // Broken spray arcs riding behind the shockwave
    const arcCount = Math.max(4, Math.round((simplified ? tier.arcs * 0.3 : tier.arcs * 0.5) * countScale));
    for (let i = 0; i < arcCount; i++) {
      const [ar, ag, ab] = this._getPulsingBurstRgb();
      const [gr, gg, gb] = this._getPulsingBurstGlowRgb();
      const span = (0.4 + Math.random() * 1.05) * (0.9 + powerLevel * 0.04);
      const startAngle = Math.random() * TAU;
      this.pulseBurstShells.push({
        hexQ: tower.q,
        hexR: tower.r,
        age: -Math.random() * 0.04,
        duration: 0.22 + Math.random() * 0.14 + powerLevel * 0.02,
        maxRadius: maxReach * (0.72 + Math.random() * 0.28),
        lineWidth: tier.shellWidth * (0.7 + Math.random() * 0.6),
        alpha: (0.55 + Math.random() * 0.35) * alphaScale,
        startAngle,
        endAngle: startAngle + span,
        radiusWarp: 0.92 + Math.random() * 0.14,
        r: ar,
        g: ag,
        b: ab,
        glowR: gr,
        glowG: gg,
        glowB: gb,
        hasOrangeAccent: Math.random() < 0.45,
      });
    }

    // Fast outward droplets (not soft fog clouds)
    const hardCap = 360;
    const room = Math.max(0, hardCap - this.pulseMists.length);
    const dropletCount = Math.min(room, Math.max(18, Math.round(tier.droplets * countScale)));

    const lobeCount = Math.max(6, Math.round(7 + powerLevel * 1.5));
    const lobes = [];
    for (let i = 0; i < lobeCount; i++) {
      lobes.push({
        angle: Math.random() * TAU,
        spread: 0.2 + Math.random() * 0.55,
        reachBias: 0.8 + Math.random() * 0.2,
        speedBias: 0.7 + Math.random() * 0.55,
      });
    }

    for (let i = 0; i < dropletCount; i++) {
      let p = this.pulseMistPool.pop();
      if (!p) p = {};

      const lobe = lobes[i % lobes.length];
      const angle = lobe.angle + (Math.random() - 0.5) * lobe.spread;
      const finalAngle = Math.random() < 0.15 ? Math.random() * TAU : angle;
      const birth = Math.random() * 3;
      const drift = tier.drift * lobe.speedBias * (0.55 + Math.random() * 0.65);

      p.hexQ = tower.q;
      p.hexR = tower.r;
      p.ox = Math.cos(finalAngle) * birth;
      p.oy = Math.sin(finalAngle) * birth;
      p.vx = Math.cos(finalAngle) * drift;
      p.vy = Math.sin(finalAngle) * drift;
      // Short life with a hard cutoff so bursts don't linger into the next pulse
      p.life = tier.life * (0.75 + Math.random() * 0.35);
      p.maxLife = p.life;
      p.size = tier.size * (0.55 + Math.random() * 0.7);
      p.grow = tier.grow * (0.35 + Math.random() * 0.45);
      p.maxReach = Math.min(maxReach, maxReach * lobe.reachBias * (0.88 + Math.random() * 0.18));
      p.friction = 0.86 + Math.random() * 0.06;
      p.alphaScale = alphaScale * (0.7 + Math.random() * 0.35);
      // Stretch along travel direction — reads as flung water, not a round fog puff
      p.stretch = 1.35 + Math.random() * 1.1;
      p.rotation = finalAngle;
      const [r, g, b] = this._getPulsingBurstRgb();
      const [gr, gg, gb] = this._getPulsingBurstGlowRgb();
      p.r = r;
      p.g = g;
      p.b = b;
      p.glowR = gr;
      p.glowG = gg;
      p.glowB = gb;
      // Only some droplets carry an orange highlight speck
      p.hasOrangeAccent = Math.random() < 0.35;
      p.isSparkle = Math.random() < 0.22;
      this.pulseMists.push(p);
    }

    // Extra droplets that stay on the tower hex so the center tile reads as hit
    const centerCount = Math.min(
      Math.max(0, hardCap - this.pulseMists.length),
      Math.max(6, Math.round(12 * countScale))
    );
    for (let i = 0; i < centerCount; i++) {
      let p = this.pulseMistPool.pop();
      if (!p) p = {};
      const angle = Math.random() * TAU;
      const birth = Math.random() * hexRadius * 0.45;
      p.hexQ = tower.q;
      p.hexR = tower.r;
      p.ox = Math.cos(angle) * birth;
      p.oy = Math.sin(angle) * birth;
      p.vx = Math.cos(angle) * (18 + Math.random() * 28);
      p.vy = Math.sin(angle) * (18 + Math.random() * 28);
      p.life = tier.life * (0.7 + Math.random() * 0.3);
      p.maxLife = p.life;
      p.size = tier.size * (0.7 + Math.random() * 0.5);
      p.grow = tier.grow * 0.25;
      p.maxReach = hexRadius * 0.72;
      p.friction = 0.82 + Math.random() * 0.08;
      p.alphaScale = alphaScale * (0.75 + Math.random() * 0.3);
      p.stretch = 1.05 + Math.random() * 0.4;
      p.rotation = angle;
      const [r, g, b] = this._getPulsingBurstRgb();
      const [gr, gg, gb] = this._getPulsingBurstGlowRgb();
      p.r = r;
      p.g = g;
      p.b = b;
      p.glowR = gr;
      p.glowG = gg;
      p.glowB = gb;
      p.hasOrangeAccent = Math.random() < 0.3;
      p.isSparkle = Math.random() < 0.18;
      this.pulseMists.push(p);
    }

    return true;
  }

  /**
   * Consume pending / pulseBurstId flags and advance mist blast FX.
   * @param {number} deltaTime
   */
  updatePulseBursts(deltaTime) {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS || !CONFIG.USE_WATER_PARTICLES) {
      if (this.pulseMists.length || this.pulseBurstShells.length || this.pulseBurstFlashes.length) {
        this._clearPulseBursts();
      }
      const towersOff = this.gameState?.towerSystem?.getAllTowers?.();
      if (towersOff) {
        for (let i = 0; i < towersOff.length; i++) {
          const t = towersOff[i];
          if (t?.pendingPulseBurst) t.pendingPulseBurst = false;
        }
      }
      return;
    }

    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));

    // Spawn from pending flag AND/OR monotonic pulseBurstId (fast speed tiers used to
    // lose bursts when flashTime never fully decayed between shots).
    const towers = this.gameState?.towerSystem?.getAllTowers?.();
    if (towers) {
      for (let i = 0; i < towers.length; i++) {
        const tower = towers[i];
        if (!tower || tower.type !== CONFIG.TOWER_TYPE_PULSING) continue;
        const burstId = tower.pulseBurstId || 0;
        const lastId = this._pulsingLastBurstIdByTower.get(tower.id) || 0;
        const shouldSpawn = !!tower.pendingPulseBurst || burstId > lastId;
        if (!shouldSpawn) continue;

        if (this.spawnPulseBurst(tower)) {
          tower.pendingPulseBurst = false;
          if (burstId > 0) this._pulsingLastBurstIdByTower.set(tower.id, burstId);
          if (tower.flashTime > 0) {
            this._pulsingLastFlashTimeByTower.set(tower.id, tower.flashTime);
          }
        }
      }
    }

    for (let i = this.pulseBurstFlashes.length - 1; i >= 0; i--) {
      const f = this.pulseBurstFlashes[i];
      f.life -= dt;
      if (f.life <= 0) this.pulseBurstFlashes.splice(i, 1);
    }

    for (let i = this.pulseBurstShells.length - 1; i >= 0; i--) {
      const shell = this.pulseBurstShells[i];
      shell.age += dt;
      if (shell.age > shell.duration) this.pulseBurstShells.splice(i, 1);
    }

    const mists = this.pulseMists;
    const pool = this.pulseMistPool;
    for (let i = mists.length - 1; i >= 0; i--) {
      const p = mists[i];
      p.ox += p.vx * dt;
      p.oy += p.vy * dt;
      p.vx *= p.friction;
      p.vy *= p.friction;
      p.size += p.grow * dt;
      p.life -= dt;

      const distSq = p.ox * p.ox + p.oy * p.oy;
      const maxR = p.maxReach;
      if (distSq > maxR * maxR) {
        const dist = Math.sqrt(distSq) || 1;
        const s = maxR / dist;
        p.ox *= s;
        p.oy *= s;
        p.vx *= 0.3;
        p.vy *= 0.3;
      }

      if (p.life <= 0) {
        mists.splice(i, 1);
        pool.push(p);
      }
    }
  }

  _clearPulseBursts() {
    for (let i = 0; i < this.pulseMists.length; i++) {
      this.pulseMistPool.push(this.pulseMists[i]);
    }
    this.pulseMists.length = 0;
    this.pulseBurstShells.length = 0;
    this.pulseBurstFlashes.length = 0;
  }

  /**
   * Draw pulsing tower water bursts — sharp splash + spray arcs + flung droplets.
   * White body with optional orange highlight accents (not a solid orange fog).
   * Opacity follows {@link getWaterVisualAlphaScale} / Water visibility like other tower water FX.
   */
  drawPulseBursts() {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS || !CONFIG.USE_WATER_PARTICLES) return;
    if (!this.pulseMists.length && !this.pulseBurstShells.length && !this.pulseBurstFlashes.length) {
      return;
    }

    const ctx = this.ctx;
    const wVis = this.getWaterExplosionVisualAlphaScale();
    if (wVis <= 0.001) return;
    const offsetX = this.offsetX;
    const offsetY = this.offsetY;
    // Outer layer alpha (map-reveal, etc.) × water-visibility. Effect-local alphas are
    // clamped to ≤1 before multiply so high power tiers can't saturate past the slider.
    const visScale = ctx.globalAlpha * wVis;
    const WATER = [226, 246, 255];
    const WARM = [255, 186, 96];

    ctx.save();

    // Center splash pop — hex fill on the tower tile, then a soft white bloom
    for (let i = 0; i < this.pulseBurstFlashes.length; i++) {
      const f = this.pulseBurstFlashes[i];
      const { x, y } = axialToPixel(f.hexQ, f.hexR);
      const sx = x + offsetX;
      const sy = y + offsetY;
      if (!this.isHexInViewport(sx, sy)) continue;
      const t = Math.max(0, f.life / f.maxLife);
      // Peak early, hard cut at end (no long fog linger)
      const localAlpha = Math.min(1, f.alpha * Math.pow(t, 0.55) * (0.35 + 0.65 * Math.sin(t * Math.PI)));
      const alpha = localAlpha * visScale;
      if (alpha <= 0.02) continue;
      const radius = f.radius * (0.55 + (1 - t) * 0.9);

      if (f.hexFill) {
        const hexVerts = getHexVertices(sx, sy);
        ctx.globalAlpha = alpha * 0.4;
        ctx.fillStyle = `rgba(${f.r},${f.g},${f.b},0.9)`;
        ctx.beginPath();
        ctx.moveTo(hexVerts[0].x, hexVerts[0].y);
        for (let v = 1; v < hexVerts.length; v++) {
          ctx.lineTo(hexVerts[v].x, hexVerts[v].y);
        }
        ctx.closePath();
        ctx.fill();
      }

      ctx.globalAlpha = alpha;
      const d = radius * 2.2;
      ctx.drawImage(waterGlowSprite(WATER), sx - d / 2, sy - d / 2, d, d);
    }

    // Shockwave: foam ring over a warm glow, plus broken spray arcs
    for (let i = 0; i < this.pulseBurstShells.length; i++) {
      const shell = this.pulseBurstShells[i];
      if (shell.age < 0) continue;
      const { x, y } = axialToPixel(shell.hexQ, shell.hexR);
      const sx = x + offsetX;
      const sy = y + offsetY;
      if (!this.isHexInViewport(sx, sy)) continue;
      const u = Math.min(1, shell.age / shell.duration);

      if (shell.kind === 'ring') {
        const ease = 1 - Math.pow(1 - u, 3);
        const radius = Math.max(4, shell.maxRadius * ease);
        const fade = u < 0.3 ? 1 : Math.pow(1 - (u - 0.3) / 0.7, 1.3);
        const alpha = Math.min(1, shell.alpha * fade) * visScale;
        if (alpha <= 0.02) continue;
        const dw = radius * 2 * (64 / 58);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.55;
        const dg = dw * 1.06;
        ctx.drawImage(ringSprite(WARM), sx - dg / 2, sy - dg / 2, dg, dg);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
        ctx.drawImage(ringSprite(WATER), sx - dw / 2, sy - dw / 2, dw, dw);
        continue;
      }

      // Ease-out expand, alpha dies hard near the end
      const ease = 1 - (1 - u) * (1 - u);
      const warp = shell.radiusWarp || 1;
      const radius = Math.max(3, shell.maxRadius * ease * warp);
      const fade = u < 0.55 ? 1 : Math.pow(1 - (u - 0.55) / 0.45, 1.6);
      const alpha = Math.min(1, shell.alpha * fade) * visScale;
      if (alpha <= 0.02) continue;

      const start = shell.startAngle ?? 0;
      const end = shell.endAngle ?? (start + Math.PI * 0.8);
      const lineW = Math.max(1.6, shell.lineWidth * (0.8 - u * 0.5));
      ctx.lineCap = 'round';
      if (shell.hasOrangeAccent) {
        ctx.globalAlpha = alpha * 0.35;
        ctx.strokeStyle = `rgba(${shell.glowR ?? 255},${shell.glowG ?? 185},${shell.glowB ?? 100},0.95)`;
        ctx.lineWidth = lineW * 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, start, end);
        ctx.stroke();
      }
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = `rgba(${shell.r},${shell.g},${shell.b},0.95)`;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, start, end);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    // Flung droplets — lit beads stretched along travel, one sprite batch
    const mists = this.pulseMists;
    if (mists.length) {
      const bead = beadSprite(WATER);
      const warmBead = beadSprite(WARM);
      const k = bead.size / bead.refRadius;
      this._beginSpriteBatch('source-over');
      for (let i = 0; i < mists.length; i++) {
        const p = mists[i];
        const { x, y } = axialToPixel(p.hexQ, p.hexR);
        const sx = x + offsetX + p.ox;
        const sy = y + offsetY + p.oy;
        if (!this.isHexInViewport(sx, sy)) continue;

        const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
        // Quick pop-in, hold briefly, hard fade — map readable between pulses
        const envelope = lifeRatio < 0.12
          ? lifeRatio / 0.12
          : lifeRatio > 0.45
            ? Math.pow((1 - lifeRatio) / 0.55, 1.35)
            : 1;
        const alpha = Math.min(1, envelope * p.alphaScale) * visScale;
        if (alpha <= 0.03) continue;

        const radius = Math.max(1.8, p.size * 0.72);
        const stretch = p.stretch || 1.5;
        const rot = p.rotation ?? 0;
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const w = radius * stretch * k;
        const h = (radius / Math.max(0.65, Math.sqrt(stretch))) * k;
        this._batchSpriteRot(bead.canvas, sx, sy, c, s, -w / 2, -h / 2, w, h, alpha);
        if (p.hasOrangeAccent) {
          const a = radius * 0.45 * k;
          this._batchSpriteRot(warmBead.canvas, sx, sy, c, s, w * 0.18 - a / 2, -a / 2, a, a, alpha * 0.85);
        }
      }
      this._endSpriteBatch();
    }

    ctx.restore();
  }

  /**
   * Palette for a water-bomb blast (matches in-flight projectile hue).
   * @param {Object} bomb
   * @returns {{ r: number, g: number, b: number, coreR: number, coreG: number, coreB: number }}
   */
  _getBombBlastPalette(bomb) {
    if (bomb?.isCharge) {
      return { r: 60, g: 255, b: 80, coreR: 180, coreG: 255, coreB: 150 };
    }
    if (bomb?.isPerimeter) {
      return { r: 15, g: 170, b: 255, coreR: 110, coreG: 220, coreB: 255 };
    }
    if (bomb?.isSentinel) {
      return { r: 200, g: 255, b: 160, coreR: 235, coreG: 255, coreB: 200 };
    }
    const [r, g, b] = this._toneBomberWaterColor(255, 50, 210, 1);
    const [coreR, coreG, coreB] = this._toneBomberWaterColor(255, 160, 240, 1, BOMBER_WATER_CORE_BRIGHTNESS_LIFT);
    return { r, g, b, coreR, coreG, coreB };
  }

  _acquireBombBlastDroplet() {
    return this.bombBlastDropletPool.pop() || {};
  }

  _acquireBombBlastWash() {
    return this.bombBlastWashPool.pop() || {};
  }

  _clearBombBlasts() {
    for (let i = 0; i < this.bombBlastDroplets.length; i++) {
      this.bombBlastDropletPool.push(this.bombBlastDroplets[i]);
    }
    for (let i = 0; i < this.bombBlastWashes.length; i++) {
      this.bombBlastWashPool.push(this.bombBlastWashes[i]);
    }
    this.bombBlastDroplets.length = 0;
    this.bombBlastWashes.length = 0;
    this.bombBlastShells.length = 0;
  }

  /**
   * Cheap area blast for bomber-family impacts: one nebulous wash per impact hex
   * (uniform coverage of the damage zone), a few expanding rings, and a handful
   * of large mist blobs — not dozens of particles per hex.
   * @param {Object} bomb
   * @param {Array<{q: number, r: number}>} impactHexes
   */
  _spawnBomberBlast(bomb, impactHexes) {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS || !CONFIG.USE_WATER_PARTICLES) return;
    if (!bomb || !impactHexes || impactHexes.length === 0) return;

    const simplified = this.isSimplifiedWaterVisualsEnabled();
    const pal = this._getBombBlastPalette(bomb);
    const hexR = CONFIG.HEX_RADIUS || 40;
    const centerQ = bomb.targetQ;
    const centerR = bomb.targetR;
    const { x: cx, y: cy } = axialToPixel(centerQ, centerR);
    let maxReach = hexR * 1.15;
    for (let i = 0; i < impactHexes.length; i++) {
      const h = impactHexes[i];
      const { x, y } = axialToPixel(h.q, h.r);
      const d = Math.hypot(x - cx, y - cy);
      if (d > maxReach) maxReach = d;
    }
    maxReach += hexR * 0.92;

    const explosionAlphaScale = CONFIG.BOMBER_WATER_EXPLOSION_ALPHA_SCALE ?? 1;
    // Config was tuned for tiny per-hex droplets; sheet FX needs a calmer scale.
    const alphaScale = Math.min(1.15, 0.42 + explosionAlphaScale * 0.22);

    const isSentinel = bomb.isSentinel === true;
    const isPerimeter = bomb.isPerimeter === true;
    const isCharge = bomb.isCharge === true;
    const centerFlashColor = isCharge
      ? 'charge-green'
      : isPerimeter
        ? 'perimeter-blue'
        : isSentinel
          ? 'sentinel-chartreuse'
          : 'bomber-fuchsia';

    this.impactFx.bombImpact(
      centerQ,
      centerR,
      impactHexes,
      isCharge ? [120, 255, 140] : isPerimeter ? [110, 200, 255] : isSentinel ? [215, 255, 170] : [255, 150, 235]
    );

    const flashStart = performance.now();
    const flashDuration = 280;
    for (let i = 0; i < impactHexes.length; i++) {
      const h = impactHexes[i];
      this.hexFlashes.set(`${h.q},${h.r}`, {
        startTime: flashStart,
        duration: flashDuration,
        color: centerFlashColor,
        opacityScale: explosionAlphaScale * 0.5,
      });
    }

    const washLife = 0.34;
    for (let i = 0; i < impactHexes.length; i++) {
      const h = impactHexes[i];
      const w = this._acquireBombBlastWash();
      w.hexQ = h.q;
      w.hexR = h.r;
      w.life = washLife;
      w.maxLife = washLife;
      w.size = hexR * (1.92 + Math.random() * 0.12);
      w.alpha = alphaScale * (0.72 + Math.random() * 0.12);
      w.r = pal.r;
      w.g = pal.g;
      w.b = pal.b;
      w.coreR = pal.coreR;
      w.coreG = pal.coreG;
      w.coreB = pal.coreB;
      w.bombFamilyVis = !isPerimeter;
      this.bombBlastWashes.push(w);
    }

    const TAU = Math.PI * 2;
    const rgb = [pal.r, pal.g, pal.b];
    const core = [pal.coreR, pal.coreG, pal.coreB];
    const crownR = Math.min(maxReach * 0.85, hexR * (1.05 + Math.min(1.1, impactHexes.length * 0.06)));
    // Splash crown thrown up from the impact point.
    this.bombBlastShells.push({
      kind: 'splat',
      hexQ: centerQ,
      hexR: centerR,
      age: 0,
      duration: 0.42,
      maxRadius: crownR,
      alpha: alphaScale * 0.95,
      variant: (Math.random() * 3) | 0,
      rot: Math.random() * TAU,
      rgb,
      core,
      bombFamilyVis: !isPerimeter,
    });
    // Foam ring racing out over the damage zone, plus a fainter echo.
    const busy = this.bombBlastShells.length > 48;
    const ringCount = simplified || busy ? 1 : 2;
    for (let i = 0; i < ringCount; i++) {
      this.bombBlastShells.push({
        kind: 'ring',
        hexQ: centerQ,
        hexR: centerR,
        age: -i * 0.07,
        duration: 0.36 + i * 0.12,
        maxRadius: maxReach * (0.86 + i * 0.16),
        alpha: alphaScale * (i === 0 ? 0.85 : 0.45),
        rgb,
        core,
        bombFamilyVis: !isPerimeter,
      });
    }

    if (simplified) return;

    // Droplets lobbed up out of the splash, falling back onto the zone.
    const liveDrops = this.bombBlastDroplets.length;
    const loadScale = liveDrops > 320 ? 0.35 : liveDrops > 160 ? 0.6 : 1;
    const dropletCount = Math.round(Math.min(16, 8 + Math.min(8, Math.round(impactHexes.length * 0.3))) * loadScale);
    for (let i = 0; i < dropletCount; i++) {
      const p = this._acquireBombBlastDroplet();
      const angle = Math.random() * TAU;
      const birth = Math.random() * hexR * 0.2;
      const vz = 150 + Math.random() * 170;
      const flight = (2 * vz) / 900;
      const reach = maxReach * (0.35 + Math.random() * 0.6);
      const speed = reach / flight;
      p.hexQ = centerQ;
      p.hexR = centerR;
      p.ox = Math.cos(angle) * birth;
      p.oy = Math.sin(angle) * birth;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.z = 0;
      p.vz = vz;
      p.life = flight + 0.14;
      p.maxLife = p.life;
      p.landed = false;
      p.size = 2.2 + Math.random() * 3.2;
      p.alphaScale = alphaScale * (0.8 + Math.random() * 0.2);
      p.rgb = Math.random() < 0.3 ? core : rgb;
      p.bombFamilyVis = !isPerimeter;
      this.bombBlastDroplets.push(p);
    }
  }

  /**
   * @param {number} deltaTime
   */
  updateBomberBlasts(deltaTime) {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS || !CONFIG.USE_WATER_PARTICLES) {
      if (this.bombBlastWashes.length || this.bombBlastShells.length || this.bombBlastDroplets.length) {
        this._clearBombBlasts();
      }
      return;
    }

    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));

    const washes = this.bombBlastWashes;
    const washPool = this.bombBlastWashPool;
    for (let i = washes.length - 1; i >= 0; i--) {
      const w = washes[i];
      w.life -= dt;
      w.size += dt * 22;
      if (w.life <= 0) {
        const last = washes.length - 1;
        if (i !== last) washes[i] = washes[last];
        washes.pop();
        washPool.push(w);
      }
    }

    const shells = this.bombBlastShells;
    for (let i = shells.length - 1; i >= 0; i--) {
      const shell = shells[i];
      shell.age += dt;
      if (shell.age > shell.duration) {
        const last = shells.length - 1;
        if (i !== last) shells[i] = shells[last];
        shells.pop();
      }
    }

    const drops = this.bombBlastDroplets;
    const dropPool = this.bombBlastDropletPool;
    for (let i = drops.length - 1; i >= 0; i--) {
      const p = drops[i];
      if (!p.landed) {
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
        p.vz -= 900 * dt;
        p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0;
          p.landed = true;
          p.life = Math.min(p.life, 0.14);
          p.maxLife = 0.14;
        }
      }
      p.life -= dt;
      if (p.life <= 0) {
        const last = drops.length - 1;
        if (i !== last) drops[i] = drops[last];
        drops.pop();
        dropPool.push(p);
      }
    }
  }

  /**
   * Draw bomber-family impact FX (hex sheet + rings + large mist).
   */
  drawBomberBlasts() {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS || !CONFIG.USE_WATER_PARTICLES) return;
    if (!this.bombBlastWashes.length && !this.bombBlastShells.length && !this.bombBlastDroplets.length) {
      return;
    }

    const ctx = this.ctx;
    const wVis = this.getWaterExplosionVisualAlphaScale();
    if (wVis <= 0.001) return;
    const visScale = ctx.globalAlpha * wVis;
    const bombFamilyDim = this.getBombTowerVisibilityDim();
    const offsetX = this.offsetX;
    const offsetY = this.offsetY;
    const hexCache = this._particleHexScreenCache;
    hexCache.clear();
    // Barrages stack dozens of washes on the same hexes; thin the light layers so the
    // board stays readable underneath instead of summing to white.
    const washCrowd = Math.min(1, Math.sqrt(14 / Math.max(1, this.bombBlastWashes.length)));
    const ringCrowd = Math.min(1, Math.sqrt(16 / Math.max(1, this.bombBlastShells.length)));

    ctx.save();

    // Pass 1: hex-shaped water sheet — uniform coverage of the actual impact zone
    for (let i = 0; i < this.bombBlastWashes.length; i++) {
      const w = this.bombBlastWashes[i];
      const base = this._hexScreenCached(w.hexQ, w.hexR, hexCache);
      const sx = base.x;
      const sy = base.y;
      if (!this.isHexInViewport(sx, sy)) continue;
      const t = Math.max(0, w.life / w.maxLife);
      const envelope = Math.sin(t * Math.PI);
      const localAlpha = Math.min(1, w.alpha * envelope);
      const alpha = localAlpha * visScale * (w.bombFamilyVis ? bombFamilyDim : 1) * washCrowd;
      if (alpha <= 0.02) continue;
      ctx.globalAlpha = alpha * 0.32;
      this.drawHex(sx, sy, `rgba(${w.r},${w.g},${w.b},1)`, null);
      ctx.globalAlpha = alpha * 0.1;
      this.drawHex(sx, sy, `rgba(${w.coreR},${w.coreG},${w.coreB},1)`, null);
    }

    // Pass 2: soft bloom over each hex (baked sprite, not per-frame gradients)
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.bombBlastWashes.length; i++) {
      const w = this.bombBlastWashes[i];
      const base = this._hexScreenCached(w.hexQ, w.hexR, hexCache);
      const sx = base.x;
      const sy = base.y;
      if (!this.isHexInViewport(sx, sy)) continue;
      const t = Math.max(0, w.life / w.maxLife);
      const envelope = Math.sin(t * Math.PI);
      const localAlpha = Math.min(1, w.alpha * envelope * 0.32);
      const alpha = localAlpha * visScale * (w.bombFamilyVis ? bombFamilyDim : 1) * washCrowd;
      if (alpha <= 0.02) continue;
      const sprite = this._getFxGlowSprite(
        w.coreR, w.coreG, w.coreB, w.r, w.g, w.b, w.r, w.g, w.b, 'soft'
      );
      const radius = w.size * (0.5 + (1 - t) * 0.26);
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprite.canvas, sx - radius, sy - radius * 0.92, radius * 2, radius * 1.84);
    }

    // Pass 3: foam rings racing outward (additive)
    const shells = this.bombBlastShells;
    this._beginSpriteBatch('lighter');
    for (let i = 0; i < shells.length; i++) {
      const shell = shells[i];
      if (shell.kind !== 'ring' || shell.age < 0) continue;
      const base = this._hexScreenCached(shell.hexQ, shell.hexR, hexCache);
      if (!this.isHexInViewport(base.x, base.y)) continue;
      const u = Math.min(1, shell.age / shell.duration);
      const ease = 1 - Math.pow(1 - u, 3);
      const radius = Math.max(4, shell.maxRadius * ease);
      const fade = u < 0.35 ? 1 : Math.pow(1 - (u - 0.35) / 0.65, 1.4);
      const alpha = Math.min(1, shell.alpha * fade) * visScale * (shell.bombFamilyVis ? bombFamilyDim : 1) * ringCrowd;
      if (alpha <= 0.02) continue;
      const d = radius * 2 * (64 / 58);
      this._batchSprite(ringSprite(shell.core), base.x - d / 2, base.y - d / 2, d, d, alpha);
    }
    this._endSpriteBatch();

    // Pass 4: splash crown (painted, so it reads as liquid rather than light), then droplets
    this._beginSpriteBatch('source-over');
    for (let i = 0; i < shells.length; i++) {
      const shell = shells[i];
      if (shell.kind !== 'splat' || shell.age < 0) continue;
      const base = this._hexScreenCached(shell.hexQ, shell.hexR, hexCache);
      if (!this.isHexInViewport(base.x, base.y)) continue;
      const u = Math.min(1, shell.age / shell.duration);
      const grow = 0.38 + 0.62 * (1 - Math.pow(1 - u, 2.4));
      const fade = u < 0.3 ? 1 : 1 - (u - 0.3) / 0.7;
      const alpha = Math.min(1, shell.alpha * fade * fade) * visScale * (shell.bombFamilyVis ? bombFamilyDim : 1);
      if (alpha <= 0.02) continue;
      const d = shell.maxRadius * 2 * grow;
      this._batchSpriteRot(
        splatSprite(shell.rgb, shell.variant),
        base.x, base.y, Math.cos(shell.rot), Math.sin(shell.rot),
        -d / 2, -d / 2, d, d, alpha
      );
    }

    // Pass 5: droplets arcing up out of the splash and falling back
    for (let i = 0; i < this.bombBlastDroplets.length; i++) {
      const p = this.bombBlastDroplets[i];
      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const gx = base.x + p.ox;
      const gy = base.y + p.oy;
      if (!this.isHexInViewport(gx, gy)) continue;
      const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const alpha = Math.min(1, p.alphaScale * (p.landed ? lifeRatio : 1)) * visScale * (p.bombFamilyVis ? bombFamilyDim : 1);
      if (alpha <= 0.03) continue;
      if (p.landed) {
        const rr = p.size * (1.6 + (1 - lifeRatio) * 2.2);
        this._batchSprite(ringSprite(p.rgb), gx - rr, gy - rr * 0.55, rr * 2, rr * 1.1, alpha * 0.7);
        continue;
      }
      const bead = beadSprite(p.rgb);
      const d = (p.size / bead.refRadius) * bead.size;
      this._batchSprite(bead.canvas, gx - d / 2, gy - p.z - d / 2, d, d, alpha);
    }
    this._endSpriteBatch();

    ctx.restore();
  }

  /**
   * @deprecated Kept as a shim — pulsing FX now use spawnPulseBurst / drawPulseBursts.
   */
  generatePulsingParticles(tower) {
    if (tower) this.spawnPulseBurst(tower);
  }

  /**
   * Generate particles for a tower spray line
   * @param {Object} tower - Tower object
   * @param {number} screenStartX - Starting X position
   * @param {number} screenStartY - Starting Y position
   * @param {number} screenTargetX - Target X position
   * @param {number} screenTargetY - Target Y position
   */
  generateSprayParticles(tower, screenStartX, screenStartY, screenTargetX, screenTargetY, beamIndex = -1) {
    // Calculate direction vector for this jet
    const deltaX = screenTargetX - screenStartX;
    const deltaY = screenTargetY - screenStartY;
    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
    
    // Normalize direction
    const dirX = deltaX / distance;
    const dirY = deltaY / distance;
    
    const powerLevel = tower.powerLevel || 1;
    const rangeLevel = tower.rangeLevel || 1;
    // CRITICAL: isSpreadTower must be the same for ALL 5 beams (center + 4 flanking)
    // All beams call this function with the same tower object, so this should be identical
    const isSpreadTower = tower.type === CONFIG.TOWER_TYPE_SPREAD;
    const isJetTower = tower.type === CONFIG.TOWER_TYPE_JET;
    const organic = !!CONFIG.ORGANIC_WATER_STREAMS;
    
    // For jet and spread towers: consistent particle count per hex per range level, power only affects size
    if (isJetTower || isSpreadTower) {
      // Time-based throttling for consistent particle generation regardless of FPS.
      // Key by tower + beam so spread's 5 fan beams each get their own cadence —
      // a shared tower-only key made beams 2–5 skip spray particles every tick.
      const now = performance.now();
      const particleGenInterval = organic ? 42 : 50; // organic: slightly denser spawn of smaller droplets
      const genKey = `${tower.id}:${beamIndex >= 0 ? beamIndex : 0}`;
      const lastGenTime = this.lastParticleGenTime.get(genKey) || 0;
      
      if (now - lastGenTime < particleGenInterval) {
        return; // Skip generation - not enough time has passed
      }
      
      // Update last generation time
      this.lastParticleGenTime.set(genKey, now);
      
      // Consistent particle density per hex regardless of power level
      // Use consistent density divisor for all power levels
    let densityDivisor;
      switch (rangeLevel) {
        case 1: densityDivisor = 20; break;
        case 2: densityDivisor = 30; break;
        case 3: densityDivisor = 40; break;
        case 4: densityDivisor = 50; break;
        default: densityDivisor = 50; break;
    }
    // Organic: the stream rope carries the body, so droplets only texture it
    if (organic) densityDivisor *= 2.1;
    
    const baseParticleCount = Math.floor(distance / densityDivisor);
      // Stream floor keeps spray particles coming under global budget pressure
      const particleCount = this.scaledParticleCount(baseParticleCount, { stream: true, jetStream: true });
      
        // Power level only affects particle size
      // NOTE: We use jetSizeMultiplier below for power level scaling, so particleSizeMultiplier is set to 1.0
      // This prevents double-scaling which was causing inconsistent particle sizes between beams
      const particleSizeMultiplier = 1.0; // No longer used for power level scaling (jetSizeMultiplier handles this)
      
      const intensityMultiplier = 1.0 + (powerLevel - 1) * 0.3; // Use simple scaling for intensity effects
      
      // Generate particles
    for (let i = 0; i < particleCount; i++) {
        let progress = i / particleCount;
        
        // For spread towers: add randomness to progress to break up even spacing
        if (isSpreadTower) {
          // Add random offset to progress (more variation for better water effect)
          // Use a much larger random range to create natural, random distribution
          // Increase randomness for power level 1 since particles are smaller and need more variation
          let progressRandomness = organic ? 0.95 : 0.8; // Base variation in spacing
          if (powerLevel === 1) {
            progressRandomness = organic ? 1.35 : 1.2;
          }
          progress += (Math.random() - 0.5) * progressRandomness;
          // Clamp progress to valid range [0, 1] - allow full range for smooth water flow
          progress = Math.max(0, Math.min(1, progress));
        }
        
        // For all jet and spread towers: add additional randomness to particle spacing
        // This creates more natural, less evenly-spaced distribution
        // Increase randomness for power level 1 since particles are smaller and need more variation
        let spacingRandomness = organic ? 0.38 : 0.3;
        if (powerLevel === 1) {
          spacingRandomness = organic ? 0.58 : 0.5;
        }
        progress += (Math.random() - 0.5) * spacingRandomness;
        // Power-1 spread: keep spawns off the tip so droplets don't pool into end-blobs
        const progressMax = isSpreadTower && powerLevel === 1 ? 0.88 : 1;
        progress = Math.max(0, Math.min(progressMax, progress));
        
      const particleX = screenStartX + deltaX * progress;
      const particleY = screenStartY + deltaY * progress;
      
        // Lateral jitter stays inside the stream corridor (hit hexes only).
        // Organic uses slightly tighter offsets — soft sprites already read wider.
        let randomnessScale = organic ? 0.24 : 0.3;
        if (powerLevel >= 3) randomnessScale *= 0.85; // tighten level 3-4
        // For spread towers: increase position randomness for more variation
        if (isSpreadTower) {
          randomnessScale *= organic ? 1.25 : 1.5;
        }
      const randomOffsetX = (Math.random() - 0.5) * 4 * randomnessScale;
      const randomOffsetY = (Math.random() - 0.5) * 4 * randomnessScale;
      
        // Calculate velocity - reduce speed for smoother, more uniform jets
        // Base speed is lower and doesn't scale as much with power level
        const baseSpeed = organic
          ? (36 + Math.random() * 28) // slightly more speed variety for organic churn
          : (40 + Math.random() * 20);
        // Power level affects speed more subtly
        const speedMultiplier = 1.0 + (powerLevel - 1) * 0.15; // Level 1: 1.0x, Level 4: 1.45x (much less than before)
        let velocityRandomness = organic ? 0.3 : 0.25;
        
        // Power level adjustments for fan spread
        if (powerLevel === 2) {
          velocityRandomness *= 1.28;
        } else if (powerLevel === 3) {
          velocityRandomness *= 0.94;
        } else if (powerLevel === 4) {
          velocityRandomness *= 0.86;
        } else if (powerLevel >= 5) {
          velocityRandomness *= 0.79;
        }
      
      // Reduce fan spread progressively as range level increases
      if (rangeLevel >= 2) {
          const rangeReduction = 1.0 - ((rangeLevel - 1) * 0.15);
          velocityRandomness *= Math.max(0.4, rangeReduction);
      }
      
        // Calculate distance-based spread reduction
        const maxRangeDistance = CONFIG.HEX_RADIUS * 1.5 * rangeLevel;
        const distanceProgress = Math.min(1.0, distance / maxRangeDistance);
        const distanceSpreadReduction = 1.0 - (distanceProgress * 0.7);
        velocityRandomness *= Math.max(0.3, distanceSpreadReduction);
      
        const velocityX = dirX * baseSpeed * speedMultiplier + randomOffsetX * 2 * velocityRandomness;
        const velocityY = dirY * baseSpeed * speedMultiplier + randomOffsetY * 2 * velocityRandomness;
      
        // Longer life than before so streams stay covered between spawn ticks
        // (short life + budget thinning was the "heartbeat" gaps on busy maps).
      const particle = this.createWaterParticle(
        particleX + randomOffsetX,
        particleY + randomOffsetY,
        velocityX,
        velocityY,
          0.55 + Math.random() * 0.35,
          this.getRandomWaterColor(),
          tower.q,
        tower.r
      );
      
        // Apply power level size scaling
        let jetSizeMultiplier = 1.8;
        if (powerLevel === 1) {
          jetSizeMultiplier = 1.5;
        } else if (powerLevel === 2) {
          jetSizeMultiplier = 1.3;
        } else if (powerLevel === 3) {
          jetSizeMultiplier = 2.0;
        } else if (powerLevel === 4) {
          jetSizeMultiplier = 2.2;
        } else if (powerLevel >= 5) {
          jetSizeMultiplier = 2.4;
        }
        const spreadSizeMultiplier = isSpreadTower ? 1.25 : 1.0;
        let spreadPowerSizeMultiplier = 1.0;
        if (isSpreadTower && powerLevel === 1) {
          spreadPowerSizeMultiplier = 1.15;
        } else if (isSpreadTower && powerLevel === 2) {
          spreadPowerSizeMultiplier = 1.2;
        }

        if (organic) {
          // Power-law-ish mix: many micro/aerosol, some mid droplets, rare larger cores.
          // Soft sprite + lower average size keeps overdraw similar while reading watery.
          const roll = Math.random();
          let baseSize;
          if (roll < 0.5) {
            baseSize = 0.32 + Math.random() * 0.7; // micro mist 0.32–1.02
          } else if (roll < 0.82) {
            baseSize = 1.0 + Math.random() * 1.15; // mid 1.0–2.15
          } else if (roll < 0.95) {
            baseSize = 2.0 + Math.random() * 1.35; // droplet 2.0–3.35
          } else {
            baseSize = 3.0 + Math.random() * 1.6; // rare larger 3.0–4.6
          }
          // Soft sprites already bloom — damp power scale a bit vs classic hard blobs
          const organicPowerScale = 0.72 + (jetSizeMultiplier - 1.3) * 0.35;
          particle.size = baseSize * organicPowerScale * spreadSizeMultiplier * spreadPowerSizeMultiplier;
          particle.sizeMultiplier = 0.85 + Math.random() * 0.35;
          // Micro aerosol stays soft; anything droplet-sized becomes a lit bead.
          if (baseSize < 1.0) {
            particle.spriteVariant = 'soft';
            particle.alphaScale = 0.6 + Math.random() * 0.2;
          } else {
            particle.spriteVariant = 'bead';
            particle.size *= 0.82;
            particle.alphaScale = 0.85 + Math.random() * 0.2;
          }
        } else {
          // Particle size - more uniform sizes to prevent large clusters
          const baseSizeMin = 1.5;
          const baseSizeMax = 2.0;
          const baseSize = baseSizeMin + Math.random() * (baseSizeMax - baseSizeMin);
          const sizeMultiplier = 0.9 + Math.random() * 0.1;
          particle.size = baseSize * sizeMultiplier * particleSizeMultiplier * jetSizeMultiplier * spreadSizeMultiplier * spreadPowerSizeMultiplier;
          particle.sizeMultiplier = 1.0;
        }
        if (isJetTower || isSpreadTower) {
          const look = this._getJetSpreadStreamPowerLook(powerLevel);
          particle.size *= look.size;
          particle.alphaScale = (particle.alphaScale ?? 1) * look.alpha;
        }
        
        // Distance constraint — jet towers get a slight overshoot for fade; spread endpoints
        // already match hit hexes in hexMath, so 10% extra reads as ~1 hex past damage range.
        // Organic jet: no overshoot (soft aura already fades past the tip visually).
        const targetTerminationDistance = distance * (isSpreadTower || organic ? 1.0 : 1.1);
        const currentDistanceFromStart = distance * progress;
        const remainingDistance = targetTerminationDistance - currentDistanceFromStart;

        particle.maxDistance = Math.max(0, remainingDistance);
        // Dissolve at tip instead of stacking into end-blobs
        if ((isSpreadTower && powerLevel === 1) || organic) {
          particle.expireAtMaxDistance = true;
        }
      particle.startOffsetX = particle.offsetX;
      particle.startOffsetY = particle.offsetY;
      particle.jetStream = true;
      
      // Add to tower's particle array
      if (!this.waterParticles.has(tower.id)) {
        this.waterParticles.set(tower.id, []);
      }
      this.waterParticles.get(tower.id).push(particle);
      }
      
      return; // Done for jet and spread towers
    }
  }

  /**
   * Create a new water particle
   * @param {number} x - Starting x position
   * @param {number} y - Starting y position
   * @param {number} velocityX - X velocity
   * @param {number} velocityY - Y velocity
   * @param {number} life - Life duration in seconds
   * @param {string} color - Particle color (optional)
   * @returns {Object} Particle object
   */
  createWaterParticle(x, y, velocityX, velocityY, life = 0.8, color = null, hexQ = null, hexR = null) {
    // Reuse particle from pool if available
    let particle = this.particlePool.pop();
    if (!particle) {
      particle = {};
    }
    
    // Store hex coordinates for scroll compensation (if provided)
    particle.hexQ = hexQ;
    particle.hexR = hexR;
    
    // If hex coordinates provided, store position as relative offset
    // Otherwise, store as absolute (for backward compatibility with explosion particles)
    if (hexQ !== null && hexR !== null) {
      const { x: hexX, y: hexY } = axialToPixel(hexQ, hexR);
      const hexScreenX = hexX + this.offsetX;
      const hexScreenY = hexY + this.offsetY;
      particle.offsetX = x - hexScreenX;
      particle.offsetY = y - hexScreenY;
      particle.x = x; // Keep absolute for now (will recalculate on draw)
      particle.y = y;
    } else {
      // No hex coordinates - use absolute position (for explosion particles)
      particle.x = x;
      particle.y = y;
      particle.offsetX = null;
      particle.offsetY = null;
    }
    
    particle.velocityX = velocityX;
    particle.velocityY = velocityY;
    particle.life = life;
    particle.maxLife = life;
    particle.size = 2 + Math.random() * 3; // Random size between 2-5
    particle.gravity = 0.3; // Gravity effect
    particle.friction = 0.98; // Air resistance
    particle.color = color; // Store particle color
    particle.alphaScale = undefined;
    particle.spriteVariant = undefined; // 'soft' = nebulous radial sprite (jet/spread organic)
    // Sprite memo for drawAllWaterParticles (keyed by cachedColorBase + spriteVariant).
    particle.spriteEntry = null;
    particle.spriteEntryBase = null;
    particle.spriteEntryVariant = null;
    // Only jet/spread spray + filler set this. Pooled particles must not keep it.
    particle.jetStream = false;
    particle.expireAtMaxDistance = false;
    particle.maxDistance = undefined;
    
    // Cache color string with base alpha for performance (avoid regex on every frame)
    if (color) {
      particle.cachedColorBase = color.replace(/[\d.]+\)$/, ''); // Remove alpha, keep base color
    } else {
      particle.cachedColorBase = 'rgba(100, 200, 255, '; // Default blue base
    }
    
    return particle;
  }

  /**
   * Shared organic droplet look for rain / explosions / collection / gas (not pulsing).
   * Soft nebulous sprite + wide size mix; average size stays modest so overdraw stays in budget.
   * @param {Object} particle
   * @param {'rain'|'burst'|'sparkle'|'gas'} kind
   * @param {{ level?: number, sizeScale?: number, alphaScale?: number }} [opts]
   */
  _styleOrganicWaterParticle(particle, kind, opts = {}) {
    particle.spriteVariant = 'soft';
    const level = Math.max(1, Math.min(5, Math.floor(opts.level || 1)));
    const sizeScale = opts.sizeScale != null ? opts.sizeScale : 1;
    const roll = Math.random();

    if (kind === 'rain') {
      // Falling mist: mostly small/mid, occasional larger droplets.
      // Floor raised ~3× vs old micro mist; top end only ~15% larger.
      if (roll < 0.50) particle.size = 1.35 + Math.random() * 0.75; // was ~0.45–1.3
      else if (roll < 0.85) particle.size = 2.0 + Math.random() * 1.2;  // was ~1.2–2.7
      else particle.size = 2.95 + Math.random() * 1.9; // was ~2.5–4.2 → top ~4.85
      const levelSize = 1.08 + (level - 1) * 0.1; // L1: 1.08 … L5: 1.48
      particle.size *= levelSize;
      particle.sizeMultiplier = 0.75 + Math.random() * 0.4;
      const baseA = opts.alphaScale != null ? opts.alphaScale : 1.55;
      particle.alphaScale = baseA * (0.95 + (level - 1) * 0.06) * (0.9 + Math.random() * 0.25);
      return;
    }

    if (kind === 'sparkle') {
      // Bonus / tank pickup — soft pale motes, wider size spread
      if (roll < 0.5) particle.size = 0.4 + Math.random() * 0.7;
      else if (roll < 0.85) particle.size = 1.0 + Math.random() * 1.1;
      else particle.size = 2.0 + Math.random() * 1.2;
      particle.size *= sizeScale;
      particle.sizeMultiplier = 0.85 + Math.random() * 0.35;
      if (opts.alphaScale != null) particle.alphaScale = opts.alphaScale;
      return;
    }

    if (kind === 'gas') {
      // Suppression: soft white aerosol — more mist blobs, fewer hard dots
      if (roll < 0.45) particle.size = 0.6 + Math.random() * 1.1;
      else if (roll < 0.8) particle.size = 1.6 + Math.random() * 1.8;
      else particle.size = 3.0 + Math.random() * 2.2;
      particle.size *= (1.0 + (level - 1) * 0.12) * sizeScale;
      particle.sizeMultiplier = 0.9 + Math.random() * 0.35;
      particle.alphaScale = (opts.alphaScale != null ? opts.alphaScale : 0.85) * (0.85 + Math.random() * 0.3);
      return;
    }

    // burst — bomber / sentinel / perimeter / charge / power-up cyan splash
    // Soft sprites bloom visually; core sizes stay below the old hard-blob averages.
    if (roll < 0.42) particle.size = 0.45 + Math.random() * 0.9;
    else if (roll < 0.78) particle.size = 1.3 + Math.random() * 1.6;
    else if (roll < 0.93) particle.size = 2.6 + Math.random() * 1.8;
    else particle.size = 4.0 + Math.random() * 2.2;
    particle.size *= (1.05 + (level - 1) * 0.16) * sizeScale;
    particle.sizeMultiplier = 0.85 + Math.random() * 0.4;
    const baseA = opts.alphaScale != null ? opts.alphaScale : 1;
    // Micros a touch brighter; large soft blobs a touch softer (less overdraw washout)
    particle.alphaScale = baseA * (particle.size < 1.4 ? 1.05 + Math.random() * 0.25 : 0.75 + Math.random() * 0.25);
  }

  /**
   * Update water particles for a tower
   * @param {string} towerId - Tower ID
   * @param {number} deltaTime - Time elapsed since last frame
   */
  updateWaterParticles(towerId, deltaTime) {
    const particles = this.waterParticles.get(towerId);
    if (!particles || particles.length === 0) {
      if (particles) this.waterParticles.delete(towerId);
      return 0;
    }

    // Hoist values that are constant across the group / frame. Per-particle reads on
    // CONFIG.* and Map.has add up at hundreds of particles per frame; cache once here.
    const dt60 = deltaTime * 60;
    const useGravity = CONFIG.USE_PARTICLE_GRAVITY;
    const lifeDecayBase = CONFIG.WATER_PARTICLE_LIFE_DECAY_MULTIPLIER || 1;
    const explosionBoost = this.explosionParticles.has(towerId) ? 2 : 1;
    const lifeDecay = deltaTime * lifeDecayBase * explosionBoost;
    const particlePool = this.particlePool;
    let jetStreamLive = 0;

    // Determine coord space from the first particle. All particles in a group share
    // coord space (tower spray = hex+offset, explosion = absolute x/y).
    const usesHex = particles[0].offsetX !== null && particles[0].offsetY !== null;

    // Iterate backwards so splice doesn't disturb the index, and so removal is O(1)
    // when dead particles are concentrated at the tail (the common case for sprays).
    for (let i = particles.length - 1; i >= 0; i--) {
      const particle = particles[i];

      if (usesHex) {
        particle.offsetX += particle.velocityX * dt60;
        particle.offsetY += particle.velocityY * dt60;
      } else {
        particle.x += particle.velocityX * dt60;
        particle.y += particle.velocityY * dt60;
      }

      if (useGravity) {
        particle.velocityY += particle.gravity * dt60;
      }
      particle.velocityX *= particle.friction;
      particle.velocityY *= particle.friction;

      // Distance clamp (only when the particle was tagged with a maxDistance budget).
      const maxDist = particle.maxDistance;
      if (maxDist !== undefined) {
        let dx, dy;
        if (usesHex) {
          dx = particle.offsetX - particle.startOffsetX;
          dy = particle.offsetY - particle.startOffsetY;
        } else {
          dx = particle.x - particle.startX;
          dy = particle.y - particle.startY;
        }
        const distSq = dx * dx + dy * dy;
        if (distSq > maxDist * maxDist) {
          // Stream droplets: die at the tip instead of freezing into a bolus blob
          if (particle.expireAtMaxDistance) {
            particle.life = 0;
          } else {
            const currentDistance = Math.sqrt(distSq);
            const scale = maxDist / currentDistance;
            if (usesHex) {
              particle.offsetX = particle.startOffsetX + dx * scale;
              particle.offsetY = particle.startOffsetY + dy * scale;
            } else {
              particle.x = particle.startX + dx * scale;
              particle.y = particle.startY + dy * scale;
            }
            particle.velocityX = 0;
            particle.velocityY = 0;
          }
        }
      }

      particle.life -= lifeDecay;

      if (particle.life <= 0) {
        this._swapRemoveParticle(particles, i, particlePool);
      } else if (particle.jetStream) {
        jetStreamLive++;
      }
    }

    // Drop empty groups so waterParticles iteration doesn't grow with every tower that ever sprayed.
    if (particles.length === 0) {
      this.waterParticles.delete(towerId);
    }
    this._jetStreamLiveAccum = (this._jetStreamLiveAccum || 0) + jetStreamLive;
    return particles.length;
  }

  /**
   * Draw water particles for a tower
   * @param {string} towerId - Tower ID
   */
  drawWaterParticles(towerId) {
    const particles = this.waterParticles.get(towerId) || [];
    
    this.ctx.save();
    
    // Viewport bounds for culling. ctx is in CSS-pixel space (scaled by DPR), but
    // canvas.width is in device pixels — on Retina that bug made culling permissive,
    // so particles past the visible edge were still drawn. Use CSS dimensions.
    const cullMargin = CONFIG.PARTICLE_CULL_MARGIN;
    const cssW = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const cssH = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const minX = -cullMargin;
    const maxX = cssW + cullMargin;
    const minY = -cullMargin;
    const maxY = cssH + cullMargin;
    
    particles.forEach(particle => {
      // Recalculate screen position if particle has hex coordinates
      let screenX, screenY;
      if (particle.offsetX !== null && particle.offsetY !== null && particle.hexQ !== null && particle.hexR !== null) {
        // Recalculate from hex coordinates and relative offset
        const { x, y } = axialToPixel(particle.hexQ, particle.hexR);
        screenX = x + this.offsetX + particle.offsetX;
        screenY = y + this.offsetY + particle.offsetY;
      } else {
        // Use absolute position (for explosion particles)
        screenX = particle.x;
        screenY = particle.y;
      }
      
      // Off-screen culling: skip particles outside viewport
      if (screenX < minX || screenX > maxX || screenY < minY || screenY > maxY) {
        return; // Skip rendering this particle
      }
      
      const alpha = particle.life / particle.maxLife;
      const baseSize = particle.size * alpha; // Fade size with life
      const finalSize = baseSize * (particle.sizeMultiplier || 1); // Scale with power level
      
      // Use cached color base for performance (avoid regex on every frame)
      const colorBase = particle.cachedColorBase || 'rgba(100, 200, 255, ';
      const particleAlpha = alpha * 0.8;
      const fillColor = colorBase + particleAlpha + ')';
      
      // Draw particle with individual color and transparency
      this.ctx.beginPath();
      this.ctx.arc(screenX, screenY, finalSize, 0, 2 * Math.PI);
      this.ctx.fillStyle = fillColor;
      this.ctx.fill();
      
      // Add enhanced glow effect (increased intensity and size for better visibility)
      // Render glow for all particles above minimum size, on every frame
      if (finalSize >= CONFIG.PARTICLE_GLOW_MIN_SIZE) {
        // Increased glow intensity: 0.5 (was 0.3) for more visible glow
        const glowAlpha = alpha * 0.5 * (particle.sizeMultiplier || 1);
        const glowColor = colorBase + glowAlpha + ')';
      this.ctx.beginPath();
        // Increased glow size: 2.0x (was 1.5x) for more prominent glow
        this.ctx.arc(screenX, screenY, finalSize * 2.0, 0, 2 * Math.PI);
        this.ctx.fillStyle = glowColor;
      this.ctx.fill();
      }
    });
    
    this.ctx.restore();
  }

  /**
   * Create a new fire/smoke particle
   * @param {number} x - Starting x position (screen coordinates)
   * @param {number} y - Starting y position (screen coordinates)
   * @param {number} velocityX - X velocity
   * @param {number} velocityY - Y velocity
   * @param {number} life - Life duration in seconds
   * @param {string} color - Particle color (optional)
   * @param {boolean} isSmoke - Whether this is a smoke particle (rises upward)
   * @param {number} maxDistance - Maximum distance particle can travel
   * @param {boolean} isSpark - Whether this is a spark particle
   * @param {number} hexQ - Hex q coordinate (for scroll compensation)
   * @param {number} hexR - Hex r coordinate (for scroll compensation)
   * @returns {Object} Fire particle object
   */
  createFireParticle(x, y, velocityX, velocityY, life = 1.2, color = null, isSmoke = false, maxDistance = undefined, isSpark = false, hexQ = null, hexR = null) {
    // Reuse particle from pool if available
    let particle = this.fireParticlePool.pop();
    if (!particle) {
      particle = {};
    }
    
    // Store hex coordinates for scroll compensation (if provided)
    particle.hexQ = hexQ;
    particle.hexR = hexR;
    
    // If hex coordinates provided, store position as relative offset
    // Otherwise, store as absolute (for backward compatibility)
    if (hexQ !== null && hexR !== null) {
      const { x: hexX, y: hexY } = axialToPixel(hexQ, hexR);
      const hexScreenX = hexX + this.offsetX;
      const hexScreenY = hexY + this.offsetY;
      particle.offsetX = x - hexScreenX;
      particle.offsetY = y - hexScreenY;
      particle.startOffsetX = particle.offsetX;
      particle.startOffsetY = particle.offsetY;
      particle.x = x; // Keep absolute for now (will recalculate on draw)
      particle.y = y;
      particle.startX = x;
      particle.startY = y;
    } else {
      // No hex coordinates - use absolute position (for backward compatibility)
    particle.x = x;
    particle.y = y;
    particle.startX = x;
    particle.startY = y;
      particle.offsetX = null;
      particle.offsetY = null;
      particle.startOffsetX = null;
      particle.startOffsetY = null;
    }
    
    particle.velocityX = velocityX;
    particle.velocityY = velocityY;
    particle.life = life;
    particle.maxLife = life;
    // More size variance - smaller minimums, wider range
    particle.size = isSmoke ? (2 + Math.random() * 5) : (1 + Math.random() * 4); // Smoke is larger, but more variance
    // Sparks have normal gravity (falling), smoke and fire have reverse gravity (rising)
    particle.gravity = isSpark ? 0.3 : (isSmoke ? -0.25 : -0.15); // Sparks fall, smoke/fire rise
    particle.friction = isSmoke ? 0.94 : (isSpark ? 0.96 : 0.95); // Different friction for different types
    particle.color = color;
    particle.isSmoke = isSmoke;
    particle.isSpark = isSpark;
    particle.maxDistance = maxDistance; // Constrain particles to hex area

    // Pre-parse RGB(A) once at spawn so drawFireParticles avoids regex matching every frame
    // for every particle (hot path: 100s of particles × 60fps × multiple explosions).
    if (color) {
      const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (m) {
        particle.colorR = parseInt(m[1], 10);
        particle.colorG = parseInt(m[2], 10);
        particle.colorB = parseInt(m[3], 10);
        particle.colorA = m[4] ? parseFloat(m[4]) : 1.0;
      } else {
        particle.colorR = 255; particle.colorG = 100; particle.colorB = 0; particle.colorA = 0.9;
      }
    } else {
      particle.colorR = 255; particle.colorG = 100; particle.colorB = 0; particle.colorA = 0.9;
    }

    // Reset transient flags that may be set later in spawn helpers (centerFire/quickFade/etc.)
    // so a recycled particle from the pool doesn't inherit stale animation state.
    particle.isCenterFire = false;
    particle.baseSize = undefined;
    particle.sizePulseSpeed = undefined;
    particle.sizePulseAmount = undefined;
    particle.quickFade = false;
    particle.initialAngle = undefined;
    particle.scatterAmount = undefined;
    particle.maxScatterSpeed = undefined;
    particle.scatterDirection = undefined;

    return particle;
  }

  /**
   * Update fire particles for an explosion
   * @param {string} explosionId - Explosion ID
   * @param {number} deltaTime - Time elapsed since last frame
   */
  updateFireParticles(explosionId, deltaTime) {
    const particles = this.fireParticles.get(explosionId) || [];
    
    // Update existing particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const particle = particles[i];
      
      // Update physics - update relative offset if particle has hex coordinates
      if (particle.offsetX !== null && particle.offsetY !== null) {
        // Update relative position
        particle.offsetX += particle.velocityX * deltaTime * 60;
        particle.offsetY += particle.velocityY * deltaTime * 60;
      } else {
        // Update absolute position (for backward compatibility)
      particle.x += particle.velocityX * deltaTime * 60;
      particle.y += particle.velocityY * deltaTime * 60;
      }
      
      // Calculate life progress (0 = just spawned, 1 = about to die)
      const lifeProgress = 1.0 - (particle.life / particle.maxLife);
      
      // Gradually increase acceleration as particle fades (only for smoke/fire, not sparks)
      // Sparks use normal gravity without multiplier, smoke/fire get stronger upward force
      let effectiveGravity = particle.gravity;
      if (!particle.isSpark) {
        // Base gravity increases from 1.0x to 2.5x as particle ages, making them rise faster as they fade
        const gravityMultiplier = 1.0 + (lifeProgress * 1.5); // Increases from 1.0 to 2.5
        effectiveGravity = particle.gravity * gravityMultiplier;
      }
      
      // Apply gravity (sparks fall down, smoke/fire rise up)
      particle.velocityY += effectiveGravity * deltaTime * 60;
      
      // Apply friction
      particle.velocityX *= particle.friction;
      particle.velocityY *= particle.friction;
      
      // Check distance constraint (if particle has maxDistance)
      if (particle.maxDistance !== undefined) {
        if (particle.isSmoke) {
          // For smoke, only constrain horizontal distance (allow free vertical movement)
          let horizontalDistance;
          if (particle.offsetX !== null && particle.offsetY !== null) {
            horizontalDistance = Math.abs(particle.offsetX - particle.startOffsetX);
          } else {
            horizontalDistance = Math.abs(particle.x - particle.startX);
          }
          
          if (horizontalDistance > particle.maxDistance) {
            // Clamp horizontal position only
            if (particle.offsetX !== null && particle.offsetY !== null) {
              const dirX = (particle.offsetX - particle.startOffsetX) > 0 ? 1 : -1;
              particle.offsetX = particle.startOffsetX + dirX * particle.maxDistance;
            } else {
            const dirX = (particle.x - particle.startX) > 0 ? 1 : -1;
            particle.x = particle.startX + dirX * particle.maxDistance;
            }
            
            // Reduce horizontal velocity when hitting boundary (but don't affect vertical)
            particle.velocityX *= 0.3;
          }
        } else {
          // For other particles, constrain total distance (both horizontal and vertical)
          let currentDistance;
          if (particle.offsetX !== null && particle.offsetY !== null) {
            // Use relative offsets for distance calculation
            currentDistance = Math.sqrt(
              (particle.offsetX - particle.startOffsetX) ** 2 + 
              (particle.offsetY - particle.startOffsetY) ** 2
            );
          } else {
            // Use absolute positions
            currentDistance = Math.sqrt(
            (particle.x - particle.startX) ** 2 + 
            (particle.y - particle.startY) ** 2
          );
          }
          
          // If particle has traveled too far, clamp it to the boundary
          if (currentDistance > particle.maxDistance) {
            if (particle.offsetX !== null && particle.offsetY !== null) {
              // Calculate the direction from start to current position (relative)
              const dirX = (particle.offsetX - particle.startOffsetX) / currentDistance;
              const dirY = (particle.offsetY - particle.startOffsetY) / currentDistance;
              
              // Clamp relative position to the maximum allowed distance
              particle.offsetX = particle.startOffsetX + dirX * particle.maxDistance;
              particle.offsetY = particle.startOffsetY + dirY * particle.maxDistance;
            } else {
              // Calculate the direction from start to current position (absolute)
            const dirX = (particle.x - particle.startX) / currentDistance;
            const dirY = (particle.y - particle.startY) / currentDistance;
            
            // Clamp position to the maximum allowed distance
            particle.x = particle.startX + dirX * particle.maxDistance;
            particle.y = particle.startY + dirY * particle.maxDistance;
            }
            
            // Significantly reduce velocity when hitting boundary (but don't stop completely)
            particle.velocityX *= 0.3;
            particle.velocityY *= 0.3;
          }
        }
      }
      
      // Smoke particles expand as they rise and gradually scatter horizontally
      if (particle.isSmoke) {
        particle.size += deltaTime * 6; // Grow over time
        
        // Gradually increase horizontal scatter as smoke rises (like a real fire)
        // Calculate life progress (0 = just spawned, 1 = about to die)
        const lifeProgress = 1.0 - (particle.life / particle.maxLife);
        
        // Gradually increase horizontal velocity over time (scatter more as it rises)
        // Max scatter: about 6-12 pixels/second at end of life (spreads to 1-2 hexes wide)
        if (!particle.maxScatterSpeed) {
          particle.maxScatterSpeed = 6 + Math.random() * 6; // 6-12 pixels/second max scatter (per particle)
          particle.scatterDirection = (Math.random() - 0.5) * 2; // Random left/right direction (-1 to 1)
        }
        
        // Calculate target horizontal velocity based on life progress
        const targetScatterSpeed = particle.maxScatterSpeed * lifeProgress;
        const targetVelocityX = particle.scatterDirection * targetScatterSpeed;
        
        // Smoothly transition toward target horizontal velocity (not instant)
        particle.velocityX = particle.velocityX * 0.95 + targetVelocityX * 0.05; // Gradual transition
      }
      
      // Update life
      particle.life -= deltaTime;
      
      // Remove dead particles
      if (particle.life <= 0) {
        this._swapRemoveParticle(particles, i, this.fireParticlePool);
      }
    }
    
    // Store updated particles
    this.fireParticles.set(explosionId, particles);
  }

  /**
   * Draw fire particles for an explosion
   * @param {string} explosionId - Explosion ID
   */
  drawFireParticles(explosionId) {
    const particles = this.fireParticles.get(explosionId);
    if (!particles || particles.length === 0) return;

    const ctx = this.ctx;
    const cullMargin = CONFIG.PARTICLE_CULL_MARGIN ?? 40;
    const cssW = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const cssH = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const minX = -cullMargin;
    const maxX = cssW + cullMargin;
    const minY = -cullMargin;
    const maxY = cssH + cullMargin;
    const hexCache = this._particleHexScreenCache;
    hexCache.clear();

    ctx.save();
    let lastKey = null;
    let lastSprite = null;

    for (let i = 0; i < particles.length; i++) {
      const particle = particles[i];

      let screenX;
      let screenY;
      if (particle.offsetX !== null && particle.offsetY !== null && particle.hexQ !== null && particle.hexR !== null) {
        const base = this._hexScreenCached(particle.hexQ, particle.hexR, hexCache);
        screenX = base.x + particle.offsetX;
        screenY = base.y + particle.offsetY;
      } else {
        screenX = particle.x;
        screenY = particle.y;
      }

      if (screenX < minX || screenX > maxX || screenY < minY || screenY > maxY) continue;

      let alpha;
      if (particle.isSmoke && particle.quickFade) {
        const lifeProgress = 1.0 - (particle.life / particle.maxLife);
        alpha = 1.0 - (lifeProgress * lifeProgress);
      } else {
        alpha = particle.life / particle.maxLife;
      }

      let finalSize;
      if (particle.isCenterFire && particle.baseSize !== undefined) {
        const time = particle.maxLife - particle.life;
        const pulse = Math.sin(time * Math.PI * 2 * particle.sizePulseSpeed) * particle.sizePulseAmount;
        finalSize = particle.baseSize * (1.0 + pulse) * (0.6 + alpha * 0.4);
      } else {
        finalSize = particle.size * (0.5 + alpha * 0.5);
      }
      if (finalSize <= 0.15) continue;

      const r = particle.colorR ?? 255;
      const g = particle.colorG ?? 100;
      const b = particle.colorB ?? 0;
      let baseAlpha = particle.colorA ?? 0.9;
      if (particle.isCenterFire) baseAlpha = Math.min(1.0, baseAlpha * 1.1);

      const spriteKey = `${particle.isSmoke ? 's' : 'f'}:${r},${g},${b}`;
      if (spriteKey !== lastKey) {
        lastSprite = this._getFireParticleSprite(r, g, b, !!particle.isSmoke);
        lastKey = spriteKey;
      }

      // Sprite bakes body@0.9 + glow; modulate remaining life/base alpha on top.
      const lifeAlpha = alpha * baseAlpha * (particle.isCenterFire ? (1.0 / 0.9) : 1.0);
      const scale = finalSize / lastSprite.refRadius;
      const drawSize = lastSprite.size * scale;
      const half = drawSize * 0.5;
      ctx.globalAlpha = Math.min(1, lifeAlpha);
      ctx.drawImage(lastSprite.canvas, screenX - half, screenY - half, drawSize, drawSize);
    }

    ctx.restore();
  }

  /**
   * Spawn fire/smoke explosion particles when items are destroyed by fire
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {string} itemType - Type of item destroyed ('tower', 'town', 'waterTank', 'tempPowerUp', 'mysteryItem', 'currencyItem')
   */
  spawnFireExplosionParticles(q, r, itemType = 'tower') {
    this.impactFx.fireBurst(q, r, itemType);
    const { x, y } = axialToPixel(q, r);
    const centerX = x + this.offsetX;
    const centerY = y + this.offsetY;
    const hexRadiusPx = CONFIG.HEX_RADIUS;
    
    // Scale particle count based on item type (increased for more visual impact)
    let particleCount;
    switch (itemType) {
      case 'town':
        particleCount = 280; // Large explosion for town
        break;
      case 'tower':
        particleCount = 150; // Medium explosion for towers
        break;
      case 'waterTank':
        particleCount = 130; // Medium explosion for water tanks
        break;
      case 'tempPowerUp':
        particleCount = 85; // Smaller explosion for power-ups
        break;
      case 'mysteryItem':
      case 'currencyItem':
        particleCount = 85; // Same as temp power-ups / items from mystery box
        break;
      default:
        particleCount = 130;
    }
    
    // Non-player-placed destruction: 50% smaller effect (count, spread, size, speed)
    const nonPlayerPlaced = ['waterTank', 'tempPowerUp', 'mysteryItem', 'currencyItem'].includes(itemType);
    const dScale = nonPlayerPlaced ? 0.5 : 1;
    particleCount = Math.max(12, Math.floor(particleCount * dScale));
    // Simple fire: thinner explosions (cosmetic only — destruction is already done).
    if (this.isSimplifiedFireVisualsEnabled()) {
      particleCount = Math.max(8, Math.floor(particleCount * 0.4));
    }
    const R = hexRadiusPx * dScale;
    
    const explosionId = `fire_explosion_${itemType}_${q}_${r}_${Date.now()}`;
    if (!this.fireParticles.has(explosionId)) {
      this.fireParticles.set(explosionId, []);
    }
    
    // Fire colors (red, orange, yellow spectrum)
    const fireColors = [
      'rgba(255, 50, 0, 0.95)',   // Bright red
      'rgba(255, 100, 0, 0.95)',  // Orange-red
      'rgba(255, 150, 0, 0.95)',  // Orange
      'rgba(255, 200, 50, 0.9)',  // Yellow-orange
      'rgba(255, 220, 100, 0.85)', // Yellow
    ];
    
    // Smoke colors (gray spectrum)
    const smokeColors = [
      'rgba(60, 60, 60, 0.8)',    // Dark gray
      'rgba(80, 80, 80, 0.75)',   // Medium gray
      'rgba(100, 100, 100, 0.7)',  // Light gray
      'rgba(120, 120, 120, 0.65)', // Very light gray
      'rgba(140, 140, 140, 0.6)',  // Almost white gray
    ];
    
    // Generate fire particles (40% fire, 20% smoke, 30% center fire burst, 10% directional sparks, 5% large sparks)
    const fireParticleCount = Math.floor(particleCount * 0.40); // Slightly reduced to make room for more center fire
    const smokeParticleCount = Math.floor(particleCount * 0.20);
    const centerFireCount = Math.floor(particleCount * 0.30); // Increased center fire particles (was 20%, now 30%)
    const directionalSparkCount = Math.floor(particleCount * 0.1);
    const largeSparkCount = Math.floor(particleCount * 0.05); // Large sparks that travel far
    const randomSparkCount = particleCount - fireParticleCount - smokeParticleCount - centerFireCount - directionalSparkCount - largeSparkCount;
    
    // Constrain particles - allow them to travel further outward
    const maxFireDistance = R * 1.8; // Fire particles can travel further (80% beyond hex radius)
    const maxSparkDistance = R * 2.0; // Regular sparks travel far (100% beyond hex radius)
    const maxLargeSparkDistance = R * 3.0; // Large sparks travel very far (200% beyond hex radius)
    const maxCenterDistance = R * 0.9; // Center particles stay very close to center (overlap hex)
    const maxSmokeDistance = R * 1.0; // Smoke can travel limited distance (1 hex radius - reduced significantly)
    
    // Center fire burst particles - lots of fire particles directly at the hex center
    for (let i = 0; i < centerFireCount; i++) {
      // Start very close to center (tighter to overlap hex)
      const angle = Math.random() * Math.PI * 2;
      const radius = (Math.random() ** 0.98) * R * 0.15; // Even tighter to center (overlap hex more)
      const px = centerX + Math.cos(angle) * radius;
      const py = centerY + Math.sin(angle) * radius;
      
      // Explode outward with minimal upward movement (stay lower to cover hex)
      const upwardSpeed = (10 + Math.random() * 20) * dScale; // 10-30 pixels/second upward (much slower, stays lower)
      const outwardSpeed = (15 + Math.random() * 30) * dScale; // 15-45 pixels/second outward (reduced to keep particles on hex)
      const vx = Math.cos(angle) * outwardSpeed + (Math.random() - 0.5) * 15 * dScale; // Less random spread
      // Mix of particles: some slightly upward, some neutral, some slightly downward
      const verticalDirection = Math.random();
      let vy;
      if (verticalDirection < 0.3) {
        // 30% move slightly upward
        vy = -upwardSpeed * (0.5 + Math.random() * 0.3) + (Math.random() - 0.5) * 10 * dScale;
      } else if (verticalDirection < 0.7) {
        // 40% stay mostly neutral (slight random vertical)
        vy = (Math.random() - 0.5) * 15 * dScale; // Small random vertical movement
      } else {
        // 30% move slightly downward (cover bottom of hex)
        vy = upwardSpeed * (0.3 + Math.random() * 0.4) + (Math.random() - 0.5) * 10 * dScale;
      }
      
      const color = fireColors[Math.floor(Math.random() * fireColors.length)];
      const life = 1.3 + Math.random() * 0.9; // 1.3-2.2 seconds
      
      const particle = this.createFireParticle(px, py, vx, vy, life, color, false, maxCenterDistance, false, q, r);
      // Center fire particles are larger and more visible with random sizes
      particle.size = (3 + Math.random() * 6) * dScale; // 3-9 pixels (much larger, more random)
      particle.baseSize = particle.size; // Store base size for animation
      particle.sizePulseSpeed = 2 + Math.random() * 3; // 2-5 pulse cycles per second (random)
      particle.sizePulseAmount = 0.3 + Math.random() * 0.4; // 30-70% size variation
      particle.isCenterFire = true; // Mark as center fire for special handling
      this.fireParticles.get(explosionId).push(particle);
    }
    
    // Fire particles - explode upward with more random scatter
    for (let i = 0; i < fireParticleCount; i++) {
      // More random starting positions (less biased toward center)
      const angle = Math.random() * Math.PI * 2;
      const radius = (Math.random() ** 0.5) * R * 0.6; // More random scatter (0.5 instead of 0.7)
      const px = centerX + Math.cos(angle) * radius;
      const py = centerY + Math.sin(angle) * radius;
      
      // More random velocities with increased scatter
      const upwardSpeed = (50 + Math.random() * 70) * dScale; // 50-120 pixels/second upward
      const outwardSpeed = (35 + Math.random() * 60) * dScale; // 35-95 pixels/second outward (more scatter)
      const vx = Math.cos(angle) * outwardSpeed + (Math.random() - 0.5) * 40 * dScale; // More randomness
      const vy = -upwardSpeed * (0.7 + Math.random() * 0.3) + (Math.random() - 0.5) * 25 * dScale; // More variation in upward direction
      
      const color = fireColors[Math.floor(Math.random() * fireColors.length)];
      const life = 1.0 + Math.random() * 0.8; // 1.0-1.8 seconds
      
      const particle = this.createFireParticle(px, py, vx, vy, life, color, false, maxFireDistance, false, q, r);
      if (dScale < 1) particle.size = (particle.size || 2) * dScale;
      this.fireParticles.get(explosionId).push(particle);
    }
    
    // Smoke particles - start directly over hex in one hex width, gradually scatter as they rise
    for (let i = 0; i < smokeParticleCount; i++) {
      // Start directly at or very close to center (one hex width)
      const angle = Math.random() * Math.PI * 2;
      const radius = (Math.random() ** 0.95) * R * 0.15; // Very tight to center (one hex width)
      const px = centerX + Math.cos(angle) * radius;
      const py = centerY + Math.sin(angle) * radius;
      
      // Very slow upward drift with almost no initial horizontal movement
      const upwardSpeed = (8 + Math.random() * 12) * dScale; // 8-20 pixels/second upward (very slow, gradual)
      const initialOutwardSpeed = (1 + Math.random() * 2) * dScale; // 1-3 pixels/second outward (minimal, focused)
      const vx = Math.cos(angle) * initialOutwardSpeed + (Math.random() - 0.5) * 2 * dScale; // Very minimal horizontal
      const vy = -upwardSpeed * (0.95 + Math.random() * 0.05) + (Math.random() - 0.5) * 2 * dScale; // Mostly upward, very slow
      
      const color = smokeColors[Math.floor(Math.random() * smokeColors.length)];
      const life = 2.0 + Math.random() * 1.0; // 2.0-3.0 seconds (reduced for quicker fade)
      
      // Smoke particles have limited travel distance (reduced by factor of 4)
      const particle = this.createFireParticle(px, py, vx, vy, life, color, true, maxSmokeDistance, false, q, r);
      if (dScale < 1) particle.size = (particle.size || 2) * dScale;
      // Store initial horizontal direction for gradual scatter
      particle.initialAngle = angle;
      particle.scatterAmount = 0; // Will gradually increase
      // Mark smoke for faster fade (starts fading immediately as it rises)
      particle.quickFade = true;
      this.fireParticles.get(explosionId).push(particle);
    }
    
    // Spark colors (bright yellow/orange, most visible)
    const sparkColors = [
      'rgba(255, 220, 100, 0.95)', // Bright yellow
      'rgba(255, 200, 50, 0.95)',  // Yellow-orange
      'rgba(255, 180, 30, 0.95)',  // Orange-yellow
      'rgba(255, 255, 200, 0.9)',  // Very bright yellow-white
    ];
    
    // Directional spark particles - fly out in specific directions for explosion effect
    const numSparkDirections = 8; // 8 directions for sparks
    const sparksPerDirection = Math.ceil(directionalSparkCount / numSparkDirections);
    
    for (let dir = 0; dir < numSparkDirections; dir++) {
      // Calculate direction angle (evenly spaced around circle)
      const baseAngle = (dir / numSparkDirections) * Math.PI * 2;
      
      for (let i = 0; i < sparksPerDirection; i++) {
        if ((dir * sparksPerDirection + i) >= directionalSparkCount) break; // Don't exceed count
        
        // Start from center
        const angleVariation = (Math.random() - 0.5) * (Math.PI / 8); // ±22.5 degrees variation
        const sparkAngle = baseAngle + angleVariation;
        const radius = (Math.random() ** 0.8) * R * 0.3; // Start near center
        const px = centerX + Math.cos(sparkAngle) * radius;
        const py = centerY + Math.sin(sparkAngle) * radius;
        
        // Sparks fly outward fast in their direction
        const sparkSpeed = (80 + Math.random() * 100) * dScale; // 80-180 pixels/second
        const vx = Math.cos(sparkAngle) * sparkSpeed * (0.7 + Math.random() * 0.3);
        const vy = Math.sin(sparkAngle) * sparkSpeed * (0.7 + Math.random() * 0.3);
        
        const color = sparkColors[Math.floor(Math.random() * sparkColors.length)];
        const life = 0.6 + Math.random() * 0.5; // 0.6-1.1 seconds (sparks are quick)
        
        const particle = this.createFireParticle(px, py, vx, vy, life, color, false, maxSparkDistance, true, q, r);
        // Sparks are smaller
        particle.size = (0.8 + Math.random() * 1.5) * dScale; // 0.8-2.3 pixels (smaller than fire)
        this.fireParticles.get(explosionId).push(particle);
      }
    }
    
    // Large spark particles - fly out randomly and travel much further
    for (let i = 0; i < largeSparkCount; i++) {
      // Completely random angle
      const sparkAngle = Math.random() * Math.PI * 2;
      const radius = (Math.random() ** 0.8) * R * 0.3; // Start near center
      const px = centerX + Math.cos(sparkAngle) * radius;
      const py = centerY + Math.sin(sparkAngle) * radius;
      
      // Large sparks fly outward very fast in random direction
      const sparkSpeed = (100 + Math.random() * 120) * dScale; // 100-220 pixels/second (faster than regular sparks)
      const vx = Math.cos(sparkAngle) * sparkSpeed * (0.7 + Math.random() * 0.3);
      const vy = Math.sin(sparkAngle) * sparkSpeed * (0.7 + Math.random() * 0.3);
      
      const color = sparkColors[Math.floor(Math.random() * sparkColors.length)];
      const life = 0.8 + Math.random() * 0.6; // 0.8-1.4 seconds (slightly longer for large sparks)
      
      const particle = this.createFireParticle(px, py, vx, vy, life, color, false, maxLargeSparkDistance, true, q, r);
      // Large sparks are bigger
      particle.size = (2.0 + Math.random() * 2.5) * dScale; // 2.0-4.5 pixels (larger than regular sparks)
      this.fireParticles.get(explosionId).push(particle);
    }
    
    // Random spark particles - fly out in completely random directions
    for (let i = 0; i < randomSparkCount; i++) {
      // Completely random angle
      const sparkAngle = Math.random() * Math.PI * 2;
      const radius = (Math.random() ** 0.8) * R * 0.3; // Start near center
      const px = centerX + Math.cos(sparkAngle) * radius;
      const py = centerY + Math.sin(sparkAngle) * radius;
      
      // Sparks fly outward fast in random direction
      const sparkSpeed = (80 + Math.random() * 100) * dScale; // 80-180 pixels/second
      const vx = Math.cos(sparkAngle) * sparkSpeed * (0.6 + Math.random() * 0.4);
      const vy = Math.sin(sparkAngle) * sparkSpeed * (0.6 + Math.random() * 0.4);
      
      const color = sparkColors[Math.floor(Math.random() * sparkColors.length)];
      const life = 0.6 + Math.random() * 0.5; // 0.6-1.1 seconds (sparks are quick)
      
      const particle = this.createFireParticle(px, py, vx, vy, life, color, false, maxSparkDistance, true, q, r);
      // Sparks are smaller
      particle.size = (0.8 + Math.random() * 1.5) * dScale; // 0.8-2.3 pixels (smaller than fire)
      this.fireParticles.get(explosionId).push(particle);
    }
    
    // Flash the hex with fire explosion effect
    const hexKey = `${q},${r}`;
    this.hexFlashes.set(hexKey, {
      startTime: performance.now(),
      duration: 800, // 800ms flash
      color: 'fire' // Fire explosion flash
    });
  }

  /**
   * Get smoothly animated value for a given key
   * @param {string} key - Unique key for this animated value
   * @param {number} targetValue - The target value to animate towards
   * @param {number} deltaTime - Time elapsed since last frame
   * @returns {number} The current animated value
   */
  getAnimatedValue(key, targetValue, deltaTime) {
    // Single map.get covers both presence + value lookup (cheaper than has + get).
    const currentValue = this.animatedValues.get(key);
    if (currentValue === undefined) {
      this.animatedValues.set(key, targetValue);
      return targetValue;
    }

    const difference = targetValue - currentValue;
    if (Math.abs(difference) < 0.001) {
      // Already at target: skip the Map write entirely. With hundreds of burning hexes
      // this avoids ~hex-count Map writes per frame once fires stabilize.
      return targetValue;
    }

    const newValue = currentValue + (difference * this.animationSpeed * deltaTime);
    this.animatedValues.set(key, newValue);
    return newValue;
  }

  /**
   * Replay the fire fill-up animation on a hex (used when a strike re-hits an already-burning tile).
   * @param {number} q
   * @param {number} r
   */
  resetHexFireFillAnimation(q, r) {
    this.animatedValues.set(`fire-${q},${r}`, 0);
  }

  /**
   * Hint options for map HP bars (ratio/sec). Mirrors tooltip `_hintHealthRatioVelocity`.
   * Frozen sim → `{ hintVelocity: 0 }`. Live with no current rate → `{}` so residual coast
   * between 1 Hz HP samples is preserved (passing 0 every frame used to fight the coast).
   * @param {number} q
   * @param {number} r
   * @param {number} maxHealth
   * @param {{ gaining?: boolean, waterOnly?: boolean, ignoreWater?: boolean }} [opts]
   * @returns {{ hintVelocity?: number }}
   */
  _mapHealthBarHintOpts(q, r, maxHealth, opts = {}) {
    if (!isHealthBarDamageSimActive(this.gameState)) {
      return { hintVelocity: 0 };
    }
    const max = Math.max(1, Number(maxHealth) || 1);
    const hex = this.gameState?.gridSystem?.getHex?.(q, r);
    const waterRate = Math.max(0, this.gameState?.gridSystem?.getWaterHitRate?.(q, r) || 0);

    let threatDps = 0;
    if (hex?.isBurning) {
      const fireConfig = getFireTypeConfig(hex.fireType);
      threatDps += fireConfig ? fireConfig.damagePerSecond : 1;
    }
    if (hex?.hasVortex) {
      threatDps += this.gameState?.vortexSystem?.getDamagePerSecondAt?.(q, r) || 0;
    }

    let netHpPerSec = 0;
    if (opts.gaining) {
      // Dungeon flood bar: fill rises with water
      netHpPerSec = waterRate;
    } else if (opts.fireRefills) {
      // Burning vault/chest: fire refills HP, water drains it.
      // Match burningVaultSystem.updateHealth (power-up + hero resistance).
      let refill = threatDps;
      if (refill > 0) {
        const powerUps = this.gameState?.player?.powerUps || {};
        const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
        refill *=
          getPowerUpMultiplier('fireDamage', powerUps, tempPowerUps, this.gameState) *
          getHeroPowerFireDamageResistanceMultiplier(this.gameState);
      }
      netHpPerSec = refill - waterRate;
    } else if (opts.waterOnly) {
      netHpPerSec = waterRate > 0 ? -waterRate : 0;
    } else if (opts.ignoreWater) {
      // Towers/shields: match towerSystem fire/vortex damage (power-up + hero resistance).
      if (threatDps > 0) {
        const powerUps = this.gameState?.player?.powerUps || {};
        const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
        const fireDamageMult =
          getPowerUpMultiplier('fireDamage', powerUps, tempPowerUps, this.gameState) *
          getHeroPowerFireDamageResistanceMultiplier(this.gameState);
        netHpPerSec = -threatDps * fireDamageMult;
      }
    } else if (opts.waterProtects) {
      let threat = threatDps;
      if (threat > 0) {
        const powerUps = this.gameState?.player?.powerUps || {};
        const tempPowerUps = this.gameState?.player?.tempPowerUps || [];
        threat *=
          getPowerUpMultiplier('fireDamage', powerUps, tempPowerUps, this.gameState) *
          getHeroPowerFireDamageResistanceMultiplier(this.gameState);
      }
      netHpPerSec = -Math.max(0, threat - waterRate);
    } else {
      // Tanks / pickups / grove: water and fire both reduce HP
      netHpPerSec = -(waterRate + threatDps);
    }

    if (!Number.isFinite(netHpPerSec) || Math.abs(netHpPerSec) < 1e-6) {
      return {};
    }
    return { hintVelocity: netHpPerSec / max };
  }

  /**
   * Coast hint for a tower's health bar. While a shield is absorbing, health is unchanged —
   * pin with hintVelocity:0 so the shared animator does not invent drain.
   * @param {{ q: number, r: number, maxHealth?: number, shield?: { health?: number }|null }} tower
   * @returns {{ hintVelocity?: number }}
   */
  _towerHealthBarHintOpts(tower) {
    if (!tower) return { hintVelocity: 0 };
    if (tower.shield && tower.shield.health > 0) {
      return { hintVelocity: 0 };
    }
    const max = Math.max(1, Number(tower.maxHealth) || 1);
    const base = this._mapHealthBarHintOpts(tower.q, tower.r, max, { waterProtects: true });
    const zap = this.gameState?.burningVaultSystem?.getZapDpsOnTower?.(tower.id) || 0;
    const onFire = (Number(base.hintVelocity) || 0) < 0;
    const healRate = onFire ? 0 : (this.gameState?.sixagonSystem?.getActiveHealRegrowRate?.(tower.id) || 0);
    if (zap <= 0 && healRate <= 0) return base;
    return { hintVelocity: (Number(base.hintVelocity) || 0) - zap / max + healRate / max };
  }

  /**
   * Coast hint for a tower's shield bar — must use shield max HP (not tower max).
   * @param {{ q: number, r: number, shield?: { health?: number, maxHealth?: number }|null }} tower
   * @returns {{ hintVelocity?: number }}
   */
  _towerShieldBarHintOpts(tower) {
    const sh = tower?.shield;
    if (!sh || !(sh.health > 0)) return { hintVelocity: 0 };
    const max = Math.max(1, Number(sh.maxHealth) || 1);
    const base = this._mapHealthBarHintOpts(tower.q, tower.r, max, { waterProtects: true });
    const zap = this.gameState?.burningVaultSystem?.getZapDpsOnTower?.(tower.id) || 0;
    if (zap <= 0) return base;
    return { hintVelocity: (Number(base.hintVelocity) || 0) - zap / max };
  }

  /**
   * Smooth a displayed meter/value toward a (possibly tick-batched) target.
   * Uses wall-clock integration so map + tooltip can share a key without double-stepping,
   * and coasts at the last observed rate between discrete updates so bars never
   * "finish then pause" for a full game tick.
   * @param {string} key
   * @param {number} targetValue
   * @param {number} [_deltaTime] - Unused (wall-clock); kept for call-site compatibility
   * @param {number} [durationSeconds=1] - Expected update interval (game tick); used for stale/velocity decay
   * @param {{ hintVelocity?: number }} [options] - Optional units/sec to start moving before the first real sample.
   *   Pass `hintVelocity: 0` explicitly when HP is known-stable (e.g. vortex with no water) so the
   *   display does not invent drain from a stale or incorrect coast.
   * @returns {number}
   */
  getLinearAnimatedValue(key, targetValue, _deltaTime, durationSeconds = 1, options = {}) {
    const target = Number(targetValue);
    const expectedInterval = Math.max(0.05, Number(durationSeconds) || 1);
    const nowMs = (typeof performance !== 'undefined' && performance.now)
      ? performance.now()
      : Date.now();
    const hintProvided =
      options != null &&
      Object.prototype.hasOwnProperty.call(options, 'hintVelocity') &&
      Number.isFinite(Number(options.hintVelocity));
    const hintVelocity = hintProvided ? Number(options.hintVelocity) : NaN;
    const hasNonZeroHint = hintProvided && Math.abs(hintVelocity) > 1e-9;

    let state = this.linearAnimatedValues.get(key);
    if (!state) {
      const initial = Number.isFinite(target) ? target : 0;
      state = {
        display: initial,
        target: initial,
        // Seed coast immediately so the first painted frame already moves.
        velocity: hasNonZeroHint ? hintVelocity : 0,
        lastTargetMs: nowMs,
        // Backdate slightly so the first integrate below isn't a no-op dt=0.
        lastIntegrateMs: nowMs - 16,
        lastAccessMs: nowMs,
        expectedInterval,
      };
      this.linearAnimatedValues.set(key, state);
      if (!hasNonZeroHint) {
        return state.display;
      }
      // Fall through to integrate with the seeded hint velocity.
    }

    state.lastAccessMs = nowMs;
    state.expectedInterval = expectedInterval;

    // Long gap without sampling (off-screen / no consumers) — snap, optionally re-seed velocity.
    const sinceIntegrateMs = nowMs - (state.lastIntegrateMs || nowMs);
    const staleMs = Math.max(250, expectedInterval * 1000 * 1.5);
    if (sinceIntegrateMs > staleMs) {
      if (Number.isFinite(target)) {
        state.display = target;
        state.target = target;
      }
      state.velocity = hasNonZeroHint ? hintVelocity : 0;
      state.lastTargetMs = nowMs;
      state.lastIntegrateMs = nowMs - (hasNonZeroHint ? 16 : 0);
      if (!hasNonZeroHint) {
        return state.display;
      }
    }

    if (!Number.isFinite(target)) {
      return state.display;
    }

    // Stable hint (0): stop inventing *new* drain, but do not hard-snap every frame.
    // Jet/pulse gaps omit hints or pass 0 between water samples. If the authoritative
    // target moved (per-frame HP or a 1 Hz tick), adopt it — otherwise residual coast.
    if (hintProvided && Math.abs(hintVelocity) < 1e-9) {
      // Tower/shield ratio meters: explicit pin means show truth (e.g. HP behind an
      // active shield). Kill residual velocity so a prior overshoot cannot keep draining.
      if (options?.clampUnitInterval) {
        state.velocity = 0;
        state.display = Math.max(0, Math.min(1, target));
        state.target = target;
        state.lastTargetMs = nowMs;
        state.lastIntegrateMs = nowMs;
        return state.display;
      }
      const dtStable = Math.min(0.1, Math.max(0, (nowMs - state.lastIntegrateMs) / 1000));
      state.lastIntegrateMs = nowMs;
      if (Math.abs(target - state.target) > 1e-7) {
        // Truth advanced while we had no live rate — follow it (smooth catch-up, not a 1s hold).
        const drift = target - state.display;
        state.display += drift * Math.min(1, dtStable > 0 ? 1 - Math.exp(-14 * dtStable) : 1);
        state.target = target;
        state.lastTargetMs = nowMs;
        state.velocity = 0;
        return state.display;
      }
      const sinceTargetMs = nowMs - state.lastTargetMs;
      // Outside the tick window with no damage samples — lock to truth.
      if (sinceTargetMs > expectedInterval * 1000 * 1.35) {
        state.velocity = 0;
        state.display = target;
        state.target = target;
        return state.display;
      }
      // Still inside a tick window: keep residual coast. Do NOT lerp toward stale `target`.
      if (dtStable > 0 && Math.abs(state.velocity) > 1e-9) {
        state.display += state.velocity * dtStable;
      }
      return state.display;
    }

    // New authoritative sample — learn rate and correct gently if we drifted.
    if (Math.abs(target - state.target) > 1e-7) {
      const sinceTargetSec = Math.max(0.001, (nowMs - state.lastTargetMs) / 1000);
      const step = target - state.target;
      let observedV = step / sinceTargetSec;
      // A bomb / perimeter / pulse hit lands in one frame. Dividing that step by
      // ~16ms stores a huge coast rate, and the bar keeps falling to empty until
      // the settle window eases it back up to the real HP. Replay the step over
      // the settle window instead, and keep a live hint as the sustained rate.
      const sustained = hasNonZeroHint ? hintVelocity : state.velocity;
      const unexpected = Math.abs(step - sustained * sinceTargetSec);
      const burst = sinceTargetSec < expectedInterval * 0.5 && unexpected > 0.012;
      if (burst) {
        observedV = hasNonZeroHint
          ? hintVelocity
          : step / Math.max(expectedInterval, sinceTargetSec);
      }
      if (Math.abs(state.velocity) < 1e-9) {
        state.velocity = hasNonZeroHint ? hintVelocity : observedV;
      } else {
        state.velocity = state.velocity * 0.3 + observedV * 0.7;
      }
      // Prefer live water/fire hint when present — more stable than sparse tick samples.
      if (hasNonZeroHint) {
        state.velocity = state.velocity * 0.35 + hintVelocity * 0.65;
      }
      // Soft catch-up if coast drifted far from the new truth
      const drift = target - state.display;
      if (Math.abs(drift) > Math.abs(observedV) * expectedInterval * 1.75) {
        state.display += drift * 0.45;
      }
      state.target = target;
      state.lastTargetMs = nowMs;
    } else if (hasNonZeroHint) {
      // Keep coasting at the live rate even when the discrete HP sample hasn't changed yet.
      if (Math.abs(state.velocity) < 1e-9) {
        state.velocity = hintVelocity;
      } else {
        state.velocity = state.velocity * 0.5 + hintVelocity * 0.5;
      }
    }

    // Integrate once per wall-clock slice (safe if map + tooltip both sample this frame).
    const dt = Math.min(0.1, Math.max(0, (nowMs - state.lastIntegrateMs) / 1000));
    state.lastIntegrateMs = nowMs;
    if (dt <= 0) return state.display;

    state.display += state.velocity * dt;

    // Ratio meters (HP bars): never paint outside [0, 1], and don't invent drain/fill
    // past the latest authoritative sample (coast only bridges between samples).
    if (options?.clampUnitInterval) {
      const beforeClamp = state.display;
      if (state.velocity < 0 && state.display < state.target) {
        state.display = state.target;
      } else if (state.velocity > 0 && state.display > state.target) {
        state.display = state.target;
      }
      if (state.display !== beforeClamp) {
        // Caught the latest sample. Drop a burst coast so the next frame cannot
        // keep pushing the bar past the real HP.
        state.velocity = hasNonZeroHint ? hintVelocity : 0;
      }
      state.display = Math.max(0, Math.min(1, state.display));
    }

    // If updates stopped (extinguished / left alone), ease velocity out so we settle.
    const sinceTargetMs = nowMs - state.lastTargetMs;
    if (sinceTargetMs > expectedInterval * 1000 * 2.25) {
      state.velocity *= Math.exp(-3 * dt);
      // Ease remaining error toward last known target once coasting dies
      if (Math.abs(state.velocity) < 1e-4) {
        state.display += (state.target - state.display) * (1 - Math.exp(-6 * dt));
        state.velocity = 0;
      }
    }

    return state.display;
  }

  /**
   * Get flashing color between two colors based on animation time
   * @param {string} color1 - First color (hex format)
   * @param {string} color2 - Second color (hex format)
   * @param {number} speed - Flash speed (cycles per second)
   * @returns {string} Current flashing color (hex format)
   */
  getFlashingColor(color1, color2, speed = 2.0) {
    // Use sine wave for smooth flashing (oscillates between 0 and 1)
    const t = Math.sin(this.flashAnimationTime * speed * Math.PI * 2) * 0.5 + 0.5;
    
    // Convert hex colors to RGB
    const hex1 = color1.replace('#', '');
    const hex2 = color2.replace('#', '');
    const r1 = parseInt(hex1.substring(0, 2), 16);
    const g1 = parseInt(hex1.substring(2, 4), 16);
    const b1 = parseInt(hex1.substring(4, 6), 16);
    const r2 = parseInt(hex2.substring(0, 2), 16);
    const g2 = parseInt(hex2.substring(2, 4), 16);
    const b2 = parseInt(hex2.substring(4, 6), 16);
    
    // Interpolate between colors
    const r = Math.round(r1 + (r2 - r1) * t);
    const g = Math.round(g1 + (g2 - g1) * t);
    const b = Math.round(b1 + (b2 - b1) * t);
    
    // Convert back to hex
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  }

  /**
   * Brighten a hex color
   * @param {string} hexColor - Hex color string (e.g., '#2f3d42')
   * @param {number} factor - Brightness factor (1.0 = no change, >1.0 = brighter)
   * @returns {string} Brightened hex color
   */
  brightenColor(color, factor) {
    // Handle HSL format
    if (color.startsWith('hsl(')) {
      const hslMatch = color.match(/hsl\((\d+),\s*(\d+)%,\s*(\d+)%\)/);
      if (hslMatch) {
        const h = parseInt(hslMatch[1]);
        const s = parseInt(hslMatch[2]);
        let l = parseInt(hslMatch[3]);
        // Brighten by adjusting lightness
        l = Math.min(100, Math.round(l * factor));
        return `hsl(${h}, ${s}%, ${l}%)`;
      }
      // Fallback if regex doesn't match
      return color;
    }
    
    // Handle hex format - convert to HSL, brighten, then return HSL
    const hex = color.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16) / 255;
    const g = parseInt(hex.substring(2, 4), 16) / 255;
    const b = parseInt(hex.substring(4, 6), 16) / 255;
    
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    let l = (max + min) / 2;
    
    if (max === min) {
      h = s = 0; // achromatic
    } else {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
        case g: h = ((b - r) / d + 2) / 6; break;
        case b: h = ((r - g) / d + 4) / 6; break;
        default: h = 0;
      }
    }
    
    // Brighten by adjusting lightness
    l = Math.min(1, l * factor);
    
    // Convert back to HSL format
    h = Math.round(h * 360);
    s = Math.round(s * 100);
    l = Math.round(l * 100);
    return `hsl(${h}, ${s}%, ${l}%)`;
  }

  /**
   * Main render method - called every frame
   * @param {number} deltaTime - Time elapsed since last frame
   */
  render(deltaTime = 0.016) { // Default to ~60fps
    this.deltaTime = deltaTime;
    // Refresh once per frame: viewport bounds, hot constants used by per-hex draws.
    // Without this the per-call recompute showed up disproportionately at late waves
    // where isHexInViewport is hit hundreds of times per frame.
    this._refreshViewportBounds();
    // Frame id for caches that should rebuild at most once per render() (smoulder sources, etc.).
    this._fxFrameId = (this._fxFrameId || 0) + 1;
    
    // Update flash animation time
    this.flashAnimationTime += deltaTime;
    if (this.flashAnimationTime > 1000) {
      // Reset periodically to prevent overflow
      this.flashAnimationTime = this.flashAnimationTime % 1000;
    }
    
    // Update turret rotation time for rain/pulsing towers (slow continuous rotation)
    this.turretRotationTime += deltaTime;
    // Keep it within reasonable bounds to prevent overflow (reset every ~1000 seconds)
    if (this.turretRotationTime > 1000) {
      this.turretRotationTime = this.turretRotationTime % 1000;
    }
    
    // Update boss pulse animation time (slow pulsing)
    this.bossPulseTime += deltaTime;
    // Keep it within reasonable bounds to prevent overflow
    if (this.bossPulseTime > 1000) {
      this.bossPulseTime = this.bossPulseTime % 1000;
    }
    
    // Update all water particles once per frame (tower spray + explosion/bonus groups).
    // Draw is only in drawAllWaterParticles(). updateWaterParticles is allowed to delete
    // its own entry from the Map when empty; per JS spec, deleting the current entry
    // during Map iteration is safe (already-visited).
    const gs = this.gameState;
    // Upgrade/sellback/etc. only — not dungeon flood/reward (geyser spray must keep animating).
    const selectionOverlay =
      gs?.isUpgradeSelectionMode ||
      gs?.isTowerSellbackMode ||
      gs?.isRepairSelectionMode ||
      gs?.isPartsRecycleMode;

    const preWavePlacementIdle = isPreWavePlacementIdle(gs);

    // Map-selection modes pause combat and hide FX draws — skip particle simulation too.
    // Pre-wave placement idle: skip ambient combat particle sim (fires on map are static).
    // Dungeon flood geysers always advance (even under an overlay) so burst spray stays alive.
    if (!selectionOverlay && !preWavePlacementIdle) {
      let liveWaterParticles = 0;
      this._jetStreamLiveAccum = 0;
      for (const towerId of this.waterParticles.keys()) {
        liveWaterParticles += this.updateWaterParticles(towerId, deltaTime);
      }
      // Cache total live count for the global spawn budget (_particleBudgetScale).
      // Jet/spread droplets are also scored alone so rain and blasts cannot thin
      // the continuous beams that were on screen during placement.
      this._liveWaterParticleCount = liveWaterParticles;
      this._liveJetStreamParticleCount = this._jetStreamLiveAccum || 0;
      
      // Update all fire particles
      this.updateAllFireParticles(deltaTime);

      // Continuous vortex ember / spark FX
      this.updateVortexEmbers(deltaTime);
      // Light sparks on ordinary burning hexes (full fire visuals only)
      this.updateFireHexSparks(deltaTime);
      // Smoulder sparks on burning vaults + dungeon entrances
      this.updateSmoulderSparks(deltaTime);
      // Volatile vent jets / flame tongues on fire spawners
      this.updateSpawnerEmbers(deltaTime);
      // Soft bubbles rising from water buckets / tanks / vats
      this.updateWaterTankBubbles(deltaTime);
      // Soft mist / shear spray on jet & spread streams (full visuals only)
      this.updateJetMist(deltaTime);
      // Rain tower drops: fall, ripple, splash
      this.updateRainDrops(deltaTime);
      // Pulsing tower radial blasts (dedicated FX; consumes pendingPulseBurst)
      this.updatePulseBursts(deltaTime);
      // Bomber / sentinel / perimeter / charge impact sheets (dedicated FX)
      this.updateBomberBlasts(deltaTime);
    }
    this.updateDungeonFloodGeysers(deltaTime);
    this.impactFx.update(deltaTime);
    this.impactFx.setDanger(this._sampleGroveDanger(), deltaTime);

    // Note: Hex flash effects are now drawn in gameLoop.js for proper z-index
  }

  /**
   * Clear lingering combat particles/beams when entering between-wave placement.
   * Cosmetic only — no gameplay state change.
   */
  clearTransientCombatVisuals() {
    this.waterParticles.clear();
    this.fireParticles.clear();
    this.jetMist.length = 0;
    this.rainDrops.length = 0;
    this.pulseBurstFlashes.length = 0;
    this.pulseBurstShells.length = 0;
    this.pulseMists.length = 0;
    purgeMapHoloBlitCache();
  }


  /**
   * Setup canvas size and offset for centered rendering
   */
  /**
   * Setup DOM container for boss ability text (overlay on canvas)
   */
  setupBossTextContainer() {
    // Check if container already exists
    let container = document.getElementById('bossAbilityTextContainer');
    if (container) {
      this.bossTextContainer = container;
      return;
    }
    
    // Create container div for boss ability text immediately
    container = document.createElement('div');
    container.id = 'bossAbilityTextContainer';
    
    // Find canvas container and append
    const canvasContainer = this.canvas.parentElement;
    if (!canvasContainer) {
      console.error('Could not find canvas container for boss text');
      return;
    }
    
    // IMPORTANT: Assign container immediately so it's available even before it's positioned
    this.bossTextContainer = container;
    
    // Canvas container should already be position: relative (from CSS)
    // Make sure it's positioned relative if not already
    if (window.getComputedStyle(canvasContainer).position === 'static') {
      canvasContainer.style.position = 'relative';
    }
    
    // Position container to match canvas position exactly
    const updatePosition = () => {
      const canvasRect = this.canvas.getBoundingClientRect();
      const containerRect = canvasContainer.getBoundingClientRect();
      
      container.style.cssText = `
        position: absolute;
        pointer-events: none;
        overflow: visible;
        z-index: 100000;
        top: ${canvasRect.top - containerRect.top}px;
        left: ${canvasRect.left - containerRect.left}px;
        width: ${canvasRect.width}px;
        height: ${canvasRect.height}px;
      `;
    };
    
    // Try to set up immediately first
    try {
      updatePosition();
      canvasContainer.appendChild(container);
    } catch (e) {
      console.warn('Could not set up container immediately, will retry:', e);
    }
    
    // Also update on next frame to ensure correct positioning
    requestAnimationFrame(() => {
      if (container.parentNode === null) {
        updatePosition();
        canvasContainer.appendChild(container);
      } else {
        updatePosition(); // Just update position if already appended
      }
      
      // Update position on resize
      const resizeHandler = () => updatePosition();
      if (!this._bossTextResizeHandler) {
        window.addEventListener('resize', resizeHandler);
        this._bossTextResizeHandler = resizeHandler;
      }
    });
  }

  setupCanvas() {
    // Make canvas fill the available space (full viewport with padding)
    // Use DPR-aware sizing so the canvas is crisp on Retina/high-DPI displays.
    const cssWidth = window.innerWidth; // 0px padding - canvas fills full viewport
    const cssHeight = window.innerHeight; // 0px padding - canvas fills full viewport
    const dpr = window.devicePixelRatio || 1;
    
    // Store CSS-pixel dimensions for use throughout rendering math
    this.canvasCssWidth = cssWidth;
    this.canvasCssHeight = cssHeight;
    this.dpr = dpr;
    
    // Ensure the element is sized in CSS pixels, while the backing buffer is scaled by DPR
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;
    this.canvas.width = Math.floor(cssWidth * dpr);
    this.canvas.height = Math.floor(cssHeight * dpr);
    
    // Reset transform and draw in CSS-pixel coordinate space
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    
    // Match inventory/shop crispness (avoid filtering blur on sprites)
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.imageSmoothingQuality = 'low';
    
    // Calculate hex radius to fill most of the canvas (use 98% of available space)
    const mapSize = CONFIG.MAP_SIZE;
    const availableWidth = cssWidth * 0.98; // Use 98% of canvas width
    const availableHeight = cssHeight * 0.98; // Use 98% of canvas height
    
    // Calculate radius based on hex grid dimensions
    const hexWidth = Math.sqrt(3) * 2; // Width of a hex in radius units
    const hexHeight = 1.5 * 2; // Height of a hex in radius units
    
    const radiusFromWidth = availableWidth / (mapSize * hexWidth);
    const radiusFromHeight = availableHeight / (mapSize * hexHeight);
    
    // Use the smaller radius to ensure the map fits
    this.dynamicHexRadius = Math.min(radiusFromWidth, radiusFromHeight);
    
    // Only override CONFIG.HEX_RADIUS if it's not manually set to a larger value
    if (CONFIG.HEX_RADIUS < this.dynamicHexRadius) {
      CONFIG.HEX_RADIUS = this.dynamicHexRadius;
    }
    
    // Center the grid
    this.offsetX = cssWidth / 2;
    this.offsetY = cssHeight / 2;

    prepareTempPowerUpBorderGlow(this);
  }

  /**
   * Clear the canvas
   */
  clear() {
    // Fill in CSS-pixel coordinate space (context is scaled by DPR)
    const w = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const h = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    
    // Update background image based on current wave group
    this.updateBackgroundImage();
    
    // Draw background image if loaded, otherwise use solid color
    if (this.currentBackgroundImage && this.currentBackgroundImage.complete && this.currentBackgroundImage.naturalWidth > 0) {
      const src = this.currentBackgroundImage.src || '';
      const cacheValid = this.backgroundCache &&
        this.backgroundCache.src === src &&
        this.backgroundCache.width === w &&
        this.backgroundCache.height === h;
      if (!cacheValid) {
        const bgCanvas = document.createElement('canvas');
        bgCanvas.width = Math.max(1, Math.round(w));
        bgCanvas.height = Math.max(1, Math.round(h));
        const bgCtx = bgCanvas.getContext('2d');
        if (bgCtx) {
          bgCtx.drawImage(this.currentBackgroundImage, 0, 0, w, h);
          this.backgroundCache = { canvas: bgCanvas, src, width: w, height: h };
        }
      }
      if (this.backgroundCache?.canvas) {
        this.ctx.drawImage(this.backgroundCache.canvas, 0, 0, w, h);
      } else {
        this.ctx.drawImage(this.currentBackgroundImage, 0, 0, w, h);
      }
    } else {
      // Fallback to solid color if image not loaded
    // Different background color during placement phase
    const bgColor = this.gameState?.wave?.isPlacementPhase ? 
      '#141a20' : // Darkened placement phase background (reduced blue saturation and luminance)
      CONFIG.COLOR_BACKGROUND; // Normal background during waves
    
    this.ctx.fillStyle = bgColor;
    this.ctx.fillRect(0, 0, w, h);
    }
  }
  
  /**
   * Parse CSS color (hex / hsl) into RGB 0–255 components.
   * @param {string} color
   * @returns {{ r: number, g: number, b: number }|null}
   */
  _parseColorToRgb(color) {
    if (!color || typeof color !== 'string') return null;

    if (color.startsWith('hsl(')) {
      const m = color.match(/hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)/i);
      if (!m) return null;
      const h = ((Number(m[1]) % 360) + 360) % 360;
      const s = Math.max(0, Math.min(100, Number(m[2]))) / 100;
      const l = Math.max(0, Math.min(100, Number(m[3]))) / 100;
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      const m0 = l - c / 2;
      let r1 = 0;
      let g1 = 0;
      let b1 = 0;
      if (h < 60) { r1 = c; g1 = x; }
      else if (h < 120) { r1 = x; g1 = c; }
      else if (h < 180) { g1 = c; b1 = x; }
      else if (h < 240) { g1 = x; b1 = c; }
      else if (h < 300) { r1 = x; b1 = c; }
      else { r1 = c; b1 = x; }
      return {
        r: Math.round((r1 + m0) * 255),
        g: Math.round((g1 + m0) * 255),
        b: Math.round((b1 + m0) * 255),
      };
    }

    const hex = color.startsWith('#') ? color.slice(1) : color;
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
      };
    }
    return null;
  }

  /**
   * Quantize RGB for map-FX sprite cache keys (limits unique offscreen canvases).
   * @param {number} r
   * @param {number} g
   * @param {number} b
   * @returns {string}
   */
  _mapFxColorKey(r, g, b) {
    const q = (v) => Math.max(0, Math.min(255, Math.round(Number(v) / 32) * 32));
    return `${q(r)},${q(g)},${q(b)}`;
  }

  /**
   * Soft horizontal energy streak sprite (pre-baked gradient ellipse).
   * Hot path uses drawImage + scale instead of createLinearGradient per particle.
   * @param {number} r
   * @param {number} g
   * @param {number} b
   * @returns {{ canvas: HTMLCanvasElement, halfW: number, halfH: number, w: number, h: number }}
   */
  _getMapFxStreakSprite(r, g, b) {
    const key = this._mapFxColorKey(r, g, b);
    let entry = this._mapFxStreakSpriteCache.get(key);
    if (entry) return entry;

    const w = 128;
    const h = 24;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    const [qr, qg, qb] = key.split(',').map(Number);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const halfW = w * 0.5;
    const halfH = h * 0.5;
    const grad = octx.createLinearGradient(0, cy, w, cy);
    grad.addColorStop(0, `rgba(${qr},${qg},${qb},0)`);
    grad.addColorStop(0.35, `rgba(${qr},${qg},${qb},0.85)`);
    grad.addColorStop(0.5, 'rgba(255,240,230,1)');
    grad.addColorStop(0.65, `rgba(${qr},${qg},${qb},0.85)`);
    grad.addColorStop(1, `rgba(${qr},${qg},${qb},0)`);
    octx.fillStyle = grad;
    octx.beginPath();
    octx.ellipse(cx, cy, halfW, halfH, 0, 0, Math.PI * 2);
    octx.fill();

    entry = { canvas: off, halfW, halfH, w, h };
    _evictOldestSprite(this._mapFxStreakSpriteCache, this._mapFxSpriteCacheMax);
    this._mapFxStreakSpriteCache.set(key, entry);
    return entry;
  }

  /**
   * Soft radial spark/glow sprite (pre-baked). Avoids createRadialGradient per spark/frame.
   * @param {number} r
   * @param {number} g
   * @param {number} b
   * @returns {{ canvas: HTMLCanvasElement, half: number, size: number }}
   */
  _getMapFxSparkSprite(r, g, b) {
    const key = this._mapFxColorKey(r, g, b);
    let entry = this._mapFxSparkSpriteCache.get(key);
    if (entry) return entry;

    const size = 48;
    const half = size * 0.5;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    const [qr, qg, qb] = key.split(',').map(Number);
    const glow = octx.createRadialGradient(half, half, 0, half, half, half);
    glow.addColorStop(0, `rgba(${qr},${qg},${qb},1)`);
    glow.addColorStop(0.35, `rgba(${qr},${qg},${qb},0.55)`);
    glow.addColorStop(0.7, `rgba(${qr},${qg},${qb},0.15)`);
    glow.addColorStop(1, `rgba(${qr},${qg},${qb},0)`);
    octx.fillStyle = glow;
    octx.beginPath();
    octx.arc(half, half, half, 0, Math.PI * 2);
    octx.fill();
    // Hot core baked in
    octx.fillStyle = 'rgba(255,250,255,0.95)';
    octx.beginPath();
    octx.arc(half, half, half * 0.18, 0, Math.PI * 2);
    octx.fill();

    entry = { canvas: off, half, size };
    _evictOldestSprite(this._mapFxSparkSpriteCache, this._mapFxSpriteCacheMax);
    this._mapFxSparkSpriteCache.set(key, entry);
    return entry;
  }

  /**
   * Soft multi-stop radial glow (pre-baked). Used by vortex wisps/embers, smoulder glows,
   * and jet mist so the hot path never calls createRadialGradient per particle.
   * @param {number} coreR
   * @param {number} coreG
   * @param {number} coreB
   * @param {number} midR
   * @param {number} midG
   * @param {number} midB
   * @param {number} tipR
   * @param {number} tipG
   * @param {number} tipB
   * @param {'flame'|'soft'|'mist'} [variant='soft']
   * @returns {{ canvas: HTMLCanvasElement, half: number, size: number, refRadius: number }}
   */
  _getFxGlowSprite(coreR, coreG, coreB, midR, midG, midB, tipR, tipG, tipB, variant = 'soft') {
    const q = _fxGlowQuantStep;
    // Numeric key: 9 channels × 17 steps + variant fits exactly in a double, and avoids
    // building a template string for every ember/mist particle every frame.
    let key = variant === 'flame' ? 1 : variant === 'mist' ? 2 : 0;
    key = key * 17 + q(coreR); key = key * 17 + q(coreG); key = key * 17 + q(coreB);
    key = key * 17 + q(midR); key = key * 17 + q(midG); key = key * 17 + q(midB);
    key = key * 17 + q(tipR); key = key * 17 + q(tipG); key = key * 17 + q(tipB);
    let entry = this._fxGlowSpriteCache.get(key);
    if (entry) return entry;

    const size = 64;
    const half = size * 0.5;
    const refRadius = half;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    const v = (c) => Math.min(255, q(c) * 16);
    const cr = v(coreR); const cg = v(coreG); const cb = v(coreB);
    const mr = v(midR); const mg = v(midG); const mb = v(midB);
    const tr = v(tipR); const tg = v(tipG); const tb = v(tipB);

    // Bake at alpha=1; callers modulate with globalAlpha for life fade.
    if (variant === 'flame') {
      const grad = octx.createRadialGradient(half, half + refRadius * 0.35, 0, half, half, refRadius);
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},1)`);
      grad.addColorStop(0.45, `rgba(${mr},${mg},${mb},0.7)`);
      grad.addColorStop(0.8, `rgba(${tr},${tg},${tb},0.32)`);
      grad.addColorStop(1, `rgba(${tr},${tg},${tb},0)`);
      octx.fillStyle = grad;
      octx.beginPath();
      octx.ellipse(half, half, refRadius * 0.5, refRadius, 0, 0, Math.PI * 2);
      octx.fill();
    } else if (variant === 'mist') {
      const grad = octx.createRadialGradient(half, half, 0, half, half, refRadius);
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},1)`);
      grad.addColorStop(0.45, `rgba(${mr},${mg},${mb},0.45)`);
      grad.addColorStop(1, `rgba(${mr},${mg},${mb},0)`);
      octx.fillStyle = grad;
      octx.beginPath();
      octx.ellipse(half, half, refRadius * 0.55, refRadius * 0.85, 0, 0, Math.PI * 2);
      octx.fill();
    } else {
      // soft ember / smoulder glow
      const grad = octx.createRadialGradient(half, half, 0, half, half, refRadius);
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},1)`);
      grad.addColorStop(0.5, `rgba(${mr},${mg},${mb},0.52)`);
      grad.addColorStop(1, `rgba(${mr},${mg},${mb},0)`);
      octx.fillStyle = grad;
      octx.beginPath();
      octx.arc(half, half, refRadius, 0, Math.PI * 2);
      octx.fill();
    }

    entry = { canvas: off, half, size, refRadius };
    _evictOldestSprite(this._fxGlowSpriteCache, this._fxGlowSpriteCacheMax);
    this._fxGlowSpriteCache.set(key, entry);
    return entry;
  }

  /**
   * Fire/smoke explosion particle sprite (body + glow baked). Matches prior two-arc look.
   * @param {number} r
   * @param {number} g
   * @param {number} b
   * @param {boolean} isSmoke
   * @returns {{ canvas: HTMLCanvasElement, refRadius: number, size: number }}
   */
  _getFireParticleSprite(r, g, b, isSmoke) {
    const qr = this._quantizeColorChannel(r, 16);
    const qg = this._quantizeColorChannel(g, 16);
    const qb = this._quantizeColorChannel(b, 16);
    const key = `${isSmoke ? 's' : 'f'}:${qr},${qg},${qb}`;
    let entry = this._fireParticleSpriteCache.get(key);
    if (entry) return entry;

    const REF_RADIUS = 12;
    const glowMult = isSmoke ? 1.8 : 2.0;
    const GLOW_RADIUS = REF_RADIUS * glowMult;
    const MARGIN = 2;
    const size = Math.ceil(GLOW_RADIUS * 2 + MARGIN * 2);
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    const cx = size * 0.5;
    const cy = size * 0.5;

    // Body (alpha 0.9 fire / handled by caller for center) then glow — same order as legacy path.
    octx.fillStyle = `rgba(${qr},${qg},${qb},0.9)`;
    octx.beginPath();
    octx.arc(cx, cy, REF_RADIUS, 0, Math.PI * 2);
    octx.fill();

    const glowA = isSmoke ? 0.2 : 0.4;
    octx.fillStyle = `rgba(${qr},${qg},${qb},${glowA})`;
    octx.beginPath();
    octx.arc(cx, cy, GLOW_RADIUS, 0, Math.PI * 2);
    octx.fill();

    entry = { canvas: off, refRadius: REF_RADIUS, size };
    _evictOldestSprite(this._fireParticleSpriteCache, this._fxSpriteCacheMax);
    this._fireParticleSpriteCache.set(key, entry);
    return entry;
  }

  /**
   * Soft hot-core glow for organic fire fills (pre-baked per fire color).
   * @param {string} color
   * @returns {{ canvas: HTMLCanvasElement, half: number, size: number }}
   */
  _getFireHotCoreSprite(color) {
    let entry = this._fireHotCoreSpriteCache.get(color);
    if (entry) return entry;

    const rgb = this._fireSparkPaletteFromColor(color);
    const size = 96;
    const half = size * 0.5;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    const cx = half;
    const cy = half;
    const glowR = half;
    const grad = octx.createRadialGradient(cx, cy - half * 0.04, 0, cx, cy, glowR);
    grad.addColorStop(0, 'rgba(255, 255, 248, 1)');
    grad.addColorStop(0.18, 'rgba(255, 245, 210, 0.67)');
    grad.addColorStop(
      0.42,
      `rgba(${Math.min(255, rgb.r + 40)},${Math.min(255, rgb.g + 30)},${Math.min(255, rgb.b + 10)},0.39)`
    );
    grad.addColorStop(0.72, `rgba(${rgb.r},${rgb.g},${rgb.b},0.17)`);
    grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
    octx.fillStyle = grad;
    octx.beginPath();
    octx.ellipse(cx, cy, glowR * 0.92, glowR, 0, 0, Math.PI * 2);
    octx.fill();

    entry = { canvas: off, half, size };
    if (this._fireHotCoreSpriteCache.size >= 64) {
      this._fireHotCoreSpriteCache.clear();
    }
    this._fireHotCoreSpriteCache.set(color, entry);
    return entry;
  }

  /**
   * Trigger a full-canvas background FX (behind map hexes / GUI overlays).
   * @param {'vortex_spawn'|'boss_power'} type
   * @param {{ color?: string }} [options]
   */
  triggerMapBackgroundFx(type, options = {}) {
    if (type !== 'vortex_spawn' && type !== 'boss_power') return;

    // Don't let a short vortex flash interrupt an active boss-power aura
    if (
      type === 'vortex_spawn' &&
      this.mapBackgroundFx?.type === 'boss_power' &&
      this.mapBackgroundFx.mode === 'sustained' &&
      this.mapBackgroundFx.phase !== 'fadingOut'
    ) {
      return;
    }

    const isBoss = type === 'boss_power';
    const isVortex = type === 'vortex_spawn';
    const fxCfg = isBoss
      ? (CONFIG.BOSS_POWER_SCREEN_FX || {})
      : (CONFIG.VORTEX?.spawnScreenFx || {});
    const w = (this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1))) || 800;
    const h = (this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1))) || 600;
    const simplified = this.isSimplifiedFireVisualsEnabled();
    let streakCount = Math.max(
      12,
      Math.floor(Number(fxCfg.streakCount) || (isBoss ? 72 : 105))
    );
    if (simplified) streakCount = Math.max(10, Math.floor(streakCount * 0.4));
    const colorStr = isBoss
      ? (fxCfg.color || options.color || '#C010A8')
      : (options.color || CONFIG.COLOR_FIRE_FLAME || '#FF8C00');
    const base =
      this._parseColorToRgb(colorStr) ||
      this._parseColorToRgb(isBoss ? '#C010A8' : '#FF8C00') ||
      { r: 192, g: 16, b: 168 };
    const whiteChance = isBoss
      ? Math.max(0, Math.min(1, Number(fxCfg.whiteStreakChance) || 0.55))
      : Math.max(0, Math.min(1, Number(fxCfg.whiteStreakChance) || 0.4));
    const streaks = [];
    /** @type {object[]} */
    const sparks = [];
    /** @type {object[]} */
    const flourishes = [];
    // Vortex spawn: radial black-hole swirl. Boss power: horizontal Super-Saiyan rush.
    const layout = isVortex ? 'radial' : 'horizontal';
    const maxOrbit = Math.hypot(w, h) * 0.55;

    const pickStreakColor = () => {
      const hot = Math.random();
      if (hot < whiteChance) {
        return {
          r: Math.min(255, Math.round(base.r * 0.2 + 210 + Math.random() * 40)),
          g: Math.min(255, Math.round(base.g * 0.2 + 200 + Math.random() * 45)),
          b: Math.min(255, Math.round(base.b * 0.2 + 190 + Math.random() * 45)),
          a: 0.65 + Math.random() * 0.35,
        };
      }
      if (hot < whiteChance + 0.35) {
        return {
          r: Math.min(255, Math.round(base.r + (255 - base.r) * 0.25 + Math.random() * 20)),
          g: Math.min(255, Math.round(base.g + (255 - base.g) * 0.15 + Math.random() * 20)),
          b: Math.min(255, Math.round(base.b + (255 - base.b) * 0.15 + Math.random() * 20)),
          a: 0.45 + Math.random() * 0.4,
        };
      }
      return {
        r: Math.max(0, Math.round(base.r * (0.35 + Math.random() * 0.25))),
        g: Math.max(0, Math.round(base.g * (0.35 + Math.random() * 0.25))),
        b: Math.max(0, Math.round(base.b * (0.35 + Math.random() * 0.25))),
        a: 0.35 + Math.random() * 0.35,
      };
    };

    for (let i = 0; i < streakCount; i++) {
      const { r, g, b, a } = pickStreakColor();

      if (layout === 'radial') {
        // Orbital streak: swirls around center while slowly spiraling inward (black-hole feel)
        const radius = maxOrbit * (0.08 + Math.random() * 0.92);
        // ~25% fewer/smaller than the original radial streak pass
        const length = (70 + Math.random() * 200) * (0.55 + radius / maxOrbit) * 0.75;
        streaks.push({
          radius,
          angle: Math.random() * Math.PI * 2,
          length,
          thickness: (1.6 + Math.random() * 4.8) * 0.75,
          // rad/sec — denser near the core spins faster
          omega: (1.4 + Math.random() * 3.8) * (0.55 + (1 - radius / maxOrbit) * 1.4),
          dir: Math.random() < 0.55 ? 1 : -1,
          // px/sec inward; wraps at the outer rim so the swirl stays populated
          inwardSpeed: 50 + Math.random() * 140,
          wobble: (Math.random() - 0.5) * 16,
          wobbleSpeed: 2 + Math.random() * 5,
          phase: Math.random() * Math.PI * 2,
          r,
          g,
          b,
          // Brighter / less transparent than the boss-neutral palette pick
          a: Math.min(1, a * 1.35 + 0.12),
        });
      } else {
        // Boss: denser / longer / faster Super-Saiyan rush
        streaks.push({
          y: Math.random() * h,
          x: Math.random() * (w + 400) - 200,
          length: 120 + Math.random() * 420,
          thickness: 1.4 + Math.random() * 4.6,
          speed: 1100 + Math.random() * 2400,
          dir: Math.random() < 0.5 ? 1 : -1,
          wobble: (Math.random() - 0.5) * 28,
          wobbleSpeed: 3 + Math.random() * 7,
          phase: Math.random() * Math.PI * 2,
          shear: 0.12 + Math.random() * 0.08,
          r,
          g,
          b,
          a,
        });
      }
    }

    // Vortex-only: soft concentric ring flourishes + full swirl circles
    if (isVortex) {
      const ringCount = Math.max(8, Math.floor(Number(fxCfg.ringCount) || 16));
      for (let i = 0; i < ringCount; i++) {
        const white = Math.random() < 0.45;
        flourishes.push({
          kind: 'arc',
          radius: maxOrbit * (0.12 + Math.random() * 0.85),
          angle: Math.random() * Math.PI * 2,
          arcSpan: 0.9 + Math.random() * 2.4,
          thickness: 10 + Math.random() * 22,
          omega: 0.55 + Math.random() * 1.8,
          dir: Math.random() < 0.5 ? 1 : -1,
          inwardSpeed: 25 + Math.random() * 80,
          pulseSpeed: 2 + Math.random() * 3.5,
          phase: Math.random() * Math.PI * 2,
          r: white ? 255 : Math.min(255, base.r + 70),
          g: white ? 240 : Math.min(255, Math.round(base.g * 0.65 + 55)),
          b: white ? 255 : Math.min(255, base.b + 50),
          a: 0.38 + Math.random() * 0.35,
        });
      }

      const circleCount = Math.max(6, Math.floor(Number(fxCfg.circleCount) || 10));
      for (let i = 0; i < circleCount; i++) {
        const white = Math.random() < 0.4;
        const t = (i + 0.35 + Math.random() * 0.4) / circleCount;
        flourishes.push({
          kind: 'circle',
          radius: maxOrbit * (0.1 + t * 0.88),
          angle: Math.random() * Math.PI * 2,
          arcSpan: Math.PI * 2,
          thickness: 2.5 + Math.random() * 5.5,
          omega: 0.35 + Math.random() * 1.1,
          dir: i % 2 === 0 ? 1 : -1,
          inwardSpeed: 15 + Math.random() * 45,
          pulseSpeed: 1.5 + Math.random() * 2.5,
          phase: Math.random() * Math.PI * 2,
          r: white ? 255 : Math.min(255, base.r + 50),
          g: white ? 245 : Math.min(255, Math.round(base.g * 0.7 + 45)),
          b: white ? 255 : Math.min(255, base.b + 35),
          a: 0.32 + Math.random() * 0.3,
        });
      }
    }

    // Boss-only: crackling sparks + huge aura flourishes (Super Saiyan energy)
    if (isBoss) {
      let sparkCount = Math.max(0, Math.floor(Number(fxCfg.sparkCount) || 36));
      if (simplified) sparkCount = 0; // wash + streaks are enough in reduced mode
      for (let i = 0; i < sparkCount; i++) {
        const white = Math.random() < 0.55;
        sparks.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 90,
          vy: -(40 + Math.random() * 160),
          size: 1.2 + Math.random() * 3.6,
          lifePhase: Math.random() * Math.PI * 2,
          flickerSpeed: 8 + Math.random() * 14,
          riseWrap: 0.35 + Math.random() * 0.9,
          r: white ? 255 : Math.min(255, base.r + 40),
          g: white ? 245 : Math.min(255, base.g + 30),
          b: white ? 255 : Math.min(255, base.b + 50),
          a: 0.55 + Math.random() * 0.45,
        });
      }

      let flourishCount = Math.max(2, Math.floor(Number(fxCfg.flourishCount) || 8));
      if (simplified) flourishCount = Math.max(2, Math.floor(flourishCount * 0.4));
      for (let i = 0; i < flourishCount; i++) {
        const white = Math.random() < 0.4;
        flourishes.push({
          y: Math.random() * h,
          x: Math.random() * (w + 600) - 300,
          length: 280 + Math.random() * 520,
          thickness: 10 + Math.random() * 22,
          speed: 600 + Math.random() * 1200,
          dir: Math.random() < 0.5 ? 1 : -1,
          wobble: (Math.random() - 0.5) * 50,
          wobbleSpeed: 1.5 + Math.random() * 3.5,
          phase: Math.random() * Math.PI * 2,
          shear: 0.18 + Math.random() * 0.14,
          pulseSpeed: 2 + Math.random() * 3,
          r: white ? 255 : Math.min(255, base.r + 60),
          g: white ? 236 : Math.min(255, Math.round(base.g * 0.7 + 40)),
          b: white ? 255 : Math.min(255, base.b + 40),
          a: 0.22 + Math.random() * 0.28,
        });
      }
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.mapBackgroundFx = {
      type,
      layout,
      mode: isBoss ? 'sustained' : 'timed',
      phase: 'holding',
      startTime: now,
      fadeOutStart: null,
      fadeInMs: Math.max(0, Number(fxCfg.fadeInMs) || 120),
      holdMs: isBoss ? Infinity : Math.max(0, Number(fxCfg.holdMs) || 500),
      fadeOutMs: Math.max(0, Number(fxCfg.fadeOutMs) || (isBoss ? 420 : 380)),
      washAlpha: Math.max(0, Math.min(1, Number(fxCfg.washAlpha) || (isVortex ? 0.48 : 0.25))),
      washRgb: base,
      streaks,
      sparks,
      flourishes,
    };
  }

  /**
   * Begin fade-out for the current map background FX (used for sustained boss aura).
   */
  beginMapBackgroundFxFadeOut() {
    const fx = this.mapBackgroundFx;
    if (!fx || fx.phase === 'fadingOut') return;
    fx.phase = 'fadingOut';
    fx.fadeOutStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  /**
   * Keep boss-power background FX in sync with boss casting portrait enlarge state.
   * Active for entering / active / exiting on main or summoned boss.
   */
  syncBossPowerMapBackgroundFx() {
    const boss = this.gameState?.bossSystem;
    const mainCasting = !!(boss?.castingState && boss.castingState !== 'idle');
    const summonedCasting = !!(
      boss?.summonedBoss?.castingState &&
      boss.summonedBoss.castingState !== 'idle'
    );
    const shouldShow = mainCasting || summonedCasting;
    const fx = this.mapBackgroundFx;
    const bossFxActive =
      fx?.type === 'boss_power' &&
      fx.mode === 'sustained' &&
      fx.phase !== 'fadingOut';

    if (shouldShow) {
      if (!bossFxActive) {
        this.triggerMapBackgroundFx('boss_power');
      }
      return;
    }

    if (bossFxActive) {
      this.beginMapBackgroundFxFadeOut();
    }
  }

  /**
   * Persistent firelight + embers over wave-group background art (call after clear, before map hexes).
   */
  drawMapAmbientFx() {
    if (CONFIG.MAP_AMBIENT_FX_ENABLED === false) return;
    const w = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const h = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.mapAmbientFx.draw(
      this.ctx,
      w,
      h,
      now,
      Number(CONFIG.MAP_AMBIENT_FX_INTENSITY ?? 1),
      Number(CONFIG.MAP_AMBIENT_GLOW_INTENSITY ?? 1.85),
    );
  }

  /**
   * Draw transient FX over wave-group background art only (call after clear, before map hexes).
   */
  drawMapBackgroundFx() {
    const fx = this.mapBackgroundFx;
    if (!fx) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const fadeInMs = fx.fadeInMs;
    const fadeOutMs = fx.fadeOutMs;
    let alpha;

    if (fx.phase === 'fadingOut' && fx.fadeOutStart != null) {
      const fadeElapsed = now - fx.fadeOutStart;
      if (fadeElapsed >= fadeOutMs) {
        this.mapBackgroundFx = null;
        return;
      }
      const t = fadeOutMs > 0 ? fadeElapsed / fadeOutMs : 1;
      alpha = (1 - t) * (1 - t);
    } else if (fx.mode === 'sustained') {
      const elapsed = now - fx.startTime;
      if (elapsed < fadeInMs) {
        const t = fadeInMs > 0 ? elapsed / fadeInMs : 1;
        alpha = 1 - (1 - t) * (1 - t);
      } else {
        alpha = 1;
      }
    } else {
      // Timed vortex-style flash
      const elapsed = now - fx.startTime;
      const holdMs = Number.isFinite(fx.holdMs) ? fx.holdMs : 500;
      const totalMs = fadeInMs + holdMs + fadeOutMs;
      if (elapsed >= totalMs) {
        this.mapBackgroundFx = null;
        return;
      }
      if (elapsed < fadeInMs) {
        const t = fadeInMs > 0 ? elapsed / fadeInMs : 1;
        alpha = 1 - (1 - t) * (1 - t);
      } else if (elapsed < fadeInMs + holdMs) {
        alpha = 1;
      } else {
        const t = fadeOutMs > 0 ? (elapsed - fadeInMs - holdMs) / fadeOutMs : 1;
        alpha = (1 - t) * (1 - t);
      }
    }

    if (alpha <= 0.01) return;

    const w = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const h = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const ctx = this.ctx;
    const tSec = (now - fx.startTime) / 1000;
    const washRgb = fx.washRgb || { r: 192, g: 16, b: 168 };
    const isRadial = fx.layout === 'radial';
    // Radial vortex FX is world-anchored to the map center (grove at 0,0) so it pans
    // with the hex grid when scrolling — not pinned to the fixed background art.
    // Boss horizontal rush stays viewport-centered.
    let cx = w * 0.5;
    let cy = h * 0.5;
    if (isRadial) {
      const origin = axialToPixel(0, 0);
      cx = origin.x + this.offsetX;
      cy = origin.y + this.offsetY;
    }
    const maxOrbit = Math.hypot(w, h) * 0.55;

    ctx.save();

    // Color wash — radial black-hole for vortex; flat wash for boss rush
    const wash = (fx.washAlpha != null ? fx.washAlpha : 0.25) * alpha;
    ctx.globalCompositeOperation = 'source-over';
    const darkR = Math.round(washRgb.r * 0.45);
    const darkG = Math.round(washRgb.g * 0.45);
    const darkB = Math.round(washRgb.b * 0.45);
    if (isRadial) {
      const washGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxOrbit);
      // Darker core + brighter mid wash so the swirl reads more Super-Saiyan
      washGrad.addColorStop(0, `rgba(0,0,0,${Math.min(0.95, wash * 2.6)})`);
      washGrad.addColorStop(0.14, `rgba(${darkR},${darkG},${darkB},${Math.min(0.95, wash * 1.85)})`);
      washGrad.addColorStop(0.36, `rgba(${washRgb.r},${washRgb.g},${washRgb.b},${Math.min(0.95, wash * 1.35)})`);
      washGrad.addColorStop(0.62, `rgba(${Math.min(255, washRgb.r + 40)},${Math.min(255, washRgb.g + 30)},${Math.min(255, washRgb.b + 10)},${wash * 0.85})`);
      washGrad.addColorStop(0.85, `rgba(${washRgb.r},${washRgb.g},${washRgb.b},${wash * 0.4})`);
      washGrad.addColorStop(1, `rgba(${washRgb.r},${washRgb.g},${washRgb.b},0)`);
      ctx.fillStyle = washGrad;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = `rgba(${washRgb.r},${washRgb.g},${washRgb.b},${wash})`;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = `rgba(${darkR},${darkG},${darkB},${wash * 0.45})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.globalCompositeOperation = 'lighter';

    const flourishes = fx.flourishes || [];
    if (isRadial) {
      // Soft accretion-disk arcs + full concentric swirl circles
      for (let i = 0; i < flourishes.length; i++) {
        const f = flourishes[i];
        const orbit = Math.max(
          8,
          ((f.radius - tSec * (f.inwardSpeed || 40)) % maxOrbit + maxOrbit) % maxOrbit
        );
        const startAng = f.angle + tSec * (f.omega || 1) * (f.dir || 1);
        const pulse = 0.7 + 0.3 * Math.sin(tSec * (f.pulseSpeed || 2) + f.phase);
        const flourishAlpha = Math.min(1, f.a * alpha * pulse * 1.15);
        const isCircle = f.kind === 'circle' || (f.arcSpan != null && f.arcSpan >= Math.PI * 1.95);
        const span = isCircle ? Math.PI * 2 : (f.arcSpan || 1);
        const thick = Math.max(isCircle ? 2 : 4, f.thickness * pulse);

        ctx.save();
        ctx.lineCap = 'round';
        ctx.globalAlpha = flourishAlpha;
        ctx.strokeStyle = `rgba(${f.r},${f.g},${f.b},0.95)`;
        ctx.lineWidth = thick;
        ctx.beginPath();
        ctx.arc(cx, cy, orbit, startAng, startAng + span);
        ctx.stroke();
        // Hot white core along the same curve
        ctx.globalAlpha = flourishAlpha * (isCircle ? 0.55 : 0.75);
        ctx.strokeStyle = 'rgba(255,250,255,0.95)';
        ctx.lineWidth = Math.max(1.2, thick * (isCircle ? 0.35 : 0.3));
        ctx.beginPath();
        ctx.arc(cx, cy, orbit, startAng, startAng + span);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Boss: huge soft aura ribbons behind the finer streaks (cached sprites)
      for (let i = 0; i < flourishes.length; i++) {
        const f = flourishes[i];
        if (f.radius != null) continue; // skip any radial-shaped leftovers
        const travel = ((f.x + tSec * f.speed * f.dir) % (w + f.length + 400) + (w + f.length + 400)) % (w + f.length + 400);
        const x = travel - f.length;
        const y = f.y + Math.sin(tSec * f.wobbleSpeed + f.phase) * f.wobble;
        const pulse = 0.7 + 0.3 * Math.sin(tSec * f.pulseSpeed + f.phase);
        const flourishAlpha = f.a * alpha * pulse;
        const sprite = this._getMapFxStreakSprite(f.r, f.g, f.b);
        const thick = f.thickness * pulse;

        ctx.save();
        ctx.translate(x + f.length * 0.5, y);
        ctx.transform(1, 0, f.dir * f.shear, 1, 0, 0);
        ctx.globalAlpha = Math.min(1, flourishAlpha);
        ctx.drawImage(sprite.canvas, -f.length * 0.5, -thick * 0.5, f.length, thick);
        ctx.restore();
      }
    }

    // Energy streaks — radial swirl (vortex) or horizontal rush (boss)
    const streaks = fx.streaks || [];
    for (let i = 0; i < streaks.length; i++) {
      const s = streaks[i];
      const streakAlpha = s.a * alpha;
      const sprite = this._getMapFxStreakSprite(s.r, s.g, s.b);

      if (isRadial && s.radius != null) {
        const orbit = Math.max(
          6,
          ((s.radius - tSec * (s.inwardSpeed || 60)) % maxOrbit + maxOrbit) % maxOrbit
          + Math.sin(tSec * s.wobbleSpeed + s.phase) * (s.wobble || 0)
        );
        const ang = s.angle + tSec * (s.omega || 2) * (s.dir || 1);
        const x = cx + Math.cos(ang) * orbit;
        const y = cy + Math.sin(ang) * orbit;
        const thick = s.thickness;

        ctx.save();
        ctx.translate(x, y);
        // Align streak tangent to the orbit (swirl direction)
        ctx.rotate(ang + Math.PI / 2 * (s.dir || 1));
        ctx.globalAlpha = Math.min(1, streakAlpha);
        ctx.drawImage(sprite.canvas, -s.length * 0.5, -thick * 0.5, s.length, thick);
        ctx.restore();
      } else if (!isRadial) {
        const travel = ((s.x + tSec * s.speed * s.dir) % (w + s.length + 200) + (w + s.length + 200)) % (w + s.length + 200);
        const x = travel - s.length;
        const y = s.y + Math.sin(tSec * s.wobbleSpeed + s.phase) * s.wobble;
        const shear = s.shear != null ? s.shear : 0.08;
        const thick = s.thickness;

        ctx.save();
        ctx.translate(x + s.length * 0.5, y);
        ctx.transform(1, 0, s.dir * shear, 1, 0, 0);
        ctx.globalAlpha = Math.min(1, streakAlpha);
        ctx.drawImage(sprite.canvas, -s.length * 0.5, -thick * 0.5, s.length, thick);
        ctx.restore();
      }
    }

    // Boss-only: rising aura sparks (cached radial sprites; no per-frame gradients)
    const sparks = fx.sparks || [];
    for (let i = 0; i < sparks.length; i++) {
      const p = sparks[i];
      const rise = ((p.y + tSec * Math.abs(p.vy) * p.riseWrap) % (h + 40));
      const x = p.x + Math.sin(tSec * 2.2 + p.lifePhase) * 18 + p.vx * 0.08 * Math.sin(tSec + p.lifePhase);
      const y = h - rise;
      const flicker = 0.45 + 0.55 * Math.abs(Math.sin(tSec * p.flickerSpeed + p.lifePhase));
      const sparkAlpha = p.a * alpha * flicker;
      const size = p.size * (0.75 + flicker * 0.5);
      const drawSize = size * 6.4; // matches old glow radius ~size*3.2 diameter
      const sprite = this._getMapFxSparkSprite(p.r, p.g, p.b);

      ctx.globalAlpha = Math.min(1, sparkAlpha);
      ctx.drawImage(sprite.canvas, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);
    }

    ctx.restore();
  }

  /**
   * Viewport frame while temporary power-ups are active.
   * Active buff colors share the rim; light traces run the edge.
   */
  drawPowerUpBorderGlow() {
    drawTempPowerUpBorderGlow(this);
  }
  
  /**
   * Convert hex color to rgba string with alpha
   * @param {string} hex - Hex color string (e.g., '#4a9a4a')
   * @param {number} alpha - Alpha value (0-1)
   * @returns {string} RGBA color string
   */
  hexToRgba(color, alpha) {
    // Handle HSL format
    if (color.startsWith('hsl(')) {
      return color.replace(')', `, ${alpha})`).replace('hsl(', 'hsla(');
    }
    
    // Handle hex format
    const hex = color.startsWith('#') ? color : `#${color}`;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  
  /**
   * Interpolate between two hex colors
   * @param {string} color1 - First hex color
   * @param {string} color2 - Second hex color
   * @param {number} t - Interpolation factor (0-1)
   * @returns {string} Interpolated hex color
   */
  interpolateColor(color1, color2, t) {
    // Parse hex colors
    const r1 = parseInt(color1.slice(1, 3), 16);
    const g1 = parseInt(color1.slice(3, 5), 16);
    const b1 = parseInt(color1.slice(5, 7), 16);
    
    const r2 = parseInt(color2.slice(1, 3), 16);
    const g2 = parseInt(color2.slice(3, 5), 16);
    const b2 = parseInt(color2.slice(5, 7), 16);
    
    // Interpolate
    const r = Math.round(r1 + (r2 - r1) * t);
    const g = Math.round(g1 + (g2 - g1) * t);
    const b = Math.round(b1 + (b2 - b1) * t);
    
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  }
  
  /**
   * Interpolate between two RGBA colors
   * @param {string} color1 - First RGBA color (e.g., "rgba(150, 220, 255, 1.0)")
   * @param {string} color2 - Second RGBA color (e.g., "rgba(255, 255, 255, 1.0)")
   * @param {number} t - Interpolation factor (0-1)
   * @returns {string} Interpolated RGBA color
   */
  interpolateRGBA(color1, color2, t) {
    // Parse RGBA colors
    const match1 = color1.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    const match2 = color2.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    
    if (!match1 || !match2) return color1; // Fallback if parsing fails
    
    const r1 = parseInt(match1[1]);
    const g1 = parseInt(match1[2]);
    const b1 = parseInt(match1[3]);
    const a1 = match1[4] ? parseFloat(match1[4]) : 1.0;
    
    const r2 = parseInt(match2[1]);
    const g2 = parseInt(match2[2]);
    const b2 = parseInt(match2[3]);
    const a2 = match2[4] ? parseFloat(match2[4]) : 1.0;
    
    // Interpolate
    const r = Math.round(r1 + (r2 - r1) * t);
    const g = Math.round(g1 + (g2 - g1) * t);
    const b = Math.round(b1 + (b2 - b1) * t);
    const a = a1 + (a2 - a1) * t;
    
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  
  /**
   * Check if mouse is over a rotation arrow and update hover state
   * @param {number} q - Tower hex q coordinate
   * @param {number} r - Tower hex r coordinate
   * @param {number} currentDirection - Current tower direction
   * @param {number} mouseX - Mouse X position in screen coordinates
   * @param {number} mouseY - Mouse Y position in screen coordinates
   * @param {Object} hoveredHex - Currently hovered hex coordinates {q, r} or null
   */
  updateArrowHoverState(q, r, currentDirection, mouseX, mouseY, hoveredHex = null) {
    if (!this.gameState?.towerSystem) {
      // Clear all hover states if no tower system
      this.arrowHoverState.clear();
      return;
    }
    
    const tower = this.gameState.towerSystem.getTowerAt(q, r);
    if (!tower || tower.type === CONFIG.TOWER_TYPE_PULSING || tower.type === CONFIG.TOWER_TYPE_RAIN) {
      // Clear all hover states for this tower
      for (let dir = 0; dir < 6; dir++) {
        const key = `${q},${r},${dir}`;
        this.arrowHoverState.delete(key);
        // Also clear animated values
        this.animatedValues.delete(`arrowSize_${key}`);
        this.animatedValues.delete(`arrowColor_${key}`);
      }
      return;
    }
    
    // First, check if hovering over an adjacent hex (hex-based hover detection)
    let hoveredDirection = null;
    if (hoveredHex) {
      const dq = hoveredHex.q - q;
      const dr = hoveredHex.r - r;
      
      // Map hex differences to direction indices (same as getClickedRotationHex)
      // Directions: 0=E, 1=NE, 2=NW, 3=W, 4=SW, 5=SE
      const directionMap = {
        '1,0': 0,   // East
        '1,-1': 1,  // Northeast
        '0,-1': 2,  // Northwest
        '-1,0': 3,  // West
        '-1,1': 4,  // Southwest
        '0,1': 5,   // Southeast
      };
      
      const key = `${dq},${dr}`;
      hoveredDirection = directionMap[key];
    }
    
    // Check each arrow direction
    for (let dir = 0; dir < 6; dir++) {
      const key = `${q},${r},${dir}`;
      let isHovered = false;
      
      // If hovering over the adjacent hex for this direction, activate hover
      if (hoveredDirection !== null && hoveredDirection === dir && dir !== currentDirection) {
        isHovered = true;
      } else if (hoveredDirection === null) {
        // Fallback to precise arrow center detection if not over an adjacent hex
        const { x, y } = axialToPixel(q, r);
        const towerScreenX = x + this.offsetX;
        const towerScreenY = y + this.offsetY;
        const arrowDist = CONFIG.HEX_RADIUS * 1.5;
        const arrowHitRadius = 20; // Hit detection radius for arrows
        
        const angle = getDirectionAngle(dir);
        const arrowX = towerScreenX + Math.cos(angle) * arrowDist;
        const arrowY = towerScreenY + Math.sin(angle) * arrowDist;
        
        // Check if mouse is within hit radius of arrow center
        const dx = mouseX - arrowX;
        const dy = mouseY - arrowY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        isHovered = distance < arrowHitRadius && dir !== currentDirection;
      }
      
      this.arrowHoverState.set(key, isHovered);
    }
  }
  
  /**
   * Trigger a power-up activation animation
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {string} powerUpId - Power-up ID
   */
  triggerPowerUpActivation(q, r, powerUpId) {
    const now = Date.now();
    this.powerUpActivations.push({
      q,
      r,
      powerUpId,
      startTime: now,
      duration: 2000, // 2 seconds
    });
    
    // Background pulse will automatically start when temp power-ups are active (handled in clear())
  }

  /**
   * Spawn water explosion particles when a PLAYER-PLACED item effect triggers (towers, suppression bombs).
   * Full-size cyan burst. Use spawnBonusItemCollectionParticles for non-player-placed items.
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   */
  spawnPowerUpCollectionParticles(q, r) {
    this.impactFx.lootPop(q, r, [150, 230, 255]);
    const explosionId = `powerup_collection_${q}_${r}_${Date.now()}`;
    if (!this.explosionParticles.has(explosionId)) {
      this.explosionParticles.set(explosionId, []);
    }
    
    const { x, y } = axialToPixel(q, r);
    const centerX = x + this.offsetX;
    const centerY = y + this.offsetY;
    const hexRadiusPx = CONFIG.HEX_RADIUS;
    
    const hexKey = `${q},${r}`;
    this.hexFlashes.set(hexKey, {
      startTime: performance.now(),
      duration: 1000,
      color: 'cyan'
    });
    
    const particlesPerHex = 50;
    for (let i = 0; i < particlesPerHex; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = (Math.random() ** 0.5) * hexRadiusPx * 0.7;
      const relativePx = Math.cos(angle) * radius;
      const relativePy = Math.sin(angle) * radius;
      const px = centerX + relativePx;
      const py = centerY + relativePy;
      
      const speed = 160 + Math.random() * 200;
      const vx = Math.cos(angle) * speed * 0.6 + (Math.random() - 0.5) * 50;
      const vy = Math.sin(angle) * speed * 0.6 + (Math.random() - 0.5) * 50;
      
      const cyanColors = [
        'rgba(100, 200, 255, 0.9)',
        'rgba(120, 220, 255, 0.9)',
        'rgba(150, 240, 255, 0.9)',
        'rgba(180, 255, 255, 0.9)',
        'rgba(200, 255, 255, 0.9)',
      ];
      const color = cyanColors[Math.floor(Math.random() * cyanColors.length)];
      
      const p = this.createWaterParticle(px, py, vx, vy, 0.6 + Math.random() * 0.4, color, q, r);
      p.maxDistance = hexRadiusPx * 0.85;
      p.startOffsetX = p.offsetX;
      p.startOffsetY = p.offsetY;
      if (CONFIG.ORGANIC_WATER_STREAMS) {
        this._styleOrganicWaterParticle(p, 'burst', { level: 2, sizeScale: 1.05 });
      } else {
        p.size = 2.8 + Math.random() * 2.4;
        p.sizeMultiplier = 1.3;
      }
      
      if (!this.waterParticles.has(explosionId)) {
        this.waterParticles.set(explosionId, []);
      }
      this.waterParticles.get(explosionId).push(p);
    }
  }

  /**
   * Spawn particles for NON-PLAYER-PLACED items (category 2): mystery boxes, currency, temp power-ups,
   * water tanks, and all drops from mystery boxes. Distinct from player-placed: small soft sparkles,
   * gentle upward float, pale colors, fewer particles.
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   */
  spawnBonusItemCollectionParticles(q, r) {
    this.impactFx.lootPop(q, r);
    const explosionId = `bonus_item_collection_${q}_${r}_${Date.now()}`;
    if (!this.explosionParticles.has(explosionId)) {
      this.explosionParticles.set(explosionId, []);
    }
    
    const { x, y } = axialToPixel(q, r);
    const centerX = x + this.offsetX;
    const centerY = y + this.offsetY;
    const hexRadiusPx = CONFIG.HEX_RADIUS;
    
    // Brief subtle flash for bonus items
    const hexKey = `${q},${r}`;
    this.hexFlashes.set(hexKey, {
      startTime: performance.now(),
      duration: 180,
      color: 'bonusSparkle' // distinct type; renderer can treat as soft/ dim if needed
    });
    
    const particleCount = 18;
    const spawnRadius = hexRadiusPx * 0.28;
    const maxDist = hexRadiusPx * 0.35;
    
    const paleColors = [
      'rgba(200, 228, 255, 0.78)',
      'rgba(220, 238, 255, 0.72)',
      'rgba(255, 248, 235, 0.68)',
      'rgba(235, 248, 255, 0.75)',
    ];
    
    for (let i = 0; i < particleCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rnd = Math.random() ** 0.8;
      const radius = rnd * spawnRadius;
      const px = centerX + Math.cos(angle) * radius;
      const py = centerY + Math.sin(angle) * radius;
      
      // Gentle upward float with slight horizontal drift
      const vy = -28 - Math.random() * 22;
      const vx = (Math.random() - 0.5) * 18;
      
      const color = paleColors[Math.floor(Math.random() * paleColors.length)];
      const p = this.createWaterParticle(px, py, vx, vy, 0.22 + Math.random() * 0.18, color, q, r);
      p.maxDistance = maxDist;
      p.startOffsetX = p.offsetX;
      p.startOffsetY = p.offsetY;
      if (CONFIG.ORGANIC_WATER_STREAMS) {
        this._styleOrganicWaterParticle(p, 'sparkle', { sizeScale: 1.05 });
      } else {
        p.size = 1.0 + Math.random() * 1.0;
        p.sizeMultiplier = 0.9;
      }
      p.gravity = 0.08;
      p.friction = 0.96;
      
      if (!this.waterParticles.has(explosionId)) {
        this.waterParticles.set(explosionId, []);
      }
      this.waterParticles.get(explosionId).push(p);
    }
  }

  /**
   * Upward geyser of flood-water when a dungeon entrance bursts.
   * Hex-relative so the column follows the camera pan.
   * @param {number} q
   * @param {number} r
   */
  spawnDungeonFloodGeyser(q, r, options = {}) {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS) return;

    let shardSprite = null;
    const img = options.sprite ? this.getItemSprite(options.sprite) : null;
    if (img?.complete && img.naturalWidth > 0) {
      const w = CONFIG.HEX_RADIUS * 1.2555 * (CONFIG.MAP_DUNGEON_SPRITE_SCALE ?? 1);
      shardSprite = { img, w, h: (img.naturalHeight / img.naturalWidth) * w };
    }
    this.impactFx.dungeonBurst(q, r, shardSprite);

    const hexKey = `${q},${r}`;
    this.hexFlashes.set(hexKey, {
      startTime: performance.now(),
      duration: 1100,
      color: 'cyan',
    });

    const particleId = `dungeon_geyser_${q}_${r}_${Date.now()}`;
    if (!this.waterParticles.has(particleId)) {
      this.waterParticles.set(particleId, []);
    }

    const geyser = {
      hexQ: q,
      hexR: r,
      age: 0,
      duration: 1.7,
      emitUntil: 0.9,
      particleId,
      emitAcc: 0,
      mists: [],
      sparkles: [],
    };
    this.dungeonGeysers.push(geyser);
    this._emitDungeonGeyserBurst(geyser, true);
    this._emitDungeonGeyserMists(geyser, true);
    this._emitDungeonGeyserSparkles(geyser, true);
  }

  _emitDungeonGeyserBurst(geyser, initial) {
    if (!geyser || CONFIG.DISABLE_ALL_WATER_EFFECTS || !CONFIG.USE_WATER_PARTICLES) return;
    const { x, y } = axialToPixel(geyser.hexQ, geyser.hexR);
    const centerX = x + this.offsetX;
    const centerY = y + this.offsetY;
    const hexR = CONFIG.HEX_RADIUS;
    const simplified = this.isSimplifiedWaterVisualsEnabled();
    const list = this.waterParticles.get(geyser.particleId);
    if (!list) return;

    const fx = this.dungeonGeyserFxScale;
    const count = initial
      ? (simplified ? Math.round(32 * fx) : Math.round(58 * fx))
      : (simplified ? Math.round(3 * fx) : Math.round(5 * fx));
    const colors = [
      'rgba(255, 255, 255, 0.96)',
      'rgba(150, 255, 210, 0.95)',
      'rgba(20, 130, 150, 0.94)',
      'rgba(255, 230, 170, 0.95)',
      'rgba(70, 110, 210, 0.94)',
      'rgba(200, 250, 255, 0.94)',
    ];

    for (let i = 0; i < count; i++) {
      const crown = initial ? i < count * 0.38 : Math.random() < 0.28;
      const foam = !crown && Math.random() < 0.18;
      const angle = (Math.random() - 0.5) * (crown ? 1.55 : foam ? 2.2 : 0.48);
      const speed = foam
        ? (4 + Math.random() * 4) * fx
        : crown
          ? (8 + Math.random() * 7) * fx
          : (10 + Math.random() * 6) * fx;
      const spawnX = centerX + (Math.random() - 0.5) * hexR * 0.42 * fx;
      const spawnY = centerY + hexR * 0.1 + (Math.random() - 0.5) * 5 * fx;
      const roll = Math.random();
      let geyserTint;
      if (foam) geyserTint = roll < 0.55 ? 0 : 3;
      else if (crown) geyserTint = roll < 0.35 ? 0 : roll < 0.6 ? 1 : roll < 0.8 ? 3 : 5;
      else geyserTint = roll < 0.22 ? 2 : roll < 0.44 ? 1 : roll < 0.64 ? 4 : roll < 0.82 ? 5 : 3;
      const p = this.createWaterParticle(
        spawnX,
        spawnY,
        Math.sin(angle) * speed,
        -Math.cos(angle * 0.35) * speed,
        foam ? 0.55 + Math.random() * 0.45 : 0.75 + Math.random() * 0.85,
        colors[geyserTint],
        geyser.hexQ,
        geyser.hexR
      );
      p.gravity = foam ? 0.18 + Math.random() * 0.1 : 0.24 + Math.random() * 0.12;
      p.friction = 0.986;
      p.startOffsetX = p.offsetX;
      p.startOffsetY = p.offsetY;
      if (CONFIG.ORGANIC_WATER_STREAMS) {
        this._styleOrganicWaterParticle(p, foam ? 'sparkle' : 'burst', {
          level: 3,
          sizeScale: (crown ? 1.75 : foam ? 1.3 : 1.5) * fx,
          alphaScale: 1.5,
        });
      } else {
        p.size = ((crown ? 4.2 : 2.8) + Math.random() * 3.0) * fx;
        p.sizeMultiplier = 1.5 * fx;
      }
      p.isDungeonGeyser = true;
      p.geyserTint = geyserTint;
      list.push(p);
    }
  }

  _emitDungeonGeyserMists(geyser, initial) {
    if (!geyser || CONFIG.DISABLE_ALL_WATER_EFFECTS) return;
    const simplified = this.isSimplifiedWaterVisualsEnabled();
    const fx = this.dungeonGeyserFxScale;
    const count = initial ? (simplified ? Math.round(10 * fx) : Math.round(18 * fx)) : (simplified ? Math.max(1, Math.round(1 * fx)) : Math.round(2 * fx));
    const hexR = CONFIG.HEX_RADIUS;
    for (let i = 0; i < count; i++) {
      const up = initial ? i < count * 0.55 : Math.random() < 0.7;
      const ink = Math.random() < 0.28;
      const roll = Math.random();
      const angle = (Math.random() - 0.5) * (up ? 0.7 : 1.8);
      const speed = up ? hexR * (3.2 + Math.random() * 2.4) * fx : hexR * (1.4 + Math.random() * 1.6) * fx;
      const life = up ? 0.9 + Math.random() * 0.55 : 0.55 + Math.random() * 0.4;
      geyser.mists.push({
        ox: (Math.random() - 0.5) * hexR * 0.35 * fx,
        oy: hexR * 0.08,
        vx: Math.sin(angle) * speed,
        vy: -Math.cos(angle * 0.25) * speed,
        life,
        maxLife: life,
        size: ((up ? 14 : 10) + Math.random() * 16) * fx,
        stretch: 1.15 + Math.random() * 0.55,
        rotation: (Math.random() - 0.5) * 0.7,
        alphaScale: ink ? 0.72 + Math.random() * 0.18 : 0.55 + Math.random() * 0.3,
        gravity: up ? 260 : 180,
        friction: 0.975,
        ink,
        tint: ink ? -1 : (roll < 0.3 ? 0 : roll < 0.55 ? 1 : roll < 0.75 ? 2 : 3),
      });
    }
  }

  _emitDungeonGeyserSparkles(geyser, initial) {
    if (!geyser || CONFIG.DISABLE_ALL_WATER_EFFECTS) return;
    const simplified = this.isSimplifiedWaterVisualsEnabled();
    const fx = this.dungeonGeyserFxScale;
    const count = initial ? (simplified ? Math.round(8 * fx) : Math.round(16 * fx)) : (simplified ? Math.max(1, Math.round(1 * fx)) : Math.round(3 * fx));
    const hexR = CONFIG.HEX_RADIUS;
    for (let i = 0; i < count; i++) {
      const angle = (Math.random() - 0.5) * 1.4;
      const speed = hexR * (2.4 + Math.random() * 4.2) * fx;
      const life = 0.4 + Math.random() * 0.55;
      geyser.sparkles.push({
        ox: (Math.random() - 0.5) * hexR * 0.3 * fx,
        oy: hexR * 0.05,
        vx: Math.sin(angle) * speed,
        vy: -Math.abs(Math.cos(angle * 0.3)) * speed,
        life,
        maxLife: life,
        size: (1.6 + Math.random() * 2.8) * fx,
        gravity: 140 + Math.random() * 80,
        friction: 0.978,
        tint: Math.random() < 0.45 ? 0 : Math.random() < 0.5 ? 1 : 2,
      });
    }
  }

  updateDungeonFloodGeysers(deltaTime) {
    if (this.dungeonGeysers.length === 0) return;
    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    for (let i = this.dungeonGeysers.length - 1; i >= 0; i--) {
      const g = this.dungeonGeysers[i];
      g.age += dt;
      if (g.age < g.emitUntil) {
        g.emitAcc += dt;
        while (g.emitAcc >= 0.03) {
          g.emitAcc -= 0.03;
          this._emitDungeonGeyserBurst(g, false);
          this._emitDungeonGeyserMists(g, false);
          this._emitDungeonGeyserSparkles(g, false);
        }
      }
      const mists = g.mists;
      for (let m = mists.length - 1; m >= 0; m--) {
        const p = mists[m];
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
        p.vy += p.gravity * dt;
        p.vx *= p.friction;
        p.vy *= p.friction;
        p.life -= dt;
        p.size += 10 * this.dungeonGeyserFxScale * dt;
        if (p.life <= 0) {
          mists.splice(m, 1);
        }
      }
      const sparkles = g.sparkles;
      if (sparkles) {
        for (let s = sparkles.length - 1; s >= 0; s--) {
          const p = sparkles[s];
          p.ox += p.vx * dt;
          p.oy += p.vy * dt;
          p.vy += p.gravity * dt;
          p.vx *= p.friction;
          p.vy *= p.friction;
          p.life -= dt;
          if (p.life <= 0) {
            sparkles.splice(s, 1);
          }
        }
      }
      if (g.age >= g.duration) {
        this.dungeonGeysers.splice(i, 1);
      }
    }
  }

  drawDungeonFloodGeysers() {
    if (this.dungeonGeysers.length === 0) return;
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS) return;
    const ctx = this.ctx;
    const wVis = this.getWaterVisualAlphaScale();
    if (wVis <= 0.001) return;
    const visScale = ctx.globalAlpha * wVis;
    const offsetX = this.offsetX;
    const offsetY = this.offsetY;
    const shadowPlume = this._getFxGlowSprite(16, 32, 56, 10, 22, 42, 6, 14, 28, 'flame');
    const shadowBloom = this._getFxGlowSprite(18, 28, 48, 12, 22, 40, 8, 14, 28, 'soft');
    const inkMist = this._getFxGlowSprite(18, 30, 52, 12, 24, 44, 8, 16, 30, 'mist');
    const jetWhite = this._getFxGlowSprite(255, 255, 255, 210, 245, 240, 140, 220, 230, 'flame');
    const jetTeal = this._getFxGlowSprite(40, 160, 170, 20, 110, 140, 10, 70, 110, 'flame');
    const jetGold = this._getFxGlowSprite(255, 230, 170, 220, 180, 90, 160, 120, 40, 'flame');
    const bloom = this._getFxGlowSprite(255, 255, 255, 200, 250, 245, 120, 220, 230, 'soft');
    const mistSprites = [
      this._getFxGlowSprite(255, 255, 255, 220, 245, 240, 160, 220, 220, 'mist'),
      this._getFxGlowSprite(140, 255, 210, 40, 170, 150, 20, 110, 120, 'mist'),
      this._getFxGlowSprite(255, 220, 150, 220, 160, 70, 160, 100, 30, 'mist'),
      this._getFxGlowSprite(80, 120, 220, 40, 80, 170, 20, 50, 120, 'mist'),
    ];

    for (let i = 0; i < this.dungeonGeysers.length; i++) {
      const g = this.dungeonGeysers[i];
      const { x, y } = axialToPixel(g.hexQ, g.hexR);
      const sx = x + offsetX;
      const sy = y + offsetY;
      if (!this.isHexInViewport(sx, sy)) continue;

      const t = Math.min(1, g.age / g.duration);
      const rise = t < 0.16 ? t / 0.16 : 1;
      const fade = t < 0.58 ? 1 : Math.pow(1 - (t - 0.58) / 0.42, 1.4);
      const alpha = visScale * fade;
      if (alpha <= 0.02) continue;

      const hexR = CONFIG.HEX_RADIUS;
      const fx = this.dungeonGeyserFxScale;
      const colH = hexR * (2.4 + rise * 1.85) * fx;
      const colW = hexR * (0.78 + (1 - t) * 0.42) * fx;
      const pop = t < 0.22 ? (1 - t / 0.22) : 0;
      const mouth = hexR * (1.05 + Math.sin(g.age * 16) * 0.1 + pop * 0.45) * (0.9 + rise * 0.28) * fx;
      const shadowW = colW * 1.55;
      const shadowH = colH * 1.18;

      // Darken overlapping tower streams so the burst has a silhouette.
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = alpha * 0.82;
      ctx.drawImage(shadowPlume.canvas, sx - shadowW * 0.5 + 3, sy - shadowH * 0.9 + 8, shadowW, shadowH);
      ctx.globalAlpha = alpha * 0.7;
      ctx.drawImage(shadowBloom.canvas, sx - mouth * 1.35 + 2, sy - mouth * 0.15 + 6, mouth * 2.7, mouth * 1.7);
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.55;
      ctx.drawImage(shadowPlume.canvas, sx - colW * 0.72 + 4, sy - colH * 0.9 + 10, colW * 1.35, colH * 1.08);
      ctx.globalAlpha = alpha * 0.72;
      ctx.drawImage(jetTeal.canvas, sx - colW * 0.58, sy - colH * 0.93, colW * 1.12, colH);
      ctx.globalAlpha = alpha * 0.55;
      ctx.drawImage(jetGold.canvas, sx - colW * 0.28, sy - colH * 0.88, colW * 0.62, colH * 0.92);
      ctx.globalAlpha = alpha * 0.88;
      ctx.drawImage(jetWhite.canvas, sx - colW * 0.46, sy - colH * 0.95, colW * 0.92, colH);
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.7;
      ctx.drawImage(jetWhite.canvas, sx - colW * 0.5, sy - colH * 0.94, colW, colH);
      ctx.globalAlpha = alpha * 0.42;
      ctx.drawImage(jetTeal.canvas, sx - colW * 0.82, sy - colH * 0.8, colW * 0.55, colH * 0.86);
      ctx.drawImage(jetGold.canvas, sx + colW * 0.18, sy - colH * 0.78, colW * 0.5, colH * 0.82);

      ctx.globalAlpha = alpha * (0.7 + pop * 0.45);
      ctx.drawImage(bloom.canvas, sx - mouth, sy - mouth * 0.32, mouth * 2, mouth * 1.2);

      if (pop > 0.05) {
        const flash = this._getFxGlowSprite(255, 255, 255, 255, 240, 200, 180, 210, 160, 'soft');
        const flashR = hexR * (1.4 + pop * 1.1) * fx;
        ctx.globalAlpha = visScale * pop * 0.95;
        ctx.drawImage(flash.canvas, sx - flashR, sy - flashR * 0.7, flashR * 2, flashR * 1.5);
      }

      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = 'rgba(255, 255, 255, 1)';
      ctx.lineWidth = 3.8 * (1.12 - t * 0.5) * fx;
      const ringR = hexR * (0.5 + t * 1.35) * fx;
      ctx.beginPath();
      ctx.ellipse(sx, sy + hexR * 0.1, ringR, ringR * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.5;
      ctx.strokeStyle = 'rgba(255, 210, 120, 1)';
      ctx.lineWidth = 2.4 * fx;
      const ringR2 = hexR * (0.72 + t * 1.7) * fx;
      ctx.beginPath();
      ctx.ellipse(sx, sy + hexR * 0.12, ringR2, ringR2 * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.38;
      ctx.strokeStyle = 'rgba(60, 200, 180, 1)';
      ctx.lineWidth = 2 * fx;
      const ringR3 = hexR * (0.4 + t * 1.05) * fx;
      ctx.beginPath();
      ctx.ellipse(sx, sy + hexR * 0.08, ringR3, ringR3 * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      for (let m = 0; m < g.mists.length; m++) {
        const p = g.mists[m];
        const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
        const envelope = Math.sin(lifeRatio * Math.PI);
        const mistAlpha = visScale * envelope * Math.min(1, p.alphaScale * 1.3) * fade;
        if (mistAlpha <= 0.03) continue;
        const size = Math.max(8, p.size);
        const sprite = p.ink ? inkMist : (mistSprites[p.tint] || mistSprites[0]);
        ctx.save();
        ctx.translate(sx + p.ox, sy + p.oy);
        ctx.rotate(p.rotation || 0);
        if (p.ink) {
          ctx.globalCompositeOperation = 'multiply';
          ctx.globalAlpha = Math.min(1, mistAlpha * 1.15);
        } else {
          ctx.globalAlpha = mistAlpha;
        }
        ctx.drawImage(
          sprite.canvas,
          -size * p.stretch * 0.55,
          -size * 0.5,
          size * p.stretch * 1.1,
          size
        );
        ctx.restore();
      }
      ctx.restore();

      this._drawDungeonGeyserDroplets(g, visScale * fade);

      const sparkles = g.sparkles;
      if (sparkles && sparkles.length) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let s = 0; s < sparkles.length; s++) {
          const p = sparkles[s];
          const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
          const twinkle = 0.55 + 0.45 * Math.sin((g.age + s) * 22);
          const sparkAlpha = visScale * fade * lifeRatio * twinkle;
          if (sparkAlpha <= 0.04) continue;
          ctx.globalAlpha = sparkAlpha;
          ctx.fillStyle = p.tint === 1
            ? 'rgba(255, 220, 130, 1)'
            : p.tint === 2
              ? 'rgba(120, 255, 210, 1)'
              : 'rgba(255, 255, 255, 1)';
          const sz = p.size * (0.7 + lifeRatio * 0.5);
          const px = sx + p.ox;
          const py = sy + p.oy;
          ctx.beginPath();
          ctx.arc(px, py, sz, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = sparkAlpha * 0.9;
          ctx.fillRect(px - sz * 2.2, py - 0.6, sz * 4.4, 1.2);
          ctx.fillRect(px - 0.6, py - sz * 2.2, 1.2, sz * 4.4);
        }
        ctx.restore();
      }
    }
  }

  /**
   * Foam / ice droplets for a flood geyser — drawn above tower streams.
   * @param {{ particleId: string, hexQ: number, hexR: number }} geyser
   * @param {number} visScale
   */
  _drawDungeonGeyserDroplets(geyser, visScale) {
    if (!geyser || visScale <= 0.02 || !CONFIG.USE_WATER_PARTICLES) return;
    const particles = this.waterParticles.get(geyser.particleId);
    if (!particles || particles.length === 0) return;

    const ctx = this.ctx;
    const offsetX = this.offsetX;
    const offsetY = this.offsetY;
    const { x, y } = axialToPixel(geyser.hexQ, geyser.hexR);
    const baseX = x + offsetX;
    const baseY = y + offsetY;
    const shadowSprite = this._getWaterParticleSprite('rgba(16, 28, 48, ', 'soft');
    const tintSprites = [
      this._getWaterParticleSprite('rgba(255, 255, 255, ', 'soft'),
      this._getWaterParticleSprite('rgba(130, 255, 205, ', 'soft'),
      this._getWaterParticleSprite('rgba(20, 130, 150, ', 'soft'),
      this._getWaterParticleSprite('rgba(255, 220, 150, ', 'soft'),
      this._getWaterParticleSprite('rgba(70, 110, 210, ', 'soft'),
      this._getWaterParticleSprite('rgba(190, 245, 255, ', 'soft'),
    ];
    const whiteSprite = tintSprites[0];

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    for (let p = 0; p < particles.length; p++) {
      const particle = particles[p];
      const hasHex = particle.offsetX !== null && particle.offsetY !== null;
      const screenX = hasHex ? baseX + particle.offsetX : particle.x;
      const screenY = hasHex ? baseY + particle.offsetY : particle.y;
      const lifeAlpha = particle.life / particle.maxLife;
      const sizeMult = particle.sizeMultiplier || 1;
      const finalSize = particle.size * lifeAlpha * sizeMult * 1.2;
      if (finalSize <= 0) continue;
      const alpha = visScale * lifeAlpha * (particle.alphaScale ?? 1);
      if (alpha <= 0.03) continue;

      const tint = Math.max(0, Math.min(5, particle.geyserTint | 0));
      const bodySprite = tintSprites[tint] || tintSprites[0];

      const shadowScale = (finalSize * 1.55) / shadowSprite.refRadius;
      const shadowDraw = shadowSprite.size * shadowScale;
      ctx.globalAlpha = Math.min(1, alpha * 0.55);
      ctx.drawImage(
        shadowSprite.canvas,
        screenX - shadowDraw * 0.5 + 1.6,
        screenY - shadowDraw * 0.5 + 2.8,
        shadowDraw,
        shadowDraw
      );

      const bodyScale = finalSize / bodySprite.refRadius;
      const bodyDraw = bodySprite.size * bodyScale;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(
        bodySprite.canvas,
        screenX - bodyDraw * 0.5,
        screenY - bodyDraw * 0.5,
        bodyDraw,
        bodyDraw
      );

      const coreScale = (finalSize * 0.48) / whiteSprite.refRadius;
      const coreDraw = whiteSprite.size * coreScale;
      ctx.globalAlpha = Math.min(1, alpha * 1.2);
      ctx.drawImage(
        whiteSprite.canvas,
        screenX - coreDraw * 0.5,
        screenY - coreDraw * 0.5,
        coreDraw,
        coreDraw
      );
    }
    ctx.restore();
  }

  /**
   * Trigger a large center-screen power-up notification
   * @param {string} powerUpId - Power-up ID
   * @param {number} duration - Duration in seconds
   */
  triggerLargePowerUpNotification(powerUpId, duration) {
    // Get power-up config (check temp power-up items first, then permanent power-ups)
    const tempPowerUpConfig = CONFIG.TEMP_POWER_UP_ITEMS[powerUpId];
    const powerUpConfig = tempPowerUpConfig || CONFIG.POWER_UPS[powerUpId];
    if (!powerUpConfig) return;
    
    const graphicFilename = getPowerUpGraphicFilename(powerUpId);
    const notificationData = {
      powerUpId,
      name: powerUpConfig.name,
      icon: graphicFilename ? `assets/images/power_ups/${graphicFilename}` : null,
      duration: duration,
    };
    
    // Add to queue
    this.largePowerUpNotificationQueue.push(notificationData);
    
    // If no active notifications, start processing the queue immediately
    if (this.largePowerUpNotifications.length === 0) {
      this.startNextQueuedNotification();
    } else {
      // If there are active notifications, schedule the next one based on the most recent active notification
      const mostRecentNotif = this.largePowerUpNotifications[this.largePowerUpNotifications.length - 1];
      const elapsedSinceLastStart = Date.now() - mostRecentNotif.startTime;
      const delayUntilNext = Math.max(0, 750 - elapsedSinceLastStart);
      
      setTimeout(() => {
        this.startNextQueuedNotification();
      }, delayUntilNext);
    }
  }
  
  /**
   * Start the next queued notification if available
   */
  startNextQueuedNotification() {
    if (this.largePowerUpNotificationQueue.length === 0) return;
    
    const notificationData = this.largePowerUpNotificationQueue.shift();
    const now = Date.now();
    const notification = {
      ...notificationData,
      startTime: now,
      totalDuration: 1250, // 1.25 seconds total animation duration (reduced by 50%)
    };
    this.largePowerUpNotifications.push(notification);
    
    // Schedule the next notification in the queue to start 750ms after this one
    // Allow multiple notifications to be active simultaneously for overlap
    if (this.largePowerUpNotificationQueue.length > 0) {
      setTimeout(() => {
        this.startNextQueuedNotification();
      }, 750);
    }
  }

  /**
   * Draw a hexagon
   * @param {number} x - Center x pixel coordinate
   * @param {number} y - Center y pixel coordinate
   * @param {string} fillColor - Fill color (fallback if no background image)
   * @param {string} strokeColor - Stroke color
   * @param {number} lineWidth - Line width
   * @param {Image|null} backgroundImage - Optional background image to draw (clipped to hex shape)
   */
  /**
   * Check if a point is within the viewport (with margin for smooth scrolling)
   * @param {number} screenX - Screen X coordinate
   * @param {number} screenY - Screen Y coordinate
   * @param {number} margin - Margin in pixels (default: hex radius for smooth entry/exit)
   * @returns {boolean} True if point is visible
   */
  isInViewport(screenX, screenY, margin = null) {
    // Hot path: called per-hex per-frame from drawGrid, drawFires, drawTower, etc.
    // The cached bounds are refreshed once per frame in render() so we just need
    // 4 number compares here when the margin matches the cached default margin.
    const viewportMargin = margin ?? this._defaultViewportMargin ?? (CONFIG.HEX_RADIUS * 2);
    const bounds = this._viewportBounds;
    if (bounds && viewportMargin === bounds.margin) {
      return screenX >= bounds.minX && screenX <= bounds.maxX
        && screenY >= bounds.minY && screenY <= bounds.maxY;
    }
    // custom-margin path also uses logical (pre-zoom) extents
    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const z = this.getMapZoom();
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const minX = (0 - cx) / z + cx - viewportMargin;
    const maxX = (canvasWidth - cx) / z + cx + viewportMargin;
    const minY = (0 - cy) / z + cy - viewportMargin;
    const maxY = (canvasHeight - cy) / z + cy + viewportMargin;
    return screenX >= minX && screenX <= maxX && screenY >= minY && screenY <= maxY;
  }

  /**
   * Refresh viewport bounds cache for the current frame. Called from render().
   * isInViewport reads these instead of recomputing canvas dimensions per call.
   * @private
   */
  _refreshViewportBounds() {
    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    // cull in pre-zoom logical screen space (world + offset).
    // Zoom-out expands the visible logical rect; zoom-in shrinks it.
    const z = this.getMapZoom();
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const logicalMinX = (0 - cx) / z + cx;
    const logicalMaxX = (canvasWidth - cx) / z + cx;
    const logicalMinY = (0 - cy) / z + cy;
    const logicalMaxY = (canvasHeight - cy) / z + cy;
    const margin = CONFIG.HEX_RADIUS * 2 / Math.min(1, z);
    this._defaultViewportMargin = margin;
    this._viewportBounds = {
      margin,
      minX: logicalMinX - margin,
      minY: logicalMinY - margin,
      maxX: logicalMaxX + margin,
      maxY: logicalMaxY + margin,
    };
  }

  /** @returns {number} Current map camera zoom (1 = default / 100%). */
  getMapZoom() {
    const z = this.scale;
    return Number.isFinite(z) && z > 0 ? z : 1;
  }

  /**
   * Set zoom to an absolute scale, snapping to the nearest configured level.
   * @param {number} zoom
   * @returns {number} Snapped zoom scale
   */
  setMapZoom(zoom) {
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
    this._mapZoomLevelIndex = bestIdx;
    this.scale = levels[bestIdx];
    this._refreshViewportBounds();
    return this.scale;
  }

  /**
   * Step zoom by ±1 level through CONFIG.MAP_ZOOM_LEVELS.
   * @param {number} direction - +1 zoom in, -1 zoom out
   * @returns {number} New zoom scale
   */
  cycleMapZoom(direction) {
    const levels = CONFIG.MAP_ZOOM_LEVELS || [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    const idx = Math.max(0, Math.min(levels.length - 1, (this._mapZoomLevelIndex || 0) + Math.sign(direction || 0)));
    this._mapZoomLevelIndex = idx;
    this.scale = levels[idx];
    this._refreshViewportBounds();
    return this.scale;
  }

  /** Begin canvas transform so subsequent world draws zoom around viewport center. */
  beginWorldZoomTransform() {
    const z = this.getMapZoom();
    const kick = this.impactFx?.getCameraOffset();
    if (z === 1 && !kick) {
      this._worldZoomTransformActive = false;
      return;
    }
    const cx = (this.canvasCssWidth ?? 0) / 2;
    const cy = (this.canvasCssHeight ?? 0) / 2;
    this.ctx.save();
    if (kick) {
      this.ctx.translate(cx + kick.x, cy + kick.y);
      this.ctx.rotate(kick.rot);
    } else {
      this.ctx.translate(cx, cy);
    }
    this.ctx.scale(z, z);
    this.ctx.translate(-cx, -cy);
    this._worldZoomTransformActive = true;
  }

  /** End canvas transform started by {@link beginWorldZoomTransform}. */
  endWorldZoomTransform() {
    if (!this._worldZoomTransformActive) return;
    this.ctx.restore();
    this._worldZoomTransformActive = false;
  }

  /**
   * Visible world-axis extents for the current camera (zoom-aware).
   * Used by map scroll boundary checks.
   * @param {number} [offsetX]
   * @param {number} [offsetY]
   * @returns {{ left: number, right: number, top: number, bottom: number, canvasWidth: number, canvasHeight: number }}
   */
  getVisibleWorldExtents(offsetX = this.offsetX, offsetY = this.offsetY) {
    const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const canvasHeight = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const z = this.getMapZoom();
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    return {
      left: (0 - cx) / z + cx - offsetX,
      right: (canvasWidth - cx) / z + cx - offsetX,
      top: (0 - cy) / z + cy - offsetY,
      bottom: (canvasHeight - cy) / z + cy - offsetY,
      canvasWidth,
      canvasHeight,
    };
  }

  /**
   * Convert world coords to canvas CSS-pixel screen coords (zoom-aware).
   * @param {number} worldX
   * @param {number} worldY
   * @returns {{x: number, y: number}}
   */
  worldToScreen(worldX, worldY) {
    const z = this.getMapZoom();
    const cx = (this.canvasCssWidth ?? 0) / 2;
    const cy = (this.canvasCssHeight ?? 0) / 2;
    const logicalX = worldX + this.offsetX;
    const logicalY = worldY + this.offsetY;
    return {
      x: (logicalX - cx) * z + cx,
      y: (logicalY - cy) * z + cy,
    };
  }

  /**
   * Inverse of {@link worldToScreen}. Canvas CSS pixels (hero portrait space) → world pixels.
   * @param {number} screenX
   * @param {number} screenY
   * @returns {{ x: number, y: number }}
   */
  screenToWorld(screenX, screenY) {
    const z = this.getMapZoom() || 1;
    const cx = (this.canvasCssWidth ?? 0) / 2;
    const cy = (this.canvasCssHeight ?? 0) / 2;
    const logicalX = (screenX - cx) / z + cx;
    const logicalY = (screenY - cy) / z + cy;
    return {
      x: logicalX - this.offsetX,
      y: logicalY - this.offsetY,
    };
  }

  /**
   * World-pixel point on the visible hero portrait, used as the toss origin.
   * @returns {{ x: number, y: number } | null}
   */
  getHeroThrowOriginWorld() {
    const layout = this._getVisibleHeroPortraitLayout();
    if (!layout) return null;
    const { x, y, imageWidth, imageHeight, scale = 1 } = layout;
    const scaledWidth = imageWidth * scale;
    const scaledHeight = imageHeight * scale;
    const scaleOffsetX = (scaledWidth - imageWidth) / 2;
    const scaleOffsetY = (scaledHeight - imageHeight) / 2;
    const translateX = x + imageWidth + scaleOffsetX;
    const translateY = y - scaleOffsetY;
    // Upper torso, toward the map, so the juice clears the portrait as it rises.
    const screenX = translateX - scaledWidth * 0.38;
    const screenY = translateY + scaledHeight * 0.2;
    return this.screenToWorld(screenX, screenY);
  }

  /**
   * World-pixel point at the inventory sidebar — auto-item tosses (shields, suppression bombs).
   * @returns {{ x: number, y: number } | null}
   */
  getInventoryThrowOriginWorld() {
    const canvasRect = this.canvas?.getBoundingClientRect?.();
    if (!canvasRect) return null;

    const grid = document.getElementById('inventoryGrid');
    const sidePanel = document.getElementById('sidePanel');
    const anchor =
      (grid?.getBoundingClientRect?.()?.width
        ? grid.getBoundingClientRect()
        : null) ||
      (sidePanel?.getBoundingClientRect?.()?.width ? sidePanel.getBoundingClientRect() : null);

    let screenX;
    let screenY;
    if (anchor) {
      screenX = anchor.left - canvasRect.left + Math.min(44, Math.max(12, anchor.width * 0.12));
      screenY = anchor.top - canvasRect.top + anchor.height * 0.36;
    } else {
      const cw = this.canvasCssWidth ?? canvasRect.width;
      const ch = this.canvasCssHeight ?? canvasRect.height;
      screenX = cw * 0.92;
      screenY = ch * 0.52;
    }

    return this.screenToWorld(screenX, screenY);
  }

  /**
   * Portrait currently on screen (survival rotation, otherwise the boss-wave hero).
   * @returns {object|null}
   */
  _getVisibleHeroPortraitLayout() {
    const sys = this.gameState?.survivalHeroSystem;
    if (sys?.shouldDraw?.()) {
      const heroGroup = sys.getDisplayHeroGroup?.();
      if (!heroGroup) return null;
      const heroSpriteKey = this.getHeroSpriteKeyForPortraitGroup(heroGroup);
      const heroSprite = this.heroSprites.get(heroSpriteKey);
      const canvasWidth = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
      const aspect = heroSprite?.complete && heroSprite.naturalWidth > 0
        ? heroSprite.naturalWidth / heroSprite.naturalHeight
        : 0.72;
      const imageHeight = (canvasWidth * 0.3 * (this.survivalHeroSizeScale || 1)) / aspect;
      const revealOffsetY = sys.getRevealOffsetY?.(imageHeight) ?? 0;
      return this._getBottomLeftHeroPortraitLayout(heroGroup, revealOffsetY);
    }
    return this._getHeroPowerPortraitLayout();
  }

  /**
   * Check if a hex (by center position and radius) is within the viewport
   * @param {number} screenX - Screen X coordinate of hex center
   * @param {number} screenY - Screen Y coordinate of hex center
   * @param {number} margin - Additional margin in pixels
   * @returns {boolean} True if hex is visible
   */
  isHexInViewport(screenX, screenY, margin = 0) {
    // Most callers pass margin=0, in which case the effective margin matches the
    // cached default (HEX_RADIUS * 2) and we fast-path through the cached bounds.
    if (margin === 0) {
      return this.isInViewport(screenX, screenY);
    }
    const hexRadius = CONFIG.HEX_RADIUS;
    return this.isInViewport(screenX, screenY, hexRadius * 2 + margin);
  }

  /**
   * Full-viewport buffers for the radar overlay. Reused so the blur pass does not allocate.
   * @returns {{ cssW: number, cssH: number, dpr: number, sharp: HTMLCanvasElement, blurred: HTMLCanvasElement } | null}
   */
  _ensureWaterRadarBuffers() {
    const dpr = this.dpr || 1;
    const cssW = this.canvasCssWidth ?? (this.canvas.width / dpr);
    const cssH = this.canvasCssHeight ?? (this.canvas.height / dpr);
    const w = Math.max(1, Math.floor(cssW * dpr));
    const h = Math.max(1, Math.floor(cssH * dpr));
    if (!(cssW > 0) || !(cssH > 0)) return null;
    if (!this._waterRadarSharp) {
      this._waterRadarSharp = document.createElement('canvas');
      this._waterRadarBlur = document.createElement('canvas');
    }
    if (this._waterRadarSharp.width !== w || this._waterRadarSharp.height !== h) {
      this._waterRadarSharp.width = w;
      this._waterRadarSharp.height = h;
      this._waterRadarBlur.width = w;
      this._waterRadarBlur.height = h;
    }
    return { cssW, cssH, dpr, sharp: this._waterRadarSharp, blurred: this._waterRadarBlur };
  }

  /**
   * Shade every hex that currently has water coverage. Drawn above occupants so
   * towers, fires, and items don't hide the reading. Zero-power hexes are skipped.
   * Each hex is colored from its own rate, eased from the weakest aqua to the strongest red-orange.
   * A light blur only melts the edges so neighboring colors blend.
   * Call in screen space (after world zoom) so the veil lines up with the viewport and
   * composites over the temp power-up edge glow without being screen-blended away.
   * Hex positions use {@link worldToScreen} so the overlay tracks map zoom controls.
   * @param {object} towerSystem
   * @param {number} [opacity=1] Fade multiplier, 0–1
   */
  drawWaterPowerOverlay(towerSystem, opacity = 1) {
    if (!(opacity > 0.004)) return;
    const coverage = towerSystem?.waterPowerCoverage;
    if (!coverage || coverage.size === 0) return;
    const max = towerSystem.waterPowerCoverageMax || 0;
    const min = towerSystem.waterPowerCoverageMin || 0;
    if (!(max > 0)) return;
    const span = max - min;
    const buffers = this._ensureWaterRadarBuffers();
    if (!buffers) return;

    const mapZoom = this.getMapZoom();
    const blurPx = WATER_RADAR_BLUR_PX * mapZoom;
    const cullBlurMargin = WATER_RADAR_BLUR_PX / Math.max(mapZoom, 1e-6);

    const { cssW, cssH, dpr, sharp, blurred } = buffers;
    const sharpCtx = sharp.getContext('2d');
    sharpCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sharpCtx.globalAlpha = 1;
    sharpCtx.clearRect(0, 0, cssW, cssH);

    const coverRadius = (CONFIG.HEX_RADIUS + 2) * mapZoom;
    const hexes = [];
    for (const [key, rate] of coverage) {
      if (!(rate > 0)) continue;
      const { q, r } = parseHexKey(key);
      const { x, y } = axialToPixel(q, r);
      const logicalX = x + this.offsetX;
      const logicalY = y + this.offsetY;
      if (!this.isHexInViewport(logicalX, logicalY, cullBlurMargin)) continue;

      const { x: sx, y: sy } = this.worldToScreen(x, y);
      const t = span <= 1e-6 ? 1 : Math.max(0, Math.min(1, (rate - min) / span));
      hexes.push({ sx, sy, t, rate });
    }
    if (hexes.length === 0) return;
    hexes.sort((a, b) => a.t - b.t);

    for (let i = 0; i < hexes.length; i++) {
      const { sx, sy, t } = hexes[i];
      const { r, g, b } = waterRadarRgb(t, true);
      const vertices = getHexVertices(sx, sy, coverRadius);
      sharpCtx.beginPath();
      sharpCtx.moveTo(vertices[0].x, vertices[0].y);
      for (let v = 1; v < vertices.length; v++) {
        sharpCtx.lineTo(vertices[v].x, vertices[v].y);
      }
      sharpCtx.closePath();
      sharpCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      sharpCtx.fill();
    }

    const blurCtx = blurred.getContext('2d');
    blurCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    blurCtx.clearRect(0, 0, cssW, cssH);
    blurCtx.filter = `blur(${blurPx}px)`;
    blurCtx.drawImage(sharp, 0, 0, cssW, cssH);
    blurCtx.filter = 'none';

    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha *= opacity * WATER_RADAR_VEIL;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(blurred, 0, 0, cssW, cssH);
    ctx.restore();

    this._syncWaterPowerOverlayHexLabels(hexes, opacity, coverRadius);
  }

  /**
   * HP/s readouts on the water-power map (DOM overlay — canvas CTM was shrinking canvas text).
   * @param {Array<{ sx: number, sy: number, rate: number }>} hexes
   * @param {number} opacity Overlay fade, 0–1
   * @param {number} hexScreenRadius On-screen hex fill radius (matches overlay hexes)
   */
  _syncWaterPowerOverlayHexLabels(hexes, opacity, hexScreenRadius) {
    const root = document.getElementById('waterPowerHexLabels');
    if (!root) return;

    if (!(opacity > 0.004) || !hexes?.length) {
      root.hidden = true;
      root.replaceChildren();
      return;
    }

    const canvas = this.canvas;
    const parent = canvas?.parentElement;
    if (!parent) {
      root.hidden = true;
      return;
    }

    const canvasRect = canvas.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    root.style.left = `${canvasRect.left - parentRect.left}px`;
    root.style.top = `${canvasRect.top - parentRect.top}px`;
    root.style.width = `${canvasRect.width}px`;
    root.style.height = `${canvasRect.height}px`;
    root.hidden = false;
    root.style.opacity = String(opacity);

    const hexR = Math.max(8, Number(hexScreenRadius) || 0);
    const fontPx = Math.max(
      WATER_RADAR_LABEL_FONT_MIN_PX,
      hexR * WATER_RADAR_LABEL_HEX_RADIUS_FACTOR
    );
    const halo = WATER_RADAR_LABEL_HALO_STRENGTH;
    const strokePx = Math.max(0.5, fontPx * 0.4 * halo);
    const shadowPx = Math.max(0.6, fontPx * 0.5 * halo);
    const strokeColor = `rgba(0, 0, 0, ${0.95 * halo})`;
    const shadow = `0 0 ${shadowPx}px rgba(0, 0, 0, ${0.9 * halo})`;

    while (root.childElementCount < hexes.length) {
      const span = document.createElement('span');
      span.className = 'water-power-hex-label';
      root.appendChild(span);
    }
    while (root.childElementCount > hexes.length) {
      root.lastChild?.remove();
    }

    const children = root.children;
    for (let i = 0; i < hexes.length; i++) {
      const { sx, sy, rate } = hexes[i];
      if (!(rate > 0)) continue;
      const el = children[i];
      el.textContent = formatWaterDamageRate(rate);
      el.style.left = `${sx}px`;
      el.style.top = `${sy}px`;
      el.style.fontSize = `${fontPx}px`;
      el.style.webkitTextStroke = `${strokePx}px ${strokeColor}`;
      el.style.paintOrder = 'stroke fill';
      el.style.textShadow = shadow;
    }
  }

  drawHex(x, y, fillColor, strokeColor, lineWidth = 1, backgroundImage = null, tintColor = null) {
    const vertices = getHexVertices(x, y);
    
    // Draw background image if provided
    // All hex graphics have the same width (matching hex width), but varying heights
    // Graphics are bottom-aligned to allow taller graphics to overlap hexes above
    if (backgroundImage && backgroundImage.complete && backgroundImage.naturalWidth > 0) {
      // Calculate hex width for flat-top hexagon
      // For flat-top hex: width = R * sqrt(3) (flat edge to flat edge)
      const hexRadius = CONFIG.HEX_RADIUS;
      const sqrt3 = Math.sqrt(3);
      const hexWidth = hexRadius * sqrt3;   // Bounding box width (flat edge to flat edge)
      
      // Use hex width for image width (100% of hex width)
      const imageWidth = hexWidth;
      
      // Calculate height based on graphic's natural aspect ratio (auto height)
      // This allows graphics with varying heights (trees, mountains) to extend upward
      const naturalAspectRatio = backgroundImage.naturalWidth / backgroundImage.naturalHeight;
      const imageHeight = imageWidth / naturalAspectRatio;
      
      // Position image: centered horizontally, bottom-aligned vertically
      // This allows taller graphics to overlap hexes above them
      const imageX = x - imageWidth / 2;  // Center horizontally
      const imageY = y + hexRadius - imageHeight; // Bottom-aligned (hex center Y + radius = bottom edge of hex)
      
      // Draw image with fixed width and auto height (preserves aspect ratio)
      this.ctx.drawImage(backgroundImage, imageX, imageY, imageWidth, imageHeight);

      // Light per-path wash: identity comes from silhouette outlines, not a heavy tint.
      if (tintColor) {
        this.ctx.save();
        this.ctx.beginPath();
        this.ctx.moveTo(vertices[0].x, vertices[0].y);
        for (let i = 1; i < vertices.length; i++) {
          this.ctx.lineTo(vertices[i].x, vertices[i].y);
        }
        this.ctx.closePath();
        this.ctx.clip();
        this.ctx.globalCompositeOperation = 'soft-light';
        this.ctx.globalAlpha = 0.28;
        this.ctx.fillStyle = tintColor;
        this.ctx.fill();
        this.ctx.restore();
      }
    } else if (fillColor) {
      // Fallback to solid color fill if no image or image not loaded
      // Create hex path for solid fill
    this.ctx.beginPath();
    this.ctx.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
      this.ctx.lineTo(vertices[i].x, vertices[i].y);
    }
    this.ctx.closePath();
      this.ctx.fillStyle = fillColor;
      this.ctx.fill();
    }
    
    // Draw border on top (hex boundary)
    if (strokeColor) {
      this.ctx.beginPath();
      this.ctx.moveTo(vertices[0].x, vertices[0].y);
      for (let i = 1; i < vertices.length; i++) {
        this.ctx.lineTo(vertices[i].x, vertices[i].y);
      }
      this.ctx.closePath();
      this.ctx.strokeStyle = strokeColor;
      this.ctx.lineWidth = lineWidth;
      this.ctx.stroke();
    }
  }

  /**
   * Live path index lookup from pathSystem (not baked hex.pathColor).
   * @returns {Map<string, number>}
   */
  _getPathIndexByHex() {
    const pathIndexByHex = new Map();
    const currentPaths = this.gameState?.pathSystem?.currentPaths;
    if (currentPaths && this.gameState.pathSystem?.getPathColor) {
      currentPaths.forEach((path, pathIndex) => {
        path.forEach(({ q, r }) => {
          pathIndexByHex.set(`${q},${r}`, pathIndex);
        });
      });
    }
    return pathIndexByHex;
  }

  /**
   * Sequential neighbors along each path (previous/next hex only).
   * Non-sequential same-path adjacency is a self-touch / loop and should keep a border.
   * @returns {Map<string, Set<string>>}
   */
  _getPathSequentialNeighborKeys() {
    const sequential = new Map();
    const currentPaths = this.gameState?.pathSystem?.currentPaths;
    if (!Array.isArray(currentPaths)) return sequential;
    for (let p = 0; p < currentPaths.length; p++) {
      const path = currentPaths[p];
      if (!Array.isArray(path) || path.length === 0) continue;
      for (let i = 0; i < path.length; i++) {
        const key = `${path[i].q},${path[i].r}`;
        let neighbors = sequential.get(key);
        if (!neighbors) {
          neighbors = new Set();
          sequential.set(key, neighbors);
        }
        if (i > 0) neighbors.add(`${path[i - 1].q},${path[i - 1].r}`);
        if (i < path.length - 1) neighbors.add(`${path[i + 1].q},${path[i + 1].r}`);
      }
    }
    return sequential;
  }

  /**
   * Stroke a cluster of hexes as one continuous outline. `skipNeighbor` returns
   * true for edges that should stay open (sequential path steps, grove, etc.).
   * Vertex 0 of getHexVertices faces east; neighbor order is E, NE, NW, W, SW, SE.
   * @param {GridSystem} gridSystem
   * @param {string[]} hexKeys
   * @param {(nq: number, nr: number, q: number, r: number) => boolean} skipNeighbor
   * @param {string} color
   */
  _strokeHexClusterOutline(gridSystem, hexKeys, skipNeighbor, color) {
    if (!gridSystem || !hexKeys || hexKeys.length === 0 || !color) return;
    const path = this._buildHexClusterOutlinePath(gridSystem, hexKeys, skipNeighbor, this.offsetX, this.offsetY);
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 2.5;
    this.ctx.stroke(path);
  }

  /**
   * Outline of a hex cluster as one Path2D (one subpath per chain), centers shifted by (ox, oy).
   * Stroking it once matches stroking each chain separately only for opaque colors.
   * @returns {Path2D}
   */
  _buildHexClusterOutlinePath(gridSystem, hexKeys, skipNeighbor, ox, oy) {
    const out = new Path2D();
    const edgeToNeighbor = [0, 5, 4, 3, 2, 1];
    const radius = CONFIG.HEX_RADIUS;
    const vertexKey = (x, y) => `${Math.round(x * 20)},${Math.round(y * 20)}`;
    const edgeId = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

    const adj = new Map();
    const pos = new Map();
    const seenEdges = new Set();

    const addEdge = (x1, y1, x2, y2) => {
      const k1 = vertexKey(x1, y1);
      const k2 = vertexKey(x2, y2);
      if (k1 === k2) return;
      const id = edgeId(k1, k2);
      if (seenEdges.has(id)) return;
      seenEdges.add(id);
      if (!pos.has(k1)) pos.set(k1, { x: x1, y: y1 });
      if (!pos.has(k2)) pos.set(k2, { x: x2, y: y2 });
      if (!adj.has(k1)) adj.set(k1, []);
      if (!adj.has(k2)) adj.set(k2, []);
      adj.get(k1).push(k2);
      adj.get(k2).push(k1);
    };

    for (let h = 0; h < hexKeys.length; h++) {
      const [q, r] = hexKeys[h].split(',').map(Number);
      const hex = gridSystem.getHex(q, r);
      if (!hex) continue;
      const { x, y } = axialToPixel(q, r);
      const cx = x + ox;
      const cy = y + oy;
      const verts = getHexVertices(cx, cy, radius);
      const neighbors = getNeighbors(q, r);
      for (let e = 0; e < 6; e++) {
        const n = neighbors[edgeToNeighbor[e]];
        if (skipNeighbor(n.q, n.r, q, r)) continue;
        const a = verts[e];
        const b = verts[(e + 1) % 6];
        addEdge(a.x, a.y, b.x, b.y);
      }
    }

    const used = new Set();
    const pickUnused = (k, notK) => {
      const list = adj.get(k);
      if (!list) return null;
      for (let i = 0; i < list.length; i++) {
        const other = list[i];
        if (other === notK) continue;
        if (used.has(edgeId(k, other))) continue;
        return other;
      }
      return null;
    };

    adj.forEach((list, startK) => {
      for (let i = 0; i < list.length; i++) {
        const first = list[i];
        const firstId = edgeId(startK, first);
        if (used.has(firstId)) continue;
        used.add(firstId);

        const start = pos.get(startK);
        const pts = [start];
        let prevK = startK;
        let currK = first;
        pts.push(pos.get(currK));

        while (true) {
          const nextK = pickUnused(currK, prevK);
          if (!nextK) break;
          used.add(edgeId(currK, nextK));
          pts.push(pos.get(nextK));
          prevK = currK;
          currK = nextK;
          if (currK === startK) break;
        }

        if (pts.length < 2) continue;
        out.moveTo(pts[0].x, pts[0].y);
        for (let p = 1; p < pts.length; p++) {
          out.lineTo(pts[p].x, pts[p].y);
        }
        if (currK === startK) {
          out.closePath();
        }
      }
    });
    return out;
  }

  /**
   * Stroke each path as one continuous outline in that path's minimap color,
   * plus a matching outline around the grove. Sequential same-path edges and
   * grove joins stay open so routes read as connected. Map-edge sides of a
   * path are stroked like any other outer edge. When a path later touches
   * itself (loop / terminus against an earlier hex), that shared edge is
   * stroked so the true end of the path is visible.
   * @param {GridSystem} gridSystem
   * @param {Map<string, number>} pathIndexByHex
   */
  _mapPolishRealmGroup() {
    const n = Math.floor(Number(this.gameState?.waveSystem?.currentWaveGroup));
    return n > 0 ? n : 1;
  }

  _mapPolishMotion() {
    if (!this._mapPolishMotionState) this._mapPolishMotionState = { at: 0, m: 1 };
    return readMapPolishMotion(this._mapPolishMotionState);
  }

  /**
   * Island shadow, cut-stone seams, and path spines. Cached until the board changes.
   * Path hexes stay "rock" for the whole build-out intro, matching the baked tiles.
   */
  _mapBoardGeometry(gridSystem) {
    const treatPathsAsRock = !!this.pathIntro;
    const groveAsRock = this._isGroveIntroHidden();
    const radius = CONFIG.HEX_RADIUS;
    const paths = this.gameState?.pathSystem?.currentPaths;
    const sig = this._mapBoardSigScratch || (this._mapBoardSigScratch = []);
    sig.length = 0;
    sig.push(gridSystem.structureVersion || 0, radius, treatPathsAsRock ? 1 : 0, groveAsRock ? 1 : 0);
    if (Array.isArray(paths)) {
      for (let p = 0; p < paths.length; p++) {
        const path = paths[p];
        const n = Array.isArray(path) ? path.length : 0;
        sig.push(n);
        for (let i = 0; i < n; i++) sig.push(path[i].q, path[i].r);
      }
    }
    const cached = this._mapBoardGeo;
    if (cached && cached.sig.length === sig.length) {
      let same = true;
      for (let i = 0; i < sig.length; i++) {
        if (cached.sig[i] !== sig[i]) { same = false; break; }
      }
      if (same) return cached.geo;
    }
    const geo = buildMapBoardGeometry(gridSystem.getAllHexes(), paths, {
      radius,
      treatPathsAsRock,
      groveAsRock,
    });
    this._mapBoardGeo = { sig: sig.slice(), geo };
    return geo;
  }

  _drawMapIslandShadow(gridSystem) {
    drawIslandShadow(this.ctx, this._mapBoardGeometry(gridSystem), this.offsetX, this.offsetY);
  }

  _drawMapTerrainPatches(gridSystem) {
    drawTerrainPatches(
      this.ctx,
      this._mapBoardGeometry(gridSystem),
      this.offsetX,
      this.offsetY,
      this._mapPolishRealmGroup()
    );
  }

  _drawMapCutStone(gridSystem) {
    drawCutStoneBevel(this.ctx, this._mapBoardGeometry(gridSystem), this.offsetX, this.offsetY);
  }

  /**
   * Paths and the grove sit a touch below the rock. Baked with the board; each part
   * waits for its entrance to finish so the build-out still lands on bare tiles.
   */
  _drawMapRecessedRegions(gridSystem, pathIndexByHex, groveHidden) {
    const geo = this._mapBoardGeometry(gridSystem);
    const outlines = this._getPathSilhouetteOutlines(gridSystem, pathIndexByHex);
    const ctx = this.ctx;
    const lanes = [];
    const grove = [];
    for (let i = 0; i < outlines.length; i++) {
      if (outlines[i].pathIndex >= 0) lanes.push(outlines[i].path);
      else grove.push(outlines[i].path);
    }
    ctx.save();
    ctx.translate(this.offsetX, this.offsetY);
    if (!this.pathIntro) drawRecessedRegion(ctx, geo.pathRegion, lanes, null, 'rgb(214, 226, 206)');
    if (!groveHidden) drawRecessedRegion(ctx, geo.groveRegion, grove, groveRimColor(), null);
    ctx.restore();
  }

  _drawMapCloudShadows(gridSystem, time, motion) {
    if (!this._mapCloudState) this._mapCloudState = {};
    drawCloudShadows(
      this.ctx,
      this._mapBoardGeometry(gridSystem),
      this.offsetX,
      this.offsetY,
      time,
      motion,
      CONFIG.HEX_RADIUS,
      this._mapCloudState
    );
  }

  drawPathSilhouetteOutlines(gridSystem, pathIndexByHex) {
    if (!gridSystem || this.isBuildingGridCache) return;
    const outlines = this._getPathSilhouetteOutlines(gridSystem, pathIndexByHex);
    const pathSystem = this.gameState?.pathSystem;
    const ctx = this.ctx;
    const intro = this.pathIntro;
    const motion = this._mapPolishMotion();
    const time = performance.now() * 0.001;
    const breath = motion > 0.5 ? 0.5 + 0.5 * Math.sin(time * 1.3) : 0.5;
    const groveHeld = this._isGroveOutlineHeld();

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.translate(this.offsetX, this.offsetY);
    for (let i = 0; i < outlines.length; i++) {
      const { pathIndex } = outlines[i];
      // Lane outlines grow with the build-out; the grove stays sealed until it ends.
      if (intro && pathIndex >= 0) continue;
      if (pathIndex < 0 && groveHeld) continue;
      const color = pathIndex < 0 ? groveRimColor() : pathSystem?.getPathColor(pathIndex);
      if (!color) continue;
      strokeGlowRim(ctx, outlines[i].path, color, 0.13 + breath * 0.07);
    }
    if (!intro) {
      drawPathCurrents(
        ctx,
        this._mapBoardGeometry(gridSystem).spines,
        (index) => pathSystem?.getPathColor(index),
        time,
        motion,
        CONFIG.HEX_RADIUS
      );
    }
    ctx.restore();
  }

  /**
   * Cloud shadows over the island, then the grove's light and fireflies.
   * Runs after drawGrid so the per-frame grove center tile sits underneath.
   */
  drawMapAtmosphere(gridSystem) {
    if (!gridSystem) return;
    const motion = this._mapPolishMotion();
    const time = performance.now() * 0.001;
    this._drawMapCloudShadows(gridSystem, time, motion);
    if (
      this._isGroveOutlineHeld() ||
      this._isGroveIntroHidden() ||
      gridSystem.isAnyTownHexBurning?.(this.gameState?.vortexSystem)
    ) return;
    const center = axialToPixel(0, 0);
    this.ctx.save();
    this.ctx.translate(this.offsetX, this.offsetY);
    drawGroveAura(this.ctx, center.x, center.y, CONFIG.HEX_RADIUS, time, motion);
    this.ctx.restore();
  }

  /**
   * World-space silhouette outlines (pathIndex -1 is the grove), rebuilt only when
   * the paths, grove hexes, map structure or hex radius change.
   * @returns {{ pathIndex: number, path: Path2D }[]}
   */
  _getPathSilhouetteOutlines(gridSystem, pathIndexByHex) {
    const sig = this._pathSilhouetteSigScratch || (this._pathSilhouetteSigScratch = []);
    sig.length = 0;
    sig.push(gridSystem.structureVersion || 0, CONFIG.HEX_RADIUS);
    const currentPaths = this.gameState?.pathSystem?.currentPaths;
    if (Array.isArray(currentPaths)) {
      for (let p = 0; p < currentPaths.length; p++) {
        const path = currentPaths[p];
        const len = Array.isArray(path) ? path.length : 0;
        sig.push(len);
        for (let i = 0; i < len; i++) sig.push(path[i].q, path[i].r);
      }
    }
    sig.push(NaN);
    const townHexes = gridSystem.getAllTownHexes?.() || [];
    for (let i = 0; i < townHexes.length; i++) sig.push(townHexes[i].q, townHexes[i].r);

    const cached = this._pathSilhouetteCache;
    if (cached && cached.gridSystem === gridSystem && cached.sig.length === sig.length) {
      let same = true;
      for (let i = 0; i < sig.length; i++) {
        const a = sig[i];
        const b = cached.sig[i];
        if (a !== b && !(a !== a && b !== b)) { same = false; break; }
      }
      if (same) return cached.outlines;
    }

    const outlines = this._buildPathSilhouetteOutlines(gridSystem, pathIndexByHex || this._getPathIndexByHex());
    this._pathSilhouetteCache = { gridSystem, sig: sig.slice(), outlines };
    return outlines;
  }

  _buildPathSilhouetteOutlines(gridSystem, pathIndexByHex) {
    const outlines = [];
    const hexesByPath = [];
    if (pathIndexByHex) {
      pathIndexByHex.forEach((pathIndex, hexKey) => {
        if (!hexesByPath[pathIndex]) hexesByPath[pathIndex] = [];
        hexesByPath[pathIndex].push(hexKey);
      });
    }

    const sequentialNeighbors = this._getPathSequentialNeighborKeys();

    for (let pathIndex = 0; pathIndex < hexesByPath.length; pathIndex++) {
      const hexKeys = hexesByPath[pathIndex];
      if (!hexKeys || hexKeys.length === 0) continue;
      const path = this._buildHexClusterOutlinePath(
        gridSystem,
        hexKeys,
        (nq, nr, q, r) => {
          if (pathIndexByHex.get(`${nq},${nr}`) === pathIndex) {
            return sequentialNeighbors.get(`${q},${r}`)?.has(`${nq},${nr}`) === true;
          }
          const nHex = gridSystem.getHex(nq, nr);
          if (nHex?.isTown) return true;
          return false;
        },
        0,
        0
      );
      outlines.push({ pathIndex, path });
    }

    const townHexes = gridSystem.getAllTownHexes?.() || [];
    if (townHexes.length > 0) {
      const groveKeys = townHexes.map((hex) => `${hex.q},${hex.r}`);
      const path = this._buildHexClusterOutlinePath(
        gridSystem,
        groveKeys,
        (nq, nr) => {
          const nHex = gridSystem.getHex(nq, nr);
          if (nHex?.isTown) return true;
          if (pathIndexByHex?.has(`${nq},${nr}`) || nHex?.isPath) return true;
          return false;
        },
        0,
        0
      );
      outlines.push({ pathIndex: -1, path });
    }
    return outlines;
  }

  /**
   * Idle faint-white restroke for non-path hexes, plus spray/burn flashes that
   * must draw even on path tiles so they sit above the path silhouette.
   * Occupied burning hexes use {@link drawBurningOccupiedHexBorders} instead.
   */
  _strokeMapHexBorder(screenX, screenY, hex, idleWidth = 1, options = {}) {
    const isPath = !!(hex && hex.isPath);
    const isSprayed = !!(hex && hex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals());
    const burnFlash = !!(hex && hex.isBurning && !hexQualifiesForDrainingFireBorder(hex) && !options.skipBurn);

    if (burnFlash) {
      this.drawOrganicStatusBorder(screenX, screenY, 'fire', `fire-${hex.q},${hex.r}`);
      return;
    }
    if (isSprayed) {
      this.drawOrganicStatusBorder(screenX, screenY, 'water', `spray-${hex.q},${hex.r}`);
      return;
    }
    if (!isPath) {
      this.drawHex(screenX, screenY, null, 'rgba(255, 255, 255, 0.125)', idleWidth);
    }
  }

  /**
   * Draw the entire grid
   * @param {GridSystem} gridSystem - The grid system
   */
  drawGrid(gridSystem) {
    this._expireMapPathIntro();
    const groveHidden = this._isGroveIntroHidden();
    if (!this.isBuildingGridCache) {
      // Failsafe: if the static cache was built while the grove was burning, red fire
      // borders can be baked into it. When burning ends, drop the cache so the next
      // frame rebuilds a clean (non-red) backdrop. Tab-away often cleared this via
      // context restore — this makes recovery immediate without that refresh.
      const townBurningNow = !!(
        gridSystem?.isAnyTownHexBurning?.(this.gameState?.vortexSystem)
      );
      if (this._staticCacheHadTownBurning && !townBurningNow) {
        this.gridStaticCache = null;
      }
      this._staticCacheHadTownBurning = townBurningNow;

      const needsRenderCache =
        !this.gridRenderCache ||
        this.gridRenderCache.hexRadius !== CONFIG.HEX_RADIUS ||
        this.gridRenderCache.count !== gridSystem.getAllHexes().length;
      if (needsRenderCache) {
        this.buildGridRenderCache(gridSystem);
      }

      const cache = this.gridStaticCache;
      const structureVersion = gridSystem.structureVersion || 0;
      // viewport-sized static cache can't cover zoom-out (more world visible).
      // Skip the blit and draw live whenever zoom !== 1 so outer hexes aren't missing.
      const mapZoom = this.getMapZoom();
      const canUseStaticCache = mapZoom === 1;
      // Town/grove burning is drawn dynamically (borders + center flash) after the blit —
      // do NOT invalidate the full-map static cache when grove ignites (provoked-burn
      // used to force a complete rebuild every time the grove caught fire). Clearing
      // fire still invalidates above so baked red borders cannot linger.
      const needsStaticCache =
        canUseStaticCache && (
        !cache ||
        cache.hexRadius !== CONFIG.HEX_RADIUS ||
        cache.structureVersion !== structureVersion ||
        cache.width !== (this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1))) ||
        cache.height !== (this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1))) ||
        cache.offsetX !== this.offsetX ||
        cache.offsetY !== this.offsetY ||
        cache.pathIntroHidden !== !!this.pathIntro ||
        cache.groveIntroHidden !== groveHidden ||
        cache.polishRealm !== this._mapPolishRealmGroup() ||
        cache.scale !== Math.min(2, Math.max(1, this.dpr || 1))
        );

      if (needsStaticCache) {
        this.buildGridStaticCache(gridSystem);
      }

      if (canUseStaticCache && this.gridStaticCache?.canvas) {
        this.ctx.save();
        this.ctx.drawImage(
          this.gridStaticCache.canvas,
          0,
          0,
          this.gridStaticCache.width,
          this.gridStaticCache.height
        );
        this.ctx.restore();

        if (groveHidden) {
          this.drawPathSilhouetteOutlines(gridSystem);
          return;
        }

        // The grove reads as one canopy, so no inner hex seams; drawTownHexFireBorders adds red when burning.
        this.drawPathSilhouetteOutlines(gridSystem);

        // Dynamic town center overlay (sprite + draining hex; HP bar is drawn after particles)
        this.drawTownCenterHex(gridSystem);
        
        // Fire rims: burning grove hexes, plus the grove perimeter (not every inner edge)
        this.drawTownHexFireBorders(gridSystem);
        return;
      }
    }

    if (
      !this.gridRenderCache ||
      this.gridRenderCache.hexRadius !== CONFIG.HEX_RADIUS ||
      this.gridRenderCache.count !== gridSystem.getAllHexes().length
    ) {
      this.buildGridRenderCache(gridSystem);
    }

    const centerNeighbors = getNeighbors(0, 0).map(hex => `${hex.q},${hex.r}`);

    // Live path colors from pathSystem (not baked hex.pathColor) so palette tweaks apply
    // immediately on cache rebuild / reload, including saves with stale pathColor strings.
    const pathColorByHex = new Map();
    const pathIndexByHex = new Map();
    const currentPaths = this.gameState?.pathSystem?.currentPaths;
    if (currentPaths && this.gameState.pathSystem?.getPathColor) {
      currentPaths.forEach((path, pathIndex) => {
        const color = this.gameState.pathSystem.getPathColor(pathIndex);
        path.forEach(({ q, r }) => {
          const key = `${q},${r}`;
          pathColorByHex.set(key, color);
          pathIndexByHex.set(key, pathIndex);
        });
      });
    }
    
    // Path build-out intro: path hexes read as plain terrain until drawMapPathIntro lands them.
    const introHiddenKeys = this.pathIntro?.hiddenKeys || null;

    // Contact shadow under the whole island, before any tile.
    this._drawMapIslandShadow(gridSystem);

    // Viewport culling: only render hexes that are visible (with margin for smooth scrolling)
    this.gridRenderCache.hexPositions.forEach(({ q, r, worldX, worldY }) => {
      const screenX = worldX + this.offsetX;
      const screenY = worldY + this.offsetY;
      // Skip hexes that are completely outside the viewport
      if (!this.isHexInViewport(screenX, screenY)) {
        return;
      }

      const hex = gridSystem.getHex(q, r);
      if (!hex) {
        return;
      }

      if (groveHidden && hex.isTown && !hex.hasTower) {
        const bare = this.getHexBackgroundSprite('normal', this.getHexVariation(q, r, 13));
        this.drawHex(screenX, screenY, CONFIG.COLOR_HEX_NORMAL, null, 0, bare);
        return;
      }

      const isPathTile = hex.isPath && !(introHiddenKeys && introHiddenKeys.has(`${q},${r}`));
      const livePathColor = isPathTile
        ? (pathColorByHex.get(`${q},${r}`) || hex.pathColor || CONFIG.COLOR_PATH)
        : null;
      
      // Determine hex color based on state
      let fillColor = CONFIG.COLOR_HEX_NORMAL;
      // Default borders are white with 50% opacity for all hexes
      let strokeColor = 'rgba(255, 255, 255, 0.125)';
      
      if (isPathTile) {
        fillColor = livePathColor;
        // Path identity is the silhouette outline drawn after all hex fills, not a full hex stroke.
        strokeColor = null;
      }
      
      // Tower hexes drawn separately - draw background with appropriate color/image
      if (hex.hasTower) {
        // For town hexes with towers, use town color
        if (hex.isTown) {
          let townColor = CONFIG.COLOR_TOWN; // Use same color for all town hexes including center
          fillColor = townColor;
        }
        
        // Get background image for tower hex (based on path/normal/town_ring type)
        let hexType = 'normal';
        let maxVariations = 13; // Normal hexes have 13 variations
        if (isPathTile) {
          hexType = 'path';
          maxVariations = 10; // Path hexes have 10 variations
        } else if (hex.isTown) {
          // Center grove hex and the 6 ring hexes all use town_ring tiles
          hexType = 'town_ring';
          maxVariations = 5;
        }
        const variation = this.getHexVariation(hex.q, hex.r, maxVariations);
        const backgroundImage = this.getHexBackgroundSprite(hexType, variation);

        // Rock seams are the cut-stone bevel and the grove is one canopy: no hex grid stroke.
        if (!isPathTile) strokeColor = null;
        
        // Draw the hex background with the appropriate color/image (path, normal, or town_ring)
        const borderWidth = 2;
        const pathTint = livePathColor;
        if (hex.isTown && hex.q === 0 && hex.r === 0) {
          this.drawHex(screenX, screenY, fillColor, null, 0);
        }
        this.drawHex(screenX, screenY, fillColor, strokeColor, borderWidth, backgroundImage, pathTint);
        // Tower icon will be drawn on top in drawTower()
        return;
      }
      
      if (hex.isTown) {
        // Grove hexes (center + 6 ring) use town_ring tiles so map rocks never show
        // through the transparent town.png sprite on the center hex.
        const variation = this.getHexVariation(hex.q, hex.r, 5);
        const backgroundImage = this.getHexBackgroundSprite('town_ring', variation);
        const townColor = CONFIG.COLOR_TOWN;
        if (hex.q === 0 && hex.r === 0) {
          this.drawHex(screenX, screenY, townColor, null, 0);
        }
        this.drawHex(screenX, screenY, townColor, null, 0, backgroundImage);
        return;
      }
      
      // Ring visualization removed for better path visibility
      
      // For path hexes, always use white with 50% opacity (don't override with white for center neighbors)
      let lineWidth = 2;
      if (centerNeighbors.includes(`${hex.q},${hex.r}`) && !isPathTile) {
        strokeColor = 'rgba(255, 255, 255, 0.125)'; // White with 50% opacity
        lineWidth = 3;
      }
      
      // Determine hex type and get background image
      let hexType = 'normal';
      let maxVariations = 13; // Normal hexes have 13 variations
      if (isPathTile) {
        hexType = 'path';
        maxVariations = 10; // Path hexes have 10 variations
      } else {
        // Check if this hex is one of the 6 neighbors directly surrounding the center (0,0)
        // These are the town ring hexes (the 6 town hexes that aren't the center)
        const townCenterNeighbors = getNeighbors(0, 0);
        const isTownRingHex = townCenterNeighbors.some(neighbor => neighbor.q === hex.q && neighbor.r === hex.r);
        if (isTownRingHex) {
          hexType = 'town_ring';
          maxVariations = 5; // Town ring hexes have 5 variations
        }
      }
      const variation = this.getHexVariation(hex.q, hex.r, maxVariations);
      const backgroundImage = this.getHexBackgroundSprite(hexType, variation);

      // Path hexes skip the grid stroke; the living lip is drawn after fills.
      // Rock hexes skip it too — the cut-stone bevel is their seam.
      if (isPathTile || hexType === 'normal') {
        strokeColor = null;
      }
      
      // Draw hex background and border first (path tiles get a per-path hue tint)
      const pathTint = livePathColor;
      this.drawHex(screenX, screenY, fillColor, strokeColor, lineWidth, backgroundImage, pathTint);
      
      // Don't draw spawners here - they'll be drawn later in redrawAllSpawners() 
      // to ensure they're not covered by borders or other elements
    });

    // Broad color patches, then the cut-stone seams on top of them.
    this._drawMapTerrainPatches(gridSystem);
    this._drawMapCutStone(gridSystem);
    this._drawMapRecessedRegions(gridSystem, pathIndexByHex, groveHidden);

    this.drawPathSilhouetteOutlines(gridSystem, pathIndexByHex);
    
    // Dynamic only — never bake red fire borders into the static grid cache (they linger
    // as faint "half red" outlines after the grove stops taking damage).
    if (!this.isBuildingGridCache && !groveHidden) {
      this.drawTownHexFireBorders(gridSystem);
    }
    
    // Draw town graphic on center hex AFTER all borders are redrawn (HP bar after particles)
    // This ensures the graphic is always above hex borders
    const centerHex = gridSystem.getHex(0, 0);
    if (centerHex && centerHex.isTown && this.gameState && !groveHidden) {
      const { x, y } = axialToPixel(0, 0);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      this.drawTownCenterGraphic(centerHex, screenX, screenY);
      
      // Grove health bar is drawn in drawAllWorldHealthBarsAfterParticles() so water/fire particles never cover it
    }
  }

  /**
   * Draw all fire spawner hexes (called after path borders are redrawn)
   * This ensures spawners appear on top of any borders that might cover them
   * @param {GridSystem} gridSystem - The grid system
   */
  redrawAllSpawners(gridSystem) {
    if (!gridSystem) return;

    // Iterate the cached spawner list (typically 0–4 entries) instead of all ~441 hexes.
    // Burning spawners are intentionally skipped — they get a different visual path.
    const spawners = this.gameState?.fireSpawnerSystem?.getAllSpawners?.() || [];
    if (spawners.length === 0) return;
    for (let si = 0; si < spawners.length; si++) {
      const sp = spawners[si];
      const hex = gridSystem.getHex(sp.q, sp.r);
      if (!hex) continue;
      if (hex.hasFireSpawner && !hex.isBurning) {
        const introAge = this._getSpawnerIntroAge(hex.q, hex.r);
        if (introAge !== null && introAge < PATH_INTRO.spawnerRiftSec) continue;
        const { x, y } = axialToPixel(hex.q, hex.r);
        const screenX = x + this.offsetX;
        const screenY = y + this.offsetY;

        const popping = introAge !== null && this._pushMapEntrancePop(screenX, screenY, introAge, { twist: -0.45 });
        
        const spawnerType = hex.fireSpawnerType || CONFIG.FIRE_TYPE_CINDER;
        const spawnerSprite = this.getSpawnerSprite(spawnerType);
        drawSpawnerAltarBase(this.ctx, this._spawnerAltarOptions(hex, screenX, screenY, spawnerSprite));
        if (!(spawnerSprite && spawnerSprite.complete && spawnerSprite.naturalWidth > 0)) {
          this.ctx.save();
          this.ctx.fillStyle = '#000000';
          this.ctx.strokeStyle = '#FFFFFF';
          this.ctx.lineWidth = 2;
          this.ctx.font = 'bold 25px Exo 2, sans-serif';
          this.ctx.textAlign = 'center';
          this.ctx.textBaseline = 'middle';
          this.ctx.strokeText('⚡', screenX, screenY);
          this.ctx.fillText('⚡', screenX, screenY);
          this.ctx.restore();
        }
        if (popping) this.ctx.restore();
      }
    }
  }

  buildGridRenderCache(gridSystem) {
    const hexes = gridSystem.getAllHexes();
    const hexPositions = hexes.map(hex => {
      const { x, y } = axialToPixel(hex.q, hex.r);
      return { q: hex.q, r: hex.r, worldX: x, worldY: y };
    });

    // Sort by world Y (ascending = top to bottom)
    hexPositions.sort((a, b) => a.worldY - b.worldY);

    this.gridRenderCache = {
      hexPositions,
      hexRadius: CONFIG.HEX_RADIUS,
      count: hexPositions.length,
    };
  }

  /**
   * Front layer of every spawner altar: heat shockwaves, embers, orbiting sparks.
   * @param {GridSystem} gridSystem - The grid system
   */
  drawAllSpawnerRings(gridSystem) {
    if (!gridSystem) return;

    // Same optimization as redrawAllSpawners: walk the cached spawner list rather than
    // every hex in the grid. This used to do 441 hasFireSpawner reads per frame.
    const spawners = this.gameState?.fireSpawnerSystem?.getAllSpawners?.() || [];
    if (spawners.length === 0) return;
    for (let si = 0; si < spawners.length; si++) {
      const sp = spawners[si];
      const hex = gridSystem.getHex(sp.q, sp.r);
      if (!hex || !hex.hasFireSpawner || hex.isBurning) continue;
      if (this._isSpawnerIntroPending(hex.q, hex.r)) continue;
      const { x, y } = axialToPixel(hex.q, hex.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      drawSpawnerAltarFront(this.ctx, this._spawnerAltarOptions(hex, screenX, screenY, null));
    }
  }

  /** Shared inputs for the spawner altar's base and front passes. */
  _spawnerAltarOptions(hex, screenX, screenY, img) {
    return {
      x: screenX,
      y: screenY,
      R: CONFIG.HEX_RADIUS,
      type: hex.fireSpawnerType || CONFIG.FIRE_TYPE_CINDER,
      color: getSpawnerDrawColor(hex),
      seedKey: `${hex.q},${hex.r}`,
      time: performance.now() / 1000,
      motion: this._mapPolishMotion(),
      simplified: this.isSimplifiedFireVisualsEnabled(),
      img,
      iconSize: CONFIG.HEX_RADIUS * 1.594176,
    };
  }

  /**
   * Redraw path hex borders after towers and water tanks are drawn
   * This ensures path hex borders are always on top, even when adjacent to towers/water tanks
   * @param {GridSystem} gridSystem - The grid system
   */
  redrawPathHexBorders(gridSystem) {
    if (!gridSystem) return;
    
    const hexes = gridSystem.getAllHexes();
    const pathHexesToRedraw = new Set();
    const flashingHexes = new Set(); // Track hexes that need flashing borders
    
    // Collect all path hexes that need border redraw
    hexes.forEach(hex => {
      if (hex.isPath && !hex.isTown) {
        // Always redraw path hex borders (including those with towers/water tanks)
        pathHexesToRedraw.add(`${hex.q},${hex.r}`);

        // Check if this path hex needs to flash (only if it has the tower/water tank itself)
        let shouldFlash = false;
        let flashColor = null;

        // Check for water tank first (since a hex can't have both tower and water tank)
        if (hex.hasWaterTank && this.gameState?.waterTankSystem) {
          const tank = this.gameState.waterTankSystem.getWaterTankAt(hex.q, hex.r);
          if (tank) {
            const tankHex = gridSystem.getHex(hex.q, hex.r);
            const isBeingHitByWater = tankHex && tankHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals();
            if (isBeingHitByWater) {
              shouldFlash = true;
              flashColor = CONFIG.COLOR_TOWER; // Bright blue
            }
          }
        } else if (hex.hasTower && this.gameState?.towerSystem) {
          const tower = this.gameState.towerSystem.getTowerAt(hex.q, hex.r);
          if (tower) {
            const towerHex = gridSystem.getHex(hex.q, hex.r);
            const isOnFire = towerHex && towerHex.isBurning;
            if (isOnFire && !hexQualifiesForDrainingFireBorder(towerHex)) {
              shouldFlash = true;
              flashColor = '#FF0000'; // Red
            }
          }
        }

        if (shouldFlash && flashColor) {
          flashingHexes.add(`${hex.q},${hex.r}:${flashColor}`);
        }
      }
      
      // If this hex has a tower or water tank, also redraw adjacent path hexes
      if ((hex.hasTower || hex.hasWaterTank) && !hex.isPath) {
        const neighbors = getNeighbors(hex.q, hex.r);
        neighbors.forEach(neighbor => {
          const neighborHex = gridSystem.getHex(neighbor.q, neighbor.r);
          if (neighborHex && neighborHex.isPath && !neighborHex.isTown) {
            pathHexesToRedraw.add(`${neighbor.q},${neighbor.r}`);
          }
        });
      }
    });
    
    // First pass: Draw all non-flashing path hex borders
    pathHexesToRedraw.forEach(hexKey => {
      const [q, r] = hexKey.split(',').map(Number);
      const hex = gridSystem.getHex(q, r);
      if (hex && hex.isPath) {
        const hexFlashKey = `${q},${r}:`;
        const isFlashing = Array.from(flashingHexes).some(key => key.startsWith(hexFlashKey));
        
        // Skip flashing hexes in first pass - they'll be drawn in second pass
        if (!isFlashing) {
          const { x, y } = axialToPixel(q, r);
          const screenX = x + this.offsetX;
          const screenY = y + this.offsetY;
          
          // Draw normal path border (white with 50% opacity)
          this.ctx.save();
          this.ctx.globalCompositeOperation = 'source-over';
          this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.125)'; // White with 50% opacity
          this.ctx.lineWidth = 2.5;
          this.ctx.lineCap = 'round';
          this.ctx.lineJoin = 'round';
          const vertices = getHexVertices(screenX, screenY);
          this.ctx.beginPath();
          this.ctx.moveTo(vertices[0].x, vertices[0].y);
          for (let i = 1; i < vertices.length; i++) {
            this.ctx.lineTo(vertices[i].x, vertices[i].y);
          }
          this.ctx.closePath();
          this.ctx.stroke();
          this.ctx.restore();
        }
      }
    });
    
    // Second pass: Draw flashing borders on top (these take precedence)
    flashingHexes.forEach(flashKey => {
      const [hexKey, flashColor] = flashKey.split(':');
      const [q, r] = hexKey.split(',').map(Number);
      const hex = gridSystem.getHex(q, r);
      if (hex && hex.isPath) {
        const { x, y } = axialToPixel(q, r);
        const screenX = x + this.offsetX;
        const screenY = y + this.offsetY;
        
        const kind = flashColor === '#FF0000' ? 'fire' : 'water';
        this.drawOrganicStatusBorder(
          screenX,
          screenY,
          kind,
          kind === 'fire' ? `fire-${q},${r}` : `spray-${q},${r}`
        );
      }
    });
    
    // Third pass: Redraw flashing borders for non-path hexes (towers/water tanks on normal hexes)
    // This ensures flashing borders take precedence over path hex borders on shared edges
    hexes.forEach(hex => {
      if (!hex.isPath && !hex.isTown) {
        let shouldFlash = false;
        let flashColor = null;
        
        // Check for water tank
        if (hex.hasWaterTank && this.gameState?.waterTankSystem) {
          const tank = this.gameState.waterTankSystem.getWaterTankAt(hex.q, hex.r);
          if (tank) {
            const isBeingHitByWater = hex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals();
            if (isBeingHitByWater) {
              shouldFlash = true;
              flashColor = CONFIG.COLOR_TOWER; // Bright blue
            }
          }
        } else if (hex.hasTower && this.gameState?.towerSystem) {
          const tower = this.gameState.towerSystem.getTowerAt(hex.q, hex.r);
          if (tower) {
            const isOnFire = hex.isBurning;
            if (isOnFire && !hexQualifiesForDrainingFireBorder(hex)) {
              shouldFlash = true;
              flashColor = '#FF0000'; // Red
            }
          }
        }
        
        // Only redraw if flashing and adjacent to a path hex (to override shared edge)
        if (shouldFlash && flashColor) {
          const neighbors = getNeighbors(hex.q, hex.r);
          const isAdjacentToPath = neighbors.some(neighbor => {
            const neighborHex = gridSystem.getHex(neighbor.q, neighbor.r);
            return neighborHex && neighborHex.isPath;
          });
          
          if (isAdjacentToPath) {
            const { x, y } = axialToPixel(hex.q, hex.r);
            const screenX = x + this.offsetX;
            const screenY = y + this.offsetY;
            
            const kind = flashColor === '#FF0000' ? 'fire' : 'water';
            this.drawOrganicStatusBorder(
              screenX,
              screenY,
              kind,
              kind === 'fire' ? `fire-${hex.q},${hex.r}` : `spray-${hex.q},${hex.r}`
            );
          }
        }
      }
    });
  }

  /**
   * Check if a hex is in the town ring (for debugging visualization)
   * @param {Object} hex - Hex object with q, r coordinates
   * @returns {boolean} True if in the town ring
   */
  isInHomeBaseRing(hex) {
    // This should match the ring generation in PathSystem
    const townHexes = [
      { q: 0, r: 0 },    // center
      { q: 1, r: 0 },    // east
      { q: 0, r: -1 },   // northeast
      { q: -1, r: 0 },   // west
      { q: 0, r: 1 },    // southwest
      { q: 1, r: -1 },   // southeast
      { q: -1, r: 1 }    // northwest
    ];

    // Check if this hex is adjacent to any town hex
    for (const townHex of townHexes) {
      const neighbors = getNeighbors(townHex.q, townHex.r);
      for (const neighbor of neighbors) {
        if (hex.q === neighbor.q && hex.r === neighbor.r) {
          // Make sure it's not part of the town itself
          const isTown = townHexes.some(hb => hb.q === neighbor.q && hb.r === neighbor.r);
          if (!isTown) {
            return true;
          }
        }
      }
    }
    return false;
  }


  /**
   * Draw all fires
   * @param {GridSystem} gridSystem - The grid system
   */
  drawFires(gridSystem) {
    const burningHexes = gridSystem.getBurningHexes();
    this._drawFireGroundGlow(burningHexes);
    if (burningHexes.length === 0) return;

    const fireInset = CONFIG.FIRE_HEX_INSET || 5;
    const animatedValues = this.animatedValues;
    const borderColor = 'rgba(255, 255, 255, 0.125)'; // White 50% — same for every hex
    // Outlines are stroked in three batches by (q - r) mod 3. Neighbors never share a batch,
    // so an edge between two burning hexes is still stroked twice, as with per-hex strokes.
    const borderBatches = this._fireBorderBatches || (this._fireBorderBatches = [[], [], []]);
    borderBatches[0].length = 0;
    borderBatches[1].length = 0;
    borderBatches[2].length = 0;

    // Simple fire: one fill + one stroke per color instead of per hex. The debug health text is
    // drawn per hex, so it keeps per-hex fills (a later batched fill would cover the text).
    const simple = this.isSimplifiedFireVisualsEnabled() && !CONFIG.SHOW_FIRE_HEALTH_ON_HEX;
    const simpleBatches = this._simpleFireBatches || (this._simpleFireBatches = new Map());
    const simpleColors = this._simpleFireColors || (this._simpleFireColors = []);
    simpleColors.length = 0;
    if (simpleBatches.size > 64) simpleBatches.clear();
    const coreAlpha = Number.isFinite(CONFIG.FIRE_HOT_CORE_ALPHA) ? Math.max(0, CONFIG.FIRE_HOT_CORE_ALPHA) : 1;

    for (let i = 0; i < burningHexes.length; i++) {
      const hex = burningHexes[i];
      // Vortexes draw their own draining fill + icon overlay
      if (hex.hasVortex) continue;
      const { x, y } = axialToPixel(hex.q, hex.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;

      // Viewport culling: skip fires outside viewport (cached bounds inside isHexInViewport)
      if (!this.isHexInViewport(screenX, screenY)) {
        continue;
      }

      const fireColor = this._fireFrameDisplayColor(hex.fireType);

      // Fire "fill level" (1.0 = full, 0.0 = empty)
      const rawFill = hex.extinguishProgress / hex.maxExtinguishTime;
      const fillLevel = rawFill < 0 ? 0 : rawFill > 1 ? 1 : rawFill;

      // New fires animate from 0 → fillLevel. Use map.get (no separate has()) so we only
      // pay one Map probe per hex per frame; getAnimatedValue inside also reuses the value.
      const fireAnimationKey = `fire-${hex.q},${hex.r}`;
      if (animatedValues.get(fireAnimationKey) === undefined) {
        animatedValues.set(fireAnimationKey, 0);
      }

      if (simple) {
        const level = this.getAnimatedValue(fireAnimationKey, fillLevel, this.deltaTime || 0.016);
        let batch = simpleBatches.get(fireColor);
        if (!batch) {
          batch = [];
          simpleBatches.set(fireColor, batch);
        }
        if (batch.length === 0) simpleColors.push(fireColor);
        batch.push(screenX, screenY, level);
      } else {
        const look = this._getFireTierLook(getFireTypeStrengthRank(hex.fireType));
        this._fireLook = look;
        this.drawDrainingFireHexWithKey(
          screenX,
          screenY,
          fireColor,
          fillLevel,
          fireAnimationKey,
          fireInset,
          0.75,
          look.coreAlpha * coreAlpha
        );
      }

      // Subtle outline on open ground fires; occupied hexes use the late-pass draining red border.
      if (!hexQualifiesForDrainingFireBorder(hex)) {
        borderBatches[(((hex.q - hex.r) % 3) + 3) % 3].push(screenX, screenY);
      }
      
      // Organic warble + hot core replace the old solid fill (see drawDrainingFireHexWithKey)
      
      // Draw fire type text and countdown timer (only when SHOW_FIRE_HEALTH_ON_HEX is true)
      if (CONFIG.SHOW_FIRE_HEALTH_ON_HEX) {
        const fireTypeName = (hex.fireType || 'Cinder').toUpperCase();
        const currentProgress = hex.extinguishProgress || 0;
        // Format number to hide .0 for whole numbers
        const countdownText = currentProgress % 1 === 0 ? currentProgress.toString() : currentProgress.toFixed(1);

        // Draw fire type name (larger text at top)
        this.ctx.fillStyle = '#fff';
        this.ctx.font = '10px Exo 2, sans-serif';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText(fireTypeName, screenX, screenY - 8);

        // Draw countdown timer (larger, bold text at bottom)
        this.ctx.fillStyle = '#ffeb3b';
        this.ctx.font = 'bold 11px Exo 2, sans-serif';
        this.ctx.fillText(countdownText, screenX, screenY + 8);
      }
    }
    this._fireLook = null;

    const ctx = this.ctx;
    if (simpleColors.length) this._flushSimpleFireBatches(simpleBatches, simpleColors, CONFIG.HEX_RADIUS - fireInset);
    const R = CONFIG.HEX_RADIUS;
    for (let b = 0; b < 3; b++) {
      const centers = borderBatches[b];
      if (centers.length === 0) continue;
      ctx.beginPath();
      for (let i = 0; i < centers.length; i += 2) {
        const cx = centers[i];
        const cy = centers[i + 1];
        ctx.moveTo(cx + R * _HEX_OUTLINE_COS[0], cy + R * _HEX_OUTLINE_SIN[0]);
        for (let v = 1; v < 6; v++) ctx.lineTo(cx + R * _HEX_OUTLINE_COS[v], cy + R * _HEX_OUTLINE_SIN[v]);
        ctx.closePath();
      }
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  /**
   * Ground glow under fires and vortex fills, for styles that provide `groundGlow`. Drawn before
   * the fills so it lights the ground (and sits under towers). Only hexes on the edge of a fire
   * field glow, scaled by how many neighbors aren't burning, so big fields don't wash out.
   * @param {Array<Object>} burningHexes
   */
  _drawFireGroundGlow(burningHexes) {
    if (this.isSimplifiedFireVisualsEnabled()) return;
    const extra = FIRE_STYLE_EXTRAS[this.fireVisualStyle || CONFIG.FIRE_VISUAL_STYLE];
    const glow = extra && extra.groundGlow;
    if (!glow) return;
    const vortexes = this.gameState?.vortexSystem?.items;
    if (burningHexes.length === 0 && !(vortexes && vortexes.size)) return;

    const burning = this._fireGlowBurning || (this._fireGlowBurning = new Set());
    burning.clear();
    for (let i = 0; i < burningHexes.length; i++) {
      burning.add((burningHexes[i].q + 4096) * 8192 + burningHexes[i].r + 4096);
    }
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < burningHexes.length; i++) {
      const hex = burningHexes[i];
      if (hex.hasVortex) continue;
      const key = (hex.q + 4096) * 8192 + hex.r + 4096;
      let open = 0;
      for (let d = 0; d < 6; d++) {
        if (!burning.has(key + _GLOW_NEIGHBOR_DQ[d] * 8192 + _GLOW_NEIGHBOR_DR[d])) open++;
      }
      if (open === 0) continue;
      const { x, y } = axialToPixel(hex.q, hex.r);
      const sx = x + this.offsetX;
      const sy = y + this.offsetY;
      if (!this.isHexInViewport(sx, sy)) continue;
      const max = hex.maxExtinguishTime || 0;
      const level = max > 0 ? Math.min(1, Math.max(0, (hex.extinguishProgress || 0) / max)) : 1;
      const color = this._fireFrameDisplayColor(hex.fireType);
      glow(this, sx, sy, R, color, level * (0.35 + 0.65 * (open / 6)), hex.q * 2.17 + hex.r * 3.41);
    }
    if (vortexes) {
      for (const item of vortexes.values()) {
        if (!item.isActive) continue;
        const { x, y } = axialToPixel(item.q, item.r);
        const sx = x + this.offsetX;
        const sy = y + this.offsetY;
        if (!this.isHexInViewport(sx, sy)) continue;
        const level = Math.max(1, Math.floor(Number(item.level) || 1));
        const levelCfg = getVortexLevelConfig(level, { isFast: !!item.isFast }) || {};
        const strength = 0.4 + 0.6 * this._vortexFillLevel(item);
        glow(this, sx, sy, R, this._vortexFillColor(levelCfg), strength, item.q * 2.17 + item.r * 3.41);
      }
    }
    ctx.restore();
  }

  /**
   * Fire display color for this frame. Blackfyre animates; its color is computed at most once
   * per quantized step instead of per hex (and repeats across cycles, so caches stay bounded).
   * @param {string} fireType
   * @returns {string}
   */
  _fireFrameDisplayColor(fireType) {
    if (fireType !== CONFIG.FIRE_TYPE_BLACKFYRE) return getFireTypeDisplayColor(fireType, 0);
    const period = BLACKFYRE_DISPLAY_COLOR_PERIOD_MS;
    const step = Math.floor(((performance.now() % period) / period) * FIRE_BLACKFYRE_COLOR_STEPS);
    if (step !== this._blackfyreColorStep) {
      this._blackfyreColorStep = step;
      this._blackfyreColor = getFireTypeDisplayColor(fireType, (step * period) / FIRE_BLACKFYRE_COLOR_STEPS);
    }
    return this._blackfyreColor;
  }

  /**
   * Per-type look (see _FIRE_TIER_*), scaled by CONFIG.FIRE_TIER_LOOK_INTENSITY. Rebuilt only
   * when the intensity changes.
   * @param {number} rank - 0 (cinder) … 6 (blackfyre); anything else gets the neutral look
   * @returns {{ speed: number, warble: number, lick: number, coreScale: number, coreAlpha: number, edgeMix: number, rim: number }}
   */
  _getFireTierLook(rank) {
    if (!(rank >= 0 && rank < _FIRE_TIER_SPEED.length)) return _FIRE_LOOK_NEUTRAL;
    const raw = CONFIG.FIRE_TIER_LOOK_INTENSITY;
    const k = Number.isFinite(raw) ? Math.max(0, raw) : 1;
    if (this._fireTierLookK !== k) {
      this._fireTierLookK = k;
      const lerp = (v) => 1 + (v - 1) * k;
      const looks = this._fireTierLooks || (this._fireTierLooks = []);
      for (let i = 0; i < _FIRE_TIER_SPEED.length; i++) {
        looks[i] = {
          speed: lerp(_FIRE_TIER_SPEED[i]),
          warble: lerp(_FIRE_TIER_WARBLE[i]),
          lick: lerp(_FIRE_TIER_LICK[i]),
          coreScale: lerp(_FIRE_TIER_CORE_SCALE[i]),
          coreAlpha: lerp(_FIRE_TIER_CORE_ALPHA[i]),
          edgeMix: _FIRE_TIER_EDGE_MIX[i] * k,
          rim: lerp(_FIRE_TIER_RIM[i]),
        };
      }
    }
    return this._fireTierLooks[rank];
  }

  /**
   * Rim colors derived from a fire color, cached per color (no key strings on the hot path).
   * @param {string} color
   * @returns {{ hot: string, white: string, edge: string|null, edgeMix: number, edgeOpacity: number }}
   */
  _fireColorFx(color) {
    const cache = this._fireColorFxCache || (this._fireColorFxCache = new Map());
    let fx = cache.get(color);
    if (!fx) {
      if (cache.size >= 128) cache.clear();
      fx = {
        hot: this._mixColorTowardWhite(color, 0.45),
        white: this._mixColorTowardWhite(color, 0.9),
        edge: null,
        edgeMix: -1,
        edgeOpacity: -1,
      };
      cache.set(color, fx);
    }
    return fx;
  }

  /**
   * Hex outline color lifted toward white for higher fire tiers.
   * @param {string} color
   * @param {number} mix 0..1
   * @param {number} opacity
   * @returns {string}
   */
  _fireEdgeColor(color, mix, opacity) {
    const fx = this._fireColorFx(color);
    if (fx.edgeMix !== mix || fx.edgeOpacity !== opacity) {
      fx.edgeMix = mix;
      fx.edgeOpacity = opacity;
      fx.edge = this._cachedColorWithOpacity(this._mixColorTowardWhite(color, mix), opacity);
    }
    return fx.edge;
  }

  /**
   * Simple fire: one path per color holding every hex (draining hexes cut at the fill line),
   * then a single fill + stroke. Batches are emptied after drawing.
   * @param {Map<string, number[]>} batches - color → [x, y, level, ...]
   * @param {string[]} colors - colors with entries this frame
   * @param {number} radius
   */
  _flushSimpleFireBatches(batches, colors, radius) {
    const ctx = this.ctx;
    ctx.lineWidth = 2;
    for (let c = 0; c < colors.length; c++) {
      const batch = batches.get(colors[c]);
      ctx.beginPath();
      for (let i = 0; i < batch.length; i += 3) {
        this._traceSimpleFireHex(batch[i], batch[i + 1], radius, batch[i + 2]);
      }
      const fill = this._cachedColorWithOpacity(colors[c], 0.75);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = fill;
      ctx.stroke();
      batch.length = 0;
    }
  }

  /**
   * Append a hex (bottom `level` of it, when draining) to the current path. The hex is convex,
   * so cutting it at y = fillY is a single Sutherland–Hodgman pass with no clip and no allocs.
   */
  _traceSimpleFireHex(x, y, r, level) {
    if (level <= 0) return;
    const ctx = this.ctx;
    if (level >= 0.9995) {
      ctx.moveTo(x + r * _HEX_OUTLINE_COS[0], y + r * _HEX_OUTLINE_SIN[0]);
      for (let v = 1; v < 6; v++) ctx.lineTo(x + r * _HEX_OUTLINE_COS[v], y + r * _HEX_OUTLINE_SIN[v]);
      ctx.closePath();
      return;
    }
    const fillY = y + r - r * 2 * level;
    let started = false;
    for (let v = 0; v < 6; v++) {
      const w = v === 5 ? 0 : v + 1;
      const ax = x + r * _HEX_OUTLINE_COS[v];
      const ay = y + r * _HEX_OUTLINE_SIN[v];
      const by = y + r * _HEX_OUTLINE_SIN[w];
      const aIn = ay >= fillY;
      if (aIn) {
        if (started) ctx.lineTo(ax, ay);
        else ctx.moveTo(ax, ay);
        started = true;
      }
      if (aIn !== (by >= fillY)) {
        const bx = x + r * _HEX_OUTLINE_COS[w];
        const ix = ax + ((bx - ax) * (fillY - ay)) / (by - ay);
        if (started) ctx.lineTo(ix, fillY);
        else ctx.moveTo(ix, fillY);
        started = true;
      }
    }
    if (started) ctx.closePath();
  }

  /**
   * Draw a hexagon that "drains" from top to bottom (for tower health)
   * @param {number} x - Center x coordinate
   * @param {number} y - Center y coordinate
   * @param {string} fillColor - Fill color
   * @param {string} strokeColor - Stroke color
   * @param {number} fillLevel - Fill level (1.0 = full, 0.0 = empty)
   */
  drawDrainingHex(x, y, fillColor, strokeColor, fillLevel) {
    const vertices = getHexVertices(x, y);
    
    // Calculate the height of the hex
    const hexHeight = CONFIG.HEX_RADIUS * 2;
    const fillHeight = hexHeight * fillLevel;
    
    // Y position where the fill level is (from top down)
    const fillY = y - CONFIG.HEX_RADIUS;
    
    // Draw the filled portion using clipping
    this.ctx.save();
    
    // Create clipping rectangle for the filled area (top portion)
    this.ctx.beginPath();
    this.ctx.rect(x - CONFIG.HEX_RADIUS * 2, fillY, CONFIG.HEX_RADIUS * 4, fillHeight);
    this.ctx.clip();
    
    // Draw the hex (will be clipped)
    this.ctx.beginPath();
    this.ctx.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
      this.ctx.lineTo(vertices[i].x, vertices[i].y);
    }
    this.ctx.closePath();
    
    this.ctx.fillStyle = fillColor;
    this.ctx.fill();
    this.ctx.strokeStyle = strokeColor;
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
    
    this.ctx.restore();
  }

  /**
   * Draw a hexagon that "drains" from bottom to top (for fire)
   * @param {number} x - Center x coordinate
   * @param {number} y - Center y coordinate
   * @param {string} color - Fire color
   * @param {number} fillLevel - Fill level (1.0 = full, 0.0 = empty)
   */
  drawDrainingFireHex(x, y, color, fillLevel) {
    // Use default animation key based on position
    const animationKey = `${x.toFixed(0)},${y.toFixed(0)}`;
    this.drawDrainingFireHexWithKey(x, y, color, fillLevel, animationKey, 0);
  }

  /**
   * Draw a draining fire hex with a custom animation key (to avoid interference between overlapping elements)
   * @param {number} x - Center x coordinate
   * @param {number} y - Center y coordinate
   * @param {string} color - Fill color
   * @param {number} fillLevel - Fill level (0.0 to 1.0)
   * @param {string} animationKey - Unique animation key to prevent interference
   * @param {number} inset - Optional inset in pixels to show underlying hex border (default: 0)
   * @param {number} [opacity=0.75]
   * @param {number} [hotCoreAlphaMult=1] — scales white-hot core opacity (blackfyre uses 0.5)
   */
  drawDrainingFireHexWithKey(x, y, color, fillLevel, animationKey, inset = 0, opacity = 0.75, hotCoreAlphaMult = 1) {
    // Use inset to show underlying hex border and color
    const fireRadius = CONFIG.HEX_RADIUS - inset;

    // Clamp fillLevel to valid range
    const clampedFillLevel = fillLevel < 0 ? 0 : (fillLevel > 1 ? 1 : fillLevel);

    // Get smoothly animated fill level
    const smoothFillLevel = this.getAnimatedValue(animationKey, clampedFillLevel, this.deltaTime || 0.016);

    // Resolve color + opacity once (memoized).
    const colorWithOpacity = this._cachedColorWithOpacity(color, opacity);

    // Organic edge warble for burning fires / vortex fills (not town grove, not reduced mode).
    const useOrganic =
      !this.isSimplifiedFireVisualsEnabled() &&
      (typeof animationKey === 'string') &&
      (animationKey.startsWith('fire-') || animationKey.startsWith('vortex-'));

    // Common-case fast path: fire is "full" (no drain to clip). Skips the save/clip/restore
    // overhead. At hundreds of burning hexes per frame this is ~4 fewer canvas state ops per fire.
    const isFull = smoothFillLevel >= 0.9995;

    const look = this._fireLook;
    const strokeColor = inset === 0
      ? 'rgba(255, 255, 255, 0.125)'
      : (useOrganic && look && look.edgeMix > 0 ? this._fireEdgeColor(color, look.edgeMix, opacity) : colorWithOpacity);

    if (!isFull && useOrganic && this._fireClipFree !== false) {
      this._drawDrainingOrganicFireHex(
        x, y, fireRadius, smoothFillLevel, animationKey, color, colorWithOpacity,
        strokeColor, opacity, hotCoreAlphaMult
      );
      return;
    }

    if (!isFull) {
      const hexHeight = fireRadius * 2;
      const fillHeight = hexHeight * smoothFillLevel;
      const fillY = y + fireRadius - fillHeight;

      this.ctx.save();
      this.ctx.beginPath();
      if (useOrganic) {
        // Same save/clip/restore as the rect. A short polyline (no allocs) instead of a
        // flat scissor, and only while a fire is actually draining.
        this._traceWavyFireClip(x, fireRadius, fillY, fillY + fillHeight + fireRadius, animationKey);
      } else {
        this.ctx.rect(x - fireRadius * 2, fillY, fireRadius * 4, fillHeight + fireRadius);
      }
      this.ctx.clip();
    }

    if (useOrganic) {
      this._pathOrganicFireHex(x, y, fireRadius, animationKey);
    } else {
      const vertices = getHexVertices(x, y, fireRadius);
      this.ctx.beginPath();
      this.ctx.moveTo(vertices[0].x, vertices[0].y);
      for (let i = 1; i < vertices.length; i++) {
        this.ctx.lineTo(vertices[i].x, vertices[i].y);
      }
      this.ctx.closePath();
    }

    this.ctx.fillStyle = colorWithOpacity;
    this.ctx.fill();

    // Border while current path is still the fire hex (hot core must come after stroke).
    this.ctx.strokeStyle = strokeColor;
    this.ctx.lineWidth = 2;
    this.ctx.stroke();

    // Soft hot core on top of the fill (full organic visuals only).
    // Full fires pattern-fill the core through the hex path just drawn: the sprite is ~4x the
    // hex's area, so an unclipped drawImage overdraws (and blooms onto) neighboring hexes.
    // Partial fires are already wave-clipped; also clip to the hex path so the core can't
    // paint a wavy slab outside the fire. Fill is already committed, so this doesn't eat
    // the fill's antialiased edge. No extra path build.
    if (useOrganic) {
      if (isFull) {
        this._fillFireInterior(x, y, fireRadius, animationKey, color, opacity, hotCoreAlphaMult);
      } else {
        this.ctx.clip();
        this._drawFireHotCore(x, y, fireRadius, animationKey, color, opacity, hotCoreAlphaMult);
      }
    }

    if (!isFull) {
      this.ctx.restore();
      // Rim is drawn after the fill clip so the hot tips can stick up into the
      // unburned part of the hex. Still clipped to the fire hex itself.
      if (useOrganic) {
        this._strokeFireLickRim(x, y, fireRadius, animationKey, color);
      }
    }
  }

  /**
   * Phase seed from animation keys like `fire-3,-1` / `vortex-2,4`.
   * @param {string} animationKey
   * @returns {number}
   */
  _firePhaseFromKey(animationKey) {
    const cache = this._firePhaseCache || (this._firePhaseCache = new Map());
    let phase = cache.get(animationKey);
    if (phase !== undefined) return phase;
    const m = /(-?\d+)\s*,\s*(-?\d+)/.exec(animationKey || '');
    phase = m ? Number(m[1]) * 2.17 + Number(m[2]) * 3.41 : 0;
    if (cache.size >= 4096) cache.clear();
    cache.set(animationKey, phase);
    return phase;
  }

  /**
   * Shared clock for organic fire edges and the extinguish edge.
   * @param {string} animationKey
   * @returns {{ phase: number, t1: number, t2: number }}
   */
  _fireOrganicClock(animationKey) {
    const phase = this._firePhaseFromKey(animationKey);
    const time = (this.flashAnimationTime || 0) * (this._fireLook ? this._fireLook.speed : 1);
    // Shared scratch: every caller destructures immediately.
    const c = this._fireClockScratch || (this._fireClockScratch = { phase: 0, t1: 0, t2: 0 });
    // Prior flame-speed × 1.5; warble amplitude halved
    c.phase = phase;
    c.t1 = time * 10.8 + phase;
    c.t2 = time * 15.6 + phase * 1.37;
    return c;
  }

  /**
   * Build the draining-fire top edge: sharp, uneven tongues instead of a smooth wave.
   * Squared sine keeps each lick low most of the time, then snaps tall — flicker, not slosh.
   * Points are x-monotone so the clip stays a simple polygon. No allocations.
   * @param {number} x
   * @param {number} radius
   * @param {number} fillY
   * @param {string} animationKey
   * @returns {{ left: number, right: number }}
   */
  _buildFireLickEdge(x, radius, fillY, animationKey) {
    const xs = this._fireLickX;
    const ys = this._fireLickY;
    const spans = this._fireLickSpan;
    const { phase, t1, t2 } = this._fireOrganicClock(animationKey);
    this._fireLickKey = animationKey;

    const leanSign = Math.sin(phase) >= 0 ? 1 : -1;
    const nudge = radius * 0.03 * Math.sin(phase * 1.7);
    const lickAmp = this._fireLook ? this._fireLook.lick : 1;
    const half = radius * 1.15;
    const left = x - half;
    const right = x + half;

    let n = 0;
    let spanCount = 0;
    xs[n] = left;
    ys[n] = fillY;
    n++;

    const lickCount = _LICK_X.length;
    for (let k = 0; k < lickCount; k++) {
      const hw = radius * _LICK_W[k];
      // Two fast clocks on opposite timers, plus a slow gust unique to this tongue.
      // They beat against each other, so height and timing don't repeat as a wave.
      const s1 = Math.sin(((k & 1) ? t2 : t1) * _LICK_SPD[k] + _LICK_PH[k] + phase * (1.1 + k * 0.13));
      const s2 = Math.sin(((k & 1) ? t1 : t2) * _LICK_SPD2[k] + _LICK_PH[k] * 1.7 + k);
      const gust = Math.sin(t1 * _LICK_GUST[k] + _LICK_PH[k] * 2.1 + phase * 0.47);
      const flick = 0.5 + 0.5 * s1;
      const flick2 = 0.5 + 0.5 * s2;
      const gate = 0.5 + 0.5 * gust;
      // Squared terms sit low, then snap tall when the clocks line up.
      const energy = flick * flick * (0.22 + 0.78 * flick2) * (0.18 + 0.82 * gate * gate);
      const h = radius * lickAmp * _LICK_AMP[k] * (_LICK_FLOOR[k] + 0.92 * energy);
      // Drift each tongue a little so neighboring hexes don't share a silhouette.
      const cx = x + nudge + radius * _LICK_X[k] + hw * 0.22 * gust;

      const xL = cx - hw;
      const xR = cx + hw;
      const width = xR - xL;
      const tipFrac = Math.max(0.22, Math.min(0.62, 0.40 + 0.18 * leanSign * _LICK_LEAN[k] * (0.65 + 0.35 * gust)));
      const tipX = xL + width * tipFrac;
      const tipY = fillY - h;
      const kneeLX = xL + (tipX - xL) * 0.58;
      const kneeLY = fillY - h * 0.4;

      // Sharp bite below the fill line so the gap isn't a flat waterline.
      if (k > 0) {
        const prevX = xs[n - 1];
        const bite = radius * (0.055 + 0.02 * Math.sin(t2 * 0.6 + k));
        xs[n] = (prevX + xL) * 0.5;
        ys[n] = fillY + bite;
        n++;
      }

      const spanStart = n;
      xs[n] = xL; ys[n] = fillY; n++;
      xs[n] = kneeLX; ys[n] = kneeLY; n++;
      xs[n] = tipX; ys[n] = tipY; n++;

      if (_LICK_FORK[k]) {
        const forkFrac = Math.min(0.84, tipFrac + 0.3);
        const forkX = xL + width * forkFrac;
        const saddleX = (tipX + forkX) * 0.5;
        const forkMix = 0.5 + 0.5 * s2;
        const forkH = h * (0.12 + 0.72 * forkMix * forkMix);
        const kneeRX = forkX + (xR - forkX) * 0.42;
        xs[n] = saddleX; ys[n] = fillY - forkH * 0.38; n++;
        xs[n] = forkX; ys[n] = fillY - forkH; n++;
        xs[n] = kneeRX; ys[n] = fillY - forkH * 0.4; n++;
      } else {
        xs[n] = tipX + (xR - tipX) * 0.52;
        ys[n] = fillY - h * 0.36;
        n++;
      }
      xs[n] = xR; ys[n] = fillY; n++;
      spans[spanCount * 2] = spanStart;
      spans[spanCount * 2 + 1] = n - 1;
      spanCount++;
    }

    xs[n] = right;
    ys[n] = fillY;
    n++;
    this._fireLickCount = n;
    this._fireLickSpanCount = spanCount;
    return { left, right };
  }

  /**
   * Clip path for a draining fire. Tongues only rise off the fill line (plus a few
   * sharp downward bites), so the edge reads as flames instead of a liquid surface.
   * No allocations. Only used while a fire is actually draining.
   * @param {number} x
   * @param {number} radius
   * @param {number} fillY
   * @param {number} bottom
   * @param {string} animationKey
   */
  _traceWavyFireClip(x, radius, fillY, bottom, animationKey) {
    const { left, right } = this._buildFireLickEdge(x, radius, fillY, animationKey);
    const xs = this._fireLickX;
    const ys = this._fireLickY;
    const n = this._fireLickCount;
    const ctx = this.ctx;
    ctx.moveTo(left, bottom);
    for (let i = 0; i < n; i++) ctx.lineTo(xs[i], ys[i]);
    ctx.lineTo(right, bottom);
    ctx.closePath();
  }

  /**
   * Hot rim along each flame tongue. Drawn outside the fill clip so the bright
   * tips can extend above the fire. One path, two strokes — no per-frame allocs.
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} animationKey
   * @param {string} color
   */
  _strokeFireLickRim(x, y, radius, animationKey, color) {
    const nSpans = this._fireLickSpanCount;
    if (nSpans <= 0 || this._fireLickKey !== animationKey) return;

    const ctx = this.ctx;
    const xs = this._fireLickX;
    const ys = this._fireLickY;
    const spans = this._fireLickSpan;
    const fx = this._fireColorFx(color);
    const rim = this._fireLook ? this._fireLook.rim : 1;

    ctx.save();
    this._pathOrganicFireHex(x, y, radius, animationKey);
    ctx.clip();
    ctx.beginPath();
    for (let s = 0; s < nSpans; s++) {
      const a = spans[s * 2];
      const b = spans[s * 2 + 1];
      ctx.moveTo(xs[a], ys[a]);
      for (let i = a + 1; i <= b; i++) ctx.lineTo(xs[i], ys[i]);
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';
    ctx.strokeStyle = fx.hot;
    ctx.globalAlpha = Math.min(1, 0.55 * rim);
    ctx.miterLimit = 3;
    ctx.lineWidth = Math.max(1.25, radius * 0.055);
    ctx.stroke();
    // Thin core. A high miter lets the tip needle a few pixels past the fill.
    ctx.strokeStyle = fx.white;
    ctx.globalAlpha = Math.min(1, 0.8 * rim);
    ctx.miterLimit = 6;
    ctx.lineWidth = Math.max(0.75, radius * 0.026);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Partial organic fire with no ctx.clip(): the flattened hex is cut to the lick edge in JS,
   * so the fill, outline, hot core and rim are all plain draws.
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {number} level - smoothed fill level, below 1
   * @param {string} animationKey
   * @param {string} color - base fire color (hot core / rim palette)
   * @param {string} fillColor
   * @param {string} strokeColor
   * @param {number} opacity
   * @param {number} hotCoreAlphaMult
   */
  _drawDrainingOrganicFireHex(x, y, radius, level, animationKey, color, fillColor, strokeColor, opacity, hotCoreAlphaMult) {
    const ctx = this.ctx;
    const fillY = y + radius - radius * 2 * level;
    this._buildFireLickEdge(x, radius, fillY, animationKey);
    this._flattenOrganicFireHex(x, y, radius, animationKey);
    // Faint full-hex tint so the remaining fraction reads at a glance (burning hexes only, not vortexes).
    const ghostAlpha = CONFIG.FIRE_DRAIN_GHOST_ALPHA;
    if (this._fireLook && ghostAlpha > 0) {
      const px = this._fireHexPolyX;
      const py = this._fireHexPolyY;
      const pn = 6 * FIRE_HEX_FLATTEN_SEGS;
      ctx.beginPath();
      ctx.moveTo(px[0], py[0]);
      for (let i = 1; i < pn; i++) ctx.lineTo(px[i], py[i]);
      ctx.closePath();
      ctx.fillStyle = this._cachedColorWithOpacity(this._fireColorFx(color).hot, ghostAlpha);
      ctx.fill();
    }
    const n = this._clipFireHexToLick();
    if (n >= 3) {
      this._traceFireClipPolygon(n);
      ctx.fillStyle = fillColor;
      ctx.fill();
      // Only the hex-outline part of the cut shape is stroked; the clip used to cut the
      // outline stroke at the lick edge too.
      this._traceFireClipOutline(n);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      this._traceFireClipPolygon(n);
      this._fillFireInterior(x, y, radius, animationKey, color, opacity, hotCoreAlphaMult);
    }
    this._strokeFireLickRimCut(animationKey, radius, color);
  }

  /**
   * Index of the lick-edge segment containing X (largest i with x[i] <= X, clamped).
   * @param {number} X
   * @returns {number}
   */
  _fireLickSegAt(X) {
    const xs = this._fireLickX;
    let lo = 0;
    let hi = this._fireLickCount - 2;
    if (hi <= 0 || X <= xs[0]) return 0;
    if (X >= xs[hi]) return hi;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (xs[mid] <= X) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /**
   * Lick-edge height at X (the edge is x-monotone).
   * @param {number} X
   * @returns {number}
   */
  _fireLickYAt(X) {
    const xs = this._fireLickX;
    const ys = this._fireLickY;
    const i = this._fireLickSegAt(X);
    const x0 = xs[i];
    const x1 = xs[i + 1];
    if (!(x1 > x0)) return ys[i];
    let t = (X - x0) / (x1 - x0);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return ys[i] + t * (ys[i + 1] - ys[i]);
  }

  /**
   * Cut the flattened fire hex (_fireHexPolyX/Y) to the region below the lick edge.
   * Hex edges are split at every lick breakpoint, so the signed distance to the edge is
   * linear on each piece and crossings are exact. Where the outline leaves the region,
   * the result follows the lick edge back to the re-entry point.
   * Output: _fireClipOX/OY, with _fireClipOnHex marking which segments are hex outline.
   * @returns {number} point count (0 when nothing of the hex is below the edge)
   */
  _clipFireHexToLick() {
    const px = this._fireHexPolyX;
    const py = this._fireHexPolyY;
    const pn = 6 * FIRE_HEX_FLATTEN_SEGS;
    const lx = this._fireLickX;
    const ly = this._fireLickY;
    const ln = this._fireLickCount;
    const qx = this._fireClipQX;
    const qy = this._fireClipQY;
    const qg = this._fireClipQG;
    const qSplit = this._fireClipQSplit;
    const qMax = qx.length;
    let qn = 0;

    for (let i = 0; i < pn && qn < qMax; i++) {
      const ax = px[i];
      const ay = py[i];
      const j = i + 1 === pn ? 0 : i + 1;
      const bx = px[j];
      const by = py[j];
      qx[qn] = ax;
      qy[qn] = ay;
      qg[qn] = ay - this._fireLickYAt(ax);
      qSplit[qn] = 0;
      qn++;
      if (bx > ax) {
        for (let k = this._fireLickSegAt(ax) + 1; k < ln && lx[k] < bx && qn < qMax; k++) {
          if (lx[k] <= ax) continue;
          const yy = ay + ((lx[k] - ax) / (bx - ax)) * (by - ay);
          qx[qn] = lx[k];
          qy[qn] = yy;
          qg[qn] = yy - ly[k];
          qSplit[qn] = 1;
          qn++;
        }
      } else if (bx < ax) {
        for (let k = this._fireLickSegAt(ax); k >= 0 && lx[k] > bx && qn < qMax; k--) {
          if (lx[k] >= ax) continue;
          const yy = ay + ((lx[k] - ax) / (bx - ax)) * (by - ay);
          qx[qn] = lx[k];
          qy[qn] = yy;
          qg[qn] = yy - ly[k];
          qSplit[qn] = 1;
          qn++;
        }
      }
    }

    let s = -1;
    for (let i = 0; i < qn; i++) {
      if (qg[i] >= 0) {
        s = i;
        break;
      }
    }
    if (s < 0) return 0;

    const ox = this._fireClipOX;
    const oy = this._fireClipOY;
    const onHex = this._fireClipOnHex;
    const oMax = ox.length - 1;
    let n = 0;
    ox[0] = qx[s];
    oy[0] = qy[s];
    n = 1;
    let exitX = 0;
    for (let c = 0; c < qn && n < oMax; c++) {
      const i = (s + c) % qn;
      const j = (i + 1) % qn;
      const gi = qg[i];
      const gj = qg[j];
      if (gi >= 0) {
        if (gj >= 0) {
          // Split points inside the region sit on a straight segment; skipping them is exact.
          if (j !== s && !qSplit[j]) {
            onHex[n - 1] = 1;
            ox[n] = qx[j];
            oy[n] = qy[j];
            n++;
          }
        } else {
          const t = gi / (gi - gj);
          onHex[n - 1] = 1;
          ox[n] = qx[i] + t * (qx[j] - qx[i]);
          oy[n] = qy[i] + t * (qy[j] - qy[i]);
          exitX = ox[n];
          n++;
        }
      } else if (gj >= 0) {
        const t = gi / (gi - gj);
        const bxp = qx[i] + t * (qx[j] - qx[i]);
        const byp = qy[i] + t * (qy[j] - qy[i]);
        if (bxp > exitX) {
          for (let k = this._fireLickSegAt(exitX) + 1; k < ln && lx[k] < bxp && n < oMax; k++) {
            if (lx[k] <= exitX) continue;
            onHex[n - 1] = 0;
            ox[n] = lx[k];
            oy[n] = ly[k];
            n++;
          }
        } else {
          for (let k = this._fireLickSegAt(exitX); k >= 0 && lx[k] > bxp && n < oMax; k--) {
            if (lx[k] >= exitX) continue;
            onHex[n - 1] = 0;
            ox[n] = lx[k];
            oy[n] = ly[k];
            n++;
          }
        }
        onHex[n - 1] = 0;
        ox[n] = bxp;
        oy[n] = byp;
        n++;
        if (j !== s && n < oMax) {
          onHex[n - 1] = 1;
          ox[n] = qx[j];
          oy[n] = qy[j];
          n++;
        }
      }
    }
    onHex[n - 1] = 1;
    return n;
  }

  /** @param {number} n - point count from _clipFireHexToLick */
  _traceFireClipPolygon(n) {
    const ctx = this.ctx;
    const ox = this._fireClipOX;
    const oy = this._fireClipOY;
    ctx.beginPath();
    ctx.moveTo(ox[0], oy[0]);
    for (let i = 1; i < n; i++) ctx.lineTo(ox[i], oy[i]);
    ctx.closePath();
  }

  /**
   * Hex-outline runs of the cut shape (skips the lick-edge segments).
   * @param {number} n - point count from _clipFireHexToLick
   */
  _traceFireClipOutline(n) {
    const ctx = this.ctx;
    const ox = this._fireClipOX;
    const oy = this._fireClipOY;
    const onHex = this._fireClipOnHex;
    ctx.beginPath();
    let start = -1;
    for (let k = 0; k < n; k++) {
      if (!onHex[k]) {
        start = k;
        break;
      }
    }
    if (start < 0) {
      ctx.moveTo(ox[0], oy[0]);
      for (let i = 1; i < n; i++) ctx.lineTo(ox[i], oy[i]);
      ctx.closePath();
      return;
    }
    let drawing = false;
    for (let step = 1; step <= n; step++) {
      const k = (start + step) % n;
      if (onHex[k]) {
        if (!drawing) {
          ctx.moveTo(ox[k], oy[k]);
          drawing = true;
        }
        const j = k + 1 === n ? 0 : k + 1;
        ctx.lineTo(ox[j], oy[j]);
      } else {
        drawing = false;
      }
    }
  }

  /**
   * Even-odd test against the flattened fire hex.
   * @param {number} X
   * @param {number} Y
   * @returns {boolean}
   */
  _insideFireHexPoly(X, Y) {
    // Wobble keeps the outline between ~0.78r and ~1.07r from the center.
    const dx = X - this._fireHexPolyCX;
    const dy = Y - this._fireHexPolyCY;
    const d2 = dx * dx + dy * dy;
    if (d2 < this._fireHexPolyIn2) return true;
    if (d2 > this._fireHexPolyOut2) return false;
    const px = this._fireHexPolyX;
    const py = this._fireHexPolyY;
    const n = 6 * FIRE_HEX_FLATTEN_SEGS;
    let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = py[i];
      const yj = py[j];
      if ((yi > Y) !== (yj > Y) && X < ((px[j] - px[i]) * (Y - yi)) / (yj - yi) + px[i]) {
        inside = !inside;
      }
    }
    return inside;
  }

  /**
   * Where segment (inside point → outside point) leaves the fire hex. Writes _fireEdgeX/Y.
   */
  _fireHexExitPoint(inX, inY, outX, outY) {
    let ax = inX, ay = inY, bx = outX, by = outY;
    for (let it = 0; it < 10; it++) {
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5;
      if (this._insideFireHexPoly(mx, my)) {
        ax = mx;
        ay = my;
      } else {
        bx = mx;
        by = my;
      }
    }
    this._fireEdgeX = ax;
    this._fireEdgeY = ay;
  }

  /**
   * Hot rim along each flame tongue, cut to the flattened fire hex in JS (no clip).
   * Uses the lick polyline and hex outline from the current _drawDrainingOrganicFireHex call.
   * @param {string} animationKey
   * @param {number} radius
   * @param {string} color
   */
  _strokeFireLickRimCut(animationKey, radius, color) {
    const nSpans = this._fireLickSpanCount;
    if (nSpans <= 0 || this._fireLickKey !== animationKey) return;

    const ctx = this.ctx;
    const xs = this._fireLickX;
    const ys = this._fireLickY;
    const spans = this._fireLickSpan;
    ctx.beginPath();
    let any = false;
    for (let s = 0; s < nSpans; s++) {
      const a = spans[s * 2];
      const b = spans[s * 2 + 1];
      let x0 = xs[a];
      let y0 = ys[a];
      let in0 = this._insideFireHexPoly(x0, y0);
      if (in0) ctx.moveTo(x0, y0);
      for (let i = a + 1; i <= b; i++) {
        const x1 = xs[i];
        const y1 = ys[i];
        const in1 = this._insideFireHexPoly(x1, y1);
        if (in0 && in1) {
          ctx.lineTo(x1, y1);
          any = true;
        } else if (in0) {
          this._fireHexExitPoint(x0, y0, x1, y1);
          ctx.lineTo(this._fireEdgeX, this._fireEdgeY);
          any = true;
        } else if (in1) {
          this._fireHexExitPoint(x1, y1, x0, y0);
          ctx.moveTo(this._fireEdgeX, this._fireEdgeY);
          ctx.lineTo(x1, y1);
          any = true;
        } else {
          const mx = (x0 + x1) * 0.5;
          const my = (y0 + y1) * 0.5;
          if (this._insideFireHexPoly(mx, my)) {
            this._fireHexExitPoint(mx, my, x0, y0);
            ctx.moveTo(this._fireEdgeX, this._fireEdgeY);
            ctx.lineTo(mx, my);
            this._fireHexExitPoint(mx, my, x1, y1);
            ctx.lineTo(this._fireEdgeX, this._fireEdgeY);
            any = true;
          }
        }
        x0 = x1;
        y0 = y1;
        in0 = in1;
      }
    }
    if (!any) return;

    const fx = this._fireColorFx(color);
    const rim = this._fireLook ? this._fireLook.rim : 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';
    ctx.strokeStyle = fx.hot;
    ctx.globalAlpha = Math.min(1, 0.55 * rim);
    ctx.miterLimit = 3;
    ctx.lineWidth = Math.max(1.25, radius * 0.055);
    ctx.stroke();
    ctx.strokeStyle = fx.white;
    ctx.globalAlpha = Math.min(1, 0.8 * rim);
    ctx.miterLimit = 6;
    ctx.lineWidth = Math.max(0.75, radius * 0.026);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Build a warped fire hex path (radial vertex wobble + mid-edge bulges via quadratic curves).
   * Writes into scratch buffers — zero GC per call.
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} animationKey
   */
  _pathOrganicFireHex(x, y, radius, animationKey) {
    this._computeOrganicFireHex(x, y, radius, animationKey);
    const vx = this._fireVertX;
    const vy = this._fireVertY;
    const mx = this._fireMidX;
    const my = this._fireMidY;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(vx[0], vy[0]);
    for (let i = 0; i < 6; i++) {
      const next = (i + 1) % 6;
      ctx.quadraticCurveTo(mx[i], my[i], vx[next], vy[next]);
    }
    ctx.closePath();
  }

  /**
   * Same outline as _pathOrganicFireHex, flattened into _fireHexPolyX/Y
   * (FIRE_HEX_FLATTEN_SEGS points per edge, starting at each vertex).
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} animationKey
   */
  _flattenOrganicFireHex(x, y, radius, animationKey) {
    this._computeOrganicFireHex(x, y, radius, animationKey);
    const vx = this._fireVertX;
    const vy = this._fireVertY;
    const mx = this._fireMidX;
    const my = this._fireMidY;
    const px = this._fireHexPolyX;
    const py = this._fireHexPolyY;
    const segs = FIRE_HEX_FLATTEN_SEGS;
    this._fireHexPolyCX = x;
    this._fireHexPolyCY = y;
    this._fireHexPolyIn2 = (radius * 0.76) * (radius * 0.76);
    this._fireHexPolyOut2 = (radius * 1.1) * (radius * 1.1);
    let n = 0;
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const ax = vx[i], ay = vy[i];
      const cx = mx[i], cy = my[i];
      const bx = vx[j], by = vy[j];
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        const u = 1 - t;
        px[n] = u * u * ax + 2 * u * t * cx + t * t * bx;
        py[n] = u * u * ay + 2 * u * t * cy + t * t * by;
        n++;
      }
    }
  }

  /**
   * Fill _fireVertX/Y (wobbled vertices) and _fireMidX/Y (quadratic control points).
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} animationKey
   */
  _computeOrganicFireHex(x, y, radius, animationKey) {
    const { t1, t2 } = this._fireOrganicClock(animationKey);

    const vx = this._fireVertX;
    const vy = this._fireVertY;
    const mx = this._fireMidX;
    const my = this._fireMidY;

    const warble = this._fireLook ? this._fireLook.warble : 1;

    // Vertices: breathe in/out along radial direction (keeps shape hex-like but alive)
    for (let i = 0; i < 6; i++) {
      const radial =
        1 +
        warble * (0.025 * Math.sin(t1 + i * 1.73) + 0.016 * Math.sin(t2 + i * 2.41));
      vx[i] = x + radius * _FIRE_HEX_COS[i] * radial;
      vy[i] = y + radius * _FIRE_HEX_SIN[i] * radial;
    }

    // Mid-edge control points: bulge outward / inward for organic flame tongues
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const midX = (vx[i] + vx[j]) * 0.5;
      const midY = (vy[i] + vy[j]) * 0.5;
      let nx = midX - x;
      let ny = midY - y;
      const nlen = Math.hypot(nx, ny) || 1;
      nx /= nlen;
      ny /= nlen;
      const bulge =
        radius * warble * (0.03 * Math.sin(t1 * 1.45 + i * 2.05) + 0.02 * Math.cos(t2 + i * 1.6));
      mx[i] = midX + nx * bulge;
      my[i] = midY + ny * bulge;
    }
  }

  /**
   * Status-rim path. Same clock and scratch buffers as the fire hex, with a rounder
   * mid-edge bulge so the outline reads as a soft ring instead of a straight hex.
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} animationKey
   */
  _pathOrganicStatusHex(x, y, radius, animationKey) {
    const { t1, t2 } = this._fireOrganicClock(animationKey);

    const vx = this._fireVertX;
    const vy = this._fireVertY;
    const mx = this._fireMidX;
    const my = this._fireMidY;

    for (let i = 0; i < 6; i++) {
      const radial =
        1 +
        0.03 * Math.sin(t1 + i * 1.73) +
        0.02 * Math.sin(t2 + i * 2.41);
      vx[i] = x + radius * _FIRE_HEX_COS[i] * radial;
      vy[i] = y + radius * _FIRE_HEX_SIN[i] * radial;
    }

    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const midX = (vx[i] + vx[j]) * 0.5;
      const midY = (vy[i] + vy[j]) * 0.5;
      let nx = midX - x;
      let ny = midY - y;
      const nlen = Math.hypot(nx, ny) || 1;
      nx /= nlen;
      ny /= nlen;
      const bulge =
        radius * (0.05 * Math.sin(t1 * 1.45 + i * 2.05) + 0.034 * Math.cos(t2 + i * 1.6));
      mx[i] = midX + nx * bulge;
      my[i] = midY + ny * bulge;
    }

    const ctx = this.ctx;
    const k = STATUS_RIM_CORNER;
    ctx.beginPath();
    ctx.moveTo(
      vx[0] + (vx[1] - vx[0]) * k,
      vy[0] + (vy[1] - vy[0]) * k
    );
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const m = (j + 1) % 6;
      ctx.quadraticCurveTo(
        mx[i],
        my[i],
        vx[i] + (vx[j] - vx[i]) * (1 - k),
        vy[i] + (vy[j] - vy[i]) * (1 - k)
      );
      ctx.quadraticCurveTo(
        vx[j],
        vy[j],
        vx[j] + (vx[m] - vx[j]) * k,
        vy[j] + (vy[m] - vy[j]) * k
      );
    }
    ctx.closePath();
  }

  /**
   * Stroke the current status-rim buffers as a continuous hue. Each side is the bowed
   * edge plus the rounded corner, split into short lines that sample a pre-baked ring
   * so neighboring colors blend instead of swapping in one step. Gleam is a bright
   * patch chasing the same lap. No allocations.
   * @param {string[]} ring
   * @param {number} lap 0..1
   * @param {number} width
   * @param {number} wobbleT
   * @param {string|null} gleamStyle
   * @param {number} alpha
   * @param {number} hueShift 0..1, added to the lap so an inner ribbon can sit on another hue
   * @param {number|null} [edgeMask] Bitmask of edges 0–5. Null or 0x3f strokes the full rim.
   */
  _strokeStatusBorderBands(ring, lap, width, wobbleT, gleamStyle, alpha, hueShift, edgeMask = null) {
    const ctx = this.ctx;
    const vx = this._fireVertX;
    const vy = this._fireVertY;
    const mx = this._fireMidX;
    const my = this._fireMidY;
    const stops = ring.length;
    const steps = STATUS_RIM_STEPS;
    const k = STATUS_RIM_CORNER;
    const gleamWindow = 1.35 / 12;

    // Butt caps so the short samples meet flush. Round caps would bead at every joint.
    ctx.lineCap = 'butt';
    ctx.globalAlpha = alpha;
    if (edgeMask === 0x3f) edgeMask = null;

    for (let i = 0; i < 6; i++) {
      if (edgeMask != null && (edgeMask & (1 << i)) === 0) continue;
      const j = (i + 1) % 6;
      const m = (j + 1) % 6;
      // Full rims fillet every corner. A partial rim fillets only between two
      // selected edges, and runs out to the vertex where the fire stops.
      const prevOn = edgeMask == null || (edgeMask & (1 << ((i + 5) % 6))) !== 0;
      const nextOn = edgeMask == null || (edgeMask & (1 << j)) !== 0;
      const startK = prevOn ? k : 0;
      const endK = nextOn ? 1 - k : 1;
      const ax = vx[i] + (vx[j] - vx[i]) * startK;
      const ay = vy[i] + (vy[j] - vy[i]) * startK;
      const bx = vx[i] + (vx[j] - vx[i]) * endK;
      const by = vy[i] + (vy[j] - vy[i]) * endK;
      const nax = vx[j] + (vx[m] - vx[j]) * k;
      const nay = vy[j] + (vy[m] - vy[j]) * k;
      const bandWidth = width * (0.8 + 0.2 * Math.sin(wobbleT + i * 1.3));
      ctx.lineWidth = bandWidth;

      const halfCount = nextOn ? 2 : 1;
      for (let half = 0; half < halfCount; half++) {
        const x0 = half === 0 ? ax : bx;
        const y0 = half === 0 ? ay : by;
        const cx = half === 0 ? mx[i] : vx[j];
        const cy = half === 0 ? my[i] : vy[j];
        const x1 = half === 0 ? bx : nax;
        const y1 = half === 0 ? by : nay;
        let px = x0;
        let py = y0;

        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const u = 1 - t;
          const qx = u * u * x0 + 2 * u * t * cx + t * t * x1;
          const qy = u * u * y0 + 2 * u * t * cy + t * t * y1;
          const along = (i * 2 + half + (s - 0.5) / steps) / 12;
          let pos = along + lap + hueShift;
          pos -= Math.floor(pos);
          let idx = (pos * stops) | 0;
          if (idx >= stops) idx = 0;

          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(qx, qy);
          ctx.strokeStyle = ring[idx];
          ctx.stroke();

          if (gleamStyle) {
            let delta = Math.abs(along - lap);
            if (delta > 0.5) delta = 1 - delta;
            const gleam = 1 - delta / gleamWindow;
            if (gleam > 0.08) {
              ctx.globalAlpha = alpha * gleam;
              ctx.lineWidth = bandWidth * 0.55;
              ctx.strokeStyle = gleamStyle;
              ctx.stroke();
              ctx.globalAlpha = alpha;
              ctx.lineWidth = bandWidth;
            }
          }

          px = qx;
          py = qy;
        }
      }
    }
  }

  /**
   * Stroke the status-rim buffers for a subset of edges. Buffers must already be
   * filled by {@link _pathOrganicStatusHex}. Corners fillet only where both
   * edges are selected; a selected edge meeting an omitted one runs to the vertex.
   * @param {number} edgeMask
   */
  _strokeSelectedOrganicEdges(edgeMask) {
    const ctx = this.ctx;
    const vx = this._fireVertX;
    const vy = this._fireVertY;
    const mx = this._fireMidX;
    const my = this._fireMidY;
    const k = STATUS_RIM_CORNER;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      if ((edgeMask & (1 << i)) === 0) continue;
      const j = (i + 1) % 6;
      const prevOn = (edgeMask & (1 << ((i + 5) % 6))) !== 0;
      const nextOn = (edgeMask & (1 << j)) !== 0;
      const sx = prevOn ? vx[i] + (vx[j] - vx[i]) * k : vx[i];
      const sy = prevOn ? vy[i] + (vy[j] - vy[i]) * k : vy[i];
      ctx.moveTo(sx, sy);
      if (nextOn) {
        const m = (j + 1) % 6;
        ctx.quadraticCurveTo(
          mx[i],
          my[i],
          vx[i] + (vx[j] - vx[i]) * (1 - k),
          vy[i] + (vy[j] - vy[i]) * (1 - k)
        );
        ctx.quadraticCurveTo(
          vx[j],
          vy[j],
          vx[j] + (vx[m] - vx[j]) * k,
          vy[j] + (vy[m] - vy[j]) * k
        );
      } else {
        ctx.quadraticCurveTo(mx[i], my[i], vx[j], vy[j]);
      }
    }
    ctx.stroke();
  }

  /**
   * Soft warbling hex rim. Fire is scarlet / magenta / electric pink; water is electric blue / teal / ice.
   * A wide faint halo, a hue that travels around the rim, and a thinner inner ribbon
   * drifting the other way. Same clock as burning hexes. No gradients or shadowBlur.
   * @param {number} x
   * @param {number} y
   * @param {'fire'|'water'} kind
   * @param {string} animationKey
   * @param {{ clipFillLevel?: number, edgeMask?: number }} [options]
   *   edgeMask bits 0–5 select edges. Omit it (or pass 0x3f) for the full rim.
   */
  drawOrganicStatusBorder(x, y, kind, animationKey, options = {}) {
    const clip = options.clipFillLevel;
    if (clip != null && clip <= 0.001) return;
    const edgeMask = options.edgeMask;
    if (edgeMask != null && (edgeMask & 0x3f) === 0) return;
    const partialEdges = edgeMask != null && (edgeMask & 0x3f) !== 0x3f;

    const radius = CONFIG.HEX_RADIUS;
    const fire = kind !== 'water';
    const soft = fire ? FIRE_STATUS_SOFT : WATER_STATUS_SOFT;
    const body = fire ? FIRE_STATUS_BODY : WATER_STATUS_BODY;
    const core = fire ? FIRE_STATUS_CORE : WATER_STATUS_CORE;
    const gleam = fire ? FIRE_STATUS_GLEAM : WATER_STATUS_GLEAM;

    const ctx = this.ctx;
    const baseAlpha = ctx.globalAlpha;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over';

    if (clip != null && clip < 0.9995) {
      const hexHeight = radius * 2;
      const fillHeight = hexHeight * clip;
      const fillY = y + radius - fillHeight;
      ctx.beginPath();
      ctx.rect(x - radius * 2, fillY, radius * 4, fillHeight + radius);
      ctx.clip();
    }

    const { phase, t1 } = this._fireOrganicClock(animationKey);
    const time = this.flashAnimationTime || 0;
    const breath = 0.9 + 0.1 * Math.sin(time * 1.6 + phase);
    const alpha = baseAlpha * breath;
    const lap = ((time * 0.22 + phase * 0.07) % 1 + 1) % 1;
    const scale = radius / 40;

    // Two halo passes, widest first, so the rim feathers out instead of ending in a hard edge.
    // Color stays put here; the bands on top are what swirl.
    ctx.globalAlpha = alpha;
    this._pathOrganicStatusHex(x, y, radius, animationKey);
    ctx.strokeStyle = soft[0];
    ctx.lineWidth = 13 * scale;
    if (partialEdges) this._strokeSelectedOrganicEdges(edgeMask);
    else ctx.stroke();
    ctx.strokeStyle = soft[2];
    ctx.lineWidth = 8 * scale;
    if (partialEdges) this._strokeSelectedOrganicEdges(edgeMask);
    else ctx.stroke();
    this._strokeStatusBorderBands(body, lap, 4.5 * scale, t1, gleam, alpha, 0, partialEdges ? edgeMask : null);

    // Inner ribbon sits just inside the rim and turns the other way, so the
    // border has more than one hue through its thickness.
    this._pathOrganicStatusHex(x, y, radius * 0.94, animationKey);
    const lapIn = ((0.18 - lap * 0.65) % 1 + 1) % 1;
    this._strokeStatusBorderBands(core, lapIn, 2.2 * scale, t1 + 1.7, null, alpha, 3 / 8, partialEdges ? edgeMask : null);

    ctx.restore();
  }

  /**
   * Soft radial hot-core glow — white-hot center fading into the fire color (no hard circles).
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} animationKey
   * @param {string} color
   * @param {number} opacity
   */
  /**
   * Soft radial hot-core glow — white-hot center fading into the fire color (no hard circles).
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} animationKey
   * @param {string} color
   * @param {number} opacity
   * @param {number} [hotCoreAlphaMult=1] — scales hot-core draw opacity (e.g. 0.5 for blackfyre)
   */
  _drawFireHotCore(x, y, radius, animationKey, color, opacity, hotCoreAlphaMult = 1) {
    const g = this._fireHotCoreGeom(x, y, radius, animationKey, opacity, hotCoreAlphaMult);
    const sprite = this._getFireHotCoreSprite(color);
    const ctx = this.ctx;
    const prevOp = ctx.globalCompositeOperation;
    const prevAlpha = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = g.alpha;
    ctx.drawImage(sprite.canvas, g.x, g.y, g.w, g.h);
    ctx.globalCompositeOperation = prevOp;
    ctx.globalAlpha = prevAlpha;
  }

  /**
   * Hot core limited to the current path: fills it with the core sprite as a pattern, so a
   * draining fire doesn't need a clip. Same placement and alpha as _drawFireHotCore.
   */
  _fillFireHotCore(x, y, radius, animationKey, color, opacity, hotCoreAlphaMult = 1) {
    const g = this._fireHotCoreGeom(x, y, radius, animationKey, opacity, hotCoreAlphaMult);
    const sprite = this._getFireHotCoreSprite(color);
    const ctx = this.ctx;
    if (!sprite.pattern) sprite.pattern = ctx.createPattern(sprite.canvas, 'no-repeat');
    const pattern = sprite.pattern;
    if (!pattern) return;
    const m = this._fireCorePatternMatrix;
    m.a = g.w / sprite.size;
    m.d = g.h / sprite.size;
    m.e = g.x;
    m.f = g.y;
    pattern.setTransform(m);
    const prevOp = ctx.globalCompositeOperation;
    const prevAlpha = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = g.alpha;
    ctx.fillStyle = pattern;
    ctx.fill();
    ctx.globalCompositeOperation = prevOp;
    ctx.globalAlpha = prevAlpha;
  }

  /**
   * Interior of a burning hex, filled through the current path (organic hex or lick-cut polygon).
   * CONFIG.FIRE_VISUAL_STYLE picks the look; renderer.fireVisualStyle overrides it (console A/B).
   * Vortex fills (no _fireLook) keep the classic hot core unless the style sets `vortexFills`.
   */
  _fillFireInterior(x, y, radius, animationKey, color, opacity, hotCoreAlphaMult) {
    const name = this.fireVisualStyle || CONFIG.FIRE_VISUAL_STYLE;
    const extra = FIRE_STYLE_EXTRAS[name];
    const style = this._fireLook || (extra && extra.vortexFills) ? name : 'classic';
    if (style === 'tongues') this._fillFireTongues(x, y, radius, animationKey, color, opacity, hotCoreAlphaMult);
    else if (FIRE_STYLE_EXTRAS[style]) FIRE_STYLE_EXTRAS[style](this, x, y, radius, animationKey, color, opacity, hotCoreAlphaMult);
    else this._fillFireHotCore(x, y, radius, animationKey, color, opacity, hotCoreAlphaMult);
  }

  /**
   * Tinted style mask as a pattern, cached per kind + color.
   * @param {string} kind - 'tongueOuter' | 'tongueInner', or a custom kind with bakeMask
   * @param {string} color
   * @param {(canvas: HTMLCanvasElement) => void} [bakeMask] - draws a white-with-alpha mask (custom kinds)
   * @param {boolean} [repeat=false] - tile the pattern
   * @returns {{ pattern: CanvasPattern|null, w: number, h: number }}
   */
  _fireStylePattern(kind, color, bakeMask = null, repeat = false) {
    const byKind = this._fireStylePatterns || (this._fireStylePatterns = new Map());
    let byColor = byKind.get(kind);
    if (!byColor) {
      byColor = new Map();
      byKind.set(kind, byColor);
    }
    let entry = byColor.get(color);
    if (entry) return entry;
    if (byColor.size >= 96) byColor.clear();

    const masks = this._fireStyleMasks || (this._fireStyleMasks = new Map());
    let mask = masks.get(kind);
    if (!mask) {
      mask = document.createElement('canvas');
      if (bakeMask) bakeMask(mask);
      else _bakeFireTongueMask(mask, kind === 'tongueInner');
      masks.set(kind, mask);
    }
    const off = document.createElement('canvas');
    off.width = mask.width;
    off.height = mask.height;
    const octx = off.getContext('2d');
    octx.drawImage(mask, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    const fx = this._fireColorFx(color);
    octx.fillStyle = kind === 'tongueInner' ? fx.white : fx.hot;
    octx.fillRect(0, 0, off.width, off.height);
    entry = { pattern: this.ctx.createPattern(off, repeat ? 'repeat' : 'no-repeat'), w: off.width, h: off.height };
    byColor.set(color, entry);
    return entry;
  }

  _fireStyleMatrixScratch() {
    return this._fireStyleMatrix || (this._fireStyleMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  }

  /**
   * 'tongues': two flame silhouettes (outer + white-hot inner) anchored at the hex base.
   * Each layer flickers in height and sways via a skew pivoting at the base.
   */
  _fillFireTongues(x, y, radius, animationKey, color, opacity, hotCoreAlphaMult) {
    const { phase, t1, t2 } = this._fireOrganicClock(animationKey);
    const ctx = this.ctx;
    const m = this._fireStyleMatrixScratch();
    const op = Math.max(0.35, Math.min(1, opacity));
    const mult = Number.isFinite(hotCoreAlphaMult) ? Math.max(0, hotCoreAlphaMult) : 1;
    const w = radius * 1.732;
    const bottom = y + radius;
    const flip = Math.sin(phase * 3.1) >= 0 ? 1 : -1;
    const prevOp = ctx.globalCompositeOperation;
    const prevAlpha = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter';
    for (let layer = 0; layer < 2; layer++) {
      const inner = layer === 1;
      const spr = this._fireStylePattern(inner ? 'tongueInner' : 'tongueOuter', color);
      if (!spr.pattern) continue;
      const tA = inner ? t2 * 1.15 : t1 * 0.8;
      const tB = inner ? t1 * 0.9 : t2 * 0.75;
      const h = radius * 2 * (0.86 + 0.09 * Math.sin(tA) + 0.05 * Math.sin(tB * 1.7 + 1.3));
      const sway = 0.07 * Math.sin(tB * 0.35 + phase) + 0.035 * Math.sin(tA * 0.6 + 2.1);
      const a = (flip * w / spr.w) * (1 + 0.03 * Math.sin(tB + 0.7));
      const d = h / spr.h;
      const c = sway * d;
      m.a = a;
      m.b = 0;
      m.c = c;
      m.d = d;
      m.e = x - a * spr.w * 0.5 - c * spr.h;
      m.f = bottom - h;
      spr.pattern.setTransform(m);
      ctx.globalAlpha = Math.min(1, (inner ? 0.75 : 0.5) * op * mult);
      ctx.fillStyle = spr.pattern;
      ctx.fill();
    }
    ctx.globalCompositeOperation = prevOp;
    ctx.globalAlpha = prevAlpha;
  }

  /**
   * Hot-core sprite rect + alpha for this frame. Returns a shared scratch object.
   * @returns {{ x: number, y: number, w: number, h: number, alpha: number }}
   */
  _fireHotCoreGeom(x, y, radius, animationKey, opacity, hotCoreAlphaMult) {
    const phase = this._firePhaseFromKey(animationKey);
    const time = this.flashAnimationTime || 0;
    const bob = Math.sin(time * 7.5 + phase) * radius * 0.04;
    const pulse = 0.88 + 0.12 * Math.sin(time * 9.2 + phase * 0.7);
    const cy = y + bob * 0.55 - radius * 0.04;
    const op = Math.max(0.35, Math.min(1, opacity));
    // Prior 0.55 → +50% to 0.825 → +25% to ~1.031 → +25% to ~1.289 → +50% to ~1.934
    const glowR = radius * 1.93359375 * pulse * (this._fireLook ? this._fireLook.coreScale : 1);
    // Sprite is baked at peak stop alphas (~1.0 / 0.67 / …); modulate to match prior 0.72*op*pulse peak.
    const mult = Number.isFinite(hotCoreAlphaMult) ? Math.max(0, hotCoreAlphaMult) : 1;
    const g = this._fireHotCoreGeomScratch || (this._fireHotCoreGeomScratch = { x: 0, y: 0, w: 0, h: 0, alpha: 0 });
    g.w = glowR * 0.92 * 2;
    g.h = glowR * 2;
    g.x = x - g.w * 0.5;
    g.y = cy - g.h * 0.5;
    g.alpha = Math.min(1, 0.72 * op * pulse * mult);
    return g;
  }

  /**
   * Light upward flame sparks from ordinary burning hexes.
   * Far quieter than vortex embers / dungeon smoulder — just enough to sell "on fire".
   * Fully skipped when Simple fire is on.
   */

  _acquireFireHexSpark() {
    return this.fireHexSparkPool.pop() || {};
  }

  _clearFireHexSparks() {
    const particles = this.fireHexSparks;
    for (let i = 0; i < particles.length; i++) {
      this.fireHexSparkPool.push(particles[i]);
    }
    particles.length = 0;
    this._fireHexSparkSpawnAcc.clear();
  }

  /**
   * Parse fire fill color into RGB for spark palette (memoized).
   * @param {string} color
   * @returns {{r:number,g:number,b:number,coreR:number,coreG:number,coreB:number}}
   */
  _fireSparkPaletteFromColor(color) {
    if (!this._fireSparkPaletteCache) this._fireSparkPaletteCache = new Map();
    let pal = this._fireSparkPaletteCache.get(color);
    if (pal) return pal;

    let r = 255;
    let g = 140;
    let b = 40;
    const hex = /^#?([0-9a-f]{6})$/i.exec(String(color).trim());
    if (hex) {
      const n = parseInt(hex[1], 16);
      r = (n >> 16) & 255;
      g = (n >> 8) & 255;
      b = n & 255;
    } else {
      const hsl = /^hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)$/i.exec(String(color).trim());
      if (hsl) {
        const rgb = this._hslToRgb(Number(hsl[1]) / 360, Number(hsl[2]) / 100, Number(hsl[3]) / 100);
        r = rgb.r;
        g = rgb.g;
        b = rgb.b;
      }
    }
    pal = {
      r,
      g,
      b,
      coreR: Math.min(255, Math.round(r + (255 - r) * 0.7)),
      coreG: Math.min(255, Math.round(g + (255 - g) * 0.65)),
      coreB: Math.min(255, Math.round(b + (255 - b) * 0.55)),
    };
    this._fireSparkPaletteCache.set(color, pal);
    return pal;
  }

  /**
   * @param {number} deltaTime
   */
  updateFireHexSparks(deltaTime) {
    if (this.isSimplifiedFireVisualsEnabled()) {
      if (this.fireHexSparks.length || this._fireHexSparkSpawnAcc.size) this._clearFireHexSparks();
      return;
    }

    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    const particles = this.fireHexSparks;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._swapRemoveParticle(particles, i, this.fireHexSparkPool);
        continue;
      }
      p.vx += (p.ax || 0) * dt;
      p.vy += (p.ay || 0) * dt;
      p.vx *= p.friction || 0.98;
      p.vy *= p.friction || 0.98;
      p.ox += p.vx * dt;
      p.oy += p.vy * dt;
    }

    if (dt <= 0) return;

    const burning = this.gameState?.gridSystem?.getBurningHexes?.() || [];
    if (!burning.length) {
      if (this._fireHexSparkSpawnAcc.size) this._fireHexSparkSpawnAcc.clear();
      return;
    }

    const activeIds = this._scratchActiveIds;
    activeIds.clear();
    // Quiet vs vault(360) / vortex(640) — light accent only
    const MAX_SPARKS = 250;
    const hexR = CONFIG.HEX_RADIUS || 40;
    // ~3.1 sparks/sec/hex when visible (+25%); hard-cap burst so dense fires don't spike
    const SPAWN_RATE = 3.125;

    for (let i = 0; i < burning.length; i++) {
      const hex = burning[i];
      if (!hex || hex.hasVortex || hex.hasFireSpawner) continue; // vortexes / spawners have their own FX

      const { x, y } = axialToPixel(hex.q, hex.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const id = `${hex.q},${hex.r}`;
      activeIds.add(id);

      let credit = this._fireHexSparkSpawnAcc.get(id) || 0;
      credit += SPAWN_RATE * dt;
      const toSpawn = Math.min(Math.floor(credit), 2);
      credit -= toSpawn;
      this._fireHexSparkSpawnAcc.set(id, credit);

      if (toSpawn <= 0 || particles.length >= MAX_SPARKS) continue;

      const fillColor = this._fireFrameDisplayColor(hex.fireType);
      const pal = this._fireSparkPaletteFromColor(fillColor);

      for (let s = 0; s < toSpawn && particles.length < MAX_SPARKS; s++) {
        const p = this._acquireFireHexSpark();
        p.hexQ = hex.q;
        p.hexR = hex.r;
        p.sourceId = id;
        // Birth across more of the fill (+25% spread from center)
        p.ox = (Math.random() - 0.5) * hexR * 0.5625;
        p.oy = (Math.random() - 0.5) * hexR * 0.25 + hexR * 0.08;
        p.vx = (Math.random() - 0.5) * 22;
        // Stronger upward launch so sparks travel clearly above the hex
        p.vy = -(55 + Math.random() * 70);
        p.ax = (Math.random() - 0.5) * 10;
        p.ay = 28 + Math.random() * 25; // lighter gravity → stays aloft longer
        p.friction = 0.988;
        p.life = 0.45 + Math.random() * 0.4;
        p.maxLife = p.life;
        // Wider size range: same max (~5.2), much smaller floor
        p.size = 0.7 + Math.random() * 4.5;
        p.r = pal.r;
        p.g = pal.g;
        p.b = pal.b;
        p.coreR = pal.coreR;
        p.coreG = pal.coreG;
        p.coreB = pal.coreB;
        particles.push(p);
      }
    }

    for (const id of this._fireHexSparkSpawnAcc.keys()) {
      if (!activeIds.has(id)) this._fireHexSparkSpawnAcc.delete(id);
    }
  }

  /**
   * Draw light upward sparks from ordinary burning hexes (additive streaks).
   */
  drawFireHexSparks() {
    if (this.isSimplifiedFireVisualsEnabled()) return;
    const particles = this.fireHexSparks;
    if (!particles.length) return;

    const hexCache = this._particleHexScreenCache;
    hexCache.clear();
    this._beginSpriteBatch('lighter');
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const alpha = Math.max(0, p.life / p.maxLife);
      if (alpha <= 0.04) continue;

      const size = Math.max(0.7, p.size * (0.55 + alpha * 0.65));
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const angle = Math.atan2(p.vy, p.vx);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const streak = Math.min(11, 2.2 + speed * 0.04);
      const sprite = this._getMapFxStreakSprite(p.r, p.g, p.b);
      const thick = Math.max(1.2, size);

      this._batchSpriteRot(sprite.canvas, screenX, screenY, cos, sin,
        -streak, -thick * 0.5, streak * 2, thick, Math.min(1, alpha * 0.9));
      // Hot core — small spark sprite
      const core = this._getMapFxSparkSprite(p.coreR, p.coreG, p.coreB);
      const coreSize = size * 1.7;
      this._batchSpriteRot(core.canvas, screenX, screenY, cos, sin,
        -coreSize * 0.5, -coreSize * 0.5, coreSize, coreSize, Math.min(1, alpha * 0.95));
    }
    this._endSpriteBatch();
  }

  /**
   * Lerp a CSS color toward white (memoized via opacity cache keying on result string path).
   * @param {string} color
   * @param {number} amount 0..1
   * @returns {string} rgb(...)
   */
  _mixColorTowardWhite(color, amount) {
    const a = Math.max(0, Math.min(1, amount));
    const key = `${color}|w${a.toFixed(2)}`;
    if (!this._fireHotColorCache) this._fireHotColorCache = new Map();
    let cached = this._fireHotColorCache.get(key);
    if (cached) return cached;

    let r = 255;
    let g = 160;
    let b = 40;
    const hex = /^#?([0-9a-f]{6})$/i.exec(String(color).trim());
    if (hex) {
      const n = parseInt(hex[1], 16);
      r = (n >> 16) & 255;
      g = (n >> 8) & 255;
      b = n & 255;
    } else {
      const hsl = /^hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)$/i.exec(String(color).trim());
      if (hsl) {
        const rgb = this._hslToRgb(Number(hsl[1]) / 360, Number(hsl[2]) / 100, Number(hsl[3]) / 100);
        r = rgb.r;
        g = rgb.g;
        b = rgb.b;
      }
    }
    r = Math.round(r + (255 - r) * a);
    g = Math.round(g + (255 - g) * a);
    b = Math.round(b + (255 - b) * a);
    cached = `rgb(${r},${g},${b})`;
    this._fireHotColorCache.set(key, cached);
    return cached;
  }

  /**
   * @param {number} h 0..1
   * @param {number} s 0..1
   * @param {number} l 0..1
   * @returns {{r:number,g:number,b:number}}
   */
  _hslToRgb(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return { r: v, g: v, b: v };
    }
    const hue2rgb = (p, q, t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return {
      r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
      g: Math.round(hue2rgb(p, q, h) * 255),
      b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
    };
  }

  /**
   * Animated fire fill level for a hex (shared by fire overlay + draining border).
   * @param {object} hex
   * @returns {number} 0..1
   */
  getAnimatedHexFireFillLevel(hex) {
    const max = hex.maxExtinguishTime || 0;
    if (max <= 0) return 1;
    const raw = (hex.extinguishProgress || 0) / max;
    const fillLevel = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    return this.getAnimatedValue(`fire-${hex.q},${hex.r}`, fillLevel, this.deltaTime || 0.016);
  }

  /**
   * Fire rim clipped to remaining fire (drains with the fire overlay).
   * Shares the fire hex's animation key so the rim warbles with the flames.
   * @param {number} screenX
   * @param {number} screenY
   * @param {object} hex
   */
  drawDrainingHexBorder(screenX, screenY, hex) {
    this.drawOrganicStatusBorder(screenX, screenY, 'fire', `fire-${hex.q},${hex.r}`, {
      clipFillLevel: this.getAnimatedHexFireFillLevel(hex),
    });
  }

  /**
   * Memoized {@link addOpacityToColor} used by hot-path draws (fires, draining hexes).
   * Map<color, Map<opacity, rgbaString>>. Fire colors are static hex constants from CONFIG,
   * so this caps at a handful of entries.
   * @private
   */
  _cachedColorWithOpacity(color, opacity) {
    if (!this._colorOpacityCache) this._colorOpacityCache = new Map();
    let perColor = this._colorOpacityCache.get(color);
    if (!perColor) {
      perColor = new Map();
      this._colorOpacityCache.set(color, perColor);
    }
    let cached = perColor.get(opacity);
    if (cached === undefined) {
      cached = this.addOpacityToColor(color, opacity);
      perColor.set(opacity, cached);
    }
    return cached;
  }

  /**
   * Draw a single RTS map bar at an explicit top-left Y (shared by tower health/shield stacks).
   * @param {number} [cornerRadius] When > 0, draws rounded corners (grove map bar).
   */
  _drawMapStatusBar(barX, barY, barWidth, barHeight, fillPercent, fillColor, cornerRadius = 0) {
    const r = cornerRadius > 0
      ? Math.min(cornerRadius, barWidth / 2, barHeight / 2)
      : 0;

    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    if (r > 0) {
      this.ctx.beginPath();
      this.ctx.roundRect(barX - 1, barY - 1, barWidth + 2, barHeight + 2, r + 0.5);
      this.ctx.fill();
    } else {
      this.ctx.fillRect(barX - 1, barY - 1, barWidth + 2, barHeight + 2);
    }

    const fillWidth = barWidth * fillPercent;
    if (fillWidth > 0) {
      this.ctx.save();
      if (r > 0) {
        this.ctx.beginPath();
        this.ctx.roundRect(barX, barY, barWidth, barHeight, r);
        this.ctx.clip();
      }
      this.ctx.fillStyle = fillColor;
      this.ctx.fillRect(barX, barY, fillWidth, barHeight);
      // Gloss: lit top edge, shaded underside, bright leading edge.
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      this.ctx.fillRect(barX, barY, fillWidth, barHeight * 0.4);
      this.ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
      this.ctx.fillRect(barX, barY + barHeight * 0.68, fillWidth, barHeight * 0.32);
      if (fillPercent < 1 && fillWidth > 2) {
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        this.ctx.fillRect(barX + fillWidth - 1, barY, 1, barHeight);
      }
      this.ctx.restore();
    }

    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    this.ctx.lineWidth = 1;
    if (r > 0) {
      this.ctx.beginPath();
      this.ctx.roundRect(barX, barY, barWidth, barHeight, r);
      this.ctx.stroke();
    } else {
      this.ctx.strokeRect(barX, barY, barWidth, barHeight);
    }
  }

  /**
   * Draw an RTS-style health bar
   * @param {number} x - Center x coordinate
   * @param {number} y - Center y coordinate (bar will be drawn above this)
   * @param {number} currentHealth - Current health value
   * @param {number} maxHealth - Maximum health value
   * @param {number} barWidth - Width of the health bar in pixels
   * @param {number} barHeight - Height of the health bar in pixels
   * @param {string|null} [animationKey] - When set, fill width eases toward target (same as fire drain)
   * @param {{ cornerRadius?: number }} [options]
   */
  drawHealthBar(x, y, currentHealth, maxHealth, barWidth = 40, barHeight = 4, animationKey = null, options = {}) {
    // Don't draw health bar if at 100% health
    if (currentHealth >= maxHealth) {
      if (animationKey) {
        this.animatedValues.delete(animationKey);
        this.linearAnimatedValues.delete(animationKey);
      }
      return;
    }

    const scale = CONFIG.HEALTH_BAR_RENDER_SCALE ?? 1;
    barWidth *= scale;
    barHeight *= scale;

    const targetPercent = Math.max(0, Math.min(1, currentHealth / maxHealth));
    // Short settle window — HP is applied per-frame now; keep a light ease, not a 1s coast.
    // clampUnitInterval: never paint past the latest HP (burst coast used to empty the bar).
    const tickSec = 0.12;
    const hintOpts = { clampUnitInterval: true };
    if (
      options != null &&
      Object.prototype.hasOwnProperty.call(options, 'hintVelocity') &&
      Number.isFinite(Number(options.hintVelocity))
    ) {
      hintOpts.hintVelocity = Number(options.hintVelocity);
    }
    const healthPercent = animationKey
      ? Math.max(
          0,
          Math.min(
            1,
            this.getLinearAnimatedValue(animationKey, targetPercent, this.deltaTime || 0.016, tickSec, hintOpts)
          )
        )
      : targetPercent;
    const barX = x - barWidth / 2;
    const barY = y - 8 * scale; // Position above the anchor point

    const fillColor = getHealthBarFillColor(healthPercent);
    const cornerRadius = options.cornerRadius ?? 0;
    this._drawMapStatusBar(barX, barY, barWidth, barHeight, healthPercent, fillColor, cornerRadius);
  }

  /**
   * Draw a circle
   * @param {number} x - Center x coordinate
   * @param {number} y - Center y coordinate
   * @param {number} radius - Circle radius
   * @param {string} fillColor - Fill color
   * @param {string} strokeColor - Stroke color
   */
  drawCircle(x, y, radius, fillColor, strokeColor) {
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    
    if (fillColor) {
      this.ctx.fillStyle = fillColor;
      this.ctx.fill();
    }
    
    if (strokeColor) {
      this.ctx.strokeStyle = strokeColor;
      this.ctx.stroke();
    }
  }

  drawTownCenterHex(gridSystem) {
    const townCenter = gridSystem.getHex(0, 0);
    if (!townCenter) return;

    const { x, y } = axialToPixel(0, 0);
    const screenX = x + this.offsetX;
    const screenY = y + this.offsetY;

    if (!this.isHexInViewport(screenX, screenY)) {
      return;
    }

    // Check if any town hexes are actually burning / hosting a live vortex.
    // Use the 7-hex town cluster cache instead of scanning the burning hex list.
    let isAnyTownHexBurning = false;
    if (this.gameState?.gridSystem) {
      isAnyTownHexBurning = this.gameState.gridSystem.isAnyTownHexBurning(
        this.gameState.vortexSystem
      );
    }

    // Solid fill first so transparent pixels in the grove tile don't show map rocks.
    this.drawHex(screenX, screenY, CONFIG.COLOR_TOWN, null, 0);
    const variation = this.getHexVariation(0, 0, 5);
    const backgroundImage = this.getHexBackgroundSprite('town_ring', variation);
    this.drawHex(screenX, screenY, CONFIG.COLOR_TOWN, null, 0, backgroundImage);

    if (isAnyTownHexBurning) {
      this.ctx.save();
      this.ctx.globalAlpha = 0.35;
      this.drawHex(screenX, screenY, this.getFlashingColor(CONFIG.COLOR_TOWN, '#FF0000', 3.0), null, 0);
      this.ctx.restore();
    }

    this.drawTownCenterGraphic(townCenter, screenX, screenY);
  }

  /**
   * True when this grove hex is burning or hosting a live vortex.
   * Stale hasVortex flags (vortex already gone) do not count.
   * @param {object} hex
   * @param {{ getItem?: Function, getItemAt?: Function }|null} vortexSystem
   * @returns {boolean}
   */
  _groveHexIsOnFire(hex, vortexSystem) {
    if (!hex) return false;
    if (hex.isBurning) return true;
    if (!hex.hasVortex) return false;
    if (!vortexSystem) return true;
    const item =
      (hex.vortexId != null ? vortexSystem.getItem?.(hex.vortexId) : null) ||
      vortexSystem.getItemAt?.(hex.q, hex.r);
    return !!item?.isActive;
  }

  /**
   * Edges of a grove hex that face outside the grove (the cluster perimeter).
   * @param {GridSystem} gridSystem
   * @param {number} q
   * @param {number} r
   * @returns {number} bitmask, bits 0–5
   */
  _grovePerimeterEdgeMask(gridSystem, q, r) {
    const neighbors = getNeighbors(q, r);
    let mask = 0;
    for (let e = 0; e < 6; e++) {
      const n = neighbors[STATUS_EDGE_TO_NEIGHBOR[e]];
      const nHex = gridSystem.getHex(n.q, n.r);
      if (!nHex?.isTown) mask |= 1 << e;
    }
    return mask;
  }

  /**
   * Soft warbling rims while any grove hex is on fire.
   * Burning grove hexes get a full rim. Every other grove hex contributes only
   * the edges that form the grove perimeter, so unburned inner edges stay dark.
   * @param {GridSystem} gridSystem - The grid system
   */
  drawTownHexFireBorders(gridSystem) {
    // Runs every frame while grove is lit (common during provoked-burn) — keep this cheap.
    // Pass vortexSystem so stale hasVortex flags don't leave burn rims stuck on.
    const vortexSystem = this.gameState?.vortexSystem;
    if (!gridSystem?.isAnyTownHexBurning?.(vortexSystem)) return;

    const allTownHexes = gridSystem.getAllTownHexes();
    // While the seal flourish is bright, leave that one hex to the late highlight
    // so the burn outline doesn't cover it. The outline returns as the flourish fades.
    const sealPulse = this.groveSealPulse;
    const sealCoversBorder = sealPulse && this.getGroveSealPulseStrength() > 0.45;

    for (let h = 0; h < allTownHexes.length; h++) {
      const townHex = allTownHexes[h];
      if (sealCoversBorder && townHex.q === sealPulse.q && townHex.r === sealPulse.r) continue;
      const onFire = this._groveHexIsOnFire(townHex, vortexSystem);
      const edgeMask = onFire ? 0x3f : this._grovePerimeterEdgeMask(gridSystem, townHex.q, townHex.r);
      if (edgeMask === 0) continue;
      const { x, y } = axialToPixel(townHex.q, townHex.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) continue;
      this.drawOrganicStatusBorder(screenX, screenY, 'fire', `fire-${townHex.q},${townHex.r}`, {
        edgeMask,
      });
    }
  }

  drawTownCenterGraphic(centerHex, screenX, screenY) {
    if (!centerHex || !this.gameState) return;

    if (!this.isBuildingGridCache) {
      const burning = this.gameState.gridSystem?.isAnyTownHexBurning?.(this.gameState.vortexSystem);
      if (!burning) {
        drawGroveBreath(
          this.ctx,
          screenX,
          screenY,
          CONFIG.HEX_RADIUS,
          performance.now() * 0.001,
          this._mapPolishMotion()
        );
      }
    }

    // Load and draw town graphic (use town.png for map, town_defense.png for shop)
    const townSprite = this.getItemSprite('town.png');

    if (townSprite.complete && townSprite.naturalWidth > 0) {
      this.ctx.save();
      this.ctx.translate(screenX, screenY - 3); // Shift up by 3px

      // Size the sprite to fit nicely in the hex (increased by 5% more - total 15.5% larger than original)
      const spriteSize = CONFIG.HEX_RADIUS * 1.5 * 1.1 * 1.05;
      const spriteWidth = spriteSize;
      const spriteHeight = (townSprite.naturalHeight / townSprite.naturalWidth) * spriteWidth;

      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
      this.ctx.drawImage(
        townSprite,
        -spriteWidth / 2,
        -spriteHeight / 2,
        spriteWidth,
        spriteHeight
      );
      this.ctx.imageSmoothingEnabled = false;
      this.ctx.imageSmoothingQuality = 'low';
      this.ctx.restore();
    }

    // Grove health bar is drawn in drawAllWorldHealthBarsAfterParticles() so particles never cover it
  }

  buildGridStaticCache(gridSystem) {
    if (this.isBuildingGridCache) return;

    const w = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const h = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));

    // Backing store at device resolution (capped at 2x) so the board is not upscaled on Retina.
    const scale = Math.min(2, Math.max(1, this.dpr || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingQuality = 'high';

    const prevCtx = this.ctx;
    const prevIsBuilding = this.isBuildingGridCache;
    this.ctx = ctx;
    this.isBuildingGridCache = true;

    // Draw the grid into the offscreen canvas (skip dynamic town center)
    this.drawGrid(gridSystem);

    this.ctx = prevCtx;
    this.isBuildingGridCache = prevIsBuilding;

    this.gridStaticCache = {
      canvas,
      scale,
      width: w,
      height: h,
      offsetX: this.offsetX,
      offsetY: this.offsetY,
      structureVersion: gridSystem.structureVersion || 0,
      hexRadius: CONFIG.HEX_RADIUS,
      pathIntroHidden: !!this.pathIntro,
      groveIntroHidden: this._isGroveIntroHidden(),
      polishRealm: this._mapPolishRealmGroup(),
    };
  }

  /**
   * Opaque-pixel bounding-box center relative to the PNG's geometric center (source pixels).
   * Auto-rotating turrets pivot around this so art that isn't padded evenly doesn't wobble.
   * @returns {{ dx: number, dy: number }}
   */
  getSpriteOpaqueCenterOffset(sprite) {
    const src = sprite?.src || '';
    const cached = this._spriteOpaqueCenterCache.get(src);
    if (cached) return cached;
    const w = sprite?.naturalWidth || 0;
    const h = sprite?.naturalHeight || 0;
    const zero = { dx: 0, dy: 0 };
    if (!w || !h) return zero;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        this._spriteOpaqueCenterCache.set(src, zero);
        return zero;
      }
      ctx.drawImage(sprite, 0, 0);
      const data = ctx.getImageData(0, 0, w, h).data;
      let minX = w;
      let minY = h;
      let maxX = 0;
      let maxY = 0;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          if (data[(row + x) * 4 + 3] > 8) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const offset =
        maxX < minX
          ? zero
          : {
              dx: (minX + maxX) / 2 - (w - 1) / 2,
              dy: (minY + maxY) / 2 - (h - 1) / 2,
            };
      this._spriteOpaqueCenterCache.set(src, offset);
      return offset;
    } catch {
      this._spriteOpaqueCenterCache.set(src, zero);
      return zero;
    }
  }

  /**
   * Pre-render a tower sprite downscaled with high-quality bilinear filtering (and optional
   * brightness) into a cached offscreen canvas. Sized in *device* pixels (DPR × map zoom) so
   * the blit onto the Retina-backed game canvas is 1:1 instead of upscaling a CSS-sized bitmap
   * (that upsample is what made map towers look soft next to dungeon/item art).
   * @returns {HTMLCanvasElement|null}
   */
  getSmoothScaledTowerSprite(sprite, width, height, brightness = 1) {
    const cssW = Math.max(1, Math.round(width));
    const cssH = Math.max(1, Math.round(height));
    const dpr = this.dpr || window.devicePixelRatio || 1;
    const zoom = this.getMapZoom?.() || 1;
    const pixelScale = Math.max(1, dpr * (Number.isFinite(zoom) && zoom > 0 ? zoom : 1));
    const w = Math.max(1, Math.round(cssW * pixelScale));
    const h = Math.max(1, Math.round(cssH * pixelScale));
    const brightnessKey = brightness.toFixed(2);
    const src = sprite?.src || '';
    const cacheKey = `${src}|${w}x${h}|${brightnessKey}`;
    const cached = this.smoothScaledTowerSpriteCache.get(cacheKey);
    if (cached) return cached;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tempCtx = tempCanvas.getContext('2d');
    if (!tempCtx) return null;
    tempCtx.imageSmoothingEnabled = true;
    tempCtx.imageSmoothingQuality = 'high';
    if (brightness !== 1) {
      tempCtx.filter = `brightness(${brightness})`;
    }
    tempCtx.drawImage(sprite, 0, 0, w, h);
    this.smoothScaledTowerSpriteCache.set(cacheKey, tempCanvas);
    return tempCanvas;
  }

  /**
   * Draw tower sprite with bilinear scaling (main canvas keeps smoothing off for pixel-art items).
   * Used for high-detail tower art, especially while turrets rotate. The smooth downscale
   * is cached at device resolution (see getSmoothScaledTowerSprite) so the per-frame blit
   * matches the backing-store pixel grid.
   *
   * When `_blessingHoloDraw` is set, composites an iridescent hologram onto opaque sprite
   * pixels only (source-atop) — no hex rim / rectangular sheen.
   */
  _drawSmoothTowerSprite(sprite, dx, dy, w, h, brightness = 1) {
    if (!sprite) return;
    const cached = this.getSmoothScaledTowerSprite(sprite, w, h, brightness);
    const source = cached || sprite;
    this.ctx.save();
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    const holo = this._blessingHoloDraw;
    if (holo) {
      const sizeKey = `${Math.round(w)}x${Math.round(h)}`;
      const cacheKey = holo.mapCachePart
        ? `${holo.mapCachePart}:${brightness}:${sizeKey}`
        : undefined;
      if (
        drawSpriteWithHeroBlessingHolo(this.ctx, source, dx, dy, w, h, holo.nowSec, holo.phase, {
          fastHolo: true,
          mapCacheKey: cacheKey,
        })
      ) {
        this.ctx.restore();
        return;
      }
    }
    if (cached) {
      this.ctx.drawImage(cached, dx, dy, w, h);
    } else {
      if (brightness !== 1) {
        this.ctx.filter = `brightness(${brightness})`;
      }
      this.ctx.drawImage(sprite, dx, dy, w, h);
    }
    this.ctx.restore();
  }

  /**
   * Enable/disable hologram tint for subsequent `_drawSmoothTowerSprite` calls.
   * @param {object|null|undefined} tower
   * @param {{ towers?: ReadonlySet<string>, items?: ReadonlySet<string> }|null} [targets]
   * @param {'base'|'turret'|string} [cachePart]
   */
  _beginTowerBlessingHolo(tower, targets = null, cachePart = 'turret') {
    const resolved = targets || this._blessingTargetsCache || getHeroBlessingVisualTargets(this.gameState);
    this._blessingTargetsCache = resolved;
    if (!areHeroBlessingVisualsEnabled() || !tower || !isTowerHeroBlessedVisually(this.gameState, tower, resolved)) {
      this._blessingHoloDraw = null;
      return;
    }
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const towerKey = tower.id || `${tower.q},${tower.r}`;
    this._blessingHoloDraw = {
      nowSec,
      phase: heroBlessingPhaseFromSeed(towerKey),
      mapCachePart: `${towerKey}:${cachePart}`,
    };
  }

  _endTowerBlessingHolo() {
    this._blessingHoloDraw = null;
  }

  /** Blessing visual targets, resolved once per rendered frame. */
  _blessingTargetsThisFrame() {
    if (this._blessingTargetsFrame !== this._fxFrameId || !this._blessingTargetsCache) {
      this._blessingTargetsFrame = this._fxFrameId;
      this._blessingTargetsCache = getHeroBlessingVisualTargets(this.gameState);
    }
    return this._blessingTargetsCache;
  }

  _isTowerBlessedThisFrame(tower) {
    return (
      areHeroBlessingVisualsEnabled() &&
      isTowerHeroBlessedVisually(this.gameState, tower, this._blessingTargetsThisFrame())
    );
  }

  /**
   * True when this tower's sprites are following the cursor (or hidden for a DOM ghost).
   * @param {Object} tower
   * @returns {boolean}
   */
  _isTowerSpritePickedUp(tower) {
    const ih = this.gameState?.inputHandler;
    return !!(ih?.isDragging && ih.dragType === 'tower-existing' && ih.dragData?.towerId === tower?.id);
  }

  /**
   * World-transform draw origin for a tower's base/turret sprites.
   * Returns null when the tower is picked up and a DOM ghost is showing instead.
   * @param {Object} tower
   * @returns {{x: number, y: number, pickedUp: boolean}|null}
   */
  _resolveTowerSpriteOrigin(tower) {
    if (!tower) return null;
    if (tower.id === '__inventory_preview__') {
      const { x, y } = axialToPixel(tower.q, tower.r);
      return { x: x + this.offsetX, y: y + this.offsetY, pickedUp: false };
    }
    if (this._isTowerSpritePickedUp(tower)) {
      const ih = this.gameState.inputHandler;
      if (ih.isTowerDragUsingDomGhost()) return null;
      const vis = ih.getTowerDragVisualCanvasPos();
      if (!vis) return null;
      const world = this.screenToWorld(vis.x, vis.y);
      return { x: world.x + this.offsetX, y: world.y + this.offsetY, pickedUp: true };
    }
    const { x, y } = axialToPixel(tower.q, tower.r);
    return { x: x + this.offsetX, y: y + this.offsetY, pickedUp: false };
  }

  /**
   * Draw a tower's power-level base sprite (no turret).
   * @param {Object} tower
   * @param {boolean} [isSelected=false]
   */
  drawTowerBase(tower, isSelected = false) {
    if (!tower) return;
    const origin = this._resolveTowerSpriteOrigin(tower);
    if (!origin) return;
    const screenX = origin.x;
    const screenY = origin.y;

    if (!isSelected && !origin.pickedUp && !this.isHexInViewport(screenX, screenY)) {
      return;
    }

    const usesBaseTurret =
      tower.type === CONFIG.TOWER_TYPE_PULSING ||
      tower.type === CONFIG.TOWER_TYPE_RAIN ||
      tower.type === CONFIG.TOWER_TYPE_SPREAD ||
      tower.type === CONFIG.TOWER_TYPE_JET ||
      tower.type === CONFIG.TOWER_TYPE_BOMBER ||
      tower.type === CONFIG.TOWER_TYPE_SENTINEL ||
      tower.type === CONFIG.TOWER_TYPE_PERIMETER ||
      tower.type === CONFIG.TOWER_TYPE_CHARGE;
    if (!usesBaseTurret) return;

    const powerLevel = tower.powerLevel || 1;
    const baseSprite = this.loadTowerSprite(tower.type, 'power', powerLevel);
    // Power level 1 uses a 1×1 transparent placeholder — nothing to draw
    if (!(powerLevel > 1 && baseSprite && baseSprite.complete && baseSprite.naturalWidth > 0)) {
      return;
    }

    this.ctx.save();
    this.ctx.translate(screenX, screenY);

    let baseSizeMultiplier = 3.8709 * 0.5 * 0.9; // Base: 45% of original
    if (powerLevel === 2) {
      baseSizeMultiplier *= 0.85;
    } else if (powerLevel === 3) {
      baseSizeMultiplier *= 0.9;
    } else if (powerLevel === 4) {
      baseSizeMultiplier *= 1.2;
    }
    baseSizeMultiplier *= CONFIG.MAP_TOWER_SPRITE_SCALE ?? 1;

    const baseSize = CONFIG.HEX_RADIUS * baseSizeMultiplier;
    const baseDrawSize = Math.round(baseSize);
    const baseOffsetY =
      (tower.type === CONFIG.TOWER_TYPE_RAIN ||
        tower.type === CONFIG.TOWER_TYPE_PULSING ||
        tower.type === CONFIG.TOWER_TYPE_SENTINEL ||
        tower.type === CONFIG.TOWER_TYPE_PERIMETER) &&
      powerLevel === 1
        ? -3
        : (tower.type === CONFIG.TOWER_TYPE_CHARGE ||
            tower.type === CONFIG.TOWER_TYPE_PERIMETER) &&
          powerLevel === 4
          ? 1
          : 0;

    this._beginTowerBlessingHolo(tower, this._blessingTargetsCache, 'base');
    this._drawSmoothTowerSprite(
      baseSprite,
      -baseDrawSize / 2,
      -baseDrawSize / 2 + baseOffsetY,
      baseDrawSize,
      baseDrawSize
    );
    this._endTowerBlessingHolo();

    this.ctx.restore();
  }

  /**
   * Draw all tower bases (placement-phase pass so bases sit above AOE/water overlays).
   * @param {import('../systems/towerSystem.js').TowerSystem} towerSystem
   */
  drawAllTowerBases(towerSystem) {
    if (!towerSystem?.getAllTowers) return;
    this._blessingTargetsCache = getHeroBlessingVisualTargets(this.gameState);
    const towers = towerSystem.getAllTowers();
    const dragId = this.gameState?.inputHandler?.isDragging &&
      this.gameState.inputHandler.dragType === 'tower-existing'
      ? this.gameState.inputHandler.dragData?.towerId
      : null;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < towers.length; i++) {
        const tower = towers[i];
        const isDragged = dragId && tower.id === dragId;
        if (pass === 0 && isDragged) continue;
        if (pass === 1 && !isDragged) continue;
        const isSelected = tower.id === this.gameState?.selectedTowerId;
        this.drawTowerBase(tower, isSelected);
      }
    }
  }

  /**
   * Draw a tower
   * @param {Object} tower - Tower data
   * @param {boolean} isSelected - Whether tower is selected
   * @param {{ omitBase?: boolean }} [options] - omitBase: skip base sprite (drawn later above AOE in placement)
   */
  drawTower(tower, isSelected = false, options = {}) {
    const { x, y } = axialToPixel(tower.q, tower.r);
    const screenX = x + this.offsetX;
    const screenY = y + this.offsetY;
    
    if (this.towerFocusPulseRings?.has(tower.id)) {
      this.updateFocusPulseRings(tower.id, screenX, screenY);
    }
    
    // Viewport culling: skip towers that are completely outside the viewport
    // (but always draw selected towers so they're visible when selected).
    // Picked-up (dragged) towers still need their base pass even if the home hex is offscreen.
    const pickedUp = this._isTowerSpritePickedUp(tower);
    if (!isSelected && !pickedUp && !this.isHexInViewport(screenX, screenY)) {
      return;
    }
    
    // Check if tower is on fire
    const towerHex = this.gameState?.gridSystem?.getHex(tower.q, tower.r);
    const isOnFire = towerHex && towerHex.isBurning;
    
    // Rock seams are the cut-stone bevel baked with the board. A tower only
    // restrokes its hex while that hex is actually on fire.
    // Path and town hexes keep their own border passes.
    if (!towerHex || (!towerHex.isPath && !towerHex.isTown)) {
      if (isOnFire && (!towerHex || !hexQualifiesForDrainingFireBorder(towerHex))) {
        this.drawOrganicStatusBorder(screenX, screenY, 'fire', `fire-${tower.q},${tower.r}`);
      }
    }
    
    const blessedNow = !pickedUp && this._isTowerBlessedThisFrame(tower);
    if (!pickedUp) {
      drawTowerGround(this.ctx, screenX, screenY, CONFIG.HEX_RADIUS, {
        type: tower.type,
        power: tower.powerLevel || 1,
        t: performance.now() / 1000,
        phase: heroBlessingPhaseFromSeed(tower.id || `${tower.q},${tower.r}`),
        motion: this._mapPolishMotion(),
        blessed: blessedNow,
      });
    }
    if (blessedNow) {
      drawBlessingGround(
        this.ctx,
        screenX,
        screenY,
        CONFIG.HEX_RADIUS,
        performance.now() / 1000,
        heroBlessingPhaseFromSeed(tower.id || `${tower.q},${tower.r}`),
        this._mapPolishMotion()
      );
    }

    if (
      !options.omitBase &&
      (tower.type === CONFIG.TOWER_TYPE_PULSING ||
        tower.type === CONFIG.TOWER_TYPE_RAIN ||
        tower.type === CONFIG.TOWER_TYPE_SPREAD ||
        tower.type === CONFIG.TOWER_TYPE_JET ||
        tower.type === CONFIG.TOWER_TYPE_BOMBER ||
        tower.type === CONFIG.TOWER_TYPE_SENTINEL ||
        tower.type === CONFIG.TOWER_TYPE_PERIMETER ||
        tower.type === CONFIG.TOWER_TYPE_CHARGE)
    ) {
      this.drawTowerBase(tower, isSelected);
      // Turret will be drawn later in drawAllTowerTurrets() (after water particles for proper z-index)
    }
    
    // Tower HP bars are drawn in drawAllWorldHealthBarsAfterParticles()
    
    // Update upgrade/sellback/movement-token rings (but draw them later after path borders)
    if (this.gameState?.isTowerSellbackMode) {
      this.updateUpgradeRings(tower.id, screenX, screenY);
    } else if (this.gameState?.isUpgradeSelectionMode) {
      if (this._isTowerUpgradeableCached(tower)) {
        this.updateUpgradeRings(tower.id, screenX, screenY);
      } else {
        // Clean up rings if tower is fully upgraded
        this.upgradeRings.delete(tower.id);
      }
    } else if (
      this.gameState?.isMovementTokenMode &&
      this.gameState?.isMovementTokenTowerDisplaced?.(tower.id)
    ) {
      this.updateUpgradeRings(tower.id, screenX, screenY);
    } else {
      // Clean up rings when not in a selection mode
      this.upgradeRings.delete(tower.id);
    }
  }

  /**
   * Per-frame cache of upgradeable tower IDs (avoids N× canTowerBeUpgraded in drawTower).
   * @param {object} tower
   * @returns {boolean}
   */
  _isTowerUpgradeableCached(tower) {
    if (!tower) return false;
    if (this._upgradeableCacheFrame !== this._fxFrameId) {
      this._upgradeableCacheFrame = this._fxFrameId;
      const ids = this._upgradeableTowerIds || (this._upgradeableTowerIds = new Set());
      ids.clear();
      const towers = this.gameState?.towerSystem?.getAllTowers?.() || [];
      const gs = this.gameState;
      for (let i = 0; i < towers.length; i++) {
        const t = towers[i];
        if (canTowerBeUpgraded(gs, t)) ids.add(t.id);
      }
    }
    return this._upgradeableTowerIds.has(tower.id);
  }

  /**
   * Stroke a hex ring without canvas shadowBlur (very expensive when N towers × M rings).
   * Uses a wide translucent outer stroke + thinner core for a cheap glow look.
   * @param {number} screenX
   * @param {number} screenY
   * @param {number} hexRadius
   * @param {string} ringColor
   * @param {number} alpha
   */
  _strokeUpgradeHexRing(screenX, screenY, hexRadius, ringColor, alpha) {
    const vertices = getHexVertices(screenX, screenY, hexRadius);
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
      ctx.lineTo(vertices[i].x, vertices[i].y);
    }
    ctx.closePath();

    ctx.strokeStyle = ringColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Soft outer halo
    ctx.globalAlpha = alpha * 0.32;
    ctx.lineWidth = 10;
    ctx.stroke();

    // Bright core
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  /**
   * Update upgrade rings (spawn and update, but don't draw)
   * Called from drawTower to ensure rings are updated every frame
   * @param {string} towerId - Tower ID
   * @param {number} screenX - Screen X coordinate
   * @param {number} screenY - Screen Y coordinate
   */
  updateUpgradeRings(towerId, screenX, screenY) {
    const now = performance.now();
    const RING_DURATION = 2343.75; // ~2.344 seconds per ring (reduced speed by 25%: 1875 * 1.25 = 2343.75)
    const RING_SPAWN_INTERVAL = 1171.875; // Spawn new ring every ~1.172 seconds (reduced speed by 25%: 937.5 * 1.25 = 1171.875)
    const FADE_IN_DURATION = 350; // 350ms fade-in duration
    const MAX_SCALE = 1.75; // Rings expand to 1.75x the hex size
    // Dense boards: cap overlapping rings so 40 towers don't mean ~80 blurred strokes/frame.
    const manyTowers = this.upgradeRings.size >= 12;
    const maxConcurrentRings = manyTowers ? 1 : 2;
    
    // Initialize rings array if it doesn't exist
    if (!this.upgradeRings.has(towerId)) {
      this.upgradeRings.set(towerId, {
        rings: [],
        lastSpawnTime: now - RING_SPAWN_INTERVAL, // Allow immediate spawn
        screenX: screenX,
        screenY: screenY
      });
    }
    
    const ringData = this.upgradeRings.get(towerId);
    ringData.screenX = screenX; // Update screen position every frame
    ringData.screenY = screenY;
    const rings = ringData.rings;
    
    // Spawn new ring if enough time has passed
    if (
      rings.length < maxConcurrentRings &&
      (now - ringData.lastSpawnTime) >= RING_SPAWN_INTERVAL
    ) {
      rings.push({
        startTime: now,
        scale: 1.0,
        alpha: 0.0 // Start at 0 for fade-in effect
      });
      ringData.lastSpawnTime = now;
    }
    
    // Update all rings (scale and alpha)
    const activeRings = [];
    for (const ring of rings) {
      const elapsed = now - ring.startTime;
      const progress = Math.min(elapsed / RING_DURATION, 1.0);
      
      // Calculate scale (1.0 to MAX_SCALE)
      ring.scale = 1.0 + (progress * (MAX_SCALE - 1.0));
      
      // Calculate alpha with fade-in effect
      let alpha;
      if (elapsed < FADE_IN_DURATION) {
        // Fade in: 0.0 to 1.0 over FADE_IN_DURATION
        const fadeInProgress = Math.max(0, elapsed / FADE_IN_DURATION);
        alpha = fadeInProgress;
      } else {
        // Fade out: 1.0 to 0.0 over remaining duration
        const fadeOutProgress = (elapsed - FADE_IN_DURATION) / (RING_DURATION - FADE_IN_DURATION);
        alpha = Math.max(0, 1.0 - Math.min(fadeOutProgress, 1.0));
      }
      ring.alpha = alpha;
      
      // Keep ring if still visible (check in draw function, not here)
      activeRings.push(ring);
    }
    
    // Update rings array - keep all rings, filter out dead ones in draw function
    ringData.rings = activeRings.filter(ring => ring.alpha > 0.01 || (now - ring.startTime) < RING_DURATION);
    this.upgradeRings.set(towerId, ringData);
  }

  /**
   * Draw all upgrade rings for all towers
   * Called after path borders are redrawn to ensure rings appear on top
   * @param {TowerSystem} towerSystem - The tower system
   */
  drawAllUpgradeRings(towerSystem) {
    const gs = this.gameState;
    const movementMode = !!gs?.isMovementTokenMode;
    if (
      !towerSystem ||
      (!gs?.isUpgradeSelectionMode && !gs?.isTowerSellbackMode && !movementMode)
    ) {
      return;
    }
    let ringColor = '#ff67e7';
    if (gs?.isTowerSellbackMode) ringColor = '#ff2d2d';
    else if (movementMode) ringColor = '#4FC3F7';
    
    const ctx = this.ctx;
    ctx.save();
    // No shadowBlur — GPU blur per stroke wrecks FPS with dozens of rings.
    
    for (const [, ringData] of this.upgradeRings.entries()) {
      const rings = ringData.rings;
      const screenX = ringData.screenX;
      const screenY = ringData.screenY;
      if (!this.isHexInViewport(screenX, screenY, CONFIG.HEX_RADIUS * 2)) {
        continue;
      }
      
      for (const ring of rings) {
        if (ring.alpha > 0.01) {
          const hexRadius = CONFIG.HEX_RADIUS * ring.scale;
          this._strokeUpgradeHexRing(screenX, screenY, hexRadius, ringColor, ring.alpha);
        }
      }
    }
    
    ctx.restore();
  }

  /**
   * Temporary highlight on the hex where fire first spread onto the grove.
   * Brighter than the grove-wide burn outline, then fades so that outline shows through.
   * @param {number} q
   * @param {number} r
   * @param {string} [color]
   */
  startGroveSealPulse(q, r, color = '#FF2424') {
    this.groveSealPulse = {
      q,
      r,
      color: color || '#FF2424',
      startMs: performance.now(),
      duration: 2600,
      holdMs: 980,
      rings: [
        { delay: 0, dur: 520, grow: 0.62 },
        { delay: 90, dur: 680, grow: 0.95 },
        { delay: 180, dur: 820, grow: 1.28 },
        { delay: 300, dur: 980, grow: 1.7 },
      ],
    };
  }

  /**
   * @param {number} screenX
   * @param {number} screenY
   * @param {number} hexRadius
   * @param {string} color
   * @param {number} alpha
   * @param {number} lineWidth
   */
  _strokeSealHexRing(screenX, screenY, hexRadius, color, alpha, lineWidth) {
    if (alpha <= 0.015) return;
    const vertices = getHexVertices(screenX, screenY, hexRadius);
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
      ctx.lineTo(vertices[i].x, vertices[i].y);
    }
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  /**
   * How strongly the seal flourish is covering the grove burn outline (1 → 0).
   * @returns {number}
   */
  getGroveSealPulseStrength() {
    const pulse = this.groveSealPulse;
    if (!pulse) return 0;
    const elapsed = performance.now() - pulse.startMs;
    if (elapsed >= pulse.duration) return 0;
    if (elapsed <= pulse.holdMs) return 1;
    return Math.max(0, 1 - (elapsed - pulse.holdMs) / (pulse.duration - pulse.holdMs));
  }

  /** Draw the active grove seal-break pulse, if one is playing. */
  drawGroveSealPulse() {
    const pulse = this.groveSealPulse;
    if (!pulse) return;

    const elapsed = performance.now() - pulse.startMs;
    if (elapsed >= pulse.duration) {
      this.groveSealPulse = null;
      return;
    }

    const { x, y } = axialToPixel(pulse.q, pulse.r);
    const sx = x + this.offsetX;
    const sy = y + this.offsetY;
    if (!this.isHexInViewport(sx, sy, CONFIG.HEX_RADIUS * 2.5)) return;

    const strength = this.getGroveSealPulseStrength();
    if (strength <= 0.01) return;

    const ctx = this.ctx;
    const base = CONFIG.HEX_RADIUS;
    ctx.save();

    // Darken the hex, then a hot crack so the break reads against the grove burn outline.
    this.drawHex(sx, sy, `rgba(48, 0, 0, ${0.72 * strength})`, null, 0);
    this.drawHex(sx, sy, `rgba(255, 40, 24, ${0.55 * strength})`, null, 0);
    this._strokeSealHexRing(sx, sy, base * 1.06, '#1A0000', strength, 16);
    this._strokeSealHexRing(sx, sy, base * 1.02, '#FFE4E4', strength, 8);
    this._strokeSealHexRing(sx, sy, base * 0.96, '#FF2A1A', strength, 4);

    const verts = getHexVertices(sx, sy, base * 0.92);
    ctx.globalAlpha = strength;
    ctx.strokeStyle = '#FFD2C8';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(verts[5].x, verts[5].y);
    ctx.lineTo(sx, sy);
    ctx.lineTo(verts[2].x, verts[2].y);
    ctx.moveTo(verts[0].x, verts[0].y);
    ctx.lineTo(sx + base * 0.08, sy + base * 0.05);
    ctx.lineTo(verts[3].x, verts[3].y);
    ctx.stroke();

    for (let i = 0; i < pulse.rings.length; i++) {
      const ring = pulse.rings[i];
      const t = elapsed - ring.delay;
      if (t < 0 || t >= ring.dur) continue;
      const p = t / ring.dur;
      const eased = 1 - Math.pow(1 - p, 3.2);
      const wobble = Math.sin(p * Math.PI * 2.6) * (1 - p) * 0.018;
      const scale = 1 + eased * ring.grow + wobble;
      const alpha = Math.pow(1 - p, 1.05) * strength;
      const width = 7.5 - p * 3.4;
      const radius = base * scale;
      this._strokeSealHexRing(sx, sy, radius, '#3A0000', alpha * 0.7, width + 12);
      this._strokeSealHexRing(sx, sy, radius, '#FFD0D0', alpha * 0.55, width + 6);
      this._strokeSealHexRing(sx, sy, radius, '#FF3A28', alpha, Math.max(2.4, width));
    }

    ctx.restore();
  }

  /**
   * @param {string} towerId
   */
  startTowerFocusPulse(towerId) {
    const now = performance.now();
    const RING_SPAWN_INTERVAL = 1171.875;
    this.towerFocusPulseRings.set(towerId, {
      rings: [],
      lastSpawnTime: now - RING_SPAWN_INTERVAL,
      screenX: 0,
      screenY: 0,
      endTime: now + 2800,
    });
  }

  /** @param {string} towerId */
  clearTowerFocusPulse(towerId) {
    this.towerFocusPulseRings.delete(towerId);
  }

  /** @param {string} towerId */
  startTowerPierceHint(towerId) {
    if (!towerId) {
      this.clearTowerPierceHint();
      return;
    }
    if (this.towerPierceHint?.towerId === towerId) return;

    this.towerPierceHint = {
      towerId,
      flashStartMs: performance.now(),
      secondFlash: false,
    };
  }

  clearTowerPierceHint() {
    this.towerPierceHint = null;
  }

  /**
   * Brief white overlay on the buried tower hex (visible pierce hint).
   * @returns {number} Alpha 0–1, or 0 when flash finished
   */
  getTowerPierceFlashAlpha() {
    const hint = this.towerPierceHint;
    if (!hint) return 0;

    const elapsed = performance.now() - hint.flashStartMs;
    const flashMs = CONFIG.TOWER_PIERCE_FLASH_MS ?? 420;
    if (elapsed >= flashMs) return 0;

    const t = elapsed / flashMs;
    const peak = 0.58;
    if (t < 0.22) return (t / 0.22) * peak;
    return peak * (1 - (t - 0.22) / 0.78);
  }

  /**
   * Bright white rim on the last-interacted tower hex (keyboard shortcut target).
   */
  drawLastInteractedTowerHexBorder() {
    const towerId = this.gameState?.lastInteractedTowerId;
    if (!towerId || !this.gameState?.towerSystem) return;

    const tower = this.gameState.towerSystem.getTower(towerId);
    if (!tower) return;

    const { x, y } = axialToPixel(tower.q, tower.r);
    const screenX = x + this.offsetX;
    const screenY = y + this.offsetY;

    if (!this.isHexInViewport(screenX, screenY)) return;

    const lineWidth = CONFIG.AOE_CLUSTER_HOVER_OUTLINE_WIDTH || 2.5;
    const stroke = 'rgba(255, 255, 255, 0.7)';

    this.ctx.save();
    this.ctx.globalAlpha = 1;
    this.drawHex(screenX, screenY, null, stroke, lineWidth);
    this.ctx.restore();
  }

  /** White hex overlay above rotation arrows. */
  drawTowerPierceHint() {
    const hint = this.towerPierceHint;
    if (!hint || !this.gameState?.towerSystem) return;

    const alpha = this.getTowerPierceFlashAlpha();
    if (alpha <= 0.01) return;

    const tower = this.gameState.towerSystem.getTower(hint.towerId);
    if (!tower) {
      this.clearTowerPierceHint();
      return;
    }

    const { x, y } = axialToPixel(tower.q, tower.r);
    const sx = x + this.offsetX;
    const sy = y + this.offsetY;

    this.ctx.save();
    this.drawHex(sx, sy, `rgba(255, 255, 255, ${alpha})`, null, 0);
    this.ctx.restore();
  }

  /**
   * Focus pulse rings (blue), finite spawn window — same timing as upgrade rings.
   * @param {string} towerId
   * @param {number} screenX
   * @param {number} screenY
   */
  updateFocusPulseRings(towerId, screenX, screenY) {
    const now = performance.now();
    const RING_DURATION = 2343.75;
    const RING_SPAWN_INTERVAL = 1171.875;
    const FADE_IN_DURATION = 350;
    const MAX_SCALE = 1.75;

    if (!this.towerFocusPulseRings.has(towerId)) return;

    const ringData = this.towerFocusPulseRings.get(towerId);
    ringData.screenX = screenX;
    ringData.screenY = screenY;
    const rings = ringData.rings;
    const canSpawn = now < (ringData.endTime || 0);

    if (canSpawn && (now - ringData.lastSpawnTime) >= RING_SPAWN_INTERVAL) {
      rings.push({
        startTime: now,
        scale: 1.0,
        alpha: 0.0,
      });
      ringData.lastSpawnTime = now;
    }

    const activeRings = [];
    for (const ring of rings) {
      const elapsed = now - ring.startTime;
      const progress = Math.min(elapsed / RING_DURATION, 1.0);
      ring.scale = 1.0 + (progress * (MAX_SCALE - 1.0));
      let alpha;
      if (elapsed < FADE_IN_DURATION) {
        const fadeInProgress = Math.max(0, elapsed / FADE_IN_DURATION);
        alpha = fadeInProgress;
      } else {
        const fadeOutProgress = (elapsed - FADE_IN_DURATION) / (RING_DURATION - FADE_IN_DURATION);
        alpha = Math.max(0, 1.0 - Math.min(fadeOutProgress, 1.0));
      }
      ring.alpha = alpha;
      activeRings.push(ring);
    }

    ringData.rings = activeRings.filter(
      (ring) => ring.alpha > 0.01 || now - ring.startTime < RING_DURATION
    );

    if (!canSpawn && ringData.rings.length === 0) {
      this.towerFocusPulseRings.delete(towerId);
    } else {
      this.towerFocusPulseRings.set(towerId, ringData);
    }
  }

  /** Draw focus pulse rings (Tower Status click-to-focus; after path borders). */
  drawAllTowerFocusPulseRings() {
    if (!this.towerFocusPulseRings?.size) return;
    const ringColor = '#FFFFFF';

    this.ctx.save();

    for (const [, ringData] of this.towerFocusPulseRings.entries()) {
      const rings = ringData.rings;
      const sx = ringData.screenX;
      const sy = ringData.screenY;
      if (!this.isHexInViewport(sx, sy, CONFIG.HEX_RADIUS * 2)) {
        continue;
      }

      for (const ring of rings) {
        if (ring.alpha > 0.01) {
          const hexRadius = CONFIG.HEX_RADIUS * ring.scale;
          this._strokeUpgradeHexRing(sx, sy, hexRadius, ringColor, ring.alpha);
        }
      }
    }

    this.ctx.restore();
  }


  /**
   * Late pass: draining fire rim on burning towers and map pickups (matches fire overlay drain).
   * @param {import('../systems/gridSystem.js').GridSystem} gridSystem
   */
  drawBurningOccupiedHexBorders(gridSystem) {
    if (!gridSystem) return;

    const burningHexes = gridSystem.getBurningHexes();

    for (let i = 0; i < burningHexes.length; i++) {
      const hex = burningHexes[i];
      if (!hexQualifiesForDrainingFireBorder(hex)) continue;

      const { x, y } = axialToPixel(hex.q, hex.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      this.drawDrainingHexBorder(screenX, screenY, hex);
    }
  }

  /**
   * Draw tower spray (water line)
   * @param {Object} tower - Tower data
   * @param {Array} affectedHexes - Hexes being sprayed
   */
  /**
   * Draw an animated water beam with gradient (thin version for visual cohesion)
   * @param {Object} tower - Tower object
   * @param {number} startX - Starting X position
   * @param {number} startY - Starting Y position
   * @param {number} endX - Ending X position
   * @param {number} endY - Ending Y position
   */
  drawWaterBeam(tower, startX, startY, endX, endY, beamIndex = 0, widthScale = 1) {
    if (CONFIG.ORGANIC_WATER_STREAMS) {
      this._drawOrganicWaterBeam(tower, startX, startY, endX, endY, beamIndex, widthScale);
      return;
    }

    const powerLevel = tower.powerLevel || 1;
    const visualBoost = this._getJetSpreadPowerVisualBoost(powerLevel);
    
    // Beam thickness: 3px base + 3px per power level (L3 +10% / L4 +20%)
    const baseThickness = 3;
    const lineWidth = (baseThickness + (powerLevel - 1) * 3) * visualBoost; // Level 1: 3px, Level 2: 6px, Level 3: 9.9px, Level 4: 14.4px
    
    // Animated gradient for flowing water effect
    const time = performance.now() * 0.002; // Slower animation
    const flowPosition = (time % 1.0) * 2 - 1; // -1 to 1
    const spotWidth = 0.3; // Width of bright spot
    
    // Create gradient along the beam
    const distance = Math.sqrt((endX - startX) ** 2 + (endY - startY) ** 2);
    const gradient = this.ctx.createLinearGradient(startX, startY, endX, endY);
    
    // Water colors (blue to white spectrum) with 0.7 opacity (L3 +10% / L4 +20%)
    const opacity = 0.7 * visualBoost;
    const darkBlue = `rgba(50, 150, 255, ${opacity})`;
    const blueColor = `rgba(100, 200, 255, ${opacity})`;
    const brightBlue = `rgba(150, 230, 255, ${opacity})`;
    const whiteBlue = `rgba(200, 240, 255, ${opacity})`;
    
    // Add gradient stops with animated bright spot
    for (let i = 0; i <= 10; i++) {
      const pos = i / 10;
      let color;
      
      // Calculate distance from animated bright spot
      const distFromSpot = Math.abs(pos - (flowPosition * 0.5 + 0.5));
      
      if (distFromSpot < spotWidth) {
        // Bright spot (flowing effect)
        const intensity = 1 - (distFromSpot / spotWidth);
        color = whiteBlue;
      } else if (pos < 0.2) {
        color = darkBlue; // Start darker
      } else if (pos < 0.5) {
        color = blueColor;
      } else if (pos < 0.8) {
        color = brightBlue;
      } else {
        color = darkBlue; // End darker
      }
      
      gradient.addColorStop(pos, color);
    }
    
    // Draw the beam
    this.ctx.save();
    this.ctx.strokeStyle = gradient;
    this.ctx.lineWidth = lineWidth;
    this.ctx.lineCap = 'round';
    this.ctx.beginPath();
    this.ctx.moveTo(startX, startY);
    this.ctx.lineTo(endX, endY);
    this.ctx.stroke();
    this.ctx.restore();
  }

  /**
   * Organic jet/spread stream: tapered liquid rope with flow streaks, glints, nozzle flare
   * and pinch-off drops (waterFx.drawWaterStream), plus a landing splash at the target hex.
   * Spread fans share one nozzle flare (beam 0).
   */
  _drawOrganicWaterBeam(tower, startX, startY, endX, endY, beamIndex = 0, widthScale = 1) {
    const powerLevel = tower.powerLevel || 1;
    const visualBoost = this._getJetSpreadPowerVisualBoost(powerLevel);
    const coreWidth = (2.2 + (powerLevel - 1) * 2.1) * visualBoost;
    const isSpread = tower.type === CONFIG.TOWER_TYPE_SPREAD;
    const half = (coreWidth * 0.8 + 1.9) * (isSpread ? 0.84 : 1) * widthScale;
    let seed = this._waterStreamSeeds?.get(tower.id);
    if (seed === undefined) {
      if (!this._waterStreamSeeds) this._waterStreamSeeds = new Map();
      seed = heroBlessingPhaseFromSeed(String(tower.id || `${tower.q},${tower.r}`));
      this._waterStreamSeeds.set(tower.id, seed);
    }
    drawWaterStream(this.ctx, startX, startY, endX, endY, {
      half,
      t: performance.now() / 1000,
      seed: seed + beamIndex * 1.37,
      simple: this.isSimplifiedWaterVisualsEnabled(),
      nozzle: beamIndex === 0,
      tipReach: CONFIG.HEX_RADIUS * 0.42,
      motion: this._mapPolishMotion(),
    });
    this._drawStreamLandingSplash(endX, endY, half, seed + beamIndex * 1.37);
  }

  /** Looping ripples where a stream lands, so it reads as hitting that hex. */
  _drawStreamLandingSplash(x, y, half, seed) {
    const motion = this._mapPolishMotion();
    const ctx = this.ctx;
    const ring = ringSprite([190, 232, 255]);
    const base = ctx.globalAlpha;
    const t = performance.now() / 1000;
    const maxR = Math.min(CONFIG.HEX_RADIUS * 0.5, half * 4.2 + 6);
    for (let i = 0; i < 2; i++) {
      const k = t * 2.1 + seed * 0.29 + i * 0.5;
      const u = motion ? k - Math.floor(k) : 0.35 + i * 0.3;
      const r = maxR * (0.25 + 0.75 * u);
      ctx.globalAlpha = base * (1 - u) * 0.8;
      ctx.drawImage(ring, x - r, y - r * 0.55, r * 2, r * 1.1);
    }
    ctx.globalAlpha = base;
  }

  /**
   * Visual stream targets for a spread tower: one stream to the farthest hit hex, then more
   * until every hit hex has water crossing it or landing in it (shower head). Gameplay
   * targeting is unaffected. World (un-offset) pixel coords; the stream nearest the facing
   * direction comes first so it owns the nozzle flare.
   */
  _getSpreadShowerTargets(tower, affectedHexes) {
    const key = `${tower.q},${tower.r},${tower.direction},${affectedHexes.length},${affectedHexes[0]?.q},${affectedHexes[0]?.r},${affectedHexes[affectedHexes.length - 1]?.q}`;
    if (!this._spreadShowerCache) this._spreadShowerCache = new Map();
    const hit = this._spreadShowerCache.get(tower.id);
    if (hit && hit.key === key) return hit.targets;

    const { x: ox, y: oy } = axialToPixel(tower.q, tower.r);
    const pts = [];
    for (let i = 0; i < affectedHexes.length; i++) {
      const h = affectedHexes[i];
      const { x, y } = axialToPixel(h.q, h.r);
      const dx = x - ox;
      const dy = y - oy;
      const d = Math.hypot(dx, dy);
      if (d < 1) continue;
      pts.push({ x, y, dx, dy, d });
    }
    pts.sort((a, b) => b.d - a.d);
    const reach = CONFIG.HEX_RADIUS * 0.5;
    const streams = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let covered = false;
      for (let j = 0; j < streams.length && !covered; j++) {
        const st = streams[j];
        const along = p.dx * st.ux + p.dy * st.uy;
        if (along <= 0 || along > st.d + 1) continue;
        covered = Math.abs(p.dx * st.uy - p.dy * st.ux) < reach;
      }
      if (!covered) streams.push({ x: p.x, y: p.y, ux: p.dx / p.d, uy: p.dy / p.d, d: p.d });
    }
    const facing = getDirectionAngle(tower.direction);
    const off = (st) => {
      let a = Math.atan2(st.uy, st.ux) - facing;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };
    streams.sort((a, b) => Math.abs(off(a)) - Math.abs(off(b)) || off(a) - off(b));
    const targets = streams.map((st) => ({ x: st.x, y: st.y }));
    this._spreadShowerCache.set(tower.id, { key, targets });
    return targets;
  }

  /**
   * Soft additive halo around a water beam — cheap depth for full visuals only.
   * Drawn once per stream axis (not stacked per hex).
   * Caller should already be inside the water-visuals alpha scale when applicable.
   */
  drawWaterBeamBloom(tower, startX, startY, endX, endY) {
    if (this.isSimplifiedWaterVisualsEnabled() || CONFIG.DISABLE_ALL_WATER_EFFECTS) return;
    // Organic streams paint their own bloom inside drawWaterStream.
    if (CONFIG.ORGANIC_WATER_STREAMS) return;
    const dx = endX - startX;
    const dy = endY - startY;
    if (dx * dx + dy * dy < 4) return;

    const powerLevel = tower.powerLevel || 1;
    const visualBoost = this._getJetSpreadPowerVisualBoost(powerLevel);
    const coreWidth = (3 + (powerLevel - 1) * 3) * visualBoost;
    const organic = !!CONFIG.ORGANIC_WATER_STREAMS;

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighter';
    this.ctx.lineCap = 'round';
    this.ctx.beginPath();
    this.ctx.moveTo(startX, startY);
    this.ctx.lineTo(endX, endY);

    if (organic) {
      // Wider, fainter nebulous aura — stays on the stream axis (no hex spill).
      // Three cheap strokes beat hundreds of large glow particles for the same look.
      this.ctx.strokeStyle = `rgba(80, 170, 255, ${0.10 * visualBoost})`;
      this.ctx.lineWidth = coreWidth * 4.6;
      this.ctx.stroke();
      this.ctx.strokeStyle = `rgba(140, 210, 255, ${0.14 * visualBoost})`;
      this.ctx.lineWidth = coreWidth * 2.6;
      this.ctx.stroke();
      this.ctx.strokeStyle = `rgba(210, 240, 255, ${0.12 * visualBoost})`;
      this.ctx.lineWidth = coreWidth * 1.25;
      this.ctx.stroke();
    } else {
      this.ctx.strokeStyle = `rgba(110, 190, 255, ${0.16 * visualBoost})`;
      this.ctx.lineWidth = coreWidth * 3.2;
      this.ctx.stroke();

      this.ctx.strokeStyle = `rgba(190, 235, 255, ${0.1 * visualBoost})`;
      this.ctx.lineWidth = coreWidth * 1.55;
      this.ctx.stroke();
    }
    this.ctx.restore();
  }

  drawTowerSpray(tower, affectedHexes, isSelected = false, isDragging = false) {
    if (!affectedHexes || affectedHexes.length === 0) return;
    
    const { x: startX, y: startY } = axialToPixel(tower.q, tower.r);
    const screenStartX = startX + this.offsetX;
    const screenStartY = startY + this.offsetY;

    // Viewport culling: skip spray rendering for offscreen towers (unless selected/dragging)
    if (!isSelected && !isDragging && !this.isHexInViewport(screenStartX, screenStartY, CONFIG.PARTICLE_CULL_MARGIN)) {
      return;
    }

    // Bomber / charge aim markers are drawn later in drawAllBomberTrajectoryOverlays / drawAllChargeTrajectoryOverlays
    if (tower.type === CONFIG.TOWER_TYPE_BOMBER || tower.type === CONFIG.TOWER_TYPE_CHARGE) return;

    // Upgrade/sellback/etc. overlays pause combat visuals; keep continuous water FX off so
    // dozens of jet/spread towers don't keep spawning beams/particles under the modal.
    // Dungeon flood/reward stays enabled so geyser spray remains visible.
    const gs = this.gameState;
    if (
      gs?.isUpgradeSelectionMode ||
      gs?.isTowerSellbackMode ||
      gs?.isRepairSelectionMode ||
      gs?.isPartsRecycleMode
    ) {
      return;
    }

    const wVis = this.getWaterVisualAlphaScale();
    const streamLift =
      tower.type === CONFIG.TOWER_TYPE_JET || tower.type === CONFIG.TOWER_TYPE_SPREAD
        ? this.getJetStreamVisibilityLift()
        : 1;

    const rangeHexBonus = getTowerRangeHexBonusForGameState(
      this.gameState,
      typeof window !== 'undefined' ? window.gameLoop : null
    ) + getTowerSuperchargeRangeBonus(this.gameState, tower.type);

    // Rain/pulsing AOE tint: placement phase only (not during active waves, including with Range Extender).
    // Hovered tower is skipped here and redrawn later (2× opacity, above other AOE fills).
    const showAoeOverlay = this.gameState?.wave?.isPlacementPhase;
    if (showAoeOverlay && !this._isTowerHexHovered(tower)) {
      const overlayFill =
        tower.type === CONFIG.TOWER_TYPE_RAIN
          ? CONFIG.AOE_HEX_OVERLAY_RAIN
          : tower.type === CONFIG.TOWER_TYPE_PULSING
            ? CONFIG.AOE_HEX_OVERLAY_PULSING
            : null;
      if (overlayFill) {
        this._drawAoeHexOverlayFill(affectedHexes, overlayFill);
      }
    }

    // Diagnostic kill-switch: no water streams/beams or particle spawning at all.
    // Placement-phase AoE overlay above still draws so targeting stays legible.
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS) return;

    // Rain and pulsing towers don't paint anything in this function — they only
    // spawn particles that drawAllWaterParticles() renders later. Skip the ctx
    // save/restore + globalAlpha mutation entirely for them (60 Hz × N towers
    // adds up when nothing is being drawn between the save and restore).
    if (tower.type === CONFIG.TOWER_TYPE_RAIN) {
      if (CONFIG.USE_WATER_PARTICLES && this.gameState?.wave?.isActive) {
        this.generateRainParticles(tower, affectedHexes);
      }
      return;
    }
    if (tower.type === CONFIG.TOWER_TYPE_PULSING) {
      // Primary spawn is updatePulseBursts() via pendingPulseBurst / pulseBurstId.
      // flashTime-edge fallback covers older paths that only bump flashTime.
      if (CONFIG.USE_WATER_PARTICLES && this.gameState?.wave?.isActive) {
        const burstId = tower.pulseBurstId || 0;
        const lastId = this._pulsingLastBurstIdByTower.get(tower.id) || 0;
        if (burstId > lastId) {
          if (this.spawnPulseBurst(tower)) {
            this._pulsingLastBurstIdByTower.set(tower.id, burstId);
            tower.pendingPulseBurst = false;
          }
        } else if (tower.flashTime > 0) {
          const prevFlash = this._pulsingLastFlashTimeByTower.get(tower.id) ?? 0;
          if (tower.flashTime > prevFlash) {
            this.spawnPulseBurst(tower);
          }
          this._pulsingLastFlashTimeByTower.set(tower.id, tower.flashTime);
        } else if (this._pulsingLastFlashTimeByTower.has(tower.id)) {
          this._pulsingLastFlashTimeByTower.delete(tower.id);
        }
      }
      return;
    }

    this.ctx.save();
    this.ctx.globalAlpha *= wVis * streamLift;

    // Continuous jet/spread streams only while the wave is running, or when this
    // tower is selected/dragged. Pre-wave placement used to treat every tower as
    // actively spraying (full beams + particles × N towers → severe FPS loss).
    const waveActive = !!this.gameState?.wave?.isActive;
    const preWavePlacement = isPreWavePlacementIdle(this.gameState);
    const isHoveredTower = this._isTowerHexHovered(tower);
    const allowContinuousSpray = waveActive || isSelected || isDragging;
    // Placement idle neither simulates nor draws water particles; any spawned here would
    // sit frozen (e.g. at a pre-rotation angle) and all flush out together on wave start.
    const spawnSprayParticles = !preWavePlacement;
    const showRangePreview =
      !allowContinuousSpray &&
      (isSelected || isDragging || (preWavePlacement && isHoveredTower));

    if (tower.type === CONFIG.TOWER_TYPE_SPREAD) {
      // Draw spread tower spray
      if (CONFIG.USE_WATER_PARTICLES && allowContinuousSpray) {
        if (affectedHexes.length > 0) {
        // Organic: shower head — a stream lands in every hit hex. Legacy: the five gameplay jets.
        const endpoints = CONFIG.ORGANIC_WATER_STREAMS
          ? this._getSpreadShowerTargets(tower, affectedHexes)
          : getSpreadTowerSprayEndpoints(
            tower.q, tower.r, tower.direction, getSpreadTowerRange(tower.rangeLevel) + rangeHexBonus
          );
        // More streams → each a bit thinner and emitting less, so the fan costs about the same.
        const streamShare = Math.min(1, 5 / endpoints.length);
        const widthScale = Math.max(0.72, Math.sqrt(streamShare));
        endpoints.forEach((endpoint, index) => {
          const screenTargetX = endpoint.x + this.offsetX;
          const screenTargetY = endpoint.y + this.offsetY;
          
          // Soft bloom under the beam (full visuals only)
          this.drawWaterBeamBloom(tower, screenStartX, screenStartY, screenTargetX, screenTargetY);
          // Draw thin animated water beam underneath particles
          this.drawWaterBeam(tower, screenStartX, screenStartY, screenTargetX, screenTargetY, index, widthScale);
          
          // Emit from an evenly spaced subset of streams (each stream has its own spawn timer).
          const emits = Math.floor((index + 1) * streamShare) > Math.floor(index * streamShare);
          if (spawnSprayParticles && emits) {
            // Generate main spray particles (pass index to identify center beam for special adjustments)
            this.generateSprayParticles(tower, screenStartX, screenStartY, screenTargetX, screenTargetY, index);
            
            // Generate tiny filler particles for visual coverage (pass index to identify center beam)
            this.generateFillerParticles(tower, screenStartX, screenStartY, screenTargetX, screenTargetY, index);
          }
        });
        }
        
        // Particle updates are handled globally in Renderer.render() to avoid double-updating.
      } else if (showRangePreview || (!CONFIG.USE_WATER_PARTICLES && this.gameState?.wave?.isPlacementPhase)) {
        // Range preview lines during placement / drag (no continuous particle spray)
          const range = getSpreadTowerRange(tower.rangeLevel) + rangeHexBonus;
          const endpoints = getSpreadTowerSprayEndpoints(tower.q, tower.r, tower.direction, range);
          
        // Draw solid lines from tower center to each endpoint
        endpoints.forEach(endpoint => {
          const screenTargetX = endpoint.x + this.offsetX;
          const screenTargetY = endpoint.y + this.offsetY;
          
          // Draw straight line from tower to endpoint
          this.ctx.beginPath();
          this.ctx.moveTo(screenStartX, screenStartY);
          this.ctx.lineTo(screenTargetX, screenTargetY);
          this.ctx.strokeStyle = CONFIG.COLOR_WATER;
          this.ctx.lineWidth = 4;
          this.ctx.stroke();
          
          // If this is a border termination, draw a small circle to indicate it
          if (endpoint.isBorder) {
            this.ctx.beginPath();
            this.ctx.arc(screenTargetX, screenTargetY, 3, 0, 2 * Math.PI);
            this.ctx.fillStyle = CONFIG.COLOR_WATER;
            this.ctx.fill();
          }
        });
      }
    } else {
      // Draw water spray for Jet towers (single direction)
      if (CONFIG.USE_WATER_PARTICLES && allowContinuousSpray) {
        // Generate water particles for jet tower spray
        if (affectedHexes.length > 0) {
          // Jet hexes sit on one straight axis — emit + draw once to the farthest
          // hex only. Per-hex spawn used to stack fillers along the same line and
          // burn the global particle budget (causing heartbeat thinning mid-wave).
          let farHex = null;
          let farDist2 = -1;
          for (let h = 0; h < affectedHexes.length; h++) {
            const hex = affectedHexes[h];
            const dq = hex.q - tower.q;
            const dr = hex.r - tower.r;
            const dist2 = dq * dq + dr * dr + (dq + dr) * (dq + dr);
            if (dist2 > farDist2) {
              farDist2 = dist2;
              farHex = hex;
            }
          }

          if (farHex && farDist2 > 0) {
            const { x, y } = axialToPixel(farHex.q, farHex.r);
            const farScreenX = x + this.offsetX;
            const farScreenY = y + this.offsetY;
            this.drawWaterBeamBloom(
              tower,
              screenStartX,
              screenStartY,
              farScreenX,
              farScreenY
            );
            this.drawWaterBeam(tower, screenStartX, screenStartY, farScreenX, farScreenY);
            if (spawnSprayParticles) {
              this.generateSprayParticles(tower, screenStartX, screenStartY, farScreenX, farScreenY, 0);
              this.generateFillerParticles(tower, screenStartX, screenStartY, farScreenX, farScreenY, 0);
            }
          }
        }
        
        // Particle updates are handled globally in Renderer.render() to avoid double-updating.
      } else if (showRangePreview || (!CONFIG.USE_WATER_PARTICLES && this.gameState?.wave?.isPlacementPhase)) {
          // Draw solid lines for jet towers (range preview / particles-disabled fallback)
        affectedHexes.forEach(hex => {
          const { x, y } = axialToPixel(hex.q, hex.r);
          const screenX = x + this.offsetX;
          const screenY = y + this.offsetY;
          
          // Draw water spray line
          this.ctx.beginPath();
          this.ctx.moveTo(screenStartX, screenStartY);
          this.ctx.lineTo(screenX, screenY);
          this.ctx.strokeStyle = CONFIG.COLOR_WATER;
          this.ctx.lineWidth = 4;
          this.ctx.stroke();
        });
      }
    }

    this.ctx.restore();
  }

  /**
   * @param {object} tower
   * @returns {boolean}
   */
  _isTowerHexHovered(tower) {
    const hovered = this.gameState?.inputHandler?.hoveredHex;
    return !!(tower && hovered && hovered.q === tower.q && hovered.r === tower.r);
  }

  /**
   * Fill a batch of hexes with a solid AOE tint (single path for stacking).
   * @param {Array<{q: number, r: number}>} hexes
   * @param {string} fillStyle
   */
  _drawAoeHexOverlayFill(hexes, fillStyle) {
    if (!hexes?.length || !fillStyle) return;
    this.ctx.save();
    this.ctx.fillStyle = fillStyle;
    this.ctx.beginPath();
    for (let i = 0; i < hexes.length; i++) {
      const hex = hexes[i];
      const { x, y } = axialToPixel(hex.q, hex.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      const vertices = getHexVertices(screenX, screenY);
      this.ctx.moveTo(vertices[0].x, vertices[0].y);
      for (let v = 1; v < vertices.length; v++) {
        this.ctx.lineTo(vertices[v].x, vertices[v].y);
      }
      this.ctx.closePath();
    }
    this.ctx.fill();
    this.ctx.restore();
  }

  /**
   * Hovered rain/pulsing/jet/spread: placement rain/pulsing AOE at 2× opacity; all four get a white range perimeter.
   * @param {import('../systems/towerSystem.js').TowerSystem} towerSystem
   */
  drawHoveredRainPulsingAoeOverlay(towerSystem) {
    if (!towerSystem?.getAllTowers) return;

    const hovered = this.gameState?.inputHandler?.hoveredHex;
    if (!hovered) return;

    const tower = towerSystem.getTowerAt?.(hovered.q, hovered.r)
      || towerSystem.getAllTowers().find((t) => t.q === hovered.q && t.r === hovered.r);
    if (!tower?.affectedHexes?.length) return;

    const isRain = tower.type === CONFIG.TOWER_TYPE_RAIN;
    const isPulsing = tower.type === CONFIG.TOWER_TYPE_PULSING;
    const isJet = tower.type === CONFIG.TOWER_TYPE_JET;
    const isSpread = tower.type === CONFIG.TOWER_TYPE_SPREAD;
    if (!isRain && !isPulsing && !isJet && !isSpread) return;

    const isPlacement = !!this.gameState?.wave?.isPlacementPhase;
    if (isPlacement && (isRain || isPulsing)) {
      const overlayFill = isRain
        ? CONFIG.AOE_HEX_OVERLAY_RAIN_HOVER
        : CONFIG.AOE_HEX_OVERLAY_PULSING_HOVER;
      this._drawAoeHexOverlayFill(tower.affectedHexes, overlayFill);
    }

  }

  /**
   * Impact / range hex groups that should get the hover white rim (one or more clusters per tower).
   * @param {object} tower
   * @param {import('../systems/towerSystem.js').TowerSystem} towerSystem
   * @returns {Array<Array<{q: number, r: number}>>}
   */
  _collectHoveredTowerAoeOutlineHexSets(tower, towerSystem) {
    const gs = this.gameState;
    if (!tower || !towerSystem) return [];
    const hovered = gs?.inputHandler?.hoveredHex;
    const isHoveredTower = !!(hovered && hovered.q === tower.q && hovered.r === tower.r);
    const chargeModalId = getChargeModeModalTowerId();
    const showChargePicker = tower.type === CONFIG.TOWER_TYPE_CHARGE && tower.id === chargeModalId;
    if (!isHoveredTower && !showChargePicker) return [];

    if (
      tower.type === CONFIG.TOWER_TYPE_RAIN
      || tower.type === CONFIG.TOWER_TYPE_PULSING
      || tower.type === CONFIG.TOWER_TYPE_JET
      || tower.type === CONFIG.TOWER_TYPE_SPREAD
    ) {
      return tower.affectedHexes?.length ? [tower.affectedHexes] : [];
    }

    if (tower.type === CONFIG.TOWER_TYPE_PERIMETER && isHoveredTower) {
      const previewRing = getPerimeterModePreviewRing();
      const ring = tower.id === getPerimeterModeModalTowerId() && previewRing != null
        ? previewRing
        : tower.perimeterRing;
      const ringHexes = this._getPerimeterRingHexes(tower.q, tower.r, ring);
      return ringHexes.length ? [ringHexes] : [];
    }

    if (tower.type === CONFIG.TOWER_TYPE_CHARGE) {
      const previewDistance = getChargeModePreviewDistance();
      const previewImpactMode = getChargeModePreviewImpactMode();
      let distanceToDraw = null;
      let impactModeToDraw = normalizeChargeMode(tower.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT);
      const maxReach = towerSystem.getMaxChargeStepsInDirection(tower.q, tower.r, tower.direction);
      if (showChargePicker) {
        const current = clampChargeTargetDistance(
          tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT,
          maxReach,
        );
        distanceToDraw = previewDistance != null
          ? clampChargeTargetDistance(previewDistance, maxReach)
          : current;
        if (previewImpactMode != null) impactModeToDraw = previewImpactMode;
      } else if (isHoveredTower) {
        distanceToDraw = tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT;
      }
      if (distanceToDraw == null) return [];
      const targetHex = getHexInDirection(tower.q, tower.r, tower.direction, distanceToDraw);
      if (!targetHex || !gs?.gridSystem?.getHex(targetHex.q, targetHex.r)) return [];
      return [getChargeImpactZone(targetHex.q, targetHex.r, impactModeToDraw)];
    }

    if (tower.type === CONFIG.TOWER_TYPE_BOMBER && isHoveredTower) {
      const minDetonate = Math.max(1, Math.floor(getBomberMinDistance() || 1));
      const line = tower.affectedHexes || [];
      const impactLevel = tower.powerLevel || 1;
      const rangeHexBonus = getTowerRangeHexBonusForGameState(
        gs,
        typeof window !== 'undefined' ? window.gameLoop : null,
      ) + getTowerSuperchargeRangeBonus(gs, CONFIG.TOWER_TYPE_BOMBER);
      const sets = [];
      for (let i = 1; i < line.length; i++) {
        if (i < minDetonate) continue;
        const hex = line[i];
        if (!gs?.gridSystem?.getHex(hex.q, hex.r)) continue;
        sets.push(getBomberImpactZone(hex.q, hex.r, impactLevel, rangeHexBonus));
      }
      return sets;
    }

    return [];
  }

  /**
   * Top z-index pass: bright white AOe rim when hovering (or charge target picker open).
   * @param {import('../systems/towerSystem.js').TowerSystem} towerSystem
   */
  drawAllHoveredTowerAoePerimeterOutlines(towerSystem) {
    if (!towerSystem?.getAllTowers) return;
    const gs = this.gameState;
    const hovered = gs?.inputHandler?.hoveredHex;
    let tower = null;
    if (hovered) {
      tower = towerSystem.getTowerAt?.(hovered.q, hovered.r)
        || towerSystem.getAllTowers().find((t) => t.q === hovered.q && t.r === hovered.r);
    }
    const chargeModalId = getChargeModeModalTowerId();
    if (!tower && chargeModalId) {
      tower = towerSystem.getTower?.(chargeModalId);
    }
    if (!tower) return;

    const hexSets = this._collectHoveredTowerAoeOutlineHexSets(tower, towerSystem);
    if (!hexSets.length) return;

    const stroke = CONFIG.AOE_CLUSTER_HOVER_OUTLINE || 'rgba(255, 255, 255, 1)';
    const lineWidth = CONFIG.AOE_CLUSTER_HOVER_OUTLINE_WIDTH || 2.5;

    this.ctx.save();
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
    for (let s = 0; s < hexSets.length; s++) {
      this._drawAoeClusterPerimeterOutline(hexSets[s], stroke, lineWidth);
    }
    this.ctx.restore();
  }

  /**
   * Valid on-map hexes for a perimeter tower's selected target ring.
   * @param {number} q
   * @param {number} r
   * @param {number} ring
   * @returns {Array<{q: number, r: number}>}
   */
  _getPerimeterRingHexes(q, r, ring) {
    const clamped = clampPerimeterRing(ring ?? CONFIG.PERIMETER_RING_DEFAULT);
    return getHexesInRing(q, r, clamped).filter((hex) => this.gameState?.gridSystem?.getHex(hex.q, hex.r));
  }

  /**
   * Deep royal-blue tint on a perimeter target ring.
   * @param {Array<{q: number, r: number}>} ringHexes
   * @param {{ hover?: boolean, idle?: boolean }} [options]
   *   hover = 25% stronger than the base tint; idle = half the base tint (rim is a late pass)
   */
  _drawPerimeterRingOverlay(ringHexes, options = {}) {
    if (!ringHexes?.length) return;
    const fill = options.hover
      ? CONFIG.AOE_HEX_OVERLAY_PERIMETER_HOVER
      : CONFIG.AOE_HEX_OVERLAY_PERIMETER;
    if (options.idle) {
      this.ctx.save();
      this.ctx.globalAlpha *= 0.5;
    }
    ringHexes.forEach((hex) => {
      const { x, y } = axialToPixel(hex.q, hex.r);
      this.drawHex(x + this.offsetX, y + this.offsetY, fill, null);
    });
    if (options.idle) this.ctx.restore();
  }

  /**
   * Perimeter target ring: always during placement; on hover any other time.
   * @param {import('../systems/towerSystem.js').TowerSystem} towerSystem
   */
  drawAllPerimeterRingOverlays(towerSystem) {
    if (!towerSystem?.getAllTowers) return;
    const gs = this.gameState;
    const isPlacement = !!gs?.wave?.isPlacementPhase;
    const hovered = gs?.inputHandler?.hoveredHex;
    const modalTowerId = getPerimeterModeModalTowerId();
    const previewRing = getPerimeterModePreviewRing();

    for (const tower of towerSystem.getAllTowers()) {
      if (tower.type !== CONFIG.TOWER_TYPE_PERIMETER) continue;

      let ringToDraw = null;
      if (tower.id === modalTowerId) {
        ringToDraw = previewRing != null ? previewRing : tower.perimeterRing;
      } else if (isPlacement) {
        ringToDraw = tower.perimeterRing;
      } else if (hovered && hovered.q === tower.q && hovered.r === tower.r) {
        ringToDraw = tower.perimeterRing;
      }

      if (ringToDraw == null) continue;

      const isHoveredTower = hovered && hovered.q === tower.q && hovered.r === tower.r;
      const idlePlacement = isPlacement && tower.id !== modalTowerId && !isHoveredTower;

      const { x, y } = axialToPixel(tower.q, tower.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      const skipViewportCheck = tower.id === modalTowerId || isPlacement
        || (hovered && hovered.q === tower.q && hovered.r === tower.r);
      if (!skipViewportCheck && !this.isHexInViewport(screenX, screenY, CONFIG.PARTICLE_CULL_MARGIN)) {
        continue;
      }

      const ringHexes = this._getPerimeterRingHexes(tower.q, tower.r, ringToDraw);
      this._drawPerimeterRingOverlay(ringHexes, { hover: isHoveredTower, idle: idlePlacement });
    }
  }

  /**
   * Charge aim trajectory (water-bomb markers along the full path — no bomber dead zone).
   * @param {object} towerSystem
   */
  drawAllChargeTrajectoryOverlays(towerSystem) {
    if (!towerSystem?.getAllTowers) return;
    const towers = towerSystem.getAllTowers();
    const gs = this.gameState;
    const wVis = this.getWaterVisualAlphaScale();

    for (const tower of towers) {
      if (tower.type !== CONFIG.TOWER_TYPE_CHARGE) continue;
      const affectedHexes = tower.affectedHexes;
      if (!affectedHexes || affectedHexes.length <= 1) continue;

      const { x: startX, y: startY } = axialToPixel(tower.q, tower.r);
      const screenStartX = startX + this.offsetX;
      const screenStartY = startY + this.offsetY;
      const isSelected = tower.id === gs?.selectedTowerId;
      const isDragging = gs?.inputHandler?.isDragging && gs?.inputHandler?.dragData?.towerId === tower.id;
      if (!isSelected && !isDragging && !this.isHexInViewport(screenStartX, screenStartY, CONFIG.PARTICLE_CULL_MARGIN)) {
        continue;
      }

      const hovered = gs?.inputHandler?.hoveredHex;
      const isHoveredTower = hovered && hovered.q === tower.q && hovered.r === tower.r;
      const shouldShowTrajectory =
        isSelected || isDragging || isHoveredTower || gs?.wave?.isPlacementPhase;
      if (!shouldShowTrajectory) continue;

      this.ctx.save();
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.globalAlpha = Math.min(1, wVis * 1.22 + 0.06) * this.getBombTowerVisibilityDim();

      const impactLevel = tower.powerLevel || 1;
      const markerScale = 0.4;
      const towerSalt = (tower.id?.length || 0) * 0.31;

      for (let i = 1; i < affectedHexes.length; i++) {
        const hex = affectedHexes[i];
        const prevHex = affectedHexes[i - 1];
        const { x: prevX, y: prevY } = axialToPixel(prevHex.q, prevHex.r);
        const { x, y } = axialToPixel(hex.q, hex.r);
        const screenX = x + this.offsetX;
        const screenY = y + this.offsetY;
        const travelAngle = Math.atan2(y - prevY, x - prevX);
        this._drawBomberWaterProjectile(screenX, screenY, {
          idSalt: towerSalt + i * 0.19,
          impactLevel,
          timeOffset: i * 0.72,
          sizeScale: markerScale,
          jitter: false,
          animationDamp: 0.5,
          chargeTint: true,
          travelAngle,
        });
      }
      this.ctx.restore();
    }
  }

  /**
   * @param {number} q
   * @param {number} r
   * @returns {string}
   */
  _aoeClusterHexKey(q, r) {
    return `${q},${r}`;
  }

  /**
   * Edge bitmask for the outer rim of a hex set (not internal edges).
   * @param {Set<string>} hexKeys
   * @param {number} q
   * @param {number} r
   * @returns {number}
   */
  _aoeClusterPerimeterEdgeMask(hexKeys, q, r) {
    const neighbors = getNeighbors(q, r);
    let mask = 0;
    for (let e = 0; e < 6; e++) {
      const n = neighbors[STATUS_EDGE_TO_NEIGHBOR[e]];
      if (!hexKeys.has(this._aoeClusterHexKey(n.q, n.r))) mask |= 1 << e;
    }
    return mask;
  }

  /**
   * Solid outline around the union of impact hexes (perimeter only).
   * @param {Array<{q: number, r: number}>} impactHexes
   * @param {string} strokeStyle
   * @param {number} lineWidth
   */
  _drawAoeClusterPerimeterOutline(impactHexes, strokeStyle, lineWidth) {
    if (!impactHexes?.length || !strokeStyle) return;
    const hexKeys = new Set();
    const valid = [];
    for (let i = 0; i < impactHexes.length; i++) {
      const hex = impactHexes[i];
      if (!this.gameState?.gridSystem?.getHex(hex.q, hex.r)) continue;
      const key = this._aoeClusterHexKey(hex.q, hex.r);
      if (hexKeys.has(key)) continue;
      hexKeys.add(key);
      valid.push(hex);
    }
    if (!valid.length) return;

    this.ctx.save();
    this.ctx.strokeStyle = strokeStyle;
    this.ctx.lineWidth = lineWidth;
    this.ctx.lineJoin = 'round';
    this.ctx.lineCap = 'round';
    this.ctx.beginPath();

    for (let h = 0; h < valid.length; h++) {
      const hex = valid[h];
      const edgeMask = this._aoeClusterPerimeterEdgeMask(hexKeys, hex.q, hex.r);
      if (!edgeMask) continue;
      const { x, y } = axialToPixel(hex.q, hex.r);
      const vertices = getHexVertices(x + this.offsetX, y + this.offsetY);
      for (let e = 0; e < 6; e++) {
        if ((edgeMask & (1 << e)) === 0) continue;
        const j = (e + 1) % 6;
        this.ctx.moveTo(vertices[e].x, vertices[e].y);
        this.ctx.lineTo(vertices[j].x, vertices[j].y);
      }
    }
    this.ctx.stroke();
    this.ctx.restore();
  }

  /**
   * Bomber / charge impact cluster fill. Placement idle = 50% opacity; hover adds a white perimeter rim.
   * @param {Array<{q: number, r: number}>} impactHexes
   * @param {{ fill: string, stroke?: string|null, strokeWidth?: number, idle?: boolean, hover?: boolean, drawOutline?: boolean }} [options]
   */
  _drawBombFamilyImpactClusterOverlay(impactHexes, options = {}) {
    if (!impactHexes?.length || !options.fill) return;
    const stroke = options.stroke ?? null;
    const strokeWidth = options.strokeWidth ?? 1.5;
    const usePerHexStroke = !options.hover && stroke;
    const valid = impactHexes.filter((hex) => this.gameState?.gridSystem?.getHex(hex.q, hex.r));
    if (!valid.length) return;

    if (options.idle) this.ctx.save();
    if (options.idle) this.ctx.globalAlpha *= 0.5;

    for (let i = 0; i < valid.length; i++) {
      const hex = valid[i];
      const { x, y } = axialToPixel(hex.q, hex.r);
      this.drawHex(
        x + this.offsetX,
        y + this.offsetY,
        options.fill,
        usePerHexStroke ? stroke : null,
        usePerHexStroke ? strokeWidth : 1,
      );
    }

    if (options.idle) this.ctx.restore();

    if (options.hover && options.drawOutline === true) {
      this._drawAoeClusterPerimeterOutline(
        valid,
        CONFIG.AOE_CLUSTER_HOVER_OUTLINE || 'rgba(255, 255, 255, 1)',
        CONFIG.AOE_CLUSTER_HOVER_OUTLINE_WIDTH || 2.5,
      );
    }
  }

  /**
   * 7-hex impact cluster at the charge tower's selected target hex.
   * @param {Array<{q: number, r: number}>} impactHexes
   * @param {{ idle?: boolean, hover?: boolean, drawOutline?: boolean }} [options]
   */
  _drawChargeImpactOverlay(impactHexes, options = {}) {
    this._drawBombFamilyImpactClusterOverlay(impactHexes, {
      fill: CONFIG.AOE_HEX_OVERLAY_CHARGE_IMPACT,
      stroke: CONFIG.AOE_HEX_OVERLAY_CHARGE_IMPACT_STROKE,
      strokeWidth: 1.5,
      idle: options.idle === true,
      hover: options.hover === true,
      drawOutline: options.drawOutline === true,
    });
  }

  /**
   * @param {Array<{q: number, r: number}>} impactHexes
   * @param {{ idle?: boolean, hover?: boolean, drawOutline?: boolean }} [options]
   */
  _drawBomberImpactOverlay(impactHexes, options = {}) {
    this._drawBombFamilyImpactClusterOverlay(impactHexes, {
      fill: CONFIG.AOE_HEX_OVERLAY_BOMBER_IMPACT,
      stroke: CONFIG.AOE_HEX_OVERLAY_BOMBER_IMPACT_STROKE,
      strokeWidth: 1.5,
      idle: options.idle === true,
      hover: options.hover === true,
      drawOutline: options.drawOutline === true,
    });
  }

  /**
   * Charge target impact zone: placement phase, hover, selection, and target picker preview.
   * @param {import('../systems/towerSystem.js').TowerSystem} towerSystem
   */
  drawAllChargeImpactOverlays(towerSystem) {
    if (!towerSystem?.getAllTowers) return;
    const gs = this.gameState;
    const isPlacement = !!gs?.wave?.isPlacementPhase;
    const isWaveActive = !!gs?.wave?.isActive && !isPlacement;
    const hovered = gs?.inputHandler?.hoveredHex;
    const modalTowerId = getChargeModeModalTowerId();
    const previewDistance = getChargeModePreviewDistance();
    const previewImpactMode = getChargeModePreviewImpactMode();

    for (const tower of towerSystem.getAllTowers()) {
      if (tower.type !== CONFIG.TOWER_TYPE_CHARGE) continue;

      let distanceToDraw = null;
      let impactModeToDraw = normalizeChargeMode(tower.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT);
      if (tower.id === modalTowerId) {
        const maxReach = towerSystem.getMaxChargeStepsInDirection(tower.q, tower.r, tower.direction);
        const current = clampChargeTargetDistance(
          tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT,
          maxReach
        );
        distanceToDraw = previewDistance != null
          ? clampChargeTargetDistance(previewDistance, maxReach)
          : current;
        if (previewImpactMode != null) {
          impactModeToDraw = previewImpactMode;
        }
      } else if (isPlacement) {
        distanceToDraw = tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT;
      } else if (isWaveActive && hovered && hovered.q === tower.q && hovered.r === tower.r) {
        distanceToDraw = tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT;
      } else if (tower.id === gs?.selectedTowerId) {
        distanceToDraw = tower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT;
      }

      if (distanceToDraw == null) continue;

      const isHoveredTower = hovered && hovered.q === tower.q && hovered.r === tower.r;
      const emphasize = isHoveredTower || tower.id === modalTowerId;
      const idlePlacement = isPlacement && !emphasize;

      const targetHex = getHexInDirection(tower.q, tower.r, tower.direction, distanceToDraw);
      if (!targetHex || !this.gameState?.gridSystem?.getHex(targetHex.q, targetHex.r)) continue;
      const impactHexes = getChargeImpactZone(targetHex.q, targetHex.r, impactModeToDraw);
      this._drawChargeImpactOverlay(impactHexes, {
        idle: idlePlacement,
        hover: emphasize,
      });
    }
  }

  /**
   * Bomber splash preview at each detonation hex along the aim line.
   * @param {import('../systems/towerSystem.js').TowerSystem} towerSystem
   */
  drawAllBomberImpactOverlays(towerSystem) {
    if (!towerSystem?.getAllTowers) return;
    const gs = this.gameState;
    const isPlacement = !!gs?.wave?.isPlacementPhase;
    const isWaveActive = !!gs?.wave?.isActive && !isPlacement;
    const hovered = gs?.inputHandler?.hoveredHex;
    const minDetonate = Math.max(1, Math.floor(getBomberMinDistance() || 1));

    const rangeHexBonus = getTowerRangeHexBonusForGameState(
      gs,
      typeof window !== 'undefined' ? window.gameLoop : null,
    );

    for (const tower of towerSystem.getAllTowers()) {
      if (tower.type !== CONFIG.TOWER_TYPE_BOMBER) continue;

      const isHoveredTower = hovered && hovered.q === tower.q && hovered.r === tower.r;
      if (!isPlacement && !(isWaveActive && isHoveredTower)) continue;

      const idlePlacement = isPlacement && !isHoveredTower;
      const line = tower.affectedHexes || [];
      const impactLevel = tower.powerLevel || 1;
      const rangeBonus = rangeHexBonus + getTowerSuperchargeRangeBonus(gs, CONFIG.TOWER_TYPE_BOMBER);

      for (let i = 1; i < line.length; i++) {
        if (i < minDetonate) continue;
        const hex = line[i];
        if (!gs?.gridSystem?.getHex(hex.q, hex.r)) continue;
        const zone = getBomberImpactZone(hex.q, hex.r, impactLevel, rangeBonus);
        this._drawBomberImpactOverlay(zone, {
          idle: idlePlacement,
          hover: isHoveredTower,
        });
      }
    }
  }

  /**
   * Bomber aim trajectory (mini water-bomb markers). Drawn late so it stacks above beams, particles, and turret sprites.
   * @param {object} towerSystem
   */
  drawAllBomberTrajectoryOverlays(towerSystem) {
    if (!towerSystem?.getAllTowers) return;
    const towers = towerSystem.getAllTowers();
    const gs = this.gameState;
    const wVis = this.getWaterVisualAlphaScale();

    for (const tower of towers) {
      if (tower.type !== CONFIG.TOWER_TYPE_BOMBER) continue;
      const affectedHexes = tower.affectedHexes;
      if (!affectedHexes || affectedHexes.length <= 1) continue;

      const { x: startX, y: startY } = axialToPixel(tower.q, tower.r);
      const screenStartX = startX + this.offsetX;
      const screenStartY = startY + this.offsetY;
      const isSelected = tower.id === gs?.selectedTowerId;
      const isDragging = gs?.inputHandler?.isDragging && gs?.inputHandler?.dragData?.towerId === tower.id;
      if (!isSelected && !isDragging && !this.isHexInViewport(screenStartX, screenStartY, CONFIG.PARTICLE_CULL_MARGIN)) {
        continue;
      }

      const hovered = gs?.inputHandler?.hoveredHex;
      const isHoveredTower = hovered && hovered.q === tower.q && hovered.r === tower.r;
      const shouldShowTrajectory =
        isSelected || isDragging || isHoveredTower || gs?.wave?.isPlacementPhase;
      if (!shouldShowTrajectory) continue;

      this.ctx.save();
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.globalAlpha = Math.min(1, wVis * 1.22 + 0.06) * this.getBombTowerVisibilityDim();

      const impactLevel = tower.powerLevel || 1;
      const markerScale = 0.4;
      const towerSalt = (tower.id?.length || 0) * 0.31;
      const minDetonateDistance = Math.max(1, Math.floor(getBomberMinDistance() || 1));

      for (let i = 1; i < affectedHexes.length; i++) {
        const hex = affectedHexes[i];
        const prevHex = affectedHexes[i - 1];
        const { x: prevX, y: prevY } = axialToPixel(prevHex.q, prevHex.r);
        const { x, y } = axialToPixel(hex.q, hex.r);
        const screenX = x + this.offsetX;
        const screenY = y + this.offsetY;
        const travelAngle = Math.atan2(y - prevY, x - prevX);
        const stepDistance = i;
        if (stepDistance < minDetonateDistance) {
          this._drawBomberTrajectoryDeadZoneMarker(screenX, screenY, {
            idSalt: towerSalt + i * 0.19,
            impactLevel,
            timeOffset: i * 0.72,
            sizeScale: markerScale,
            animationDamp: 0.5,
          });
        } else {
          this._drawBomberWaterProjectile(screenX, screenY, {
            idSalt: towerSalt + i * 0.19,
            impactLevel,
            timeOffset: i * 0.72,
            sizeScale: markerScale,
            jitter: false,
            animationDamp: 0.5,
            travelAngle,
          });
        }
      }
      this.ctx.restore();
    }
  }

  /**
   * Aim-line hexes closer than {@link getBomberMinDistance}: same silhouette as path markers but black ↔ very dark gray (no detonation).
   * @param {number} screenX
   * @param {number} screenY
   * @param {{ idSalt?: number, impactLevel?: number, timeOffset?: number, sizeScale?: number, animationDamp?: number }} [opts]
   */
  _drawBomberTrajectoryDeadZoneMarker(screenX, screenY, opts = {}) {
    const idSalt = opts.idSalt ?? 0;
    const impactLevel = Math.min(4, Math.max(1, Math.floor(opts.impactLevel ?? 3)));
    const sizeScale = opts.sizeScale ?? 1;
    const timeOffset = opts.timeOffset ?? 0;
    const d = opts.animationDamp != null && Number.isFinite(opts.animationDamp) ? opts.animationDamp : 1;
    const t = performance.now() * 0.0055 + idSalt + timeOffset;
    const drawX = screenX;
    const drawY = screenY;

    const wobble =
      1 +
      d *
        (0.2 * Math.sin(t * 1.4 * d) +
          0.14 * Math.sin(t * 2.6 * d + 1.1) +
          0.08 * Math.sin(t * 5.5 * d + sizeScale * 0.5));
    const BASE_RADIUS_AT_IMPACT_3 = 12.5 * (1 + 0.28 * (3 - 1));
    const impactSizeMult = { 1: 0.6, 2: 0.8, 3: 1, 4: 1.2 }[impactLevel] ?? 1;
    const baseRadius = BASE_RADIUS_AT_IMPACT_3 * impactSizeMult * sizeScale;
    const r = baseRadius * wobble;

    if (!this.isInViewport(screenX, screenY, baseRadius * 1.45 * 1.35)) {
      return;
    }

    const phase = (Math.sin(t * 3.0 * d) + 1) / 2;
    const gBase = 2;
    /** Small excursion only — mostly black, brief charcoal hint at peak */
    const grayLift = 12;
    const gMain = Math.round(gBase + phase * grayLift);
    const gInner = Math.round(gBase + (1 - phase) * (grayLift * 0.65));

    this.ctx.beginPath();
    this.ctx.arc(drawX, drawY, r * 1.42, 0, 2 * Math.PI);
    this.ctx.fillStyle = `rgba(${gMain}, ${gMain}, ${gMain}, 0.35)`;
    this.ctx.fill();

    this.ctx.beginPath();
    this.ctx.arc(drawX, drawY, r, 0, 2 * Math.PI);
    this.ctx.fillStyle = `rgb(${gMain}, ${gMain}, ${gMain})`;
    this.ctx.fill();

    this.ctx.beginPath();
    this.ctx.arc(drawX, drawY, r * 0.38, 0, 2 * Math.PI);
    this.ctx.fillStyle = `rgb(${gInner}, ${gInner}, ${gInner})`;
    this.ctx.fill();

    const rimR = r * (1.18 + d * 0.07 * Math.sin(t * 2.1 * d));
    this.ctx.beginPath();
    this.ctx.arc(drawX, drawY, rimR, 0, 2 * Math.PI);
    const rimG = Math.min(32, gMain + 6);
    this.ctx.strokeStyle = `rgba(${rimG}, ${rimG}, ${rimG}, 0.45)`;
    this.ctx.lineWidth = Math.max(0.9, 2.5 * sizeScale);
    this.ctx.stroke();

    this.ctx.beginPath();
    this.ctx.arc(drawX, drawY, r * 0.72, 0, 2 * Math.PI);
    const edgePulse = 0.18 + 0.1 * Math.sin(t * 2.5 * d);
    this.ctx.strokeStyle = `rgba(22, 22, 24, ${edgePulse})`;
    this.ctx.lineWidth = Math.max(0.55, 1.25 * sizeScale);
    this.ctx.stroke();
  }

  /**
   * Fixed body colour per projectile family (one cached orb sprite each).
   * @param {'bomber'|'sentinel'|'perimeter'|'charge'} kind
   * @returns {number[]}
   */
  _bombOrbRgb(kind) {
    const cache = this._bombOrbRgbCache || (this._bombOrbRgbCache = {});
    let rgb = cache[kind];
    if (rgb) return rgb;
    if (kind === 'perimeter') rgb = this._boostWaterBombSaturation(40, 205, 255, 1.35);
    else if (kind === 'sentinel') rgb = this._boostWaterBombSaturation(212, 248, 165);
    else if (kind === 'charge') rgb = this._boostWaterBombSaturation(80, 255, 100);
    else rgb = this._toneBomberWaterColor(255, 62, 212, 1.35);
    cache[kind] = rgb;
    return rgb;
  }

  /**
   * In-flight water bombs and trajectory markers: a glossy tower-tinted water orb with a wake.
   * Bomber: electric pink/fuchsia water; Sentinel: cool bright lemon/chartreuse water; Charge: electric neon green; Perimeter: electric neon blue.
   * @param {number} screenX
   * @param {number} screenY
   * @param {{ idSalt?: number, impactLevel?: number, timeOffset?: number, sizeScale?: number, jitter?: boolean, animationDamp?: number, sentinelTint?: boolean, perimeterTint?: boolean, chargeTint?: boolean, travelAngle?: number, groundY?: number, height?: number }} [opts]
   * @param {number} [opts.travelAngle] - Flight direction (radians); draws a wake when set.
   * @param {number} [opts.animationDamp] - 1 = full motion (in-flight bombs). Lower for aim line only (e.g. 0.5 = half movement & half color-cycle speed).
   * @param {boolean} [opts.sentinelTint] - Cool lemon/chartreuse palette (sentinel); default is cool violet-magenta (bomber).
   * @param {boolean} [opts.chargeTint] - Electric neon green palette (charge tower).
   * @param {number} [opts.groundY] - Screen y of the ground under an arcing bomb (draws a contact shadow).
   * @param {number} [opts.height] - Arc height above groundY in px.
   */
  _drawBomberWaterProjectile(screenX, screenY, opts = {}) {
    const idSalt = opts.idSalt ?? 0;
    const rawImpact = Math.floor(opts.impactLevel ?? 3);
    const allowPower5 = opts.sentinelTint === true || opts.perimeterTint === true || opts.chargeTint === true;
    const impactLevel = Math.min(allowPower5 ? 5 : 4, Math.max(1, rawImpact));
    const sizeScale = opts.sizeScale ?? 1;
    const inFlight = opts.jitter !== false;
    const timeOffset = opts.timeOffset ?? 0;
    const d = opts.animationDamp != null && Number.isFinite(opts.animationDamp) ? opts.animationDamp : 1;
    const motion = this._mapPolishMotion();

    const sentinelTint = opts.sentinelTint === true;
    const perimeterTint = opts.perimeterTint === true;
    const chargeTint = opts.chargeTint === true;
    const sentinelVis = sentinelTint ? (CONFIG.SENTINEL_PROJECTILE_VISUAL || {}) : null;
    const BASE_RADIUS_AT_IMPACT_3 = 12.5 * (1 + 0.28 * (3 - 1));
    const defaultImpactSizeMult = { 1: 0.6, 2: 0.8, 3: 1, 4: 1.2, 5: 1.4 };
    const sentinelImpactSize = sentinelVis?.impactSizeMult || defaultImpactSizeMult;
    const impactSizeMult = (sentinelTint ? sentinelImpactSize : defaultImpactSizeMult)[impactLevel] ?? 1;
    const sentinelGlobalSize = sentinelTint ? (sentinelVis?.globalSizeScale ?? 0.8) : 1;
    // The orb's glossy halo reads larger than the old flat discs, so the body sits a bit smaller.
    const r = BASE_RADIUS_AT_IMPACT_3 * impactSizeMult * sizeScale * sentinelGlobalSize * 0.78;

    const travelAngle = opts.travelAngle;
    const hasTail = Number.isFinite(travelAngle);
    const maxR = r * 2.4 + (hasTail ? r * 5.4 : 0) + (opts.height || 0);
    if (!this.isInViewport(screenX, screenY, maxR)) return;

    const tSec = (performance.now() / 1000) * d * (motion ? 1 : 0) + timeOffset + idSalt;
    const colorPhase = motion ? (Math.sin(tSec * 18.7) + 1) / 2 : 0.5;
    const kind = perimeterTint ? 'perimeter' : sentinelTint ? 'sentinel' : chargeTint ? 'charge' : 'bomber';
    const rgb = this._bombOrbRgb(kind);

    // Sentinel keeps its visibility-slider curve: layer alpha, body fill and tail all lerp.
    let layerMul = 1;
    let wakeMul = inFlight ? 1 : 0.75;
    let glowMul = 1;
    if (sentinelTint && sentinelVis) {
      const waterVisT = this._waterVisibilityUnit();
      layerMul = this._sentinelWaterVisLerp(sentinelVis, 'layerAlphaScale', waterVisT, 1)
        * (this._sentinelWaterVisLerp(sentinelVis, 'bodyFillAlpha', waterVisT, 0.84) / 0.84);
      wakeMul *= this._sentinelWaterVisLerp(sentinelVis, 'tailAlphaScale', waterVisT, 0.62) / 0.62;
      glowMul = this._sentinelWaterVisLerp(sentinelVis, inFlight ? 'glowAlphaJitter' : 'glowAlphaStill', waterVisT, 0.5) / 0.54;
    }

    const ctx = this.ctx;
    const base = ctx.globalAlpha;

    // Charged-water pulse under the orb keeps each family's colour identity alive.
    const glow = waterGlowSprite(rgb);
    const gs = r * (3.3 + 0.6 * colorPhase);
    ctx.globalAlpha = base * layerMul * Math.min(1, (0.26 + 0.2 * colorPhase) * glowMul * (inFlight ? 1 : 0.8));
    ctx.drawImage(glow, screenX - gs / 2, screenY - gs / 2, gs, gs);
    ctx.globalAlpha = base * layerMul;

    drawWaterOrb(ctx, screenX, screenY, r, {
      rgb,
      angle: hasTail ? travelAngle : undefined,
      t: tSec,
      seed: idSalt * 7.3,
      wake: hasTail ? wakeMul : 0,
      beads: inFlight && hasTail,
      wobble: inFlight ? d : d * 0.6,
      groundY: opts.groundY,
      height: opts.height,
    });

    ctx.globalAlpha = base;
  }

  /**
   * Draw water bombs for bomber towers
   * @param {Array} waterBombs - Array of active water bombs
   */
  drawWaterBombs(waterBombs) {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS) return; // Diagnostic: hide bomb projectiles + skip explosion cleanup
    const wVis = this.getWaterVisualAlphaScale();
    this.ctx.save();
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    // Projectiles stay a bit more opaque than ambient spray. Bomber, sentinel, and
    // charge then dim with the visibility slider; perimeter keeps the shared floor.
    const projectileBoost = Math.min(1, wVis * 1.22 + 0.06);
    const bombDim = this.getBombTowerVisibilityDim();
    const parentAlpha = this.ctx.globalAlpha;

    // Draw active bombs if any
    if (waterBombs && waterBombs.length > 0) {
      waterBombs.forEach(bomb => {
        const { x, y } = axialToPixel(bomb.currentQ, bomb.currentR);
        const screenX = x + this.offsetX;
        const screenY = y + this.offsetY;
        const { x: startX, y: startY } = axialToPixel(bomb.startQ, bomb.startR);
        const { x: targetX, y: targetY } = axialToPixel(bomb.targetQ, bomb.targetR);
        const idSalt = (bomb.id?.length || 0) * 0.31;
        const impactLevel = Math.floor(bomb.impactLevel || bomb.powerLevel || 3);
        const isPerimeter = bomb.isPerimeter === true;
        const isSentinelBomb = bomb.isSentinel === true;
        // Lob arc is purely visual: the bomb still lands on its target hex at progress 1.
        const fdx = targetX - startX;
        const fdy = targetY - startY;
        const flightLen = Math.hypot(fdx, fdy);
        const arcScale = isPerimeter ? 0.45 : bomb.isCharge ? 0.6 : 1;
        const arcH = Math.min(36, Math.max(10, flightLen * 0.22)) * arcScale;
        const prog = Math.max(0, Math.min(1, Number(bomb.progress) || 0));
        const lift = arcH * 4 * prog * (1 - prog);
        const travelAngle = Math.atan2(fdy - arcH * 4 * (1 - 2 * prog), fdx);
        let projectileAlpha = projectileBoost * (isPerimeter ? 1 : bombDim);
        if (isSentinelBomb) {
          projectileAlpha *= this.getSentinelProjectileVisibilityAlphaScale();
        }
        this.ctx.globalAlpha = parentAlpha * projectileAlpha;
        this._drawBomberWaterProjectile(screenX, screenY - lift, {
          idSalt,
          impactLevel,
          jitter: true,
          sizeScale: isPerimeter ? (CONFIG.PERIMETER_BOMB_SIZE_SCALE ?? 0.48) : 1,
          sentinelTint: bomb.isSentinel === true,
          perimeterTint: isPerimeter,
          chargeTint: bomb.isCharge === true,
          travelAngle,
          groundY: screenY,
          height: lift,
        });
      });
    }

    this.ctx.restore();

    // Explosion/bonus water particles: updated once in render(); drawn once in drawAllWaterParticles().
    // Only remove finished groups here (avoids double update + double draw that ran every frame before).
    const emptyExplosionKeys = [];
    this.explosionParticles.forEach((_, key) => {
      if ((this.waterParticles.get(key) || []).length === 0) {
        emptyExplosionKeys.push(key);
      }
    });
    emptyExplosionKeys.forEach((k) => {
      this.explosionParticles.delete(k);
      this.waterParticles.delete(k);
    });
  }
  
  /**
   * Clean up particles for a specific tower (called when tower is removed)
   * @param {string} towerId - Tower ID
   */
  cleanupTowerParticles(towerId) {
    const drops = this.rainDrops;
    for (let i = drops.length - 1; i >= 0; i--) {
      if (drops[i].towerId !== towerId) continue;
      this.rainDropPool.push(drops[i]);
      drops[i] = drops[drops.length - 1];
      drops.pop();
    }
    // Clean up Canvas 2D particles
    const particles = this.waterParticles.get(towerId);
    if (particles) {
      // Return particles to pool
      particles.forEach(particle => {
        this.particlePool.push(particle);
      });
      this.waterParticles.delete(towerId);
    }
    
    // Clean up throttle tracking (keys are `${towerId}:${beamIndex}`)
    const genPrefix = `${towerId}:`;
    for (const key of this.lastParticleGenTime.keys()) {
      if (key === towerId || key.startsWith(genPrefix)) {
        this.lastParticleGenTime.delete(key);
      }
    }
  }

  /**
   * Generate white suppression gas particles for suppression bomb explosions
   * @param {Object} bomb - Suppression bomb data
   * @param {Array} impactHexes - Array of hexes in impact zone
   */
  spawnSuppressionBombExplosionParticles(bomb, impactHexes) {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS) return; // Diagnostic: no suppression gas particles
    if (!bomb || !impactHexes || impactHexes.length === 0) return;
    this.impactFx.frostBlast(bomb.q, bomb.r, impactHexes, bomb.level || 1);
    const explosionId = `suppression_explosion_${bomb.id}`;
    // Mark group in explosionParticles so updater renders it
    if (!this.explosionParticles.has(explosionId)) {
      this.explosionParticles.set(explosionId, []);
    }
    
    // Particles per hex scales with bomb level
    const level = bomb.level || 1;
    const particlesPerHexBase = 25; // Base particle count for suppression gas
    const particlesPerHex = particlesPerHexBase + (level - 1) * 15; // 25, 40, 55, 70
    const hexRadiusPx = CONFIG.HEX_RADIUS;
    
    // Generate white suppression gas particles within each impact hex area
    impactHexes.forEach(hex => {
      // Flash the center hex (target) with white explosion effect
      if (hex.q === bomb.q && hex.r === bomb.r) {
        const hexKey = `${hex.q},${hex.r}`;
        this.hexFlashes.set(hexKey, {
          startTime: performance.now(),
          duration: 1000, // 1000ms flash (longer for suppression gas)
          color: 'white' // white suppression gas explosion flash
        });
      }
      
      const { x, y } = axialToPixel(hex.q, hex.r);
      const centerX = x + this.offsetX;
      const centerY = y + this.offsetY;
      for (let i = 0; i < particlesPerHex; i++) {
        // Spawn within hex radius with random polar coords
        const angle = Math.random() * Math.PI * 2;
        const radius = (Math.random() ** 0.5) * hexRadiusPx * 0.8; // bias toward center
        // Calculate relative position from hex center (will be recalculated on scroll)
        const relativePx = Math.cos(angle) * radius;
        const relativePy = Math.sin(angle) * radius;
        const px = centerX + relativePx;
        const py = centerY + relativePy;
        
        // Moderate outward burst for suppression gas
        const speed = 80 + Math.random() * 120;
        const vx = Math.cos(angle) * speed * 0.4 + (Math.random() - 0.5) * 30;
        const vy = Math.sin(angle) * speed * 0.4 + (Math.random() - 0.5) * 30;
        
        // Create white suppression gas particle
        // Pass hex coordinates so particles are anchored to the hex
        const p = this.createWaterParticle(px, py, vx, vy, 0.8 + Math.random() * 0.4, 'rgba(255, 255, 255, 0.9)', hex.q, hex.r);
        // Clamp to within hex area using maxDistance from start point
        p.maxDistance = hexRadiusPx * 0.9;
        // Store start position as relative offset for distance constraint (use the calculated offset)
        p.startOffsetX = p.offsetX;
        p.startOffsetY = p.offsetY;
        if (CONFIG.ORGANIC_WATER_STREAMS) {
          this._styleOrganicWaterParticle(p, 'gas', { level });
        } else {
          // Moderate size for suppression gas particles
          const baseSize = 1.8 + Math.random() * 1.5; // 1.8-3.3
          p.size = baseSize * (1.0 + (level - 1) * 0.15);
        }
        
        if (!this.waterParticles.has(explosionId)) this.waterParticles.set(explosionId, []);
        this.waterParticles.get(explosionId).push(p);
      }
    });
  }

  /**
   * Spawn explosion FX for bomber / sentinel / perimeter / charge impact zone.
   * Uses a hex-sheet blast (see _spawnBomberBlast) instead of a per-hex particle storm.
   * @param {Object} bomb - Bomb data (includes id, impactLevel, targetQ/targetR)
   * @param {Array} impactHexes - Array of hexes in impact zone
   */
  spawnBomberExplosionParticles(bomb, impactHexes) {
    this._spawnBomberBlast(bomb, impactHexes);
  }

  /**
   * Spawn explosion particles for water tank (NON-PLAYER-PLACED, category 2).
   * Uses same distinct bonus-item style: small soft sparkles, pale colors, gentle motion, fewer particles.
   * @param {Object} tank - Tank data
   * @param {Array} explosionHexes - Hexes in explosion radius (center + rings 1–3)
   */
  spawnWaterTankExplosionParticles(tank, explosionHexes) {
    if (!tank || !explosionHexes || explosionHexes.length === 0) return;
    this.impactFx.waterBlast(tank.q, tank.r, explosionHexes);
    const explosionId = `water_tank_explosion_${tank.id}`;
    if (!this.explosionParticles.has(explosionId)) {
      this.explosionParticles.set(explosionId, []);
    }
    
    const hexRadiusPx = CONFIG.HEX_RADIUS;
    const particlesPerHex = 12;
    const spawnRadius = hexRadiusPx * 0.35;
    const maxDist = hexRadiusPx * 0.45;
    
    const paleColors = [
      'rgba(200, 228, 255, 0.78)',
      'rgba(220, 238, 255, 0.72)',
      'rgba(255, 248, 235, 0.68)',
      'rgba(235, 248, 255, 0.75)',
    ];
    
    explosionHexes.forEach(hex => {
      if (hex.q === tank.q && hex.r === tank.r) {
        this.hexFlashes.set(`${hex.q},${hex.r}`, {
          startTime: performance.now(),
          duration: 220,
          color: 'bonusSparkle'
        });
      }
      
      const { x, y } = axialToPixel(hex.q, hex.r);
      const centerX = x + this.offsetX;
      const centerY = y + this.offsetY;
      
      for (let i = 0; i < particlesPerHex; i++) {
        const angle = Math.random() * Math.PI * 2;
        const rnd = Math.random() ** 0.8;
        const radius = rnd * spawnRadius;
        const px = centerX + Math.cos(angle) * radius;
        const py = centerY + Math.sin(angle) * radius;
        
        const vy = -24 - Math.random() * 20;
        const vx = (Math.random() - 0.5) * 16;
        
        const color = paleColors[Math.floor(Math.random() * paleColors.length)];
        const p = this.createWaterParticle(px, py, vx, vy, 0.25 + Math.random() * 0.2, color, hex.q, hex.r);
        p.maxDistance = maxDist;
        p.startOffsetX = p.offsetX;
        p.startOffsetY = p.offsetY;
        if (CONFIG.ORGANIC_WATER_STREAMS) {
          this._styleOrganicWaterParticle(p, 'sparkle', { sizeScale: 1.1 });
        } else {
          p.size = 1.0 + Math.random() * 1.0;
          p.sizeMultiplier = 0.9;
        }
        p.gravity = 0.08;
        p.friction = 0.96;
        
        if (!this.waterParticles.has(explosionId)) this.waterParticles.set(explosionId, []);
        this.waterParticles.get(explosionId).push(p);
      }
    });
  }

  /**
   * Spawn destruction effect for water tank destroyed by fire (poof animation)
   * @param {Object} tank - Tank data
   */
  spawnWaterTankDestructionEffect(tank) {
    if (!tank) return;
    
    // Flash the hex with a gray/dark "poof" effect
    const hexKey = `${tank.q},${tank.r}`;
    this.hexFlashes.set(hexKey, {
      startTime: performance.now(),
      duration: 600, // Quick poof animation
      color: 'destroyed' // Use a new color type for destruction
    });
    
    // Spawn a few smoke-like particles for the poof effect
    const { x, y } = axialToPixel(tank.q, tank.r);
    const centerX = x + this.offsetX;
    const centerY = y + this.offsetY;
    const hexRadiusPx = CONFIG.HEX_RADIUS;
    
    const effectId = `water_tank_destroyed_${tank.id}`;
    if (!this.waterParticles.has(effectId)) {
      this.waterParticles.set(effectId, []);
    }
    
    // Spawn fewer particles (poof, not explosion) - gray/smoke colors
    const particleCount = 15;
    const smokeColors = [
      'rgba(100, 100, 100, 0.8)',   // Gray
      'rgba(120, 120, 120, 0.7)',   // Light gray
      'rgba(80, 80, 80, 0.6)',      // Dark gray
      'rgba(150, 150, 150, 0.5)',   // Very light gray
      'rgba(60, 60, 60, 0.7)',      // Very dark gray
    ];
    
    for (let i = 0; i < particleCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = (Math.random() ** 0.5) * hexRadiusPx * 0.5;
      const px = centerX + Math.cos(angle) * radius;
      const py = centerY + Math.sin(angle) * radius;
      
      // Gentle upward poof (not explosive burst)
      const speed = 40 + Math.random() * 60; // Slower than explosion
      const vx = (Math.random() - 0.5) * 40; // Random horizontal drift
      const vy = -speed * (0.7 + Math.random() * 0.3); // Upward movement
      
      const color = smokeColors[Math.floor(Math.random() * smokeColors.length)];
      const p = this.createWaterParticle(px, py, vx, vy, 0.4 + Math.random() * 0.3, color);
      p.maxDistance = hexRadiusPx * 1.2; // Particles can travel further
      p.startX = px;
      p.startY = py;
      p.size = 1.5 + Math.random() * 2.0; // Smaller than explosion particles
      
      this.waterParticles.get(effectId).push(p);
    }
  }

  /** 0 while the grove is safe; rises from 0.3 to 1 as a burning grove loses HP. */
  _sampleGroveDanger() {
    const gs = this.gameState;
    if (!gs?.wave?.isActive) return 0;
    if (typeof window !== 'undefined' && window.gameLoop?.isPaused) return 0;
    const grid = gs.gridSystem;
    if (!grid?.isAnyTownHexBurning?.(gs.vortexSystem)) return 0;
    const center = grid.getTownCenter?.();
    const max = center?.maxTownHealth || 0;
    const pct = max > 0 ? Math.max(0, Math.min(1, (center.townHealth || 0) / max)) : 1;
    return 0.3 + 0.7 * (1 - pct);
  }

  /** Hex-shaped flash: hot center, softer body, thin bright rim. Baked per color. */
  _flashHex(x, y, r, g, b, alpha) {
    if (!(alpha > 0.004)) return;
    r = Math.round(r); g = Math.round(g); b = Math.round(b);
    const key = (r << 16) | (g << 8) | b;
    if (!this._flashHexSprites) this._flashHexSprites = new Map();
    let spr = this._flashHexSprites.get(key);
    if (!spr) {
      if (this._flashHexSprites.size > 64) this._flashHexSprites.clear();
      const R = CONFIG.HEX_RADIUS;
      const s = 2;
      const pad = 2;
      const w = Math.ceil((R + pad) * 2 * s);
      spr = document.createElement('canvas');
      spr.width = w;
      spr.height = w;
      const c = spr.getContext('2d');
      c.scale(s, s);
      c.translate(R + pad, R + pad);
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        const px = R * Math.cos(a);
        const py = R * Math.sin(a);
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath();
      const grad = c.createRadialGradient(0, 0, 0, 0, 0, R);
      const lr = Math.min(255, r + (255 - r) * 0.45);
      const lg = Math.min(255, g + (255 - g) * 0.45);
      const lb = Math.min(255, b + (255 - b) * 0.45);
      grad.addColorStop(0, `rgba(${lr | 0},${lg | 0},${lb | 0},1)`);
      grad.addColorStop(0.45, `rgba(${r},${g},${b},0.72)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0.3)`);
      c.fillStyle = grad;
      c.fill();
      c.save();
      c.clip();
      c.strokeStyle = `rgba(${lr | 0},${lg | 0},${lb | 0},0.9)`;
      c.lineWidth = 3.2;
      c.stroke();
      c.restore();
      this._flashHexSprites.set(key, spr);
    }
    const half = spr.width / 4;
    const prev = this.ctx.globalAlpha;
    this.ctx.globalAlpha = prev * Math.min(1, alpha);
    this.ctx.drawImage(spr, x - half, y - half, half * 2, half * 2);
    this.ctx.globalAlpha = prev;
  }

  /**
   * Update and draw hex flash effects
   */
  updateAndDrawHexFlashes() {
    const now = performance.now();
    const expiredKeys = [];
    const bombTowerDim = this.getBombTowerVisibilityDim();
    
    this.hexFlashes.forEach((flash, hexKey) => {
      const elapsed = now - flash.startTime;
      const progress = Math.min(elapsed / flash.duration, 1);
      
      if (progress >= 1) {
        expiredKeys.push(hexKey);
        return;
      }
      
      // Parse hex coordinates
      const [q, r] = hexKey.split(',').map(Number);
      const { x, y } = axialToPixel(q, r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      
      // Calculate flash intensity (fade out)
      const intensity = Math.pow(1 - progress, 1.35);
      const pulse = 0.62 + 0.38 * Math.sin(elapsed * 0.015);
      
      // Draw flash overlay
      const isTowerExplosionFlash = flash.color === 'bomber-violet'
        || flash.color === 'bomber-fuchsia'
        || flash.color === 'sentinel-chartreuse'
        || flash.color === 'perimeter-blue'
        || flash.color === 'charge-green';
      const explosionDim = isTowerExplosionFlash ? this._getWaterExplosionDimScale() : 1;

      if (flash.color === 'blue') {
        const opacityScale = flash.opacityScale ?? 1;
        // Blue explosion flash
        const alpha = intensity * pulse * 0.8 * opacityScale;
        this._flashHex(screenX, screenY, 0, 150, 255, alpha);
        
        // White center burst
        const whiteAlpha = intensity * pulse * 0.6 * opacityScale;
        this._flashHex(screenX, screenY, 255, 255, 255, whiteAlpha);
      } else if (flash.color === 'bomber-violet' || flash.color === 'bomber-fuchsia') {
        const opacityScale = (flash.opacityScale ?? 1) * explosionDim * bombTowerDim;
        const [or, og, ob] = this._toneBomberWaterColor(255, 50, 210, 1);
        const alpha = intensity * pulse * 0.9 * opacityScale;
        this._flashHex(screenX, screenY, or, og, ob, alpha);
        const [cr, cg, cb] = this._toneBomberWaterColor(255, 160, 240, 1, BOMBER_WATER_CORE_BRIGHTNESS_LIFT);
        const centerAlpha = intensity * pulse * 0.72 * opacityScale;
        this._flashHex(screenX, screenY, cr, cg, cb, centerAlpha);
        const whiteAlpha = intensity * pulse * 0.26 * opacityScale;
        this._flashHex(screenX, screenY, 255, 255, 255, whiteAlpha);
      } else if (flash.color === 'sentinel-chartreuse') {
        const opacityScale = (flash.opacityScale ?? 1) * explosionDim * bombTowerDim;
        const alpha = intensity * pulse * 0.82 * opacityScale;
        this._flashHex(screenX, screenY, 200, 255, 160, alpha);
        const centerAlpha = intensity * pulse * 0.62 * opacityScale;
        this._flashHex(screenX, screenY, 235, 255, 200, centerAlpha);
      } else if (flash.color === 'perimeter-blue') {
        const opacityScale = (flash.opacityScale ?? 1) * explosionDim;
        const alpha = intensity * pulse * 0.86 * opacityScale;
        this._flashHex(screenX, screenY, 15, 160, 255, alpha);
        const centerAlpha = intensity * pulse * 0.66 * opacityScale;
        this._flashHex(screenX, screenY, 100, 220, 255, centerAlpha);
      } else if (flash.color === 'charge-green') {
        const opacityScale = (flash.opacityScale ?? 1) * explosionDim * bombTowerDim;
        const alpha = intensity * pulse * 0.86 * opacityScale;
        this._flashHex(screenX, screenY, 60, 255, 80, alpha);
        const centerAlpha = intensity * pulse * 0.66 * opacityScale;
        this._flashHex(screenX, screenY, 180, 255, 150, centerAlpha);
      } else if (flash.color === 'cyan') {
        // Cyan water tank explosion flash
        const alpha = intensity * pulse * 0.85; // More opaque
        this._flashHex(screenX, screenY, 0, 255, 255, alpha);
        
        // White center burst
        const whiteAlpha = intensity * pulse * 0.65; // More opaque
        this._flashHex(screenX, screenY, 255, 255, 255, whiteAlpha);
      } else if (flash.color === 'white') {
        // White suppression gas flash
        const alpha = intensity * pulse * 0.9; // More opaque for suppression gas
        this._flashHex(screenX, screenY, 255, 255, 255, alpha);
        
        // Subtle blue center burst for suppression gas
        const blueAlpha = intensity * pulse * 0.4; // Less opaque blue center
        this._flashHex(screenX, screenY, 200, 230, 255, blueAlpha);
      } else if (flash.color === 'extinguish') {
        // Blue-white extinguish steam effect flash
        const alpha = intensity * pulse * 0.7; // Soothing blue-white glow
        this._flashHex(screenX, screenY, 150, 220, 255, alpha);
        
        // White center burst
        const whiteAlpha = intensity * pulse * 0.5;
        this._flashHex(screenX, screenY, 255, 255, 255, whiteAlpha);
      } else if (flash.color === 'destroyed') {
        // Gray/dark poof effect for water tank destroyed by fire
        const alpha = intensity * pulse * 0.6; // Dark gray smoke effect
        this._flashHex(screenX, screenY, 80, 80, 80, alpha);
        
        // Darker center burst
        const darkAlpha = intensity * pulse * 0.4;
        this._flashHex(screenX, screenY, 40, 40, 40, darkAlpha);
      } else if (flash.color === 'bonusSparkle') {
        // Soft pale sparkle for non-player-placed items (mystery, currency, temp power-ups, etc.)
        const alpha = intensity * pulse * 0.35;
        this._flashHex(screenX, screenY, 220, 240, 255, alpha);
      } else if (flash.color === 'sixagon-place') {
        const opacityScale = flash.opacityScale ?? 1;
        const alpha = intensity * (0.55 + pulse * 0.45) * 0.72 * opacityScale;
        this._flashHex(screenX, screenY, 100, 210, 255, alpha);
        const coreAlpha = intensity * (0.5 + pulse * 0.5) * 0.55 * opacityScale;
        this._flashHex(screenX, screenY, 220, 248, 255, coreAlpha);
      } else if (flash.color === 'fire') {
        // Fire explosion effect (red/orange/yellow)
        const redAlpha = intensity * pulse * 0.8;
        this._flashHex(screenX, screenY, 255, 100, 0, redAlpha);
        
        // Bright center burst (yellow/white)
        const centerAlpha = intensity * pulse * 0.6;
        this._flashHex(screenX, screenY, 255, 220, 100, centerAlpha);
        
        // Outer glow (red)
        const glowAlpha = intensity * pulse * 0.4;
        this._flashHex(screenX, screenY, 255, 50, 0, glowAlpha);
      } else if (flash.color === 'vortex-super') {
        const opacityScale = flash.opacityScale ?? 1;
        const ringPulse = 0.65 + 0.35 * Math.sin(elapsed * 0.022);
        const purpleAlpha = intensity * pulse * 0.42 * opacityScale;
        this._flashHex(screenX, screenY, 130, 70, 220, purpleAlpha);
        const whiteAlpha = intensity * ringPulse * 0.82 * opacityScale;
        this._flashHex(screenX, screenY, 255, 255, 255, whiteAlpha);
        const coreAlpha = intensity * ringPulse * 0.92 * opacityScale;
        this._flashHex(screenX, screenY, 255, 255, 255, coreAlpha);
        const outerAlpha = intensity * (0.35 + ringPulse * 0.2) * 0.35 * opacityScale;
        this._flashHex(screenX, screenY, 80, 24, 140, outerAlpha);
      }
    });
    
    // Clean up expired flashes
    expiredKeys.forEach(key => this.hexFlashes.delete(key));
  }

  /**
   * Spawn extinguish effect with hex flash and particles
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {string} fireType - Type of fire extinguished
   */
  spawnExtinguishEffect(q, r, fireType) {
    // Fire type hierarchy (for intensity scaling)
    const fireTypes = [
      CONFIG.FIRE_TYPE_CINDER,
      CONFIG.FIRE_TYPE_FLAME,
      CONFIG.FIRE_TYPE_BLAZE,
      CONFIG.FIRE_TYPE_FIRESTORM,
      CONFIG.FIRE_TYPE_INFERNO,
      CONFIG.FIRE_TYPE_CATACLYSM,
      CONFIG.FIRE_TYPE_BLACKFYRE,
    ];
    const fireIntensity = fireTypes.indexOf(fireType) + 1;
    this.impactFx.extinguish(q, r, fireIntensity);
    
    // Flash effect scales with fire strength
    const baseDuration = 400; // ms for cinder (intensity 1)
    const durationPerTier = 100; // +100ms per tier
    const flashDuration = baseDuration + (fireIntensity - 1) * durationPerTier;
    
    const hexKey = `${q},${r}`;
    this.hexFlashes.set(hexKey, {
      startTime: performance.now(),
      duration: flashDuration,
      color: 'extinguish'
    });
    
    // Particle count scales with fire strength
    const baseParticles = 12;
    const particlesPerTier = 6;
    const particleCount = baseParticles + (fireIntensity - 1) * particlesPerTier;
    
    // Spawn particles in all directions (steam/water vapor effect)
    const hexRadiusPx = CONFIG.HEX_RADIUS;
    
    // Single effect ID for all particles (like explosion effects)
    const effectId = `extinguish_${q}_${r}`;
    if (!this.waterParticles.has(effectId)) {
      this.waterParticles.set(effectId, []);
    }
    
    for (let i = 0; i < particleCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * hexRadiusPx * 0.6;
      // Calculate relative position from hex center (will be recalculated on scroll)
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      
      // Gentle outward motion for steam effect
      const speed = 50 + Math.random() * 80;
      const vx = Math.cos(angle) * speed * 0.5;
      const vy = Math.sin(angle) * speed * 0.5;
      
      // Calculate absolute position for createWaterParticle (it will convert to relative)
      const { x, y } = axialToPixel(q, r);
      const centerX = x + this.offsetX;
      const centerY = y + this.offsetY;
      const absolutePx = centerX + px;
      const absolutePy = centerY + py;
      
      // Use pale blue-white colors for steam effect
      // Pass hex coordinates so particles are anchored to the hex
      const steamA = (0.4 + Math.random() * 0.4).toFixed(2);
      const steamColor = `rgba(200, 240, 255, ${steamA})`;
      const p = this.createWaterParticle(absolutePx, absolutePy, vx, vy, 0.6 + Math.random() * 0.4, steamColor, q, r);
      p.maxDistance = hexRadiusPx * 1.2;
      // Store start position as relative offset for distance constraint (use the calculated offset)
      p.startOffsetX = p.offsetX;
      p.startOffsetY = p.offsetY;
      if (CONFIG.ORGANIC_WATER_STREAMS) {
        this._styleOrganicWaterParticle(p, 'sparkle', {
          sizeScale: 1.35,
          alphaScale: 0.9 + Math.random() * 0.35,
        });
      } else {
        p.size = 2 + Math.random() * 2.5;
      }
      
      this.waterParticles.get(effectId).push(p);
    }
  }

  /**
   * Impact debris for a boss-vortex super bolt: sparks off the forks, embers and ash
   * at the strike point, scorched cracks, and two expanding shock rings.
   * Positions are offsets from the target hex so they follow map scroll.
   */
  _buildSuperLightningFx(segments) {
    const radius = CONFIG.HEX_RADIUS || 28;
    const particles = [];
    const verts = [];
    for (let i = 2; i < segments.length - 1; i += 2) verts.push(segments[i]);

    const sparkCount = Math.min(14, Math.max(8, verts.length));
    for (let i = 0; i < sparkCount; i++) {
      const seg = verts.length ? verts[Math.floor(Math.random() * verts.length)] : segments[0];
      const ang = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 240;
      particles.push({
        kind: 'spark',
        ox: seg.endOffsetX,
        oy: seg.endOffsetY,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed * 0.55 - 50,
        drag: 3.4,
        life: 180 + Math.random() * 200,
        delay: Math.random() * 90,
        size: 1.5 + Math.random() * 1.8,
      });
    }

    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 170;
      particles.push({
        kind: 'ember',
        ox: (Math.random() - 0.5) * 10,
        oy: (Math.random() - 0.5) * 8,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed * 0.4 - (40 + Math.random() * 110),
        drag: 1.35,
        life: 340 + Math.random() * 400,
        delay: Math.random() * 50,
        size: 2.4 + Math.random() * 3,
      });
    }

    for (let i = 0; i < 12; i++) {
      particles.push({
        kind: 'ash',
        ox: (Math.random() - 0.5) * 14,
        oy: (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 42,
        vy: -(16 + Math.random() * 48),
        drag: 0.55,
        life: 500 + Math.random() * 280,
        delay: 60 + Math.random() * 140,
        size: 2 + Math.random() * 2.4,
      });
    }

    const cracks = [];
    const crackCount = 7 + Math.floor(Math.random() * 3);
    for (let c = 0; c < crackCount; c++) {
      const ang = (Math.PI * 2 * c) / crackCount + (Math.random() - 0.5) * 0.55;
      const len = radius * (0.9 + Math.random() * 1.25);
      const segs = [];
      let x = 0;
      let y = 0;
      const steps = 3 + Math.floor(Math.random() * 2);
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const jitter = (Math.random() - 0.5) * radius * 0.32;
        const nx = Math.cos(ang) * len * t + Math.cos(ang + Math.PI / 2) * jitter;
        const ny = Math.sin(ang) * len * t + Math.sin(ang + Math.PI / 2) * jitter;
        segs.push({ startOffsetX: x, startOffsetY: y, endOffsetX: nx, endOffsetY: ny });
        x = nx;
        y = ny;
      }
      cracks.push(segs);
    }

    return {
      particles,
      cracks,
      shockRings: [
        { delay: 0, duration: 360, maxR: radius * 2.2 },
        { delay: 80, duration: 480, maxR: radius * 3.45 },
      ],
    };
  }

  /**
   * Draw the lingering half of a super bolt: shock rings, scorch cracks, and the spark / ember / ash burst.
   * @param {object} strike
   * @param {number} elapsed
   */
  _drawSuperLightningFx(strike, elapsed) {
    const { x, y } = axialToPixel(strike.hexQ, strike.hexR);
    const targetX = x + this.offsetX;
    const targetY = y + this.offsetY;
    const vortex = this.getVortexSuperBoltPalette();
    const colors = { outerGlow: vortex.vortexDeep, main: vortex.vortex, core: [255, 255, 255] };
    const ctx = this.ctx;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const crackT = elapsed / 680;
    const crackAlpha = crackT <= 0
      ? 0
      : crackT < 0.12
        ? crackT / 0.12
        : Math.max(0, 1 - (crackT - 0.12) / 0.88);
    if (crackAlpha > 0 && strike.cracks) {
      ctx.lineWidth = 3.2 * (strike.lineScale || 1);
      const crackOuter = colors.outerGlow;
      ctx.strokeStyle = `rgba(${crackOuter[0]}, ${crackOuter[1]}, ${crackOuter[2]}, ${crackAlpha * 0.45})`;
      for (const segs of strike.cracks) {
        ctx.beginPath();
        const first = segs[0];
        ctx.moveTo(targetX + first.startOffsetX, targetY + first.startOffsetY);
        for (const seg of segs) ctx.lineTo(targetX + seg.endOffsetX, targetY + seg.endOffsetY);
        ctx.stroke();
      }
      ctx.lineWidth = 1.35 * (strike.lineScale || 1);
      ctx.strokeStyle = `rgba(${colors.core[0]}, ${colors.core[1]}, ${colors.core[2]}, ${crackAlpha * 0.9})`;
      for (const segs of strike.cracks) {
        ctx.beginPath();
        const first = segs[0];
        ctx.moveTo(targetX + first.startOffsetX, targetY + first.startOffsetY);
        for (const seg of segs) ctx.lineTo(targetX + seg.endOffsetX, targetY + seg.endOffsetY);
        ctx.stroke();
      }
    }

    if (strike.shockRings) {
      strike.shockRings.forEach((ring, index) => {
        const u = (elapsed - ring.delay) / ring.duration;
        if (u <= 0 || u >= 1) return;
        const ease = 1 - (1 - u) * (1 - u);
        const radius = ring.maxR * (0.25 + 0.75 * ease);
        const alpha = (1 - u) * (1 - u) * 1.05;
        ctx.beginPath();
        ctx.arc(targetX, targetY, radius, 0, Math.PI * 2);
        ctx.setLineDash(index === 0 ? [] : [4, 8]);
        ctx.lineWidth = (index === 0 ? 3.4 : 2.1) * (strike.lineScale || 1);
        ctx.strokeStyle = `rgba(${colors.main[0]}, ${colors.main[1]}, ${colors.main[2]}, ${alpha})`;
        ctx.stroke();
        ctx.lineWidth = (index === 0 ? 5.5 : 3.2) * (strike.lineScale || 1);
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.35})`;
        ctx.stroke();
        ctx.setLineDash([]);
      });
    }

    if (strike.particles) {
      for (const p of strike.particles) {
        const t = (elapsed - p.delay) / 1000;
        const lifeSec = p.life / 1000;
        if (t <= 0 || t >= lifeSec) continue;
        const fade = 1 - t / lifeSec;
        const damp = Math.exp(-(p.drag || 0) * t);
        const px = targetX + p.ox + p.vx * damp * t;
        const py = targetY + p.oy + p.vy * damp * t;
        if (p.kind === 'spark') {
          const tailT = Math.max(0, t - 0.035);
          const tailDamp = Math.exp(-(p.drag || 0) * tailT);
          const tx = targetX + p.ox + p.vx * tailDamp * tailT;
          const ty = targetY + p.oy + p.vy * tailDamp * tailT;
          ctx.strokeStyle = `rgba(${colors.core[0]}, ${colors.core[1]}, ${colors.core[2]}, ${fade})`;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(px, py);
          ctx.stroke();
        } else if (p.kind === 'ember') {
          ctx.fillStyle = `rgba(${colors.main[0]}, ${colors.main[1]}, ${colors.main[2]}, ${fade * 0.9})`;
          ctx.beginPath();
          ctx.arc(px, py, p.size * (0.7 + fade * 0.5), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255, 244, 220, ${fade * 0.85})`;
          ctx.beginPath();
          ctx.arc(px, py, p.size * 0.38, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(28, 18, 16, ${fade * 0.7})`;
          ctx.beginPath();
          ctx.arc(px, py, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  /**
   * Spawn a lightning strike effect when a fire spawns.
   * `options.super` is the boss-vortex bolt: a thicker violet channel that restrikes in place,
   * a converging twin bolt, a forming swirl, scorch cracks, shock rings, and a debris burst.
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {string} fireType - Type of fire (for color matching)
   * @param {{ super?: boolean }} [options]
   */
  spawnLightningEffect(q, r, fireType = CONFIG.FIRE_TYPE_CINDER, options = null) {
    const hexKey = `${q},${r}`;
    const { y } = axialToPixel(q, r);
    const targetY = y + this.offsetY;
    if (options?.super === true) {
      this.impactFx.superBolt(q, r);
      this._spawnVortexLightning(hexKey, q, r, targetY, fireType);
    } else {
      this._spawnFractalLightning(hexKey, q, r, targetY, fireType);
    }
  }

  /** Fire-type aura color (bright enough to read under additive blending) + cached glow sprite. */
  _getLightningTint(fireType) {
    if (!this._lightningTints) this._lightningTints = new Map();
    let tint = this._lightningTints.get(fireType);
    if (tint) return tint;
    const source = fireType === CONFIG.FIRE_TYPE_BLACKFYRE
      ? CONFIG.COLOR_FIRE_CATACLYSM
      : getFireTypeDisplayColor(fireType);
    const c = this.colorToRgb(source || CONFIG.COLOR_FIRE_CINDER);
    const lift = 215 / Math.max(1, c.r, c.g, c.b);
    const rgb = lift > 1
      ? [c.r, c.g, c.b].map((v) => Math.min(255, Math.round(v * lift)))
      : [c.r, c.g, c.b];
    tint = { rgb: rgb.join(','), glow: this._makePathIntroGlowSprite(`rgb(${rgb.join(',')})`) };
    this._lightningTints.set(fireType, tint);
    return tint;
  }

  _getLightningBlueGlow() {
    if (!this._lightningBlueGlow) this._lightningBlueGlow = this._makePathIntroGlowSprite('rgb(150,190,255)');
    return this._lightningBlueGlow;
  }

  /** Standard strike: fractal blue-white bolt (story-panel style) with a fire-tinted aura and impact. */
  _spawnFractalLightning(hexKey, q, r, targetY, fireType) {
    const L = LIGHTNING_STRIKE;
    const simple = this.isSimplifiedFireVisualsEnabled();
    const R = CONFIG.HEX_RADIUS;
    const sx = (Math.random() - 0.5) * 70;
    const sy = -50 - targetY;
    const length = Math.hypot(sx, sy);
    const pts = buildFractalBolt(sx, sy, 0, 0, simple ? L.simpleLevels : L.levels, Math.min(0.18, 150 / Math.max(1, length)));

    const n = pts.length / 2;
    const branches = [];
    const numBranches = simple ? 1 + (Math.random() < 0.5 ? 1 : 0) : 2 + Math.floor(Math.random() * 3);
    for (let b = 0; b < numBranches; b++) {
      const i = Math.floor((0.3 + Math.random() * 0.55) * (n - 5));
      const ax = pts[i * 2];
      const ay = pts[i * 2 + 1];
      const dir = Math.atan2(pts[(i + 4) * 2 + 1] - ay, pts[(i + 4) * 2] - ax)
        + (0.45 + Math.random() * 0.6) * (Math.random() < 0.5 ? -1 : 1);
      const len = R * (1 + Math.random() * 1.6);
      branches.push(buildFractalBolt(ax, ay, ax + Math.cos(dir) * len, ay + Math.sin(dir) * len, 4, 0.22));
    }

    let sparks = null;
    if (!simple) {
      sparks = new Float32Array(L.sparkCount * 4);
      for (let s = 0; s < L.sparkCount; s++) {
        const a = -Math.PI * (0.08 + Math.random() * 0.84);
        const v = 90 + Math.random() * 190;
        sparks[s * 4] = Math.cos(a) * v;
        sparks[s * 4 + 1] = Math.sin(a) * v;
        sparks[s * 4 + 2] = 260 + Math.random() * 300;
        sparks[s * 4 + 3] = 4 + Math.random() * 5;
      }
    }

    this.lightningStrikes.set(hexKey, {
      fractal: true,
      simple,
      startTime: performance.now(),
      duration: L.leaderMs + L.impactMs,
      hexQ: q,
      hexR: r,
      pts,
      branches,
      branchFlick: 0.35 + Math.random() * 0.35,
      sparks,
      ringTurn: Math.random() * 0.5,
      tint: this._getLightningTint(fireType),
      fireType,
    });
  }

  _getVortexStrikeGlow() {
    if (!this._vortexStrikeGlow) this._vortexStrikeGlow = this._makePathIntroGlowSprite('rgb(170,110,255)');
    return this._vortexStrikeGlow;
  }

  /** Boss-vortex strike: one channel that restrikes 3–4 times, a twin bolt, and pulse-gated forks. */
  _spawnVortexLightning(hexKey, q, r, targetY, fireType) {
    const simple = this.isSimplifiedFireVisualsEnabled();
    const R = CONFIG.HEX_RADIUS;
    const sy = -50 - targetY;
    const sx = (Math.random() - 0.5) * 90;
    const roughness = Math.min(0.2, 170 / Math.max(1, Math.hypot(sx, sy)));
    const pts = buildFractalBolt(sx, sy, 0, 0, LIGHTNING_STRIKE.levels, roughness);
    const n = pts.length / 2;

    // Restrikes reuse the channel; the alternate copy crawls a few px so the bolt reads alive.
    const alt = new Float32Array(pts);
    for (let i = 1; i < n - 1; i++) {
      const k = Math.sin((i / (n - 1)) * Math.PI);
      alt[i * 2] += (Math.random() - 0.5) * 12 * k;
      alt[i * 2 + 1] += (Math.random() - 0.5) * 5 * k;
    }

    const pulses = [];
    const count = 3 + (Math.random() < 0.6 ? 1 : 0);
    let at = 0;
    for (let p = 0; p < count; p++) {
      const len = p === 0 ? 130 : 70 + Math.random() * 60;
      pulses.push(at, len);
      at += len + 40 + Math.random() * 90;
    }

    const twin = simple ? null : buildFractalBolt(
      (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 120), sy, 0, 0, 5, roughness,
    );

    const branches = [];
    const masks = [];
    const numBranches = simple ? 3 : 5 + Math.floor(Math.random() * 3);
    for (let b = 0; b < numBranches; b++) {
      const i = Math.floor((0.25 + Math.random() * 0.62) * (n - 5));
      const ax = pts[i * 2];
      const ay = pts[i * 2 + 1];
      const dir = Math.atan2(pts[(i + 4) * 2 + 1] - ay, pts[(i + 4) * 2] - ax)
        + (0.4 + Math.random() * 0.7) * (Math.random() < 0.5 ? -1 : 1);
      const len = R * (1.4 + Math.random() * 2);
      const br = buildFractalBolt(ax, ay, ax + Math.cos(dir) * len, ay + Math.sin(dir) * len, 4, 0.24);
      branches.push(br);
      masks.push(1 | (Math.random() * 16));
      if (!simple && Math.random() < 0.5) {
        const m = br.length / 2;
        const j = Math.floor(m * (0.35 + Math.random() * 0.3));
        const bx = br[j * 2];
        const by = br[j * 2 + 1];
        const d2 = dir + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5);
        const l2 = len * (0.35 + Math.random() * 0.3);
        branches.push(buildFractalBolt(bx, by, bx + Math.cos(d2) * l2, by + Math.sin(d2) * l2, 3, 0.24));
        masks.push(masks[masks.length - 1]);
      }
    }

    const sparkSource = [];
    for (let i = 0; i < n - 1; i += 4) {
      sparkSource.push({
        startOffsetX: pts[i * 2],
        startOffsetY: pts[i * 2 + 1],
        endOffsetX: pts[(i + 1) * 2],
        endOffsetY: pts[(i + 1) * 2 + 1],
      });
    }
    const superFx = this._buildSuperLightningFx(sparkSource);

    this.lightningStrikes.set(hexKey, {
      vortex: true,
      super: true,
      simple,
      startTime: performance.now(),
      duration: VORTEX_STRIKE.durationMs,
      lineScale: 1.4,
      hexQ: q,
      hexR: r,
      pts,
      alt,
      twin,
      branches,
      masks,
      pulses,
      boltEnd: pulses[pulses.length - 2] + pulses[pulses.length - 1],
      swirlTurn: Math.random() * Math.PI * 2,
      cracks: superFx.cracks,
      shockRings: superFx.shockRings,
      particles: superFx.particles,
      fireType,
    });
  }

  /** Brightness of the vortex channel at `elapsed`: sharp restrike pulses over a dim residual glow. */
  _getVortexStrikeIntensity(strike, elapsed) {
    const pulses = strike.pulses;
    let level = 0;
    let index = -1;
    for (let i = 0; i < pulses.length; i += 2) {
      const u = (elapsed - pulses[i]) / pulses[i + 1];
      if (u < 0 || u >= 1) continue;
      const v = u < 0.18 ? 1 : Math.pow(1 - (u - 0.18) / 0.82, 0.7);
      if (v > level) {
        level = v;
        index = i / 2;
      }
    }
    const after = elapsed - strike.boltEnd;
    const residual = elapsed < pulses[0] ? 0 : after < 0 ? 0.16 : 0.16 * Math.max(0, 1 - after / VORTEX_STRIKE.residualMs);
    return { level: Math.max(level, residual), index, flash: level };
  }

  _drawVortexLightningStrike(strike, elapsed, ctxAlpha) {
    const V = VORTEX_STRIKE;
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    const { x, y } = axialToPixel(strike.hexQ, strike.hexR);
    const tx = x + this.offsetX;
    const ty = y + this.offsetY;
    const { level, index, flash } = this._getVortexStrikeIntensity(strike, elapsed);
    const glow = this._getVortexStrikeGlow();

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (level > 0.01) {
      const geom = index > 0 && index % 2 === 1 ? strike.alt : strike.pts;
      const n = geom.length / 2;
      const shown = elapsed < V.leaderMs ? Math.max(2, Math.ceil(n * (elapsed / V.leaderMs))) : n;

      ctx.beginPath();
      this._strokeLightningPolyline(geom, shown, tx, ty);
      ctx.globalAlpha = ctxAlpha * 0.5 * level;
      ctx.strokeStyle = `rgb(${V.shadowRgb})`;
      ctx.lineWidth = 50;
      ctx.stroke();

      ctx.globalCompositeOperation = 'lighter';
      const layers = [[60, V.auraRgb, 0.3], [26, V.glowRgb, 0.48], [11, V.midRgb, 0.85], [4.2, '255,255,255', 1]];
      for (const [w, rgb, a] of layers) {
        ctx.globalAlpha = ctxAlpha * a * level;
        ctx.strokeStyle = `rgb(${rgb})`;
        ctx.lineWidth = w;
        ctx.stroke();
      }

      if (flash > 0.05 && shown === n) {
        if (strike.twin && index >= 1) {
          ctx.beginPath();
          this._strokeLightningPolyline(strike.twin, strike.twin.length / 2, tx, ty);
          for (const [w, rgb, a] of [[28, V.auraRgb, 0.28], [8, V.midRgb, 0.7], [2.6, '255,255,255', 1]]) {
            ctx.globalAlpha = ctxAlpha * a * flash;
            ctx.strokeStyle = `rgb(${rgb})`;
            ctx.lineWidth = w;
            ctx.stroke();
          }
        }
        const bit = 1 << Math.min(index, 3);
        ctx.beginPath();
        let any = false;
        for (let b = 0; b < strike.branches.length; b++) {
          if (!(strike.masks[b] & bit)) continue;
          const br = strike.branches[b];
          this._strokeLightningPolyline(br, br.length / 2, tx, ty);
          any = true;
        }
        if (any) {
          for (const [w, rgb, a] of [[18, V.auraRgb, 0.28], [5.5, V.midRgb, 0.7], [2, '255,255,255', 0.9]]) {
            ctx.globalAlpha = ctxAlpha * a * flash;
            ctx.strokeStyle = `rgb(${rgb})`;
            ctx.lineWidth = w;
            ctx.stroke();
          }
        }

        const sky = R * 9;
        ctx.globalAlpha = ctxAlpha * 0.22 * flash;
        ctx.drawImage(glow, tx - sky / 2, ty - sky / 2, sky, sky);
        const hot = R * 3.8;
        ctx.globalAlpha = ctxAlpha * flash;
        ctx.drawImage(this._getPathIntroWhiteGlow(), tx - hot / 2, ty - hot / 2, hot, hot);
      }
    }

    const impact = elapsed - V.leaderMs;
    if (impact < 0) {
      ctx.restore();
      return;
    }
    ctx.globalCompositeOperation = 'lighter';
    const life = impact / (strike.boltEnd + V.residualMs);
    if (life < 1) {
      const fade = 1 - life;
      const ground = R * 4.6 * (0.8 + 0.25 * life);
      ctx.globalAlpha = ctxAlpha * 0.55 * fade;
      ctx.drawImage(glow, tx - ground / 2, ty - ground / 2, ground, ground);

      if (!strike.simple) {
        const tighten = introEaseOutCubic(Math.min(1, life * 1.15));
        const swirlR = R * (1.8 - 0.95 * tighten);
        const rot = strike.swirlTurn + elapsed * 0.009;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a0 = rot + (k * Math.PI * 2) / 3;
          ctx.moveTo(tx + Math.cos(a0) * swirlR, ty + Math.sin(a0) * swirlR * 0.62);
          for (let s = 1; s <= 8; s++) {
            const a = a0 + s * 0.2;
            const rr = swirlR * (1 - s * 0.045);
            ctx.lineTo(tx + Math.cos(a) * rr, ty + Math.sin(a) * rr * 0.62);
          }
        }
        ctx.globalAlpha = ctxAlpha * 0.5 * fade;
        ctx.strokeStyle = `rgb(${V.glowRgb})`;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.globalAlpha = ctxAlpha * 0.9 * fade;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }

    ctx.restore();
    this._drawSuperLightningFx(strike, impact);
  }

  _strokeLightningPolyline(pts, count, tx, ty) {
    const ctx = this.ctx;
    ctx.moveTo(tx + pts[0], ty + pts[1]);
    for (let i = 2; i < count * 2; i += 2) ctx.lineTo(tx + pts[i], ty + pts[i + 1]);
  }

  _drawFractalLightningStrike(strike, elapsed, baseAlpha) {
    const L = LIGHTNING_STRIKE;
    const ctx = this.ctx;
    const R = CONFIG.HEX_RADIUS;
    const { x, y } = axialToPixel(strike.hexQ, strike.hexR);
    const tx = x + this.offsetX;
    const ty = y + this.offsetY;
    const tint = strike.tint;
    const simple = strike.simple;

    const boltT = elapsed / L.boltMs;
    if (boltT < 1) {
      const flick = lightningFlicker(boltT);
      const n = strike.pts.length / 2;
      const shown = elapsed < L.leaderMs ? Math.max(2, Math.ceil(n * (elapsed / L.leaderMs))) : n;
      const layers = simple
        ? [[16, tint.rgb, 0.28], [3, L.midRgb, 0.65], [1.5, '255,255,255', 1]]
        : [[19, tint.rgb, 0.3], [7, L.glowRgb, 0.32], [3.2, L.midRgb, 0.65], [1.5, '255,255,255', 1]];
      ctx.beginPath();
      this._strokeLightningPolyline(strike.pts, shown, tx, ty);
      for (const [w, rgb, a] of layers) {
        ctx.globalAlpha = baseAlpha * a * flick;
        ctx.strokeStyle = `rgb(${rgb})`;
        ctx.lineWidth = w;
        ctx.stroke();
      }

      if (shown === n && strike.branches.length) {
        const bf = flick * (boltT < strike.branchFlick ? 1 : Math.max(0, 1 - (boltT - strike.branchFlick) * 3));
        if (bf > 0.01) {
          ctx.beginPath();
          for (const br of strike.branches) this._strokeLightningPolyline(br, br.length / 2, tx, ty);
          ctx.globalAlpha = baseAlpha * 0.26 * bf;
          ctx.strokeStyle = `rgb(${tint.rgb})`;
          ctx.lineWidth = 8;
          ctx.stroke();
          ctx.globalAlpha = baseAlpha * 0.5 * bf;
          ctx.strokeStyle = `rgb(${L.midRgb})`;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.globalAlpha = baseAlpha * 0.85 * bf;
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      }
    }

    const impact = elapsed - L.leaderMs;
    if (impact < 0) return;
    const u = impact / L.impactMs;
    const fade = (1 - u) * (1 - u);

    const tintSize = R * 3.4 * (0.75 + 0.35 * u);
    ctx.globalAlpha = baseAlpha * 0.6 * fade;
    ctx.drawImage(tint.glow, tx - tintSize / 2, ty - tintSize / 2, tintSize, tintSize);
    const hot = Math.max(0, 1 - impact / 320);
    if (hot > 0) {
      const hotSize = R * 1.9 * (0.85 + 0.3 * (1 - hot));
      ctx.globalAlpha = baseAlpha * 0.95 * hot * hot * (boltT < 1 ? 0.55 + 0.45 * lightningFlicker(boltT) : 1);
      ctx.drawImage(this._getLightningBlueGlow(), tx - hotSize / 2, ty - hotSize / 2, hotSize, hotSize);
    }
    if (simple) return;

    const ringU = Math.min(1, impact / 420);
    if (ringU < 1) {
      const ringR = R * (0.35 + 1.25 * introEaseOutCubic(ringU));
      const ringA = (1 - ringU) * (1 - ringU);
      const rot = strike.ringTurn + ringU * 0.25;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const vx = INTRO_HEX_COS[i] * ringR;
        const vy = INTRO_HEX_SIN[i] * ringR;
        const px = tx + vx * cos - vy * sin;
        const py = ty + vx * sin + vy * cos;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.globalAlpha = baseAlpha * 0.4 * ringA;
      ctx.strokeStyle = `rgb(${tint.rgb})`;
      ctx.lineWidth = 7 * (1 - ringU) + 1;
      ctx.stroke();
      ctx.globalAlpha = baseAlpha * 0.85 * ringA;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.6 * (1 - ringU) + 0.4;
      ctx.stroke();
    }

    const sparks = strike.sparks;
    if (sparks) {
      const blue = this._getLightningBlueGlow();
      const ts = impact / 1000;
      for (let s = 0; s < sparks.length; s += 4) {
        const life = sparks[s + 2];
        if (impact >= life) continue;
        const k = impact / life;
        const px = tx + sparks[s] * ts;
        const py = ty + sparks[s + 1] * ts + 0.5 * L.sparkGravity * ts * ts;
        const size = sparks[s + 3] * (1.4 - k * 0.8);
        ctx.globalAlpha = baseAlpha * (1 - k);
        ctx.drawImage(s % 8 === 0 ? blue : tint.glow, px - size, py - size, size * 2, size * 2);
      }
    }
  }

  /**
   * Convert HSL color to RGB
   * @param {string} hsl - HSL color string (e.g., 'hsl(51, 100%, 50%)')
   * @returns {Object} Object with r, g, b values (0-255)
   */
  hslToRgb(hsl) {
    const hslMatch = hsl.match(/hsl\((\d+),\s*(\d+)%,\s*(\d+)%\)/);
    if (!hslMatch) {
      return { r: 255, g: 255, b: 255 };
    }
    
    const h = parseInt(hslMatch[1]) / 360;
    const s = parseInt(hslMatch[2]) / 100;
    const l = parseInt(hslMatch[3]) / 100;
    
    let r, g, b;
    
    if (s === 0) {
      r = g = b = l; // achromatic
    } else {
      const hue2rgb = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1/6) return p + (q - p) * 6 * t;
        if (t < 1/2) return q;
        if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
        return p;
      };
      
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1/3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1/3);
    }
    
    return {
      r: Math.round(r * 255),
      g: Math.round(g * 255),
      b: Math.round(b * 255)
    };
  }

  /**
   * Convert any color format (hex or HSL) to RGB
   * @param {string} color - Color string (hex or HSL)
   * @returns {Object} Object with r, g, b values (0-255)
   */
  colorToRgb(color) {
    if (color.startsWith('hsl(')) {
      return this.hslToRgb(color);
    }
    
    // Handle hex format
    const hex = color.startsWith('#') ? color : `#${color}`;
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
      r: parseInt(result[1], 16),
      g: parseInt(result[2], 16),
      b: parseInt(result[3], 16)
    } : { r: 255, g: 255, b: 255 };
  }

  /** White vortex super-bolt colors (Purify path-end / Hell Stoke fast vortex). */
  getVortexSuperBoltPalette() {
    return {
      vortex: [162, 98, 255],
      vortexDeep: [92, 38, 168],
    };
  }

  /**
   * Dirt shake on the hex a Hexalon Sample will climb out of.
   * @param {import('../systems/hexalonSampleSystem.js').HexalonSampleSystem} hexalonSampleSystem
   */
  drawHexalonSampleDig(hexalonSampleSystem) {
    const fx = hexalonSampleSystem?.getDigFx?.();
    if (!fx) return;
    const dest = axialToPixel(fx.q, fx.r);
    const screenX = dest.x + this.offsetX;
    const screenY = dest.y + this.offsetY;
    if (!this.isHexInViewport(screenX, screenY)) return;
    drawSampleDig(this.ctx, {
      x: screenX,
      y: screenY,
      R: CONFIG.HEX_RADIUS,
      age: Number(fx.age) || 0,
      progress: fx.progress,
      shaking: !!fx.shaking,
      particles: fx.particles,
      seed: (fx.q * 73856093) ^ (fx.r * 19349663),
      time: performance.now() / 1000,
      motion: this._mapPolishMotion(),
    });
  }

  /**
   * Draw Hexalon Sample vials on the map.
   * @param {import('../systems/hexalonSampleSystem.js').HexalonSampleSystem} hexalonSampleSystem
   */
  drawHexalonSamples(hexalonSampleSystem) {
    if (!hexalonSampleSystem?.getAllItems) return;
    const spriteName = CONFIG.HEXALON_SAMPLE?.sprite || 'hexalon_sample.png';
    let sprite = this.itemSprites.get(spriteName);
    if (!sprite) {
      sprite = new Image();
      sprite.src = `assets/images/items/${spriteName}`;
      this.itemSprites.set(spriteName, sprite);
    }
    const ready = sprite.complete && sprite.naturalWidth > 0;

    hexalonSampleSystem.getAllItems().forEach((item) => {
      if (!item.isActive) return;
      const dest = axialToPixel(item.q, item.r);
      const screenX = dest.x + this.offsetX;
      const screenY = dest.y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;

      const itemHex = this.gameState?.gridSystem?.getHex(item.q, item.r);
      const isBeingHitByWater = itemHex && itemHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals();
      this._strokeMapHexBorder(screenX, screenY, itemHex, 1);

      if (!ready) return;
      const landY = this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      this.ctx.save();
      this.ctx.translate(screenX, screenY + landY);
      const spriteSize = CONFIG.HEX_RADIUS * 0.8 * 1.5 * 0.85;
      const spriteWidth = spriteSize;
      const spriteHeight = (sprite.naturalHeight / sprite.naturalWidth) * spriteWidth;
      this.drawTreasureShimmerAura(spriteWidth, spriteHeight, item.id, { palette: 'blue', scale: 1.15 });
      if (isBeingHitByWater) {
        const flashValue = (Math.sin((performance.now() / 1000) * 3.0) + 1) / 2;
        this.ctx.globalAlpha = 0.5 + flashValue * 0.5;
      }
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
      this.ctx.drawImage(sprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
      this.ctx.restore();
    });
  }

  /**
   * Hexalon Sample collected: crystal burst, then the rings about to burn are telegraphed
   * until the anger lands.
   */
  spawnHexalonSampleCollectFx(q, r) {
    if (!this.hexalonSampleFx) this.hexalonSampleFx = [];
    const cfg = CONFIG.HEXALON_SAMPLE || {};
    const ringCount = Math.max(1, Math.floor(Number(cfg.ringCount) || 4));
    this.hexalonSampleFx.push({
      kind: 'collect',
      q,
      r,
      startMs: performance.now(),
      windup: Math.max(0, Number(cfg.ignitionDelayMs) || 0) / 1000,
      ringCount,
      rings: this._hexalonSampleBurnRings(q, r, ringCount),
      seed: (Math.random() * 0xffffffff) >>> 0,
    });
    this.impactFx?.flash?.(q, r, { rgb: [120, 200, 255], radius: CONFIG.HEX_RADIUS * 4, dur: 0.35, alpha: 0.35 });
  }

  /** Hexes in each ring around a sample that its burst can ignite (same filter as the system). */
  _hexalonSampleBurnRings(q, r, ringCount) {
    const gs = this.gameState?.gridSystem;
    const rings = [];
    for (let k = 1; k <= ringCount; k++) {
      rings.push(getHexesInRing(q, r, k).filter((h) => {
        const hex = gs?.getHex?.(h.q, h.r);
        return hex && !hex.hasFireSpawner && !hex.hasSixagon;
      }));
    }
    return rings;
  }

  /** The fire nova when the sample's ignition burst begins. */
  spawnHexalonAngerBurst(q, r) {
    if (!this.hexalonSampleFx) this.hexalonSampleFx = [];
    const cfg = CONFIG.HEXALON_SAMPLE || {};
    this.hexalonSampleFx = this.hexalonSampleFx.filter((fx) => !(fx.kind === 'collect' && fx.q === q && fx.r === r));
    const ringCount = Math.max(1, Math.floor(Number(cfg.ringCount) || 4));
    this.hexalonSampleFx.push({
      kind: 'anger',
      q,
      r,
      startMs: performance.now(),
      ringCount,
      rings: this._hexalonSampleBurnRings(q, r, ringCount),
      ringDelaysMs: cfg.ringDelaysMs || [0, 55, 120, 190, 265],
      seed: (Math.random() * 0xffffffff) >>> 0,
    });
    this.impactFx?.flash?.(q, r, { rgb: [255, 140, 40], radius: CONFIG.HEX_RADIUS * 8, dur: 0.55, alpha: 0.45, vignette: 0.2 });
    this.impactFx?.kick?.(0.22);
  }

  /**
   * Fire-lightning strike on a hex the sample's burst ignites, tinted by the fire it catches.
   * @param {number} fromQ
   * @param {number} fromR
   * @param {number} toQ
   * @param {number} toR
   */
  spawnHexalonIgnitionArc(fromQ, fromR, toQ, toR) {
    if (!this.hexalonIgnitionArcs) this.hexalonIgnitionArcs = [];
    const fireType = this.gameState?.gridSystem?.getHex?.(toQ, toR)?.fireType;
    this.hexalonIgnitionArcs.push({
      toQ,
      toR,
      startMs: performance.now(),
      duration: Math.max(320, (Number(CONFIG.HEXALON_SAMPLE?.arcDurationMs) || 300) + 160),
      seed: (Math.random() * 0xffffffff) >>> 0,
      rgb: cssToRgb(fireType ? getFireTypeDisplayColor(fireType) : CONFIG.COLOR_FIRE_CINDER),
    });
  }

  /**
   * Bright origin flash when an E.M.P. detonates.
   * @param {number} q
   * @param {number} r
   */
  spawnEmpBlastOriginFlash(q, r) {
    this.impactFx.empBlast(q, r);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let maxRing = 0;
    for (const hex of this.gameState?.gridSystem?.getAllHexes?.() || []) {
      maxRing = Math.max(maxRing, hexDistance(q, r, hex.q, hex.r));
    }
    if (!this.empBlastFx) this.empBlastFx = [];
    this.empBlastFx.push({ q, r, startMs: now, maxRing, seed: (Math.random() * 0xffffffff) >>> 0 });
  }

  /**
   * Outward arc from E.M.P. origin to a hex hit by the shockwave (extinguish styling).
   */
  spawnEmpExtinguishArc(fromQ, fromR, toQ, toR) {
    if (!this.empExtinguishArcs) this.empExtinguishArcs = [];
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dist = hexDistance(fromQ, fromR, toQ, toR);
    let hopQ = fromQ;
    let hopR = fromR;
    if (dist > 1) {
      const k = 1 / dist;
      const step = axialRound(toQ + (fromQ - toQ) * k + 1e-6, toR + (fromR - toR) * k + 1e-6);
      hopQ = step.q;
      hopR = step.r;
    }
    this.empExtinguishArcs.push({
      fromQ: hopQ,
      fromR: hopR,
      toQ,
      toR,
      startMs: now,
      duration: Math.min(560, Math.max(80, Number(CONFIG.EMP_ARC_DURATION_MS) || 280)),
      seed: (Math.random() * 0xffffffff) >>> 0,
    });
  }

  /**
   * Highlight an entire shockwave ring (all hexes at once).
   */
  spawnEmpShockwaveRing(originQ, originR, ring) {
    if (!this.empShockwaveRings) this.empShockwaveRings = [];
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.empShockwaveRings.push({
      originQ,
      originR,
      ring,
      startMs: now,
      duration: Math.max(120, Number(CONFIG.EMP_RING_VISUAL_MS) || 320),
    });
  }

  drawEmpExtinguishArcs() {
    const arcs = this.empExtinguishArcs;
    if (!arcs || arcs.length === 0) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const hexR = CONFIG.HEX_RADIUS || 40;
    const live = this._empHopScratch || (this._empHopScratch = []);
    live.length = 0;
    let write = 0;
    for (let i = 0; i < arcs.length; i++) {
      const arc = arcs[i];
      const elapsed = now - arc.startMs;
      if (elapsed >= arc.duration) continue;
      arcs[write++] = arc;
      const from = axialToPixel(arc.fromQ, arc.fromR);
      const to = axialToPixel(arc.toQ, arc.toR);
      const x1 = to.x + this.offsetX;
      const y1 = to.y + this.offsetY;
      if (!this.isHexInViewport(x1, y1, hexR * 2)) continue;
      live.push({
        x0: from.x + this.offsetX,
        y0: from.y + this.offsetY,
        x1,
        y1,
        elapsed,
        life: arc.duration,
        seed: arc.seed,
      });
    }
    arcs.length = write;
    drawEmpHopArcs(this.ctx, live, hexR);
  }

  drawEmpShockwaveRings() {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const hexR = CONFIG.HEX_RADIUS || 40;
    const gs = this.gameState?.gridSystem;

    const rings = this.empShockwaveRings;
    if (rings && rings.length > 0) {
      const centers = this._empRingScratch || (this._empRingScratch = []);
      let write = 0;
      for (let i = 0; i < rings.length; i++) {
        const fx = rings[i];
        const elapsed = now - fx.startMs;
        if (elapsed >= fx.duration) continue;
        rings[write++] = fx;
        centers.length = 0;
        const hexes = getHexesInRing(fx.originQ, fx.originR, fx.ring);
        for (const hex of hexes) {
          if (!gs?.getHex(hex.q, hex.r)) continue;
          const { x, y } = axialToPixel(hex.q, hex.r);
          const sx = x + this.offsetX;
          const sy = y + this.offsetY;
          if (!this.isHexInViewport(sx, sy)) continue;
          centers.push({ x: sx, y: sy });
        }
        drawEmpRingHexes(this.ctx, centers, hexR, elapsed / fx.duration);
      }
      rings.length = write;
    }

    const blasts = this.empBlastFx;
    if (blasts && blasts.length > 0) {
      const stepMs = Math.max(12, Math.floor(Number(CONFIG.EMP_RING_STEP_MS) || 38));
      const simplified = this.isSimplifiedWaterVisualsEnabled();
      let write = 0;
      for (let i = 0; i < blasts.length; i++) {
        const b = blasts[i];
        const { x, y } = axialToPixel(b.q, b.r);
        const alive = drawEmpBlast(this.ctx, {
          x: x + this.offsetX,
          y: y + this.offsetY,
          age: (now - b.startMs) / 1000,
          R: hexR,
          stepMs,
          reach: (b.maxRing + 1) * hexR * Math.sqrt(3),
          seed: b.seed,
          simplified,
        });
        if (alive) blasts[write++] = b;
      }
      blasts.length = write;
    }
  }

  /** Sample collect / anger FX and the fire-lightning strikes on each igniting hex. */
  drawHexalonIgnitionArcs() {
    const now = performance.now();
    const hexR = CONFIG.HEX_RADIUS || 40;
    const simplified = this.isSimplifiedFireVisualsEnabled?.() ?? false;

    const fxList = this.hexalonSampleFx;
    if (fxList && fxList.length > 0) {
      let write = 0;
      for (let i = 0; i < fxList.length; i++) {
        const fx = fxList[i];
        const { x, y } = axialToPixel(fx.q, fx.r);
        const opts = {
          x: x + this.offsetX,
          y: y + this.offsetY,
          R: hexR,
          age: (now - fx.startMs) / 1000,
          windup: fx.windup,
          ringCount: fx.ringCount,
          ringDelaysMs: fx.ringDelaysMs,
          ringCenters: fx.rings.map((ring) => ring.map((h) => {
            const p = axialToPixel(h.q, h.r);
            return { x: p.x + this.offsetX, y: p.y + this.offsetY };
          })),
          seed: fx.seed,
          simplified,
        };
        const alive = fx.kind === 'collect' ? drawSampleCollect(this.ctx, opts) : drawSampleAnger(this.ctx, opts);
        if (alive) fxList[write++] = fx;
      }
      fxList.length = write;
    }

    const arcs = this.hexalonIgnitionArcs;
    if (!arcs || arcs.length === 0) return;
    const live = this._sampleStrikeScratch || (this._sampleStrikeScratch = []);
    live.length = 0;
    let write = 0;
    for (let i = 0; i < arcs.length; i++) {
      const arc = arcs[i];
      const elapsed = now - arc.startMs;
      if (elapsed >= arc.duration) continue;
      arcs[write++] = arc;
      const to = axialToPixel(arc.toQ, arc.toR);
      const sx = to.x + this.offsetX;
      const sy = to.y + this.offsetY;
      if (!this.isHexInViewport(sx, sy, hexR * 4)) continue;
      live.push({ x: sx, y: sy, elapsed, life: arc.duration, seed: arc.seed, rgb: arc.rgb });
    }
    arcs.length = write;
    drawSampleStrikes(this.ctx, live, hexR, simplified);
  }

  /**
   * Draw all active lightning strikes
   */
  drawLightningStrikes() {
    if (!this.lightningStrikes.size) return;
    const ctx = this.ctx;
    const now = performance.now();
    const ctxAlpha = ctx.globalAlpha;
    let fractalOpen = false;

    this.lightningStrikes.forEach((strike, hexKey) => {
      const elapsed = now - strike.startTime;
      if (elapsed >= strike.duration) {
        this.lightningStrikes.delete(hexKey);
        return;
      }
      if (strike.vortex) {
        if (fractalOpen) {
          fractalOpen = false;
          ctx.restore();
        }
        this._drawVortexLightningStrike(strike, elapsed, ctxAlpha);
        return;
      }
      if (!fractalOpen) {
        fractalOpen = true;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
      this._drawFractalLightningStrike(strike, elapsed, ctxAlpha);
    });
    if (fractalOpen) ctx.restore();
  }

  /**
   * Draw rotation arrows for selected tower
   * @param {number} q - Tower q coordinate
   * @param {number} r - Tower r coordinate
   * @param {number} currentDirection - Current tower direction
   * @param {string} towerType - Type of tower
   */
  drawRotationArrows(q, r, currentDirection, towerType) {
    try {
      // Don't draw rotation arrows for AOE / non-directional towers (pulsing, rain, sentinel)
      if (towerType === CONFIG.TOWER_TYPE_PULSING || towerType === CONFIG.TOWER_TYPE_RAIN || towerType === CONFIG.TOWER_TYPE_SENTINEL || towerType === CONFIG.TOWER_TYPE_PERIMETER) {
        return;
      }
      
      const { x, y } = axialToPixel(q, r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      const arrowDistance = CONFIG.HEX_RADIUS * 1.8; // Increased distance for better visibility
      
      // All towers use 6 directions for rotation
      const numDirections = 6;
      const getAngleFunc = getDirectionAngle;
      
      for (let dir = 0; dir < numDirections; dir++) {
        const angle = getAngleFunc(dir);
        const arrowX = screenX + Math.cos(angle) * arrowDistance;
        const arrowY = screenY + Math.sin(angle) * arrowDistance;
        
        const isCurrentDir = dir === currentDirection;
        
        const color = isCurrentDir ? CONFIG.COLOR_TOWER_SELECTED : CONFIG.COLOR_TOWER_DIRECTION;
        const size = isCurrentDir ? 220 : 200; // Increased size for better visibility
        
        // Draw arrow with improved visibility
        this.ctx.save();
        this.ctx.translate(arrowX, arrowY);
        this.ctx.rotate(angle);
        
        // Draw arrow path
        this.ctx.beginPath();
        this.ctx.moveTo(size, 0);
        this.ctx.lineTo(-size * 0.5, size * 0.5);
        this.ctx.lineTo(-size * 0.3, 0);
        this.ctx.lineTo(-size * 0.5, -size * 0.5);
        this.ctx.closePath();
        
        // Enhanced black glow/shadow for better visibility on any background
        // Draw multiple outline layers to create a prominent glow effect
        this.ctx.lineJoin = 'round';
        this.ctx.lineCap = 'round';
        
        // Outermost black glow layer (thickest, extends far out for visibility)
        this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
        this.ctx.lineWidth = Math.max(12, size / 3);
        this.ctx.stroke();
        
        // Outer glow layer (thick, semi-transparent)
        this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
        this.ctx.lineWidth = Math.max(10, size / 3.5);
        this.ctx.stroke();
        
        // Middle glow layer
        this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        this.ctx.lineWidth = Math.max(8, size / 4.5);
        this.ctx.stroke();
        
        // Inner solid black border
        this.ctx.strokeStyle = '#000000';
        this.ctx.lineWidth = Math.max(5, size / 6);
        this.ctx.stroke();
        
        // Add strong shadow effect for depth and visibility
        this.ctx.shadowColor = 'rgba(0, 0, 0, 1.0)';
        this.ctx.shadowBlur = 16;
        this.ctx.shadowOffsetX = 4;
        this.ctx.shadowOffsetY = 4;
        
        // Fill with white (shadow will apply to fill)
        this.ctx.fillStyle = '#FFFFFF';
        this.ctx.fill();
        
        // Reset shadow
        this.ctx.shadowColor = 'transparent';
        this.ctx.shadowBlur = 0;
        this.ctx.shadowOffsetX = 0;
        this.ctx.shadowOffsetY = 0;
        
        // Draw final inner outline for crisp definition
        this.ctx.strokeStyle = '#000000';
        this.ctx.lineWidth = Math.max(2, size / 10);
        this.ctx.stroke();
        
        this.ctx.restore();
      }
      
    } catch (error) {
      console.error(`❌ Error in drawRotationArrows:`, error);
    }
  }

  /**
   * Draw a map item sprite centered on a hex (same sizing as placed consumables).
   * @param {number} screenX
   * @param {number} screenY
   * @param {string} filename
   * @param {number} hexRadiusScale
   */
  _drawMapItemSpriteAt(screenX, screenY, filename, hexRadiusScale) {
    const sprite = this.getItemSprite(filename);
    if (!sprite?.complete || sprite.naturalWidth <= 0) return;
    const spriteSize = CONFIG.HEX_RADIUS * hexRadiusScale;
    const spriteHeight = sprite.naturalHeight * (spriteSize / sprite.naturalWidth);
    this.ctx.save();
    this.ctx.translate(screenX, screenY);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(sprite, -spriteSize / 2, -spriteHeight / 2, spriteSize, spriteHeight);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.imageSmoothingQuality = 'low';
    this.ctx.restore();
  }

  /**
   * @returns {object|null} Ephemeral tower used only while dragging / click-placing from inventory.
   */
  _getInventoryPreviewTower() {
    const ih = this.gameState?.inputHandler;
    if (!ih?.shouldDrawHeldItemOnMapCanvas?.()) return null;
    const preview = this.gameState?.placementPreview;
    if (!preview || preview.q == null || preview.r == null) return null;

    let type = null;
    let rangeLevel = 1;
    let powerLevel = 1;
    let perimeterRing;
    let chargeTargetDistance;
    let chargeMode;

    if (ih.selectedTowerForPlacement) {
      const t = ih.selectedTowerForPlacement.tower;
      type = t?.type;
      rangeLevel = t?.rangeLevel || 1;
      powerLevel = t?.powerLevel || 1;
      perimeterRing = t?.perimeterRing;
      chargeTargetDistance = t?.chargeTargetDistance;
      chargeMode = t?.chargeMode;
    } else if (ih.dragType === 'tower-new') {
      const idx = Number.isInteger(ih.dragData?.towerIndex) ? ih.dragData.towerIndex : 0;
      const t = this.gameState?.player?.inventory?.purchasedTowers?.[idx];
      type = ih.dragData?.towerType || t?.type;
      rangeLevel = t?.rangeLevel || 1;
      powerLevel = t?.powerLevel || 1;
      perimeterRing = t?.perimeterRing;
      chargeTargetDistance = t?.chargeTargetDistance;
      chargeMode = t?.chargeMode;
    } else if (ih.dragType === 'tower-stored') {
      const t = ih.dragData?.storedTower;
      type = t?.type;
      rangeLevel = t?.rangeLevel || 1;
      powerLevel = t?.powerLevel || 1;
      perimeterRing = t?.perimeterRing;
      chargeTargetDistance = t?.chargeTargetDistance;
      chargeMode = t?.chargeMode;
    } else {
      return null;
    }
    if (!type) return null;

    return {
      id: '__inventory_preview__',
      q: preview.q,
      r: preview.r,
      type,
      rangeLevel,
      powerLevel,
      direction: 0,
      perimeterRing,
      chargeTargetDistance,
      chargeMode,
    };
  }

  /**
   * Draw held inventory items on the map at the snapped hex (matches placed size/position).
   */
  drawHeldInventoryMapSprite() {
    const ih = this.gameState?.inputHandler;
    if (!ih?.shouldDrawHeldItemOnMapCanvas?.()) return;
    const preview = this.gameState?.placementPreview;
    if (!preview || preview.q == null || preview.r == null) return;

    const { q, r } = preview;
    const { x, y } = axialToPixel(q, r);
    const screenX = x + this.offsetX;
    const screenY = y + this.offsetY;
    const dragType = ih.dragType;
    const dragData = ih.dragData;

    const previewTower = this._getInventoryPreviewTower();
    if (previewTower) {
      this.drawTower(previewTower, false, { omitBase: false });
    }

    if (dragType === 'suppression-bomb-new' || dragType === 'suppression-bomb-existing') {
      const level = dragType === 'suppression-bomb-new'
        ? (dragData?.bomb?.level || 1)
        : (dragData?.level || 1);
      this._drawMapItemSpriteAt(
        screenX,
        screenY,
        `suppression_${level}.png`,
        Number(CONFIG.MAP_SUPPRESSION_BOMB_SPRITE_SCALE) || 1.2
      );
      return;
    }

    if (dragType === 'emp-new') {
      this._drawMapItemSpriteAt(
        screenX,
        screenY,
        'emp.png',
        Number(CONFIG.MAP_EMP_SPRITE_SCALE) || 1.875
      );
      return;
    }

    if (dragType === 'hexelixir-new') {
      this._drawMapItemSpriteAt(
        screenX,
        screenY,
        'hexelixir.png',
        Number(CONFIG.MAP_HEXELIXIR_SPRITE_SCALE) || 1.51875
      );
      return;
    }

    if (dragType === 'sixagon-new') {
      this._drawMapItemSpriteAt(
        screenX,
        screenY,
        'sixagon.png',
        Number(CONFIG.MAP_SIXAGON_SPRITE_SCALE) || 1.72
      );
      return;
    }

    if (dragType === 'shield-new' || ih.selectedShieldForPlacement) {
      const shield = ih.selectedShieldForPlacement?.shield || dragData?.shield;
      this._drawMapItemSpriteAt(
        screenX,
        screenY,
        getShieldItemSpriteFilename(),
        Number(CONFIG.MAP_SHIELD_SPRITE_SCALE) || 1.7
      );
    }
  }

  /**
   * Draw placement preview
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate
   * @param {boolean} isValid - Whether placement is valid
   */
  drawPlacementPreview(q, r, isValid) {
    const { x, y } = axialToPixel(q, r);
    const screenX = x + this.offsetX;
    const screenY = y + this.offsetY;
    
    const dragType = this.gameState?.inputHandler?.dragType;
    const dragData = this.gameState?.inputHandler?.dragData;
    let towerTypeFromDrag = null;
    if (dragType === 'tower-new') {
      towerTypeFromDrag = dragData?.towerType ?? null;
    } else if (dragType === 'tower-stored') {
      towerTypeFromDrag = dragData?.storedTower?.type ?? null;
    }
    const isAoeTowerDrag =
      towerTypeFromDrag === CONFIG.TOWER_TYPE_RAIN ||
      towerTypeFromDrag === CONFIG.TOWER_TYPE_PULSING;

    let placementFill = isValid ? CONFIG.COLOR_VALID_PLACEMENT : CONFIG.COLOR_INVALID_PLACEMENT;
    const placementStroke = isValid ? CONFIG.COLOR_VALID_PLACEMENT_AOE_CENTER_STROKE : null;
    const placementStrokeW = isValid ? 2.5 : 1;
    if (isValid && isAoeTowerDrag) {
      placementFill =
        towerTypeFromDrag === CONFIG.TOWER_TYPE_RAIN
          ? CONFIG.AOE_HEX_OVERLAY_RAIN
          : CONFIG.AOE_HEX_OVERLAY_PULSING;
    }
    this.drawHex(screenX, screenY, placementFill, placementStroke, placementStrokeW);
    
    // Show suppression bomb impact zone if dragging a suppression bomb
    if (dragType === 'suppression-bomb-new') {
      const bomb = dragData?.bomb;
      if (bomb) {
        const impactHexes = getSuppressionBombImpactZone(q, r, bomb.level);
        impactHexes.forEach(hex => {
          // Filter out hexes that don't exist in the grid
          if (!this.gameState?.gridSystem?.getHex(hex.q, hex.r)) return;
          
          const { x: hexX, y: hexY } = axialToPixel(hex.q, hex.r);
          const screenHexX = hexX + this.offsetX;
          const screenHexY = hexY + this.offsetY;
          
          this.drawHex(screenHexX, screenHexY, CONFIG.AOE_HEX_OVERLAY_SUPPRESSION, null);
        });
      }
    } else if (dragType === 'suppression-bomb-existing') {
      const bomb = dragData;
      if (bomb) {
        const impactHexes = getSuppressionBombImpactZone(q, r, bomb.level);
        impactHexes.forEach(hex => {
          // Filter out hexes that don't exist in the grid
          if (!this.gameState?.gridSystem?.getHex(hex.q, hex.r)) return;
          
          const { x: hexX, y: hexY } = axialToPixel(hex.q, hex.r);
          const screenHexX = hexX + this.offsetX;
          const screenHexY = hexY + this.offsetY;
          
          this.drawHex(screenHexX, screenHexY, CONFIG.AOE_HEX_OVERLAY_SUPPRESSION, null);
        });
      }
    } else if (dragType === 'tower-new' || dragType === 'tower-stored') {
      // Get tower type
      let towerType = null;
      let rangeLevel = 1; // Default to level 1 for new towers
      
      if (dragType === 'tower-new') {
        towerType = dragData?.towerType;
        const towerIndex = Number.isInteger(dragData?.towerIndex) ? dragData.towerIndex : 0;
        const purchasedTower = this.gameState?.player?.inventory?.purchasedTowers?.[towerIndex];
        if (purchasedTower) {
          rangeLevel = purchasedTower.rangeLevel || 1;
        }
      } else if (dragType === 'tower-stored') {
        towerType = dragData?.storedTower?.type;
        rangeLevel = dragData?.storedTower?.rangeLevel || 1;
      }
      
      if (towerType) {
        let affectedHexes = [];
        
        // Rain tower: show AOE range
        if (towerType === CONFIG.TOWER_TYPE_RAIN) {
          const rangeHexBonus = getTowerRangeHexBonusForGameState(
            this.gameState,
            typeof window !== 'undefined' ? window.gameLoop : null
          ) + getTowerSuperchargeRangeBonus(this.gameState, towerType);
          const rainRange = getRainRange(rangeLevel) + rangeHexBonus;
          affectedHexes = getHexesInRadius(q, r, rainRange);
          // Filter out hexes that don't exist in the grid
          affectedHexes = affectedHexes.filter(hex => {
            return this.gameState?.gridSystem?.getHex(hex.q, hex.r) !== null;
          });
          
          // Draw AOE preview (same tint strength as placed tower placement phase)
          affectedHexes.forEach(hex => {
            if (hex.q === q && hex.r === r) return; // Skip the center hex (tower position)
            
            const { x: hexX, y: hexY } = axialToPixel(hex.q, hex.r);
            const screenHexX = hexX + this.offsetX;
            const screenHexY = hexY + this.offsetY;
            
            this.drawHex(screenHexX, screenHexY, CONFIG.AOE_HEX_OVERLAY_RAIN, null);
          });
        } 
        // Pulsing tower: AOE rings (matches tower system + Range Extender)
        else if (towerType === CONFIG.TOWER_TYPE_PULSING) {
          const rangeHexBonus = getTowerRangeHexBonusForGameState(
            this.gameState,
            typeof window !== 'undefined' ? window.gameLoop : null
          ) + getTowerSuperchargeRangeBonus(this.gameState, towerType);
          const pulseRadius = 1 + rangeHexBonus;
          affectedHexes = getHexesInRadius(q, r, pulseRadius);
          affectedHexes = affectedHexes.filter(hex => {
            return this.gameState?.gridSystem?.getHex(hex.q, hex.r) !== null;
          });
          
          affectedHexes.forEach(hex => {
            if (hex.q === q && hex.r === r) return;
            const { x: hexX, y: hexY } = axialToPixel(hex.q, hex.r);
            const screenHexX = hexX + this.offsetX;
            const screenHexY = hexY + this.offsetY;
            
            this.drawHex(screenHexX, screenHexY, CONFIG.AOE_HEX_OVERLAY_PULSING, null);
          });
        } else if (towerType === CONFIG.TOWER_TYPE_PERIMETER) {
          let perimeterRing = CONFIG.PERIMETER_RING_DEFAULT;
          if (dragType === 'tower-stored' && dragData?.storedTower) {
            perimeterRing = dragData.storedTower.perimeterRing ?? CONFIG.PERIMETER_RING_DEFAULT;
          }
          const ringHexes = this._getPerimeterRingHexes(q, r, perimeterRing);
          this._drawPerimeterRingOverlay(ringHexes);
        } else if (towerType === CONFIG.TOWER_TYPE_CHARGE) {
          let chargeTargetDistance = CONFIG.CHARGE_TARGET_DEFAULT;
          let chargeMode = CONFIG.CHARGE_MODE_DEFAULT;
          if (dragType === 'tower-stored' && dragData?.storedTower) {
            chargeTargetDistance = dragData.storedTower.chargeTargetDistance ?? CONFIG.CHARGE_TARGET_DEFAULT;
            chargeMode = normalizeChargeMode(dragData.storedTower.chargeMode ?? CONFIG.CHARGE_MODE_DEFAULT);
          }
          const previewDirection = 0;
          const maxReach = this.gameState?.towerSystem?.getMaxChargeStepsInDirection?.(q, r, previewDirection)
            ?? CONFIG.CHARGE_TARGET_MAX;
          const distance = clampChargeTargetDistance(chargeTargetDistance, maxReach);
          for (let i = 1; i <= distance; i++) {
            const hex = getHexInDirection(q, r, previewDirection, i);
            if (!this.gameState?.gridSystem?.getHex(hex.q, hex.r)) continue;
            const { x: hexX, y: hexY } = axialToPixel(hex.q, hex.r);
            this._drawBomberWaterProjectile(hexX + this.offsetX, hexY + this.offsetY, {
              idSalt: i * 0.17,
              impactLevel: 1,
              timeOffset: i * 0.5,
              sizeScale: 0.35,
              jitter: false,
              animationDamp: 0.5,
              chargeTint: true,
            });
          }
          const targetHex = getHexInDirection(q, r, previewDirection, distance);
          if (targetHex && this.gameState?.gridSystem?.getHex(targetHex.q, targetHex.r)) {
            this._drawChargeImpactOverlay(getChargeImpactZone(targetHex.q, targetHex.r, chargeMode), {
              hover: true,
              drawOutline: true,
            });
          }
        }
      }
    }
  }

  /**
   * Convert screen coordinates to world coordinates
   * @param {number} screenX - Screen x coordinate
   * @param {number} screenY - Screen y coordinate
   * @returns {{x: number, y: number}} World coordinates
   */
  screenToWorld(screenX, screenY) {
    // invert center-zoom before subtracting pan offset
    const z = this.getMapZoom();
    const cx = (this.canvasCssWidth ?? 0) / 2;
    const cy = (this.canvasCssHeight ?? 0) / 2;
    const logicalX = (screenX - cx) / z + cx;
    const logicalY = (screenY - cy) / z + cy;
    return {
      x: logicalX - this.offsetX,
      y: logicalY - this.offsetY,
    };
  }

  /**
   * Add opacity to a color string (supports hex, rgb, hsl, etc.)
   * @param {string} color - Color string in any format
   * @param {number} opacity - Opacity value (0.0 to 1.0)
   * @returns {string} RGBA color string
   */
  addOpacityToColor(color, opacity) {
    // If already rgba, extract RGB and apply new opacity
    if (color.startsWith('rgba(')) {
      const match = color.match(/rgba?\(([^)]+)\)/);
      if (match) {
        const parts = match[1].split(',').map(p => p.trim());
        return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${opacity})`;
      }
    }
    
    // If rgb, convert to rgba
    if (color.startsWith('rgb(')) {
      const match = color.match(/rgb\(([^)]+)\)/);
      if (match) {
        const parts = match[1].split(',').map(p => p.trim());
        return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${opacity})`;
      }
    }
    
    // If hsl, use existing hslToRgb function
    if (color.startsWith('hsl(')) {
      const rgb = this.hslToRgb(color);
      if (rgb) {
        return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`;
      }
    }
    
    // If hex, use existing hexToRgba function
    if (color.startsWith('#')) {
      return this.hexToRgba(color, opacity);
    }
    
    // Fallback: return original color (might already have opacity)
    return color;
  }

  /**
   * Draw text on canvas
   * @param {string} text - Text to draw
   * @param {number} x - X coordinate
   * @param {number} y - Y coordinate
   * @param {string} color - Text color
   * @param {string} font - Font specification
   */
  drawText(text, x, y, color = '#fff', font = '12px Exo 2, sans-serif') {
    this.ctx.fillStyle = color;
    this.ctx.font = font;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(text, x, y);
  }

  /**
   * Vertical offset (px) when map objects first spawn: ease-in fall from above, then three damped bounces
   * (each bounce amplitude is half the previous). Negative values draw higher on screen.
   * @param {number|undefined} startMs - performance.now() when the object was placed
   */
  getMapSpawnLandDropYOffsetMs(startMs) {
    if (startMs == null || !Number.isFinite(startMs)) return 0;
    let elapsed = performance.now() - startMs;
    const fallMs = 240;
    const bounceDurationsMs = [170, 150, 130];
    const bounceAmpsPx = [9, 4.5, 2.25];
    const totalMs = fallMs + bounceDurationsMs[0] + bounceDurationsMs[1] + bounceDurationsMs[2];
    if (elapsed >= totalMs) return 0;

    if (elapsed < fallMs) {
      const u = elapsed / fallMs;
      return -22 * (1 - u * u);
    }
    elapsed -= fallMs;
    for (let i = 0; i < bounceDurationsMs.length; i++) {
      const w = bounceDurationsMs[i];
      if (elapsed < w) {
        const v = elapsed / w;
        return -bounceAmpsPx[i] * Math.sin(Math.PI * v);
      }
      elapsed -= w;
    }
    return 0;
  }

  /**
   * Draw floating notifications (XP popups and boss abilities)
   * @param {NotificationSystem} notificationSystem - Notification system
   */
  drawNotifications(notificationSystem) {
    const notifications = notificationSystem.getNotifications();
    if (notifications.length === 0) return;

    // One save/restore for the whole pass: per-popup save/restore made every popup re-parse
    // its font string. Each popup starts from the base transform and alpha instead.
    const ctx = this.ctx;
    ctx.save();
    const baseTransform = ctx.getTransform();
    const baseAlpha = ctx.globalAlpha;
    let textStateSet = false;
    let currentFont = '';

    for (let n = 0; n < notifications.length; n++) {
      const notif = notifications[n];
      // Skip boss ability notifications - they're handled separately in drawBossAbilityTexts
      if (notif.isBossAbility) {
        continue;
      }
      
      // Use hex coordinates (for XP notifications)
      if (notif.q === null || notif.q === undefined || notif.r === null || notif.r === undefined) {
        continue; // Skip invalid notifications
      }
      
      const { x, y } = axialToPixel(notif.q, notif.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;

      if (notif.isCombo) {
        if (!this.isHexInViewport(screenX, screenY, 320)) {
          continue;
        }
        ctx.setTransform(baseTransform);
        ctx.globalAlpha = baseAlpha;
        ctx.save();
        drawComboFloatNotification(ctx, notif, screenX, screenY, this.getMapZoom());
        ctx.restore();
        continue;
      }

      // Viewport culling — stroked/filled canvas text is expensive to rasterize and
      // late waves can have dozens of live XP popups scattered across the whole map.
      if (!this.isHexInViewport(screenX, screenY, CONFIG.PARTICLE_CULL_MARGIN)) {
        continue;
      }
      ctx.setTransform(baseTransform);
      
      // Calculate animation values
      const progress = notif.life / notif.maxLife; // 0 to 1
      const floatHeight = notif.isGroveSeal ? progress * 18 : progress * 40;
      // Seal text: hold (progress < 0.8), then fade across the last 20% of maxLife.
      const opacity = notif.isGroveSeal
        ? (progress < 0.8 ? 1 : (1 - progress) / 0.2)
        : 1 - progress;

      // Burning vault reward preview OR map pickup collect: floating sprite (same motion as XP text)
      const isSpriteFloat =
        (notif.isBurningVaultSpawnPreview || notif.isMapCollectSpriteFloat) && notif.spriteFilename;
      if (isSpriteFloat) {
        const isArtifacts = notif.spriteCategory === 'artifacts';
        const isPowerUp = notif.spriteCategory === 'power_ups';
        const isTowers = notif.spriteCategory === 'towers';
        const baseUrl = isArtifacts
          ? 'assets/images/artifacts/'
          : isPowerUp
            ? 'assets/images/power_ups/'
            : isTowers
              ? 'assets/images/towers/'
              : 'assets/images/items/';
        const cacheKey = isArtifacts
          ? `artifact-float:${notif.spriteFilename}`
          : isTowers
            ? `tower-float:${notif.spriteFilename}`
            : notif.spriteFilename;

        let img;
        if (isArtifacts) {
          img = this._getCachedImage(
            this.itemSprites,
            cacheKey,
            `${baseUrl}${notif.spriteFilename}`,
          );
        } else if (isPowerUp) {
          img = this._getCachedImage(
            this.powerUpSprites,
            notif.spriteFilename,
            `${baseUrl}${notif.spriteFilename}`,
          );
        } else if (isTowers) {
          img = this._getCachedImage(
            this.itemSprites,
            cacheKey,
            `${baseUrl}${notif.spriteFilename}`,
          );
        } else {
          img = this.getItemSprite(notif.spriteFilename);
        }

        this.ctx.save();
        this.ctx.globalAlpha = opacity;
        this.ctx.translate(screenX, screenY - floatHeight);

        const spriteSize = isWaterTankSpriteFilename(notif.spriteFilename)
          ? getWaterTankMapSpriteSize()
          : isArtifactSpriteFilename(notif.spriteFilename) || isArtifacts
            ? getArtifactMapSpriteSize()
            : notif.spriteFilename === (CONFIG.BURNING_VAULT?.sprite || 'burning_vault.png')
              ? getBurningContainerMapSpriteSize('vault')
              : notif.spriteFilename === (CONFIG.BURNING_CHEST?.sprite || 'burning_chest.png')
                ? getBurningContainerMapSpriteSize('chest')
                : notif.spriteFilename === (CONFIG.BURNING_CRATE?.sprite || 'burning_crate.png')
                  ? getBurningContainerMapSpriteSize('crate')
                  : getMapCollectibleSpriteBaseSize();
        const spriteWidth = spriteSize;
        let spriteHeight =
          img.complete && img.naturalWidth > 0
            ? (img.naturalHeight / img.naturalWidth) * spriteWidth
            : spriteWidth * 0.9;

        if (img.complete && img.naturalWidth > 0) {
          this.ctx.imageSmoothingEnabled = true;
          this.ctx.imageSmoothingQuality = 'high';
          this.ctx.drawImage(img, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
          this.ctx.imageSmoothingEnabled = false;
          this.ctx.imageSmoothingQuality = 'low';
        }

        if (notif.valueText) {
          const ty = spriteHeight / 2 + 8;
          this.ctx.font = '400 20px "Luckiest Guy", Impact, sans-serif';
          this.ctx.textAlign = 'center';
          this.ctx.textBaseline = 'top';
          this.ctx.lineJoin = 'round';
          this.ctx.miterLimit = 2;
          this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
          this.ctx.lineWidth = 2.5;
          this.ctx.fillStyle = notif.valueColor || '#ffffff';
          this.ctx.strokeText(notif.valueText, 0, ty);
          this.ctx.fillText(notif.valueText, 0, ty);
        }

        this.ctx.restore();
        continue;
      }
      
      ctx.globalAlpha = opacity;
      ctx.translate(screenX, screenY - floatHeight);
      
      const isSeal = notif.isGroveSeal === true;
      if (!textStateSet) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        textStateSet = true;
      }
      const font = isSeal
        ? '400 42px "Luckiest Guy", Impact, sans-serif'
        : '400 26px "Luckiest Guy", Impact, sans-serif';
      if (font !== currentFont) {
        ctx.font = font;
        currentFont = font;
      }
      if (isSeal) {
        const pop = progress < 0.1 ? 0.62 + (progress / 0.1) * 0.5 : 1 + Math.sin(progress * Math.PI) * 0.04;
        ctx.scale(pop, pop);
      }
      ctx.fillStyle = notif.color;
      ctx.lineWidth = isSeal ? 7 : 3;
      const lines = notif.lines?.length ? notif.lines : [notif.text];
      const lineH = isSeal ? 46 : 32;
      const top = -((lines.length - 1) * lineH) / 2;
      for (let i = 0; i < lines.length; i++) {
        const ly = top + i * lineH;
        ctx.strokeText(lines[i], 0, ly);
        ctx.fillText(lines[i], 0, ly);
      }
    }
    ctx.restore();
  }

  /**
   * Draw rotation arrows and clickable hexes around a tower
   * @param {number} q - Hex q coordinate
   * @param {number} r - Hex r coordinate  
   * @param {number} currentDirection - Current tower direction
   * @param {string} towerType - Type of tower
   */
  drawRotationArrows(q, r, currentDirection, towerType) {
      // Don't draw rotation arrows for AOE / non-directional towers (pulsing, rain, sentinel)
      if (towerType === CONFIG.TOWER_TYPE_PULSING || towerType === CONFIG.TOWER_TYPE_RAIN || towerType === CONFIG.TOWER_TYPE_SENTINEL || towerType === CONFIG.TOWER_TYPE_PERIMETER) {
      return;
    }
    // All towers use 6 directions for rotation
    const numDirections = 6;
    const getAngleFunc = getDirectionAngle;
    
    // Calculate tower screen coordinates first
    const towerWorldPos = axialToPixel(q, r);
    const towerScreenX = towerWorldPos.x + this.offsetX;
    const towerScreenY = towerWorldPos.y + this.offsetY;
    
    // Generate neighbors based on tower type
    const neighbors = [];
    for (let dir = 0; dir < numDirections; dir++) {
      const angle = getAngleFunc(dir);
      const arrowDist = CONFIG.HEX_RADIUS * 1.5;
      const arrowX = towerScreenX + Math.cos(angle) * arrowDist;
      const arrowY = towerScreenY + Math.sin(angle) * arrowDist;
      
      // Convert back to hex coordinates for the neighbor
      const neighborPos = pixelToAxial(arrowX - this.offsetX, arrowY - this.offsetY);
      neighbors.push({ q: neighborPos.q, r: neighborPos.r, dir });
    }
    
    // Draw each surrounding hex with pulsing effect
    neighbors.forEach(({ q: neighborQ, r: neighborR, dir }) => {
      const worldPos = axialToPixel(neighborQ, neighborR);
      const screenX = worldPos.x + this.offsetX;
      const screenY = worldPos.y + this.offsetY;
      
      // Pulsing effect
      const time = Date.now() * 0.003; // Slow pulse
      const pulse = 0.5 + 0.3 * Math.sin(time);
      
      this.ctx.save();
      
      // Hex shades match arrow colors: light blue = facing, white = other directions
      if (dir === currentDirection) {
        this.ctx.globalAlpha = pulse * 0.75;
        this.ctx.fillStyle = 'rgba(150, 220, 255, 1)';
        this.ctx.strokeStyle = 'rgba(100, 190, 235, 1)';
        this.ctx.lineWidth = 3;
      } else {
        this.ctx.globalAlpha = pulse * 0.55;
        this.ctx.fillStyle = 'rgba(255, 255, 255, 1)';
        this.ctx.strokeStyle = 'rgba(210, 210, 210, 1)';
        this.ctx.lineWidth = 2;
      }
      
      // Draw the hex
      const vertices = getHexVertices(screenX, screenY);
      this.ctx.beginPath();
      this.ctx.moveTo(vertices[0].x, vertices[0].y);
      for (let i = 1; i < vertices.length; i++) {
        this.ctx.lineTo(vertices[i].x, vertices[i].y);
      }
      this.ctx.closePath();
      
      this.ctx.fill();
      this.ctx.stroke();
      
      this.ctx.restore();
    });
    
    // Draw white arrows on top of the hexes
    // (towerScreenX and towerScreenY already calculated above)
    
    // Draw arrows in all 6 directions
    for (let dir = 0; dir < 6; dir++) {
      const angle = getDirectionAngle(dir);
      const arrowDist = CONFIG.HEX_RADIUS * 1.5;
      
      const arrowX = towerScreenX + Math.cos(angle) * arrowDist;
      const arrowY = towerScreenY + Math.sin(angle) * arrowDist;
      
      this.ctx.save();
      this.ctx.translate(arrowX, arrowY);
      this.ctx.rotate(angle);
      
      // Check hover state for smooth transitions
      const arrowKey = `${q},${r},${dir}`;
      const isHovered = this.arrowHoverState.get(arrowKey) || false;
      const isCurrent = dir === currentDirection;
      
      // Base sizes
      const baseSize = isCurrent ? 24 : 12;
      const hoverSize = 24; // Target size when hovered
      
      // Smoothly interpolate size based on hover state (faster speed for arrows)
      const sizeKey = `arrowSize_${arrowKey}`;
      const targetSize = (isHovered && !isCurrent) ? hoverSize : baseSize;
      const deltaTime = this.deltaTime || 0.016;
      // Use 3.5x animation speed for arrows (faster transitions, ~150ms faster)
      const arrowAnimationSpeed = this.animationSpeed * 3.5;
      
      // Get current size value
      let currentSize = this.animatedValues.get(sizeKey);
      if (currentSize === undefined) {
        currentSize = baseSize;
        this.animatedValues.set(sizeKey, baseSize);
      }
      
      // Interpolate size with 2x speed
      const sizeDiff = targetSize - currentSize;
      let arrowSize;
      if (Math.abs(sizeDiff) < 0.001) {
        this.animatedValues.set(sizeKey, targetSize);
        arrowSize = targetSize;
      } else {
        const newSize = currentSize + (sizeDiff * arrowAnimationSpeed * deltaTime);
        this.animatedValues.set(sizeKey, newSize);
        arrowSize = newSize;
      }
      
      // Base colors
      const baseColor = isCurrent ? 'rgba(150, 220, 255, 1.0)' : 'rgba(255, 255, 255, 1.0)';
      const hoverColor = 'rgba(150, 220, 255, 1.0)'; // Blue color when hovered
      
      // Smoothly interpolate color based on hover state (2x speed for arrows)
      const colorKey = `arrowColor_${arrowKey}`;
      const targetColor = (isHovered && !isCurrent) ? hoverColor : baseColor;
      const currentColorValue = this.animatedValues.get(colorKey);
      
      // Interpolate color with 2x speed
      let fillColor;
      if (currentColorValue === undefined) {
        fillColor = baseColor;
        this.animatedValues.set(colorKey, baseColor);
      } else {
        // Check if we've reached the target (compare strings)
        if (currentColorValue === targetColor) {
          fillColor = targetColor;
        } else {
          // Calculate interpolation factor with 2x animation speed
          const t = Math.min(1.0, arrowAnimationSpeed * deltaTime);
          fillColor = this.interpolateRGBA(currentColorValue, targetColor, t);
          this.animatedValues.set(colorKey, fillColor);
        }
      }
      
      this.ctx.beginPath();
      this.ctx.moveTo(arrowSize, 0);
      this.ctx.lineTo(-arrowSize * 0.5, arrowSize * 0.75);
      this.ctx.lineTo(-arrowSize * 0.3, 0);
      this.ctx.lineTo(-arrowSize * 0.5, -arrowSize * 0.75);
      this.ctx.closePath();
      
      // Enhanced glow/shadow using overlay panel background color (reduced visibility by another 20%)
      this.ctx.lineJoin = 'round';
      this.ctx.lineCap = 'round';
      
      // Overlay panel background color: rgba(13, 18, 26, 0.8) - using for glow (reduced by another 20%)
      const glowColor = 'rgba(13, 18, 26, 0.504)'; // 0.63 * 0.8 = 0.504 (20% less visible)
      const glowColorMid = 'rgba(13, 18, 26, 0.612)'; // 0.765 * 0.8 = 0.612
      const glowColorInner = 'rgba(13, 18, 26, 0.684)'; // 0.855 * 0.8 = 0.684
      const glowColorSolid = 'rgba(13, 18, 26, 0.72)'; // 0.9 * 0.8 = 0.72
      
      // Outermost glow layer (thickest, extends far out) - 50% reduced border size
      this.ctx.strokeStyle = glowColor;
      this.ctx.lineWidth = 2; // Reduced by 50% from 4
      this.ctx.stroke();
      
      // Outer glow layer - 50% reduced border size
      this.ctx.strokeStyle = glowColorMid;
      this.ctx.lineWidth = 1.5; // Reduced by 50% from 3
      this.ctx.stroke();
      
      // Middle glow layer - 50% reduced border size
      this.ctx.strokeStyle = glowColorInner;
      this.ctx.lineWidth = 1; // Reduced by 50% from 2
      this.ctx.stroke();
      
      // Inner solid border - 50% reduced border size
      this.ctx.strokeStyle = glowColorSolid;
      this.ctx.lineWidth = 0.75; // Reduced by 50% from 1.5
      this.ctx.stroke();
      
      // Add shadow effect for depth and visibility - 50% reduced, using overlay color
      this.ctx.shadowColor = 'rgba(13, 18, 26, 0.9)';
      this.ctx.shadowBlur = 6;
      this.ctx.shadowOffsetX = 1.5;
      this.ctx.shadowOffsetY = 1.5;
      
      // Use interpolated color
      this.ctx.fillStyle = fillColor;
      
      this.ctx.fill();
      
      // Reset shadow
      this.ctx.shadowColor = 'transparent';
      this.ctx.shadowBlur = 0;
      this.ctx.shadowOffsetX = 0;
      this.ctx.shadowOffsetY = 0;
      
      // Draw final inner outline for crisp definition
      this.ctx.strokeStyle = '#000000';
      this.ctx.lineWidth = 1.5;
      this.ctx.stroke();
      
      this.ctx.restore();
    }
  }

  /**
   * Hover preview of a water bucket/tank/vat blast. Shown in pause and during active waves.
   * @param {import('../systems/waterTankSystem.js').WaterTankSystem} waterTankSystem
   */
  drawHoveredWaterTankExplosionOverlay(waterTankSystem) {
    if (!waterTankSystem?.getWaterTankAt) return;
    const hovered = this.gameState?.inputHandler?.hoveredHex;
    if (!hovered) return;

    const tank = waterTankSystem.getWaterTankAt(hovered.q, hovered.r);
    if (!tank) return;

    const typeConfig = getWaterTankTypeConfig(tank.typeId);
    const explosionHexes = getWaterTankExplosionHexes(tank.q, tank.r, typeConfig.explosionRings);
    const grid = this.gameState?.gridSystem;
    const validHexes = grid
      ? explosionHexes.filter((hex) => grid.getHex(hex.q, hex.r))
      : explosionHexes;
    this._drawAoeHexOverlayFill(validHexes, CONFIG.AOE_HEX_OVERLAY_WATER_TANK);
    // The thrown sprite is drawn in the throw pass; don't stamp a second copy on the hex.
    if (!this._pickupThrowPose(tank)) {
      this._drawWaterTank(tank, { skipViewportCull: true });
    }
  }

  /**
   * Burning-vault throw for water and temp power-ups. Null once the arc (and landing hop) has finished.
   * World-pixel coordinates, before the camera offset.
   * @param {{ q: number, r: number, vaultThrow?: object }} item
   * @returns {{ x: number, y: number, scale: number, rotation: number, alpha: number, airborne: boolean, ghosts: Array<{ x: number, y: number, scale: number, rotation: number, alpha: number }> }|null}
   */
  _vaultThrowPose(item) {
    const flight = item?.vaultThrow;
    if (!flight || !Number.isFinite(flight.startMs)) return null;
    const delay = Math.max(0, Number(flight.delayMs) || 0);
    const dur = Math.max(160, Number(flight.durationMs) || 420);
    const elapsed = performance.now() - flight.startMs;
    const from = axialToPixel(flight.fromQ, flight.fromR);
    const to = axialToPixel(item.q, item.r);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const inPlace = dist < 8;
    const settleMs = inPlace ? 0 : 200;
    if (elapsed >= delay + dur + settleMs) return null;

    if (elapsed < delay) {
      const u = delay > 0 ? elapsed / delay : 1;
      return {
        x: from.x,
        y: from.y,
        scale: 0.28 + 0.3 * u,
        rotation: 0,
        alpha: 0.5 + 0.5 * u,
        airborne: true,
        ghosts: [],
      };
    }

    const flightT = elapsed - delay;
    if (inPlace) {
      const u = Math.min(1, flightT / dur);
      const scale = u < 0.4 ? 0.25 + (u / 0.4) * 0.98 : 1.23 - ((u - 0.4) / 0.6) * 0.23;
      return {
        x: to.x,
        y: to.y - Math.sin(Math.PI * u) * 8,
        scale,
        rotation: 0,
        alpha: 1,
        airborne: u < 0.92,
        ghosts: [],
      };
    }

    if (flightT < dur) {
      const u = flightT / dur;
      const spin = Number(flight.spin) || 1;
      const point = vaultThrowPoint(u, from.x, from.y, dx, dy, dist, spin);
      const ghosts = [];
      for (let g = 2; g >= 1; g--) {
        const gu = u - g * 0.09;
        if (gu <= 0.02) continue;
        const ghost = vaultThrowPoint(gu, from.x, from.y, dx, dy, dist, spin);
        ghosts.push({ ...ghost, alpha: g === 2 ? 0.14 : 0.28 });
      }
      return { ...point, alpha: 1, airborne: true, ghosts };
    }

    const v = Math.min(1, (flightT - dur) / settleMs);
    return {
      x: to.x,
      y: to.y - Math.sin(Math.PI * v) * 6 * (1 - v),
      scale: 1,
      rotation: 0,
      alpha: 1,
      airborne: false,
      ghosts: [],
    };
  }

  /**
   * Hero ability toss. World pixels, before the camera offset.
   * Airborne during the arc (drawn in screen space over the portrait). The landing hops stay on the hex.
   * @param {{ q: number, r: number, heroThrow?: object }} item
   */
  _heroThrowPose(item) {
    const flight = item?.heroThrow;
    if (!flight || !Number.isFinite(flight.startMs) || !Number.isFinite(flight.fromX) || !Number.isFinite(flight.fromY)) {
      return null;
    }
    const delay = Math.max(0, Number(flight.delayMs) || 0);
    const dur = Math.max(520, Number(flight.durationMs) || 900);
    const bounceDurations = flight.bounceDurationsMs || [200, 160, 120];
    const bounceAmps = flight.bounceAmpsPx || [28, 13, 5];
    const bounceMs = bounceDurations.reduce((sum, ms) => sum + ms, 0);
    const elapsedRaw = performance.now() - flight.startMs;
    if (elapsedRaw >= delay + dur + bounceMs) return null;

    const to = axialToPixel(item.q, item.r);
    const fromX = flight.fromX;
    const fromY = flight.fromY;
    if (elapsedRaw < delay) {
      return {
        x: fromX,
        y: fromY,
        scale: 1.65,
        rotation: 0,
        alpha: 0,
        airborne: true,
        heroToss: true,
        flightU: 0,
        ghosts: [],
      };
    }
    const elapsed = elapsedRaw - delay;
    const dx = to.x - fromX;
    const dy = to.y - fromY;
    const dist = Math.hypot(dx, dy);
    const spin = Number(flight.spin) || 1;
    let arcH = Math.max(90, Math.min(220, 80 + dist * 0.22));
    const midScreen = this.worldToScreen(fromX + dx * 0.55, fromY + dy * 0.55);
    const peakScreen = this.worldToScreen(fromX + dx * 0.55, fromY + dy * 0.55 - arcH);
    if (peakScreen.y < 56) {
      arcH = Math.max(40, Math.min(arcH, midScreen.y - 56));
    }
    const arcAt = (u) => Math.sin(Math.PI * Math.pow(Math.max(0, u), 0.72)) * arcH;
    const scaleAt = (u) => 1.65 - 0.65 * u;

    if (elapsed < dur) {
      const u = elapsed / dur;
      const eased = 1 - Math.pow(1 - u, 1.55);
      const point = {
        x: fromX + dx * eased,
        y: fromY + dy * eased - arcAt(u),
        scale: scaleAt(u),
        rotation: spin * u * Math.PI * 2.4,
      };
      const ghosts = [];
      for (let g = 2; g >= 1; g--) {
        const gu = u - g * 0.07;
        if (gu <= 0.02) continue;
        const ge = 1 - Math.pow(1 - gu, 1.55);
        ghosts.push({
          x: fromX + dx * ge,
          y: fromY + dy * ge - arcAt(gu),
          scale: scaleAt(gu),
          rotation: spin * gu * Math.PI * 2.4,
          alpha: g === 2 ? 0.14 : 0.28,
        });
      }
      return {
        ...point,
        alpha: 1,
        airborne: true,
        heroToss: true,
        flightU: u,
        ghosts,
      };
    }

    let bounceElapsed = elapsed - dur;
    let amp = bounceAmps[bounceAmps.length - 1] || 5;
    let bounceT = 1;
    for (let i = 0; i < bounceDurations.length; i++) {
      const w = bounceDurations[i];
      if (bounceElapsed < w) {
        bounceT = bounceElapsed / w;
        amp = bounceAmps[i] ?? amp;
        break;
      }
      bounceElapsed -= w;
    }
    const hop = Math.sin(Math.PI * bounceT);
    const impact = 1 - bounceT;
    return {
      x: to.x,
      y: to.y - hop * amp,
      scale: 1,
      scaleX: 1 + 0.28 * impact,
      scaleY: 1 - 0.22 * impact,
      rotation: spin * 0.35 * hop * impact,
      alpha: 1,
      airborne: false,
      heroToss: true,
      ghosts: [],
    };
  }

  /** Vault arc, or a hero toss (including its landing hops). */
  _pickupThrowPose(item) {
    return this._heroThrowPose(item) || this._vaultThrowPose(item);
  }

  /**
   * Draw a single water tank sprite (health bars are a later overlay pass).
   * @param {object} tank
   * @param {{ skipViewportCull?: boolean, pose?: object|null }} [options]
   */
  _drawWaterTank(tank, options = {}) {
    if (!tank) return;
    const pose = options.pose !== undefined ? options.pose : this._vaultThrowPose(tank);
    const dest = axialToPixel(tank.q, tank.r);
    const worldX = pose ? pose.x : dest.x;
    const worldY = pose ? pose.y : dest.y;
    const screenX = worldX + this.offsetX;
    const screenY = worldY + this.offsetY;

    if (!options.skipViewportCull && !this.isHexInViewport(screenX, screenY, pose?.airborne ? CONFIG.HEX_RADIUS * 3 : 0)) {
      return;
    }

    const tankHex = this.gameState?.gridSystem?.getHex(tank.q, tank.r);
    const isBeingHitByWater = tankHex && tankHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals();

    if (!pose?.airborne) {
      const destScreenX = dest.x + this.offsetX;
      const destScreenY = dest.y + this.offsetY;
      this._strokeMapHexBorder(destScreenX, destScreenY, tankHex, 1);
    }

    const waterTankSprite = this.getItemSprite(getWaterTankTypeConfig(tank.typeId).sprite);
    if (!(waterTankSprite.complete && waterTankSprite.naturalWidth > 0)) return;

    const spriteWidth = getWaterTankMapSpriteSize();
    const spriteHeight = (waterTankSprite.naturalHeight / waterTankSprite.naturalWidth) * spriteWidth;
    const landY = pose ? 0 : this.getMapSpawnLandDropYOffsetMs(tank.mysteryLandDropAtMs);

    if (pose?.ghosts?.length) {
      for (let i = 0; i < pose.ghosts.length; i++) {
        this._drawWaterTankSprite(
          waterTankSprite,
          pose.ghosts[i].x + this.offsetX,
          pose.ghosts[i].y + this.offsetY,
          spriteWidth,
          spriteHeight,
          pose.ghosts[i]
        );
      }
    }

    let alpha = pose?.alpha ?? 1;
    if (isBeingHitByWater && !pose?.airborne) {
      const flashTime = (performance.now() / 1000) * 3.0;
      const flashValue = (Math.sin(flashTime) + 1) / 2;
      alpha *= 0.5 + flashValue * 0.5;
    }

    this._drawWaterTankSprite(
      waterTankSprite,
      screenX,
      screenY + landY,
      spriteWidth,
      spriteHeight,
      {
        scale: pose?.scale ?? 1,
        scaleX: pose?.scaleX,
        scaleY: pose?.scaleY,
        rotation: pose?.rotation ?? 0,
        alpha,
      }
    );
  }

  /**
   * @param {CanvasImageSource} sprite
   * @param {number} screenX
   * @param {number} screenY
   * @param {number} spriteWidth
   * @param {number} spriteHeight
   * @param {{ scale?: number, rotation?: number, alpha?: number }} pose
   */
  _drawWaterTankSprite(sprite, screenX, screenY, spriteWidth, spriteHeight, pose) {
    this.ctx.save();
    this.ctx.translate(screenX, screenY);
    if (pose.rotation) this.ctx.rotate(pose.rotation);
    const scaleX = pose.scaleX ?? pose.scale ?? 1;
    const scaleY = pose.scaleY ?? pose.scale ?? 1;
    if (scaleX !== 1 || scaleY !== 1) this.ctx.scale(scaleX, scaleY);
    this.ctx.globalAlpha = pose.alpha ?? 1;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(sprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
    this.ctx.restore();
  }

  /**
   * Draw water tanks that are sitting on their hex. In-flight vault throws are a later pass.
   * @param {WaterTankSystem} waterTankSystem - The water tank system
   */
  drawWaterTanks(waterTankSystem) {
    waterTankSystem.getAllWaterTanks().forEach((tank) => {
      if (this._pickupThrowPose(tank)) return;
      this._drawWaterTank(tank);
    });
  }

  /**
   * Water tossed out of a burning vault, drawn above map sprites so the arc reads.
   * @param {WaterTankSystem} waterTankSystem
   */
  drawVaultThrownWaterTanks(waterTankSystem) {
    if (!waterTankSystem?.getAllWaterTanks) return;
    waterTankSystem.getAllWaterTanks().forEach((tank) => {
      const pose = this._pickupThrowPose(tank);
      if (!pose || (pose.heroToss && pose.airborne)) return;
      this._drawWaterTank(tank, { pose });
    });
  }

  /**
   * Dig sites and burning vaults: red flashing hex outline when the hex is burning, else tower-color flash when sprayed.
   * Path hexes keep the silhouette unless a status flash is active. Occupied burns use the late draining pass.
   * @returns {{ isBurning: boolean, isSprayed: boolean }}
   */
  _drawHexBorderDigSiteStyle(screenX, screenY, hex) {
    const isBurning = !!(hex && hex.isBurning);
    const isSprayed = !!(hex && hex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals());
    this._strokeMapHexBorder(screenX, screenY, hex, 1);
    return { isBurning, isSprayed };
  }

  /**
   * Same sprite alpha pulse as dig sites when burning or under water spray (pairs with {@link _drawHexBorderDigSiteStyle}).
   */
  _setCtxGlobalAlphaDigSiteStyleItemPulse(ctx, isBurning, isSprayed) {
    if (isBurning || isSprayed) {
      const flashTime = (performance.now() / 1000) * 3.0; // 3 flashes per second
      const flashValue = (Math.sin(flashTime) + 1) / 2;
      ctx.globalAlpha = 0.5 + flashValue * 0.5;
    }
  }

  _resetCtxGlobalAlphaAfterDigSiteStyleItemPulse(ctx, isBurning, isSprayed) {
    if (isBurning || isSprayed) {
      ctx.globalAlpha = 1.0;
    }
  }

  /**
   * Draw all dig sites
   * @param {DigSiteSystem} digSiteSystem - The dig site system
   */
  drawDigSites(digSiteSystem) {
    const digSites = digSiteSystem.getAllDigSites();
    
    digSites.forEach(site => {
      const { x, y } = axialToPixel(site.q, site.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      
      // Viewport culling: skip sites outside viewport
      if (!this.isHexInViewport(screenX, screenY)) {
        return;
      }

      const entranceAge = this._getMapItemEntranceAge(site.id);
      if (entranceAge !== null && entranceAge < PATH_INTRO.spawnerRiftSec) return;
      
      const siteHex = this.gameState?.gridSystem?.getHex(site.q, site.r);
      const { isBurning: isSiteOnFire, isSprayed: isBeingHitByWater } = this._drawHexBorderDigSiteStyle(
        screenX,
        screenY,
        siteHex
      );
      
      // Get sprite filename from config
      const siteConfig = CONFIG.DIG_SITE_TYPES[site.type];
      if (!siteConfig) return;
      
      const digSiteSprite = this.getItemSprite(siteConfig.sprite);
      
      // Draw dig site graphic if loaded
      if (digSiteSprite.complete && digSiteSprite.naturalWidth > 0) {
        const popping = entranceAge !== null &&
          this._pushMapEntrancePop(screenX, screenY, entranceAge, MAP_ITEM_ENTRANCE_STYLE.dig);
        this.ctx.save();
        const digLandY = entranceAge !== null ? 0 : this.getMapSpawnLandDropYOffsetMs(site.mysteryLandDropAtMs);
        this.ctx.translate(screenX, screenY + digLandY);
        
        this._setCtxGlobalAlphaDigSiteStyleItemPulse(this.ctx, isSiteOnFire, isBeingHitByWater);
        
        // Size the sprite to match town center hex (same size as great tree)
        const spriteSize = CONFIG.HEX_RADIUS * 1.5 * 1.1 * 1.05;
        const spriteWidth = spriteSize;
        const spriteHeight = (digSiteSprite.naturalHeight / digSiteSprite.naturalWidth) * spriteWidth;
        
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(
          digSiteSprite,
          -spriteWidth / 2,
          -spriteHeight / 2,
          spriteWidth,
          spriteHeight
        );
        this.ctx.imageSmoothingEnabled = false; // Restore default for other sprites
        this.ctx.imageSmoothingQuality = 'low';
        
        this._resetCtxGlobalAlphaAfterDigSiteStyleItemPulse(this.ctx, isSiteOnFire, isBeingHitByWater);
        
        this.ctx.restore();
        if (popping) this.ctx.restore();
      }

      if (entranceAge === null && !isSiteOnFire) {
        drawDigSiteDust(
          this.ctx,
          screenX,
          screenY,
          CONFIG.HEX_RADIUS,
          performance.now() * 0.001,
          this._mapPolishMotion(),
          site.id
        );
      }

      // Health bar drawn in drawAllWorldHealthBarsAfterParticles()
    });
  }

  /**
   * Cached radial sprites for the Sixagon portal. Built once.
   */
  _ensureSixagonPortalSprites() {
    if (this._sixagonSparkSprite) return;
    const make = (size, stops) => {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const g = c.getContext('2d');
      const mid = size / 2;
      const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
      for (let i = 0; i < stops.length; i++) grad.addColorStop(stops[i][0], stops[i][1]);
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return c;
    };
    this._sixagonSparkSprite = make(32, [
      [0, 'rgba(255,255,196,1)'],
      [0.22, 'rgba(230,255,120,0.95)'],
      [0.5, 'rgba(170,255,64,0.55)'],
      [1, 'rgba(110,210,40,0)'],
    ]);
    this._sixagonMistSprite = make(64, [
      [0, 'rgba(255,255,190,0.9)'],
      [0.22, 'rgba(210,255,100,0.72)'],
      [0.55, 'rgba(140,230,50,0.32)'],
      [1, 'rgba(80,180,30,0)'],
    ]);
    this._sixagonGlowSprite = make(128, [
      [0, 'rgba(220,255,140,0.16)'],
      [0.35, 'rgba(160,255,70,0.28)'],
      [0.58, 'rgba(255,248,160,0.7)'],
      [0.76, 'rgba(130,220,48,0.28)'],
      [1, 'rgba(70,170,28,0)'],
    ]);
  }

  /**
   * Clockwise water ring behind the sigil. Angles increase clockwise on canvas.
   * @param {number} now seconds
   * @param {number} hexR
   * @param {number} alpha
   * @param {number} phase
   */
  _drawSixagonPortal(now, hexR, alpha, phase) {
    const ctx = this.ctx;
    // Same particles and arcs, drawn 20% tighter so they stay closer to the sigil.
    hexR *= 0.8;
    const pulse = 0.9 + 0.1 * Math.sin(now * 2.2 + phase);

    // Mist stays in normal blending so the blue reads on bright grass.
    ctx.save();
    const glowSize = hexR * 2.85 * pulse;
    ctx.globalAlpha = alpha * 0.9;
    ctx.drawImage(this._sixagonGlowSprite, -glowSize / 2, -glowSize / 2, glowSize, glowSize);

    const mistN = 6;
    for (let i = 0; i < mistN; i++) {
      const ang = now * 2.35 + phase + i * ((Math.PI * 2) / mistN);
      const rad = hexR * (1.06 + 0.04 * Math.sin(now * 1.7 + i));
      const size = hexR * (0.78 + 0.08 * Math.sin(now * 2.2 + i * 1.4));
      ctx.globalAlpha = alpha * (0.62 + 0.18 * Math.sin(now * 2.6 + i));
      ctx.drawImage(
        this._sixagonMistSprite,
        Math.cos(ang) * rad - size / 2,
        Math.sin(ang) * rad - size / 2,
        size,
        size
      );
    }
    this._drawSixagonOutwardMist(now, hexR, alpha, phase);
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const spin = now * 3.6 + phase;
    ctx.globalAlpha = alpha * 0.95;
    ctx.strokeStyle = 'rgba(186, 255, 72, 0.95)';
    ctx.lineWidth = Math.max(3, hexR * 0.085);
    ctx.beginPath();
    ctx.arc(0, 0, hexR * 1.14, spin, spin + 2.15);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 252, 186, 0.92)';
    ctx.lineWidth = Math.max(1.5, hexR * 0.035);
    ctx.beginPath();
    ctx.arc(0, 0, hexR * 1.14, spin + 0.12, spin + 1.15);
    ctx.stroke();

    const spinInner = now * 5.4 + phase + 1.7;
    ctx.strokeStyle = 'rgba(230, 255, 120, 0.88)';
    ctx.lineWidth = Math.max(2, hexR * 0.05);
    ctx.beginPath();
    ctx.arc(0, 0, hexR * 0.96, spinInner, spinInner + 1.35);
    ctx.stroke();

    const dropN = 10;
    for (let i = 0; i < dropN; i++) {
      const ang = now * 4.6 + phase + i * ((Math.PI * 2) / dropN);
      const rad = hexR * (i % 2 === 0 ? 1.18 : 1.02);
      const size = hexR * (i % 3 === 0 ? 0.24 : 0.15);
      ctx.globalAlpha = alpha * 0.92;
      ctx.drawImage(
        this._sixagonSparkSprite,
        Math.cos(ang) * rad - size / 2,
        Math.sin(ang) * rad - size / 2,
        size,
        size
      );
    }
    this._drawSixagonOutwardDrops(now, hexR, alpha, phase);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /**
   * Mist puffs that leave the ring and fade as they travel outward. Time-based, no allocations.
   * @param {number} now
   * @param {number} hexR
   * @param {number} alpha
   * @param {number} phase
   */
  _drawSixagonOutwardMist(now, hexR, alpha, phase) {
    const ctx = this.ctx;
    const n = 6;
    for (let i = 0; i < n; i++) {
      const period = 0.95 + (i % 3) * 0.28;
      const t = ((now * 0.9 + phase * 0.2 + i * (period / n)) % period) / period;
      const ang = phase * 0.35 + i * ((Math.PI * 2) / n) + t * (i % 2 === 0 ? 0.35 : 1.05);
      const rad = hexR * (0.42 + t * 1.85);
      const size = hexR * (0.48 + t * 0.62);
      const fade = Math.sin(t * Math.PI);
      ctx.globalAlpha = alpha * fade * 0.82;
      ctx.drawImage(
        this._sixagonMistSprite,
        Math.cos(ang) * rad - size / 2,
        Math.sin(ang) * rad - size / 2,
        size,
        size
      );
    }
  }

  /**
   * Fast droplets that spray out from behind the sigil and shrink as they go.
   * @param {number} now
   * @param {number} hexR
   * @param {number} alpha
   * @param {number} phase
   */
  _drawSixagonOutwardDrops(now, hexR, alpha, phase) {
    const ctx = this.ctx;
    const n = 6;
    for (let i = 0; i < n; i++) {
      const period = 0.48 + (i % 3) * 0.16;
      const t = ((now * 1.35 + phase + i * 0.37) % period) / period;
      const ang = phase + i * ((Math.PI * 2) / n) + t * 0.5;
      const rad = hexR * (0.38 + t * 1.95);
      const size = hexR * (0.14 + (1 - t) * 0.24);
      ctx.globalAlpha = alpha * Math.sin((1 - t) * Math.PI * 0.5) * 0.95;
      ctx.drawImage(
        this._sixagonSparkSprite,
        Math.cos(ang) * rad - size / 2,
        Math.sin(ang) * rad - size / 2,
        size,
        size
      );
    }
  }

  /**
   * A few bright drops lapping the sigil's border, drawn in front of the sprite.
   * @param {number} now
   * @param {number} hexR
   * @param {number} alpha
   * @param {number} phase
   */
  _drawSixagonPortalRim(now, hexR, alpha, phase) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const n = 8;
    for (let i = 0; i < n; i++) {
      const ang = now * 6.8 + phase + i * ((Math.PI * 2) / n);
      const rad = hexR * 0.8;
      const size = hexR * (i % 2 === 0 ? 0.2 : 0.12);
      ctx.globalAlpha = alpha * 0.9;
      ctx.drawImage(
        this._sixagonSparkSprite,
        Math.cos(ang) * rad - size / 2,
        Math.sin(ang) * rad - size / 2,
        size,
        size
      );
    }
    const bead = now * 7.4 + phase;
    const beadRad = hexR * 0.86;
    const beadSize = hexR * 0.28;
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      this._sixagonSparkSprite,
      Math.cos(bead) * beadRad - beadSize / 2,
      Math.sin(bead) * beadRad - beadSize / 2,
      beadSize,
      beadSize
    );
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /**
   * Quick scale pop on the hex when a Sixagon is confirmed (pairs with sixagon_placed SFX).
   * @param {number} q
   * @param {number} r
   */
  triggerSixagonPlacePulse(q, r) {
    const key = `${q},${r}`;
    const now = performance.now();
    this.sixagonPlacePulses.set(key, now);
    this.hexFlashes.set(key, {
      startTime: now,
      duration: Math.max(280, Math.round(Number(CONFIG.SIXAGON_PLACE_PULSE_DURATION_MS) || 640) * 0.82),
      color: 'sixagon-place',
      opacityScale: 1,
    });
  }

  /**
   * @param {number} startTimeMs
   * @param {number} nowMs
   * @returns {{ scaleX: number, scaleY: number }|null}
   */
  _sixagonPlacePulseScale(startTimeMs, nowMs) {
    const duration = Math.max(200, Math.round(Number(CONFIG.SIXAGON_PLACE_PULSE_DURATION_MS) || 640));
    const peak = Math.max(1.12, Number(CONFIG.SIXAGON_PLACE_PULSE_PEAK_SCALE) || 1.46);
    const elapsed = nowMs - startTimeMs;
    const t = Math.min(1, elapsed / duration);
    if (t >= 1) return null;

    const easeOutQuad = (u) => 1 - (1 - u) * (1 - u);
    const easeOutBack = (u) => {
      const c1 = 1.28;
      const c3 = c1 + 1;
      return 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2;
    };

    const expandEnd = 0.26;
    let uniform;
    if (t < expandEnd) {
      const u = t / expandEnd;
      uniform = 1 + (peak - 1) * easeOutQuad(u);
    } else {
      const u = (t - expandEnd) / (1 - expandEnd);
      uniform = 1 + (peak - 1) * (1 - easeOutBack(u));
    }

    const stretch = Math.max(0, uniform - 1);
    const widen = 1 + stretch * 0.18;
    const narrow = 1 - stretch * 0.1;
    return {
      scaleX: uniform * widen,
      scaleY: uniform * narrow,
    };
  }

  /**
   * Placed Sixagons. Simple water hides the portal and leaves the sigil.
   * @param {import('../systems/sixagonSystem.js').SixagonSystem} sixagonSystem
   */
  drawSixagons(sixagonSystem) {
    const items = sixagonSystem?.getAll?.() || [];
    if (items.length === 0) return;
    const simple = this.isSimplifiedWaterVisualsEnabled();
    if (!simple) this._ensureSixagonPortalSprites();
    // Rotating hex FX stay full bright. Water visibility only dims tower spray.
    const alpha = 1;
    const now = performance.now() * 0.001;
    const nowMs = performance.now();
    const hexR = Number(CONFIG.HEX_RADIUS) || 40;
    const spriteSize = hexR * (Number(CONFIG.MAP_SIXAGON_SPRITE_SCALE) || 1.72);
    const expiredPulseKeys = [];

    for (let n = 0; n < items.length; n++) {
      const item = items[n];
      const { x, y } = axialToPixel(item.q, item.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const phase = item.q * 1.7 + item.r * 2.3;
      const pulseKey = `${item.q},${item.r}`;
      const pulseStart = this.sixagonPlacePulses.get(pulseKey);
      const pulseScale = pulseStart != null
        ? this._sixagonPlacePulseScale(pulseStart, nowMs)
        : null;
      if (pulseStart != null && pulseScale == null) expiredPulseKeys.push(pulseKey);

      this.ctx.save();
      this.ctx.translate(screenX, screenY);
      if (pulseScale) {
        this.ctx.scale(pulseScale.scaleX, pulseScale.scaleY);
      }
      // Simple water can leave the shared context transparent. Reset before the sigil.
      this.ctx.globalAlpha = 1;
      if (!simple && alpha > 0.02) this._drawSixagonPortal(now, hexR, alpha, phase);
      this.ctx.globalAlpha = 1;

      const sprite = this.getItemSprite('sixagon.png');
      if (sprite?.complete && sprite.naturalWidth > 0) {
        const spriteHeight = sprite.naturalHeight * (spriteSize / sprite.naturalWidth);
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(sprite, -spriteSize / 2, -spriteHeight / 2, spriteSize, spriteHeight);
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.imageSmoothingQuality = 'low';
      }

      if (!simple && alpha > 0.02) this._drawSixagonPortalRim(now, hexR, alpha, phase);
      this.ctx.restore();
    }

    for (let i = 0; i < expiredPulseKeys.length; i++) {
      this.sixagonPlacePulses.delete(expiredPulseKeys[i]);
    }
  }

  /**
   * Draw all suppression bombs
   * @param {SuppressionBombSystem} suppressionBombSystem - The suppression bomb system
   * @param {{ pass?: 'all' | 'overlays' | 'sprites' | 'countdown' }} [options]
   * Sprites render late, above vortexes. The countdown renders after burning borders.
   */
  drawSuppressionBombs(suppressionBombSystem, options = {}) {
    const pass = options.pass ?? 'all';
    const drawOverlays = pass === 'all' || pass === 'overlays';
    const drawSprites = pass === 'all' || pass === 'sprites';
    const drawCountdown = pass === 'all' || pass === 'countdown';

    const suppressionBombs = suppressionBombSystem.getAllSuppressionBombs();
    const explodingBombs = suppressionBombSystem.getAllExplodingSuppressionBombs();
    
    suppressionBombs.forEach(bomb => {
      const pose = this._heroThrowPose(bomb);
      if (pose?.heroToss && pose.airborne) return;

      const dest = axialToPixel(bomb.q, bomb.r);
      const worldX = pose ? pose.x : dest.x;
      const worldY = pose ? pose.y : dest.y;
      const screenX = worldX + this.offsetX;
      const screenY = worldY + this.offsetY;
      
      // Viewport culling: skip bombs outside viewport
      if (!this.isHexInViewport(screenX, screenY, pose?.airborne ? CONFIG.HEX_RADIUS * 3 : 0)) {
        return;
      }
      
      // Check if bomb is exploding (countdown phase)
      const isExploding = explodingBombs.some(explodingBomb => explodingBomb.bomb.id === bomb.id);

      if (pass === 'countdown') {
        if (!isExploding) return;
        const explodingBomb = explodingBombs.find(eb => eb.bomb.id === bomb.id);
        if (explodingBomb) {
          drawEmpCountdownBadge(
            this.ctx,
            screenX,
            screenY,
            CONFIG.HEX_RADIUS,
            explodingBomb.timeRemaining,
            this._mapPolishMotion()
          );
        }
        return;
      }
      
      // Check if bomb is being hovered
      const hovered = this.gameState?.inputHandler?.hoveredHex;
      const isHovered = hovered && hovered.q === bomb.q && hovered.r === bomb.r;
      
      // Check if we're in placement phase
      const isPlacementPhase = this.gameState?.wave?.isPlacementPhase;
      
      // Draw impact zone if in placement phase (always) or if hovered during waves
      if (drawOverlays && (isPlacementPhase || isHovered)) {
        const impactHexes = getSuppressionBombImpactZone(bomb.q, bomb.r, bomb.level);
        const aoeFill = isHovered
          ? CONFIG.AOE_HEX_OVERLAY_SUPPRESSION
          : CONFIG.AOE_HEX_OVERLAY_SUPPRESSION_PLACEMENT;
        impactHexes.forEach(hex => {
          const { x: hexX, y: hexY } = axialToPixel(hex.q, hex.r);
          const screenHexX = hexX + this.offsetX;
          const screenHexY = hexY + this.offsetY;
          
          this.drawHex(screenHexX, screenHexY, aoeFill, null);
        });
      }

      if (!drawSprites) return;
      
      const bombSprite = this.getItemSprite(`suppression_${bomb.level}.png`);
      const bombKey = bomb.id || `bomb-${bomb.q},${bomb.r}`;
      const bombBlessed = areHeroBlessingVisualsEnabled() && isItemHeroBlessedVisually(
        this.gameState,
        'suppression-bomb',
        this._blessingTargetsThisFrame()
      );
      if (bombBlessed && !pose?.airborne) {
        drawBlessingGround(
          this.ctx,
          screenX,
          screenY,
          CONFIG.HEX_RADIUS,
          performance.now() / 1000,
          heroBlessingPhaseFromSeed(bombKey),
          this._mapPolishMotion()
        );
      }
      
      // Draw suppression bomb sprite (no hex background/border)
      this.ctx.save();
      this.ctx.translate(screenX, screenY);
      if (pose?.rotation) this.ctx.rotate(pose.rotation);
      const poseScaleX = (pose?.scale ?? 1) * (pose?.scaleX ?? 1);
      const poseScaleY = (pose?.scale ?? 1) * (pose?.scaleY ?? 1);
      if (poseScaleX !== 1 || poseScaleY !== 1) this.ctx.scale(poseScaleX, poseScaleY);
      
      // Draw suppression bomb graphic if loaded
      if (bombSprite.complete && bombSprite.naturalWidth > 0) {
        // Size the sprite to fit nicely in the hex (similar to tower bases)
        const spriteSize = CONFIG.HEX_RADIUS * (Number(CONFIG.MAP_SUPPRESSION_BOMB_SPRITE_SCALE) || 1.2);
        const spriteWidth = spriteSize;
        const spriteHeight = bombSprite.naturalHeight * (spriteWidth / bombSprite.naturalWidth);
        
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        const sizeKey = `${Math.round(spriteWidth)}x${Math.round(spriteHeight)}`;
        const drewHolo = bombBlessed && drawSpriteWithHeroBlessingHolo(
          this.ctx,
          bombSprite,
          -spriteWidth / 2,
          -spriteHeight / 2,
          spriteWidth,
          spriteHeight,
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000,
          heroBlessingPhaseFromSeed(bombKey),
          {
            fastHolo: true,
            mapCacheKey: `${bombKey}:${sizeKey}`,
          }
        );
        if (!drewHolo) {
          this.ctx.drawImage(bombSprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
        }
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.imageSmoothingQuality = 'low';
        if (drewHolo) {
          drawBlessingCrown(this.ctx, 0, 0, CONFIG.HEX_RADIUS, performance.now() / 1000, heroBlessingPhaseFromSeed(bombKey), {
            motion: this._mapPolishMotion(),
            scale: 0.75,
          });
        }
      }
      
      // Level indicator removed - graphics visually indicate the level
      
      // Draw remaining uses above bomb (same position/scale style as artifact timers).
      const usesText = String(Math.max(0, Math.ceil(bomb.usesRemaining ?? 0)));
      const usesY = -CONFIG.HEX_RADIUS * 0.92 + 15;
      const usesFontPx = Math.max(20, Math.round(CONFIG.HEX_RADIUS * 0.68));
      this.ctx.save();
      this.ctx.translate(0, usesY);
      const countScale = 0.64 * 0.9;
      this.ctx.scale(countScale, countScale);
      this.ctx.font = `bold ${usesFontPx}px "Exo 2", sans-serif`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'bottom';
      this.ctx.lineWidth = Math.max(2.5, Math.round(usesFontPx * 0.14));
      this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
      this.ctx.strokeText(usesText, 0, 0);
      this.ctx.fillStyle = (bomb.usesRemaining ?? 0) <= 1 ? '#FF3B30' : '#FFFFFF';
      this.ctx.fillText(usesText, 0, 0);
      this.ctx.restore();
      
      this.ctx.restore();

      if (drawCountdown && isExploding) {
        const explodingBomb = explodingBombs.find(eb => eb.bomb.id === bomb.id);
        if (explodingBomb) {
          drawEmpCountdownBadge(
            this.ctx,
            screenX,
            screenY,
            CONFIG.HEX_RADIUS,
            explodingBomb.timeRemaining,
            this._mapPolishMotion()
          );
        }
      }
    });
  }

  /**
   * Draw placed E.M.P. devices (countdown before map-wide blast).
   * @param {import('../systems/empSystem.js').EmpSystem} empSystem
   */
  drawEmps(empSystem) {
    if (!empSystem) return;
    const emps = empSystem.getAllEmps();
    const exploding = empSystem.getAllExplodingEmps();

    emps.forEach((emp) => {
      const { x, y } = axialToPixel(emp.q, emp.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;

      const entry = exploding.find((e) => e.emp.id === emp.id);
      const sprite = this.getItemSprite('emp.png');
      const ready = sprite?.complete && sprite.naturalWidth > 0;
      const spriteSize = CONFIG.HEX_RADIUS * (Number(CONFIG.MAP_EMP_SPRITE_SCALE) || 1.875);
      const spriteHeight = ready ? sprite.naturalHeight * (spriteSize / sprite.naturalWidth) : spriteSize;

      this.ctx.save();
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
      if (entry) {
        drawEmpCharge(this.ctx, {
          x: screenX,
          y: screenY,
          R: CONFIG.HEX_RADIUS,
          remaining: entry.timeRemaining,
          total: Math.max(0.01, Number(CONFIG.EMP_EXPLOSION_DELAY) || 4),
          time: performance.now() / 1000,
          motion: this._mapPolishMotion(),
          simplified: this.isSimplifiedWaterVisualsEnabled(),
          seed: (emp.q * 73856093) ^ (emp.r * 19349663),
          img: ready ? sprite : null,
          spriteW: spriteSize,
          spriteH: spriteHeight,
        });
      } else if (ready) {
        this.ctx.drawImage(sprite, screenX - spriteSize / 2, screenY - spriteHeight / 2, spriteSize, spriteHeight);
      }
      this.ctx.restore();
    });
  }

  /**
   * Draw placed Hexelixir bottles (countdown before map-wide heal).
   * @param {import('../systems/hexelixirSystem.js').HexelixirSystem} hexelixirSystem
   */
  _drawHexelixirMapSprite(q, r, alpha = 1) {
    const { x, y } = axialToPixel(q, r);
    const screenX = x + this.offsetX;
    const screenY = y + this.offsetY;
    if (!this.isHexInViewport(screenX, screenY)) return;

    const sprite = this.getItemSprite('hexelixir.png');
    if (!sprite?.complete || sprite.naturalWidth <= 0) return;

    const spriteSize = CONFIG.HEX_RADIUS * (Number(CONFIG.MAP_HEXELIXIR_SPRITE_SCALE) || 1.51875);
    const spriteHeight = sprite.naturalHeight * (spriteSize / sprite.naturalWidth);

    this.ctx.save();
    this.ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    this.ctx.translate(screenX, screenY);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(sprite, -spriteSize / 2, -spriteHeight / 2, spriteSize, spriteHeight);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.imageSmoothingQuality = 'low';
    this.ctx.restore();
  }

  drawHexelixirs(hexelixirSystem) {
    if (!hexelixirSystem) return;
    const items = hexelixirSystem.getAllHexelixirs();
    const activating = hexelixirSystem.getAllActivatingHexelixirs();

    items.forEach((hexelixir) => {
      const { x, y } = axialToPixel(hexelixir.q, hexelixir.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;

      const entry = activating.find((e) => e.hexelixir.id === hexelixir.id);
      if (!entry) {
        this._drawHexelixirMapSprite(hexelixir.q, hexelixir.r, 1);
        return;
      }
      const sprite = this.getItemSprite('hexelixir.png');
      const ready = sprite?.complete && sprite.naturalWidth > 0;
      const spriteSize = CONFIG.HEX_RADIUS * (Number(CONFIG.MAP_HEXELIXIR_SPRITE_SCALE) || 1.51875);
      const spriteHeight = ready ? sprite.naturalHeight * (spriteSize / sprite.naturalWidth) : spriteSize;
      this.ctx.save();
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
      drawHexelixirBrew(this.ctx, {
        x: screenX,
        y: screenY,
        R: CONFIG.HEX_RADIUS,
        remaining: entry.timeRemaining,
        total: Math.max(0.01, Number(CONFIG.HEXELIXIR_ACTIVATION_DELAY) || 4),
        time: performance.now() / 1000,
        motion: this._mapPolishMotion(),
        simplified: this.isSimplifiedWaterVisualsEnabled(),
        img: ready ? sprite : null,
        spriteW: spriteSize,
        spriteH: spriteHeight,
      });
      this.ctx.restore();
    });
  }

  /**
   * Lazily build / fetch a pre-rendered water particle sprite for a given color base.
   *
   * Default: hard two-pass look (main blob @ alpha 0.8 + glow @ alpha 0.5) baked into
   * one offscreen canvas — matches the original visual at sizeMult=1.
   *
   * Soft (`variant === 'soft'`): single radial-gradient nebulous droplet (bright core →
   * soft aura). Used by organic jet/spread streams. Still one drawImage per particle;
   * gradients are baked once per color, never per frame.
   *
   * @param {string} colorBase - rgba prefix like "rgba(100, 200, 255, "
   * @param {'default'|'soft'} [variant='default']
   * @returns {{ canvas: HTMLCanvasElement, refRadius: number, halfSize: number, size: number }}
   */
  _getWaterParticleSprite(colorBase, variant = 'default') {
    const cacheKey = variant === 'default' ? colorBase : `${colorBase}|${variant}`;
    let entry = this._waterParticleSpriteCache.get(cacheKey);
    if (entry) return entry;

    if (variant === 'bead') {
      const m = typeof colorBase === 'string' ? colorBase.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i) : null;
      entry = beadSprite(m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [100, 200, 255]);
      _evictOldestSprite(this._waterParticleSpriteCache, this._waterParticleSpriteCacheMax);
      this._waterParticleSpriteCache.set(cacheKey, entry);
      return entry;
    }

    const REF_RADIUS = 16;
    // Soft aura extends a bit further; still modest — overdraw is dominated by live size,
    // and organic streams bias toward micro particles.
    const GLOW_RADIUS = variant === 'soft' ? REF_RADIUS * 2.45 : REF_RADIUS * 2;
    const MARGIN = 2;
    const size = Math.ceil(GLOW_RADIUS * 2 + MARGIN * 2);

    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    const cx = size * 0.5;
    const cy = size * 0.5;

    if (variant === 'soft') {
      // Parse RGB from "rgba(r, g, b, " — quantized colors keep cache entries bounded.
      let r = 100;
      let g = 200;
      let b = 255;
      const m = typeof colorBase === 'string' ? colorBase.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i) : null;
      if (m) {
        r = Number(m[1]);
        g = Number(m[2]);
        b = Number(m[3]);
      }
      const cr = Math.min(255, r + 70);
      const cg = Math.min(255, g + 35);
      const cb = 255;
      const grad = octx.createRadialGradient(cx, cy, 0, cx, cy, GLOW_RADIUS);
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},0.95)`);
      grad.addColorStop(0.16, `rgba(${r},${g},${b},0.72)`);
      grad.addColorStop(0.4, `rgba(${r},${g},${b},0.32)`);
      grad.addColorStop(0.7, `rgba(${Math.max(0, r - 10)},${Math.max(0, g - 20)},${b},0.1)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      octx.fillStyle = grad;
      octx.beginPath();
      octx.arc(cx, cy, GLOW_RADIUS, 0, Math.PI * 2);
      octx.fill();
      // Tiny specular core — reads as wet droplet without a second drawImage at runtime
      octx.fillStyle = 'rgba(255,255,255,0.55)';
      octx.beginPath();
      octx.arc(cx - REF_RADIUS * 0.18, cy - REF_RADIUS * 0.2, REF_RADIUS * 0.22, 0, Math.PI * 2);
      octx.fill();
    } else {
      // Main blob first (alpha 0.8), then glow on top (alpha 0.5) — same compositing
      // order as the original two-pass renderer.
      octx.fillStyle = colorBase + '0.8)';
      octx.beginPath();
      octx.arc(cx, cy, REF_RADIUS, 0, Math.PI * 2);
      octx.fill();

      octx.fillStyle = colorBase + '0.5)';
      octx.beginPath();
      octx.arc(cx, cy, GLOW_RADIUS, 0, Math.PI * 2);
      octx.fill();
    }

    entry = { canvas: off, refRadius: REF_RADIUS, halfSize: size * 0.5, size };
    // Safety net: bound the cache so no color source (current or future) can ever leak
    // offscreen canvases without limit and exhaust GPU memory / lose the canvas context.
    _evictOldestSprite(this._waterParticleSpriteCache, this._waterParticleSpriteCacheMax);
    this._waterParticleSpriteCache.set(cacheKey, entry);
    return entry;
  }

  /**
   * Draw all water particles (highest z-index).
   *
   * Performance hot path: previously did 2x beginPath/arc/fillStyle/fill per particle
   * (~5400 canvas ops/frame at ~900 particles). Now uses pre-rendered sprites cached
   * per colorBase and a single drawImage per particle. Per-particle globalAlpha set
   * substitutes for the per-particle rgba string concatenation.
   */
  drawAllWaterParticles() {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS) return; // Diagnostic: skip drawing any water particles
    if (this.waterParticles.size === 0) {
      this.drawRainDrops();
      return;
    }

    // Viewport culling bounds (margin keeps fade-in/out smooth). ctx is in CSS-pixel
    // space (scaled by DPR), so we cull against CSS dims — using device-pixel
    // canvas.width on Retina silently disables right/bottom-edge culling.
    const cullMargin = CONFIG.PARTICLE_CULL_MARGIN;
    const cssW = this.canvasCssWidth ?? (this.canvas.width / (this.dpr || 1));
    const cssH = this.canvasCssHeight ?? (this.canvas.height / (this.dpr || 1));
    const minX = -cullMargin;
    const maxX = cssW + cullMargin;
    const minY = -cullMargin;
    const maxY = cssH + cullMargin;
    const ctx = this.ctx;
    const offsetX = this.offsetX;
    const offsetY = this.offsetY;

    ctx.save();
    const wVis = this.getWaterVisualAlphaScale();
    const streamLift = this.getJetStreamVisibilityLift();
    // Composite the wave-wide alpha scale into our baseline once. We then set
    // globalAlpha per-particle as baseAlpha * particleLifeAlpha (already includes
    // the 0.8/0.5 mix baked into the sprite). Jet/spread get a small lift near
    // minimum visibility so their streams don't fall off harder than other towers.
    const baseAlpha = ctx.globalAlpha * wVis;

    // Walk every active particle group. Most groups use one hex (spray towers, explosions),
    // but RAIN towers spawn particles across every hex in the AoE — so we cache
    // axialToPixel results per unique (q,r) within a group instead of assuming a
    // single hex for the whole group. for-of avoids forEach callback allocation.
    // hexScreenCache is allocated once and cleared per group to avoid GC churn.
    const hexScreenCache = this._waterHexScreenCache || (this._waterHexScreenCache = new Map());
    const layer = this._getGlSpriteLayer();
    let layerAlpha = ctx.globalAlpha;
    if (layer) layer.begin(ctx.canvas.width, ctx.canvas.height, ctx.getTransform());

    for (const [groupId, particles] of this.waterParticles) {
      // Geyser droplets draw later (drawDungeonFloodGeysers) so they sit above tower streams.
      if (typeof groupId === 'string' && groupId.startsWith('dungeon_geyser_')) continue;
      const len = particles ? particles.length : 0;
      if (len === 0) continue;

      hexScreenCache.clear();

      for (let p = 0; p < len; p++) {
        const particle = particles[p];

        // Per-particle coord space: hex-relative (tower spray/rain) or absolute (explosions).
        const hasHex = particle.offsetX !== null && particle.offsetY !== null
          && particle.hexQ !== null && particle.hexR !== null;

        let screenX, screenY;
        if (hasHex) {
          const hq = particle.hexQ;
          const hr = particle.hexR;
          // Rain towers reuse a small set of (q,r) across many particles; cache the
          // axialToPixel result so we only compute once per hex per frame per group.
          const key = hq * 1000 + hr; // axial coords stay small; avoids string allocation
          let base = hexScreenCache.get(key);
          if (base === undefined) {
            const { x: hx, y: hy } = axialToPixel(hq, hr);
            base = { x: hx + offsetX, y: hy + offsetY };
            hexScreenCache.set(key, base);
          }
          screenX = base.x + particle.offsetX;
          screenY = base.y + particle.offsetY;
        } else {
          screenX = particle.x;
          screenY = particle.y;
        }

        // Off-screen culling — checks center against margin. Sprite extends ~2x finalSize
        // from center, which for typical finalSize <= 6 is well within PARTICLE_CULL_MARGIN.
        if (screenX < minX || screenX > maxX || screenY < minY || screenY > maxY) continue;

        const lifeAlpha = particle.life / particle.maxLife;
        const sizeMult = particle.sizeMultiplier || 1;
        const finalSize = particle.size * lifeAlpha * sizeMult;
        if (finalSize <= 0) continue;

        // Neighboring particles often alternate colors, so a "same as last" shortcut misses;
        // each particle remembers its own sprite instead.
        const colorBase = particle.cachedColorBase || 'rgba(100, 200, 255, ';
        const sv = particle.spriteVariant;
        const variant = sv === 'soft' || sv === 'bead' ? sv : 'default';
        let sprite = particle.spriteEntry;
        if (!sprite || particle.spriteEntryBase !== colorBase || particle.spriteEntryVariant !== variant) {
          sprite = this._getWaterParticleSprite(colorBase, variant);
          particle.spriteEntry = sprite;
          particle.spriteEntryBase = colorBase;
          particle.spriteEntryVariant = variant;
        }

        // Scale sprite so its main-blob radius (refRadius in sprite space) maps to finalSize.
        const drawSize = sprite.size * (finalSize / sprite.refRadius);
        const half = drawSize * 0.5;

        const alpha = baseAlpha * lifeAlpha * (particle.alphaScale ?? 1) * (particle.jetStream ? streamLift : 1);
        if (layer) {
          // Canvas ignores globalAlpha outside [0, 1], so such a particle kept the previous
          // particle's alpha. Keep that look.
          if (alpha >= 0 && alpha <= 1) layerAlpha = alpha;
          layer.push(layer.slotFor(sprite.canvas), screenX - half, screenY - half, drawSize, drawSize, layerAlpha);
        } else {
          ctx.globalAlpha = alpha;
          ctx.drawImage(sprite.canvas, screenX - half, screenY - half, drawSize, drawSize);
        }
      }
    }

    if (layer) layer.end(ctx);
    this.ctx.restore();
    this.drawRainDrops();
  }

  /**
   * Shared WebGL2 sprite batch (see glSpriteLayer.js), or null to fall back to per-sprite
   * drawImage (no WebGL2, context lost, or `_useGlSprites = false`).
   * @returns {GlSpriteLayer|null}
   */
  _getGlSpriteLayer() {
    if (this._useGlSprites === false) return null;
    if (this._glSpriteLayer === undefined) this._glSpriteLayer = GlSpriteLayer.create();
    const layer = this._glSpriteLayer;
    return layer && layer.usable ? layer : null;
  }

  /**
   * Start a run of sprite draws that all use `mode`. Goes through the GL batch when available,
   * otherwise straight to the 2D canvas. Pair with _endSpriteBatch().
   * @param {'source-over'|'lighter'} [mode='source-over']
   */
  _beginSpriteBatch(mode = 'source-over') {
    const ctx = this.ctx;
    const layer = this._getGlSpriteLayer();
    this._spriteBatch = layer;
    this._spriteBatchMode = mode;
    if (layer) {
      layer.begin(ctx.canvas.width, ctx.canvas.height, ctx.getTransform(), mode);
    } else {
      ctx.save();
      ctx.globalCompositeOperation = mode;
    }
  }

  /** Like ctx.drawImage(canvas, x, y, w, h) at globalAlpha = alpha, inside a sprite batch. */
  _batchSprite(canvas, x, y, w, h, alpha) {
    this._batchSpriteRot(canvas, 0, 0, 1, 0, x, y, w, h, alpha);
  }

  /**
   * Like ctx.translate(tx, ty); ctx.rotate(a); ctx.drawImage(canvas, x, y, w, h) at
   * globalAlpha = alpha, with cos/sin of the angle, inside a sprite batch.
   */
  _batchSpriteRot(canvas, tx, ty, cos, sin, x, y, w, h, alpha) {
    const ctx = this.ctx;
    const layer = this._spriteBatch;
    if (layer) {
      const slot = layer.slotFor(canvas);
      if (slot >= 0) {
        layer.pushRotated(slot, tx, ty, cos, sin, x, y, w, h, alpha);
        return;
      }
      // Doesn't fit the atlas: composite what's queued so draw order holds, then resume.
      layer.compositePending(ctx);
      ctx.save();
      ctx.globalCompositeOperation = this._spriteBatchMode;
      ctx.globalAlpha = alpha;
      ctx.transform(cos, sin, -sin, cos, tx, ty);
      ctx.drawImage(canvas, x, y, w, h);
      ctx.restore();
      return;
    }
    ctx.globalAlpha = alpha;
    if (cos === 1 && sin === 0 && tx === 0 && ty === 0) {
      ctx.drawImage(canvas, x, y, w, h);
      return;
    }
    ctx.save();
    ctx.transform(cos, sin, -sin, cos, tx, ty);
    ctx.drawImage(canvas, x, y, w, h);
    ctx.restore();
  }

  _endSpriteBatch() {
    const layer = this._spriteBatch;
    if (layer) layer.end(this.ctx);
    else this.ctx.restore();
    this._spriteBatch = null;
  }

  /**
   * Share one GL composite across consecutive sprite-batch draws (see GlSpriteLayer.openRun).
   * Draw functions called inside a run must call _flushGlRun() before any 2D drawing.
   */
  beginGlRun() {
    const layer = this._getGlSpriteLayer();
    if (!layer) return;
    layer.openRun(this.ctx);
    this._glRun = layer;
  }

  _flushGlRun() {
    if (this._glRun) this._glRun.compositePending(this.ctx);
  }

  endGlRun() {
    const layer = this._glRun;
    if (!layer) return;
    this._glRun = null;
    layer.closeRun(this.ctx);
  }

  /**
   * Shortest signed delta from `fromRad` to `toRad` (wraps at ±π).
   * @param {number} fromRad
   * @param {number} toRad
   * @returns {number}
   */
  _shortestAngleDelta(fromRad, toRad) {
    let d = toRad - fromRad;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /**
   * Cosine ease-in-out, t in [0, 1].
   * @param {number} t
   * @returns {number}
   */
  _easeInOutCosine(t) {
    const x = Math.max(0, Math.min(1, t));
    return (1 - Math.cos(x * Math.PI)) / 2;
  }

  /**
   * Visual facing angle for rotatable turrets. Gameplay still uses `tower.direction`.
   * @param {{ id: string, direction: number }} tower
   * @returns {number} radians
   */
  _getRotatableTurretVisualAngle(tower) {
    const targetAngle = getDirectionAngle(((tower.direction % 6) + 6) % 6);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const durationMs = 125;
    let st = this._rotatableTurretVisual.get(tower.id);

    if (!st) {
      st = { angle: targetAngle, from: targetAngle, to: targetAngle, startMs: now, durMs: 0 };
      this._rotatableTurretVisual.set(tower.id, st);
      return targetAngle;
    }

    if (Math.abs(this._shortestAngleDelta(st.to, targetAngle)) > 1e-4) {
      st.from = st.angle;
      st.to = targetAngle;
      st.startMs = now;
      st.durMs = durationMs;
    }

    if (st.durMs <= 0) {
      st.angle = st.to;
      return st.angle;
    }

    const t = Math.min(1, (now - st.startMs) / st.durMs);
    const delta = this._shortestAngleDelta(st.from, st.to);
    st.angle = st.from + delta * this._easeInOutCosine(t);
    if (t >= 1) {
      st.angle = st.to;
      st.from = st.to;
      st.durMs = 0;
    }
    return st.angle;
  }

  /**
   * Map turret height multiplier (before MAP_TOWER_SPRITE_SCALE). Matches drawAllTowerTurrets.
   * @param {string} towerType
   * @param {number} rangeLevel
   * @returns {number}
   */
  getTowerTurretHeightMultiplier(towerType, rangeLevel) {
    const range = Math.min(4, Math.max(1, Math.floor(Number(rangeLevel) || 1)));
    const isRotatable =
      towerType === CONFIG.TOWER_TYPE_JET ||
      towerType === CONFIG.TOWER_TYPE_SPREAD ||
      towerType === CONFIG.TOWER_TYPE_BOMBER ||
      towerType === CONFIG.TOWER_TYPE_CHARGE;

    if (isRotatable) {
      let baseTurretMultiplier = 1.84797223453125;
      if (towerType === CONFIG.TOWER_TYPE_SPREAD) {
        baseTurretMultiplier *= 0.8;
        baseTurretMultiplier *= 1.05;
        if (range === 1) baseTurretMultiplier *= 0.8;
        else if (range === 2) {
          baseTurretMultiplier *= 1.2;
          baseTurretMultiplier *= 0.95;
          baseTurretMultiplier *= 0.9;
        } else if (range === 3) {
          baseTurretMultiplier *= 1.1;
          baseTurretMultiplier *= 1.05;
          baseTurretMultiplier *= 0.75;
          baseTurretMultiplier *= 1.1;
        } else if (range === 4) {
          baseTurretMultiplier *= 1.03;
          baseTurretMultiplier *= 1.25;
        }
      }
      if (towerType === CONFIG.TOWER_TYPE_JET && range === 1) baseTurretMultiplier *= 0.85;
      if (towerType === CONFIG.TOWER_TYPE_JET && range === 4) baseTurretMultiplier *= 1.1;
      if (towerType === CONFIG.TOWER_TYPE_BOMBER && range === 1) baseTurretMultiplier *= 0.7;
      else if (towerType === CONFIG.TOWER_TYPE_BOMBER && range === 2) {
        baseTurretMultiplier *= 0.9;
        baseTurretMultiplier *= 1.05;
      }
      if (towerType === CONFIG.TOWER_TYPE_BOMBER && (range === 1 || range === 2)) {
        baseTurretMultiplier *= 1.1;
      }
      if (towerType === CONFIG.TOWER_TYPE_BOMBER && range === 1) {
        baseTurretMultiplier *= 1.05;
      }
      if (towerType === CONFIG.TOWER_TYPE_CHARGE) {
        return getChargeTurretHeightMultiplier(range);
      }
      return baseTurretMultiplier;
    }

    let baseTurretMultiplier = 1.84797223453125;
    if (towerType === CONFIG.TOWER_TYPE_SENTINEL) {
      return getSentinelTurretSizeMultiplier(range);
    }
    if (towerType === CONFIG.TOWER_TYPE_PERIMETER) {
      return getPerimeterTurretSizeMultiplier(range);
    }
    if (towerType === CONFIG.TOWER_TYPE_RAIN || towerType === CONFIG.TOWER_TYPE_PULSING) {
      baseTurretMultiplier *= 0.85;
      baseTurretMultiplier *= 1.1;
      if (range === 1) baseTurretMultiplier *= 0.8;
      else if (range === 3) {
        baseTurretMultiplier *= 1.15;
        baseTurretMultiplier *= 0.9;
        baseTurretMultiplier *= 1.08;
      } else if (range === 4) {
        baseTurretMultiplier *= 1.25;
        baseTurretMultiplier *= 1.1;
        baseTurretMultiplier *= 0.9;
        baseTurretMultiplier *= 1.12;
        baseTurretMultiplier *= 0.95;
      }
      if (towerType === CONFIG.TOWER_TYPE_RAIN && range >= 1 && range <= 3) {
        baseTurretMultiplier *= 1.1;
        if (range === 1) baseTurretMultiplier *= 1.1;
      }
      if (towerType === CONFIG.TOWER_TYPE_PULSING) {
        if (range === 1 || range === 2) {
          baseTurretMultiplier *= 1.1;
          baseTurretMultiplier *= 1.1;
        } else if (range === 3) {
          baseTurretMultiplier *= 1.05;
        }
      }
    }
    return baseTurretMultiplier;
  }

  /**
   * On-screen CSS pixel height of a map turret at the current camera zoom.
   * @param {string} towerType
   * @param {number} [rangeLevel]
   * @returns {number}
   */
  getTowerTurretCssHeight(towerType, rangeLevel = 1) {
    const multiplier =
      this.getTowerTurretHeightMultiplier(towerType, rangeLevel) * (CONFIG.MAP_TOWER_SPRITE_SCALE ?? 1);
    return CONFIG.HEX_RADIUS * multiplier * this.getMapZoom();
  }

  /**
   * Draw all tower turrets (after water particles for proper z-index)
   * @param {TowerSystem} towerSystem - Tower system to get all towers from
   */
  drawAllTowerTurrets(towerSystem) {
    if (!towerSystem) return;

    // One target resolve per turret pass (bases may have already cached this frame).
    this._blessingTargetsCache = getHeroBlessingVisualTargets(this.gameState);
    
    const towers = towerSystem.getAllTowers();
    const previewTower = this._getInventoryPreviewTower();
    const ih = this.gameState?.inputHandler;
    const dragId = (ih?.isDragging && ih.dragType === 'tower-existing') ? ih.dragData?.towerId : null;
    let orderedTowers = previewTower ? towers.concat(previewTower) : towers;
    if (dragId) {
      const rest = [];
      const picked = [];
      for (let i = 0; i < towers.length; i++) {
        if (towers[i].id === dragId) picked.push(towers[i]);
        else rest.push(towers[i]);
      }
      orderedTowers = rest.concat(picked);
    }
    orderedTowers.forEach(tower => {
      // Draw turrets for all tower types that use sprites
      if (tower.type === CONFIG.TOWER_TYPE_JET || tower.type === CONFIG.TOWER_TYPE_SPREAD || tower.type === CONFIG.TOWER_TYPE_BOMBER || tower.type === CONFIG.TOWER_TYPE_CHARGE || tower.type === CONFIG.TOWER_TYPE_RAIN || tower.type === CONFIG.TOWER_TYPE_PULSING || tower.type === CONFIG.TOWER_TYPE_SENTINEL || tower.type === CONFIG.TOWER_TYPE_PERIMETER) {
        const origin = this._resolveTowerSpriteOrigin(tower);
        if (!origin) return;
        const screenX = origin.x;
        const screenY = origin.y;
        
        const rangeLevel = tower.rangeLevel || 1;
        // Load sprite using naming convention: [type]_[upgrade]_[level].png
        // Range always maps to turret
        const turretSprite = this.loadTowerSprite(tower.type, 'range', rangeLevel);
        
        // Draw turret sprite
        if (turretSprite && turretSprite.complete && turretSprite.naturalWidth > 0 && turretSprite.naturalHeight > 0) {
          const ctx = this.ctx;
          // Hub sits slightly low/right in the art vs the pad; nudge in screen space
          // so the turret centers on the base at any facing.
          const turretNudgeX = 0;
          const turretNudgeY =
            tower.type === CONFIG.TOWER_TYPE_BOMBER ||
            tower.type === CONFIG.TOWER_TYPE_JET ||
            tower.type === CONFIG.TOWER_TYPE_PULSING
              ? -2
              : -1;

          // Check if tower is rotatable (jet, spread, bomber) or non-rotatable (rain, pulsing)
          const isRotatable = tower.type === CONFIG.TOWER_TYPE_JET || tower.type === CONFIG.TOWER_TYPE_SPREAD || tower.type === CONFIG.TOWER_TYPE_BOMBER || tower.type === CONFIG.TOWER_TYPE_CHARGE;

          let turretHeightMultiplier = this.getTowerTurretHeightMultiplier(tower.type, rangeLevel);

          // Screen-space facing for aimed turrets (null for spinners), forward shift, rotation.
          let aim = null;
          let shiftX = 0;
          let shiftY = 0;
          let rotation;
          if (isRotatable) {
            // Rotatable towers: rotate turret with shift forward (angle eases; gameplay facing is instant)
            const angle = this._getRotatableTurretVisualAngle(tower);

            // Shift turret forward in the direction the tower is facing (before rotation)
            // Jet range level 2: 18px (15px + 3px more)
            // Spread towers: 10px (15px - 5px left: 3px + 2px)
            // Bomber range level 1: 5px (15px - 10px left)
            // Bomber range level 2: 10px (15px - 5px left)
            // Others: 15px
            let offsetDistance = 15; // Default 15px shift
            if (tower.type === CONFIG.TOWER_TYPE_JET && rangeLevel === 2) {
              offsetDistance = 18; // Jet level 2: 3px more
            } else if (tower.type === CONFIG.TOWER_TYPE_SPREAD) {
              if (rangeLevel === 1) {
                offsetDistance = 11; // Spread level 1: shift left by 2px more (13px - 2px)
              } else if (rangeLevel === 2) {
                offsetDistance = 15; // Spread level 2: 3px right + 2px more (13px + 2px)
              } else if (rangeLevel === 3) {
                offsetDistance = 14; // Spread level 3: 2px right + 2px more (12px + 2px)
              } else if (rangeLevel === 4) {
                offsetDistance = 14; // Spread level 4: 2px right + 2px more (12px + 2px)
              }
            } else if (tower.type === CONFIG.TOWER_TYPE_BOMBER && rangeLevel === 1) {
              offsetDistance = 5; // Bomber level 1: 10px left (15px - 10px)
            } else if (tower.type === CONFIG.TOWER_TYPE_BOMBER && rangeLevel === 2) {
              offsetDistance = 10; // Bomber level 2: 5px left (15px - 5px)
            } else if (tower.type === CONFIG.TOWER_TYPE_CHARGE) {
              offsetDistance = getChargeTurretOffsetPx(rangeLevel);
            }
            offsetDistance *= CONFIG.MAP_TOWER_SPRITE_SCALE ?? 1;
            shiftX = Math.cos(angle) * offsetDistance;
            shiftY = Math.sin(angle) * offsetDistance;
            aim = angle;
            // Rotate 90 degrees counter-clockwise (add π/2) to align turret sprite with direction
            rotation = angle + Math.PI / 2;
          } else if (tower.type === CONFIG.TOWER_TYPE_PERIMETER) {
            // Aim turret at current ring target; shift forward so pivot sits at cannon base.
            const aimAngle = towerSystem.getPerimeterTurretAngleRadians(tower);
            const offsetDistance = getPerimeterTurretOffsetPx(rangeLevel) * (CONFIG.MAP_TOWER_SPRITE_SCALE ?? 1);
            shiftX = Math.cos(aimAngle) * offsetDistance;
            shiftY = Math.sin(aimAngle) * offsetDistance;
            aim = aimAngle;
            rotation = aimAngle + Math.PI / 2;
          } else {
            // Rain, pulsing, sentinel: slow continuous rotation (no translation, centered over base)
            // Rotate slowly: 1 full rotation every 8 seconds (2π / 8 = 0.785 radians per second)
            const rotationSpeed = 0.785; // radians per second
            rotation = this.turretRotationTime * rotationSpeed;
          }

          // Firing feedback (visual only): aimed bomb turrets kick back, spinners pop.
          const motion = this._mapPolishMotion();
          const sinceShot = tower.lastBombFiredAt ? Date.now() - tower.lastBombFiredAt : -1;
          const kick = motion ? recoilAt(sinceShot) : 0;
          let pop = 1;
          if (aim !== null && kick > 0) {
            shiftX -= Math.cos(aim) * 3.4 * kick;
            shiftY -= Math.sin(aim) * 3.4 * kick;
          } else if (tower.type === CONFIG.TOWER_TYPE_SENTINEL && kick > 0) {
            pop = 1 + 0.07 * kick;
          } else if (tower.type === CONFIG.TOWER_TYPE_PULSING && motion) {
            const at = this._pulsePopAt?.get(tower.id);
            const since = at ? performance.now() - at : -1;
            if (since >= 0 && since < 260) {
              const k = since / 260;
              pop = 1 + 0.1 * Math.sin(Math.min(1, k * 1.6) * Math.PI) * (1 - k);
            }
          }

          turretHeightMultiplier *= CONFIG.MAP_TOWER_SPRITE_SCALE ?? 1;

          // Turret size: preserve sprite aspect ratio. Rotatable towers rotate 90° so draw
          // width maps to on-screen height and draw height to on-screen width.
          const aspectRatio = turretSprite.naturalWidth / turretSprite.naturalHeight;
          let turretHeight;
          let turretWidth;
          if (tower.type === CONFIG.TOWER_TYPE_CHARGE) {
            turretWidth = CONFIG.HEX_RADIUS * turretHeightMultiplier;
            turretHeight = turretWidth / aspectRatio;
          } else {
            turretHeight = CONFIG.HEX_RADIUS * turretHeightMultiplier;
            turretWidth = turretHeight * aspectRatio;
          }
          turretHeight = Math.round(turretHeight);
          turretWidth = Math.round(turretWidth);

          const turretBrightness =
            tower.type === CONFIG.TOWER_TYPE_SENTINEL || tower.type === CONFIG.TOWER_TYPE_PERIMETER
              ? 1
              : 1.35;
          let drawX = -turretWidth / 2;
          let drawY = -turretHeight / 2;
          // Rain/pulsing/sentinel spin around the PNG geometric center. Rain art's opaque
          // content is not centered in the canvas, which looks like a wobbly pivot — offset
          // the blit so rotation is around the visual hub.
          if (
            !isRotatable &&
            tower.type !== CONFIG.TOWER_TYPE_PERIMETER &&
            turretSprite.naturalWidth > 0 &&
            turretSprite.naturalHeight > 0
          ) {
            const vis = this.getSpriteOpaqueCenterOffset(turretSprite);
            drawX -= vis.dx * (turretWidth / turretSprite.naturalWidth);
            drawY -= vis.dy * (turretHeight / turretSprite.naturalHeight);
          }

          const applyTurretTransform = (ox, oy) => {
            ctx.translate(screenX + turretNudgeX + shiftX + ox, screenY + turretNudgeY + shiftY + oy);
            ctx.rotate(rotation);
            if (pop !== 1) ctx.scale(pop, pop);
          };

          // Drop shadow from the turret's own silhouette: lifts it off the pad.
          const smooth = this.getSmoothScaledTowerSprite(turretSprite, turretWidth, turretHeight, turretBrightness);
          if (smooth) {
            const lift = origin.pickedUp ? 2.2 : 1;
            ctx.save();
            applyTurretTransform(2.4 * lift, 4.2 * lift);
            ctx.globalAlpha *= origin.pickedUp ? 0.28 : 0.4;
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(silhouetteOf(smooth), drawX, drawY, turretWidth, turretHeight);
            ctx.restore();
          }

          const blessedTurret = this._isTowerBlessedThisFrame(tower);
          ctx.save();
          applyTurretTransform(0, 0);
          this._beginTowerBlessingHolo(tower, this._blessingTargetsCache, 'turret');
          this._drawSmoothTowerSprite(
            turretSprite,
            drawX,
            drawY,
            turretWidth,
            turretHeight,
            turretBrightness
          );
          this._endTowerBlessingHolo();
          if (smooth && motion && !blessedTurret && !origin.pickedUp) {
            const u = sheenPhase(performance.now() / 1000, heroBlessingPhaseFromSeed(tower.id || `${tower.q},${tower.r}`));
            if (u >= 0) drawSpriteSheen(ctx, smooth, drawX, drawY, turretWidth, turretHeight, u);
          }
          ctx.restore();

          if (
            aim !== null &&
            kick > 0 &&
            (tower.type === CONFIG.TOWER_TYPE_BOMBER ||
              tower.type === CONFIG.TOWER_TYPE_CHARGE ||
              tower.type === CONFIG.TOWER_TYPE_PERIMETER)
          ) {
            const reach = turretHeight * 0.5 - 1;
            const mx = screenX + turretNudgeX + shiftX + Math.cos(aim) * reach;
            const my = screenY + turretNudgeY + shiftY + Math.sin(aim) * reach;
            const kind = tower.type === CONFIG.TOWER_TYPE_PERIMETER ? 'perimeter' : tower.type === CONFIG.TOWER_TYPE_CHARGE ? 'charge' : 'bomber';
            ctx.save();
            ctx.globalAlpha *= this.getWaterVisualAlphaScale();
            drawMuzzleSplash(ctx, mx, my, aim, 32 * (CONFIG.MAP_TOWER_SPRITE_SCALE ?? 1), this._bombOrbRgb(kind), kick);
            ctx.restore();
          }
        }
        if (this._isTowerBlessedThisFrame(tower)) {
          drawBlessingCrown(
            this.ctx,
            screenX,
            screenY,
            CONFIG.HEX_RADIUS,
            performance.now() / 1000,
            heroBlessingPhaseFromSeed(tower.id || `${tower.q},${tower.r}`),
            { motion: this._mapPolishMotion() }
          );
        }
      }
    });

    orderedTowers.forEach((tower) => {
      const level5Attrs = getTowerReachedSuperchargeLevelAttrs(this.gameState, tower);
      if (!level5Attrs.length) return;
      const overlaySprite = this.getItemSprite(CONFIG.TOWER_SUPERCHARGE?.overlaySprite || 'supercharged.png');
      if (!overlaySprite.complete || overlaySprite.naturalWidth <= 0) return;
      const origin = this._resolveTowerSpriteOrigin(tower);
      if (!origin) return;
      const screenX = origin.x;
      const screenY = origin.y;
      const overlaySize = Math.round(CONFIG.HEX_RADIUS * 0.55);
      const overlayX = screenX + CONFIG.HEX_RADIUS * 0.28;
      const overlayY = screenY - CONFIG.HEX_RADIUS * 0.78;
      // Match picker: 22px bolts with -13px margin → 9px step, right-most drawn last (on top).
      const step = overlaySize * (9 / 22);
      this.ctx.save();
      this.ctx.imageSmoothingEnabled = false;
      for (let i = level5Attrs.length - 1; i >= 0; i--) {
        this.ctx.drawImage(overlaySprite, overlayX - i * step, overlayY, overlaySize, overlaySize);
      }
      this.ctx.restore();
    });

    if (this._rotatableTurretVisual.size > 0) {
      const liveIds = new Set(towers.map((t) => t.id));
      for (const id of this._rotatableTurretVisual.keys()) {
        if (!liveIds.has(id)) this._rotatableTurretVisual.delete(id);
      }
    }
  }

  /**
   * Soft foil/glow on towers (and blessed suppression bombs) while a hero blessing applies
   * or is previewed during boss/survival placement. Cheap strokes + one band — no particles.
   */
  drawHeroBlessingVisuals() {
    drawHeroBlessingVisuals(this);
  }

  /**
   * Tower health + shield bars with shared size; health stays fixed, shield stacks below when both show.
   * @param {TowerSystem} towerSystem
   */
  drawAllTowerHealthBars(towerSystem) {
    if (!towerSystem) return;

    const scale = CONFIG.HEALTH_BAR_RENDER_SCALE ?? 1;
    const barWidth = 40 * scale;
    const barHeight = 4 * scale;
    const barGap = 2 * scale;
    const baseLift = 8 * scale;
    const stackStep = barHeight + barGap;

    const towers = towerSystem.getAllTowers();
    for (let i = 0; i < towers.length; i++) {
      const tower = towers[i];
      if (this._isTowerSpritePickedUp(tower)) continue;
      const rawHealth = tower.health || 0;
      const rawMax = tower.maxHealth || getTowerBaseHealth(tower.type);
      const sh = tower.shield;
      const showHealth = rawHealth < rawMax;
      const showShield = !!(sh && sh.health > 0);
      if (!showHealth && !showShield) continue;

      const { x, y } = axialToPixel(tower.q, tower.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const anchorY = screenY + CONFIG.HEX_RADIUS * 0.7;
      const barX = screenX - barWidth / 2;
      const healthBarY = anchorY - baseLift;

      // Per-bar hints: shield uses shield max; health pins while shield absorbs.
      const tickSec = 0.12;
      const healthHintOpts = {
        ...this._towerHealthBarHintOpts(tower),
        clampUnitInterval: true,
      };
      const shieldHintOpts = {
        ...this._towerShieldBarHintOpts(tower),
        clampUnitInterval: true,
      };

      if (showHealth) {
        const targetPercent = Math.max(0, Math.min(1, rawHealth / Math.max(1, rawMax)));
        const fillPercent = Math.max(
          0,
          Math.min(
            1,
            this.getLinearAnimatedValue(
              `hp-tower-${tower.id}`,
              targetPercent,
              this.deltaTime || 0.016,
              tickSec,
              healthHintOpts
            )
          )
        );
        this._drawMapStatusBar(
          barX,
          healthBarY,
          barWidth,
          barHeight,
          fillPercent,
          getHealthBarFillColor(fillPercent),
          TOWER_MAP_STATUS_BAR_CORNER_RADIUS
        );
      }

      if (showShield) {
        const shieldBarY = healthBarY + (showHealth ? stackStep : 0);
        const targetPercent = Math.max(0, Math.min(1, sh.health / Math.max(1, sh.maxHealth)));
        const fillPercent = Math.max(
          0,
          Math.min(
            1,
            this.getLinearAnimatedValue(
              `hp-shield-${tower.id}`,
              targetPercent,
              this.deltaTime || 0.016,
              tickSec,
              shieldHintOpts
            )
          )
        );
        this._drawMapStatusBar(
          barX,
          shieldBarY,
          barWidth,
          barHeight,
          fillPercent,
          getShieldColorRgba(0.9),
          TOWER_MAP_STATUS_BAR_CORNER_RADIUS
        );
      }
    }
  }

  /**
   * Ancient Grove (town center) health only — after water and fire FX so bars stay readable.
   * @param {import('../systems/gridSystem.js').GridSystem} gridSystem
   */
  drawAncientGroveHealthBar(gridSystem) {
    if (!gridSystem || !this.gameState) return;

    const centerHex = gridSystem.getHex(0, 0);
    if (!centerHex || !centerHex.isTown || this._isGroveOutlineHeld()) return;

    const { x, y } = axialToPixel(0, 0);
    const screenX = x + this.offsetX;
    const screenY = y + this.offsetY;

    if (!this.isHexInViewport(screenX, screenY)) return;

    const currentHealth = Math.max(0, centerHex.townHealth || 0);
    const maxHealth = Math.max(1, centerHex.maxTownHealth || 1);
    const healthY = screenY + Math.max(18, CONFIG.HEX_RADIUS * 0.45) - 3;
    this.drawHealthBar(screenX, healthY, currentHealth, maxHealth, 51, 7.5, 'hp-grove', {
      cornerRadius: GROVE_MAP_HEALTH_BAR_CORNER_RADIUS,
      ...this._mapHealthBarHintOpts(0, 0, maxHealth),
    });
  }

  /**
   * Water tank health bars only (sprite pass does not draw bars — avoids water particle overlap).
   */
  drawWaterTankHealthBarsOverlay(waterTankSystem) {
    if (!waterTankSystem) return;

    waterTankSystem.getAllWaterTanks().forEach((tank) => {
      const pose = this._pickupThrowPose(tank);
      if (pose?.airborne) return;
      const { x, y } = axialToPixel(tank.q, tank.r);
      const screenX = (pose ? pose.x : x) + this.offsetX;
      const screenY = (pose ? pose.y : y) + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;

      const currentHealth = Math.max(0, tank.health || 0);
      const maxHealth = Math.max(1, tank.maxHealth || getWaterTankTypeConfig(tank.typeId).health);
      const healthLabelY = screenY + CONFIG.HEX_RADIUS * 0.6;
      if (currentHealth < maxHealth) {
        this.drawHealthBar(
          screenX,
          healthLabelY,
          currentHealth,
          maxHealth,
          CONFIG.HEX_RADIUS * 0.8,
          4,
          `hp-tank-${tank.id}`,
          this._mapHealthBarHintOpts(tank.q, tank.r, maxHealth)
        );
      }
    });
  }

  /**
   * Dig site health bars only.
   */
  drawDigSiteHealthBarsOverlay(digSiteSystem) {
    if (!digSiteSystem) return;

    digSiteSystem.getAllDigSites().forEach((site) => {
      const siteConfig = CONFIG.DIG_SITE_TYPES[site.type];
      if (!siteConfig) return;
      if (this._isMapItemEntranceHidden(site.id)) return;

      const { x, y } = axialToPixel(site.q, site.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;

      const currentHealth = Math.max(0, site.health || 0);
      const maxHealth = Math.max(1, site.maxHealth || siteConfig.health);
      const healthLabelY = screenY + CONFIG.HEX_RADIUS * 0.6;
      if (currentHealth < maxHealth) {
        this.drawHealthBar(
          screenX,
          healthLabelY,
          currentHealth,
          maxHealth,
          CONFIG.HEX_RADIUS * 0.8,
          4,
          `hp-dig-${site.id}`,
          this._mapHealthBarHintOpts(site.q, site.r, maxHealth, { waterProtects: true })
        );
      }
    });
  }

  /**
   * Burning vault health bars (standard RTS bar; matches other map objects after scaling).
   */
  drawBurningVaultHealthBarsOverlay(burningVaultSystem) {
    if (!burningVaultSystem) return;

    burningVaultSystem.getAllItems().forEach((item) => {
      if (!item.isActive || item.health >= item.maxHealth) return;

      const { x, y } = axialToPixel(item.q, item.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;

      const landY = this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      const healthLabelY = screenY + landY + CONFIG.HEX_RADIUS * 0.62;
      const currentHealth = Math.max(0, item.health || 0);
      const maxHealth = Math.max(1, item.maxHealth || 1);
      this.drawHealthBar(
        screenX,
        healthLabelY,
        currentHealth,
        maxHealth,
        CONFIG.HEX_RADIUS * 0.8,
        4,
        `hp-vault-${item.id}`,
        this._mapHealthBarHintOpts(item.q, item.r, maxHealth, { fireRefills: true })
      );
    });
  }

  /**
   * Dungeon flood progress bars — blue fill counts up as water floods the entrance.
   */
  drawDungeonEntranceHealthBarsOverlay(dungeonEntranceSystem) {
    if (!dungeonEntranceSystem) return;

    dungeonEntranceSystem.getAllItems().forEach((item) => {
      if (!item.isActive) return;
      const maxHealth = Math.max(1, item.maxHealth || 1);
      const remaining = Math.max(0, item.health || 0);
      const flooded = Math.max(0, maxHealth - remaining);
      if (flooded <= 0) return;

      const { x, y } = axialToPixel(item.q, item.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;

      const landY = this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      const healthLabelY = screenY + landY + CONFIG.HEX_RADIUS * 0.62;
      const scale = CONFIG.HEALTH_BAR_RENDER_SCALE ?? 1;
      let barWidth = CONFIG.HEX_RADIUS * 0.8 * scale;
      let barHeight = 4 * scale;
      const targetPercent = Math.max(0, Math.min(1, flooded / maxHealth));
      const hintOpts = {
        ...this._mapHealthBarHintOpts(item.q, item.r, maxHealth, { gaining: true }),
        clampUnitInterval: true,
      };
      const fillPercent = Math.max(
        0,
        Math.min(
          1,
          this.getLinearAnimatedValue(
            `hp-dungeon-${item.id}`,
            targetPercent,
            this.deltaTime || 0.016,
            0.12,
            hintOpts
          )
        )
      );
      const barX = screenX - barWidth / 2;
      const barY = healthLabelY - 8 * scale;
      this._drawMapStatusBar(barX, barY, barWidth, barHeight, fillPercent, '#4FC3F7', 0);
    });
  }

  /**
   * Vortex health bars (remaining HP; same style as burning vaults / dig sites).
   */
  drawVortexHealthBarsOverlay(vortexSystem) {
    if (!vortexSystem) return;

    vortexSystem.getAllItems().forEach((item) => {
      if (!item.isActive || item.health >= item.maxHealth) return;

      const { screenX, screenY } = this.getVortexVisualScreenPos(item);
      if (!this.isHexInViewport(screenX, screenY)) return;

      const landY = this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      const healthLabelY = screenY + landY + CONFIG.HEX_RADIUS * 0.62;
      const currentHealth = Math.max(0, item.health || 0);
      const maxHealth = Math.max(1, item.maxHealth || 1);
      // Water-only: vortex self-DPS must never seed a fake drain on the shared HP key.
      // Omit hint when rate is briefly 0 (jet gaps) so residual coast survives the tick window.
      this.drawHealthBar(
        screenX,
        healthLabelY,
        currentHealth,
        maxHealth,
        CONFIG.HEX_RADIUS * 0.8,
        4,
        `hp-vortex-${item.id}`,
        this._mapHealthBarHintOpts(item.q, item.r, maxHealth, { waterOnly: true })
      );
    });
  }

  /**
   * Temp power-ups, mystery boxes, artifacts, and currency pickups — HP bars only (after particles).
   * @param {object} gameState
   */
  drawCollectibleMapItemHealthBarsOverlay(gameState) {
    if (!gameState) return;

    const labelY = (screenY, item) =>
      screenY + this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs) + CONFIG.HEX_RADIUS * 0.6;

    const drawOne = (item, q, r, keyPrefix) => {
      const { x, y } = axialToPixel(q, r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;
      const maxHealth = Math.max(1, item.maxHealth);
      this.drawHealthBar(
        screenX,
        labelY(screenY, item),
        Math.max(0, item.health),
        maxHealth,
        CONFIG.HEX_RADIUS * 0.8,
        4,
        `${keyPrefix}-${item.id}`,
        this._mapHealthBarHintOpts(q, r, maxHealth)
      );
    };

    if (gameState.tempPowerUpItemSystem) {
      gameState.tempPowerUpItemSystem.getAllItems().forEach((item) => {
        if (!item.isActive || item.health >= item.maxHealth) return;
        if (this._pickupThrowPose(item)?.airborne) return;
        drawOne(item, item.q, item.r, 'hp-temp');
      });
    }

    if (gameState.hexalonSampleSystem) {
      gameState.hexalonSampleSystem.getAllItems().forEach((item) => {
        if (!item.isActive || item.health >= item.maxHealth) return;
        drawOne(item, item.q, item.r, 'hp-hexalon');
      });
    }

    if (gameState.mysteryItemSystem) {
      gameState.mysteryItemSystem.getAllItems().forEach((item) => {
        if (!item.isActive || item.health >= item.maxHealth) return;
        if (this._heroThrowPose(item)?.airborne) return;
        drawOne(item, item.q, item.r, 'hp-mystery');
      });
    }

    if (gameState.artifactSystem) {
      gameState.artifactSystem.getAllItems().forEach((item) => {
        if (!item.isActive || item.health >= item.maxHealth) return;
        if (!getArtifactById(item.artifactId)) return;
        drawOne(item, item.q, item.r, 'hp-artifact');
      });
    }

    if (gameState.currencyItemSystem) {
      gameState.currencyItemSystem.getAllItems().forEach((item) => {
        if (!item.isActive || item.health >= item.maxHealth) return;
        if (this._pickupThrowPose(item)) return;
        drawOne(item, item.q, item.r, 'hp-currency');
      });
    }
  }

  /**
   * Draw every map health bar after water and fire particles so FX never obscure HP (grove, towers, items).
   * @param {object} gameState
   */
  drawAllWorldHealthBarsAfterParticles(gameState) {
    if (!gameState) return;
    if (gameState.gridSystem) {
      this.drawAncientGroveHealthBar(gameState.gridSystem);
    }
    if (gameState.waterTankSystem) {
      this.drawWaterTankHealthBarsOverlay(gameState.waterTankSystem);
    }
    if (gameState.digSiteSystem) {
      this.drawDigSiteHealthBarsOverlay(gameState.digSiteSystem);
    }
    this.drawCollectibleMapItemHealthBarsOverlay(gameState);
    if (gameState.burningVaultSystem) {
      this.drawBurningVaultHealthBarsOverlay(gameState.burningVaultSystem);
    }
    if (gameState.dungeonEntranceSystem) {
      this.drawDungeonEntranceHealthBarsOverlay(gameState.dungeonEntranceSystem);
    }
    if (gameState.vortexSystem) {
      this.drawVortexHealthBarsOverlay(gameState.vortexSystem);
    }
    if (gameState.towerSystem) {
      this.drawAllTowerHealthBars(gameState.towerSystem);
    }
  }

  /**
   * Update all fire particles
   * @param {number} deltaTime - Time elapsed since last frame
   */
  updateAllFireParticles(deltaTime) {
    if (this.fireParticles.size === 0) return;
    for (const explosionId of this.fireParticles.keys()) {
      this.updateFireParticles(explosionId, deltaTime);
      const particles = this.fireParticles.get(explosionId);
      if (!particles || particles.length === 0) {
        this.fireParticles.delete(explosionId);
      }
    }
  }

  /**
   * Draw all fire particles (highest z-index, after water particles)
   */
  drawAllFireParticles() {
    if (this.fireParticles.size === 0) return;
    for (const explosionId of this.fireParticles.keys()) {
      this.drawFireParticles(explosionId);
    }
  }

  /**
   * Temp power-ups tossed out of a burning vault, drawn above map sprites.
   * @param {TempPowerUpItemSystem} tempPowerUpItemSystem
   */
  drawVaultThrownTempPowerUps(tempPowerUpItemSystem) {
    this.drawTempPowerUpItems(tempPowerUpItemSystem, { thrownPass: true });
  }

  /**
   * Draw all temporary power-up items
   * @param {TempPowerUpItemSystem} tempPowerUpItemSystem - The temporary power-up item system
   * @param {{ thrownPass?: boolean }} [options] - thrownPass draws only in-flight vault throws
   */
  drawTempPowerUpItems(tempPowerUpItemSystem, options = {}) {
    if (!tempPowerUpItemSystem) return;

    if (options.thrownPass) {
      this._drawTempPowerUpItemSprites(tempPowerUpItemSystem, true);
      return;
    }
    
    // Draw power-up activation animations
    const now = Date.now();
    this.powerUpActivations = this.powerUpActivations.filter(activation => {
      const elapsed = now - activation.startTime;
      const progress = Math.min(elapsed / activation.duration, 1);
      
      if (progress >= 1) {
        return false; // Remove completed animations
      }
      
      // Draw expanding ring animation
      const { x, y } = axialToPixel(activation.q, activation.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      
      // Multiple expanding rings
      const numRings = 3;
      for (let i = 0; i < numRings; i++) {
        const ringProgress = (progress - (i * 0.2)) * 1.5; // Stagger rings
        if (ringProgress > 0 && ringProgress < 1) {
          const scale = 0.5 + ringProgress * 2.5; // Scale from 0.5x to 3x
          const alpha = 1 - ringProgress; // Fade out
          
          this.ctx.save();
          this.ctx.translate(screenX, screenY);
          this.ctx.globalAlpha = alpha * 0.6;
          this.ctx.strokeStyle = '#6BA6FF'; // Bright blue (closer to white)
          this.ctx.lineWidth = 3;
          this.ctx.beginPath();
          this.ctx.arc(0, 0, CONFIG.HEX_RADIUS * scale, 0, Math.PI * 2);
          this.ctx.stroke();
          this.ctx.restore();
        }
      }
      
      // Draw pulsing hex glow
      const glowIntensity = Math.sin(progress * Math.PI * 4) * 0.5 + 0.5; // Pulse 4 times
      this.ctx.save();
      this.ctx.translate(screenX, screenY);
      this.ctx.globalAlpha = glowIntensity * 0.4;
      this.ctx.fillStyle = '#6BA6FF'; // Bright blue (closer to white)
      this.ctx.beginPath();
      const vertices = getHexVertices(CONFIG.HEX_RADIUS * (1 + progress * 0.5));
      this.ctx.moveTo(vertices[0].x, vertices[0].y);
      for (let i = 1; i < vertices.length; i++) {
        this.ctx.lineTo(vertices[i].x, vertices[i].y);
      }
      this.ctx.closePath();
      this.ctx.fill();
      this.ctx.restore();
      
      return true; // Keep active animations
    });
    
    this._drawTempPowerUpItemSprites(tempPowerUpItemSystem, false);
  }

  /**
   * @param {TempPowerUpItemSystem} tempPowerUpItemSystem
   * @param {boolean} thrownPass
   */
  _drawTempPowerUpItemSprites(tempPowerUpItemSystem, thrownPass) {
    const items = tempPowerUpItemSystem.getAllItems();
    
    items.forEach(item => {
      if (!item.isActive) return;

      const pose = this._pickupThrowPose(item);
      if (pose?.heroToss && pose.airborne) return;
      if (thrownPass) {
        if (!pose) return;
      } else if (pose) {
        return;
      }
      
      const dest = axialToPixel(item.q, item.r);
      const worldX = pose ? pose.x : dest.x;
      const worldY = pose ? pose.y : dest.y;
      const screenX = worldX + this.offsetX;
      const screenY = worldY + this.offsetY;
      
      if (thrownPass && !this.isHexInViewport(screenX, screenY, pose?.airborne ? CONFIG.HEX_RADIUS * 3 : 0)) {
        return;
      }
      
      // Check if item hex is on fire
      const itemHex = this.gameState?.gridSystem?.getHex(item.q, item.r);
      const isItemOnFire = itemHex && itemHex.isBurning;
      
      // Check if item is being hit by water (health ticking down)
      const isBeingHitByWater = itemHex && itemHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals();
      
      if (!pose?.airborne) {
        this._strokeMapHexBorder(dest.x + this.offsetX, dest.y + this.offsetY, itemHex, 1);
      }
      
      // Draw power-up item icon
      this.ctx.save();
      const landY = pose ? 0 : this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      this.ctx.translate(screenX, screenY + landY);
      
      // Get power-up config for icon
      const itemConfig = CONFIG.TEMP_POWER_UP_ITEMS[item.powerUpId];
      const powerUpConfig = CONFIG.POWER_UPS[item.powerUpId];
      if (!itemConfig && !powerUpConfig) {
        this.ctx.restore();
        return;
      }
      
      // Get power-up graphic filename
      const graphicFilename = getPowerUpGraphicFilename(item.powerUpId);
      
      if (graphicFilename) {
        // Load and draw power-up sprite
        let powerUpSprite = this.powerUpSprites.get(graphicFilename);
        
        if (!powerUpSprite) {
          // Create and load new image
          powerUpSprite = new Image();
          powerUpSprite.onload = () => {
            // Image loaded successfully
          };
          powerUpSprite.onerror = () => {
            console.warn(`Power-up sprite not found: ${graphicFilename}`);
          };
          powerUpSprite.src = `assets/images/power_ups/${graphicFilename}`;
          this.powerUpSprites.set(graphicFilename, powerUpSprite);
        }
        
        // Draw power-up graphic if loaded
        if (powerUpSprite.complete && powerUpSprite.naturalWidth > 0) {
          // Size the sprite to fit nicely in the hex (50% larger, then reduced by 15%)
          const spriteSize = CONFIG.HEX_RADIUS * 0.8 * 1.5 * 0.85;
          const spriteWidth = spriteSize;
          const spriteHeight = (powerUpSprite.naturalHeight / powerUpSprite.naturalWidth) * spriteWidth;

          if (pose?.ghosts?.length) {
            for (let g = 0; g < pose.ghosts.length; g++) {
              const ghost = pose.ghosts[g];
              this.ctx.save();
              this.ctx.translate(ghost.x - pose.x, ghost.y - pose.y);
              if (ghost.rotation) this.ctx.rotate(ghost.rotation);
              if (ghost.scale != null && ghost.scale !== 1) this.ctx.scale(ghost.scale, ghost.scale);
              this.ctx.globalAlpha = ghost.alpha ?? 0.2;
              this.ctx.imageSmoothingEnabled = true;
              this.ctx.imageSmoothingQuality = 'high';
              this.ctx.drawImage(
                powerUpSprite,
                -spriteWidth / 2,
                -spriteHeight / 2,
                spriteWidth,
                spriteHeight
              );
              this.ctx.restore();
            }
          }

          if (pose?.rotation) this.ctx.rotate(pose.rotation);
          if (pose?.scale != null && pose.scale !== 1) this.ctx.scale(pose.scale, pose.scale);
          if (pose?.alpha != null && pose.alpha !== 1) this.ctx.globalAlpha = pose.alpha;

          // Electric blue shimmer on all map power-ups
          this.drawTreasureShimmerAura(spriteWidth, spriteHeight, item.id || item.powerUpId, {
            palette: 'blue',
            scale: 1.15,
          });

          // Flash opacity if being hit by water (aura stays bright)
          if (isBeingHitByWater && !pose?.airborne) {
            // Create a flashing effect by alternating between full and reduced opacity
            const flashTime = (performance.now() / 1000) * 3.0; // 3 flashes per second
            const flashValue = (Math.sin(flashTime) + 1) / 2; // 0 to 1
            this.ctx.globalAlpha = 0.5 + flashValue * 0.5; // Fade between 0.5 and 1.0
          }
          
          this.ctx.imageSmoothingEnabled = true;
          this.ctx.imageSmoothingQuality = 'high';
          this.ctx.drawImage(
            powerUpSprite,
            -spriteWidth / 2,
            -spriteHeight / 2,
            spriteWidth,
            spriteHeight
          );
          this.ctx.imageSmoothingEnabled = false; // Restore default for other sprites
          this.ctx.imageSmoothingQuality = 'low';
          
          if (isBeingHitByWater && !pose?.airborne) {
            this.ctx.globalAlpha = 1.0;
          }
        }
      } else {
        if (pose?.rotation) this.ctx.rotate(pose.rotation);
        if (pose?.scale != null && pose.scale !== 1) this.ctx.scale(pose.scale, pose.scale);
        if (pose?.alpha != null && pose.alpha !== 1) this.ctx.globalAlpha = pose.alpha;
        // Fallback when no graphic available
        // Flash icon color if being hit by water
        const baseIconColor = '#6BA6FF'; // Bright blue color for power-up items (closer to white)
        const iconColor = isBeingHitByWater ? this.getFlashingColor(baseIconColor, CONFIG.COLOR_TOWER, 3.0) : baseIconColor;
        
        // Draw icon background circle
        this.ctx.fillStyle = iconColor;
        this.ctx.strokeStyle = '#4A7BC8'; // Darker blue border
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.arc(0, 0, CONFIG.HEX_RADIUS * 0.4, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.stroke();
        
        // Draw power-up initial (first letter of name)
        const fallbackChar = (itemConfig?.name || powerUpConfig?.name || '?').charAt(0);
        this.ctx.font = `bold ${CONFIG.HEX_RADIUS * 0.6}px Exo 2, sans-serif`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillStyle = '#000';
        this.ctx.fillText(fallbackChar, 0, 0);
      }
      
      // HP bar: drawCollectibleMapItemHealthBarsOverlay()

      this.ctx.restore();
    });
  }

  /**
   * Slow shimmer aura drawn behind valuable map pickups (gifts / artifacts).
   * Soft radial bloom + rotating light rays + rim sparkles.
   * @param {number} spriteW
   * @param {number} spriteH
   * @param {string} [seedKey] - per-item phase offset so items don't sync-lock
   * @param {{ palette?: 'gold'|'fuchsia', scale?: number }} [options]
   */
  drawTreasureShimmerAura(spriteW, spriteH, seedKey = '', options = {}) {
    paintTreasureShimmerAura(this.ctx, spriteW, spriteH, seedKey, options);
  }

  /**
   * Draw mystery items on the map
   * @param {MysteryItemSystem} mysteryItemSystem - The mystery item system
   */
  drawMysteryItems(mysteryItemSystem) {
    if (!mysteryItemSystem) return;
    
    const items = mysteryItemSystem.getAllItems();
    
    items.forEach(item => {
      if (!item.isActive) return;

      const pose = this._heroThrowPose(item);
      if (pose?.airborne) return;

      const dest = axialToPixel(item.q, item.r);
      const worldX = pose ? pose.x : dest.x;
      const worldY = pose ? pose.y : dest.y;
      const screenX = worldX + this.offsetX;
      const screenY = worldY + this.offsetY;
      const destScreenX = dest.x + this.offsetX;
      const destScreenY = dest.y + this.offsetY;
      
      // Check if item hex is on fire
      const itemHex = this.gameState?.gridSystem?.getHex(item.q, item.r);
      const isItemOnFire = itemHex && itemHex.isBurning;
      
      // Check if item is being hit by water (health ticking down)
      const isBeingHitByWater = itemHex && itemHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals();
      
      this._strokeMapHexBorder(destScreenX, destScreenY, itemHex, 1);
      
      // Draw mystery item sprite
      this.ctx.save();
      const mysteryLandY = pose ? 0 : this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      this.ctx.translate(screenX, screenY + mysteryLandY);
      if (pose?.rotation) this.ctx.rotate(pose.rotation);
      const poseScaleX = (pose?.scale ?? 1) * (pose?.scaleX ?? 1);
      const poseScaleY = (pose?.scale ?? 1) * (pose?.scaleY ?? 1);
      if (poseScaleX !== 1 || poseScaleY !== 1) this.ctx.scale(poseScaleX, poseScaleY);
      
      // Get mystery item config
      const itemConfig = CONFIG.MYSTERY_ITEMS[item.itemId];
      if (!itemConfig) {
        this.ctx.restore();
        return;
      }
      
      const mysterySprite = this.getItemSprite(itemConfig.sprite);
      
      // Draw mystery item graphic if loaded
      if (mysterySprite.complete && mysterySprite.naturalWidth > 0) {
        // Size the sprite to fit nicely in the hex (doubled size)
        const spriteSize = CONFIG.HEX_RADIUS * 1.6;
        const spriteWidth = spriteSize;
        const spriteHeight = (mysterySprite.naturalHeight / mysterySprite.naturalWidth) * spriteWidth;

        // Green shimmer aura behind the gift (matches bonus items that drop from them)
        this.drawTreasureShimmerAura(spriteWidth, spriteHeight, item.id || item.itemId, {
          palette: 'green',
          scale: 1.15,
        });

        // Flash sprite opacity if being hit by water (aura stays bright)
        if (isBeingHitByWater) {
          const flashTime = (performance.now() / 1000) * 3.0;
          const flashValue = (Math.sin(flashTime) + 1) / 2;
          this.ctx.globalAlpha = 0.5 + flashValue * 0.5;
        }
        
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(
          mysterySprite,
          -spriteWidth / 2,
          -spriteHeight / 2,
          spriteWidth,
          spriteHeight
        );
        this.ctx.imageSmoothingEnabled = false; // Restore default for other sprites
        this.ctx.imageSmoothingQuality = 'low';
        
        if (isBeingHitByWater) {
          this.ctx.globalAlpha = 1.0;
        }
      }
      
      // HP bar: drawCollectibleMapItemHealthBarsOverlay()

      this.ctx.restore();
    });
  }

  /**
   * Draw artifact map pickups (timed; collected with water like mystery boxes).
   * @param {import('../systems/artifactSystem.js').ArtifactSystem} artifactSystem
   */
  drawArtifacts(artifactSystem) {
    if (!artifactSystem) return;

    const items = artifactSystem.getAllItems();

    items.forEach((item) => {
      if (!item.isActive) return;

      const { x, y } = axialToPixel(item.q, item.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;

      const itemHex = this.gameState?.gridSystem?.getHex(item.q, item.r);
      const isBeingHitByWater = itemHex && itemHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals();

      this._strokeMapHexBorder(screenX, screenY, itemHex, 1);

      const def = getArtifactById(item.artifactId);
      if (!def) return;

      this.ctx.save();
      const artifactLandY = this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      this.ctx.translate(screenX, screenY + artifactLandY);

      const artSprite = this._getCachedImage(
        this.itemSprites,
        `artifact:${def.sprite}`,
        `assets/images/artifacts/${def.sprite}`,
      );

      if (artSprite.complete && artSprite.naturalWidth > 0) {
        const spriteWidth = getArtifactMapSpriteSize();
        const spriteHeight = (artSprite.naturalHeight / artSprite.naturalWidth) * spriteWidth;

        // Electric fuchsia shimmer — same motion as gifts, +20% size
        this.drawTreasureShimmerAura(spriteWidth, spriteHeight, item.id || item.artifactId, {
          palette: 'fuchsia',
          scale: 1.2,
        });

        if (isBeingHitByWater) {
          const flashTime = (performance.now() / 1000) * 3.0;
          const flashValue = (Math.sin(flashTime) + 1) / 2;
          this.ctx.globalAlpha = 0.5 + flashValue * 0.5;
        }

        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(
          artSprite,
          -spriteWidth / 2,
          -spriteHeight / 2,
          spriteWidth,
          spriteHeight,
        );
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.imageSmoothingQuality = 'low';

        if (isBeingHitByWater) {
          this.ctx.globalAlpha = 1.0;
        }
      }

      // Countdown: quoted "Exo 2" + scale (halved vs prior 1.28 for legibility without dominating the hex)
      const tSec = Math.max(0, Math.ceil(item.timeLeftSeconds ?? 0));
      const tLabel = String(tSec);
      const ty = -CONFIG.HEX_RADIUS * 0.92 + 15;
      const fontPx = Math.max(20, Math.round(CONFIG.HEX_RADIUS * 0.68));
      this.ctx.save();
      this.ctx.translate(0, ty);
      const countScale = 0.64 * 0.9; // artifact map timer ~10% smaller than prior
      this.ctx.scale(countScale, countScale);
      this.ctx.font = `bold ${fontPx}px "Exo 2", sans-serif`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'bottom';
      this.ctx.lineWidth = Math.max(2.5, Math.round(fontPx * 0.14));
      this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
      this.ctx.strokeText(tLabel, 0, 0);
      this.ctx.fillStyle = tSec <= 3 ? '#FF3B30' : '#FFFFFF';
      this.ctx.fillText(tLabel, 0, 0);
      this.ctx.restore();

      // HP bar: drawCollectibleMapItemHealthBarsOverlay()

      this.ctx.restore();
    });

    this._drawHintedArtifactGhost();
  }

  /**
   * The first-artifact tip points at the hex after the pickup is gone.
   * Draw that artifact there until the tip moves on, so the arrow is not aimed at an empty hex.
   */
  _drawHintedArtifactGhost() {
    const ghost = this.gameState?.hintSystem?.hintedMapArtifact?.();
    if (!ghost) return;

    const { x, y } = axialToPixel(ghost.q, ghost.r);
    const screenX = x + this.offsetX;
    const screenY = y + this.offsetY;
    const itemHex = this.gameState?.gridSystem?.getHex(ghost.q, ghost.r);
    this._strokeMapHexBorder(screenX, screenY, itemHex, 1);

    const def = getArtifactById(ghost.artifactId);
    if (!def?.sprite) return;

    const artSprite = this._getCachedImage(
      this.itemSprites,
      `artifact:${def.sprite}`,
      `assets/images/artifacts/${def.sprite}`,
    );
    if (!artSprite.complete || artSprite.naturalWidth <= 0) return;

    const spriteWidth = getArtifactMapSpriteSize();
    const spriteHeight = (artSprite.naturalHeight / artSprite.naturalWidth) * spriteWidth;

    this.ctx.save();
    this.ctx.translate(screenX, screenY);
    this.drawTreasureShimmerAura(spriteWidth, spriteHeight, ghost.artifactId, {
      palette: 'fuchsia',
      scale: 1.2,
    });
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(
      artSprite,
      -spriteWidth / 2,
      -spriteHeight / 2,
      spriteWidth,
      spriteHeight,
    );
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.imageSmoothingQuality = 'low';
    this.ctx.restore();
  }

  /**
   * Draw Burning Vault map objects (high HP; water drains, fire restores until opened).
   * @param {import('../systems/burningVaultSystem.js').BurningVaultSystem} burningVaultSystem
   */
  drawBurningVaults(burningVaultSystem) {
    if (!burningVaultSystem) return;

    const items = burningVaultSystem.getAllItems();

    items.forEach((item) => {
      if (!item.isActive) return;
      const spriteKey = item.kind === 'crate'
        ? (CONFIG.BURNING_CRATE?.sprite || 'burning_crate.png')
        : item.kind === 'chest'
          ? (CONFIG.BURNING_CHEST?.sprite || 'burning_chest.png')
          : (CONFIG.BURNING_VAULT?.sprite || 'burning_vault.png');

      const { x, y } = axialToPixel(item.q, item.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;

      if (!this.isHexInViewport(screenX, screenY)) return;

      const itemHex = this.gameState?.gridSystem?.getHex(item.q, item.r);
      const { isBurning: isVaultOnFire, isSprayed: isBeingHitByWater } = this._drawHexBorderDigSiteStyle(
        screenX,
        screenY,
        itemHex
      );

      const vaultSprite = this.getItemSprite(spriteKey);

      if (vaultSprite.complete && vaultSprite.naturalWidth > 0) {
        this.ctx.save();
        const vaultLandY = this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
        this.ctx.translate(screenX, screenY + vaultLandY);

        this._setCtxGlobalAlphaDigSiteStyleItemPulse(this.ctx, isVaultOnFire, isBeingHitByWater);

        const spriteSize = getBurningContainerMapSpriteSize(item.kind);
        const spriteWidth = spriteSize;
        const spriteHeight = (vaultSprite.naturalHeight / vaultSprite.naturalWidth) * spriteWidth;

        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(
          vaultSprite,
          -spriteWidth / 2,
          -spriteHeight / 2,
          spriteWidth,
          spriteHeight
        );
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.imageSmoothingQuality = 'low';

        this._resetCtxGlobalAlphaAfterDigSiteStyleItemPulse(this.ctx, isVaultOnFire, isBeingHitByWater);

        // Health bar drawn in drawAllWorldHealthBarsAfterParticles()

        this.ctx.restore();
      }
    });
  }

  /**
   * Tesla / static discharge from burning vaults to towers currently spraying them.
   * Not part of water visibility — bolts stay full bright.
   * Distinct from sky lightning: point-to-point streamers, persistent jitter.
   * Technique: dual-rate noise filaments (classic 2D tesla / Clash-style zap) with an
   * additive glow ribbon, jagged cores, forks, endpoint coronas, and traveling sparks.
   * Geometry is generated into reused Float32Arrays — no per-frame allocations.
   */
  drawBurningVaultZaps() {
    const links = this.gameState?.burningVaultSystem?.getActiveZapLinks?.();
    if (!links || links.length === 0) return;
    const vaultZap = Number(CONFIG.BURNING_VAULT?.targetingTowerDamagePerSecond) || 0;
    const chestZap = Number(CONFIG.BURNING_CHEST?.targetingTowerDamagePerSecond) || 0;
    const crateZap = Number(CONFIG.BURNING_CRATE?.targetingTowerDamagePerSecond) || 0;
    if (vaultZap <= 0 && chestZap <= 0 && crateZap <= 0) return;

    this._flushGlRun();
    const ctx = this.ctx;
    const hexR = CONFIG.HEX_RADIUS || 40;
    const simplified = this.isSimplifiedFireVisualsEnabled();
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const coarseBucket = Math.floor(nowMs / 36);
    const fineBucket = Math.floor(nowMs / 14);
    const nowSec = nowMs * 0.001;
    const vaultSys = this.gameState.burningVaultSystem;

    const crateGlowSprite = this._getFxGlowSprite(255, 252, 236, 255, 210, 64, 230, 175, 28, 'soft');
    const crateSparkSprite = this._getMapFxSparkSprite(240, 200, 50);
    const chestGlowSprite = this._getFxGlowSprite(244, 255, 250, 80, 220, 165, 24, 185, 120, 'soft');
    const chestSparkSprite = this._getMapFxSparkSprite(50, 200, 145);
    const vaultGlowSprite = this._getFxGlowSprite(255, 245, 252, 255, 72, 150, 255, 28, 82, 'soft');
    const vaultSparkSprite = this._getMapFxSparkSprite(255, 92, 148);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    for (let li = 0; li < links.length; li++) {
      const link = links[li];
      const vaultItem = vaultSys?.getItem?.(link.vaultId);
      const kind = burningZapKind(link.kind || vaultItem?.kind);
      const beamScale = burningZapBeamScale(kind);
      const zapRibbon = kind === 'crate' ? CRATE_ZAP_RIBBON : kind === 'chest' ? CHEST_ZAP_RIBBON : BURNING_VAULT_ZAP_RIBBON;
      const zapGlow = kind === 'crate' ? CRATE_ZAP_GLOW : kind === 'chest' ? CHEST_ZAP_GLOW : BURNING_VAULT_ZAP_GLOW;
      const zapMid = kind === 'crate' ? CRATE_ZAP_MID : kind === 'chest' ? CHEST_ZAP_MID : BURNING_VAULT_ZAP_MID;
      const zapHot = kind === 'crate' ? CRATE_ZAP_HOT : kind === 'chest' ? CHEST_ZAP_HOT : BURNING_VAULT_ZAP_HOT;
      const zapCore = kind === 'crate' ? CRATE_ZAP_CORE : kind === 'chest' ? CHEST_ZAP_CORE : BURNING_VAULT_ZAP_CORE;
      const zapFork = kind === 'crate' ? CRATE_ZAP_FORK : kind === 'chest' ? CHEST_ZAP_FORK : BURNING_VAULT_ZAP_FORK;
      const glowSprite = kind === 'crate' ? crateGlowSprite : kind === 'chest' ? chestGlowSprite : vaultGlowSprite;
      const sparkSprite = kind === 'crate' ? crateSparkSprite : kind === 'chest' ? chestSparkSprite : vaultSparkSprite;
      const vaultLandY = vaultItem
        ? this.getMapSpawnLandDropYOffsetMs(vaultItem.mysteryLandDropAtMs)
        : 0;

      const vPix = axialToPixel(link.vaultQ, link.vaultR);
      const tPix = axialToPixel(link.towerQ, link.towerR);
      const x0 = vPix.x + this.offsetX;
      const y0 = vPix.y + this.offsetY + vaultLandY - hexR * 0.12;
      const x1 = tPix.x + this.offsetX;
      const y1 = tPix.y + this.offsetY - 4;

      if (!this.isHexInViewport(x0, y0, hexR * 3) && !this.isHexInViewport(x1, y1, hexR * 3)) {
        continue;
      }

      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 8) continue;

      const inv = 1 / len;
      const px = -dy * inv;
      const py = dx * inv;
      const linkSeed = zapMix(
        (link.vaultQ * 73 + link.vaultR) | 0,
        (link.towerQ * 73 + link.towerR) | 0,
        0x5a17
      );
      const phase = (linkSeed % 1024) / 1024 * Math.PI * 2;
      const flickerRng = zapMulberry(zapMix(linkSeed, fineBucket, 0x11));
      let flicker = 0.68 + flickerRng() * 0.42;
      if (flickerRng() < 0.1) flicker *= 1.45;
      const beamFade = link.fade == null ? 1 : link.fade;
      if (beamFade <= 0.02) continue;
      flicker *= beamFade;

      const jitterScale = kind === 'crate' ? 0.5 : kind === 'chest' ? 0.75 : 1;
      const bow = Math.sin(nowSec * 7.4 + phase) * Math.min(16, len * 0.07) * jitterScale;
      const mx = (x0 + x1) * 0.5 + px * bow;
      const my = (y0 + y1) * 0.5 + py * bow;

      ctx.globalAlpha = Math.min(1, 0.85 * flicker);

      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(mx, my, x1, y1);
      ctx.strokeStyle = zapRibbon;
      ctx.lineWidth = (simplified ? 8 : 14) * beamScale;
      ctx.stroke();

      const filamentCount = simplified ? 1 : 3;
      const basePts = simplified
        ? 6
        : Math.max(7, Math.min(10, 6 + Math.round(len / (hexR * 2.2))));

      for (let f = 0; f < filamentCount; f++) {
        const coarseRng = zapMulberry(zapMix(linkSeed, coarseBucket, f + 1));
        const fineRng = zapMulberry(zapMix(linkSeed, fineBucket, (f + 1) * 17));
        const amp = (f === 0 ? 11 : f === 1 ? 16 : 7) * (0.75 + coarseRng() * 0.5) * jitterScale;
        const crackle = (f === 2 ? 5.5 : 3.2) * jitterScale;
        const filBow = bow * (f === 1 ? -0.85 : 0.55 + f * 0.2);
        const count = this._fillZapFilament(
          x0, y0, x1, y1, basePts + (f === 1 ? 1 : 0),
          amp, crackle, filBow, coarseRng, fineRng
        );

        const widthScale = f === 0 ? 1 : f === 1 ? 0.72 : 0.48;
        if (!simplified) {
          this._strokeZapPoly(ctx, this._zapPtX, this._zapPtY, count, 9 * widthScale * beamScale, zapGlow);
        }
        this._strokeZapPoly(ctx, this._zapPtX, this._zapPtY, count, 4.2 * widthScale * beamScale, zapMid);
        this._strokeZapPoly(ctx, this._zapPtX, this._zapPtY, count, 2.15 * widthScale * beamScale, zapHot);
        this._strokeZapPoly(ctx, this._zapPtX, this._zapPtY, count, 1.05 * widthScale * beamScale, zapCore);

        if (!simplified && f < 2 && coarseRng() > 0.38) {
          const forkCount = this._fillZapFork(
            this._zapPtX, this._zapPtY, count, px, py, coarseRng, fineRng, jitterScale
          );
          if (forkCount > 1) {
            this._strokeZapPoly(ctx, this._zapForkX, this._zapForkY, forkCount, 2.4 * beamScale, zapMid);
            this._strokeZapPoly(ctx, this._zapForkX, this._zapForkY, forkCount, 1.05 * beamScale, zapFork);
          }
        }
      }

      const coronaPulse = 0.82 + Math.sin(nowSec * 16 + phase) * 0.18;
      const srcR = hexR * (0.72 + coronaPulse * 0.22) * flicker;
      ctx.globalAlpha = Math.min(1, 0.7 * flicker);
      ctx.drawImage(
        glowSprite.canvas,
        x0 - srcR, y0 - srcR, srcR * 2, srcR * 2
      );
      const hitR = hexR * (0.42 + coronaPulse * 0.16) * flicker;
      ctx.globalAlpha = Math.min(1, 0.85 * flicker);
      ctx.drawImage(
        glowSprite.canvas,
        x1 - hitR, y1 - hitR, hitR * 2, hitR * 2
      );

      const sparkR = hexR * 0.22;
      ctx.globalAlpha = Math.min(1, 0.95 * flicker);
      ctx.drawImage(
        sparkSprite.canvas,
        x0 - sparkR * 0.7, y0 - sparkR * 0.7, sparkR * 1.4, sparkR * 1.4
      );
      ctx.drawImage(
        sparkSprite.canvas,
        x1 - sparkR * 0.55, y1 - sparkR * 0.55, sparkR * 1.1, sparkR * 1.1
      );

      if (!simplified) {
        const impactSparks = 3;
        const impactRng = zapMulberry(zapMix(linkSeed, Math.floor(nowMs / 48), 0xC0));
        for (let s = 0; s < impactSparks; s++) {
          const ang = impactRng() * Math.PI * 2;
          const dist = 4 + impactRng() * hexR * 0.42;
          const sx = x1 + Math.cos(ang) * dist;
          const sy = y1 + Math.sin(ang) * dist;
          const sr = sparkR * (0.45 + impactRng() * 0.4);
          ctx.globalAlpha = Math.min(1, (0.45 + impactRng() * 0.5) * flicker);
          ctx.drawImage(sparkSprite.canvas, sx - sr, sy - sr, sr * 2, sr * 2);
        }

        const travelT = (nowSec * 2.35 + (linkSeed % 1000) / 1000) % 1;
        const travelEnv = Math.sin(travelT * Math.PI);
        const tx = x0 + dx * travelT + px * bow * Math.sin(travelT * Math.PI);
        const ty = y0 + dy * travelT + py * bow * Math.sin(travelT * Math.PI);
        const tr = sparkR * (0.7 + travelEnv * 0.5);
        ctx.globalAlpha = Math.min(1, (0.55 + travelEnv * 0.4) * flicker);
        ctx.drawImage(sparkSprite.canvas, tx - tr, ty - tr, tr * 2, tr * 2);

        ctx.globalAlpha = Math.min(1, 0.9 * flicker);
        ctx.strokeStyle = zapCore;
        ctx.lineWidth = 1.35 * beamScale;
        const star = 5 + flickerRng() * 4;
        const starJ = (flickerRng() - 0.5) * 3;
        ctx.beginPath();
        ctx.moveTo(x1 - star, y1 + starJ);
        ctx.lineTo(x1 + star, y1 - starJ);
        ctx.moveTo(x1 + starJ, y1 - star);
        ctx.lineTo(x1 - starJ, y1 + star);
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  /**
   * Lateral offset of one heal-vine cord. The sine envelope is 0 at both ends,
   * so the cords leave the sixagon together and meet again on the tower.
   * @returns {number}
   */
  _vineLateral(t, nowSec, phase, cordPhase, amp) {
    const env = Math.sin(t * Math.PI);
    const sway = Math.sin(nowSec * 1.35 + phase) * 0.28;
    const braid = Math.sin(t * Math.PI * 3 + nowSec * 2.05 + cordPhase) * 0.55;
    const curl = Math.sin(t * Math.PI * 6.2 + nowSec * 0.8 + cordPhase * 1.37) * 0.12;
    return (sway + braid + curl) * amp * env;
  }

  /**
   * Soft healing vines between two map points (shared by Sixagon and Hexelixir).
   * @param {Array<{ q: number, r: number, towerQ: number, towerR: number, fade?: number }>} links
   * @param {{ cordColors: string[], bodyGlow: number[], sapGlow: number[], spark: number[] }} palette
   */
  _drawHealVineLinks(links, palette) {
    if (!links || links.length === 0) return;

    const ctx = this.ctx;
    const hexR = CONFIG.HEX_RADIUS || 40;
    const simplified = this.isSimplifiedWaterVisualsEnabled();

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const nowSec = nowMs * 0.001;
    const xs = this._vinePtX;
    const ys = this._vinePtY;
    const cordOrder = simplified ? [1, 3] : [0, 2, 4, 1, 3];
    const cordColors = palette.cordColors;
    const bodyGlow = this._getFxGlowSprite(...palette.bodyGlow, 'soft');
    const sapGlow = this._getFxGlowSprite(...palette.sapGlow, 'soft');
    const sparkSprite = this._getMapFxSparkSprite(...palette.spark);
    const sparkAltSprite = palette.sparkAlt
      ? this._getMapFxSparkSprite(...palette.sparkAlt)
      : null;
    const alternateSpark = !!palette.alternateSpark && !!sparkAltSprite;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let li = 0; li < links.length; li++) {
      const link = links[li];
      const sPix = axialToPixel(link.q, link.r);
      const tPix = axialToPixel(link.towerQ, link.towerR);
      const x0 = sPix.x + this.offsetX;
      const y0 = sPix.y + this.offsetY;
      const x1 = tPix.x + this.offsetX;
      const y1 = tPix.y + this.offsetY - 4;

      if (!this.isHexInViewport(x0, y0, hexR * 2) && !this.isHexInViewport(x1, y1, hexR * 2)) {
        continue;
      }

      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 8) continue;

      const inv = 1 / len;
      const px = -dy * inv;
      const py = dx * inv;
      const amp = Math.min(hexR * 0.34, Math.max(6, len * 0.05));
      const linkFade = link.fade == null ? 1 : link.fade;
      if (linkFade <= 0.02) continue;
      const phase = ((link.q * 13 + link.r * 7 + link.towerQ * 3) % 628) * 0.01;
      const pts = simplified
        ? 8
        : Math.max(10, Math.min(xs.length, 12 + Math.round(len / (hexR * 2.2))));
      const last = pts - 1;

      if (!palette.skipLinkRootGlow) {
        const rootR = hexR * 0.42;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.38 * linkFade;
        ctx.drawImage(bodyGlow.canvas, x0 - rootR, y0 - rootR, rootR * 2, rootR * 2);
      }
      const gripR = hexR * 0.28;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5 * linkFade;
      ctx.drawImage(sapGlow.canvas, x1 - gripR, y1 - gripR, gripR * 2, gripR * 2);

      ctx.globalCompositeOperation = 'source-over';
      const cordWidthScale = palette.cordWidthScale || 1;
      for (let oi = 0; oi < cordOrder.length; oi++) {
        const c = cordOrder[oi];
        const cordPhase = VINE_CORD_PHASE[c];
        const cordAmp = amp * (0.55 + c * 0.14);
        const lineW = VINE_CORD_WIDTH[c] * cordWidthScale;
        xs[0] = x0;
        ys[0] = y0;
        for (let i = 1; i < last; i++) {
          const t = i / last;
          const lat = this._vineLateral(t, nowSec, phase, cordPhase, cordAmp);
          xs[i] = x0 + dx * t + px * lat;
          ys[i] = y0 + dy * t + py * lat;
        }
        xs[last] = x1;
        ys[last] = y1;

        if (palette.tintedOuterGlow || palette.tintedOuterGlowSubtle) {
          const subtle = !!palette.tintedOuterGlowSubtle;
          ctx.beginPath();
          ctx.moveTo(xs[0], ys[0]);
          for (let i = 1; i <= last; i++) ctx.lineTo(xs[i], ys[i]);
          ctx.strokeStyle = c % 2 === 0
            ? `rgba(90, 255, 120, ${subtle ? 0.06 : 0.14})`
            : `rgba(255, 60, 195, ${subtle ? 0.07 : 0.15})`;
          ctx.globalAlpha = (subtle ? 0.16 : 0.32) * linkFade;
          ctx.lineWidth = lineW * (subtle ? 1.28 : 1.7);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0]);
        for (let i = 1; i <= last; i++) ctx.lineTo(xs[i], ys[i]);
        ctx.strokeStyle = cordColors[c];
        ctx.globalAlpha = VINE_CORD_ALPHA[c] * linkFade;
        ctx.lineWidth = lineW;
        ctx.stroke();

        if (palette.softWhiteCore) {
          ctx.beginPath();
          ctx.moveTo(xs[0], ys[0]);
          for (let i = 1; i <= last; i++) ctx.lineTo(xs[i], ys[i]);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
          ctx.globalAlpha = 0.28 * linkFade;
          ctx.lineWidth = Math.max(1.5, lineW * 0.34);
          ctx.stroke();
        }
      }

      ctx.globalCompositeOperation = 'lighter';
      const flowN = simplified ? 6 : 22;
      const sapCanvas = sapGlow.canvas;
      const healthCanvas = bodyGlow.canvas;
      const sparkCanvas = sparkSprite.canvas;
      const sparkCanvasAlt = sparkAltSprite?.canvas || sparkCanvas;
      for (let f = 0; f < flowN; f++) {
        const cord = f % VINE_CORD_PHASE.length;
        const speed = 0.78 + (f % 5) * 0.16;
        const travelT = (nowSec * speed + f * 0.137 + phase * 0.11) % 1;
        const fade = Math.sin(travelT * Math.PI);
        if (fade < 0.04) continue;
        const lat = this._vineLateral(
          travelT, nowSec, phase, VINE_CORD_PHASE[cord], amp * (0.55 + cord * 0.14)
        );
        const side = ((f % 3) - 1) * (2.2 + (f % 2));
        const tx = x0 + dx * travelT + px * (lat + side);
        const ty = y0 + dy * travelT + py * (lat + side);
        const big = (f % 3) === 0;
        const tr = hexR * (big ? 0.2 : 0.1) * (0.6 + fade * 0.65);
        ctx.globalAlpha = Math.min(0.95, (big ? 0.7 : 0.92) * fade) * linkFade;
        const usePink = alternateSpark && (cord % 2 === 1);
        const sprite = big
          ? (usePink ? sapCanvas : healthCanvas)
          : (usePink ? sparkCanvasAlt : sparkCanvas);
        ctx.drawImage(sprite, tx - tr, ty - tr, tr * 2, tr * 2);
      }

      if (!simplified) {
        const pulseT = (nowSec * 0.62 + phase * 0.17) % 1;
        const pulseFade = Math.sin(pulseT * Math.PI);
        const plat = this._vineLateral(pulseT, nowSec, phase, VINE_CORD_PHASE[1], amp);
        const pr = hexR * 0.3 * (0.65 + pulseFade * 0.45);
        ctx.globalAlpha = 0.42 * pulseFade * linkFade;
        ctx.drawImage(
          sapCanvas,
          x0 + dx * pulseT + px * plat - pr,
          y0 + dy * pulseT + py * plat - pr,
          pr * 2,
          pr * 2
        );
      }

      const sparkN = simplified ? 3 : VINE_SPARK_T.length;
      for (let s = 0; s < sparkN; s++) {
        const t = VINE_SPARK_T[simplified ? s * 3 : s];
        const life = (nowSec * 0.85 + phase * 0.2 + s * 0.13) % 1;
        const fade = Math.sin(life * Math.PI);
        if (fade < 0.08) continue;
        const cord = s % VINE_CORD_PHASE.length;
        const lat = this._vineLateral(t, nowSec, phase, VINE_CORD_PHASE[cord], amp);
        const drift = (life - 0.5) * hexR * 0.22;
        const sx = x0 + dx * Math.min(0.98, t + life * 0.08) + px * lat + px * drift * 0.15;
        const sy = y0 + dy * Math.min(0.98, t + life * 0.08) + py * lat + py * drift * 0.15 - life * 6;
        const sr = hexR * 0.11 * (0.65 + fade);
        ctx.globalAlpha = Math.min(0.75, 0.7 * fade) * linkFade;
        const sparkUsePink = alternateSpark && (cord % 2 === 1);
        const sparkImg = sparkUsePink ? sparkCanvasAlt : sparkCanvas;
        ctx.drawImage(sparkImg, sx - sr, sy - sr, sr * 2, sr * 2);
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  /**
  /**
   * Hexelixir activation — lush renewal FX at the bottle (no flat white disk).
   * @param {number} screenX
   * @param {number} screenY
   * @param {number} hexR
   * @param {number} fade
   * @param {number} nowSec
   * @param {'back'|'front'} layer
   */
  _drawHexelixirHealOriginAura(screenX, screenY, hexR, fade, nowSec, layer) {
    if (fade <= 0.02) return;
    const ctx = this.ctx;
    const pulse = 0.88 + Math.sin(nowSec * 2.35) * 0.12;
    const pulse2 = 0.9 + Math.sin(nowSec * 1.6 + 0.7) * 0.1;

    const greenMist = this._getFxGlowSprite(180, 255, 210, 220, 255, 230, 140, 255, 55, 'soft');
    const pinkMist = this._getFxGlowSprite(255, 120, 220, 255, 200, 240, 150, 255, 50, 'soft');
    const whiteBloom = this._getFxGlowSprite(255, 255, 255, 255, 255, 255, 120, 255, 35, 'soft');
    const mintCore = this._getFxGlowSprite(230, 255, 245, 255, 255, 255, 90, 255, 40, 'soft');
    const sparkSprite = this._getMapFxSparkSprite(255, 255, 255);
    const sparkGreen = this._getMapFxSparkSprite(210, 255, 230);
    const sparkPink = this._getMapFxSparkSprite(255, 210, 240);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (layer === 'back') {
      const wide = hexR * (1.35 + Math.sin(nowSec * 0.85) * 0.08);
      ctx.globalAlpha = 0.14 * fade * pulse2;
      ctx.drawImage(greenMist.canvas, screenX - wide, screenY - wide, wide * 2, wide * 2);
      ctx.globalAlpha = 0.12 * fade * pulse;
      ctx.drawImage(
        pinkMist.canvas,
        screenX - wide * 0.92 + Math.sin(nowSec * 1.1) * 5,
        screenY - wide * 0.88 + Math.cos(nowSec * 0.95) * 4,
        wide * 1.84,
        wide * 1.76
      );
      ctx.globalAlpha = 0.07 * fade;
      ctx.drawImage(whiteBloom.canvas, screenX - wide * 1.15, screenY - wide * 1.12, wide * 2.3, wide * 2.24);

      for (let ring = 0; ring < 3; ring++) {
        const rt = (nowSec * (0.55 + ring * 0.12) + ring * 0.33) % 1;
        const ringFade = Math.sin(rt * Math.PI);
        const rr = hexR * (0.55 + rt * 0.95 + ring * 0.15);
        ctx.globalAlpha = (0.09 - ring * 0.02) * ringFade * fade;
        const img = ring % 2 === 0 ? mintCore.canvas : pinkMist.canvas;
        ctx.drawImage(img, screenX - rr, screenY - rr, rr * 2, rr * 2);
      }

      for (let i = 0; i < 14; i++) {
        const ang = nowSec * (0.65 + (i % 4) * 0.05) + i * 0.448798;
        const wobble = Math.sin(nowSec * 2.2 + i * 1.7) * hexR * 0.12;
        const dist = hexR * (0.42 + (i % 6) * 0.09) + wobble;
        const sx = screenX + Math.cos(ang) * dist;
        const sy = screenY + Math.sin(ang) * dist * 0.92;
        const life = (nowSec * 0.7 + i * 0.11) % 1;
        const lf = Math.sin(life * Math.PI);
        const sr = hexR * (0.08 + lf * 0.14);
        ctx.globalAlpha = (0.35 + lf * 0.45) * fade;
        const sp = i % 3 === 0 ? sparkGreen.canvas : (i % 3 === 1 ? sparkPink.canvas : sparkSprite.canvas);
        ctx.drawImage(sp, sx - sr, sy - sr, sr * 2, sr * 2);
      }
    } else {
      for (let i = 0; i < 22; i++) {
        const rise = (nowSec * 0.55 + i * 0.047) % 1;
        const rf = Math.sin(rise * Math.PI);
        const ang = i * 2.399963 + Math.sin(nowSec + i) * 0.4;
        const rad = hexR * (0.15 + rise * 0.55);
        const sx = screenX + Math.cos(ang) * rad;
        const sy = screenY - rise * hexR * 1.1 - Math.sin(rise * Math.PI) * 8;
        const sr = hexR * (0.06 + rf * 0.12);
        ctx.globalAlpha = (0.5 + rf * 0.4) * fade;
        const sp = i % 2 === 0 ? sparkGreen.canvas : sparkPink.canvas;
        ctx.drawImage(sp, sx - sr, sy - sr, sr * 2, sr * 2);
      }

      for (let i = 0; i < 10; i++) {
        const tw = (nowSec * 1.8 + i * 0.31) % 1;
        const tf = Math.sin(tw * Math.PI);
        const sx = screenX + (Math.sin(nowSec * 3 + i * 2.1) * hexR * 0.35);
        const sy = screenY + (Math.cos(nowSec * 2.6 + i * 1.4) * hexR * 0.28) - tw * hexR * 0.2;
        const sr = hexR * 0.14 * tf;
        ctx.globalAlpha = 0.65 * tf * fade;
        ctx.drawImage(sparkSprite.canvas, sx - sr, sy - sr, sr * 2, sr * 2);
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  /**
   * Amped hexelixir vines — thick, bright, whitened tendrils with heavy particle flow.
   * @param {Array<{ q: number, r: number, towerQ: number, towerR: number, fade?: number }>} links
   */
  _drawHexelixirEpicHealVineLinks(links, healElapsed = null) {
    if (!links || links.length === 0) return;

    const ctx = this.ctx;
    const hexR = CONFIG.HEX_RADIUS || 40;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const nowSec = nowMs * 0.001;
    const xs = this._vinePtX;
    const ys = this._vinePtY;
    const cordOrder = [0, 2, 4, 1, 3];
    const cordWidths = [3.4, 4.4, 3.1, 4.0, 3.6];
    const cordAlphas = [0.92, 0.95, 0.88, 0.94, 0.9];
    const cordColors = [
      'rgba(90, 235, 140, 1)',
      'rgba(255, 120, 210, 1)',
      'rgba(150, 255, 185, 1)',
      'rgba(255, 170, 230, 1)',
      'rgba(60, 200, 120, 1)',
    ];

    const greenMist = this._getFxGlowSprite(200, 255, 220, 240, 255, 250, 130, 255, 50, 'soft');
    const pinkMist = this._getFxGlowSprite(255, 180, 230, 255, 230, 250, 140, 255, 48, 'soft');
    const whiteBloom = this._getFxGlowSprite(255, 255, 255, 255, 255, 255, 100, 255, 38, 'soft');
    const sparkWhite = this._getMapFxSparkSprite(255, 255, 255);
    const sparkGreen = this._getMapFxSparkSprite(220, 255, 235);
    const sparkPink = this._getMapFxSparkSprite(255, 210, 240);

    let maxLen = 1;
    if (healElapsed != null) {
      for (const link of links) {
        const a = axialToPixel(link.q, link.r);
        const b = axialToPixel(link.towerQ, link.towerR);
        maxLen = Math.max(maxLen, Math.hypot(b.x - a.x, b.y - a.y));
      }
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let li = 0; li < links.length; li++) {
      const link = links[li];
      const sPix = axialToPixel(link.q, link.r);
      const tPix = axialToPixel(link.towerQ, link.towerR);
      const x0 = sPix.x + this.offsetX;
      const y0 = sPix.y + this.offsetY;
      const x1 = tPix.x + this.offsetX;
      const y1 = tPix.y + this.offsetY - 4;

      if (!this.isHexInViewport(x0, y0, hexR * 3) && !this.isHexInViewport(x1, y1, hexR * 3)) {
        continue;
      }

      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 8) continue;

      const inv = 1 / len;
      const px = -dy * inv;
      const py = dx * inv;
      const amp = Math.min(hexR * 0.5, Math.max(10, len * 0.08));
      const linkFade = link.fade == null ? 1 : link.fade;
      if (linkFade <= 0.02) continue;
      const phase = ((link.q * 13 + link.r * 7 + link.towerQ * 3) % 628) * 0.01;
      const pts = Math.max(14, Math.min(xs.length, 14 + Math.round(len / (hexR * 1.8))));
      const fullLast = pts - 1;
      const grow = healElapsed == null ? 1 : hexelixirVineGrowth(healElapsed, len, maxLen, hexR);
      if (grow <= 0.001) continue;
      const last = Math.max(1, Math.ceil(fullLast * grow));

      const buildCordPath = (cordIndex) => {
        const c = cordIndex;
        const cordPhase = VINE_CORD_PHASE[c];
        const cordAmp = amp * (0.55 + c * 0.14);
        xs[0] = x0;
        ys[0] = y0;
        for (let i = 1; i <= last; i++) {
          const t = Math.min(grow, i / fullLast);
          const lat = t >= 1 ? 0 : this._vineLateral(t, nowSec, phase, cordPhase, cordAmp);
          xs[i] = x0 + dx * t + px * lat;
          ys[i] = y0 + dy * t + py * lat;
        }
      };

      ctx.globalCompositeOperation = 'lighter';
      const haloR = hexR * 0.34 * (grow >= 1 ? 1 : 0);
      ctx.globalAlpha = 0.28 * linkFade;
      ctx.drawImage(greenMist.canvas, x1 - haloR, y1 - haloR, haloR * 2, haloR * 2);
      ctx.globalAlpha = 0.32 * linkFade;
      ctx.drawImage(pinkMist.canvas, x1 - haloR * 0.85, y1 - haloR * 0.9, haloR * 1.7, haloR * 1.8);
      ctx.globalAlpha = 0.22 * linkFade;
      ctx.drawImage(whiteBloom.canvas, x1 - haloR * 1.05, y1 - haloR * 1.05, haloR * 2.1, haloR * 2.1);

      ctx.globalCompositeOperation = 'source-over';
      for (let oi = 0; oi < cordOrder.length; oi++) {
        const c = cordOrder[oi];
        buildCordPath(c);

        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0]);
        for (let i = 1; i <= last; i++) ctx.lineTo(xs[i], ys[i]);
        ctx.strokeStyle = c % 2 ? 'rgba(255, 90, 200, 0.2)' : 'rgba(60, 255, 140, 0.2)';
        ctx.globalAlpha = 0.6 * linkFade;
        ctx.lineWidth = cordWidths[c] * 2.6;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0]);
        for (let i = 1; i <= last; i++) ctx.lineTo(xs[i], ys[i]);
        ctx.strokeStyle = cordColors[c];
        ctx.globalAlpha = cordAlphas[c] * linkFade;
        ctx.lineWidth = cordWidths[c];
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0]);
        for (let i = 1; i <= last; i++) ctx.lineTo(xs[i], ys[i]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.globalAlpha = 0.38 * linkFade;
        ctx.lineWidth = Math.max(0.9, cordWidths[c] * 0.26);
        ctx.stroke();
      }

      // Leaves sprout along the vine as it grows past them
      buildCordPath(1);
      const leafEvery = hexR * 0.95;
      const leafCount = Math.floor(len / leafEvery);
      for (let k = 1; k < leafCount; k++) {
        const lt = k / leafCount;
        if (lt > grow) break;
        const idx = Math.min(last, Math.max(1, Math.round(lt * fullLast)));
        const ax = xs[idx] - xs[idx - 1];
        const ay = ys[idx] - ys[idx - 1];
        const side = k % 2 ? 1 : -1;
        const sprout = Math.min(1, (grow - lt) * 6);
        drawHexelixirVineLeaf(
          ctx,
          xs[idx],
          ys[idx],
          Math.atan2(ay, ax) + side * (Math.PI / 2 - 0.5) + Math.sin(nowSec * 2 + k) * 0.15,
          hexR * 0.44 * sprout,
          linkFade,
        );
      }

      ctx.globalCompositeOperation = 'lighter';
      const flowN = 48;
      for (let f = 0; f < flowN; f++) {
        const cord = f % VINE_CORD_PHASE.length;
        const speed = 0.72 + (f % 7) * 0.14;
        const travelT = (nowSec * speed + f * 0.091 + phase * 0.11) % 1;
        const fade = Math.sin(travelT * Math.PI);
        if (fade < 0.03 || travelT > grow) continue;
        const lat = this._vineLateral(
          travelT, nowSec, phase, VINE_CORD_PHASE[cord], amp * (0.55 + cord * 0.14)
        );
        const side = ((f % 3) - 1) * (3.5 + (f % 2));
        const tx = x0 + dx * travelT + px * (lat + side);
        const ty = y0 + dy * travelT + py * (lat + side);
        const big = (f % 4) === 0;
        const tr = hexR * (big ? 0.26 : 0.13) * (0.55 + fade * 0.75);
        ctx.globalAlpha = Math.min(0.98, (big ? 0.75 : 0.92) * fade) * linkFade;
        let sprite = sparkWhite.canvas;
        if (big) {
          sprite = cord % 2 === 0 ? greenMist.canvas : pinkMist.canvas;
        } else if (f % 3 === 0) {
          sprite = sparkGreen.canvas;
        } else if (f % 3 === 1) {
          sprite = sparkPink.canvas;
        }
        ctx.drawImage(sprite, tx - tr, ty - tr, tr * 2, tr * 2);
      }

      for (let p = 0; p < 5; p++) {
        const pulseT = (nowSec * (0.58 + p * 0.07) + phase * 0.13 + p * 0.19) % 1;
        const pulseFade = Math.sin(pulseT * Math.PI);
        if (pulseT > grow) continue;
        const plat = this._vineLateral(pulseT, nowSec, phase, VINE_CORD_PHASE[p % 5], amp);
        const pr = hexR * 0.34 * (0.55 + pulseFade * 0.55);
        ctx.globalAlpha = 0.5 * pulseFade * linkFade;
        ctx.drawImage(
          p % 2 === 0 ? greenMist.canvas : pinkMist.canvas,
          x0 + dx * pulseT + px * plat - pr,
          y0 + dy * pulseT + py * plat - pr,
          pr * 2,
          pr * 2
        );
      }

      for (let s = 0; s < VINE_SPARK_T.length; s++) {
        const t = VINE_SPARK_T[s];
        const life = (nowSec * 0.95 + phase * 0.2 + s * 0.11) % 1;
        const fade = Math.sin(life * Math.PI);
        if (fade < 0.06 || t > grow) continue;
        const cord = s % VINE_CORD_PHASE.length;
        const lat = this._vineLateral(t, nowSec, phase, VINE_CORD_PHASE[cord], amp);
        const drift = (life - 0.5) * hexR * 0.35;
        const sx = x0 + dx * Math.min(0.98, t + life * 0.1) + px * lat + px * drift * 0.2;
        const sy = y0 + dy * Math.min(0.98, t + life * 0.1) + py * lat + py * drift * 0.2 - life * 10;
        const sr = hexR * 0.16 * (0.6 + fade);
        ctx.globalAlpha = Math.min(0.9, 0.82 * fade) * linkFade;
        const sparkImg = s % 2 === 0 ? sparkGreen.canvas : sparkPink.canvas;
        ctx.drawImage(sparkImg, sx - sr, sy - sr, sr * 2, sr * 2);
        ctx.globalAlpha = Math.min(0.55, 0.4 * fade) * linkFade;
        ctx.drawImage(sparkWhite.canvas, sx - sr * 0.55, sy - sr * 0.55, sr * 1.1, sr * 1.1);
      }

      if (grow < 1) {
        buildCordPath(1);
        drawHexelixirVineTip(ctx, xs[last], ys[last], hexR, linkFade);
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  /**
   * Soft healing vines from a Sixagon to each tower whose water is landing on it.
   * Five thin translucent cords weave inside the same corridor (a tendril, not a
   * solid ribbon). Points and particles are clock-driven into reused buffers —
   * no per-frame allocations. Simple water draws two cords and fewer motes.
   * Not affected by the water-visibility slider.
   */
  drawSixagonHealVines() {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS) return;
    const links = this.gameState?.sixagonSystem?.getActiveHealLinks?.();
    if (!links || links.length === 0) return;
    this._drawHealVineLinks(links, {
      cordColors: VINE_CORD_COLOR,
      bodyGlow: [210, 255, 120, 150, 255, 50, 90, 210, 30],
      sapGlow: [255, 255, 170, 210, 255, 70, 140, 255, 40],
      spark: [230, 255, 90],
    });
  }

  /**
   * Epic hexelixir renewal — organic origin aura, thick glowing vines, bottle on top.
   */
  drawHexelixirHealVines() {
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS) return;
    const sys = this.gameState?.hexelixirSystem;
    const origin = sys?.getActiveHealOrigin?.();
    const links = sys?.getActiveHealLinks?.();
    if (!origin && (!links || links.length === 0)) return;

    const fade = origin?.fade ?? (links?.[0]?.fade ?? 1);
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const healElapsed = sys?.getHealElapsed?.() ?? null;
    const hexR = CONFIG.HEX_RADIUS || 40;
    const simplified = this.isSimplifiedWaterVisualsEnabled();

    if (origin) {
      const pix = axialToPixel(origin.q, origin.r);
      const sx = pix.x + this.offsetX;
      const sy = pix.y + this.offsetY;
      this._drawHexelixirHealOriginAura(sx, sy, hexR, fade, nowSec, 'back');
    }

    if (links && links.length > 0) {
      this._drawHexelixirEpicHealVineLinks(links, healElapsed);

      if (healElapsed != null) {
        const lens = links.map((link) => {
          const a = axialToPixel(link.q, link.r);
          const b = axialToPixel(link.towerQ, link.towerR);
          return Math.hypot(b.x - a.x, b.y - a.y);
        });
        const maxLen = Math.max(1, ...lens);
        for (let li = 0; li < links.length; li++) {
          const link = links[li];
          const b = axialToPixel(link.towerQ, link.towerR);
          const tx = b.x + this.offsetX;
          const ty = b.y + this.offsetY;
          if (!this.isHexInViewport(tx, ty, hexR * 2)) continue;
          drawHexelixirTowerRenewal(this.ctx, {
            x: tx,
            y: ty,
            R: hexR,
            since: healElapsed - hexelixirVineArrival(lens[li], maxLen, hexR),
            time: nowSec,
            fade: link.fade == null ? 1 : link.fade,
            seed: (link.towerQ * 92821) ^ (link.towerR * 68917),
            simplified,
          });
        }
      }
    }

    if (origin) {
      this._drawHexelixirMapSprite(origin.q, origin.r, fade);
      const pix = axialToPixel(origin.q, origin.r);
      this._drawHexelixirHealOriginAura(
        pix.x + this.offsetX,
        pix.y + this.offsetY,
        CONFIG.HEX_RADIUS || 40,
        fade,
        nowSec,
        'front'
      );
      if (healElapsed != null) {
        drawHexelixirBurst(this.ctx, {
          x: pix.x + this.offsetX,
          y: pix.y + this.offsetY,
          R: hexR,
          age: healElapsed,
          seed: (origin.q * 73856093) ^ (origin.r * 19349663),
          simplified,
        });
      }
    }
  }

  /**
   * Fill `_zapPtX/Y` with a tesla filament from (x0,y0) to (x1,y1).
   * Dual-rate: coarse kinks (shape) + fine crackle (static). Ends stay pinned.
   * @returns {number} point count
   */
  _fillZapFilament(x0, y0, x1, y1, pointCount, amplitude, crackle, bow, rngCoarse, rngFine) {
    const xs = this._zapPtX;
    const ys = this._zapPtY;
    const n = Math.max(4, Math.min(xs.length, pointCount | 0));
    const last = n - 1;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const inv = 1 / len;
    const px = -dy * inv;
    const py = dx * inv;
    const ax = dx * inv;
    const ay = dy * inv;
    const kinkA = 2 + Math.floor(rngCoarse() * Math.max(1, last - 3));
    const kinkB = 2 + Math.floor(rngCoarse() * Math.max(1, last - 3));

    xs[0] = x0;
    ys[0] = y0;
    for (let i = 1; i < last; i++) {
      const t = i / last;
      const env = Math.sin(t * Math.PI);
      const env2 = env * env;
      let disp = (rngCoarse() - 0.5) * 2 * amplitude * env2
        + (rngFine() - 0.5) * 2 * crackle * env
        + bow * env2;
      if (i === kinkA || i === kinkB) disp *= 1.65;
      const along = (rngFine() - 0.5) * 6 * env;
      xs[i] = x0 + dx * t + px * disp + ax * along;
      ys[i] = y0 + dy * t + py * disp + ay * along;
    }
    xs[last] = x1;
    ys[last] = y1;
    return n;
  }

  /**
   * Short side-fork off a main filament (into `_zapForkX/Y`).
   * @returns {number} fork point count
   */
  _fillZapFork(srcX, srcY, srcCount, px, py, rngCoarse, rngFine, jitterScale = 1) {
    const last = srcCount - 1;
    if (last < 3) return 0;
    const from = 2 + Math.floor(rngCoarse() * Math.max(1, last - 3));
    const sx = srcX[from];
    const sy = srcY[from];
    const side = rngCoarse() < 0.5 ? 1 : -1;
    const reach = jitterScale > 0 ? jitterScale : 1;
    const forkLen = (16 + rngCoarse() * 28) * reach;
    const angJitter = (rngCoarse() - 0.5) * 0.7;
    const dirX = px * side * Math.cos(angJitter) - py * Math.sin(angJitter);
    const dirY = py * side * Math.cos(angJitter) + px * Math.sin(angJitter);
    const n = 4;
    const xs = this._zapForkX;
    const ys = this._zapForkY;
    xs[0] = sx;
    ys[0] = sy;
    for (let i = 1; i < n; i++) {
      const t = i / (n - 1);
      const wobble = (rngFine() - 0.5) * 7 * reach;
      xs[i] = sx + dirX * forkLen * t + px * wobble;
      ys[i] = sy + dirY * forkLen * t + py * wobble;
    }
    return n;
  }

  /**
   * Stroke a zap polyline from reused float buffers.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Float32Array} xs
   * @param {Float32Array} ys
   * @param {number} count
   * @param {number} lineWidth
   * @param {string} strokeStyle
   */
  _strokeZapPoly(ctx, xs, ys, count, lineWidth, strokeStyle) {
    if (count < 2) return;
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < count; i++) ctx.lineTo(xs[i], ys[i]);
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = strokeStyle;
    ctx.stroke();
  }

  /**
   * Draw Dungeon Entrance map objects (water floods; fire does not affect the entrance).
   * @param {import('../systems/dungeonEntranceSystem.js').DungeonEntranceSystem} dungeonEntranceSystem
   */
  drawDungeonEntrances(dungeonEntranceSystem) {
    if (!dungeonEntranceSystem) return;

    const items = dungeonEntranceSystem.getAllItems();

    items.forEach((item) => {
      if (!item.isActive) return;

      const { x, y } = axialToPixel(item.q, item.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) return;

      const entranceAge = this._getMapItemEntranceAge(item.id);
      if (entranceAge !== null && entranceAge < PATH_INTRO.spawnerRiftSec) return;

      const itemHex = this.gameState?.gridSystem?.getHex(item.q, item.r);
      const isSprayed = !!(itemHex && itemHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals());

      // Spray flash sits above the path silhouette; fire on the hex does not restyle the entrance.
      this._strokeMapHexBorder(screenX, screenY, itemHex, 1, { skipBurn: true });

      const level = Math.max(1, Math.floor(Number(item.level) || 1));
      const levelCfg = CONFIG.DUNGEON_ENTRANCE?.levels?.[level];
      const spriteKey = levelCfg?.sprite || `dungeon_${level}.png`;
      const dungeonSprite = this.getItemSprite(spriteKey);

      if (dungeonSprite.complete && dungeonSprite.naturalWidth > 0) {
        const popping = entranceAge !== null &&
          this._pushMapEntrancePop(screenX, screenY, entranceAge, MAP_ITEM_ENTRANCE_STYLE.dungeon);
        this.ctx.save();
        const landY = entranceAge !== null ? 0 : this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
        const tremor = item.floodLocked ? this.impactFx.getTremor(item.q, item.r) : null;
        if (tremor) {
          this.ctx.translate(screenX + tremor.x, screenY + landY + tremor.y);
          this.ctx.scale(tremor.scale, tremor.scale);
        } else {
          this.ctx.translate(screenX, screenY + landY);
        }

        this._setCtxGlobalAlphaDigSiteStyleItemPulse(this.ctx, false, isSprayed);

        const spriteSize = CONFIG.HEX_RADIUS * 1.2555 * (CONFIG.MAP_DUNGEON_SPRITE_SCALE ?? 1);
        const spriteWidth = spriteSize;
        const spriteHeight = (dungeonSprite.naturalHeight / dungeonSprite.naturalWidth) * spriteWidth;

        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(
          dungeonSprite,
          -spriteWidth / 2,
          -spriteHeight / 2,
          spriteWidth,
          spriteHeight
        );
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.imageSmoothingQuality = 'low';

        if (entranceAge === null) {
          drawDungeonIris(
            this.ctx,
            CONFIG.HEX_RADIUS,
            performance.now() * 0.001,
            this._mapPolishMotion(),
            item.id
          );
        }

        this._resetCtxGlobalAlphaAfterDigSiteStyleItemPulse(this.ctx, false, isSprayed);
        this.ctx.restore();
        if (popping) this.ctx.restore();
      }
    });
  }

  /**
   * Screen position for a vortex sprite / HP bar.
   * During a path hop, lerps from the vacated hex toward the gameplay hex (ease-out).
   * Hex fill / occupancy always use item.q/r directly.
   * @param {object} item
   * @returns {{ screenX: number, screenY: number, hexScreenX: number, hexScreenY: number }}
   */
  getVortexVisualScreenPos(item) {
    const to = axialToPixel(item.q, item.r);
    const hexScreenX = to.x + this.offsetX;
    const hexScreenY = to.y + this.offsetY;

    const fromQ = item.moveAnimFromQ;
    const fromR = item.moveAnimFromR;
    const tRaw = item.moveAnimT;
    if (
      fromQ == null || fromR == null ||
      tRaw == null || !(tRaw < 1) ||
      (fromQ === item.q && fromR === item.r)
    ) {
      return { screenX: hexScreenX, screenY: hexScreenY, hexScreenX, hexScreenY };
    }

    const from = axialToPixel(fromQ, fromR);
    const t = Math.max(0, Math.min(1, Number(tRaw) || 0));
    // Ease-out cubic — quick departure, soft settle onto the new hex
    const ease = 1 - (1 - t) ** 3;
    return {
      screenX: from.x + (to.x - from.x) * ease + this.offsetX,
      screenY: from.y + (to.y - from.y) * ease + this.offsetY,
      hexScreenX,
      hexScreenY,
    };
  }

  /** Vortex hex fill color for a level config (blackfyre levels animate like blackfyre fires). */
  _vortexFillColor(levelCfg) {
    return levelCfg.blackfyreVisuals === true
      ? this._fireFrameDisplayColor(CONFIG.FIRE_TYPE_BLACKFYRE)
      : (levelCfg.color || CONFIG.COLOR_FIRE_FLAME || '#FF8C00');
  }

  /** Vortex HP as a 0–1 hex fill level. */
  _vortexFillLevel(item) {
    const raw = (item.health || 0) / Math.max(1, item.maxHealth || 1);
    return raw < 0 ? 0 : raw > 1 ? 1 : raw;
  }

  /**
   * Draw vortexes: draining fire-style fill + icon overlay.
   * @param {import('../systems/vortexSystem.js').VortexSystem} vortexSystem
   */
  drawVortexes(vortexSystem) {
    if (!vortexSystem) return;

    const fireInset = CONFIG.FIRE_HEX_INSET || 5;
    const itemsMap = vortexSystem.items;
    if (!itemsMap || itemsMap.size === 0) return;

    const nowSec = performance.now() / 1000;
    if (!this._vortexFxOpts) this._vortexFxOpts = { R: CONFIG.HEX_RADIUS };
    const fxOpts = this._vortexFxOpts;
    fxOpts.motion = this._mapPolishMotion();
    fxOpts.simplified = this.isSimplifiedFireVisualsEnabled();
    // Thin the debris when the board is crowded with vortexes.
    fxOpts.density = itemsMap.size > 10 ? Math.max(0.45, 10 / itemsMap.size) : 1;

    for (const item of itemsMap.values()) {
      if (!item.isActive) continue;

      const { screenX, screenY, hexScreenX, hexScreenY } = this.getVortexVisualScreenPos(item);
      // Cull if either the gameplay hex or the sliding sprite is on-screen
      if (!this.isHexInViewport(hexScreenX, hexScreenY) && !this.isHexInViewport(screenX, screenY)) {
        continue;
      }

      const level = Math.max(1, Math.floor(Number(item.level) || 1));
      const isFast = !!item.isFast;
      const levelCfg = getVortexLevelConfig(level, { isFast }) || {};
      const blackfyreVisuals = levelCfg.blackfyreVisuals === true;
      const fillColor = this._vortexFillColor(levelCfg);
      const fillLevel = this._vortexFillLevel(item);

      // Spin icon in place; fast variants use 2× rps from fastLevels config.
      const spinRps = Math.max(0, Number(levelCfg.spinRevolutionsPerSecond) || 0.35);
      // Stable per-instance phase so multiple vortexes don't lock-step identically
      let phase = 0;
      if (item.id) {
        let h = 0;
        for (let i = 0; i < item.id.length; i++) h = (h * 31 + item.id.charCodeAt(i)) | 0;
        phase = ((h >>> 0) % 1000) / 1000 * Math.PI * 2;
      }
      const landY = this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      fxOpts.x = screenX;
      fxOpts.y = screenY + landY;
      fxOpts.level = Math.min(6, level);
      fxOpts.fast = isFast;
      fxOpts.t = nowSec;
      fxOpts.phase = phase;
      fxOpts.spin = spinRps;
      fxOpts.trail = null;
      if (screenX !== hexScreenX || screenY !== hexScreenY) {
        const from = axialToPixel(item.moveAnimFromQ, item.moveAnimFromR);
        const k = 1 - Math.max(0, Math.min(1, Number(item.moveAnimT) || 0));
        fxOpts.trail = { x: from.x + this.offsetX, y: from.y + this.offsetY, k };
      }
      // Under the HP fill so the draining hex stays readable; the aura frames it.
      drawVortexUnder(this.ctx, fxOpts);

      // Fill/border stay on the gameplay hex (instant); only the icon slides.
      const animationKey = `vortex-${item.q},${item.r}`;
      if (this.animatedValues.get(animationKey) === undefined) {
        this.animatedValues.set(animationKey, 0);
      }
      this.drawDrainingFireHexWithKey(
        hexScreenX,
        hexScreenY,
        fillColor,
        fillLevel,
        animationKey,
        fireInset,
        0.75,
        blackfyreVisuals ? 0.5 : 1
      );

      const itemHex = this.gameState?.gridSystem?.getHex(item.q, item.r);
      const isSprayed = !!(itemHex && itemHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals());
      if (isSprayed) {
        this.drawOrganicStatusBorder(hexScreenX, hexScreenY, 'water', `spray-${item.q},${item.r}`);
      } else {
        this.drawHex(hexScreenX, hexScreenY, null, 'rgba(255, 255, 255, 0.125)', 2);
      }

      const spriteKey = levelCfg.sprite || 'vortex_squall.png';
      const vortexSprite = this.getItemSprite(spriteKey);
      if (vortexSprite.complete && vortexSprite.naturalWidth > 0) {
        this.ctx.save();
        this.ctx.translate(screenX, screenY + landY);
        // Fast vortexes only: slight screen-space jitter so the spin reads chaotic.
        // Standard vortexes stay a clean spin. Fast shake is 25% calmer than the original.
        const jitterScale = isFast ? 1.22 * 0.75 : 0;
        const jitterAmp = (CONFIG.MAP_VORTEX_JITTER_PX ?? 2.4) * jitterScale;
        const jitterRot = (CONFIG.MAP_VORTEX_JITTER_ROT ?? 0.042) * jitterScale;
        const jx =
          Math.sin(nowSec * 138.2 + phase) * jitterAmp +
          Math.sin(nowSec * 197.7 + phase * 1.9) * jitterAmp * 0.42;
        const jy =
          Math.cos(nowSec * 121.4 + phase * 1.3) * jitterAmp +
          Math.sin(nowSec * 211.6 + phase * 2.1) * jitterAmp * 0.42;
        this.ctx.translate(jx, jy);
        this.ctx.rotate(
          nowSec * spinRps * Math.PI * 2 +
          phase +
          Math.sin(nowSec * 164.8 + phase * 0.7) * jitterRot
        );

        this._setCtxGlobalAlphaDigSiteStyleItemPulse(this.ctx, false, isSprayed);

        const spriteSize = CONFIG.HEX_RADIUS * 1.782 * (CONFIG.MAP_VORTEX_SPRITE_SCALE ?? 1); // 1.35 → +20% → +10%
        const spriteWidth = spriteSize;
        const spriteHeight = (vortexSprite.naturalHeight / vortexSprite.naturalWidth) * spriteWidth;

        // 'medium' is visually close to 'high' at these sizes and much cheaper when many vortexes spin.
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'medium';
        if (isFast && fxOpts.motion) {
          // Smeared spin: lagging ghosts trail the sticker.
          const lag = Math.min(0.42, 0.045 * spinRps * Math.PI * 2);
          const baseAlpha = this.ctx.globalAlpha;
          this.ctx.rotate(-lag * 2);
          this.ctx.globalAlpha = baseAlpha * 0.16;
          this.ctx.drawImage(vortexSprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
          this.ctx.rotate(lag);
          this.ctx.globalAlpha = baseAlpha * 0.32;
          this.ctx.drawImage(vortexSprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
          this.ctx.rotate(lag);
          this.ctx.globalAlpha = baseAlpha;
        }
        this.ctx.drawImage(
          vortexSprite,
          -spriteWidth / 2,
          -spriteHeight / 2,
          spriteWidth,
          spriteHeight
        );
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.imageSmoothingQuality = 'low';

        this._resetCtxGlobalAlphaAfterDigSiteStyleItemPulse(this.ctx, false, isSprayed);
        this.ctx.restore();
      }
      drawVortexOver(this.ctx, fxOpts);
    }
  }

  /**
   * Extinguish burst: the sticker is swallowed into the well, which then bursts outward.
   * @param {object} item vortex item at the moment it is extinguished
   */
  triggerVortexCollapse(item) {
    if (!item || this.isSimplifiedFireVisualsEnabled() || !this._mapPolishMotion()) return;
    const level = Math.min(6, Math.max(1, Math.floor(Number(item.level) || 1)));
    const isFast = !!item.isFast;
    const levelCfg = getVortexLevelConfig(level, { isFast }) || {};
    const { screenX, screenY } = this.getVortexVisualScreenPos(item);
    const spin = Math.max(0, Number(levelCfg.spinRevolutionsPerSecond) || 0.35);
    const nowMs = performance.now();
    const img = this.getItemSprite(levelCfg.sprite || 'vortex_squall.png');
    const spriteW = CONFIG.HEX_RADIUS * 1.782 * (CONFIG.MAP_VORTEX_SPRITE_SCALE ?? 1);
    const spriteH = img.naturalWidth > 0 ? (img.naturalHeight / img.naturalWidth) * spriteW : spriteW;
    if (this.vortexCollapses.length >= 24) this.vortexCollapses.shift();
    this.vortexCollapses.push({
      q: item.q,
      r: item.r,
      wx: screenX - this.offsetX,
      wy: screenY - this.offsetY,
      x: 0,
      y: 0,
      R: CONFIG.HEX_RADIUS,
      level,
      fast: isFast,
      spin,
      angle0: (nowMs / 1000) * spin * Math.PI * 2,
      startMs: nowMs,
      seed: (Math.random() * 1e9) | 0,
      spriteKey: levelCfg.sprite || 'vortex_squall.png',
      spriteW,
      spriteH,
    });
  }

  drawVortexCollapses() {
    const list = this.vortexCollapses;
    if (!list.length) return;
    const nowMs = performance.now();
    let write = 0;
    for (let i = 0; i < list.length; i++) {
      const fx = list[i];
      fx.x = fx.wx + this.offsetX;
      fx.y = fx.wy + this.offsetY;
      let alive = true;
      if (this.isHexInViewport(fx.x, fx.y, CONFIG.HEX_RADIUS * 3)) {
        const img = this.getItemSprite(fx.spriteKey);
        alive = drawVortexCollapse(this.ctx, fx, nowMs, img.complete && img.naturalWidth > 0 ? img : null);
      } else {
        alive = nowMs - fx.startMs < 1000;
      }
      if (alive) list[write++] = fx;
    }
    list.length = write;
  }

  /**
   * One-shot expanding ghost of the vortex icon at a spawn hex.
   * @param {number} q
   * @param {number} r
   * @param {{ spriteKey?: string, isFast?: boolean, spinRps?: number, phaseSeed?: string }} [options]
   */
  triggerVortexSpawnGhost(q, r, options = {}) {
    const cfg = CONFIG.VORTEX?.spawnMapGhostFx || {};
    const durationMs = Math.max(200, Math.round(Number(cfg.durationMs) || 2000));
    this.impactFx.vortexOpen(q, r);
    if (this.vortexSpawnGhosts.length >= 32) {
      this.vortexSpawnGhosts.shift();
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.vortexSpawnGhosts.push({
      q,
      r,
      spriteKey: options.spriteKey || 'vortex_squall.png',
      isFast: !!options.isFast,
      spinRps: Math.max(0, Number(options.spinRps) || 0.35),
      phaseSeed: options.phaseSeed || '',
      startMs: nowMs,
      durationMs,
      endScale: Math.max(1.05, Number(cfg.endScale) || 3.1),
      startAlpha: Math.max(0.08, Math.min(1, Number(cfg.startAlpha) || 1)),
    });
  }

  /**
   * Draw spawn-ghost vortex sprites (expand + fade). Call immediately after drawVortexes.
   */
  drawVortexSpawnGhosts() {
    if (!this.vortexSpawnGhosts.length) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const nowSec = nowMs / 1000;
    const baseSpriteSize = CONFIG.HEX_RADIUS * 1.782 * (CONFIG.MAP_VORTEX_SPRITE_SCALE ?? 1);

    for (let i = this.vortexSpawnGhosts.length - 1; i >= 0; i--) {
      const g = this.vortexSpawnGhosts[i];
      const elapsed = nowMs - g.startMs;
      if (elapsed >= g.durationMs) {
        this.vortexSpawnGhosts.splice(i, 1);
        continue;
      }

      const t = Math.max(0, Math.min(1, elapsed / g.durationMs));
      const easeOut = 1 - (1 - t) * (1 - t);
      const scale = 1 + (g.endScale - 1) * easeOut;
      // Opacity: full at spawn, ease-out to transparent (decelerates into 0).
      const fadeOut = 1 - (1 - t) * (1 - t);
      const alpha = g.startAlpha * (1 - fadeOut);

      const { x, y } = axialToPixel(g.q, g.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY, CONFIG.HEX_RADIUS * g.endScale * 1.2)) {
        continue;
      }

      const vortexSprite = this.getItemSprite(g.spriteKey);
      if (!vortexSprite.complete || vortexSprite.naturalWidth <= 0) continue;

      let phase = 0;
      if (g.phaseSeed) {
        let h = 0;
        for (let c = 0; c < g.phaseSeed.length; c++) {
          h = (h * 31 + g.phaseSeed.charCodeAt(c)) | 0;
        }
        phase = ((h >>> 0) % 1000) / 1000 * Math.PI * 2;
      }

      const jitterScale = g.isFast ? 1.22 * 0.75 : 0;
      const jitterAmp = (CONFIG.MAP_VORTEX_JITTER_PX ?? 2.4) * jitterScale;
      const jitterRot = (CONFIG.MAP_VORTEX_JITTER_ROT ?? 0.042) * jitterScale;
      const jx =
        Math.sin(nowSec * 138.2 + phase) * jitterAmp +
        Math.sin(nowSec * 197.7 + phase * 1.9) * jitterAmp * 0.42;
      const jy =
        Math.cos(nowSec * 121.4 + phase * 1.3) * jitterAmp +
        Math.sin(nowSec * 211.6 + phase * 2.1) * jitterAmp * 0.42;

      this.ctx.save();
      this.ctx.translate(screenX, screenY);
      this.ctx.translate(jx, jy);
      this.ctx.rotate(
        nowSec * g.spinRps * Math.PI * 2 +
        phase +
        Math.sin(nowSec * 164.8 + phase * 0.7) * jitterRot
      );
      this.ctx.scale(scale, scale);
      this.ctx.globalAlpha = alpha;

      const spriteWidth = baseSpriteSize;
      const spriteHeight = (vortexSprite.naturalHeight / vortexSprite.naturalWidth) * spriteWidth;
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'medium';
      this.ctx.drawImage(
        vortexSprite,
        -spriteWidth / 2,
        -spriteHeight / 2,
        spriteWidth,
        spriteHeight
      );
      this.ctx.imageSmoothingEnabled = false;
      this.ctx.imageSmoothingQuality = 'low';
      this.ctx.restore();
    }
  }

  /**
   * Palette for vortex ember FX by level (RGB + accent).
   * @param {number} level
   * @returns {{ core: [number,number,number], mid: [number,number,number], tip: [number,number,number], spark: [number,number,number] }}
   */
  _vortexEmberPalette(level) {
    const lv = Math.max(1, Math.min(6, level | 0));
    if (lv >= 6) {
      // Fire Abyss: Blackfyre ink, with ash sparks so the void still reads.
      return { core: [58, 36, 72], mid: [32, 22, 42], tip: [14, 10, 18], spark: [196, 184, 214] };
    }
    const p = vortexPalette(lv);
    return { core: p.core, mid: p.mid, tip: p.deep, spark: p.spark };
  }

  /**
   * @returns {object}
   */
  _acquireVortexEmber() {
    const p = this.vortexEmberPool.pop();
    return p || {};
  }

  /**
   * Spawn continuous sparks / embers / flame wisps from active vortexes.
   * Everything is born on the rim and slung along the spin: streaked sparks, glowing embers,
   * and soft swirl puffs that drift up as they fade.
   * Runs whenever vortexes are on the map (including placement).
   * @param {number} deltaTime
   */
  updateVortexEmbers(deltaTime) {
    // Mirror fire-hex sparks: Simple fire clears + skips continuous vortex FX.
    if (this.isSimplifiedFireVisualsEnabled()) {
      if (this.vortexEmbers.length || this._vortexEmberSpawnAcc.size) {
        for (let i = 0; i < this.vortexEmbers.length; i++) {
          this.vortexEmberPool.push(this.vortexEmbers[i]);
        }
        this.vortexEmbers.length = 0;
        this._vortexEmberSpawnAcc.clear();
      }
      return;
    }

    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    const vortexSystem = this.gameState?.vortexSystem;
    const activeIds = this._scratchActiveIds;
    activeIds.clear();

    // Physics pass
    for (let i = this.vortexEmbers.length - 1; i >= 0; i--) {
      const p = this.vortexEmbers[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._swapRemoveParticle(this.vortexEmbers, i, this.vortexEmberPool);
        continue;
      }

      p.vx += p.ax * dt;
      p.vy += p.ay * dt;
      p.vx *= p.friction;
      p.vy *= p.friction;
      p.ox += p.vx * dt;
      p.oy += p.vy * dt;
      if (p.kind === 'wisp') {
        p.size += dt * (p.grow || 8);
      } else if (p.kind === 'ember') {
        p.size = Math.max(0.5, p.size - dt * 1.35);
      }
    }

    // Spawn whenever vortexes exist (placement pauses the sim, but render still runs).
    if (!vortexSystem || dt <= 0) {
      return;
    }

    const MAX_EMBERS = 640;
    // Iterate the Map directly — avoids Array.from allocation every frame.
    const itemsMap = vortexSystem.items;
    if (!itemsMap || itemsMap.size === 0) {
      if (this._vortexEmberSpawnAcc.size) this._vortexEmberSpawnAcc.clear();
      return;
    }
    const hexR = CONFIG.HEX_RADIUS || 40;
    for (const item of itemsMap.values()) {
      if (!item?.isActive) continue;
      activeIds.add(item.id);

      const level = Math.max(1, Math.floor(Number(item.level) || 1));
      const isFast = !!item.isFast;
      const levelCfg = getVortexLevelConfig(level, { isFast }) || {};
      const blackfyreVisuals = levelCfg.blackfyreVisuals === true;
      // Everything is flung off the rim along the spin; fast variants sling harder and denser.
      const fxScale = isFast ? 1.7 : 1;
      const sparkRate = (11 + level * 5) * fxScale; // /sec
      const emberRate = (3 + level * 1.4) * fxScale;
      const wispRate = (1.6 + level * 0.8) * fxScale;
      const speedScale = (isFast ? 1.6 : 1) * (1 + 0.1 * (Math.min(level, 6) - 1));
      const sizeScale = (isFast ? 1.15 : 1) * 1.35;

      let credit = this._vortexEmberSpawnAcc.get(item.id) || 0;
      credit += (sparkRate + emberRate + wispRate) * dt;
      const toSpawn = Math.min(Math.floor(credit), isFast ? 26 : 16);
      credit -= toSpawn;
      this._vortexEmberSpawnAcc.set(item.id, credit);

      if (toSpawn <= 0 || this.vortexEmbers.length >= MAX_EMBERS) continue;

      const palette = this._vortexEmberPalette(level);

      for (let s = 0; s < toSpawn && this.vortexEmbers.length < MAX_EMBERS; s++) {
        const roll = Math.random();
        const kind =
          roll < sparkRate / (sparkRate + emberRate + wispRate)
            ? 'spark'
            : roll < (sparkRate + emberRate) / (sparkRate + emberRate + wispRate)
              ? 'ember'
              : 'wisp';

        const p = this._acquireVortexEmber();
        p.hexQ = item.q;
        p.hexR = item.r;
        p.vortexId = item.id;
        p.kind = kind;
        p.spin = 0;
        p.rotation = 0;

        // Born on the rim, slung along the spin (clockwise tangent) with an outward kick.
        const angle = Math.random() * Math.PI * 2;
        const tanX = -Math.sin(angle);
        const tanY = Math.cos(angle);
        const outX = Math.cos(angle);
        const outY = Math.sin(angle);
        if (kind === 'spark') {
          const birthR = hexR * (0.72 + Math.random() * 0.3);
          p.ox = outX * birthR;
          p.oy = outY * birthR;
          const speed = (120 + Math.random() * 110) * speedScale;
          const sling = 0.55 + Math.random() * 0.35;
          p.vx = (tanX * sling + outX * (1 - sling)) * speed;
          p.vy = (tanY * sling + outY * (1 - sling)) * speed;
          p.ax = 0;
          p.ay = isFast ? 70 : 45;
          p.friction = isFast ? 0.972 : 0.978;
          p.life = (0.32 + Math.random() * 0.38) * (isFast ? 0.85 : 1);
          p.maxLife = p.life;
          p.size = (1.6 + Math.random() * 2.2) * sizeScale;
          p.grow = 0;
          p.stretch = (1.8 + Math.random()) * (isFast ? 1.25 : 1);
          p.sparkTinted = isFast;
        } else {
          p.sparkTinted = false;
          const isEmber = kind === 'ember';
          const birthR = hexR * (isEmber ? 0.8 + Math.random() * 0.25 : 0.95 + Math.random() * 0.25);
          p.ox = outX * birthR;
          p.oy = outY * birthR;
          const speed = (isEmber ? 55 + Math.random() * 45 : 28 + Math.random() * 22) * speedScale;
          p.vx = (tanX * 0.7 + outX * 0.3) * speed;
          p.vy = (tanY * 0.7 + outY * 0.3) * speed - (isEmber ? 10 : 18);
          p.ax = 0;
          p.ay = isEmber ? -22 : -30;
          p.friction = isFast ? 0.965 : 0.975;
          p.life = (isEmber ? 0.5 + Math.random() * 0.45 : 0.6 + Math.random() * 0.5) * (isFast ? 0.8 : 1);
          p.maxLife = p.life;
          p.size = (isEmber ? 1.8 + Math.random() * 2 : 4 + Math.random() * 4) * sizeScale;
          p.grow = isEmber ? 0 : (10 + Math.random() * 10) * (isFast ? 1.3 : 1);
          p.stretch = 1;
        }

        let rgb;
        if (blackfyreVisuals) {
          // Stay in the Blackfyre family. Fast lifts the ash so the rush still reads.
          const lift = isFast ? 40 : 0;
          const liftRgb = (src) => [
            Math.min(255, src[0] + lift),
            Math.min(255, src[1] + lift),
            Math.min(255, src[2] + lift),
          ];
          if (kind === 'spark' && isFast && Math.random() < 0.4) {
            rgb = [220, 208, 236];
          } else if (kind === 'spark') {
            rgb = liftRgb(palette.spark);
          } else {
            rgb = liftRgb(Math.random() < 0.5 ? palette.core : palette.mid);
          }
          p.coreR = Math.min(255, palette.core[0] + lift);
          p.coreG = Math.min(255, palette.core[1] + lift);
          p.coreB = Math.min(255, palette.core[2] + lift);
          p.tipR = palette.tip[0];
          p.tipG = palette.tip[1];
          p.tipB = palette.tip[2];
        } else if (kind === 'spark') {
          if (isFast) {
            // Fast vortex sparks: vivid orange / red / pink (whole blob, not just glow)
            const roll = Math.random();
            if (roll < 0.34) {
              rgb = [255, 120 + Math.floor(Math.random() * 40), 10 + Math.floor(Math.random() * 25)]; // orange
            } else if (roll < 0.67) {
              rgb = [255, 30 + Math.floor(Math.random() * 40), 20 + Math.floor(Math.random() * 35)]; // red
            } else {
              rgb = [255, 55 + Math.floor(Math.random() * 50), 170 + Math.floor(Math.random() * 55)]; // pink
            }
            // Keep core / tip in the same hue family (slightly brighter core, deeper tip)
            p.coreR = rgb[0];
            p.coreG = Math.min(255, rgb[1] + 40);
            p.coreB = Math.min(255, rgb[2] + 20);
            p.tipR = Math.max(180, rgb[0] - 20);
            p.tipG = Math.max(0, Math.floor(rgb[1] * 0.45));
            p.tipB = Math.max(0, Math.floor(rgb[2] * 0.55));
          } else {
            rgb = palette.spark;
            p.coreR = palette.core[0];
            p.coreG = palette.core[1];
            p.coreB = palette.core[2];
            p.tipR = palette.tip[0];
            p.tipG = palette.tip[1];
            p.tipB = palette.tip[2];
          }
        } else if (isFast) {
          // Fast vortex flames: bright red / pink (same family as tinted sparks)
          const hot = Math.random() < 0.5;
          if (hot) {
            // Bright red-orange flame
            rgb = [255, 40 + Math.floor(Math.random() * 55), 25 + Math.floor(Math.random() * 40)];
            p.coreR = 255;
            p.coreG = Math.min(255, rgb[1] + 70);
            p.coreB = Math.min(255, rgb[2] + 30);
            p.tipR = 220;
            p.tipG = 10;
            p.tipB = 40;
          } else {
            // Hot pink / magenta flame
            rgb = [255, 50 + Math.floor(Math.random() * 60), 140 + Math.floor(Math.random() * 70)];
            p.coreR = 255;
            p.coreG = Math.min(255, rgb[1] + 50);
            p.coreB = Math.min(255, rgb[2] + 40);
            p.tipR = 200;
            p.tipG = 20;
            p.tipB = 120;
          }
        } else {
          rgb = kind === 'ember' ? (Math.random() < 0.5 ? palette.core : palette.mid) : palette.mid;
          p.coreR = palette.core[0];
          p.coreG = palette.core[1];
          p.coreB = palette.core[2];
          p.tipR = palette.tip[0];
          p.tipG = palette.tip[1];
          p.tipB = palette.tip[2];
        }
        p.r = rgb[0];
        p.g = rgb[1];
        p.b = rgb[2];

        this.vortexEmbers.push(p);
      }
    }

    // Drop spawn credit for destroyed vortexes
    for (const id of this._vortexEmberSpawnAcc.keys()) {
      if (!activeIds.has(id)) this._vortexEmberSpawnAcc.delete(id);
    }
  }

  /**
   * Draw continuous vortex fire FX (wisps + embers + additive sparks).
   * Prefers pre-baked glow/streak sprites — same look, no per-particle gradients.
   */
  drawVortexEmbers() {
    if (this.isSimplifiedFireVisualsEnabled()) return;
    const particles = this.vortexEmbers;
    if (!particles.length) return;

    const hexCache = this._particleHexScreenCache;
    hexCache.clear();

    // Pass 1: soft flame wisps + embers (upright — no rotation)
    this._beginSpriteBatch('source-over');
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.kind === 'spark') continue;

      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const alpha = p.kind === 'wisp'
        ? Math.sin(lifeRatio * Math.PI) * 0.4
        : lifeRatio * lifeRatio * 0.85;
      if (alpha <= 0.02) continue;

      const size = Math.max(0.5, p.size);

      if (p.kind === 'wisp') {
        // Swirl puff peeling off the rim
        const sprite = this._getFxGlowSprite(
          p.coreR, p.coreG, p.coreB, p.r, p.g, p.b, p.tipR, p.tipG, p.tipB, 'soft'
        );
        const draw = size * 2.4;
        this._batchSprite(sprite.canvas, screenX - draw * 0.5, screenY - draw * 0.5, draw, draw, Math.min(1, alpha));
      } else {
        const sprite = this._getFxGlowSprite(
          p.coreR, p.coreG, p.coreB, p.r, p.g, p.b, p.r, p.g, p.b, 'soft'
        );
        const draw = size * 2.9; // matches prior arc radius size*1.45
        this._batchSprite(sprite.canvas, screenX - draw * 0.5, screenY - draw * 0.5, draw, draw, Math.min(1, alpha));
      }
    }
    this._endSpriteBatch();

    // Pass 2: hot sparks with additive blending — streaked bursts in all directions
    this._beginSpriteBatch('lighter');
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.kind !== 'spark') continue;

      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const alpha = Math.max(0, p.life / p.maxLife);
      if (alpha <= 0.02) continue;
      const size = Math.max(0.4, p.size * (0.5 + alpha * 0.5));
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const angle = Math.atan2(p.vy, p.vx);
      const tinted = !!p.sparkTinted;
      const coreR = tinted ? p.coreR : 255;
      const coreG = tinted ? p.coreG : 255;
      const coreB = tinted ? p.coreB : 255;
      const streak = Math.min(13.75, 2.75 + speed * 0.055);
      const thick = Math.max(1.1, size * 1.1);
      const streakSprite = this._getMapFxStreakSprite(p.r, p.g, p.b);
      const coreSprite = this._getMapFxSparkSprite(coreR, coreG, coreB);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      this._batchSpriteRot(streakSprite.canvas, screenX, screenY, cos, sin,
        -streak, -thick * 0.5, streak * 2, thick, Math.min(1, alpha * 0.95));
      const coreSize = size * 1.8;
      this._batchSpriteRot(coreSprite.canvas, screenX, screenY, cos, sin,
        -coreSize * 0.5, -coreSize * 0.5, coreSize, coreSize, Math.min(1, alpha));
    }
    this._endSpriteBatch();
  }

  /**
   * @returns {object}
   */
  _acquireSmoulderSpark() {
    return this.smoulderSparkPool.pop() || {};
  }

  /**
   * Deep orange / red smoulder colors (no white / yellow-white).
   * @param {'spark'|'glow'} kind
   * @returns {{ r: number, g: number, b: number, coreR: number, coreG: number, coreB: number }}
   */
  _smoulderPalette(kind) {
    const roll = Math.random();
    if (kind === 'glow') {
      // Darker coal-bed tones for simmering heat haze
      if (roll < 0.45) return { r: 180, g: 55, b: 20, coreR: 220, coreG: 90, coreB: 30 };
      if (roll < 0.8) return { r: 200, g: 85, b: 25, coreR: 235, coreG: 120, coreB: 35 };
      return { r: 150, g: 35, b: 25, coreR: 200, coreG: 60, coreB: 30 };
    }
    // Sparks: brighter orange/red only
    if (roll < 0.4) return { r: 255, g: 90, b: 35, coreR: 255, coreG: 110, coreB: 40 };
    if (roll < 0.75) return { r: 255, g: 140, b: 40, coreR: 255, coreG: 155, coreB: 50 };
    return { r: 230, g: 55, b: 30, coreR: 255, coreG: 80, coreB: 35 };
  }

  /**
   * Active vault + dungeon hexes that should smoulder.
   * Rebuilt at most once per render() frame into a reused array.
   * @returns {Array<{id: string, q: number, r: number}>}
   */
  _getSmoulderSources() {
    if (this._smoulderSourcesFrame === this._fxFrameId) {
      return this._smoulderSourcesScratch;
    }
    const sources = this._smoulderSourcesScratch;
    sources.length = 0;

    const vaultMap = this.gameState?.burningVaultSystem?.items;
    if (vaultMap) {
      for (const item of vaultMap.values()) {
        if (item?.isActive) {
          sources.push({
            id: `vault_${item.id}`,
            q: item.q,
            r: item.r,
            // Crate < chest < vault. Small enough that the shared spark cap barely moves.
            heat: item.kind === 'crate' ? 0.78 : item.kind === 'chest' ? 0.92 : 1.08,
          });
        }
      }
    } else {
      const vaults = this.gameState?.burningVaultSystem?.getAllItems?.() || [];
      for (let i = 0; i < vaults.length; i++) {
        const item = vaults[i];
        if (item?.isActive) {
          sources.push({
            id: `vault_${item.id}`,
            q: item.q,
            r: item.r,
            // Crate < chest < vault. Small enough that the shared spark cap barely moves.
            heat: item.kind === 'crate' ? 0.78 : item.kind === 'chest' ? 0.92 : 1.08,
          });
        }
      }
    }

    const dungeonMap = this.gameState?.dungeonEntranceSystem?.items;
    if (dungeonMap) {
      for (const item of dungeonMap.values()) {
        if (item?.isActive && !this._isMapItemEntranceHidden(item.id)) {
          sources.push({ id: `dungeon_${item.id}`, q: item.q, r: item.r });
        }
      }
    } else {
      const dungeons = this.gameState?.dungeonEntranceSystem?.getAllItems?.() || [];
      for (let i = 0; i < dungeons.length; i++) {
        const item = dungeons[i];
        if (item?.isActive && !this._isMapItemEntranceHidden(item.id)) {
          sources.push({ id: `dungeon_${item.id}`, q: item.q, r: item.r });
        }
      }
    }

    this._smoulderSourcesFrame = this._fxFrameId;
    return sources;
  }

  /**
   * Simmering smoulder FX for burning vaults + dungeon entrances.
   * Full-size orange/red sparks + soft rising heat-glow (not vortex blaze).
   * @param {number} deltaTime
   */
  updateSmoulderSparks(deltaTime) {
    if (this.isSimplifiedFireVisualsEnabled()) {
      if (this.smoulderSparks.length || this._smoulderSparkSpawnAcc.size) {
        for (let i = 0; i < this.smoulderSparks.length; i++) {
          this.smoulderSparkPool.push(this.smoulderSparks[i]);
        }
        this.smoulderSparks.length = 0;
        this._smoulderSparkSpawnAcc.clear();
      }
      return;
    }

    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    const particles = this.smoulderSparks;
    const activeIds = this._scratchActiveIds;
    activeIds.clear();
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._swapRemoveParticle(particles, i, this.smoulderSparkPool);
        continue;
      }

      if (p.kind === 'glow') {
        // Lazy heat shimmer — slow rise + soft sway
        p.vx += Math.sin(nowSec * 1.8 + (p.phase || 0)) * 8 * dt;
        p.vy += p.ay * dt;
        p.vx *= 0.97;
        p.vy *= 0.995;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
        if (p.grow) p.size += p.grow * dt;
      } else {
        p.vx += p.ax * dt;
        p.vy += p.ay * dt;
        p.vx *= p.friction;
        p.vy *= p.friction;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
      }
    }

    if (dt <= 0) return;

    const sources = this._getSmoulderSources();
    const MAX_SPARKS = 360;
    const hexR = CONFIG.HEX_RADIUS || 40;
    // Vault/dungeon baseline — sparks +10%, glow +20% vs original
    const SPARK_SCALE = 1.1;
    const GLOW_SCALE = 1.2;
    const sparkRate = 10 * SPARK_SCALE;
    const glowRate = 4 * GLOW_SCALE;

    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      activeIds.add(src.id);
      const heat = src.heat ?? 1;

      let credit = this._smoulderSparkSpawnAcc.get(src.id) || 0;
      credit += (sparkRate + glowRate) * heat * dt;
      const toSpawn = Math.min(Math.floor(credit), 14);
      credit -= toSpawn;
      this._smoulderSparkSpawnAcc.set(src.id, credit);

      if (toSpawn <= 0 || particles.length >= MAX_SPARKS) continue;

      // Dungeon entrances: +25% particle/flame size & travel (vaults keep prior look)
      const dungeonBoost = String(src.id).startsWith('dungeon_') ? 1.25 : 1;

      for (let s = 0; s < toSpawn && particles.length < MAX_SPARKS; s++) {
        const kind = Math.random() < sparkRate / (sparkRate + glowRate) ? 'spark' : 'glow';
        const p = this._acquireSmoulderSpark();
        p.hexQ = src.q;
        p.hexR = src.r;
        p.sourceId = src.id;
        p.kind = kind;
        p.phase = Math.random() * Math.PI * 2;

        if (kind === 'glow') {
          // Soft heat-glow rising from the icon body
          p.ox = (Math.random() - 0.5) * hexR * 0.5;
          p.oy = (Math.random() - 0.5) * hexR * 0.25 + hexR * 0.05;
          p.vx = (Math.random() - 0.5) * 8 * dungeonBoost;
          p.vy = -(10 + Math.random() * 16) * dungeonBoost;
          p.ax = 0;
          p.ay = -4 * dungeonBoost;
          p.friction = 1;
          p.life = 0.85 + Math.random() * 0.85;
          p.maxLife = p.life;
          p.size = (10 + Math.random() * 12 * heat) * GLOW_SCALE * dungeonBoost;
          p.grow = (4 + Math.random() * 6 * heat) * GLOW_SCALE * dungeonBoost;
          p.stretch = 1.25 + Math.random() * 0.4;
        } else {
          // Same spark scale/motion as the original vault sparks — orange/red only
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.35;
          const birthR = hexR * (0.08 + Math.random() * 0.42) * dungeonBoost;
          p.ox = Math.cos(angle) * birthR * 0.85;
          p.oy = Math.sin(angle) * birthR * 0.7 + hexR * 0.08;
          const outward = (28 + Math.random() * 55) * dungeonBoost;
          const upBoost = (35 + Math.random() * 50) * dungeonBoost;
          p.vx = Math.cos(angle) * outward * 0.85 + (Math.random() - 0.5) * 22 * dungeonBoost;
          p.vy = Math.sin(angle) * outward * 0.55 - upBoost;
          p.ax = (Math.random() - 0.5) * 10;
          p.ay = 70 + Math.random() * 50;
          p.friction = 0.984;
          p.life = 0.35 + Math.random() * 0.45;
          p.maxLife = p.life;
          p.size = (2 + Math.random() * 3 * heat) * SPARK_SCALE * dungeonBoost;
          p.grow = 0;
          p.stretch = 1.8 + Math.random();
        }

        const pal = this._smoulderPalette(kind);
        p.r = pal.r;
        p.g = pal.g;
        p.b = pal.b;
        p.coreR = pal.coreR;
        p.coreG = pal.coreG;
        p.coreB = pal.coreB;

        particles.push(p);
      }
    }

    for (const id of this._smoulderSparkSpawnAcc.keys()) {
      if (!activeIds.has(id)) this._smoulderSparkSpawnAcc.delete(id);
    }
  }

  /**
   * Draw simmering smoulder FX (ambient heat halo + soft glow + orange/red sparks).
   */
  drawSmoulderSparks() {
    if (this.isSimplifiedFireVisualsEnabled()) return;
    const particles = this.smoulderSparks;
    const sources = this._getSmoulderSources();
    if (!particles.length && !sources.length) return;

    const hexR = CONFIG.HEX_RADIUS || 40;
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const hexCache = this._particleHexScreenCache;
    hexCache.clear();
    // Shared warm halo sprite (one color); pulse via globalAlpha + draw size.
    const haloSprite = this._getFxGlowSprite(255, 120, 40, 230, 70, 25, 180, 40, 15, 'soft');

    // All passes are additive: one sprite batch.
    this._beginSpriteBatch('lighter');

    // Pass 0: persistent ambient heat halo under each vault / dungeon (always visible)
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      const base = this._hexScreenCached(src.q, src.r, hexCache);
      const screenX = base.x;
      const screenY = base.y + hexR * 0.1;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const pulse = 0.55 + Math.sin(nowSec * 2.4 + src.q * 0.7 + src.r * 1.1) * 0.15;
      const heat = src.heat ?? 1;
      const radius = hexR * (1.05 + pulse * 0.12) * 1.2 * heat;
      this._batchSprite(
        haloSprite.canvas,
        screenX - radius * 0.85,
        screenY - radius * 0.7,
        radius * 1.7,
        radius * 1.4,
        Math.min(1, 0.34 * pulse * 1.2)
      );
    }

    if (!particles.length) {
      this._endSpriteBatch();
      return;
    }

    // Pass 1: rising heat-glow blobs (additive so they read on dark hexes)
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.kind !== 'glow') continue;

      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const alpha = Math.sin(lifeRatio * Math.PI) * 0.42 * 1.2; // glow +20%
      if (alpha <= 0.02) continue;

      const size = Math.max(1, p.size);
      const stretch = p.stretch || 1.25;
      const sprite = this._getFxGlowSprite(
        p.coreR, p.coreG, p.coreB, p.r, p.g, p.b, p.r, p.g, p.b, 'soft'
      );
      // Prior ellipse half-w = size*0.5, half-h = size*0.9 after scale(1,stretch)
      const drawW = size;
      const drawH = size * 1.8 * stretch;
      this._batchSprite(sprite.canvas, screenX - drawW * 0.5, screenY - drawH * 0.5, drawW, drawH, Math.min(1, alpha));
    }

    // Pass 2: orange/red sparks (+10% size/noticeability; no white cores)
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.kind === 'glow') continue;

      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const alpha = Math.max(0, p.life / p.maxLife);
      if (alpha <= 0.02) continue;
      const size = Math.max(0.4, p.size * (0.55 + alpha * 0.55));
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const angle = Math.atan2(p.vy, p.vx);
      const streak = Math.min(9.9, (1.8 + speed * 0.035) * 1.1);
      const thick = Math.max(1.0, size);
      const streakSprite = this._getMapFxStreakSprite(p.r, p.g, p.b);
      const coreSprite = this._getMapFxSparkSprite(p.coreR, p.coreG, p.coreB);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      this._batchSpriteRot(streakSprite.canvas, screenX, screenY, cos, sin,
        -streak, -thick * 0.5, streak * 2, thick, Math.min(1, alpha * 0.9));
      const coreSize = size * 1.6;
      this._batchSpriteRot(coreSprite.canvas, screenX, screenY, cos, sin,
        -coreSize * 0.5, -coreSize * 0.5, coreSize, coreSize, Math.min(1, alpha));
    }
    this._endSpriteBatch();
  }

  /**
   * @returns {object}
   */
  _acquireSpawnerEmber() {
    return this.spawnerEmberPool.pop() || {};
  }

  _clearSpawnerEmbers() {
    const particles = this.spawnerEmbers;
    for (let i = 0; i < particles.length; i++) {
      this.spawnerEmberPool.push(particles[i]);
    }
    particles.length = 0;
    this._spawnerEmberSpawnAcc.clear();
    this._spawnerVentState.clear();
  }

  /**
   * Volatile fire FX unique to spawners: 6-axis vent jets (fire forced out along hex
   * neighbors), snapping flame tongues, and rim crackle. Reads hotter / more unstable
   * than dungeon smoulder without copying vortex spin or quiet burning-hex sparks.
   * @param {number} deltaTime
   */
  updateSpawnerEmbers(deltaTime) {
    if (this.isSimplifiedFireVisualsEnabled()) {
      if (this.spawnerEmbers.length || this._spawnerEmberSpawnAcc.size || this._spawnerVentState.size) {
        this._clearSpawnerEmbers();
      }
      return;
    }

    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    const particles = this.spawnerEmbers;
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._swapRemoveParticle(particles, i, this.spawnerEmberPool);
        continue;
      }

      if (p.kind === 'tongue') {
        // Lick up then collapse — snappier than dungeon heat-glow
        p.vx += Math.sin(nowSec * 14 + (p.phase || 0)) * 28 * dt;
        p.vx += (p.ax || 0) * dt;
        p.vy += p.ay * dt;
        p.vx *= 0.94;
        p.vy *= 0.985;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
        p.size = Math.max(1.2, p.size - dt * 7);
      } else {
        p.vx += p.ax * dt;
        p.vy += p.ay * dt;
        p.vx *= p.friction;
        p.vy *= p.friction;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
        if (p.kind === 'crack') {
          p.size = Math.max(0.5, p.size - dt * 1.8);
        }
      }
    }

    if (dt <= 0) return;

    const spawners = this.gameState?.fireSpawnerSystem?.getAllSpawners?.() || [];
    if (!spawners.length) {
      if (this.spawnerEmbers.length || this._spawnerEmberSpawnAcc.size || this._spawnerVentState.size) {
        this._clearSpawnerEmbers();
      }
      return;
    }

    const activeIds = this._scratchActiveIds;
    activeIds.clear();
    const MAX_EMBERS = 320;
    const hexR = CONFIG.HEX_RADIUS || 40;

    for (let i = 0; i < spawners.length; i++) {
      const sp = spawners[i];
      if (!sp || this._isSpawnerIntroPending(sp.q, sp.r)) continue;
      const id = `spawner_${sp.q},${sp.r}`;
      activeIds.add(id);

      const { x, y } = axialToPixel(sp.q, sp.r);
      const screenX = x + this.offsetX;
      const screenY = y + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const intensity = spawnerFxIntensity(sp.spawnerType);
      const ventRate = 16 * intensity;
      const tongueRate = 10 * intensity;
      const crackRate = 20 * intensity;
      const totalRate = ventRate + tongueRate + crackRate;

      let credit = this._spawnerEmberSpawnAcc.get(id) || 0;
      credit += totalRate * dt;
      const toSpawn = Math.min(Math.floor(credit), 18);
      credit -= toSpawn;
      this._spawnerEmberSpawnAcc.set(id, credit);

      let vent = this._spawnerVentState.get(id);
      if (!vent) {
        vent = { dir: Math.floor(Math.random() * 6), hold: 0.12 };
        this._spawnerVentState.set(id, vent);
      }
      vent.hold -= dt;
      if (vent.hold <= 0) {
        vent.dir = (vent.dir + 1 + (Math.random() < 0.18 ? 1 : 0)) % 6;
        vent.hold = 0.12 + Math.random() * 0.1;
      }

      if (toSpawn <= 0 || particles.length >= MAX_EMBERS) continue;

      const fillColor = getFireTypeDisplayColor(sp.spawnerType);
      const pal = this._fireSparkPaletteFromColor(fillColor);
      const speedScale = 0.92 + intensity * 0.18;
      const sizeScale = 0.95 + intensity * 0.12;

      for (let s = 0; s < toSpawn && particles.length < MAX_EMBERS; s++) {
        const roll = Math.random();
        const kind =
          roll < ventRate / totalRate
            ? 'vent'
            : roll < (ventRate + tongueRate) / totalRate
              ? 'tongue'
              : 'crack';

        const p = this._acquireSpawnerEmber();
        p.hexQ = sp.q;
        p.hexR = sp.r;
        p.sourceId = id;
        p.kind = kind;
        p.phase = Math.random() * Math.PI * 2;
        p.r = pal.r;
        p.g = pal.g;
        p.b = pal.b;
        p.coreR = pal.coreR;
        p.coreG = pal.coreG;
        p.coreB = pal.coreB;

        if (kind === 'vent') {
          // Signature: fire forced out along a hex neighbor axis (rotating jets)
          const angle = getDirectionAngle(vent.dir) + (Math.random() - 0.5) * 0.22;
          const birthR = hexR * (0.12 + Math.random() * 0.22);
          p.ox = Math.cos(angle) * birthR;
          p.oy = Math.sin(angle) * birthR * 0.88;
          const outward = (95 + Math.random() * 70) * speedScale;
          p.vx = Math.cos(angle) * outward + (Math.random() - 0.5) * 18;
          p.vy = Math.sin(angle) * outward * 0.88 - 12;
          p.ax = (Math.random() - 0.5) * 12;
          p.ay = 55 + Math.random() * 40;
          p.friction = 0.955;
          p.life = 0.22 + Math.random() * 0.18;
          p.maxLife = p.life;
          p.size = (2.6 + Math.random() * 3.2) * sizeScale;
          p.stretch = 1.9 + Math.random() * 0.8;
          p.ventAngle = angle;
        } else if (kind === 'tongue') {
          // Aggressive lick-up from the body, then snap back
          p.ox = (Math.random() - 0.5) * hexR * 0.38;
          p.oy = hexR * (0.12 + Math.random() * 0.16);
          p.vx = (Math.random() - 0.5) * 16 * speedScale;
          p.vy = -(85 + Math.random() * 55) * speedScale;
          p.ax = (Math.random() - 0.5) * 20;
          p.ay = 110 + Math.random() * 50;
          p.friction = 1;
          p.life = 0.32 + Math.random() * 0.22;
          p.maxLife = p.life;
          p.size = (6.5 + Math.random() * 5.5) * sizeScale;
          p.stretch = 1.85 + Math.random() * 0.7;
          p.ventAngle = 0;
        } else {
          // Rim crackle — pops off the edge and falls (hotter / wilder than hex sparks)
          const angle = Math.random() * Math.PI * 2;
          const birthR = hexR * (0.28 + Math.random() * 0.38);
          p.ox = Math.cos(angle) * birthR * 0.9;
          p.oy = Math.sin(angle) * birthR * 0.72 + hexR * 0.06;
          const pop = (40 + Math.random() * 70) * speedScale;
          p.vx = Math.cos(angle) * pop * 0.75 + (Math.random() - 0.5) * 28;
          p.vy = Math.sin(angle) * pop * 0.4 - (50 + Math.random() * 45) * speedScale;
          p.ax = (Math.random() - 0.5) * 16;
          p.ay = 95 + Math.random() * 55;
          p.friction = 0.978;
          p.life = 0.28 + Math.random() * 0.28;
          p.maxLife = p.life;
          p.size = (1.4 + Math.random() * 3.4) * sizeScale;
          p.stretch = 1.6 + Math.random() * 0.7;
          p.ventAngle = angle;
        }

        particles.push(p);
      }
    }

    for (const id of this._spawnerEmberSpawnAcc.keys()) {
      if (!activeIds.has(id)) this._spawnerEmberSpawnAcc.delete(id);
    }
    for (const id of this._spawnerVentState.keys()) {
      if (!activeIds.has(id)) this._spawnerVentState.delete(id);
    }
  }

  /**
   * Draw spawner FX: unstable pressure halo, snapping flame tongues, 6-axis vent jets, rim crackle.
   */
  drawSpawnerEmbers() {
    if (this.isSimplifiedFireVisualsEnabled()) return;
    const particles = this.spawnerEmbers;
    const spawners = this.gameState?.fireSpawnerSystem?.getAllSpawners?.() || [];
    if (!particles.length && !spawners.length) return;

    const hexR = CONFIG.HEX_RADIUS || 40;
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const hexCache = this._particleHexScreenCache;
    hexCache.clear();

    // All passes are additive: one sprite batch.
    this._beginSpriteBatch('lighter');

    // Pass 0: unstable double-pulse pressure halo (faster / more erratic than dungeon smoulder)
    if (spawners.length) {
      for (let i = 0; i < spawners.length; i++) {
        const sp = spawners[i];
        if (!sp || this._isSpawnerIntroPending(sp.q, sp.r)) continue;
        const base = this._hexScreenCached(sp.q, sp.r, hexCache);
        const screenX = base.x;
        const screenY = base.y + hexR * 0.08;
        if (!this.isHexInViewport(screenX, screenY)) continue;

        const pal = this._fireSparkPaletteFromColor(getFireTypeDisplayColor(sp.spawnerType));
        const haloSprite = this._getFxGlowSprite(
          pal.coreR, pal.coreG, pal.coreB, pal.r, pal.g, pal.b, pal.r, pal.g, pal.b, 'soft'
        );
        const intensity = spawnerFxIntensity(sp.spawnerType);
        const pulse = 0.58 + Math.sin(nowSec * 3.9 + sp.q * 0.85 + sp.r * 1.25) * 0.2;
        const flicker = 0.72 + Math.sin(nowSec * 12.5 + sp.q * 2.4 + sp.r * 1.7) * 0.28;
        const radius = hexR * (1.08 + pulse * 0.16) * (1.05 + intensity * 0.08);
        this._batchSprite(
          haloSprite.canvas,
          screenX - radius * 0.88,
          screenY - radius * 0.72,
          radius * 1.76,
          radius * 1.44,
          Math.min(1, 0.22 * pulse * flicker * (0.95 + intensity * 0.12))
        );
        const innerR = radius * 0.42;
        this._batchSprite(
          haloSprite.canvas,
          screenX - innerR,
          screenY - innerR * 0.85,
          innerR * 2,
          innerR * 1.7,
          Math.min(1, 0.28 * flicker)
        );
      }
    }

    if (!particles.length) {
      this._endSpriteBatch();
      return;
    }

    // Pass 1: snapping flame tongues (upright)
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.kind !== 'tongue') continue;

      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const alpha = Math.sin(lifeRatio * Math.PI) * 0.72;
      if (alpha <= 0.02) continue;

      const size = Math.max(1.4, p.size);
      const stretch = p.stretch || 2;
      const sprite = this._getFxGlowSprite(
        p.coreR, p.coreG, p.coreB, p.r, p.g, p.b, p.r, p.g, p.b, 'flame'
      );
      const drawW = size;
      const drawH = size * 2.15 * stretch;
      this._batchSprite(sprite.canvas, screenX - drawW * 0.5, screenY - drawH * 0.62, drawW, drawH, Math.min(1, alpha));
    }

    // Pass 2: directional vent jets (flame stretched along hex axis + spark streak)
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.kind !== 'vent') continue;

      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const alpha = Math.max(0, p.life / p.maxLife);
      if (alpha <= 0.02) continue;
      const size = Math.max(0.6, p.size * (0.55 + alpha * 0.55));
      const angle = p.ventAngle ?? Math.atan2(p.vy, p.vx);
      const stretch = p.stretch || 2;
      const flame = this._getFxGlowSprite(
        p.coreR, p.coreG, p.coreB, p.r, p.g, p.b, p.r, p.g, p.b, 'flame'
      );
      const streakSprite = this._getMapFxStreakSprite(p.r, p.g, p.b);
      const coreSprite = this._getMapFxSparkSprite(p.coreR, p.coreG, p.coreB);
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const streak = Math.min(14, 3.2 + speed * 0.05);

      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // rotate(angle - π/2): (cos, sin) → (sin, -cos)
      const drawW = size * 1.15;
      const drawH = size * 2.4 * stretch;
      this._batchSpriteRot(flame.canvas, screenX, screenY, sin, -cos,
        -drawW * 0.5, -drawH * 0.15, drawW, drawH, Math.min(1, alpha * 0.7));

      const thick = Math.max(1.15, size * 0.95);
      this._batchSpriteRot(streakSprite.canvas, screenX, screenY, cos, sin,
        -streak, -thick * 0.5, streak * 2, thick, Math.min(1, alpha * 0.95));
      const coreSize = size * 1.65;
      this._batchSpriteRot(coreSprite.canvas, screenX, screenY, cos, sin,
        -coreSize * 0.5, -coreSize * 0.5, coreSize, coreSize, Math.min(1, alpha));
    }

    // Pass 3: rim crackle sparks
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.kind !== 'crack') continue;

      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const alpha = Math.max(0, p.life / p.maxLife);
      if (alpha <= 0.02) continue;
      const size = Math.max(0.5, p.size * (0.5 + alpha * 0.6));
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const angle = Math.atan2(p.vy, p.vx);
      const streak = Math.min(11, 2.4 + speed * 0.042);
      const thick = Math.max(1.05, size);
      const streakSprite = this._getMapFxStreakSprite(p.r, p.g, p.b);
      const coreSprite = this._getMapFxSparkSprite(p.coreR, p.coreG, p.coreB);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      this._batchSpriteRot(streakSprite.canvas, screenX, screenY, cos, sin,
        -streak, -thick * 0.5, streak * 2, thick, Math.min(1, alpha * 0.92));
      const coreSize = size * 1.75;
      this._batchSpriteRot(coreSprite.canvas, screenX, screenY, cos, sin,
        -coreSize * 0.5, -coreSize * 0.5, coreSize, coreSize, Math.min(1, alpha));
    }
    this._endSpriteBatch();
  }

  /**
   * Soft mist / shear spray peeling off jet & spread water streams.
   * Full-visuals only (skipped entirely when "Simple water" is on).
   * Pattern mirrors vault/dungeon smoulder sparks: credit spawn, pool, additive draw.
   */

  /**
   * Rain drops: fall to their landing point, then ripple + tiny splash.
   * @param {number} deltaTime
   */
  updateRainDrops(deltaTime) {
    const drops = this.rainDrops;
    if (!drops.length) return;
    if (CONFIG.DISABLE_ALL_WATER_EFFECTS || !CONFIG.USE_WATER_PARTICLES) {
      for (let i = 0; i < drops.length; i++) this.rainDropPool.push(drops[i]);
      drops.length = 0;
      return;
    }
    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if (d.splash < 0) {
        d.z -= d.vz * dt;
        if (d.z <= 0) {
          d.z = 0;
          d.splash = 0;
        }
        continue;
      }
      d.splash += dt / 0.36;
      if (d.splash >= 1) {
        this.rainDropPool.push(d);
        drops[i] = drops[drops.length - 1];
        drops.pop();
      }
    }
  }

  /** Draw rain drops (called at the end of drawAllWaterParticles, same layer). */
  drawRainDrops() {
    const drops = this.rainDrops;
    if (!drops.length || CONFIG.DISABLE_ALL_WATER_EFFECTS) return;
    const ctx = this.ctx;
    const vis = ctx.globalAlpha * this.getWaterVisualAlphaScale();
    if (vis <= 0.01) return;
    const FOAM = [190, 232, 255];
    const streak = rainStreakSprite();
    const ring = ringSprite(FOAM);
    const bead = beadSprite(FOAM);
    const bk = bead.size / bead.refRadius;
    const splashBeads = !this.isSimplifiedWaterVisualsEnabled() && drops.length < 500;
    // Slight wind slant; streak sprite points +x, so rotate to fall down-left.
    const fallAng = Math.PI / 2 + 0.16;
    const fc = Math.cos(fallAng);
    const fs = Math.sin(fallAng);
    const hexCache = this._particleHexScreenCache;
    hexCache.clear();
    this._beginSpriteBatch('source-over');
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const base = this._hexScreenCached(d.hexQ, d.hexR, hexCache);
      const gx = base.x + d.gx;
      const gy = base.y + d.gy;
      if (!this.isHexInViewport(gx, gy)) continue;
      if (d.splash < 0) {
        const L = 19 * d.size;
        const W = 5 * d.size;
        // Head at the drop position, tail trailing back up the fall line.
        const hx = gx - fc * d.z;
        const hy = gy - fs * d.z;
        const a = vis * 1.45 * Math.min(1, (d.z0 - d.z) / 10 + 0.45);
        this._batchSpriteRot(streak, hx, hy, fc, fs, -L, -W / 2, L, W, Math.min(1, a));
        continue;
      }
      const u = d.splash;
      const fade = 1 - u;
      const rr = (3 + u * 11) * d.size;
      this._batchSprite(ring, gx - rr, gy - rr * 0.5, rr * 2, rr, Math.min(1, vis * fade * 1.35));
      if (splashBeads && u < 0.7) {
        const v = u / 0.7;
        const hop = 4 * v * (1 - v) * 6 * d.size;
        const bs = 1.1 * d.size * bk;
        const spread = (2 + v * 6) * d.size;
        const ba = Math.min(1, vis * (1 - v) * 1.3);
        const c = Math.cos(d.seed);
        this._batchSprite(bead.canvas, gx - spread * c - bs / 2, gy - hop - bs / 2, bs, bs, ba);
        this._batchSprite(bead.canvas, gx + spread * (0.6 + 0.4 * c) - bs / 2, gy - hop * 0.8 - bs / 2, bs * 0.8, bs * 0.8, ba);
      }
    }
    this._endSpriteBatch();
  }

  _acquireJetMist() {
    const p = this.jetMistPool.pop();
    return p || {};
  }

  _clearJetMist() {
    const particles = this.jetMist;
    for (let i = 0; i < particles.length; i++) {
      this.jetMistPool.push(particles[i]);
    }
    particles.length = 0;
    this._jetMistSpawnAcc.clear();
  }

  _jetMistPalette(kind) {
    // Cool cyan / ice-white — reads as aerosol over the existing blue beam
    if (kind === 'fleck') {
      return {
        r: 170 + Math.floor(Math.random() * 60),
        g: 220 + Math.floor(Math.random() * 30),
        b: 255,
        coreR: 240,
        coreG: 250,
        coreB: 255,
      };
    }
    if (kind === 'glint') {
      return {
        r: 200 + Math.floor(Math.random() * 40),
        g: 235 + Math.floor(Math.random() * 20),
        b: 255,
        coreR: 255,
        coreG: 255,
        coreB: 255,
      };
    }
    // mist
    return {
      r: 90 + Math.floor(Math.random() * 50),
      g: 170 + Math.floor(Math.random() * 40),
      b: 230 + Math.floor(Math.random() * 25),
      coreR: 180 + Math.floor(Math.random() * 40),
      coreG: 220 + Math.floor(Math.random() * 25),
      coreB: 255,
    };
  }

  /**
   * Active stream segments for jet (1 axis) and spread (up to 5 fan beams).
   * Positions are world pixels (pre-offset) so particles stay map-anchored.
   * @returns {Array<{id: string, towerQ: number, towerR: number, x0: number, y0: number, x1: number, y1: number, power: number, rateScale: number}>}
   */
  _getJetMistStreamSegments() {
    const segments = [];
    const towers = this.gameState?.towerSystem?.getAllTowers?.() || [];
    if (!towers.length) return segments;

    const tempRangeBonus = getTowerRangeHexBonusForGameState(
      this.gameState,
      typeof window !== 'undefined' ? window.gameLoop : null
    );

    for (let i = 0; i < towers.length; i++) {
      const tower = towers[i];
      if (!tower?.affectedHexes?.length) continue;

      const { x: tx, y: ty } = axialToPixel(tower.q, tower.r);
      const screenTX = tx + this.offsetX;
      const screenTY = ty + this.offsetY;
      if (!this.isHexInViewport(screenTX, screenTY, CONFIG.PARTICLE_CULL_MARGIN)) continue;

      const power = Math.max(1, tower.powerLevel || 1);

      if (tower.type === CONFIG.TOWER_TYPE_SPREAD) {
        const endpoints = CONFIG.ORGANIC_WATER_STREAMS
          ? this._getSpreadShowerTargets(tower, tower.affectedHexes)
          : getSpreadTowerSprayEndpoints(
            tower.q, tower.r, tower.direction,
            getSpreadTowerRange(tower.rangeLevel) + tempRangeBonus
              + getTowerSuperchargeRangeBonus(this.gameState, tower.type)
          );
        const share = Math.min(1, 5 / endpoints.length);
        for (let e = 0; e < endpoints.length; e++) {
          const ep = endpoints[e];
          segments.push({
            id: `spread_${tower.id}_${e}`,
            towerQ: tower.q,
            towerR: tower.r,
            x0: tx,
            y0: ty,
            x1: ep.x,
            y1: ep.y,
            power,
            // 5+ beams — keep total mist budget similar to a single jet
            rateScale: (e === 0 ? 0.55 : 0.32) * share,
          });
        }
        continue;
      }

      // Jet (default continuous single-direction stream) — skip non-stream tower types
      if (
        tower.type === CONFIG.TOWER_TYPE_RAIN ||
        tower.type === CONFIG.TOWER_TYPE_PULSING ||
        tower.type === CONFIG.TOWER_TYPE_BOMBER ||
        tower.type === CONFIG.TOWER_TYPE_SENTINEL ||
        tower.type === CONFIG.TOWER_TYPE_PERIMETER ||
        tower.type === CONFIG.TOWER_TYPE_CHARGE ||
        tower.type === CONFIG.TOWER_TYPE_SPREAD
      ) {
        continue;
      }

      // Jet (and legacy/untyped continuous streams)
      let farHex = null;
      let farDist2 = -1;
      const hexes = tower.affectedHexes;
      for (let h = 0; h < hexes.length; h++) {
        const hex = hexes[h];
        const dq = hex.q - tower.q;
        const dr = hex.r - tower.r;
        // cube distance proxy (axial)
        const dist2 = dq * dq + dr * dr + (dq + dr) * (dq + dr);
        if (dist2 > farDist2) {
          farDist2 = dist2;
          farHex = hex;
        }
      }
      if (!farHex || farDist2 <= 0) continue;

      const { x: ex, y: ey } = axialToPixel(farHex.q, farHex.r);
      segments.push({
        id: `jet_${tower.id}`,
        towerQ: tower.q,
        towerR: tower.r,
        x0: tx,
        y0: ty,
        x1: ex,
        y1: ey,
        power,
        rateScale: 1,
      });
    }

    return segments;
  }

  /**
   * @param {number} deltaTime
   */
  updateJetMist(deltaTime) {
    // Simple water / disabled water: no mist at all (instant clear so it never lingers).
    if (
      !CONFIG.USE_WATER_PARTICLES ||
      CONFIG.DISABLE_ALL_WATER_EFFECTS ||
      this.isSimplifiedWaterVisualsEnabled()
    ) {
      if (this.jetMist.length || this._jetMistSpawnAcc.size) this._clearJetMist();
      return;
    }

    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    const particles = this.jetMist;
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const organic = !!CONFIG.ORGANIC_WATER_STREAMS;
    // Corridor half-width (~0.28 hexR) keeps soft aura on hit-hex columns, not neighbors.
    const corridorHalf = (CONFIG.HEX_RADIUS || 40) * (organic ? 0.28 : 0.42);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._swapRemoveParticle(particles, i, this.jetMistPool);
        continue;
      }

      if (p.kind === 'mist') {
        // Soft aerosol — sway perpendicular to birth stream, slowly expand
        if (organic && p.ux != null) {
          // Sway across the stream only, never against it.
          const sw = Math.sin(nowSec * 2.6 + (p.phase || 0)) * 8 * dt;
          p.vx += -p.uy * sw;
          p.vy += p.ux * sw;
        } else {
          p.vx += Math.sin(nowSec * 2.6 + (p.phase || 0)) * 14 * dt;
          p.vy += Math.cos(nowSec * 2.1 + (p.phase || 0) * 0.7) * 10 * dt;
        }
        p.vx *= organic ? 0.94 : 0.96;
        p.vy *= organic ? 0.95 : 0.97;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
        if (p.grow) p.size += p.grow * dt;
      } else if (p.kind === 'glint') {
        // Tiny caustic sparkles that ride the stream briefly then wink out
        p.vx *= 0.99;
        p.vy *= 0.99;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
      } else {
        // fleck — fast shear droplets peeling off the beam edge
        p.vx += (p.ax || 0) * dt;
        p.vy += (p.ay || 0) * dt;
        p.vx *= p.friction || 0.98;
        p.vy *= p.friction || 0.98;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
      }

      // Keep organic mist/flecks inside the stream corridor so they don't visually
      // overlap hexes the tower isn't actually hitting.
      if (organic && p.ux != null && p.uy != null && p.streamLen > 0) {
        const along = p.ox * p.ux + p.oy * p.uy;
        const side = p.ox * (-p.uy) + p.oy * p.ux;
        if (along < -4 || along > p.streamLen + 6 || Math.abs(side) > corridorHalf) {
          p.life = 0;
        } else if (p.kind === 'mist' && Math.abs(side) > corridorHalf * 0.85) {
          // Soft pull back toward axis instead of hard kill (avoids edge flicker)
          const pull = (Math.abs(side) - corridorHalf * 0.7) * 0.35;
          const sign = side > 0 ? 1 : -1;
          p.ox -= (-p.uy) * sign * pull;
          p.oy -= p.ux * sign * pull;
        }
      }
    }

    if (dt <= 0) return;

    const segments = this._getJetMistStreamSegments();
    const activeIds = this._scratchActiveIds;
    activeIds.clear();
    // Same hard cap — organic shifts mix toward mist, not higher total count
    const MAX_MIST = 320;
    const hexR = CONFIG.HEX_RADIUS || 40;

    for (let s = 0; s < segments.length; s++) {
      const seg = segments[s];
      activeIds.add(seg.id);

      const dx = seg.x1 - seg.x0;
      const dy = seg.y1 - seg.y0;
      const len = Math.hypot(dx, dy);
      if (len < 8) continue;

      const ux = dx / len;
      const uy = dy / len;
      const px = -uy; // perpendicular
      const py = ux;

      // Base rates; power levels thicken the jet visually a bit.
      // Organic: more soft mist / fewer shear flecks (nebulous aura without extra particles).
      const powerBoost = 1 + (seg.power - 1) * 0.18;
      const mistRate = (organic ? 7 : 14) * seg.rateScale * powerBoost;
      const fleckRate = (organic ? 16 : 22) * seg.rateScale * powerBoost;
      const glintRate = (organic ? 4 : 6) * seg.rateScale * powerBoost;
      const totalRate = mistRate + fleckRate + glintRate;

      let credit = this._jetMistSpawnAcc.get(seg.id) || 0;
      credit += totalRate * dt;
      const toSpawn = Math.min(Math.floor(credit), 12);
      credit -= toSpawn;
      this._jetMistSpawnAcc.set(seg.id, credit);

      if (toSpawn <= 0 || particles.length >= MAX_MIST) continue;

      for (let n = 0; n < toSpawn && particles.length < MAX_MIST; n++) {
        const roll = Math.random() * totalRate;
        let kind = 'fleck';
        if (roll < mistRate) kind = 'mist';
        else if (roll < mistRate + fleckRate) kind = 'fleck';
        else kind = 'glint';

        const p = this._acquireJetMist();
        p.hexQ = seg.towerQ;
        p.hexR = seg.towerR;
        p.sourceId = seg.id;
        p.kind = kind;
        p.phase = Math.random() * Math.PI * 2;
        p.ux = ux;
        p.uy = uy;
        p.streamLen = len;

        // Bias spawn toward tip (impact spray) + a little near nozzle
        let t;
        const tipBias = Math.random();
        if (tipBias < 0.22) t = 0.05 + Math.random() * 0.18; // nozzle
        else if (tipBias < 0.55) t = 0.72 + Math.random() * 0.28; // tip spray
        else t = 0.15 + Math.random() * 0.7; // along stream

        const along = t * len;
        // Organic: tighter lateral spawn so soft blobs stay on hit hexes
        const sideScale = organic
          ? (kind === 'mist' ? 0.2 : 0.12)
          : (kind === 'mist' ? 0.35 : 0.18);
        const side = (Math.random() - 0.5) * hexR * sideScale;
        // Offset from tower hex center along the stream axis
        p.ox = ux * along + px * side;
        p.oy = uy * along + py * side;

        if (kind === 'mist') {
          const peel = (Math.random() < 0.5 ? -1 : 1) * (organic ? (8 + Math.random() * 18) : (18 + Math.random() * 36));
          const drift = organic ? (8 + Math.random() * 18) : (10 + Math.random() * 28);
          // Organic mist rides downstream; a screen-up float read as flowing back toward
          // the tower on beams aimed down the map.
          p.vx = px * peel + ux * drift * (organic ? 1.6 : 0.35);
          p.vy = py * peel + uy * drift * (organic ? 1.6 : 0.35) - (organic ? 0 : 4 + Math.random() * 10);
          p.ax = 0;
          p.ay = organic ? 0 : -6;
          p.friction = 1;
          p.life = organic ? (0.5 + Math.random() * 0.65) : (0.45 + Math.random() * 0.55);
          p.maxLife = p.life;
          // Organic mist: slightly larger soft blobs, slower grow (aura without runaway overdraw)
          p.size = organic
            ? (9 + Math.random() * 14 + (seg.power - 1) * 1.8)
            : (7 + Math.random() * 11 + (seg.power - 1) * 1.5);
          p.grow = organic ? (3 + Math.random() * 6) : (6 + Math.random() * 10);
          p.stretch = organic ? (1.25 + Math.random() * 0.55) : (1.15 + Math.random() * 0.45);
        } else if (kind === 'glint') {
          const speed = 40 + Math.random() * 70;
          p.vx = ux * speed + px * (Math.random() - 0.5) * (organic ? 12 : 18);
          p.vy = uy * speed + py * (Math.random() - 0.5) * (organic ? 12 : 18);
          p.ax = 0;
          p.ay = 0;
          p.friction = 0.99;
          p.life = 0.12 + Math.random() * 0.18;
          p.maxLife = p.life;
          p.size = organic ? (0.7 + Math.random() * 1.4) : (1.2 + Math.random() * 1.8);
          p.grow = 0;
          p.stretch = 1;
        } else {
          // fleck
          const peel = (Math.random() < 0.5 ? -1 : 1) * (organic ? (16 + Math.random() * 36) : (30 + Math.random() * 70));
          const forward = 50 + Math.random() * 90;
          p.vx = ux * forward + px * peel;
          p.vy = uy * forward + py * peel - (Math.random() * 20);
          p.ax = px * peel * 0.15;
          p.ay = organic ? 6 + Math.random() * 10 : 25 + Math.random() * 40;
          p.friction = 0.975;
          p.life = 0.22 + Math.random() * 0.32;
          p.maxLife = p.life;
          p.size = organic ? (0.8 + Math.random() * 1.6) : (1.4 + Math.random() * 2.2);
          p.grow = 0;
          p.stretch = 2 + Math.random() * 1.4;
        }

        const pal = this._jetMistPalette(kind);
        p.r = pal.r;
        p.g = pal.g;
        p.b = pal.b;
        p.coreR = pal.coreR;
        p.coreG = pal.coreG;
        p.coreB = pal.coreB;

        particles.push(p);
      }
    }

    for (const id of this._jetMistSpawnAcc.keys()) {
      if (!activeIds.has(id)) this._jetMistSpawnAcc.delete(id);
    }
  }

  /**
   * Draw soft stream mist / shear flecks / caustic glints (additive).
   */
  drawJetMist() {
    if (
      !CONFIG.USE_WATER_PARTICLES ||
      CONFIG.DISABLE_ALL_WATER_EFFECTS ||
      this.isSimplifiedWaterVisualsEnabled()
    ) {
      return;
    }

    const particles = this.jetMist;
    if (!particles.length) return;

    const ctx = this.ctx;
    const wVis = this.getWaterVisualAlphaScale() * this.getJetStreamVisibilityLift();
    const organic = !!CONFIG.ORGANIC_WATER_STREAMS;
    const mistAlphaPeak = organic ? 0.2 : 0.28;
    const hexCache = this._particleHexScreenCache;
    hexCache.clear();

    // Everything here is additive, so mist, flecks and glint sprites share one sprite batch
    // in any order, and the glint crosses can be stroked after it.
    const crosses = this._jetGlintCrosses || (this._jetGlintCrosses = []);
    crosses.length = 0;
    this._beginSpriteBatch('lighter');
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const kind = p.kind;
      if (kind !== 'mist' && kind !== 'fleck' && kind !== 'glint') continue;

      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      if (kind === 'mist') {
        // Soft mist blobs
        const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
        const alpha = Math.sin(lifeRatio * Math.PI) * mistAlphaPeak * wVis;
        if (alpha <= 0.015) continue;

        const size = Math.max(1, p.size);
        const stretch = p.stretch || 1.2;
        const angle = Math.atan2(p.uy || 0, p.ux || 1) + Math.PI / 2;
        const sprite = this._getFxGlowSprite(
          p.coreR, p.coreG, p.coreB, p.r, p.g, p.b, p.r, p.g, p.b, 'mist'
        );
        // Mist sprite baked as ellipse (0.55 × 0.85); stretch + stream angle via transform.
        const drawW = size * (organic ? 1.25 : 1.1);
        const drawH = size * (organic ? 1.85 : 1.7) * stretch;
        this._batchSpriteRot(sprite.canvas, screenX, screenY, Math.cos(angle), Math.sin(angle),
          -drawW * 0.5, -drawH * 0.5, drawW, drawH, Math.min(1, alpha));
      } else if (kind === 'fleck') {
        // Shear flecks (streaked)
        const alpha = Math.max(0, p.life / p.maxLife) * 0.85 * wVis;
        if (alpha <= 0.02) continue;

        const size = Math.max(0.4, p.size * (0.5 + alpha * 0.6));
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const angle = Math.atan2(p.vy, p.vx);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const streak = Math.min(8, 1.6 + speed * 0.03);
        const thick = Math.max(0.9, size * 0.9);
        const streakSprite = this._getMapFxStreakSprite(p.r, p.g, p.b);
        const coreSprite = this._getMapFxSparkSprite(p.coreR, p.coreG, p.coreB);
        this._batchSpriteRot(streakSprite.canvas, screenX, screenY, cos, sin,
          -streak, -thick * 0.5, streak * 2, thick, Math.min(1, alpha * 0.85));
        const coreSize = size * 1.4;
        this._batchSpriteRot(coreSprite.canvas, screenX, screenY, cos, sin,
          -coreSize * 0.5, -coreSize * 0.5, coreSize, coreSize, Math.min(1, alpha));
      } else {
        // Caustic glints (tiny bright pops)
        const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));
        const alpha = Math.sin(lifeRatio * Math.PI) * 0.95 * wVis;
        if (alpha <= 0.03) continue;

        const size = Math.max(0.5, p.size);
        const sprite = this._getMapFxSparkSprite(p.coreR, p.coreG, p.coreB);
        const draw = size * 4.4;
        this._batchSprite(sprite.canvas, screenX - draw * 0.5, screenY - draw * 0.5, draw, draw, Math.min(1, alpha));
        crosses.push(p, screenX, screenY, size, alpha);
      }
    }
    this._endSpriteBatch();

    if (crosses.length === 0) return;
    // Tiny cross sparkle per glint, at the glint's globalAlpha as well as the rgba alpha.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < crosses.length; i += 5) {
      const p = crosses[i];
      const screenX = crosses[i + 1];
      const screenY = crosses[i + 2];
      const size = crosses[i + 3];
      const alpha = crosses[i + 4];
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.strokeStyle = `rgba(${p.coreR},${p.coreG},${p.coreB},${alpha * 0.7})`;
      ctx.beginPath();
      ctx.moveTo(screenX - size * 2.2, screenY);
      ctx.lineTo(screenX + size * 2.2, screenY);
      ctx.moveTo(screenX, screenY - size * 2.2);
      ctx.lineTo(screenX, screenY + size * 2.2);
      ctx.stroke();
    }
    ctx.restore();
    crosses.length = 0;
  }

  /**
   * Clear glass bubbles rising from active water buckets / tanks / vats.
   * Hollow rims (not additive glow) so they read as water, not steam.
   * @param {number} deltaTime
   */
  updateWaterTankBubbles(deltaTime) {
    const dt = Math.max(0, Math.min(0.05, Number(deltaTime) || 0));
    const particles = this.waterBubbles;
    const activeIds = this._scratchActiveIds;
    activeIds.clear();
    const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._swapRemoveParticle(particles, i, this.waterBubblePool);
        continue;
      }

      // Gentle lateral wobble + slow rise
      p.vx += Math.sin(nowSec * (2.2 + (p.wobbleFreq || 1)) + (p.phase || 0)) * (p.wobbleAmp || 12) * dt;
      p.vy += p.ay * dt;
      p.vx *= 0.96;
      p.vy *= 0.995;
      p.ox += p.vx * dt;
      p.oy += p.vy * dt;
      if (p.grow) p.size += p.grow * dt;
    }

    if (dt <= 0) return;

    const tanks = this.gameState?.waterTankSystem?.getAllWaterTanks?.() || [];
    const MAX_BUBBLES = 570;
    const hexR = CONFIG.HEX_RADIUS || 40;
    // Bucket baseline (+10% vs prior); tank +20% on that; vat +20% on tank
    const BASE_SPAWN_RATE = 3.9 * 1.1;
    const BASE_SIZE_MIN = 1.40625 * 1.1;
    const BASE_SIZE_RANGE = 3.75 * 1.1;
    const BASE_GROW_MIN = 0.1875 * 1.1;
    const BASE_GROW_RANGE = 0.6875 * 1.1;

    for (let s = 0; s < tanks.length; s++) {
      const tank = tanks[s];
      if (!tank || tank.isActive === false) continue;
      const id = String(tank.id ?? `${tank.q},${tank.r}`);
      activeIds.add(id);
      if (this._pickupThrowPose(tank)?.airborne) continue;

      const typeId = tank.typeId || 'water_bucket';
      const tierScale =
        typeId === 'water_vat' ? 1.2 * 1.2 : typeId === 'water_tank' ? 1.2 : 1;
      // Travel height: +25% baseline; tank/vat climb a bit higher still
      const riseScale =
        1.25 * (typeId === 'water_vat' ? 1.2 : typeId === 'water_tank' ? 1.1 : 1);

      let acc = this._waterBubbleSpawnAcc.get(id) || 0;
      acc += BASE_SPAWN_RATE * tierScale * dt;
      // Slight per-tank jitter so they don't pulse in sync
      const jitter = 0.35 + (Math.abs(Math.sin((tank.q || 0) * 12.9898 + (tank.r || 0) * 78.233)) * 0.9);
      while (acc >= 1 && particles.length < MAX_BUBBLES) {
        acc -= 1;
        if (Math.random() > 0.72 * jitter) continue; // irregular gaps

        const p = this.waterBubblePool.pop() || {};
        p.hexQ = tank.q;
        p.hexR = tank.r;
        p.sourceId = id;
        // Spawn near top of the container sprite
        const spreadX = hexR * (0.12 + Math.random() * 0.28);
        p.ox = (Math.random() - 0.5) * 2 * spreadX;
        p.oy = -hexR * (0.05 + Math.random() * 0.22);
        p.vx = (Math.random() - 0.5) * 8;
        p.vy = -(10 + Math.random() * 18) * riseScale; // rise
        p.ay = -(6 + Math.random() * 10) * riseScale;
        p.phase = Math.random() * Math.PI * 2;
        p.wobbleFreq = 0.8 + Math.random() * 1.8;
        p.wobbleAmp = 8 + Math.random() * 14;
        p.size = (BASE_SIZE_MIN + Math.random() * BASE_SIZE_RANGE) * tierScale;
        p.grow = (BASE_GROW_MIN + Math.random() * BASE_GROW_RANGE) * tierScale;
        // Longer life so they keep rising further before fading
        p.maxLife = (0.7 + Math.random() * 1.1) * riseScale;
        p.life = p.maxLife;
        p.highlight = Math.random() < 0.78;

        particles.push(p);
      }
      this._waterBubbleSpawnAcc.set(id, acc);
    }

    // Drop spawn credit for tanks that are gone
    for (const key of this._waterBubbleSpawnAcc.keys()) {
      if (!activeIds.has(key)) this._waterBubbleSpawnAcc.delete(key);
    }
  }

  drawWaterTankBubbles() {
    const particles = this.waterBubbles;
    if (!particles.length) return;
    const ctx = this.ctx;
    const hexCache = this._particleHexScreenCache;
    hexCache.clear();

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const base = this._hexScreenCached(p.hexQ, p.hexR, hexCache);
      const screenX = base.x + p.ox;
      const screenY = base.y + p.oy;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const t = Math.max(0, Math.min(1, p.life / p.maxLife));
      const fade = t > 0.75 ? (1 - t) / 0.25 : Math.min(1, t / 0.2);
      const alpha = fade * fade;
      if (alpha <= 0.01) continue;

      // Hollow ring at 25% of the prior draw size; keep the clear-bubble look.
      const radius = Math.max(0.85, p.size * 0.675);
      const rimW = Math.max(0.35, Math.min(0.5, radius * 0.14));

      ctx.save();
      ctx.translate(screenX, screenY);
      ctx.globalAlpha = alpha;

      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = rimW;
      ctx.stroke();

      if (p.highlight) {
        // Specular tick on the NW rim only — never a filled core
        const hx = -radius * 0.62;
        const hy = -radius * 0.62;
        ctx.beginPath();
        ctx.arc(hx, hy, Math.max(0.22, rimW * 0.55), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.fill();
      }

      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Compact tower pickup (vault reward): base + turret sprites at collectible scale.
   * Caller has already translated to the hex center.
   */
  _drawCurrencyTowerPickupSprites(item, isBeingHitByWater) {
    const towerType = item.towerType || 'jet';
    const rangeLevel = Math.min(4, Math.max(1, Math.floor(Number(item.rangeLevel) || 1)));
    const powerLevel = Math.min(4, Math.max(1, Math.floor(Number(item.powerLevel) || 1)));
    const turretSprite = this.loadTowerSprite(towerType, 'range', rangeLevel);
    const baseSprite = powerLevel > 1 ? this.loadTowerSprite(towerType, 'power', powerLevel) : null;
    const spriteSize = CONFIG.HEX_RADIUS * 0.8 * 1.5 * 0.85;

    this.drawTreasureShimmerAura(spriteSize, spriteSize, item.id || 'tower', {
      palette: 'green',
      scale: 1.15 * 0.75 * 1.25,
    });

    if (isBeingHitByWater) {
      const flashTime = (performance.now() / 1000) * 3.0;
      const flashValue = (Math.sin(flashTime) + 1) / 2;
      this.ctx.globalAlpha = 0.5 + flashValue * 0.5;
    }

    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    if (baseSprite && baseSprite.complete && baseSprite.naturalWidth > 0) {
      this.ctx.drawImage(baseSprite, -spriteSize / 2, -spriteSize / 2, spriteSize, spriteSize);
    }
    if (turretSprite && turretSprite.complete && turretSprite.naturalWidth > 0) {
      this.ctx.drawImage(turretSprite, -spriteSize / 2, -spriteSize / 2, spriteSize, spriteSize);
    }
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.imageSmoothingQuality = 'low';
    if (isBeingHitByWater) {
      this.ctx.globalAlpha = 1.0;
    }
  }

  /**
   * Draw currency items on the map
   * @param {CurrencyItemSystem} currencyItemSystem - The currency item system
   */
  /**
   * Counted vault rewards (upgrade plans and the like) tossed out of a burning vault.
   * @param {import('../systems/currencyItemSystem.js').CurrencyItemSystem} currencyItemSystem
   */
  drawVaultThrownCurrencyItems(currencyItemSystem) {
    this.drawCurrencyItems(currencyItemSystem, { thrownPass: true });
  }

  /**
   * Map sprite for a currency-system pickup. Money stays on currency.png.
   * @param {object|null|undefined} item
   */
  _currencyPickupSpriteFilename(item) {
    switch (item?.itemType) {
      case 'movement_token':
        return 'movement_token.png';
      case 'xp':
        return 'xp.png';
      case 'shield':
        return getShieldItemSpriteFilename();
      case 'suppression_bomb':
        return `suppression_${clampSuppressionBombLevel(item.value || 1)}.png`;
      case 'upgrade_plans':
        return 'upgrade_token.png';
      case 'specialty_plans':
        return 'special.png';
      case 'supercharger':
        return CONFIG.TOWER_SUPERCHARGE?.sprite || 'supercharger.png';
      case 'tree_juice':
        return 'town_defense.png';
      default:
        return 'currency.png';
    }
  }

  /**
   * Airborne hero toss, drawn in screen space after the portrait so the juice leaves the hero graphic.
   * Landing hops are drawn with the map items once the arc finishes.
   * @param {import('../systems/currencyItemSystem.js').CurrencyItemSystem} currencyItemSystem
   */
  drawHeroTossedTreeJuice(currencyItemSystem) {
    if (!currencyItemSystem?.getAllItems) return;
    const zoom = this.getMapZoom() || 1;
    const spriteSize = CONFIG.HEX_RADIUS * 0.8 * 1.5 * 0.85;

    for (const item of currencyItemSystem.getAllItems()) {
      if (!item?.isActive) continue;
      const pose = this._heroThrowPose(item);
      if (!pose?.airborne || (pose.alpha ?? 1) <= 0) continue;

      const sprite = this.getItemSprite(this._currencyPickupSpriteFilename(item));
      if (!(sprite?.complete && sprite.naturalWidth > 0)) continue;
      const aspect = sprite.naturalHeight / sprite.naturalWidth;

      const dest = axialToPixel(item.q, item.r);
      const shadow = this.worldToScreen(dest.x, dest.y);
      const u = pose.flightU ?? 0;
      this.ctx.save();
      this.ctx.translate(shadow.x, shadow.y + 6 * zoom);
      this.ctx.scale(zoom, zoom * 0.42);
      this.ctx.globalAlpha = 0.12 + 0.22 * u;
      this.ctx.fillStyle = '#06210c';
      this.ctx.beginPath();
      this.ctx.arc(0, 0, 10 + 14 * u, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();

      const drawSprite = (pt, alpha) => {
        const screen = this.worldToScreen(pt.x, pt.y);
        const scale = (pt.scale ?? 1) * zoom;
        const w = spriteSize * scale;
        const h = w * aspect;
        this.ctx.save();
        this.ctx.translate(screen.x, screen.y);
        if (pt.rotation) this.ctx.rotate(pt.rotation);
        this.ctx.globalAlpha = alpha;
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
        this.ctx.restore();
      };

      if (pose.ghosts?.length) {
        for (const ghost of pose.ghosts) drawSprite(ghost, ghost.alpha ?? 0.2);
      }
      drawSprite(pose, pose.alpha ?? 1);
    }
  }

  /**
   * Airborne water gifts tossed by a hero ability. Same screen-space pass as tree juice.
   * Landing hops are drawn with the map water items once the arc finishes.
   * @param {import('../systems/waterTankSystem.js').WaterTankSystem} waterTankSystem
   */
  drawHeroTossedWaterTanks(waterTankSystem) {
    if (!waterTankSystem?.getAllWaterTanks) return;
    const zoom = this.getMapZoom() || 1;
    const spriteSize = getWaterTankMapSpriteSize();

    for (const tank of waterTankSystem.getAllWaterTanks()) {
      if (!tank || tank.isActive === false) continue;
      const pose = this._heroThrowPose(tank);
      if (!pose?.airborne || (pose.alpha ?? 1) <= 0) continue;

      const sprite = this.getItemSprite(getWaterTankTypeConfig(tank.typeId).sprite);
      if (!(sprite?.complete && sprite.naturalWidth > 0)) continue;
      const aspect = sprite.naturalHeight / sprite.naturalWidth;

      const dest = axialToPixel(tank.q, tank.r);
      const shadow = this.worldToScreen(dest.x, dest.y);
      const u = pose.flightU ?? 0;
      this.ctx.save();
      this.ctx.translate(shadow.x, shadow.y + 6 * zoom);
      this.ctx.scale(zoom, zoom * 0.42);
      this.ctx.globalAlpha = 0.12 + 0.22 * u;
      this.ctx.fillStyle = '#062433';
      this.ctx.beginPath();
      this.ctx.arc(0, 0, 12 + 16 * u, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();

      const drawSprite = (pt, alpha) => {
        const screen = this.worldToScreen(pt.x, pt.y);
        const scale = (pt.scale ?? 1) * zoom;
        const w = spriteSize * scale;
        const h = w * aspect;
        this.ctx.save();
        this.ctx.translate(screen.x, screen.y);
        if (pt.rotation) this.ctx.rotate(pt.rotation);
        this.ctx.globalAlpha = alpha;
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
        this.ctx.restore();
      };

      if (pose.ghosts?.length) {
        for (const ghost of pose.ghosts) drawSprite(ghost, ghost.alpha ?? 0.2);
      }
      drawSprite(pose, pose.alpha ?? 1);
    }
  }

  /**
   * In-flight auto-shields arcing toward map towers (landing hops until apply).
   * @param {import('../main.js').GameState} gameState
   */
  drawAutoShieldTossLandings(gameState) {
    const queue = getAutoShieldTossQueue(gameState);
    if (!queue.length) return;

    const spriteScale = Number(CONFIG.MAP_SHIELD_SPRITE_SCALE) || 1.7;
    const spriteSize = CONFIG.HEX_RADIUS * spriteScale;

    for (const entry of queue) {
      if (entry.resolved) continue;
      const pose = this._heroThrowPose(entry);
      if (!pose || pose.airborne) continue;

      const sprite = this.getItemSprite(getShieldTossSpriteFilename(entry.level));
      if (!(sprite?.complete && sprite.naturalWidth > 0)) continue;

      const dest = axialToPixel(entry.q, entry.r);
      const worldX = pose.x ?? dest.x;
      const worldY = pose.y ?? dest.y;
      const screenX = worldX + this.offsetX;
      const screenY = worldY + this.offsetY;
      if (!this.isHexInViewport(screenX, screenY)) continue;

      const spriteWidth = spriteSize;
      const spriteHeight = sprite.naturalHeight * (spriteWidth / sprite.naturalWidth);

      this.ctx.save();
      this.ctx.translate(screenX, screenY);
      if (pose.rotation) this.ctx.rotate(pose.rotation);
      const poseScaleX = (pose.scale ?? 1) * (pose.scaleX ?? 1);
      const poseScaleY = (pose.scale ?? 1) * (pose.scaleY ?? 1);
      if (poseScaleX !== 1 || poseScaleY !== 1) this.ctx.scale(poseScaleX, poseScaleY);
      this.ctx.globalAlpha = pose.alpha ?? 1;
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
      this.ctx.drawImage(sprite, -spriteWidth / 2, -spriteHeight / 2, spriteWidth, spriteHeight);
      this.ctx.restore();
    }
  }

  /**
   * Airborne auto-shields from the hero portrait (screen-space pass).
   * @param {import('../main.js').GameState} gameState
   */
  drawHeroTossedAutoShields(gameState) {
    const queue = getAutoShieldTossQueue(gameState);
    if (!queue.length) return;

    const zoom = this.getMapZoom() || 1;
    const spriteScale = Number(CONFIG.MAP_SHIELD_SPRITE_SCALE) || 1.7;
    const spriteSize = CONFIG.HEX_RADIUS * spriteScale;

    for (const entry of queue) {
      if (entry.resolved) continue;
      const pose = this._heroThrowPose(entry);
      if (!pose?.airborne || (pose.alpha ?? 1) <= 0) continue;

      const sprite = this.getItemSprite(getShieldTossSpriteFilename(entry.level));
      if (!(sprite?.complete && sprite.naturalWidth > 0)) continue;
      const aspect = sprite.naturalHeight / sprite.naturalWidth;

      const dest = axialToPixel(entry.q, entry.r);
      const shadow = this.worldToScreen(dest.x, dest.y);
      const u = pose.flightU ?? 0;
      this.ctx.save();
      this.ctx.translate(shadow.x, shadow.y + 6 * zoom);
      this.ctx.scale(zoom, zoom * 0.42);
      this.ctx.globalAlpha = 0.12 + 0.22 * u;
      this.ctx.fillStyle = '#280a38';
      this.ctx.beginPath();
      this.ctx.arc(0, 0, 10 + 14 * u, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();

      const drawSprite = (pt, alpha) => {
        const screen = this.worldToScreen(pt.x, pt.y);
        const scale = (pt.scale ?? 1) * zoom;
        const w = spriteSize * scale;
        const h = w * aspect;
        this.ctx.save();
        this.ctx.translate(screen.x, screen.y);
        if (pt.rotation) this.ctx.rotate(pt.rotation);
        this.ctx.globalAlpha = alpha;
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
        this.ctx.restore();
      };

      if (pose.ghosts?.length) {
        for (const ghost of pose.ghosts) drawSprite(ghost, ghost.alpha ?? 0.2);
      }
      drawSprite(pose, pose.alpha ?? 1);
    }
  }

  /**
   * Airborne suppression bombs from auto-formation tosses.
   * @param {import('../systems/suppressionBombSystem.js').SuppressionBombSystem} suppressionBombSystem
   */
  drawHeroTossedSuppressionBombs(suppressionBombSystem) {
    if (!suppressionBombSystem?.getAllSuppressionBombs) return;
    const zoom = this.getMapZoom() || 1;
    const spriteSize = CONFIG.HEX_RADIUS * (Number(CONFIG.MAP_SUPPRESSION_BOMB_SPRITE_SCALE) || 1.2);

    for (const bomb of suppressionBombSystem.getAllSuppressionBombs()) {
      const pose = this._heroThrowPose(bomb);
      if (!pose?.airborne || (pose.alpha ?? 1) <= 0) continue;

      const sprite = this.getItemSprite(`suppression_${bomb.level}.png`);
      if (!(sprite?.complete && sprite.naturalWidth > 0)) continue;
      const aspect = sprite.naturalHeight / sprite.naturalWidth;

      const dest = axialToPixel(bomb.q, bomb.r);
      const shadow = this.worldToScreen(dest.x, dest.y);
      const u = pose.flightU ?? 0;
      this.ctx.save();
      this.ctx.translate(shadow.x, shadow.y + 6 * zoom);
      this.ctx.scale(zoom, zoom * 0.42);
      this.ctx.globalAlpha = 0.12 + 0.22 * u;
      this.ctx.fillStyle = '#1a0a24';
      this.ctx.beginPath();
      this.ctx.arc(0, 0, 10 + 14 * u, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();

      const drawSprite = (pt, alpha) => {
        const screen = this.worldToScreen(pt.x, pt.y);
        const scale = (pt.scale ?? 1) * zoom;
        const w = spriteSize * scale;
        const h = w * aspect;
        this.ctx.save();
        this.ctx.translate(screen.x, screen.y);
        if (pt.rotation) this.ctx.rotate(pt.rotation);
        this.ctx.globalAlpha = alpha;
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
        this.ctx.restore();
      };

      if (pose.ghosts?.length) {
        for (const ghost of pose.ghosts) drawSprite(ghost, ghost.alpha ?? 0.2);
      }
      drawSprite(pose, pose.alpha ?? 1);
    }
  }

  drawHeroTossedMysteryItems(mysteryItemSystem) {
    if (!mysteryItemSystem?.getAllItems) return;
    const zoom = this.getMapZoom() || 1;
    const spriteSize = CONFIG.HEX_RADIUS * 1.6;

    for (const item of mysteryItemSystem.getAllItems()) {
      if (!item?.isActive) continue;
      const pose = this._heroThrowPose(item);
      if (!pose?.airborne || (pose.alpha ?? 1) <= 0) continue;

      const itemConfig = CONFIG.MYSTERY_ITEMS[item.itemId];
      if (!itemConfig) continue;
      const sprite = this.getItemSprite(itemConfig.sprite);
      if (!(sprite?.complete && sprite.naturalWidth > 0)) continue;
      const aspect = sprite.naturalHeight / sprite.naturalWidth;

      const dest = axialToPixel(item.q, item.r);
      const shadow = this.worldToScreen(dest.x, dest.y);
      const u = pose.flightU ?? 0;
      this.ctx.save();
      this.ctx.translate(shadow.x, shadow.y + 6 * zoom);
      this.ctx.scale(zoom, zoom * 0.42);
      this.ctx.globalAlpha = 0.12 + 0.22 * u;
      this.ctx.fillStyle = '#06210c';
      this.ctx.beginPath();
      this.ctx.arc(0, 0, 12 + 16 * u, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();

      const drawSprite = (pt, alpha) => {
        const screen = this.worldToScreen(pt.x, pt.y);
        const scale = (pt.scale ?? 1) * zoom;
        const w = spriteSize * scale;
        const h = w * aspect;
        this.ctx.save();
        this.ctx.translate(screen.x, screen.y);
        if (pt.rotation) this.ctx.rotate(pt.rotation);
        this.ctx.globalAlpha = alpha;
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
        this.ctx.restore();
      };

      if (pose.ghosts?.length) {
        for (const ghost of pose.ghosts) drawSprite(ghost, ghost.alpha ?? 0.2);
      }
      drawSprite(pose, pose.alpha ?? 1);
    }
  }

  /**
   * Airborne temporary power-ups tossed by a hero ability.
   * Landing hops are drawn with the map power-ups once the arc finishes.
   * @param {import('../systems/tempPowerUpItemSystem.js').TempPowerUpItemSystem} tempPowerUpItemSystem
   */
  drawHeroTossedTempPowerUps(tempPowerUpItemSystem) {
    if (!tempPowerUpItemSystem?.getAllItems) return;
    const zoom = this.getMapZoom() || 1;
    const spriteSize = CONFIG.HEX_RADIUS * 0.8 * 1.5 * 0.85;

    for (const item of tempPowerUpItemSystem.getAllItems()) {
      if (!item?.isActive) continue;
      const pose = this._heroThrowPose(item);
      if (!pose?.airborne || (pose.alpha ?? 1) <= 0) continue;

      const graphicFilename = getPowerUpGraphicFilename(item.powerUpId);
      if (!graphicFilename) continue;
      let sprite = this.powerUpSprites.get(graphicFilename);
      if (!sprite) {
        sprite = new Image();
        sprite.src = `assets/images/power_ups/${graphicFilename}`;
        this.powerUpSprites.set(graphicFilename, sprite);
      }
      if (!(sprite.complete && sprite.naturalWidth > 0)) continue;
      const aspect = sprite.naturalHeight / sprite.naturalWidth;

      const dest = axialToPixel(item.q, item.r);
      const shadow = this.worldToScreen(dest.x, dest.y);
      const u = pose.flightU ?? 0;
      this.ctx.save();
      this.ctx.translate(shadow.x, shadow.y + 6 * zoom);
      this.ctx.scale(zoom, zoom * 0.42);
      this.ctx.globalAlpha = 0.12 + 0.22 * u;
      this.ctx.fillStyle = '#061433';
      this.ctx.beginPath();
      this.ctx.arc(0, 0, 10 + 14 * u, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();

      const drawSprite = (pt, alpha) => {
        const screen = this.worldToScreen(pt.x, pt.y);
        const scale = (pt.scale ?? 1) * zoom;
        const w = spriteSize * scale;
        const h = w * aspect;
        this.ctx.save();
        this.ctx.translate(screen.x, screen.y);
        if (pt.rotation) this.ctx.rotate(pt.rotation);
        this.ctx.globalAlpha = alpha;
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
        this.ctx.restore();
      };

      if (pose.ghosts?.length) {
        for (const ghost of pose.ghosts) drawSprite(ghost, ghost.alpha ?? 0.2);
      }
      drawSprite(pose, pose.alpha ?? 1);
    }
  }

  drawCurrencyItems(currencyItemSystem, options = {}) {
    if (!currencyItemSystem) return;
    
    const items = currencyItemSystem.getAllItems();
    
    items.forEach(item => {
      if (!item.isActive) return;

      const pose = this._pickupThrowPose(item);
      if (pose?.heroToss && pose.airborne) return;
      if (options.thrownPass) {
        if (!pose) return;
      } else if (pose) {
        return;
      }
      
      const dest = axialToPixel(item.q, item.r);
      const worldX = pose ? pose.x : dest.x;
      const worldY = pose ? pose.y : dest.y;
      const screenX = worldX + this.offsetX;
      const screenY = worldY + this.offsetY;

      if (options.thrownPass && !this.isHexInViewport(screenX, screenY, pose?.airborne ? CONFIG.HEX_RADIUS * 3 : 0)) {
        return;
      }
      
      // Check if item hex is on fire
      const itemHex = this.gameState?.gridSystem?.getHex(item.q, item.r);
      const isItemOnFire = itemHex && itemHex.isBurning;
      
      // Check if item is being hit by water (health ticking down)
      const isBeingHitByWater = itemHex && itemHex.isBeingSprayed && this.isWaveActiveForSprayHitVisuals();
      
      if (!pose?.airborne) {
        this._strokeMapHexBorder(dest.x + this.offsetX, dest.y + this.offsetY, itemHex, 1);
      }
      
      // Draw bonus item sprite (currency / xp / token / consumables)
      this.ctx.save();
      const landY = pose ? 0 : this.getMapSpawnLandDropYOffsetMs(item.mysteryLandDropAtMs);
      this.ctx.translate(screenX, screenY + landY);
      if (pose?.rotation) this.ctx.rotate(pose.rotation);
      const poseScaleX = pose?.scaleX ?? pose?.scale ?? 1;
      const poseScaleY = pose?.scaleY ?? pose?.scale ?? 1;
      if (poseScaleX !== 1 || poseScaleY !== 1) this.ctx.scale(poseScaleX, poseScaleY);
      if (pose?.alpha != null && pose.alpha !== 1) this.ctx.globalAlpha = pose.alpha;

      if (item.itemType === 'tower') {
        this._drawCurrencyTowerPickupSprites(item, isBeingHitByWater);
        this.ctx.restore();
        return;
      }
      
      const currencySprite = this.getItemSprite(this._currencyPickupSpriteFilename(item));
      
      // Draw currency item graphic if loaded
      if (currencySprite.complete && currencySprite.naturalWidth > 0) {
        // Size the sprite to match temp power-ups (same size as temp power-ups)
        const spriteSize = CONFIG.HEX_RADIUS * 0.8 * 1.5 * 0.85;
        const spriteWidth = spriteSize;
        const spriteHeight = (currencySprite.naturalHeight / currencySprite.naturalWidth) * spriteWidth;

        // Neon green shimmer on all currency / bonus map items (+25% vs prior green size)
        this.drawTreasureShimmerAura(spriteWidth, spriteHeight, item.id || item.itemType, {
          palette: 'green',
          scale: 1.15 * 0.75 * 1.25,
        });

        // Flash opacity if being hit by water (aura stays bright)
        if (isBeingHitByWater) {
          // Create a flashing effect by alternating between full and reduced opacity
          const flashTime = (performance.now() / 1000) * 3.0; // 3 flashes per second
          const flashValue = (Math.sin(flashTime) + 1) / 2; // 0 to 1
          this.ctx.globalAlpha = 0.5 + flashValue * 0.5; // Fade between 0.5 and 1.0
        }
        
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(
          currencySprite,
          -spriteWidth / 2,
          -spriteHeight / 2,
          spriteWidth,
          spriteHeight
        );
        this.ctx.imageSmoothingEnabled = false; // Restore default for other sprites
        this.ctx.imageSmoothingQuality = 'low';
        
        if (isBeingHitByWater) {
          this.ctx.globalAlpha = 1.0;
        }

        if (item.itemType === 'upgrade_plans') {
          const planCount = Math.max(1, Math.floor(Number(item.value) || 1));
          if (planCount > 1) {
            const label = `x${planCount}`;
            const labelY = spriteHeight * 0.46;
            this.ctx.font = '16px "Luckiest Guy", Impact, sans-serif';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.lineWidth = 3;
            this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
            this.ctx.strokeText(label, 0, labelY);
            this.ctx.fillStyle = '#ff67e7';
            this.ctx.fillText(label, 0, labelY);
          }
        }
      }
      
      // HP bar: drawCollectibleMapItemHealthBarsOverlay()

      this.ctx.restore();
    });
  }

  /**
   * Draw large center-screen power-up activation notifications
   * DISABLED: Now using bottom-edge indicators instead
   */
  drawLargePowerUpNotifications() {
    // Disabled - power-ups now show at bottom edge of viewport
    return;
    
    /* Original code disabled:
    const now = Date.now();
    const canvasCenterX = this.canvas.width / 2;
    const canvasCenterY = this.canvas.height / 2;
    
    // Filter and draw active notifications
    if (!this.largePowerUpNotifications || this.largePowerUpNotifications.length === 0) {
      return; // No notifications to draw
    }
    
    const beforeFilter = this.largePowerUpNotifications.length;
    this.largePowerUpNotifications = this.largePowerUpNotifications.filter(notif => {
      const elapsed = now - notif.startTime;
      if (elapsed >= notif.totalDuration) {
        return false; // Remove completed notifications
      }
      
      const progress = elapsed / notif.totalDuration; // 0 to 1
      
      // Elastic ease-out-back function (similar to CSS ease-out-back)
      // Creates a bouncy/elastic effect with overshoot
      const easeOutBack = (t) => {
        const c1 = 1.70158;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      };
      
      // Calculate phase boundaries (entry, hold, exit)
      // Entry: 17.5% of duration
      // Hold: 200ms (16% of 1250ms = 0.16)
      // Exit: remaining time (66.5%)
      const entryPhaseEnd = 0.175;
      const holdPhaseEnd = 0.175 + 0.16; // 0.335 (entry + 200ms hold)
      
      let scale, alpha, yOffset;
      if (progress < entryPhaseEnd) {
        // Entry phase: elastic bounce in (twice as fast - half the time)
        const entryProgress = progress / entryPhaseEnd; // 0 to 1
        const easedProgress = easeOutBack(entryProgress);
        scale = 0.2 + (easedProgress * 0.8); // Scale from 0.2 to 1.0 (with overshoot past 1.0)
        alpha = Math.min(entryProgress * 1.2, 1.0); // Quick fade in
        yOffset = (1 - easedProgress) * 80; // Start 80px below, move to center with bounce
      } else if (progress < holdPhaseEnd) {
        // Hold phase: fully visible, no animation (500ms pause)
        scale = 1.0;
        alpha = 1.0;
        yOffset = 0;
      } else {
        // Exit phase: fade out and move up (reduced movement by half)
        const exitProgress = (progress - holdPhaseEnd) / (1.0 - holdPhaseEnd); // 0 to 1
        scale = 1.0 * (1 - exitProgress * 0.15); // Slight scale down while fading
        alpha = 1.0 - exitProgress; // Fade out
        yOffset = -exitProgress * 75; // Move up 75px (reduced from 150px)
      }
      
      // Clamp values
      scale = Math.max(0, scale);
      alpha = Math.max(0, Math.min(alpha, 1.0));
      
      this.ctx.save();
      this.ctx.globalAlpha = alpha;
      
      const drawY = canvasCenterY + yOffset;
      
      // Draw icon (large, above text)
      const iconSize = 80 * scale;
      const iconY = drawY - 80;
      
      // Draw icon with drop shadow
      this.ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      this.ctx.shadowBlur = 15;
      this.ctx.shadowOffsetX = 0;
      this.ctx.shadowOffsetY = 4;
      
      if (notif.icon && typeof notif.icon === 'string' && notif.icon.endsWith('.png')) {
        const img = this.gameState?.imageCache?.get(notif.icon);
        if (img && img.complete) {
          const w = iconSize;
          const h = (img.naturalHeight / img.naturalWidth) * w;
          this.ctx.imageSmoothingEnabled = true;
          this.ctx.imageSmoothingQuality = 'high';
          this.ctx.drawImage(img, canvasCenterX - w / 2, iconY - h / 2, w, h);
          this.ctx.imageSmoothingEnabled = false;
          this.ctx.imageSmoothingQuality = 'low';
        } else {
          this.ctx.font = `bold ${iconSize}px Exo 2, sans-serif`;
          this.ctx.textAlign = 'center';
          this.ctx.textBaseline = 'middle';
          this.ctx.fillText((notif.name || '?').charAt(0), canvasCenterX, iconY);
        }
      } else {
        this.ctx.font = `bold ${iconSize}px Exo 2, sans-serif`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText((notif.name || '?').charAt(0), canvasCenterX, iconY);
      }
      
      // Reset shadow for text
      this.ctx.shadowBlur = 0;
      this.ctx.shadowOffsetY = 0;
      
      // Draw main text (power-up name + "Active!")
      const mainTextSize = 48 * scale;
      this.ctx.font = `bold ${mainTextSize}px Exo 2, sans-serif`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillStyle = '#FFFFFF';
      
      const mainText = `${notif.name} Power-Up Active!`;
      
      // Draw text with drop shadow
      this.ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      this.ctx.shadowBlur = 10;
      this.ctx.shadowOffsetX = 0;
      this.ctx.shadowOffsetY = 3;
      this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      this.ctx.lineWidth = 4;
      this.ctx.strokeText(mainText, canvasCenterX, drawY);
      this.ctx.fillText(mainText, canvasCenterX, drawY);
      
      // Draw duration text (smaller, below main text)
      const durationTextSize = 32 * scale;
      this.ctx.font = `bold ${durationTextSize}px Exo 2, sans-serif`;
      const durationText = `(${notif.duration} seconds)`;
      
      this.ctx.strokeText(durationText, canvasCenterX, drawY + 50);
      this.ctx.fillText(durationText, canvasCenterX, drawY + 50);
      
      // Reset shadow
      this.ctx.shadowBlur = 0;
      this.ctx.shadowOffsetY = 0;
      
      this.ctx.restore();
      
      return true; // Keep active notifications
    });
    */
  }

  /**
   * Draw the minimap showing the entire map in a small hexagon
   */
  drawMinimap() {
    const minimapCanvas = document.getElementById('minimapCanvas');
    if (!minimapCanvas || !this.gameState?.gridSystem) return;
    
    // Check if sidebar is open (sidebar has 'collapsed' class when closed)
    const sidePanel = document.getElementById('sidePanel');
    const isSidebarOpen = sidePanel && !sidePanel.classList.contains('collapsed');
    const targetOffset = isSidebarOpen ? -305 : 0; // Shift left by 305px when open (35px less than 340px)
    
    // Detect sidebar state change and start animation
    if (this.minimapSidebarLastState !== isSidebarOpen) {
      // Store the current offset as the animation start point
      const animationStartOffset = this.minimapSidebarOffset;
      this.minimapSidebarAnimationStart = Date.now();
      this.minimapSidebarTargetOffset = targetOffset;
      this.minimapSidebarLastState = isSidebarOpen;
      // Store the start offset for interpolation
      this.minimapSidebarAnimationStartOffset = animationStartOffset;
    }
    
    // Animate sidebar offset smoothly
    if (this.minimapSidebarAnimationStart !== null && this.minimapSidebarAnimationStartOffset !== undefined) {
      const elapsed = (Date.now() - this.minimapSidebarAnimationStart) / 1000;
      const progress = Math.min(elapsed / this.minimapSidebarAnimationDuration, 1);
      
      // Ease-in-out function for smooth transition
      const easedProgress = progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      
      // Interpolate from start offset to target offset
      this.minimapSidebarOffset = this.minimapSidebarAnimationStartOffset + 
        (this.minimapSidebarTargetOffset - this.minimapSidebarAnimationStartOffset) * easedProgress;
      
      // If animation complete, snap to final value and clear animation
      if (progress >= 1) {
        this.minimapSidebarOffset = this.minimapSidebarTargetOffset;
        this.minimapSidebarAnimationStart = null;
        this.minimapSidebarAnimationStartOffset = undefined;
      }
    } else if (this.minimapSidebarAnimationStart === null) {
      // No animation in progress, use current target
      this.minimapSidebarOffset = targetOffset;
    }
    
    // Apply offset to minimap container (pill + minimap move together).
    // Only touch the DOM when the offset actually changed — style writes every
    // frame force style recalc even when the value is identical.
    if (this._minimapLastAppliedOffset !== this.minimapSidebarOffset) {
      const minimapContainer = document.getElementById('minimapContainer');
      if (minimapContainer) {
        minimapContainer.style.transform = `translateX(${this.minimapSidebarOffset}px)`;
        this._minimapLastAppliedOffset = this.minimapSidebarOffset;
      }
    }

    const nowMs = performance.now();
    const burningContainerActive = (this.gameState.burningVaultSystem?.getAllItems?.()?.length ?? 0) > 0;
    const sampleSys = this.gameState.hexalonSampleSystem;
    const samplePulseActive = !!sampleSys?.previewActive || (sampleSys?.getAllItems?.()?.length ?? 0) > 0;
    // Throttle the canvas redraw — 5 Hz when static; ~15 Hz while burning containers or samples pulse.
    const minimapPulseActive = burningContainerActive || samplePulseActive;
    const minimapRedrawMs = minimapPulseActive ? 66 : 200;
    if (this._minimapLastDrawAt !== undefined && nowMs - this._minimapLastDrawAt < minimapRedrawMs) {
      return;
    }
    this._minimapLastDrawAt = nowMs;
    
    const minimapCtx = minimapCanvas.getContext('2d');
    const minimapSize = 200;
    if (minimapCanvas.width !== minimapSize || minimapCanvas.height !== minimapSize) {
      minimapCanvas.width = minimapSize;
      minimapCanvas.height = minimapSize;
    }
    
    // Clear minimap with completely transparent background - no wrapper
    minimapCtx.clearRect(0, 0, minimapSize, minimapSize);
    
    // Calculate scale to fit the map
    const mapSize = CONFIG.MAP_SIZE;
    const halfSize = Math.floor(mapSize / 2);

    // Static geometry (bounding box / scale / centering) only depends on map size —
    // cache it instead of rescanning every hex coordinate on each redraw.
    let geom = this._minimapGeomCache;
    if (!geom || geom.mapSize !== mapSize || geom.minimapSize !== minimapSize) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let q = -halfSize; q <= halfSize; q++) {
        for (let r = -halfSize; r <= halfSize; r++) {
          if (isInBounds(q, r)) {
            const { x, y } = axialToPixel(q, r, 1);
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
      }

      const mapWidth = maxX - minX;
      const mapHeight = maxY - minY;

      // Calculate scale to fit tightly within the hexagon
      // Account for hexagon's effective size (hexagon in square uses ~86.6% of square)
      const hexEfficiency = Math.sqrt(3) / 2;
      const effectiveWidth = minimapSize * hexEfficiency;
      const effectiveHeight = minimapSize * hexEfficiency;

      const scaleX = effectiveWidth / mapWidth;
      const scaleY = effectiveHeight / mapHeight;
      const scale = Math.min(scaleX, scaleY) * 0.95; // Slight reduction to ensure no clipping

      // Center the map
      const centerX = minimapSize / 2;
      const centerY = minimapSize / 2;
      geom = {
        mapSize,
        minimapSize,
        scale,
        offsetX: centerX - (minX + maxX) / 2 * scale,
        offsetY: centerY - (minY + maxY) / 2 * scale,
      };
      this._minimapGeomCache = geom;
    }
    const scale = geom.scale;
    const offsetX = geom.offsetX;
    const offsetY = geom.offsetY;
    
    // Get all hexes
    const hexes = this.gameState.gridSystem.getAllHexes();
    const waterTanks = this.gameState.waterTankSystem?.getAllWaterTanks() || [];
    const tempPowerUpItems = this.gameState.tempPowerUpItemSystem?.getAllItems() || [];
    const artifactItems = this.gameState.artifactSystem?.getAllItems() || [];
    const digSites = this.gameState.digSiteSystem?.getAllDigSites() || [];
    
    // Create lookup maps for quick access
    const waterTankMap = new Map();
    waterTanks.forEach(tank => {
      const key = `${tank.q},${tank.r}`;
      waterTankMap.set(key, tank);
    });
    
    const tempPowerUpMap = new Map();
    tempPowerUpItems.forEach(item => {
      const key = `${item.q},${item.r}`;
      tempPowerUpMap.set(key, item);
    });

    const artifactMap = new Map();
    artifactItems.forEach(item => {
      const key = `${item.q},${item.r}`;
      artifactMap.set(key, item);
    });
    
    const digSiteMap = new Map();
    digSites.forEach(site => {
      const key = `${site.q},${site.r}`;
      digSiteMap.set(key, site);
    });

    const sixagonMap = new Map();
    (this.gameState.sixagonSystem?.getAll?.() || []).forEach((item) => {
      if (item?.q == null || item?.r == null) return;
      sixagonMap.set(`${item.q},${item.r}`, item);
    });

    // Path index → high-contrast minimap fill (distinct from softer board tints)
    const pathMinimapColorByHex = new Map();
    const currentPaths = this.gameState.pathSystem?.currentPaths;
    if (currentPaths && this.gameState.pathSystem?.getMinimapPathColor) {
      currentPaths.forEach((path, pathIndex) => {
        const color = this.gameState.pathSystem.getMinimapPathColor(pathIndex);
        path.forEach(({ q, r }) => {
          pathMinimapColorByHex.set(`${q},${r}`, color);
        });
      });
    }
    
    // Helper function to darken a hex color by a percentage
    const darkenColor = (hexColor, percent) => {
      const hex = hexColor.replace('#', '');
      const r = parseInt(hex.substring(0, 2), 16);
      const g = parseInt(hex.substring(2, 4), 16);
      const b = parseInt(hex.substring(4, 6), 16);
      const newR = Math.max(0, Math.floor(r * (1 - percent)));
      const newG = Math.max(0, Math.floor(g * (1 - percent)));
      const newB = Math.max(0, Math.floor(b * (1 - percent)));
      return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
    };
    
    // Darken the background color by 20% for blank hexes
    const darkenedBackground = darkenColor(CONFIG.COLOR_BACKGROUND, 0.2);

    // Palette: CONFIG.MINIMAP (tweak colors there)
    const mm = CONFIG.MINIMAP || {};
    const mmVortexDot = mm.VORTEX_DOT || 'hsl(0, 0%, 0%)';
    const mmTemp = mm.TEMP_POWER_UP || 'hsl(205, 100%, 56%)';
    const mmWater = mm.WATER || 'hsl(220, 100%, 53%)';
    const mmDig = mm.DIG_SITE || 'hsl(30, 100%, 58%)';
    const mmBurningBase = mm.BURNING_CONTAINER || 'hsl(0, 100%, 50%)';
    const mmBurningPulseCps = Number(mm.BURNING_CONTAINER_PULSE_CHANGES_PER_SECOND) || 4;
    const mmGift = mm.GIFT || 'hsl(330, 100%, 64%)';
    const mmDungeon = mm.DUNGEON || 'hsl(275, 100%, 66%)';
    const mmSample = mm.HEXALON_SAMPLE || 'hsl(48, 100%, 55%)';
    const mmSamplePulseCps = Number(mm.HEXALON_SAMPLE_PULSE_CHANGES_PER_SECOND) || 7;
    const mmSixagon = mm.SIXAGON || 'hsl(0, 0%, 100%)';
    const mmSixagonDot = mm.SIXAGON_DOT || 'hsl(195, 100%, 72%)';
    const mmSixagonDotFrac = Number(mm.SIXAGON_DOT_RADIUS_FRACTION) > 0
      ? Number(mm.SIXAGON_DOT_RADIUS_FRACTION)
      : 0.52;
    const mmDotRadius = Number(mm.MARKER_DOT_RADIUS) > 0 ? Number(mm.MARKER_DOT_RADIUS) : 2.25;
    
    // Draw each hex with solid colors, no borders
    // The CSS backdrop-filter on the canvas will blur the main map behind it
    hexes.forEach(hex => {
      // Convert to pixel coordinates with scale
      const { x, y } = axialToPixel(hex.q, hex.r, 1);
      const minimapX = offsetX + x * scale;
      const minimapY = offsetY + y * scale;
      
      // Calculate minimap hex radius - use full scale to remove spacing (hexes will be adjacent)
      const actualMinimapRadius = Math.max(2, scale * 1.0); // Full scale, no spacing
      
      // Determine color based on hex state
      let fillColor = darkenedBackground; // Use darkened background color for empty hexes
      const isVortex = !!hex.hasVortex;
      
      // Burning hexes keep their underlying fill. Vortexes / spawners do not override fill either.
      if (hex.isTown) {
        // Town hex
        fillColor = CONFIG.COLOR_TOWN; // Use same color for all town hexes including center
      } else if (hex.isPath) {
        // Path hex — use high-contrast minimap colors when available
        fillColor = pathMinimapColorByHex.get(`${hex.q},${hex.r}`)
          || hex.pathColor
          || CONFIG.COLOR_PATH;
      }
      
      // Sites / items (vortexes keep underlying hex fill — center-dot markers only)
      const hexKey = `${hex.q},${hex.r}`;
      const isSixagon = sixagonMap.has(hexKey) || !!hex.hasSixagon;
      if (isSixagon && !hex.isTown) {
        fillColor = mmSixagon;
      }
      if (!hex.hasVortex) {
        if (digSiteMap.has(hexKey) || hex.hasDigSite) {
          fillColor = mmDig;
        } else if (hex.hasBurningVault) {
          fillColor = getMinimapWhitePulseColor(mmBurningBase, nowMs, mmBurningPulseCps);
        } else if (hex.hasDungeonEntrance) {
          fillColor = mmDungeon;
        } else if (waterTankMap.has(hexKey) || hex.hasWaterTank) {
          fillColor = mmWater;
        } else if (tempPowerUpMap.has(hexKey) || hex.hasTempPowerUpItem) {
          fillColor = mmTemp;
        } else if (
          artifactMap.has(hexKey) ||
          hex.hasArtifactItem ||
          hex.hasMysteryItem ||
          hex.hasCurrencyItem
        ) {
          fillColor = mmGift;
        } else if (hex.hasHexalonSample || hex.pendingHexalonSample) {
          fillColor = Math.floor((nowMs * mmSamplePulseCps) / 1000) % 2 ? 'hsl(0, 0%, 100%)' : mmSample;
        }
      }
      
      // Draw hex with solid color, no borders
      const vertices = getHexVertices(minimapX, minimapY, actualMinimapRadius);
      minimapCtx.beginPath();
      minimapCtx.moveTo(vertices[0].x, vertices[0].y);
      for (let i = 1; i < vertices.length; i++) {
        minimapCtx.lineTo(vertices[i].x, vertices[i].y);
      }
      minimapCtx.closePath();
      minimapCtx.fillStyle = fillColor;
      minimapCtx.fill();

      // Vortex: black center dot only (hex fill stays path/empty/town underneath)
      if (isVortex) {
        minimapCtx.beginPath();
        minimapCtx.arc(minimapX, minimapY, mmDotRadius, 0, Math.PI * 2);
        minimapCtx.fillStyle = mmVortexDot;
        minimapCtx.fill();
      }

      if (isSixagon) {
        const sixagonDotRadius = Math.max(
          mmDotRadius,
          actualMinimapRadius * mmSixagonDotFrac,
        );
        minimapCtx.save();
        minimapCtx.globalAlpha = 1;
        minimapCtx.beginPath();
        minimapCtx.arc(minimapX, minimapY, sixagonDotRadius, 0, Math.PI * 2);
        minimapCtx.fillStyle = mmSixagonDot;
        minimapCtx.fill();
        minimapCtx.restore();
      }
    });
  }
}


