BEGIN;
-- Preserve the recipient even if its original order phone is edited or deleted.
-- Leave historical payments unchanged. A missing request ID is not a deduplication key.
ALTER TABLE "sheet_payments"
  ADD COLUMN "phone_id" UUID,
  ADD COLUMN "recipient_phone" TEXT,
  ADD COLUMN "recipient_full_name" TEXT,
  ADD COLUMN "client_request_id" UUID;

CREATE UNIQUE INDEX "sheet_payments_sheet_order_id_client_request_id_key"
  ON "sheet_payments" ("sheet_order_id", "client_request_id");
COMMIT;
