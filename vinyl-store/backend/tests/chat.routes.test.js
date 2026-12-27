//these tests send real http requests to the chat routes, but with a fake service
//they check that ids and guest tokens are validated before anything reaches the database

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');

//replace the chat service with fake functions, so no database is needed
jest.mock('../src/modules/chat/chat.service', () => ({
  startConversation: jest.fn(),
  getQueue: jest.fn(),
  getActiveByAgent: jest.fn(),
  claimConversation: jest.fn(),
  closeConversation: jest.fn(),
  saveAttachment: jest.fn(),
}));
//the controller also uses prisma directly for uploads, so it is replaced too
jest.mock('../src/config/prisma', () => ({
  chatConversation: { findUnique: jest.fn() },
  chatMessage: { create: jest.fn() },
}));
const chatService = require('../src/modules/chat/chat.service');
const chatRoutes = require('../src/modules/chat/chat.routes');
const errorHandler = require('../src/middlewares/errorHandler');

//the auth middleware checks tokens with this secret
process.env.JWT_SECRET = 'test-secret';

//a small app mounted on the same path as app.js, with the error handler
const app = express();
app.use(express.json());
app.use('/api/chat', chatRoutes);
app.use(errorHandler);

//makes a token like the login route does
function tokenFor(role) {
  return jwt.sign({ id: 3, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}
const agent = `Bearer ${tokenFor('SUPPORT_AGENT')}`;
const customer = `Bearer ${tokenFor('CUSTOMER')}`;

const GUEST_TOKEN = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed';

beforeEach(() => {
  jest.resetAllMocks();
});

describe('POST /api/chat', () => {
  //test 1: a guest with a real token starts a chat
  it('starts a chat for a guest with a valid token', async () => {
    chatService.startConversation.mockResolvedValue({ id: 1, guestToken: GUEST_TOKEN });

    const res = await request(app).post('/api/chat').send({ guestToken: GUEST_TOKEN });

    expect(res.status).toBe(201);
    expect(chatService.startConversation).toHaveBeenCalledWith(undefined, GUEST_TOKEN);
  });

  //test 2: an object as the token would be a prisma filter that finds another guest's chat
  it('refuses a guest token that is not text', async () => {
    for (const guestToken of [{ not: 'x' }, { contains: '' }, ['a'], 5]) {
      const res = await request(app).post('/api/chat').send({ guestToken });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('guestToken must be a string');
    }
    expect(chatService.startConversation).not.toHaveBeenCalled();
  });

  //test 3: only tokens made like the frontend's crypto.randomUUID() are accepted
  it('refuses a guest token in the wrong format', async () => {
    const res = await request(app).post('/api/chat').send({ guestToken: 'abc' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('guestToken must be a valid guest token');
    expect(chatService.startConversation).not.toHaveBeenCalled();
  });

  //test 4: a logged in customer sends no token at all
  it('lets a customer start a chat without a guest token', async () => {
    chatService.startConversation.mockResolvedValue({ id: 2, customerId: 3 });

    const res = await request(app).post('/api/chat').set('Authorization', customer).send({});

    expect(res.status).toBe(201);
    expect(chatService.startConversation).toHaveBeenCalledWith(
      expect.objectContaining({ id: 3, role: 'CUSTOMER' }),
      undefined
    );
  });
});

describe('PATCH /api/chat/:id', () => {
  //test 5: a bad id is a 400, not a 500 from the database
  it('refuses a claim with a bad id', async () => {
    for (const id of ['abc', '0', '1.5', '99999999999']) {
      const res = await request(app).patch(`/api/chat/${id}/claim`).set('Authorization', agent);
      expect(res.status).toBe(400);
    }
    expect(chatService.claimConversation).not.toHaveBeenCalled();
  });

  //test 6: a valid id reaches the service as a number
  it('claims a chat with a valid id', async () => {
    chatService.claimConversation.mockResolvedValue({ id: 8, status: 'ACTIVE' });

    const res = await request(app).patch('/api/chat/8/claim').set('Authorization', agent);

    expect(res.status).toBe(200);
    expect(chatService.claimConversation.mock.calls[0][0]).toBe(8);
  });

  //test 7: closing checks the id the same way
  it('refuses a close with a bad id', async () => {
    const res = await request(app).patch('/api/chat/abc/close').set('Authorization', customer);

    expect(res.status).toBe(400);
    expect(chatService.closeConversation).not.toHaveBeenCalled();
  });
});

describe('POST /api/chat/:conversationId/attachments', () => {
  //test 8: the conversation id is checked before the upload is read
  it('refuses a bad conversation id', async () => {
    const res = await request(app)
      .post('/api/chat/abc/attachments')
      .set('Authorization', customer)
      .attach('file', Buffer.from('%PDF-1.4 test'), 'a.pdf');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('conversationId must be an integer');
    expect(chatService.saveAttachment).not.toHaveBeenCalled();
  });

  //test 9: a guest token sent with the upload must have the right format too
  it('refuses a malformed guest token on an upload', async () => {
    const res = await request(app)
      .post('/api/chat/4/attachments')
      .field('guestToken', 'not-a-token')
      .attach('file', Buffer.from('%PDF-1.4 test'), 'a.pdf');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('guestToken must be a valid guest token');
    expect(chatService.saveAttachment).not.toHaveBeenCalled();
  });
});
