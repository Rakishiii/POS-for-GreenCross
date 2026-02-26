-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Sale" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sale_date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "total_amount" REAL NOT NULL,
    "discount_amount" REAL NOT NULL DEFAULT 0,
    "final_amount" REAL NOT NULL,
    "payment_method" TEXT NOT NULL,
    "pharmacist_name" TEXT NOT NULL DEFAULT 'Unknown'
);
INSERT INTO "new_Sale" ("discount_amount", "final_amount", "id", "payment_method", "sale_date", "total_amount") SELECT "discount_amount", "final_amount", "id", "payment_method", "sale_date", "total_amount" FROM "Sale";
DROP TABLE "Sale";
ALTER TABLE "new_Sale" RENAME TO "Sale";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
