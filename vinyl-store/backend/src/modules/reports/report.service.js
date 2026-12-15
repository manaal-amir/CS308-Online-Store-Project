const prisma = require('../../config/prisma');

const DAY_MS = 24 * 60 * 60 * 1000;

//the longest range one report can cover, so the chart data stays a sensible size
const MAX_DAYS = 731;

//the store is in turkey, which is utc+3 all year, so a day runs from istanbul midnight to midnight
const STORE_OFFSET_MS = 3 * 60 * 60 * 1000;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

//checks a YYYY-MM-DD value and returns it as utc midnight, only used to count days
function parseDate(value, name) {
  const date = new Date(value);
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw httpError(400, `${name} must be a valid date (YYYY-MM-DD)`);
  }
  return date;
}

//the store's calendar day of a moment, e.g. 22:30 utc on the 1st is already the 2nd in istanbul
function storeDay(moment) {
  return new Date(moment.getTime() + STORE_OFFSET_MS).toISOString().slice(0, 10);
}

//money is added up in whole cents to avoid float errors
function toCents(amount) {
  return Math.round(Number(amount) * 100);
}

function toMoney({ revenue, cost }) {
  return { revenue: revenue / 100, cost: cost / 100, profit: (revenue - cost) / 100 };
}

//revenue, cost and profit between two dates, both included, grouped by day (requirement 11)
//a negative profit is a loss
async function getRevenueReport({ from, to }) {
  const first = parseDate(from, 'from');
  const last = parseDate(to, 'to');
  if (first > last) {
    throw httpError(400, 'The start date must be on or before the end date');
  }
  const dayCount = (last - first) / DAY_MS + 1;
  if (dayCount > MAX_DAYS) {
    throw httpError(400, `The date range can be at most ${MAX_DAYS} days`);
  }

  const range = {
    gte: new Date(first.getTime() - STORE_OFFSET_MS),
    lt: new Date(last.getTime() + DAY_MS - STORE_OFFSET_MS),
  };

  const [orders, refunds] = await Promise.all([
    //cancelled orders were paid back in full, so they are not sales
    prisma.order.findMany({
      where: { status: { not: 'CANCELLED' }, createdAt: range },
      select: {
        createdAt: true,
        items: { select: { quantity: true, unitPrice: true, unitCost: true } },
      },
    }),
    //a refund counts on the day it was approved, even if the sale was before the range
    prisma.refundRequest.findMany({
      where: { status: 'APPROVED', resolvedAt: range },
      select: {
        quantity: true,
        refundAmount: true,
        resolvedAt: true,
        orderItem: { select: { unitCost: true } },
      },
    }),
  ]);

  //every day in the range is listed, also days without sales, so the chart has no gaps
  const days = new Map();
  for (let i = 0; i < dayCount; i += 1) {
    const date = new Date(first.getTime() + i * DAY_MS).toISOString().slice(0, 10);
    days.set(date, { revenue: 0, cost: 0 });
  }

  //unitPrice and unitCost were saved at checkout, so later price changes do not alter old sales
  //unitCost is already the product's cost price, or half the sale price when none was set
  for (const order of orders) {
    const day = days.get(storeDay(order.createdAt));
    for (const item of order.items) {
      day.revenue += toCents(item.unitPrice) * item.quantity;
      day.cost += toCents(item.unitCost) * item.quantity;
    }
  }

  //a refund takes back the money paid, and the returned record goes back to stock, so its cost too
  for (const refund of refunds) {
    const day = days.get(storeDay(refund.resolvedAt));
    day.revenue -= toCents(refund.refundAmount);
    day.cost -= toCents(refund.orderItem.unitCost) * refund.quantity;
  }

  const totals = { revenue: 0, cost: 0 };
  for (const day of days.values()) {
    totals.revenue += day.revenue;
    totals.cost += day.cost;
  }

  return {
    from,
    to,
    totals: toMoney(totals),
    days: [...days].map(([date, amounts]) => ({ date, ...toMoney(amounts) })),
  };
}

module.exports = { getRevenueReport };
