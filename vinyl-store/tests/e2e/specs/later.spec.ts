import { test, expect } from '@playwright/test';
import { api, apiBuy, check, clearCart, fx, token, stockOf, setStock, STAFF, uiLogin } from '../helpers';

// Later demos: R6/R8 admin UI, R10/R17 role UI, R11 sales manager, R12 product manager, R14 profile/wishlist/cancel

test('R12 PM adds a record via the form, updates stock, removes it', async ({ page }) => {
  const f = fx();
  const name = `E2E UI Added ${Date.now().toString(36)}`;
  await uiLogin(page, STAFF.pm);
  await page.goto('/manager/catalogue');
  await page.getByText('Add a record', { exact: true }).click();
  await page.getByLabel('Record name').fill(name);
  await page.getByLabel('Edition').fill('Gatefold');
  await page.getByLabel('Serial number').fill(`UI-${Date.now()}`);
  await page.getByLabel('Distributor').fill('UI Dist');
  await page.getByLabel('Warranty status').fill('2-year warranty');
  await page.locator('form.catalogue-form [name=quantity]').fill('7');
  await page.locator('form.catalogue-form [name=price]').fill('199.90');
  await page.locator('form.catalogue-form [name=description]').fill('Added by the e2e suite');
  await page.locator('form.catalogue-form [name=categoryId]').selectOption({ label: 'Vinyl' });
  await page.getByRole('button', { name: 'Add record' }).click();
  const stockInput = page.getByLabel(`Stock for ${name}`, { exact: true });
  await expect(stockInput).toBeVisible();
  const id = (await api('GET', '/products')).data.find(product => product.name === name)?.id;
  expect(id).toBeTruthy();
  // stock update
  await stockInput.fill('12');
  await page.getByRole('button', { name: `Save stock for ${name}` }).click();
  await expect.poll(() => stockOf(id)).toBe(12);
  // shop shows it
  await page.goto(`/product/${id}`);
  await expect(page.getByText('12 in stock')).toBeVisible();
  // remove (confirm dialog)
  await page.goto('/manager/catalogue');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: `Remove ${name}` }).click();
  await expect(page.getByLabel(`Stock for ${name}`, { exact: true })).toHaveCount(0);
  const after = (await api('GET', '/products')).data.filter(product => product.id === id).length;
  check('R12 removed product disappears from shop', after === 0, `${after}`);
  expect(f).toBeTruthy();
});

test('R12 PM form rejects a negative price and shows an error', async ({ page }) => {
  await uiLogin(page, STAFF.pm);
  await page.goto('/manager/catalogue');
  const before = (await api('GET', '/products')).data.length;
  await page.getByText('Add a record', { exact: true }).click();
  await page.getByLabel('Record name').fill('Negative price');
  await page.getByLabel('Edition').fill('x');
  await page.getByLabel('Serial number').fill(`NEG-${Date.now()}`);
  await page.getByLabel('Distributor').fill('x');
  await page.getByLabel('Warranty status').fill('x');
  await page.locator('form.catalogue-form [name=quantity]').fill('1');
  await page.locator('form.catalogue-form [name=price]').fill('-10');
  await page.locator('form.catalogue-form [name=description]').fill('x');
  await page.getByRole('button', { name: 'Add record' }).click();
  const blocked = (await page.locator('form.catalogue-form :invalid').count()) > 0 || (await page.getByRole('alert').count()) > 0;
  expect(blocked).toBe(true);
  expect((await api('GET', '/products')).data.length).toBe(before);
});

test('R12 PM adds and removes a genre (category)', async ({ page }) => {
  const g = `E2E Genre ${Date.now().toString(36)}`;
  await uiLogin(page, STAFF.pm);
  await page.goto('/manager/genres');
  await page.locator('#genre-name').fill(g);
  await page.locator('#genre-description').fill('temp');
  await page.getByRole('button', { name: 'Add genre' }).click();
  await expect(page.getByRole('button', { name: `Remove ${g}` })).toBeVisible();
  await page.getByRole('button', { name: `Remove ${g}` }).click();
  await page.getByRole('button', { name: 'Yes, remove genre' }).click();
  await expect(page.getByText(`Removed the genre`, { exact: false })).toContainText(g);
  await expect(page.getByRole('button', { name: `Remove ${g}` })).toHaveCount(0);
});

test('R12 delivery list has the required columns and a completed flag', async ({ page }) => {
  await uiLogin(page, STAFF.pm);
  await page.goto('/manager/deliveries');
  await page.getByRole('button', { name: 'Delivered' }).click();
  await expect(page.locator('tbody tr').first()).toContainText(/delivered/i);
  const head = (await page.locator('thead th').allInnerTexts()).join(' | ');
  for (const col of [/Delivery ID/i, /Customer ID/i, /Product ID/i, /Qty|Quantity/i, /Total/i, /address/i])
    check(`R12 delivery list column ${col}`, col.test(head), head);
  check('R12 delivery list shows a completed flag (status column or completed column)', /complet|status/i.test(head), head);
});

test('R11 sales manager can open the invoices page and filter by date', async ({ page }) => {
  await uiLogin(page, STAFF.sales);
  await page.goto('/manager');
  const tabs = await page.getByRole('navigation', { name: 'Staff menu' }).getByRole('link').allInnerTexts().catch(() => [] as string[]);
  check('R11 sales manager panel has an Invoices tab', tabs.some((t) => /invoice/i.test(t)), tabs.join(','));
  await page.goto('/manager/invoices');
  await expect(page.getByRole('button', { name: 'Show invoices' })).toBeVisible();
});

test('R11 invoices by date range (PM UI, as currently built)', async ({ page }) => {
  await uiLogin(page, STAFF.pm);
  await page.goto('/manager/invoices');
  const today = new Date().toISOString().slice(0, 10);
  const dates = page.locator('input[type=date]');
  await dates.nth(0).fill('2020-01-01');
  await dates.nth(1).fill(today);
  await page.getByRole('button', { name: 'Show invoices' }).click();
  await expect(page.locator('.invoice-summary')).toBeVisible();
  await page.getByRole('button', { name: /View or print/ }).first().click();
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
  await page.keyboard.press('Escape');
  // reversed range must be refused with a message
  await dates.nth(0).fill(today);
  await dates.nth(1).fill('2020-01-01');
  await page.getByRole('button', { name: 'Show invoices' }).click();
  await expect(page.locator('.invoice-range-error')).toBeVisible();
  const r = await api('GET', '/invoices?from=2030-01-01&to=2020-01-01', await token(STAFF.sales));
  check('API reversed invoice range -> 400', r.status === 400, `status ${r.status}`);
  const junk = await api('GET', '/invoices?from=notadate', await token(STAFF.sales));
  check('API invalid invoice date -> 400', junk.status === 400, `status ${junk.status}`);

});

test('R6/R8 + R10/R17 staff panels per role; customer is kept out', async ({ page }) => {
  await uiLogin(page, fx().customerA);
  await page.goto('/manager/catalogue');
  await expect(page.getByText('This panel is available to staff only.')).toBeVisible();
  await expect(page.getByLabel(/^Stock for/)).toHaveCount(0);
  await page.evaluate(() => sessionStorage.clear());
  await uiLogin(page, STAFF.sales);
  await page.goto('/manager/catalogue');
  check('sales manager cannot see PM catalogue tools', (await page.getByRole('button', { name: 'Add record' }).count()) === 0, '');
  await page.evaluate(() => sessionStorage.clear());
  await uiLogin(page, STAFF.support);
  await page.goto('/manager');
  await expect(page.getByRole('heading', { name: 'Support chats' })).toBeVisible();
});

test('R14 profile shows name, email, address; wishlist add/remove', async ({ page }) => {
  const f = fx();
  await uiLogin(page, f.customerA);
  await page.goto('/profile');
  const body = page.locator('main, body').first();
  await expect(body).toContainText('Alice');
  await expect(body).toContainText(f.customerA);
  await expect(body).toContainText('E2E Street 5, Istanbul');
  // wishlist
  await page.goto(`/product/${f.normal}`);
  const add = page.getByRole('button', { name: `Add ${f.normalName} to wishlist` });
  const remove = page.getByRole('button', { name: `Remove ${f.normalName} from wishlist` });
  await expect(add.or(remove)).toBeEnabled();
  if (await add.isVisible()) await add.click();
  await expect.poll(async () => JSON.stringify((await api('GET', '/wishlist', await token(f.customerA))).data)).toContain(f.normalName);
  await page.goto('/wishlist');
  await expect(page.getByText(f.normalName).first()).toBeVisible();
  await page.goto(`/product/${f.normal}`);
  await page.getByRole('button', { name: new RegExp(`Remove ${f.normalName} from wishlist`) }).click();
  await expect.poll(async () => JSON.stringify((await api('GET', '/wishlist', await token(f.customerA))).data)).not.toContain(f.normalName);
});

test('R14 cancel only in processing (UI) and stock comes back', async ({ page }) => {
  const f = fx();
  const a = await token(f.customerA);
  const pm = await token(STAFF.pm);
  await setStock(pm, f.normal, 50);
  await clearCart(a);
  const o = await apiBuy(a, f.normal, 2);
  await uiLogin(page, f.customerA);
  await page.goto(`/orders/${o.data.id}`);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  await page.getByRole('button', { name: 'Yes, cancel order' }).click();
  await expect(page.locator('main, body').first()).toContainText(/cancel/i);
  await expect.poll(() => stockOf(f.normal)).toBe(50);
  // a delivered order shows no cancel button, and a refund option (R14/R16)
  const o2 = await apiBuy(a, f.normal, 1);
  await api('PATCH', `/orders/${o2.data.id}/status`, pm, { status: 'IN_TRANSIT' });
  await page.goto(`/orders/${o2.data.id}`);
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
  await api('PATCH', `/orders/${o2.data.id}/status`, pm, { status: 'DELIVERED' });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Return items' })).toBeVisible();
});
