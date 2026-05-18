-- AlterTable
ALTER TABLE "Medicine" ADD COLUMN "generic_names" TEXT;

-- RedefineIndex
DROP INDEX "Sale_client_id_unique";
CREATE UNIQUE INDEX "Sale_client_id_key" ON "Sale"("client_id");
