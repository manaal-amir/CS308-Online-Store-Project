jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

const invoice = {
  invoiceNumber: 'INV-1',
  totalAmount: 100,
  customer: {
    email: 'customer@example.test',
    name: 'Customer',
  },
};
const pdf = Buffer.from('%PDF');
const originalEnv = process.env;

beforeEach(() => {
  jest.resetModules();
  process.env = {
    ...originalEnv,
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_USER: 'sender@example.test',
    SMTP_PASS: 'test-password',
    MAIL_FROM: 'sender@example.test',
  };
});

afterEach(() => {
  process.env = originalEnv;
  jest.restoreAllMocks();
});

test.each(['smtp', 'capture'])('attaches the invoice PDF in %s mode', async (mode) => {
  process.env.INVOICE_EMAIL_MODE = mode;
  const nodemailer = require('nodemailer');
  const sendMail = jest.fn().mockResolvedValue({ accepted: [invoice.customer.email] });
  nodemailer.createTransport.mockReturnValue({ sendMail });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  const { sendInvoiceEmail } = require('../src/modules/invoices/invoice.email');

  await expect(sendInvoiceEmail(invoice, pdf)).resolves.toMatchObject({ sent: mode === 'smtp' });
  expect(nodemailer.createTransport).toHaveBeenCalledWith(
    mode === 'smtp'
      ? expect.objectContaining({ host: process.env.SMTP_HOST, port: 587 })
      : { jsonTransport: true }
  );
  expect(sendMail).toHaveBeenCalledWith(
    expect.objectContaining({
      to: invoice.customer.email,
      attachments: [{ filename: 'INV-1.pdf', content: pdf }],
    })
  );
});

test('sends other store emails with the same sender and smtp setup', async () => {
  process.env.INVOICE_EMAIL_MODE = 'smtp';
  const nodemailer = require('nodemailer');
  const sendMail = jest.fn().mockResolvedValue({ accepted: ['customer@example.test'] });
  nodemailer.createTransport.mockReturnValue({ sendMail });
  const { sendStoreMail } = require('../src/modules/invoices/invoice.email');

  await expect(
    sendStoreMail({ to: 'customer@example.test', subject: 'Refund', text: 'Approved' })
  ).resolves.toEqual({ sent: true });
  expect(sendMail).toHaveBeenCalledWith({
    from: 'sender@example.test',
    to: 'customer@example.test',
    subject: 'Refund',
    text: 'Approved',
  });
});

test('fails a store email that smtp does not accept', async () => {
  process.env.INVOICE_EMAIL_MODE = 'smtp';
  const nodemailer = require('nodemailer');
  nodemailer.createTransport.mockReturnValue({
    sendMail: jest.fn().mockResolvedValue({ accepted: [] }),
  });
  const { sendStoreMail } = require('../src/modules/invoices/invoice.email');

  await expect(sendStoreMail({ to: 'x@example.test' })).rejects.toThrow(
    'SMTP did not accept the recipient'
  );
});
