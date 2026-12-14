//E2E-03: the signed-in customer sees their delivered order (created by the seed) in order history
const { test, expect } = require('@playwright/test');
const { signInThroughUi } = require('./helpers');

test('signed-in customer sees a delivered order in order history', async ({ page }) => {
  //order history needs sign-in, so start at the sign-in page and come back to /orders
  await page.goto('/sign-in?returnTo=%2Forders');
  await signInThroughUi(page);
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByRole('heading', { name: 'My Orders' })).toBeVisible();

  const deliveredRow = page.getByRole('link', { name: /Order #\d+/ }).filter({ hasText: 'Delivered' });
  await expect(deliveredRow.first()).toBeVisible();
});
