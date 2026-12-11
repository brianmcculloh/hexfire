// Lore screen — every hero and boss, their power, and the lines they speak.

import { CONFIG } from '../config.js';
import {
  BOSS_PATTERNS,
  DEFAULT_HERO_BOSS_WAVE_SPEECH,
  DEFAULT_HERO_POWER,
  FINAL_STAND_SPEECH,
  HERO_PATTERNS,
  VICTORY_SPEECH_PLACEHOLDERS,
} from '../patterns.js';
import { getHeroPortraitSpriteGroup, getWaveGroupName } from '../configHelpers.js';
import {
  isBestiaryBossUnlocked,
  isBestiaryHeroUnlocked,
  isBestiarySpeechUnlocked,
  prepareBestiaryProgress,
} from './bestiaryUnlocks.js';
import { closeModalOverlay, openModalOverlay } from './modal.js';
import { assetUrl } from './assetUrl.js';

/** @typedef {'heroes' | 'bosses'} LoreTab */

/** @type {LoreTab} */
let activeTab = 'heroes';

const GROVE_INCARNATE_NAME = 'Grove Incarnate';
const KING_OF_FLAME_NAME = 'King of Flame';

/**
 * @param {object|null|undefined} power
 * @returns {boolean}
 */
function isDefaultKnightPower(power) {
  return power?.type === DEFAULT_HERO_POWER.type && power?.name === DEFAULT_HERO_POWER.name;
}

const BOSS_WAVE = Math.max(1, Math.floor(Number(CONFIG.WAVES_PER_GROUP)) || 5);

/**
 * @typedef {'story' | 'wave-complete' | 'boss-intro' | 'boss-defeat' | 'boss-wave' | 'cast'} SpeechKind
 * @typedef {{ html: string, group: number, wave: number | null, kind: SpeechKind }} SpeechEntry
 */

/**
 * @param {Set<string>} seen
 * @param {SpeechEntry[]} out
 * @param {unknown} value
 * @param {{ group: number, wave: number | null, kind: SpeechKind }} meta
 */
function addSpeechEntry(seen, out, value, meta) {
  if (value == null) return;
  if (Array.isArray(value)) {
    value.forEach((item) => addSpeechEntry(seen, out, item, meta));
    return;
  }
  if (typeof value !== 'string') return;
  const html = value.trim();
  if (!html || seen.has(html)) return;
  const visible = html.replace(/<[^>]*>/g, '').replace(/&[a-z0-9#]+;/gi, ' ').trim();
  if (!visible) return;
  seen.add(html);
  out.push({ html, group: meta.group, wave: meta.wave, kind: meta.kind });
}

/**
 * One story line per wave in the group: placement, then the wave-complete reply.
 * @param {Set<string>} seen
 * @param {SpeechEntry[]} out
 * @param {unknown} bubbles
 * @param {number} group
 */
function addHeroStory(seen, out, bubbles, group) {
  if (!Array.isArray(bubbles)) return;
  bubbles.forEach((bubble, index) => {
    const wave = index + 1;
    if (bubble && typeof bubble === 'object') {
      const entry = /** @type {{ placement?: unknown, complete?: unknown }} */ (bubble);
      addSpeechEntry(seen, out, entry.placement, { group, wave, kind: 'story' });
      addSpeechEntry(seen, out, entry.complete, { group, wave, kind: 'wave-complete' });
      return;
    }
    const meta = { group, wave, kind: /** @type {SpeechKind} */ ('story') };
    addSpeechEntry(seen, out, bubble, meta);
  });
}

/**
 * @param {Set<string>} seen
 * @param {SpeechEntry[]} out
 * @param {object | null | undefined} pattern
 * @param {number} group
 */
function addBossStory(seen, out, pattern, group) {
  const bubbles = Array.isArray(pattern?.speechBubbles) ? pattern.speechBubbles : [];
  addSpeechEntry(seen, out, bubbles[0], { group, wave: BOSS_WAVE, kind: 'boss-intro' });
  addSpeechEntry(seen, out, bubbles[1], { group, wave: null, kind: 'boss-defeat' });
  for (let i = 2; i < bubbles.length; i++) {
    addSpeechEntry(seen, out, bubbles[i], { group, wave: null, kind: 'cast' });
  }
}

/**
 * @param {number} group
 * @param {object} pattern
 * @returns {SpeechEntry[]}
 */
function collectHeroSpeeches(group, pattern) {
  const out = [];
  const seen = new Set();
  addHeroStory(seen, out, pattern.speechBubbles, group);
  addSpeechEntry(seen, out, pattern.bossWaveSpeech, { group, wave: BOSS_WAVE, kind: 'boss-wave' });
  for (const power of pattern.powers || []) {
    addSpeechEntry(seen, out, power.whenMetaLocked?.bossWaveSpeech, { group, wave: null, kind: 'cast' });
    addSpeechEntry(seen, out, power.activationSpeech, { group, wave: null, kind: 'cast' });
    addSpeechEntry(seen, out, power.whenMetaLocked?.activationSpeech, { group, wave: null, kind: 'cast' });
  }
  addSpeechEntry(seen, out, VICTORY_SPEECH_PLACEHOLDERS[group], { group, wave: null, kind: 'cast' });
  addSpeechEntry(seen, out, FINAL_STAND_SPEECH[group], { group, wave: null, kind: 'cast' });
  return out;
}

/**
 * @param {object} pattern
 * @param {number} group
 * @returns {SpeechEntry[]}
 */
function collectBossSpeeches(pattern, group) {
  const out = [];
  const seen = new Set();
  addBossStory(seen, out, pattern, group);
  addSpeechEntry(seen, out, pattern.powerActivationSpeech, { group, wave: null, kind: 'cast' });
  for (const ability of pattern.abilities || []) {
    addSpeechEntry(seen, out, ability.activationSpeech, { group, wave: null, kind: 'cast' });
  }
  return out;
}

/**
 * @param {Record<string, object>} table
 * @returns {{ group: number, pattern: object }[]}
 */
function sortedPatterns(table) {
  return Object.keys(table)
    .map((key) => Number(key))
    .filter((n) => Number.isFinite(n) && table[n])
    .sort((a, b) => a - b)
    .map((group) => ({ group, pattern: table[group] }));
}

/**
 * Grove Incarnate appears on several wave groups. Show him once, with every line in order.
 * @returns {{ group: number, pattern: object, groups: number[] }[]}
 */
function heroEntries() {
  const entries = sortedPatterns(HERO_PATTERNS);
  /** @type {number[]} */
  const incarnateGroups = [];
  /** @type {{ group: number, pattern: object, groups: number[] }[]} */
  const rest = [];
  for (const entry of entries) {
    if (entry.pattern?.name === GROVE_INCARNATE_NAME) {
      incarnateGroups.push(entry.group);
    } else {
      rest.push({ ...entry, groups: [entry.group] });
    }
  }
  if (incarnateGroups.length === 0) return rest;
  const first = incarnateGroups[0];
  rest.push({
    group: first,
    pattern: HERO_PATTERNS[first],
    groups: incarnateGroups,
  });
  return rest;
}

/**
 * King of Flame appears on several wave groups. Show him once, with every line in order.
 * @returns {{ group: number, pattern: object, groups: number[] }[]}
 */
function bossEntries() {
  const entries = sortedPatterns(BOSS_PATTERNS);
  /** @type {number[]} */
  const kingGroups = [];
  /** @type {{ group: number, pattern: object, groups: number[] }[]} */
  const rest = [];
  for (const entry of entries) {
    if (entry.pattern?.name === KING_OF_FLAME_NAME) {
      kingGroups.push(entry.group);
    } else {
      rest.push({ ...entry, groups: [entry.group] });
    }
  }
  if (kingGroups.length === 0) return rest;
  const first = kingGroups[0];
  rest.push({
    group: first,
    pattern: BOSS_PATTERNS[first],
    groups: kingGroups,
  });
  return rest;
}

/**
 * @param {number[]} groups
 * @returns {object[]}
 */
function collectMergedBossPowers(groups) {
  /** @type {object[]} */
  const powers = [];
  const seen = new Set();
  for (const group of groups) {
    for (const power of BOSS_PATTERNS[group]?.abilities || []) {
      const key = `${power.name || ''}|${power.description || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      powers.push(power);
    }
  }
  return powers;
}

/**
 * Intro and defeat lines first, then cast lines.
 * @param {number[]} groups
 * @returns {SpeechEntry[]}
 */
function collectMergedBossSpeeches(groups) {
  const out = [];
  const seen = new Set();
  for (const group of groups) {
    addBossStory(seen, out, BOSS_PATTERNS[group], group);
  }
  for (const group of groups) {
    const pattern = BOSS_PATTERNS[group];
    if (!pattern) continue;
    addSpeechEntry(seen, out, pattern.powerActivationSpeech, { group, wave: null, kind: 'cast' });
    for (const ability of pattern.abilities || []) {
      addSpeechEntry(seen, out, ability.activationSpeech, { group, wave: null, kind: 'cast' });
    }
  }
  return out;
}

/**
 * @param {number[]} groups
 * @returns {string}
 */
function realmLabel(groups) {
  const names = [];
  for (const group of groups) {
    const name = getWaveGroupName(group);
    if (name && names[names.length - 1] !== name) names.push(name);
  }
  if (names.length <= 1) return names[0] || '';
  return `${names[0]} – ${names[names.length - 1]}`;
}

/**
 * @param {number[]} groups
 * @returns {object[]}
 */
function collectMergedHeroPowers(groups) {
  /** @type {object[]} */
  const powers = [];
  const seen = new Set();
  for (const group of groups) {
    for (const power of HERO_PATTERNS[group]?.powers || []) {
      if (isDefaultKnightPower(power)) continue;
      const key = `${power.name || ''}|${power.description || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      powers.push(power);
    }
  }
  if (powers.length > 0) return powers;
  return HERO_PATTERNS[groups[0]]?.powers || [];
}

/**
 * Narrative lines first, then cast lines, then victory lines.
 * @param {number[]} groups
 * @returns {SpeechEntry[]}
 */
function collectMergedHeroSpeeches(groups) {
  const out = [];
  const seen = new Set();
  for (const group of groups) {
    addHeroStory(seen, out, HERO_PATTERNS[group]?.speechBubbles, group);
  }
  for (const group of groups) {
    const pattern = HERO_PATTERNS[group];
    if (!pattern) continue;
    if (pattern.bossWaveSpeech && pattern.bossWaveSpeech !== DEFAULT_HERO_BOSS_WAVE_SPEECH) {
      addSpeechEntry(seen, out, pattern.bossWaveSpeech, { group, wave: BOSS_WAVE, kind: 'boss-wave' });
    }
    for (const power of pattern.powers || []) {
      if (isDefaultKnightPower(power)) continue;
      addSpeechEntry(seen, out, power.whenMetaLocked?.bossWaveSpeech, { group, wave: null, kind: 'cast' });
      addSpeechEntry(seen, out, power.activationSpeech, { group, wave: null, kind: 'cast' });
      addSpeechEntry(seen, out, power.whenMetaLocked?.activationSpeech, { group, wave: null, kind: 'cast' });
    }
  }
  for (const group of groups) {
    addSpeechEntry(seen, out, VICTORY_SPEECH_PLACEHOLDERS[group], { group, wave: null, kind: 'cast' });
    addSpeechEntry(seen, out, FINAL_STAND_SPEECH[group], { group, wave: null, kind: 'cast' });
  }
  return out;
}

/**
 * @param {number} group
 * @returns {string}
 */
function bossPortraitUrl(group) {
  const cap = Math.max(1, Math.floor(Number(CONFIG.FINAL_WAVE_GROUP)) || 22);
  const portraitGroup = Math.min(Math.max(1, group), cap);
  return assetUrl(`assets/images/creatures/group${portraitGroup}.png`);
}

/**
 * @param {number} group
 * @returns {string}
 */
function heroPortraitUrl(group) {
  const portraitGroup = getHeroPortraitSpriteGroup(group);
  return assetUrl(`assets/images/creatures/hero${portraitGroup}.png`);
}

/**
 * @param {HTMLElement} parent
 * @param {object[]} powers
 * @param {boolean} locked
 * @param {'heroes' | 'bosses'} kind
 */
function appendPowers(parent, powers, locked, kind) {
  const gradientClass = kind === 'bosses' ? 'text-gradient-fire' : 'text-gradient-grove';
  for (const power of powers || []) {
    if (!power?.name && !power?.description) continue;
    const block = document.createElement('div');
    block.className = kind === 'bosses' ? 'lore-power lore-power--boss' : 'lore-power';

    const plate = document.createElement('div');
    plate.className = kind === 'bosses' ? 'lore-power-nameplate lore-power-nameplate--boss' : 'lore-power-nameplate';
    const name = document.createElement('div');
    name.className = locked || !power.name
      ? 'lore-power-name'
      : `lore-power-name ${gradientClass}`;
    name.textContent = locked ? '???' : (power.name || '???');
    plate.appendChild(name);
    block.appendChild(plate);

    const hasDesc = Boolean(power.description || locked);
    const altText = power.whenMetaLocked?.description;
    const hasAlt = !locked && typeof altText === 'string' && altText.trim()
      && altText.trim() !== (power.description || '').trim();
    if (hasDesc || hasAlt) {
      const detail = document.createElement('div');
      detail.className = 'lore-power-detail';
      if (hasDesc) {
        const desc = document.createElement('p');
        desc.className = 'lore-power-desc';
        desc.textContent = locked ? '???' : power.description;
        detail.appendChild(desc);
      }
      if (hasAlt) {
        const alt = document.createElement('p');
        alt.className = 'lore-power-desc lore-power-desc-alt';
        alt.textContent = `Before unlock: ${altText.trim()}`;
        detail.appendChild(alt);
      }
      block.appendChild(detail);
    }
    parent.appendChild(block);
  }
}

/**
 * Hide the bottom fade once the speech list is scrolled to the end.
 * Measured after layout, because these cards are built before the overlay is shown.
 * @param {HTMLElement} scroll
 */
function watchSpeechScrollFade(scroll) {
  const update = () => {
    if (!scroll.isConnected || scroll.clientHeight === 0) {
      scroll.classList.remove('is-at-end');
      return;
    }
    const atEnd = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2;
    scroll.classList.toggle('is-at-end', atEnd);
  };
  scroll.addEventListener('scroll', update, { passive: true });
  requestAnimationFrame(update);
}

/**
 * Bestiary dialog is plain white. In-game bubbles keep their color and animation classes.
 * @param {string} html
 * @returns {string}
 */
function speechToPlainText(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = String(html || '').replace(/<br\s*\/?>/gi, '\n');
  return (tmp.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Lines for one realm open from the top through the furthest line already earned.
 * A later readable line opens every line above it. The next realm on a shared card
 * stays on its own track, so finishing an earlier realm does not reveal it.
 * @param {SpeechEntry[]} speeches
 * @param {import('./bestiaryUnlocks.js').BestiaryProgress} progress
 * @returns {boolean[]}
 */
function speechUnlockFlags(speeches, progress) {
  const flags = speeches.map((entry) => isBestiarySpeechUnlocked(entry, progress));
  /** @type {Map<number, number>} */
  const lastUnlocked = new Map();
  for (let i = 0; i < speeches.length; i++) {
    if (!flags[i]) continue;
    lastUnlocked.set(speeches[i].group, i);
  }
  for (let i = 0; i < speeches.length; i++) {
    const last = lastUnlocked.get(speeches[i].group);
    if (last != null && i < last) flags[i] = true;
  }
  return flags;
}

/**
 * @param {HTMLElement} parent
 * @param {SpeechEntry[]} speeches
 * @param {import('./bestiaryUnlocks.js').BestiaryProgress} progress
 */
function appendSpeeches(parent, speeches, progress) {
  if (!speeches.length) return;
  const panel = document.createElement('div');
  panel.className = 'lore-speech-log';
  const label = document.createElement('div');
  label.className = 'lore-speech-log-label';
  label.textContent = 'Speech Log';
  const scroll = document.createElement('div');
  scroll.className = 'lore-speech-log-scroll';
  scroll.setAttribute('tabindex', '0');
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'Speech log');
  const list = document.createElement('div');
  list.className = 'lore-speeches';
  const unlocked = speechUnlockFlags(speeches, progress);
  speeches.forEach((entry, index) => {
    const p = document.createElement('p');
    const open = unlocked[index];
    p.className = open ? 'lore-speech' : 'lore-speech is-locked';
    p.textContent = speechToPlainText(entry.html);
    if (!open) p.setAttribute('aria-hidden', 'true');
    list.appendChild(p);
  });
  scroll.appendChild(list);
  panel.appendChild(label);
  panel.appendChild(scroll);
  parent.appendChild(panel);
  watchSpeechScrollFade(scroll);
}

/**
 * @param {'heroes' | 'bosses'} kind
 * @param {{ group: number, pattern: object, groups?: number[] }} entry
 * @param {import('./bestiaryUnlocks.js').BestiaryProgress} progress
 * @returns {HTMLElement}
 */
function buildCard(kind, entry, progress) {
  const { group, pattern } = entry;
  const groups = entry.groups?.length ? entry.groups : [group];
  const known = kind === 'bosses'
    ? isBestiaryBossUnlocked(groups, progress)
    : isBestiaryHeroUnlocked(groups, progress);
  const card = document.createElement('article');
  card.className = `lore-card lore-card--${kind === 'bosses' ? 'boss' : 'hero'}${known ? '' : ' lore-card--locked'}`;
  card.setAttribute('role', 'listitem');

  const side = document.createElement('div');
  side.className = 'lore-card-side';

  const portrait = document.createElement('div');
  portrait.className = known ? 'lore-card-portrait' : 'lore-card-portrait is-locked';
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  img.src = kind === 'bosses' ? bossPortraitUrl(group) : heroPortraitUrl(groups[0]);
  portrait.appendChild(img);
  if (!known) {
    const mark = document.createElement('span');
    mark.className = 'lore-card-portrait-mystery';
    mark.textContent = '?';
    mark.setAttribute('aria-hidden', 'true');
    portrait.appendChild(mark);
  }

  const meta = document.createElement('div');
  meta.className = 'lore-card-meta';

  const heading = document.createElement('div');
  heading.className = kind === 'bosses' ? 'lore-nameplate lore-nameplate--boss' : 'lore-nameplate';

  const name = document.createElement('h3');
  name.className = 'lore-nameplate-name';
  name.textContent = known ? (pattern.name || 'Unknown') : '???';
  heading.appendChild(name);

  if (pattern.title || !known) {
    const title = document.createElement('span');
    title.className = 'lore-nameplate-title';
    title.textContent = known ? pattern.title : '???';
    heading.appendChild(title);
  }

  const realmName = realmLabel(groups);
  if (realmName || !known) {
    const realm = document.createElement('span');
    realm.className = 'lore-nameplate-realm';
    realm.textContent = known ? realmName : '???';
    heading.appendChild(realm);
  }

  meta.appendChild(heading);

  const speech = document.createElement('div');
  speech.className = 'lore-card-speech';

  if (kind === 'bosses' && groups.length > 1) {
    appendPowers(meta, collectMergedBossPowers(groups), !known, kind);
    appendSpeeches(speech, collectMergedBossSpeeches(groups), progress);
  } else if (kind === 'bosses') {
    appendPowers(meta, pattern.abilities, !known, kind);
    appendSpeeches(speech, collectBossSpeeches(pattern, group), progress);
  } else if (groups.length > 1) {
    appendPowers(meta, collectMergedHeroPowers(groups), !known, kind);
    appendSpeeches(speech, collectMergedHeroSpeeches(groups), progress);
  } else {
    appendPowers(meta, pattern.powers, !known, kind);
    appendSpeeches(speech, collectHeroSpeeches(group, pattern), progress);
  }

  side.appendChild(portrait);
  side.appendChild(meta);
  card.appendChild(side);
  card.appendChild(speech);
  return card;
}

/**
 * @param {LoreTab} tab
 */
function renderLore(tab) {
  const grid = document.getElementById('loreGrid');
  if (!grid) return;
  activeTab = tab;
  grid.replaceChildren();
  const progress = prepareBestiaryProgress();
  const entries = tab === 'bosses' ? bossEntries() : heroEntries();
  const fragment = document.createDocumentFragment();
  for (const entry of entries) {
    fragment.appendChild(buildCard(tab, entry, progress));
  }
  grid.appendChild(fragment);

  const heroesBtn = document.getElementById('loreHeroesTab');
  const bossesBtn = document.getElementById('loreBossesTab');
  const showHeroes = tab === 'heroes';
  heroesBtn?.classList.toggle('active', showHeroes);
  bossesBtn?.classList.toggle('active', !showHeroes);
  heroesBtn?.setAttribute('aria-selected', showHeroes ? 'true' : 'false');
  bossesBtn?.setAttribute('aria-selected', showHeroes ? 'false' : 'true');
}

export function openLoreModal() {
  const modal = document.getElementById('loreModal');
  if (!modal) return;
  renderLore(activeTab || 'heroes');
  const scroll = modal.querySelector('.lore-grid-wrap');
  if (scroll) scroll.scrollTop = 0;
  openModalOverlay(modal);
  modal.setAttribute('aria-hidden', 'false');
}

export function closeLoreModal() {
  const modal = document.getElementById('loreModal');
  if (!modal) return;
  closeModalOverlay(modal, {
    onDone: () => {
      modal.setAttribute('aria-hidden', 'true');
    },
  });
}

export function wireLoreModal() {
  const openBtn = document.getElementById('openLoreBtn');
  const closeBtn = document.getElementById('closeLoreBtn');
  const modal = document.getElementById('loreModal');
  const heroesBtn = document.getElementById('loreHeroesTab');
  const bossesBtn = document.getElementById('loreBossesTab');

  if (openBtn && openBtn.dataset.loreOpenBound !== '1') {
    openBtn.dataset.loreOpenBound = '1';
    openBtn.addEventListener('click', () => openLoreModal());
  }
  if (closeBtn && closeBtn.dataset.loreCloseBound !== '1') {
    closeBtn.dataset.loreCloseBound = '1';
    closeBtn.addEventListener('click', () => closeLoreModal());
  }
  if (heroesBtn && heroesBtn.dataset.loreTabBound !== '1') {
    heroesBtn.dataset.loreTabBound = '1';
    heroesBtn.addEventListener('click', () => {
      if (activeTab === 'heroes') return;
      renderLore('heroes');
      const scroll = modal?.querySelector('.lore-grid-wrap');
      if (scroll) scroll.scrollTop = 0;
    });
  }
  if (bossesBtn && bossesBtn.dataset.loreTabBound !== '1') {
    bossesBtn.dataset.loreTabBound = '1';
    bossesBtn.addEventListener('click', () => {
      if (activeTab === 'bosses') return;
      renderLore('bosses');
      const scroll = modal?.querySelector('.lore-grid-wrap');
      if (scroll) scroll.scrollTop = 0;
    });
  }
}
