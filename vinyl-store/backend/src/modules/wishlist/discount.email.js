const prisma = require('../../config/prisma');
const { sendStoreMail } = require('../invoices/invoice.email');
const { scrubEmails } = require('../../utils/scrubLog');

//how many percent cheaper the record is now, with at most one decimal (e.g. 12.5)
function discountPercent(product) {
  const percent = (1 - Number(product.price) / Number(product.originalPrice)) * 100;
  return Math.round(percent * 10) / 10;
}

//one line of the email, e.g. "- Blue Train by John Coltrane (Remaster): 80.00 TRY, was 100.00 TRY (20% off)"
function productLine(product) {
  const artist = product.artist ? ` by ${product.artist.name}` : '';
  const price = Number(product.price).toFixed(2);
  const oldPrice = Number(product.originalPrice).toFixed(2);
  return `- ${product.name}${artist} (${product.model}): ${price} TRY, was ${oldPrice} TRY (${discountPercent(product)}% off)`;
}

//finds who has one of these records in their wish list, grouped so each customer appears once
async function findRecipients(productIds) {
  const items = await prisma.wishListItem.findMany({
    where: {
      productId: { in: productIds },
      //originalPrice is only set while a discount is active, removed records are not advertised
      product: { isHidden: false, originalPrice: { not: null } },
    },
    select: {
      wishList: { select: { user: { select: { id: true, name: true, email: true } } } },
      product: {
        select: {
          name: true,
          model: true,
          price: true,
          originalPrice: true,
          artist: { select: { name: true } },
        },
      },
    },
    orderBy: { productId: 'asc' },
  });

  const recipients = new Map();
  for (const { wishList, product } of items) {
    const { user } = wishList;
    if (!recipients.has(user.id)) {
      recipients.set(user.id, { user, products: [] });
    }
    recipients.get(user.id).products.push(product);
  }
  return [...recipients.values()];
}

//emails every customer who has a discounted record in their wish list (requirement 11)
//call it after the new prices are saved, with the ids of the records that were just discounted
//a customer with several of them gets one email that lists them all
//it never throws, so a mail problem can't undo or fail a discount that is already saved
async function notifyWishListDiscount(productIds) {
  const result = { sent: 0, captured: 0, failed: 0 };

  let recipients;
  try {
    recipients = await findRecipients(productIds);
  } catch (err) {
    console.error(`[discount-email] could not look up wish lists: ${scrubEmails(err.message)}`);
    return result;
  }

  //one at a time, so a test smtp server is not flooded
  for (const { user, products } of recipients) {
    try {
      const { sent } = await sendStoreMail({
        to: user.email,
        subject: 'A record on your Vinyl Store wish list is on sale',
        text:
          `Hi ${user.name},\n\n` +
          'Good news, the price dropped on your wish list:\n\n' +
          `${products.map(productLine).join('\n')}\n\n` +
          'Thank you for shopping with Vinyl Store.',
      });
      if (sent) {
        result.sent += 1;
      } else {
        result.captured += 1;
        console.log(`[discount-email] NOT SENT, SMTP not configured (user ${user.id})`);
      }
    } catch (err) {
      result.failed += 1;
      console.error(
        `[discount-email] email to user ${user.id} failed: ${scrubEmails(err.message)}`
      );
    }
  }

  return result;
}

module.exports = { notifyWishListDiscount };
