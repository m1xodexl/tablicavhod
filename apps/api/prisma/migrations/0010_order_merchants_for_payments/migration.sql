CREATE TABLE "order_merchants" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "default_rate" DECIMAL(18,4) NOT NULL DEFAULT 90.0000,
  "color" TEXT NOT NULL DEFAULT 'blue',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_merchants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_merchants_name_key" UNIQUE ("name")
);

ALTER TABLE "sheet_payments"
  ADD COLUMN "merchant_id" UUID,
  ADD COLUMN "merchant_name" TEXT;

ALTER TABLE "sheet_payments"
  ADD CONSTRAINT "sheet_payments_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "order_merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
