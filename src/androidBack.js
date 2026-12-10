// Pure Android hardware/gesture back-button state resolver

export const EXIT_CONFIRM_WINDOW_MS = 2200;

export function resolveAndroidBackAction({
  activeOverlay = null,
  isPlaying = false,
  isPaused = false,
  nowMs = 0,
  lastLobbyBackMs = -Infinity,
  confirmWindowMs = EXIT_CONFIRM_WINDOW_MS,
} = {}) {
  if (activeOverlay) {
    return { action: 'close_overlay', target: activeOverlay };
  }
  if (isPlaying) {
    return { action: isPaused ? 'resume_game' : 'pause_game' };
  }
  if (nowMs - lastLobbyBackMs <= confirmWindowMs) {
    return { action: 'exit_app' };
  }
  return { action: 'confirm_exit', nextLastLobbyBackMs: nowMs };
}
