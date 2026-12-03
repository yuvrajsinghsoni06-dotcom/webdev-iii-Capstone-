import request from 'supertest';
import app from '../src/app.js';
import { Message } from '../src/models/Message.js';
import { Resource } from '../src/models/Resource.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from './helpers/db.js';

describe('Security & Hardening Checks', () => {
  beforeAll(async () => {
    await connectTestDB();
  });

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  it('sets helmet security headers and returns 400 INVALID_JSON on malformed JSON', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "bad"');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('cascade-deletes resources and messages when a room is deleted', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'Password123!',
    });
    const token = reg.body.accessToken;

    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Temp Room', subject: 'Testing' });
    const roomId = roomRes.body.room._id;

    await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'note', title: 'Note', body: 'Will be deleted' });

    await Message.create({ room: roomId, sender: reg.body.user._id, content: 'Hello' });

    const del = await request(app)
      .delete(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);

    expect(await Resource.countDocuments({ room: roomId })).toBe(0);
    expect(await Message.countDocuments({ room: roomId })).toBe(0);
  });
});
