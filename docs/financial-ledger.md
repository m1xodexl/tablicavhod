# Financial Ledger (Double-Entry)

All financial movements use an append-only double-entry ledger (`ledger_transactions` + `ledger_entries`) with `idempotency_key` uniqueness.

## Accounts per Currency (`RUB`, `USDT`)
- `TEAM_AVAILABLE`: spendable team balance.
- `TEAM_RESERVED`: funds locked by active orders.
- `SYSTEM_EXTERNAL`: counterparty/external settlement mirror account.
- `REVENUE_POOL`: accumulated processing fee/spread revenue.

## Documented Commission Formula
- `COMMISSION_BPS = 50` (0.50% of `amountRub`, rounded to nearest kopeck using integer `BigInt` arithmetic in `packages/shared/src/utils/money.ts`).
- RUB and USDT are never summed directly; floating-point arithmetic is never used for monetary values.
- Negative `TEAM_AVAILABLE` balance is prevented by locking the wallet row (`FOR UPDATE`) and verifying available balance before debiting.
