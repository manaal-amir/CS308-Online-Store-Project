const express = require('express');
const reportController = require('./report.controller');
const { authenticate, authorize } = require('../../middlewares/auth');
const validate = require('../../middlewares/validate');

//routes under /api/reports, only for sales managers (requirement 11)
const router = express.Router();

router.use(authenticate, authorize('SALES_MANAGER'));

//the service checks that both values are real dates and in the right order
const rangeRules = {
  query: {
    from: { required: true, type: 'string', maxLength: 40 },
    to: { required: true, type: 'string', maxLength: 40 },
  },
};

router.get('/revenue', validate(rangeRules), reportController.revenue);

module.exports = router;
