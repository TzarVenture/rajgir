-- AlterEnum
ALTER TYPE "MediaSection" ADD VALUE IF NOT EXISTS 'COMMUNITY';

-- AlterTable
ALTER TABLE "media_items" ADD COLUMN IF NOT EXISTS "creator_handle" VARCHAR(80);
