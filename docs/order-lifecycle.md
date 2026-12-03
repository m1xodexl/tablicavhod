# Order Lifecycle (State Machine)

Direction: **IN** (buying USDT for RUB).

## Main Happy Path
`NEW` -> `ACCEPTED` -> `AWAITING_PAYMENT` -> `PAYMENT_REPORTED` -> `PAYMENT_VERIFICATION` -> `AWAITING_USDT_RELEASE` -> `COMPLETED`

## Rules & Side Transitions
- **Accept (`NEW -> AWAITING_PAYMENT`)**: requires active `WORKING` shift (not on break), locks order row, checks available RUB balance, creates `BalanceReservation` and `RESERVE` ledger transaction.
- **Report Payment (`ACCEPTED / AWAITING_PAYMENT -> PAYMENT_REPORTED`)**: marks simulated RUB transfer as sent.
- **Verify Payment (`PAYMENT_REPORTED / PAYMENT_VERIFICATION -> AWAITING_USDT_RELEASE` or `DISPUTED`)**: if `CONFIRMED`, settles the RUB reservation (`PAYMENT_SETTLE`); if `MISMATCH` or `FAILED`, opens a `Dispute` and transitions the order to `DISPUTED`.
- **Confirm USDT & Complete (`AWAITING_USDT_RELEASE -> COMPLETED`)**: credits USDT (`USDT_CREDIT`) and team revenue (`REWARD`). Double completion is rejected.
- **Cancel (`NEW / ACCEPTED / AWAITING_PAYMENT -> CANCELLED`)**: releases active RUB reserve (`RELEASE_RESERVE`). Direct cancellation is blocked once payment has been reported/settled; disputes must be used instead.
