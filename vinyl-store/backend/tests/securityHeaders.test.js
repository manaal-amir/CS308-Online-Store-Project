//checks the security headers on api answers
const request = require('supertest');

jest.mock('../src/config/prisma', () => ({}));

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');

describe('security headers', () => {
  it('sets the basic headers on api answers', async () => {
    const res = await request(app).get('/');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });
});
