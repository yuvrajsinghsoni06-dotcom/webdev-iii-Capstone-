import request from 'supertest';
import app from '../src/app.js';
import { User } from '../src/models/User.js';
import { clearTestDB, connectTestDB, disconnectTestDB } from './helpers/db.js';

describe('Auth API (/api/auth)', () => {
  beforeAll(async () => {
    await connectTestDB();
  });

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  const sampleUser = {
    name: 'Alice Student',
    email: 'Alice@Example.com',
    password: 'Password123!',
  };

  describe('POST /api/auth/register', () => {
    it('registers a user, returns 201 without passwordHash, and sets httpOnly refresh cookie', async () => {
      const res = await request(app).post('/api/auth/register').send(sampleUser);

      expect(res.status).toBe(201);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user).toMatchObject({
        name: 'Alice Student',
        email: 'alice@example.com',
      });
      expect(res.body.user.passwordHash).toBeUndefined();

      const setCookie = res.headers['set-cookie'];
      expect(setCookie).toBeDefined();
      expect(setCookie[0]).toMatch(/refreshToken=/);
      expect(setCookie[0]).toMatch(/HttpOnly/i);
    });

    it('returns 409 when registering with an existing email', async () => {
      await request(app).post('/api/auth/register').send(sampleUser);
      const res = await request(app).post('/api/auth/register').send(sampleUser);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_EXISTS');
    });

    it('returns 400 on invalid input or NoSQL injection object', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: 'A', email: { $ne: '' }, password: '123' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(res.body.error.details)).toBe(true);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/register').send(sampleUser);
    });

    it('logs in with valid credentials and sets refresh cookie', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: sampleUser.password });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.headers['set-cookie'][0]).toMatch(/refreshToken=/);
    });

    it('returns 401 on wrong password', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: 'WrongPassword!' });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('returns 401 on non-existent email', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'Password123!' });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns current user with valid access token', async () => {
      const reg = await request(app).post('/api/auth/register').send(sampleUser);
      const token = reg.body.accessToken;

      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('alice@example.com');
      expect(res.body.user.passwordHash).toBeUndefined();
    });

    it('returns 401 when missing or invalid token', async () => {
      const noToken = await request(app).get('/api/auth/me');
      expect(noToken.status).toBe(401);

      const badToken = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(badToken.status).toBe(401);
    });

    it('returns 401 if user was deleted after token issuance', async () => {
      const reg = await request(app).post('/api/auth/register').send(sampleUser);
      await User.deleteMany({});

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${reg.body.accessToken}`);
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/auth/refresh & /logout', () => {
    it('refreshes access token using httpOnly refresh cookie', async () => {
      const agent = request.agent(app);
      await agent.post('/api/auth/register').send(sampleUser);

      const res = await agent.post('/api/auth/refresh');
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user.email).toBe('alice@example.com');
    });

    it('returns 401 on refresh without cookie', async () => {
      const res = await request(app).post('/api/auth/refresh');
      expect(res.status).toBe(401);
    });

    it('clears refresh cookie on logout so subsequent refresh fails', async () => {
      const agent = request.agent(app);
      await agent.post('/api/auth/register').send(sampleUser);

      const logoutRes = await agent.post('/api/auth/logout');
      expect(logoutRes.status).toBe(200);

      const refreshRes = await agent.post('/api/auth/refresh');
      expect(refreshRes.status).toBe(401);
    });
  });
});
