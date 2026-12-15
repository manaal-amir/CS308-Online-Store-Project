//checks against the real database that the stored columns are unreadable (docker must be running)
require('dotenv').config();

//skip these tests where there is no database
const describeIfDb = process.env.DATABASE_URL ? describe : describe.skip;

jest.setTimeout(20000);

describeIfDb('encryption at rest with the real database', () => {
  const { PrismaClient } = require('@prisma/client');
  const { isEncrypted } = require('../src/config/encryption');
  let prisma;
  //a plain client shows what is really in the table
  let raw;
  let userId;

  beforeAll(() => {
    prisma = require('../src/config/prisma');
    raw = new PrismaClient();
  });

  afterAll(async () => {
    if (userId) {
      await prisma.order.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } });
    }
    await prisma.$disconnect();
    await raw.$disconnect();
  });

  it('stores card and address fields encrypted and reads them back as text', async () => {
    const created = await prisma.user.create({
      data: {
        name: 'Encryption',
        lastname: 'Test',
        email: `encryption-test-${Date.now()}@x.com`,
        passwordHash: 'x',
        taxId: '12345678901',
        homeAddress: 'Secret St 1',
        orders: {
          create: {
            totalPrice: 10,
            deliveryAddress: 'Secret St 1',
            cardLast4: '4242',
            paymentRef: 'MOCK-1',
            payment: { create: { amount: 10, bankRef: 'MOCK-1' } },
          },
        },
      },
      include: { orders: { include: { payment: true } } },
    });
    userId = created.id;

    expect(created.homeAddress).toBe('Secret St 1');
    expect(created.orders[0].cardLast4).toBe('4242');
    expect(created.orders[0].payment.bankRef).toBe('MOCK-1');

    const stored = await raw.user.findUnique({
      where: { id: userId },
      include: { orders: { include: { payment: true } } },
    });
    const [order] = stored.orders;
    for (const value of [
      stored.taxId,
      stored.homeAddress,
      order.cardLast4,
      order.paymentRef,
      order.deliveryAddress,
      order.payment.bankRef,
    ]) {
      expect(isEncrypted(value)).toBe(true);
    }
  });
});
