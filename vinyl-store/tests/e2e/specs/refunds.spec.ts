import { expect, test } from '@playwright/test';
import { deliveredOrder, fx, STAFF, stockOf, token, uiLogin } from '../helpers';

for (const decision of ['Approve', 'Reject']) {
  test(`${decision} a delivered item return and verify customer status and stock`, async ({ page, browser }) => {
    const { customerA, normal, normalName } = fx();
    const order = await deliveredOrder(await token(customerA), await token(STAFF.pm), normal);
    const stock = await stockOf(normal);
    await uiLogin(page, customerA, `/orders/${order}`);
    const paid = await page.locator('.order-item-total').innerText();
    await page.getByRole('button', { name: 'Return items' }).click();
    await page.getByLabel(`Quantity to return of ${normalName}`).selectOption('1');
    await page.getByRole('button', { name: 'Send return request' }).click();
    const returns = page.locator('#returns');
    await expect(returns).toContainText('Pending');

    const manager = await browser.newPage();
    try {
      await uiLogin(manager, STAFF.sales);
      await manager.goto('/manager/returns');
      await manager.getByRole('button', {
        name: new RegExp(`^${decision} request .* from order #${order}$`),
      }).click();
      await manager.getByRole('button', { name: `Yes, ${decision.toLowerCase()}` }).click();
      const approved = decision === 'Approve';
      await expect(manager.getByText(approved ? /Approved the return of/ : /Rejected the return of/)).toBeVisible();
      await page.reload();
      await expect(returns).toContainText(approved ? 'Approved' : 'Rejected');
      await expect(returns.locator('.return-list-refund')).toHaveText(approved ? `${paid} refunded` : 'No refund');
      expect(await stockOf(normal)).toBe(approved ? stock + 1 : stock);
    } finally {
      await manager.close();
    }
  });
}
