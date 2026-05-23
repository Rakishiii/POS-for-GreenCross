-- Create Promotion table
CREATE TABLE "Promotion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" REAL,
    "rule" JSON,
    "start_date" DATETIME,
    "end_date" DATETIME,
    "created_by" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- Create PromotionTarget table
CREATE TABLE "PromotionTarget" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "promotion_id" INTEGER NOT NULL,
    "batch_id" INTEGER NOT NULL,
    "applied_by" INTEGER,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PromotionTarget_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "Promotion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PromotionTarget_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "Batch" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Indexes
CREATE INDEX "Promotion_id_idx" ON "Promotion"("id");
CREATE INDEX "PromotionTarget_promotion_id_idx" ON "PromotionTarget"("promotion_id");
CREATE INDEX "PromotionTarget_batch_id_idx" ON "PromotionTarget"("batch_id");
