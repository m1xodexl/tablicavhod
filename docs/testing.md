# Тестирование

## Автоматические тесты

Команда `npm run test` запускает тесты Vitest общего кода, API и сайта:

- `packages/shared/src/utils/__tests__/finance.spec.ts` — финансовые расчёты и форматирование;
- `apps/api/src/modules/__tests__/` — проверки бизнес-логики API;
- `apps/web/src/shared/lib/__tests__/export.spec.ts` — экспорт отчётов.

## Проверка в браузере

`tests/e2e/processing.spec.ts` проверяет вход администратора и открытие потеряшек и отчётов по сменам. Playwright запускает сценарий для трёх размеров экрана: 1920×1080, 1440×900 и 1366×768.

Перед запуском `npm run test:e2e` должны работать PostgreSQL, API и сайт. Необходимо задать переменные окружения `E2E_ADMIN_NAME` и `E2E_ADMIN_PASSWORD`; без них тест пропускается. Для запуска используется установленный Google Chrome.
