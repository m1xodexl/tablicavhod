ALTER TABLE "order_source_configs"
  ADD COLUMN "personal_profit_percent" DECIMAL(8,4) NOT NULL DEFAULT 20.0000;

ALTER TABLE "order_merchants"
  ADD COLUMN "group_name" TEXT,
  ADD COLUMN "coefficient" DECIMAL(10,4) NOT NULL DEFAULT 1.0000;

ALTER TABLE "sheet_orders"
  ADD COLUMN "personal_profit_usdt" DECIMAL(18,4) NOT NULL DEFAULT 0;

ALTER TABLE "sheet_payments"
  ADD COLUMN "coefficient" DECIMAL(10,4) NOT NULL DEFAULT 1.0000,
  ADD COLUMN "effective_usdt" DECIMAL(18,4) NOT NULL DEFAULT 0;

UPDATE "sheet_payments" SET "effective_usdt" = "usdt_amount" WHERE "effective_usdt" = 0;
