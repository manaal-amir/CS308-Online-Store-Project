const prisma = require('../../config/prisma');
const { notifyWishListDiscount } = require('../wishlist/discount.email');

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

//prices have 2 decimals, so the maths is done in whole cents to avoid float errors
function toCents(price) {
  return Math.round(Number(price) * 100);
}

//price after taking `rate` percent off, never below 0.01
function discountedPrice(originalPrice, rate) {
  const cents = Math.round((toCents(originalPrice) * (100 - rate)) / 100);
  return Math.max(cents, 1) / 100;
}

//sets a discount on the selected records and works out the new prices (requirement 11)
//the price before the discount is kept in originalPrice, so the discount can be removed later
//all records change together: if one id is wrong, none of them is discounted
async function applyDiscount(rate, productIds) {
  const { discountId, products, cheaperIds } = await prisma.$transaction(async (tx) => {
    const found = await tx.product.findMany({
      where: { id: { in: productIds }, isHidden: false },
      select: { id: true, name: true, price: true, originalPrice: true },
      orderBy: { id: 'asc' },
    });

    const foundIds = new Set(found.map((product) => product.id));
    const missing = productIds.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      throw httpError(404, `Product not found: ${missing.join(', ')}`);
    }

    const discount = await tx.discount.create({ data: { rate }, select: { id: true } });

    const updated = [];
    const cheaper = [];
    for (const product of found) {
      //a record that is already discounted starts again from its original price,
      //so discounts never stack on top of each other
      const originalPrice = Number(product.originalPrice ?? product.price);
      const price = discountedPrice(originalPrice, rate);

      await tx.product.update({
        where: { id: product.id },
        //set replaces any earlier discount, so a record only has its current one
        data: { originalPrice, price, discounts: { set: [{ id: discount.id }] } },
        select: { id: true },
      });

      updated.push({ id: product.id, name: product.name, originalPrice, price });
      if (toCents(price) < toCents(product.price)) {
        cheaper.push(product.id);
      }
    }

    return { discountId: discount.id, products: updated, cheaperIds: cheaper };
  });

  //emails go out only after the new prices are saved, and only for records that got cheaper,
  //so applying the same or a smaller discount again does not announce a price drop
  const emails = cheaperIds.length
    ? await notifyWishListDiscount(cheaperIds)
    : { sent: 0, captured: 0, failed: 0 };

  return { discountId, rate, products, emails };
}

module.exports = { applyDiscount };
