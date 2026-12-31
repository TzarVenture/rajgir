-- Add draft_user_ids to group_payment_orders so organisers can select draft (no-race-yet) runners,
-- pick a race category, and pay in one transaction to create confirmed registrations + bibs.
ALTER TABLE "group_payment_orders"
  ADD COLUMN IF NOT EXISTS "draft_user_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
