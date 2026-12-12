// Map progression overlay — beaten / current / next / locked (future) maps; all groups through final survival

import {
  CONFIG,
  getWaveExtinguishPar,
  getWaveGroupName,
  getCampaignEndWaveGroup,
  getBossPatternForWaveGroup,
  getHeroPatternForWaveGroup,
} from '../config.js';
import { aggregateRunStatsForWaveGroup } from '../systems/runStatsSystem.js';
import { createMapStarRatingElement, getGroupStarResult, getWaveStarResultsForGroup } from '../systems/starSystem.js';
import { assetUrl } from './assetUrl.js';
import { areHexalonSamplesUnlocked } from '../systems/hexalonSampleSystem.js';
import {
  closeModalOverlay,
  crossfadeModalOverlays,
  playModalEnterAnimation,
  prefersReducedModalMotion,
} from './modal.js';
import { mountInfoScreenHero, unmountInfoScreenHero } from './infoScreenHero.js';
import {
  MAP_FX_CURRENT_SCALE,
  MAP_FX_ENTER_BASE_MS,
  MAP_FX_ENTER_STAGGER_MS,
  syncMapProgressionFx,
} from './mapProgressionFx.js';

const PERFECT_ICON_SRC = 'assets/images/misc/perfect.png';

/** Keep in sync with mpHeroDuel / mpBossDuel / mpClashFlash (3.6s cycle). */
const GATE_DUEL_PERIOD_MS = 3600;
/** Crossfade dual GO layers (front/back) during mpHeroDuel clash — see style.css. */
const GATE_DUEL_LAYER_FROM_MS = GATE_DUEL_PERIOD_MS * 0.52;
/** End crossfade 450ms before the original 93% mark. */
const GATE_DUEL_LAYER_TO_MS = GATE_DUEL_PERIOD_MS * 0.93 - 450;

/** @type {Record<string, number> | null} */
let gateDuelLayerTimers = null;

function clearGateDuelLayerTimers() {
  if (!gateDuelLayerTimers) return;
  for (const id of Object.values(gateDuelLayerTimers)) clearTimeout(id);
  gateDuelLayerTimers = null;
}

function resetGateDuelFrontLayer() {
  clearGateDuelLayerTimers();
  document.querySelectorAll('.map-progression-duel-clash').forEach((el) => {
    el.classList.remove('map-progression-duel-clash');
  });
}

/**
 * Crossfade the high-z GO emblem out and the low-z copy in (portraits stay between them).
 * @param {HTMLElement} cell
 */
function scheduleGateDuelGoCrossfade(cell) {
  clearGateDuelLayerTimers();
  const clashOn = window.setTimeout(() => {
    cell.classList.add('map-progression-duel-clash');
  }, GATE_DUEL_LAYER_FROM_MS);
  const clashOff = window.setTimeout(() => {
    cell.classList.remove('map-progression-duel-clash');
  }, GATE_DUEL_LAYER_TO_MS);
  gateDuelLayerTimers = { clashOn, clashOff };
}

/**
 * @param {HTMLElement} grid
 */
function wireGateDuelFrontLayer(grid) {
  if (grid.dataset.gateDuelLayerBound === '1') return;
  grid.dataset.gateDuelLayerBound = '1';

  const onDuelIteration = (e) => {
    if (e.animationName !== 'mpHeroDuel') return;
    const hero = e.target;
    if (!(hero instanceof HTMLElement) || !hero.classList.contains('map-progression-hero')) return;
    const cell = hero.closest('.map-progression-cell--gate-target');
    if (cell) scheduleGateDuelGoCrossfade(cell);
  };

  grid.addEventListener('animationstart', onDuelIteration);
  grid.addEventListener('animationiteration', onDuelIteration);
}

/**
 * Compact star glyphs for realm-map tooltips, with the Perfect medal on the left when earned.
 * @param {number} stars
 * @param {boolean} [perfect]
 * @returns {string}
 */
function buildTooltipStarIconsHtml(stars, perfect = false) {
  const n = Math.max(0, Math.min(3, Math.floor(Number(stars) || 0)));
  const glyphs = n > 0 ? '★'.repeat(n) : '—';
  const badge = perfect
    ? `<img class="map-progression-tooltip-perfect-icon" src="${assetUrl(PERFECT_ICON_SRC)}" alt="" />`
    : '';
  return `<span class="map-progression-tooltip-star-icons">${badge}${glyphs}</span>`;
}

const HEXALON_SAMPLE_SRC = 'assets/images/items/hexalon_sample.png';

/**
 * Samples collected in one wave group, from the run log. The live tally covers
 * the group currently being played before those rows are the only record.
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {number} waveGroup
 * @returns {number}
 */
function countHexalonSamplesForGroup(gameState, waveGroup) {
  const g = Math.max(1, Math.floor(Number(waveGroup)) || 1);
  const needed = Math.max(1, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.samplesPerGroup) || CONFIG.WAVES_PER_GROUP || 5));
  const rows = gameState?.runStats?.data?.mapItemCollections;
  let count = 0;
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!row || Number(row.waveGroup) !== g) continue;
      const kind = row.kind || row.itemType || '';
      if (kind === 'hexalon_sample') count += 1;
    }
  }
  const currentGroup = Math.max(
    1,
    Math.floor(Number(gameState?.waveSystem?.currentWaveGroup ?? gameState?.wave?.currentGroup) || 1)
  );
  if (currentGroup === g) {
    const live = Math.max(0, Math.floor(Number(gameState?.wave?.hexalonSamplesThisGroup) || 0));
    count = Math.max(count, live);
  }
  return Math.max(0, Math.min(needed, count));
}

/**
 * Five small sample slots. Filled icons are the ones collected; the rest are silhouettes.
 * @param {number} collected
 * @param {number} needed
 * @returns {string}
 */
function buildHexalonSampleSlotsHtml(collected, needed) {
  const src = assetUrl(HEXALON_SAMPLE_SRC);
  const filled = Math.max(0, Math.min(needed, Math.floor(Number(collected) || 0)));
  const slots = needed;
  let html = `<span class="map-progression-tooltip-samples" title="${filled} / ${slots}">`;
  for (let i = 0; i < slots; i++) {
    const empty = i >= filled ? ' hexalon-sample-silhouette' : '';
    html += `<img class="map-progression-tooltip-sample${empty}" src="${src}" alt="" />`;
  }
  html += '</span>';
  return html;
}

/** Thumbnails for map progression only — see scripts/generate-map-progression-thumbs.sh */
const MAP_PROGRESSION_BG_BASE = 'assets/images/map-progression/backgrounds/';
const MAP_PROGRESSION_HERO_BASE = 'assets/images/map-progression/heroes/';
const MAP_PROGRESSION_BOSS_BASE = 'assets/images/map-progression/bosses/';

/** @typedef {'review' | 'gate'} MapProgressionMode */

/** @type {MapProgressionMode} */
let mapProgressionMode = 'review';
/** @type {(() => void) | null} */
let mapProgressionGateCallback = null;
/** True when the review map opened over an already-paused game (between waves or manual pause). */
let wasGamePausedBeforeMapReview = false;
/** Clears the entrance build class once the last realm has landed. */
let mapEnterTimer = 0;

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMoney(n) {
  const x = Math.round(Number(n) || 0);
  return `$${x.toLocaleString()}`;
}

/** @param {number} waveGroup */
function getMapProgressionCharacterInfo(waveGroup) {
  const heroPattern = getHeroPatternForWaveGroup(waveGroup);
  const bossPattern = getBossPatternForWaveGroup(waveGroup);
  const heroName = heroPattern?.name || 'Hero';
  const bossName = bossPattern?.name || 'Boss';
  const heroPowers = heroPattern?.powers || [];
  const heroPower =
    heroPowers.length > 0
      ? heroPowers
          .map(p => escapeHtml(String(p.name || p.type || 'Power').toUpperCase()))
          .join(', ')
      : '—';
  const abilities = bossPattern?.abilities || [];
  const bossPower =
    abilities.length > 0
      ? abilities
          .map(a => escapeHtml(String(a.name || a.type || 'Ability').toUpperCase()))
          .join(', ')
      : '—';
  return { heroName: escapeHtml(heroName), heroPower, bossName: escapeHtml(bossName), bossPower };
}

/**
 * @param {string} mapName
 * @param {number} waveGroup
 */
function buildMapProgressionTooltipTitleHtml(mapName, waveGroup) {
  const g = Math.max(1, Math.floor(Number(waveGroup)) || 1);
  return `<div class="map-progression-tooltip-title"><span class="map-progression-tooltip-name">${escapeHtml(mapName)}</span><span class="map-progression-tooltip-group-num">Wave group ${g}</span></div>`;
}

/**
 * @param {'beaten'|'current'|'next'|'locked'} state
 */
function buildMapProgressionStatusHtml(state) {
  if (state === 'beaten') {
    return '<p class="map-progression-tooltip-status map-progression-tooltip-status--conquered">CONQUERED</p>';
  }
  if (state === 'current') {
    return '<p class="map-progression-tooltip-status map-progression-tooltip-status--current">CURRENT GROUP</p>';
  }
  return '';
}

/**
 * Per-wave star lines that explain the group rating shown on the realm hex.
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {number} waveGroup
 * @param {{ stars?: number, perfect?: boolean }} groupStars
 */
function buildGroupStarBreakdownHtml(gameState, waveGroup, groupStars) {
  const rows = getWaveStarResultsForGroup(gameState, waveGroup)
    .slice()
    .sort((a, b) => (a.waveInGroup || 0) - (b.waveInGroup || 0));
  if (!rows.length && groupStars.stars <= 0 && !groupStars.perfect) return '';

  const parts = [
    `<div class="map-progression-tooltip-row map-progression-tooltip-row--stars${groupStars.perfect ? ' map-progression-tooltip-row--perfect' : ''}"><span>Group Stars (avg)</span>${buildTooltipStarIconsHtml(groupStars.stars, groupStars.perfect)}</div>`,
  ];
  if (rows.length) {
    const perfects = rows.reduce((n, row) => n + (row.perfect ? 1 : 0), 0);
    parts.push(
      `<div class="map-progression-tooltip-row map-progression-tooltip-row--sub"><span>Perfects</span><span>${perfects} / ${rows.length}</span></div>`,
      '<div class="map-progression-tooltip-star-waves">',
    );
    const wavesPerGroup = CONFIG.WAVES_PER_GROUP || 5;
    const group = Math.max(1, Math.floor(Number(waveGroup)) || 1);
    for (const row of rows) {
      const cls = row.perfect ? ' map-progression-tooltip-row--perfect' : '';
      const waveInGroup = Math.max(1, Math.floor(Number(row.waveInGroup)) || 1);
      const par = getWaveExtinguishPar((group - 1) * wavesPerGroup + waveInGroup);
      const fires = Math.max(0, Math.floor(Number(row.criteria?.firesExtinguished)) || 0);
      const met = fires >= par;
      const countClass = met ? ' map-progression-tooltip-par--met' : '';
      parts.push(
        `<div class="map-progression-tooltip-row map-progression-tooltip-row--wave${cls}"><span>Wave ${waveInGroup} - <span class="map-progression-tooltip-par${countClass}">${fires.toLocaleString()}/${par.toLocaleString()}</span> (par)</span>${buildTooltipStarIconsHtml(row.stars, row.perfect)}</div>`
      );
    }
    parts.push('</div>');
  }
  return parts.join('');
}

/**
 * @param {number} waveGroup
 * @param {string} mapName
 * @param {'beaten'|'current'|'next'|'locked'} state
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
function buildMapProgressionTooltipHtml(waveGroup, mapName, state, gameState) {
  if (state === 'locked') {
    const title = buildMapProgressionTooltipTitleHtml('???', waveGroup);
    return `<div class="map-progression-tooltip map-progression-tooltip--locked">${title}<p class="map-progression-tooltip-muted">You haven't reached this group yet.</p></div>`;
  }

  const title = buildMapProgressionTooltipTitleHtml(mapName, waveGroup);
  if (state === 'next') {
    return `<div class="map-progression-tooltip">${title}<p class="map-progression-tooltip-muted">You haven't reached this group yet.</p></div>`;
  }

  const status = buildMapProgressionStatusHtml(state);
  const { heroName, heroPower, bossName, bossPower } = getMapProgressionCharacterInfo(waveGroup);
  const characterBlock = `
    <div class="map-progression-tooltip-characters">
      <div class="map-progression-tooltip-row"><span>Hero</span><span>${heroName}</span></div>
      <div class="map-progression-tooltip-row map-progression-tooltip-row--power"><span>Hero's power</span><span>${heroPower}</span></div>
      <div class="map-progression-tooltip-row"><span>Boss</span><span>${bossName}</span></div>
      <div class="map-progression-tooltip-row map-progression-tooltip-row--power"><span>Boss's power</span><span>${bossPower}</span></div>
    </div>`;

  const stats = aggregateRunStatsForWaveGroup(gameState?.runStats?.data, waveGroup, gameState);
  const wavesPerGroup = CONFIG.WAVES_PER_GROUP || 5;

  if (!stats.hasData) {
    const foot =
      state === 'beaten'
        ? '<p class="map-progression-tooltip-muted">No activity recorded on this realm yet.</p>'
        : '';
    return `<div class="map-progression-tooltip">${title}${status}${characterBlock}${foot}</div>`;
  }

  const lines = [
    `<div class="map-progression-tooltip-row"><span>Waves cleared</span><span>${stats.wavesCleared} / ${wavesPerGroup}</span></div>`,
    `<div class="map-progression-tooltip-row"><span>Fires extinguished</span><span class="map-progression-tooltip-stat--fires">${stats.firesExtinguished.toLocaleString()}</span></div>`,
    `<div class="map-progression-tooltip-row"><span>Currency earned</span><span style="color:#00FF88">${formatMoney(stats.currencyEarned)}</span></div>`,
    `<div class="map-progression-tooltip-row"><span>Grove damage</span><span class="map-progression-tooltip-stat--damage">${Math.round(stats.groveDamage).toLocaleString()} HP</span></div>`,
    `<div class="map-progression-tooltip-row"><span>Tower damage</span><span class="map-progression-tooltip-stat--damage">${Math.round(stats.towerDamage).toLocaleString()} HP</span></div>`,
    `<div class="map-progression-tooltip-row"><span>Towers lost</span><span>${stats.towersDestroyed}</span></div>`,
    `<div class="map-progression-tooltip-row"><span>Map pickups</span><span>${stats.mapItemsCollected}</span></div>`,
  ];

  const groupStars = getGroupStarResult(gameState, waveGroup);
  const starBlock = buildGroupStarBreakdownHtml(gameState, waveGroup, groupStars);
  if (starBlock) lines.splice(1, 0, starBlock);

  if (areHexalonSamplesUnlocked(gameState)) {
    const samplesNeeded = Math.max(1, Math.floor(Number(CONFIG.HEXALON_SAMPLE?.samplesPerGroup) || wavesPerGroup));
    const samplesCollected = countHexalonSamplesForGroup(gameState, waveGroup);
    const sampleRow = `<div class="map-progression-tooltip-row map-progression-tooltip-row--samples"><span>Samples</span>${buildHexalonSampleSlotsHtml(samplesCollected, samplesNeeded)}</div>`;
    lines.splice(starBlock ? 2 : 1, 0, sampleRow);
  }

  if (stats.currencySpent > 0) {
    lines.push(
      `<div class="map-progression-tooltip-row"><span>Shop spent</span><span>${formatMoney(stats.currencySpent)}</span></div>`
    );
  }

  return `<div class="map-progression-tooltip">${title}${status}${characterBlock}<div class="map-progression-tooltip-stats">${lines.join('')}</div></div>`;
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
function getProgressionSlice(gameState) {
  const ws = gameState?.waveSystem;
  const currentGroup = Math.max(1, Math.floor(Number(ws?.currentWaveGroup ?? gameState?.wave?.currentGroup) || 1));
  const maxGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
  const nextGroup = currentGroup < maxGroup ? currentGroup + 1 : null;

  /** @type {{ group: number, state: 'beaten' | 'current' | 'next' | 'locked' }[]} */
  const maps = [];
  for (let g = 1; g <= maxGroup; g++) {
    let state = 'locked';
    if (g < currentGroup) state = 'beaten';
    else if (g === currentGroup) state = 'current';
    else if (g === nextGroup) state = 'next';
    maps.push({ group: g, state });
  }
  return maps;
}

/** @param {number} waveGroup */
function getMapBackgroundUrl(waveGroup) {
  const g = Math.max(1, Math.floor(Number(waveGroup)) || 1);
  return `${MAP_PROGRESSION_BG_BASE}group${g}.png`;
}

/** @param {number} waveGroup */
function getHeroPortraitUrl(waveGroup) {
  const campaignEnd = getCampaignEndWaveGroup();
  const portraitGroup = Math.min(Math.max(1, waveGroup), campaignEnd);
  return `${MAP_PROGRESSION_HERO_BASE}hero${portraitGroup}.png`;
}

/** @param {number} waveGroup */
function getBossPortraitUrl(waveGroup) {
  const cap = Math.max(1, Math.floor(Number(CONFIG.FINAL_WAVE_GROUP)) || 22);
  const portraitGroup = Math.min(Math.max(1, waveGroup), cap);
  return `${MAP_PROGRESSION_BOSS_BASE}group${portraitGroup}.png`;
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
export function shouldShowMapProgressionGate(gameState) {
  const ws = gameState?.waveSystem;
  const waveInGroup = Math.floor(
    Number(ws?.waveInGroup ?? gameState?.wave?.waveInGroup) || 0
  );
  if (waveInGroup !== 1) return false;
  if (gameState?.tutorialMode) return false;
  if (gameState?.wave?.isScenario) return false;
  if (gameState?.scenarioMode) return false;
  return true;
}

/**
 * @param {HTMLElement} grid
 * @param {{ group: number, state: string }[]} maps
 * @param {MapProgressionMode} mode
 * @param {import('../main.js').GameState | null | undefined} gameState
 */
function buildMapCells(grid, maps, mode, gameState) {
  grid.innerHTML = '';
  grid.style.setProperty('--mp-current-scale', String(MAP_FX_CURRENT_SCALE));
  const fragment = document.createDocumentFragment();

  maps.forEach(({ group, state }, index) => {
    const cell = document.createElement('div');
    cell.className = `map-progression-cell map-progression-cell--${state}`;
    cell.dataset.group = String(group);
    cell.dataset.state = state;
    cell.style.setProperty('--mp-delay', `${MAP_FX_ENTER_BASE_MS + index * MAP_FX_ENTER_STAGGER_MS}ms`);
    cell.style.setProperty('--mp-glint', `${(-Math.random() * 11).toFixed(2)}s`);

    const name = document.createElement('div');
    name.className = 'map-progression-name';
    const plate = document.createElement('span');
    plate.className = 'map-progression-name-plate';
    plate.textContent = state === 'locked' ? '???' : getWaveGroupName(group);
    name.appendChild(plate);
    cell.appendChild(name);

    const hexWrap = document.createElement('div');
    hexWrap.className = 'map-progression-hex-wrap';

    const hexBody = document.createElement('div');
    hexBody.className = 'map-progression-hex-body';

    const hex = document.createElement('div');
    hex.className = 'map-progression-hex';

    const isMystery = state === 'next' || state === 'locked';

    if (isMystery) {
      const mystery = document.createElement('div');
      mystery.className = 'map-progression-mystery';
      mystery.setAttribute('aria-hidden', 'true');
      const mysteryImg = document.createElement('img');
      mysteryImg.className = 'map-progression-mystery-icon';
      mysteryImg.src = assetUrl('assets/images/ui/question-mark.png');
      mysteryImg.alt = '';
      mystery.appendChild(mysteryImg);
      hex.appendChild(mystery);
    } else {
      const bg = document.createElement('img');
      bg.className = 'map-progression-bg';
      bg.alt = '';
      bg.loading = 'lazy';
      bg.decoding = 'async';
      bg.src = getMapBackgroundUrl(group);
      bg.onerror = () => {
        bg.onerror = null;
        bg.src = `${MAP_PROGRESSION_BG_BASE}group1.png`;
      };
      hex.appendChild(bg);
    }

    hexBody.appendChild(hex);
    hexBody.insertAdjacentHTML('beforeend', buildHexFrameSvg(state));
    hexWrap.appendChild(hexBody);

    if (!isMystery) {
      const characters = document.createElement('div');
      characters.className = 'map-progression-characters';

      const hero = document.createElement('img');
      hero.className = 'map-progression-hero';
      hero.alt = '';
      hero.loading = 'lazy';
      hero.decoding = 'async';
      hero.src = getHeroPortraitUrl(group);
      hero.onerror = () => {
        hero.onerror = null;
        hero.src = `${MAP_PROGRESSION_HERO_BASE}hero1.png`;
      };
      characters.appendChild(hero);

      if (state === 'current') {
        const clash = document.createElement('span');
        clash.className = 'map-progression-clash';
        clash.setAttribute('aria-hidden', 'true');
        characters.appendChild(clash);
      }

      const survivalGroup = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
      const boss = document.createElement('img');
      boss.className = 'map-progression-boss';
      if (group === survivalGroup) {
        boss.classList.add('map-progression-boss--layout-spacer');
        boss.setAttribute('aria-hidden', 'true');
      }
      boss.alt = '';
      boss.loading = 'lazy';
      boss.decoding = 'async';
      boss.src = getBossPortraitUrl(group);
      boss.onerror = () => {
        boss.onerror = null;
        boss.src = `${MAP_PROGRESSION_BOSS_BASE}group1.png`;
      };
      characters.appendChild(boss);
      hexWrap.appendChild(characters);
    }

    if (!isMystery) {
      const groupStars = getGroupStarResult(gameState, group);
      if (groupStars.stars > 0 || groupStars.perfect || state === 'beaten' || state === 'current') {
        hexWrap.appendChild(createMapStarRatingElement(groupStars));
      }
    }

    if (mode === 'gate' && state === 'current') {
      cell.classList.add('map-progression-cell--gate-target');
      cell.setAttribute('role', 'button');
      cell.setAttribute('aria-label', `Begin ${getWaveGroupName(group)}`);
      const goBack = document.createElement('span');
      goBack.className = 'map-progression-go map-progression-go--back';
      goBack.innerHTML = buildGateGoEmblemHtml('Back');
      goBack.setAttribute('aria-hidden', 'true');

      const goFront = document.createElement('span');
      goFront.className = 'map-progression-go map-progression-go--front';
      goFront.innerHTML = buildGateGoEmblemHtml('Front');
      goFront.setAttribute('aria-hidden', 'true');

      hexWrap.appendChild(goBack);
      hexWrap.appendChild(goFront);
    }

    cell.appendChild(hexWrap);
    fragment.appendChild(cell);
  });

  grid.appendChild(fragment);
}

/** Flat-top hex points in a 120x104 box, scaled about its center. */
function goHexPoints(scale) {
  return [
    [30, 0],
    [90, 0],
    [120, 52],
    [90, 104],
    [30, 104],
    [0, 52],
  ]
    .map(([x, y]) => `${(60 + (x - 60) * scale).toFixed(2)},${(52 + (y - 52) * scale).toFixed(2)}`)
    .join(' ');
}

/**
 * Gate-mode "begin this realm" emblem (visual only — the cell is clickable).
 * @param {'Front' | 'Back'} layerKey Unique SVG def ids when two layers share a hex.
 */
function buildGateGoEmblemHtml(layerKey) {
  const coreId = `mpGoCore${layerKey}`;
  const sheenId = `mpGoSheen${layerKey}`;
  const clipId = `mpGoClip${layerKey}`;
  return (
    `<svg class="mp-go-emblem" viewBox="-30 -30 180 164" aria-hidden="true" focusable="false">` +
    `<defs>` +
    `<linearGradient id="${coreId}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#fffaf0"/>` +
    `<stop offset="0.85" stop-color="#ffe1a2"/><stop offset="1" stop-color="#ffb851"/>` +
    `</linearGradient>` +
    `<linearGradient id="${sheenId}" x1="0" y1="0" x2="1" y2="0">` +
    `<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.85"/>` +
    `<stop offset="1" stop-color="#fff" stop-opacity="0"/>` +
    `</linearGradient>` +
    `<clipPath id="${clipId}"><polygon points="${goHexPoints(0.74)}"/></clipPath>` +
    `</defs>` +
    `<polygon class="mp-go-pulse" points="${goHexPoints(0.8)}"/>` +
    `<polygon class="mp-go-pulse mp-go-pulse--b" points="${goHexPoints(0.8)}"/>` +
    `<polygon class="mp-go-orbit" points="${goHexPoints(1)}"/>` +
    `<polygon class="mp-go-halo" points="${goHexPoints(0.86)}"/>` +
    `<polygon class="mp-go-core" fill="url(#${coreId})" points="${goHexPoints(0.74)}"/>` +
    `<g clip-path="url(#${clipId})"><rect class="mp-go-sheen" fill="url(#${sheenId})" x="-40" y="-10" width="34" height="124"/></g>` +
    `<polygon class="mp-go-facet" points="${goHexPoints(0.6)}"/>` +
    `<path class="mp-go-chev mp-go-chev--a" d="M44 36 L60 52 L44 68"/>` +
    `<path class="mp-go-chev mp-go-chev--b" d="M60 36 L76 52 L60 68"/>` +
    `</svg>`
  );
}

const FRAME_W = 185;
const FRAME_H = 160;

/** Flat-top hex polygon points in the 185x160 frame box, scaled about its center. */
function frameHexPoints(scale = 1) {
  const cx = FRAME_W / 2;
  const cy = FRAME_H / 2;
  return [
    [0.25, 0],
    [0.75, 0],
    [1, 0.5],
    [0.75, 1],
    [0.25, 1],
    [0, 0.5],
  ]
    .map(([u, v]) => `${(cx + (u * FRAME_W - cx) * scale).toFixed(2)},${(cy + (v * FRAME_H - cy) * scale).toFixed(2)}`)
    .join(' ');
}

const FRAME_RIM_POINTS = frameHexPoints(1);
const FRAME_INNER_POINTS = frameHexPoints(0.9);

/** Tiny hex nodes riding each frame vertex. */
const FRAME_NODE_POINTS = [
  [0.25, 0],
  [0.75, 0],
  [1, 0.5],
  [0.75, 1],
  [0.25, 1],
  [0, 0.5],
].map(([u, v]) => {
  const x = u * FRAME_W;
  const y = v * FRAME_H;
  const r = 5;
  return [0, 1, 2, 3, 4, 5]
    .map((k) => {
      const a = (k * Math.PI) / 3;
      return `${(x + r * Math.cos(a)).toFixed(2)},${(y + r * Math.sin(a)).toFixed(2)}`;
    })
    .join(' ');
});

/**
 * Layered SVG rim for a realm hex: gradient rim, inner facet, vertex nodes and
 * state-specific light traces that run around the perimeter.
 * @param {string} state
 */
function buildHexFrameSvg(state) {
  const traces =
    state === 'current'
      ? `<polygon class="mpf-trace mpf-trace--a" points="${FRAME_RIM_POINTS}" pathLength="100" />` +
        `<polygon class="mpf-trace mpf-trace--b" points="${FRAME_RIM_POINTS}" pathLength="100" />`
      : state === 'beaten' || state === 'next'
        ? `<polygon class="mpf-trace" points="${FRAME_RIM_POINTS}" pathLength="100" />`
        : '';
  const nodes = FRAME_NODE_POINTS.map(
    (pts, k) => `<polygon class="mpf-node" style="--n:${k}" points="${pts}" />`
  ).join('');
  return (
    `<svg class="map-progression-frame" viewBox="0 0 ${FRAME_W} ${FRAME_H}" aria-hidden="true" focusable="false">` +
    `<polygon class="mpf-inner" points="${FRAME_INNER_POINTS}" />` +
    `<polygon class="mpf-rim-glow" points="${FRAME_RIM_POINTS}" />` +
    `<polygon class="mpf-rim" points="${FRAME_RIM_POINTS}" />` +
    traces +
    nodes +
    `</svg>`
  );
}

/**
 * @param {HTMLElement} modal
 */
function applyMapProgressionMode(modal, mode) {
  mapProgressionMode = mode;
  modal.classList.toggle('map-progression-mode-gate', mode === 'gate');
  modal.classList.toggle('map-progression-mode-review', mode === 'review');
}

/**
 * @param {HTMLElement} modal
 */
function scrollGateTargetIntoView(modal) {
  const wrap = modal.querySelector('.map-progression-grid-wrap');
  const target = modal.querySelector('.map-progression-cell--gate-target');
  if (!wrap || !target) return;
  requestAnimationFrame(() => {
    const wrapRect = wrap.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const delta =
      targetRect.top -
      wrapRect.top -
      (wrapRect.height - targetRect.height) / 2;
    wrap.scrollTop += delta;
  });
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {MapProgressionMode} [mode]
 */
export function renderMapProgression(gameState, mode = mapProgressionMode) {
  const modal = document.getElementById('mapProgressionModal');
  const grid = modal?.querySelector('.map-progression-grid');
  if (!grid) return;

  const maps = getProgressionSlice(gameState);
  resetGateDuelFrontLayer();
  buildMapCells(grid, maps, mode, gameState);
  if (mode === 'gate' && !prefersReducedModalMotion()) {
    wireGateDuelFrontLayer(grid);
  }

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  grid.classList.remove('mp-enter');
  clearTimeout(mapEnterTimer);
  if (!reduceMotion) {
    void grid.offsetWidth;
    grid.classList.add('mp-enter');
    const total = MAP_FX_ENTER_BASE_MS + maps.length * MAP_FX_ENTER_STAGGER_MS + 1400;
    mapEnterTimer = setTimeout(() => grid.classList.remove('mp-enter'), total);
  }
  syncMapProgressionFx(grid, { enter: true, playRealmCurrentSfx: mode === 'gate' });

  if (mode === 'gate') {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => scrollGateTargetIntoView(modal));
    });
  }
}

/**
 * @param {HTMLElement} grid
 * @param {() => import('../main.js').GameState | null | undefined} getGameState
 */
function wireMapProgressionCellHover(grid, getGameState) {
  if (!grid || grid.dataset.mapProgressionHoverBound === '1') return;
  grid.dataset.mapProgressionHoverBound = '1';

  let activeCell = null;

  grid.addEventListener('mouseover', (e) => {
    const cell = e.target.closest?.('.map-progression-cell');
    if (!cell || !grid.contains(cell)) return;

    if (cell === activeCell) {
      getGameState()?.inputHandler?.tooltipSystem?.updateMousePosition?.(e.clientX, e.clientY);
      return;
    }

    activeCell = cell;
    const state = cell.dataset.state || 'beaten';
    if (state === 'beaten' || state === 'current') {
      window.AudioManager?.playSFX?.('hover2');
    }
    if (state === 'current') {
      window.AudioManager?.playSFX?.('realm_current');
    }

    const gameState = getGameState();
    const tooltip = gameState?.inputHandler?.tooltipSystem;
    if (tooltip) {
      const group = Math.max(1, Math.floor(Number(cell.dataset.group)) || 1);
      const mapName = state === 'locked' ? '???' : getWaveGroupName(group);
      const html = buildMapProgressionTooltipHtml(group, mapName, state, gameState);
      tooltip.show(html, e.clientX, e.clientY, { allowInTutorial: true });
    }
    grid.querySelectorAll('.map-progression-cell.is-hovered').forEach(el => {
      el.classList.remove('is-hovered');
    });
    cell.classList.add('is-hovered');
  });

  grid.addEventListener('mousemove', (e) => {
    if (!activeCell) return;
    const tooltip = getGameState()?.inputHandler?.tooltipSystem;
    tooltip?.updateMousePosition?.(e.clientX, e.clientY);
  });

  grid.addEventListener('mouseleave', () => {
    activeCell = null;
    grid.querySelectorAll('.map-progression-cell.is-hovered').forEach(el => {
      el.classList.remove('is-hovered');
    });
    getGameState()?.inputHandler?.tooltipSystem?.hide?.();
  });
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {{ mode?: MapProgressionMode, onGateConfirm?: () => void }} [options]
 */
export function openMapProgressionModal(gameState, options = {}) {
  const modal = document.getElementById('mapProgressionModal');
  if (!modal) return;
  const mode = options.mode === 'gate' ? 'gate' : 'review';
  mapProgressionGateCallback = mode === 'gate' ? options.onGateConfirm ?? null : null;
  applyMapProgressionMode(modal, mode);
  renderMapProgression(gameState, mode);
  const gridWrap = modal.querySelector('.map-progression-grid-wrap');
  if (gridWrap && mode === 'review') gridWrap.scrollTop = 0;
  modal.classList.add('active', 'upgrade-token-mask');
  playModalEnterAnimation(modal);
  modal.style.pointerEvents = 'auto';
  modal.setAttribute('aria-hidden', 'false');
  const currentGroup = Math.floor(Number(gameState?.waveSystem?.currentWaveGroup) || 1);
  if (mode === 'gate' && currentGroup <= 1) {
    unmountInfoScreenHero(modal);
  } else {
    mountInfoScreenHero(modal, 'realms');
  }
  if (mode === 'review') {
    wasGamePausedBeforeMapReview = !!(typeof window !== 'undefined' && window.gameLoop?.isPaused);
    if (typeof window !== 'undefined' && window.pauseGameWithAudio) {
      window.pauseGameWithAudio({ loop: 'ambient' });
    }
    if (typeof window !== 'undefined' && window.syncPauseButton) {
      window.syncPauseButton();
    }
  } else if (typeof window !== 'undefined' && window.gameLoop?.isPaused && window.AudioManager?.setPauseLoop) {
    window.AudioManager.setPauseLoop('ambient_loop');
    window.AudioManager.playAmbient();
  }
}

/**
 * Review map stays paused when it opened over a pause. A wave it paused itself resumes on close.
 */
function resumeAfterMapReviewIfNeeded() {
  if (wasGamePausedBeforeMapReview) {
    window.restoreActionPauseLoop?.();
    if (typeof window !== 'undefined' && window.syncPauseButton) {
      window.syncPauseButton();
    }
    wasGamePausedBeforeMapReview = false;
    return;
  }
  if (typeof window !== 'undefined' && window.resumeGameAfterModalClose) {
    window.resumeGameAfterModalClose({ withAudio: false });
  }
  if (typeof window !== 'undefined' && window.syncPauseButton) {
    window.syncPauseButton();
  }
  wasGamePausedBeforeMapReview = false;
}

/**
 * Gate screen before placement on the first wave of each wave group.
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {() => void} onConfirm
 */
export function openMapProgressionGateBeforePlacement(gameState, onConfirm) {
  openMapProgressionModal(gameState, { mode: 'gate', onGateConfirm: onConfirm });
  const group = Math.max(1, Math.floor(Number(gameState?.waveSystem?.currentWaveGroup) || 1));
  if (group === 1) gameState?.hintSystem?.notify?.('firstRealmMap');
}

/**
 * Gate confirm: crossfade into wave placement (avoids a bright map flash between modals).
 * @param {() => void} onPlacementOpen — typically waveSystem.showPlacementPhaseModal
 */
export function closeMapProgressionModalForPlacement(onPlacementOpen) {
  const modal = document.getElementById('mapProgressionModal');
  const placementModal = document.getElementById('waveCompleteModal');
  if (!modal) {
    onPlacementOpen?.();
    return;
  }
  const gs = window.gameState;
  gs?.inputHandler?.tooltipSystem?.hide?.();
  modal.querySelectorAll('.map-progression-cell.is-hovered').forEach(el => {
    el.classList.remove('is-hovered');
  });
  crossfadeModalOverlays(modal, () => onPlacementOpen?.(), {
    toEl: placementModal,
    extraRemoveFrom: ['upgrade-token-mask'],
    onDone: () => {
      modal.setAttribute('aria-hidden', 'true');
      applyMapProgressionMode(modal, 'review');
      mapProgressionGateCallback = null;
    },
  });
}

/**
 * @param {(() => void) | null | undefined} [onDone]
 */
export function closeMapProgressionModal(onDone) {
  const modal = document.getElementById('mapProgressionModal');
  if (!modal) {
    onDone?.();
    return;
  }
  resetGateDuelFrontLayer();
  const closingReview = mapProgressionMode !== 'gate';
  const gs = window.gameState;
  gs?.inputHandler?.tooltipSystem?.hide?.();
  modal.querySelectorAll('.map-progression-cell.is-hovered').forEach(el => {
    el.classList.remove('is-hovered');
  });
  closeModalOverlay(modal, {
    extraRemove: ['upgrade-token-mask'],
    onDone: () => {
      modal.setAttribute('aria-hidden', 'true');
      applyMapProgressionMode(modal, 'review');
      mapProgressionGateCallback = null;
      if (closingReview) {
        resumeAfterMapReviewIfNeeded();
      } else if (typeof window !== 'undefined' && window.gameLoop?.isPaused) {
        window.restoreActionPauseLoop?.();
      }
      onDone?.();
    },
  });
}

/**
 * @returns {boolean}
 */
export function isMapProgressionGateActive() {
  const modal = document.getElementById('mapProgressionModal');
  return Boolean(modal?.classList.contains('active') && modal.classList.contains('map-progression-mode-gate'));
}

/**
 * @param {import('../main.js').GameState | null | undefined} gameState
 * @param {(el: HTMLElement, text: string, options?: object) => void} [bindTooltip]
 */
export function wireMapProgressionModal(gameState, bindTooltip) {
  const modal = document.getElementById('mapProgressionModal');
  const closeBtn = document.getElementById('closeMapProgressionBtn');
  const minimapWrapper = document.querySelector('.minimap-wrapper');
  const minimapContainer = document.getElementById('minimapContainer');
  const grid = modal?.querySelector('.map-progression-grid');

  wireMapProgressionCellHover(grid, () => gameState || window.gameState);

  const clearGateTargetPress = () => {
    grid?.querySelectorAll('.map-progression-cell--pressing').forEach((cell) => {
      cell.classList.remove('map-progression-cell--pressing');
    });
  };

  if (grid && grid.dataset.mapProgressionPressBound !== '1') {
    grid.dataset.mapProgressionPressBound = '1';
    grid.addEventListener('mousedown', (e) => {
      if (mapProgressionMode !== 'gate') return;
      if (e.button !== 0) return;
      const cell = e.target.closest?.('.map-progression-cell--gate-target');
      if (!cell || !grid.contains(cell)) return;
      clearGateTargetPress();
      cell.classList.add('map-progression-cell--pressing');
    });
    window.addEventListener('mouseup', clearGateTargetPress);
    grid.addEventListener('mouseleave', clearGateTargetPress);
  }

  if (grid && grid.dataset.mapProgressionClickBound !== '1') {
    grid.dataset.mapProgressionClickBound = '1';
    grid.addEventListener('click', (e) => {
      if (mapProgressionMode !== 'gate') return;
      const cell = e.target.closest?.('.map-progression-cell--gate-target');
      if (!cell || !grid.contains(cell)) return;
      e.stopPropagation();
      clearGateTargetPress();
      const cb = mapProgressionGateCallback;
      closeMapProgressionModalForPlacement(() => cb?.());
    });
  }

  const tooltipText = 'Click to view your realm progression';
  const clickTarget = minimapContainer || minimapWrapper;

  if (clickTarget) {
    if (bindTooltip) {
      bindTooltip(clickTarget, tooltipText);
    } else {
      clickTarget.setAttribute('data-tooltip', tooltipText);
    }
    const notScaleEl = clickTarget.querySelector('.water-power-legend__not-scale');
    if (notScaleEl && notScaleEl.dataset.notScaleTipBound !== '1') {
      notScaleEl.dataset.notScaleTipBound = '1';
      const notScaleHtml = '<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">Not to scale</div>';
      const progressionHtml = `<div style="color: #FFFFFF; font-size: 13px; line-height: 1.5;">${tooltipText}</div>`;
      const tooltipSystem = () => (gameState || window.gameState)?.inputHandler?.tooltipSystem;
      notScaleEl.addEventListener('mouseenter', (e) => {
        tooltipSystem()?.show(notScaleHtml, e.clientX, e.clientY);
      });
      notScaleEl.addEventListener('mousemove', (e) => {
        const ts = tooltipSystem();
        if (ts?.currentContent) ts.updateMousePosition(e.clientX, e.clientY);
      });
      notScaleEl.addEventListener('mouseleave', (e) => {
        const ts = tooltipSystem();
        const next = e.relatedTarget;
        if (next && clickTarget.contains(next) && next !== notScaleEl && !notScaleEl.contains(next)) {
          ts?.show(progressionHtml, e.clientX, e.clientY);
          return;
        }
        ts?.hide();
      });
    }

    clickTarget.addEventListener('click', (e) => {
      if (e.target.closest?.('#minimapZoomInBtn, #minimapZoomOutBtn, #waterPowerToggleBtn, .water-power-legend__not-scale')) return;
      e.stopPropagation();
      const gs = gameState || window.gameState;
      if (!gs || gs.scenarioMode) return;
      if (isMapProgressionGateActive()) return;
      openMapProgressionModal(gs, { mode: 'review' });
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeMapProgressionModal());
  }

}
