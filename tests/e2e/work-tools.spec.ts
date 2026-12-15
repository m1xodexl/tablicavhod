import { expect, test } from 'playwright/test';

test('admin can read movements, daily summary and trash on desktop and phone', async ({ page }) => {
  test.skip(
    !process.env.E2E_ADMIN_NAME || !process.env.E2E_ADMIN_PASSWORD,
    'Set E2E admin credentials',
  );
  await page.goto('/select-employee');
  await page.getByRole('button').filter({ hasText: process.env.E2E_ADMIN_NAME! }).first().click();
  await page.getByLabel('Пароль', { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('link', { name: 'Движения', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Скопировать движения' })).toBeVisible();
  await page.getByRole('button', { name: 'Вечер', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Вечер', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('link', { name: 'Корзина', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Удалённые заявки и платежи' })).toBeVisible();
  await page.getByRole('link', { name: 'Итоги дня', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Эффективность сотрудников' })).toBeVisible();
  await page.getByRole('button', { name: '30 дней', exact: true }).click();
  await expect(page.getByText('Итоги по периодам')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/daily', '/movements', '/trash']) {
    await page.goto(route);
    const main = page.getByRole('main');
    await expect(main).toBeVisible();
    await expect.poll(() => main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  }
});
