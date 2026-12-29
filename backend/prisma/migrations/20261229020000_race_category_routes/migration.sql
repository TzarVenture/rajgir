-- Race course route maps (additive only). Each race category can carry its course as a simplified
-- path plus points along it (water, medical, landmarks...). The existing image_url stays as the
-- fallback shown while a category has no route.
ALTER TABLE "race_categories"
  ADD COLUMN IF NOT EXISTS "route_path" JSONB,
  ADD COLUMN IF NOT EXISTS "route_distance_m" INTEGER,
  ADD COLUMN IF NOT EXISTS "route_kind" VARCHAR(16),
  ADD COLUMN IF NOT EXISTS "route_points" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "route_file_name" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "route_updated_at" TIMESTAMPTZ(6);
