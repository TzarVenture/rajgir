-- CreateTable
CREATE TABLE "sponsor_offers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sponsor_id" UUID NOT NULL,
    "title" VARCHAR(128) NOT NULL,
    "offer_category" VARCHAR(64) NOT NULL,
    "description" TEXT NOT NULL,
    "estimated_value" VARCHAR(64),
    "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    "admin_note" TEXT,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sponsor_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sponsor_giveaways" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sponsor_id" UUID NOT NULL,
    "title" VARCHAR(128) NOT NULL,
    "distribution_channel" VARCHAR(48) NOT NULL,
    "quantity" VARCHAR(64) NOT NULL,
    "target_audience" VARCHAR(128),
    "description" TEXT NOT NULL,
    "coupon_code" VARCHAR(48),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    "admin_note" TEXT,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sponsor_giveaways_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sponsor_offers_sponsor_id_status_idx" ON "sponsor_offers"("sponsor_id", "status");

-- CreateIndex
CREATE INDEX "sponsor_giveaways_sponsor_id_status_idx" ON "sponsor_giveaways"("sponsor_id", "status");

-- AddForeignKey
ALTER TABLE "sponsor_offers" ADD CONSTRAINT "sponsor_offers_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sponsor_giveaways" ADD CONSTRAINT "sponsor_giveaways_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
