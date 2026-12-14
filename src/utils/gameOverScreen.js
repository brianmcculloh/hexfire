// Game over / wave group 30 final stand body: realm banner with the run's journey,
// final score plaque, run highlight cards, and the meta unlock reveal.

import { getCampaignEndWaveGroup, getWaveGroupName } from '../config.js';
import { evaluateGroupStars } from '../systems/starSystem.js';
import { assetUrl } from './assetUrl.js';
import { getMetaUnlockIconHtml } from './metaProgression.js';
import { buildRunHighlightsHtml } from './runHighlights.js';

const REALM_ART_BASE = 'assets/images/map-progression/backgrounds/';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toCount(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

/** One hex per realm: rated by the group's stars, the fatal one marked, the rest still ahead. */
function buildJourneyHtml(currentGroup, starRows, isFinalStand) {
  const campaignEnd = getCampaignEndWaveGroup();
  const total = Math.max(campaignEnd, currentGroup);
  const byGroup = new Map();
  for (const row of starRows) {
    if (!byGroup.has(row.waveGroup)) byGroup.set(row.waveGroup, []);
    byGroup.get(row.waveGroup).push(row);
  }
  const pips = [];
  for (let g = 1; g <= total; g++) {
    let state = 'ahead';
    let rating = '';
    if (g < currentGroup) {
      const { stars, perfect } = evaluateGroupStars(byGroup.get(g) || []);
      state = perfect ? 'perfect' : `s${Math.max(1, stars)}`;
      rating = perfect ? ' · Perfect' : ` · ${'★'.repeat(Math.max(1, stars))}`;
    } else if (g === currentGroup) {
      state = isFinalStand ? 'stand' : 'fell';
      rating = isFinalStand ? ' · Final stand' : ' · Fell here';
    }
    const beyond = g > campaignEnd ? ' go-pip--beyond' : '';
    const title = `${g}. ${getWaveGroupName(g)}${rating}`;
    pips.push(`<span class="go-pip go-pip--${state}${beyond}" title="${escapeHtml(title)}"></span>`);
  }
  return `
    <div class="go-journey" style="--go-pips:${total}">
      <div class="go-journey-track">${pips.join('')}</div>
    </div>`;
}

function buildUnlocksHtml(unlocks, completedWaveGroups) {
  const n = unlocks.length;
  const cards = unlocks.map((def, i) => `
    <article class="go-unlock-card hud-card hud-card--gold hud-card--feature" style="--go-i:${i}">
      <span class="hud-card-chip">NEW</span>
      <div class="go-unlock-art">
        <span class="go-unlock-rays"></span>
        <span class="go-unlock-glow"></span>
        <div class="go-unlock-icon">${getMetaUnlockIconHtml(def)}</div>
      </div>
      <div class="go-unlock-name">${escapeHtml(def.name)}</div>
      <p class="go-unlock-desc">${escapeHtml(def.description || '')}</p>
    </article>`).join('');
  return `
    <section class="go-unlocks${n > 1 ? ' go-unlocks--multi' : ''}">
      <div class="go-unlocks-head">
        <span class="go-eyebrow">Wave group ${completedWaveGroups} conquered</span>
        <h3 class="go-unlocks-title">${n === 1 ? 'New item unlocked!' : 'New items unlocked!'}</h3>
        <p class="go-unlocks-copy">${n === 1 ? 'It joins' : 'They join'} your next new run. Saved runs stay as they are.</p>
      </div>
      <div class="go-unlocks-list">${cards}</div>
    </section>`;
}

/**
 * @param {{
 *   currentGroup: number,
 *   waveSlotLabel: string,
 *   overallWave: number,
 *   isFinalStand: boolean,
 *   survivalSeconds: number|null,
 *   formatClock: (seconds: number) => string,
 *   finalScore: number,
 *   highlights: ReturnType<import('./runHighlights.js').collectRunHighlights>,
 *   record: Parameters<typeof buildRunHighlightsHtml>[1],
 *   starRows: Array<{ waveGroup: number, stars: number, perfect: boolean }>,
 *   unlocks: Array<object>,
 *   completedWaveGroups: number,
 * }} run
 * @returns {string}
 */
export function buildGameOverScreenHtml(run) {
  const group = Math.max(1, toCount(run.currentGroup));
  const campaignEnd = getCampaignEndWaveGroup();
  const artGroup = Math.min(group, campaignEnd);
  const realmName = getWaveGroupName(group);
  const newBests = run.highlights?.newBests || new Set();
  const unlocks = Array.isArray(run.unlocks) ? run.unlocks : [];
  const hasUnlocks = unlocks.length > 0;
  const realmCount = group > campaignEnd
    ? `Beyond the ${campaignEnd} realms`
    : `Realm ${group} of ${campaignEnd}`;

  const chips = [
    run.isFinalStand
      ? `<span class="go-chip go-chip--ember">Final stand</span>`
      : `<span class="go-chip go-chip--ember">Fell on wave ${escapeHtml(run.waveSlotLabel)}</span>`,
    `<span class="go-chip">Overall wave ${toCount(run.overallWave).toLocaleString()}</span>`,
  ];
  if (run.survivalSeconds != null) {
    chips.push(`<span class="go-chip go-chip--clock">Survived ${escapeHtml(run.formatClock(run.survivalSeconds))}</span>`);
  }
  if (newBests.has('finalWave')) {
    chips.push('<span class="go-chip go-chip--best">Farthest yet!</span>');
  }

  const score = toCount(run.finalScore);
  const scoreBest = newBests.has('finalScore');
  const previousBest = toCount(run.highlights?.previousBests?.finalScore);
  let scoreAside = '';
  if (scoreBest) {
    scoreAside = '<span class="go-score-best">New best!</span>';
  } else if (previousBest > 0) {
    scoreAside = `<span class="go-score-pb"><span class="go-score-label">Personal best</span><b>${previousBest.toLocaleString()}</b></span>`;
  }

  return `
    <div class="go-screen game-over-columns${hasUnlocks ? ' game-over-columns--has-unlocks' : ''}">
      <div class="game-over-column game-over-column-stats">
        <section class="go-realm" style="--go-realm-art:url('${assetUrl(`${REALM_ART_BASE}group${artGroup}.png`)}')">
          <div class="go-realm-body">
            <span class="go-eyebrow">Realm reached <b>${escapeHtml(realmCount)}</b></span>
            <div class="go-realm-name">${escapeHtml(realmName)}</div>
            <div class="go-realm-chips">${chips.join('')}</div>
          </div>
          ${buildJourneyHtml(group, run.starRows || [], run.isFinalStand)}
        </section>

        <section class="go-score hud-card hud-card--gold hud-card--feature${scoreBest ? ' go-score--best' : ''}">
          <div class="go-score-medal hud-medal"><img src="${assetUrl('assets/images/misc/score.png')}" alt="" /></div>
          <div class="go-score-body">
            <span class="go-score-label">Final score</span>
            <span class="go-score-value"><span class="run-highlight-count" data-count="${score}">${score.toLocaleString()}</span></span>
            <p class="leaderboard-submit-status" hidden></p>
          </div>
          ${scoreAside}
        </section>

        ${buildRunHighlightsHtml(run.highlights, run.record)}

        <div class="modal-choices game-over-stats-actions">
          <div class="game-over-stats-actions-row">
            <button class="choice-btn cta-button cta-blue" id="gameOverViewMapBtn">VIEW MAP</button>
            <button class="choice-btn cta-button cta-blue" id="gameOverRunHistoryBtn">RUN HISTORY</button>
          </div>
          <button class="choice-btn cta-button game-over-main-menu-btn" id="gameOverMainMenuBtn">MAIN MENU</button>
        </div>
      </div>
      ${hasUnlocks ? `<div class="game-over-column game-over-column-unlock">${buildUnlocksHtml(unlocks, toCount(run.completedWaveGroups))}</div>` : ''}
    </div>`;
}
