-- Rename event_categories -> race_categories
ALTER TABLE "event_categories" RENAME TO "race_categories";

-- Add race_category_id FK to runner_registrations and backfill safely
ALTER TABLE "runner_registrations" ADD COLUMN "race_category_id" UUID;

UPDATE "runner_registrations" rr
SET "race_category_id" = COALESCE(
  (SELECT rc.id FROM "race_categories" rc WHERE rc.distance = rr.distance LIMIT 1),
  (SELECT rc.id FROM "race_categories" rc ORDER BY rc.fee ASC LIMIT 1)
)
WHERE rr."race_category_id" IS NULL;

ALTER TABLE "runner_registrations" ALTER COLUMN "race_category_id" SET NOT NULL;

ALTER TABLE "runner_registrations"
  ADD CONSTRAINT "runner_registrations_race_category_id_fkey"
  FOREIGN KEY ("race_category_id") REFERENCES "race_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "runner_registrations_race_category_id_idx" ON "runner_registrations"("race_category_id");

DROP INDEX IF EXISTS "runner_registrations_distance_idx";

ALTER TABLE "runner_registrations"
  DROP COLUMN "distance",
  DROP COLUMN "race_title";
