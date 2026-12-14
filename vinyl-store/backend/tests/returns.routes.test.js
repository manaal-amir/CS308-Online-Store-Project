//these tests send real http requests to the return routes, but with a fake service
//they check that only customers ask for returns, only sales managers review them,
//and that ids, quantity, reason and status are checked

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');

//replace the return service with fake functions, so no database is needed
jest.mock('../src/modules/returns/returns.service', () => ({
  createReturnRequest: jest.fn(),
  listMyReturns: jest.fn(),
  getReturnOptions: jest.fn(),
  listReturnRequests: jest.fn(),
  reviewReturnRequest: jest.fn(),
}));
const returnService = require('../src/modules/returns/returns.service');
const returnRoutes = require('../src/modules/returns/returns.routes');
const errorHandler = require('../src/middlewares/errorHandler');

//the auth middleware checks tokens with this secret
process.env.JWT_SECRET = 'test-secret';

//a small app mounted on the same path as app.js, with the error handler
const app = express();
app.use(express.json());
app.use('/api/returns', returnRoutes);
app.use(errorHandler);

//makes a token like the login route does
function tokenFor(role, id = 7) {
  return jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}
const customer = `Bearer ${tokenFor('CUSTOMER')}`;
const salesManager = `Bearer ${tokenFor('SALES_MANAGER', 3)}`;

beforeEach(() => {
  jest.resetAllMocks();
});

describe('POST /api/returns', () => {
  //test 1: guests cannot ask for a return
  it('rejects a request without a token', async () => {
    const res = await request(app).post('/api/returns').send({ orderItemId: 11, quantity: 1 });
    expect(res.status).toBe(401);
    expect(returnService.createReturnRequest).not.toHaveBeenCalled();
  });

  //test 2: staff cannot ask for a return
  it.each(['SALES_MANAGER', 'PRODUCT_MANAGER', 'SUPPORT_AGENT'])('rejects %s', async (role) => {
    const res = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${tokenFor(role)}`)
      .send({ orderItemId: 11, quantity: 1 });
    expect(res.status).toBe(403);
    expect(returnService.createReturnRequest).not.toHaveBeenCalled();
  });

  //test 3: the order item and quantity are required and must be positive whole numbers
  it.each([
    [{ quantity: 1 }, 'orderItemId is required'],
    [{ orderItemId: 11 }, 'quantity is required'],
    [{ orderItemId: 11, quantity: 0 }, 'quantity must be at least 1'],
    [{ orderItemId: 11, quantity: 1.5 }, 'quantity must be an integer'],
    [{ orderItemId: 'abc', quantity: 1 }, 'orderItemId must be an integer'],
    [{ orderItemId: 2147483648, quantity: 1 }, 'orderItemId must be at most 2147483647'],
  ])('rejects %j', async (body, message) => {
    const res = await request(app).post('/api/returns').set('Authorization', customer).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain(message);
    expect(returnService.createReturnRequest).not.toHaveBeenCalled();
  });

  //test 4: the reason is optional but limited to 500 characters
  it('rejects a reason longer than 500 characters', async () => {
    const res = await request(app)
      .post('/api/returns')
      .set('Authorization', customer)
      .send({ orderItemId: 11, quantity: 1, reason: 'x'.repeat(501) });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('reason must be at most 500 characters');
  });

  //test 5: a valid request reaches the service with the logged in customer and clean values
  it('creates the request for the logged in customer', async () => {
    const created = { id: 1, status: 'PENDING', quantity: 2 };
    returnService.createReturnRequest.mockResolvedValue(created);

    const res = await request(app)
      .post('/api/returns')
      .set('Authorization', customer)
      .send({ orderItemId: '11', quantity: 2, reason: '  Warped  ' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual(created);
    expect(returnService.createReturnRequest).toHaveBeenCalledWith(7, {
      orderItemId: 11,
      quantity: 2,
      reason: 'Warped',
    });
  });

  //test 6: errors from the service, like an order that is not delivered, keep their status
  it('passes on errors from the service', async () => {
    const err = new Error('Only delivered orders can be returned, this order is PROCESSING');
    err.status = 409;
    returnService.createReturnRequest.mockRejectedValue(err);

    const res = await request(app)
      .post('/api/returns')
      .set('Authorization', customer)
      .send({ orderItemId: 11, quantity: 1 });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe(err.message);
  });
});

describe('GET /api/returns/mine', () => {
  //test 7: guests and staff cannot see return requests here
  it('rejects guests and staff', async () => {
    expect((await request(app).get('/api/returns/mine')).status).toBe(401);
    const res = await request(app)
      .get('/api/returns/mine')
      .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`);
    expect(res.status).toBe(403);
    expect(returnService.listMyReturns).not.toHaveBeenCalled();
  });

  //test 8: a customer gets their own requests
  it("returns the logged in customer's requests", async () => {
    const mine = [{ id: 1, status: 'PENDING' }];
    returnService.listMyReturns.mockResolvedValue(mine);

    const res = await request(app).get('/api/returns/mine').set('Authorization', customer);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(mine);
    expect(returnService.listMyReturns).toHaveBeenCalledWith(7);
  });
});

describe('GET /api/returns', () => {
  //test 9: only sales managers see all return requests
  it.each(['CUSTOMER', 'PRODUCT_MANAGER', 'SUPPORT_AGENT'])('rejects %s', async (role) => {
    const res = await request(app)
      .get('/api/returns')
      .set('Authorization', `Bearer ${tokenFor(role)}`);
    expect(res.status).toBe(403);
    expect(returnService.listReturnRequests).not.toHaveBeenCalled();
  });

  //test 10: without a status the pending requests are listed
  it('lists pending requests by default', async () => {
    returnService.listReturnRequests.mockResolvedValue([{ id: 1, status: 'PENDING' }]);

    const res = await request(app).get('/api/returns').set('Authorization', salesManager);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: 1, status: 'PENDING' }]);
    expect(returnService.listReturnRequests).toHaveBeenCalledWith('PENDING');
  });

  //test 11: the status filter must be one of the request statuses
  it('passes a valid status and rejects an unknown one', async () => {
    returnService.listReturnRequests.mockResolvedValue([]);
    await request(app).get('/api/returns?status=APPROVED').set('Authorization', salesManager);
    expect(returnService.listReturnRequests).toHaveBeenCalledWith('APPROVED');

    const res = await request(app)
      .get('/api/returns?status=DONE')
      .set('Authorization', salesManager);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('status must be one of: PENDING, APPROVED, REJECTED');
  });
});

describe('PATCH /api/returns/:id', () => {
  //test 12: customers and other staff cannot review requests
  it.each(['CUSTOMER', 'PRODUCT_MANAGER', 'SUPPORT_AGENT'])('rejects %s', async (role) => {
    const res = await request(app)
      .patch('/api/returns/1')
      .set('Authorization', `Bearer ${tokenFor(role)}`)
      .send({ status: 'APPROVED' });
    expect(res.status).toBe(403);
    expect(returnService.reviewReturnRequest).not.toHaveBeenCalled();
  });

  //test 13: the id must be a number and the status only APPROVED or REJECTED
  it.each([
    ['/api/returns/abc', { status: 'APPROVED' }, 'id must be an integer'],
    ['/api/returns/1', { status: 'PENDING' }, 'status must be one of: APPROVED, REJECTED'],
    ['/api/returns/1', {}, 'status is required'],
  ])('rejects %s with %j', async (url, body, message) => {
    const res = await request(app).patch(url).set('Authorization', salesManager).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain(message);
    expect(returnService.reviewReturnRequest).not.toHaveBeenCalled();
  });

  //test 14: a valid decision reaches the service with the manager's id
  it('reviews the request as the logged in sales manager', async () => {
    returnService.reviewReturnRequest.mockResolvedValue({ id: 1, status: 'APPROVED' });

    const res = await request(app)
      .patch('/api/returns/1')
      .set('Authorization', salesManager)
      .send({ status: 'APPROVED' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 1, status: 'APPROVED' });
    expect(returnService.reviewReturnRequest).toHaveBeenCalledWith(3, 1, 'APPROVED');
  });

  //test 15: an already reviewed request keeps its 409 from the service
  it('passes on a 409 for an already reviewed request', async () => {
    const err = new Error('This return request was already reviewed, it is REJECTED');
    err.status = 409;
    returnService.reviewReturnRequest.mockRejectedValue(err);

    const res = await request(app)
      .patch('/api/returns/1')
      .set('Authorization', salesManager)
      .send({ status: 'APPROVED' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe(err.message);
  });
});

describe('GET /api/returns/options/:orderId', () => {
  //test 16: guests and staff cannot see a customer's return options
  it('rejects guests and staff', async () => {
    expect((await request(app).get('/api/returns/options/42')).status).toBe(401);
    const res = await request(app)
      .get('/api/returns/options/42')
      .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`);
    expect(res.status).toBe(403);
    expect(returnService.getReturnOptions).not.toHaveBeenCalled();
  });

  //test 17: the order id must be a positive whole number
  it('rejects an invalid order id', async () => {
    const res = await request(app).get('/api/returns/options/abc').set('Authorization', customer);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('orderId must be an integer');
  });

  //test 18: a customer gets the options of their order
  it('returns the options for the logged in customer', async () => {
    const options = { orderId: 42, canReturn: true, items: [] };
    returnService.getReturnOptions.mockResolvedValue(options);

    const res = await request(app).get('/api/returns/options/42').set('Authorization', customer);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(options);
    expect(returnService.getReturnOptions).toHaveBeenCalledWith(7, 42);
  });
});
