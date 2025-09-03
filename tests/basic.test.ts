import request from 'supertest';
import app from '../src/server.js';

describe('Health', () => {
  it('starts server', async () => {
    const res = await request(app).get('/api/tasks');
    expect(res.status).toBe(200);
  });
});

