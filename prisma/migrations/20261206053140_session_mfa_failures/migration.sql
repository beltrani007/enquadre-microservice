-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "mfa_failures" INTEGER NOT NULL DEFAULT 0;
