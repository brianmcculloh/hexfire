// Run history modal: list + detailed stats (localStorage archive).

import {
  CONFIG,
  formatClockMinutesSeconds,
  getComboHistoryLabel,
  getVortexComboHistoryLabel,
} from '../config.js';
import { getTowerDisplayName } from '../configHelpers.js';
import { getRunHistoryFromStorage, clearRunHistoryFromStorage, deleteRunHistoryEntry } from '../systems/runStatsSystem.js';
import { countPerfectWaves, evaluateGroupStars, sumStarsEarned } from '../systems/starSystem.js';
import { showConfirmModal, closeModalOverlay, openModalOverlay } from './modal.js';
import { showActionToast } from './notifications.js';

const FIRE_LABELS = {
  cinder: 'Cinder',
  flame: 'Flame',
  blaze: 'Blaze',
  firestorm: 'Firestorm',
  inferno: 'Inferno',
  cataclysm: 'Cataclysm',
  blackfyre: 'Blackfyre',
};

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

function formatDate(ts) {
  if (!ts || typeof ts !== 'number') return '—';
  try {
    const d = new Date(ts);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function runHadDebug(entry) {
  return !!(entry?.summary?.debugModeUsed || entry?.stats?.debugModeUsed);
}

function runWasLoadedAfterDeath(entry) {
  return !!(
    entry?.loadedAfterDeath ||
    entry?.summary?.loadedAfterDeath ||
    entry?.stats?.loadedAfterDeath
  );
}

function historyAsterisksHtml(entry) {
  const parts = [];
  if (runWasLoadedAfterDeath(entry)) {
    parts.push(
      '<span class="run-history-resume-asterisk" title="This run was continued from a save after a previous death">*</span>',
    );
  }
  if (runHadDebug(entry)) {
    parts.push(
      '<span class="run-history-debug-asterisk" title="Debugging was used during this run">*</span>',
    );
  }
  return parts.length ? ` ${parts.join('')}` : '';
}

function resolveFinalWaveGroup(entry) {
  const explicit = Math.floor(Number(entry?.summary?.finalWaveGroup));
  if (explicit > 0) return explicit;
  const wave = Math.floor(Number(entry?.summary?.finalWave));
  const per = Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);
  if (wave > 0) return Math.ceil(wave / per);
  return null;
}

/** Campaign clear, or a loss on the final survival group — the run did not continue past the designed end. */
function isNoFurtherRun(entry) {
  if (!entry) return false;
  if (entry.outcome === 'victory') return true;
  const survival = Math.max(1, Math.floor(Number(CONFIG.FINAL_SURVIVAL_WAVE_GROUP)) || 30);
  return entry.outcome === 'game_over' && resolveFinalWaveGroup(entry) === survival;
}

function outcomePresentation(entry) {
  if (isNoFurtherRun(entry)) return { key: 'no_further', label: 'No further' };
  switch (entry?.outcome) {
    case 'game_over':
      return { key: 'game_over', label: 'Game over' };
    case 'victory':
      return { key: 'victory', label: 'Victory' };
    case 'new_game':
      return { key: 'new_game', label: 'New game' };
    default:
      return {
        key: String(entry?.outcome || 'unknown').replace(/[^a-z0-9_-]/gi, '') || 'unknown',
        label: entry?.outcome ? String(entry.outcome) : 'Unknown',
      };
  }
}

function waveCtxLabel(row) {
  if (!row || typeof row !== 'object') return '';
  const w = row.wave;
  const g = row.waveGroup;
  const wig = row.waveInGroup;
  if (w == null && g == null && wig == null) return '';
  return `W${w ?? '?'} · Grp ${g ?? '?'}-${wig ?? '?'}`;
}

function towerTypeLabel(t) {
  if (!t) return '—';
  const named = getTowerDisplayName(t);
  if (named) return escapeHtml(named);
  const readable = String(t).replace(/_/g, ' ');
  return escapeHtml(readable.charAt(0).toUpperCase() + readable.slice(1));
}

function shopPurchaseLabel(p) {
  const c = p?.category || '';
  if (c === 'tower') return p.towerType ? towerTypeLabel(p.towerType) : 'Tower';
  if (c === 'suppression_bomb') {
    return p.level != null ? `Suppression Bomb Level ${escapeHtml(String(p.level))}` : 'Suppression Bomb';
  }
  if (c === 'suppression_bundle') return 'Suppression Bomb Bundle';
  if (c === 'shield_bundle') return 'Shield Bundle';
  if (c === 'shield') {
    return p.level != null ? `Shield Level ${escapeHtml(String(p.level))}` : 'Shield';
  }
  if (c === 'power_up') return p.powerUpId ? powerUpName(p.powerUpId) : 'Power-up';
  const labels = {
    town_health: 'Tree Juice',
    upgrade_plan: 'Upgrade Plans',
    movement_token: 'Movement Token',
    tower_repair: 'Repair Supplies',
    tower_sellback: 'Tower Sellback',
    parts_voucher: 'Parts Voucher',
    token_voucher: 'Token Voucher',
  };
  if (labels[c]) return labels[c];
  if (!c) return '—';
  const readable = String(c).replace(/_/g, ' ');
  return escapeHtml(readable.charAt(0).toUpperCase() + readable.slice(1));
}

function powerUpName(id) {
  const p = CONFIG.POWER_UPS?.[id];
  return p?.name ? escapeHtml(p.name) : escapeHtml(id);
}

function titleCaseComboPhrase(text) {
  return String(text || '').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatHighestComboLabel(stats, summary) {
  const hexCount = Math.max(
    0,
    Math.floor(Number(stats?.highestComboHexCount ?? summary?.highestComboHexCount)) || 0,
  );
  const tierId = stats?.highestComboTierId ?? summary?.highestComboTierId;
  const raw = getComboHistoryLabel(tierId, hexCount);
  return raw ? titleCaseComboPhrase(raw) : null;
}

function formatHighestVortexComboLabel(stats, summary) {
  const count = Math.max(
    0,
    Math.floor(Number(stats?.highestVortexComboCount ?? summary?.highestVortexComboCount)) || 0,
  );
  const tierId = stats?.highestVortexComboTierId ?? summary?.highestVortexComboTierId;
  return getVortexComboHistoryLabel(tierId, count);
}

function positiveStat(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function nonNegativeStat(value) {
  if (value == null || value === '') return null;
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function statCard(label, value, opts = {}) {
  const sub = opts.sub ? `<div class="run-history-stat-sub">${opts.sub}</div>` : '';
  return `
    <div class="run-history-stat-card">
      <div class="run-history-stat-label">${escapeHtml(label)}</div>
      <div class="run-history-stat-value">${value}</div>
      ${sub}
    </div>`;
}

function accordionSection(title, bodyHtml) {
  return `
    <details class="run-history-accordion">
      <summary class="run-history-accordion-summary">${escapeHtml(title)}</summary>
      <div class="run-history-accordion-body">${bodyHtml}</div>
    </details>`;
}

function simpleTable(headers, rows) {
  if (!rows.length) return '<p class="run-history-muted">None recorded.</p>';
  const th = headers.map(h => `<th>${escapeHtml(h)}</th>`).join('');
  const tr = rows
    .map(cells => `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`)
    .join('');
  return `<table class="run-history-table"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
}

const TABLE_CAP = 80;

function firesByWaveRows(stats) {
  if (Array.isArray(stats?.firesByWave)) return stats.firesByWave;
  const per = Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);
  return (Array.isArray(stats?.groveDamageByWave) ? stats.groveDamageByWave : []).map((row) => {
    const waveGroup = Math.max(1, Math.floor(Number(row?.waveGroup)) || 1);
    const waveInGroup = Math.max(1, Math.min(per, Math.floor(Number(row?.waveInGroup)) || 1));
    return {
      wave: Math.max(1, Math.floor(Number(row?.wave)) || ((waveGroup - 1) * per + waveInGroup)),
      waveGroup,
      waveInGroup,
      fires: Math.max(0, Math.floor(Number(row?.firesExtinguished)) || 0),
    };
  });
}

function firesByWaveIsComplete(stats, rows) {
  if (Array.isArray(stats?.firesByWave)) return stats.firesByWaveComplete !== false;
  const waves = Math.max(0, Math.floor(Number(stats?.wavesCompleted)) || 0);
  return rows.length >= waves;
}

function firesByWaveTable(rows) {
  const per = Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);
  const groups = new Map();
  for (const row of rows) {
    if (!row) continue;
    const g = Math.max(1, Math.floor(Number(row.waveGroup)) || 1);
    const wig = Math.max(1, Math.min(per, Math.floor(Number(row.waveInGroup)) || 1));
    const fires = Math.max(0, Math.floor(Number(row.fires)) || 0);
    if (!groups.has(g)) groups.set(g, new Map());
    const slot = groups.get(g);
    slot.set(wig, (slot.get(wig) || 0) + fires);
  }
  const headers = ['Group', ...Array.from({ length: per }, (_, i) => `W${i + 1}`), 'Total'];
  const tableRows = [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([g, waves]) => {
      let total = 0;
      const cells = [`Group ${g}`];
      for (let i = 1; i <= per; i++) {
        if (!waves.has(i)) {
          cells.push('—');
          continue;
        }
        const n = waves.get(i);
        total += n;
        cells.push(String(n));
      }
      cells.push(String(total));
      return cells;
    });
  return simpleTable(headers, tableRows);
}

/** @param {Array<{ waveGroup?: number, waveInGroup?: number, stars?: number, perfect?: boolean }>} starsByWave */
function starGroupTableRows(starsByWave) {
  if (!Array.isArray(starsByWave) || starsByWave.length === 0) return [];
  const groups = new Map();
  for (const row of starsByWave) {
    if (!row) continue;
    const g = Math.max(1, Math.floor(Number(row.waveGroup)) || 1);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(row);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([g, waves]) => {
      const sorted = [...waves].sort(
        (a, b) => (a.waveInGroup || 0) - (b.waveInGroup || 0)
      );
      const group = evaluateGroupStars(sorted);
      const groupLabel = group.perfect ? 'Perfect' : `${group.stars} / 3`;
      const waveBits = sorted
        .map((w) => (w.perfect ? 'P' : String(w.stars ?? 0)))
        .join(' · ');
      return [`Group ${g}`, groupLabel, waveBits];
    });
}

function renderDetail(entry, entryIndex = null) {
  const el = document.getElementById('runHistoryDetail');
  if (!el) return;

  if (!entry) {
    el.innerHTML = '<div class="run-history-detail-placeholder">Select a run from the list</div>';
    return;
  }

  const sum = entry.summary || {};
  const s = entry.stats && typeof entry.stats === 'object' ? entry.stats : {};
  const statsArchived = Object.keys(s).length > 0;
  const fires = s.firesExtinguishedByType || sum.fires || {};
  const fireTotal = Object.values(fires).reduce((a, v) => a + (Number(v) || 0), 0);

  const combosByTier = s.combosByTier || {};
  const comboCountTotal = Object.values(combosByTier).reduce((a, v) => a + (Number(v) || 0), 0);
  const bestComboLabel = formatHighestComboLabel(s, sum);
  const comboTierRows = (CONFIG.COMBO_TIERS || [])
    .map((tier) => {
      const n = combosByTier[tier.id] || 0;
      if (!n) return null;
      return [titleCaseComboPhrase(tier.text || tier.id), String(n)];
    })
    .filter(Boolean);

  const vortexCombosByTier = s.vortexCombosByTier || {};
  const vortexComboCountTotal = Object.values(vortexCombosByTier).reduce(
    (a, v) => a + (Number(v) || 0),
    0,
  );
  const bestVortexComboLabel = formatHighestVortexComboLabel(s, sum);
  const vortexComboTierRows = (CONFIG.VORTEX_COMBO_TIERS || [])
    .map((tier) => {
      const n = vortexCombosByTier[tier.id] || 0;
      if (!n) return null;
      return [String(tier.text || tier.id), String(n)];
    })
    .filter(Boolean);

  const outcome = outcomePresentation(entry);
  const outcomeBadge = `<span class="run-history-outcome run-history-outcome--${escapeHtml(outcome.key)}">${escapeHtml(outcome.label)}</span>`;
  const deleteRunBtn = CONFIG.DEBUG_MODE && entryIndex != null
    ? `<button type="button" class="run-history-delete-btn" data-delete-run-index="${entryIndex}">Delete run</button>`
    : '';

  const wavesCleared = s.wavesCompleted ?? sum.wavesCompleted;
  const playerLevel = positiveStat(s.playerLevel ?? sum.playerLevel);
  const xpGained = nonNegativeStat(s.xpGained ?? sum.xpGained);
  const overviewCards = [
    statCard('Final score', (sum.finalScore != null ? Number(sum.finalScore).toLocaleString() : '—')),
    statCard('Waves cleared', wavesCleared != null ? String(wavesCleared) : '—'),
    statCard('Level', playerLevel != null ? String(playerLevel) : '—'),
    statCard('XP gained', xpGained != null ? xpGained.toLocaleString() : '—'),
    statCard('Fires extinguished', String(fireTotal)),
    statCard('Stars earned', String(s.starsEarned ?? sum.starsEarned ?? sumStarsEarned(s.starsByWave))),
    statCard('Perfect waves', String(s.perfectWaves ?? sum.perfectWaves ?? countPerfectWaves(s.starsByWave))),
  ];
  if (sum.reachedWaveGroup30 || s.reachedWaveGroup30) {
    const survivalSeconds = Math.max(
      0,
      Number(sum.waveGroup30SurvivalSeconds ?? s.waveGroup30SurvivalSeconds) || 0
    );
    overviewCards.splice(4, 0, statCard('Wave 30-1 survived', formatClockMinutesSeconds(survivalSeconds)));
  }

  const flags = [];
  if (runWasLoadedAfterDeath(entry)) {
    flags.push('<span class="run-history-pill">Loaded after death</span>');
  }
  if (runHadDebug(entry)) {
    flags.push('<span class="run-history-pill run-history-pill--debug">Debugging used</span>');
  }
  if (s.campaignVictory) flags.push('<span class="run-history-pill run-history-pill--gold">Campaign complete</span>');
  if ((s.scenariosCompleted || 0) > 0) {
    flags.push(`<span class="run-history-pill">${s.scenariosCompleted} scenario(s)</span>`);
  }

  const fireRows = Object.entries(FIRE_LABELS)
    .map(([key, name]) => {
      const n = fires[key] || 0;
      if (!n) return null;
      return `<div class="run-history-fire-row"><span>${escapeHtml(name)}</span><span class="run-history-fire-n">${n}</span></div>`;
    })
    .filter(Boolean);

  const powerEntries = Object.entries(s.powerUpsPurchased || {}).filter(([, c]) => c > 0);
  const powerRows = powerEntries.map(([id, c]) => [`${powerUpName(id)}`, String(c)]);

  const shopSummary = Array.isArray(s.shopPurchaseSummary) ? s.shopPurchaseSummary : null;
  const legacyShop = Array.isArray(s.shopPurchases) ? s.shopPurchases : [];
  let shopRows;
  let shopNote = '';
  if (shopSummary) {
    shopRows = shopSummary.map((p) => [
      shopPurchaseLabel(p),
      String(p.count ?? 1),
      formatMoney(p.currency),
      `Group ${p.waveGroup ?? '—'}`,
    ]);
    if (s.shopPurchaseSummaryComplete === false) {
      shopNote = '<p class="run-history-muted">Only the most recent purchases were saved for this run.</p>';
    }
  } else {
    shopRows = legacyShop.slice(0, TABLE_CAP).map((p) => {
      const label = shopPurchaseLabel(p);
      const ctx = waveCtxLabel(p);
      return [label, '1', formatMoney(p.currency), escapeHtml(ctx || '—')];
    });
    if (legacyShop.length >= 30) {
      shopNote = '<p class="run-history-muted">Only the most recent purchases were saved for this run.</p>';
    }
  }

  const fireWaveRows = firesByWaveRows(s);
  const fireWaveComplete = firesByWaveIsComplete(s, fireWaveRows);
  const fireWaveNote = !fireWaveComplete && fireWaveRows.length
    ? '<p class="run-history-muted">Only the most recent waves were saved for this run.</p>'
    : '';

  const towerBuy = Array.isArray(s.towerShopPurchases) ? s.towerShopPurchases : [];
  const towerBuyRows = towerBuy.map(p => [
    towerTypeLabel(p.towerType),
    escapeHtml(waveCtxLabel(p)),
    p.runStatsInstanceId != null ? `#${p.runStatsInstanceId}` : '—',
  ]);
  const towerBuyNote = s.towerShopPurchasesComplete === false
    ? '<p class="run-history-muted">Only the most recent tower purchases were saved for this run.</p>'
    : '';

  const groveSource = Array.isArray(s.groveDamageByWave) ? s.groveDamageByWave : [];
  const groveRows = groveSource.map(r => [
    escapeHtml(waveCtxLabel(r)),
    (typeof r.damage === 'number' ? r.damage.toFixed(1) : '—'),
  ]);
  const groveIncomplete = s.groveDamageComplete === false
    || (s.groveDamageComplete == null && groveSource.length > 0 && groveSource.length < (s.wavesCompleted || 0));
  const groveNote = groveIncomplete
    ? '<p class="run-history-muted">Only the most recent waves were saved for this run.</p>'
    : '';

  el.innerHTML = `
    <div class="run-history-detail-inner">
      ${
        statsArchived
          ? ''
          : '<p class="run-history-muted" style="margin-bottom:12px;">Summary only — detailed event log is not kept in browser storage (see active save for full run stats).</p>'
      }
      <header class="run-history-detail-header">
        <div class="run-history-detail-headline">
          <span class="run-history-detail-date">${escapeHtml(formatDate(entry.savedAt))}${historyAsterisksHtml(entry)}</span>
          ${outcomeBadge}
          ${deleteRunBtn}
        </div>
      </header>
      ${
        runWasLoadedAfterDeath(entry)
          ? '<p class="run-history-resume-note">This run was continued from a save after a previous death.</p>'
          : ''
      }
      ${
        runHadDebug(entry)
          ? '<p class="run-history-debug-note">Debugging mode was turned on at some point during this run.</p>'
          : ''
      }

      <div class="run-history-stat-grid">
        ${overviewCards.join('')}
      </div>
      ${flags.length ? `<div class="run-history-flag-row">${flags.join('')}</div>` : ''}

      ${accordionSection(
        'Stars',
        (s.starsByWave && s.starsByWave.length)
          ? simpleTable(['Realm', 'Group', 'Waves'], starGroupTableRows(s.starsByWave))
          : '<p class="run-history-muted">No stars recorded this run.</p>'
      )}

      ${accordionSection(
        'Currency & shop',
        `<div class="run-history-stat-grid run-history-stat-grid--small">
        ${statCard('Currency spent', formatMoney(s.currencySpentTotal || 0))}
        ${statCard('Tree Juice bought', String(s.townHealthUpgradesPurchased ?? 0))}
        ${statCard('Upgrade plans used', String(s.upgradePlansUsed ?? 0), {
          sub: `Shop ${s.upgradePlansFromShop ?? 0} · Dig/grp ${s.upgradePlansFromDigOrGroup ?? 0} · Map ${s.upgradePlansFromMapDrops ?? 0}`,
        })}
        ${statCard('Movement tokens', `${s.movementTokensUsed ?? 0} used`, {
          sub: `Shop ${s.movementTokensFromShop ?? 0} · Dig ${s.movementTokensFromDig ?? 0} · Map ${s.movementTokensFromMapDrops ?? 0}`,
        })}
      </div>`
      )}

      ${accordionSection(
        'Fires extinguished by type',
        fireRows.length
          ? `<div class="run-history-fire-grid">${fireRows.join('')}</div>`
          : '<p class="run-history-muted">No fires recorded in this run archive.</p>'
      )}

      ${accordionSection(
        'Fires extinguished by wave',
        `${fireWaveNote}${firesByWaveTable(fireWaveRows)}`
      )}

      ${accordionSection(
        'Fire combos',
        `<div class="run-history-stat-grid run-history-stat-grid--small">
        ${statCard('Best combo', bestComboLabel ? escapeHtml(bestComboLabel) : '—')}
        ${statCard('Combo XP earned', (s.comboXpTotal ?? 0).toLocaleString())}
        ${statCard('Combos achieved', String(comboCountTotal))}
      </div>
      ${
        comboTierRows.length
          ? simpleTable(['Tier', 'Count'], comboTierRows)
          : '<p class="run-history-muted">No combos recorded this run.</p>'
      }`
      )}

      ${accordionSection(
        'Vortex combos',
        `<div class="run-history-stat-grid run-history-stat-grid--small">
        ${statCard('Best vortex combo', bestVortexComboLabel ? escapeHtml(bestVortexComboLabel) : '—')}
        ${statCard('Vortex combo XP', (s.vortexComboXpTotal ?? 0).toLocaleString())}
        ${statCard('Vortex combos', String(vortexComboCountTotal))}
      </div>
      ${
        vortexComboTierRows.length
          ? simpleTable(['Tier', 'Count'], vortexComboTierRows)
          : '<p class="run-history-muted">No vortex combos recorded this run.</p>'
      }`
      )}

      ${accordionSection(
        'Actions',
        `<div class="run-history-stat-grid run-history-stat-grid--small">
        ${statCard('Tower rotations', String(s.towerRotations ?? 0))}
        ${statCard('Movement repositions', String(s.movementTokenRepositions ?? 0))}
        ${statCard('Suppression bombs detonated', String(s.suppressionBombsDetonated ?? 0))}
        ${statCard('Water tanks', `${s.waterTanksCollected ?? 0} cleared`, {
          sub: `${s.waterTanksLostToFire ?? 0} lost to fire`,
        })}
      </div>`
      )}

      ${accordionSection(
        'Permanent power-ups purchased',
        powerRows.length
          ? simpleTable(['Power-up', 'Count'], powerRows)
          : '<p class="run-history-muted">None.</p>'
      )}

      ${accordionSection(
        'Shop purchases',
        `${simpleTable(['Item', 'Qty', '$', 'Group'], shopRows)}${shopNote}`
      )}

      ${accordionSection(
        'Towers bought',
        `${simpleTable(['Type', 'When', 'ID'], towerBuyRows)}${towerBuyNote}`
      )}

      ${accordionSection(
        'Grove damage by wave',
        `${groveNote}${simpleTable(['When', 'Damage (HP)'], groveRows)}`
      )}
    </div>
  `;
}

let listClickHandler = null;

function populateList() {
  const listEl = document.getElementById('runHistoryList');
  if (!listEl) return;

  const raw = getRunHistoryFromStorage();
  const entries = raw.slice().reverse();

  if (!entries.length) {
    listEl.innerHTML = '<div class="run-history-empty">No runs in history yet.<br><span class="run-history-muted">History is saved when a run ends in game over.</span></div>';
    renderDetail(null);
    return;
  }

  listEl.innerHTML = entries
    .map((entry, i) => {
      const idx = raw.length - 1 - i;
      const score = entry.summary?.finalScore != null ? Number(entry.summary.finalScore).toLocaleString() : '—';
      const wave = entry.summary?.finalWave != null ? entry.summary.finalWave : '—';
      const date = formatDate(entry.savedAt);
      const wave30Survival = entry.summary?.reachedWaveGroup30
        ? formatClockMinutesSeconds(entry.summary.waveGroup30SurvivalSeconds)
        : null;
      const wave30Meta = wave30Survival != null ? ` · 30-1 ${wave30Survival}` : '';
      const bestCombo = formatHighestComboLabel(entry.stats, entry.summary);
      const bestVortex = formatHighestVortexComboLabel(entry.stats, entry.summary);
      const comboMeta = bestCombo ? ` · ${escapeHtml(bestCombo)}` : '';
      const vortexMeta = bestVortex ? ` · ${escapeHtml(bestVortex)}` : '';
      const starsEarned = entry.summary?.starsEarned ?? entry.stats?.starsEarned ?? sumStarsEarned(entry.stats?.starsByWave);
      const starsMeta = starsEarned > 0 ? ` · ${starsEarned}★` : '';
      const marks = historyAsterisksHtml(entry);
      return `
      <button type="button" class="run-history-list-item" data-entry-index="${idx}">
        <span class="run-history-list-date">${escapeHtml(date)}${marks}</span>
        <span class="run-history-list-meta">${escapeHtml(outcomePresentation(entry).label)} · Wave ${escapeHtml(String(wave))}${escapeHtml(wave30Meta)} · ${escapeHtml(score)} pts${starsMeta}${comboMeta}${vortexMeta}</span>
      </button>`;
    })
    .join('');

  if (listClickHandler) {
    listEl.removeEventListener('click', listClickHandler);
  }
  listClickHandler = e => {
    const btn = e.target.closest('.run-history-list-item');
    if (!btn || !listEl.contains(btn)) return;
    const idx = Number(btn.dataset.entryIndex);
    if (Number.isNaN(idx)) return;
    const all = getRunHistoryFromStorage();
    const entry = all[idx];
    if (!entry) return;
    listEl.querySelectorAll('.run-history-list-item').forEach(b => b.classList.remove('is-selected'));
    btn.classList.add('is-selected');
    renderDetail(entry, idx);
  };
  listEl.addEventListener('click', listClickHandler);

  requestAnimationFrame(() => {
    const firstBtn = listEl.querySelector('.run-history-list-item');
    if (firstBtn) firstBtn.click();
  });
}

export function openRunHistoryModal() {
  const modal = document.getElementById('runHistoryModal');
  if (modal) {
    openModalOverlay(modal);
    populateList();
  }
}

export function closeRunHistoryModal() {
  const modal = document.getElementById('runHistoryModal');
  if (modal) closeModalOverlay(modal);
}

export function wireRunHistoryModal() {
  const openBtn = document.getElementById('openRunHistoryBtn');
  const closeBtn = document.getElementById('closeRunHistoryModalBtn');
  const resetBtn = document.getElementById('resetRunHistoryModalBtn');
  const modal = document.getElementById('runHistoryModal');

  if (openBtn) {
    openBtn.addEventListener('click', () => openRunHistoryModal());
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeRunHistoryModal());
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmModal({
        title: 'Reset run history?',
        message: 'This will permanently delete all saved run history for this player profile.',
        confirmText: 'Reset History',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-red',
      });
      if (!confirmed) return;
      clearRunHistoryFromStorage();
      populateList();
      showActionToast('Run history reset.', 'warning');
    });
  }
  const detailEl = document.getElementById('runHistoryDetail');
  if (detailEl) {
    detailEl.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-delete-run-index]');
      if (!btn || !CONFIG.DEBUG_MODE) return;
      const idx = Number(btn.dataset.deleteRunIndex);
      if (!Number.isInteger(idx) || idx < 0) return;
      const confirmed = await showConfirmModal({
        title: 'Delete this run?',
        message: 'This removes only the selected run from history.',
        confirmText: 'Delete Run',
        cancelText: 'Cancel',
        confirmButtonClass: 'cta-red',
      });
      if (!confirmed) return;
      if (!deleteRunHistoryEntry(idx)) {
        showActionToast('Could not delete that run.', 'warning');
        return;
      }
      populateList();
      showActionToast('Run deleted.', 'warning');
    });
  }
  if (modal) {
    modal.addEventListener('click', e => {
      if (e.target === modal) {
        closeRunHistoryModal();
      }
    });
  }
}
