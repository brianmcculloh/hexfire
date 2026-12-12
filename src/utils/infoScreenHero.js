// Corner portrait + speech bubble for compendium / info screens.
// Sized like the artifact trader. Speech copy lives here so it is easy to rewrite.

import { assetUrl } from './assetUrl.js';
import { createSpeechBubble, placeSpeechBubble, revealSpeechBubble, dismissSpeechBubble } from './speechBubble.js';

/** Visible duration after fade-in; matches artifact trader `hideAfterMs` (6000). */
const INFO_SCREEN_HERO_SPEECH_HIDE_MS = 6000;

/** @typedef {'accolades'|'specialty'|'realms'|'towerStats'|'achievements'|'unlocks'|'runHistory'} InfoScreenHeroId */

/**
 * @type {Record<InfoScreenHeroId, { src: string, name: string, title: string, speech: string }>}
 */
const INFO_SCREEN_HEROES = {
  accolades: {
    src: 'assets/images/creatures/hero11.png',
    name: 'Lord Finstable',
    title: 'The Upright',
    speech:
      'The War Council takes notice of your valor.',
  },
  specialty: {
    src: 'assets/images/creatures/hero10.png',
    name: 'Gaelwynn',
    title: 'The Alchemist',
    speech:
      'You have much to learn, and I have much to teach.',
  },
  realms: {
    src: 'assets/images/creatures/hero1.png',
    name: 'Sir Wickworthy',
    title: 'Knight of the Grove',
    speech:
      'The Council is interested in your progress. Your deeds do not go unnoticed.',
  },
  towerStats: {
    src: 'assets/images/creatures/cheebry.png',
    name: 'Cheebry',
    title: 'The Guide',
    speech:
      'Why so many towers, and what makes them unique? Let\'s explore!',
  },
  achievements: {
    src: 'assets/images/creatures/hero4.png',
    name: 'Jawn Jarly',
    title: 'The Confidant',
    speech:
      'Ah, the wonderful water-weilding warrior! I shall sing a song of victory, just for you!',
  },
  unlocks: {
    src: 'assets/images/creatures/hero15.png',
    name: 'Jazel',
    title: 'The Lost',
    speech:
      'Many mysterious and powerful items are waiting to be unlocked!',
  },
  runHistory: {
    src: 'assets/images/creatures/hero9.png',
    name: 'Finchly',
    title: 'The Bard',
    speech:
      'The Bard\'s Guild recognizes each and every run as something special and worthy of song!',
  },
};

/**
 * @param {HTMLElement | null | undefined} overlay
 * @param {InfoScreenHeroId} heroId
 */
export function mountInfoScreenHero(overlay, heroId) {
  const spec = INFO_SCREEN_HEROES[heroId];
  if (!overlay || !spec) return;

  overlay.classList.add('info-screen-hero');

  let wrapper = overlay.querySelector(':scope > .info-screen-portrait');
  let img = wrapper?.querySelector('img') ?? null;
  let bubble = overlay.querySelector(':scope > .info-screen-hero-bubble');

  if (!wrapper || !img) {
    wrapper = document.createElement('div');
    wrapper.className = 'wave-complete-hero-graphic info-screen-portrait';
    wrapper.setAttribute('aria-hidden', 'true');

    img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    wrapper.appendChild(img);

    const pill = document.createElement('div');
    pill.className = 'wave-complete-hero-pill';
    const nameEl = document.createElement('div');
    nameEl.className = 'wave-complete-hero-pill-name';
    nameEl.textContent = spec.name;
    const titleEl = document.createElement('div');
    titleEl.className = 'wave-complete-hero-pill-title';
    titleEl.textContent = spec.title;
    pill.appendChild(nameEl);
    pill.appendChild(titleEl);
    wrapper.appendChild(pill);

    overlay.appendChild(wrapper);
  }

  if (img.getAttribute('src') !== assetUrl(spec.src) && img.src !== assetUrl(spec.src)) {
    img.src = assetUrl(spec.src);
  }

  const nameEl = wrapper.querySelector('.wave-complete-hero-pill-name');
  const titleEl = wrapper.querySelector('.wave-complete-hero-pill-title');
  if (nameEl) nameEl.textContent = spec.name;
  if (titleEl) titleEl.textContent = spec.title;

  if (!bubble) {
    bubble = createSpeechBubble('character-speech-bubble character-speech-bubble-hero info-screen-hero-bubble', '', overlay);
  }
  bubble.innerHTML = spec.speech;
  bubble._csbPlaceKey = null;

  const positionBubble = () => {
    if (!bubble.isConnected || !img.isConnected) return;
    const rect = img.getBoundingClientRect();
    if (rect.width < 2 && rect.height < 2) return;
    placeSpeechBubble(bubble, rect.left + rect.width / 2, rect.top - 8);
  };

  const stopTracking = () => {
    if (bubble._infoHeroRaf != null) {
      cancelAnimationFrame(bubble._infoHeroRaf);
      bubble._infoHeroRaf = null;
    }
  };

  const track = () => {
    if (!bubble.isConnected || !overlay.classList.contains('active')) {
      stopTracking();
      return;
    }
    positionBubble();
    bubble._infoHeroRaf = requestAnimationFrame(track);
  };

  stopTracking();
  bubble._infoHeroRaf = requestAnimationFrame(track);

  if (bubble._infoHeroReveal) clearTimeout(bubble._infoHeroReveal);
  if (bubble._infoHeroHide) clearTimeout(bubble._infoHeroHide);
  if (wrapper._infoHeroPulse) clearTimeout(wrapper._infoHeroPulse);

  const scheduleSpeechHide = () => {
    if (bubble._infoHeroHide) clearTimeout(bubble._infoHeroHide);
    bubble._infoHeroHide = setTimeout(() => {
      if (!bubble.isConnected) return;
      stopTracking();
      dismissSpeechBubble(bubble, { remove: false });
    }, INFO_SCREEN_HERO_SPEECH_HIDE_MS);
  };

  const reveal = () => {
    wrapper.classList.remove('shifted-in');
    img.classList.remove('pulsing');
    bubble.classList.remove('csb-in', 'csb-out');
    bubble.style.opacity = '0';
    void wrapper.offsetWidth;
    wrapper.classList.add('shifted-in');
    wrapper._infoHeroPulse = setTimeout(() => {
      if (img.isConnected) img.classList.add('pulsing');
    }, 450);
    bubble._infoHeroReveal = setTimeout(() => {
      if (!bubble.isConnected) return;
      positionBubble();
      revealSpeechBubble(bubble);
      stopTracking();
      bubble._infoHeroRaf = requestAnimationFrame(track);
      scheduleSpeechHide();
    }, 450);
  };

  if (img.complete && img.naturalHeight > 0) {
    reveal();
  } else {
    img.addEventListener('load', () => reveal(), { once: true });
  }
}

/**
 * Removes the portrait, bubble, and content gutter so the screen lays out centered.
 * @param {HTMLElement | null | undefined} overlay
 */
export function unmountInfoScreenHero(overlay) {
  if (!overlay) return;
  overlay.classList.remove('info-screen-hero');

  const wrapper = overlay.querySelector(':scope > .info-screen-portrait');
  if (wrapper) {
    if (wrapper._infoHeroPulse) clearTimeout(wrapper._infoHeroPulse);
    wrapper.remove();
  }

  const bubble = overlay.querySelector(':scope > .info-screen-hero-bubble');
  if (bubble) {
    if (bubble._infoHeroRaf != null) cancelAnimationFrame(bubble._infoHeroRaf);
    if (bubble._infoHeroReveal) clearTimeout(bubble._infoHeroReveal);
    if (bubble._infoHeroHide) clearTimeout(bubble._infoHeroHide);
    bubble.remove();
  }
}
