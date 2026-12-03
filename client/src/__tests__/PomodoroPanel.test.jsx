import { render, screen } from '@testing-library/react';
import PomodoroPanel from '../components/PomodoroPanel.jsx';
import { computeClockOffset, computeRemainingMs, formatTimerMs } from '../lib/timer.js';

describe('PomodoroPanel & server-authoritative timer math', () => {
  it('computes remaining time from serverNow, clock offset, and startedAtServer', () => {
    const clientNow = 1_700_000_000_000;
    const serverNow = clientNow + 5_000; // server clock is 5s ahead
    const offset = computeClockOffset(serverNow, clientNow);
    expect(offset).toBe(5_000);

    const timerState = {
      phase: 'focus',
      status: 'running',
      startedAtServer: new Date(serverNow - 60_000).toISOString(), // started 60s ago on server
      durationMs: 25 * 60 * 1000,
    };

    const remaining = computeRemainingMs(timerState, offset, clientNow);
    expect(remaining).toBe(24 * 60 * 1000);
    expect(formatTimerMs(remaining)).toBe('24:00');
  });

  it('renders formatted remaining time and phase from server state', () => {
    const now = Date.now();
    const timerState = {
      phase: 'shortBreak',
      status: 'paused',
      remainingMsAtPause: 5 * 60 * 1000,
      durationMs: 5 * 60 * 1000,
      cycleCount: 1,
      serverNow: now,
    };

    render(<PomodoroPanel timerState={timerState} offsetMs={0} canControl={true} />);

    expect(screen.getByTestId('timer-display')).toHaveTextContent('05:00');
    expect(screen.getByText(/short break/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resume/i })).toBeInTheDocument();
  });
});
