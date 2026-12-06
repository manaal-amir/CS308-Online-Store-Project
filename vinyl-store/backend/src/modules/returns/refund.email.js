const { sendStoreMail } = require('../invoices/invoice.email');

//tells the customer their refund was approved and how much they get back (requirement 16)
//the refund is the price they paid, discount included, back to the card they paid with
async function sendRefundEmail(refund) {
  const amount = refund.refundAmount.toFixed(2);
  return sendStoreMail({
    to: refund.customer.email,
    subject: `Your Vinyl Store refund for order #${refund.orderId}`,
    text:
      `Hi ${refund.customer.name},\n\n` +
      `Your return of ${refund.quantity} x ${refund.productName} from order #${refund.orderId} was approved.\n\n` +
      `Refunded amount: ${amount} TRY, back to the card ending in ${refund.cardLast4}.\n\n` +
      'Thank you for shopping with Vinyl Store.',
  });
}

module.exports = { sendRefundEmail };
