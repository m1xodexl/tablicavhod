ALTER TABLE "sheet_payments"
  ADD COLUMN IF NOT EXISTS "platform_order_id" TEXT;

ALTER TABLE "lost_payment_closures"
  ADD COLUMN IF NOT EXISTS "platform_order_id" TEXT,
  ADD COLUMN IF NOT EXISTS "closing_comment" TEXT;
