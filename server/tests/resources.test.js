import request from 'supertest';
import app from '../src/app.js';
import { Resource } from '../src/models/Resource.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from './helpers/db.js';

describe('Resources, Votes & Bookmarks API', () => {
  let ownerToken;
  let memberToken;
  let outsiderToken;
  let roomId;

  beforeAll(async () => {
    await connectTestDB();
    await Resource.syncIndexes();
  });

  beforeEach(async () => {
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

    const u3 = await request(app).post('/api/auth/register').send({
      name: 'Outsider',
      email: 'outsider@example.com',
      password: 'Password123!',
    });
    outsiderToken = u3.body.accessToken;

    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Algorithms', subject: 'CS' });
    roomId = roomRes.body.room._id;

    await request(app)
      .post(`/api/rooms/${roomId}/join`)
      .set('Authorization', `Bearer ${memberToken}`);
  });

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  it('creates note and link resources with normalized tags, and blocks non-members', async () => {
    const noteRes = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'note',
        title: 'Dijkstra Notes',
        body: 'Use a min-heap for O((V+E) log V).',
        tags: [' Graphs ', 'Shortest-Path', 'graphs'],
      });

    expect(noteRes.status).toBe(201);
    expect(noteRes.body.resource.tags).toEqual(['graphs', 'shortest-path']);

    const linkRes = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: 'link',
        title: 'Visualgo',
        url: 'https://visualgo.net/en',
        tags: ['visualization'],
      });
    expect(linkRes.status).toBe(201);

    const outsiderRes = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ type: 'note', title: 'Hack', body: 'Nope' });
    expect(outsiderRes.status).toBe(403);
  });

  it('supports safe file uploads and rejects disallowed file types', async () => {
    const okUpload = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${memberToken}`)
      .field('type', 'file')
      .field('title', 'Cheat Sheet')
      .field('tags', 'graphs,dp')
      .attach('file', Buffer.from('# Study Notes\nDP states'), {
        filename: 'notes.md',
        contentType: 'text/markdown',
      });

    expect(okUpload.status).toBe(201);
    expect(okUpload.body.resource.fileMeta.originalName).toBe('notes.md');
    expect(okUpload.body.resource.fileMeta.url).toMatch(/^\/uploads\/.+\.md$/);

    // Clean up uploaded file via delete endpoint
    const delRes = await request(app)
      .delete(`/api/resources/${okUpload.body.resource._id}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(delRes.status).toBe(204);

    const badUpload = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${memberToken}`)
      .field('type', 'file')
      .field('title', 'Bad Script')
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'evil.html',
        contentType: 'text/html',
      });

    expect(badUpload.status).toBe(400);
    expect(badUpload.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('enforces vote uniqueness and idempotency (double vote does not double count)', async () => {
    const created = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'note', title: 'Merge Sort', body: 'Divide and conquer' });
    const resourceId = created.body.resource._id;

    const v1 = await request(app)
      .put(`/api/resources/${resourceId}/vote`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(v1.status).toBe(200);
    expect(v1.body).toEqual({ voteCount: 1, hasVoted: true });

    const v2 = await request(app)
      .put(`/api/resources/${resourceId}/vote`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(v2.status).toBe(200);
    expect(v2.body).toEqual({ voteCount: 1, hasVoted: true });

    const u1 = await request(app)
      .delete(`/api/resources/${resourceId}/vote`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(u1.status).toBe(200);
    expect(u1.body).toEqual({ voteCount: 0, hasVoted: false });

    const u2 = await request(app)
      .delete(`/api/resources/${resourceId}/vote`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(u2.status).toBe(200);
    expect(u2.body).toEqual({ voteCount: 0, hasVoted: false });
  });

  it('handles bookmark idempotency and GET /api/me/bookmarks', async () => {
    const created = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'note', title: 'AVL Trees', body: 'Self-balancing BST' });
    const resourceId = created.body.resource._id;

    const b1 = await request(app)
      .put(`/api/resources/${resourceId}/bookmark`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(b1.status).toBe(200);
    expect(b1.body).toEqual({ isBookmarked: true });

    const b2 = await request(app)
      .put(`/api/resources/${resourceId}/bookmark`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(b2.status).toBe(200);

    const list = await request(app)
      .get('/api/me/bookmarks')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(list.status).toBe(200);
    expect(list.body.bookmarks).toHaveLength(1);
    expect(list.body.bookmarks[0].resource.title).toBe('AVL Trees');

    const del = await request(app)
      .delete(`/api/resources/${resourceId}/bookmark`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ isBookmarked: false });

    const listAfter = await request(app)
      .get('/api/me/bookmarks')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(listAfter.body.bookmarks).toHaveLength(0);
  });

  it('filters by tag/type, sorts by top/new, and checks edit/delete permissions', async () => {
    const r1 = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'note', title: 'Note A', body: 'Body A', tags: ['dp'] });
    const r2 = await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ type: 'link', title: 'Link B', url: 'https://example.com', tags: ['graphs'] });

    await request(app)
      .put(`/api/resources/${r1.body.resource._id}/vote`)
      .set('Authorization', `Bearer ${memberToken}`);

    const topRes = await request(app)
      .get(`/api/rooms/${roomId}/resources?sort=top`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(topRes.status).toBe(200);
    expect(topRes.body.resources[0].title).toBe('Note A');

    const tagRes = await request(app)
      .get(`/api/rooms/${roomId}/resources?tag=graphs`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(tagRes.body.resources).toHaveLength(1);
    expect(tagRes.body.resources[0].title).toBe('Link B');

    // Member cannot edit owner's resource
    const forbiddenEdit = await request(app)
      .patch(`/api/resources/${r1.body.resource._id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ title: 'Stolen' });
    expect(forbiddenEdit.status).toBe(403);

    // Owner (room owner) can delete member's resource
    const ownerDel = await request(app)
      .delete(`/api/resources/${r2.body.resource._id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerDel.status).toBe(204);
  });
});
