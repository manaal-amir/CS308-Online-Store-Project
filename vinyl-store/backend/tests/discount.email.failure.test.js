jest.mock('../src/config/prisma', () => ({
  wishListItem: { findMany: jest.fn() },
}));
jest.mock('../src/modules/invoices/invoice.email', () => ({
  sendStoreMail: jest.fn(),
}));

const { sendStoreMail } = require('../src/modules/invoices/invoice.email');
const prisma = require('../src/config/prisma');
const { notifyWishListDiscount } = require('../src/modules/wishlist/discount.email');

describe('discount email failure log', () => {
  it('does not write the customer email into the error log', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    prisma.wishListItem.findMany.mockResolvedValue([
      {
        wishList: { user: { id: 7, name: 'Test', email: 'customer@vinylstore.test' } },
        product: {
          name: 'L.A. Woman',
          model: 'LP',
          price: '100',
          originalPrice: '200',
          artist: { name: 'The Doors' },
        },
      },
    ]);
    sendStoreMail.mockRejectedValue(
      new Error('550 <customer@vinylstore.test>: Recipient rejected')
    );
    await notifyWishListDiscount([1]);
    const logged = log.mock.calls.flat().join(' ');
    expect(logged).not.toContain('customer@vinylstore.test');
    expect(logged).toContain('[email]');
    log.mockRestore();
  });
});
