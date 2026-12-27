const nodemailer = require('nodemailer');

const { INVOICE_EMAIL_MODE, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
const usingSmtp = INVOICE_EMAIL_MODE === 'smtp' || (!INVOICE_EMAIL_MODE && Boolean(SMTP_HOST));

function buildTransport() {
  if (INVOICE_EMAIL_MODE && !['smtp', 'capture'].includes(INVOICE_EMAIL_MODE)) {
    throw new Error('INVOICE_EMAIL_MODE must be smtp or capture');
  }
  if (!usingSmtp) return nodemailer.createTransport({ jsonTransport: true });

  const port = Number(SMTP_PORT || 587);
  if (!SMTP_HOST || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invoice SMTP requires SMTP_HOST and a valid SMTP_PORT');
  }
  if (Boolean(SMTP_USER) !== Boolean(SMTP_PASS)) {
    throw new Error('Set both SMTP_USER and SMTP_PASS for authenticated invoice email');
  }
  if (INVOICE_EMAIL_MODE === 'smtp' && !MAIL_FROM) {
    throw new Error('Set MAIL_FROM to your approved invoice sender address');
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  });
}

const transport = buildTransport();

//the address store emails come from, the same for invoices and refunds
function senderAddress() {
  return MAIL_FROM || (SMTP_USER?.includes('@') ? SMTP_USER : 'invoices@vinylstore.test');
}

async function sendInvoiceEmail(invoice, pdfBuffer) {
  const from = senderAddress();

  const mail = {
    from,
    to: invoice.customer.email,
    subject: `Your Vinyl Store invoice ${invoice.invoiceNumber}`,
    text: `Hi ${invoice.customer.name},\n\nThank you for your order. Your invoice is attached.\n\nTotal: ${Number(invoice.totalAmount).toFixed(2)} TRY`,
    attachments: [{ filename: `${invoice.invoiceNumber}.pdf`, content: pdfBuffer }],
  };

  const info = await transport.sendMail(mail);

  if (usingSmtp) {
    if (!info.accepted?.length) throw new Error('SMTP did not accept the invoice recipient');
    //the invoice number is logged, not the email address, so logs hold no customer data
    console.log(
      `[invoice-email] Sent invoice ${invoice.invoiceNumber} via SMTP (${info.messageId})`
    );
  } else {
    console.log(
      `[invoice-email] NOT SENT — SMTP not configured. Email captured as JSON (invoice ${invoice.invoiceNumber}, PDF ${pdfBuffer.length} bytes).`
    );
  }

  return { sent: usingSmtp, preview: info.message };
}

//sends any other store email (e.g. the refund email) with the same smtp setup and sender as invoices
//returns { sent } like sendInvoiceEmail, sent is false when smtp is not set up and the email is only captured
async function sendStoreMail(mail) {
  const from = senderAddress();
  const info = await transport.sendMail({ from, ...mail });
  if (usingSmtp && !info.accepted?.length) {
    throw new Error('SMTP did not accept the recipient');
  }
  return { sent: usingSmtp };
}

module.exports = { sendInvoiceEmail, sendStoreMail };
