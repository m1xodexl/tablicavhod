ALTER TABLE "sheet_payments" ADD COLUMN "lost_at" TIMESTAMPTZ(6);
CREATE TABLE "work_movements" (
  "id" UUID PRIMARY KEY, "employee_id" UUID NOT NULL, "employee_name" TEXT NOT NULL,
  "amount" DECIMAL(18,4) NOT NULL, "comment" TEXT NOT NULL DEFAULT '',
  "period" "SheetShiftPeriod" NOT NULL, "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "work_movements_created_at_idx" ON "work_movements" ("created_at");
CREATE TABLE "deleted_sheet_items" (
  "id" UUID PRIMARY KEY, "order_id" UUID NOT NULL, "employee_id" UUID NOT NULL, "shift_id" UUID,
  "order_number" INTEGER NOT NULL, "kind" TEXT NOT NULL, "amount" DECIMAL(18,2) NOT NULL,
  "payload" JSONB NOT NULL, "deleted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "deleted_sheet_items_employee_id_deleted_at_idx" ON "deleted_sheet_items" ("employee_id","deleted_at");
CREATE TABLE "work_day_reports" (
  "day" TEXT PRIMARY KEY, "totals" JSONB NOT NULL, "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
