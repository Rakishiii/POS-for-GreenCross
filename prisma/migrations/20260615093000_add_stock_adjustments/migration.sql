CREATE TABLE "StockAdjustment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "medicine_id" INTEGER NOT NULL,
    "batch_id" INTEGER NOT NULL,
    "medicine_name" TEXT NOT NULL,
    "batch_number" TEXT NOT NULL,
    "adjustment_type" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "old_batch_quantity" INTEGER NOT NULL,
    "new_batch_quantity" INTEGER NOT NULL,
    "quantity_change" INTEGER NOT NULL,
    "old_medicine_stock" INTEGER NOT NULL,
    "new_medicine_stock" INTEGER NOT NULL,
    "user_id" INTEGER,
    "user_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockAdjustment_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "Medicine" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StockAdjustment_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "Batch" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StockAdjustment_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "StockAdjustment_medicine_id_idx" ON "StockAdjustment"("medicine_id");
CREATE INDEX "StockAdjustment_batch_id_idx" ON "StockAdjustment"("batch_id");
CREATE INDEX "StockAdjustment_created_at_idx" ON "StockAdjustment"("created_at");
CREATE INDEX "StockAdjustment_user_id_idx" ON "StockAdjustment"("user_id");
