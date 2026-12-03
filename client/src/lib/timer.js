export function computeClockOffset(serverNow, clientNow = Date.now()) {
  if (typeof serverNow !== 'number') return 0;
  return serverNow - clientNow;
}

export function computeRemainingMs(timerState, offsetMs = 0, clientNow = Date.now()) {
  if (!timerState) return 25 * 60 * 1000;
  if (timerState.status === 'running' && timerState.startedAtServer) {
    const startedMs =
      typeof timerState.startedAtServer === 'number'
        ? timerState.startedAtServer
        : Date.parse(timerState.startedAtServer);
    const elapsed = clientNow + offsetMs - startedMs;
    return Math.max(0, timerState.durationMs - elapsed);
  }
  if (timerState.status === 'paused') {
    return Math.max(0, timerState.remainingMsAtPause ?? timerState.durationMs ?? 0);
  }
  return Math.max(0, timerState.durationMs ?? 25 * 60 * 1000);
}

export function formatTimerMs(ms) {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
