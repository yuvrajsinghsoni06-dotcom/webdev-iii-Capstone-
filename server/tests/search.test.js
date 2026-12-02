import request from 'supertest';
import app from '../src/app.js';
import { Resource } from '../src/models/Resource.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from './helpers/db.js';

describe('Search API (/api/rooms/:roomId/search)', () => {
  let memberToken;
  let outsiderToken;
  let roomId;
  let otherRoomId;

  beforeAll(async () => {
    await connectTestDB();
    await Resource.syncIndexes();
  });

  beforeEach(async () => {
    const u1 = await request(app).post('/api/auth/register').send({
      name: 'Searcher',
      email: 'searcher@example.com',
      password: 'Password123!',
    });
    memberToken = u1.body.accessToken;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Outsider',
      email: 'outsider@example.com',
      password: 'Password123!',
    });
    outsiderToken = u2.body.accessToken;

    const r1 = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Linear Algebra', subject: 'Math' });
    roomId = r1.body.room._id;

    const r2 = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ name: 'Other Room', subject: 'Other' });
    otherRoomId = r2.body.room._id;

    await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'note',
        title: 'Eigenvalues and Eigenvectors',
        body: 'Eigenvalues satisfy det(A - lambda I) = 0.',
        tags: ['linear', 'exam'],
      });

    await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'note',
        title: 'Matrix Multiplication',
        body: 'Sometimes eigenvalues are mentioned in chapter 5.',
        tags: ['linear', 'matrices'],
      });

    await request(app)
      .post(`/api/rooms/${roomId}/resources`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'link',
        title: '3Blue1Brown Essence of Linear Algebra',
        url: 'https://www.3blue1brown.com/topics/linear-algebra',
        tags: ['video', 'linear'],
      });

    // Resource in another room should never leak into roomId search
    await request(app)
      .post(`/api/rooms/${otherRoomId}/resources`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({
        type: 'note',
        title: 'Eigenvalues in Quantum Mechanics',
        body: 'Eigenvalues eigenvalues',
        tags: ['quantum'],
      });
  });

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  it('performs $text search sorted by textScore relevance and isolates by room', async () => {
    const res = await request(app)
      .get(`/api/rooms/${roomId}/search?q=eigenvalues`)
      .set('Authorization', `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    expect(res.body.resources).toHaveLength(2);
    expect(res.body.resources[0].title).toBe('Eigenvalues and Eigenvectors');
    expect(res.body.resources[1].title).toBe('Matrix Multiplication');
  });

  it('filters by comma-separated tags and resource type', async () => {
    const res = await request(app)
      .get(`/api/rooms/${roomId}/search?tags=linear,exam`)
      .set('Authorization', `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    expect(res.body.resources).toHaveLength(1);
    expect(res.body.resources[0].title).toBe('Eigenvalues and Eigenvectors');

    const linkOnly = await request(app)
      .get(`/api/rooms/${roomId}/search?tags=linear&type=link`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(linkOnly.status).toBe(200);
    expect(linkOnly.body.resources).toHaveLength(1);
    expect(linkOnly.body.resources[0].type).toBe('link');
  });

  it('paginates results and enforces hard max limit', async () => {
    const page1 = await request(app)
      .get(`/api/rooms/${roomId}/search?tags=linear&page=1&limit=2`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(page1.status).toBe(200);
    expect(page1.body.resources).toHaveLength(2);
    expect(page1.body.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    const page2 = await request(app)
      .get(`/api/rooms/${roomId}/search?tags=linear&page=2&limit=2`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(page2.status).toBe(200);
    expect(page2.body.resources).toHaveLength(1);

    const tooLarge = await request(app)
      .get(`/api/rooms/${roomId}/search?tags=linear&limit=100`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(tooLarge.status).toBe(400);
    expect(tooLarge.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 when neither q nor tags is provided, and 403 for non-members', async () => {
    const empty = await request(app)
      .get(`/api/rooms/${roomId}/search`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(empty.status).toBe(400);

    const forbidden = await request(app)
      .get(`/api/rooms/${roomId}/search?q=eigenvalues`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(forbidden.status).toBe(403);
  });
});
