const express = require('express');
const returnController = require('./returns.controller');
const { authenticate, authorize } = require('../../middlewares/auth');
const validate = require('../../middlewares/validate');

//routes under /api/returns (requirement 16)
//customers ask to return delivered records, and sales managers approve or reject the requests
const router = express.Router();

//largest number a postgres Int column can hold, bigger ids would crash the query
const MAX_INT = 2147483647;

//every return route needs a logged in user, the role is checked per route
router.use(authenticate);

const customerOnly = authorize('CUSTOMER');
const salesManagerOnly = authorize('SALES_MANAGER');

//the customer picks one record from a delivered order and how many copies to send back
//the reason is optional, the sales manager sees it when reviewing the request
const createRules = {
  body: {
    orderItemId: { required: true, type: 'integer', min: 1, max: MAX_INT },
    quantity: { required: true, type: 'integer', min: 1, max: MAX_INT },
    reason: { type: 'string', maxLength: 500, multiline: true },
  },
};

//an order id in the url, e.g. /api/returns/options/42
const optionsRules = {
  params: { orderId: { required: true, type: 'integer', min: 1, max: MAX_INT } },
};

//the sales manager filters the list by status, pending if it is missing
const listRules = {
  query: { status: { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED'] } },
};

//a sales manager can only approve or reject, a request never goes back to pending
const reviewRules = {
  params: { id: { required: true, type: 'integer', min: 1, max: MAX_INT } },
  body: { status: { required: true, type: 'string', enum: ['APPROVED', 'REJECTED'] } },
};

router.post('/', customerOnly, validate(createRules), returnController.create);
router.get('/mine', customerOnly, returnController.listMine);
//what can still be returned from one order, for the Return button on the order pages
router.get('/options/:orderId', customerOnly, validate(optionsRules), returnController.options);

//sales managers review the requests (requirement 16)
router.get('/', salesManagerOnly, validate(listRules), returnController.list);
router.patch('/:id', salesManagerOnly, validate(reviewRules), returnController.review);

module.exports = router;
