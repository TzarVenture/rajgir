-- Sponsor deals: application decision note, read markers, versioned terms, messages, payment requests (+ Razorpay
-- orders) and the deliverables checklist. Additive only: new nullable columns and new tables.
ALTER TABLE "sponsor_profiles"
  ADD COLUMN "decision_note" VARCHAR(500),
  ADD COLUMN "sponsor_last_read_at" TIMESTAMPTZ(6),
  ADD COLUMN "staff_last_read_at" TIMESTAMPTZ(6);

CREATE TABLE "sponsor_terms" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sponsor_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "tier" VARCHAR(64) NOT NULL,
  "amount_inr" INTEGER NOT NULL,
  "inclusions" TEXT NOT NULL,
  "payment_terms" VARCHAR(500),
  "status" VARCHAR(24) NOT NULL DEFAULT 'SENT',
  "sent_by_id" UUID,
  "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "response_note" VARCHAR(1000),
  "responded_by_id" UUID,
  "responded_at" TIMESTAMPTZ(6),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sponsor_terms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "sponsor_terms_sponsor_id_version_key" ON "sponsor_terms"("sponsor_id", "version");
ALTER TABLE "sponsor_terms" ADD CONSTRAINT "sponsor_terms_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "sponsor_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sponsor_id" UUID NOT NULL,
  "author_id" UUID,
  "author_name" VARCHAR(120) NOT NULL,
  "author_type" VARCHAR(16) NOT NULL,
  "internal" BOOLEAN NOT NULL DEFAULT false,
  "body" VARCHAR(2000) NOT NULL,
  "topic" VARCHAR(24) NOT NULL DEFAULT 'GENERAL',
  "ref_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sponsor_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sponsor_messages_sponsor_id_created_at_idx" ON "sponsor_messages"("sponsor_id", "created_at");
ALTER TABLE "sponsor_messages" ADD CONSTRAINT "sponsor_messages_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "sponsor_payments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sponsor_id" UUID NOT NULL,
  "reference" VARCHAR(32) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "note" VARCHAR(500),
  "amount_inr" INTEGER NOT NULL,
  "due_date" DATE,
  "status" VARCHAR(16) NOT NULL DEFAULT 'REQUESTED',
  "released_by_id" UUID,
  "paid_at" TIMESTAMPTZ(6),
  "provider_payment_id" VARCHAR(64),
  "method" VARCHAR(32),
  "cancelled_reason" VARCHAR(300),
  "cancelled_at" TIMESTAMPTZ(6),
  "reminder_sent_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sponsor_payments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "sponsor_payments_reference_key" ON "sponsor_payments"("reference");
CREATE INDEX "sponsor_payments_sponsor_id_status_idx" ON "sponsor_payments"("sponsor_id", "status");
CREATE INDEX "sponsor_payments_status_due_date_idx" ON "sponsor_payments"("status", "due_date");
ALTER TABLE "sponsor_payments" ADD CONSTRAINT "sponsor_payments_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "sponsor_payment_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "payment_id" UUID NOT NULL,
  "provider_order_id" VARCHAR(64) NOT NULL,
  "receipt" VARCHAR(64) NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "status" VARCHAR(16) NOT NULL DEFAULT 'CREATED',
  "provider_payment_id" VARCHAR(64),
  "method" VARCHAR(32),
  "failure_reason" VARCHAR(300),
  "paid_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sponsor_payment_orders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "sponsor_payment_orders_provider_order_id_key" ON "sponsor_payment_orders"("provider_order_id");
CREATE UNIQUE INDEX "sponsor_payment_orders_receipt_key" ON "sponsor_payment_orders"("receipt");
CREATE UNIQUE INDEX "sponsor_payment_orders_provider_payment_id_key" ON "sponsor_payment_orders"("provider_payment_id");
CREATE INDEX "sponsor_payment_orders_payment_id_idx" ON "sponsor_payment_orders"("payment_id");
ALTER TABLE "sponsor_payment_orders" ADD CONSTRAINT "sponsor_payment_orders_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "sponsor_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "sponsor_deliverables" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sponsor_id" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "details" VARCHAR(1000),
  "owner" VARCHAR(16) NOT NULL DEFAULT 'ORGANISER',
  "due_date" DATE,
  "status" VARCHAR(16) NOT NULL DEFAULT 'TODO',
  "proof_url" VARCHAR(500),
  "terms_version" INTEGER,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "updated_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sponsor_deliverables_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sponsor_deliverables_sponsor_id_sort_order_idx" ON "sponsor_deliverables"("sponsor_id", "sort_order");
ALTER TABLE "sponsor_deliverables" ADD CONSTRAINT "sponsor_deliverables_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
