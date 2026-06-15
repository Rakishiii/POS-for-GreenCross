ALTER TABLE "Sale" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'COMPLETED';
ALTER TABLE "Sale" ADD COLUMN "void_reason" TEXT;
ALTER TABLE "Sale" ADD COLUMN "voided_at" DATETIME;
ALTER TABLE "Sale" ADD COLUMN "voided_by_user_id" INTEGER;
ALTER TABLE "Sale" ADD COLUMN "prescription_reference" TEXT;
ALTER TABLE "Sale" ADD COLUMN "prescription_patient" TEXT;
ALTER TABLE "Sale" ADD COLUMN "prescription_doctor" TEXT;

ALTER TABLE "SaleItem" ADD COLUMN "cost_price_at_sale" REAL NOT NULL DEFAULT 0;

CREATE INDEX "Sale_status_idx" ON "Sale"("status");

CREATE TABLE "ShiftClose" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "opened_at" DATETIME NOT NULL,
    "closed_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cashier_name" TEXT,
    "user_id" INTEGER,
    "cash_expected" REAL NOT NULL DEFAULT 0,
    "cash_counted" REAL NOT NULL DEFAULT 0,
    "cash_difference" REAL NOT NULL DEFAULT 0,
    "non_cash_total" REAL NOT NULL DEFAULT 0,
    "total_sales" REAL NOT NULL DEFAULT 0,
    "total_discounts" REAL NOT NULL DEFAULT 0,
    "voided_sales" REAL NOT NULL DEFAULT 0,
    "transaction_count" INTEGER NOT NULL DEFAULT 0,
    "voided_count" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "ShiftClose_opened_at_idx" ON "ShiftClose"("opened_at");
CREATE INDEX "ShiftClose_closed_at_idx" ON "ShiftClose"("closed_at");
CREATE INDEX "ShiftClose_user_id_idx" ON "ShiftClose"("user_id");

CREATE TABLE "BackupRun" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "status" TEXT NOT NULL,
    "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" DATETIME,
    "backup_dir" TEXT,
    "message" TEXT
);

CREATE INDEX "BackupRun_started_at_idx" ON "BackupRun"("started_at");
CREATE INDEX "BackupRun_status_idx" ON "BackupRun"("status");
