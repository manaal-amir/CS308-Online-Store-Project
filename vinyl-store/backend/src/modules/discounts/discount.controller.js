const discountService = require('./discount.service');

//POST /api/discounts
async function create(req, res, next) {
  try {
    //the same id sent twice counts once
    const productIds = [...new Set(req.body.productIds)];
    const result = await discountService.applyDiscount(req.body.rate, productIds);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = { create };
