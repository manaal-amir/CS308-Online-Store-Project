//checks who can set a discount and which input is accepted
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/config/prisma', () => ({}));
jest.mock('../src/modules/discounts/discount.service', () => ({
  applyDiscount: jest.fn(),
}));

const app = require('../src/app');
const discountService = require('../src/modules/discounts/discount.service');

process.env.JWT_SECRET = 'test-secret';

function post(body, role = 'SALES_MANAGER') {
  const token = jwt.sign({ id: 1, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return request(app).post('/api/discounts').set('Authorization', `Bearer ${token}`).send(body);
}

beforeEach(() => jest.resetAllMocks());

//test 1: guests cannot set discounts
it('returns 401 without a token', async () => {
  const res = await request(app)
    .post('/api/discounts')
    .send({ rate: 10, productIds: [1] });
  expect(res.status).toBe(401);
});

//test 2: no other role can either
it.each(['CUSTOMER', 'PRODUCT_MANAGER', 'SUPPORT_AGENT'])('returns 403 for %s', async (role) => {
  const res = await post({ rate: 10, productIds: [1] }, role);
  expect(res.status).toBe(403);
  expect(discountService.applyDiscount).not.toHaveBeenCalled();
});

//test 3: a valid request reaches the service, repeated ids count once
it('applies the discount for a sales manager', async () => {
  discountService.applyDiscount.mockResolvedValue({ discountId: 9 });
  const res = await post({ rate: 15, productIds: [3, 4, 3] });
  expect(res.status).toBe(201);
  expect(res.body).toEqual({ discountId: 9 });
  expect(discountService.applyDiscount).toHaveBeenCalledWith(15, [3, 4]);
});

//test 4: bad input is rejected before anything changes
it.each([
  ['a missing rate', { productIds: [1] }],
  ['a rate of 0', { rate: 0, productIds: [1] }],
  ['a rate of 100', { rate: 100, productIds: [1] }],
  ['a rate with 3 decimals', { rate: 10.555, productIds: [1] }],
  ['no list of records', { rate: 10 }],
  ['an empty list', { rate: 10, productIds: [] }],
  ['an id that is not a number', { rate: 10, productIds: ['1'] }],
])('returns 400 for %s', async (_label, body) => {
  const res = await post(body);
  expect(res.status).toBe(400);
  expect(discountService.applyDiscount).not.toHaveBeenCalled();
});
