import { expect, test } from '@playwright/test';
import { api, fx, STAFF, uiLogin } from '../helpers';

test('sales manager changes a price and the catalogue persists it', async ({ page }) => {
  const { normal, normalName } = fx();
  const readPrice = async () => Number((await api('GET', `/products/${normal}`)).data.price);
  const original = await readPrice();
  const updated = original === 149.95 ? 159.95 : 149.95;
  await uiLogin(page, STAFF.sales);
  await page.goto('/manager/prices');

  async function changePrice(price: number) {
    await page.getByRole('button', { name: `Edit price for ${normalName}` }).click();
    await page.getByLabel(`New price for ${normalName}`).fill(price.toFixed(2));
    await page.getByRole('button', { name: 'Save price' }).click();
    await expect(page.getByText(/Price updated successfully/)).toBeVisible();
    await expect.poll(readPrice).toBe(price);
  }

  try {
    await changePrice(updated);
    await page.reload();
    await expect(page.getByRole('row').filter({ hasText: normalName })).toContainText(
      updated.toFixed(2).replace('.', ','),
    );
  } finally {
    if (await readPrice() === updated) await changePrice(original);
  }
});
