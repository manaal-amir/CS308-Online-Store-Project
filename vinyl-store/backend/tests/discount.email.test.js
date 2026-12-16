//checks who gets the discount email and what it says, with a fake database and mailer

jest.mock('../src/config/prisma', () => ({
  wishListItem: { findMany: jest.fn() },
}));
jest.mock('../src/modules/invoices/invoice.email', () => ({
  sendStoreMail: jest.fn(),
}));

const prisma = require('../src/config/prisma');
const { sendStoreMail } = require('../src/modules/invoices/invoice.email');
const { notifyWishListDiscount } = require('../src/modules/wishlist/discount.email');

const ada = { id: 1, name: 'Ada', email: 'ada@x.com' };
const bob = { id: 2, name: 'Bob', email: 'bob@x.com' };

const blueTrain = {
  name: 'Blue Train',
  model: 'Remaster',
  price: '80.00',
  originalPrice: '100.00',
  artist: { name: 'John Coltrane' },
};
const sampler = {
  name: 'Jazz Sampler',
  model: 'Mono',
  price: '35.00',
  originalPrice: '40.00',
  artist: null,
};

const item = (user, product) => ({ wishList: { user }, product });

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  sendStoreMail.mockResolvedValue({ sent: true });
});

afterEach(() => jest.restoreAllMocks());

//test 1: only discounted, visible records from the given ids are looked up
it('looks up wish list items of the discounted records only', async () => {
  prisma.wishListItem.findMany.mockResolvedValue([]);
  await notifyWishListDiscount([5, 6]);
  expect(prisma.wishListItem.findMany.mock.calls[0][0].where).toEqual({
    productId: { in: [5, 6] },
    product: { isHidden: false, originalPrice: { not: null } },
  });
  expect(sendStoreMail).not.toHaveBeenCalled();
});

//test 2: each customer gets one email, even with several discounted records
it('sends one email per customer listing all their discounted records', async () => {
  prisma.wishListItem.findMany.mockResolvedValue([
    item(ada, blueTrain),
    item(bob, blueTrain),
    item(ada, sampler),
  ]);
  const result = await notifyWishListDiscount([5, 6]);

  expect(result).toEqual({ sent: 2, captured: 0, failed: 0 });
  expect(sendStoreMail).toHaveBeenCalledTimes(2);
  const { to, text } = sendStoreMail.mock.calls[0][0];
  expect(to).toBe('ada@x.com');
  expect(text).toContain(
    'Blue Train by John Coltrane (Remaster): 80.00 TRY, was 100.00 TRY (20% off)'
  );
  expect(text).toContain('Jazz Sampler (Mono): 35.00 TRY, was 40.00 TRY (12.5% off)');
  expect(sendStoreMail.mock.calls[1][0].text).not.toContain('Jazz Sampler');
});

//test 3: one failed email does not stop the others
it('keeps going when one email fails', async () => {
  prisma.wishListItem.findMany.mockResolvedValue([item(ada, blueTrain), item(bob, blueTrain)]);
  sendStoreMail.mockRejectedValueOnce(new Error('mailbox full'));
  await expect(notifyWishListDiscount([5])).resolves.toEqual({ sent: 1, captured: 0, failed: 1 });
});

//test 4: without smtp the email is only captured and not counted as sent
it('counts captured emails separately from sent ones', async () => {
  prisma.wishListItem.findMany.mockResolvedValue([item(ada, blueTrain)]);
  sendStoreMail.mockResolvedValue({ sent: false });
  await expect(notifyWishListDiscount([5])).resolves.toEqual({ sent: 0, captured: 1, failed: 0 });
});

//test 5: a database problem is logged instead of failing the discount
it('does not throw when the lookup fails', async () => {
  prisma.wishListItem.findMany.mockRejectedValue(new Error('db down'));
  await expect(notifyWishListDiscount([5])).resolves.toEqual({ sent: 0, captured: 0, failed: 0 });
});
