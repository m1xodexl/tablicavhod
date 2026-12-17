ALTER TABLE "work_movements" ADD COLUMN "shift_id" UUID REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "day" TEXT;

UPDATE "work_movements" m SET "shift_id" = (
  SELECT s."id" FROM "shifts" s
  WHERE s."employee_id" = m."employee_id" AND s."started_at" <= m."created_at"
    AND (s."ended_at" IS NULL OR s."ended_at" > m."created_at")
    AND s."shift_period" = m."period"
  ORDER BY s."started_at" DESC LIMIT 1
);
UPDATE "work_movements" m SET "day" = to_char(
  COALESCE((SELECT s."started_at" FROM "shifts" s WHERE s."id" = m."shift_id"), m."created_at")
  AT TIME ZONE 'Europe/Moscow', 'YYYY-MM-DD');
ALTER TABLE "work_movements" ALTER COLUMN "day" SET NOT NULL;
CREATE INDEX "work_movements_day_period_idx" ON "work_movements"("day", "period");
CREATE INDEX "work_movements_shift_id_idx" ON "work_movements"("shift_id");
