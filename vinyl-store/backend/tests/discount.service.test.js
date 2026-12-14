//checks how new prices are worked out and who gets told, with a fake database and mailer

jest.mock('../src/config/prisma', () => ({ $transaction: jest.fn() }));
jest.mock('../src/modules/wishlist/discount.email', () => ({
  notifyWishListDiscount: jest.fn(),
}));

const prisma = require('../src/config/prisma');
const { notifyWishListDiscount } = require('../src/modules/wishlist/discount.email');
const { applyDiscount } = require('../src/modules/discounts/discount.service');

const tx = {
  product: { findMany: jest.fn(), update: jest.fn() },
  discount: { create: jest.fn() },
};

const record = (id, price, originalPrice = null) => ({
  id,
  name: `Record ${id}`,
  price,
  originalPrice,
});

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((work) => work(tx));
  tx.discount.create.mockResolvedValue({ id: 9 });
  notifyWishListDiscount.mockResolvedValue({ sent: 1, captured: 0, failed: 0 });
});

//test 1: the new price is calculated and the old one is kept
it('saves the discounted price and keeps the original', async () => {
  tx.product.findMany.mockResolvedValue([record(1, '100.00')]);
  const result = await applyDiscount(20, [1]);

  expect(tx.product.update).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: 1 },
      data: { originalPrice: 100, price: 80, discounts: { set: [{ id: 9 }] } },
    })
  );
  expect(result).toEqual({
    discountId: 9,
    rate: 20,
    products: [{ id: 1, name: 'Record 1', originalPrice: 100, price: 80 }],
    emails: { sent: 1, captured: 0, failed: 0 },
  });
});

//test 2: prices are rounded to whole cents
it('rounds the new price to 2 decimals', async () => {
  tx.product.findMany.mockResolvedValue([record(1, '19.99')]);
  const { products } = await applyDiscount(12.5, [1]);
  expect(products[0].price).toBe(17.49);
});

//test 3: a second discount replaces the first one
it('does not stack discounts', async () => {
  tx.product.findMany.mockResolvedValue([record(1, '80.00', '100.00')]);
  const { products } = await applyDiscount(30, [1]);
  expect(products[0]).toMatchObject({ originalPrice: 100, price: 70 });
  expect(notifyWishListDiscount).toHaveBeenCalledWith([1]);
});

//test 4: only records that got cheaper are announced
it('emails only about records whose price went down', async () => {
  tx.product.findMany.mockResolvedValue([record(1, '100.00'), record(2, '50.00', '100.00')]);
  await applyDiscount(20, [1, 2]);
  expect(notifyWishListDiscount).toHaveBeenCalledWith([1]);
});

//test 5: applying the same discount again sends nothing
it('sends no email when no price goes down', async () => {
  tx.product.findMany.mockResolvedValue([record(1, '80.00', '100.00')]);
  const { emails } = await applyDiscount(20, [1]);
  expect(notifyWishListDiscount).not.toHaveBeenCalled();
  expect(emails).toEqual({ sent: 0, captured: 0, failed: 0 });
});

//test 6: an unknown or removed record stops the whole request
it('changes nothing when a record is not found', async () => {
  tx.product.findMany.mockResolvedValue([record(1, '100.00')]);
  await expect(applyDiscount(20, [1, 99])).rejects.toMatchObject({
    status: 404,
    message: 'Product not found: 99',
  });
  expect(tx.discount.create).not.toHaveBeenCalled();
  expect(tx.product.update).not.toHaveBeenCalled();
  expect(notifyWishListDiscount).not.toHaveBeenCalled();
});
