//these tests ask for returns with the real database (docker must be running)
//they check what fake tests cannot: the order item lock, two requests at once,
//and that the delivered, 30-day and quantity rules work on real rows

//load DATABASE_URL from .env so this file knows whether a database is available
require('dotenv').config();

//skip these tests where there is no database
const describeIfDb = process.env.DATABASE_URL ? describe : describe.skip;

//database calls are slower than fake ones, so allow up to 20 seconds per test
jest.setTimeout(20000);

//approving a refund emails the customer, silence it here
jest.mock('../src/modules/returns/refund.email', () => ({
  sendRefundEmail: jest.fn().mockResolvedValue({ sent: false }),
}));

const DAY_MS = 24 * 60 * 60 * 1000;

//turns the results of several requests into short text, e.g. ["ok", "409 ..."]
//so a failing test shows the real error message instead of only a count
function summarize(results) {
  return results
    .map((r) => (r.status === 'fulfilled' ? 'ok' : `${r.reason.status} ${r.reason.message}`))
    .sort();
}

describeIfDb('return requests with the real database', () => {
  let prisma;
  let returnService;
  let product;
  const userIds = [];

  //makes a throwaway user, a customer unless another role is given
  async function makeCustomer(role = 'CUSTOMER') {
    const user = await prisma.user.create({
      data: {
        name: 'Return',
        lastname: 'Test',
        email: `return-test-${Date.now()}-${Math.random()}@x.com`,
        passwordHash: 'not-a-real-hash',
        role,
      },
    });
    userIds.push(user.id);
    return user.id;
  }

  //saves an order straight in the database, so its status and date can be chosen
  async function makeOrder(userId, { status = 'DELIVERED', daysAgo = 2, quantity = 2 } = {}) {
    const order = await prisma.order.create({
      data: {
        userId,
        status,
        totalPrice: (19.99 * quantity).toFixed(2),
        deliveryAddress: 'Test St 1',
        cardLast4: '4242',
        createdAt: new Date(Date.now() - daysAgo * DAY_MS),
        items: {
          create: { productId: product.id, quantity, unitPrice: '19.99', unitCost: '10.00' },
        },
      },
      include: { items: true },
    });
    return order.items[0].id;
  }

  beforeAll(async () => {
    //load prisma only when the tests really run, so a skipped run never touches the database
    prisma = require('../src/config/prisma');
    returnService = require('../src/modules/returns/returns.service');

    //a test product of our own, so other test files using seeded products are not affected
    const category = await prisma.category.findFirst();
    product = await prisma.product.create({
      data: {
        name: 'Return Test Record',
        model: 'Test',
        serialNumber: `RETURN-TEST-${Date.now()}`,
        quantity: 10,
        price: '19.99',
        warrantyStatus: 'None',
        distributor: 'Test',
        description: 'Only used by return tests',
        categoryId: category.id,
      },
    });
  });

  afterAll(async () => {
    try {
      //requests point at order items and users, so they go first, then orders (items go with them)
      await prisma.refundRequest.deleteMany({ where: { requesterId: { in: userIds } } });
      await prisma.order.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.product.delete({ where: { id: product.id } });
    } finally {
      await prisma.$disconnect();
    }
  });

  //test 1: a delivered item can be returned and the request shows in the customer's list
  it('saves a pending request and lists it for the customer', async () => {
    const userId = await makeCustomer();
    const orderItemId = await makeOrder(userId);

    const created = await returnService.createReturnRequest(userId, {
      orderItemId,
      quantity: 1,
      reason: 'Scratched',
    });

    expect(created).toMatchObject({
      orderItemId,
      productName: 'Return Test Record',
      quantity: 1,
      refundAmount: 19.99,
      reason: 'Scratched',
      status: 'PENDING',
    });
    const mine = await returnService.listMyReturns(userId);
    expect(mine.map((r) => r.id)).toEqual([created.id]);
  });

  //test 2: two requests for both copies at the same moment, only one is accepted
  it('accepts only one of two requests sent at once for the same copies', async () => {
    const userId = await makeCustomer();
    const orderItemId = await makeOrder(userId, { quantity: 2 });

    const results = await Promise.allSettled([
      returnService.createReturnRequest(userId, { orderItemId, quantity: 2 }),
      returnService.createReturnRequest(userId, { orderItemId, quantity: 2 }),
    ]);

    expect(summarize(results)).toEqual([
      '409 All copies of this record are already returned, rejected or waiting for review',
      'ok',
    ]);
    const saved = await prisma.refundRequest.count({ where: { orderItemId } });
    expect(saved).toBe(1);
  });

  //test 3: a rejection is final for those copies, but the other copies can still be returned
  it('keeps rejected copies used up but allows the rest', async () => {
    const userId = await makeCustomer();
    const orderItemId = await makeOrder(userId, { quantity: 2 });
    const first = await returnService.createReturnRequest(userId, { orderItemId, quantity: 1 });
    await prisma.refundRequest.update({ where: { id: first.id }, data: { status: 'REJECTED' } });

    await expect(
      returnService.createReturnRequest(userId, { orderItemId, quantity: 2 })
    ).rejects.toMatchObject({ status: 409, message: 'You can return at most 1 of this record' });
    await expect(
      returnService.createReturnRequest(userId, { orderItemId, quantity: 1 })
    ).resolves.toMatchObject({ status: 'PENDING' });
  });

  //test 4: processing orders, old orders and other customers' items are refused
  it("refuses orders that are not delivered, too old, or not the customer's", async () => {
    const userId = await makeCustomer();
    const otherId = await makeCustomer();
    const processingItem = await makeOrder(userId, { status: 'PROCESSING', daysAgo: 0 });
    const oldItem = await makeOrder(userId, { daysAgo: 40 });
    const othersItem = await makeOrder(otherId);

    await expect(
      returnService.createReturnRequest(userId, { orderItemId: processingItem, quantity: 1 })
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      returnService.createReturnRequest(userId, { orderItemId: oldItem, quantity: 1 })
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      returnService.createReturnRequest(userId, { orderItemId: othersItem, quantity: 1 })
    ).rejects.toMatchObject({ status: 404 });

    const saved = await prisma.refundRequest.count({ where: { requesterId: userId } });
    expect(saved).toBe(0);
  });

  //test 5: the pending list is oldest first, and an approved request leaves it with the reviewer saved
  it('lists pending requests oldest first and approves one', async () => {
    const userId = await makeCustomer();
    const managerId = await makeCustomer('SALES_MANAGER');
    const firstItem = await makeOrder(userId);
    const secondItem = await makeOrder(userId);
    const older = await returnService.createReturnRequest(userId, {
      orderItemId: firstItem,
      quantity: 1,
    });
    const newer = await returnService.createReturnRequest(userId, {
      orderItemId: secondItem,
      quantity: 1,
    });

    const pending = await returnService.listReturnRequests('PENDING');
    //other test files may have pending requests too, so only look at this test's ones
    const mine = pending.filter((r) => [older.id, newer.id].includes(r.id));
    expect(mine.map((r) => r.id)).toEqual([older.id, newer.id]);
    expect(mine[0].customer).toMatchObject({ id: userId, name: 'Return Test' });

    const approved = await returnService.reviewReturnRequest(managerId, older.id, 'APPROVED');
    expect(approved).toMatchObject({ status: 'APPROVED', resolvedBy: { id: managerId } });
    const stillPending = await returnService.listReturnRequests('PENDING');
    expect(stillPending.map((r) => r.id)).not.toContain(older.id);
  });

  //test 6: two managers deciding the same request at once, only the first decision counts
  it('accepts only one of two decisions made at once', async () => {
    const userId = await makeCustomer();
    const managerId = await makeCustomer('SALES_MANAGER');
    const orderItemId = await makeOrder(userId);
    const req = await returnService.createReturnRequest(userId, { orderItemId, quantity: 1 });

    const results = await Promise.allSettled([
      returnService.reviewReturnRequest(managerId, req.id, 'APPROVED'),
      returnService.reviewReturnRequest(managerId, req.id, 'REJECTED'),
    ]);

    const outcomes = summarize(results);
    expect(outcomes).toHaveLength(2);
    expect(outcomes.filter((o) => o === 'ok')).toHaveLength(1);
    expect(outcomes.find((o) => o !== 'ok')).toMatch(
      /^409 This return request was already reviewed, it is (APPROVED|REJECTED)$/
    );
  });

  //test 7: approving puts the copies back in stock and saves the refund, rejecting does neither
  it('restocks and saves the refund on approval, but not on rejection', async () => {
    const userId = await makeCustomer();
    const managerId = await makeCustomer('SALES_MANAGER');
    const approveItem = await makeOrder(userId, { quantity: 2 });
    const rejectItem = await makeOrder(userId, { quantity: 2 });
    const toApprove = await returnService.createReturnRequest(userId, {
      orderItemId: approveItem,
      quantity: 2,
    });
    const toReject = await returnService.createReturnRequest(userId, {
      orderItemId: rejectItem,
      quantity: 1,
    });
    const stockBefore = (await prisma.product.findUnique({ where: { id: product.id } })).quantity;

    const approved = await returnService.reviewReturnRequest(managerId, toApprove.id, 'APPROVED');
    await returnService.reviewReturnRequest(managerId, toReject.id, 'REJECTED');

    expect(approved.refundAmount).toBe(39.98);
    const stockAfter = (await prisma.product.findUnique({ where: { id: product.id } })).quantity;
    expect(stockAfter).toBe(stockBefore + 2);
    const rejected = await prisma.refundRequest.findUnique({ where: { id: toReject.id } });
    expect(rejected.refundAmount).toBeNull();
  });

  //test 8: two approvals of the same request at once add the stock back only once
  it('adds the stock back only once when two managers approve at once', async () => {
    const userId = await makeCustomer();
    const managerId = await makeCustomer('SALES_MANAGER');
    const orderItemId = await makeOrder(userId, { quantity: 1 });
    const req = await returnService.createReturnRequest(userId, { orderItemId, quantity: 1 });
    const stockBefore = (await prisma.product.findUnique({ where: { id: product.id } })).quantity;

    const results = await Promise.allSettled([
      returnService.reviewReturnRequest(managerId, req.id, 'APPROVED'),
      returnService.reviewReturnRequest(managerId, req.id, 'APPROVED'),
    ]);

    expect(summarize(results)).toEqual([
      '409 This return request was already reviewed, it is APPROVED',
      'ok',
    ]);
    const stockAfter = (await prisma.product.findUnique({ where: { id: product.id } })).quantity;
    expect(stockAfter).toBe(stockBefore + 1);
  });

  //test 9: the options for an order match what the customer can really ask for
  it('shows the copies left and the reason when nothing can be returned', async () => {
    const userId = await makeCustomer();
    const orderItemId = await makeOrder(userId, { quantity: 2 });
    await returnService.createReturnRequest(userId, { orderItemId, quantity: 1 });
    const order = await prisma.orderItem.findUnique({ where: { id: orderItemId } });

    const options = await returnService.getReturnOptions(userId, order.orderId);
    expect(options.canReturn).toBe(true);
    expect(options.items).toEqual([
      expect.objectContaining({ orderItemId, purchasedQuantity: 2, returnableQuantity: 1 }),
    ]);

    const oldItemId = await makeOrder(userId, { daysAgo: 40 });
    const oldItem = await prisma.orderItem.findUnique({ where: { id: oldItemId } });
    const oldOptions = await returnService.getReturnOptions(userId, oldItem.orderId);
    expect(oldOptions.canReturn).toBe(false);
    expect(oldOptions.blockedReason).toMatch(/^The 30-day return period for this order ended on /);
  });
});
