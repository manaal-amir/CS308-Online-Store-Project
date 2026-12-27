//checks the security headers on api answers and on chat attachments in /uploads
const fs = require('fs');
const path = require('path');
const request = require('supertest');

//no database is needed, these tests only look at headers
jest.mock('../src/config/prisma', () => ({}));

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');

const uploadDir = path.join(__dirname, '../uploads/header-test');
const filePath = path.join(uploadDir, 'note.html');

beforeAll(() => {
  //an html file is the worst case, the headers must stop it from running as a page
  fs.mkdirSync(uploadDir, { recursive: true });
  fs.writeFileSync(filePath, '<script>alert(1)</script>');
  fs.writeFileSync(path.join(uploadDir, 'receipt.pdf'), '%PDF-1.4');
});

afterAll(() => {
  fs.rmSync(uploadDir, { recursive: true, force: true });
});

describe('security headers', () => {
  //test 1: api answers carry the basic headers and do not name express
  it('sets the basic headers on api answers', async () => {
    const res = await request(app).get('/');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  //test 2: uploaded files are sandboxed, so a script inside one can not run
  it('sandboxes files served from /uploads', async () => {
    const res = await request(app).get('/uploads/header-test/note.html');
    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toContain('sandbox');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  //test 3: pdfs are sent as downloads so they never open as a page from the api
  it('sends pdfs as downloads', async () => {
    const res = await request(app).get('/uploads/header-test/receipt.pdf');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe('attachment');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  //test 4: no folder listing and no path tricks out of /uploads
  it('does not list folders or leave the uploads folder', async () => {
    const list = await request(app).get('/uploads/header-test/');
    expect(list.status).toBe(404);
    const escape = await request(app).get('/uploads/..%2F.env.example');
    expect(escape.status).toBe(404);
  });
});
