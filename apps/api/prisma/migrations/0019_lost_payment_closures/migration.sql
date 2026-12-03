CREATE TABLE "lost_payment_closures" (
  "id" UUID NOT NULL PRIMARY KEY,
  "payment_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "order_number" INTEGER NOT NULL,
  "closed_by_id" UUID NOT NULL,
  "closed_by_name" TEXT NOT NULL,
  "shift_id" UUID NOT NULL,
  "rub_amount" DECIMAL(18,2) NOT NULL,
  "usdt_amount" DECIMAL(18,4) NOT NULL,
  "closed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "lost_payment_closures_shift_id_idx" ON "lost_payment_closures" ("shift_id");
