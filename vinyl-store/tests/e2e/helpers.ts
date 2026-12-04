import { expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

export const API = process.env.E2E_API ?? 'http://localhost:3100/api';
export const DB_URL =
  process.env.E2E_DATABASE_URL ?? 'postgresql://vinyl:vinyl_dev@127.0.0.1:5432/vinyl_store_e2e';
export const PASSWORD = 'Test1234!';
export const STAFF = {
  seedCustomer: 'customer@vinylstore.test',
  sales: 'sales@vinylstore.test',
  pm: 'product@vinylstore.test',
  support: 'support@vinylstore.test',
};
export const CARD = {
  cardHolder: 'E2E Tester',
  cardNumber: '4242424242424242',
  expiryMonth: 12,
  expiryYear: 2030,
  cvv: '123',
};

export type Fixtures = {
  run: string;
  customerA: string;
  customerB: string;
  normal: number; // stock 50
  lastUnit: number; // stock 1
  soldOut: number; // stock 0
  race: number; // stock 1, for the concurrency test
  keyword: string; // unique word only in the normal product's description
  normalName: string;
  categoryId: number;
};
export const FX_FILE = path.join(__dirname, '.fixtures.json');
export const fx = (): Fixtures => JSON.parse(fs.readFileSync(FX_FILE, 'utf8'));

// ---------- API ----------
export async function api(method: string, url: string, token?: string | null, body?: unknown) {
  const res = await fetch(API + url, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON */
  }
  return { status: res.status, data };
}

export async function token(email: string) {
  const r = await api('POST', '/auth/login', null, { email, password: PASSWORD });
  if (r.status !== 200) throw new Error(`login ${email} -> ${r.status}`);
  return r.data.token as string;
}

export async function register(email: string, name = 'E2E') {
  return api('POST', '/auth/register', null, {
    name,
    lastname: 'Tester',
    email,
    password: PASSWORD,
    taxId: '12345678901',
    homeAddress: 'E2E Street 5, Istanbul',
  });
}

export async function apiBuy(tok: string, productId: number, quantity = 1, card: Record<string, unknown> = CARD) {
  await api('POST', '/cart/items', tok, { productId, quantity });
  return api('POST', '/orders', tok, { ...card, deliveryAddress: 'E2E Street 5, Istanbul' });
}

export async function clearCart(tok: string) {
  const c = await api('GET', '/cart', tok);
  for (const it of c.data?.items ?? []) await api('DELETE', `/cart/items/${it.productId}`, tok);
}

export async function setStatus(pmTok: string, orderId: number, status: 'IN_TRANSIT' | 'DELIVERED') {
  return api('PATCH', `/orders/${orderId}/status`, pmTok, { status });
}

/** Buys a product and moves the order to DELIVERED. Returns the order id. */
export async function deliveredOrder(custTok: string, pmTok: string, productId: number) {
  await clearCart(custTok);
  const o = await apiBuy(custTok, productId, 1);
  expect(o.status, `checkout for delivered order: ${JSON.stringify(o.data)}`).toBe(201);
  await setStatus(pmTok, o.data.id, 'IN_TRANSIT');
  await setStatus(pmTok, o.data.id, 'DELIVERED');
  return o.data.id as number;
}

export async function stockOf(productId: number) {
  return (await api('GET', `/products/${productId}`)).data?.quantity as number;
}

export async function setStock(pmTok: string, productId: number, quantity: number) {
  return api('PATCH', `/products/${productId}/stock`, pmTok, { quantity });
}

// ---------- DB ----------
export async function sql<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  try {
    return (await c.query(text, params)).rows as T[];
  } finally {
    await c.end();
  }
}

// ---------- reporting ----------
/** One-line terminal result for API/security checks; soft-fails the test when not ok. */
export function check(label: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  -- ' + detail : ''}`);
  expect.soft(ok, `${label} ${detail}`).toBe(true);
}

// ---------- UI ----------
export async function uiLogin(page: Page, email: string, returnTo?: string) {
  await page.goto('/sign-in' + (returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''));
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').first().fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).not.toHaveURL(/\/sign-in/);
}

export async function uiLogout(page: Page) {
  await page.evaluate(() => {
    sessionStorage.clear();
    localStorage.removeItem('vinyl-store-auth-session');
  });
}

export async function addToCartUI(page: Page, productId: number, qty = 1) {
  await page.goto(`/product/${productId}`);
  for (let i = 1; i < qty; i++) await page.getByRole('button', { name: 'Increase quantity' }).click();
  await page.getByRole('button', { name: 'Add to Cart' }).click();
}

export async function fillCheckout(page: Page, card: Partial<typeof CARD> = CARD) {
  const c = { ...CARD, ...card };
  await page.locator('[name=address]').fill('E2E Street 5, Istanbul');
  await page.locator('[name=cardHolder]').fill(String(c.cardHolder));
  await page.locator('[name=cardNumber]').fill(String(c.cardNumber));
  await page.locator('[name=expiryMonth]').fill(String(c.expiryMonth));
  await page.locator('[name=expiryYear]').fill(String(c.expiryYear));
  await page.locator('[name=cvv]').fill(String(c.cvv));
}

/** Collects console errors and failed (4xx/5xx) requests on a page. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 160)}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
  return errors;
}
