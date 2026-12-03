-- Configurable Dictionaries & Google-Sheets-style Orders + Payments
CREATE TABLE "order_categories" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "profit_percent" DECIMAL(8,4),
  "color" TEXT NOT NULL DEFAULT 'blue',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_categories_name_key" UNIQUE ("name")
);

CREATE TABLE "order_status_configs" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT NOT NULL DEFAULT 'green',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_status_configs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_status_configs_name_key" UNIQUE ("name")
);

CREATE TABLE "order_source_configs" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT NOT NULL DEFAULT 'slate',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_source_configs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_source_configs_name_key" UNIQUE ("name")
);

CREATE TABLE "sheet_orders" (
  "id" UUID NOT NULL,
  "order_number" SERIAL NOT NULL,
  "external_id" TEXT,
  "employee_id" UUID NOT NULL,
  "shift_id" UUID,
  "category_id" UUID,
  "source_id" UUID,
  "status_id" UUID,
  "account_name" TEXT,
  "telegram" TEXT,
  "phone" TEXT,
  "full_name" TEXT,
  "bank_name" TEXT,
  "rate" DECIMAL(18,4) NOT NULL DEFAULT 90.0000,
  "rub_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "usdt_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "paid_rub" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "remaining_rub" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "applied_profit_percent" DECIMAL(8,4),
  "profit_rub" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "profit_usdt" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "comment" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sheet_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sheet_orders_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "sheet_orders_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "sheet_orders_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "order_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "sheet_orders_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "order_source_configs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "sheet_orders_status_id_fkey" FOREIGN KEY ("status_id") REFERENCES "order_status_configs"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "sheet_payments" (
  "id" UUID NOT NULL,
  "sheet_order_id" UUID NOT NULL,
  "rub_amount" DECIMAL(18,2) NOT NULL,
  "rate" DECIMAL(18,4) NOT NULL,
  "usdt_amount" DECIMAL(18,4) NOT NULL,
  "bank_name" TEXT,
  "requisite" TEXT,
  "comment" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sheet_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sheet_payments_sheet_order_id_fkey" FOREIGN KEY ("sheet_order_id") REFERENCES "sheet_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "sheet_orders_employee_id_created_at_idx" ON "sheet_orders"("employee_id", "created_at" DESC);
CREATE INDEX "sheet_orders_shift_id_idx" ON "sheet_orders"("shift_id");
CREATE INDEX "sheet_orders_status_id_idx" ON "sheet_orders"("status_id");
CREATE INDEX "sheet_orders_category_id_idx" ON "sheet_orders"("category_id");
CREATE INDEX "sheet_orders_source_id_idx" ON "sheet_orders"("source_id");
CREATE INDEX "sheet_payments_sheet_order_id_created_at_idx" ON "sheet_payments"("sheet_order_id", "created_at");
