//checks what the refund email says, with a fake mailer so nothing is sent

jest.mock('../src/modules/invoices/invoice.email', () => ({
  sendStoreMail: jest.fn().mockResolvedValue({ sent: true }),
}));
const { sendStoreMail } = require('../src/modules/invoices/invoice.email');
const { sendRefundEmail } = require('../src/modules/returns/refund.email');

const refund = {
  id: 1,
  orderId: 42,
  productName: 'Blue Train',
  quantity: 2,
  refundAmount: 39.9,
  cardLast4: '4242',
  customer: { name: 'Ada Lovelace', email: 'ada@x.com' },
};

beforeEach(() => {
  jest.clearAllMocks();
});

//test 1: the email goes to the customer with the order in the subject
it('sends the email to the customer about their order', async () => {
  await expect(sendRefundEmail(refund)).resolves.toEqual({ sent: true });
  expect(sendStoreMail).toHaveBeenCalledWith(
    expect.objectContaining({
      to: 'ada@x.com',
      subject: 'Your Vinyl Store refund for order #42',
    })
  );
});

//test 2: the email says what was returned, how much comes back and to which card (requirement 16)
it('includes the record, the refunded amount and the card', async () => {
  await sendRefundEmail(refund);
  const { text } = sendStoreMail.mock.calls[0][0];
  expect(text).toContain('Hi Ada Lovelace');
  expect(text).toContain('2 x Blue Train from order #42 was approved');
  expect(text).toContain('Refunded amount: 39.90 TRY');
  expect(text).toContain('card ending in 4242');
});
