# Таблица Входа

Локальный интерактивный веб-терминал для сотрудников P2P-процессинга (направление **IN**: покупка USDT за RUB).

> Все финансовые операции, банки, реквизиты и чеки в текущей версии являются локальной **Sandbox-симуляцией**. Реальные банки, биржи и платёжные шлюзы не подключены.

## Технологический стек

- **Frontend:** React 18, TypeScript (strict), Vite, Tailwind CSS, Radix UI, TanStack Query, TanStack Table, Zustand, React Router, Recharts, Socket.IO Client
- **Backend:** Node.js LTS, NestJS, TypeScript, Prisma ORM, WebSocket (Socket.IO), Swagger (`/docs`), Zod
- **Database:** PostgreSQL 17 (транзакции, частичные уникальные индексы, `NUMERIC(18,2)`, `TIMESTAMPTZ`, Double-Entry Ledger)
- **Testing & Tooling:** npm Workspaces, Vitest, Playwright, ESLint, Prettier

## Системные требования

- **Node.js** `>= 20.18.0` (рекомендуется LTS 22.x)
- **npm** `>= 10.0.0`
- **PostgreSQL 17** (локальный экземпляр на `localhost:5432`, без Docker)

## Быстрый старт (без Docker)

### 1. Создание пользователя и базы данных PostgreSQL

Подключитесь к локальному PostgreSQL (через `psql` или pgAdmin) и выполните:

```sql
CREATE USER processing_user WITH PASSWORD '0f89e1894550c1f16fdb480deccfc0944236c8aa12877e3684dab63335b865d6';
CREATE DATABASE processing_dev OWNER processing_user;
GRANT ALL PRIVILEGES ON DATABASE processing_dev TO processing_user;
```

### 2. Настройка `.env`

Скопируйте `.env.example` в `.env` и укажите ваш пароль:

```bash
cp .env.example .env
```

Пример `.env`:

```env
DATABASE_URL=postgresql://processing_user:0f89e1894550c1f16fdb480deccfc0944236c8aa12877e3684dab63335b865d6@localhost:5432/processing_dev
API_PORT=3001
FRONTEND_URL=http://localhost:5173
STORAGE_PATH=./storage
SANDBOX_MODE=true
SIMULATOR_ENABLED=true
NODE_ENV=development
```

### 3. Установка зависимостей, миграции, seed и запуск

```bash
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Адреса после запуска:
- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:3001/api/v1
- **Swagger UI:** http://localhost:3001/docs
- **PostgreSQL:** `localhost:5432`

## Доступные команды

| Команда | Описание |
| --- | --- |
| `npm run dev` | Одновременный запуск Frontend и Backend (`concurrently`) |
| `npm run dev:web` | Запуск только Frontend (Vite) |
| `npm run dev:api` | Запуск только Backend (NestJS) |
| `npm run build` | Сборка `shared`, `api` и `web` |
| `npm run lint` | Проверка ESLint |
| `npm run typecheck` | Проверка TypeScript во всех workspaces |
| `npm run test` | Запуск unit/integration тестов (Vitest) |
| `npm run test:e2e` | Запуск E2E тестов (Playwright) |
| `npm run db:generate` | Генерация Prisma Client |
| `npm run db:migrate` | Применение миграций PostgreSQL |
| `npm run db:seed` | Заполнение БД демонстрационными данными (идемпотентно) |
| `npm run db:studio` | Открытие Prisma Studio |
| `npm run db:reset` | Безопасный сброс локальной тестовой БД с подтверждением |

## Симулятор (Sandbox)

В разделе **Настройки → Симулятор поступления заявок** доступны:
- Запуск/остановка автоматического потока заявок в реальном времени (WebSocket)
- Пресеты нагрузки: `Quiet Shift`, `Normal Load`, `Peak Load`, `Incident`, `Stress Test`
- Пакетное создание: `1`, `10`, `100`, `1000` заявок
- Сценарии: сверхкрупная заявка (недостаточный баланс), просрочка SLA, открытие апелляции, ошибка API

## Типичные ошибки и их решение

- **`ECONNREFUSED 127.0.0.1:5432`** — служба PostgreSQL не запущена. Запустите PostgreSQL (в Windows: `Services -> postgresql-x64-17`) и проверьте `DATABASE_URL` в `.env`.
- **`password authentication failed`** — проверьте логин/пароль в `DATABASE_URL` и права пользователя `processing_user`.
- **`Не выбран профиль сотрудника`** — выберите сотрудника на стартовом экране `/select-employee`.

## Дополнительная документация

- [Архитектура проекта](docs/architecture.md)
- [База данных и ограничения](docs/database.md)
- [Бизнес-логика смен и обработки](docs/business-logic.md)
- [Жизненный цикл заявки (State Machine)](docs/order-lifecycle.md)
- [Финансовый учёт (Double-Entry Ledger)](docs/financial-ledger.md)
- [REST API и WebSocket](docs/api.md)
- [UX-решения](docs/ux-decisions.md)
- [Тестирование](docs/testing.md)
