import { expect, test } from 'playwright/test';

test.skip(!process.env.E2E_ADMIN_NAME || !process.env.E2E_ADMIN_PASSWORD, 'Set E2E_ADMIN_NAME and E2E_ADMIN_PASSWORD for the read-only browser smoke test');

test('administrator can inspect lost payments and stored shift reports', async ({ page }) => {
  const adminName = process.env.E2E_ADMIN_NAME;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD;

  await page.goto('/select-employee');
  await page.getByRole('button', { name: new RegExp(adminName!, 'i') }).click();
  await page.getByPlaceholder('Введите пароль...').fill(adminPassword!);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole('link', { name: 'Потеряшки' }).click();
  await expect(page).toHaveURL(/\/lost-payments/);
  await expect(page.getByRole('heading', { name: 'Потеряшки' })).toBeVisible();

  await page.getByRole('link', { name: 'Отчёты по сменам' }).click();
  await expect(page).toHaveURL(/\/shift-reports/);
  await expect(page.getByText('Отчёты по сменам').first()).toBeVisible();
});
