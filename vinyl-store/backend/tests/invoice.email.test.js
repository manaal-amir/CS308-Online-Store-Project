jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

const invoice = { invoiceNumber: 'INV-1', totalAmount: 100, customer: {
  email: 'customer@example.test', name: 'Customer',
} };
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
  expect(nodemailer.createTransport).toHaveBeenCalledWith(mode === 'smtp'
    ? expect.objectContaining({ host: process.env.SMTP_HOST, port: 587 })
    : { jsonTransport: true });
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
    to: invoice.customer.email,
    attachments: [{ filename: 'INV-1.pdf', content: pdf }],
  }));
});
