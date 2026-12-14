//E2E-02: an out-of-stock record can still be found by search, but cannot be added to the cart
const { test, expect } = require('@playwright/test');
const { findOutOfStockProduct } = require('./helpers');

test('out-of-stock record is searchable but cannot be added to the cart', async ({ page, request }) => {
  const product = await findOutOfStockProduct(request);

  await page.goto(`/shop?search=${encodeURIComponent(product.name)}`);
  await page.getByRole('link', { name: `View ${product.name}` }).first().click();
  await expect(page).toHaveURL(new RegExp(`/product/${product.id}$`));

  await expect(page.getByRole('status').filter({ hasText: 'Out of Stock' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Out of Stock' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add to Cart' })).toHaveCount(0);
});
