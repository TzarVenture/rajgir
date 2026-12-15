-- Results & media publishing: admin-controlled public content for /results and /media.
-- Additive only. Nothing existing is changed or removed: media_assets stays as it is, and its rows are copied
-- into media_items as HIDDEN, so nothing that was "records only" appears on the website until staff publish it.

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "MediaSection" AS ENUM ('EVENT', 'RACE_DAY', 'PRESS_KIT');

-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VIDEO', 'DOCUMENT');

-- CreateEnum
CREATE TYPE "MediaSource" AS ENUM ('UPLOAD', 'EMBED', 'LINK');

-- CreateTable
CREATE TABLE "media_albums" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(1000),
    "section" "MediaSection" NOT NULL DEFAULT 'EVENT',
    "race_category_id" UUID,
    "event_date" DATE,
    "cover_item_id" UUID,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(6),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_email" VARCHAR(160),
    "updated_by_email" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "media_albums_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_items" (
    "id" UUID NOT NULL,
    "album_id" UUID,
    "section" "MediaSection" NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "source" "MediaSource" NOT NULL,
    "storage_key" VARCHAR(300),
    "url" VARCHAR(1000) NOT NULL,
    "original_name" VARCHAR(200),
    "mime" VARCHAR(100),
    "bytes" INTEGER,
    "title" VARCHAR(160),
    "caption" VARCHAR(500),
    "embed_provider" VARCHAR(16),
    "embed_id" VARCHAR(160),
    "bib_numbers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
    "published_at" TIMESTAMPTZ(6),
    "created_by_email" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "media_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "press_releases" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(140) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "summary" VARCHAR(500) NOT NULL,
    "body" TEXT NOT NULL,
    "cover_key" VARCHAR(300),
    "cover_url" VARCHAR(1000),
    "attachment_key" VARCHAR(300),
    "attachment_url" VARCHAR(1000),
    "attachment_name" VARCHAR(200),
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(6),
    "created_by_email" VARCHAR(160),
    "updated_by_email" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "press_releases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "result_releases" (
    "id" UUID NOT NULL,
    "race_category_id" UUID NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(6),
    "published_by_email" VARCHAR(160),
    "note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "result_releases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_albums_slug_key" ON "media_albums"("slug");

-- CreateIndex
CREATE INDEX "media_albums_section_status_published_at_idx" ON "media_albums"("section", "status", "published_at");

-- CreateIndex
CREATE INDEX "media_albums_race_category_id_idx" ON "media_albums"("race_category_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_items_storage_key_key" ON "media_items"("storage_key");

-- CreateIndex
CREATE INDEX "media_items_album_id_sort_order_idx" ON "media_items"("album_id", "sort_order");

-- CreateIndex
CREATE INDEX "media_items_section_kind_status_idx" ON "media_items"("section", "kind", "status");

-- CreateIndex
CREATE INDEX "media_items_bib_numbers_idx" ON "media_items" USING GIN ("bib_numbers");

-- CreateIndex
CREATE UNIQUE INDEX "press_releases_slug_key" ON "press_releases"("slug");

-- CreateIndex
CREATE INDEX "press_releases_status_published_at_idx" ON "press_releases"("status", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "result_releases_race_category_id_key" ON "result_releases"("race_category_id");

-- AddForeignKey
ALTER TABLE "media_albums" ADD CONSTRAINT "media_albums_race_category_id_fkey" FOREIGN KEY ("race_category_id") REFERENCES "race_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_items" ADD CONSTRAINT "media_items_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "media_albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_releases" ADD CONSTRAINT "result_releases_race_category_id_fkey" FOREIGN KEY ("race_category_id") REFERENCES "race_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Copy the older link-only media assets, kept HIDDEN for staff to review: videos go to the Videos list, everything
-- else (photos, logos, banners, documents, press releases) to the Press kit list, where staff can see, publish or delete them.
INSERT INTO "media_items" ("id", "section", "kind", "source", "url", "title", "caption", "status", "created_at", "updated_at")
SELECT
    "id",
    CASE WHEN "category" = 'VIDEO' THEN 'EVENT'::"MediaSection" ELSE 'PRESS_KIT'::"MediaSection" END,
    CASE WHEN "category" = 'VIDEO' THEN 'VIDEO'::"MediaKind" WHEN "category" IN ('PHOTO', 'LOGO', 'BANNER') THEN 'IMAGE'::"MediaKind" ELSE 'DOCUMENT'::"MediaKind" END,
    'LINK'::"MediaSource",
    "url",
    "title",
    "caption",
    'HIDDEN'::"ContentStatus",
    "created_at",
    "updated_at"
FROM "media_assets";
