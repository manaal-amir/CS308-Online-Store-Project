//E2E-04: a customer cancels an order that is still Processing,
//sees the refund notice, the status becomes Cancelled, and the stock is given back
const { test, expect } = require('@playwright/test');
const { findInStockProduct, getStock, placeOrderViaApi, signInThroughUi } = require('./helpers');

test('customer cancels a processing order and the stock is returned', async ({ page, request }) => {
  const product = await findInStockProduct(request);
  const stockBefore = await getStock(request, product.id);

  //the order is created through the API, this test is about cancelling, not checkout
  const order = await placeOrderViaApi(request, product.id);
  expect(await getStock(request, product.id)).toBe(stockBefore - 1);

  await test.step('customer opens the order and sees it is Processing', async () => {
    await page.goto(`/sign-in?returnTo=${encodeURIComponent(`/orders/${order.id}`)}`);
    await signInThroughUi(page);
    await expect(page).toHaveURL(new RegExp(`/orders/${order.id}$`));
    await expect(page.getByRole('heading', { level: 1, name: `Order #${order.id}` })).toBeVisible();
    await expect(page.locator('.order-detail-header')).toContainText('Processing');
  });

  await test.step('customer cancels and confirms', async () => {
    await page.getByRole('button', { name: 'Cancel order' }).click();
    await expect(page.getByText('Cancel this order? The payment will be refunded.')).toBeVisible();
    await page.getByRole('button', { name: 'Yes, cancel order' }).click();
  });

  await test.step('refund notice is shown and the status is Cancelled', async () => {
    await expect(page.getByRole('status').filter({ hasText: 'Order cancelled.' })).toBeVisible();
    await expect(page.locator('.order-detail-header')).toContainText('Cancelled');
    await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
  });

  await test.step('the copy goes back into stock', async () => {
    expect(await getStock(request, product.id)).toBe(stockBefore);
  });

  await test.step('order history also shows it as Cancelled', async () => {
    await page.goto('/orders');
    const row = page.getByRole('link', { name: new RegExp(`Order #${order.id}\\b`) });
    await expect(row).toContainText('Cancelled');
  });
});
