const reportService = require('./report.service');

//GET /api/reports/revenue?from=YYYY-MM-DD&to=YYYY-MM-DD
async function revenue(req, res, next) {
  try {
    const { from, to } = req.query;
    res.status(200).json(await reportService.getRevenueReport({ from, to }));
  } catch (err) {
    next(err);
  }
}

module.exports = { revenue };
