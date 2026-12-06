const express = require('express');
const returnController = require('./returns.controller');
const { authenticate, authorize } = require('../../middlewares/auth');
const validate = require('../../middlewares/validate');

//routes under /api/returns, customers ask to return delivered records here (requirement 16)
const router = express.Router();

//largest number a postgres Int column can hold, bigger ids would crash the query
const MAX_INT = 2147483647;

//every return route needs a logged in user, the role is checked per route
router.use(authenticate);

const customerOnly = authorize('CUSTOMER');

//the customer picks one record from a delivered order and how many copies to send back
//the reason is optional, the sales manager sees it when reviewing the request
const createRules = {
  body: {
    orderItemId: { required: true, type: 'integer', min: 1, max: MAX_INT },
    quantity: { required: true, type: 'integer', min: 1, max: MAX_INT },
    reason: { type: 'string', maxLength: 500 },
  },
};

router.post('/', customerOnly, validate(createRules), returnController.create);
router.get('/mine', customerOnly, returnController.listMine);

module.exports = router;
