/**
 * Frozen wall-clock for temporary booster duration.
 * Time does not advance while the wave is not running, the loop is paused, upgrade
 * selection is open, or gameState.isPaused is set — matching pause extension in GameLoop#resume.
 *
 * Kept in this module (no CONFIG import) so configHelpers can share the clock
 * without a cycle through config.js.
 *
 * @param {object|null|undefined} gameState
 * @param {{ isPaused?: boolean }|null|undefined} gameLoop
 * @returns {number}
 */
export function getTempPowerUpTimeReference(gameState, gameLoop) {
  const now = Date.now();
  if (!gameState) return now;

  const w = gameState.wave;
  const betweenWaves = !w || w.isActive !== true;
  const pausedSim = !!(gameLoop && gameLoop.isPaused);
  // Fallback only when a gameLoop reference is unavailable.
  const pausedStateOnly = !gameLoop && gameState.isPaused === true;
  const upgradeMode = gameState.isUpgradeSelectionMode === true;
  const freeze = pausedSim || pausedStateOnly || upgradeMode || betweenWaves;

  if (!freeze) {
    // Clear stale pause anchor after normal gameplay resumes.
    if (gameState.pauseStartTime != null) {
      gameState.pauseStartTime = null;
    }
    gameState._tempPowerUpUiHoldAtMs = null;
    return now;
  }
  // Only anchor to pauseStartTime while actually paused.
  if ((pausedSim || pausedStateOnly) && gameState.pauseStartTime != null && gameState.pauseStartTime !== undefined) {
    return gameState.pauseStartTime;
  }
  if (gameState._tempPowerUpUiHoldAtMs == null || !Number.isFinite(gameState._tempPowerUpUiHoldAtMs)) {
    gameState._tempPowerUpUiHoldAtMs = now;
  }
  return gameState._tempPowerUpUiHoldAtMs;
}
