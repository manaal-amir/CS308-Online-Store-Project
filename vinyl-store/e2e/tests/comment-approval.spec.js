//E2E-05: a customer comments on a delivered record, the comment stays hidden until
//a product manager approves it, then everyone can see it on the product page
const { test, expect } = require('@playwright/test');
const {
  CUSTOMER,
  PRODUCT_MANAGER,
  DELIVERED_RECORD,
  findProductByName,
  clearPendingComments,
  ensureDeliveredOrder,
  signInThroughUi,
} = require('./helpers');

test('comment is hidden until a product manager approves it', async ({ browser, request }) => {
  const product = await findProductByName(request, DELIVERED_RECORD);
  //only customers who received the record can comment, so make sure that is true
  await ensureDeliveredOrder(request, product.id);
  await clearPendingComments(request, product.id);

  //a unique text, so approved comments from earlier runs do not match
  const commentText = `E2E test comment ${Date.now()}: great pressing, no surface noise.`;

  //each role gets its own browser context, like two different people on two computers
  const customerContext = await browser.newContext();
  const managerContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const customer = await customerContext.newPage();
  const manager = await managerContext.newPage();
  const guest = await guestContext.newPage();

  try {
    await test.step('customer posts a comment on a record they received', async () => {
      await customer.goto(`/sign-in?returnTo=${encodeURIComponent(`/product/${product.id}`)}`);
      await signInThroughUi(customer, CUSTOMER);
      await expect(customer).toHaveURL(new RegExp(`/product/${product.id}$`));

      //the form only appears for customers who received the record; this fails within
      //the 10s expect timeout instead of hanging until the 60s test timeout
      await expect(customer.getByLabel('Your comment')).toBeVisible();
      await customer.getByLabel('Your comment').fill(commentText);
      await customer.getByRole('button', { name: 'Post comment' }).click();
      await expect(customer.getByText(/Your comment is waiting for approval/)).toBeVisible();
    });

    await test.step('the comment is not visible to other visitors yet', async () => {
      await guest.goto(`/product/${product.id}`);
      await expect(guest.getByRole('heading', { level: 1, name: product.name })).toBeVisible();
      await expect(guest.getByText(commentText)).toHaveCount(0);
    });

    await test.step('product manager approves it from the pending list', async () => {
      await manager.goto('/sign-in?returnTo=%2Fmanager%2Fcomments');
      await signInThroughUi(manager, PRODUCT_MANAGER);
      await expect(manager).toHaveURL(/\/manager\/comments$/);
      await expect(manager.getByRole('heading', { name: 'Pending Comments' })).toBeVisible();

      const card = manager.locator('.pending-comment-card').filter({ hasText: commentText });
      await expect(card).toBeVisible();
      await card.getByRole('button', { name: 'Approve' }).click();
      await expect(manager.getByRole('status').filter({ hasText: 'Comment approved successfully.' })).toBeVisible();
      await expect(card).toHaveCount(0);
    });

    await test.step('the approved comment now shows on the product page', async () => {
      await guest.reload();
      await expect(guest.getByText(commentText)).toBeVisible();
    });
  } finally {
    await customerContext.close();
    await managerContext.close();
    await guestContext.close();
  }
});
