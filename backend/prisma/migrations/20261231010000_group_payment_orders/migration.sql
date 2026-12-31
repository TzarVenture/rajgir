-- Bulk Razorpay order for Team / School / Corporate paying for multiple roster runners at once
CREATE TABLE IF NOT EXISTS "group_payment_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "org_user_id" UUID NOT NULL,
  "org_name" VARCHAR(160) NOT NULL,
  "org_role" VARCHAR(32) NOT NULL,
  "race_category_id" UUID,
  "registration_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "runner_count" INTEGER NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "provider" VARCHAR(16) NOT NULL DEFAULT 'RAZORPAY',
  "provider_order_id" VARCHAR(64) NOT NULL,
  "receipt" VARCHAR(64) NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'CREATED',
  "provider_payment_id" VARCHAR(64),
  "method" VARCHAR(32),
  "paid_at" TIMESTAMPTZ(6),
  "failure_reason" VARCHAR(300),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "group_payment_orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "group_payment_orders_provider_order_id_key" ON "group_payment_orders"("provider_order_id");
CREATE UNIQUE INDEX IF NOT EXISTS "group_payment_orders_receipt_key" ON "group_payment_orders"("receipt");
CREATE UNIQUE INDEX IF NOT EXISTS "group_payment_orders_provider_payment_id_key" ON "group_payment_orders"("provider_payment_id");
CREATE INDEX IF NOT EXISTS "group_payment_orders_org_user_id_idx" ON "group_payment_orders"("org_user_id");
CREATE INDEX IF NOT EXISTS "group_payment_orders_status_idx" ON "group_payment_orders"("status");
