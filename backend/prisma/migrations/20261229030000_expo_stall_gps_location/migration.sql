-- Add optional Google Maps link and GPS coordinates to expo_stalls so vendors can locate stalls directly
ALTER TABLE "expo_stalls"
  ADD COLUMN IF NOT EXISTS "maps_link" VARCHAR(2000),
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;
