-- Idempotent migration: safe to run more than once, logs duplicate legacy bibs instead of silently dropping them.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BibStatus') THEN
    CREATE TYPE "BibStatus" AS ENUM ('AVAILABLE', 'ASSIGNED', 'ISSUED', 'LOST', 'DAMAGED', 'VOID');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "bibs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bib_number" VARCHAR(12) NOT NULL,
    "rfid_tag" VARCHAR(64),
    "status" "BibStatus" NOT NULL DEFAULT 'ASSIGNED',
    "registration_id" UUID,
    "race_category_id" UUID,
    "assigned_at" TIMESTAMPTZ(6),
    "issued_at" TIMESTAMPTZ(6),
    "issued_by" VARCHAR(160),
    "voided_at" TIMESTAMPTZ(6),
    "notes" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bibs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "bibs_bib_number_key" ON "bibs"("bib_number");
CREATE UNIQUE INDEX IF NOT EXISTS "bibs_rfid_tag_key" ON "bibs"("rfid_tag");
CREATE INDEX IF NOT EXISTS "bibs_registration_id_idx" ON "bibs"("registration_id");
CREATE INDEX IF NOT EXISTS "bibs_race_category_id_idx" ON "bibs"("race_category_id");
CREATE INDEX IF NOT EXISTS "bibs_status_idx" ON "bibs"("status");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bibs_registration_id_fkey') THEN
    ALTER TABLE "bibs"
      ADD CONSTRAINT "bibs_registration_id_fkey"
      FOREIGN KEY ("registration_id") REFERENCES "runner_registrations"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bibs_race_category_id_fkey') THEN
    ALTER TABLE "bibs"
      ADD CONSTRAINT "bibs_race_category_id_fkey"
      FOREIGN KEY ("race_category_id") REFERENCES "race_categories"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Backfill existing bibs while surfacing any duplicate legacy bib numbers instead of silently dropping them.
DO $$
DECLARE
  dup RECORD;
BEGIN
  FOR dup IN
    SELECT UPPER(TRIM("bib_number")) AS bib_code,
           STRING_AGG("registration_number", ', ' ORDER BY "created_at") AS regs,
           COUNT(*) AS cnt
    FROM "runner_registrations"
    WHERE "bib_number" IS NOT NULL AND TRIM("bib_number") <> ''
    GROUP BY UPPER(TRIM("bib_number"))
    HAVING COUNT(*) > 1
  LOOP
    RAISE NOTICE 'Duplicate legacy bib % found on % registration(s): %. Keeping earliest row in bibs table.', dup.bib_code, dup.cnt, dup.regs;
  END LOOP;
END $$;

INSERT INTO "bibs" ("bib_number", "status", "registration_id", "race_category_id", "assigned_at", "issued_at")
SELECT DISTINCT ON (UPPER(TRIM(r."bib_number")))
    UPPER(TRIM(r."bib_number")),
    CASE WHEN r."kit_collected_at" IS NOT NULL THEN 'ISSUED'::"BibStatus" ELSE 'ASSIGNED'::"BibStatus" END,
    r."id",
    r."race_category_id",
    COALESCE(r."kit_collected_at", r."created_at"),
    r."kit_collected_at"
FROM "runner_registrations" r
WHERE r."bib_number" IS NOT NULL AND TRIM(r."bib_number") <> ''
ORDER BY UPPER(TRIM(r."bib_number")), r."created_at" ASC
ON CONFLICT ("bib_number") DO NOTHING;
