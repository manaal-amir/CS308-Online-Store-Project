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

//GET /api/returns/options/:orderId
async function options(req, res, next) {
  try {
    //req.params.orderId is already a number, the validate middleware converted it
    const result = await returnService.getReturnOptions(req.user.id, req.params.orderId);
    res.status(200).json(result);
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

//GET /api/returns?status=PENDING
async function list(req, res, next) {
  try {
    //status is already one of the allowed values, validate checked it, pending if it is missing
    const requests = await returnService.listReturnRequests(req.query.status || 'PENDING');
    res.status(200).json(requests);
  } catch (err) {
    next(err);
  }
}

//PATCH /api/returns/:id
async function review(req, res, next) {
  try {
    //req.params.id is already a number and status is APPROVED or REJECTED, validate checked them
    const request = await returnService.reviewReturnRequest(
      req.user.id,
      req.params.id,
      req.body.status
    );
    res.status(200).json(request);
  } catch (err) {
    next(err);
  }
}

module.exports = { create, options, listMine, list, review };
