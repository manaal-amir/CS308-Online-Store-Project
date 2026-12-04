jest.unmock('../src/modules/auth/tokenRevocation');
jest.mock('../src/config/prisma', () => ({
  revokedToken: {
    findUnique: jest.fn(),
    upsert: jest.fn(),
    deleteMany: jest.fn(),
  },
  $transaction: jest.fn(),
}));

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const prisma = require('../src/config/prisma');
const { authenticate } = require('../src/middlewares/auth');
const authRoutes = require('../src/modules/auth/auth.routes');
const errorHandler = require('../src/middlewares/errorHandler');

const app = express();
app.use('/auth', authRoutes);
app.get('/private', authenticate, (req, res) => res.sendStatus(200));
app.use(errorHandler);

test('logout rejects the signed-out token and leaves another login active', async () => {
  process.env.JWT_SECRET = 'test-secret';
  const revoked = new Set();
  prisma.revokedToken.findUnique.mockImplementation(({ where }) => revoked.has(where.digest));
  prisma.revokedToken.upsert.mockImplementation(({ where }) => where.digest);
  prisma.$transaction.mockImplementation(async ([, digest]) => revoked.add(digest));

  const token = (jwtid) => 'Bearer ' + jwt.sign(
    { id: 7, role: 'CUSTOMER' },
    process.env.JWT_SECRET,
    { jwtid, expiresIn: '1h' }
  );
  const first = token('first-login');
  const second = token('second-login');

  await request(app).get('/private').set('Authorization', first).expect(200);
  await request(app).post('/auth/logout').set('Authorization', first).expect(200);
  await request(app).get('/private').set('Authorization', first).expect(401);
  await request(app).get('/private').set('Authorization', second).expect(200);
});
