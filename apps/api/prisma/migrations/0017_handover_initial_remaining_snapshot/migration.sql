-- Safe, non-destructive migration for handover initial remaining/paid snapshot

ALTER TABLE "sheet_orders"
  ADD COLUMN IF NOT EXISTS "handover_initial_remaining_rub" DECIMAL(18, 2),
  ADD COLUMN IF NOT EXISTS "handover_initial_paid_rub" DECIMAL(18, 2);
