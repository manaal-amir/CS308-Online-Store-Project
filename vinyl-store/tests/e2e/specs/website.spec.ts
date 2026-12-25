import { test, expect } from '@playwright/test';
import { api, check, clearCart, fx, token, STAFF, uiLogin, watchErrors, setStock } from '../helpers';

// Step 4: behaves like a normal website (console/network errors, 404, refresh, history, links, mobile, logout)

const PUBLIC = ['/', '/shop', '/genres', '/about', '/cart', '/sign-in', '/create-account'];

test('no console errors or failed requests on main pages (guest, customer, PM)', async ({ page }) => {
  const f = fx();
  // Supply the optional third-party stylesheet locally so only store errors are measured.
  await page.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' }),
  );
  const errs = watchErrors(page);
  const visit = async (who: string, paths: string[]) => {
    for (const p of paths) {
      errs.length = 0;
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      check(`${who} ${p} clean console/network`, errs.length === 0, [...new Set(errs)].slice(0, 3).join(' ; '));
    }
  };
  await visit('guest', [...PUBLIC, `/product/${f.normal}`]);
  await uiLogin(page, f.customerA);
  await visit('customer', ['/', '/shop', `/product/${f.normal}`, '/cart', '/orders', '/profile', '/wishlist', '/checkout']);
  await page.evaluate(() => sessionStorage.clear());
  await uiLogin(page, STAFF.pm);
  await visit('PM', ['/', '/shop', `/product/${f.normal}`, '/manager', '/manager/deliveries', '/manager/catalogue']);
});

test('unknown URL shows a 404 page; unknown product/order shows a clear message', async ({ page }) => {
  await page.goto('/this-page-does-not-exist-123');
  const txt = await page.locator('body').innerText();
  check('unknown URL shows "not found"/404', /not found|404|doesn.t exist/i.test(txt), txt.slice(0, 60).replace(/\s+/g, ' '));
  await page.goto('/product/99999999');
  await expect(page.getByText(/not found|couldn.t find|no longer|doesn.t exist|unavailable/i).first()).toBeVisible();
  await uiLogin(page, fx().customerA);
  await page.goto('/orders/99999999');
  await expect(page.getByText(/not found|couldn.t|could not|doesn.t exist|unavailable/i).first()).toBeVisible();
  await page.goto('/invoice/99999999');
  await expect(page.getByText(/not found|couldn.t|could not|doesn.t exist|unavailable/i).first()).toBeVisible();
  const r = await api('GET', '/nope');
  check('API unknown route -> 404 JSON', r.status === 404, `status ${r.status}`);
});

test('refresh and back/forward keep working', async ({ page }) => {
  const f = fx();
  await page.goto('/');
  await page.goto('/shop');
  await page.goto(`/product/${f.normal}`);
  await page.reload();
  await expect(page.getByRole('heading', { name: f.normalName })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(page.locator('article.catalog-record').first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/shop$/);
  await uiLogin(page, f.customerA);
  await page.goto('/orders');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My Orders' })).toBeVisible();
});

test('crawl internal links from the home page (max 50): no broken links', async ({ page }) => {
  const seen = new Set<string>();
  const queue = ['/'];
  const broken: string[] = [];
  const errs = watchErrors(page);
  while (queue.length && seen.size < 50) {
    const p = queue.shift()!;
    if (seen.has(p)) continue;
    seen.add(p);
    errs.length = 0;
    const res = await page.goto(p);
    await page.waitForLoadState('networkidle');
    const empty = (await page.locator('body').innerText()).trim().length < 20;
    if (!res || res.status() >= 400 || empty || errs.some((e) => e.startsWith('pageerror') || / 5\d\d /.test(e))) broken.push(`${p} (${res?.status()}${empty ? ', empty' : ''}${errs.length ? ', ' + errs[0] : ''})`);
    const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href')!));
    for (const h of hrefs) {
      if (!h.startsWith('/') || h.startsWith('//')) continue;
      const clean = h.split('#')[0];
      if (clean && !seen.has(clean) && !queue.includes(clean)) queue.push(clean);
    }
  }
  check(`crawled ${seen.size} internal pages, none broken`, broken.length === 0, broken.slice(0, 5).join(' ; '));
});

test('no horizontal overflow at 375px (home, product, cart, checkout)', async ({ browser }) => {
  const f = fx();
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const page = await ctx.newPage();
  const a = await token(f.customerA);
  await clearCart(a);
  await setStock(await token(STAFF.pm), f.normal, 50);
  await api('POST', '/cart/items', a, { productId: f.normal, quantity: 1 });
  await uiLogin(page, f.customerA);
  for (const p of ['/', '/shop', `/product/${f.normal}`, '/cart', '/checkout']) {
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    check(`375px ${p} no horizontal overflow`, w <= 376, `scrollWidth ${w}`);
  }
  await clearCart(a);
  await ctx.close();
});

test('logout really logs out; back button does not show private pages; bad session rejected', async ({ page }) => {
  const f = fx();
  await uiLogin(page, f.customerA);
  await page.goto('/orders');
  await expect(page.getByRole('heading', { name: 'My Orders' })).toBeVisible();
  await page.goto('/profile');
  await page.getByRole('link', { name: /Log Out/i }).click();
  await expect(page).toHaveURL(/sign-in/);
  await page.goBack();
  await page.goBack();
  await page.waitForTimeout(800);
  const leaked = await page.getByRole('heading', { name: 'My Orders' }).isVisible().catch(() => false);
  check('after logout, Back does not show My Orders', !leaked && !/\/orders$/.test(page.url()) || !leaked, page.url());
  await page.goto('/orders');
  await expect(page).toHaveURL(/sign-in/);
  // invalid/expired token in storage -> sent to sign-in
  const fake = { token: 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MSwicm9sZSI6IkNVU1RPTUVSIiwiZXhwIjoxfQ.x', user: { id: 1, email: f.customerA, role: 'CUSTOMER' } };
  await page.evaluate((s) => sessionStorage.setItem('vinyl-store-auth-session', JSON.stringify(s)), fake);
  await page.goto('/orders');
  await expect(page).toHaveURL(/sign-in/);
});

test('sign-in and sign-up forms show clear errors instead of crashing', async ({ page }) => {
  const errs = watchErrors(page);
  await page.goto('/sign-in');
  await page.locator('input[name=email]').fill('nobody@nowhere.test');
  await page.locator('input[name=password]').first().fill('WrongPass1!');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert').or(page.getByText(/invalid|incorrect|wrong/i)).first()).toBeVisible();
  await page.goto('/sign-in');
  await page.locator('input[name=email]').fill("' OR 1=1 --@x.io");
  await page.locator('input[name=password]').first().fill("' OR '1'='1");
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/sign-in/);
  check('no uncaught page errors on bad sign-in', !errs.some((e) => e.startsWith('pageerror')), errs.join(';').slice(0, 120));
});
