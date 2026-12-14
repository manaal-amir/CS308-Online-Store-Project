//E2E-01: a guest adds a record to the cart, signs in (cart is kept), pays,
//sees the invoice, the stock goes down by one, and the order shows as Processing
const { test, expect } = require('@playwright/test');
const {
  TEST_CARD,
  findInStockProduct,
  getStock,
  clearServerCart,
  signInThroughUi,
} = require('./helpers');

test.beforeEach(async ({ request }) => {
  await clearServerCart(request);
});

test('guest cart survives sign-in and checkout creates an order with an invoice', async ({ page, request }) => {
  const product = await findInStockProduct(request);
  const stockBefore = await getStock(request, product.id);

  await test.step('guest finds the record through search', async () => {
    await page.goto(`/shop?search=${encodeURIComponent(product.name)}`);
    await page.getByRole('link', { name: `View ${product.name}` }).first().click();
    await expect(page).toHaveURL(new RegExp(`/product/${product.id}$`));
    await expect(page.getByRole('heading', { level: 1, name: product.name })).toBeVisible();
  });

  await test.step('guest adds one copy to the cart without signing in', async () => {
    await page.getByRole('button', { name: 'Add to Cart' }).click();
    await expect(page.getByLabel(/Shopping cart, 1 item/)).toBeVisible();
  });

  await test.step('checkout sends the guest to sign in', async () => {
    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: 'Your Shopping Cart' })).toBeVisible();
    await expect(page.getByText(product.name).first()).toBeVisible();
    await page.getByRole('button', { name: 'Proceed to Checkout' }).click();
    await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fcheckout/);
  });

  await test.step('after sign-in the cart is kept and checkout opens', async () => {
    await signInThroughUi(page);
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
    await expect(page.getByText(product.name).first()).toBeVisible();
  });

  await test.step('customer pays with a mock card', async () => {
    await page.locator('#address').fill('Test Street 1, Istanbul');
    await page.locator('#cardHolder').fill(TEST_CARD.holder);
    await page.locator('#cardNumber').fill(TEST_CARD.number);
    await page.locator('#expiryMonth').fill(TEST_CARD.month);
    await page.locator('#expiryYear').fill(TEST_CARD.year);
    await page.locator('#cvv').fill(TEST_CARD.cvv);
    await page.getByRole('button', { name: 'Place Order' }).click();
  });

  let orderId;
  await test.step('the invoice is shown on screen', async () => {
    await expect(page).toHaveURL(/\/invoice\/\d+$/);
    orderId = page.url().match(/\/invoice\/(\d+)$/)[1];
    await expect(page.getByRole('heading', { name: 'Order Confirmation' })).toBeVisible();
    await expect(page.getByText('Invoice Number')).toBeVisible();
    await expect(page.getByText(product.name).first()).toBeVisible();
  });

  await test.step('stock went down by one', async () => {
    expect(await getStock(request, product.id)).toBe(stockBefore - 1);
  });

  await test.step('order history shows the new order as Processing', async () => {
    await page.goto('/orders');
    const row = page.getByRole('link', { name: new RegExp(`Order #${orderId}\\b`) });
    await expect(row).toBeVisible();
    await expect(row).toContainText('Processing');
  });
});
