//checks the revenue, cost and profit maths with a fake database

jest.mock('../src/config/prisma', () => ({
  order: { findMany: jest.fn() },
  refundRequest: { findMany: jest.fn() },
}));

const prisma = require('../src/config/prisma');
const { getRevenueReport } = require('../src/modules/reports/report.service');

const sale = (createdAt, ...items) => ({ createdAt: new Date(createdAt), items });
const item = (quantity, unitPrice, unitCost) => ({ quantity, unitPrice, unitCost });
const refund = (resolvedAt, quantity, refundAmount, unitCost) => ({
  resolvedAt: new Date(resolvedAt),
  quantity,
  refundAmount,
  orderItem: { unitCost },
});

const report = (from = '2026-12-01', to = '2026-12-03') => getRevenueReport({ from, to });

beforeEach(() => {
  jest.resetAllMocks();
  prisma.order.findMany.mockResolvedValue([]);
  prisma.refundRequest.findMany.mockResolvedValue([]);
});

//test 1: sales are added up per day and days without sales show zero
it('groups revenue, cost and profit by day', async () => {
  prisma.order.findMany.mockResolvedValue([
    sale('2026-12-01T10:00:00Z', item(2, '100.00', '60.00'), item(1, '19.99', '10.00')),
    sale('2026-12-01T15:00:00Z', item(1, '50.00', '25.00')),
  ]);
  const result = await report();

  expect(result.days).toEqual([
    { date: '2026-12-01', revenue: 269.99, cost: 155, profit: 114.99 },
    { date: '2026-12-02', revenue: 0, cost: 0, profit: 0 },
    { date: '2026-12-03', revenue: 0, cost: 0, profit: 0 },
  ]);
  expect(result.totals).toEqual({ revenue: 269.99, cost: 155, profit: 114.99 });
});

//test 2: an approved refund is taken off on the day it was approved
it('subtracts refunded items', async () => {
  prisma.order.findMany.mockResolvedValue([
    sale('2026-12-01T10:00:00Z', item(2, '100.00', '60.00')),
  ]);
  prisma.refundRequest.findMany.mockResolvedValue([
    refund('2026-12-02T10:00:00Z', 1, '100.00', '60.00'),
  ]);
  const result = await report();

  expect(result.days[1]).toEqual({ date: '2026-12-02', revenue: -100, cost: -60, profit: -40 });
  expect(result.totals).toEqual({ revenue: 100, cost: 60, profit: 40 });
});

//test 3: selling below cost is reported as a loss
it('reports a loss as a negative profit', async () => {
  prisma.order.findMany.mockResolvedValue([
    sale('2026-12-01T10:00:00Z', item(1, '40.00', '55.00')),
  ]);
  expect((await report()).totals.profit).toBe(-15);
});

//test 4: cancelled orders and unapproved returns are left out of the queries
it('asks only for sales that stand and approved refunds', async () => {
  await report();
  expect(prisma.order.findMany.mock.calls[0][0].where.status).toEqual({ not: 'CANCELLED' });
  expect(prisma.refundRequest.findMany.mock.calls[0][0].where.status).toBe('APPROVED');
});

//test 5: days start and end at istanbul midnight
it('uses the store time zone for days', async () => {
  prisma.order.findMany.mockResolvedValue([sale('2026-12-01T22:30:00Z', item(1, '10.00', '5.00'))]);
  const result = await report();

  expect(result.days[1].revenue).toBe(10);
  expect(prisma.order.findMany.mock.calls[0][0].where.createdAt).toEqual({
    gte: new Date('2026-11-30T21:00:00Z'),
    lt: new Date('2026-12-03T21:00:00Z'),
  });
});

//test 6: bad ranges are rejected before reading the database
it.each([
  ['a date that does not exist', '2026-02-30', '2026-03-05'],
  ['text that is not a date', 'yesterday', '2026-03-05'],
  ['a start after the end', '2026-03-06', '2026-03-05'],
  ['a range that is too long', '2020-01-01', '2026-03-05'],
])('rejects %s', async (_label, from, to) => {
  await expect(report(from, to)).rejects.toMatchObject({ status: 400 });
  expect(prisma.order.findMany).not.toHaveBeenCalled();
});
