/*
  Warnings:

  - Added the required column `category` to the `Medicine` table without a default value. This is not possible if the table is not empty.
  - Added the required column `classification` to the `Medicine` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Medicine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "medicine_name" TEXT NOT NULL,
    "generic_name" TEXT NOT NULL,
    "dosage_form" TEXT NOT NULL,
    "strength" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'General',
    "classification" TEXT NOT NULL DEFAULT 'Unclassified',
    "cost_price" REAL NOT NULL DEFAULT 0,
    "selling_price" REAL NOT NULL,
    "quantity_in_stock" INTEGER NOT NULL,
    "expiry_date" DATETIME NOT NULL,
    "reorder_level" INTEGER NOT NULL,
    "requires_prescription" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);
INSERT INTO "new_Medicine" ("created_at", "dosage_form", "expiry_date", "generic_name", "id", "medicine_name", "quantity_in_stock", "reorder_level", "requires_prescription", "selling_price", "strength", "updated_at") SELECT "created_at", "dosage_form", "expiry_date", "generic_name", "id", "medicine_name", "quantity_in_stock", "reorder_level", "requires_prescription", "selling_price", "strength", "updated_at" FROM "Medicine";
DROP TABLE "Medicine";
ALTER TABLE "new_Medicine" RENAME TO "Medicine";
CREATE INDEX "Medicine_medicine_name_idx" ON "Medicine"("medicine_name");
CREATE INDEX "Medicine_generic_name_idx" ON "Medicine"("generic_name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
