-- Tourism marketplace: partners publish packages (rooms, stay packages, transport, tours), staff review them,
-- guests request bookings, partners accept, guests pay (Razorpay), staff oversee cancellations and refunds.
-- Additive only: three new tables, no change to existing data.

-- CreateTable
CREATE TABLE "tourism_packages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "summary" VARCHAR(280) NOT NULL,
    "description" TEXT NOT NULL,
    "includes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "image_key" VARCHAR(300),
    "price_inr" INTEGER NOT NULL,
    "runner_discount_pct" INTEGER NOT NULL DEFAULT 0,
    "capacity_per_day" INTEGER NOT NULL,
    "max_guests_per_unit" INTEGER NOT NULL DEFAULT 2,
    "duration_nights" INTEGER NOT NULL DEFAULT 0,
    "min_nights" INTEGER NOT NULL DEFAULT 1,
    "max_nights" INTEGER NOT NULL DEFAULT 7,
    "available_from" DATE NOT NULL,
    "available_to" DATE NOT NULL,
    "cancellation_policy" TEXT NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    "admin_note" TEXT,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "submitted_at" TIMESTAMPTZ(6),
    "reviewed_at" TIMESTAMPTZ(6),
    "reviewed_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tourism_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tourism_bookings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" VARCHAR(16) NOT NULL,
    "package_id" UUID,
    "partner_id" UUID,
    "user_id" UUID,
    "kind" VARCHAR(16) NOT NULL,
    "package_title" VARCHAR(120) NOT NULL,
    "partner_name" VARCHAR(128) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "nights" INTEGER NOT NULL DEFAULT 0,
    "units" INTEGER NOT NULL,
    "guests" INTEGER NOT NULL,
    "unit_price_inr" INTEGER NOT NULL,
    "discount_pct" INTEGER NOT NULL DEFAULT 0,
    "total_inr" INTEGER NOT NULL,
    "guest_name" VARCHAR(120) NOT NULL,
    "guest_phone" VARCHAR(16) NOT NULL,
    "guest_email" VARCHAR(255) NOT NULL,
    "special_requests" VARCHAR(500),
    "status" VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
    "respond_by" TIMESTAMPTZ(6),
    "accepted_at" TIMESTAMPTZ(6),
    "pay_by" TIMESTAMPTZ(6),
    "paid_at" TIMESTAMPTZ(6),
    "partner_note" VARCHAR(500),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by" VARCHAR(16),
    "cancel_reason" VARCHAR(500),
    "refund_status" VARCHAR(16),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tourism_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tourism_booking_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "provider" VARCHAR(16) NOT NULL DEFAULT 'RAZORPAY',
    "provider_order_id" VARCHAR(64) NOT NULL,
    "receipt" VARCHAR(64) NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" VARCHAR(16) NOT NULL DEFAULT 'CREATED',
    "provider_payment_id" VARCHAR(64),
    "method" VARCHAR(32),
    "paid_at" TIMESTAMPTZ(6),
    "failure_reason" VARCHAR(300),
    "refunded_at" TIMESTAMPTZ(6),
    "refund_reference" VARCHAR(80),
    "refund_note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tourism_booking_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tourism_packages_partner_id_idx" ON "tourism_packages"("partner_id");

-- CreateIndex
CREATE INDEX "tourism_packages_status_idx" ON "tourism_packages"("status");

-- CreateIndex
CREATE UNIQUE INDEX "tourism_bookings_reference_key" ON "tourism_bookings"("reference");

-- CreateIndex
CREATE INDEX "tourism_bookings_package_id_status_idx" ON "tourism_bookings"("package_id", "status");

-- CreateIndex
CREATE INDEX "tourism_bookings_partner_id_status_idx" ON "tourism_bookings"("partner_id", "status");

-- CreateIndex
CREATE INDEX "tourism_bookings_user_id_idx" ON "tourism_bookings"("user_id");

-- CreateIndex
CREATE INDEX "tourism_bookings_status_idx" ON "tourism_bookings"("status");

-- CreateIndex
CREATE UNIQUE INDEX "tourism_booking_orders_provider_order_id_key" ON "tourism_booking_orders"("provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "tourism_booking_orders_receipt_key" ON "tourism_booking_orders"("receipt");

-- CreateIndex
CREATE UNIQUE INDEX "tourism_booking_orders_provider_payment_id_key" ON "tourism_booking_orders"("provider_payment_id");

-- CreateIndex
CREATE INDEX "tourism_booking_orders_booking_id_idx" ON "tourism_booking_orders"("booking_id");

-- CreateIndex
CREATE INDEX "tourism_booking_orders_status_idx" ON "tourism_booking_orders"("status");

-- AddForeignKey
ALTER TABLE "tourism_packages" ADD CONSTRAINT "tourism_packages_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "tourism_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tourism_bookings" ADD CONSTRAINT "tourism_bookings_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "tourism_packages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tourism_bookings" ADD CONSTRAINT "tourism_bookings_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "tourism_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tourism_bookings" ADD CONSTRAINT "tourism_bookings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tourism_booking_orders" ADD CONSTRAINT "tourism_booking_orders_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "tourism_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Safety net for values the API already validates.
ALTER TABLE "tourism_packages"
  ADD CONSTRAINT "tourism_packages_price_positive" CHECK ("price_inr" > 0),
  ADD CONSTRAINT "tourism_packages_capacity_positive" CHECK ("capacity_per_day" > 0),
  ADD CONSTRAINT "tourism_packages_discount_range" CHECK ("runner_discount_pct" BETWEEN 0 AND 90),
  ADD CONSTRAINT "tourism_packages_dates_ordered" CHECK ("available_to" >= "available_from");

ALTER TABLE "tourism_bookings"
  ADD CONSTRAINT "tourism_bookings_units_positive" CHECK ("units" > 0 AND "guests" > 0),
  ADD CONSTRAINT "tourism_bookings_total_non_negative" CHECK ("total_inr" >= 0),
  ADD CONSTRAINT "tourism_bookings_dates_ordered" CHECK ("end_date" > "start_date");
