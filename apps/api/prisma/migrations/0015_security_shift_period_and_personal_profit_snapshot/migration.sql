-- Safe, non-destructive migration for:
-- 1. Employee passwordHash (scrypt salt:hash, nullable for safe first-login setup on existing accounts)
-- 2. Shift shiftPeriod (nullable so existing shifts without unambiguous period are flagged for review)
-- 3. SheetOrder appliedPersonalProfitPercent (historical snapshot of source personalProfitPercent)

ALTER TABLE "employees"
  ADD COLUMN IF NOT EXISTS "password_hash" TEXT;

ALTER TABLE "shifts"
  ADD COLUMN IF NOT EXISTS "shift_period" "SheetShiftPeriod";

ALTER TABLE "sheet_orders"
  ADD COLUMN IF NOT EXISTS "applied_personal_profit_percent" DECIMAL(8, 4);
