import http from 'node:http';
import request from 'supertest';
import { io as createClient } from 'socket.io-client';
import app from '../src/app.js';
import { initSocketServer } from '../src/sockets/index.js';
import { clearAllPresence } from '../src/sockets/presence.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from './helpers/db.js';

function connectSocket(port, token) {
  return new Promise((resolve, reject) => {
    const client = createClient(`http://127.0.0.1:${port}`, {
      auth: token ? { token } : undefined,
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

describe('Socket.io Foundation (Auth, Room Join, Presence)', () => {
  let httpServer;
  let ioServer;
  let port;
  let ownerToken;
  let outsiderToken;
  let roomId;

  beforeAll(async () => {
    await connectTestDB();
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
    const u1 = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
    });
    ownerToken = u1.body.accessToken;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'Password123!',
    });
    outsiderToken = u2.body.accessToken;

    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Physics', subject: 'Science' });
    roomId = roomRes.body.room._id;
  });

  afterEach(async () => {
    clearAllPresence();
    await clearTestDB();
  });

  afterAll(async () => {
    await new Promise((resolve) => ioServer.close(resolve));
    await disconnectTestDB();
  });

  it('rejects unauthenticated and invalid-token socket connections', async () => {
    await expect(connectSocket(port, null)).rejects.toThrow('UNAUTHORIZED');
    await expect(connectSocket(port, 'bad.jwt.token')).rejects.toThrow('UNAUTHORIZED');
  });

  it('rejects non-member on room:join', async () => {
    const outsiderSocket = await connectSocket(port, outsiderToken);
    try {
      const ack = await new Promise((resolve) => {
        outsiderSocket.emit('room:join', { roomId }, resolve);
      });
      expect(ack.ok).toBe(false);
      expect(ack.error.code).toBe('FORBIDDEN');
    } finally {
      outsiderSocket.disconnect();
    }
  });

  it('tracks multi-tab presence and cleans up on final disconnect', async () => {
    // Bob joins room via REST
    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${outsiderToken}`);

    const aliceTab1 = await connectSocket(port, ownerToken);
    const aliceTab2 = await connectSocket(port, ownerToken);
    const bobSocket = await connectSocket(port, outsiderToken);

    try {
      const join1 = await new Promise((resolve) => {
        aliceTab1.emit('room:join', { roomId }, resolve);
      });
      expect(join1.ok).toBe(true);
      expect(join1.onlineUsers).toHaveLength(1);

      const join2 = await new Promise((resolve) => {
        aliceTab2.emit('room:join', { roomId }, resolve);
      });
      expect(join2.ok).toBe(true);
      // Still only 1 unique user (Alice)
      expect(join2.onlineUsers).toHaveLength(1);

      const bobJoin = await new Promise((resolve) => {
        bobSocket.emit('room:join', { roomId }, resolve);
      });
      expect(bobJoin.ok).toBe(true);
      expect(bobJoin.onlineUsers).toHaveLength(2);

      // Disconnecting Alice's first tab should keep Alice online
      aliceTab1.disconnect();
      await new Promise((r) => setTimeout(r, 80));

      // Disconnecting Alice's second tab should trigger presence:update with only Bob
      const presencePromise = new Promise((resolve) => {
        bobSocket.once('presence:update', resolve);
      });
      aliceTab2.disconnect();
      const update = await presencePromise;
      expect(update.roomId).toBe(roomId);
      expect(update.onlineUsers).toHaveLength(1);
      expect(update.onlineUsers[0].name).toBe('Bob');
    } finally {
      aliceTab1.disconnect();
      aliceTab2.disconnect();
      bobSocket.disconnect();
    }
  });
});
