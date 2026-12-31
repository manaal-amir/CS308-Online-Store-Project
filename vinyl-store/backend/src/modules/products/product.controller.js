const productService = require('./product.service');

//GET /api/products
async function getProducts(req, res, next) {
  try {
    const { genre, search, sort } = req.query;
    const products = await productService.getProducts({ genre, search, sort });
    res.status(200).json(products);
  } catch (err) {
    next(err);
  }
}

//GET /api/products/:id
async function getProductById(req, res, next) {
  try {
    const product = await productService.getProductById(req.params.id);
    if (!product) {
      const err = new Error('Product not found');
      err.status = 404;
      return next(err);
    }
    res.status(200).json(product);
  } catch (err) {
    next(err);
  }
}

//PATCH /api/products/:id/stock
async function updateStock(req, res, next) {
  try {
    const product = await productService.updateStock(req.params.id, req.body.quantity);
    res.status(200).json(product);
  } catch (err) {
    next(err);
  }
}

//PATCH /api/products/:id/price
async function updatePrice(req, res, next) {
  try {
    const product = await productService.updatePrice(req.params.id, req.body.price);
    res.status(200).json(product);
  } catch (err) {
    next(err);
  }
}

//GET /api/products/options
async function getProductOptions(req, res, next) {
  try {
    const options = await productService.getProductOptions();
    res.status(200).json(options);
  } catch (err) {
    next(err);
  }
}

//POST /api/products
async function createProduct(req, res, next) {
  try {
    const product = await productService.createProduct(req.body);
    res.status(201).json(product);
  } catch (err) {
    next(err);
  }
}

//DELETE /api/products/:id
async function removeProduct(req, res, next) {
  try {
    const result = await productService.removeProduct(req.params.id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    res.status(201).json(await productService.createCategory(req.body.name));
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createCategory,
  getProducts,
  getProductById,
  updateStock,
  updatePrice,
  getProductOptions,
  createProduct,
  removeProduct,
};
