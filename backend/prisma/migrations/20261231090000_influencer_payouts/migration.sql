-- Where to pay an influencer. Deleted with the influencer.
CREATE TABLE "influencer_payout_details" (
    "influencer_id" UUID NOT NULL,
    "account_holder" VARCHAR(120) NOT NULL,
    "upi_id" VARCHAR(130),
    "account_number" VARCHAR(18),
    "ifsc" VARCHAR(11),
    "bank_name" VARCHAR(120),
    "pan" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "influencer_payout_details_pkey" PRIMARY KEY ("influencer_id")
);

ALTER TABLE "influencer_payout_details" ADD CONSTRAINT "influencer_payout_details_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Money staff already sent outside the site. Kept when the influencer account is deleted.
CREATE TABLE "influencer_payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "influencer_id" UUID,
    "payee_name" VARCHAR(160) NOT NULL,
    "payee_email" VARCHAR(255) NOT NULL,
    "amount" INTEGER NOT NULL,
    "paid_on" DATE NOT NULL,
    "method" VARCHAR(8) NOT NULL,
    "reference" VARCHAR(64) NOT NULL,
    "note" VARCHAR(300),
    "recorded_by" VARCHAR(255) NOT NULL,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "influencer_payments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "influencer_payments_influencer_id_paid_on_idx" ON "influencer_payments"("influencer_id", "paid_on");

ALTER TABLE "influencer_payments" ADD CONSTRAINT "influencer_payments_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Bank details and personal data: reachable through the API (table owner) only.
ALTER TABLE "influencer_payout_details" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "influencer_payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "influencers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "influencer_social_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "referral_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "referral_clicks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "referral_attributions" ENABLE ROW LEVEL SECURITY;
