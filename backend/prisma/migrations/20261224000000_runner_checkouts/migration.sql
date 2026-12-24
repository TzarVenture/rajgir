-- A race being paid for. The registration is created only when the payment is confirmed.
CREATE TABLE "runner_checkouts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "race_category_id" UUID NOT NULL,
    "net_amount" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "late_appeal_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "runner_checkouts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "runner_checkouts_user_id_race_category_id_key" ON "runner_checkouts"("user_id", "race_category_id");

ALTER TABLE "runner_checkouts" ADD CONSTRAINT "runner_checkouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "runner_checkouts" ADD CONSTRAINT "runner_checkouts_race_category_id_fkey" FOREIGN KEY ("race_category_id") REFERENCES "race_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Orders now exist before their registration does.
ALTER TABLE "payment_orders" ALTER COLUMN "registration_id" DROP NOT NULL;
ALTER TABLE "payment_orders" ADD COLUMN "checkout_id" UUID;
CREATE INDEX "payment_orders_checkout_id_idx" ON "payment_orders"("checkout_id");
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_checkout_id_fkey" FOREIGN KEY ("checkout_id") REFERENCES "runner_checkouts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Holds personal details: reachable through the API (table owner) only, like runner_registrations.
ALTER TABLE "runner_checkouts" ENABLE ROW LEVEL SECURITY;
