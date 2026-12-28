const prisma = require('../../config/prisma');
const { sendRefundEmail } = require('./refund.email');
const { scrubEmails } = require('../../utils/scrubLog');

//a customer has 30 days from the purchase to ask for a return (requirement 16)
const RETURN_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

//copies that are waiting, returned, or rejected cannot be asked for again
//a rejection is final for those copies, so a customer cannot keep sending the same request
const USED_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

//the store is in turkey, so dates in messages are shown in istanbul time, not utc
const STORE_TIME_ZONE = 'Europe/Istanbul';

//every request is sent with its order item and record name, so the frontend can show it
const requestInclude = {
  orderItem: { include: { product: { select: { name: true } } } },
};

//creates an error with a status so the error handler sends the right response
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

//the money given back for `quantity` records at the price actually paid, discount included
//prices are Decimal in the database, so the math is done in cents to avoid float errors like 59.970000001
function refundAmountFor(unitPrice, quantity) {
  return (Math.round(Number(unitPrice) * 100) * quantity) / 100;
}

//the last moment a return can be asked for: the end of the 30th day after the order, in istanbul time
//so the date the customer sees is the whole last day, not a cut-off at the time of day they ordered
function returnDeadline(orderCreatedAt) {
  const lastDay = formatStoreDate(
    new Date(new Date(orderCreatedAt).getTime() + RETURN_WINDOW_DAYS * DAY_MS)
  );
  //istanbul is utc+3 all year, turkey stopped changing its clocks in 2016
  return new Date(`${lastDay}T23:59:59.999+03:00`);
}

//a date as YYYY-MM-DD in the store's time zone, e.g. for the last day to ask for a return
function formatStoreDate(date) {
  return date.toLocaleDateString('en-CA', { timeZone: STORE_TIME_ZONE });
}

//why an order cannot be returned any more, or null if it still can
//used both when creating a request and when showing the options, so the two never disagree
function returnBlockedReason(order) {
  //requirement 14: only delivered orders can be returned
  if (order.status !== 'DELIVERED') {
    return `Only delivered orders can be returned, this order is ${order.status}`;
  }
  //requirement 16: only within 30 days of the purchase
  const deadline = returnDeadline(order.createdAt);
  if (Date.now() > deadline.getTime()) {
    return `The 30-day return period for this order ended on ${formatStoreDate(deadline)}`;
  }
  return null;
}

//turns a saved request into a simple object for the frontend
function formatReturn(request) {
  const item = request.orderItem;
  return {
    id: request.id,
    orderId: item.orderId,
    orderItemId: item.id,
    productId: item.productId,
    productName: item.product.name,
    quantity: request.quantity,
    //saved when the refund is approved, until then it is the amount the customer would get back
    refundAmount:
      request.refundAmount !== null && request.refundAmount !== undefined
        ? Number(request.refundAmount)
        : refundAmountFor(item.unitPrice, request.quantity),
    reason: request.reason,
    status: request.status,
    requestedAt: request.requestedAt,
    resolvedAt: request.resolvedAt,
  };
}

//a customer asks to return some copies of a record they bought (requirement 16)
//only delivered orders, only within 30 days of the purchase, and never more copies than were bought
//the request stays pending until a sales manager approves or rejects it
async function createReturnRequest(userId, { orderItemId, quantity, reason }) {
  return prisma.$transaction(async (tx) => {
    //lock the order item until the transaction ends, so two requests for the same record at once
    //wait for each other here, and together they can never return more than was bought
    await tx.$queryRaw`SELECT "id" FROM "OrderItem" WHERE "id" = ${orderItemId} FOR UPDATE`;

    const item = await tx.orderItem.findUnique({
      where: { id: orderItemId },
      include: { order: { select: { userId: true, status: true, createdAt: true } } },
    });

    //another customer's item looks the same as a missing one, so their orders are not revealed
    if (!item || item.order.userId !== userId) {
      throw httpError(404, 'Order item not found');
    }

    const blocked = returnBlockedReason(item.order);
    if (blocked) {
      throw httpError(409, blocked);
    }

    //copies already waiting, returned or rejected cannot be asked for again
    const taken = await tx.refundRequest.aggregate({
      where: { orderItemId, status: { in: USED_STATUSES } },
      _sum: { quantity: true },
    });
    const remaining = item.quantity - (taken._sum.quantity || 0);
    if (remaining <= 0) {
      throw httpError(
        409,
        'All copies of this record are already returned, rejected or waiting for review'
      );
    }
    if (quantity > remaining) {
      throw httpError(409, `You can return at most ${remaining} of this record`);
    }

    const created = await tx.refundRequest.create({
      data: {
        orderItemId,
        requesterId: userId,
        quantity,
        //an empty reason is saved as no reason
        reason: reason || null,
      },
      include: requestInclude,
    });
    return formatReturn(created);
  });
}

//what the customer can still return from one of their orders, so the frontend shows the right button
//for each record: how many were bought, how many can still be returned, and the last day to ask
//the rules are the same ones checked when a request is created, so the button and the server agree
async function getReturnOptions(userId, orderId) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      userId: true,
      status: true,
      createdAt: true,
      items: {
        orderBy: { id: 'asc' },
        select: {
          id: true,
          productId: true,
          quantity: true,
          unitPrice: true,
          product: { select: { name: true } },
          RefundRequests: { where: { status: { in: USED_STATUSES } }, select: { quantity: true } },
        },
      },
    },
  });

  //another customer's order looks the same as a missing one
  if (!order || order.userId !== userId) {
    throw httpError(404, 'Order not found');
  }

  const deadline = returnDeadline(order.createdAt);
  const blocked = returnBlockedReason(order);
  const items = order.items.map((item) => {
    const used = item.RefundRequests.reduce((sum, r) => sum + r.quantity, 0);
    return {
      orderItemId: item.id,
      productId: item.productId,
      productName: item.product.name,
      unitPrice: Number(item.unitPrice),
      purchasedQuantity: item.quantity,
      returnableQuantity: blocked ? 0 : Math.max(item.quantity - used, 0),
    };
  });
  const canReturn = items.some((item) => item.returnableQuantity > 0);

  return {
    orderId,
    status: order.status,
    returnDeadline: formatStoreDate(deadline),
    canReturn,
    //a message the frontend can show when nothing can be returned
    blockedReason:
      blocked ||
      (canReturn
        ? null
        : 'Every record in this order is already returned, rejected or waiting for review'),
    items,
  };
}

//the customer's own return requests, newest first, so they can follow each one
async function listMyReturns(userId) {
  const requests = await prisma.refundRequest.findMany({
    where: { requesterId: userId },
    orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
    include: requestInclude,
  });
  return requests.map(formatReturn);
}

//sales managers also see who asked for the return, who reviewed it, and the card the refund goes back to
const managerInclude = {
  orderItem: {
    include: {
      product: { select: { name: true } },
      order: { select: { cardLast4: true } },
    },
  },
  requester: { select: { id: true, name: true, lastname: true, email: true } },
  resolvedBy: { select: { id: true, name: true, lastname: true } },
};

//a request as the sales manager sees it, with the customer and the reviewer
function formatManagerReturn(request) {
  return {
    ...formatReturn(request),
    cardLast4: request.orderItem.order.cardLast4,
    customer: {
      id: request.requester.id,
      name: `${request.requester.name} ${request.requester.lastname}`,
      email: request.requester.email,
    },
    resolvedBy: request.resolvedBy
      ? {
          id: request.resolvedBy.id,
          name: `${request.resolvedBy.name} ${request.resolvedBy.lastname}`,
        }
      : null,
  };
}

//return requests for the sales manager (requirement 16), pending ones by default
//pending requests are oldest first so none waits forever, reviewed ones show the latest decisions first
async function listReturnRequests(status = 'PENDING') {
  const orderBy =
    status === 'PENDING'
      ? [{ requestedAt: 'asc' }, { id: 'asc' }]
      : [{ resolvedAt: 'desc' }, { id: 'desc' }];
  const requests = await prisma.refundRequest.findMany({
    where: { status },
    orderBy,
    include: managerInclude,
  });
  return requests.map(formatManagerReturn);
}

//a sales manager approves or rejects a pending return request (requirement 16)
//a request is reviewed only once, it never goes back to pending
//approving means the records came back to the store: the copies go back in stock
//and the customer gets back the price they actually paid, discount included, even if the price changed since
//everything happens together in one transaction, or not at all
async function reviewReturnRequest(managerId, requestId, status) {
  const reviewed = await prisma.$transaction(async (tx) => {
    const request = await tx.refundRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        quantity: true,
        orderItem: { select: { productId: true, unitPrice: true } },
      },
    });
    if (!request) {
      throw httpError(404, 'Return request not found');
    }

    const approved = status === 'APPROVED';
    //the money given back is saved with the decision, the mock bank always accepts refunds
    const refundAmount = approved
      ? refundAmountFor(request.orderItem.unitPrice, request.quantity)
      : null;

    //change the status only if the request is still pending, in one step
    //so two managers deciding at the same moment cannot both change it, and stock comes back only once
    const changed = await tx.refundRequest.updateMany({
      where: { id: requestId, status: 'PENDING' },
      data: { status, resolvedAt: new Date(), resolvedById: managerId, refundAmount },
    });
    if (changed.count === 0) {
      const current = await tx.refundRequest.findUnique({
        where: { id: requestId },
        select: { status: true },
      });
      throw httpError(409, `This return request was already reviewed, it is ${current.status}`);
    }

    //the returned copies can be sold again
    if (approved) {
      await tx.product.update({
        where: { id: request.orderItem.productId },
        data: { quantity: { increment: request.quantity } },
      });
    }

    const saved = await tx.refundRequest.findUnique({
      where: { id: requestId },
      include: managerInclude,
    });
    return formatManagerReturn(saved);
  });

  //the customer is emailed only after the decision is saved, so a mail problem never undoes a refund
  if (status === 'APPROVED') {
    reviewed.emailSent = await notifyRefund(reviewed);
  }
  return reviewed;
}

//emails the customer about an approved refund, returns whether it was really sent
//a failed email is logged but does not fail the request, the refund is already saved
async function notifyRefund(refund) {
  try {
    const result = await sendRefundEmail(refund);
    return result.sent;
  } catch (err) {
    console.error(
      `[returns] refund email for request ${refund.id} failed: ${scrubEmails(err.message)}`
    );
    return false;
  }
}

module.exports = {
  createReturnRequest,
  getReturnOptions,
  listMyReturns,
  listReturnRequests,
  reviewReturnRequest,
  refundAmountFor,
  returnDeadline,
  formatStoreDate,
};
