const express = require('express');
const discountController = require('./discount.controller');
const { authenticate, authorize } = require('../../middlewares/auth');
const validate = require('../../middlewares/validate');

//routes under /api/discounts, only sales managers can set discounts (requirement 11)
const router = express.Router();

//largest number a postgres Int column can hold, bigger ids would crash the query
const MAX_INT = 2147483647;

//rate is a percentage, 100 is not allowed because the record would be free
const createRules = {
  body: {
    rate: { required: true, type: 'number', min: 0.01, max: 99, maxDecimals: 2 },
  },
};

//validate() has no list type, so the list of records is checked here
function checkProductIds(req, res, next) {
  const ids = req.body?.productIds;
  const valid =
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.every((id) => Number.isInteger(id) && id >= 1 && id <= MAX_INT);

  if (!valid) {
    const err = new Error('productIds must be a non-empty list of product ids');
    err.status = 400;
    return next(err);
  }
  next();
}

router.use(authenticate, authorize('SALES_MANAGER'));

router.post('/', validate(createRules), checkProductIds, discountController.create);

module.exports = router;
