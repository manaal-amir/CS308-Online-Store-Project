const returnService = require('./returns.service');

//reads the request, calls the service, and sends the result
//errors go to next(err) so the error handler formats them

//POST /api/returns
async function create(req, res, next) {
  try {
    //the ids and quantity are already numbers and reason is trimmed, the validate middleware did it
    const { orderItemId, quantity, reason } = req.body;
    const request = await returnService.createReturnRequest(req.user.id, {
      orderItemId,
      quantity,
      reason,
    });
    res.status(201).json(request);
  } catch (err) {
    next(err);
  }
}

//GET /api/returns/mine
async function listMine(req, res, next) {
  try {
    const requests = await returnService.listMyReturns(req.user.id);
    res.status(200).json(requests);
  } catch (err) {
    next(err);
  }
}

module.exports = { create, listMine };
