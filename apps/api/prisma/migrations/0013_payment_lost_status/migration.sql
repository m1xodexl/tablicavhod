-- CreateEnum
CREATE TYPE "SheetPaymentStatus" AS ENUM ('PAID', 'LOST');

-- AlterTable
ALTER TABLE "sheet_payments" ADD COLUMN "status" "SheetPaymentStatus" NOT NULL DEFAULT 'PAID';
