import { expect, test, type Page } from 'playwright/test';

async function checkOrderLayouts(page: Page) {
  const full = page.getByRole('button', { name: 'Все поля', exact: true });
  const brief = page.getByRole('button', { name: 'Кратко', exact: true });
  await expect(full).toHaveAttribute('aria-pressed', 'true');
  const table = page.getByRole('table');
  const original = page.viewportSize()!;
  for (const width of new Set([original.width, 1280, 1024])) {
    await page.setViewportSize({ ...original, width });
    for (const mode of [full, brief]) {
      await mode.click();
      await expect(mode).toHaveAttribute('aria-pressed', 'true');
      await expect(table).toBeVisible();
      await expect.poll(() => table.evaluate((el) => {
        const viewport = el.parentElement!;
        return viewport.scrollWidth <= viewport.clientWidth &&
          el.getBoundingClientRect().right <= innerWidth;
      })).toBe(true);
    }
  }
  await page.setViewportSize(original);
  await full.click();
  await expect(table.getByRole('columnheader', { name: 'Аккаунт', exact: true })).toBeVisible();
  const expand = page.getByRole('button', { name: 'Развернуть чеки', exact: true });
  if (await expand.isVisible()) {
    await expand.click();
    await expect(table.getByLabel('Рубли чека 1', { exact: true }).first()).toBeVisible();
    await expect.poll(() => table.evaluate((el) => el.parentElement!.scrollWidth - el.parentElement!.clientWidth)).toBe(0);
    await page.getByRole('button', { name: 'Свернуть чеки', exact: true }).click();
  }
}

test('administrator can switch table layouts and navigate on a phone', async ({ page }) => {
  test.skip(!process.env.E2E_ADMIN_NAME || !process.env.E2E_ADMIN_PASSWORD, 'Set E2E admin credentials');
  await page.goto('/select-employee');
  await page.getByRole('button').filter({ hasText: process.env.E2E_ADMIN_NAME! }).first().click();
  await page.getByLabel('Пароль', { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.getByRole('link', { name: 'Таблица заявок' }).click();

  await expect(page).toHaveURL(/\/sheet$/);
  await checkOrderLayouts(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('table')).toBeHidden();
  await page.getByRole('button', { name: 'Фильтры' }).click();
  await expect(page.getByLabel('Аккаунт', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Развернуть панель' }).click();
  await page.getByRole('link', { name: 'Финансы' }).click();
  await expect(page.getByRole('heading', { name: 'Финансовая аналитика' })).toBeVisible();
  await expect(page.getByText('Чистая прибыль', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/NaN%/)).toHaveCount(0);
});

test('team lead can view own and team orders without horizontal scrolling', async ({ page }) => {
  test.skip(!process.env.E2E_LEAD_NAME || !process.env.E2E_LEAD_PASSWORD, 'Set E2E lead credentials');
  await page.goto('/select-employee');
  await page.getByRole('button').filter({ hasText: process.env.E2E_LEAD_NAME! }).first().click();
  await page.getByLabel('Пароль', { exact: true }).fill(process.env.E2E_LEAD_PASSWORD!);
  await page.getByRole('button', { name: 'Войти без смены', exact: true }).click();
  for (const name of ['Заявки сотрудников', 'Таблица заявок']) {
    await page.getByRole('link', { name, exact: true }).click();
    await checkOrderLayouts(page);
  }
});
