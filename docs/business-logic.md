# Business Logic

## Individual Shifts & Breaks
- Each operator has an independent shift (`shifts` table). Multiple operators can work simultaneously against the shared team queue.
- Starting a shift while one is already active resumes the existing shift instead of creating a duplicate.
- Taking a break (`ON_BREAK`) blocks accepting new orders (`POST /orders/:id/accept`) while keeping already-assigned orders actionable.
- Finishing a shift (`POST /shifts/:id/finish`) is blocked if the operator still has active orders (`ACCEPTED`, `AWAITING_PAYMENT`, `PAYMENT_REPORTED`, `PAYMENT_VERIFICATION`, `AWAITING_USDT_RELEASE`, `DISPUTED`). On completion, a `ShiftReport` snapshot is persisted.

## Concurrency & Order Locking
- Order acceptance runs inside `prisma.$transaction` using `SELECT ... FROM orders WHERE id = $1 FOR UPDATE`.
- If another operator already accepted the order, the API returns HTTP `409 Conflict` with `"Заявку уже принял другой сотрудник"`.
