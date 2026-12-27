//these tests send real http requests with a fake service behind them
//they check the input sanitizing added in SCRUM-89 on a few real routes

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');

//replace the services with fake functions, so no database is needed
jest.mock('../src/modules/auth/auth.service', () => ({ register: jest.fn(), login: jest.fn() }));
jest.mock('../src/modules/products/product.service', () => ({ getProducts: jest.fn() }));
jest.mock('../src/modules/invoices/invoice.service', () => ({
  listInvoices: jest.fn(),
  getInvoiceForRead: jest.fn(),
}));
const authService = require('../src/modules/auth/auth.service');
const productService = require('../src/modules/products/product.service');
const invoiceService = require('../src/modules/invoices/invoice.service');
const errorHandler = require('../src/middlewares/errorHandler');

//the auth middleware checks tokens with this secret
process.env.JWT_SECRET = 'test-secret';

//a small app with the same paths as app.js and the same json size limit
const app = express();
app.use(express.json({ limit: '100kb' }));
app.use('/api/auth', require('../src/modules/auth/auth.routes'));
app.use('/api/products', require('../src/modules/products/product.routes'));
app.use('/api/invoices', require('../src/modules/invoices/invoice.routes'));
app.use(errorHandler);

const manager = `Bearer ${jwt.sign({ id: 2, role: 'SALES_MANAGER' }, 'test-secret', { expiresIn: '1h' })}`;

//a valid registration, each test changes one field
const validUser = {
  name: 'Ayesha',
  lastname: 'Musharaf',
  email: 'ayesha@example.com',
  password: 'Vinyl1234!',
  taxId: '12345678901',
  homeAddress: 'Orta Mahalle, Tuzla, Istanbul',
};

beforeEach(() => {
  jest.resetAllMocks();
});

describe('register', () => {
  //test 1: a null byte in a name would be a 500 from postgres, now it is a 400
  it('refuses a name with a null byte', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...validUser, name: 'Ayesha\u0000' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('name contains characters that are not allowed');
    expect(authService.register).not.toHaveBeenCalled();
  });

  //test 2: a name can't hide a second line, but the address can have several lines
  it('allows line breaks in the address but not in the name', async () => {
    authService.register.mockResolvedValue({ id: 1 });

    const bad = await request(app)
      .post('/api/auth/register')
      .send({ ...validUser, lastname: 'Musharaf\nAdmin' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('lastname must be on one line');

    const good = await request(app)
      .post('/api/auth/register')
      .send({ ...validUser, homeAddress: 'Orta Mahalle\nTuzla, Istanbul' });
    expect(good.status).toBe(201);
    expect(authService.register).toHaveBeenCalledWith(
      expect.objectContaining({ homeAddress: 'Orta Mahalle\nTuzla, Istanbul' })
    );
  });

  //test 3: a body over 100kb is refused before any route code runs
  it('refuses a very large body', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...validUser, homeAddress: 'a'.repeat(110 * 1024) });

    expect(res.status).toBe(413);
    expect(authService.register).not.toHaveBeenCalled();
  });
});

describe('product search', () => {
  //test 4: the search text has a length limit now
  it('refuses a search that is too long', async () => {
    const res = await request(app).get(`/api/products?search=${'a'.repeat(201)}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('search must be at most 200 characters');
    expect(productService.getProducts).not.toHaveBeenCalled();
  });

  //test 5: ?search=a&search=b arrives as a list, which is refused instead of reaching the database
  it('refuses a search sent twice', async () => {
    const res = await request(app).get('/api/products?search=a&search=b');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('search must be a string');
  });
});

describe('invoice list', () => {
  //test 6: the date range filters were not checked before
  it('refuses a date range sent as a list', async () => {
    const res = await request(app)
      .get('/api/invoices?from=2026-12-01&from=2026-12-02')
      .set('Authorization', manager);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('from must be a string');
    expect(invoiceService.listInvoices).not.toHaveBeenCalled();
  });

  //test 7: a normal range still works
  it('passes a normal date range to the service', async () => {
    invoiceService.listInvoices.mockResolvedValue([]);

    const res = await request(app)
      .get('/api/invoices?from=2026-12-01&to=2026-12-31')
      .set('Authorization', manager);

    expect(res.status).toBe(200);
    expect(invoiceService.listInvoices).toHaveBeenCalledWith({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });
});
