-- Safe non-destructive migration for Manual Financial Accounting Refactor
CREATE TYPE "EmployeeRole" AS ENUM ('EMPLOYEE', 'TEAM_LEAD', 'ADMIN');
CREATE TYPE "OperationStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED', 'DISPUTED');
CREATE TYPE "FeeType" AS ENUM ('NONE', 'FIXED_RUB', 'FIXED_USDT', 'PERCENT_RUB');
CREATE TYPE "RequisiteType" AS ENUM ('CARD', 'SBP', 'ACCOUNT', 'OTHER');

-- Add role to employees
ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "role" "EmployeeRole" NOT NULL DEFAULT 'EMPLOYEE';

-- Add reason to audit_logs
ALTER TABLE "audit_logs" ADD COLUMN IF NOT EXISTS "reason" TEXT;

-- Create payment_platforms
CREATE TABLE "payment_platforms" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "description" TEXT,
  "default_fee_type" "FeeType" NOT NULL DEFAULT 'NONE',
  "default_fee_value" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "comment" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_platforms_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payment_platforms_code_key" UNIQUE ("code")
);

-- Create merchants
CREATE TABLE "merchants" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "default_fee_type" "FeeType" NOT NULL DEFAULT 'NONE',
  "default_fee_value" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "comment" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "merchants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "merchants_code_key" UNIQUE ("code")
);

-- Safely extend RequisiteStatus enum for INACTIVE
ALTER TYPE "RequisiteStatus" ADD VALUE IF NOT EXISTS 'INACTIVE';

-- Safely extend requisites table while preserving existing rows
ALTER TABLE "requisites"
  ADD COLUMN IF NOT EXISTS "bank_name" TEXT NOT NULL DEFAULT 'Банк',
  ADD COLUMN IF NOT EXISTS "type" "RequisiteType" NOT NULL DEFAULT 'CARD',
  ADD COLUMN IF NOT EXISTS "masked_identifier" TEXT NOT NULL DEFAULT '****',
  ADD COLUMN IF NOT EXISTS "platform_id" UUID,
  ADD COLUMN IF NOT EXISTS "comment" TEXT;

-- Create operations table
CREATE TABLE "operations" (
  "id" UUID NOT NULL,
  "public_id" TEXT NOT NULL,
  "external_id" TEXT,
  "employee_id" UUID NOT NULL,
  "updated_by_id" UUID,
  "shift_id" UUID,
  "platform_id" UUID NOT NULL,
  "merchant_id" UUID NOT NULL,
  "requisite_id" UUID,
  "rub_amount" DECIMAL(18,2) NOT NULL,
  "buy_rate" DECIMAL(18,4) NOT NULL,
  "sell_rate" DECIMAL(18,4),
  "usdt_amount" DECIMAL(18,4) NOT NULL,
  "platform_fee_type" "FeeType" NOT NULL DEFAULT 'NONE',
  "platform_fee_value" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "platform_fee_rub" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "merchant_fee_type" "FeeType" NOT NULL DEFAULT 'NONE',
  "merchant_fee_value" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "merchant_fee_rub" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "additional_expenses_rub" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "spread_rub" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "spread_percent" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "gross_profit_rub" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "net_profit_rub" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "net_profit_usdt" DECIMAL(18,4) NOT NULL DEFAULT 0,
  "status" "OperationStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "comment" TEXT,
  "document_ref" TEXT,
  "completed_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "operations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "operations_public_id_key" UNIQUE ("public_id"),
  CONSTRAINT "operations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "operations_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "operations_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "operations_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "payment_platforms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "operations_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "operations_requisite_id_fkey" FOREIGN KEY ("requisite_id") REFERENCES "requisites"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "operations_status_created_at_idx" ON "operations"("status", "created_at" DESC);
CREATE INDEX "operations_employee_id_created_at_idx" ON "operations"("employee_id", "created_at" DESC);
CREATE INDEX "operations_platform_id_created_at_idx" ON "operations"("platform_id", "created_at" DESC);
CREATE INDEX "operations_merchant_id_created_at_idx" ON "operations"("merchant_id", "created_at" DESC);
CREATE INDEX "operations_shift_id_idx" ON "operations"("shift_id");
CREATE INDEX "operations_external_id_idx" ON "operations"("external_id");

-- Create system_settings
CREATE TABLE "system_settings" (
  "id" UUID NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'Europe/Moscow',
  "rub_precision" INTEGER NOT NULL DEFAULT 2,
  "usdt_precision" INTEGER NOT NULL DEFAULT 4,
  "rate_precision" INTEGER NOT NULL DEFAULT 4,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);
