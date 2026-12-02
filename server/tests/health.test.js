import request from 'supertest';
import app from '../src/app.js';

describe('Health & Error Endpoints', () => {
  it('GET /api/health returns 200 with status ok', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptime).toBe('number');
    expect(typeof res.body.timestamp).toBe('string');
    expect(typeof res.body.db).toBe('string');
  });

  it('GET /api/unknown returns 404 in standard error format', async () => {
    const res = await request(app).get('/api/unknown');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route GET /api/unknown not found',
      },
    });
  });
});
