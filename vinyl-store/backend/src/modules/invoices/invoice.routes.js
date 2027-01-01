const express = require('express');
const { authenticate, authorize } = require('../../middlewares/auth');
const validate = require('../../middlewares/validate');
const { getInvoice, downloadInvoice, list } = require('./invoice.controller');

const router = express.Router();

//optional date range, e.g. ?from=2026-12-01&to=2026-12-31, the service checks they are real dates
router.get(
  '/',
  authenticate,
  authorize('PRODUCT_MANAGER', 'SALES_MANAGER'),
  validate({
    query: {
      from: { type: 'string', maxLength: 40 },
      to: { type: 'string', maxLength: 40 },
    },
  }),
  list
);

router.get(
  '/:orderId/pdf',
  authenticate,
  authorize('CUSTOMER'),
  validate({ params: { orderId: { required: true, type: 'integer', min: 1, max: 2147483647 } } }),
  downloadInvoice
);

router.get(
  '/:orderId',
  authenticate,
  authorize('CUSTOMER', 'PRODUCT_MANAGER', 'SALES_MANAGER'),
  validate({
    params: {
      orderId: { required: true, type: 'integer', min: 1, max: 2147483647 },
    },
  }),
  getInvoice
);

module.exports = router;
