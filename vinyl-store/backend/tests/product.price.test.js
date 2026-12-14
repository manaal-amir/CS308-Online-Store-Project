//checks setting a record's price: who can, which values are accepted and what gets changed
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/config/prisma', () => ({ $transaction: jest.fn() }));

const app = require('../src/app');
const prisma = require('../src/config/prisma');

process.env.JWT_SECRET = 'test-secret';

//only the product table is faked, so touching orders would make a test fail
const tx = { product: { findUnique: jest.fn(), update: jest.fn() } };

function patch(body, role = 'SALES_MANAGER', id = 5) {
  const token = jwt.sign({ id: 1, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return request(app)
    .patch(`/api/products/${id}/price`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((work) => work(tx));
  tx.product.findUnique.mockResolvedValue({ originalPrice: null });
});

//test 1: the new price is saved
it('lets a sales manager set the price', async () => {
  const res = await patch({ price: 149.99 });
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ id: 5, price: 149.99, discountRemoved: false });
  expect(tx.product.update).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: 5 },
      data: { price: 149.99, originalPrice: null, discounts: { set: [] } },
    })
  );
});

//test 2: a running discount ends, so customers pay exactly the price that was set
it('says when a discount was removed', async () => {
  tx.product.findUnique.mockResolvedValue({ originalPrice: '200.00' });
  const res = await patch({ price: 150 });
  expect(res.body.discountRemoved).toBe(true);
});

//test 3: guests and other roles cannot set prices
it('returns 401 without a token', async () => {
  const res = await request(app).patch('/api/products/5/price').send({ price: 10 });
  expect(res.status).toBe(401);
});

it.each(['CUSTOMER', 'PRODUCT_MANAGER', 'SUPPORT_AGENT'])('returns 403 for %s', async (role) => {
  const res = await patch({ price: 10 }, role);
  expect(res.status).toBe(403);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

//test 4: the price must be a positive number
it.each([
  ['a missing price', {}],
  ['zero', { price: 0 }],
  ['a negative price', { price: -5 }],
  ['text', { price: 'free' }],
  ['3 decimals', { price: 9.999 }],
  ['a price too big for the database', { price: 100000000 }],
])('returns 400 for %s', async (_label, body) => {
  const res = await patch(body);
  expect(res.status).toBe(400);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

//test 5: unknown and removed records are not found
it('returns 404 for a record that is missing or removed', async () => {
  tx.product.findUnique.mockResolvedValue(null);
  const res = await patch({ price: 10 });
  expect(res.status).toBe(404);
  expect(tx.product.update).not.toHaveBeenCalled();
});
