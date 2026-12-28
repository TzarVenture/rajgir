-- Tourism review replies and review reports.
-- These two tables were added to schema.prisma without a migration, so a database built from migrations (Supabase)
-- did not have them and the review reply / report pages would fail there.
-- Additive and safe to run again: every statement skips what already exists (for example where the tables were
-- created by hand or by `db push` with an older shape). No data is deleted; the old single "partner reply" columns on
-- tourism_reviews are kept, and their text is copied into the reply thread once.

-- ---------------------------------------------------------------- replies
CREATE TABLE IF NOT EXISTS "tourism_review_replies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "review_id" UUID NOT NULL,
    "user_id" UUID,
    "author_name" VARCHAR(80) NOT NULL,
    "author_role" VARCHAR(16) NOT NULL DEFAULT 'USER',
    "body" VARCHAR(1000) NOT NULL,
    "edited_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tourism_review_replies_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "tourism_review_replies" ADD COLUMN IF NOT EXISTS "edited_at" TIMESTAMPTZ(6);

CREATE INDEX IF NOT EXISTS "tourism_review_replies_review_id_created_at_idx" ON "tourism_review_replies"("review_id", "created_at");
CREATE INDEX IF NOT EXISTS "tourism_review_replies_user_id_idx" ON "tourism_review_replies"("user_id");

-- ---------------------------------------------------------------- reports
CREATE TABLE IF NOT EXISTS "tourism_review_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "review_id" UUID,
    "reply_id" UUID,
    "reporter_id" UUID NOT NULL,
    "kind" VARCHAR(8) NOT NULL DEFAULT 'REVIEW',
    "reason" VARCHAR(500) NOT NULL,
    "snapshot" VARCHAR(1000) NOT NULL DEFAULT '',
    "snapshot_author" VARCHAR(80),
    "status" VARCHAR(16) NOT NULL DEFAULT 'OPEN',
    "action" VARCHAR(24),
    "resolved_by" VARCHAR(255),
    "resolved_at" TIMESTAMPTZ(6),
    "resolution_note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tourism_review_reports_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "tourism_review_reports" ADD COLUMN IF NOT EXISTS "kind" VARCHAR(8) NOT NULL DEFAULT 'REVIEW';
ALTER TABLE "tourism_review_reports" ADD COLUMN IF NOT EXISTS "snapshot" VARCHAR(1000) NOT NULL DEFAULT '';
ALTER TABLE "tourism_review_reports" ADD COLUMN IF NOT EXISTS "snapshot_author" VARCHAR(80);
ALTER TABLE "tourism_review_reports" ADD COLUMN IF NOT EXISTS "action" VARCHAR(24);
ALTER TABLE "tourism_review_reports" ADD COLUMN IF NOT EXISTS "resolved_by" VARCHAR(255);
ALTER TABLE "tourism_review_reports" ADD COLUMN IF NOT EXISTS "resolved_at" TIMESTAMPTZ(6);
ALTER TABLE "tourism_review_reports" ADD COLUMN IF NOT EXISTS "resolution_note" VARCHAR(300);

CREATE INDEX IF NOT EXISTS "tourism_review_reports_status_created_at_idx" ON "tourism_review_reports"("status", "created_at");
CREATE INDEX IF NOT EXISTS "tourism_review_reports_review_id_idx" ON "tourism_review_reports"("review_id");
CREATE INDEX IF NOT EXISTS "tourism_review_reports_reply_id_idx" ON "tourism_review_reports"("reply_id");
CREATE INDEX IF NOT EXISTS "tourism_review_reports_reporter_id_idx" ON "tourism_review_reports"("reporter_id");

-- ---------------------------------------------------------------- foreign keys
-- Replies go with their review; a deleted account leaves its replies without an author.
-- A report keeps its copy of the text when the review or reply is removed (SET NULL), so it is re-created that way.
ALTER TABLE "tourism_review_reports" DROP CONSTRAINT IF EXISTS "tourism_review_reports_review_id_fkey";
ALTER TABLE "tourism_review_reports" DROP CONSTRAINT IF EXISTS "tourism_review_reports_reply_id_fkey";

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tourism_review_replies_review_id_fkey') THEN
    ALTER TABLE "tourism_review_replies" ADD CONSTRAINT "tourism_review_replies_review_id_fkey"
      FOREIGN KEY ("review_id") REFERENCES "tourism_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tourism_review_replies_user_id_fkey') THEN
    ALTER TABLE "tourism_review_replies" ADD CONSTRAINT "tourism_review_replies_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tourism_review_reports_reporter_id_fkey') THEN
    ALTER TABLE "tourism_review_reports" ADD CONSTRAINT "tourism_review_reports_reporter_id_fkey"
      FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "tourism_review_reports" ADD CONSTRAINT "tourism_review_reports_review_id_fkey"
  FOREIGN KEY ("review_id") REFERENCES "tourism_reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tourism_review_reports" ADD CONSTRAINT "tourism_review_reports_reply_id_fkey"
  FOREIGN KEY ("reply_id") REFERENCES "tourism_review_replies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------- backfills (run once; re-running changes nothing)

UPDATE "tourism_review_reports" SET "kind" = 'REPLY' WHERE "reply_id" IS NOT NULL AND "kind" <> 'REPLY';

-- Older reports had no copy of the text: take it from the review or reply that is still there.
UPDATE "tourism_review_reports" rp
SET "snapshot" = LEFT(COALESCE(tr."comment", tr."rating" || ' star review'), 1000), "snapshot_author" = LEFT(tr."author_name", 80)
FROM "tourism_reviews" tr
WHERE rp."snapshot" = '' AND rp."reply_id" IS NULL AND tr."id" = rp."review_id";

UPDATE "tourism_review_reports" rp
SET "snapshot" = LEFT(rr."body", 1000), "snapshot_author" = LEFT(rr."author_name", 80)
FROM "tourism_review_replies" rr
WHERE rp."snapshot" = '' AND rr."id" = rp."reply_id";

-- The old single "partner reply" on a review becomes the host's first message in the thread.
INSERT INTO "tourism_review_replies" ("review_id", "user_id", "author_name", "author_role", "body", "created_at", "updated_at")
SELECT r."id",
       p."user_id",
       LEFT(COALESCE(NULLIF(btrim(p."business_name"), ''), 'Host'), 80),
       'OWNER',
       LEFT(btrim(r."partner_reply"), 1000),
       COALESCE(r."partner_replied_at", r."updated_at"),
       COALESCE(r."partner_replied_at", r."updated_at")
FROM "tourism_reviews" r
LEFT JOIN "tourism_profiles" p ON p."id" = r."partner_id"
WHERE r."partner_reply" IS NOT NULL
  AND btrim(r."partner_reply") <> ''
  AND NOT EXISTS (
    SELECT 1 FROM "tourism_review_replies" x
    WHERE x."review_id" = r."id" AND x."author_role" = 'OWNER' AND x."body" = LEFT(btrim(r."partner_reply"), 1000)
  );
