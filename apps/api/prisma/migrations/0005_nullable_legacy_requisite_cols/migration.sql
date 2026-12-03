-- Allow creating new manual accounting requisites without legacy P2P columns
ALTER TABLE "requisites"
  ALTER COLUMN "bank_id" DROP NOT NULL,
  ALTER COLUMN "name" DROP NOT NULL,
  ALTER COLUMN "payment_method" DROP NOT NULL,
  ALTER COLUMN "masked_number" DROP NOT NULL,
  ALTER COLUMN "min_amount" DROP NOT NULL,
  ALTER COLUMN "max_amount" DROP NOT NULL,
  ALTER COLUMN "daily_limit" DROP NOT NULL;
