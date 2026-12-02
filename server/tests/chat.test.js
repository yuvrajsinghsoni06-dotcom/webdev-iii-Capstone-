import http from 'node:http';
import request from 'supertest';
import { io as createClient } from 'socket.io-client';
import app from '../src/app.js';
import { Message } from '../src/models/Message.js';
import { initSocketServer } from '../src/sockets/index.js';
import { clearAllPresence } from '../src/sockets/presence.js';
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

describe('Real-Time Chat & History Pagination', () => {
  let httpServer;
  let ioServer;
  let port;
  let aliceToken;
  let bobToken;
  let outsiderToken;
  let roomId;

  beforeAll(async () => {
    await connectTestDB();
    await Message.syncIndexes();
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
    aliceToken = u1.body.accessToken;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'Password123!',
    });
    bobToken = u2.body.accessToken;

    const u3 = await request(app).post('/api/auth/register').send({
      name: 'Outsider',
      email: 'outsider@example.com',
      password: 'Password123!',
    });
    outsiderToken = u3.body.accessToken;

    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ name: 'Calculus', subject: 'Math' });
    roomId = roomRes.body.room._id;

    await request(app).post(`/api/rooms/${roomId}/join`).set('Authorization', `Bearer ${bobToken}`);
  });

  afterEach(async () => {
    clearAllPresence();
    await clearTestDB();
  });

  afterAll(async () => {
    await new Promise((resolve) => ioServer.close(resolve));
    await disconnectTestDB();
  });

  it('persists chat:send to MongoDB, broadcasts chat:message, and relays chat:typing', async () => {
    const aliceSocket = await connectSocket(port, aliceToken);
    const bobSocket = await connectSocket(port, bobToken);

    try {
      await new Promise((r) => aliceSocket.emit('room:join', { roomId }, r));
      await new Promise((r) => bobSocket.emit('room:join', { roomId }, r));

      const typingPromise = new Promise((resolve) => {
        bobSocket.once('chat:typing', resolve);
      });
      aliceSocket.emit('chat:typing', { roomId, isTyping: true });
      const typingEvt = await typingPromise;
      expect(typingEvt.isTyping).toBe(true);
      expect(typingEvt.name).toBe('Alice');

      const msgPromise = new Promise((resolve) => {
        bobSocket.once('chat:message', resolve);
      });
      const ack = await new Promise((resolve) => {
        aliceSocket.emit('chat:send', { roomId, content: 'Hello study group!' }, resolve);
      });

      expect(ack.ok).toBe(true);
      expect(ack.message.content).toBe('Hello study group!');

      const broadcast = await msgPromise;
      expect(broadcast.message.content).toBe('Hello study group!');
      expect(broadcast.message.sender.name).toBe('Alice');

      const savedCount = await Message.countDocuments({ room: roomId });
      expect(savedCount).toBe(1);
    } finally {
      aliceSocket.disconnect();
      bobSocket.disconnect();
    }
  });

  it('rejects chat:send if not joined or invalid content', async () => {
    const bobSocket = await connectSocket(port, bobToken);
    try {
      const notJoined = await new Promise((resolve) => {
        bobSocket.emit('chat:send', { roomId, content: 'Hi' }, resolve);
      });
      expect(notJoined.ok).toBe(false);
      expect(notJoined.error.code).toBe('FORBIDDEN');

      await new Promise((r) => bobSocket.emit('room:join', { roomId }, r));

      const emptyMsg = await new Promise((resolve) => {
        bobSocket.emit('chat:send', { roomId, content: '   ' }, resolve);
      });
      expect(emptyMsg.ok).toBe(false);
      expect(emptyMsg.error.code).toBe('VALIDATION_ERROR');
    } finally {
      bobSocket.disconnect();
    }
  });

  it('paginates chat history with cursor (?before=...&limit=...) and blocks non-members', async () => {
    const aliceSocket = await connectSocket(port, aliceToken);
    try {
      await new Promise((r) => aliceSocket.emit('room:join', { roomId }, r));
      for (const text of ['msg 1', 'msg 2', 'msg 3']) {
        await new Promise((r) => aliceSocket.emit('chat:send', { roomId, content: text }, r));
        await new Promise((r) => setTimeout(r, 15));
      }
    } finally {
      aliceSocket.disconnect();
    }

    const page1 = await request(app)
      .get(`/api/rooms/${roomId}/messages?limit=2`)
      .set('Authorization', `Bearer ${bobToken}`);

    expect(page1.status).toBe(200);
    expect(page1.body.messages.map((m) => m.content)).toEqual(['msg 2', 'msg 3']);
    expect(page1.body.hasMore).toBe(true);
    expect(page1.body.nextCursor).toEqual(expect.any(String));

    const page2 = await request(app)
      .get(
        `/api/rooms/${roomId}/messages?before=${encodeURIComponent(page1.body.nextCursor)}&limit=2`
      )
      .set('Authorization', `Bearer ${bobToken}`);

    expect(page2.status).toBe(200);
    expect(page2.body.messages.map((m) => m.content)).toEqual(['msg 1']);
    expect(page2.body.hasMore).toBe(false);

    const forbidden = await request(app)
      .get(`/api/rooms/${roomId}/messages`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(forbidden.status).toBe(403);
  });
});
