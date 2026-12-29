-- Drop unique constraint (and any standalone index) on expo_stalls.vendor_id so a single vendor can own multiple stalls
ALTER TABLE "expo_stalls" DROP CONSTRAINT IF EXISTS "expo_stalls_vendor_id_key";
DROP INDEX IF EXISTS "expo_stalls_vendor_id_key";

-- Add max_stall_limit to vendor_profiles (default 2; increased via approved appeal)
ALTER TABLE "vendor_profiles"
  ADD COLUMN IF NOT EXISTS "max_stall_limit" INTEGER NOT NULL DEFAULT 2;

-- Link expo_stalls to optional race category and optional GST note
ALTER TABLE "expo_stalls"
  ADD COLUMN IF NOT EXISTS "race_category_id" UUID,
  ADD COLUMN IF NOT EXISTS "gst_note" VARCHAR(80);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'expo_stalls_race_category_id_fkey'
  ) THEN
    ALTER TABLE "expo_stalls"
      ADD CONSTRAINT "expo_stalls_race_category_id_fkey"
      FOREIGN KEY ("race_category_id") REFERENCES "race_categories"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "expo_stalls_vendor_id_idx" ON "expo_stalls"("vendor_id");
CREATE INDEX IF NOT EXISTS "expo_stalls_race_category_id_idx" ON "expo_stalls"("race_category_id");

-- Per-stall vendor interest/application requests
CREATE TABLE IF NOT EXISTS "expo_stall_interests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "stall_id" UUID NOT NULL,
  "vendor_id" UUID NOT NULL,
  "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  "product_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "product_snapshot" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "vendor_note" VARCHAR(400),
  "admin_note" VARCHAR(400),
  "approved_at" TIMESTAMPTZ(6),
  "approved_by" VARCHAR(255),
  "payment_expires_at" TIMESTAMPTZ(6),
  "decided_at" TIMESTAMPTZ(6),
  "confirmed_at" TIMESTAMPTZ(6),
  "cancelled_at" TIMESTAMPTZ(6),
  "cancel_reason" VARCHAR(300),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expo_stall_interests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expo_stall_interests_stall_id_fkey" FOREIGN KEY ("stall_id") REFERENCES "expo_stalls"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "expo_stall_interests_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "expo_stall_interests_stall_id_status_idx" ON "expo_stall_interests"("stall_id", "status");
CREATE INDEX IF NOT EXISTS "expo_stall_interests_vendor_id_status_idx" ON "expo_stall_interests"("vendor_id", "status");
CREATE INDEX IF NOT EXISTS "expo_stall_interests_payment_expires_at_idx" ON "expo_stall_interests"("payment_expires_at");

-- Appeals by vendors asking for permission to hold/apply for more than 2 stalls
CREATE TABLE IF NOT EXISTS "vendor_stall_appeals" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "vendor_id" UUID NOT NULL,
  "requested_limit" INTEGER NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  "admin_note" VARCHAR(400),
  "reviewed_at" TIMESTAMPTZ(6),
  "reviewed_by" VARCHAR(255),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vendor_stall_appeals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_stall_appeals_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "vendor_stall_appeals_vendor_id_status_idx" ON "vendor_stall_appeals"("vendor_id", "status");
CREATE INDEX IF NOT EXISTS "vendor_stall_appeals_status_idx" ON "vendor_stall_appeals"("status");

-- Admin-requested vendor documents at any stage
CREATE TABLE IF NOT EXISTS "vendor_document_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "vendor_id" UUID NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "description" VARCHAR(400),
  "status" VARCHAR(16) NOT NULL DEFAULT 'REQUESTED',
  "doc_key" VARCHAR(200),
  "doc_type" VARCHAR(40),
  "doc_filename" VARCHAR(120),
  "uploaded_at" TIMESTAMPTZ(6),
  "admin_note" VARCHAR(400),
  "requested_by" VARCHAR(255),
  "verified_at" TIMESTAMPTZ(6),
  "verified_by" VARCHAR(255),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vendor_document_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_document_requests_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "vendor_document_requests_vendor_id_status_idx" ON "vendor_document_requests"("vendor_id", "status");
