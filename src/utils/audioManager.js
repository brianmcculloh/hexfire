/**
 * Audio Manager - Performance-optimized SFX and music for Hexfire.
 *
 * Music volume scale: slider 0-100% maps to 0-50% effective volume (max cut in half).
 *
 * Design:
 * - SFX: Web Audio API (AudioContext + decodeAudioData). Preloads buffers once,
 *   plays via BufferSource nodes. No HTMLAudioElement pool = no limit on overlapping
 *   sounds; we cap by event type (max concurrent same-key) to avoid ear bleed.
 * - Music: Single HTMLAudioElement. One track at a time, volume/fade via gain.
 * - Volumes (SFX / Music) come from config; persist in user settings.
 *
 * Asset layout (see AUDIO_ASSETS in config.js):
 *   assets/sounds/sfx/<key>.mp3  (or .ogg)
 *   assets/sounds/music/<key>.mp3
 */

let audioContext = null;
let musicGainNode = null;
/** Wave/group-complete stingers: music volume/mute, without group-30 loop boost. */
let musicStingerGainNode = null;
let sfxGainNode = null;

/** @type {Map<string, AudioBuffer>} */
const sfxBuffers = new Map();

/** @type {Map<string, number>} */
const sfxPlayCount = new Map();

/** @type {Map<string, Set<AudioBufferSourceNode>>} */
const activeSfxSourcesByKey = new Map();

/** @type {Map<string, number>} Track last play time per key for deduplication */
const sfxLastPlayTime = new Map();

/** @type {HTMLAudioElement|null} */
let musicElement = null;

/** @type {string|null} */
let currentMusicKey = null;

/** @type {boolean} True when playing intro+loop mode (intro played, now in loop phase) */
let waveGroupMusicInLoopPhase = false;

/** @type {string|null} Loop path for current wave group (for intro→loop transition) */
let waveGroupLoopPath = null;

/** @type {HTMLAudioElement|null} */
let ambientElement = null;

/** @type {boolean} */
let ambientPlaying = false;

/** @type {Map<string, AudioBuffer>} Web API music buffers (when musicUseWebApi) */
const musicBuffers = new Map();

/** @type {AudioBufferSourceNode|null} Active music source when using Web API */
let musicSourceNode = null;

/** @type {AudioBufferSourceNode|null} Active ambient source when using Web API */
let ambientSourceNode = null;

/** @type {number} Web API: position (seconds) to resume from when paused */
let musicPausedAt = 0;

/** @type {number} Web API: ctx.currentTime when current music started */
let musicStartedAt = 0;

/** @type {number} Web API: offset passed to source.start */
let musicStartOffset = 0;

/** @type {number} Web API: performance.now() when current music started (reliable when ctx suspended) */
let musicPerformanceStartedAt = 0;

/** @type {number} Web API: sequence so last playMusic wins when loads complete out of order */
let musicLoadSeq = 0;

/** @type {number} Web API / HTML: ambient_loop position to resume from when paused */
let ambientPausedAt = 0;

/**
 * Which loop playAmbient() uses while the game is paused.
 * Screen-specific keys (upgrade_loop, …) override this until reset to ambient_loop.
 * @type {string}
 */
let pauseLoopKey = 'ambient_loop';

/** Tutorial stays silent: no menu, wave, ambient, or upgrade music. */
function tutorialBlocksMusic() {
  return !!(typeof window !== 'undefined' && window.gameState?.tutorialMode);
}

/**
 * ambient_loop and upgrade_loop never cut each other off. Whichever started
 * keeps playing until pauseAmbient/stopAmbient (wave music, game over, new game).
 * @type {Set<string>}
 */
const NON_INTERRUPTING_PAUSE_LOOPS = new Set(['ambient_loop', 'upgrade_loop']);

/** @type {string|null} Pause loop that has started and not yet been paused or stopped. */
let exclusivePauseLoopKey = null;

/** @type {string|null} Key currently loaded in the pause-loop player */
let ambientTrackKey = null;

/** @type {number} Web API: when ambient started (ctx.currentTime) */
let ambientStartedAt = 0;

/** @type {number} Web API: offset used when starting ambient */
let ambientStartOffset = 0;

/** @type {boolean} Game pause state - prevents async music loads from starting when paused */
let gamePaused = false;

/** Looping SFX handle when game-over music file fails but game-over SFX buffer exists */
let gameOverMusicFallbackHandle = null;

/** @type {number} Invalidates in-flight ambient loads when pauseAmbient is called */
let ambientPlaySeq = 0;

/** @type {number|null} Timeout ID for delayed ambient play; cleared when pauseAmbient or play runs */
let ambientDelayedTimeoutId = null;

/** @type {GainNode|null} Web API: gain node for ambient fade-in */
let ambientGainNode = null;

/** Max effective music volume (0.5 = slider at 100% gives 50% volume) */
const MUSIC_VOLUME_SCALE = 0.5;

/** Action-pause loop is louder than the between-wave ambient loop. Was 1.875×; doubled → 3.75×. */
const UPGRADE_LOOP_VOLUME_MULTIPLIER = 3.75;

/** Extra gain on the pause loop currently loaded (1 for ambient, 3.75 for upgrade). */
let pauseLoopVolumeMultiplier = 1;

/** SFX-folder stingers that follow music volume / mute instead of SFX. */
const MUSIC_STINGER_KEYS = new Set(['wave_complete', 'group_complete']);

/** Last wave group with its own loop track (1–30). */
const LAST_UNIQUE_WAVE_GROUP_MUSIC = 30;
/** Loop for wave groups beyond {@link LAST_UNIQUE_WAVE_GROUP_MUSIC} (endless). */
const ENDLESS_WAVE_GROUP_MUSIC = 30;
/** Extra gain on group30-loop (final survival track): was 2.4×; +25% → 3.0×. */
const GROUP_30_LOOP_VOLUME_MULTIPLIER = 3.0;

/**
 * Map gameplay wave group → music file index (groupN-loop.wav).
 * @param {number} groupNum
 * @returns {number}
 */
function resolveWaveGroupMusicIndex(groupNum) {
  const g = Math.max(1, Math.floor(Number(groupNum)) || 1);
  if (g > LAST_UNIQUE_WAVE_GROUP_MUSIC) return ENDLESS_WAVE_GROUP_MUSIC;
  return g;
}

function getBaseMusicEffectiveGain() {
  const config = window.__audioConfig || {};
  if (config.musicEnabled === false) return 0;
  return (config.musicVolume ?? 0.2) * MUSIC_VOLUME_SCALE;
}

/** Effective music gain for a track key (group30-loop is boosted for the finale). */
function getMusicGainForKey(musicKey) {
  const base = getBaseMusicEffectiveGain();
  const mult = musicKey === 'group30' ? GROUP_30_LOOP_VOLUME_MULTIPLIER : 1;
  return Math.min(1, base * mult);
}

/** Apply music gain from slider + current track (group 30 finale boost). */
function syncMusicGain() {
  const config = window.__audioConfig || {};
  const gain = getMusicGainForKey(currentMusicKey);
  if (musicGainNode) {
    musicGainNode.gain.value = gain;
  }
  if (musicStingerGainNode) {
    musicStingerGainNode.gain.value = getBaseMusicEffectiveGain();
  }
  if (!config.musicUseWebApi && musicElement && currentMusicKey?.startsWith('group')) {
    musicElement.volume = gain;
  }
}

/**
 * Effective volume for one SFX key after boss-ability multipliers (paths in `/bosses/`).
 * @param {string} key
 * @param {number} baseVol
 * @returns {number}
 */
function applyBossAbilitySfxVolume(key, baseVol) {
  const cfg = window.__audioConfig || {};
  const keys = cfg.bossAbilitySfxKeys;
  if (!keys || typeof keys.has !== 'function' || !keys.has(key)) return baseVol;
  const globalMul = cfg.bossAbilitySfxVolumeMultiplier ?? 1;
  const perKey = cfg.bossAbilitySfxVolumeByKey?.[key];
  const perKeyMul = typeof perKey === 'number' ? perKey : 1;
  return baseVol * globalMul * perKeyMul;
}

/**
 * Unlock AudioContext on first user gesture (required by browsers).
 * Call this from a click/key handler once at game start or first interaction.
 */
function unlockAudio() {
  if (audioContext?.state === 'suspended') {
    audioContext.resume();
  }
}

/**
 * Get or create the AudioContext (lazy init after user gesture).
 * @returns {AudioContext|null}
 */
function getContext() {
  if (typeof window === 'undefined') return null;
  if (audioContext) return audioContext;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audioContext = new Ctx();
  const masterGain = audioContext.createGain();
  masterGain.connect(audioContext.destination);

  sfxGainNode = audioContext.createGain();
  sfxGainNode.connect(masterGain);

  musicGainNode = audioContext.createGain();
  musicGainNode.connect(masterGain);
  musicGainNode.gain.value = getMusicGainForKey(currentMusicKey);

  musicStingerGainNode = audioContext.createGain();
  musicStingerGainNode.connect(masterGain);
  musicStingerGainNode.gain.value = getBaseMusicEffectiveGain();

  return audioContext;
}

/**
 * Preload a single SFX buffer. Path is relative to project root (e.g. assets/sounds/sfx/click.mp3).
 * @param {string} key - Key used in playSFX(key)
 * @param {string} path - URL path to the file
 * @param {object} config - { sfxVolume: 0-1 }
 * @returns {Promise<void>}
 */
async function preloadSFX(key, path, config = {}) {
  const ctx = getContext();
  if (!ctx) return;
  if (sfxBuffers.has(key)) return;
  if (!path || typeof path !== 'string') return;

  try {
    const res = await fetch(path);
    if (!res.ok) return; // 404 or other HTTP error – skip silently
    const arrayBuffer = await res.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arrayBuffer);
    sfxBuffers.set(key, buffer);
    sfxPlayCount.set(key, 0);
  } catch (_err) {
    // Network error, decode failure, etc. – fail silently so missing assets don't break the game
  }
}

/**
 * Preload all SFX from asset manifest. Call after init with CONFIG.AUDIO_SFX_PATHS.
 * @param {Record<string, string>} paths - { key: 'assets/sounds/sfx/key.mp3' }
 * @param {object} config - { sfxVolume }
 */
async function preloadAllSFX(paths, config = {}) {
  if (!paths || typeof paths !== 'object') return;
  const ctx = getContext();
  if (!ctx) return;

  const entries = Object.entries(paths);
  await Promise.all(entries.map(([key, path]) => preloadSFX(key, path, config)));
}

/**
 * Load and decode a music buffer (Web API path). Caches in musicBuffers.
 * @param {string} key - Cache key
 * @param {string} path - URL to fetch
 * @returns {Promise<AudioBuffer|null>}
 */
async function loadMusicBuffer(key, path) {
  const buf = musicBuffers.get(key);
  if (buf) return buf;
  const ctx = getContext();
  if (!ctx || !path) return null;
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arrayBuffer);
    musicBuffers.set(key, buffer);
    return buffer;
  } catch (_err) {
    return null;
  }
}

/**
 * Stop the active Web API music source and clear state.
 */
function stopWebApiMusic() {
  if (musicSourceNode) {
    try {
      musicSourceNode.stop();
    } catch (_e) {}
    musicSourceNode = null;
  }
  currentMusicKey = null;
  waveGroupMusicInLoopPhase = false;
  waveGroupLoopPath = null;
}

/**
 * Play a sound effect. No-op if SFX are disabled, volume is 0, or neither this key nor fallbackKey is loaded.
 * Respects maxConcurrent per key to avoid too many overlapping same SFX.
 * @param {string} key - Key from AUDIO_SFX_PATHS
 * @param {object} options - { volume: 0-1 override, maxConcurrent: number, dedupeMs: number, playbackRate: number, detune: number, fallbackKey: string }
 */
/**
 * Resolve play volume for an SFX key.
 * Prefer an explicit options.volume, then per-key override ({@link CONFIG.AUDIO_SFX_VOLUME_BY_KEY}),
 * then global SFX volume.
 * @param {string} key
 * @param {object} options
 * @param {object} config
 * @returns {number}
 */
function resolveSfxVolume(key, options, config) {
  const byKey = config.sfxVolumeByKey?.[key];
  let vol;
  if (options.volume != null) vol = options.volume;
  else if (typeof byKey === 'number') vol = byKey;
  else vol = config.sfxVolume ?? 1;
  const mul = config.sfxVolumeMultiplierByKey?.[key];
  if (typeof mul === 'number') vol *= mul;
  return vol;
}

function playSFX(key, options = {}) {
  const config = window.__audioConfig || {};
  if (config.sfxEnabled === false) return;
  let vol = resolveSfxVolume(key, options, config) * (options.volumeMultiplier ?? 1);
  vol = applyBossAbilitySfxVolume(key, vol);
  if (vol <= 0) return;

  const buffer = sfxBuffers.get(key);
  if (!buffer) {
    const fallbackKey = options.fallbackKey;
    if (fallbackKey && fallbackKey !== key) {
      playSFX(fallbackKey, { ...options, fallbackKey: undefined });
    }
    return;
  }

  const maxConcurrent = options.maxConcurrent ?? config.sfxMaxConcurrent ?? 4;
  const count = sfxPlayCount.get(key) ?? 0;
  if (count >= maxConcurrent) return;

  // Deduplicate: skip if same key was played within dedupeMs window
  const dedupeMs = options.dedupeMs ?? 0;
  if (dedupeMs > 0) {
    const now = performance.now();
    const lastTime = sfxLastPlayTime.get(key) ?? 0;
    if (now - lastTime < dedupeMs) return;
    sfxLastPlayTime.set(key, now);
  }

  const ctx = getContext();
  if (!ctx) return;

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  if (Number.isFinite(options.playbackRate) && options.playbackRate > 0) {
    source.playbackRate.value = options.playbackRate;
  }
  if (Number.isFinite(options.detune)) {
    source.detune.value = options.detune;
  }

  const gain = ctx.createGain();
  gain.gain.value = vol;
  source.connect(gain);
  gain.connect(sfxGainNode);

  sfxPlayCount.set(key, count + 1);
  if (!activeSfxSourcesByKey.has(key)) activeSfxSourcesByKey.set(key, new Set());
  activeSfxSourcesByKey.get(key).add(source);
  source.onended = () => {
    activeSfxSourcesByKey.get(key)?.delete(source);
    sfxPlayCount.set(key, Math.max(0, (sfxPlayCount.get(key) ?? 1) - 1));
  };

  source.start(0);
}

/**
 * Stop all currently playing SFX for a key (e.g. long stingers like game_over).
 * @param {string} key - Key from AUDIO_SFX_PATHS
 */
function stopSFXKey(key) {
  const set = activeSfxSourcesByKey.get(key);
  if (set) {
    for (const s of set) {
      try {
        s.stop();
      } catch (_e) {
        // Already stopped
      }
    }
    set.clear();
  }
  sfxPlayCount.set(key, 0);
}

/**
 * Play a random segment of a sound effect buffer. Picks a random start offset
 * and plays for the specified duration. Great for long SFX files where you want
 * short, varied snippets each time.
 * @param {string} key - Key from AUDIO_SFX_PATHS
 * @param {number} duration - Duration in seconds to play
 * @param {object} options - { volume: 0-1 override, maxConcurrent: number, fadeOut: seconds, dedupeMs: number }
 */
function playSFXSegment(key, duration, options = {}) {
  const config = window.__audioConfig || {};
  if (config.sfxEnabled === false) return;
  let vol = resolveSfxVolume(key, options, config);
  vol = applyBossAbilitySfxVolume(key, vol);
  if (vol <= 0) return;

  const buffer = sfxBuffers.get(key);
  if (!buffer) return;

  const maxConcurrent = options.maxConcurrent ?? config.sfxMaxConcurrent ?? 4;
  const count = sfxPlayCount.get(key) ?? 0;
  if (count >= maxConcurrent) return;

  // Deduplicate: skip if same key was played within dedupeMs window
  const dedupeMs = options.dedupeMs ?? 0;
  if (dedupeMs > 0) {
    const now = performance.now();
    const lastTime = sfxLastPlayTime.get(key) ?? 0;
    if (now - lastTime < dedupeMs) return;
    sfxLastPlayTime.set(key, now);
  }

  const ctx = getContext();
  if (!ctx) return;

  // Use provided start offset, or pick a random offset that leaves room for the full duration
  let offset;
  if (options.startOffset !== undefined) {
    offset = Math.min(options.startOffset, Math.max(0, buffer.duration - duration));
  } else {
    const maxOffset = Math.max(0, buffer.duration - duration);
    offset = Math.random() * maxOffset;
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const gain = ctx.createGain();
  gain.gain.value = vol;

  // Optional fade out to avoid harsh cut-off
  const fadeOut = options.fadeOut ?? Math.min(0.15, duration * 0.3);
  if (fadeOut > 0) {
    const fadeStart = ctx.currentTime + duration - fadeOut;
    gain.gain.setValueAtTime(vol, fadeStart);
    gain.gain.linearRampToValueAtTime(0, fadeStart + fadeOut);
  }

  source.connect(gain);
  gain.connect(sfxGainNode);

  sfxPlayCount.set(key, count + 1);
  if (!activeSfxSourcesByKey.has(key)) activeSfxSourcesByKey.set(key, new Set());
  activeSfxSourcesByKey.get(key).add(source);
  source.onended = () => {
    activeSfxSourcesByKey.get(key)?.delete(source);
    sfxPlayCount.set(key, Math.max(0, (sfxPlayCount.get(key) ?? 1) - 1));
  };

  source.start(0, offset, duration);
}

/**
 * Create a short reverb impulse response for ConvolverNode.
 * @param {BaseAudioContext} ctx
 * @param {number} durationSec - Reverb tail length in seconds
 * @returns {AudioBuffer}
 */
function createReverbImpulse(ctx, durationSec = 0.5) {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);
  // Initial impulse
  left[0] = 1;
  right[0] = 1;
  // Exponential decay with slight randomness for natural room character
  const decayTime = sampleRate * 0.15;
  for (let i = 1; i < length; i++) {
    const decay = Math.pow(0.3, i / decayTime);
    const noise = (Math.random() * 2 - 1) * 0.3 * decay;
    left[i] = noise;
    right[i] = noise;
  }
  return impulse;
}

/** Cached reverb impulse (created once per context) */
let reverbImpulseBuffer = null;

/** Cached short reverb impulse for tail-only mode (created once per context) */
let reverbTailOnlyImpulseBuffer = null;

/**
 * Play a musical stinger with optional fade in, fade out, and reverb.
 * `wave_complete` / `group_complete` ride the music bus (music volume + mute).
 * @param {string} key - Key from AUDIO_SFX_PATHS
 * @param {object} options - { fadeIn, fadeOut, reverb, reverbTailOnly, duration, startOffset, volume, volumeMultiplier }
 *   reverbTailOnly: if true, apply reverb only to the last ~0.2s (softens abrupt trim without echoing the whole sound)
 */
function playSFXStinger(key, options = {}) {
  const config = window.__audioConfig || {};
  const asMusic = MUSIC_STINGER_KEYS.has(key);
  if (asMusic) {
    if (config.musicEnabled === false) return;
  } else if (config.sfxEnabled === false) {
    return;
  }
  let vol = asMusic
    ? (options.volume != null ? options.volume : 1) * (options.volumeMultiplier ?? 1)
    : resolveSfxVolume(key, options, config) * (options.volumeMultiplier ?? 1);
  if (!asMusic) vol = applyBossAbilitySfxVolume(key, vol);
  if (vol <= 0) return;

  const buffer = sfxBuffers.get(key);
  if (!buffer) return;

  const ctx = getContext();
  if (!ctx) return;
  const bus = asMusic ? musicStingerGainNode : sfxGainNode;
  if (!bus) return;

  const fadeIn = options.fadeIn ?? 0;
  const fadeOut = options.fadeOut ?? 0;
  const reverbTailOnly = options.reverbTailOnly === true;
  const reverb = options.reverb !== false && !reverbTailOnly; // full reverb when reverb:true and not tail-only
  const duration = options.duration ?? buffer.duration;
  const startOffset = options.startOffset ?? 0;

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const playDuration = Math.min(duration, buffer.duration - startOffset);
  const now = ctx.currentTime;

  if (reverbTailOnly) {
    // Dry signal: full volume, no fade. Reverb send: only last ~0.2s goes to reverb for a soft tail.
    const tailLen = 0.2;
    const tailStart = now + playDuration - tailLen;

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(vol, now);
    source.connect(dryGain);
    dryGain.connect(bus);

    const sendGain = ctx.createGain();
    sendGain.gain.setValueAtTime(0, now);
    sendGain.gain.linearRampToValueAtTime(vol * 0.6, tailStart + tailLen); // ramp up during tail
    source.connect(sendGain);

    if (!reverbTailOnlyImpulseBuffer) {
      reverbTailOnlyImpulseBuffer = createReverbImpulse(ctx, 0.3);
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = reverbTailOnlyImpulseBuffer;
    convolver.normalize = true;
    sendGain.connect(convolver);

    const reverbGain = ctx.createGain();
    reverbGain.gain.value = 1;
    convolver.connect(reverbGain);
    reverbGain.connect(bus);
  } else if (reverb) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    if (fadeIn > 0) {
      gain.gain.linearRampToValueAtTime(vol, now + fadeIn);
    } else {
      gain.gain.setValueAtTime(vol, now);
    }
    const tailDuration = 0.5;
    const fadeStart = now + playDuration - fadeOut;
    const fadeEnd = fadeStart + fadeOut + tailDuration;
    gain.gain.setValueAtTime(vol, fadeStart);
    gain.gain.linearRampToValueAtTime(0, fadeEnd);
    if (!reverbImpulseBuffer) {
      reverbImpulseBuffer = createReverbImpulse(ctx, 0.5);
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = reverbImpulseBuffer;
    convolver.normalize = true;
    source.connect(convolver);
    convolver.connect(gain);
    gain.connect(bus);
  } else {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    if (fadeIn > 0) {
      gain.gain.linearRampToValueAtTime(vol, now + fadeIn);
    } else {
      gain.gain.setValueAtTime(vol, now);
    }
    if (fadeOut > 0) {
      const fadeStart = now + playDuration - fadeOut;
      gain.gain.setValueAtTime(vol, fadeStart);
      gain.gain.linearRampToValueAtTime(0, fadeStart + fadeOut);
    }
    source.connect(gain);
    gain.connect(bus);
  }

  source.start(0, startOffset, playDuration);
}

/**
 * Play a looping sound effect. Returns a handle to stop the loop.
 * @param {string} key - Key from AUDIO_SFX_PATHS
 * @param {object} options - { volume: 0-1 override, loopGap: seconds of silence between plays }
 * @returns {{ stop: function }|null} Handle to stop the loop, or null if couldn't play
 */
function playLoopingSFX(key, options = {}) {
  const config = window.__audioConfig || {};
  if (config.sfxEnabled === false) return null;
  let vol = resolveSfxVolume(key, options, config);
  vol = applyBossAbilitySfxVolume(key, vol);
  if (vol <= 0) return null;

  const buffer = sfxBuffers.get(key);
  if (!buffer) return null;

  const ctx = getContext();
  if (!ctx) return null;

  const loopGap = Number.isFinite(options.loopGap) ? Math.max(0, options.loopGap) : 0;
  if (loopGap <= 0) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = ctx.createGain();
    gain.gain.value = vol;
    source.connect(gain);
    gain.connect(sfxGainNode);

    source.start(0);

    return {
      stop: () => {
        try {
          source.stop();
        } catch (_e) {
          // Already stopped
        }
      }
    };
  }

  let stopped = false;
  let source = null;
  let gapTimer = null;

  const playOnce = () => {
    if (stopped) return;
    const playCtx = getContext();
    if (!playCtx) return;
    source = playCtx.createBufferSource();
    source.buffer = buffer;
    const gain = playCtx.createGain();
    gain.gain.value = vol;
    source.connect(gain);
    gain.connect(sfxGainNode);
    source.onended = () => {
      source = null;
      if (stopped) return;
      gapTimer = setTimeout(() => {
        gapTimer = null;
        playOnce();
      }, loopGap * 1000);
    };
    source.start(0);
  };

  playOnce();

  return {
    stop: () => {
      stopped = true;
      if (gapTimer != null) {
        clearTimeout(gapTimer);
        gapTimer = null;
      }
      if (!source) return;
      try {
        source.stop();
      } catch (_e) {
        // Already stopped
      }
      source = null;
    }
  };
}

function stopGameOverMusicFallback() {
  if (gameOverMusicFallbackHandle) {
    try {
      gameOverMusicFallbackHandle.stop();
    } catch (_e) {}
    gameOverMusicFallbackHandle = null;
  }
}

/** When game_over.mp3 is missing or decode fails, loop game-over SFX (preload buffer). */
function startGameOverMusicFallback(options = {}) {
  const config = window.__audioConfig || {};
  stopGameOverMusicFallback();
  if (config.sfxEnabled === false) return;
  unlockAudio();
  const rawMusic = config.musicVolume ?? 0.2;
  const approxVol = Math.min(1, rawMusic * MUSIC_VOLUME_SCALE * 2.5);
  gameOverMusicFallbackHandle = playLoopingSFX('game_over', {
    volume: options.volume ?? approxVol,
  });
}

/**
 * Set global SFX volume (0-1). Affects future playSFX calls. Effective volume is 0 when SFX disabled.
 * @param {number} value
 */
function setSFXVolume(value) {
  const v = Math.max(0, Math.min(1, value));
  if (window.__audioConfig) {
    window.__audioConfig.sfxVolume = v;
    const effective = window.__audioConfig.sfxEnabled !== false ? v : 0;
    if (sfxGainNode) sfxGainNode.gain.value = effective;
  } else if (sfxGainNode) {
    sfxGainNode.gain.value = v;
  }
}

/**
 * Set global music volume (0-1). Affects current and future music. Effective volume is 0 when music disabled.
 * Also affects ambient loop volume and wave/group-complete stingers.
 * @param {number} value
 */
function setMusicVolume(value) {
  const v = Math.max(0, Math.min(1, value));
  if (window.__audioConfig) {
    window.__audioConfig.musicVolume = v;
    syncMusicGain();
    const base = getBaseMusicEffectiveGain();
    if (ambientElement) ambientElement.volume = Math.min(1, base * pauseLoopVolumeMultiplier);
    if (musicElement && !currentMusicKey?.startsWith('group')) {
      musicElement.volume = base;
    }
  } else {
    const effective = v * MUSIC_VOLUME_SCALE;
    if (musicElement) musicElement.volume = effective;
    if (ambientElement) ambientElement.volume = Math.min(1, effective * pauseLoopVolumeMultiplier);
  }
}

/**
 * Set SFX on/off. Updates effective gain (0 when off).
 * @param {boolean} enabled
 */
function setSFXEnabled(enabled) {
  if (window.__audioConfig) window.__audioConfig.sfxEnabled = enabled;
  const config = window.__audioConfig || {};
  const vol = config.sfxVolume ?? 0.8;
  if (sfxGainNode) sfxGainNode.gain.value = enabled ? vol : 0;
}

/**
 * Set music on/off. Updates effective volume (0 when off). Also affects ambient.
 * @param {boolean} enabled
 */
function setMusicEnabled(enabled) {
  if (window.__audioConfig) window.__audioConfig.musicEnabled = enabled;
  syncMusicGain();
  const base = getBaseMusicEffectiveGain();
  if (ambientElement) ambientElement.volume = Math.min(1, base * pauseLoopVolumeMultiplier);
  if (musicElement && !currentMusicKey?.startsWith('group')) {
    musicElement.volume = base;
  }
}

/**
 * Play music by key. Uses single HTMLAudioElement or Web API BufferSource; stops previous track.
 * @param {string} key - Key from AUDIO_MUSIC_PATHS
 * @param {object} options - { loop: true, volume: 0-1 override }
 */
function playMusic(key, options = {}) {
  if (tutorialBlocksMusic()) return;
  const config = window.__audioConfig || {};
  const paths = config.musicPaths || {};
  const path = paths[key];
  if (!path) return;

  if (config.musicUseWebApi) {
    // Same stale pause guard as playMusicForWaveGroup — otherwise async decode callbacks no-op.
    gamePaused = false;
    unlockAudio();
    waveGroupLoopPath = null;
    stopGameOverMusicFallback();
    stopWebApiMusic();
    const seq = ++musicLoadSeq;
    loadMusicBuffer(key, path).then((buffer) => {
      unlockAudio();
      if (tutorialBlocksMusic() || seq !== musicLoadSeq) return;
      if (!buffer) {
        if (key === 'game_over') {
          startGameOverMusicFallback(options);
        }
        return;
      }
      if (gamePaused && key !== 'game_over') return;
      const ctx = getContext();
      if (!ctx || !musicGainNode) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = options.loop !== false;
      source.connect(musicGainNode);
      musicSourceNode = source;
      currentMusicKey = key;
      syncMusicGain();
      musicStartedAt = ctx.currentTime;
      musicStartOffset = 0;
      musicPerformanceStartedAt = performance.now();
      source.start(0);
    });
    return;
  }

  stopGameOverMusicFallback();
  unlockAudio();

  const vol = options.volume ?? config.musicVolume ?? 0.2;
  const loop = options.loop !== false;

  if (!musicElement) {
    musicElement = new Audio();
    musicElement.addEventListener('error', () => {
      if (waveGroupLoopPath !== null) return; // playMusicForWaveGroup handles its own errors
      currentMusicKey = null;
      waveGroupLoopPath = null;
      waveGroupMusicInLoopPhase = false;
    });
  }

  if (currentMusicKey === key && !musicElement.paused) return; // already playing

  waveGroupLoopPath = null; // Clear wave group state when using playMusic
  musicElement.pause();
  musicElement.currentTime = 0;
  musicElement.loop = loop;
  musicElement.onended = loop ? () => {
    if (currentMusicKey === key && !waveGroupLoopPath) musicElement.currentTime = 0;
  } : null;
  const cfg = window.__audioConfig || {};
  const rawVol = cfg.musicVolume ?? vol;
  const musicVol = cfg.musicEnabled !== false ? rawVol * MUSIC_VOLUME_SCALE : 0;
  musicElement.volume = musicVol;
  musicElement.src = path;
  currentMusicKey = key;
  musicElement.play().catch(() => {
    if (key === 'game_over') startGameOverMusicFallback(options);
  }); // load/play failure (e.g. missing file)
}

/**
 * Stop music.
 */
function stopMusic() {
  stopGameOverMusicFallback();
  const config = window.__audioConfig || {};
  if (config.musicUseWebApi) {
    musicLoadSeq++; // invalidate any in-flight loads
    stopWebApiMusic();
    return;
  }
  if (musicElement) {
    musicElement.pause();
    musicElement.currentTime = 0;
    musicElement.onended = null;
    musicElement.onerror = null;
  }
  currentMusicKey = null;
  waveGroupMusicInLoopPhase = false;
  waveGroupLoopPath = null;
}

/**
 * Pause wave group music (preserves position for resume). Use when wave ends.
 */
function pauseWaveGroupMusic() {
  const config = window.__audioConfig || {};
  if (config.musicUseWebApi) {
    musicLoadSeq++; // invalidate any in-flight intro→loop transition so loop doesn't start
    if (musicSourceNode) {
      unlockAudio(); // ensure context running before we read currentTime (same as ambient)
      if (musicSourceNode.buffer) {
        const ctx = getContext();
        if (ctx) {
          const dur = musicSourceNode.buffer.duration;
          musicPausedAt = (ctx.currentTime - musicStartedAt + musicStartOffset) % dur; // same formula as ambient
        }
      }
      try {
        musicSourceNode.stop();
      } catch (_e) {}
      musicSourceNode = null;
    }
    return;
  }
  if (!musicElement) return;
  musicElement.pause();
}

/**
 * Resume wave group music from where it was paused. Use when starting waves 2-5 of a group.
 * If no music is loaded for this group, starts the loop (skips intro).
 * @param {number} groupNum - Wave group number (1-indexed)
 */
function resumeWaveGroupMusic(groupNum) {
  if (tutorialBlocksMusic()) return;
  const config = window.__audioConfig || {};
  const n = resolveWaveGroupMusicIndex(groupNum);
  const key = `group${n}`;
  currentMusicKey = key;
  syncMusicGain();

  if (config.musicUseWebApi) {
    gamePaused = false; // clear pause state when explicitly resuming wave music
    unlockAudio(); // ensure context is running (may have been suspended)
    if (musicSourceNode === null && currentMusicKey === key && waveGroupLoopPath) {
      const paths = config.musicPaths || {};
      const basePath = config.waveGroupMusicBase || 'assets/sounds/music';
      const introPath = paths[`group${n}-intro`] || `${basePath}/group${n}-intro.wav`;
      const hasIntro = paths[`group${n}-intro`] != null;

      if (!waveGroupMusicInLoopPhase && hasIntro) {
        // Was in intro when paused: resume intro from position, then transition to loop
        loadMusicBuffer(`group${n}-intro`, introPath).then((introBuffer) => {
          if (tutorialBlocksMusic() || !introBuffer) return;
          const ctx = getContext();
          if (!ctx || !musicGainNode) return;
          const source = ctx.createBufferSource();
          source.buffer = introBuffer;
          source.loop = false;
          source.connect(musicGainNode);
          musicSourceNode = source;
          waveGroupMusicInLoopPhase = false;
          const offset = Math.max(0, Math.min(musicPausedAt, introBuffer.duration - 0.01));
          musicStartedAt = ctx.currentTime;
          musicStartOffset = offset;
          musicPerformanceStartedAt = performance.now();
          source.onended = () => {
            loadMusicBuffer(`group${n}-loop`, waveGroupLoopPath).then((loopBuffer) => {
              if (tutorialBlocksMusic() || !loopBuffer) return;
              const c = getContext();
              if (!c || !musicGainNode) return;
              const loopSource = c.createBufferSource();
              loopSource.buffer = loopBuffer;
              loopSource.loop = true;
              loopSource.connect(musicGainNode);
              musicSourceNode = loopSource;
              waveGroupMusicInLoopPhase = true;
              musicStartedAt = c.currentTime;
              musicStartOffset = 0;
              musicPerformanceStartedAt = performance.now();
              loopSource.start(0);
            });
          };
          source.start(0, offset);
        });
      } else {
        // Was in loop when paused: resume loop from position
        loadMusicBuffer(`group${n}-loop`, waveGroupLoopPath).then((buffer) => {
          if (tutorialBlocksMusic() || !buffer) return;
          const ctx = getContext();
          if (!ctx || !musicGainNode) return;
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(musicGainNode);
          musicSourceNode = source;
          currentMusicKey = key;
          waveGroupMusicInLoopPhase = true;
          const offset = Math.max(0, Math.min(musicPausedAt, buffer.duration - 0.01));
          musicStartedAt = ctx.currentTime;
          musicStartOffset = offset;
          musicPerformanceStartedAt = performance.now();
          source.start(0, offset);
        });
      }
      return;
    }
    if (musicSourceNode && currentMusicKey === key) return; // already playing
    // Fallback: condition may fail (e.g. state cleared); pass offset so we resume from correct position
    playMusicForWaveGroup(groupNum, {
      skipIntro: waveGroupMusicInLoopPhase,
      startOffset: musicPausedAt,
      resumeFromIntro: !waveGroupMusicInLoopPhase,
    });
    return;
  }

  if (musicElement && currentMusicKey === key && musicElement.paused) {
    musicElement.play().catch(() => {});
    return;
  }
  playMusicForWaveGroup(groupNum, { skipIntro: true });
}

/**
 * Play wave group music. Uses groupN-loop.wav for all groups.
 * If groupN-intro.wav exists in config: play intro first, then loop groupN-loop.wav.
 * If no intro: play groupN-loop.wav directly and loop it.
 * Pause/resume preserves position via setMusicPaused.
 */
function playMusicForWaveGroup(groupNum, options = {}) {
  if (tutorialBlocksMusic()) return;
  const skipIntro = options.skipIntro === true;
  const startOffset = options.startOffset ?? 0;
  const resumeFromIntro = options.resumeFromIntro === true; // pause was during intro; resume intro from offset
  const config = window.__audioConfig || {};
  const paths = config.musicPaths || {};
  const basePath = config.waveGroupMusicBase || 'assets/sounds/music';
  const n = resolveWaveGroupMusicIndex(groupNum);

  const introPath = paths[`group${n}-intro`] || `${basePath}/group${n}-intro.wav`;
  const loopPath = paths[`group${n}-loop`] || `${basePath}/group${n}-loop.wav`;
  const hasIntro = paths[`group${n}-intro`] != null;

  // Wave group track is starting — clear stale gamePaused so Web Audio decode callbacks can start.
  // Otherwise playLoopBuffer / intro branches no-op (same guard resumeWaveGroupMusic clears).
  // Typical case: load → startPlacementPhase pauses loop first → pauseGameWithAudio skips audio,
  // leaving gamePaused true from an earlier pause while the loop was still running.
  gamePaused = false;

  const key = `group${n}`;
  currentMusicKey = key;
  waveGroupMusicInLoopPhase = false;
  waveGroupLoopPath = loopPath;
  syncMusicGain();

  if (config.musicUseWebApi) {
    stopWebApiMusic();
    const seq = ++musicLoadSeq;

    const playLoopBuffer = (buffer) => {
      if (tutorialBlocksMusic() || !buffer || seq !== musicLoadSeq || gamePaused) return;
      const ctx = getContext();
      if (!ctx || !musicGainNode) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(musicGainNode);
      musicSourceNode = source;
      waveGroupMusicInLoopPhase = true;
      const offset = Math.max(0, Math.min(startOffset, buffer.duration - 0.01));
      musicStartedAt = ctx.currentTime;
      musicStartOffset = offset;
      musicPerformanceStartedAt = performance.now();
      source.start(0, offset);
    };

    if (resumeFromIntro && hasIntro && startOffset > 0) {
      // Resuming from middle of intro (e.g. after game pause during intro)
      loadMusicBuffer(`group${n}-intro`, introPath).then((introBuffer) => {
        if (tutorialBlocksMusic() || !introBuffer || seq !== musicLoadSeq || gamePaused) return;
        const ctx = getContext();
        if (!ctx || !musicGainNode) return;
        const source = ctx.createBufferSource();
        source.buffer = introBuffer;
        source.loop = false;
        source.connect(musicGainNode);
        musicSourceNode = source;
        waveGroupMusicInLoopPhase = false;
        const offset = Math.max(0, Math.min(startOffset, introBuffer.duration - 0.01));
        musicStartedAt = ctx.currentTime;
        musicStartOffset = offset;
        musicPerformanceStartedAt = performance.now();
        source.onended = () => {
          loadMusicBuffer(`group${n}-loop`, loopPath).then(playLoopBuffer);
        };
        source.start(0, offset);
      }).catch(() => {
        loadMusicBuffer(`group${n}-loop`, loopPath).then(playLoopBuffer);
      });
      return;
    }

    if (skipIntro || !hasIntro) {
      loadMusicBuffer(`group${n}-loop`, loopPath).then(playLoopBuffer);
      return;
    }

    loadMusicBuffer(`group${n}-intro`, introPath).then((introBuffer) => {
      if (tutorialBlocksMusic() || !introBuffer || seq !== musicLoadSeq || gamePaused) return;
      const ctx = getContext();
      if (!ctx || !musicGainNode) return;
      const source = ctx.createBufferSource();
      source.buffer = introBuffer;
      source.loop = false;
      source.connect(musicGainNode);
      musicSourceNode = source;
      musicStartedAt = ctx.currentTime;
      musicStartOffset = 0;
      musicPerformanceStartedAt = performance.now();
      source.onended = () => {
        loadMusicBuffer(`group${n}-loop`, loopPath).then(playLoopBuffer);
      };
      source.start(0);
    }).catch(() => {
      loadMusicBuffer(`group${n}-loop`, loopPath).then(playLoopBuffer);
    });
    return;
  }

  if (!musicElement) {
    musicElement = new Audio();
    musicElement.addEventListener('error', () => {
      waveGroupLoopPath = null;
      waveGroupMusicInLoopPhase = false;
    });
  }

  musicElement.volume = getMusicGainForKey(key);

  const playLoop = () => {
    musicElement.onended = null;
    musicElement.onerror = null;
    musicElement.loop = true;
    musicElement.src = loopPath;
    waveGroupMusicInLoopPhase = true;
    musicElement.play().catch(() => {});
  };

  if (skipIntro || !hasIntro) {
    playLoop();
    return;
  }

  musicElement.pause();
  musicElement.currentTime = 0;
  musicElement.loop = false;
  musicElement.src = introPath;

  musicElement.onended = () => playLoop();
  musicElement.onerror = () => {
    musicElement.onended = null;
    musicElement.onerror = null;
    playLoop();
  };

  musicElement.play().catch(() => playLoop());
}

/**
 * Pause / resume music (e.g. when game is paused).
 * @param {boolean} paused
 * @param {object} options - { resumeWaveMusic: boolean } when paused=false, if false only clears gamePaused (caller will play ambient)
 */
function setMusicPaused(paused, options = {}) {
  if (!paused && tutorialBlocksMusic()) return;
  const config = window.__audioConfig || {};
  if (config.musicUseWebApi) {
    gamePaused = paused;
    if (paused) {
      if (musicSourceNode) {
        unlockAudio(); // ensure context running before we read currentTime (same as ambient)
        if (musicSourceNode.buffer) {
          const ctx = getContext();
          if (ctx) {
            const dur = musicSourceNode.buffer.duration;
            musicPausedAt = (ctx.currentTime - musicStartedAt + musicStartOffset) % dur; // same formula as ambient
          }
        }
        try {
          musicSourceNode.stop();
        } catch (_e) {}
        musicSourceNode = null;
      }
    } else if (options.resumeWaveMusic !== false && currentMusicKey) {
      unlockAudio(); // ensure context is running (may have been suspended)
      syncMusicGain();
      const paths = config.musicPaths || {};
      const basePath = config.waveGroupMusicBase || 'assets/sounds/music';
      let loadPath, bufKey, loop;
      if (waveGroupLoopPath) {
        if (waveGroupMusicInLoopPhase) {
          loadPath = waveGroupLoopPath;
          bufKey = `${currentMusicKey}-loop`;
          loop = true;
        } else {
          loadPath = paths[`${currentMusicKey}-intro`] || `${basePath}/${currentMusicKey}-intro.wav`;
          bufKey = `${currentMusicKey}-intro`;
          loop = false;
        }
      } else {
        loadPath = paths[currentMusicKey];
        bufKey = currentMusicKey;
        loop = true;
      }
      if (loadPath) {
        loadMusicBuffer(bufKey, loadPath).then((buffer) => {
          if (tutorialBlocksMusic() || !buffer) return;
          const ctx = getContext();
          if (!ctx || !musicGainNode) return;
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = !!loop;
          source.connect(musicGainNode);
          musicSourceNode = source;
          const offset = Math.max(0, Math.min(musicPausedAt, buffer.duration - 0.01));
          musicStartedAt = ctx.currentTime;
          musicStartOffset = offset;
          musicPerformanceStartedAt = performance.now();
          source.start(0, offset);
        });
      }
    }
    return;
  }
  if (!musicElement) return;
  if (paused) musicElement.pause();
  else if (currentMusicKey) musicElement.play().catch(() => {});
}

/**
 * Remember ambient_loop's playback position. Other pause loops restart each session.
 */
function noteAmbientPosition() {
  if (ambientTrackKey !== 'ambient_loop') return;
  const config = window.__audioConfig || {};
  if (config.musicUseWebApi) {
    if (!ambientSourceNode?.buffer) return;
    const ctx = getContext();
    if (!ctx) return;
    const dur = ambientSourceNode.buffer.duration || 0;
    if (dur <= 0) return;
    ambientPausedAt = (ctx.currentTime - ambientStartedAt + ambientStartOffset) % dur;
    return;
  }
  if (ambientElement && Number.isFinite(ambientElement.currentTime)) {
    ambientPausedAt = ambientElement.currentTime;
  }
}

/**
 * Seek the HTML pause-loop element once its metadata is available.
 * @param {number} seconds
 * @param {boolean} waitForLoad - True when src just changed
 */
function seekAmbientElement(seconds, waitForLoad) {
  if (!ambientElement) return;
  const seek = () => {
    const dur = ambientElement.duration;
    const offset = Math.max(0, seconds || 0);
    try {
      if (Number.isFinite(dur) && dur > 0.05) {
        ambientElement.currentTime = Math.min(offset, dur - 0.01);
      } else if (offset === 0) {
        ambientElement.currentTime = 0;
      }
    } catch (_e) {}
  };
  if (waitForLoad) {
    ambientElement.addEventListener('loadedmetadata', seek, { once: true });
  } else {
    seek();
  }
}

/**
 * True when nextKey would replace the other of ambient_loop / upgrade_loop
 * while that one is still playing (or its start is in flight).
 * @param {string} nextKey
 * @returns {boolean}
 */
function exclusivePauseLoopBlocks(nextKey) {
  const current = exclusivePauseLoopKey;
  if (!current || current === nextKey) return false;
  return NON_INTERRUPTING_PAUSE_LOOPS.has(current) && NON_INTERRUPTING_PAUSE_LOOPS.has(nextKey);
}

/**
 * Choose which music loop plays while the game is paused.
 * Defaults to ambient_loop. Screen-specific loops use the music volume and mute,
 * same as ambient. If the previous loop is playing, it stops; call playAmbient()
 * to start the new one.
 * ambient_loop and upgrade_loop cannot replace each other. A request for one
 * while the other is playing is ignored until that loop is paused or stopped.
 * @param {string} [key='ambient_loop'] Key from AUDIO_MUSIC_PATHS
 */
function setPauseLoop(key = 'ambient_loop') {
  const next = (typeof key === 'string' && key) ? key : 'ambient_loop';
  if (next === pauseLoopKey) return;
  if (exclusivePauseLoopBlocks(next)) return;
  const previous = pauseLoopKey;
  pauseLoopKey = next;
  if (ambientPlaying && ambientTrackKey === previous) {
    pauseAmbient();
  }
}

/**
 * Play the current pause-screen loop (ambient_loop unless setPauseLoop chose another).
 * Uses music volume and mute. Won't play if wave music is already playing.
 * ambient_loop resumes from its last position; other loops start at the beginning.
 * @param {object} [options] - { fadeInSec: number, volumeMultiplier: number, key?: string }
 */
function playAmbient(options = {}) {
  if (tutorialBlocksMusic()) return;
  const config = window.__audioConfig || {};
  const paths = config.musicPaths || {};
  const key = options.key || pauseLoopKey || 'ambient_loop';
  const path = paths[key];
  if (!path) return;
  // Don't let ambient_loop and upgrade_loop cut each other off.
  if (exclusivePauseLoopBlocks(key)) return;

  // A specific pause screen replaces a pending ambient fade-in.
  if (key !== 'ambient_loop' && ambientDelayedTimeoutId !== null) {
    clearTimeout(ambientDelayedTimeoutId);
    ambientDelayedTimeoutId = null;
  }
  // Don't play if a delayed ambient is pending (wave/group complete flow)
  if (ambientDelayedTimeoutId !== null) return;

  const fadeInSec = options.fadeInSec ?? 0;
  pauseLoopVolumeMultiplier = key === 'upgrade_loop' ? UPGRADE_LOOP_VOLUME_MULTIPLIER : 1;
  const volumeMultiplier = Math.max(0, (options.volumeMultiplier ?? 1) * pauseLoopVolumeMultiplier);

  if (config.musicUseWebApi) {
    if (musicSourceNode && currentMusicKey) return; // music playing
    if (ambientSourceNode && ambientTrackKey === key) return; // already playing this loop
    if (ambientTrackKey === 'ambient_loop' && key !== 'ambient_loop') noteAmbientPosition();
    exclusivePauseLoopKey = key;
    const ambientSeq = ++ambientPlaySeq;
    if (ambientSourceNode) {
      try {
        ambientSourceNode.stop();
      } catch (_e) {}
      ambientSourceNode = null;
    }
    ambientPlaying = false;
    loadMusicBuffer(key, path).then((buffer) => {
      if (tutorialBlocksMusic() || !buffer || ambientSeq !== ambientPlaySeq || (musicSourceNode && currentMusicKey)) {
        if (ambientSeq === ambientPlaySeq) exclusivePauseLoopKey = null;
        return;
      }
      const ctx = getContext();
      if (!ctx || !musicGainNode) {
        if (ambientSeq === ambientPlaySeq) exclusivePauseLoopKey = null;
        return;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gainNode = ctx.createGain();
      const enabled = config.musicEnabled !== false;
      const steadyGain = enabled ? volumeMultiplier : 0;
      gainNode.gain.setValueAtTime(fadeInSec > 0 ? 0 : steadyGain, ctx.currentTime);
      gainNode.connect(musicGainNode);
      source.connect(gainNode);
      ambientGainNode = gainNode;
      ambientSourceNode = source;
      ambientPlaying = true;
      ambientTrackKey = key;
      const saved = key === 'ambient_loop' ? ambientPausedAt : 0;
      const offset = Math.max(0, Math.min(saved, Math.max(0, buffer.duration - 0.01)));
      ambientStartedAt = ctx.currentTime;
      ambientStartOffset = offset;
      source.start(0, offset);
      if (fadeInSec > 0) {
        const target = enabled ? volumeMultiplier : 0;
        gainNode.gain.linearRampToValueAtTime(target, ctx.currentTime + fadeInSec);
      }
    });
    return;
  }

  if (musicElement && !musicElement.paused && currentMusicKey) return;

  const vol = (config.musicVolume ?? 0.2) * MUSIC_VOLUME_SCALE;
  const musicVol = config.musicEnabled !== false ? vol : 0;
  // HTMLAudioElement.volume cannot exceed 1; Web Audio gain (above) is uncapped.
  const targetVol = Math.min(1, musicVol * volumeMultiplier);

  if (!ambientElement) {
    ambientElement = new Audio();
    ambientElement.loop = true;
    ambientElement.addEventListener('error', () => {
      ambientPlaying = false;
      exclusivePauseLoopKey = null;
    });
  }

  if (ambientPlaying && ambientTrackKey === key && !ambientElement.paused) return;

  exclusivePauseLoopKey = key;
  if (ambientTrackKey === 'ambient_loop' && key !== 'ambient_loop') noteAmbientPosition();

  ambientElement.volume = fadeInSec > 0 ? 0 : targetVol;
  const resumeAmbient = key === 'ambient_loop'
    && ambientTrackKey === 'ambient_loop'
    && !!ambientElement.src
    && ambientElement.paused;
  if (!resumeAmbient) {
    const filePath = path.split('?')[0];
    const srcChanged = !ambientElement.src || !ambientElement.src.includes(filePath);
    ambientTrackKey = key;
    if (srcChanged) ambientElement.src = path;
    if (key === 'ambient_loop') {
      seekAmbientElement(ambientPausedAt, srcChanged);
    } else {
      seekAmbientElement(0, srcChanged);
    }
  }
  ambientPlaying = true;
  ambientTrackKey = key;
  ambientElement.play().catch(() => {
    ambientPlaying = false;
    exclusivePauseLoopKey = null;
  });
  if (fadeInSec > 0 && targetVol > 0) {
    const start = performance.now();
    const step = () => {
      const elapsed = (performance.now() - start) / 1000;
      const t = Math.min(1, elapsed / fadeInSec);
      ambientElement.volume = targetVol * t;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

/**
 * Schedule ambient to play after a delay, and fade in when it starts.
 * Use when a wave/group completes so the wave-complete/group-complete stingers can be heard clearly.
 * Cancels any pending delayed ambient. Cleared when pauseAmbient is called (e.g. wave start).
 * @param {object} [options] - { delayMs: 5000, fadeInSec: 2, volumeMultiplier: 1 }
 */
function playAmbientDelayed(options = {}) {
  if (tutorialBlocksMusic()) {
    if (ambientDelayedTimeoutId !== null) {
      clearTimeout(ambientDelayedTimeoutId);
      ambientDelayedTimeoutId = null;
    }
    return;
  }
  const delayMs = options.delayMs ?? 5000;
  const fadeInSec = options.fadeInSec ?? 2;
  const volumeMultiplier = options.volumeMultiplier ?? 1;

  if (ambientDelayedTimeoutId !== null) {
    clearTimeout(ambientDelayedTimeoutId);
    ambientDelayedTimeoutId = null;
  }

  ambientDelayedTimeoutId = setTimeout(() => {
    ambientDelayedTimeoutId = null;
    playAmbient({ fadeInSec, volumeMultiplier });
  }, delayMs);
}

/**
 * Pause ambient loop (preserves position for resume). Use when switching to wave music.
 * Does NOT reset currentTime - playAmbient() will resume from where it left off.
 */
function pauseAmbient() {
  if (ambientDelayedTimeoutId !== null) {
    clearTimeout(ambientDelayedTimeoutId);
    ambientDelayedTimeoutId = null;
  }
  noteAmbientPosition();
  const config = window.__audioConfig || {};
  if (config.musicUseWebApi) {
    ambientPlaySeq++; // invalidate any in-flight ambient load
    if (ambientSourceNode) {
      try {
        ambientSourceNode.stop();
      } catch (_e) {}
      ambientSourceNode = null;
    }
    ambientPlaying = false;
    exclusivePauseLoopKey = null;
    return;
  }
  if (ambientElement) {
    ambientElement.pause();
  }
  ambientPlaying = false;
  exclusivePauseLoopKey = null;
}

/**
 * Stop ambient loop (resets position). Use for game over or full stop.
 */
function stopAmbient() {
  if (ambientDelayedTimeoutId !== null) {
    clearTimeout(ambientDelayedTimeoutId);
    ambientDelayedTimeoutId = null;
  }
  const config = window.__audioConfig || {};
  if (config.musicUseWebApi) {
    ambientPlaySeq++;
    if (ambientSourceNode) {
      try {
        ambientSourceNode.stop();
      } catch (_e) {}
      ambientSourceNode = null;
    }
  } else if (ambientElement) {
    ambientElement.pause();
    ambientElement.currentTime = 0;
  }
  ambientPausedAt = 0;
  ambientPlaying = false;
  ambientTrackKey = null;
  exclusivePauseLoopKey = null;
  pauseLoopKey = 'ambient_loop';
  pauseLoopVolumeMultiplier = 1;
}

/**
 * Set ambient volume (follows music volume).
 * @param {number} value
 */
function setAmbientVolume(value) {
  if (ambientElement) {
    const cfg = window.__audioConfig || {};
    const v = Math.max(0, Math.min(1, value)) * MUSIC_VOLUME_SCALE;
    const vol = cfg.musicEnabled !== false ? v : 0;
    ambientElement.volume = vol;
  }
}

/**
 * Initialize the audio manager: create context (will be unlocked on first click),
 * set volumes from config, preload SFX.
 * @param {object} config - { sfxVolume, musicVolume, sfxPaths, musicPaths, sfxMaxConcurrent }
 */
function init(config = {}) {
  const sfxPaths = config.sfxPaths || {};
  /** @type {Set<string>} */
  const bossAbilitySfxKeys = new Set();
  for (const [k, p] of Object.entries(sfxPaths)) {
    if (typeof p === 'string' && p.includes('/bosses/')) bossAbilitySfxKeys.add(k);
  }

  window.__audioConfig = {
    sfxEnabled: config.sfxEnabled !== false,
    musicEnabled: config.musicEnabled !== false,
    sfxVolume: config.sfxVolume ?? 0.8,
    musicVolume: config.musicVolume ?? 0.2,
    sfxPaths,
    musicPaths: config.musicPaths || {},
    sfxMaxConcurrent: config.sfxMaxConcurrent ?? 4,
    waveGroupMusicBase: config.waveGroupMusicBase || 'assets/sounds/music',
    musicUseWebApi: config.musicUseWebApi === true,
    bossAbilitySfxKeys,
    bossAbilitySfxVolumeMultiplier: config.bossAbilitySfxVolumeMultiplier ?? 1,
    bossAbilitySfxVolumeByKey: config.bossAbilitySfxVolumeByKey || {},
    sfxVolumeByKey: config.sfxVolumeByKey || {},
    sfxVolumeMultiplierByKey: config.sfxVolumeMultiplierByKey || {},
  };

  getContext();
  setSFXVolume(window.__audioConfig.sfxVolume);
  setMusicVolume(window.__audioConfig.musicVolume);

  if (config.sfxPaths && Object.keys(config.sfxPaths).length > 0) {
    preloadAllSFX(config.sfxPaths, window.__audioConfig);
  }
}

export const AudioManager = {
  init,
  unlockAudio,
  preloadSFX,
  preloadAllSFX,
  playSFX,
  stopSFXKey,
  playSFXSegment,
  playSFXStinger,
  playLoopingSFX,
  playMusic,
  playMusicForWaveGroup,
  pauseWaveGroupMusic,
  resumeWaveGroupMusic,
  stopMusic,
  setMusicPaused,
  setPauseLoop,
  playAmbient,
  playAmbientDelayed,
  pauseAmbient,
  stopAmbient,
  setSFXVolume,
  setMusicVolume,
  setSFXEnabled,
  setMusicEnabled,
};
