// Corner portrait + speech bubble for compendium / info screens.
// Sized like the artifact trader. Speech copy lives here so it is easy to rewrite.

import { assetUrl } from './assetUrl.js';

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
      'The War Council does not mint awards for sport. Spend them, <span class="text-glow-pulse">Knight</span>. A ribbon that never leaves the chest has never won a night.',
  },
  specialty: {
    src: 'assets/images/creatures/hero10.png',
    name: 'Gaelwynn',
    title: 'The Alchemist',
    speech:
      'I have been charting these paths for some time. Specialize where the <span class="text-fire text-glow">fire</span> presses hardest. You may walk more than one, if your research plans allow.',
  },
  realms: {
    src: 'assets/images/creatures/hero1.png',
    name: 'Sir Wickworthy',
    title: 'Knight of the Grove',
    speech:
      'These are the realms of <span class="text-hexalon">Hexalon</span>, knight. Hover a land already saved, and I shall tell you how the night was won.',
  },
  towerStats: {
    src: 'assets/images/creatures/cheebry.png',
    name: 'Cheebry',
    title: 'The Guide',
    speech:
      'Every tower, lined up at full strength. Power, range, area, health, and cost. Have a look before you spend those <span class="text-upgrade">upgrade plans</span>!',
  },
  achievements: {
    src: 'assets/images/creatures/hero4.png',
    name: 'Jawn Jarly',
    title: 'The Confidant',
    speech:
      'These deeds? Hexalon is already humming the verses. I am still polishing the clever version, so enjoy the list while I find a rhyme!',
  },
  unlocks: {
    src: 'assets/images/creatures/hero15.png',
    name: 'Jazel',
    title: 'The Lost',
    speech:
      'Clear the later realms and new tools join future runs. A grander explanation is coming once I sort these notes!',
  },
  runHistory: {
    src: 'assets/images/creatures/hero9.png',
    name: 'Finchly',
    title: 'The Bard',
    speech:
      'Every finished night is written down here. Score, stars, and the moments worth a lyric. A better verse is coming once I finish the ledger!',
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
    bubble = document.createElement('div');
    bubble.className = 'character-speech-bubble character-speech-bubble-hero info-screen-hero-bubble';
    bubble.style.cssText = 'position: fixed; opacity: 0; transition: opacity 0.3s ease-in-out;';
    overlay.appendChild(bubble);
  }
  bubble.innerHTML = spec.speech;

  const positionBubble = () => {
    if (!bubble.isConnected || !img.isConnected) return;
    const rect = img.getBoundingClientRect();
    if (rect.width < 2 && rect.height < 2) return;
    const padding = 12;
    const bubbleWidth = bubble.offsetWidth || 340;
    const bubbleHeight = bubble.offsetHeight || 80;
    const halfWidth = bubbleWidth / 2;
    let centerX = rect.left + rect.width / 2;
    let top = rect.top - 8;
    centerX = Math.max(halfWidth + padding, Math.min(window.innerWidth - halfWidth - padding, centerX));
    top = Math.max(padding + bubbleHeight, Math.min(window.innerHeight - padding, top));
    bubble.style.left = `${centerX}px`;
    bubble.style.top = `${top}px`;
    bubble.style.transform = 'translate(-50%, -100%)';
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
      bubble.style.opacity = '0';
    }, INFO_SCREEN_HERO_SPEECH_HIDE_MS);
  };

  const reveal = () => {
    wrapper.classList.remove('shifted-in');
    img.classList.remove('pulsing');
    bubble.style.opacity = '0';
    void wrapper.offsetWidth;
    wrapper.classList.add('shifted-in');
    wrapper._infoHeroPulse = setTimeout(() => {
      if (img.isConnected) img.classList.add('pulsing');
    }, 450);
    bubble._infoHeroReveal = setTimeout(() => {
      if (!bubble.isConnected) return;
      positionBubble();
      bubble.style.opacity = '1';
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
