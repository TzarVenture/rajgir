-- Race locations and runner race-day arrivals.
--
-- Each race category gets its own location (start point): the Google Maps link staff paste, the coordinates read
-- from it, directions for runners and a check-in radius. Runners check in against their own race's location.
--
-- Additive for existing data: new nullable columns on race_categories and a new runner_arrivals table.
-- Safe to run on a database that already has the earlier uncommitted draft of this feature (a separate
-- race_venues table): that venue data is first copied onto the race categories using it, then the draft table
-- and its link columns are removed. Every step checks before it acts, so it can run on either state.

-- Location on each race category.
ALTER TABLE "race_categories"
  ADD COLUMN IF NOT EXISTS "location_name" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "location_directions" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "maps_link" VARCHAR(2000),
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "check_in_radius_m" INTEGER NOT NULL DEFAULT 300;

-- One arrival per race entry.
CREATE TABLE IF NOT EXISTS "runner_arrivals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "registration_id" UUID NOT NULL,
    "method" VARCHAR(8) NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracy_m" INTEGER,
    "distance_m" INTEGER,
    "arrived_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "marked_by" VARCHAR(160),
    "note" VARCHAR(300),

    CONSTRAINT "runner_arrivals_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "runner_arrivals_registration_id_key" ON "runner_arrivals"("registration_id");
CREATE INDEX IF NOT EXISTS "runner_arrivals_arrived_at_idx" ON "runner_arrivals"("arrived_at");

-- Earlier draft: copy venue data onto the races that used it, then remove the draft table and links.
DO $$
BEGIN
  IF to_regclass('race_venues') IS NOT NULL THEN
    UPDATE "race_categories" c
       SET "location_name" = v."name",
           "location_directions" = NULLIF(LEFT(CONCAT_WS('. ', v."address", v."directions"), 500), ''),
           "latitude" = v."latitude",
           "longitude" = v."longitude",
           "check_in_radius_m" = v."check_in_radius_m"
      FROM "race_venues" v
     WHERE c."venue_id" = v."id" AND c."latitude" IS NULL;

    ALTER TABLE "race_categories" DROP CONSTRAINT IF EXISTS "race_categories_venue_id_fkey";
    DROP INDEX IF EXISTS "race_categories_venue_id_idx";
    ALTER TABLE "race_categories" DROP COLUMN IF EXISTS "venue_id";

    ALTER TABLE "runner_arrivals" DROP CONSTRAINT IF EXISTS "runner_arrivals_venue_id_fkey";
    DROP INDEX IF EXISTS "runner_arrivals_venue_id_idx";
    ALTER TABLE "runner_arrivals" DROP COLUMN IF EXISTS "venue_id";

    DROP TABLE "race_venues";
  END IF;
END $$;

-- Foreign key and sanity checks the API also enforces (added only if missing).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runner_arrivals_registration_id_fkey') THEN
    ALTER TABLE "runner_arrivals" ADD CONSTRAINT "runner_arrivals_registration_id_fkey"
      FOREIGN KEY ("registration_id") REFERENCES "runner_registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runner_arrivals_method_check') THEN
    ALTER TABLE "runner_arrivals" ADD CONSTRAINT "runner_arrivals_method_check" CHECK ("method" IN ('GPS', 'STAFF'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'race_categories_location_check') THEN
    ALTER TABLE "race_categories" ADD CONSTRAINT "race_categories_location_check" CHECK (
      ("latitude" IS NULL AND "longitude" IS NULL)
      OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'race_categories_check_in_radius_check') THEN
    ALTER TABLE "race_categories" ADD CONSTRAINT "race_categories_check_in_radius_check" CHECK ("check_in_radius_m" BETWEEN 50 AND 5000);
  END IF;
END $$;
