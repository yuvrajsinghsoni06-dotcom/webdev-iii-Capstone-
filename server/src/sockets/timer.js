import mongoose from 'mongoose';
import { z } from 'zod';
import { Room } from '../models/Room.js';
import { DEFAULT_DURATIONS_MS, TimerState } from '../models/TimerState.js';
import { getMemberRole } from '../middleware/roomAuth.js';

const objectIdString = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid roomId');

const timerStartSchema = z.object({
  roomId: objectIdString,
  phase: z.enum(['focus', 'shortBreak', 'longBreak']).optional(),
  durationMs: z
    .number()
    .int()
    .min(50)
    .max(120 * 60 * 1000)
    .optional(),
});

const timerRoomSchema = z.object({
  roomId: objectIdString,
});

// Map<roomId, NodeJS.Timeout>
const activeTimeouts = new Map();

export function clearAllTimerTimeouts() {
  for (const timer of activeTimeouts.values()) {
    clearTimeout(timer);
  }
  activeTimeouts.clear();
}

export function clearRoomTimeout(roomId) {
  const rid = String(roomId);
  const existing = activeTimeouts.get(rid);
  if (existing) {
    clearTimeout(existing);
    activeTimeouts.delete(rid);
  }
}

export function formatTimerStatePayload(state, roomId) {
  const now = Date.now();
  if (!state) {
    return {
      roomId: String(roomId),
      phase: 'focus',
      status: 'idle',
      startedAtServer: null,
      durationMs: DEFAULT_DURATIONS_MS.focus,
      remainingMsAtPause: DEFAULT_DURATIONS_MS.focus,
      cycleCount: 0,
      serverNow: now,
    };
  }
  return {
    roomId: String(state.room),
    phase: state.phase,
    status: state.status,
    startedAtServer: state.startedAtServer ? state.startedAtServer.toISOString() : null,
    durationMs: state.durationMs,
    remainingMsAtPause: state.remainingMsAtPause,
    cycleCount: state.cycleCount,
    serverNow: now,
  };
}

function getNextPhaseAndCycle(currentPhase, currentCycleCount) {
  if (currentPhase === 'focus') {
    const nextCycle = currentCycleCount + 1;
    const nextPhase = nextCycle % 4 === 0 ? 'longBreak' : 'shortBreak';
    return { phase: nextPhase, cycleCount: nextCycle };
  }
  return { phase: 'focus', cycleCount: currentCycleCount };
}

async function advanceTimerPhase(io, roomId) {
  const rid = String(roomId);
  activeTimeouts.delete(rid);

  const state = await TimerState.findOne({ room: rid });
  if (!state || state.status !== 'running') return;

  const { phase, cycleCount } = getNextPhaseAndCycle(state.phase, state.cycleCount);
  const nextDuration = DEFAULT_DURATIONS_MS[phase];
  const now = new Date();

  state.phase = phase;
  state.cycleCount = cycleCount;
  state.status = 'running';
  state.startedAtServer = now;
  state.durationMs = nextDuration;
  state.remainingMsAtPause = nextDuration;
  await state.save();

  scheduleRoomTimeout(io, rid, nextDuration);
  io.to(rid).emit('timer:state', formatTimerStatePayload(state, rid));
}

function scheduleRoomTimeout(io, roomId, delayMs) {
  const rid = String(roomId);
  clearRoomTimeout(rid);
  const safeDelay = Math.max(0, delayMs);
  const handle = setTimeout(() => {
    advanceTimerPhase(io, rid).catch((err) => {
      console.error('Failed to auto-advance timer:', err);
    });
  }, safeDelay);
  if (typeof handle.unref === 'function') {
    handle.unref();
  }
  activeTimeouts.set(rid, handle);
}

export async function rebuildTimerTimeouts(io) {
  const runningTimers = await TimerState.find({ status: 'running' });
  const now = Date.now();
  for (const state of runningTimers) {
    const startedMs = state.startedAtServer ? state.startedAtServer.getTime() : now;
    const elapsed = now - startedMs;
    const remaining = state.durationMs - elapsed;
    if (remaining <= 0) {
      await advanceTimerPhase(io, state.room);
    } else {
      scheduleRoomTimeout(io, state.room, remaining);
    }
  }
}

export async function getRoomTimerStatePayload(roomId) {
  const state = await TimerState.findOne({ room: roomId });
  return formatTimerStatePayload(state, roomId);
}

async function authorizeTimerControl(socket, roomId, userId) {
  if (!socket.rooms.has(roomId)) {
    return { ok: false, code: 'FORBIDDEN', message: 'Join the room first' };
  }
  const room = await Room.findById(roomId);
  if (!room) {
    return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Room not found' };
  }
  const role = getMemberRole(room, userId);
  if (!role) {
    return { ok: false, code: 'FORBIDDEN', message: 'You are not a member of this room' };
  }
  const canControl = role === 'owner' || role === 'moderator' || room.allowMemberTimerControl;
  if (!canControl) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Only room owner or moderators can control the timer',
    };
  }
  return { ok: true, room };
}

export function registerTimerHandlers(io, socket) {
  const user = socket.data.user;

  socket.on('timer:start', async (payload, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    try {
      const parsed = timerStartSchema.safeParse(payload);
      if (!parsed.success) {
        return respond({
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid timer:start payload' },
        });
      }

      const { roomId, phase, durationMs } = parsed.data;
      const authz = await authorizeTimerControl(socket, roomId, user._id);
      if (!authz.ok) {
        return respond({ ok: false, error: { code: authz.code, message: authz.message } });
      }

      let state = await TimerState.findOne({ room: roomId });
      const targetPhase = phase || state?.phase || 'focus';
      const targetDuration = durationMs ?? DEFAULT_DURATIONS_MS[targetPhase];
      const now = new Date();

      if (!state) {
        state = new TimerState({
          room: roomId,
          phase: targetPhase,
          status: 'running',
          startedAtServer: now,
          durationMs: targetDuration,
          remainingMsAtPause: targetDuration,
          cycleCount: 0,
          startedBy: user._id,
        });
      } else {
        state.phase = targetPhase;
        state.status = 'running';
        state.startedAtServer = now;
        state.durationMs = targetDuration;
        state.remainingMsAtPause = targetDuration;
        state.startedBy = user._id;
      }

      await state.save();
      scheduleRoomTimeout(io, roomId, targetDuration);

      const statePayload = formatTimerStatePayload(state, roomId);
      io.to(roomId).emit('timer:state', statePayload);
      return respond({ ok: true, state: statePayload });
    } catch {
      return respond({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Failed to start timer' },
      });
    }
  });

  socket.on('timer:pause', async (payload, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    try {
      const parsed = timerRoomSchema.safeParse(payload);
      if (!parsed.success) {
        return respond({
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid timer:pause payload' },
        });
      }

      const { roomId } = parsed.data;
      const authz = await authorizeTimerControl(socket, roomId, user._id);
      if (!authz.ok) {
        return respond({ ok: false, error: { code: authz.code, message: authz.message } });
      }

      const state = await TimerState.findOne({ room: roomId });
      if (!state || state.status !== 'running') {
        return respond({
          ok: false,
          error: { code: 'INVALID_STATE', message: 'Timer is not currently running' },
        });
      }

      clearRoomTimeout(roomId);
      const elapsed = Date.now() - (state.startedAtServer ? state.startedAtServer.getTime() : 0);
      const remaining = Math.max(0, state.durationMs - elapsed);

      state.status = 'paused';
      state.startedAtServer = null;
      state.remainingMsAtPause = remaining;
      await state.save();

      const statePayload = formatTimerStatePayload(state, roomId);
      io.to(roomId).emit('timer:state', statePayload);
      return respond({ ok: true, state: statePayload });
    } catch {
      return respond({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Failed to pause timer' },
      });
    }
  });

  socket.on('timer:resume', async (payload, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    try {
      const parsed = timerRoomSchema.safeParse(payload);
      if (!parsed.success) {
        return respond({
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid timer:resume payload' },
        });
      }

      const { roomId } = parsed.data;
      const authz = await authorizeTimerControl(socket, roomId, user._id);
      if (!authz.ok) {
        return respond({ ok: false, error: { code: authz.code, message: authz.message } });
      }

      const state = await TimerState.findOne({ room: roomId });
      if (!state || state.status !== 'paused') {
        return respond({
          ok: false,
          error: { code: 'INVALID_STATE', message: 'Timer is not currently paused' },
        });
      }

      const duration = Math.max(50, state.remainingMsAtPause);
      state.status = 'running';
      state.startedAtServer = new Date();
      state.durationMs = duration;
      state.startedBy = user._id;
      await state.save();

      scheduleRoomTimeout(io, roomId, duration);

      const statePayload = formatTimerStatePayload(state, roomId);
      io.to(roomId).emit('timer:state', statePayload);
      return respond({ ok: true, state: statePayload });
    } catch {
      return respond({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Failed to resume timer' },
      });
    }
  });

  socket.on('timer:reset', async (payload, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    try {
      const parsed = timerRoomSchema.safeParse(payload);
      if (!parsed.success) {
        return respond({
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid timer:reset payload' },
        });
      }

      const { roomId } = parsed.data;
      const authz = await authorizeTimerControl(socket, roomId, user._id);
      if (!authz.ok) {
        return respond({ ok: false, error: { code: authz.code, message: authz.message } });
      }

      clearRoomTimeout(roomId);

      const state = await TimerState.findOneAndUpdate(
        { room: roomId },
        {
          $set: {
            phase: 'focus',
            status: 'idle',
            startedAtServer: null,
            durationMs: DEFAULT_DURATIONS_MS.focus,
            remainingMsAtPause: DEFAULT_DURATIONS_MS.focus,
            cycleCount: 0,
            startedBy: user._id,
          },
        },
        { upsert: true, returnDocument: 'after' }
      );

      const statePayload = formatTimerStatePayload(state, roomId);
      io.to(roomId).emit('timer:state', statePayload);
      return respond({ ok: true, state: statePayload });
    } catch {
      return respond({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Failed to reset timer' },
      });
    }
  });
}
