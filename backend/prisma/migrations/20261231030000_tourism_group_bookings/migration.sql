-- Optional list of roster runner user IDs covered by a Team / School / Corporate tourism booking.
ALTER TABLE "tourism_bookings"
  ADD COLUMN IF NOT EXISTS "runner_user_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

