CREATE TABLE IF NOT EXISTS "expo_stalls" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "stall_number" VARCHAR(32) NOT NULL,
  "expo_zone" VARCHAR(64) NOT NULL DEFAULT 'Main Expo Hall',
  "stall_size" VARCHAR(32) NOT NULL DEFAULT 'Standard (3x3m)',
  "allowed_category" VARCHAR(64),
  "fee" INTEGER NOT NULL DEFAULT 5000,
  "move_in_slot" VARCHAR(80),
  "notes" VARCHAR(300),
  "status" VARCHAR(24) NOT NULL DEFAULT 'AVAILABLE',
  "vendor_id" UUID,
  "allocated_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "expo_stalls_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expo_stalls_stall_number_key" UNIQUE ("stall_number"),
  CONSTRAINT "expo_stalls_vendor_id_key" UNIQUE ("vendor_id"),
  CONSTRAINT "expo_stalls_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "expo_stalls_status_idx" ON "expo_stalls"("status");

CREATE TABLE IF NOT EXISTS "vendor_stall_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "stall_id" UUID NOT NULL,
  "vendor_id" UUID NOT NULL,
  "provider" VARCHAR(16) NOT NULL DEFAULT 'RAZORPAY',
  "provider_order_id" VARCHAR(64) NOT NULL,
  "receipt" VARCHAR(64) NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "status" VARCHAR(16) NOT NULL DEFAULT 'CREATED',
  "provider_payment_id" VARCHAR(64),
  "method" VARCHAR(32),
  "paid_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "vendor_stall_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_stall_orders_provider_order_id_key" UNIQUE ("provider_order_id"),
  CONSTRAINT "vendor_stall_orders_receipt_key" UNIQUE ("receipt"),
  CONSTRAINT "vendor_stall_orders_provider_payment_id_key" UNIQUE ("provider_payment_id"),
  CONSTRAINT "vendor_stall_orders_stall_id_fkey" FOREIGN KEY ("stall_id") REFERENCES "expo_stalls"("id") ON DELETE CASCADE,
  CONSTRAINT "vendor_stall_orders_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "vendor_stall_orders_vendor_id_idx" ON "vendor_stall_orders"("vendor_id");
CREATE INDEX IF NOT EXISTS "vendor_stall_orders_stall_id_idx" ON "vendor_stall_orders"("stall_id");
