import http from 'node:http';
import request from 'supertest';
import { io as createClient } from 'socket.io-client';
import app from '../src/app.js';
import { TimerState } from '../src/models/TimerState.js';
import { initSocketServer } from '../src/sockets/index.js';
import { clearAllPresence } from '../src/sockets/presence.js';
import { clearAllTimerTimeouts, rebuildTimerTimeouts } from '../src/sockets/timer.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from './helpers/db.js';

function connectSocket(port, token) {
  return new Promise((resolve, reject) => {
    const client = createClient(`http://127.0.0.1:${port}`, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    client.once('connect', () => resolve(client));
    client.once('connect_error', (err) => {
      client.close();
      reject(err);
    });
  });
}

describe('Synced Pomodoro Timer', () => {
  let httpServer;
  let ioServer;
  let port;
  let ownerToken;
  let memberToken;
  let roomId;

  beforeAll(async () => {
    await connectTestDB();
    await TimerState.syncIndexes();
    httpServer = http.createServer(app);
    ioServer = initSocketServer(httpServer);
    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        port = httpServer.address().port;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    clearAllPresence();
    clearAllTimerTimeouts();

    const u1 = await request(app).post('/api/auth/register').send({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'Password123!',
    });
    ownerToken = u1.body.accessToken;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Member',
      email: 'member@example.com',
      password: 'Password123!',
    });
    memberToken = u2.body.accessToken;

    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Pomodoro Room', subject: 'Study', allowMemberTimerControl: false });
    roomId = roomRes.body.room._id;

    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${memberToken}`);
  });

  afterEach(async () => {
    clearAllTimerTimeouts();
    clearAllPresence();
    await clearTestDB();
  });

  afterAll(async () => {
    await new Promise((resolve) => ioServer.close(resolve));
    await disconnectTestDB();
  });

  it('runs start, pause, resume, reset and syncs late joiner immediately', async () => {
    const ownerSocket = await connectSocket(port, ownerToken);
    const lateSocket = await connectSocket(port, memberToken);

    try {
      await new Promise((r) => ownerSocket.emit('room:join', { roomId }, r));

      const startAck = await new Promise((resolve) => {
        ownerSocket.emit('timer:start', { roomId, durationMs: 10000 }, resolve);
      });
      expect(startAck.ok).toBe(true);
      expect(startAck.state.status).toBe('running');
      expect(startAck.state.phase).toBe('focus');
      expect(startAck.state.durationMs).toBe(10000);
      expect(typeof startAck.state.serverNow).toBe('number');

      await new Promise((r) => setTimeout(r, 60));

      // Late joiner joins and receives timer:state immediately
      const lateStatePromise = new Promise((resolve) => {
        lateSocket.once('timer:state', resolve);
      });
      const joinAck = await new Promise((resolve) => {
        lateSocket.emit('room:join', { roomId }, resolve);
      });
      const lateState = await lateStatePromise;

      expect(joinAck.ok).toBe(true);
      expect(lateState.status).toBe('running');
      expect(lateState.startedAtServer).toBe(startAck.state.startedAtServer);
      expect(lateState.durationMs).toBe(10000);

      // Pause
      const pauseAck = await new Promise((resolve) => {
        ownerSocket.emit('timer:pause', { roomId }, resolve);
      });
      expect(pauseAck.ok).toBe(true);
      expect(pauseAck.state.status).toBe('paused');
      expect(pauseAck.state.remainingMsAtPause).toBeLessThan(10000);
      expect(pauseAck.state.remainingMsAtPause).toBeGreaterThan(0);

      // Resume
      const resumeAck = await new Promise((resolve) => {
        ownerSocket.emit('timer:resume', { roomId }, resolve);
      });
      expect(resumeAck.ok).toBe(true);
      expect(resumeAck.state.status).toBe('running');
      expect(resumeAck.state.durationMs).toBe(pauseAck.state.remainingMsAtPause);

      // Reset
      const resetAck = await new Promise((resolve) => {
        ownerSocket.emit('timer:reset', { roomId }, resolve);
      });
      expect(resetAck.ok).toBe(true);
      expect(resetAck.state.status).toBe('idle');
      expect(resetAck.state.phase).toBe('focus');
      expect(resetAck.state.cycleCount).toBe(0);
    } finally {
      ownerSocket.disconnect();
      lateSocket.disconnect();
    }
  });

  it('enforces timer control permissions based on role and allowMemberTimerControl', async () => {
    const memberSocket = await connectSocket(port, memberToken);
    try {
      await new Promise((r) => memberSocket.emit('room:join', { roomId }, r));

      const denied = await new Promise((resolve) => {
        memberSocket.emit('timer:start', { roomId, durationMs: 5000 }, resolve);
      });
      expect(denied.ok).toBe(false);
      expect(denied.error.code).toBe('FORBIDDEN');

      // Enable allowMemberTimerControl via PATCH /api/rooms/:id
      await request(app)
        .patch(`/api/rooms/${roomId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ allowMemberTimerControl: true });

      const allowed = await new Promise((resolve) => {
        memberSocket.emit('timer:start', { roomId, durationMs: 5000 }, resolve);
      });
      expect(allowed.ok).toBe(true);
      expect(allowed.state.status).toBe('running');
    } finally {
      memberSocket.disconnect();
    }
  });

  it('auto-advances from focus to shortBreak (and longBreak on 4th cycle) and rebuilds on restart', async () => {
    const ownerSocket = await connectSocket(port, ownerToken);
    try {
      await new Promise((r) => ownerSocket.emit('room:join', { roomId }, r));

      const nextPhasePromise = new Promise((resolve) => {
        let count = 0;
        ownerSocket.on('timer:state', (state) => {
          count += 1;
          // 1st is from room:join (idle), 2nd is timer:start (focus), 3rd is auto-advance (shortBreak)
          if (state.phase === 'shortBreak' && state.status === 'running') {
            resolve({ state, count });
          }
        });
      });

      await new Promise((resolve) => {
        ownerSocket.emit('timer:start', { roomId, durationMs: 120 }, resolve);
      });

      const { state } = await nextPhasePromise;
      expect(state.phase).toBe('shortBreak');
      expect(state.cycleCount).toBe(1);

      // Simulate 3rd completed cycle in DB and rebuild timeout on "server restart"
      clearAllTimerTimeouts();
      await TimerState.findOneAndUpdate(
        { room: roomId },
        {
          $set: {
            phase: 'focus',
            status: 'running',
            cycleCount: 3,
            startedAtServer: new Date(),
            durationMs: 100,
          },
        }
      );

      const longBreakPromise = new Promise((resolve) => {
        ownerSocket.on('timer:state', (s) => {
          if (s.phase === 'longBreak' && s.cycleCount === 4) {
            resolve(s);
          }
        });
      });

      await rebuildTimerTimeouts(ioServer);
      const longBreakState = await longBreakPromise;
      expect(longBreakState.phase).toBe('longBreak');
      expect(longBreakState.cycleCount).toBe(4);
    } finally {
      ownerSocket.disconnect();
    }
  });
});
