-- Tourism: partner verification documents, map location, amenities, deadline reminders and guest reviews.
-- Additive only: new nullable columns / columns with defaults and two new tables.

-- AlterTable
ALTER TABLE "tourism_profiles"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "verification_requested_at" TIMESTAMPTZ(6),
  ADD COLUMN "verified_at" TIMESTAMPTZ(6),
  ADD COLUMN "verification_note" VARCHAR(500);

-- AlterTable
ALTER TABLE "tourism_packages" ADD COLUMN "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "tourism_bookings"
  ADD COLUMN "respond_reminder_at" TIMESTAMPTZ(6),
  ADD COLUMN "pay_reminder_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "tourism_partner_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "doc_type" VARCHAR(24) NOT NULL,
    "file_key" VARCHAR(300) NOT NULL,
    "content_type" VARCHAR(64) NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tourism_partner_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tourism_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "package_id" UUID,
    "partner_id" UUID,
    "user_id" UUID,
    "author_name" VARCHAR(60) NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" VARCHAR(1000),
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "hidden_reason" VARCHAR(300),
    "partner_reply" VARCHAR(1000),
    "partner_replied_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tourism_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tourism_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5)
);

-- CreateIndex
CREATE INDEX "tourism_partner_documents_partner_id_idx" ON "tourism_partner_documents"("partner_id");
CREATE UNIQUE INDEX "tourism_reviews_booking_id_key" ON "tourism_reviews"("booking_id");
CREATE INDEX "tourism_reviews_package_id_hidden_idx" ON "tourism_reviews"("package_id", "hidden");
CREATE INDEX "tourism_reviews_partner_id_hidden_idx" ON "tourism_reviews"("partner_id", "hidden");

-- AddForeignKey
ALTER TABLE "tourism_partner_documents" ADD CONSTRAINT "tourism_partner_documents_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "tourism_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tourism_reviews" ADD CONSTRAINT "tourism_reviews_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "tourism_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tourism_reviews" ADD CONSTRAINT "tourism_reviews_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "tourism_packages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tourism_reviews" ADD CONSTRAINT "tourism_reviews_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "tourism_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tourism_reviews" ADD CONSTRAINT "tourism_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
