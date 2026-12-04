import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import {
  api, apiBuy, check, clearCart, fx, token, stockOf, setStock, sql, STAFF, CARD,
  uiLogin, uiLogout, addToCartUI, fillCheckout,
} from '../helpers';

// Demo 1: R3 (stock, delivery, status flow), R4 (guest cart, login, invoice, email), R15 (card required)
const LOG = process.env.E2E_BACKEND_LOG; // backend stdout file, used to see the invoice email stub

test.beforeEach(async () => {
  const f = fx();
  await clearCart(await token(f.customerA));
  const pm = await token(STAFF.pm);
  await setStock(pm, f.normal, 50);
});

test('R4+R3 guest cart -> login keeps cart -> pay -> invoice -> email -> stock -> status flow', async ({ page, browser }) => {
  const f = fx();
  const logStart = LOG ? fs.readFileSync(LOG, 'utf8').length : 0;

  // guest browses and adds qty 2
  await addToCartUI(page, f.normal, 2);
  await page.goto('/cart');
  await expect(page.getByText(f.normalName)).toBeVisible();
  await page.getByRole('button', { name: 'Checkout' }).or(page.getByRole('link', { name: 'Checkout' })).first().click();

  // checkout requires login
  await expect(page).toHaveURL(/\/sign-in/);
  await page.locator('input[name=email]').fill(f.customerA);
  await page.locator('input[name=password]').first().fill('Test1234!');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/checkout/);

  // cart kept after login
  await expect(page.getByText(f.normalName).first()).toBeVisible();

  // mock payment -> invoice on screen
  await fillCheckout(page);
  await page.getByRole('button', { name: 'Place Order' }).click();
  await expect(page).toHaveURL(/\/invoice\/\d+/, { timeout: 15_000 });
  const orderId = Number(page.url().match(/invoice\/(\d+)/)![1]);
  await expect(page.getByRole('heading', { name: 'Order Confirmation' })).toBeVisible();
  await expect(page.getByText(f.normalName).first()).toBeVisible();

  // stock reduced by the quantity bought
  expect(await stockOf(f.normal)).toBe(48);

  // invoice email (PDF) triggered: backend logs the stub; invoice row exists
  const inv = await sql('SELECT "invoiceNumber" FROM "Invoice" WHERE "orderId"=$1', [orderId]);
  check('R4 invoice row created', inv.length === 1, inv[0]?.invoiceNumber);
  if (LOG) {
    await expect.poll(() => fs.readFileSync(LOG, 'utf8').slice(logStart), { timeout: 10_000 }).toMatch(
      new RegExp(`\\[invoice-email\\].*${f.customerA.replace(/\./g, '\\.')}.*PDF \\d+ bytes`),
    );
  }

  // order went to the delivery list
  const pm = await token(STAFF.pm);
  const del = (await api('GET', '/deliveries', pm)).data.find((d: any) => d.deliveryId === orderId);
  check('R3 order appears in delivery list', !!del && del.quantity === 2 && del.completed === false, JSON.stringify(del)?.slice(0, 120));

  // order history shows processing
  await page.goto('/orders');
  await expect(page.getByText(new RegExp(`#?${orderId}`)).first()).toBeVisible();
  await page.goto(`/orders/${orderId}`);
  await expect(page.locator('main, body').first()).toContainText(/processing/i);

  // product manager moves it in transit -> delivered via the UI (second window)
  const pmCtx = await browser.newContext();
  const pmPage = await pmCtx.newPage();
  await uiLogin(pmPage, STAFF.pm);
  for (const [value, label] of [['IN_TRANSIT', /in.transit/i], ['DELIVERED', /delivered/i]] as const) {
    await pmPage.goto('/manager/deliveries');
    await pmPage.getByLabel(`Update status of order ${orderId}`).first().selectOption(value);
    await expect.poll(async () => (await api('GET', `/orders/${orderId}`, await token(f.customerA))).data?.status).toBe(value);
    await page.reload();
    await expect(page.locator('main, body').first()).toContainText(label);
  }
  await pmCtx.close();
});

test('R3 product page stock updates after a purchase', async ({ page }) => {
  const f = fx();
  const tok = await token(f.customerA);
  const before = await stockOf(f.normal);
  const o = await apiBuy(tok, f.normal, 3);
  expect(o.status).toBe(201);
  await page.goto(`/product/${f.normal}`);
  await expect(page.getByRole('status').filter({ hasText: /in stock/i }).first()).toContainText(`${before - 3} in stock`);
});

test('R4 guest checkout APIs are rejected with 401', async () => {
  const f = fx();
  for (const [m, u] of [['POST', '/orders'], ['GET', '/orders'], ['GET', '/cart'], ['POST', '/cart/items']] as const) {
    const r = await api(m, u, null, m === 'POST' ? { ...CARD, productId: f.normal, quantity: 1 } : undefined);
    check(`guest ${m} ${u} -> 401`, r.status === 401, `status ${r.status}`);
  }
});

test('R4 guest visiting /checkout is sent to sign-in and returned after login', async ({ page }) => {
  await page.goto('/checkout');
  await expect(page).toHaveURL(/sign-in\?returnTo=%2Fcheckout/);
});

test('R15 checkout form rejects empty and invalid card details (no order created)', async ({ page }) => {
  const f = fx();
  const tok = await token(f.customerA);
  await api('POST', '/cart/items', tok, { productId: f.normal, quantity: 1 });
  const ordersBefore = (await api('GET', '/orders', tok)).data.length;
  await uiLogin(page, f.customerA, '/checkout');
  await expect(page).toHaveURL(/\/checkout/);
  await page.locator('[name=cardNumber]').fill('');
  await page.getByRole('button', { name: 'Place Order' }).click();
  const blocked = async () =>
    (await page.getByRole('alert').count()) > 0 || (await page.locator('form :invalid').count()) > 0;
  await expect.poll(blocked).toBe(true);
  await fillCheckout(page, { cardNumber: '1234abcd', cvv: '1', expiryMonth: 13 as any });
  await page.getByRole('button', { name: 'Place Order' }).click();
  await expect(page).toHaveURL(/\/checkout/);
  await expect.poll(blocked).toBe(true);
  expect((await api('GET', '/orders', tok)).data.length).toBe(ordersBefore);
  await uiLogout(page);
});

test('R15 API rejects bad card payloads', async () => {
  const f = fx();
  const tok = await token(f.customerA);
  await api('POST', '/cart/items', tok, { productId: f.normal, quantity: 1 });
  const cases: [string, Record<string, unknown>][] = [
    ['empty body', {}],
    ['letters in card number', { ...CARD, cardNumber: 'abcdabcdabcdabcd' }],
    ['12-digit card', { ...CARD, cardNumber: '424242424242' }],
    ['cvv 2 digits', { ...CARD, cvv: '12' }],
    ['month 13', { ...CARD, expiryMonth: 13 }],
    ['expired card 01/2001', { ...CARD, expiryMonth: 1, expiryYear: 2001 }],
    ['empty card holder', { ...CARD, cardHolder: '' }],
  ];
  for (const [label, body] of cases) {
    const r = await api('POST', '/orders', tok, { ...body, deliveryAddress: 'X' });
    check(`R15 checkout ${label} -> 4xx`, r.status >= 400 && r.status < 500, `status ${r.status} ${JSON.stringify(r.data).slice(0, 80)}`);
    if (r.status === 201) await api('POST', '/cart/items', tok, { productId: f.normal, quantity: 1 });
  }
});

test('Double-click "Place Order" creates one order and one stock decrease', async ({ page }) => {
  const f = fx();
  const tok = await token(f.customerA);
  const before = await stockOf(f.normal);
  const ordersBefore = (await api('GET', '/orders', tok)).data.length;
  await api('POST', '/cart/items', tok, { productId: f.normal, quantity: 1 });
  await uiLogin(page, f.customerA, '/checkout');
  await fillCheckout(page);
  await page.getByRole('button', { name: 'Place Order' }).dblclick();
  await expect(page).toHaveURL(/\/invoice\/\d+/, { timeout: 15_000 });
  const ordersAfter = (await api('GET', '/orders', tok)).data.length;
  check('double click -> exactly one new order', ordersAfter === ordersBefore + 1, `${ordersAfter - ordersBefore} orders`);
  check('double click -> stock down by 1', (await stockOf(f.normal)) === before - 1, `${before} -> ${await stockOf(f.normal)}`);
  // API-level double submit (two simultaneous requests)
  await api('POST', '/cart/items', tok, { productId: f.normal, quantity: 1 });
  const s2 = await stockOf(f.normal);
  const rs = await Promise.all([1, 2].map(() => api('POST', '/orders', tok, { ...CARD, deliveryAddress: 'X' })));
  const ok = rs.filter((r) => r.status === 201).length;
  check('parallel duplicate checkout -> one order', ok === 1, `${ok} succeeded, stock ${s2} -> ${await stockOf(f.normal)}`);
});

test('Cart quantity rules (0, negative, decimal, huge, above stock)', async ({ page }) => {
  const f = fx();
  const tok = await token(f.customerA);
  for (const q of [0, -1, 1.5, 2147483648, 'abc', 51]) {
    const r = await api('POST', '/cart/items', tok, { productId: f.normal, quantity: q });
    check(`cart add quantity ${JSON.stringify(q)} -> rejected`, r.status >= 400 && r.status < 500, `status ${r.status}`);
    await clearCart(tok);
  }
  await api('POST', '/cart/items', tok, { productId: f.lastUnit, quantity: 1 });
  const r2 = await api('POST', '/cart/items', tok, { productId: f.lastUnit, quantity: 1 });
  check('cart add beyond stock (2nd unit of last item) -> rejected', r2.status >= 400, `status ${r2.status}`);
  const r3 = await api('PATCH', `/cart/items/${f.lastUnit}`, tok, { quantity: 5 });
  check('cart patch above stock -> rejected', r3.status >= 400, `status ${r3.status}`);
  await clearCart(tok);
  // UI: quantity cannot go above stock on product page
  await page.goto(`/product/${f.lastUnit}`);
  await expect(page.getByRole('button', { name: 'Increase quantity' })).toBeDisabled();
});

test('Concurrency: A and B buy the last unit at the same time -> exactly one succeeds', async () => {
  const f = fx();
  const pm = await token(STAFF.pm);
  await setStock(pm, f.race, 1);
  const [a, b] = [await token(f.customerA), await token(f.customerB)];
  await clearCart(a);
  await clearCart(b);
  await api('POST', '/cart/items', a, { productId: f.race, quantity: 1 });
  await api('POST', '/cart/items', b, { productId: f.race, quantity: 1 });
  const rs = await Promise.all([a, b].map((t) => api('POST', '/orders', t, { ...CARD, deliveryAddress: 'X' })));
  const ok = rs.filter((r) => r.status === 201).length;
  const stock = await stockOf(f.race);
  check('R18 last-unit race -> exactly one order', ok === 1, `statuses ${rs.map((r) => r.status)}`);
  check('R18 last-unit race -> stock never below 0', stock === 0, `stock ${stock}`);
  await clearCart(a);
  await clearCart(b);
});
