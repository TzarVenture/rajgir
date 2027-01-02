-- Add optional Google Maps URL to tourism_packages (required on new package creation in app validation).
ALTER TABLE "tourism_packages" ADD COLUMN IF NOT EXISTS "maps_url" VARCHAR(500);
