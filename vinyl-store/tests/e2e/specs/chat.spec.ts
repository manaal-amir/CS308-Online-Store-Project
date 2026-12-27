import { expect, test, type Page } from '@playwright/test';
import { STAFF, uiLogin } from '../helpers';

async function send(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('log')).toContainText(text);
}

test('guest and support agent exchange live messages and end the chat', async ({ page, browser }) => {
  const question = `Delivery question ${Date.now()}`;
  await page.goto('/shop');
  await page.getByRole('button', { name: 'Support chat' }).click();
  await send(page, question);

  const agent = await browser.newPage();
  try {
    await uiLogin(agent, STAFF.support);
    await agent.goto('/manager/support');
    const row = agent.locator('.agent-queue-row').filter({ hasText: question });
    await row.getByRole('button', { name: /Claim chat/ }).click();
    await expect(agent.getByRole('log')).toContainText(question);
    const reply = 'Your record ships tomorrow.';
    await send(agent, reply);
    await expect(page.getByRole('log')).toContainText(reply);
    agent.once('dialog', dialog => dialog.accept());
    await agent.getByRole('button', { name: 'End Chat' }).click();
    await expect(page.getByRole('button', { name: 'Start new chat' })).toBeVisible();
  } finally {
    await agent.close();
  }
});
