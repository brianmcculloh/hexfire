// Player Insights: dashboard for centrally stored runs and feedback.

import { CONFIG } from '../config.js';
import { getTowerDisplayName } from '../configHelpers.js';
import { assetUrl } from './assetUrl.js';
import {
  BETA_EASY_GROUP_PERFECT,
  BETA_EASY_WAVE_PERFECT,
  BETA_FRAGILE_LOSS_RATE,
  BETA_DOMINANT_SHARE,
  BETA_HOARD_RATE,
  BETA_LIFT_Z,
  BETA_MIN_SAMPLE,
  BETA_NEW_PLAYER_META,
  BETA_QUIT_HOTSPOT,
  BETA_RARE_ADOPTION,
  BETA_WALL_DEATH_RATE,
  BETA_WAVE_DEATH_SPIKE,
  buildBalanceReport,
  buildFeatureReport,
  buildInsights,
  buildMarkdownReport,
  buildPlayerRoster,
  compactNumber,
  compareVersions,
  difficultyLabel,
  median,
  runEndSlot,
  runsToCsv,
  slotLabel,
} from './betaAnalysis.js';
import {
  currentBetaPlayerId,
  deleteBetaFeedback,
  deleteBetaRun,
  deleteDebugBetaRuns,
  fetchBetaFeedback,
  fetchBetaFeedbackSnapshot,
  fetchBetaRun,
  fetchBetaRuns,
  updateBetaFeedbackStatus,
} from './betaTelemetry.js';
import { buildSampleBetaData, buildSampleRunDetail } from './betaSampleData.js';
import { closeModalOverlay, openModalOverlay, showConfirmModal } from './modal.js';
import { showActionToast } from './notifications.js';

const PREFS_KEY = 'hexfire_beta_dashboard_v2';
const RUN_PAGE = 200;
const TABS = ['overview', 'waves', 'features', 'runs', 'players', 'feedback'];

const DEFAULT_FILTERS = {
  version: 'latest',
  compare: '',
  difficulty: 'all',
  mode: 'campaign',
  outcome: 'all',
  player: 'all',
  since: 'all',
  includeDebug: false,
  firstOnly: false,
  hideMine: false,
};

const state = {
  runs: [],
  total: 0,
  truncated: false,
  feedback: [],
  feedbackError: '',
  loaded: false,
  loading: false,
  error: '',
  loadedAt: 0,
  sample: false,
  dataVersion: 0,
  tab: 'overview',
  f: { ...DEFAULT_FILTERS },
  heatMetric: 'deaths',
  focusGroup: null,
  focusWave: null,
  featureScroll: '',
  runSearch: '',
  runSort: 'endedAt',
  runSortDir: 'desc',
  runLimit: RUN_PAGE,
  selectedRunId: '',
  detail: null,
  detailLoading: false,
  detailError: '',
  fbStatus: 'open',
  fbKind: 'all',
  myId: '',
  lastTab: '',
};

const cache = { key: '', value: null };

/* ------------------------------------------------------------------ */
/* Labels and art                                                       */
/* ------------------------------------------------------------------ */

const ITEM_LABELS = {
  suppression_bomb: 'Suppression Bomb',
  suppression_bundle: 'Suppression Bundle',
  shield: 'Shield',
  emp: 'EMP',
  hexelixir: 'Hexelixir',
  timepiece: 'Timepiece',
  town_health: 'Tree Juice',
  upgrade_plan: 'Upgrade Plan',
  movement_token: 'Movement Token',
  movement_token_sellback: 'Token Sell-back',
  tower_sellback: 'Tower Sellback',
  parts_voucher: 'Parts Voucher',
  token_voucher: 'Token Voucher',
  tower_repair: 'Repair Supplies',
};

const ITEM_ICONS = {
  suppression_bomb: 'items/suppression_1.png',
  suppression_bundle: 'items/suppression_bundle.png',
  shield: 'items/shield.png',
  emp: 'items/emp.png',
  hexelixir: 'items/hexelixir.png',
  timepiece: 'items/timepiece.png',
  town_health: 'items/town_defense.png',
  upgrade_plan: 'items/upgrade_token.png',
  movement_token: 'items/movement_token.png',
  movement_token_sellback: 'items/token_voucher.png',
  tower_sellback: 'items/sellback.png',
  parts_voucher: 'items/parts_voucher.png',
  token_voucher: 'items/token_voucher.png',
  tower_repair: 'items/repair.png',
};

const PICKUP_LABELS = {
  currency_item: 'Cash drops',
  mystery_box: 'Mystery boxes',
  temp_power_up: 'Temporary power-ups',
  permanent_power_up: 'Permanent power-ups',
  artifact: 'Artifacts',
  artifact_museum_loan: 'Museum loans',
  hexalon_sample: 'Hexalon Samples',
};

const PICKUP_ICONS = {
  currency_item: 'items/currency.png',
  mystery_box: 'items/mystery_common.png',
  temp_power_up: 'items/powerup_pass.png',
  permanent_power_up: 'items/special.png',
  artifact: 'items/dig_site_2.png',
  artifact_museum_loan: 'items/item_pass.png',
  hexalon_sample: 'items/hexalon_sample.png',
};

const UNSPENT_LABELS = {
  currency: 'Cash',
  upgradePlans: 'Upgrade plans',
  specialtyPlans: 'Specialty plans',
  superchargers: 'Superchargers',
  movementTokens: 'Movement tokens',
  storedTowers: 'Towers in inventory',
  suppressionBombs: 'Suppression bombs',
  shields: 'Shields',
  emps: 'EMPs',
  hexelixirs: 'Hexelixirs',
  treeJuice: 'Tree Juice',
  timepiece: 'Timepieces',
  towerRepairs: 'Repair supplies',
  towerSellbacks: 'Tower sellbacks',
  partsVouchers: 'Parts vouchers',
  tokenVouchers: 'Token vouchers',
};

const UNSPENT_ICONS = {
  currency: 'items/currency.png',
  upgradePlans: 'items/upgrade_token.png',
  specialtyPlans: 'items/xp.png',
  superchargers: 'items/supercharger.png',
  movementTokens: 'items/movement_token.png',
  storedTowers: 'items/tower_pass.png',
  suppressionBombs: 'items/suppression_1.png',
  shields: 'items/shield.png',
  emps: 'items/emp.png',
  hexelixirs: 'items/hexelixir.png',
  treeJuice: 'items/town_defense.png',
  timepiece: 'items/timepiece.png',
  towerRepairs: 'items/repair.png',
  towerSellbacks: 'items/sellback.png',
  partsVouchers: 'items/parts_voucher.png',
  tokenVouchers: 'items/token_voucher.png',
};

const MECHANIC_LABELS = {
  rotations: 'Tower rotations',
  movementTokensUsed: 'Movement tokens used',
  suppressionBombsDetonated: 'Suppression bombs set off',
  waterTanksCollected: 'Water tanks collected',
  waterTanksLostToFire: 'Water tanks lost to fire',
  upgradePlansUsed: 'Upgrade plans spent',
  combos: 'Fire combos',
  vortexCombos: 'Vortex combos',
};

const FIRE_COLORS = {
  cinder: 'hsl(46, 100%, 60%)',
  flame: 'hsl(31, 100%, 55%)',
  blaze: 'hsl(16, 100%, 55%)',
  firestorm: 'hsl(350, 100%, 58%)',
  inferno: 'hsl(310, 100%, 62%)',
  cataclysm: 'hsl(275, 100%, 66%)',
  blackfyre: 'hsl(275, 18%, 40%)',
};

const OUTCOME_LABELS = { game_over: 'Died', victory: 'Won', abandon: 'Quit' };

function titleCase(key) {
  return String(key || '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function groupName(g) {
  return CONFIG.WAVE_GROUP_NAMES?.[g - 1] || '';
}

function bossName(g) {
  return CONFIG.BOSS_PATTERNS?.[g]?.name || '';
}

function labelGroup(g) {
  const name = groupName(g);
  return name ? `Group ${g} · ${name}` : `Group ${g}`;
}

function labelFeature(section, key) {
  if (section === 'towersPlaced' || section === 'towers') {
    return (getTowerDisplayName(key) || titleCase(key)).replace(/ Tower$/, '');
  }
  if (section === 'powerUps') return CONFIG.POWER_UPS?.[key]?.name || titleCase(key);
  if (section === 'shop' || section === 'itemsPlaced') return ITEM_LABELS[key] || titleCase(key);
  if (section === 'pickups') return PICKUP_LABELS[key] || titleCase(key);
  if (section === 'unspent') return UNSPENT_LABELS[key] || titleCase(key);
  if (section === 'mechanics') return MECHANIC_LABELS[key] || titleCase(key);
  if (section === 'fire') return titleCase(key);
  if (section === 'specialties') return CONFIG.SPECIALTIES?.[key]?.name || titleCase(key);
  if (section === 'accolades') return { defender: 'Defender', hunter: 'Hunter', protector: 'Protector' }[key] || titleCase(key);
  return titleCase(key);
}

function iconPath(section, key) {
  if (section === 'towersPlaced' || section === 'towers') return `assets/images/towers/${key}_range_1.png`;
  if (section === 'powerUps') {
    const bust = CONFIG.POWER_UP_ASSET_CACHE_BUST ?? CONFIG.ASSET_CACHE_BUST;
    const q = bust != null && bust !== '' ? `?v=${encodeURIComponent(String(bust))}` : '';
    return `assets/images/power_ups/${key}.png${q}`;
  }
  if (section === 'shop' || section === 'itemsPlaced') return ITEM_ICONS[key] ? `assets/images/${ITEM_ICONS[key]}` : '';
  if (section === 'pickups') return PICKUP_ICONS[key] ? `assets/images/${PICKUP_ICONS[key]}` : '';
  if (section === 'unspent') return UNSPENT_ICONS[key] ? `assets/images/${UNSPENT_ICONS[key]}` : '';
  if (section === 'specialties') return `assets/images/specialties/${key}_1.png`;
  if (section === 'accolades') return `assets/images/items/award-${key}.png`;
  return '';
}

function iconHtml(section, key, className = 'beta-icon') {
  const path = iconPath(section, key);
  if (!path) return `<span class="${className} ${className}--blank"></span>`;
  const tower = section === 'towersPlaced' || section === 'towers' ? ' is-tower' : '';
  return `<img class="${className}${tower}" src="${escapeHtml(assetUrl(path))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
}

function towerTypes() {
  return Object.entries(CONFIG)
    .filter(([key, value]) => /^TOWER_TYPE_[A-Z]+$/.test(key) && typeof value === 'string')
    .map(([, value]) => value);
}

function unlockLevels() {
  const map = {};
  for (const entry of CONFIG.ITEM_UNLOCK_PROGRESSION || []) {
    if (!entry?.type) continue;
    const level = Number(entry.unlockLevel) || 0;
    map[entry.type] = map[entry.type] == null ? level : Math.min(map[entry.type], level);
  }
  return map;
}

function metaGroups() {
  const map = {};
  for (const [key, entry] of Object.entries(CONFIG.META_PROGRESSION_UNLOCKS || {})) {
    const g = Number(entry?.requiredCompletedWaveGroup);
    if (!Number.isFinite(g)) continue;
    map[entry.towerType || key] = g;
  }
  return map;
}

let catalogCache = null;
function featureCatalog() {
  if (catalogCache) return catalogCache;
  const levels = unlockLevels();
  const meta = metaGroups();
  const item = (key, fallbackLevel) => ({
    key,
    unlockLevel: levels[key] ?? fallbackLevel ?? null,
    metaGroup: meta[key] ?? null,
  });
  catalogCache = {
    towersPlaced: towerTypes().map((key) => item(key)),
    powerUps: Object.entries(CONFIG.POWER_UPS || {}).map(([key, def]) => item(key, def?.unlockLevel)),
    shop: Object.keys(ITEM_LABELS).filter((key) => key !== 'movement_token_sellback').map((key) => item(key)),
    itemsPlaced: ['suppression_bomb', 'shield', 'emp', 'hexelixir'].map((key) => item(key)),
    pickups: [],
  };
  return catalogCache;
}

/* ------------------------------------------------------------------ */
/* Formatting                                                           */
/* ------------------------------------------------------------------ */

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatWhen(ts) {
  const n = Number(ts);
  if (!n) return '—';
  try {
    return new Date(n).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function formatAgo(ts) {
  const n = Number(ts);
  if (!n) return '—';
  const diff = Date.now() - n;
  if (diff < 60000) return 'just now';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatWhen(n);
}

function formatDuration(ms) {
  const n = Math.max(0, Math.round(Number(ms) || 0));
  if (!n) return '—';
  const minutes = Math.floor(n / 60000);
  const hours = Math.floor(minutes / 60);
  if (hours) return `${hours}h ${minutes % 60}m`;
  if (minutes) return `${minutes}m`;
  return `${Math.floor(n / 1000)}s`;
}

function formatPct(ratio, digits = 0) {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(digits)}%`;
}

function formatNum(value, digits = 0) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function wavesPerGroup() {
  return Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);
}

function slotText(slot) {
  return slot == null ? '—' : slotLabel(slot, wavesPerGroup());
}

function endText(run) {
  return `${run.finalWaveGroup}-${run.finalWaveInGroup}`;
}

function outcomeClass(run) {
  if (run.campaignVictory || run.outcome === 'victory') return 'won';
  if (run.outcome === 'abandon') return 'quit';
  if (run.outcome === 'game_over') return 'died';
  return 'other';
}

function outcomeLabel(run) {
  if (run.campaignVictory || run.outcome === 'victory') return 'Won';
  return OUTCOME_LABELS[run.outcome] || titleCase(run.outcome);
}

function bar(ratio, tone = 'water') {
  const width = ratio == null || !Number.isFinite(ratio) ? 0 : Math.max(0, Math.min(1, ratio)) * 100;
  return `<span class="beta-bar beta-bar--${tone}"><span style="width:${width.toFixed(1)}%"></span></span>`;
}

/* ------------------------------------------------------------------ */
/* Prefs                                                                */
/* ------------------------------------------------------------------ */

function loadPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return;
    if (TABS.includes(raw.tab)) state.tab = raw.tab;
    if (raw.f && typeof raw.f === 'object') state.f = { ...DEFAULT_FILTERS, ...raw.f, player: 'all' };
    if (raw.heatMetric) state.heatMetric = raw.heatMetric;
    if (raw.fbStatus) state.fbStatus = raw.fbStatus;
    if (raw.fbKind) state.fbKind = raw.fbKind;
  } catch {
    /* ignore */
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      tab: state.tab,
      f: state.f,
      heatMetric: state.heatMetric,
      fbStatus: state.fbStatus,
      fbKind: state.fbKind,
    }));
  } catch {
    /* ignore quota */
  }
}

/* ------------------------------------------------------------------ */
/* Filtering and derived data                                           */
/* ------------------------------------------------------------------ */

function baseRuns() {
  const f = state.f;
  return state.runs.filter((run) => {
    if (!f.includeDebug && run.debugModeUsed) return false;
    if (f.hideMine && state.myId && run.playerId === state.myId) return false;
    return true;
  });
}

function knownVersions() {
  const set = new Set();
  for (const run of baseRuns()) if (run.gameVersion) set.add(run.gameVersion);
  return [...set].sort(compareVersions);
}

function resolvedVersion() {
  if (state.f.version === 'all') return '';
  if (state.f.version === 'latest') {
    const versions = knownVersions();
    return versions[versions.length - 1] || '';
  }
  return state.f.version;
}

function filteredRuns(versionOverride = null) {
  const f = state.f;
  const version = versionOverride ?? resolvedVersion();
  const since = f.since === 'all' ? 0 : Date.now() - Number(f.since) * 86400000;
  return baseRuns().filter((run) => {
    if (version && run.gameVersion !== version) return false;
    if (f.firstOnly && run.loadedAfterDeath) return false;
    if (f.difficulty !== 'all' && run.difficulty !== f.difficulty) return false;
    if (f.mode !== 'all' && run.mode !== f.mode) return false;
    if (f.outcome !== 'all') {
      const outcome = run.campaignVictory || run.outcome === 'victory' ? 'victory' : run.outcome;
      if (outcome !== f.outcome) return false;
    }
    if (f.player !== 'all' && run.playerId !== f.player) return false;
    if (since && (Number(run.endedAt) || 0) < since) return false;
    return true;
  });
}

function visibleFeedback() {
  return state.feedback.filter((item) => {
    if (!state.f.includeDebug && item.debugMode) return false;
    if (state.f.hideMine && state.myId && item.playerId === state.myId) return false;
    if (state.f.player !== 'all' && item.playerId !== state.f.player) return false;
    return true;
  });
}

function derive() {
  const key = `${state.dataVersion}|${JSON.stringify(state.f)}`;
  if (cache.key === key && cache.value) return cache.value;
  const per = wavesPerGroup();
  const runs = filteredRuns();
  const version = resolvedVersion();
  const report = buildBalanceReport(runs, { wavesPerGroup: per });
  const features = buildFeatureReport(runs, { wavesPerGroup: per, catalog: featureCatalog() });
  let compare = null;
  if (state.f.compare && version && state.f.compare !== version) {
    const compareRuns = filteredRuns(state.f.compare);
    compare = {
      version: state.f.compare,
      runs: compareRuns,
      report: buildBalanceReport(compareRuns, { wavesPerGroup: per }),
    };
  }
  const mixedDifficulty = state.f.difficulty === 'all' && new Set(runs.map((run) => run.difficulty)).size > 1;
  const feedback = visibleFeedback();
  const insights = buildInsights(
    { report, features, runs, feedback, compare, mixedDifficulty },
    { labelGroup, labelFeature, cheapTowerCost: Number(CONFIG.TOWER_COST_JET) || 5000 },
  );
  const value = { runs, version, report, features, compare, insights, feedback, mixedDifficulty };
  cache.key = key;
  cache.value = value;
  return value;
}

function invalidate() {
  state.dataVersion += 1;
  cache.key = '';
}

function filterSummary() {
  const f = state.f;
  const version = resolvedVersion();
  const parts = [
    version ? `v${version}` : 'all versions',
    f.difficulty === 'all' ? 'all difficulties' : difficultyLabel(f.difficulty),
    f.mode === 'all' ? 'all modes' : titleCase(f.mode),
  ];
  if (f.outcome !== 'all') parts.push(`${OUTCOME_LABELS[f.outcome] || f.outcome} only`);
  if (f.since !== 'all') parts.push(`last ${f.since} day${f.since === '1' ? '' : 's'}`);
  if (f.player !== 'all') parts.push(`player ${playerName(f.player)}`);
  parts.push(f.includeDebug ? 'debug included' : 'debug hidden');
  if (f.firstOnly) parts.push('first attempts only');
  if (f.hideMine) parts.push('my runs hidden');
  if (state.sample) parts.push('SAMPLE DATA');
  return parts.join(', ');
}

function playerName(id) {
  const run = state.runs.find((item) => item.playerId === id);
  return run?.playerName || 'Player';
}

/* ------------------------------------------------------------------ */
/* Shell: status, filters, tabs                                         */
/* ------------------------------------------------------------------ */

function renderStatus() {
  const el = document.getElementById('betaAnalysisStatus');
  if (!el) return;
  if (state.loading) {
    el.innerHTML = '<span class="beta-status-dot is-loading"></span>Loading the archive…';
    return;
  }
  if (state.error && !state.sample) {
    el.innerHTML = `<span class="beta-status-dot is-error"></span>${escapeHtml(state.error)}`;
    return;
  }
  if (!state.loaded) {
    el.textContent = '';
    return;
  }
  const { runs, report } = derive();
  const open = visibleFeedback().filter((item) => item.status === 'open').length;
  const bits = [
    `<strong>${formatNum(runs.length)}</strong> of ${formatNum(state.sample ? state.runs.length : state.total)} runs in view`,
    `<strong>${formatNum(report.uniquePlayers)}</strong> player${report.uniquePlayers === 1 ? '' : 's'}`,
    `<strong>${formatNum(open)}</strong> open report${open === 1 ? '' : 's'}`,
  ];
  if (state.truncated && !state.sample) bits.push(`newest ${formatNum(state.runs.length)} loaded`);
  const dot = state.sample ? 'is-sample' : 'is-live';
  const source = state.sample ? 'Sample data' : `Live · updated ${formatAgo(state.loadedAt)}`;
  el.innerHTML = `<span class="beta-status-dot ${dot}"></span><span class="beta-status-source">${escapeHtml(source)}</span>${bits.map((bit) => `<span class="beta-status-sep">·</span>${bit}`).join('')}`;
}

function selectHtml(name, label, value, options, { disabled = false, title = '' } = {}) {
  const opts = options.map(([v, text]) => `<option value="${escapeHtml(v)}"${String(v) === String(value) ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('');
  return `<label class="beta-select${disabled ? ' is-disabled' : ''}"${title ? ` title="${escapeHtml(title)}"` : ''}><span>${escapeHtml(label)}</span><select data-filter="${name}"${disabled ? ' disabled' : ''}>${opts}</select></label>`;
}

function toggleHtml(name, label, on, title) {
  return `<label class="beta-toggle${on ? ' is-on' : ''}" title="${escapeHtml(title)}"><input type="checkbox" data-filter="${name}"${on ? ' checked' : ''}><span class="beta-toggle-track"><span></span></span>${escapeHtml(label)}</label>`;
}

function renderFilters() {
  const el = document.getElementById('betaAnalysisFilters');
  if (!el) return;
  if (!state.runs.length) {
    el.innerHTML = '';
    return;
  }
  const f = state.f;
  const versions = knownVersions();
  const latest = versions[versions.length - 1] || '';
  const versionOptions = [
    ['latest', latest ? `Latest (${latest})` : 'Latest'],
    ['all', 'All versions'],
    ...[...versions].reverse().map((v) => [v, `v${v}`]),
  ];
  if (f.version !== 'latest' && f.version !== 'all' && !versions.includes(f.version)) versionOptions.push([f.version, `v${f.version}`]);
  const current = resolvedVersion();
  const compareOptions = [['', 'Nothing'], ...[...versions].reverse().filter((v) => v !== current).map((v) => [v, `v${v}`])];
  const players = buildPlayerRoster(baseRuns(), { wavesPerGroup: wavesPerGroup() })
    .sort((a, b) => a.name.localeCompare(b.name));
  el.innerHTML = `
    <div class="beta-filter-group">
      ${selectHtml('version', 'Version', f.version, versionOptions)}
      ${selectHtml('compare', 'Compare to', current ? f.compare : '', compareOptions, { disabled: !current || versions.length < 2, title: 'Show changes against another version' })}
      ${selectHtml('difficulty', 'Difficulty', f.difficulty, [['all', 'All'], ...['easy', 'medium', 'hard', 'expert', 'hellfire'].map((id) => [id, difficultyLabel(id)])])}
      ${selectHtml('mode', 'Mode', f.mode, [['all', 'All'], ['campaign', 'Campaign'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['scenario', 'Scenario']])}
      ${selectHtml('outcome', 'Ending', f.outcome, [['all', 'Any'], ['game_over', 'Died'], ['victory', 'Won'], ['abandon', 'Quit']])}
      ${selectHtml('player', 'Player', f.player, [['all', 'Everyone'], ...players.map((p) => [p.id, `${p.name} (${p.count})`])])}
      ${selectHtml('since', 'Since', f.since, [['all', 'All time'], ['1', 'Today'], ['7', '7 days'], ['30', '30 days']])}
    </div>
    <div class="beta-filter-group beta-filter-group--toggles">
      ${toggleHtml('includeDebug', 'Debug runs', f.includeDebug, 'Include runs where debug mode was on at any point')}
      ${toggleHtml('firstOnly', 'First attempts only', f.firstOnly, 'Hide runs continued from a save after a death')}
      ${toggleHtml('hideMine', 'Hide my runs', f.hideMine, 'Hide runs and reports from this browser')}
    </div>
  `;
}

function renderTabs() {
  document.querySelectorAll('#betaAnalysisModal [data-beta-tab]').forEach((btn) => {
    const on = btn.dataset.betaTab === state.tab;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    const badge = btn.querySelector('.beta-tab-badge');
    if (badge && btn.dataset.betaTab === 'feedback') {
      const open = state.loaded || state.sample ? visibleFeedback().filter((item) => item.status === 'open').length : 0;
      badge.textContent = open ? String(open) : '';
      badge.hidden = !open;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Charts                                                               */
/* ------------------------------------------------------------------ */

/** SVG width in CSS pixels for a chart filling `fraction` of the body, so labels keep their real size. */
function chartWidth(fraction, inset = 34) {
  const body = document.getElementById('betaAnalysisBody');
  const full = (body?.clientWidth || 1200) - 8;
  const share = full < 1200 ? 1 : fraction;
  return Math.max(320, Math.round(full * share - inset));
}

function survivalSvg(report, compare, { height = 230, focusGroup = null, width = 760 } = {}) {
  const groups = report.groups;
  if (!report.n || !groups.length) return '<div class="beta-empty-chart">No runs to chart.</div>';
  const maxG = Math.max(groups.length, compare?.report?.groups?.length || 0, 2);
  const W = width;
  const H = height;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const step = plotW / maxG;
  const cx = (g) => padL + (g - 0.5) * step;
  const y = (p) => padT + (1 - Math.max(0, Math.min(1, p))) * plotH;
  const barW = Math.max(4, Math.min(22, step * 0.42));

  const grid = [0, 0.25, 0.5, 0.75, 1].map((p) => `
    <line x1="${padL}" x2="${W - padR}" y1="${y(p)}" y2="${y(p)}" class="beta-svg-grid"/>
    <text x="${padL - 8}" y="${y(p) + 4}" class="beta-svg-axis" text-anchor="end">${Math.round(p * 100)}%</text>`).join('');

  const tickEvery = maxG > 24 ? 3 : maxG > 14 ? 2 : 1;
  const ticks = [];
  for (let g = 1; g <= maxG; g++) {
    if ((g - 1) % tickEvery !== 0 && g !== maxG) continue;
    ticks.push(`<text x="${cx(g)}" y="${H - padB + 18}" class="beta-svg-axis" text-anchor="middle">${g}</text>`);
  }

  const bars = groups.map((group) => {
    const deathH = (group.deathPct || 0) * plotH;
    const quitH = (group.quitPct || 0) * plotH;
    const x0 = cx(group.group) - barW / 2;
    const base = padT + plotH;
    return `
      <rect x="${x0}" y="${base - deathH}" width="${barW}" height="${deathH}" rx="2" class="beta-svg-death"/>
      <rect x="${x0}" y="${base - deathH - quitH}" width="${barW}" height="${quitH}" rx="2" class="beta-svg-quit"/>`;
  }).join('');

  const line = (rows, cls) => {
    const pts = rows.filter((row) => row.reachedPct != null).map((row) => [cx(row.group), y(row.reachedPct)]);
    if (!pts.length) return '';
    const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
    return `<path d="${d}" class="${cls}"/>`;
  };
  const area = (() => {
    const pts = groups.map((row) => [cx(row.group), y(row.reachedPct ?? 0)]);
    if (!pts.length) return '';
    const d = `M${pts[0][0]},${padT + plotH} ${pts.map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`).join(' ')} L${pts[pts.length - 1][0]},${padT + plotH} Z`;
    return `<path d="${d}" class="beta-svg-area"/>`;
  })();
  const dots = groups.map((row) => `<circle cx="${cx(row.group)}" cy="${y(row.reachedPct ?? 0)}" r="${row.group === focusGroup ? 5.5 : 3.2}" class="beta-svg-dot${row.group === focusGroup ? ' is-focus' : ''}"/>`).join('');
  const hits = groups.map((row) => {
    const tip = [
      labelGroup(row.group),
      `${formatPct(row.reachedPct)} of runs got here (${row.reached})`,
      `${row.died} died here (${formatPct(row.deathPct)})`,
      `${row.quit} quit here (${formatPct(row.quitPct)})`,
    ].join('\n');
    return `<rect x="${cx(row.group) - step / 2}" y="${padT}" width="${step}" height="${plotH}" class="beta-svg-hit${row.group === focusGroup ? ' is-focus' : ''}" data-action="focus-group" data-group="${row.group}"><title>${escapeHtml(tip)}</title></rect>`;
  }).join('');

  return `
    <svg class="beta-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Survival by wave group">
      <defs>
        <linearGradient id="betaAreaGrad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="rgba(79,179,255,0.45)"/>
          <stop offset="100%" stop-color="rgba(79,179,255,0.02)"/>
        </linearGradient>
      </defs>
      ${grid}
      ${area}
      ${bars}
      ${compare?.report?.n ? line(compare.report.groups, 'beta-svg-line beta-svg-line--compare') : ''}
      ${line(groups, 'beta-svg-line')}
      ${dots}
      ${ticks.join('')}
      <text x="${padL + plotW / 2}" y="${H - 2}" class="beta-svg-axis beta-svg-axis--title" text-anchor="middle">Wave group</text>
      ${hits}
    </svg>
    <div class="beta-legend">
      <span><i class="beta-legend-line"></i>Still alive</span>
      <span><i class="beta-legend-swatch is-death"></i>Died in group</span>
      <span><i class="beta-legend-swatch is-quit"></i>Quit in group</span>
      ${compare?.report?.n ? `<span><i class="beta-legend-line is-compare"></i>v${escapeHtml(compare.version)}</span>` : ''}
    </div>`;
}

function starColor(row) {
  if (row.perfect) return '#5fd4ff';
  if (row.stars == null) return 'rgba(255,255,255,0.25)';
  return ['#e5484d', '#ff8a3d', '#f5c542', '#9be15d'][Math.max(0, Math.min(3, row.stars))];
}

function timelineSvg(run) {
  const rows = [...(run?.analysis?.waves || [])].sort((a, b) => a.wave - b.wave);
  const per = wavesPerGroup();
  const endSlot = runEndSlot(run, per);
  const slots = Math.max(endSlot + 1, rows.length, 1);
  const panel = document.getElementById('betaRunDetail');
  const W = Math.max(300, (panel?.clientWidth || 760) - 34);
  const H = 150;
  const padL = 8;
  const padR = 8;
  const padT = 18;
  const padB = 22;
  const plotH = H - padT - padB;
  const step = (W - padL - padR) / slots;
  const maxGrove = Math.max(1, ...rows.map((row) => Number(row.grove) || 0));
  const bars = rows.map((row) => {
    const slot = (row.g - 1) * per + (row.w - 1);
    const h = Math.max(2, ((Number(row.grove) || 0) / maxGrove) * plotH);
    const x = padL + slot * step + step * 0.12;
    const tip = `Wave ${row.g}-${row.w}\nGrove damage ${formatNum(row.grove)}\nTower damage ${formatNum(row.towers)}\n${row.perfect ? 'Perfect' : row.stars == null ? 'No stars recorded' : `${row.stars} star${row.stars === 1 ? '' : 's'}`}${row.lost ? `\n${row.lost} tower${row.lost === 1 ? '' : 's'} lost` : ''}`;
    const lost = row.lost ? `<circle cx="${x + step * 0.38}" cy="${padT + plotH - h - 6}" r="3" class="beta-svg-lost"/>` : '';
    return `<rect x="${x}" y="${padT + plotH - h}" width="${Math.max(1.5, step * 0.76)}" height="${h}" rx="1.5" fill="${starColor(row)}"><title>${escapeHtml(tip)}</title></rect>${lost}`;
  }).join('');
  const seps = [];
  const groupCount = Math.ceil(slots / per);
  for (let g = 1; g <= groupCount; g++) {
    const x = padL + (g - 1) * per * step;
    if (g > 1) seps.push(`<line x1="${x}" x2="${x}" y1="${padT - 6}" y2="${padT + plotH}" class="beta-svg-sep"/>`);
    if (groupCount <= 24 || g % 2 === 1) {
      seps.push(`<text x="${(x + Math.min(x + per * step, W - padR)) / 2}" y="${H - 6}" class="beta-svg-axis" text-anchor="middle">${g}</text>`);
    }
  }
  const endX = padL + endSlot * step + step / 2;
  const cls = outcomeClass(run);
  const end = cls === 'won' ? '' : `
    <line x1="${endX}" x2="${endX}" y1="${padT - 8}" y2="${padT + plotH}" class="beta-svg-end beta-svg-end--${cls}"/>
    <text x="${Math.min(W - 30, Math.max(30, endX))}" y="${padT - 8}" class="beta-svg-end-label beta-svg-end-label--${cls}" text-anchor="middle">${escapeHtml(outcomeLabel(run))} ${escapeHtml(endText(run))}</text>`;
  return `
    <svg class="beta-svg beta-svg--timeline" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Grove damage per wave">
      <line x1="${padL}" x2="${W - padR}" y1="${padT + plotH}" y2="${padT + plotH}" class="beta-svg-grid"/>
      ${seps.join('')}
      ${bars}
      ${end}
    </svg>
    <div class="beta-legend">
      <span>Bar height is grove damage per wave</span>
      <span><i class="beta-legend-swatch" style="background:#5fd4ff"></i>Perfect</span>
      <span><i class="beta-legend-swatch" style="background:#9be15d"></i>3★</span>
      <span><i class="beta-legend-swatch" style="background:#f5c542"></i>2★</span>
      <span><i class="beta-legend-swatch" style="background:#ff8a3d"></i>1★</span>
      <span><i class="beta-legend-swatch" style="background:#e5484d"></i>0★</span>
      <span><i class="beta-legend-dot"></i>Tower lost</span>
    </div>`;
}

function fireBars(burning, total) {
  const rows = Object.entries(burning || {}).sort((a, b) => b[1] - a[1]);
  if (!rows.length || !total) return '<p class="beta-muted">Nothing recorded.</p>';
  const stacked = rows.map(([type, count]) => `<span style="width:${((count / total) * 100).toFixed(2)}%;background:${FIRE_COLORS[type] || '#888'}" title="${escapeHtml(`${titleCase(type)}: ${count}`)}"></span>`).join('');
  const legend = rows.map(([type, count]) => `<span><i class="beta-legend-swatch" style="background:${FIRE_COLORS[type] || '#888'}"></i>${escapeHtml(titleCase(type))} <b>${formatPct(count / total)}</b></span>`).join('');
  return `<div class="beta-stack">${stacked}</div><div class="beta-legend beta-legend--wrap">${legend}</div>`;
}

/* ------------------------------------------------------------------ */
/* Overview                                                             */
/* ------------------------------------------------------------------ */

function delta(current, previous, { invert = false, pct = false, suffix = '' } = {}) {
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous)) return '';
  const diff = current - previous;
  if (Math.abs(diff) < (pct ? 0.005 : 0.5)) return '<span class="beta-delta is-flat">±0</span>';
  const better = invert ? diff < 0 : diff > 0;
  const text = pct ? `${diff > 0 ? '+' : ''}${Math.round(diff * 100)} pts` : `${diff > 0 ? '+' : ''}${Math.round(diff)}${suffix}`;
  return `<span class="beta-delta ${better ? 'is-good' : 'is-bad'}">${diff > 0 ? '▲' : '▼'} ${text}</span>`;
}

function kpi(label, value, sub, extra = '', tone = '') {
  return `<div class="beta-kpi${tone ? ` beta-kpi--${tone}` : ''}">
    <div class="beta-kpi-label">${escapeHtml(label)}</div>
    <div class="beta-kpi-value">${value}</div>
    <div class="beta-kpi-sub">${sub || '&nbsp;'}${extra ? ` ${extra}` : ''}</div>
  </div>`;
}

function kpiStrip(report, compare) {
  const prev = compare?.report?.n ? compare.report : null;
  const endGroup = report.medianFurthest == null ? null : Math.floor(report.medianFurthest / wavesPerGroup()) + 1;
  return `<div class="beta-kpis">
    ${kpi('Runs', formatNum(report.n), `${report.uniquePlayers} player${report.uniquePlayers === 1 ? '' : 's'}`, prev ? `<span class="beta-delta is-flat">v${escapeHtml(compare.version)}: ${prev.n}</span>` : '')}
    ${kpi('Typical run ends', escapeHtml(report.medianFurthestLabel), endGroup ? escapeHtml(groupName(endGroup)) : '', prev ? delta(report.medianFurthest, prev.medianFurthest, { suffix: ' waves' }) : '', 'water')}
    ${kpi('Died', formatPct(report.deathPct), `${report.deaths} runs`, prev ? delta(report.deathPct, prev.deathPct, { invert: true, pct: true }) : '', 'fire')}
    ${kpi('Beat campaign', formatPct(report.victoryPct), `${report.victories} runs`, prev ? delta(report.victoryPct, prev.victoryPct, { pct: true }) : '', 'grove')}
    ${kpi('Quit', formatPct(report.abandonPct), `${report.abandons} runs`, prev ? delta(report.abandonPct, prev.abandonPct, { invert: true, pct: true }) : '', 'amber')}
    ${kpi('Typical length', formatDuration(report.medianDurationMs), `${report.medianWavesCleared == null ? '—' : Math.round(report.medianWavesCleared)} waves cleared`)}
    ${kpi('Typical stars', report.medianStars == null ? '—' : formatNum(report.medianStars), `score ${report.medianScore == null ? '—' : compactNumber(report.medianScore)}`, '', 'gold')}
  </div>`;
}

const TONE_HEADINGS = {
  bad: ['Needs attention', 'Problems players are hitting right now'],
  warn: ['Worth a look', 'Patterns that could turn into problems'],
  good: ['Working well', 'Keep these, and do more like them'],
  info: ['Notes', 'Context that helps read the rest'],
};

function insightCard(item, index) {
  const clickable = item.target ? ` data-action="insight" data-index="${index}" role="button" tabindex="0"` : '';
  return `<div class="beta-insight beta-insight--${item.tone}${item.target ? ' is-link' : ''}"${clickable}>
    <div class="beta-insight-main">
      <div class="beta-insight-cat">${escapeHtml(item.category)}</div>
      <div class="beta-insight-title">${escapeHtml(item.title)}</div>
      <div class="beta-insight-detail">${escapeHtml(item.detail)}</div>
    </div>
    ${item.metric ? `<div class="beta-insight-metric"><b>${escapeHtml(item.metric)}</b>${item.metricLabel ? `<span>${escapeHtml(item.metricLabel)}</span>` : ''}</div>` : ''}
    ${item.target ? '<span class="beta-insight-go" aria-hidden="true">›</span>' : ''}
  </div>`;
}

function insightsHtml(insights) {
  if (!insights.length) return '';
  const groups = ['bad', 'warn', 'good', 'info'];
  return groups.map((tone) => {
    const items = insights.map((item, index) => [item, index]).filter(([item]) => item.tone === tone);
    if (!items.length) return '';
    const [title, sub] = TONE_HEADINGS[tone];
    return `<section class="beta-insight-group">
      <h3 class="beta-h3 beta-h3--${tone}">${title}<span class="beta-count">${items.length}</span><small>${sub}</small></h3>
      ${items.map(([item, index]) => insightCard(item, index)).join('')}
    </section>`;
  }).join('');
}

function endingsByGroupHtml(report) {
  const rows = report.groups.filter((group) => group.died || group.quit);
  if (!rows.length) return '<p class="beta-muted">No deaths or quits in this view.</p>';
  const top = [...rows].sort((a, b) => (b.died + b.quit) - (a.died + a.quit)).slice(0, 6);
  const max = Math.max(1, ...top.map((group) => group.died + group.quit));
  return `<div class="beta-endings">${top.map((group) => `
    <button type="button" class="beta-ending" data-action="focus-group" data-group="${group.group}" title="${escapeHtml(labelGroup(group.group))}">
      <span class="beta-ending-label"><b>${group.group}</b>${escapeHtml(groupName(group.group))}</span>
      <span class="beta-ending-bar">
        <span class="is-death" style="width:${(group.died / max) * 100}%"></span><span class="is-quit" style="width:${(group.quit / max) * 100}%"></span>
      </span>
      <span class="beta-ending-num">${group.died}<small>died</small> ${group.quit}<small>quit</small></span>
    </button>`).join('')}</div>`;
}

function guideHtml() {
  return `
    <details class="beta-guide">
      <summary>How to read this dashboard</summary>
      <div class="beta-guide-body">
        <div>
          <h4>A balance pass that stays honest</h4>
          <ol>
            <li>Pick one version and one difficulty. Leave Version on Latest after a patch so old runs do not dilute new numbers.</li>
            <li>Check the sample. Under ${BETA_MIN_SAMPLE} runs, write the hint down and wait.</li>
            <li>Read Needs attention, then open the Waves tab on that group. Open two or three runs that died there before changing numbers. A brutal seed is not the same problem as a wave that kills every build.</li>
            <li>If one player is a big share of the runs, their habits are not the player base.</li>
            <li>Quits without a grove death are not difficulty. People leave when they are bored, lost in the UI, or done for the night.</li>
            <li>After a patch, set Compare to the previous version. You want runs to end later without groups turning into free Perfects.</li>
          </ol>
        </div>
        <div>
          <h4>How flags are chosen</h4>
          <ul>
            <li><b>Wall</b>: at least ${formatPct(BETA_WALL_DEATH_RATE)} of runs that reached a group died in it (with ${BETA_MIN_SAMPLE}+ reaches).</li>
            <li><b>Spike</b>: at least ${formatPct(BETA_WAVE_DEATH_SPIKE)} of runs that reached one wave died on it.</li>
            <li><b>Too easy</b>: ${formatPct(BETA_EASY_GROUP_PERFECT)}+ of clears were Perfect on every wave, or one wave is Perfect ${formatPct(BETA_EASY_WAVE_PERFECT)}+ of the time.</li>
            <li><b>Quit hotspot</b>: ${formatPct(BETA_QUIT_HOTSPOT)}+ of runs that reached a group quit there.</li>
            <li><b>Ignored</b>: used in under ${formatPct(BETA_RARE_ADOPTION)} of runs that had it unlocked (by run level and meta unlocks).</li>
            <li><b>Dominant</b>: one tower is ${formatPct(BETA_DOMINANT_SHARE)}+ of every tower placed. <b>Fragile</b>: ${formatPct(BETA_FRAGILE_LOSS_RATE)}+ of placed towers of a type were destroyed.</li>
            <li><b>Goes further / trap</b>: among runs still alive at the group where a feature is usually first used, those who had used it vs those who had not. Shown only when the gap is at least one group and passes a significance test (z ≥ ${BETA_LIFT_Z}).</li>
            <li><b>Hoarding</b>: ${formatPct(BETA_HOARD_RATE)}+ of deaths still had a consumable in inventory.</li>
            <li><b>New vs experienced</b>: new means meta progress under group ${BETA_NEW_PLAYER_META} when the run started.</li>
          </ul>
        </div>
        <div>
          <h4>What gets stored</h4>
          <p>Every non-tutorial run that ends in a grove death, a campaign victory, or a quit after real progress. Closing the tab sends a short copy. Each run keeps player name, rough location, IP, browser, system, device, screen, difficulty, version, seed, mode, how far they got, stars, per-wave grove and tower damage, towers lost, and the run log. Newer runs also keep what towers, items, power-ups, and pickups were used, the loadout and unspent inventory at the end, and what was burning when the run ended.</p>
          <p>Feedback sent from the game lands in the Feedback tab with a save snapshot when it is small enough. Reports still go to email too.</p>
          <p>This reads the live database through <code>api/beta.php</code>, so it works from any machine. Deletes are permanent.</p>
        </div>
      </div>
    </details>`;
}

function renderOverview() {
  const { report, compare, insights } = derive();
  if (!report.n) return emptyViewHtml();
  return `
    ${kpiStrip(report, compare)}
    <div class="beta-overview">
      <div class="beta-overview-main">${insightsHtml(insights)}</div>
      <aside class="beta-overview-side">
        <div class="beta-card">
          <h3 class="beta-h3">Where runs end<small>Share of runs still going at each group. Click a group to open it.</small></h3>
          ${survivalSvg(report, compare, { height: 220, width: Math.max(326, chartWidth(0.34)) })}
        </div>
        <div class="beta-card">
          <h3 class="beta-h3">Most endings<small>Groups where the most runs stopped</small></h3>
          ${endingsByGroupHtml(report)}
        </div>
      </aside>
    </div>
    ${guideHtml()}`;
}

function emptyViewHtml() {
  if (!state.runs.length && !state.sample) {
    return `<div class="beta-empty">
      <img src="${escapeHtml(assetUrl('assets/images/misc/feedback.png'))}" alt="" class="beta-empty-art" onerror="this.remove()">
      <h3>No runs yet</h3>
      <p>Runs upload here the moment a player dies, wins, or quits after real progress. Feedback from the in-game form lands in the Feedback tab.</p>
      <p>Want to see how this will look once people play? Load a set of made-up runs. Nothing is uploaded.</p>
      <div class="beta-empty-actions">
        <button type="button" class="beta-btn beta-btn--primary" data-action="sample-on">Preview with sample data</button>
        <button type="button" class="beta-btn" data-action="refresh">Check again</button>
      </div>
    </div>`;
  }
  return `<div class="beta-empty">
    <h3>No runs match these filters</h3>
    <p>${escapeHtml(filterSummary())}</p>
    <div class="beta-empty-actions"><button type="button" class="beta-btn beta-btn--primary" data-action="reset-filters">Reset filters</button></div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Waves                                                                */
/* ------------------------------------------------------------------ */

const HEAT_METRICS = [
  ['deaths', 'Deaths'],
  ['quits', 'Quits'],
  ['perfect', 'Perfect'],
  ['stars', 'Avg stars'],
  ['grove', 'Grove damage'],
];

function heatStyle(cell, metric, maxGrove) {
  let t = 0;
  let rgb = '255,107,53';
  if (metric === 'deaths') {
    t = cell.deathPct == null ? 0 : Math.min(1, cell.deathPct / 0.35);
    rgb = '232,69,69';
  } else if (metric === 'quits') {
    t = cell.quitPct == null ? 0 : Math.min(1, cell.quitPct / 0.2);
    rgb = '245,166,35';
  } else if (metric === 'perfect') {
    t = cell.perfectPct == null ? 0 : Math.min(1, cell.perfectPct / 0.8);
    rgb = '79,195,255';
  } else if (metric === 'stars') {
    t = cell.avgStars == null ? 0 : Math.min(1, cell.avgStars / 3);
    rgb = '245,197,66';
  } else if (metric === 'grove') {
    t = cell.medianGrove == null || !maxGrove ? 0 : Math.min(1, cell.medianGrove / maxGrove);
    rgb = '255,138,61';
  }
  const alpha = 0.06 + t * 0.8;
  return `background:rgba(${rgb},${alpha.toFixed(3)});${t > 0.55 ? 'color:#fff;' : ''}`;
}

function heatCellText(cell, metric) {
  if (!cell.reached) return ['—', ''];
  if (metric === 'deaths') return [String(cell.died), cell.deathPct == null ? '' : formatPct(cell.deathPct)];
  if (metric === 'quits') return [String(cell.quit), cell.quitPct == null ? '' : formatPct(cell.quitPct)];
  if (metric === 'perfect') return [cell.perfectPct == null ? '—' : formatPct(cell.perfectPct), `${cell.perfect}/${cell.rated}`];
  if (metric === 'stars') return [cell.avgStars == null ? '—' : cell.avgStars.toFixed(1), `${cell.rated} rated`];
  if (metric === 'grove') return [cell.medianGrove == null ? '—' : compactNumber(cell.medianGrove), 'median'];
  return ['', ''];
}

function heatmapHtml(report) {
  const per = wavesPerGroup();
  const metric = state.heatMetric;
  const maxGrove = Math.max(0, ...report.waves.map((cell) => cell.medianGrove || 0));
  const head = Array.from({ length: per }, (_, i) => `<div class="beta-heat-head">Wave ${i + 1}</div>`).join('');
  const rows = report.groups.map((group) => {
    const cells = report.waves.filter((cell) => cell.group === group.group);
    const focusRow = state.focusGroup === group.group;
    const tds = cells.map((cell) => {
      const [big, small] = heatCellText(cell, metric);
      const thin = cell.reached < 5;
      const focus = focusRow && state.focusWave === cell.wave;
      const tip = [
        `Wave ${cell.group}-${cell.wave}`,
        `${cell.reached} reached, ${cell.died} died, ${cell.quit} quit`,
        `${cell.perfect} Perfect of ${cell.rated} rated clears`,
        cell.medianGrove == null ? '' : `Median grove damage ${formatNum(cell.medianGrove)}`,
        thin ? 'Fewer than 5 runs: treat as a hint' : '',
      ].filter(Boolean).join('\n');
      return `<button type="button" class="beta-heat-cell${thin ? ' is-thin' : ''}${focus ? ' is-focus' : ''}" style="${heatStyle(cell, metric, maxGrove)}" data-action="focus-group" data-group="${cell.group}" data-wave="${cell.wave}" title="${escapeHtml(tip)}"><b>${escapeHtml(big)}</b><small>${escapeHtml(small)}</small></button>`;
    }).join('');
    const flag = groupFlag(group);
    return `<div class="beta-heat-row${focusRow ? ' is-focus' : ''}">
      <button type="button" class="beta-heat-label" data-action="focus-group" data-group="${group.group}">
        <span class="beta-heat-num">${group.group}</span>
        <span class="beta-heat-name">${escapeHtml(groupName(group.group) || `Group ${group.group}`)}${bossName(group.group) ? `<small>${escapeHtml(bossName(group.group))}</small>` : ''}</span>
        ${flag}
      </button>
      ${tds}
      <div class="beta-heat-sum">
        <span title="Runs that reached this group">${group.reached}<small>reached</small></span>
        <span class="${group.deathPct >= BETA_WALL_DEATH_RATE && group.reached >= BETA_MIN_SAMPLE ? 'is-bad' : ''}" title="Died in this group">${formatPct(group.deathPct)}<small>died</small></span>
        <span class="${group.quitPct >= BETA_QUIT_HOTSPOT && group.quit >= 3 ? 'is-warn' : ''}" title="Quit in this group">${formatPct(group.quitPct)}<small>quit</small></span>
      </div>
    </div>`;
  }).join('');
  return `<div class="beta-heat" style="--beta-waves:${per}">
    <div class="beta-heat-row beta-heat-row--head"><div class="beta-heat-head beta-heat-head--label">Group</div>${head}<div class="beta-heat-head">Group totals</div></div>
    ${rows}
  </div>`;
}

function groupFlag(group) {
  if (group.reached < BETA_MIN_SAMPLE) return '<span class="beta-flag">thin</span>';
  if (group.deathPct != null && group.deathPct >= BETA_WALL_DEATH_RATE) return '<span class="beta-flag beta-flag--bad">wall</span>';
  if (group.quit >= 3 && group.quitPct != null && group.quitPct >= BETA_QUIT_HOTSPOT) return '<span class="beta-flag beta-flag--warn">quits</span>';
  if (group.cleared >= BETA_MIN_SAMPLE && group.perfectPct != null && group.perfectPct >= BETA_EASY_GROUP_PERFECT) {
    return '<span class="beta-flag beta-flag--water">easy</span>';
  }
  return '';
}

function runMiniRow(run) {
  return `<button type="button" class="beta-mini-run" data-action="open-run" data-run="${escapeHtml(run.runId)}">
    <span class="beta-pill beta-pill--${outcomeClass(run)}">${escapeHtml(outcomeLabel(run))} ${escapeHtml(endText(run))}</span>
    <span class="beta-mini-run-name">${escapeHtml(run.playerName || 'Player')}</span>
    <span class="beta-mini-run-meta">${escapeHtml(difficultyLabel(run.difficulty))} · ${escapeHtml(formatAgo(run.endedAt))}</span>
  </button>`;
}

function waveDrawerHtml() {
  const g = state.focusGroup;
  if (!g) {
    return `<div class="beta-drawer-empty">
      <h4>Pick a group or wave</h4>
      <p>Click any row or cell to see who ended there, what was burning, what they were still holding, and what players said about it.</p>
    </div>`;
  }
  const { report, runs, feedback } = derive();
  const group = report.groups.find((row) => row.group === g);
  if (!group) return '<div class="beta-drawer-empty"><p>No data for that group in this view.</p></div>';
  const w = state.focusWave;
  const cell = w ? report.waves.find((row) => row.group === g && row.wave === w) : null;
  const ended = runs.filter((run) => (Number(run.finalWaveGroup) || 0) === g && (!w || (Number(run.finalWaveInGroup) || 0) === w));
  const deaths = ended.filter((run) => run.outcome === 'game_over');
  const burning = {};
  let burningTotal = 0;
  for (const run of deaths) {
    for (const [type, count] of Object.entries(run.analysis?.end?.burning || {})) {
      burning[type] = (burning[type] || 0) + count;
      burningTotal += count;
    }
  }
  const withLoadout = deaths.filter((run) => run.analysis?.loadout);
  const holding = withLoadout.length
    ? Object.keys(UNSPENT_LABELS).map((key) => {
      const values = withLoadout.map((run) => Number(run.analysis.loadout.unspent?.[key]) || 0);
      return { key, share: values.filter((v) => v > 0).length / values.length, med: median(values) };
    }).filter((row) => row.share > 0).sort((a, b) => b.share - a.share).slice(0, 6)
    : [];
  const towers = {};
  for (const run of deaths) {
    for (const [type, count] of Object.entries(run.analysis?.loadout?.towerCounts || {})) towers[type] = (towers[type] || 0) + count;
  }
  const towerRows = Object.entries(towers).sort((a, b) => b[1] - a[1]);
  const notes = feedback.filter((item) => Number(item.waveGroup) === g && (!w || Number(item.waveInGroup) === w));
  const waveRows = report.waves.filter((row) => row.group === g).map((row) => `
    <tr class="${row.wave === w ? 'is-focus' : ''}" data-action="focus-group" data-group="${g}" data-wave="${row.wave}">
      <td>${g}-${row.wave}</td><td>${row.reached}</td><td>${row.died}</td><td>${formatPct(row.deathPct)}</td><td>${row.quit}</td><td>${formatPct(row.perfectPct)}</td><td>${row.avgStars == null ? '—' : row.avgStars.toFixed(1)}</td>
    </tr>`).join('');
  const focusStats = cell || group;
  return `
    <div class="beta-drawer-head">
      <div>
        <div class="beta-drawer-kicker">${w ? `Wave ${g}-${w}` : `Group ${g}`}${bossName(g) ? ` · Boss: ${escapeHtml(bossName(g))}` : ''}</div>
        <h3 class="beta-drawer-title">${escapeHtml(groupName(g) || `Group ${g}`)}</h3>
      </div>
      <button type="button" class="beta-icon-btn" data-action="close-focus" aria-label="Close">Close</button>
    </div>
    <div class="beta-mini-kpis">
      <div><b>${focusStats.reached}</b><span>reached</span></div>
      <div class="is-fire"><b>${formatPct(focusStats.deathPct)}</b><span>${focusStats.died} died</span></div>
      <div class="is-amber"><b>${formatPct(focusStats.quitPct)}</b><span>${focusStats.quit} quit</span></div>
      <div class="is-water"><b>${formatPct(focusStats.perfectPct)}</b><span>${cell ? 'Perfect' : 'all Perfect'}</span></div>
      <div><b>${focusStats.medianGrove == null ? '—' : compactNumber(focusStats.medianGrove)}</b><span>grove dmg</span></div>
      <div><b>${cell ? (cell.avgLost == null ? '—' : cell.avgLost.toFixed(1)) : (group.avgTowersLost == null ? '—' : group.avgTowersLost.toFixed(1))}</b><span>towers lost</span></div>
    </div>
    <h4 class="beta-h4">Waves in this group</h4>
    <table class="beta-table beta-table--compact beta-table--click"><thead><tr><th>Wave</th><th>Reached</th><th>Died</th><th>Death</th><th>Quit</th><th>Perfect</th><th>Stars</th></tr></thead><tbody>${waveRows}</tbody></table>
    <h4 class="beta-h4">Burning when they died <small>${deaths.length} death${deaths.length === 1 ? '' : 's'}</small></h4>
    ${fireBars(burning, burningTotal)}
    <h4 class="beta-h4">Towers on the map at death</h4>
    ${towerRows.length ? `<div class="beta-chips">${towerRows.map(([type, count]) => `<span class="beta-chip-icon">${iconHtml('towers', type)}${escapeHtml(labelFeature('towers', type))}<b>${(count / Math.max(1, deaths.length)).toFixed(1)}</b></span>`).join('')}</div><p class="beta-muted">Average per death.</p>` : '<p class="beta-muted">No loadout data for these deaths.</p>'}
    <h4 class="beta-h4">Still holding at death</h4>
    ${holding.length ? `<div class="beta-chips">${holding.map((row) => `<span class="beta-chip-icon">${iconHtml('unspent', row.key)}${escapeHtml(UNSPENT_LABELS[row.key])}<b>${formatPct(row.share)}</b></span>`).join('')}</div>` : '<p class="beta-muted">Nothing recorded.</p>'}
    <h4 class="beta-h4">Runs that ended here <small>${ended.length}</small></h4>
    ${ended.length ? `<div class="beta-mini-runs">${ended.slice(0, 30).map(runMiniRow).join('')}</div>${ended.length > 30 ? `<p class="beta-muted">${ended.length - 30} more in the Runs tab.</p>` : ''}` : '<p class="beta-muted">No runs ended here.</p>'}
    <h4 class="beta-h4">Feedback from here <small>${notes.length}</small></h4>
    ${notes.length ? notes.slice(0, 8).map((item) => `<div class="beta-quote beta-quote--${escapeHtml(item.kind)}">"${escapeHtml(item.message)}"<span>${escapeHtml(item.playerName)} · ${escapeHtml(formatAgo(item.createdAt))}</span></div>`).join('') : '<p class="beta-muted">No reports from this stretch.</p>'}
  `;
}

function renderWaves() {
  const { report, compare } = derive();
  if (!report.n) return emptyViewHtml();
  const metricBtns = HEAT_METRICS.map(([id, label]) => `<button type="button" class="beta-seg${state.heatMetric === id ? ' is-on' : ''}" data-action="heat-metric" data-metric="${id}">${label}</button>`).join('');
  return `
    <div class="beta-card">
      <h3 class="beta-h3">Survival by group<small>Line: share of runs still going. Bars: share of runs that reached a group and ended there.</small></h3>
      ${survivalSvg(report, compare, { height: 220, focusGroup: state.focusGroup, width: chartWidth(1) })}
    </div>
    <div class="beta-waves">
      <div class="beta-waves-main">
        <div class="beta-heat-toolbar">
          <h3 class="beta-h3">Every wave<small>Faded cells have fewer than 5 runs.</small></h3>
          <div class="beta-segs">${metricBtns}</div>
        </div>
        ${heatmapHtml(report)}
      </div>
      <aside class="beta-drawer" id="betaWaveDrawer">${waveDrawerHtml()}</aside>
    </div>`;
}

/* ------------------------------------------------------------------ */
/* Features                                                             */
/* ------------------------------------------------------------------ */

function liftHtml(row) {
  if (row.lift == null) return '<span class="beta-muted" title="Not enough runs on both sides yet">—</span>';
  const per = wavesPerGroup();
  const groups = row.lift / per;
  const strong = row.liftSignificant && Math.abs(row.lift) >= per;
  const cls = !strong ? 'is-flat' : row.lift > 0 ? 'is-good' : 'is-bad';
  const tip = `Runs alive at group ${row.landmark}: with it by then ended ~${slotText(row.reachWith)}, without ~${slotText(row.reachWithout)}. z = ${row.liftZ == null ? '—' : row.liftZ.toFixed(2)}${strong ? '' : ' (could be noise)'}`;
  return `<span class="beta-lift ${cls}" title="${escapeHtml(tip)}">${groups > 0 ? '+' : ''}${groups.toFixed(1)}<small>grp</small></span>`;
}

function featureFlags(section, row) {
  const flags = [];
  if (row.eligible >= BETA_MIN_SAMPLE && (row.adoption ?? 0) < BETA_RARE_ADOPTION) flags.push(['warn', row.users ? 'rare' : 'unused']);
  if (section === 'towers' && row.share != null && row.share >= BETA_DOMINANT_SHARE && row.total >= 20) flags.push(['warn', 'dominant']);
  if (section === 'towers' && row.total >= 10 && row.lossRate != null && row.lossRate >= BETA_FRAGILE_LOSS_RATE) flags.push(['bad', 'fragile']);
  if (row.liftSignificant && row.lift != null && Math.abs(row.lift) >= wavesPerGroup()) flags.push(row.lift > 0 ? ['good', 'helps'] : ['bad', 'trap']);
  return flags.map(([tone, text]) => `<span class="beta-flag beta-flag--${tone}">${text}</span>`).join('');
}

function unlockText(row, catalogItem) {
  const bits = [];
  if (catalogItem?.unlockLevel) bits.push(`Lv ${catalogItem.unlockLevel}`);
  if (catalogItem?.metaGroup) bits.push(`meta G${catalogItem.metaGroup}`);
  return bits.join(' · ');
}

function featureTable(sectionKey, title, rows, { usageSection, columns, note = '' }) {
  const catalog = featureCatalog()[usageSection] || [];
  const byKey = new Map(catalog.map((item) => [item.key, item]));
  const focusKey = state.featureScroll === `${sectionKey}:` ? '' : state.featureScroll.split(':')[1];
  const head = columns.map((col) => `<div class="beta-ft-h${col.align === 'left' ? ' is-left' : ''}" title="${escapeHtml(col.tip || '')}">${escapeHtml(col.label)}</div>`).join('');
  const body = rows.length ? rows.map((row) => {
    const unlock = unlockText(row, byKey.get(row.key));
    return `<div class="beta-ft-row${row.key === focusKey ? ' is-focus' : ''}">
      <div class="beta-ft-name">${iconHtml(usageSection, row.key)}<span class="beta-ft-label"><b>${escapeHtml(labelFeature(usageSection, row.key))}</b><small>${escapeHtml(unlock || ' ')}</small></span>${featureFlags(sectionKey, row)}</div>
      ${columns.slice(1).map((col) => `<div class="beta-ft-c">${col.render(row)}</div>`).join('')}
    </div>`;
  }).join('') : '<div class="beta-ft-empty">Nothing recorded yet.</div>';
  return `<section class="beta-card beta-ft" id="beta-feature-${sectionKey}" style="--beta-ft-cols:${columns.length - 1}">
    <h3 class="beta-h3">${escapeHtml(title)}${note ? `<small>${note}</small>` : ''}</h3>
    <div class="beta-ft-grid">
      <div class="beta-ft-row beta-ft-row--head">${head}</div>
      ${body}
    </div>
  </section>`;
}

const ADOPTION_COL = {
  label: 'Used in',
  tip: 'Share of runs that had it unlocked and used it at least once',
  render: (row) => `<span class="beta-cell-bar">${bar(row.adoption, (row.adoption ?? 0) < BETA_RARE_ADOPTION ? 'fire' : 'water')}<b>${formatPct(row.adoption)}</b><small>${row.users}/${row.eligible}</small></span>`,
};
const LIFT_COL = { label: 'With vs without', tip: 'How much further runs went when they used it early. Hover for detail.', render: liftHtml };
const FIRST_COL = { label: 'First used', tip: 'Median group of first use', render: (row) => (row.medianFirstGroup == null ? '—' : `G${Math.round(row.medianFirstGroup)}`) };

function renderFeatures() {
  const { features, runs } = derive();
  if (!runs.length) return emptyViewHtml();
  if (!features.runsWithUsage) {
    return `<div class="beta-empty"><h3>No usage data in this view yet</h3><p>Feature tracking starts with runs uploaded by this build. ${runs.length} older run${runs.length === 1 ? '' : 's'} in this view only have wave results.</p></div>`;
  }
  const nav = [
    ['towers', 'Towers'],
    ['powerUps', 'Power-ups'],
    ['shop', 'Shop items'],
    ['itemsPlaced', 'Placed items'],
    ['pickups', 'Pickups'],
    ['specialties', 'Specialties'],
    ['accolades', 'War Council Awards'],
    ['economy', 'End of run'],
    ['mechanics', 'Mechanics'],
  ].map(([id, label]) => `<button type="button" class="beta-seg" data-action="feature-nav" data-section="${id}">${label}</button>`).join('');
  const towerCols = [
    { label: 'Tower', align: 'left' },
    ADOPTION_COL,
    { label: 'Share', tip: 'Share of every tower placed', render: (row) => `<span class="beta-cell-bar">${bar(row.share, row.share >= BETA_DOMINANT_SHARE ? 'amber' : 'grove')}<b>${formatPct(row.share)}</b></span>` },
    { label: 'Placed', tip: 'Total placements and per using run', render: (row) => `${formatNum(row.total)}<small>${row.perUser == null ? '' : `${row.perUser.toFixed(1)}/run`}</small>` },
    { label: 'Lost', tip: 'Destroyed per placed', render: (row) => `<span class="${row.lossRate >= BETA_FRAGILE_LOSS_RATE && row.total >= 10 ? 'is-bad' : ''}">${formatPct(row.lossRate)}</span><small>${row.lost} lost</small>` },
    { label: 'Upgrades', tip: 'Upgrades bought per placed tower', render: (row) => (row.upgradesPerTower == null ? '—' : row.upgradesPerTower.toFixed(1)) },
    FIRST_COL,
    LIFT_COL,
  ];
  const buyCols = (label) => [
    { label, align: 'left' },
    ADOPTION_COL,
    { label: 'Bought', tip: 'Total bought and per using run', render: (row) => `${formatNum(row.total)}<small>${row.perUser == null ? '' : `${row.perUser.toFixed(1)}/run`}</small>` },
    { label: 'Spend', tip: 'Total cash spent', render: (row) => (row.spend ? `$${compactNumber(row.spend)}` : '—') },
    FIRST_COL,
    LIFT_COL,
  ];
  const useCols = (label) => [
    { label, align: 'left' },
    ADOPTION_COL,
    { label: 'Total', render: (row) => `${formatNum(row.total)}<small>${row.perUser == null ? '' : `${row.perUser.toFixed(1)}/run`}</small>` },
    FIRST_COL,
    LIFT_COL,
  ];
  const specialties = features.specialties.map((row) => `
    <div class="beta-spec">
      ${iconHtml('specialties', row.key, 'beta-spec-icon')}
      <div><b>${escapeHtml(labelFeature('specialties', row.key))}</b><small>${escapeHtml(CONFIG.SPECIALTIES?.[row.key]?.summary || '')}</small></div>
      <div class="beta-spec-nums"><span><b>${formatPct(row.adoption)}</b>picked</span><span><b>${row.avgLevelWhenPicked == null ? '—' : row.avgLevelWhenPicked.toFixed(1)}</b>avg level</span></div>
    </div>`).join('');
  const accoladeBlurbs = {
    defender: 'Grove took no spread that group.',
    hunter: 'Flooded enough dungeon entrances.',
    protector: 'Every dig site survived at full health.',
  };
  const accoladeStat = (value, label) => `<span><b>${value}</b>${label}</span>`;
  const accolades = (features.accolades || []).map((row) => `
    <div class="beta-spec">
      ${iconHtml('accolades', row.key, 'beta-spec-icon')}
      <div><b>${escapeHtml(labelFeature('accolades', row.key))}</b><small>${escapeHtml(accoladeBlurbs[row.key] || '')}</small></div>
      <div class="beta-spec-nums">
        ${accoladeStat(formatPct(row.adoption), 'earned')}
        ${accoladeStat(row.avgEarned == null ? '—' : row.avgEarned.toFixed(1), 'avg earned')}
        ${accoladeStat(formatPct(row.redeemed), 'redeemed')}
        ${accoladeStat(row.avgSpent == null ? '—' : row.avgSpent.toFixed(1), 'avg spent')}
        ${accoladeStat(formatPct(row.holding), 'left over')}
        ${accoladeStat(row.avgHeld == null ? '—' : row.avgHeld.toFixed(1), 'avg left')}
        ${accoladeStat(row.avgStreaks == null ? '—' : row.avgStreaks.toFixed(1), 'streaks')}
        ${accoladeStat(row.avgStreak == null ? '—' : row.avgStreak.toFixed(1), 'avg length')}
        ${accoladeStat(row.avgBest == null ? '—' : `x${row.avgBest.toFixed(1)}`, 'avg best')}
        ${accoladeStat(row.maxStreak == null ? '—' : `x${row.maxStreak}`, 'highest')}
      </div>
    </div>`).join('');
  const unspentRows = features.unspent.filter((row) => row.holding).sort((a, b) => b.holding - a.holding);
  const unspent = unspentRows.map((row) => `
    <div class="beta-hold">
      ${iconHtml('unspent', row.key)}
      <span class="beta-hold-name">${escapeHtml(labelFeature('unspent', row.key))}</span>
      <span class="beta-cell-bar">${bar(row.holding, row.holding >= BETA_HOARD_RATE ? 'amber' : 'water')}<b>${formatPct(row.holding)}</b></span>
      <span class="beta-hold-med">${row.key === 'currency' ? `$${compactNumber(row.median)}` : row.avgWhenHolding == null ? '—' : row.avgWhenHolding.toFixed(1)}<small>${row.key === 'currency' ? 'median' : 'avg held'}</small></span>
    </div>`).join('');
  const burningTotal = features.killers.reduce((sum, row) => sum + row.count, 0);
  const mechanics = features.mechanics.map((row) => `
    <div class="beta-hold">
      <span class="beta-hold-name">${escapeHtml(labelFeature('mechanics', row.key))}</span>
      <span class="beta-cell-bar">${bar(row.adoption, 'grove')}<b>${formatPct(row.adoption)}</b></span>
      <span class="beta-hold-med">${row.avg == null ? '—' : row.avg.toFixed(1)}<small>avg / run</small></span>
    </div>`).join('');
  const kinds = Object.entries(features.upgradeKinds).sort((a, b) => b[1] - a[1]);
  const kindTotal = kinds.reduce((sum, [, n]) => sum + n, 0);
  return `
    <div class="beta-feature-nav"><span>${features.runsWithUsage} run${features.runsWithUsage === 1 ? '' : 's'} with usage data${features.runsWithoutUsage ? ` · ${features.runsWithoutUsage} older without` : ''}</span><div class="beta-segs">${nav}</div></div>
    ${featureTable('towers', 'Towers', features.towers, { usageSection: 'towersPlaced', columns: towerCols, note: 'Placed on the map. Unlock shown under each name.' })}
    ${featureTable('powerUps', 'Power-ups', features.powerUps, { usageSection: 'powerUps', columns: buyCols('Power-up') })}
    ${featureTable('shop', 'Shop items', features.shop, { usageSection: 'shop', columns: buyCols('Item') })}
    ${featureTable('itemsPlaced', 'Placed items', features.itemsPlaced, { usageSection: 'itemsPlaced', columns: useCols('Item'), note: 'Dropped onto the map from inventory' })}
    ${featureTable('pickups', 'Map pickups', features.pickups, { usageSection: 'pickups', columns: useCols('Pickup'), note: 'Collected with water during waves' })}
    <section class="beta-card" id="beta-feature-specialties">
      <h3 class="beta-h3">Specialties<small>Research paths at the end of the run</small></h3>
      <div class="beta-specs">${specialties}</div>
    </section>
    <section class="beta-card" id="beta-feature-accolades">
      <h3 class="beta-h3">War Council Awards<small>Defender, Hunter, and Protector awards earned this run, and how many were spent redeeming rewards. ${features.accolades?.[0]?.runs ? `${features.accolades[0].runs} runs recorded this.` : 'Not recorded on older runs.'}</small></h3>
      ${accolades ? `<div class="beta-specs beta-specs--three">${accolades}</div>` : '<p class="beta-muted">No War Council Awards data in this view yet.</p>'}
    </section>
    <section class="beta-card beta-split" id="beta-feature-economy">
      <div>
        <h3 class="beta-h3">Still holding at death<small>${features.deathsWithLoadout} deaths with inventory data</small></h3>
        ${unspent || '<p class="beta-muted">No deaths with inventory data.</p>'}
      </div>
      <div>
        <h3 class="beta-h3">Burning when runs died<small>${features.deathsWithEnd} deaths</small></h3>
        ${fireBars(Object.fromEntries(features.killers.map((row) => [row.key, row.count])), burningTotal)}
        <h3 class="beta-h3 beta-h3--spaced">Upgrade choices<small>${kindTotal} upgrades</small></h3>
        ${kinds.length ? kinds.map(([kind, n]) => `<div class="beta-hold"><span class="beta-hold-name">${escapeHtml(titleCase(kind))}</span><span class="beta-cell-bar">${bar(n / kindTotal, 'purple')}<b>${formatPct(n / kindTotal)}</b></span><span class="beta-hold-med">${formatNum(n)}</span></div>`).join('') : '<p class="beta-muted">No upgrades recorded.</p>'}
      </div>
    </section>
    <section class="beta-card" id="beta-feature-mechanics">
      <h3 class="beta-h3">Mechanics<small>Share of runs that used each at least once</small></h3>
      <div class="beta-holds">${mechanics || '<p class="beta-muted">Nothing recorded.</p>'}</div>
    </section>`;
}

/* ------------------------------------------------------------------ */
/* Runs                                                                 */
/* ------------------------------------------------------------------ */

const RUN_SORTS = [
  ['endedAt', 'Newest'],
  ['furthest', 'Furthest'],
  ['stars', 'Stars'],
  ['score', 'Score'],
  ['durationMs', 'Longest'],
  ['playerName', 'Player'],
];

function searchedRuns(runs) {
  const q = state.runSearch.trim().toLowerCase();
  let list = runs;
  if (q) {
    list = runs.filter((run) => [run.playerName, run.seed, run.runId, run.gameVersion, run.geoCity, run.geoCountry, `${run.finalWaveGroup}-${run.finalWaveInGroup}`]
      .some((v) => String(v || '').toLowerCase().includes(q)));
  }
  const per = wavesPerGroup();
  const dir = state.runSortDir === 'asc' ? 1 : -1;
  const key = state.runSort;
  return [...list].sort((a, b) => {
    if (key === 'playerName') return String(a.playerName || '').localeCompare(String(b.playerName || '')) * dir;
    const av = key === 'furthest' ? runEndSlot(a, per) : Number(a[key]) || 0;
    const bv = key === 'furthest' ? runEndSlot(b, per) : Number(b[key]) || 0;
    return (av - bv) * dir;
  });
}

function runRowHtml(run) {
  const flags = [run.debugModeUsed ? '<span class="beta-flag">debug</span>' : '', run.loadedAfterDeath ? '<span class="beta-flag">resumed</span>' : ''].join('');
  return `<button type="button" class="beta-run${run.runId === state.selectedRunId ? ' is-selected' : ''}" data-action="select-run" data-run="${escapeHtml(run.runId)}">
    <span class="beta-pill beta-pill--${outcomeClass(run)}">${escapeHtml(outcomeLabel(run))}<b>${escapeHtml(endText(run))}</b></span>
    <span class="beta-run-main">
      <span class="beta-run-name">${escapeHtml(run.playerName || 'Player')}${flags}</span>
      <span class="beta-run-meta">v${escapeHtml(run.gameVersion)} · ${escapeHtml(difficultyLabel(run.difficulty))}${run.mode !== 'campaign' ? ` · ${escapeHtml(titleCase(run.mode))}` : ''} · ${escapeHtml(formatDuration(run.durationMs))}</span>
    </span>
    <span class="beta-run-side">
      <span class="beta-run-stars">★ ${formatNum(run.stars)}</span>
      <span class="beta-run-when">${escapeHtml(formatAgo(run.endedAt))}</span>
    </span>
  </button>`;
}

function runListHtml() {
  const { runs } = derive();
  const list = searchedRuns(runs);
  const shown = list.slice(0, state.runLimit);
  return `${shown.map(runRowHtml).join('') || '<p class="beta-muted beta-pad">No runs match.</p>'}
    ${list.length > shown.length ? `<button type="button" class="beta-btn beta-btn--block" data-action="runs-more">Show ${Math.min(RUN_PAGE, list.length - shown.length)} more of ${list.length - shown.length}</button>` : ''}`;
}

function fact(label, value) {
  return `<div class="beta-fact"><span>${escapeHtml(label)}</span><b class="${value ? '' : 'is-empty'}">${escapeHtml(value || 'Not recorded')}</b></div>`;
}

function usageList(section, data) {
  const rows = Object.entries(data || {}).map(([key, entry]) => [key, Array.isArray(entry) ? entry : [entry, null]]).sort((a, b) => b[1][0] - a[1][0]);
  if (!rows.length) return '<p class="beta-muted">None.</p>';
  return `<div class="beta-chips">${rows.map(([key, [count, first]]) => `<span class="beta-chip-icon" title="${first ? `First in group ${first}` : ''}">${iconHtml(section, key)}${escapeHtml(labelFeature(section, key))}<b>×${count}</b></span>`).join('')}</div>`;
}

function runDetailHtml() {
  if (state.detailLoading) return '<div class="beta-drawer-empty"><span class="beta-spinner"></span><p>Loading run…</p></div>';
  if (state.detailError) return `<div class="beta-drawer-empty"><p class="beta-error">${escapeHtml(state.detailError)}</p></div>`;
  const run = state.detail;
  if (!run) {
    return `<div class="beta-drawer-empty">
      <h4>Pick a run</h4>
      <p>See its wave-by-wave grove damage, what it built, what it was still holding at the end, and what was burning when it ended.</p>
    </div>`;
  }
  const a = run.analysis || {};
  const ctx = run.payload?.context || {};
  const stats = run.payload?.stats || {};
  const loadout = a.loadout;
  const usage = a.usage;
  const end = a.end;
  const place = [run.geoCity || ctx.city, run.geoRegion || ctx.region, run.geoCountry || ctx.country].filter(Boolean);
  const cause = run.cause === 'grove_destroyed' ? 'Ancient Grove destroyed' : run.cause === 'other' ? 'Ended another way (often the debug Game Over button)' : '';
  const otherRuns = state.runs.filter((item) => item.playerId === run.playerId && item.runId !== run.runId).slice(0, 8);
  const specs = loadout?.specialties || ctx.specialties || {};
  const specText = Object.entries(specs).filter(([, lv]) => lv > 0).map(([id, lv]) => `${labelFeature('specialties', id)} ${lv}`).join(' · ');
  const accoladeText = Object.entries(loadout?.accolades || {})
    .filter(([, cell]) => Number(cell?.earned) > 0)
    .map(([id, cell]) => {
      const earned = Number(cell.earned) || 0;
      const held = Math.min(earned, Number(cell.held) || 0);
      const spent = earned - held;
      const listed = (Array.isArray(cell.streaks) ? cell.streaks : []).map((n) => Number(n) || 0).filter((n) => n > 0);
      const best = Math.max(Number(cell.best) || 0, Number(cell.streak) || 0, ...listed, 0);
      const streakText = listed.length
        ? `, streaks ${listed.map((n) => `x${n}`).join(' ')}, best x${best}`
        : (best ? `, best x${best}` : '');
      return `${labelFeature('accolades', id)} ${earned} earned${spent ? `, ${spent} spent` : ''}${held ? `, ${held} left` : ''}${streakText}`;
    })
    .join(' · ');
  const towerIcons = (loadout?.towers || []).map(([type, range, power]) => `<span class="beta-tower" title="${escapeHtml(`${labelFeature('towers', type)} · range ${range} · power ${power}`)}">${iconHtml('towers', type)}<small>R${range} P${power}</small></span>`).join('');
  const powerUps = Object.entries(loadout?.powerUps || {}).map(([id, n]) => `<span class="beta-chip-icon">${iconHtml('powerUps', id)}${escapeHtml(labelFeature('powerUps', id))}<b>×${n}</b></span>`).join('');
  const unspent = Object.entries(loadout?.unspent || {}).filter(([, n]) => n > 0).map(([key, n]) => `<span class="beta-chip-icon">${iconHtml('unspent', key)}${escapeHtml(labelFeature('unspent', key))}<b>${key === 'currency' ? `$${formatNum(n)}` : `×${n}`}</b></span>`).join('');
  const lostRows = Array.isArray(stats.towersDestroyed) ? stats.towersDestroyed : [];
  const lostByType = {};
  for (const row of lostRows) {
    const type = row.towerType || 'unknown';
    if (!lostByType[type]) lostByType[type] = [];
    lostByType[type].push(`${row.waveGroup ?? '?'}-${row.waveInGroup ?? '?'}`);
  }
  const raw = escapeHtml(JSON.stringify(run.payload || run.analysis || {}, null, 2));
  return `
    <div class="beta-drawer-head">
      <div>
        <div class="beta-drawer-kicker"><span class="beta-pill beta-pill--${outcomeClass(run)}">${escapeHtml(outcomeLabel(run))}<b>${escapeHtml(endText(run))}</b></span> ${escapeHtml(groupName(run.finalWaveGroup))}</div>
        <h3 class="beta-drawer-title">${escapeHtml(run.playerName || 'Player')}</h3>
        <div class="beta-drawer-sub">v${escapeHtml(run.gameVersion)} · ${escapeHtml(difficultyLabel(run.difficulty))} · ${escapeHtml(titleCase(run.mode))} · ${escapeHtml(formatWhen(run.endedAt))} · ${escapeHtml(formatDuration(run.durationMs))}</div>
      </div>
      <div class="beta-drawer-actions">
        <button type="button" class="beta-icon-btn" data-action="copy-run-id" data-run="${escapeHtml(run.runId)}" title="${escapeHtml(run.runId)}">Copy ID</button>
        <button type="button" class="beta-icon-btn is-danger" data-action="delete-run" data-run="${escapeHtml(run.runId)}">Delete</button>
        <button type="button" class="beta-icon-btn" data-action="close-run" aria-label="Close">Close</button>
      </div>
    </div>
    <div class="beta-mini-kpis">
      <div><b>${formatNum(run.wavesCompleted)}</b><span>waves cleared</span></div>
      <div class="is-gold"><b>${formatNum(run.stars)}</b><span>${formatNum(run.perfectWaves)} Perfect</span></div>
      <div><b>${compactNumber(run.score)}</b><span>score</span></div>
      <div><b>${formatNum(run.playerLevel)}</b><span>level</span></div>
      <div class="${run.groveHp <= 0 ? 'is-fire' : 'is-grove'}"><b>${run.groveMaxHp ? formatPct(run.groveHp / run.groveMaxHp) : '—'}</b><span>grove left</span></div>
      <div><b>${formatNum(run.metaAtStart)}</b><span>meta at start</span></div>
    </div>
    ${cause || run.loadedAfterDeath || run.debugModeUsed ? `<p class="beta-note">${[cause, run.loadedAfterDeath ? 'Continued from a save after an earlier death.' : '', run.debugModeUsed ? 'Debug mode was used.' : ''].filter(Boolean).map(escapeHtml).join(' ')}</p>` : ''}
    <h4 class="beta-h4">Wave by wave</h4>
    ${(a.waves || []).length ? timelineSvg(run) : '<p class="beta-muted">No per-wave log.</p>'}
    ${loadout ? `
      <h4 class="beta-h4">Towers on the map at the end <small>${(loadout.towers || []).length}</small></h4>
      ${towerIcons ? `<div class="beta-towers">${towerIcons}</div>` : '<p class="beta-muted">No towers on the map.</p>'}
      ${powerUps ? `<h4 class="beta-h4">Power-ups owned</h4><div class="beta-chips">${powerUps}</div>` : ''}
      <h4 class="beta-h4">Still holding</h4>
      ${unspent ? `<div class="beta-chips">${unspent}</div>` : '<p class="beta-muted">Nothing left over.</p>'}
      ${specText ? `<p class="beta-muted">Specialties: ${escapeHtml(specText)}${Object.keys(loadout.supercharges || {}).length ? ` · Supercharged: ${escapeHtml(Object.entries(loadout.supercharges).map(([type, tracks]) => `${labelFeature('towers', type)} (${tracks.join(', ')})`).join(', '))}` : ''}</p>` : ''}
      ${loadout?.accolades ? `<p class="beta-muted">War Council Awards: ${escapeHtml(accoladeText || 'none earned')}</p>` : ''}
    ` : '<p class="beta-note">This run was uploaded before loadout tracking. Only wave results are available.</p>'}
    ${end && end.burningTotal ? `<h4 class="beta-h4">Burning at the end <small>${end.burningTotal} hexes</small></h4>${fireBars(end.burning, end.burningTotal)}` : ''}
    ${usage ? `
      <div class="beta-split">
        <div><h4 class="beta-h4">Towers placed</h4>${usageList('towersPlaced', usage.towersPlaced)}</div>
        <div><h4 class="beta-h4">Shop buys</h4>${usageList('shop', { ...usage.shop })}${Object.keys(usage.powerUps || {}).length ? usageList('powerUps', usage.powerUps) : ''}</div>
      </div>
      <div class="beta-split">
        <div><h4 class="beta-h4">Items placed</h4>${usageList('itemsPlaced', usage.itemsPlaced)}</div>
        <div><h4 class="beta-h4">Pickups</h4>${usageList('pickups', usage.pickups)}</div>
      </div>
    ` : ''}
    <h4 class="beta-h4">Towers lost <small>${lostRows.length}</small></h4>
    ${lostRows.length ? `<div class="beta-chips">${Object.entries(lostByType).map(([type, waves]) => `<span class="beta-chip-icon" title="${escapeHtml(waves.join(', '))}">${iconHtml('towers', type)}${escapeHtml(labelFeature('towers', type))}<b>×${waves.length}</b></span>`).join('')}</div>` : '<p class="beta-muted">None recorded.</p>'}
    ${otherRuns.length ? `<h4 class="beta-h4">Other runs by ${escapeHtml(run.playerName || 'this player')}</h4><div class="beta-mini-runs">${otherRuns.map(runMiniRow).join('')}</div>` : ''}
    <details class="beta-details">
      <summary>Player and device</summary>
      <div class="beta-facts">
        ${fact('Location', [...new Set(place)].join(', '))}
        ${fact('IP address', run.clientIp || ctx.ip)}
        ${fact('Browser', run.clientBrowser || ctx.browser)}
        ${fact('System', run.clientOs || ctx.os)}
        ${fact('Device', [run.clientDevice || ctx.device, ctx.screen, ctx.viewport ? `window ${ctx.viewport}` : ''].filter(Boolean).join(' · '))}
        ${fact('Timezone', ctx.timezone)}
        ${fact('Language', ctx.language)}
        ${fact('Seed', run.seed)}
        ${fact('Content version', run.contentVersion)}
      </div>
      ${ctx.userAgent ? `<p class="beta-ua">${escapeHtml(ctx.userAgent)}</p>` : ''}
    </details>
    <details class="beta-details">
      <summary>Full stored payload</summary>
      <pre class="beta-raw">${raw}</pre>
    </details>`;
}

function renderRuns() {
  const { runs } = derive();
  if (!runs.length) return emptyViewHtml();
  const sortBtns = RUN_SORTS.map(([key, label]) => `<option value="${key}"${state.runSort === key ? ' selected' : ''}>${label}</option>`).join('');
  return `<div class="beta-runs">
    <div class="beta-runs-list">
      <div class="beta-runs-tools">
        <input type="search" class="beta-input" placeholder="Search player, seed, wave…" value="${escapeHtml(state.runSearch)}" data-run-search>
        <label class="beta-select beta-select--compact"><span>Sort</span><select data-run-sort>${sortBtns}</select></label>
      </div>
      <div class="beta-runs-scroll" id="betaRunList">${runListHtml()}</div>
    </div>
    <aside class="beta-drawer beta-drawer--run" id="betaRunDetail">${runDetailHtml()}</aside>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Players                                                              */
/* ------------------------------------------------------------------ */

function renderPlayers() {
  const { runs } = derive();
  if (!runs.length) return emptyViewHtml();
  const roster = buildPlayerRoster(runs, { wavesPerGroup: wavesPerGroup() });
  const maxRuns = Math.max(1, ...roster.map((row) => row.count));
  const rows = roster.map((row) => `
    <tr data-action="player" data-player="${escapeHtml(row.id)}" title="Show this player's runs">
      <td class="is-left"><b>${escapeHtml(row.name)}</b>${row.id === state.myId ? '<span class="beta-flag beta-flag--water">you</span>' : ''}${row.debugRuns ? `<span class="beta-flag">${row.debugRuns} debug</span>` : ''}</td>
      <td><span class="beta-cell-bar">${bar(row.count / maxRuns, 'water')}<b>${row.count}</b></span></td>
      <td><b>${escapeHtml(row.best)}</b></td>
      <td>${escapeHtml(slotText(row.medianSlot))}</td>
      <td><span class="beta-wdl"><span class="is-died">${row.died}</span><span class="is-won">${row.won}</span><span class="is-quit">${row.quit}</span></span></td>
      <td>${escapeHtml(formatDuration(row.playMs))}</td>
      <td>${escapeHtml(formatAgo(row.lastAt))}</td>
      <td>${escapeHtml(row.versions.join(', '))}</td>
      <td class="is-left beta-muted-cell">${escapeHtml(row.place || '—')}</td>
      <td class="is-left beta-muted-cell">${escapeHtml(row.device || '—')}</td>
    </tr>`).join('');
  return `<div class="beta-card">
    <h3 class="beta-h3">Players<small>${roster.length} in this view. Click a player to see their runs.</small></h3>
    <div class="beta-table-wrap">
      <table class="beta-table beta-table--click">
        <thead><tr>
          <th class="is-left">Player</th><th>Runs</th><th>Best</th><th>Typical end</th><th title="Died / Won / Quit">D / W / Q</th><th>Play time</th><th>Last seen</th><th>Versions</th><th class="is-left">Location</th><th class="is-left">Device</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Feedback                                                             */
/* ------------------------------------------------------------------ */

const KIND_LABELS = { bug: 'Bug', idea: 'Idea', other: 'Note' };

function renderFeedback() {
  if (state.feedbackError && !state.sample) {
    return `<div class="beta-empty"><h3>Could not load feedback</h3><p>${escapeHtml(state.feedbackError)}</p><p>Deploy the updated <code>api/beta.php</code> to turn on central feedback.</p></div>`;
  }
  const all = visibleFeedback();
  const list = all.filter((item) => (state.fbStatus === 'all' || item.status === state.fbStatus) && (state.fbKind === 'all' || item.kind === state.fbKind));
  const count = (status, kind = 'all') => all.filter((item) => (status === 'all' || item.status === status) && (kind === 'all' || item.kind === kind)).length;
  const seg = (action, value, label, n, current) => `<button type="button" class="beta-seg${current === value ? ' is-on' : ''}" data-action="${action}" data-value="${value}">${label}<span class="beta-count">${n}</span></button>`;
  const runIds = new Set(state.runs.map((run) => run.runId));
  const cards = list.map((item) => {
    const where = item.waveGroup ? `Wave ${item.waveGroup}-${item.waveInGroup || 1} · ${groupName(item.waveGroup)}` : 'Outside a run';
    const device = [item.clientBrowser, item.clientOs, item.clientDevice].filter(Boolean).join(' · ');
    const place = [item.geoCity, item.geoCountry].filter(Boolean).join(', ');
    return `<article class="beta-fb beta-fb--${escapeHtml(item.kind)}${item.status !== 'open' ? ' is-closed' : ''}">
      <div class="beta-fb-head">
        <span class="beta-fb-kind">${escapeHtml(KIND_LABELS[item.kind] || 'Note')}</span>
        <b>${escapeHtml(item.playerName || 'Player')}</b>
        <span class="beta-muted-inline">v${escapeHtml(item.gameVersion)} · ${escapeHtml(where)} · ${escapeHtml(formatAgo(item.createdAt))}</span>
        ${item.debugMode ? '<span class="beta-flag">debug</span>' : ''}
        ${item.status !== 'open' ? `<span class="beta-flag beta-flag--good">${item.status === 'wontfix' ? "won't fix" : 'resolved'}</span>` : ''}
      </div>
      <p class="beta-fb-msg">${escapeHtml(item.message)}</p>
      <div class="beta-fb-foot">
        <span class="beta-muted-inline">${escapeHtml([device, place].filter(Boolean).join(' · '))}${item.context?.playerLevel ? ` · level ${escapeHtml(item.context.playerLevel)}` : ''}${item.context?.towersOnMap != null ? ` · ${escapeHtml(item.context.towersOnMap)} towers` : ''}</span>
        <span class="beta-fb-actions">
          ${item.runId && runIds.has(item.runId) ? `<button type="button" class="beta-icon-btn" data-action="open-run" data-run="${escapeHtml(item.runId)}">Open run</button>` : ''}
          ${item.waveGroup ? `<button type="button" class="beta-icon-btn" data-action="focus-group" data-group="${item.waveGroup}" data-wave="${item.waveInGroup || ''}">Open wave</button>` : ''}
          ${item.hasSnapshot ? `<button type="button" class="beta-icon-btn" data-action="fb-snapshot" data-id="${escapeHtml(item.feedbackId)}">Save file</button>` : ''}
          ${item.status === 'open'
            ? `<button type="button" class="beta-icon-btn is-good" data-action="fb-status" data-id="${escapeHtml(item.feedbackId)}" data-status="resolved">Resolve</button>`
            : `<button type="button" class="beta-icon-btn" data-action="fb-status" data-id="${escapeHtml(item.feedbackId)}" data-status="open">Reopen</button>`}
          <button type="button" class="beta-icon-btn is-danger" data-action="fb-delete" data-id="${escapeHtml(item.feedbackId)}">Delete</button>
        </span>
      </div>
    </article>`;
  }).join('');
  const byGroup = new Map();
  for (const item of all.filter((row) => row.status === 'open' && row.waveGroup)) byGroup.set(item.waveGroup, (byGroup.get(item.waveGroup) || 0) + 1);
  const hot = [...byGroup.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  return `
    <div class="beta-fb-toolbar">
      <div class="beta-segs">${seg('fb-filter-status', 'open', 'Open', count('open'), state.fbStatus)}${seg('fb-filter-status', 'resolved', 'Resolved', count('resolved'), state.fbStatus)}${seg('fb-filter-status', 'all', 'All', count('all'), state.fbStatus)}</div>
      <div class="beta-segs">${seg('fb-filter-kind', 'all', 'Every kind', count(state.fbStatus), state.fbKind)}${seg('fb-filter-kind', 'bug', 'Bugs', count(state.fbStatus, 'bug'), state.fbKind)}${seg('fb-filter-kind', 'idea', 'Ideas', count(state.fbStatus, 'idea'), state.fbKind)}${seg('fb-filter-kind', 'other', 'Notes', count(state.fbStatus, 'other'), state.fbKind)}</div>
    </div>
    ${hot.length ? `<div class="beta-fb-hot"><span>Open reports by group:</span>${hot.map(([g, n]) => `<button type="button" class="beta-chip-btn" data-action="focus-group" data-group="${g}">${escapeHtml(labelGroup(g))}<b>${n}</b></button>`).join('')}</div>` : ''}
    <p class="beta-muted">Feedback ignores the version, difficulty, mode, and date filters so nothing open gets missed. Player, debug, and Hide my runs still apply.</p>
    <div class="beta-fbs">${cards || `<div class="beta-empty beta-empty--small"><h3>${state.feedback.length ? 'Nothing here' : 'No feedback yet'}</h3><p>${state.feedback.length ? 'Try another status or kind.' : 'Reports from the in-game feedback form will show up here.'}</p></div>`}</div>`;
}

/* ------------------------------------------------------------------ */
/* Render                                                               */
/* ------------------------------------------------------------------ */

function renderBody() {
  const body = document.getElementById('betaAnalysisBody');
  if (!body) return;
  const sameTab = state.lastTab === state.tab;
  const scroll = sameTab ? body.scrollTop : 0;
  if (state.loading && !state.loaded) {
    body.innerHTML = '<div class="beta-empty"><span class="beta-spinner"></span><p>Loading runs and feedback…</p></div>';
    state.lastTab = '';
    return;
  }
  if (state.error && !state.loaded && !state.sample) {
    body.innerHTML = `<div class="beta-empty">
      <h3>Could not reach the insights archive</h3>
      <p>${escapeHtml(state.error)}</p>
      <p>Deploy <code>api/beta.php</code> next to the leaderboard API and make <code>api/data</code> writable. Local pages talk to the live server unless the URL has <code>?betaApi=local</code>.</p>
      <div class="beta-empty-actions">
        <button type="button" class="beta-btn beta-btn--primary" data-action="refresh">Try again</button>
        <button type="button" class="beta-btn" data-action="sample-on">Preview with sample data</button>
      </div>
    </div>`;
    state.lastTab = '';
    return;
  }
  const banner = state.sample
    ? `<div class="beta-sample-banner"><b>Sample data.</b> These runs are made up so you can see how the dashboard reads. Nothing here is uploaded, and deletes only affect this preview.<button type="button" class="beta-btn" data-action="sample-off">Back to live data</button></div>`
    : '';
  const views = {
    overview: renderOverview,
    waves: renderWaves,
    features: renderFeatures,
    runs: renderRuns,
    players: renderPlayers,
    feedback: renderFeedback,
  };
  body.innerHTML = banner + (views[state.tab] || renderOverview)();
  body.dataset.tab = state.tab;
  state.lastTab = state.tab;
  if (state.tab === 'runs' && state.detail) renderRunDetailOnly();
  if (sameTab) body.scrollTop = scroll;
  if (state.featureScroll && state.tab === 'features') {
    const section = state.featureScroll.split(':')[0];
    const target = document.getElementById(`beta-feature-${section}`);
    if (target) body.scrollTop = target.offsetTop - 8;
    state.featureScroll = '';
  }
}

function renderFooter() {
  const sampleLink = document.querySelector('#betaAnalysisModal .beta-footer-links [data-action^="sample-"]');
  if (sampleLink) {
    sampleLink.dataset.action = state.sample ? 'sample-off' : 'sample-on';
    sampleLink.textContent = state.sample ? 'Live data' : 'Sample data';
  }
}

function render() {
  renderStatus();
  renderFilters();
  renderTabs();
  renderFooter();
  renderBody();
}

function renderWaveDrawerOnly() {
  const drawer = document.getElementById('betaWaveDrawer');
  if (!drawer || state.tab !== 'waves') {
    render();
    return;
  }
  drawer.innerHTML = waveDrawerHtml();
  drawer.scrollTop = 0;
  document.querySelectorAll('#betaAnalysisBody .beta-heat-row').forEach((row) => row.classList.remove('is-focus'));
  document.querySelectorAll('#betaAnalysisBody .beta-heat-cell').forEach((cell) => {
    const on = Number(cell.dataset.group) === state.focusGroup && Number(cell.dataset.wave) === state.focusWave;
    cell.classList.toggle('is-focus', on);
    if (Number(cell.dataset.group) === state.focusGroup) cell.closest('.beta-heat-row')?.classList.add('is-focus');
  });
  document.querySelectorAll('#betaAnalysisBody .beta-svg-dot').forEach((dot, i) => {
    const on = i + 1 === state.focusGroup;
    dot.classList.toggle('is-focus', on);
    dot.setAttribute('r', on ? '5.5' : '3.2');
  });
}

function renderRunDetailOnly() {
  const panel = document.getElementById('betaRunDetail');
  if (!panel || state.tab !== 'runs') return;
  panel.innerHTML = runDetailHtml();
  panel.scrollTop = 0;
  document.querySelectorAll('#betaRunList .beta-run').forEach((row) => {
    row.classList.toggle('is-selected', row.dataset.run === state.selectedRunId);
  });
}

function renderRunListOnly() {
  const list = document.getElementById('betaRunList');
  if (!list) return;
  list.innerHTML = runListHtml();
}

/* ------------------------------------------------------------------ */
/* Data loading and actions                                             */
/* ------------------------------------------------------------------ */

let loadToken = 0;

async function loadAll() {
  if (state.sample) {
    render();
    return;
  }
  const token = ++loadToken;
  state.loading = true;
  state.error = '';
  render();
  const [runsResult, feedbackResult] = await Promise.allSettled([fetchBetaRuns(), fetchBetaFeedback()]);
  if (token !== loadToken || state.sample) return;
  if (runsResult.status === 'fulfilled') {
    const json = runsResult.value;
    state.runs = Array.isArray(json.runs) ? json.runs : [];
    state.total = Math.floor(Number(json.total)) || state.runs.length;
    state.truncated = !!json.truncated;
    state.loaded = true;
    state.loadedAt = Date.now();
  } else {
    state.error = runsResult.reason?.message || 'Could not reach the insights archive.';
  }
  if (feedbackResult.status === 'fulfilled') {
    state.feedback = Array.isArray(feedbackResult.value.feedback) ? feedbackResult.value.feedback : [];
    state.feedbackError = '';
  } else {
    state.feedbackError = feedbackResult.reason?.message || 'Could not load feedback.';
  }
  state.loading = false;
  if (state.selectedRunId && !state.runs.some((run) => run.runId === state.selectedRunId)) {
    state.selectedRunId = '';
    state.detail = null;
  }
  invalidate();
  render();
}

function enterSample() {
  const data = buildSampleBetaData();
  loadToken += 1;
  state.loading = false;
  state.sample = true;
  state.runs = data.runs;
  state.feedback = data.feedback;
  state.total = data.runs.length;
  state.truncated = false;
  state.loaded = true;
  state.error = '';
  state.selectedRunId = '';
  state.detail = null;
  state.focusGroup = null;
  state.focusWave = null;
  state.f = { ...DEFAULT_FILTERS };
  invalidate();
  render();
}

function exitSample() {
  state.sample = false;
  state.runs = [];
  state.feedback = [];
  state.loaded = false;
  state.selectedRunId = '';
  state.detail = null;
  state.focusGroup = null;
  state.focusWave = null;
  invalidate();
  void loadAll();
}

async function selectRun(runId, { switchTab = false } = {}) {
  if (!runId) return;
  state.selectedRunId = runId;
  state.detail = null;
  state.detailError = '';
  state.detailLoading = true;
  if (switchTab || state.tab !== 'runs') {
    const run = state.runs.find((item) => item.runId === runId);
    if (run && !filteredRuns().some((item) => item.runId === runId)) {
      state.f = { ...state.f, version: run.gameVersion, difficulty: 'all', mode: 'all', outcome: 'all', since: 'all', player: 'all', includeDebug: state.f.includeDebug || !!run.debugModeUsed, firstOnly: false };
      invalidate();
    }
    state.tab = 'runs';
    savePrefs();
    render();
  } else {
    renderRunDetailOnly();
  }
  try {
    if (state.sample) {
      state.detail = buildSampleRunDetail(state.runs.find((item) => item.runId === runId));
    } else {
      const json = await fetchBetaRun(runId);
      state.detail = json.run || null;
    }
    if (!state.detail) state.detailError = 'Run not found.';
  } catch (err) {
    state.detailError = err?.message || 'Could not load that run.';
  } finally {
    state.detailLoading = false;
    if (state.selectedRunId === runId) renderRunDetailOnly();
  }
}

async function removeRun(runId) {
  const run = state.runs.find((item) => item.runId === runId);
  const name = run?.playerName || 'This player';
  const confirmed = await showConfirmModal({
    title: 'Delete this run?',
    message: `${name}'s run at ${run ? endText(run) : '?'} will be removed from the central archive. Every chart updates right away. This cannot be undone.`,
    confirmText: 'Delete',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-red',
  });
  if (!confirmed) return;
  try {
    if (!state.sample) await deleteBetaRun(runId);
    state.runs = state.runs.filter((item) => item.runId !== runId);
    state.total = Math.max(0, state.total - 1);
    if (state.selectedRunId === runId) {
      state.selectedRunId = '';
      state.detail = null;
    }
    invalidate();
    render();
    showActionToast('Run deleted.', 'warning');
  } catch (err) {
    showActionToast(err?.message || 'Could not delete that run.', 'negative', 4000);
  }
}

async function deleteDebugData() {
  const debugRuns = state.runs.filter((run) => run.debugModeUsed).length;
  const debugFeedback = state.feedback.filter((item) => item.debugMode).length;
  const confirmed = await showConfirmModal({
    title: 'Delete every debug run?',
    message: `This removes ${debugRuns} loaded run${debugRuns === 1 ? '' : 's'} and ${debugFeedback} report${debugFeedback === 1 ? '' : 's'} where debug mode was on. Player data stays. This cannot be undone.`,
    confirmText: 'Delete debug data',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-red',
  });
  if (!confirmed) return;
  try {
    if (state.sample) {
      state.runs = state.runs.filter((run) => !run.debugModeUsed);
      state.feedback = state.feedback.filter((item) => !item.debugMode);
      invalidate();
      render();
    } else {
      await deleteDebugBetaRuns();
      await loadAll();
    }
    showActionToast('Debug data deleted.', 'warning');
  } catch (err) {
    showActionToast(err?.message || 'Could not delete debug data.', 'negative', 4000);
  }
}

async function setFeedbackStatus(id, status) {
  const item = state.feedback.find((row) => row.feedbackId === id);
  if (!item) return;
  const before = item.status;
  item.status = status;
  invalidate();
  render();
  if (state.sample) return;
  try {
    await updateBetaFeedbackStatus(id, status);
  } catch (err) {
    item.status = before;
    invalidate();
    render();
    showActionToast(err?.message || 'Could not update that report.', 'negative', 4000);
  }
}

async function removeFeedback(id) {
  const item = state.feedback.find((row) => row.feedbackId === id);
  if (!item) return;
  const confirmed = await showConfirmModal({
    title: 'Delete this report?',
    message: `${item.playerName || 'A player'}'s ${KIND_LABELS[item.kind]?.toLowerCase() || 'note'} will be removed from the archive. This cannot be undone.`,
    confirmText: 'Delete',
    cancelText: 'Cancel',
    confirmButtonClass: 'cta-red',
  });
  if (!confirmed) return;
  try {
    if (!state.sample) await deleteBetaFeedback(id);
    state.feedback = state.feedback.filter((row) => row.feedbackId !== id);
    invalidate();
    render();
  } catch (err) {
    showActionToast(err?.message || 'Could not delete that report.', 'negative', 4000);
  }
}

function downloadFile(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadSnapshot(id) {
  try {
    const json = await fetchBetaFeedbackSnapshot(id);
    downloadFile(`hexfire-feedback-${id}.json`, JSON.stringify(json.snapshot, null, 2), 'application/json');
  } catch (err) {
    showActionToast(err?.message || 'Could not load that save file.', 'negative', 4000);
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

async function copyReport() {
  if (!state.loaded && !state.sample) return;
  const { report, features, insights, feedback } = derive();
  const text = buildMarkdownReport(
    { report, features, insights, filters: filterSummary(), feedback },
    { labelGroup, labelFeature },
  );
  const ok = await copyText(text);
  showActionToast(ok ? 'Report copied. Paste it anywhere.' : 'Could not copy the report.', ok ? 'positive' : 'negative', 3000);
}

function exportCsv() {
  const { runs } = derive();
  if (!runs.length) {
    showActionToast('No runs in this view to export.', 'neutral', 2500);
    return;
  }
  const date = new Date().toISOString().slice(0, 10);
  downloadFile(`hexfire-insights-runs-${date}.csv`, runsToCsv(runs), 'text/csv');
}

function navigateTo(target) {
  if (!target) return;
  if (target.tab === 'waves') {
    state.focusGroup = target.group ?? null;
    state.focusWave = target.wave ?? null;
  }
  if (target.tab === 'features') state.featureScroll = `${target.section || ''}:${target.key || ''}`;
  if (target.tab === 'runs' && target.outcome) {
    state.f = { ...state.f, outcome: target.outcome };
    invalidate();
  }
  state.tab = target.tab;
  savePrefs();
  render();
}

function setTab(tab) {
  if (!TABS.includes(tab)) return;
  state.tab = tab;
  savePrefs();
  render();
}

function focusGroup(group, wave) {
  const g = Number(group) || null;
  const w = Number(wave) || null;
  state.focusGroup = g;
  state.focusWave = w;
  if (state.tab !== 'waves') {
    state.tab = 'waves';
    savePrefs();
    render();
    return;
  }
  renderWaveDrawerOnly();
}

function onClick(event) {
  const tabBtn = event.target.closest('[data-beta-tab]');
  if (tabBtn) {
    setTab(tabBtn.dataset.betaTab);
    return;
  }
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  switch (action) {
    case 'insight': {
      const item = derive().insights[Number(el.dataset.index)];
      navigateTo(item?.target);
      break;
    }
    case 'focus-group':
      focusGroup(el.dataset.group, el.dataset.wave);
      break;
    case 'close-focus':
      state.focusGroup = null;
      state.focusWave = null;
      renderWaveDrawerOnly();
      break;
    case 'heat-metric':
      state.heatMetric = el.dataset.metric || 'deaths';
      savePrefs();
      renderBody();
      break;
    case 'select-run':
      void selectRun(el.dataset.run);
      break;
    case 'open-run':
      void selectRun(el.dataset.run, { switchTab: true });
      break;
    case 'close-run':
      state.selectedRunId = '';
      state.detail = null;
      renderRunDetailOnly();
      break;
    case 'delete-run':
      void removeRun(el.dataset.run);
      break;
    case 'copy-run-id':
      void copyText(el.dataset.run || '').then((ok) => showActionToast(ok ? 'Run ID copied.' : 'Could not copy.', ok ? 'positive' : 'negative', 2000));
      break;
    case 'runs-more':
      state.runLimit += RUN_PAGE;
      renderRunListOnly();
      break;
    case 'player':
      state.f = { ...state.f, player: el.dataset.player || 'all' };
      state.tab = 'runs';
      invalidate();
      savePrefs();
      render();
      break;
    case 'feature-nav': {
      const target = document.getElementById(`beta-feature-${el.dataset.section}`);
      const body = document.getElementById('betaAnalysisBody');
      if (target && body) body.scrollTo({ top: target.offsetTop - 8, behavior: 'smooth' });
      break;
    }
    case 'fb-filter-status':
      state.fbStatus = el.dataset.value || 'open';
      savePrefs();
      renderBody();
      break;
    case 'fb-filter-kind':
      state.fbKind = el.dataset.value || 'all';
      savePrefs();
      renderBody();
      break;
    case 'fb-status':
      void setFeedbackStatus(el.dataset.id, el.dataset.status);
      break;
    case 'fb-delete':
      void removeFeedback(el.dataset.id);
      break;
    case 'fb-snapshot':
      void downloadSnapshot(el.dataset.id);
      break;
    case 'sample-on':
      enterSample();
      break;
    case 'sample-off':
      exitSample();
      break;
    case 'refresh':
      void loadAll();
      break;
    case 'reset-filters':
      state.f = { ...DEFAULT_FILTERS };
      invalidate();
      savePrefs();
      render();
      break;
    case 'copy-report':
      void copyReport();
      break;
    case 'export-csv':
      exportCsv();
      break;
    case 'delete-debug':
      void deleteDebugData();
      break;
    default:
      break;
  }
}

function onKeyDown(event) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const card = event.target.closest?.('[data-action="insight"]');
  if (!card) return;
  event.preventDefault();
  event.stopPropagation();
  card.click();
}

function onChange(event) {
  const filter = event.target.closest('[data-filter]');
  if (filter) {
    const name = filter.dataset.filter;
    const value = filter.type === 'checkbox' ? filter.checked : filter.value;
    state.f = { ...state.f, [name]: value };
    if (name === 'version' && (value === 'all' || value === state.f.compare)) state.f.compare = '';
    state.runLimit = RUN_PAGE;
    invalidate();
    savePrefs();
    render();
    return;
  }
  if (event.target.matches('[data-run-sort]')) {
    const key = event.target.value;
    state.runSort = key;
    state.runSortDir = key === 'playerName' ? 'asc' : 'desc';
    renderRunListOnly();
  }
}

let searchTimer = 0;
function onInput(event) {
  if (!event.target.matches('[data-run-search]')) return;
  state.runSearch = event.target.value;
  state.runLimit = RUN_PAGE;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(renderRunListOnly, 120);
}

export function wireBetaAnalysisModal() {
  const modal = document.getElementById('betaAnalysisModal');
  if (!modal || modal.dataset.betaBound === '1') return;
  modal.dataset.betaBound = '1';
  loadPrefs();
  modal.addEventListener('click', (event) => {
    if (event.target === modal) {
      closeBetaModal();
      return;
    }
    onClick(event);
  });
  modal.addEventListener('change', onChange);
  modal.addEventListener('input', onInput);
  modal.addEventListener('keydown', onKeyDown);
  document.getElementById('betaAnalysisCloseBtn')?.addEventListener('click', closeBetaModal);
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    if (!modal.classList.contains('active')) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderBody, 200);
  });
}

function closeBetaModal() {
  const modal = document.getElementById('betaAnalysisModal');
  closeModalOverlay(modal, {
    onDone: () => modal?.setAttribute('aria-hidden', 'true'),
  });
}

export function openBetaAnalysisModal() {
  const modal = document.getElementById('betaAnalysisModal');
  if (!modal) return;
  try {
    state.myId = currentBetaPlayerId();
  } catch {
    state.myId = '';
  }
  modal.setAttribute('aria-hidden', 'false');
  openModalOverlay(modal);
  const stale = Date.now() - state.loadedAt > 60000;
  if (!state.sample && !state.loading && (!state.loaded || stale)) void loadAll();
  else render();
}
