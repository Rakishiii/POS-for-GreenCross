-- CreateTable
CREATE TABLE "SaleItemBatch" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sale_item_id" INTEGER NOT NULL,
    "batch_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    CONSTRAINT "SaleItemBatch_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "SaleItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SaleItemBatch_sale_item_id_idx" ON "SaleItemBatch"("sale_item_id");

-- CreateIndex
CREATE INDEX "SaleItemBatch_batch_id_idx" ON "SaleItemBatch"("batch_id");

