-- CreateEnum
CREATE TYPE "SheetShiftPeriod" AS ENUM ('NIGHT', 'MORNING', 'EVENING');

-- AlterTable order_merchants: per-shift coefficients according to sheet СПР
ALTER TABLE "order_merchants"
  ADD COLUMN "night_coefficient" DECIMAL(10,4),
  ADD COLUMN "morning_coefficient" DECIMAL(10,4),
  ADD COLUMN "evening_coefficient" DECIMAL(10,4);

UPDATE "order_merchants"
SET
  "night_coefficient" = COALESCE("night_coefficient", "coefficient"),
  "morning_coefficient" = COALESCE("morning_coefficient", "coefficient"),
  "evening_coefficient" = COALESCE("evening_coefficient", "coefficient");

UPDATE "order_merchants"
SET
  "night_coefficient" = 0.9400,
  "morning_coefficient" = 0.9450,
  "evening_coefficient" = 0.9450
WHERE "name" = 'PayLord Apex';

-- AlterTable sheet_orders: shift period (NIGHT 00-07, MORNING 08-15, EVENING 16-23 MSK)
ALTER TABLE "sheet_orders"
  ADD COLUMN "shift_period" "SheetShiftPeriod" NOT NULL DEFAULT 'MORNING';

UPDATE "sheet_orders"
SET "shift_period" = CASE
  WHEN EXTRACT(HOUR FROM ("created_at" AT TIME ZONE 'Europe/Moscow')) < 8 THEN 'NIGHT'::"SheetShiftPeriod"
  WHEN EXTRACT(HOUR FROM ("created_at" AT TIME ZONE 'Europe/Moscow')) < 16 THEN 'MORNING'::"SheetShiftPeriod"
  ELSE 'EVENING'::"SheetShiftPeriod"
END;

-- AlterTable sheet_payments: do not silently default missing merchant to coefficient 1.0
ALTER TABLE "sheet_payments"
  ALTER COLUMN "coefficient" DROP NOT NULL,
  ALTER COLUMN "coefficient" DROP DEFAULT;

UPDATE "sheet_payments"
SET "coefficient" = NULL, "effective_usdt" = 0
WHERE "merchant_id" IS NULL;
