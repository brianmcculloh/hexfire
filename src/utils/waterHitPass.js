/**
 * One water application (a tower frame, suppression-bomb blast, or water-tank
 * explosion) must not also collect loot that this same application just spawned.
 * Gifts, burning containers, and similar pops drop onto hexes the blast has not
 * visited yet; without this, those drops are one-shot by the rest of the pass.
 *
 * Nested blasts (a tank chain inside a bomb, inside a tower frame) share one id.
 * Immunity lasts only while that pass is still running, so a later tower spray
 * or a second bomb can still pick the loot up.
 */

export function beginWaterHitPass(gameState) {
  if (!gameState) return;
  const depth = gameState._waterHitPassDepth || 0;
  if (depth === 0) {
    gameState._waterHitPassId = (gameState._waterHitPassId || 0) + 1;
  }
  gameState._waterHitPassDepth = depth + 1;
}

export function endWaterHitPass(gameState) {
  if (!gameState) return;
  const depth = gameState._waterHitPassDepth || 0;
  gameState._waterHitPassDepth = depth > 0 ? depth - 1 : 0;
}

/** Call when a map pickup is created. No-op outside an active water pass. */
export function markSpawnedDuringWaterHit(gameState, entity) {
  if (!gameState || !entity) return;
  // EMP ripples span many frames: id snapshot blocks re-hits; skip tagging immunity so
  // gift loot isn't permanently resistant to tower water after the pulse passes.
  if (gameState.empSystem?._empDestructibleSnapshot) return;
  if ((gameState._waterHitPassDepth || 0) > 0) {
    entity.waterHitImmunePassId = gameState._waterHitPassId;
  }
}

export function isImmuneToActiveWaterHit(gameState, entity) {
  if (!gameState || !entity) return false;
  if ((gameState._waterHitPassDepth || 0) <= 0) return false;
  return entity.waterHitImmunePassId === gameState._waterHitPassId;
}
