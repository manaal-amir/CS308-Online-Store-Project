//shared values and helpers for the e2e tests
const API_URL = process.env.E2E_BACKEND_URL || 'http://localhost:3000';

//seeded test accounts (backend/prisma/seed.js)
const CUSTOMER = { email: 'customer@vinylstore.test', password: 'Test1234!' };
const PRODUCT_MANAGER = { email: 'product@vinylstore.test', password: 'Test1234!' };

//the record used by the comment test; the seed usually gives the customer a delivered order of it,
//and ensureDeliveredOrder creates one if it is missing
const DELIVERED_RECORD = 'L.A. Woman';

//a mock card that passes the checkout form validation
const TEST_CARD = {
  holder: 'Test Customer',
  number: '4242 4242 4242 4242',
  month: '12',
  year: String(new Date().getFullYear() + 2),
  cvv: '123',
};

async function getProducts(request) {
  const response = await request.get(`${API_URL}/api/products`);
  if (!response.ok()) throw new Error(`GET /api/products failed (${response.status()})`);
  return response.json();
}

//first product with at least `min` copies in stock and a name that is unique in the catalogue
async function findInStockProduct(request, min = 2) {
  const products = await getProducts(request);
  const product = products.find(
    (p) => Number(p.quantity) >= min && products.filter((o) => o.name === p.name).length === 1,
  );
  if (!product) throw new Error(`No product with at least ${min} copies in stock. Re-seed or restock the database.`);
  return product;
}

async function findOutOfStockProduct(request) {
  const products = await getProducts(request);
  const product = products.find((p) => Number(p.quantity) === 0);
  if (!product) throw new Error('No out-of-stock product in the database. The seed normally has some (e.g. "Hello, Dolly!").');
  return product;
}

async function getStock(request, productId) {
  const response = await request.get(`${API_URL}/api/products/${productId}`);
  if (!response.ok()) throw new Error(`GET /api/products/${productId} failed (${response.status()})`);
  return Number((await response.json()).quantity);
}

async function apiLogin(request, user = CUSTOMER) {
  const response = await request.post(`${API_URL}/api/auth/login`, { data: user });
  if (!response.ok()) throw new Error(`Login as ${user.email} failed (${response.status()})`);
  return (await response.json()).token;
}

//empties the customer's saved cart so leftovers from an earlier run do not affect the test
async function clearServerCart(request, user = CUSTOMER) {
  const token = await apiLogin(request, user);
  const headers = { Authorization: `Bearer ${token}` };
  const cart = await (await request.get(`${API_URL}/api/cart`, { headers })).json();
  for (const item of cart.items || []) {
    await request.delete(`${API_URL}/api/cart/items/${item.productId}`, { headers });
  }
}

async function findProductByName(request, name) {
  const products = await getProducts(request);
  const product = products.find((p) => p.name === name);
  if (!product) throw new Error(`Product "${name}" not found. Re-seed the database.`);
  return product;
}

//places a PROCESSING order for one copy of a product through the API and returns it
//(used when a test needs an order to exist but is not testing checkout itself)
async function placeOrderViaApi(request, productId, user = CUSTOMER) {
  await clearServerCart(request, user);
  const token = await apiLogin(request, user);
  const headers = { Authorization: `Bearer ${token}` };

  const add = await request.post(`${API_URL}/api/cart/items`, { headers, data: { productId, quantity: 1 } });
  if (!add.ok()) throw new Error(`Adding product ${productId} to the cart failed (${add.status()})`);

  const response = await request.post(`${API_URL}/api/orders`, {
    headers,
    data: {
      cardHolder: TEST_CARD.holder,
      cardNumber: TEST_CARD.number.replace(/\s/g, ''),
      expiryMonth: Number(TEST_CARD.month),
      expiryYear: Number(TEST_CARD.year),
      cvv: TEST_CARD.cvv,
      deliveryAddress: 'Test Street 1, Istanbul',
    },
  });
  if (!response.ok()) throw new Error(`Placing the order failed (${response.status()}): ${await response.text()}`);
  return response.json();
}

//true if the customer may rate and comment on the product (they have a delivered order of it)
async function canReview(request, productId, user = CUSTOMER) {
  const token = await apiLogin(request, user);
  const response = await request.get(`${API_URL}/api/products/${productId}/reviews/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok()) throw new Error(`GET reviews/me failed (${response.status()})`);
  return Boolean((await response.json()).canReview);
}

//makes sure the customer has a DELIVERED order of the product, so they can comment on it
//only places a new order when one is missing, so repeat runs do not keep lowering stock
async function ensureDeliveredOrder(request, productId, user = CUSTOMER) {
  if (await canReview(request, productId, user)) return;

  const order = await placeOrderViaApi(request, productId, user);
  const token = await apiLogin(request, PRODUCT_MANAGER);
  const headers = { Authorization: `Bearer ${token}` };
  for (const status of ['IN_TRANSIT', 'DELIVERED']) {
    const response = await request.patch(`${API_URL}/api/orders/${order.id}/status`, { headers, data: { status } });
    if (!response.ok()) throw new Error(`Moving order ${order.id} to ${status} failed (${response.status()})`);
  }
}

//rejects any comment the customer left waiting on a product, so the comment form shows again
//(only one pending comment per record is allowed, and an earlier failed run may have left one)
async function clearPendingComments(request, productId) {
  const token = await apiLogin(request, PRODUCT_MANAGER);
  const headers = { Authorization: `Bearer ${token}` };
  const pending = await (await request.get(`${API_URL}/api/comments/pending`, { headers })).json();
  for (const comment of pending) {
    if (Number(comment.productId) === Number(productId)) {
      await request.patch(`${API_URL}/api/comments/${comment.id}`, { headers, data: { status: 'REJECTED' } });
    }
  }
}

//signs in through the real sign-in page
async function signInThroughUi(page, user = CUSTOMER) {
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

module.exports = {
  API_URL,
  CUSTOMER,
  PRODUCT_MANAGER,
  DELIVERED_RECORD,
  TEST_CARD,
  findProductByName,
  placeOrderViaApi,
  clearPendingComments,
  canReview,
  ensureDeliveredOrder,
  findInStockProduct,
  findOutOfStockProduct,
  getStock,
  clearServerCart,
  signInThroughUi,
};
