-- AlterTable: link volunteer stations optionally to a race category
ALTER TABLE "volunteer_stations"
  ADD COLUMN IF NOT EXISTS "race_category_id" UUID;

CREATE INDEX IF NOT EXISTS "volunteer_stations_race_category_id_idx" ON "volunteer_stations"("race_category_id");

ALTER TABLE "volunteer_stations"
  ADD CONSTRAINT "volunteer_stations_race_category_id_fkey"
  FOREIGN KEY ("race_category_id") REFERENCES "race_categories"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
