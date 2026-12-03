-- Safe, non-destructive migration for handover tracking on sheet_orders

ALTER TABLE "sheet_orders"
  ADD COLUMN IF NOT EXISTS "handover_state" TEXT,
  ADD COLUMN IF NOT EXISTS "handover_from_employee_id" UUID,
  ADD COLUMN IF NOT EXISTS "handover_from_shift_id" UUID,
  ADD COLUMN IF NOT EXISTS "handover_target_employee_id" UUID,
  ADD COLUMN IF NOT EXISTS "handover_assigned_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "handover_initiated_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "handover_claimed_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "handover_comment" TEXT;

CREATE INDEX IF NOT EXISTS "sheet_orders_handover_state_idx" ON "sheet_orders"("handover_state");
