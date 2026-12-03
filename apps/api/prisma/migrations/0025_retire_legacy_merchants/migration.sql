-- The old operation ledger has been archived outside the database.
-- Current sheet orders and order_merchant_configs remain untouched.
DROP TABLE "operations";
DROP TABLE "merchants";
DROP TABLE "payment_platforms";
DROP TYPE "OperationStatus";
DROP TYPE "FeeType";
