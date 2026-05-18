-- Migration: add client_id to Sale for idempotency
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
ALTER TABLE "Sale" ADD COLUMN "client_id" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Sale_client_id_unique" ON "Sale" ("client_id");
COMMIT;
PRAGMA foreign_keys=ON;
