-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Medicine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "medicine_name" TEXT NOT NULL,
    "generic_name" TEXT,
    "dosage_form" TEXT NOT NULL,
    "strength" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "classification" TEXT NOT NULL,
    "product_type" TEXT NOT NULL DEFAULT 'Medicine',
    "cost_price" REAL NOT NULL DEFAULT 0,
    "selling_price" REAL NOT NULL,
    "quantity_in_stock" INTEGER NOT NULL,
    "expiry_date" DATETIME NOT NULL,
    "reorder_level" INTEGER NOT NULL,
    "requires_prescription" BOOLEAN NOT NULL DEFAULT false,
    "supplier_id" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "Medicine_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Medicine" ("category", "classification", "cost_price", "created_at", "dosage_form", "expiry_date", "generic_name", "id", "is_active", "medicine_name", "product_type", "quantity_in_stock", "reorder_level", "requires_prescription", "selling_price", "strength", "supplier_id", "updated_at") SELECT "category", "classification", "cost_price", "created_at", "dosage_form", "expiry_date", "generic_name", "id", "is_active", "medicine_name", "product_type", "quantity_in_stock", "reorder_level", "requires_prescription", "selling_price", "strength", "supplier_id", "updated_at" FROM "Medicine";
DROP TABLE "Medicine";
ALTER TABLE "new_Medicine" RENAME TO "Medicine";
CREATE INDEX "Medicine_medicine_name_idx" ON "Medicine"("medicine_name");
CREATE INDEX "Medicine_generic_name_idx" ON "Medicine"("generic_name");
CREATE INDEX "Medicine_product_type_idx" ON "Medicine"("product_type");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
