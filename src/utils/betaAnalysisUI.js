// Debug-only dashboard for centrally stored beta runs.

import { CONFIG } from '../config.js';
import {
  BETA_EASY_GROUP_PERFECT,
  BETA_EASY_WAVE_PERFECT,
  BETA_MIN_SAMPLE,
  BETA_NEW_PLAYER_META,
  BETA_WALL_DEATH_RATE,
  BETA_WAVE_DEATH_SPIKE,
  buildBalanceReport,
  buildCompareReport,
  compareVersions,
  difficultyLabel,
} from './betaAnalysis.js';
import {
  deleteBetaRun,
  deleteDebugBetaRuns,
  fetchBetaRun,
  fetchBetaRuns,
} from './betaTelemetry.js';
import { closeModalOverlay, openModalOverlay, showConfirmModal } from './modal.js';
import { showActionToast } from './notifications.js';

const state = {
  runs: [],
  total: 0,
  truncated: false,
  loaded: false,
  loading: false,
  error: '',
  tab: 'balance',
  versions: new Set(),
  versionTouched: false,
  difficulties: new Set(),
  modes: new Set(['campaign']),
  outcomes: new Set(),
  includeDebug: false,
  firstAttemptOnly: false,
  heatmapVersion: '',
  sortKey: 'endedAt',
  sortDir: 'desc',
  selectedRunId: '',
  detail: null,
  detailLoading: false,
  detailError: '',
  actionError: '',
};

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatWhen(ts) {
  const n = Number(ts);
  if (!n) return '—';
  try {
    return new Date(n).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatDuration(ms) {
  const n = Math.max(0, Math.round(Number(ms) || 0));
  if (!n) return '—';
  const minutes = Math.floor(n / 60000);
  const hours = Math.floor(minutes / 60);
  if (hours) return `${hours}h ${minutes % 60}m`;
  const seconds = Math.floor((n % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
}

function formatPct(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return `${Math.round(ratio * 100)}%`;
}

function outcomeText(run) {
  if (run.outcome === 'game_over') return `Died ${run.finalWaveGroup}-${run.finalWaveInGroup}`;
  if (run.outcome === 'victory') return `Won ${run.finalWaveGroup}-${run.finalWaveInGroup}`;
  if (run.outcome === 'abandon') return `Quit ${run.finalWaveGroup}-${run.finalWaveInGroup}`;
  return run.outcome || '—';
}

function placeText(run, ctx = {}) {
  const parts = [
    run?.geoCity || ctx.city || '',
    run?.geoRegion || ctx.region || '',
    run?.geoCountry || ctx.country || '',
  ].map((part) => String(part || '').trim()).filter(Boolean);
  return parts.filter((part, index) => parts.indexOf(part) === index).join(', ');
}

function deviceLine(run, ctx = {}) {
  return [run?.clientBrowser || ctx.browser || '', run?.clientOs || ctx.os || '']
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' · ');
}

function clientView(run) {
  const ctx = run?.payload?.context || {};
  const screen = [ctx.screen, ctx.viewport ? `window ${ctx.viewport}` : ''].filter(Boolean).join(' · ');
  return {
    ip: run?.clientIp || ctx.ip || '',
    place: placeText(run, ctx),
    timezone: ctx.timezone || '',
    browser: run?.clientBrowser || ctx.browser || '',
    os: run?.clientOs || ctx.os || '',
    device: run?.clientDevice || ctx.device || '',
    screen,
    language: ctx.language || '',
    userAgent: ctx.userAgent || '',
  };
}

function fact(label, value) {
  const shown = value
    ? `<span class="beta-fact-value">${escapeHtml(value)}</span>`
    : '<span class="beta-fact-value beta-fact-value--empty">Not recorded</span>';
  return `<div class="beta-fact"><span class="beta-fact-label">${escapeHtml(label)}</span>${shown}</div>`;
}

function wavesPerGroup() {
  return Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);
}

function knownVersions(runs) {
  const set = new Set();
  for (const run of runs) {
    if (run?.gameVersion) set.add(run.gameVersion);
  }
  return [...set].sort(compareVersions);
}

function filteredRuns() {
  return state.runs.filter((run) => {
    if (!state.includeDebug && run.debugModeUsed) return false;
    if (state.firstAttemptOnly && run.loadedAfterDeath) return false;
    if (state.versions.size && !state.versions.has(run.gameVersion)) return false;
    if (state.difficulties.size && !state.difficulties.has(run.difficulty)) return false;
    if (state.modes.size && !state.modes.has(run.mode)) return false;
    if (state.outcomes.size && !state.outcomes.has(run.outcome)) return false;
    return true;
  });
}

function chip(label, pressed, attrs) {
  return `<button type="button" class="beta-chip${pressed ? ' is-on' : ''}" ${attrs}>${escapeHtml(label)}</button>`;
}

function renderFilters() {
  const el = document.getElementById('betaAnalysisFilters');
  if (!el) return;
  const versions = knownVersions(state.runs.filter((run) => state.includeDebug || !run.debugModeUsed));
  const latest = versions[versions.length - 1] || '';
  const versionChips = versions.map((version) =>
    chip(version, state.versions.has(version), `data-beta-version="${escapeHtml(version)}"`),
  ).join('');
  const difficulties = ['easy', 'medium', 'hard', 'expert', 'hellfire'];
  const diffChips = difficulties.map((id) =>
    chip(difficultyLabel(id), state.difficulties.has(id), `data-beta-difficulty="${id}"`),
  ).join('');
  const modes = [
    ['campaign', 'Campaign'],
    ['daily', 'Daily'],
    ['scenario', 'Scenario'],
  ];
  const modeChips = modes.map(([id, label]) =>
    chip(label, state.modes.has(id), `data-beta-mode="${id}"`),
  ).join('');
  const outcomes = [
    ['game_over', 'Died'],
    ['victory', 'Won'],
    ['abandon', 'Quit'],
  ];
  const outcomeChips = outcomes.map(([id, label]) =>
    chip(label, state.outcomes.has(id), `data-beta-outcome="${id}"`),
  ).join('');

  el.innerHTML = `
    <div class="beta-filter-row">
      <span class="beta-filter-label">Version</span>
      ${chip('Latest', latest && state.versions.size === 1 && state.versions.has(latest), 'data-beta-version-latest="1"')}
      ${chip('All', versions.length > 0 && versions.every((v) => state.versions.has(v)), 'data-beta-version-all="1"')}
      ${versionChips || '<span class="beta-muted">No versions yet</span>'}
    </div>
    <div class="beta-filter-row">
      <span class="beta-filter-label">Difficulty</span>
      ${chip('All', state.difficulties.size === 0, 'data-beta-difficulty-all="1"')}
      ${diffChips}
    </div>
    <div class="beta-filter-row">
      <span class="beta-filter-label">Mode</span>
      ${modeChips}
      <span class="beta-filter-label beta-filter-label--gap">End</span>
      ${chip('All', state.outcomes.size === 0, 'data-beta-outcome-all="1"')}
      ${outcomeChips}
    </div>
    <div class="beta-filter-row">
      <label class="beta-check"><input type="checkbox" data-beta-debug="1"${state.includeDebug ? ' checked' : ''}> Include debug</label>
      <label class="beta-check"><input type="checkbox" data-beta-first="1"${state.firstAttemptOnly ? ' checked' : ''}> First attempts only</label>
    </div>
  `;
}

function renderStatus(shown) {
  const el = document.getElementById('betaAnalysisStatus');
  if (!el) return;
  if (state.loading) {
    el.textContent = 'Loading runs…';
    return;
  }
  if (state.error) {
    el.textContent = state.error;
    return;
  }
  if (!state.loaded) {
    el.textContent = '';
    return;
  }
  const versionLabel = state.versions.size
    ? [...state.versions].sort(compareVersions).join(', ')
    : 'all versions';
  const bits = [
    `${state.total} stored`,
    `${shown} shown`,
    versionLabel,
    state.includeDebug ? 'debug included' : 'debug hidden',
  ];
  if (state.truncated) bits.push(`list capped at ${state.runs.length}`);
  el.textContent = bits.join(' · ');
}

function kpi(label, value, sub) {
  return `<div class="beta-kpi"><div class="beta-kpi-label">${escapeHtml(label)}</div><div class="beta-kpi-value">${value}</div>${sub ? `<div class="beta-kpi-sub">${sub}</div>` : ''}</div>`;
}

function calloutHtml(notes) {
  if (!notes?.length) return '';
  return `<div class="beta-callouts">${notes.map((note) =>
    `<div class="beta-callout beta-callout--${escapeHtml(note.level)}">${escapeHtml(note.text)}</div>`,
  ).join('')}</div>`;
}

function heatColor(deathPct, perfectPct) {
  if (deathPct != null && deathPct >= 0.08) {
    const t = Math.max(0, Math.min(1, deathPct / 0.5));
    const r = Math.round(120 + 120 * t);
    const g = Math.round(72 - 40 * t);
    return `background:rgba(${r},${g},64,0.92)`;
  }
  if (perfectPct != null && perfectPct >= 0.35) {
    const t = Math.max(0, Math.min(1, (perfectPct - 0.35) / 0.5));
    const g = Math.round(110 + 80 * t);
    return `background:rgba(48,${g},120,0.9)`;
  }
  return 'background:rgba(255,255,255,0.06)';
}

function heatmapHtml(report) {
  const byGroup = new Map();
  for (const cell of report.waves) {
    if (!byGroup.has(cell.group)) byGroup.set(cell.group, []);
    byGroup.get(cell.group).push(cell);
  }
  const rows = [...byGroup.entries()].sort((a, b) => a[0] - b[0]);
  if (!rows.length) return '<p class="beta-muted">No wave data in this slice.</p>';
  const head = Array.from({ length: wavesPerGroup() }, (_, i) => `<th>${i + 1}</th>`).join('');
  const body = rows.map(([group, cells]) => {
    const tds = cells.map((cell) => {
      const thin = cell.reached < 5;
      const title = [
        `Wave ${cell.group}-${cell.wave}`,
        `${cell.died} died / ${cell.reached} reached`,
        cell.deathPct == null ? '' : `${Math.round(cell.deathPct * 100)}% death rate`,
        `${cell.perfect} perfect / ${cell.rated} rated clears`,
        cell.medianGrove == null ? '' : `median grove damage ${Math.round(cell.medianGrove)}`,
      ].filter(Boolean).join('. ');
      const death = cell.reached ? `${cell.died}` : '—';
      const rate = cell.deathPct == null ? '' : formatPct(cell.deathPct);
      const perfect = cell.perfectPct == null ? '' : `P ${formatPct(cell.perfectPct)}`;
      return `<td class="beta-heat${thin ? ' is-thin' : ''}" style="${heatColor(cell.deathPct, cell.perfectPct)}" title="${escapeHtml(title)}"><span class="beta-heat-died">${death}</span><span class="beta-heat-rate">${rate}</span><span class="beta-heat-perfect">${perfect}</span></td>`;
    }).join('');
    return `<tr><th>G${group}</th>${tds}</tr>`;
  }).join('');
  return `
    <div class="beta-heat-wrap">
      <table class="beta-heat-table">
        <thead><tr><th></th>${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>
    <p class="beta-muted">Each cell is one wave. The big number is deaths. Red means people died there. Green means a high Perfect rate among clears. Faded cells have fewer than 5 runs.</p>
  `;
}

function groupTableHtml(report) {
  if (!report.groups.length) return '';
  const rows = report.groups.map((group) => {
    const flag = groupFlag(group);
    return `<tr>
      <td>${group.group}</td>
      <td>${group.reached}</td>
      <td>${group.died}</td>
      <td>${formatPct(group.deathPct)}</td>
      <td>${group.cleared}</td>
      <td>${formatPct(group.perfectPct)}</td>
      <td>${group.medianGrove == null ? '—' : Math.round(group.medianGrove).toLocaleString()}</td>
      <td>${group.avgTowersLost == null ? '—' : group.avgTowersLost.toFixed(1)}</td>
      <td>${flag}</td>
    </tr>`;
  }).join('');
  return `
    <table class="beta-table">
      <thead><tr>
        <th>Group</th><th>Reached</th><th>Died</th><th>Death</th><th>Cleared</th><th>All perfect</th><th>Grove dmg</th><th>Towers lost</th><th></th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function groupFlag(group) {
  if (group.reached < BETA_MIN_SAMPLE) return '<span class="beta-flag">thin</span>';
  if (group.deathPct != null && group.deathPct >= BETA_WALL_DEATH_RATE) return '<span class="beta-flag beta-flag--wall">wall</span>';
  if (group.cleared >= BETA_MIN_SAMPLE && group.perfectPct != null && group.perfectPct >= BETA_EASY_GROUP_PERFECT) {
    return '<span class="beta-flag beta-flag--easy">easy</span>';
  }
  return '';
}

function reportCards(report) {
  return `
    <div class="beta-kpi-grid">
      ${kpi('Runs', String(report.n), `${report.uniquePlayers} player${report.uniquePlayers === 1 ? '' : 's'}`)}
      ${kpi('Median furthest', report.medianFurthestLabel, `cleared ${report.medianWavesCleared == null ? '—' : Math.round(report.medianWavesCleared)} waves`)}
      ${kpi('Died', formatPct(report.deathPct), `${report.deaths} runs`)}
      ${kpi('Beat campaign', formatPct(report.victoryPct), `${report.victories} runs`)}
      ${kpi('Quit', formatPct(report.abandonPct), `${report.abandons} runs`)}
      ${kpi('Median stars', report.medianStars == null ? '—' : String(Math.round(report.medianStars)))}
      ${kpi('Median time', formatDuration(report.medianDurationMs))}
      ${kpi('Median score', report.medianScore == null ? '—' : Math.round(report.medianScore).toLocaleString())}
    </div>
    <p class="beta-muted">Newer players (cleared under group ${BETA_NEW_PLAYER_META} before this run) median ${escapeHtml(report.experience.newMedian)} across ${report.experience.newN} runs. Experienced players median ${escapeHtml(report.experience.vetMedian)} across ${report.experience.vetN} runs.</p>
  `;
}

function playerRoster(runs) {
  const map = new Map();
  for (const run of runs) {
    const id = run.playerId || run.playerName || 'unknown';
    let row = map.get(id);
    if (!row) {
      row = {
        id,
        name: run.playerName || 'Player',
        count: 0,
        died: 0,
        furthest: '—',
        furthestSlot: -1,
        place: '',
        device: '',
        endedAt: 0,
      };
      map.set(id, row);
    }
    row.count += 1;
    if (run.outcome === 'game_over') row.died += 1;
    if (run.playerName) row.name = run.playerName;
    const slot = (Number(run.finalWaveGroup) || 0) * 100 + (Number(run.finalWaveInGroup) || 0);
    if (slot >= row.furthestSlot) {
      row.furthestSlot = slot;
      row.furthest = `${run.finalWaveGroup}-${run.finalWaveInGroup}`;
    }
    if ((Number(run.endedAt) || 0) >= row.endedAt) {
      row.endedAt = Number(run.endedAt) || 0;
      const place = placeText(run);
      const device = deviceLine(run);
      if (place) row.place = place;
      if (device) row.device = device;
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function playersHtml(runs) {
  const rows = playerRoster(runs);
  if (!rows.length) return '';
  const shown = rows.slice(0, 24);
  const body = shown.map((row) => `<tr>
    <td class="beta-cell-left"><strong>${escapeHtml(row.name)}</strong></td>
    <td>${row.count}</td>
    <td>${row.died}</td>
    <td>${escapeHtml(row.furthest)}</td>
    <td class="beta-cell-left">${escapeHtml(row.place || '—')}</td>
    <td class="beta-cell-left">${escapeHtml(row.device || '—')}</td>
  </tr>`).join('');
  const more = rows.length > shown.length
    ? `<p class="beta-muted">${rows.length - shown.length} more players are in this slice.</p>`
    : '';
  return `
    <h3 class="beta-section">Players</h3>
    <div class="beta-run-table-wrap">
      <table class="beta-table beta-roster">
        <thead><tr>
          <th class="beta-cell-left">Player</th><th>Runs</th><th>Died</th><th>Furthest</th>
          <th class="beta-cell-left">Location</th><th class="beta-cell-left">Device</th>
        </tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>
    ${more}
  `;
}

function hardestGroup(report) {
  const rows = report.groups.filter((group) => group.reached >= 5 && group.deathPct != null);
  rows.sort((a, b) => b.deathPct - a.deathPct);
  return rows[0] || null;
}

function easiestGroup(report) {
  const rows = report.groups.filter((group) => group.cleared >= 5 && group.perfectPct != null);
  rows.sort((a, b) => b.perfectPct - a.perfectPct);
  return rows[0] || null;
}

function compareHtml(runs, versions) {
  const columns = buildCompareReport(runs, versions, { wavesPerGroup: wavesPerGroup() });
  const head = columns.map((col) => `<th>${escapeHtml(col.version)}</th>`).join('');
  const row = (label, pick) => `<tr><th>${escapeHtml(label)}</th>${columns.map((col) => `<td>${pick(col.report)}</td>`).join('')}</tr>`;
  const maxGroup = Math.max(1, ...columns.flatMap((col) => col.report.groups.map((group) => group.group)));
  const groupRows = [];
  for (let g = 1; g <= maxGroup; g++) {
    const cells = columns.map((col) => {
      const group = col.report.groups.find((item) => item.group === g);
      if (!group || !group.reached) return '<td class="beta-muted">—</td>';
      return `<td>reach ${group.reached}<br>die ${formatPct(group.deathPct)}<br>perfect ${formatPct(group.perfectPct)}</td>`;
    }).join('');
    groupRows.push(`<tr><th>G${g}</th>${cells}</tr>`);
  }
  return `
    <h3 class="beta-section">Version comparison</h3>
    <p class="beta-muted">Same filters on every column. A good patch moves the median further without pushing Perfect rates toward 100%.</p>
    <table class="beta-table beta-table--compare">
      <thead><tr><th></th>${head}</tr></thead>
      <tbody>
        ${row('Runs', (report) => String(report.n))}
        ${row('Players', (report) => String(report.uniquePlayers))}
        ${row('Median furthest', (report) => escapeHtml(report.medianFurthestLabel))}
        ${row('Died', (report) => formatPct(report.deathPct))}
        ${row('Beat campaign', (report) => formatPct(report.victoryPct))}
        ${row('Quit', (report) => formatPct(report.abandonPct))}
        ${row('Median stars', (report) => report.medianStars == null ? '—' : String(Math.round(report.medianStars)))}
        ${row('Hardest group', (report) => {
          const hard = hardestGroup(report);
          return hard ? `G${hard.group} · ${formatPct(hard.deathPct)}` : '—';
        })}
        ${row('Easiest group', (report) => {
          const easy = easiestGroup(report);
          return easy ? `G${easy.group} · ${formatPct(easy.perfectPct)} perfect` : '—';
        })}
      </tbody>
    </table>
    <h3 class="beta-section">Group by group</h3>
    <table class="beta-table beta-table--compare"><thead><tr><th></th>${head}</tr></thead><tbody>${groupRows.join('')}</tbody></table>
  `;
}

function renderBalance(runs) {
  const versions = [...state.versions].sort(compareVersions);
  const comparing = versions.length > 1;
  const focus = versions.includes(state.heatmapVersion) ? state.heatmapVersion : (versions[versions.length - 1] || '');
  state.heatmapVersion = focus;
  const focusRuns = comparing ? runs.filter((run) => run.gameVersion === focus) : runs;
  const report = buildBalanceReport(focusRuns, { wavesPerGroup: wavesPerGroup() });
  const difficultiesInSlice = new Set(runs.map((run) => run.difficulty).filter(Boolean));
  const mixedDifficulty = state.difficulties.size !== 1 && difficultiesInSlice.size > 1;
  const warn = mixedDifficulty
    ? '<p class="beta-banner">Difficulties are mixed in this view. Filter to one difficulty before you change damage, health, or star goals.</p>'
    : '';
  const picker = comparing
    ? `<div class="beta-filter-row"><span class="beta-filter-label">Heatmap</span>${versions.map((version) =>
        chip(version, version === focus, `data-beta-heatmap="${escapeHtml(version)}"`),
      ).join('')}</div>`
    : '';
  const compareNotes = comparing
    ? buildCompareReport(runs, versions, { wavesPerGroup: wavesPerGroup() }).flatMap((col) =>
        col.report.callouts
          .filter((note) => note.level === 'wall' || note.level === 'easy' || note.level === 'warn')
          .map((note) => ({ ...note, text: `v${col.version}: ${note.text}` })),
      )
    : report.callouts;
  return `
    ${warn}
    ${calloutHtml(compareNotes)}
    ${comparing ? compareHtml(runs, versions) : ''}
    <h3 class="beta-section">${comparing ? `Heatmap · v${escapeHtml(focus)}` : 'Where runs ended'}</h3>
    ${picker}
    ${reportCards(report)}
    ${playersHtml(runs)}
    ${heatmapHtml(report)}
    <h3 class="beta-section">By wave group</h3>
    ${groupTableHtml(report)}
  `;
}

function sortRuns(runs) {
  const dir = state.sortDir === 'asc' ? 1 : -1;
  const key = state.sortKey;
  return [...runs].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    if (typeof av === 'string' || typeof bv === 'string') {
      return String(av || '').localeCompare(String(bv || '')) * dir;
    }
    return ((Number(av) || 0) - (Number(bv) || 0)) * dir;
  });
}

function renderRunTable(runs) {
  const sorted = sortRuns(runs);
  const headers = [
    ['endedAt', 'When'],
    ['playerName', 'Player'],
    ['gameVersion', 'Ver'],
    ['difficulty', 'Diff'],
    ['mode', 'Mode'],
    ['outcome', 'End'],
    ['stars', 'Stars'],
    ['perfectWaves', 'Perfect'],
    ['score', 'Score'],
    ['durationMs', 'Time'],
  ];
  const head = headers.map(([key, label]) => {
    const mark = state.sortKey === key ? (state.sortDir === 'asc' ? ' ↑' : ' ↓') : '';
    const align = key === 'playerName' ? ' class="beta-cell-left"' : '';
    return `<th${align}><button type="button" data-beta-sort="${key}">${escapeHtml(label)}${mark}</button></th>`;
  }).join('') + '<th class="beta-run-actions"></th>';
  const body = sorted.map((run) => {
    const selected = run.runId === state.selectedRunId ? ' is-selected' : '';
    const flags = [
      run.debugModeUsed ? 'debug' : '',
      run.loadedAfterDeath ? 'resumed' : '',
    ].filter(Boolean).join(' ');
    const place = placeText(run);
    const device = [deviceLine(run), run.clientDevice].filter(Boolean).join(' · ');
    const meta = [device, place].filter(Boolean).map((line) => escapeHtml(line)).join('<br>');
    return `<tr class="beta-run-row${selected}" data-beta-run="${escapeHtml(run.runId)}">
      <td>${escapeHtml(formatWhen(run.endedAt))}</td>
      <td class="beta-cell-left"><strong>${escapeHtml(run.playerName || 'Player')}</strong>${meta ? `<div class="beta-player-meta">${meta}</div>` : ''}</td>
      <td>${escapeHtml(run.gameVersion)}</td>
      <td>${escapeHtml(difficultyLabel(run.difficulty))}</td>
      <td>${escapeHtml(run.mode)}</td>
      <td>${escapeHtml(outcomeText(run))}${flags ? `<div class="beta-muted">${escapeHtml(flags)}</div>` : ''}</td>
      <td>${run.stars ?? 0}</td>
      <td>${run.perfectWaves ?? 0}</td>
      <td>${Number(run.score || 0).toLocaleString()}</td>
      <td>${escapeHtml(formatDuration(run.durationMs))}</td>
      <td class="beta-run-actions"><button type="button" class="beta-row-delete" data-beta-delete="${escapeHtml(run.runId)}">Delete</button></td>
    </tr>`;
  }).join('');
  if (!sorted.length) {
    return '<p class="beta-muted">No runs match these filters.</p>';
  }
  return `<div class="beta-run-table-wrap"><table class="beta-table beta-run-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function waveDetailRows(run) {
  const stats = run?.payload?.stats;
  const grove = Array.isArray(stats?.groveDamageByWave) ? stats.groveDamageByWave : null;
  const stars = Array.isArray(stats?.starsByWave) ? stats.starsByWave : [];
  const tower = Array.isArray(stats?.towerDamageByWave) ? stats.towerDamageByWave : [];
  if (grove) {
    const starByWave = new Map(stars.map((row) => [row.wave, row]));
    const towerByWave = new Map(tower.map((row) => [row.wave, row]));
    return grove.map((row) => {
      const star = starByWave.get(row.wave);
      const dmg = towerByWave.get(row.wave);
      return {
        label: `${row.waveGroup}-${row.waveInGroup}`,
        stars: star ? (star.perfect ? 'Perfect' : String(star.stars ?? 0)) : '—',
        grove: Math.round(Number(row.damage) || 0),
        towers: Math.round(Number(dmg?.damage) || 0),
        fires: Math.floor(Number(row.firesExtinguished)) || 0,
      };
    });
  }
  return (run?.analysis?.waves || []).map((row) => ({
    label: `${row.g}-${row.w}`,
    stars: row.stars == null ? '—' : (row.perfect ? 'Perfect' : String(row.stars)),
    grove: row.grove,
    towers: row.towers,
    fires: row.fires,
  }));
}

function renderDetail(run) {
  if (state.detailLoading) return '<div class="beta-detail"><p class="beta-muted">Loading run…</p></div>';
  if (state.detailError) return `<div class="beta-detail"><p class="beta-callout beta-callout--warn">${escapeHtml(state.detailError)}</p></div>`;
  if (!run) return '<div class="beta-detail"><p class="beta-muted">Select a run to inspect it.</p></div>';
  const stats = run.payload?.stats || {};
  const ctx = run.payload?.context || {};
  const waves = waveDetailRows(run);
  const waveRows = waves.map((row) =>
    `<tr><td>${escapeHtml(row.label)}</td><td>${escapeHtml(row.stars)}</td><td>${Number(row.grove || 0).toLocaleString()}</td><td>${Number(row.towers || 0).toLocaleString()}</td><td>${Number(row.fires || 0).toLocaleString()}</td></tr>`,
  ).join('');
  const lost = Array.isArray(stats.towersDestroyed) ? stats.towersDestroyed : [];
  const lostRows = lost.slice(0, 40).map((row) =>
    `<tr><td>${escapeHtml(row.towerType || '—')}</td><td>${escapeHtml(`${row.waveGroup ?? '?'}-${row.waveInGroup ?? '?'}`)}</td><td>${escapeHtml(row.cause || 'fire')}</td></tr>`,
  ).join('');
  const shop = Array.isArray(stats.shopPurchases) ? stats.shopPurchases : [];
  const shopRows = shop.slice(0, 40).map((row) =>
    `<tr><td>${escapeHtml(row.category || '—')}</td><td>$${Number(row.currency || 0).toLocaleString()}</td><td>${escapeHtml(`${row.waveGroup ?? '?'}-${row.waveInGroup ?? '?'}`)}</td></tr>`,
  ).join('');
  const specs = ctx.specialties && typeof ctx.specialties === 'object'
    ? Object.entries(ctx.specialties).map(([key, value]) => `${key} ${value}`).join(' · ')
    : '';
  const cause = run.cause === 'grove_destroyed'
    ? 'Ancient Grove destroyed. '
    : (run.cause === 'other' ? 'Ended another way (often the debug Game Over button). ' : '');
  const raw = escapeHtml(JSON.stringify(run.payload || run.analysis || {}, null, 2));
  const who = clientView(run);
  const deviceBits = [who.device, who.screen].filter(Boolean).join(' · ');
  return `
    <div class="beta-detail">
      <div class="beta-identity">
        <div class="beta-identity-top">
          <div>
            <div class="beta-identity-name">${escapeHtml(run.playerName || 'Player')}</div>
            <div class="beta-identity-sub">${escapeHtml(outcomeText(run))} · v${escapeHtml(run.gameVersion)} · ${escapeHtml(difficultyLabel(run.difficulty))} · ${escapeHtml(formatWhen(run.endedAt))}</div>
          </div>
          <button type="button" class="beta-row-delete" data-beta-delete="${escapeHtml(run.runId)}">Delete run</button>
        </div>
        <div class="beta-identity-grid">
          ${fact('Location', who.place)}
          ${fact('IP address', who.ip)}
          ${fact('Browser', who.browser)}
          ${fact('System', who.os)}
          ${fact('Device', deviceBits)}
          ${fact('Timezone', who.timezone)}
          ${fact('Language', who.language)}
        </div>
        ${who.userAgent ? `<p class="beta-ua">${escapeHtml(who.userAgent)}</p>` : ''}
      </div>
      <p class="beta-muted">${cause}Level ${run.playerLevel}. Grove ${run.groveHp}/${run.groveMaxHp}. Meta at start: group ${run.metaAtStart}. Seed ${escapeHtml(run.seed || '—')}. Content ${escapeHtml(run.contentVersion || '—')}.${run.scenarioId ? ` Scenario ${escapeHtml(run.scenarioId)}.` : ''}${run.loadedAfterDeath ? ' Continued after a previous death.' : ''}${run.debugModeUsed ? ' Debug was used.' : ''}</p>
      ${specs ? `<p class="beta-muted">Specialties: ${escapeHtml(specs)}</p>` : ''}
      <h3 class="beta-section">Waves</h3>
      ${waveRows ? `<table class="beta-table"><thead><tr><th>Wave</th><th>Stars</th><th>Grove dmg</th><th>Tower dmg</th><th>Fires</th></tr></thead><tbody>${waveRows}</tbody></table>` : '<p class="beta-muted">No per-wave log.</p>'}
      <h3 class="beta-section">Towers lost</h3>
      ${lostRows ? `<table class="beta-table"><thead><tr><th>Tower</th><th>Wave</th><th>Cause</th></tr></thead><tbody>${lostRows}</tbody></table>` : '<p class="beta-muted">None recorded.</p>'}
      <h3 class="beta-section">Shop</h3>
      ${shopRows ? `<table class="beta-table"><thead><tr><th>Buy</th><th>Cost</th><th>Wave</th></tr></thead><tbody>${shopRows}</tbody></table>` : '<p class="beta-muted">No shop log in this archive.</p>'}
      <p class="beta-muted">Currency spent $${Number(stats.currencySpentTotal || run.analysis?.currencySpent || 0).toLocaleString()}. Upgrade plans used ${stats.upgradePlansUsed ?? run.analysis?.upgradePlansUsed ?? 0}.</p>
      <details class="beta-raw"><summary>Full stored payload</summary><pre>${raw}</pre></details>
    </div>
  `;
}

function guideHtml() {
  return `
    <div class="beta-guide">
      <h3 class="beta-section">What this is for</h3>
      <p>Use one version and one difficulty at a time. The default view is the newest version, campaign only, with debug runs hidden. When you ship a new build, leave it on Latest so older runs do not dilute the new numbers. Select two or more versions when you want to see whether a change actually moved the wall.</p>
      <h3 class="beta-section">A pass that stays honest</h3>
      <ol>
        <li>Check the sample size. Under ${BETA_MIN_SAMPLE} runs, write down the hint and wait. Do not retune a wave because three people died on it.</li>
        <li>Read the callouts, then the heatmap. Red cells are where runs die. Green cells are waves people Perfect often. Faded cells are too thin to trust.</li>
        <li>Open two or three runs on a red cell before you change health, damage, or spawn counts. Look at grove damage, towers lost, and the seed. A brutal map seed is not the same problem as a wave that kills every build.</li>
        <li>If one player is a large share of the runs, their habits are not the player base. Ask someone else to play that section.</li>
        <li>Split new players from people who had already cleared group ${BETA_NEW_PLAYER_META} or higher before the run. If only new players die early, the ramp is the problem. If veterans die on the same wave, the wave is the problem.</li>
        <li>Quits without a grove death are not difficulty. People leave when they are bored, stuck in the UI, or done for the night. Those show up as Quit, not Died.</li>
        <li>After a patch, compare that version to the previous one. You want the median furthest wave to move later, and Perfect rates on the groups you meant to tighten to come down. If everything becomes Perfect, you over-nerfed.</li>
      </ol>
      <h3 class="beta-section">How the flags are chosen</h3>
      <ul>
        <li><strong>Wall</strong> — at least ${Math.round(BETA_WALL_DEATH_RATE * 100)}% of runs that reached a group died in it, with at least ${BETA_MIN_SAMPLE} runs in the slice and ${BETA_MIN_SAMPLE} reaches.</li>
        <li><strong>Spike</strong> — at least ${Math.round(BETA_WAVE_DEATH_SPIKE * 100)}% of runs that reached a single wave died on that wave.</li>
        <li><strong>Too easy</strong> — at least ${Math.round(BETA_EASY_GROUP_PERFECT * 100)}% of group clears were Perfect on every wave, or a single wave is Perfect at least ${Math.round(BETA_EASY_WAVE_PERFECT * 100)}% of the time.</li>
        <li><strong>First attempts only</strong> hides runs continued from a save after a death. Those players kept their build, so they make a section look easier than a fresh start.</li>
      </ul>
      <h3 class="beta-section">What gets stored</h3>
      <p>Every non-tutorial run that ends in a grove death, a campaign victory, or a quit after real progress. Closing the tab sends a short copy of the same run. The archive keeps the player name, approximate location, IP address, browser, operating system, device, screen size, difficulty, version, content version, seed, mode, how far they got, stars, Perfects, per-wave grove and tower damage, shop buys, towers lost, specialties, and the rest of the run log. Debug runs are stored and excluded here until Include debug is on. The same run updated later (victory, then a death in endless) keeps the later ending.</p>
      <p>Delete a single run from the Runs tab when you want it out of the picture. Balance, heatmaps, player counts, and version comparisons are rebuilt from whatever runs remain. That delete is permanent.</p>
      <p>This panel reads the live database, so it works from any machine once <code>api/beta.php</code> is deployed. Open it from Advanced Settings.</p>
    </div>
  `;
}

function render() {
  renderFilters();
  const runs = filteredRuns();
  renderStatus(runs.length);
  const body = document.getElementById('betaAnalysisBody');
  if (!body) return;
  if (state.loading) {
    body.innerHTML = '<p class="beta-muted">Loading…</p>';
    return;
  }
  if (state.error) {
    body.innerHTML = `<div class="beta-callout beta-callout--warn">${escapeHtml(state.error)}</div><p class="beta-muted">Deploy <code>api/beta.php</code> next to the leaderboard API and make <code>api/data</code> writable. Local pages talk to the live server unless the URL has <code>?betaApi=local</code>.</p>`;
    return;
  }
  if (state.tab === 'guide') {
    body.innerHTML = guideHtml();
    return;
  }
  if (state.tab === 'runs') {
    const selected = state.detail;
    const error = state.actionError
      ? `<div class="beta-callout beta-callout--warn">${escapeHtml(state.actionError)}</div>`
      : '';
    body.innerHTML = `${error}<div class="beta-runs-layout">${renderRunTable(runs)}${renderDetail(selected)}</div>`;
    return;
  }
  body.innerHTML = renderBalance(runs);
}

function applyDefaultVersion() {
  if (state.versionTouched) return;
  const versions = knownVersions(state.runs.filter((run) => !run.debugModeUsed));
  const pool = versions.length ? versions : knownVersions(state.runs);
  state.versions = new Set(pool.length ? [pool[pool.length - 1]] : []);
}

async function loadRuns() {
  state.loading = true;
  state.error = '';
  render();
  try {
    const json = await fetchBetaRuns();
    state.runs = Array.isArray(json.runs) ? json.runs : [];
    state.total = Math.floor(Number(json.total)) || state.runs.length;
    state.truncated = !!json.truncated;
    state.loaded = true;
    applyDefaultVersion();
  } catch (err) {
    state.error = err?.message || 'Could not reach the beta archive.';
    state.loaded = false;
  } finally {
    state.loading = false;
    render();
  }
}

async function selectRun(runId) {
  state.selectedRunId = runId;
  state.detail = null;
  state.detailError = '';
  state.detailLoading = true;
  state.tab = 'runs';
  render();
  try {
    const json = await fetchBetaRun(runId);
    state.detail = json.run || null;
    if (!state.detail) state.detailError = 'Run not found.';
  } catch (err) {
    state.detailError = err?.message || 'Could not load that run.';
  } finally {
    state.detailLoading = false;
    render();
  }
}

function toggleSet(set, value, { allLabel = false } = {}) {
  if (allLabel) {
    set.clear();
    return;
  }
  if (set.has(value)) set.delete(value);
  else set.add(value);
}

function onFiltersClick(event) {
  const version = event.target.closest('[data-beta-version]');
  const latest = event.target.closest('[data-beta-version-latest]');
  const allVersions = event.target.closest('[data-beta-version-all]');
  const difficulty = event.target.closest('[data-beta-difficulty]');
  const allDiff = event.target.closest('[data-beta-difficulty-all]');
  const mode = event.target.closest('[data-beta-mode]');
  const outcome = event.target.closest('[data-beta-outcome]');
  const allOutcome = event.target.closest('[data-beta-outcome-all]');
  const heatmap = event.target.closest('[data-beta-heatmap]');
  if (latest) {
    const versions = knownVersions(state.runs.filter((run) => state.includeDebug || !run.debugModeUsed));
    state.versionTouched = true;
    state.versions = new Set(versions.length ? [versions[versions.length - 1]] : []);
    render();
    return;
  }
  if (allVersions) {
    const versions = knownVersions(state.runs.filter((run) => state.includeDebug || !run.debugModeUsed));
    state.versionTouched = true;
    state.versions = new Set(versions);
    render();
    return;
  }
  if (version) {
    state.versionTouched = true;
    toggleSet(state.versions, version.dataset.betaVersion);
    render();
    return;
  }
  if (allDiff) {
    state.difficulties.clear();
    render();
    return;
  }
  if (difficulty) {
    toggleSet(state.difficulties, difficulty.dataset.betaDifficulty);
    render();
    return;
  }
  if (mode) {
    toggleSet(state.modes, mode.dataset.betaMode);
    if (state.modes.size === 0) state.modes.add('campaign');
    render();
    return;
  }
  if (allOutcome) {
    state.outcomes.clear();
    render();
    return;
  }
  if (outcome) {
    toggleSet(state.outcomes, outcome.dataset.betaOutcome);
    render();
    return;
  }
  if (heatmap) {
    state.heatmapVersion = heatmap.dataset.betaHeatmap || '';
    render();
  }
}

function onFiltersChange(event) {
  if (event.target.matches('[data-beta-debug]')) {
    state.includeDebug = !!event.target.checked;
    render();
    return;
  }
  if (event.target.matches('[data-beta-first]')) {
    state.firstAttemptOnly = !!event.target.checked;
    render();
  }
}

function onBodyClick(event) {
  const del = event.target.closest('[data-beta-delete]');
  if (del) {
    event.preventDefault();
    void removeRun(del.dataset.betaDelete);
    return;
  }
  const heatmap = event.target.closest('[data-beta-heatmap]');
  if (heatmap) {
    state.heatmapVersion = heatmap.dataset.betaHeatmap || '';
    render();
    return;
  }
  const sort = event.target.closest('[data-beta-sort]');
  if (sort) {
    const key = sort.dataset.betaSort;
    if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    else {
      state.sortKey = key;
      state.sortDir = key === 'playerName' || key === 'gameVersion' || key === 'difficulty' || key === 'mode' || key === 'outcome' ? 'asc' : 'desc';
    }
    render();
    return;
  }
  const row = event.target.closest('[data-beta-run]');
  if (row) {
    void selectRun(row.dataset.betaRun);
  }
}

async function removeRun(runId) {
  const run = state.runs.find((item) => item.runId === runId);
  const name = run?.playerName || 'This player';
  const confirmed = await showConfirmModal({
    title: 'Delete this beta run?',
    message: `${name}'s run will be removed from the central archive. Balance, heatmaps, and player counts update immediately. This cannot be undone.`,
    confirmText: 'Delete',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-red',
  });
  if (!confirmed) return;
  state.actionError = '';
  try {
    await deleteBetaRun(runId);
    state.runs = state.runs.filter((item) => item.runId !== runId);
    state.total = Math.max(0, state.total - 1);
    if (state.selectedRunId === runId) {
      state.selectedRunId = '';
      state.detail = null;
    }
    render();
    showActionToast('Beta run deleted.', 'warning');
  } catch (err) {
    state.actionError = err?.message || 'Could not delete that run.';
    showActionToast(state.actionError, 'negative', 4000);
    render();
  }
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('[data-beta-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.betaTab === tab);
  });
  render();
}

export function wireBetaAnalysisModal() {
  const modal = document.getElementById('betaAnalysisModal');
  const filters = document.getElementById('betaAnalysisFilters');
  const body = document.getElementById('betaAnalysisBody');
  const closeBtn = document.getElementById('betaAnalysisCloseBtn');
  const refreshBtn = document.getElementById('betaAnalysisRefreshBtn');
  const deleteDebugBtn = document.getElementById('betaAnalysisDeleteDebugBtn');
  if (filters) {
    filters.addEventListener('click', onFiltersClick);
    filters.addEventListener('change', onFiltersChange);
  }
  if (body) body.addEventListener('click', onBodyClick);
  document.querySelectorAll('[data-beta-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.dataset.betaTab));
  });
  const closeBetaModal = () => {
    closeModalOverlay(modal, {
      onDone: () => modal?.setAttribute('aria-hidden', 'true'),
    });
  };
  if (closeBtn) {
    closeBtn.addEventListener('click', closeBetaModal);
  }
  if (modal) {
    modal.addEventListener('click', (event) => {
      if (event.target === modal) closeBetaModal();
    });
  }
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      void loadRuns();
    });
  }
  if (deleteDebugBtn) {
    deleteDebugBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmModal({
        title: 'Delete every debug run?',
        message: 'This removes every beta run where debug mode was used. Normal tester runs stay. This cannot be undone.',
        confirmText: 'Delete debug runs',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-red',
      });
      if (!confirmed) return;
      try {
        await deleteDebugBetaRuns();
        await loadRuns();
        showActionToast('Debug beta runs deleted.', 'warning');
      } catch (err) {
        state.error = err?.message || 'Could not delete debug runs.';
        showActionToast(state.error, 'negative', 4000);
        render();
      }
    });
  }
}

export function openBetaAnalysisModal() {
  const modal = document.getElementById('betaAnalysisModal');
  if (!modal) return;
  modal.setAttribute('aria-hidden', 'false');
  openModalOverlay(modal);
  if (!state.loaded && !state.loading) void loadRuns();
  else render();
}
