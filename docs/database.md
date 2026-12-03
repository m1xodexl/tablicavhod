# Database Schema & Constraints

PostgreSQL 17 is the single source of truth via Prisma ORM (`apps/api/prisma/schema.prisma`) and SQL migrations (`apps/api/prisma/migrations/0001_init/migration.sql`).

Key invariants enforced at the database level:
- **UUIDs** for all internal primary keys and human-readable `public_id` (`ORD-...`) for orders.
- **Partial Unique Indexes**:
  - `shifts_one_active_per_employee_uidx`: guarantees at most one active (`WORKING` or `ON_BREAK`) shift per employee.
  - `shift_breaks_one_open_per_shift_uidx`: guarantees at most one open break (`ended_at IS NULL`) per shift.
- **Unique Constraints**: `(source, external_id)` on `orders`, `idempotency_key` on `ledger_transactions`, `order_id` on `balance_reservations`.
- **Check Constraints**: positive order amounts & exchange rates, positive reservation amounts, non-negative requisite limits (`max_amount >= min_amount`).
- **Monetary Precision**: `DECIMAL(18, 2)` for RUB/USDT amounts, `DECIMAL(18, 4)` for exchange rates, `TIMESTAMPTZ(6)` for all timestamps in UTC.
