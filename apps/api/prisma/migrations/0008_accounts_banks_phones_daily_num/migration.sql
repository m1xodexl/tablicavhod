-- Accounts, Banks, Multiple Phones per Order & Daily Sequential Numbering
CREATE TABLE "order_accounts" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT NOT NULL DEFAULT 'indigo',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_accounts_name_key" UNIQUE ("name")
);

CREATE TABLE "order_banks" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT NOT NULL DEFAULT 'slate',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_banks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_banks_name_key" UNIQUE ("name")
);

ALTER TABLE "sheet_orders"
  ADD COLUMN "daily_date" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "daily_number" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "account_id" UUID,
  ADD COLUMN "bank_id" UUID;

ALTER TABLE "sheet_orders"
  ADD CONSTRAINT "sheet_orders_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "order_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "sheet_orders_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "order_banks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "sheet_orders_daily_date_daily_number_idx" ON "sheet_orders"("daily_date", "daily_number");
CREATE INDEX "sheet_orders_account_id_idx" ON "sheet_orders"("account_id");

CREATE TABLE "sheet_order_phones" (
  "id" UUID NOT NULL,
  "sheet_order_id" UUID NOT NULL,
  "phone" TEXT NOT NULL,
  "bank_id" UUID,
  "bank_name" TEXT,
  "requisite" TEXT,
  "comment" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sheet_order_phones_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sheet_order_phones_sheet_order_id_fkey" FOREIGN KEY ("sheet_order_id") REFERENCES "sheet_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "sheet_order_phones_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "order_banks"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "sheet_order_phones_sheet_order_id_sort_order_idx" ON "sheet_order_phones"("sheet_order_id", "sort_order");

ALTER TABLE "sheet_payments"
  ADD COLUMN "bank_id" UUID;

ALTER TABLE "sheet_payments"
  ADD CONSTRAINT "sheet_payments_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "order_banks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
