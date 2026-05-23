-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Batch" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "medicine_id" INTEGER NOT NULL,
    "batch_number" TEXT NOT NULL,
    "expiry_date" DATETIME NOT NULL,
    "supplier_id" INTEGER,
    "cost_price" REAL NOT NULL DEFAULT 0,
    "wholesaler_price" REAL NOT NULL DEFAULT 0,
    "reseller_price" REAL NOT NULL DEFAULT 0,
    "selling_price" REAL NOT NULL DEFAULT 0,
    "quantity_received" INTEGER NOT NULL,
    "quantity_remaining" INTEGER NOT NULL,
    "date_received" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "Batch_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "Medicine" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Batch_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Batch" ("batch_number", "created_at", "date_received", "expiry_date", "id", "is_active", "medicine_id", "notes", "quantity_received", "quantity_remaining", "reseller_price", "supplier_id", "updated_at", "wholesaler_price") SELECT "batch_number", "created_at", "date_received", "expiry_date", "id", "is_active", "medicine_id", "notes", "quantity_received", "quantity_remaining", "reseller_price", "supplier_id", "updated_at", "wholesaler_price" FROM "Batch";
DROP TABLE "Batch";
ALTER TABLE "new_Batch" RENAME TO "Batch";
CREATE INDEX "Batch_medicine_id_idx" ON "Batch"("medicine_id");
CREATE INDEX "Batch_batch_number_idx" ON "Batch"("batch_number");
CREATE INDEX "Batch_expiry_date_idx" ON "Batch"("expiry_date");
CREATE TABLE "new_Promotion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" REAL,
    "rule" TEXT,
    "start_date" DATETIME,
    "end_date" DATETIME,
    "created_by" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);
INSERT INTO "new_Promotion" ("active", "created_at", "created_by", "end_date", "id", "name", "rule", "start_date", "type", "updated_at", "value") SELECT "active", "created_at", "created_by", "end_date", "id", "name", "rule", "start_date", "type", "updated_at", "value" FROM "Promotion";
DROP TABLE "Promotion";
ALTER TABLE "new_Promotion" RENAME TO "Promotion";
CREATE TABLE "new_SaleItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sale_id" INTEGER NOT NULL,
    "medicine_id" INTEGER NOT NULL,
    "batch_id" INTEGER,
    "quantity" INTEGER NOT NULL,
    "stock_quantity" INTEGER NOT NULL DEFAULT 1,
    "price" REAL NOT NULL,
    CONSTRAINT "SaleItem_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "Sale" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SaleItem_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "Medicine" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_SaleItem" ("batch_id", "id", "medicine_id", "price", "quantity", "sale_id") SELECT "batch_id", "id", "medicine_id", "price", "quantity", "sale_id" FROM "SaleItem";
DROP TABLE "SaleItem";
ALTER TABLE "new_SaleItem" RENAME TO "SaleItem";
CREATE INDEX "SaleItem_sale_id_idx" ON "SaleItem"("sale_id");
CREATE INDEX "SaleItem_medicine_id_idx" ON "SaleItem"("medicine_id");
CREATE INDEX "SaleItem_batch_id_idx" ON "SaleItem"("batch_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
