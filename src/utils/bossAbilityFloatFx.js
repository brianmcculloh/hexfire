/**
 * Ability title cards: the big name that announces a boss ability or a hero blessing.
 *
 *   fire      boss casts — molten-metal Cinzel on a smoky banner, slam, flame tongues, sparks, shockwave
 *   summoned  a summoned fire lord's casts — the same card in infernal crimson, a size down
 *   grove     hero blessings — emerald and gold, letters rise, light shaft, god rays, motes and leaves
 *
 * Everything animates transform and opacity once, then stops. Glows are static shadows on a
 * layer whose opacity fades, so nothing repaints text every frame.
 */

export const BOSS_ABILITY_FONT = '"Cinzel", "Times New Roman", serif';

/**
 * Cast presentation, shared by bosses and hero blessings.
 * Speech holds for two seconds at the resting portrait, stays through the grow, then one
 * more second at full size. The name plate replaces it after that.
 */
export const CAST_SPEECH_LEAD_SEC = 2;
export const CAST_GROW_SEC = 0.4;
/** Speech keeps going this long after the portrait reaches full size. */
export const CAST_SPEECH_HOLD_LARGE_SEC = 1;
/** Grow plus the hold at full size before the ability fires. */
export const CAST_PRE_FIRE_SEC = 1;
export const CAST_VISUAL_LEAD_SEC = CAST_SPEECH_LEAD_SEC + CAST_PRE_FIRE_SEC;

/** Seconds the name plate stays up; the exit plays over its last stretch. */
export const ABILITY_TITLE_DURATION = 4.25;
const EXIT_LEAD = 0.8;

if (typeof document !== 'undefined' && document.fonts?.load) {
  document.fonts.load(`900 64px ${BOSS_ABILITY_FONT}`).catch(() => {});
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

function hashText(text) {
  const s = String(text || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function span(className, parent) {
  const el = document.createElement('span');
  el.className = className;
  if (parent) parent.appendChild(el);
  return el;
}

/**
 * @param {string} text
 * @param {'main'|'summoned'|'hero'} [layer]
 * @returns {number}
 */
export function getBossAbilityFontSize(text, layer = 'main') {
  const n = String(text || '').length;
  if (layer === 'summoned') {
    if (n > 16) return 34;
    if (n > 12) return 40;
    return 48;
  }
  if (n > 16) return 42;
  if (n > 12) return 50;
  return 60;
}

/**
 * @param {string} text
 * @param {{ fontSize: number, layer?: 'main'|'summoned'|'hero', tone?: 'fire'|'grove', caster?: string, duration?: number }} options
 * @returns {{ root: HTMLDivElement, word: HTMLSpanElement }}
 */
export function createBossAbilityFloatElement(text, options) {
  const fontSize = Math.max(1, Number(options?.fontSize) || 60);
  const layer = options?.layer === 'summoned' ? 'summoned' : (options?.layer === 'hero' ? 'hero' : 'main');
  const grove = options?.tone === 'grove';
  const variant = grove ? 'grove' : (layer === 'summoned' ? 'summoned' : 'fire');
  const phrase = String(text || '').toUpperCase();
  const duration = Number(options?.duration) || ABILITY_TITLE_DURATION;
  const reduced = prefersReducedMotion();
  const rand = seeded(hashText(phrase) + (grove ? 7 : 0));

  const root = document.createElement('div');
  root.className = `afx afx--${variant}${grove ? ' afx--left' : ''}${reduced ? ' afx--still' : ''}`;
  root.style.setProperty('--fs', `${fontSize}px`);
  root.style.setProperty('--exit', `${Math.max(1.2, duration - EXIT_LEAD)}s`);

  const caster = String(options?.caster || '').trim();
  const kickerText = grove
    ? (caster ? `Blessing of ${caster}` : 'Hero Blessing')
    : caster;
  if (kickerText) {
    const kicker = span('afx-kicker', root);
    kicker.textContent = kickerText.toUpperCase();
  }

  const title = span('afx-title', root);
  title.dataset.text = phrase;

  span('afx-plate', title);
  span('afx-gem afx-gem--a', title);
  span('afx-gem afx-gem--b', title);
  if (!reduced) {
    span('afx-bloom', title);
    if (grove) {
      span('afx-rays', title);
      span('afx-beam', title);
    } else {
      appendFlameTongues(title, rand);
    }
  }

  const glow = span('afx-glow', title);
  glow.textContent = phrase;
  glow.setAttribute('aria-hidden', 'true');

  const letters = span('afx-letters', title);
  const chars = [...phrase];
  const mid = (chars.length - 1) / 2;
  chars.forEach((ch, i) => {
    const el = span(ch === ' ' ? 'afx-ch afx-ch--space' : 'afx-ch', letters);
    el.textContent = ch === ' ' ? '\u00a0' : ch;
    el.style.setProperty('--i', String(i));
    // Fire letters land from alternating tilts; the drift on exit fans out from the middle.
    el.style.setProperty('--tilt', `${(i % 2 ? 1 : -1) * (4 + rand() * 6)}deg`);
    el.style.setProperty('--fan', `${((i - mid) / Math.max(1, mid)) * 10}px`);
  });

  if (!reduced) {
    span('afx-flare', title);
    if (grove) appendBlessingFx(title, rand);
    else appendFireFx(title, rand);
  }

  return { root, word: title };
}

/** A row of flame tongues that flicker behind the banner until the card leaves. */
function appendFlameTongues(title, rand) {
  const flames = span('afx-flames', title);
  const count = 9;
  for (let i = 0; i < count; i++) {
    const t = span('afx-tongue', flames);
    const edge = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2);
    t.style.setProperty('--x', `${6 + (i / (count - 1)) * 88 + (rand() - 0.5) * 5}%`);
    t.style.setProperty('--h', `${(1 - edge * 0.45) * (0.9 + rand() * 0.5)}`);
    t.style.setProperty('--delay', `${0.3 + rand() * 0.25}s`);
    t.style.setProperty('--flick', `${0.34 + rand() * 0.22}s`);
  }
}

/** Shockwaves, a ring of spark streaks, and embers that lift off the banner once. */
function appendFireFx(title, rand) {
  for (let i = 0; i < 3; i++) {
    const ring = span(i === 0 ? 'afx-ring afx-ring--hot' : 'afx-ring', title);
    ring.style.animationDelay = `${0.32 + i * 0.1}s`;
  }
  const sparks = 22;
  for (let i = 0; i < sparks; i++) {
    const s = span(i % 3 === 0 ? 'afx-spark afx-spark--hot' : 'afx-spark', title);
    const a = (i / sparks) * 360 + rand() * 14;
    // Flatter spray: sideways streaks fly further than vertical ones.
    const side = Math.abs(Math.sin((a * Math.PI) / 180));
    s.style.setProperty('--a', `${a}deg`);
    s.style.setProperty('--d', `${(70 + rand() * 80) * (0.7 + side * 0.9)}px`);
    s.style.setProperty('--delay', `${0.34 + rand() * 0.08}s`);
    s.style.setProperty('--len', `${14 + rand() * 22}px`);
  }
  for (let i = 0; i < 18; i++) {
    const e = span(i % 3 === 0 ? 'afx-ember afx-ember--ash' : 'afx-ember', title);
    e.style.setProperty('--x', `${4 + rand() * 92}%`);
    e.style.setProperty('--drift', `${(rand() - 0.5) * 60}px`);
    e.style.setProperty('--rise', `${80 + rand() * 100}px`);
    e.style.setProperty('--delay', `${0.42 + rand() * 2}s`);
    e.style.setProperty('--dur', `${1.2 + rand() * 1}s`);
  }
}

/** Halos, and light motes, sparkles and leaves drifting up out of the name once. */
function appendBlessingFx(title, rand) {
  for (let i = 0; i < 2; i++) {
    const ring = span(i ? 'afx-halo afx-halo--gold' : 'afx-halo', title);
    ring.style.animationDelay = `${0.2 + i * 0.28}s`;
  }
  const kinds = [
    'mote', 'mote', 'mote--gold', 'mote--gold', 'mote--gold', 'sparkle', 'sparkle', 'sparkle', 'leaf', 'leaf',
    'mote', 'mote--gold', 'sparkle', 'leaf', 'mote', 'mote--gold', 'sparkle', 'leaf', 'mote--gold', 'sparkle',
  ];
  kinds.forEach((kind, i) => {
    const m = span(`afx-${kind.split('--')[0]}${kind.includes('--') ? ` afx-mote--gold` : ''}`, title);
    m.style.setProperty('--x', `${4 + rand() * 92}%`);
    m.style.setProperty('--drift', `${(rand() - 0.5) * 46}px`);
    m.style.setProperty('--rise', `${70 + rand() * 80}px`);
    m.style.setProperty('--spin', `${(rand() - 0.5) * 220}deg`);
    m.style.setProperty('--delay', `${0.25 + (i / kinds.length) * 1.8 + rand() * 0.2}s`);
    m.style.setProperty('--dur', `${1.7 + rand() * 1}s`);
    m.style.setProperty('--sz', `${0.75 + rand() * 0.6}`);
  });
}
