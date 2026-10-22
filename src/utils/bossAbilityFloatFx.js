/**
 * Villain title card for floating boss ability names.
 * Same cartoon face as combo floats (Luckiest Guy), with slam pop, 3D extrude,
 * jitter, and ember flourish so the cast feels more imposing.
 */

export const BOSS_ABILITY_FONT = '"Luckiest Guy", Impact, sans-serif';

if (typeof document !== 'undefined' && document.fonts?.load) {
  document.fonts.load(`400 68px ${BOSS_ABILITY_FONT}`).catch(() => {});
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

/**
 * @param {string} text
 * @param {'main'|'summoned'} [layer]
 * @returns {number}
 */
export function getBossAbilityFontSize(text, layer = 'main') {
  const n = String(text || '').length;
  if (layer === 'summoned') {
    if (n > 16) return 42;
    if (n > 12) return 50;
    return 58;
  }
  if (n > 16) return 52;
  if (n > 12) return 62;
  return 72;
}

/**
 * @param {string} text
 * @param {{ fontSize: number, layer?: 'main'|'summoned'|'hero', tone?: 'fire'|'grove' }} options
 * @returns {{ root: HTMLDivElement, word: HTMLSpanElement }}
 */
export function createBossAbilityFloatElement(text, options) {
  const fontSize = Math.max(1, Number(options?.fontSize) || 72);
  const layer = options?.layer === 'summoned' ? 'summoned' : (options?.layer === 'hero' ? 'hero' : 'main');
  const tone = options?.tone === 'grove' ? 'grove' : 'fire';
  const phrase = String(text || '').toUpperCase();
  const reduced = prefersReducedMotion();

  const root = document.createElement('div');
  root.className = tone === 'grove'
    ? 'boss-ability-float-text boss-ability-float-text--grove'
    : 'text-fire boss-ability-float-text';
  if (layer === 'summoned') root.classList.add('boss-ability-float-text--summoned');
  if (layer === 'hero') root.classList.add('boss-ability-float-text--hero');

  const jitter = document.createElement('span');
  jitter.className = 'boss-ability-float-jitter';
  jitter.style.fontSize = `${fontSize}px`;

  const word = document.createElement('span');
  word.className = 'boss-ability-float-word';
  word.textContent = phrase;
  jitter.appendChild(word);

  const isGrove = tone === 'grove';

  // Ghost is the boss-name shake echo. Green hero names stay still.
  if (!reduced && !isGrove) {
    const ghost = document.createElement('span');
    ghost.className = 'boss-ability-float-ghost';
    ghost.textContent = phrase;
    ghost.setAttribute('aria-hidden', 'true');
    jitter.appendChild(ghost);
  }

  root.appendChild(jitter);

  if (!reduced && isGrove) {
    appendGroveMendFx(root, hashText(phrase));
  } else if (!reduced) {
    for (let i = 0; i < 2; i++) {
      const ring = document.createElement('span');
      ring.className = 'boss-ability-float-ring';
      ring.style.animationDelay = `${i * 0.1}s`;
      root.appendChild(ring);
    }

    const seed = hashText(phrase);
    for (let i = 0; i < 10; i++) {
      const spark = document.createElement('span');
      spark.className = 'boss-ability-float-spark';
      const a = ((360 / 10) * i + (seed + i * 19) % 17) * (Math.PI / 180);
      const d = 52 + (i % 5) * 16;
      spark.style.setProperty('--dx', `${Math.cos(a) * d}px`);
      spark.style.setProperty('--dy', `${Math.sin(a) * d - 18}px`);
      spark.style.setProperty('--delay', `${(i % 6) * 0.018}s`);
      if (i % 3 === 0) spark.classList.add('boss-ability-float-spark--hot');
      root.appendChild(spark);
    }

    for (let i = 0; i < 7; i++) {
      const ember = document.createElement('span');
      ember.className = i % 2 === 0
        ? 'boss-ability-float-ember'
        : 'boss-ability-float-ember boss-ability-float-ember--ash';
      ember.style.setProperty('--origin-x', `${10 + ((i * 17 + (seed % 11)) % 72)}%`);
      ember.style.setProperty('--drift', `${(i % 2 === 0 ? 1 : -1) * (6 + (i * 4) % 14)}px`);
      ember.style.setProperty('--delay', `${0.42 + i * 0.16}s`);
      ember.style.setProperty('--dur', `${1.15 + (i % 3) * 0.25}s`);
      root.appendChild(ember);
    }
  }

  return { root, word };
}

/**
 * One-shot mend motes for green hero names. Transform and opacity only, no loops.
 * @param {HTMLDivElement} root
 * @param {number} seed
 */
function appendGroveMendFx(root, seed) {
  for (let i = 0; i < 2; i++) {
    const ring = document.createElement('span');
    ring.className = i === 0
      ? 'boss-ability-float-mend'
      : 'boss-ability-float-mend boss-ability-float-mend--gold';
    ring.style.animationDelay = `${i * 0.32}s`;
    root.appendChild(ring);
  }

  // Dots, gold sparks, healing pluses, and a couple of leaves. Finite rise, then done.
  const kinds = ['', '', '', '--gold', '--gold', '', '--plus', '--plus', '--leaf', '--leaf'];
  for (let i = 0; i < kinds.length; i++) {
    const mote = document.createElement('span');
    const kind = kinds[i];
    mote.className = kind
      ? `boss-ability-float-mote boss-ability-float-mote${kind}`
      : 'boss-ability-float-mote';
    const origin = 4 + ((i * 19 + (seed % 17)) % 88);
    const drift = (i % 2 === 0 ? 1 : -1) * (6 + ((i * 7 + seed) % 16));
    mote.style.setProperty('--origin-x', `${origin}%`);
    mote.style.setProperty('--drift', `${drift}px`);
    mote.style.setProperty('--delay', `${(i % 5) * 0.2 + (i > 5 ? 0.55 : 0)}s`);
    mote.style.setProperty('--dur', `${2.5 + (i % 4) * 0.4}s`);
    root.appendChild(mote);
  }
}
