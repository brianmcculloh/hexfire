// End-of-run highlight reel.
//
// One snapshot per category, taken only when that category's best is beaten:
// fire combo, vortex combo, dungeon flood, and perfect wave. Each snapshot is a
// handful of hex coordinates (capped), not a framebuffer or a resimulated wave.
// Playback pans the live camera across those hexes, redraws them, and then the
// existing end screen opens. The wave-complete modal is a menu, not a map
// moment, so a perfect wave stands in for it: the camera returns to the grove.

import { CONFIG, getWaveGroupName } from '../config.js';
import { axialToPixel, getHexVertices, getNeighbors } from './hexMath.js';
import { triggerChromaticAberration } from './chromaticAberration.js';
import { teardownStarCinematic } from '../systems/starSystem.js';

const MAX_CELLS = 80;
const KINDS = ['fire', 'vortex', 'dungeon', 'perfect'];
const KIND_ORDER = { fire: 0, vortex: 1, dungeon: 2, perfect: 3 };
const KIND_LABEL = {
  fire: 'Fire combo',
  vortex: 'Vortex combo',
  dungeon: 'Dungeon',
  perfect: 'Perfect wave',
};

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
}

function emptyMoments() {
  return { fire: null, vortex: null, dungeon: null, perfect: null };
}

function canRecord(gameState) {
  if (!gameState || gameState.tutorialMode) return false;
  if (CONFIG.DEBUG_MODE) return false;
  if (gameState.runStats?.data?.debugModeUsed) return false;
  return true;
}

function waveStamp(gameState, override) {
  const wave = Math.max(1, Math.floor(Number(override?.wave ?? gameState?.wave?.number)) || 1);
  const waveGroup = Math.max(
    1,
    Math.floor(Number(
      override?.waveGroup
      ?? gameState?.waveSystem?.currentWaveGroup
      ?? gameState?.wave?.currentGroup,
    )) || 1,
  );
  const waveInGroup = Math.max(
    1,
    Math.floor(Number(
      override?.waveInGroup
      ?? gameState?.waveSystem?.waveInGroup
      ?? gameState?.wave?.waveInGroup,
    )) || 1,
  );
  return { wave, waveGroup, waveInGroup };
}

/** Copy hex centers. A huge combo keeps an even spread of cells, including the rim. */
function packCells(cells) {
  const src = [];
  if (!Array.isArray(cells)) return src;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const q = Math.round(Number(c?.q));
    const r = Math.round(Number(c?.r));
    if (!Number.isFinite(q) || !Number.isFinite(r)) continue;
    src.push([q, r]);
  }
  if (src.length <= MAX_CELLS) return src;
  const out = [];
  const step = (src.length - 1) / (MAX_CELLS - 1);
  for (let i = 0; i < MAX_CELLS; i++) {
    out.push(src[Math.round(i * step)]);
  }
  return out;
}

function sanitizeColor(color) {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#FFD166';
}

function consider(gameState, kind, fields) {
  if (!canRecord(gameState)) return;
  const cells = fields.cells;
  if (!cells?.length) return;
  const book = gameState.runMoments || (gameState.runMoments = emptyMoments());
  const stamp = waveStamp(gameState, fields);
  const score = Number(fields.score);
  if (!Number.isFinite(score)) return;
  const prev = book[kind];
  if (prev && (score < prev.score || (score === prev.score && stamp.wave <= prev.wave))) return;
  const cq = Number(fields.center?.q);
  const cr = Number(fields.center?.r);
  book[kind] = {
    kind,
    score,
    wave: stamp.wave,
    waveGroup: stamp.waveGroup,
    waveInGroup: stamp.waveInGroup,
    title: String(fields.title || KIND_LABEL[kind] || 'Best moment').slice(0, 80),
    detail: String(fields.detail || '').slice(0, 80),
    color: sanitizeColor(fields.color),
    sfxKey: typeof fields.sfxKey === 'string' ? fields.sfxKey.slice(0, 48) : '',
    center: Number.isFinite(cq) && Number.isFinite(cr)
      ? { q: cq, r: cr }
      : { q: cells[0][0], r: cells[0][1] },
    cells,
  };
}

/**
 * @param {object} gameState
 * @param {{ score: number, title: string, color: string, sfxKey?: string, cells: Array<{q:number,r:number}>, center?: {q:number,r:number}, detail?: string }} fields
 */
export function noteFireComboMoment(gameState, fields) {
  const cells = packCells(fields?.cells);
  consider(gameState, 'fire', {
    score: fields?.score,
    title: fields?.title,
    detail: fields?.detail,
    color: fields?.color,
    sfxKey: fields?.sfxKey,
    center: fields?.center,
    cells,
  });
}

/** @param {object} gameState */
export function noteVortexComboMoment(gameState, fields) {
  const cells = packCells(fields?.cells);
  consider(gameState, 'vortex', {
    score: fields?.score,
    title: fields?.title,
    detail: fields?.detail,
    color: fields?.color,
    sfxKey: fields?.sfxKey,
    center: fields?.center,
    cells,
  });
}

/**
 * Highest-level dungeon flooded this run. Later floods win ties.
 * @param {object} gameState
 * @param {{ q: number, r: number, level: number, name?: string }} fields
 */
export function noteDungeonFloodMoment(gameState, fields) {
  const q = Math.round(Number(fields?.q));
  const r = Math.round(Number(fields?.r));
  if (!Number.isFinite(q) || !Number.isFinite(r)) return;
  const cells = [{ q, r }];
  try {
    for (const n of getNeighbors(q, r)) cells.push(n);
  } catch (_e) { /* the entrance hex alone is enough */ }
  const level = Math.max(1, Math.floor(Number(fields?.level)) || 1);
  consider(gameState, 'dungeon', {
    score: level,
    title: 'Dungeon Flooded',
    detail: fields?.name || `Level ${level}`,
    color: '#49D6FF',
    sfxKey: 'dungeon_flooded',
    center: { q, r },
    cells: packCells(cells),
  });
}

/**
 * Latest perfect wave. The grove hexes are the picture, since the
 * wave-complete screen itself is not a place on the map.
 * @param {object} gameState
 * @param {{ wave: number, waveGroup: number, waveInGroup: number }} stamp
 */
export function notePerfectWaveMoment(gameState, stamp) {
  const towns = gameState?.gridSystem?.getAllTownHexes?.() || [];
  const cells = packCells(towns);
  if (!cells.length) return;
  const centerHex = gameState.gridSystem?.getTownCenter?.();
  const wave = Math.max(1, Math.floor(Number(stamp?.wave)) || 1);
  consider(gameState, 'perfect', {
    ...stamp,
    score: wave,
    title: 'Perfect Wave',
    detail: 'Grove held',
    color: '#FFD166',
    sfxKey: 'star_show_perfect',
    center: centerHex && Number.isFinite(centerHex.q)
      ? { q: centerHex.q, r: centerHex.r }
      : { q: cells[0][0], r: cells[0][1] },
    cells,
  });
}

export function resetRunMoments(gameState) {
  if (!gameState) return;
  gameState.runMoments = emptyMoments();
}

function sanitizeMoment(raw, kind) {
  if (!raw || typeof raw !== 'object') return null;
  const score = Number(raw.score);
  const wave = Math.floor(Number(raw.wave));
  if (!Number.isFinite(score) || !Number.isFinite(wave)) return null;
  const cells = packCells(
    (Array.isArray(raw.cells) ? raw.cells : []).map((c) => (
      Array.isArray(c) ? { q: c[0], r: c[1] } : c
    )),
  );
  if (!cells.length) return null;
  const cq = Number(raw.center?.q);
  const cr = Number(raw.center?.r);
  return {
    kind,
    score,
    wave,
    waveGroup: Math.max(1, Math.floor(Number(raw.waveGroup)) || 1),
    waveInGroup: Math.max(1, Math.floor(Number(raw.waveInGroup)) || 1),
    title: String(raw.title || KIND_LABEL[kind] || 'Best moment').slice(0, 80),
    detail: String(raw.detail || '').slice(0, 80),
    color: sanitizeColor(raw.color),
    sfxKey: typeof raw.sfxKey === 'string' ? raw.sfxKey.slice(0, 48) : '',
    center: Number.isFinite(cq) && Number.isFinite(cr)
      ? { q: cq, r: cr }
      : { q: cells[0][0], r: cells[0][1] },
    cells,
  };
}

/** @returns {object|null} Plain data for the save file. Null when nothing was recorded. */
export function serializeRunMoments(gameState) {
  const book = gameState?.runMoments;
  if (!book) return null;
  const out = {};
  let any = false;
  for (const kind of KINDS) {
    const clean = sanitizeMoment(book[kind], kind);
    out[kind] = clean;
    if (clean) any = true;
  }
  return any ? out : null;
}

export function restoreRunMoments(gameState, raw) {
  if (!gameState) return;
  const book = emptyMoments();
  if (raw && typeof raw === 'object') {
    for (const kind of KINDS) book[kind] = sanitizeMoment(raw[kind], kind);
  }
  gameState.runMoments = book;
}

function hasAnyMoment(gameState) {
  const book = gameState?.runMoments;
  if (!book) return false;
  return KINDS.some((kind) => !!book[kind]);
}

/** True when this run should play a reel before its end screen. */
export function hasRunMomentClips(gameState) {
  if (!canRecord(gameState)) return false;
  return hasAnyMoment(gameState);
}

function formatMeta(moment) {
  let realm = '';
  try {
    realm = getWaveGroupName(moment.waveGroup) || '';
  } catch (_e) {
    realm = '';
  }
  const bits = [moment.detail, realm, `wave ${moment.waveGroup}-${moment.waveInGroup}`];
  return bits.filter(Boolean).join(' · ');
}

function buildClips(book) {
  const clips = [];
  for (const kind of KINDS) {
    const moment = book?.[kind];
    if (!moment) continue;
    clips.push({ ...moment, meta: formatMeta(moment) });
  }
  clips.sort((a, b) => a.wave - b.wave || (KIND_ORDER[a.kind] ?? 0) - (KIND_ORDER[b.kind] ?? 0));
  return clips;
}

function ensureReelEl() {
  let root = document.getElementById('momentReel');
  if (root) return root;
  root = document.createElement('div');
  root.id = 'momentReel';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="moment-reel-bar moment-reel-bar--top"></div>
    <div class="moment-reel-bar moment-reel-bar--bottom"></div>
    <div class="moment-reel-card">
      <div class="moment-reel-kicker"></div>
      <div class="moment-reel-title"></div>
      <div class="moment-reel-meta"></div>
    </div>
  `;
  document.body.appendChild(root);
  return root;
}

function hideReelEl() {
  document.getElementById('momentReel')?.classList.remove('is-on');
}

function showClipCaption(clip, index, total) {
  const root = ensureReelEl();
  root.classList.add('is-on');
  root.style.setProperty('--moment-color', clip.color);
  const kind = KIND_LABEL[clip.kind] || 'Best moment';
  const kicker = root.querySelector('.moment-reel-kicker');
  const title = root.querySelector('.moment-reel-title');
  const meta = root.querySelector('.moment-reel-meta');
  if (kicker) kicker.textContent = total > 1 ? `${kind} · ${index + 1} of ${total}` : kind;
  if (title) title.textContent = clip.title;
  if (meta) meta.textContent = clip.meta;
  const card = root.querySelector('.moment-reel-card');
  if (card) {
    card.classList.remove('is-in');
    void card.offsetWidth;
    card.classList.add('is-in');
  }
}

function playClipSound(clip) {
  const am = typeof window !== 'undefined' ? window.AudioManager : null;
  if (!am?.playSFX) return;
  if (clip.kind === 'perfect') {
    am.playSFX('star_show_perfect', { volumeMultiplier: 2.4, dedupeMs: 200 });
    return;
  }
  if (clip.sfxKey) am.playSFX(clip.sfxKey, { volume: 0.72, dedupeMs: 200 });
}

function playClipFx(gameState, clip) {
  const fx = gameState?.renderer?.impactFx;
  if (clip.kind === 'perfect') {
    fx?.blessingWash?.();
    return;
  }
  if (clip.kind === 'dungeon') {
    fx?.charge?.(clip.center.q, clip.center.r, 1.15, { rgb: [40, 190, 255] });
    return;
  }
  if (!prefersReducedMotion()) {
    triggerChromaticAberration({ ms: 420, px: clip.kind === 'vortex' ? 5 : 3 });
  }
}

function beginClip(gameState, reel) {
  const clip = reel.clips[reel.index];
  if (!clip) return;
  reel.clipLive = true;
  const mss = gameState.inputHandler?.getMapScrollSystem?.();
  mss?.endPan?.();
  mss?.scrollToShowHex?.(clip.center.q, clip.center.r, {
    horizontal: 'center',
    vertical: 'center',
    animated: !reel.reduced,
    duration: reel.reduced ? 0 : 920,
  });
  showClipCaption(clip, reel.index, reel.clips.length);
  playClipSound(clip);
  playClipFx(gameState, clip);
}

function unduck(reel) {
  if (!reel?.ducked) return;
  reel.ducked = false;
  const am = typeof window !== 'undefined' ? window.AudioManager : null;
  am?.setMusicPaused?.(false, { resumeWaveMusic: true });
}

function finishMomentReel(gameState) {
  const reel = gameState?.momentReel;
  if (!reel) return;
  const done = reel.onDone;
  reel.playing = false;
  reel.onDone = null;
  if (reel.onKey) {
    document.removeEventListener('keydown', reel.onKey, true);
    reel.onKey = null;
  }
  unduck(reel);
  hideReelEl();
  if (gameState) gameState.momentReel = null;
  try {
    done?.();
  } catch (err) {
    console.error('Moment reel completion failed', err);
  }
}

/** Stop a reel without opening the end screen. Used when a new game starts. */
export function cancelMomentReel(gameState) {
  const reel = gameState?.momentReel;
  if (!reel) {
    hideReelEl();
    return;
  }
  reel.playing = false;
  reel.onDone = null;
  if (reel.onKey) {
    document.removeEventListener('keydown', reel.onKey, true);
    reel.onKey = null;
  }
  unduck(reel);
  if (gameState) gameState.momentReel = null;
  hideReelEl();
}

/**
 * Play the reel, then call onDone. With nothing recorded, onDone runs immediately.
 * A second call while a reel is already playing is ignored so the first ending wins.
 * @param {object} gameState
 * @param {() => void} [onDone]
 */
export function playMomentReel(gameState, onDone) {
  const done = typeof onDone === 'function' ? onDone : () => {};
  if (!gameState || gameState.momentReel?.playing) return;
  if (!hasRunMomentClips(gameState)) {
    done();
    return;
  }
  const clips = buildClips(gameState.runMoments);
  if (!clips.length) {
    done();
    return;
  }
  try {
    teardownStarCinematic();
  } catch (_e) { /* the map just needs to be visible */ }
  const reduced = prefersReducedMotion();
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('keydown', onKey, true);
  let ducked = false;
  if (!gameState.gameOver && typeof window !== 'undefined' && window.AudioManager?.setMusicPaused) {
    window.AudioManager.setMusicPaused(true);
    ducked = true;
  }
  gameState.momentReel = {
    playing: true,
    clips,
    index: 0,
    elapsed: 0,
    clipLive: false,
    clipDur: reduced ? 1.7 : 3.05,
    reduced,
    ducked,
    onKey,
    onDone: done,
  };
  try {
    beginClip(gameState, gameState.momentReel);
  } catch (err) {
    console.error('Moment reel failed to start', err);
    finishMomentReel(gameState);
  }
}

/** Advance the reel. Called from the render loop so the camera and caption stay in step. */
export function tickMomentReel(gameState, frameDelta) {
  const reel = gameState?.momentReel;
  if (!reel?.playing) return;
  if (!reel.clipLive) {
    try {
      beginClip(gameState, reel);
    } catch (err) {
      console.error('Moment reel failed to advance', err);
      finishMomentReel(gameState);
      return;
    }
  }
  const dt = Math.min(0.05, Math.max(0, Number(frameDelta) || 0));
  reel.elapsed += dt;
  if (reel.elapsed < reel.clipDur) return;
  reel.index += 1;
  reel.elapsed = 0;
  reel.clipLive = false;
  if (reel.index >= reel.clips.length) {
    finishMomentReel(gameState);
    return;
  }
  try {
    beginClip(gameState, reel);
  } catch (err) {
    console.error('Moment reel failed to advance', err);
    finishMomentReel(gameState);
  }
}

function withAlpha(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  if (!Number.isFinite(n)) return `rgba(255, 209, 102, ${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function easeOut(t) {
  const u = Math.max(0, Math.min(1, t));
  return 1 - (1 - u) * (1 - u) * (1 - u);
}

/** Screen position of a hex center. Call after the world zoom transform has ended. */
function screenOf(renderer, q, r) {
  const world = axialToPixel(q, r);
  if (typeof renderer.worldToScreen === 'function') return renderer.worldToScreen(world.x, world.y);
  return { x: world.x + renderer.offsetX, y: world.y + renderer.offsetY };
}

/**
 * Redraw the saved hexes in screen space. Call after the world zoom transform ends.
 * @param {object} renderer
 * @param {object} reel
 */
export function drawMomentReel(renderer, reel) {
  if (!renderer?.ctx || !reel?.playing) return;
  const clip = reel.clips[reel.index];
  if (!clip?.cells?.length || !reel.clipLive) return;
  const ctx = renderer.ctx;
  const t = reel.elapsed;
  const n = clip.cells.length;
  const revealStart = reel.reduced ? 0.05 : 0.32;
  const revealSpan = reel.reduced ? 0.2 : Math.min(1.15, 0.05 * n + 0.28);
  const radius = CONFIG.HEX_RADIUS || 20;

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  try {
  for (let i = 0; i < n; i++) {
    const at = revealStart + (n <= 1 ? 0 : (i / (n - 1)) * revealSpan);
    const u = easeOut((t - at) / 0.22);
    if (u <= 0) continue;
    const [q, r] = clip.cells[i];
    const screen = screenOf(renderer, q, r);
    const sx = screen.x;
    const sy = screen.y;
    const pop = reel.reduced ? 1 : 0.62 + 0.38 * u;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(pop, pop);
    ctx.translate(-sx, -sy);
    ctx.fillStyle = withAlpha(clip.color, 0.62 + 0.3 * u);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + 0.65 * u})`;
    ctx.lineWidth = 3;
    const verts = getHexVertices(sx, sy, radius);
    ctx.beginPath();
    ctx.moveTo(verts[0].x, verts[0].y);
    for (let v = 1; v < verts.length; v++) ctx.lineTo(verts[v].x, verts[v].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (!reel.reduced && clip.center) {
    const screen = screenOf(renderer, clip.center.q, clip.center.r);
    const sx = screen.x;
    const sy = screen.y;
    ctx.lineWidth = 3;
    ctx.strokeStyle = clip.color;
    for (let i = 0; i < 2; i++) {
      const local = t - i * 0.55;
      if (local < 0) continue;
      const u = Math.min(1, local / 1.35);
      ctx.globalAlpha = (1 - u) * 0.7;
      ctx.beginPath();
      ctx.arc(sx, sy, radius * (0.7 + u * 4.4), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  } finally {
    ctx.restore();
  }
}
