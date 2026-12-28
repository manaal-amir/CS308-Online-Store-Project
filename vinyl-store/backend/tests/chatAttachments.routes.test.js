//Tests that GET /uploads/:conversationId/:fileName only serves files to people
//who own the conversation (SCRUM-280)
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/config/prisma', () => ({
  chatConversation: { findUnique: jest.fn() },
}));

const prisma = require('../src/config/prisma');
const app = require('../src/app');

process.env.JWT_SECRET = 'test-secret';
const SECRET = process.env.JWT_SECRET;

function tokenFor(role, id) {
  return jwt.sign({ id, role }, SECRET, { expiresIn: '1h' });
}

// the file lives in uploads/<conversationId>/<file>, so the URL must carry the same numeric id
const CONV_ID = 1;
const uploadsDir = path.join(__dirname, '../uploads', String(CONV_ID));
const testFile = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.pdf';
const testPath = path.join(uploadsDir, testFile);

beforeAll(() => {
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(testPath, '%PDF-1.4 test');
});
afterAll(() => {
  fs.rmSync(uploadsDir, { recursive: true, force: true });
});

const guestToken = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed';

function conv(overrides = {}) {
  return { id: CONV_ID, customerId: 7, agentId: null, guestToken: null, ...overrides };
}

beforeEach(() => jest.resetAllMocks());

describe('GET /uploads/:conversationId/:fileName', () => {
  it('serves the file to the customer who owns the conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(conv({ customerId: 7 }));
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${testFile}`)
      .set('Authorization', `Bearer ${tokenFor('CUSTOMER', 7)}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe('attachment'); // pdf
  });

  it('refuses another customer with 404', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(conv({ customerId: 7 }));
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${testFile}`)
      .set('Authorization', `Bearer ${tokenFor('CUSTOMER', 99)}`);
    expect(res.status).toBe(404);
  });

  it('serves the file to the agent who claimed the conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(conv({ customerId: 7, agentId: 3 }));
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${testFile}`)
      .set('Authorization', `Bearer ${tokenFor('SUPPORT_AGENT', 3)}`);
    expect(res.status).toBe(200);
  });

  it('refuses a different agent (not the one who claimed it)', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(conv({ customerId: 7, agentId: 3 }));
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${testFile}`)
      .set('Authorization', `Bearer ${tokenFor('SUPPORT_AGENT', 5)}`);
    expect(res.status).toBe(404);
  });

  it('refuses an agent on an unclaimed conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(conv({ customerId: 7, agentId: null }));
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${testFile}`)
      .set('Authorization', `Bearer ${tokenFor('SUPPORT_AGENT', 3)}`);
    expect(res.status).toBe(404);
  });

  it('serves the file to a guest with the matching x-guest-token', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conv({ customerId: null, guestToken })
    );
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${testFile}`)
      .set('x-guest-token', guestToken);
    expect(res.status).toBe(200);
  });

  it('refuses a guest with the wrong token', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conv({ customerId: null, guestToken })
    );
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${testFile}`)
      .set('x-guest-token', 'wrong-token');
    expect(res.status).toBe(404);
  });

  it('returns 404 for a missing conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(null);
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${testFile}`)
      .set('Authorization', `Bearer ${tokenFor('CUSTOMER', 7)}`);
    expect(res.status).toBe(404);
  });

  it('returns 404 for a missing file', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(conv({ customerId: 7 }));
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.pdf`)
      .set('Authorization', `Bearer ${tokenFor('CUSTOMER', 7)}`);
    expect(res.status).toBe(404);
  });

  it('rejects a path traversal attempt with 400', async () => {
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/..%2F..%2F.env`)
      .set('Authorization', `Bearer ${tokenFor('CUSTOMER', 7)}`);
    expect(res.status).toBe(400);
  });

  it('rejects an unauthenticated guest with no x-guest-token', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(conv({ customerId: 7 }));
    const res = await request(app).get(`/uploads/${CONV_ID}/${testFile}`);
    expect(res.status).toBe(404);
  });

  it('sandboxes non-pdf attachments', async () => {
    const pngFile = 'cccccccc-cccc-cccc-cccc-cccccccccccc.png';
    fs.writeFileSync(path.join(uploadsDir, pngFile), 'PNG');
    prisma.chatConversation.findUnique.mockResolvedValue(conv({ customerId: 7 }));
    const res = await request(app)
      .get(`/uploads/${CONV_ID}/${pngFile}`)
      .set('Authorization', `Bearer ${tokenFor('CUSTOMER', 7)}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toContain('sandbox');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});