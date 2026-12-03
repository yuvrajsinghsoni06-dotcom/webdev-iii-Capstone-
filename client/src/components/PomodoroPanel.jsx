import { useEffect, useState } from 'react';
import { computeRemainingMs, formatTimerMs } from '../lib/timer.js';

const PHASE_LABELS = {
  focus: 'Focus Session',
  shortBreak: 'Short Break',
  longBreak: 'Long Break',
};

export default function PomodoroPanel({
  timerState,
  offsetMs = 0,
  canControl = false,
  onStart,
  onPause,
  onResume,
  onReset,
}) {
  const [, setTick] = useState(0);

  // Re-render periodically while running; time is always derived from server timestamps.
  useEffect(() => {
    if (timerState?.status !== 'running') return undefined;
    const id = setInterval(() => {
      setTick((t) => t + 1);
    }, 250);
    return () => clearInterval(id);
  }, [timerState?.status]);

  const remainingMs = computeRemainingMs(timerState, offsetMs);
  const phase = timerState?.phase || 'focus';
  const status = timerState?.status || 'idle';
  const cycleCount = timerState?.cycleCount || 0;

  return (
    <section
      aria-label="Synced Pomodoro Timer"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">Pomodoro Timer</h2>
        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
          {PHASE_LABELS[phase] || 'Focus'}
        </span>
      </div>

      <div className="my-4 text-center">
        <p
          data-testid="timer-display"
          className="font-mono text-4xl font-bold tracking-tight text-slate-900"
        >
          {formatTimerMs(remainingMs)}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Status: <span className="capitalize">{status}</span> • Completed cycles: {cycleCount}
        </p>
      </div>

      {canControl ? (
        <div className="flex flex-wrap justify-center gap-2">
          {status === 'idle' && (
            <button
              type="button"
              onClick={onStart}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Start
            </button>
          )}
          {status === 'running' && (
            <button
              type="button"
              onClick={onPause}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600"
            >
              Pause
            </button>
          )}
          {status === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Resume
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset
          </button>
        </div>
      ) : (
        <p className="text-center text-xs text-slate-500">Synced with room moderators</p>
      )}
    </section>
  );
}
