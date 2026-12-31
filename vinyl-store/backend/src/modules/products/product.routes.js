const express = require('express');
const productController = require('./product.controller');
const validate = require('../../middlewares/validate');
const { authenticate, authorize } = require('../../middlewares/auth');

const router = express.Router();

const idRule = {
  params: {
    id: { required: true, type: 'integer', min: 1, max: 2147483647 },
  },
};

const listRules = {
  query: {
    genre: { type: 'string', maxLength: 100 },
    search: { type: 'string', maxLength: 200 },
    sort: {
      type: 'string',
      enum: ['price_asc', 'price_desc', 'newest', 'featured', 'popularity'],
    },
  },
};

//quantity is the new total stock, 0 means sold out (requirement 12)
const stockRules = {
  ...idRule,
  body: {
    quantity: { required: true, type: 'integer', min: 0, max: 2147483647 },
  },
};

//same limits as the price of a new record: above 0, at most 2 decimals
const priceRules = {
  ...idRule,
  body: {
    price: { required: true, type: 'number', min: 0.01, max: 99999999.99, maxDecimals: 2 },
  },
};

//biggest number an Int column in the database can store
const MAX_INT = 2147483647;

//a new record from the catalogue form (requirements 9, 11, 12)
//cost is optional, an empty cost is saved as null and checkout then uses half the price
const createRules = {
  body: {
    name: { required: true, type: 'string', maxLength: 200 },
    model: { required: true, type: 'string', maxLength: 100 },
    serialNumber: { required: true, type: 'string', maxLength: 100 },
    distributor: { required: true, type: 'string', maxLength: 200 },
    warrantyStatus: { required: true, type: 'string', maxLength: 200 },
    description: { required: true, type: 'string', maxLength: 5000, multiline: true },
    quantity: { required: true, type: 'integer', min: 0, max: MAX_INT },
    price: { required: true, type: 'number', min: 0.01, max: 99999999.99, maxDecimals: 2 },
    categoryId: { required: true, type: 'integer', min: 1, max: MAX_INT },
    artistId: { type: 'integer', min: 1, max: MAX_INT },
    genreId: { type: 'integer', min: 1, max: MAX_INT },
    cost: { type: 'number', min: 0, max: 99999999.99, maxDecimals: 2 },
    //only web links, so a value like javascript:... can never end up in an <img> or link
    imageUrl: {
      type: 'string',
      maxLength: 2048,
      pattern: /^https?:\/\/\S+$/i,
      patternMessage: 'imageUrl must start with http:// or https://',
    },
  },
};

//The storefront catalog is public; write operations require separate authorization.
router.get('/', validate(listRules), productController.getProducts);

//dropdown choices for the catalogue form, only for product managers
//it must stay above /:id, or "options" would be read as a product id
router.get(
  '/options',
  authenticate,
  authorize('PRODUCT_MANAGER'),
  productController.getProductOptions
);

router.get(
  '/:id',
  (req, res, next) => {
    const id = Number(req.params.id);
    if (!/^\d+$/.test(req.params.id) || id < 1 || id > MAX_INT) {
      return res.status(404).json({ error: 'Product not found' });
    }
    req.params.id = id;
    next();
  },
  productController.getProductById
);

router.post(
  '/categories',
  authenticate,
  authorize('PRODUCT_MANAGER'),
  validate({ body: { name: { required: true, type: 'string', maxLength: 100 } } }),
  productController.createCategory
);

//only product managers can add records, the auth is on this route only so the catalog stays public
router.post(
  '/',
  authenticate,
  authorize('PRODUCT_MANAGER'),
  validate(createRules),
  productController.createProduct
);

//only product managers can change stock, the auth is on this route only so the catalog stays public
router.patch(
  '/:id/stock',
  authenticate,
  authorize('PRODUCT_MANAGER'),
  validate(stockRules),
  productController.updateStock
);

//only sales managers can set prices (requirement 11)
router.patch(
  '/:id/price',
  authenticate,
  authorize('SALES_MANAGER'),
  validate(priceRules),
  productController.updatePrice
);

//only product managers can remove records, the auth is on this route only so the catalog stays public
//the record is hidden, not deleted, so order history still shows it (requirement 12)
router.delete(
  '/:id',
  authenticate,
  authorize('PRODUCT_MANAGER'),
  validate(idRule),
  productController.removeProduct
);

module.exports = router;
