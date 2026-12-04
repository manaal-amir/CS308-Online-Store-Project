import { test, expect, Page } from '@playwright/test';
import { api, check, fx, token, addToCartUI } from '../helpers';

// Demo 1: R1 (categories + cart), R7 (search/sort/out of stock), R9 (product fields)

const cards = (page: Page) => page.locator('article.catalog-record');
const titles = async (page: Page) =>
  (await cards(page).locator('a[aria-label^="View "]').evaluateAll((as) => as.map((a) => a.getAttribute('aria-label')!.slice(5))));
const trPrice = (s: string) => Number(s.replace(/[^\d,]/g, '').replace(',', '.'));

async function search(page: Page, q: string) {
  await page.goto('/');
  await page.locator('#site-record-search').fill(q);
  await page.locator('#site-record-search').press('Enter');
  await expect(page).toHaveURL(/\/shop\?search=/);
}

test.describe('R1 categories and cart', () => {
  test('R1 shop lists products grouped by category/format filter', async ({ page }) => {
    await page.goto('/shop');
    await expect(cards(page).first()).toBeVisible();
    const all = await cards(page).count();
    const sidebar = page.getByLabel('Record filters');
    await sidebar.getByText('Record Player', { exact: true }).first().click();
    await expect.poll(() => cards(page).count()).toBeLessThan(all);
    const names = (await titles(page)).join(' | ');
    expect(names).toMatch(/Turntable/);
    expect(names).not.toMatch(/E2E Normal|Stylus|Rumours/);
  });

  test('R1 genres page links to a genre listing', async ({ page }) => {
    await page.goto('/genres');
    await page.getByRole('link', { name: /Rock/ }).first().click();
    await expect(page).toHaveURL(/genre=/);
    await expect(cards(page).first()).toBeVisible();
  });

  test('R1 guest selects several products and adds them (qty 2 + 1) to the cart', async ({ page }) => {
    const f = fx();
    await addToCartUI(page, f.normal, 2);
    await addToCartUI(page, f.lastUnit, 1);
    await page.goto('/cart');
    await expect(page.getByText(f.normalName)).toBeVisible();
    await expect(page.getByText(`E2E Last Unit ${f.run}`)).toBeVisible();
    const qty = page.getByRole('button', { name: `Increase quantity of ${f.normalName}` }).locator('xpath=preceding-sibling::span[1]');
    await expect(qty).toHaveText('2');
  });

  test('R1 add to cart straight from a shop card', async ({ page }) => {
    const f = fx();
    await search(page, f.normalName);
    await cards(page).filter({ hasText: f.normalName }).getByRole('button', { name: /Add .*to Cart|Add to Cart/ }).click();
    await page.goto('/cart');
    await expect(page.getByText(f.normalName)).toBeVisible();
  });
});

test.describe('R7 search and sort', () => {
  test('R7 search by name', async ({ page }) => {
    const f = fx();
    await search(page, f.normalName);
    await expect(cards(page).filter({ hasText: f.normalName })).toHaveCount(1);
  });

  test('R7 search by description keyword', async ({ page }) => {
    const f = fx();
    await search(page, f.keyword);
    await expect(cards(page).filter({ hasText: f.normalName })).toHaveCount(1);
  });

  for (const [value, dir] of [
    ['price-low', 1],
    ['price-high', -1],
  ] as const) {
    test(`R7 sort ${value}`, async ({ page }) => {
      await page.goto('/shop');
      await page.locator('#record-sort').selectOption(value);
      await page.waitForTimeout(800);
      const prices = (await page.locator('.catalog-record-price').allInnerTexts()).map(trPrice);
      expect(prices.length).toBeGreaterThan(5);
      const sorted = [...prices].sort((a, b) => dir * (a - b));
      expect(prices).toEqual(sorted);
    });
  }

  test('R7 sort by popularity matches the API popularity order', async ({ page }) => {
    const apiOrder = (await api('GET', '/products?sort=popularity')).data.map((p: any) => p.name).slice(0, 5);
    await page.goto('/shop');
    await page.locator('#record-sort').selectOption('popularity');
    await page.waitForTimeout(800);
    const ui = (await titles(page)).slice(0, 5);
    expect(ui).toEqual(apiOrder);
  });

  test('R7 sorting a search result keeps the search', async ({ page }) => {
    const f = fx();
    await search(page, 'E2E');
    await expect(cards(page).first()).toBeVisible();
    const before = await cards(page).count();
    expect(before).toBeLessThan((await api('GET', '/products')).data.length);
    await page.locator('#record-sort').selectOption('price-high');
    await page.waitForTimeout(800);
    expect(await cards(page).count(), 'sort cleared the search and shows the whole catalogue').toBe(before);
    expect(f).toBeTruthy();
  });

  test('R7 out-of-stock: found by search, cannot be added (UI + API)', async ({ page }) => {
    const f = fx();
    await search(page, `E2E Sold Out ${f.run}`);
    const card = cards(page).filter({ hasText: `E2E Sold Out ${f.run}` });
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('button', { name: 'Out of Stock' })).toBeDisabled();
    await page.goto(`/product/${f.soldOut}`);
    await expect(page.getByRole('button', { name: 'Out of Stock' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Add to Cart' })).toHaveCount(0);
    const r = await api('POST', '/cart/items', await token(f.customerA), { productId: f.soldOut, quantity: 1 });
    check('API add out-of-stock product -> 4xx', r.status >= 400 && r.status < 500, `status ${r.status}`);
  });

  test('R7 hostile search strings do not crash or leak data', async ({ page }) => {
    const total = (await api('GET', '/products')).data.length;
    for (const q of ["' OR 1=1 --", '"; DROP TABLE "Product"; --', '%', '_', '<script>alert(1)</script>', 'x'.repeat(5000), '   ', '𝄞 ü ğ 漢字']) {
      const r = await api('GET', `/products?search=${encodeURIComponent(q)}`);
      const n = Array.isArray(r.data) ? r.data.length : -1;
      check(`API search ${JSON.stringify(q.slice(0, 25))}`, r.status === 200 && (n < total || q.trim() === ''), `status ${r.status}, ${n}/${total} results`);
    }
    let dialog = false;
    page.on('dialog', (d) => {
      dialog = true;
      d.dismiss();
    });
    await search(page, "<img src=x onerror=alert(1)> ' OR 1=1 --");
    await expect(page.locator('body')).toBeVisible();
    expect(dialog, 'script in search executed').toBe(false);
  });
});

test.describe('R9 product fields', () => {
  test('R9 API product has all required fields', async () => {
    const p = (await api('GET', `/products/${fx().normal}`)).data;
    for (const k of ['id', 'name', 'model', 'serialNumber', 'description', 'quantity', 'price', 'warrantyStatus', 'distributor'])
      check(`R9 API field ${k}`, p?.[k] !== undefined && p?.[k] !== null && p?.[k] !== '', String(p?.[k]).slice(0, 40));
  });

  test('R9 product page shows model, serial, description, stock, price, warranty, distributor', async ({ page }) => {
    const f = fx();
    await page.goto(`/product/${f.normal}`);
    const body = page.locator('main, body').first();
    await expect(body).toContainText(f.normalName);
    await expect(body).toContainText('180g E2E Pressing');
    await expect(body).toContainText(`E2E-${f.run}`);
    await expect(body).toContainText(f.keyword);
    await expect(body).toContainText(/1-year warranty/);
    await expect(body).toContainText('E2E Distribution Ltd');
    await expect(body).toContainText(/123,45/);
    await expect(page.getByRole('status').filter({ hasText: /in stock/i }).first()).toContainText(/\d+ in stock/);
  });
});
