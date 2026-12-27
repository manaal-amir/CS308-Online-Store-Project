import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { decrypt, isEncrypted } from '../../../backend/src/config/encryption';
import { api, apiBuy, check, clearCart, fx, token, register, setStock, setStatus, stockOf, sql, STAFF, CARD, API } from '../helpers';

// API-level abuse checks (R10/R17 roles, IDOR, input validation, order rules, storage, R18 load).
// Nothing here opens a browser; each check prints one PASS/FAIL line.

const is4xx = (s: number) => s >= 400 && s < 500;

test('R10/R17 role separation on every protected endpoint', async () => {
  const f = fx();
  const t = {
    guest: null as string | null,
    customer: await token(f.customerA),
    sales: await token(STAFF.sales),
    pm: await token(STAFF.pm),
    support: await token(STAFF.support),
  };
  const prod = { name: 'X', model: 'X', serialNumber: `ROLE-${Date.now()}`, distributor: 'X', warrantyStatus: 'X', description: 'X', quantity: 1, price: 1, categoryId: f.categoryId };
  // [label, method, url, body, roles allowed]
  const matrix: [string, string, string, unknown, string[]][] = [
    ['create product', 'POST', '/products', prod, ['pm']],
    ['update stock', 'PATCH', `/products/${f.normal}/stock`, { quantity: 50 }, ['pm']],
    ['product options', 'GET', '/products/options', undefined, ['pm']],
    ['delivery list', 'GET', '/deliveries', undefined, ['pm']],
    ['order status', 'PATCH', `/orders/999999/status`, { status: 'IN_TRANSIT' }, ['pm']],
    ['pending comments', 'GET', '/comments/pending', undefined, ['pm']],
    ['create genre', 'POST', '/genres', { name: `G${Date.now()}` }, ['pm']],
    ['invoice list', 'GET', '/invoices', undefined, ['sales', 'pm']],
    ['cart', 'GET', '/cart', undefined, ['customer']],
    ['checkout', 'POST', '/orders', { ...CARD }, ['customer']],
    ['order history', 'GET', '/orders', undefined, ['customer']],
    ['wishlist', 'GET', '/wishlist', undefined, ['customer']],
  ];
  for (const [label, m, u, body, allowed] of matrix) {
    for (const [role, tok] of Object.entries(t)) {
      const r = await api(m, u, tok, body);
      const expectDenied = !allowed.includes(role);
      if (!expectDenied && u === '/invoices') {
        check(`${role} can list invoices`, r.status === 200 && Array.isArray(r.data), `status ${r.status}`);
        continue;
      }
      const ok = expectDenied ? r.status === (role === 'guest' ? 401 : 403) : r.status !== 401 && r.status !== 403;
      if (!ok || expectDenied) check(`${role.padEnd(8)} ${label} -> ${expectDenied ? (role === 'guest' ? 401 : 403) : 'allowed'}`, ok, `status ${r.status}`);
    }
  }
});

test('Tokens: tampered, alg=none, garbage, after logout', async () => {
  const f = fx();
  const good = await token(f.customerA);
  const [h, p, s] = good.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  const forged = [h, Buffer.from(JSON.stringify({ ...payload, role: 'PRODUCT_MANAGER' })).toString('base64url'), s].join('.');
  const none = [Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url'), Buffer.from(JSON.stringify({ ...payload, role: 'PRODUCT_MANAGER' })).toString('base64url'), ''].join('.');
  for (const [label, tk] of [['role-tampered', forged], ['alg none', none], ['garbage', 'abc.def.ghi']]) {
    const r = await api('GET', '/deliveries', tk);
    check(`token ${label} -> 401`, r.status === 401, `status ${r.status}`);
  }
  const lo = await api('POST', '/auth/logout', good);
  const after = await api('GET', '/orders', good);
  check('token rejected after logout (server-side revoke)', after.status === 401, `logout ${lo.status}, reuse -> ${after.status}`);
});

test('IDOR: customer B cannot read/cancel customer A orders or invoices', async () => {
  const f = fx();
  const [a, b] = [await token(f.customerA), await token(f.customerB)];
  await clearCart(a);
  const o = await apiBuy(a, f.normal, 1);
  const id = o.data.id;
  const g = await api('GET', `/orders/${id}`, b);
  check("B GET A's order -> 403/404", g.status === 403 || g.status === 404, `status ${g.status}`);
  const inv = await api('GET', `/invoices/${id}`, b);
  check("B GET A's invoice -> 403/404", inv.status === 403 || inv.status === 404, `status ${inv.status} ${JSON.stringify(inv.data).slice(0, 60)}`);
  const c = await api('POST', `/orders/${id}/cancel`, b);
  const st = (await api('GET', `/orders/${id}`, a)).data.status;
  check("B cancel A's order -> rejected, still PROCESSING", is4xx(c.status) && st === 'PROCESSING', `status ${c.status}, order ${st}`);
  const inv2 = await api('GET', `/invoices/${id}`, await token(STAFF.support));
  check("support agent GET a customer's invoice -> 403", inv2.status === 403, `status ${inv2.status}`);
  const hist = (await api('GET', '/orders', b)).data;
  check("A's order not in B's history", !hist.some((x: any) => x.id === id), '');
  for (const bad of ['0', '-1', 'abc', '1.5', '99999999999', "1'%20OR%201=1"]) {
    const r = await api('GET', `/orders/${bad}`, a);
    check(`GET /orders/${bad} -> 4xx (no 500)`, is4xx(r.status), `status ${r.status}`);
  }
});

test('Order rules: cancel only PROCESSING, status sequence enforced, stock restored', async () => {
  const f = fx();
  const a = await token(f.customerA);
  const pm = await token(STAFF.pm);
  await setStock(pm, f.normal, 50);
  await clearCart(a);
  const o1 = await apiBuy(a, f.normal, 2);
  const s1 = await stockOf(f.normal);
  const c1 = await api('POST', `/orders/${o1.data.id}/cancel`, a);
  check('R14 cancel PROCESSING -> ok', c1.status < 300, `status ${c1.status}`);
  check('R14 cancel restores stock', (await stockOf(f.normal)) === s1 + 2, `${s1} -> ${await stockOf(f.normal)}`);
  const c1b = await api('POST', `/orders/${o1.data.id}/cancel`, a);
  check('cancel twice -> rejected', is4xx(c1b.status), `status ${c1b.status}`);
  const sAfter = await setStatus(pm, o1.data.id, 'IN_TRANSIT');
  check('PM cannot ship a CANCELLED order', is4xx(sAfter.status), `status ${sAfter.status}`);

  const o2 = await apiBuy(a, f.normal, 1);
  const skip = await setStatus(pm, o2.data.id, 'DELIVERED');
  check('status PROCESSING -> DELIVERED (skipping in-transit) rejected', is4xx(skip.status), `status ${skip.status}`);
  if (skip.status >= 300) await setStatus(pm, o2.data.id, 'IN_TRANSIT');
  const c2 = await api('POST', `/orders/${o2.data.id}/cancel`, a);
  check('R14 cancel IN_TRANSIT -> rejected', is4xx(c2.status), `status ${c2.status}`);
  await setStatus(pm, o2.data.id, 'DELIVERED');
  const back = await setStatus(pm, o2.data.id, 'IN_TRANSIT');
  check('status DELIVERED -> IN_TRANSIT (backwards) rejected', is4xx(back.status), `status ${back.status}`);
  const c3 = await api('POST', `/orders/${o2.data.id}/cancel`, a);
  check('R14 cancel DELIVERED -> rejected', is4xx(c3.status), `status ${c3.status}`);
  const bogus = await api('PATCH', `/orders/${o2.data.id}/status`, pm, { status: 'CANCELLED' });
  check('PM status CANCELLED/unknown -> 400', bogus.status === 400, `status ${bogus.status}`);
});

test('Manager form validation: prices, stock, fields, hidden products', async () => {
  const f = fx();
  const pm = await token(STAFF.pm);
  const base = { name: 'Bad', model: 'M', distributor: 'D', warrantyStatus: 'W', description: 'D', quantity: 1, price: 10, categoryId: f.categoryId };
  const cases: [string, Record<string, unknown>][] = [
    ['negative price', { price: -5 }],
    ['zero price', { price: 0 }],
    ['3-decimal price', { price: 1.999 }],
    ['negative stock', { quantity: -1 }],
    ['decimal stock', { quantity: 1.5 }],
    ['empty name', { name: '' }],
    ['negative cost', { cost: -1 }],
    ['unknown category', { categoryId: 999999 }],
    ['javascript: image url', { imageUrl: 'javascript:alert(1)' }],
    ['10k-char name', { name: 'n'.repeat(10000) }],
  ];
  for (const [label, over] of cases) {
    const r = await api('POST', '/products', pm, { ...base, serialNumber: `BAD-${label}-${Date.now()}`, ...over });
    check(`create product with ${label} -> 4xx`, is4xx(r.status), `status ${r.status}`);
    if (r.status < 300) await api('DELETE', `/products/${r.data.id}`, pm);
  }
  const dup = await api('POST', '/products', pm, { ...base, serialNumber: `E2E-${f.run}-E2ENormal${f.run}` });
  check('duplicate serial number -> 409/400', is4xx(dup.status), `status ${dup.status}`);
  for (const q of [-1, 1.5, 'abc']) {
    const r = await setStock(pm, f.normal, q as number);
    check(`stock update ${JSON.stringify(q)} -> 400`, r.status === 400, `status ${r.status}`);
  }
  // removed (hidden) product cannot be bought or found
  const tmp = await api('POST', '/products', pm, { ...base, name: `E2E Hidden ${f.run}`, serialNumber: `HID-${Date.now()}` });
  await api('DELETE', `/products/${tmp.data.id}`, pm);
  const add = await api('POST', '/cart/items', await token(f.customerA), { productId: tmp.data.id, quantity: 1 });
  const found = (await api('GET', `/products?search=${encodeURIComponent(`E2E Hidden ${f.run}`)}`)).data.length;
  check('removed product cannot be added to cart', is4xx(add.status), `status ${add.status}`);
  check('removed product not in search', found === 0, `${found} results`);
  const g = await api('POST', '/genres', pm, { name: '' });
  check('genre with empty name -> 400', g.status === 400, `status ${g.status}`);
  const neg = await api('POST', '/genres', pm, { name: 'Rock' });
  check('duplicate genre -> 409/400', is4xx(neg.status), `status ${neg.status}`);
});

test('Auth input: SQL injection, mass assignment, enumeration, bad JSON', async () => {
  const f = fx();
  for (const [label, body] of [
    ["email ' OR 1=1 --", { email: "' OR 1=1 --", password: 'x' }],
    ["password ' OR 1=1 --", { email: f.customerA, password: "' OR '1'='1" }],
    ['empty', {}],
    ['email as object', { email: { $ne: null }, password: 'x' }],
  ] as const) {
    const r = await api('POST', '/auth/login', null, body);
    check(`login ${label} -> 400/401`, (r.status === 400 || r.status === 401) && !r.data?.token, `status ${r.status}`);
  }
  const wrongPw = await api('POST', '/auth/login', null, { email: f.customerA, password: 'WrongPass1!' });
  const noUser = await api('POST', '/auth/login', null, { email: `nobody${Date.now()}@x.io`, password: 'WrongPass1!' });
  check('login: same message for wrong password vs unknown email', wrongPw.status === noUser.status && JSON.stringify(wrongPw.data) === JSON.stringify(noUser.data), `${wrongPw.status}/${noUser.status}`);
  const email = `e2e.mass.${Date.now()}@test.local`;
  const r = await api('POST', '/auth/register', null, { name: 'M', lastname: 'A', email, password: 'Test1234!', taxId: '12345678901', homeAddress: 'Test Street 1, Istanbul', role: 'PRODUCT_MANAGER' });
  const role = (await sql('SELECT role FROM "User" WHERE email=$1', [email]))[0]?.role;
  check('register with role=PRODUCT_MANAGER stays CUSTOMER', role === 'CUSTOMER' || r.status >= 400, `status ${r.status} role ${role}`);
  const dupe = await register(f.customerA);
  check('register duplicate email -> 409/400', is4xx(dupe.status), `status ${dupe.status}`);
  const weak = await api('POST', '/auth/register', null, { name: 'W', lastname: 'P', email: `w${Date.now()}@x.io`, password: '123', taxId: '12345678901', homeAddress: 'Test Street 1, Istanbul' });
  check('register 3-char password -> 400', weak.status === 400, `status ${weak.status}`);
  const badEmail = await api('POST', '/auth/register', null, { name: 'W', lastname: 'P', email: 'not-an-email', password: 'Test1234!', taxId: '12345678901', homeAddress: 'Test Street 1, Istanbul' });
  check('register invalid email -> 400', badEmail.status === 400, `status ${badEmail.status}`);
  const xssName = `<script>alert(1)</script>`;
  const xr = await api('POST', '/auth/register', null, { name: xssName, lastname: '𝄞ü漢', email: `x${Date.now()}@x.io`, password: 'Test1234!', taxId: '12345678901', homeAddress: 'Test Street 1, Istanbul' });
  check('register unicode/script name does not 500', xr.status < 500, `status ${xr.status}`);
  const raw = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":' });
  check('malformed JSON -> 400 (not 500)', raw.status === 400, `status ${raw.status}`);
  const big = await fetch(`${API}/products?search=${'a'.repeat(20000)}`);
  check('20k-char query string does not 500', big.status < 500, `status ${big.status}`);
});

test('Storage: no full card numbers, passwords hashed', async () => {
  const cols = await sql(`SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema='public' AND data_type IN ('text','character varying')`);
  const hits: string[] = [];
  for (const { table_name, column_name } of cols) {
    const r = await sql(`SELECT count(*)::int n FROM "${table_name}" WHERE "${column_name}" LIKE $1`, [`%${CARD.cardNumber}%`]);
    if (r[0].n > 0) hits.push(`${table_name}.${column_name}`);
  }
  // Read only the encryption key from the backend configuration, never its database URL.
  if (!process.env.DATA_ENCRYPTION_KEY) {
    const env = parseEnv(readFileSync(join(__dirname, '../../../backend/.env'), 'utf8'));
    if (!env.DATA_ENCRYPTION_KEY) throw new Error('Missing E2E backend encryption key');
    process.env.DATA_ENCRYPTION_KEY = env.DATA_ENCRYPTION_KEY;
  }
  const orders = await sql<{ cardLast4: string }>('SELECT "cardLast4" FROM "Order"');
  const valid = orders.every(({ cardLast4 }) =>
    isEncrypted(cardLast4) && /^\d{4}$/.test(decrypt(cardLast4)),
  );
  check('test card number 4242424242424242 not stored in any text column', hits.length === 0, hits.join(', '));
  check('Every order stores authenticated ciphertext containing exactly four digits', orders.length > 0 && valid);
  const cvv = cols.filter((c: any) => /cvv|cardNumber|expiry/i.test(c.column_name));
  check('no CVV / card number / expiry columns exist', cvv.length === 0, cvv.map((c: any) => c.column_name).join(','));
  const pw = await sql(`SELECT count(*)::int n FROM "User" WHERE "passwordHash" !~ '^\\$2[aby]\\$'`);
  check('all passwords are bcrypt hashes', pw[0].n === 0, `${pw[0].n} not hashed`);
});

test('R18 concurrency: ~10 parallel browse/search sessions and mixed roles', async () => {
  const f = fx();
  const urls = ['/products', '/products?sort=popularity', `/products?search=rock`, `/products/${f.normal}`, `/products?sort=price_asc`,
    `/products/${f.normal}/comments`, '/products?search=E2E', '/products?genre=Jazz', '/products?sort=newest', `/products?search=${f.keyword}`];
  const res = await Promise.all(Array.from({ length: 3 }).flatMap(() => urls.map((u) => api('GET', u))));
  const bad = res.filter((r) => r.status !== 200).length;
  check('R18 30 parallel browse/search requests all 200', bad === 0, `${bad} failed`);
  const pm = await token(STAFF.pm);
  const [a, b] = [await token(f.customerA), await token(f.customerB)];
  await setStock(pm, f.lastUnit, 3);
  await clearCart(a);
  await clearCart(b);
  await api('POST', '/cart/items', a, { productId: f.lastUnit, quantity: 2 });
  await api('POST', '/cart/items', b, { productId: f.lastUnit, quantity: 2 });
  const mixed = await Promise.all([
    api('POST', '/orders', a, { ...CARD, deliveryAddress: 'X' }),
    api('POST', '/orders', b, { ...CARD, deliveryAddress: 'X' }),
    api('GET', '/deliveries', pm),
    api('GET', '/invoices', await token(STAFF.sales)),
  ]);
  const ok = mixed.slice(0, 2).filter((r) => r.status === 201).length;
  const s = await stockOf(f.lastUnit);
  check('R18 two customers want 2 each of 3 -> one order, stock 1', ok === 1 && s === 1, `orders ${ok}, stock ${s}, ${mixed.map((m) => m.status)}`);
  check('R18 staff requests unaffected', mixed[2].status === 200 && mixed[3].status === 200, '');
  await setStock(pm, f.lastUnit, 1);
  await clearCart(a);
  await clearCart(b);
});
