//tests for return requests with a fake database, so no docker is needed
//the real database test (returns.db.test.js) checks the row lock and two requests at once for real

//replace prisma with fake functions
jest.mock('../src/config/prisma', () => ({
  $transaction: jest.fn(),
  refundRequest: { findMany: jest.fn() },
  order: { findUnique: jest.fn() },
}));

//replace the refund email with a fake, so no email is built or sent
jest.mock('../src/modules/returns/refund.email', () => ({ sendRefundEmail: jest.fn() }));

const prisma = require('../src/config/prisma');
const { sendRefundEmail } = require('../src/modules/returns/refund.email');
const {
  createReturnRequest,
  listMyReturns,
  listReturnRequests,
  reviewReturnRequest,
  refundAmountFor,
  returnDeadline,
  formatStoreDate,
  getReturnOptions,
} = require('../src/modules/returns/returns.service');

const DAY_MS = 24 * 60 * 60 * 1000;
const requestedAt = new Date('2026-12-06T10:00:00Z');

//an order item of customer 7: 2 copies of record 5 at 19.99, from a delivered order
function deliveredItem(overrides = {}) {
  return {
    id: 11,
    orderId: 42,
    productId: 5,
    quantity: 2,
    unitPrice: '19.99',
    order: { userId: 7, status: 'DELIVERED', createdAt: new Date(Date.now() - 3 * DAY_MS) },
    ...overrides,
  };
}

//a fake transaction object, every test changes the parts it needs
let tx;

beforeEach(() => {
  jest.resetAllMocks();
  //by default the item is delivered, 3 days old, and nothing is returned yet
  tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: 11 }]),
    orderItem: { findUnique: jest.fn().mockResolvedValue(deliveredItem()) },
    refundRequest: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { quantity: null } }),
      create: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          id: 1,
          status: 'PENDING',
          refundAmount: null,
          requestedAt,
          resolvedAt: null,
          ...data,
          orderItem: {
            id: 11,
            orderId: 42,
            productId: 5,
            unitPrice: '19.99',
            product: { name: 'Blue Train' },
          },
        })
      ),
    },
  };
  //run the transaction callback with the fake tx, like prisma does
  prisma.$transaction.mockImplementation((callback) => callback(tx));
});

describe('refund amount', () => {
  //test 1: money math stays exact in cents
  it('multiplies the price paid without float errors', () => {
    expect(refundAmountFor('19.99', 3)).toBe(59.97);
    expect(refundAmountFor('0.10', 3)).toBe(0.3);
  });

  //test 2: the return period ends at the end of the 30th day, in istanbul time
  it('ends the return period at the end of the 30th day in istanbul', () => {
    //ordered at 15:00 istanbul on dec 1, the last day is dec 31 until 23:59:59 istanbul
    expect(returnDeadline(new Date('2026-12-01T12:00:00Z'))).toEqual(
      new Date('2026-12-31T20:59:59.999Z')
    );
    //ordered at 01:30 istanbul on dec 2 (still dec 1 in utc), the last day is jan 1
    expect(returnDeadline(new Date('2026-12-01T22:30:00Z'))).toEqual(
      new Date('2027-01-01T20:59:59.999Z')
    );
  });
});

describe('store dates', () => {
  //test 3: dates in messages are in istanbul time, so a deadline at 01:30 istanbul is not shown as the day before
  it('shows dates in istanbul time, not utc', () => {
    expect(formatStoreDate(new Date('2026-12-01T22:30:00Z'))).toBe('2026-12-02');
    expect(formatStoreDate(new Date('2026-12-01T20:00:00Z'))).toBe('2026-12-01');
  });
});

describe('create return request', () => {
  //test 4: a valid request is saved as pending with the amount the customer would get back
  it('saves a pending request and returns it', async () => {
    const result = await createReturnRequest(7, { orderItemId: 11, quantity: 2, reason: 'Warped' });

    expect(tx.refundRequest.create).toHaveBeenCalledWith({
      data: { orderItemId: 11, requesterId: 7, quantity: 2, reason: 'Warped' },
      include: { orderItem: { include: { product: { select: { name: true } } } } },
    });
    expect(result).toEqual({
      id: 1,
      orderId: 42,
      orderItemId: 11,
      productId: 5,
      productName: 'Blue Train',
      quantity: 2,
      refundAmount: 39.98,
      reason: 'Warped',
      status: 'PENDING',
      requestedAt,
      resolvedAt: null,
    });
  });

  //test 5: the order item row is locked first, so two requests at once wait for each other
  it('locks the order item before checking it', async () => {
    await createReturnRequest(7, { orderItemId: 11, quantity: 1 });
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.orderItem.findUnique.mock.invocationCallOrder[0]
    );
  });

  //test 6: an empty reason is saved as no reason
  it('saves a missing reason as null', async () => {
    await createReturnRequest(7, { orderItemId: 11, quantity: 1, reason: '' });
    expect(tx.refundRequest.create.mock.calls[0][0].data.reason).toBeNull();
  });

  //test 7: a missing order item gives 404
  it('gives 404 when the order item does not exist', async () => {
    tx.orderItem.findUnique.mockResolvedValue(null);
    await expect(createReturnRequest(7, { orderItemId: 11, quantity: 1 })).rejects.toMatchObject({
      status: 404,
      message: 'Order item not found',
    });
    expect(tx.refundRequest.create).not.toHaveBeenCalled();
  });

  //test 8: another customer's item also gives 404, so their orders are not revealed
  it('gives 404 for an item of another customer', async () => {
    await expect(createReturnRequest(8, { orderItemId: 11, quantity: 1 })).rejects.toMatchObject({
      status: 404,
    });
    expect(tx.refundRequest.create).not.toHaveBeenCalled();
  });

  //test 9: orders that are not delivered cannot be returned (requirement 14)
  it.each(['PROCESSING', 'IN_TRANSIT', 'CANCELLED'])('gives 409 for a %s order', async (status) => {
    tx.orderItem.findUnique.mockResolvedValue(
      deliveredItem({ order: { userId: 7, status, createdAt: new Date() } })
    );
    await expect(createReturnRequest(7, { orderItemId: 11, quantity: 1 })).rejects.toMatchObject({
      status: 409,
      message: `Only delivered orders can be returned, this order is ${status}`,
    });
  });

  //test 10: a request after the 30 days is rejected, with the date it ended
  it('gives 409 after the 30-day return period', async () => {
    const createdAt = new Date(Date.now() - 31 * DAY_MS);
    tx.orderItem.findUnique.mockResolvedValue(
      deliveredItem({ order: { userId: 7, status: 'DELIVERED', createdAt } })
    );
    const endDate = formatStoreDate(new Date(createdAt.getTime() + 30 * DAY_MS));
    await expect(createReturnRequest(7, { orderItemId: 11, quantity: 1 })).rejects.toMatchObject({
      status: 409,
      message: `The 30-day return period for this order ended on ${endDate}`,
    });
  });

  //test 11: a request on day 29 is still in time
  it('accepts a request inside the 30 days', async () => {
    tx.orderItem.findUnique.mockResolvedValue(
      deliveredItem({
        order: { userId: 7, status: 'DELIVERED', createdAt: new Date(Date.now() - 29 * DAY_MS) },
      })
    );
    await expect(createReturnRequest(7, { orderItemId: 11, quantity: 1 })).resolves.toMatchObject({
      status: 'PENDING',
    });
  });

  //test 12: on the last day a request is accepted until midnight istanbul, even after the time of the order
  it('accepts a request in the evening of the last day', async () => {
    //ordered at 15:00 istanbul on dec 1, asking at 18:00 istanbul on dec 31
    const now = jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-31T15:00:00Z').getTime());
    tx.orderItem.findUnique.mockResolvedValue(
      deliveredItem({
        order: { userId: 7, status: 'DELIVERED', createdAt: new Date('2026-12-01T12:00:00Z') },
      })
    );
    await expect(createReturnRequest(7, { orderItemId: 11, quantity: 1 })).resolves.toMatchObject({
      status: 'PENDING',
    });
    now.mockRestore();
  });

  //test 13: one minute after midnight istanbul the period has ended, and the message shows the last day
  it('rejects a request just after the last day ends', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-31T21:01:00Z').getTime());
    tx.orderItem.findUnique.mockResolvedValue(
      deliveredItem({
        order: { userId: 7, status: 'DELIVERED', createdAt: new Date('2026-12-01T12:00:00Z') },
      })
    );
    await expect(createReturnRequest(7, { orderItemId: 11, quantity: 1 })).rejects.toMatchObject({
      status: 409,
      message: 'The 30-day return period for this order ended on 2026-12-31',
    });
    now.mockRestore();
  });

  //test 14: pending, approved and rejected requests all use up the quantity, a rejection is final
  it('counts pending, approved and rejected requests', async () => {
    await createReturnRequest(7, { orderItemId: 11, quantity: 1 });
    expect(tx.refundRequest.aggregate).toHaveBeenCalledWith({
      where: { orderItemId: 11, status: { in: ['PENDING', 'APPROVED', 'REJECTED'] } },
      _sum: { quantity: true },
    });
  });

  //test 15: asking for more copies than are left gives 409 with how many are left
  it('gives 409 when asking for more copies than are left', async () => {
    tx.refundRequest.aggregate.mockResolvedValue({ _sum: { quantity: 1 } });
    await expect(createReturnRequest(7, { orderItemId: 11, quantity: 2 })).rejects.toMatchObject({
      status: 409,
      message: 'You can return at most 1 of this record',
    });
    expect(tx.refundRequest.create).not.toHaveBeenCalled();
  });

  //test 16: when every copy is already returned, rejected or waiting, nothing more can be asked for
  it('gives 409 when every copy is already returned, rejected or waiting', async () => {
    tx.refundRequest.aggregate.mockResolvedValue({ _sum: { quantity: 2 } });
    await expect(createReturnRequest(7, { orderItemId: 11, quantity: 1 })).rejects.toMatchObject({
      status: 409,
      message: 'All copies of this record are already returned, rejected or waiting for review',
    });
  });
});

describe('list my returns', () => {
  //test 17: only the customer's own requests, newest first
  it("asks for the customer's own requests newest first", async () => {
    prisma.refundRequest.findMany.mockResolvedValue([]);
    await listMyReturns(7);
    expect(prisma.refundRequest.findMany).toHaveBeenCalledWith({
      where: { requesterId: 7 },
      orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
      include: { orderItem: { include: { product: { select: { name: true } } } } },
    });
  });

  //test 18: an approved request shows the saved refund amount, a pending one the expected amount
  it('uses the saved amount once approved and the expected amount before', async () => {
    const orderItem = {
      id: 11,
      orderId: 42,
      productId: 5,
      unitPrice: '19.99',
      product: { name: 'Blue Train' },
    };
    prisma.refundRequest.findMany.mockResolvedValue([
      {
        id: 2,
        quantity: 1,
        status: 'APPROVED',
        refundAmount: '15.00',
        reason: null,
        requestedAt,
        resolvedAt: requestedAt,
        orderItem,
      },
      {
        id: 1,
        quantity: 2,
        status: 'PENDING',
        refundAmount: null,
        reason: null,
        requestedAt,
        resolvedAt: null,
        orderItem,
      },
    ]);

    const result = await listMyReturns(7);

    expect(result.map((r) => [r.id, r.status, r.refundAmount])).toEqual([
      [2, 'APPROVED', 15],
      [1, 'PENDING', 39.98],
    ]);
  });
});

//a saved request as the sales manager sees it in the database
function managerRow(overrides = {}) {
  return {
    id: 1,
    quantity: 2,
    status: 'PENDING',
    refundAmount: null,
    reason: 'Warped',
    requestedAt,
    resolvedAt: null,
    orderItem: {
      id: 11,
      orderId: 42,
      productId: 5,
      unitPrice: '19.99',
      product: { name: 'Blue Train' },
      order: { cardLast4: '4242' },
    },
    requester: { id: 7, name: 'Ada', lastname: 'Lovelace', email: 'ada@x.com' },
    resolvedBy: null,
    ...overrides,
  };
}

const managerInclude = {
  orderItem: {
    include: { product: { select: { name: true } }, order: { select: { cardLast4: true } } },
  },
  requester: { select: { id: true, name: true, lastname: true, email: true } },
  resolvedBy: { select: { id: true, name: true, lastname: true } },
};

describe('list return requests for the sales manager', () => {
  //test 19: pending requests by default, oldest first, with the customer
  it('lists pending requests oldest first with the customer', async () => {
    prisma.refundRequest.findMany.mockResolvedValue([managerRow()]);

    const result = await listReturnRequests();

    expect(prisma.refundRequest.findMany).toHaveBeenCalledWith({
      where: { status: 'PENDING' },
      orderBy: [{ requestedAt: 'asc' }, { id: 'asc' }],
      include: managerInclude,
    });
    expect(result[0]).toMatchObject({
      id: 1,
      productName: 'Blue Train',
      refundAmount: 39.98,
      cardLast4: '4242',
      customer: { id: 7, name: 'Ada Lovelace', email: 'ada@x.com' },
      resolvedBy: null,
    });
  });

  //test 20: reviewed requests show the latest decisions first, with who decided
  it('lists reviewed requests newest decision first with the reviewer', async () => {
    prisma.refundRequest.findMany.mockResolvedValue([
      managerRow({
        status: 'REJECTED',
        resolvedAt: requestedAt,
        resolvedBy: { id: 3, name: 'Sam', lastname: 'Sales' },
      }),
    ]);

    const result = await listReturnRequests('REJECTED');

    expect(prisma.refundRequest.findMany.mock.calls[0][0]).toMatchObject({
      where: { status: 'REJECTED' },
      orderBy: [{ resolvedAt: 'desc' }, { id: 'desc' }],
    });
    expect(result[0].resolvedBy).toEqual({ id: 3, name: 'Sam Sales' });
  });
});

describe('review a return request', () => {
  let reviewTx;
  //2 copies of record 5 bought at 19.99, waiting for review
  const pendingRequest = {
    id: 1,
    quantity: 2,
    orderItem: { productId: 5, unitPrice: '19.99' },
  };

  beforeEach(() => {
    //by default the request exists and is still pending
    reviewTx = {
      refundRequest: {
        findUnique: jest
          .fn()
          .mockImplementation(({ include }) =>
            Promise.resolve(
              include ? managerRow({ status: 'APPROVED', resolvedAt: requestedAt }) : pendingRequest
            )
          ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      product: { update: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback) => callback(reviewTx));
    sendRefundEmail.mockResolvedValue({ sent: true });
  });

  //test 21: a missing request gives 404 and nothing is changed
  it('gives 404 when the request does not exist', async () => {
    reviewTx.refundRequest.findUnique.mockResolvedValue(null);
    await expect(reviewReturnRequest(3, 1, 'APPROVED')).rejects.toMatchObject({
      status: 404,
      message: 'Return request not found',
    });
    expect(reviewTx.refundRequest.updateMany).not.toHaveBeenCalled();
  });

  //test 22: only a pending request is changed, and the manager and time are saved
  it.each(['APPROVED', 'REJECTED'])(
    'saves the %s decision on a pending request',
    async (status) => {
      await reviewReturnRequest(3, 1, status);
      const call = reviewTx.refundRequest.updateMany.mock.calls[0][0];
      expect(call.where).toEqual({ id: 1, status: 'PENDING' });
      expect(call.data).toMatchObject({ status, resolvedById: 3 });
      expect(call.data.resolvedAt).toBeInstanceOf(Date);
    }
  );

  //test 23: the reviewed request comes back as the manager sees it
  it('returns the reviewed request with the customer', async () => {
    const result = await reviewReturnRequest(3, 1, 'APPROVED');
    expect(result).toMatchObject({ id: 1, status: 'APPROVED', customer: { name: 'Ada Lovelace' } });
  });

  //test 24: a request that was already reviewed gives 409 with its current status
  it('gives 409 when the request was already reviewed', async () => {
    reviewTx.refundRequest.updateMany.mockResolvedValue({ count: 0 });
    reviewTx.refundRequest.findUnique
      .mockResolvedValueOnce(pendingRequest)
      .mockResolvedValueOnce({ status: 'REJECTED' });
    await expect(reviewReturnRequest(3, 1, 'APPROVED')).rejects.toMatchObject({
      status: 409,
      message: 'This return request was already reviewed, it is REJECTED',
    });
    //a decision that lost the race must not add stock again
    expect(reviewTx.product.update).not.toHaveBeenCalled();
  });

  //test 25: approving saves the refund as the price paid times the copies returned
  it('saves the refund amount at the price actually paid when approving', async () => {
    await reviewReturnRequest(3, 1, 'APPROVED');
    expect(reviewTx.refundRequest.updateMany.mock.calls[0][0].data.refundAmount).toBe(39.98);
  });

  //test 26: a discount at purchase stays in the refund, even after the campaign ends
  it('uses the discounted price paid, not the current price', async () => {
    reviewTx.refundRequest.findUnique.mockImplementation(({ include }) =>
      Promise.resolve(
        include
          ? managerRow({ status: 'APPROVED' })
          : { id: 1, quantity: 1, orderItem: { productId: 5, unitPrice: '15.00' } }
      )
    );
    await reviewReturnRequest(3, 1, 'APPROVED');
    expect(reviewTx.refundRequest.updateMany.mock.calls[0][0].data.refundAmount).toBe(15);
  });

  //test 27: approving puts the returned copies back in stock
  it('adds the returned copies back to stock when approving', async () => {
    await reviewReturnRequest(3, 1, 'APPROVED');
    expect(reviewTx.product.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { quantity: { increment: 2 } },
    });
  });

  //test 28: rejecting gives no refund and leaves the stock alone
  it('saves no refund and keeps the stock when rejecting', async () => {
    await reviewReturnRequest(3, 1, 'REJECTED');
    expect(reviewTx.refundRequest.updateMany.mock.calls[0][0].data.refundAmount).toBeNull();
    expect(reviewTx.product.update).not.toHaveBeenCalled();
  });

  //test 29: an approved refund is emailed to the customer after it is saved
  it('emails the customer after approving and says it was sent', async () => {
    const result = await reviewReturnRequest(3, 1, 'APPROVED');
    expect(sendRefundEmail).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, refundAmount: 39.98, cardLast4: '4242' })
    );
    expect(result.emailSent).toBe(true);
  });

  //test 30: a failed email is logged but the refund still counts
  it('keeps the approval when the email fails', async () => {
    sendRefundEmail.mockRejectedValue(new Error('smtp down'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});

    const result = await reviewReturnRequest(3, 1, 'APPROVED');

    expect(result).toMatchObject({ status: 'APPROVED', emailSent: false });
    expect(log).toHaveBeenCalledWith('[returns] refund email for request 1 failed: smtp down');
    log.mockRestore();
  });

  //test 31: no email for a rejection or for a decision that lost the race
  it('sends no email when rejecting or when the request was already reviewed', async () => {
    await reviewReturnRequest(3, 1, 'REJECTED');
    reviewTx.refundRequest.updateMany.mockResolvedValue({ count: 0 });
    reviewTx.refundRequest.findUnique
      .mockResolvedValueOnce(pendingRequest)
      .mockResolvedValueOnce({ status: 'APPROVED' });
    await expect(reviewReturnRequest(3, 1, 'APPROVED')).rejects.toMatchObject({ status: 409 });
    expect(sendRefundEmail).not.toHaveBeenCalled();
  });
});

describe('return options for one order', () => {
  //an order of customer 7 with two records, record 5 has one copy already waiting for review
  function orderRow(overrides = {}) {
    return {
      userId: 7,
      status: 'DELIVERED',
      createdAt: new Date(Date.now() - 3 * DAY_MS),
      items: [
        {
          id: 11,
          productId: 5,
          quantity: 2,
          unitPrice: '19.99',
          product: { name: 'Blue Train' },
          RefundRequests: [{ quantity: 1 }],
        },
        {
          id: 12,
          productId: 6,
          quantity: 1,
          unitPrice: '25.00',
          product: { name: 'Kind of Blue' },
          RefundRequests: [],
        },
      ],
      ...overrides,
    };
  }

  //test 32: a missing order and another customer's order both give 404
  it("gives 404 for a missing order or another customer's order", async () => {
    prisma.order.findUnique.mockResolvedValue(null);
    await expect(getReturnOptions(7, 42)).rejects.toMatchObject({
      status: 404,
      message: 'Order not found',
    });
    prisma.order.findUnique.mockResolvedValue(orderRow({ userId: 8 }));
    await expect(getReturnOptions(7, 42)).rejects.toMatchObject({ status: 404 });
  });

  //test 33: only requests that use up copies are counted, the same rule as creating a request
  it('counts the same request statuses as creating a request', async () => {
    prisma.order.findUnique.mockResolvedValue(orderRow());
    await getReturnOptions(7, 42);
    const select = prisma.order.findUnique.mock.calls[0][0].select;
    expect(select.items.select.RefundRequests).toEqual({
      where: { status: { in: ['PENDING', 'APPROVED', 'REJECTED'] } },
      select: { quantity: true },
    });
  });

  //test 34: a delivered order inside the 30 days shows how many copies are left per record
  it('lists how many copies of each record can still be returned', async () => {
    const createdAt = new Date(Date.now() - 3 * DAY_MS);
    prisma.order.findUnique.mockResolvedValue(orderRow({ createdAt }));

    const result = await getReturnOptions(7, 42);

    expect(result).toEqual({
      orderId: 42,
      status: 'DELIVERED',
      returnDeadline: formatStoreDate(returnDeadline(createdAt)),
      canReturn: true,
      blockedReason: null,
      items: [
        {
          orderItemId: 11,
          productId: 5,
          productName: 'Blue Train',
          unitPrice: 19.99,
          purchasedQuantity: 2,
          returnableQuantity: 1,
        },
        {
          orderItemId: 12,
          productId: 6,
          productName: 'Kind of Blue',
          unitPrice: 25,
          purchasedQuantity: 1,
          returnableQuantity: 1,
        },
      ],
    });
  });

  //test 35: an order that is not delivered or is too old can return nothing, with the reason
  it.each([
    [{ status: 'IN_TRANSIT' }, 'Only delivered orders can be returned, this order is IN_TRANSIT'],
    [
      { createdAt: new Date(Date.now() - 31 * DAY_MS) },
      'The 30-day return period for this order ended on',
    ],
  ])('can return nothing from %j', async (overrides, reason) => {
    prisma.order.findUnique.mockResolvedValue(orderRow(overrides));

    const result = await getReturnOptions(7, 42);

    expect(result.canReturn).toBe(false);
    expect(result.blockedReason).toContain(reason);
    expect(result.items.map((item) => item.returnableQuantity)).toEqual([0, 0]);
  });

  //test 36: when every copy is already used up, the order says so
  it('explains when every record is already returned, rejected or waiting', async () => {
    const row = orderRow();
    row.items[0].RefundRequests = [{ quantity: 2 }];
    row.items[1].RefundRequests = [{ quantity: 1 }];
    prisma.order.findUnique.mockResolvedValue(row);

    const result = await getReturnOptions(7, 42);

    expect(result.canReturn).toBe(false);
    expect(result.blockedReason).toBe(
      'Every record in this order is already returned, rejected or waiting for review'
    );
  });
});
