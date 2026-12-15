import { expect, test } from 'playwright/test';

test.skip(
  !process.env.E2E_ADMIN_NAME || !process.env.E2E_ADMIN_PASSWORD,
  'Set E2E admin credentials',
);

test('administrator can switch table layouts and navigate on a phone', async ({ page }) => {
  await page.goto('/select-employee');
  await page.getByRole('button').filter({ hasText: process.env.E2E_ADMIN_NAME! }).first().click();
  await page.getByLabel('Пароль', { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.getByRole('link', { name: 'Таблица заявок' }).click();

  await expect(page).toHaveURL(/\/sheet$/);
  await expect(page.getByRole('button', { name: 'Кратко' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const table = page.getByRole('table');
  await expect(table).toBeVisible();
  await expect
    .poll(() =>
      table.evaluate((el) => {
        const viewport = el.parentElement!;
        return (
          viewport.scrollWidth <= viewport.clientWidth &&
          el.getBoundingClientRect().right <= innerWidth
        );
      }),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Все поля' }).click();
  await expect(table.getByRole('columnheader', { name: 'Аккаунт', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Кратко' }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(table).toBeHidden();
  await page.getByRole('button', { name: 'Фильтры' }).click();
  await expect(page.getByLabel('Аккаунт', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Развернуть панель' }).click();
  await page.getByRole('link', { name: 'Финансы' }).click();
  await expect(page.getByRole('heading', { name: 'Финансовая аналитика' })).toBeVisible();
  await expect(page.getByText('Чистая прибыль', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/NaN%/)).toHaveCount(0);
});
