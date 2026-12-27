import { test, expect } from '@playwright/test';
import { api, apiBuy, check, clearCart, deliveredOrder, fx, token, setStock, STAFF, uiLogin } from '../helpers';

// Demo 1: R5 ratings and comments (only after delivery, 1-5 scale, comments need PM approval)

test('R5 rating/comment blocked: guest, never bought, not yet delivered, out of scale', async ({ page }) => {
  const f = fx();
  const a = await token(f.customerA);
  const pm = await token(STAFF.pm);
  await setStock(pm, f.normal, 50);
  // a product customer A never bought: the stock-0 one
  let r = await api('POST', `/products/${f.soldOut}/ratings`, a, { value: 4 });
  check('R5 rate never-bought product -> rejected', r.status >= 400 && r.status < 500, `status ${r.status}`);
  r = await api('POST', `/products/${f.soldOut}/comments`, a, { content: 'never bought' });
  check('R5 comment never-bought product -> rejected', r.status >= 400 && r.status < 500, `status ${r.status}`);
  // guest
  r = await api('POST', `/products/${f.normal}/ratings`, null, { value: 4 });
  check('R5 guest rating -> 401', r.status === 401, `status ${r.status}`);
  // processing order only (customer B buys lastUnit-like product but not delivered): use normal w/ fresh customer
  const fresh = `e2e.r5.${Date.now()}@test.local`;
  await api('POST', '/auth/register', null, { name: 'Pat', lastname: 'T', email: fresh, password: 'Test1234!', taxId: '12345678901', homeAddress: 'Test Street 1, Istanbul' });
  const t = await token(fresh);
  const o = await apiBuy(t, f.normal, 1);
  r = await api('POST', `/products/${f.normal}/ratings`, t, { value: 5 });
  check('R5 rate while PROCESSING -> rejected', r.status >= 400 && r.status < 500, `status ${r.status}`);
  await api('PATCH', `/orders/${o.data.id}/status`, pm, { status: 'IN_TRANSIT' });
  r = await api('POST', `/products/${f.normal}/comments`, t, { content: 'in transit' });
  check('R5 comment while IN_TRANSIT -> rejected', r.status >= 400 && r.status < 500, `status ${r.status}`);
  // UI shows the "once delivered" note instead of stars
  await uiLogin(page, fresh);
  await page.goto(`/product/${f.normal}`);
  await expect(page.getByText('You can rate this record once it has been delivered to you.')).toBeVisible();
  await expect(page.getByRole('radio', { name: '5 stars' })).toHaveCount(0);
  // out of scale, after delivery
  await api('PATCH', `/orders/${o.data.id}/status`, pm, { status: 'DELIVERED' });
  for (const v of [0, 6, -1, 3.5, 'five', null]) {
    r = await api('POST', `/products/${f.normal}/ratings`, t, { value: v });
    check(`R5 rating value ${JSON.stringify(v)} -> 400`, r.status === 400, `status ${r.status}`);
  }
  for (const [label, content] of [['empty', ''], ['whitespace', '   '], ['1001 chars', 'x'.repeat(1001)]] as const) {
    r = await api('POST', `/products/${f.normal}/comments`, t, { content });
    check(`R5 comment ${label} -> 400`, r.status === 400, `status ${r.status}`);
  }
});

test('R5 delivered: rating shows immediately; comment hidden until approved; rejected never shows; script shown as text', async ({ page, browser }) => {
  const f = fx();
  const stampU = Date.now().toString(36);
  const emailB = `e2e.r5b.${stampU}@test.local`, emailA = `e2e.r5a.${stampU}@test.local`;
  for (const e of [emailA, emailB]) await api('POST', '/auth/register', null, { name: 'Rev', lastname: 'T', email: e, password: 'Test1234!', taxId: '12345678901', homeAddress: 'Test Street 1, Istanbul' });
  const b = await token(emailB);
  const pm = await token(STAFF.pm);
  await setStock(pm, f.normal, 50);
  await clearCart(b);
  await deliveredOrder(b, pm, f.normal);
  const stamp = Date.now().toString(36);
  const good = `Great pressing ${stamp} <script>window.__xss=1;alert(1)</script><b>bold</b>`;
  const bad = `Rejected comment ${stamp}`;
  let dialog = false;
  page.on('dialog', (d) => {
    dialog = true;
    d.dismiss();
  });

  await uiLogin(page, emailB);
  await page.goto(`/product/${f.normal}`);
  // rating shows immediately
  await page.getByRole('radio', { name: '4 stars' }).click();
  await expect(page.locator('.rating-section [role=status]').first()).toBeVisible();
  await expect(page.locator('[aria-label^="Average rating"]').first()).toBeVisible();
  const prod = (await api('GET', `/products/${f.normal}`)).data;
  check('R5 rating stored and averaged', prod.ratingCount >= 1 && prod.averageRating !== null, `avg ${prod.averageRating} n=${prod.ratingCount}`);

  // comment via UI (customer B); a second comment from customer A (also delivered) via API
  await page.goto(`/product/${f.normal}`);
  await page.locator('#comment-text').fill(good);
  await page.getByRole('button', { name: 'Post comment' }).click();
  await expect(page.locator('.comment-form-note.is-success')).toBeVisible();
  const a = await token(emailA);
  await clearCart(a);
  await deliveredOrder(a, pm, f.normal);
  const rc = await api('POST', `/products/${f.normal}/comments`, a, { content: bad });
  expect(rc.status, JSON.stringify(rc.data)).toBeLessThan(300);
  await page.reload();
  await expect(page.getByText(stamp)).toHaveCount(0); // hidden while pending

  // product manager approves one and rejects the other via the UI
  const pmCtx = await browser.newContext();
  const pmPage = await pmCtx.newPage();
  await uiLogin(pmPage, STAFF.pm);
  await pmPage.goto('/manager/comments');
  const goodRow = pmPage.locator('li, article, tr, div.pending-comment').filter({ hasText: `Great pressing ${stamp}` }).last();
  const badRow = pmPage.locator('li, article, tr, div.pending-comment').filter({ hasText: bad }).last();
  await expect(goodRow).toBeVisible();
  // the manager list must show the script as text too
  await goodRow.getByRole('button', { name: 'Approve' }).click();
  await badRow.getByRole('button', { name: 'Reject' }).click();
  await pmPage.getByRole('button', { name: 'Confirm rejection' }).click();
  await expect(pmPage.getByText(bad)).toHaveCount(0);
  await pmCtx.close();

  await page.goto(`/product/${f.normal}`);
  await expect(page.getByText(`Great pressing ${stamp}`)).toBeVisible();
  await expect(page.getByText('<script>', { exact: false }).first()).toBeVisible(); // rendered as text
  await expect(page.getByText(bad)).toHaveCount(0);
  check('R5 XSS: script in comment not executed', !dialog && !(await page.evaluate(() => (window as any).__xss)), '');
  const approved = (await api('GET', `/products/${f.normal}/comments`)).data;
  const list = Array.isArray(approved) ? approved : approved?.comments ?? [];
  check('R5 API lists approved, not rejected', JSON.stringify(list).includes(stamp) && !JSON.stringify(list).includes(bad), '');
});

test('R5 only product managers can moderate comments', async () => {
  const f = fx();
  for (const [who, email] of [['customer', f.customerA], ['sales manager', STAFF.sales], ['support agent', STAFF.support]] as const) {
    const t = await token(email);
    const l = await api('GET', '/comments/pending', t);
    const p = await api('PATCH', '/comments/1', t, { status: 'APPROVED' });
    check(`R5 ${who} list/approve comments -> 403`, l.status === 403 && p.status === 403, `${l.status}/${p.status}`);
  }
});
