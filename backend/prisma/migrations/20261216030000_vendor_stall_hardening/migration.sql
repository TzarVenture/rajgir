-- Vendor & expo stall hardening: compliance documents, checkout holds, and stall payment records that
-- survive a deleted stall or vendor (refund tracking).

-- 1. Vendor compliance
ALTER TABLE "vendor_profiles"
  ADD COLUMN IF NOT EXISTS "category_other" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "fssai_doc_key" VARCHAR(200),
  ADD COLUMN IF NOT EXISTS "fssai_doc_type" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "fssai_doc_uploaded_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "compliance_verified_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "compliance_note" VARCHAR(300);

-- 2. Checkout holds on stalls
ALTER TABLE "expo_stalls"
  ADD COLUMN IF NOT EXISTS "held_by_vendor_id" UUID,
  ADD COLUMN IF NOT EXISTS "held_until" TIMESTAMPTZ(6);
ALTER TABLE "expo_stalls" ALTER COLUMN "stall_size" SET DEFAULT 'Standard Expo Stall (3x3m)';

-- A stall whose vendor was deleted kept status ALLOCATED with no vendor and could never be sold again.
UPDATE "expo_stalls" SET "status" = 'AVAILABLE', "allocated_at" = NULL WHERE "status" = 'ALLOCATED' AND "vendor_id" IS NULL;

-- 3. Stall orders: keep the record when the stall or vendor is deleted
ALTER TABLE "vendor_stall_orders"
  ADD COLUMN IF NOT EXISTS "stall_number" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "business_name" VARCHAR(128),
  ADD COLUMN IF NOT EXISTS "payer_email" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "failure_reason" VARCHAR(300),
  ADD COLUMN IF NOT EXISTS "refunded_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "refund_reference" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "refund_note" VARCHAR(300);

UPDATE "vendor_stall_orders" o SET "stall_number" = s."stall_number" FROM "expo_stalls" s WHERE o."stall_id" = s."id" AND o."stall_number" IS NULL;
UPDATE "vendor_stall_orders" o SET "business_name" = v."business_name", "payer_email" = u."email"
  FROM "vendor_profiles" v JOIN "users" u ON u."id" = v."user_id"
  WHERE o."vendor_id" = v."id" AND o."business_name" IS NULL;

ALTER TABLE "vendor_stall_orders" ALTER COLUMN "stall_id" DROP NOT NULL;
ALTER TABLE "vendor_stall_orders" ALTER COLUMN "vendor_id" DROP NOT NULL;
ALTER TABLE "vendor_stall_orders" DROP CONSTRAINT IF EXISTS "vendor_stall_orders_stall_id_fkey";
ALTER TABLE "vendor_stall_orders" DROP CONSTRAINT IF EXISTS "vendor_stall_orders_vendor_id_fkey";
ALTER TABLE "vendor_stall_orders" ADD CONSTRAINT "vendor_stall_orders_stall_id_fkey" FOREIGN KEY ("stall_id") REFERENCES "expo_stalls"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "vendor_stall_orders" ADD CONSTRAINT "vendor_stall_orders_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "vendor_stall_orders_status_idx" ON "vendor_stall_orders"("status");
