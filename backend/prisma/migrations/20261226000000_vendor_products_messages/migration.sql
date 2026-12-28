-- Vendor product lists (reviewed by the organisers before a stall can be paid for), vendor <-> expo desk messages,
-- an optional electricity charge per stall, and the reason a stall is held. Additive only: no data is changed or
-- removed. Existing stalls get power_fee = 0 (power available at no charge), which is how they behaved before.

ALTER TABLE "vendor_profiles"
  ADD COLUMN "products_status" VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN "products_submitted_at" TIMESTAMPTZ(6),
  ADD COLUMN "products_reviewed_at" TIMESTAMPTZ(6),
  ADD COLUMN "products_reviewed_by" VARCHAR(255),
  ADD COLUMN "products_review_note" VARCHAR(500),
  ADD COLUMN "products_updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  ADD COLUMN "staff_last_read_at" TIMESTAMPTZ(6),
  ADD COLUMN "vendor_last_read_at" TIMESTAMPTZ(6);

ALTER TABLE "expo_stalls"
  ADD COLUMN "hold_kind" VARCHAR(16),
  ADD COLUMN "power_fee" INTEGER DEFAULT 0;

ALTER TABLE "vendor_stall_orders"
  ADD COLUMN "power_fee_paise" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "vendor_products" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "vendor_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" VARCHAR(600) NOT NULL,
  "kind" VARCHAR(24) NOT NULL,
  "price_min" INTEGER,
  "price_max" INTEGER,
  "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  "review_note" VARCHAR(300),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "vendor_products_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_products_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "vendor_products_vendor_id_idx" ON "vendor_products"("vendor_id");

CREATE TABLE "vendor_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "vendor_id" UUID NOT NULL,
  "author_id" UUID,
  "author_role" VARCHAR(16) NOT NULL,
  "author_name" VARCHAR(128),
  "body" VARCHAR(2000) NOT NULL,
  "internal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "vendor_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_messages_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "vendor_messages_vendor_id_created_at_idx" ON "vendor_messages"("vendor_id", "created_at");
