-- Migration: add failed_login_attempts and locked_until to User
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
ALTER TABLE "User" ADD COLUMN "failed_login_attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "locked_until" DATETIME;
COMMIT;
PRAGMA foreign_keys=ON;
