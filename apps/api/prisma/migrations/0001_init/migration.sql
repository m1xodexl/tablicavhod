-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('WORKING', 'ON_BREAK', 'FINISHED');
CREATE TYPE "OrderDirection" AS ENUM ('IN');
CREATE TYPE "OrderStatus" AS ENUM (
  'NEW', 'ACCEPTED', 'AWAITING_PAYMENT', 'PAYMENT_REPORTED',
  'PAYMENT_VERIFICATION', 'AWAITING_USDT_RELEASE', 'COMPLETED',
  'CANCELLED', 'EXPIRED', 'DISPUTED'
);
CREATE TYPE "PaymentMethod" AS ENUM ('SBP', 'CARD_TRANSFER', 'ACCOUNT_TRANSFER');
CREATE TYPE "RequisiteStatus" AS ENUM ('ACTIVE', 'PAUSED', 'UNDER_REVIEW', 'LIMIT_EXHAUSTED', 'ARCHIVED');
CREATE TYPE "Currency" AS ENUM ('RUB', 'USDT');
CREATE TYPE "LedgerAccountType" AS ENUM ('TEAM_AVAILABLE', 'TEAM_RESERVED', 'SYSTEM_EXTERNAL', 'REVENUE_POOL');
CREATE TYPE "LedgerTransactionType" AS ENUM (
  'DEPOSIT', 'RESERVE', 'RELEASE_RESERVE', 'PAYMENT_SETTLE', 'USDT_CREDIT', 'REWARD', 'ADJUSTMENT'
);
CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVE', 'RELEASED', 'SETTLED');
CREATE TYPE "DisputeReason" AS ENUM (
  'PAYMENT_NOT_CONFIRMED', 'AMOUNT_MISMATCH', 'PAYMENT_DETAILS_ERROR',
  'USDT_NOT_CONFIRMED', 'TECHNICAL_ERROR', 'OTHER'
);
CREATE TYPE "DisputePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'AWAITING_RESPONSE', 'RESOLVED', 'CLOSED');
CREATE TYPE "FileStatus" AS ENUM ('ACTIVE', 'DELETED');

-- CreateTable
CREATE TABLE "employees" (
  "id" UUID NOT NULL,
  "display_name" TEXT NOT NULL,
  "avatar_url" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sessions" (
  "id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "revoked_at" TIMESTAMPTZ(6),
  CONSTRAINT "sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sessions_token_hash_key" UNIQUE ("token_hash"),
  CONSTRAINT "sessions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "shifts" (
  "id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "status" "ShiftStatus" NOT NULL DEFAULT 'WORKING',
  "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shifts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shifts_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "shift_breaks" (
  "id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMPTZ(6),
  CONSTRAINT "shift_breaks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_breaks_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "shift_events" (
  "id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "event_type" TEXT NOT NULL,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_events_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "shift_events_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "shift_reports" (
  "id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  "orders_accepted" INTEGER NOT NULL,
  "orders_completed" INTEGER NOT NULL,
  "orders_cancelled" INTEGER NOT NULL,
  "total_volume_rub" DECIMAL(18,2) NOT NULL,
  "total_volume_usdt" DECIMAL(18,2) NOT NULL,
  "revenue_amount" DECIMAL(18,2) NOT NULL,
  "revenue_currency" "Currency" NOT NULL DEFAULT 'RUB',
  "working_seconds" INTEGER NOT NULL,
  "break_seconds" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_reports_shift_id_key" UNIQUE ("shift_id"),
  CONSTRAINT "shift_reports_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "banks" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  CONSTRAINT "banks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "banks_code_key" UNIQUE ("code")
);

CREATE TABLE "requisites" (
  "id" UUID NOT NULL,
  "bank_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "payment_method" "PaymentMethod" NOT NULL,
  "masked_number" TEXT NOT NULL,
  "min_amount" DECIMAL(18,2) NOT NULL,
  "max_amount" DECIMAL(18,2) NOT NULL,
  "daily_limit" DECIMAL(18,2) NOT NULL,
  "status" "RequisiteStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "requisites_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "requisites_amounts_chk" CHECK ("min_amount" >= 0 AND "max_amount" >= "min_amount" AND "daily_limit" >= 0),
  CONSTRAINT "requisites_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "banks"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "orders" (
  "id" UUID NOT NULL,
  "public_id" TEXT NOT NULL,
  "external_id" TEXT NOT NULL,
  "employee_id" UUID,
  "shift_id" UUID,
  "requisite_id" UUID,
  "direction" "OrderDirection" NOT NULL DEFAULT 'IN',
  "amount_rub" DECIMAL(18,2) NOT NULL,
  "amount_usdt" DECIMAL(18,2) NOT NULL,
  "exchange_rate" DECIMAL(18,4) NOT NULL,
  "commission_amount" DECIMAL(18,2) NOT NULL,
  "commission_currency" "Currency" NOT NULL DEFAULT 'RUB',
  "revenue_amount" DECIMAL(18,2) NOT NULL,
  "revenue_currency" "Currency" NOT NULL DEFAULT 'RUB',
  "payment_method" "PaymentMethod" NOT NULL,
  "bank_id" UUID NOT NULL,
  "source" TEXT NOT NULL,
  "status" "OrderStatus" NOT NULL DEFAULT 'NEW',
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "accepted_at" TIMESTAMPTZ(6),
  "payment_reported_at" TIMESTAMPTZ(6),
  "payment_verified_at" TIMESTAMPTZ(6),
  "usdt_received_at" TIMESTAMPTZ(6),
  "completed_at" TIMESTAMPTZ(6),
  "cancelled_at" TIMESTAMPTZ(6),
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancellation_reason" TEXT,
  CONSTRAINT "orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "orders_public_id_key" UNIQUE ("public_id"),
  CONSTRAINT "orders_source_external_id_key" UNIQUE ("source", "external_id"),
  CONSTRAINT "orders_amounts_chk" CHECK ("amount_rub" > 0 AND "amount_usdt" > 0 AND "exchange_rate" > 0),
  CONSTRAINT "orders_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "orders_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "orders_requisite_id_fkey" FOREIGN KEY ("requisite_id") REFERENCES "requisites"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "orders_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "banks"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "order_events" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "employee_id" UUID,
  "shift_id" UUID,
  "event_type" TEXT NOT NULL,
  "previous_status" "OrderStatus",
  "new_status" "OrderStatus",
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "order_events_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "order_events_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "order_comments" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "content" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_comments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_comments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "order_comments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "payment_verifications" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "verified_by" UUID NOT NULL,
  "result" TEXT NOT NULL,
  "verified_amount" DECIMAL(18,2) NOT NULL,
  "currency" "Currency" NOT NULL DEFAULT 'RUB',
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_verifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payment_verifications_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "payment_verifications_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "files" (
  "id" UUID NOT NULL,
  "uploaded_by" UUID NOT NULL,
  "original_name" TEXT NOT NULL,
  "storage_key" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "checksum" TEXT NOT NULL,
  "status" "FileStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "files_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "files_storage_key_key" UNIQUE ("storage_key"),
  CONSTRAINT "files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "order_attachments" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "file_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "order_attachments_order_id_file_id_key" UNIQUE ("order_id", "file_id"),
  CONSTRAINT "order_attachments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "order_attachments_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "comment_attachments" (
  "id" UUID NOT NULL,
  "comment_id" UUID NOT NULL,
  "file_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "comment_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "comment_attachments_comment_id_file_id_key" UNIQUE ("comment_id", "file_id"),
  CONSTRAINT "comment_attachments_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "order_comments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "comment_attachments_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "wallets" (
  "id" UUID NOT NULL,
  "currency" "Currency" NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "wallets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "wallets_currency_key" UNIQUE ("currency")
);

CREATE TABLE "ledger_accounts" (
  "id" UUID NOT NULL,
  "wallet_id" UUID NOT NULL,
  "account_type" "LedgerAccountType" NOT NULL,
  "currency" "Currency" NOT NULL,
  CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_accounts_wallet_id_account_type_key" UNIQUE ("wallet_id", "account_type"),
  CONSTRAINT "ledger_accounts_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ledger_transactions" (
  "id" UUID NOT NULL,
  "order_id" UUID,
  "employee_id" UUID,
  "transaction_type" "LedgerTransactionType" NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_transactions_idempotency_key_key" UNIQUE ("idempotency_key"),
  CONSTRAINT "ledger_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ledger_transactions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ledger_entries" (
  "id" UUID NOT NULL,
  "transaction_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" "Currency" NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ledger_entries_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "balance_reservations" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "wallet_id" UUID NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" "Currency" NOT NULL,
  "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "released_at" TIMESTAMPTZ(6),
  "settled_at" TIMESTAMPTZ(6),
  CONSTRAINT "balance_reservations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "balance_reservations_order_id_key" UNIQUE ("order_id"),
  CONSTRAINT "balance_reservations_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "balance_reservations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "balance_reservations_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "disputes" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "employee_id" UUID,
  "reason" "DisputeReason" NOT NULL,
  "priority" "DisputePriority" NOT NULL DEFAULT 'MEDIUM',
  "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
  "resolution" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" TIMESTAMPTZ(6),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "disputes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "disputes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "disputes_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "dispute_messages" (
  "id" UUID NOT NULL,
  "dispute_id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "content" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dispute_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dispute_messages_dispute_id_fkey" FOREIGN KEY ("dispute_id") REFERENCES "disputes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "dispute_messages_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "dispute_attachments" (
  "id" UUID NOT NULL,
  "dispute_id" UUID NOT NULL,
  "file_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dispute_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dispute_attachments_dispute_id_file_id_key" UNIQUE ("dispute_id", "file_id"),
  CONSTRAINT "dispute_attachments_dispute_id_fkey" FOREIGN KEY ("dispute_id") REFERENCES "disputes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "dispute_attachments_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "notifications" (
  "id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "type" TEXT NOT NULL,
  "priority" TEXT NOT NULL DEFAULT 'NORMAL',
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "entity_id" TEXT,
  "read_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "user_preferences" (
  "id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "theme" TEXT NOT NULL DEFAULT 'dark',
  "timezone" TEXT NOT NULL DEFAULT 'Europe/Moscow',
  "sound_enabled" BOOLEAN NOT NULL DEFAULT true,
  "sound_volume" INTEGER NOT NULL DEFAULT 60,
  "table_preferences" JSONB NOT NULL DEFAULT '{}',
  "layout_preferences" JSONB NOT NULL DEFAULT '{}',
  "notification_preferences" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_preferences_employee_id_key" UNIQUE ("employee_id"),
  CONSTRAINT "user_preferences_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "saved_filters" (
  "id" UUID NOT NULL,
  "employee_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "configuration" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "saved_filters_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "saved_filters_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL,
  "employee_id" UUID,
  "shift_id" UUID,
  "action" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "previous_data" JSONB,
  "new_data" JSONB,
  "request_id" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "audit_logs_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "audit_logs_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "simulation_events" (
  "id" UUID NOT NULL,
  "event_type" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PROCESSED',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "simulation_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "simulator_configurations" (
  "id" UUID NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "preset" TEXT NOT NULL DEFAULT 'NORMAL_LOAD',
  "interval_min" INTEGER NOT NULL DEFAULT 8000,
  "interval_max" INTEGER NOT NULL DEFAULT 20000,
  "configuration" JSONB NOT NULL DEFAULT '{}',
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "simulator_configurations_pkey" PRIMARY KEY ("id")
);

-- Partial Unique Indexes (DB-level invariants)
CREATE UNIQUE INDEX "shifts_one_active_per_employee_uidx"
  ON "shifts" ("employee_id")
  WHERE "status" IN ('WORKING', 'ON_BREAK');

CREATE UNIQUE INDEX "shift_breaks_one_open_per_shift_uidx"
  ON "shift_breaks" ("shift_id")
  WHERE "ended_at" IS NULL;

-- Performance Indexes
CREATE INDEX "sessions_employee_id_idx" ON "sessions"("employee_id");
CREATE INDEX "shifts_employee_id_status_idx" ON "shifts"("employee_id", "status");
CREATE INDEX "shifts_started_at_idx" ON "shifts"("started_at" DESC);
CREATE INDEX "shift_breaks_shift_id_idx" ON "shift_breaks"("shift_id");
CREATE INDEX "shift_events_shift_id_created_at_idx" ON "shift_events"("shift_id", "created_at");
CREATE INDEX "requisites_status_payment_method_idx" ON "requisites"("status", "payment_method");
CREATE INDEX "orders_status_created_at_idx" ON "orders"("status", "created_at" DESC);
CREATE INDEX "orders_employee_id_status_created_at_idx" ON "orders"("employee_id", "status", "created_at" DESC);
CREATE INDEX "orders_shift_id_status_idx" ON "orders"("shift_id", "status");
CREATE INDEX "orders_expires_at_idx" ON "orders"("expires_at");
CREATE INDEX "orders_bank_id_payment_method_idx" ON "orders"("bank_id", "payment_method");
CREATE INDEX "order_events_order_id_created_at_idx" ON "order_events"("order_id", "created_at");
CREATE INDEX "order_comments_order_id_created_at_idx" ON "order_comments"("order_id", "created_at");
CREATE INDEX "payment_verifications_order_id_idx" ON "payment_verifications"("order_id");
CREATE INDEX "files_uploaded_by_idx" ON "files"("uploaded_by");
CREATE INDEX "ledger_transactions_order_id_idx" ON "ledger_transactions"("order_id");
CREATE INDEX "ledger_transactions_created_at_idx" ON "ledger_transactions"("created_at" DESC);
CREATE INDEX "ledger_entries_account_id_created_at_idx" ON "ledger_entries"("account_id", "created_at");
CREATE INDEX "ledger_entries_transaction_id_idx" ON "ledger_entries"("transaction_id");
CREATE INDEX "balance_reservations_wallet_id_status_idx" ON "balance_reservations"("wallet_id", "status");
CREATE INDEX "disputes_status_priority_idx" ON "disputes"("status", "priority");
CREATE INDEX "disputes_order_id_idx" ON "disputes"("order_id");
CREATE INDEX "dispute_messages_dispute_id_created_at_idx" ON "dispute_messages"("dispute_id", "created_at");
CREATE INDEX "notifications_employee_id_read_at_created_at_idx" ON "notifications"("employee_id", "read_at", "created_at" DESC);
CREATE INDEX "saved_filters_employee_id_idx" ON "saved_filters"("employee_id");
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at" DESC);
CREATE INDEX "simulation_events_created_at_idx" ON "simulation_events"("created_at" DESC);
