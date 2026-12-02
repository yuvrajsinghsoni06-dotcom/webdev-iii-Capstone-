import request from 'supertest';
import app from '../src/app.js';
import { Room } from '../src/models/Room.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from './helpers/db.js';

describe('Rooms API (/api/rooms)', () => {
  let ownerToken;
  let memberToken;
  let memberId;
  let outsiderToken;

  beforeAll(async () => {
    await connectTestDB();
    await Room.syncIndexes();
  });

  beforeEach(async () => {
    const u1 = await request(app).post('/api/auth/register').send({
      name: 'Owner User',
      email: 'owner@example.com',
      password: 'Password123!',
    });
    ownerToken = u1.body.accessToken;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Member User',
      email: 'member@example.com',
      password: 'Password123!',
    });
    memberToken = u2.body.accessToken;
    memberId = u2.body.user._id;

    const u3 = await request(app).post('/api/auth/register').send({
      name: 'Outsider User',
      email: 'outsider@example.com',
      password: 'Password123!',
    });
    outsiderToken = u3.body.accessToken;
  });

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  it('requires authentication for all room routes', async () => {
    const res = await request(app).get('/api/rooms');
    expect(res.status).toBe(401);
  });

  it('creates public and private rooms and assigns creator as owner', async () => {
    const res = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Linear Algebra',
        subject: 'Mathematics',
        description: 'Eigenvalues and vector spaces',
        isPrivate: false,
      });

    expect(res.status).toBe(201);
    expect(res.body.room.name).toBe('Linear Algebra');
    expect(res.body.room.inviteCode).toEqual(expect.any(String));
    expect(res.body.room.members).toHaveLength(1);
    expect(res.body.room.members[0].role).toBe('owner');
  });

  it('discovers public rooms, hides private rooms from non-members, and strips inviteCode for non-members', async () => {
    await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'DSA Study', subject: 'Computer Science', isPrivate: false });

    await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Secret Lab', subject: 'Physics', isPrivate: true });

    const outsiderList = await request(app)
      .get('/api/rooms')
      .set('Authorization', `Bearer ${outsiderToken}`);

    expect(outsiderList.status).toBe(200);
    expect(outsiderList.body.rooms).toHaveLength(1);
    expect(outsiderList.body.rooms[0].name).toBe('DSA Study');
    expect(outsiderList.body.rooms[0].inviteCode).toBeUndefined();

    const searchRes = await request(app)
      .get('/api/rooms?q=DSA')
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.rooms).toHaveLength(1);
  });

  it('enforces inviteCode for private rooms and prevents double joining', async () => {
    const created = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Private Calculus', subject: 'Math', isPrivate: true });

    const roomId = created.body.room._id;
    const inviteCode = created.body.room.inviteCode;

    const getPrivate = await request(app)
      .get(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(getPrivate.status).toBe(403);

    const badJoin = await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ inviteCode: 'WRONGCODE' });
    expect(badJoin.status).toBe(403);

    const goodJoin = await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ inviteCode });
    expect(goodJoin.status).toBe(200);
    expect(goodJoin.body.room.members).toHaveLength(2);

    const doubleJoin = await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ inviteCode });
    expect(doubleJoin.status).toBe(409);
    expect(doubleJoin.body.error.code).toBe('ALREADY_MEMBER');
  });

  it('allows members to leave but prevents owner from leaving', async () => {
    const created = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Biology 101', subject: 'Biology' });
    const roomId = created.body.room._id;

    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${memberToken}`);

    const ownerLeave = await request(app)
      .post(`/api/rooms/${roomId}/leave`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerLeave.status).toBe(409);

    const memberLeave = await request(app)
      .post(`/api/rooms/${roomId}/leave`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberLeave.status).toBe(200);
  });

  it('enforces owner/moderator permissions on PATCH and owner-only on DELETE', async () => {
    const created = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Chemistry', subject: 'Science' });
    const roomId = created.body.room._id;
    const oldCode = created.body.room.inviteCode;

    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${memberToken}`);

    const memberPatch = await request(app)
      .patch(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Hacked Name' });
    expect(memberPatch.status).toBe(403);

    // Promote member to moderator directly in DB to verify moderator permissions
    await Room.updateOne(
      { _id: roomId, 'members.user': memberId },
      { $set: { 'members.$.role': 'moderator' } }
    );

    const modPatch = await request(app)
      .patch(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ description: 'Updated by mod', regenerateInviteCode: true });
    expect(modPatch.status).toBe(200);
    expect(modPatch.body.room.description).toBe('Updated by mod');
    expect(modPatch.body.room.inviteCode).not.toBe(oldCode);

    const modDelete = await request(app)
      .delete(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(modDelete.status).toBe(403);

    const ownerDelete = await request(app)
      .delete(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerDelete.status).toBe(204);

    const afterDelete = await request(app)
      .get(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(afterDelete.status).toBe(404);
  });

  it('returns 400 for invalid ObjectId parameter', async () => {
    const res = await request(app)
      .get('/api/rooms/not-an-object-id')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
