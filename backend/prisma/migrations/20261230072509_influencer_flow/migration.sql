-- Influencers: review reason, staff notes and referral access; several social accounts per influencer; referral links with
-- clicks and credited sign-ups. Only adds columns and tables, so an API version from before this change keeps working.
-- AlterTable
ALTER TABLE "influencers" ADD COLUMN     "admin_notes" VARCHAR(2000),
ADD COLUMN     "bio" VARCHAR(600),
ADD COLUMN     "languages" VARCHAR(160),
ADD COLUMN     "max_referral_links" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "referral_note" VARCHAR(500),
ADD COLUMN     "referral_requested_at" TIMESTAMPTZ(6),
ADD COLUMN     "referral_status" VARCHAR(16) NOT NULL DEFAULT 'none',
ADD COLUMN     "reviewed_at" TIMESTAMPTZ(6),
ADD COLUMN     "status_reason" VARCHAR(500),
ADD COLUMN     "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "influencer_social_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "influencer_id" UUID NOT NULL,
    "platform" VARCHAR(16) NOT NULL,
    "handle" VARCHAR(160) NOT NULL,
    "url" VARCHAR(300) NOT NULL,
    "display_name" VARCHAR(160),
    "avatar_url" VARCHAR(500),
    "followers" INTEGER,
    "avg_reach" INTEGER,
    "total_views" DOUBLE PRECISION,
    "video_count" INTEGER,
    "source" VARCHAR(16) NOT NULL DEFAULT 'influencer',
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "checked_at" TIMESTAMPTZ(6),
    "fetched_at" TIMESTAMPTZ(6),
    "fetch_error" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "influencer_social_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "influencer_id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "destination" VARCHAR(120) NOT NULL DEFAULT '/',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_clicks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "link_id" UUID NOT NULL,
    "visitor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_clicks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_attributions" (
    "user_id" UUID NOT NULL,
    "link_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_attributions_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "influencer_social_accounts_platform_handle_idx" ON "influencer_social_accounts"("platform", "handle");

-- CreateIndex
CREATE UNIQUE INDEX "influencer_social_accounts_influencer_id_platform_handle_key" ON "influencer_social_accounts"("influencer_id", "platform", "handle");

-- CreateIndex
CREATE UNIQUE INDEX "referral_links_code_key" ON "referral_links"("code");

-- CreateIndex
CREATE INDEX "referral_links_influencer_id_idx" ON "referral_links"("influencer_id");

-- CreateIndex
CREATE INDEX "referral_clicks_link_id_created_at_idx" ON "referral_clicks"("link_id", "created_at");

-- CreateIndex
CREATE INDEX "referral_attributions_link_id_created_at_idx" ON "referral_attributions"("link_id", "created_at");

-- CreateIndex
CREATE INDEX "influencers_status_idx" ON "influencers"("status");

-- AddForeignKey
ALTER TABLE "influencer_social_accounts" ADD CONSTRAINT "influencer_social_accounts_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_links" ADD CONSTRAINT "referral_links_influencer_id_fkey" FOREIGN KEY ("influencer_id") REFERENCES "influencers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_clicks" ADD CONSTRAINT "referral_clicks_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "referral_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_attributions" ADD CONSTRAINT "referral_attributions_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "referral_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Copy each influencer's single link into the new table. Followers such as "45K", "1.2M+" or "45,000" become numbers;
-- anything else is left empty for staff to fill in.
INSERT INTO "influencer_social_accounts" ("influencer_id", "platform", "handle", "url", "followers", "source", "is_primary", "created_at")
SELECT
  s.id,
  s.platform,
  LEFT(COALESCE(NULLIF(CASE WHEN s.platform = 'YOUTUBE' THEN s.path WHEN s.platform = 'WEBSITE' THEN LOWER(s.bare) ELSE LOWER(LTRIM(s.path, '@')) END, ''), LOWER(s.bare)), 160),
  LEFT(CASE
    WHEN s.raw ~* '^https?://' THEN s.raw
    WHEN s.raw ~ '^[^/@ ]+\.[A-Za-z]{2,}/' THEN 'https://' || s.raw
    WHEN s.platform = 'INSTAGRAM' THEN 'https://www.instagram.com/' || LTRIM(s.raw, '@')
    WHEN s.platform = 'YOUTUBE' THEN 'https://www.youtube.com/@' || LTRIM(s.raw, '@')
    WHEN s.platform = 'FACEBOOK' THEN 'https://www.facebook.com/' || LTRIM(s.raw, '@')
    WHEN s.platform = 'X' THEN 'https://x.com/' || LTRIM(s.raw, '@')
    ELSE 'https://' || s.raw
  END, 300),
  CASE WHEN s.num ~ '^[0-9]{1,9}(\.[0-9]{1,3})?[KM]?$'
       THEN CASE WHEN n.value < 2000000000 THEN ROUND(n.value)::int END
  END,
  'influencer',
  true,
  s.submitted_at
FROM (
  SELECT
    i.id,
    i.submitted_at,
    BTRIM(i.profile_url) AS raw,
    REGEXP_REPLACE(REGEXP_REPLACE(BTRIM(i.profile_url), '^https?://(www\.|m\.)?', '', 'i'), '[/?#]*([?#].*)?$', '') AS bare,
    REGEXP_REPLACE(REGEXP_REPLACE(BTRIM(i.profile_url), '^(https?://)?[^/@ ]+\.[A-Za-z]{2,}(/|$)', '', 'i'), '[/?#]*([?#].*)?$', '') AS path,
    UPPER(REGEXP_REPLACE(i.follower_count, '[,+ ]', '', 'g')) AS num,
    CASE
      WHEN i.primary_platform ILIKE '%instagram%' THEN 'INSTAGRAM'
      WHEN i.primary_platform ILIKE '%youtube%' THEN 'YOUTUBE'
      WHEN i.primary_platform ILIKE '%facebook%' THEN 'FACEBOOK'
      WHEN i.primary_platform ILIKE '%twitter%' OR UPPER(i.primary_platform) = 'X' THEN 'X'
      WHEN i.primary_platform ILIKE '%strava%' THEN 'STRAVA'
      ELSE 'WEBSITE'
    END AS platform
  FROM "influencers" i
  WHERE BTRIM(i.profile_url) <> ''
) s
CROSS JOIN LATERAL (
  SELECT CASE WHEN s.num ~ '^[0-9]{1,9}(\.[0-9]{1,3})?[KM]?$'
    THEN RTRIM(s.num, 'KM')::numeric * CASE RIGHT(s.num, 1) WHEN 'K' THEN 1000 WHEN 'M' THEN 1000000 ELSE 1 END
  END AS value
) n;
