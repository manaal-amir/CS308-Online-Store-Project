//role separation: staff routes reject wrong roles, protected routes reject guests
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');

process.env.JWT_SECRET = 'test-secret';

function tokenFor(role, id = 1) {
  return jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

const CHECKOUT_BODY = {
  cardNumber: '4242424242424242',
  cardHolder: 'X',
  expiryMonth: 12,
  expiryYear: 2030,
  cvv: '123',
};

describe('role separation', () => {
  // -------------------------------------------------------------------------
  // Existing Sprint 2/3 checks
  // -------------------------------------------------------------------------

  it('unauthenticated request to checkout returns 401', async () => {
    const res = await request(app).post('/api/orders').send(CHECKOUT_BODY);
    expect(res.status).toBe(401);
  });

  it('customer cannot access product manager status route', async () => {
    const res = await request(app)
      .patch('/api/orders/1/status')
      .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`)
      .send({ status: 'IN_TRANSIT' });
    expect(res.status).toBe(403);
  });

  it('sales manager cannot access product manager status route', async () => {
    const res = await request(app)
      .patch('/api/orders/1/status')
      .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`)
      .send({ status: 'IN_TRANSIT' });
    expect(res.status).toBe(403);
  });

  it('support agent cannot access product manager status route', async () => {
    const res = await request(app)
      .patch('/api/orders/1/status')
      .set('Authorization', `Bearer ${tokenFor('SUPPORT_AGENT')}`)
      .send({ status: 'IN_TRANSIT' });
    expect(res.status).toBe(403);
  });

  it('unauthenticated request to invoices returns 401', async () => {
    const res = await request(app).get('/api/invoices/1');
    expect(res.status).toBe(401);
  });

  it('unauthenticated request to cart returns 401', async () => {
    const res = await request(app).get('/api/cart');
    expect(res.status).toBe(401);
  });

  it('unauthenticated request to logout returns 401', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(401);
  });

  it('product manager cannot call customer checkout', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`)
      .send(CHECKOUT_BODY);
    expect(res.status).toBe(403);
  });

  it('sales manager cannot call customer checkout', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`)
      .send(CHECKOUT_BODY);
    expect(res.status).toBe(403);
  });

  it('product manager cannot call customer cancel', async () => {
    const res = await request(app)
      .post('/api/orders/1/cancel')
      .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`);
    expect(res.status).toBe(403);
  });

  it('product manager cannot call customer cart', async () => {
    const res = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`);
    expect(res.status).toBe(403);
  });

  it('GET /api/invoices rejects a customer with 403', async () => {
    const res = await request(app)
      .get('/api/invoices')
      .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
    expect(res.status).toBe(403);
  });

  it('GET /api/wishlist rejects a product manager with 403', async () => {
    const res = await request(app)
      .get('/api/wishlist')
      .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`);
    expect(res.status).toBe(403);
  });

  it('POST /api/wishlist/:productId rejects a guest with 401', async () => {
    const res = await request(app).post('/api/wishlist/7');
    expect(res.status).toBe(401);
  });

  it('GET /api/users/me rejects a guest with 401', async () => {
    const res = await request(app).get('/api/users/me');
    expect(res.status).toBe(401);
  });

  // -------------------------------------------------------------------------
  // Sprint 4: returns (SCRUM-240/242)
  // -------------------------------------------------------------------------

  describe('returns', () => {
    it('unauthenticated request to /api/returns returns 401', async () => {
      const res = await request(app).get('/api/returns');
      expect(res.status).toBe(401);
    });

    it('customer cannot list all return requests', async () => {
      const res = await request(app)
        .get('/api/returns')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
      expect(res.status).toBe(403);
    });

    it('product manager cannot list all return requests', async () => {
      const res = await request(app)
        .get('/api/returns')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`);
      expect(res.status).toBe(403);
    });

    it('support agent cannot list all return requests', async () => {
      const res = await request(app)
        .get('/api/returns')
        .set('Authorization', `Bearer ${tokenFor('SUPPORT_AGENT')}`);
      expect(res.status).toBe(403);
    });

    it('sales manager cannot create a return request', async () => {
      const res = await request(app)
        .post('/api/returns')
        .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`)
        .send({ orderItemId: 11, quantity: 1 });
      expect(res.status).toBe(403);
    });

    it('product manager cannot create a return request', async () => {
      const res = await request(app)
        .post('/api/returns')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`)
        .send({ orderItemId: 11, quantity: 1 });
      expect(res.status).toBe(403);
    });

    it('customer cannot review a return request', async () => {
      const res = await request(app)
        .patch('/api/returns/1')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`)
        .send({ status: 'APPROVED' });
      expect(res.status).toBe(403);
    });

    it('product manager cannot review a return request', async () => {
      const res = await request(app)
        .patch('/api/returns/1')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`)
        .send({ status: 'APPROVED' });
      expect(res.status).toBe(403);
    });

    it('customer cannot see return options of an order through another role', async () => {
      // /options/:orderId is customer-only; a support agent should get 403
      const res = await request(app)
        .get('/api/returns/options/1')
        .set('Authorization', `Bearer ${tokenFor('SUPPORT_AGENT')}`);
      expect(res.status).toBe(403);
    });
  });

  // -------------------------------------------------------------------------
  // Sprint 4: chat (SCRUM-225/229)
  // -------------------------------------------------------------------------

  describe('chat', () => {
    it('unauthenticated request to /api/chat/queue returns 401', async () => {
      const res = await request(app).get('/api/chat/queue');
      expect(res.status).toBe(401);
    });

    it('customer cannot see the agent queue', async () => {
      const res = await request(app)
        .get('/api/chat/queue')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
      expect(res.status).toBe(403);
    });

    it('product manager cannot see the agent queue', async () => {
      const res = await request(app)
        .get('/api/chat/queue')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`);
      expect(res.status).toBe(403);
    });

    it('customer cannot see the agent active chats', async () => {
      const res = await request(app)
        .get('/api/chat/active')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
      expect(res.status).toBe(403);
    });

    it('sales manager cannot claim a chat', async () => {
      const res = await request(app)
        .patch('/api/chat/1/claim')
        .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`);
      expect(res.status).toBe(403);
    });

    it('customer cannot claim a chat', async () => {
      const res = await request(app)
        .patch('/api/chat/1/claim')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
      expect(res.status).toBe(403);
    });
  });

  // -------------------------------------------------------------------------
  // Sprint 4: sales manager routes (SCRUM-233/235/237)
  // -------------------------------------------------------------------------

  describe('sales manager', () => {
    it('unauthenticated request to PATCH /api/products/:id/price returns 401', async () => {
      const res = await request(app)
        .patch('/api/products/1/price')
        .send({ price: 100 });
      expect(res.status).toBe(401);
    });

    it('customer cannot set a product price', async () => {
      const res = await request(app)
        .patch('/api/products/1/price')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`)
        .send({ price: 100 });
      expect(res.status).toBe(403);
    });

    it('product manager cannot set a product price', async () => {
      const res = await request(app)
        .patch('/api/products/1/price')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`)
        .send({ price: 100 });
      expect(res.status).toBe(403);
    });

    it('support agent cannot set a product price', async () => {
      const res = await request(app)
        .patch('/api/products/1/price')
        .set('Authorization', `Bearer ${tokenFor('SUPPORT_AGENT')}`)
        .send({ price: 100 });
      expect(res.status).toBe(403);
    });

    it('customer cannot apply a discount', async () => {
      const res = await request(app)
        .post('/api/discounts')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`)
        .send({ rate: 10, productIds: [1] });
      expect(res.status).toBe(403);
    });

    it('product manager cannot apply a discount', async () => {
      const res = await request(app)
        .post('/api/discounts')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`)
        .send({ rate: 10, productIds: [1] });
      expect(res.status).toBe(403);
    });

    it('customer cannot view the revenue report', async () => {
      const res = await request(app)
        .get('/api/reports/revenue?from=2026-12-01&to=2026-12-07')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
      expect(res.status).toBe(403);
    });

    it('product manager cannot view the revenue report', async () => {
      const res = await request(app)
        .get('/api/reports/revenue?from=2026-12-01&to=2026-12-07')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`);
      expect(res.status).toBe(403);
    });

    it('unauthenticated request to revenue report returns 401', async () => {
      const res = await request(app).get(
        '/api/reports/revenue?from=2026-12-01&to=2026-12-07'
      );
      expect(res.status).toBe(401);
    });
  });

  // -------------------------------------------------------------------------
  // Sprint 4: product manager routes (SCRUM-233/235/237 stock, genres, etc.)
  // -------------------------------------------------------------------------

  describe('product manager', () => {
    it('customer cannot add a product', async () => {
      const res = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`)
        .send({});
      expect(res.status).toBe(403);
    });

    it('sales manager cannot add a product', async () => {
      const res = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`)
        .send({});
      expect(res.status).toBe(403);
    });

    it('customer cannot update stock', async () => {
      const res = await request(app)
        .patch('/api/products/1/stock')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`)
        .send({ quantity: 5 });
      expect(res.status).toBe(403);
    });

    it('sales manager cannot update stock', async () => {
      const res = await request(app)
        .patch('/api/products/1/stock')
        .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`)
        .send({ quantity: 5 });
      expect(res.status).toBe(403);
    });

    it('customer cannot remove a product', async () => {
      const res = await request(app)
        .delete('/api/products/1')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
      expect(res.status).toBe(403);
    });

    it('customer cannot add a genre', async () => {
      const res = await request(app)
        .post('/api/genres')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`)
        .send({ name: 'Blues' });
      expect(res.status).toBe(403);
    });

    it('sales manager cannot add a genre', async () => {
      const res = await request(app)
        .post('/api/genres')
        .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`)
        .send({ name: 'Blues' });
      expect(res.status).toBe(403);
    });

    it('customer cannot see the delivery list', async () => {
      const res = await request(app)
        .get('/api/deliveries')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
      expect(res.status).toBe(403);
    });

    it('sales manager cannot see the delivery list', async () => {
      const res = await request(app)
        .get('/api/deliveries')
        .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`);
      expect(res.status).toBe(403);
    });

    it('customer cannot list pending comments', async () => {
      const res = await request(app)
        .get('/api/comments/pending')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`);
      expect(res.status).toBe(403);
    });

    it('sales manager cannot list pending comments', async () => {
      const res = await request(app)
        .get('/api/comments/pending')
        .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`);
      expect(res.status).toBe(403);
    });

    it('customer cannot approve a comment', async () => {
      const res = await request(app)
        .patch('/api/comments/1')
        .set('Authorization', `Bearer ${tokenFor('CUSTOMER')}`)
        .send({ status: 'APPROVED' });
      expect(res.status).toBe(403);
    });
  });

  // -------------------------------------------------------------------------
  // Sprint 4: customer-only routes (review/rating)
  // -------------------------------------------------------------------------

  describe('customer-only review routes', () => {
    it('product manager cannot rate a product', async () => {
      const res = await request(app)
        .post('/api/products/1/ratings')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`)
        .send({ value: 5 });
      expect(res.status).toBe(403);
    });

    it('support agent cannot rate a product', async () => {
      const res = await request(app)
        .post('/api/products/1/ratings')
        .set('Authorization', `Bearer ${tokenFor('SUPPORT_AGENT')}`)
        .send({ value: 5 });
      expect(res.status).toBe(403);
    });

    it('product manager cannot comment on a product', async () => {
      const res = await request(app)
        .post('/api/products/1/comments')
        .set('Authorization', `Bearer ${tokenFor('PRODUCT_MANAGER')}`)
        .send({ content: 'test' });
      expect(res.status).toBe(403);
    });

    it('sales manager cannot comment on a product', async () => {
      const res = await request(app)
        .post('/api/products/1/comments')
        .set('Authorization', `Bearer ${tokenFor('SALES_MANAGER')}`)
        .send({ content: 'test' });
      expect(res.status).toBe(403);
    });
  });

  // -------------------------------------------------------------------------
  // Sprint 4: public routes stay public
  // -------------------------------------------------------------------------

  describe('public routes stay public', () => {
    it('guest can read products', async () => {
      const res = await request(app).get('/api/products');
      expect(res.status).toBe(200);
    });

    it('guest can read a product detail', async () => {
      const res = await request(app).get('/api/products/1');
      expect(res.status).toBe(200);
    });

    it('guest can read approved comments of a product', async () => {
      const res = await request(app).get('/api/products/1/comments');
      expect(res.status).toBe(200);
    });

    it('guest can start a chat conversation (optionalAuth)', async () => {
      //guest tokens are uuids, the same kind the server hands out
      const res = await request(app)
        .post('/api/chat')
        .send({ guestToken: require('crypto').randomUUID() });
      expect([200, 201]).toContain(res.status);
    });

    it('guest token that is not a uuid is rejected (SCRUM-89)', async () => {
      const res = await request(app)
        .post('/api/chat')
        .send({ guestToken: 'guest-test-123' });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'guestToken must be a valid guest token' });
    });
  });
});