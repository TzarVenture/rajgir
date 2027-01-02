-- Optional hard total-slots limit across all dates on a tourism package (NULL = per-day capacity only).
ALTER TABLE "tourism_packages"
  ADD COLUMN IF NOT EXISTS "total_capacity" INTEGER;
