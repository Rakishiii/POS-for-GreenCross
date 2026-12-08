-- AlterTable
ALTER TABLE "Sale" ADD COLUMN "amount_received" REAL;
ALTER TABLE "Sale" ADD COLUMN "change_amount" REAL;
ALTER TABLE "Sale" ADD COLUMN "payment_reference" TEXT;
ALTER TABLE "Sale" ADD COLUMN "discount_type" TEXT;
ALTER TABLE "Sale" ADD COLUMN "senior_pwd_name" TEXT;
ALTER TABLE "Sale" ADD COLUMN "senior_pwd_id" TEXT;
