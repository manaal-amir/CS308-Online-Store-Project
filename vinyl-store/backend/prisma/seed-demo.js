//extra data for the final demo: a discount, sales on different dates, a pending return and a chat
//running the seed again does not duplicate anything, it moves the demo sales back to "days ago"
//counted from today, so the recent orders are still inside the 30-day return window

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(Date.now() - days * DAY_MS);

const DISCOUNT = { serialNumber: 'VS-LP-018', rate: 20 };

//delivered orders of the test customer, items are [serial number, quantity]
//the key makes the invoice number, which is how a second run finds the same order again
const SALES = [
  {
    key: '01',
    days: 82,
    items: [
      ['VS-LP-015', 1],
      ['VS-AC-001', 1],
    ],
  },
  { key: '02', days: 64, items: [['VS-TT-001', 1]] },
  { key: '03', days: 49, items: [['VS-LP-011', 2]] },
  {
    key: '04',
    days: 37,
    items: [
      ['VS-LP-034', 1],
      ['VS-AC-002', 2],
    ],
  },
  { key: '05', days: 23, items: [['VS-LP-005', 1]] },
  { key: '06', days: 12, items: [['VS-LP-017', 2]] },
  {
    key: '07',
    days: 6,
    items: [
      ['VS-LP-032', 1],
      ['VS-LP-033', 1],
    ],
  },
  { key: '08', days: 2, items: [['VS-TT-002', 1]] },
];

//the order the pending return request is made on
const RETURN_SALE_KEY = '06';

const invoiceNumberFor = (key) => `INV-DEMO-${key}`;

//a discounted record on the customer's wish list (requirement 11)
async function seedDiscountedWish(prisma, customer) {
  const product = await prisma.product.findUniqueOrThrow({
    where: { serialNumber: DISCOUNT.serialNumber },
  });

  //originalPrice is only set while a discount is active, so it is not discounted twice
  if (product.originalPrice === null) {
    const price = Math.round(Number(product.price) * (100 - DISCOUNT.rate)) / 100;
    await prisma.product.update({
      where: { id: product.id },
      data: {
        originalPrice: product.price,
        price,
        discounts: { create: { rate: DISCOUNT.rate } },
      },
    });
  }

  const wishList = await prisma.wishList.upsert({
    where: { userId: customer.id },
    update: {},
    create: { userId: customer.id },
  });
  await prisma.wishListItem.upsert({
    where: { wishListId_productId: { wishListId: wishList.id, productId: product.id } },
    update: {},
    create: { wishListId: wishList.id, productId: product.id },
  });
}

//one paid and delivered order with its payment and invoice, all dated `days` ago
async function seedSale(prisma, customer, sale) {
  const date = daysAgo(sale.days);
  const invoiceNumber = invoiceNumberFor(sale.key);

  const invoice = await prisma.invoice.findUnique({ where: { invoiceNumber } });
  if (invoice) {
    await prisma.order.update({
      where: { id: invoice.orderId },
      data: {
        createdAt: date,
        updatedAt: date,
        payment: { update: { createdAt: date } },
        invoice: { update: { issuedAt: date } },
      },
    });
    return;
  }

  const items = [];
  let totalCents = 0;
  for (const [serialNumber, quantity] of sale.items) {
    const product = await prisma.product.findUniqueOrThrow({ where: { serialNumber } });
    //these are past sales, so they use the price from before any discount
    const unitPrice = Number(product.originalPrice ?? product.price);
    const unitCost = product.cost === null ? unitPrice / 2 : Number(product.cost);
    items.push({ productId: product.id, quantity, unitPrice, unitCost });
    totalCents += Math.round(unitPrice * 100) * quantity;
  }
  const total = totalCents / 100;

  await prisma.order.create({
    data: {
      userId: customer.id,
      status: 'DELIVERED',
      totalPrice: total,
      deliveryAddress: customer.homeAddress,
      cardLast4: '4242',
      createdAt: date,
      updatedAt: date,
      items: { create: items },
      payment: {
        create: {
          amount: total,
          status: 'SUCCESSFUL',
          bankRef: `SEED-${sale.key}`,
          createdAt: date,
        },
      },
      invoice: { create: { invoiceNumber, totalAmount: total, issuedAt: date } },
    },
  });
}

//a return waiting for the sales manager (requirement 16)
//one of two copies, so after it is approved in a rehearsal the next run can ask for the other one
async function seedPendingReturn(prisma, customer) {
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { invoiceNumber: invoiceNumberFor(RETURN_SALE_KEY) },
    include: { order: { include: { items: { include: { RefundRequests: true } } } } },
  });
  const item = invoice.order.items[0];

  const requested = item.RefundRequests.reduce((sum, request) => sum + request.quantity, 0);
  const waiting = item.RefundRequests.some((request) => request.status === 'PENDING');
  if (waiting || requested >= item.quantity) return;

  await prisma.refundRequest.create({
    data: {
      orderItemId: item.id,
      requesterId: customer.id,
      quantity: 1,
      reason: 'I received this record twice as a gift.',
    },
  });
}

//a chat between the customer and the support agent that is still open (requirement 13)
async function seedActiveChat(prisma, customer, agent) {
  const open = await prisma.chatConversation.findFirst({
    where: { customerId: customer.id, status: { in: ['WAITING', 'ACTIVE'] } },
  });

  if (open) {
    if (open.status === 'WAITING') {
      await prisma.chatConversation.update({
        where: { id: open.id },
        data: { status: 'ACTIVE', agentId: agent.id },
      });
    }
    return;
  }

  const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60 * 1000);
  const fromCustomer = { senderType: 'CUSTOMER', senderId: customer.id };
  const fromAgent = { senderType: 'AGENT', senderId: agent.id };

  await prisma.chatConversation.create({
    data: {
      status: 'ACTIVE',
      customerId: customer.id,
      agentId: agent.id,
      createdAt: minutesAgo(10),
      messages: {
        create: [
          {
            ...fromCustomer,
            content: 'Hi, can I still return a record I got last week?',
            createdAt: minutesAgo(9),
          },
          {
            ...fromAgent,
            content: 'Hello! Yes, you have 30 days from the purchase date.',
            createdAt: minutesAgo(8),
          },
          { ...fromCustomer, content: 'Great, I just sent the request.', createdAt: minutesAgo(6) },
        ],
      },
    },
  });
}

//uses the test accounts and records that seed.js creates first
async function seedDemoData(prisma) {
  const customer = await prisma.user.findUniqueOrThrow({
    where: { email: 'customer@vinylstore.test' },
  });
  const agent = await prisma.user.findUniqueOrThrow({
    where: { email: 'support@vinylstore.test' },
  });

  //sales before the discount, so a fresh database records them at the normal prices
  for (const sale of SALES) {
    await seedSale(prisma, customer, sale);
  }
  await seedDiscountedWish(prisma, customer);
  await seedPendingReturn(prisma, customer);
  await seedActiveChat(prisma, customer, agent);

  console.log('Seeded demo data: discount, sales history, pending return and active chat');
}

module.exports = { seedDemoData };
