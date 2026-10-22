import { getTowerRangeHexBonusFromTemps } from '../config.js';
import { getTempPowerUpTimeReference } from './tempPowerUpTime.js';

export { getTempPowerUpTimeReference };

/**
 * True only while tower/item HP can actually change from fire/water/vortex.
 * When false (placement, pause, between waves), HP bar coast hints must be 0 —
 * otherwise tooltips/map bars invent drain while the sim is frozen.
 * @param {object|null|undefined} gameState
 * @returns {boolean}
 */
export function isHealthBarDamageSimActive(gameState) {
  if (!gameState?.wave?.isActive || gameState.wave.isPlacementPhase) return false;
  if (gameState.isPaused) return false;
  if (typeof window !== 'undefined' && window.gameLoop?.isPaused) return false;
  return true;
}

/**
 * Active Range Extender bonus (+1 hex ring per stack) using the same clock as temp expiry UI.
 * @param {object} [gameState]
 * @param {{ isPaused?: boolean }|null|undefined} [gameLoop]
 * @returns {number}
 */
export function getTowerRangeHexBonusForGameState(gameState, gameLoop) {
  const temps = gameState?.player?.tempPowerUps || [];
  const now = getTempPowerUpTimeReference(gameState, gameLoop);
  return getTowerRangeHexBonusFromTemps(temps, now);
}
