-- Add optional customer tracking for reseller/wholesaler sales.
ALTER TABLE "Sale" ADD COLUMN "customer_name" TEXT;

CREATE INDEX "Sale_customer_name_idx" ON "Sale"("customer_name");
