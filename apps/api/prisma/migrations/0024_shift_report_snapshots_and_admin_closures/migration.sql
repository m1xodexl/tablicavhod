CREATE TABLE "shift_report_snapshots" (
  "shift_id" UUID NOT NULL PRIMARY KEY,
  "summary" JSONB NOT NULL,
  "detail" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_report_snapshots_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "lost_payment_closures" ALTER COLUMN "shift_id" DROP NOT NULL;
